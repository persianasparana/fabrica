/**
 * 12/12/2026 — OS LIMITES POR PERFIL (decisão do cliente: "sim quero um limite de sobra por perfil, preciso dessa lista dos perfis
 * nos parâmetros para definir a sobra mínima de cada um além da porcentagem de perda tolerável"). A sobra mínima do perfil vale no
 * lugar da geral; a perda tolerável é o TETO da perda do perfil (a ponta, a serra e os retalhos — o que não volta ao estoque): acima
 * dele, o perfil sai da arrumação especial (casado com o tecido, a ordem para a serra, a mesma sequência) e volta ao encaixe de
 * MENOR PERDA, e o documento diz por quê. Sem banco, sem rede: o pedido sintético do 2026/1453 (partes, cômodos, 4 perfis).
 * (revisão de 14/12) a menor perda é medida como o teto mede (o % do papel); os cenários com perda levam margens de produção
 * (ponta da barra e serra) e as verificações não dependem de "se o cenário der" — cada um afirma as condições dele; a perda é
 * comparada com a conta da PÁGINA (`contaDasBarras` de pcp/public/assets/js/producao.js, lida do arquivo).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { producaoCfg, PRODUCAO_CFG_PADRAO, limitesDosPerfis, conferirLimitesDosPerfis, juntarLimitesDosPerfis } from '../src/estrutura-peca.js';
import { montarProducao, travadoDoPlano, perdaDasBarras, perfisParaOsLimites, encaixarBarras } from '../src/producao.js';
import { retratoDoPlano, diferencasDoPlano, linhasPlanejadas, compararConsumo } from '../src/plano-emitido.js';
import { custoDoPedido } from '../src/custo-real.js';

const SETORES = [{ id: 1, nome: 'Corte Perfil', ordem: 10, ordem_corte: true }, { id: 3, nome: 'Corte Tecido RL', ordem: 15, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20 }];
const PERFIS = [['Bandô Vision', -0.6], ['Base Duo', -2.8], ['Rolete Base Duo', -3.2], ['Tubo 32mm', -2.8]];

/**
 * o pedido: `nPartes` partes, cômodos de 2 a 8 peças da mesma medida, espalhados pelos rolos de 3,00 m (2 peças por faixa);
 * `folgas` = as margens de produção que o Núcleo devolve na lista de materiais (ponta da barra, serra) — sem elas a perda é zero
 */
