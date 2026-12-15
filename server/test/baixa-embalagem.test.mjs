// 15/12/2026 (2026.12.15b, 2ª parte) — A BAIXA MANUAL DA EMBALAGEM pelo Lote (`src/baixa-embalagem.js`): o corpo (peças ou
// etiquetas), o que a baixa faz peça a peça (as etapas do caminho que faltam — fechadas junto —, a peça já embalada pulada, a
// etiqueta de outro pedido / desconhecida) e o que o DESFAZER volta (só o que a baixa gravou; a bipagem e o Já cortado ficam).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lerCorpoDaBaixa, planoDaBaixa, planoDoDesfazer, LIMITE_DA_BAIXA } from '../src/baixa-embalagem.js';
import { contextoDoCaminho, setorDaMontagem } from '../src/caminho-producao.js';

const SETORES = [
  { id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true },
  { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true },
  { id: 2, nome: 'Montagem', ordem: 20, ordem_corte: false },
  { id: 3, nome: 'Fechamento', ordem: 30, ordem_corte: false },
  { id: 4, nome: 'Embalagem', ordem: 40, ordem_corte: false },
  { id: 6, nome: 'PH50', ordem: 60, ordem_corte: true },
];
const CTX = contextoDoCaminho(SETORES, { setoresCorte: [] });
const T = '2026-12-12T15:00:00Z';

test('corpo da baixa: as peças OU as etiquetas (separadas por espaço, vírgula ou ponto e vírgula; maiúsculas; repetidas à parte)', () => {
  assert.equal(lerCorpoDaBaixa({}).erro, 'Informe o pedido.');
  assert.match(lerCorpoDaBaixa({ pedido: 'P' }).erro, /Escolha as peças/);
  assert.match(lerCorpoDaBaixa({ pedido: 'P', pecas: [1], etiquetas: ['PP1-1'] }).erro, /não os dois/);
  assert.match(lerCorpoDaBaixa({ pedido: 'P', pecas: [1, 'x'] }).erro, /Peça inválida/);
  assert.deepEqual(lerCorpoDaBaixa({ pedido: ' P ', pecas: [3, 1, 3], simular: true }), { pedido: 'P', ids: [3, 1], etiquetas: null, repetidas: [], simular: true, ate: 'embalagem', erro: null });
  const e = lerCorpoDaBaixa({ pedido: 'P', etiquetas: ['pp12-1 PP13-2,pp12-1', ' PP14-1;'] });
  assert.deepEqual([e.etiquetas, e.repetidas, e.simular], [['PP12-1', 'PP13-2', 'PP14-1'], ['PP12-1'], false]);
  assert.deepEqual(lerCorpoDaBaixa({ pedido: 'P', etiquetas: 'PP1-1 PP1-2' }).etiquetas, ['PP1-1', 'PP1-2']);
  assert.match(lerCorpoDaBaixa({ pedido: 'P', pecas: Array.from({ length: LIMITE_DA_BAIXA + 1 }, (_, i) => i + 1) }).erro, /No máximo/);
});

// a PARTE: 1 sem nada; 2 com os cortes da baixa do Já cortado (à mão); 3 com a Montagem começada na bipagem; 4 já embalada;
// 5 troca de tela (só o tecido); 6 com roteiro (o de produção: só os cortes, circular)
const pecas = () => [
  { id: 1, item_id: 10, numero: 1, cod_barras: 'PP10-1', conclusao: null, roteiro: [], etapas: [] },
  { id: 2, item_id: 10, numero: 2, cod_barras: 'PP10-2', conclusao: null, roteiro: [], etapas: [{ setor_id: 5, inicio: T, fim: T }, { setor_id: 1, inicio: T, fim: T }] },
  { id: 3, item_id: 11, numero: 1, cod_barras: 'PP11-1', conclusao: null, roteiro: [], etapas: [{ setor_id: 5, inicio: T, fim: T }, { setor_id: 1, inicio: T, fim: T }, { setor_id: 2, inicio: T, fim: null }] },
  { id: 4, item_id: 11, numero: 2, cod_barras: 'PP11-2', conclusao: '2026-12-14', roteiro: [], etapas: [] },
  { id: 5, item_id: 12, numero: 1, cod_barras: 'PP12-1', conclusao: null, roteiro: [], etapas: [] },
  { id: 6, item_id: 13, numero: 1, cod_barras: 'pp13-1', conclusao: null, roteiro: [{ setor_id: 5, depende_de: [1] }, { setor_id: 1, depende_de: [5] }], etapas: [] },
];
const precisaDe = new Map([[5, { tecido: true, perfis: false }]]);

