/**
 * IMPRIMIR SÓ UMA PARTE DAS ETIQUETAS (08/12/2026) — a parte PURA (sem banco, sem rede; testes em
 * `test/etiquetas-selecao.test.mjs`).
 *
 * Pedido do cliente (08/12): *"a impressão das etiquetas, só consigo imprimir tudo, gostaria de poder imprimir por
 * parte, por rolo, por ambiente e etc. ou até mesmo uma só peça."* A aba Etiquetas imprimia o pedido inteiro (ou um
 * setor inteiro); a reimpressão de uma peça só existia nas 6 etiquetas que a prévia mostra de cada setor.
 *
 *   · a TELA escolhe as peças (parte, ambiente, rolo do tecido, item, busca — `pcp/public/assets/js/etiquetas-selecao.js`)
 *     e manda os ids (`selecao.pecas`): imprime-se o que se viu na prévia;
 *   · o SERVIDOR monta as etiquetas do pedido INTEIRO, na sequência do plano — a posição de cada peça ("037/350",
 *     rolo · faixa) é a mesma da impressão completa — e só então separa as escolhidas (`aplicarSelecao`);
 *     `nao_impressas` tira, em cada setor, a peça que já teve etiqueta impressa NAQUELE setor;
 *   · a impressão de uma seleção NÃO emite o plano (uma etiqueta de teste não pode reservar os rolos do estoque): vale
 *     o plano da prévia — o emitido ou, sem ele, o calculado agora (a rota);
 *   · `contarImpressoes(linhas)` — quantas vezes cada peça já teve etiqueta impressa em cada setor (o histórico
 *     `pcp_etiqueta_log`), para a prévia dizer "já impressa" e para o "só as que ainda não têm etiqueta";
 *   · `coberturaDasEtiquetas(linhas, …)` — para a Visão geral do lote: por setor, quantas peças do pedido já têm
 *     etiqueta e se a ordem em que CADA UMA foi impressa ainda é a do plano (impressões inteiras e parciais).
 *
 * 14/12/2026 — SÓ AS QUE AINDA NÃO FORAM BAIXADAS. Pedido do cliente: *"na impressão das etiquetas, imprimir somente as que
 * não foram baixadas na produção dos planos de corte"*. `nao_baixadas` tira, em cada setor, a peça que já tem a etapa
 * CONCLUÍDA NAQUELE setor (`pcp_peca_etapas.fim` — o que a baixa do corte do lote, "Já cortado", grava, e também a
 * bipagem do fim): a mesma mecânica do `nao_impressas`, por setor; os dois valem juntos. `baixasPorPeca(linhas)` /
 * `foiBaixada` dizem, na prévia, se a peça já foi baixada no setor (`baixada`).
 */
import { SEQUENCIAS_DE_ETIQUETA, NOME_DA_SEQUENCIA, assinaturaDaSequencia } from './sequencia-plano.js';

const txt = (v) => String(v == null ? '' : v).trim();

/** o máximo de peças numa seleção (um pedido de 2.000 peças cabe com folga) */
export const SELECAO_MAX_PECAS = 5000;
/** o tamanho máximo da descrição da seleção guardada no histórico */
export const SELECAO_MAX_DESCRICAO = 200;

/** a descrição da seleção, como texto simples de uma linha (nunca HTML — quem mostra escapa) */
export function descricaoSegura(v) {
  // eslint-disable-next-line no-control-regex
  const s = txt(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > SELECAO_MAX_DESCRICAO ? `${s.slice(0, SELECAO_MAX_DESCRICAO - 1)}…` : s;
}

/**
 * A seleção que a tela mandou.
 * @returns { selecao: null }                                  — sem seleção (o pedido ou o setor inteiro, como sempre)
 *          { selecao: { pecas, nao_impressas, nao_baixadas, descricao } } — as peças escolhidas (ids sem repetir)
 *          { erro: 'mensagem' }                               — veio, mas não dá para usar (a rota responde 422)
 */
export function lerSelecao(bruto) {
  if (bruto === undefined || bruto === null) return { selecao: null };
  if (typeof bruto !== 'object' || Array.isArray(bruto)) return { erro: 'Seleção inválida: envie { pecas: [ids das peças] }.' };
  if (!Array.isArray(bruto.pecas)) return { erro: 'Seleção sem as peças: envie { pecas: [ids das peças] }.' };
  if (bruto.pecas.length > SELECAO_MAX_PECAS) return { erro: `Seleção grande demais (máximo de ${SELECAO_MAX_PECAS} peças).` };
  const pecas = [];
  const vistos = new Set();
  for (const v of bruto.pecas) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);
    if (!Number.isSafeInteger(n) || n <= 0) return { erro: 'Seleção com peça inválida (ids das peças, números inteiros).' };
    if (!vistos.has(n)) { vistos.add(n); pecas.push(n); }
  }
  if (!pecas.length) return { erro: 'Nenhuma peça escolhida.' };
  if (bruto.nao_impressas !== undefined && typeof bruto.nao_impressas !== 'boolean') return { erro: 'Seleção inválida: "nao_impressas" é verdadeiro ou falso.' };
  if (bruto.nao_baixadas !== undefined && typeof bruto.nao_baixadas !== 'boolean') return { erro: 'Seleção inválida: "nao_baixadas" é verdadeiro ou falso.' };
  return { selecao: { pecas, nao_impressas: bruto.nao_impressas === true, nao_baixadas: bruto.nao_baixadas === true, descricao: descricaoSegura(bruto.descricao) } };
}