function pedido({ nPartes = 4, comodosPorParte = 6, semente = 7, folgas = null } = {}) {
  let s = semente; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const LARGURAS = [70, 98, 104, 118, 120.5, 123.2, 126, 131.4, 145];
  const itens = []; const pecas = []; const comodos = [];
  let idItem = 10; let idPeca = 100;
  for (let pa = 1; pa <= nPartes; pa += 1) {
    for (let c = 0; c < comodosPorParte; c += 1) {
      const n = 2 + Math.floor(rnd() * 7);
      const L = LARGURAS[Math.floor(rnd() * LARGURAS.length)];
      const H = 150 + Math.floor(rnd() * 150);
      const it = { id: idItem, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', grupo_pedido: `PARTE ${pa}`, ambiente: `Sala ${pa}.${c}`, qnt: n };
      itens.push(it);
      const ps = [];
      for (let k = 1; k <= n; k += 1) { const p = { id: idPeca, item_id: idItem, numero: k, cod_barras: `PP${idItem}-${k}`, largura: L, altura: H, conclusao: null, gaveta_id: null }; pecas.push(p); ps.push(p); idPeca += 1; }
      comodos.push({ parte: `PARTE ${pa}`, comodo: it.ambiente, item: idItem, L, H, pecas: ps });
      idItem += 1;
    }
  }
  const plano = { ambientes: [...new Set(itens.map((i) => i.grupo_pedido))].map((a) => ({
    ambiente: a,
    pecas: pecas.filter((p) => itens.find((i) => i.id === p.item_id).grupo_pedido === a).map((p) => ({
      peca_id: p.id, produto_nome: 'Rolô Soft Sheer 32mm', variante: 'soft_sheer', tubo_efetivo: 32, modo: 'manual',
      plano: { nome: 'Soft Sheer', linhas: [
        ...PERFIS.map(([comp, d]) => ({ comp, medida: Math.round((p.largura + d) * 10) / 10, base: 'L', delta: d })),
        { comp: 'Tecido largura', medida: p.largura - 3, base: 'L', delta: -3 },
        { comp: 'Tecido altura', medida: 2 * p.altura + 30, base: '2H', delta: 30 },
      ] }, aviso: null,
    })),
  })) };
  const ordem = comodos.map((c, i) => ({ c, k: rnd() + i * 0.01 })).sort((a, b) => a.k - b.k).map((x) => x.c);
  const rolos = []; let atual = null;
  for (const c of ordem) {
    const faixa = (2 * c.H + 30) / 100;
    const nFaixas = Math.ceil(c.pecas.length / 2);
    if (!atual || atual.metros + faixa * nFaixas > 49.5) { atual = { n: rolos.length + 1, metros: 0, shelves: [] }; rolos.push(atual); }
    for (let f = 0; f < nFaixas; f += 1) {
      atual.metros += faixa;
      atual.shelves.push({ comprimento: faixa, bobina: atual.n, pecas: c.pecas.slice(f * 2, f * 2 + 2).map((p) => ({ ref: `${p.item_id}:${p.id}`, largura: (p.largura - 3) / 100, altura: faixa, rotacionado: false, ambiente: c.parte, comodo: c.comodo })) });
    }
  }
  const comprimento = rolos.reduce((s2, r) => s2 + r.metros, 0);
  const lista = { habilitado: true, avisos: [], data: {
    pecas: pecas.map((p) => ({ ref: `${p.item_id}:${p.id}`, ok: true, colecao: 'SHEER X', cor: 'OFF', largura_rolo: 3, tecido_m: (2 * p.altura + 30) / 100, materiais: [] })),
    perfis: PERFIS.map(([comp]) => ({ componente: comp, barra_m: 6, barra_origem: 'padrao', barras: null })),
    plano_tecido: [{
      pedido: 'PED-X', colecao: 'SHEER X', cor: 'OFF', pecas: pecas.length,
      ambientes: comodos.map((c) => ({ ambiente: c.comodo, largura_rolo: 3, pecas: c.pecas.length, origem: 'peca', blocos: [c.parte] })),
      ambientes_parecidos: [],
      larguras: [{ largura_rolo: 3, tecido_sku: 't3', comprimento, pecas: pecas.length, ambientes: comodos.map((c) => c.comodo), metros_bobina: 50, metros_bobina_origem: 'padrao', bobinas: rolos.length, ponta_m: 0 }],
      rolos: [{ largura_rolo: 3, comprimento, metros_bobina: 50, metros_bobina_origem: 'padrao', bobinas: rolos.map((r) => ({ n: r.n, faixas: r.shelves.length, metros: r.metros, ponta: 50 - r.metros })), shelves: rolos.flatMap((r) => r.shelves) }],
      fora_do_rolo: [],
    }],
    ...(folgas ? { parametros: { folgas_producao: folgas } } : {}),
  } };
  return { itens, pecas, plano, lista };
}

const P = pedido();
const montar = (extra = {}, Q = P) => montarProducao({ pedido: 'PED-X', itens: Q.itens, pecas: Q.pecas, plano: Q.plano, lista: Q.lista, setores: SETORES, porPartes: true, ...extra });
const cfg = (o = {}) => producaoCfg({ consumo: { sobra_minima: { perfil_cm: 50 } }, ...o });
const perfil = (d, nome) => d.perfis.find((x) => x.perfil === nome);
const cortesDe = (x) => JSON.stringify(x.barras.map((b) => b.cortes.map((c) => [c.id, c.cm])));
/**
 * A CONTA DO PAPEL, a da página (Corte dos perfis e Visão geral): `decimos`, `contaDasBarras`, `somaDasContas` e `perdaPct` lidos
 * de pcp/public/assets/js/producao.js — mudou lá, este teste confere com o servidor (`perdaDasBarras`) de novo
 */
const PAGINA = fs.readFileSync(new URL('../../pcp/public/assets/js/producao.js', import.meta.url), 'utf8');
const linhaDaPagina = (inicio) => { const i = PAGINA.indexOf(inicio); assert.ok(i >= 0, `a página não tem mais «${inicio}»`); return PAGINA.slice(i, PAGINA.indexOf('\n', i)); };
function funcaoDaPagina(inicio) {
  const i = PAGINA.indexOf(inicio); assert.ok(i >= 0, `a página não tem mais «${inicio}»`);
  let n = 0;
  for (let j = PAGINA.indexOf('{', i); j < PAGINA.length; j += 1) {
    if (PAGINA[j] === '{') n += 1;
    else if (PAGINA[j] === '}' && (n -= 1) === 0) return PAGINA.slice(i, j + 1);
  }
  throw new Error(`não fechou «${inicio}»`);
}
// eslint-disable-next-line no-new-func
const PAPEL = new Function(`${linhaDaPagina('const decimos = ')}\n${funcaoDaPagina('function contaDasBarras(')}\n${linhaDaPagina('const somaDasContas = ')}\n${linhaDaPagina('const perdaPct = ')}\nreturn { contaDasBarras, somaDasContas, perdaPct };`)();
const LIMITES_ZERO = Object.fromEntries(['bando vision', 'base duo', 'rolete base duo', 'tubo 32mm'].map((k) => [k, { perda_max_pct: 0 }]));
const MARGENS = { barra_ponta_cm: 3, serra_mm: 4 };
const docsDoAviso = (d, nome) => { const a = d.avisos.find((x) => (x.texto || x).startsWith(`PERDA DO PERFIL «${nome}»`)); return a ? a.docs : null; };

/** a perda do papel, conta independente: barras × barra − o que vai nos cortes − as sobras que voltam ao estoque (décimos de cm) */
function perdaDoPapel(x) {
  const d = (v) => Math.round((Number(v) || 0) * 10);
  const total = x.barras.length * Math.round(Number(x.barra_m) * 1000);
  const cortado = x.barras.reduce((s, b) => s + b.cortes.reduce((t, c) => t + d(c.cm_na_barra != null ? c.cm_na_barra : c.cm), 0), 0);
  const volta = x.barras.reduce((s, b) => s + (b.retalho ? 0 : d(b.sobra_cm)), 0);
  return { perda_d: total - cortado - volta, pct: Math.round(((total - cortado - volta) / total) * 1000) / 10 };
}

test('limites por perfil: o cadastro — saneia, confere (422 com o campo) e junta só os perfis mexidos', () => {
  assert.deepEqual(PRODUCAO_CFG_PADRAO.perfis_limites, {});
  assert.deepEqual(producaoCfg({}).perfis_limites, {});
  const l = limitesDosPerfis({ 'Bandô Vision': { nome: 'Bandô Vision', sobra_minima_cm: '80', perda_max_pct: '2,5' }, Tubo: { sobra_minima_cm: '' }, Lixo: 'x' });
  assert.deepEqual(l, { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 80, perda_max_pct: 2.5 } }, 'chave sem acento/caixa; os dois vazios = sem limite');
  assert.equal(conferirLimitesDosPerfis({ 'Bandô Vision': { sobra_minima_cm: 'abc' } }).campo, 'perfis_limites.bando vision.sobra_minima_cm');
  assert.equal(conferirLimitesDosPerfis({ 'bando vision': { perda_max_pct: 101 } }).campo, 'perfis_limites.bando vision.perda_max_pct');
  assert.equal(conferirLimitesDosPerfis({ 'bando vision': { sobra_minima_cm: 601 } }).campo, 'perfis_limites.bando vision.sobra_minima_cm');
  assert.equal(conferirLimitesDosPerfis([]).campo, 'perfis_limites');
  assert.equal(conferirLimitesDosPerfis({ 'bando vision': null, 'tubo 32mm': { sobra_minima_cm: '', perda_max_pct: '3,5' } }), null, 'null tira; vazio vale');
  const atuais = { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 80, perda_max_pct: null }, 'base duo': { nome: 'Base Duo', sobra_minima_cm: null, perda_max_pct: 2 } };
  assert.deepEqual(juntarLimitesDosPerfis(atuais, { 'bando vision': null, 'Tubo 32mm': { perda_max_pct: 3 } }), {
    'base duo': { nome: 'Base Duo', sobra_minima_cm: null, perda_max_pct: 2 }, 'tubo 32mm': { nome: 'Tubo 32mm', sobra_minima_cm: null, perda_max_pct: 3 },
  }, 'só os perfis enviados mudam');
  assert.deepEqual(juntarLimitesDosPerfis(atuais, { 'base duo': { sobra_minima_cm: '', perda_max_pct: '' } }), { 'bando vision': atuais['bando vision'] }, 'os dois vazios tiram o perfil');
  // (revisão de 14/12) o teto aceita até 2 casas decimais e fica COMO FOI DIGITADO (2,55 não vira 2,6); 3 casas = 422 com o campo
  for (const ok of ['2,5', '2,50', 2.5, '1,3', 0.1, '0', 100, '2,55', 2.05, '0,01']) assert.equal(conferirLimitesDosPerfis({ 'tubo 32mm': { perda_max_pct: ok } }), null, String(ok));
  const casas = conferirLimitesDosPerfis({ 'tubo 32mm': { nome: 'Tubo 32mm', perda_max_pct: '2,555' } });
  assert.equal(casas.campo, 'perfis_limites.tubo 32mm.perda_max_pct');
  assert.match(casas.mensagem, /no máximo 2 casas decimais/);
  assert.equal(conferirLimitesDosPerfis({ 'tubo 32mm': { perda_max_pct: 1.005 } }).campo, 'perfis_limites.tubo 32mm.perda_max_pct');
  assert.equal(conferirLimitesDosPerfis({ 'tubo 32mm': { sobra_minima_cm: '50,25' } }), null, 'a sobra mínima segue com as casas de sempre');
  assert.equal(limitesDosPerfis({ 'tubo 32mm': { perda_max_pct: '2,55' } })['tubo 32mm'].perda_max_pct, 2.55, 'o teto de 2 casas fica como foi digitado');
  assert.equal(juntarLimitesDosPerfis({}, { 'tubo 32mm': { perda_max_pct: '2,55' } })['tubo 32mm'].perda_max_pct, 2.55);
  // um teto gravado à mão no banco com mais casas vale arredondado a 2 — as que o papel imprime
  assert.equal(limitesDosPerfis({ 'tubo 32mm': { perda_max_pct: 2.555 } })['tubo 32mm'].perda_max_pct, 2.56);
  assert.equal(limitesDosPerfis({ 'tubo 32mm': { perda_max_pct: 2.554 } })['tubo 32mm'].perda_max_pct, 2.55);
});

