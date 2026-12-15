/**
 * 15/12/2026 — AS RODADAS SÓ DO QUE FALTA (relato do cliente com o PED-2026/0025, no "2 Corte dos perfis": "a sequência do corte
 * está embaralhada em algumas rodadas. e a rodada 4 não está aparecendo" — "o que já foi cortado não deve entrar nas rodadas,
 * acredito que o problema seja esse"). Sem banco, sem rede: o pedido sintético do 2026/1453 (partes, cômodos, 4 perfis), o plano
 * emitido, a BAIXA do corte (o tecido e os perfis das rodadas 1 e 2, e o tecido de uma faixa da rodada 3 — os perfis dela não) e
 * o "Replanejar só os perfis".
 * O que vale:
 *   · as rodadas contam só o que FALTA cortar — tecido e perfis; a rodada que só tinha corte já feito sai; `numero` = 1, 2, 3… sem
 *     buraco (o nº que todos os documentos e as etiquetas imprimem); a parte com o corte todo feito não ocupa rodada (null);
 *   · nos perfis casados com o tecido, CADA RODADA FECHA AS SUAS BARRAS (nenhuma barra leva peça de duas rodadas) e a janela só
 *     completa a barra com peça da mesma rodada — a peça tem todos os perfis numa rodada só, a do tecido dela;
 *   · as barras já cortadas vêm à parte, antes das novas, com o nº delas; as novas crescem na ordem e nunca repetem o nº de uma
 *     cortada.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as PROD from '../src/producao.js';
import { producaoCfg } from '../src/estrutura-peca.js';
import { retratoDoPlano, diferencasDoPlano } from '../src/plano-emitido.js';
import { sequenciasDoPlano, rodadasDoPlano } from '../src/sequencia-plano.js';

const { montarProducao, travadoDoPlano } = PROD;
const SETORES = [{ id: 1, nome: 'Corte Perfil', ordem: 10, ordem_corte: true }, { id: 3, nome: 'Corte Tecido RL', ordem: 15, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const PERFIS = [['Bandô Vision', -0.6], ['Base Duo', -2.8], ['Rolete Base Duo', -3.2], ['Tubo 32mm', -2.8]];

/**
 * o pedido: `nPartes` partes, cômodos de 2 a 8 peças da mesma medida, espalhados pelos rolos de 3,00 m (2 peças por faixa);
 * `folgas` = as margens de produção que o Núcleo devolve na lista de materiais (ponta da barra, serra) — sem elas a perda é zero
 */
function pedido({ nPartes = 4, comodosPorParte = 6, semente = 7, folgas = null } = {}) {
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
    ...(folgas ? { parametros: { folgas_producao: folgas } } : {}),
  } };
  return { itens, pecas, plano, lista };
}


const montar = (extra = {}, Q) => montarProducao({ pedido: 'PED-X', itens: Q.itens, pecas: Q.pecas, plano: Q.plano, lista: Q.lista, setores: SETORES, porPartes: true, ...extra });
const cfg = (o = {}) => producaoCfg({ consumo: { sobra_minima: { perfil_cm: 50 } }, ...o });

/**
 * o caminho do cliente: emite (v1), dá baixa e replaneja só os perfis. A baixa: o tecido e os perfis das rodadas 1 e 2 (elas ficam
 * sem nada a cortar) e o tecido da 1ª faixa da rodada 3 — os perfis das peças dela não (as peças com o tecido JÁ CORTADO)
 */
function cenario(c = {}, semente = 7) {
  const Q = pedido({ nPartes: 5, comodosPorParte: 5, semente });
  const v1 = retratoDoPlano({ ...montar({ cfg: cfg(c) }, Q), gerado_em: 'x' });
  const rolo3 = v1.tecido.flatMap((t) => t.larguras).flatMap((l) => l.rolos).find((r) => r.rodada === 3);
  const daFaixa = rolo3.faixas[0].pecas.map((y) => Number(y.id));
  const travado = travadoDoPlano(v1, null, { tecido: { rodadas: [1, 2], pecas: daFaixa }, perfis: { rodadas: [1, 2], pecas: [] } });
  const tecidoEmitido = { versao: 1, tecido: v1.tecido, pecas: v1.pecas, partes: v1.partes, sequencia: v1.sequencia };
  const d = montar({ cfg: cfg(c), travado, tecidoEmitido }, Q);
  return { Q, v1, travado, d };
}
const MODOS = [['tecido', 0], ['rolo', 0], ['rolo', 2]];

