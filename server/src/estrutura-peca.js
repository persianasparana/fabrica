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
  // 09/12/2026 — os cortes da MESMA PEÇA na MESMA SEQUÊNCIA em todos os perfis: o perfil-guia fica com o melhor encaixe
  // e os demais seguem a ordem das peças dele, rodada por rodada (a peça da 1ª barra do bandô sai nas primeiras barras
  // do tubo, da base e do rolete). Custa algumas barras a mais. false = cada perfil no seu melhor encaixe (até 09/12/2026)
  perfis_mesma_sequencia: true,
  // o perfil que dá a sequência (o nome do material da barra, ex. "Bandô Vision"); vazio = automático: o que custa menos
  // barras a mais no pedido (cada perfil é simulado como guia). Pedido que não tem o perfil escolhido usa o automático.
  // O boot grava UMA vez «Bandô Vision» onde os parâmetros ainda não têm a chave (db.js, migracao_perfil_guia_bando)
  perfil_guia: '',
  // 10/12/2026 — SOBRA MÍNIMA no corte dos perfis ("tivemos muita perda"): sem barra a mais, o plano arruma os cortes para
  // que cada sobra seja quase zero ou de pelo menos a sobra mínima (`consumo.sobra_minima.perfil_cm`), que volta ao
  // estoque — também nos perfis que seguem a sequência. false = o encaixe de sempre (`producao.js semRetalhoNasBarras`)
  perfis_evita_retalho: true,
  // 11/12/2026 — A ORDEM PARA A SERRA ("quanto mais medidas iguais na sequência mais rápido serão os cortes, por mais que haja
  // um pouco mais de perda"): em cada rodada as peças saem em ordem de medida e todos os perfis cortam nessa ordem — medidas
  // iguais seguidas. Vale quando as barras a mais ficam até `perfis_serra_limite_pct` % do plano de menor consumo; senão as
  // mesmas barras reordenadas para a serra. false = o de sempre (`producao.js blocosPelaMedida`, `paraSerra`)
  perfis_serra: true,
  perfis_serra_limite_pct: 10,
  // 12/12/2026 — OS PERFIS CASADOS COM O TECIDO (relato do cliente com o PED-2026/0025: o tecido de dois rolos e as primeiras
  // barras de cada perfil cortados não formavam peças — a montagem esperava): as barras de perfil saem na ORDEM DO CORTE DO
  // TECIDO, rolo a rolo, e as peças com o tecido JÁ CORTADO primeiro; dentro do rolo, o melhor encaixe do perfil de cima, e a
  // sobra da barra completada com peças dos próximos `perfis_casados_janela` rolos (que saem antes do tecido delas). Com ele
  // ligado a ordem para a serra não se aplica. false = as rodadas por parte de antes (`producao.js sequenciaCasada`)
  perfis_casados_com_tecido: true,
  perfis_casados_janela: 3,
  // 14/12/2026 — A ORDEM DAS PEÇAS nos perfis casados: 'rolo' (o de sempre — dentro do rolo o melhor encaixe do perfil de cima e a
  // sobra completada com os próximos rolos) ou 'tecido' (a ordem EXATA do Corte do tecido — rolo, faixa, peça — em todos os perfis:
  // pedido do cliente de 14/12, "sair na sequência de corte dos rolos"; `producao.js sequenciaDoTecido`)
  perfis_casados_ordem: 'rolo',
  // 12/12/2026 — OS LIMITES POR PERFIL (decisão do cliente: "um limite de sobra por perfil (...) a sobra mínima de cada um além da
  // porcentagem de perda tolerável"): chave = o material da barra (`chaveMaterial`) → { nome, sobra_minima_cm, perda_max_pct }.
  // `sobra_minima_cm` vazio (null) = a sobra mínima geral (`consumo.sobra_minima.perfil_cm`); `perda_max_pct` vazio = sem teto. A
  // perda tolerável é o TETO da perda do perfil — retalho, serra e ponta (o que NÃO volta ao estoque) sobre o comprimento das barras
  // dele: a arrumação especial (casar com o tecido, a ordem para a serra, a mesma sequência pelo perfil-guia) só vale para o perfil
  // enquanto ele fica dentro do teto; acima, aquele perfil volta ao encaixe de MENOR PERDA (`producao.js`). Vazio = o plano de sempre.
  perfis_limites: {},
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
/** 14/12/2026 — a ordem das peças nos perfis casados com o tecido: por rolo (o de sempre) ou a ordem exata do Corte do tecido */
export const ORDENS_DOS_CASADOS = ['rolo', 'tecido'];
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
    perfis_mesma_sequencia: o.perfis_mesma_sequencia === undefined ? p.perfis_mesma_sequencia : o.perfis_mesma_sequencia === true,
    perfil_guia: typeof o.perfil_guia === 'string' ? o.perfil_guia.trim().slice(0, 300) : p.perfil_guia,
    perfis_evita_retalho: o.perfis_evita_retalho === undefined ? p.perfis_evita_retalho : o.perfis_evita_retalho === true,
    perfis_serra: o.perfis_serra === undefined ? p.perfis_serra : o.perfis_serra === true,
    perfis_serra_limite_pct: num(o.perfis_serra_limite_pct, p.perfis_serra_limite_pct, { min: 0, max: 100 }),
    perfis_casados_com_tecido: o.perfis_casados_com_tecido === undefined ? p.perfis_casados_com_tecido : o.perfis_casados_com_tecido === true,
    perfis_casados_janela: Math.round(num(o.perfis_casados_janela, p.perfis_casados_janela, { min: 0, max: 10 })),
    perfis_casados_ordem: ORDENS_DOS_CASADOS.includes(o.perfis_casados_ordem) ? o.perfis_casados_ordem : p.perfis_casados_ordem,
    perfis_limites: limitesDosPerfis(o.perfis_limites),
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

// ── OS LIMITES POR PERFIL (12/12/2026) ─────────────────────────────────────────────────────────
/** quantos perfis podem ter limite próprio, e as faixas dos dois campos (as mesmas da sobra mínima geral e de um %) */
export const PERFIS_LIMITES_MAX = 200;
export const FAIXA_SOBRA_DO_PERFIL_CM = [0, 600];
export const FAIXA_PERDA_DO_PERFIL_PCT = [0, 100];
const vazioOuNumero = (v, [min, max]) => {
  if (v == null || (typeof v === 'string' && v.trim() === '')) return { vazio: true };
  const n = typeof v === 'number' ? v : (typeof v === 'string' ? Number(v.trim().replace(',', '.')) : NaN);
  return Number.isFinite(n) && n >= min && n <= max ? { valor: n } : { invalido: true };
};
/** (revisão de 14/12) o TETO da perda aceita até 2 casas decimais e é IMPRESSO com as casas que tem — "2,55%" sai 2,55 (antes o
 * papel arredondava: "a perda seria de 2,6% — acima do teto de 2,6%"). A perda é impressa com 1 casa e é ela, como o papel a
 * imprime, que se compara com o teto (perda 2,6% × teto 2,55% = acima; 2,5% = dentro). Mais casas que isso não dizem nada no papel:
 * o PUT recusa (422) e um valor gravado à mão no banco vale arredondado a 2 casas */
