/**
 * 12/12/2026 — OS LIMITES POR PERFIL (decisão do cliente: "sim quero um limite de sobra por perfil, preciso dessa lista dos perfis
 * nos parâmetros para definir a sobra mínima de cada um além da porcentagem de perda tolerável"). A sobra mínima do perfil vale no
 * lugar da geral; a perda tolerável é o TETO da perda do perfil (a ponta, a serra e os retalhos — o que não volta ao estoque): acima
 * dele, o perfil sai da arrumação especial (casado com o tecido, a ordem para a serra, a mesma sequência) e volta ao encaixe de
 * MENOR PERDA, e o documento diz por quê. Sem banco, sem rede: o pedido sintético do 2026/1453 (partes, cômodos, 4 perfis).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { producaoCfg, PRODUCAO_CFG_PADRAO, limitesDosPerfis, conferirLimitesDosPerfis, juntarLimitesDosPerfis } from '../src/estrutura-peca.js';
import { montarProducao, travadoDoPlano, perdaDasBarras, perfisParaOsLimites, encaixarBarras } from '../src/producao.js';
import { retratoDoPlano, diferencasDoPlano, linhasPlanejadas, compararConsumo } from '../src/plano-emitido.js';
import { custoDoPedido } from '../src/custo-real.js';

const SETORES = [{ id: 1, nome: 'Corte Perfil', ordem: 10, ordem_corte: true }, { id: 3, nome: 'Corte Tecido RL', ordem: 15, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const PERFIS = [['Bandô Vision', -0.6], ['Base Duo', -2.8], ['Rolete Base Duo', -3.2], ['Tubo 32mm', -2.8]];

/** o pedido: `nPartes` partes, cômodos de 2 a 8 peças da mesma medida, espalhados pelos rolos de 3,00 m (2 peças por faixa) */
function pedido({ nPartes = 4, comodosPorParte = 6, semente = 7 } = {}) {
  let s = semente; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const LARGURAS = [70, 98, 104, 118, 120.5, 123.2, 126, 131.4, 145];
  const itens = []; const pecas = []; const comodos = [];
  let idItem = 10; let idPeca = 100;
  for (let pa = 1; pa <= nPartes; pa += 1) {
    for (let c = 0; c < comodosPorParte; c += 1) {
      const n = 2 + Math.floor(rnd() * 7);
      const L = LARGURAS[Math.floor(rnd() * LARGURAS.length)];
      const H = 150 + Math.floor(rnd() * 150);
      const it = { id: idItem, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', grupo_pedido: `PARTE ${pa}`, ambiente: `Sala ${pa}.${c}`, qnt: n };
      itens.push(it);
      const ps = [];
      for (let k = 1; k <= n; k += 1) { const p = { id: idPeca, item_id: idItem, numero: k, cod_barras: `PP${idItem}-${k}`, largura: L, altura: H, conclusao: null, gaveta_id: null }; pecas.push(p); ps.push(p); idPeca += 1; }
      comodos.push({ parte: `PARTE ${pa}`, comodo: it.ambiente, item: idItem, L, H, pecas: ps });
      idItem += 1;
    }
  }
  const plano = { ambientes: [...new Set(itens.map((i) => i.grupo_pedido))].map((a) => ({
    ambiente: a,
    pecas: pecas.filter((p) => itens.find((i) => i.id === p.item_id).grupo_pedido === a).map((p) => ({
      peca_id: p.id, produto_nome: 'Rolô Soft Sheer 32mm', variante: 'soft_sheer', tubo_efetivo: 32, modo: 'manual',
      plano: { nome: 'Soft Sheer', linhas: [
        ...PERFIS.map(([comp, d]) => ({ comp, medida: Math.round((p.largura + d) * 10) / 10, base: 'L', delta: d })),
        { comp: 'Tecido largura', medida: p.largura - 3, base: 'L', delta: -3 },
        { comp: 'Tecido altura', medida: 2 * p.altura + 30, base: '2H', delta: 30 },
      ] }, aviso: null,
    })),
  })) };
  const ordem = comodos.map((c, i) => ({ c, k: rnd() + i * 0.01 })).sort((a, b) => a.k - b.k).map((x) => x.c);
  const rolos = []; let atual = null;
  for (const c of ordem) {
    const faixa = (2 * c.H + 30) / 100;
    const nFaixas = Math.ceil(c.pecas.length / 2);
    if (!atual || atual.metros + faixa * nFaixas > 49.5) { atual = { n: rolos.length + 1, metros: 0, shelves: [] }; rolos.push(atual); }
    for (let f = 0; f < nFaixas; f += 1) {
      atual.metros += faixa;
      atual.shelves.push({ comprimento: faixa, bobina: atual.n, pecas: c.pecas.slice(f * 2, f * 2 + 2).map((p) => ({ ref: `${p.item_id}:${p.id}`, largura: (p.largura - 3) / 100, altura: faixa, rotacionado: false, ambiente: c.parte, comodo: c.comodo })) });
    }
  }
  const comprimento = rolos.reduce((s2, r) => s2 + r.metros, 0);
  const lista = { habilitado: true, avisos: [], data: {
    pecas: pecas.map((p) => ({ ref: `${p.item_id}:${p.id}`, ok: true, colecao: 'SHEER X', cor: 'OFF', largura_rolo: 3, tecido_m: (2 * p.altura + 30) / 100, materiais: [] })),
    perfis: PERFIS.map(([comp]) => ({ componente: comp, barra_m: 6, barra_origem: 'padrao', barras: null })),
    plano_tecido: [{
      pedido: 'PED-X', colecao: 'SHEER X', cor: 'OFF', pecas: pecas.length,
      ambientes: comodos.map((c) => ({ ambiente: c.comodo, largura_rolo: 3, pecas: c.pecas.length, origem: 'peca', blocos: [c.parte] })),
      ambientes_parecidos: [],
      larguras: [{ largura_rolo: 3, tecido_sku: 't3', comprimento, pecas: pecas.length, ambientes: comodos.map((c) => c.comodo), metros_bobina: 50, metros_bobina_origem: 'padrao', bobinas: rolos.length, ponta_m: 0 }],
      rolos: [{ largura_rolo: 3, comprimento, metros_bobina: 50, metros_bobina_origem: 'padrao', bobinas: rolos.map((r) => ({ n: r.n, faixas: r.shelves.length, metros: r.metros, ponta: 50 - r.metros })), shelves: rolos.flatMap((r) => r.shelves) }],
      fora_do_rolo: [],
    }],
  } };
  return { itens, pecas, plano, lista };
}

const P = pedido();
const montar = (extra = {}, Q = P) => montarProducao({ pedido: 'PED-X', itens: Q.itens, pecas: Q.pecas, plano: Q.plano, lista: Q.lista, setores: SETORES, porPartes: true, ...extra });
const cfg = (o = {}) => producaoCfg({ consumo: { sobra_minima: { perfil_cm: 50 } }, ...o });
const perfil = (d, nome) => d.perfis.find((x) => x.perfil === nome);
const cortesDe = (x) => JSON.stringify(x.barras.map((b) => b.cortes.map((c) => [c.id, c.cm])));
/** a perda do papel, conta independente: barras × barra − o que vai nos cortes − as sobras que voltam ao estoque (décimos de cm) */
function perdaDoPapel(x) {
  const d = (v) => Math.round((Number(v) || 0) * 10);
  const total = x.barras.length * Math.round(Number(x.barra_m) * 1000);
  const cortado = x.barras.reduce((s, b) => s + b.cortes.reduce((t, c) => t + d(c.cm_na_barra != null ? c.cm_na_barra : c.cm), 0), 0);
  const volta = x.barras.reduce((s, b) => s + (b.retalho ? 0 : d(b.sobra_cm)), 0);
  return { perda_d: total - cortado - volta, pct: Math.round(((total - cortado - volta) / total) * 1000) / 10 };
}

test('limites por perfil: o cadastro — saneia, confere (422 com o campo) e junta só os perfis mexidos', () => {
  assert.deepEqual(PRODUCAO_CFG_PADRAO.perfis_limites, {});
  assert.deepEqual(producaoCfg({}).perfis_limites, {});
  const l = limitesDosPerfis({ 'Bandô Vision': { nome: 'Bandô Vision', sobra_minima_cm: '80', perda_max_pct: '2,5' }, Tubo: { sobra_minima_cm: '' }, Lixo: 'x' });
  assert.deepEqual(l, { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 80, perda_max_pct: 2.5 } }, 'chave sem acento/caixa; os dois vazios = sem limite');
  assert.equal(conferirLimitesDosPerfis({ 'Bandô Vision': { sobra_minima_cm: 'abc' } }).campo, 'perfis_limites.bando vision.sobra_minima_cm');
  assert.equal(conferirLimitesDosPerfis({ 'bando vision': { perda_max_pct: 101 } }).campo, 'perfis_limites.bando vision.perda_max_pct');
  assert.equal(conferirLimitesDosPerfis({ 'bando vision': { sobra_minima_cm: 601 } }).campo, 'perfis_limites.bando vision.sobra_minima_cm');
  assert.equal(conferirLimitesDosPerfis([]).campo, 'perfis_limites');
  assert.equal(conferirLimitesDosPerfis({ 'bando vision': null, 'tubo 32mm': { sobra_minima_cm: '', perda_max_pct: '3,5' } }), null, 'null tira; vazio vale');
  const atuais = { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 80, perda_max_pct: null }, 'base duo': { nome: 'Base Duo', sobra_minima_cm: null, perda_max_pct: 2 } };
  assert.deepEqual(juntarLimitesDosPerfis(atuais, { 'bando vision': null, 'Tubo 32mm': { perda_max_pct: 3 } }), {
    'base duo': { nome: 'Base Duo', sobra_minima_cm: null, perda_max_pct: 2 }, 'tubo 32mm': { nome: 'Tubo 32mm', sobra_minima_cm: null, perda_max_pct: 3 },
  }, 'só os perfis enviados mudam');
  assert.deepEqual(juntarLimitesDosPerfis(atuais, { 'base duo': { sobra_minima_cm: '', perda_max_pct: '' } }), { 'bando vision': atuais['bando vision'] }, 'os dois vazios tiram o perfil');
});

