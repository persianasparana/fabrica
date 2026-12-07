/**
 * A PEÇA PELA ESTRUTURA DO PRODUTO (PCP) e a CONFERÊNCIA com o plano de corte do Núcleo (29/11/2026) —
 * sem banco, sem rede. As Estruturas são as do cadastro oficial (`data/estrutura-produtos.json`, o seed
 * do PCP); o plano do Núcleo é uma cópia das linhas de `planoCortes` (as variantes do pedido 2026/1348 e
 * as que divergem do PCP).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calcularCortes, calcularCortesTolerante } from '../src/corte.js';
import {
  PRODUCAO_CFG_PADRAO, producaoCfg, destinoPadrao, destinoDoComponente, chaveMaterial, resolverEstrutura,
  escopoDaPeca, papelDoCorte, regraDaFormula, regrasDaEstrutura, calcularPecaPelaEstrutura, conferirCortes,
  semelhanca, nomeEVezesDaLinha, textoDaRegra, variantesDaEstrutura,
} from '../src/estrutura-peca.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const estrutura = (chave, extra = {}) => ({ id: SEED.findIndex((p) => p.chave === chave) + 1, ...SEED.find((p) => p.chave === chave), ...extra });

/** as linhas do plano do Núcleo (cm) para uma variante: [comp, 'L'|'H'|'F', delta | texto] */
const NUCLEO = {
  soft_sheer_bando: [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.8], ['Base Sheer', 'L', -2.8], ['Tubo rolete', 'L', -3.2], ['Tecido largura', 'L', -3], ['Tecido altura', 'H', 15]],
  mot_sheer_plus_47: [['Trilho Plus', 'L', -0.4], ['Tubo 47mm', 'L', -3.1], ['Base Duo', 'L', -3.1], ['Rolete Duo', 'L', -3.5], ['Tecido largura', 'L', -3.3], ['Tecido altura', 'H', 15]],
  soft_lisa_box70: [['Box 70mm', 'L', -0.6], ['Tubo 32mm', 'L', -2.7], ['Base Q. Média', 'L', -5], ['Guia lateral (×2)', 'H', -7], ['Guia inferior', 'L', -12], ['Perfil superior/inferior', 'L', -10.2], ['Perfil lateral (×2)', 'H', -0.4], ['Tecido largura', 'L', -3.1], ['Tecido altura', 'H', 15]],
  romana: [['Trilho Romana', 'L', -1.5], ['Eixo', 'L', -4.5], ['Base Q. Baixa', 'L', -1], ['Tamanho dos gomos', 'F', 'H/(nGomos+1)+1'], ['Largura das varetas', 'L', -1.2], ['Qtd. varetas', 'F', 'por faixa de altura (2/4/6...)'], ['Tecido largura', 'L', -1], ['Tecido altura', 'F', 'H + nGomos + 10']],
  painel_3vias: [['Trilho Painel', 'L', -2.6], ['Vias do painel', 'F', '(L+20)/3'], ['Base baixa', 'F', '(L+20)/3'], ['Tecido largura', 'F', '(L+20)/3'], ['Tecido altura', 'H', -1.5]],
};
/** o plano de uma peça (cm) como o Núcleo devolve; `sheerDobro` = a regra da v14.101 na altura do tecido */
function linhasDoNucleo(variante, L, H, { sheerDobro = null } = {}) {
  return NUCLEO[variante].map(([comp, base, delta]) => {
    if (base === 'F') return { comp, medida: null, formula: delta };
    if (sheerDobro != null && /^tecido altura$/i.test(comp)) return { comp, medida: Math.round((2 * H + sheerDobro) * 10) / 10, base: '2H', delta: sheerDobro, regra: 'sheer_dobro' };
    return { comp, medida: Math.round(((base === 'L' ? L : H) + delta) * 10) / 10, base, delta };
  });
}

