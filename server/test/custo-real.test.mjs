// CUSTO REAL DA MATÉRIA-PRIMA (08/12/2026) — a conta pura: usado + perdas × custo unitário, linha a linha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { custoDoPedido, precosDoNucleo, validarAjustes, perdaDoTecido, mapaDosAjustes, chaveTecido } from '../src/custo-real.js';

const cfg = { consumo: { sobra_minima: { tecido_m: 1, perfil_cm: 50 } } };
const plano = {
  folgas: { ponta_rolo_cm: 30 },
  tecido: [{ colecao: 'SHEAR ELEGANCE', cor: 'OFF WHITE', larguras: [{ largura_rolo: 2.9, rolos: [
    { n: 1, usado_m: 49.2, ponta_m: 0.5 },                       // ponta pequena: perda
    { n: 2, usado_m: 30, ponta_m: 20, estoque: { codigo: 'R-0001' } }, // ponta grande, rolo do estoque: volta, sem começo
    { n: 3, usado_m: 49.9, ponta_m: 0.1 },                       // ponta pequena
  ] }] }],
  perfis: [{ perfil: 'Bandô Vision', barra_m: 6, metros: 63.9, n_barras: 12, sobra_guardar_m: 4.3 }],
};
const etapas = [
  { etapa: 'tecido', nome: 'Tecido', linhas: [
    { etapa: 'tecido', chave: 'tecido|shear elegance|off white|2.9|pedido', descricao: 'SHEAR ELEGANCE · OFF WHITE', unidade: 'm', planejado: 129.1, consumido: 131.1,
      detalhe: { colecao: 'Shear Elegance', cor: 'Off White', largura_rolo: 2.9 } },
  ] },
  { etapa: 'perfis', nome: 'Perfis', linhas: [
    { etapa: 'perfis', chave: 'perfil|bando vision', descricao: 'Bandô Vision — barra de 6,00 m', unidade: 'barra', planejado: 12, consumido: 13,
      detalhe: { perfil: 'Bandô Vision', barra_m: 6, metros: 63.9 } },
  ] },
  { etapa: 'producao', nome: 'Componentes', linhas: [
    { etapa: 'producao', chave: 'producao|pedido|suporte x10|un', descricao: 'Suporte X10', unidade: 'un', planejado: 24, consumido: null, detalhe: {} },
    { etapa: 'producao', chave: 'producao|pedido|ponteira|un', descricao: 'Ponteira', unidade: 'un', planejado: 10, consumido: 10, detalhe: { sku: '77' } },
  ] },
];
const relatorio = {
  aproveitamento: [{ colecao: 'SHEAR ELEGANCE', cor: 'OFF WHITE', larguras: [{ largura_rolo: 2.9, comprimento: 100, custo: 7425 }] }],
  materiais_producao: [{ tipo: 'componente', sku: '99', descricao: 'Oculto do avulso', un: 'PÇ', custo_unit: 3 }],
};
const catalogo = [
  { sku: '16', nome: 'Perfil Bandô Vision', un: 'M', custo_unit: 20 },
  { sku: '77', nome: 'Ponteira', un: 'un', custo_unit: 1.5 },
  { sku: '50', nome: 'Suporte X10 branco', un: 'PÇ', custo_unit: 4 },
];

test('tecido: (usado + pontas pequenas + começo dos rolos novos) × R$/m da cor e da largura', () => {
  const P = precosDoNucleo(relatorio, catalogo);
  assert.equal(P.tecido.get(chaveTecido('shear elegance', 'off white', 2.9)), 74.25);
  const out = custoDoPedido({ etapas, plano, precos: P, cfg, mapa: {} });
  const t = out.etapas[0].linhas[0];
  // pontas < 1 m: 0,5 + 0,1; começo 0,30 × 2 rolos novos (o do estoque não conta) = 0,6 → perda 1,2 m
  assert.equal(t.perda, 1.2);
  assert.equal(t.qtd_real, 132.3);
  assert.equal(t.qtd_planejada, 130.3);
  assert.equal(t.custo_unit, 74.25);
  assert.equal(t.custo_real, Math.round(132.3 * 74.25 * 100) / 100);
  assert.equal(t.custo_perda, Math.round(1.2 * 74.25 * 100) / 100);
  assert.match(t.perda_explica, /2 ponta\(s\).*0,50 \+ 0,10 m/);
  assert.equal(t.usado_origem, 'apontado');
});