test('a perda do perfil é a MESMA conta do papel (barras × barra − o cortado − as sobras que voltam ao estoque)', () => {
  const d = montar({ cfg: cfg() });
  for (const x of d.perfis) {
    const p = perdaDasBarras(x.barras, x.barra_m, null);
    const papel = perdaDoPapel(x);
    assert.equal(p.perda_d, papel.perda_d, `${x.perfil}: a perda difere do papel`);
    assert.equal(p.pct_papel, papel.pct, `${x.perfil}: o % difere do papel`);
    // pela sobra mínima (o mesmo que o retalho marcado no plano, com a sobra mínima geral)
    assert.equal(perdaDasBarras(x.barras, x.barra_m, 50).perda_d, p.perda_d);
  }
  assert.deepEqual(perdaDasBarras([], 6, 50), { barras: 0, total_d: 0, cortado_d: 0, guardar_d: 0, perda_d: 0, pct: 0, pct_papel: 0 });
});

test('teto: o perfil CASADO com o tecido acima do teto volta ao encaixe de MENOR PERDA — e o documento diz por quê', () => {
  const sem = montar({ cfg: cfg() });
  const bandoSem = perfil(sem, 'Bandô Vision');
  const perdaCasado = perdaDasBarras(bandoSem.barras, bandoSem.barra_m, 50).pct_papel;
  assert.ok(perdaCasado > 1, `o cenário precisa do bandô casado acima de 1% (deu ${perdaCasado}%)`);
  const d = montar({ cfg: cfg({ perfis_limites: { 'Bandô Vision': { nome: 'Bandô Vision', perda_max_pct: 1 } } }) });
  const b = perfil(d, 'Bandô Vision');
  assert.ok(b.limites, 'o perfil com limite traz os limites');
  assert.equal(b.limites.arrumacao, 'menor_perda');
  assert.equal(b.limites.arrumacao_especial, 'casado');
  assert.equal(b.limites.perda_especial, perdaCasado);
  assert.ok(b.limites.perda <= 1 && b.limites.perda < perdaCasado, `menor perda: ${b.limites.perda}%`);
  assert.equal(b.limites.perda, perdaDoPapel(b).pct, 'a perda dita é a do papel');
  assert.equal(b.limites.acima_do_teto, false);
  assert.match(b.limites.motivo, /Casado com o tecido, a perda seria de .* acima do teto de 1%: o perfil voltou ao encaixe de menor perda .* NÃO segue a ordem dos rolos do tecido/);
  // o encaixe de menor perda: sem a divisória dos rolos, fora da sequência
  assert.ok(b.barras.every((x) => !x.tecido), 'as barras do bandô não dizem mais o rolo do tecido');
  assert.ok(!b.guia_da_sequencia && !b.segue_sequencia, 'o perfil que voltou não "dá" nem "segue" a sequência');
  // no máximo as barras do melhor encaixe (FFD) — é ele ou ele sem retalho
  const ffd = encaixarBarras(sem.perfis.find((x) => x.perfil === 'Bandô Vision').barras.flatMap((x) => x.cortes).map((c) => ({ cm: c.cm, id: c.id })), 600, { serraCm: 0, pontaCm: 0 });
  assert.ok(b.n_barras <= ffd.n_barras, `${b.n_barras} barras × ${ffd.n_barras} do melhor encaixe`);
  // os outros perfis seguem casados (e iguais ao plano sem limite)
  for (const nome of ['Base Duo', 'Rolete Base Duo', 'Tubo 32mm']) {
    const x = perfil(d, nome);
    assert.ok(x.barras.every((y) => y.tecido), `${nome}: continua casado com o tecido`);
    assert.equal(cortesDe(x), cortesDe(perfil(sem, nome)), `${nome}: o teto do bandô não mexe nele`);
    assert.equal(x.limites, undefined, `${nome}: sem limite, sem a chave`);
  }
  // o aviso: também para a MONTAGEM (ela junta os cortes de cada peça pela ordem das barras)
  const av = d.avisos.find((a) => /^PERDA DO PERFIL «Bandô Vision»/.test(a.texto || a));
  assert.ok(av, 'o aviso da perda');
  assert.deepEqual(av.docs, ['partes', 'perfis', 'montagem']);
  assert.deepEqual(d.sequencia_dos_perfis.fora_pela_perda, ['Bandô Vision']);
  assert.equal(d.perfis_casados.barras, d.perfis.reduce((s, x) => s + x.n_barras, 0), 'as barras dos perfis casados contam o plano com o teto');
});

