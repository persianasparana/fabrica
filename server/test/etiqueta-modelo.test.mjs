/**
 * O MODELO DA ETIQUETA (07/12/2026) — sem banco, sem rede.
 * Pedido do cliente: etiqueta com mais campos (o tubo no tipo da peça, por exemplo), melhor uso do espaço e um
 * editor mais flexível. Aqui: o dicionário de campos, o TUBO da peça e o que o editor pode gravar (a letra em pt, as
 * opções de cada campo e o `layout`). O desenho na tela é `etiqueta-desenho.test.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_ETIQUETA, CAMPOS_DO_PLANO, modeloUsaPlano, tuboDaPeca, validarModelo, normCampos, normLayout, numNaFaixa,
} from '../src/etiquetas-modelo.js';

/** os campos que existiam antes desta entrega: os modelos gravados usam estas chaves */
const CHAVES_DE_ANTES = [
  'pedido', 'cliente', 'produto', 'peca', 'medidas', 'colecao', 'cor_tecido', 'cor_perfil', 'acionamento', 'ambiente',
  'grupo_pedido', 'chegada_pcp', 'data_cliente', 'tipo', 'observacoes', 'setor', 'acabamento', 'lado',
  'cor_componentes', 'janela', 'atributos', 'marca', 'sequencia', 'corte_tecido',
];

/** o 422 da validação, com a mensagem */
const recusa = (fn, re) => assert.throws(fn, (e) => e.status === 422 && re.test(e.message));

test('dicionário de campos: as chaves de antes continuam; as novas têm grupo; os do plano marcados', () => {
  const chaves = CAMPOS_ETIQUETA.map((c) => c.chave);
  assert.equal(new Set(chaves).size, chaves.length, 'chave repetida');
  for (const k of CHAVES_DE_ANTES) assert.ok(chaves.includes(k), `a chave "${k}" saiu do dicionário`);
  for (const k of ['item', 'peca_pedido', 'produto_tubo', 'tubo', 'modelo', 'estrutura', 'altura_comando', 'enrolamento',
    'tecido_corte', 'cortes_perfil', '_texto', '_linha']) assert.ok(chaves.includes(k), `falta a chave nova "${k}"`);
  for (const c of CAMPOS_ETIQUETA) {
    assert.ok(c.rotulo && c.grupo, `"${c.chave}" sem rótulo ou grupo`);
    assert.ok(!c.fonte || ['plano', 'desenho'].includes(c.fonte), `"${c.chave}" com fonte estranha`);
  }
  assert.deepEqual([...CAMPOS_DO_PLANO].sort(), ['corte_tecido', 'cortes_perfil', 'sequencia', 'tecido_corte']);
});

test('o modelo que mostra um campo do plano faz a etiqueta ler o plano do pedido', () => {
  assert.equal(modeloUsaPlano({ campos: [{ chave: 'pedido' }, { chave: 'cortes_perfil' }] }), true);
  assert.equal(modeloUsaPlano({ campos: [{ chave: 'tecido_corte' }] }), true);
  assert.equal(modeloUsaPlano({ campos: [{ chave: 'pedido' }, { chave: 'tubo' }] }), false);
  assert.equal(modeloUsaPlano({ campos: null }), false);
  assert.equal(modeloUsaPlano(null), false);
});

test('o TUBO da peça: o forçado pelo admin › o equiparado › o do Motor › o do nome cotado › o da Estrutura (rolô)', () => {
  const venda = { nucleoTuboManual: 47, cotacao: { tubo_equiparado: 40 }, nucleoTuboAuto: 32, nucleoProdutoNome: 'Rolô (tubo 53)' };
  assert.deepEqual(tuboDaPeca({ spec: venda }), { mm: 47, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { ...venda, nucleoTuboManual: null } }), { mm: 40, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { ...venda, nucleoTuboManual: null, cotacao: { tubo_equiparado: null } } }), { mm: 32, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { nucleoProdutoNome: 'Rolô Soft Sheer (Sheer Stripe) (tubo 32)' } }), { mm: 32, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { nucleoProdutoNome: 'Motorizada Lisa (Tubo 47mm)' } }), { mm: 47, origem: 'venda' });
  // zero, negativo e "sim/não" não são tubo
  assert.deepEqual(tuboDaPeca({ spec: { nucleoTuboManual: 0, nucleoTuboAuto: 32 } }), { mm: 32, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { nucleoTuboManual: -5, nucleoEquiparaTubo: true } }), null);
  assert.equal(tuboDaPeca({ spec: { nucleoProdutoNome: 'Rolô (tubo 0)' } }), null);
  // sem nada da venda: a Estrutura do PCP — só nas famílias de rolô (na horizontal o "tubo" é a lâmina)
  assert.deepEqual(tuboDaPeca({ spec: null, estruturaTubo: '32mm', estruturaFamilia: 'SOFT' }), { mm: 32, origem: 'estrutura' });
  assert.deepEqual(tuboDaPeca({ estruturaTubo: '47 mm', estruturaFamilia: 'motorizadas' }), { mm: 47, origem: 'estrutura' });
  assert.equal(tuboDaPeca({ estruturaTubo: '25mm', estruturaFamilia: 'HORIZONTAL' }), null);
  assert.equal(tuboDaPeca({ estruturaTubo: '32mm', estruturaFamilia: 'ROMANA' }), null);
  // a venda vence a Estrutura
  assert.deepEqual(tuboDaPeca({ spec: { nucleoTuboAuto: 40 }, estruturaTubo: '32mm', estruturaFamilia: 'SOFT' }), { mm: 40, origem: 'venda' });
  assert.equal(tuboDaPeca(), null);
  assert.equal(tuboDaPeca({ spec: [] }), null);
});

