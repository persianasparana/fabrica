#!/usr/bin/env node
/**
 * PARIDADE das "opções da venda" com o Comercial (14/12/2026 — revisão R4-07).
 *
 * A especificação da peça no documento 4 · Entrega e instalação (`src/especificacao-peca.js opcoesDaVenda`) repete a
 * regra do PDF do pedido do Comercial (`agenda-consultores/backend/src/reports/opcoes-da-peca.ts opcoesDaPeca`,
 * v2.140.0). Este script RODA a regra do Comercial (o .ts, transpilado com o TypeScript do próprio Comercial) sobre os
 * casos do spec dele + uma varredura sorteada (semente fixa) e grava as respostas em
 * `test/fixtures/opcoes-da-peca-comercial.json`; `test/especificacao-paridade.test.mjs` confere a regra da Fábrica
 * contra elas em todo `npm test`. MUDOU LÁ, MUDA AQUI:
 *
 *   cd /var/www/fabrica/server        (ou a réplica)
 *   node test/fixtures/gerar-paridade-opcoes.mjs <caminho>/agenda-consultores/backend/src/reports/opcoes-da-peca.ts --conferir
 *       → diz se a regra do Comercial ainda responde o que está gravado (saída 0 = igual · 1 = mudou · 2 = erro)
 *   node test/fixtures/gerar-paridade-opcoes.mjs <caminho>/opcoes-da-peca.ts
 *       → regenera as respostas (as MESMAS entradas: a semente é fixa) — depois `npm test` mostra o que a Fábrica
 *         precisa acompanhar em `opcoesDaVenda`
 *
 * Opções: `--typescript <pasta do pacote typescript>` (padrão: o node_modules mais próximo do .ts).
 * Não vai para a produção como dependência: só o JSON gravado é lido pelo teste.
 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SAIDA = join(AQUI, 'opcoes-da-peca-comercial.json');

const args = process.argv.slice(2);
const arquivo = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--typescript');
const conferir = args.includes('--conferir');
const iTs = args.indexOf('--typescript');
if (!arquivo || !existsSync(arquivo)) {
  console.error('Uso: node test/fixtures/gerar-paridade-opcoes.mjs <caminho do opcoes-da-peca.ts do Comercial> [--conferir] [--typescript <pasta>]');
  process.exit(2);
}

// ── o TypeScript do próprio Comercial (o node_modules mais próximo do .ts) ──
function acharTypescript(de) {
  if (iTs >= 0 && args[iTs + 1]) return resolve(args[iTs + 1]);
  let d = dirname(resolve(de));
  for (;;) {
    const c = join(d, 'node_modules', 'typescript');
    if (existsSync(join(c, 'package.json'))) return c;
    const p = dirname(d);
    if (p === d) return null;
    d = p;
  }
}
const pastaTs = acharTypescript(arquivo);
if (!pastaTs) { console.error('Não achei o pacote "typescript" (use --typescript <pasta>).'); process.exit(2); }
const ts = createRequire(import.meta.url)(pastaTs);

const fonte = readFileSync(arquivo, 'utf8');
const sha256 = createHash('sha256').update(fonte).digest('hex');
let commit = null;
try {
  commit = execFileSync('git', ['log', '-1', '--format=%h %ad %s', '--date=short', '--', resolve(arquivo)], { cwd: dirname(resolve(arquivo)), encoding: 'utf8' }).trim() || null;
} catch { /* fora de um checkout git: sem o commit */ }

