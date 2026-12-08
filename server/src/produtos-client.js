/**
 * Cliente HTTP do NÚCLEO DE PRODUTOS (:3070) — F3 + Plano de Corte.
 *
 * Puxa o BOM (materiais com custo) por SKU+medida para ENRIQUECER a Saída de
 * Materiais da Ordem de Corte, e o PLANEJAMENTO DE CORTE em lote (impressão
 * por pedido). É LEITURA e OPCIONAL: se o Núcleo estiver fora, a env não
 * estiver configurada, ou der qualquer erro, devolve null/[] e o chamador
 * decide (best-effort, NUNCA lança, NUNCA tem outbox — não há efeito
 * colateral a garantir). Auth por X-Service-Key (ADR-0008).
 */

const base = () => (process.env.PRODUTOS_API_BASE || 'http://127.0.0.1:3070/api/v1').replace(/\/+$/, '');
const chave = () => process.env.PRODUTOS_SERVICE_KEY || '';
export const habilitado = () => process.env.PRODUTOS_BOM_ENABLED === '1' && Boolean(chave());

// cache curto por sku|L|H (anti-N+1 numa OC de lote); vive só no processo
const cache = new Map();
const TTL = 60 * 1000;

// ─── Planejamento de Corte (v8.8 do Núcleo) ─────────────────────────────────
// Habilitado quando a chave de serviço existe; PRODUTOS_PLANO_CORTE_ENABLED=0
// desliga sem tirar a chave (kill switch).
export const planoCorteHabilitado = () =>
  Boolean(chave()) && process.env.PRODUTOS_PLANO_CORTE_ENABLED !== '0';

/**
 * Plano de corte EM LOTE (1 chamada por pedido/impressão — sem cache).
 * `pecas` = [{ ref, produto_sku?, tipo?, colecao?, largura, altura (METROS),
 * modo?, box?, bando?, variante? }]. Retorna o array `data` do Núcleo ou
 * null em qualquer erro (o chamador decide o que fazer — aqui vira 502).
 */
