/**
 * O DESENHO DA ETIQUETA (07/12/2026) — sem banco, sem navegador. O módulo é o da página
 * (`pcp/public/assets/js/etiqueta-desenho.js`, carregado aqui como CommonJS): o valor de cada campo, o HTML e o CSS
 * de uma etiqueta e a conta do espaço. O que importa provar:
 *   · o modelo de antes (sem `layout`) sai com o MESMO desenho — as mesmas medidas, o mesmo código de barras;
 *   · os campos novos (o tubo no tipo, o item, a peça no pedido, o comando, os cortes do plano) e o lado do comando,
 *     que o Comercial manda como `lado_do_comando` e nunca saía;
 *   · todo texto da peça passa por escape; cada modelo tem o seu CSS.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CAMPOS_ETIQUETA, validarModelo } from '../src/etiquetas-modelo.js';

const require = createRequire(import.meta.url);
const E = require('../../pcp/public/assets/js/etiqueta-desenho.js');
const EX = E.EXEMPLO;
/** o modelo de produção como está gravado (sem `layout`): 100 × 24, barras + QR, campos P/M/G */
const DE_ANTES = {
  id: 1, nome: 'Produção 100×24 (padrão)', largura_mm: 100, altura_mm: 24, codigo: 'AMBOS', setores: [],
  campos: [
    { chave: 'pedido', rotulo: 'Pedido', tam: 'P', negrito: true }, { chave: 'peca', rotulo: 'Peça', tam: 'P', negrito: true },
    { chave: 'produto', rotulo: 'Produto', tam: 'P', negrito: true }, { chave: 'lado', rotulo: '', tam: 'P', negrito: false },
    { chave: 'medidas', rotulo: 'Med', tam: 'P', negrito: true },
  ],
};

test('Code 128 B: início, verificador e fim certos — as barras da etiqueta em uso não mudam', () => {
  const seq = E.code128('PP171-1');
  assert.ok(seq.startsWith('211214'), 'start B');
  assert.ok(seq.endsWith('2331112'), 'stop');
  assert.equal(seq.length, 6 * ('PP171-1'.length + 2) + 7);
  // o dígito verificador: (104 + Σ posição × valor) mod 103 — o padrão dele é o penúltimo símbolo
  const vals = [...'PP171-1'].map((ch) => ch.charCodeAt(0) - 32);
  const chk = (104 + vals.reduce((s, v, i) => s + (i + 1) * v, 0)) % 103;
  const simbolos = seq.slice(0, -7).match(/.{6}/g);
  const dePara = new Map(); // o padrão de cada valor, tirado da própria tabela pelo texto (valores 0..94)
  for (let v = 0; v < 95; v++) dePara.set(E.code128(String.fromCharCode(v + 32)).slice(6, 12), v);
  assert.equal(simbolos.length, vals.length + 2);
  vals.forEach((v, i) => assert.equal(dePara.get(simbolos[i + 1]), v, `caractere ${i}`));
  assert.equal(E.code128(String.fromCharCode(chk + 32)).slice(6, 12) === simbolos[simbolos.length - 1] || chk > 94, true);
  assert.equal(E.modulosCode128('PP171-1'), 11 * ('PP171-1'.length + 3) + 2);
  assert.equal(E.code128('é'), null, 'fora do Code 128 B');
  assert.equal(E.barrasSVG('é'), null);
  assert.match(E.barrasSVG('PP1-1'), /^<svg viewBox="0 0 \d+ 10" preserveAspectRatio="none"/);
});

test('campos novos: o tubo no tipo, o item, a peça no pedido, o comando e o que vem do plano', () => {
  const v = (k, e = EX) => E.valor(k, e);
  assert.equal(v('produto'), 'Cortina Rolô', 'o campo de sempre não muda');
  assert.equal(v('produto_tubo'), 'Cortina Rolô · tubo 32');
  assert.equal(v('produto_tubo', { ...EX, produto: 'Motorizada Lisa (Tubo 47mm)', tubo: 47 }), 'Motorizada Lisa (Tubo 47mm)', 'não repete o tubo');
  assert.equal(v('produto_tubo', { ...EX, tubo: null }), 'Cortina Rolô');
  assert.equal(v('produto_tubo', { ...EX, produto: '' }), 'Tubo 32');
  assert.equal(v('tubo'), '32 mm');
  assert.equal(v('tubo', { ...EX, tubo: null }), '');
  assert.equal(v('modelo'), 'Rolô Soft Sheer (Sheer Stripe) (tubo 32)');
  assert.equal(v('estrutura'), 'Soft Sheer Mini — Bandô Vision');
  assert.equal(v('item'), '37');
  assert.equal(v('peca'), '12/12');
  assert.equal(v('peca_pedido'), '214/350');
  assert.equal(v('peca_pedido', { ...EX, peca_seq: 7, pecas_pedido: 350 }), '007/350');
  assert.equal(v('peca_pedido', { ...EX, peca_seq: null }), '');
  assert.equal(v('medidas'), '123,2 × 197,5 cm', 'vírgula decimal');
  assert.equal(v('medidas', { ...EX, largura: 132, altura: 164 }), '132 × 164 cm');
  assert.equal(v('altura_comando'), '1,90 m');
  assert.equal(v('altura_comando', { ...EX, atributos: { altura_comando: '1,60 m' } }), '1,60 m', 'o que a liberação grava');
  assert.equal(v('enrolamento'), 'Padrão');
  assert.equal(v('tecido_corte'), 'L 120,2 × A 410,0 cm');
  assert.equal(v('tecido_corte', { ...EX, tecido_corte: { l: 150, a: 300.5, panos: 2 } }), '2 panos · L 150,0 × A 300,5 cm');
  assert.equal(v('tecido_corte', { ...EX, tecido_corte: null }), '');
  assert.equal(v('cortes_perfil'), 'Bandô Vision 122,6 · Tubo 32mm Natural 120,4 · Base Sheer (Duo) 120,4 · Rolete da Base Duo 120,0');
  assert.equal(v('cortes_perfil', { ...EX, cortes: [{ comp: 'Perfil Lateral', perfil: 'Perfil Box 70', cm: 45, qtd: 2 }] }), 'Perfil Box 70 2× 45,0', 'o nome do perfil, como no documento');
  assert.equal(v('cortes_perfil', { ...EX, cortes: [] }), '');
  assert.equal(v('sequencia'), '037/350');
  assert.equal(v('campo_que_nao_existe'), '');
});

