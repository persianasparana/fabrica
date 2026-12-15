/**
 * PLANO EMITIDO e PLANEJADO × CONSUMIDO (29/11/2026) — sem banco, sem rede.
 * O plano do pedido é fotografado na emissão; é contra o retrato que se aponta o consumido, linha a linha
 * (o rolo do tecido, o perfil, o componente da parte), com desvio, tolerância por tipo de material e motivo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { montarProducao } from '../src/producao.js';
import { producaoCfg, conferirCortes, calcularPecaPelaEstrutura } from '../src/estrutura-peca.js';
import { DE_PARA_VARIANTE } from '../src/db.js';
import {
  ETAPAS, retratoDoPlano, assinaturaDaFila, aplicarAndamento, diferencasDoPlano, linhasPlanejadas, compararLinha,
  compararConsumo, validarApontamento, resumoDoPlano, numero,
  tecidoDoPlanoMudou, corteDoTecidoComecou, pecaNoPlanoDeRolos, fraseDaTrava,
} from '../src/plano-emitido.js';
import { relatorioDeConsumoCsv } from '../src/producao-emissao.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const VARIANTE = new Map(DE_PARA_VARIANTE);
const ESTRUTURAS = SEED.map((p, i) => ({ id: i + 1, ...p, ativo: true, variantes_nucleo: VARIANTE.has(p.chave) ? [VARIANTE.get(p.chave)] : [] }));
const SETORES = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const LINHAS = (L, H) => [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.8], ['Base Sheer', 'L', -2.8], ['Tubo rolete', 'L', -3.2], ['Tecido largura', 'L', -3], ['Tecido altura', '2H', 15]]
  .map(([comp, base, delta]) => ({ comp, medida: Math.round(((base === 'L' ? L : 2 * H) + delta) * 10) / 10, base, delta }));

/** um pedido de 4 peças em 2 partes, com o plano do tecido em 2 rolos */
function fila(medidas = {}) {
  const def = [
    { id: 1, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 123.2, A: 197.5 },
    { id: 2, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 123.2, A: 197.5 },
    { id: 3, item: 11, parte: 'PARTE 2', comodo: 'Quarto', L: 150, A: 100 },
    { id: 4, item: 11, parte: 'PARTE 2', comodo: 'Quarto', L: 150, A: 100 },
  ].map((p) => ({ ...p, ...((medidas || {})[p.id] || {}) }));
  const itens = [...new Map(def.map((p) => [p.item, { id: p.item, produto: 'Cortina Rolô', produto_sku: 'soft_sheer', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: p.comodo, grupo_pedido: p.parte, atributos: { acabamento: 'Com bandô' } }])).values()];
  const pecas = def.map((p, i) => ({ id: p.id, item_id: p.item, numero: i + 1, cod_barras: `PP${p.item}-${p.id}`, largura: p.L, altura: p.A, conclusao: null, gaveta_id: null, etapas: [] }));
  const peloId = (id) => def.find((p) => p.id === id);
  const faixa = (n, ids, metros) => ({ bobina: n, comprimento: metros, pecas: ids.map((id) => ({ ref: `${peloId(id).item}:${id}`, largura: (peloId(id).L + 2) / 100, altura: (2 * peloId(id).A + 15) / 100, ambiente: peloId(id).parte, rotacionado: false })) });
  const plano = { ambientes: [{ ambiente: 'x', pecas: def.map((p) => ({ peca_id: p.id, produto_nome: 'Rolô Soft Sheer', variante: 'soft_sheer_bando', tubo_efetivo: 32, modo: 'manual', plano: { nome: 'Soft Sheer — Bandô', linhas: LINHAS(p.L, p.A) }, aviso: null })) }] };
  const lista = {
    data: {
      pecas: def.map((p) => ({ ref: `${p.item}:${p.id}`, ok: true, variante: 'soft_sheer_bando', produto_sku: 'soft_sheer', modo: 'manual', so_tecido: false, materiais: [] })),
      perfis: [],
      plano_tecido: [{
        pedido: 'PED-1', colecao: 'SHEER X', cor: 'OFF', pecas: 4, ambientes: [], ambientes_parecidos: [],
        larguras: [{ largura_rolo: 2.9, tecido_sku: 't2', comprimento: 6.25, pecas: 4, ambientes: [], metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: 2, ponta_m: 27.85 }],
        rolos: [{ largura_rolo: 2.9, metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: [{ n: 1, faixas: 1, metros: 4.1, ponta: 25.9 }, { n: 2, faixas: 1, metros: 2.15, ponta: 27.85 }], shelves: [faixa(1, [1, 2], 4.1), faixa(2, [3, 4], 2.15)] }],
      }],
    },
    avisos: [],
  };
  return { pedido: 'PED-1', itens, pecas, plano, lista, setores: SETORES, estruturas: ESTRUTURAS };
}
const doc = (medidas, extra) => ({ ...montarProducao({ ...fila(medidas), ...(extra || {}) }), gerado_em: 'agora', impressoes: { tecido: { vezes: 1 } }, cliente: 'Cliente X' });

test('o retrato: o plano sem o que muda sozinho (hora, impressões); uma cópia, não a referência', () => {
  const d = doc();
  const r = retratoDoPlano(d);
  assert.equal(r.gerado_em, undefined); assert.equal(r.impressoes, undefined);
  assert.equal(r.cliente, 'Cliente X');
  assert.equal(r.pecas.length, 4);
  r.pecas[0].largura_cm = 1;
  assert.equal(d.pecas[0].largura_cm, 123.2);
  // (15/12/2026) cada rodada fecha as suas barras: 2 partes = 2 rodadas = 2 barras em cada um dos 4 perfis (eram 4 barras)
  assert.deepEqual(resumoDoPlano(retratoDoPlano(d), { pecas: 4, hash: 'x' }), { pecas: 4, partes: 2, tecido_m: 6.25, rolos: 2, barras: 8, fonte_cortes: 'estrutura', divergencias: 0, fila: { pecas: 4, hash: 'x' } });
});