test('calcularCortesTolerante — igual ao motor de sempre quando tudo calcula; linha a linha quando falta medida', () => {
  const e = estrutura('soft-sheer-bando-vision');
  const medidas = { largura: 123.2, altura: 197.5, l: 123.2, a: 197.5, qtd: 1, qtde: 1 };
  assert.deepEqual(calcularCortesTolerante(e.cortes, medidas), calcularCortes(e.cortes, medidas));
  // PH 50mm: `furos` e `modelo` são medidas da PEÇA — sem elas a Ordem de Corte antiga desistia da peça inteira
  const ph = estrutura('ph-50mm-aluminio');
  const m = { largura: 1.5, altura: 2, l: 1.5, a: 2, qtd: 1, qtde: 1 };
  assert.throws(() => calcularCortes(ph.cortes, m), /furos/i);
  const linhas = calcularCortesTolerante(ph.cortes, m);
  const por = Object.fromEntries(linhas.map((l) => [l.key, l]));
  assert.equal(Math.round(por.qtd_laminas.valor * 100) / 100, 44.32, 'o que não depende de furos/modelo sai');
  assert.equal(por.cadarco.valor, 2.25);
  assert.equal(por.furo_central.valor, null);
  assert.match(por.furo_central.erro, /furos/i);
  assert.match(por.corda3.erro, /modelo|furo/i, 'quem depende de um corte que falhou também falha — com o motivo');
  // com as medidas da peça, tudo calcula
  assert.ok(calcularCortesTolerante(ph.cortes, { ...m, furos: 4, modelo: 4 }).every((l) => l.valor != null && !l.erro));
  // referência circular não trava
  const circ = calcularCortesTolerante([{ nome: 'A', formula: 'b + 1' }, { nome: 'B', formula: 'a + 1' }, { nome: 'C', formula: 'L - 1' }], { l: 10 });
  assert.match(circ[0].erro, /circular/i); assert.match(circ[1].erro, /circular/i); assert.equal(circ[2].valor, 9);
});

test('regraDaFormula — "medida da peça ± desconto" em palavras; o que não é isso fica sem regra', () => {
  const r = (formula, unidade = 'cm', outros = []) => regraDaFormula([{ nome: 'X', formula }, ...outros], 0, unidade);
  assert.deepEqual(r('L - 0.6'), { base: 'L', vezes: 1, delta: -0.6 });
  assert.deepEqual(r('A + 15'), { base: 'A', vezes: 1, delta: 15 });
  assert.deepEqual(r('2*A + 20'), { base: 'A', vezes: 2, delta: 20 });
  assert.deepEqual(r('largura - 12'), { base: 'L', vezes: 1, delta: -12 });
  assert.deepEqual(r('L'), { base: 'L', vezes: 1, delta: 0 });
  assert.deepEqual(r('A+0.25', 'm'), { base: 'A', vezes: 1, delta: 0.25 });
  assert.equal(r('(L + 20) / 3'), null, 'divisão por vias não é desconto');
  assert.equal(r('L*A'), null);
  assert.equal(r('A + varetasRomana(A) + 10'), null, 'função em degraus nunca vira regra');
  assert.equal(r('SE(L<120;L-1;L-2)'), null);
  assert.equal(r('outro - 0.3', 'cm', [{ nome: 'Outro', formula: 'L - 1' }]), null, 'referência a outro corte: mostra a fórmula');
  assert.equal(r('12'), null, 'constante não é medida da peça');
  assert.equal(textoDaRegra({ base: 'L', vezes: 1, delta: -0.6 }), 'largura − 0,6 cm');
  assert.equal(textoDaRegra({ base: 'A', vezes: 2, delta: 15 }), '2 × altura + 15 cm');
  assert.equal(textoDaRegra({ base: 'L', vezes: 1, delta: 0 }), 'largura');
  assert.equal(textoDaRegra(null), null);
  // por estrutura, de uma vez
  assert.deepEqual(regrasDaEstrutura(estrutura('soft-sheer-bando-vision')).map((x) => x && x.delta), [-0.6, -2.8, -2.8, -3.2, -3, 15]);
});