/**
 * Separa, de cada grupo (setor), as etiquetas das peças escolhidas — na MESMA ordem e com a mesma posição no plano
 * (a peça 37 do corte continua "037/350"). Com `nao_impressas`, em cada setor só as peças que ainda não tiveram
 * etiqueta impressa NELE (`e.impressa`); com `nao_baixadas` (14/12/2026), só as que ainda não têm a etapa concluída
 * NELE (`e.baixada`). Grupo que ficou sem etiqueta sai.
 * @returns { grupos, pecas: [ids que saem, sem repetir], fora: [ids escolhidos que não estão na prévia],
 *            ja_impressas: [ids escolhidos que ficaram de fora só por já terem etiqueta em todos os setores],
 *            ja_baixadas: [ids escolhidos que ficaram de fora e, em algum setor, por já terem sido baixados nele]
 *                         — só com `nao_baixadas` }
 */
export function aplicarSelecao(grupos, sel) {
  const quer = new Set(((sel && sel.pecas) || []).map(Number));
  const existentes = new Set();
  const saem = new Set();
  const porBaixa = new Set();
  const out = [];
  for (const g of grupos || []) {
    const etiquetas = [];
    for (const e of (g && g.etiquetas) || []) {
      const id = Number(e.peca_id);
      existentes.add(id);
      if (!quer.has(id)) continue;
      if (sel.nao_impressas && Number(e.impressa) > 0) continue;
      if (sel.nao_baixadas && e.baixada === true) { porBaixa.add(id); continue; }
      etiquetas.push(e);
      saem.add(id);
    }
    if (etiquetas.length) out.push({ ...g, etiquetas });
  }
  const escolhidas = [...quer];
  const deFora = escolhidas.filter((id) => existentes.has(id) && !saem.has(id));
  return {
    grupos: out,
    pecas: [...saem],
    fora: escolhidas.filter((id) => !existentes.has(id)),
    ja_impressas: sel && sel.nao_impressas ? deFora.filter((id) => !porBaixa.has(id)) : [],
    ...(sel && sel.nao_baixadas ? { ja_baixadas: deFora.filter((id) => porBaixa.has(id)) } : {}),
  };
}

/**
 * 14/12/2026 — as peças já BAIXADAS em cada setor: as etapas CONCLUÍDAS (`pcp_peca_etapas` com `fim`) — a bipagem do
 * fim ou a baixa do corte do lote ("Já cortado").
 * @param linhas [{ peca_id, setor_id }] (só as etapas com `fim`)
 * @returns Map(peca_id → Set(setor_id))
 */
export function baixasPorPeca(linhas) {
  const out = new Map();
  for (const r of linhas || []) {
    const peca = Number(r && r.peca_id); const setor = Number(r && r.setor_id);
    if (!(Number.isFinite(peca) && peca > 0 && Number.isFinite(setor) && setor > 0)) continue;
    if (!out.has(peca)) out.set(peca, new Set());
    out.get(peca).add(setor);
  }
  return out;
}

/** a peça já foi baixada (etapa concluída) no setor? (`baixasPorPeca`) */
export function foiBaixada(baixas, pecaId, setorId) {
  const s = baixas && baixas.get(Number(pecaId));
  return !!(s && s.has(Number(setorId)));
}

/** os ids das peças de uma linha do histórico (`pecas` = [{ id, codigo }]) */
function idsDaLinha(r) {
  const out = [];
  for (const p of (r && Array.isArray(r.pecas) ? r.pecas : [])) {
    const n = Number(p && typeof p === 'object' ? p.id : p);
    if (Number.isFinite(n) && n > 0) out.push(n);
  }
  return out;
}