export const CASAS_DO_TETO = 2;
const temMaisCasas = (n, casas) => Math.abs(Math.round(n * 10 ** casas) - n * 10 ** casas) > 1e-6;
/** a chave de um perfil nos limites: o material da barra sem acento/caixa (a mesma `chaveMaterial` do plano) */
const chaveDoLimite = (k, v) => chaveMaterial(k) || chaveMaterial(v && v.nome);

/**
 * Os LIMITES POR PERFIL gravados, saneados: `{ chave: { nome, sobra_minima_cm, perda_max_pct } }` — `null` = vazio (a sobra
 * mínima geral / sem teto). Entrada sem nenhum dos dois, ou com valor fora da faixa, sai (o PUT já recusou o que estava fora).
 */
export function limitesDosPerfis(bruto) {
  const out = {};
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return out;
  for (const [k, v] of Object.entries(bruto)) {
    if (Object.keys(out).length >= PERFIS_LIMITES_MAX) break;
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const chave = chaveDoLimite(k, v);
    if (!chave) continue;
    const s = vazioOuNumero(v.sobra_minima_cm, FAIXA_SOBRA_DO_PERFIL_CM);
    const t = vazioOuNumero(v.perda_max_pct, FAIXA_PERDA_DO_PERFIL_PCT);
    const sobra = s.valor != null ? s.valor : null;
    // (o PUT recusa o teto com mais de 2 casas; um gravado à mão no banco vale arredondado a 2 casas — as que o papel imprime)
    const teto = t.valor != null ? Math.round(t.valor * 10 ** CASAS_DO_TETO + 1e-9) / 10 ** CASAS_DO_TETO : null;
    if (sobra == null && teto == null) continue;
    out[chave] = { nome: (txt(v.nome) || txt(k)).slice(0, 120), sobra_minima_cm: sobra, perda_max_pct: teto };
  }
  return out;
}

/**
 * Confere o que a tela mandou para os limites dos perfis (`{ chave: { nome?, sobra_minima_cm, perda_max_pct } | null }`): o 1º
 * campo fora da faixa → `{ campo, mensagem }` (a rota responde 422 dizendo o campo); tudo certo → null. Vazio vale (= a sobra
 * mínima geral / sem teto); `null` no lugar do perfil = tirar os limites dele.
 */
export function conferirLimitesDosPerfis(novos) {
  if (!novos || typeof novos !== 'object' || Array.isArray(novos)) return { campo: 'perfis_limites', mensagem: 'Limites dos perfis: envie { material: { sobra_minima_cm, perda_max_pct } } (null tira os limites do perfil)' };
  if (Object.keys(novos).length > PERFIS_LIMITES_MAX) return { campo: 'perfis_limites', mensagem: `Limites dos perfis: no máximo ${PERFIS_LIMITES_MAX} perfis` };
  const br = (n) => String(n).replace('.', ',');
  for (const [k, v] of Object.entries(novos)) {
    if (v === null) continue;
    const nome = txt(v && v.nome) || txt(k);
    if (!v || typeof v !== 'object' || Array.isArray(v) || !chaveDoLimite(k, v)) return { campo: `perfis_limites.${k}`, mensagem: `Limites do perfil «${nome || k}»: envie { sobra_minima_cm, perda_max_pct }` };
    if (vazioOuNumero(v.sobra_minima_cm, FAIXA_SOBRA_DO_PERFIL_CM).invalido) {
      return { campo: `perfis_limites.${chaveDoLimite(k, v)}.sobra_minima_cm`, mensagem: `Sobra mínima do perfil «${nome}» (cm): informe um número de ${br(FAIXA_SOBRA_DO_PERFIL_CM[0])} a ${br(FAIXA_SOBRA_DO_PERFIL_CM[1])}, ou deixe vazio (vale a sobra mínima geral)` };
    }
    const t = vazioOuNumero(v.perda_max_pct, FAIXA_PERDA_DO_PERFIL_PCT);
    if (t.invalido) {
      return { campo: `perfis_limites.${chaveDoLimite(k, v)}.perda_max_pct`, mensagem: `Perda tolerável do perfil «${nome}» (%): informe um número de ${br(FAIXA_PERDA_DO_PERFIL_PCT[0])} a ${br(FAIXA_PERDA_DO_PERFIL_PCT[1])}, ou deixe vazio (sem teto)` };
    }
    if (t.valor != null && temMaisCasas(t.valor, CASAS_DO_TETO)) {
      return { campo: `perfis_limites.${chaveDoLimite(k, v)}.perda_max_pct`, mensagem: `Perda tolerável do perfil «${nome}» (%): no máximo ${CASAS_DO_TETO} casas decimais — ex.: 2,5 ou 2,55` };
    }
  }
  return null;
}

