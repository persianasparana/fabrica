// 15/12/2026 (2026.12.15b) — PRÓXIMO CORTE PARA CASAR AS PEÇAS (`src/proximo-corte.js`): o AGORA de cada posto é o 1º item que falta
// na ORDEM DO PAPEL (a mesma das etiquetas), "casa N" = as peças que ficam prontas para montar com aquele item, e o "esperando o par"
// diz onde está o outro lado de cada peça cortada de um lado só. "Casada" = a regra da montagem liberada (`avaliadorDoCorte`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { proximoCorte, corteDasPecas } from '../src/proximo-corte.js';
import { sequenciasDoPlano } from '../src/sequencia-plano.js';
import { andamentoDasPecas } from '../src/producao.js';

const SETORES = [
  { id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true },
  { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true },
  { id: 2, nome: 'Montagem', ordem: 20, ordem_corte: false },
];
const fim = (sid, manual = false) => ({ setor_id: sid, inicio: '2026-12-14T12:00:00Z', fim: '2026-12-14T13:00:00Z', fim_manual: manual });

/**
 * Um pedido de 2 partes em 2 rodadas, perfis CASADOS com o tecido (2 perfis: Bandô e Tubo):
 *   rodada 1 (PARTE 1): rolo 1 (peças 1, 2) e rolo 2 (peças 3, 4) · rodada 2 (PARTE 2): rolo 3 (peças 5, 6)
 *   barras — Bandô: 1 [1,2] rolo 1 · 2 [3,4] rolo 2 · 3 [5,6] rolo 3; Tubo: 1 [1,2,3] rolo 1 · 2 [4] rolo 2 · 3 [5,6] rolo 3
 */
function pedido({ casados = true, rodadas = true, travadas = {} } = {}) {
  const peca = (id, parte, rolo, rodada) => ({ id, parte, etiqueta: `PP${id}-1`, tecido: { rolo_m: 3, rolo_n: rolo, faixa_n: 1, rodada, ...(travadas.faixas && travadas.faixas.includes(rolo) ? { travado: true } : {}) }, cortes: [{ cm: 100, perfil: 'Bandô' }, { cm: 98, perfil: 'Tubo' }] });
  const grupo = (rolo) => (casados ? { tecido: { chave: `t0|3|${rolo}`, rotulo: `rolo ${rolo} · R-000${rolo} · 3,00 m`, rodada: rolo === 3 ? 2 : 1 } } : {});
  const barra = (n, ids, rolo, rodada, perfil) => ({ n, rodada: rodadas ? rodada : null, cortes: ids.map((id) => ({ id, cm: 100 })), ...grupo(rolo), ...(travadas.barras && travadas.barras.includes(`${perfil}#${n}`) ? { travada: true } : {}) });
  const rolo = (n, ids, rodada) => ({ n, rodada: rodadas ? rodada : null, estoque: { codigo: `R-000${n}` }, faixas: [{ n: 1, rodada: rodadas ? rodada : null, pecas: ids.map((id) => ({ id })), ...(travadas.faixas && travadas.faixas.includes(n) ? { travada: true } : {}) }] });
  return {
    sequencia: rodadas ? 'partes' : 'pedido',
    rodadas: rodadas ? [
      { n: 1, numero: 1, parte: 'PARTE 1', tecido: [{ rolos: [1, 2] }], perfis: [{ perfil: 'Bandô' }, { perfil: 'Tubo' }], fora_do_plano: 0, libera: ['PARTE 1'] },
      { n: 2, numero: 2, parte: 'PARTE 2', tecido: [{ rolos: [3] }], perfis: [{ perfil: 'Bandô' }, { perfil: 'Tubo' }], fora_do_plano: 0, libera: ['PARTE 2'] },
    ] : [],
    partes: [
      { parte: 'PARTE 1', rodada: 1, cortada_na_rodada: rodadas ? 1 : null, comodos: [{ comodo: 'Sala', pecas: [1, 2, 3, 4] }] },
      { parte: 'PARTE 2', rodada: 2, cortada_na_rodada: rodadas ? 2 : null, comodos: [{ comodo: 'Quarto', pecas: [5, 6] }] },
    ],
    pecas: [peca(1, 'PARTE 1', 1, 1), peca(2, 'PARTE 1', 1, 1), peca(3, 'PARTE 1', 2, 1), peca(4, 'PARTE 1', 2, 1), peca(5, 'PARTE 2', 3, 2), peca(6, 'PARTE 2', 3, 2)],
    tecido: [{ colecao: 'SHEER', cor: 'OFF', larguras: [{ largura_rolo: 3, rolo_a_rolo: true, rolos: [rolo(1, [1, 2], 1), rolo(2, [3, 4], 1), rolo(3, [5, 6], 2)] }] }],
    tecido_fora_do_plano: [],
    perfis: [
      { perfil: 'Bandô', barras: [barra(1, [1, 2], 1, 1, 'Bandô'), barra(2, [3, 4], 2, 1, 'Bandô'), barra(3, [5, 6], 3, 2, 'Bandô')] },
      { perfil: 'Tubo', barras: [barra(1, [1, 2, 3], 1, 1, 'Tubo'), barra(2, [4], 2, 1, 'Tubo'), barra(3, [5, 6], 3, 2, 'Tubo')] },
    ],
    perfis_casados: casados ? { grupos: [{ chave: 't0|3|1' }, { chave: 't0|3|2' }, { chave: 't0|3|3' }] } : null,
  };
}
const fila = (etapas = {}) => [1, 2, 3, 4, 5, 6].map((id) => ({ id, conclusao: null, roteiro: [], etapas: etapas[id] || [] }));