test('(revisão de 14/12) o teto com 2 casas sai no papel com as 2 — "acima do teto de 2,25%", nunca "2,3% — acima do teto de 2,3%"', () => {
  // o caso da revisão (14/12: Tubo casado com 2,6% e teto 2,55%); desde 15/12 cada rodada fecha as suas barras e o Tubo casado deste
  // pedido perde 2,3%: o teto 2,25% fica abaixo dela (a perda é comparada como o papel a imprime) e arredondado a 1 casa seria 2,3%
  const Q = P;
  const sem = montar({ cfg: cfg() }, Q);
  const t0 = perfil(sem, 'Tubo 32mm');
  const casado = perdaDasBarras(t0.barras, t0.barra_m, 50).pct_papel;
  assert.equal(casado, 2.3, 'o cenário: o Tubo casado com 2,3% de perda');
  const d = montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', perda_max_pct: '2,25' } } }) }, Q);
  const x = perfil(d, 'Tubo 32mm');
  assert.equal(x.limites.teto, 2.25, 'o teto como foi digitado');
  assert.ok(x.limites.motivo, 'acima do teto: o documento diz por quê');
  assert.match(x.limites.motivo, /acima do teto de 2,25%/);
  assert.doesNotMatch(x.limites.motivo, /teto de 2,3%/);
  // e o teto de 2 casas acima da perda: dentro — sem motivo, as mesmas barras do plano sem limite
  const folgado = perfil(montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', perda_max_pct: 2.35 } } }) }, Q), 'Tubo 32mm');
  assert.equal(folgado.limites.acima_do_teto, false);
  assert.equal(folgado.limites.motivo, null);
  assert.equal(cortesDe(folgado), cortesDe(t0));
  // a página imprime o teto com as casas dele (tetoBR) e a perda com 1 casa (pctBR)
  // eslint-disable-next-line no-new-func
  const F = new Function(`${linhaDaPagina('const pctBR = ')}\n${linhaDaPagina('const tetoBR = ')}\nreturn { pctBR, tetoBR };`)();
  assert.equal(F.tetoBR(2.55), '2,55');
  assert.equal(F.tetoBR(2), '2');
  assert.equal(F.tetoBR(1.7), '1,7');
  assert.equal(F.pctBR(2.55), '2,6', 'a perda (1 casa) segue como sempre');
  // a conferência do plano emitido diz o teto com as 2 casas
  const dif = diferencasDoPlano(retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', perda_max_pct: 2.35 } } }) }, Q)), retratoDoPlano(d));
  assert.ok(dif.itens.some((t) => /^Os limites do perfil Tubo 32mm mudaram: perda tolerável 2,35% → 2,25%/.test(t)), dif.itens.join(' | '));
});

test('a perda do perfil é a MESMA conta do papel — a contaDasBarras da PÁGINA (barras × barra − o cortado − as sobras que voltam)', () => {
  // com margens (a perda não é zero), sobra própria, teto e barras já cortadas: o servidor e a página dizem o mesmo número
  const Q = pedido({ semente: 1, nPartes: 3, comodosPorParte: 4, folgas: MARGENS });
  const d0 = montar({ cfg: cfg() }, Q);
  const retrato = retratoDoPlano(d0);
  const travado = travadoDoPlano(retrato, null, { tecido: { rodadas: [], pecas: [] }, perfis: { rodadas: [], pecas: [], barras: Object.fromEntries(retrato.perfis.map((x) => [x.perfil, [1, 2]])) } });
  const planos = [
    d0,
    montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { sobra_minima_cm: 90 }, 'bando vision': { perda_max_pct: 0 } } }) }, Q),
    montar({ cfg: cfg({ perfis_limites: { 'bando vision': { perda_max_pct: 0 } } }), travado }, Q),
    montar({ cfg: cfg() }),
  ];
  let comPerda = 0;
  for (const d of planos) {
    for (const x of d.perfis) {
      const p = perdaDasBarras(x.barras, x.barra_m, null);
      const k = PAPEL.contaDasBarras(x, x.barras);
      assert.equal(p.perda_d, k.perda_d, `${x.perfil}: a perda difere da página`);
      assert.equal(p.total_d, k.total_d, `${x.perfil}: o total difere da página`);
      assert.equal(p.pct_papel, PAPEL.perdaPct(k), `${x.perfil}: o % difere da página`);
      assert.equal(p.perda_d, perdaDoPapel(x).perda_d, `${x.perfil}: a perda difere da conta independente`);
      if (p.perda_d > 0) comPerda += 1;
      // o que o plano diz da perda do perfil (as barras a cortar) é a conta da página nessas barras
      if (x.limites) {
        const aCortar = x.barras.filter((b) => !b.travada);
        assert.equal(x.limites.perda, PAPEL.perdaPct(PAPEL.contaDasBarras(x, aCortar)), `${x.perfil}: limites.perda × a página`);
        assert.equal(x.limites.barras_a_cortar, aCortar.length);
      }
    }
    // o total do pedido (a soma das contas da página) = a soma do servidor
    const t = PAPEL.somaDasContas(d.perfis.map((x) => PAPEL.contaDasBarras(x, x.barras)));
    assert.equal(t.perda_d, d.perfis.reduce((s, x) => s + perdaDasBarras(x.barras, x.barra_m, null).perda_d, 0));
  }
  assert.ok(comPerda >= 4, `o cenário precisa de perda (deu ${comPerda} perfis com perda)`);
  assert.deepEqual(perdaDasBarras([], 6, 50), { barras: 0, total_d: 0, cortado_d: 0, guardar_d: 0, perda_d: 0, pct: 0, pct_papel: 0 });
});

