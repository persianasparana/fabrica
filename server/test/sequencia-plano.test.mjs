/**
 * A SEQUÊNCIA DO PLANO (29/11/2026) — sem banco, sem rede.
 * Pedido do cliente: "é importante na impressão da etiqueta seguir a sequência do plano". A etiqueta de cada
 * setor sai na ordem das linhas do documento que o setor segue: corte do tecido (rodada → largura → rolo →
 * faixa → peça), corte dos perfis (barra a barra), montagem (parte → cômodo → peça).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { montarProducao } from '../src/producao.js';
import { producaoCfg, PRODUCAO_CFG_PADRAO } from '../src/estrutura-peca.js';
import { DE_PARA_VARIANTE } from '../src/db.js';
import { retratoDoPlano } from '../src/plano-emitido.js';
import {
  SEQUENCIAS_DE_ETIQUETA, NOME_DA_SEQUENCIA, COMO_DA_SEQUENCIA, rodadasDoPlano, sequenciasDoPlano, ondeNoPlano,
  assinaturaDaSequencia, sequenciaAutomaticaDoSetor, sequenciaDoSetor, ordenarPelaSequencia, dadosDoPlanoPorPeca,
  etiquetaComOPlano, vezesDoCorte, rodadaDosPerfisDaPeca,
} from '../src/sequencia-plano.js';
import { QTD_MAX_DO_CORTE } from '../src/estrutura-peca.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const VARIANTE = new Map(DE_PARA_VARIANTE);
const ESTRUTURAS = SEED.map((p, i) => ({ id: i + 1, ...p, ativo: true, variantes_nucleo: VARIANTE.has(p.chave) ? [VARIANTE.get(p.chave)] : [] }));
const SETORES = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }, { id: 3, nome: 'Embalagem', ordem: 30 }];
const LINHAS = (L, H) => [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.8], ['Base Sheer', 'L', -2.8], ['Tubo rolete', 'L', -3.2], ['Tecido largura', 'L', -3], ['Tecido altura', '2H', 15]]
  .map(([comp, base, delta]) => ({ comp, medida: Math.round(((base === 'L' ? L : 2 * H) + delta) * 10) / 10, base, delta }));

/**
 * 8 peças em 3 partes. O plano do tecido MISTURA as partes nos rolos (é o que o aproveitamento faz):
 *   rolo de 2,20 m — 1º rolo do plano: faixa com as peças 6 (PARTE 3) e 3 (PARTE 2)
 *                    2º rolo do plano: faixa com as peças 2 (PARTE 1) e 5 (PARTE 3)
 *   rolo de 2,90 m — faixa com as peças 4 (PARTE 2) e 1 (PARTE 1)
 *   peça 7 (PARTE 2): tem tecido mas não entra no plano de rolos (cortar à parte)
 *   peça 8 (PARTE 1): cortina — sem plano de corte de rolô, sem perfil
 */
