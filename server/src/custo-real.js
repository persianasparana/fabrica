/**
 * CUSTO REAL DA MATÉRIA-PRIMA do pedido (08/12/2026) — pedido do cliente: "no fim da produção eu faça um registro de
 * custo real da matéria-prima após produção (...) preciso estimar o quanto isso custou de fato. Fora as perdas, pois
 * quando sobra pouco demais devo calcular como custo."
 *
 * PURO (sem banco, sem rede): `custo-real-db.js` junta os dados. A conta é feita linha a linha do PLANEJADO ×
 * CONSUMIDO do pedido (as mesmas linhas que a fábrica aponta):
 *   TECIDO       → (metros usados + perda) × R$/m. Perda = as pontas de rolo do plano MENORES que a sobra mínima
 *                  (não voltam ao estoque) + o começo de cada rolo NOVO (a "ponta do rolo" das margens de produção).
 *   PERFIS       → (barras usadas × comprimento da barra − sobra que voltou ao estoque) × R$/m. Volta ao estoque só
 *                  a sobra que não é menor que a sobra mínima; o resto (ponta da barra, serra, retalhos) é perda.
 *   COMPONENTES e MATERIAL DE INSTALAÇÃO → quantidade usada × custo unitário.
 * Usado = o apontado no Planejado × consumido; sem apontamento, o planejado (a linha diz "pelo plano").
 * Custo unitário = o do Núcleo (o R$/m do tecido na cor e na largura do rolo; o do componente pelo CÓDIGO do Núcleo),
 * ou o informado à mão no registro (ex.: o preço da nota). Linha sem custo NÃO entra no total — a tela diz quantas.
 */
import { chaveMaterial } from './estrutura-peca.js';
import { numero } from './plano-emitido.js';

const r2 = (v) => Math.round(Number(v) * 100) / 100;
const r3 = (v) => Math.round(Number(v) * 1000) / 1000;
const r4 = (v) => Math.round(Number(v) * 10000) / 10000;
const nBR = (v, c = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });

export const chaveTecido = (colecao, cor, largura) => `${chaveMaterial(colecao)}|${chaveMaterial(cor)}|${Number(largura || 0).toFixed(2)}`;
/** chave do DE-PARA material do PCP → código do Núcleo (o nome do perfil ou do componente, sem acento nem caixa) */
export const chaveDoMapa = (tipo, nome) => `${tipo}|${chaveMaterial(nome)}`;
const tipoDaEtapa = (etapa) => (etapa === 'perfis' ? 'perfil' : 'componente');
const nomeDaLinha = (l) => (l.etapa === 'perfis' ? ((l.detalhe && l.detalhe.perfil) || l.descricao) : l.descricao);

/**
 * Os ajustes do registro, validados: [{ etapa, chave, perda?, sobra_volta?, custo_unit?, sku? }] → Map "etapa|chave" →
 * { perda, sobra_volta, custo_unit, sku }. Vazio = não informado (vale o calculado); `sku: ''` = tirar o código.
 */
export function validarAjustes(lista) {
  const out = new Map();
  if (lista == null) return out;
  if (!Array.isArray(lista)) throw new Error('Ajustes inválidos: envie uma lista');
  if (lista.length > 5000) throw new Error('Ajustes demais (máximo 5.000)');
  for (const a of lista) {
    if (!a || typeof a !== 'object') throw new Error('Ajuste inválido');
    const k = `${String(a.etapa || '')}|${String(a.chave || '')}`;
    const v = {};
    for (const [campo, nome, max] of [['perda', 'a perda', 1e5], ['sobra_volta', 'a sobra que voltou', 1e5], ['custo_unit', 'o custo unitário', 1e7]]) {
      if (a[campo] == null || a[campo] === '') continue;
      const n = numero(a[campo]);
      if (n == null) continue;
      if (Number.isNaN(n) || n < 0 || n > max) throw new Error(`Valor inválido em ${nome} de "${String(a.chave || '')}" — use número com vírgula nos decimais (ex.: 12,5)`);
      v[campo] = n;
    }
    if (a.sku != null) {
      const s = String(a.sku).trim();
      if (s.length > 64) throw new Error('Código do Núcleo inválido (até 64 caracteres)');
      v.sku = s;
    }
    if (Object.keys(v).length) out.set(k, v);
  }
  return out;
}