test('teto: o perfil CASADO com o tecido acima do teto volta ao encaixe de MENOR PERDA — e o documento diz por quê', () => {
  const sem = montar({ cfg: cfg() });
  const bandoSem = perfil(sem, 'Bandô Vision');
  const perdaCasado = perdaDasBarras(bandoSem.barras, bandoSem.barra_m, 50).pct_papel;
  assert.ok(perdaCasado > 1, `o cenário precisa do bandô casado acima de 1% (deu ${perdaCasado}%)`);
  const d = montar({ cfg: cfg({ perfis_limites: { 'Bandô Vision': { nome: 'Bandô Vision', perda_max_pct: 1 } } }) });
  const b = perfil(d, 'Bandô Vision');
  assert.ok(b.limites, 'o perfil com limite traz os limites');
  assert.equal(b.limites.arrumacao, 'menor_perda');
  assert.equal(b.limites.arrumacao_especial, 'casado');
  assert.equal(b.limites.perda_especial, perdaCasado);
  assert.ok(b.limites.perda <= 1 && b.limites.perda < perdaCasado, `menor perda: ${b.limites.perda}%`);
  assert.equal(b.limites.perda, perdaDoPapel(b).pct, 'a perda dita é a do papel');
  assert.equal(b.limites.acima_do_teto, false);
  assert.match(b.limites.motivo, /Casado com o tecido, a perda seria de .* acima do teto de 1%: o perfil voltou ao encaixe de menor perda .* NÃO segue a ordem dos rolos do tecido/);
  assert.equal(b.limites.deixou, 'ordem_dos_rolos');
  // o encaixe de menor perda: sem a divisória dos rolos, fora da sequência
  assert.ok(b.barras.every((x) => !x.tecido), 'as barras do bandô não dizem mais o rolo do tecido');
  assert.ok(!b.guia_da_sequencia && !b.segue_sequencia, 'o perfil que voltou não "dá" nem "segue" a sequência');
  // no máximo as barras do melhor encaixe (FFD) — é ele ou ele sem retalho
  const ffd = encaixarBarras(sem.perfis.find((x) => x.perfil === 'Bandô Vision').barras.flatMap((x) => x.cortes).map((c) => ({ cm: c.cm, id: c.id })), 600, { serraCm: 0, pontaCm: 0 });
  assert.ok(b.n_barras <= ffd.n_barras, `${b.n_barras} barras × ${ffd.n_barras} do melhor encaixe`);
  // os outros perfis seguem casados (e iguais ao plano sem limite)
  for (const nome of ['Base Duo', 'Rolete Base Duo', 'Tubo 32mm']) {
    const x = perfil(d, nome);
    assert.ok(x.barras.every((y) => y.tecido), `${nome}: continua casado com o tecido`);
    assert.equal(cortesDe(x), cortesDe(perfil(sem, nome)), `${nome}: o teto do bandô não mexe nele`);
    assert.equal(x.limites, undefined, `${nome}: sem limite, sem a chave`);
  }
  // o aviso: também para a MONTAGEM (ela junta os cortes de cada peça pela ordem das barras)
  const av = d.avisos.find((a) => /^PERDA DO PERFIL «Bandô Vision»/.test(a.texto || a));
  assert.ok(av, 'o aviso da perda');
  assert.deepEqual(av.docs, ['partes', 'perfis', 'montagem']);
  assert.deepEqual(d.sequencia_dos_perfis.fora_pela_perda, ['Bandô Vision']);
  assert.equal(d.perfis_casados.barras, d.perfis.reduce((s, x) => s + x.n_barras, 0), 'as barras dos perfis casados contam o plano com o teto');
});

test('teto: DENTRO do teto nada muda — as mesmas barras, sem motivo, sem aviso', () => {
  const sem = montar({ cfg: cfg() });
  const d = montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 50 } } }) });
  for (const x of d.perfis) assert.equal(cortesDe(x), cortesDe(perfil(sem, x.perfil)), `${x.perfil}: mudou dentro do teto`);
  const b = perfil(d, 'Bandô Vision');
  assert.equal(b.limites.arrumacao, 'casado');
  assert.equal(b.limites.motivo, null);
  assert.equal(b.limites.acima_do_teto, false);
  assert.equal(b.guia_da_sequencia, perfil(sem, 'Bandô Vision').guia_da_sequencia);
  assert.ok(!d.avisos.some((a) => /^PERDA DO PERFIL/.test(a.texto || a)));
  assert.equal(d.sequencia_dos_perfis.fora_pela_perda, undefined);
});

test('(revisão de 14/12) o perfil só deixa a arrumação quando o encaixe de menor perda perde MENOS no % do teto — casado 1,9% × melhor encaixe', () => {
  // o caso da revisão (14/12: casado, 12 barras e 2,1%; o melhor encaixe, 11 barras e 2,2% — menos metros, mas % maior: a barra a
  // mais do casado volta quase toda ao estoque). Desde 15/12 cada rodada fecha as suas barras: casado, 13 barras e 1,9%; o melhor
  // encaixe, 11 barras e % maior. Com o teto de 1,8%, comparar METROS tiraria o perfil da ordem dos rolos e o deixaria mais longe do
  // teto; comparando o % ele fica casado e o documento avisa que nenhum encaixe perde menos
  const Q = pedido({ semente: 1, nPartes: 3, comodosPorParte: 4, folgas: { barra_ponta_cm: 10, serra_mm: 3 } });
  const sem = montar({ cfg: cfg() }, Q);
  const b0 = perfil(sem, 'Bandô Vision');
  assert.equal(perdaDasBarras(b0.barras, b0.barra_m, 50).pct_papel, 1.9, 'o cenário: casado com 1,9% de perda');
  const ffd = encaixarBarras(b0.barras.flatMap((x) => x.cortes).map((c) => ({ cm: c.cm, id: c.id })), 600, { serraCm: 0.3, pontaCm: 10 });
  assert.ok(ffd.n_barras < b0.n_barras, 'o cenário: o melhor encaixe tem menos barras');
  const d = montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 1.8 } } }) }, Q);
  const b = perfil(d, 'Bandô Vision');
  assert.equal(b.limites.arrumacao, 'casado', 'fica casado: o encaixe de menor perda não perde menos no % do teto');
  assert.equal(b.limites.acima_do_teto, true);
  assert.equal(b.limites.perda, 1.9);
  assert.equal(b.limites.deixou, undefined);
  assert.match(b.limites.motivo, /^A perda é de 1,9% — acima do teto de 1,8% — e nenhum encaixe deste perfil perde menos: ficou casado com o tecido\.$/);
  assert.equal(cortesDe(b), cortesDe(b0), 'as mesmas barras do plano sem limite');
  assert.ok(b.barras.every((x) => x.tecido), 'continua na ordem dos rolos');
  assert.deepEqual(docsDoAviso(d, 'Bandô Vision'), ['partes', 'perfis'], 'não saiu da ordem: a montagem não precisa do aviso');
  assert.equal(d.sequencia_dos_perfis.fora_pela_perda, undefined);
});

test('(revisão de 14/12) varredura: quem voltou ao encaixe de menor perda SEMPRE perde menos no % do teto; quem ficou acima, avisa', () => {
  const MODOS = [{}, { perfis_casados_com_tecido: false }, { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100 },
    { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100, perfis_evita_retalho: false, perfis_mesma_sequencia: false }];
  let voltaram = 0; let ficaram = 0;
  for (let semente = 1; semente <= 10; semente += 1) {
    for (const folgas of [MARGENS, { barra_ponta_cm: 10, serra_mm: 3 }]) {
      const Q = pedido({ semente, nPartes: 3, comodosPorParte: 4, folgas });
      for (const modo of MODOS) {
        const d = montar({ cfg: cfg({ ...modo, perfis_limites: LIMITES_ZERO }) }, Q);
        for (const x of d.perfis) {
          const l = x.limites;
          assert.ok(l, `${x.perfil}: o perfil com limite traz os limites`);
          if (l.arrumacao === 'menor_perda') {
            voltaram += 1;
            assert.ok(l.perda < l.perda_especial, `semente ${semente} ${JSON.stringify(modo)} ${x.perfil}: voltou com ${l.perda}% contra ${l.perda_especial}% da arrumação`);
          } else if (l.acima_do_teto) {
            ficaram += 1;
            assert.match(l.motivo, /nenhum encaixe deste perfil perde menos/, `${x.perfil}: ${l.motivo}`);
            assert.ok(docsDoAviso(d, x.perfil), `${x.perfil}: acima do teto sem aviso`);
          }
        }
      }
    }
  }
  assert.ok(voltaram > 20 && ficaram > 20, `a varredura precisa dos dois casos (voltaram ${voltaram}, ficaram ${ficaram})`);
});