/**
 * Em que setores e com que peças uma linha do histórico imprimiu:
 *   · `detalhe.grupos[].pecas` (seleção com "só as que ainda não têm etiqueta": cada setor com as suas);
 *   · senão, as peças da linha em cada setor dela (`setor_id`, ou `detalhe.grupos[].setor_id`);
 *   · linha antiga sem setor e sem `detalhe` = o pedido impresso em TODOS os setores (`setor_id: null`).
 * @returns [{ setor_id: number | null, pecas: [ids], grupo }]
 */
export function gruposDaLinha(r) {
  const ids = idsDaLinha(r);
  const d = r && r.detalhe && typeof r.detalhe === 'object' ? r.detalhe : null;
  const grupos = d && Array.isArray(d.grupos) ? d.grupos.filter((g) => g && Number.isFinite(Number(g.setor_id))) : [];
  if (grupos.length) {
    return grupos.map((g) => ({
      setor_id: Number(g.setor_id),
      pecas: Array.isArray(g.pecas) ? g.pecas.map(Number).filter((n) => Number.isFinite(n) && n > 0) : ids,
      grupo: g,
    }));
  }
  if (r && r.setor_id != null && Number.isFinite(Number(r.setor_id))) return [{ setor_id: Number(r.setor_id), pecas: ids, grupo: null }];
  return [{ setor_id: null, pecas: ids, grupo: null }];
}

/**
 * Quantas vezes cada peça já teve etiqueta impressa, por setor (o histórico `pcp_etiqueta_log`: `setor_id`, `detalhe`,
 * `pecas`). Linha antiga sem setor nem `detalhe` conta em todos os setores (`todos`).
 * @returns Map(peca_id → { todos: n, setores: Map(setor_id → n) })
 */
export function contarImpressoes(linhas) {
  const out = new Map();
  for (const r of linhas || []) {
    for (const g of gruposDaLinha(r)) {
      for (const id of new Set(g.pecas)) {
        if (!out.has(id)) out.set(id, { todos: 0, setores: new Map() });
        const c = out.get(id);
        if (g.setor_id == null) c.todos += 1;
        else c.setores.set(g.setor_id, (c.setores.get(g.setor_id) || 0) + 1);
      }
    }
  }
  return out;
}

/** quantas vezes a peça já teve etiqueta impressa no setor (`contarImpressoes`) */
export function vezesImpressa(cont, pecaId, setorId) {
  const c = cont && cont.get(Number(pecaId));
  if (!c) return 0;
  return c.todos + (c.setores.get(Number(setorId)) || 0);
}

/**
 * Os grupos que vão para o histórico de uma impressão de SELEÇÃO: só os setores que saíram e, quando um setor saiu com
 * menos peças que a linha inteira ("só as que ainda não têm etiqueta"), as peças dele (`pecas`) — é por elas que a prévia
 * sabe, depois, o que já foi impresso em cada setor.
 * @param detalheGrupos  `detalhe.grupos` de `ordenarEtiquetasPeloPlano` (todos os setores da prévia)
 * @param grupos         os grupos que saíram (`aplicarSelecao`)
 */
export function gruposDoHistorico(detalheGrupos, grupos) {
  const porSetor = new Map((grupos || []).map((g) => [Number(g.setor.id), g.etiquetas.map((e) => Number(e.peca_id))]));
  const todas = new Set([...porSetor.values()].flat());
  return (detalheGrupos || []).filter((dg) => porSetor.has(Number(dg.setor_id))).map((dg) => {
    const ids = porSetor.get(Number(dg.setor_id));
    return ids.length === todas.size ? dg : { ...dg, pecas: ids };
  });
}

/**
 * As etiquetas já impressas de UM pedido, por setor — para a Visão geral do lote. Lê TODAS as impressões (do pedido
 * inteiro, de um setor, de uma seleção), da mais NOVA para a mais antiga: a etiqueta de cada peça na pilha é a da última
 * impressão dela naquele setor, e é a ordem DESSA impressão que vale para dizer se a pilha ainda segue o plano.
 * @param linhas      as linhas do histórico do pedido, da MAIS NOVA para a mais antiga
 *                    ({ setor_id, detalhe, pecas, quando, por_nome })
 * @param o.codigo    o pedido
 * @param o.pecas     os ids das peças do pedido (as de agora); null = conta o que estiver nas linhas
 * @param o.agora     `sequenciasDoPlano(doc)` do plano que a tela mostra (para o "em dia"); null = não dá para saber
 * @param o.setores   [{ id, nome, ativo }] na ordem da fábrica (o nome de cada setor; a linha antiga "em todos os
 *                    setores" vale para os ativos)
 * @returns { vezes, parciais, ultima, por, setores: [{ setor_id, setor, tipo, nome, versao, quando, por, em_dia,
 *            pecas_impressas, pecas_total, completas }], desatualizadas }
 *   `em_dia`: true = todas as etiquetas do setor na pilha foram impressas na ordem do plano de agora; false = alguma
 *   saiu numa ordem que o plano já não tem (reemissão); null = não dá para saber (impressão antiga, ordem dos itens)
 */