/** Os limites gravados + os que a tela mandou (só os perfis mexidos): `null` (ou os dois campos vazios) tira o perfil. */
export function juntarLimitesDosPerfis(atuais, novos) {
  const out = { ...limitesDosPerfis(atuais) };
  if (!novos || typeof novos !== 'object' || Array.isArray(novos)) return out;
  for (const [k, v] of Object.entries(novos)) {
    const chave = chaveDoLimite(k, v);
    if (!chave) continue;
    if (v === null) { delete out[chave]; continue; }
    if (typeof v !== 'object' || Array.isArray(v)) continue;
    const um = limitesDosPerfis({ [chave]: { nome: (v && v.nome) || (out[chave] && out[chave].nome) || k, sobra_minima_cm: v.sobra_minima_cm, perda_max_pct: v.perda_max_pct } });
    if (um[chave]) out[chave] = um[chave]; else delete out[chave];
  }
  return out;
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
      k.p.par = { n: k.n, delta: k.n.cm - k.p.c.cm }; k.n.usado = true; k.n.dono = k.p;
    }
  };
  // 2º (abaixo) nome parecido com medida DIFERENTE — ADIADO quando os DOIS lados ainda têm, livre, um par de medida IGUAL:
  //    aí são dois cortes iguais com outro nome, não uma divergência (07/12/2026, "Soft Sheer Mini — Bandô Vision": o
  //    "Rolete da Base Duo" L − 3,2 do PCP levava a "Base Duo" L − 2,8 do Núcleo — nomes parecidos — e sobravam o "Tubo
  //    rolete" L − 3,2 do Núcleo e a "Base Sheer (Duo)" L − 2,8 do PCP: alarme falso de duas regras no papel da bancada).
  //    Revisão de 07/12 — o adiamento NUNCA esconde divergência:
  //      · TROCA: se os dois parceiros de medida igual também formam entre si um par de nome parecido com medida
  //        diferente ("Perfil superior" L − 1 / "Perfil inferior" L − 2 no PCP × o contrário no Núcleo), as medidas
  //        estão TROCADAS entre dois cortes — não se adia, as duas divergências aparecem;
  //      · CONFIRMAÇÃO: depois de todos os passos, cada par adiado tem de ter ficado com os DOIS lados casados com uma
  //        medida igual; se um deles ficou sem par (outro corte de nome mais parecido levou o parceiro), refaz-se a
  //        comparação sem adiar aquele par — a divergência volta ao papel.
  const naoAdiar = new Set();
  const chaveDoPar = (k) => `${k.p.i}|${k.n.i}`;
  //      · AFINIDADE: o parceiro de medida igual tem de dividir ao menos uma palavra com o corte ("Rolete da Base Duo" ×
  //        "Tubo rolete"; "Base Sheer (Duo)" × "Base Duo") — medida igual entre nomes sem nada em comum ("Perfil lateral"
  //        × "Tampa") é coincidência, e a divergência do par de nome parecido continua no papel;
  const livreIgual = (k) => {
    const doP = candidatos.filter((y) => y.igual && y.p === k.p && y.n !== k.n && !y.n.usado && y.sem > 0);
    const doN = candidatos.filter((y) => y.igual && y.n === k.n && y.p !== k.p && !y.p.par && y.sem > 0);
    const troca = (b, a) => candidatos.some((c) => c.p === b.p && c.n === a.n && !c.igual && c.sem >= PARECIDO);
    return doP.some((a) => doN.some((b) => !troca(b, a)));
  };
  for (let volta = 0; volta <= candidatos.length; volta += 1) {
    for (const p of P) p.par = null;
    for (const n of N) { n.usado = false; n.dono = null; }
    const adiados = [];
    // 0º o MESMO nome (ou o mesmo papel de tecido), com a medida igual ou NÃO: "Base Duo" do PCP é a "Base Duo" do
    //    Núcleo mesmo quando a medida diverge — senão outro corte de nome só parecido e medida coincidente levava
    //    a linha, e a divergência de verdade sumia em "só no PCP" + "só no Núcleo".
    casar(candidatos.filter((x) => x.sem >= 0.999));
    casar(candidatos.filter((x) => x.igual && x.sem >= PARECIDO));
    casar(candidatos.filter((x) => !x.igual && x.sem >= PARECIDO), (k) => {
      if (naoAdiar.has(chaveDoPar(k)) || !livreIgual(k)) return false;
      adiados.push(k);
      return true;
    });
    casar(candidatos.filter((x) => x.igual && x.sem < PARECIDO));
    // o que sobrou de nome parecido com medida diferente: é divergência
    casar(candidatos.filter((x) => !x.igual && x.sem >= PARECIDO));
    const casadoIgual = (p) => !!(p && p.par && Math.abs(p.par.delta) <= tolCm + 1e-9);
    const falhos = adiados.filter((k) => !casadoIgual(k.p) || !casadoIgual(k.n.dono));
    if (!falhos.length) break;
    for (const k of falhos) naoAdiar.add(chaveDoPar(k));
  }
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
    if (d.novo_nome !== undefined) {
      out.novo_nome = novoNome();
      // o PAPEL do corte sai do nome: com a palavra "tecido" ele deixaria de ser corte de barra (viraria a medida do
      // tecido da peça e sairia do Corte dos perfis) — revisão de 09/12/2026
      if (papelDoCorte({ nome: out.novo_nome, barra: 1 }) !== 'barra') throw new Error(`O nome novo «${out.novo_nome}» tem a palavra «tecido»: o corte deixaria de ser um corte de barra (passaria a ser a medida do tecido da peça). Use outro nome.`);
    }
    // o corpo antigo { tipo, nome, perfil } (tela anterior) segue valendo; sem perfil e sem nome novo = volta ao nome
    if (out.perfil === undefined && out.novo_nome === undefined) out.perfil = '';
    return out;
  }
  throw new Error('Tipo inválido — use "componente" ou "perfil"');
}

/** No máximo tantas mudanças num conjunto (juntar um grupo de nomes = uma mudança por nome). */
export const MUDANCAS_MAX = 30;
/**
 * Um CONJUNTO de mudanças (09/12/2026): `{ mudancas: [m, ...] }`, aplicadas em sequência, gravadas juntas (tudo ou nada)
 * e desfeitas juntas — ou uma mudança só (o corpo de antes, da tela anterior). Lança Error com a mensagem.
 */
export function validarMudancasEmMassa(body) {
  const d = body || {};
  const lista = Array.isArray(d.mudancas) ? d.mudancas : [d];
  if (!lista.length) throw new Error('Nenhuma mudança');
  if (lista.length > MUDANCAS_MAX) throw new Error(`No máximo ${MUDANCAS_MAX} mudanças de uma vez`);
  return lista.map((m) => validarMudancaEmMassa(m));
}

/**
 * Aplica a mudança (já validada) numa Estrutura. Devolve `{ cortes }` ou `{ componentes }` com a lista
 * nova quando algo mudou, `{ conflito }` quando o NOME NOVO já é de outro corte/componente desta Estrutura
 * (dois com o mesmo nome confundem as fórmulas e a separação — junte à mão nesta Estrutura), ou null.
 * Chaves que a mudança não cita ficam como estão.
 * Revisão de 09/12/2026:
 *   · RENOMEAR um corte leva junto o "Material da barra" dos cortes (desta e de outras Estruturas) que saíam das barras
 *     do nome antigo — senão a barra dividida se separa em duas filas, sem aviso;
 *   · RENOMEAR um componente sem destino gravado ("Automático", pelas palavras do nome) grava o destino que valia
 *     quando o nome novo mudaria o automático — "Garra" renomeada não pode ir da instalação para a produção calada.
 * @param opts { palavras } — as palavras de instalação dos Parâmetros da produção (o destino automático)
 */
