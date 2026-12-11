/**
 * OS DOCUMENTOS DE PRODUÇÃO PELA ESTRUTURA DO PCP (29/11/2026) — sem banco, sem rede.
 * `montarProducao` com as Estruturas do cadastro oficial: os cortes dos perfis saem das fórmulas do PCP e
 * são conferidos com o plano do Núcleo; os materiais saem separados em PRODUÇÃO × INSTALAÇÃO; num pedido
 * por partes o corte segue por RODADAS (cada parte liberada para a montagem o quanto antes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { montarProducao, planoComoAVenda, separacaoDasPecas, andamentoDasPecas, setoresDeCorte, oQueOSetorCorta, oQueAPecaCorta, setoresDasPecas, prioridadeDasPartes, encaixarBarras, encaixarNaSequencia, escolherPerfilGuia, niveisDaSequencia, detalhesDaPeca } from '../src/producao.js';
import { sequenciasDoPlano } from '../src/sequencia-plano.js';
import { producaoCfg, PRODUCAO_CFG_PADRAO, calcularPecaPelaEstrutura, conferirCortes, QTD_MAX_DO_CORTE } from '../src/estrutura-peca.js';
import { DE_PARA_VARIANTE, SHEER_ALTURA_DOBRO } from '../src/db.js';
import { conferirRoteirosDasLinhas } from '../src/roteiro.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const VARIANTE = new Map(DE_PARA_VARIANTE);
const ESTRUTURAS = SEED.map((p, i) => ({ id: i + 1, ...p, ativo: true, variantes_nucleo: VARIANTE.has(p.chave) ? [VARIANTE.get(p.chave)] : [] }));
const idDa = (chave) => ESTRUTURAS.find((e) => e.chave === chave).id;

const SETORES = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20, ordem_corte: false }, { id: 4, nome: 'Embalagem', ordem: 40, ordem_corte: false }];
const NUCLEO = {
  soft_sheer_bando: [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.8], ['Base Sheer', 'L', -2.8], ['Tubo rolete', 'L', -3.2], ['Tecido largura', 'L', -3], ['Tecido altura', '2H', 15]],
  soft_sheer_plus: [['Trilho Plus', 'L', -0.4], ['Tubo 32mm', 'L', -2.2], ['Base Duo', 'L', -2.2], ['Tubo rolete', 'L', -2.6], ['Tecido largura', 'L', -2.4], ['Tecido altura', '2H', 15]],
  mot_sheer_plus_47: [['Trilho Plus', 'L', -0.4], ['Tubo 47mm', 'L', -3.1], ['Base Duo', 'L', -3.1], ['Rolete Duo', 'L', -3.5], ['Tecido largura', 'L', -3.3], ['Tecido altura', '2H', 20]],
  romana: [['Trilho Romana', 'L', -1.5], ['Eixo', 'L', -4.5], ['Base Q. Baixa', 'L', -1], ['Tamanho dos gomos', 'F', 'H/(nGomos+1)+1'], ['Largura das varetas', 'L', -1.2], ['Qtd. varetas', 'F', 'por faixa de altura'], ['Tecido largura', 'L', -1], ['Tecido altura', 'F', 'H + nGomos + 10']],
  int_bv_32_sheer: [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.3], ['Base Duo', 'L', -2.3], ['Rolete Duo', 'L', -2.7], ['Tecido largura', 'L', -2.5], ['Tecido altura', '2H', 15]],
  mot_vis_plus_47: [['Trilho Plus', 'L', -0.4], ['Tubo 47mm branco', 'L', -3.1], ['Base Shangrilá', 'L', -3.3], ['Tecido largura', 'L', -3.3], ['Tecido altura', 'H', 12]],
};
const linhas = (variante, L, H) => NUCLEO[variante].map(([comp, base, delta]) => (base === 'F'
  ? { comp, medida: null, formula: delta }
  : { comp, medida: Math.round(((base === 'L' ? L : (base === '2H' ? 2 * H : H)) + delta) * 10) / 10, base, delta, ...(base === '2H' ? { regra: 'sheer_dobro' } : {}) }));

/** um pedido de teste: [{ id, item, parte, comodo, L, A, variante, cor?, estrutura?, soTecido?, semLista? }] */
function pedido(pecasDef, { rolos = null } = {}) {
  const itens = new Map();
  for (const p of pecasDef) {
    if (!itens.has(p.item)) itens.set(p.item, { id: p.item, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: p.cor === undefined ? 'Branco' : p.cor, acionamento: 'Manual', ambiente: p.comodo, grupo_pedido: p.parte, atributos: { acabamento: 'Com bandô' }, produto_id: p.estrutura || null });
  }
  const pecas = pecasDef.map((p, i) => ({ id: p.id, item_id: p.item, numero: i + 1, cod_barras: `PP${p.item}-${p.id}`, largura: p.L, altura: p.A, medidas: p.medidas || null, conclusao: null, gaveta_id: null, etapas: p.etapas || [] }));
  const plano = { ambientes: [{ ambiente: 'x', pecas: pecasDef.filter((p) => p.variante && NUCLEO[p.variante]).map((p) => ({ peca_id: p.id, produto_nome: 'Rolô', variante: p.variante, tubo_efetivo: 32, modo: 'manual', plano: { nome: p.variante, linhas: linhas(p.variante, p.L, p.A) }, aviso: null })) }] };
  const lista = {
    data: {
      pecas: pecasDef.filter((p) => !p.semLista).map((p) => ({
        ref: `${p.item}:${p.id}`, ok: true, variante: p.variante || null, produto_sku: 'soft_sheer', modo: 'manual', so_tecido: !!p.soTecido, tubo: 32,
        materiais: [{ tipo: 'componente', sku: 'soft_bucha5', descricao: 'BUCHA 5MM DE INSTALAÇÃO', un: 'PÇ', qtd: 3 }, { tipo: 'componente', sku: 'soft_comando32', descricao: 'COMANDO ROLÔ 32MM', un: 'PÇ', qtd: 1 }, { tipo: 'tecido', sku: 't1', descricao: 'SHEER X', un: 'M', qtd: 2 }],
      })),
      perfis: [],
      plano_tecido: rolos ? [{
        pedido: 'PED-1', colecao: 'SHEER X', cor: 'OFF', pecas: pecasDef.length, ambientes: [], ambientes_parecidos: [],
        larguras: [{ largura_rolo: 2.2, tecido_sku: 't1', comprimento: rolos.reduce((s, r) => s + r.metros, 0), pecas: pecasDef.length, ambientes: [], metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: rolos.length, ponta_m: 1 }],
        rolos: [{
          largura_rolo: 2.2, metros_bobina: 30, metros_bobina_origem: 'cadastro',
          bobinas: rolos.map((r, i) => ({ n: i + 1, faixas: 1, metros: r.metros, ponta: 30 - r.metros })),
          shelves: rolos.map((r, i) => ({ bobina: i + 1, comprimento: r.metros, pecas: r.ids.map((id) => { const p = pecasDef.find((x) => x.id === id); return { ref: `${p.item}:${p.id}`, largura: (p.L + 2) / 100, altura: (2 * p.A + 15) / 100, ambiente: p.parte, ambiente_peca: p.comodo, rotacionado: false }; }) })),
        }],
      }] : [],
    },
    avisos: [],
  };
  return { pedido: 'PED-1', itens: [...itens.values()], pecas, plano, lista, setores: SETORES, estruturas: ESTRUTURAS };
}
const peca = (d, id) => d.pecas.find((p) => p.id === id);

// três partes; a PARTE 1 está espalhada nos rolos 2 e 3 do plano do Núcleo
const DEF = [
  { id: 1, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 123.2, A: 197.5, variante: 'soft_sheer_bando' },
  { id: 2, item: 11, parte: 'PARTE 1', comodo: 'Copa', L: 250, A: 100, variante: 'soft_sheer_bando' },
  { id: 3, item: 12, parte: 'PARTE 2', comodo: 'Quarto', L: 125, A: 65.5, variante: 'soft_sheer_plus' },
  { id: 4, item: 13, parte: 'PARTE 2', comodo: 'Quarto', L: 90, A: 100, variante: 'soft_sheer_bando' },
  { id: 5, item: 14, parte: 'PARTE 3', comodo: 'Hall', L: 150, A: 120, variante: 'soft_sheer_bando' },
];
const ROLOS = [{ metros: 2.55, ids: [5, 4] }, { metros: 4.1, ids: [1, 3] }, { metros: 2.15, ids: [2] }];

test('o cadastro-semente: toda Estrutura tem a sua variante do Núcleo e as sheer cortam 2 × altura + folga do tubo', () => {
  assert.equal(DE_PARA_VARIANTE.length, 34);
  assert.equal(new Set(DE_PARA_VARIANTE.map((x) => x[0])).size, 34);
  assert.equal(new Set(DE_PARA_VARIANTE.map((x) => x[1])).size, 34, 'uma variante não aponta para duas Estruturas');
  for (const [chave] of DE_PARA_VARIANTE) assert.ok(SEED.some((p) => p.chave === chave), `estrutura ${chave} existe no seed`);
  for (const [chave, , nova] of SHEER_ALTURA_DOBRO) {
    const alt = SEED.find((p) => p.chave === chave).cortes.find((c) => /tecido/i.test(c.nome) && c.dim === 'A');
    assert.equal(alt.formula.replace(/\s/g, ''), nova.replace(/\s/g, ''), `${chave}: o seed já traz a fórmula certa`);
  }
  // nenhuma outra estrutura sheer ficou para trás
  const sheer = SEED.filter((p) => /sheer/i.test(p.chave)).map((p) => p.chave).sort();
  assert.deepEqual(sheer, SHEER_ALTURA_DOBRO.map((x) => x[0]).sort());
});

