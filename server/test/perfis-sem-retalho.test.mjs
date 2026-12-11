// 10/12/2026 — SOBRA MÍNIMA no corte dos perfis: a arrumação sem retalho nunca põe barra a mais, não perde nem inventa
// corte, respeita a barra (ponta e serra) e, na sequência, mantém a ordem das peças — e acha o ótimo (força bruta).
import test from 'node:test';
import assert from 'node:assert/strict';
import { encaixarBarras, semRetalhoNasBarras, encaixarBarrasSemRetalho, encaixarNaSequencia, encaixarNaSequenciaSemRetalho } from '../src/producao.js';

const sorteio = (semente) => { let t = semente >>> 0; return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; };
const U = (v) => Math.round(v * 1e4);
const r1 = (v) => Math.round(v * 10) / 10;
// a conta da barra no papel: retalho = sobra (1 casa) acima de zero e abaixo da mínima, em décimos de cm
const contaDe = (enc, a, k, S) => {
  let retalho = 0;
  for (const b of enc.barras) {
    const soma = b.cortes.reduce((s, c) => s + U(c.cm_na_barra != null ? c.cm_na_barra : c.cm), 0);
    const n = b.cortes.length;
    assert.ok(soma + (n - 1) * U(k) <= U(a), `barra ${b.n} passa do útil`);
    const sc = r1(Math.max(0, U(a) - soma - n * U(k)) / 1e4);
    assert.equal(b.sobra_cm, sc, `barra ${b.n}: sobra impressa`);
    if (sc > 0 && sc < S) retalho += Math.round(sc * 10);
  }
  return retalho;
};
const assinatura = (enc) => enc.barras.flatMap((b) => b.cortes.map((c) => `${c.id}|${c.cm}|${c.emenda || 0}|${c.cm_na_barra != null ? c.cm_na_barra : ''}`)).sort();

test('arrumação sem retalho: nunca barra a mais, os mesmos cortes, a barra respeitada e menos (ou o mesmo) retalho', () => {
  let melhorou = 0; let total = 0;
  for (let caso = 0; caso < 400; caso += 1) {
    const rnd = sorteio(1000 + caso);
    const barra = 600; const ponta = rnd() < 0.5 ? 0 : 5; const k = rnd() < 0.5 ? 0 : 0.3; const a = barra - ponta;
    const S = [20, 50, 80][Math.floor(rnd() * 3)];
    const n = 5 + Math.floor(rnd() * 40);
    const cortes = Array.from({ length: n }, (_, i) => ({ id: i + 1, cm: rnd() < 0.04 ? r1(a + 10 + rnd() * 500) : r1(30 + rnd() * 270) }));
    const o = { serraCm: k, pontaCm: ponta, sobraMinimaCm: S };
    const base = encaixarBarras(cortes, barra, o);
    const arr = semRetalhoNasBarras(base, barra, o);
    assert.ok(arr.n_barras <= base.n_barras, `caso ${caso}: barra a mais`);
    assert.deepEqual(assinatura(arr), assinatura(base), `caso ${caso}: os mesmos cortes`);
    const rb = contaDe(base, a, k, S); const ra = contaDe(arr, a, k, S);
    assert.ok(arr.n_barras < base.n_barras || ra <= rb, `caso ${caso}: mais retalho`);
    assert.deepEqual(arr.barras.map((b) => b.n), arr.barras.map((_, i) => i + 1));
    assert.deepEqual(encaixarBarrasSemRetalho(cortes, barra, o), arr, 'o atalho dá o mesmo');
    if (arr !== base) { melhorou += 1; assert.ok(arr.n_barras < base.n_barras || ra < rb, `caso ${caso}: mudou sem melhorar`); }
    total += 1;
    // sem sobra mínima: o encaixe de sempre (o mesmo objeto)
    assert.equal(semRetalhoNasBarras(base, barra, { ...o, sobraMinimaCm: 0 }), base);
  }
  assert.ok(melhorou > total / 4, `a arrumação melhorou só ${melhorou} de ${total}`);
});

test('arrumação sem retalho: o caso do lote — 5 × 120 cm e retalho de 25 cm viram sobras guardáveis', () => {
  const cortes = [145, 145, 95, 95, 95, 95].map((cm, i) => ({ id: i + 1, cm }));
  const base = encaixarBarras(cortes, 600);
  assert.deepEqual(base.barras.map((b) => b.sobra_cm), [25, 505]);
  const arr = semRetalhoNasBarras(base, 600, { sobraMinimaCm: 50 });
  assert.equal(arr.n_barras, 2);
  assert.ok(arr.barras.every((b) => b.sobra_cm === 0 || b.sobra_cm >= 50), JSON.stringify(arr.barras.map((b) => b.sobra_cm)));
});