export function aplicarMudancaEmMassa(estrutura, m, { palavras = PRODUCAO_CFG_PADRAO.instalacao_palavras } = {}) {
  const k = chaveMaterial(m.nome);
  const kNovo = m.novo_nome !== undefined ? chaveMaterial(m.novo_nome) : k;
  if (m.tipo === 'componente') {
    const lista = Array.isArray(estrutura.componentes) ? estrutura.componentes : [];
    if (!lista.some((c) => chaveMaterial(c && c.nome) === k)) return null;
    if (kNovo !== k && lista.some((c) => chaveMaterial(c && c.nome) === kNovo)) {
      return { conflito: `já tem um componente «${txt(lista.find((c) => chaveMaterial(c && c.nome) === kNovo).nome)}» — os dois estão juntos nesta Estrutura, então NÃO são a mesma peça aqui (desmarque esse nome, ou acerte esta Estrutura à mão)` };
    }
    let mudou = false;
    const componentes = lista.map((c) => {
      if (chaveMaterial(c && c.nome) !== k) return c;
      const n = { ...c };
      if (m.destino !== undefined) n.destino = m.destino;
      if (m.novo_nome !== undefined) {
        if (m.destino === undefined && !DESTINOS.includes(c.destino)) {
          const valia = destinoPadrao(c.nome, palavras);
          if (destinoPadrao(m.novo_nome, palavras) !== valia) n.destino = valia;
        }
        n.nome = m.novo_nome;
      }
      if (m.un !== undefined) { if (m.un) n.un = m.un; else delete n.un; }
      if (m.sku !== undefined) { if (m.sku) n.sku = m.sku; else delete n.sku; }
      if (JSON.stringify(n) !== JSON.stringify(c)) mudou = true;
      return n;
    });
    return mudou ? { componentes } : null;
  }
  const lista = Array.isArray(estrutura.cortes) ? estrutura.cortes : [];
  const ehBarra = (c) => papelDoCorte(c) === 'barra';
  const alvo = (c) => ehBarra(c) && chaveMaterial(c && c.nome) === k;
  // quem sai das barras do nome antigo acompanha o nome novo (só quando o nome muda de fato, não só a grafia)
  const cascata = m.novo_nome !== undefined && kNovo !== k;
  const dependente = (c) => cascata && ehBarra(c) && !alvo(c) && txt(c && c.perfil) !== '' && chaveMaterial(c.perfil) === k;
  if (!lista.some((c) => alvo(c) || dependente(c))) return null;
  if (kNovo !== k && lista.some(alvo)) {
    const outro = lista.find((c) => !alvo(c) && chaveMaterial(c && c.nome) === kNovo);
    if (outro) return { conflito: `já tem um corte «${txt(outro.nome)}» — os dois estão juntos nesta Estrutura, então NÃO são o mesmo corte aqui (desmarque esse nome, ou acerte esta Estrutura à mão)` };
  }
  let mudou = false;
  const cortes = lista.map((c) => {
    const ehAlvo = alvo(c);
    if (!ehAlvo && !dependente(c)) return c;
    const n = { ...c };
    if (ehAlvo && m.novo_nome !== undefined) {
      // a fórmula de outro corte cita este pela KEY (sem key gravada, a key é o nome): renomear guarda a key antiga
      if (!txt(c.key)) n.key = keyDe(c);
      n.nome = m.novo_nome;
    }
    if (ehAlvo && m.perfil !== undefined) { if (m.perfil) n.perfil = m.perfil; else delete n.perfil; }
    // o dependente segue o alvo para a barra NOVA dele: o material escolhido junto (juntar num nome que sai de outra
    // barra) ou o nome novo
    else if (cascata && txt(n.perfil) !== '' && chaveMaterial(n.perfil) === k) n.perfil = txt(m.perfil) || m.novo_nome;
    // o material igual ao próprio nome é o nome (sai das barras dele mesmo)
    if (n.perfil !== undefined && (txt(n.perfil) === '' || chaveMaterial(n.perfil) === chaveMaterial(n.nome))) delete n.perfil;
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
  'fonte', 'caixa', 'haste', 'tela', 'tecido', 'via', 'mecanismo', 'acionador', 'polia', 'manivela', 'limitador', 'trava', 'clip', 'clipe',
  'curva']);
const PECAS_GENERICAS = new Set(['tubo', 'perfil']);
// (as palavras já na forma do masculino: a FLEXAO_DO_NOME troca "branca" por "branco", "baixa" por "baixo"…)
const TAMANHOS_DO_NOME = new Set(['baixo', 'medio', 'alto', 'mini', 'grande', 'pequeno', 'largo', 'estreito', 'curto', 'longo', 'slim', 'maxi', 'max']);
const TIPOS_DO_NOME = new Set(['duo', 'quadrado', 'redondo', 'chato', 'vision', 'oval']);
const CORES_DO_NOME = new Set(['branco', 'preto', 'natural', 'bronze', 'cinza', 'champagne', 'bege', 'marfim', 'prata', 'prateado',
  'dourado', 'anodizado', 'grafite', 'fosco']);
const PARADAS_DO_NOME = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'p', 'd', 'para', 'pra', 'o', 'a', 'os', 'as',
  'em', 'no', 'na', 'nos', 'nas', 'cada', 'uma', 'um', 'ou', 'mm', 'cm', 'm']);
const SINONIMOS_DO_NOME = { q: 'quadrada', bv: 'bando', sup: 'superior', inf: 'inferior', lat: 'lateral', med: 'medio', tubos: 'tubo', alum: 'aluminio' };
// 09/12/2026 — a forma de comparar: o feminino vira masculino ("Garra 40mm Branca" = "Branco"), e as abreviações dos
// lados e do com/sem viram a palavra inteira (antes "c/" e "s/" eram descartados: "Comando s/ Redução" saía igual a
// "Comando c/ Redução")
const FLEXAO_DO_NOME = { branca: 'branco', preta: 'preto', dourada: 'dourado', anodizada: 'anodizado', fosca: 'fosco', prateada: 'prateado',
  baixa: 'baixo', media: 'medio', alta: 'alto', pequena: 'pequeno', larga: 'largo', estreita: 'estreito', curta: 'curto', longa: 'longo',
  quadrada: 'quadrado', redonda: 'redondo', chata: 'chato', interna: 'interno', externa: 'externo', traseira: 'traseiro', sintetica: 'sintetico',
  motorizada: 'motorizado', dupla: 'duplo', liso: 'lisa', esquerdo: 'esquerda', direito: 'direita', esq: 'esquerda', dir: 'direita', c: 'com', s: 'sem' };
// palavras que só dizem o LADO / o com-sem: não contam como palavra do nome, só para os OPOSTOS
const POLOS_DO_NOME = new Set(['com', 'sem', 'esquerda', 'direita']);
// pares que se CONTRADIZEM: um nome com uma e o outro com a outra (ou com as duas) não são a mesma peça
const OPOSTOS_DO_NOME = [['com', 'sem'], ['esquerda', 'direita'], ['inferior', 'superior'], ['interno', 'externo'], ['frontal', 'traseiro'],
  ['macho', 'femea'], ['natural', 'sintetico'], ['aluminio', 'pvc'], ['aluminio', 'madeira'], ['pvc', 'madeira'], ['aluminio', 'aco'],
  ['manual', 'motorizado'], ['simples', 'duplo'], ['lisa', 'sheer']];