test('teto: DENTRO do teto nada muda — as mesmas barras, sem motivo, sem aviso', () => {
  const sem = montar({ cfg: cfg() });
  const d = montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 50 } } }) });
  for (const x of d.perfis) assert.equal(cortesDe(x), cortesDe(perfil(sem, x.perfil)), `${x.perfil}: mudou dentro do teto`);
  const b = perfil(d, 'Bandô Vision');
  assert.equal(b.limites.arrumacao, 'casado');
  assert.equal(b.limites.motivo, null);
  assert.equal(b.limites.acima_do_teto, false);
  assert.equal(b.guia_da_sequencia, perfil(sem, 'Bandô Vision').guia_da_sequencia);
  assert.ok(!d.avisos.some((a) => /^PERDA DO PERFIL/.test(a.texto || a)));
  assert.equal(d.sequencia_dos_perfis.fora_pela_perda, undefined);
});

test('sem limite nenhum o plano é o MESMO — a chave vazia, ausente, ou com limite de um perfil que o pedido não tem', () => {
  const a = JSON.stringify(montar({ cfg: cfg() }));
  const semChave = cfg(); delete semChave.perfis_limites;
  assert.equal(JSON.stringify(montar({ cfg: semChave })), a);
  assert.equal(JSON.stringify(montar({ cfg: cfg({ perfis_limites: {} }) })), a);
  assert.equal(JSON.stringify(montar({ cfg: cfg({ perfis_limites: { 'trilho plus': { nome: 'Trilho Plus', sobra_minima_cm: 90, perda_max_pct: 0 } } }) })), a, 'limite de um perfil fora do pedido não mexe em nada');
  // e nas outras arrumações (sequência, serra, cada um no seu melhor encaixe)
  for (const o of [{ perfis_casados_com_tecido: false }, { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100 }, { perfis_mesma_sequencia: false, perfis_casados_com_tecido: false }]) {
    assert.equal(JSON.stringify(montar({ cfg: cfg({ ...o, perfis_limites: { 'trilho plus': { perda_max_pct: 0 } } }) })), JSON.stringify(montar({ cfg: cfg(o) })), JSON.stringify(o));
  }
});

