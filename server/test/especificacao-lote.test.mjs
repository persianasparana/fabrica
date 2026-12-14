/**
 * A ESPECIFICAÇÃO COMPLETA no lote de produção (14/12/2026) — sem banco, sem rede.
 * Ela é acrescentada DEPOIS do plano (`especificacaoNasPecas`): não entra no retrato emitido, não muda a comparação
 * "emitido × agora" e vale para o plano já emitido sem reemitir.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { montarProducao } from '../src/producao.js';
import { DE_PARA_VARIANTE } from '../src/db.js';
import { retratoDoPlano, aplicarAndamento, diferencasDoPlano } from '../src/plano-emitido.js';
import { especificacaoNasPecas } from '../src/especificacao-pedido.js';
import { rotulosVazios } from '../src/especificacao-peca.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const VARIANTE = new Map(DE_PARA_VARIANTE);
const ESTRUTURAS = SEED.map((p, i) => ({ id: i + 1, ...p, ativo: true, variantes_nucleo: VARIANTE.has(p.chave) ? [VARIANTE.get(p.chave)] : [] }));
const SETORES = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const LINHAS = (L, H) => [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.8], ['Base Sheer', 'L', -2.8], ['Tubo rolete', 'L', -3.2], ['Tecido largura', 'L', -3], ['Tecido altura', '2H', 15]]
  .map(([comp, base, delta]) => ({ comp, medida: Math.round(((base === 'L' ? L : 2 * H) + delta) * 10) / 10, base, delta }));

// um pedido de 4 peças em 2 partes (o mesmo molde do teste do plano emitido), com o que a venda preencheu nos itens
function fila() {
  const def = [
    { id: 1, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 123.2, A: 197.5 },
    { id: 2, item: 10, parte: 'PARTE 1', comodo: 'Sala', L: 123.2, A: 197.5 },
    { id: 3, item: 11, parte: 'PARTE 2', comodo: 'Quarto', L: 150, A: 100 },
    { id: 4, item: 11, parte: 'PARTE 2', comodo: 'Quarto', L: 150, A: 100 },
  ];
  const itens = [
    { id: 10, produto: 'Cortina Rolô', produto_sku: 'soft_sheer', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: 'Sala', grupo_pedido: 'PARTE 1', observacoes: 'Sentido esquerda para direita',
      atributos: { acabamento: 'Com bandô', lado_do_comando: 'Direito', altura_do_comando: 1.9, local_de_instalacao: 'Livre' }, spec_nucleo: { produto_sku: 'soft_sheer', acabamento: 'Com bandô' } },
    { id: 11, produto: 'Cortina Rolô', produto_sku: 'soft_sheer', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: 'Quarto', grupo_pedido: 'PARTE 2', observacoes: '',
      atributos: { acabamento: 'Com bandô', lado_do_comando: 'Esquerdo', enrolamento: 'Invertido' }, spec_nucleo: { produto_sku: 'soft_sheer', acabamento: 'Com bandô', nucleoTrilhoPlus: true } },
  ];
  const pecas = def.map((p, i) => ({ id: p.id, item_id: p.item, numero: i + 1, cod_barras: `PP${p.item}-${p.id}`, largura: p.L, altura: p.A, medidas: p.id === 4 ? { comando: 120 } : null, conclusao: null, gaveta_id: null, etapas: [] }));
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
const texto = (lista) => (lista || []).map((x) => (x.rotulo ? `${x.rotulo}: ${x.texto}` : x.texto));

test('cada peça do lote ganha a especificação do SEU item; o lote recebido não é tocado', () => {
  const f = fila();
  const d = montarProducao(f);
  const antes = JSON.stringify(d);
  const c = especificacaoNasPecas(d, { itens: f.itens, pecas: f.pecas, rotulos: rotulosVazios() });
  assert.equal(JSON.stringify(d), antes, 'o lote original não muda');
  const e1 = texto(c.pecas.find((p) => p.id === 1).especificacao);
  assert.ok(e1.includes('Lado do comando: Direito') && e1.includes('Altura do comando: 1,90 m') && e1.includes('Local de instalação: Livre'), e1.join(' | '));
  assert.equal(e1[e1.length - 1], 'Obs.: Sentido esquerda para direita');
  const e4 = texto(c.pecas.find((p) => p.id === 4).especificacao);
  assert.ok(e4.includes('Com trilho plus (barra estabilizadora)') && e4.includes('Enrolamento: Invertido') && e4.includes('Altura do comando: 1,20 m'), e4.join(' | '));
  // só o que a peça tem: a 3 (mesmo item da 4, sem a medida do comando) não diz altura do comando
  assert.ok(!texto(c.pecas.find((p) => p.id === 3).especificacao).some((t) => /comando: 1,2/.test(t)));
  // as outras chaves do lote ficam como estavam
  assert.deepEqual({ ...c, pecas: null }, { ...d, pecas: null });
});

test('fora do plano: o retrato emitido não muda e "conferir com o plano de agora" não acusa diferença', () => {
  const f = fila();
  const d = montarProducao(f);
  const retrato = retratoDoPlano(d);
  const c = especificacaoNasPecas(d, { itens: f.itens, pecas: f.pecas });
  assert.equal(JSON.stringify(retratoDoPlano(d)), JSON.stringify(retrato), 'o retrato de agora é o de antes');
  const dif = diferencasDoPlano(retrato, c);
  assert.equal(dif.iguais, true, JSON.stringify(dif).slice(0, 400));
  // o plano EMITIDO com o andamento de agora também recebe a especificação — sem reemitir
  const emitido = aplicarAndamento(retrato, { pecas: f.pecas.slice(0, 3), setores: SETORES });
  const ce = especificacaoNasPecas(emitido, { itens: f.itens, pecas: f.pecas.slice(0, 3) });
  assert.ok(ce.pecas.filter((p) => p.id !== 4).every((p) => Array.isArray(p.especificacao) && p.especificacao.length));
  // a peça que saiu da fila depois da emissão fica sem a chave (o documento mostra o básico, como antes)
  assert.equal(ce.pecas.find((p) => p.id === 4).especificacao, undefined);
  assert.equal(ce.pecas.find((p) => p.id === 4).fora_da_fila, true);
});

test('lote vazio ou sem peças: devolvido como veio', () => {
  assert.equal(especificacaoNasPecas(null, {}), null);
  const vazio = { pecas: [] };
  assert.equal(especificacaoNasPecas(vazio, { itens: [], pecas: [] }), vazio);
});
