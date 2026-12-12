/**
 * A ETIQUETA DO ROLO DE TECIDO (08/12/2026) — sem banco, sem navegador. O módulo é o da página
 * (`pcp/public/assets/js/etiqueta-rolo.js`, carregado aqui como CommonJS). O que importa provar:
 *   · a etiqueta diz quem é o rolo: o código (texto, barras e QR), os iguais, os metros com que entrou, o tecido;
 *   · o código de barras cabe com a margem branca dos dois lados e a barra fina é um número inteiro de pontos da
 *     Argox (203 dpi) — 4 pontos = 0,5 mm na etiqueta das peças (100 × 24);
 *   · todo texto do cadastro passa por escape; o tamanho fora dos limites volta ao padrão;
 *   · a data de entrada é a do calendário de Curitiba; os ids de uma impressão são lidos na ordem, sem repetir.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { lerIdsDasEtiquetas, formatarRolo, validarRolo, MAX_ETIQUETAS_DE_UMA_VEZ, MAX_IDS_RECEBIDOS_ETIQUETAS } from '../src/tecido-estoque.js';

const require = createRequire(import.meta.url);
const R = require('../../pcp/public/assets/js/etiqueta-rolo.js');
const E = require('../../pcp/public/assets/js/etiqueta-desenho.js');

const ROLO = {
  id: 7, codigo: 'R-0007', colecao: 'SHEAR ELEGANCE TRADICIONAL', cor: 'OFF WHITE', largura_m: 2.9,
  metros: 50, metros_entrada: 50, grupo: 'A', lote: 'L-2389', faixa_tecido_cm: 10, faixa_tela_cm: 6,
  criado_em: '2026-12-08T13:10:00.000Z', reservas: [], obs: null, etiqueta_vezes: 0, etiqueta_em: null,
};
const qrFalso = (cod) => `<svg data-qr="${cod}"></svg>`;

test('o tamanho: os da lista valem; fora dos limites (ou ilegível) volta ao padrão 100 × 24', () => {
  assert.deepEqual(R.tamanho({ largura_mm: 100, altura_mm: 50 }), { largura_mm: 100, altura_mm: 50 });
  assert.deepEqual(R.tamanho({ largura_mm: '80', altura_mm: '30.25' }), { largura_mm: 80, altura_mm: 30.3 });
  for (const ruim of [null, {}, { largura_mm: 10, altura_mm: 24 }, { largura_mm: 100, altura_mm: 200 }, { largura_mm: 'abc', altura_mm: 24 }]) {
    assert.deepEqual(R.tamanho(ruim), { largura_mm: 100, altura_mm: 24 }, JSON.stringify(ruim));
  }
  assert.equal(R.TAMANHOS[0].largura_mm, 100);
  assert.equal(R.TAMANHOS[0].altura_mm, 24, 'o primeiro tamanho é o das etiquetas das peças');
  assert.equal(R.classeDoTamanho({ largura_mm: 80, altura_mm: 30.5 }), 'etr-80x30_5');
  assert.equal(R.copiasValidas('3'), 3);
  assert.equal(R.copiasValidas(0), 1);
  assert.equal(R.copiasValidas(99), R.COPIAS_MAX);
});

test('a conta do espaço: na etiqueta das peças o código de barras sai com a barra fina de 4 pontos e margem branca', () => {
  const g = R.geometria({ largura_mm: 100, altura_mm: 24 }, 'R-0007');
  assert.equal(g.alta, false);
  assert.equal(g.pontos, 4);
  assert.equal(g.modulo_mm, 0.5);
  assert.equal(g.modulos, E.modulosCode128('R-0007'));
  assert.equal(g.barras_mm, Math.round(g.modulos * 0.5 * 100) / 100);
  assert.ok(g.barras_mm + 2 * g.zona_mm <= g.texto_mm + 1e-9, 'as barras com a margem branca cabem na largura do texto');
  assert.equal(g.zona_mm, 5, '10 barras finas de margem de cada lado');
  assert.ok(g.qr_mm > 20 && g.qr_mm <= 21.6, `QR na altura útil (${g.qr_mm})`);
  assert.equal(g.barras_finas, false);
});

test('a conta do espaço: em qualquer tamanho permitido, o QR, as barras e a margem branca cabem na etiqueta', () => {
  let casos = 0;
  for (let w = R.LIMITES.largura_min; w <= R.LIMITES.largura_max; w += 5) {
    for (let h = R.LIMITES.altura_min; h <= R.LIMITES.altura_max; h += 7) {
      for (const cod of ['R-0001', 'R-12345', 'R-999999']) {
        for (const comQR of [true, false]) {
          const g = R.geometria({ largura_mm: w, altura_mm: h }, cod, { comQR });
          casos++;
          const util = w - 2 * R.MARGEM_MM;
          assert.ok(g.qr_mm >= 0 && g.qr_mm <= h - 2 * R.MARGEM_MM + 1e-9, `QR dentro da altura ${w}x${h}`);
          assert.ok(g.texto_mm + g.qr_mm + g.gap_mm <= util + 1e-6, `texto + QR na largura ${w}x${h}`);
          assert.ok(Number.isInteger(g.pontos) && g.pontos <= R.PONTOS_ALVO, 'barra fina em pontos inteiros');
          assert.ok(Math.abs(g.modulo_mm - g.pontos * R.PONTO_MM) < 1e-9);
          if (g.pontos > 0) assert.ok(g.barras_mm + 2 * g.zona_mm <= g.faixa_barras_mm + 1e-6, `barras + margem branca ${w}x${h} ${cod}`);
          assert.equal(g.barras_finas, g.pontos < R.PONTOS_MIN, 'avisa quando a barra fina fica abaixo de 2 pontos');
          assert.equal(g.alta, h >= R.ALTA_MM);
          if (g.alta) assert.ok(g.topo_mm + g.barras_altura_mm <= h - 2 * R.MARGEM_MM + 1e-6, 'topo + faixa do código na altura');
          for (const [k, v] of Object.entries(g.fontes)) assert.ok(v > 3 && v < 40, `fonte ${k}=${v} ${w}x${h}`);
          // o código do rolo, na fonte calculada, ocupa no máximo 60% da largura do texto (≈ 0,62 em por caractere)
          const larguraCod = Math.max(6, cod.length) * 0.62 * g.fontes.codigo * 0.3528;
          assert.ok(larguraCod <= 0.6 * g.texto_mm + 0.05, `código cabe ${w}x${h} ${cod}`);
        }
      }
    }
  }
  assert.ok(casos > 500, `${casos} casos`);
});

test('as linhas: código, iguais, metros de ENTRADA, coleção, cor e largura, lote, faixa e data de entrada', () => {
  const L = R.linhas(ROLO);
  assert.equal(L.codigo, 'R-0007');
  assert.equal(L.iguais, 'IGUAIS A');
  assert.equal(L.metros, '50,00 m');
  assert.equal(L.colecao, 'SHEAR ELEGANCE TRADICIONAL');
  assert.equal(L.tecido, 'OFF WHITE · rolo de 2,90 m');
  assert.equal(L.detalhe, 'Lote L-2389 · faixa 10 + 6 cm · entrada 08/12/26');
  // já usado: a etiqueta baixa diz os metros de hoje no começo do detalhe; a alta, numa linha própria
  const usado = { ...ROLO, metros: 31.5 };
  assert.equal(R.linhas(usado).metros, '50,00 m', 'o número grande é o da entrada');
  assert.ok(R.linhas(usado).detalhe.startsWith('hoje 31,50 m · '));
  assert.equal(R.linhas(usado, { alta: true }).hoje, 'Hoje: 31,50 m');
  assert.ok(!R.linhas(usado, { alta: true }).detalhe.includes('hoje'));
  // sem grupo, sem cor, sem lote, sem faixa
  const simples = R.linhas({ codigo: 'R-0001', colecao: 'BK COLISEU', cor: '', largura_m: 2.5, metros: 40, metros_entrada: null });
  assert.equal(simples.iguais, '');
  assert.equal(simples.metros, '40,00 m', 'sem metros de entrada: os de hoje');
  assert.equal(simples.tecido, 'sem cor · rolo de 2,50 m');
  assert.equal(simples.detalhe, '');
  // na alta: as reservas e a observação
  const alta = R.linhas({ ...ROLO, reservas: [{ pedido: 'PED-2026/0025', metros: 42.3 }], obs: ' veio   com\nmancha ' }, { alta: true });
  assert.equal(alta.reservas, 'Reservado: PED-2026/0025 (42,30 m)');
  assert.equal(alta.obs, 'Obs.: veio com mancha');
  assert.equal(R.linhas({ ...ROLO, obs: 'x' }).obs, '', 'a observação só na etiqueta alta');
});

test('a data de entrada é a do calendário de Curitiba (o servidor grava em UTC)', () => {
  assert.equal(R.dataLocal('2026-12-09T01:30:00.000Z'), '08/12/26', '22h30 do dia 8 em Curitiba');
  assert.equal(R.dataLocal('2026-12-08T13:10:00.000Z'), '08/12/26');
  assert.equal(R.dataLocal('2026-12-08'), '08/12/26', 'data sem hora fica como está');
  assert.equal(R.dataLocal(''), '');
  assert.equal(R.dataLocal('não é data'), '');
});

test('o HTML: o código em texto, as barras do mesmo código, o QR do rolo; o que vem do cadastro é escapado', () => {
  const h = R.html(ROLO, { qr: qrFalso });
  assert.ok(h.includes('class="etr etr-100x24"'));
  assert.ok(h.includes('<span class="etr-cod">R-0007</span>'));
  assert.ok(h.includes('<span class="etr-ig">IGUAIS A</span>'));
  assert.ok(h.includes('<span class="etr-m">50,00 m</span>'));
  assert.ok(h.includes('data-qr="R-0007"'), 'o QR é o do rolo');
  assert.ok(h.includes(E.barrasSVG('R-0007')), 'as barras são as do código do rolo');
  assert.ok(h.includes('style="width:50.5mm;height:6.5mm"'));
  assert.ok(!h.includes('etr-faixa'), 'na etiqueta baixa as barras ficam embaixo do texto');
  const alta = R.html(ROLO, { tamanho: { largura_mm: 100, altura_mm: 50 }, qr: qrFalso });
  assert.ok(alta.includes('etr-alta') && alta.includes('<div class="etr-faixa">'), 'na alta, uma faixa com as barras embaixo');
  // sem QR
  assert.ok(!R.html(ROLO).includes('etr-qr'));
  // injeção
  const mau = R.html({ ...ROLO, colecao: '<img src=x onerror=alert(1)>', cor: '"><script>', grupo: '<b>', lote: '&lt;' }, { qr: qrFalso });
  assert.ok(!/<img|<script|<b>/i.test(mau), 'nada do cadastro vira tag');
  assert.ok(mau.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(mau.includes('Lote &amp;lt;'));
  // código que o Code 128 B não escreve (fora do ASCII): sai sem barras, sem quebrar
  const semBarras = R.html({ ...ROLO, codigo: 'R-ÇÇ' }, { qr: qrFalso });
  assert.ok(!semBarras.includes('etr-bar'));
  assert.ok(semBarras.includes('R-ÇÇ'));
});

test('o CSS: o @page só na impressão, a classe do tamanho, só preto no papel', () => {
  const c = R.css({ largura_mm: 100, altura_mm: 24 }, { impressao: true });
  assert.ok(c.includes('@page { size:100mm 24mm; margin:0; }'));
  assert.ok(c.includes('.etr.etr-100x24 {'));
  assert.ok(!R.css({ largura_mm: 100, altura_mm: 24 }).includes('@page'));
  // as áreas com altura FIXA (no PDF o Chrome não encolhe área flexível: o texto passava por cima das barras) e a coluna
  // de linhas que QUEBRA (a linha que não cabe some inteira, fora da etiqueta)
  const g = R.geometria({ largura_mm: 100, altura_mm: 24 }, 'R-0000');
  assert.equal(g.linhas_mm, Math.round((g.topo_mm - g.barras_altura_mm - 0.4) * 100) / 100);
  assert.ok(c.includes(`.etr.etr-100x24 .etr-topo { flex:0 0 auto; height:${g.topo_mm}mm;`));
  assert.ok(c.includes(`.etr.etr-100x24 .etr-linhas { flex:0 0 auto; height:${g.linhas_mm}mm; overflow:hidden; display:flex; flex-direction:column; flex-wrap:wrap;`));
  const ga = R.geometria({ largura_mm: 100, altura_mm: 50 }, 'R-0000');
  assert.equal(ga.linhas_mm, ga.topo_mm, 'na alta, as linhas ocupam o topo inteiro (as barras ficam na faixa de baixo)');
  assert.ok(R.css({ largura_mm: 100, altura_mm: 50 }).includes(`.etr.etr-100x50 .etr-faixa { flex:0 0 auto; height:${ga.barras_altura_mm}mm;`));
  assert.ok(Math.abs(ga.topo_mm + 1 + ga.barras_altura_mm - (50 - 2 * R.MARGEM_MM)) < 0.011, 'topo + 1 mm + faixa = a altura útil');
  const cores = (c.match(/#[0-9a-f]{3,6}\b/gi) || []).map((x) => x.toLowerCase());
  for (const cor of cores) assert.ok(['#000', '#fff', '#bbb'].includes(cor), `cor ${cor}`);
  assert.ok(/@media screen \{[^}]*#bbb/.test(c), 'o tracejado cinza só na tela');
});

test('o documento: cada rolo com as suas cópias, na ordem; o QR feito uma vez por rolo', () => {
  let feitos = 0;
  const qr = (cod) => { feitos++; return `<svg data-qr="${cod}"></svg>`; };
  const doc = R.documento([ROLO, { ...ROLO, id: 8, codigo: 'R-0008' }], { copias: 3, qr, titulo: 'Etiquetas <dos> rolos' });
  const ordem = [...doc.matchAll(/<span class="etr-cod">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(ordem, ['R-0007', 'R-0007', 'R-0007', 'R-0008', 'R-0008', 'R-0008']);
  assert.equal(feitos, 2);
  assert.ok(doc.startsWith('<!DOCTYPE html>'));
  assert.ok(doc.includes('<title>Etiquetas &lt;dos&gt; rolos</title>'));
  assert.ok(doc.includes('@page { size:100mm 24mm; margin:0; }'));
  assert.equal(R.documento([], {}).includes('<span class="etr-cod">'), false, 'sem rolos, nenhuma etiqueta');
});

test('os ids de uma impressão: na ordem, sem repetir; vazio, inválido ou acima do limite = 422 com o campo', () => {
  assert.deepEqual(lerIdsDasEtiquetas([5, 3, 5, '9']), [5, 3, 9]);
  for (const ruim of [undefined, null, [], 'abc', [0], [-1], [1.5], ['x'], [2147483648], {}]) {
    assert.throws(() => lerIdsDasEtiquetas(ruim), (e) => e.status === 422 && e.campo === 'ids', JSON.stringify(ruim));
  }
  const muitos = Array.from({ length: MAX_ETIQUETAS_DE_UMA_VEZ + 1 }, (_, i) => i + 1);
  assert.throws(() => lerIdsDasEtiquetas(muitos), (e) => e.status === 422);
  assert.equal(lerIdsDasEtiquetas(muitos.slice(0, MAX_ETIQUETAS_DE_UMA_VEZ)).length, MAX_ETIQUETAS_DE_UMA_VEZ);
});

test('o rolo formatado diz se a etiqueta já foi impressa', () => {
  const base = { id: 1, codigo: 'R-0001', colecao: 'X', cor: '', largura_m: '2.000', metros: '10.00', situacao: 'disponivel', reservas: [] };
  assert.equal(formatarRolo(base).etiqueta_vezes, 0);
  assert.equal(formatarRolo(base).etiqueta_em, null);
  const f = formatarRolo({ ...base, etiqueta_vezes: 2, etiqueta_em: '2026-12-08T13:10:00.000Z' });
  assert.equal(f.etiqueta_vezes, 2);
  assert.equal(f.etiqueta_em, '2026-12-08T13:10:00.000Z');
});

// ── revisão adversarial (08/12/2026) ─────────────────────────────────────────────────────────────────────────────
test('os ids: a lista recebida tem teto ANTES do laço — uma lista enorme é recusada na hora (não para o processo)', () => {
  const enorme = Array.from({ length: 200000 }, (_, i) => i + 1);
  const t0 = process.hrtime.bigint();
  assert.throws(() => lerIdsDasEtiquetas(enorme), (e) => e.status === 422 && e.campo === 'ids');
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 50, `recusou em ${ms.toFixed(1)} ms (antes: ~17 s)`);
  // até o teto bruto, os repetidos contam uma vez só (a tela não repete; a rota aceita)
  const repetidos = Array.from({ length: MAX_IDS_RECEBIDOS_ETIQUETAS }, (_, i) => (i % MAX_ETIQUETAS_DE_UMA_VEZ) + 1);
  assert.equal(lerIdsDasEtiquetas(repetidos).length, MAX_ETIQUETAS_DE_UMA_VEZ);
  assert.throws(() => lerIdsDasEtiquetas([...repetidos, 1]), (e) => e.status === 422 && e.campo === 'ids');
  // 100 mil ids distintos: recusados no 501º (o laço não percorre o resto)
  const t1 = process.hrtime.bigint();
  assert.throws(() => lerIdsDasEtiquetas(enorme.slice(0, MAX_IDS_RECEBIDOS_ETIQUETAS)), (e) => e.status === 422);
  assert.ok(Number(process.hrtime.bigint() - t1) / 1e6 < 50);
});

test('a tela e o servidor têm o MESMO teto de rolos por impressão', () => {
  assert.equal(R.ROLOS_MAX, MAX_ETIQUETAS_DE_UMA_VEZ);
  assert.ok(R.ETIQUETAS_MAX >= R.ROLOS_MAX, 'as cópias multiplicam, os rolos não passam do teto do servidor');
});

test('na etiqueta ALTA o grupo de iguais longo quebra em até 2 linhas (cortado, dois grupos saíam iguais no papel)', () => {
  for (const T of [{ largura_mm: 100, altura_mm: 50 }, { largura_mm: 100, altura_mm: 70 }, { largura_mm: 62.5, altura_mm: 40 }]) {
    const c = R.css(T);
    const k = `.etr.${R.classeDoTamanho(T)}.etr-alta .etr-ig { white-space:normal; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2;`;
    assert.ok(c.includes(k), `${T.largura_mm} × ${T.altura_mm}`);
  }
  // na baixa (100 × 24) fica numa linha (o espaço de altura é pouco; o aviso da janela diz quando corta): a regra é só
  // da etiqueta com a classe etr-alta, que a de 24 mm não tem
  assert.ok(!R.html(ROLO, { tamanho: { largura_mm: 100, altura_mm: 24 }, qr: qrFalso }).includes('etr-alta'));
  // o HTML do grupo de 40 letras (o máximo do campo) sai inteiro — quem decide o que aparece é o CSS
  const grupo = 'LOTE FORNECEDOR 2389 TONALIDADE CLARA 01';
  const h = R.html({ ...ROLO, grupo }, { tamanho: { largura_mm: 100, altura_mm: 50 }, qr: qrFalso });
  assert.ok(h.includes(`<span class="etr-ig">IGUAIS ${grupo}</span>`));
});

test('a assinatura do texto: rolos de mesmo texto encaixam igual (mede-se um); lote, iguais ou cor diferentes, não', () => {
  const T = { largura_mm: 100, altura_mm: 24 };
  const a = R.assinaturaDoTexto(ROLO, T);
  assert.equal(R.assinaturaDoTexto({ ...ROLO, id: 8, codigo: 'R-0008' }, T), a, 'só o código (mesmo tamanho) muda');
  for (const muda of [{ lote: 'LOTE-FORNECEDOR-2026-12-08-XYZ' }, { grupo: 'LOTE FORNECEDOR 2389 TONALIDADE CLARA 01' }, { cor: 'BEGE' },
    { colecao: 'BLACKOUT PREMIUM LINHO TEXTURIZADO EXCLUSIVO' }, { metros: 30 }, { codigo: 'R-10000' }]) {
    assert.notEqual(R.assinaturaDoTexto({ ...ROLO, ...muda }, T), a, JSON.stringify(muda));
  }
  // na alta entram as reservas e a observação (na baixa, não aparecem)
  const comObs = { ...ROLO, obs: 'rolo com avaria na ponta' };
  assert.equal(R.assinaturaDoTexto(comObs, T), a);
  assert.notEqual(R.assinaturaDoTexto(comObs, { largura_mm: 100, altura_mm: 50 }), R.assinaturaDoTexto(ROLO, { largura_mm: 100, altura_mm: 50 }));
});

test('metros na entrada: corrigíveis na edição (o número grande da etiqueta), > 0 e até 2000; no cadastro são os metros', () => {
  assert.deepEqual(validarRolo({ metros_entrada: '50' }, { parcial: true }), { metros_entrada: 50 });
  assert.deepEqual(validarRolo({ metros_entrada: '47,5' }, { parcial: true }), { metros_entrada: 47.5 });
  for (const ruim of ['', '0', '-3', 'abc', '2001']) {
    assert.throws(() => validarRolo({ metros_entrada: ruim }, { parcial: true }), (e) => e.status === 422 && e.campo === 'metros_entrada', ruim);
  }
  const cadastro = validarRolo({ colecao: 'X', largura_m: '2,80', metros: '50', metros_entrada: '999' });
  assert.equal('metros_entrada' in cadastro, false, 'no cadastro a entrada é sempre os metros do rolo');
});
