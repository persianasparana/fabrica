/**
 * PREVISÃO DE CONCLUSÃO — RODADA A RODADA (15/12/2026). Parte PURA (sem banco; testes em `test/previsao.test.mjs`).
 *
 * Pedido do cliente (15/12), na Visão geral do Lote de produção do PED-2026/0025: *"como ficaria as previsões de conclusão conforme
 * as rodadas são concluídas"*.
 *
 * O MODELO (simples, e dito na tela):
 *   · o tempo corre em DIAS ÚTEIS (`carga_cfg.dias_uteis` — os mesmos do Planejamento de carga), a partir de HOJE (fuso
 *     America/Sao_Paulo); feriados não contam;
 *   · cada SETOR faz o que falta NA ORDEM DAS RODADAS (as partes na ordem de entrega; as partes já todas cortadas vão primeiro),
 *     o tecido e os perfis em PARALELO (cada setor de corte com a sua fila), e a montagem de uma parte só começa com o corte dela
 *     concluído:  fim(S, k) = max(fim(S, k−1), fim(anterior(S), k)) + falta(S, k) ÷ ritmo(S);
 *   · o RITMO de cada setor: a capacidade cadastrada (`pcp_setores.capacidade_dia`, Planejamento de carga) › senão o ritmo
 *     OBSERVADO — a MEDIANA das peças concluídas por dia útil no setor nos últimos 10 dias úteis com atividade (a bipagem; a baixa
 *     do Já cortado, lançada de uma vez, fica fora) › senão "sem ritmo" (a data não sai — cadastre a capacidade);
 *   · supõe o setor só neste pedido (sem os outros pedidos da fila).
 * A rodada (ou parte) já concluída mostra a data REAL (a da última etapa / embalagem).
 */
import { avaliadorDoCorte, oQueAPecaCorta, oQueOSetorCorta } from './producao.js';
import { rodadasDoPlano } from './sequencia-plano.js';
import { setoresDaBaixa } from './corte-feito.js';
// 15/12/2026 (2026.12.15b, 2ª parte) — o caminho de cada peça até a Embalagem: a MESMA regra da baixa manual da embalagem
import { contextoDoCaminho, caminhoDaPeca } from './caminho-producao.js';

export const FUSO_DA_FABRICA = 'America/Sao_Paulo';
/** quantos dias úteis com atividade entram na mediana do ritmo observado */
export const DIAS_DO_RITMO = 10;
/** até quantos dias corridos para trás o ritmo é procurado (a consulta ao banco usa o mesmo) */
export const JANELA_DO_RITMO_DIAS = 120;
const DIAS_UTEIS_PADRAO = [1, 2, 3, 4, 5];

