/**
 * 12/12/2026 — OS PERFIS CASADOS COM O TECIDO (relato do cliente com o PED-2026/0025: dois rolos de tecido cortados e as 14
 * primeiras barras de cada perfil cortadas não formavam peças — "se os perfis não estiverem cortados a montagem não consegue
 * montar a peça cortada pelo tecido"). Sem banco, sem rede: um pedido sintético no formato do 2026/1453 (partes, cômodos
 * espalhados pelos rolos, 4 perfis por peça) montado por `montarProducao`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { producaoCfg } from '../src/estrutura-peca.js';
import { montarProducao, sequenciaCasada, travadoDoPlano } from '../src/producao.js';
import { retratoDoPlano } from '../src/plano-emitido.js';

const SETORES = [{ id: 1, nome: 'Corte Perfil', ordem: 10, ordem_corte: true }, { id: 3, nome: 'Corte Tecido RL', ordem: 15, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
// as medidas de corte de cada perfil (cm), como a Estrutura do sheer com bandô
const PERFIS = [['Bandô Vision', -0.6], ['Base Duo', -2.8], ['Rolete Base Duo', -3.2], ['Tubo 32mm', -2.8]];

/**
 * O pedido: `nPartes` partes; cada parte com cômodos de 2 a 8 peças da MESMA medida; os cômodos espalhados pelos rolos de
 * 3,00 m (duas peças por faixa), misturando partes como no plano por rolo físico do Núcleo.
 */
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
  // o plano de corte por peça (Núcleo): os perfis e o tecido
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
  // os rolos: os cômodos embaralhados (a ordem do plano mistura as partes), duas peças por faixa, 50 m por rolo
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
const montar = (extra = {}) => montarProducao({ pedido: 'PED-X', itens: P.itens, pecas: P.pecas, plano: P.plano, lista: P.lista, setores: SETORES, porPartes: true, ...extra });
const cfg = (o = {}) => producaoCfg({ consumo: { sobra_minima: { perfil_cm: 50 } }, ...o });

/** a ordem dos rolos no documento Corte do tecido: id da peça → índice do rolo (0, 1, …) */
function ordemDosRolos(d) {
  const pos = new Map(); let i = 0;
  for (const r of d.rodadas.length ? d.rodadas : [{ n: null }]) {
    for (const t of d.tecido) for (const l of t.larguras) for (const ro of l.rolos) {
      if (r.n != null && ro.rodada !== r.n) continue;
      for (const f of ro.faixas) for (const x of f.pecas) if (!pos.has(Number(x.id))) pos.set(Number(x.id), i);
      i += 1;
    }
  }
  return pos;
}
/** em cada perfil: a posição (nº da barra) em que cada peça tem o ÚLTIMO corte */
function ultimaBarra(perfil) {
  const m = new Map();
  perfil.barras.forEach((b, i) => { for (const c of b.cortes) m.set(Number(c.id), Math.max(m.get(Number(c.id)) || 0, i + 1)); });
  return m;
}