test('cortes dos perfis pela Estrutura do PCP, conferidos com o Núcleo: mesmas medidas, com a regra em palavras', () => {
  const d = montarProducao(pedido(DEF, { rolos: ROLOS }));
  const p = peca(d, 1);
  assert.deepEqual(p.estrutura, { id: idDa('soft-sheer-bando-vision'), nome: 'Soft Sheer Arco-Íris — Bandô Vision', origem: 'variante' });
  assert.equal(p.fonte_cortes, 'estrutura');
  assert.deepEqual(p.cortes.map((c) => [c.comp, c.cm, c.qtd, c.regra, c.conf, c.origem]), [
    ['Bandô Vision', 122.6, 1, 'largura − 0,6 cm', 'igual', 'estrutura'],
    ['Tubo 32mm Natural', 120.4, 1, 'largura − 2,8 cm', 'igual', 'estrutura'],
    ['Base Sheer (Duo)', 120.4, 1, 'largura − 2,8 cm', 'igual', 'estrutura'],
    ['Rolete da Base Duo', 120, 1, 'largura − 3,2 cm', 'igual', 'estrutura'],
  ]);
  // o tecido: a medida é a do plano do Núcleo (é ele que compra o tecido); a Estrutura confere
  assert.deepEqual([p.tecido.corte_largura_cm, p.tecido.corte_altura_cm, p.tecido.largura_como, p.tecido.altura_como], [120.2, 410, 'largura − 3 cm', '2 × altura + 15 cm']);
  assert.deepEqual(p.tecido.conf, { largura: 'igual', altura: 'igual', pcp_largura_cm: 120.2, pcp_altura_cm: 410 });
  assert.deepEqual(d.conferencia.linhas, { comparadas: 30, iguais: 30, diferentes: 0, so_estrutura: 0, so_nucleo: 0 });
  assert.deepEqual([d.conferencia.fonte, d.conferencia.pecas, d.conferencia.com_estrutura, d.conferencia.conferidas, d.conferencia.divergentes], ['estrutura', 5, 5, 5, 0]);
  assert.deepEqual(d.conferencia.divergencias, []);
  assert.equal(d.avisos.some((a) => /CONFERÊNCIA/.test(a.texto)), false);
  // as barras: 6 m do cadastro do PCP; o perfil agrupa pelo nome do corte e diz a regra
  const bando = d.perfis.find((x) => x.perfil === 'Bandô Vision');
  assert.deepEqual([bando.barra_m, bando.barra_origem, bando.origem, bando.cor, bando.cortes], [6, 'estrutura', 'estrutura', 'Branco', 4]);
  assert.deepEqual(bando.regras, [{ como: 'largura − 0,6 cm', cortes: 4 }]);
  const tubo = d.perfis.find((x) => x.perfil === 'Tubo 32mm Natural');
  assert.deepEqual(tubo.regras, [{ como: 'largura − 2,8 cm', cortes: 4 }, { como: 'largura − 2,2 cm', cortes: 1 }], 'bandô e trilho plus descontam diferente do mesmo tubo');
});

test('parâmetro fonte_cortes = núcleo: as linhas impressas são as do Núcleo; a Estrutura segue conferindo e dando os materiais', () => {
  const d = montarProducao({ ...pedido(DEF, { rolos: ROLOS }), cfg: producaoCfg({ fonte_cortes: 'nucleo' }) });
  const p = peca(d, 1);
  assert.equal(p.fonte_cortes, 'nucleo');
  assert.deepEqual(p.cortes.map((c) => [c.comp, c.cm, c.origem, c.regra]), [
    ['Bandô Vision', 122.6, 'nucleo', 'largura − 0,6 cm'], ['Tubo 32mm', 120.4, 'nucleo', 'largura − 2,8 cm'],
    ['Base Sheer', 120.4, 'nucleo', 'largura − 2,8 cm'], ['Tubo rolete', 120, 'nucleo', 'largura − 3,2 cm'],
  ]);
  assert.equal(d.conferencia.fonte, 'nucleo');
  assert.equal(d.conferencia.linhas.iguais, 30);
  assert.ok(d.separacao.producao.some((m) => m.nome === 'Comando Mini'), 'a separação é sempre a da Estrutura do PCP');
});

test('divergência entre os dois cadastros: aparece por REGRA (não por peça), com o exemplo, e avisa nos documentos de corte', () => {
  const def = [
    { id: 1, item: 10, parte: 'A', comodo: 'Sala', L: 200, A: 180, variante: 'mot_sheer_plus_47' },
    { id: 2, item: 10, parte: 'A', comodo: 'Sala', L: 210, A: 180, variante: 'mot_sheer_plus_47' },
  ];
  const d = montarProducao(pedido(def));
  assert.equal(d.conferencia.divergencias.length, 1);
  const x = d.conferencia.divergencias[0];
  assert.deepEqual([x.tipo, x.linha, x.pcp, x.nucleo, x.delta_cm, x.pecas], ['medida', 'Base Duo', 'largura − 3,3 cm', 'Base Duo', 0.2, 2]);
  assert.deepEqual(x.exemplo, { peca: 'PP10-1', largura_cm: 200, altura_cm: 180, pcp_cm: 196.7, nucleo_cm: 196.9 });
  assert.equal(d.conferencia.divergentes, 2);
  const aviso = d.avisos.find((a) => /CONFERÊNCIA DOS CORTES/.test(a.texto));
  assert.deepEqual(aviso.docs, ['partes', 'perfis', 'tecido', 'montagem']);
  assert.match(aviso.texto, /Os perfis saem pelas medidas da Estrutura do PCP; o tecido, pelo plano do Núcleo/);
  // a peça diz que a linha difere e quanto o Núcleo daria
  const base = peca(d, 1).cortes.find((c) => c.comp === 'Base Duo');
  assert.deepEqual([base.cm, base.conf, base.nucleo_cm], [196.7, 'difere', 196.9]);
});

test('o PCP escolheu no item uma Estrutura (intermediária): vale a dele; o plano é pedido ao Núcleo pela variante dessa Estrutura', () => {
  const def = [
    { id: 1, item: 10, parte: 'A', comodo: 'Sala', L: 150, A: 120, variante: 'soft_sheer_bando' },
    { id: 2, item: 11, parte: 'A', comodo: 'Sala', L: 150, A: 120, variante: 'soft_sheer_bando', estrutura: idDa('intermed-bv-32-sheer') },
  ];
  const ped = pedido(def);
  assert.deepEqual(planoComoAVenda(ped), {
    1: { variante: 'soft_sheer_bando', produto_sku: 'soft_sheer', modo: 'manual' },
    2: { variante: 'int_bv_32_sheer', produto_sku: 'soft_sheer', modo: 'manual' },
  });
  // o Núcleo respondeu a peça 2 já pela variante da Estrutura do item
  ped.plano.ambientes[0].pecas[1] = { ...ped.plano.ambientes[0].pecas[1], variante: 'int_bv_32_sheer', plano: { nome: 'Intermediária BV 32 — Sheer', linhas: linhas('int_bv_32_sheer', 150, 120) } };
  const d = montarProducao(ped);
  assert.deepEqual(peca(d, 2).estrutura, { id: idDa('intermed-bv-32-sheer'), nome: 'Intermediária Bandô Vision 32mm — Sheer', origem: 'item' });
  assert.deepEqual(peca(d, 2).cortes.map((c) => c.cm), [149.4, 147.7, 147.7, 147.3], 'os descontos da intermediária (tubo L − 2,3)');
  // 09/12/2026: além da contagem, QUAIS itens e peças (achar a escolha errada num pedido grande) e a Estrutura da venda
  assert.deepEqual(d.conferencia.estrutura_do_item_difere, [{
    estrutura: 'Intermediária Bandô Vision 32mm — Sheer', estrutura_id: idDa('intermed-bv-32-sheer'), variante: 'soft_sheer_bando',
    venda_estrutura: { id: idDa('soft-sheer-bando-vision'), nome: 'Soft Sheer Arco-Íris — Bandô Vision' }, venda_candidatas: [], pecas: 1,
    itens: [{ item_id: 11, item_seq: 2, produto: 'Rolô', parte: 'Pedido inteiro', comodo: 'Sala', pecas: ['PP11-2'] }],
  }]);
  assert.equal(d.conferencia.conferidas, 1, 'a peça do item escolhido não entra na comparação regra a regra');
  // peça sem resposta na lista (ou troca de tela) fica de fora: o plano resolve como sempre
  assert.deepEqual(planoComoAVenda(pedido([{ id: 9, item: 1, parte: 'A', comodo: 'x', L: 100, A: 100, variante: 'soft_sheer_bando', soTecido: true }])), {});
});

test('peça SEM Estrutura no PCP: segue pelo Núcleo, é contada na conferência e a separação cai na receita do Núcleo', () => {
  const def = [{ id: 1, item: 10, parte: 'A', comodo: 'Sala', L: 150, A: 120, variante: 'mot_vis_plus_47' }];
  const d = montarProducao(pedido(def));
  const p = peca(d, 1);
  assert.equal(p.estrutura, null);
  assert.equal(p.fonte_cortes, 'nucleo');
  assert.deepEqual(p.cortes.map((c) => c.comp), ['Trilho Plus', 'Tubo 47mm branco', 'Base Shangrilá']);
  assert.deepEqual(d.conferencia.sem_estrutura, [{ variante: 'mot_vis_plus_47', plano: 'mot_vis_plus_47', motivo: 'sem_estrutura', candidatas: [], pecas: 1 }]);
  assert.ok(d.avisos.some((a) => /sem Estrutura do Produto no PCP/.test(a.texto)));
  // os materiais: a receita do Núcleo, com o destino pelo nome
  assert.deepEqual(d.separacao.producao.map((m) => [m.nome, m.qtd, m.origem]), [['COMANDO ROLÔ 32MM', 1, 'nucleo']]);
  assert.deepEqual(d.separacao.instalacao.map((m) => [m.nome, m.qtd, m.origem]), [['BUCHA 5MM DE INSTALAÇÃO', 3, 'nucleo']]);
});

test('SEPARAÇÃO: os materiais da Estrutura do PCP por parte e no pedido, PRODUÇÃO × INSTALAÇÃO, e o kit de cada peça', () => {
  const d = montarProducao(pedido(DEF, { rolos: ROLOS }));
  const p1 = d.partes.find((p) => p.parte === 'PARTE 1');
  const mapa = (l) => Object.fromEntries(l.map((m) => [m.nome, m.qtd]));
  assert.deepEqual(mapa(p1.separacao.producao), {
    'Comando Mini': 2, 'Pingente Top Lux c/ Gravação': 2, 'Ponta Oposta 32mm s/ Acionamento': 2, 'Suporte Pino Retrátil Médio': 2, 'Suporte X10 Médio': 2,
    'Tampa Base Duo': 4, 'Tampa Vision Rolo 1720 Lisa (Tampa do Bandô Vision)': 2, 'Tampa do Rolete Duo': 4,
  });
  assert.deepEqual(mapa(p1.separacao.instalacao), { 'Garra p/ Bandô Vision': 9 }, 'garrasPorLargura: 123,2 → 3 · 250 → 6');
  assert.equal(p1.separacao.producao.every((m) => m.origem === 'estrutura' && m.un === 'un'), true);
  // o kit: o que cada peça leva; a garra varia com a largura
  assert.equal(p1.kits.length, 1);
  assert.deepEqual([p1.kits[0].estrutura, p1.kits[0].pecas], ['Soft Sheer Arco-Íris — Bandô Vision', 2]);
  assert.deepEqual(p1.kits[0].itens.find((i) => i.nome === 'Tampa Base Duo'), { nome: 'Tampa Base Duo', un: 'un', destino: 'producao', qtd: 2 });
  assert.deepEqual(p1.kits[0].itens.find((i) => /Garra/.test(i.nome)), { nome: 'Garra p/ Bandô Vision', un: 'un', destino: 'instalacao', varia: true, min: 3, max: 6 });
  // no pedido: a soma das partes
  assert.equal(d.separacao.producao.find((m) => m.nome === 'Comando Mini').qtd, 5);
  assert.equal(d.separacao.instalacao.find((m) => m.nome === 'Garra p/ Bandô Vision').qtd, 9 + 2 + 4);
  assert.equal(d.separacao.instalacao.find((m) => m.nome === 'Garra 40mm Branca').qtd, 3);
  // a receita do Núcleo segue disponível para a compra (códigos)
  assert.ok(p1.componentes.some((m) => m.sku === 'soft_comando32'));
  // o destino do cadastro vence o padrão; palavra do parâmetro muda o padrão
  const comSuporte = montarProducao({ ...pedido(DEF), cfg: producaoCfg({ instalacao_palavras: ['garra', 'suporte'] }) });
  assert.ok(comSuporte.separacao.instalacao.some((m) => m.nome === 'Suporte X10 Médio'));
  assert.deepEqual(separacaoDasPecas([]), { separacao: { producao: [], instalacao: [] }, kits: [] });
});