// 15/12/2026 (2026.12.15c) — A BAIXA "ATÉ A MONTAGEM" (pedido do cliente: a baixa por montagem dentro da baixa da embalagem)
test('baixa até a MONTAGEM: fecha os cortes que faltam e a Montagem — sem Fechamento/Embalagem; a montada, a embalada e a célula ficam de fora', () => {
  assert.equal(lerCorpoDaBaixa({ pedido: 'P', pecas: [1] }).ate, 'embalagem');
  assert.equal(lerCorpoDaBaixa({ pedido: 'P', pecas: [1], ate: ' Montagem ' }).ate, 'montagem');
  assert.match(lerCorpoDaBaixa({ pedido: 'P', pecas: [1], ate: 'fechamento' }).erro, /até a embalagem ou até a montagem/);
  assert.match(lerCorpoDaBaixa({ pedido: 'P', ate: 'montagem' }).erro, /baixa na montagem/);
  const m = setorDaMontagem(CTX);
  assert.deepEqual(m, { id: 2, nome: 'Montagem', depois: [3, 4] });
  assert.equal(setorDaMontagem(contextoDoCaminho(SETORES.filter((s) => s.id !== 2), { setoresCorte: [] })), null);
  const extra = [
    { id: 7, item_id: 14, numero: 1, cod_barras: 'PP14-1', conclusao: null, roteiro: [], etapas: [{ setor_id: 5, inicio: T, fim: T }, { setor_id: 1, inicio: T, fim: T }, { setor_id: 2, inicio: T, fim: T }] },
    { id: 8, item_id: 15, numero: 1, cod_barras: 'PP15-1', conclusao: null, roteiro: [6], etapas: [] },
  ];
  const p = planoDaBaixa({ pecas: [...pecas(), ...extra], alvo: { ids: [1, 2, 3, 4, 5, 6, 7, 8] }, precisaDe, ctx: CTX, ateSetor: m.id });
  const de = (id) => p.baixar.find((b) => b.peca === id);
  const st = (b) => b.etapas.map((e) => `${CTX.nome.get(e.setor)}${e.criar ? '+' : ''}${e.inicio ? '' : '(já começada)'}`);
  assert.deepEqual(st(de(1)), ['Corte Perfil+', 'Corte Tecido RL+', 'Montagem+']);
  assert.deepEqual(st(de(2)), ['Montagem+']);
  assert.deepEqual(st(de(3)), ['Montagem(já começada)']);
  assert.deepEqual(st(de(5)), ['Corte Tecido RL+', 'Montagem+']);
  assert.deepEqual(st(de(6)), ['Corte Perfil+', 'Corte Tecido RL+', 'Montagem+']);
  assert.ok(!p.baixar.some((b) => b.etapas.some((e) => [3, 4, 6].includes(e.setor))));
  assert.deepEqual(p.puladas.map((x) => `${x.peca}:${x.motivo}`).sort(), ['4:ja_embalada', '7:ja_montada', '8:sem_montagem']);
  assert.equal(p.etapas, 3 + 1 + 1 + 2 + 3);
  // a baixa da embalagem depois da da montagem: só o que falta (Fechamento → Embalagem)
  const depois = planoDaBaixa({ pecas: [extra[0]], alvo: { ids: [7] }, ctx: CTX });
  assert.deepEqual(depois.baixar[0].etapas.map((e) => e.setor), [3, 4]);
});

test('desfazer a baixa da MONTAGEM: a peça que seguiu adiante depois dela (fechamento, embalagem) fica como está', () => {
  const em = '2026-12-15 10:00:00-03';
  const d = { em, hoje: '2026-12-15', por: 9, ate: 'montagem', setor: 2, depois: [3, 4], pecas: [],
    etapas: [{ peca: 1, setor: 2, criada: true }, { peca: 2, setor: 2, criada: true }] };
  const minha = (peca) => ({ peca_id: peca, setor_id: 2, inicio_da_baixa: true, fim_da_baixa: true, inicio_por: 9, fim_por: 9, inicio_manual: true, fim_manual: true });
  const r = planoDoDesfazer(d, { etapas: [minha(1), minha(2)], pecas: [], seguiram: new Set([2]) });
  assert.deepEqual(r.apagar, [{ peca: 1, setor: 2 }]);
  assert.deepEqual(r.reabrir, []);
  assert.deepEqual(r.ficaram, [{ peca: 2, setor: 2, motivo: 'a peça seguiu adiante depois da baixa' }]);
});

