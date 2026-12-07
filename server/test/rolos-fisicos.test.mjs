/**
 * O PLANO POR ROLO FÍSICO no lote de produção (07/12/2026) — sem banco, sem rede.
 * O Núcleo v14.106 devolve, em cada rolo do plano do tecido, o rolo do ESTOQUE do PCP (código, iguais, lote, os
 * metros dele) ou "a comprar", os cômodos de cada rolo, o passo das faixas do sheer e de que rolo(s) sai cada cômodo
 * (dividido só entre iguais; à mão quando o PCP escolheu). Aqui: o que o lote guarda disso, o que a emissão reserva,
 * a lista de compra, e o que conta como "o plano mudou".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarProducao, roloFisico } from '../src/producao.js';
import { usoDoEstoqueNoPlano, resumoDoPlano, diferencasDoPlano, linhasPlanejadas, retratoDoPlano } from '../src/plano-emitido.js';

const SETORES = [{ id: 1, nome: 'Corte', ordem: 10 }, { id: 2, nome: 'Montagem', ordem: 20 }];
const ITENS = [
  { id: 10, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', ambiente: 'Galeria - 01', grupo_pedido: 'PARTE 1', qnt: 3, atributos: { janela: 'Vão Alumínio', lado_comando: 'Direito' } },
  { id: 11, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', ambiente: 'Copa', grupo_pedido: 'PARTE 1', qnt: 1 },
];
const PECAS = [
  { id: 100, item_id: 10, numero: 1, cod_barras: 'PP10-1', largura: 135, altura: 425, conclusao: null },
  { id: 101, item_id: 10, numero: 2, cod_barras: 'PP10-2', largura: 135, altura: 425, conclusao: null },
  { id: 102, item_id: 10, numero: 3, cod_barras: 'PP10-3', largura: 135, altura: 425, conclusao: null },
  { id: 103, item_id: 11, numero: 1, cod_barras: 'PP11-1', largura: 135, altura: 375, conclusao: null },
];
const peca = (ref, comodo) => ({ ref, largura: 1.37, altura: 8.65, rotacionado: false, ambiente: 'PARTE 1', comodo });
/** o plano do Núcleo: Galeria dividida entre R-0001 e R-0002 (iguais A); a Copa num rolo a comprar */
const planoTecido = ({ manual = false, codigo2 = 'R-0002', id2 = 2 } = {}) => ({
  pedido: 'PED-1', colecao: 'SHEER X', cor: 'OFF', pecas: 4, rolo_a_rolo: true, rolos_fisicos: true, comodo_no_rolo: true,
  estoque: { recebidos: 3, usados: 2, metros_usados: 17.92, comprar: { rolos: 1, metros: 50 }, ignorados: [] },
  faixas_padrao: { tecido_cm: 10, tela_cm: 6 },
  ambientes: [
    { ambiente: 'Galeria', largura_rolo: 3, pecas: 3, blocos: ['PARTE 1'], rolos: [{ n: 1, codigo: 'R-0001', comprar: false }, { n: 2, codigo: codigo2, comprar: false }], dividido: true, iguais: true, ...(manual ? { manual: true } : {}) },
    { ambiente: 'Copa', largura_rolo: 3, pecas: 1, blocos: ['PARTE 1'], rolos: [{ n: 3, codigo: null, comprar: true }] },
  ],
  ambientes_parecidos: [],
  larguras: [{ largura_rolo: 3, tecido_sku: 't3', comprimento: 25.6, pecas: 4, ambientes: ['Galeria', 'Copa'], metros_bobina: 50, metros_bobina_origem: 'cadastro', metros_uteis: 49.7, bobinas: 3, ponta_m: 86.08, rolos_fisicos: true }],
  rolos: [{
    largura_rolo: 3, comprimento: 25.6, metros_bobina: 50, metros_bobina_origem: 'cadastro', metros_uteis: 49.7, rolos_fisicos: true,
    bobinas: [
      { n: 1, faixas: 1, metros: 8.96, ponta: 3.04, metros_rolo: 12, estoque: { id: 1, codigo: 'R-0001', grupo: 'A', lote: 'L9' }, comodos: ['Galeria'], passo: 0.16 },
      { n: 2, faixas: 1, metros: 8.96, ponta: 5.04, metros_rolo: 14, estoque: { id: id2, codigo: codigo2, grupo: 'A', lote: null }, comodos: ['Galeria'], passo: 0.16 },
      { n: 3, faixas: 1, metros: 7.68, ponta: 42.32, metros_rolo: 50, estoque: null, comprar: true, comodos: ['Copa'], passo: 0.16 },
    ],
    shelves: [
      { comprimento: 8.96, corte: 8.65, casar_faixas: 0.2, passo: 0.16, bobina: 1, pecas: [peca('10:100', 'Galeria'), peca('10:101', 'Galeria')] },
      { comprimento: 8.96, corte: 8.65, casar_faixas: 0.2, passo: 0.16, bobina: 2, pecas: [peca('10:102', 'Galeria')] },
      { comprimento: 7.68, corte: 7.65, passo: 0.16, bobina: 3, pecas: [peca('11:103', 'Copa')] },
    ],
  }],
  fora_do_rolo: [],
});
const lista = (pt) => ({
  habilitado: true, avisos: [],
  data: {
    pecas: ['10:100', '10:101', '10:102', '11:103'].map((ref) => ({ ref, ok: true, colecao: 'SHEER X', cor: 'OFF', largura_rolo: 3, tecido_m: 8.65, materiais: [] })),
    perfis: [], plano_tecido: [pt],
  },
});
const montar = (opts) => montarProducao({ pedido: 'PED-1', itens: ITENS, pecas: PECAS, plano: null, lista: lista(planoTecido(opts)), setores: SETORES, porPartes: false });
const rolosDe = (d) => d.tecido[0].larguras[0].rolos;