test('calcularPecaPelaEstrutura — cortes, papéis, quantidades e componentes da Soft Sheer com bandô (peça do 2026/1348)', () => {
  const r = calcularPecaPelaEstrutura(estrutura('soft-sheer-bando-vision'), { largura: 123.2, altura: 197.5 });
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.cortes.map((c) => [c.nome, c.papel, c.cm, c.qtd, c.barra_m]), [
    ['Bandô Vision', 'barra', 122.6, 1, 6],
    ['Tubo 32mm Natural', 'barra', 120.4, 1, 6],
    ['Base Sheer (Duo)', 'barra', 120.4, 1, 6],
    ['Rolete da Base Duo', 'barra', 120, 1, 6],
    ['Tecido (Largura)', 'tecido_largura', 120.2, 1, null],
    ['Tecido (Altura)', 'tecido_altura', 410, 1, null],
  ]);
  assert.deepEqual(r.cortes[5].regra, { base: 'A', vezes: 2, delta: 15 }, 'sheer: 2 × altura + folga do tubo (decisão de 27/11)');
  assert.equal(r.cortes[0].perfil, 'Bandô Vision', 'sem "perfil" no cadastro, o material é o nome do corte');
  assert.deepEqual(r.cortes[0].regra, { base: 'L', vezes: 1, delta: -0.6 });
  const comp = Object.fromEntries(r.componentes.map((c) => [c.nome, c]));
  assert.equal(comp['Comando Mini'].qtd, 1);
  assert.equal(comp['Tampa Base Duo'].qtd, 2);
  assert.equal(comp['Garra p/ Bandô Vision'].qtd, 3, 'garrasPorLargura(123,2) = 3');
  assert.equal(comp['Garra p/ Bandô Vision'].destino, 'instalacao', 'garra: instalação pelo padrão');
  assert.equal(comp['Comando Mini'].destino, 'producao');
  assert.equal(comp['Comando Mini'].un, 'un');
});

test('calcularPecaPelaEstrutura — o "destino", a unidade e o material do cadastro vencem o padrão', () => {
  const e = estrutura('soft-sheer-bando-vision');
  const editada = {
    ...e,
    cortes: e.cortes.map((c) => (c.nome === 'Base Sheer (Duo)' ? { ...c, perfil: 'Base Duo' } : c)),
    componentes: e.componentes.map((c) => (/Suporte X10/.test(c.nome) ? { ...c, destino: 'instalacao', un: 'par', sku: 'soft_sup_x10_par' }
      : /Garra/.test(c.nome) ? { ...c, destino: 'producao' } : c)),
  };
  const r = calcularPecaPelaEstrutura(editada, { largura: 250, altura: 100 });
  assert.equal(r.cortes.find((c) => c.nome === 'Base Sheer (Duo)').perfil, 'Base Duo');
  const comp = Object.fromEntries(r.componentes.map((c) => [c.nome, c]));
  assert.deepEqual([comp['Suporte X10 Médio'].destino, comp['Suporte X10 Médio'].un, comp['Suporte X10 Médio'].sku], ['instalacao', 'par', 'soft_sup_x10_par']);
  assert.equal(comp['Garra p/ Bandô Vision'].destino, 'producao', 'o cadastro disse produção');
  assert.equal(comp['Garra p/ Bandô Vision'].qtd, 6, 'garrasPorLargura(250) = 6');
  // palavras do padrão são parâmetro
  assert.equal(destinoPadrao('Suporte X10 Médio', ['suporte']), 'instalacao');
  assert.equal(destinoPadrao('Suporte X10 Médio', []), 'producao');
  assert.equal(destinoPadrao('BUCHA 5MM DE INSTALAÇÃO'), 'instalacao');
  assert.equal(destinoDoComponente({ nome: 'Garra', destino: 'qualquer' }), 'instalacao', 'destino inválido no cadastro = o padrão');
  assert.equal(chaveMaterial('  Tampa   Base DUO '), 'tampa base duo');
});

