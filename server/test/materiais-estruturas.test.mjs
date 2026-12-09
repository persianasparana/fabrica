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
  previaDaMudancaEmMassa, planoDoDesfazer, deParaDepoisDaMudanca, mesmoJson, textoDaMudanca, materiaisDasEstruturas,
} from '../src/estrutura-peca.js';
import { chaveDoMapa } from '../src/custo-real.js';
import { montarProducao } from '../src/producao.js';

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
  // componentes: os pares, não o grupo inteiro (a tela só marca o que é parecido com o nome escolhido)
  const comp = gruposDeNomesParecidos(COMPONENTES_PRODUCAO, 'componente');
  const tampas = comp.find((g) => g.nomes.some((x) => x.nome === 'Tampa Base Duo'));
  const idx = (n) => tampas.nomes.findIndex((x) => x.nome === n);
  const par = (a, b) => tampas.pares.some(([i, j]) => (i === idx(a) && j === idx(b)) || (i === idx(b) && j === idx(a)));
  assert.equal(par('Tampa Base Duo', 'Tampa Duo'), true);
  assert.equal(par('Tampa Base Duo', 'Tampa do Rolete Duo'), false, 'tampa da base ≠ tampa do rolete');
  assert.ok(!comp.some((g) => g.nomes.some((x) => x.nome === 'Garra')));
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
});

test('PRÉVIA: o material de outro corte de nome NÃO parecido é ATENÇÃO; juntar nomes parecidos é só informação', () => {
  const est = estruturasDoSeed();
  // o que aconteceu no PED-2026/0025: a barra da base do sheer escolhida como a da base quadrada baixa
  const p1 = previaDaMudancaEmMassa(est, validarMudancaEmMassa({ tipo: 'perfil', nome: 'Base Duo', perfil: 'Base Quadrada Baixa' }));
  assert.equal(p1.avisos.length, 1);
  assert.match(p1.avisos[0], /^ATENÇÃO: «Base Duo» passa a sair das MESMAS barras de «Base Quadrada Baixa»/);
  assert.match(p1.avisos[0], /NÃO são parecidos/);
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
  assert.match(p.conflitos[0].motivo, /excluída ou desativada/);
});

test('DE-PARA do custo real acompanha o nome novo (o código escolhido no nome antigo vale no novo; nada é apagado)', () => {
  const mudancas = [{ antes: [{ nome: 'Base Sheer (Duo)' }], depois: [{ nome: 'Base Duo', key: 'base_sheer_duo' }] }];
  const mapa = { [chaveDoMapa('perfil', 'Base Sheer (Duo)')]: 'perfil_base_duo' };
  const r = deParaDepoisDaMudanca(mapa, mudancas, 'perfil', chaveDoMapa);
  assert.deepEqual(r.novas, [chaveDoMapa('perfil', 'Base Duo')]);
  assert.equal(r.mapa[chaveDoMapa('perfil', 'Base Duo')], 'perfil_base_duo');
  assert.equal(r.mapa[chaveDoMapa('perfil', 'Base Sheer (Duo)')], 'perfil_base_duo', 'o antigo fica');
  // o nome novo já tinha código: não é trocado
  const r2 = deParaDepoisDaMudanca({ ...mapa, [chaveDoMapa('perfil', 'Base Duo')]: 'outro' }, mudancas, 'perfil', chaveDoMapa);
  assert.deepEqual(r2.novas, []);
  assert.equal(r2.mapa[chaveDoMapa('perfil', 'Base Duo')], 'outro');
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
function loteSheer(ajuste) {
  const est = estruturasDoSeed();
  const sheer = est.find((e) => e.chave === 'soft-sheer-bando-vision');
  sheer.cortes = sheer.cortes.map((c) => (c.nome === 'Base Sheer (Duo)' ? ajuste(c) : c));
  const itens = [{ id: 10, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: 'Sala', produto_id: sheer.id }];
  const pecas = [{ id: 1, item_id: 10, numero: 1, cod_barras: 'PP10-1', largura: 123.2, altura: 197.5, etapas: [] }, { id: 2, item_id: 10, numero: 2, cod_barras: 'PP10-2', largura: 90, altura: 100, etapas: [] }];
  const setores = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
  return montarProducao({ pedido: 'PED-1', itens, pecas, plano: null, lista: null, setores, estruturas: est });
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