test('a assinatura da fila muda com peça nova, medida, coleção, acabamento, estrutura ou parte — e só com isso', () => {
  const a = fila();
  const base = assinaturaDaFila(a.itens, a.pecas);
  assert.equal(base.pecas, 4);
  assert.equal(assinaturaDaFila(a.itens, [...a.pecas].reverse()).hash, base.hash, 'a ordem não importa');
  assert.equal(assinaturaDaFila(a.itens, a.pecas.map((p) => ({ ...p, conclusao: '2026-11-29', gaveta_id: 3, etapas: [{}] }))).hash, base.hash, 'andamento não é plano');
  const muda = (itens, pecas) => assert.notEqual(assinaturaDaFila(itens, pecas).hash, base.hash);
  muda(a.itens, a.pecas.slice(1));
  muda(a.itens, a.pecas.map((p) => (p.id === 1 ? { ...p, largura: 130 } : p)));
  muda(a.itens, a.pecas.map((p) => (p.id === 1 ? { ...p, medidas: { comando: 120 } } : p)));
  muda(a.itens.map((i) => (i.id === 10 ? { ...i, colecao: 'OUTRA' } : i)), a.pecas);
  muda(a.itens.map((i) => (i.id === 10 ? { ...i, atributos: { acabamento: 'Sem bandô' } } : i)), a.pecas);
  muda(a.itens.map((i) => (i.id === 10 ? { ...i, produto_id: 7 } : i)), a.pecas);
  muda(a.itens.map((i) => (i.id === 10 ? { ...i, grupo_pedido: 'PARTE 9' } : i)), a.pecas);
});

test('o andamento de agora no plano emitido: embaladas, cortadas, parte pronta; peça que saiu da fila fica marcada', () => {
  const T = '2026-11-29T10:00:00Z';
  const r = retratoDoPlano(doc());
  const vivo = [
    { id: 1, conclusao: '2026-11-29', gaveta_id: 5, etapas: [{ setor_id: 1, inicio: T, fim: T }] },
    { id: 2, conclusao: '2026-11-29', gaveta_id: null, etapas: [{ setor_id: 1, inicio: T, fim: T }] },
    { id: 3, conclusao: null, gaveta_id: null, etapas: [{ setor_id: 1, inicio: T, fim: null }] },
  ];
  const d = aplicarAndamento(r, { pecas: vivo, setores: SETORES });
  assert.deepEqual(d.pecas.map((p) => [p.id, p.embalada, p.guardada, p.fora_da_fila]), [[1, true, true, false], [2, true, false, false], [3, false, false, false], [4, false, false, true]]);
  const p1 = d.partes.find((p) => p.parte === 'PARTE 1').andamento; const p2 = d.partes.find((p) => p.parte === 'PARTE 2').andamento;
  assert.deepEqual([p1.cortadas, p1.pode_montar, p1.embaladas, p1.pronta, p1.na_expedicao], [2, true, 2, true, false]);
  assert.deepEqual([p2.cortadas, p2.pode_montar, p2.embaladas, p2.pronta], [0, false, 0, false]);
  assert.deepEqual(p2.setores.find((s) => s.setor_id === 1), { setor_id: 1, setor: 'Corte', iniciadas: 1, concluidas: 0 });
  assert.deepEqual([d.resumo.embaladas, d.resumo.guardadas, d.resumo.partes_prontas], [2, 1, 1]);
  assert.equal(r.pecas[0].embalada, false, 'o retrato não é alterado');
  // os cortes, o tecido e os materiais são os do retrato
  assert.deepEqual(d.pecas[0].cortes, r.pecas[0].cortes); assert.deepEqual(d.tecido, r.tecido); assert.deepEqual(d.separacao, r.separacao);
});

test('plano emitido × plano de agora: igual a si mesmo; medida alterada, peça nova e material aparecem em frases', () => {
  const emitido = retratoDoPlano(doc());
  assert.deepEqual(diferencasDoPlano(emitido, retratoDoPlano(doc())), { iguais: true, resumo: { pecas_novas: 0, pecas_tiradas: 0, com_medida: 0, com_corte: 0, com_tecido: 0, de_rolo_ou_faixa: 0, materiais: 0, de_parte: 0, de_comodo: 0, com_especificacao: 0, materiais_por_parte: 0 }, itens: [] });
  // a peça 1 mudou de largura (123,2 → 250): corte, tecido e garras mudam
  const agora = retratoDoPlano(doc({ 1: { L: 250 } }));
  const dif = diferencasDoPlano(emitido, agora);
  assert.equal(dif.iguais, false);
  assert.deepEqual([dif.resumo.com_medida, dif.resumo.com_corte, dif.resumo.com_tecido, dif.resumo.materiais], [1, 1, 1, 1]);
  assert.ok(dif.itens.some((t) => /1 peça\(s\) com a MEDIDA alterada: PP10-1/.test(t)));
  assert.ok(dif.itens.some((t) => /Material de instalação Garra p\/ Bandô Vision: 14 → 17/.test(t)), JSON.stringify(dif.itens));
  // peça tirada do pedido
  const sem = retratoDoPlano(doc());
  sem.pecas = sem.pecas.filter((p) => p.id !== 4);
  assert.match(diferencasDoPlano(emitido, sem).itens[0], /1 peça\(s\) SAÍRAM do pedido: PP11-4/);
  assert.match(diferencasDoPlano(sem, emitido).itens[0], /1 peça\(s\) NOVA\(S\) no pedido: PP11-4/);
  // trocar só o NOME do corte (fonte dos cortes) não é "corte diferente" da peça — aparece nos perfis
  const peloNucleo = retratoDoPlano(doc(null, { cfg: producaoCfg({ fonte_cortes: 'nucleo' }) }));
  const d2 = diferencasDoPlano(emitido, peloNucleo);
  assert.equal(d2.resumo.com_corte, 0);
  assert.ok(d2.itens.some((t) => /Perfil Tubo 32mm Natural: 2 barra\(s\), 4 corte\(s\) → não tem mais/.test(t)), d2.itens.join(' | '));
});