const js = ts.transpileModule(fonte, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const tmp = mkdtempSync(join(tmpdir(), 'paridade-opcoes-'));
const modPath = join(tmp, 'opcoes-da-peca.mjs');
writeFileSync(modPath, js);
const C = await import(pathToFileURL(modPath).href);
rmSync(tmp, { recursive: true, force: true });

// ── as entradas ──
// os rótulos do spec do Comercial (opcoes-da-peca.spec.ts) — os nomes que o Núcleo devolveria
const ROTULOS_SPEC = {
  ...C.rotulosVazios(),
  motores: { m7: 'Somfy Sonesse 40 RTS' },
  controles: { e3: 'Somfy Situo 5 canais', a1: 'Controle Udinese 6 canais' },
  cortina: {
    pecas: { completa: 'Cortina completa', forro: 'Só o forro' },
    estilos: { gomos: 'Gomos (wave)', franzido: 'Franzido' },
    mecanismos: { trilho_suico_alto: 'Trilho suíço caixa alta', trilho_motor_ayshu: 'Trilho motorizado AYSHU' },
    aberturas: { central: 'Central', lateral: 'Abertura lateral (tecido inteiro)' },
    emissores: { cm_emissor_1c: 'Emissor AYSHU 1 canal' },
  },
  celular: { motorizacoes: { bateria: 'Motor a bateria' }, controles: { c5: 'Controle 5 canais' } },
  ph50Comandos: { cadarco: 'Cadarço', fita: 'Fita' },
};
const peca = (extra = {}) => ({ tipo: 'Cortina Rolô', isAcessorio: false, produtoSku: 'premium47', acionamento: 'Manual', acabamento: '', ...extra });
const CORTINA = { peca: 'completa', estilo: 'gomos', mecanismo: 'trilho_suico_alto', abertura: 'central', volume: 2.5, barra: 0.15, alturaComando: 1.2, curvas: 2, curvo: true, emissor: 'cm_emissor_1c' };
const AFAST = { sku: 'afast_5', tamanho: '5 cm', lados: ['esq', 'dir', 'inf', 'sup'] };

// 1) os casos do spec do Comercial (as mesmas entradas, na ordem do spec)
const DO_SPEC = [
  ['motor e controle escolhidos', peca({ acionamento: 'Motorizado', nucleoMotorSku: 'm7', nucleoEmissorSku: 'e3' })],
  ['sem controle', peca({ acionamento: 'Motorizado', nucleoEmissorSku: '__sem' })],
  ['nome que já começa pela palavra', peca({ acionamento: 'Motorizado', nucleoEmissorSku: 'a1' })],
  ['abertura lateral cadastrada', peca({ produtoSku: 'cortina', nucleoCortina: { abertura: 'lateral' } })],
  ['abertura central', peca({ produtoSku: 'cortina', nucleoCortina: { abertura: 'central' } })],
  ['motor automático', peca({ acionamento: 'Motorizado' })],
  ['motor adormecido (manual)', peca({ acionamento: 'Manual', nucleoMotorSku: 'm7', nucleoEmissorSku: 'e3' })],
  ['código sem rótulo', peca({ acionamento: 'Motorizado', nucleoMotorSku: 'm7', nucleoEmissorSku: 'e3' }), {}, 'vazios'],
  ['com trilho plus', peca({ nucleoTrilhoPlus: true })],
  ['sem trilho plus', peca({ nucleoTrilhoPlus: false })],
  ['trilho plus null', peca({ nucleoTrilhoPlus: null })],
  ['tubo equiparado', peca({ nucleoEquiparaTubo: true })],
  ['trilho plus na cortina', peca({ produtoSku: 'cortina', nucleoTrilhoPlus: true })],
  ['trilho plus com box', peca({ acabamento: 'Com bandô box com guias', nucleoTrilhoPlus: true })],
  ['sem trilho plus com somente box', peca({ acabamento: 'Com bandô somente box', nucleoTrilhoPlus: false })],
  ['trilho plus com bandô reto', peca({ acabamento: 'Com bandô reto', nucleoTrilhoPlus: true })],
  ['afastamento box com guias', peca({ acabamento: 'Bandô Box com guias', nucleoAfastamento: AFAST })],
  ['afastamento somente box', peca({ acabamento: 'Somente box', nucleoAfastamento: AFAST })],
  ['afastamento guias laterais', peca({ acabamento: 'Box somente guias laterais', nucleoAfastamento: AFAST })],
  ['afastamento formato antigo', peca({ acabamento: 'Box com guias', nucleoAfastamento: { sku: 'afast_5', nome: 'Afastador 5', lados: 'lats_inf' } })],
  ['afastamento sem box (Vision)', peca({ acabamento: 'Bandô Vision', nucleoAfastamento: AFAST })],
  ['afastamento sem acabamento', peca({ acabamento: '', nucleoAfastamento: AFAST })],
  ['bandô reto abas e revestimento', peca({ acabamento: 'Bandô Reto', nucleoBandoReto: { abaEsqCm: 12, abaDirCm: 0, revestimento: { colecao: 'AM 2861', cor: 'BEGE' } } })],
  ['bandô reto sem revestimento', peca({ acabamento: 'Bandô reto', nucleoBandoReto: { revestimento: { sem: true } } })],
  ['bandô de madeira', peca({ produtoSku: 'ph50_madeira', acabamento: 'Bandô de madeira', nucleoBandoReto: { abaEsqCm: 5, abaDirCm: 7.5, revestimento: { colecao: 'AM 2861' } } })],
  ['bandô preto sem aba', peca({ acabamento: 'Bandô Preto', nucleoBandoReto: { abaEsqCm: 12, abaDirCm: 12 } })],
  ['sem bandô', peca({ acabamento: 'Sem bandô', nucleoBandoReto: { abaEsqCm: 12 } })],
  ['cortina completa', peca({ tipo: 'Cortina de Tecido', produtoSku: 'cortina', nucleoCortina: CORTINA })],
  ['cortina: o nome já diz', peca({ tipo: 'Cortina de Tecido', produtoSku: 'cortina', nucleoCortina: CORTINA }), { jaImpresso: ['Cortina completa — Gomos (wave) — Trilho Suíço Caixa Alta'] }],
  ['cortina sem barra, motor de rolô', peca({ tipo: 'Cortina de Tecido', produtoSku: 'cortina', acionamento: 'Motorizado', nucleoMotorSku: 'm7', nucleoCortina: { barra: 0 } })],
  ['cortina id legível × código', peca({ produtoSku: 'cortina', nucleoCortina: { abertura: 'lateral', mecanismo: 'trilho_motor_x9' } }), {}, 'vazios'],
  ['opções de cortina fora da cortina', peca({ produtoSku: 'premium47', nucleoCortina: CORTINA })],
  ['PH50 comando e monocomando', peca({ produtoSku: 'ph50_aluminio', nucleoPh50: { comando: 'cadarco', monocomando: true } })],
  ['PH50: o nome já diz', peca({ produtoSku: 'ph50_aluminio', nucleoPh50: { comando: 'cadarco', monocomando: true } }), { jaImpresso: ['PH 50mm Alumínio — Cadarço — Monocomando'] }],
  ['Celular motorizada', peca({ produtoSku: 'celular_janela', acionamento: 'Motorizado', nucleoCelular: { motorizacao: 'bateria', controle: 'c5', angulo: true, fonteBateria: true } })],
  ['Celular manual', peca({ produtoSku: 'celular_janela', acionamento: 'Manual', nucleoCelular: { motorizacao: 'bateria', controle: 'c5', angulo: true, fonteBateria: true } })],
  ['painel vias varetas comando', peca({ produtoSku: 'painel', nucleoPainel: { vias: 3, varetas: true, comando: true } })],
  ['painel: o nome já diz', peca({ produtoSku: 'painel', nucleoPainel: { vias: 3, varetas: true, comando: false } }), { jaImpresso: ['Painel japonês 3 vias com varetas'] }],
  ['ambiente da peça diferente do bloco', peca({ ambiente: 'Janela da frente' }), { ambienteDoBloco: 'Sala' }],
  ['ambiente da peça igual ao bloco', peca({ ambiente: 'SALA' }), { ambienteDoBloco: 'Sala' }],
  ['ambiente da peça sem acento', peca({ ambiente: 'Suíte' }), { ambienteDoBloco: 'suite' }],
  ['ambiente sem bloco', peca({ ambiente: 'Sala' }), { ambienteDoBloco: null }],
  ['acessório', peca({ isAcessorio: true, acionamento: 'Motorizado', nucleoMotorSku: 'm7', ambiente: 'Sala' })],
  ['campos internos', peca({ acionamento: 'Motorizado', nucleoMotorSku: 'm7', nucleoTuboManual: 70, nucleoPh25Rota: 'propria', nucleoVerticalRota: 'propria', precoCusto: true, descontoPercentual: 12, descontoJustificativa: 'cliente antigo', nucleoTuboAuto: 47 })],
];

// 2) a varredura sorteada (semente fixa: as entradas são sempre as mesmas)
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry32(20261214);
const um = (lista) => lista[Math.floor(rnd() * lista.length)];
const VALORES = {
  produtoSku: ['premium47', 'premium', 'soft', 'soft_sheer', 'cortina', 'cortinatrilhogomos', 'ph50_aluminio', 'ph50madnatmono_cad', '__ph50', 'celular_janela', 'celularteto', 'painel', 'painel3bk', '__painel', 'romanatetomot', 'fixa_cabecote', null, ''],
  acionamento: ['Manual', 'Motorizado', 'motorizada', '', null],
  acabamento: ['', 'Com bandô Vision', 'Bandô Reto', 'Com bandô reto', 'Bandô Preto', 'Bandô Branco', 'Bandô de madeira', 'Box com guias', 'Bandô Box com guias', 'Somente box', 'Com bandô somente box', 'Box somente guias laterais', 'Box sem guia', 'Sem bandô', null],
  nucleoMotorSku: [undefined, undefined, 'm7', 'zz9', ''],
  nucleoEmissorSku: [undefined, undefined, 'e3', 'a1', '__sem', 'cm_emissor_1c', 'x0'],
  nucleoTrilhoPlus: [undefined, undefined, true, false, null],
  nucleoEquiparaTubo: [undefined, undefined, true, false],
  nucleoAfastamento: [undefined, undefined, AFAST, { sku: 'afast_3', nome: 'Afastador 3', lados: 'lats' }, { sku: 'afast_3', lados: ['inf'] }, { sku: '', lados: ['sup'] }, { sku: 'afast_7', tamanho: '7 cm', lados: ['sup', 'esq'] }],
  nucleoBandoReto: [undefined, undefined, { abaEsqCm: 12, abaDirCm: 0, revestimento: { colecao: 'AM 2861', cor: 'BEGE' } }, { revestimento: { sem: true } }, { abaEsqCm: '', abaDirCm: 7.5 }, { abaEsqCm: -1, abaDirCm: 'x' }, { revestimento: { colecao: 'FILTRA SOL', cor: '' } }],
  nucleoCortina: [undefined, undefined, CORTINA, { abertura: 'lateral', mecanismo: 'trilho_motor_x9', estilo: 'franzido' }, { barra: 0, volume: 'abc', curvas: 1.5 }, { emissor: '__sem', peca: 'forro' }, { emissor: 'zz_1', emissorNome: 'Emissor X 2 canais', curvo: true }, { alturaComando: 0, barra: '', estilo: null }, { cor: 'preto', curvas: 3, mecanismo: 'trilho_motor_ayshu' }],
  nucleoPh50: [undefined, undefined, { comando: 'cadarco', monocomando: true }, { comando: 'fita' }, { comando: 'x_1' }, { monocomando: true }, { comando: 'corda_dupla' }],
  nucleoCelular: [undefined, undefined, { motorizacao: 'bateria', controle: 'c5', angulo: true, fonteBateria: true }, { controle: '__sem', angulo: false }, { motorizacao: 'eletrico', fonteBateria: true }],
  nucleoPainel: [undefined, undefined, { vias: 3, varetas: true, comando: true }, { vias: 2, comando: false }, { vias: 1, varetas: false }, { vias: '4' }],
  ambiente: [undefined, undefined, 'Sala', 'Janela da frente'],
  jaImpresso: [[], [], ['Cortina completa — Gomos (wave)'], ['PH 50mm Alumínio — Cadarço'], ['Painel japonês 3 vias'], ['Rolô Premium (tubo 47)']],
};
const SORTEADOS = [];
for (let n = 0; n < 250; n += 1) {
  const item = { tipo: 'Peça', isAcessorio: rnd() < 0.03 };
  for (const [k, lista] of Object.entries(VALORES)) {
    if (k === 'jaImpresso') continue;
    const v = um(lista);
    if (v !== undefined) item[k] = v;
  }
  // a cotação do Comercial (v2.140.1): o tubo equiparado vem resolvido só na peça marcada para equiparar
  if (item.nucleoEquiparaTubo === true && rnd() < 0.5) item.nucleoCotacao = { produto: '__auto', tuboEquiparado: um([40, 47, 53]) };
  const ctx = { jaImpresso: um(VALORES.jaImpresso), ambienteDoBloco: um([null, 'Sala', 'PARTE 1']) };
  SORTEADOS.push([`sorteado ${n + 1}`, item, ctx, rnd() < 0.25 ? 'vazios' : 'spec']);
}

const ACABAMENTOS = [...new Set(VALORES.acabamento.filter((x) => x != null).concat(['Bandô Box somente guias laterais', 'Box só box', 'Com bandô (sem bandô)', 'BANDÔ MADEIRA NATURAL', 'bando reto preto']))];

// ── as respostas da regra do Comercial ──
const rot = (qual) => (qual === 'vazios' ? C.rotulosVazios() : ROTULOS_SPEC);
function responder(casos) {
  return casos.map((c) => ({ ...c, esperado: C.opcoesDaPeca(c.item, rot(c.rotulos), c.ctx || {}), precisa: C.precisaDosRotulos([c.item]), linha: C.linhaDaPeca(c.item) }));
}
const entradas = [...DO_SPEC, ...SORTEADOS].map(([nome, item, ctx = {}, rotulos = 'spec']) => ({ nome, item, ctx, rotulos }));

if (conferir) {
  if (!existsSync(SAIDA)) { console.error(`Não há ${SAIDA} para conferir.`); process.exit(2); }
  const gravado = JSON.parse(readFileSync(SAIDA, 'utf8'));
  const agora = responder(gravado.casos.map(({ esperado, precisa, linha, ...c }) => c));
  const dif = [];
  agora.forEach((c, i) => {
    const g = gravado.casos[i];
    if (JSON.stringify(c.esperado) !== JSON.stringify(g.esperado) || c.precisa !== g.precisa || c.linha !== g.linha) dif.push({ nome: c.nome, gravado: g.esperado, agora: c.esperado });
  });
  for (const a of gravado.acabamentos) {
    const agoraA = C.lerAcabamento(a.entrada);
    if (JSON.stringify(agoraA) !== JSON.stringify(a.esperado)) dif.push({ nome: `lerAcabamento("${a.entrada}")`, gravado: a.esperado, agora: agoraA });
  }
  console.log(`regra do Comercial: ${resolve(arquivo)} (sha256 ${sha256.slice(0, 12)}…${commit ? `, ${commit}` : ''})`);
  console.log(`gravado: sha256 ${String(gravado.fonte.sha256).slice(0, 12)}… (${gravado.fonte.commit || 'sem commit'}) — ${gravado.casos.length} casos`);
  if (!dif.length) { console.log(sha256 === gravado.fonte.sha256 ? 'IGUAL — o arquivo é o mesmo.' : 'IGUAL nas respostas (o arquivo mudou, mas nenhuma resposta gravada mudou — regenere para atualizar o sha256).'); process.exit(0); }
  console.log(`MUDOU — ${dif.length} resposta(s) diferente(s). Regenere (sem --conferir), rode npm test e acompanhe em src/especificacao-peca.js:`);
  for (const d of dif.slice(0, 30)) console.log(`  ${d.nome}\n    gravado: ${JSON.stringify(d.gravado)}\n    agora:   ${JSON.stringify(d.agora)}`);
  process.exit(1);
}

const saida = {
  leia: 'Respostas da regra do Comercial (opcoes-da-peca.ts) para test/especificacao-paridade.test.mjs — gerado por test/fixtures/gerar-paridade-opcoes.mjs; não editar à mão.',
  fonte: { arquivo: 'agenda-consultores/backend/src/reports/opcoes-da-peca.ts', sha256, commit },
  gerado_em: new Date().toISOString().slice(0, 10),
  rotulos: { spec: ROTULOS_SPEC },
  acabamentos: ACABAMENTOS.map((entrada) => ({ entrada, esperado: C.lerAcabamento(entrada) })),
  casos: responder(entradas),
};
// um caso por linha: o arquivo fica pequeno e a diferença entre duas gerações aparece caso a caso no git
const linhas = (lista) => `[\n${lista.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n ]`;
const { casos, acabamentos, ...cabeca } = saida;
writeFileSync(SAIDA, `${JSON.stringify(cabeca, null, 1).replace(/\n}$/, '')},\n "acabamentos": ${linhas(acabamentos)},\n "casos": ${linhas(casos)}\n}\n`);
console.log(`gravado ${SAIDA}: ${saida.casos.length} casos (${DO_SPEC.length} do spec do Comercial + ${SORTEADOS.length} sorteados), ${saida.acabamentos.length} acabamentos — sha256 ${sha256.slice(0, 12)}…${commit ? ` (${commit})` : ''}`);