/** os rolos do plano de uma linha de TECIDO (a do pedido = todos os rolos da largura; a detalhada = aquele rolo) */
function rolosDaLinha(plano, l) {
  const d = l.detalhe || {};
  if (!String(l.chave || '').startsWith('tecido|')) return null; // peças fora do plano: cada uma no seu rolo
  const out = [];
  for (const t of (plano && plano.tecido) || []) {
    if (chaveMaterial(t.colecao) !== chaveMaterial(d.colecao) || chaveMaterial(t.cor) !== chaveMaterial(d.cor)) continue;
    for (const lg of t.larguras || []) {
      if (Math.abs(Number(lg.largura_rolo) - Number(d.largura_rolo)) > 1e-6) continue;
      for (const r of lg.rolos || []) if (d.rolo == null || Number(r.n) === Number(d.rolo)) out.push(r);
    }
  }
  return out;
}

/** a perda de TECIDO pelo plano: as pontas pequenas (< sobra mínima) + o começo de cada rolo novo */
export function perdaDoTecido(plano, l, { sobraMinimaM = 1, pontaRoloM = 0 } = {}) {
  const rolos = rolosDaLinha(plano, l);
  if (rolos == null) return { perda: 0, explica: 'peças fora do plano de corte (cada uma no seu rolo): a sobra não é conhecida — informe a perda, se houver', sem_dado: true };
  if (!rolos.length) return { perda: 0, explica: 'o plano não tem os rolos desta largura', sem_dado: true };
  const pequenas = []; let semPonta = 0; let novos = 0;
  for (const r of rolos) {
    const p = r.ponta_m == null ? null : Number(r.ponta_m);
    if (p == null || Number.isNaN(p)) semPonta += 1;
    else if (p > 0 && p < sobraMinimaM) pequenas.push(p);
    if (!r.estoque) novos += 1; // rolo que não veio do estoque = rolo aberto para este pedido
  }
  const comeco = pontaRoloM > 0 ? r3(novos * pontaRoloM) : 0;
  const perda = r3(pequenas.reduce((s, p) => s + p, 0) + comeco);
  const partes = [];
  if (pequenas.length) partes.push(`${pequenas.length} ponta(s) de rolo menor(es) que ${nBR(sobraMinimaM)} m (${pequenas.map((p) => nBR(p)).join(' + ')} m)`);
  if (comeco > 0) partes.push(`começo do rolo ${nBR(pontaRoloM)} m × ${novos} rolo(s) aberto(s) para o pedido`);
  if (semPonta) partes.push(`${semPonta} rolo(s) sem a sobra no plano`);
  return { perda, explica: partes.length ? partes.join(' · ') : `nenhuma ponta menor que ${nBR(sobraMinimaM)} m`, sem_dado: semPonta > 0 && !pequenas.length };
}

/**
 * Os preços do Núcleo: o R$/m de cada tecido (coleção × cor × largura) pelo relatório de custo do pedido e o custo
 * de cada material pelo catálogo (código do Núcleo).
 * @param relatorio a resposta de `/relatorio-orcamento` do pedido (ou null)   @param catalogo [{ sku, nome, un, custo_unit }]
 */
export function precosDoNucleo(relatorio, catalogo) {
  const tecido = new Map();
  const rel = relatorio || {};
  // o plano do pedido (consumo pelo pedido, v14.98): cada largura do rolo com o custo e o comprimento — o preço da COR
  for (const g of rel.aproveitamento || []) {
    for (const l of g.larguras || []) {
      if (Number(l.comprimento) > 0 && Number(l.custo) > 0) tecido.set(chaveTecido(g.colecao, g.cor, l.largura_rolo), r4(Number(l.custo) / Number(l.comprimento)));
    }
  }
  // o tecido de cada peça (as que ficam fora do plano; e o caminho por ambiente)
  for (const p of rel.pecas || []) {
    for (const m of p.materiais || []) {
      if (m.tipo !== 'tecido' || !(Number(m.custo_unit) > 0)) continue;
      const k = chaveTecido(m.colecao != null ? m.colecao : p.colecao, m.cor != null ? m.cor : p.cor, m.largura_rolo);
      if (!tecido.has(k)) tecido.set(k, r4(m.custo_unit));
    }
  }
  const materiais = new Map();
  for (const m of catalogo || []) {
    if (m && m.sku != null && String(m.sku) !== '' && Number.isFinite(Number(m.custo_unit))) materiais.set(String(m.sku), { sku: String(m.sku), nome: m.nome || '', un: m.un || '', custo_unit: Number(m.custo_unit) });
  }
  // o que este pedido usa no Núcleo (também o que o catálogo esconde da venda avulsa)
  const doPedido = new Set();
  for (const m of rel.materiais_producao || rel.materiais || []) {
    if (!m || m.tipo === 'tecido' || m.sku == null) continue;
    const s = String(m.sku);
    doPedido.add(s);
    if (!materiais.has(s) && Number(m.custo_unit) > 0) materiais.set(s, { sku: s, nome: m.descricao || '', un: m.un || '', custo_unit: Number(m.custo_unit) });
  }
  return { tecido, materiais, doPedido };
}