test('nada cortado: o AGORA é o 1º rolo e a 1ª barra do papel — a mesma ordem das etiquetas do Corte do tecido', () => {
  const doc = pedido();
  const pc = proximoCorte({ doc, fila: fila(), setores: SETORES });
  assert.deepEqual([pc.tecido.agora.rodada, pc.tecido.agora.rolo_n, pc.tecido.agora.codigo, pc.tecido.agora.pecas, pc.tecido.agora.casa], [1, 1, 'R-0001', 2, 0]);
  assert.deepEqual(pc.tecido.seguintes.map((x) => x.rolo_n), [2, 3]);
  // a ordem dos rolos = a das etiquetas do Corte do tecido (`sequenciasDoPlano`)
  const ordemEtq = [...new Set(sequenciasDoPlano(doc).tecido.filter((x) => !x.sem_posicao).map((x) => x.rolo_n))];
  assert.deepEqual([pc.tecido.agora, ...pc.tecido.seguintes].map((x) => x.rolo_n), ordemEtq);
  // perfis casados: o grupo do rolo 1 com as barras de cada perfil
  assert.deepEqual(pc.perfis.agora.perfis, [{ perfil: 'Bandô', barras: [1] }, { perfil: 'Tubo', barras: [1] }]);
  assert.equal(pc.perfis.agrupado, 'rolo');
  assert.equal(pc.total.casadas, 0);
  assert.deepEqual(pc.total.a_frente, { lado: null, pecas: 0 });
});

test('casa N: o rolo que fecha as peças com os perfis cortados; nos perfis, a peça casa no item que fecha a ÚLTIMA barra dela', () => {
  // perfis da rodada 1 cortados nas peças 1–4 (bipagem); tecido do rolo 1 cortado (peças 1 e 2)
  const e = { 1: [fim(5), fim(1)], 2: [fim(5), fim(1)], 3: [fim(5)], 4: [fim(5)] };
  const pc = proximoCorte({ doc: pedido(), fila: fila(e), setores: SETORES });
  assert.deepEqual([pc.total.casadas, pc.total.tecido.cortadas, pc.total.perfis.cortadas], [2, 2, 4]);
  assert.deepEqual([pc.total.esperando_tecido, pc.total.esperando_perfis], [2, 0]);
  assert.deepEqual(pc.total.a_frente, { lado: 'perfis', pecas: 2 });
  // o rolo 1 está todo cortado: o AGORA do tecido é o rolo 2, que CASA as 2 peças dele (os perfis delas já estão cortados)
  assert.deepEqual([pc.tecido.agora.rolo_n, pc.tecido.agora.casa], [2, 2]);
  // o esperando o tecido: as 2 peças do rolo 2
  assert.deepEqual(pc.esperando.tecido.onde.map((x) => [x.rodada, x.rolo_n, x.pecas]), [[1, 2, 2]]);
  // perfis: as barras da rodada 1 estão todas com as peças cortadas → o AGORA é o rolo 3 (rodada 2); o tecido das 5 e 6 não foi
  // cortado → casa 0
  assert.deepEqual([pc.perfis.agora.rodada, pc.perfis.agora.rotulo, pc.perfis.agora.casa], [2, 'rolo 3 · R-0003 · 3,00 m', 0]);
  // por parte (na ordem de entrega)
  assert.deepEqual(pc.partes.map((p) => [p.parte, p.rodada, p.casadas, p.esperando_tecido]), [['PARTE 1', 1, 2, 2], ['PARTE 2', 2, 0, 0]]);
});