test('RODADAS: num pedido por partes os rolos e as barras saem na ordem das partes — ao fim da rodada k as partes 1…k estão cortadas', () => {
  const d = montarProducao(pedido(DEF, { rolos: ROLOS }));
  assert.equal(d.sequencia, 'partes');
  const l = d.tecido[0].larguras[0];
  // o plano do Núcleo vinha: rolo 1 = peças 5 e 4 (partes 3 e 2) · rolo 2 = peças 1 e 3 (partes 1 e 2) · rolo 3 = peça 2 (parte 1)
  assert.deepEqual(l.rolos.map((r) => [r.n, r.rodada, r.usado_m, r.partes.map((x) => `${x.parte}:${x.pecas}`).join(' ')]), [
    [1, 1, 4.1, 'PARTE 1:1 PARTE 2:1'], [2, 1, 2.15, 'PARTE 1:1'], [3, 2, 2.55, 'PARTE 2:1 PARTE 3:1'],
  ], 'renumerados na ordem de corte; o consumo de cada rolo é o mesmo');
  assert.deepEqual(l.rolos.flatMap((r) => r.faixas.map((f) => f.n)), [1, 2, 3]);
  assert.deepEqual([peca(d, 1).tecido.rolo_n, peca(d, 2).tecido.rolo_n, peca(d, 5).tecido.rolo_n, peca(d, 5).tecido.faixa_n, peca(d, 5).tecido.rodada], [1, 2, 3, 3, 2]);
  // as barras: a rodada da barra é a menor parte que ela tem; numeradas na ordem de corte
  for (const x of d.perfis) { assert.deepEqual(x.barras.map((b) => b.n), x.barras.map((_, i) => i + 1)); assert.deepEqual(x.barras.map((b) => b.rodada), [...x.barras.map((b) => b.rodada)].sort((a, b) => a - b)); }
  // as rodadas e o que cada uma libera
  assert.deepEqual(d.rodadas.map((r) => [r.n, r.parte, r.tecido.map((t) => t.rolos.join(',')).join('|'), r.libera.join(',')]), [
    [1, 'PARTE 1', '1,2', 'PARTE 1'], [2, 'PARTE 2', '3', 'PARTE 2,PARTE 3'], [3, 'PARTE 3', '', ''],
  ], 'a PARTE 3 já sai toda cortada na rodada 2');
  assert.deepEqual(d.partes.map((p) => [p.parte, p.rodada, p.cortada_na_rodada, p.corte.rolos]), [['PARTE 1', 1, 1, 2], ['PARTE 2', 2, 2, 2], ['PARTE 3', 3, 2, 1]]);
  // propriedade: toda peça fica cortada numa rodada ≤ a da parte dela
  for (const p of d.pecas) assert.ok(p.rodada_do_corte <= d.partes.find((x) => x.parte === p.parte).rodada);
});

test('RODADAS: a ordem de prioridade é do PCP; sequência "pedido" e pedido comum não mexem na ordem do plano', () => {
  const ped = pedido(DEF, { rolos: ROLOS });
  const inv = montarProducao({ ...ped, ordemPartes: ['PARTE 3', 'PARTE 1'] });
  assert.deepEqual(inv.partes.map((p) => [p.parte, p.rodada]), [['PARTE 3', 1], ['PARTE 1', 2], ['PARTE 2', 3]]);
  assert.deepEqual(inv.tecido[0].larguras[0].rolos.map((r) => [r.n, r.rodada, r.usado_m]), [[1, 1, 2.55], [2, 2, 4.1], [3, 2, 2.15]]);
  assert.deepEqual(prioridadeDasPartes(['PARTE 10', 'PARTE 2', 'PARTE 1'], ['PARTE 10', 'não existe']), ['PARTE 10', 'PARTE 1', 'PARTE 2']);
  const semRodadas = montarProducao({ ...ped, cfg: producaoCfg({ sequencia_de_corte: 'pedido' }) });
  assert.equal(semRodadas.sequencia, 'pedido');
  assert.deepEqual(semRodadas.rodadas, []);
  assert.deepEqual(semRodadas.tecido[0].larguras[0].rolos.map((r) => [r.n, r.usado_m]), [[1, 2.55], [2, 4.1], [3, 2.15]], 'a ordem do plano do Núcleo');
  // pedido comum (uma parte só): sem rodadas
  const comum = montarProducao({ ...pedido(DEF.map((p) => ({ ...p, parte: p.comodo })), { rolos: ROLOS }), porPartes: false });
  assert.equal(comum.sequencia, 'pedido');
  assert.equal(comum.partes.length, 1);
});

test('ANDAMENTO: a parte só pode ser montada com TODAS as peças dela cortadas (setores de corte da fábrica)', () => {
  const T = '2026-11-29T10:00:00Z';
  const def = DEF.map((p) => ({ ...p, etapas: p.id === 1 ? [{ setor_id: 1, inicio: T, fim: T }] : (p.id === 2 ? [{ setor_id: 1, inicio: T, fim: null }] : (p.parte === 'PARTE 2' ? [{ setor_id: 1, inicio: T, fim: T }] : [])) }));
  const d = montarProducao(pedido(def));
  const a = (nome) => d.partes.find((p) => p.parte === nome).andamento;
  assert.deepEqual([a('PARTE 1').cortadas, a('PARTE 1').pode_montar], [1, false]);
  assert.deepEqual([a('PARTE 2').cortadas, a('PARTE 2').pode_montar], [2, true]);
  assert.deepEqual([a('PARTE 3').cortadas, a('PARTE 3').pode_montar], [0, false]);
  assert.equal(andamentoDasPecas([], SETORES).pode_montar, false);
});

test('SETORES DE CORTE: o parâmetro manda; senão os marcados no cadastro; senão os de nome "Corte…"; sem nenhum, não se sabe', () => {
  const T = '2026-11-29T10:00:00Z';
  const fabrica = [{ id: 1, nome: 'Corte Tecido' }, { id: 2, nome: 'Serra dos perfis' }, { id: 3, nome: 'Montagem', ordem_corte: true }, { id: 4, nome: 'Embalagem' }];
  // 1º o parâmetro: tecido E perfis (a peça só conta cortada quando passou pelos DOIS)
  assert.deepEqual(setoresDeCorte(fabrica, [1, 2]), { ids: [1, 2], nomes: ['Corte Tecido', 'Serra dos perfis'], pelo: 'parametro' });
  const soTecido = [{ etapas: [{ setor_id: 1, inicio: T, fim: T }] }];
  const osDois = [{ etapas: [{ setor_id: 1, inicio: T, fim: T }, { setor_id: 2, inicio: T, fim: T }] }];
  assert.equal(andamentoDasPecas(soTecido, fabrica, { setoresCorte: [1, 2] }).pode_montar, false);
  assert.equal(andamentoDasPecas(osDois, fabrica, { setoresCorte: [1, 2] }).pode_montar, true);
  assert.deepEqual(andamentoDasPecas(osDois, fabrica, { setoresCorte: [1, 2] }).corte, {
    setores: ['Corte Tecido', 'Serra dos perfis'], pelo: 'parametro',
    o_que: [{ setor: 'Corte Tecido', corta: 'tecido' }, { setor: 'Serra dos perfis', corta: 'perfis' }], sem_roteiro: 1,
  });
  // setor do parâmetro que não existe mais é ignorado; sem nenhum válido cai no automático
  assert.equal(setoresDeCorte(fabrica, [99]).pelo, 'cadastro');
  // 2º o cadastro (a regra da Necessidade): os marcados "imprime ordem de corte"
  assert.deepEqual(setoresDeCorte(fabrica).ids, [3]);
  // 3º o nome — "Recorte" não é corte; "Corte" e "Mesa de corte" são
  const semMarca = [{ id: 1, nome: 'Mesa de Corte' }, { id: 2, nome: 'Recorte' }, { id: 3, nome: 'CORTE PERFIL' }, { id: 4, nome: 'Montagem' }];
  assert.deepEqual(setoresDeCorte(semMarca), { ids: [1, 3], nomes: ['Mesa de Corte', 'CORTE PERFIL'], pelo: 'nome' });
  assert.equal(andamentoDasPecas([{ etapas: [] }], [{ id: 1, nome: 'Corte' }]).pode_montar, false);
  // sem setor de corte nenhum não dá para saber
  const nada = andamentoDasPecas([{ etapas: [] }], [{ id: 1, nome: 'Montagem' }]);
  assert.deepEqual([nada.cortadas, nada.pode_montar, nada.corte.pelo], [null, null, null]);
  // o parâmetro é lido da configuração gravada (lixo não entra)
  assert.deepEqual(producaoCfg({ setores_de_corte: [2, '3', 'x', -1, 2] }).setores_de_corte, [2, 3]);
  assert.deepEqual(producaoCfg({}).setores_de_corte, []);
});

