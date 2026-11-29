/**
 * OS DOCUMENTOS DE PRODUÇÃO PELA ESTRUTURA DO PCP (29/11/2026) — sem banco, sem rede.
 * `montarProducao` com as Estruturas do cadastro oficial: os cortes dos perfis saem das fórmulas do PCP e
 * são conferidos com o plano do Núcleo; os materiais saem separados em PRODUÇÃO × INSTALAÇÃO; num pedido
 * por partes o corte segue por RODADAS (cada parte liberada para a montagem o quanto antes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { montarProducao, planoComoAVenda, separacaoDasPecas, andamentoDasPecas, setoresDeCorte, prioridadeDasPartes, encaixarBarras, detalhesDaPeca } from '../src/producao.js';
import { producaoCfg, PRODUCAO_CFG_PADRAO, calcularPecaPelaEstrutura, conferirCortes, QTD_MAX_DO_CORTE } from '../src/estrutura-peca.js';
import { DE_PARA_VARIANTE, SHEER_ALTURA_DOBRO } from '../src/db.js';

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
  assert.match(aviso.texto, /usa as medidas da Estrutura do PCP/);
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
  assert.deepEqual(d.conferencia.estrutura_do_item_difere, [{ estrutura: 'Intermediária Bandô Vision 32mm — Sheer', variante: 'soft_sheer_bando', pecas: 1 }]);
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
  assert.deepEqual(andamentoDasPecas(osDois, fabrica, { setoresCorte: [1, 2] }).corte, { setores: ['Corte Tecido', 'Serra dos perfis'], pelo: 'parametro' });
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

test('kit da separação: o mesmo material em duas linhas da peça soma ANTES do "cada peça leva"', () => {
  const peca = { estrutura: { id: 1, nome: 'E' }, separar: [{ nome: 'Parafuso 4x40', qtd: 2, un: 'un', destino: 'instalacao' }, { nome: 'Parafuso 4x40', qtd: 4, un: 'un', destino: 'instalacao' }] };
  const r = separacaoDasPecas([peca, { ...peca }]);
  assert.equal(r.separacao.instalacao[0].qtd, 12);
  assert.deepEqual(r.kits[0].itens, [{ nome: 'Parafuso 4x40', un: 'un', destino: 'instalacao', qtd: 6 }]);
});