test('baixa por PARTE: o caminho de cada peça até a Embalagem — as etapas que faltam fechadas junto; a já embalada é pulada', () => {
  const p = planoDaBaixa({ pecas: pecas(), alvo: { ids: [1, 2, 3, 4, 5, 6] }, precisaDe, ctx: CTX });
  const de = (id) => p.baixar.find((b) => b.peca === id);
  const st = (b) => b.etapas.map((e) => `${CTX.nome.get(e.setor)}${e.criar ? '+' : ''}${e.inicio ? '' : '(já começada)'}`);
  // sem nada: os 2 cortes + Montagem → Fechamento → Embalagem, todas criadas (início e fim)
  assert.deepEqual(st(de(1)), ['Corte Perfil+', 'Corte Tecido RL+', 'Montagem+', 'Fechamento+', 'Embalagem+']);
  assert.equal(de(1).primeira, true); // a 1ª etapa da peça: o Compras dá a saída dos materiais
  // os cortes já com a baixa: só o que vem depois
  assert.deepEqual(st(de(2)), ['Montagem+', 'Fechamento+', 'Embalagem+']);
  assert.equal(de(2).primeira, false);
  // a Montagem começada na bipagem: só o fim dela (o início da bipagem fica), e o resto
  assert.deepEqual(st(de(3)), ['Montagem(já começada)', 'Fechamento+', 'Embalagem+']);
  // a troca de tela: sem o corte dos perfis
  assert.deepEqual(st(de(5)), ['Corte Tecido RL+', 'Montagem+', 'Fechamento+', 'Embalagem+']);
  // o roteiro de produção (só os cortes): a premissa — nunca a célula da PH50
  assert.deepEqual(st(de(6)), ['Corte Perfil+', 'Corte Tecido RL+', 'Montagem+', 'Fechamento+', 'Embalagem+']);
  assert.ok(!p.baixar.some((b) => b.etapas.some((e) => e.setor === 6)));
  // a já embalada fica como está
  assert.equal(de(4), undefined);
  assert.deepEqual(p.puladas, [{ peca: 4, etiqueta: 'PP11-2', motivo: 'ja_embalada' }]);
  // o resumo por setor
  assert.deepEqual(p.por_setor.map((x) => `${x.setor}:${x.etapas}/${x.inicios}`), ['Corte Perfil:2/2', 'Corte Tecido RL:3/3', 'Montagem:5/4', 'Fechamento:5/5', 'Embalagem:5/5']);
  assert.equal(p.etapas, 5 + 3 + 3 + 4 + 5);
});

test('baixa por ETIQUETA: maiúsculas/minúsculas iguais; de outro pedido, desconhecida e repetida são puladas com o motivo', () => {
  const outros = new Map([['PP99-1', 'PED-2026/0099']]);
  const p = planoDaBaixa({ pecas: pecas(), alvo: { etiquetas: ['PP13-1', 'PP99-1', 'XX-1', 'PP11-2'], repetidas: ['PP13-1'] }, outros, precisaDe, ctx: CTX });
  assert.deepEqual(p.baixar.map((b) => b.peca), [6]);
  assert.deepEqual(p.puladas.map((x) => `${x.etiqueta}:${x.motivo}`), ['PP99-1:outro_pedido', 'XX-1:desconhecida', 'PP13-1:repetida', 'PP11-2:ja_embalada']);
  assert.equal(p.puladas[0].pedido, 'PED-2026/0099');
  // peça (id) que não é deste pedido
  assert.deepEqual(planoDaBaixa({ pecas: pecas(), alvo: { ids: [777] }, ctx: CTX }).puladas, [{ peca: 777, motivo: 'fora_do_pedido' }]);
  // repetir a baixa (todas já embaladas): nada a fazer
  const ja = pecas().map((x) => ({ ...x, conclusao: '2026-12-15' }));
  const r = planoDaBaixa({ pecas: ja, alvo: { ids: [1, 2, 3] }, ctx: CTX });
  assert.deepEqual([r.baixar.length, r.etapas, r.puladas.length], [0, 0, 3]);
});