test('sequência: o PERFIL-GUIA acima do teto passa ao encaixe de menor perda e os outros seguem a ordem dele nesse encaixe', () => {
  const base = { perfis_casados_com_tecido: false, perfis_evita_retalho: false, perfis_serra: false };
  const lim = { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 100, perda_max_pct: 1 } };
  const d = montar({ cfg: cfg({ ...base, perfis_limites: lim }) });
  const g = perfil(d, 'Bandô Vision');
  assert.equal(g.guia_da_sequencia, true, 'continua dando a sequência');
  assert.equal(g.limites.arrumacao, 'menor_perda');
  assert.equal(g.limites.guia_refeita, true);
  assert.ok(g.limites.perda <= 1 && g.limites.perda < g.limites.perda_especial);
  assert.match(g.limites.motivo, /Como perfil-guia da sequência/);
  const ordem = (x) => { const v = []; const s = new Set(); for (const b of x.barras) for (const c of b.cortes) if (!s.has(c.id)) { s.add(c.id); v.push(Number(c.id)); } return v; };
  for (const x of d.perfis.filter((y) => !y.guia_da_sequencia)) {
    assert.equal(x.segue_sequencia, 'Bandô Vision');
    const o = ordem(x);
    assert.deepEqual(o, ordem(g).filter((id) => o.includes(id)), `${x.perfil}: fora da sequência da guia`);
  }
  assert.equal(d.sequencia_dos_perfis.fora_pela_perda, undefined, 'a guia refeita não saiu da sequência');
  // a guia refeita não avisa a montagem (a sequência continua valendo)
  const av = d.avisos.find((a) => /^PERDA DO PERFIL «Bandô Vision»/.test(a.texto || a));
  assert.deepEqual(av.docs, ['partes', 'perfis']);
});