test('as linhas planejadas: o rolo do tecido, o perfil, o componente e o material de instalação de cada parte', () => {
  const linhas = linhasPlanejadas(retratoDoPlano(doc()));
  const de = (etapa) => linhas.filter((l) => l.etapa === etapa);
  assert.deepEqual(de('tecido').map((l) => [l.chave, l.grupo, l.descricao, l.unidade, l.planejado]), [
    ['tecido|sheer x|off|2.9|rolo 1', 'Rolo de 2,90 m — SHEER X · OFF', 'Rolo 1 de 2', 'm', 4.1],
    ['tecido|sheer x|off|2.9|rolo 2', 'Rolo de 2,90 m — SHEER X · OFF', 'Rolo 2 de 2', 'm', 2.15],
  ]);
  assert.deepEqual(de('tecido')[0].detalhe, { colecao: 'SHEER X', cor: 'OFF', largura_rolo: 2.9, rolo: 1, faixas: 1, pecas: 2, ponta_m: 25.9, metros_rolo: 30 });
  // (15/12/2026) cada rodada fecha as suas barras: 1 barra por rodada (2 partes = 2 rodadas) em cada perfil
  assert.deepEqual(de('perfis').map((l) => [l.chave, l.unidade, l.planejado]).sort(), [
    ['perfil|bando vision', 'barra', 2], ['perfil|base sheer (duo)', 'barra', 2], ['perfil|rolete da base duo', 'barra', 2], ['perfil|tubo 32mm natural', 'barra', 2],
  ]);
  const comando = de('producao').filter((l) => l.descricao === 'Comando Mini');
  assert.deepEqual(comando.map((l) => [l.chave, l.grupo, l.planejado]), [['producao|PARTE 1|comando mini|un', 'PARTE 1', 2], ['producao|PARTE 2|comando mini|un', 'PARTE 2', 2]]);
  assert.deepEqual(de('instalacao').map((l) => [l.grupo, l.descricao, l.planejado]), [['PARTE 1', 'Garra p/ Bandô Vision', 6], ['PARTE 2', 'Garra p/ Bandô Vision', 8]]);
  assert.equal(new Set(linhas.map((l) => `${l.etapa}|${l.chave}`)).size, linhas.length, 'a chave identifica a linha');
  assert.deepEqual(ETAPAS, ['tecido', 'perfis', 'producao', 'instalacao']);
});

test('uma linha × o seu lançamento: pendente, dentro da tolerância, acima/abaixo; fora da tolerância pede o motivo', () => {
  const cfg = producaoCfg({ consumo: { tolerancia_pct: { tecido: 3, perfil: 0, componente: 0 }, sobra_minima: { tecido_m: 1 } } });
  const rolo = { etapa: 'tecido', chave: 'k', descricao: 'Rolo 1', unidade: 'm', planejado: 30 };
  assert.deepEqual(compararLinha(rolo, null, cfg), { situacao: 'pendente', tolerancia_pct: 3, desvio: null, desvio_pct: null, exige_motivo: false });
  assert.deepEqual(compararLinha(rolo, { consumido: 30.9 }, cfg), { situacao: 'ok', tolerancia_pct: 3, desvio: 0.9, desvio_pct: 3, exige_motivo: false });
  assert.deepEqual(compararLinha(rolo, { consumido: 32 }, cfg), { situacao: 'acima', tolerancia_pct: 3, desvio: 2, desvio_pct: 6.7, exige_motivo: true });
  assert.equal(compararLinha(rolo, { consumido: 32, motivo_id: 4 }, cfg).exige_motivo, false);
  assert.deepEqual([compararLinha(rolo, { consumido: 25 }, cfg).situacao, compararLinha(rolo, { consumido: 25 }, cfg).desvio_pct], ['abaixo', -16.7]);
  assert.equal(compararLinha(rolo, { consumido: 30, sobra: 0.4 }, cfg).sobra_curta, true, 'ponta menor que a sobra mínima não volta ao estoque');
  assert.equal(compararLinha(rolo, { consumido: 30, sobra: 1.2 }, cfg).sobra_curta, undefined);
  const barra = { etapa: 'perfis', chave: 'p', descricao: 'Tubo', unidade: 'barra', planejado: 12 };
  assert.equal(compararLinha(barra, { consumido: 12 }, cfg).situacao, 'ok');
  assert.deepEqual([compararLinha(barra, { consumido: 13 }, cfg).situacao, compararLinha(barra, { consumido: 13 }, cfg).desvio_pct], ['acima', 8.3]);
  assert.equal(compararLinha({ ...barra, planejado: 0 }, { consumido: 2 }, cfg).desvio_pct, 100);
  assert.equal(compararLinha(rolo, { consumido: 40 }, producaoCfg({ consumo: { exigir_motivo: false } })).exige_motivo, false, 'exigir o motivo é parâmetro');
});

test('validarApontamento: vírgula decimal, barra inteira, linha fora do plano e o motivo obrigatório fora da tolerância', () => {
  const rolo = { etapa: 'tecido', chave: 'k', descricao: 'Rolo 1 de 2', unidade: 'm', planejado: 30 };
  assert.deepEqual(validarApontamento({ consumido: '30,25', sobra: '1,5', obs: '  ok  ' }, rolo), { consumido: 30.25, sobra: 1.5, motivo_id: null, obs: 'ok' });
  assert.deepEqual(validarApontamento({ consumido: 33, motivo_id: '2' }, rolo), { consumido: 33, sobra: null, motivo_id: 2, obs: null });
  assert.throws(() => validarApontamento({ consumido: 33 }, rolo), /ACIMA do planejado.*escolha o MOTIVO/);
  assert.throws(() => validarApontamento({ consumido: '' }, rolo), /Informe o consumido/);
  assert.throws(() => validarApontamento({ consumido: '   ', motivo_id: 1 }, rolo), /Informe o consumido/, 'só espaços = não informado (não vira zero)');
  // o número digitado: milhar pt-BR com vírgula é lido certo; "1.250" (mil duzentos e cinquenta ou 1,25?) é recusado
  assert.equal(validarApontamento({ consumido: '1.234,5', motivo_id: 1 }, rolo).consumido, 1234.5);
  assert.throws(() => validarApontamento({ consumido: '1.250', motivo_id: 1 }, rolo), /Consumido inválido.*sem ponto de milhar/, '"1.250" é ambíguo: não vira 1,25 em silêncio');
  for (const lixo of ['0x1C', '1e3', '10 m', true, [28.4]]) assert.throws(() => validarApontamento({ consumido: lixo, motivo_id: 1 }, rolo), /inválido/, `lixo recusado: ${JSON.stringify(lixo)}`);
  assert.throws(() => validarApontamento({ consumido: 33, motivo_id: true }, rolo), /Motivo inválido/, 'motivo_id true não vira o motivo 1');
  assert.deepEqual([numero('12.5'), numero('12,5'), numero(' 7 '), numero(''), numero('  '), numero(null)], [12.5, 12.5, 7, null, null, null]);
  assert.throws(() => validarApontamento({ consumido: 'abc' }, rolo), /inválido/);
  assert.throws(() => validarApontamento({ consumido: -1 }, rolo), /inválido/);
  assert.throws(() => validarApontamento({ consumido: 30, sobra: -2 }, rolo), /Sobra inválida/);
  assert.throws(() => validarApontamento({ consumido: 30 }, null), /não está no plano emitido/);
  const barra = { etapa: 'perfis', chave: 'p', descricao: 'Tubo — barra de 6 m', unidade: 'barra', planejado: 12 };
  assert.throws(() => validarApontamento({ consumido: '12,5' }, barra), /BARRAS inteiras/);
  assert.deepEqual(validarApontamento({ consumido: '12', sobra: '3,4' }, barra), { consumido: 12, sobra: 3.4, motivo_id: null, obs: null });
  assert.equal(validarApontamento({ consumido: 0, motivo_id: 1 }, barra).consumido, 0, 'zero é um consumo válido (não foi usado)');
});

