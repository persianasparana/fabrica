/**
 * O QUE JÁ FOI CORTADO e o REPLANEJAMENTO DO QUE FALTA (09/12/2026) — a parte PURA (sem banco, sem rede; testes em
 * `test/travas.test.mjs`).
 *
 * Pedido do cliente (09/12/2026), com o PED-2026/0025 (a rodada 1 já impressa e em corte): *"preciso ter onde marcar isso
 * para não alterar, e aplicar o replanejamento somente no que ainda não foi cortado, isso vale para os tecidos também pois
 * caso alguma manta dê errado durante os cortes, preciso ter como replanejar a partir dos que ainda não foram cortados.
 * ou seja, seria a trava ou na rodada ou por peça, pois pode ser somente algumas peças dentro de uma rodada que eu precise
 * alterar."* Decisões dele (09/12): a trava é por RODADA (um clique), por BARRA (perfis) e por ROLO ou FAIXA (tecido); por
 * PEÇA, "Refazer" (o corte que deu errado volta ao plano); a sobra de uma barra já cortada NÃO entra no replanejamento
 * (só barras inteiras).
 *
 * O modelo:
 *   · o que é marcado como CORTADO fica guardado com a FOTO do que estava no plano emitido (`pcp_producao_cortado`): a
 *     barra com os cortes; o rolo com as faixas e as peças; a faixa. A foto é a verdade do que foi cortado;
 *   · todo cálculo do plano (o "plano de agora", a reemissão) põe as fotos de volta — iguais, com os mesmos números — e
 *     planeja só o RESTO: nos perfis, os cortes que não estão numa barra cortada (em barras inteiras, novas); no tecido,
 *     as peças que não estão numa faixa cortada, com os rolos que ainda não foram cortados (o rolo cortado só em parte
 *     segue com o que sobrou nele; o rolo cortado inteiro sai do replanejamento);
 *   · REFAZER uma peça: ela continua na foto (o corte aconteceu e foi perdido) e volta a ser planejada no resto.
 *   · o rolo/barra/faixa NOVO ganha o menor número que nenhum cortado usa: o papel que já está na bancada segue valendo.
 */
import { chaveMaterial } from './estrutura-peca.js';

const r1 = (v) => Math.round(Number(v) * 10) / 10;
const r2 = (v) => Math.round(Number(v) * 100) / 100;
const txt = (v) => String(v == null ? '' : v).trim();
const copiar = (o) => JSON.parse(JSON.stringify(o));

export const ETAPAS_DA_TRAVA = ['perfis', 'tecido'];
export const TIPOS_DA_TRAVA = ['barra', 'rolo', 'faixa', 'refazer'];

// ── AS CHAVES — o que identifica uma barra, um rolo, uma faixa e uma peça a refazer ──────────────────────────
/** o tecido do plano: coleção × cor (sem acento/caixa) */
export const chaveDoTecido = (t) => `${chaveMaterial(t && t.colecao)}|${chaveMaterial(t && t.cor)}`;
/** a largura do rolo, com 3 casas (2,2 e 2,20 são a mesma) */
export const chaveDaLargura = (l) => (Number(l && l.largura_rolo) || 0).toFixed(3);
/** o rolo: o do ESTOQUE pelo id (o mesmo rolo físico em qualquer versão do plano); o a comprar, pelo número */
export const idDoRolo = (r) => (r && r.estoque && r.estoque.id != null ? `e${Number(r.estoque.id)}` : `n${r && r.n != null ? Number(r.n) : 0}`);
export const chaveDaBarra = (perfil, n) => `b|${chaveMaterial(perfil)}|${Number(n)}`;
export const chaveDoRolo = (t, l, r) => `r|${chaveDoTecido(t)}|${chaveDaLargura(l)}|${idDoRolo(r)}`;
export const chaveDaFaixa = (t, l, f) => `f|${chaveDoTecido(t)}|${chaveDaLargura(l)}|${Number(f && f.n)}`;
/** a peça a REFAZER: no tecido, a peça; nos perfis, a peça × o perfil (os cortes dela naquele perfil) */
export const chaveDoRefazer = (etapa, pecaId, perfil) => (etapa === 'tecido' ? `t|${Number(pecaId)}` : `p|${Number(pecaId)}|${chaveMaterial(perfil)}`);

// ── AS FOTOS ──────────────────────────────────────────────────────────────────────────────────────────────
// o que a peça leva do plano do tecido (o lugar e as medidas com que ela foi cortada)
const POSICAO_DO_TECIDO = ['rolo_m', 'rolo_n', 'rolos_da_largura', 'faixa_n', 'reservado_cm', 'altura_plano_cm', 'deitada', 'rodada',
  'rolo_codigo', 'rolo_id', 'rolo_a_comprar', 'comodo_plano', 'corte_largura_cm', 'corte_altura_cm', 'altura_regra'];
const semFlagsDoCorte = (c) => { const { refazer: _r, ...resto } = c || {}; return resto; };
const semFlagsDaFaixa = (f) => {
  const { cortada: _c, ...resto } = f || {};
  return { ...resto, pecas: (resto.pecas || []).map((p) => { const { refazer: _r, ...q } = p || {}; return q; }) };
};
function posicoesDasPecas(doc, ids) {
  const por = new Map(((doc && doc.pecas) || []).map((p) => [Number(p.id), p]));
  const out = {};
  for (const id of ids) {
    const p = por.get(Number(id));
    if (!p || !p.tecido) continue;
    const o = {};
    for (const k of POSICAO_DO_TECIDO) if (p.tecido[k] !== undefined) o[k] = p.tecido[k];
    out[Number(id)] = o;
  }
  return out;
}
/** a largura do plano, sem os rolos (o que é preciso para pô-la de volta num plano que não a tem) */
function fotoDaLargura(l) {
  const { rolos: _r, ...meta } = l || {};
  return {
    largura_rolo: Number(meta.largura_rolo), tecido_sku: meta.tecido_sku || null, rolo_a_rolo: meta.rolo_a_rolo === true,
    metros_rolo: meta.metros_rolo != null ? meta.metros_rolo : null, metros_rolo_origem: meta.metros_rolo_origem || null,
    ...(meta.metros_uteis != null ? { metros_uteis: meta.metros_uteis } : {}),
    ...(meta.esquadro_largura_cm != null ? { esquadro_largura_cm: meta.esquadro_largura_cm, largura_util_m: meta.largura_util_m } : {}),
    ...(meta.rolos_fisicos ? { rolos_fisicos: true } : {}),
  };
}
const fotoDoTecido = (t) => ({ colecao: t.colecao || null, cor: t.cor || null, ...(t.rolos_fisicos ? { rolos_fisicos: true, comodo_no_rolo: t.comodo_no_rolo === true } : {}) });
/** o rolo sem as faixas (o "cabeçalho" do rolo) */
function metaDoRolo(r) {
  const { faixas: _f, cortado: _c, usado_travado_m: _u, ...meta } = r || {};
  return copiar(meta);
}