function fila() {
  const def = [
    { id: 1, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 100, A: 150 },
    { id: 2, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 100, A: 150 },
    { id: 3, item: 11, parte: 'PARTE 2', comodo: 'Quarto', L: 150, A: 100 },
    { id: 4, item: 11, parte: 'PARTE 2', comodo: 'Quarto', L: 150, A: 100 },
    { id: 5, item: 12, parte: 'PARTE 3', comodo: 'Copa', L: 80, A: 120 },
    { id: 6, item: 12, parte: 'PARTE 3', comodo: 'Copa', L: 80, A: 120 },
    { id: 7, item: 13, parte: 'PARTE 2', comodo: 'Quarto', L: 90, A: 110 },
    { id: 8, item: 14, parte: 'PARTE 1', comodo: 'Sala', L: 200, A: 260, cortina: true },
  ];
  const itens = [...new Map(def.map((p) => [p.item, {
    id: p.item, produto: p.cortina ? 'Cortina de Tecido' : 'Cortina Rolô', produto_sku: p.cortina ? 'cortina' : 'soft_sheer', colecao: 'SHEER X', cor_tecido: 'OFF',
    cor_perfil: 'Branco', acionamento: 'Manual', ambiente: p.comodo, grupo_pedido: p.parte, atributos: {},
  }])).values()];
  const numero = new Map();
  const pecas = def.map((p) => { numero.set(p.item, (numero.get(p.item) || 0) + 1); return { id: p.id, item_id: p.item, numero: numero.get(p.item), cod_barras: `PP${p.item}-${numero.get(p.item)}`, largura: p.L, altura: p.A, conclusao: null, gaveta_id: null, etapas: [] }; });
  const peloId = (id) => def.find((p) => p.id === id);
  const faixa = (bobina, ids, metros) => ({ bobina, comprimento: metros, pecas: ids.map((id) => ({ ref: `${peloId(id).item}:${id}`, largura: (peloId(id).L + 2) / 100, altura: (2 * peloId(id).A + 15) / 100, ambiente: peloId(id).parte, rotacionado: false })) });
  const comRolo = def.filter((p) => !p.cortina);
  const plano = { ambientes: [{ ambiente: 'x', pecas: comRolo.map((p) => ({ peca_id: p.id, produto_nome: 'Rolô Soft Sheer', variante: 'soft_sheer_bando', tubo_efetivo: 32, modo: 'manual', plano: { nome: 'Soft Sheer — Bandô', linhas: LINHAS(p.L, p.A) }, aviso: null })) }] };
  const lista = {
    data: {
      pecas: def.map((p) => (p.cortina
        ? { ref: `${p.item}:${p.id}`, ok: true, produto_sku: 'cortina', so_tecido: false, materiais: [] }
        : { ref: `${p.item}:${p.id}`, ok: true, variante: 'soft_sheer_bando', produto_sku: 'soft_sheer', modo: 'manual', so_tecido: false, materiais: [] })),
      perfis: [],
      plano_tecido: [{
        pedido: 'PED-1', colecao: 'SHEER X', cor: 'OFF', pecas: 6, ambientes: [], ambientes_parecidos: [],
        larguras: [
          { largura_rolo: 2.9, tecido_sku: 't2', comprimento: 3.15, pecas: 2, ambientes: [], metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: 1, ponta_m: 26.85 },
          { largura_rolo: 2.2, tecido_sku: 't1', comprimento: 5.3, pecas: 4, ambientes: [], metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: 2, ponta_m: 50 },
        ],
        rolos: [
          { largura_rolo: 2.9, metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: [{ n: 1, faixas: 1, metros: 3.15, ponta: 26.85 }], shelves: [faixa(1, [4, 1], 3.15)] },
          { largura_rolo: 2.2, metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: [{ n: 1, faixas: 1, metros: 2.55, ponta: 27.45 }, { n: 2, faixas: 1, metros: 3.15, ponta: 26.85 }], shelves: [faixa(1, [6, 3], 2.55), faixa(2, [2, 5], 3.15)] },
        ],
      }],
    },
    avisos: [],
  };
  return { pedido: 'PED-1', itens, pecas, plano, lista, setores: SETORES, estruturas: ESTRUTURAS, porPartes: true };
}
const doc = (extra) => montarProducao({ ...fila(), ...(extra || {}) });
const ids = (lista) => lista.map((x) => x.id);