test('sem limite nenhum o plano é o MESMO — a chave vazia, ausente, ou com limite de um perfil que o pedido não tem', () => {
  const a = JSON.stringify(montar({ cfg: cfg() }));
  const semChave = cfg(); delete semChave.perfis_limites;
  assert.equal(JSON.stringify(montar({ cfg: semChave })), a);
  assert.equal(JSON.stringify(montar({ cfg: cfg({ perfis_limites: {} }) })), a);
  assert.equal(JSON.stringify(montar({ cfg: cfg({ perfis_limites: { 'trilho plus': { nome: 'Trilho Plus', sobra_minima_cm: 90, perda_max_pct: 0 } } }) })), a, 'limite de um perfil fora do pedido não mexe em nada');
  // e nas outras arrumações (sequência, serra, cada um no seu melhor encaixe)
  for (const o of [{ perfis_casados_com_tecido: false }, { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100 }, { perfis_mesma_sequencia: false, perfis_casados_com_tecido: false }]) {
    assert.equal(JSON.stringify(montar({ cfg: cfg({ ...o, perfis_limites: { 'trilho plus': { perda_max_pct: 0 } } }) })), JSON.stringify(montar({ cfg: cfg(o) })), JSON.stringify(o));
  }
});

test('sequência: o PERFIL-GUIA acima do teto passa ao encaixe de menor perda e os outros seguem a ordem dele nesse encaixe', () => {
  const base = { perfis_casados_com_tecido: false, perfis_evita_retalho: false, perfis_serra: false };
  const lim = { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 100, perda_max_pct: 1 } };
  const d = montar({ cfg: cfg({ ...base, perfis_limites: lim }) });
  const g = perfil(d, 'Bandô Vision');
  assert.equal(g.guia_da_sequencia, true, 'continua dando a sequência');
  assert.equal(g.limites.arrumacao, 'menor_perda');
  assert.equal(g.limites.guia_refeita, true);
  assert.ok(g.limites.perda <= 1 && g.limites.perda < g.limites.perda_especial);
  assert.match(g.limites.motivo, /Como perfil-guia da sequência/);
  const ordem = (x) => { const v = []; const s = new Set(); for (const b of x.barras) for (const c of b.cortes) if (!s.has(c.id)) { s.add(c.id); v.push(Number(c.id)); } return v; };
  for (const x of d.perfis.filter((y) => !y.guia_da_sequencia)) {
    assert.equal(x.segue_sequencia, 'Bandô Vision');
    const o = ordem(x);
    assert.deepEqual(o, ordem(g).filter((id) => o.includes(id)), `${x.perfil}: fora da sequência da guia`);
  }
  assert.equal(d.sequencia_dos_perfis.fora_pela_perda, undefined, 'a guia refeita não saiu da sequência');
  // a guia refeita não avisa a montagem (a sequência continua valendo)
  const av = d.avisos.find((a) => /^PERDA DO PERFIL «Bandô Vision»/.test(a.texto || a));
  assert.deepEqual(av.docs, ['partes', 'perfis']);
});

test('ordem para a serra PELA MEDIDA com o perfil-guia: o perfil acima do teto deixa a ordem COMUM — avisa a montagem; a conta é com o mesmo teto', () => {
  const Q = pedido({ semente: 1, nPartes: 3, comodosPorParte: 4, folgas: MARGENS });
  const base = { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100 };
  const sem = montar({ cfg: cfg(base) }, Q);
  assert.equal(sem.serra_dos_perfis.modo, 'medida', 'o cenário: a ordem de medida');
  assert.ok(sem.sequencia_dos_perfis.guia, 'o cenário: com o perfil-guia (todos os perfis na mesma ordem de medida)');
  const lim = { 'base duo': { perda_max_pct: 0 } };
  const d = montar({ cfg: cfg({ ...base, perfis_limites: lim }) }, Q);
  const x = perfil(d, 'Base Duo');
  assert.equal(x.limites.arrumacao, 'menor_perda');
  assert.equal(x.limites.arrumacao_especial, 'serra');
  assert.equal(x.limites.deixou, 'ordem_de_medida');
  assert.ok(x.limites.perda < x.limites.perda_especial);
  assert.match(x.limites.motivo, /^Na ordem para a serra, a perda seria de .* NÃO segue a ordem de medida dos outros perfis/);
  assert.ok(!x.segue_sequencia && !x.guia_da_sequencia, 'fora da sequência');
  // a montagem junta os cortes de cada peça pela ordem de medida comum: o aviso vai a ela (antes só casado/sequência iam)
  assert.deepEqual(docsDoAviso(d, 'Base Duo'), ['partes', 'perfis', 'montagem']);
  assert.deepEqual(d.sequencia_dos_perfis.fora_pela_perda, ['Base Duo']);
  const sr = d.serra_dos_perfis;
  assert.equal(sr.modo, 'medida');
  assert.deepEqual(sr.fora_pela_perda, ['Base Duo']);
  assert.equal(sr.na_ordem, 3);
  assert.equal(sr.barras, d.perfis.reduce((s2, y) => s2 + y.n_barras, 0), 'as barras da serra contam o plano com o teto');
  assert.equal(sr.trocas, d.perfis.reduce((s2, y) => s2 + y.trocas_de_medida, 0));
  // "custou" e "seriam" comparam com o plano SEM a ordem para a serra e com o MESMO teto
  const semSerra = montar({ cfg: cfg({ ...base, perfis_serra: false, perfis_limites: lim }) }, Q);
  assert.equal(sr.barras_sem_com_teto, semSerra.perfis.reduce((s2, y) => s2 + y.n_barras, 0));
  assert.equal(sr.trocas_sem_com_teto, semSerra.perfis.reduce((s2, y) => s2 + y.trocas_de_medida, 0));
  // os números da ESCOLHA do modo (antes do teto) ficam como eram
  for (const k of ['barras_sem', 'trocas_sem', 'barras_pela_medida', 'limite_pct']) assert.equal(sr[k], sem.serra_dos_perfis[k], k);
});

test('ordem para a serra PELA MEDIDA sem a mesma sequência: o papel diz "todos os perfis cortam nessa ordem" — quem sai avisa a montagem', () => {
  const Q = pedido({ semente: 1, nPartes: 3, comodosPorParte: 4, folgas: MARGENS });
  const base = { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100, perfis_mesma_sequencia: false };
  const sem = montar({ cfg: cfg(base) }, Q);
  assert.equal(sem.serra_dos_perfis.modo, 'medida', 'o cenário: a ordem de medida');
  assert.equal(sem.sequencia_dos_perfis.guia, null, 'o cenário: sem o perfil-guia');
  const d = montar({ cfg: cfg({ ...base, perfis_limites: { 'base duo': { perda_max_pct: 0 } } }) }, Q);
  const x = perfil(d, 'Base Duo');
  assert.equal(x.limites.arrumacao, 'menor_perda');
  assert.equal(x.limites.deixou, 'ordem_de_medida');
  assert.match(x.limites.motivo, /NÃO segue a ordem de medida dos outros perfis/);
  assert.deepEqual(docsDoAviso(d, 'Base Duo'), ['partes', 'perfis', 'montagem']);
  assert.deepEqual(d.serra_dos_perfis.fora_pela_perda, ['Base Duo']);
  assert.equal(d.serra_dos_perfis.na_ordem, 3);
});

