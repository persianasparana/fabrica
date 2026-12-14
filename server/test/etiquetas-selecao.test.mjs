/**
 * IMPRIMIR SÓ UMA PARTE DAS ETIQUETAS (08/12/2026) — sem banco. O servidor (`src/etiquetas-selecao.js`: ler a seleção,
 * separar as etiquetas escolhidas, contar o que já foi impresso, a cobertura da Visão geral) e a tela
 * (`pcp/public/assets/js/etiquetas-selecao.js`, carregada aqui como CommonJS: as opções dos filtros e a escolha das
 * peças). O que importa provar:
 *   · a peça escolhida sai com a MESMA posição e na MESMA ordem da impressão completa;
 *   · "só as que ainda não têm etiqueta" é por SETOR;
 *   · o histórico de antes (sem setor, sem detalhe) conta como impresso em todos os setores;
 *   · a Visão geral diz quantas peças de cada setor já têm etiqueta e se a pilha ainda segue o plano.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  lerSelecao, aplicarSelecao, contarImpressoes, vezesImpressa, gruposDoHistorico, coberturaDasEtiquetas,
  descricaoSegura, SELECAO_MAX_PECAS, SELECAO_MAX_DESCRICAO, baixasPorPeca, foiBaixada,
} from '../src/etiquetas-selecao.js';
import { roloDaPeca, assinaturaDaSequencia } from '../src/sequencia-plano.js';

const require = createRequire(import.meta.url);
const SEL = require('../../pcp/public/assets/js/etiquetas-selecao.js');

// ─── uma prévia de exemplo: 2 setores, 5 peças, 2 partes, 3 ambientes, 2 rolos ───────────────────────────────────
const rolo = (n, largura = 2.2) => ({ chave: `SHEAR · OFF WHITE|${largura}|${n}`, nome: `SHEAR · OFF WHITE · ${largura} m · rolo ${n}`, tecido: 'SHEAR · OFF WHITE', largura_m: largura, n, fora: false });
const peca = (id, o) => ({ peca_id: id, pedido: 'PED-1', codigo: `PP10-${id}`, item_seq: o.item, parte: o.parte, comodo: o.comodo, rolo: o.rolo, produto: 'Cortina Rolô', impressa: 0, ...o.extra });
const PECAS = [
  peca(1, { item: 1, parte: 'PARTE 1', comodo: 'Recepção', rolo: rolo(1) }),
  peca(2, { item: 1, parte: 'PARTE 1', comodo: 'Recepção', rolo: rolo(1) }),
  peca(3, { item: 2, parte: 'PARTE 2', comodo: 'Sala de reunião', rolo: rolo(2) }),
  peca(4, { item: 3, parte: 'PARTE 10', comodo: 'Diretoria', rolo: rolo(2) }),
  peca(5, { item: 3, parte: 'PARTE 10', comodo: 'Diretoria', rolo: { chave: 'fora', fora: true, nome: 'fora dos rolos — cortada à parte' } }),
];
// a ordem do corte (setor 1) não é a dos itens; a montagem (setor 2) é
const ordemCorte = [3, 1, 5, 2, 4];
const previa = () => ({
  grupos: [
    { setor: { id: 1, nome: 'Corte Tecido RL' }, etiquetas: ordemCorte.map((id, i) => ({ ...PECAS[id - 1], seq: i + 1, seq_total: 5 })) },
    { setor: { id: 2, nome: 'Montagem' }, etiquetas: PECAS.map((p, i) => ({ ...p, seq: i + 1, seq_total: 5 })) },
  ],
});

test('lerSelecao: sem seleção, ids válidos, repetidos, limites e o que é recusado', () => {
  assert.deepEqual(lerSelecao(undefined), { selecao: null });
  assert.deepEqual(lerSelecao(null), { selecao: null });
  for (const ruim of ['x', 7, [], { pecas: 'a' }, { pecas: [0] }, { pecas: [-3] }, { pecas: [1.5] }, { pecas: ['12a'] }, { pecas: [] }, { pecas: [1], nao_impressas: 'sim' }]) {
    assert.ok(lerSelecao(ruim).erro, `deveria recusar ${JSON.stringify(ruim)}`);
  }
  assert.ok(lerSelecao({ pecas: Array.from({ length: SELECAO_MAX_PECAS + 1 }, (_, i) => i + 1) }).erro);
  const ok = lerSelecao({ pecas: [3, '7', 3, ' 9 '], nao_impressas: true, descricao: 'PARTE 1\n<b>x</b>' });
  assert.deepEqual(ok.selecao.pecas, [3, 7, 9]);
  assert.equal(ok.selecao.nao_impressas, true);
  assert.equal(ok.selecao.descricao, 'PARTE 1 <b>x</b>', 'uma linha só (quem mostra escapa)');
  assert.equal(descricaoSegura('a'.repeat(500)).length, SELECAO_MAX_DESCRICAO);
});

test('aplicarSelecao: a peça escolhida sai na mesma ordem e com a mesma posição da impressão completa', () => {
  const r = aplicarSelecao(previa().grupos, { pecas: [4, 1], nao_impressas: false });
  assert.deepEqual(r.grupos.map((g) => g.etiquetas.map((e) => e.peca_id)), [[1, 4], [1, 4]], 'a ordem é a do setor, não a da escolha');
  assert.deepEqual(r.grupos[0].etiquetas.map((e) => e.seq), [2, 5], 'a posição no corte é a de sempre (2ª e 5ª de 5)');
  assert.deepEqual(r.fora, []);
  const fora = aplicarSelecao(previa().grupos, { pecas: [2, 99], nao_impressas: false });
  assert.deepEqual(fora.fora, [99]);
  assert.deepEqual(fora.pecas, [2]);
});

test('aplicarSelecao: "só as que ainda não têm etiqueta" é por setor', () => {
  const p = previa();
  p.grupos[0].etiquetas.find((e) => e.peca_id === 1).impressa = 1; // já impressa no corte, não na montagem
  p.grupos[0].etiquetas.find((e) => e.peca_id === 2).impressa = 2;
  p.grupos[1].etiquetas.find((e) => e.peca_id === 2).impressa = 1; // a 2 já saiu nos dois setores
  const r = aplicarSelecao(p.grupos, { pecas: [1, 2, 3], nao_impressas: true });
  assert.deepEqual(r.grupos.map((g) => [g.setor.id, g.etiquetas.map((e) => e.peca_id)]), [[1, [3]], [2, [1, 3]]]);
  assert.deepEqual(r.ja_impressas, [2]);
  const nada = aplicarSelecao(p.grupos, { pecas: [2], nao_impressas: true });
  assert.equal(nada.grupos.length, 0, 'setor sem etiqueta não sai');
});

test('contarImpressoes: histórico antigo conta em todos os setores; a seleção conta por setor', () => {
  const linhas = [
    { setor_id: null, detalhe: null, pecas: [{ id: 1 }, { id: 2 }] },                         // antes de 29/11: o pedido em todos
    { setor_id: 2, detalhe: null, pecas: [{ id: 3 }] },                                         // um setor
    { setor_id: null, detalhe: { grupos: [{ setor_id: 1 }, { setor_id: 2, pecas: [4] }] }, pecas: [{ id: 4 }, { id: 5 }] }, // seleção
  ];
  const c = contarImpressoes(linhas);
  assert.equal(vezesImpressa(c, 1, 1), 1); assert.equal(vezesImpressa(c, 1, 2), 1); assert.equal(vezesImpressa(c, 1, 9), 1);
  assert.equal(vezesImpressa(c, 3, 1), 0); assert.equal(vezesImpressa(c, 3, 2), 1);
  assert.equal(vezesImpressa(c, 4, 1), 1); assert.equal(vezesImpressa(c, 4, 2), 1);
  assert.equal(vezesImpressa(c, 5, 1), 1); assert.equal(vezesImpressa(c, 5, 2), 0, 'no setor 2 só saiu a 4');
  assert.equal(vezesImpressa(c, 77, 1), 0);
});

test('gruposDoHistorico: só os setores que saíram; as peças de cada um quando diferem', () => {
  const det = [{ setor_id: 1, tipo: 'tecido' }, { setor_id: 2, tipo: 'montagem' }, { setor_id: 3, tipo: 'perfis' }];
  const iguais = gruposDoHistorico(det, [{ setor: { id: 1 }, etiquetas: [{ peca_id: 1 }, { peca_id: 2 }] }, { setor: { id: 2 }, etiquetas: [{ peca_id: 2 }, { peca_id: 1 }] }]);
  assert.deepEqual(iguais, det.slice(0, 2), 'mesmas peças nos dois setores: a lista da linha basta');
  const dif = gruposDoHistorico(det, [{ setor: { id: 1 }, etiquetas: [{ peca_id: 1 }] }, { setor: { id: 3 }, etiquetas: [{ peca_id: 1 }, { peca_id: 2 }] }]);
  assert.deepEqual(dif, [{ setor_id: 1, tipo: 'tecido', pecas: [1] }, { setor_id: 3, tipo: 'perfis' }]);
});

test('coberturaDasEtiquetas: quantas peças de cada setor já têm etiqueta e se a pilha segue o plano', () => {
  const agora = { tecido: [{ id: 3 }, { id: 1 }, { id: 5 }, { id: 2 }, { id: 4 }], montagem: [1, 2, 3, 4, 5].map((id) => ({ id })) };
  const velho = assinaturaDaSequencia([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }]); // o corte de um plano anterior
  const setores = [{ id: 1, nome: 'Corte Tecido RL' }, { id: 2, nome: 'Montagem' }];
  const plano = (tecido) => ({ planos: [{ pedido: 'PED-1', versao: 2, ordem: { tecido, montagem: assinaturaDaSequencia(agora.montagem) } }] });
  // da MAIS NOVA para a mais antiga: a seleção de hoje (peças 1 e 2, ordem de agora) e a impressão completa antiga
  const linhas = [
    { quando: '2026-12-08 10:00', por_nome: 'Ana', pecas: [{ id: 1 }, { id: 2 }],
      detalhe: { completo: false, ...plano(assinaturaDaSequencia(agora.tecido)), grupos: [{ setor_id: 1, tipo: 'tecido', pedidos: [{ pedido: 'PED-1', tipo: 'tecido' }] }] } },
    { quando: '2026-12-01 09:00', por_nome: 'Bia', pecas: [1, 2, 3, 4, 5].map((id) => ({ id })),
      detalhe: { ...plano(velho), grupos: [{ setor_id: 1, tipo: 'tecido' }, { setor_id: 2, tipo: 'montagem' }] } },
  ];
  const c = coberturaDasEtiquetas(linhas, { codigo: 'PED-1', pecas: [1, 2, 3, 4, 5], agora, setores });
  assert.equal(c.vezes, 2); assert.equal(c.parciais, 1); assert.equal(c.por, 'Ana');
  const [corte, montagem] = c.setores;
  assert.equal(corte.pecas_impressas, 5); assert.equal(corte.completas, true);
  assert.equal(corte.em_dia, false, 'as peças 3, 4 e 5 do corte ainda são da ordem velha');
  assert.equal(montagem.em_dia, true);
  // reimprimindo as outras três na ordem de agora, a pilha do corte volta a seguir o plano
  const novas = [{ ...linhas[0], quando: '2026-12-08 11:00', pecas: [3, 4, 5].map((id) => ({ id })) }, ...linhas];
  assert.equal(coberturaDasEtiquetas(novas, { codigo: 'PED-1', pecas: [1, 2, 3, 4, 5], agora, setores }).setores[0].em_dia, true);
  // só a seleção: 2 de 5 peças no corte, nada na montagem
  const so = coberturaDasEtiquetas([linhas[0]], { codigo: 'PED-1', pecas: [1, 2, 3, 4, 5], agora, setores });
  assert.deepEqual(so.setores.map((s) => [s.setor, s.pecas_impressas, s.pecas_total, s.completas]), [['Corte Tecido RL', 2, 5, false]]);
  // linha antiga (sem setor nem detalhe): todos os setores ativos
  const antiga = coberturaDasEtiquetas([{ quando: 'x', pecas: [{ id: 1 }] }], { codigo: 'PED-1', pecas: [1, 2], setores: [...setores, { id: 3, nome: 'Velho', ativo: false }] });
  assert.deepEqual(antiga.setores.map((s) => [s.setor_id, s.pecas_impressas, s.em_dia]), [[1, 1, null], [2, 1, null]]);
  assert.deepEqual(coberturaDasEtiquetas([], { codigo: 'PED-1' }), { vezes: 0, parciais: 0, ultima: null, por: null, setores: [], desatualizadas: false });
});

test('roloDaPeca: o rolo do tecido de onde a peça sai (chave igual em todas as peças do rolo)', () => {
  const a = roloDaPeca({ tecido: 'SHEAR · OFF WHITE', rolo_m: 2.2, rolo_n: 3, faixa_n: 12, rolo_codigo: 'R-0005' });
  const b = roloDaPeca({ tecido: 'SHEAR · OFF WHITE', rolo_m: 2.2, rolo_n: 3, faixa_n: 13 });
  assert.equal(a.chave, b.chave);
  assert.equal(a.nome, 'SHEAR · OFF WHITE · 2,20 m · rolo 3 (R-0005)');
  assert.equal(roloDaPeca({ tecido: 'X', rolo_m: 3, rolo_n: 1, rolo_comprar: true }).nome, 'X · 3,00 m · rolo 1 (a comprar)');
  assert.equal(roloDaPeca({ fora: true }).fora, true);
  assert.equal(roloDaPeca({ sem_posicao: true }), null);
  assert.equal(roloDaPeca(null), null);
});

test('tela: as opções dos filtros (ordem natural, contagem) e a escolha das peças', () => {
  const ops = SEL.opcoes(previa());
  assert.equal(ops.total, 5);
  assert.deepEqual(ops.partes.map((o) => [o.nome, o.n]), [['PARTE 1', 2], ['PARTE 2', 1], ['PARTE 10', 2]], 'PARTE 2 antes da PARTE 10');
  assert.deepEqual(ops.ambientes.map((o) => o.nome), ['Diretoria', 'Recepção', 'Sala de reunião']);
  assert.deepEqual(ops.rolos.map((o) => [o.nome, o.n]), [['SHEAR · OFF WHITE · 2.2 m · rolo 1', 2], ['SHEAR · OFF WHITE · 2.2 m · rolo 2', 2], ['fora dos rolos — cortada à parte', 1]]);
  assert.deepEqual(ops.itens.map((o) => [o.nome, o.n]), [['Item 1 — Cortina Rolô', 2], ['Item 2 — Cortina Rolô', 1], ['Item 3 — Cortina Rolô', 2]]);
  const so = (f) => [...SEL.selecionadas(previa(), { ...SEL.filtroVazio(), ...f })].sort((a, b) => a - b);
  assert.deepEqual(so({}), [1, 2, 3, 4, 5]);
  assert.deepEqual(so({ parte: ops.partes[2].valor }), [4, 5]);
  assert.deepEqual(so({ rolo: ops.rolos[1].valor }), [3, 4]);
  assert.deepEqual(so({ parte: ops.partes[2].valor, rolo: ops.rolos[1].valor }), [4], 'os filtros valem juntos');
  assert.deepEqual(so({ ambiente: ops.ambientes[1].valor }), [1, 2]);
  assert.deepEqual(so({ busca: 'pp10-3' }), [3], 'código da peça = aquela peça');
  assert.deepEqual(so({ busca: 'PP10-1, PP10-4' }), [1, 4]);
  assert.deepEqual(so({ busca: 'recepcao' }), [1, 2], 'sem acento e sem maiúsculas');
  assert.deepEqual(so({ busca: 'nada disso' }), []);
});

test('tela: cada lista só traz o que combina com os outros filtros (a busca não restringe)', () => {
  const todas = SEL.opcoes(previa());
  const p10 = todas.partes.find((o) => o.nome === 'PARTE 10').valor;
  const ops = SEL.opcoes(previa(), { ...SEL.filtroVazio(), parte: p10, busca: 'nada disso' });
  assert.equal(ops.total, 5, 'o total é sempre o pedido inteiro');
  assert.deepEqual(ops.partes.map((o) => [o.nome, o.n]), [['PARTE 1', 2], ['PARTE 2', 1], ['PARTE 10', 2]], 'a lista da parte não se restringe pela própria parte');
  assert.deepEqual(ops.ambientes.map((o) => [o.nome, o.n]), [['Diretoria', 2]]);
  assert.deepEqual(ops.rolos.map((o) => o.nome), ['SHEAR · OFF WHITE · 2.2 m · rolo 2', 'fora dos rolos — cortada à parte']);
  assert.deepEqual(ops.itens.map((o) => o.nome), ['Item 3 — Cortina Rolô']);
  // o ambiente escolhido que não existe na parte nova volta a "todos"; o que existe fica
  const amb = todas.ambientes.find((o) => o.nome === 'Recepção').valor;
  assert.equal(SEL.limpar({ parte: p10, ambiente: amb }, SEL.opcoes(previa(), { ...SEL.filtroVazio(), parte: p10, ambiente: amb })).ambiente, '');
  const dir = todas.ambientes.find((o) => o.nome === 'Diretoria').valor;
  assert.equal(SEL.opcoes(previa(), { ...SEL.filtroVazio(), ambiente: amb }).partes.length, 3, 'a lista das partes não se restringe (trocar de parte é direto)');
  assert.equal(SEL.limpar({ parte: p10, ambiente: dir }, SEL.opcoes(previa(), { ...SEL.filtroVazio(), parte: p10, ambiente: dir })).ambiente, dir);
});

test('tela: "só as que ainda não têm etiqueta", a descrição e a escolha que não existe mais', () => {
  const p = previa();
  p.grupos[0].etiquetas.find((e) => e.peca_id === 3).impressa = 1;
  const f = { ...SEL.filtroVazio(), naoImpressas: true };
  assert.equal(SEL.ativo(f), true);
  assert.equal(SEL.ativo(SEL.filtroVazio()), false);
  const sel = SEL.selecionadas(p, f);
  assert.deepEqual(SEL.doGrupo(p.grupos[0], sel, f).map((e) => e.peca_id), [1, 5, 2, 4]);
  assert.deepEqual(SEL.doGrupo(p.grupos[1], sel, f).map((e) => e.peca_id), [1, 2, 3, 4, 5]);
  const ops = SEL.opcoes(p);
  assert.equal(SEL.descricao({ ...SEL.filtroVazio(), parte: ops.partes[0].valor, busca: 'x', naoImpressas: true }, ops), 'PARTE 1 · busca "x" · só as que ainda não têm etiqueta');
  assert.equal(SEL.descricao(SEL.filtroVazio(), ops), '');
  const limpo = SEL.limpar({ parte: 'PED-9|PARTE 1', rolo: ops.rolos[0].valor, busca: '  a ' }, ops);
  assert.equal(limpo.parte, ''); assert.equal(limpo.rolo, ops.rolos[0].valor); assert.equal(limpo.busca, 'a');
  // dois pedidos na prévia: o nome da opção leva o pedido
  const dois = previa();
  dois.grupos[1].etiquetas.push({ ...PECAS[0], peca_id: 9, pedido: 'PED-2', codigo: 'PP20-1' });
  assert.deepEqual(SEL.opcoes(dois).partes.map((o) => o.nome), ['PED-1 · PARTE 1', 'PED-1 · PARTE 2', 'PED-1 · PARTE 10', 'PED-2 · PARTE 1']);
});

// ─── 14/12/2026 — "só as peças que ainda não foram BAIXADAS neste setor" ─────────────────────────────────────────
// Pedido do cliente: "na impressão das etiquetas, imprimir somente as que não foram baixadas na produção dos planos de
// corte". Baixada = a etapa CONCLUÍDA no setor (`pcp_peca_etapas.fim`: a baixa do corte do lote ou a bipagem do fim).

/** a prévia com as baixas: [setor, peça] → baixada */
const comBaixas = (pares) => {
  const p = previa();
  for (const g of p.grupos) for (const e of g.etiquetas) e.baixada = pares.some(([s, id]) => s === g.setor.id && id === e.peca_id);
  return p;
};