test('roloFisico: o rolo do estoque (código, iguais, lote, metros), o rolo a comprar, e nada no plano de antes', () => {
  assert.deepEqual(roloFisico({ n: 1, metros_rolo: 52, estoque: { id: '7', codigo: 'R-0007', grupo: 'A', lote: null }, comodos: ['Sala'], passo: 0.16 }),
    { estoque: { id: 7, codigo: 'R-0007', grupo: 'A', lote: null }, metros_rolo: 52, comodos: ['Sala'], passo_cm: 16 });
  assert.deepEqual(roloFisico({ n: 2, comprar: true, estoque: null, metros_rolo: 50 }), { a_comprar: true, metros_rolo: 50 });
  assert.equal(roloFisico({ n: 1, metros: 10, ponta: 2 }), null, 'Núcleo anterior: sem rolo físico');
  assert.equal(roloFisico(null), null);
});

test('o lote guarda o rolo físico de cada rolo, a manta em múltiplos do padrão e de que rolo sai cada cômodo', () => {
  const d = montar();
  const t = d.tecido[0];
  assert.equal(t.rolos_fisicos, true);
  assert.equal(t.comodo_no_rolo, true);
  assert.deepEqual(t.estoque, { recebidos: 3, usados: 2, metros_usados: 17.92, comprar: { rolos: 1, metros: 50 }, ignorados: [] });
  assert.deepEqual(t.faixas_padrao, { tecido_cm: 10, tela_cm: 6, passo_cm: 16 });
  const rs = rolosDe(d);
  assert.deepEqual(rs.map((r) => [r.n, r.estoque ? r.estoque.codigo : null, !!r.a_comprar, r.metros_rolo, r.usado_m, r.passo_cm]),
    [[1, 'R-0001', false, 12, 8.96, 16], [2, 'R-0002', false, 14, 8.96, 16], [3, null, true, 50, 7.68, 16]]);
  assert.deepEqual(rs[0].estoque, { id: 1, codigo: 'R-0001', grupo: 'A', lote: 'L9' });
  assert.deepEqual(rs[0].comodos, ['Galeria']);
  // a manta: 8,96 m = 56 × 16 cm (corte 8,65 + 20 de bater as faixas, para cima); 7,68 = 48 × 16
  assert.deepEqual(rs.flatMap((r) => r.faixas.map((f) => [f.comprimento_m, f.passo_cm, f.passos])), [[8.96, 16, 56], [8.96, 16, 56], [7.68, 16, 48]]);
  // a largura: quantos do estoque, quantos a comprar
  const l = t.larguras[0];
  assert.deepEqual([l.rolos_fisicos, l.n_rolos, l.n_rolos_estoque, l.metros_estoque, l.n_rolos_comprar, l.metros_comprar], [true, 3, 2, 17.92, 1, 50]);
  // o cômodo: os rolos dele, dividido só entre iguais
  assert.deepEqual(t.comodos.map((c) => [c.comodo, c.rolos.map((x) => x.codigo || (x.a_comprar ? 'COMPRAR' : '?')), !!c.dividido, c.iguais, !!c.manual]),
    [['Galeria', ['R-0001', 'R-0002'], true, true, false], ['Copa', ['COMPRAR'], false, undefined, false]]);
  // a peça sabe o rolo físico e o cômodo do plano (é por ele que a tela da divisão à mão lista as peças)
  const p = (id) => d.pecas.find((x) => x.id === id).tecido;
  assert.deepEqual([p(100).rolo_codigo, p(100).rolo_id, p(100).comodo_plano], ['R-0001', 1, 'Galeria']);
  assert.deepEqual([p(102).rolo_codigo, p(102).rolo_id], ['R-0002', 2]);
  assert.deepEqual([p(103).rolo_codigo, p(103).rolo_a_comprar, p(103).comodo_plano], [undefined, true, 'Copa']);
});

test('divisão À MÃO: o cômodo sai marcado', () => {
  assert.equal(montar({ manual: true }).tecido[0].comodos[0].manual, true);
});

