// 14/12/2026 — AJUSTE da trilha T1 (revisão T1-R02 e T1-R03). Retratos sintéticos e pequenos; imports dinâmicos (no código de
// antes só estes casos falham e o resto da suíte roda).
import test from 'node:test';
import assert from 'node:assert/strict';

const T = '2026-12-12T19:05:00Z';
const SET = [{ id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true }, { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const faixa = (n, ids, m = 2, extra = {}) => ({ n, rodada: 1, comprimento_m: m, pecas: ids.map((id) => ({ id })), ...extra });
const rolo = (n, faixas, extra = {}) => ({ n, rodada: 1, faixas, usado_m: faixas.reduce((s, f) => s + f.comprimento_m, 0), ...extra });
const peca = (id, cortes = true) => ({ id, item_id: id, tecido: { rolo_m: 3, rodada: 1, travado: true }, cortes: cortes ? [{ nome: 'Tubo 32mm', cm: 100 }] : [] });
const fila = (ids, etapas = {}) => ids.map((id) => ({ id, item_id: id, conclusao: null, roteiro: [5, 1], etapas: etapas[id] || [] }));
const MANUAL = (setor) => ({ setor_id: setor, inicio: T, fim: T, inicio_manual: true, fim_manual: true });
const NA_MONTAGEM = { setor_id: 2, inicio: T, fim: null, inicio_manual: false, fim_manual: false };
// a versão 3 (reemitida depois do corte): o rolo R-0020 e a barra nº 1 do Tubo 32mm JÁ CORTADOS
const v3 = () => ({
  tecido: [{ colecao: 'SHEER X', cor: 'OFF', larguras: [{ largura_rolo: 3, rolo_a_rolo: true, rolos: [rolo(1, [faixa(1, [100, 101], 2, { travada: true }), faixa(2, [102], 2, { travada: true })], { estoque: { id: 20, codigo: 'R-0020' } })] }] }],
  perfis: [{ perfil: 'Tubo 32mm', barra_m: 6, barras: [{ n: 1, rodada: 1, travada: true, cortes: [{ id: 100, cm: 100, cortado: true }, { id: 101, cm: 100, cortado: true }] }] }],
  pecas: [peca(100), peca(101), peca(102, false)],
});

test('T1-R02 — liberar faixa/barra com peça que JÁ SEGUIU ADIANTE: fica travada no plano e a baixa das peças dela fica', async () => {
  const { travadoDoPlano } = await import('../src/producao.js');
  const { baixaDoCorte, pecasProtegidas } = await import('../src/corte-feito.js');
  assert.equal(typeof pecasProtegidas, 'function');
  const f = fila([100, 101, 102], { 100: [MANUAL(5), MANUAL(1), NA_MONTAGEM], 101: [MANUAL(5), MANUAL(1)], 102: [MANUAL(1)] });
  const prot = pecasProtegidas(f, SET);
  assert.deepEqual([prot.tecido, prot.perfis], [[100], [100]], 'a 100 começou a Montagem: prova de que foi cortada');
  // a bipada no setor de corte também é prova (a regra de antes)
  const bip = fila([101], { 101: [{ ...MANUAL(1), inicio_manual: false, fim_manual: false }] });
  assert.deepEqual(pecasProtegidas(bip, SET), { tecido: [101], perfis: [] });
  const lib = { tecido: { rolos: ['R-0020'] }, perfis: { barras: { 'Tubo 32mm': [1] } } };
  const t = travadoDoPlano(v3(), null, { tecido: { liberar: lib.tecido, bipadas: prot.tecido }, perfis: { liberar: lib.perfis, bipadas: prot.perfis } });
  assert.equal(t && t.barras.size, 1, 'a barra com a peça que seguiu adiante fica travada (o corte dela não é planejado de novo)');
  assert.deepEqual([...t.tecidoPecas].sort((a, b) => a - b), [100, 101], 'a faixa dela fica travada; a faixa só da 102 volta ao plano');
  const marcas = { tecido: { rodadas: [], pecas: [], rolos: [], liberar: lib.tecido }, perfis: { rodadas: [], pecas: [], barras: {}, liberar: lib.perfis } };
  const b = baixaDoCorte({ retrato: v3(), marcas, pecas: f, setores: SET });
  assert.deepEqual(b.desfazer.map((x) => `${x.peca}@${x.setor}`).sort(), ['102@1'], 'só a 102 (faixa liberada de fato) perde a baixa — a 101 fica, como o plano');
  assert.ok(b.recusas.some((r) => r.peca === 101 && r.coisa === 'tecido') && b.recusas.some((r) => r.peca === 101 && r.coisa === 'perfis'), 'e a tela recebe por que o liberar da 101 não valeu');
});

test('T1-R03 — desmarcar o que está TRAVADO libera mesmo depois de ter sido marcado de novo; a rodada travada não passa calada', async () => {
  const { aplicarMudancas, travadosDoPlano, marcasDaBaixa, lerMudancasDaBaixa, rodadasTravadasDesmarcadas } = await import('../src/corte-feito.js');
  const tv = travadosDoPlano(v3());
  // o operador marcou de novo (o rolo, a peça e a barra travados) e depois desmarcou: a última ação vale — liberar
  const g = { versao: 3, tecido: { rodadas: [], pecas: [100], rolos: ['R-0020'] }, perfis: { rodadas: [], pecas: [100], barras: { 'Tubo 32mm': [1] } } };
  const mud = lerMudancasDaBaixa({ versao: 3, desmarcar: { tecido: { rolos: ['R-0020'], pecas: [100] }, perfis: { pecas: [100], barras: { 'Tubo 32mm': [1] } } } });
  const m = aplicarMudancas(marcasDaBaixa(g, 3), mud, tv);
  assert.deepEqual([m.tecido.rolos, m.tecido.liberar.rolos, m.tecido.liberar.pecas], [[], ['R-0020'], [100]]);
  assert.deepEqual([m.perfis.barras, m.perfis.liberar.barras, m.perfis.liberar.pecas], [{}, { 'Tubo 32mm': [1] }, [100]]);
  // a RODADA com o travado de antes: desmarcada sem estar marcada = recusa (nada some calado); marcada nesta versão = só tira a marca, e avisa
  assert.equal(typeof rodadasTravadasDesmarcadas, 'function');
  const mr = lerMudancasDaBaixa({ versao: 3, desmarcar: { tecido: { rodadas: [1] }, perfis: { rodadas: [1] } } });
  assert.deepEqual(rodadasTravadasDesmarcadas(marcasDaBaixa(null, 3), mr, tv).recusar, [{ coisa: 'tecido', rodada: 1 }, { coisa: 'perfis', rodada: 1 }]);
  const gm = { versao: 3, tecido: { rodadas: [1], pecas: [] }, perfis: { rodadas: [], pecas: [] } };
  const r2 = rodadasTravadasDesmarcadas(marcasDaBaixa(gm, 3), lerMudancasDaBaixa({ versao: 3, desmarcar: { tecido: { rodadas: [1] } } }), tv);
  assert.deepEqual([r2.recusar, r2.avisar], [[], [{ coisa: 'tecido', rodada: 1 }]]);
  assert.deepEqual(rodadasTravadasDesmarcadas(marcasDaBaixa(null, 3), lerMudancasDaBaixa({ versao: 3, desmarcar: { tecido: { rodadas: [2] } } }), tv).recusar, [], 'rodada sem nada travado: nada a dizer');
});