test('calcularPecaPelaEstrutura — Romana: a quantidade de varetas e a altura do tecido saem da fórmula (o Núcleo só tem o texto)', () => {
  const r = calcularPecaPelaEstrutura(estrutura('romana-padrao'), { largura: 150, altura: 200 });
  assert.deepEqual(r.erros, []);
  const vareta = r.cortes.find((c) => /Vareta/.test(c.nome));
  assert.deepEqual([vareta.cm, vareta.qtd, vareta.papel], [148.8, 8, 'barra'], 'varetasRomana(200) = 8 varetas de L − 1,2');
  const alt = r.cortes.find((c) => c.papel === 'tecido_altura');
  assert.equal(alt.cm, 218, '200 + 8 + 10');
  assert.equal(alt.regra, null, 'fórmula com função: o documento mostra a fórmula');
  assert.equal(r.componentes.find((c) => /Garra p\/ Romana/.test(c.nome)).qtd, 4);
});

test('calcularPecaPelaEstrutura — estrutura em METROS (PH): valor na unidade do produto, medidas da peça em cm, erro por linha', () => {
  const ph = estrutura('ph-50mm-aluminio');
  const sem = calcularPecaPelaEstrutura(ph, { largura: 150, altura: 200 });
  const cad = sem.cortes.find((c) => c.nome === 'Cadarço/Fita');
  assert.deepEqual([cad.valor, cad.unidade, cad.cm, cad.papel], [2.25, 'm', 225, 'medida']);
  assert.ok(sem.erros.some((e) => /furos/i.test(e)), 'falta a medida "furos" da peça');
  assert.ok(sem.cortes.some((c) => c.erro));
  const com = calcularPecaPelaEstrutura(ph, { largura: 150, altura: 200, medidas: { furos: 4, modelo: 4, comando: 120 } });
  assert.deepEqual(com.erros, []);
  assert.equal(com.cortes.find((c) => c.nome === 'Corda 1').valor, 2.6);
  assert.deepEqual(escopoDaPeca({ largura: 150, altura: 200, medidas: { comando: 120, furos: '4', vazio: '' } }, 'm'), { largura: 1.5, altura: 2, l: 1.5, a: 2, qtde: 1, qtd: 1, comando: 1.2, furos: 4 });
  assert.equal(papelDoCorte({ nome: 'Tecido — Largura (cada via)', dim: 'L' }), 'tecido_largura');
  assert.equal(papelDoCorte({ nome: 'Guia Lateral', dim: 'A', barra: 6 }), 'barra');
  assert.equal(papelDoCorte({ nome: 'Corda 1', dim: 'A' }), 'medida');
});

