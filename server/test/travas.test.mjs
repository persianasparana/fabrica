/**
 * O QUE JÁ FOI CORTADO e o REPLANEJAMENTO DO QUE FALTA (09/12/2026) — sem banco, sem rede.
 * Pedido do cliente com o PED-2026/0025: a rodada 1 já impressa e cortada não pode mudar; o replanejamento vale só para o
 * que ainda não foi cortado — nos perfis e no tecido (a manta que deu errado é refeita a partir dos rolos não cortados).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { montarProducao, encaixarNaSequencia, encaixarBarras } from '../src/producao.js';
import { sequenciasDoPlano } from '../src/sequencia-plano.js';
import { producaoCfg } from '../src/estrutura-peca.js';
import { DE_PARA_VARIANTE } from '../src/db.js';
import { retratoDoPlano, usoDoEstoqueNoPlano, diferencasDoPlano } from '../src/plano-emitido.js';
import {
  travasParaMarcar, prepararTravas, cortesRestantes, mesclarBarras, numerarLivres, partesDaEmenda, aplicarTravas,
  rolosParaReplanejar, reservasComCortado, chaveDaBarra, chaveDoRolo, chaveDaFaixa, chaveDoRefazer, avisoDoPlanoDoTecido,
  perfilDeAgoraDasCortadas,
} from '../src/travas.js';

const SEED = JSON.parse(fs.readFileSync(new URL('../data/estrutura-produtos.json', import.meta.url), 'utf8')).produtos;
const VARIANTE = new Map(DE_PARA_VARIANTE);
const ESTRUTURAS = SEED.map((p, i) => ({ id: i + 1, ...p, ativo: true, variantes_nucleo: VARIANTE.has(p.chave) ? [VARIANTE.get(p.chave)] : [] }));
const SETORES = [{ id: 1, nome: 'Corte', ordem: 10, ordem_corte: true }, { id: 2, nome: 'Montagem', ordem: 20, ordem_corte: false }];
const NUCLEO = {
  soft_sheer_bando: [['Bandô Vision', 'L', -0.6], ['Tubo 32mm', 'L', -2.8], ['Base Sheer', 'L', -2.8], ['Tubo rolete', 'L', -3.2], ['Tecido largura', 'L', -3], ['Tecido altura', '2H', 15]],
  soft_sheer_plus: [['Trilho Plus', 'L', -0.4], ['Tubo 32mm', 'L', -2.2], ['Base Duo', 'L', -2.2], ['Tubo rolete', 'L', -2.6], ['Tecido largura', 'L', -2.4], ['Tecido altura', '2H', 15]],
};
const linhas = (variante, L, H) => NUCLEO[variante].map(([comp, base, delta]) => ({ comp, medida: Math.round(((base === 'L' ? L : (base === '2H' ? 2 * H : H)) + delta) * 10) / 10, base, delta }));

/**
 * O plano do tecido como o Núcleo devolve: `rolos` = [{ metros, ids, estoque?: { id, codigo } }] (um rolo por item; uma
 * faixa por peça). `def` = as peças do pedido (para a medida da faixa).
 */
function planoTecido(def, rolos) {
  if (!rolos) return [];
  return [{
    pedido: 'PED-1', colecao: 'SHEER X', cor: 'OFF', pecas: rolos.reduce((s, r) => s + r.ids.length, 0), ambientes: [], ambientes_parecidos: [],
    larguras: [{ largura_rolo: 2.2, tecido_sku: 't1', comprimento: rolos.reduce((s, r) => s + r.metros, 0), pecas: rolos.reduce((s, r) => s + r.ids.length, 0), ambientes: [], metros_bobina: 30, metros_bobina_origem: 'cadastro', bobinas: rolos.length, ponta_m: 1 }],
    rolos: [{
      largura_rolo: 2.2, metros_bobina: 30, metros_bobina_origem: 'cadastro',
      bobinas: rolos.map((r, i) => ({ n: i + 1, faixas: r.ids.length, metros: r.metros, ponta: Math.round((30 - r.metros) * 100) / 100, ...(r.estoque ? { estoque: r.estoque, metros_rolo: 30 } : {}) })),
      shelves: rolos.flatMap((r, i) => r.ids.map((id) => {
        const p = def.find((x) => x.id === id);
        return { bobina: i + 1, comprimento: Math.round(((2 * p.A + 15) / 100) * 100) / 100, pecas: [{ ref: `${p.item}:${p.id}`, largura: (p.L + 2) / 100, altura: (2 * p.A + 15) / 100, ambiente: p.parte, ambiente_peca: p.comodo, rotacionado: false }] };
      })),
    }],
  }];
}