/** A foto de uma BARRA do plano (o perfil e a barra como estavam): é ela que volta, igual, em todo replanejamento. */
export function fotoDaBarra(x, b) {
  return {
    perfil: x.perfil, barra_m: x.barra_m != null ? Number(x.barra_m) : null,
    util_cm: x.barra_util_m != null ? r1(Number(x.barra_util_m) * 100) : null,
    n: Number(b.n), rodada: b.rodada != null ? Number(b.rodada) : null,
    cortes: (b.cortes || []).map(semFlagsDoCorte),
    usado_cm: b.usado_cm != null ? Number(b.usado_cm) : null, sobra_cm: b.sobra_cm != null ? Number(b.sobra_cm) : null, retalho: !!b.retalho,
  };
}
/** A foto de um ROLO inteiro (cortado de ponta a ponta): as faixas, as peças e o lugar de cada peça. */
export function fotoDoRolo(doc, t, l, r) {
  const faixas = (r.faixas || []).map(semFlagsDaFaixa);
  const ids = faixas.flatMap((f) => (f.pecas || []).map((p) => Number(p.id))).filter((x) => Number.isFinite(x));
  return { tecido: fotoDoTecido(t), largura: fotoDaLargura(l), rolo: { ...metaDoRolo(r), faixas }, pecas_tecido: posicoesDasPecas(doc, ids) };
}
/** A foto de UMA FAIXA (o rolo segue aberto: o que sobrar nele entra no replanejamento). */
export function fotoDaFaixa(doc, t, l, r, f) {
  const faixa = semFlagsDaFaixa(f);
  const ids = (faixa.pecas || []).map((p) => Number(p.id)).filter((x) => Number.isFinite(x));
  return { tecido: fotoDoTecido(t), largura: fotoDaLargura(l), rolo: metaDoRolo(r), faixa, pecas_tecido: posicoesDasPecas(doc, ids) };
}

// ── O QUE MARCAR ──────────────────────────────────────────────────────────────────────────────────────────
const rotDaBarra = (x, b) => `${x.perfil} — barra ${b.n}`;
const rotDoTecido = (t, l) => `${[t.colecao, t.cor].filter(Boolean).join(' · ')} — rolo de ${String(Number(l.largura_rolo).toFixed(2)).replace('.', ',')} m`;
/**
 * As linhas de trava (`pcp_producao_cortado`) para o que o PCP marcou como cortado no plano `doc` (o EMITIDO).
 * @param sel { rodada?: n, etapa?: 'perfis' | 'tecido' (sem = as duas), barras?: [{ perfil, n }], rolos?: [chave], faixas?: [chave] }
 * @returns { linhas: [{ etapa, tipo, chave, rodada, descricao, conteudo }], nao_achados: [texto] }
 *   Na rodada: TODAS as barras dela e, no tecido, os rolos dela (rolo a rolo) — ou as faixas dela, quando o plano não é
 *   rolo a rolo. Um rolo de uma rodada é cortado inteiro nela (o rolo entra na rodada da menor parte que ele tem).
 */
export function travasParaMarcar(doc, sel = {}) {
  const linhas = []; const naoAchados = [];
  const d = doc || {};
  const etapa = ETAPAS_DA_TRAVA.includes(sel.etapa) ? sel.etapa : null;
  const vale = (e) => !etapa || etapa === e;
  const rodada = sel.rodada != null && Number.isInteger(Number(sel.rodada)) ? Number(sel.rodada) : null;
  const vistos = new Set();
  const poe = (l) => { if (vistos.has(`${l.etapa}|${l.tipo}|${l.chave}`)) return; vistos.add(`${l.etapa}|${l.tipo}|${l.chave}`); linhas.push(l); };
  const barra = (x, b) => poe({ etapa: 'perfis', tipo: 'barra', chave: chaveDaBarra(x.perfil, b.n), rodada: b.rodada != null ? Number(b.rodada) : null, descricao: rotDaBarra(x, b), conteudo: fotoDaBarra(x, b) });
  const rolo = (t, l, r) => poe({ etapa: 'tecido', tipo: 'rolo', chave: chaveDoRolo(t, l, r), rodada: r.rodada != null ? Number(r.rodada) : null, descricao: `${rotDoTecido(t, l)} — rolo ${r.n}${r.estoque && r.estoque.codigo ? ` (${r.estoque.codigo})` : ''}`, conteudo: fotoDoRolo(d, t, l, r) });
  const faixa = (t, l, r, f) => poe({ etapa: 'tecido', tipo: 'faixa', chave: chaveDaFaixa(t, l, f), rodada: f.rodada != null ? Number(f.rodada) : (r.rodada != null ? Number(r.rodada) : null), descricao: `${rotDoTecido(t, l)} — ${r.n != null ? `rolo ${r.n}, ` : ''}faixa ${f.n}`, conteudo: fotoDaFaixa(d, t, l, r, f) });
  if (rodada != null) {
    if (vale('perfis')) for (const x of d.perfis || []) for (const b of x.barras || []) if (Number(b.rodada) === rodada) barra(x, b);
    if (vale('tecido')) {
      for (const t of d.tecido || []) {
        for (const l of t.larguras || []) {
          for (const r of l.rolos || []) {
            if (l.rolo_a_rolo && r.n != null) { if (Number(r.rodada) === rodada) rolo(t, l, r); continue; }
            for (const f of r.faixas || []) if (Number(f.rodada) === rodada) faixa(t, l, r, f);
          }
        }
      }
    }
  }
  for (const pedidoDeBarra of Array.isArray(sel.barras) ? sel.barras : []) {
    const k = chaveMaterial(pedidoDeBarra && pedidoDeBarra.perfil);
    const n = Number(pedidoDeBarra && pedidoDeBarra.n);
    const x = (d.perfis || []).find((y) => chaveMaterial(y.perfil) === k);
    const b = x && (x.barras || []).find((y) => Number(y.n) === n);
    if (b) barra(x, b); else naoAchados.push(`barra ${Number.isFinite(n) ? n : '?'} de «${txt(pedidoDeBarra && pedidoDeBarra.perfil)}»`);
  }
  const rolosPedidos = new Set(Array.isArray(sel.rolos) ? sel.rolos.map(String) : []);
  const faixasPedidas = new Set(Array.isArray(sel.faixas) ? sel.faixas.map(String) : []);
  if (rolosPedidos.size || faixasPedidas.size) {
    for (const t of d.tecido || []) {
      for (const l of t.larguras || []) {
        for (const r of l.rolos || []) {
          const kr = chaveDoRolo(t, l, r);
          if (rolosPedidos.has(kr)) {
            if (r.n == null) naoAchados.push('rolo sem número (marque as faixas)');
            else rolo(t, l, r);
            rolosPedidos.delete(kr);
          }
          for (const f of r.faixas || []) {
            const kf = chaveDaFaixa(t, l, f);
            if (faixasPedidas.has(kf)) { faixa(t, l, r, f); faixasPedidas.delete(kf); }
          }
        }
      }
    }
    for (const k of rolosPedidos) naoAchados.push(`rolo ${k}`);
    for (const k of faixasPedidas) naoAchados.push(`faixa ${k}`);
  }
  return { linhas, nao_achados: naoAchados };
}