test('ordem para a serra: acima do teto sem encaixe que perca MENOS — fica na ordem de medida, avisa só o corte', () => {
  const Q = pedido({ semente: 2, nPartes: 3, comodosPorParte: 4, folgas: MARGENS });
  const base = { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100 };
  const sem = montar({ cfg: cfg(base) }, Q);
  assert.equal(sem.serra_dos_perfis.modo, 'medida', 'o cenário: a ordem de medida');
  const d = montar({ cfg: cfg({ ...base, perfis_limites: { 'base duo': { perda_max_pct: 0 } } }) }, Q);
  const x = perfil(d, 'Base Duo');
  assert.equal(x.limites.arrumacao, 'serra');
  assert.equal(x.limites.acima_do_teto, true);
  assert.match(x.limites.motivo, /nenhum encaixe deste perfil perde menos: ficou na ordem para a serra\.$/);
  assert.equal(cortesDe(x), cortesDe(perfil(sem, 'Base Duo')));
  assert.deepEqual(docsDoAviso(d, 'Base Duo'), ['partes', 'perfis']);
  assert.equal(d.serra_dos_perfis.fora_pela_perda, undefined);
});

test('ordem para a serra REORDENADA: os perfis que saem pelo teto são ditos; nenhum na ordem = a ordem para a serra não vale', () => {
  const Q = pedido({ semente: 52, nPartes: 3, comodosPorParte: 4, folgas: { barra_ponta_cm: 10, serra_mm: 3 } });
  const base = { perfis_casados_com_tecido: false, perfis_serra: true, perfis_serra_limite_pct: 100, perfis_evita_retalho: false, perfis_mesma_sequencia: false };
  const sem = montar({ cfg: cfg(base) }, Q);
  assert.equal(sem.serra_dos_perfis.modo, 'reordenar', 'o cenário: as barras de menor consumo reordenadas para a serra');
  // um perfil sai: a exceção é dele; os outros três seguem ordenados para a serra
  const um = montar({ cfg: cfg({ ...base, perfis_limites: { 'bando vision': { perda_max_pct: 0 } } }) }, Q);
  assert.deepEqual(um.serra_dos_perfis.fora_pela_perda, ['Bandô Vision']);
  assert.equal(um.serra_dos_perfis.na_ordem, 3);
  assert.equal(perfil(um, 'Bandô Vision').limites.deixou, 'ordem_para_a_serra');
  // (cada perfil na sua ordem — sem a mesma sequência não há ordem comum: o aviso fica no corte)
  assert.deepEqual(docsDoAviso(um, 'Bandô Vision'), ['partes', 'perfis']);
  // todos saem: a ordem para a serra NÃO vale neste plano (o documento não pode dizer "ordenadas para a serra")
  const todos = montar({ cfg: cfg({ ...base, perfis_limites: LIMITES_ZERO }) }, Q);
  const sr = todos.serra_dos_perfis;
  assert.equal(sr.na_ordem, 0);
  assert.deepEqual([...sr.fora_pela_perda].sort(), ['Bandô Vision', 'Base Duo', 'Rolete Base Duo', 'Tubo 32mm']);
  assert.ok(todos.perfis.every((y) => y.limites.deixou === 'ordem_para_a_serra'));
  // a comparação das trocas é com o mesmo teto: sem a ordem para a serra, os mesmos encaixes de menor perda
  const semSerra = montar({ cfg: cfg({ ...base, perfis_serra: false, perfis_limites: LIMITES_ZERO }) }, Q);
  assert.equal(sr.trocas_sem_com_teto, semSerra.perfis.reduce((s2, y) => s2 + y.trocas_de_medida, 0));
  assert.equal(sr.trocas, sr.trocas_sem_com_teto, 'nenhum perfil reordenado: as mesmas trocas do plano sem a ordem para a serra');
});

test('teto que nem o encaixe de menor perda alcança: fica o de menor perda e AVISA; sem arrumação especial, "nenhum encaixe perde menos"', () => {
  // casado: o bandô volta ao encaixe de menor perda (perde menos) e, com teto 0 e as margens, passa do teto mesmo assim
  // (15/12/2026 — com cada rodada fechando as suas barras, o pedido de 3 partes × 4 cômodos deixou de perder mais casado: o de
  // 4 partes × 6 cômodos é o cenário)
  const Q = pedido({ semente: 1, nPartes: 4, comodosPorParte: 6, folgas: MARGENS });
  const d = montar({ cfg: cfg({ perfis_limites: { 'bando vision': { perda_max_pct: 0 } } }) }, Q);
  const x = perfil(d, 'Bandô Vision');
  assert.ok(x.limites.perda > 0, 'o cenário: perda acima de zero');
  assert.equal(x.limites.arrumacao, 'menor_perda');
  assert.ok(x.limites.perda < x.limites.perda_especial);
  assert.equal(x.limites.acima_do_teto, true);
  assert.match(x.limites.motivo, /voltou ao encaixe de menor perda .*NÃO segue a ordem dos rolos do tecido\. Mesmo assim passa do teto: confira o teto ou as medidas deste perfil\.$/);
  assert.deepEqual(docsDoAviso(d, 'Bandô Vision'), ['partes', 'perfis', 'montagem']);
  // cada perfil no seu melhor encaixe (sem arrumação especial): o de menor perda é ele mesmo — fica e avisa
  const s2 = montar({ cfg: cfg({ perfis_mesma_sequencia: false, perfis_casados_com_tecido: false, perfis_serra: false, perfis_limites: { 'base duo': { perda_max_pct: 0 } } }) }, Q);
  const y = perfil(s2, 'Base Duo');
  assert.ok(y.limites.perda > 0, 'o cenário: perda acima de zero');
  assert.equal(y.limites.arrumacao, 'melhor_encaixe');
  assert.equal(y.limites.acima_do_teto, true);
  assert.match(y.limites.motivo, /nenhum encaixe deste perfil perde menos: ficou no melhor encaixe/);
  assert.deepEqual(docsDoAviso(s2, 'Base Duo'), ['partes', 'perfis']);
});

