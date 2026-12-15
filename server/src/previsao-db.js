/**
 * 15/12/2026 — O PLANEJAMENTO DO LOTE na Visão geral: o "Próximo corte — para casar as peças" (`proximo-corte.js`) e a "Previsão de
 * conclusão — rodada a rodada" (`previsao.js`). Aqui só a leitura do banco; a regra está nos módulos puros (com teste).
 *
 * É dado AO VIVO, como a especificação e o cliente da instalação: entra no fim da resposta do `GET /pedido/producao`, FORA do
 * retrato do plano emitido e da comparação com o plano de agora — reemitir, imprimir ou conferir não mudam por causa disto.
 */
import { q } from './db.js';
import { filaDoPedido, carregarProducaoCfg } from './producao-pedido.js';
import { cargaCfg } from './carga.js';
import { proximoCorte } from './proximo-corte.js';
import { fluxoDoPedido, unidadesDoLote, preverConclusao, ritmoDoSetor, diaNoFuso, FUSO_DA_FABRICA, JANELA_DO_RITMO_DIAS } from './previsao.js';
import { roteiroDoPedido } from './roteiro-producao.js';

/**
 * As peças CONCLUÍDAS por dia em cada setor (o fim da etapa, no dia de calendário da fábrica), só pela BIPAGEM — a baixa do Já
 * cortado (`fim_manual`) fica fora: lançada de uma vez, inflaria o ritmo. Todos os pedidos; os últimos `JANELA_DO_RITMO_DIAS` dias.
 * @returns Map(setor_id → [{ dia, n }])
 */
export async function contagensDoRitmo(ids, exec = q) {
  const lista = [...new Set((ids || []).map(Number).filter((x) => Number.isFinite(x) && x > 0))];
  const out = new Map(lista.map((id) => [id, []]));
  if (!lista.length) return out;
  const { rows } = await exec(
    `SELECT e.setor_id, to_char((e.fim AT TIME ZONE $1)::date, 'YYYY-MM-DD') AS dia, count(*)::int AS n
     FROM pcp_peca_etapas e
     WHERE e.fim IS NOT NULL AND e.fim_manual IS NOT TRUE AND e.setor_id = ANY($2::bigint[])
       AND e.fim >= now() - make_interval(days => $3::int)
     GROUP BY 1, 2`, [FUSO_DA_FABRICA, lista, JANELA_DO_RITMO_DIAS]);
  for (const r of rows) if (out.has(Number(r.setor_id))) out.get(Number(r.setor_id)).push({ dia: r.dia, n: Number(r.n) });
  return out;
}

/**
 * O planejamento do lote de um pedido, sobre o lote que a Visão geral mostra (o emitido com o andamento de agora, ou o de agora).
 * @param lote        a resposta do lote (`producaoDoPedidoEmitida`)
 * @param corteFeito  a situação da baixa (`situacaoDaBaixa`) — as marcas por rolo e por barra da versão em vigor
 * @returns { proximo_corte, previsao, falta, roteiro_producao } — 15/12/2026 (2ª parte): `falta` = as contagens do que falta (por
 *          parte, por rodada e no total — as MESMAS etapas da previsão) e `roteiro_producao` = o aviso do roteiro das Estruturas
 *          deste pedido que a bipagem não consegue seguir até a Embalagem (null = nada a avisar)
 */
export async function planejamentoDoLote(pedido, lote, { corteFeito = null, agora = new Date() } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo || !lote) return { proximo_corte: null, previsao: null, falta: null, roteiro_producao: null };
  const [{ pecas: fila, setores, itens }, cfg, carga, caps, inf] = await Promise.all([
    filaDoPedido(codigo), carregarProducaoCfg(), cargaCfg(),
    q('SELECT id, capacidade_dia FROM pcp_setores WHERE ativo = TRUE'),
    q(`SELECT to_char(data_entrega, 'YYYY-MM-DD') AS data_entrega FROM pcp_pedido_info WHERE pedido = $1`, [codigo]),
  ]);
  const setoresCorte = cfg.setores_de_corte;
  // as marcas da baixa (rolos e barras) valem para o plano EMITIDO da versão delas; no plano de agora o já cortado já vem travado
  const marcasValem = !!(lote.emissao && !lote.emissao.ao_vivo && corteFeito && Number(corteFeito.versao) === Number(lote.emissao.versao));
  const proximo = proximoCorte({ doc: lote, fila, setores, setoresCorte, corteFeito, marcasValem });

  const hoje = diaNoFuso(agora);
  // o caminho de cada peça até a Embalagem (`caminho-producao.js`) — o mesmo da baixa manual da embalagem
  const fluxo = fluxoDoPedido(setores, fila, setoresCorte);
  const { unidades, modo, contagens } = unidadesDoLote({ doc: lote, fila, setores, setoresCorte });
  // os setores de corte que as peças deste pedido usam (a fábrica com células tem outros)
  const usaCorte = fluxo.corte.filter((s) => unidades.some((u) => (Number(u.tem[s.id]) || 0) > 0));
  const usados = [...usaCorte, ...fluxo.depois];
  const capacidade = new Map(caps.rows.map((r) => [Number(r.id), r.capacidade_dia]));
  const porDia = await contagensDoRitmo(usados.map((s) => s.id));
  const ritmos = {};
  for (const s of usados) ritmos[s.id] = ritmoDoSetor({ capacidade: capacidade.get(Number(s.id)), porDia: porDia.get(Number(s.id)) || [], diasUteis: carga.dias_uteis, hoje });
  const entregaPedido = (inf.rows[0] && inf.rows[0].data_entrega) || null;
  const entrega = entregaPedido || lote.data_cliente || null;
  const prev = preverConclusao({ unidades, fluxo: { corte: usaCorte, depois: fluxo.depois }, ritmos, hoje, diasUteis: carga.dias_uteis, entrega, modo });
  return {
    proximo_corte: proximo,
    previsao: {
      hoje, inicio: prev.inicio, dias_uteis: carga.dias_uteis, modo,
      entrega, entrega_origem: entregaPedido ? 'pedido' : (entrega ? 'item' : null),
      fluxo: { corte: usaCorte.map((s) => ({ id: s.id, nome: s.nome, corta: s.corta })), depois: fluxo.depois, suposto: fluxo.suposto },
      ritmos: usados.map((s) => ({ setor_id: Number(s.id), setor: s.nome, ...ritmos[s.id] })),
      linhas: prev.linhas,
    },
    falta: contagens,
    roteiro_producao: await roteiroDoPedido(lote, { itens }, { setores, setoresCorte }).catch((e) => { console.warn(`[lote] roteiro do ${codigo}: ${e.message}`); return null; }),
  };
}
