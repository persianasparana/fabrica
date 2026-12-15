/**
 * PRÓXIMO CORTE — PARA CASAR AS PEÇAS (15/12/2026). Parte PURA (sem banco; testes em `test/proximo-corte.test.mjs`).
 *
 * Pedido do cliente (15/12), na Visão geral do Lote de produção do PED-2026/0025: *"me indique os próximos tecidos que eu deveria
 * cortar e os próximos perfis para casar mais as peças"*.
 *
 *   · CASADA = a peça com o tecido E os perfis cortados — pronta para montar. É a MESMA regra da montagem liberada
 *     (`avaliadorDoCorte` em `producao.js`: as etapas dos setores de corte, pela bipagem ou pela baixa do Já cortado);
 *   · ESPERANDO O PAR = cortada de um lado só (só o tecido, ou só os perfis);
 *   · o AGORA de cada posto é o PRIMEIRO item que falta NA ORDEM DO PAPEL — a mesma travessia dos documentos e das etiquetas
 *     (`sequencia-plano.js`): tecido = rodada → largura do rolo → rolo; perfis = rodada → grupo de barras do rolo do tecido (perfis
 *     casados) → perfil → nº das barras (sem casar: perfil a perfil). Nenhuma outra ordem é inventada aqui: o quadro só diz por
 *     onde continuar e quantas peças cada item CASA;
 *   · CASA N = as peças que ficam prontas para montar quando aquele item é cortado (o outro lado delas já está cortado, ou a peça
 *     não tem o outro lado). Nos perfis, a peça só "casa" no item que fecha a ÚLTIMA barra dela (contando os itens de cima).
 *
 * Um item já cortado (faixa/barra travada no plano, marcado na baixa do Já cortado desta versão, ou com todas as peças cortadas
 * pelas etapas) não aparece: o AGORA é o primeiro que ainda tem peça por cortar.
 */
import { avaliadorDoCorte, oQueAPecaCorta, numeracaoDasRodadas, chaveDoRolo } from './producao.js';
import { rodadasDoPlano, nomeDoTecido } from './sequencia-plano.js';
import { chaveMaterial } from './estrutura-peca.js';

const txt = (v) => String(v == null ? '' : v).trim();
/** quantos itens seguem o AGORA em cada coluna */
export const SEGUINTES = 3;
/** quantos lugares o "esperando o par" lista (o resto vira "e mais…") */
export const LUGARES = 6;

/**
 * O que cada peça do lote tem CORTADO agora, pela regra da montagem liberada.
 * @param doc   o lote (`montarProducao`, ou o retrato emitido com o andamento de agora)
 * @param fila  as peças da fila (`filaDoPedido`): [{ id, conclusao, etapas, roteiro }]
 * @returns Map(id → { id, parte, tecido: true|false|null, perfis: true|false|null, casada, precisa: {tecido, perfis} })
 *          (null = a peça não tem aquilo para cortar); só as peças que ainda estão na fila
 */
export function corteDasPecas(doc, fila, setores, setoresCorte = null) {
  const av = avaliadorDoCorte(setores, { setoresCorte });
  const viva = new Map((fila || []).map((p) => [Number(p.id), p]));
  const out = new Map();
  for (const p of (doc && doc.pecas) || []) {
    const v = viva.get(Number(p.id));
    if (!v) continue; // saiu da fila depois da emissão
    const precisa = oQueAPecaCorta(p) || { tecido: true, perfis: true };
    const x = { embalada: !!v.conclusao, etapas: Array.isArray(v.etapas) ? v.etapas : [], roteiro: Array.isArray(v.roteiro) ? v.roteiro : [], precisa };
    const casada = av.corte.ids.length ? av.estaCortada(x) : false;
    out.set(Number(p.id), {
      id: Number(p.id), parte: p.parte, precisa,
      tecido: precisa.tecido ? (casada ? true : av.coisaCortada(x, 'tecido') === true) : null,
      perfis: precisa.perfis ? (casada ? true : av.coisaCortada(x, 'perfis') === true) : null,
      casada,
    });
  }
  return out;
}

