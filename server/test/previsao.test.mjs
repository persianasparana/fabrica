// 15/12/2026 (2026.12.15b) — PREVISÃO DE CONCLUSÃO rodada a rodada (`src/previsao.js`): dias úteis no fuso da fábrica, o ritmo de
// cada setor (cadastro › mediana observada › nenhum), o fluxo com o tecido e os perfis em paralelo, a montagem esperando o corte da
// parte, a data real do que já foi feito e a entrega prometida (no prazo × atrasa N dias úteis).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diaNoFuso, ehDiaUtil, primeiroDiaUtil, enesimoDiaUtil, diasUteisEntre, mediana, ritmoObservado, ritmoDoSetor,
  fluxoDoPedido, unidadesDoLote, preverConclusao,
} from '../src/previsao.js';

const SEG_SEX = [1, 2, 3, 4, 5];

test('dias úteis: o dia de hoje no fuso da fábrica, fim de semana, n-ésimo dia útil e a contagem entre duas datas', () => {
  // 02:30 UTC de 15/12 ainda é 14/12 em São Paulo (UTC−3)
  assert.equal(diaNoFuso(new Date('2026-12-15T02:30:00Z')), '2026-12-14');
  assert.equal(diaNoFuso(new Date('2026-12-15T03:30:00Z')), '2026-12-15');
  assert.equal(ehDiaUtil('2026-12-19', SEG_SEX), false); // sábado
  assert.equal(ehDiaUtil('2026-12-19', [1, 2, 3, 4, 5, 6]), true); // a fábrica que trabalha no sábado
  assert.equal(primeiroDiaUtil('2026-12-19', SEG_SEX), '2026-12-21');
  assert.equal(enesimoDiaUtil('2026-12-18', 1, SEG_SEX), '2026-12-18');
  assert.equal(enesimoDiaUtil('2026-12-18', 2, SEG_SEX), '2026-12-21');
  assert.equal(enesimoDiaUtil('2026-12-18', 2, [1, 2, 3, 4, 5, 6]), '2026-12-19');
  assert.equal(diasUteisEntre('2026-12-16', '2026-12-21', SEG_SEX), 3); // 17, 18 e 21
  assert.equal(diasUteisEntre('2026-12-21', '2026-12-16', SEG_SEX), 0);
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([]), null);
});