/** um pedido de teste: [{ id, item, parte, comodo, L, A, variante }] */
function pedido(def, { rolos = null, cfg = {} } = {}) {
  const itens = new Map();
  for (const p of def) {
    if (!itens.has(p.item)) itens.set(p.item, { id: p.item, produto: 'Cortina Rolô', colecao: 'SHEER X', cor_tecido: 'OFF', cor_perfil: 'Branco', acionamento: 'Manual', ambiente: p.comodo, grupo_pedido: p.parte, atributos: { acabamento: 'Com bandô' }, produto_id: null });
  }
  const pecas = def.map((p, i) => ({ id: p.id, item_id: p.item, numero: i + 1, cod_barras: `PP${p.item}-${p.id}`, largura: p.L, altura: p.A, medidas: null, conclusao: null, gaveta_id: null, etapas: [] }));
  const plano = { ambientes: [{ ambiente: 'x', pecas: def.map((p) => ({ peca_id: p.id, produto_nome: 'Rolô', variante: p.variante, tubo_efetivo: 32, modo: 'manual', plano: { nome: p.variante, linhas: linhas(p.variante, p.L, p.A) }, aviso: null })) }] };
  const lista = {
    data: {
      pecas: def.map((p) => ({ ref: `${p.item}:${p.id}`, ok: true, variante: p.variante, produto_sku: 'soft_sheer', modo: 'manual', so_tecido: false, tubo: 32, materiais: [] })),
      perfis: [],
      plano_tecido: planoTecido(def, rolos),
      parametros: { folgas_producao: { barra_ponta_cm: 5, serra_mm: 4 } },
    },
    avisos: [],
  };
  return { pedido: 'PED-1', itens: [...itens.values()], pecas, plano, lista, setores: SETORES, estruturas: ESTRUTURAS, cfg: producaoCfg(cfg) };
}

/** linhas de `pcp_producao_cortado` como o banco devolve (id, quando, por) */
let seq = 0;
const comoDoBanco = (linhas) => linhas.map((l) => ({ ...l, id: ++seq, versao: 1, quando: '2026-12-09 17:00', por_nome: 'PCP' }));

/** os cortes de um perfil num documento: [[peça, cm]] ordenado (sem os cortes a refazer das barras cortadas) */
const cortesDe = (d, perfil) => d.perfis.filter((x) => x.perfil === perfil).flatMap((x) => x.barras.flatMap((b) => b.cortes.filter((c) => !(b.cortada && c.refazer)).filter((c) => !c.emenda || c.emenda === 1).map((c) => [Number(c.id), Number(c.cm)]))).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

// 12 peças em 3 partes; larguras variadas para encher as barras de jeitos diferentes
const DEF = [];
for (let i = 1; i <= 12; i += 1) DEF.push({ id: i, item: 100 + i, parte: `PARTE ${1 + ((i - 1) % 3)}`, comodo: `Sala ${i}`, L: 70 + ((i * 41) % 170), A: 110 + ((i * 17) % 80), variante: i % 4 === 0 ? 'soft_sheer_plus' : 'soft_sheer_bando' });

test('chaves, partes da emenda e a numeração que não repete o número de um cortado', () => {
  assert.equal(chaveDaBarra('Bandô Vision', 7), 'b|bando vision|7');
  assert.equal(chaveDoRolo({ colecao: 'SHEER X', cor: 'Off' }, { largura_rolo: 2.2 }, { n: 3, estoque: { id: 41 } }), 'r|sheer x|off|2.200|e41');
  assert.equal(chaveDoRolo({ colecao: 'SHEER X', cor: 'Off' }, { largura_rolo: 2.2 }, { n: 3, a_comprar: true }), 'r|sheer x|off|2.200|n3');
  assert.equal(chaveDaFaixa({ colecao: 'SHEER X', cor: 'Off' }, { largura_rolo: 2.2 }, { n: 12 }), 'f|sheer x|off|2.200|12');
  assert.equal(chaveDoRefazer('tecido', 5), 't|5');
  assert.equal(chaveDoRefazer('perfis', 5, ' Bandô  Vision'), 'p|5|bando vision');
  assert.equal(partesDaEmenda(500, 595), 1);
  assert.equal(partesDaEmenda(595, 595), 1);
  assert.equal(partesDaEmenda(700, 595), 2);
  assert.equal(partesDaEmenda(1300, 595), 3);
  const itens = [{ n: 2, t: true }, { n: 9 }, { n: 5, t: true }, { n: 1 }, { n: 4 }];
  const mapa = numerarLivres(itens, (x) => x.t);
  assert.deepEqual(itens.filter((x) => !x.t).map((x) => mapa.get(x)), [1, 3, 4]);
  // as cortadas ficam com o número delas; as novas pegam os livres, e tudo sai na ordem da rodada e do número
  const m = mesclarBarras([{ n: 1, rodada: 1, cortes: [{ cm: 100, id: 1 }], perfil: 'X', util_cm: 595 }, { n: 2, rodada: 1, cortes: [{ cm: 90, id: 2 }] }],
    [{ n: 1, rodada: 2, cortes: [{ cm: 80, id: 3 }] }, { n: 2, rodada: 1, cortes: [{ cm: 70, id: 4 }] }]);
  assert.deepEqual(m.map((b) => [b.n, b.rodada, b.cortada === true]), [[1, 1, true], [2, 1, true], [4, 1, false], [3, 2, false]]);
  assert.equal('perfil' in m[0], false, 'a barra cortada sai sem os campos da foto');
});