/** a rodada em que a peça tem os perfis A CORTAR (barras não travadas) — por perfil */
function rodadasDosPerfis(d) {
  const m = new Map();
  for (const x of d.perfis) for (const b of x.barras) {
    if (b.travada) continue;
    for (const c of b.cortes) { const k = Number(c.id); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(b.rodada); }
  }
  return m;
}

test('o já cortado NÃO entra nas rodadas: numeração 1, 2, 3… sem buraco, só do que falta cortar', () => {
  for (const [ordem, janela] of MODOS) {
    const { d } = cenario({ perfis_casados_ordem: ordem, perfis_casados_janela: janela });
    const tag = `${ordem}/${janela}`;
    assert.equal(d.sequencia, 'partes');
    assert.ok(d.rodadas.every((r) => 'numero' in r), `${tag}: toda rodada diz o nº do papel (numero)`);
    const numeradas = d.rodadas.filter((r) => r.numero != null);
    assert.deepEqual(numeradas.map((r) => r.numero), numeradas.map((_, i) => i + 1), `${tag}: 1, 2, 3… sem buraco`);
    assert.deepEqual(numeradas.map((r) => r.n), [...numeradas.map((r) => r.n)].sort((a, b) => a - b), `${tag}: na ordem das partes`);
    // as rodadas 1 e 2 (o tecido e os perfis delas cortados) saem da numeração; a 3 vira a 1
    for (const n of [1, 2]) {
      const r = d.rodadas.find((x) => x.n === n);
      assert.equal(r.numero, null, `${tag}: a rodada ${n}, só com corte já feito, não sai`);
      assert.deepEqual([r.tecido, r.perfis, r.libera], [[], [], []], `${tag}: nada a cortar nem a liberar na rodada ${n}`);
    }
    assert.equal(d.rodadas.find((r) => r.n === 3).numero, 1, `${tag}: a rodada 3 é a 1ª do papel`);
    assert.equal(d.perfis_casados.rodada_atual, 3, `${tag}: os perfis das peças com o tecido já cortado na rodada 3`);
    // nenhuma barra cortada e nenhuma faixa cortada dentro de rodada
    const travadas = new Map(d.perfis.map((x) => [x.perfil, new Set(x.barras.filter((b) => b.travada).map((b) => b.n))]));
    for (const r of d.rodadas) {
      for (const y of r.perfis) assert.ok(y.barras.every((n) => !travadas.get(y.perfil).has(n)), `${tag}: rodada ${r.n} sem barra já cortada de ${y.perfil}`);
      for (const y of r.tecido) {
        const l = d.tecido.flatMap((t) => t.larguras).find((z) => Number(z.largura_rolo) === Number(y.largura_rolo));
        const aCortar = l.rolos.filter((ro) => y.rolos.includes(ro.n)).reduce((s, ro) => s + ro.faixas.filter((f) => !f.travada).length, 0);
        assert.equal(y.faixas, aCortar, `${tag}: rodada ${r.n} conta só as faixas a cortar`);
      }
    }
    // a parte com o corte todo feito: sem rodada (null) e fora do "libera" de todas
    for (const nome of ['PARTE 1', 'PARTE 2']) {
      const p = d.partes.find((x) => x.parte === nome);
      assert.equal(p.cortada_na_rodada, null, `${tag}: ${nome} já cortada`);
      assert.deepEqual([p.corte.rolos, p.corte.barras, p.corte.fora_do_plano], [0, 0, 0], `${tag}: nada da ${nome} a cortar`);
      assert.ok(!d.rodadas.some((r) => r.libera.includes(nome)));
    }
    // cada parte que falta é liberada por uma rodada que sai no papel
    for (const p of d.partes.filter((x) => x.cortada_na_rodada != null)) assert.ok(numeradas.some((r) => r.libera.includes(p.parte)), `${tag}: ${p.parte} liberada numa rodada do papel`);
  }
});

