/**
 * O MODELO DA ETIQUETA (07/12/2026) — sem banco, sem rede.
 * Pedido do cliente: etiqueta com mais campos (o tubo no tipo da peça, por exemplo), melhor uso do espaço e um
 * editor mais flexível. Aqui: o dicionário de campos, o TUBO da peça e o que o editor pode gravar (a letra em pt, as
 * opções de cada campo e o `layout`). O desenho na tela é `etiqueta-desenho.test.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPOS_ETIQUETA, CAMPOS_DO_PLANO, modeloUsaPlano, tuboDaPeca, pecaDeRolo, validarModelo, normCampos, normLayout, numNaFaixa,
  QR_POSICOES, CAIXAS, layoutParaGravar, layoutEhPadrao,
  idDeSetor, idDoModelo, CHAVE_ATTR,
} from '../src/etiquetas-modelo.js';
import { createRequire } from 'node:module';

/** o desenho da página (o mesmo módulo que a prévia e a impressão usam) */
const E = createRequire(import.meta.url)('../../pcp/public/assets/js/etiqueta-desenho.js');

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

test('o TUBO da peça: o forçado pelo admin › o equiparado › o do nome cotado › o natural do Motor › o da Estrutura (rolô)', () => {
  const venda = { nucleoTuboManual: 47, cotacao: { tubo_equiparado: 40 }, nucleoTuboAuto: 32, nucleoProdutoNome: 'Rolô (tubo 53)' };
  assert.deepEqual(tuboDaPeca({ spec: venda }), { mm: 47, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { ...venda, nucleoTuboManual: null } }), { mm: 40, origem: 'venda' });
  // o "(tubo NN)" do nome cotado é o tubo EFETIVO da cotação (já equiparado) — vence o tubo natural do Motor
  assert.deepEqual(tuboDaPeca({ spec: { ...venda, nucleoTuboManual: null, cotacao: { tubo_equiparado: null } } }), { mm: 53, origem: 'venda' });
  // pedido liberado antes do Comercial v2.140.1 (sem cotacao): a Soft equiparada ao 40 do ambiente — natural 32
  assert.deepEqual(tuboDaPeca({ spec: { nucleoTuboAuto: 32, nucleoProdutoNome: 'Rolô Soft (tubo 40)' } }), { mm: 40, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { nucleoTuboAuto: 32, nucleoProdutoNome: 'Rolô Soft' } }), { mm: 32, origem: 'venda' });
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

test('peça que não é de rolô não tem tubo — mesmo que a venda tenha ecoado o tubo de um rolô de mesma medida', () => {
  // a linha pelo SKU do Núcleo (o da peça, o da venda, o sentinela "__painel"); sem SKU, a família da Estrutura
  assert.equal(pecaDeRolo({ sku: 'soft_sheer' }), true);
  assert.equal(pecaDeRolo({ sku: 'premium47' }), true);
  assert.equal(pecaDeRolo({ sku: 'visionsheer' }), true);
  assert.equal(pecaDeRolo({ sku: 'plussize' }), true);
  for (const sku of ['painel3', 'painel4', '__painel', 'romana', 'romanateto', 'romanatetomot', 'fixa_cabecote', 'fixa_cantoneira_sheer', 'cortina_tecido', 'ph25', 'ph50aluminiocad', 'vertical', 'celular', 'toldo'])
    assert.equal(pecaDeRolo({ sku }), false, sku);
  assert.equal(pecaDeRolo({ spec: { produto_sku: 'painel4' } }), false);
  assert.equal(pecaDeRolo({ spec: { cotacao: { produto: '__painel' } } }), false);
  assert.equal(pecaDeRolo({ estruturaFamilia: 'ROMANA' }), false);
  assert.equal(pecaDeRolo({ estruturaFamilia: 'SOFT' }), true);
  assert.equal(pecaDeRolo({}), null, 'sem SKU e sem Estrutura: não dá para saber');
  // o SKU da peça manda (a Estrutura escolhida à mão pode ser de outra família)
  assert.equal(pecaDeRolo({ sku: 'painel3', estruturaFamilia: 'SOFT' }), false);
  // o tubo: painel japonês com o tubo natural ecoado, Romana de Teto motorizada — nada
  assert.equal(tuboDaPeca({ sku: 'painel4', spec: { nucleoTuboAuto: 40 } }), null);
  assert.equal(tuboDaPeca({ sku: 'romanatetomot', spec: { nucleoTuboAuto: 47, nucleoProdutoNome: 'Romana de Teto Motorizada' } }), null);
  assert.equal(tuboDaPeca({ spec: { cotacao: { produto: '__painel' }, nucleoTuboAuto: 40 } }), null);
  // rolô e o desconhecido continuam com o tubo da venda
  assert.deepEqual(tuboDaPeca({ sku: 'soft_sheer', spec: { nucleoTuboAuto: 32 } }), { mm: 32, origem: 'venda' });
  assert.deepEqual(tuboDaPeca({ spec: { nucleoTuboAuto: 32 } }), { mm: 32, origem: 'venda' });
});

