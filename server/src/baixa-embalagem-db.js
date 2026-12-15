/**
 * A BAIXA MANUAL DA EMBALAGEM pelo Lote de produção (15/12/2026, 2026.12.15b) — o banco. A regra (o caminho de cada peça, o que
 * fazer e o que desfazer) é `baixa-embalagem.js` / `caminho-producao.js` (puros, com teste).
 *
 * Gravar: numa transação, sob a MESMA trava por pedido da emissão do plano e da baixa do Já cortado — as etapas que faltam no
 * caminho de cada peça recebem o início (se faltar) e o fim no mesmo instante, por quem deu a baixa, à mão (`*_manual`); a peça
 * recebe a baixa (`conclusao` = hoje), o item é sincronizado e o status do item vai ao do último setor (como a bipagem). O que foi
 * criado ou mudado fica no registro (`pcp_baixas_manuais`) — é por ele que o DESFAZER volta exatamente aquilo (nunca a etapa da
 * bipagem nem a do Já cortado). Depois da transação, os efeitos da bipagem (`bipagem-efeitos.js`): a saída de materiais no Compras
 * na 1ª etapa da peça e o ciclo do pedido no Comercial (EMBALADO quando o pedido inteiro fica embalado).
 */
import { pool, q } from './db.js';
import { HttpError } from './util.js';
import { filaDoPedido, carregarProducaoCfg } from './producao-pedido.js';
import { oQueAPecaCorta } from './producao.js';
import { contextoDoCaminho, setorDaMontagem } from './caminho-producao.js';
import { lerCorpoDaBaixa, planoDaBaixa, planoDoDesfazer, MOTIVOS_DA_PULADA } from './baixa-embalagem.js';
import { sincronizarConclusaoItem, statusDosItensPelaBaixa, baixarMateriaisDasPecas, avancarCicloDoPedido } from './bipagem-efeitos.js';
import { ehPedidoComercial } from './comercial-client.js';

/** a mesma trava por pedido da emissão do plano e da baixa do Já cortado (`corte-feito-db.js`) */
const TRAVA = (codigo) => `pcp:emissao:${codigo}`;

/** o que cada peça tem para cortar, pelo plano EMITIDO em vigor (sem plano: vazio — o caminho supõe o tecido e os perfis) */
async function precisaDoPlano(exec, codigo) {
  const { rows } = await exec(`SELECT plano->'pecas' AS pecas FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1`, [codigo]);
  const m = new Map();
  for (const p of (rows[0] && Array.isArray(rows[0].pecas) ? rows[0].pecas : [])) m.set(Number(p.id), oQueAPecaCorta(p));
  return m;
}

/** a auditoria por peça, numa inserção só (nunca derruba a operação — já gravada quando chegamos aqui) */
async function auditarPecas(userId, acao, ids) {
  if (!ids.length) return;
  try {
    await q(`INSERT INTO audit_log (user_id, app, action, entity_type, entity_id)
             SELECT $1, 'pcp', $2, 'pcp_peca', x::text FROM unnest($3::bigint[]) AS x`, [userId, acao, ids]);
  } catch (e) { console.error(`[audit] Falha ao gravar auditoria (${acao}): ${e.message}`); }
}

const nomeDoSetor = (ctx, sid) => ctx.nome.get(Number(sid)) || `#${sid}`;

/**
 * DAR BAIXA NA EMBALAGEM (ou só simular). `corpo` = { pedido, pecas: [ids] | etiquetas: [códigos], simular?, descricao? }.
 * @returns { pedido, simulado, embalagem: { setor_id, setor }, pecas, etapas, por_setor[], lista: [{ id, etiqueta, numero, faltam: [setor] }],
 *            puladas: [{ peca?, etiqueta?, motivo, motivo_texto, pedido? }], baixa: { id, em, por } | null, efeitos? }
 */