// ── datas (texto 'AAAA-MM-DD', sem hora: o dia de calendário da fábrica) ─────────────────────────────────
const deIso = (s) => { const [a, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const iso = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const somarDias = (s, n) => { const d = deIso(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const ehIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const diasDe = (dias) => new Set((Array.isArray(dias) && dias.length ? dias : DIAS_UTEIS_PADRAO).map(Number));

/** o dia de HOJE (ou do instante `agora`) no fuso da fábrica, 'AAAA-MM-DD' */
export function diaNoFuso(agora = new Date(), fuso = FUSO_DA_FABRICA) {
  const d = agora instanceof Date ? agora : new Date(agora);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export const ehDiaUtil = (s, dias) => diasDe(dias).has(deIso(s).getUTCDay());
/** o 1º dia útil a partir de `s` (o próprio, se for útil) */
export function primeiroDiaUtil(s, dias) {
  let x = s;
  for (let i = 0; i < 14 && !ehDiaUtil(x, dias); i += 1) x = somarDias(x, 1);
  return x;
}
/** o n-ésimo dia útil contando de `inicio` (n = 1 → o 1º dia útil a partir de `inicio`) */
export function enesimoDiaUtil(inicio, n, dias) {
  let x = primeiroDiaUtil(inicio, dias);
  for (let i = 1; i < Math.max(1, n); i += 1) x = primeiroDiaUtil(somarDias(x, 1), dias);
  return x;
}
/** quantos dias úteis d com a < d ≤ b (0 quando b ≤ a) */
export function diasUteisEntre(a, b, dias) {
  if (!ehIso(a) || !ehIso(b) || b <= a) return 0;
  let n = 0;
  for (let x = somarDias(a, 1); x <= b; x = somarDias(x, 1)) if (ehDiaUtil(x, dias)) n += 1;
  return n;
}
/** a mediana (média dos dois do meio, quando a quantidade é par) */
export function mediana(nums) {
  const v = (nums || []).map(Number).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * O RITMO OBSERVADO de um setor: a MEDIANA das peças concluídas por dia útil nos últimos `n` dias úteis COM ATIVIDADE, antes de
 * hoje (o dia de hoje ainda não acabou). `porDia` já vem SEM a baixa do Já cortado (`fim_manual`): lançada de uma vez, ela
 * inflaria o ritmo — e a mediana segura um dia fora do comum.
 * @param porDia [{ dia: 'AAAA-MM-DD', n }]
 * @returns { pecas_dia, dias, de, ate } | null
 */
export function ritmoObservado(porDia, { diasUteis = DIAS_UTEIS_PADRAO, n = DIAS_DO_RITMO, hoje = null } = {}) {
  const uteis = (porDia || []).filter((x) => x && ehIso(x.dia) && Number(x.n) > 0 && ehDiaUtil(x.dia, diasUteis) && (!hoje || x.dia < hoje))
    .sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, n);
  if (!uteis.length) return null;
  return { pecas_dia: mediana(uteis.map((x) => Number(x.n))), dias: uteis.length, de: uteis[uteis.length - 1].dia, ate: uteis[0].dia };
}
/** o RITMO de um setor: a capacidade cadastrada › o observado › nenhum */
export function ritmoDoSetor({ capacidade = null, porDia = [], diasUteis = DIAS_UTEIS_PADRAO, hoje = null } = {}) {
  const cap = Number(capacidade);
  if (capacidade != null && capacidade !== '' && Number.isFinite(cap) && cap > 0) return { pecas_dia: cap, origem: 'cadastro' };
  const o = ritmoObservado(porDia, { diasUteis, hoje });
  return o ? { ...o, origem: 'observado' } : { pecas_dia: null, origem: null };
}

/**
 * OS SETORES DO FLUXO do pedido: os de CORTE (o que cada um corta) e os de DEPOIS do corte por onde as peças passam, na ordem do
 * cadastro — o CAMINHO de cada peça até a Embalagem (`caminho-producao.js`: com a Embalagem no roteiro, o roteiro; sem ela, os
 * setores da fábrica que não são de corte, até a Embalagem — Montagem → Fechamento → Embalagem). `suposto` = alguma peça tem
 * roteiro que não chega à Embalagem (só com os setores de corte — o cadastro de produção em 04/12): a previsão SUPÕE os setores da
 * fábrica para ela, e diz.
 * @param setores  [{ id, nome, ordem, ordem_corte, final? }] ativos · fila  [{ roteiro }] (as peças do pedido) · setoresCorte  o parâmetro
 */
export function fluxoDoPedido(setores, fila, setoresCorte = null) {
  const ctx = contextoDoCaminho(setores, { setoresCorte });
  const usados = new Set();
  let suposto = false;
  for (const p of fila || []) {
    const c = caminhoDaPeca({ roteiro: p && p.roteiro }, ctx);
    for (const sid of c.depois) usados.add(sid);
    if (c.pelo === 'suposto') suposto = true;
  }
  return {
    corte: ctx.st.ids.map((sid, i) => ({ id: sid, nome: ctx.st.nomes[i], corta: oQueOSetorCorta(ctx.st.nomes[i]) })),
    depois: ctx.ordem.filter((s) => usados.has(Number(s.id))).map((s) => ({ id: Number(s.id), nome: s.nome })),
    suposto,
  };
}

/**
 * AS UNIDADES da previsão, na ordem do trabalho: as partes já todas cortadas (fora das rodadas) primeiro, depois as RODADAS do papel
 * (o nº de `numeracaoDasRodadas` — só o que falta) com as partes que cada uma libera; no pedido cortado inteiro (sem rodadas), uma
 * unidade por parte, na ordem de entrega, e o corte do pedido inteiro na 1ª.
 * Por unidade e por setor: `falta` (peças que ainda não passaram), `tem` (peças que passam por ele) e `real` (a data da última
 * etapa, quando todas passaram); `pronta_real` = a data da última embalagem quando todas as peças das partes estão embaladas.
 * Depois do corte, cada peça conta nos setores do CAMINHO dela até a Embalagem (`caminho-producao.js` — o mesmo da baixa da
 * embalagem). 15/12/2026 (2ª parte) — e as CONTAGENS DO QUE FALTA (`contagens`): por parte, por rodada e no total, as MESMAS
 * etapas — cortar o tecido, cortar os perfis (cada peça uma vez, quando a fábrica tem setor que corte aquilo) e cada setor de
 * depois do corte (montar, fechar, embalar…).
 * @param o.doc  o lote · o.fila  as peças com as etapas · o.setores · o.setoresCorte · o.fuso  (o.fluxo: não é mais preciso)
 */
export function unidadesDoLote({ doc, fila = [], setores = [], setoresCorte = null, fuso = FUSO_DA_FABRICA } = {}) {
  const d = doc || {};
  const av = avaliadorDoCorte(setores, { setoresCorte });
  const st = setoresDaBaixa(setores, setoresCorte);
  const ctx = contextoDoCaminho(setores, { setoresCorte });
  const viva = new Map((fila || []).map((p) => [Number(p.id), p]));
  const rodadas = rodadasDoPlano(d);
  const porRodadas = rodadas.length > 0;
  const nums = new Map(rodadas.map((r, i) => [Number(r.n), i + 1])); // n interno → nº do papel (na ordem do papel)
  const partes = d.partes || [];
  const unidades = [];
  const nova = (chave, rotulo, rodada, nomes) => { const u = { chave, rotulo, rodada, partes: nomes, falta: {}, tem: {}, real: {}, depende: {}, embaladas: 0, pecas: 0, pronta_real: null, cfalta: {}, ctem: {} }; unidades.push(u); return u; };
  let ja = null; // a unidade das partes já todas cortadas
  const daRodada = new Map();
  if (porRodadas) {
    const jaCortadas = partes.filter((pt) => pt.cortada_na_rodada == null || !nums.has(Number(pt.cortada_na_rodada))).map((pt) => pt.parte);
    if (jaCortadas.length) ja = nova('ja', 'Já cortadas', null, jaCortadas);
    for (const r of rodadas) daRodada.set(Number(r.n), nova(`r${r.n}`, `Rodada ${nums.get(Number(r.n))}`, nums.get(Number(r.n)), (r.libera || []).slice()));
  } else {
    for (const pt of partes) daRodada.set(pt.parte, nova(`p|${pt.parte}`, pt.parte, null, [pt.parte]));
  }
  const primeira = unidades.find((u) => u.chave !== 'ja') || unidades[0] || null;
  // a unidade do CORTE de uma peça: a rodada do rolo do tecido / da última barra dela (rodada sem nº = a 1ª do papel); sem rodadas, a 1ª
  const unidadeDoCorte = (n) => (porRodadas ? (daRodada.get(Number(n)) || primeira) : primeira);
  // a unidade de DEPOIS do corte de uma parte: a rodada que a libera (ou "já cortadas"); sem rodadas, a da parte
  const unidadeDaParte = new Map(partes.map((pt) => [pt.parte, porRodadas
    ? (pt.cortada_na_rodada != null && daRodada.has(Number(pt.cortada_na_rodada)) ? daRodada.get(Number(pt.cortada_na_rodada)) : (ja || primeira))
    : daRodada.get(pt.parte)]));
  const rodadaDosPerfis = new Map();
  for (const x of d.perfis || []) for (const b of x.barras || []) for (const c of b.cortes || []) {
    if (b.rodada == null) continue;
    rodadaDosPerfis.set(Number(c.id), Math.max(rodadaDosPerfis.get(Number(c.id)) || 0, Number(b.rodada)));
  }
  const rodadaDaParte = new Map(partes.map((pt) => [pt.parte, pt.rodada]));
  const fimDe = (etapas, sid) => { const e = (etapas || []).find((y) => Number(y.setor_id) === Number(sid) && y.fim); return e ? diaNoFuso(e.fim, fuso) : null; };
  const conta = (u, sid, feito, data) => {
    if (!u) return;
    u.tem[sid] = (u.tem[sid] || 0) + 1;
    if (!feito) { u.falta[sid] = (u.falta[sid] || 0) + 1; return; }
    if (data && (!u.real[sid] || data > u.real[sid])) u.real[sid] = data;
  };
  // as CONTAGENS DO QUE FALTA (por parte e no total; por rodada, nas unidades): chave 'tecido' | 'perfis' | 's<setor>'
  const contador = () => ({ pecas: 0, falta: {}, tem: {} });
  const total = contador();
  const porParte = new Map(partes.map((pt) => [pt.parte, contador()]));
  const somar = (c, k, falta) => { if (!c) return; c.tem[k] = (c.tem[k] || 0) + 1; if (falta) c.falta[k] = (c.falta[k] || 0) + 1; };
  for (const p of d.pecas || []) {
    const v = viva.get(Number(p.id));
    if (!v) continue;
    const precisa = oQueAPecaCorta(p) || { tecido: true, perfis: true };
    const x = { embalada: !!v.conclusao, etapas: v.etapas || [], roteiro: v.roteiro || [], precisa };
    const caminho = caminhoDaPeca({ roteiro: v.roteiro, precisa }, ctx);
    if (!porParte.has(p.parte)) porParte.set(p.parte, contador());
    const cp = porParte.get(p.parte);
    total.pecas += 1; cp.pecas += 1;
    // o CORTE: cada coisa no(s) setor(es) em que ela é cortada (`setoresDaBaixa.daPeca` — o da baixa), na rodada do rolo / da barra
    const t = p.tecido || {};
    const rodada = {
      tecido: t.rodada != null ? t.rodada : rodadaDaParte.get(p.parte),
      perfis: rodadaDosPerfis.has(Number(p.id)) ? rodadaDosPerfis.get(Number(p.id)) : rodadaDaParte.get(p.parte),
    };
    // DEPOIS do corte: a unidade da parte da peça (a rodada que libera a parte)
    const u = unidadeDaParte.get(p.parte) || ja || primeira;
    for (const coisa of ['tecido', 'perfis']) {
      if (!precisa[coisa]) continue;
      const feito = x.embalada || av.estaCortada(x) || av.coisaCortada(x, coisa) === true;
      // o corte já FEITO numa rodada que não sai mais no papel (o já cortado) fica na linha da parte (a das "já cortadas")
      const naRodada = porRodadas && daRodada.has(Number(rodada[coisa]));
      // (sem rodadas: o corte é do pedido inteiro — tudo na 1ª unidade, que vale para todas as partes)
      const uc = porRodadas && feito && !naRodada && u ? u : unidadeDoCorte(rodada[coisa]);
      const sids = st.daPeca(v.roteiro, coisa);
      // "falta cortar o tecido / os perfis": cada peça UMA vez, quando a fábrica tem setor que corte aquilo para ela
      if (sids.length) {
        somar(total, coisa, !feito); somar(cp, coisa, !feito);
        if (uc) { uc.ctem[coisa] = (uc.ctem[coisa] || 0) + 1; if (!feito) uc.cfalta[coisa] = (uc.cfalta[coisa] || 0) + 1; }
      }
      for (const sid of sids) {
        const feitoS = feito || x.etapas.some((e) => Number(e.setor_id) === Number(sid) && e.fim);
        conta(uc, sid, feitoS, fimDe(x.etapas, sid));
        // a montagem da parte espera o corte que ainda falta das peças dela — na unidade de corte em que ele está
        if (!feitoS && u && uc) { if (!u.depende[sid]) u.depende[sid] = new Set(); u.depende[sid].add(uc.chave); }
      }
    }
    // DEPOIS do corte: os setores do CAMINHO da peça até a Embalagem (`caminhoDaPeca` — o roteiro com a Embalagem, ou os setores
    // da fábrica depois do corte); "falta montar / fechar / embalar" é a mesma conta. A EMBALAGEM só está feita com a BAIXA da peça
    // (a conclusão — a mesma coluna "Embaladas" e a mesma conta da expedição): o fim da Embalagem na bipagem sem a baixa (status do
    // setor que não é "final") ainda falta — é a baixa da embalagem pelo Lote que completa
    const feitoDepois = (sid) => x.embalada || (!(ctx.embalagem && Number(ctx.embalagem.id) === Number(sid))
      && x.etapas.some((e) => Number(e.setor_id) === Number(sid) && e.fim));
    for (const sid of caminho.depois) {
      const feitoS = feitoDepois(sid);
      somar(total, `s${sid}`, !feitoS); somar(cp, `s${sid}`, !feitoS);
    }
    if (!u) continue;
    u.pecas += 1;
    if (x.embalada) u.embaladas += 1;
    for (const sid of caminho.depois) {
      const feitoS = feitoDepois(sid);
      conta(u, sid, feitoS, fimDe(x.etapas, sid) || (x.embalada ? diaNoFuso(`${v.conclusao}T12:00:00Z`, fuso) : null));
    }
    if (x.embalada && v.conclusao) { const dia = String(v.conclusao).slice(0, 10); if (!u.pronta_real || dia > u.pronta_real) u.pronta_real = dia; }
  }
  for (const u of unidades) if (!(u.pecas > 0 && u.embaladas === u.pecas)) u.pronta_real = null;
  // as etapas por onde as peças do pedido passam: cortar o tecido, cortar os perfis e os setores de depois do corte (na ordem)
  const etapas = [];
  for (const coisa of ['tecido', 'perfis']) if (total.tem[coisa]) etapas.push({ chave: coisa, tipo: 'corte', coisa });
  for (const s of ctx.ordem) {
    const sid = Number(s.id);
    if (total.tem[`s${sid}`]) etapas.push({ chave: `s${sid}`, tipo: 'setor', setor_id: sid, setor: s.nome, ...(ctx.embalagem && ctx.embalagem.id === sid ? { embalagem: true } : {}) });
  }
  const fechar = (c, falta, tem) => ({
    falta: Object.fromEntries(etapas.map((e) => [e.chave, Number(falta[e.chave]) || 0])),
    tem: Object.fromEntries(etapas.map((e) => [e.chave, Number(tem[e.chave]) || 0])),
  });
  const daUnidade = (u, qual) => {
    const o = {};
    for (const e of etapas) o[e.chave] = e.tipo === 'corte' ? u[qual === 'falta' ? 'cfalta' : 'ctem'][e.chave] : u[qual][e.setor_id];
    return o;
  };
  const contagens = {
    etapas,
    total: { pecas: total.pecas, ...fechar(total, total.falta, total.tem) },
    partes: partes.map((pt) => { const c = porParte.get(pt.parte) || contador(); return { parte: pt.parte, pecas: c.pecas, ...fechar(c, c.falta, c.tem) }; }),
    // por RODADA (as linhas da previsão): o corte na rodada do rolo / da barra; o depois na rodada que libera a parte
    rodadas: porRodadas ? unidades.map((u) => ({ chave: u.chave, rotulo: u.rotulo, rodada: u.rodada, partes: u.partes, ...fechar(u, daUnidade(u, 'falta'), daUnidade(u, 'tem')) })) : [],
  };
  return { unidades, modo: porRodadas ? 'rodadas' : 'pedido', contagens };
}

/**
 * A PREVISÃO rodada a rodada.
 * @param o.unidades  (`unidadesDoLote`) · o.fluxo (`fluxoDoPedido`) · o.ritmos { [setor_id]: { pecas_dia, origem } }
 * @param o.hoje 'AAAA-MM-DD' · o.diasUteis · o.entrega 'AAAA-MM-DD' (a prometida do pedido) · o.modo 'rodadas' | 'pedido'
 * @returns { inicio, linhas: [{ chave, rotulo, rodada, partes, tecido, perfis, setores[], pronta, entrega }] }
 *   cada data: { data: 'AAAA-MM-DD' | null, feito: bool, sem_ritmo: bool, falta } (null = a unidade não passa por ali)
 */
export function preverConclusao({ unidades = [], fluxo = { corte: [], depois: [] }, ritmos = {}, hoje, diasUteis = DIAS_UTEIS_PADRAO, entrega = null, modo = 'rodadas' } = {}) {
  const inicio = primeiroDiaUtil(hoje, diasUteis);
  const dataDe = (t) => (t === Infinity ? null : enesimoDiaUtil(inicio, Math.max(1, Math.ceil(t - 1e-9)), diasUteis));
  const ritmo = (sid) => { const r = ritmos[sid] || ritmos[String(sid)]; return r && Number(r.pecas_dia) > 0 ? Number(r.pecas_dia) : null; };
  const livre = {}; // setor → quando ele fica livre (em dias úteis desde o começo de hoje)

  // ── 1ª passada: o CORTE — cada setor de corte com a sua fila, na ordem das unidades (o tecido e os perfis em paralelo)
  const fimDoCorte = {}; // setor → { chave da unidade → quando o corte dela termina naquele setor }
  const corteDe = new Map(); // chave → { tecido, perfis } (o que a linha mostra)
  for (const u of unidades) {
    const porCoisa = { tecido: [], perfis: [] };
    for (const s of fluxo.corte || []) {
      const sid = s.id;
      const falta = Number(u.falta[sid]) || 0;
      if (falta > 0) { const r = ritmo(sid); livre[sid] = r ? (livre[sid] || 0) + falta / r : Infinity; }
      if (!fimDoCorte[sid]) fimDoCorte[sid] = {};
      fimDoCorte[sid][u.chave] = falta > 0 ? livre[sid] : 0;
      if ((Number(u.tem[sid]) || 0) > 0) {
        const c = falta > 0
          ? { data: dataDe(livre[sid]), feito: false, sem_ritmo: livre[sid] === Infinity, falta, t: livre[sid] }
          : { data: u.real[sid] || null, feito: true, sem_ritmo: false, falta: 0, t: 0 };
        for (const coisa of ['tecido', 'perfis']) if (s.corta === 'tudo' || s.corta === coisa) porCoisa[coisa].push(c);
      }
    }
    const juntar = (lista) => {
      if (!lista.length) return null;
      if (lista.some((c) => c.sem_ritmo)) return { data: null, feito: false, sem_ritmo: true, falta: lista.reduce((n, c) => n + c.falta, 0) };
      const abertas = lista.filter((c) => !c.feito);
      if (!abertas.length) { const ds = lista.map((c) => c.data).filter(Boolean).sort(); return { data: ds.length ? ds[ds.length - 1] : null, feito: true, sem_ritmo: false, falta: 0 }; }
      return { data: dataDe(Math.max(...abertas.map((c) => c.t))), feito: false, sem_ritmo: false, falta: abertas.reduce((n, c) => n + c.falta, 0) };
    };
    corteDe.set(u.chave, { tecido: juntar(porCoisa.tecido), perfis: juntar(porCoisa.perfis) });
  }
  // sem rodadas (o pedido cortado inteiro): o corte é um só e vale para todas as partes
  if (modo === 'pedido' && unidades.length) {
    const tudo = corteDe.get(unidades[0].chave);
    for (const u of unidades) corteDe.set(u.chave, tudo);
  }

  // ── 2ª passada: DEPOIS do corte — setor a setor, cada um com a sua fila; a parte começa quando o corte DELA terminou
  const linhas = [];
  for (const u of unidades) {
    let ant = 0; // o corte que ainda falta das peças da unidade (onde quer que ele esteja)
    for (const [sid, chaves] of Object.entries(u.depende || {})) for (const k of chaves) ant = Math.max(ant, (fimDoCorte[sid] && fimDoCorte[sid][k]) || 0);
    let semRitmo = ant === Infinity;
    const setores = [];
    for (const s of fluxo.depois || []) {
      const sid = s.id;
      const tem = Number(u.tem[sid]) || 0;
      if (!tem) { setores.push({ id: sid, nome: s.nome, data: null, feito: false, sem_ritmo: false, falta: 0, nao_passa: true }); continue; }
      const falta = Number(u.falta[sid]) || 0;
      if (!falta) { setores.push({ id: sid, nome: s.nome, data: u.real[sid] || null, feito: true, sem_ritmo: false, falta: 0 }); continue; }
      const r = ritmo(sid);
      if (!r || ant === Infinity) { semRitmo = true; ant = Infinity; livre[sid] = Infinity; setores.push({ id: sid, nome: s.nome, data: null, feito: false, sem_ritmo: true, falta }); continue; }
      livre[sid] = Math.max(livre[sid] || 0, ant) + falta / r;
      ant = livre[sid];
      setores.push({ id: sid, nome: s.nome, data: dataDe(ant), feito: false, sem_ritmo: false, falta });
    }
    // a PARTE PRONTA (embalada): a última embalagem (real) ou o fim do último setor que as peças dela fazem
    let pronta = null;
    if (u.partes.length && u.pecas > 0) {
      if (u.pronta_real) pronta = { data: u.pronta_real, feito: true, sem_ritmo: false };
      else {
        const ult = [...setores].reverse().find((x) => !x.nao_passa);
        pronta = ult ? { data: ult.data, feito: ult.feito, sem_ritmo: !!ult.sem_ritmo || semRitmo } : null;
      }
    }
    // a ENTREGA prometida do pedido × a parte pronta: no prazo (com N dias úteis de folga) ou atrasa N dias úteis
    let ent = null;
    if (entrega && pronta && u.partes.length) {
      if (pronta.data) {
        const atrasa = pronta.data > entrega;
        ent = { data: entrega, situacao: atrasa ? 'atrasa' : 'no_prazo', dias: atrasa ? diasUteisEntre(entrega, pronta.data, diasUteis) : diasUteisEntre(pronta.data, entrega, diasUteis) };
      } else ent = { data: entrega, situacao: null, dias: null };
    }
    const c = corteDe.get(u.chave) || {};
    linhas.push({ chave: u.chave, rotulo: u.rotulo, rodada: u.rodada, partes: u.partes, pecas: u.pecas, tecido: c.tecido || null, perfis: c.perfis || null, setores, pronta, entrega: ent });
  }
  return { inicio, linhas };
}