test('cortesRestantes: cada corte da peça numa barra cortada cobre um corte dela; refazer, medida que mudou, emenda pela metade', () => {
  const trv = [
    { n: 1, util_cm: 595, cortes: [{ cm: 120, id: 1 }, { cm: 120, id: 1 }, { cm: 200, id: 2 }] },
    { n: 2, util_cm: 595, cortes: [{ cm: 700, cm_na_barra: 595, id: 5, emenda: 1 }, { cm: 150.4, id: 3 }] },
  ];
  // a peça 1 tem dois cortes cortados; a 2, um (com a medida de antes); a 3 foi para refazer; a 5 (emenda de 700) só a 1ª parte
  const cortes = [{ cm: 120, id: 1 }, { cm: 120, id: 1 }, { cm: 199.6, id: 2 }, { cm: 150.4, id: 3 }, { cm: 700, id: 5 }, { cm: 80, id: 6 }];
  const r = cortesRestantes(cortes, trv, { refazer: new Set([3]), utilCm: 595, perfil: 'Base' });
  assert.deepEqual(r.restantes.map((c) => [c.id, c.cm]).sort((a, b) => a[0] - b[0]), [[3, 150.4], [5, 700], [6, 80]]);
  assert.equal(r.travadas[1].cortes.find((c) => c.id === 3).refazer, true, 'o corte a refazer fica marcado na barra cortada');
  assert.ok(r.avisos.some((a) => /medida que o plano de agora mudou/.test(a) && /199,6/.test(a)));
  assert.ok(r.avisos.some((a) => /só em parte/.test(a)), 'a emenda cortada pela metade volta inteira e avisa');
  // a peça que saiu do pedido: o corte feito fica de sobra (aviso)
  const r2 = cortesRestantes([{ cm: 120, id: 1 }, { cm: 120, id: 1 }], trv.slice(0, 1), { utilCm: 595, perfil: 'Base' });
  assert.deepEqual(r2.restantes, []);
  assert.ok(r2.avisos.some((a) => /não tem mais/.test(a)));
  // a emenda inteira nas barras cortadas: coberta
  const r3 = cortesRestantes([{ cm: 700, id: 5 }], [{ n: 1, util_cm: 595, cortes: [{ cm: 700, id: 5, emenda: 1, cm_na_barra: 595 }] }, { n: 2, util_cm: 595, cortes: [{ cm: 700, id: 5, emenda: 2, cm_na_barra: 105 }] }], { utilCm: 595 });
  assert.deepEqual(r3.restantes, []);
});

test('encaixarNaSequencia: com fecharNaRodada false a barra aberta segue na rodada seguinte — nunca mais barras e o corte nunca depois', () => {
  const cortes = []; const blocos = [{ rodada: 1, ids: [] }, { rodada: 2, ids: [] }, { rodada: 3, ids: [] }];
  for (let i = 1; i <= 30; i += 1) { cortes.push({ cm: 60 + ((i * 53) % 230), id: i }); blocos[(i - 1) % 3].ids.push(i); }
  const fecha = encaixarNaSequencia(cortes, 600, { pontaCm: 5, serraCm: 0.4, blocos });
  const segue = encaixarNaSequencia(cortes, 600, { pontaCm: 5, serraCm: 0.4, blocos, fecharNaRodada: false });
  assert.ok(segue.n_barras <= fecha.n_barras);
  assert.ok(segue.n_barras < fecha.n_barras, 'neste pedido a barra que não fecha economiza');
  const rodadaDaPeca = new Map(blocos.flatMap((b) => b.ids.map((id) => [id, b.rodada])));
  for (const b of segue.barras) {
    assert.equal(b.rodada, rodadaDaPeca.get(b.cortes[0].id), 'a barra é da rodada em que foi aberta');
    for (const c of b.cortes) assert.ok(b.rodada <= rodadaDaPeca.get(c.id));
  }
  // a ordem das peças é a da sequência (os blocos na ordem)
  const ordem = blocos.flatMap((b) => b.ids);
  assert.deepEqual(segue.barras.flatMap((b) => b.cortes.map((c) => c.id)), ordem);
  assert.deepEqual(fecha.barras.flatMap((b) => b.cortes.map((c) => c.id)), ordem);
  // um bloco só: as duas são iguais
  assert.deepEqual(encaixarNaSequencia(cortes, 600, { blocos: [{ rodada: 1, ids: ordem }], fecharNaRodada: false }), encaixarNaSequencia(cortes, 600, { blocos: [{ rodada: 1, ids: ordem }] }));
});

