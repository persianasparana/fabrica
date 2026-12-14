/**
 * ESTOQUE DE TECIDO (04/12/2026) — banco (`pcp_tecido_rolos`, `pcp_tecido_reservas`; criadas no boot, db.js).
 * As regras são de `tecido-estoque.js` (puro); as rotas, de `routes/tecido-estoque.js`.
 *
 * Para o PLANO DE CORTE (quem emite o plano do pedido):
 *   · `rolosDisponiveisParaPedido(pedido, tecidos)` — os rolos que o planejador (Núcleo) pode usar, com o que
 *     cada um tem livre (o rolo menos o que os OUTROS pedidos reservaram);
 *   · `gravarReservas(client, pedido, versao, usos)` — dentro da transação da emissão: troca as reservas do
 *     pedido pelas do plano novo e recusa (409) rolo reservado acima do que tem.
 *
 * Toda escrita que mexe em reserva ou em metros roda numa transação com a MESMA trava
 * (`pg_advisory_xact_lock(hashtext('pcp_tecido_reservas'))`): a baixa, a sobra, a edição e a emissão de dois
 * planos nunca se cruzam. A auditoria (audit_log, entidade 'tecido_rolo') é gravada depois do COMMIT.
 */
import { pool, q } from './db.js';
import { audit } from './auth.js';
import { HttpError } from './util.js';
import {
  validarRolo, lerListaDeMetros, lerMedida, proximoGrupo, conferirMesmoTecido, conferirDivisaoDoPedido, mesmoTecido, chaveDoRolo,
  situacaoPelosMetros, baixaNoRolo, rolosParaONucleo, filtrarPorTecidos, formatarRolo, normalizar,
  arred2, arred3, fmtNum, erroDeCampo, texto, SITUACOES, MAX_METROS_ROLO, lerIdsDasEtiquetas,
} from './tecido-estoque.js';

const TRAVA = 'pcp_tecido_reservas';
const MAX_ID = 2147483647;
const COLUNAS_EDITAVEIS = ['colecao', 'cor', 'largura_m', 'metros', 'metros_entrada', 'grupo', 'lote', 'faixa_tecido_cm', 'faixa_tela_cm', 'obs', 'situacao'];

// o rolo com as reservas (pedido, metros, versão) num JSON só — sem N+1
const SELECT_ROLO = `
  SELECT r.*, COALESCE(rs.lista, '[]'::json) AS reservas
  FROM pcp_tecido_rolos r
  LEFT JOIN LATERAL (
    SELECT json_agg(json_build_object('pedido', x.pedido, 'metros', x.metros, 'versao', x.versao) ORDER BY x.pedido) AS lista
    FROM pcp_tecido_reservas x WHERE x.rolo_id = r.id
  ) rs ON TRUE`;

/** Transação com a trava do estoque de tecido. `fn(client)`. */
async function emTransacao(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [TRAVA]);
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

function idDoRolo(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0 || n > MAX_ID) throw new HttpError(400, 'ID do rolo inválido');
  return n;
}

const pedidosDe = (reservas) => reservas.map((x) => `${x.pedido} (${fmtNum(Number(x.metros), 2)} m)`).join(', ');
const somaReservas = (reservas) => arred2(reservas.reduce((a, x) => a + (Number(x.metros) || 0), 0));

/** O rolo travado (FOR UPDATE) com as reservas — 404 se não existe. */
async function roloTravado(c, rid) {
  const { rows } = await c.query('SELECT * FROM pcp_tecido_rolos WHERE id = $1 FOR UPDATE', [rid]);
  if (!rows[0]) throw new HttpError(404, 'Rolo não encontrado');
  const { rows: reservas } = await c.query('SELECT pedido, metros, versao FROM pcp_tecido_reservas WHERE rolo_id = $1 ORDER BY pedido', [rid]);
  return { ...rows[0], reservas };
}

/** Os rótulos de grupo já usados no MESMO tecido (coleção · cor · largura) do rolo-modelo. */
async function gruposDoTecido(c, modelo) {
  const { rows } = await c.query('SELECT DISTINCT grupo, colecao, cor, largura_m FROM pcp_tecido_rolos WHERE grupo IS NOT NULL');
  return rows.filter((x) => mesmoTecido(x, modelo)).map((x) => x.grupo);
}

// ── LEITURA ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Os rolos (com `reservado_m`, `disponivel_m` e `reservas[{pedido, metros, versao}]`).
 * Filtros: `colecao`/`cor` (sem acento, sem caixa, espaços juntados — igualdade), `largura` (m), `situacao`
 * ('disponivel' | 'esgotado' | 'inativo'; vazio/'todas' = todas), `ids`. Com `pedido`, `disponivel_m` não
 * desconta as reservas DESSE pedido (é o que o plano dele pode usar).
 * @param exec a função de consulta (padrão: o pool; passe `client.query.bind(client)` dentro de uma transação)
 */