test('resolverEstrutura — o item do PCP vence; senão a variante que o Núcleo resolveu; nunca "adivinha"', () => {
  const estruturas = [
    estrutura('soft-sheer-bando-vision', { id: 1, variantes_nucleo: ['soft_sheer_bando'] }),
    estrutura('soft-sheer-trilho-plus', { id: 2, variantes_nucleo: ['soft_sheer_plus'] }),
    estrutura('intermed-bv-32-sheer', { id: 3, variantes_nucleo: ['int_bv_32_sheer'] }),
    estrutura('premium-sheer-bando-vision', { id: 4, variantes_nucleo: ['prem_sheer_bando_40', 'dup'] }),
    estrutura('premium-sheer-trilho-plus', { id: 5, variantes_nucleo: ['dup'] }),
    estrutura('romana-padrao', { id: 6, variantes_nucleo: ['romana'], ativo: false }),
  ];
  const pelaVariante = resolverEstrutura({ item: {}, variante: 'soft_sheer_bando', estruturas });
  assert.deepEqual([pelaVariante.estrutura.id, pelaVariante.origem, pelaVariante.variante_confere], [1, 'variante', true]);
  // o PCP escolheu a intermediária no item: vale ela, e a conferência sabe que a variante da venda é outra
  const doItem = resolverEstrutura({ item: { produto_id: 3 }, variante: 'soft_sheer_bando', estruturas });
  assert.deepEqual([doItem.estrutura.id, doItem.origem, doItem.variante_confere], [3, 'item', false]);
  assert.equal(resolverEstrutura({ item: { produto_id: 1 }, variante: 'soft_sheer_bando', estruturas }).variante_confere, true);
  assert.equal(resolverEstrutura({ item: { produto_id: 1 }, variante: null, estruturas }).variante_confere, null);
  // estrutura desativada: o item que a tem segue com ela; pela variante ela não é mais escolhida
  assert.equal(resolverEstrutura({ item: { produto_id: 6 }, variante: 'romana', estruturas }).estrutura.id, 6);
  assert.deepEqual(resolverEstrutura({ item: {}, variante: 'romana', estruturas }), { estrutura: null, origem: null, motivo: 'sem_estrutura' });
  const amb = resolverEstrutura({ item: {}, variante: 'dup', estruturas });
  assert.equal(amb.estrutura, null); assert.equal(amb.motivo, 'ambigua'); assert.deepEqual(amb.candidatas.map((c) => c.id), [4, 5]);
  assert.equal(resolverEstrutura({ item: {}, variante: '', estruturas }).motivo, 'sem_variante');
  assert.equal(resolverEstrutura({ item: { produto_id: 99 }, variante: 'soft_sheer_plus', estruturas }).estrutura.id, 2, 'estrutura do item que não existe mais: cai na variante');
  assert.deepEqual(variantesDaEstrutura({ variantes_nucleo: [' a ', '', null, 'b'] }), ['a', 'b']);
  assert.deepEqual(variantesDaEstrutura({}), []);
});

test('conferirCortes — Soft Sheer com bandô do 2026/1348: tudo IGUAL; com a fórmula ANTIGA da altura do tecido (altura + 15) saía a metade', () => {
  const e = estrutura('soft-sheer-bando-vision');
  const peca = { largura: 123.2, altura: 197.5 };
  const nucleo = linhasDoNucleo('soft_sheer_bando', 123.2, 197.5, { sheerDobro: 15 });
  // o cadastro de hoje (2 × altura + 15): a peça inteira confere com o Núcleo
  const ok = conferirCortes(calcularPecaPelaEstrutura(e, peca).cortes, nucleo);
  assert.deepEqual(ok.resumo, { comparadas: 6, iguais: 6, diferentes: 0, so_estrutura: 0, so_nucleo: 0 });
  // a fórmula do cadastro antigo do PCP (até 29/11/2026)
  const antiga = { ...e, cortes: e.cortes.map((x) => (x.nome === 'Tecido (Altura)' ? { ...x, formula: 'A + 15' } : x)) };
  const calc = calcularPecaPelaEstrutura(antiga, peca);
  const c = conferirCortes(calc.cortes, nucleo);
  assert.deepEqual(c.cortes.map((x) => [x.nome, x.conf.situacao, x.conf.nucleo && x.conf.nucleo.comp]), [
    ['Bandô Vision', 'igual', 'Bandô Vision'],
    ['Tubo 32mm Natural', 'igual', 'Tubo 32mm'],
    ['Base Sheer (Duo)', 'igual', 'Base Sheer'],
    ['Rolete da Base Duo', 'igual', 'Tubo rolete'],
    ['Tecido (Largura)', 'igual', 'Tecido largura'],
    ['Tecido (Altura)', 'difere', 'Tecido altura'],
  ]);
  assert.equal(c.cortes[5].conf.delta_cm, 197.5, 'o Núcleo manda 2 × altura + 15 (decisão de 27/11); o PCP legado, altura + 15');
  assert.deepEqual(c.resumo, { comparadas: 6, iguais: 5, diferentes: 1, so_estrutura: 0, so_nucleo: 0 });
  assert.deepEqual(c.so_nucleo, []);
});

