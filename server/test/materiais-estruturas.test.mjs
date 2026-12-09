/**
 * MATERIAIS DAS ESTRUTURAS (08/12/2026) — sem banco, sem rede.
 * Pedido do cliente: no Corte dos perfis do PED-2026/0025 (todo sheer) apareceu "Base Quadrada Baixa", e a mesma peça
 * escrita de jeitos diferentes ("Base Duo" × "Base Sheer (Duo)", "Rolete da Base Duo" × "Tubo Rolete Duo") saía
 * separada na Separação. Aqui: as SUGESTÕES de nomes parecidos (nomes do cadastro de produção de 04/12), o RENOMEAR em
 * massa (a fórmula que cita o corte segue valendo), a PRÉVIA com o aviso do material de outro corte, o DESFAZER, o
 * de-para do custo real que acompanha e, no lote, o "sai de" de cada barra com o aviso.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calcularCortes } from '../src/corte.js';
import {
  nomesParecidos, gruposDeNomesParecidos, chaveDoParDistinto, validarMudancaEmMassa, aplicarMudancaEmMassa,
  previaDaMudancaEmMassa, planoDoDesfazer, mesmoJson, textoDaMudanca, materiaisDasEstruturas,
  validarMudancasEmMassa, previaDoConjunto, mudancasPosteriores, deParaDosRenomes, deParaDoDesfazer, marcadosParaJuntar,
  chaveDaConfirmacao, MUDANCAS_MAX,
} from '../src/estrutura-peca.js';
import { chaveDoMapa } from '../src/custo-real.js';
import { montarProducao } from '../src/producao.js';
import { chaveRenomeada, diferencasDoPlano } from '../src/plano-emitido.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const estruturasDoSeed = () => SEED.map((p, i) => ({ id: i + 1, ...JSON.parse(JSON.stringify(p)), ativo: true }));

// os cortes de barra e os componentes do cadastro de PRODUÇÃO (retrato de 04/12/2026), com o nº de Estruturas
const PERFIS_PRODUCAO = [
  ['Base Duo', 7], ['Base Sheer (Duo)', 1], ['Base Quadrada Baixa', 20], ['Rolete Base Duo', 2], ['Rolete da Base Duo', 2],
  ['Rolete Duo', 2], ['Tubo Rolete Duo', 2], ['Tubo 32mm Natural', 12], ['Tubo 40mm Natural', 8], ['Tubo 47mm Natural', 6],
  ['Bandô Vision', 14], ['Trilho Plus', 16], ['Base Shangrilá', 3], ['Eixo', 2], ['Trilho Romana', 2],
].map(([nome, estruturas]) => ({ nome, estruturas }));
const COMPONENTES_PRODUCAO = [
  ['Comando Oposto Uniline s/ Acionador Tubo 47mm', 5], ['Comando Oposto Uniline s/ Acionador', 2], ['Tampa Base Duo', 6],
  ['Tampa do Rolete Duo', 6], ['Tampa Duo', 2], ['Tampa Rolete Duo', 2], ['Tampa Vision Rolo 1720 Lisa', 6],
  ['Tampa do Bandô Vision', 2], ['Tampa Vision Rolo 1720 Lisa (Tampa do Bandô Vision)', 2], ['Garra', 20], ['Parafuso', 20],
].map(([nome, estruturas]) => ({ nome, estruturas }));

test('nomes parecidos: a mesma peça escrita de jeitos diferentes — e o que NÃO é a mesma peça', () => {
  assert.equal(nomesParecidos('Base Duo', 'Base Sheer (Duo)'), true);
  assert.equal(nomesParecidos('Rolete da Base Duo', 'Tubo Rolete Duo'), true, '"Tubo Rolete Duo" é um rolete');
  assert.equal(nomesParecidos('Rolete Base Duo', 'Rolete Duo'), true);
  assert.equal(nomesParecidos('Bandô Vision', 'Bando Vision'), true, 'acento não conta');
  // o caso do cliente: a base do sheer NÃO é a base quadrada baixa
  assert.equal(nomesParecidos('Base Duo', 'Base Quadrada Baixa'), false);
  assert.equal(nomesParecidos('Base Sheer (Duo)', 'Base Quadrada Baixa'), false);
  assert.equal(nomesParecidos('Tubo 32mm Natural', 'Tubo 40mm Natural'), false, 'medida diferente');
  assert.equal(nomesParecidos('Tampa da base', 'Tampa Base Duo'), false, 'só um diz o tipo da base');
  assert.equal(nomesParecidos('Tubo 32mm Natural', 'Tubo 32mm Branco'), false, 'cor diferente');
});

test('sugestões no cadastro de produção: os dois grupos dos perfis do sheer — e "Base Quadrada Baixa" fora deles', () => {
  const grupos = gruposDeNomesParecidos(PERFIS_PRODUCAO, 'perfil');
  const nomes = grupos.map((g) => g.nomes.map((x) => x.nome));
  assert.deepEqual(nomes, [
    ['Base Duo', 'Base Sheer (Duo)'],
    ['Rolete Base Duo', 'Rolete da Base Duo', 'Rolete Duo', 'Tubo Rolete Duo'],
  ]);
  assert.ok(!nomes.flat().includes('Base Quadrada Baixa'));
  assert.equal(grupos[0].nomes[0].estruturas, 7, 'o nome mais usado vem primeiro (o sugerido para ficar)');
  // "Não são a mesma peça": o par some das sugestões
  const distintos = new Set([chaveDoParDistinto('perfil', 'Base Sheer (Duo)', 'Base Duo')]);
  assert.deepEqual(gruposDeNomesParecidos(PERFIS_PRODUCAO, 'perfil', distintos).map((g) => g.nomes[0].nome), ['Rolete Base Duo']);
  // componentes (09/12/2026): "Tampa Duo" e "Tampa Rolete Duo" estão JUNTAS nas duas Motorizadas Sheer (a tampa da base e a
  // do rolete) — nunca no mesmo grupo, nem pelo nome do meio: dois grupos, cada um com a peça certa
  const MOT = ['Motorizada Sheer — Trilho Plus 47', 'Motorizada Sheer — Bandô Vision 47'];
  const OUTRAS = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6'];
  const comOnde = COMPONENTES_PRODUCAO.map((x) => ({ ...x,
    onde: ['Tampa Duo', 'Tampa Rolete Duo'].includes(x.nome) ? MOT : (['Tampa Base Duo', 'Tampa do Rolete Duo'].includes(x.nome) ? OUTRAS : [] ) }));
  const comp = gruposDeNomesParecidos(comOnde, 'componente');
  const nomesDe = (g) => g.nomes.map((x) => x.nome).sort();
  assert.deepEqual(comp.filter((g) => g.nomes.some((x) => /^Tampa (Base Duo|Duo|do Rolete Duo|Rolete Duo)$/.test(x.nome))).map(nomesDe),
    [['Tampa Base Duo', 'Tampa Duo'], ['Tampa Rolete Duo', 'Tampa do Rolete Duo']]);
  assert.ok(!comp.some((g) => g.nomes.some((x) => x.nome === 'Garra')));
  // sem saber onde cada nome está, o grupo das quatro tampas se forma — e "Juntar" marca só os parecidos com o final E entre si
  const semOnde = gruposDeNomesParecidos(COMPONENTES_PRODUCAO, 'componente').find((g) => g.nomes.some((x) => x.nome === 'Tampa Duo'));
  const f = semOnde.nomes.findIndex((x) => x.nome === 'Tampa Duo');
  const marc = [...marcadosParaJuntar(semOnde, f)].map((i) => semOnde.nomes[i].nome);
  assert.ok(!(marc.includes('Tampa Base Duo') && marc.includes('Tampa do Rolete Duo')), `não marca a tampa da base e a do rolete juntas: ${marc}`);
  for (const a of marc) for (const b of marc) if (a !== b) assert.equal(nomesParecidos(a, b), true, `${a} × ${b}`);
});

test('nomes parecidos (09/12/2026): opostos não são a mesma peça; feminino = masculino; abreviação do lado', () => {
  for (const [a, b] of [
    ['Comando Médio s/ Redução', 'Comando Médio c/ Redução'], ['Ponta Oposta 32mm s/ Acionamento', 'Ponta Oposta 32mm c/ Acionamento'],
    ['Garra c/ Trava', 'Garra s/ Trava'], ['Suporte Lateral Esquerdo', 'Suporte Lateral Direito'], ['Guia Lateral (esq + dir)', 'Guia Lateral Dir'],
    ['Perfil Alumínio Inferior', 'Perfil Alumínio Superior'], ['Lâmina Madeira Natural', 'Lâmina Madeira Sintética'], ['Base PH50 Alumínio', 'Base PH50 PVC'],
    ['Emissor 1 Canal Ayshu', 'Emissor 1 Canal Somfy'], ['Curva Trilho Suíço Caixa Alta', 'Trilho Suíço Caixa Alta'], ['Perfil Alum Tubo 40mm', 'Perfil Alum Superior'],
  ]) assert.equal(nomesParecidos(a, b), false, `${a} × ${b}`);
  for (const [a, b] of [['Garra 40mm Branca', 'Garra 40mm Branco'], ['Base Quadrada Média', 'Base Quadrada Medio'], ['Tampa Branca Base Duo', 'Tampa Branco Base Duo'],
    ['Comando Oposto Uniline s/ Acionador Tubo 47mm', 'Comando Oposto Uniline s/ Acionador'], ['Guia Lateral Esq', 'Guia Lateral Esquerda']]) {
    assert.equal(nomesParecidos(a, b), true, `${a} × ${b}`);
  }
});

test('validar: o corpo antigo da tela segue valendo; nome novo de 1 a 120 caracteres; componente sem mudança é recusado', () => {
  assert.deepEqual(validarMudancaEmMassa({ tipo: 'perfil', nome: ' Base Duo ', perfil: 'Base X' }), { tipo: 'perfil', nome: 'Base Duo', perfil: 'Base X' });
  assert.deepEqual(validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Duo' }), { tipo: 'perfil', nome: 'Base Duo', perfil: '' });
  assert.deepEqual(validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' }), { tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' });
  assert.throws(() => validarMudancaEmMassa({ tipo: 'perfil', nome: 'X', novo_nome: '  ' }), /Nome novo inválido/);
  assert.throws(() => validarMudancaEmMassa({ tipo: 'perfil', nome: 'X', novo_nome: 'a'.repeat(121) }), /Nome novo inválido/);
  assert.throws(() => validarMudancaEmMassa({ tipo: 'componente', nome: 'X' }), /Nada para mudar/);
  assert.deepEqual(validarMudancaEmMassa({ tipo: 'componente', nome: 'Tampa Duo', novo_nome: 'Tampa Base Duo' }), { tipo: 'componente', nome: 'Tampa Duo', novo_nome: 'Tampa Base Duo' });
  assert.throws(() => validarMudancaEmMassa({ tipo: 'outro', nome: 'X' }), /Tipo inválido/);
  // o nome novo de um corte de barra não pode ter "tecido" (o corte viraria a medida do tecido e sairia do corte dos perfis)
  assert.throws(() => validarMudancaEmMassa({ tipo: 'perfil', nome: 'Tubo 32mm Natural', novo_nome: 'Tubo 32mm (enrola o tecido)' }), /palavra «tecido»/);
  // o CONJUNTO: a lista ou uma mudança só (o corpo de antes); no máximo MUDANCAS_MAX
  assert.equal(validarMudancasEmMassa({ tipo: 'perfil', nome: 'A', novo_nome: 'B' }).length, 1);
  assert.equal(validarMudancasEmMassa({ mudancas: [{ tipo: 'perfil', nome: 'A', novo_nome: 'C' }, { tipo: 'perfil', nome: 'B', novo_nome: 'C' }] }).length, 2);
  assert.throws(() => validarMudancasEmMassa({ mudancas: [] }), /Nenhuma/);
  assert.throws(() => validarMudancasEmMassa({ mudancas: Array.from({ length: MUDANCAS_MAX + 1 }, (_, i) => ({ tipo: 'perfil', nome: `A${i}`, novo_nome: 'B' })) }), /No máximo/);
});

test('RENOMEAR um corte: a key antiga fica gravada — a fórmula que cita o corte segue dando a mesma medida', () => {
  const e = {
    id: 1, nome: 'E', ativo: true, unidade: 'cm', cortes: [
      { nome: 'Base Sheer (Duo)', dim: 'L', formula: 'L - 2.8', barra: 6 },
      { nome: 'Rolete', dim: 'L', formula: 'base_sheer_duo - 0.4', barra: 6 },
      { nome: 'Tecido (Largura)', dim: 'L', formula: 'L - 3' },
    ],
  };
  const antes = calcularCortes(e.cortes, { L: 120, A: 160 });
  const m = validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' });
  const r = aplicarMudancaEmMassa(e, m);
  assert.ok(r && r.cortes);
  assert.equal(r.cortes[0].nome, 'Base Duo');
  assert.equal(r.cortes[0].key, 'base_sheer_duo');
  assert.deepEqual(r.cortes[2], e.cortes[2], 'o corte que não é o renomeado fica como estava');
  const depois = calcularCortes(r.cortes, { L: 120, A: 160 });
  assert.deepEqual(depois.map((c) => c.valor), antes.map((c) => c.valor));
  assert.deepEqual(antes.map((c) => c.valor), [117.2, 116.8, 117]);
  // corte com key gravada: a key não muda
  const e2 = { ...e, cortes: [{ ...e.cortes[0], key: 'bsd' }] };
  assert.equal(aplicarMudancaEmMassa(e2, m).cortes[0].key, 'bsd');
  // o nome novo já é de outro corte desta Estrutura: não muda (junta-se à mão)
  const e3 = { ...e, cortes: [...e.cortes, { nome: 'Base Duo', dim: 'L', formula: 'L - 2', barra: 6 }] };
  assert.match(aplicarMudancaEmMassa(e3, m).conflito, /já tem um corte «Base Duo»/);
  // o material da barra igual ao nome novo some (a barra é a dele mesmo); material diferente fica
  const e4 = { ...e, cortes: [{ ...e.cortes[0], perfil: 'Base Duo' }] };
  assert.equal(aplicarMudancaEmMassa(e4, m).cortes[0].perfil, undefined);
  const e5 = { ...e, cortes: [{ ...e.cortes[0], perfil: 'Perfil Base Liga 6063' }] };
  assert.equal(aplicarMudancaEmMassa(e5, m).cortes[0].perfil, 'Perfil Base Liga 6063');
  // nada a fazer: null
  assert.equal(aplicarMudancaEmMassa(e, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Inexistente', novo_nome: 'X' })), null);
});

test('RENOMEAR um componente: em todas as Estruturas; conflito quando a Estrutura já tem o nome novo', () => {
  const e = { id: 1, nome: 'E', componentes: [{ nome: 'Tampa Duo', qtd: '2', destino: 'producao' }, { nome: 'Garra', qtd: '3' }] };
  const m = validarMudancaEmMassa({ tipo: 'componente', nome: 'Tampa Duo', novo_nome: 'Tampa Base Duo' });
  assert.deepEqual(aplicarMudancaEmMassa(e, m).componentes[0], { nome: 'Tampa Base Duo', qtd: '2', destino: 'producao' });
  const e2 = { ...e, componentes: [...e.componentes, { nome: 'Tampa Base Duo', qtd: '2' }] };
  assert.match(aplicarMudancaEmMassa(e2, m).conflito, /já tem um componente «Tampa Base Duo»/);
  // 09/12/2026 — o destino "Automático" vem das palavras do NOME: renomear "Garra" não pode levá-la da instalação para a
  // produção calada — o destino que valia fica GRAVADO
  const g = aplicarMudancaEmMassa(e, validarMudancaEmMassa({ tipo: 'componente', nome: 'Garra', novo_nome: 'Suporte de fixação L' }));
  assert.deepEqual(g.componentes[1], { nome: 'Suporte de fixação L', qtd: '3', destino: 'instalacao' });
  // o destino gravado fica como está; e o nome novo que dá o MESMO automático não grava nada
  assert.equal(aplicarMudancaEmMassa(e, validarMudancaEmMassa({ tipo: 'componente', nome: 'Garra', novo_nome: 'Garra 40mm' })).componentes[1].destino, undefined);
});

test('RENOMEAR leva junto o MATERIAL DA BARRA de quem saía das barras do nome antigo (a barra dividida não se separa)', () => {
  const est = [
    { id: 1, nome: 'E1', ativo: true, cortes: [{ nome: 'Tubo Rolete Duo', dim: 'L', formula: 'L - 3.2', barra: 6 }] },
    { id: 2, nome: 'E2', ativo: true, cortes: [{ nome: 'Rolete da Base Duo', dim: 'L', formula: 'L - 3.2', barra: 6, perfil: 'Tubo Rolete Duo' }] },
  ];
  const m = validarMudancaEmMassa({ tipo: 'perfil', nome: 'Tubo Rolete Duo', novo_nome: 'Rolete Base Duo' });
  const p = previaDoConjunto(est, [m]);
  assert.equal(p.mudancas.length, 2, 'a Estrutura que só tinha o dependente também muda');
  const depois = est.map((e) => { const x = p.mudancas.find((y) => y.id === e.id); return x ? { ...e, cortes: x.depois } : e; });
  assert.deepEqual(depois.map((e) => [e.cortes[0].nome, e.cortes[0].perfil || e.cortes[0].nome]), [['Rolete Base Duo', 'Rolete Base Duo'], ['Rolete da Base Duo', 'Rolete Base Duo']]);
  assert.deepEqual(p.avisos, []);
  // juntar num nome que sai de OUTRA barra (material próprio): o renomeado e quem dependia dele vão para essa barra
  const est3 = [
    { id: 1, nome: 'E1', ativo: true, cortes: [{ nome: 'Rolete Base Duo', dim: 'L', formula: 'L', barra: 6 }, { nome: 'Tampa X', dim: 'L', formula: 'L', barra: 6, perfil: 'Rolete Base Duo' }] },
    { id: 2, nome: 'E2', ativo: true, cortes: [{ nome: 'Rolete da Base Duo', dim: 'L', formula: 'L', barra: 6, perfil: 'Tubo Rolete Duo' }] },
  ];
  const p3 = previaDoConjunto(est3, [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Rolete Base Duo', novo_nome: 'Rolete da Base Duo', perfil: 'Tubo Rolete Duo' })]);
  assert.deepEqual(p3.mudancas[0].depois.map((c) => [c.nome, c.perfil]), [['Rolete da Base Duo', 'Tubo Rolete Duo'], ['Tampa X', 'Tubo Rolete Duo']]);
  // o corte com material PRÓPRIO renomeado continua no material dele — a prévia diz isso (e nada de ATENÇÃO falsa)
  const est2 = [{ id: 1, nome: 'E1', ativo: true, cortes: [{ nome: 'Rolete da Base Duo', dim: 'L', formula: 'L', barra: 6, perfil: 'Tubo Rolete Duo' }] },
    { id: 2, nome: 'E2', ativo: true, cortes: [{ nome: 'Base Quadrada Baixa', dim: 'L', formula: 'L', barra: 6 }] }];
  const p2 = previaDoConjunto(est2, [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Rolete da Base Duo', novo_nome: 'Base Quadrada Baixa' })]);
  assert.deepEqual(p2.avisos, [], 'a barra do corte não muda: não junta com a base quadrada baixa');
  assert.match(p2.info.join(' '), /continua saindo das barras de «Tubo Rolete Duo»/);
});

test('PRÉVIA: o material de outro corte de nome NÃO parecido é ATENÇÃO; juntar nomes parecidos é só informação', () => {
  const est = estruturasDoSeed();
  // o que aconteceu no PED-2026/0025: a barra da base do sheer escolhida como a da base quadrada baixa
  const p1 = previaDaMudancaEmMassa(est, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Duo', perfil: 'Base Quadrada Baixa' }));
  assert.equal(p1.avisos.length, 1);
  assert.match(p1.avisos[0], /^ATENÇÃO: «Base Duo» passa a sair das MESMAS barras de «Base Quadrada Baixa»/);
  assert.match(p1.avisos[0], /NÃO são parecidos/);
  assert.deepEqual(p1.confirmacoes, [{ corte: 'Base Duo', material: 'Base Quadrada Baixa' }]);
  // já CONFIRMADO ("Conferi — é o mesmo perfil"): não avisa de novo
  const pConf = previaDaMudancaEmMassa(est, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Duo', perfil: 'Base Quadrada Baixa' }), { confirmados: new Set([chaveDaConfirmacao('Base Duo', 'Base Quadrada Baixa')]) });
  assert.deepEqual(pConf.avisos, []);
  assert.ok(p1.mudancas.length >= 5, 'as Estruturas sheer com "Base Duo"');
  for (const x of p1.mudancas) assert.equal(x.campo, 'cortes');
  // juntar "Base Sheer (Duo)" em "Base Duo": parecidos — sem ATENÇÃO
  const p2 = previaDaMudancaEmMassa(est, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' }));
  assert.deepEqual(p2.avisos, []);
  assert.equal(p2.mudancas.length, 1);
  assert.equal(p2.mudancas[0].nome, 'Soft Sheer Arco-Íris — Bandô Vision');
  assert.match(p2.info.join(' '), /passa a sair das MESMAS barras de «Base Duo»/);
  // a Estrutura inativa não muda
  const inativa = est.map((e) => (e.nome === 'Soft Sheer Arco-Íris — Bandô Vision' ? { ...e, ativo: false } : e));
  const p3 = previaDaMudancaEmMassa(inativa, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' }));
  assert.equal(p3.mudancas.length, 0);
  assert.match(p3.info.join(' '), /Nada muda/);
  // material novo (nenhum outro corte sai dessa barra)
  const p4 = previaDaMudancaEmMassa(est, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Duo', perfil: 'Perfil Base Duo 2026' }));
  assert.match(p4.info.join(' '), /material novo/);
  assert.equal(textoDaMudanca(validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' })), 'Corte: renomear «Base Sheer (Duo)» para «Base Duo»');
  // a palavra "sem cor" (natural): sair dela (ou entrar nela) muda as filas de barras por cor — ATENÇÃO
  const est5 = [{ id: 1, nome: 'E', ativo: true, cortes: [{ nome: 'Tubo 32mm Natural', dim: 'L', formula: 'L', barra: 6 }] }, { id: 2, nome: 'E2', ativo: true, cortes: [{ nome: 'Tubo 32mm', dim: 'L', formula: 'L', barra: 6 }] }];
  const p5 = previaDoConjunto(est5, [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Tubo 32mm Natural', novo_nome: 'Tubo 32mm' })], { semCor: ['natural'] });
  assert.ok(p5.avisos.some((a) => /POR COR/.test(a)), p5.avisos.join(' | '));
});

test('PRÉVIA do CONJUNTO: a 2ª mudança vê a 1ª (o conflito aparece na prévia); nomes juntados que não são parecidos entre si = ATENÇÃO', () => {
  // uma Estrutura com as DUAS tampas: juntar as duas em "Tampa Duo" — o 2º passo conflita (antes só aparecia no meio da gravação)
  const est = [
    { id: 1, nome: 'Com as duas', ativo: true, componentes: [{ nome: 'Tampa Base Duo', qtd: '2' }, { nome: 'Tampa do Rolete Duo', qtd: '2' }] },
    { id: 2, nome: 'Outra', ativo: true, componentes: [{ nome: 'Tampa Duo', qtd: '2' }] },
  ];
  const ms = validarMudancasEmMassa({ mudancas: [{ tipo: 'componente', nome: 'Tampa Base Duo', novo_nome: 'Tampa Duo' }, { tipo: 'componente', nome: 'Tampa do Rolete Duo', novo_nome: 'Tampa Duo' }] });
  const p = previaDoConjunto(est, ms);
  assert.equal(p.conflitos.length, 1);
  assert.equal(p.conflitos[0].passo, 2);
  assert.match(p.conflitos[0].motivo, /já tem um componente «Tampa Duo»/);
  // em Estruturas separadas: sem conflito — mas a base e o rolete NÃO são parecidos entre si: ATENÇÃO
  const sep = [
    { id: 1, nome: 'A', ativo: true, componentes: [{ nome: 'Tampa Base Duo', qtd: '2' }] },
    { id: 2, nome: 'B', ativo: true, componentes: [{ nome: 'Tampa do Rolete Duo', qtd: '2' }] },
    { id: 3, nome: 'C', ativo: true, componentes: [{ nome: 'Tampa Duo', qtd: '2' }] },
  ];
  const p2 = previaDoConjunto(sep, ms);
  assert.equal(p2.conflitos.length, 0);
  assert.ok(p2.avisos.some((a) => /«Tampa Base Duo».*«Tampa do Rolete Duo»|«Tampa do Rolete Duo».*«Tampa Base Duo»/.test(a) && /NÃO são parecidos/.test(a)), p2.avisos.join(' | '));
  // unidades diferentes: continuam duas linhas na Separação — ATENÇÃO (e nada de "uma linha só")
  const un = [{ id: 1, nome: 'A', ativo: true, componentes: [{ nome: 'Fita Dupla Face 19mm', qtd: '1', un: 'rolo' }] }, { id: 2, nome: 'B', ativo: true, componentes: [{ nome: 'Fita Dupla Face', qtd: '1', un: 'm' }] }];
  const p3 = previaDoConjunto(un, [validarMudancaEmMassa({ tipo: 'componente', nome: 'Fita Dupla Face 19mm', novo_nome: 'Fita Dupla Face' })]);
  assert.ok(p3.avisos.some((a) => /UNIDADES diferentes/.test(a)));
  assert.ok(!p3.info.join(' ').includes('uma linha só'));
});

test('DESFAZER: volta o "antes" só onde a Estrutura ainda está como a mudança deixou; editada depois = conflito (forçar)', () => {
  const antes = [{ nome: 'Base Sheer (Duo)', dim: 'L', formula: 'L - 2.8', barra: 6 }];
  const depois = [{ nome: 'Base Duo', dim: 'L', formula: 'L - 2.8', barra: 6, key: 'base_sheer_duo' }];
  const registro = { estruturas: [{ id: 3, nome: 'E3', campo: 'cortes', antes, depois }] };
  // o jsonb devolve as chaves em outra ordem: continua sendo "como a mudança deixou"
  const reordenado = [{ key: 'base_sheer_duo', barra: 6, formula: 'L - 2.8', dim: 'L', nome: 'Base Duo' }];
  assert.equal(mesmoJson(reordenado, depois), true);
  let p = planoDoDesfazer(registro, new Map([[3, { cortes: reordenado }]]));
  assert.deepEqual(p.conflitos, []);
  assert.deepEqual(p.restaurar, [{ id: 3, nome: 'E3', campo: 'cortes', valor: antes }]);
  const editada = [{ ...depois[0], formula: 'L - 3' }];
  p = planoDoDesfazer(registro, new Map([[3, { cortes: editada }]]));
  assert.equal(p.restaurar.length, 0);
  assert.match(p.conflitos[0].motivo, /editada depois/);
  p = planoDoDesfazer(registro, new Map([[3, { cortes: editada }]]), { forcar: true });
  assert.equal(p.restaurar.length, 1);
  assert.equal(p.conflitos.length, 1);
  p = planoDoDesfazer(registro, new Map());
  assert.equal(p.restaurar.length, 0);
  assert.match(p.sumiram[0].motivo, /não existe mais/);
  // a mudança MAIS NOVA do histórico sobre as mesmas Estruturas: desfaz-se ela primeiro (não se força)
  const reg = { id: 5, estruturas: [{ id: 3, nome: 'E3', campo: 'cortes' }] };
  assert.deepEqual(mudancasPosteriores(reg, [
    { id: 7, resumo: 'Corte: renomear «X» para «Y»', estruturas: [{ id: 3, nome: 'E3', campo: 'cortes' }] },
    { id: 8, resumo: 'outra', estruturas: [{ id: 4, nome: 'E4', campo: 'cortes' }] },
    { id: 9, resumo: 'componentes', estruturas: [{ id: 3, nome: 'E3', campo: 'componentes' }] },
  ]), [{ id: 7, resumo: 'Corte: renomear «X» para «Y»', estruturas: ['E3'] }]);
});

test('DE-PARA do custo real acompanha o RENOMEAR (também nas linhas por cor); trocar só o material não copia; o desfazer tira', () => {
  const ren = [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' })];
  const mapa = { [chaveDoMapa('perfil', 'Base Sheer (Duo)')]: 'perfil_base_duo', [`${chaveDoMapa('perfil', 'Base Sheer (Duo)')} — branco`]: 'perfil_bd_branco' };
  const r = deParaDosRenomes(mapa, ren, chaveDoMapa);
  assert.deepEqual(r.novas.map((x) => x.chave).sort(), [chaveDoMapa('perfil', 'Base Duo'), `${chaveDoMapa('perfil', 'Base Duo')} — branco`].sort());
  assert.equal(r.mapa[chaveDoMapa('perfil', 'Base Duo')], 'perfil_base_duo');
  assert.equal(r.mapa[chaveDoMapa('perfil', 'Base Sheer (Duo)')], 'perfil_base_duo', 'o antigo fica');
  // o nome novo já tinha código: não é trocado
  assert.deepEqual(deParaDosRenomes({ ...mapa, [chaveDoMapa('perfil', 'Base Duo')]: 'outro' }, ren, chaveDoMapa).novas.map((x) => x.chave), [`${chaveDoMapa('perfil', 'Base Duo')} — branco`]);
  // trocar só o MATERIAL da barra não copia (o material pode ser outra peça — o engano de 08/12)
  assert.deepEqual(deParaDosRenomes(mapa, [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', perfil: 'Base Quadrada Baixa' })], chaveDoMapa).novas, []);
  // o desfazer tira o que copiou — menos o que foi escolhido de novo depois
  const depois = { ...r.mapa, [`${chaveDoMapa('perfil', 'Base Duo')} — branco`]: 'escolhido_depois' };
  const d = deParaDoDesfazer(depois, r.novas);
  assert.deepEqual(d.tiradas, [chaveDoMapa('perfil', 'Base Duo')]);
  assert.equal(d.mapa[`${chaveDoMapa('perfil', 'Base Duo')} — branco`], 'escolhido_depois');
});

test('CONSUMO apontado acompanha o RENOMEAR na reemissão (perfil, por cor, componente); trocar material não', () => {
  const ren = [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' }), validarMudancaEmMassa({ tipo: 'componente', nome: 'Tampa Duo', novo_nome: 'Tampa Base Duo' })];
  assert.equal(chaveRenomeada('perfis', 'perfil|base sheer (duo)', ren), 'perfil|base duo');
  assert.equal(chaveRenomeada('perfis', 'perfil|base sheer (duo) — branco', ren), 'perfil|base duo — branco');
  assert.equal(chaveRenomeada('producao', 'producao|pedido|tampa duo|un', ren), 'producao|pedido|tampa base duo|un');
  assert.equal(chaveRenomeada('instalacao', 'instalacao|PARTE 1|tampa duo|un', ren), 'instalacao|PARTE 1|tampa base duo|un');
  assert.equal(chaveRenomeada('perfis', 'perfil|trilho plus', ren), 'perfil|trilho plus');
  assert.equal(chaveRenomeada('tecido', 'tecido|x|y|2.2|pedido', ren), 'tecido|x|y|2.2|pedido');
  assert.equal(chaveRenomeada('perfis', 'perfil|base sheer (duo)', [validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', perfil: 'Base Duo' })]), 'perfil|base sheer (duo)');
});

test('materiais das Estruturas: depois de juntar, "Base Duo" é UMA linha (antes eram duas) e a barra é uma fila só', () => {
  const est = estruturasDoSeed();
  const antes = materiaisDasEstruturas(est).perfis.filter((p) => /^base (duo|sheer)/i.test(p.corte)).map((p) => p.corte).sort();
  assert.deepEqual(antes, ['Base Duo', 'Base Sheer (Duo)']);
  const m = validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Sheer (Duo)', novo_nome: 'Base Duo' });
  const depois = est.map((e) => { const r = aplicarMudancaEmMassa(e, m); return r && r.cortes ? { ...e, cortes: r.cortes } : e; });
  const linhas = materiaisDasEstruturas(depois).perfis.filter((p) => /^base (duo|sheer)/i.test(p.corte));
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].estruturas, 8);
});

/** o lote de um pedido de duas peças sheer, sem o Núcleo (a Estrutura dá os cortes) */
function loteSheer(ajuste, extra = {}, nomes = ['Base Sheer (Duo)']) {
  const est = estruturasDoSeed();
  const sheer = est.find((e) => e.chave === 'soft-sheer-bando-vision');
  sheer.cortes = sheer.cortes.map((c) => (nomes.includes(c.nome) ? ajuste(c) : c));
  const itens = [{ id: 10, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: 'Sala', produto_id: sheer.id }];
  const pecas = [{ id: 1, item_id: 10, numero: 1, cod_barras: 'PP10-1', largura: 123.2, altura: 197.5, etapas: [] }, { id: 2, item_id: 10, numero: 2, cod_barras: 'PP10-2', largura: 90, altura: 100, etapas: [] }];
  const setores = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
  return montarProducao({ pedido: 'PED-1', itens, pecas, plano: null, lista: null, setores, estruturas: est, ...extra });
}