test('perfis casados: cada rodada fecha as suas barras — a peça tem todos os perfis numa rodada só, a do tecido dela', () => {
  for (const [ordem, janela] of MODOS) {
    for (const comBaixa of [false, true]) {
      const tag = `${ordem}/${janela}${comBaixa ? ' com baixa' : ''}`;
      const Q = pedido({ nPartes: 5, comodosPorParte: 5, semente: 7 });
      const d = comBaixa ? cenario({ perfis_casados_ordem: ordem, perfis_casados_janela: janela }).d : montar({ cfg: cfg({ perfis_casados_ordem: ordem, perfis_casados_janela: janela }) }, Q);
      assert.ok(d.perfis_casados && d.perfis_casados.barras != null, `${tag}: casado com o tecido`);
      const g0 = new Set((d.perfis_casados.grupos || []).filter((g) => g.cortado).length ? d.pecas.filter((p) => p.tecido && p.tecido.travado).map((p) => Number(p.id)) : []);
      for (const [id, rs] of rodadasDosPerfis(d)) {
        assert.equal(rs.size, 1, `${tag}: a peça ${id} tem os perfis em ${[...rs].join(' e ')}`);
        const p = d.pecas.find((x) => Number(x.id) === id);
        const esperada = g0.has(id) ? d.perfis_casados.rodada_atual : p.tecido.rodada;
        assert.equal([...rs][0], esperada, `${tag}: a peça ${id} nos perfis na rodada do tecido dela`);
      }
      // a ordem das barras: rodada a rodada
      for (const x of d.perfis) {
        const novas = x.barras.filter((b) => !b.travada);
        assert.deepEqual(novas.map((b) => b.rodada), [...novas.map((b) => b.rodada)].sort((a, b) => a - b), `${tag}: ${x.perfil} rodada a rodada`);
      }
    }
  }
});

test('na ORDEM DO TECIDO, rodada a rodada, as peças de cada perfil saem na ordem das linhas do Corte do tecido', () => {
  const c = { perfis_casados_ordem: 'tecido', perfis_casados_janela: 0 };
  for (const d of [cenario(c).d, montar({ cfg: cfg(c) }, pedido({ nPartes: 5, comodosPorParte: 5, semente: 7 }))]) {
  // a ordem do Corte do tecido de cada rodada (rolo → faixa → peça), só as peças com perfil por cortar; o tecido já cortado primeiro
  const comPerfil = rodadasDosPerfis(d);
  const cortado = d.pecas.filter((p) => p.tecido && p.tecido.travado && comPerfil.has(Number(p.id))).map((p) => Number(p.id));
  for (const r of d.rodadas) {
    const doTecido = [];
    for (const t of d.tecido) for (const l of t.larguras) for (const ro of l.rolos.filter((z) => z.rodada === r.n)) for (const f of ro.faixas.filter((z) => !z.travada)) for (const y of f.pecas) if (comPerfil.has(Number(y.id))) doTecido.push(Number(y.id));
    const semRolo = d.pecas.filter((p) => p.tecido.rolo_m == null && p.tecido.rodada === r.n && comPerfil.has(Number(p.id))).map((p) => Number(p.id));
    const esperado = [...(r.n === d.perfis_casados.rodada_atual ? cortado : []), ...doTecido, ...semRolo];
    for (const x of d.perfis) {
      const seq = []; for (const b of x.barras.filter((z) => !z.travada && z.rodada === r.n)) for (const c of b.cortes) if (!seq.includes(Number(c.id))) seq.push(Number(c.id));
      assert.deepEqual(seq, esperado.filter((id) => seq.includes(id)), `${x.perfil}, rodada ${r.n}: a ordem do tecido (nenhuma peça de outra rodada)`);
    }
  }
  }
});

test('as barras já cortadas vêm à parte, com o nº delas; as novas crescem na ordem e nunca repetem o nº de uma cortada', () => {
  for (const [ordem, janela] of MODOS) {
    const { d, v1 } = cenario({ perfis_casados_ordem: ordem, perfis_casados_janela: janela });
    for (const x of d.perfis) {
      const tag = `${ordem}/${janela} ${x.perfil}`;
      const i = x.barras.findIndex((b) => !b.travada);
      assert.ok(i < 0 || x.barras.slice(i).every((b) => !b.travada), `${tag}: as cortadas antes de todas as novas`);
      const cortadas = x.barras.filter((b) => b.travada);
      const antes = v1.perfis.find((y) => y.perfil === x.perfil).barras.filter((b) => b.rodada <= 2).map((b) => b.n);
      assert.deepEqual(cortadas.map((b) => b.n).sort((a, b) => a - b), [...antes].sort((a, b) => a - b), `${tag}: as cortadas com o nº do papel`);
      const novas = x.barras.filter((b) => !b.travada).map((b) => b.n);
      assert.deepEqual(novas, [...novas].sort((a, b) => a - b), `${tag}: as novas crescem na ordem`);
      assert.ok(novas.every((n) => !antes.includes(n)), `${tag}: nenhuma nova com o nº de uma cortada`);
    }
  }
});