test('PERFIS: a rodada 1 marcada como cortada fica IGUAL no replanejamento e só o resto muda (outra regra, outra guia)', () => {
  // o plano emitido (v1): cada perfil no melhor encaixe, como estava em produção antes da "mesma sequência"
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { cfg: { perfis_mesma_sequencia: false } })));
  assert.equal(v1.sequencia, 'partes');
  const marcar = travasParaMarcar(v1, { rodada: 1, etapa: 'perfis' });
  assert.deepEqual(marcar.nao_achados, []);
  const r1 = v1.perfis.flatMap((x) => x.barras.filter((b) => b.rodada === 1).map((b) => ({ perfil: x.perfil, b })));
  assert.ok(r1.length > 0);
  assert.equal(marcar.linhas.length, r1.length);
  assert.ok(marcar.linhas.every((l) => l.etapa === 'perfis' && l.tipo === 'barra' && l.rodada === 1));
  const rows = comoDoBanco(marcar.linhas);
  const travas = prepararTravas(rows);
  // o replanejamento com a regra de agora (a mesma sequência, a barra que não fecha na rodada)
  const v2 = montarProducao({ ...pedido(DEF), travas });
  for (const { perfil, b } of r1) {
    const x = v2.perfis.find((y) => y.perfil === perfil);
    const igual = x.barras.find((y) => y.n === b.n);
    assert.ok(igual, `${perfil}: a barra ${b.n} continua`);
    assert.deepEqual(igual.cortes, b.cortes, `${perfil} barra ${b.n}: os mesmos cortes, na mesma ordem`);
    assert.equal(igual.rodada, 1);
    assert.equal(igual.cortada, true);
  }
  for (const x of v2.perfis) {
    const cortadas = x.barras.filter((b) => b.cortada).map((b) => b.n);
    const novas = x.barras.filter((b) => !b.cortada).map((b) => b.n);
    assert.equal(new Set([...cortadas, ...novas]).size, x.barras.length, `${x.perfil}: nenhum número repetido`);
    assert.deepEqual([...cortadas, ...novas].sort((a, b) => a - b), x.barras.map((_, i) => i + 1), `${x.perfil}: 1..N sem buraco`);
    assert.equal(x.n_barras, x.barras.length);
    if (cortadas.length) assert.equal(x.barras_cortadas, cortadas.length);
    // cada corte do pedido exatamente uma vez (cortado ou no que falta)
    assert.deepEqual(cortesDe(v2, x.perfil), cortesDe(v1, x.perfil), `${x.perfil}: os mesmos cortes, nenhum duas vezes e nenhum perdido`);
  }
  // a guia dá a sequência também com as barras cortadas: ela continua na frente
  assert.equal(v2.sequencia_dos_perfis.ligada, true);
  assert.equal(v2.perfis[0].guia_da_sequencia, true);
  // o plano de agora × o emitido: o que mudou é só o resto
  const dif = diferencasDoPlano(v1, retratoDoPlano(v2));
  assert.equal(dif.resumo.pecas_novas + dif.resumo.pecas_tiradas, 0);
  // as marcas na leitura: as barras cortadas com quem e quando; a rodada 1 toda cortada nos perfis
  const lido = aplicarTravas(JSON.parse(JSON.stringify(retratoDoPlano(v2))), rows);
  assert.deepEqual(lido.cortado.barras, { total: v2.perfis.reduce((s, x) => s + x.barras.length, 0), cortadas: r1.length });
  assert.deepEqual(lido.cortado.conflitos, []);
  const rd1 = lido.cortado.rodadas.find((x) => x.n === 1);
  assert.deepEqual(rd1.barras, { total: lido.perfis.reduce((s, x) => s + x.barras.filter((b) => b.rodada === 1).length, 0), cortadas: r1.length });
  assert.ok(lido.perfis.every((x) => x.barras.every((b) => (b.cortada ? b.cortada.por === 'PCP' : true))));
  // a leitura do plano EMITIDO (v1) com as marcas: as mesmas barras marcadas, nada mais muda
  const v1lido = aplicarTravas(JSON.parse(JSON.stringify(v1)), rows);
  assert.equal(v1lido.cortado.barras.cortadas, r1.length);
  assert.deepEqual(v1lido.cortado.conflitos, []);
  assert.equal('cortado' in retratoDoPlano(v1lido), false, 'o resumo das marcas não vai para o retrato');
});