/** as contas de um conjunto de peças: tecido e perfis cortados, casadas e esperando o par */
function contar(lista) {
  const c = { pecas: lista.length, tecido: { precisa: 0, cortadas: 0 }, perfis: { precisa: 0, cortadas: 0 }, casadas: 0, esperando_tecido: 0, esperando_perfis: 0 };
  let t2 = 0; let p2 = 0; // só as peças que têm os DOIS lados: é entre elas que um lado fica "à frente" do outro
  for (const s of lista) {
    if (s.tecido !== null) { c.tecido.precisa += 1; if (s.tecido) c.tecido.cortadas += 1; }
    if (s.perfis !== null) { c.perfis.precisa += 1; if (s.perfis) c.perfis.cortadas += 1; }
    if (s.casada) c.casadas += 1;
    else if (s.perfis === true && s.tecido === false) c.esperando_tecido += 1;
    else if (s.tecido === true && s.perfis === false) c.esperando_perfis += 1;
    if (s.tecido !== null && s.perfis !== null) { if (s.tecido) t2 += 1; if (s.perfis) p2 += 1; }
  }
  const dif = t2 - p2;
  c.a_frente = { lado: dif > 0 ? 'tecido' : (dif < 0 ? 'perfis' : null), pecas: Math.abs(dif) };
  return c;
}

/**
 * O QUADRO "Próximo corte — para casar as peças".
 * @param o.doc         o lote (com `pecas`, `partes`, `rodadas`, `sequencia`, `tecido`, `tecido_fora_do_plano`, `perfis`, `perfis_casados`)
 * @param o.fila        as peças da fila com as etapas de agora
 * @param o.setores     os setores ativos · o.setoresCorte  o parâmetro `setores_de_corte`
 * @param o.corteFeito  a situação da baixa do corte (`situacaoDaBaixa`) — só vale com `marcasValem` (a versão em vigor, sem ao vivo)
 * @returns { total, partes[], tecido: { agora, seguintes[], restam }, perfis: { agora, seguintes[], restam, agrupado },
 *            esperando: { tecido: { pecas, onde[] }, perfis: { pecas, onde[] } } }
 */