// ── AS TRAVAS PRONTAS PARA O CÁLCULO ──────────────────────────────────────────────────────────────────────
/**
 * As linhas de `pcp_producao_cortado` no formato que o cálculo do plano usa.
 * @returns {
 *   tem: { perfis, tecido, refazer },
 *   perfis: Map(chave do perfil → [foto da barra + { trava_id }], na ordem dos números),
 *   tecido: Map(chave do tecido → { tecido, larguras: Map(chave da largura → { largura, rolos: Map(id do rolo → { fechado,
 *           rolo, faixas: Map(n → faixa), pecas_tecido }) }) }),
 *   refazer: { tecido: Set(peça), perfis: Map(chave do perfil → Set(peça)) },
 *   pecasNoTecidoCortado: Set(peça) — as peças que estão numa faixa cortada (com as que vão ser refeitas)
 * }
 */
export function prepararTravas(rows) {
  const out = {
    tem: { perfis: false, tecido: false, refazer: false },
    perfis: new Map(), tecido: new Map(),
    refazer: { tecido: new Set(), perfis: new Map() },
    pecasNoTecidoCortado: new Set(),
  };
  for (const row of rows || []) {
    const c = row && row.conteudo;
    if (!row || !c || typeof c !== 'object') continue;
    if (row.tipo === 'refazer') {
      const id = Number(c.peca_id);
      if (!Number.isFinite(id)) continue;
      out.tem.refazer = true;
      if (row.etapa === 'tecido') out.refazer.tecido.add(id);
      else {
        const k = chaveMaterial(c.perfil);
        if (!out.refazer.perfis.has(k)) out.refazer.perfis.set(k, new Set());
        out.refazer.perfis.get(k).add(id);
      }
      continue;
    }
    if (row.etapa === 'perfis' && row.tipo === 'barra') {
      const k = chaveMaterial(c.perfil);
      if (!out.perfis.has(k)) out.perfis.set(k, []);
      out.perfis.get(k).push({ ...copiar(c), trava_id: row.id != null ? Number(row.id) : null });
      out.tem.perfis = true;
      continue;
    }
    if (row.etapa !== 'tecido' || (row.tipo !== 'rolo' && row.tipo !== 'faixa')) continue;
    out.tem.tecido = true;
    const kt = chaveDoTecido(c.tecido);
    if (!out.tecido.has(kt)) out.tecido.set(kt, { tecido: copiar(c.tecido || {}), larguras: new Map() });
    const T = out.tecido.get(kt);
    const kl = chaveDaLargura(c.largura);
    if (!T.larguras.has(kl)) T.larguras.set(kl, { largura: copiar(c.largura || {}), rolos: new Map() });
    const L = T.larguras.get(kl);
    const meta = { ...copiar(c.rolo || {}) };
    delete meta.faixas;
    const ir = idDoRolo(meta);
    if (!L.rolos.has(ir)) L.rolos.set(ir, { fechado: false, rolo: meta, faixas: new Map(), pecas_tecido: {} });
    const R = L.rolos.get(ir);
    const faixas = row.tipo === 'rolo' ? ((c.rolo && c.rolo.faixas) || []) : [c.faixa].filter(Boolean);
    if (row.tipo === 'rolo') { R.fechado = true; R.rolo = meta; }
    for (const f of faixas) {
      R.faixas.set(Number(f.n), copiar(f));
      for (const p of f.pecas || []) if (Number.isFinite(Number(p.id))) out.pecasNoTecidoCortado.add(Number(p.id));
    }
    Object.assign(R.pecas_tecido, copiar(c.pecas_tecido || {}));
  }
  for (const lista of out.perfis.values()) lista.sort((a, b) => a.n - b.n);
  return out;
}

/** a peça vai ser REFEITA no tecido */
export const refazTecido = (tv, id) => !!(tv && tv.refazer && tv.refazer.tecido.has(Number(id)));
/** a peça vai ter os cortes do perfil REFEITOS */
export const refazPerfil = (tv, perfil, id) => {
  const s = tv && tv.refazer && tv.refazer.perfis.get(chaveMaterial(perfil));
  return !!(s && s.has(Number(id)));
};