test('baixas: "nao_baixadas" é verdadeiro ou falso; sem ele, a seleção é a de sempre', () => {
  for (const ruim of [{ pecas: [1], nao_baixadas: 'sim' }, { pecas: [1], nao_baixadas: 1 }, { pecas: [1], nao_baixadas: null }]) {
    assert.ok(lerSelecao(ruim).erro, `deveria recusar ${JSON.stringify(ruim)}`);
  }
  assert.equal(lerSelecao({ pecas: [1], nao_baixadas: true }).selecao.nao_baixadas, true);
  assert.equal(lerSelecao({ pecas: [1], nao_baixadas: false }).selecao.nao_baixadas, false);
  assert.equal(lerSelecao({ pecas: [1] }).selecao.nao_baixadas, false);
});

test('baixas: em cada setor sai só a peça que ainda não foi baixada NELE, com a posição de sempre', () => {
  // corte (setor 1): as peças 1, 3 e 2 já cortadas; montagem (setor 2): só a 2
  const p = comBaixas([[1, 1], [1, 3], [1, 2], [2, 2]]);
  const r = aplicarSelecao(p.grupos, { pecas: [1, 2, 3, 4, 5], nao_impressas: false, nao_baixadas: true });
  assert.deepEqual(r.grupos.map((g) => [g.setor.id, g.etiquetas.map((e) => e.peca_id)]), [[1, [5, 4]], [2, [1, 3, 4, 5]]]);
  assert.deepEqual(r.grupos[0].etiquetas.map((e) => `${e.seq}/${e.seq_total}`), ['3/5', '5/5'], 'a numeração é a da impressão completa');
  assert.deepEqual(r.ja_baixadas, [2], 'a 2 está baixada nos dois setores: não sai em nenhum');
  assert.deepEqual(r.ja_impressas, []);
  assert.deepEqual(r.pecas.sort((a, b) => a - b), [1, 3, 4, 5]);
  // num setor só (o corte): as 3 já cortadas ficam de fora
  const so = aplicarSelecao([p.grupos[0]], { pecas: [1, 2, 3, 4, 5], nao_baixadas: true });
  assert.deepEqual(so.grupos[0].etiquetas.map((e) => e.peca_id), [5, 4]);
  assert.deepEqual(so.ja_baixadas.sort((a, b) => a - b), [1, 2, 3]);
  // tudo baixado no setor = nada sai
  const tudo = aplicarSelecao([comBaixas([1, 2, 3, 4, 5].map((id) => [1, id])).grupos[0]], { pecas: [1, 2, 3, 4, 5], nao_baixadas: true });
  assert.equal(tudo.grupos.length, 0);
  assert.equal(tudo.ja_baixadas.length, 5);
});