export async function listarRolos({ colecao = null, cor = null, largura = null, situacao = null, pedido = null, ids = null } = {}, exec = q) {
  const s = normalizar(situacao);
  const sit = !s || s === 'todas' || s === 'todos' ? null : s;
  if (sit && !SITUACOES.includes(sit)) throw erroDeCampo('Situação inválida — use disponivel, esgotado, inativo ou todas', 'situacao');
  const larg = largura == null || largura === '' ? null : lerMedida(largura, 'm');
  if (Number.isNaN(larg)) throw erroDeCampo('Largura inválida no filtro (em metros, ex.: 2,80)', 'largura');
  let listaIds = null;
  if (ids != null) {
    listaIds = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number))].filter((n) => Number.isInteger(n) && n > 0 && n <= MAX_ID);
    if (!listaIds.length) return [];
  }
  const { rows } = await exec(
    `${SELECT_ROLO}
     WHERE ($1::text IS NULL OR r.situacao = $1) AND ($2::int[] IS NULL OR r.id = ANY($2::int[]))
     ORDER BY r.colecao, r.cor, r.largura_m, r.id`,
    [sit, listaIds],
  );
  const cNorm = colecao != null && String(colecao).trim() !== '' ? normalizar(colecao) : null;
  const corNorm = cor != null && String(cor).trim() !== '' ? normalizar(cor) : null;
  return rows
    .filter((r) => (cNorm == null || normalizar(r.colecao) === cNorm)
      && (corNorm == null || normalizar(r.cor) === corNorm)
      && (larg == null || Math.abs(Number(r.largura_m) - larg) < 0.0005))
    .map((r) => formatarRolo(r, { pedido }));
}

/**
 * Os rolos que o PLANEJADOR do corte pode usar no plano de `pedido` — formato `rolosParaONucleo`:
 * [{ id, codigo, colecao, cor, largura, metros (o livre para este pedido), grupo, lote, faixa_tecido_cm, faixa_tela_cm }].
 * `tecidos` = [{ colecao, cor }] (sem acento/caixa; `cor` ausente = qualquer cor da coleção) ou null = todos.
 */
export async function rolosDisponiveisParaPedido(pedido, tecidos = null) {
  const rolos = await listarRolos({ situacao: 'disponivel', pedido });
  return rolosParaONucleo(filtrarPorTecidos(rolos, tecidos));
}

/** 14/12/2026 (R3-01) — o que o pedido já cortou de cada rolo e já saiu dos metros dele: Map(rolo_id → metros). */
export async function descontadoDoPedido(pedido, exec = q) {
  const codigo = String(pedido ?? '').trim();
  if (!codigo) return new Map();
  const { rows } = await exec('SELECT rolo_id, metros FROM pcp_tecido_descontado WHERE pedido = $1', [codigo]);
  return new Map(rows.map((x) => [Number(x.rolo_id), arred2(Number(x.metros))]));
}

/** As reservas de um pedido, rolo a rolo: [{ rolo_id, codigo, colecao, cor, largura_m, metros, versao, situacao }]. */
export async function reservasDoPedido(pedido, exec = q) {
  const codigo = String(pedido ?? '').trim();
  if (!codigo) return [];
  const { rows } = await exec(
    `SELECT x.rolo_id, x.metros, x.versao, r.codigo, r.colecao, r.cor, r.largura_m, r.situacao
     FROM pcp_tecido_reservas x JOIN pcp_tecido_rolos r ON r.id = x.rolo_id
     WHERE x.pedido = $1 ORDER BY r.codigo`,
    [codigo],
  );
  return rows.map((x) => ({
    rolo_id: Number(x.rolo_id), codigo: x.codigo, colecao: x.colecao, cor: x.cor ?? '', largura_m: arred3(Number(x.largura_m)),
    metros: arred2(Number(x.metros)), versao: x.versao == null ? null : Number(x.versao), situacao: x.situacao,
  }));
}

// ── RESERVAS (o plano emitido) ───────────────────────────────────────────────────────────────────

/**
 * Grava as RESERVAS do plano de `pedido` — chame DENTRO da transação da emissão (a trava vale até o COMMIT
 * de quem chama). Apaga as reservas que o pedido tinha e grava as do plano novo; `usos` vazio = o plano não
 * usa rolo do estoque (as reservas do pedido somem).
 * @param client o client da transação (`await pool.connect()`) — ou a função de consulta dele
 * @param versao a versão do plano emitido (ou null)
 * @param usos [{ rolo_id (ou id), metros }] — o mesmo rolo pode vir mais de uma vez (soma); metros ≤ 0 é ignorado
 * @returns { pedido, versao, reservas: [{ rolo_id, codigo, metros }], metros }
 * Erros: 422 entrada inválida · 409 rolo que não existe mais / não está disponível / reservado acima do que tem
 * (Σ reservas de todos os pedidos > metros + 1 cm) — a mensagem diz os códigos dos rolos.
 */