test('LOTE: cada barra diz de que corte e de que Estruturas sai; material de OUTRO corte, de nome não parecido, é avisado', () => {
  // o caso do PED-2026/0025: a base do sheer saindo das barras da base quadrada baixa (lisa)
  const d = loteSheer((c) => ({ ...c, perfil: 'Base Quadrada Baixa' }));
  const bqb = d.perfis.find((p) => p.perfil === 'Base Quadrada Baixa');
  assert.ok(bqb, 'a fila de barras "Base Quadrada Baixa"');
  assert.deepEqual(bqb.de, [{ corte: 'Base Sheer (Duo)', estruturas: ['Soft Sheer Arco-Íris — Bandô Vision'], pecas: 2 }]);
  const aviso = d.avisos.find((a) => /MATERIAL DA BARRA/.test(a.texto));
  assert.ok(aviso, 'o aviso do material da barra');
  assert.match(aviso.texto, /«Base Sheer \(Duo\)» \(Soft Sheer Arco-Íris — Bandô Vision\) está saindo das barras de «Base Quadrada Baixa», que é o nome de outro corte \(Soft Lisa/);
  assert.deepEqual(aviso.docs, ['partes', 'perfis', 'compra']);
  // juntar com um nome PARECIDO (a mesma peça): mostra de onde sai, sem aviso
  const d2 = loteSheer((c) => ({ ...c, perfil: 'Base Duo' }));
  assert.deepEqual(d2.perfis.find((p) => p.perfil === 'Base Duo').de.map((x) => x.corte), ['Base Sheer (Duo)']);
  assert.ok(!d2.avisos.some((a) => /MATERIAL DA BARRA/.test(a.texto)));
  // a barra com o nome do próprio corte: sem "sai de" (nada a explicar) e sem aviso
  const d3 = loteSheer((c) => c);
  assert.equal(d3.perfis.find((p) => p.perfil === 'Base Sheer (Duo)').de, undefined);
  assert.ok(!d3.avisos.some((a) => /MATERIAL DA BARRA/.test(a.texto)));
});

test('LOTE (rev. 09/12): o par CONFIRMADO na prévia não é avisado; material que é um CÓDIGO também avisa nomes não parecidos', () => {
  const confirmada = new Set([chaveDaConfirmacao('Base Sheer (Duo)', 'Base Quadrada Baixa')]);
  const d = loteSheer((c) => ({ ...c, perfil: 'Base Quadrada Baixa' }), { barrasConfirmadas: confirmada });
  assert.ok(d.perfis.some((p) => p.perfil === 'Base Quadrada Baixa'), 'a barra continua a mesma');
  assert.ok(!d.avisos.some((a) => /MATERIAL DA BARRA/.test(a.texto)), 'confirmado: sem aviso');
  // o material é um código de perfil (nome de corte nenhum): "Base Sheer (Duo)" e "Bandô Vision" na MESMA barra
  const d2 = loteSheer((c) => ({ ...c, perfil: 'PERFIL 6063-A' }), {}, ['Base Sheer (Duo)', 'Bandô Vision']);
  const x = d2.perfis.find((p) => p.perfil === 'PERFIL 6063-A');
  assert.deepEqual(x.de.map((y) => y.corte).sort(), ['Bandô Vision', 'Base Sheer (Duo)']);
  const aviso = d2.avisos.find((a) => /MATERIAL DA BARRA/.test(a.texto));
  assert.ok(aviso, 'aviso com material-código');
  assert.match(aviso.texto, /saem das MESMAS barras «PERFIL 6063-A», mas os nomes não são parecidos/);
  // os dois confirmados: sem aviso
  const ambos = new Set(['Base Sheer (Duo)', 'Bandô Vision'].map((n) => chaveDaConfirmacao(n, 'PERFIL 6063-A')));
  assert.ok(!loteSheer((c) => ({ ...c, perfil: 'PERFIL 6063-A' }), { barrasConfirmadas: ambos }, ['Base Sheer (Duo)', 'Bandô Vision']).avisos.some((a) => /MATERIAL DA BARRA/.test(a.texto)));
  // um nome só no material-código (nada a comparar): sem aviso
  assert.ok(!loteSheer((c) => ({ ...c, perfil: 'PERFIL 6063-A' })).avisos.some((a) => /MATERIAL DA BARRA/.test(a.texto)));
});

test('LOTE (rev. 09/12): o "sai de" de cada RODADA é o das barras dela (não o do pedido inteiro)', () => {
  const est = estruturasDoSeed();
  const bando = est.find((e) => e.chave === 'soft-sheer-bando-vision');
  const plus = est.find((e) => e.chave === 'soft-sheer-trilho-plus');
  // a base do trilho plus sai das barras da base do bandô (o mesmo perfil, nomes diferentes)
  plus.cortes = plus.cortes.map((c) => (c.nome === 'Base Duo' ? { ...c, perfil: 'Base Sheer (Duo)' } : c));
  // peças de 2,80 m: duas por barra de 6 m — a barra 1 é da PARTE 1 (bandô), a 2 da PARTE 2 (trilho plus), a 3 da PARTE 3
  const def = [[1, 'PARTE 1', bando], [2, 'PARTE 1', bando], [3, 'PARTE 2', plus], [4, 'PARTE 2', plus], [5, 'PARTE 3', bando], [6, 'PARTE 3', bando]];
  const itens = def.map(([id, parte, e]) => ({ id: 10 + id, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: `Sala ${id}`, grupo_pedido: parte, produto_id: e.id }));
  const pecas = def.map(([id]) => ({ id, item_id: 10 + id, numero: 1, cod_barras: `PP${10 + id}-1`, largura: 280, altura: 100, etapas: [] }));
  const setores = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
  const d = montarProducao({ pedido: 'PED-1', itens, pecas, plano: null, lista: null, setores, estruturas: est });
  assert.equal(d.sequencia, 'partes');
  const x = d.perfis.find((p) => p.perfil === 'Base Sheer (Duo)');
  assert.deepEqual(x.de.map((y) => [y.corte, y.pecas]), [['Base Sheer (Duo)', 4], ['Base Duo', 2]], 'o pedido inteiro');
  const daRodada = (n) => (d.rodadas.find((r) => r.n === n).perfis || []).find((y) => y.perfil === 'Base Sheer (Duo)');
  // cada rodada: só os cortes das barras dela — ou nada a explicar (null), e aí a tela não mostra o do pedido inteiro
  const esperado = (n) => {
    const ids = new Set(x.barras.filter((b) => b.rodada === n).flatMap((b) => b.cortes.map((c) => Number(c.id))));
    const nomes = [...new Set(d.pecas.filter((p) => ids.has(p.id)).flatMap((p) => p.cortes.filter((c) => c.perfil === 'Base Sheer (Duo)').map((c) => c.comp)))].sort();
    return nomes.length === 1 && nomes[0] === 'Base Sheer (Duo)' ? null : nomes;
  };
  let algumaDifere = false;
  for (const r of d.rodadas) {
    const y = daRodada(r.n); if (!y) continue;
    assert.ok('de' in y, 'a chave existe na rodada (o pedido inteiro tem "sai de")');
    const e = esperado(r.n);
    assert.deepEqual(y.de ? y.de.map((z) => z.corte).sort() : null, e, `rodada ${r.n}`);
    if (JSON.stringify(y.de) !== JSON.stringify(x.de)) algumaDifere = true;
  }
  assert.ok(algumaDifere, 'ao menos uma rodada mostra outra coisa que o pedido inteiro');
});

test('PLANO EMITIDO (rev. 09/12): o aviso do MATERIAL DA BARRA que mudou é uma diferença (reemitir)', () => {
  const comAviso = loteSheer((c) => ({ ...c, perfil: 'Base Quadrada Baixa' }));
  const semAviso = loteSheer((c) => ({ ...c, perfil: 'Base Quadrada Baixa' }), { barrasConfirmadas: new Set([chaveDaConfirmacao('Base Sheer (Duo)', 'Base Quadrada Baixa')]) });
  const dif = diferencasDoPlano(comAviso, semAviso);
  assert.ok(dif.itens.some((t) => /O aviso do MATERIAL DA BARRA mudou \(1 → 0\)/.test(t)), dif.itens.join(' | '));
  assert.ok(!diferencasDoPlano(comAviso, comAviso).itens.some((t) => /MATERIAL DA BARRA/.test(t)));
});