export async function baixaDaEmbalagem(corpo, { userId = null, userNome = null } = {}) {
  const alvo = lerCorpoDaBaixa(corpo);
  if (alvo.erro) throw new HttpError(422, alvo.erro);
  const codigo = alvo.pedido;
  const descricao = String((corpo && corpo.descricao) || '').trim().slice(0, 150) || null;
  // o cadastro (o roteiro de cada peça, os setores) fora da transação; as peças e as etapas, dentro dela (travadas)
  const [{ pecas: fila, setores }, cfg] = await Promise.all([filaDoPedido(codigo), carregarProducaoCfg()]);
  if (!fila.length) throw new HttpError(404, `Pedido ${codigo} não encontrado`);
  const ctx = contextoDoCaminho(setores, { setoresCorte: cfg.setores_de_corte });
  if (!ctx.embalagem) throw new HttpError(422, 'A fábrica não tem setor de embalagem (todos os setores ativos são de corte): cadastre-o em Setores.');
  // "até a Montagem" (2026.12.15c): fecha só as etapas até a Montagem e a peça NÃO é embalada (a embalagem continua por fazer)
  const montagem = alvo.ate === 'montagem' ? setorDaMontagem(ctx) : null;
  if (alvo.ate === 'montagem' && !montagem) throw new HttpError(422, 'A fábrica não tem setor de montagem (um setor com «Montagem» no nome, antes da Embalagem): cadastre-o em Setores.');
  const alvoSetor = montagem || ctx.embalagem;
  const roteiroDe = new Map(fila.map((p) => [Number(p.id), p.roteiro || []]));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [TRAVA(codigo)]);
    const exec = (sql, p) => client.query(sql, p);
    // o instante da baixa (o do banco, com a precisão inteira: é por ele que o desfazer reconhece o que esta baixa gravou)
    const { rows: ag } = await exec(`SELECT now()::text AS em, to_char(CURRENT_DATE, 'YYYY-MM-DD') AS hoje`);
    const { em, hoje } = ag[0];
    const { rows: pcs } = await exec(
      `SELECT pp.id, pp.item_id, pp.numero, pp.cod_barras, to_char(pp.conclusao, 'YYYY-MM-DD') AS conclusao
       FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1 ORDER BY pp.item_id, pp.numero FOR UPDATE OF pp`, [codigo]);
    const { rows: ets } = await exec(
      `SELECT e.peca_id, e.setor_id, e.inicio, e.fim FROM pcp_peca_etapas e
       JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1 FOR UPDATE OF e`, [codigo]);
    const etapasDe = new Map();
    for (const e of ets) { const k = Number(e.peca_id); if (!etapasDe.has(k)) etapasDe.set(k, []); etapasDe.get(k).push({ setor_id: Number(e.setor_id), inicio: e.inicio, fim: e.fim }); }
    const pecas = pcs.map((p) => ({ ...p, id: Number(p.id), item_id: Number(p.item_id), roteiro: roteiroDe.get(Number(p.id)) || [], etapas: etapasDe.get(Number(p.id)) || [] }));
    // as etiquetas digitadas que não são deste pedido: de outro pedido, ou desconhecidas
    const outros = new Map();
    if (alvo.etiquetas) {
      const deste = new Set(pecas.filter((p) => p.cod_barras).map((p) => String(p.cod_barras).trim().toUpperCase()));
      const fora = alvo.etiquetas.filter((e) => !deste.has(e));
      if (fora.length) {
        const { rows } = await exec(`SELECT upper(btrim(pp.cod_barras)) AS cod, i.pedido FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE upper(btrim(pp.cod_barras)) = ANY($1::text[])`, [fora]);
        for (const r of rows) outros.set(r.cod, r.pedido);
      }
    }
    const plano = planoDaBaixa({ pecas, alvo, outros, precisaDe: await precisaDoPlano(exec, codigo), ctx, ateSetor: montagem ? montagem.id : null });
    const out = {
      pedido: codigo, simulado: alvo.simular, ate: alvo.ate, embalagem: { setor_id: ctx.embalagem.id, setor: ctx.embalagem.nome },
      alvo: { setor_id: alvoSetor.id, setor: alvoSetor.nome },
      pecas: plano.baixar.length, etapas: plano.etapas,
      por_setor: plano.por_setor,
      lista: plano.baixar.map((b) => ({ id: b.peca, etiqueta: b.etiqueta, numero: b.numero, faltam: b.etapas.map((e) => nomeDoSetor(ctx, e.setor)) })),
      puladas: plano.puladas.map((x) => ({ ...x, motivo_texto: MOTIVOS_DA_PULADA[x.motivo] || x.motivo })),
      baixa: null,
    };
    if (alvo.simular || !plano.baixar.length) { await client.query('ROLLBACK'); return out; }

    // 1) as etapas que não existem: início e fim agora, à mão (a que outra pessoa criou no meio do caminho vai para o passo 2)
    const novas = []; const existentes = [];
    for (const b of plano.baixar) for (const e of b.etapas) (e.criar ? novas : existentes).push({ peca: b.peca, setor: e.setor, item: b.item });
    const criadas = [];
    if (novas.length) {
      const { rows } = await exec(
        `INSERT INTO pcp_peca_etapas (peca_id, setor_id, inicio, inicio_por, fim, fim_por, inicio_manual, fim_manual)
         SELECT v.peca, v.setor, $3::timestamptz, $4, $3::timestamptz, $4, true, true FROM unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         ON CONFLICT (peca_id, setor_id) DO NOTHING RETURNING peca_id, setor_id`,
        [novas.map((x) => x.peca), novas.map((x) => x.setor), em, userId]);
      const feitas = new Set(rows.map((r) => `${Number(r.peca_id)}|${Number(r.setor_id)}`));
      for (const x of novas) (feitas.has(`${x.peca}|${x.setor}`) ? criadas : existentes).push(x);
    }
    // 2) as etapas que existem sem o fim (começadas na bipagem, por exemplo): o fim agora — e o início, se faltar — guardando o de antes
    let atualizadas = [];
    if (existentes.length) {
      const { rows } = await exec(
        `WITH alvo AS (
           SELECT e.id, e.inicio, e.inicio_por, e.inicio_manual, e.fim_por, e.fim_manual
           FROM pcp_peca_etapas e JOIN unnest($1::bigint[], $2::bigint[]) AS v(peca, setor) ON e.peca_id = v.peca AND e.setor_id = v.setor
           WHERE e.fim IS NULL)
         UPDATE pcp_peca_etapas e SET
           inicio_manual = CASE WHEN alvo.inicio IS NULL THEN true ELSE e.inicio_manual END,
           inicio        = COALESCE(alvo.inicio, $3::timestamptz),
           inicio_por    = CASE WHEN alvo.inicio IS NULL THEN $4 ELSE e.inicio_por END,
           fim = $3::timestamptz, fim_por = $4, fim_manual = true
         FROM alvo WHERE e.id = alvo.id
         RETURNING e.peca_id, e.setor_id, alvo.inicio AS inicio_antes, alvo.inicio_por AS inicio_por_antes, alvo.inicio_manual AS inicio_manual_antes,
                   alvo.fim_por AS fim_por_antes, alvo.fim_manual AS fim_manual_antes`,
        [existentes.map((x) => x.peca), existentes.map((x) => x.setor), em, userId]);
      atualizadas = rows;
    }
    // 3) a BAIXA da peça (como o fim do setor final na bipagem) e a conclusão do item
    const { rows: concluidas } = montagem ? { rows: [] } : await exec(
      `UPDATE pcp_pecas SET conclusao = $2::date, concluida_por = $3, updated_at = now()
       WHERE id = ANY($1::bigint[]) AND conclusao IS NULL RETURNING id, item_id`, [plano.baixar.map((b) => b.peca), hoje, userId]);
    const itens = [...new Set(concluidas.map((r) => Number(r.item_id)))];
    for (const it of itens) await sincronizarConclusaoItem(exec, it);
    // 4) o STATUS do item, como a bipagem: o do último setor (a Embalagem, ou a Montagem), se nenhuma peça dele já passou por um setor depois dele
    const registros = plano.baixar.map((b) => ({ item: b.item, setor: alvoSetor.id }));
    const mudados = (await statusDosItensPelaBaixa(exec, registros)).filter((x) => String(x.antes) !== String(x.depois));
    const { rows: tudo } = montagem ? { rows: [] } : await exec(
      `SELECT BOOL_AND(pp.conclusao IS NOT NULL) AS tudo FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1`, [codigo]);
    const detalhe = {
      em, hoje, por: userId, por_nome: userNome || null, ate: alvo.ate,
      ...(montagem ? { setor: montagem.id, depois: montagem.depois } : {}),
      etapas: [
        ...criadas.map((x) => ({ peca: x.peca, setor: x.setor, criada: true })),
        ...atualizadas.map((r) => ({
          peca: Number(r.peca_id), setor: Number(r.setor_id), criada: false,
          inicio_antes: r.inicio_antes ? new Date(r.inicio_antes).toISOString() : null,
          inicio_por_antes: r.inicio_por_antes == null ? null : Number(r.inicio_por_antes), inicio_manual_antes: r.inicio_manual_antes === true,
          fim_por_antes: r.fim_por_antes == null ? null : Number(r.fim_por_antes), fim_manual_antes: r.fim_manual_antes === true,
        })),
      ],
      pecas: concluidas.map((r) => ({ id: Number(r.id), item: Number(r.item_id) })),
      itens: mudados.map((x) => ({ id: Number(x.id), antes: x.antes == null ? null : Number(x.antes), depois: x.depois == null ? null : Number(x.depois) })),
      primeiras: plano.baixar.filter((b) => b.primeira).map((b) => b.peca),
      pedido_embalado: !!(tudo[0] && tudo[0].tudo),
      ...(alvo.etiquetas ? { etiquetas: alvo.etiquetas.length } : {}),
    };
    // as peças que a baixa mexeu: na embalagem, as embaladas; na montagem, as que tiveram etapa fechada
    const mexidas = montagem ? [...new Set(detalhe.etapas.map((e) => e.peca))] : concluidas.map((r) => Number(r.id));
    if (!mexidas.length) { await client.query('ROLLBACK'); out.pecas = 0; out.etapas = 0; return out; }
    const { rows: reg } = await exec(
      `INSERT INTO pcp_baixas_manuais (pedido, tipo, descricao, pecas, etapas, detalhe, por, por_nome, em)
       VALUES ($1, $9, $2, $3, $4, $5::jsonb, $6, $7, $8::timestamptz) RETURNING id`,
      [codigo, descricao, mexidas.length, detalhe.etapas.length, JSON.stringify(detalhe), userId, userNome || null, em, alvo.ate]);
    await client.query('COMMIT');
    out.baixa = { id: Number(reg[0].id), em, por: userNome || null };
    out.pecas = mexidas.length;
    out.etapas = detalhe.etapas.length;
    // depois da transação: a auditoria por peça e os efeitos da bipagem (sem atrasar a resposta)
    await auditarPecas(userId, `${alvo.ate}.baixa_manual`, mexidas);
    baixarMateriaisDasPecas(detalhe.primeiras, `${userNome || 'PCP'} (baixa da ${alvo.ate})`);
    avancarCicloDoPedido(codigo, { comecou: detalhe.etapas.some((e) => e.criada || !e.inicio_antes), concluiu: concluidas.length > 0, quem: userNome });
    out.efeitos = { primeiras: detalhe.primeiras.length, pedido_embalado: detalhe.pedido_embalado, comercial: ehPedidoComercial(codigo) };
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * DESFAZER uma baixa da embalagem: volta exatamente o que ELA gravou (`planoDoDesfazer`) — apaga a etapa que ela criou, devolve o
 * início/fim de antes da que ela completou, reabre a peça, devolve o status do item que ela pôs (se ninguém mexeu). Fica: a saída
 * de materiais no Compras e o status do pedido no Comercial (não são estornados sozinhos — `fica.texto`).
 */