test('BARRAS: cores de perfil diferentes não dividem barra; a perda da serra é parâmetro', () => {
  const def = [
    { id: 1, item: 10, parte: 'A', comodo: 'Sala', L: 150, A: 120, variante: 'soft_sheer_bando', cor: 'Branco' },
    { id: 2, item: 11, parte: 'A', comodo: 'Sala', L: 150, A: 120, variante: 'soft_sheer_bando', cor: 'Preto' },
    { id: 3, item: 12, parte: 'A', comodo: 'Sala', L: 150, A: 120, variante: 'soft_sheer_bando', cor: null },
  ];
  const d = montarProducao(pedido(def));
  assert.deepEqual(d.perfis.filter((x) => x.perfil.startsWith('Bandô Vision')).map((x) => [x.perfil, x.cor, x.cortes]).sort(), [
    ['Bandô Vision — Branco', 'Branco', 1], ['Bandô Vision — Preto', 'Preto', 1], ['Bandô Vision — sem cor informada', null, 1],
  ]);
  const junto = montarProducao({ ...pedido(def), cfg: producaoCfg({ barras_por_cor: false }) });
  assert.equal(junto.perfis.find((x) => x.perfil === 'Bandô Vision').cortes, 3);
  // perfil SEM COR (o nome traz uma das palavras do parâmetro — padrão "natural"): uma fila de barras só, com os
  // cortes das três peças; tirando a palavra, ele também se separa por cor
  const naturais = d.perfis.filter((x) => /natural/i.test(x.perfil));
  assert.ok(naturais.length >= 1, 'a estrutura de teste tem um perfil "Natural"');
  for (const x of naturais) { assert.ok(!/ — /.test(x.perfil), `"${x.perfil}" não leva a cor no nome`); assert.equal(x.cortes % 3, 0, 'os cortes das três peças ficam juntos'); assert.equal(x.cor, null); }
  const tudoPorCor = montarProducao({ ...pedido(def), cfg: producaoCfg({ barras_sem_cor_palavras: [] }) });
  assert.ok(tudoPorCor.perfis.filter((x) => /natural/i.test(x.perfil)).every((x) => / — /.test(x.perfil)), 'lista vazia: todo perfil se separa por cor');
  assert.deepEqual(producaoCfg({ barras_sem_cor_palavras: [' Natural ', 'TUBO', 'tubo', ''] }).barras_sem_cor_palavras, ['natural', 'tubo']);
  assert.deepEqual(producaoCfg({}).barras_sem_cor_palavras, ['natural']);
  // uma cor só (ou só uma informada): nada muda no nome do perfil
  assert.ok(montarProducao(pedido(def.slice(0, 1))).perfis.some((x) => x.perfil === 'Bandô Vision'));
  assert.ok(montarProducao(pedido([def[0], def[2]])).perfis.some((x) => x.perfil === 'Bandô Vision'));
  // serra: 4 cortes de 150 numa barra de 600 — sem perda cabem os 4; com 3 mm por corte, só 3
  const cortes = [1, 2, 3, 4].map((id) => ({ cm: 150, id }));
  assert.equal(encaixarBarras(cortes, 600).n_barras, 1);
  assert.equal(encaixarBarras(cortes, 600, { serraCm: 0.3 }).n_barras, 2);
  assert.deepEqual(encaixarBarras(cortes, 600, { serraCm: 0.3 }).barras.map((b) => [b.cortes.length, b.sobra_cm]), [[3, 149.1], [1, 449.7]]);
  assert.equal(encaixarBarras([{ cm: 600, id: 1 }], 600, { serraCm: 0.3 }).n_barras, 1, 'o corte do tamanho da barra cabe (não há disco depois dele)');
  const comSerra = montarProducao({ ...pedido(DEF), cfg: producaoCfg({ serra_mm: 3 }) });
  assert.ok(comSerra.perfis.reduce((s, x) => s + x.n_barras, 0) >= montarProducao(pedido(DEF)).perfis.reduce((s, x) => s + x.n_barras, 0));
});

test('Romana pela Estrutura: varetas com a quantidade da fórmula, medidas de montagem e o que só o Núcleo sabe', () => {
  const def = [{ id: 1, item: 10, parte: 'A', comodo: 'Sala', L: 150, A: 200, variante: 'romana' }];
  const d = montarProducao(pedido(def));
  const p = peca(d, 1);
  assert.equal(p.estrutura.nome, 'Romana — Padrão (parede)');
  assert.deepEqual(p.cortes.find((c) => c.comp === 'Vareta Romana'), { comp: 'Vareta Romana', perfil: 'Vareta Romana', cm: 148.8, qtd: 8, barra_m: 6, origem: 'estrutura', regra: 'largura − 1,2 cm', conf: 'igual' });
  assert.equal(d.perfis.find((x) => x.perfil === 'Vareta Romana').cortes, 8, '8 varetas = 8 cortes de barra');
  // o que só o Núcleo tem sai como informação, sem virar corte
  assert.deepEqual(p.medidas.filter((m) => m.origem === 'nucleo').map((m) => [m.comp, m.formula]), [['Tamanho dos gomos', 'H/(nGomos+1)+1'], ['Qtd. varetas', 'por faixa de altura']]);
  assert.deepEqual(d.conferencia.divergencias.map((x) => [x.tipo, x.linha]), [['so_nucleo', 'Qtd. varetas'], ['so_nucleo', 'Tamanho dos gomos'], ['texto', 'Tecido (Altura)']]);
  assert.equal(d.conferencia.divergentes, 0, 'texto e "só num cadastro" não são divergência de medida');
});

test('troca de tela e Núcleo fora: sem perfis nem materiais na troca; sem o plano do Núcleo a Estrutura dá os cortes', () => {
  const comTroca = pedido([{ ...DEF[0], soTecido: true }, DEF[1]]);
  const d = montarProducao(comTroca);
  assert.deepEqual(peca(d, 1).cortes, []);
  assert.equal(peca(d, 1).fonte_cortes, null);
  assert.equal(d.separacao.producao.find((m) => m.nome === 'Comando Mini').qtd, 1, 'só a peça 2');
  assert.equal(d.conferencia.pecas, 1);
  // Núcleo sem o plano por peça: a variante vem da lista e os cortes saem da Estrutura
  const semPlano = montarProducao({ ...pedido(DEF), plano: null });
  assert.equal(peca(semPlano, 1).fonte_cortes, 'estrutura');
  assert.deepEqual(peca(semPlano, 1).cortes.map((c) => [c.cm, c.conf]), [[122.6, 'so_estrutura'], [120.4, 'so_estrutura'], [120.4, 'so_estrutura'], [120, 'so_estrutura']]);
  assert.deepEqual([peca(semPlano, 1).tecido.corte_largura_cm, peca(semPlano, 1).tecido.corte_altura_cm, peca(semPlano, 1).tecido.altura_regra], [120.2, 410, 'estrutura']);
  assert.deepEqual(semPlano.fontes, { plano: false, lista: true, estruturas: 5 });
  assert.equal(semPlano.conferencia.conferidas, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(PRODUCAO_CFG_PADRAO)).sequencia_de_corte, 'partes');
});

test('DETALHES da peça para a montagem: os atributos da venda e as medidas extras, sem o acabamento e sem lixo', () => {
  assert.deepEqual(detalhesDaPeca(
    { acabamento: 'Com bandô', acionamento_lado: 'Direito', janela: 'J1', vazio: '', objeto: { a: 1 }, altura_menor: 1.2, lista: ['a', '', 'b'] },
    { comando: 120, furos: 4, modelo: 'X', nulo: null },
  ), [
    { rotulo: 'Lado do comando', texto: 'Direito' }, { rotulo: 'Janela', texto: 'J1' }, { rotulo: 'Altura menor', texto: '1.2' }, { rotulo: 'Lista', texto: 'a, b' },
    { rotulo: 'Comando', texto: '120,0 cm' }, { rotulo: 'Furos', texto: '4' }, { rotulo: 'Modelo', texto: 'X' },
  ]);
  assert.deepEqual(detalhesDaPeca(null, null), []);
  assert.deepEqual(detalhesDaPeca('texto', [1, 2]), []);
  // a peça do documento leva os detalhes (a montagem imprime)
  const def = DEF.map((p) => ({ ...p }));
  const ped = pedido(def);
  ped.itens[0].atributos = { ...(ped.itens[0].atributos || {}), acionamento_lado: 'Esquerdo' };
  ped.pecas[0].medidas = { comando: 150 };
  const d = montarProducao(ped);
  const p0 = d.pecas.find((p) => p.id === ped.pecas[0].id);
  assert.deepEqual(p0.detalhes, [{ rotulo: 'Lado do comando', texto: 'Esquerdo' }, { rotulo: 'Comando', texto: '150,0 cm' }]);
});

// ── revisão independente de 29/11/2026 ────────────────────────────────────────────────────────────
test('quantidade por fórmula que NÃO dá número (divisão por zero) ou absurda vira ERRO — nunca um laço sem fim', () => {
  const est = {
    id: 1, nome: 'X', unidade: 'cm',
    cortes: [
      { nome: 'Vareta', formula: 'L - 2', dim: 'L', barra: 6, qtdFormula: 'A / 0' },
      { nome: 'Tubo', formula: 'L - 3', dim: 'L', barra: 6, qtd: 1e9 },
      { nome: 'Base', formula: 'L - 3', dim: 'L', barra: 6, qtdFormula: 'A * 1000' },
      { nome: 'Bandô', formula: 'L - 1', dim: 'L', barra: 6, qtd: 2 },
    ],
    componentes: [{ nome: 'Garra', qtdFormula: 'L / 0' }, { nome: 'Rebite', qtdFormula: 'L * 100000' }, { nome: 'Suporte', qtd: 2 }],
  };
  const r = calcularPecaPelaEstrutura(est, { largura: 100, altura: 200, medidas: {} });
  assert.deepEqual(r.cortes.map((c) => [c.nome, c.qtd]), [['Vareta', 0], ['Tubo', 0], ['Base', 0], ['Bandô', 2]]);
  assert.deepEqual(r.componentes.map((c) => [c.nome, c.qtd]), [['Suporte', 2]]);
  assert.ok(r.erros.some((e) => /Vareta.*não deu um número/.test(e)), JSON.stringify(r.erros));
  assert.ok(r.erros.some((e) => /Tubo.*acima do teto/.test(e)) && r.erros.some((e) => /Base.*acima do teto/.test(e)));
  assert.ok(r.erros.some((e) => /Garra.*não deu um número/.test(e)) && r.erros.some((e) => /Rebite.*acima do teto/.test(e)));
  assert.ok(QTD_MAX_DO_CORTE >= 100);
});

test('conferência PCP × Núcleo: o MESMO nome casa primeiro — a divergência de verdade não some atrás de um nome só parecido', () => {
  const corte = (nome, cm) => ({ nome, papel: 'barra', dim: 'L', cm, qtd: 1, unidade: 'cm' });
  const r = conferirCortes(
    [corte('Base Duo', 116.7), corte('Rolete da Base Duo', 116.9)],
    [{ comp: 'Base Duo', medida: 116.9, base: 'L' }, { comp: 'Tubo rolete', medida: 116.5, base: 'L' }],
  );
  const base = r.cortes.find((c) => c.nome === 'Base Duo');
  assert.equal(base.conf.situacao, 'difere'); assert.equal(base.conf.delta_cm, 0.2);
  assert.equal(r.resumo.diferentes, 1);
  assert.equal(r.resumo.iguais, 0, 'o rolete não "rouba" a linha da Base Duo só porque a medida coincide');
});

test('setores de corte pelo NOME: a palavra "corte(s)" — "Cortina" não é setor de corte', () => {
  const s = (id, nome) => ({ id, nome });
  assert.deepEqual(setoresDeCorte([s(1, 'Corte'), s(2, 'Cortina'), s(3, 'Montagem')]).nomes, ['Corte']);
  assert.deepEqual(setoresDeCorte([s(1, 'Costura de cortina'), s(2, 'Cortes de perfil'), s(3, 'Corte/Tecido'), s(4, 'Recorte')]).nomes, ['Cortes de perfil', 'Corte/Tecido']);
});