test('casados: as barras seguem os rolos do tecido — cortadas as barras de um rolo, as peças dele têm todos os perfis', () => {
  const d = montar({ cfg: cfg() });
  assert.equal(d.perfis_casados.ligado, true);
  assert.ok(d.perfis_casados.grupos.length > 3, 'um grupo por rolo do tecido');
  const rolo = ordemDosRolos(d);
  for (const x of d.perfis) {
    const ult = ultimaBarra(x);
    // (a) as barras andam na ordem dos rolos (o grupo da barra nunca volta)
    const chaves = x.barras.map((b) => b.tecido && b.tecido.chave);
    const idx = chaves.map((k) => d.perfis_casados.grupos.findIndex((g) => g.chave === k));
    assert.ok(idx.every((v) => v >= 0), `${x.perfil}: toda barra diz o rolo do tecido`);
    for (let i = 1; i < idx.length; i += 1) assert.ok(idx[i] >= idx[i - 1], `${x.perfil}: a barra ${i + 1} volta a um rolo anterior`);
    // (b) a última barra de que um rolo precisa nunca passa da primeira barra do rolo seguinte + o que ele completa
    const porRolo = new Map();
    for (const [id, r] of rolo) if (ult.has(id)) porRolo.set(r, Math.max(porRolo.get(r) || 0, ult.get(id)));
    const ordenados = [...porRolo.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
    for (let i = 1; i < ordenados.length; i += 1) assert.ok(ordenados[i] >= ordenados[i - 1], `${x.perfil}: o rolo ${i + 1} fica pronto antes do anterior`);
    // (c) a peça nunca sai numa barra de um rolo DEPOIS do dela — só no dela ou até `janela` rolos ANTES (a sobra da barra
    // completada com os próximos rolos). Aqui não há tecido já cortado nem peça sem rolo: o grupo é o rolo do documento.
    for (const b of x.barras) {
      const gB = d.perfis_casados.grupos.findIndex((g) => g.chave === b.tecido.chave);
      for (const c of b.cortes) {
        const gP = rolo.get(Number(c.id));
        assert.ok(gB <= gP, `${x.perfil}: a peça ${c.id} (rolo ${gP + 1}) sai numa barra do rolo ${gB + 1} — depois do tecido dela`);
        assert.ok(gB >= gP - d.perfis_casados.janela, `${x.perfil}: a peça ${c.id} (rolo ${gP + 1}) sai cedo demais (rolo ${gB + 1})`);
      }
    }
  }
});

test('casados: a MESMA sequência de peças em todos os perfis (contrato com a bancada, 09/12)', () => {
  const d = montar({ cfg: cfg() });
  const ordem = (x) => { const v = []; const s = new Set(); for (const b of x.barras) for (const c of b.cortes) if (!s.has(c.id)) { s.add(c.id); v.push(Number(c.id)); } return v; };
  const ref = ordem(d.perfis[0]);
  for (const x of d.perfis.slice(1)) {
    const o = ordem(x);
    assert.deepEqual(o, ref.filter((id) => o.includes(id)), `${x.perfil} fora da sequência de ${d.perfis[0].perfil}`);
  }
  assert.equal(d.serra_dos_perfis.ligada, false, 'casado: a ordem é a do tecido (a ordem para a serra não se aplica)');
});

test('casados: custo em barras pequeno e dito no documento; desligado = o plano de antes', () => {
  const d = montar({ cfg: cfg() });
  const sem = montar({ cfg: cfg({ perfis_casados_com_tecido: false }) });
  const barras = (x) => x.perfis.reduce((s, p) => s + p.n_barras, 0);
  assert.equal(sem.perfis_casados.aplicado, false);
  assert.equal(d.perfis_casados.barras, barras(d));
  // o "sem casar" é o plano que sairia hoje (com a ordem para a serra, quando ela vale)
  assert.equal(d.perfis_casados.barras_sem_casar, barras(sem));
  assert.ok(barras(d) <= Math.ceil(barras(sem) * 1.12), `casar custou ${barras(d) - barras(sem)} barras sobre ${barras(sem)}`);
  assert.ok(sem.perfis.every((x) => x.barras.every((b) => !b.tecido)), 'desligado: as barras não dizem rolo');
});

test('casados: janela — a sobra da barra só leva peças dos próximos rolos; janela 0 = só o próprio rolo', () => {
  const g = [{ ids: [1, 2, 3] }, { ids: [4, 5] }, { ids: [6] }, { ids: [7] }, { ids: [8] }];
  const med = (pares) => new Map(pares.map(([id, cm]) => [id, new Map([['bando vision', cm]])]));
  const medidas = med([[1, 200], [2, 200], [3, 150], [4, 60], [5, 300], [6, 40], [7, 40], [8, 40]]);
  const s0 = sequenciaCasada({ grupos: g, medidas, niveis: [['bando vision']], utilCm: 595, janela: 0 });
  assert.deepEqual(s0.ids, [1, 2, 3, 5, 4, 6, 7, 8]); assert.equal(s0.puxadas, 0);
  const s1 = sequenciaCasada({ grupos: g, medidas, niveis: [['bando vision']], utilCm: 595, janela: 1 });
  // o rolo 1 (200+200+150 = 550) completa com a peça de 40? não — só o rolo 2 está na janela: a de 60 não cabe (45 livres)
  assert.deepEqual(s1.ids.slice(0, 3), [1, 2, 3]);
  const s3 = sequenciaCasada({ grupos: g, medidas, niveis: [['bando vision']], utilCm: 595, janela: 3 });
  assert.ok(s3.ids.indexOf(6) < s3.ids.indexOf(5), 'a de 40 (rolo 3) completa a barra do rolo 1');
  assert.equal(s3.grupoDe.get(6), 0);
  assert.equal(s3.grupoDe.get(8), 1, 'o rolo 5 está fora da janela do rolo 1, mas dentro da do rolo 2');
  for (const [id, gi] of s3.grupoDe) { const orig = g.findIndex((x) => x.ids.includes(id)); assert.ok(gi <= orig && gi >= orig - 3, `peça ${id}`); }
});

test('casados: as peças com o tecido JÁ CORTADO saem primeiro; as barras já cortadas ficam como foram cortadas', () => {
  const d0 = montar({ cfg: cfg() });
  const retrato = retratoDoPlano(d0);
  // cortado: o 3º rolo do tecido (inteiro) e as 3 primeiras barras de cada perfil
  const rolo3 = retrato.tecido[0].larguras[0].rolos[2];
  const doRolo3 = rolo3.faixas.flatMap((f) => f.pecas.map((x) => Number(x.id)));
  const barras3 = Object.fromEntries(retrato.perfis.map((x) => [x.perfil, [1, 2, 3]]));
  const marcadasNasBarras = [...new Set(retrato.perfis.flatMap((x) => x.barras.slice(0, 3).flatMap((b) => b.cortes.map((c) => Number(c.id)))))];
  const travado = travadoDoPlano(retrato, null, { tecido: { rodadas: [], pecas: doRolo3 }, perfis: { rodadas: [], pecas: [], barras: barras3 } });
  assert.ok(travado, 'há o que travar');
  const d = montar({ cfg: cfg(), travado });
  // as barras travadas: as mesmas, na mesma ordem dos cortes, com JÁ CORTADA
  for (const x of d.perfis) {
    const antes = retrato.perfis.find((y) => y.perfil === x.perfil);
    const trav = x.barras.filter((b) => b.travada);
    assert.equal(trav.length, 3, `${x.perfil}: 3 barras travadas`);
    trav.forEach((b, i) => assert.deepEqual(b.cortes.map((c) => [c.id, c.cm]), antes.barras[i].cortes.map((c) => [c.id, c.cm])));
    // nenhum corte travado sai de novo
    const novos = x.barras.filter((b) => !b.travada).flatMap((b) => b.cortes.map((c) => `${c.id}|${c.cm}`));
    const travCortes = trav.flatMap((b) => b.cortes.map((c) => `${c.id}|${c.cm}`));
    assert.equal(novos.filter((k) => travCortes.includes(k)).length, 0, `${x.perfil}: corte cortado duas vezes`);
  }
  // as primeiras barras NOVAS de cada perfil são as das peças do rolo 3 que ainda não têm o perfil
  const g0 = d.perfis_casados.grupos[0];
  assert.equal(g0.cortado, true); assert.match(g0.rotulo, /JÁ CORTADO/);
  const faltam = doRolo3.filter((id) => !marcadasNasBarras.includes(id));
  assert.equal(d.perfis_casados.tecido_cortado, faltam.length);
  for (const x of d.perfis) {
    const novas = x.barras.filter((b) => !b.travada);
    // as barras do tecido já cortado vêm primeiro (elas podem completar a sobra com peças dos próximos rolos)
    const nG0 = novas.findIndex((b) => !b.tecido.cortado);
    assert.ok(nG0 > 0 && novas.slice(nG0).every((b) => !b.tecido.cortado), `${x.perfil}: as barras do tecido já cortado vêm primeiro, juntas`);
    const nasG0 = new Set(novas.slice(0, nG0).flatMap((b) => b.cortes.map((c) => Number(c.id))));
    const doPerfil = new Set(novas.flatMap((b) => b.cortes.map((c) => Number(c.id))));
    for (const id of faltam) if (doPerfil.has(id)) assert.ok(nasG0.has(id), `${x.perfil}: a peça ${id} (tecido cortado) ficou para depois`);
    assert.ok(novas.slice(0, nG0).every((b) => b.rodada === d.perfis_casados.rodada_atual));
  }
});

test('baixa por ROLO e por BARRA: o rolo dá baixa no tecido das peças dele; a barra só completa a peça com TODOS os perfis', async () => {
  const { baixaDoCorte } = await import('../src/corte-feito.js');
  const { chaveDoRolo } = await import('../src/producao.js');
  const retrato = retratoDoPlano(montar({ cfg: cfg() }));
  const l = retrato.tecido[0].larguras[0];
  const r2 = l.rolos[1];
  const chave = chaveDoRolo(l, r2, retrato.tecido[0]); // 14/12/2026 (R3-03): a chave do rolo a comprar leva o tecido
  const doRolo2 = r2.faixas.flatMap((f) => f.pecas.map((x) => Number(x.id)));
  // as 4 primeiras barras de 3 perfis; do Tubo 32mm, só as 2 primeiras
  const barras = Object.fromEntries(retrato.perfis.map((x) => [x.perfil, x.perfil === 'Tubo 32mm' ? [1, 2] : [1, 2, 3, 4]]));
  const fila = P.pecas.map((p) => ({ id: p.id, item_id: p.item_id, conclusao: null, roteiro: [], etapas: [] }));
  const b = baixaDoCorte({ retrato, marcas: { tecido: { rodadas: [], pecas: [], rolos: [chave] }, perfis: { rodadas: [], pecas: [], barras } }, pecas: fila, setores: SETORES });
  const reg = (setor) => b.registrar.filter((x) => x.setor === setor).map((x) => x.peca).sort((a, c) => a - c);
  assert.deepEqual(reg(3), [...doRolo2].sort((a, c) => a - c), 'Corte Tecido RL: as peças do rolo marcado');
  // perfis: a peça tem baixa só se TODAS as barras dela (em todos os perfis) estão entre as marcadas
  const barrasDaPeca = new Map();
  for (const x of retrato.perfis) x.barras.forEach((bb) => bb.cortes.forEach((c) => { const id = Number(c.id); if (!barrasDaPeca.has(id)) barrasDaPeca.set(id, []); barrasDaPeca.get(id).push([x.perfil, Number(bb.n)]); }));
  const completas = [...barrasDaPeca].filter(([, bs]) => bs.every(([pf, n]) => barras[pf].includes(n))).map(([id]) => id).sort((a, c) => a - c);
  assert.ok(completas.length > 0);
  assert.deepEqual(reg(1), completas, 'Corte Perfil: só as peças com todos os perfis cortados');
  const rl = b.rolos.find((x) => x.chave === chave);
  assert.equal(rl.marcado, true); assert.equal(rl.pecas, doRolo2.length);
  assert.deepEqual(b.perfis.find((x) => x.perfil === 'Tubo 32mm').marcadas, [1, 2]);
  // a reemissão trava EXATAMENTE as barras marcadas de cada perfil (o tubo 3 e 4 não), e as faixas do rolo
  const tv = travadoDoPlano(retrato, null, { tecido: { rolos: [chave] }, perfis: { barras } });
  for (const x of retrato.perfis) assert.equal(tv.barras.get(x.perfil.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')) ? tv.barras.get(x.perfil.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')).barras.length : 0, barras[x.perfil].length, x.perfil);
  assert.deepEqual([...tv.tecidoPecas].sort((a, c) => a - c), [...doRolo2].sort((a, c) => a - c));
});

