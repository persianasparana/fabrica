/**
 * A PEÇA PELA ESTRUTURA DO PRODUTO (PCP) — os cortes e os materiais da peça calculados pelas FÓRMULAS
 * do cadastro do PCP e CONFERIDOS com o plano de corte do Núcleo de Produtos (29/11/2026).
 *
 * Pedido do cliente (29/11), com o pedido 2026/1348: *"Preciso contabilizar corretamente os consumos,
 * cruze com as fórmulas de desconto de corte que tínhamos no PCP pois com isso iremos gerar as ordens de
 * produção corretamente (...) a lista de materiais descrita no PCP legado, para montar a lista de
 * materiais para o PCP separar, mas é importante separar o que é da produção do que é da instalação"*.
 *
 * Há DOIS cadastros que sabem cortar a peça:
 *   · a Estrutura do Produto do PCP (`pcp_produtos`): fórmulas de corte (com quantidade, funções das
 *     planilhas — varetas, garras —, medidas extras da peça) e a lista de COMPONENTES que a bancada
 *     reconhece ("Comando Mini", "Tampa Base Duo"…);
 *   · o plano de corte do Núcleo (`planoCortes`, 47 variantes): linhas "L/H ± desconto" e a variante que
 *     a VENDA resolveu (família, tubo, bandô, box, motor).
 * Aqui os dois se encontram, por PEÇA: a Estrutura é achada pelo item (o PCP escolheu) ou pela variante
 * que o Núcleo resolveu (`variantes_nucleo` da Estrutura); os cortes saem das fórmulas do PCP e cada um é
 * conferido com a linha do Núcleo. Divergência nunca é resolvida em silêncio: sai marcada.
 *
 * Módulo PURO (sem banco, sem rede) — testes em `test/estrutura-peca.test.mjs`.
 */
import { calcularCortesTolerante, avaliarFormula, keyDe } from './corte.js';