test('o LADO do comando sai (o Comercial manda `lado_do_comando`); os nomes antigos continuam valendo', () => {
  assert.equal(E.valor('lado', { atributos: { lado_do_comando: 'Esquerdo' } }), 'Esquerdo');
  assert.equal(E.valor('lado', { atributos: { acionamento_lado: 'Direito' } }), 'Direito');
  assert.equal(E.valor('lado', { atributos: { lado: 'Direito' } }), 'Direito');
  assert.equal(E.valor('lado', { atributos: {} }), '');
  assert.equal(E.valor('lado', {}), '');
});

test('atributos do formulário do Comercial: Sim/Não, número com vírgula e unidade, os que têm campo próprio no modelo ficam fora', () => {
  assert.equal(E.valor('attr:peca_lado_a_lado', EX), 'Sim');
  assert.equal(E.valor('attr:peca_lado_a_lado', { atributos: { peca_lado_a_lado: false } }), 'Não');
  assert.equal(E.valor('attr:peca_lado_a_lado', { atributos: { peca_lado_a_lado: 'true' } }), 'Sim');
  assert.equal(E.valor('attr:altura_do_comando', EX), '1,90 m');
  assert.equal(E.valor('attr:barra', { atributos: { barra: 12 } }), '12 cm');
  assert.equal(E.valor('attr:vias', { atributos: { vias: ['Esquerda', 'Direita'] } }), 'Esquerda, Direita');
  assert.equal(E.valor('attr:objeto', { atributos: { objeto: { a: 1 } } }), '');
  assert.equal(E.valor('attr:nada', EX), '');
  // as chaves de sempre (acabamento, janela…) ficam sempre fora; o lado, a altura do comando e o enrolamento só saem
  // de "Demais atributos" quando o modelo mostra o campo próprio deles (senão sumiriam da etiqueta)
  const demais = E.valor('atributos', EX);
  assert.match(demais, /Peça lado a lado: Sim/);
  assert.match(demais, /Local de instalação: Livre/);
  for (const sempreFora of ['Acabamento', 'Janela']) assert.ok(!demais.includes(sempreFora), sempreFora);
  for (const sai of ['Lado do comando', 'Altura do comando', 'Enrolamento']) assert.ok(demais.includes(sai), sai);
  const comOsCampos = E.valor('atributos', EX, new Set(['lado', 'altura_comando', 'enrolamento', 'attr:peca_lado_a_lado']));
  for (const fora of ['Lado do comando', 'Altura do comando', 'Enrolamento', 'Peça lado a lado']) assert.ok(!comOsCampos.includes(fora), fora);
  assert.match(comOsCampos, /Local de instalação: Livre/);
  // o HTML passa as chaves do modelo: com "Lado do acionamento" no modelo, o lado não se repete em "Demais atributos"
  const h = E.html(EX, { id: 9, campos: [{ chave: 'lado', rotulo: 'Lado' }, { chave: 'atributos' }], codigo: 'NENHUM' });
  assert.equal((h.match(/Direito/g) || []).length, 1, 'o lado sai uma vez só');
  const h2 = E.html(EX, { id: 9, campos: [{ chave: 'atributos' }], codigo: 'NENHUM' });
  assert.match(h2, /Lado do comando: Direito/);
  // só o que o formulário mandou: nada herdado do objeto
  for (const k of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf'])
    assert.equal(E.valor('attr:' + k, EX), '', k);
  assert.equal(E.rotuloDoAtributo('tamanho_do_gomo'), 'Tamanho do gomo');
  assert.equal(E.rotuloDoAtributo('chave_nova_do_formulario'), 'Chave nova do formulario');
});

test('o modelo de antes (sem desenho) sai com o MESMO desenho: as mesmas medidas, o mesmo HTML', () => {
  const h = E.html({ ...EX, codigo: 'PP171-1' }, DE_ANTES, { qr: () => '<svg id="qr"></svg>' });
  assert.match(h, /^<div class="et etm-1"><div class="et-campos">/);
  assert.match(h, /<\/div><div class="et-cod"><div class="et-bar"><svg [^>]+>.*<\/svg><\/div><div class="et-num">PP171-1<\/div><\/div><div class="et-qr"><svg id="qr"><\/svg><\/div><\/div>$/);
  assert.match(h, /<span class="et-cp" data-campo="pedido" style="font-size:5pt;font-weight:800;"><span class="et-rot">Pedido:<\/span> PED-2026\/0025<\/span>/);
  const c = E.css(DE_ANTES, true);
  for (const medida of ['width:100mm; height:24mm', 'padding:1.2mm 1.6mm', '.et-cod { width:32mm', '.et-bar { height:10.8mm; }',
    '.et-qr { width:20mm; height:20mm', '.et-num { font-size:5.5pt; text-align:center', 'page-break-after:always']) {
    assert.ok(c.includes(medida), `CSS sem "${medida}"`);
  }
  // a prévia com o tracejado por dentro, sem ocupar lugar (08/12: a borda de 1 px tirava espaço e a prévia não era o papel)
  assert.ok(E.css(DE_ANTES, false).includes('outline:1px dashed #bbb; outline-offset:-1px;'), 'a prévia com o tracejado');
  assert.ok(!/border:[^;]*dashed/.test(E.css(DE_ANTES, false)), 'nenhuma borda na prévia');
  assert.equal(E.css(DE_ANTES, false).replace('outline:1px dashed #bbb; outline-offset:-1px; margin:0 8px 8px 0;', ''),
    E.css(DE_ANTES, true).replace('page-break-after:always;', ''), 'prévia = papel, fora o tracejado e a quebra de página');
  const g = E.geometria(DE_ANTES, 'PP171-1');
  assert.deepEqual([g.posicao, g.campos.w, g.campos.h, g.qr, g.barras.w], ['direita', 41.8, 21.6, 20, 32]);
  // só QR, só barras e nenhum código: os blocos de sempre
  assert.match(E.html(EX, { ...DE_ANTES, codigo: 'QR' }), /<div class="et-cod"><div class="et-num">PP12345-12<\/div><\/div><div class="et-qr"><\/div>/);
  assert.ok(!E.html(EX, { ...DE_ANTES, codigo: 'BARRAS' }).includes('et-qr'));
  assert.match(E.html(EX, { ...DE_ANTES, codigo: 'NENHUM' }), /<div class="et-cod"><div class="et-num">PP12345-12<\/div><\/div><\/div>$/);
});

test('cada modelo tem o SEU CSS: duas etiquetas de modelos diferentes na mesma folha não brigam', () => {
  const a = E.css({ ...DE_ANTES, id: 7 }, false); const b = E.css({ ...DE_ANTES, id: 8, altura_mm: 30 }, false);
  const regras = (css) => css.split('}').map((r) => r.trim()).filter(Boolean);
  for (const r of regras(a)) assert.match(r, /^\.et\.etm-7[ {]/, r.slice(0, 60));
  for (const r of regras(b)) assert.match(r, /^\.et\.etm-8[ {]/, r.slice(0, 60));
  assert.equal(E.classeDoModelo({ id: 'a b"<' }), 'etm-a_b__');
  assert.equal(E.classeDoModelo(null), 'etm-novo');
});

test('código EMBAIXO dos campos: os campos ganham a largura até o QR; a barra fina com 0,33 mm', () => {
  const m = { ...DE_ANTES, layout: { posicao: 'embaixo', qr_mm: 15, barras_mm: 5, numero: true } };
  const g = E.geometria(m, 'PP171-1');
  assert.deepEqual([g.campos.w, g.campos.h, g.qr, g.barras.h], [80.3, 16.1, 15, 5]);
  assert.equal(g.barras.modulo_mm, E.MODULO_ALVO_MM);
  assert.ok(g.campos.w > E.geometria(DE_ANTES).campos.w * 1.9, 'quase o dobro da largura para os campos');
  const h = E.html({ ...EX, codigo: 'PP171-1' }, m);
  assert.match(h, /^<div class="et etm-1 et-emb"><div class="et-col"><div class="et-campos">.*<\/div><div class="et-codb"><div class="et-bar" style="width:36.96mm"><svg/);
  assert.match(h, /<div class="et-num">PP171-1<\/div><\/div><\/div><div class="et-qr"><\/div><\/div>$/);
  // só o QR, sem o número: os campos ficam com a altura toda
  const soQR = E.geometria({ ...m, codigo: 'QR', layout: { posicao: 'embaixo', qr_mm: 15, numero: false } });
  assert.deepEqual([soQR.campos.w, soQR.campos.h, soQR.barras], [80.3, 21.6, null]);
  // nenhum código, só o número em texto: a largura toda e a faixa do número
  const nenhum = E.geometria({ ...m, codigo: 'NENHUM', layout: { posicao: 'embaixo', numero: true } });
  assert.deepEqual([nenhum.qr, nenhum.campos.w, nenhum.campos.h], [0, 96.8, 18.5]);
  // código comprido numa etiqueta estreita: a barra fina abaixo do mínimo — o editor avisa
  const estreita = E.geometria({ ...m, largura_mm: 50 }, 'PP123456-123');
  assert.ok(estreita.barras.modulo_mm < E.MODULO_MIN_MM);
});

test('cortes de perfil na etiqueta: quantidade 0 não sai (o documento não corta); a quantidade inteira', () => {
  const e = { cortes: [
    { perfil: 'Vareta Romana', cm: 118.8, qtd: 0 },
    { perfil: 'Trilho Romana', cm: 118.5, qtd: 2 },
    { perfil: 'Base', cm: 100, qtd: 1 },
    { perfil: 'Tampa', cm: 50, qtd: 1.5 },
  ] };
  assert.equal(E.valor('cortes_perfil', e), 'Trilho Romana 2× 118,5 · Base 100,0 · Tampa 2× 50,0');
});

test('código EMBAIXO: o número em texto tem o espaço do próprio código — não passa por cima do QR', () => {
  const m = { id: 3, largura_mm: 100, altura_mm: 24, codigo: 'AMBOS', layout: { posicao: 'embaixo', qr_mm: 15, numero: true }, campos: [] };
  for (const cod of ['PP171-1', '78912345678901', '7891234567890123']) {
    const g = E.geometria(m, cod);
    const reservado = cod.length * 1.5 + 1;
    // barras + 2 mm antes + 3 mm depois + o número cabem na coluna dos campos (que termina antes do QR)
    assert.ok(g.barras.w + 5 + reservado <= g.campos.w + 0.01, `${cod}: ${g.barras.w} + 5 + ${reservado} > ${g.campos.w}`);
    assert.ok(g.barras.modulo_mm >= E.MODULO_MIN_MM, `${cod}: barra fina ${g.barras.modulo_mm}`);
  }
  // código longo demais para os dois: a barra fina não desce de 0,19 mm — é o número que cede (sai com "…")
  const longo = E.geometria(m, 'PED-2026/0025-PP171-12');
  assert.ok(longo.barras.modulo_mm >= E.MODULO_MIN_MM, `barra fina ${longo.barras.modulo_mm}`);
  assert.ok(longo.barras.w + 5 <= longo.campos.w + 0.01);
  // código curto: as barras com a barra fina de 0,33 mm, como antes
  assert.equal(E.geometria(m, 'PP171-1').barras.modulo_mm, 0.33);
  // o número que mesmo assim não coubesse é cortado (reticências), nunca desenhado por cima do QR
  assert.match(E.css(m, true), /\.et-num \{[^}]*overflow:hidden;[^}]*text-overflow:ellipsis/);
  assert.match(E.css(m, true), /\.et-codb \{[^}]*overflow:hidden/);
});

test('as opções de cada campo: linha nova, linha inteira, várias linhas, destaque, letra em pt, texto fixo e linha', () => {
  const m = {
    ...DE_ANTES,
    campos: [
      { chave: 'tubo', rotulo: 'Tubo', tam: 'G', negrito: true, destaque: true },
      { chave: 'medidas', rotulo: '', tam: 'M', quebra: true },
      { chave: 'cortes_perfil', rotulo: '', tam: 'P', varias_linhas: true },
      { chave: 'ambiente', rotulo: '', tam: 'P', linha_inteira: true, pt: 7.5 },
      { chave: '_linha' },
      { chave: '_texto', rotulo: 'FRÁGIL' },
      { chave: 'observacoes', rotulo: 'Obs', tam: 'P' },
      { chave: 'tecido_corte', rotulo: '', tam: 'P' },
    ],
  };
  const h = E.html({ ...EX, observacoes: '', tecido_corte: null }, m);
  assert.match(h, /<span class="et-cp et-dq" data-campo="tubo" style="font-size:8.5pt;font-weight:800;"><span class="et-rot">Tubo:<\/span> 32 mm<\/span>/);
  assert.match(h, /<span class="et-br"><\/span><span class="et-cp" data-campo="medidas"/);
  assert.match(h, /<span class="et-cp et-li et-vl" data-campo="cortes_perfil" style="font-size:5pt;">/);
  assert.match(h, /<span class="et-cp et-li" data-campo="ambiente" style="font-size:7.5pt;">/);
  assert.match(h, /<span class="et-hr"><\/span>/);
  assert.match(h, /<span class="et-cp" data-campo="_texto" style="font-size:6.5pt;">FRÁGIL<\/span>/);
  assert.ok(!h.includes('data-campo="observacoes"'), 'campo vazio não sai');
  assert.ok(!h.includes('data-campo="tecido_corte"'), 'sem plano, o corte do tecido não sai');
  assert.equal(E.tamanhoPt({ tam: 'G', pt: 30 }), 8.5, 'pt fora da faixa = o tamanho P/M/G');
  assert.equal(E.tamanhoPt({ tam: 'X' }), 6.5);
});

test('todo texto da peça e do modelo passa por escape (HTML, rótulo, texto fixo, código)', () => {
  const mau = '<img src=x onerror=alert(1)>';
  const e = { ...EX, codigo: 'PP1-1"><b>', ambiente: mau, atributos: { [mau]: mau, lado_do_comando: mau } };
  const m = { ...DE_ANTES, layout: { posicao: 'embaixo', numero: true }, campos: [
    { chave: 'ambiente', rotulo: '<i>Amb</i>' }, { chave: 'atributos' }, { chave: 'lado' }, { chave: '_texto', rotulo: mau },
    { chave: `attr:${mau}` }, { chave: '"><script>' },
  ] };
  for (const h of [E.html(e, m), E.html(e, DE_ANTES)]) {
    assert.ok(!/<img|<script|<i>|<b>/.test(h), h.slice(0, 200));
    assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;'));
  }
});

test('as sugestões do editor gravam sem erro e só usam campos do dicionário', () => {
  const chaves = new Set(CAMPOS_ETIQUETA.map((c) => c.chave));
  for (const [tipo, s] of Object.entries(E.SUGESTOES)) {
    assert.ok(s.nome && s.campos.length, tipo);
    for (const c of s.campos) assert.ok(chaves.has(c.chave), `${tipo}: "${c.chave}" fora do dicionário`);
    assert.doesNotThrow(() => validarModelo({ nome: s.nome, largura_mm: 100, altura_mm: 24, codigo: 'AMBOS', setores: [], campos: s.campos, layout: s.layout }), tipo);
  }
  // a peça de exemplo do editor preenche os campos novos (o editor mostra todos com valor)
  for (const k of ['produto_tubo', 'tubo', 'modelo', 'estrutura', 'item', 'peca_pedido', 'lado', 'altura_comando', 'enrolamento', 'tecido_corte', 'cortes_perfil']) {
    assert.ok(E.valor(k, EX), `exemplo sem "${k}"`);
  }
});

// ─── 08/12/2026 — pedido do cliente vendo a prévia: "mudar a posição do QR (em cima do código de barras talvez fique
// melhor)" e "algum tipo de fundo que deixe visível o início e o fim de uma informação" ─────────────────────────────
/** o modelo da prévia do cliente: código à direita, QR 9,5 mm, barras 6,5 mm, margem 1 mm */
const DA_PREVIA = { ...DE_ANTES, layout: { posicao: 'direita', qr_mm: 9.5, barras_mm: 6.5, margem_mm: 1, numero: true } };
const comLayout = (m, extra) => ({ ...m, layout: { ...m.layout, ...extra } });
const qrFalso = () => '<svg id="qr"></svg>';

test('QR EM CIMA do código de barras: o QR entra na coluna do código e os campos ganham a largura dele', () => {
  const lado = E.geometria(DA_PREVIA, 'PP232-1');
  const acima = E.geometria(comLayout(DA_PREVIA, { qr_posicao: 'acima' }), 'PP232-1');
  // a prévia do cliente dizia "Espaço dos campos: 53,5 × 22 mm"; com o QR em cima, 64,5 × 22 mm (+ o QR e uma folga)
  assert.deepEqual([lado.campos.w, lado.campos.h], [53.5, 22]);
  assert.deepEqual([acima.campos.w, acima.campos.h], [64.5, 22]);
  assert.deepEqual([acima.qr, acima.barras.h, acima.barras.w, acima.barras.modulo_mm], [9.5, 6.5, 32, lado.barras.modulo_mm]);
  assert.ok(acima.empilhado && !lado.empilhado);
  // a coluna cabe na altura: QR + folga + barras + folga + número
  assert.ok(acima.qr + 0.6 + acima.barras.h + 0.6 + 2.2 <= acima.campos.h + 1e-9);
  const h = E.html({ ...EX, codigo: 'PP232-1' }, comLayout(DA_PREVIA, { qr_posicao: 'acima' }), { qr: qrFalso });
  assert.match(h, /^<div class="et etm-1 et-emp"><div class="et-campos">/);
  assert.match(h, /<div class="et-cod"><div class="et-qr"><svg id="qr"><\/svg><\/div><div class="et-bar"><svg [^>]+>.*<\/svg><\/div><div class="et-num">PP232-1<\/div><\/div><\/div>$/);
  // embaixo: as barras e o número em cima, o QR embaixo
  const hb = E.html({ ...EX, codigo: 'PP232-1' }, comLayout(DA_PREVIA, { qr_posicao: 'abaixo' }), { qr: qrFalso });
  assert.match(hb, /<div class="et-cod"><div class="et-bar"><svg [^>]+>.*<\/svg><\/div><div class="et-num">PP232-1<\/div><div class="et-qr"><svg id="qr"><\/svg><\/div><\/div><\/div>$/);
  // o CSS: a coluna com a largura das barras; o QR do tamanho pedido; o número nunca sai da coluna
  const c = E.css(comLayout(DA_PREVIA, { qr_posicao: 'acima' }), true);
  for (const m of ['.et-cod { width:32mm; flex:0 0 auto; display:flex; flex-direction:column; justify-content:center; gap:0.6mm; }',
    '.et-qr { width:9.5mm; height:9.5mm', '.et-bar { height:6.5mm; flex:0 0 auto; }', 'white-space:nowrap; overflow:hidden; text-overflow:ellipsis']) {
    assert.ok(c.includes(m), `CSS sem "${m}"`);
  }
});

test('QR em cima: tamanhos automáticos, QR grande demais, só QR, sem QR e o código embaixo — nada passa da etiqueta', () => {
  const internoH = (g) => g.H - 2 * g.margem.v;
  // automático: o QR entre 8 e 14 mm e as barras com o resto, nunca abaixo de 3 mm
  for (const [W, H] of [[100, 24], [100, 30], [100, 40], [80, 20], [60, 25]]) {
    const g = E.geometria({ ...DE_ANTES, largura_mm: W, altura_mm: H, layout: { qr_posicao: 'acima' } }, 'PP232-1');
    assert.ok(g.qr >= 8 && g.qr <= 14, `${W}×${H}: QR ${g.qr}`);
    assert.ok(g.barras.h >= E.BARRAS_MIN_PILHA_MM, `${W}×${H}: barras ${g.barras.h}`);
    assert.ok(g.qr + g.barras.h + 2.2 + 1.2 <= internoH(g) + 0.01, `${W}×${H}: a coluna passa da etiqueta`);
    assert.ok(g.campos.w > E.geometria({ ...DE_ANTES, largura_mm: W, altura_mm: H }, 'PP232-1').campos.w, `${W}×${H}: os campos não ganharam largura`);
  }
  // o QR pedido maior do que cabe com as barras: o QR encolhe, as barras ficam com 3 mm (o editor avisa)
  const grande = E.geometria(comLayout(DA_PREVIA, { qr_posicao: 'acima', qr_mm: 20 }), 'PP232-1');
  assert.ok(grande.qr < 20 && Math.abs(grande.barras.h - E.BARRAS_MIN_PILHA_MM) < 0.01, JSON.stringify(grande));
  // só QR: o QR com o número embaixo, na coluna — os campos ganham quase a largura toda
  const soQR = { ...DE_ANTES, codigo: 'QR', layout: { qr_posicao: 'acima' } };
  const gq = E.geometria(soQR, 'PP232-1');
  assert.equal(gq.barras, null);
  assert.ok(gq.campos.w > E.geometria({ ...DE_ANTES, codigo: 'QR' }, 'PP232-1').campos.w + 15);
  assert.match(E.html({ ...EX, codigo: 'PP232-1' }, soQR, { qr: qrFalso }),
    new RegExp(`<div class="et-cod" style="width:${gq.cod.w}mm"><div class="et-qr"><svg id="qr"></svg></div><div class="et-num">PP232-1</div></div></div>$`));
  // sem QR (só barras / nenhum) e com o código embaixo: a posição do QR não muda nada
  for (const m of [{ ...DE_ANTES, codigo: 'BARRAS' }, { ...DE_ANTES, codigo: 'NENHUM' },
    { ...DE_ANTES, layout: { posicao: 'embaixo', qr_mm: 15, barras_mm: 5 } }]) {
    const com = comLayout(m, { qr_posicao: 'acima' });
    assert.equal(E.html({ ...EX, codigo: 'PP171-1' }, com, { qr: qrFalso }), E.html({ ...EX, codigo: 'PP171-1' }, { ...m, layout: m.layout || {} }, { qr: qrFalso }));
    assert.equal(E.css(com, true), E.css({ ...m, layout: m.layout || {} }, true));
  }
  // etiqueta pequena: o QR em cima não cabe — fica ao lado (o desenho de sempre); nada de NaN nem medida negativa
  const mini = E.geometria({ ...DE_ANTES, largura_mm: 30, altura_mm: 10, layout: { qr_posicao: 'acima', qr_mm: 40, barras_mm: 20 } }, 'PP232-1');
  assert.ok(!mini.empilhado && mini.pilha_recusada && mini.pilha_recusada.altura_min > 10, JSON.stringify(mini));
  assert.ok([mini.qr, mini.barras.h, mini.barras.w, mini.campos.w].every((v) => Number.isFinite(v) && v >= 0), JSON.stringify(mini));
  assert.ok(!/NaN|undefined|[:\s]-\d/.test(E.css({ ...DE_ANTES, largura_mm: 30, altura_mm: 10, layout: { qr_posicao: 'abaixo', qr_mm: 40 } }, true)));
});

test('SEPARAR as informações: contorno ou linha vertical, em preto puro (a Argox não tem cinza); o HTML não muda', () => {
  for (const base of [DA_PREVIA, comLayout(DA_PREVIA, { qr_posicao: 'acima' }), { ...DE_ANTES, layout: { posicao: 'embaixo', qr_mm: 15 } }]) {
    const nada = E.css(base, true);
    assert.equal(E.css(comLayout(base, { caixas: 'nenhuma' }), true), nada, 'nenhuma = o CSS de sempre');
    assert.equal(E.css(comLayout(base, { caixas: 'fundo' }), true), nada, 'valor desconhecido = o CSS de sempre');
    const ct = E.css(comLayout(base, { caixas: 'contorno' }), true);
    const dv = E.css(comLayout(base, { caixas: 'divisoria' }), true);
    assert.ok(ct.startsWith(nada) && dv.startsWith(nada), 'as caixas só ACRESCENTAM regras');
    // o contorno é um outline desenhado por DENTRO da caixa (sem ocupar lugar), com o espaço dele no padding: a caixa do
    // campo é a moldura inteira (o editor confere a caixa); caixas com a altura do texto
    assert.match(ct, /\.et-cp \{ box-sizing:border-box; outline:0\.25mm solid #000; outline-offset:-0\.25mm; border-radius:0\.6mm; padding:0\.35mm 0\.85mm 0\.25mm; line-height:1\.1; margin:0 0 0\.4mm; \}/);
    assert.match(ct, /\.et-campos \{ column-gap:1mm; row-gap:0; align-items:center; \}/);
    // a divisória é um traço posicionado na folga da direita do campo (fora do encaixe)
    assert.match(dv, /\.et-cp \{ box-sizing:border-box; position:relative; padding-right:1\.25mm; margin-bottom:0\.4mm; \}/);
    assert.match(dv, /\.et-cp::after \{ content:''; position:absolute; top:0; right:0; bottom:0; border-right:0\.25mm solid #000; \}/);
    assert.match(dv, /\.et-cp\.et-li \{ padding-right:0; \}/);
    assert.match(dv, /\.et-cp\.et-li::after, \S+ \.et-cp\.et-dq::after \{ content:none; \}/);
    // NENHUMA borda que ocupe lugar no campo: borda fina é arredondada pelo navegador conforme o zoom e a impressão
    // cortava a última linha que a prévia ampliada dizia caber
    for (const x of [ct, dv]) {
      const extra = x.slice(nada.length);
      for (const regra of extra.split('}').filter((r) => /\.et-cp(\.[\w-]+)? \{/.test(r))) {
        assert.ok(!/(^|[\s;{])border(-(top|right|bottom|left))?(-width)?:/.test(regra.split('{')[1]), `borda no campo: ${regra}`);
      }
    }
    // o espaço entre as linhas é a margem de cada campo (o "linha nova" não dobra o espaço)
    for (const x of [ct, dv]) assert.match(x, /\.et-campos \{ column-gap:1mm; row-gap:0;/);
    // só preto e branco no papel
    for (const x of [ct, dv]) for (const cor of x.match(/#[0-9a-fA-F]{3,6}\b/g)) assert.ok(['#000', '#fff'].includes(cor), cor);
    // o HTML é o mesmo (as caixas são só CSS)
    const e = { ...EX, codigo: 'PP232-1' };
    assert.equal(E.html(e, comLayout(base, { caixas: 'contorno' }), { qr: qrFalso }), E.html(e, base, { qr: qrFalso }));
  }
});

test('o rótulo escrito com ":" no fim não sai com "::" (ENRL:: Padrão, na prévia do cliente)', () => {
  assert.match(E.htmlDoCampo({ chave: 'enrolamento', rotulo: 'Enrl:' }, EX), /<span class="et-rot">Enrl:<\/span> Padrão<\/span>$/);
  assert.match(E.htmlDoCampo({ chave: 'altura_comando', rotulo: 'Com :: ' }, EX), /<span class="et-rot">Com:<\/span> 1,90 m<\/span>$/);
  assert.match(E.htmlDoCampo({ chave: 'enrolamento', rotulo: 'Enrl' }, EX), /<span class="et-rot">Enrl:<\/span> Padrão/);
  // rótulo só com ":" (ou espaços) = sem rótulo
  assert.match(E.htmlDoCampo({ chave: 'enrolamento', rotulo: ' : ' }, EX), /^<span class="et-cp" data-campo="enrolamento" style="[^"]*">Padrão<\/span>$/);
  // o texto fixo sai como foi escrito
  assert.match(E.htmlDoCampo({ chave: '_texto', rotulo: 'Atenção:' }, EX), />Atenção:<\/span>$/);
});

test('QR em cima só quando CABE: etiqueta baixa demais = o QR ao lado; empilhado, o QR nunca abaixo de 8 mm nem as barras abaixo de 3 mm', () => {
  let empilhados = 0; let recusados = 0;
  for (const codigo of ['AMBOS', 'QR']) for (const numero of [true, false]) for (const margem_mm of [null, 0.5, 2, 5])
    for (const qr_mm of [null, 8, 12, 30]) for (const barras_mm of [null, 3, 8, 20]) for (let H = 8; H <= 40; H += 0.5) {
      const m = { ...DE_ANTES, codigo, altura_mm: H, layout: { qr_posicao: H % 1 ? 'abaixo' : 'acima', numero, margem_mm, qr_mm, barras_mm } };
      const g = E.geometria(m, 'PP232-1');
      const h = E.html({ ...EX, codigo: 'PP232-1' }, m, { qr: qrFalso });
      const c = E.css(m, true);
      // o HTML, o CSS e a conta do espaço decidem igual
      assert.equal(h.includes(' et-emp"'), !!g.empilhado, `${codigo} ${H}: HTML × conta`);
      assert.equal(c.includes('flex-direction:column; justify-content:center; gap:0.6mm'), !!g.empilhado, `${codigo} ${H}: CSS × conta`);
      assert.ok(!/NaN|undefined/.test(c + JSON.stringify(g)), `${codigo} ${H}`);
      if (g.empilhado) {
        empilhados++;
        assert.ok(g.qr >= 8 - 1e-9, `${codigo} ${H} ${JSON.stringify(m.layout)}: QR ${g.qr}`);
        if (codigo === 'AMBOS') assert.ok(g.barras.h >= E.BARRAS_MIN_PILHA_MM - 1e-9, `${H}: barras ${g.barras.h}`);
        // a coluna cabe na altura da etiqueta
        const num = (numero || codigo === 'QR') ? 2.2 : 0; const folgas = 0.6 * ((codigo === 'AMBOS' ? 2 : 1) + (num ? 1 : 0) - 1);
        assert.ok(g.qr + (g.barras ? g.barras.h : 0) + num + folgas <= g.campos.h + 1e-6, `${codigo} ${H}: a coluna passa da etiqueta`);
        assert.ok(!g.pilha_recusada);
      } else {
        recusados++;
        assert.ok(g.pilha_recusada && g.pilha_recusada.altura_min > H, `${codigo} ${H}: recusado sem motivo`);
        // o QR ao lado = o desenho de sempre com o mesmo QR, barras e margem
        const lado = E.geometria({ ...m, layout: { ...m.layout, qr_posicao: 'lado' } }, 'PP232-1');
        assert.deepEqual({ ...g, pilha_recusada: undefined }, { ...lado, pilha_recusada: undefined });
        assert.equal(h, E.html({ ...EX, codigo: 'PP232-1' }, { ...m, layout: { ...m.layout, qr_posicao: 'lado' } }, { qr: qrFalso }));
      }
    }
  assert.ok(empilhados > 1000 && recusados > 1000, `${empilhados} empilhados, ${recusados} recusados`);
  // o limite exato: a altura mínima que o editor diz é a que empilha
  const base = { ...DE_ANTES, layout: { qr_posicao: 'acima' } };
  const min = E.geometria({ ...base, altura_mm: 10 }).pilha_recusada.altura_min;
  assert.equal(min, 16.8, 'QR 8 + barras 3 + número 2,2 + folgas 1,2 + margens 2,4');
  assert.ok(E.geometria({ ...base, altura_mm: min }).empilhado && !E.geometria({ ...base, altura_mm: min - 0.1 }).empilhado);
  // margem com 2 casas (a prévia aceita antes de gravar): a altura dita é arredondada para CIMA — com ela empilha
  for (const margem_mm of [1.21, 1.24, 1.26, 1.19]) {
    const m2 = { ...base, layout: { ...base.layout, margem_mm } };
    const a = E.geometria({ ...m2, altura_mm: 10 }).pilha_recusada.altura_min;
    assert.ok(E.geometria({ ...m2, altura_mm: a }).empilhado, `margem ${margem_mm}: ${a} mm não empilha`);
    assert.ok(!E.geometria({ ...m2, altura_mm: a - 0.1 }).empilhado, `margem ${margem_mm}: ${a - 0.1} mm empilha`);
  }
  // a etiqueta de produção (100 × 24) empilha com folga
  assert.ok(E.geometria({ ...base, altura_mm: 24 }).empilhado);
});

test('QR em cima: as barras pedidas valem com o QR automático; com os dois pedidos, o QR primeiro (o editor avisa as barras)', () => {
  const m = (layout) => ({ ...DE_ANTES, layout: { qr_posicao: 'acima', ...layout } });
  // 100 × 24: sobram 18,2 mm para o QR e as barras
  const auto = E.geometria(m({}), 'PP232-1');
  assert.deepEqual([auto.qr, auto.barras.h], [10.01, 8.19]);
  const so8 = E.geometria(m({ barras_mm: 8 }), 'PP232-1');
  assert.deepEqual([so8.barras.h, so8.qr], [8, 10.2], 'as barras de 8 mm valem; o QR fica com o resto');
  const altas = E.geometria(m({ barras_mm: 20 }), 'PP232-1');
  assert.deepEqual([altas.barras.h, altas.qr], [10.2, 8], 'barras altas demais: o QR fica com 8 mm');
  const dois = E.geometria(m({ qr_mm: 14, barras_mm: 10 }), 'PP232-1');
  assert.deepEqual([dois.qr, dois.barras.h], [14, 4.2]);
  const qrGrande = E.geometria(m({ qr_mm: 30 }), 'PP232-1');
  assert.deepEqual([qrGrande.qr, qrGrande.barras.h], [15.2, 3]);
});

test('só o QR na coluna: a largura da coluna é a do código DESTA peça (o espaço dos campos que o editor mostra é o desenhado)', () => {
  const m = { ...DE_ANTES, codigo: 'QR', layout: { qr_posicao: 'acima', qr_mm: 8 } };
  for (const codigo of ['PP1-1', 'PP232-1', 'PP12345-12', 'PP123456-123', 'PED-2026/0025-PP171-12']) {
    const g = E.geometria(m, codigo);
    const h = E.html({ ...EX, codigo }, m, { qr: qrFalso });
    assert.ok(h.includes(`<div class="et-cod" style="width:${g.cod.w}mm">`), codigo);
    assert.ok(g.cod.w >= 8 && g.campos.w === Math.round((100 - 3.2 - g.cod.w - 1.5) * 100) / 100, codigo);
  }
  assert.ok(E.geometria(m, 'PP123456-123').cod.w > E.geometria(m, 'PP1-1').cod.w);
  // com as barras, a coluna tem a largura das barras (não depende da peça): sem largura na etiqueta
  assert.ok(!/<div class="et-cod" style=/.test(E.html({ ...EX, codigo: 'PP232-1' }, { ...m, codigo: 'AMBOS' }, { qr: qrFalso })));
});
