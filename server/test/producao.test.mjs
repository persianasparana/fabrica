/**
 * PRODUÇÃO POR ETAPAS do pedido (27/11/2026) — sem banco, sem rede.
 * `producao.js` junta a fila do PCP, o plano de corte por peça e a lista de materiais do Núcleo nos
 * documentos separados que o cliente pediu: corte do TECIDO (pedido inteiro, por largura de rolo → rolo →
 * faixa), corte dos PERFIS (pedido inteiro, por perfil, com o plano de barras) e MONTAGEM (por parte),
 * mais o quadro das partes e a lista de compra. A peça tem a mesma identificação nos três.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { producaoCfg } from '../src/estrutura-peca.js';
import {
  ordenarNomes, SEM_PARTE, PEDIDO_INTEIRO, parteDoItem, comodoDoItem, pedidoPorPartes, resumoDasPartes,
  nomeEVezes, encaixarBarras, compraEmRolos, montarProducao,
  folgasDoLote, travadoDoPlano, andamentoDasPecas,
} from '../src/producao.js';
import { baixaDoCorte, marcasDaBaixa, lerMarcasDaBaixa, cortadasPelasEtapas } from '../src/corte-feito.js';
import { retratoDoPlano, diferencasDoPlano } from '../src/plano-emitido.js';

// ── fixtures ───────────────────────────────────────────────────────────────────
const SETORES = [{ id: 1, nome: 'Corte', ordem: 10 }, { id: 2, nome: 'Montagem', ordem: 20 }, { id: 4, nome: 'Embalagem', ordem: 40 }];

const ITENS = [
  { id: 10, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: 'Sala - 01', grupo_pedido: 'PARTE 2', observacoes: 'lado esquerdo', atributos: { acabamento: 'Com bandô' }, qnt: 2 },
  { id: 11, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', ambiente: 'PARTE 10', grupo_pedido: 'PARTE 10', qnt: 1 },
  { id: 12, produto: 'Romana', colecao: 'LINHO', cor_tecido: 'CRU', ambiente: 'Cozinha', grupo_pedido: null, qnt: 1 },
  { id: 13, produto: 'Toldo', ambiente: null, grupo_pedido: null, qnt: 1 },
];
const T = '2026-11-27T10:00:00Z';
const PECAS = [
  { id: 101, item_id: 10, numero: 2, cod_barras: 'PP10-2', largura: 120, altura: 100, conclusao: '2026-11-27', gaveta_id: null, etapas: [{ setor_id: 1, inicio: T, fim: T }, { setor_id: 2, inicio: T, fim: null }] },
  { id: 100, item_id: 10, numero: 1, cod_barras: 'PP10-1', largura: 120, altura: 100, conclusao: '2026-11-27', gaveta_id: 5, etapas: [{ setor_id: 1, inicio: T, fim: T }, { setor_id: 2, inicio: T, fim: T }] },
  { id: 102, item_id: 11, numero: 1, cod_barras: 'PP11-1', largura: 200, altura: 150, conclusao: null, gaveta_id: null },
  { id: 103, item_id: 12, numero: 1, cod_barras: null, largura: 90, altura: 140, conclusao: null, gaveta_id: null },
  { id: 104, item_id: 13, numero: 1, cod_barras: 'PP13-1', largura: 300, altura: 200, conclusao: null, gaveta_id: null },
];

/** as linhas do plano de corte de uma rolô (cm), como o Núcleo devolve */
const linhasRolo = (L, H, alturaDoTecido, regra) => [
  { comp: 'Tubo 32mm', medida: L - 2.8, base: 'L', delta: -2.8 },
  { comp: 'Perfil lateral (×2)', medida: H - 5, base: 'H', delta: -5 },
  { comp: 'Tecido largura', medida: L - 3, base: 'L', delta: -3 },
  { comp: 'Tecido altura', medida: alturaDoTecido, base: regra ? '2H' : 'H', delta: 15, ...(regra ? { regra } : {}) },
  { comp: 'Corrente', medida: null, formula: '2*H' },
];
const pecaDoPlano = (id, L, H, alturaDoTecido, regra, modo = 'manual') => ({
  peca_id: id, produto_nome: 'Rolô Soft Sheer 32mm', variante: 'soft_sheer', tubo_efetivo: 32, modo,
  plano: { nome: 'Soft Sheer', linhas: linhasRolo(L, H, alturaDoTecido, regra) }, aviso: null,
});
const PLANO = {
  ambientes: [
    { ambiente: 'PARTE 2', pecas: [pecaDoPlano(100, 120, 100, 215, 'sheer_dobro'), pecaDoPlano(101, 120, 100, 215, 'sheer_dobro')] },
    // Núcleo anterior à v14.101: a altura do tecido sheer ainda vem "altura + 15"
    { ambiente: 'PARTE 10', pecas: [pecaDoPlano(102, 200, 150, 165, null, 'motor')] },
    { ambiente: 'Cozinha', pecas: [{ peca_id: 103, produto_nome: 'Romana', plano: null, aviso: 'Sem plano de corte cadastrado' }] },
  ],
  avisos: ['Peça nº 1 (Romana): Sem plano de corte cadastrado'],
};

const materiaisRolo = (parafusos) => [
  { tipo: 'componente', sku: 'tubo32', descricao: 'TUBO 32', un: 'M', qtd: 1.172 },
  { tipo: 'componente', sku: 'paraf', descricao: 'PARAFUSO', un: 'PÇ', qtd: parafusos },
  { tipo: 'tecido', sku: 't1', descricao: 'SHEER X 2,20', un: 'M', qtd: 2.15 },
];
const planoTecido = (comRolos) => ({
  pedido: 'PED-1', colecao: 'SHEER X', cor: 'OFF', pecas: 3,
  ambientes: [
    { ambiente: 'Sala', largura_rolo: 2.2, pecas: 2, origem: 'peca', blocos: ['PARTE 2'] },
    { ambiente: 'PARTE 10', largura_rolo: 2.9, pecas: 1, origem: 'ambiente', blocos: ['PARTE 10'] },
  ],
  ambientes_parecidos: [],
  larguras: [
    { largura_rolo: 2.9, tecido_sku: 't2', comprimento: 3.15, pecas: 1, ambientes: ['PARTE 10'], ...(comRolos ? { metros_bobina: 30, metros_bobina_origem: 'padrao', bobinas: 1, ponta_m: 26.85 } : {}) },
    { largura_rolo: 2.2, tecido_sku: 't1', comprimento: 4.3, pecas: 2, ambientes: ['Sala'], ...(comRolos ? { metros_bobina: 3, metros_bobina_origem: 'cadastro', bobinas: 2, ponta_m: 1.7 } : {}) },
  ],
  rolos: [
    {
      largura_rolo: 2.9, comprimento: 3.15, ...(comRolos ? { metros_bobina: 30, metros_bobina_origem: 'padrao', bobinas: [{ n: 1, faixas: 1, metros: 3.15, ponta: 26.85 }] } : {}),
      shelves: [{ comprimento: 3.15, ...(comRolos ? { bobina: 1 } : {}), pecas: [{ ref: '11:102', largura: 2.1, altura: 3.15, rotacionado: false, ambiente: 'PARTE 10', comodo: 'PARTE 10' }] }],
    },
    {
      largura_rolo: 2.2, comprimento: 4.3, ...(comRolos ? { metros_bobina: 3, metros_bobina_origem: 'cadastro', bobinas: [{ n: 1, faixas: 1, metros: 2.15, ponta: 0.85 }, { n: 2, faixas: 1, metros: 2.15, ponta: 0.85 }] } : {}),
      shelves: [
        { comprimento: 2.15, ...(comRolos ? { bobina: 1 } : {}), pecas: [{ ref: '10:100', largura: 1.3, altura: 2.15, rotacionado: false }] },
        { comprimento: 2.15, ...(comRolos ? { bobina: 2 } : {}), pecas: [{ ref: '10:101', largura: 1.3, altura: 2.15, rotacionado: false }] },
      ],
    },
  ],
  fora_do_rolo: [],
});
const lista = (comRolos = true) => ({
  habilitado: true,
  avisos: ['aviso da lista de materiais'],
  data: {
    pecas: [
      { ref: '10:100', ok: true, colecao: 'SHEER X', cor: 'OFF', largura_rolo: 2.2, tecido_m: 2.15, materiais: materiaisRolo(4) },
      { ref: '10:101', ok: true, colecao: 'SHEER X', cor: 'OFF', largura_rolo: 2.2, tecido_m: 2.15, materiais: materiaisRolo(4) },
      { ref: '11:102', ok: true, colecao: 'SHEER X', cor: 'OFF', largura_rolo: 2.9, tecido_m: 3.15, materiais: [{ tipo: 'componente', sku: 'paraf', descricao: 'PARAFUSO', un: 'PÇ', qtd: 6 }] },
      { ref: '12:103', ok: true, colecao: 'LINHO', cor: 'CRU', largura_rolo: 2, tecido_m: 1.6, materiais: [{ tipo: 'componente', sku: 'vareta', descricao: 'VARETA', un: 'M', qtd: 3.6 }, { tipo: 'tecido', sku: 't9', descricao: 'LINHO 2,00', un: 'M', qtd: 1.6 }] },
      { ref: '13:104', ok: false, error: 'produto_nao_encontrado', motivo: 'Produto não encontrado no Núcleo', materiais: [] },
    ],
    perfis: [
      { componente: 'Tubo 32mm', barra_m: 5.8, barra_origem: 'cadastro', barras: 1 },
      { componente: 'Perfil lateral', barra_m: 6, barra_origem: 'padrao', barras: 9 },
    ],
    plano_tecido: [planoTecido(comRolos)],
  },
});

// a fixture é tratada como pedido POR PARTES (como se o PCP tivesse forçado); a regra automática tem os seus testes
const montar = (extra = {}) => montarProducao({ pedido: 'PED-1', itens: ITENS, pecas: PECAS, plano: PLANO, lista: lista(), setores: SETORES, porPartes: true, ...extra });
const pecaDe = (d, id) => d.pecas.find((p) => p.id === id);