export async function gravarReservas(client, pedido, versao, usos) {
  const exec = typeof client === 'function' ? client : (sql, params) => client.query(sql, params);
  const codigo = String(pedido ?? '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido das reservas de tecido');
  if (codigo.length > 64) throw new HttpError(422, 'Código do pedido muito longo para a reserva de tecido (máx. 64 caracteres)');
  const ver = versao != null && versao !== '' && Number.isInteger(Number(versao)) ? Number(versao) : null;
  const porRolo = new Map();
  for (const u of Array.isArray(usos) ? usos : []) {
    const id = Number(u && (u.rolo_id ?? u.id));
    const m = Number(u && u.metros);
    if (!Number.isInteger(id) || id <= 0 || id > MAX_ID) throw new HttpError(422, 'Reserva de tecido sem o id do rolo (rolo_id)');
    if (!Number.isFinite(m) || m < 0) throw new HttpError(422, `Reserva de tecido com metros inválidos no rolo #${id}`);
    if (m <= 0) continue;
    porRolo.set(id, arred2((porRolo.get(id) || 0) + m));
  }
  await exec('SELECT pg_advisory_xact_lock(hashtext($1))', [TRAVA]);
  const ids = [...porRolo.keys()];
  const codigos = new Map();
  if (ids.length) {
    const { rows } = await exec('SELECT id, codigo, situacao FROM pcp_tecido_rolos WHERE id = ANY($1::int[]) FOR UPDATE', [ids]);
    for (const r of rows) codigos.set(Number(r.id), r);
    const faltam = ids.filter((id) => !codigos.has(id));
    if (faltam.length) throw new HttpError(409, `O plano do ${codigo} usa rolo(s) de tecido que não existem mais no estoque (${faltam.map((i) => `#${i}`).join(', ')}) — recalcule o plano.`);
    const fora = rows.filter((r) => r.situacao !== 'disponivel');
    if (fora.length) throw new HttpError(409, `O plano do ${codigo} usa rolo(s) que não estão disponíveis no estoque: ${fora.map((r) => `${r.codigo} (${r.situacao})`).join(', ')} — confira o Estoque de tecido e recalcule o plano.`);
  }
  await exec('DELETE FROM pcp_tecido_reservas WHERE pedido = $1', [codigo]);
  for (const [id, m] of porRolo) {
    await exec('INSERT INTO pcp_tecido_reservas (rolo_id, pedido, metros, versao) VALUES ($1, $2, $3, $4)', [id, codigo, m, ver]);
  }
  if (ids.length) {
    const { rows: acima } = await exec(
      `SELECT r.codigo, r.metros, SUM(x.metros) AS reservado,
              json_agg(json_build_object('pedido', x.pedido, 'metros', x.metros) ORDER BY x.pedido) AS reservas
       FROM pcp_tecido_rolos r JOIN pcp_tecido_reservas x ON x.rolo_id = r.id
       WHERE r.id = ANY($1::int[])
       GROUP BY r.id, r.codigo, r.metros
       HAVING SUM(x.metros) > r.metros + 0.01
       ORDER BY r.codigo`,
      [ids],
    );
    if (acima.length) {
      // 14/12/2026 (Q3-03) — o excesso pode ser só deste pedido (sobra registrada ou metros editados num rolo que o plano usa):
      // a mensagem diz isso, em vez de culpar "outro pedido" que não existe
      const deOutros = acima.filter((a) => (a.reservas || []).some((x) => x.pedido !== codigo));
      if (!deOutros.length) {
        throw new HttpError(409, `O plano do ${codigo} conta com mais tecido do que o rolo tem: ${acima.map((a) => `${a.codigo} tem ${fmtNum(Number(a.metros), 2)} m e o plano usaria ${fmtNum(Number(a.reservado), 2)} m dele`).join('; ')}. Nenhum outro pedido reservou esse rolo — o que falta é o que ESTE pedido já cortou dele: marque em «Já cortado» (Visão geral) o que já saiu desse rolo (o já cortado não é reservado de novo) ou confira os metros do rolo no Estoque de tecido, e emita de novo.`, { codigo: 'rolo_sem_metros', dados: { rolos: acima.map((a) => a.codigo), outros_pedidos: false } });
      }
      throw new HttpError(409, `Reserva de tecido acima do que o rolo tem: ${acima.map((a) => `${a.codigo} tem ${fmtNum(Number(a.metros), 2)} m e ficaria com ${fmtNum(Number(a.reservado), 2)} m reservados — ${pedidosDe(a.reservas)}`).join('; ')}. Outro pedido já reservou esse tecido: recalcule o plano do ${codigo}.`, { codigo: 'rolo_sem_metros', dados: { rolos: acima.map((a) => a.codigo), outros_pedidos: true } });
    }
  }
  const reservas = [...porRolo].map(([rolo_id, metros]) => ({ rolo_id, codigo: codigos.get(rolo_id).codigo, metros }));
  return { pedido: codigo, versao: ver, reservas, metros: somaReservas(reservas) };
}

// ── DIVISÃO À MÃO (07/12/2026) ─────────────────────────────────────────────────────────────────
/** As escolhas do pedido: Map(peca_id → rolo_id). */
export async function divisaoDoPedido(pedido, exec = q) {
  const codigo = String(pedido ?? '').trim();
  if (!codigo) return new Map();
  const { rows } = await exec('SELECT peca_id, rolo_id FROM pcp_tecido_divisao WHERE pedido = $1', [codigo]);
  return new Map(rows.map((x) => [Number(x.peca_id), Number(x.rolo_id)]));
}

/**
 * Grava o rolo escolhido para cada peça (`rolo_id` null = volta ao automático) — de um cômodo ou de qualquer peça do
 * tecido (10/12/2026: encaixe livre). As peças têm de ser do pedido; os rolos, do estoque, disponíveis e do tecido da
 * peça (409). Larguras diferentes e rolos que não são iguais entre si são ACEITOS: o cômodo que fica em rolos não
 * iguais volta em `avisos` (rolos diferentes podem mudar o tom e a faixa).
 * @param escolhas [{ peca_id, rolo_id | null }]
 * @returns { pedido, gravadas, limpas, rolos: [{ id, codigo, grupo }], avisos: [texto] }
 */
export async function gravarDivisao(pedido, escolhas, { userId = null, userNome = null, ip = null } = {}) {
  const codigo = String(pedido ?? '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const lista = Array.isArray(escolhas) ? escolhas : [];
  if (!lista.length) throw new HttpError(422, 'Envie as peças e o rolo de cada uma');
  if (lista.length > 2000) throw new HttpError(422, 'Peças demais numa divisão só (máx. 2000)');
  const porPeca = new Map();
  for (const e of lista) {
    const pid = Number(e && e.peca_id);
    const rid = e && e.rolo_id != null && e.rolo_id !== '' ? Number(e.rolo_id) : null;
    if (!Number.isInteger(pid) || pid <= 0 || pid > MAX_ID) throw new HttpError(422, 'Peça inválida na divisão');
    if (rid != null && (!Number.isInteger(rid) || rid <= 0 || rid > MAX_ID)) throw new HttpError(422, 'Rolo inválido na divisão');
    porPeca.set(pid, rid);
  }
  const out = await emTransacao(async (c) => {
    const { rows: pecas } = await c.query(
      'SELECT pp.id FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1 AND pp.id = ANY($2::int[])',
      [codigo, [...porPeca.keys()]]);
    if (pecas.length !== porPeca.size) throw new HttpError(422, `Há peça(s) que não são do pedido ${codigo} — recarregue o lote de produção e escolha de novo.`);
    const ids = [...new Set([...porPeca.values()].filter((x) => x != null))];
    let rolos = [];
    if (ids.length) {
      const r = await c.query('SELECT id, codigo, colecao, cor, largura_m, grupo, situacao FROM pcp_tecido_rolos WHERE id = ANY($1::int[])', [ids]);
      rolos = r.rows;
      if (rolos.length !== ids.length) throw new HttpError(409, 'Um dos rolos escolhidos não existe mais no Estoque de tecido — recarregue e escolha de novo.');
      const fora = rolos.filter((x) => x.situacao !== 'disponivel');
      if (fora.length) throw new HttpError(409, `Rolo(s) que não estão disponíveis no estoque: ${fora.map((x) => `${x.codigo} (${x.situacao})`).join(', ')}.`);
      // 10/12/2026: rolos de larguras diferentes e que NÃO são iguais entre si são aceitos (o PCP encaixa as peças à mão
      // em qualquer rolo do tecido) — a conferência do pedido abaixo só recusa a peça num rolo de OUTRO tecido e AVISA o
      // cômodo que ficou em rolos não iguais
    }
    let gravadas = 0; let limpas = 0;
    for (const [pid, rid] of porPeca) {
      if (rid == null) {
        const d = await c.query('DELETE FROM pcp_tecido_divisao WHERE pedido = $1 AND peca_id = $2', [codigo, pid]);
        limpas += d.rowCount;
      } else {
        await c.query(
          `INSERT INTO pcp_tecido_divisao (pedido, peca_id, rolo_id, por, por_nome) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (pedido, peca_id) DO UPDATE SET rolo_id = EXCLUDED.rolo_id, por = EXCLUDED.por, por_nome = EXCLUDED.por_nome, criado_em = now()`,
          [codigo, pid, rid, userId, userNome ? String(userNome).slice(0, 120) : null]);
        gravadas += 1;
      }
    }
    // a divisão do PEDIDO inteiro, como ficou (inclui o que outras gravações já tinham escolhido): a peça no rolo do
    // tecido dela (se não, nada desta gravação fica — a transação desfaz) e o AVISO do cômodo em rolos não iguais
    const { rows: todas } = await c.query(
      `SELECT d.peca_id, i.ambiente, COALESCE(NULLIF(i.colecao, ''), i.spec_nucleo->>'colecao') AS colecao,
              COALESCE(NULLIF(i.cor_tecido, ''), i.spec_nucleo->>'cor') AS cor,
              r.codigo, r.grupo, r.colecao AS r_colecao, r.cor AS r_cor, r.largura_m
         FROM pcp_tecido_divisao d JOIN pcp_pecas pp ON pp.id = d.peca_id JOIN pcp_itens i ON i.id = pp.item_id
         JOIN pcp_tecido_rolos r ON r.id = d.rolo_id
        WHERE d.pedido = $1`, [codigo]);
    const { avisos } = conferirDivisaoDoPedido(todas.map((x) => ({
      peca_id: Number(x.peca_id), ambiente: x.ambiente, colecao: x.colecao, cor: x.cor,
      rolo: { codigo: x.codigo, grupo: x.grupo, colecao: x.r_colecao, cor: x.r_cor, largura_m: x.largura_m },
    })));
    return { pedido: codigo, gravadas, limpas, rolos: rolos.map((x) => ({ id: Number(x.id), codigo: x.codigo, grupo: x.grupo || null })), avisos };
  });
  await audit(userId, 'pcp', 'tecido.divisao', { entityType: 'pcp_pedido', entityId: codigo, ip });
  return out;
}

// ── ESCRITA (telas) ──────────────────────────────────────────────────────────────────────────────
// `quem` = { userId, userNome, ip } — vai para o cadastro (criado_por) e para a auditoria.

/**
 * Cadastra UM ou VÁRIOS rolos do mesmo tecido: `metros` (um rolo) ou `lista_metros` ("50 51 47 43" = 4 rolos),
 * com a mesma coleção, cor, largura, grupo, lote, faixa e observação. `marcar_iguais: true` sem `grupo` = um
 * rótulo novo (o próximo livre no tecido) para todos os cadastrados; `grupo` dado = entram nesse grupo.
 * @returns { grupo, data: [rolos cadastrados] }
 */
export async function criarRolos(dados, { userId = null, userNome = null, ip = null } = {}) {
  const d = dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
  const lista = Array.isArray(d.lista_metros) ? d.lista_metros.join(' ') : d.lista_metros;
  const temLista = lista != null && String(lista).trim() !== '';
  const metrosDeCada = temLista ? lerListaDeMetros(lista) : [validarRolo(d).metros];
  const base = validarRolo({ ...d, metros: metrosDeCada[0] });
  const marcar = d.marcar_iguais === true || d.marcar_iguais === 'true' || d.marcar_iguais === 1 || d.marcar_iguais === '1';
  const nome = userNome ? String(userNome).slice(0, 120) : null;
  const criados = await emTransacao(async (c) => {
    let grupo = base.grupo;
    if (!grupo && marcar) grupo = proximoGrupo(await gruposDoTecido(c, base));
    const out = [];
    for (const m of metrosDeCada) {
      // o código passa de 4 dígitos sem truncar (lpad sozinho cortaria "10000" para "1000")
      const { rows } = await c.query(
        `INSERT INTO pcp_tecido_rolos (codigo, colecao, cor, largura_m, metros, metros_entrada, grupo, lote, faixa_tecido_cm, faixa_tela_cm, situacao, obs, criado_por, criado_por_nome)
         SELECT 'R-' || lpad(s.n::text, GREATEST(4, length(s.n::text)), '0'), $1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $10, $11, $12
         FROM (SELECT nextval('pcp_tecido_rolo_seq') AS n) s
         RETURNING *`,
        [base.colecao, base.cor, base.largura_m, m, grupo, base.lote, base.faixa_tecido_cm, base.faixa_tela_cm, base.situacao, base.obs, userId, nome],
      );
      out.push(rows[0]);
    }
    return out;
  });
  for (const r of criados) await audit(userId, 'pcp', 'tecido.rolo.criar', { entityType: 'tecido_rolo', entityId: r.codigo, ip });
  return { grupo: criados[0].grupo || null, data: criados.map((r) => formatarRolo({ ...r, reservas: [] })) };
}

/**
 * Altera um rolo (só os campos enviados). Rolo reservado não muda de tecido, cor ou largura (409); o rolo que
 * muda de tecido sai do grupo de iguais (a não ser que o `grupo` venha junto); metros mudados ajustam a
 * situação (menos de 5 cm = esgotado; o esgotado que volta a ter tecido = disponível) se ela não vier junto.
 * @returns { data: rolo, avisos: [texto] }
 */
export async function atualizarRolo(id, dados, { userId = null, ip = null } = {}) {
  const rid = idDoRolo(id);
  const v = validarRolo(dados, { parcial: true });
  if (!Object.keys(v).length) throw new HttpError(422, 'Nada para alterar — envie ao menos um campo do rolo');
  const avisos = [];
  const row = await emTransacao(async (c) => {
    const atual = await roloTravado(c, rid);
    const reservas = atual.reservas;
    const mudouTecido = chaveDoRolo(atual) !== chaveDoRolo({ ...atual, ...v });
    if (mudouTecido && reservas.length) {
      throw new HttpError(409, `O rolo ${atual.codigo} está reservado para o plano de ${pedidosDe(reservas)} — o tecido, a cor e a largura dele não mudam enquanto houver reserva (registre a sobra, dê a baixa do pedido ou reemita o plano).`);
    }
    if (mudouTecido && atual.grupo && !('grupo' in v)) {
      v.grupo = null;
      avisos.push(`O rolo ${atual.codigo} saiu do grupo de iguais «${atual.grupo}» porque mudou o tecido, a cor ou a largura — marque de novo se ele for igual a outros rolos.`);
    }
    if ('metros' in v && !('situacao' in v) && v.metros !== arred2(Number(atual.metros))) v.situacao = situacaoPelosMetros(atual.situacao, v.metros);
    const metrosFinal = 'metros' in v ? v.metros : Number(atual.metros);
    // 08/12/2026 (revisão da etiqueta do rolo): corrigir só a ENTRADA de um rolo cadastrado com os metros errados deixava
    // os metros de hoje — o que o plano de corte usa — com o número errado. Não é recusado (o rolo pode ter sido medido
    // de novo), mas é avisado: mais metros hoje do que na entrada quase sempre é cadastro a corrigir
    const entradaFinal = 'metros_entrada' in v ? v.metros_entrada : (atual.metros_entrada == null ? null : Number(atual.metros_entrada));
    if (('metros' in v || 'metros_entrada' in v) && entradaFinal != null && metrosFinal > entradaFinal + 0.01) {
      avisos.push(`O rolo ${atual.codigo} ficou com MAIS metros hoje (${fmtNum(metrosFinal, 2)} m) do que na entrada (${fmtNum(entradaFinal, 2)} m). "Metros hoje" é o que o plano de corte usa; "Metros na entrada", o número grande da etiqueta — no rolo que ainda não foi usado os dois são iguais. Confira e, se a entrada mudou, imprima a etiqueta de novo.`);
    }
    const reservado = somaReservas(reservas);
    if (reservas.length && reservado > metrosFinal + 0.01) {
      avisos.push(`O rolo ${atual.codigo} tem ${fmtNum(reservado, 2)} m reservados (${pedidosDe(reservas)}) e fica com ${fmtNum(metrosFinal, 2)} m — o plano conta com mais tecido do que o rolo tem: reemita o plano do pedido.`);
    }
    const sitFinal = v.situacao || atual.situacao;
    if (reservas.length && sitFinal !== 'disponivel' && atual.situacao === 'disponivel') {
      avisos.push(`O rolo ${atual.codigo} está reservado para o plano de ${pedidosDe(reservas)}: ${sitFinal}, ele sai do estoque disponível, mas a reserva fica até a baixa, a sobra ou a reemissão do plano.`);
    }
    const cols = Object.keys(v).filter((k) => COLUNAS_EDITAVEIS.includes(k));
    const { rows } = await c.query(
      `UPDATE pcp_tecido_rolos SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')}, atualizado_em = now() WHERE id = $1 RETURNING *`,
      [rid, ...cols.map((k) => v[k])],
    );
    return { ...rows[0], reservas };
  });
  await audit(userId, 'pcp', 'tecido.rolo.editar', { entityType: 'tecido_rolo', entityId: row.codigo, ip });
  return { data: formatarRolo(row), avisos };
}

/**
 * Marca os rolos como IGUAIS (sem diferença entre si) — ou desmarca (`grupo` null/''). Para marcar, os rolos
 * têm de ser do mesmo tecido, cor e largura (422). Sem `grupo`: se os selecionados já têm UM rótulo, os outros
 * entram nele; senão, um rótulo novo (o próximo livre no tecido).
 * @returns { grupo (null = desmarcados), data: [rolos] }
 */
export async function marcarIguais(ids, grupo, { userId = null, ip = null } = {}) {
  const lista = [...new Set((Array.isArray(ids) ? ids : []).map(Number))];
  if (!lista.length || lista.some((n) => !Number.isInteger(n) || n <= 0 || n > MAX_ID)) throw erroDeCampo('Selecione os rolos (ids)', 'ids');
  if (lista.length > 500) throw erroDeCampo('No máximo 500 rolos de uma vez', 'ids');
  const g = grupo === undefined ? undefined : validarRolo({ grupo }, { parcial: true }).grupo; // '' e null = desmarcar
  const desmarcar = g === null;
  const out = await emTransacao(async (c) => {
    const { rows } = await c.query('SELECT * FROM pcp_tecido_rolos WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [lista]);
    const faltam = lista.filter((n) => !rows.some((r) => Number(r.id) === n));
    if (faltam.length) throw new HttpError(404, `Rolo(s) não encontrado(s): ${faltam.map((n) => `#${n}`).join(', ')}`);
    let rotulo = null;
    if (!desmarcar) {
      conferirMesmoTecido(rows);
      if (g) rotulo = g;
      else {
        const doSelecionado = [...new Set(rows.map((r) => r.grupo).filter(Boolean))];
        rotulo = doSelecionado.length === 1 ? doSelecionado[0] : proximoGrupo(await gruposDoTecido(c, rows[0]));
      }
    }
    const { rows: feitos } = await c.query('UPDATE pcp_tecido_rolos SET grupo = $2, atualizado_em = now() WHERE id = ANY($1::int[]) RETURNING codigo', [lista, rotulo]);
    return { rotulo, codigos: feitos.map((r) => r.codigo) };
  });
  for (const codigo of out.codigos) {
    await audit(userId, 'pcp', desmarcar ? 'tecido.rolo.iguais.desfazer' : 'tecido.rolo.iguais', { entityType: 'tecido_rolo', entityId: codigo, ip });
  }
  return { grupo: out.rotulo, data: await listarRolos({ ids: lista }) };
}

/**
 * ETIQUETA DO ROLO (08/12/2026): registra que as etiquetas destes rolos foram impressas (+1 em `etiqueta_vezes`,
 * `etiqueta_em` = agora; uma linha de auditoria por rolo) e devolve os rolos — o que a etiqueta imprime — na ORDEM
 * pedida. Não mexe em metros, reservas nem `atualizado_em` (não é edição do rolo), por isso não usa a trava do
 * estoque. Rolo que não existe mais (excluído por outra pessoa com a tela aberta) vai em `faltando`; nenhum = 404.
 * @returns { data: [rolos], faltando: [ids] }
 */
export async function registrarEtiquetas(ids, { userId = null, ip = null } = {}) {
  const lista = lerIdsDasEtiquetas(ids);
  const { rows } = await q(
    'UPDATE pcp_tecido_rolos SET etiqueta_vezes = etiqueta_vezes + 1, etiqueta_em = now() WHERE id = ANY($1::int[]) RETURNING id, codigo',
    [lista],
  );
  if (!rows.length) throw new HttpError(404, 'Nenhum dos rolos foi encontrado — recarregue a lista.');
  for (const r of rows) {
    await audit(userId, 'pcp', 'tecido.rolo.etiqueta', { entityType: 'tecido_rolo', entityId: r.codigo, ip });
  }
  const achados = await listarRolos({ ids: lista });
  const ordem = new Map(lista.map((n, i) => [n, i]));
  return {
    data: achados.sort((a, b) => ordem.get(a.id) - ordem.get(b.id)),
    faltando: lista.filter((n) => !rows.some((r) => Number(r.id) === n)),
  };
}

/**
 * Solta as reservas de um pedido EXCLUÍDO: `pcp_tecido_reservas.pedido` é texto, sem cascata — sem isto o rolo
 * ficava com os metros presos para sempre (revisão 07/12/2026). @returns [{ rolo_id, metros }]
 */
export async function soltarReservasDoPedido(pedido) {
  const ped = String(pedido || '').trim();
  if (!ped) return [];
  return emTransacao(async (c) => {
    const { rows } = await c.query('DELETE FROM pcp_tecido_reservas WHERE pedido = $1 RETURNING rolo_id, metros', [ped]);
    await c.query('DELETE FROM pcp_tecido_descontado WHERE pedido = $1', [ped]);
    return rows;
  });
}

/**
 * Registra a SOBRA medida no rolo depois do corte: o rolo passa a ter `metros` e as reservas dele são limpas —
 * só as de `pedido`; sem `pedido`, as do ÚNICO pedido que reservou (reservado por 2+ pedidos = 422 pedindo o pedido).
 * Menos de 5 cm = esgotado.
 * @returns { data: rolo, antes, reservas_removidas: [{ pedido, metros }], avisos }
 */
export async function registrarSobra(id, { metros, pedido = null } = {}, { userId = null, ip = null } = {}, { cortadoNoRolo = null } = {}) {
  const rid = idDoRolo(id);
  const n = lerMedida(metros, 'm');
  if (n == null) throw erroDeCampo('Informe os metros que sobraram no rolo (medidos)', 'metros');
  if (Number.isNaN(n) || arred2(n) < 0 || arred2(n) > MAX_METROS_ROLO) throw erroDeCampo(`Metros inválidos — de 0 a ${fmtNum(MAX_METROS_ROLO)} m, com vírgula nos decimais (ex.: 12,5)`, 'metros');
  const m = arred2(n);
  const ped = pedido == null || String(pedido).trim() === '' ? null : String(pedido).trim();
  const avisos = [];
  const out = await emTransacao(async (c) => {
    const atual = await roloTravado(c, rid);
    if (!ped) {
      // Sem o pedido, só limpa quando a reserva é de UM pedido: com dois ou mais, soltaria a reserva de quem
      // ainda vai cortar (revisão 07/12/2026).
      const { rows: donos } = await c.query('SELECT DISTINCT pedido FROM pcp_tecido_reservas WHERE rolo_id = $1 ORDER BY pedido', [rid]);
      if (donos.length > 1) {
        throw erroDeCampo(`O rolo ${atual.codigo} está reservado para ${donos.length} pedidos (${donos.map((d) => d.pedido).join(', ')}) — escolha de qual pedido o corte terminou, para não soltar a reserva dos outros.`, 'pedido');
      }
    }
    const { rows: removidas } = await c.query(
      `DELETE FROM pcp_tecido_reservas WHERE rolo_id = $1 ${ped ? 'AND pedido = $2' : ''} RETURNING pedido, metros`,
      ped ? [rid, ped] : [rid],
    );
    if (ped && !removidas.length) avisos.push(`O rolo ${atual.codigo} não tinha reserva do pedido ${ped} — só os metros foram atualizados.`);
    // 14/12/2026 (R3-01) — a sobra é medida DEPOIS do corte: o que o pedido já cortou deste rolo saiu dos metros dele. Fica
    // registrado, para a reemissão não reservar de novo nem descontar outra vez essas mantas
    const donos = [...new Set([...(ped ? [ped] : []), ...removidas.map((x) => x.pedido)])];
    if (cortadoNoRolo) for (const dono of donos) {
      let cortado = null;
      try { cortado = Number((await cortadoNoRolo(dono)).get(rid)) || 0; } catch (e) {
        avisos.push(`Não deu para conferir o que o pedido ${dono} já cortou deste rolo (${e.message}) — se a reemissão pedir os metros de novo, marque o já cortado e registre a sobra outra vez.`);
        continue;
      }
      if (cortado > 0.009) {
        await c.query(`INSERT INTO pcp_tecido_descontado (pedido, rolo_id, metros, origem, em) VALUES ($1, $2, $3, 'sobra', now())
          ON CONFLICT (pedido, rolo_id) DO UPDATE SET metros = EXCLUDED.metros, origem = 'sobra', em = now()`, [dono, rid, arred2(cortado)]);
      } else await c.query('DELETE FROM pcp_tecido_descontado WHERE pedido = $1 AND rolo_id = $2', [dono, rid]);
    }
    const { rows } = await c.query(
      'UPDATE pcp_tecido_rolos SET metros = $2, situacao = $3, atualizado_em = now() WHERE id = $1 RETURNING *',
      [rid, m, situacaoPelosMetros(atual.situacao, m)],
    );
    // a sobra MAIOR que a entrada (rev. 09/12/2026): um "125" digitado no lugar de "12,5" — o plano passaria a contar com
    // tecido que o rolo não tem (o mesmo aviso do Editar)
    if (atual.metros_entrada != null && m > Number(atual.metros_entrada) + 0.01) {
      avisos.push(`O rolo ${atual.codigo} ficou com MAIS metros (${fmtNum(m, 2)} m) do que na entrada (${fmtNum(Number(atual.metros_entrada), 2)} m). "Metros hoje" é o que o plano de corte usa — confira a medida (a vírgula) e, se errou, registre a sobra de novo.`);
    }
    const { rows: ficaram } = await c.query('SELECT pedido, metros, versao FROM pcp_tecido_reservas WHERE rolo_id = $1 ORDER BY pedido', [rid]);
    if (ficaram.length && somaReservas(ficaram) > m + 0.01) {
      avisos.push(`O rolo ${atual.codigo} ainda tem ${fmtNum(somaReservas(ficaram), 2)} m reservados (${pedidosDe(ficaram)}) e ficou com ${fmtNum(m, 2)} m — reemita o plano desse pedido.`);
    }
    return { row: { ...rows[0], reservas: ficaram }, antes: arred2(Number(atual.metros)), removidas };
  });
  await audit(userId, 'pcp', 'tecido.rolo.sobra', { entityType: 'tecido_rolo', entityId: out.row.codigo, ip });
  return {
    data: formatarRolo(out.row),
    antes: out.antes,
    reservas_removidas: out.removidas.map((x) => ({ pedido: x.pedido, metros: arred2(Number(x.metros)) })),
    avisos,
  };
}

/**
 * BAIXA PELO PLANO de um pedido (depois do corte): cada rolo reservado para o pedido perde o que o plano
 * reservou (nunca abaixo de 0; menos de 5 cm = esgotado) e a reserva some. Sem reserva = 404.
 * @returns { pedido, metros (o total baixado), rolos: [{ id, codigo, colecao, cor, largura_m, versao, antes, baixado, depois, situacao_antes, situacao }] }
 */
export async function baixaPeloPlano(pedido, { userId = null, ip = null } = {}) {
  const codigo = String(pedido ?? '').trim();
  if (!codigo) throw erroDeCampo('Informe o pedido', 'pedido');
  const rolos = await emTransacao(async (c) => {
    const { rows } = await c.query(
      `SELECT x.id AS reserva_id, x.metros AS reservado, x.versao AS reserva_versao, r.*
       FROM pcp_tecido_reservas x JOIN pcp_tecido_rolos r ON r.id = x.rolo_id
       WHERE x.pedido = $1 ORDER BY r.codigo
       FOR UPDATE OF r, x`,
      [codigo],
    );
    if (!rows.length) throw new HttpError(404, `Nenhuma reserva de tecido para o pedido ${codigo} — o plano emitido dele não usa rolos do estoque, ou a baixa já foi dada.`);
    const feitos = [];
    for (const r of rows) {
      const b = baixaNoRolo(r, r.reservado);
      await c.query('UPDATE pcp_tecido_rolos SET metros = $2, situacao = $3, atualizado_em = now() WHERE id = $1', [r.id, b.depois, b.situacao]);
      await c.query('DELETE FROM pcp_tecido_reservas WHERE id = $1', [r.reserva_id]);
      // R3-01 — o que a baixa tirou do rolo está consumido: a reemissão não reserva de novo (até o já cortado do rolo)
      await c.query(`INSERT INTO pcp_tecido_descontado (pedido, rolo_id, metros, origem, em) VALUES ($1, $2, $3, 'baixa', now())
        ON CONFLICT (pedido, rolo_id) DO UPDATE SET metros = pcp_tecido_descontado.metros + EXCLUDED.metros, origem = 'baixa', em = now()`, [codigo, r.id, b.baixado]);
      feitos.push({
        id: Number(r.id), codigo: r.codigo, colecao: r.colecao, cor: r.cor ?? '', largura_m: arred3(Number(r.largura_m)),
        versao: r.reserva_versao == null ? null : Number(r.reserva_versao),
        antes: b.antes, baixado: b.baixado, depois: b.depois, situacao_antes: r.situacao, situacao: b.situacao,
      });
    }
    return feitos;
  });
  for (const r of rolos) await audit(userId, 'pcp', 'tecido.rolo.baixa', { entityType: 'tecido_rolo', entityId: r.codigo, ip });
  await audit(userId, 'pcp', 'tecido.baixa_pedido', { entityType: 'pcp_pedido', entityId: codigo, ip });
  return { pedido: codigo, metros: arred2(rolos.reduce((a, r) => a + r.baixado, 0)), rolos };
}

/** Exclui um rolo — só sem reserva (com reserva: 409, use Inativar). @returns { ok, codigo } */
export async function excluirRolo(id, { userId = null, ip = null } = {}) {
  const rid = idDoRolo(id);
  const atual = await emTransacao(async (c) => {
    const rolo = await roloTravado(c, rid);
    if (rolo.reservas.length) {
      throw new HttpError(409, `O rolo ${rolo.codigo} está reservado para o plano de ${pedidosDe(rolo.reservas)} — não dá para excluir. Use “Inativar”: ele sai do estoque e o histórico fica.`);
    }
    await c.query('DELETE FROM pcp_tecido_rolos WHERE id = $1', [rid]);
    return rolo;
  });
  await audit(userId, 'pcp', 'tecido.rolo.excluir', { entityType: 'tecido_rolo', entityId: atual.codigo, ip });
  return { ok: true, codigo: atual.codigo };
}