// a sequência: todas as divisões da ordem em barras (a emenda só no começo ou no fim do trecho), pela força bruta
const otimoDaSequencia = (unidades, a, k, S) => {
  const m = unidades.length; let melhor = null;
  for (let mask = 0; mask < (1 << (m - 1)); mask += 1) {
    const trechos = []; let ini = 0;
    for (let i = 1; i <= m; i += 1) if (i === m || (mask & (1 << (i - 1)))) { trechos.push(unidades.slice(ini, i)); ini = i; }
    let barras = 0; let retalho = 0; let ok = true;
    for (const t of trechos) {
      if (t.some((u, i) => u.inteiras && i > 0 && i < t.length - 1)) { ok = false; break; }
      const soma = t.reduce((s, u) => s + U(u.len), 0);
      if (soma + (t.length - 1) * U(k) > U(a)) { ok = false; break; }
      barras += 1 + t.reduce((s, u) => s + u.inteiras, 0);
      const sc = r1(Math.max(0, U(a) - soma - t.length * U(k)) / 1e4);
      if (sc > 0 && sc < S) retalho += Math.round(sc * 10);
    }
    if (ok && (!melhor || barras < melhor.barras || (barras === melhor.barras && retalho < melhor.retalho))) melhor = { barras, retalho };
  }
  return melhor;
};

test('sequência sem retalho: a ordem das peças é a mesma, nunca barra a mais e é o ótimo (força bruta)', () => {
  let melhorou = 0;
  for (let caso = 0; caso < 500; caso += 1) {
    const rnd = sorteio(5000 + caso);
    const barra = 600; const ponta = rnd() < 0.5 ? 0 : 5; const k = rnd() < 0.5 ? 0 : 0.3; const a = barra - ponta;
    const S = [20, 50, 80][Math.floor(rnd() * 3)];
    const nPecas = 2 + Math.floor(rnd() * 8);
    const cortes = []; const unidades = [];
    for (let id = 1; id <= nPecas; id += 1) {
      const vezes = rnd() < 0.2 ? 2 : 1;
      const cm = rnd() < 0.1 ? r1(a + 5 + rnd() * 400) : r1(40 + rnd() * 260);
      for (let v = 0; v < vezes; v += 1) {
        cortes.push({ id, cm });
        if (cm > a) { let falta = cm; let inteiras = 0; while (falta > a) { inteiras += 1; falta = Math.round((falta - a) * 1e4) / 1e4; } unidades.push({ id, len: falta, inteiras }); } else unidades.push({ id, len: cm, inteiras: 0 });
      }
    }
    const blocos = rnd() < 0.5 ? [] : [{ rodada: 1, ids: [3, 1, 2].filter((x) => x <= nPecas) }, { rodada: 2, ids: Array.from({ length: nPecas }, (_, i) => i + 1).filter((x) => x > 3) }];
    const o = { serraCm: k, pontaCm: ponta, blocos, sobraMinimaCm: S };
    const base = encaixarNaSequencia(cortes, barra, o);
    const arr = encaixarNaSequenciaSemRetalho(cortes, barra, o);
    assert.deepEqual(assinatura(arr), assinatura(base), `caso ${caso}: os mesmos cortes`);
    // a ordem das peças: a mesma da sequência de sempre (rodada a rodada)
    const ordemDe = (e) => { const ids = []; for (const b of e.barras) for (const c of b.cortes) if (ids[ids.length - 1] !== `${b.rodada}|${c.id}`) ids.push(`${b.rodada}|${c.id}`); return ids.filter((x, i) => ids.indexOf(x) === i); };
    assert.deepEqual(ordemDe(arr), ordemDe(base), `caso ${caso}: a ordem das peças`);
    const rb = contaDe(base, a, k, S); const ra = contaDe(arr, a, k, S);
    assert.ok(arr.n_barras <= base.n_barras, `caso ${caso}: barra a mais`);
    // o ótimo, bloco a bloco
    const ordemUn = blocos.length ? [...blocos.map((bl) => bl.ids), Array.from({ length: nPecas }, (_, i) => i + 1).filter((x) => !blocos.some((bl) => bl.ids.includes(x)))].filter((ids) => ids.length) : [Array.from({ length: nPecas }, (_, i) => i + 1)];
    let ob = 0; let or = 0;
    for (const ids of ordemUn) { const us = ids.flatMap((id) => unidades.filter((u) => u.id === id)); const m = otimoDaSequencia(us, a, k, S); ob += m.barras; or += m.retalho; }
    assert.deepEqual([arr.n_barras, ra], [ob, or], `caso ${caso}: não é o ótimo (sempre: ${base.n_barras} barras, ${rb})`);
    if (arr !== base) melhorou += 1;
    assert.equal(encaixarNaSequenciaSemRetalho(cortes, barra, { ...o, sobraMinimaCm: 0 }).n_barras, base.n_barras);
  }
  assert.ok(melhorou > 50, `a sequência sem retalho melhorou só ${melhorou} de 500`);
});