test('ordem para a serra: o perfil acima do teto sai da ordem de medida (e a conta da serra é a do plano com o teto)', () => {
  const Q = pedido({ semente: 3, nPartes: 3, comodosPorParte: 5 });
  const base = { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100 };
  const sem = montar({ cfg: cfg(base) }, Q);
  assert.equal(sem.serra_dos_perfis.modo, 'medida', 'o cenário precisa da ordem de medida');
  const perdaSerra = perdaDasBarras(perfil(sem, 'Base Duo').barras, 6, 50).pct_papel;
  const teto = Math.max(0, Math.round((perdaSerra - 0.1) * 10) / 10);
  const d = montar({ cfg: cfg({ ...base, perfis_limites: { 'base duo': { perda_max_pct: teto } } }) }, Q);
  const x = perfil(d, 'Base Duo');
  if (x.limites.arrumacao === 'menor_perda') {
    assert.equal(x.limites.arrumacao_especial, 'serra');
    assert.match(x.limites.motivo, /Na ordem para a serra, a perda seria de/);
    assert.equal(d.serra_dos_perfis.barras, d.perfis.reduce((s, y) => s + y.n_barras, 0), 'as barras da serra contam o plano com o teto');
  } else {
    // nenhum encaixe perde menos: fica na ordem para a serra, avisado
    assert.equal(x.limites.acima_do_teto, true);
    assert.match(x.limites.motivo, /nenhum encaixe deste perfil perde menos/);
  }
});