// ── nomes ──────────────────────────────────────────────────────────────────────
test('ordenarNomes: PARTE 2 antes de PARTE 10; o que não tem nome fica por último', () => {
  assert.deepEqual(ordenarNomes(['PARTE 10', SEM_PARTE, 'parte 2', 'Cozinha', '', 'PARTE 1']), ['Cozinha', 'PARTE 1', 'parte 2', 'PARTE 10', SEM_PARTE, '']);
});

test('parte = o grupo do pedido; sem grupo, o ambiente; sem nada, "(sem ambiente)"', () => {
  assert.equal(parteDoItem({ grupo_pedido: ' PARTE 3 ', ambiente: 'Sala' }), 'PARTE 3');
  assert.equal(parteDoItem({ grupo_pedido: null, ambiente: 'Sala' }), 'Sala');
  assert.equal(parteDoItem({}), SEM_PARTE);
  assert.equal(parteDoItem(null), SEM_PARTE);
});

test('cômodo = o ambiente escrito na peça, só quando não é o próprio nome da parte', () => {
  assert.equal(comodoDoItem({ grupo_pedido: 'PARTE 3', ambiente: 'Sala - 01' }), 'Sala - 01');
  assert.equal(comodoDoItem({ grupo_pedido: 'PARTE 3', ambiente: 'parte 3' }), null);
  assert.equal(comodoDoItem({ grupo_pedido: null, ambiente: 'Sala' }), null);
  assert.equal(comodoDoItem({ grupo_pedido: 'PARTE 3', ambiente: '' }), null);
});

// ── pedido por partes × pedido comum ───────────────────────────────────────────
test('por partes (automático): dois grupos ou mais E o cômodo escrito em pelo menos metade das peças', () => {
  // o pedido do relato: blocos "PARTE n" e o cômodo na peça
  const porPartes = [
    { id: 1, grupo_pedido: 'PARTE 1', ambiente: 'Recepção - 01', qnt: 3 },
    { id: 2, grupo_pedido: 'PARTE 1', ambiente: 'Sala de Jogos', qnt: 2 },
    { id: 3, grupo_pedido: 'PARTE 2', ambiente: 'PARTE 2', qnt: 1 },
  ];
  assert.deepEqual(pedidoPorPartes(porPartes), { ativo: true, automatico: true, forcado: null });
  // pedido comum: o bloco É o cômodo
  const comum = [
    { id: 1, grupo_pedido: 'Sala', ambiente: 'Sala', qnt: 2 },
    { id: 2, grupo_pedido: 'Quarto', ambiente: 'Quarto', qnt: 1 },
    { id: 3, grupo_pedido: 'Cozinha', ambiente: 'Cozinha - janela da pia', qnt: 1 },
  ];
  assert.deepEqual(pedidoPorPartes(comum), { ativo: false, automatico: false, forcado: null });
  // um grupo só não é "por partes", mesmo com o cômodo escrito
  assert.equal(pedidoPorPartes([{ id: 1, grupo_pedido: 'Casa', ambiente: 'Sala', qnt: 4 }]).ativo, false);
  // sem grupo (pedido liberado antes de o grupo existir) e sem nada
  assert.equal(pedidoPorPartes([{ id: 1, grupo_pedido: null, ambiente: 'Sala', qnt: 1 }, { id: 2, grupo_pedido: null, ambiente: 'Quarto', qnt: 1 }]).ativo, false);
  assert.equal(pedidoPorPartes([]).ativo, false);
  assert.equal(pedidoPorPartes(null).ativo, false);
});

test('por partes: cada item pesa pelo nº de peças dele (as peças da fila, quando informadas)', () => {
  const itens = [
    { id: 1, grupo_pedido: 'PARTE 1', ambiente: 'Recepção', qnt: 1 },
    { id: 2, grupo_pedido: 'PARTE 2', ambiente: 'PARTE 2', qnt: 1 },
  ];
  assert.equal(pedidoPorPartes(itens).ativo, true, 'metade das peças com o cômodo escrito');
  const pecas = [{ item_id: 1 }, { item_id: 2 }, { item_id: 2 }, { item_id: 2 }];
  assert.equal(pedidoPorPartes(itens, pecas).ativo, false, '1 de 4 peças não chega à metade');
  // `pecas` do item (integração) vale no lugar de qnt
  assert.equal(pedidoPorPartes([{ ...itens[0], pecas: 5 }, { ...itens[1], pecas: 1 }]).ativo, true);
});

test('por partes: o que o PCP forçou vence o automático, e o automático continua informado', () => {
  const comum = [{ id: 1, grupo_pedido: 'Sala', ambiente: 'Sala' }, { id: 2, grupo_pedido: 'Quarto', ambiente: 'Quarto' }];
  assert.deepEqual(pedidoPorPartes(comum, null, true), { ativo: true, automatico: false, forcado: true });
  const porPartes = [{ id: 1, grupo_pedido: 'PARTE 1', ambiente: 'Sala' }, { id: 2, grupo_pedido: 'PARTE 2', ambiente: 'Copa' }];
  assert.deepEqual(pedidoPorPartes(porPartes, null, false), { ativo: false, automatico: true, forcado: false });
  assert.deepEqual(pedidoPorPartes(porPartes, null, 'sim'), { ativo: true, automatico: true, forcado: null }, 'valor estranho = automático');
});

test('pedido comum: a parte é o pedido inteiro e o cômodo é o ambiente do item', () => {
  assert.equal(parteDoItem({ grupo_pedido: 'Sala', ambiente: 'Sala' }, false), PEDIDO_INTEIRO);
  assert.equal(comodoDoItem({ grupo_pedido: 'Sala', ambiente: 'Sala' }, false), 'Sala');
  assert.equal(comodoDoItem({ grupo_pedido: 'Sala', ambiente: 'Sala - janela 1' }, false), 'Sala - janela 1');
  assert.equal(comodoDoItem({ grupo_pedido: 'Sala', ambiente: null }, false), 'Sala');
  assert.equal(comodoDoItem({}, false), null);
});

test('pedido comum nos documentos: UMA parte, os ambientes como cômodos, nada de "pronta" por cômodo', () => {
  const itens = [
    { id: 10, produto: 'Cortina Rolô', grupo_pedido: 'Sala', ambiente: 'Sala', qnt: 2 },
    { id: 11, produto: 'Cortina Rolô', grupo_pedido: 'Quarto', ambiente: 'Quarto', qnt: 1 },
  ];
  const pecas = [
    { id: 100, item_id: 10, numero: 1, cod_barras: 'PP10-1', largura: 120, altura: 100, conclusao: '2026-11-27', gaveta_id: null },
    { id: 101, item_id: 10, numero: 2, cod_barras: 'PP10-2', largura: 120, altura: 100, conclusao: '2026-11-27', gaveta_id: null },
    { id: 102, item_id: 11, numero: 1, cod_barras: 'PP11-1', largura: 200, altura: 150, conclusao: null, gaveta_id: null },
  ];
  const d = montarProducao({ pedido: 'PED-2', itens, pecas, plano: null, lista: null, setores: SETORES });
  assert.deepEqual(d.por_partes, { ativo: false, automatico: false, forcado: null });
  assert.deepEqual(d.partes.map((p) => [p.parte, p.pecas]), [[PEDIDO_INTEIRO, 3]]);
  assert.deepEqual(d.partes[0].comodos, [{ comodo: 'Sala', pecas: [100, 101] }, { comodo: 'Quarto', pecas: [102] }]);
  assert.deepEqual([d.resumo.partes, d.resumo.partes_prontas, d.partes[0].andamento.pronta], [1, 0, false], 'a Sala inteira embalada não fecha nada: falta o Quarto');
  assert.deepEqual(d.pecas.map((p) => [p.parte, p.comodo]), [[PEDIDO_INTEIRO, 'Sala'], [PEDIDO_INTEIRO, 'Sala'], [PEDIDO_INTEIRO, 'Quarto']]);
  // o PCP força "por partes": os blocos viram as partes
  const f = montarProducao({ pedido: 'PED-2', itens, pecas, plano: null, lista: null, setores: SETORES, porPartes: true });
  assert.deepEqual(f.partes.map((p) => [p.parte, p.pecas, p.andamento.pronta]), [['Quarto', 1, false], ['Sala', 2, true]]);
  assert.deepEqual(f.por_partes, { ativo: true, automatico: false, forcado: true });
});

test('resumo das partes para a integração: só no pedido por partes; a parte fecha com TODAS as peças', () => {
  const itens = [
    { id: 1, grupo_pedido: 'PARTE 2', ambiente: 'Recepção', pecas: 3, concluidas: 3, guardadas: 3 },
    { id: 2, grupo_pedido: 'PARTE 10', ambiente: 'Copa', pecas: 2, concluidas: 2, guardadas: 1 },
    { id: 3, grupo_pedido: 'PARTE 10', ambiente: 'Sala', pecas: 1, concluidas: 0, guardadas: 0 },
  ];
  assert.deepEqual(resumoDasPartes(itens), {
    por_partes: true,
    partes: [
      { parte: 'PARTE 2', total_pecas: 3, pecas_concluidas: 3, pecas_guardadas: 3, concluida: true, na_expedicao: true },
      { parte: 'PARTE 10', total_pecas: 3, pecas_concluidas: 2, pecas_guardadas: 1, concluida: false, na_expedicao: false },
    ],
  });
  assert.deepEqual(resumoDasPartes(itens, false), { por_partes: false, partes: [] }, 'o PCP disse que é um pedido só');
  const comum = [{ id: 1, grupo_pedido: 'Sala', ambiente: 'Sala', pecas: 2, concluidas: 2, guardadas: 0 }, { id: 2, grupo_pedido: 'Quarto', ambiente: 'Quarto', pecas: 1, concluidas: 0, guardadas: 0 }];
  assert.deepEqual(resumoDasPartes(comum), { por_partes: false, partes: [] });
  assert.equal(resumoDasPartes(comum, true).partes.length, 2);
});