test('conferirCortes — Soft Sheer com bandô como está em PRODUÇÃO (07/12): o rolete não é "roubado" pela Base Duo de nome parecido', () => {
  // o padrão de corte do Núcleo em produção chama a base de "Base Duo" (a réplica, "Base Sheer"): "Rolete da Base Duo"
  // (PCP, L − 3,2) tem o nome parecido com ela (L − 2,8) e a levava — sobravam o "Tubo rolete" do Núcleo e a "Base
  // Sheer (Duo)" do PCP, e o papel da bancada dizia 3 regras diferentes onde só a altura do tecido difere
  const cortes = [
    { dim: 'L', nome: 'Bandô Vision', barra: 6, formula: 'L - 0.6' },
    { dim: 'L', nome: 'Tubo 32mm Natural', barra: 6, formula: 'L - 2.8' },
    { dim: 'L', nome: 'Base Sheer (Duo)', barra: 6, formula: 'L - 2.8' },
    { dim: 'L', nome: 'Rolete da Base Duo', barra: 6, formula: 'L - 3.2' },
    { dim: 'L', nome: 'Tecido (Largura)', formula: 'L - 3.0' },
    { dim: 'A', nome: 'Tecido (Altura)', formula: '(A+20)*2' },
  ];
  const L = 134; const H = 270;
  const nucleo = [['Bandô Vision', -0.6], ['Tubo 32mm', -2.8], ['Base Duo', -2.8], ['Tubo rolete', -3.2], ['Tecido largura', -3]]
    .map(([comp, d]) => ({ comp, base: 'L', delta: d, medida: Math.round((L + d) * 10) / 10 }))
    .concat([{ comp: 'Tecido Altura', base: '2H', delta: 15, medida: 2 * H + 15, regra: 'sheer_dobro' }]);
  const c = conferirCortes(calcularPecaPelaEstrutura({ unidade: 'cm', cortes }, { largura: L, altura: H }).cortes, nucleo);
  assert.deepEqual(c.cortes.map((x) => [x.nome, x.conf.situacao, x.conf.nucleo && x.conf.nucleo.comp]), [
    ['Bandô Vision', 'igual', 'Bandô Vision'],
    ['Tubo 32mm Natural', 'igual', 'Tubo 32mm'],
    ['Base Sheer (Duo)', 'igual', 'Base Duo'],
    ['Rolete da Base Duo', 'igual', 'Tubo rolete'],
    ['Tecido (Largura)', 'igual', 'Tecido largura'],
    ['Tecido (Altura)', 'difere', 'Tecido Altura'],
  ]);
  assert.equal(c.cortes[5].conf.delta_cm, -25, 'PCP (A + 20) × 2 = 580 · Núcleo 2 × A + 15 = 555');
  assert.deepEqual(c.so_nucleo, []);
  // a divergência de verdade com nome parecido continua aparecendo quando NÃO há par de medida igual dos dois lados
  const semRolete = conferirCortes(calcularPecaPelaEstrutura({ unidade: 'cm', cortes: cortes.filter((x) => x.nome !== 'Base Sheer (Duo)') }, { largura: L, altura: H }).cortes, nucleo.filter((x) => x.comp !== 'Tubo rolete'));
  const r = semRolete.cortes.find((x) => x.nome === 'Rolete da Base Duo');
  assert.deepEqual([r.conf.situacao, r.conf.nucleo.comp, r.conf.delta_cm], ['difere', 'Base Duo', 0.4]);
});