// ── PERFIS ────────────────────────────────────────────────────────────────────────────────────────────────
/** quantas PARTES tem um corte maior que a barra (a conta de `encaixarBarras`: as barras inteiras + o resto) */
export function partesDaEmenda(cm, utilCm) {
  const a = Number(utilCm) > 0 ? Number(utilCm) : 600;
  let falta = Number(cm); let partes = 1;
  while (falta > a + 1e-9) { falta = Math.round((falta - a) * 1e4) / 1e4; partes += 1; }
  return partes;
}

/**
 * Os cortes de UM perfil que ainda FALTAM cortar: os do plano de agora menos os que estão nas barras cortadas (por peça:
 * cada corte da peça numa barra cortada cobre um corte dela). A peça marcada para REFAZER neste perfil não é coberta — os
 * cortes dela voltam ao plano (e o da barra cortada leva `refazer: true`, só para mostrar). Um corte com EMENDA (maior que
 * a barra) só conta como cortado quando TODAS as partes dele estão em barras cortadas.
 * @param cortes [{ cm, id }] — os cortes do perfil no plano de agora  @param travadas as fotos das barras cortadas do perfil
 * @param opts { refazer: Set(peça), utilCm (o útil da barra, para contar as partes da emenda), perfil (o nome, para os avisos) }
 * @returns { restantes: [{ cm, id }], travadas: [barras cortadas, com as marcas de refazer], avisos: [texto] }
 */
export function cortesRestantes(cortes, travadas, { refazer = new Set(), utilCm = null, perfil = '' } = {}) {
  const avisos = [];
  const cobre = new Map(); // peça → [cm dos cortes já feitos]
  const emendas = new Map(); // `${peça}|${cm}` → { id, cm, partes: Set }
  const barras = (travadas || []).map((b) => ({
    ...b,
    cortes: (b.cortes || []).map((c) => (refazer.has(Number(c.id)) ? { ...c, refazer: true } : { ...c })),
  }));
  for (const b of barras) {
    const util = Number(b.util_cm) > 0 ? Number(b.util_cm) : utilCm;
    for (const c of b.cortes) {
      const id = Number(c.id);
      if (c.refazer) continue;
      if (c.emenda) {
        const k = `${id}|${Number(c.cm)}`;
        if (!emendas.has(k)) emendas.set(k, { id, cm: Number(c.cm), partes: new Set(), util });
        emendas.get(k).partes.add(Number(c.emenda));
        continue;
      }
      if (!cobre.has(id)) cobre.set(id, []);
      cobre.get(id).push(Number(c.cm));
    }
  }
  for (const e of emendas.values()) {
    const total = partesDaEmenda(e.cm, e.util);
    let todas = true;
    for (let p = 1; p <= total; p += 1) if (!e.partes.has(p)) todas = false;
    if (todas) { if (!cobre.has(e.id)) cobre.set(e.id, []); cobre.get(e.id).push(e.cm); }
    else avisos.push(`O corte de ${String(r1(e.cm)).replace('.', ',')} cm (com emenda) da peça ${e.id} em «${perfil}» está só em parte nas barras cortadas — ele volta INTEIRO para o plano (confira a parte já cortada).`);
  }
  const daPeca = new Map(); // peça → os cortes de agora
  for (const c of cortes || []) { const id = Number(c.id); if (!daPeca.has(id)) daPeca.set(id, []); daPeca.get(id).push(c); }
  const restantes = [];
  const mudou = []; const sobrando = [];
  for (const [id, lista] of daPeca) {
    const feitos = [...(cobre.get(id) || [])];
    if (!feitos.length) { restantes.push(...lista); continue; }
    const resto = [...lista];
    // primeiro os de medida igual; depois o que sobrar casa com qualquer corte da peça (a medida mudou depois do corte)
    for (let i = feitos.length - 1; i >= 0; i -= 1) {
      const j = resto.findIndex((c) => Math.abs(Number(c.cm) - feitos[i]) < 0.05);
      if (j >= 0) { resto.splice(j, 1); feitos.splice(i, 1); }
    }
    while (feitos.length && resto.length) {
      const f = feitos.pop(); const c = resto.shift();
      mudou.push(`peça ${id}: cortada com ${String(r1(f)).replace('.', ',')} cm, o plano de agora diz ${String(r1(c.cm)).replace('.', ',')} cm`);
    }
    if (feitos.length) sobrando.push(id);
    restantes.push(...resto);
  }
  for (const id of cobre.keys()) if (!daPeca.has(id)) sobrando.push(id);
  if (mudou.length) avisos.push(`«${perfil}»: ${mudou.length} corte(s) já cortado(s) com uma medida que o plano de agora mudou (${mudou.slice(0, 3).join('; ')}${mudou.length > 3 ? '…' : ''}) — o corte feito fica valendo; se precisar cortar de novo, marque REFAZER na peça.`);
  if (sobrando.length) avisos.push(`«${perfil}»: ${[...new Set(sobrando)].length} peça(s) com corte numa barra cortada que o plano de agora não tem mais (a peça saiu do pedido ou deixou de levar este perfil) — o corte feito fica de sobra.`);
  return { restantes, travadas: barras, avisos };
}

/**
 * O perfil das barras CORTADAS não está mais no plano — o material foi RENOMEADO depois do corte ("Juntar…" em Materiais
 * das estruturas): de que perfil de AGORA são esses cortes? O que tem mais cortes da MESMA peça com a MESMA medida, desde
 * que sejam pelo menos a metade dos cortes feitos; empate = o de nome parecido com o de antes (se for um só), senão nenhum
 * (aí o plano avisa e o PCP confere). Sem isso, o que já foi cortado com o nome de antes seria planejado de novo no nome novo.
 * @param trv as fotos das barras cortadas (do nome de antes)  @param grupos [{ chave, nome, cortes: [{ id, cm }] }] os de agora
 * @param opts { refazer: Set(peça) — não contam, parecido(a, b) — os nomes parecem a mesma peça }
 * @returns a chave do grupo de agora, ou null
 */