test('nomeEVezes lê o "(×2)" do rótulo do corte', () => {
  assert.deepEqual(nomeEVezes('Perfil lateral (×2)'), { nome: 'Perfil lateral', vezes: 2 });
  assert.deepEqual(nomeEVezes('Guia (x 3)'), { nome: 'Guia', vezes: 3 });
  assert.deepEqual(nomeEVezes('Tubo 32mm'), { nome: 'Tubo 32mm', vezes: 1 });
});

// ── barras ─────────────────────────────────────────────────────────────────────
/** a conta de barras do Núcleo (`motor.empacotarBarras`, v14.103 — com a folga do ponto flutuante), copiada para servir de referência */
function barrasDoNucleo(cortes, barraCm) {
  const a = barraCm || 600;
  const lista = (cortes || []).map(Number).filter((x) => x > 0);
  const sobras = [];
  const FOLGA_BARRA = 1e-6; const r4 = (v) => Math.round(v * 1e4) / 1e4;
  lista.filter((l) => l <= a).sort((x, y) => y - x).forEach((l) => {
    const i = sobras.findIndex((s) => s >= l - FOLGA_BARRA);
    if (i >= 0) sobras[i] = r4(Math.max(0, sobras[i] - l)); else sobras.push(r4(a - l));
  });
  lista.filter((l) => l > a).forEach((l) => {
    let resto = l;
    while (resto > a) { sobras.push(0); resto = r4(resto - a); }
    const i = sobras.findIndex((s) => s >= resto - FOLGA_BARRA);
    if (i >= 0) sobras[i] = r4(Math.max(0, sobras[i] - resto)); else sobras.push(r4(a - resto));
  });
  return { nBarras: sobras.length, sobraCm: sobras.reduce((s, x) => s + x, 0), metrosCm: lista.reduce((s, x) => s + x, 0) };
}
/** a MESMA conta em décimos de cm inteiros (sem ponto flutuante): é a resposta certa */
function barrasExatas(cortes, barraCm) {
  const A = Math.round(barraCm * 10);
  const l = cortes.map((x) => Math.round(x * 10)).filter((x) => x > 0);
  const sob = [];
  l.filter((x) => x <= A).sort((x, y) => y - x).forEach((x) => { const i = sob.findIndex((q) => q >= x); if (i >= 0) sob[i] -= x; else sob.push(A - x); });
  l.filter((x) => x > A).forEach((x) => { let r = x; while (r > A) { sob.push(0); r -= A; } const i = sob.findIndex((q) => q >= r); if (i >= 0) sob[i] -= r; else sob.push(A - r); });
  return sob.length;
}

test('encaixarBarras: do maior para o menor, na primeira barra em que cabe', () => {
  const e = encaixarBarras([{ cm: 200, id: 4 }, { cm: 400, id: 1 }, { cm: 300, id: 2 }, { cm: 300, id: 3 }, { cm: 0, id: 9 }, { cm: -5, id: 9 }], 600);
  assert.equal(e.n_barras, 2);
  assert.deepEqual(e.barras.map((b) => b.cortes.map((c) => c.id)), [[1, 4], [2, 3]]);
  assert.deepEqual(e.barras.map((b) => [b.n, b.usado_cm, b.sobra_cm]), [[1, 600, 0], [2, 600, 0]]);
  assert.equal(e.metros_cm, 1200);
  assert.equal(e.sobra_cm, 0);
});

test('encaixarBarras: corte maior que a barra ocupa barras inteiras (emenda) e o resto entra onde couber', () => {
  const e = encaixarBarras([{ cm: 1500, id: 1 }, { cm: 250, id: 2 }], 600);
  assert.equal(e.n_barras, 3);
  // a barra 1 é a do corte que cabe; as duas seguintes são inteiras do corte grande; o resto (300) volta para a 1
  assert.deepEqual(e.barras.map((b) => b.cortes.map((c) => [c.id, c.emenda || 0, c.cm_na_barra || c.cm])), [[[2, 0, 250], [1, 3, 300]], [[1, 1, 600]], [[1, 2, 600]]]);
  assert.equal(e.barras[0].sobra_cm, 50);
});

test('encaixarBarras: cortes que FECHAM a barra exatamente não abrem uma barra a mais (ponto flutuante)', () => {
  // 180,1 + 180,1 + 179,8 + 60 = 600,0: a sobra em ponto flutuante virava 59,99999999999997 e o corte de 60 ia para outra barra
  const e = encaixarBarras([{ cm: 180.1 }, { cm: 180.1 }, { cm: 179.8 }, { cm: 60 }], 600);
  assert.equal(e.n_barras, 1); assert.equal(e.sobra_cm, 0);
  // com a perda da serra a conta também fecha: 3 × (199,7 + 0,3) = 600 → cabem os três
  assert.equal(encaixarBarras([{ cm: 199.7 }, { cm: 199.7 }, { cm: 199.7 }], 600, { serraCm: 0.3 }).n_barras, 1);
});

test('encaixarBarras: barra inválida vale 6 m; lista vazia não quebra', () => {
  assert.equal(encaixarBarras([{ cm: 350 }, { cm: 350 }], 0).n_barras, 2);
  assert.deepEqual(encaixarBarras([], 600), { barras: [], n_barras: 0, sobra_cm: 0, metros_cm: 0, util_cm: 600, ponta_cm: 0 });
  assert.equal(encaixarBarras(null, 600).n_barras, 0);
});

test('encaixarBarras conta as MESMAS barras que o Núcleo (é ele que diz quantas comprar)', () => {
  // gerador determinístico — nada de Math.random num teste
  let semente = 20261127;
  const prox = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  for (let caso = 0; caso < 300; caso += 1) {
    const barra = [580, 600, 300][caso % 3];
    const n = 1 + Math.floor(prox() * 60);
    const cortes = Array.from({ length: n }, () => Math.round((20 + prox() * (caso % 7 === 0 ? 900 : 320)) * 10) / 10);
    const meu = encaixarBarras(cortes.map((cm, i) => ({ cm, id: i })), barra);
    const ref = barrasDoNucleo(cortes, barra);
    assert.equal(meu.n_barras, ref.nBarras, `caso ${caso}: barras`);
    assert.equal(meu.n_barras, barrasExatas(cortes, barra), `caso ${caso}: barras × a conta exata (sem ponto flutuante)`);
    assert.ok(Math.abs(meu.sobra_cm - ref.sobraCm) < 0.2, `caso ${caso}: sobra`);
    // nenhum corte se perde e nenhuma barra passa do comprimento
    const noPlano = meu.barras.reduce((s, b) => s + b.cortes.reduce((t, c) => t + (c.cm_na_barra != null ? c.cm_na_barra : c.cm), 0), 0);
    assert.ok(Math.abs(noPlano - ref.metrosCm) < 0.2, `caso ${caso}: metros`);
    for (const b of meu.barras) assert.ok(b.usado_cm <= barra + 0.05, `caso ${caso}: barra ${b.n} passa do comprimento`);
  }
});

// ── o documento ────────────────────────────────────────────────────────────────
test('a peça tem a mesma identificação nos três documentos', () => {
  const d = montar();
  assert.deepEqual(d.pecas.map((p) => p.id), [100, 101, 102, 103, 104], 'ordem: item, número da peça');
  const p = pecaDe(d, 100);
  assert.equal(p.etiqueta, 'PP10-1');
  assert.equal(p.item_seq, 1);
  assert.equal(p.numero, 1);
  assert.equal(p.parte, 'PARTE 2');
  assert.equal(p.comodo, 'Sala - 01');
  assert.equal(p.produto, 'Cortina Rolô');
  assert.equal(p.produto_nome, 'Rolô Soft Sheer 32mm');
  assert.equal(p.tubo, 32);
  assert.equal(p.acabamento, 'Com bandô');
  assert.equal(p.cor_perfil, 'Branco');
  assert.equal(p.observacoes, 'lado esquerdo');
  assert.deepEqual([p.largura_cm, p.altura_cm], [120, 100]);
  assert.equal(pecaDe(d, 103).etiqueta, null, 'peça sem etiqueta: a página mostra item · peça');
  assert.equal(pecaDe(d, 102).comodo, null, 'texto da peça igual ao nome da parte não é cômodo');
  assert.equal(pecaDe(d, 104).parte, SEM_PARTE);
  // nada de material nem de etapa por peça na resposta (ficam nos agregados)
  for (const x of d.pecas) { assert.equal('materiais' in x, false); assert.equal('etapas' in x, false); }
});

test('corte do tecido: pedido inteiro, por largura de rolo → rolo → faixa, com a peça de cada faixa', () => {
  const d = montar();
  assert.equal(d.tecido.length, 1);
  const t = d.tecido[0];
  assert.deepEqual([t.colecao, t.cor, t.metros, t.n_rolos], ['SHEER X', 'OFF', 7.45, 3]);
  assert.deepEqual(t.larguras.map((l) => l.largura_rolo), [2.2, 2.9], 'da largura menor para a maior');
  const l22 = t.larguras[0];
  assert.deepEqual([l22.metros, l22.n_rolos, l22.metros_rolo, l22.metros_rolo_origem, l22.ponta_m, l22.faixas, l22.pecas, l22.rolo_a_rolo], [4.3, 2, 3, 'cadastro', 1.7, 2, 2, true]);
  assert.deepEqual(l22.rolos.map((r) => [r.n, r.usado_m, r.ponta_m, r.faixas.map((f) => [f.n, f.comprimento_m, f.pecas.map((x) => x.id)])]),
    [[1, 2.15, 0.85, [[1, 2.15, [100]]]], [2, 2.15, 0.85, [[2, 2.15, [101]]]]]);
  // a peça sabe de qual rolo e de qual faixa sai — é o que a Montagem imprime
  assert.deepEqual([pecaDe(d, 101).tecido.rolo_m, pecaDe(d, 101).tecido.rolo_n, pecaDe(d, 101).tecido.rolos_da_largura, pecaDe(d, 101).tecido.faixa_n], [2.2, 2, 2, 2]);
  assert.deepEqual(t.comodos.map((c) => [c.comodo, c.largura_rolo, c.partes]), [['Sala', 2.2, ['PARTE 2']], ['PARTE 10', 2.9, ['PARTE 10']]]);
});