const somar = (linhas) => {
  const t = { custo_planejado: 0, custo_real: 0, custo_perda: 0, linhas: linhas.length, com_custo: 0, sem_custo: 0, pelo_plano: 0 };
  for (const l of linhas) {
    if (l.usado_origem !== 'apontado') t.pelo_plano += 1;
    if (l.custo_real == null) { t.sem_custo += 1; continue; }
    t.com_custo += 1;
    t.custo_planejado += l.custo_planejado || 0; t.custo_real += l.custo_real || 0; t.custo_perda += l.custo_perda || 0;
  }
  t.custo_planejado = r2(t.custo_planejado); t.custo_real = r2(t.custo_real); t.custo_perda = r2(t.custo_perda);
  t.diferenca = r2(t.custo_real - t.custo_planejado);
  t.diferenca_pct = t.custo_planejado > 0 ? Math.round((t.diferenca / t.custo_planejado) * 1000) / 10 : null;
  return t;
};

/**
 * A conta do custo real do pedido.
 * @param etapas  as etapas do Planejado × consumido (`compararConsumo`): linhas com o planejado e o apontado
 * @param plano   o retrato do plano (rolos com a sobra; perfis com a sobra que volta ao estoque)
 * @param precos  `precosDoNucleo(...)`   @param cfg os parâmetros da produção (sobra mínima)
 * @param ajustes Map de `validarAjustes`  @param mapa { "perfil|nome": sku, "componente|nome": sku } (de-para gravado)
 */