/** as palavras de um nome, separadas pelo que pesam na comparação (só para `nomesParecidos`) */
export function fichasDoNome(nome) {
  const tokens = []; const polos = [];
  for (let t of semAcento(nome).replace(/[^a-z0-9]+/g, ' ').trim().split(' ')) {
    if (!t) continue;
    const comUnidade = t.match(/^(\d+)(mm|cm|m)$/);
    if (comUnidade) t = comUnidade[1];
    t = SINONIMOS_DO_NOME[t] || t;
    t = FLEXAO_DO_NOME[t] || t;
    if (POLOS_DO_NOME.has(t)) { polos.push(t); continue; }
    if (PARADAS_DO_NOME.has(t)) continue;
    if (t.length > 3 && t.endsWith('s') && PECAS_DO_NOME.has(t.slice(0, -1))) t = t.slice(0, -1);
    tokens.push(t);
  }
  const pecas = tokens.filter((t) => PECAS_DO_NOME.has(t));
  const especificas = pecas.filter((t) => !PECAS_GENERICAS.has(t));
  return {
    todas: new Set(tokens),
    polos: new Set(polos),
    // a peça principal: a primeira — menos "tubo"/"perfil" seguido de outra ("Tubo Rolete Duo" é um rolete)
    cabeca: pecas.length ? (PECAS_GENERICAS.has(pecas[0]) && especificas.length ? especificas[0] : pecas[0]) : null,
    pecas: new Set(especificas),
    numeros: new Set(tokens.filter((t) => /\d/.test(t))),
    tamanhos: new Set(tokens.filter((t) => TAMANHOS_DO_NOME.has(t))),
    tipos: new Set(tokens.filter((t) => TIPOS_DO_NOME.has(t))),
    cores: new Set(tokens.filter((t) => CORES_DO_NOME.has(t))),
  };
}

/** quanto dois nomes diferem (as palavras de um que o outro não tem) — para ligar primeiro os mais parecidos */
function distanciaDosNomes(A, B) {
  let n = 0;
  for (const t of A.todas) if (!B.todas.has(t)) n += 1;
  for (const t of B.todas) if (!A.todas.has(t)) n += 1;
  return n;
}

