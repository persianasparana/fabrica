/**
 * PLANO EMITIDO e PLANEJADO × CONSUMIDO — a parte que lê e grava o banco (29/11/2026).
 * A regra (o retrato, as diferenças, as linhas planejadas, o desvio) é `plano-emitido.js`, puro.
 *
 *   · `producaoDoPedidoEmitida(pedido)` — o que os documentos mostram: o plano EMITIDO (com o andamento de
 *     agora) quando o pedido já foi emitido; senão o plano calculado na hora (como era até aqui).
 *   · `emitirPlano(pedido, …)` — fotografa o plano de agora como a próxima versão.
 *   · `consumoDoPedido` / `apontarConsumo` / `desfazerApontamento` — o planejado × consumido.
 */
import { pool, q } from './db.js';
import { HttpError } from './util.js';
import { producaoDoPedido, filaDoPedido, carregarProducaoCfg, impressoesDoPedido, SEQUENCIAS } from './producao-pedido.js';
import {
  retratoDoPlano, assinaturaDaFila, aplicarAndamento, diferencasDoPlano, linhasPlanejadas, compararConsumo,
  validarApontamento, resumoDoPlano, usoDoEstoqueNoPlano, usoPendenteDoEstoque, ETAPAS, chaveRenomeada, renomesDesde, destinoDosPerfis,
  tecidoDoPlanoMudou, corteDoTecidoComecou, pecaNoPlanoDeRolos, fraseDaTrava,
} from './plano-emitido.js';
import { gravarReservas, reservasDoPedido, descontadoDoPedido } from './tecido-estoque-db.js';

const ORIGENS = ['emissao', 'impressao', 'apontamento', 'implantacao'];

/** a emissão em vigor do pedido (a de maior versão), sem o plano — ou null */
export async function emissaoAtual(pedido, { comPlano = false } = {}) {
  const { rows } = await q(
    `SELECT id, pedido, versao, ${comPlano ? 'plano,' : ''} resumo, origem, motivo, por_nome,
            to_char(created_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1`, [pedido]);
  return rows[0] || null;
}

/** todas as versões emitidas do pedido (sem o plano) */
export async function emissoesDoPedido(pedido) {
  const { rows } = await q(
    `SELECT versao, resumo, origem, motivo, por_nome, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC`, [pedido]);
  return rows;
}

const cabecalho = (e, extra = {}) => (e ? {
  versao: Number(e.versao), quando: e.quando, por: e.por_nome || null, origem: e.origem, motivo: e.motivo || null, ...extra,
} : null);

/**
 * Os documentos de produção do pedido.
 *   · pedido EMITIDO → o retrato da emissão em vigor + o andamento de agora; `emissao.fila_mudou` diz, sem
 *     recalcular, se a fila mudou depois (peça nova/tirada, medida, coleção…);
 *   · `aoVivo` → o plano calculado AGORA (com `emissao.diferencas` contra o emitido, quando há);
 *   · pedido não emitido → o plano calculado agora, `emissao: null`.
 */