test('o quadro planejado × consumido: totais por etapa e unidade só do que foi apontado; lançamento órfão não some', () => {
  const linhas = linhasPlanejadas(retratoDoPlano(doc()));
  const ap = [
    { etapa: 'tecido', chave: 'tecido|sheer x|off|2.9|rolo 1', consumido: 4.1, sobra: 25.9, por_nome: 'João', quando: '2026-11-29 10:00' },
    { etapa: 'tecido', chave: 'tecido|sheer x|off|2.9|rolo 2', consumido: 2.6, sobra: 0.5, motivo_id: 1, motivo: 'Erro de corte', obs: 'faixa refeita' },
    { etapa: 'perfis', chave: 'perfil|bando vision', consumido: 3 },
    { etapa: 'producao', chave: 'producao|PARTE 9|x|un', consumido: 3, descricao: 'PARTE 9 — X', unidade: 'un', planejado: 3 },
  ];
  const q = compararConsumo(linhas, ap);
  assert.deepEqual(q.etapas.map((e) => e.etapa), ['tecido', 'perfis', 'producao', 'instalacao']);
  const tec = q.etapas[0];
  assert.deepEqual(tec.totais, { linhas: 2, apontadas: 2, pendentes: 0, fora_da_tolerancia: 1, de_outra_versao: 0, sem_motivo: 0 });
  assert.deepEqual(tec.unidades, [{ unidade: 'm', planejado: 6.25, planejado_apontado: 6.25, consumido: 6.7, sobra: 26.4, desvio: 0.45, desvio_pct: 7.2 }]);
  assert.deepEqual(tec.linhas.map((l) => [l.descricao, l.consumido, l.desvio, l.situacao, l.motivo, l.sobra_curta || false, l.por]), [
    ['Rolo 1 de 2', 4.1, 0, 'ok', null, false, 'João'], ['Rolo 2 de 2', 2.6, 0.45, 'acima', 'Erro de corte', true, null],
  ]);
  const perf = q.etapas[1];
  assert.deepEqual(perf.totais, { linhas: 4, apontadas: 1, pendentes: 3, fora_da_tolerancia: 1, de_outra_versao: 0, sem_motivo: 1 });
  // (15/12/2026) 2 barras planejadas por perfil — cada rodada fecha as suas: o bandô apontado com 3 (1 a mais)
  assert.deepEqual(perf.unidades, [{ unidade: 'barra', planejado: 8, planejado_apontado: 2, consumido: 3, sobra: 0, desvio: 1, desvio_pct: 50 }], 'o desvio compara o consumido com o planejado DAS LINHAS APONTADAS');
  assert.deepEqual(q.totais, { linhas: linhas.length, apontadas: 3, pendentes: linhas.length - 3, fora_da_tolerancia: 2, sem_motivo: 1, de_outra_versao: 0 });
  assert.deepEqual(q.orfaos, [{ etapa: 'producao', chave: 'producao|PARTE 9|x|un', descricao: 'PARTE 9 — X', unidade: 'un', planejado: 3, consumido: 3, sobra: null, motivo: null, obs: null, por: null, quando: null }]);
  assert.deepEqual(compararConsumo([], []).totais, { linhas: 0, apontadas: 0, pendentes: 0, fora_da_tolerancia: 0, sem_motivo: 0, de_outra_versao: 0 });
});

test('plano emitido × plano de agora: mudar a ORDEM das partes ou a SEQUÊNCIA do corte aparece (a numeração dos rolos muda)', () => {
  const emitido = retratoDoPlano(doc());
  assert.equal(emitido.sequencia, 'partes');
  assert.deepEqual(emitido.partes.map((p) => p.parte), ['PARTE 1', 'PARTE 2']);
  // a PARTE 2 passa a ser a primeira a ficar pronta
  const invertido = retratoDoPlano(doc(null, { ordemPartes: ['PARTE 2', 'PARTE 1'] }));
  const dif = diferencasDoPlano(emitido, invertido);
  assert.equal(dif.iguais, false);
  assert.ok(dif.itens.some((t) => t === 'A ordem de prioridade das partes mudou: PARTE 1 › PARTE 2 → PARTE 2 › PARTE 1.'), JSON.stringify(dif.itens));
  // o pedido inteiro, sem rodadas
  const inteiro = retratoDoPlano(doc(null, { cfg: producaoCfg({ sequencia_de_corte: 'pedido' }) }));
  assert.equal(inteiro.sequencia, 'pedido');
  assert.ok(diferencasDoPlano(emitido, inteiro).itens.some((t) => t === 'A sequência do corte mudou: por rodadas de parte → o pedido inteiro.'));
  // a mesma ordem e a mesma sequência: nada a dizer
  assert.equal(diferencasDoPlano(emitido, retratoDoPlano(doc(null, { ordemPartes: ['PARTE 1', 'PARTE 2'] }))).iguais, true);
});