test('validação: setores só com IDs, código impresso só como texto, nome em branco, campo do formulário com chave segura', () => {
  const ok = { nome: 'Corte', codigo: 'AMBOS', setores: [5, '1'], campos: [{ chave: 'attr:lado_do_comando' }, { chave: 'attr:Altura menor (m)' }] };
  assert.doesNotThrow(() => validarModelo(ok));
  recusa(() => validarModelo({ ...ok, setores: ['Fechamento'] }), /setores/);
  recusa(() => validarModelo({ ...ok, setores: [1.5] }), /setores/);
  recusa(() => validarModelo({ ...ok, setores: [null] }), /setores/);
  recusa(() => validarModelo({ ...ok, setores: [0] }), /setores/);
  recusa(() => validarModelo({ ...ok, setores: '5' }), /setores/);
  recusa(() => validarModelo({ ...ok, codigo: ['BARRAS'] }), /Código impresso/);
  recusa(() => validarModelo({ ...ok, codigo: 'barras' }), /Código impresso/);
  recusa(() => validarModelo({ nome: '   ' }, true), /Nome/);
  recusa(() => validarModelo({ nome: null }, true), /Nome/);
  recusa(() => validarModelo({ nome: ['X'] }, true), /Nome/);
  assert.doesNotThrow(() => validarModelo({ layout: null }, true), 'PUT parcial sem nome');
  recusa(() => validarModelo({ ...ok, campos: [{ chave: 'attr:' }] }), /formulário/);
  recusa(() => validarModelo({ ...ok, campos: [{ chave: 'attr:<b>' }] }), /formulário/);
  recusa(() => validarModelo({ ...ok, campos: [{ chave: { x: 1 } }] }), /chave/);
  recusa(() => validarModelo(null), /Modelo/);
  recusa(() => validarModelo([]), /Modelo/);
  assert.ok(CHAVE_ATTR.test('attr:tipo_do_local_de_instalacao'));
  assert.equal(idDeSetor('5'), 5); assert.equal(idDeSetor(5), 5);
  for (const v of [0, -1, 1.5, '1.5', 'x', '', null, undefined, true, [5], {}]) assert.equal(idDeSetor(v), null, String(v));
  assert.equal(idDoModelo('12'), 12); assert.equal(idDoModelo('1.5'), null); assert.equal(idDoModelo(undefined), null);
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
    { posicao: 'embaixo', numero: false, qr_posicao: 'lado', caixas: 'nenhuma', qr_mm: 15, barras_mm: null, margem_mm: null });
  assert.deepEqual(normLayout({}), { posicao: 'direita', numero: true, qr_posicao: 'lado', caixas: 'nenhuma', qr_mm: null, barras_mm: null, margem_mm: null });
  assert.equal(normLayout(null), null);
  assert.equal(normLayout([]), null);
  assert.equal(numNaFaixa('7,25', 4, 24), 7.3);
  assert.equal(numNaFaixa('abc', 4, 24), null);
  assert.equal(numNaFaixa(25, 4, 24), null);
});