export function coberturaDasEtiquetas(linhas, { codigo, pecas = null, agora = null, setores = [] } = {}) {
  const pedido = txt(codigo);
  const rows = Array.isArray(linhas) ? linhas : [];
  const vazio = { vezes: 0, parciais: 0, ultima: null, por: null, setores: [], desatualizadas: false };
  if (!rows.length) return vazio;
  const doPedido = Array.isArray(pecas) ? new Set(pecas.map(Number)) : null;
  const nomeDoSetor = new Map((setores || []).map((s) => [Number(s.id), s.nome]));
  const ordemDoSetor = new Map((setores || []).map((s, i) => [Number(s.id), i]));
  const assinaturaAgora = agora ? Object.fromEntries(['tecido', 'perfis', 'montagem'].map((t) => [t, assinaturaDaSequencia(agora[t] || [])])) : null;
  const porSetor = new Map();

  const registrar = (sid, r, g, ids, plano) => {
    if (!porSetor.has(sid)) {
      // a impressão mais nova do setor dá a sequência, o plano e quem imprimiu
      const doPed = g && Array.isArray(g.pedidos) ? g.pedidos.find((x) => x && x.pedido === pedido) : null;
      const tipo = SEQUENCIAS_DE_ETIQUETA.includes(doPed && doPed.tipo) ? doPed.tipo : (g && SEQUENCIAS_DE_ETIQUETA.includes(g.tipo) ? g.tipo : null);
      porSetor.set(sid, {
        setor_id: sid, setor: nomeDoSetor.get(sid) || `setor ${sid}`, tipo, nome: tipo ? NOME_DA_SEQUENCIA[tipo] : null,
        versao: plano && plano.versao != null ? Number(plano.versao) : null, quando: r.quando || null, por: r.por_nome || null,
        cobertas: new Set(), falso: false, verdadeiro: false, nulo: false,
      });
    }
    const s = porSetor.get(sid);
    // a ordem em que ESTA impressão saiu, neste setor, ainda é a do plano?
    const doPed = g && Array.isArray(g.pedidos) ? g.pedidos.find((x) => x && x.pedido === pedido) : null;
    const tipo = SEQUENCIAS_DE_ETIQUETA.includes(doPed && doPed.tipo) ? doPed.tipo : (g && SEQUENCIAS_DE_ETIQUETA.includes(g.tipo) ? g.tipo : null);
    const impressa = plano && plano.ordem && tipo && tipo !== 'pedido' ? plano.ordem[tipo] || null : null;
    const emDia = impressa && assinaturaAgora ? impressa === assinaturaAgora[tipo] : null;
    for (const id of ids) {
      if (doPedido && !doPedido.has(id)) continue;
      if (s.cobertas.has(id)) continue; // a etiqueta desta peça na pilha é de uma impressão mais nova
      s.cobertas.add(id);
      if (emDia === true) s.verdadeiro = true; else if (emDia === false) s.falso = true; else s.nulo = true;
    }
  };

  let parciais = 0;
  for (const r of rows) {
    const d = r.detalhe && typeof r.detalhe === 'object' ? r.detalhe : null;
    if (d && d.completo === false) parciais += 1;
    const plano = d && Array.isArray(d.planos) ? d.planos.find((x) => x && x.pedido === pedido) || null : null;
    for (const g of gruposDaLinha(r)) {
      if (g.setor_id == null) { for (const s of setores || []) if (s.ativo !== false) registrar(Number(s.id), r, null, g.pecas, plano); }
      else registrar(g.setor_id, r, g.grupo, g.pecas, plano);
    }
  }
  const total = doPedido ? doPedido.size : null;
  const lista = [...porSetor.values()]
    .sort((a, b) => (ordemDoSetor.get(a.setor_id) ?? 1e9) - (ordemDoSetor.get(b.setor_id) ?? 1e9))
    .map(({ cobertas, falso, verdadeiro, nulo, ...s }) => ({
      ...s,
      em_dia: falso ? false : (verdadeiro && !nulo ? true : null),
      pecas_impressas: cobertas.size,
      pecas_total: total,
      completas: total != null ? cobertas.size >= total : null,
    }));
  return {
    vezes: rows.length, parciais, ultima: rows[0].quando || null, por: rows[0].por_nome || null,
    setores: lista, desatualizadas: lista.some((s) => s.em_dia === false),
  };
}