test('replanejar SÓ OS PERFIS: o tecido emitido fica como estava (rolo, faixa, corte), as barras cortadas ficam, o resto casa', async () => {
  const { chaveDoRolo } = await import('../src/producao.js');
  const { tecidoDoPlanoMudou, tecidoEmitidoServe } = await import('../src/plano-emitido.js');
  // a emissão de hoje: o plano de SEMPRE (sequência pelo perfil de cima), já impresso na bancada
  const emitido = retratoDoPlano(montar({ cfg: cfg({ perfis_casados_com_tecido: false }) }));
  const l = emitido.tecido[0].larguras[0];
  const chave = chaveDoRolo(l, l.rolos[0]);
  const doRolo1 = new Set(l.rolos[0].faixas.flatMap((f) => f.pecas.map((x) => Number(x.id))));
  const barras = Object.fromEntries(emitido.perfis.map((x) => [x.perfil, [1, 2, 3]]));
  const travado = travadoDoPlano(emitido, null, { tecido: { rolos: [chave] }, perfis: { barras } });
  // o Núcleo NÃO é consultado para o tecido: a lista vem sem o plano do tecido
  const listaSem = { ...P.lista, data: { ...P.lista.data, plano_tecido: [] } };
  const d = montar({ cfg: cfg(), lista: listaSem, travado, tecidoEmitido: { versao: 12, tecido: emitido.tecido, pecas: emitido.pecas } });
  const agora = retratoDoPlano(d);
  const semTrava = (t) => JSON.parse(JSON.stringify(t, (k, v) => (k === 'travada' ? undefined : v)));
  assert.deepEqual(semTrava(agora.tecido), semTrava(emitido.tecido), 'o plano do tecido é o emitido, inteiro');
  assert.equal(tecidoDoPlanoMudou(emitido, agora).mudou, false, 'a trava do corte começado não dispara');
  for (const f of agora.tecido[0].larguras[0].rolos[0].faixas) assert.equal(f.travada, true, 'as faixas do rolo cortado: JÁ CORTADA');
  for (const p of agora.pecas) {
    const e = emitido.pecas.find((x) => x.id === p.id);
    for (const k of ['rolo_m', 'rolo_n', 'faixa_n', 'corte_largura_cm', 'corte_altura_cm', 'deitada']) assert.deepEqual(p.tecido[k], e.tecido[k], `peça ${p.id}: ${k}`);
    assert.equal(p.tecido.travado === true, doRolo1.has(Number(p.id)), `peça ${p.id}: o tecido cortado`);
  }
  assert.deepEqual(d.tecido_mantido, { versao: 12 });
  assert.equal(d.perfis_casados.ligado, true);
  // as barras 1 a 3 de cada perfil ficam como foram cortadas; as demais casam com os rolos
  for (const x of agora.perfis) {
    const ant = emitido.perfis.find((y) => y.perfil === x.perfil);
    for (const n of [1, 2, 3]) {
      const a = ant.barras.find((b) => b.n === n); const b = x.barras.find((bb) => bb.travada && JSON.stringify(bb.cortes.map((c) => [c.id, c.cm])) === JSON.stringify(a.cortes.map((c) => [c.id, c.cm])));
      assert.ok(b, `${x.perfil}: a barra ${n} já cortada continua igual`);
    }
  }
  // o tecido emitido serve ao pedido de agora; não serve com peça nova, medida ou cor mudada
  assert.equal(tecidoEmitidoServe(emitido, P.itens, P.pecas).ok, true);
  const outra = P.pecas.map((p, i) => (i === 0 ? { ...p, altura: p.altura + 10 } : p));
  const r1 = tecidoEmitidoServe(emitido, P.itens, outra);
  assert.equal(r1.ok, false); assert.deepEqual(r1.mudaram[0].o_que, ['altura']);
  assert.equal(tecidoEmitidoServe(emitido, P.itens, [...P.pecas, { ...P.pecas[0], id: 9999 }]).entram.length, 1);
  const cor = P.itens.map((it, i) => (i === 0 ? { ...it, cor_tecido: 'BEGE' } : it));
  assert.ok(tecidoEmitidoServe(emitido, cor, P.pecas).mudaram.length >= 1);
  assert.equal(tecidoEmitidoServe(emitido, P.itens, P.pecas.slice(1)).saem.length, 1);
});