export function custoDoPedido({ etapas, plano, precos, cfg, ajustes = new Map(), mapa = {} }) {
  const P = precos || { tecido: new Map(), materiais: new Map(), doPedido: new Set() };
  const sob = ((cfg && cfg.consumo) || {}).sobra_minima || {};
  const sobraMinimaM = Number(sob.tecido_m) || 0;
  const sobraBarraM = (Number(sob.perfil_cm) || 0) / 100;
  const pontaRoloM = (Number(((plano && plano.folgas) || {}).ponta_rolo_cm) || 0) / 100;
  const saida = [];
  for (const e of etapas || []) {
    const linhas = (e.linhas || []).map((l) => {
      const aj = ajustes.get(`${l.etapa}|${l.chave}`) || {};
      const d = l.detalhe || {};
      const planejado = Number(l.planejado) || 0;
      const apontado = l.consumido != null;
      const usado = apontado ? Number(l.consumido) : planejado;
      const o = {
        etapa: l.etapa, chave: l.chave, grupo: l.grupo || null, descricao: l.descricao, unidade: l.unidade,
        planejado, usado, usado_origem: apontado ? 'apontado' : (l.de_outra_versao ? 'outra_versao' : 'plano'),
        un_custo: l.unidade, qtd_planejada: planejado, qtd_real: usado, perda: 0, perda_planejada: 0, perda_origem: null, perda_explica: null,
        sobra_volta: null, sku: null, sku_origem: null, material_nucleo: null, custo_unit: null, custo_unit_origem: null,
        custo_planejado: null, custo_real: null, custo_perda: null, diferenca: null, aviso: null,
      };
      if (l.etapa === 'tecido') {
        const pp = perdaDoTecido(plano, l, { sobraMinimaM, pontaRoloM });
        o.un_custo = 'm';
        o.perda_planejada = pp.perda;
        o.perda = aj.perda != null ? r3(aj.perda) : pp.perda;
        o.perda_origem = aj.perda != null ? 'informado' : 'plano';
        o.perda_explica = pp.explica;
        o.qtd_planejada = r3(planejado + pp.perda);
        o.qtd_real = r3(usado + o.perda);
        const k = chaveTecido(d.colecao, d.cor, d.largura_rolo);
        if (aj.custo_unit != null) { o.custo_unit = aj.custo_unit; o.custo_unit_origem = 'informado'; }
        else if (P.tecido.has(k)) { o.custo_unit = P.tecido.get(k); o.custo_unit_origem = 'nucleo'; }
      } else {
        // perfis e componentes: o código do Núcleo — o escolhido no registro › o da Estrutura do PCP › o de-para gravado
        const kMapa = chaveDoMapa(tipoDaEtapa(l.etapa), nomeDaLinha(l));
        if (aj.sku != null) { o.sku = aj.sku || null; o.sku_origem = aj.sku ? 'informado' : null; }
        else if (d.sku) { o.sku = String(d.sku); o.sku_origem = 'estrutura'; }
        else if (mapa && mapa[kMapa]) { o.sku = String(mapa[kMapa]); o.sku_origem = 'mapa'; }
        const mat = o.sku ? P.materiais.get(o.sku) : null;
        if (mat) o.material_nucleo = { sku: mat.sku, nome: mat.nome, un: mat.un };
        else if (o.sku) o.aviso = `o código ${o.sku} não está no cadastro do Núcleo`;
        if (aj.custo_unit != null) { o.custo_unit = aj.custo_unit; o.custo_unit_origem = 'informado'; }
        else if (mat) { o.custo_unit = mat.custo_unit; o.custo_unit_origem = 'nucleo'; }
        if (l.etapa === 'perfis') {
          const barraM = Number(d.barra_m) || 0;
          const metros = Number(d.metros) || 0;
          const pl = ((plano && plano.perfis) || []).find((x) => chaveMaterial(x.perfil) === chaveMaterial(d.perfil)) || {};
          const guardarPlano = pl.sobra_guardar_m != null ? Number(pl.sobra_guardar_m) : 0;
          // 12/12/2026 — a sobra mínima do PERFIL (Parâmetros → Perfis), a que o plano usou; sem ela, a geral
          const sobraDoPerfilM = pl.limites && pl.limites.sobra_minima_cm != null ? Number(pl.limites.sobra_minima_cm) / 100 : sobraBarraM;
          o.un_custo = 'm';
          o.sobra_volta = r3(aj.sobra_volta != null ? aj.sobra_volta : (l.sobra != null ? Number(l.sobra) : guardarPlano));
          o.perda_origem = aj.sobra_volta != null ? 'informado' : (l.sobra != null ? 'apontado' : 'plano');
          o.qtd_planejada = r3(Math.max(0, planejado * barraM - guardarPlano));
          o.qtd_real = r3(Math.max(0, usado * barraM - o.sobra_volta));
          o.perda_planejada = r3(Math.max(0, o.qtd_planejada - metros));
          o.perda = r3(Math.max(0, o.qtd_real - metros));
          o.perda_explica = `${nBR(usado, 0)} barra(s) × ${nBR(barraM)} m − sobra que voltou ao estoque ${nBR(o.sobra_volta)} m = ${nBR(o.qtd_real)} m; cortes ${nBR(metros)} m → perda ${nBR(o.perda)} m (ponta da barra, serra e retalhos menores que ${nBR(sobraDoPerfilM)} m${pl.limites && pl.limites.sobra_minima_origem === 'perfil' ? ', a sobra mínima deste perfil' : ''})`;
          if (mat && !/^m$/i.test(String(mat.un || '').trim())) o.aviso = `o material do Núcleo (${mat.nome}) não é cobrado por metro (${mat.un}) — confira o código`;
        } else if (mat && String(mat.un || '').trim() && chaveMaterial(mat.un) !== chaveMaterial(l.unidade)) {
          o.aviso = `unidade diferente: o PCP conta em ${l.unidade}, o Núcleo em ${mat.un} — confira`;
        }
      }
      if (o.custo_unit != null) {
        o.custo_planejado = r2(o.qtd_planejada * o.custo_unit);
        o.custo_real = r2(o.qtd_real * o.custo_unit);
        o.custo_perda = r2(o.perda * o.custo_unit);
        o.diferenca = r2(o.custo_real - o.custo_planejado);
      }
      return o;
    });
    saida.push({ etapa: e.etapa, nome: e.nome, linhas, totais: somar(linhas) });
  }
  const todas = saida.flatMap((e) => e.linhas);
  return {
    etapas: saida,
    totais: somar(todas),
    sem_custo: todas.filter((l) => l.custo_real == null).map((l) => ({ etapa: l.etapa, chave: l.chave, descricao: l.descricao })),
    parametros: {
      sobra_minima_tecido_m: sobraMinimaM, sobra_minima_perfil_cm: r2(sobraBarraM * 100), ponta_rolo_cm: r2(pontaRoloM * 100),
      // 12/12/2026 — os perfis com sobra mínima própria no plano (Parâmetros → Perfis)
      ...(((plano && plano.perfis) || []).some((x) => x.limites && x.limites.sobra_minima_origem === 'perfil')
        ? { sobra_minima_por_perfil: ((plano && plano.perfis) || []).filter((x) => x.limites && x.limites.sobra_minima_origem === 'perfil').map((x) => ({ perfil: x.perfil, sobra_minima_cm: Number(x.limites.sobra_minima_cm) })) }
        : {}),
    },
  };
}

/** o que vai para o DE-PARA (material → código do Núcleo) a partir dos ajustes de um registro */
export function mapaDosAjustes(etapas, ajustes) {
  const out = {};
  for (const e of etapas || []) {
    for (const l of e.linhas || []) {
      if (l.etapa === 'tecido') continue;
      const aj = ajustes.get(`${l.etapa}|${l.chave}`);
      if (!aj || aj.sku == null) continue;
      out[chaveDoMapa(tipoDaEtapa(l.etapa), nomeDaLinha(l))] = aj.sku || null;
    }
  }
  return out;
}
