/**
 * PARIDADE das "opções da venda" com o Comercial (14/12/2026 — revisão R4-07) — sem banco, sem rede.
 *
 * `opcoesDaVenda` (src/especificacao-peca.js — o documento 4 · Entrega e instalação) repete a regra do PDF do pedido do
 * Comercial (`agenda-consultores/backend/src/reports/opcoes-da-peca.ts opcoesDaPeca`). As respostas da regra do
 * Comercial estão gravadas em `fixtures/opcoes-da-peca-comercial.json` (geradas RODANDO o .ts — os casos do spec dele +
 * uma varredura sorteada; ver `fixtures/gerar-paridade-opcoes.mjs`). Aqui a mesma peça passa pelo caminho da Fábrica — o
 * item do Comercial vira `spec_nucleo` pela regra da LIBERAÇÃO (`specDoItemComercial`) — e o texto tem de ser o mesmo,
 * menos as diferenças de propósito abaixo. MUDOU LÁ, MUDA AQUI: regenere as respostas e acompanhe em `opcoesDaVenda`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { opcoesDaVenda, precisaDosRotulos, lerAcabamento, linhaDaPeca, rotulosVazios, SEM_CONTROLE } from '../src/especificacao-peca.js';
import { specDoItemComercial } from '../src/nucleo-spec.js';

const FIX = JSON.parse(readFileSync(new URL('./fixtures/opcoes-da-peca-comercial.json', import.meta.url), 'utf8'));
const texto = (lista) => lista.map((x) => (x.rotulo ? `${x.rotulo}: ${x.texto}` : x.texto));
const txt = (v) => (v == null ? '' : String(v).trim());
const rotulosDe = (qual) => (qual === 'vazios' ? rotulosVazios() : FIX.rotulos.spec);
const specDe = (item) => specDoItemComercial({ id: 'c-paridade', ...item });

/**
 * As DIFERENÇAS DE PROPÓSITO entre o PDF do Comercial e o documento de instalação da Fábrica — a resposta do Comercial
 * passa por aqui antes da comparação. Diferença nova = decisão: entra aqui, com o porquê.
 *   1. "Ambiente: …" (o texto escrito na peça): no documento da Fábrica ele É o cabeçalho do cômodo (a peça é listada
 *      debaixo dele) — não se repete na linha da especificação;
 *   2. tubo equiparado: a Fábrica recebe o tubo JÁ RESOLVIDO (Comercial v2.140.1, `nucleoCotacao.tuboEquiparado`) e diz o
 *      diâmetro — "Tubo: 47 mm (igual ao das outras peças do ambiente)" no lugar de "Tubo equiparado ao das outras…";
 *   3. cor do trilho da cortina (`nucleoCortina.cor`, Núcleo v14.86: o trilho PRETO é outro componente): o Comercial não a
 *      imprime (o cliente lê a "Cor do perfil"); a fábrica precisa dela — "Cor do trilho: preto", antes do controle.
 */
function comoAFabricaImprime(esperado, item, rotulos) {
  let out = esperado.filter((t) => !t.startsWith('Ambiente: '));
  const linha = linhaDaPeca(specDe(item));
  const tubo = item.nucleoCotacao && Number(item.nucleoCotacao.tuboEquiparado) > 0 ? Number(item.nucleoCotacao.tuboEquiparado) : null;
  if (linha === 'outra' && tubo) {
    const i = out.indexOf('Tubo equiparado ao das outras peças do ambiente');
    const novo = `Tubo: ${tubo} mm (igual ao das outras peças do ambiente)`;
    if (i >= 0) out = [...out.slice(0, i), novo, ...out.slice(i + 1)];
    else assert.fail(`caso inesperado: tubo equiparado ${tubo} sem a marca de equiparar (${JSON.stringify(item)})`);
  }
  const c = item.nucleoCortina && typeof item.nucleoCortina === 'object' ? item.nucleoCortina : null;
  if (linha === 'cortina' && c && txt(c.cor)) {
    // o controle é a ÚLTIMA linha da cortina (e a cortina é a última seção do Comercial nessa linha de produto)
    const em = txt(c.emissor);
    const temControle = em === '__sem' || (em && !!(rotulos.cortina.emissores[em] || txt(c.emissorNome)));
    const cor = `Cor do trilho: ${txt(c.cor)}`;
    out = temControle ? [...out.slice(0, -1), cor, out[out.length - 1]] : [...out, cor];
  }
  return out;
}