test('revisão 12/12 — só os perfis: a ordem das partes (ou a sequência) mudada depois da emissão é acusada', async () => {
  const { ordemDoCorte } = await import('../src/plano-emitido.js');
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  assert.equal(ordemDoCorte(v12), ordemDoCorte(retratoDoPlano(montar({ cfg: cfg() }))), 'a mesma ordem: igual');
  const invertida = retratoDoPlano(montar({ cfg: cfg(), ordemPartes: ['PARTE 4', 'PARTE 3', 'PARTE 2', 'PARTE 1'] }));
  assert.notEqual(ordemDoCorte(v12), ordemDoCorte(invertida), 'ordem das partes trocada');
  assert.notEqual(ordemDoCorte(v12), ordemDoCorte(retratoDoPlano(montar({ cfg: cfg({ sequencia_de_corte: 'pedido' }) }))), 'sequência trocada');
  // 14/12/2026 (R2-02) — com a ordem trocada, o "só os perfis" MANTÉM o tecido emitido como está no papel (rolos, faixas, números e
  // rodadas) e segue a ordem da emissão — antes a cópia era renumerada (e por isso havia a recusa "volte a ordem das partes")
  for (const em of [{ versao: 12, tecido: v12.tecido, pecas: v12.pecas, sequencia: v12.sequencia, partes: v12.partes }, { versao: 12, tecido: v12.tecido, pecas: v12.pecas }]) {
    const d = montar({ cfg: cfg(), ordemPartes: ['PARTE 4', 'PARTE 3', 'PARTE 2', 'PARTE 1'], lista: { ...P.lista, data: { ...P.lista.data, plano_tecido: [] } }, tecidoEmitido: em });
    const { tecidoDoPlanoMudou } = await import('../src/plano-emitido.js');
    assert.equal(tecidoDoPlanoMudou(v12, retratoDoPlano(d)).mudou, false, 'o tecido emitido não muda');
    assert.equal(JSON.stringify(retratoDoPlano(d).tecido), JSON.stringify(v12.tecido), 'byte a byte');
  }
});

test('revisão 12/12 — casados SEM rodadas (pedido inteiro) com barras já cortadas: as cortadas primeiro, a mesma sequência, o tecido cortado na frente', async () => {
  const { chaveDoRolo } = await import('../src/producao.js');
  const c = cfg({ sequencia_de_corte: 'pedido' });
  const v12 = retratoDoPlano(montar({ cfg: c }));
  assert.equal(v12.sequencia, 'pedido');
  const l = v12.tecido[0].larguras[0];
  const chave = chaveDoRolo(l, l.rolos[1]);
  const doRolo = new Set(l.rolos[1].faixas.flatMap((f) => f.pecas.map((x) => Number(x.id))));
  const barras = Object.fromEntries(v12.perfis.map((x) => [x.perfil, [1, 2, 3]]));
  const d = montar({ cfg: c, travado: travadoDoPlano(v12, null, { tecido: { rolos: [chave] }, perfis: { barras } }) });
  const seq = (x) => { const v = []; const s = new Set(); for (const b of x.barras.filter((y) => !y.travada)) for (const k of b.cortes) if (!s.has(Number(k.id))) { s.add(Number(k.id)); v.push(Number(k.id)); } return v; };
  const s0 = seq(d.perfis[0]);
  for (const x of d.perfis) {
    const a = v12.perfis.find((y) => y.perfil === x.perfil);
    for (const n of [1, 2, 3]) {
      const bx = x.barras[n - 1]; const ba = a.barras.find((b) => b.n === n);
      assert.equal(bx.travada, true, `${x.perfil}: a barra ${n} já cortada continua a ${n}`);
      assert.deepEqual(bx.cortes.map((k) => [k.id, k.cm]), ba.cortes.map((k) => [k.id, k.cm]), `${x.perfil}: a barra ${n} igual`);
    }
    const sx = seq(x);
    assert.deepEqual(sx.filter((id) => s0.includes(id)), s0.filter((id) => sx.includes(id)), `${x.perfil}: a mesma sequência de peças`);
    // as peças do rolo cortado (com perfis por cortar) vêm antes de qualquer outra
    const ult = Math.max(-1, ...sx.map((id, i) => (doRolo.has(id) ? i : -1)));
    assert.ok(sx.slice(0, ult + 1).every((id) => doRolo.has(id) || d.perfis_casados.puxadas > 0), `${x.perfil}: o tecido cortado na frente`);
  }
});

test('revisão 12/12 — com o tecido das rodadas anteriores todo cortado, as barras dele ficam na rodada das peças (não numa posterior)', async () => {
  const { chaveDoRolo } = await import('../src/producao.js');
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  const l = v12.tecido[0].larguras[0];
  const rodada1 = l.rolos.filter((r) => r.rodada === 1);
  assert.ok(rodada1.length && l.rolos.some((r) => r.rodada > 1), 'o pedido tem rolos da rodada 1 e de outras');
  const d = montar({ cfg: cfg(), travado: travadoDoPlano(v12, null, { tecido: { rolos: rodada1.map((r) => chaveDoRolo(l, r)) }, perfis: {} }) });
  assert.equal(d.perfis_casados.rodada_atual, 1, 'a rodada atual é a 1 (as peças do tecido cortado são dela)');
  for (const x of d.perfis) for (const b of x.barras.filter((y) => y.tecido && y.tecido.cortado)) assert.equal(b.rodada, 1, `${x.perfil}: barra do tecido cortado na rodada 1`);
  const r1 = d.rodadas.find((r) => r.n === 1);
  assert.ok(r1 && r1.libera.includes('PARTE 1'), 'a rodada 1 libera a PARTE 1');
});