test('altura de corte do tecido: vale a do plano de corte; se ele ainda não dobra o sheer, a do plano de consumo', () => {
  const d = montar();
  // Núcleo v14.101: o plano de corte já traz 2 × altura + folga do tubo
  assert.deepEqual([pecaDe(d, 100).tecido.corte_largura_cm, pecaDe(d, 100).tecido.corte_altura_cm, pecaDe(d, 100).tecido.altura_regra], [117, 215, 'sheer_dobro']);
  // Núcleo anterior: "altura + 15" (165 cm) contra 315 cm do plano que comprou o tecido → vale 315, com aviso
  assert.deepEqual([pecaDe(d, 102).tecido.corte_altura_cm, pecaDe(d, 102).tecido.altura_regra, pecaDe(d, 102).tecido.altura_plano_cm], [315, 'plano_de_consumo', 315]);
  const aviso = d.avisos.filter((a) => /Em 1 peça\(s\) a altura do tecido/.test(a.texto));
  assert.equal(aviso.length, 1);
  assert.deepEqual(aviso[0].docs, ['tecido', 'montagem'], 'imprime nos documentos de quem corta e de quem monta');
});

test('peça com tecido fora do plano de aproveitamento: cortar à parte e comprar à parte', () => {
  const d = montar();
  assert.deepEqual(d.tecido_fora_do_plano, [103]);
  assert.equal(pecaDe(d, 103).tecido.fora_do_plano, true);
  assert.deepEqual(d.compra.tecido_fora_do_plano, [{ colecao: 'LINHO', cor: 'CRU', largura_rolo: 2, metros: 1.6, pecas: 1 }]);
  assert.equal(pecaDe(d, 100).tecido.fora_do_plano, false);
});

test('corte dos perfis: pedido inteiro, por perfil, com o plano de barras e a peça de cada corte', () => {
  // (o plano de SEMPRE — sem casar com o tecido, 12/12/2026; os perfis casados têm os testes deles)
  const semCasar = (o = {}) => producaoCfg({ perfis_casados_com_tecido: false, ...o });
  const d = montar({ cfg: semCasar() });
  const tubo = d.perfis.find((x) => x.perfil === 'Tubo 32mm');
  // a barra é a do cadastro do Núcleo (5,80 m); 117,2 + 117,2 + 197,2 cabem numa só
  assert.deepEqual([tubo.barra_m, tubo.barra_origem, tubo.cortes, tubo.n_barras, tubo.barras_na_lista, tubo.metros], [5.8, 'cadastro', 3, 1, 1, 4.32]);
  assert.deepEqual(tubo.barras[0].cortes.map((c) => [c.cm, c.id]), [[197.2, 102], [117.2, 100], [117.2, 101]]);
  // "(×2)" vira dois cortes da mesma peça
  const lateral = d.perfis.find((x) => x.perfil === 'Perfil lateral');
  assert.equal(lateral.cortes, 6);
  assert.equal(lateral.n_barras, 2);
  // 10/12/2026 — sobra mínima (padrão 50 cm): o encaixe de sempre deixava 25 cm na 1ª barra (retalho); arrumado, as
  // duas barras sobram 170 e 360 cm — as mesmas 2 barras, nenhum retalho
  // 11/12/2026 — a ordem para a serra (padrão ligado): juntar pela medida custaria 1 barra a mais (33%, acima do limite de
  // 10%) — ficam as MESMAS barras, reordenadas: a 2ª barra começa no 95 em que a 1ª terminou (5 trocas de medida, eram 6)
  assert.deepEqual(lateral.barras.map((b) => b.cortes.map((c) => c.cm)), [[145, 95, 95, 95], [95, 145]]);
  assert.deepEqual(d.serra_dos_perfis, { ligada: true, modo: 'reordenar', limite_pct: 10, barras: 3, barras_sem: 3, barras_pela_medida: 4, trocas: 5, trocas_sem: 6 });
  assert.deepEqual(d.perfis.map((x) => x.trocas_de_medida), [3, 2]);
  const semSerra = montar({ cfg: semCasar({ perfis_serra: false }) });
  assert.deepEqual(semSerra.serra_dos_perfis, { ligada: false });
  assert.deepEqual(semSerra.perfis.find((x) => x.perfil === 'Perfil lateral').barras.map((b) => b.cortes.map((c) => c.cm)), [[145, 95, 95, 95], [145, 95]], 'sem a ordem para a serra, como antes');
  assert.equal(lateral.retalho_m, 0);
  assert.deepEqual(d.retalho_dos_perfis, { ligado: true, sobra_minima_cm: 50, retalho_m: 0, retalho_sem_m: 0.25, barras: 3, barras_sem: 3 });
  const sem = montar({ cfg: semCasar({ perfis_evita_retalho: false, perfis_serra: false }) }).perfis.find((x) => x.perfil === 'Perfil lateral');
  assert.deepEqual(sem.barras.map((b) => b.cortes.map((c) => c.cm)), [[145, 145, 95, 95, 95], [95]], 'sem a regra, o encaixe de sempre');
  assert.equal(sem.retalho_m, 0.25);
  // o tecido não é perfil; item por fórmula fica à parte
  assert.equal(d.perfis.some((x) => /tecido/i.test(x.perfil)), false);
  assert.deepEqual(d.itens_por_formula, [{ perfil: 'Corrente', formula: '2*H', pecas: 3 }]);
  // perfil com mais barras primeiro
  assert.deepEqual(d.perfis.map((x) => x.perfil), ['Perfil lateral', 'Tubo 32mm']);
});

test('troca de tela (somente tecido): a peça não entra no corte dos perfis — só o tecido é cortado', () => {
    const l = lista();
    l.data.pecas[0].so_tecido = true; // a peça 100 foi vendida como troca de tela
    const d = montar({ lista: l, cfg: producaoCfg({ perfis_casados_com_tecido: false }) });
    assert.equal(pecaDe(d, 100).so_tecido, true);
    assert.deepEqual(pecaDe(d, 100).cortes, []);
    assert.deepEqual([pecaDe(d, 100).tecido.corte_largura_cm, pecaDe(d, 100).tecido.corte_altura_cm, pecaDe(d, 100).tecido.rolo_m], [117, 215, 2.2], 'o tecido dela segue no plano');
    const tubo = d.perfis.find((x) => x.perfil === 'Tubo 32mm');
    assert.deepEqual(tubo.barras[0].cortes.map((c) => c.id), [102, 101], 'os perfis da peça 100 saíram do plano de barras');
    assert.equal(d.perfis.find((x) => x.perfil === 'Perfil lateral').cortes, 4);
    assert.deepEqual(d.itens_por_formula, [{ perfil: 'Corrente', formula: '2*H', pecas: 2 }]);
    assert.equal(pecaDe(d, 101).so_tecido, false);
});

test('plano de barras diferente da lista de materiais do Núcleo: avisa (não esconde)', () => {
  const d = montar();
  const aviso = d.avisos.find((a) => /difere da lista de materiais/.test(a.texto));
  assert.ok(aviso && /Perfil lateral \(2 × 9\)/.test(aviso.texto), JSON.stringify(aviso));
  assert.equal(/Tubo 32mm/.test(aviso.texto), false, 'o que bate não entra no aviso');
  assert.deepEqual(aviso.docs, ['perfis', 'compra']);
});

test('montagem: por parte → cômodo → peça, com os componentes de cada parte (sem o tecido)', () => {
  const d = montar();
  assert.deepEqual(d.partes.map((p) => [p.parte, p.pecas]), [['Cozinha', 1], ['PARTE 2', 2], ['PARTE 10', 1], [SEM_PARTE, 1]]);
  const p2 = d.partes.find((p) => p.parte === 'PARTE 2');
  assert.deepEqual(p2.comodos, [{ comodo: 'Sala - 01', pecas: [100, 101] }]);
  assert.deepEqual(p2.componentes, [
    { sku: 'paraf', descricao: 'PARAFUSO', un: 'PÇ', qtd: 8, pecas: 2 },
    { sku: 'tubo32', descricao: 'TUBO 32', un: 'M', qtd: 2.344, pecas: 2 },
  ]);
  assert.deepEqual(d.partes.find((p) => p.parte === 'PARTE 10').comodos, [{ comodo: null, pecas: [102] }]);
});

test('quadro das partes: andamento por setor, embaladas, na gaveta; a parte fica pronta com TODAS embaladas', () => {
  const d = montar();
  const a = d.partes.find((p) => p.parte === 'PARTE 2').andamento;
  assert.deepEqual(a.setores, [
    { setor_id: 1, setor: 'Corte', iniciadas: 2, concluidas: 2 },
    { setor_id: 2, setor: 'Montagem', iniciadas: 2, concluidas: 1 },
    { setor_id: 4, setor: 'Embalagem', iniciadas: 0, concluidas: 0 },
  ]);
  assert.deepEqual([a.embaladas, a.guardadas, a.pronta, a.na_expedicao], [2, 1, true, false]);
  const a10 = d.partes.find((p) => p.parte === 'PARTE 10').andamento;
  assert.deepEqual([a10.embaladas, a10.pronta, a10.na_expedicao], [0, false, false]);
  assert.deepEqual(d.resumo, { itens: 4, pecas: 5, partes: 4, embaladas: 2, guardadas: 1, partes_prontas: 1 });
  // todas na gaveta → na expedição
  const todasGuardadas = montar({ pecas: PECAS.map((p) => (p.item_id === 10 ? { ...p, gaveta_id: 7 } : p)) });
  assert.equal(todasGuardadas.partes.find((p) => p.parte === 'PARTE 2').andamento.na_expedicao, true);
});