test('MONTAGEM liberada: a peça conta como cortada pelos setores de corte DO ROTEIRO dela, ou quando já seguiu adiante', () => {
  const setores = [{ id: 1, nome: 'Corte Tecido', ordem: 1, ordem_corte: true }, { id: 2, nome: 'Corte Perfil', ordem: 2, ordem_corte: true }, { id: 3, nome: 'Montagem', ordem: 3 }, { id: 4, nome: 'Embalagem', ordem: 4 }];
  const fim = (...ids) => ids.map((setor_id) => ({ setor_id, inicio: 'x', fim: 'y' }));
  const completa = { etapas: fim(1, 2) };
  const trocaDeTela = { etapas: fim(1, 3) };                 // roteiro desconhecido: já tem a Montagem concluída
  const cortina = { roteiro: [1, 3, 4], etapas: fim(1) };    // o roteiro dela não tem o corte de perfil
  const terceirizada = { roteiro: [4], etapas: [] };         // roteiro sem setor de corte nenhum
  const embalada = { embalada: true, etapas: [] };
  const pendente = { etapas: fim(1) };                       // roteiro desconhecido e só o tecido cortado
  let a = andamentoDasPecas([completa, trocaDeTela, cortina, terceirizada, embalada, pendente], setores);
  assert.equal(a.cortadas, 5); assert.equal(a.pode_montar, false);
  a = andamentoDasPecas([completa, trocaDeTela, cortina, terceirizada, embalada], setores);
  assert.equal(a.cortadas, 5); assert.equal(a.pode_montar, true);
  // etapa concluída num setor ANTES do corte não conta como "seguiu adiante"
  const comSeparacao = [{ id: 9, nome: 'Separação', ordem: 0 }, ...setores];
  assert.equal(andamentoDasPecas([{ etapas: fim(9) }], comSeparacao).cortadas, 0);
});

test('PEÇA CORTADA no cadastro REAL da fábrica (servidor, 30/11/2026): 2 setores de corte da linha + 4 células marcadas "imprime ordem de corte"', () => {
  // a lista como o servidor a devolveu — os seis marcados contam como setor de corte no automático
  const F = [['Corte Perfil', 1], ['Corte Tecido RL', 1], ['Montagem', 0], ['Fechamento', 0], ['Embalagem', 0], ['PH50', 1], ['Cortina', 1], ['Bandô Vertical', 1], ['PH25mm', 1]]
    .map(([nome, corte], i) => ({ id: i + 1, nome, ordem: (i + 1) * 10, ordem_corte: !!corte }));
  assert.deepEqual(setoresDeCorte(F).nomes, ['Corte Perfil', 'Corte Tecido RL', 'PH50', 'Cortina', 'Bandô Vertical', 'PH25mm']);
  assert.deepEqual(F.filter((s) => s.ordem_corte).map((s) => oQueOSetorCorta(s.nome)), ['perfis', 'tecido', 'tudo', 'tudo', 'tudo', 'tudo']);
  const T = '2026-11-30T10:00:00Z';
  const fim = (...ids) => ids.map((setor_id) => ({ setor_id, inicio: T, fim: T }));
  const comecou = (setor_id) => ({ setor_id, inicio: T, fim: null });
  // o que a peça tem para cortar vem do PLANO do lote
  const rolo = { cortes: [{ perfil: 'Tubo 32mm' }], tecido: { rolo_m: 2.2 } };
  const trocaDeTela = { cortes: [], tecido: { rolo_m: 2.2 } };
  const cortina = { cortes: [], tecido: { rolo_m: null, fora_do_plano: true } };
  assert.deepEqual([oQueAPecaCorta(rolo), oQueAPecaCorta(trocaDeTela), oQueAPecaCorta(cortina), oQueAPecaCorta({}), oQueAPecaCorta({ cortes: [], tecido: { rolo_m: null, fora_do_plano: false } })],
    [{ tecido: true, perfis: true }, { tecido: true, perfis: false }, { tecido: true, perfis: false }, null, null]);
  const cortada = (p, opts) => andamentoDasPecas([p], F, opts).cortadas === 1;

  // ── SEM roteiro na Estrutura (o que a réplica tem; a regra antiga exigia os SEIS setores: nunca)
  assert.equal(cortada({ ...rolo, etapas: [] }), false);
  assert.equal(cortada({ ...rolo, etapas: fim(1) }), false, 'só os perfis cortados');
  assert.equal(cortada({ ...rolo, etapas: fim(2) }), false, 'só o tecido cortado');
  assert.equal(cortada({ ...rolo, etapas: fim(1, 2) }), true, 'perfis + tecido: a peça de rolô não passa pelas células');
  assert.equal(cortada({ ...rolo, etapas: [...fim(1), comecou(2)] }), false, 'o tecido ainda está sendo cortado');
  assert.equal(cortada({ ...trocaDeTela, etapas: fim(2) }), true, 'troca de tela: não tem perfil para cortar');
  assert.equal(cortada({ ...trocaDeTela, etapas: fim(1) }), false);
  assert.equal(cortada({ ...rolo, etapas: fim(6) }), true, 'célula da PH50 concluída: ela corta o que a peça levar');
  assert.equal(cortada({ ...rolo, etapas: [comecou(6)] }), false);
  assert.equal(cortada({ ...cortina, etapas: fim(7) }), true);
  assert.equal(cortada({ etapas: fim(1) }), false, 'o plano não diz nada da peça: vale "os dois"');
  assert.equal(cortada({ etapas: fim(1, 2) }), true);
  assert.equal(cortada({ ...rolo, etapas: fim(3) }), true, 'bipou a Montagem sem bipar o corte: seguiu adiante');
  assert.equal(cortada({ ...rolo, embalada: true, etapas: [] }), true);
  // `precisa` (o que o plano EMITIDO diz) vence os campos da peça
  assert.equal(cortada({ ...rolo, precisa: { tecido: true, perfis: false }, etapas: fim(2) }), true);
  assert.equal(cortada({ ...trocaDeTela, precisa: null, etapas: fim(2) }), false);

  // ── COM o roteiro cadastrado: TODOS os setores de corte do roteiro que cortam algo que a peça tem
  const R = [1, 2, 3, 4, 5];
  assert.equal(cortada({ ...rolo, roteiro: R, etapas: fim(1) }), false);
  assert.equal(cortada({ ...rolo, roteiro: R, etapas: fim(1, 2) }), true);
  assert.equal(cortada({ ...trocaDeTela, roteiro: R, etapas: fim(2) }), true, 'a troca de tela não espera o corte de perfil do roteiro da estrutura');
  assert.equal(cortada({ ...rolo, roteiro: [6, 5], etapas: fim(6) }), true);
  assert.equal(cortada({ ...rolo, roteiro: [6, 5], etapas: fim(1, 2) }), false, 'o roteiro manda: é a célula');
  assert.equal(cortada({ ...rolo, roteiro: R, etapas: fim(3) }), true, 'Montagem concluída vem depois do corte DELA (antes a conta olhava a última célula)');

  // ── com o PARÂMETRO nos dois setores da linha: a célula vem depois do corte → seguiu adiante
  const P = { setoresCorte: [1, 2] };
  assert.equal(cortada({ ...rolo, etapas: fim(1, 2) }, P), true);
  assert.equal(cortada({ ...rolo, etapas: fim(6) }, P), true);
  assert.equal(cortada({ ...rolo, etapas: [comecou(6)] }, P), false);

  // a parte: 3 peças de rolô e uma troca de tela
  const a = andamentoDasPecas([{ ...rolo, etapas: fim(1, 2) }, { ...rolo, etapas: fim(1, 2, 3) }, { ...rolo, etapas: fim(1) }, { ...trocaDeTela, etapas: fim(2) }], F);
  assert.deepEqual([a.cortadas, a.pode_montar, a.corte.sem_roteiro, a.corte.pelo], [3, false, 4, 'cadastro']);
  assert.deepEqual(a.corte.o_que.map((x) => `${x.setor}:${x.corta}`), ['Corte Perfil:perfis', 'Corte Tecido RL:tecido', 'PH50:tudo', 'Cortina:tudo', 'Bandô Vertical:tudo', 'PH25mm:tudo']);
});