test('revisão 12/12 — sem rodadas (pedido inteiro), casado ou não: as barras já cortadas ficam na ordem e no nº do plano emitido; tudo cortado = o plano emitido', () => {
  const seq = (x) => { const v = []; const s = new Set(); for (const b of x.barras.filter((y) => !y.travada)) for (const k of b.cortes) if (!s.has(Number(k.id))) { s.add(Number(k.id)); v.push(Number(k.id)); } return v; };
  const sig = (bs) => bs.map((b) => `${b.n}:${b.cortes.map((k) => `${k.id}|${k.cm}|${k.emenda || ''}`).join(',')}`);
  for (const casado of [false, true]) {
    // (sem a ordem para a serra: a mesma sequência de peças em todos os perfis é o contrato com a bancada)
    const c = cfg({ sequencia_de_corte: 'pedido', perfis_casados_com_tecido: casado, perfis_serra: false });
    const v12 = retratoDoPlano(montar({ cfg: c }));
    assert.equal(v12.sequencia, 'pedido');
    assert.ok(v12.perfis.every((x) => x.barras.length > 4), 'cada perfil com mais de 4 barras');
    // as barras 1, 2 e 4 já cortadas (a 3 não): ficam 1, 2, 3 — e a 3 do emitido volta a ser planejada
    const barras = Object.fromEntries(v12.perfis.map((x) => [x.perfil, [1, 2, 4]]));
    const d = montar({ cfg: c, travado: travadoDoPlano(v12, null, { perfis: { barras } }) });
    const s0 = seq(d.perfis[0]);
    for (const x of d.perfis) {
      const a = v12.perfis.find((y) => y.perfil === x.perfil);
      const esperado = [1, 2, 4].map((n) => a.barras.find((b) => b.n === n));
      assert.deepEqual(x.barras.slice(0, 3).map((b) => b.cortes.map((k) => [k.id, k.cm])), esperado.map((b) => b.cortes.map((k) => [k.id, k.cm])), `${x.perfil} (casado ${casado}): as cortadas primeiro, na ordem do emitido`);
      assert.ok(x.barras.slice(0, 3).every((b) => b.travada) && x.barras.slice(3).every((b) => !b.travada), `${x.perfil} (casado ${casado}): as novas depois das cortadas`);
      const sx = seq(x);
      assert.deepEqual(sx.filter((id) => s0.includes(id)), s0.filter((id) => sx.includes(id)), `${x.perfil} (casado ${casado}): a mesma sequência de peças nas barras novas`);
    }
    // tudo cortado: o plano é o emitido (nº e cortes de cada barra)
    const todas = Object.fromEntries(v12.perfis.map((x) => [x.perfil, x.barras.map((b) => b.n)]));
    const d2 = montar({ cfg: c, travado: travadoDoPlano(v12, null, { perfis: { barras: todas } }) });
    for (const x of d2.perfis) {
      const a = v12.perfis.find((y) => y.perfil === x.perfil);
      assert.deepEqual(sig(x.barras), sig(a.barras), `${x.perfil} (casado ${casado}): tudo cortado = o emitido, barra a barra`);
    }
  }
});

test('revisão 12/12 — transição da 2026.12.12a: a barra do tecido cortado emitida numa rodada posterior volta à rodada do rolo, sem mudar de nº', async () => {
  const { chaveDoRolo } = await import('../src/producao.js');
  const listaSem = { ...P.lista, data: { ...P.lista.data, plano_tecido: [] } };
  const v12 = retratoDoPlano(montar({ cfg: cfg({ perfis_casados_com_tecido: false }) }));
  const l = v12.tecido[0].larguras[0];
  const rodada1 = l.rolos.filter((r) => r.rodada === 1);
  const rolos = rodada1.map((r) => chaveDoRolo(l, r));
  const v13 = retratoDoPlano(montar({ cfg: cfg(), lista: listaSem, travado: travadoDoPlano(v12, null, { tecido: { rolos }, perfis: {} }), tecidoEmitido: { versao: 12, tecido: v12.tecido, pecas: v12.pecas } }));
  const ultima = Math.max(...v13.rodadas.map((r) => r.n));
  assert.ok(ultima > 1, 'o pedido tem mais de uma rodada');
  // como a 2026.12.12a emitia: as barras do tecido cortado na última rodada (o rótulo errado)
  const como12a = JSON.parse(JSON.stringify(v13));
  let marcadas = 0;
  for (const x of como12a.perfis) for (const b of x.barras) if (b.tecido && b.tecido.cortado) { b.rodada = ultima; b.tecido.rodada = ultima; marcadas += 1; }
  assert.ok(marcadas > 0, 'há barras do tecido cortado');
  // a bancada cortou as 3 primeiras barras de cada perfil (as do tecido cortado)
  const barras = Object.fromEntries(como12a.perfis.map((x) => [x.perfil, [1, 2, 3]]));
  assert.ok(como12a.perfis.every((x) => x.barras.slice(0, 3).every((b) => b.tecido && b.tecido.cortado)), 'as 3 primeiras são do tecido cortado');
  const d = montar({ cfg: cfg(), lista: listaSem, travado: travadoDoPlano(como12a, null, { tecido: { rolos }, perfis: { barras } }), tecidoEmitido: { versao: 13, tecido: como12a.tecido, pecas: como12a.pecas } });
  for (const x of d.perfis) {
    const a = como12a.perfis.find((y) => y.perfil === x.perfil);
    for (const n of [1, 2, 3]) {
      const bx = x.barras[n - 1]; const ba = a.barras[n - 1];
      assert.equal(bx.travada, true, `${x.perfil}: a barra ${n} cortada continua a ${n}`);
      assert.deepEqual(bx.cortes.map((k) => [k.id, k.cm]), ba.cortes.map((k) => [k.id, k.cm]), `${x.perfil}: a barra ${n} igual`);
      assert.equal(bx.rodada, 1, `${x.perfil}: a barra ${n} na rodada dos rolos dela`);
    }
  }
});

// ── T1b (14/12/2026) — o já cortado dos PERFIS depois de renomear/juntar/cor, o nº da barra e o "só os perfis" ─────────────
const cortesDe = (x) => x.barras.reduce((s, b) => s + b.cortes.length, 0);
const comNome = (plano, de, para) => { const p2 = JSON.parse(JSON.stringify(plano)); for (const a of p2.ambientes) for (const p of a.pecas) for (const l of p.plano.linhas) if (l.comp === de) l.comp = para; return p2; };

test('T1b R3-02/R7-03 — material renomeado DEPOIS do corte: a barra cortada vai para o nome novo e nenhum corte é planejado de novo', () => {
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  const travado = travadoDoPlano(v12, null, { tecido: {}, perfis: { barras: { 'Base Duo': [1, 2, 3] } } });
  const d = montar({ cfg: cfg(), plano: comNome(P.plano, 'Base Duo', 'Base Sheer Nova'), travado });
  assert.equal(d.perfis.some((x) => x.perfil === 'Base Duo'), false, 'nenhuma fila no nome antigo');
  const nova = d.perfis.find((x) => x.perfil === 'Base Sheer Nova');
  assert.equal(cortesDe(nova), P.pecas.length, 'cortes nas barras = cortes que as peças levam (nenhum em dobro)');
  for (const n of [1, 2, 3]) { const b = nova.barras.find((y) => y.n === n); assert.ok(b && b.travada, `a barra cortada ${n} fica com o nº ${n}`); assert.equal(b.perfil_antes, 'Base Duo'); }
  // o Tubo 32mm (a MESMA medida da base) não perde corte nenhum
  assert.equal(cortesDe(d.perfis.find((x) => x.perfil === 'Tubo 32mm')), P.pecas.length);
});