test('perfis: barras × barra − sobra que volta (≥ mínima) × R$/m; o resto é perda', () => {
  const P = precosDoNucleo(relatorio, catalogo);
  const sem = custoDoPedido({ etapas, plano, precos: P, cfg, mapa: {} });
  const l0 = sem.etapas[1].linhas[0];
  assert.equal(l0.custo_real, null, 'sem código do Núcleo, sem custo');
  assert.equal(sem.totais.sem_custo, 2);
  const out = custoDoPedido({ etapas, plano, precos: P, cfg, mapa: { 'perfil|bando vision': '16' } });
  const l = out.etapas[1].linhas[0];
  assert.equal(l.sku, '16'); assert.equal(l.sku_origem, 'mapa');
  // 13 barras × 6 = 78 − 4,3 que voltou = 73,7 m; cortes 63,9 → perda 9,8 m
  assert.equal(l.qtd_real, 73.7); assert.equal(l.perda, 9.8); assert.equal(l.sobra_volta, 4.3);
  assert.equal(l.qtd_planejada, 67.7); assert.equal(l.perda_planejada, 3.8);
  assert.equal(l.custo_real, 1474); assert.equal(l.custo_planejado, 1354); assert.equal(l.diferenca, 120);
  // a sobra informada no registro vence a do plano
  const aj = validarAjustes([{ etapa: 'perfis', chave: 'perfil|bando vision', sobra_volta: '2,5' }]);
  const l2 = custoDoPedido({ etapas, plano, precos: P, cfg, ajustes: aj, mapa: { 'perfil|bando vision': '16' } }).etapas[1].linhas[0];
  assert.equal(l2.qtd_real, 75.5); assert.equal(l2.perda_origem, 'informado');
});

test('componentes: código da Estrutura › escolhido; sem apontamento vale o planejado; custo informado vence', () => {
  const P = precosDoNucleo(relatorio, catalogo);
  const aj = validarAjustes([
    { etapa: 'producao', chave: 'producao|pedido|suporte x10|un', sku: '50' },
    { etapa: 'producao', chave: 'producao|pedido|ponteira|un', custo_unit: '2,10' },
  ]);
  const out = custoDoPedido({ etapas, plano, precos: P, cfg, ajustes: aj, mapa: {} });
  const [sup, pon] = out.etapas[2].linhas;
  assert.equal(sup.usado_origem, 'plano'); assert.equal(sup.qtd_real, 24); assert.equal(sup.custo_real, 96);
  assert.match(sup.aviso, /unidade diferente/);
  assert.equal(pon.sku_origem, 'estrutura'); assert.equal(pon.custo_unit_origem, 'informado'); assert.equal(pon.custo_real, 21);
  assert.equal(out.totais.sem_custo, 1); // o perfil sem código
  assert.deepEqual(mapaDosAjustes(etapas, aj), { 'componente|suporte x10': '50' });
  // o material só do relatório (oculto na venda avulsa) também tem preço
  assert.equal(P.materiais.get('99').custo_unit, 3);
});

test('ajustes inválidos são recusados; vazio não conta', () => {
  assert.throws(() => validarAjustes([{ etapa: 'tecido', chave: 'x', perda: '-1' }]), /Valor inválido/);
  assert.throws(() => validarAjustes([{ etapa: 'tecido', chave: 'x', custo_unit: '1.250' }]), /Valor inválido/);
  assert.equal(validarAjustes([{ etapa: 'tecido', chave: 'x', perda: '' }]).size, 0);
  assert.throws(() => validarAjustes('x'), /lista/);
});

test('tecido fora do plano não inventa perda; linha sem rolos diz por quê', () => {
  const l = { etapa: 'tecido', chave: 'tecido-fora|a|b|2', detalhe: { colecao: 'A', cor: 'B', largura_rolo: 2 } };
  const p = perdaDoTecido(plano, l, { sobraMinimaM: 1, pontaRoloM: 0.3 });
  assert.equal(p.perda, 0); assert.match(p.explica, /fora do plano/);
});