test('corte do tecido em RODADAS: rodada → largura do rolo → rolo → faixa → peça; fora do plano no fim da rodada; sem tecido no fim', () => {
  const d = doc();
  assert.equal(d.sequencia, 'partes');
  const s = sequenciasDoPlano(d);
  // rodada 1 (PARTE 1): o rolo de 2,20 m que tem a peça 2 e o de 2,90 m que tem a peça 1; rodada 2 (PARTE 2): o
  // rolo de 2,20 m que tem a peça 3, e a peça 7 (fora dos rolos, da PARTE 2); a PARTE 3 já saiu toda nas anteriores
  assert.deepEqual(ids(s.tecido), [2, 5, 4, 1, 6, 3, 7, 8]);
  assert.equal(s.total, 8);
  assert.deepEqual(s.tem, { tecido: true, perfis: true, montagem: true });
  // o rolo "1" é o primeiro a cortar (o 2º do plano do Núcleo): a posição impressa é a do documento
  const p2 = s.tecido[0]; const p6 = s.tecido[4];
  assert.deepEqual([p2.rolo_m, p2.rolo_n, p2.faixa_n], [2.2, 1, 1]);
  assert.deepEqual([p6.rolo_m, p6.rolo_n, p6.faixa_n], [2.2, 2, 2]);
  assert.equal(ondeNoPlano('tecido', p2), '2,20 m · rolo 1 · faixa 1');
  assert.equal(ondeNoPlano('tecido', s.tecido[2]), '2,90 m · rolo 1 · faixa 1');
  assert.equal(s.tecido[6].fora, true);
  assert.match(ondeNoPlano('tecido', s.tecido[6]), /fora dos rolos/);
  assert.equal(s.tecido[7].sem_posicao, true);
  assert.equal(ondeNoPlano('tecido', s.tecido[7]), '');
  // a posição da sequência é a MESMA que o plano gravou em cada peça (o que a Montagem imprime ao lado do tecido)
  for (const x of s.tecido.filter((y) => !y.fora && !y.sem_posicao)) {
    const p = d.pecas.find((y) => y.id === x.id);
    assert.deepEqual([x.rolo_m, x.rolo_n, x.faixa_n], [p.tecido.rolo_m, p.tecido.rolo_n, p.tecido.faixa_n], `peça ${x.id}`);
  }
});

test('a ordem de entrega das partes muda as rodadas — e a sequência das etiquetas acompanha', () => {
  const s = sequenciasDoPlano(doc({ ordemPartes: ['PARTE 3', 'PARTE 1', 'PARTE 2'] }));
  // rodada 1 (PARTE 3): os dois rolos de 2,20 m têm peça dela; rodada 2 (PARTE 1): o de 2,90 m; rodada 3 (PARTE 2): só a peça 7
  assert.deepEqual(ids(s.tecido), [6, 3, 2, 5, 4, 1, 7, 8]);
  assert.deepEqual(ids(s.montagem), [5, 6, 1, 2, 8, 3, 4, 7]);
});

test('pedido cortado INTEIRO (sem rodadas): largura → rolo → faixa → peça, na ordem do plano; fora do plano no fim', () => {
  const d = doc({ cfg: producaoCfg({ sequencia_de_corte: 'pedido' }) });
  assert.equal(d.sequencia, 'pedido');
  assert.deepEqual(rodadasDoPlano(d), []);
  assert.deepEqual(ids(sequenciasDoPlano(d).tecido), [6, 3, 2, 5, 4, 1, 7, 8]);
});

test('montagem: parte → cômodo → peça, na ordem de entrega; toda peça uma vez', () => {
  const s = sequenciasDoPlano(doc());
  assert.deepEqual(ids(s.montagem), [1, 2, 8, 3, 4, 7, 5, 6]);
  assert.equal(ondeNoPlano('montagem', s.montagem[0]), 'PARTE 1 · Sala');
  assert.deepEqual(ids(s.pedido), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(ondeNoPlano('pedido', s.pedido[1]), 'item 1 · peça 2');
  // pedido que não é por partes: a "parte" é o pedido inteiro — a posição diz só o cômodo
  const um = sequenciasDoPlano(doc({ porPartes: false }));
  assert.equal(ondeNoPlano('montagem', um.montagem[0]), 'Sala');
});

test('corte dos perfis: a peça entra na 1ª barra em que aparece, na ordem do documento (rodada → perfil → barra)', () => {
  const d = doc();
  const s = sequenciasDoPlano(d);
  // a definição, refeita aqui à parte: percorre o documento e anota a 1ª barra de cada peça
  const esperado = []; const vistos = new Set();
  for (const r of rodadasDoPlano(d).filter((x) => (x.perfis || []).length)) {
    for (const y of r.perfis) {
      const x = d.perfis.find((z) => z.perfil === y.perfil);
      for (const b of x.barras.filter((z) => z.rodada === r.n)) for (const c of b.cortes) if (!vistos.has(c.id)) { vistos.add(c.id); esperado.push(c.id); }
    }
  }
  assert.ok(esperado.length === 7, 'as 7 peças de rolô têm corte de perfil');
  assert.deepEqual(ids(s.perfis).slice(0, 7), esperado);
  assert.deepEqual(ids(s.perfis).slice(7), [8], 'a cortina (sem perfil) vai para o fim');
  assert.equal(s.perfis[7].sem_posicao, true);
  assert.match(ondeNoPlano('perfis', s.perfis[0]), / · barra \d+$/);
  // toda lista traz cada peça UMA vez
  for (const k of ['tecido', 'perfis', 'montagem', 'pedido']) assert.deepEqual([...ids(s[k])].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8], k);
});