test('o caminho do cliente (o plano emitido SEM casar, a baixa dos perfis das rodadas 1 e 2 e de um rolo): as cortadas à parte, as novas rodada a rodada', () => {
  // o PED-2026/0025: o plano da v2 (10/12) com as barras pela parte; cortados os perfis das rodadas 1 e 2 e o tecido de um rolo da
  // rodada 1; "só os perfis" com os perfis casados — as peças da rodada 1 que faltam têm as barras NOVAS na rodada 1 (antes das
  // barras já cortadas da rodada 2, na conta de antes: o papel "mostrar tudo" saía 1…14, 34…37, 15…33)
  for (const [ordem, janela] of MODOS) {
    const tag = `${ordem}/${janela}`;
    const Q = pedido({ nPartes: 5, comodosPorParte: 5, semente: 7 });
    const v1 = retratoDoPlano({ ...montar({ cfg: cfg({ perfis_casados_com_tecido: false }) }, Q), gerado_em: 'x' });
    const rolo1 = v1.tecido.flatMap((t) => t.larguras).flatMap((l) => l.rolos).find((r) => r.rodada === 1);
    const doRolo = rolo1.faixas.flatMap((f) => f.pecas.map((y) => Number(y.id)));
    const travado = travadoDoPlano(v1, null, { tecido: { rodadas: [], pecas: doRolo }, perfis: { rodadas: [1, 2], pecas: [] } });
    const d = montar({ cfg: cfg({ perfis_casados_ordem: ordem, perfis_casados_janela: janela }), travado, tecidoEmitido: { versao: 1, tecido: v1.tecido, pecas: v1.pecas, partes: v1.partes, sequencia: v1.sequencia } }, Q);
    for (const x of d.perfis) {
      const i = x.barras.findIndex((b) => !b.travada);
      assert.ok(i < 0 || x.barras.slice(i).every((b) => !b.travada), `${tag} ${x.perfil}: as cortadas antes de todas as novas`);
      const cortadas = x.barras.filter((b) => b.travada).map((b) => b.n);
      const novas = x.barras.filter((b) => !b.travada);
      assert.deepEqual(novas.map((b) => b.n), [...novas.map((b) => b.n)].sort((a, b) => a - b), `${tag} ${x.perfil}: as novas crescem na ordem`);
      assert.ok(novas.every((b) => !cortadas.includes(b.n)), `${tag} ${x.perfil}: nenhuma nova com o nº de uma cortada`);
      assert.deepEqual(novas.map((b) => b.rodada), [...novas.map((b) => b.rodada)].sort((a, b) => a - b), `${tag} ${x.perfil}: rodada a rodada`);
    }
    assert.ok(d.perfis.some((x) => x.barras.some((b) => !b.travada && b.rodada === 1)), `${tag}: o cenário — barras novas na rodada 1`);
    for (const [id, rs] of rodadasDosPerfis(d)) assert.equal(rs.size, 1, `${tag}: a peça ${id} tem os perfis numa rodada só`);
    const numeradas = d.rodadas.filter((r) => r.numero != null);
    assert.deepEqual(numeradas.map((r) => r.numero), numeradas.map((_, k) => k + 1), `${tag}: 1, 2, 3… sem buraco`);
  }
});