test('baixas: SEM a caixa nada muda — a baixa é ignorada e a resposta tem as chaves de sempre', () => {
  const p = comBaixas([[1, 1], [1, 3], [2, 2]]);
  for (const sel of [{ pecas: [1, 2, 3, 4, 5], nao_impressas: false }, { pecas: [1, 2, 3, 4, 5], nao_impressas: false, nao_baixadas: false }]) {
    const r = aplicarSelecao(p.grupos, sel);
    assert.deepEqual(Object.keys(r), ['grupos', 'pecas', 'fora', 'ja_impressas']);
    assert.deepEqual(r.grupos.map((g) => g.etiquetas.map((e) => e.peca_id)), [[3, 1, 5, 2, 4], [1, 2, 3, 4, 5]]);
  }
});

test('baixas: vale junto com "só as que ainda não têm etiqueta" (cada peça num motivo só)', () => {
  const p = comBaixas([[1, 1], [2, 2]]);
  p.grupos[0].etiquetas.find((e) => e.peca_id === 3).impressa = 1;   // a 3 já tem etiqueta no corte
  p.grupos[1].etiquetas.find((e) => e.peca_id === 3).impressa = 1;   // e na montagem
  p.grupos[0].etiquetas.find((e) => e.peca_id === 2).impressa = 1;   // a 2: etiqueta no corte, baixada na montagem
  const r = aplicarSelecao(p.grupos, { pecas: [1, 2, 3], nao_impressas: true, nao_baixadas: true });
  assert.deepEqual(r.grupos.map((g) => [g.setor.id, g.etiquetas.map((e) => e.peca_id)]), [[2, [1]]]);
  assert.deepEqual(r.ja_impressas, [3], 'só por já ter etiqueta');
  assert.deepEqual(r.ja_baixadas, [2], 'em algum setor, por já ter sido baixada');
});