test('rodada do corte dos perfis da etiqueta (09/12/2026): a da 1ª barra da peça, com o nº que o documento imprime', () => {
  const d = doc();
  const rodadas = rodadasDoPlano(d);
  const s = sequenciasDoPlano(d);
  const primeira = new Map();
  for (const r of rodadas.filter((x) => (x.perfis || []).length)) {
    for (const y of r.perfis) {
      const x = d.perfis.find((z) => z.perfil === y.perfil);
      for (const b of x.barras.filter((z) => z.rodada === r.n)) for (const c of b.cortes) if (!primeira.has(c.id)) primeira.set(c.id, r);
    }
  }
  assert.ok(primeira.size === 7);
  for (const x of s.perfis) {
    const rd = rodadaDosPerfisDaPeca(x);
    if (!primeira.has(x.id)) { assert.equal(rd, null, 'a cortina (sem perfil) não tem rodada'); continue; }
    const r = primeira.get(x.id);
    assert.equal(rd.n, rodadas.indexOf(r) + 1);
    assert.equal(rd.chave, String(rd.n));
    assert.equal(rd.total, rodadas.length);
    assert.match(rd.nome, new RegExp(`^Rodada ${rd.n} de ${rodadas.length}( · (libera|adianta) .+)?$`));
  }
  // pedido cortado inteiro: não há rodada
  assert.equal(rodadaDosPerfisDaPeca({ id: 1, perfil: 'X', barra_n: 1 }), null);
  assert.equal(rodadaDosPerfisDaPeca({ id: 1, sem_posicao: true }), null);
  assert.equal(rodadaDosPerfisDaPeca({ id: 1, rodada_n: 2, rodada_total: 3, rodada_libera: ['PARTE 1', 'PARTE 2'] }).nome, 'Rodada 2 de 3 · libera PARTE 1 e PARTE 2');
});

