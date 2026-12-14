/**
 * A ESPECIFICAÇÃO COMPLETA da peça para o documento 4 · Entrega e instalação (08/12/2026) — sem banco, sem rede.
 * Tudo o que a venda preencheu sai em texto; opção que não vale para a peça ("adormecida") e código sem nome não saem.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { especificacaoDaPeca, opcoesDaVenda, precisaDosRotulos, rotulosVazios, valorDoAtributo, lerAcabamento } from '../src/especificacao-peca.js';
import { atributosDoItemComercial } from '../src/routes/comercial.js';

const texto = (lista) => lista.map((x) => (x.rotulo ? `${x.rotulo}: ${x.texto}` : x.texto));
const ROT = (() => {
  const r = rotulosVazios();
  r.motores.m6 = 'Udinesse B (RF) 35, tubo 47';
  r.controles.a3 = 'Udinesse Controle 6 canais';
  r.cortina.pecas = { cortina: 'Cortina', forro: 'Forro' };
  r.cortina.estilos = { franzido: 'Franzido', gomos: 'Gomos (wave)' };
  r.cortina.mecanismos = { trilho_suico_alto: 'Trilho suíço caixa alta' };
  r.cortina.aberturas = { central: 'Abertura central (tecido cortado no meio)' };
  r.cortina.emissores = { cm_emissor_1c: 'Emissor 1 canal' };
  r.celular.motorizacoes = { bateria: 'Motor a bateria' };
  r.celular.controles = { c1: 'Controle 1 canal' };
  r.ph50Comandos = { fita: 'Fita' };
  return r;
})();

// o item 1 do PED-2026/0025 como está no PCP — rolô manual, bandô Vision, campos do formulário da venda
const ITEM_0025 = {
  produto: 'Cortina Rolô', colecao: 'SHEAR ELEGANCE TRADICIONAL', cor_tecido: 'OFF WHITE', cor_perfil: 'Branco', acionamento: 'Manual',
  observacoes: 'Sentido esquerda para direita',
  atributos: { janela: 'Vão Alumínio', acabamento: 'Com bandô Vision', afastamento: 0, enrolamento: 'Padrão', cor_componentes: 'Branco', lado_do_comando: 'Direito', peca_lado_a_lado: true, altura_do_comando: 1.9, local_de_instalacao: 'Livre', tipo_do_local_de_instalacao: 'Perfil de alumínio.' },
  spec_nucleo: { v: 1, tipo: 'Cortina Rolô', colecao: 'SHEAR ELEGANCE TRADICIONAL', cor: 'OFF WHITE', acabamento: 'Com bandô Vision', acionamento: 'Manual', produto_sku: 'soft_sheer', cotacao: { produto: '__auto', tubo_equiparado: null }, nucleoTuboAuto: 32, nucleoProdutoNome: 'Rolô Soft Sheer (Sheer Stripe) (tubo 32)' },
};

test('peça do PED-2026/0025: tudo o que a venda preencheu, na ordem da instalação', () => {
  const e = texto(especificacaoDaPeca({ item: ITEM_0025, medidas: { comando: 150 }, produtoNome: 'Rolô Soft Sheer (Sheer Stripe) (tubo 32)' }));
  assert.deepEqual(e, [
    'Tecido: SHEAR ELEGANCE TRADICIONAL · OFF WHITE', 'Acionamento: Manual', 'Acabamento: Com bandô Vision', 'Cor do perfil: Branco',
    'Janela: Vão Alumínio', 'Enrolamento: Padrão', 'Cor dos componentes: Branco', 'Lado do comando: Direito',
    'Peça lado a lado: Sim', 'Altura do comando: 1,90 m', 'Local de instalação: Livre', 'Tipo do local de instalação: Perfil de alumínio.',
    'Altura do comando (PCP): 1,50 m', 'Obs.: Sentido esquerda para direita',
  ]);
  const obs = especificacaoDaPeca({ item: ITEM_0025 }).find((x) => x.rotulo === 'Obs.');
  assert.equal(obs.destaque, true);
});

test('rolô motorizado: motor e controle ESCOLHIDOS pelo nome; sem nome (Núcleo fora) o código não sai', () => {
  const item = { ...ITEM_0025, acionamento: 'Motorizado', atributos: { acabamento: 'Com bandô Vision' }, observacoes: null,
    spec_nucleo: { ...ITEM_0025.spec_nucleo, acionamento: 'Motorizado', nucleoMotorSku: 'm6', nucleoEmissorSku: 'a3', nucleoTrilhoPlus: true } };
  assert.deepEqual(texto(especificacaoDaPeca({ item, rotulos: ROT })), [
    'Tecido: SHEAR ELEGANCE TRADICIONAL · OFF WHITE', 'Acionamento: Motorizado', 'Motor: Udinesse B (RF) 35, tubo 47',
    'Controle: Udinesse Controle 6 canais', 'Com trilho plus (barra estabilizadora)', 'Acabamento: Com bandô Vision', 'Cor do perfil: Branco',
  ]);
  const sem = texto(especificacaoDaPeca({ item }));
  assert.ok(!sem.some((t) => /m6|a3/.test(t)), 'código sem nome do Núcleo não sai');
  // controle "__sem": o cliente já tem
  const s2 = { ...item, spec_nucleo: { ...item.spec_nucleo, nucleoEmissorSku: '__sem' } };
  assert.ok(texto(especificacaoDaPeca({ item: s2, rotulos: ROT })).includes('Sem controle (cliente já possui)'));
  // peça MANUAL com motor gravado: a escolha ficou adormecida, não sai
  const s3 = { ...item, acionamento: 'Manual', spec_nucleo: { ...item.spec_nucleo, acionamento: 'Manual' } };
  assert.ok(!texto(especificacaoDaPeca({ item: s3, rotulos: ROT })).some((t) => t.startsWith('Motor:')));
});

test('box: perfil de afastamento só nas posições que valem; trilho plus adormecido com box', () => {
  const spec = { produto_sku: 'premium', acionamento: 'Manual', acabamento: 'Com bandô box somente guias laterais', nucleoTrilhoPlus: false,
    nucleoAfastamento: { sku: 'af_5', tamanho: '5 cm', lados: ['esq', 'dir', 'inf', 'sup'] } };
  const o = texto(opcoesDaVenda(spec, ROT));
  assert.deepEqual(o, ['Perfil de afastamento 5 cm: esquerda, direita, superior']);   // inferior fora: "somente guias laterais"
  assert.equal(lerAcabamento('Com bandô box somente guias laterais').guiaInferior, false);
});

test('bandô reto: abas por lado e revestimento; bandô sem aba não mostra aba', () => {
  const spec = { produto_sku: 'soft', acabamento: 'Bandô reto', nucleoBandoReto: { abaEsqCm: 16, abaDirCm: 0, revestimento: { colecao: 'AM 3059', cor: 'BEGE' } } };
  assert.deepEqual(texto(opcoesDaVenda(spec, ROT)), ['Abas do bandô: esquerda 16 cm · direita sem aba', 'Revestimento do bandô: AM 3059 · BEGE']);
  assert.deepEqual(texto(opcoesDaVenda({ ...spec, acabamento: 'Com bandô Vision' }, ROT)), []);
});

test('cortina de tecido: peça, estilo, mecanismo, abertura, volume, barra, altura do comando, curvas, controle', () => {
  const item = { produto: 'Cortina de Tecido', colecao: 'Linho Wide', cor_tecido: 'Areia', acionamento: 'Manual', atributos: {},
    spec_nucleo: { produto_sku: 'cortina', nucleoCortina: { peca: 'cortina', estilo: 'gomos', mecanismo: 'trilho_suico_alto', abertura: 'central', volume: 2.5, barra: 0.15, alturaComando: 1.2, curvas: 2, emissor: 'cm_emissor_1c' } } };
  assert.deepEqual(texto(especificacaoDaPeca({ item, produtoNome: 'Cortina de Tecido', rotulos: ROT })), [
    'Tecido: Linho Wide · Areia', 'Acionamento: Manual', 'Estilo: Gomos (wave)', 'Mecanismo: Trilho suíço caixa alta',
    'Abertura central (tecido cortado no meio)', 'Volume: 2,5×', 'Barra: 0,15 m', 'Altura do comando: 1,20 m', 'Curvas do trilho: 2', 'Controle: Emissor 1 canal',
  ]);
  // "Peça: Cortina" não sai — o nome do produto já diz; um FORRO sai
  assert.ok(texto(especificacaoDaPeca({ item: { ...item, spec_nucleo: { ...item.spec_nucleo, nucleoCortina: { peca: 'forro' } } }, produtoNome: 'Cortina de Tecido', rotulos: ROT })).includes('Peça: Forro'));
  // sem os nomes do Núcleo: id legível sai, código com "_" não
  const sem = texto(especificacaoDaPeca({ item, produtoNome: 'Cortina de Tecido' }));
  assert.ok(sem.includes('Estilo: Gomos') && sem.includes('Abertura: Central') && !sem.some((t) => /trilho_suico|cm_emissor/.test(t)));
  // a altura do comando do formulário não repete a da cortina
  const dup = { ...item, atributos: { altura_do_comando: 1.2 } };
  assert.equal(texto(especificacaoDaPeca({ item: dup, rotulos: ROT })).filter((t) => t.startsWith('Altura do comando')).length, 1);
});

test('PH 50mm, Celular e painel japonês', () => {
  assert.deepEqual(texto(opcoesDaVenda({ produto_sku: '__ph50', nucleoPh50: { comando: 'fita', monocomando: true } }, ROT)), ['Comando: Fita', 'Monocomando']);
  assert.deepEqual(texto(opcoesDaVenda({ produto_sku: 'celular', nucleoCelular: { motorizacao: 'bateria', controle: 'c1', angulo: true, fonteBateria: true } }, ROT, { acionamento: 'Motorizado' })),
    ['Motorização: Motor a bateria', 'Controle 1 canal', 'Celular em ângulo', 'Com fonte para carregar o motor']);   // o nome já começa por "Controle"
  assert.deepEqual(texto(opcoesDaVenda({ produto_sku: '__painel', nucleoPainel: { vias: 3, varetas: true, comando: false } }, ROT)), ['3 vias', 'Com varetas', 'Sem comando (panos soltos)']);
  // o que o nome do produto já diz não repete
  assert.deepEqual(texto(opcoesDaVenda({ produto_sku: '__painel', nucleoPainel: { vias: 3 } }, ROT, { jaImpresso: ['Painel japonês 3 vias'] })), []);
});

test('tubo equiparado, valores do formulário e a pergunta "precisa dos nomes do Núcleo?"', () => {
  assert.deepEqual(texto(opcoesDaVenda({ produto_sku: 'soft', cotacao: { tubo_equiparado: 47 } }, ROT)), ['Tubo: 47 mm (igual ao das outras peças do ambiente)']);
  assert.equal(valorDoAtributo('peca_lado_a_lado', false), 'Não');
  assert.equal(valorDoAtributo('altura_do_comando', '0,9'), '0,90 m');
  assert.equal(valorDoAtributo('qualquer', 2.125), '2,125');
  assert.equal(valorDoAtributo('lista', ['a', 'b']), 'a, b');
  assert.equal(valorDoAtributo('obj', { x: 1 }), '');
  assert.equal(precisaDosRotulos([ITEM_0025.spec_nucleo]), false);
  assert.equal(precisaDosRotulos([ITEM_0025.spec_nucleo, { nucleoMotorSku: 'm6' }]), true);
  assert.equal(precisaDosRotulos([{ nucleoEmissorSku: '__sem' }]), false);
  assert.deepEqual(especificacaoDaPeca({ item: null }), []);
});

// ── R4-06 (revisão de 12/12): a medida "comando" da peça (pcp_pecas.medidas.comando, em cm — a "altura do comando/bastão"
// que o PCP digita em metros no Editar Pedido) SUMIA quando a PH 50mm tinha o comando escolhido: os dois saíam com o
// rótulo "Comando" e a especificação guarda um rótulo só
test('R4-06: a medida do comando da peça não some quando a PH 50mm tem o comando escolhido', () => {
  const item = { produto: 'Persiana PH 50mm', colecao: 'MADEIRA NATURAL', cor_tecido: 'CEREJEIRA', acionamento: 'Manual', atributos: {},
    spec_nucleo: { produto_sku: 'ph50_madeira', nucleoPh50: { comando: 'cadarco' } } };
  const e = texto(especificacaoDaPeca({ item, medidas: { comando: 150 }, rotulos: { ...rotulosVazios(), ph50Comandos: { cadarco: 'Cadarço' } } }));
  assert.ok(e.includes('Comando: Cadarço'), e.join(' | '));
  assert.ok(e.some((t) => /1,50 m/.test(t)), `a medida do comando sumiu: ${e.join(' | ')}`);
});

test('R4-06: a altura do comando da venda e a medida do PCP — iguais saem uma vez; diferentes, as duas (a do PCP dita)', () => {
  const igual = texto(especificacaoDaPeca({ item: { ...ITEM_0025, atributos: { altura_do_comando: 1.5 } }, medidas: { comando: 150 } }));
  assert.deepEqual(igual.filter((t) => /comando/i.test(t)), ['Altura do comando: 1,50 m']);
  const dif = texto(especificacaoDaPeca({ item: ITEM_0025, medidas: { comando: 150 } }));
  assert.ok(dif.includes('Altura do comando: 1,90 m') && dif.includes('Altura do comando (PCP): 1,50 m'), dif.join(' | '));
  // outra medida do PCP com o mesmo nome de um campo da venda e valor diferente também não some
  const furos = texto(especificacaoDaPeca({ item: { ...ITEM_0025, atributos: { furos: '2' } }, medidas: { furos: '3' } }));
  assert.ok(furos.includes('Furos: 2') && furos.includes('Furos (PCP): 3'), furos.join(' | '));
});

// o `afastamento` que a liberação grava no formulário quando a venda escolheu o PERFIL de afastamento é a cópia legível
// dele, sem a pertinência: na peça com box ele repetia a opção; na peça SEM box (o motor ignora o perfil) mandava
// instalar um perfil que a peça não leva
test('perfil de afastamento: a cópia legível do formulário não repete a opção nem fura a pertinência', () => {
  const venda = { id: 'c1', tipo: 'Cortina Rolô', acabamento: 'Bandô Box com guias', nucleoAfastamento: { sku: 'af_5', tamanho: '5 cm', lados: ['esq', 'dir'] } };
  const item = { produto: 'Cortina Rolô', acionamento: 'Manual', atributos: atributosDoItemComercial(venda),
    spec_nucleo: { produto_sku: 'premium', acabamento: venda.acabamento, nucleoAfastamento: venda.nucleoAfastamento } };
  assert.ok(item.atributos.afastamento, 'a liberação grava a cópia legível');
  const box = texto(especificacaoDaPeca({ item }));
  assert.deepEqual(box.filter((t) => /afastamento/i.test(t)), ['Perfil de afastamento 5 cm: esquerda, direita']);
  // a mesma peça SEM box: o perfil ficou "adormecido" — não sai em lugar nenhum
  const semBox = { ...item, atributos: { ...item.atributos, acabamento: 'Com bandô Vision' }, spec_nucleo: { ...item.spec_nucleo, acabamento: 'Com bandô Vision' } };
  assert.deepEqual(texto(especificacaoDaPeca({ item: semBox })).filter((t) => /afastamento/i.test(t)), []);
  // o campo "afastamento" do FORMULÁRIO (sem o perfil escolhido) continua saindo — quando diz alguma coisa (0 = nada a fazer)
  assert.ok(texto(especificacaoDaPeca({ item: { ...ITEM_0025, atributos: { ...ITEM_0025.atributos, afastamento: 5 } } })).includes('Afastamento: 5'));
});

// ── 14/12/2026 (2026.12.14c) — o LAYOUT da ficha de instalação para imprimir: o papel do instalador sem ruído.
// Decisão (conservadora): só o que a venda PREENCHEU e diz alguma coisa — campo vazio ou ZERO ("Afastamento: 0",
// "0,00", "0,00 m") não sai; sim/não sai "Sim"/"Não"; nenhum valor cru de programa ("true", "false", "null",
// "undefined", "[object Object]"). O que vale diferente de zero continua saindo, inclusive a medida do PCP.
test('ficha de instalação sem ruído: vazio e ZERO não saem; Sim/Não com maiúscula; nenhum true/false/null cru', () => {
  const item = { ...ITEM_0025, observacoes: '  ', atributos: {
    acabamento: 'Com bandô Vision', afastamento: 0, furos: '0,00', medida_extra: '0', vazio: '', espacos: '   ', nulo: null,
    peca_lado_a_lado: true, campo_b: false, campo_c: 'true', campo_d: 'false', campo_e: 'sim', campo_f: 'não', campo_g: 'nao',
    campo_h: 'null', campo_i: 'undefined', campo_j: '[object Object]', altura_do_comando: 0, lado_do_comando: 'Direito' } };
  const e = texto(especificacaoDaPeca({ item, medidas: { comando: 0, outra: '0.0', vazia: '' } }));
  assert.ok(!e.some((t) => /^(Afastamento|Furos|Medida extra|Vazio|Espacos|Nulo|Campo h|Campo i|Campo j|Altura do comando|Outra|Vazia|Obs)/.test(t)), e.join(' | '));
  for (const esperado of ['Peça lado a lado: Sim', 'Campo b: Não', 'Campo c: Sim', 'Campo d: Não', 'Campo e: Sim', 'Campo f: Não', 'Campo g: Não', 'Lado do comando: Direito']) {
    assert.ok(e.includes(esperado), `falta «${esperado}»: ${e.join(' | ')}`);
  }
  assert.ok(!e.some((t) => /\b(true|false|null|undefined)\b|\[object|(^|\D)0,00(\D|$)|: 0$/.test(t)), e.join(' | '));
  // diferente de zero continua saindo (a medida do PCP também)
  const n = texto(especificacaoDaPeca({ item: { ...ITEM_0025, atributos: { afastamento: 5, furos: '2' } }, medidas: { comando: 150 } }));
  assert.ok(n.includes('Afastamento: 5') && n.includes('Furos: 2') && n.includes('Altura do comando: 1,50 m'), n.join(' | '));
  // o Sim/Não vale também no valorDoAtributo (o mesmo texto em qualquer documento que o use)
  assert.equal(valorDoAtributo('qualquer', true), 'Sim');
  assert.equal(valorDoAtributo('qualquer', 'TRUE'), 'Sim');
  assert.equal(valorDoAtributo('qualquer', 'null'), '');
});