test('SOBRA MÍNIMA do perfil: muda o que volta ao estoque (e o retalho) só nele — e o custo real explica pela dele', () => {
  const sem = montar({ cfg: cfg() });
  const d = montar({ cfg: cfg({ perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', sobra_minima_cm: 100 } } }) });
  const t = perfil(d, 'Tubo 32mm');
  assert.equal(t.limites.sobra_minima_cm, 100);
  assert.equal(t.limites.sobra_minima_origem, 'perfil');
  assert.equal(t.limites.teto, null);
  assert.ok(t.barras.every((b) => b.retalho === (b.sobra_cm > 0 && b.sobra_cm < 100)), 'retalho pela sobra do perfil');
  const guardar = Math.round(t.barras.filter((b) => !(b.sobra_cm > 0 && b.sobra_cm < 100)).reduce((s, b) => s + b.sobra_cm, 0)) / 100;
  assert.equal(t.sobra_guardar_m, Math.round(guardar * 100) / 100);
  const t0 = perfil(sem, 'Tubo 32mm');
  assert.ok(t.retalho_m >= t0.retalho_m, 'com a sobra mínima maior, mais sobra vira retalho');
  // os outros perfis: pela sobra geral (50), como antes
  for (const nome of ['Bandô Vision', 'Base Duo', 'Rolete Base Duo']) {
    const x = perfil(d, nome);
    assert.ok(x.barras.every((b) => b.retalho === (b.sobra_cm > 0 && b.sobra_cm < 50)), `${nome}: pela sobra geral`);
    assert.equal(x.limites, undefined);
  }
  assert.deepEqual(d.retalho_dos_perfis.por_perfil, [{ perfil: 'Tubo 32mm', sobra_minima_cm: 100 }]);
  // o planejado × consumido e o custo real: a linha do perfil diz a sobra dele
  const linhas = linhasPlanejadas(retratoDoPlano(d), { nivel: 'pedido' });
  const lt = linhas.find((l) => l.etapa === 'perfis' && l.detalhe.perfil === 'Tubo 32mm');
  assert.equal(lt.detalhe.sobra_minima_cm, 100);
  assert.equal(linhas.find((l) => l.etapa === 'perfis' && l.detalhe.perfil === 'Base Duo').detalhe.sobra_minima_cm, undefined);
  const etapas = compararConsumo(linhas, [], cfg()).etapas;
  const custo = custoDoPedido({ etapas, plano: retratoDoPlano(d), precos: null, cfg: cfg() });
  const ct = custo.etapas.flatMap((e) => e.linhas).find((l) => l.etapa === 'perfis' && /Tubo 32mm/.test(l.descricao));
  assert.match(ct.perda_explica, /retalhos menores que 1,00 m, a sobra mínima deste perfil/);
  assert.equal(ct.sobra_volta, t.sobra_guardar_m);
  assert.deepEqual(custo.parametros.sobra_minima_por_perfil, [{ perfil: 'Tubo 32mm', sobra_minima_cm: 100 }]);
  const cb = custo.etapas.flatMap((e) => e.linhas).find((l) => l.etapa === 'perfis' && /Base Duo/.test(l.descricao));
  assert.match(cb.perda_explica, /retalhos menores que 0,50 m\)/);
});

test('sobra mínima só no perfil (a geral zerada): a arrumação sem retalho vale para ELE; os outros ficam como sempre', () => {
  const sem = montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 0 } } }) });
  const d = montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 0 } }, perfis_limites: { 'rolete base duo': { sobra_minima_cm: 60 } } }) });
  assert.equal(sem.retalho_dos_perfis.ligado, false);
  assert.equal(d.retalho_dos_perfis.ligado, true);
  assert.equal(d.retalho_dos_perfis.sobra_minima_cm, 0);
  assert.deepEqual(d.retalho_dos_perfis.por_perfil, [{ perfil: 'Rolete Base Duo', sobra_minima_cm: 60 }]);
  const r = perfil(d, 'Rolete Base Duo');
  assert.ok(r.barras.every((b) => b.retalho === (b.sobra_cm > 0 && b.sobra_cm < 60)));
  for (const x of d.perfis.filter((y) => y.perfil !== 'Rolete Base Duo')) assert.ok(x.barras.every((b) => !b.retalho), `${x.perfil}: sem sobra mínima, nada é retalho`);
});

test('barras JÁ CORTADAS: não mudam e não entram na conta do teto — o perfil volta ao encaixe de menor perda só nas barras a cortar', () => {
  // (15/12/2026 — o cenário passou ao pedido de 4 partes × 6 cômodos: com cada rodada fechando as suas barras, no de 3 × 4 o casado
  // já é o de menor perda)
  const Q = pedido({ semente: 1, nPartes: 4, comodosPorParte: 6, folgas: MARGENS });
  const d0 = montar({ cfg: cfg() }, Q);
  const retrato = retratoDoPlano(d0);
  const barras3 = Object.fromEntries(retrato.perfis.map((x) => [x.perfil, [1, 2, 3]]));
  const travado = travadoDoPlano(retrato, null, { tecido: { rodadas: [], pecas: [] }, perfis: { rodadas: [], pecas: [], barras: barras3 } });
  assert.ok(travado);
  const d = montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 0 } } }), travado }, Q);
  const b = perfil(d, 'Bandô Vision');
  const antes = retrato.perfis.find((y) => y.perfil === 'Bandô Vision');
  const trav = b.barras.filter((x) => x.travada);
  assert.equal(trav.length, 3);
  trav.forEach((x, i) => assert.deepEqual(x.cortes.map((c) => [c.id, c.cm]), antes.barras[i].cortes.map((c) => [c.id, c.cm]), `a barra travada ${i + 1} mudou`));
  assert.equal(b.limites.barras_a_cortar, b.n_barras - 3, 'a conta do teto é só das barras a cortar');
  const novas = b.barras.filter((x) => !x.travada);
  assert.equal(b.limites.perda, perdaDasBarras(novas, b.barra_m, 50).pct_papel);
  assert.equal(b.limites.arrumacao, 'menor_perda', 'o cenário: as barras a cortar voltam ao encaixe de menor perda');
  assert.ok(b.limites.perda < b.limites.perda_especial);
  assert.ok(novas.every((x) => !x.tecido), 'as barras novas no encaixe de menor perda (sem a divisória dos rolos)');
  assert.ok(trav.every((x) => x.travada === true));
  // nenhum corte travado sai de novo
  const k = (x) => `${x.id}|${x.cm}`;
  const travCortes = new Set(trav.flatMap((x) => x.cortes.map(k)));
  assert.equal(novas.flatMap((x) => x.cortes.map(k)).filter((c) => travCortes.has(c)).length, 0);
});

test('plano emitido: "os limites do perfil mudaram" só quando o plano DAQUELE perfil muda', () => {
  const sem = retratoDoPlano(montar({ cfg: cfg() }));
  // teto que tira o bandô da arrumação: o plano dele muda → diz os limites
  const com = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 1 } } }) }));
  const dif = diferencasDoPlano(sem, com);
  assert.ok(dif.itens.some((t) => /^Os limites do perfil Bandô Vision mudaram: perda tolerável sem teto → 1,0% \(agora no encaixe de menor perda\)\.$/.test(t)), dif.itens.join(' | '));
  // teto folgado: o plano é o mesmo → nada a dizer (não pede reemissão)
  const folgado = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 50 } } }) }));
  const d2 = diferencasDoPlano(sem, folgado);
  assert.ok(!d2.itens.some((t) => /limites do perfil/.test(t)), d2.itens.join(' | '));
  assert.equal(d2.iguais, true);
});