test('o desenho de 08/12: a posição do QR e a separação das informações — o que vale, o que é recusado e o que fica gravado', () => {
  assert.doesNotThrow(() => validarModelo({ layout: { qr_posicao: 'acima', caixas: 'contorno' } }, true));
  assert.doesNotThrow(() => validarModelo({ layout: { qr_posicao: 'abaixo', caixas: 'divisoria' } }, true));
  assert.doesNotThrow(() => validarModelo({ layout: { qr_posicao: 'lado', caixas: 'nenhuma' } }, true));
  assert.doesNotThrow(() => validarModelo({ layout: { posicao: 'direita' } }, true), 'sem as chaves = o desenho de antes');
  recusa(() => validarModelo({ layout: { qr_posicao: 'cima' } }, true), /Posição do QR/);
  recusa(() => validarModelo({ layout: { qr_posicao: ['acima'] } }, true), /Posição do QR/);
  // o fundo cinza não é opção: a Argox é térmica e só imprime preto (sairia pontilhado)
  recusa(() => validarModelo({ layout: { caixas: 'fundo' } }, true), /Separação das informações/);
  assert.deepEqual(QR_POSICOES, ['lado', 'acima', 'abaixo']);
  assert.deepEqual(CAIXAS, ['nenhuma', 'contorno', 'divisoria']);
  const g = normLayout({ posicao: 'direita', qr_mm: '9,5', qr_posicao: 'acima', caixas: 'contorno' });
  assert.deepEqual([g.qr_posicao, g.caixas, g.qr_mm], ['acima', 'contorno', 9.5]);
  const lixo = normLayout({ qr_posicao: '<b>', caixas: 'fundo' });
  assert.deepEqual([lixo.qr_posicao, lixo.caixas], ['lado', 'nenhuma']);
  // a página e o servidor aceitam os MESMOS valores
  assert.deepEqual(E.QR_POSICOES, QR_POSICOES);
  assert.deepEqual(E.CAIXAS, CAIXAS);
});

test('gravar o desenho: a aba aberta ANTES do deploy (editor sem as opções de 08/12) não apaga o QR em cima nem a separação', () => {
  const gravado = { posicao: 'direita', numero: true, qr_posicao: 'acima', caixas: 'contorno', qr_mm: null, barras_mm: null, margem_mm: null };
  // o editor anterior grava null quando, para ele, tudo é o padrão — as opções que ele não conhece ficam
  const a = layoutParaGravar(null, gravado);
  assert.deepEqual([a.qr_posicao, a.caixas, a.qr_mm], ['acima', 'contorno', null]);
  // ... ou o desenho com os números dele, sem as chaves novas
  const b = layoutParaGravar({ posicao: 'direita', qr_mm: 9.5, barras_mm: 6.5, margem_mm: 1, numero: true }, gravado);
  assert.deepEqual([b.qr_posicao, b.caixas, b.qr_mm, b.barras_mm, b.margem_mm], ['acima', 'contorno', 9.5, 6.5, 1]);
  // o editor de hoje manda as duas: voltar ao padrão vale (e o banco guarda null, o desenho de sempre)
  const todoPadrao = { posicao: 'direita', qr_mm: null, barras_mm: null, margem_mm: null, numero: true, qr_posicao: 'lado', caixas: 'nenhuma' };
  assert.equal(layoutParaGravar(todoPadrao, gravado), null);
  assert.equal(layoutParaGravar({ ...todoPadrao, qr_posicao: null, caixas: null }, gravado), null, 'null escrito = mandou o padrão');
  const c = layoutParaGravar({ ...todoPadrao, caixas: 'divisoria' }, gravado);
  assert.deepEqual([c.qr_posicao, c.caixas], ['lado', 'divisoria']);
  // POST (nada gravado): o padrão vira null; o resto, o que veio
  assert.equal(layoutParaGravar(null, null), null);
  assert.equal(layoutParaGravar({}, null), null);
  assert.equal(layoutParaGravar(todoPadrao, null), null);
  assert.deepEqual(layoutParaGravar({ qr_posicao: 'abaixo' }, null),
    { posicao: 'direita', numero: true, qr_posicao: 'abaixo', caixas: 'nenhuma', qr_mm: null, barras_mm: null, margem_mm: null });
  // sem nada gravado de novo, o null do editor anterior continua sendo o desenho de sempre
  assert.equal(layoutParaGravar(null, { posicao: 'embaixo', qr_mm: 15, barras_mm: 5, numero: true }), null);
  // o padrão: qualquer número, o código embaixo, o número em texto desligado, o QR fora do lado ou a separação = desenho próprio
  assert.ok(layoutEhPadrao(null) && layoutEhPadrao({}) && layoutEhPadrao(todoPadrao));
  for (const x of [{ qr_mm: 10 }, { barras_mm: 5 }, { margem_mm: 1 }, { posicao: 'embaixo' }, { numero: false },
    { qr_posicao: 'acima' }, { caixas: 'contorno' }]) assert.ok(!layoutEhPadrao(x), JSON.stringify(x));
});
