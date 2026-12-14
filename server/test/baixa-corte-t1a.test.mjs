// 14/12/2026 — A BAIXA DO CORTE E O ESTOQUE DEPOIS DO JÁ CORTADO (trilha T1a, publicada na 2026.12.14a; achados R3-01/03/05/07/11).
// Retratos sintéticos e pequenos (as funções puras); os imports são dinâmicos para que, no código de antes, só estes casos
// falhem (a função nova não existe) e o resto da suíte rode.
import test from 'node:test';
import assert from 'node:assert/strict';

const T = '2026-12-12T19:05:00Z';
const SET = [{ id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true }, { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const faixa = (n, ids, m = 2, extra = {}) => ({ n, rodada: 1, comprimento_m: m, pecas: ids.map((id) => ({ id })), ...extra });
const rolo = (n, faixas, extra = {}) => ({ n, rodada: 1, faixas, usado_m: faixas.reduce((s, f) => s + f.comprimento_m, 0), ...extra });
const pcTec = (id, travado = false) => ({ id, item_id: id, tecido: { rolo_m: 3, rodada: 1, ...(travado ? { travado: true } : {}) }, cortes: [] });
const pcPerfil = (id) => ({ id, item_id: id, tecido: null, cortes: [{ nome: 'Tubo 32mm', cm: 100 }] });
const fila = (ids, etapas = {}) => ids.map((id) => ({ id, item_id: id, conclusao: null, roteiro: [5, 1], etapas: etapas[id] || [] }));
const reg = (b) => b.registrar.map((r) => `${r.peca}@${r.setor}`).sort();
const MANUAL = (setor) => ({ setor_id: setor, inicio: T, fim: T, inicio_manual: true, fim_manual: true });
const VAZIO = () => ({ tecido: { rodadas: [], pecas: [], rolos: [] }, perfis: { rodadas: [], pecas: [], barras: {} } });

test('R3-03 — rolo a COMPRAR: a chave leva o tecido; a chave antiga só vale quando não é ambígua', async () => {
  const { chaveDoRolo, travadoDoPlano } = await import('../src/producao.js');
  const { baixaDoCorte } = await import('../src/corte-feito.js');
  const A = { colecao: 'SHEER X', cor: 'OFF', larguras: [{ largura_rolo: 2.2, rolo_a_rolo: true, rolos: [rolo(1, [faixa(1, [100])], { a_comprar: true })] }] };
  const B = { colecao: 'SHEER X', cor: 'CINZA', larguras: [{ largura_rolo: 2.2, rolo_a_rolo: true, rolos: [rolo(1, [faixa(1, [102])], { a_comprar: true })] }] };
  const retrato = { tecido: [A, B], perfis: [], pecas: [pcTec(100), pcTec(102)] };
  const kA = chaveDoRolo(A.larguras[0], A.larguras[0].rolos[0], A);
  const kB = chaveDoRolo(B.larguras[0], B.larguras[0].rolos[0], B);
  assert.notEqual(kA, kB, 'o "rolo 1 de 2,20 m" de cada tecido é um rolo diferente');
  let b = baixaDoCorte({ retrato, marcas: { tecido: { rolos: [kA] } }, pecas: fila([100, 102]), setores: SET });
  assert.deepEqual(reg(b), ['100@1'], 'marcar o rolo do OFF não dá baixa na peça do CINZA');
  assert.equal(b.rolos.length, 2);
  // a chave ANTIGA ("2.2|1", gravada até a 12b) serve aos dois tecidos: não vale para nenhum (e é dita)
  b = baixaDoCorte({ retrato, marcas: { tecido: { rolos: ['2.2|1'] } }, pecas: fila([100, 102]), setores: SET });
  assert.deepEqual(reg(b), []);
  assert.deepEqual(b.rolos_ambiguos, ['2.2|1']);
  assert.equal(travadoDoPlano(retrato, null, { tecido: { rolos: ['2.2|1'] } }), null, 'a reemissão também não trava nada pela chave ambígua');
  assert.deepEqual([...travadoDoPlano(retrato, null, { tecido: { rolos: [kA] } }).tecidoPecas], [100]);
  // com um tecido só, a antiga continua valendo (baixa gravada antes desta versão)
  const so = { ...retrato, tecido: [A], pecas: [pcTec(100)] };
  b = baixaDoCorte({ retrato: so, marcas: { tecido: { rolos: ['2.2|1'] } }, pecas: fila([100]), setores: SET });
  assert.deepEqual(reg(b), ['100@1']);
  assert.deepEqual([...travadoDoPlano(so, null, { tecido: { rolos: ['2.2|1'] } }).tecidoPecas], [100]);
});

test('R3-11 — barra travada por UMA peça: as outras peças da barra não contam como cortadas (a barra fica "em uso")', async () => {
  const { travadoDoPlano } = await import('../src/producao.js');
  const { baixaDoCorte } = await import('../src/corte-feito.js');
  const retrato = { tecido: [], perfis: [{ perfil: 'Tubo 32mm', barra_m: 6, barras: [{ n: 1, rodada: 1, cortes: [{ id: 100, cm: 100 }, { id: 102, cm: 100 }] }] }], pecas: [pcPerfil(100), pcPerfil(102)] };
  // a 102 cortada (baixa à mão): a barra trava inteira, mas só o corte da 102 é "cortado"
  const t = travadoDoPlano(retrato, null, { perfis: { pecas: [102] } });
  const b1 = [...t.barras.values()][0].barras[0];
  assert.deepEqual(b1.cortes.map((c) => [c.id, c.cortado === true]), [[100, false], [102, true]]);
  // v2 (com a barra travada): Gravar sem nada marcado não dá baixa na 100 e não desfaz a 102
  const v2 = { ...retrato, perfis: [{ ...retrato.perfis[0], barras: [b1] }] };
  const f = fila([100, 102], { 102: [MANUAL(5)] });
  let b = baixaDoCorte({ retrato: v2, marcas: {}, pecas: f, setores: SET });
  assert.deepEqual(reg(b), []);
  assert.deepEqual(b.desfazer, []);
  // barra travada de um plano anterior a esta regra (sem marca nenhuma): conta só para quem já tem a baixa dos perfis
  const legado = { ...retrato, perfis: [{ ...retrato.perfis[0], barras: [{ ...retrato.perfis[0].barras[0], travada: true }] }] };
  b = baixaDoCorte({ retrato: legado, marcas: {}, pecas: f, setores: SET });
  assert.deepEqual(reg(b), []);
  assert.deepEqual(b.desfazer, []);
  // a BARRA marcada inteira (pelo nº): todos os cortes dela foram cortados; e as marcas passam à versão seguinte
  const t2 = travadoDoPlano(retrato, null, { perfis: { barras: { 'Tubo 32mm': [1] } } });
  assert.ok([...t2.barras.values()][0].barras[0].cortes.every((c) => c.cortado === true));
  const t3 = travadoDoPlano(v2, null);
  assert.deepEqual([...t3.barras.values()][0].barras[0].cortes.map((c) => c.cortado === true), [false, true]);
});

test('R3-07 — depois da reemissão, desmarcar o que está travado LIBERA ("marcou errado"); a peça bipada no setor não', async () => {
  const { travadoDoPlano } = await import('../src/producao.js');
  const { baixaDoCorte, aplicarMudancas, travadosDoPlano, marcasDaBaixa } = await import('../src/corte-feito.js');
  const R = { colecao: 'SHEER X', cor: 'OFF', larguras: [{ largura_rolo: 3, rolo_a_rolo: true, rolos: [rolo(1, [faixa(1, [100, 101], 2, { travada: true })], { estoque: { id: 20, codigo: 'R-0020' } })] }] };
  const v3 = { tecido: [R], perfis: [], pecas: [pcTec(100, true), pcTec(101, true)] };
  const f = fila([100, 101], { 100: [MANUAL(1)], 101: [MANUAL(1)] });
  assert.deepEqual(baixaDoCorte({ retrato: v3, marcas: {}, pecas: f, setores: SET }).desfazer, [], 'sem liberar, o travado conta como cortado');
  const marcas = aplicarMudancas(marcasDaBaixa(null, 3), { versao: 3, marcar: VAZIO(), desmarcar: { ...VAZIO(), tecido: { rodadas: [], pecas: [], rolos: ['R-0020'] } } }, travadosDoPlano(v3));
  assert.deepEqual(marcas.tecido.liberar.rolos, ['R-0020']);
  const b = baixaDoCorte({ retrato: v3, marcas, pecas: f, setores: SET });
  assert.deepEqual(b.desfazer.map((x) => x.peca).sort(), [100, 101], 'a baixa errada se desfaz');
  assert.equal(b.rolos[0].liberado, true);
  assert.equal(travadoDoPlano(v3, null, { tecido: { liberar: marcas.tecido.liberar } }), null, 'e a reemissão replaneja o rolo');
  // a faixa com peça BIPADA (cortada de verdade, na bancada) não é liberada
  assert.ok(travadoDoPlano(v3, null, { tecido: { liberar: marcas.tecido.liberar, bipadas: [100] } }).tecidoPecas.has(100));
  // marcar de novo tira da lista de liberadas
  const de = aplicarMudancas({ ...marcasDaBaixa(null, 3), tecido: marcas.tecido }, { versao: 3, marcar: { ...VAZIO(), tecido: { rodadas: [], pecas: [], rolos: ['R-0020'] } }, desmarcar: VAZIO() }, travadosDoPlano(v3));
  assert.deepEqual([de.tecido.rolos, de.tecido.liberar.rolos], [['R-0020'], []]);
});

test('R3-04/R3-05 — a gravação leva a VERSÃO e só as MUDANÇAS: a aba carregada antes não desfaz o que outra gravou', async () => {
  const { aplicarMudancas, lerMudancasDaBaixa, marcasDaBaixa } = await import('../src/corte-feito.js');
  const g = { versao: 3, tecido: { rodadas: [], pecas: [], rolos: ['R-0008'] }, perfis: { rodadas: [], pecas: [], barras: { 'Bandô Vision': [1, 2] } } };
  // a aba A (carregada antes de B gravar o R-0008) marca a barra 6 do Bandô
  const m = aplicarMudancas(marcasDaBaixa(g, 3), lerMudancasDaBaixa({ versao: 3, marcar: { perfis: { barras: { 'Bandô Vision': [6] } } } }));
  assert.deepEqual(m.tecido.rolos, ['R-0008'], 'o rolo que a outra aba gravou fica');
  assert.deepEqual(m.perfis.barras, { 'Bandô Vision': [1, 2, 6] });
  const d = aplicarMudancas(marcasDaBaixa(g, 3), lerMudancasDaBaixa({ versao: 3, desmarcar: { perfis: { barras: { 'Bandô Vision': [2] } } } }));
  assert.deepEqual([d.perfis.barras, d.tecido.rolos], [{ 'Bandô Vision': [1] }, ['R-0008']]);
  assert.ok(lerMudancasDaBaixa({ tecido: { rolos: ['R-0008'] } }).antigo, 'o corpo antigo (o estado inteiro, sem versão) não é aceito');
  assert.ok(lerMudancasDaBaixa({ versao: 'x', marcar: {} }).erro);
  assert.ok(lerMudancasDaBaixa({ versao: 3, marcar: { tecido: { rolos: [6] } } }).erro);
});

test('R3-01 — sobra registrada no rolo cortado: a reemissão reserva só o que falta e a trava não conta o rolo como "sem reserva"', async () => {
  const { usoDoEstoqueNoPlano, anotarDescontado, usoPendenteDoEstoque, corteDoTecidoComecou } = await import('../src/plano-emitido.js');
  const R6 = (trav) => ({
    colecao: 'SHEER', cor: 'OFF', larguras: [{ largura_rolo: 3, rolo_a_rolo: true, rolos: [
      rolo(1, [faixa(1, [100], 8, trav), faixa(2, [101], 7, trav), faixa(3, [102], 5, trav)], { estoque: { id: 6, codigo: 'R-0006' } }),
      rolo(2, [faixa(4, [103], 10)], { estoque: { id: 7, codigo: 'R-0007' } }),
    ] }],
  });
  const v12 = { tecido: [R6({})], pecas: [] };
  const agora = { tecido: [R6({ travada: true })], pecas: [] };
  assert.deepEqual(usoDoEstoqueNoPlano(agora).usos.map((u) => [u.codigo, u.metros]), [['R-0006', 20], ['R-0007', 10]], 'sem sobra/baixa registrada: o cortado segue no rolo e na reserva (como antes)');
  anotarDescontado(agora, new Map([[6, 20]]));
  assert.deepEqual(usoDoEstoqueNoPlano(agora).usos.map((u) => [u.codigo, u.metros]), [['R-0007', 10]], 'a sobra já tirou o cortado do rolo: não se reserva de novo');
  // registro maior que o cortado (não acontece, mas não pode soltar o que falta cortar)
  const parcial = { tecido: [R6({})], pecas: [] };
  parcial.tecido[0].larguras[0].rolos[0].faixas[0].travada = true;
  anotarDescontado(parcial, new Map([[6, 50]]));
  assert.deepEqual(usoDoEstoqueNoPlano(parcial).usos.map((u) => [u.codigo, u.metros]), [['R-0006', 12], ['R-0007', 10]]);
  // a TRAVA da reemissão: o R-0006 perdeu a reserva (a sobra), mas o que o plano emitido usa dele já foi cortado e saiu do rolo
  const usos = usoPendenteDoEstoque(v12, { cortadas: new Set([100, 101, 102]), descontado: new Map([[6, 20]]) }).filter((u) => u.metros > 0.009);
  assert.equal(corteDoTecidoComecou({ pecaIds: [103], etapas: [], setores: SET, usos, reservas: [{ rolo_id: 7, metros: 10 }] }).comecou, false);
  // sobra registrada SEM o já cortado marcado: a trava continua (o lado seguro)
  const usos2 = usoPendenteDoEstoque(v12, { cortadas: new Set(), descontado: new Map([[6, 20]]) }).filter((u) => u.metros > 0.009);
  const sc = corteDoTecidoComecou({ pecaIds: [103], etapas: [], setores: SET, usos: usos2, reservas: [{ rolo_id: 7, metros: 10 }] });
  assert.deepEqual([sc.comecou, sc.rolos_sem_reserva], [true, ['R-0006']]);
});