test('conferirCortes — Motorizada Sheer 47: a Base Duo diverge 0,2 cm e é ELA que aparece (não um par "roubado" pela medida)', () => {
  const calc = calcularPecaPelaEstrutura(estrutura('motor-sheer-trilho-plus-47'), { largura: 200, altura: 180 });
  const c = conferirCortes(calc.cortes, linhasDoNucleo('mot_sheer_plus_47', 200, 180, { sheerDobro: 20 }));
  const por = Object.fromEntries(c.cortes.map((x) => [x.nome, x.conf]));
  assert.equal(por['Tubo 47mm Natural'].situacao, 'igual');
  assert.deepEqual([por['Base Duo'].situacao, por['Base Duo'].nucleo.comp, por['Base Duo'].delta_cm], ['difere', 'Base Duo', 0.2], 'PCP L − 3,3 · Núcleo L − 3,1');
  assert.equal(por['Rolete Base Duo'].situacao, 'igual');
  assert.deepEqual([por['Tecido (Largura)'].situacao, por['Tecido (Largura)'].nucleo.comp], ['igual', 'Tecido largura']);
  assert.equal(por['Tecido (Altura)'].situacao, 'igual', '2 × altura + 20 dos dois lados');
  assert.equal(c.resumo.diferentes, 1);
});

test('conferirCortes — Box: quantidade do perfil lateral (1 × 2) e a Tampa Box que só o PCP tem', () => {
  const calc = calcularPecaPelaEstrutura(estrutura('soft-lisa-box-70'), { largura: 150, altura: 200 });
  const c = conferirCortes(calc.cortes, linhasDoNucleo('soft_lisa_box70', 150, 200));
  const por = Object.fromEntries(c.cortes.map((x) => [x.nome, x.conf]));
  assert.equal(por['Box 70mm (Perfil L 70)'].situacao, 'igual');
  assert.equal(por['Guia Lateral (esq + dir)'].situacao, 'igual', 'as duas dizem ×2');
  assert.equal(por['Guia Lateral (esq + dir)'].nucleo.vezes, 2);
  assert.equal(por['Perfil Lateral'].situacao, 'qtd_difere', 'mesma medida; o PCP corta 1 e o Núcleo 2');
  assert.equal(por['Tampa Box 70'].situacao, 'so_estrutura');
  assert.equal(por['Tecido (Altura)'].situacao, 'igual');
  assert.deepEqual(c.resumo, { comparadas: 9, iguais: 8, diferentes: 1, so_estrutura: 1, so_nucleo: 0 });
});

test('conferirCortes — Romana e painel: onde o Núcleo só tem TEXTO o PCP calcula; linha só do Núcleo aparece', () => {
  const rom = conferirCortes(calcularPecaPelaEstrutura(estrutura('romana-padrao'), { largura: 150, altura: 200 }).cortes, linhasDoNucleo('romana', 150, 200));
  const por = Object.fromEntries(rom.cortes.map((x) => [x.nome, x.conf]));
  assert.equal(por['Trilho Romana'].situacao, 'igual');
  assert.equal(por['Eixo Romana Sextavado 7mm'].situacao, 'igual');
  assert.deepEqual([por['Vareta Romana'].situacao, por['Vareta Romana'].nucleo.comp], ['igual', 'Largura das varetas']);
  assert.deepEqual([por['Tecido (Altura)'].situacao, por['Tecido (Altura)'].nucleo.formula], ['texto', 'H + nGomos + 10']);
  assert.deepEqual(rom.so_nucleo.map((x) => x.comp).sort(), ['Qtd. varetas', 'Tamanho dos gomos']);
  const pn = conferirCortes(calcularPecaPelaEstrutura(estrutura('painel-3-vias'), { largura: 300, altura: 250 }).cortes, linhasDoNucleo('painel_3vias', 300, 250));
  const pp = Object.fromEntries(pn.cortes.map((x) => [x.nome, x.conf]));
  assert.equal(pp['Trilho Painel'].situacao, 'igual');
  assert.equal(pp['Tecido — Altura'].situacao, 'igual');
  assert.equal(pp['Vias Painel (cada uma)'].situacao, 'texto');
  assert.equal(pp['Tecido — Largura (cada via)'].situacao, 'texto', 'casa pelo papel (largura do tecido), não pelo nome');
  assert.equal(pp['Tecido — Largura (cada via)'].nucleo.comp, 'Tecido largura');
});