test('baixas: baixasPorPeca / foiBaixada — a etapa concluída, por peça e setor', () => {
  const b = baixasPorPeca([{ peca_id: '10', setor_id: '5' }, { peca_id: 10, setor_id: 1 }, { peca_id: 11, setor_id: 5 }, { peca_id: null, setor_id: 5 }]);
  assert.equal(foiBaixada(b, 10, 5), true); assert.equal(foiBaixada(b, '10', '1'), true);
  assert.equal(foiBaixada(b, 10, 2), false); assert.equal(foiBaixada(b, 11, 1), false);
  assert.equal(foiBaixada(b, 99, 5), false); assert.equal(foiBaixada(null, 10, 5), false);
  assert.equal(b.size, 2);
});

test('baixas: tela — a caixa nova, o que cada setor imprime, a descrição e o filtro vazio', () => {
  const p = comBaixas([[1, 1], [1, 3], [2, 2]]);
  const vazio = SEL.filtroVazio();
  assert.equal(vazio.naoBaixadas, false);
  assert.equal(SEL.ativo(vazio), false);
  const f = { ...vazio, naoBaixadas: true };
  assert.equal(SEL.ativo(f), true, 'só a caixa já é uma seleção (o setor inteiro menos as baixadas)');
  const sel = SEL.selecionadas(p, f);
  assert.equal(sel.size, 5, 'a caixa é de cada SETOR, não tira peça da escolha');
  assert.deepEqual(SEL.doGrupo(p.grupos[0], sel, f).map((e) => e.peca_id), [5, 2, 4]);
  assert.deepEqual(SEL.doGrupo(p.grupos[1], sel, f).map((e) => e.peca_id), [1, 3, 4, 5]);
  assert.deepEqual(SEL.doGrupo(p.grupos[0], sel, vazio).map((e) => e.peca_id), [3, 1, 5, 2, 4], 'sem a caixa, todas');
  const ops = SEL.opcoes(p);
  assert.equal(SEL.descricao(f, ops), 'só as que ainda não foram baixadas no setor');
  assert.equal(SEL.descricao({ ...f, naoImpressas: true, parte: ops.partes[0].valor }, ops), 'PARTE 1 · só as que ainda não têm etiqueta · só as que ainda não foram baixadas no setor');
  assert.equal(SEL.limpar({ naoBaixadas: 'sim' }, ops).naoBaixadas, false);
  assert.equal(SEL.limpar({ naoBaixadas: true }, ops).naoBaixadas, true);
});