test('T1b R3-02 — 2ª cor de perfil DEPOIS do corte: as barras cortadas vão para a fila da cor e nenhum corte é planejado de novo', () => {
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  const travado = travadoDoPlano(v12, null, { tecido: {}, perfis: { barras: { 'Base Duo': [1, 2, 3, 4] } } });
  const itens = P.itens.map((it, i) => (i % 2 ? { ...it, cor_perfil: 'Preto' } : it));
  const d = montarProducao({ pedido: 'PED-X', itens, pecas: P.pecas, plano: P.plano, lista: P.lista, setores: SETORES, porPartes: true, cfg: cfg(), travado });
  const bases = d.perfis.filter((x) => /^Base Duo/.test(x.perfil));
  assert.ok(bases.length >= 2 && !bases.some((x) => x.perfil === 'Base Duo'), 'separado por cor');
  assert.equal(bases.reduce((s, x) => s + cortesDe(x), 0), P.pecas.length, 'nenhum corte em dobro');
  assert.equal(bases.reduce((s, x) => s + x.barras.filter((b) => b.travada).length, 0), 4, 'as 4 barras cortadas continuam');
});

test('T1b Q1-01 — o nº da barra JÁ CORTADA não muda no replanejamento; as novas usam os números livres', () => {
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  const bv = v12.perfis.find((x) => x.perfil === 'Bandô Vision');
  const ult = bv.barras[bv.barras.length - 1].n; // uma barra da última rodada, cortada fora da ordem
  const marcar = [1, 2, 4, ult];
  const d = montar({ cfg: cfg(), travado: travadoDoPlano(v12, null, { tecido: {}, perfis: { barras: { 'Bandô Vision': marcar } } }) });
  const x = d.perfis.find((y) => y.perfil === 'Bandô Vision');
  for (const n of marcar) {
    const antes = bv.barras.find((b) => b.n === n); const agora = x.barras.find((b) => b.n === n);
    assert.ok(agora && agora.travada, `a barra ${n} continua cortada com o nº ${n}`);
    assert.equal(JSON.stringify(agora.cortes.map((c) => [c.id, c.cm])), JSON.stringify(antes.cortes.map((c) => [c.id, c.cm])));
  }
  const ns = x.barras.map((b) => b.n);
  assert.equal(new Set(ns).size, ns.length, 'nenhum nº repetido');
  assert.equal(cortesDe(x), P.pecas.length);
});

test('T1b R2-03 — barra cortada numa rodada que deixou de existir (partes juntadas) fica numa rodada de agora e a parte é liberada', () => {
  const c = cfg({ perfis_casados_com_tecido: false }); // a rodada da barra = a menor parte dela (há barras só da última parte)
  const v12 = retratoDoPlano(montar({ cfg: c }));
  const ultimaRodada = Math.max(...v12.rodadas.map((r) => r.n));
  const bv = v12.perfis.find((x) => x.perfil === 'Bandô Vision');
  const daUltima = bv.barras.filter((b) => b.rodada === ultimaRodada).map((b) => b.n);
  assert.ok(daUltima.length > 0);
  const travado = travadoDoPlano(v12, null, { tecido: {}, perfis: { barras: { 'Bandô Vision': daUltima } } });
  const itens = P.itens.map((it) => (it.grupo_pedido === `PARTE ${ultimaRodada}` ? { ...it, grupo_pedido: `PARTE ${ultimaRodada - 1}` } : it));
  const d = montarProducao({ pedido: 'PED-X', itens, pecas: P.pecas, plano: P.plano, lista: P.lista, setores: SETORES, porPartes: true, cfg: c, travado });
  const x = d.perfis.find((y) => y.perfil === 'Bandô Vision');
  const ns = new Set(d.rodadas.map((r) => r.n));
  for (const b of x.barras) assert.ok(ns.has(b.rodada), `barra ${b.n}: rodada ${b.rodada} existe`);
  for (const p of d.partes) assert.ok(d.rodadas.some((r) => (r.libera || []).includes(p.parte)), `${p.parte} é liberada em alguma rodada`);
});

test('T1b R2-02/Q1-03 — só os perfis com uma peça mudada de parte (recarregar) ou uma parte NOVA: o tecido emitido fica byte a byte', () => {
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  const em = { versao: 12, tecido: v12.tecido, pecas: v12.pecas, sequencia: v12.sequencia, partes: v12.partes };
  const semTecido = { ...P.lista, data: { ...P.lista.data, plano_tecido: [] } };
  for (const [nome, mudar] of [['peça mudou de parte', (it, i) => (i === 3 ? { ...it, grupo_pedido: 'PARTE 1' } : it)], ['parte nova', (it, i) => (i === 3 ? { ...it, grupo_pedido: 'PARTE 1 - NOVA' } : it)]]) {
    const itens = P.itens.map(mudar);
    const d = montarProducao({ pedido: 'PED-X', itens, pecas: P.pecas, plano: P.plano, lista: semTecido, setores: SETORES, porPartes: true, cfg: cfg(), tecidoEmitido: em });
    const r = retratoDoPlano(d);
    assert.equal(JSON.stringify(r.tecido), JSON.stringify(v12.tecido), `${nome}: rolos, faixas, números e rodadas do tecido iguais ao papel`);
    for (const p of r.pecas) { const e = v12.pecas.find((y) => y.id === p.id); for (const k of ['rolo_n', 'faixa_n', 'rodada']) assert.equal(p.tecido[k], e.tecido[k], `${nome}: peça ${p.id} ${k}`); }
    // as partes da emissão ficam com as rodadas delas; a parte nova vem depois
    for (const pa of v12.partes) if (d.partes.some((x) => x.parte === pa.parte)) assert.equal(d.partes.find((x) => x.parte === pa.parte).rodada, pa.rodada, `${nome}: ${pa.parte} na rodada ${pa.rodada}`);
  }
});