export function perfilDeAgoraDasCortadas(trv, grupos, { refazer = new Set(), parecido = () => false } = {}) {
  const feitos = [];
  for (const b of trv || []) for (const c of b.cortes || []) if (!refazer.has(Number(c.id)) && !c.emenda) feitos.push({ id: Number(c.id), cm: Number(c.cm) });
  if (!feitos.length) return null;
  const casados = (grupos || []).map((g) => {
    const porPeca = new Map();
    for (const c of g.cortes || []) { const id = Number(c.id); if (!porPeca.has(id)) porPeca.set(id, []); porPeca.get(id).push(Number(c.cm)); }
    let n = 0;
    for (const f of feitos) {
      const l = porPeca.get(f.id);
      const j = l ? l.findIndex((cm) => Math.abs(cm - f.cm) < 0.05) : -1;
      if (j >= 0) { l.splice(j, 1); n += 1; }
    }
    return { g, n };
  }).filter((x) => x.n > 0 && x.n * 2 >= feitos.length);
  if (!casados.length) return null;
  const max = Math.max(...casados.map((x) => x.n));
  const melhores = casados.filter((x) => x.n === max);
  if (melhores.length === 1) return melhores[0].g.chave;
  const nome = trv[0] && trv[0].perfil;
  const par = melhores.filter((x) => parecido(nome, x.g.nome));
  return par.length === 1 ? par[0].g.chave : null;
}

/**
 * Numera os itens NOVOS com os menores números que nenhum TRAVADO usa, na ordem em que estão (os travados ficam com o
 * seu). @returns Map(item → número)
 */
export function numerarLivres(itens, ehTravado) {
  const usados = new Set((itens || []).filter(ehTravado).map((x) => Number(x.n)).filter((n) => Number.isFinite(n)));
  const mapa = new Map();
  let prox = 1;
  for (const x of itens || []) {
    if (ehTravado(x)) continue;
    while (usados.has(prox)) prox += 1;
    mapa.set(x, prox);
    prox += 1;
  }
  return mapa;
}

/**
 * As barras de um perfil: as CORTADAS (iguais, com o número delas, `cortada: true`) e as NOVAS, numeradas sem repetir os
 * números das cortadas; na ordem da rodada e do número.
 */
export function mesclarBarras(travadas, novas) {
  if (!travadas || !travadas.length) return novas || [];
  const cortadas = travadas.map((b) => {
    const { perfil: _p, barra_m: _bm, util_cm: _u, trava_id: _t, ...barra } = b;
    return { ...barra, cortada: true };
  });
  const lista = [...cortadas, ...(novas || []).map((b) => ({ ...b }))];
  const mapa = numerarLivres(lista, (b) => b.cortada === true);
  for (const b of lista) if (b.cortada !== true) b.n = mapa.get(b);
  const rd = (b) => (b.rodada == null ? Infinity : Number(b.rodada));
  return lista.sort((a, b) => rd(a) - rd(b) || a.n - b.n);
}

// ── TECIDO ────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Põe o tecido CORTADO de volta no plano do tecido montado com o que falta (`tecido` é alterado): os rolos cortados
 * inteiros (`cortado: 'rolo'`) e as faixas cortadas (`cortada: true`) — no MESMO rolo do estoque quando o replanejamento
 * continua nele (`cortado: 'parte'`), senão num rolo só com elas. Faz as contas da largura e do tecido de novo.
 * Os números (do rolo e das faixas) dos cortados ficam; quem numera os novos é `numerarTecido`.
 * @param tv as travas (`prepararTravas`)
 * @returns { larguras: Set(largura alterada), pecas: Map(peça → o lugar dela no corte feito) }
 */
export function incluirTecidoCortado(tecido, tv) {
  const alteradas = new Set();
  const pecas = new Map();
  if (!tv || !tv.tem.tecido) return { larguras: alteradas, pecas };
  for (const [kt, T] of tv.tecido) {
    let t = tecido.find((x) => chaveDoTecido(x) === kt);
    if (!t) {
      t = { ...copiar(T.tecido), pecas: 0, metros: 0, n_rolos: null, larguras: [], comodos: [], nomes_parecidos: [] };
      tecido.push(t);
    }
    for (const [kl, L] of T.larguras) {
      let l = (t.larguras || []).find((x) => chaveDaLargura(x) === kl);
      if (!l) {
        l = { ...copiar(L.largura), metros: 0, pecas: 0, faixas: 0, n_rolos: 0, ponta_m: null, comodos: [], rolos: [] };
        t.larguras.push(l);
        t.larguras.sort((a, b) => a.largura_rolo - b.largura_rolo);
      }
      alteradas.add(l);
      for (const [ir, R] of L.rolos) {
        const faixas = [...R.faixas.values()].sort((a, b) => a.n - b.n).map((f) => ({
          ...f, cortada: true,
          pecas: (f.pecas || []).map((p) => (refazTecido(tv, p.id) ? { ...p, refazer: true } : { ...p })),
        }));
        const usadoCortado = r2(faixas.reduce((s, f) => s + (Number(f.comprimento_m) || 0), 0));
        for (const f of faixas) {
          for (const p of f.pecas) {
            if (p.refazer || !Number.isFinite(Number(p.id))) continue;
            pecas.set(Number(p.id), { ...(R.pecas_tecido[Number(p.id)] || {}), rolo_m: Number(l.largura_rolo), faixa_n: f.n, rodada: f.rodada != null ? f.rodada : (R.rolo.rodada != null ? R.rolo.rodada : null) });
          }
        }
        if (R.fechado) {
          l.rolos.push({ ...copiar(R.rolo), faixas, cortado: 'rolo', usado_travado_m: R.rolo.usado_m != null ? Number(R.rolo.usado_m) : usadoCortado, __fixo: true });
          continue;
        }
        // o rolo segue ABERTO: o replanejamento continua nele (o mesmo rolo do estoque, ou o bloco único de faixas de um
        // plano sem rolo a rolo) — as faixas cortadas vão na frente das novas
        const novo = l.rolos.find((r) => !r.__fixo && idDoRolo(r) === ir && (r.estoque || r.n == null));
        if (novo) {
          novo.__nNucleo = novo.n;
          novo.faixas = [...faixas, ...(novo.faixas || [])];
          if (R.rolo.n != null) novo.n = R.rolo.n;
          novo.__fixo = R.rolo.n != null;
          novo.cortado = 'parte';
          novo.usado_travado_m = usadoCortado;
          if (novo.usado_m != null) novo.usado_m = r2(Number(novo.usado_m) + usadoCortado);
          // os metros do rolo: os que ele tinha para este pedido quando o plano foi emitido (o replanejamento recebeu só o resto)
          if (R.rolo.metros_rolo != null) novo.metros_rolo = R.rolo.metros_rolo;
          if (R.rolo.rodada != null && (novo.rodada == null || Number(R.rolo.rodada) < Number(novo.rodada))) novo.rodada = R.rolo.rodada;
        } else {
          l.rolos.push({ ...copiar(R.rolo), faixas, cortado: 'parte', usado_m: usadoCortado, usado_travado_m: usadoCortado, ponta_m: null, __fixo: R.rolo.n != null });
        }
      }
      // os CÔMODOS que saem dos rolos cortados (o plano de agora só conhece os do que falta)
      for (const [, R] of L.rolos) {
        const nomes = Array.isArray(R.rolo.comodos) ? R.rolo.comodos : [];
        for (const nome of nomes) {
          const ref = { n: R.rolo.n != null ? Number(R.rolo.n) : null, ...(R.rolo.estoque && R.rolo.estoque.codigo ? { codigo: R.rolo.estoque.codigo } : {}), ...(R.rolo.a_comprar ? { a_comprar: true } : {}), cortado: true };
          const ja = (t.comodos || []).find((c) => chaveMaterial(c.comodo) === chaveMaterial(nome) && Number(c.largura_rolo) === Number(l.largura_rolo));
          if (ja) {
            if (!Array.isArray(ja.rolos)) ja.rolos = [];
            if (!ja.rolos.some((x) => x.cortado && x.n === ref.n)) ja.rolos.unshift(ref);
            ja.parte_cortada = true;
          } else {
            const nPecas = Object.values(R.pecas_tecido).filter((p) => chaveMaterial(p.comodo_plano) === chaveMaterial(nome)).length;
            (t.comodos = t.comodos || []).push({ comodo: nome, largura_rolo: Number(l.largura_rolo), pecas: nPecas, partes: [], rolos: [ref], cortado: true });
          }
        }
      }
    }
  }
  return { larguras: alteradas, pecas };
}