test('casa N nos perfis: com o tecido cortado antes, a peça só casa quando a última barra dela é cortada', () => {
  // tecido das peças 1–4 cortado; perfis nenhum: a peça 3 está na barra 2 do Bandô (rolo 2) e na barra 1 do Tubo (rolo 1)
  const e = { 1: [fim(1)], 2: [fim(1)], 3: [fim(1)], 4: [fim(1)] };
  const pc = proximoCorte({ doc: pedido(), fila: fila(e), setores: SETORES });
  const [g1, g2] = [pc.perfis.agora, pc.perfis.seguintes[0]];
  assert.deepEqual([g1.rotulo, g1.pecas, g1.casa], ['rolo 1 · R-0001 · 3,00 m', 3, 2]); // 1 e 2 fecham; a 3 ainda tem o Bandô 2
  assert.deepEqual([g2.rotulo, g2.casa], ['rolo 2 · R-0002 · 3,00 m', 2]); // 3 e 4
  assert.equal(pc.esperando.perfis.pecas, 4);
  assert.deepEqual(pc.esperando.perfis.onde.map((x) => [x.rotulo, x.pecas]), [['rolo 1 · R-0001 · 3,00 m', 3], ['rolo 2 · R-0002 · 3,00 m', 1]]);
});

test('o já cortado no plano (faixa e barra travadas) e as marcas da baixa desta versão não aparecem como "a cortar"', () => {
  const doc = pedido({ travadas: { faixas: [1], barras: ['Bandô#1', 'Tubo#1'] } });
  const e = { 1: [fim(5, true), fim(1, true)], 2: [fim(5, true), fim(1, true)], 3: [fim(1, true)] };
  const pc = proximoCorte({ doc, fila: fila(e), setores: SETORES });
  assert.equal(pc.tecido.agora.rolo_n, 2);
  assert.equal(pc.tecido.agora.pecas, 1); // a 3 já tem o tecido (baixa à mão): falta a 4
  assert.equal(pc.perfis.agora.rotulo, 'rolo 2 · R-0002 · 3,00 m');
  // a baixa marcou o rolo 2 e a barra 2 do Bandô (versão em vigor): saem do AGORA — só valem com `marcasValem`
  const corteFeito = { versao: 2, marcas: { tecido: { rodadas: [] }, perfis: { rodadas: [] } }, rolos: [{ chave: 'R-0002', marcado: true }], perfis: [{ perfil: 'Bandô', marcadas: [2] }, { perfil: 'Tubo', marcadas: [2] }] };
  const sem = proximoCorte({ doc, fila: fila(e), setores: SETORES, corteFeito, marcasValem: false });
  const com = proximoCorte({ doc, fila: fila(e), setores: SETORES, corteFeito, marcasValem: true });
  assert.equal(sem.tecido.agora.rolo_n, 2);
  assert.equal(com.tecido.agora.rolo_n, 3);
  assert.equal(com.perfis.agora.rotulo, 'rolo 3 · R-0003 · 3,00 m');
});

test('casada = a regra da montagem liberada (o mesmo número do andamento), também com a peça embalada', () => {
  const e = { 1: [fim(5), fim(1)], 2: [fim(5)], 3: [fim(1)] };
  const f = fila(e); f[5].conclusao = '2026-12-14'; // a peça 6 já foi embalada
  const doc = pedido();
  const st = corteDasPecas(doc, f, SETORES, []);
  const and = andamentoDasPecas(doc.pecas.map((p) => ({ ...f.find((x) => x.id === p.id), embalada: !!f.find((x) => x.id === p.id).conclusao, cortes: p.cortes, tecido: p.tecido })), SETORES, { setoresCorte: [] });
  assert.equal([...st.values()].filter((x) => x.casada).length, and.cortadas);
  assert.deepEqual([...st.values()].map((x) => [x.id, x.tecido, x.perfis, x.casada]), [[1, true, true, true], [2, false, true, false], [3, true, false, false], [4, false, false, false], [5, false, false, false], [6, true, true, true]]);
});