// 27/11/2026 — o Núcleo aceita até 500 peças por chamada do /plano-corte: pedido maior vai em blocos
// (antes voltava "Núcleo indisponível" e o pedido grande ficava sem plano de corte nenhum).
const PLANO_CORTE_BLOCO = 500;
async function planoCorteDoBloco(pecas) {
  const resp = await fetch(`${base()}/plano-corte`, {
    method: 'POST',
    headers: { 'X-Service-Key': chave(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ pecas }),
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) return null;
  const j = await resp.json();
  if (!Array.isArray(j && j.data)) return null;
  return { pecas: j.data, resumoTecido: Array.isArray(j.resumo_tecido) ? j.resumo_tecido : [] };
}
export async function buscarPlanoCorte(pecas) {
  if (!planoCorteHabilitado() || !Array.isArray(pecas) || !pecas.length) return null;
  try {
    const out = { pecas: [], resumoTecido: [] };
    for (let i = 0; i < pecas.length; i += PLANO_CORTE_BLOCO) {
      const r = await planoCorteDoBloco(pecas.slice(i, i + PLANO_CORTE_BLOCO));
      if (!r) return null;
      out.pecas.push(...r.pecas);
      // v09/08 — o Núcleo manda também o resumo de tecido/bobinas (estimativa peça a peça, sem aproveitamento)
      for (const t of r.resumoTecido) {
        const g = out.resumoTecido.find((x) => x.colecao === t.colecao && Number(x.largura_rolo) === Number(t.largura_rolo));
        if (!g) out.resumoTecido.push({ ...t });
        else { g.pecas = (Number(g.pecas) || 0) + (Number(t.pecas) || 0); g.metros = Math.round(((Number(g.metros) || 0) + (Number(t.metros) || 0)) * 100) / 100; g.bobinas = (Number(g.bobinas) || 0) + (Number(t.bobinas) || 0); }
      }
    }
    return out;
  } catch {
    return null;
  }
}

/** Variantes de corte (pro dropdown de override). Cache 60s; [] em erro. */
export async function buscarVariantesCorte() {
  if (!planoCorteHabilitado()) return [];
  const k = '__variantes_corte__';
  const hit = cache.get(k);
  if (hit && Date.now() - hit.em < TTL) return hit.val;
  try {
    const resp = await fetch(`${base()}/plano-corte/variantes`, {
      headers: { 'X-Service-Key': chave() },
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return [];
    const j = await resp.json();
    const val = Array.isArray(j && j.data) ? j.data : [];
    cache.set(k, { em: Date.now(), val });
    return val;
  } catch {
    return [];
  }
}

/**
 * MARGENS DE PRODUÇÃO (Núcleo v14.104: Regras gerais → Margens de produção) — a ponta da barra, a serra, a
 * ponta do rolo, o esquadro da faixa, as faixas do sheer e as folgas de altura/largura do tecido. O PCP só LÊ
 * (a tela de Parâmetros mostra de onde vem cada número; edita-se no painel do Núcleo). Sem cache: é uma tela
 * de cadastro. `null` = Núcleo fora do ar ou anterior à v14.104.
 */
// ─── NOMES das opções da venda (08/12/2026 — a especificação completa da peça nos documentos) ───
// motor/controle de rolô, peças/estilos/mecanismos/aberturas/controles da cortina, motorização e controle da
// Celular, comando da PH 50mm: sku/id → o nome que o vendedor viu na tela. As MESMAS listas que o Comercial lê
// para o PDF do pedido (rotulosDasOpcoes, v2.140.0). Cache de 60 s; Núcleo fora = listas vazias (a opção de
// código sem nome não sai no documento — nunca "m0").
let rotulosCache = null;
export async function buscarRotulosDasOpcoes() {
  const r = { motores: {}, controles: {}, cortina: { pecas: {}, estilos: {}, mecanismos: {}, aberturas: {}, emissores: {} }, celular: { motorizacoes: {}, controles: {} }, ph50Comandos: {} };
  if (!chave()) return r;
  if (rotulosCache && Date.now() - rotulosCache.em < TTL) return rotulosCache.valor;
  const pegar = async (caminho) => {
    try {
      const resp = await fetch(`${base()}/catalogo/${caminho}`, { headers: { 'X-Service-Key': chave() }, signal: AbortSignal.timeout(2500) });
      if (!resp.ok) return null;
      const j = await resp.json().catch(() => null);
      return j && j.data != null ? j.data : null;
    } catch {
      return null;
    }
  };
  const lista = (v) => (Array.isArray(v) ? v : []);
  const [motores, controles, cortina, celular, ph50] = await Promise.all([pegar('motores'), pegar('acionamentos'), pegar('cortina'), pegar('celular'), pegar('ph50')]);
  // "Marca Nome" (o " · " do nome do catálogo vira vírgula: no documento ele separa as informações da peça)
  const marcaNome = (l) => [l.marca, l.nome].map((x) => String(x ?? '').trim().replace(/\s*·\s*/g, ', ')).filter(Boolean).join(' ');
  for (const l of lista(motores)) if (l && l.id && marcaNome(l)) r.motores[String(l.id)] = marcaNome(l);
  for (const l of lista(controles)) if (l && l.id && marcaNome(l)) r.controles[String(l.id)] = marcaNome(l);
  const c = cortina && typeof cortina === 'object' ? cortina : {};
  for (const [campo, destino] of [['pecas', 'pecas'], ['estilos', 'estilos'], ['mecanismos', 'mecanismos'], ['aberturas', 'aberturas']]) {
    for (const x of lista(c[campo])) if (x && x.id) r.cortina[destino][String(x.id)] = String(x.nome ?? x.id);
  }
  for (const grupo of Object.values(c.emissores && typeof c.emissores === 'object' ? c.emissores : {})) {
    for (const e of lista(grupo)) if (e && e.sku) r.cortina.emissores[String(e.sku)] = String(e.nome ?? e.sku);
  }
  const cel = celular && typeof celular === 'object' ? celular : {};
  for (const m of lista(cel.motorizacoes)) if (m && m.id && m.nome) r.celular.motorizacoes[String(m.id)] = String(m.nome);
  for (const g of Object.values(cel.controles && typeof cel.controles === 'object' ? cel.controles : {})) {
    for (const x of lista(g)) if (x && x.id && x.nome) r.celular.controles[String(x.id)] = String(x.nome);
  }
  const p50 = ph50 && typeof ph50 === 'object' ? ph50 : {};
  for (const x of lista(p50.comandos)) if (x && x.valor && x.label) r.ph50Comandos[String(x.valor)] = String(x.label);
  // só guarda quando veio alguma coisa (Núcleo fora do ar não "esquenta" um cache vazio)
  if (Object.keys(r.motores).length || Object.keys(r.cortina.mecanismos).length || Object.keys(r.celular.motorizacoes).length) {
    rotulosCache = { em: Date.now(), valor: r };
  }
  return r;
}

export async function buscarMargensProducao() {
  if (!chave()) return null;
  try {
    const resp = await fetch(`${base()}/catalogo/margens-producao`, {
      headers: { 'X-Service-Key': chave() },
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return null;
    const j = await resp.json();
    return j && j.data && typeof j.data === 'object' ? j.data : null;
  } catch {
    return null;
  }
}

// ─── Coleções do catálogo — ESTOQUE DE TECIDO (04/12/2026) ──────────────────
// O cadastro dos rolos escolhe coleção, cor e largura do catálogo do Núcleo (`GET /catalogo/colecoes`) e
// mostra a FAIXA PADRÃO do sheer (`faixa_padrao: { tecido_cm, tela_cm } | null`, repassada como vier).
// Sem dinheiro (preço mínimo/máximo do catálogo ficam fora). Cache de 60 s no processo; Núcleo fora = a
// última lista boa (se houver) com `nucleo: false` — nunca lança.
const COLECOES_TTL = 60 * 1000;
let colecoesCache = null; // { em, data }
function colecaoDoNucleo(item) {
  const larguras = (Array.isArray(item.larguras) ? item.larguras : [])
    .map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const cores = (Array.isArray(item.cores) ? item.cores : []).map((c) => String(c ?? '').trim()).filter(Boolean);
  const faixa = item.faixa_padrao && typeof item.faixa_padrao === 'object' && !Array.isArray(item.faixa_padrao) ? item.faixa_padrao : null;
  return { colecao: String(item.colecao).trim(), familia: item.familia ? String(item.familia) : null, larguras, cores, faixa_padrao: faixa };
}
/** `{ data: [{ colecao, familia, larguras[], cores[], faixa_padrao }], nucleo: bool, motivo? }` */
export async function consultarColecoesNucleo() {
  if (!chave()) {
    return { data: colecoesCache ? colecoesCache.data : [], nucleo: false, motivo: 'Integração com o Núcleo de Produtos não configurada (PRODUTOS_SERVICE_KEY)' };
  }
  if (colecoesCache && Date.now() - colecoesCache.em < COLECOES_TTL) return { data: colecoesCache.data, nucleo: true };
  try {
    const resp = await fetch(`${base()}/catalogo/colecoes`, {
      headers: { 'X-Service-Key': chave() },
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const j = await resp.json();
    if (!Array.isArray(j && j.data)) throw new Error('resposta sem a lista de coleções');
    const data = j.data.filter((x) => x && x.colecao != null && String(x.colecao).trim() !== '').map(colecaoDoNucleo);
    colecoesCache = { em: Date.now(), data };
    return { data, nucleo: true };
  } catch (e) {
    const motivo = e && e.name === 'TimeoutError' ? 'tempo esgotado (5 s)' : (e && e.message) || 'falha de rede';
    return { data: colecoesCache ? colecoesCache.data : [], nucleo: false, motivo: `Núcleo de Produtos não respondeu as coleções: ${motivo}` };
  }
}
/** As coleções do catálogo (fail-soft: [] com o Núcleo fora e sem lista anterior). */
export async function buscarColecoesNucleo() {
  return (await consultarColecoesNucleo()).data;
}

// ─── Lista de materiais de produção (v14.88 do Núcleo) — P0 do planejamento ─
// Habilitada quando a chave de serviço existe; PRODUTOS_LISTA_MATERIAIS_ENABLED=0
// desliga sem tirar a chave (kill switch).
export const listaMateriaisHabilitado = () =>
  Boolean(chave()) && process.env.PRODUTOS_LISTA_MATERIAIS_ENABLED !== '0';

/**
 * Lista de materiais EM LOTE (1 chamada por pedido/tela — sem cache).
 * `pecas` = o mesmo corpo do /relatorio-orcamento ({ ref, qtd, ...campos do
 * /precificar }, medidas em METROS). Retorna o `data` do Núcleo (sem
 * dinheiro) ou null em qualquer erro.
 */
export async function buscarListaMateriais(pecas, extras = {}) {
  if (!listaMateriaisHabilitado() || !Array.isArray(pecas) || !pecas.length) return null;
  ultimoErroListaMateriais = null;
  try {
    // 08/12/2026 — `rota: 'relatorio-orcamento'`: o MESMO corpo, COM o custo (o custo real do pedido — só administrador)
    const rota = extras && extras.rota === 'relatorio-orcamento' ? 'relatorio-orcamento' : 'lista-materiais';
    const resp = await fetch(`${base()}/${rota}`, {
      method: 'POST',
      headers: { 'X-Service-Key': chave(), 'Content-Type': 'application/json' },
      // 07/12/2026 — `rolos`: os rolos do ESTOQUE DE TECIDO do PCP que o plano deste pedido pode usar (Núcleo
      // v14.106: o cômodo inteiro num rolo físico, estoque antes da compra). Núcleo anterior ignora a chave.
      body: JSON.stringify({ pecas, ...(Array.isArray(extras && extras.rolos) ? { rolos: extras.rolos } : {}) }),
      signal: AbortSignal.timeout(60000),
    });
    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`;
      try { const e = await resp.json(); if (e && (e.message || e.error)) msg += ` — ${e.message || e.error}`; } catch { /* corpo não-JSON */ }
      ultimoErroListaMateriais = msg;
      return null;
    }
    const j = await resp.json();
    return j && j.data && typeof j.data === 'object' ? j.data : null;
  } catch (e) {
    ultimoErroListaMateriais = e && e.name === 'TimeoutError' ? 'tempo esgotado (60 s)' : (e && e.message) || 'falha de rede';
    return null;
  }
}
/**
 * 08/12/2026 — o CUSTO de cada material do cadastro do Núcleo (componentes, motores, emissores — o custo efetivo, o
 * mesmo da peça; alumínio pelo peso): `GET /catalogo/avulsos?com_ocultos=1`. Só para o custo real do pedido (admin).
 * @returns [{ sku, nome, un, custo_unit, tipo, categoria }] ou null (Núcleo fora / sem chave)
 */
let cacheMateriais = null;
export async function buscarMateriaisNucleo() {
  if (!listaMateriaisHabilitado()) return null;
  if (cacheMateriais && Date.now() - cacheMateriais.t < 5 * 60 * 1000) return cacheMateriais.v;
  try {
    const resp = await fetch(`${base()}/catalogo/avulsos?com_ocultos=1`, { headers: { 'X-Service-Key': chave() }, signal: AbortSignal.timeout(20000) });
    if (!resp.ok) return null;
    const j = await resp.json();
    const v = ((j && j.data) || []).filter((x) => x && x.tipo !== 'tecido' && x.sku_cadastro != null).map((x) => ({
      sku: String(x.sku_cadastro), nome: x.nome || '', un: x.un || '', custo_unit: Number(x.custo_unit), tipo: x.tipo || null, categoria: x.categoria_nome || x.categoria || null,
    }));
    cacheMateriais = { t: Date.now(), v };
    return v;
  } catch { return null; }
}

/** motivo da última falha de buscarListaMateriais (P1: a tela mostra em vez de "indisponível") */
let ultimoErroListaMateriais = null;
export function erroListaMateriais() { return ultimoErroListaMateriais; }

/**
 * BOM de um produto para uma medida (METROS). Retorna
 * { custo_total, itens: [{ sku, descricao, unidade, quantidade, custo_unitario, custo_total }] }
 * ou null (não configurado / fora / sem sku / erro).
 */
export async function buscarBom(sku, larguraM, alturaM) {
  if (!habilitado() || !sku || !(larguraM > 0) || !(alturaM > 0)) return null;
  const k = `${sku}|${larguraM.toFixed(3)}|${alturaM.toFixed(3)}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.em < TTL) return hit.val;
  try {
    const url = `${base()}/catalogo/produtos/${encodeURIComponent(sku)}/bom?largura=${larguraM}&altura=${alturaM}`;
    const resp = await fetch(url, { headers: { 'X-Service-Key': chave() }, signal: AbortSignal.timeout(5000) });
    if (!resp.ok) { cache.set(k, { em: Date.now(), val: null }); return null; }
    const j = await resp.json();
    const val = j && j.data ? j.data : null;
    cache.set(k, { em: Date.now(), val });
    return val;
  } catch {
    cache.set(k, { em: Date.now(), val: null });
    return null;
  }
}