test('lista de compra: tecido em ROLOS inteiros, perfis em barras, componentes somados no pedido', () => {
  const d = montar();
  assert.deepEqual(d.compra.tecido.map((t) => [t.largura_rolo, t.tecido_sku, t.metros, t.n_rolos, t.metros_rolo, t.metros_a_comprar]),
    [[2.2, 't1', 4.3, 2, 3, 6], [2.9, 't2', 3.15, 1, 30, 30]]);
  // (15/12/2026) cada rodada fecha as suas barras: o tubo das peças de duas rodadas vai em 2 barras (era 1)
  assert.deepEqual(d.compra.perfis.map((x) => [x.perfil, x.n_barras, x.barra_m]), [['Perfil lateral', 2, 6], ['Tubo 32mm', 2, 5.8]]);
  assert.deepEqual(d.compra.componentes, [
    { sku: 'paraf', descricao: 'PARAFUSO', un: 'PÇ', qtd: 14 },
    { sku: 'tubo32', descricao: 'TUBO 32', un: 'M', qtd: 2.344 },
    { sku: 'vareta', descricao: 'VARETA', un: 'M', qtd: 3.6 },
  ]);
});

test('compra do tecido em rolos inteiros: os rolos do plano; com saldo, a falta para cima em rolos', () => {
  // sem saldo do Compras: os rolos do plano (369,30 m em 13 rolos de 30 m → 390 m)
  assert.deepEqual(compraEmRolos({ metros: 369.3, bobinas: 13, metros_bobina: 30 }), { metros_rolo: 30, rolos: 13, metros: 390 });
  // com saldo: falta 269,3 m → 9 rolos (270 m); falta de 30,00 m exatos = 1 rolo; falta zero = nada
  assert.deepEqual(compraEmRolos({ metros: 369.3, bobinas: 13, metros_bobina: 30, falta: 269.3 }), { metros_rolo: 30, rolos: 9, metros: 270 });
  assert.deepEqual(compraEmRolos({ metros: 369.3, bobinas: 13, metros_bobina: 30, falta: 30 }), { metros_rolo: 30, rolos: 1, metros: 30 });
  assert.deepEqual(compraEmRolos({ metros: 369.3, bobinas: 13, metros_bobina: 30, falta: 0 }), { metros_rolo: 30, rolos: 0, metros: 0 });
  // sem os metros do rolo (Núcleo anterior ao plano rolo a rolo): os metros, como antes
  assert.deepEqual(compraEmRolos({ metros: 12.345, bobinas: null, metros_bobina: null }), { metros_rolo: null, rolos: null, metros: 12.35 });
  assert.deepEqual(compraEmRolos({ metros: 12.3, falta: 4.56 }), { metros_rolo: null, rolos: null, metros: 4.56 });
  assert.deepEqual(compraEmRolos(), { metros_rolo: null, rolos: null, metros: 0 });
});

test('avisos: o da lista passa; o de cada peça fica na peça e vira UMA contagem', () => {
  const d = montar();
  assert.deepEqual(d.avisos.find((a) => a.texto === 'aviso da lista de materiais'), { texto: 'aviso da lista de materiais', docs: null }, 'aviso geral: só na Visão geral e na compra');
  assert.equal(pecaDe(d, 103).aviso, 'Sem plano de corte cadastrado');
  assert.equal(pecaDe(d, 104).aviso, 'Produto não encontrado no Núcleo');
  assert.equal(d.avisos.filter((a) => /^2 peça\(s\) com aviso do Núcleo/.test(a.texto)).length, 1);
  assert.equal(d.avisos.some((a) => /Peça nº 1 \(Romana\)/.test(a.texto)), false, 'o aviso por peça não sobe um a um');
  assert.equal(new Set(d.avisos.map((a) => a.texto)).size, d.avisos.length, 'sem aviso repetido');
});

test('Núcleo anterior ao plano rolo a rolo: as faixas saem num grupo só, sem número de rolo', () => {
  const d = montar({ lista: lista(false) });
  const l22 = d.tecido[0].larguras[0];
  assert.equal(l22.rolo_a_rolo, false);
  assert.equal(l22.n_rolos, null);
  assert.deepEqual(l22.rolos.map((r) => [r.n, r.usado_m, r.ponta_m, r.faixas.map((f) => f.n)]), [[null, 4.3, null, [1, 2]]]);
  assert.equal(d.tecido[0].n_rolos, null);
  assert.equal(pecaDe(d, 101).tecido.rolo_n, null);
  assert.equal(pecaDe(d, 101).tecido.faixa_n, 2);
  // sem os rolos, compra-se pelos metros do plano
  assert.equal(d.compra.tecido[0].metros_a_comprar, 4.3);
});

test('faixa maior que o rolo conta os rolos que pede', () => {
  const l = lista();
  const r22 = l.data.plano_tecido[0].rolos[1];
  r22.bobinas = [{ n: 1, faixas: 1, metros: 2.15, ponta: 0.85 }, { n: 2, faixas: 1, metros: 2.15, ponta: 3.85, excede: true, bobinas: 2 }];
  const d = montar({ lista: l });
  const l22 = d.tecido[0].larguras[0];
  assert.equal(l22.n_rolos, 3);
  assert.equal(l22.rolos[1].excede, true);
  assert.equal(d.compra.tecido[0].metros_a_comprar, 9);
});

test('Núcleo fora: os documentos saem vazios com o aviso do que ficou de fora — e as partes continuam', () => {
  const d = montarProducao({ pedido: 'PED-1', itens: ITENS, pecas: PECAS, plano: null, lista: { habilitado: true, motivo: 'HTTP 502', data: null, avisos: [] }, setores: SETORES, porPartes: true });
  assert.deepEqual([d.tecido.length, d.perfis.length, d.compra.tecido.length, d.compra.componentes.length], [0, 0, 0, 0]);
  assert.equal(d.partes.length, 4);
  assert.equal(d.partes.find((p) => p.parte === 'PARTE 2').andamento.pronta, true);
  assert.ok(d.avisos.some((a) => /plano de corte por peça não veio/.test(a.texto) && a.docs.includes('perfis')));
  assert.ok(d.avisos.some((a) => /lista de materiais não veio.*HTTP 502/.test(a.texto) && a.docs.includes('tecido')));
  // sem nada
  const vazio = montarProducao();
  assert.deepEqual([vazio.pedido, vazio.pecas.length, vazio.partes.length, vazio.por_partes.ativo], [null, 0, 0, false]);
  // a mesma fixture no automático: só 2 das 5 peças têm o cômodo escrito → é um pedido só
  const auto = montarProducao({ pedido: 'PED-1', itens: ITENS, pecas: PECAS, plano: PLANO, lista: lista(), setores: SETORES });
  assert.deepEqual([auto.por_partes.ativo, auto.partes.length, auto.partes[0].parte], [false, 1, PEDIDO_INTEIRO]);
});

test('peça do plano do tecido que não está mais na fila não derruba o documento', () => {
  const l = lista();
  l.data.plano_tecido[0].rolos[0].shelves[0].pecas.push({ ref: '99:999', largura: 0.5, altura: 1.2, rotacionado: true, ambiente: 'PARTE 9', ambiente_peca: 'Copa' });
  const d = montar({ lista: l });
  const faixa = d.tecido[0].larguras[1].rolos[0].faixas[0];
  assert.deepEqual(faixa.pecas, [{ id: 102 }, { id: 999, parte: 'PARTE 9', comodo: 'Copa', corte_altura_cm: 120, reservado_cm: 50, deitada: true }]);
});

// ── MARGENS DE PRODUÇÃO (29/11/2026) ─────────────────────────────────────────────────────────────────────
/** a conta exata, em inteiros (centésimos de cm), com a ponta da barra e a serra */
function barrasExatasComMargens(cortes, barraCm, pontaCm, serraMm) {
  const B = Math.round(barraCm * 100); const P = Math.round(pontaCm * 100); const K = Math.round(serraMm * 10);
  const A = P > 0 && P < B ? B - P : B;
  const ls = cortes.map((c) => Math.round(c * 100)).filter((x) => x > 0);
  const sob = [];
  ls.filter((l) => l <= A).sort((x, y) => y - x).forEach((l) => { const i = sob.findIndex((x) => x >= l); if (i >= 0) sob[i] = Math.max(0, sob[i] - l - K); else sob.push(Math.max(0, A - l - K)); });
  ls.filter((l) => l > A).forEach((l) => { let r = l; while (r > A) { sob.push(0); r -= A; } const i = sob.findIndex((x) => x >= r); if (i >= 0) sob[i] = Math.max(0, sob[i] - r - K); else sob.push(Math.max(0, A - r - K)); });
  return { n: sob.length, sobra: sob.reduce((t, x) => t + x, 0) / 100 };
}

test('margens: a PONTA da barra não se aproveita — 5 × 120,0 já não fecham uma barra de 600 com sobra zero', () => {
  const cinco = Array.from({ length: 5 }, (_, i) => ({ cm: 120, id: i }));
  const sem = encaixarBarras(cinco, 600);
  assert.equal(sem.n_barras, 1); assert.equal(sem.sobra_cm, 0); assert.equal(sem.util_cm, 600);
  const com = encaixarBarras(cinco, 600, { pontaCm: 5 });
  assert.equal(com.n_barras, 2); assert.equal(com.util_cm, 595); assert.equal(com.ponta_cm, 5);
  assert.deepEqual(com.barras.map((b) => [b.cortes.length, b.usado_cm, b.sobra_cm]), [[4, 480, 115], [1, 120, 475]]);
  // a serra: cada corte gasta a peça + o disco; o último corte da barra cabe se a peça couber
  assert.equal(encaixarBarras(cinco, 600, { serraCm: 0.3 }).n_barras, 2);
  assert.equal(encaixarBarras([119.7, 119.7, 119.7, 119.7, 120].map((cm) => ({ cm })), 600, { serraCm: 0.3 }).n_barras, 1);
  // ponta maior ou igual à barra é ignorada (não zera a barra)
  assert.equal(encaixarBarras(cinco, 600, { pontaCm: 600 }).util_cm, 600);
});