test('PERFIS: o material RENOMEADO depois do corte — o cortado com o nome de antes cobre o de agora (nada cortado duas vezes)', () => {
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { cfg: { perfis_mesma_sequencia: false } })));
  const rows = comoDoBanco(travasParaMarcar(v1, { rodada: 1, etapa: 'perfis' }).linhas);
  const travas = prepararTravas(rows);
  // um perfil que tem barra cortada e mais cortes no que falta
  const alvo = v1.perfis.find((x) => x.barras.some((b) => b.rodada === 1) && x.barras.some((b) => b.rodada > 1));
  assert.ok(alvo, 'há um perfil com barras nas duas situações');
  const NOVO = `${alvo.perfil} (nome novo)`;
  // "Juntar…": o material da barra passa a ter outro nome em todas as Estruturas
  const renomear = (estr) => estr.map((e) => ({ ...e, cortes: (e.cortes || []).map((c) => (String(c.perfil || c.nome || '').trim().toLowerCase() === alvo.perfil.toLowerCase() ? { ...c, perfil: NOVO } : c)) }));
  const base = pedido(DEF);
  const v2 = montarProducao({ ...base, estruturas: renomear(base.estruturas), travas });
  const antigo = v2.perfis.find((x) => x.perfil === alvo.perfil);
  const novo = v2.perfis.find((x) => x.perfil === NOVO);
  assert.ok(antigo && novo, 'o nome de antes (as barras cortadas) e o de agora (o que falta)');
  assert.ok(antigo.barras.length > 0 && antigo.barras.every((b) => b.cortada), 'o nome de antes só com as barras cortadas, iguais');
  assert.ok(novo.barras.every((b) => !b.cortada));
  // cada corte do material uma vez só: o de antes (cortado) + o de agora (o que falta) = o plano emitido
  const juntos = [...cortesDe(v2, alvo.perfil), ...cortesDe(v2, NOVO)].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.deepEqual(juntos, cortesDe(v1, alvo.perfil), 'nenhum corte planejado de novo, nenhum perdido');
  assert.ok(v2.avisos.some((a) => (a.texto || a).includes(`«${alvo.perfil}» → «${NOVO}»`)), 'o plano diz que o material foi renomeado');
  assert.ok(!v2.avisos.some((a) => /não tem mais/.test(a.texto || a)), 'sem o aviso de corte de sobra');
  // dois perfis de agora empatados, sem nome parecido: não adivinha (avisa e não tira nada de nenhum)
  const r = perfilDeAgoraDasCortadas([{ perfil: 'Xyz', cortes: [{ id: 1, cm: 100 }, { id: 2, cm: 90 }] }],
    [{ chave: 'a', nome: 'Base Duo', cortes: [{ id: 1, cm: 100 }, { id: 2, cm: 90 }] }, { chave: 'b', nome: 'Tubo 32', cortes: [{ id: 1, cm: 100 }, { id: 2, cm: 90 }] }]);
  assert.equal(r, null);
  // menos da metade dos cortes casa: não é o mesmo material
  assert.equal(perfilDeAgoraDasCortadas([{ perfil: 'Xyz', cortes: [{ id: 1, cm: 100 }, { id: 2, cm: 90 }, { id: 3, cm: 80 }] }],
    [{ chave: 'a', nome: 'Base Duo', cortes: [{ id: 1, cm: 100 }] }]), null);
});

test('PERFIS: REFAZER uma peça de uma barra cortada — o corte perdido fica na barra (marcado) e um novo entra no que falta', () => {
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { cfg: { perfis_mesma_sequencia: false } })));
  const rows = comoDoBanco(travasParaMarcar(v1, { rodada: 1, etapa: 'perfis' }).linhas);
  const x = v1.perfis.find((y) => y.barras.some((b) => b.rodada === 1));
  const b = x.barras.find((y) => y.rodada === 1);
  const alvo = Number(b.cortes[0].id);
  const comRefazer = [...rows, ...comoDoBanco([{ etapa: 'perfis', tipo: 'refazer', chave: chaveDoRefazer('perfis', alvo, x.perfil), rodada: null, descricao: 'Refazer', conteudo: { peca_id: alvo, perfil: x.perfil } }])];
  // antes do replanejamento: a marca diz que a peça espera o plano
  const antes = aplicarTravas(JSON.parse(JSON.stringify(v1)), comRefazer);
  const pend = antes.cortado.refazer.find((r) => r.peca_id === alvo);
  assert.equal(pend.planejada, false);
  assert.equal(antes.cortado.replanejar, true);
  // replanejado
  const v2 = montarProducao({ ...pedido(DEF), travas: prepararTravas(comRefazer) });
  const y = v2.perfis.find((z) => z.perfil === x.perfil);
  const naCortada = y.barras.find((z) => z.n === b.n);
  assert.equal(naCortada.cortes.find((c) => Number(c.id) === alvo).refazer, true);
  const nasNovas = y.barras.filter((z) => !z.cortada).flatMap((z) => z.cortes).filter((c) => Number(c.id) === alvo);
  assert.equal(nasNovas.length, b.cortes.filter((c) => Number(c.id) === alvo).length, 'o corte volta inteiro no que falta');
  const depois = aplicarTravas(JSON.parse(JSON.stringify(retratoDoPlano(v2))), comRefazer);
  assert.equal(depois.cortado.refazer.find((r) => r.peca_id === alvo).planejada, true);
  // a etiqueta da peça segue a barra NOVA (a da barra cortada não conta)
  const s = sequenciasDoPlano(v2).perfis.find((z) => z.id === alvo);
  assert.ok(s && !s.sem_posicao);
  if (s.perfil === x.perfil) assert.ok(!y.barras.find((z) => z.n === s.barra_n).cortada, 'a posição da etiqueta é a barra nova');
});