test('vale igual no plano EMITIDO (o retrato) — e sem plano de tecido tudo cai na ordem dos itens', () => {
  const d = doc();
  assert.deepEqual(sequenciasDoPlano(retratoDoPlano(d)), sequenciasDoPlano(d));
  const sem = sequenciasDoPlano(doc({ lista: null, plano: null }));
  // sem o Núcleo não há plano de tecido nem variante para achar a Estrutura do PCP: só a montagem tem ordem própria
  assert.deepEqual(sem.tem, { tecido: false, perfis: false, montagem: true });
  assert.deepEqual(ids(sem.tecido), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(ids(sem.perfis), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(sem.tecido.every((x) => x.sem_posicao));
  assert.deepEqual(sequenciasDoPlano(null), { tecido: [], perfis: [], montagem: [], pedido: [], total: 0, tem: { tecido: false, perfis: false, montagem: false } });
});

test('a assinatura da sequência muda quando a ordem muda — e só então', () => {
  const a = sequenciasDoPlano(doc());
  const b = sequenciasDoPlano(doc({ ordemPartes: ['PARTE 3', 'PARTE 1', 'PARTE 2'] }));
  assert.equal(assinaturaDaSequencia(a.tecido), assinaturaDaSequencia(sequenciasDoPlano(doc()).tecido));
  assert.notEqual(assinaturaDaSequencia(a.tecido), assinaturaDaSequencia(b.tecido));
  assert.notEqual(assinaturaDaSequencia(a.montagem), assinaturaDaSequencia(b.montagem));
  assert.equal(assinaturaDaSequencia(a.pedido), assinaturaDaSequencia(b.pedido));
  assert.match(assinaturaDaSequencia(a.tecido), /^[0-9a-f]{12}$/);
});

test('qual documento cada setor segue: a escolha da hora › o parâmetro › o automático', () => {
  assert.deepEqual(SEQUENCIAS_DE_ETIQUETA, ['tecido', 'perfis', 'montagem', 'pedido']);
  for (const k of SEQUENCIAS_DE_ETIQUETA) { assert.ok(NOME_DA_SEQUENCIA[k]); assert.ok(COMO_DA_SEQUENCIA[k]); }
  // automático pelo NOME e por ser setor de corte
  const auto = (nome, corte = []) => sequenciaAutomaticaDoSetor({ id: 9, nome }, corte);
  assert.equal(auto('Corte de Tecido'), 'tecido');
  assert.equal(auto('Mesa de telas'), 'tecido');
  assert.equal(auto('Corte de Perfil'), 'perfis');
  assert.equal(auto('Serra'), 'perfis');
  assert.equal(auto('Alumínio'), 'perfis');
  assert.equal(auto('Corte', [9]), 'tecido');
  assert.equal(auto('Preparação', [9]), 'tecido', 'setor de corte pelo parâmetro, sem a palavra no nome');
  assert.equal(auto('Montagem'), 'montagem');
  assert.equal(auto('Embalagem'), 'montagem');
  assert.equal(auto('Cortina'), 'montagem', '"Cortina" não é "corte" nem "tecido"');
  assert.equal(auto('Perfilados especiais'), 'montagem', 'só a PALAVRA perfil conta');
  // na fábrica do teste: Corte (marcado "imprime ordem de corte") → tecido; os outros → montagem
  const cfg = producaoCfg(null);
  const de = (id, extra) => sequenciaDoSetor(SETORES.find((s) => s.id === id), { cfg, setores: SETORES, ...(extra || {}) });
  assert.deepEqual(de(1), { tipo: 'tecido', origem: 'automatico' });
  assert.deepEqual(de(2), { tipo: 'montagem', origem: 'automatico' });
  // o parâmetro do setor vence o automático; a escolha da hora vence o parâmetro
  const comPar = producaoCfg({ etiquetas: { setores: { 2: 'tecido', 3: 'pedido' } } });
  assert.deepEqual(sequenciaDoSetor(SETORES[1], { cfg: comPar, setores: SETORES }), { tipo: 'tecido', origem: 'parametro' });
  assert.deepEqual(sequenciaDoSetor(SETORES[2], { cfg: comPar, setores: SETORES }), { tipo: 'pedido', origem: 'parametro' });
  assert.deepEqual(sequenciaDoSetor(SETORES[1], { cfg: comPar, setores: SETORES, escolha: 'perfis' }), { tipo: 'perfis', origem: 'escolha' });
  assert.deepEqual(sequenciaDoSetor(SETORES[1], { cfg: comPar, setores: SETORES, escolha: 'qualquer' }), { tipo: 'tecido', origem: 'parametro' }, 'escolha inválida não vale');
  // a fábrica que quer a ordem dos itens em tudo
  const itens = producaoCfg({ etiquetas: { sequencia: 'pedido', setores: { 1: 'tecido' } } });
  assert.deepEqual(sequenciaDoSetor(SETORES[0], { cfg: itens, setores: SETORES }), { tipo: 'pedido', origem: 'parametro' });
  assert.deepEqual(sequenciaDoSetor(SETORES[0], { cfg: itens, setores: SETORES, escolha: 'tecido' }), { tipo: 'tecido', origem: 'escolha' });
  // o setor de corte escolhido nos Parâmetros da produção também conta
  const corteNoPar = producaoCfg({ setores_de_corte: [3] });
  assert.deepEqual(sequenciaDoSetor(SETORES[2], { cfg: corteNoPar, setores: SETORES }), { tipo: 'tecido', origem: 'automatico' });
  assert.deepEqual(sequenciaDoSetor(SETORES[0], { cfg: corteNoPar, setores: SETORES }), { tipo: 'montagem', origem: 'automatico' }, 'com o parâmetro, só os setores dele são de corte');
});

test('o parâmetro das etiquetas: padrão, saneamento e o que não se perde', () => {
  assert.deepEqual(PRODUCAO_CFG_PADRAO.etiquetas, { sequencia: 'plano', setores: {} });
  assert.deepEqual(producaoCfg(null).etiquetas, { sequencia: 'plano', setores: {} });
  assert.deepEqual(producaoCfg({ etiquetas: 'x' }).etiquetas, { sequencia: 'plano', setores: {} });
  assert.deepEqual(producaoCfg({ etiquetas: { sequencia: 'pedido', setores: { 1: 'tecido', 2: 'xx', abc: 'perfis', '03': 'montagem', '-1': 'tecido' } } }).etiquetas,
    { sequencia: 'pedido', setores: { 1: 'tecido', 3: 'montagem' } });
  // os demais parâmetros não mudam por causa deste
  const c = producaoCfg({ etiquetas: { setores: { 1: 'perfis' } }, consumo: { nivel: 'detalhado' } });
  assert.equal(c.consumo.nivel, 'detalhado');
  assert.equal(c.fonte_cortes, 'estrutura');
});

test('ordenar pela sequência: estável; o que não está no plano vai para o fim, na ordem em que veio', () => {
  const etiquetas = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((id) => ({ peca_id: id, codigo: `PP${id}` }));
  const s = sequenciasDoPlano(doc());
  assert.deepEqual(ordenarPelaSequencia(etiquetas, s.tecido).map((e) => e.peca_id), [2, 5, 4, 1, 6, 3, 7, 8, 9, 10]);
  assert.deepEqual(ordenarPelaSequencia(etiquetas, []).map((e) => e.peca_id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(ordenarPelaSequencia([{ id: 3 }, { id: 2 }], [{ id: 2 }, { id: 3 }], (x) => x.id).map((x) => x.id), [2, 3]);
  // um subconjunto (reimpressão de algumas peças) mantém a ordem relativa do plano
  assert.deepEqual(ordenarPelaSequencia(etiquetas.filter((e) => [1, 2, 3].includes(e.peca_id)), s.tecido).map((e) => e.peca_id), [2, 1, 3]);
});

// ── 07/12/2026 — o que o PLANO diz de cada peça vai para a etiqueta (o tubo, a Estrutura, o corte do tecido, os
// cortes de perfil). A etiqueta do corte dos perfis lista os MESMOS cortes das barras do documento.

test('etiqueta × plano: os cortes de perfil de cada peça na etiqueta são os mesmos das barras do Corte dos perfis', () => {
  const d = doc();
  const porPeca = dadosDoPlanoPorPeca(d);
  const chave = (perfil, cm) => `${perfil}|${Math.round(Number(cm) * 10) / 10}`;
  const dasBarras = new Map();
  for (const x of d.perfis) {
    for (const b of x.barras) {
      for (const c of b.cortes) {
        const m = dasBarras.get(c.id) || new Map();
        m.set(chave(x.perfil, c.cm), (m.get(chave(x.perfil, c.cm)) || 0) + 1);
        dasBarras.set(c.id, m);
      }
    }
  }
  assert.ok(dasBarras.size >= 6, 'o lote de teste corta perfis');
  for (const p of d.pecas) {
    const dp = porPeca.get(p.id);
    assert.ok(dp, `peça ${p.id} no mapa`);
    const daEtiqueta = new Map();
    for (const c of dp.cortes) daEtiqueta.set(chave(c.perfil, c.cm), (daEtiqueta.get(chave(c.perfil, c.cm)) || 0) + c.qtd);
    assert.deepEqual(daEtiqueta, dasBarras.get(p.id) || new Map(), `peça ${p.id}`);
  }
  // a cortina (peça 8) não corta perfil: nada na etiqueta
  assert.deepEqual(porPeca.get(8).cortes, []);
});

test('etiqueta × plano: tubo, Estrutura, nº do item e o corte do tecido; o tubo VENDIDO vence o do plano', () => {
  const d = doc();
  const dp = dadosDoPlanoPorPeca(d).get(2);
  const p = d.pecas.find((x) => x.id === 2);
  assert.equal(dp.tubo, 32);
  assert.equal(dp.item_seq, p.item_seq);
  assert.ok(dp.estrutura, 'a Estrutura do PCP da peça');
  assert.deepEqual(dp.tecido_corte, { l: p.tecido.corte_largura_cm, a: p.tecido.corte_altura_cm, panos: 1 });
  const e = { peca_id: 2, tubo: 40, tubo_origem: 'venda', de_rolo: true, estrutura: null, modelo: null, item_seq: 99, tecido_corte: null, cortes: [] };
  const com = etiquetaComOPlano(e, dp);
  // o tubo do plano de corte é o da variante de corte (o nominal: na linha "53" da tabela ele diz 47); o vendido é o
  // que a lista de materiais separa — a etiqueta fica com o vendido e leva o do plano para o aviso
  assert.equal(com.tubo, 40);
  assert.equal(com.tubo_origem, 'venda');
  assert.equal(com.tubo_plano, 32);
  // iguais: nada de aviso
  assert.equal(etiquetaComOPlano({ ...e, tubo: 32 }, dp).tubo_plano, undefined);
  // a venda não disse o tubo (ou só a Estrutura disse): o plano completa
  const semVenda = etiquetaComOPlano({ ...e, tubo: null, tubo_origem: null }, dp);
  assert.deepEqual([semVenda.tubo, semVenda.tubo_origem, semVenda.tubo_plano], [32, 'plano', undefined]);
  const daEstrutura = etiquetaComOPlano({ ...e, tubo: 47, tubo_origem: 'estrutura' }, dp);
  assert.deepEqual([daEstrutura.tubo, daEstrutura.tubo_origem], [32, 'plano']);
  // peça que não é de rolô (painel, romana de teto motorizada…): nem o tubo do plano
  const painel = etiquetaComOPlano({ ...e, tubo: null, tubo_origem: null, de_rolo: false }, dp);
  assert.deepEqual([painel.tubo, painel.tubo_origem], [null, null]);
  assert.equal(com.estrutura, dp.estrutura);
  assert.equal(com.item_seq, p.item_seq, 'o nº do item dos documentos do lote');
  assert.equal(com.modelo, 'Rolô Soft Sheer', 'sem o modelo da venda, o do plano');
  assert.deepEqual(com.cortes, dp.cortes);
  // sem plano, a etiqueta fica como veio
  assert.equal(etiquetaComOPlano(e, null), e);
  // peça sem tubo no plano: fica o tubo da venda
  const semTubo = etiquetaComOPlano(e, { ...dp, tubo: null });
  assert.deepEqual([semTubo.tubo, semTubo.tubo_origem], [40, 'venda']);
  // plano sem peças / peça sem id: mapa vazio, sem erro
  assert.equal(dadosDoPlanoPorPeca(null).size, 0);
  assert.equal(dadosDoPlanoPorPeca({ pecas: [{ id: null }, { id: 'x' }] }).size, 0);
});

test('etiqueta × plano: as vezes de cada corte são as do documento — quantidade 0 não sai, fração arredonda para cima', () => {
  // a conta do documento Corte dos perfis (producao.js), repetida aqui para comparar
  const doDocumento = (qtd) => { const qn = Number(qtd); return qtd === 0 ? 0 : (Number.isFinite(qn) && qn > 0 ? Math.min(QTD_MAX_DO_CORTE, Math.ceil(qn)) : 1); };
  for (const q of [0, 1, 2, 1.5, 0.2, -1, null, undefined, '', '0', '3', 'x', 9999, NaN]) assert.equal(vezesDoCorte(q), doDocumento(q), String(q));
  const porPeca = dadosDoPlanoPorPeca({ pecas: [{ id: 7, cortes: [
    { perfil: 'Vareta Romana', cm: 118.8, qtd: 0 }, // a fórmula deu 0 (VARETASROMANA fora da faixa): o documento não corta
    { perfil: 'Trilho Romana', cm: 118.5, qtd: 1.5 },
    { perfil: 'Base', cm: 100, qtd: null },
    { perfil: 'Corda', cm: null, qtd: 2 }, // medida só em texto: não é corte de barra
  ] }] });
  assert.deepEqual(porPeca.get(7).cortes.map((c) => [c.perfil, c.qtd]), [['Trilho Romana', 2], ['Base', 1]]);
});