// ── revisão independente de 29/11/2026 ────────────────────────────────────────────────────────────
test('emitido × agora: peça que troca de PARTE, parte renomeada, CÔMODO e ESPECIFICAÇÃO (cor do perfil, atributos) aparecem — nunca "igual"', () => {
  const base = () => { const f = fila(); return f; };
  const retrato = (f) => retratoDoPlano(montarProducao(f));
  const emitido = retrato(base());
  // a parte 2 foi renomeada
  let f = base(); f.itens.find((i) => i.id === 11).grupo_pedido = 'BLOCO B';
  let dif = diferencasDoPlano(emitido, retrato(f));
  assert.equal(dif.iguais, false);
  assert.equal(dif.resumo.de_parte, 2);
  assert.ok(dif.itens.some((t) => /2 peça\(s\) mudaram de PARTE/.test(t)), JSON.stringify(dif.itens));
  assert.ok(dif.itens.some((t) => /As partes do pedido mudaram — saiu: PARTE 2 — entrou: BLOCO B/.test(t)), JSON.stringify(dif.itens));
  assert.ok(dif.resumo.materiais_por_parte > 0, 'os materiais por parte (as chaves do apontamento) mudam');
  // o cômodo das peças do item 11 mudou
  f = base(); f.itens.find((i) => i.id === 11).ambiente = 'Cozinha';
  dif = diferencasDoPlano(emitido, retrato(f));
  assert.equal(dif.iguais, false); assert.equal(dif.resumo.de_comodo, 2);
  // a cor do perfil e o lado do comando (atributo da venda): o papel imprime os dois
  f = base(); f.itens.find((i) => i.id === 10).cor_perfil = 'Preto';
  dif = diferencasDoPlano(emitido, retrato(f));
  assert.equal(dif.iguais, false); assert.equal(dif.resumo.com_especificacao, 2);
  assert.ok(dif.itens.some((t) => /ESPECIFICAÇÃO alterada/.test(t)));
  const f0 = base(); const f1 = base(); f1.itens.find((i) => i.id === 10).cor_perfil = 'Preto';
  assert.notEqual(assinaturaDaFila(f0.itens, f0.pecas).hash, assinaturaDaFila(f1.itens, f1.pecas).hash, 'a assinatura da fila enxerga a cor do perfil');
  const f2 = base(); f2.itens.find((i) => i.id === 10).atributos = { ...(f2.itens.find((i) => i.id === 10).atributos || {}), lado_comando: 'Direito' };
  assert.notEqual(assinaturaDaFila(f0.itens, f0.pecas).hash, assinaturaDaFila(f2.itens, f2.pecas).hash, '… e os atributos da venda');
  const f3 = base(); f3.itens.find((i) => i.id === 10).observacoes = 'trocar o lado';
  assert.notEqual(assinaturaDaFila(f0.itens, f0.pecas).hash, assinaturaDaFila(f3.itens, f3.pecas).hash, '… e a observação');
});

test('lançamento feito noutra VERSÃO do plano cuja linha mudou volta a PENDENTE (não é comparado com o rolo errado)', () => {
  const linhas = linhasPlanejadas(retratoDoPlano(doc()));
  const rolo1 = linhas.find((l) => l.etapa === 'tecido' && /rolo 1/.test(l.chave));
  const ap = [{ etapa: 'tecido', chave: rolo1.chave, versao_plano: 1, planejado: 49.5, consumido: 49.6, sobra: 0.3, por_nome: 'João', quando: '2026-11-29 10:00' }];
  const q = compararConsumo(linhas, ap, undefined, { versao: 2 });
  const l = q.etapas[0].linhas.find((x) => x.chave === rolo1.chave);
  assert.equal(l.situacao, 'pendente'); assert.equal(l.consumido, null);
  assert.deepEqual([l.de_outra_versao.versao, l.de_outra_versao.planejado, l.de_outra_versao.consumido, l.de_outra_versao.por], [1, 49.5, 49.6, 'João']);
  assert.equal(q.totais.de_outra_versao, 1); assert.equal(q.orfaos.length, 0);
  // mesma versão, ou outra versão com o MESMO planejado: o lançamento vale
  assert.equal(compararConsumo(linhas, ap, undefined, { versao: 1 }).etapas[0].linhas.find((x) => x.chave === rolo1.chave).consumido, 49.6);
  const igual = [{ ...ap[0], planejado: rolo1.planejado, consumido: rolo1.planejado }];
  assert.equal(compararConsumo(linhas, igual, undefined, { versao: 2 }).etapas[0].linhas.find((x) => x.chave === rolo1.chave).situacao, 'ok');
});

test('linhas planejadas: a chave é única — duas linhas na mesma chave viram uma, com o planejado somado', () => {
  const d = retratoDoPlano(doc());
  d.compra = { ...(d.compra || {}), tecido_fora_do_plano: [
    { colecao: 'Linho Wide', cor: 'Bege', largura_rolo: 2.8, metros: 3.2, pecas: 1 },
    { colecao: 'LINHO WIDE', cor: 'BEGE', largura_rolo: 2.8, metros: 5.1, pecas: 2 },
  ] };
  const linhas = linhasPlanejadas(d);
  const chaves = linhas.map((l) => `${l.etapa}|${l.chave}`);
  assert.equal(new Set(chaves).size, chaves.length, 'nenhuma chave repetida');
  const fora = linhas.filter((l) => /^tecido-fora\|/.test(l.chave));
  assert.equal(fora.length, 1); assert.equal(fora[0].planejado, 8.3); assert.equal(fora[0].detalhe.pecas, 3);
});

test('tolerância decidida pela QUANTIDADE: com 0 % qualquer desvio pede motivo; 3,04 % não passa por 3 %', () => {
  const cfg = producaoCfg({});
  const comp = { etapa: 'producao', chave: 'k', descricao: 'Parafuso', unidade: 'un', planejado: 2500 };
  assert.deepEqual([compararLinha(comp, { consumido: 2501 }, cfg).situacao, compararLinha(comp, { consumido: 2499 }, cfg).situacao, compararLinha(comp, { consumido: 2500 }, cfg).situacao], ['acima', 'abaixo', 'ok']);
  assert.throws(() => validarApontamento({ consumido: 2501 }, comp, cfg), /escolha o MOTIVO/);
  const rolo = { etapa: 'tecido', chave: 'r', descricao: 'Rolo', unidade: 'm', planejado: 28.4 };
  assert.equal(compararLinha(rolo, { consumido: 29.264 }, cfg).situacao, 'acima', '3,04 % está fora de 3 %');
  assert.equal(compararLinha(rolo, { consumido: 29.25 }, cfg).situacao, 'ok', '2,99 % está dentro');
  assert.equal(compararLinha({ ...rolo, planejado: 0 }, { consumido: 0 }, cfg).situacao, 'ok');
});

test('CSV do relatório: texto que começa com = + - @ não vira fórmula na planilha; os números continuam números', () => {
  const csv = relatorioDeConsumoCsv({ linhas: [
    { pedido: 'PED-1', etapa: 'tecido', descricao: '=HYPERLINK("http://x";"ver")', unidade: 'm', planejado: 30, consumido: 28.5, sobra: 1.5, motivo: '+motivo', obs: '-2 m no começo do rolo', por: '@joao', quando: '2026-11-29 10:00' },
  ] });
  const linha = csv.split('\r\n')[1];
  assert.ok(linha.includes(`"'=HYPERLINK(""http://x"";""ver"")"`), linha);
  assert.ok(linha.includes(`"'+motivo"`) && linha.includes(`"'-2 m no começo do rolo"`) && linha.includes(`"'@joao"`), linha);
  assert.ok(linha.includes(';30;28,5;-1,5;1,5;'), `os números (inclusive o desvio negativo) seguem como números: ${linha}`);
});