export async function desfazerBaixaDaEmbalagem(id, { userId = null, userNome = null } = {}) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(422, 'Baixa inválida.');
  const { rows: r0 } = await q(`SELECT pedido FROM pcp_baixas_manuais WHERE id = $1 AND tipo IN ('embalagem', 'montagem')`, [n]);
  if (!r0[0]) throw new HttpError(404, 'Baixa (da embalagem ou da montagem) não encontrada.');
  const codigo = r0[0].pedido;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [TRAVA(codigo)]);
    const exec = (sql, p) => client.query(sql, p);
    const { rows: rr } = await exec(`SELECT id, pedido, tipo, detalhe, desfeita_em FROM pcp_baixas_manuais WHERE id = $1 FOR UPDATE`, [n]);
    const tipo = rr[0].tipo;
    if (rr[0].desfeita_em) throw new HttpError(409, 'Esta baixa já foi desfeita.', { codigo: 'ja_desfeita' });
    const d = rr[0].detalhe || {};
    const pares = d.etapas || [];
    const { rows: ets } = pares.length ? await exec(
      `SELECT e.peca_id, e.setor_id, (e.inicio = $3::timestamptz) AS inicio_da_baixa, (e.fim = $3::timestamptz) AS fim_da_baixa,
              e.inicio_por, e.fim_por, e.inicio_manual, e.fim_manual
       FROM pcp_peca_etapas e JOIN unnest($1::bigint[], $2::bigint[]) AS v(peca, setor) ON e.peca_id = v.peca AND e.setor_id = v.setor
       FOR UPDATE OF e`, [pares.map((x) => x.peca), pares.map((x) => x.setor), d.em]) : { rows: [] };
    const ids = (d.pecas || []).map((x) => Number(x.id));
    const { rows: pcs } = ids.length ? await exec(
      `SELECT id, to_char(conclusao, 'YYYY-MM-DD') AS conclusao, concluida_por FROM pcp_pecas WHERE id = ANY($1::bigint[]) FOR UPDATE`, [ids]) : { rows: [] };
    // a baixa da MONTAGEM: a peça que seguiu adiante depois dela (embalada, ou com etapa num setor depois da Montagem) fica como está
    const pids = [...new Set(pares.map((x) => Number(x.peca)))];
    const { rows: sg } = tipo === 'montagem' && pids.length ? await exec(
      `SELECT pp.id FROM pcp_pecas pp WHERE pp.id = ANY($1::bigint[]) AND (pp.conclusao IS NOT NULL OR EXISTS (
         SELECT 1 FROM pcp_peca_etapas e WHERE e.peca_id = pp.id AND e.setor_id = ANY($2::bigint[]) AND (e.inicio IS NOT NULL OR e.fim IS NOT NULL)))`,
      [pids, (d.depois || []).map(Number)]) : { rows: [] };
    const plano = planoDoDesfazer(d, { etapas: ets, pecas: pcs, seguiram: new Set(sg.map((r) => Number(r.id))) });
    if (plano.apagar.length) {
      await exec(`DELETE FROM pcp_peca_etapas e USING unnest($1::bigint[], $2::bigint[]) AS v(peca, setor) WHERE e.peca_id = v.peca AND e.setor_id = v.setor`,
        [plano.apagar.map((x) => x.peca), plano.apagar.map((x) => x.setor)]);
    }
    if (plano.restaurar.length) {
      const R = plano.restaurar;
      await exec(
        `UPDATE pcp_peca_etapas e SET fim = NULL, fim_por = v.fim_por, fim_manual = v.fim_manual,
           inicio = CASE WHEN v.volta_inicio THEN NULL ELSE e.inicio END,
           inicio_por = CASE WHEN v.volta_inicio THEN v.inicio_por ELSE e.inicio_por END,
           inicio_manual = CASE WHEN v.volta_inicio THEN v.inicio_manual ELSE e.inicio_manual END
         FROM unnest($1::bigint[], $2::bigint[], $3::bool[], $4::bigint[], $5::bool[], $6::bigint[], $7::bool[])
           AS v(peca, setor, volta_inicio, inicio_por, inicio_manual, fim_por, fim_manual)
         WHERE e.peca_id = v.peca AND e.setor_id = v.setor`,
        [R.map((x) => x.peca), R.map((x) => x.setor), R.map((x) => x.inicio), R.map((x) => x.inicio_por_antes), R.map((x) => x.inicio_manual_antes), R.map((x) => x.fim_por_antes), R.map((x) => x.fim_manual_antes)]);
    }
    let itens = [];
    if (plano.reabrir.length) {
      const { rows } = await exec(`UPDATE pcp_pecas SET conclusao = NULL, concluida_por = NULL, updated_at = now() WHERE id = ANY($1::bigint[]) RETURNING item_id`, [plano.reabrir]);
      itens = [...new Set(rows.map((r) => Number(r.item_id)))];
      for (const it of itens) await sincronizarConclusaoItem(exec, it);
    }
    // o status do item volta ao de antes da baixa só quando ainda é o que ela pôs
    const voltaram = [];
    for (const x of d.itens || []) {
      const { rowCount } = await exec(`UPDATE pcp_itens SET status_id = $2, updated_at = now() WHERE id = $1 AND status_id IS NOT DISTINCT FROM $3`, [x.id, x.antes, x.depois]);
      if (rowCount) voltaram.push(Number(x.id));
    }
    // o que FICA: a saída de materiais no Compras das peças que começaram nesta baixa, e o pedido no Comercial
    const prim = (d.primeiras || []).map(Number);
    const { rows: comp } = prim.length ? await exec(`SELECT id FROM pcp_pecas WHERE id = ANY($1::bigint[]) AND materiais_baixados_em IS NOT NULL ORDER BY id`, [prim]) : { rows: [] };
    const texto = [];
    if (comp.length) texto.push(`${comp.length} peça(s) tiveram a SAÍDA DE MATERIAIS lançada no Compras por esta baixa — desfazer NÃO estorna: faça o estorno à mão no Compras, se for o caso.`);
    if (ehPedidoComercial(codigo)) texto.push(d.pedido_embalado ? 'O pedido no Comercial pode ter passado a EMBALADO com esta baixa — o desfazer não volta o status do pedido no Comercial.' : 'O pedido no Comercial continua no status em que está (o desfazer não volta o status do pedido).');
    const voltaramPecas = [...new Set([...plano.apagar, ...plano.restaurar].map((x) => Number(x.peca)))];
    const resultado = { tipo, etapas_apagadas: plano.apagar.length, etapas_restauradas: plano.restaurar.length, pecas_reabertas: plano.reabrir.length, pecas_voltaram: voltaramPecas.length, status_voltou: voltaram, ficaram: plano.ficaram };
    await exec(`UPDATE pcp_baixas_manuais SET desfeita_em = now(), desfeita_por = $2, desfeita_por_nome = $3, desfeita = $4::jsonb WHERE id = $1`,
      [n, userId, userNome || null, JSON.stringify(resultado)]);
    await client.query('COMMIT');
    await auditarPecas(userId, `${tipo}.baixa_manual_desfeita`, tipo === 'montagem' ? voltaramPecas : plano.reabrir);
    return { ok: true, id: n, pedido: codigo, ...resultado, fica: { compras_pecas: comp.map((r) => Number(r.id)), texto } };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** As últimas baixas da embalagem do pedido (a Visão geral lista, com o Desfazer). */
export async function baixasDaEmbalagem(pedido, limite = 10) {
  const codigo = String(pedido || '').trim();
  if (!codigo) return [];
  const { rows } = await q(
    `SELECT id, tipo, descricao, pecas, etapas, por_nome, to_char(em, 'YYYY-MM-DD HH24:MI') AS em,
            to_char(desfeita_em, 'YYYY-MM-DD HH24:MI') AS desfeita_em, desfeita_por_nome,
            (detalhe->>'pedido_embalado')::boolean AS pedido_embalado
     FROM pcp_baixas_manuais WHERE pedido = $1 AND tipo IN ('embalagem', 'montagem') ORDER BY id DESC LIMIT $2`, [codigo, Math.max(1, Math.min(50, Number(limite) || 10))]);
  return rows.map((r) => ({ ...r, id: Number(r.id), pecas: Number(r.pecas), etapas: Number(r.etapas) }));
}