/** os dois nomes parecem ser a MESMA peça escrita de jeitos diferentes? (sugestão — quem decide é o PCP) */
export function nomesParecidos(a, b) {
  const A = typeof a === 'string' ? fichasDoNome(a) : a; const B = typeof b === 'string' ? fichasDoNome(b) : b;
  if (!A.todas.size || !B.todas.size) return false;
  // os OPOSTOS (com × sem, esquerda × direita, inferior × superior, alumínio × PVC…): um diz um lado e o outro o outro
  // (ou os dois lados) — não é a mesma peça, por mais que o resto do nome seja igual
  const lado = (F, x, y) => { const ax = F.todas.has(x) || F.polos.has(x); const ay = F.todas.has(y) || F.polos.has(y); return ax && ay ? 'ambos' : (ax ? x : (ay ? y : null)); };
  for (const [x, y] of OPOSTOS_DO_NOME) { const la = lado(A, x, y); const lb = lado(B, x, y); if (la && lb && la !== lb) return false; }
  const contem = (x, y) => [...x].every((t) => y.has(t));
  const iguais = (x, y) => x.size === y.size && contem(x, y);
  if (iguais(A.todas, B.todas)) return true;
  // os dois têm palavras que o outro não tem e que não são o nome de uma peça (uma marca, um número, uma posição):
  // "Emissor 1 Canal Ayshu" × "Emissor 1 Canal Somfy", "Perfil Alum Tubo 40mm" × "Perfil Alum Superior"
  const qualifica = (t) => !PECAS_DO_NOME.has(t);
  if ([...A.todas].some((t) => !B.todas.has(t) && qualifica(t)) && [...B.todas].some((t) => !A.todas.has(t) && qualifica(t))) return false;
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

/** a chave de uma CONFIRMAÇÃO ("Conferi — é o mesmo perfil"): o corte (nome) e o material da barra de que ele sai */
export const chaveDaConfirmacao = (corte, material) => `${chaveMaterial(corte)}|${chaveMaterial(material)}`;

/**
 * As SUGESTÕES de nomes parecidos de uma lista: grupos (2+ nomes ligados por pares parecidos) com os pares — a
 * tela marca, para juntar, só os nomes parecidos com o nome escolhido E entre si.
 * Revisão de 09/12/2026: dois nomes que estão JUNTOS numa mesma Estrutura (`onde` em comum) são peças diferentes ali
 * ("Tampa Duo" e "Tampa Rolete Duo" nas Motorizadas Sheer: a tampa da base e a do rolete) — nunca caem no mesmo grupo,
 * nem por um nome do meio; o mesmo para o par que o PCP marcou como "não são a mesma peça". Os pares mais parecidos
 * ligam primeiro.
 * @param itens [{ nome, estruturas, onde: [nome da Estrutura] }]  @param tipo 'perfil' | 'componente'
 * @param distintos Set de `chaveDoParDistinto`
 * @returns [{ nomes: [nome], pares: [[i, j]] }]  (índices em `nomes`)
 */
export function gruposDeNomesParecidos(itens, tipo, distintos = new Set()) {
  const lista = (itens || []).filter((x) => x && txt(x.nome));
  const fichas = lista.map((x) => fichasDoNome(x.nome));
  const onde = lista.map((x) => new Set((Array.isArray(x.onde) ? x.onde : []).map((n) => txt(n)).filter(Boolean)));
  const naoPode = (i, j) => {
    if (distintos.has(chaveDoParDistinto(tipo, lista[i].nome, lista[j].nome))) return true;
    for (const n of onde[i]) if (onde[j].has(n)) return true;
    return false;
  };
  const arestas = [];
  for (let i = 0; i < lista.length; i += 1) {
    for (let j = i + 1; j < lista.length; j += 1) {
      if (chaveMaterial(lista[i].nome) === chaveMaterial(lista[j].nome)) continue;
      if (naoPode(i, j)) continue;
      if (!nomesParecidos(fichas[i], fichas[j])) continue;
      arestas.push([i, j, distanciaDosNomes(fichas[i], fichas[j])]);
    }
  }
  const nomeDe = (i) => txt(lista[i].nome);
  arestas.sort((a, b) => a[2] - b[2] || nomeDe(a[0]).localeCompare(nomeDe(b[0]), 'pt-BR') || nomeDe(a[1]).localeCompare(nomeDe(b[1]), 'pt-BR'));
  // união com o "não pode": dois grupos só se juntam se nenhum par entre eles convive numa Estrutura (ou é distinto)
  const grupo = lista.map((_, i) => i);
  const membros = new Map(lista.map((_, i) => [i, [i]]));
  for (const [i, j] of arestas) {
    const gi = grupo[i]; const gj = grupo[j];
    if (gi === gj) continue;
    const A = membros.get(gi); const B = membros.get(gj);
    if (A.some((a) => B.some((b) => naoPode(a, b)))) continue;
    for (const b of B) { grupo[b] = gi; A.push(b); }
    membros.delete(gj);
  }
  return [...membros.values()].filter((m) => m.length > 1).map((m) => {
    const ordem = [...m].sort((a, b) => (Number(lista[b].estruturas) || 0) - (Number(lista[a].estruturas) || 0) || nomeDe(a).localeCompare(nomeDe(b), 'pt-BR'));
    const pos = new Map(ordem.map((idx, p) => [idx, p]));
    const pares = arestas.filter(([i, j]) => pos.has(i) && pos.has(j)).map(([i, j]) => [pos.get(i), pos.get(j)]);
    return { nomes: ordem.map((idx) => lista[idx]), pares };
  }).sort((a, b) => txt(a.nomes[0].nome).localeCompare(txt(b.nomes[0].nome), 'pt-BR'));
}

/**
 * Os nomes de um grupo que se JUNTAM a `final`: os parecidos com ele e também entre si (o grupo pode ligar dois nomes
 * só pelo nome do meio — "Tampa Base Duo" e "Tampa do Rolete Duo" por "Tampa Duo"). Os mais parecidos com o final
 * entram primeiro. (A tela tem a mesma regra; o teste confere as duas.)
 * @param grupo { nomes, pares }  @param final índice em `nomes`  @returns Set de índices
 */
export function marcadosParaJuntar(grupo, final) {
  const viz = new Map(); // índice → nº de pares (para a ordem não depender do servidor)
  const par = new Set((grupo.pares || []).map(([i, j]) => `${Math.min(i, j)}|${Math.max(i, j)}`));
  const ligados = (i, j) => par.has(`${Math.min(i, j)}|${Math.max(i, j)}`);
  (grupo.nomes || []).forEach((_, i) => { if (i !== final && ligados(i, final)) viz.set(i, distanciaDosNomes(fichasDoNome(grupo.nomes[i].nome), fichasDoNome(grupo.nomes[final].nome))); });
  const ordem = [...viz.keys()].sort((a, b) => viz.get(a) - viz.get(b) || a - b);
  const out = new Set();
  for (const i of ordem) if ([...out].every((j) => ligados(i, j))) out.add(i);
  return out;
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
 * A PRÉVIA de um CONJUNTO de mudanças em massa (09/12/2026 — revisão adversarial): as mudanças são aplicadas EM SEQUÊNCIA
 * sobre uma cópia das Estruturas ativas (a 2ª vê o que a 1ª fez: juntar três nomes num só mostra na prévia o conflito que
 * antes só aparecia no meio da gravação) e os avisos comparam o ANTES com o DEPOIS do conjunto inteiro, corte a corte e
 * componente a componente (pela posição na Estrutura — renomear não muda a ordem). O aviso que importa: a barra de um corte
 * passa a ser dividida com cortes de nome NÃO parecido — foi assim que "Base Duo" (sheer) saiu das barras de "Base Quadrada
 * Baixa" (lisa) no Corte dos perfis em 08/12/2026.
 * @param estruturas todas (as inativas não mudam)  @param mudancas validadas (`validarMudancasEmMassa`)
 * @param ctx { palavras, semCor: [palavra], confirmados: Set(chaveDaConfirmacao) }
 * @returns { passos: [{ texto, estruturas: [{ id, nome, campo }], conflitos }], mudancas: [{ id, nome, campo, antes, depois }],
 *            conflitos: [{ id, nome, motivo, passo }], avisos: [texto], info: [texto], confirmacoes: [{ corte, material }] }
 */
export function previaDoConjunto(estruturas, mudancas, ctx = {}) {
  const palavras = ctx.palavras || PRODUCAO_CFG_PADRAO.instalacao_palavras;
  const estado = new Map();
  for (const e of estruturas || []) {
    if (!e || e.ativo === false) continue;
    estado.set(Number(e.id), { id: Number(e.id), nome: e.nome, cortes: e.cortes, componentes: e.componentes });
  }
  const original = new Map([...estado].map(([id, e]) => [id, { cortes: e.cortes, componentes: e.componentes }]));
  const passos = []; const conflitos = [];
  (mudancas || []).forEach((m, i) => {
    const doPasso = []; const tocadas = [];
    for (const e of estado.values()) {
      const r = aplicarMudancaEmMassa(e, m, { palavras });
      if (!r) continue;
      if (r.conflito) { doPasso.push({ id: e.id, nome: e.nome, motivo: r.conflito, passo: i + 1 }); continue; }
      const campo = r.cortes ? 'cortes' : 'componentes';
      e[campo] = r[campo];
      tocadas.push({ id: e.id, nome: e.nome, campo });
    }
    passos.push({ texto: textoDaMudanca(m), estruturas: tocadas, conflitos: doPasso });
    conflitos.push(...doPasso);
  });
  const finais = [];
  for (const [id, e] of estado) {
    for (const campo of ['cortes', 'componentes']) {
      const antes = original.get(id)[campo];
      if (!mesmoJson(antes, e[campo])) finais.push({ id, nome: e.nome, campo, antes, depois: e[campo] });
    }
  }
  const avisos = []; const info = []; const confirmacoes = [];
  avisosDosCortes(original, estado, ctx, avisos, info, confirmacoes);
  avisosDosComponentes(original, estado, palavras, avisos, info);
  if (!finais.length && !conflitos.length) info.push('Nada muda: nenhuma Estrutura ativa tem esse nome (ou já está assim).');
  return { passos, mudancas: finais, conflitos, avisos: [...new Set(avisos)], info: [...new Set(info)], confirmacoes };
}

/** A prévia de UMA mudança (o formato de antes: { mudancas, conflitos, avisos, info }). */
export function previaDaMudancaEmMassa(estruturas, m, ctx = {}) {
  const p = previaDoConjunto(estruturas, [m], ctx);
  return { mudancas: p.mudancas, conflitos: p.conflitos, avisos: p.avisos, info: p.info, confirmacoes: p.confirmacoes };
}

const listaCurta = (xs, n = 4) => `${xs.slice(0, n).join(', ')}${xs.length > n ? ` e mais ${xs.length - n}` : ''}`;
const nomesEntreAspas = (xs) => xs.map((x) => `«${x}»`).join(', ');

/** os avisos e as informações dos CORTES de barra: com que outros cortes cada um passa a dividir (ou deixa de dividir) a barra */
function avisosDosCortes(original, estado, ctx, avisos, info, confirmacoes) {
  const semCorPalavras = (ctx.semCor || []).map((w) => semAcento(w)).filter(Boolean);
  const semCor = (mat) => { const n = chaveMaterial(mat); return semCorPalavras.find((w) => n.includes(w)) || null; };
  const confirmados = ctx.confirmados || new Set();
  const ids = [];
  for (const [id, e] of estado) {
    const A = Array.isArray(original.get(id).cortes) ? original.get(id).cortes : [];
    const D = Array.isArray(e.cortes) ? e.cortes : [];
    for (let i = 0; i < Math.min(A.length, D.length); i += 1) {
      const a = A[i]; const d = D[i];
      if (!a || !d || papelDoCorte(a) !== 'barra' || papelDoCorte(d) !== 'barra') continue;
      ids.push({ estr: e.nome, nomeA: txt(a.nome), nomeD: txt(d.nome), matA: txt(a.perfil) || txt(a.nome), matD: txt(d.perfil) || txt(d.nome), proprioD: txt(d.perfil) !== '' });
    }
  }
  const porMat = (qual) => { const m = new Map(); ids.forEach((x, i) => { const k = chaveMaterial(x[qual]); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
  const MA = porMat('matA'); const MD = porMat('matD');
  const grupos = new Map(); // por nome antigo × material novo
  ids.forEach((x, i) => {
    const renomeado = chaveMaterial(x.nomeA) !== chaveMaterial(x.nomeD);
    const outroMaterial = chaveMaterial(x.matA) !== chaveMaterial(x.matD);
    if (!renomeado && !outroMaterial) return;
    const antes = new Set((MA.get(chaveMaterial(x.matA)) || []).filter((j) => j !== i));
    const depois = (MD.get(chaveMaterial(x.matD)) || []).filter((j) => j !== i);
    const k = `${chaveMaterial(x.nomeA)}|${chaveMaterial(x.matD)}`;
    if (!grupos.has(k)) grupos.set(k, { x, renomeado, outroMaterial, estrs: new Set(), novos: new Map(), perdidos: new Map() });
    const g = grupos.get(k);
    g.estrs.add(x.estr);
    for (const j of depois) {
      if (antes.has(j)) continue;
      const y = ids[j]; const ky = chaveMaterial(y.nomeA);
      if (!g.novos.has(ky)) g.novos.set(ky, { nome: y.nomeA, estrs: new Set() });
      g.novos.get(ky).estrs.add(y.estr);
    }
    for (const j of antes) {
      if (depois.includes(j)) continue;
      const y = ids[j]; const ky = chaveMaterial(y.nomeA);
      if (!g.perdidos.has(ky)) g.perdidos.set(ky, { nome: y.nomeA, estrs: new Set() });
      g.perdidos.get(ky).estrs.add(y.estr);
    }
  });
  for (const g of grupos.values()) {
    const { x } = g;
    const quem = `«${x.nomeA}»${g.renomeado ? ` (agora «${x.nomeD}»)` : ''}`;
    if (g.novos.size) {
      const novos = [...g.novos.values()];
      const estrs = [...new Set(novos.flatMap((n) => [...n.estrs]))];
      const oQue = `${quem} passa a sair das MESMAS barras de «${x.matD}» — junto com ${novos.length > 1 ? 'os cortes' : 'o corte'} ${nomesEntreAspas(novos.map((n) => n.nome))} de ${estrs.length} Estrutura(s): ${listaCurta(estrs)}`;
      const estranhos = novos.filter((n) => chaveMaterial(n.nome) !== chaveMaterial(x.nomeA) && !nomesParecidos(x.nomeA, n.nome));
      if (estranhos.length && !confirmados.has(chaveDaConfirmacao(x.nomeD, x.matD))) {
        avisos.push(`ATENÇÃO: ${oQue}. Os nomes NÃO são parecidos (${nomesEntreAspas([x.nomeA, ...estranhos.map((n) => n.nome)])}) — confira se é mesmo o mesmo perfil antes de confirmar.`);
        confirmacoes.push({ corte: x.nomeD, material: x.matD });
      } else info.push(`${oQue}.`);
    } else if (g.outroMaterial && chaveMaterial(x.matD) !== chaveMaterial(x.nomeD) && !MA.has(chaveMaterial(x.matD))) {
      // nenhum corte saía dessa barra antes (os que vão junto são o MESMO nome em outras Estruturas)
      info.push(`«${x.matD}» é um material novo: nenhum outro corte sai dessa barra.`);
    }
    if (g.renomeado && x.proprioD && !g.outroMaterial) info.push(`${quem} continua saindo das barras de «${x.matD}» (o material da barra deste corte não muda).`);
    if (g.perdidos.size) {
      const perdidos = [...g.perdidos.values()];
      info.push(`${quem} deixa de dividir as barras de «${x.matA}» com ${nomesEntreAspas(perdidos.map((n) => n.nome))}.`);
    }
    const scA = semCor(x.matA); const scD = semCor(x.matD);
    if (!!scA !== !!scD) {
      avisos.push(scA
        ? `ATENÇÃO: ${quem} saía de UMA fila de barras para todas as cores do perfil (a palavra «${scA}», Parâmetros da produção); «${x.matD}» passa a ter uma fila de barras POR COR nos pedidos com mais de uma cor de perfil.`
        : `ATENÇÃO: ${quem} tinha uma fila de barras por cor do perfil; «${x.matD}» tem a palavra «${scD}» (Parâmetros da produção) e passa a sair de UMA fila para todas as cores.`);
    }
  }
}

/** os avisos e as informações dos COMPONENTES: com quem cada um passa a ser o mesmo componente; unidade e destino */
function avisosDosComponentes(original, estado, palavras, avisos, info) {
  const ids = [];
  for (const [id, e] of estado) {
    const A = Array.isArray(original.get(id).componentes) ? original.get(id).componentes : [];
    const D = Array.isArray(e.componentes) ? e.componentes : [];
    for (let i = 0; i < Math.min(A.length, D.length); i += 1) {
      const a = A[i]; const d = D[i];
      if (!a || !d) continue;
      ids.push({ estr: e.nome, nomeA: txt(a.nome), nomeD: txt(d.nome), unD: txt(d.un), destA: destinoDoComponente(a, palavras), destD: destinoDoComponente(d, palavras),
        autoA: !DESTINOS.includes(a.destino), gravouD: DESTINOS.includes(d.destino) });
    }
  }
  const porNome = (qual) => { const m = new Map(); ids.forEach((x, i) => { const k = chaveMaterial(x[qual]); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
  const NA = porNome('nomeA'); const ND = porNome('nomeD');
  const grupos = new Map();
  ids.forEach((x, i) => {
    if (chaveMaterial(x.nomeA) === chaveMaterial(x.nomeD)) return;
    const antes = new Set((NA.get(chaveMaterial(x.nomeA)) || []));
    const depois = (ND.get(chaveMaterial(x.nomeD)) || []).filter((j) => j !== i && !antes.has(j));
    const k = `${chaveMaterial(x.nomeA)}|${chaveMaterial(x.nomeD)}`;
    if (!grupos.has(k)) grupos.set(k, { x, estrs: new Set(), novos: new Map(), uns: new Set(), dests: new Set(), congelou: false });
    const g = grupos.get(k);
    g.estrs.add(x.estr); g.uns.add(x.unD || '—'); g.dests.add(x.destD);
    if (x.autoA && x.gravouD) g.congelou = true;
    for (const j of depois) {
      const y = ids[j]; const ky = chaveMaterial(y.nomeA);
      if (!g.novos.has(ky)) g.novos.set(ky, { nome: y.nomeA, estrs: new Set(), un: new Set(), dest: new Set() });
      const n = g.novos.get(ky); n.estrs.add(y.estr); n.un.add(y.unD || '—'); n.dest.add(y.destD);
    }
  });
  for (const g of grupos.values()) {
    const { x } = g;
    if (g.congelou) info.push(`«${x.nomeA}» → «${x.nomeD}»: o destino (${x.destA === 'instalacao' ? 'instalação' : 'produção'}) era automático pelo nome; ficou GRAVADO para o nome novo não mudá-lo.`);
    if (!g.novos.size) continue;
    const novos = [...g.novos.values()];
    const estrs = [...new Set(novos.flatMap((n) => [...n.estrs]))];
    const uns = new Set([...g.uns, ...novos.flatMap((n) => [...n.un])]);
    const dests = new Set([...g.dests, ...novos.flatMap((n) => [...n.dest])]);
    const mesmaLinha = uns.size === 1 && dests.size === 1;
    const oQue = `«${x.nomeA}» passa a ser o mesmo componente que ${nomesEntreAspas(novos.map((n) => n.nome))} de ${estrs.length} Estrutura(s): ${listaCurta(estrs)}${mesmaLinha ? ' (uma linha só na Separação)' : ''}`;
    const estranhos = novos.filter((n) => chaveMaterial(n.nome) !== chaveMaterial(x.nomeA) && !nomesParecidos(x.nomeA, n.nome));
    if (estranhos.length) avisos.push(`ATENÇÃO: ${oQue}. Os nomes NÃO são parecidos (${nomesEntreAspas([x.nomeA, ...estranhos.map((n) => n.nome)])}) — confira se é mesmo a mesma peça antes de confirmar.`);
    else info.push(`${oQue}.`);
    if (uns.size > 1) avisos.push(`ATENÇÃO: «${x.nomeD}» fica com UNIDADES diferentes entre as Estruturas (${[...uns].join(' × ')}): continuam DUAS linhas na Separação e no planejado × consumido — acerte a unidade (Materiais das estruturas).`);
    if (dests.size > 1) avisos.push(`ATENÇÃO: «${x.nomeD}» fica com DESTINOS diferentes entre as Estruturas (produção × instalação): sai em duas listas na Separação — acerte o destino (Materiais das estruturas).`);
  }
}

/**
 * DESFAZER uma mudança em massa do histórico: devolve o "antes" de cada Estrutura — só se ela ainda está como a
 * mudança deixou (o "depois"); a que foi editada depois fica em `conflitos` (desfazer apagaria essa edição) e, sem
 * `forcar`, nada é desfeito. A Estrutura que não existe mais fica em `sumiram` (não há o que devolver).
 * (A mudança POSTERIOR do próprio histórico que mexeu nas mesmas Estruturas não se força: `mudancasPosteriores`.)
 * @param registro { estruturas: [{ id, nome, campo, antes, depois }] }  @param atuais Map(id → { cortes, componentes }) — ativas ou não
 * @returns { restaurar: [{ id, nome, campo, valor }], conflitos: [{ id, nome, motivo }], sumiram: [{ id, nome, motivo }] }
 */
export function planoDoDesfazer(registro, atuais, { forcar = false } = {}) {
  const restaurar = []; const conflitos = []; const sumiram = [];
  for (const e of (registro && registro.estruturas) || []) {
    const atual = atuais.get(Number(e.id));
    if (!atual) { sumiram.push({ id: Number(e.id), nome: e.nome, motivo: 'a Estrutura não existe mais' }); continue; }
    if (!mesmoJson(atual[e.campo], e.depois)) {
      conflitos.push({ id: Number(e.id), nome: e.nome, motivo: 'foi editada depois desta mudança (fora deste histórico)' });
      if (!forcar) continue;
    }
    restaurar.push({ id: Number(e.id), nome: e.nome, campo: e.campo, valor: e.antes });
  }
  return { restaurar, conflitos, sumiram };
}

/**
 * As mudanças MAIS NOVAS do histórico, ainda em vigor, que mexeram nas mesmas Estruturas (e no mesmo campo): desfazer a
 * mais antiga por cima delas apagaria o que elas fizeram — e desfazê-las depois traria a antiga de volta. Desfaz-se da mais
 * nova para a mais antiga.
 * @param registro { id, estruturas: [{ id, campo }] }  @param posteriores [{ id, resumo, estruturas }] (em vigor, id maior)
 * @returns [{ id, resumo, estruturas: [nome] }]
 */
export function mudancasPosteriores(registro, posteriores) {
  const meus = new Set(((registro && registro.estruturas) || []).map((e) => `${Number(e.id)}|${e.campo}`));
  return (posteriores || []).filter((p) => Number(p.id) > Number(registro.id)).map((p) => ({
    id: Number(p.id), resumo: p.resumo,
    estruturas: (Array.isArray(p.estruturas) ? p.estruturas : []).filter((e) => meus.has(`${Number(e.id)}|${e.campo}`)).map((e) => e.nome),
  })).filter((p) => p.estruturas.length);
}

/**
 * O de-para do custo real (`pcp_config.custo_materiais`, "perfil|nome" → código do Núcleo) acompanha o RENOMEAR: o código
 * escolhido para o nome antigo passa a valer também para o novo (a mesma peça), se o novo ainda não tem — também nas linhas
 * por COR ("perfil|base sheer (duo) — branco"). Trocar só o material da barra NÃO copia código (o material escolhido pode
 * ser outra peça — revisão de 09/12/2026). Nada é apagado aqui; o desfazer tira o que foi copiado (`deParaDoDesfazer`).
 * @returns { mapa, novas: [{ chave, valor }] }
 */
export function deParaDosRenomes(mapa, mudancas, chaveDoMapa) {
  const out = { ...(mapa || {}) }; const novas = [];
  for (const m of mudancas || []) {
    if (!m || m.novo_nome === undefined) continue;
    const tipo = m.tipo === 'perfil' ? 'perfil' : 'componente';
    const de = chaveDoMapa(tipo, m.nome); const para = chaveDoMapa(tipo, m.novo_nome);
    if (de === para) continue;
    const pares = [[de, para]];
    if (tipo === 'perfil') for (const k of Object.keys(out)) if (k.startsWith(`${de} — `)) pares.push([k, `${para}${k.slice(de.length)}`]);
    for (const [a, b] of pares) {
      if (!out[a] || out[b]) continue;
      out[b] = out[a]; novas.push({ chave: b, valor: out[a] });
    }
  }
  return { mapa: out, novas };
}

/** O desfazer tira do de-para o que a mudança copiou — só se ainda é o mesmo código (escolhido de novo depois = fica). */
export function deParaDoDesfazer(mapa, novas) {
  const out = { ...(mapa || {}) }; const tiradas = [];
  for (const n of novas || []) {
    const chave = typeof n === 'string' ? n : n && n.chave;
    if (!chave || !(chave in out)) continue;
    if (n && typeof n === 'object' && n.valor !== undefined && out[chave] !== n.valor) continue;
    delete out[chave]; tiradas.push(chave);
  }
  return { mapa: out, tiradas };
}