test('lista de compra: do estoque sai o que há; compra-se só o que falta', () => {
  const c = montar().compra.tecido[0];
  assert.deepEqual([c.rolos_fisicos, c.n_rolos_estoque, c.metros_estoque, c.n_rolos_comprar, c.metros_a_comprar], [true, 2, 17.92, 1, 50]);
  assert.deepEqual(c.rolos_estoque.map((r) => [r.codigo, r.grupo, r.metros_rolo, r.usado_m]), [['R-0001', 'A', 12, 8.96], ['R-0002', 'A', 14, 8.96]]);
});

test('o que a EMISSÃO reserva: os metros usados de cada rolo do estoque (rolo a comprar não se reserva)', () => {
  const u = usoDoEstoqueNoPlano(montar());
  assert.deepEqual(u, { rolos: 2, metros: 17.92, comprar: { rolos: 1, metros: 50 }, usos: [{ rolo_id: 1, codigo: 'R-0001', metros: 8.96 }, { rolo_id: 2, codigo: 'R-0002', metros: 8.96 }] });
  assert.deepEqual(usoDoEstoqueNoPlano({ tecido: [{ larguras: [{ rolos: [{ n: 1, usado_m: 10, faixas: [] }] }] }] }), { rolos: 0, metros: 0, comprar: { rolos: 0, metros: 0 }, usos: [] }, 'plano sem rolos físicos: nada a reservar');
  assert.deepEqual(usoDoEstoqueNoPlano(null).usos, []);
});

test('resumo do plano: os rolos do estoque só aparecem quando o plano é por rolo físico', () => {
  assert.deepEqual(resumoDoPlano(montar(), { hash: 'x' }).tecido_estoque, { rolos: 2, metros: 17.92, comprar: { rolos: 1, metros: 50 } });
  assert.equal('tecido_estoque' in resumoDoPlano({ pecas: [], tecido: [{ larguras: [{ n_rolos: 2, metros: 10, rolos: [{ n: 1, usado_m: 5 }] }] }] }, null), false);
});

test('emitido × agora: o MESMO "rolo 2" com outro rolo do estoque é mudança de rolo; plano igual depois de ir ao banco, não', () => {
  const emitido = retratoDoPlano(montar());
  // de volta do banco (jsonb): as chaves dos objetos em outra ordem — os detalhes da peça não podem acusar diferença
  const doBanco = JSON.parse(JSON.stringify(emitido));
  assert.ok(emitido.pecas.some((p) => (p.detalhes || []).length > 0), 'a fixture tem detalhes da peça');
  for (const p of doBanco.pecas) p.detalhes = (p.detalhes || []).map((x) => (x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse()) : x));
  assert.notEqual(JSON.stringify(doBanco.pecas[0].detalhes), JSON.stringify(emitido.pecas[0].detalhes), 'as chaves voltam em outra ordem');
  assert.equal(diferencasDoPlano(doBanco, montar()).iguais, true);
  // e um detalhe que MUDOU de verdade continua acusado
  const mudou = JSON.parse(JSON.stringify(emitido));
  mudou.pecas[0].detalhes[0].texto = 'Outro vão';
  assert.equal(diferencasDoPlano(mudou, montar()).resumo.com_especificacao, 1);
  const outro = diferencasDoPlano(emitido, montar({ codigo2: 'R-0009', id2: 9 }));
  assert.equal(outro.iguais, false);
  assert.ok(outro.itens.some((x) => /1 peça\(s\) mudaram de rolo/.test(x)), outro.itens.join(' | '));
});

test('planejado × consumido detalhado: a linha do rolo diz o código (a chave do lançamento não muda)', () => {
  const ls = linhasPlanejadas(montar(), { nivel: 'detalhado' }).filter((l) => l.etapa === 'tecido');
  assert.deepEqual(ls.map((l) => l.descricao), ['Rolo 1 de 3 — R-0001', 'Rolo 2 de 3 — R-0002', 'Rolo 3 de 3 — a comprar']);
  assert.ok(ls.every((l) => /\|rolo \d$/.test(l.chave)), ls.map((l) => l.chave).join(' '));
});

test('corte por RODADAS: o rolo do cômodo acompanha a renumeração dos rolos (cômodo → rolo certo)', () => {
  // a Copa é a PARTE 1 (corta primeiro) e a Galeria a PARTE 2: o rolo 3 do Núcleo passa a ser o rolo 1
  const itens = [{ ...ITENS[0], grupo_pedido: 'PARTE 2' }, { ...ITENS[1], grupo_pedido: 'PARTE 1' }];
  const d = montarProducao({ pedido: 'PED-1', itens, pecas: PECAS, plano: null, lista: lista(planoTecido()), setores: SETORES, porPartes: true });
  assert.equal(d.sequencia, 'partes');
  const rolos = rolosDe(d);
  const doRolo = (codigoOuNull) => rolos.find((r) => (r.estoque ? r.estoque.codigo : null) === codigoOuNull);
  const comodos = Object.fromEntries(d.tecido[0].comodos.map((c) => [c.comodo, c.rolos.map((x) => x.n)]));
  assert.deepEqual(comodos.Copa, [doRolo(null).n]);
  assert.deepEqual(comodos.Galeria.sort(), [doRolo('R-0001').n, doRolo('R-0002').n].sort());
  assert.equal(doRolo(null).n, 1);
});