test('conferirCortes — tolerância, sem plano do Núcleo e utilitários', () => {
  const cortes = [{ nome: 'Tubo', papel: 'barra', dim: 'L', cm: 100, qtd: 1 }];
  const n = (cm) => [{ comp: 'Tubo 32mm', medida: cm, base: 'L', delta: 0 }];
  assert.equal(conferirCortes(cortes, n(100.04)).cortes[0].conf.situacao, 'igual');
  assert.equal(conferirCortes(cortes, n(100.1)).cortes[0].conf.situacao, 'difere');
  assert.equal(conferirCortes(cortes, n(100.1), { tolCm: 0.2 }).cortes[0].conf.situacao, 'igual');
  assert.deepEqual(conferirCortes(cortes, []).resumo, { comparadas: 0, iguais: 0, diferentes: 0, so_estrutura: 1, so_nucleo: 0 });
  assert.deepEqual(conferirCortes([], n(50)).so_nucleo, [{ comp: 'Tubo 32mm', cm: 50 }]);
  // dimensões diferentes nunca casam (largura × altura), mesmo com a mesma medida
  const alt = conferirCortes([{ nome: 'Guia', papel: 'barra', dim: 'A', cm: 100, qtd: 1 }], [{ comp: 'Guia', medida: 100, base: 'L', delta: 0 }]);
  assert.equal(alt.cortes[0].conf.situacao, 'so_estrutura');
  assert.ok(semelhanca('Tubo 32mm Natural', 'Tubo 32mm') === 1);
  assert.ok(semelhanca('Rolete da Base Duo', 'Tubo rolete') < 0.34);
  assert.equal(semelhanca('Base Q. Baixa', 'Base Quadrada Baixa'), 1);
  assert.deepEqual(nomeEVezesDaLinha('Perfil lateral (×2)'), { nome: 'Perfil lateral', vezes: 2 });
  assert.deepEqual(nomeEVezesDaLinha('Tubo 32mm'), { nome: 'Tubo 32mm', vezes: 1 });
});

test('producaoCfg — o que está gravado vale; lixo cai no padrão do código', () => {
  assert.deepEqual(producaoCfg(null), JSON.parse(JSON.stringify(PRODUCAO_CFG_PADRAO)));
  assert.deepEqual(producaoCfg('{não é json'), JSON.parse(JSON.stringify(PRODUCAO_CFG_PADRAO)));
  const c = producaoCfg(JSON.stringify({
    fonte_cortes: 'nucleo', tolerancia_cm: '0,2', instalacao_palavras: ['Suporte', ' GARRA ', 'garra', ''],
    consumo: { tolerancia_pct: { tecido: 5, perfil: -1, componente: 'x' }, sobra_minima: { tecido_m: '1,5', perfil_cm: 9999 }, exigir_motivo: false },
  }));
  assert.equal(c.fonte_cortes, 'nucleo');
  assert.equal(c.tolerancia_cm, 0.2);
  assert.deepEqual(c.instalacao_palavras, ['suporte', 'garra']);
  assert.deepEqual(c.consumo.tolerancia_pct, { tecido: 5, perfil: 3, componente: 0 });
  assert.deepEqual(c.consumo.sobra_minima, { tecido_m: 1.5, perfil_cm: 50 });
  assert.equal(c.consumo.exigir_motivo, false);
  assert.equal(producaoCfg({ fonte_cortes: 'outro' }).fonte_cortes, 'estrutura');
  assert.deepEqual(producaoCfg({ instalacao_palavras: [] }).instalacao_palavras, [], 'lista vazia é decisão: nada é instalação pelo padrão');
});