test('sem rodadas e sem casar (pedido inteiro): o quadro se adapta — rolo a rolo no tecido, perfil a perfil nas barras', () => {
  const doc = pedido({ casados: false, rodadas: false });
  const pc = proximoCorte({ doc, fila: fila({ 1: [fim(1)], 2: [fim(1)] }), setores: SETORES });
  assert.deepEqual([pc.tecido.agora.rodada, pc.tecido.agora.rolo_n], [null, 2]);
  assert.equal(pc.perfis.agrupado, 'perfil');
  assert.deepEqual([pc.perfis.agora.tipo, pc.perfis.agora.rotulo, pc.perfis.agora.perfis[0].barras], ['perfil', 'Bandô', [1, 2, 3]]);
  // no Bandô inteiro nenhuma peça fecha (falta o Tubo); no Tubo, as 1 e 2 (tecido cortado) casam
  assert.deepEqual([pc.perfis.agora.casa, pc.perfis.seguintes[0].rotulo, pc.perfis.seguintes[0].casa], [0, 'Tubo', 2]);
  assert.deepEqual(pc.partes.map((p) => [p.parte, p.rodada, p.ja_cortada]), [['PARTE 1', null, true], ['PARTE 2', null, true]]);
});

test('tudo cortado: sem AGORA, nada esperando', () => {
  const e = {};
  for (const id of [1, 2, 3, 4, 5, 6]) e[id] = [fim(5), fim(1)];
  const pc = proximoCorte({ doc: pedido(), fila: fila(e), setores: SETORES });
  assert.equal(pc.tecido.agora, null);
  assert.equal(pc.perfis.agora, null);
  assert.deepEqual([pc.total.casadas, pc.esperando.tecido.pecas, pc.esperando.perfis.pecas], [6, 0, 0]);
});

test('o grupo das peças com o tecido JÁ cortado sai como o papel o imprime (marcado `cortado`, sem "peças do")', () => {
  const doc = pedido();
  // as barras 1 do Bandô e do Tubo são as do grupo "tecido JÁ CORTADO" (o 1º dos perfis casados)
  for (const x of doc.perfis) x.barras[0].tecido = { chave: 'tecido_cortado', rotulo: 'tecido JÁ CORTADO (R-0001)', rodada: 1, cortado: true };
  doc.perfis_casados = { grupos: [{ chave: 'tecido_cortado' }, ...doc.perfis_casados.grupos] };
  const pc = proximoCorte({ doc, fila: fila({ 1: [fim(1)], 2: [fim(1)] }), setores: SETORES });
  assert.deepEqual([pc.perfis.agora.rotulo, pc.perfis.agora.cortado, pc.perfis.agora.casa], ['tecido JÁ CORTADO (R-0001)', true, 2]);
  assert.equal(pc.perfis.seguintes[0].cortado, undefined, 'os grupos dos rolos seguem sem a marca');
  assert.equal(pc.esperando.perfis.onde[0].cortado, true, 'o "esperando o par" diz o grupo do mesmo jeito');
});

test('peça por cortar SEM item no papel (fora do plano de corte): o quadro conta à parte, nunca diz "tudo cortado"', () => {
  // o pedido sem plano de corte nenhum (nem rolos, nem barras): as 6 peças precisam de tecido e de perfis
  const doc = { ...pedido(), tecido: [], perfis: [], perfis_casados: null, rodadas: [], sequencia: 'pedido' };
  const semPlano = proximoCorte({ doc, fila: fila({ 1: [fim(5)], 2: [fim(5)] }), setores: SETORES });
  assert.equal(semPlano.tecido.agora, null);
  assert.equal(semPlano.perfis.agora, null);
  assert.deepEqual([semPlano.tecido.sem_papel, semPlano.perfis.sem_papel], [6, 4]); // perfis: as 1 e 2 já cortadas
  assert.deepEqual([semPlano.esperando.tecido.pecas, semPlano.esperando.tecido.sem_lugar], [2, 2]);
  // com o plano inteiro no papel, nada fica de fora
  const comPlano = proximoCorte({ doc: pedido(), fila: fila(), setores: SETORES });
  assert.deepEqual([comPlano.tecido.sem_papel, comPlano.perfis.sem_papel], [0, 0]);
  // o papel dá o rolo 1 como cortado (faixa travada) sem a baixa das peças 1 e 2: elas ficam "sem item no papel"
  const travado = proximoCorte({ doc: pedido({ travadas: { faixas: [1] } }), fila: fila(), setores: SETORES });
  assert.equal(travado.tecido.sem_papel, 2);
  assert.equal(travado.tecido.agora.rolo_n, 2);
});
