// 11/12/2026 — A BAIXA DO CORTE pelo Lote de produção (regra PURA; quem grava é `corte-feito-db.js`).
//
// Pedido do cliente (11/12): "tem corte de tecido e tem corte de perfil, preciso fazer isso em cada um, pois são setores
// diferentes; além do mais, na parte da montagem fica aparecendo «aguarda o corte» — como vou dar baixa no corte do tecido
// e do perfil?". O PCP marca o que JÁ FOI CORTADO, em separado no TECIDO e nos PERFIS:
//   · por RODADA — o documento de corte daquela rodada inteiro (o tecido: os rolos/faixas da rodada; os perfis: as barras);
//   · por PEÇA — o código da etiqueta (o tecido e/ou os perfis daquela peça).
// Gravar registra a etapa (início e fim) no SETOR DE CORTE de cada peça, como a bipagem faria — a montagem da parte libera
// quando o tecido e os perfis dela têm baixa (`andamentoDasPecas`) — e, na reemissão, o que foi cortado fica como está
// (`travadoDoPlano`). Desmarcar desfaz só a baixa feita AQUI (a bipada no setor fica).
//
// ⚠ A baixa NÃO segue a dependência do roteiro (`depende_de`): ela registra o que já aconteceu. (No cadastro de produção de
// 04/12 o roteiro das Estruturas de rolô tinha "Corte Perfil depende de Corte Tecido RL" e o inverso — a bipagem dos dois
// cortes ficava sempre recusada.)
import { setoresDeCorte, oQueOSetorCorta, oQueAPecaCorta, chaveDoRolo, rolosDoTecido } from './producao.js';
import { chaveMaterial } from './estrutura-peca.js';

export const COISAS = ['tecido', 'perfis'];