test('linhas planejadas RESUMIDAS POR PEDIDO: tecido por coleção × cor × largura, perfil por perfil, componente no pedido inteiro', () => {
  const plano = retratoDoPlano(doc());
  const det = linhasPlanejadas(plano);
  const res = linhasPlanejadas(plano, { nivel: 'pedido' });
  const de = (ls, etapa) => ls.filter((l) => l.etapa === etapa);
  // tecido: os dois rolos da largura viram UMA linha, com os metros da largura
  assert.deepEqual(de(res, 'tecido').map((l) => [l.chave, l.grupo, l.descricao, l.unidade, l.planejado]), [
    ['tecido|sheer x|off|2.9|pedido', 'Tecido', 'SHEER X · OFF — rolo de 2,90 m de largura', 'm', 6.25],
  ]);
  assert.equal(de(res, 'tecido')[0].detalhe.rolos, 2);
  assert.equal(Math.round(de(det, 'tecido').reduce((s, l) => s + l.planejado, 0) * 100) / 100, 6.25, 'a soma dos rolos = a linha do pedido');
  // perfis: já eram por pedido — iguais nos dois níveis
  assert.deepEqual(de(res, 'perfis'), de(det, 'perfis'));
  // componentes e material de instalação: a soma das partes, uma linha por item
  const comando = de(res, 'producao').filter((l) => l.descricao === 'Comando Mini');
  assert.deepEqual(comando.map((l) => [l.chave, l.grupo, l.planejado]), [['producao|pedido|comando mini|un', 'Componentes da produção', 4]]);
  assert.deepEqual(de(res, 'instalacao').map((l) => [l.grupo, l.descricao, l.planejado]), [['Material de instalação', 'Garra p/ Bandô Vision', 14]]);
  for (const etapa of ['producao', 'instalacao']) {
    const soma = (ls) => Math.round(ls.reduce((s, l) => s + Number(l.planejado), 0) * 1000) / 1000;
    assert.equal(soma(de(res, etapa)), soma(de(det, etapa)), `${etapa}: o total do pedido = a soma das partes`);
  }
  assert.ok(res.length < det.length, 'o quadro por pedido é mais curto que o detalhado');
  assert.equal(new Set(res.map((l) => `${l.etapa}|${l.chave}`)).size, res.length, 'a chave identifica a linha');
  // o quadro e a validação funcionam igual no nível resumido
  const q = compararConsumo(res, [{ etapa: 'tecido', chave: 'tecido|sheer x|off|2.9|pedido', consumido: 6.5, sobra: null, motivo_id: 3, motivo: 'Erro de corte', obs: null, versao_plano: 1 }], producaoCfg({}));
  const lt = q.etapas.find((e) => e.etapa === 'tecido').linhas[0];
  assert.equal(lt.desvio, 0.25); assert.equal(lt.situacao, 'acima');
});

test('parâmetro do nível do planejado × consumido: "pedido" é o padrão; valor estranho volta ao padrão', () => {
  assert.equal(producaoCfg({}).consumo.nivel, 'pedido');
  assert.equal(producaoCfg({ consumo: { nivel: 'detalhado' } }).consumo.nivel, 'detalhado');
  assert.equal(producaoCfg({ consumo: { nivel: 'x' } }).consumo.nivel, 'pedido');
});

test('diferenças (Núcleo v14.105): o esquadro da largura do rolo e o corte entre mantas mudaram depois da emissão', () => {
  const r = retratoDoPlano(doc());
  // plano emitido antes da v14.105: as chaves do esquadro da largura não existiam (nem nas margens nem nas larguras)
  const antes = { ...r, folgas: { ...(r.folgas || {}) } };
  delete antes.folgas.esquadro_largura_sheer_cm; delete antes.folgas.esquadro_largura_lisa_cm;
  // agora: corte entre mantas 4 cm e o esquadro do SHEER em 5 cm — o Núcleo aplica 5 cm no rolo de 2,90 m do pedido
  const comEsquadro = (d, cm) => ({ ...d, tecido: d.tecido.map((t) => ({ ...t, larguras: t.larguras.map((l) => ({ ...l, esquadro_largura_cm: cm, largura_util_m: Math.round((l.largura_rolo - cm / 100) * 1000) / 1000 })) })) });
  const agora = comEsquadro({ ...r, folgas: { ...(r.folgas || {}), faixa_esquadro_cm: 4, esquadro_largura_lisa_cm: 0, esquadro_largura_sheer_cm: 5 } }, 5);
  const dif = diferencasDoPlano(antes, agora);
  assert.equal(dif.iguais, false);
  const frase = dif.itens.find((x) => /margens de produção mudaram/.test(String(x)));
  assert.ok(frase, 'a mudança das margens aparece');
  assert.match(String(frase), /corte entre mantas 0,0 → 4,0 cm/);
  assert.ok(dif.itens.some((x) => /SHEER X · OFF · 2,90 m: esquadro da largura do rolo 0,0 → 5,0 cm \(largura útil 2,85 m\)/.test(String(x))), dif.itens.join(' | '));
  // chave ausente (plano antigo) = zero: sem margem nenhuma de um lado e de outro, nada a acusar
  const igual = diferencasDoPlano(antes, { ...r, folgas: { ...(r.folgas || {}), esquadro_largura_lisa_cm: 0, esquadro_largura_sheer_cm: 0 } });
  assert.equal(igual.iguais, true, 'chave ausente (plano antigo) = zero: não acusa diferença');
});