test('TECIDO: o rolo cortado inteiro volta igual; a faixa cortada mantém o rolo aberto; os novos não repetem números', () => {
  const ROLOS = [
    { metros: 9, ids: [1, 4, 7], estoque: { id: 11, codigo: 'R-0011' } },
    { metros: 8, ids: [2, 5, 8], estoque: { id: 12, codigo: 'R-0012' } },
    { metros: 9.5, ids: [3, 6, 9], estoque: { id: 13, codigo: 'R-0013' } },
    { metros: 8.5, ids: [10, 11, 12] },
  ];
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { rolos: ROLOS, cfg: { perfis_mesma_sequencia: false } })));
  const larg = v1.tecido[0].larguras[0];
  assert.equal(larg.rolo_a_rolo, true);
  // a rodada 1 = os rolos que têm peça da PARTE 1 (rolo a rolo: o rolo inteiro é marcado)
  const marcar = travasParaMarcar(v1, { rodada: 1, etapa: 'tecido' });
  assert.ok(marcar.linhas.length >= 1 && marcar.linhas.every((l) => l.tipo === 'rolo'));
  const inteiros = larg.rolos.filter((r) => r.rodada === 1);
  assert.equal(marcar.linhas.length, inteiros.length);
  const roloCortado = inteiros[0];
  // e, no rolo seguinte, só a 1ª faixa foi cortada (a manta da peça seguinte deu errado: refazer)
  const aberto = larg.rolos.find((r) => r.rodada !== 1 && r.estoque);
  const fx = aberto.faixas[0];
  const pecaDaFaixa = Number(fx.pecas[0].id);
  const rows = comoDoBanco([
    ...marcar.linhas,
    ...travasParaMarcar(v1, { faixas: [chaveDaFaixa(v1.tecido[0], larg, fx)] }).linhas,
  ]);
  const travas = prepararTravas(rows);
  assert.ok(travas.pecasNoTecidoCortado.has(pecaDaFaixa));
  // o que o replanejamento manda ao Núcleo: as peças fora das faixas cortadas; o rolo cortado inteiro sai do estoque e o
  // aberto entra com o que sobrou
  const cortadas = new Set([...travas.pecasNoTecidoCortado]);
  const faltam = DEF.filter((p) => !cortadas.has(p.id));
  const estoque = [{ id: 11, codigo: 'R-0011', metros: 30 }, { id: 12, codigo: 'R-0012', metros: 30 }, { id: 13, codigo: 'R-0013', metros: 30 }, { id: 99, codigo: 'R-0099', metros: 25 }];
  const reservas = [{ rolo_id: 11, metros: 9 }, { rolo_id: 12, metros: 8 }, { rolo_id: 13, metros: 9.5 }];
  const aj = rolosParaReplanejar(estoque, travas, reservas);
  const idFechado = roloCortado.estoque ? roloCortado.estoque.id : null;
  if (idFechado != null) assert.ok(aj.fechados.includes(idFechado) && !aj.rolos.some((r) => r.id === idFechado));
  const doAberto = aj.rolos.find((r) => r.id === aberto.estoque.id);
  assert.equal(doAberto.metros, Math.round((30 - fx.comprimento_m) * 100) / 100, 'o rolo aberto entra com o que sobrou');
  assert.equal(aj.rolos.find((r) => r.id === 99).metros, 25, 'o rolo que não foi tocado entra como está');
  // sem a reserva do pedido (a sobra já foi lançada): os metros do estoque já são o que sobrou — não desconta de novo
  assert.equal(rolosParaReplanejar(estoque, travas, []).rolos.find((r) => r.id === aberto.estoque.id).metros, 30);
  // o Núcleo devolve o plano do que falta: o rolo aberto continua (mesmo estoque) com as peças que faltavam dele
  const restoDoAberto = aberto.faixas.slice(1).flatMap((f) => f.pecas.map((p) => Number(p.id)));
  const outrosRolos = larg.rolos.filter((r) => !inteiros.includes(r) && r !== aberto);
  const resto = [
    { metros: 6, ids: restoDoAberto, estoque: aberto.estoque },
    ...outrosRolos.map((r) => ({ metros: r.usado_m, ids: r.faixas.flatMap((f) => f.pecas.map((p) => Number(p.id))), ...(r.estoque ? { estoque: r.estoque } : {}) })),
  ];
  assert.deepEqual(resto.flatMap((r) => r.ids).sort((a, b) => a - b), faltam.map((p) => p.id));
  const ped = pedido(DEF, { cfg: {} });
  ped.lista.data.plano_tecido = planoTecido(DEF, resto);
  const v2 = montarProducao({ ...ped, travas });
  const l2 = v2.tecido[0].larguras[0];
  // os rolos cortados inteiros: iguais, com o número deles
  for (const rc of inteiros) {
    const igual = l2.rolos.find((r) => r.n === rc.n);
    assert.equal(igual.cortado, 'rolo');
    assert.deepEqual(igual.faixas.map((f) => [f.n, f.pecas.map((p) => p.id)]), rc.faixas.map((f) => [f.n, f.pecas.map((p) => p.id)]));
  }
  // o rolo aberto: a faixa cortada na frente (com o número dela) e as novas depois; os metros somam
  const ab = l2.rolos.find((r) => r.estoque && r.estoque.id === aberto.estoque.id);
  assert.equal(ab.n, aberto.n, 'o rolo aberto fica com o número dele');
  assert.equal(ab.cortado, 'parte');
  assert.equal(ab.faixas[0].n, fx.n);
  assert.equal(ab.faixas[0].cortada, true);
  assert.deepEqual(ab.faixas.slice(1).flatMap((f) => f.pecas.map((p) => Number(p.id))), restoDoAberto);
  assert.equal(ab.usado_travado_m, fx.comprimento_m);
  // números: nenhum repetido; os rolos 1..N; as faixas 1..F
  assert.deepEqual(l2.rolos.map((r) => r.n).sort((a, b) => a - b), l2.rolos.map((_, i) => i + 1));
  const faixas = l2.rolos.flatMap((r) => r.faixas.map((f) => f.n));
  assert.deepEqual([...faixas].sort((a, b) => a - b), faixas.map((_, i) => i + 1));
  assert.equal(l2.faixas, faixas.length);
  assert.equal(l2.pecas, DEF.length);
  // toda peça uma vez no plano do tecido, com o lugar certo
  const onde = new Map();
  for (const r of l2.rolos) for (const f of r.faixas) for (const p of f.pecas) { assert.ok(!onde.has(Number(p.id)), `peça ${p.id} duas vezes`); onde.set(Number(p.id), { r: r.n, f: f.n }); }
  for (const p of v2.pecas) assert.deepEqual({ r: p.tecido.rolo_n, f: p.tecido.faixa_n }, onde.get(p.id), `peça ${p.id}`);
  for (const id of inteiros.flatMap((rc) => rc.faixas.flatMap((f) => f.pecas.map((p) => Number(p.id))))) assert.equal(v2.pecas.find((p) => p.id === id).tecido.cortado, true);
  assert.equal(v2.tecido_fora_do_plano.length, 0);
  // a reserva: o já cortado segue reservado enquanto o pedido tem a reserva do rolo
  const uso = usoDoEstoqueNoPlano(retratoDoPlano(v2));
  const uAberto = uso.usos.find((u) => u.rolo_id === aberto.estoque.id);
  assert.equal(uAberto.metros_cortados, fx.comprimento_m);
  assert.deepEqual(reservasComCortado(uso.usos, reservas), uso.usos);
  const semReserva = reservasComCortado(uso.usos, []);
  assert.equal(semReserva.find((u) => u.rolo_id === aberto.estoque.id).metros, Math.round((uAberto.metros - fx.comprimento_m) * 100) / 100);
  // as marcas na leitura
  const lido = aplicarTravas(JSON.parse(JSON.stringify(retratoDoPlano(v2))), rows);
  assert.deepEqual(lido.cortado.conflitos, []);
  assert.equal(lido.cortado.faixas.cortadas, inteiros.reduce((n, rc) => n + rc.faixas.length, 0) + 1);
  assert.equal(lido.cortado.rolos.cortados, inteiros.length);
  for (const rc of inteiros) assert.equal(lido.tecido[0].larguras[0].rolos.find((r) => r.n === rc.n).cortado, 'rolo');
  assert.equal(lido.tecido[0].larguras[0].rolos.find((r) => r.n === aberto.n).cortado, 'parte');
  // o retrato não leva as marcas internas do cálculo
  assert.equal(JSON.stringify(retratoDoPlano(v2)).includes('__fixo'), false);
});