const r1 = (v) => Math.round(Number(v) * 10) / 10;
const r3 = (v) => Math.round(Number(v) * 1000) / 1000;
const txt = (v) => String(v == null ? '' : v).trim();
const semAcento = (s) => txt(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// ── PARÂMETROS (pcp_config.producao_cfg) ───────────────────────────────────────────────────────
export const DESTINOS = ['producao', 'instalacao'];
export const FONTES_DE_CORTE = ['estrutura', 'nucleo'];

/** O padrão do CÓDIGO; o que vale é o que está gravado em `pcp_config.producao_cfg` (tela Parâmetros). */
export const PRODUCAO_CFG_PADRAO = Object.freeze({
  // de onde saem as medidas dos cortes de PERFIL quando a peça tem Estrutura do PCP e plano do Núcleo
  fonte_cortes: 'estrutura',
  // diferença (cm) até a qual duas medidas contam como iguais na conferência
  tolerancia_cm: 0.05,
  // palavras que marcam um componente como de INSTALAÇÃO quando o cadastro não diz (só o padrão inicial:
  // o que vale é o campo "destino" de cada componente da Estrutura)
  instalacao_palavras: ['garra', 'parafuso', 'bucha'],
  // a ORDEM do corte num pedido por partes: 'partes' = por RODADAS (primeiro os rolos e as barras que têm peça
  // da 1ª parte, depois os da 2ª… — cada parte fica liberada para a montagem o quanto antes, com o MESMO
  // plano e o mesmo consumo); 'pedido' = o pedido inteiro, uma largura de rolo / um perfil por vez
  sequencia_de_corte: 'partes',
  // perda da serra por corte de perfil, em mm (0 = não conta — o plano de barras é o do Núcleo)
  serra_mm: 0,
  // pedido com peças de cores de perfil diferentes: cada cor tem as suas barras
  barras_por_cor: true,
  // …menos os perfis SEM COR (o tubo de alumínio natural serve a qualquer cor): o perfil cujo nome traz uma
  // destas palavras não é separado por cor — senão o plano pede barras a mais e o consumido nunca fecha
  barras_sem_cor_palavras: ['natural'],
  // os SETORES que contam como corte (ids de pcp_setores): a montagem de uma parte só é liberada quando TODAS
  // as peças dela passaram por todos eles. Vazio = automático: os setores marcados "imprime ordem de corte"
  // no cadastro e, se nenhum estiver marcado, os de nome "Corte…"
  setores_de_corte: [],
  // ETIQUETAS — a ordem em que as etiquetas de cada setor saem da impressora: 'plano' = na sequência do documento
  // do lote que o setor segue (corte do tecido: rolo → faixa → peça · corte dos perfis: barra a barra · montagem:
  // parte → cômodo → peça); 'pedido' = a ordem dos itens do pedido (como era até 29/11/2026).
  // `setores` = o documento de cada setor (id do setor → 'tecido' | 'perfis' | 'montagem' | 'pedido'); setor fora
  // da lista = automático (`sequencia-plano.js sequenciaAutomaticaDoSetor`)
  etiquetas: { sequencia: 'plano', setores: {} },
  consumo: {
    // o NÍVEL do planejado × consumido: 'pedido' = RESUMIDO, uma linha por material no pedido inteiro (tecido por
    // coleção × cor × largura do rolo, perfil por perfil, componente por componente) — o PCP lança o que os
    // funcionários informam, em geral só o que passou do planejado; 'detalhado' = rolo a rolo e parte a parte
    nivel: 'pedido',
    // desvio (%) entre o planejado e o consumido a partir do qual o apontamento pede o MOTIVO
    tolerancia_pct: { tecido: 3, perfil: 3, componente: 0 },
    // a sobra só "volta ao estoque" a partir desta medida; menor que isso é perda
    sobra_minima: { tecido_m: 1, perfil_cm: 50 },
    exigir_motivo: true,
  },
});

const num = (v, padrao, { min = -Infinity, max = Infinity } = {}) => {
  const n = Number(String(v == null ? '' : v).replace(',', '.'));
  return v !== '' && v != null && Number.isFinite(n) && n >= min && n <= max ? n : padrao;
};

/** Lê (e saneia) a configuração gravada; chave ausente ou inválida = o padrão do código. */
export const NIVEIS_DO_CONSUMO = ['pedido', 'detalhado'];
/** a ordem das etiquetas: 'plano' (a do documento que o setor segue) ou 'pedido' (a dos itens) */
export const ORDENS_DAS_ETIQUETAS = ['plano', 'pedido'];
/** o documento que um setor pode seguir (a MESMA lista de `sequencia-plano.js SEQUENCIAS_DE_ETIQUETA`) */
export const DOCUMENTOS_DO_SETOR = ['tecido', 'perfis', 'montagem', 'pedido'];

export function producaoCfg(bruto) {
  let o = bruto;
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch { o = null; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  const p = PRODUCAO_CFG_PADRAO;
  const c = (o.consumo && typeof o.consumo === 'object') ? o.consumo : {};
  const tol = (c.tolerancia_pct && typeof c.tolerancia_pct === 'object') ? c.tolerancia_pct : {};
  const sob = (c.sobra_minima && typeof c.sobra_minima === 'object') ? c.sobra_minima : {};
  const et = (o.etiquetas && typeof o.etiquetas === 'object' && !Array.isArray(o.etiquetas)) ? o.etiquetas : {};
  const etSetores = {};
  if (et.setores && typeof et.setores === 'object' && !Array.isArray(et.setores)) {
    for (const [id, doc] of Object.entries(et.setores).slice(0, 60)) {
      if (Number.isInteger(Number(id)) && Number(id) > 0 && DOCUMENTOS_DO_SETOR.includes(doc)) etSetores[String(Number(id))] = doc;
    }
  }
  const palavras = Array.isArray(o.instalacao_palavras)
    ? [...new Set(o.instalacao_palavras.map((x) => semAcento(x)).filter(Boolean))].slice(0, 60)
    : [...p.instalacao_palavras];
  const semCor = Array.isArray(o.barras_sem_cor_palavras)
    ? [...new Set(o.barras_sem_cor_palavras.map((x) => semAcento(x)).filter(Boolean))].slice(0, 30)
    : [...p.barras_sem_cor_palavras];
  return {
    fonte_cortes: FONTES_DE_CORTE.includes(o.fonte_cortes) ? o.fonte_cortes : p.fonte_cortes,
    tolerancia_cm: num(o.tolerancia_cm, p.tolerancia_cm, { min: 0, max: 5 }),
    instalacao_palavras: palavras,
    sequencia_de_corte: ['partes', 'pedido'].includes(o.sequencia_de_corte) ? o.sequencia_de_corte : p.sequencia_de_corte,
    serra_mm: num(o.serra_mm, p.serra_mm, { min: 0, max: 20 }),
    barras_por_cor: o.barras_por_cor === undefined ? p.barras_por_cor : o.barras_por_cor === true,
    barras_sem_cor_palavras: semCor,
    setores_de_corte: Array.isArray(o.setores_de_corte)
      ? [...new Set(o.setores_de_corte.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 30)
      : [...p.setores_de_corte],
    etiquetas: { sequencia: ORDENS_DAS_ETIQUETAS.includes(et.sequencia) ? et.sequencia : p.etiquetas.sequencia, setores: etSetores },
    consumo: {
      tolerancia_pct: {
        tecido: num(tol.tecido, p.consumo.tolerancia_pct.tecido, { min: 0, max: 100 }),
        perfil: num(tol.perfil, p.consumo.tolerancia_pct.perfil, { min: 0, max: 100 }),
        componente: num(tol.componente, p.consumo.tolerancia_pct.componente, { min: 0, max: 100 }),
      },
      sobra_minima: {
        tecido_m: num(sob.tecido_m, p.consumo.sobra_minima.tecido_m, { min: 0, max: 50 }),
        perfil_cm: num(sob.perfil_cm, p.consumo.sobra_minima.perfil_cm, { min: 0, max: 600 }),
      },
      exigir_motivo: c.exigir_motivo === undefined ? p.consumo.exigir_motivo : c.exigir_motivo === true,
      nivel: NIVEIS_DO_CONSUMO.includes(c.nivel) ? c.nivel : p.consumo.nivel,
    },
  };
}

// ── COMPONENTES: produção × instalação ─────────────────────────────────────────────────────────
/** O destino de um componente cujo cadastro ainda não diz: instalação se o nome traz uma das palavras. */
export function destinoPadrao(nome, palavras = PRODUCAO_CFG_PADRAO.instalacao_palavras) {
  const n = semAcento(nome);
  return (palavras || []).some((p) => p && n.includes(semAcento(p))) ? 'instalacao' : 'producao';
}
export const destinoDoComponente = (c, palavras) => (DESTINOS.includes(c && c.destino) ? c.destino : destinoPadrao(c && c.nome, palavras));

/** Chave para somar o MESMO material escrito de jeitos diferentes só na caixa/espaço (nunca "adivinha"). */
export const chaveMaterial = (nome) => semAcento(nome).replace(/\s+/g, ' ');

// ── A ESTRUTURA DA PEÇA ────────────────────────────────────────────────────────────────────────
export function variantesDaEstrutura(e) {
  const v = e && e.variantes_nucleo;
  return Array.isArray(v) ? v.map((x) => txt(x)).filter(Boolean) : [];
}

/**
 * Qual Estrutura do PCP vale para a peça:
 *   1º a que está NO ITEM (`item.produto_id` — escolhida pelo PCP: regra, SKU único, nome ou à mão);
 *   2º a que corresponde à VARIANTE que o Núcleo resolveu para a peça como ela foi vendida;
 *   senão, nenhuma (a peça segue só pelo plano do Núcleo).
 * @returns { estrutura | null, origem: 'item' | 'variante' | null, motivo?, candidatas?, variante_confere? }
 *   `variante_confere`: a Estrutura do item diz corresponder à variante do Núcleo? (null = não dá para saber)
 */
export function resolverEstrutura({ item, variante, estruturas } = {}) {
  const lista = Array.isArray(estruturas) ? estruturas : [];
  const v = txt(variante) || null;
  const idItem = item && item.produto_id != null ? Number(item.produto_id) : null;
  if (idItem) {
    const e = lista.find((x) => Number(x.id) === idItem) || null;
    if (e) {
      const vs = variantesDaEstrutura(e);
      return { estrutura: e, origem: 'item', variante_confere: v && vs.length ? vs.includes(v) : null };
    }
  }
  if (!v) return { estrutura: null, origem: null, motivo: 'sem_variante' };
  const candidatas = lista.filter((x) => x.ativo !== false && variantesDaEstrutura(x).includes(v));
  if (candidatas.length === 1) return { estrutura: candidatas[0], origem: 'variante', variante_confere: true };
  if (candidatas.length > 1) return { estrutura: null, origem: null, motivo: 'ambigua', candidatas: candidatas.map((x) => ({ id: Number(x.id), nome: x.nome })) };
  return { estrutura: null, origem: null, motivo: 'sem_estrutura' };
}

/** As medidas da peça para as fórmulas: `pcp_pecas` guarda SEMPRE em cm; a fórmula usa a unidade do produto. */
export function escopoDaPeca(peca, unidade) {
  const fator = unidade === 'm' ? 0.01 : 1;
  const largura = peca && peca.largura != null ? Number(peca.largura) * fator : 0;
  const altura = peca && peca.altura != null ? Number(peca.altura) * fator : 0;
  const escopo = { largura, altura, l: largura, a: altura, qtde: 1, qtd: 1 };
  const medidas = peca && peca.medidas && typeof peca.medidas === 'object' ? peca.medidas : null;
  if (medidas) {
    for (const [k, v] of Object.entries(medidas)) {
      if (v != null && v !== '' && Number.isFinite(Number(v))) escopo[String(k).toLowerCase()] = Number(v);
    }
  }
  if (escopo.comando) escopo.comando *= fator; // comprimento: vai na unidade do produto, como L e A
  return escopo;
}
/** O mesmo escopo em cm (as funções de quantidade das planilhas — garras, varetas — trabalham em cm). */
const escopoEmCm = (escopo, unidade) => (unidade === 'm'
  ? { ...escopo, largura: escopo.largura * 100, altura: escopo.altura * 100, l: escopo.l * 100, a: escopo.a * 100, comando: (escopo.comando || 0) * 100 }
  : escopo);

/** O PAPEL de uma linha de corte: tecido (largura/altura), corte de BARRA (perfil/tubo) ou outra medida. */
export function papelDoCorte(c) {
  const nome = semAcento(c && c.nome);
  if (/\btecido\b/.test(nome)) return String((c && c.dim) || 'L').toUpperCase() === 'A' ? 'tecido_altura' : 'tecido_largura';
  return Number(c && c.barra) > 0 ? 'barra' : 'medida';
}

/**
 * A REGRA de uma fórmula em palavras, quando ela é "medida da peça ± desconto" (o caso das planilhas):
 * `{ base: 'L' | 'A', vezes: 1 | 2, delta }` → "largura − 0,6" · "2 × altura + 15". Fórmula que não é
 * assim (SE, varetas, divisão por vias, referência a outro corte que não seja assim) devolve null — o
 * documento mostra a fórmula como está no cadastro.
 */
export function regraDaFormula(cortes, indice, unidade) {
  const c = (cortes || [])[indice];
  if (!c) return null;
  // só conta pura com a largura/altura: nada de função (SE, varetas, garras) nem de referência a outro corte —
  // uma função em degraus pode parecer reta nos pontos de teste e a "regra" sairia errada no papel
  const semMedidas = semAcento(c.formula).replace(/\b(largura|altura|l|a)\b/g, ' ');
  if (!/^[\s\d.+\-*/()=]*$/.test(semMedidas)) return null;
  const pontos = unidade === 'm' ? [[1.2, 1.6], [1.7, 1.6], [1.2, 2.3], [2.31, 2.87]] : [[120, 160], [170, 160], [120, 230], [231, 287]];
  const em = ([L, A]) => {
    const r = calcularCortesTolerante(cortes, { largura: L, altura: A, l: L, a: A, qtd: 1, qtde: 1 })[indice];
    return r && r.valor != null ? r.valor : null;
  };
  const [f0, fL, fA, fX] = pontos.map(em);
  if ([f0, fL, fA, fX].some((v) => v == null)) return null;
  const dL = (fL - f0) / (pontos[1][0] - pontos[0][0]);
  const dA = (fA - f0) / (pontos[2][1] - pontos[0][1]);
  const perto = (a, b) => Math.abs(a - b) < 1e-6;
  const inteiro = (v) => [1, 2].find((n) => perto(v, n)) || (perto(v, 0) ? 0 : null);
  const kL = inteiro(dL); const kA = inteiro(dA);
  if (kL == null || kA == null || (kL > 0) === (kA > 0)) return null; // depende das duas, de nenhuma, ou não é 1×/2×
  const base = kL > 0 ? 'L' : 'A'; const vezes = kL > 0 ? kL : kA;
  const delta = f0 - vezes * (base === 'L' ? pontos[0][0] : pontos[0][1]);
  // confere num 4º ponto: é mesmo uma reta
  const previsto = vezes * (base === 'L' ? pontos[3][0] : pontos[3][1]) + delta;
  if (!perto(previsto, fX)) return null;
  return { base, vezes, delta: r3(delta) };
}

/**
 * Os CORTES e os COMPONENTES de uma peça pela Estrutura do PCP.
 * @param estrutura { id, nome, unidade: 'cm' | 'm', cortes[], componentes[] }
 * @param peca      { largura, altura (cm), medidas? }
 * @returns {
 *   cortes: [{ nome, papel, dim, valor, unidade, cm, qtd, barra_m, perfil, formula, regra, erro? }],
 *   componentes: [{ nome, qtd, un, destino, obs, sku }],
 *   erros: [texto]
 * }
 * `cm` = a medida em centímetros (1 casa) quando a linha é um comprimento comparável com o Núcleo:
 * estrutura em cm → o próprio valor; estrutura em metros → valor × 100.
 */
/** Teto de sanidade: quantas vezes UM corte se repete numa peça e quantas unidades de UM componente ela leva. */
export const QTD_MAX_DO_CORTE = 500;
export const QTD_MAX_DO_COMPONENTE = 10000;
/** A quantidade de uma fórmula: número finito ≥ 0, arredondado; senão `null` + o motivo (para a lista de erros). */
function quantidadeDaFormula(formula, escopo, teto) {
  const v = avaliarFormula(formula, escopo);
  if (!Number.isFinite(v)) return { qtd: null, erro: `a fórmula "${formula}" não deu um número (divisão por zero ou medida que falta na peça?)` };
  const q = Math.max(0, Math.round(v));
  if (q > teto) return { qtd: null, erro: `a fórmula "${formula}" deu ${q} — acima do teto de ${teto} (confira a fórmula)` };
  return { qtd: q, erro: null };
}

export function calcularPecaPelaEstrutura(estrutura, peca, { palavras, regras } = {}) {
  const unidade = estrutura && estrutura.unidade === 'm' ? 'm' : 'cm';
  const defs = Array.isArray(estrutura && estrutura.cortes) ? estrutura.cortes : [];
  const escopo = escopoDaPeca(peca, unidade);
  const emCm = escopoEmCm(escopo, unidade);
  const erros = [];
  const calc = calcularCortesTolerante(defs, escopo);
  const cortes = calc.map((r, i) => {
    const def = defs[i] || {};
    const papel = papelDoCorte(def);
    let qtd = Number(def.qtd) > 0 && Number.isFinite(Number(def.qtd)) ? Number(def.qtd) : 1;
    if (qtd > QTD_MAX_DO_CORTE) { erros.push(`quantidade de "${r.nome}": ${qtd} — acima do teto de ${QTD_MAX_DO_CORTE} (confira o cadastro)`); qtd = 0; }
    const qtdPorFormula = !!txt(def.qtdFormula);
    if (qtdPorFormula) {
      try {
        const q = quantidadeDaFormula(txt(def.qtdFormula), emCm, QTD_MAX_DO_CORTE);
        if (q.erro) { erros.push(`quantidade de "${r.nome}": ${q.erro}`); qtd = 0; } else qtd = q.qtd;
      } catch (e) { erros.push(`quantidade de "${r.nome}": ${e.message}`); qtd = 0; }
    }
    if (r.erro) erros.push(`"${r.nome}": ${r.erro}`);
    const valor = r.valor != null ? (unidade === 'm' ? r3(r.valor) : r1(r.valor)) : null;
    return {
      nome: txt(r.nome),
      papel,
      dim: String(def.dim || 'L').toUpperCase() === 'A' ? 'A' : 'L',
      valor,
      unidade: txt(def.unidade) || unidade,
      cm: valor == null ? null : (unidade === 'm' ? r1(r.valor * 100) : valor),
      qtd,
      ...(qtdPorFormula ? { qtd_formula: txt(def.qtdFormula) } : {}),
      barra_m: Number(def.barra) > 0 ? Number(def.barra) : null,
      perfil: txt(def.perfil) || txt(r.nome),
      formula: txt(def.formula),
      regra: regras ? (regras[i] || null) : regraDaFormula(defs, i, unidade),
      ...(r.erro ? { erro: r.erro } : {}),
    };
  });
  const componentes = [];
  for (const c of (Array.isArray(estrutura && estrutura.componentes) ? estrutura.componentes : [])) {
    const nome = txt(c && c.nome);
    if (!nome) continue;
    let qtd;
    try {
      if (txt(c.qtdFormula)) {
        const q = quantidadeDaFormula(txt(c.qtdFormula), emCm, QTD_MAX_DO_COMPONENTE);
        if (q.erro) { erros.push(`componente "${nome}": ${q.erro}`); continue; }
        qtd = q.qtd;
      } else qtd = Number(c.qtd != null ? c.qtd : 1);
    } catch (e) { erros.push(`componente "${nome}": ${e.message}`); continue; }
    if (!Number.isFinite(qtd)) { erros.push(`componente "${nome}": quantidade inválida no cadastro`); continue; }
    if (qtd > QTD_MAX_DO_COMPONENTE) { erros.push(`componente "${nome}": ${qtd} — acima do teto de ${QTD_MAX_DO_COMPONENTE} (confira o cadastro)`); continue; }
    if (!(qtd > 0)) continue;
    componentes.push({
      nome, qtd, un: txt(c.un) || 'un', destino: destinoDoComponente(c, palavras),
      obs: txt(c.obs) || null, sku: txt(c.sku) || null,
    });
  }
  return { cortes, componentes, erros };
}

/** As regras (em palavras) das fórmulas de uma Estrutura — uma vez por estrutura, não por peça. */
export function regrasDaEstrutura(estrutura) {
  const unidade = estrutura && estrutura.unidade === 'm' ? 'm' : 'cm';
  const defs = Array.isArray(estrutura && estrutura.cortes) ? estrutura.cortes : [];
  return defs.map((_, i) => regraDaFormula(defs, i, unidade));
}

// ── CONFERÊNCIA: Estrutura do PCP × plano de corte do Núcleo ───────────────────────────────────
const VAZIAS = new Set(['da', 'de', 'do', 'das', 'dos', 'mm', 'natural', 'cada', 'uma', 'um', 'e', 'p', 'c', 'esq', 'dir']);
const SINONIMOS = { q: 'quadrada', bv: 'bando', sup: 'superior', inf: 'inferior', lat: 'lateral' };
const fichas = (nome) => new Set(semAcento(nome).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ')
  .map((t) => SINONIMOS[t] || t).filter((t) => t && !VAZIAS.has(t)));
/** semelhança de nomes (0…1): fichas em comum ÷ fichas das duas */
export function semelhanca(a, b) {
  const A = fichas(a); const B = fichas(b);
  if (!A.size || !B.size) return 0;
  let comum = 0;
  for (const t of A) if (B.has(t)) comum += 1;
  return comum / new Set([...A, ...B]).size;
}
/** "Perfil lateral (×2)" → { nome, vezes } — o Núcleo escreve a quantidade no nome da linha */
export function nomeEVezesDaLinha(comp) {
  const desc = txt(comp);
  const m = desc.match(/\(\s*[×x]\s*(\d+)\s*\)/);
  return m ? { nome: desc.replace(/\(\s*[×x]\s*\d+\s*\)/, '').trim(), vezes: Math.max(1, Number(m[1]) || 1) } : { nome: desc, vezes: 1 };
}
const papelDaLinhaDoNucleo = (l) => {
  const nome = semAcento(l && l.comp);
  if (/^tecido\s+largura/.test(nome)) return 'tecido_largura';
  if (/^tecido\s+altura/.test(nome)) return 'tecido_altura';
  return 'outro';
};
const dimDoNucleo = (l) => (String((l && l.base) || '').toUpperCase().includes('H') ? 'A' : 'L');

/**
 * Confere, linha a linha, os cortes da Estrutura do PCP com as linhas do plano do Núcleo (cm).
 * Casa primeiro o que tem a MESMA medida na mesma dimensão (o nome desempata); depois, o que sobrou,
 * pelo papel (tecido largura/altura) ou pelo nome parecido — aí a medida DIFERE.
 * @param cortes  saída de `calcularPecaPelaEstrutura().cortes`
 * @param linhas  linhas do plano do Núcleo: [{ comp, medida | null, base, delta, formula? }]
 * @returns {
 *   cortes: os mesmos, cada um com `conf`:
 *     { situacao: 'igual' | 'difere' | 'qtd_difere' | 'texto' | 'so_estrutura', nucleo?: { comp, cm, vezes, formula? }, delta_cm? }
 *   so_nucleo: [{ comp, cm | null, formula? }]   — linhas do Núcleo sem par na Estrutura
 *   resumo: { comparadas, iguais, diferentes, so_estrutura, so_nucleo }
 * }
 */
export function conferirCortes(cortes, linhas, { tolCm = PRODUCAO_CFG_PADRAO.tolerancia_cm } = {}) {
  const P = (cortes || []).map((c, i) => ({ c, i, par: null }));
  const N = (linhas || []).map((l, i) => {
    const { nome, vezes } = nomeEVezesDaLinha(l && l.comp);
    return { l, i, nome, vezes, cm: l && l.medida != null ? r1(l.medida) : null, papel: papelDaLinhaDoNucleo(l), dim: dimDoNucleo(l), usado: false };
  });
  const papelIgual = (p, n) => (p.c.papel === 'tecido_largura' || p.c.papel === 'tecido_altura') && p.c.papel === n.papel;
  const candidatos = [];
  for (const p of P) {
    if (p.c.cm == null) continue;
    for (const n of N) {
      if (n.cm == null || n.dim !== p.c.dim) continue;
      const delta = Math.abs(n.cm - p.c.cm);
      const sem = papelIgual(p, n) ? 1 : semelhanca(p.c.nome, n.nome);
      candidatos.push({ p, n, delta, sem, igual: delta <= tolCm + 1e-9 });
    }
  }
  // 1º medida igual E nome parecido; 2º nome parecido com medida DIFERENTE (é a divergência de verdade);
  // 3º medida igual com nome diferente (o mesmo corte com outro nome: "Rolete da Base Duo" × "Tubo rolete").
  // Nesta ordem um corte que diverge não tem o par "roubado" por outro que só coincide na medida.
  const PARECIDO = 0.34;
  const ordem = (a, b) => (b.sem - a.sem) || (a.delta - b.delta) || (a.p.i - b.p.i) || (a.n.i - b.n.i);
  const casar = (lista, pular) => {
    for (const k of lista.sort(ordem)) {
      if (k.p.par || k.n.usado) continue;
      if (pular && pular(k)) continue;
      k.p.par = { n: k.n, delta: k.n.cm - k.p.c.cm }; k.n.usado = true;
    }
  };
  // 0º o MESMO nome (ou o mesmo papel de tecido), com a medida igual ou NÃO: "Base Duo" do PCP é a "Base Duo" do
  //    Núcleo mesmo quando a medida diverge — senão outro corte de nome só parecido e medida coincidente levava
  //    a linha, e a divergência de verdade sumia em "só no PCP" + "só no Núcleo".
  casar(candidatos.filter((x) => x.sem >= 0.999));
  casar(candidatos.filter((x) => x.igual && x.sem >= PARECIDO));
  // 2º nome parecido com medida DIFERENTE — menos quando os DOIS lados ainda têm, livre, um par de medida IGUAL: aí são
  //    dois cortes iguais com outro nome, não uma divergência (07/12/2026, "Soft Sheer Mini — Bandô Vision": o "Rolete
  //    da Base Duo" L − 3,2 do PCP levava a "Base Duo" L − 2,8 do Núcleo — nomes parecidos — e sobravam o "Tubo rolete"
  //    L − 3,2 do Núcleo e a "Base Sheer (Duo)" L − 2,8 do PCP: alarme falso de duas regras no papel da bancada)
  const igualLivreNosDoisLados = (k) => candidatos.some((y) => y.igual && y.p === k.p && y.n !== k.n && !y.n.usado)
    && candidatos.some((y) => y.igual && y.n === k.n && y.p !== k.p && !y.p.par);
  casar(candidatos.filter((x) => !x.igual && x.sem >= PARECIDO), igualLivreNosDoisLados);
  casar(candidatos.filter((x) => x.igual && x.sem < PARECIDO));
  // o que sobrou de nome parecido com medida diferente (o par de medida igual não se confirmou): é divergência
  casar(candidatos.filter((x) => !x.igual && x.sem >= PARECIDO));
  // linha do Núcleo só em TEXTO (fórmula): casa pelo papel ou pelo nome com o corte que ficou sem par
  for (const p of P) {
    if (p.par) continue;
    const t = N.filter((n) => !n.usado && n.cm == null).map((n) => ({ n, sem: papelIgual(p, n) ? 1 : semelhanca(p.c.nome, n.nome) }))
      .filter((x) => x.sem >= PARECIDO).sort((a, b) => b.sem - a.sem)[0];
    if (t) { p.par = { n: t.n, delta: null }; t.n.usado = true; }
  }
  const resumo = { comparadas: 0, iguais: 0, diferentes: 0, so_estrutura: 0, so_nucleo: 0 };
  const saida = P.map(({ c, par }) => {
    let conf;
    if (!par) { conf = { situacao: 'so_estrutura' }; resumo.so_estrutura += 1; }
    else {
      const nucleo = { comp: txt(par.n.l.comp), cm: par.n.cm, vezes: par.n.vezes, ...(par.n.cm == null ? { formula: txt(par.n.l.formula) } : {}) };
      if (par.n.cm == null) conf = { situacao: 'texto', nucleo };
      else {
        resumo.comparadas += 1;
        const difere = Math.abs(par.delta) > tolCm + 1e-9;
        // a quantidade só se compara quando os dois lados a DIZEM: o Núcleo escreve "(×2)" no nome da linha;
        // linha sem isso com quantidade por fórmula no PCP (varetas pela altura) não é divergência
        const nucleoDiz = par.n.vezes > 1;
        const qtdDifere = c.papel === 'barra' && Number(c.qtd) !== Number(par.n.vezes) && (nucleoDiz || !c.qtd_formula);
        if (difere) { conf = { situacao: 'difere', nucleo, delta_cm: r1(par.delta) }; resumo.diferentes += 1; }
        else if (qtdDifere) { conf = { situacao: 'qtd_difere', nucleo }; resumo.diferentes += 1; }
        else { conf = { situacao: 'igual', nucleo }; resumo.iguais += 1; }
      }
    }
    return { ...c, conf };
  });
  const soNucleo = N.filter((n) => !n.usado).map((n) => ({ comp: txt(n.l.comp), cm: n.cm, ...(n.cm == null ? { formula: txt(n.l.formula) } : {}) }));
  resumo.so_nucleo = soNucleo.length;
  return { cortes: saida, so_nucleo: soNucleo, resumo };
}

/** A regra em palavras: { base:'L', vezes:1, delta:-0.6 } → "largura − 0,6 cm" (para os documentos). */
export function textoDaRegra(regra, unidade = 'cm') {
  if (!regra) return null;
  const base = regra.base === 'A' ? 'altura' : 'largura';
  const n = (v) => Math.abs(Number(v)).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const corpo = `${regra.vezes === 2 ? '2 × ' : ''}${base}`;
  if (Math.abs(Number(regra.delta)) < 1e-9) return corpo;
  return `${corpo} ${Number(regra.delta) < 0 ? '−' : '+'} ${n(regra.delta)} ${unidade}`;
}

// ── O CADASTRO EM MASSA: materiais e perfis de TODAS as Estruturas, por nome ───────────────────
/**
 * Os componentes e os cortes de barra de todas as Estruturas ativas, juntos pelo nome — para o PCP rever
 * de uma vez o que é de PRODUÇÃO e o que é de INSTALAÇÃO, e que cortes saem do MESMO perfil (material).
 * @returns {
 *   componentes: [{ nome, destino, do_cadastro, misto, un, sku, estruturas, onde[] }],
 *   perfis: [{ corte, perfil, barra_m, barras[], estruturas, onde[] }]
 * }
 * `do_cadastro`: o destino está gravado no componente (false = vale o padrão pelas palavras);
 * `misto`: o mesmo nome está com destinos diferentes em Estruturas diferentes.
 */
export function materiaisDasEstruturas(estruturas, palavras = PRODUCAO_CFG_PADRAO.instalacao_palavras) {
  const comp = new Map(); const perf = new Map();
  for (const e of (estruturas || []).filter((x) => x && x.ativo !== false)) {
    for (const c of (Array.isArray(e.componentes) ? e.componentes : [])) {
      const nome = txt(c && c.nome); if (!nome) continue;
      const k = chaveMaterial(nome);
      if (!comp.has(k)) comp.set(k, { nome, destinos: new Set(), gravados: 0, total: 0, un: new Set(), sku: new Set(), onde: [] });
      const g = comp.get(k);
      g.destinos.add(destinoDoComponente(c, palavras)); g.total += 1; if (DESTINOS.includes(c.destino)) g.gravados += 1;
      if (txt(c.un)) g.un.add(txt(c.un)); if (txt(c.sku)) g.sku.add(txt(c.sku));
      g.onde.push(e.nome);
    }
    for (const c of (Array.isArray(e.cortes) ? e.cortes : [])) {
      if (papelDoCorte(c) !== 'barra') continue;
      const nome = txt(c.nome); if (!nome) continue;
      const k = chaveMaterial(nome);
      if (!perf.has(k)) perf.set(k, { corte: nome, perfis: new Set(), barras: new Set(), onde: [] });
      const g = perf.get(k);
      g.perfis.add(txt(c.perfil) || nome); g.barras.add(Number(c.barra)); g.onde.push(e.nome);
    }
  }
  return {
    componentes: [...comp.values()].map((g) => ({
      nome: g.nome,
      destino: g.destinos.size === 1 ? [...g.destinos][0] : 'producao',
      do_cadastro: g.gravados === g.total,
      misto: g.destinos.size > 1,
      // um valor só quando TODAS as Estruturas dizem o mesmo; diferentes → vazio + a lista em `*_varios`
      // (a tela mostrava "un / pc" no campo e o Salvar gravava esse texto em todas as Estruturas)
      un: g.un.size === 1 ? [...g.un][0] : (g.un.size ? '' : 'un'),
      un_varios: g.un.size > 1 ? [...g.un] : null,
      sku: g.sku.size === 1 ? [...g.sku][0] : null,
      sku_varios: g.sku.size > 1 ? [...g.sku] : null,
      estruturas: g.onde.length, onde: g.onde,
    })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    perfis: [...perf.values()].map((g) => ({
      corte: g.corte,
      perfil: g.perfis.size === 1 ? [...g.perfis][0] : '',
      perfil_varios: g.perfis.size > 1 ? [...g.perfis] : null,
      misto: g.perfis.size > 1,
      barra_m: [...g.barras][0], barras: [...g.barras].sort((a, b) => a - b),
      estruturas: g.onde.length, onde: g.onde,
    })).sort((a, b) => (a.perfil || a.corte).localeCompare(b.perfil || b.corte, 'pt-BR') || a.corte.localeCompare(b.corte, 'pt-BR')),
  };
}

/**
 * Valida uma mudança em massa (lança Error com a mensagem para a tela) e a devolve normalizada.
 *   { tipo: 'componente', nome, destino?, novo_nome?, un?, sku? }  — vale em todas as Estruturas que têm o componente
 *   { tipo: 'perfil', nome, perfil?, novo_nome? }                 — `nome` do corte; `perfil` vazio = volta a ser o
 *     próprio nome; `novo_nome` (08/12/2026) RENOMEIA o corte em todas as Estruturas (a fórmula que cita o corte segue
 *     valendo: a key antiga fica gravada nele)
 */
export function validarMudancaEmMassa(m) {
  const d = m || {};
  const nome = txt(d.nome);
  if (!nome) throw new Error('Informe o nome');
  const novoNome = () => { const n = txt(d.novo_nome); if (!n || n.length > 120) throw new Error('Nome novo inválido (1 a 120 caracteres)'); return n; };
  if (d.tipo === 'componente') {
    const out = { tipo: 'componente', nome };
    if (d.destino !== undefined) { if (!DESTINOS.includes(d.destino)) throw new Error('Destino inválido — use "producao" ou "instalacao"'); out.destino = d.destino; }
    if (d.novo_nome !== undefined) out.novo_nome = novoNome();
    if (d.un !== undefined) { const u = txt(d.un); if (u.length > 12) throw new Error('Unidade inválida (até 12 caracteres)'); out.un = u; }
    if (d.sku !== undefined) { const s = txt(d.sku); if (s.length > 64) throw new Error('Código inválido (até 64 caracteres)'); out.sku = s; }
    if (Object.keys(out).length === 2) throw new Error('Nada para mudar: envie destino, novo_nome, un ou sku');
    return out;
  }
  if (d.tipo === 'perfil') {
    const out = { tipo: 'perfil', nome };
    if (d.perfil !== undefined && d.perfil !== null) {
      const perfil = txt(d.perfil);
      if (perfil.length > 120) throw new Error('Nome do perfil inválido (até 120 caracteres)');
      out.perfil = perfil;
    }
    if (d.novo_nome !== undefined) out.novo_nome = novoNome();
    // o corpo antigo { tipo, nome, perfil } (tela anterior) segue valendo; sem perfil e sem nome novo = volta ao nome
    if (out.perfil === undefined && out.novo_nome === undefined) out.perfil = '';
    return out;
  }
  throw new Error('Tipo inválido — use "componente" ou "perfil"');
}

/**
 * Aplica a mudança (já validada) numa Estrutura. Devolve `{ cortes }` ou `{ componentes }` com a lista
 * nova quando algo mudou, `{ conflito }` quando o NOME NOVO já é de outro corte/componente desta Estrutura
 * (dois com o mesmo nome confundem as fórmulas e a separação — junte à mão nesta Estrutura), ou null.
 * Chaves que a mudança não cita ficam como estão.
 */
export function aplicarMudancaEmMassa(estrutura, m) {
  const k = chaveMaterial(m.nome);
  const kNovo = m.novo_nome !== undefined ? chaveMaterial(m.novo_nome) : k;
  if (m.tipo === 'componente') {
    const lista = Array.isArray(estrutura.componentes) ? estrutura.componentes : [];
    if (!lista.some((c) => chaveMaterial(c && c.nome) === k)) return null;
    if (kNovo !== k && lista.some((c) => chaveMaterial(c && c.nome) === kNovo)) {
      return { conflito: `já tem um componente «${txt(lista.find((c) => chaveMaterial(c && c.nome) === kNovo).nome)}» — junte os dois à mão nesta Estrutura` };
    }
    let mudou = false;
    const componentes = lista.map((c) => {
      if (chaveMaterial(c && c.nome) !== k) return c;
      const n = { ...c };
      if (m.destino !== undefined) n.destino = m.destino;
      if (m.novo_nome !== undefined) n.nome = m.novo_nome;
      if (m.un !== undefined) { if (m.un) n.un = m.un; else delete n.un; }
      if (m.sku !== undefined) { if (m.sku) n.sku = m.sku; else delete n.sku; }
      if (JSON.stringify(n) !== JSON.stringify(c)) mudou = true;
      return n;
    });
    return mudou ? { componentes } : null;
  }
  const lista = Array.isArray(estrutura.cortes) ? estrutura.cortes : [];
  const alvo = (c) => papelDoCorte(c) === 'barra' && chaveMaterial(c && c.nome) === k;
  if (!lista.some(alvo)) return null;
  if (kNovo !== k) {
    const outro = lista.find((c) => !alvo(c) && chaveMaterial(c && c.nome) === kNovo);
    if (outro) return { conflito: `já tem um corte «${txt(outro.nome)}» — junte os dois à mão nesta Estrutura` };
  }
  let mudou = false;
  const cortes = lista.map((c) => {
    if (!alvo(c)) return c;
    const n = { ...c };
    if (m.novo_nome !== undefined) {
      // a fórmula de outro corte cita este pela KEY (sem key gravada, a key é o nome): renomear guarda a key antiga
      if (!txt(c.key)) n.key = keyDe(c);
      n.nome = m.novo_nome;
    }
    const kFinal = chaveMaterial(n.nome);
    if (m.perfil !== undefined) { if (m.perfil && chaveMaterial(m.perfil) !== kFinal) n.perfil = m.perfil; else delete n.perfil; }
    else if (n.perfil !== undefined && chaveMaterial(n.perfil) === kFinal) delete n.perfil;
    if (JSON.stringify(n) !== JSON.stringify(c)) mudou = true;
    return n;
  });
  return mudou ? { cortes } : null;
}

// ── NOMES PARECIDOS (08/12/2026) ───────────────────────────────────────────────────────────────
// Pedido do cliente: corrigir os cadastros de nome semelhante — a mesma peça escrita de jeitos diferentes em
// Estruturas diferentes ("Base Duo" × "Base Sheer (Duo)", "Rolete da Base Duo" × "Tubo Rolete Duo") sai em DUAS
// linhas na Separação e em duas filas de barras no Corte dos perfis. A regra só SUGERE (o PCP confirma): a mesma
// peça principal, as outras peças de um contidas nas do outro, número/medida, tamanho, tipo e cor que não se
// contradizem e ao menos duas palavras em comum. "Base Duo" × "Base Quadrada Baixa" NÃO é parecido.
const PECAS_DO_NOME = new Set(['base', 'rolete', 'tubo', 'tampa', 'tampo', 'trilho', 'bando', 'guia', 'perfil', 'box', 'comando', 'suporte',
  'ponta', 'garra', 'pingente', 'vareta', 'eixo', 'cabecote', 'corda', 'cordao', 'fita', 'cadarco', 'motor', 'emissor', 'adaptador',
  'corrente', 'roda', 'coroa', 'kit', 'stop', 'furacao', 'lamina', 'carrinho', 'transportador', 'braco', 'conector', 'engrenagem', 'mola',
  'puxador', 'cantoneira', 'velcro', 'macarrao', 'escova', 'bastao', 'ponteira', 'terminal', 'presilha', 'parafuso', 'bucha', 'rebite',
  'fonte', 'caixa', 'haste', 'tela', 'tecido', 'via', 'mecanismo', 'acionador', 'polia', 'manivela', 'limitador', 'trava', 'clip', 'clipe']);
const PECAS_GENERICAS = new Set(['tubo', 'perfil']);
const TAMANHOS_DO_NOME = new Set(['baixa', 'baixo', 'media', 'medio', 'alta', 'alto', 'mini', 'grande', 'pequena', 'pequeno', 'larga', 'largo',
  'estreita', 'estreito', 'curta', 'curto', 'longa', 'longo', 'slim', 'maxi', 'max']);
const TIPOS_DO_NOME = new Set(['duo', 'quadrada', 'quadrado', 'redonda', 'redondo', 'chata', 'chato', 'vision', 'oval']);
const CORES_DO_NOME = new Set(['branca', 'branco', 'preta', 'preto', 'natural', 'bronze', 'cinza', 'champagne', 'bege', 'marfim', 'prata',
  'dourada', 'dourado', 'anodizado', 'anodizada', 'grafite', 'fosco', 'fosca']);
const PARADAS_DO_NOME = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'p', 'c', 's', 'd', 'para', 'pra', 'com', 'sem', 'o', 'a', 'os', 'as',
  'em', 'no', 'na', 'nos', 'nas', 'cada', 'uma', 'um', 'ou', 'mm', 'cm', 'm', 'esq', 'dir', 'esquerda', 'direita']);
const SINONIMOS_DO_NOME = { q: 'quadrada', bv: 'bando', sup: 'superior', inf: 'inferior', lat: 'lateral', med: 'medio', tubos: 'tubo' };

/** as palavras de um nome, separadas pelo que pesam na comparação (só para `nomesParecidos`) */
export function fichasDoNome(nome) {
  const tokens = [];
  for (let t of semAcento(nome).replace(/[^a-z0-9]+/g, ' ').trim().split(' ')) {
    if (!t) continue;
    const comUnidade = t.match(/^(\d+)(mm|cm|m)$/);
    if (comUnidade) t = comUnidade[1];
    t = SINONIMOS_DO_NOME[t] || t;
    if (PARADAS_DO_NOME.has(t)) continue;
    if (t.length > 3 && t.endsWith('s') && PECAS_DO_NOME.has(t.slice(0, -1))) t = t.slice(0, -1);
    tokens.push(t);
  }
  const pecas = tokens.filter((t) => PECAS_DO_NOME.has(t));
  const especificas = pecas.filter((t) => !PECAS_GENERICAS.has(t));
  return {
    todas: new Set(tokens),
    // a peça principal: a primeira — menos "tubo"/"perfil" seguido de outra ("Tubo Rolete Duo" é um rolete)
    cabeca: pecas.length ? (PECAS_GENERICAS.has(pecas[0]) && especificas.length ? especificas[0] : pecas[0]) : null,
    pecas: new Set(especificas),
    numeros: new Set(tokens.filter((t) => /\d/.test(t))),
    tamanhos: new Set(tokens.filter((t) => TAMANHOS_DO_NOME.has(t))),
    tipos: new Set(tokens.filter((t) => TIPOS_DO_NOME.has(t))),
    cores: new Set(tokens.filter((t) => CORES_DO_NOME.has(t))),
  };
}

/** os dois nomes parecem ser a MESMA peça escrita de jeitos diferentes? (sugestão — quem decide é o PCP) */
export function nomesParecidos(a, b) {
  const A = typeof a === 'string' ? fichasDoNome(a) : a; const B = typeof b === 'string' ? fichasDoNome(b) : b;
  if (!A.todas.size || !B.todas.size) return false;
  const contem = (x, y) => [...x].every((t) => y.has(t));
  const iguais = (x, y) => x.size === y.size && contem(x, y);
  if (iguais(A.todas, B.todas)) return true;
  if (!A.cabeca || A.cabeca !== B.cabeca) return false;
  if (!contem(A.pecas, B.pecas) && !contem(B.pecas, A.pecas)) return false;
  if (A.numeros.size && B.numeros.size && !iguais(A.numeros, B.numeros)) return false;
  if (A.tamanhos.size && B.tamanhos.size && !iguais(A.tamanhos, B.tamanhos)) return false;
  if (A.cores.size && B.cores.size && !iguais(A.cores, B.cores)) return false;
  // o TIPO da peça (duo, quadrada, vision…): os dois dizem e batem, ou nenhum diz — "Tampa da base" não é
  // "Tampa Base Duo" nem "Tampa da Base Quadrada Baixa" (não se sabe de qual base é)
  if (A.tipos.size !== 0 && B.tipos.size !== 0 ? ![...A.tipos].some((t) => B.tipos.has(t)) : A.tipos.size !== B.tipos.size) return false;
  const comuns = [...A.todas].filter((t) => B.todas.has(t));
  if (comuns.filter((t) => !TAMANHOS_DO_NOME.has(t) && !CORES_DO_NOME.has(t)).length < 2) return false;
  return comuns.length / Math.min(A.todas.size, B.todas.size) >= 2 / 3 - 1e-9;
}

/** a chave de um par de nomes que o PCP disse que NÃO são a mesma peça (`pcp_config.materiais_distintos`) */
export const chaveDoParDistinto = (tipo, a, b) => `${tipo}|${[chaveMaterial(a), chaveMaterial(b)].sort().join('|')}`;

/**
 * As SUGESTÕES de nomes parecidos de uma lista: grupos (2+ nomes ligados por pares parecidos) com os pares — a
 * tela marca, para juntar, só os nomes parecidos com o nome escolhido (um grupo pode ligar "Tampa Base Duo" e
 * "Tampa do Rolete Duo" por "Tampa Duo", sem que os dois sejam a mesma peça).
 * @param itens [{ nome, ... }]  @param tipo 'perfil' | 'componente'  @param distintos Set de `chaveDoParDistinto`
 * @returns [{ nomes: [nome], pares: [[i, j]] }]  (índices em `nomes`)
 */
export function gruposDeNomesParecidos(itens, tipo, distintos = new Set()) {
  const lista = (itens || []).filter((x) => x && txt(x.nome));
  const fichas = lista.map((x) => fichasDoNome(x.nome));
  const pai = lista.map((_, i) => i);
  const raiz = (i) => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  const pares = [];
  for (let i = 0; i < lista.length; i += 1) {
    for (let j = i + 1; j < lista.length; j += 1) {
      if (chaveMaterial(lista[i].nome) === chaveMaterial(lista[j].nome)) continue;
      if (distintos.has(chaveDoParDistinto(tipo, lista[i].nome, lista[j].nome))) continue;
      if (!nomesParecidos(fichas[i], fichas[j])) continue;
      pares.push([i, j]);
      pai[raiz(i)] = raiz(j);
    }
  }
  const grupos = new Map();
  for (const [i, j] of pares) {
    const r = raiz(i);
    if (!grupos.has(r)) grupos.set(r, { membros: new Set(), pares: [] });
    const g = grupos.get(r); g.membros.add(i); g.membros.add(j); g.pares.push([i, j]);
  }
  return [...grupos.values()].map((g) => {
    const ordem = [...g.membros].sort((a, b) => (Number(lista[b].estruturas) || 0) - (Number(lista[a].estruturas) || 0) || txt(lista[a].nome).localeCompare(txt(lista[b].nome), 'pt-BR'));
    const pos = new Map(ordem.map((idx, p) => [idx, p]));
    return { nomes: ordem.map((idx) => lista[idx]), pares: g.pares.map(([i, j]) => [pos.get(i), pos.get(j)]) };
  }).sort((a, b) => txt(a.nomes[0].nome).localeCompare(txt(b.nomes[0].nome), 'pt-BR'));
}

/** comparação de JSON sem depender da ordem das chaves (o jsonb devolve as chaves em outra ordem) */
export function mesmoJson(a, b) {
  const canon = (x) => (Array.isArray(x) ? x.map(canon) : (x && typeof x === 'object'
    ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x));
  return JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
}

/** a mudança em palavras (histórico e prévia) */
export function textoDaMudanca(m) {
  const partes = [];
  if (m.novo_nome !== undefined) partes.push(`renomear «${m.nome}» para «${m.novo_nome}»`);
  if (m.tipo === 'perfil' && m.perfil !== undefined) partes.push(m.perfil ? `material da barra de «${m.novo_nome || m.nome}» = «${m.perfil}»` : `material da barra de «${m.novo_nome || m.nome}» = o próprio nome`);
  if (m.tipo === 'componente') {
    if (m.destino !== undefined) partes.push(`«${m.novo_nome || m.nome}» → ${m.destino === 'instalacao' ? 'instalação' : 'produção'}`);
    if (m.un !== undefined) partes.push(`unidade de «${m.novo_nome || m.nome}» = ${m.un || '(vazia)'}`);
    if (m.sku !== undefined) partes.push(`código de «${m.novo_nome || m.nome}» = ${m.sku || '(vazio)'}`);
  }
  return `${m.tipo === 'perfil' ? 'Corte' : 'Componente'}: ${partes.join(' · ')}`;
}

/**
 * A PRÉVIA de uma mudança em massa: as Estruturas que mudam (antes → depois), as que não podem mudar (conflito) e os
 * avisos. O aviso que importa: a barra de um corte passa a ser a de OUTRO corte cujo nome não é parecido — foi assim
 * que "Base Duo" (sheer) saiu das barras de "Base Quadrada Baixa" (lisa) no Corte dos perfis em 08/12/2026.
 * @param estruturas todas as Estruturas (as inativas não mudam)  @param m a mudança validada
 * @returns { mudancas: [{ id, nome, campo, antes, depois }], conflitos: [{ id, nome, motivo }], avisos: [texto], info: [texto] }
 */
export function previaDaMudancaEmMassa(estruturas, m) {
  const ativas = (estruturas || []).filter((e) => e && e.ativo !== false);
  const mudancas = []; const conflitos = [];
  for (const e of ativas) {
    const r = aplicarMudancaEmMassa(e, m);
    if (!r) continue;
    if (r.conflito) { conflitos.push({ id: Number(e.id), nome: e.nome, motivo: r.conflito }); continue; }
    const campo = r.cortes ? 'cortes' : 'componentes';
    mudancas.push({ id: Number(e.id), nome: e.nome, campo, antes: e[campo], depois: r[campo] });
  }
  const avisos = []; const info = [];
  const k = chaveMaterial(m.nome);
  const lista = (xs) => `${xs.slice(0, 4).join(', ')}${xs.length > 4 ? ` e mais ${xs.length - 4}` : ''}`;
  // o "alvo": o material (perfil) ou o nome em que este nome vai se juntar
  const alvo = m.tipo === 'perfil'
    ? (m.perfil ? m.perfil : (m.novo_nome !== undefined ? m.novo_nome : null))
    : (m.novo_nome !== undefined ? m.novo_nome : null);
  if (alvo && chaveMaterial(alvo) !== k) {
    const kAlvo = chaveMaterial(alvo);
    const outros = new Map(); // nome do corte/componente que já é o alvo → Estruturas
    for (const e of ativas) {
      const itens = m.tipo === 'perfil' ? (Array.isArray(e.cortes) ? e.cortes : []).filter((c) => papelDoCorte(c) === 'barra') : (Array.isArray(e.componentes) ? e.componentes : []);
      for (const c of itens) {
        if (chaveMaterial(c && c.nome) === k) continue;
        const material = m.tipo === 'perfil' ? (txt(c.perfil) || txt(c.nome)) : txt(c.nome);
        if (chaveMaterial(material) !== kAlvo) continue;
        if (!outros.has(txt(c.nome))) outros.set(txt(c.nome), new Set());
        outros.get(txt(c.nome)).add(e.nome);
      }
    }
    if (outros.size) {
      const nomes = [...outros.keys()];
      const estrs = [...new Set(nomes.flatMap((n) => [...outros.get(n)]))];
      const parecido = nomesParecidos(m.nome, alvo) || nomes.some((n) => nomesParecidos(m.nome, n));
      const oQue = m.tipo === 'perfil'
        ? `«${m.nome}» passa a sair das MESMAS barras de «${alvo}» — ${nomes.length > 1 || chaveMaterial(nomes[0]) !== kAlvo ? `os cortes ${nomes.map((n) => `«${n}»`).join(', ')}` : `o corte «${nomes[0]}»`} de ${estrs.length} Estrutura(s): ${lista(estrs)}`
        : `«${m.nome}» passa a ser o mesmo componente que «${alvo}» de ${estrs.length} Estrutura(s): ${lista(estrs)} (uma linha só na Separação)`;
      if (parecido) info.push(`${oQue}.`);
      else avisos.push(`ATENÇÃO: ${oQue}. Os nomes NÃO são parecidos — confira se é mesmo a mesma peça antes de confirmar.`);
    } else if (m.tipo === 'perfil' && m.perfil) info.push(`«${alvo}» é um material novo: nenhum outro corte sai dessa barra.`);
  }
  if (!mudancas.length && !conflitos.length) info.push('Nada muda: nenhuma Estrutura ativa tem esse nome (ou já está assim).');
  return { mudancas, conflitos, avisos, info };
}

/**
 * DESFAZER uma mudança em massa do histórico: devolve o "antes" de cada Estrutura — só se ela ainda está como a
 * mudança deixou (o "depois"); a que foi editada depois fica em `conflitos` (desfazer apagaria essa edição) e, sem
 * `forcar`, nada é desfeito.
 * @param registro { estruturas: [{ id, nome, campo, antes, depois }] }  @param atuais Map(id → { cortes, componentes })
 * @returns { restaurar: [{ id, nome, campo, valor }], conflitos: [{ id, nome, motivo }] }
 */
export function planoDoDesfazer(registro, atuais, { forcar = false } = {}) {
  const restaurar = []; const conflitos = [];
  for (const e of (registro && registro.estruturas) || []) {
    const atual = atuais.get(Number(e.id));
    if (!atual) { conflitos.push({ id: Number(e.id), nome: e.nome, motivo: 'a Estrutura foi excluída ou desativada' }); continue; }
    if (!mesmoJson(atual[e.campo], e.depois)) {
      conflitos.push({ id: Number(e.id), nome: e.nome, motivo: 'foi editada depois desta mudança' });
      if (!forcar) continue;
    }
    restaurar.push({ id: Number(e.id), nome: e.nome, campo: e.campo, valor: e.antes });
  }
  return { restaurar, conflitos };
}

/**
 * O de-para do custo real (`pcp_config.custo_materiais`, "perfil|nome" → código do Núcleo) acompanha a mudança: o
 * código escolhido para o nome (ou material) antigo passa a valer também para o novo, se o novo ainda não tem.
 * Nunca apaga nada (desfazer a mudança não precisa mexer aqui). @returns { mapa, novas: [chave] }
 */
export function deParaDepoisDaMudanca(mapa, mudancas, tipo, chaveDoMapa) {
  const out = { ...(mapa || {}) }; const novas = [];
  const material = (c) => (tipo === 'perfil' ? (txt(c.perfil) || txt(c.nome)) : txt(c.nome));
  for (const x of mudancas || []) {
    const antes = Array.isArray(x.antes) ? x.antes : []; const depois = Array.isArray(x.depois) ? x.depois : [];
    for (let i = 0; i < Math.min(antes.length, depois.length); i += 1) {
      const de = chaveDoMapa(tipo, material(antes[i])); const para = chaveDoMapa(tipo, material(depois[i]));
      if (de === para || !out[de] || out[para]) continue;
      out[para] = out[de]; novas.push(para);
    }
  }
  return { mapa: out, novas };
}