test('diferenças (Núcleo v14.105): margem que não vale para o pedido não pede reemissão (revisão de 30/11)', () => {
  const r = retratoDoPlano(doc());
  // pedido SÓ de sheer: o cliente cadastra o esquadro dos LISOS — o Núcleo não muda nada neste pedido
  const soLisos = diferencasDoPlano(r, { ...r, folgas: { ...(r.folgas || {}), esquadro_largura_lisa_cm: 4 } });
  assert.equal(soLisos.iguais, true, soLisos.itens.join(' | '));
  // "bater as faixas" (sheer) num pedido sem faixa de sheer, e a ponta da barra num pedido sem barra: idem
  const semSheer = { ...r, tecido: r.tecido.map((t) => ({ ...t, larguras: t.larguras.map((l) => ({ ...l, rolos: l.rolos.map((ro) => ({ ...ro, faixas: ro.faixas.map((f) => { const { faixas_cm: _x, ...resto } = f; return resto; }) })) })) })) };
  const semBarra = { ...semSheer, perfis: [] };
  const fora = diferencasDoPlano(semBarra, { ...semBarra, folgas: { ...(semBarra.folgas || {}), sheer_faixas_cm: 8, barra_ponta_cm: 5, serra_mm: 3 } });
  assert.equal(fora.iguais, true, fora.itens.join(' | '));
  // as mesmas margens num pedido que TEM faixa de sheer (o Núcleo põe faixas_cm nela) e barra: acusa
  const comFaixa = (d, cm) => ({ ...d, tecido: d.tecido.map((t) => ({ ...t, larguras: t.larguras.map((l) => ({ ...l, rolos: l.rolos.map((ro) => ({ ...ro, faixas: ro.faixas.map((f) => ({ ...f, faixas_cm: cm })) })) })) })) });
  const comBarra = { ...semSheer, perfis: [{ perfil: 'Base Sheer', n_barras: 2, cortes: 4, barras: [] }] };
  const dentro = diferencasDoPlano(comBarra, comFaixa({ ...comBarra, folgas: { ...(comBarra.folgas || {}), sheer_faixas_cm: 8, barra_ponta_cm: 5 } }, 8));
  const frase = dentro.itens.find((x) => /margens de produção mudaram/.test(String(x)));
  assert.match(String(frase), /ponta da barra 0,0 → 5,0 cm/);
  assert.match(String(frase), /faixas do sheer 0,0 → 8,0 cm/);
  // margem com centésimo não vira outro número no texto
  const fina = diferencasDoPlano(comBarra, { ...comBarra, folgas: { ...(comBarra.folgas || {}), barra_ponta_cm: 3.25 } });
  assert.match(fina.itens.join(' '), /ponta da barra 0,0 → 3,25 cm/);
});

test('diferencasDoPlano — a CONFERÊNCIA DOS CORTES que mudou pede reemissão (o aviso do papel é do plano emitido)', () => {
  const div = (linha, tipo, delta) => ({ estrutura: 'Soft Sheer Mini — Bandô Vision', linha, tipo, delta_cm: delta });
  const base = { pecas: [], tecido: [], perfis: [], partes: [] };
  const antes = { ...base, conferencia: { divergencias: [div('Rolete da Base Duo', 'medida', 0.4), div('Tecido (Altura)', 'medida', -25), div('Tubo rolete', 'corte_so_nucleo', null), div('Base Sheer (Duo)', 'so_estrutura', null)] } };
  const agora = { ...base, conferencia: { divergencias: [div('Tecido (Altura)', 'medida', -25)] } };
  const d = diferencasDoPlano(antes, agora);
  assert.equal(d.iguais, false);
  assert.ok(d.itens.some((t) => /conferência dos cortes mudou: 3 → 1/.test(t)), d.itens.join(' | '));
  // as mesmas regras graves (a não grave não conta) = nada a reemitir; plano sem a conferência não acusa
  assert.equal(diferencasDoPlano(agora, { ...agora, conferencia: { divergencias: [...agora.conferencia.divergencias, div('X', 'so_nucleo', null)] } }).iguais, true);
  assert.equal(diferencasDoPlano(base, agora).iguais, true);
  // revisão de 07/12: a mesma Estrutura em DUAS variantes do Núcleo — acertar uma delas muda o papel (2 → 1)
  const dv = (variante) => ({ estrutura: 'Motorizada Sheer 47', variante, linha: 'Base Duo', tipo: 'medida', delta_cm: 0.2, nucleo: 'Base Duo' });
  const duas = { ...base, conferencia: { divergencias: [dv('mot_sheer_plus_47'), dv('mot_sheer_plus_47_b')] } };
  const uma = { ...base, conferencia: { divergencias: [dv('mot_sheer_plus_47')] } };
  const d2 = diferencasDoPlano(duas, uma);
  assert.equal(d2.iguais, false);
  assert.ok(d2.itens.some((t) => /conferência dos cortes mudou: 2 → 1/.test(t)), d2.itens.join(' | '));
  // a ordem e o delta escrito de outro jeito (0.2 × "0.2") não mudam nada
  assert.equal(diferencasDoPlano(duas, { ...base, conferencia: { divergencias: [{ ...dv('mot_sheer_plus_47_b'), delta_cm: '0.2' }, dv('mot_sheer_plus_47')] } }).iguais, true);
});

test('conferirCortes — o adiamento do par de nome parecido nunca esconde divergência (revisão de 07/12)', () => {
  const L = 134;
  const pcp = (arr) => calcularPecaPelaEstrutura({ unidade: 'cm', cortes: arr.map(([nome, d]) => ({ dim: 'L', nome, barra: 6, formula: `L - ${d}` })) }, { largura: L, altura: 200 }).cortes;
  const nuc = (arr) => arr.map(([comp, d]) => ({ comp, base: 'L', delta: -d, medida: Math.round((L - d) * 10) / 10 }));
  const graves = (r) => r.cortes.filter((c) => ['difere', 'qtd_difere'].includes(c.conf.situacao)).length + r.so_nucleo.filter((n) => n.cm != null).length;
  // o caso real (07/12): o mesmo corte com outro nome — nada a acusar
  assert.equal(graves(conferirCortes(pcp([['Base Sheer (Duo)', 2.8], ['Rolete da Base Duo', 3.2]]), nuc([['Base Duo', 2.8], ['Tubo rolete', 3.2]]))), 0);
  // TROCA: as medidas do superior e do inferior trocadas entre o PCP e o Núcleo — as duas acusam
  const troca = conferirCortes(pcp([['Perfil Superior Trilho', 1], ['Perfil Inferior Trilho', 2]]), nuc([['Perfil superior', 2], ['Perfil inferior', 1]]));
  assert.equal(graves(troca), 2, JSON.stringify(troca.cortes.map((c) => [c.nome, c.conf.situacao])));
  // COINCIDÊNCIA: medida igual entre nomes sem nenhuma palavra em comum não explica a divergência do lateral
  assert.equal(graves(conferirCortes(pcp([['Perfil lateral X', 1], ['Tampa', 2]]), nuc([['Perfil lateral', 2], ['Cantoneira', 1]]))), 2);
  // CONFIRMAÇÃO: o par de medida igual vai para outro corte de nome mais parecido — a divergência volta
  const conf = conferirCortes(pcp([['Perfil lateral X', 1], ['Tampa', 2], ['Cantoneira de aluminio fixacao', 1]]), nuc([['Perfil lateral', 2], ['Cantoneira', 1]]));
  assert.equal(conf.cortes.find((c) => c.nome === 'Perfil lateral X').conf.situacao, 'difere');
});