test('desfazer: apaga a etapa que a baixa CRIOU, devolve o fim da começada na bipagem (o início fica), reabre a peça — e nada mais', () => {
  const detalhe = {
    em: '2026-12-15 17:00:00.123456-03', hoje: '2026-12-15', por: 1,
    etapas: [
      { peca: 1, setor: 2, criada: true },
      { peca: 3, setor: 2, criada: false, inicio_antes: T, inicio_por_antes: 7, inicio_manual_antes: false, fim_por_antes: null, fim_manual_antes: false },
      { peca: 8, setor: 3, criada: false, inicio_antes: null, inicio_por_antes: null, inicio_manual_antes: false, fim_por_antes: null, fim_manual_antes: false },
      { peca: 9, setor: 4, criada: true },
    ],
    pecas: [{ id: 1, item: 10 }, { id: 3, item: 11 }, { id: 9, item: 14 }],
  };
  const agora = {
    etapas: [
      { peca_id: 1, setor_id: 2, inicio_da_baixa: true, fim_da_baixa: true, inicio_por: 1, fim_por: 1, inicio_manual: true, fim_manual: true },
      // a começada na bipagem (início de outro usuário): só o fim volta
      { peca_id: 3, setor_id: 2, inicio_da_baixa: false, fim_da_baixa: true, inicio_por: 7, fim_por: 1, inicio_manual: false, fim_manual: true },
      // a que estava sem início nem fim: os dois voltam
      { peca_id: 8, setor_id: 3, inicio_da_baixa: true, fim_da_baixa: true, inicio_por: 1, fim_por: 1, inicio_manual: true, fim_manual: true },
      // MUDOU depois da baixa (outra baixa, a bipagem): fica
      { peca_id: 9, setor_id: 4, inicio_da_baixa: true, fim_da_baixa: false, inicio_por: 1, fim_por: 2, inicio_manual: true, fim_manual: false },
    ],
    pecas: [{ id: 1, conclusao: '2026-12-15', concluida_por: 1 }, { id: 3, conclusao: '2026-12-15', concluida_por: 1 }, { id: 9, conclusao: null, concluida_por: null }],
  };
  const d = planoDoDesfazer(detalhe, agora);
  assert.deepEqual(d.apagar, [{ peca: 1, setor: 2 }]);
  assert.deepEqual(d.restaurar.map((x) => `${x.peca}:${x.setor}:${x.inicio ? 'volta início' : 'início fica'}`), ['3:2:início fica', '8:3:volta início']);
  assert.deepEqual(d.reabrir, [1, 3]);
  assert.deepEqual(d.ficaram.map((x) => `${x.peca}:${x.setor || ''}:${x.motivo}`), ['9:4:a etapa mudou depois da baixa', '9::a peça já foi reaberta']);
  // a etapa que não existe mais (apagada por outra coisa) e a peça com a baixa de OUTRO usuário ficam
  const outro = planoDoDesfazer({ ...detalhe, etapas: [{ peca: 1, setor: 2, criada: true }], pecas: [{ id: 1, item: 10 }] },
    { etapas: [], pecas: [{ id: 1, conclusao: '2026-12-15', concluida_por: 2 }] });
  assert.deepEqual([outro.apagar.length, outro.restaurar.length, outro.reabrir.length], [0, 0, 0]);
  assert.deepEqual(outro.ficaram.map((x) => x.motivo), ['a etapa não existe mais', 'a baixa da peça mudou depois']);
});

// a TELA (pcp/public): o diálogo da baixa da embalagem e a coluna "O que falta" da Visão geral — o arquivo da página é lido como texto
test('tela: o módulo da baixa da embalagem é carregado antes da página, a Visão geral põe o botão, a coluna "O que falta" e o total', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'pcp', 'public');
  const html = fs.readFileSync(path.join(raiz, 'producao.html'), 'utf8');
  const iEmb = html.indexOf('assets/js/producao-embalagem.js?v='); const iPag = html.indexOf('assets/js/producao.js?v=');
  assert.ok(iEmb > 0 && iEmb < iPag, 'producao-embalagem.js antes de producao.js (a página chama PCPEmbalagem.ligar)');
  const mod = fs.readFileSync(path.join(raiz, 'assets', 'js', 'producao-embalagem.js'), 'utf8');
  assert.match(mod, /window\.PCPEmbalagem = \{ ligar, painel, botaoDaParte \}/);
  assert.match(mod, /pcp\/pedido\/producao\/baixa-embalagem/);
  assert.match(mod, /simular: true/);
  assert.match(mod, /\/desfazer`/);
  // o diálogo nunca vai ao papel
  assert.match(mod, /el\.className = 'emb-fundo no-print'/);
  // cada <div>/<table> aberto no HTML montado é fechado
  for (const tag of ['div', 'table']) assert.equal((mod.match(new RegExp(`<${tag}\\b`, 'g')) || []).length, (mod.match(new RegExp(`</${tag}>`, 'g')) || []).length, `<${tag}> do diálogo`);
  const pag = fs.readFileSync(path.join(raiz, 'assets', 'js', 'producao.js'), 'utf8');
  assert.match(pag, /window\.PCPEmbalagem\.ligar\(/);
  assert.match(pag, /<th class="c-falta">O que falta<\/th>/);
  assert.match(pag, /\$\{colunaFalta\(p\.parte\)\}/);
  assert.match(pag, /\$\{faltaDoPedido\(\)\}/);
  assert.match(pag, /\$\{avisoDoRoteiro\(\)\}/);
  assert.match(pag, /window\.PCPEmbalagem\.botaoDaParte\(parte\)/);
  // a permissão da tela é a do servidor: quem edita a fila ou a bipagem
  assert.match(pag, /estado\.podeEmbalagem = estado\.podeFila \|\| .*permissoes\.bipagem === 'editar'/);
});