test('ritmo observado: a MEDIANA dos últimos 10 dias úteis com atividade — o pico não infla, fim de semana e hoje não entram', () => {
  const porDia = [
    { dia: '2026-11-27', n: 99 }, // o 11º dia útil com atividade: fica de fora
    ...['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((dia, i) => ({ dia, n: 20 + i })),
    { dia: '2026-12-11', n: 400 }, // um dia fora do comum (a baixa em massa que passou pela bipagem): a mediana segura
    { dia: '2026-12-12', n: 50 },  // sábado: não é dia útil
    { dia: '2026-12-15', n: 3 },   // hoje: o dia ainda não acabou
  ];
  const r = ritmoObservado(porDia, { diasUteis: SEG_SEX, hoje: '2026-12-15' });
  assert.equal(r.dias, 10);
  assert.equal(r.de, '2026-11-30');
  assert.equal(r.ate, '2026-12-11');
  assert.equal(r.pecas_dia, 24.5); // 20…28 e 400 → os do meio: 24 e 25
  // a média seria 61,6 — o pico de 400 sozinho dobraria o ritmo
  assert.ok(r.pecas_dia < 30);
  assert.equal(ritmoObservado([], { diasUteis: SEG_SEX }), null);
});

test('ritmo do setor: a capacidade cadastrada vence; sem ela, o observado; sem os dois, nenhum (a data não sai)', () => {
  const porDia = [{ dia: '2026-12-10', n: 30 }, { dia: '2026-12-11', n: 34 }];
  assert.deepEqual(ritmoDoSetor({ capacidade: '45', porDia, diasUteis: SEG_SEX, hoje: '2026-12-15' }), { pecas_dia: 45, origem: 'cadastro' });
  const o = ritmoDoSetor({ capacidade: null, porDia, diasUteis: SEG_SEX, hoje: '2026-12-15' });
  assert.equal(o.origem, 'observado');
  assert.equal(o.pecas_dia, 32);
  assert.deepEqual(ritmoDoSetor({ capacidade: 0, porDia: [], diasUteis: SEG_SEX, hoje: '2026-12-15' }), { pecas_dia: null, origem: null });
});

const SETORES = [
  { id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true },
  { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true },
  { id: 2, nome: 'Montagem', ordem: 20, ordem_corte: false },
  { id: 3, nome: 'Fechamento', ordem: 30, ordem_corte: false },
  { id: 4, nome: 'Embalagem', ordem: 40, ordem_corte: false },
  { id: 6, nome: 'PH50', ordem: 60, ordem_corte: true },
];

test('fluxo: depois do corte, o CAMINHO das peças até a Embalagem; roteiro sem a Embalagem = SUPÕE os setores da fábrica que não são de corte', () => {
  // (15/12/2026, 2ª parte) o fluxo é o caminho de CADA peça (`caminho-producao.js`) — não muda quando a peça é bipada (ou recebe a
  // baixa da embalagem) num setor de depois do corte: antes, uma etapa na Montagem tirava o "suposto" e as peças de roteiro só com os
  // cortes sumiam da Montagem, do Fechamento e da Embalagem
  const f = fluxoDoPedido(SETORES, [{ roteiro: [] }, { roteiro: [] }], []); // sem Estrutura ligada ao item: sem roteiro
  assert.deepEqual(f.depois.map((s) => s.nome), ['Montagem', 'Fechamento', 'Embalagem']);
  assert.equal(f.suposto, false);
  assert.deepEqual(f.corte.map((s) => `${s.nome}:${s.corta}`), ['Corte Perfil:perfis', 'Corte Tecido RL:tecido', 'PH50:tudo']);
  const g = fluxoDoPedido(SETORES, [{ roteiro: [5, 1] }], []); // o roteiro das Estruturas só tem os setores de corte (o caso da produção)
  assert.deepEqual(g.depois.map((s) => s.nome), ['Montagem', 'Fechamento', 'Embalagem']);
  assert.equal(g.suposto, true);
  // o roteiro COM a Embalagem vale como está (aqui sem o Fechamento)
  const h = fluxoDoPedido(SETORES, [{ roteiro: [5, 1, 2, 4] }], []);
  assert.deepEqual(h.depois.map((s) => s.nome), ['Montagem', 'Embalagem']);
  assert.equal(h.suposto, false);
});

const unidade = (chave, partes, o = {}) => ({ chave, rotulo: chave, rodada: null, partes, falta: {}, tem: {}, real: {}, depende: {}, pecas: 0, embaladas: 0, pronta_real: null, ...o });
const FLUXO = { corte: [{ id: 1, nome: 'Corte Tecido RL', corta: 'tecido' }, { id: 5, nome: 'Corte Perfil', corta: 'perfis' }], depois: [{ id: 2, nome: 'Montagem' }, { id: 4, nome: 'Embalagem' }] };

test('previsão: tecido e perfis em paralelo; a montagem da parte espera o corte DELA; cada setor na ordem das rodadas', () => {
  // ritmos: tecido 10/dia, perfis 20/dia, montagem 10/dia, embalagem 40/dia — a partir de segunda 14/12
  const ritmos = { 1: { pecas_dia: 10 }, 5: { pecas_dia: 20 }, 2: { pecas_dia: 10 }, 4: { pecas_dia: 40 } };
  const u1 = unidade('r1', ['PARTE 1'], { falta: { 1: 15, 5: 20, 2: 20, 4: 20 }, tem: { 1: 15, 5: 20, 2: 20, 4: 20 }, depende: { 1: new Set(['r1']), 5: new Set(['r1']) }, pecas: 20 });
  const u2 = unidade('r2', ['PARTE 2'], { falta: { 1: 10, 5: 10, 2: 10, 4: 10 }, tem: { 1: 10, 5: 10, 2: 10, 4: 10 }, depende: { 1: new Set(['r2']), 5: new Set(['r2']) }, pecas: 10 });
  const p = preverConclusao({ unidades: [u1, u2], fluxo: FLUXO, ritmos, hoje: '2026-12-14', diasUteis: SEG_SEX, entrega: '2026-12-17' });
  const [a, b] = p.linhas;
  // rodada 1: tecido 15/10 = 1,5 dia → ter 15; perfis 20/20 = 1 dia → seg 14 (paralelos, cada um na sua fila)
  assert.equal(a.tecido.data, '2026-12-15');
  assert.equal(a.perfis.data, '2026-12-14');
  // a montagem começa quando o corte da parte termina (1,5) → +2 dias = 3,5 → qui 17; embalagem +0,5 = 4,0 → qui 17
  assert.deepEqual(a.setores.map((s) => s.data), ['2026-12-17', '2026-12-17']);
  assert.equal(a.pronta.data, '2026-12-17');
  assert.deepEqual(a.entrega, { data: '2026-12-17', situacao: 'no_prazo', dias: 0 });
  // rodada 2: tecido 1,5 + 1 = 2,5 → qua 16; perfis 1 + 0,5 = 1,5 → ter 15
  assert.equal(b.tecido.data, '2026-12-16');
  assert.equal(b.perfis.data, '2026-12-15');
  // a montagem da 2: max(fim da montagem da 1 = 3,5; corte da 2 = 2,5) + 1 = 4,5 → sex 18; embalagem max(4,0; 4,5) + 0,25 = 4,75 → sex 18
  assert.deepEqual(b.setores.map((s) => s.data), ['2026-12-18', '2026-12-18']);
  assert.deepEqual(b.entrega, { data: '2026-12-17', situacao: 'atrasa', dias: 1 });
});

test('previsão: o que já foi feito sai com a data REAL; a parte já cortada não espera o corte das outras rodadas', () => {
  const ritmos = { 1: { pecas_dia: 10 }, 5: { pecas_dia: 10 }, 2: { pecas_dia: 10 }, 4: { pecas_dia: 10 } };
  // "Já cortadas": o corte das peças dela já foi feito (data real 12/12), falta montar 10
  const ja = unidade('ja', ['PARTE 1'], { tem: { 1: 10, 5: 10, 2: 10, 4: 10 }, falta: { 2: 10, 4: 10 }, real: { 1: '2026-12-11', 5: '2026-12-12' }, pecas: 10 });
  const r1 = unidade('r1', ['PARTE 2'], { tem: { 1: 50, 5: 50, 2: 50, 4: 50 }, falta: { 1: 50, 5: 50, 2: 50, 4: 50 }, depende: { 1: new Set(['r1']), 5: new Set(['r1']) }, pecas: 50 });
  const p = preverConclusao({ unidades: [ja, r1], fluxo: FLUXO, ritmos, hoje: '2026-12-14', diasUteis: SEG_SEX, entrega: '2026-12-31' });
  const [a, b] = p.linhas;
  assert.deepEqual([a.tecido.feito, a.tecido.data, a.perfis.feito, a.perfis.data], [true, '2026-12-11', true, '2026-12-12']);
  assert.deepEqual(a.setores.map((s) => s.data), ['2026-12-14', '2026-12-15']); // montagem 1 dia (seg), embalagem 1 dia (ter)
  // a rodada 1 corta 5 dias (até sex 18) e só então monta
  assert.equal(b.tecido.data, '2026-12-18');
  assert.equal(b.setores[0].data, '2026-12-25'); // 5 + 5 = 10 dias úteis → sex 25 (feriado não conta)
  // tudo pronto e embalado: a data real da embalagem
  const feita = unidade('ja', ['PARTE 1'], { tem: { 1: 2, 5: 2, 2: 2, 4: 2 }, real: { 1: '2026-12-01', 5: '2026-12-01', 2: '2026-12-02', 4: '2026-12-03' }, pecas: 2, embaladas: 2, pronta_real: '2026-12-03' });
  const q = preverConclusao({ unidades: [feita], fluxo: FLUXO, ritmos, hoje: '2026-12-14', diasUteis: SEG_SEX, entrega: '2026-12-04' });
  assert.deepEqual(q.linhas[0].pronta, { data: '2026-12-03', feito: true, sem_ritmo: false });
  assert.deepEqual(q.linhas[0].entrega, { data: '2026-12-04', situacao: 'no_prazo', dias: 1 });
});

test('previsão: setor SEM ritmo — a data dele e as que dependem dele não saem (nunca um número inventado)', () => {
  const ritmos = { 1: { pecas_dia: 10 }, 5: { pecas_dia: null }, 2: { pecas_dia: 10 }, 4: { pecas_dia: 10 } };
  const u = unidade('r1', ['PARTE 1'], { tem: { 1: 10, 5: 10, 2: 10, 4: 10 }, falta: { 1: 10, 5: 10, 2: 10, 4: 10 }, depende: { 1: new Set(['r1']), 5: new Set(['r1']) }, pecas: 10 });
  const p = preverConclusao({ unidades: [u], fluxo: FLUXO, ritmos, hoje: '2026-12-14', diasUteis: SEG_SEX, entrega: '2026-12-31' });
  const a = p.linhas[0];
  assert.equal(a.tecido.data, '2026-12-14');
  assert.deepEqual([a.perfis.data, a.perfis.sem_ritmo], [null, true]);
  assert.ok(a.setores.every((s) => s.data === null && s.sem_ritmo));
  assert.deepEqual([a.pronta.data, a.pronta.sem_ritmo], [null, true]);
  assert.deepEqual(a.entrega, { data: '2026-12-31', situacao: null, dias: null });
});

test('unidades do lote: as partes já cortadas primeiro, as rodadas do papel; o corte pela rodada do rolo e da barra; o fluxo suposto', () => {
  const doc = {
    sequencia: 'partes',
    rodadas: [
      { n: 1, numero: null, parte: 'PARTE 1', tecido: [], perfis: [], fora_do_plano: 0, libera: [] },
      { n: 2, numero: 1, parte: 'PARTE 2', tecido: [{ rolos: [2] }], perfis: [{ perfil: 'Tubo', barras: [2] }], fora_do_plano: 0, libera: ['PARTE 2'] },
    ],
    partes: [
      { parte: 'PARTE 1', rodada: 1, cortada_na_rodada: null, comodos: [{ comodo: 'Sala', pecas: [1] }] },
      { parte: 'PARTE 2', rodada: 2, cortada_na_rodada: 2, comodos: [{ comodo: 'Quarto', pecas: [2, 3] }] },
    ],
    pecas: [
      { id: 1, parte: 'PARTE 1', tecido: { rolo_m: 3, rolo_n: 1, rodada: 1, travado: true }, cortes: [{ cm: 100, perfil: 'Tubo' }] },
      { id: 2, parte: 'PARTE 2', tecido: { rolo_m: 3, rolo_n: 2, rodada: 2 }, cortes: [{ cm: 100, perfil: 'Tubo' }] },
      { id: 3, parte: 'PARTE 2', tecido: { rolo_m: 3, rolo_n: 2, rodada: 2 }, cortes: [{ cm: 90, perfil: 'Tubo' }] },
    ],
    tecido: [], perfis: [{ perfil: 'Tubo', barras: [{ n: 1, rodada: 1, travada: true, cortes: [{ id: 1 }] }, { n: 2, rodada: 2, cortes: [{ id: 2 }, { id: 3 }] }] }],
  };
  const fim = (sid, quando, manual = false) => ({ setor_id: sid, inicio: quando, fim: quando, fim_manual: manual });
  const fila = [
    { id: 1, conclusao: null, roteiro: [5, 1], etapas: [fim(5, '2026-12-11T15:00:00Z'), fim(1, '2026-12-12T15:00:00Z', true)] },
    { id: 2, conclusao: null, roteiro: [5, 1], etapas: [fim(5, '2026-12-14T15:00:00Z')] }, // os perfis já foram; falta o tecido
    { id: 3, conclusao: null, roteiro: [5, 1], etapas: [] },
  ];
  const fluxo = fluxoDoPedido(SETORES, fila, []);
  assert.equal(fluxo.suposto, true);
  const { unidades, modo } = unidadesDoLote({ doc, fila, setores: SETORES, setoresCorte: [] });
  assert.equal(modo, 'rodadas');
  assert.deepEqual(unidades.map((u) => `${u.chave}:${u.rotulo}:${u.partes.join('+')}`), ['ja:Já cortadas:PARTE 1', 'r2:Rodada 1:PARTE 2']);
  const [ja, r2] = unidades;
  // a parte já cortada: o corte feito fica na linha dela, com a data real (a baixa do tecido de 12/12 conta: é a data registrada),
  // e falta a montagem/fechamento/embalagem (o fluxo suposto)
  assert.deepEqual(ja.real, { 5: '2026-12-11', 1: '2026-12-12' });
  assert.deepEqual([ja.falta[5], ja.falta[1]], [undefined, undefined]);
  assert.deepEqual([ja.falta[2], ja.falta[3], ja.falta[4]], [1, 1, 1]);
  // a rodada 1 do papel: o tecido das peças 2 e 3 e os perfis da 3 (a 2 já tem), e a montagem da PARTE 2
  assert.deepEqual([r2.falta[1], r2.falta[5], r2.tem[5]], [2, 1, 2]);
  assert.deepEqual([r2.falta[2], r2.pecas], [2, 2]);
  assert.deepEqual([...r2.depende[1]], ['r2']);
});

test('contagens do que falta (2ª parte): por parte, por rodada e no total — as MESMAS etapas da previsão; a baixa da embalagem conta', () => {
  const doc = {
    sequencia: 'partes',
    rodadas: [
      { n: 1, numero: 1, parte: 'PARTE 1', tecido: [{ rolos: [1] }], perfis: [{ perfil: 'Tubo', barras: [1] }], fora_do_plano: 0, libera: ['PARTE 1'] },
      { n: 2, numero: 2, parte: 'PARTE 2', tecido: [{ rolos: [2] }], perfis: [{ perfil: 'Tubo', barras: [2] }], fora_do_plano: 0, libera: ['PARTE 2'] },
    ],
    partes: [
      { parte: 'PARTE 1', rodada: 1, cortada_na_rodada: 1, comodos: [{ comodo: 'Sala', pecas: [1, 2] }] },
      { parte: 'PARTE 2', rodada: 2, cortada_na_rodada: 2, comodos: [{ comodo: 'Quarto', pecas: [3, 4] }] },
    ],
    pecas: [
      { id: 1, parte: 'PARTE 1', tecido: { rolo_m: 3, rolo_n: 1, rodada: 1 }, cortes: [{ cm: 100, perfil: 'Tubo' }] },
      { id: 2, parte: 'PARTE 1', tecido: { rolo_m: 3, rolo_n: 1, rodada: 1 }, cortes: [{ cm: 100, perfil: 'Tubo' }] },
      { id: 3, parte: 'PARTE 2', tecido: { rolo_m: 3, rolo_n: 2, rodada: 2 }, cortes: [{ cm: 90, perfil: 'Tubo' }] },
      { id: 4, parte: 'PARTE 2', tecido: { rolo_m: 3, rolo_n: 2, rodada: 2 }, cortes: [] }, // troca de tela: só o tecido
    ],
    tecido: [], perfis: [{ perfil: 'Tubo', barras: [{ n: 1, rodada: 1, cortes: [{ id: 1 }, { id: 2 }] }, { n: 2, rodada: 2, cortes: [{ id: 3 }] }] }],
  };
  const fim = (sid, manual = false) => ({ setor_id: sid, inicio: '2026-12-15T15:00:00Z', fim: '2026-12-15T15:00:00Z', inicio_manual: manual, fim_manual: manual });
  const fila = [
    // a peça 1 recebeu a BAIXA DA EMBALAGEM (as etapas à mão e a conclusão) — com o roteiro de produção (só os cortes)
    { id: 1, conclusao: '2026-12-15', roteiro: [5, 1], etapas: [fim(5), fim(1, true), fim(2, true), fim(3, true), fim(4, true)] },
    { id: 2, conclusao: null, roteiro: [5, 1], etapas: [fim(5)] },
    { id: 3, conclusao: null, roteiro: [5, 1], etapas: [] },
    { id: 4, conclusao: null, roteiro: [5, 1], etapas: [] },
  ];
  const fluxo = fluxoDoPedido(SETORES, fila, []);
  // a etapa na Montagem/Fechamento/Embalagem da peça 1 NÃO tira as outras peças desses setores (antes da 2ª parte, tirava)
  assert.deepEqual(fluxo.depois.map((s) => s.nome), ['Montagem', 'Fechamento', 'Embalagem']);
  const { contagens: c, unidades } = unidadesDoLote({ doc, fila, setores: SETORES, setoresCorte: [] });
  assert.deepEqual(c.etapas.map((e) => e.chave), ['tecido', 'perfis', 's2', 's3', 's4']);
  assert.equal(c.etapas.find((e) => e.chave === 's4').embalagem, true);
  assert.deepEqual(c.total, { pecas: 4, falta: { tecido: 3, perfis: 1, s2: 3, s3: 3, s4: 3 }, tem: { tecido: 4, perfis: 3, s2: 4, s3: 4, s4: 4 } });
  assert.deepEqual(c.partes.map((p) => [p.parte, p.pecas, p.falta]), [
    ['PARTE 1', 2, { tecido: 1, perfis: 0, s2: 1, s3: 1, s4: 1 }],
    ['PARTE 2', 2, { tecido: 2, perfis: 1, s2: 2, s3: 2, s4: 2 }],
  ]);
  // por rodada: o corte na rodada do rolo / da barra, o depois na rodada que libera a parte — as linhas da previsão
  assert.deepEqual(c.rodadas.map((r) => [r.rotulo, r.falta]), [
    ['Rodada 1', { tecido: 1, perfis: 0, s2: 1, s3: 1, s4: 1 }],
    ['Rodada 2', { tecido: 2, perfis: 1, s2: 2, s3: 2, s4: 2 }],
  ]);
  // as unidades da previsão contam as mesmas peças nos setores de depois do corte
  assert.deepEqual(unidades.map((u) => [u.falta[2], u.tem[2], u.falta[4], u.tem[4]]), [[1, 2, 1, 2], [2, 2, 2, 2]]);
  // o somatório das partes = o total
  for (const e of c.etapas) assert.equal(c.partes.reduce((n, p) => n + p.falta[e.chave], 0), c.total.falta[e.chave]);
  // a EMBALAGEM bipada (fim no setor) SEM a baixa da peça — o status do setor que não é "final", como no cadastro de produção:
  // a montagem e o fechamento contam como feitos, a embalagem ainda FALTA (é a coluna "Embaladas": a baixa da peça)
  const fila2 = fila.map((p) => (p.id === 2 ? { ...p, etapas: [fim(5), fim(1), fim(2), fim(3), fim(4)] } : p));
  const c2 = unidadesDoLote({ doc, fila: fila2, setores: SETORES, setoresCorte: [] }).contagens;
  assert.deepEqual(c2.partes[0].falta, { tecido: 0, perfis: 0, s2: 0, s3: 0, s4: 1 });
});