/**
 * Numera os rolos e as faixas de uma largura com rolos/faixas CORTADOS: os cortados ficam com o seu número; os novos
 * pegam os menores números livres, na ordem de corte. @returns Map(nº do rolo no Núcleo → nº no documento)
 */
export function numerarTecido(l) {
  const novoN = new Map();
  if (l.rolo_a_rolo) {
    const mapa = numerarLivres(l.rolos.filter((r) => r.n != null), (r) => r.__fixo === true);
    for (const r of l.rolos) {
      if (r.n == null || r.__fixo === true) { if (r.__nNucleo != null) novoN.set(Number(r.__nNucleo), Number(r.n)); continue; }
      novoN.set(Number(r.n), mapa.get(r));
      r.n = mapa.get(r);
    }
  }
  const faixas = l.rolos.flatMap((r) => r.faixas || []);
  const mapaF = numerarLivres(faixas, (f) => f.cortada === true);
  for (const f of faixas) if (f.cortada !== true) f.n = mapaF.get(f);
  return novoN;
}

/** Refaz as contas de uma largura (e do tecido dela) depois de pôr de volta o que foi cortado. */
export function recontarLargura(t, l) {
  const faixas = l.rolos.flatMap((r) => r.faixas || []);
  l.metros = r2(faixas.reduce((s, f) => s + (Number(f.comprimento_m) || 0), 0));
  l.faixas = faixas.length;
  // as peças do plano (a que vai ser refeita aparece duas vezes — na faixa cortada e na nova — e conta uma)
  l.pecas = new Set(faixas.flatMap((f) => (f.pecas || []).map((p) => Number(p.id)))).size;
  if (l.rolo_a_rolo) l.n_rolos = l.rolos.length;
  l.ponta_m = l.rolos.every((r) => r.ponta_m != null) && l.rolos.length ? r2(l.rolos.reduce((s, r) => s + Number(r.ponta_m), 0)) : (l.ponta_m != null ? l.ponta_m : null);
  if (l.rolos_fisicos) {
    const est = l.rolos.filter((r) => r.estoque); const comp = l.rolos.filter((r) => r.a_comprar);
    l.n_rolos_estoque = est.length;
    l.metros_estoque = r2(est.reduce((s, r) => s + (Number(r.usado_m) || 0), 0));
    l.n_rolos_comprar = comp.length;
    l.metros_comprar = r2(comp.reduce((s, r) => s + (Number(r.metros_rolo) || 0), 0));
  }
  t.metros = r2(t.larguras.reduce((s, x) => s + (Number(x.metros) || 0), 0));
  t.pecas = t.larguras.reduce((s, x) => s + (Number(x.pecas) || 0), 0);
  t.n_rolos = t.larguras.every((x) => x.n_rolos != null) ? t.larguras.reduce((s, x) => s + Number(x.n_rolos), 0) : null;
}

/** tira as marcas internas (`__…`) do plano do tecido antes de ele ir para a resposta */
export function limparMarcasInternas(tecido) {
  for (const t of tecido || []) for (const l of t.larguras || []) for (const r of l.rolos || []) { delete r.__fixo; delete r.__nNucleo; }
}

// ── O ESTOQUE NO REPLANEJAMENTO ─────────────────────────────────────────────────────────────────────────
/**
 * Os rolos do estoque que o replanejamento do tecido pode usar: o rolo CORTADO INTEIRO sai; o rolo cortado SÓ EM PARTE
 * entra com o que sobrou (os metros livres menos as faixas já cortadas — só enquanto o pedido ainda tem a reserva dele:
 * sem a reserva, a baixa ou a sobra já foi lançada e os metros do estoque já são o que sobrou).
 * @param rolos os de `rolosDisponiveisParaPedido` ([{ id, metros (os livres para este pedido), … }])
 * @param reservas as reservas ATUAIS do pedido ([{ rolo_id, metros }])
 * @returns { rolos, fechados: [id], descontados: [{ id, codigo, metros_cortados, livres }] }
 */