test('plano emitido: a sobra mínima PRÓPRIA que muda só o retalho (os mesmos cortes) é dita — o papel marca outras sobras', () => {
  // sem "evitar retalho" os cortes não dependem da sobra mínima: a sobra própria de 600 cm muda só quais sobras são retalho
  const Q = pedido({ semente: 1, nPartes: 3, comodosPorParte: 4 });
  const base = { perfis_evita_retalho: false };
  const sem = retratoDoPlano(montar({ cfg: cfg(base) }, Q));
  const com = retratoDoPlano(montar({ cfg: cfg({ ...base, perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', sobra_minima_cm: 600 } } }) }, Q));
  const a = perfil(sem, 'Tubo 32mm'); const b = perfil(com, 'Tubo 32mm');
  assert.equal(cortesDe(a), cortesDe(b), 'o cenário: os mesmos cortes');
  assert.notEqual(JSON.stringify(a.barras.map((x) => !!x.retalho)), JSON.stringify(b.barras.map((x) => !!x.retalho)), 'o cenário: outras sobras viram retalho');
  const d = diferencasDoPlano(sem, com);
  assert.deepEqual(d.itens, ['Os limites do perfil Tubo 32mm mudaram: sobra mínima 50,0 (a geral) → 600,0 cm.']);
  assert.equal(d.iguais, false);
  // e de volta: a sobra própria tirada
  assert.deepEqual(diferencasDoPlano(com, sem).itens, ['Os limites do perfil Tubo 32mm mudaram: sobra mínima 600,0 → 50,0 cm (a geral).']);
});

test('plano emitido: a sobra mínima GERAL que mudou não é dita como limite do perfil (revisão de 14/12)', () => {
  const Q = pedido();
  const lim = { 'tubo 32mm': { nome: 'Tubo 32mm', perda_max_pct: 50 } }; // só o teto (folgado): a sobra do Tubo é a geral
  const A = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: lim }) }, Q));
  const B = retratoDoPlano(montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 80 } }, perfis_limites: lim }) }, Q));
  assert.notEqual(JSON.stringify(perfil(A, 'Tubo 32mm').barras.map((x) => !!x.retalho)), JSON.stringify(perfil(B, 'Tubo 32mm').barras.map((x) => !!x.retalho)), 'o cenário: a sobra geral muda o retalho do Tubo');
  const d = diferencasDoPlano(A, B);
  assert.ok(!d.itens.some((t) => /^Os limites do perfil/.test(t)), d.itens.join(' | '));
  assert.ok(d.itens.includes('A sobra mínima geral dos perfis mudou: 50,0 → 80,0 cm (vale para os perfis sem sobra mínima própria).'), d.itens.join(' | '));
  // o teto mexido junto: a frase do perfil diz só o teto (o que é dele)
  const C = retratoDoPlano(montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 80 } }, perfis_limites: { 'tubo 32mm': { nome: 'Tubo 32mm', perda_max_pct: 40 } } }) }, Q));
  const d2 = diferencasDoPlano(A, C);
  assert.ok(d2.itens.includes('Os limites do perfil Tubo 32mm mudaram: perda tolerável 50,0% → 40,0%.'), d2.itens.join(' | '));
  // sem limite nenhum, a conferência é a de antes (a sobra geral não é dita)
  const A0 = retratoDoPlano(montar({ cfg: cfg() }, Q));
  const B0 = retratoDoPlano(montar({ cfg: producaoCfg({ consumo: { sobra_minima: { perfil_cm: 80 } } }) }, Q));
  assert.ok(!diferencasDoPlano(A0, B0).itens.some((t) => /sobra mínima/.test(t)));
});

test('plano emitido: o perfil que fica na arrumação mas passa a ficar ACIMA do teto — o papel muda o aviso: é dito', () => {
  const Q = pedido({ semente: 1, nPartes: 3, comodosPorParte: 4, folgas: { barra_ponta_cm: 10, serra_mm: 3 } });
  const sem = retratoDoPlano(montar({ cfg: cfg() }, Q));
  // (15/12/2026 — com cada rodada fechando as suas barras, o bandô casado deste pedido perde 1,9%: o teto é 1,8%)
  const com = retratoDoPlano(montar({ cfg: cfg({ perfis_limites: { 'bando vision': { nome: 'Bandô Vision', perda_max_pct: 1.8 } } }) }, Q));
  assert.equal(cortesDe(perfil(sem, 'Bandô Vision')), cortesDe(perfil(com, 'Bandô Vision')), 'o cenário: as mesmas barras');
  assert.equal(perfil(com, 'Bandô Vision').limites.acima_do_teto, true);
  const d = diferencasDoPlano(sem, com);
  assert.deepEqual(d.itens, ['Os limites do perfil Bandô Vision mudaram: perda tolerável sem teto → 1,8% (agora ACIMA do teto — o documento avisa).']);
  assert.equal(d.iguais, false);
});

test('a lista dos perfis para os Parâmetros: Estruturas, planos emitidos e limites gravados, com a perda do último plano', () => {
  const d = retratoDoPlano(montar({ cfg: cfg() }));
  const barras = new Map([['bando vision', new Map([[6, 30], [5.8, 2]])]]);
  const lista = perfisParaOsLimites({
    materiais: [{ material: 'Bandô Vision', estruturas: 3 }, { material: 'Trilho Plus', estruturas: 1 }],
    barras,
    planos: [{ pedido: 'PED-X', versao: 2, quando: '2026-12-12', perfis: d.perfis }, { pedido: 'PED-VELHO', versao: 1, quando: '2026-12-01', perfis: d.perfis.slice(0, 1).map((x) => ({ ...x, barras: [] })) }],
    limites: { 'bando vision': { nome: 'Bandô Vision', sobra_minima_cm: 80, perda_max_pct: null }, 'perfil antigo': { nome: 'Perfil Antigo', sobra_minima_cm: null, perda_max_pct: 2 } },
  });
  const by = new Map(lista.map((x) => [x.chave, x]));
  assert.equal(lista[0].material, 'Bandô Vision', 'os das Estruturas primeiro');
  assert.equal(by.get('bando vision').barra_m, 6, 'a barra mais usada no cadastro');
  assert.deepEqual(by.get('bando vision').barras_m, [5.8, 6]);
  assert.deepEqual(by.get('bando vision').limite, { sobra_minima_cm: 80, perda_max_pct: null });
  const bv = d.perfis.find((x) => x.perfil === 'Bandô Vision');
  assert.equal(by.get('bando vision').ultimo_plano.pedido, 'PED-X', 'o plano MAIS NOVO');
  assert.equal(by.get('bando vision').ultimo_plano.perda_pct, perdaDoPapel(bv).pct);
  assert.equal(by.get('trilho plus').ultimo_plano, null, 'perfil sem plano emitido');
  assert.equal(by.get('tubo 32mm').origem, 'plano', 'perfil só dos planos (sem Estrutura)');
  assert.equal(by.get('perfil antigo').origem, 'parametro');
  // o perfil separado por cor ("Bandô Vision — Branco") é o material "Bandô Vision"
  const porCor = perfisParaOsLimites({ materiais: [{ material: 'Bandô Vision', estruturas: 1 }], planos: [{ pedido: 'P', versao: 1, perfis: [{ ...bv, perfil: 'Bandô Vision — Branco' }, { ...bv, perfil: 'Bandô Vision — Preto' }] }] });
  assert.equal(porCor.length, 1);
  assert.equal(porCor[0].ultimo_plano.barras, bv.barras.length * 2, 'as cores do mesmo material somadas');
});