test('as respostas gravadas são da regra do Comercial (v2.140.0) e cobrem todas as linhas e opções', () => {
  assert.match(FIX.fonte.arquivo, /opcoes-da-peca\.ts$/);
  assert.match(FIX.fonte.sha256, /^[0-9a-f]{64}$/);
  assert.ok(FIX.casos.length >= 250, `poucos casos: ${FIX.casos.length}`);
  const linhas = new Set(FIX.casos.map((c) => c.linha));
  for (const l of ['outra', 'cortina', 'ph50', 'celular', 'painel']) assert.ok(linhas.has(l), `falta a linha ${l}`);
  const todos = FIX.casos.flatMap((c) => c.esperado);
  for (const re of [/^Motor: /, /Controle/, /^Sem controle/, /trilho plus/, /^Tubo equiparado/, /^Perfil de afastamento/, /^Abas do bandô/,
    /^Revestimento do bandô/, /^Bandô sem revestimento/, /^Peça: /, /^Estilo: /, /^Mecanismo: /, /^Abertura/, /^Volume: /, /^Barra: /, /^Sem barra$/,
    /^Altura do comando: /, /^Curvas do trilho: /, /^Trilho curvado$/, /^Comando: /, /^Monocomando$/, /^Motorização: /, /^Celular em ângulo$/,
    /^Com fonte/, /^\d vias$/, /^Com varetas$/, /^(Com|Sem) comando/]) {
    assert.ok(todos.some((t) => re.test(t)), `nenhuma resposta do Comercial passa por ${re}`);
  }
  // o texto do "sem controle" é o MESMO nos dois papéis (o cliente lê o PDF do pedido e o documento da instalação)
  assert.ok(todos.includes(SEM_CONTROLE));
});

test('cada caso: a peça pelo caminho da Fábrica (liberação → spec) imprime o que o Comercial imprime', () => {
  const erros = [];
  let comparados = 0;
  for (const c of FIX.casos) {
    if (c.item.isAcessorio === true) continue; // acessório não vai à fila do PCP (o Comercial também não imprime opção nele)
    const rot = rotulosDe(c.rotulos);
    const fabrica = texto(opcoesDaVenda(specDe(c.item), rot, { jaImpresso: (c.ctx && c.ctx.jaImpresso) || [] }));
    const comercial = comoAFabricaImprime(c.esperado, c.item, rot);
    comparados += 1;
    try { assert.deepEqual(fabrica, comercial); } catch { erros.push(`${c.nome}\n    Comercial: ${JSON.stringify(comercial)}\n    Fábrica:   ${JSON.stringify(fabrica)}\n    item: ${JSON.stringify(c.item)}`); }
  }
  assert.ok(comparados >= 250);
  assert.equal(erros.length, 0, `${erros.length} de ${comparados} caso(s) diferentes:\n${erros.slice(0, 8).join('\n')}`);
});

test('a linha do produto, a leitura do acabamento e "precisa dos nomes do Núcleo?" são as mesmas', () => {
  for (const c of FIX.casos) {
    if (c.item.isAcessorio === true) continue;
    const spec = specDe(c.item);
    assert.equal(linhaDaPeca(spec), c.linha, `linha — ${c.nome}`);
    assert.equal(precisaDosRotulos([spec]), c.precisa, `precisaDosRotulos — ${c.nome}`);
  }
  for (const a of FIX.acabamentos) assert.deepEqual(lerAcabamento(a.entrada), a.esperado, `lerAcabamento("${a.entrada}")`);
});

// a conferência AO VIVO: se o código do Comercial está nesta máquina e o arquivo mudou depois das respostas gravadas, avisa
// (pula com a instrução; PARIDADE_ESTRITA=1 faz falhar). Caminhos: COMERCIAL_OPCOES_TS, o do servidor e o da réplica.
test('a regra do Comercial nesta máquina ainda é a das respostas gravadas', (t) => {
  const caminhos = [
    process.env.COMERCIAL_OPCOES_TS,
    '/var/www/agenda/agenda-consultores/backend/src/reports/opcoes-da-peca.ts',
    fileURLToPath(new URL('../../../agenda-consultores/backend/src/reports/opcoes-da-peca.ts', import.meta.url)),
  ].filter(Boolean);
  const achado = caminhos.find((c) => existsSync(c));
  if (!achado) { t.skip('o código do Comercial não está nesta máquina (ou COMERCIAL_OPCOES_TS=<caminho do opcoes-da-peca.ts>)'); return; }
  const sha = createHash('sha256').update(readFileSync(achado)).digest('hex');
  if (sha === FIX.fonte.sha256) return;
  const msg = `a regra do Comercial (${achado}) mudou depois das respostas gravadas (${FIX.fonte.commit || FIX.fonte.sha256}) — rode: node test/fixtures/gerar-paridade-opcoes.mjs ${achado} --conferir`;
  if (process.env.PARIDADE_ESTRITA === '1') assert.fail(msg);
  t.skip(msg);
});