test('teto que nem o encaixe de menor perda alcança: fica o de menor perda e AVISA; sem arrumação especial, "nenhum encaixe perde menos"', () => {
  // casado: volta ao de menor perda e, com teto 0, passa mesmo assim
  const d = montar({ cfg: cfg({ perfis_limites: { 'base duo': { perda_max_pct: 0 } } }) });
  const x = perfil(d, 'Base Duo');
  if (x.limites.perda > 0) {
    assert.equal(x.limites.acima_do_teto, true);
    assert.match(x.limites.motivo, /Mesmo assim passa do teto|nenhum encaixe deste perfil perde menos/);
  }
  // cada perfil no seu melhor encaixe (sem arrumação especial): o de menor perda é ele mesmo
  const s = montar({ cfg: cfg({ perfis_mesma_sequencia: false, perfis_casados_com_tecido: false, perfis_serra: false, perfis_limites: { 'base duo': { perda_max_pct: 0 } } }) });
  const y = perfil(s, 'Base Duo');
  assert.equal(y.limites.arrumacao, 'melhor_encaixe');
  if (y.limites.perda > 0) {
    assert.equal(y.limites.acima_do_teto, true);
    assert.match(y.limites.motivo, /nenhum encaixe deste perfil perde menos: ficou no melhor encaixe/);
    assert.ok(s.avisos.some((a) => /^PERDA DO PERFIL «Base Duo»/.test(a.texto || a)));
  }
});

test('SOBRA MÍNIMA do perfil: muda o que volta ao estoque (e o retalho) só nele — e o custo real explica pela dele', () => {
  const sem = montar({ cfg: cfg() });
  const d = montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', sobra_minima_cm: 100 } } }) });
  const t = perfil(d, 'Tubo 32mm');
  assert.equal(t.limites.sobra_minima_cm, 100);
  assert.equal(t.limites.sobra_minima_origem, 'perfil');
  assert.equal(t.limites.teto, null);
  assert.ok(t.barras.every((b) => b.retalho === (b.sobra_cm > 0 && b.sobra_cm < 100)), 'retalho pela sobra do perfil');
  const guardar = Math.round(t.barras.filter((b) => !(b.sobra_cm > 0 && b.sobra_cm < 100)).reduce((s, b) => s + b.sobra_cm, 0)) / 100;
  assert.equal(t.sobra_guardar_m, Math.round(guardar * 100) / 100);
  const t0 = perfil(sem, 'Tubo 32mm');
  assert.ok(t.retalho_m >= t0.retalho_m, 'com a sobra mínima maior, mais sobra vira retalho');
  // os outros perfis: pela sobra geral (50), como antes
  for (const nome of ['Bandô Vision', 'Base Duo', 'Rolete Base Duo']) {
    const x = perfil(d, nome);
    assert.ok(x.barras.every((b) => b.retalho === (b.sobra_cm > 0 && b.sobra_cm < 50)), `${nome}: pela sobra geral`);
    assert.equal(x.limites, undefined);
  }
  assert.deepEqual(d.retalho_dos_perfis.por_perfil, [{ perfil: 'Tubo 32mm', sobra_minima_cm: 100 }]);
  // o planejado × consumido e o custo real: a linha do perfil diz a sobra dele
  const linhas = linhasPlanejadas(retratoDoPlano(d), { nivel: 'pedido' });
  const lt = linhas.find((l) => l.etapa === 'perfis' && l.detalhe.perfil === 'Tubo 32mm');
  assert.equal(lt.detalhe.sobra_minima_cm, 100);
  assert.equal(linhas.find((l) => l.etapa === 'perfis' && l.detalhe.perfil === 'Base Duo').detalhe.sobra_minima_cm, undefined);
  const etapas = compararConsumo(linhas, [], cfg()).etapas;
  const custo = custoDoPedido({ etapas, plano: retratoDoPlano(d), precos: null, cfg: cfg() });
  const ct = custo.etapas.flatMap((e) => e.linhas).find((l) => l.etapa === 'perfis' && /Tubo 32mm/.test(l.descricao));
  assert.match(ct.perda_explica, /retalhos menores que 1,00 m, a sobra mínima deste perfil/);
  assert.equal(ct.sobra_volta, t.sobra_guardar_m);
  assert.deepEqual(custo.parametros.sobra_minima_por_perfil, [{ perfil: 'Tubo 32mm', sobra_minima_cm: 100 }]);
  const cb = custo.etapas.flatMap((e) => e.linhas).find((l) => l.etapa === 'perfis' && /Base Duo/.test(l.descricao));
  assert.match(cb.perda_explica, /retalhos menores que 0,50 m\)/);
});

