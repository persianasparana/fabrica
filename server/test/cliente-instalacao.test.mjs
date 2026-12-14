/**
 * O CLIENTE E O ENDEREÇO DA INSTALAÇÃO no documento 4 (14/12/2026, 2026.12.14d) — sem banco, sem rede.
 * O que importa provar:
 *   · o endereço da instalação pela MESMA regra do PDF do pedido do Comercial (o "outro endereço de entrega" do pedido ›
 *     o do cadastro do cliente: "endereço, número · complemento · bairro · cidade/UF · CEP") e de onde ele veio;
 *   · os dados completos do cliente (CPF/CNPJ, telefones, e-mail, contato no local, consultor, entrega, observações) e o
 *     empreendimento com a unidade; campo vazio, ZERO ou cru não sai;
 *   · sem o Comercial (fora do ar, sem a chave, pedido sem vínculo) o quadro sai com o que a Fábrica tem — nunca derruba;
 *   · o Comercial é lido com timeout curto e cache curto (60 s; a falha, 15 s), uma vez só para chamadas juntas;
 *   · fora do retrato do plano: "conferir com o plano de agora" não muda.
 * Dados FICTÍCIOS.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  quadroDaInstalacao, lerClienteDaInstalacao, limparCacheDaInstalacao, enderecoDe, documentoDe, extrairDoPedido,
  limpo, TIMEOUT_MS, CACHE_OK_MS, CACHE_FALHA_MS, OBS_MAX,
} from '../src/cliente-instalacao.js';
import { montarProducao } from '../src/producao.js';
import { DE_PARA_VARIANTE } from '../src/db.js';
import { retratoDoPlano, diferencasDoPlano } from '../src/plano-emitido.js';

// o detalhe do pedido como o `findPedido` do Comercial devolve (`client: true`, `empreendimento: true`, consultor, …)
const CLIENTE = {
  id: 'c0000000-0000-0000-0000-000000000001', nome: 'Exemplo Fictício Comércio Ltda', nomeFantasia: 'Loja Fictícia',
  tipoPessoa: 'PJ', cpfCnpj: '11.222.333/0001-81', telefone: '(41) 3000-0000', telefoneAlt: '(41) 99999-0000',
  email: 'compras@exemplo-ficticio.com.br', endereco: 'Rua das Acácias Fictícias', numero: '100', complemento: 'Sala 2',
  bairro: 'Centro', cidade: 'Curitiba', estado: 'PR', cep: '80000-000', latitude: null, longitude: null,
  contatoNome: 'Pessoa de Contato', contatoCargo: 'Gerente', contatoCelular: '(41) 98888-0000', contatoEmail: 'contato@exemplo-ficticio.com.br',
  observacoes: 'nota interna do cadastro — não é do pedido', crea: null, ehArquiteto: false,
};
const detalheDe = (extra = {}) => ({
  id: 'p0000000-0000-0000-0000-000000000025', pedidoCodigo: 'PED-1', pedidoStatus: 'EM_PRODUCAO', numero: 25, ano: 2026,
  observacoes: 'Portaria fecha às 18h.\nLevar escada grande.', enderecoEntrega: null, unidade: null, empreendimento: null,
  consultor: { id: 'u1', nome: 'Vendedor Fictício', email: 'v@exemplo-ficticio.com.br' },
  client: { ...CLIENTE }, itens: [{ id: 'i1', tipo: 'Cortina Rolô', larguraCm: 120, alturaCm: 160 }], ambientes: [], pagamentos: [],
  ...extra,
});
const LOCAL = { comercial_id: 'p0000000-0000-0000-0000-000000000025', cliente: 'EXEMPLO FICTÍCIO (nome da liberação)', vendedor: 'Vendedor Guardado', observacoes: 'obs guardada na liberação', data_entrega: '2026-12-18' };
// a regra do Comercial (`pdf-pedido.ts` joinNonEmpty + enderecoCliente), copiada como referência
const joinNonEmpty = (parts, sep = ' ') => parts.filter((p) => p && String(p).trim()).join(sep);
const enderecoDoComercial = (c) => joinNonEmpty([joinNonEmpty([c.endereco, c.numero], ', '), c.complemento, c.bairro, joinNonEmpty([c.cidade, c.estado], '/'), c.cep], ' · ');

test('endereço da instalação: o "outro endereço de entrega" do pedido vence o do cadastro — e o quadro diz de onde veio', () => {
  const q = quadroDaInstalacao({ local: LOCAL, detalhe: extrairDoPedido(detalheDe({ enderecoEntrega: '  Av. Fictícia de Entrega, 2000\r\nBloco B  -  Apto 31 \n\n Curitiba/PR ' })) });
  assert.equal(q.disponivel, true);
  assert.deepEqual(q.endereco, { texto: 'Av. Fictícia de Entrega, 2000 · Bloco B - Apto 31 · Curitiba/PR', origem: 'pedido' });
});

test('endereço da instalação: sem o do pedido, o do CADASTRO pela regra do PDF do pedido do Comercial', () => {
  const q = quadroDaInstalacao({ local: LOCAL, detalhe: extrairDoPedido(detalheDe()) });
  assert.deepEqual(q.endereco, { texto: 'Rua das Acácias Fictícias, 100 · Sala 2 · Centro · Curitiba/PR · 80000-000', origem: 'cadastro' });
  assert.equal(q.endereco.texto, enderecoDoComercial(CLIENTE));
  // a mesma conta do Comercial com partes faltando (sem número, sem complemento, sem UF, só a cidade…)
  const campos = ['endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado', 'cep'];
  for (let m = 0; m < 1 << campos.length; m += 1) {
    const c = Object.fromEntries(campos.map((k, i) => [k, m & (1 << i) ? CLIENTE[k] : (i % 2 ? '' : null)]));
    assert.equal(enderecoDe(c), enderecoDoComercial(c) || null, JSON.stringify(c));
  }
  // nem o pedido nem o cadastro têm endereço: nada (a página avisa)
  const sem = quadroDaInstalacao({ local: LOCAL, detalhe: extrairDoPedido(detalheDe({ client: { nome: 'Fulano Fictício' } })) });
  assert.equal(sem.endereco, null);
});

test('os dados completos do cliente: CPF/CNPJ, telefones, e-mail, contato no local, consultor, entrega e observações', () => {
  const q = quadroDaInstalacao({ local: LOCAL, detalhe: extrairDoPedido(detalheDe()) });
  assert.deepEqual(q.cliente, {
    nome: 'Exemplo Fictício Comércio Ltda', nome_fantasia: 'Loja Fictícia', documento: { rotulo: 'CNPJ', texto: '11.222.333/0001-81' },
    telefone: '(41) 3000-0000', telefone_alt: '(41) 99999-0000', email: 'compras@exemplo-ficticio.com.br',
  });
  assert.deepEqual(q.contato, { nome: 'Pessoa de Contato', cargo: 'Gerente', celular: '(41) 98888-0000', email: 'contato@exemplo-ficticio.com.br' });
  assert.equal(q.consultor, 'Vendedor Fictício', 'o vendedor do Comercial vence o guardado na liberação');
  assert.equal(q.data_entrega, '2026-12-18', 'a data prometida guardada no PCP');
  assert.equal(q.observacoes, 'Portaria fecha às 18h.\nLevar escada grande.', 'as observações do PEDIDO, com as linhas');
  assert.ok(!JSON.stringify(q).includes('nota interna do cadastro'), 'a observação do CADASTRO do cliente não é a do pedido');
  assert.equal(q.empreendimento, null);
});

test('CPF/CNPJ: o rótulo pelo número de dígitos; só dígitos = formatado; sem nada = sem a linha', () => {
  assert.deepEqual(documentoDe({ cpfCnpj: '12345678909', tipoPessoa: 'PF' }), { rotulo: 'CPF', texto: '123.456.789-09' });
  assert.deepEqual(documentoDe({ cpfCnpj: '11222333000181', tipoPessoa: 'PF' }), { rotulo: 'CNPJ', texto: '11.222.333/0001-81' });
  assert.deepEqual(documentoDe({ cpfCnpj: '123.456.789-09' }), { rotulo: 'CPF', texto: '123.456.789-09' });
  assert.deepEqual(documentoDe({ cpfCnpj: 'X-123', tipoPessoa: 'PJ' }), { rotulo: 'CNPJ', texto: 'X-123' });
  assert.deepEqual(documentoDe({ cpfCnpj: 'X-123' }), { rotulo: 'CPF/CNPJ', texto: 'X-123' });
  for (const v of [null, '', '   ', '0', 'null']) assert.equal(documentoDe({ cpfCnpj: v }), null, String(v));
});

test('empreendimento e unidade (o local da entrega): nome, unidade e o endereço dele, pela mesma regra', () => {
  const emp = { id: 'e1', nome: 'Edifício Fictício', tipo: 'Residencial', construtora: 'Construtora Fictícia', cnpj: null,
    endereco: 'Av. do Empreendimento', numero: '500', complemento: null, bairro: 'Batel', cidade: 'Curitiba', estado: 'PR', cep: '80400-000', ativo: true };
  const q = quadroDaInstalacao({ local: LOCAL, detalhe: extrairDoPedido(detalheDe({ empreendimento: emp, unidade: ' Apto 1201 ' })) });
  assert.deepEqual(q.empreendimento, { nome: 'Edifício Fictício', unidade: 'Apto 1201', endereco: 'Av. do Empreendimento, 500 · Batel · Curitiba/PR · 80400-000' });
  assert.equal(q.endereco.origem, 'cadastro', 'o endereço da instalação segue a regra do pedido (o empreendimento vai junto)');
  assert.deepEqual(quadroDaInstalacao({ detalhe: extrairDoPedido(detalheDe({ unidade: 'Casa 3' })) }).empreendimento, { nome: null, unidade: 'Casa 3', endereco: null });
  assert.equal(quadroDaInstalacao({ detalhe: extrairDoPedido(detalheDe({ empreendimento: { nome: '  ' }, unidade: '' })) }).empreendimento, null);
});

test('sem ruído: vazio, ZERO e valor cru não saem; telefone alternativo igual e nome fantasia igual ao nome não repetem', () => {
  for (const v of [null, undefined, '', '   ', '0', '0,00', 'null', 'undefined', 'true', 'false', 'NaN', {}, []]) assert.equal(limpo(v), null, JSON.stringify(v));
  const q = quadroDaInstalacao({
    detalhe: extrairDoPedido(detalheDe({
      observacoes: '  ', consultor: null,
      client: { nome: 'Fulano Fictício', nomeFantasia: 'FULANO FICTÍCIO', telefone: '41 3000-0000', telefoneAlt: '(41) 3000-0000', email: 'null', cpfCnpj: '0',
        contatoNome: '', contatoCargo: null, contatoCelular: '0', contatoEmail: 'true', endereco: 'Rua Fictícia', numero: '0', bairro: '', cidade: 'Curitiba', estado: null, cep: '   ' },
    })),
  });
  assert.deepEqual(q.cliente, { nome: 'Fulano Fictício', nome_fantasia: null, documento: null, telefone: '41 3000-0000', telefone_alt: null, email: null });
  assert.equal(q.contato, null);
  assert.deepEqual(q.endereco, { texto: 'Rua Fictícia · Curitiba', origem: 'cadastro' });
  assert.equal(q.observacoes, null);
  assert.equal(q.consultor, null);
  const textos = [...Object.values(q.cliente), q.endereco.texto].filter((v) => v != null).map(String);
  assert.ok(!textos.some((t) => /\b(null|undefined|true|false|NaN)\b|\[object/.test(t)), JSON.stringify(textos));
});

test('observações longas: cortadas no limite com "(continua no pedido)" — o quadro inteiro cabe na 1ª folha', () => {
  const longa = `${'Linha de observação fictícia. '.repeat(80)}FIM`;
  const q = quadroDaInstalacao({ detalhe: extrairDoPedido(detalheDe({ observacoes: longa })) });
  assert.ok(q.observacoes.length <= OBS_MAX + 30 && q.observacoes.endsWith('… (continua no pedido)'), q.observacoes.slice(-60));
});

test('Comercial indisponível: o quadro sai com o que a Fábrica tem (nome, vendedor, entrega, observações) e diz que falta', () => {
  const q = quadroDaInstalacao({ local: LOCAL, detalhe: null, motivo: 'comercial_indisponivel' }, { cliente: 'Outro nome', data_cliente: '2026-12-20' });
  assert.deepEqual(q, {
    disponivel: false, motivo: 'comercial_indisponivel',
    cliente: { nome: 'EXEMPLO FICTÍCIO (nome da liberação)', nome_fantasia: null, documento: null, telefone: null, telefone_alt: null, email: null },
    contato: null, endereco: null, empreendimento: null, consultor: 'Vendedor Guardado', data_entrega: '2026-12-18', observacoes: 'obs guardada na liberação',
  });
  // pedido manual/legado: nem a linha do pedido no PCP — o nome e a data do lote
  const m = quadroDaInstalacao({ local: null, detalhe: null, motivo: 'sem_comercial_id' }, { cliente: 'Cliente do Lote', data_cliente: '2026-12-20' });
  assert.equal(m.cliente.nome, 'Cliente do Lote');
  assert.equal(m.data_entrega, '2026-12-20');
  assert.equal(m.motivo, 'sem_comercial_id');
  assert.equal(quadroDaInstalacao().disponivel, false, 'sem nada: não lança');
});

test('o cache guarda SÓ o que o quadro usa (o detalhe do pedido traz todos os itens)', () => {
  const x = extrairDoPedido(detalheDe());
  assert.equal(x.itens, undefined);
  assert.equal(x.ambientes, undefined);
  assert.equal(x.client.observacoes, undefined, 'nem a nota interna do cadastro');
  assert.equal(x.client.id, undefined);
  assert.equal(extrairDoPedido(null), null);
  assert.equal(extrairDoPedido([1]), null);
});

// ── a leitura no Comercial ─────────────────────────────────────────────────────────────────────────────────────────
function cenario({ local = LOCAL, resposta = detalheDe(), falha = null, configurado = true } = {}) {
  const chamadas = [];
  let relogio = 1_000_000;
  const deps = {
    exec: async () => ({ rows: local ? [local] : [] }),
    estaConfigurado: () => configurado,
    agora: () => relogio,
    chamarComercial: async (metodo, caminho, body, opts) => {
      chamadas.push({ metodo, caminho, body, opts });
      await new Promise((r) => setTimeout(r, 5));
      if (falha) throw falha;
      return typeof resposta === 'function' ? resposta() : resposta;
    },
  };
  return { deps, chamadas, avancar: (ms) => { relogio += ms; } };
}

test('leitura: GET /pedidos/:id do Comercial com o vínculo do pedido e timeout CURTO; volta só o que o quadro usa', async () => {
  limparCacheDaInstalacao();
  const c = cenario();
  const r = await lerClienteDaInstalacao('PED-1', c.deps);
  assert.equal(c.chamadas.length, 1);
  assert.deepEqual({ metodo: c.chamadas[0].metodo, caminho: c.chamadas[0].caminho }, { metodo: 'GET', caminho: `/pedidos/${LOCAL.comercial_id}` });
  assert.ok(c.chamadas[0].opts.timeoutMs === TIMEOUT_MS && TIMEOUT_MS <= 5000, `timeout ${c.chamadas[0].opts.timeoutMs} ms`);
  assert.equal(r.motivo, null);
  assert.deepEqual(r.detalhe, extrairDoPedido(detalheDe()));
  assert.deepEqual(r.local, LOCAL);
  assert.equal(quadroDaInstalacao(r).cliente.nome, 'Exemplo Fictício Comércio Ltda');
});

test('leitura: cache curto — 60 s por pedido; chamadas juntas fazem UMA consulta', async () => {
  limparCacheDaInstalacao();
  const c = cenario();
  const [a, b] = await Promise.all([lerClienteDaInstalacao('PED-1', c.deps), lerClienteDaInstalacao('PED-1', c.deps)]);
  assert.equal(c.chamadas.length, 1, 'as duas chamadas juntas viram uma');
  assert.deepEqual(a, b);
  c.avancar(CACHE_OK_MS - 1000);
  await lerClienteDaInstalacao('PED-1', c.deps);
  assert.equal(c.chamadas.length, 1, 'dentro dos 60 s: do cache');
  c.avancar(2000);
  await lerClienteDaInstalacao('PED-1', c.deps);
  assert.equal(c.chamadas.length, 2, 'depois dos 60 s: lê de novo');
});

test('leitura: Comercial fora do ar = o quadro sem os dados, sem erro; a falha vale só 15 s', async () => {
  limparCacheDaInstalacao();
  const c = cenario({ falha: Object.assign(new Error('Comercial inacessível: connect ECONNREFUSED'), { status: 502 }) });
  const r = await lerClienteDaInstalacao('PED-1', c.deps);
  assert.deepEqual({ detalhe: r.detalhe, motivo: r.motivo }, { detalhe: null, motivo: 'comercial_indisponivel' });
  assert.equal(quadroDaInstalacao(r).cliente.nome, LOCAL.cliente);
  c.avancar(CACHE_FALHA_MS - 2000);
  await lerClienteDaInstalacao('PED-1', c.deps);
  assert.equal(c.chamadas.length, 1, 'dentro dos 15 s: não insiste');
  c.avancar(3000);
  await lerClienteDaInstalacao('PED-1', c.deps);
  assert.equal(c.chamadas.length, 2, 'depois dos 15 s: tenta de novo');
});

test('leitura: sem o vínculo com o Comercial, ou sem a chave, nem tenta; banco fora não lança', async () => {
  limparCacheDaInstalacao();
  const semId = cenario({ local: { ...LOCAL, comercial_id: null } });
  assert.equal((await lerClienteDaInstalacao('PED-1', semId.deps)).motivo, 'sem_comercial_id');
  const manual = cenario({ local: null });
  assert.equal((await lerClienteDaInstalacao('LOTE-77', manual.deps)).motivo, 'sem_comercial_id');
  const semChave = cenario({ configurado: false });
  assert.equal((await lerClienteDaInstalacao('PED-1', semChave.deps)).motivo, 'nao_configurado');
  assert.equal(semId.chamadas.length + manual.chamadas.length + semChave.chamadas.length, 0);
  const banco = await lerClienteDaInstalacao('PED-1', { ...cenario().deps, exec: async () => { throw new Error('conexão recusada'); } });
  assert.deepEqual(banco, { local: null, detalhe: null, motivo: 'banco' });
});

test('leitura: o Comercial devolveu OUTRO pedido, ou resposta sem o pedido — o quadro não mostra cliente de ninguém', async () => {
  limparCacheDaInstalacao();
  const outro = cenario({ resposta: detalheDe({ pedidoCodigo: 'PED-9' }) });
  const r = await lerClienteDaInstalacao('PED-1', outro.deps);
  assert.deepEqual({ detalhe: r.detalhe, motivo: r.motivo }, { detalhe: null, motivo: 'pedido_diferente' });
  limparCacheDaInstalacao();
  const vazio = cenario({ resposta: () => [] });
  assert.equal((await lerClienteDaInstalacao('PED-1', vazio.deps)).motivo, 'resposta_invalida');
  limparCacheDaInstalacao();
  const lanca = { ...cenario().deps, chamarComercial: () => { throw new Error('falhou antes da promessa'); } };
  assert.equal((await lerClienteDaInstalacao('PED-1', lanca)).motivo, 'comercial_indisponivel', 'nunca rejeita');
});

// ── fora do retrato do plano ───────────────────────────────────────────────────────────────────────────────────────
const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const VARIANTE = new Map(DE_PARA_VARIANTE);
const ESTRUTURAS = SEED.map((p, i) => ({ id: i + 1, ...p, ativo: true, variantes_nucleo: VARIANTE.has(p.chave) ? [VARIANTE.get(p.chave)] : [] }));
function lote() {
  const itens = [{ id: 10, produto: 'Cortina Rolô', produto_sku: 'soft_sheer', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: 'Sala', grupo_pedido: 'PARTE 1', cliente: 'Cliente do Lote', data_cliente: '2026-12-18', atributos: {} }];
  const pecas = [1, 2].map((id) => ({ id, item_id: 10, numero: id, cod_barras: `PP10-${id}`, largura: 120, altura: 160, medidas: null, conclusao: null, gaveta_id: null, etapas: [] }));
  const linhas = [['Tubo 32mm', 117.2], ['Tecido largura', 117], ['Tecido altura', 335]].map(([comp, medida]) => ({ comp, medida }));
  const plano = { ambientes: [{ ambiente: 'x', pecas: pecas.map((p) => ({ peca_id: p.id, produto_nome: 'Rolô Soft Sheer', variante: 'soft_sheer_bando', tubo_efetivo: 32, modo: 'manual', plano: { nome: 'Soft Sheer', linhas }, aviso: null })) }] };
  const lista = { data: { pecas: pecas.map((p) => ({ ref: `10:${p.id}`, ok: true, variante: 'soft_sheer_bando', produto_sku: 'soft_sheer', modo: 'manual', so_tecido: false, materiais: [] })), perfis: [], plano_tecido: [] }, avisos: [] };
  return montarProducao({ pedido: 'PED-1', itens, pecas, plano, lista, setores: [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }], estruturas: ESTRUTURAS });
}

test('fora do retrato do plano: o lote não é tocado e "conferir com o plano de agora" não acusa nada', () => {
  const d = lote();
  const antes = JSON.stringify(d);
  const retrato = retratoDoPlano(d);
  const q = quadroDaInstalacao({ local: LOCAL, detalhe: extrairDoPedido(detalheDe()) }, d);
  assert.equal(JSON.stringify(d), antes, 'o lote recebido não muda');
  assert.equal(JSON.stringify(retratoDoPlano(d)), JSON.stringify(retrato));
  const dif = diferencasDoPlano(retrato, { ...d, cliente_instalacao: q });
  assert.equal(dif.iguais, true, JSON.stringify(dif).slice(0, 300));
});