test('TRAVA DO CORTE COMEÇADO — o plano DO TECIDO mudaria? Só rolo, faixa, corte e metros por largura contam', () => {
  const A = retratoDoPlano(doc());
  const noPlano = A.pecas.filter(pecaNoPlanoDeRolos);
  assert.equal(noPlano.length, 4, 'as 4 peças do pedido estão no plano dos rolos');
  assert.equal(tecidoDoPlanoMudou(A, retratoDoPlano(doc())).mudou, false, 'o mesmo plano não muda');
  // só a conferência (o aviso do papel) ou a especificação mudou: o tecido não muda — reemitir pode
  const soConferencia = { ...retratoDoPlano(doc()), conferencia: { divergencias: [{ estrutura: 'X', linha: 'Y', tipo: 'medida', delta_cm: 1 }] } };
  assert.equal(tecidoDoPlanoMudou(A, soConferencia).mudou, false);
  const outraEspec = retratoDoPlano(doc()); outraEspec.pecas[0].cor_perfil = 'Preto';
  assert.equal(tecidoDoPlanoMudou(A, outraEspec).mudou, false);
  // a peça mudou de faixa / de rolo do estoque / o corte dela mudou / os metros da largura mudaram
  const deFaixa = retratoDoPlano(doc()); deFaixa.pecas[0].tecido.faixa_n = 9;
  const t1 = tecidoDoPlanoMudou(A, deFaixa);
  assert.equal(t1.mudou, true); assert.ok(t1.itens.some((x) => /1 peça\(s\) mudariam de rolo ou de faixa/.test(x)), t1.itens.join(' | '));
  const deRolo = retratoDoPlano(doc()); deRolo.pecas[1].tecido.rolo_codigo = 'R-0019';
  assert.equal(tecidoDoPlanoMudou(A, deRolo).mudou, true);
  const deCorte = retratoDoPlano(doc()); deCorte.pecas[2].tecido.corte_altura_cm += 1;
  assert.ok(tecidoDoPlanoMudou(A, deCorte).itens.some((x) => /corte do tecido diferente/.test(x)));
  const deMetros = retratoDoPlano(doc()); deMetros.tecido[0].larguras[0].metros = Number(deMetros.tecido[0].larguras[0].metros) + 0.5;
  assert.ok(tecidoDoPlanoMudou(A, deMetros).itens.some((x) => /metros de tecido mudariam em 1 largura/.test(x)));
  // peça que sai do plano dos rolos (vai cortar à parte) e peça nova no plano
  const fora = retratoDoPlano(doc()); fora.pecas[3].tecido.fora_do_plano = true;
  assert.ok(tecidoDoPlanoMudou(A, fora).itens.some((x) => /1 peça\(s\) sairiam do plano dos rolos/.test(x)));
});

test('TRAVA DO CORTE COMEÇADO — começou? bipagem fora do corte de perfis ou rolo do estoque sem a reserva do pedido', () => {
  const setores = [{ id: 1, nome: 'Corte Perfil', ordem_corte: true }, { id: 2, nome: 'Corte Tecido RL', ordem_corte: true }, { id: 3, nome: 'Montagem' }, { id: 4, nome: 'Cortina', ordem_corte: true }];
  const base = { pecaIds: [1, 2, 3], setores, setoresCorteIds: [], usos: [], reservas: [] };
  const et = (peca_id, setor_id, inicio, fim = null) => ({ peca_id, setor_id, inicio, fim });
  assert.equal(corteDoTecidoComecou(base).comecou, false, 'nada bipado, sem estoque: não começou');
  // só o corte dos PERFIS: o tecido ainda não foi cortado
  assert.equal(corteDoTecidoComecou({ ...base, etapas: [et(1, 1, 'x', 'y'), et(2, 1, 'x')] }).comecou, false);
  // o corte do tecido (início basta), uma célula, a montagem — e peça de fora do plano não conta
  const c1 = corteDoTecidoComecou({ ...base, etapas: [et(1, 2, 'x'), et(9, 3, 'x', 'y')] });
  assert.deepEqual([c1.comecou, c1.pecas_bipadas, c1.setores], [true, 1, ['Corte Tecido RL']]);
  assert.equal(corteDoTecidoComecou({ ...base, etapas: [et(3, 3, null, 'y')] }).comecou, true, 'passou da montagem = o tecido foi cortado');
  assert.equal(corteDoTecidoComecou({ ...base, etapas: [et(3, 4, 'x')] }).comecou, true, 'célula de corte que corta tudo');
  assert.equal(corteDoTecidoComecou({ ...base, etapas: [et(9, 2, 'x')] }).comecou, false, 'peça fora do plano dos rolos');
  assert.equal(corteDoTecidoComecou({ ...base, etapas: [et(1, 2, null, null)] }).comecou, false, 'etapa sem início nem fim');
  // o parâmetro "setores de corte" manda: com ele, o Corte Perfil marcado no cadastro não é mais setor de corte
  assert.equal(corteDoTecidoComecou({ ...base, setoresCorteIds: [2], etapas: [et(1, 1, 'x')] }).comecou, true);
  // os rolos do estoque: reserva inteira = não começou; sem reserva (baixa/sobra) ou menor = começou
  const usos = [{ rolo_id: 5, codigo: 'R-0005', metros: 10 }, { rolo_id: 6, codigo: 'R-0006', metros: 4.2 }];
  assert.equal(corteDoTecidoComecou({ ...base, usos, reservas: [{ rolo_id: 5, metros: 10 }, { rolo_id: 6, metros: 4.2 }] }).comecou, false);
  const c2 = corteDoTecidoComecou({ ...base, usos, reservas: [{ rolo_id: 5, metros: 10 }] });
  assert.deepEqual([c2.comecou, c2.rolos_sem_reserva], [true, ['R-0006']]);
  assert.deepEqual(corteDoTecidoComecou({ ...base, usos, reservas: [{ rolo_id: 5, metros: 3 }, { rolo_id: 6, metros: 4.2 }] }).rolos_sem_reserva, ['R-0005']);
  // a frase diz por que e o que mudaria
  const frase = fraseDaTrava({ pecas_bipadas: 2, setores: ['Corte Tecido RL'], rolos_sem_reserva: ['R-0006'] }, { itens: ['3 peça(s) mudariam de rolo ou de faixa'] });
  assert.ok(/JÁ COMEÇOU \(2 peça\(s\) do plano dos rolos já bipada\(s\) \(Corte Tecido RL\); rolo\(s\) R-0006 com baixa ou sobra lançada\)/.test(frase), frase);
  assert.ok(/3 peça\(s\) mudariam de rolo ou de faixa/.test(frase) && /só o administrador/.test(frase), frase);
});