test('sobra mínima só no perfil (a geral zerada): a arrumação sem retalho vale para ELE; os outros ficam como sempre', () => {
  const sem = montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 0 } } }) });
  const d = montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 0 } }, perfis_limites: { 'rolete base duo': { sobra_minima_cm: 60 } } }) });
  assert.equal(sem.retalho_dos_perfis.ligado, false);
  assert.equal(d.retalho_dos_perfis.ligado, true);
  assert.equal(d.retalho_dos_perfis.sobra_minima_cm, 0);
  assert.deepEqual(d.retalho_dos_perfis.por_perfil, [{ perfil: 'Rolete Base Duo', sobra_minima_cm: 60 }]);
  const r = perfil(d, 'Rolete Base Duo');
  assert.ok(r.barras.every((b) => b.retalho === (b.sobra_cm > 0 && b.sobra_cm < 60)));
  for (const x of d.perfis.filter((y) => y.perfil !== 'Rolete Base Duo')) assert.ok(x.barras.every((b) => !b.retalho), `${x.perfil}: sem sobra mínima, nada é retalho`);
});

test('barras JÁ CORTADAS: não mudam e não entram na conta do teto', () => {
  const d0 = montar({ cfg: cfg() });
  const retrato = retratoDoPlano(d0);
  const barras3 = Object.fromEntries(retrato.perfis.map((x) => [x.perfil, [1, 2, 3]]));
  const travado = travadoDoPlano(retrato, null, { tecido: { rodadas: [], pecas: [] }, perfis: { rodadas: [], pecas: [], barras: barras3 } });
  assert.ok(travado);
  const d = montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 1 } } }), travado });
  const b = perfil(d, 'Bandô Vision');
  const antes = retrato.perfis.find((y) => y.perfil === 'Bandô Vision');
  const trav = b.barras.filter((x) => x.travada);
  assert.equal(trav.length, 3);
  trav.forEach((x, i) => assert.deepEqual(x.cortes.map((c) => [c.id, c.cm]), antes.barras[i].cortes.map((c) => [c.id, c.cm]), `a barra travada ${i + 1} mudou`));
  assert.equal(b.limites.barras_a_cortar, b.n_barras - 3, 'a conta do teto é só das barras a cortar');
  const novas = b.barras.filter((x) => !x.travada);
  assert.equal(b.limites.perda, perdaDasBarras(novas, b.barra_m, 50).pct_papel);
  if (b.limites.arrumacao === 'menor_perda') assert.ok(novas.every((x) => !x.tecido), 'as barras novas no encaixe de menor perda');
  // nenhum corte travado sai de novo
  const k = (x) => `${x.id}|${x.cm}`;
  const travCortes = new Set(trav.flatMap((x) => x.cortes.map(k)));
  assert.equal(novas.flatMap((x) => x.cortes.map(k)).filter((c) => travCortes.has(c)).length, 0);
});