const ids = (x, max = 5000) => [...new Set((Array.isArray(x) ? x : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, max);
// 12/12/2026 — a baixa por ROLO do tecido (a chave do rolo — `producao.js chaveDoRolo`: o código do rolo do estoque, ou
// "<largura>|<nº>") e por BARRA de cada perfil ({ "<nome do perfil>": [nº da barra no plano em vigor] })
const rolosDe = (x) => [...new Set((Array.isArray(x) ? x : []).map((k) => String(k == null ? '' : k).trim().toUpperCase()).filter((k) => k && k.length <= 200))].slice(0, 300);
const barrasDe = (x) => {
  const out = {};
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  for (const [perfil, ns] of Object.entries(x).slice(0, 60)) {
    const k = String(perfil).trim().slice(0, 120);
    const v = ids(ns, 3000).sort((a, b) => a - b);
    if (k && v.length) out[k] = v;
  }
  return out;
};
/** a coisa com os campos dela: o tecido tem rolos; os perfis, barras */
const daCoisaLida = (c, x) => ({ rodadas: ids(x.rodadas, 200), pecas: ids(x.pecas), ...(c === 'tecido' ? { rolos: rolosDe(x.rolos) } : { barras: barrasDe(x.barras) }) });
// 14/12/2026 (R3-07) — o que o PCP LIBEROU ("marcou errado") do que já estava travado no plano em vigor (cortado antes da
// reemissão): a peça, o rolo ou a barra. Vale na versão em que foi gravado, como as marcas
const liberarLido = (c, x) => {
  const l = x && x.liberar && typeof x.liberar === 'object' && !Array.isArray(x.liberar) ? x.liberar : {};
  return { pecas: ids(l.pecas), ...(c === 'tecido' ? { rolos: rolosDe(l.rolos) } : { barras: barrasDe(l.barras) }) };
};
const comLiberar = (c, x) => ({ ...daCoisaLida(c, x), liberar: liberarLido(c, x) });

/**
 * As marcas gravadas (`pcp_pedido_info.corte_feito`) que valem: só as da versão EM VIGOR do plano. As de uma versão
 * anterior já entraram no plano (o que foi cortado ficou travado na reemissão) e as peças já têm a etapa registrada.
 * @returns { versao, por, em, tecido: { rodadas, pecas }, perfis: { rodadas, pecas } }
 */
export function marcasDaBaixa(gravado, versao) {
  const g = gravado && typeof gravado === 'object' && !Array.isArray(gravado) ? gravado : null;
  const vale = !!(g && versao != null && Number(g.versao) === Number(versao));
  const out = { versao: versao != null ? Number(versao) : null, por: vale ? (g.por || null) : null, em: vale ? (g.em || null) : null };
  for (const c of COISAS) {
    const x = vale && g[c] && typeof g[c] === 'object' ? g[c] : {};
    out[c] = comLiberar(c, x);
  }
  return out;
}

/**
 * 14/12/2026 (R3-04/R3-05) — o corpo da GRAVAÇÃO: a VERSÃO do plano que a tela mostrou e só as MUDANÇAS — `marcar` (o que
 * passou a estar cortado) e `desmarcar` (o que a tela mostrava marcado, ou travado, e não está cortado), cada um
 * `{ tecido: { rodadas, pecas, rolos }, perfis: { rodadas, pecas, barras } }`. O corpo antigo (o estado inteiro, sem versão)
 * não é mais aceito: a aba aberta antes desfaria o que outra gravou.
 * @returns { versao, marcar, desmarcar } ou { erro } (422) ou { antigo: true } (409 — recarregar a página)
 */
export function lerMudancasDaBaixa(corpo) {
  const b = corpo && typeof corpo === 'object' ? corpo : {};
  const temMudancas = b.marcar != null || b.desmarcar != null;
  if (!temMudancas && b.versao == null) return { antigo: true };
  const v = Number(b.versao);
  if (!Number.isInteger(v) || v <= 0) return { erro: 'Envie a versão do plano que a tela mostrou (versao) — recarregue a página.' };
  const out = { versao: v };
  for (const k of ['marcar', 'desmarcar']) {
    const x = b[k] == null ? {} : b[k];
    if (typeof x !== 'object' || Array.isArray(x)) return { erro: `${k} deve ser { tecido: {…}, perfis: {…} }` };
    const lido = lerMarcasDaBaixa(x);
    if (lido.erro) return { erro: `${k}: ${lido.erro}` };
    out[k] = lido.marcas;
  }
  return out;
}

/**
 * Aplica as MUDANÇAS às marcas gravadas na versão em vigor (`gravado` = `marcasDaBaixa`): marcar acrescenta (e tira da lista
 * de liberadas); desmarcar tira da marca — e, se não estava marcado mas está TRAVADO no plano em vigor (cortado antes da
 * reemissão), entra em `liberar` ("marcou errado"). O que outra tela gravou e esta não mexeu fica como está.
 * @param travados { tecido: { pecas: Set, rolos: Set }, perfis: { pecas: Set, barras: Map(chave do perfil → Set) } }
 */
export function aplicarMudancas(gravado, mud, travados = null) {
  const tv = travados || { tecido: { pecas: new Set(), rolos: new Set() }, perfis: { pecas: new Set(), barras: new Map() } };
  const out = {};
  const uniao = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  const menos = (a, b) => { const tira = new Set((b || []).map(String)); return (a || []).filter((x) => !tira.has(String(x))); };
  const num = (a) => a.map(Number).sort((x, y) => x - y);
  for (const c of COISAS) {
    const g = (gravado && gravado[c]) || { rodadas: [], pecas: [], liberar: {} };
    const ma = (mud.marcar && mud.marcar[c]) || {}; const de = (mud.desmarcar && mud.desmarcar[c]) || {};
    const gl = g.liberar || {};
    const novo = {
      rodadas: num(menos(uniao(g.rodadas, ma.rodadas), de.rodadas)),
      pecas: num(menos(uniao(g.pecas, ma.pecas), de.pecas)),
    };
    // desmarcar o que está TRAVADO no plano (cortado antes da reemissão) é liberar — esteja ou não nas marcas desta versão: a
    // ÚLTIMA ação do operador vale (14/12/2026, T1-R03: marcar de novo e desmarcar não deixava o travado como cortado)
    const libPecas = (de.pecas || []).filter((id) => tv[c].pecas.has(Number(id)));
    const lib = { pecas: num(menos(uniao(gl.pecas, libPecas), ma.pecas)) };
    if (c === 'tecido') {
      novo.rolos = menos(uniao(g.rolos, ma.rolos), de.rolos);
      const libRolos = (de.rolos || []).filter((k) => tv.tecido.rolos.has(k));
      lib.rolos = menos(uniao(gl.rolos, libRolos), ma.rolos);
    } else {
      const barras = {}; const libB = {};
      const perfis = new Set([...Object.keys(g.barras || {}), ...Object.keys(ma.barras || {}), ...Object.keys(de.barras || {}), ...Object.keys(gl.barras || {})]);
      for (const pf of perfis) {
        const tem = num(menos(uniao((g.barras || {})[pf], (ma.barras || {})[pf]), (de.barras || {})[pf]));
        if (tem.length) barras[pf] = tem;
        const trav = tv.perfis.barras.get(chaveMaterial(pf)) || new Set();
        const soltar = ((de.barras || {})[pf] || []).filter((n) => trav.has(Number(n)));
        const l = num(menos(uniao((gl.barras || {})[pf], soltar), (ma.barras || {})[pf]));
        if (l.length) libB[pf] = l;
      }
      novo.barras = barras; lib.barras = libB;
    }
    novo.liberar = lib;
    out[c] = novo;
  }
  return out;
}

/**
 * O que está TRAVADO (cortado antes da reemissão) no plano em vigor — o que `desmarcar` pode liberar: as peças com a faixa
 * travada (tecido) ou com corte cortado numa barra travada (perfis), os rolos com faixa travada e as barras travadas.
 */
export function travadosDoPlano(retrato) {
  const out = { tecido: { pecas: new Set(), rolos: new Set(), rodadas: new Set() }, perfis: { pecas: new Set(), barras: new Map(), rodadas: new Set() } };
  for (const t of (retrato && retrato.tecido) || []) for (const l of t.larguras || []) for (const r of l.rolos || []) for (const f of r.faixas || []) {
    if (f.travada !== true) continue;
    out.tecido.rolos.add(chaveDoRolo(l, r, t));
    const rod = l.rolo_a_rolo ? r.rodada : f.rodada;
    if (rod != null) out.tecido.rodadas.add(Number(rod));
    for (const x of f.pecas || []) out.tecido.pecas.add(Number(x.id));
  }
  for (const p of (retrato && retrato.pecas) || []) if (p.tecido && p.tecido.fora_do_plano === true && p.tecido.travado === true) out.tecido.pecas.add(Number(p.id));
  for (const x of (retrato && retrato.perfis) || []) for (const b of x.barras || []) {
    if (b.travada !== true) continue;
    const k = chaveMaterial(x.perfil);
    if (!out.perfis.barras.has(k)) out.perfis.barras.set(k, new Set());
    out.perfis.barras.get(k).add(Number(b.n));
    if (b.rodada != null) out.perfis.rodadas.add(Number(b.rodada));
    for (const c of b.cortes || []) out.perfis.pecas.add(Number(c.id));
  }
  return out;
}

/**
 * 14/12/2026 (T1-R03) — a RODADA desmarcada que tem rolo/barra TRAVADO no plano em vigor (cortado antes da reemissão): a rodada
 * não diz QUAIS deles não foram cortados. Não estava marcada nesta versão = `recusar` (422: desmarque os rolos/barras ou as peças);
 * estava = a marca sai e o travado de antes FICA (`avisar`).
 */
export function rodadasTravadasDesmarcadas(gravado, mud, travados) {
  const out = { recusar: [], avisar: [] };
  for (const c of COISAS) {
    const tv = (travados && travados[c] && travados[c].rodadas) || new Set();
    const marcadas = new Set(((gravado && gravado[c] && gravado[c].rodadas) || []).map(Number));
    for (const n of ((mud && mud.desmarcar && mud.desmarcar[c] && mud.desmarcar[c].rodadas) || []).map(Number)) {
      if (tv.has(n)) out[marcadas.has(n) ? 'avisar' : 'recusar'].push({ coisa: c, rodada: n });
    }
  }
  return out;
}

/**
 * 14/12/2026 (T1-R02) — as peças com PROVA de corte, que um "liberar" não desfaz: a BIPADA no setor de corte daquela coisa (a
 * bancada registrou) e a que JÁ SEGUIU ADIANTE (etapa num setor que não é de corte, ou embalada — o mesmo "progrediu" que recusa
 * desfazer a baixa dela). A faixa/barra com uma delas fica travada inteira — no plano e na baixa.
 * @returns { tecido: [ids], perfis: [ids] }
 */
export function pecasProtegidas(pecas, setores, setoresCorte = null) {
  const st = setoresDaBaixa(setores, setoresCorte);
  const out = { tecido: [], perfis: [] };
  for (const p of pecas || []) {
    const etapas = p.etapas || [];
    const progrediu = !!p.conclusao || etapas.some((e) => (e.inicio || e.fim) && !st.corta.has(Number(e.setor_id)));
    for (const c of COISAS) {
      if (progrediu || etapas.some((e) => e.fim && !e.fim_manual && st.corta.has(Number(e.setor_id)) && st.serve(Number(e.setor_id), c))) out[c].push(Number(p.id));
    }
  }
  return out;
}

/**
 * O corpo da gravação: `{ tecido: { rodadas, pecas }, perfis: { rodadas, pecas } }` (cada lista = o estado DESEJADO).
 * @returns { marcas } ou { erro } (texto para o 422)
 */
export function lerMarcasDaBaixa(corpo) {
  const b = corpo && typeof corpo === 'object' ? corpo : {};
  const marcas = {};
  for (const c of COISAS) {
    const x = b[c] == null ? {} : b[c];
    if (typeof x !== 'object' || Array.isArray(x)) return { erro: `${c} deve ser { rodadas: [números], pecas: [ids]${c === 'tecido' ? ', rolos: [códigos]' : ', barras: { perfil: [nºs] }'} }` };
    for (const k of ['rodadas', 'pecas']) if (x[k] != null && !Array.isArray(x[k])) return { erro: `${c}.${k} deve ser uma lista de números` };
    if (c === 'tecido' && x.rolos != null && (!Array.isArray(x.rolos) || x.rolos.some((r) => typeof r !== 'string'))) return { erro: 'tecido.rolos deve ser uma lista com o código de cada rolo (ex.: "R-0006")' };
    if (c === 'perfis' && x.barras != null) {
      if (typeof x.barras !== 'object' || Array.isArray(x.barras)) return { erro: 'perfis.barras deve ser { "nome do perfil": [nº das barras] }' };
      for (const [perfil, ns] of Object.entries(x.barras)) if (!Array.isArray(ns) || ns.some((n) => !Number.isInteger(Number(n)) || Number(n) <= 0)) return { erro: `perfis.barras de «${perfil}» deve ser uma lista com o nº de cada barra (1, 2, 3…)` };
    }
    marcas[c] = daCoisaLida(c, x);
  }
  return { marcas };
}

/**
 * Os SETORES DE CORTE e o que cada um corta (`setoresDeCorte` + `oQueOSetorCorta` — a mesma leitura do andamento).
 * @returns { ids, nomes, corta: Map(id → 'tecido' | 'perfis' | 'tudo'), serve(id, coisa), daPeca(roteiro, coisa) }
 *   `daPeca`: os setores em que a baixa daquela coisa vai — com o ROTEIRO cadastrado, todos os setores de corte do roteiro
 *   que cortam aquilo (o andamento exige todos); sem roteiro, UM: o que corta exatamente aquilo, ou a célula/corte geral.
 */
export function setoresDaBaixa(setores, setoresCorte = null) {
  const corte = setoresDeCorte(setores, setoresCorte);
  const corta = new Map(corte.ids.map((sid, i) => [sid, oQueOSetorCorta(corte.nomes[i])]));
  const serve = (sid, coisa) => corta.get(sid) === 'tudo' || corta.get(sid) === coisa;
  const daPeca = (roteiro, coisa) => {
    const rot = Array.isArray(roteiro) ? roteiro.map(Number).filter((x) => Number.isFinite(x)) : [];
    if (rot.length) return corte.ids.filter((sid) => rot.includes(sid) && serve(sid, coisa));
    const exato = corte.ids.find((sid) => corta.get(sid) === coisa);
    if (exato != null) return [exato];
    const geral = corte.ids.find((sid) => corta.get(sid) === 'tudo');
    return geral != null ? [geral] : [];
  };
  return { ids: corte.ids, nomes: corte.nomes, corta, serve, daPeca };
}

/**
 * As peças com o corte de cada coisa REGISTRADO (fim da etapa num setor de corte que corta aquilo — bipagem ou baixa à
 * mão). É o que a reemissão trava além das marcas (`travadoDoPlano`, `porCoisa`).
 * @param pecas [{ id, etapas: [{ setor_id, fim }] }]
 * @returns { tecido: number[], perfis: number[] }
 */
export function cortadasPelasEtapas(pecas, setores, setoresCorte = null) {
  const s = setoresDaBaixa(setores, setoresCorte);
  const out = { tecido: [], perfis: [] };
  for (const p of pecas || []) {
    const fins = (p.etapas || []).filter((e) => e.fim && s.corta.has(Number(e.setor_id))).map((e) => Number(e.setor_id));
    for (const c of COISAS) if (fins.some((sid) => s.serve(sid, c))) out[c].push(Number(p.id));
  }
  return out;
}

/**
 * O CORTE de cada peça do plano emitido e as AÇÕES da baixa (o que registrar e o que desfazer).
 * @param o.retrato  o plano EMITIDO em vigor (`pecas`, `perfis[].barras[]`)
 * @param o.marcas   { tecido: { rodadas, pecas }, perfis: { rodadas, pecas } } — o estado desejado
 * @param o.pecas    a fila: [{ id, item_id, cod_barras?, conclusao, roteiro: [setor_id],
 *                             etapas: [{ setor_id, inicio, fim, inicio_manual, fim_manual }] }]
 * @param o.setores  [{ id, nome, ordem, ordem_corte }] · o.setoresCorte  ids do parâmetro `setores_de_corte`
 * @returns {
 *   setores: { tecido: [nomes], perfis: [nomes] },
 *   registrar: [{ peca, setor, item, inicio_novo, primeira }],   // etapa a registrar (início e fim) à mão
 *   desfazer: [{ peca, setor }],                                // baixa à mão que deixou de valer
 *   recusas: [{ peca, coisa, motivo }],
 *   rodadas: [{ n, tecido: { pecas, com_baixa }, perfis: { pecas, com_baixa } }],
 *   total: { tecido: { pecas, com_baixa, marcadas }, perfis: { … } } }
 */
export function baixaDoCorte({ retrato, marcas, pecas, setores, setoresCorte = null }) {
  const st = setoresDaBaixa(setores, setoresCorte);
  const nomeDe = new Map((setores || []).map((s) => [Number(s.id), s.nome]));
  const m = marcas || {};
  const conj = (c, k) => new Set(((m[c] && m[c][k]) || []).map(Number));
  const rodadas = { tecido: conj('tecido', 'rodadas'), perfis: conj('perfis', 'rodadas') };
  const marcadas = { tecido: conj('tecido', 'pecas'), perfis: conj('perfis', 'pecas') };
  // 12/12/2026 — os ROLOS do tecido e as BARRAS de cada perfil marcados como cortados
  // 14/12/2026 (R3-03) — a chave do rolo a comprar leva o tecido; a antiga ("2.2|1") só vale se não for ambígua
  const doTecido = rolosDoTecido(retrato);
  const resolvidos = doTecido.resolver((m.tecido && m.tecido.rolos) || []);
  const rolosMarcados = resolvidos.chaves;
  const mapaDeBarras = (x) => {
    const mapa = new Map();
    for (const [perfil, ns] of Object.entries(x || {})) {
      const k = chaveMaterial(perfil); if (!k) continue;
      if (!mapa.has(k)) mapa.set(k, new Set());
      for (const n of ns || []) mapa.get(k).add(Number(n));
    }
    return mapa;
  };
  const barrasMarcadas = mapaDeBarras(m.perfis && m.perfis.barras);
  // 14/12/2026 (R3-07) — o LIBERADO ("marcou errado"): o travado no plano em vigor que não conta mais como cortado
  const libDe = (c) => (m[c] && m[c].liberar) || {};
  const pecasSoltas = { tecido: new Set((libDe('tecido').pecas || []).map(Number)), perfis: new Set((libDe('perfis').pecas || []).map(Number)) };
  const rolosSoltos = doTecido.resolver(libDe('tecido').rolos || []).chaves;
  const barrasSoltas = mapaDeBarras(libDe('perfis').barras);
  const doPlano = new Map(((retrato && retrato.pecas) || []).map((p) => [Number(p.id), p]));
  // o rolo de cada peça no plano do tecido (a chave da baixa por rolo) e os rolos, na ordem do documento
  const roloDaPeca = new Map(); const rolosDoPlano = [];
  const roloTravado = new Map(); // chave → todas as faixas do rolo travadas
  for (const t of (retrato && retrato.tecido) || []) for (const l of t.larguras || []) for (const r of l.rolos || []) {
    const chave = chaveDoRolo(l, r, t);
    const fs = r.faixas || [];
    roloTravado.set(chave, fs.length > 0 && fs.every((f) => f.travada === true));
    let ro = rolosDoPlano.find((x) => x.chave === chave);
    if (!ro) {
      ro = { chave, n: r.n != null ? Number(r.n) : null, codigo: r.estoque && r.estoque.codigo ? String(r.estoque.codigo) : null, a_comprar: !!r.a_comprar, largura_rolo: Number(l.largura_rolo) || null, rodada: r.rodada != null ? Number(r.rodada) : null, colecao: t.colecao || null, cor: t.cor || null, ids: [] };
      rolosDoPlano.push(ro);
    }
    for (const f of r.faixas || []) for (const x of f.pecas || []) { const id = Number(x.id); if (id && !roloDaPeca.has(id)) { roloDaPeca.set(id, chave); ro.ids.push(id); } }
  }
  // as barras de cada peça: o perfil, o nº, a rodada e se já estava travada (cortada antes da reemissão)
  const barrasDe = new Map();
  const perfisDoPlano = [];
  // as peças com os perfis BIPADOS no setor — ou que JÁ SEGUIRAM ADIANTE (T1-R02): a barra delas não é liberada (como na
  // reemissão — `travadoDoPlano`); idem a faixa do tecido: as peças da faixa com uma delas continuam cortadas
  const prot = pecasProtegidas(pecas, setores, setoresCorte);
  const bipPerfis = new Set(prot.perfis);
  const protTecido = new Set(prot.tecido);
  const naFaixaProtegida = new Set(protTecido);
  for (const t of (retrato && retrato.tecido) || []) for (const l of t.larguras || []) for (const r of l.rolos || []) for (const f of r.faixas || []) {
    const idsF = (f.pecas || []).map((x) => Number(x.id));
    if (idsF.some((id) => protTecido.has(id))) for (const id of idsF) naFaixaProtegida.add(id);
  }
  for (const x of (retrato && retrato.perfis) || []) {
    const kp = chaveMaterial(x.perfil);
    const marc = barrasMarcadas.get(kp) || new Set();
    const solta = barrasSoltas.get(kp) || new Set();
    const travadasN = (x.barras || []).filter((b) => b.travada === true).map((b) => Number(b.n));
    // 14/12/2026 (Q1-01) — com a barra já cortada no nº do papel, os números do plano podem ir além do nº de barras: `numeros`
    // (só quando não são 1…n) é o que existe neste plano
    const nums = (x.barras || []).map((b) => Number(b.n));
    const contiguo = nums.every((n, i) => [...nums].sort((a, b) => a - b)[i] === i + 1);
    perfisDoPlano.push({
      perfil: x.perfil, chave: kp, n_barras: (x.barras || []).length, travadas: travadasN.length, marcadas: (x.barras || []).map((b) => Number(b.n)).filter((n) => marc.has(n)),
      ...(contiguo ? {} : { numeros: [...nums].sort((a, b) => a - b) }),
      ...(travadasN.length ? { travadas_n: travadasN, liberadas: travadasN.filter((n) => solta.has(n)) } : {}),
    });
    for (const b of x.barras || []) {
      // 14/12/2026 (R3-11) — da barra TRAVADA só conta como cortado o corte marcado `cortado` (a barra "em uso" não corta as
      // outras peças dela); barra travada de um plano anterior a esta regra (sem marca nenhuma): conta para a peça que já tem
      // o corte dos perfis registrado (a baixa dela fica) e não para as outras
      const legado = b.travada === true && !(b.cortes || []).some((c) => c.cortado !== undefined);
      const protegida = (b.cortes || []).some((c) => bipPerfis.has(Number(c.id)));
      const soltaDeFato = solta.has(Number(b.n)) && !protegida;
      for (const c of b.cortes || []) {
        const id = Number(c.id);
        if (!id) continue;
        if (!barrasDe.has(id)) barrasDe.set(id, []);
        barrasDe.get(id).push({ rodada: b.rodada == null ? null : Number(b.rodada), travadaBarra: b.travada === true && !soltaDeFato, cortado: c.cortado === true, legado, marcada: marc.has(Number(b.n)), protegida: b.travada === true && protegida, solta: solta.has(Number(b.n)) });
      }
    }
  }
  const registrar = []; const desfazer = []; const recusas = [];
  const porRodada = new Map();
  const conta = (n, coisa, comBaixa) => {
    if (n == null) return;
    if (!porRodada.has(n)) porRodada.set(n, { n, tecido: { pecas: 0, com_baixa: 0 }, perfis: { pecas: 0, com_baixa: 0 } });
    const r = porRodada.get(n)[coisa];
    r.pecas += 1; if (comBaixa) r.com_baixa += 1;
  };
  const total = { tecido: { pecas: 0, com_baixa: 0, marcadas: marcadas.tecido.size }, perfis: { pecas: 0, com_baixa: 0, marcadas: marcadas.perfis.size } };
  const tecidoComBaixa = new Map(); // id → a peça tem baixa no corte do tecido (agora, antes de gravar)
  const comInicio = new Set();
  for (const p of pecas || []) if ((p.etapas || []).some((e) => e.inicio)) comInicio.add(Number(p.id));
  for (const p of pecas || []) {
    const id = Number(p.id);
    const pp = doPlano.get(id);
    // o que a peça TEM PARA CORTAR pelo plano (fora do plano emitido: os dois — o lado seguro, como o andamento)
    const precisa = (pp && oQueAPecaCorta(pp)) || { tecido: true, perfis: true };
    const etapas = p.etapas || [];
    const etapaEm = (sid) => etapas.find((e) => Number(e.setor_id) === sid) || null;
    // BIPADO: a etapa de um setor que corta aquilo terminou pela bipagem (não pela baixa à mão)
    const bipado = (coisa) => etapas.some((e) => e.fim && !e.fim_manual && st.corta.has(Number(e.setor_id)) && st.serve(Number(e.setor_id), coisa));
    // a barra travada conta como cortada para ESTA peça (R3-11) — e não conta se a peça foi liberada (R3-07)
    const temPerfisRegistrado = etapas.some((e) => e.fim && st.corta.has(Number(e.setor_id)) && st.serve(Number(e.setor_id), 'perfis'));
    const bs = (barrasDe.get(id) || []).map((b) => ({ ...b, travada: b.travadaBarra && (!pecasSoltas.perfis.has(id) || b.protegida) && (b.cortado || (b.legado && temPerfisRegistrado)) }));
    const t = pp && pp.tecido ? pp.tecido : null;
    const liberouTecido = pecasSoltas.tecido.has(id) || (roloDaPeca.has(id) && rolosSoltos.has(roloDaPeca.get(id)));
    const tecidoSolto = liberouTecido && !naFaixaProtegida.has(id);
    // (T1-R02) o liberar que não vale — a faixa/barra tem peça bipada no corte ou que já seguiu adiante: a tela diz por quê
    if (liberouTecido && !tecidoSolto && t && t.travado === true) recusas.push({ peca: id, coisa: 'tecido', motivo: 'liberada, mas a faixa dela tem peça bipada no corte ou que já seguiu adiante — a faixa fica cortada' });
    if (bs.some((b) => b.protegida && (b.solta || pecasSoltas.perfis.has(id)))) recusas.push({ peca: id, coisa: 'perfis', motivo: 'liberada, mas a barra dela tem peça bipada no corte ou que já seguiu adiante — a barra fica cortada' });
    // MARCADO pelo PCP (a peça, ou a rodada inteira do documento daquela coisa)
    const naRodada = (b) => b.rodada != null && rodadas.perfis.has(b.rodada);
    const pelaRodada = {
      // o tecido: a rodada marcada, ou o ROLO dela marcado (12/12/2026)
      tecido: !!(t && t.rodada != null && rodadas.tecido.has(Number(t.rodada))) || (roloDaPeca.has(id) && rolosMarcados.has(roloDaPeca.get(id))),
      // todas as barras com corte da peça já cortadas: as das rodadas marcadas, as BARRAS marcadas e as travadas (ao menos uma
      // marcada agora) — a peça com o tubo cortado e o bandô ainda não, NÃO tem baixa nos perfis
      perfis: bs.some((b) => naRodada(b) || b.marcada) && bs.every((b) => b.travada || b.marcada || naRodada(b)),
    };
    const marcado = (c) => marcadas[c].has(id) || pelaRodada[c];
    // CORTADO: o que o PCP marcou, o que o plano já trazia travado (cortado antes da reemissão) ou o que foi bipado
    const cortado = {
      tecido: precisa.tecido ? (marcado('tecido') || bipado('tecido') || (!tecidoSolto && !!(t && t.travado === true))) : null,
      perfis: precisa.perfis ? (marcado('perfis') || bipado('perfis') || (bs.length > 0 && bs.every((b) => b.travada))) : null,
    };
    // os setores da baixa: por setor, as coisas que ele corta e a peça tem para cortar
    const daCoisa = { tecido: precisa.tecido ? st.daPeca(p.roteiro, 'tecido') : [], perfis: precisa.perfis ? st.daPeca(p.roteiro, 'perfis') : [] };
    const porSetor = new Map();
    for (const c of COISAS) {
      if (!precisa[c]) continue;
      if (!daCoisa[c].length) {
        if (marcado(c)) recusas.push({ peca: id, coisa: c, motivo: `sem setor de corte ${c === 'tecido' ? 'do tecido' : 'dos perfis'} ${(p.roteiro || []).length ? 'no roteiro da Estrutura' : 'cadastrado'}` });
        continue;
      }
      for (const sid of daCoisa[c]) {
        if (!porSetor.has(sid)) porSetor.set(sid, []);
        porSetor.get(sid).push(c);
      }
    }
    const progrediu = !!p.conclusao || etapas.some((e) => (e.inicio || e.fim) && !st.corta.has(Number(e.setor_id)));
    const daPecaAgora = [];
    for (const [sid, coisas] of porSetor) {
      const quer = coisas.every((c) => cortado[c] === true);
      const e = etapaEm(sid);
      if (quer && !(e && e.fim)) {
        daPecaAgora.push({ peca: id, setor: sid, item: p.item_id != null ? Number(p.item_id) : null, inicio_novo: !(e && e.inicio), primeira: false });
      } else if (!quer && e && e.fim && e.fim_manual) {
        if (progrediu) recusas.push({ peca: id, coisa: coisas.join('+'), motivo: `a peça já seguiu adiante (${p.conclusao ? 'embalada' : 'etapa noutro setor'}) — a baixa de ${nomeDe.get(sid) || 'corte'} fica` });
        else desfazer.push({ peca: id, setor: sid });
      }
    }
    // a 1ª etapa da peça (nenhum setor começado antes): quem grava avisa o Compras e o ciclo, como a 1ª bipagem
    if (!comInicio.has(id) && daPecaAgora.some((r) => r.inicio_novo)) for (const r of daPecaAgora) r.primeira = true;
    registrar.push(...daPecaAgora);
    // a situação de cada coisa: COM BAIXA = todos os setores dela com a etapa terminada (agora, antes de gravar)
    for (const c of COISAS) {
      if (!precisa[c]) continue;
      const lista = daCoisa[c];
      const comBaixa = lista.length > 0 && lista.every((sid) => { const e = etapaEm(sid); return !!(e && e.fim); });
      if (c === 'tecido') tecidoComBaixa.set(id, comBaixa);
      total[c].pecas += 1; if (comBaixa) total[c].com_baixa += 1;
      const n = c === 'tecido' ? (t && t.rodada != null ? Number(t.rodada) : null) : (bs.length ? Math.max(...bs.map((b) => (b.rodada == null ? 0 : b.rodada))) || null : null);
      conta(n, c, comBaixa);
    }
  }
  const nomes = (c) => [...new Set((pecas || []).flatMap((p) => st.daPeca(p.roteiro, c)))].map((sid) => nomeDe.get(sid) || `#${sid}`);
  return {
    setores: { tecido: nomes('tecido'), perfis: nomes('perfis') },
    registrar, desfazer, recusas,
    rodadas: [...porRodada.values()].sort((a, b) => a.n - b.n),
    total,
    // 12/12/2026 — para a baixa por rolo e por barra: os rolos do plano do tecido (na ordem do documento) com quantas peças
    // têm baixa, e cada perfil com as barras do plano e as marcadas
    rolos: rolosDoPlano.map(({ ids: doRolo, ...r }) => ({
      ...r, pecas: doRolo.filter((id) => tecidoComBaixa.has(id)).length, com_baixa: doRolo.filter((id) => tecidoComBaixa.get(id) === true).length, marcado: rolosMarcados.has(r.chave),
      ...(roloTravado.get(r.chave) ? { travado: true, liberado: rolosSoltos.has(r.chave) } : {}),
    })),
    perfis: perfisDoPlano,
    ...(resolvidos.ambiguas.length ? { rolos_ambiguos: resolvidos.ambiguas } : {}),
  };
}