test('T1b R1-03/Q4-01 — o consumo apontado acompanha: perfil juntado com o material de outra barra e renomear DESFEITO', async () => {
  const { destinoDosPerfis, renomesDesde } = await import('../src/plano-emitido.js');
  const peca = (id, cm, comp, perfil) => ({ id, cortes: [{ cm, comp, perfil, qtd: 1 }] });
  const antes = { perfis: [{ perfil: 'Rolete Duo', barras: [{ n: 1, cortes: [{ id: 1, cm: 100 }] }] }, { perfil: 'Tubo Rolete Duo', barras: [{ n: 1, cortes: [{ id: 2, cm: 90 }] }] }],
    pecas: [peca(1, 100, 'Rolete Duo', 'Rolete Duo'), peca(2, 90, 'Tubo Rolete Duo', 'Tubo Rolete Duo')] };
  const agora = { perfis: [{ perfil: 'Tubo Rolete Duo', barras: [{ n: 1, cortes: [{ id: 1, cm: 100 }, { id: 2, cm: 90 }] }] }],
    pecas: [peca(1, 100, 'Rolete da Base Duo', 'Tubo Rolete Duo'), peca(2, 90, 'Tubo Rolete Duo', 'Tubo Rolete Duo')] };
  assert.deepEqual([...destinoDosPerfis(antes, agora)], [['rolete duo', 'tubo rolete duo']], 'vai para a linha do MATERIAL da barra, não para o nome do corte');
  const t = new Date('2026-12-14T12:00:00Z');
  const regs = [{ mudanca: { tipo: 'perfil', nome: 'A', novo_nome: 'B' }, created_at: new Date(t - 3600e3), desfeita_em: new Date(+t + 3600e3) }];
  assert.deepEqual(renomesDesde(regs, t), [{ tipo: 'perfil', nome: 'B', novo_nome: 'A' }], 'o renomear desfeito depois da emissão volta o nome');
  assert.deepEqual(renomesDesde([{ ...regs[0], created_at: new Date(+t + 60e3) }], t), [{ tipo: 'perfil', nome: 'A', novo_nome: 'B' }, { tipo: 'perfil', nome: 'B', novo_nome: 'A' }]);
});

test('T1b Q1-02 — as mesmas barras em OUTRAS RODADAS não são "iguais"', async () => {
  const { diferencasDoPlano } = await import('../src/plano-emitido.js');
  const v12 = retratoDoPlano(montar({ cfg: cfg() }));
  const outra = JSON.parse(JSON.stringify(v12));
  const x = outra.perfis[0]; x.barras[x.barras.length - 1].rodada = 1;
  outra.rodadas[0].libera = [...outra.rodadas[0].libera, 'PARTE 9'];
  const dif = diferencasDoPlano(v12, outra);
  assert.equal(dif.iguais, false);
  assert.ok(dif.itens.some((t) => /outras rodadas/.test(t)) && dif.itens.some((t) => /libera para a montagem mudou/.test(t)));
  assert.equal(diferencasDoPlano(v12, JSON.parse(JSON.stringify(v12))).iguais, true, 'sem mudança: igual');
});

test('T1b R2-07 — sem casar: a peça com o perfil-guia já cortado vem no COMEÇO da rodada nos outros perfis (não no fim)', () => {
  // (a mesma sequência pura: sem a ordem para a serra e sem a arrumação sem retalho, que reordenam as barras de todas as peças)
  const c = producaoCfg({ perfis_casados_com_tecido: false, perfis_serra: false, perfis_mesma_sequencia: true });
  const v12 = retratoDoPlano(montar({ cfg: c }));
  const guia = v12.perfis.find((x) => x.guia_da_sequencia);
  assert.ok(guia, 'há perfil-guia');
  const cortadas = guia.barras.filter((b) => b.rodada === 1).slice(0, 3);
  const ids = new Set(cortadas.flatMap((b) => b.cortes.map((cc) => Number(cc.id))));
  const d = montar({ cfg: c, travado: travadoDoPlano(v12, null, { tecido: {}, perfis: { barras: { [guia.perfil]: cortadas.map((b) => b.n) } } }) });
  for (const x of d.perfis.filter((y) => y.perfil !== guia.perfil && y.segue_sequencia)) {
    const daRodada1 = x.barras.filter((b) => b.rodada === 1 && !b.travada);
    const pos = []; daRodada1.forEach((b, i) => { for (const cc of b.cortes) if (ids.has(Number(cc.id))) pos.push(i / Math.max(1, daRodada1.length - 1)); });
    assert.ok(pos.length > 0 && Math.max(...pos) <= 0.5, `${x.perfil}: as peças da guia cortada saem na 1ª metade da rodada (posições ${pos.map((v) => v.toFixed(2)).join(', ')})`);
  }
});

test('T1-R01 — só os perfis depois de LIBERAR um rolo travado: a faixa liberada não volta a JÁ CORTADA (a da peça bipada fica)', async () => {
  const { chaveDoRolo } = await import('../src/producao.js');
  const emitido = retratoDoPlano(montar({ cfg: cfg({ perfis_casados_com_tecido: false }) }));
  // a reemissão depois do corte do rolo 1: o retrato novo traz as faixas dele JÁ CORTADAS
  const v2 = JSON.parse(JSON.stringify(emitido));
  const t0 = v2.tecido[0]; const l = t0.larguras[0]; const r = l.rolos[0];
  const doRolo = r.faixas.flatMap((f) => f.pecas.map((x) => Number(x.id)));
  for (const f of r.faixas) f.travada = true;
  for (const p of v2.pecas) if (doRolo.includes(Number(p.id))) p.tecido.travado = true;
  const chave = chaveDoRolo(l, r, t0);
  const listaSem = { ...P.lista, data: { ...P.lista.data, plano_tecido: [] } };
  const soPerfis = (travado) => retratoDoPlano(montar({ cfg: cfg(), lista: listaSem, travado, tecidoEmitido: { versao: 13, tecido: v2.tecido, pecas: v2.pecas } }));
  const faixas = (x) => x.tecido[0].larguras[0].rolos[0].faixas;
  assert.ok(faixas(soPerfis(travadoDoPlano(v2, null, {}))).every((f) => f.travada === true), 'sem liberar, o rolo continua JÁ CORTADO');
  // liberado ("marcou errado"): as faixas e as peças dele voltam a cortar
  const agora = soPerfis(travadoDoPlano(v2, null, { tecido: { liberar: { rolos: [chave] } } }));
  assert.ok(faixas(agora).every((f) => f.travada !== true), 'nenhuma faixa do rolo liberado fica JÁ CORTADA');
  for (const p of agora.pecas) if (doRolo.includes(Number(p.id))) assert.notEqual(p.tecido.travado, true, `peça ${p.id}: o tecido volta a cortar`);
  // com uma peça bipada no corte do tecido: só a faixa dela fica cortada
  const bip = doRolo[0];
  const comB = soPerfis(travadoDoPlano(v2, null, { tecido: { liberar: { rolos: [chave] }, bipadas: [bip] } }));
  for (const f of faixas(comB)) assert.equal(f.travada === true, f.pecas.some((x) => Number(x.id) === bip), `faixa ${f.n}`);
});