test('plano emitido: "os limites do perfil mudaram" só quando o plano DAQUELE perfil muda', () => {
  const sem = retratoDoPlano(montar({ cfg: cfg() }));
  // teto que tira o bandô da arrumação: o plano dele muda → diz os limites
  const com = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 1 } } }) }));
  const dif = diferencasDoPlano(sem, com);
  assert.ok(dif.itens.some((t) => /^Os limites do perfil Bandô Vision mudaram: perda tolerável sem teto → 1,0%/.test(t)), dif.itens.join(' | '));
  // teto folgado: o plano é o mesmo → nada a dizer (não pede reemissão)
  const folgado = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 50 } } }) }));
  const d2 = diferencasDoPlano(sem, folgado);
  assert.ok(!d2.itens.some((t) => /limites do perfil/.test(t)), d2.itens.join(' | '));
  assert.equal(d2.iguais, true);
  // a sobra mínima do perfil que muda o retalho: diz
  const sobra = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { sobra_minima_cm: 100 } } }) }));
  const d3 = diferencasDoPlano(sem, sobra);
  if (perfil(sobra, 'Tubo 32mm').barras.some((b) => b.retalho) !== perfil(sem, 'Tubo 32mm').barras.some((b) => b.retalho) || cortesDe(perfil(sobra, 'Tubo 32mm')) !== cortesDe(perfil(sem, 'Tubo 32mm'))) {
    assert.ok(d3.itens.some((t) => /^Os limites do perfil Tubo 32mm mudaram: sobra mínima 50,0 → 100,0 cm/.test(t)), d3.itens.join(' | '));
  }
});

test('a lista dos perfis para os Parâmetros: Estruturas, planos emitidos e limites gravados, com a perda do último plano', () => {
  const d = retratoDoPlano(montar({ cfg: cfg() }));
  const barras = new Map([['bando vision', new Map([[6, 30], [5.8, 2]])]]);
  const lista = perfisParaOsLimites({
    materiais: [{ material: 'Bandô Vision', estruturas: 3 }, { material: 'Trilho Plus', estruturas: 1 }],
    barras,
    planos: [{ pedido: 'PED-X', versao: 2, quando: '2026-12-12', perfis: d.perfis }, { pedido: 'PED-VELHO', versao: 1, quando: '2026-12-01', perfis: d.perfis.slice(0, 1).map((x) => ({ ...x, barras: [] })) }],
    limites: { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 80, perda_max_pct: null }, 'perfil antigo': { nome: 'Perfil Antigo', sobra_minima_cm: null, perda_max_pct: 2 } },
  });
  const by = new Map(lista.map((x) => [x.chave, x]));
  assert.equal(lista[0].material, 'Bandô Vision', 'os das Estruturas primeiro');
  assert.equal(by.get('bando vision').barra_m, 6, 'a barra mais usada no cadastro');
  assert.deepEqual(by.get('bando vision').barras_m, [5.8, 6]);
  assert.deepEqual(by.get('bando vision').limite, { sobra_minima_cm: 80, perda_max_pct: null });
  const bv = d.perfis.find((x) => x.perfil === 'Bandô Vision');
  assert.equal(by.get('bando vision').ultimo_plano.pedido, 'PED-X', 'o plano MAIS NOVO');
  assert.equal(by.get('bando vision').ultimo_plano.perda_pct, perdaDoPapel(bv).pct);
  assert.equal(by.get('trilho plus').ultimo_plano, null, 'perfil sem plano emitido');
  assert.equal(by.get('tubo 32mm').origem, 'plano', 'perfil só dos planos (sem Estrutura)');
  assert.equal(by.get('perfil antigo').origem, 'parametro');
  // o perfil separado por cor ("Bandô Vision — Branco") é o material "Bandô Vision"
  const porCor = perfisParaOsLimites({ materiais: [{ material: 'Bandô Vision', estruturas: 1 }], planos: [{ pedido: 'P', versao: 1, perfis: [{ ...bv, perfil: 'Bandô Vision — Branco' }, { ...bv, perfil: 'Bandô Vision — Preto' }] }] });
  assert.equal(porCor.length, 1);
  assert.equal(porCor[0].ultimo_plano.barras, bv.barras.length * 2, 'as cores do mesmo material somadas');
});