export function rolosParaReplanejar(rolos, tv, reservas = []) {
  const reservado = new Set((reservas || []).map((x) => Number(x.rolo_id)));
  const doEstoque = new Map(); // id do rolo → { fechado, metros }
  if (tv && tv.tem.tecido) {
    for (const T of tv.tecido.values()) {
      for (const L of T.larguras.values()) {
        for (const R of L.rolos.values()) {
          const id = R.rolo.estoque && R.rolo.estoque.id != null ? Number(R.rolo.estoque.id) : null;
          if (id == null) continue;
          const metros = r2([...R.faixas.values()].reduce((s, f) => s + (Number(f.comprimento_m) || 0), 0));
          const a = doEstoque.get(id) || { fechado: false, metros: 0 };
          a.fechado = a.fechado || R.fechado; a.metros = r2(a.metros + metros);
          doEstoque.set(id, a);
        }
      }
    }
  }
  const fechados = []; const descontados = [];
  const out = [];
  for (const r of rolos || []) {
    const u = doEstoque.get(Number(r.id));
    if (!u) { out.push(r); continue; }
    if (u.fechado) { fechados.push(Number(r.id)); continue; }
    const desconto = reservado.has(Number(r.id)) ? u.metros : 0;
    const livres = r2(Number(r.metros) - desconto);
    descontados.push({ id: Number(r.id), codigo: r.codigo || null, metros_cortados: u.metros, livres: Math.max(0, livres) });
    if (livres > 0.01) out.push({ ...r, metros: livres });
  }
  return { rolos: out, fechados, descontados };
}

/**
 * O que a EMISSÃO reserva de cada rolo do estoque com tecido CORTADO: o que falta cortar, e o já cortado só enquanto o
 * pedido ainda tem a reserva do rolo (sem ela, a baixa ou a sobra já foi lançada — reservar de novo passaria do que o rolo
 * tem). @param usos de `usoDoEstoqueNoPlano` ([{ rolo_id, codigo, metros, metros_cortados? }])
 */
export function reservasComCortado(usos, reservasAtuais = []) {
  const reservado = new Set((reservasAtuais || []).map((x) => Number(x.rolo_id)));
  return (usos || []).map((u) => {
    const cortado = Number(u.metros_cortados) || 0;
    if (cortado <= 0 || reservado.has(Number(u.rolo_id))) return u;
    return { ...u, metros: r2(Math.max(0, Number(u.metros) - cortado)) };
  }).filter((u) => Number(u.metros) > 0);
}

/** os avisos do Núcleo que falam do PLANO DO TECIDO (o replanejamento troca o plano do pedido inteiro pelo do que falta) */
export function avisoDoPlanoDoTecido(texto, tecidos) {
  const s = txt(texto);
  if (/rolo\(s\) do estoque|rolos do estoque|rolo físico|rolos físicos/i.test(s)) return true;
  return (tecidos || []).some((t) => {
    const rot = `${txt(t.colecao)}${t.cor ? ` · ${txt(t.cor)}` : ''}`;
    return rot && s.includes(rot);
  });
}

// ── NA HORA DE MOSTRAR — as marcas do que já foi cortado ────────────────────────────────────────────────────
const mesmosCortes = (a, b) => JSON.stringify((a || []).map((c) => [Number(c.cm), Number(c.id), c.emenda || 0]))
  === JSON.stringify((b || []).map((c) => [Number(c.cm), Number(c.id), c.emenda || 0]));
const mesmasPecas = (a, b) => JSON.stringify((a || []).map((p) => Number(p.id))) === JSON.stringify((b || []).map((p) => Number(p.id)));

/**
 * Marca no plano (o emitido, ou o de agora) o que já foi CORTADO e devolve o resumo (`doc.cortado`). O plano não muda:
 * só as marcas (`cortada` na barra e na faixa, `cortado` no rolo, `refazer` no corte/peça da foto). Trava que não casa com
 * o plano (outra versão, emitida sem ela) vira `conflitos`.
 * @param rows as linhas de `pcp_producao_cortado` ([{ id, etapa, tipo, chave, rodada, conteudo, por_nome, quando }])
 */