test('margens: com ponta e serra, as barras são as da conta exata em inteiros (e as do Núcleo v14.104)', () => {
  let semente = 14104;
  const prox = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  for (let caso = 0; caso < 400; caso += 1) {
    const barra = [580, 600, 300][caso % 3];
    const ponta = [0, 2.5, 5, 10, 30][Math.floor(prox() * 5)];
    const serra = [0, 2, 3, 4.5][Math.floor(prox() * 4)];
    const cortes = Array.from({ length: 1 + Math.floor(prox() * 30) }, () => Math.round((20 + prox() * 320) * 10) / 10);
    const e = encaixarBarras(cortes.map((cm) => ({ cm })), barra, { pontaCm: ponta, serraCm: serra / 10 });
    const x = barrasExatasComMargens(cortes, barra, ponta, serra);
    assert.equal(e.n_barras, x.n, `caso ${caso}: barras`);
    assert.ok(Math.abs(e.sobra_cm - Math.round(x.sobra * 10) / 10) <= 0.11, `caso ${caso}: sobra ${e.sobra_cm} × ${x.sobra}`);
    assert.equal(e.barras.reduce((n, b) => n + b.cortes.length, 0) >= cortes.length, true);
  }
});

const ECO = { barra_ponta_cm: 5, serra_mm: 3, rolo_ponta_cm: 30, faixa_esquadro_cm: 10, sheer_faixas_cm: 8, altura_por_tubo_cm: { 32: 15 }, largura_lisa_cm: 2, largura_sheer_cm: 2 };
const listaComMargens = () => {
  const l = lista();
  l.data.parametros = { folgas_producao: ECO };
  const pt = l.data.plano_tecido[0];
  // o Núcleo manda a faixa com o que se PUXA (comprimento) e o corte; o rolo com os metros úteis
  for (const r of pt.rolos) { r.metros_uteis = r.metros_bobina - 0.3; for (const sh of r.shelves) { sh.corte = sh.comprimento; sh.comprimento = Math.round((sh.comprimento + 0.18) * 100) / 100; sh.esquadro = 0.1; sh.casar_faixas = 0.08; } }
  return l;
};

test('margens: o lote lê as margens do Núcleo (eco da lista de materiais) e diz de onde vieram', () => {
  assert.deepEqual(folgasDoLote(null, { serra_mm: 3 }), { fonte: 'pcp', barra_ponta_cm: 0, serra_mm: 3, rolo_ponta_cm: 0, faixa_esquadro_cm: 0, sheer_faixas_cm: 0, esquadro_largura_lisa_cm: null, esquadro_largura_sheer_cm: null, altura_por_tubo_cm: {}, largura_lisa_cm: null, largura_sheer_cm: null });
  const f = folgasDoLote({ parametros: { folgas_producao: ECO } }, { serra_mm: 9 });
  assert.equal(f.fonte, 'nucleo'); assert.equal(f.serra_mm, 3, 'com o eco do Núcleo, a serra do PCP não vale'); assert.equal(f.barra_ponta_cm, 5);
  const d = montar({ lista: listaComMargens() });
  assert.equal(d.folgas.fonte, 'nucleo'); assert.equal(d.folgas.faixa_esquadro_cm, 10);
  assert.equal(montar().folgas.fonte, 'pcp', 'Núcleo anterior (sem o eco): margens do PCP');
  assert.equal(JSON.stringify(Object.keys(d)).match(/custo|preco|valor|venda|markup|margem/i), null, 'nenhuma chave com nome de dinheiro');
});

test('margens: a faixa do tecido diz o que se PUXA, o corte, o esquadro e as faixas do sheer; o rolo, os metros úteis', () => {
  const d = montar({ lista: listaComMargens() });
  const l22 = d.tecido[0].larguras.find((x) => x.largura_rolo === 2.2);
  const f = l22.rolos[0].faixas[0];
  assert.deepEqual([f.comprimento_m, f.corte_m, f.esquadro_cm, f.faixas_cm], [2.33, 2.15, 10, 8]);
  assert.equal(l22.metros_uteis, 2.7);
  // sem as margens (como hoje) a faixa não ganha chave nenhuma
  const f0 = montar().tecido[0].larguras.find((x) => x.largura_rolo === 2.2).rolos[0].faixas[0];
  assert.deepEqual(Object.keys(f0).sort(), ['comprimento_m', 'n', 'pecas', 'rodada']);
  // a medida de corte da peça não muda com a margem
  assert.equal(pecaDe(d, 100).tecido.corte_altura_cm, pecaDe(montar(), 100).tecido.corte_altura_cm);
});

test('margens (Núcleo v14.105): o esquadro da LARGURA do rolo — largura útil por rolo, faixa sem esquadro marcada', () => {
  // o Núcleo anterior à v14.105 não manda as chaves: o PCP diz "não sei" (null), não "zero"
  const antigo = folgasDoLote({ parametros: { folgas_producao: ECO } }, {});
  assert.equal(antigo.esquadro_largura_lisa_cm, null); assert.equal(antigo.esquadro_largura_sheer_cm, null);
  const l = listaComMargens();
  l.data.parametros.folgas_producao = { ...ECO, esquadro_largura_lisa_cm: 3, esquadro_largura_sheer_cm: 5 };
  const pt = l.data.plano_tecido[0];
  for (const r of pt.rolos) { r.esquadro_largura = 0.05; r.largura_util = Math.round((r.largura_rolo - 0.05) * 10000) / 10000; }
  pt.rolos[0].shelves[0].sem_esquadro_largura = true;
  const d = montar({ lista: l });
  assert.equal(d.folgas.esquadro_largura_lisa_cm, 3); assert.equal(d.folgas.esquadro_largura_sheer_cm, 5);
  for (const lg of d.tecido[0].larguras) {
    assert.equal(lg.esquadro_largura_cm, 5, `rolo de ${lg.largura_rolo} m: 5 cm de esquadro nas laterais`);
    assert.equal(lg.largura_util_m, Math.round((lg.largura_rolo - 0.05) * 1000) / 1000, `rolo de ${lg.largura_rolo} m: a largura útil`);
  }
  const larg0 = d.tecido[0].larguras.find((x) => x.largura_rolo === Number(pt.rolos[0].largura_rolo));
  const marcadas = larg0.rolos.flatMap((r) => r.faixas).filter((f) => f.sem_esquadro_largura);
  assert.equal(marcadas.length, 1, 'a faixa da peça mais larga que a largura útil vem marcada');
  // sem a margem, nenhuma chave nova (o shape de sempre)
  const sem = montar();
  for (const lg of sem.tecido[0].larguras) {
    assert.equal('esquadro_largura_cm' in lg, false); assert.equal('largura_util_m' in lg, false);
    for (const r of lg.rolos) for (const f of r.faixas) assert.equal('sem_esquadro_largura' in f, false);
  }
  assert.equal(JSON.stringify(Object.keys(d.tecido[0].larguras[0])).match(/custo|preco|valor|venda|markup|margem/i), null, 'nenhuma chave com nome de dinheiro');
});

test('margens: o plano de barras usa a ponta e a serra; sobra menor que o mínimo aproveitável é retalho', () => {
  const sem = montar();
  const com = montar({ lista: listaComMargens() });
  for (const x of com.perfis) {
    const antes = sem.perfis.find((y) => y.perfil === x.perfil);
    assert.equal(x.barra_util_m, Math.round((x.barra_m - 0.05) * 100) / 100, `${x.perfil}: a barra útil é a barra menos 5 cm`);
    assert.ok(x.n_barras >= antes.n_barras && x.metros === antes.metros, `${x.perfil}: os cortes são os mesmos; nunca menos barras`);
    for (const b of x.barras) {
      assert.ok(b.usado_cm + b.sobra_cm <= x.barra_util_m * 100 + 0.11, `${x.perfil} barra ${b.n}: cortes + sobra cabem na barra útil`);
      assert.equal(b.retalho, b.sobra_cm > 0 && b.sobra_cm < 50, `${x.perfil} barra ${b.n}: retalho = sobra abaixo de 50 cm`);
    }
    assert.ok(x.sobra_guardar_m <= x.sobra_m + 0.001);
  }
});

// 08/12/2026 — Núcleo v14.107: o sheer com a folga do tubo nas DUAS camadas, escrito como o cliente fala
test('regra do tecido sheer com a folga nas duas camadas: "(altura + 15 cm) × 2"; a migração única das Estruturas', async () => {
  const { regraDaLinhaDoNucleo } = await import('../src/producao.js');
  assert.equal(regraDaLinhaDoNucleo({ medida: 636, base: '2H', delta: 30, regra: 'sheer_folga_dobrada', folga: 15 }), '(altura + 15 cm) × 2');
  assert.equal(regraDaLinhaDoNucleo({ medida: 646, base: '2H', delta: 40, regra: 'sheer_folga_dobrada', folga: 20 }), '(altura + 20 cm) × 2');
  assert.equal(regraDaLinhaDoNucleo({ medida: 621, base: '2H', delta: 15, regra: 'sheer_dobro' }), '2 × altura + 15 cm');
  const { SHEER_FOLGA_DOBRADA, SHEER_ALTURA_DOBRO } = await import('../src/db.js');
  assert.equal(SHEER_FOLGA_DOBRADA.length, 8);
  // as 8 Estruturas da correção de 29/11 são as mesmas desta; a fórmula de 29/11 de cada uma é aceita como antiga
  for (const [chave, , nova29] of SHEER_ALTURA_DOBRO) {
    const linha = SHEER_FOLGA_DOBRADA.find(([c]) => c === chave);
    assert.ok(linha && linha[1].includes(nova29), chave);
    const folga = /\+\s*(\d+)/.exec(nova29)[1];
    assert.equal(linha[2], `(A + ${folga}) * 2`, chave);
  }
});

