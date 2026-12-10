// RECARREGAR o pedido do Comercial (10/12/2026): só informação muda; estrutura diferente é recusada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planoDoRecarregar, textoDoRecarregar } from '../src/recarregar-pedido.js';

const atributosDe = (c) => ({ ...(c.atributos || {}), ...(c.janela ? { janela: c.janela } : {}) });
const C = (id, amb, extra = {}) => ({ id, tipo: 'Cortina Rolô', quantidade: 1, larguraCm: 101, alturaCm: 230, produtoSku: 'soft', colecao: 'FILTRA SOL FATOR 1%', corTecido: 'BEGE', ambienteId: amb, atributos: { lado_do_comando: 'Esquerdo' }, ...extra });
const P = (id, cid, amb, extra = {}) => ({ id, comercial_item_id: cid, produto: 'Cortina Rolô', produto_sku: 'soft', qnt: 1, colecao: 'FILTRA SOL FATOR 1%', cor_tecido: 'BEGE', ambiente: amb, grupo_pedido: amb, ambiente_origem: 'bloco', atributos: { lado_do_comando: 'Esquerdo' }, observacoes: '', ...extra });
const ambientes = [{ id: 'a1', nome: 'Logística' }, { id: 'a2', nome: 'Depósito' }];

test('separar um ambiente: o item muda de cômodo e ganha a informação que faltava; o resto fica', () => {
  const detalhe = { itens: [C('c1', 'a1'), C('c2', 'a2', { janela: 'Rente ao teto', atributos: { lado_do_comando: 'Direito' } })], ambientes, observacoes: 'Obs nova' };
  const itens = [P(1, 'c1', 'Logística'), P(2, 'c2', 'Logística')];
  const pecas = [{ item_id: 1, largura: 101, altura: 230 }, { item_id: 2, largura: 101, altura: 230 }];
  const r = planoDoRecarregar({ itens, pecas, detalhe, info: { observacoes: 'Obs' }, atributosDe });
  assert.equal(r.estruturais.length, 0);
  assert.deepEqual(r.mudancas.map((m) => m.id), [1, 2]); // 1 só ganha a spec da venda; 2 muda de ambiente
  const m2 = r.mudancas.find((m) => m.id === 2);
  assert.equal(m2.set.ambiente, 'Depósito'); assert.equal(m2.set.grupo_pedido, 'Depósito');
  assert.equal(m2.set.atributos.lado_do_comando, 'Direito'); assert.equal(m2.set.atributos.janela, 'Rente ao teto');
  assert.ok(m2.campos.some((c) => /ambiente: «Logística» → «Depósito»/.test(c)));
  assert.deepEqual(r.grupos, { antes: ['Logística'], depois: ['Depósito', 'Logística'] });
  assert.deepEqual(r.info_set, { observacoes: 'Obs nova' });
  assert.match(textoDoRecarregar('PED-1', r), /ITENS QUE MUDAM \(2\)/);
  // vazio no Comercial não apaga a cor do perfil do PCP
  const r2 = planoDoRecarregar({ itens: [P(1, 'c1', 'Logística', { cor_perfil: 'Branco' })], pecas, detalhe, info: {}, atributosDe });
  assert.equal(r2.mudancas[0].set.cor_perfil, 'Branco');
});

test('estrutura diferente (medida, cor, quantidade, produto) é listada e a spec da venda não é recalculada', () => {
  const detalhe = { itens: [C('c1', 'a1', { larguraCm: 105 }), C('c2', 'a1', { corTecido: 'CINZA', quantidade: 2 })], ambientes };
  const itens = [P(1, 'c1', 'Logística'), P(2, 'c2', 'Logística')];
  const pecas = [{ item_id: 1, largura: 101, altura: 230 }, { item_id: 2, largura: 101, altura: 230 }];
  const r = planoDoRecarregar({ itens, pecas, detalhe, info: {}, atributosDe });
  assert.deepEqual(r.estruturais.map((e) => `${e.id}:${e.campo}`), ['1:medida da peça (cm)', '2:quantidade', '2:cor do tecido']);
  assert.ok(r.mudancas.every((m) => !('spec_nucleo' in m.set)));
  // item do PCP sem par no Comercial e peça nova no Comercial: listados, nada criado
  const r3 = planoDoRecarregar({ itens: [P(9, 'xx', 'Logística')], pecas: [], detalhe: { itens: [C('c1', 'a1')], ambientes }, info: {}, atributosDe });
  assert.equal(r3.fora.length, 1); assert.equal(r3.novos.length, 1); assert.equal(r3.mudancas.length, 0);
});