test('TECIDO: REFAZER a manta de uma peça — ela fica na faixa cortada (marcada) e o lugar dela passa a ser a faixa nova', () => {
  const ROLOS = [{ metros: 9, ids: [1, 4, 7], estoque: { id: 11, codigo: 'R-0011' } }, { metros: 8, ids: [2, 5, 8, 3, 6, 9, 10, 11, 12] }];
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { rolos: ROLOS })));
  const larg = v1.tecido[0].larguras[0];
  const r1 = larg.rolos.find((r) => r.estoque && r.estoque.id === 11);
  const rows = comoDoBanco([
    ...travasParaMarcar(v1, { rolos: [chaveDoRolo(v1.tecido[0], larg, r1)] }).linhas,
    { etapa: 'tecido', tipo: 'refazer', chave: chaveDoRefazer('tecido', 4), rodada: null, descricao: 'Refazer PP104-4', conteudo: { peca_id: 4 } },
  ]);
  const travas = prepararTravas(rows);
  const resto = [{ metros: 10, ids: [4, 2, 5, 8, 3, 6, 9, 10, 11, 12] }];
  const ped = pedido(DEF);
  ped.lista.data.plano_tecido = planoTecido(DEF, resto);
  const v2 = montarProducao({ ...ped, travas });
  const l2 = v2.tecido[0].larguras[0];
  const cortado = l2.rolos.find((r) => r.cortado === 'rolo');
  const naCortada = cortado.faixas.flatMap((f) => f.pecas).find((p) => Number(p.id) === 4);
  assert.equal(naCortada.refazer, true);
  const p4 = v2.pecas.find((p) => p.id === 4);
  const novaFaixa = l2.rolos.filter((r) => !r.cortado).flatMap((r) => r.faixas).find((f) => f.pecas.some((p) => Number(p.id) === 4));
  assert.equal(p4.tecido.faixa_n, novaFaixa.n, 'o lugar da peça é a faixa nova');
  assert.notEqual(p4.tecido.cortado, true);
  // a etiqueta do corte do tecido segue a faixa nova
  const s = sequenciasDoPlano(v2).tecido.find((x) => x.id === 4);
  assert.equal(s.faixa_n, novaFaixa.n);
  const lido = aplicarTravas(JSON.parse(JSON.stringify(retratoDoPlano(v2))), rows);
  assert.equal(lido.cortado.refazer[0].planejada, true);
  assert.deepEqual(lido.pecas.find((p) => p.id === 4).refazer, ['tecido']);
});