test('11/12 — JÁ CORTADO: a peça marcada fica como foi cortada (barra e faixa inteiras) e o plano refaz só o resto', () => {
  const emitido = retratoDoPlano(montar({ lista: lista(true) }));
  assert.equal(travadoDoPlano(emitido, null), null, 'sem marca e sem nada travado = nada muda');
  const t = travadoDoPlano(emitido, { pecas: [100] });
  assert.ok(t.pecas.has(100) && t.tecidoPecas.has(100) && !t.tecidoPecas.has(101));
  assert.equal(t.faixas.length, 1);
  // o Núcleo replaneja SEM a peça 100 (o rolo dela já foi cortado)
  const l2 = lista(true);
  const r22 = l2.data.plano_tecido[0].rolos.find((r) => r.largura_rolo === 2.2);
  r22.shelves = r22.shelves.filter((sh) => !sh.pecas.some((x) => x.ref === '10:100')).map((sh) => ({ ...sh, bobina: 1 }));
  r22.bobinas = [r22.bobinas[1]].map((b) => ({ ...b, n: 1 })); r22.comprimento = 2.15;
  const agora = montar({ lista: l2, travado: t });
  const p100 = agora.pecas.find((p) => p.id === 100);
  assert.equal(p100.tecido.travado, true); assert.equal(p100.tecido.rolo_m, 2.2);
  const l = agora.tecido[0].larguras.find((x) => x.largura_rolo === 2.2);
  const faixas = l.rolos.flatMap((r) => r.faixas);
  assert.equal(faixas.length, 2); assert.deepEqual(faixas.map((f) => f.n), [1, 2]);
  assert.ok(faixas.some((f) => f.travada && f.pecas[0].id === 100) && faixas.some((f) => !f.travada && f.pecas[0].id === 101));
  assert.ok(l.rolos.some((r) => r.travado), 'o rolo (sem estoque) da faixa travada volta como rolo à parte');
  // perfis: as barras com a peça 100 voltam iguais; nenhum corte some nem se repete
  const ids = (doc) => doc.perfis.map((x) => [x.perfil, x.cortes, x.barras.flatMap((b) => b.cortes.filter((c) => !(c.emenda > 1)).map((c) => `${c.id}|${c.cm}`)).sort().join(',')]);
  assert.deepEqual(ids(agora), ids(emitido));
  for (const x of agora.perfis) {
    const antes = emitido.perfis.find((y) => y.perfil === x.perfil).barras.filter((b) => b.cortes.some((c) => c.id === 100));
    const trav = x.barras.filter((b) => b.travada);
    assert.deepEqual(trav.map((b) => b.cortes.map((c) => `${c.id}|${c.cm}`)), antes.map((b) => b.cortes.map((c) => `${c.id}|${c.cm}`)), x.perfil);
    assert.deepEqual(x.barras.map((b) => b.n), x.barras.map((_, i) => i + 1));
  }
  assert.equal(agora.travado.pecas >= 1 && agora.travado.faixas, 1);
  // reemitir mostra a diferença; e o emitido com travas continua travado sem marca nova — até liberar
  assert.ok(diferencasDoPlano(emitido, retratoDoPlano(agora)).itens.some((x) => /JÁ CORTADO mudou/.test(x)));
  const v2 = retratoDoPlano(agora);
  assert.ok(travadoDoPlano(v2, null).tecidoPecas.has(100));
  assert.equal(travadoDoPlano(v2, { liberar_pecas: [...travadoDoPlano(v2, null).pecas] }), null);
  // a RODADA marcada trava as barras e as faixas dela
  const k = emitido.perfis[0].barras[0].rodada;
  const r1 = travadoDoPlano(emitido, { rodadas: [k] });
  const daRodada = emitido.perfis.flatMap((x) => x.barras.filter((b) => b.rodada === k)).length;
  assert.equal([...r1.barras.values()].reduce((n, x) => n + x.barras.length, 0), daRodada);
});

test('11/12 — JÁ CORTADO no rolo do ESTOQUE: a faixa cortada volta ao MESMO rolo, antes das novas, e o rolo conta o que tinha livre', () => {
  const comEstoque = () => {
    const l = lista(true);
    const r = l.data.plano_tecido[0].rolos.find((x) => x.largura_rolo === 2.2);
    r.bobinas = r.bobinas.map((b) => ({ ...b, estoque: { id: 6 + b.n, codigo: `R-000${6 + b.n}` }, metros_rolo: 3 }));
    return l;
  };
  const emitido = retratoDoPlano(montar({ lista: comEstoque() }));
  const t = travadoDoPlano(emitido, { pecas: [100] });
  assert.deepEqual([...t.uso], [[7, 2.15]]);
  // o Núcleo replaneja a peça 101 no que sobrou do R-0007 (0,85 m não cabe: vai para o R-0008)
  const l2 = comEstoque();
  const r22 = l2.data.plano_tecido[0].rolos.find((x) => x.largura_rolo === 2.2);
  r22.shelves = r22.shelves.filter((sh) => sh.pecas[0].ref === '10:101');
  r22.bobinas = r22.bobinas.filter((b) => b.n === 2);
  const agora = montar({ lista: l2, travado: t });
  const rolos = agora.tecido[0].larguras.find((x) => x.largura_rolo === 2.2).rolos;
  const r7 = rolos.find((r) => r.estoque && r.estoque.id === 7);
  assert.ok(r7 && r7.faixas[0].travada && r7.faixas[0].pecas[0].id === 100 && r7.usado_m === 2.15);
  assert.ok(rolos.find((r) => r.estoque && r.estoque.id === 8).faixas.some((f) => f.pecas[0].id === 101));
  assert.equal(agora.pecas.find((p) => p.id === 100).tecido.rolo_codigo, 'R-0007');
});


// ── 11/12/2026 — A BAIXA DO CORTE (tecido · perfis em separado) ──────────────────────────────────────────────────────
// os setores como na fábrica: Corte Perfil e Corte Tecido RL (ordem_corte), a linha de rolô e a célula da PH50
const SET_FAB = [
  { id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true }, { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true },
  { id: 2, nome: 'Montagem', ordem: 20 }, { id: 4, nome: 'Embalagem', ordem: 40 }, { id: 6, nome: 'PH50', ordem: 60, ordem_corte: true },
];
const filaDaBaixa = (roteiro = [5, 1], etapas = {}) => PECAS.map((p) => ({ id: p.id, item_id: p.item_id, conclusao: null, roteiro, etapas: etapas[p.id] || [] }));
const fazer = (b) => b.registrar.map((r) => `${r.peca}@${r.setor}`).sort();
const T2 = '2026-12-11T10:00:00Z';