test('validação do modelo: a letra em pt e o desenho; o modelo de antes (sem eles) passa', () => {
  const antes = { nome: 'Produção', largura_mm: 100, altura_mm: 24, codigo: 'AMBOS', setores: [], campos: [{ chave: 'pedido', rotulo: 'Pedido', tam: 'P', negrito: true }] };
  assert.doesNotThrow(() => validarModelo(antes));
  assert.doesNotThrow(() => validarModelo({ ...antes, campos: [{ chave: 'tubo', pt: '7,5' }], layout: { posicao: 'embaixo', qr_mm: 15, barras_mm: 5, margem_mm: '1,2' } }));
  assert.doesNotThrow(() => validarModelo({ ...antes, layout: null }), 'layout null = volta ao desenho de sempre');
  assert.doesNotThrow(() => validarModelo({ ...antes, layout: { posicao: 'direita', qr_mm: '', barras_mm: null } }), 'vazio = automático');
  recusa(() => validarModelo({ ...antes, campos: [{ chave: 'tubo', pt: 3 }] }), /letra/);
  recusa(() => validarModelo({ ...antes, campos: [{ chave: 'tubo', pt: 30 }] }), /letra/);
  recusa(() => validarModelo({ ...antes, campos: [{ chave: 'tubo', pt: 'grande' }] }), /letra/);
  recusa(() => validarModelo({ ...antes, campos: [{ chave: 'tubo', tam: 'XG' }] }), /P, M ou G/);
  recusa(() => validarModelo({ ...antes, layout: { posicao: 'cima' } }), /Posição/);
  recusa(() => validarModelo({ ...antes, layout: { qr_mm: 50 } }), /QR/);
  recusa(() => validarModelo({ ...antes, layout: { barras_mm: 2 } }), /barras/);
  recusa(() => validarModelo({ ...antes, layout: { margem_mm: 0.2 } }), /Margem/);
  recusa(() => validarModelo({ ...antes, layout: [1, 2] }), /Desenho/);
  recusa(() => validarModelo({ ...antes, layout: 'embaixo' }), /Desenho/);
  // o PUT parcial: só o desenho
  assert.doesNotThrow(() => validarModelo({ layout: { posicao: 'embaixo' } }, true));
});

test('o que fica gravado: só as chaves conhecidas; as opções só quando ligadas; a letra com 1 casa', () => {
  const [a, b] = normCampos([
    { chave: ' tubo ', rotulo: 'Tubo', tam: 'G', negrito: true, pt: '8,45', destaque: true, quebra: false, cor: 'vermelho', varias_linhas: 'sim' },
    { chave: 'attr:lado_do_comando', rotulo: 'x'.repeat(80) },
  ]);
  assert.deepEqual(a, { chave: 'tubo', rotulo: 'Tubo', tam: 'G', negrito: true, pt: 8.5, destaque: true });
  assert.deepEqual(b, { chave: 'attr:lado_do_comando', rotulo: 'x'.repeat(60), tam: 'M', negrito: false });
  assert.deepEqual(normCampos(null), []);
  assert.deepEqual(normLayout({ posicao: 'embaixo', qr_mm: '15', barras_mm: 99, margem_mm: '', numero: false, extra: 1 }),
    { posicao: 'embaixo', numero: false, qr_mm: 15, barras_mm: null, margem_mm: null });
  assert.deepEqual(normLayout({}), { posicao: 'direita', numero: true, qr_mm: null, barras_mm: null, margem_mm: null });
  assert.equal(normLayout(null), null);
  assert.equal(normLayout([]), null);
  assert.equal(numNaFaixa('7,25', 4, 24), 7.3);
  assert.equal(numNaFaixa('abc', 4, 24), null);
  assert.equal(numNaFaixa(25, 4, 24), null);
});