test('as etiquetas seguem o papel: a rodada do Corte dos perfis é o nº do papel; o já cortado vai para o fim', () => {
  const { d } = cenario({ perfis_casados_ordem: 'tecido', perfis_casados_janela: 0 });
  const numero = new Map(d.rodadas.map((r) => [r.n, r.numero]));
  const rds = rodadasDoPlano(d);
  assert.deepEqual(rds.map((r) => r.numero), rds.map((_, i) => i + 1), 'as rodadas das etiquetas = as do papel');
  const s = sequenciasDoPlano(d);
  const comRodada = s.perfis.filter((x) => x.rodada_n != null);
  const travadaSo = new Set(); const aCortar = new Set();
  for (const x of d.perfis) for (const b of x.barras) for (const c of b.cortes) (b.travada ? travadaSo : aCortar).add(Number(c.id));
  for (const id of aCortar) travadaSo.delete(id);
  for (const e of comRodada) {
    const p = rodadasDosPerfis(d).get(e.id);
    assert.ok(p, `a peça ${e.id} tem perfil a cortar`);
    assert.equal(e.rodada_n, numero.get([...p][0]), `a peça ${e.id} na rodada do papel`);
    assert.equal(e.rodada_total, rds.length);
  }
  // as peças só com barras já cortadas vêm depois de todas as das rodadas
  const ultimaComRodada = s.perfis.map((x) => x.rodada_n != null).lastIndexOf(true);
  s.perfis.forEach((e, i) => { if (travadaSo.has(e.id)) assert.ok(i > ultimaComRodada, `a peça ${e.id} (já cortada) no fim`); });
  // no tecido, a faixa cortada também vai para o fim (o bloco JÁ CORTADO)
  const faixaCortada = new Set(); for (const t of d.tecido) for (const l of t.larguras) for (const ro of l.rolos) for (const f of ro.faixas) if (f.travada) for (const y of f.pecas) faixaCortada.add(Number(y.id));
  const ordemT = s.tecido.filter((x) => !x.sem_posicao).map((x) => x.id);
  const primeiraCortada = ordemT.findIndex((id) => faixaCortada.has(id));
  assert.ok(primeiraCortada > 0, 'o cenário tem tecido cortado');
  assert.ok(ordemT.slice(primeiraCortada).every((id) => faixaCortada.has(id)), 'as do tecido cortado vêm depois das a cortar');
});

test('o nº das rodadas no papel: o plano de agora (numero) e o emitido antes da 15/12 (a regra de então, com as mantidas)', () => {
  assert.equal(typeof PROD.numeracaoDasRodadas, 'function', 'numeracaoDasRodadas existe');
  const { numeracaoDasRodadas } = PROD;
  const antigo = [
    { n: 1, tecido: [{}], perfis: [], libera: ['A'] }, { n: 2, tecido: [], perfis: [], libera: [], manter: true },
    { n: 3, tecido: [], perfis: [], libera: [] }, { n: 4, tecido: [], perfis: [{}], libera: ['B'] },
  ];
  assert.deepEqual([...numeracaoDasRodadas(antigo)], [[1, 1], [2, 2], [4, 3]], 'a mantida conta (como a tela numerava), a vazia não');
  const novo = [{ n: 1, numero: 1 }, { n: 2, numero: null, manter: true }, { n: 3, numero: 2 }];
  assert.deepEqual([...numeracaoDasRodadas(novo)], [[1, 1], [3, 2]], 'com `numero`, ele manda');
  assert.deepEqual([...numeracaoDasRodadas(null)], []);
});

test('a conferência diz quando a NUMERAÇÃO DAS RODADAS muda (reimprimir os dois documentos de corte)', () => {
  const { v1, d } = cenario({ perfis_casados_ordem: 'tecido', perfis_casados_janela: 0 });
  const dif = diferencasDoPlano(v1, retratoDoPlano({ ...d, gerado_em: 'x' }));
  const frase = dif.itens.find((t) => /^A NUMERAÇÃO DAS RODADAS mudou/.test(t));
  assert.ok(frase, dif.itens.join(' | '));
  assert.match(frase, /PARTE 1: rodada 1 → nada a cortar — sai das rodadas; PARTE 2: rodada 2 → nada a cortar — sai das rodadas; PARTE 3: rodada 3 → rodada 1/);
  assert.match(frase, /Reimprima o Corte do tecido e o Corte dos perfis/);
  assert.match(frase, /só ganha número a rodada que ainda tem o que cortar/);
  // a rodada que saiu não vira "rodada 1 → nenhuma parte" na frase do que cada rodada libera (o nº 1 agora é o da PARTE 3)
  assert.ok(!dif.itens.some((t) => /libera para a montagem mudou/.test(t)), dif.itens.join(' | '));
  // o mesmo plano: nada a dizer
  assert.ok(!diferencasDoPlano(retratoDoPlano({ ...d, gerado_em: 'x' }), retratoDoPlano({ ...d, gerado_em: 'y' })).itens.some((t) => /NUMERAÇÃO DAS RODADAS/.test(t)));
});
