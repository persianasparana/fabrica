// 15/12/2026 (2026.12.15b) — o LAYOUT da Visão geral do lote (relato do cliente: depois do "Sincronismo por parte", as notas e a
// tabela das "Rodadas do corte" caíam na coluna estreita do rótulo). A causa: o painel "Já cortado — dar baixa no corte"
// (`painelJaCortado`, 11/12) abria a coluna do conteúdo e não a fechava; o painel é uma grade rótulo | conteúdo e tudo o que vinha
// depois dele (Como produzir, sincronismo, rodadas, conferência, documentos…) entrava na grade, alternando entre a coluna de 150 px
// e a larga — e no papel sumia (o painel só aparece na tela). Esta prova lê a página e confere, função a função do script, que
// toda caixa aberta no HTML montado é fechada ali mesmo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGINA = path.join(RAIZ, 'pcp', 'public', 'assets', 'js', 'producao.js');

// as funções de topo do script da página (2 espaços de recuo dentro do IIFE): `function x(` ou `const x = (…) =>`
const funcoesDaPagina = (s) => {
  const re = /\n {2}(?:function (\w+)|const (\w+) = (?:\([^)]*\)|\w+) =>)/g;
  const pos = [];
  let m;
  while ((m = re.exec(s))) pos.push({ nome: m[1] || m[2], i: m.index });
  return pos.map((p, k) => ({ nome: p.nome, texto: s.slice(p.i, k + 1 < pos.length ? pos[k + 1].i : s.length) }));
};
const conta = (t, re) => (t.match(re) || []).length;

test('Visão geral: toda função da página fecha cada <div>, <table> e <section> que abre (o painel "Já cortado" deixava a coluna aberta)', () => {
  const s = fs.readFileSync(PAGINA, 'utf8');
  const funcoes = funcoesDaPagina(s);
  assert.ok(funcoes.length > 50, `a página tem as funções de sempre (${funcoes.length})`);
  for (const tag of ['div', 'table', 'section']) {
    const abertas = new RegExp(`<${tag}\\b`, 'g'); const fechadas = new RegExp(`</${tag}>`, 'g');
    const soltas = funcoes.filter((f) => conta(f.texto, abertas) !== conta(f.texto, fechadas))
      .map((f) => `${f.nome}: ${conta(f.texto, abertas)} <${tag}> × ${conta(f.texto, fechadas)} </${tag}>`);
    assert.deepEqual(soltas, [], `caixa <${tag}> aberta e não fechada — o que vem depois cai dentro dela`);
  }
  const jc = funcoes.find((f) => f.nome === 'painelJaCortado');
  assert.ok(jc, 'o painel "Já cortado" está na página');
  // a coluna do conteúdo (.pn-c) fecha ANTES da coluna dos botões (.pn-a) — as duas são irmãs na grade do painel
  // (do rótulo da coluna do conteúdo — depois do `<div` dela — até o `<div` da coluna dos botões, sem ele)
  const iC = jc.texto.indexOf('class="pn-c"'); const iA = jc.texto.indexOf('<div class="pn-a"');
  assert.ok(iC > 0 && iA > iC, 'o painel tem a coluna do conteúdo e a dos botões');
  const entre = jc.texto.slice(iC, iA);
  assert.equal(conta(entre, /<div\b/g) + 1, conta(entre, /<\/div>/g), 'a coluna do conteúdo do "Já cortado" fecha antes da dos botões');
});

test('Visão geral: os quadros novos (próximo corte, previsão) entram fora do painel, entre as seções da página', () => {
  const s = fs.readFileSync(PAGINA, 'utf8');
  const docPartes = funcoesDaPagina(s).find((f) => f.nome === 'docPartes');
  assert.ok(docPartes, 'a Visão geral está na página');
  const t = docPartes.texto;
  const iProx = t.indexOf('${quadroDoProximoCorte()}'); const iPlano = t.indexOf('${painelDoPlano()}');
  const iRod = t.indexOf('${rodadas}'); const iPrev = t.indexOf('${quadroDaPrevisao()}'); const iConf = t.indexOf('${painelDaConferencia()}');
  assert.ok(iProx > 0 && iProx < iPlano, 'o próximo corte vem antes do painel do plano (logo abaixo dos números do pedido)');
  assert.ok(iRod > 0 && iPrev > iRod && iPrev < iConf, 'a previsão vem logo depois das rodadas do corte');
});
