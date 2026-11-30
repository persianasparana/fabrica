// 30/11/2026 — DATA DE ENTREGA do pedido no PCP (entrega.js, puro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataDoPedidoComercial, entregaPeloComercial, itensQueAcompanham, validarAlteracao, dataValida, isoLocal } from '../src/entrega.js';

test('data do pedido do Comercial: eco v2.145.0 › coluna › aprovação (LOCAL) + dias', () => {
  assert.deepEqual(dataDoPedidoComercial({ entregaPrometida: { data: '2026-12-20', origem: 'combinada' } }), { data: '2026-12-20', origem: 'comercial' });
  assert.deepEqual(dataDoPedidoComercial({ dataEntregaPrometida: '2026-12-21T00:00:00.000Z' }), { data: '2026-12-21', origem: 'comercial' });
  // previsão (pedido ainda não aprovado) não é data prometida
  assert.deepEqual(dataDoPedidoComercial({ entregaPrometida: { data: '2026-12-22', origem: 'previsao' }, prazoEntregaDias: 20 }), { data: null, origem: null });
  // Comercial anterior: aprovação às 23h30 locais + 10 dias = dia local + 10 (o UTC pulava um dia)
  const aprovado = new Date(2026, 10, 20, 23, 30);
  assert.deepEqual(dataDoPedidoComercial({ aprovadoFinanceiroEm: aprovado.toISOString(), prazoEntregaDias: 10 }), { data: '2026-11-30', origem: 'calculada' });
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
  assert.equal(isoLocal(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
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