export async function producaoDoPedidoEmitida(pedido, { aoVivo = false, manterTecido = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe ?pedido=');
  const emitida = await emissaoAtual(codigo, { comPlano: true });
  if (!emitida) return { ...(await producaoDoPedido(codigo)), emissao: null };
  if (aoVivo) {
    // 12/12/2026 — `manterTecido`: o plano de agora com o tecido da emissão (só os perfis refeitos)
    const agora = await producaoDoPedido(codigo, { manterTecido });
    // sem a lista de materiais (ou sem o plano por peça, quando há peça sem Estrutura) o plano de agora está pela
    // metade: comparar diria que o tecido "sumiu" e que todas as peças trocaram de rolo — não se compara
    const f = agora.fontes || {};
    const faltaPlano = !f.plano && Number(f.estruturas || 0) < (agora.pecas || []).filter((p) => !p.so_tecido).length;
    if (!f.lista || faltaPlano) {
      return { ...agora, emissao: cabecalho(emitida, { ao_vivo: true, diferencas: null, ...(manterTecido ? { manter_tecido: true } : {}), nao_comparavel: `O Núcleo de Produtos não respondeu ${!f.lista ? 'a lista de materiais' : 'o plano de corte por peça'} agora — o plano calculado está incompleto e NÃO dá para comparar com o emitido. Tente de novo em instantes; o plano emitido (versão ${Number(emitida.versao)}) continua valendo.` }) };
    }
    const diferencas = diferencasDoPlano(emitida.plano, agora);
    // 07/12/2026 — a TRAVA DO CORTE COMEÇADO: a tela avisa ANTES do clique que a reemissão será recusada
    const trava = diferencas.iguais ? null : await travaDoCorte(codigo, emitida.plano, agora).catch(() => null);
    return { ...agora, emissao: cabecalho(emitida, { ao_vivo: true, diferencas, ...(trava ? { trava_corte: trava } : {}), ...(manterTecido ? { manter_tecido: true } : {}) }) };
  }
  const { itens, pecas, setores } = await filaDoPedido(codigo);
  if (!itens.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  const cfg = await carregarProducaoCfg();
  const doc = aplicarAndamento(emitida.plano, { pecas, setores, cfg });
  const fila = assinaturaDaFila(itens, pecas);
  const antes = (emitida.resumo && emitida.resumo.fila) || null;
  const { rows: info } = await q(
    `SELECT cliente, vendedor, modalidade, observacoes, prazo_dias, to_char(aprovado_fin, 'YYYY-MM-DD') AS aprovado_fin, por_partes, ordem_partes, sequencia_corte,
            to_char(data_entrega, 'YYYY-MM-DD') AS data_entrega
     FROM pcp_pedido_info WHERE pedido = $1`, [codigo]);
  return {
    ...doc,
    // a DATA PROMETIDA é dado do pedido, não do plano: muda com justificativa (Comercial ou PCP) depois da emissão e
    // o papel tem de sair com a de AGORA — o retrato guardava a da emissão e nada acusava a diferença (2ª revisão)
    data_cliente: itens.map((i) => i.data_cliente).filter(Boolean).sort()[0] || doc.data_cliente || null,
    gerado_em: new Date().toISOString(),
    info: info[0] || doc.info || null,
    // a escolha de AGORA (o plano emitido guarda a sequência com que saiu, em `sequencia`)
    sequencia_escolha: { do_pedido: info[0] && SEQUENCIAS.includes(info[0].sequencia_corte) ? info[0].sequencia_corte : null, da_fabrica: cfg.sequencia_de_corte },
    impressoes: await impressoesDoPedido(codigo).catch(() => ({})),
    emissao: cabecalho(emitida, { ao_vivo: false, fila_mudou: !!antes && antes.hash !== fila.hash }),
  };
}

/**
 * EMITE o plano de produção do pedido: calcula agora e grava como a próxima versão.
 * `seIgual`: 'pular' (padrão) não cria versão nova quando o plano de agora é igual ao emitido.
 * `compativel`: emite como os documentos saíam até 29/11/2026 (cortes do Núcleo, pedido inteiro na ordem
 * do plano) — a emissão de implantação usa nos pedidos que já tinham documento impresso.
 * @returns { emitido: boolean, versao, igual?, diferencas? }
 */
/**
 * 07/12/2026 — A TRAVA DO CORTE COMEÇADO: `null` quando reemitir pode (o tecido do plano não muda, ou o corte do tecido
 * ainda não começou); senão `{ comecou, pecas_bipadas, setores, rolos_sem_reserva, tecido: [texto], frase }`.
 * `exec` = a conexão da transação da emissão (a decisão é tomada dentro da trava do pedido).
 */
export async function travaDoCorte(pedido, planoEmitido, planoAgora, exec = q) {
  const mt = tecidoDoPlanoMudou(planoEmitido, planoAgora);
  if (!mt.mudou) return null;
  // 11/12/2026 — a peça JÁ CORTADA (faixa travada no plano de agora) fica como foi cortada: não conta para a trava
  const jaCortadas = new Set(((planoAgora && planoAgora.pecas) || []).filter((p) => p.tecido && p.tecido.travado).map((p) => Number(p.id)));
  const pecaIds = ((planoEmitido && planoEmitido.pecas) || []).filter(pecaNoPlanoDeRolos).map((p) => Number(p.id)).filter((id) => !jaCortadas.has(id));
  // 14/12/2026 (R3-01) — o rolo cujas mantas cortadas já saíram dos metros dele (sobra/baixa registrada) não conta como "sem
  // reserva": a reserva que falta é só a do que ainda não foi cortado
  const usos = usoPendenteDoEstoque(planoEmitido, { cortadas: jaCortadas, descontado: await descontadoDoPedido(pedido, exec) }).filter((u) => u.metros > 0.009);
  if (!pecaIds.length && !usos.length) return null;
  const [etapas, setores, cfg, reservas] = await Promise.all([
    pecaIds.length
      ? exec('SELECT peca_id, setor_id, inicio, fim FROM pcp_peca_etapas WHERE peca_id = ANY($1::bigint[]) AND (inicio IS NOT NULL OR fim IS NOT NULL)', [pecaIds]).then((x) => x.rows)
      : [],
    exec('SELECT id, nome, ordem, ordem_corte FROM pcp_setores ORDER BY ordem, id').then((x) => x.rows),
    carregarProducaoCfg(),
    reservasDoPedido(pedido, exec),
  ]);
  const sc = corteDoTecidoComecou({ pecaIds, etapas, setores, setoresCorteIds: cfg && cfg.setores_de_corte, usos, reservas });
  if (!sc.comecou) return null;
  return { ...sc, tecido: mt.itens, frase: `${fraseDaTrava(sc, mt)} Se parte já foi cortada, marque em «Já cortado» (Visão geral) as peças e as rodadas cortadas: elas ficam como foram cortadas e o plano refaz só o resto.` };
}

/**
 * 11/12/2026 — depois da emissão, as marcas do JÁ CORTADO que entraram no plano saem (o plano emitido guarda o que ficou
 * travado: `cortado.versao`); marca gravada DEPOIS do cálculo deste plano fica para a próxima emissão
 */
async function marcasAplicadas(client, codigo, versao, agora) {
  const em = (agora && agora.travado && agora.travado.marcas_em) || null;
  const valor = agora && agora.travado ? JSON.stringify({ versao, marcas: null }) : null;
  await client.query(
    `UPDATE pcp_pedido_info SET cortado = CASE WHEN cortado IS NULL OR (cortado->'marcas'->>'em') IS NOT DISTINCT FROM $3::text THEN $2::jsonb ELSE cortado END
     WHERE pedido = $1`, [codigo, valor, em]);
}

/** as marcas do JÁ CORTADO de um pedido: { marcas, versao } (marcas = o que ainda não entrou num plano emitido) */
export async function marcasDoCorte(pedido) {
  const { rows } = await q('SELECT cortado FROM pcp_pedido_info WHERE pedido = $1', [String(pedido || '').trim()]);
  const c = rows[0] && rows[0].cortado && typeof rows[0].cortado === 'object' ? rows[0].cortado : null;
  return { marcas: (c && c.marcas) || null, versao: c && c.versao != null ? Number(c.versao) : null };
}

/**
 * O PCP marca o que JÁ FOI CORTADO: peças (ids) e rodadas — e o que LIBERA (marcou errado). Vale na próxima emissão: o que
 * foi cortado fica como está e o plano refaz só o resto. Corpo vazio = apaga as marcas ainda não emitidas.
 */
export async function gravarMarcasDoCorte(pedido, corpo, { userNome = null } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const lista = (x, max) => {
    if (x != null && !Array.isArray(x)) throw new HttpError(422, 'pecas, rodadas, liberar_pecas e liberar_rodadas são listas de números');
    return [...new Set((x || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, max);
  };
  const b = corpo || {};
  const marcas = { pecas: lista(b.pecas, 5000), rodadas: lista(b.rodadas, 200), liberar_pecas: lista(b.liberar_pecas, 5000), liberar_rodadas: lista(b.liberar_rodadas, 200) };
  const { rows: em } = await q('SELECT versao FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
  if (!em.length) throw new HttpError(409, 'O plano deste pedido ainda não foi emitido: não há o que travar — o plano de agora já é o que falta cortar.');
  const todas = [...marcas.pecas, ...marcas.liberar_pecas];
  if (todas.length) {
    const { rows } = await q('SELECT pc.id FROM pcp_pecas pc JOIN pcp_itens i ON i.id = pc.item_id WHERE i.pedido = $1 AND pc.id = ANY($2::bigint[])', [codigo, todas]);
    const doPedido = new Set(rows.map((r) => Number(r.id)));
    const fora = todas.filter((id) => !doPedido.has(id));
    if (fora.length) throw new HttpError(422, `${fora.length} peça(s) não são deste pedido.`);
  }
  const vazia = !todas.length && !marcas.rodadas.length && !marcas.liberar_rodadas.length;
  const atual = await marcasDoCorte(codigo);
  const valor = vazia ? (atual.versao != null ? { versao: atual.versao, marcas: null } : null) : { versao: atual.versao, marcas: { ...marcas, por: userNome || null, em: new Date().toISOString() } };
  await q(
    `INSERT INTO pcp_pedido_info (pedido, cortado, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (pedido) DO UPDATE SET cortado = EXCLUDED.cortado, updated_at = now()`, [codigo, valor ? JSON.stringify(valor) : null]);
  return { pedido: codigo, versao_em_vigor: Number(em[0].versao), marcas: valor ? valor.marcas : null };
}

export async function emitirPlano(pedido, { motivo = null, origem = 'emissao', userId = null, userNome = null, compativel = false, seIgual = 'pular', forcarCorteIniciado = false, manterTecido = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  if (!ORIGENS.includes(origem)) throw new HttpError(422, 'Origem da emissão inválida');
  const agora = await producaoDoPedido(codigo, { compativel, manterTecido: manterTecido && !compativel });
  if (!agora.pecas.length) throw new HttpError(422, 'O pedido não tem peças para emitir');
  // sem a lista de materiais do Núcleo o plano sairia SEM o tecido (e, sem o plano por peça, sem os cortes das
  // peças que não têm Estrutura do PCP): não se fotografa um plano pela metade
  if (!agora.fontes || !agora.fontes.lista) throw new HttpError(503, 'O Núcleo de Produtos não respondeu a lista de materiais — o plano NÃO foi emitido (sairia sem o plano do tecido). Tente de novo em instantes.');
  if (!agora.fontes.plano && agora.fontes.estruturas < agora.pecas.filter((p) => !p.so_tecido).length) throw new HttpError(503, 'O Núcleo de Produtos não respondeu o plano de corte por peça — o plano NÃO foi emitido (há peças sem Estrutura do PCP que ficariam sem os cortes). Tente de novo em instantes.');
  if (agora.fontes.estoque_incompleto) throw new HttpError(503, `O plano NÃO foi emitido: ${agora.fontes.estoque_incompleto} — as reservas de tecido do pedido ficariam erradas. Tente de novo em instantes.`);
  const retrato = retratoDoPlano(agora);
  const { itens, pecas } = await filaDoPedido(codigo);
  const resumo = resumoDoPlano(retrato, assinaturaDaFila(itens, pecas));
  const usoDoEstoque = usoDoEstoqueNoPlano(retrato);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // uma emissão por vez por pedido (duas pessoas imprimindo juntas não criam duas "versão 1")
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pcp:emissao:${codigo}`]);
    // 14/12/2026 (R3-04) — a baixa do corte grava sob esta mesma trava; se ela foi gravada enquanto o plano era calculado (antes
    // da trava), o plano calculado não a tem — nada é emitido
    const { rows: cfAgora } = await client.query('SELECT corte_feito FROM pcp_pedido_info WHERE pedido = $1', [codigo]);
    if (JSON.stringify((agora.info && agora.info.corte_feito) || null) !== JSON.stringify((cfAgora[0] && cfAgora[0].corte_feito) || null)) {
      throw new HttpError(409, 'A baixa do corte deste pedido foi gravada enquanto o plano era calculado — o plano calculado não a tem, por isso NADA foi emitido. Emita de novo.', { codigo: 'baixa_mudou' });
    }
    const { rows: ult } = await client.query('SELECT versao, plano, created_at FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
    if (ult[0]) {
      const dif = diferencasDoPlano(ult[0].plano, retrato);
      if (dif.iguais && seIgual === 'pular') { await client.query('ROLLBACK'); return { emitido: false, igual: true, versao: Number(ult[0].versao) }; }
      if (!dif.iguais && !String(motivo || '').trim() && origem === 'emissao') throw new HttpError(422, 'Diga o MOTIVO da reemissão (o plano mudou em relação à versão emitida)');
      // 07/12/2026 — A TRAVA DO CORTE COMEÇADO: com o corte do tecido começado, a reemissão que mexe no plano dos rolos é
      // recusada (409) — a não ser que o administrador force (a rota confere o papel), e aí fica escrito no motivo
      let motivoFinal = motivo;
      if (manterTecido && agora.tecido_mantido) motivoFinal = `${String(motivo || '').trim()} [só os perfis replanejados — o tecido da versão ${agora.tecido_mantido.versao} foi mantido como estava]`;
      if (!dif.iguais) {
        const trava = await travaDoCorte(codigo, ult[0].plano, retrato, (sql, p) => client.query(sql, p));
        if (trava && !forcarCorteIniciado) {
          throw new HttpError(409, trava.frase, { codigo: 'corte_iniciado', dados: { pecas_bipadas: trava.pecas_bipadas, setores: trava.setores, rolos_sem_reserva: trava.rolos_sem_reserva, tecido: trava.tecido } });
        }
        if (trava) motivoFinal = `${String(motivoFinal || '').trim()} [reemitido pelo administrador com o corte do tecido já começado: ${trava.tecido.join('; ')}]`;
      }
      const versao = Number(ult[0].versao) + 1;
      await client.query(
        `INSERT INTO pcp_producao_emissoes (pedido, versao, plano, resumo, origem, motivo, por, por_nome) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8)`,
        [codigo, versao, JSON.stringify(retrato), JSON.stringify(resumo), origem, String(motivoFinal || '').trim().slice(0, 500) || null, userId, userNome]);
      // 07/12/2026 — ESTOQUE DE TECIDO: a emissão RESERVA os rolos que o plano usa (troca as reservas da versão
      // anterior). Rolo que outro pedido reservou nesse meio-tempo = 409 e nada é emitido (recalcule).
      const tinhaReserva = (await reservasDoPedido(codigo, (sql, p) => client.query(sql, p))).length > 0;
      const usava = Number(ult[0].plano && usoDoEstoqueNoPlano(ult[0].plano).rolos) > 0;
      const reserva = await gravarReservas(client, codigo, versao, usoDoEstoque.usos);
      // 09/12/2026 — o consumo apontado com um nome que foi RENOMEADO em Materiais das estruturas depois da emissão
      // anterior passa para o nome novo (senão vira "fora das linhas" e o custo real volta ao planejado)
      const movidos = await moverApontamentosRenomeados(client, codigo, ult[0].created_at, { antes: ult[0].plano, agora: retrato });
      await marcasAplicadas(client, codigo, versao, agora);
      await client.query('COMMIT');
      return {
        emitido: true, versao, diferencas: dif, ...estoqueDaEmissao(reserva, usoDoEstoque),
        ...(movidos.length ? { apontamentos_movidos: movidos } : {}),
        // a versão anterior usava rolos do estoque e o pedido já não tinha reserva: o tecido já teve baixa (ou a
        // sobra foi lançada) — a reemissão replaneja o pedido INTEIRO e reserva de novo
        ...(usava && !tinhaReserva && reserva.reservas.length ? { aviso_estoque: 'O tecido deste pedido já teve BAIXA no estoque (ou a sobra dos rolos foi lançada) depois da versão anterior. Esta reemissão planejou de novo o que falta cortar e reservou os rolos para isso (o já cortado e marcado em «Já cortado» não é reservado de novo) — se parte foi cortada e não foi marcada, confira as reservas na aba Estoque de tecido.' } : {}),
      };
    }
    await client.query(
      `INSERT INTO pcp_producao_emissoes (pedido, versao, plano, resumo, origem, motivo, por, por_nome) VALUES ($1,1,$2::jsonb,$3::jsonb,$4,$5,$6,$7)`,
      [codigo, JSON.stringify(retrato), JSON.stringify(resumo), origem, String(motivo || '').trim().slice(0, 500) || null, userId, userNome]);
    const reserva = await gravarReservas(client, codigo, 1, usoDoEstoque.usos);
    await marcasAplicadas(client, codigo, 1, agora);
    await client.query('COMMIT');
    return { emitido: true, versao: 1, ...estoqueDaEmissao(reserva, usoDoEstoque) };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Na reemissão: os apontamentos do consumo com o nome antigo de um RENOMEAR feito depois da emissão anterior (e em vigor)
 * passam para a chave do nome novo. Se a linha nova já tem apontamento (dois nomes juntados num só), os números SOMAM
 * (consumido e sobra) e as observações se juntam. @returns [{ etapa, de, para, somado }]
 */
async function moverApontamentosRenomeados(client, pedido, desde, { antes = null, agora = null } = {}) {
  // 14/12/2026 (R1-03) — os renomes feitos E os DESFEITOS depois da emissão anterior, na ordem (o desfazer volta o nome)
  const { rows: regs } = await client.query(
    'SELECT mudanca, created_at, desfeita_em FROM pcp_estrutura_mudancas WHERE created_at > $1 OR desfeita_em > $1 ORDER BY id', [desde]);
  const renomes = renomesDesde(regs, desde);
  // 14/12/2026 (R1-03, Q4-01) — e o PERFIL que sumiu do plano vai para o perfil de agora que ficou com os cortes dele (o juntar com
  // o material da barra de outro corte: o apontamento ia para o nome do corte, que não é linha do plano)
  const perfis = antes && agora ? destinoDosPerfis(antes, agora, renomes.filter((m) => m.tipo === 'perfil')) : new Map();
  if (!renomes.length && !perfis.size) return [];
  const { rows: aps } = await client.query(
    'SELECT id, etapa, chave, planejado, consumido, sobra, motivo_id, obs FROM pcp_consumo_real WHERE pedido = $1 ORDER BY id FOR UPDATE', [pedido]);
  const porChave = new Map(aps.map((a) => [`${a.etapa}|${a.chave}`, a]));
  const movidos = [];
  for (const a of aps) {
    const kp = a.etapa === 'perfis' && String(a.chave).startsWith('perfil|') ? String(a.chave).slice(7) : null;
    const nova = kp != null && perfis.has(kp) ? `perfil|${perfis.get(kp)}` : chaveRenomeada(a.etapa, a.chave, renomes);
    if (nova === a.chave || !porChave.has(`${a.etapa}|${a.chave}`)) continue;
    const alvo = porChave.get(`${a.etapa}|${nova}`);
    if (alvo && Number(alvo.id) !== Number(a.id)) {
      const soma = (x, y) => (x == null && y == null ? null : Number(x || 0) + Number(y || 0));
      const obs = [alvo.obs, a.obs].map((x) => String(x || '').trim()).filter(Boolean).join(' · ') || null;
      // (Q4-01) o planejado também soma: as duas linhas viraram uma — comparada com a linha de agora, não é "de outra versão" se o
      // plano dela é a soma das duas
      await client.query('UPDATE pcp_consumo_real SET consumido = $2, sobra = $3, motivo_id = COALESCE(motivo_id, $4), obs = $5, planejado = $6, updated_at = now() WHERE id = $1',
        [alvo.id, soma(alvo.consumido, a.consumido), soma(alvo.sobra, a.sobra), a.motivo_id, obs, soma(alvo.planejado, a.planejado)]);
      alvo.planejado = soma(alvo.planejado, a.planejado);
      await client.query('DELETE FROM pcp_consumo_real WHERE id = $1', [a.id]);
      alvo.consumido = soma(alvo.consumido, a.consumido); alvo.sobra = soma(alvo.sobra, a.sobra);
      porChave.delete(`${a.etapa}|${a.chave}`);
      movidos.push({ etapa: a.etapa, de: a.chave, para: nova, somado: true });
    } else {
      const antiga = a.chave;
      await client.query('UPDATE pcp_consumo_real SET chave = $2, updated_at = now() WHERE id = $1', [a.id, nova]);
      porChave.delete(`${a.etapa}|${antiga}`); a.chave = nova; porChave.set(`${a.etapa}|${nova}`, a);
      movidos.push({ etapa: a.etapa, de: antiga, para: nova, somado: false });
    }
  }
  return movidos;
}

/** o que a emissão diz do estoque de tecido: os rolos reservados e o que falta comprar */
function estoqueDaEmissao(reserva, uso) {
  return { tecido_estoque: { rolos_reservados: reserva.reservas.length, metros_reservados: reserva.metros, comprar: uso.comprar } };
}

/**
 * 07/12/2026 — a situação do plano EMITIDO diante de um cálculo de AGORA (a Ficha de Produção calcula na hora):
 * `{ emitido, versao?, quando?, reservas: [{ codigo, metros }], usa_estoque, confere, baixado }`.
 *   · `confere`: os rolos do estoque (e os metros de cada um) do cálculo de agora são os RESERVADOS na emissão;
 *   · `baixado`: o plano emitido usava rolos do estoque e o pedido não tem mais reserva (baixa feita / sobra lançada).
 * `planoTecido` = `plano_tecido` da resposta do Núcleo (rolos[].bobinas[].estoque).
 */
export async function situacaoDoPlanoEmitido(pedido, planoTecido) {
  const codigo = String(pedido || '').trim();
  const agora = new Map();
  for (const pt of planoTecido || []) {
    for (const rolo of pt.rolos || []) {
      for (const b of rolo.bobinas || []) {
        if (b && b.estoque && b.estoque.id != null) agora.set(Number(b.estoque.id), Math.round(((agora.get(Number(b.estoque.id)) || 0) + (Number(b.metros) || 0)) * 100) / 100);
      }
    }
  }
  const [emitida, reservas] = await Promise.all([emissaoAtual(codigo), reservasDoPedido(codigo)]);
  const base = { reservas: reservas.map((x) => ({ codigo: x.codigo, metros: Number(x.metros) })), usa_estoque: agora.size > 0 };
  if (!emitida) return { emitido: false, ...base, confere: false, baixado: false };
  const usava = Number(emitida.resumo && emitida.resumo.tecido_estoque && emitida.resumo.tecido_estoque.rolos) > 0;
  const confere = reservas.length === agora.size && reservas.every((x) => Math.abs((agora.get(Number(x.rolo_id)) || 0) - Number(x.metros)) < 0.011);
  return { emitido: true, versao: Number(emitida.versao), quando: emitida.quando, ...base, confere, baixado: usava && reservas.length === 0 };
}

// ── PLANEJADO × CONSUMIDO ──────────────────────────────────────────────────────────────────────
export async function motivosDeDesvio({ soAtivos = true } = {}) {
  const { rows } = await q(`SELECT id, nome, ordem, ativo FROM pcp_motivos_desvio ${soAtivos ? 'WHERE ativo = TRUE' : ''} ORDER BY ordem, nome`);
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

async function apontamentosDoPedido(pedido, db = { query: q }) {
  const { rows } = await db.query(
    `SELECT c.etapa, c.chave, c.descricao, c.unidade, c.versao_plano, c.planejado, c.consumido, c.sobra, c.motivo_id, m.nome AS motivo,
            c.obs, c.por_nome, to_char(c.updated_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_consumo_real c LEFT JOIN pcp_motivos_desvio m ON m.id = c.motivo_id
     WHERE c.pedido = $1 ORDER BY c.id`, [pedido]);
  return rows.map((r) => ({
    ...r, planejado: r.planejado != null ? Number(r.planejado) : null, consumido: Number(r.consumido),
    sobra: r.sobra != null ? Number(r.sobra) : null, motivo_id: r.motivo_id != null ? Number(r.motivo_id) : null,
  }));
}

/**
 * O quadro planejado × consumido do pedido. O "planejado" é o plano EMITIDO; pedido ainda não emitido
 * devolve o plano de agora só para mostrar (`emitido: false` — não se aponta sem emitir).
 */
export async function consumoDoPedido(pedido, { comPlano = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe ?pedido=');
  const [emitida, cfg, motivos, apontamentos] = await Promise.all([
    emissaoAtual(codigo, { comPlano: true }), carregarProducaoCfg(), motivosDeDesvio(), apontamentosDoPedido(codigo),
  ]);
  let plano = emitida ? emitida.plano : null;
  if (!plano) {
    const { rows: existe } = await q('SELECT 1 FROM pcp_itens WHERE pedido = $1 LIMIT 1', [codigo]);
    if (!existe.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
    plano = retratoDoPlano(await producaoDoPedido(codigo));
  }
  // o NÍVEL do quadro é parâmetro: resumido por pedido (padrão) ou detalhado (rolo a rolo, parte a parte)
  const quadro = compararConsumo(linhasPlanejadas(plano, { nivel: cfg.consumo.nivel }), apontamentos, cfg, { versao: emitida ? Number(emitida.versao) : null });
  return {
    pedido: codigo,
    emitido: !!emitida,
    emissao: cabecalho(emitida),
    parametros: cfg.consumo,
    motivos,
    ...quadro,
    ...(comPlano ? { plano } : {}), // 08/12/2026 — o custo real precisa das sobras do plano (rolos e barras)
  };
}

/**
 * Grava os lançamentos (um por linha do plano; lançar de novo CORRIGE o anterior). Pedido ainda não
 * emitido é emitido aqui (o planejado precisa estar parado para ter com o que comparar).
 * @param lancamentos [{ etapa, chave, consumido, sobra?, motivo_id?, obs? }]
 */
export async function apontarConsumo(pedido, lancamentos, { userId = null, userNome = null } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const lista = Array.isArray(lancamentos) ? lancamentos : [];
  if (!lista.length) throw new HttpError(422, 'Nenhum lançamento enviado');
  if (lista.length > 2000) throw new HttpError(422, 'Lançamentos demais numa chamada (máximo 2.000)');
  let emitida = await emissaoAtual(codigo, { comPlano: true });
  if (!emitida) {
    await emitirPlano(codigo, { origem: 'apontamento', motivo: 'emitido no primeiro apontamento do consumo', userId, userNome });
    emitida = await emissaoAtual(codigo, { comPlano: true });
  }
  const cfg = await carregarProducaoCfg();
  const linhas = new Map(linhasPlanejadas(emitida.plano, { nivel: cfg.consumo.nivel }).map((l) => [`${l.etapa}|${l.chave}`, l]));
  const motivos = new Set((await motivosDeDesvio()).map((m) => m.id));
  const prontos = [];
  for (const e of lista) {
    const etapa = String((e && e.etapa) || '').trim();
    if (!ETAPAS.includes(etapa)) throw new HttpError(422, `Etapa inválida — use uma de: ${ETAPAS.join(', ')}`);
    const linha = linhas.get(`${etapa}|${String((e && e.chave) || '')}`) || null;
    let v;
    try { v = validarApontamento(e, linha, cfg); } catch (err) { throw new HttpError(422, err.message); }
    if (v.motivo_id != null && !motivos.has(v.motivo_id)) throw new HttpError(422, 'Motivo não encontrado (ou desativado)');
    prontos.push({ linha, v });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const { linha, v } of prontos) {
      await client.query(
        `INSERT INTO pcp_consumo_real (pedido, etapa, chave, descricao, unidade, versao_plano, planejado, consumido, sobra, motivo_id, obs, por, por_nome)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (pedido, etapa, chave) DO UPDATE SET
           descricao = EXCLUDED.descricao, unidade = EXCLUDED.unidade, versao_plano = EXCLUDED.versao_plano, planejado = EXCLUDED.planejado,
           consumido = EXCLUDED.consumido, sobra = EXCLUDED.sobra, motivo_id = EXCLUDED.motivo_id, obs = EXCLUDED.obs,
           por = EXCLUDED.por, por_nome = EXCLUDED.por_nome, updated_at = now()`,
        [codigo, linha.etapa, linha.chave, `${linha.grupo ? `${linha.grupo} — ` : ''}${linha.descricao}`.slice(0, 300), linha.unidade,
          Number(emitida.versao), linha.planejado, v.consumido, v.sobra, v.motivo_id, v.obs, userId, userNome]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return { gravados: prontos.length, ...(await consumoDoPedido(codigo)) };
}

/** Desfaz o lançamento de uma linha (ela volta a "pendente"). */
export async function desfazerApontamento(pedido, etapa, chave) {
  const codigo = String(pedido || '').trim();
  if (!codigo || !ETAPAS.includes(String(etapa)) || !String(chave || '').trim()) throw new HttpError(422, 'Envie { pedido, etapa, chave }');
  const r = await q('DELETE FROM pcp_consumo_real WHERE pedido = $1 AND etapa = $2 AND chave = $3', [codigo, String(etapa), String(chave)]);
  return { desfeitos: r.rowCount, ...(await consumoDoPedido(codigo)) };
}

/**
 * O RELATÓRIO do período: o planejado × consumido de todos os pedidos apontados entre `de` e `ate`
 * (data do lançamento), por pedido · etapa · unidade e por motivo.
 */
export async function relatorioDeConsumo({ de = null, ate = null } = {}) {
  // só data que EXISTE (2026-02-30 passava na forma e estourava no banco)
  const data = (v) => {
    const t = String(v || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
    const d = new Date(`${t}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
  };
  const d1 = data(de); const d2 = data(ate);
  const { rows } = await q(
    `SELECT c.pedido, c.etapa, c.unidade, c.descricao, c.planejado, c.consumido, c.sobra, c.obs, m.nome AS motivo,
            c.por_nome, to_char(c.updated_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_consumo_real c LEFT JOIN pcp_motivos_desvio m ON m.id = c.motivo_id
     WHERE ($1::date IS NULL OR c.updated_at >= $1::date) AND ($2::date IS NULL OR c.updated_at < ($2::date + 1))
     ORDER BY c.pedido, c.etapa, c.id`, [d1, d2]);
  const n = (v) => (v == null ? 0 : Number(v));
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const grupo = (mapa, chave, base) => { if (!mapa.has(chave)) mapa.set(chave, { ...base, linhas: 0, planejado: 0, consumido: 0, sobra: 0 }); return mapa.get(chave); };
  const porPedido = new Map(); const porEtapa = new Map(); const porMotivo = new Map();
  for (const r of rows) {
    const soma = (g) => { g.linhas += 1; g.planejado += n(r.planejado); g.consumido += n(r.consumido); g.sobra += n(r.sobra); };
    soma(grupo(porPedido, `${r.pedido}|${r.etapa}|${r.unidade}`, { pedido: r.pedido, etapa: r.etapa, unidade: r.unidade }));
    soma(grupo(porEtapa, `${r.etapa}|${r.unidade}`, { etapa: r.etapa, unidade: r.unidade }));
    if (r.motivo) soma(grupo(porMotivo, `${r.motivo}|${r.etapa}|${r.unidade}`, { motivo: r.motivo, etapa: r.etapa, unidade: r.unidade }));
  }
  const fecha = (g) => {
    const desvio = r3(g.consumido - g.planejado);
    return { ...g, planejado: r3(g.planejado), consumido: r3(g.consumido), sobra: r3(g.sobra), desvio, desvio_pct: g.planejado > 0 ? Math.round((desvio / g.planejado) * 1000) / 10 : null };
  };
  return {
    de: d1, ate: d2,
    lancamentos: rows.length,
    pedidos: new Set(rows.map((r) => r.pedido)).size,
    por_etapa: [...porEtapa.values()].map(fecha),
    por_pedido: [...porPedido.values()].map(fecha),
    por_motivo: [...porMotivo.values()].map(fecha).sort((a, b) => Math.abs(b.desvio) - Math.abs(a.desvio)),
    linhas: rows.map((r) => ({
      pedido: r.pedido, etapa: r.etapa, descricao: r.descricao, unidade: r.unidade, planejado: r.planejado != null ? Number(r.planejado) : null,
      consumido: Number(r.consumido), sobra: r.sobra != null ? Number(r.sobra) : null, motivo: r.motivo || null, obs: r.obs || null, por: r.por_nome || null, quando: r.quando,
    })),
  };
}

/** O relatório em CSV (BOM, `;`, vírgula decimal — abre direto no Excel em português). */
export function relatorioDeConsumoCsv(rel) {
  const num = (v) => (v == null ? '' : String(v).replace('.', ','));
  // texto que começa com = + - @ (ou TAB/CR) viraria FÓRMULA na planilha: ganha um apóstrofo na frente
  const cel = (v) => { const t = String(v == null ? '' : v); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const linhas = [['Pedido', 'Etapa', 'Material', 'Unidade', 'Planejado', 'Consumido', 'Desvio', 'Sobra que voltou', 'Motivo', 'Observação', 'Lançado por', 'Quando'].map(cel).join(';')];
  for (const l of rel.linhas || []) {
    linhas.push([l.pedido, l.etapa, l.descricao, l.unidade, num(l.planejado), num(l.consumido), num(l.planejado != null ? Math.round((l.consumido - l.planejado) * 1000) / 1000 : null), num(l.sobra), l.motivo, l.obs, l.por, l.quando]
      .map((v, i) => (i >= 4 && i <= 7 ? v : cel(v))).join(';'));
  }
  return `﻿${linhas.join('\r\n')}\r\n`;
}