test('marcar: barras pelo perfil e número, rolos e faixas pela chave; o que não está no plano é recusado', () => {
  const ROLOS = [{ metros: 9, ids: [1, 4, 7] }, { metros: 30, ids: [2, 5, 8, 3, 6, 9, 10, 11, 12] }];
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { rolos: ROLOS })));
  const x = v1.perfis[0];
  const r = travasParaMarcar(v1, { barras: [{ perfil: x.perfil.toUpperCase(), n: 1 }, { perfil: 'Não Existe', n: 1 }, { perfil: x.perfil, n: 999 }], faixas: ['f|x|y|2.200|77'] });
  assert.equal(r.linhas.length, 1);
  assert.equal(r.linhas[0].chave, chaveDaBarra(x.perfil, 1));
  assert.deepEqual(r.linhas[0].conteudo.cortes, x.barras.find((b) => b.n === 1).cortes);
  assert.equal(r.nao_achados.length, 3);
  // a rodada sem etapa marca perfis e tecido; duas vezes a mesma barra = uma linha
  const tudo = travasParaMarcar(v1, { rodada: 1, barras: [{ perfil: x.perfil, n: x.barras.find((b) => b.rodada === 1).n }] });
  assert.ok(tudo.linhas.some((l) => l.etapa === 'tecido') && tudo.linhas.some((l) => l.etapa === 'perfis'));
  assert.equal(new Set(tudo.linhas.map((l) => `${l.tipo}|${l.chave}`)).size, tudo.linhas.length);
  // a foto do rolo leva o lugar de cada peça
  const rr = tudo.linhas.find((l) => l.tipo === 'rolo');
  const ids = rr.conteudo.rolo.faixas.flatMap((f) => f.pecas.map((p) => Number(p.id)));
  assert.deepEqual(Object.keys(rr.conteudo.pecas_tecido).map(Number).sort((a, b) => a - b), [...ids].sort((a, b) => a - b));
  assert.ok(Object.values(rr.conteudo.pecas_tecido).every((p) => p.rolo_m === 2.2 && p.faixa_n != null));
});

test('sem marcas o plano é o mesmo de sempre; avisos do plano do tecido reconhecidos', () => {
  const ROLOS = [{ metros: 9, ids: [1, 4, 7] }, { metros: 30, ids: [2, 5, 8, 3, 6, 9, 10, 11, 12] }];
  const a = montarProducao(pedido(DEF, { rolos: ROLOS }));
  const b = montarProducao({ ...pedido(DEF, { rolos: ROLOS }), travas: prepararTravas([]) });
  assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)));
  const vazio = aplicarTravas(JSON.parse(JSON.stringify(a)), []);
  assert.equal(vazio.cortado.tem, false);
  assert.equal(vazio.cortado.replanejar, false);
  assert.ok(avisoDoPlanoDoTecido('SHEER X · OFF (pedido PED-1): compre-os do MESMO lote', [{ colecao: 'SHEER X', cor: 'OFF' }]));
  assert.ok(avisoDoPlanoDoTecido('2 rolo(s) do estoque recusados: R-1 (sem metros)', []));
  assert.equal(avisoDoPlanoDoTecido('3 peça(s) sem plano de corte cadastrado — fora da saída de perfis', [{ colecao: 'SHEER X', cor: 'OFF' }]), false);
});

test('a barra marcada num plano e o plano que não a tem: conflito na leitura (nunca uma marca em silêncio)', () => {
  const v1 = retratoDoPlano(montarProducao(pedido(DEF, { cfg: { perfis_mesma_sequencia: false } })));
  const rows = comoDoBanco(travasParaMarcar(v1, { rodada: 1, etapa: 'perfis' }).linhas);
  // outro plano (sem as marcas): as barras de número igual não têm os mesmos cortes
  const outro = montarProducao(pedido(DEF));
  const lido = aplicarTravas(JSON.parse(JSON.stringify(outro)), rows);
  assert.ok(lido.cortado.conflitos.length > 0);
  assert.equal(lido.cortado.replanejar, true);
  // a quantidade de barras no melhor encaixe é a mesma conta do encaixe
  assert.equal(encaixarBarras([{ cm: 100, id: 1 }], 600).n_barras, 1);
});