export function proximoCorte({ doc, fila = [], setores = [], setoresCorte = null, corteFeito = null, marcasValem = false, seguintes = SEGUINTES } = {}) {
  const d = doc || {};
  const st = corteDasPecas(d, fila, setores, setoresCorte);
  const sit = (id) => st.get(Number(id)) || null;
  const num = numeracaoDasRodadas(d.rodadas);
  const rodadas = rodadasDoPlano(d); // vazio = pedido cortado inteiro (sem rodadas)
  const nDaRodada = (n) => (n == null ? null : (num.has(Number(n)) ? num.get(Number(n)) : null));

  // ── as MARCAS da baixa desta versão (rolos e barras marcados como cortados — `PUT /pedido/producao/corte-feito`)
  const cf = marcasValem && corteFeito ? corteFeito : null;
  const rodadasMarcadas = {
    tecido: new Set(((cf && cf.marcas && cf.marcas.tecido && cf.marcas.tecido.rodadas) || []).map(Number)),
    perfis: new Set(((cf && cf.marcas && cf.marcas.perfis && cf.marcas.perfis.rodadas) || []).map(Number)),
  };
  const rolosMarcados = new Set(((cf && cf.rolos) || []).filter((r) => r && r.marcado).map((r) => String(r.chave)));
  const barrasMarcadas = new Map(((cf && cf.perfis) || []).map((x) => [chaveMaterial(x.perfil), new Set((x.marcadas || []).map(Number))]));

  const tecidoFalta = (id) => { const s = sit(id); return !!(s && s.tecido === false); };
  const perfisFalta = (id) => { const s = sit(id); return !!(s && s.perfis === false); };
  const outroLadoOk = (id, lado) => { const s = sit(id); return !!(s && (lado === 'perfis' ? s.perfis !== false : s.tecido !== false)); };

  // ── CORTE DO TECIDO — os itens (rolos) na ordem do papel, com as peças que ainda faltam cortar
  const larguras = (d.tecido || []).flatMap((t) => (t.larguras || []).map((l) => ({ t, l })));
  const variosTecidos = (d.tecido || []).length > 1;
  const pecaPorId = new Map((d.pecas || []).map((p) => [Number(p.id), p]));
  const itensTecido = [];
  const roloDoItem = (t, l, r, faixas, rodadaN) => {
    const chave = chaveDoRolo(l, r, t);
    const todas = faixas.flatMap((f) => (f.pecas || []).map((x) => Number(x.id))).filter((id) => sit(id));
    const travado = faixas.length > 0 && faixas.every((f) => f.travada === true);
    const marcado = rolosMarcados.has(chave) || (r.rodada != null && rodadasMarcadas.tecido.has(Number(r.rodada)));
    if (travado || marcado || !todas.length || todas.every((id) => !tecidoFalta(id))) return;
    const abertas = faixas.filter((f) => f.travada !== true && (f.pecas || []).some((x) => tecidoFalta(x.id)));
    const ids = abertas.flatMap((f) => (f.pecas || []).map((x) => Number(x.id))).filter((id) => tecidoFalta(id));
    if (!ids.length) return;
    itensTecido.push({
      tipo: 'rolo', rodada: nDaRodada(rodadaN), tecido: variosTecidos ? nomeDoTecido(t) : null,
      largura_m: Number(l.largura_rolo) || null, rolo_n: r.n != null ? Number(r.n) : null,
      codigo: r.estoque && txt(r.estoque.codigo) ? txt(r.estoque.codigo) : null, a_comprar: !!r.a_comprar,
      faixas: abertas.length, pecas: ids.length, ids,
    });
  };
  const foraDoItem = (lista, rodadaN) => {
    const ids = lista.map((p) => Number(p.id)).filter((id) => tecidoFalta(id));
    if (ids.length) itensTecido.push({ tipo: 'fora', rodada: nDaRodada(rodadaN), pecas: ids.length, ids });
  };
  const fora = (d.tecido_fora_do_plano || []).map((id) => pecaPorId.get(Number(id))).filter(Boolean);
  if (rodadas.length) {
    const rodadaDaParte = new Map((d.partes || []).map((pt) => [pt.parte, pt.rodada]));
    for (const r of rodadas) {
      for (const { t, l } of larguras) {
        if (l.rolo_a_rolo) { for (const rolo of (l.rolos || []).filter((x) => x.rodada === r.n)) roloDoItem(t, l, rolo, rolo.faixas || [], r.n); } else {
          for (const rolo of l.rolos || []) {
            const fs = (rolo.faixas || []).filter((f) => f.rodada === r.n);
            if (fs.length) roloDoItem(t, l, rolo, fs, r.n);
          }
        }
      }
      foraDoItem(fora.filter((p) => rodadaDaParte.get(p.parte) === r.n), r.n);
    }
  } else {
    for (const { t, l } of larguras) for (const rolo of l.rolos || []) roloDoItem(t, l, rolo, rolo.faixas || [], null);
    foraDoItem(fora, null);
  }
  for (const it of itensTecido) it.casa = it.ids.filter((id) => outroLadoOk(id, 'perfis')).length;

  // ── CORTE DOS PERFIS — as barras que faltam, agrupadas como o papel: perfis casados = o grupo do rolo do tecido (todos os perfis
  // até a mesma divisória); sem casar = perfil a perfil
  const casados = (d.perfis || []).some((x) => (x.barras || []).some((b) => b.tecido && b.tecido.chave));
  const ordemDosGrupos = new Map(((d.perfis_casados && d.perfis_casados.grupos) || []).map((g, i) => [String(g.chave), i]));
  const barraCortada = (x, b) => b.travada === true
    || (barrasMarcadas.get(chaveMaterial(x.perfil)) || new Set()).has(Number(b.n))
    || (b.rodada != null && rodadasMarcadas.perfis.has(Number(b.rodada)))
    || ((b.cortes || []).length > 0 && (b.cortes || []).every((c) => !perfisFalta(c.id)));
  const pendentes = new Map(); // id da peça → as barras dela que faltam ("perfil#n")
  for (const x of d.perfis || []) for (const b of x.barras || []) {
    if (barraCortada(x, b)) continue;
    for (const c of b.cortes || []) {
      const id = Number(c.id);
      if (!perfisFalta(id)) continue;
      if (!pendentes.has(id)) pendentes.set(id, new Set());
      pendentes.get(id).add(`${chaveMaterial(x.perfil)}#${Number(b.n)}`);
    }
  }
  const itensPerfis = [];
  const juntar = (lista, rodadaN) => {
    // lista: [{ x, b }] na ordem do papel → itens (grupo do rolo ou perfil), cada um com o perfil e o nº das barras
    const grupos = new Map();
    for (const { x, b } of lista) {
      const k = casados && b.tecido && b.tecido.chave ? `g|${b.tecido.chave}` : `p|${chaveMaterial(x.perfil)}`;
      if (!grupos.has(k)) {
        grupos.set(k, {
          k, ordem: casados && b.tecido && b.tecido.chave && ordemDosGrupos.has(String(b.tecido.chave)) ? ordemDosGrupos.get(String(b.tecido.chave)) : Infinity,
          primeira: grupos.size, rotulo: casados && b.tecido && b.tecido.chave ? txt(b.tecido.rotulo) || 'rolo do tecido' : txt(x.perfil),
          tipo: casados && b.tecido && b.tecido.chave ? 'grupo' : 'perfil', perfis: new Map(),
          // o grupo das peças com o tecido JÁ cortado: o papel imprime a divisória sem "peças do"
          cortado: !!(casados && b.tecido && b.tecido.cortado),
        });
      }
      const g = grupos.get(k);
      if (!g.perfis.has(x.perfil)) g.perfis.set(x.perfil, []);
      g.perfis.get(x.perfil).push({ n: Number(b.n), b, x });
    }
    const ord = [...grupos.values()].sort((a, b) => (a.ordem - b.ordem) || (a.primeira - b.primeira));
    for (const g of ord) {
      const perfis = [...g.perfis.entries()].map(([perfil, bs]) => ({ perfil, barras: bs.map((y) => y.n) }));
      const chaves = new Set([...g.perfis.values()].flat().map((y) => `${chaveMaterial(y.x.perfil)}#${y.n}`));
      const ids = [...new Set([...g.perfis.values()].flat().flatMap((y) => (y.b.cortes || []).map((c) => Number(c.id))).filter((id) => perfisFalta(id)))];
      if (!ids.length) continue;
      itensPerfis.push({ tipo: g.tipo, rodada: nDaRodada(rodadaN), rotulo: g.rotulo, ...(g.cortado ? { cortado: true } : {}), perfis, barras: perfis.reduce((n, y) => n + y.barras.length, 0), pecas: ids.length, ids, chaves });
    }
  };
  if (rodadas.length) {
    for (const r of rodadas) {
      const lista = [];
      for (const y of r.perfis || []) {
        const x = (d.perfis || []).find((z) => z.perfil === y.perfil);
        if (!x) continue;
        for (const b of (x.barras || []).filter((z) => z.rodada === r.n && !barraCortada(x, z))) lista.push({ x, b });
      }
      juntar(lista, r.n);
    }
  } else {
    juntar((d.perfis || []).flatMap((x) => (x.barras || []).filter((b) => !barraCortada(x, b)).map((b) => ({ x, b }))), null);
  }
  // "casa N" nos perfis: a peça casa no item que fecha a ÚLTIMA barra que falta dela (os itens de cima contam como cortados), e só
  // se o tecido dela já está cortado (ou ela não tem tecido)
  const cobertas = new Set(); const fechadas = new Set();
  for (const it of itensPerfis) {
    for (const k of it.chaves) cobertas.add(k);
    const fecha = it.ids.filter((id) => !fechadas.has(id) && [...(pendentes.get(id) || [])].every((k) => cobertas.has(k)));
    for (const id of fecha) fechadas.add(id);
    it.casa = fecha.filter((id) => outroLadoOk(id, 'tecido')).length;
  }

  // ── ESPERANDO O PAR — quantas peças de cada lado e ONDE está o par delas (o item do papel)
  const ondeEsta = (itens, ids, rotulo) => {
    const porItem = new Map();
    let sem = 0;
    for (const id of ids) {
      const i = itens.findIndex((it) => it.ids.includes(id));
      if (i < 0) { sem += 1; continue; }
      porItem.set(i, (porItem.get(i) || 0) + 1);
    }
    const onde = [...porItem.entries()].sort((a, b) => a[0] - b[0]).map(([i, n]) => ({ ...rotulo(itens[i]), pecas: n }));
    return { onde: onde.slice(0, LUGARES), mais: Math.max(0, onde.length - LUGARES), sem_lugar: sem };
  };
  const todas = [...st.values()];
  const esperamTecido = todas.filter((s) => !s.casada && s.perfis === true && s.tecido === false).map((s) => s.id);
  const esperamPerfis = todas.filter((s) => !s.casada && s.tecido === true && s.perfis === false).map((s) => s.id);
  const resumoDoItemTecido = (it) => ({ rodada: it.rodada, tipo: it.tipo, largura_m: it.largura_m || null, rolo_n: it.rolo_n != null ? it.rolo_n : null, codigo: it.codigo || null, a_comprar: !!it.a_comprar, tecido: it.tecido || null });
  const resumoDoItemPerfis = (it) => ({ rodada: it.rodada, tipo: it.tipo, rotulo: it.rotulo, ...(it.cortado ? { cortado: true } : {}), perfis: it.perfis });

  // ── as CONTAS, por parte (na ordem de entrega, com a rodada que a libera) e no total
  const partes = (d.partes || []).map((pt) => {
    const ids = (pt.comodos || []).flatMap((c) => c.pecas || []).map(Number);
    return { parte: pt.parte, rodada: pt.cortada_na_rodada != null ? nDaRodada(pt.cortada_na_rodada) : null, ja_cortada: pt.cortada_na_rodada == null, ...contar(ids.map(sit).filter(Boolean)) };
  });

  // as peças que ainda faltam cortar de um lado e NÃO têm item a cortar no papel (fora do plano de corte, ou o papel já dá o rolo/a
  // barra como cortado sem a baixa da peça): o quadro diz isso em vez de "tudo cortado"
  const noPapelTecido = new Set(itensTecido.flatMap((it) => it.ids));
  const semPapelTecido = todas.filter((s) => s.tecido === false && !noPapelTecido.has(s.id)).length;
  const semPapelPerfis = todas.filter((s) => s.perfis === false && !pendentes.has(s.id)).length;
  const limpar = (it) => { const { ids, chaves, ...resto } = it; return resto; };
  const col = (itens) => ({ agora: itens.length ? limpar(itens[0]) : null, seguintes: itens.slice(1, 1 + seguintes).map(limpar) });
  return {
    total: contar(todas),
    partes,
    tecido: { ...col(itensTecido), restam: { itens: itensTecido.length, pecas: itensTecido.reduce((n, it) => n + it.pecas, 0), rolos: itensTecido.filter((it) => it.tipo === 'rolo').length }, sem_papel: semPapelTecido },
    perfis: { ...col(itensPerfis), agrupado: casados ? 'rolo' : 'perfil', restam: { itens: itensPerfis.length, barras: itensPerfis.reduce((n, it) => n + it.barras, 0), pecas: pendentes.size }, sem_papel: semPapelPerfis },
    esperando: {
      tecido: { pecas: esperamTecido.length, ...ondeEsta(itensTecido, esperamTecido, resumoDoItemTecido) },
      perfis: { pecas: esperamPerfis.length, ...ondeEsta(itensPerfis, esperamPerfis, resumoDoItemPerfis) },
    },
  };
}