test('PEÇA CORTADA: corte geral ("Corte") corta tudo; setor só de tecido não segura a peça que só tem perfil', () => {
  const fim = (...ids) => ids.map((setor_id) => ({ setor_id, inicio: 'x', fim: 'y' }));
  const rolo = { cortes: [{}], tecido: { rolo_m: 2 } };
  // a fábrica da réplica: um setor "Corte" para tudo — igual a antes
  const um = [{ id: 1, nome: 'Corte', ordem: 10 }, { id: 2, nome: 'Montagem', ordem: 20 }];
  assert.equal(andamentoDasPecas([{ ...rolo, etapas: [] }], um).cortadas, 0);
  assert.equal(andamentoDasPecas([{ ...rolo, etapas: fim(1) }], um).cortadas, 1);
  // dois cortes gerais com o roteiro cadastrado: os DOIS; sem roteiro basta um (não se sabe se são etapas ou células)
  const dois = [{ id: 1, nome: 'Corte A', ordem: 10 }, { id: 2, nome: 'Corte B', ordem: 20 }, { id: 3, nome: 'Montagem', ordem: 30 }];
  assert.equal(andamentoDasPecas([{ ...rolo, roteiro: [1, 2, 3], etapas: fim(1) }], dois).cortadas, 0);
  assert.equal(andamentoDasPecas([{ ...rolo, roteiro: [1, 2, 3], etapas: fim(1, 2) }], dois).cortadas, 1);
  assert.equal(andamentoDasPecas([{ ...rolo, etapas: fim(1) }], dois).cortadas, 1);
  // só existe setor de corte de TECIDO: a peça que só tem perfil não fica esperando por ele
  const soTecido = [{ id: 1, nome: 'Mesa de corte do tecido', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
  assert.equal(andamentoDasPecas([{ cortes: [{}], tecido: { rolo_m: null }, etapas: [] }], soTecido).cortadas, 1);
  assert.equal(andamentoDasPecas([{ ...rolo, etapas: [] }], soTecido).cortadas, 0);
  assert.deepEqual(['Mesa de Tela', 'Serra', 'Corte de Alumínio', 'Barras', 'Cortina', 'Corte', 'Tecelagem'].map(oQueOSetorCorta), ['tecido', 'perfis', 'perfis', 'perfis', 'tudo', 'tudo', 'tudo']);
});

test('COLUNAS DO ANDAMENTO: só os setores por onde as peças do pedido passam (a fábrica com células não cabe na folha)', () => {
  const F = [['Corte Perfil', 1], ['Corte Tecido RL', 1], ['Montagem', 0], ['Fechamento', 0], ['Embalagem', 0], ['PH50', 1], ['Cortina', 1], ['Bandô Vertical', 1], ['PH25mm', 1]]
    .map(([nome, corte], i) => ({ id: i + 1, nome, ordem: (i + 1) * 10, ordem_corte: !!corte }));
  const nomes = (ids) => ids.map((id) => F.find((s) => s.id === id).nome);
  const rolo = { cortes: [{}], tecido: { rolo_m: 2.2 }, etapas: [] };
  const trocaDeTela = { cortes: [], tecido: { rolo_m: 2.2 }, etapas: [] };
  // pedido de rolô sem roteiro: a linha de rolô — as quatro células ficam de fora
  assert.deepEqual(nomes(setoresDasPecas([rolo, rolo], F)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
  // só troca de tela: nem o corte de perfil
  assert.deepEqual(nomes(setoresDasPecas([trocaDeTela], F)), ['Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
  // uma peça foi bipada na célula da PH50: a coluna aparece
  assert.deepEqual(nomes(setoresDasPecas([rolo, { ...rolo, etapas: [{ setor_id: 6, inicio: 'x', fim: null }] }], F)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem', 'PH50']);
  // com o roteiro cadastrado valem os setores do roteiro (a célula e a embalagem)
  assert.deepEqual(nomes(setoresDasPecas([{ ...rolo, roteiro: [6, 5] }], F)), ['Embalagem', 'PH50']);
  assert.deepEqual(nomes(setoresDasPecas([{ ...rolo, roteiro: [6, 5] }, rolo], F)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem', 'PH50']);
  // o plano não diz o que a peça corta: como se tivesse os dois
  assert.deepEqual(nomes(setoresDasPecas([{ etapas: [] }], F)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
  // fábrica só com o corte de PERFIL próprio: o tecido sai na célula / corte geral — ela entra
  const semTecido = F.filter((s) => s.nome !== 'Corte Tecido RL');
  assert.ok(setoresDasPecas([rolo], semTecido).length === semTecido.length, 'sem setor próprio para o tecido, as células são o caminho');
  // a fábrica da réplica (um "Corte" geral): todos os setores, como sempre
  const R = [{ id: 1, nome: 'Corte', ordem: 10 }, { id: 2, nome: 'Montagem', ordem: 20 }, { id: 3, nome: 'Acabamento', ordem: 30 }, { id: 4, nome: 'Embalagem', ordem: 40 }];
  assert.deepEqual(setoresDasPecas([rolo], R), [1, 2, 3, 4]);
  // sem peça, ou sem setor de corte identificado: todos
  assert.deepEqual(setoresDasPecas([], F).length, 9);
  assert.deepEqual(setoresDasPecas([rolo], [{ id: 1, nome: 'Montagem' }, { id: 2, nome: 'Embalagem' }]), [1, 2]);
  // o lote devolve a lista (e a página só desenha essas colunas)
  const d = montarProducao({ ...pedido(DEF), setores: F });
  assert.deepEqual(nomes(d.setores_do_pedido), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
});

test('CAMINHO DAS LINHAS sem Estrutura: só setor que existe, na ordem escrita, com o nome do cadastro', () => {
  const setores = [{ id: 1, nome: 'Corte Perfil' }, { id: 4, nome: 'Embalagem' }, { id: 7, nome: 'Cortina' }, { id: 5, nome: 'Bandô Vertical' }];
  const L = ['cortina', 'fixa', 'celular', 'vertical', 'toldo'];
  // texto da tela (vírgula, ponto e vírgula, seta) ou lista; maiúsculas não contam; o nome gravado é o do cadastro
  assert.deepEqual(conferirRoteirosDasLinhas({ cortina: ' cortina ,  EMBALAGEM ' }, setores, L), { linhas: { cortina: ['Cortina', 'Embalagem'] }, erro: null });
  assert.deepEqual(conferirRoteirosDasLinhas({ vertical: 'Bandô Vertical → Embalagem', fixa: ['Corte Perfil', 'Cortina', 'Embalagem'] }, setores, L).linhas, { vertical: ['Bandô Vertical', 'Embalagem'], fixa: ['Corte Perfil', 'Cortina', 'Embalagem'] });
  // em branco = sem caminho (a peça aceita qualquer setor)
  assert.deepEqual(conferirRoteirosDasLinhas({ toldo: '' }, setores, L).linhas, { toldo: [] });
  // o setor que não existe é recusado dizendo qual — foi o "Corte" do cadastro semeado, que a fábrica não tem
  assert.match(conferirRoteirosDasLinhas({ cortina: 'Corte, Montagem, Embalagem' }, setores, L).erro, /Linha cortina: o setor "Corte" não existe no cadastro de setores/);
  assert.match(conferirRoteirosDasLinhas({ cortina: 'Cortina, cortina' }, setores, L).erro, /aparece duas vezes/);
  assert.match(conferirRoteirosDasLinhas({ rolo: 'Embalagem' }, setores, L).erro, /não é uma das linhas sem Estrutura/);
  assert.match(conferirRoteirosDasLinhas(['x'], setores, L).erro, /Envie o caminho/);
  assert.match(conferirRoteirosDasLinhas(null, setores, L).erro, /Envie o caminho/);
});

test('kit da separação: o mesmo material em duas linhas da peça soma ANTES do "cada peça leva"', () => {
  const peca = { estrutura: { id: 1, nome: 'E' }, separar: [{ nome: 'Parafuso 4x40', qtd: 2, un: 'un', destino: 'instalacao' }, { nome: 'Parafuso 4x40', qtd: 4, un: 'un', destino: 'instalacao' }] };
  const r = separacaoDasPecas([peca, { ...peca }]);
  assert.equal(r.separacao.instalacao[0].qtd, 12);
  assert.deepEqual(r.kits[0].itens, [{ nome: 'Parafuso 4x40', un: 'un', destino: 'instalacao', qtd: 6 }]);
});

// ── 09/12/2026 — A MESMA SEQUÊNCIA EM TODOS OS PERFIS (pedido do cliente: "se são cortes do mesmo produto devem sair
// juntos na mesma sequência" — o tubo, a base e o rolete da peça na mesma ordem do bandô dela)
test('MESMA SEQUÊNCIA: encaixarNaSequencia corta na ORDEM das peças — próxima que couber; a rodada fecha a barra', () => {
  const c = (id, cm) => ({ id, cm });
  const cortes = [c(1, 300), c(2, 300), c(3, 200), c(4, 400)];
  assert.deepEqual(encaixarNaSequencia(cortes, 600, { blocos: [{ rodada: 1, ids: [1, 2, 3, 4] }] }).barras.map((b) => b.cortes.map((x) => x.id)), [[1, 2], [3, 4]]);
  // a ordem manda: 4, 1, 3, 2 → 400 (o 300 não cabe) | 300 + 200 | 300
  assert.deepEqual(encaixarNaSequencia(cortes, 600, { blocos: [{ rodada: 1, ids: [4, 1, 3, 2] }] }).barras.map((b) => b.cortes.map((x) => x.id)), [[4], [1, 3], [2]]);
  // a rodada fecha a barra: as peças 1 e 2 caberiam juntas, mas são de rodadas diferentes
  assert.deepEqual(encaixarNaSequencia([c(1, 100), c(2, 100)], 600, { blocos: [{ rodada: 1, ids: [1] }, { rodada: 2, ids: [2] }] }).barras.map((b) => [b.n, b.rodada, b.cortes.map((x) => x.id)]), [[1, 1, [1]], [2, 2, [2]]]);
  // a peça com dois cortes sai com os dois juntos; a que não está na sequência vai no fim (rodada null)
  assert.deepEqual(encaixarNaSequencia([c(1, 250), c(2, 100), c(1, 250), c(3, 50)], 600, { blocos: [{ rodada: 1, ids: [2, 1, 99] }] }).barras.map((b) => [b.rodada, b.cortes.map((x) => x.id)]), [[1, [2, 1, 1]], [null, [3]]]);
  // margens: ponta 10 cm e serra 0,5 cm — 295 + 295 não cabem nos 590 úteis (295 + 0,5 + 295 = 590,5)
  const m = encaixarNaSequencia([c(1, 295), c(2, 295)], 600, { pontaCm: 10, serraCm: 0.5, blocos: [{ rodada: 1, ids: [1, 2] }] });
  assert.deepEqual([m.n_barras, m.util_cm, m.ponta_cm], [2, 590, 10]);
  // emenda: 700 numa barra de 600 = uma barra inteira + 100 na seguinte, que fica aberta para a próxima peça
  assert.deepEqual(encaixarNaSequencia([c(1, 700), c(2, 450)], 600, { blocos: [{ rodada: 1, ids: [1, 2] }] }).barras.map((b) => b.cortes.map((x) => [x.id, x.cm_na_barra || x.cm, x.emenda || 0])), [[[1, 600, 1]], [[1, 100, 2], [2, 450, 0]]]);
  // emenda com uma barra ABERTA: o resto (100) vai nela, antes da barra inteira — 2 barras, não 3 (revisão de 09/12)
  assert.deepEqual(encaixarNaSequencia([c(1, 100), c(2, 700)], 600, { blocos: [{ rodada: 1, ids: [1, 2] }] }).barras.map((b) => b.cortes.map((x) => [x.id, x.cm_na_barra || x.cm, x.emenda || 0])), [[[1, 100, 0], [2, 100, 2]], [[2, 600, 1]]]);
  // o resto que não cabe na aberta vai depois das inteiras (e a aberta não recebe a peça seguinte: a ordem manda)
  assert.deepEqual(encaixarNaSequencia([c(1, 550), c(2, 700), c(3, 40)], 600, { blocos: [{ rodada: 1, ids: [1, 2, 3] }] }).barras.map((b) => b.cortes.map((x) => [x.id, x.cm_na_barra || x.cm, x.emenda || 0])), [[[1, 550, 0]], [[2, 600, 1]], [[2, 100, 2], [3, 40, 0]]]);
  // propriedades em 400 sorteios: cada corte uma vez, a ordem da sequência, nenhuma barra acima do útil e o MENOR nº de
  // barras possível para aquela ordem (a partição em trechos seguidos — conferida por programação dinâmica)
  let semente = 9; const sorteio = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  for (let t = 0; t < 400; t += 1) {
    const n = 2 + Math.floor(sorteio() * 10);
    const lista = []; for (let id = 1; id <= n; id += 1) { const q = sorteio() < 0.2 ? 2 : 1; for (let i = 0; i < q; i += 1) lista.push(c(id, Math.round((20 + sorteio() * 560) * 10) / 10)); }
    const ids = [...new Set(lista.map((x) => x.id))].sort(() => sorteio() - 0.5);
    const corte = 1 + Math.floor(sorteio() * (ids.length - 1));
    const blocos = sorteio() < 0.5 ? [{ rodada: 1, ids }] : [{ rodada: 1, ids: ids.slice(0, corte) }, { rodada: 2, ids: ids.slice(corte) }];
    const serra = sorteio() < 0.5 ? 0 : 0.4; const ponta = sorteio() < 0.5 ? 0 : 5;
    const e = encaixarNaSequencia(lista, 600, { serraCm: serra, pontaCm: ponta, blocos });
    assert.equal(e.barras.reduce((k, b) => k + b.cortes.length, 0), lista.length);
    assert.deepEqual([...new Set(e.barras.flatMap((b) => b.cortes.map((x) => x.id)))], ids);
    for (const b of e.barras) assert.ok(b.cortes.reduce((k, x) => k + Number(x.cm), 0) + serra * (b.cortes.length - 1) <= e.util_cm + 1e-6);
    // o mínimo: trechos seguidos de cada bloco, o corte da peça na ordem dela
    let minimo = 0;
    for (const bl of blocos) {
      const seq = bl.ids.flatMap((id) => lista.filter((x) => x.id === id).map((x) => Number(x.cm)));
      const best = new Array(seq.length + 1).fill(Infinity); best[0] = 0;
      for (let j = 1; j <= seq.length; j += 1) {
        let soma = 0;
        for (let i = j; i >= 1; i -= 1) { soma += seq[i - 1] + (i < j ? serra : 0); if (soma > e.util_cm + 1e-6) break; best[j] = Math.min(best[j], best[i - 1] + 1); }
      }
      minimo += best[seq.length];
    }
    assert.equal(e.n_barras, minimo, `sorteio ${t}`);
  }
  // com EMENDAS (cortes maiores que a barra): o MENOR nº de barras para a ordem fixa, conferido por programação dinâmica
  // sobre a sobra da barra aberta (em décimos de cm, inteiros); cada peça cortada na ordem; nenhuma barra acima do útil
  for (let t = 0; t < 300; t += 1) {
    const n = 2 + Math.floor(sorteio() * 9);
    const lista = []; for (let id = 1; id <= n; id += 1) { const q = sorteio() < 0.2 ? 2 : 1; for (let i = 0; i < q; i += 1) lista.push(c(id, Math.round((20 + sorteio() * (sorteio() < 0.3 ? 1500 : 560)) * 10) / 10)); }
    const ids = [...new Set(lista.map((x) => x.id))];
    const corte = 1 + Math.floor(sorteio() * (ids.length - 1));
    const blocos = sorteio() < 0.5 ? [{ rodada: 1, ids }] : [{ rodada: 1, ids: ids.slice(0, corte) }, { rodada: 2, ids: ids.slice(corte) }];
    const serra = sorteio() < 0.5 ? 0 : 0.4; const ponta = sorteio() < 0.5 ? 0 : 5;
    const e = encaixarNaSequencia(lista, 600, { serraCm: serra, pontaCm: ponta, blocos });
    const A = Math.round(e.util_cm * 10); const K = Math.round(serra * 10);
    // estados: sobra da barra aberta (−1 = nenhuma aberta) → menor nº de barras
    let estados = new Map([[-1, 0]]);
    const por = (m, k, v) => { if (!m.has(k) || m.get(k) > v) m.set(k, v); };
    for (const bl of blocos) {
      const fechados = new Map(); for (const [, v] of estados) por(fechados, -1, v); estados = fechados;
      for (const id of bl.ids) for (const x of lista.filter((y) => y.id === id)) {
        const L = Math.round(Number(x.cm) * 10); const prox = new Map();
        for (const [r, v] of estados) {
          if (L <= A) {
            if (r >= L) por(prox, Math.max(0, r - L - K), v);
            por(prox, Math.max(0, A - L - K), v + 1);
          } else {
            let falta = L; let inteiras = 0; while (falta > A) { inteiras += 1; falta -= A; }
            if (r >= falta) por(prox, 0, v + inteiras);
            por(prox, Math.max(0, A - falta - K), v + inteiras + 1);
          }
        }
        estados = prox;
      }
    }
    assert.equal(e.n_barras, Math.min(...estados.values()), `emenda ${t}`);
    const ordem = e.barras.flatMap((b) => b.cortes.map((x) => blocos.flatMap((bl) => bl.ids).indexOf(x.id)));
    assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b), `emenda ${t}: na ordem`);
    for (const b of e.barras) assert.ok(b.cortes.reduce((k, x) => k + Number(x.cm_na_barra || x.cm), 0) + serra * (b.cortes.length - 1) <= e.util_cm + 1e-6);
    for (const id of ids) {
      const total = lista.filter((x) => x.id === id).reduce((k, x) => k + Number(x.cm), 0);
      const naBarra = e.barras.flatMap((b) => b.cortes.filter((x) => x.id === id)).reduce((k, x) => k + Number(x.cm_na_barra || x.cm), 0);
      assert.ok(Math.abs(total - naBarra) < 0.05 + 1e-9, `emenda ${t}: a peça ${id} inteira nas barras`);
    }
  }
});

test('MESMA SEQUÊNCIA: escolherPerfilGuia — o escolhido nos Parâmetros; senão o 1º no desempate (mais barras, mais cortes, nome); as cores somam', () => {
  const g = [{ material: 'Tubo 32mm', barras: 5, cortes: 20 }, { material: 'Bandô Vision', barras: 7, cortes: 20 }];
  assert.deepEqual(escolherPerfilGuia(g), { chave: 'bando vision', material: 'Bandô Vision', origem: 'automatico' });
  assert.equal(escolherPerfilGuia([{ material: 'B', barras: 5, cortes: 9 }, { material: 'A', barras: 5, cortes: 10 }]).material, 'A');
  assert.equal(escolherPerfilGuia([{ material: 'B', barras: 5, cortes: 10 }, { material: 'A', barras: 5, cortes: 10 }]).material, 'A');
  assert.deepEqual(escolherPerfilGuia(g, ' tubo 32MM '), { chave: 'tubo 32mm', material: 'Tubo 32mm', origem: 'parametro' });
  assert.equal(escolherPerfilGuia(g, 'Trilho Plus').origem, 'automatico', 'o pedido não tem o escolhido: automático');
  assert.equal(escolherPerfilGuia([{ material: 'Base', barras: 4 }, { material: 'Bandô', barras: 3 }, { material: 'bando', barras: 3 }]).material, 'Bandô');
  assert.equal(escolherPerfilGuia([]), null);
});

test('MESMA SEQUÊNCIA no lote: os outros perfis seguem a ordem das peças do perfil-guia, rodada por rodada; desligado = cada um no melhor encaixe', () => {
  const def = [];
  for (let i = 1; i <= 18; i += 1) def.push({ id: i, item: 100 + i, parte: `PARTE ${1 + (i % 3)}`, comodo: `Sala ${i}`, L: 60 + ((i * 37) % 190), A: 120 + ((i * 13) % 90), variante: i % 5 === 0 ? 'soft_sheer_plus' : 'soft_sheer_bando' });
  const confere = (d) => {
    const s = d.sequencia_dos_perfis;
    assert.equal(s.ligada, true);
    const guia = d.perfis[0];
    assert.equal(guia.guia_da_sequencia, true, 'a guia sai primeiro no documento');
    assert.equal(s.guia, guia.perfil);
    // a guia fica com o MELHOR encaixe (o de sempre)
    const desligado = montarProducao({ ...d.__ped, cfg: producaoCfg({ ...d.__cfg, perfis_mesma_sequencia: false }) });
    assert.deepEqual(guia.barras.map((b) => b.cortes.map((x) => x.id)), desligado.perfis.find((x) => x.perfil === guia.perfil).barras.map((b) => b.cortes.map((x) => x.id)));
    // a sequência: rodada por rodada, as peças na ordem das barras da guia e, no fim de cada rodada, as que não têm corte da guia
    const rodadaDaParte = new Map(d.partes.map((p) => [p.parte, p.rodada]));
    const rodadas = d.rodadas.length ? d.rodadas.map((r) => r.n) : [null];
    const naGuia = new Set(guia.barras.flatMap((b) => b.cortes.map((x) => x.id)));
    const comPerfil = new Set(d.perfis.flatMap((x) => x.barras.flatMap((b) => b.cortes.map((y) => y.id))));
    const seq = [];
    for (const k of rodadas) {
      for (const b of guia.barras.filter((y) => k == null || y.rodada === k)) for (const x of b.cortes) if (!seq.includes(x.id)) seq.push(x.id);
      for (const p of d.pecas) if (comPerfil.has(p.id) && !naGuia.has(p.id) && !seq.includes(p.id) && (k == null || rodadaDaParte.get(p.parte) === k)) seq.push(p.id);
    }
    const pos = new Map(seq.map((id, i) => [id, i]));
    // 10/12/2026 — a sobra mínima: nunca barra a mais que o plano sem a arrumação; com as mesmas barras, nunca mais retalho
    { const r = d.retalho_dos_perfis; assert.ok(r.barras < r.barras_sem || (r.barras === r.barras_sem && r.retalho_m <= r.retalho_sem_m), JSON.stringify(r)); }
    for (const x of d.perfis.slice(1)) {
      assert.equal(x.segue_sequencia, guia.perfil);
      const ordem = x.barras.flatMap((b) => b.cortes.map((y) => pos.get(y.id)));
      assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b), `${x.perfil}: as peças na ordem da guia`);
      assert.deepEqual(x.barras.map((b) => b.n), x.barras.map((_, i) => i + 1));
      if (d.rodadas.length) {
        // a barra do perfil que segue fica na rodada em que a peça sai na guia (nunca depois da parte dela)
        const rodadaNaSeq = new Map();
        for (const k of rodadas) for (const b of guia.barras.filter((y) => y.rodada === k)) for (const y of b.cortes) if (!rodadaNaSeq.has(y.id)) rodadaNaSeq.set(y.id, k);
        for (const b of x.barras) for (const y of b.cortes) {
          const p = d.pecas.find((z) => z.id === y.id);
          assert.equal(b.rodada, rodadaNaSeq.has(y.id) ? rodadaNaSeq.get(y.id) : rodadaDaParte.get(p.parte));
          assert.ok(b.rodada <= rodadaDaParte.get(p.parte));
        }
      }
    }
    assert.equal(s.perfis_que_seguem, d.perfis.length - 1);
    assert.equal(s.barras_a_mais, d.perfis.slice(1).reduce((k, x) => k + x.n_barras - x.barras_no_melhor_encaixe, 0));
    for (const x of d.perfis.slice(1)) assert.equal(x.barras_no_melhor_encaixe, desligado.perfis.find((y) => y.perfil === x.perfil).n_barras);
    // as etiquetas do corte dos perfis saem na MESMA sequência
    assert.deepEqual(sequenciasDoPlano(d).perfis.filter((x) => !x.sem_posicao).map((x) => x.id), seq);
    // toda peça fica cortada numa rodada ≤ a da parte dela
    for (const p of d.pecas) if (d.rodadas.length) assert.ok(p.rodada_do_corte <= rodadaDaParte.get(p.parte));
  };
  const ped = pedido(def);
  const porRodada = montarProducao(ped);
  assert.equal(porRodada.sequencia, 'partes');
  assert.ok(porRodada.perfis.length >= 3);
  confere(Object.assign(porRodada, { __ped: ped, __cfg: {} }));
  const inteiro = montarProducao({ ...ped, cfg: producaoCfg({ sequencia_de_corte: 'pedido' }) });
  const inteiro_barras_a_mais = () => inteiro.sequencia_dos_perfis.barras_a_mais;
  assert.equal(inteiro.sequencia, 'pedido');
  confere(Object.assign(inteiro, { __ped: ped, __cfg: { sequencia_de_corte: 'pedido' } }));
  // a guia AUTOMÁTICA é a que custa menos barras a mais: nenhuma escolha nos Parâmetros custa menos (revisão de 09/12)
  assert.equal(porRodada.sequencia_dos_perfis.origem, 'automatico');
  for (const x of porRodada.perfis) {
    const escolhido = montarProducao({ ...ped, cfg: producaoCfg({ perfil_guia: x.perfil }) });
    assert.equal(escolhido.sequencia_dos_perfis.origem, 'parametro');
    assert.ok(porRodada.sequencia_dos_perfis.barras_a_mais <= escolhido.sequencia_dos_perfis.barras_a_mais, `guia automática × «${x.perfil}»`);
    const inteiroEsc = montarProducao({ ...ped, cfg: producaoCfg({ perfil_guia: x.perfil, sequencia_de_corte: 'pedido' }) });
    assert.ok(inteiro_barras_a_mais() <= inteiroEsc.sequencia_dos_perfis.barras_a_mais, `pedido inteiro: guia automática × «${x.perfil}»`);
  }
  // escolhido nos Parâmetros: o Tubo dá a sequência
  const tubo = porRodada.perfis.find((x) => /tubo 32/i.test(x.perfil)).perfil;
  const peloTubo = montarProducao({ ...ped, cfg: producaoCfg({ perfil_guia: tubo }) });
  assert.deepEqual([peloTubo.perfis[0].perfil, peloTubo.sequencia_dos_perfis.origem], [tubo, 'parametro']);
  confere(Object.assign(peloTubo, { __ped: ped, __cfg: { perfil_guia: tubo } }));
  // desligado: nenhum perfil segue, cada um no melhor encaixe (o de até 09/12/2026)
  const desligado = montarProducao({ ...ped, cfg: producaoCfg({ perfis_mesma_sequencia: false }) });
  assert.deepEqual(desligado.sequencia_dos_perfis, { ligada: false, guia: null, origem: null, perfis_que_seguem: 0, barras_a_mais: 0 });
  assert.ok(desligado.perfis.every((x) => !x.guia_da_sequencia && !x.segue_sequencia));
  // um perfil só: não há o que seguir
  const umSo = montarProducao({ ...ped, cfg: producaoCfg({}) , estruturas: [] , plano: { ambientes: [{ ambiente: 'x', pecas: def.slice(0, 3).map((p) => ({ peca_id: p.id, produto_nome: 'Rolô', variante: 'x', tubo_efetivo: 32, modo: 'manual', plano: { nome: 'x', linhas: [{ comp: 'Bandô Vision', medida: p.L - 0.6, base: 'L', delta: -0.6 }] }, aviso: null })) }] } });
  assert.equal(umSo.sequencia_dos_perfis.guia, null);
  // a configuração: padrão ligado, sem guia; o PUT grava o booleano e o nome
  assert.deepEqual([producaoCfg({}).perfis_mesma_sequencia, producaoCfg({}).perfil_guia], [true, '']);
  assert.deepEqual([producaoCfg({ perfis_mesma_sequencia: false, perfil_guia: '  Bandô Vision ' }).perfis_mesma_sequencia, producaoCfg({ perfil_guia: '  Bandô Vision ' }).perfil_guia], [false, 'Bandô Vision']);
  assert.equal(producaoCfg({ perfis_mesma_sequencia: 'sim' }).perfis_mesma_sequencia, false, 'só true liga quando a chave vem');
});

test('11/12 — a ordem vem do perfil de CIMA da peça (o bandô; sem ele, o trilho plus) e, sem nenhum dos dois, do tubo', () => {
  // os nomes dos Parâmetros: "Tubo" vale para os tubos com a medida, não para o rolete; nome que o pedido não tem fica de fora
  const g = (...ms) => ms.map((material) => ({ material }));
  assert.deepEqual(niveisDaSequencia(g('Bandô Vision', 'Tubo 32mm', 'Tubo 40mm', 'Tubo Rolete Duo', 'Base Duo'), 'bando vision, Trilho Plus, Tubo').niveis,
    [{ chaves: ['bando vision'], materiais: ['Bandô Vision'] }, { chaves: ['tubo 32mm', 'tubo 40mm'], materiais: ['Tubo 32mm', 'Tubo 40mm'] }]);
  assert.equal(niveisDaSequencia(g('Base Duo'), 'Bandô Vision, Tubo'), null);
  assert.equal(niveisDaSequencia(g('Base Duo'), ''), null);
  NUCLEO.soft_lisa_tubo = [['Tubo 32mm Natural', 'L', -2.8], ['Base Q. Baixa', 'L', -2.2], ['Tecido largura', 'L', -3], ['Tecido altura', 'H', 15]];
  const VAR = ['soft_sheer_bando', 'soft_sheer_plus', 'soft_lisa_tubo'];
  const def = [];
  for (let i = 1; i <= 30; i += 1) def.push({ id: i, item: 300 + i, parte: 'PARTE 1', comodo: `Sala ${i}`, L: 60 + ((i * 37) % 190), A: 150, variante: VAR[i % 3] });
  const nivel = new Map(def.map((p) => [p.id, VAR.indexOf(p.variante)]));
  for (const evita of [false, true]) {
    const d = montarProducao({ ...pedido(def), cfg: producaoCfg({ perfil_guia: 'Bandô Vision, Trilho Plus, Tubo', perfis_evita_retalho: evita }) });
    const s = d.sequencia_dos_perfis;
    assert.deepEqual([s.origem, s.niveis], ['parametro', [['Bandô Vision'], ['Trilho Plus'], ['Tubo 32mm Natural']]]);
    const ordemEm = (nome) => d.perfis.find((x) => x.perfil === nome).barras.flatMap((b) => b.cortes.map((c) => c.id));
    const tubo = ordemEm('Tubo 32mm Natural');
    // no tubo: as peças do bandô, depois as do trilho plus, depois as sem nenhum dos dois — cada grupo na ordem do perfil de cima
    assert.deepEqual(tubo.map((id) => nivel.get(id)), [...tubo.map((id) => nivel.get(id))].sort((a, b) => a - b));
    assert.deepEqual(tubo.filter((id) => nivel.get(id) === 0), ordemEm('Bandô Vision'));
    assert.deepEqual(tubo.filter((id) => nivel.get(id) === 1), ordemEm('Trilho Plus'));
    if (!evita) {
      const x = d.perfis.find((y) => y.perfil === 'Tubo 32mm Natural');
      const so = x.barras.flatMap((b) => b.cortes).filter((c) => nivel.get(c.id) === 2);
      const melhor = encaixarBarras(so, x.barra_m * 100, { serraCm: d.folgas.serra_mm / 10, pontaCm: d.folgas.barra_ponta_cm });
      assert.deepEqual(tubo.filter((id) => nivel.get(id) === 2), melhor.barras.flatMap((b) => b.cortes.map((c) => c.id)), 'as sem bandô nem trilho: o melhor encaixe do tubo');
    }
    // todos os outros perfis na mesma sequência
    const seq = [...ordemEm('Bandô Vision'), ...tubo.filter((id) => nivel.get(id) > 0)];
    const pos = new Map(seq.map((id, i) => [id, i]));
    for (const x of d.perfis.filter((y) => y.perfil !== 'Bandô Vision')) {
      const o = x.barras.flatMap((b) => b.cortes.map((c) => pos.get(c.id)));
      assert.deepEqual(o, [...o].sort((a, b) => a - b), `${x.perfil}: na sequência`);
    }
    assert.equal(d.perfis[0].perfil, 'Bandô Vision');
    assert.equal(d.perfis.find((x) => x.perfil === 'Trilho Plus').ordena_as_pecas_sem, 'Bandô Vision');
    assert.equal(d.perfis.find((x) => x.perfil === 'Tubo 32mm Natural').ordena_as_pecas_sem, 'Bandô Vision e Trilho Plus');
    // só o bandô nos Parâmetros = como até 10/12: a peça sem bandô no fim, na ordem dos itens
    const so = montarProducao({ ...pedido(def), cfg: producaoCfg({ perfil_guia: 'Bandô Vision', perfis_evita_retalho: evita }) });
    assert.deepEqual(so.sequencia_dos_perfis.niveis, [['Bandô Vision']]);
    assert.equal(so.perfis.some((x) => x.ordena_as_pecas_sem), false);
  }
});

test('11/12 — a ORDEM PARA A SERRA: pela medida, as medidas iguais seguidas em TODOS os perfis e a mesma sequência das peças', () => {
  const def = [];
  for (let i = 1; i <= 36; i += 1) def.push({ id: i, item: 400 + i, parte: 'PARTE 1', comodo: `Sala ${i}`, L: [121, 134, 96][i % 3], A: 150, variante: 'soft_sheer_bando' });
  const montarCom = (extra) => montarProducao({ ...pedido(def), cfg: producaoCfg({ perfil_guia: 'Bandô Vision', ...extra }) });
  const d = montarCom({ perfis_serra: true, perfis_serra_limite_pct: 100 });
  const s = d.serra_dos_perfis;
  assert.equal(s.modo, 'medida');
  assert.ok(s.trocas < s.trocas_sem && s.barras >= s.barras_sem && s.barras === s.barras_pela_medida, JSON.stringify(s));
  const ordem = (x) => x.barras.flatMap((b) => b.cortes.filter((c) => !(c.emenda > 1)).map((c) => c.id));
  const pos = new Map(ordem(d.perfis.find((x) => x.perfil === 'Bandô Vision')).map((id, i) => [id, i]));
  for (const x of d.perfis) {
    const o = ordem(x).map((id) => pos.get(id));
    assert.deepEqual(o, [...o].sort((a, b) => a - b), `${x.perfil}: a mesma sequência das peças`);
    const medidas = x.barras.flatMap((b) => b.cortes.map((c) => c.cm));
    assert.equal(x.trocas_de_medida, new Set(medidas).size, `${x.perfil}: cada medida uma vez só no batente`);
  }
  // medidas muito repetidas: pela medida não custou barra — vale até com o limite zero
  assert.ok(montarCom({ perfis_serra: true, perfis_serra_limite_pct: 0 }).serra_dos_perfis.barras <= s.barras_sem);
  // 2 peças de 210 + 2 de 90 fecham a barra; pela medida (as de 210 juntas, depois as de 90) sobra a ponta de cada barra
  // de 210: barras a mais acima do limite = fica o de menor consumo (reordenado quando ganha trocas), sem barra a mais
  const def2 = def.map((p, i) => ({ ...p, L: i % 2 ? 210 : 90 }));
  const com = (lim) => montarProducao({ ...pedido(def2), cfg: producaoCfg({ perfil_guia: 'Bandô Vision', perfis_serra: true, perfis_serra_limite_pct: lim }) }).serra_dos_perfis;
  const z = com(10);
  assert.notEqual(z.modo, 'medida');
  assert.ok(z.barras_pela_medida > z.barras_sem * 1.1, JSON.stringify(z));
  assert.equal(z.barras, z.barras_sem);
  assert.ok(z.trocas <= z.trocas_sem);
  const cem = com(100);
  assert.deepEqual([cem.modo, cem.barras], ['medida', z.barras_pela_medida]);
  assert.ok(cem.trocas < z.trocas_sem);
  // desligado = o de sempre
  const off = montarCom({ perfis_serra: false });
  assert.deepEqual(off.serra_dos_perfis, { ligada: false });
  assert.equal(off.perfis.reduce((n, x) => n + x.n_barras, 0), s.barras_sem);
});