test('11/12 — BAIXA DO CORTE: tecido e perfis em separado, por rodada e por peça, no setor de corte de cada um', () => {
  const em = retratoDoPlano(montar({ lista: lista(true) }));
  // o tecido da rodada 2 (PARTE 2: 100 e 101) — só o Corte Tecido RL; nada nos perfis
  let b = baixaDoCorte({ retrato: em, marcas: { tecido: { rodadas: [2], pecas: [] } }, pecas: filaDaBaixa(), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['100@1', '101@1']);
  assert.ok(b.registrar.every((r) => r.primeira && r.inicio_novo), 'a 1ª etapa da peça avisa o Compras e o ciclo, como a 1ª bipagem');
  assert.deepEqual(b.setores, { tecido: ['Corte Tecido RL'], perfis: ['Corte Perfil'] });
  // os perfis da rodada 2: as barras de 100 e 101 (15/12/2026: cada rodada fecha as suas barras — a 102, da PARTE 10, tem os
  // perfis na rodada 3, a do tecido dela; antes a barra da rodada 2 continuava com ela)
  b = baixaDoCorte({ retrato: em, marcas: { perfis: { rodadas: [2], pecas: [] } }, pecas: filaDaBaixa(), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['100@5', '101@5']);
  // por PEÇA: o tecido da Romana (fora do plano de rolos, sem perfis) — e a rodada dela conta para a tela
  b = baixaDoCorte({ retrato: em, marcas: { tecido: { rodadas: [], pecas: [103] } }, pecas: filaDaBaixa(), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['103@1']);
  const r1 = b.rodadas.find((r) => r.n === 1);
  assert.deepEqual([r1.tecido.pecas, r1.perfis.pecas], [1, 0], 'a Romana não tem corte de perfil');
  // a rodada 3 do tecido não dá baixa nos perfis da 102 nem em quem é de outra rodada
  b = baixaDoCorte({ retrato: em, marcas: { tecido: { rodadas: [3], pecas: [] } }, pecas: filaDaBaixa(), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['102@1']);
});

test('11/12 — BAIXA DO CORTE: a montagem da parte libera quando o tecido E os perfis dela têm baixa', () => {
  const em = retratoDoPlano(montar({ lista: lista(true) }));
  const marcas = { tecido: { rodadas: [2], pecas: [] }, perfis: { rodadas: [2], pecas: [] } };
  const b = baixaDoCorte({ retrato: em, marcas, pecas: filaDaBaixa(), setores: SET_FAB });
  // aplica o que a gravação registraria e pergunta ao andamento (a MESMA regra da Montagem)
  const etapas = {};
  for (const r of b.registrar) (etapas[r.peca] = etapas[r.peca] || []).push({ setor_id: r.setor, inicio: T2, fim: T2, inicio_manual: true, fim_manual: true });
  const doPlano = new Map(em.pecas.map((p) => [p.id, p]));
  // (na fixture a 100 e a 101 já estão embaladas — aqui, ainda não)
  const daParte = (ids, ets) => ids.map((id) => ({ ...doPlano.get(id), embalada: false, guardada: false, etapas: ets[id] || [], roteiro: [5, 1] }));
  assert.equal(andamentoDasPecas(daParte([100, 101], {}), SET_FAB).pode_montar, false, 'sem baixa: aguarda o corte');
  const a = andamentoDasPecas(daParte([100, 101], etapas), SET_FAB);
  assert.equal(a.cortadas, 2); assert.equal(a.pode_montar, true);
  // só o tecido: aguarda o corte (falta o perfil)
  const soTecido = {};
  for (const r of b.registrar.filter((x) => x.setor === 1)) (soTecido[r.peca] = soTecido[r.peca] || []).push({ setor_id: 1, inicio: T2, fim: T2 });
  assert.equal(andamentoDasPecas(daParte([100, 101], soTecido), SET_FAB).pode_montar, false);
  // a situação para a tela: por rodada e no total
  const depois = baixaDoCorte({ retrato: em, marcas, pecas: filaDaBaixa([5, 1], etapas), setores: SET_FAB });
  assert.equal(depois.registrar.length, 0, 'gravar de novo não registra nada');
  const r2 = depois.rodadas.find((r) => r.n === 2);
  assert.deepEqual([r2.tecido.com_baixa, r2.tecido.pecas, r2.perfis.com_baixa, r2.perfis.pecas], [2, 2, 2, 2]);
});

test('11/12 — BAIXA DO CORTE: desmarcar desfaz só a baixa feita à mão; a bipada fica; peça que seguiu adiante não volta', () => {
  const em = retratoDoPlano(montar({ lista: lista(true) }));
  const manual = (sid) => ({ setor_id: sid, inicio: T2, fim: T2, inicio_manual: true, fim_manual: true });
  const etapas = { 100: [manual(1)], 101: [{ setor_id: 1, inicio: T2, fim: T2 }], 102: [manual(1), { setor_id: 2, inicio: T2, fim: null }] };
  const b = baixaDoCorte({ retrato: em, marcas: {}, pecas: filaDaBaixa([5, 1], etapas), setores: SET_FAB });
  assert.deepEqual(b.desfazer, [{ peca: 100, setor: 1 }]);
  assert.ok(b.recusas.some((r) => r.peca === 102 && /seguiu adiante/.test(r.motivo)), 'a 102 já está na Montagem');
  assert.equal(b.registrar.length, 0);
  // a bipada conta como cortada (sem marca) e não é desfeita
  assert.ok(!b.desfazer.some((r) => r.peca === 101));
});

test('11/12 — BAIXA DO CORTE: sem roteiro, o setor que corta exatamente aquilo; célula no roteiro só com os dois cortados', () => {
  const em = retratoDoPlano(montar({ lista: lista(true) }));
  let b = baixaDoCorte({ retrato: em, marcas: { tecido: { rodadas: [2] }, perfis: { rodadas: [2] } }, pecas: filaDaBaixa([]), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['100@1', '100@5', '101@1', '101@5']);
  // roteiro com a célula PH50 (corta tudo): a etapa dela só com o tecido E os perfis cortados
  b = baixaDoCorte({ retrato: em, marcas: { tecido: { rodadas: [2] } }, pecas: filaDaBaixa([5, 1, 6]), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['100@1', '101@1']);
  b = baixaDoCorte({ retrato: em, marcas: { tecido: { rodadas: [2] }, perfis: { rodadas: [2] } }, pecas: filaDaBaixa([5, 1, 6]), setores: SET_FAB });
  assert.deepEqual(fazer(b), ['100@1', '100@5', '100@6', '101@1', '101@5', '101@6']);
  // nenhum setor de corte para o perfil: a peça marcada vai para as recusas (nada é inventado)
  b = baixaDoCorte({ retrato: em, marcas: { perfis: { pecas: [100] } }, pecas: filaDaBaixa([1]), setores: SET_FAB });
  assert.equal(b.registrar.length, 0);
  assert.ok(b.recusas.some((r) => r.peca === 100 && r.coisa === 'perfis'));
});

test('11/12 — BAIXA DO CORTE: as marcas valem só na versão em vigor; o corpo é validado', () => {
  const g = { versao: 3, tecido: { rodadas: [2, '2', 'x'], pecas: [100] }, perfis: { rodadas: [1] }, por: 'Ana', em: T2 };
  // 14/12/2026: as marcas levam também o LIBERADO (R3-07) — vazio quando não há
  assert.deepEqual(marcasDaBaixa(g, 3).tecido, { rodadas: [2], pecas: [100], rolos: [], liberar: { pecas: [], rolos: [] } });
  assert.deepEqual(marcasDaBaixa(g, 4).tecido, { rodadas: [], pecas: [], rolos: [], liberar: { pecas: [], rolos: [] } }, 'reemitido: o que foi cortado já está travado no plano');
  assert.equal(marcasDaBaixa(null, 2).por, null);
  assert.ok(lerMarcasDaBaixa({ tecido: [1] }).erro);
  assert.ok(lerMarcasDaBaixa({ perfis: { pecas: 'PP1' } }).erro);
  assert.deepEqual(lerMarcasDaBaixa({ tecido: { rodadas: [1, 1] } }).marcas, { tecido: { rodadas: [1], pecas: [], rolos: [] }, perfis: { rodadas: [], pecas: [], barras: {} } });
  // 12/12/2026 — a baixa por ROLO (código do rolo, sem caixa nem espaço) e por BARRA de cada perfil (nºs, sem repetir)
  const rb = lerMarcasDaBaixa({ tecido: { rolos: [' r-0006 ', 'R-0006', 'R-0019'] }, perfis: { barras: { 'Bandô Vision': [3, 1, 2, 2], 'Base Duo': [] } } });
  assert.deepEqual(rb.marcas.tecido.rolos, ['R-0006', 'R-0019']);
  assert.deepEqual(rb.marcas.perfis.barras, { 'Bandô Vision': [1, 2, 3] }, 'perfil sem barra marcada não fica');
  assert.ok(lerMarcasDaBaixa({ tecido: { rolos: [6] } }).erro, 'o rolo é o código (texto)');
  assert.ok(lerMarcasDaBaixa({ perfis: { barras: [1, 2] } }).erro, 'barras é por perfil');
  assert.ok(lerMarcasDaBaixa({ perfis: { barras: { 'Base Duo': [0] } } }).erro, 'nº de barra começa em 1');
  assert.ok(lerMarcasDaBaixa({ perfis: { barras: { 'Base Duo': '1-14' } } }).erro, 'a faixa "1-14" é lida pela tela');
  const g2 = { versao: 3, tecido: { rolos: ['R-0006'] }, perfis: { barras: { 'Bandô Vision': [1, 2] } } };
  assert.deepEqual([marcasDaBaixa(g2, 3).tecido.rolos, marcasDaBaixa(g2, 3).perfis.barras], [['R-0006'], { 'Bandô Vision': [1, 2] }]);
  assert.deepEqual([marcasDaBaixa(g2, 4).tecido.rolos, marcasDaBaixa(g2, 4).perfis.barras], [[], {}], 'só na versão em vigor');
});

test('11/12 — BAIXA DO CORTE na reemissão: o tecido trava só faixas e os perfis só barras; a bipada também trava', () => {
  const em = retratoDoPlano(montar({ lista: lista(true) }));
  const tec = travadoDoPlano(em, null, { tecido: { rodadas: [2], pecas: [] } });
  assert.ok(tec.tecidoPecas.has(100) && tec.tecidoPecas.has(101) && !tec.tecidoPecas.has(102));
  assert.equal(tec.barras.size, 0, 'marcar o tecido não trava barra de perfil');
  const per = travadoDoPlano(em, null, { perfis: { pecas: [102] } });
  assert.equal(per.faixas.length, 0, 'marcar o perfil não trava faixa de tecido');
  assert.ok(per.barras.size > 0 && [...per.barras.values()].every((x) => x.barras.every((b) => b.cortes.some((c) => Number(c.id) === 102))));
  // as peças com o corte registrado no setor (bipagem ou baixa à mão)
  const pecas = [{ id: 100, etapas: [{ setor_id: 1, fim: T2 }] }, { id: 101, etapas: [{ setor_id: 5, inicio: T2, fim: null }] }, { id: 102, etapas: [{ setor_id: 6, fim: T2 }] }];
  assert.deepEqual(cortadasPelasEtapas(pecas, SET_FAB), { tecido: [100, 102], perfis: [102] });
  // marca antiga (as duas coisas juntas) continua valendo
  assert.ok(travadoDoPlano(em, { pecas: [100] }).barras.size > 0);
});

test('14/12 (R3-08) — peça com o tecido FORA do plano de rolos JÁ CORTADA: não volta ao "cortar à parte" nem à compra', () => {
  const em = retratoDoPlano(montar({ lista: lista(true) }));
  assert.equal(em.pecas.find((p) => p.id === 103).tecido.fora_do_plano, true, 'a Romana corta à parte');
  const antes = montar({ lista: lista(true) }).compra.tecido_fora_do_plano.reduce((n, g) => n + g.pecas, 0);
  assert.ok(antes >= 1);
  // a baixa do tecido da Romana (peça marcada, ou o corte registrado no setor)
  const t = travadoDoPlano(em, null, { tecido: { pecas: [103] } });
  assert.ok(t && t.tecidoFora && t.tecidoFora.has(103));
  const agora = montar({ lista: lista(true), travado: t });
  assert.equal(agora.pecas.find((p) => p.id === 103).tecido.travado, true, 'JÁ CORTADA');
  assert.equal(agora.compra.tecido_fora_do_plano.reduce((n, g) => n + g.pecas, 0), antes - 1, 'não vai à compra de novo');
  // e continua cortada na versão seguinte, sem marca nova — até liberar
  const v2 = retratoDoPlano(agora);
  assert.ok(travadoDoPlano(v2, null).tecidoFora.has(103));
  assert.equal(travadoDoPlano(v2, null, { tecido: { liberar: { pecas: [103] } } }), null);
});