// ── 14/12/2026 — OS PERFIS NA ORDEM EXATA DO CORTE DO TECIDO (pedido do cliente com o PED-2026/0025: "em vez de rodadas, sair na
// sequência de corte dos rolos, lembrando do corte das cabeças das peças … os demais perfis seguem a sequência") ──
/** a ordem das peças no documento Corte do tecido (rodada → tecido → largura → rolo → faixa → peça), sem as faixas já cortadas */
function ordemDoTecido(d) {
  const ids = []; const vistos = new Set();
  for (const r of d.rodadas.length ? d.rodadas : [{ n: null }]) {
    for (const t of d.tecido) for (const l of t.larguras) for (const ro of l.rolos) {
      if (r.n != null && ro.rodada !== r.n) continue;
      for (const f of ro.faixas) if (!f.travada) for (const x of f.pecas) { const id = Number(x.id); if (!vistos.has(id)) { vistos.add(id); ids.push(id); } }
    }
  }
  return ids;
}
/** as peças a cortar de um perfil, na ordem das barras (barra → corte) */
const pecasNasBarras = (x) => { const v = []; const s = new Set(); for (const b of x.barras.filter((y) => !y.travada)) for (const k of b.cortes) { const id = Number(k.id); if (!s.has(id)) { s.add(id); v.push(id); } } return v; };

test('14/12 — sequenciaDoTecido: as peças na ordem dos grupos do tecido, só as com corte de perfil, sem adiantar nenhuma', async () => {
  const { sequenciaDoTecido } = await import('../src/producao.js');
  const g = [{ ids: [9, 1, 2] }, { ids: [3, 4] }, { ids: [5] }, { ids: [6, 2] }];
  const medidas = new Map([1, 2, 3, 5, 6, 9].map((id) => [id, new Map([['bando vision', 100]])]));
  const s = sequenciaDoTecido(g, medidas);
  assert.deepEqual(s.ids, [9, 1, 2, 3, 5, 6], 'a ordem do tecido; a 4 (sem corte de perfil) fica fora; a 2 não repete');
  assert.deepEqual([...s.grupoDe.entries()], [[9, 0], [1, 0], [2, 0], [3, 1], [5, 2], [6, 3]]);
  assert.equal(s.puxadas, 0);
});

test('14/12 — perfis_casados_ordem "tecido": em TODOS os perfis as peças saem na ordem exata do Corte do tecido (com e sem rodadas)', () => {
  for (const sequencia of ['pedido', 'partes']) {
    const d = montar({ cfg: cfg({ sequencia_de_corte: sequencia, perfis_casados_ordem: 'tecido' }) });
    assert.equal(d.perfis_casados.ordem, 'tecido', `${sequencia}: o lote diz a ordem`);
    assert.equal(d.perfis_casados.puxadas, 0, `${sequencia}: nenhuma peça adiantada de outro rolo`);
    const tec = ordemDoTecido(d);
    for (const x of d.perfis) {
      const v = pecasNasBarras(x);
      assert.ok(v.length > 0, `${x.perfil}: tem corte`);
      assert.deepEqual(v, tec.filter((id) => v.includes(id)), `${sequencia} · ${x.perfil}: as peças fora da ordem do tecido`);
      // nenhum corte em dobro nem esquecido: cada peça leva o corte do perfil uma vez
      assert.equal(x.barras.reduce((n, b) => n + b.cortes.filter((k) => !(Number(k.emenda) > 1)).length, 0), x.cortes, `${x.perfil}: os cortes das barras = os do perfil`);
    }
  }
  // o padrão ('rolo', ou sem a chave) = o plano casado de sempre: a ordem do melhor encaixe dentro do rolo (não a do tecido)
  const padrao = montar({ cfg: cfg({ sequencia_de_corte: 'pedido' }) });
  const rolo = montar({ cfg: cfg({ sequencia_de_corte: 'pedido', perfis_casados_ordem: 'rolo' }) });
  assert.equal(padrao.perfis_casados.ordem, undefined, 'sem a opção, o lote não ganha a chave');
  assert.deepEqual(JSON.parse(JSON.stringify(rolo)), JSON.parse(JSON.stringify(padrao)), '"rolo" = sem a chave');
  const tec = ordemDoTecido(padrao);
  assert.ok(padrao.perfis.some((x) => { const v = pecasNasBarras(x); return JSON.stringify(v) !== JSON.stringify(tec.filter((id) => v.includes(id))); }), 'o padrão continua no melhor encaixe do rolo');
});

test('14/12 — ordem do tecido depois do JÁ CORTADO: o tecido cortado com perfis por cortar primeiro, depois a ordem do tecido; as cortadas ficam', async () => {
  const { chaveDoRolo } = await import('../src/producao.js');
  const c = cfg({ sequencia_de_corte: 'pedido', perfis_casados_ordem: 'tecido' });
  const v12 = retratoDoPlano(montar({ cfg: c }));
  const t0 = v12.tecido[0]; const l = t0.larguras[0];
  const doRolo = new Set(l.rolos[1].faixas.flatMap((f) => f.pecas.map((x) => Number(x.id))));
  const barras = Object.fromEntries(v12.perfis.map((x) => [x.perfil, [1, 2]]));
  const d = montar({ cfg: c, travado: travadoDoPlano(v12, null, { tecido: { rolos: [chaveDoRolo(l, l.rolos[1], t0)] }, perfis: { barras } }) });
  const tec = ordemDoTecido(d);
  for (const x of d.perfis) {
    const a = v12.perfis.find((y) => y.perfil === x.perfil);
    for (const n of [1, 2]) assert.deepEqual(x.barras.find((b) => b.n === n && b.travada).cortes.map((k) => k.id), a.barras.find((b) => b.n === n).cortes.map((k) => k.id), `${x.perfil}: a barra ${n} cortada fica`);
    const v = pecasNasBarras(x);
    const primeiro = v.filter((id) => doRolo.has(id));
    assert.deepEqual(v.slice(0, primeiro.length), primeiro, `${x.perfil}: as peças com o tecido já cortado vêm primeiro`);
    const resto = v.slice(primeiro.length);
    assert.deepEqual(resto, tec.filter((id) => resto.includes(id)), `${x.perfil}: depois, a ordem do tecido`);
    const cortadas = new Set(x.barras.filter((b) => b.travada).flatMap((b) => b.cortes.map((k) => Number(k.id))));
    assert.ok(v.every((id) => !cortadas.has(id)), `${x.perfil}: nenhum corte já cortado volta a cortar`);
  }
});