export function aplicarTravas(doc, rows) {
  const d = doc || {};
  const tv = prepararTravas(rows);
  const porChave = new Map();
  for (const r of rows || []) if (r && r.tipo !== 'refazer') porChave.set(`${r.tipo}|${r.chave}`, r);
  const usadas = new Set();
  const conflitos = [];
  const marca = (r) => ({ em: r.quando || null, por: r.por_nome || null });
  // perfis
  let barras = 0; let barrasCortadas = 0;
  for (const x of d.perfis || []) {
    for (const b of x.barras || []) {
      barras += 1;
      b.chave_trava = chaveDaBarra(x.perfil, b.n); // a tela devolve a chave ao marcar/desmarcar
      const r = porChave.get(`barra|${chaveDaBarra(x.perfil, b.n)}`);
      const casa = r && mesmosCortes(r.conteudo && r.conteudo.cortes, b.cortes);
      if (casa) { b.cortada = marca(r); usadas.add(`barra|${r.chave}`); barrasCortadas += 1; } else delete b.cortada;
      if (r && !casa) conflitos.push(`${r.descricao || `Barra ${b.n} de «${x.perfil}»`}: marcada como cortada, mas não é a mesma barra deste plano.`);
      for (const c of b.cortes || []) { if (casa && refazPerfil(tv, x.perfil, c.id)) c.refazer = true; else delete c.refazer; }
    }
  }
  // tecido
  let rolos = 0; let rolosCortados = 0; let faixas = 0; let faixasCortadas = 0;
  for (const t of d.tecido || []) {
    for (const l of t.larguras || []) {
      for (const r of l.rolos || []) {
        if (l.rolo_a_rolo && r.n != null) { rolos += 1; r.chave_trava = chaveDoRolo(t, l, r); }
        const rr = l.rolo_a_rolo && r.n != null ? porChave.get(`rolo|${chaveDoRolo(t, l, r)}`) : null;
        const fotoFaixas = rr && rr.conteudo && rr.conteudo.rolo ? (rr.conteudo.rolo.faixas || []) : null;
        const casaRolo = !!rr && fotoFaixas.every((ff) => (r.faixas || []).some((f) => Number(f.n) === Number(ff.n) && mesmasPecas(f.pecas, ff.pecas)));
        if (rr && !casaRolo) conflitos.push(`${rr.descricao || `Rolo ${r.n}`}: marcado como cortado, mas não é o mesmo rolo deste plano.`);
        if (casaRolo) { usadas.add(`rolo|${rr.chave}`); rolosCortados += 1; }
        let algumaFaixa = false;
        for (const f of r.faixas || []) {
          faixas += 1;
          f.chave_trava = chaveDaFaixa(t, l, f);
          const rf = porChave.get(`faixa|${f.chave_trava}`);
          const daFotoDoRolo = casaRolo && fotoFaixas.some((ff) => Number(ff.n) === Number(f.n));
          const casaFaixa = !!rf && mesmasPecas(rf.conteudo && rf.conteudo.faixa && rf.conteudo.faixa.pecas, f.pecas);
          if (rf && !casaFaixa) conflitos.push(`${rf.descricao || `Faixa ${f.n}`}: marcada como cortada, mas não é a mesma faixa deste plano.`);
          if (rf && casaFaixa) usadas.add(`faixa|${rf.chave}`);
          if (daFotoDoRolo || casaFaixa) { f.cortada = marca(daFotoDoRolo ? rr : rf); faixasCortadas += 1; algumaFaixa = true; } else delete f.cortada;
          for (const p of f.pecas || []) { if (f.cortada && refazTecido(tv, p.id)) p.refazer = true; else delete p.refazer; }
        }
        if (casaRolo) r.cortado = 'rolo';
        else if (algumaFaixa) r.cortado = 'parte';
        else delete r.cortado;
      }
    }
  }
  for (const r of rows || []) {
    if (!r || r.tipo === 'refazer' || usadas.has(`${r.tipo}|${r.chave}`)) continue;
    if (!conflitos.some((c) => c.startsWith(`${r.descricao || '§'}:`))) conflitos.push(`${r.descricao || r.chave}: marcado como cortado, mas não está neste plano.`);
  }
  // por rodada
  const porRodada = (d.rodadas || []).map((rd) => {
    const bs = (d.perfis || []).flatMap((x) => (x.barras || []).filter((b) => Number(b.rodada) === Number(rd.n)));
    const fs = (d.tecido || []).flatMap((t) => (t.larguras || []).flatMap((l) => (l.rolos || []).flatMap((r) => (r.faixas || [])
      .filter((f) => Number(l.rolo_a_rolo && r.n != null ? r.rodada : f.rodada) === Number(rd.n)))));
    const out = {
      n: rd.n,
      barras: { total: bs.length, cortadas: bs.filter((b) => b.cortada).length },
      faixas: { total: fs.length, cortadas: fs.filter((f) => f.cortada).length },
    };
    out.toda = (out.barras.total + out.faixas.total) > 0 && out.barras.cortadas === out.barras.total && out.faixas.cortadas === out.faixas.total;
    out.alguma = out.barras.cortadas + out.faixas.cortadas > 0;
    return out;
  });
  // as peças a REFAZER: já planejadas (há um lugar novo para elas) ou à espera do replanejamento
  const etq = new Map((d.pecas || []).map((p) => [Number(p.id), p]));
  const refazer = [];
  for (const r of rows || []) {
    if (!r || r.tipo !== 'refazer' || !r.conteudo) continue;
    const id = Number(r.conteudo.peca_id);
    const p = etq.get(id);
    const perfil = r.conteudo.perfil || null;
    let planejada = false;
    if (r.etapa === 'tecido') {
      planejada = (d.tecido || []).some((t) => (t.larguras || []).some((l) => (l.rolos || []).some((rr) => (rr.faixas || []).some((f) => !f.cortada && (f.pecas || []).some((x) => Number(x.id) === id)))))
        || (d.tecido_fora_do_plano || []).map(Number).includes(id);
    } else {
      planejada = (d.perfis || []).some((x) => chaveMaterial(x.perfil) === chaveMaterial(perfil) && (x.barras || []).some((b) => !b.cortada && (b.cortes || []).some((c) => Number(c.id) === id)));
    }
    refazer.push({ id: r.id != null ? Number(r.id) : null, chave: r.chave, etapa: r.etapa, peca_id: id, etiqueta: p ? (p.etiqueta || null) : null, item_seq: p ? p.item_seq : null, numero: p ? p.numero : null, perfil, planejada, em: r.quando || null, por: r.por_nome || null, motivo: r.conteudo.motivo || null });
  }
  for (const p of d.pecas || []) {
    const r = refazer.filter((x) => x.peca_id === Number(p.id));
    if (r.length) p.refazer = r.map((x) => (x.etapa === 'tecido' ? 'tecido' : `perfil:${x.perfil}`)); else delete p.refazer;
  }
  d.cortado = {
    tem: (rows || []).length > 0,
    barras: { total: barras, cortadas: barrasCortadas },
    rolos: { total: rolos, cortados: rolosCortados },
    faixas: { total: faixas, cortadas: faixasCortadas },
    rodadas: porRodada,
    refazer,
    // REPLANEJAR: há peça a refazer que ainda não tem lugar no plano, ou trava que não casa com o plano
    replanejar: refazer.some((x) => !x.planejada) || conflitos.length > 0,
    conflitos,
    marcas: (rows || []).map((r) => ({ id: r.id != null ? Number(r.id) : null, etapa: r.etapa, tipo: r.tipo, chave: r.chave, rodada: r.rodada != null ? Number(r.rodada) : null, descricao: r.descricao || null, em: r.quando || null, por: r.por_nome || null })),
  };
  return d;
}
