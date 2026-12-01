// 30/11/2026 — DATA DE ENTREGA do pedido no PCP (entrega.js, puro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataDoPedidoComercial, entregaPeloComercial, itensQueAcompanham, validarAlteracao, dataValida, isoLocal, isoUTC } from '../src/entrega.js';

// instantes EXPLÍCITOS (o teste não depende do fuso do processo): 23h30 de Curitiba = 02h30 UTC do dia seguinte
const CURITIBA_20_11_23H30 = new Date('2026-11-21T02:30:00.000Z');

test('data do pedido do Comercial: eco v2.146.0 › coluna › dia UTC da aprovação + dias (a conta de sempre)', () => {
  assert.deepEqual(dataDoPedidoComercial({ entregaPrometida: { data: '2026-12-20', origem: 'combinada' } }), { data: '2026-12-20', origem: 'comercial' });
  assert.deepEqual(dataDoPedidoComercial({ dataEntregaPrometida: '2026-12-21T00:00:00.000Z' }), { data: '2026-12-21', origem: 'comercial' });
  // previsão (pedido ainda não aprovado) não é data prometida
  assert.deepEqual(dataDoPedidoComercial({ entregaPrometida: { data: '2026-12-22', origem: 'previsao' }, prazoEntregaDias: 20 }), { data: null, origem: null });
  // Comercial anterior: o dia UTC da aprovação + dias corridos — a conta da liberação até 30/11 e a MESMA que o
  // Comercial v2.146.0 mostra para o pedido aprovado antes dele (origem 'prazo'); às 23h30 de Curitiba o dia UTC é 21/11
  assert.deepEqual(dataDoPedidoComercial({ aprovadoFinanceiroEm: CURITIBA_20_11_23H30.toISOString(), prazoEntregaDias: 10 }), { data: '2026-12-01', origem: 'calculada' });
  assert.deepEqual(dataDoPedidoComercial({ aprovadoFinanceiroEm: '2026-11-20T15:00:00.000Z', prazoEntregaDias: 10 }), { data: '2026-11-30', origem: 'calculada' });
  // a lista do Comercial v2.146.0 traz o eco também do pedido antigo (origem 'prazo') — vale como a data do Comercial
  assert.deepEqual(dataDoPedidoComercial({ entregaPrometida: { data: '2026-12-01', origem: 'prazo' }, aprovadoFinanceiroEm: CURITIBA_20_11_23H30.toISOString(), prazoEntregaDias: 10 }), { data: '2026-12-01', origem: 'comercial' });
  // prazo fora do limite do Comercial (1–365) não vira data
  assert.deepEqual(dataDoPedidoComercial({ aprovadoFinanceiroEm: '2026-11-20T15:00:00.000Z', prazoEntregaDias: 366 }), { data: null, origem: null });
  assert.deepEqual(dataDoPedidoComercial({}), { data: null, origem: null });
  assert.deepEqual(dataDoPedidoComercial(null), { data: null, origem: null });
});

test('pedido do Comercial muda a data só pelo Comercial; manual/legado fica livre', () => {
  assert.equal(entregaPeloComercial('PED-2026/0041', { comercial_id: 'uuid' }), true);
  assert.equal(entregaPeloComercial('PED-2026/0041', { comercial_id: null }), false);
  assert.equal(entregaPeloComercial('PED-2026/0041', null), false);
  assert.equal(entregaPeloComercial('12345', { comercial_id: 'uuid' }), false);
});

test('validação da alteração pela tela', () => {
  const hoje = '2026-11-30';
  assert.equal(validarAlteracao({ data: '2026-12-10', motivo: 'Falta de tecido' }, hoje), null);
  assert.match(validarAlteracao({ data: '2026-11-29', motivo: 'Falta de tecido' }, hoje), /já passou/);
  assert.match(validarAlteracao({ data: '10/12/2026', motivo: 'Falta de tecido' }, hoje), /AAAA-MM-DD/);
  assert.match(validarAlteracao({ data: '2026-02-30', motivo: 'Falta de tecido' }, hoje), /AAAA-MM-DD/);
  assert.match(validarAlteracao({ data: '2026-12-10', motivo: ' ok ' }, hoje), /justificativa/);
  assert.equal(dataValida('2026-12-31'), true);
  // o "hoje" é o de Curitiba, qualquer que seja o fuso do processo (o servidor roda em UTC)
  assert.equal(isoLocal(new Date('2026-01-06T02:59:00.000Z')), '2026-01-05'); // 23h59 de 05/01 em Curitiba
  assert.equal(isoLocal(new Date('2026-12-02T01:30:00.000Z')), '2026-12-01');
  assert.equal(isoLocal(new Date('2026-12-02T03:00:00.000Z')), '2026-12-02');
  assert.equal(isoLocal(new Date('x')), '');
  assert.equal(isoUTC(CURITIBA_20_11_23H30), '2026-11-21');
});

test('sincronização: só os itens que acompanham a data do pedido mudam junto', () => {
  const itens = [
    { id: 1, data_cliente: '2026-12-10' },
    { id: 2, data_cliente: null },
    { id: 3, data_cliente: '2026-12-15' }, // o PCP marcou outra data neste item
  ];
  assert.deepEqual(itensQueAcompanham(itens, '2026-12-10'), [1, 2]);
  assert.deepEqual(itensQueAcompanham(itens, null), [1, 2, 3]);
  assert.deepEqual(itensQueAcompanham(null, '2026-12-10'), []);
});
