/**
 * PRODUÇÃO POR ETAPAS do pedido (27/11/2026) — os documentos SEPARADOS de corte do tecido, corte dos
 * perfis e montagem, o quadro das PARTES e a lista de compra.
 *
 * Pedido do cliente (27/11), com o pedido 2026/1348 (350 peças, instalado em 8 partes): *"Preciso que
 * na produção eu consiga imprimir um planejamento de corte de tecido separado do planejamento de corte
 * do perfil e no final a montagem. (...) quando for cortar os tecidos, preciso concentrar a produção
 * por largura de tecido para que na produção não precise ficar puxando tecido diferente o tempo
 * inteiro, também preciso de alguma forma avisar a expedição quando as partes desse pedido grande
 * estiverem concluídas (...) tudo tem que estar sincronizado e planejado corretamente, além do mais vou
 * precisar ver a solicitação de compra"*. Decisões dele: o corte dos perfis sai do PEDIDO INTEIRO, por
 * perfil (como o tecido, que já sai por largura de rolo); a montagem, por PARTE.
 *
 * Módulo PURO (sem banco, sem rede — testes em `test/producao.test.mjs`). Junta três coisas que já
 * existem, com a MESMA identificação da peça nos três documentos (etiqueta, item · peça, parte, cômodo):
 *   · a fila do PCP — itens e peças do pedido (a etiqueta, a parte = `grupo_pedido`, o cômodo = `ambiente`);
 *   · o plano de corte por peça do Núcleo (`ordem-corte-nucleo.js`: as medidas de corte, em cm);
 *   · a lista de materiais do pedido (`lista-materiais.js`: o plano do tecido rolo a rolo, o comprimento
 *     da barra de cada perfil e os materiais de cada peça).
 * 29/11/2026 — os cortes dos PERFIS e os COMPONENTES passam a sair da Estrutura do Produto do PCP
 * (`estrutura-peca.js`: as fórmulas de desconto de corte e a lista de materiais que a fábrica reconhece),
 * conferidos linha a linha com o plano do Núcleo; o TECIDO segue pelo plano de consumo do Núcleo (é ele
 * que compra o tecido). Peça sem Estrutura segue só pelo Núcleo, como antes. Os componentes saem
 * separados em PRODUÇÃO × INSTALAÇÃO (o da instalação só é separado quando a parte sai para instalar).
 */
import {
  PRODUCAO_CFG_PADRAO, resolverEstrutura, calcularPecaPelaEstrutura, regrasDaEstrutura, conferirCortes,
  destinoPadrao, chaveMaterial, textoDaRegra, QTD_MAX_DO_CORTE, papelDoCorte, nomesParecidos, chaveDaConfirmacao,
} from './estrutura-peca.js';

const r1 = (v) => Math.round(Number(v) * 10) / 10;
const r2 = (v) => Math.round(Number(v) * 100) / 100;
const txt = (v) => String(v == null ? '' : v).trim();

export const SEM_PARTE = '(sem ambiente)';

/** "PARTE 2" antes de "PARTE 10"; sem acento/caixa; o vazio e o "(sem ambiente)" por último. */
export function ordenarNomes(nomes) {
  const col = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  const semNome = (v) => !v || v === SEM_PARTE;
  return [...nomes].sort((a, b) => {
    const va = txt(a); const vb = txt(b);
    if (semNome(va) || semNome(vb)) return (semNome(va) ? 1 : 0) - (semNome(vb) ? 1 : 0);
    return col.compare(va, vb);
  });
}

export const PEDIDO_INTEIRO = 'Pedido inteiro';

/**
 * O pedido é produzido e instalado POR PARTES? Sim quando os blocos do pedido (os ambientes do
 * Comercial) são um AGRUPAMENTO — "PARTE 1…8" — e o cômodo foi escrito na peça: dois blocos ou mais e,
 * em pelo menos metade das peças, o Ambiente da peça diferente do nome do bloco. Num pedido comum o
 * bloco É o cômodo (Sala, Quarto): o pedido é uma parte só. O PCP pode forçar (`forcado` true/false).
 * `itens` = [{ id?, grupo_pedido, ambiente, qnt?, pecas? }]; `pecas` (opcional) = as peças, para pesar
 * cada item pelo nº de peças dele.
 * @returns { ativo, automatico, forcado }
 */
export function pedidoPorPartes(itens, pecas, forcado = null) {
  const porItem = new Map();
  for (const pc of pecas || []) porItem.set(Number(pc.item_id), (porItem.get(Number(pc.item_id)) || 0) + 1);
  const blocos = new Set(); let total = 0; let comTexto = 0;
  for (const it of itens || []) {
    const n = porItem.size ? (porItem.get(Number(it.id)) || 0) : Math.max(1, Number(it.pecas != null ? it.pecas : it.qnt) || 1);
    const g = txt(it.grupo_pedido); const amb = txt(it.ambiente);
    total += n;
    if (g) blocos.add(g.toLowerCase());
    if (g && amb && amb.toLowerCase() !== g.toLowerCase()) comTexto += n;
  }
  const automatico = blocos.size >= 2 && total > 0 && comTexto / total >= 0.5;
  const f = forcado === true || forcado === false ? forcado : null;
  return { ativo: f == null ? automatico : f, automatico, forcado: f };
}

/** A PARTE do item: o grupo do pedido em que a peça foi lançada (sem grupo, o ambiente); em pedido
 *  que não é por partes, o pedido inteiro. */
export function parteDoItem(item, porPartes = true) {
  if (!porPartes) return PEDIDO_INTEIRO;
  return txt(item && item.grupo_pedido) || txt(item && item.ambiente) || SEM_PARTE;
}

/** O CÔMODO do item: o Ambiente escrito na peça — no pedido por partes, só quando ele não é o próprio
 *  nome da parte; no pedido comum, o ambiente do item (ou o bloco). */
export function comodoDoItem(item, porPartes = true) {
  const amb = txt(item && item.ambiente);
  if (!porPartes) return amb || txt(item && item.grupo_pedido) || null;
  if (!amb) return null;
  return amb.toLowerCase() === parteDoItem(item).toLowerCase() ? null : amb;
}

/**
 * O andamento das partes de UM pedido, para quem só precisa disso (a integração com a Logística):
 * `itens` = [{ grupo_pedido, ambiente, pecas, concluidas, guardadas }]. Pedido que não é por partes
 * devolve `partes: []` — quem consome trata o pedido inteiro, como sempre.
 */
export function resumoDasPartes(itens, forcado = null) {
  const pp = pedidoPorPartes(itens, null, forcado);
  if (!pp.ativo) return { por_partes: false, partes: [] };
  const mapa = new Map();
  for (const it of itens || []) {
    const nome = parteDoItem(it, true);
    if (!mapa.has(nome)) mapa.set(nome, { parte: nome, total_pecas: 0, pecas_concluidas: 0, pecas_guardadas: 0 });
    const g = mapa.get(nome);
    g.total_pecas += Number(it.pecas) || 0; g.pecas_concluidas += Number(it.concluidas) || 0; g.pecas_guardadas += Number(it.guardadas) || 0;
  }
  return {
    por_partes: true,
    partes: ordenarNomes([...mapa.keys()]).map((nome) => {
      const g = mapa.get(nome);
      return { ...g, concluida: g.total_pecas > 0 && g.pecas_concluidas === g.total_pecas, na_expedicao: g.total_pecas > 0 && g.pecas_guardadas === g.total_pecas };
    }),
  };
}

const ehTecido = (comp) => /tecido/i.test(String(comp || ''));
const chaveComp = (comp) => txt(comp).toLowerCase().replace(/\s+/g, ' ');
/** "Perfil lateral (×2)" → { nome: 'Perfil lateral', vezes: 2 } — o mesmo rótulo que o Núcleo lê. */
export function nomeEVezes(comp) {
  const desc = txt(comp);
  const m = desc.match(/\(\s*[×x]\s*(\d+)\s*\)/);
  return m ? { nome: desc.replace(/\(\s*[×x]\s*\d+\s*\)/, '').trim(), vezes: Math.max(1, Number(m[1]) || 1) } : { nome: desc, vezes: 1 };
}

/**
 * Os cortes de UM perfil nas barras — First-Fit do maior para o menor, a MESMA conta do Núcleo
 * (`motor.empacotarBarras`: é ela que diz quantas barras comprar), agora guardando o que sai de cada
 * barra. Corte maior que a barra ocupa barras inteiras (`emenda`) e o resto entra na primeira que couber.
 *
 * MARGENS DE PRODUÇÃO (29/11/2026 — relato do cliente: "uma sobra de 0,2 cm, isso é impossível, as pontas
 * geralmente têm defeitos"): `pontaCm` = a ponta da barra que não se aproveita (o que cabe é a barra menos a
 * ponta) e `serraCm` = a espessura do disco, gasta a cada corte. As duas vêm do Núcleo (v14.104: Regras gerais
 * → Margens de produção), que faz a mesma conta na lista de materiais. Zero = a barra inteira, como antes.
 * @param cortes [{ cm, ...o que identificar a peça }]   @param barraCm comprimento da barra, em cm
 * @returns { barras: [{ n, cortes: [...], usado_cm, sobra_cm }], n_barras, sobra_cm, metros_cm, util_cm, ponta_cm }
 *   `sobra_cm` é a sobra APROVEITÁVEL (já sem a ponta); `usado_cm` inclui o que a serra comeu.
 */
export function encaixarBarras(cortes, barraCm, { serraCm = 0, pontaCm = 0 } = {}) {
  // as medidas têm 1 casa: a sobra é arredondada a cada corte e a comparação tem folga — sem isso 180,1 + 180,1 +
  // 179,8 + 60 (= 600,0) "não cabia" numa barra de 600 e o plano pedia uma barra a mais
  const FOLGA = 1e-6; const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const bruta = Number(barraCm) > 0 ? Number(barraCm) : 600;
  const ponta = Number(pontaCm) > 0 && Number(pontaCm) < bruta ? Number(pontaCm) : 0;
  const a = ponta > 0 ? r4(bruta - ponta) : bruta;
  // PERDA DA SERRA (0 = como sempre): cada corte tira da barra a medida da peça + a espessura do disco.
  const k = Number(serraCm) > 0 ? Number(serraCm) : 0;
  const lista = (cortes || []).filter((c) => Number(c && c.cm) > 0);
  const barras = []; // { sobra, cortes: [] }
  const nova = () => { const b = { sobra: a, cortes: [] }; barras.push(b); return b; };
  const porTamanho = lista.filter((c) => Number(c.cm) <= a).sort((x, y) => Number(y.cm) - Number(x.cm));
  for (const c of porTamanho) {
    const l = Number(c.cm);
    // o último corte da barra não precisa da folga do disco depois dele: cabe se a peça couber
    const b = barras.find((x) => x.sobra >= l - FOLGA) || nova();
    b.sobra = r4(Math.max(0, b.sobra - l - k)); b.cortes.push(c);
  }
  for (const c of lista.filter((x) => Number(x.cm) > a)) {
    let resto = Number(c.cm); let parte = 1;
    while (resto > a) { const b = nova(); b.sobra = 0; b.cortes.push({ ...c, cm_na_barra: a, emenda: parte }); resto = r4(resto - a); parte += 1; }
    const b = barras.find((x) => x.sobra >= resto - FOLGA) || nova();
    b.sobra = r4(Math.max(0, b.sobra - resto - k)); b.cortes.push({ ...c, cm_na_barra: r1(resto), emenda: parte });
  }
  const saida = barras.map((b, i) => ({ n: i + 1, cortes: b.cortes, usado_cm: r1(a - b.sobra), sobra_cm: r1(b.sobra) }));
  return {
    barras: saida,
    n_barras: saida.length,
    sobra_cm: r1(barras.reduce((s, b) => s + b.sobra, 0)),
    metros_cm: r1(lista.reduce((s, c) => s + Number(c.cm), 0)),
    util_cm: r1(a),
    ponta_cm: r1(ponta),
  };
}

/**
 * 09/12/2026 — os cortes de UM perfil nas barras NA ORDEM DE UMA SEQUÊNCIA de peças. Pedido do cliente: "se são cortes do
 * mesmo produto devem sair juntos na mesma sequência" — quando o bandô da peça PP89-1 é cortado, o tubo, a base e o rolete
 * dela saem na mesma ordem, senão a montagem não casa as peças. A peça seguinte vai na barra aberta se couber; senão abre
 * outra (próxima que couber) — para uma ordem fixa é o MENOR número de barras possível. `blocos` = [{ rodada, ids }] na
 * ordem do corte: a barra nunca junta dois blocos (cada rodada fecha as suas barras). A peça com mais de um corte (×2) sai
 * com os cortes juntos; o corte maior que a barra (emenda) ocupa barras inteiras e o resto vai na barra aberta, se couber
 * (senão abre a seguinte). Peça que não está em bloco nenhum vai no fim, num bloco `rodada: null`. As margens (ponta e
 * serra) são as de `encaixarBarras`.
 * @param cortes [{ cm, id, ... }] — o `id` é o da peça
 * @returns o mesmo de `encaixarBarras`, com a `rodada` do bloco em cada barra
 */
export function encaixarNaSequencia(cortes, barraCm, { serraCm = 0, pontaCm = 0, blocos = [] } = {}) {
  const FOLGA = 1e-6; const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const bruta = Number(barraCm) > 0 ? Number(barraCm) : 600;
  const ponta = Number(pontaCm) > 0 && Number(pontaCm) < bruta ? Number(pontaCm) : 0;
  const a = ponta > 0 ? r4(bruta - ponta) : bruta;
  const k = Number(serraCm) > 0 ? Number(serraCm) : 0;
  const lista = (cortes || []).filter((c) => Number(c && c.cm) > 0);
  const { daPeca, ordem } = ordemDaSequencia(lista, blocos);
  const barras = []; // { sobra, cortes, rodada }
  let atual = null;
  const nova = (rodada) => { atual = { sobra: a, cortes: [], rodada }; barras.push(atual); return atual; };
  for (const bl of ordem) {
    atual = null; // cada bloco (rodada) começa numa barra nova
    for (const id of bl.ids) {
      for (const c of daPeca.get(id)) {
        const l = Number(c.cm);
        if (l > a) {
          let falta = l; let inteiras = 0;
          while (falta > a) { inteiras += 1; falta = r4(falta - a); }
          // o RESTO vai na barra ABERTA quando cabe (antes das barras inteiras: a ordem das peças é a mesma e nunca gasta
          // mais barras); senão abre a barra seguinte, depois das inteiras, e fica aberta para a próxima peça
          const naAberta = !!atual && atual.sobra >= falta - FOLGA;
          if (naAberta) { atual.sobra = r4(Math.max(0, atual.sobra - falta - k)); atual.cortes.push({ ...c, cm_na_barra: r1(falta), emenda: inteiras + 1 }); }
          for (let p = 1; p <= inteiras; p += 1) { const b = nova(bl.rodada); b.sobra = 0; b.cortes.push({ ...c, cm_na_barra: a, emenda: p }); }
          if (!naAberta) { const b = nova(bl.rodada); b.sobra = r4(Math.max(0, b.sobra - falta - k)); b.cortes.push({ ...c, cm_na_barra: r1(falta), emenda: inteiras + 1 }); }
          continue;
        }
        // o último corte da barra não precisa da folga do disco depois dele: cabe se a peça couber
        const b = atual && atual.sobra >= l - FOLGA ? atual : nova(bl.rodada);
        b.sobra = r4(Math.max(0, b.sobra - l - k)); b.cortes.push(c);
      }
    }
  }
  const saida = barras.map((b, i) => ({ n: i + 1, cortes: b.cortes, usado_cm: r1(a - b.sobra), sobra_cm: r1(b.sobra), rodada: b.rodada }));
  return {
    barras: saida,
    n_barras: saida.length,
    sobra_cm: r1(barras.reduce((s, b) => s + b.sobra, 0)),
    metros_cm: r1(lista.reduce((s, c) => s + Number(c.cm), 0)),
    util_cm: r1(a),
    ponta_cm: r1(ponta),
  };
}

/** A ordem dos cortes na sequência: os cortes de cada peça (na ordem em que vieram) e os blocos (rodadas) com as peças. */
function ordemDaSequencia(lista, blocos) {
  const daPeca = new Map(); // id da peça → os cortes dela, na ordem em que vieram
  for (const c of lista) { const id = Number(c.id); if (!daPeca.has(id)) daPeca.set(id, []); daPeca.get(id).push(c); }
  const ordem = [];
  const vistos = new Set();
  for (const bl of blocos || []) {
    const ids = [];
    for (const id of (bl && bl.ids) || []) { const n = Number(id); if (daPeca.has(n) && !vistos.has(n)) { vistos.add(n); ids.push(n); } }
    if (ids.length) ordem.push({ rodada: bl.rodada == null ? null : bl.rodada, ids });
  }
  const resto = [...daPeca.keys()].filter((id) => !vistos.has(id));
  if (resto.length) ordem.push({ rodada: null, ids: resto });
  return { daPeca, ordem };
}

/*
 * 10/12/2026 — SOBRA MÍNIMA NO CORTE DOS PERFIS (relato do cliente: "uma sobra mínima do perfil, tivemos muita perda").
 * O encaixe de sempre (o maior corte primeiro, na primeira barra em que couber) acha o MENOR número de barras, mas não olha
 * o que sobra: deixava várias barras com 10, 20, 30 cm — pedaço que não volta ao estoque (RETALHO). Decisão do cliente:
 * SEM aumentar o número de barras, o plano arruma os cortes para que cada sobra seja quase zero ou de pelo menos a SOBRA
 * MÍNIMA (Parâmetros → "Sobra mínima de perfil", `consumo.sobra_minima.perfil_cm`), que volta ao estoque. Vale também nos
 * perfis que seguem a sequência do bandô (a ordem das peças não muda). As contas em inteiros de 0,0001 cm: as medidas têm
 * 1 casa, a serra e a ponta até 4 — a mesma conta de `encaixarBarras` (cabe se a soma + a serra entre os cortes ≤ útil;
 * sobra = útil − soma − serra × cortes).
 */
const UN = 1e4;
const emUn = (v) => Math.round(Number(v) * UN);
/** as margens da barra, exatamente como `encaixarBarras` as lê: o útil (a barra menos a ponta) e a serra, em cm */
function margensExatas(barraCm, serraCm, pontaCm) {
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const bruta = Number(barraCm) > 0 ? Number(barraCm) : 600;
  const ponta = Number(pontaCm) > 0 && Number(pontaCm) < bruta ? Number(pontaCm) : 0;
  return { a: ponta > 0 ? r4(bruta - ponta) : bruta, k: Number(serraCm) > 0 ? Number(serraCm) : 0 };
}
/** o corte maior que a barra: quantas barras inteiras e o resto (a mesma conta de `encaixarBarras`) */
function partesDaEmenda(cm, a) {
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  let falta = Number(cm); let inteiras = 0;
  while (falta > a) { inteiras += 1; falta = r4(falta - a); }
  return { inteiras, falta };
}
/** as contas de uma barra com `cnt` cortes que somam `soma` (em inteiros de 0,0001 cm) */
function contaDaSobra(A, K, S) {
  const sobra = (soma, cnt) => (cnt ? Math.max(0, A - soma - cnt * K) : 0);
  // retalho = a sobra que aparece no documento (1 casa) acima de zero e abaixo da mínima — a mesma marca do lote
  // (em décimos de cm, como sai no papel: as contas comparam o que o documento mostra)
  const perda = (soma, cnt) => { if (!cnt) return 0; const sc = r1(sobra(soma, cnt) / UN); return sc > 0 && sc < S ? Math.round(sc * 10) : 0; };
  return { sobra, perda, cabe: (soma, cnt) => cnt === 0 || soma + (cnt - 1) * K <= A };
}
/** os cortes de uma barra já encaixada com a medida exata de cada um (a parte inteira da emenda = a barra útil) */
function itensDaBarra(b, a, A) {
  return b.cortes.map((c) => {
    if (!c.emenda) return { c, len: emUn(c.cm) };
    const { inteiras, falta } = partesDaEmenda(c.cm, a);
    return c.emenda <= inteiras ? { c, len: A, inteira: true } : { c, len: emUn(falta), resto: true };
  });
}
/** o retalho de um encaixe, nas mesmas contas (para comparar dois encaixes do mesmo perfil) */
function retalhoDoEncaixe(e, a, A, perda) {
  return e.barras.reduce((s, b) => { const it = itensDaBarra(b, a, A); return s + perda(it.reduce((t, x) => t + x.len, 0), it.length); }, 0);
}

/** limite de trabalho da arrumação por perfil (contas de "cabe?"): o resultado não depende do relógio */
export const LIMITE_SEM_RETALHO = 3000000;

/**
 * A arrumação SEM RETALHO do melhor encaixe (`encaixarBarras`): troca cortes entre as barras — um corte de uma barra para
 * outra, um por um, dois por um — enquanto o número de barras não sobe e o retalho (a soma das sobras abaixo da mínima)
 * desce. A barra inteira de uma emenda fica onde está; o resto da emenda pode mudar de barra. Sem melhora, devolve o
 * MESMO objeto. Dentro de cada barra os cortes ficam do maior para o menor (os restos de emenda por último), como no
 * encaixe de sempre.
 * @returns o mesmo formato de `encaixarBarras`
 */
export function semRetalhoNasBarras(enc, barraCm, { serraCm = 0, pontaCm = 0, sobraMinimaCm = 0, limite = LIMITE_SEM_RETALHO } = {}) {
  const S = Number(sobraMinimaCm) || 0;
  if (!(S > 0) || !enc || !Array.isArray(enc.barras) || enc.barras.length < 2) return enc;
  const { a, k } = margensExatas(barraCm, serraCm, pontaCm);
  const A = emUn(a); const K = emUn(k);
  const { sobra, perda, cabe } = contaDaSobra(A, K, S);
  let seq = 0;
  const bins = enc.barras.map((b) => {
    const itens = itensDaBarra(b, a, A).map((x) => ({ ...x, seq: seq++ }));
    return { fixa: itens.some((x) => x.inteira), itens, soma: itens.reduce((s, x) => s + x.len, 0), cnt: itens.length, p: 0 };
  });
  const livres = bins.filter((b) => !b.fixa);
  for (const b of livres) b.p = perda(b.soma, b.cnt);
  let trabalho = 0;
  const troca = (x, y, sai, entra) => {
    x.itens = x.itens.filter((it) => !sai.includes(it)).concat(entra);
    y.itens = y.itens.filter((it) => !entra.includes(it)).concat(sai);
    for (const b of [x, y]) { b.soma = b.itens.reduce((s, it) => s + it.len, 0); b.cnt = b.itens.length; b.p = perda(b.soma, b.cnt); }
    return true;
  };
  /** a primeira troca entre as barras x (com retalho) e y que melhora: barra a menos, ou menos retalho nas duas */
  const tentar = (x, y) => {
    const X = x.itens; const Y = y.itens; const antes = x.p + y.p;
    const melhora = (sx, cx, sy, cy) => {
      trabalho += 1;
      if (!cabe(sx, cx) || !cabe(sy, cy)) return false;
      return cx === 0 || cy === 0 || perda(sx, cx) + perda(sy, cy) < antes;
    };
    for (const i of X) if (melhora(x.soma - i.len, x.cnt - 1, y.soma + i.len, y.cnt + 1)) return troca(x, y, [i], []);
    for (const j of Y) if (melhora(x.soma + j.len, x.cnt + 1, y.soma - j.len, y.cnt - 1)) return troca(x, y, [], [j]);
    for (const i of X) for (const j of Y) if (i.len !== j.len && melhora(x.soma - i.len + j.len, x.cnt, y.soma - j.len + i.len, y.cnt)) return troca(x, y, [i], [j]);
    for (let u = 0; u < X.length; u += 1) for (let v = u + 1; v < X.length; v += 1) {
      const d = X[u].len + X[v].len;
      for (const j of Y) if (melhora(x.soma - d + j.len, x.cnt - 1, y.soma + d - j.len, y.cnt + 1)) return troca(x, y, [X[u], X[v]], [j]);
    }
    for (let u = 0; u < Y.length; u += 1) for (let v = u + 1; v < Y.length; v += 1) {
      const d = Y[u].len + Y[v].len;
      for (const i of X) if (melhora(x.soma - i.len + d, x.cnt + 1, y.soma - d + i.len, y.cnt - 1)) return troca(x, y, [i], [Y[u], Y[v]]);
    }
    return false;
  };
  let mudou = false;
  for (let outra = true; outra && trabalho < limite;) {
    outra = false;
    for (const x of livres) {
      if (trabalho >= limite) break;
      if (!x.cnt || !x.p) continue;
      for (const y of livres) {
        if (y === x || !y.cnt) continue;
        if (tentar(x, y)) { outra = true; mudou = true; if (!x.cnt || !x.p) break; }
        if (trabalho >= limite) break;
      }
    }
  }
  if (!mudou) return enc;
  const saida = bins.filter((b) => b.itens.length).map((b) => {
    const normais = b.itens.filter((it) => !it.resto).sort((p, q) => q.len - p.len || p.seq - q.seq);
    const restos = b.itens.filter((it) => it.resto).sort((p, q) => p.seq - q.seq);
    return { cortes: [...normais, ...restos].map((it) => it.c), sobra: sobra(b.soma, b.cnt) / UN };
  });
  const barras = saida.map((b, i) => ({ n: i + 1, cortes: b.cortes, usado_cm: r1(a - b.sobra), sobra_cm: r1(b.sobra) }));
  return { ...enc, barras, n_barras: barras.length, sobra_cm: r1(saida.reduce((s, b) => s + b.sobra, 0)) };
}

/** `encaixarBarras` + a arrumação sem retalho */
export function encaixarBarrasSemRetalho(cortes, barraCm, o = {}) {
  return semRetalhoNasBarras(encaixarBarras(cortes, barraCm, o), barraCm, o);
}

/**
 * A sequência (`encaixarNaSequencia`) SEM RETALHO: a ordem das peças é a MESMA; muda só ONDE a barra fecha. Para cada
 * rodada, a conta escolhe os trechos da sequência que vão em cada barra com o menor número de barras e, entre eles, o
 * menor retalho (o resto de uma emenda só no começo ou no fim do trecho, como na sequência de sempre). Só vale quando sai
 * MELHOR que a sequência de sempre (barra a menos, ou o mesmo número de barras com menos retalho); senão devolve ela.
 * @returns o mesmo formato de `encaixarNaSequencia`
 */
export function encaixarNaSequenciaSemRetalho(cortes, barraCm, { serraCm = 0, pontaCm = 0, blocos = [], sobraMinimaCm = 0 } = {}) {
  const base = encaixarNaSequencia(cortes, barraCm, { serraCm, pontaCm, blocos });
  const S = Number(sobraMinimaCm) || 0;
  if (!(S > 0) || !base.barras.length) return base;
  const { a, k } = margensExatas(barraCm, serraCm, pontaCm);
  const A = emUn(a); const K = emUn(k);
  const { sobra, perda, cabe } = contaDaSobra(A, K, S);
  const { daPeca, ordem } = ordemDaSequencia((cortes || []).filter((c) => Number(c && c.cm) > 0), blocos);
  const novas = []; let nBarras = 0; let retalho = 0;
  for (const bl of ordem) {
    const us = []; // as unidades na ordem: o corte, ou a emenda (barras inteiras + o resto)
    for (const id of bl.ids) for (const c of daPeca.get(id)) {
      const l = Number(c.cm);
      if (l > a) { const { inteiras, falta } = partesDaEmenda(l, a); us.push({ c, len: emUn(falta), inteiras, falta }); } else us.push({ c, len: emUn(l), inteiras: 0 });
    }
    const m = us.length;
    const fB = new Array(m + 1).fill(0); const fP = new Array(m + 1).fill(0); const prox = new Array(m + 1).fill(m);
    for (let i = m - 1; i >= 0; i -= 1) {
      let bB = Infinity; let bP = Infinity; let bJ = i + 1; let soma = 0; let inteiras = 0;
      for (let j = i + 1; j <= m; j += 1) {
        if (j - 2 > i && us[j - 2].inteiras) break; // a emenda no meio do trecho, não
        const u = us[j - 1]; soma += u.len; inteiras += u.inteiras;
        if (!cabe(soma, j - i)) break;
        const nb = 1 + inteiras + fB[j]; const np = perda(soma, j - i) + fP[j];
        if (nb < bB || (nb === bB && np <= bP)) { bB = nb; bP = np; bJ = j; } // no empate, o trecho mais longo (= a sequência de sempre)
      }
      fB[i] = bB; fP[i] = bP; prox[i] = bJ;
    }
    nBarras += fB[0]; retalho += fP[0];
    const inteirasDe = (u) => Array.from({ length: u.inteiras }, (_, t) => ({ cortes: [{ ...u.c, cm_na_barra: a, emenda: t + 1 }], sobra: 0, rodada: bl.rodada }));
    const corteDe = (u) => (u.inteiras ? { ...u.c, cm_na_barra: r1(u.falta), emenda: u.inteiras + 1 } : u.c);
    for (let i = 0; i < m; i = prox[i]) {
      const trecho = us.slice(i, prox[i]);
      if (trecho[0].inteiras) novas.push(...inteirasDe(trecho[0])); // o resto no começo: as barras inteiras antes
      novas.push({ cortes: trecho.map(corteDe), sobra: sobra(trecho.reduce((s, u) => s + u.len, 0), trecho.length) / UN, rodada: bl.rodada });
      if (trecho.length > 1 && trecho[trecho.length - 1].inteiras) novas.push(...inteirasDe(trecho[trecho.length - 1])); // no fim: depois
    }
  }
  const retalhoBase = retalhoDoEncaixe(base, a, A, perda);
  if (!(nBarras < base.n_barras || (nBarras === base.n_barras && retalho < retalhoBase))) return base;
  const barras = novas.map((b, i) => ({ n: i + 1, cortes: b.cortes, usado_cm: r1(a - b.sobra), sobra_cm: r1(b.sobra), rodada: b.rodada }));
  return { ...base, barras, n_barras: barras.length, sobra_cm: r1(novas.reduce((s, b) => s + b.sobra, 0)) };
}

/**
 * 12/12/2026 — A PERDA de um perfil (decisão do cliente: "a porcentagem de perda tolerável" é o TETO da perda): o que NÃO volta ao
 * estoque — a ponta da barra, a serra e os retalhos — sobre o comprimento das barras. A MESMA conta do papel (Corte dos perfis:
 * `contaDasBarras` da página), em décimos de cm: barras × barra − o que vai nos cortes (a medida na barra) − as sobras que voltam
 * ao estoque (as de pelo menos a sobra mínima). `sobraMinimaCm` null = o `retalho` já marcado em cada barra (o plano emitido).
 * @returns { barras, total_d, cortado_d, guardar_d, perda_d, pct (2 casas), pct_papel (1 casa — o que o papel imprime e o
 *   que se compara com o teto) }
 */
export function perdaDasBarras(barras, barraM, sobraMinimaCm = null) {
  const dec = (v) => Math.round((Number(v) || 0) * 10);
  const lista = Array.isArray(barras) ? barras : [];
  const bD = Math.round((Number(barraM) > 0 ? Number(barraM) : 6) * 1000);
  let cortado = 0; let guardar = 0;
  for (const b of lista) {
    for (const c of b.cortes || []) cortado += dec(c.cm_na_barra != null ? c.cm_na_barra : c.cm);
    const s = Number(b.sobra_cm) || 0;
    const retalho = sobraMinimaCm == null ? b.retalho === true : (s > 0 && s < Number(sobraMinimaCm));
    if (!retalho) guardar += dec(s);
  }
  const total = lista.length * bD;
  const perda = Math.max(0, total - cortado - guardar);
  return {
    barras: lista.length, total_d: total, cortado_d: cortado, guardar_d: guardar, perda_d: perda,
    pct: total > 0 ? Math.round((perda / total) * 10000) / 100 : 0,
    pct_papel: total > 0 ? Math.round((perda / total) * 1000) / 10 : 0,
  };
}

/**
 * 12/12/2026 — a LISTA DOS PERFIS para os limites (Parâmetros → "Perfis — sobra mínima e perda tolerável"): cada material de barra
 * das Estruturas ativas (com o comprimento da barra mais usado no cadastro), os que aparecem nos planos emitidos (o perfil
 * separado por cor — "Bandô Vision — Branco" — é o material "Bandô Vision") e os que já têm limite gravado. A perda do perfil "no
 * último plano" = a do plano emitido MAIS NOVO em que ele aparece (as cores do mesmo material somadas), pela conta do papel
 * (`perdaDasBarras`, com o retalho marcado no plano).
 * @param materiais [{ material, estruturas }]  @param barras Map(chave → Map(comprimento m → nº de cortes))
 * @param planos [{ pedido, versao, quando, perfis }] do mais novo para o mais velho  @param limites os limites gravados (`perfis_limites`)
 * @returns [{ chave, material, origem: 'estrutura'|'plano'|'parametro', estruturas, barra_m, barras_m[], limite, ultimo_plano }]
 */
export function perfisParaOsLimites({ materiais = [], barras = new Map(), planos = [], limites = {} } = {}) {
  const out = new Map();
  const add = (k, nome, origem) => {
    if (!out.has(k)) out.set(k, { chave: k, material: nome, origem, estruturas: 0, barra_m: null, barras_m: [], limite: null, ultimo_plano: null });
    return out.get(k);
  };
  for (const m of materiais || []) {
    const k = chaveMaterial(m.material);
    if (!k) continue;
    const x = add(k, txt(m.material), 'estrutura');
    x.estruturas += Number(m.estruturas) || 0;
    const bs = barras instanceof Map ? barras.get(k) : null;
    if (bs && bs.size) {
      const lista = [...bs.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      x.barra_m = lista[0][0];
      x.barras_m = lista.map(([v]) => v).sort((a, b) => a - b);
    }
  }
  for (const p of planos || []) {
    const doPlano = new Map(); // chave → { total, perda, barras, menor }
    for (const y of p.perfis || []) {
      const nome = txt(y.perfil);
      const base = nome.includes(' — ') ? nome.split(' — ')[0] : nome;
      const k = out.has(chaveMaterial(nome)) ? chaveMaterial(nome) : chaveMaterial(base);
      if (!k) continue;
      const x = add(k, base, 'plano');
      if (x.barra_m == null && Number(y.barra_m) > 0) x.barra_m = Number(y.barra_m);
      if (x.ultimo_plano) continue; // já veio de um plano mais novo
      const pd = perdaDasBarras(y.barras || [], y.barra_m, null);
      const a = doPlano.get(k) || { total: 0, perda: 0, barras: 0, menor: false };
      a.total += pd.total_d; a.perda += pd.perda_d; a.barras += pd.barras;
      if (y.limites && y.limites.arrumacao === 'menor_perda') a.menor = true;
      doPlano.set(k, a);
    }
    for (const [k, a] of doPlano) {
      out.get(k).ultimo_plano = {
        pedido: p.pedido || null, versao: p.versao != null ? Number(p.versao) : null, quando: p.quando || null, barras: a.barras,
        perda_pct: a.total > 0 ? Math.round((a.perda / a.total) * 1000) / 10 : 0, perda_m: r2(a.perda / 1000),
        ...(a.menor ? { menor_perda: true } : {}),
      };
    }
  }
  for (const [k, l] of Object.entries(limites || {})) {
    if (!l || typeof l !== 'object') continue;
    const x = add(k, txt(l.nome) || k, 'parametro');
    x.limite = { sobra_minima_cm: l.sobra_minima_cm != null ? Number(l.sobra_minima_cm) : null, perda_max_pct: l.perda_max_pct != null ? Number(l.perda_max_pct) : null };
  }
  const ordemDaOrigem = { estrutura: 0, plano: 1, parametro: 2 };
  return [...out.values()].sort((a, b) => ordemDaOrigem[a.origem] - ordemDaOrigem[b.origem] || b.estruturas - a.estruturas || a.material.localeCompare(b.material, 'pt-BR'));
}

/**
 * 11/12/2026 — os perfis que DÃO A SEQUÊNCIA, em ordem de prioridade (pedido do cliente: "é o perfil que fica lá em cima que
 * deve ser seguido: bandô vision ou trilho plus e, caso a peça não tenha nenhum dos dois, a ordem do tubo"). `preferido` = os
 * nomes separados por vírgula ("Bandô Vision, Trilho Plus, Tubo"), sem acento/caixa; o nome seguido de um número vale também
 * para os materiais com a medida ("Tubo" = Tubo 32mm, Tubo 40mm… — não o "Tubo Rolete Duo"). Cada nível dá a ordem das peças
 * que NÃO têm corte dos níveis de cima. Só os que o pedido tem; nenhum = null (o automático).
 * @param grupos [{ material }]  @returns { niveis: [{ chaves: [chave], materiais: [nome] }], origem: 'parametro' } | null
 */
export function niveisDaSequencia(grupos, preferido = '') {
  const nomes = String(preferido || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  const mats = new Map();
  for (const g of grupos || []) { const k = chaveMaterial(g && g.material); if (k && !mats.has(k)) mats.set(k, g.material); }
  const usados = new Set(); const niveis = [];
  for (const nome of nomes) {
    const kn = chaveMaterial(nome);
    const casam = kn ? [...mats.keys()].filter((k) => !usados.has(k) && (k === kn || (k.startsWith(`${kn} `) && /\d/.test(k.charAt(kn.length + 1))))) : [];
    if (!casam.length) continue;
    casam.forEach((k) => usados.add(k));
    niveis.push({ chaves: casam, materiais: casam.map((k) => mats.get(k)) });
  }
  return niveis.length ? { niveis, origem: 'parametro' } : null;
}

/**
 * O perfil que DÁ A SEQUÊNCIA das peças (09/12/2026): o escolhido nos Parâmetros (`perfil_guia`, sem acento/caixa) quando o
 * pedido o tem; senão o 1º na ordem do desempate (mais barras no melhor encaixe, mais cortes, nome) — no lote a guia
 * automática é a que custa MENOS barras a mais (`montarProducao` simula cada candidato e usa esta ordem só no empate).
 * Por MATERIAL: com as barras separadas por cor, as filas de todas as cores do material são a guia.
 * @param grupos [{ material, barras, cortes }]  @param preferido o nome do material escolhido ('' = automático)
 * @returns { chave, material, origem: 'parametro' | 'automatico' } | null
 */
export function escolherPerfilGuia(grupos, preferido = '') {
  const ordem = ordemDosCandidatos(grupos);
  if (!ordem.length) return null;
  const kp = chaveMaterial(preferido);
  const m = (kp && ordem.find((x) => x.chave === kp)) || null;
  if (m) return { chave: m.chave, material: m.material, origem: 'parametro' };
  return { chave: ordem[0].chave, material: ordem[0].material, origem: 'automatico' };
}

/** Os materiais candidatos a guia, na ordem do desempate: mais barras (somando as cores), mais cortes, nome. */
export function ordemDosCandidatos(grupos) {
  const porMaterial = new Map();
  for (const g of grupos || []) {
    const k = chaveMaterial(g && g.material);
    if (!k) continue;
    if (!porMaterial.has(k)) porMaterial.set(k, { chave: k, material: txt(g.material), barras: 0, cortes: 0 });
    const m = porMaterial.get(k);
    m.barras += Number(g.barras) || 0; m.cortes += Number(g.cortes) || 0;
  }
  return [...porMaterial.values()].sort((x, y) => y.barras - x.barras || y.cortes - x.cortes || x.material.localeCompare(y.material, 'pt-BR'));
}

/** quantos grupos do tecido à frente podem completar a barra de um grupo (os perfis casados com o tecido) */
export const JANELA_CASADA_PADRAO = 3;

/**
 * 12/12/2026 — OS PERFIS CASADOS COM O TECIDO (relato do cliente com o PED-2026/0025: "tivemos uma falta de casamento entre o
 * corte de tecidos e o corte dos perfis ... se os perfis não estiverem cortados a montagem não consegue montar a peça cortada
 * pelo tecido"). A SEQUÊNCIA das peças no corte dos perfis segue a ORDEM DO CORTE DO TECIDO, grupo a grupo (o rolo, na ordem do
 * documento Corte do tecido; antes de tudo, as peças com o tecido JÁ CORTADO e os perfis por cortar): cortadas as barras de um
 * grupo, as peças dele têm todos os perfis. Dentro do grupo as peças saem na ordem do melhor encaixe do perfil de CIMA (o nível 0 —
 * Bandô Vision…; as peças sem ele pelo nível seguinte, como na sequência de 09/12) e a sobra das barras do grupo é completada com
 * peças dos próximos `janela` grupos — essas saem ANTES do tecido delas, nunca depois. Todos os perfis cortam nesta sequência (a
 * mesma ordem das peças em todos; quem fecha as barras é `encaixarNaSequencia[SemRetalho]`).
 * @param o.grupos  [{ ids: [id da peça], rodada? }] na ordem do corte do tecido (o índice no array é o grupo); com `rodada`, a
 *   janela só completa a barra com peças de grupos da MESMA rodada (15/12/2026)
 * @param o.medidas Map(id → Map(chave do material → a maior medida da peça nele, em cm)) — só as peças com corte a fazer
 * @param o.niveis  [[chave do material]] os perfis que dão a ordem dentro do grupo, em prioridade
 * @param o.utilCm  o que cabe na barra do perfil de cima (a barra menos a ponta) · o.serraCm a espessura do disco
 * @param o.janela  quantos grupos à frente completam a barra (0 = só o próprio grupo)
 * @returns { ids: [id] na ordem do corte, grupoDe: Map(id → índice do grupo em que a peça é cortada), puxadas: quantas peças
 *   saíram num grupo antes do delas }
 */
export function sequenciaCasada({ grupos = [], medidas = new Map(), niveis = [], utilCm = 595, serraCm = 0, janela = JANELA_CASADA_PADRAO } = {}) {
  const util = Number(utilCm) > 0 ? Number(utilCm) : 595;
  const k = Number(serraCm) > 0 ? Number(serraCm) : 0;
  const jan = Math.max(0, Math.min(20, Math.floor(Number(janela) || 0)));
  const nivelDe = (id) => {
    const m = medidas.get(id);
    if (!m) return -1;
    const i = niveis.findIndex((ch) => ch.some((c) => m.has(c)));
    return i < 0 ? niveis.length : i;
  };
  const medidaDe = (id, nv) => {
    const m = medidas.get(id);
    const vs = nv < niveis.length ? niveis[nv].filter((c) => m.has(c)).map((c) => m.get(c)) : [...m.values()];
    return Math.max(0, ...vs.map(Number).filter((x) => x > 0));
  };
  const nivel = new Map(); const grupoOriginal = new Map();
  grupos.forEach((g, gi) => { for (const id of (g && g.ids) || []) { const n = Number(id); if (medidas.has(n) && !grupoOriginal.has(n)) { grupoOriginal.set(n, gi); nivel.set(n, nivelDe(n)); } } });
  const usado = new Set(); const ids = []; const grupoDe = new Map(); let puxadas = 0;
  const pos = new Map([...grupoOriginal.keys()].map((id, i) => [id, i]));
  const desc = (nv) => (a, b) => medidaDe(b, nv) - medidaDe(a, nv) || pos.get(a) - pos.get(b);
  for (let gi = 0; gi < grupos.length; gi += 1) {
    const doGrupo = [...grupoOriginal.keys()].filter((id) => grupoOriginal.get(id) === gi);
    for (let nv = 0; nv <= niveis.length; nv += 1) {
      const proprias = doGrupo.filter((id) => !usado.has(id) && nivel.get(id) === nv).sort(desc(nv));
      if (!proprias.length) continue;
      // o melhor encaixe do grupo (o maior primeiro, na 1ª barra em que couber) — o corte maior que a barra fica numa barra só
      const barras = [];
      for (const id of proprias) {
        const l = Math.min(medidaDe(id, nv), util);
        let b = barras.find((x) => x.livre >= l - 1e-6);
        if (!b) { b = { livre: util, ids: [] }; barras.push(b); }
        b.livre -= l + k; b.ids.push(id);
      }
      // a sobra das barras do grupo com as peças dos próximos grupos (as maiores que couberem)
      // 15/12/2026 — só dos grupos da MESMA RODADA (`rodada` do grupo; sem rodadas, todos): a peça puxada de um rolo da rodada
      // seguinte saía cortada nos perfis uma rodada antes do tecido dela ("a sequência do corte está embaralhada")
      if (jan > 0) {
        const rodadaDoGrupo = (x) => (grupos[x] && grupos[x].rodada != null ? Number(grupos[x].rodada) : null);
        const prox = [...grupoOriginal.keys()].filter((id) => { const g = grupoOriginal.get(id); return g > gi && g <= gi + jan && rodadaDoGrupo(g) === rodadaDoGrupo(gi) && !usado.has(id) && nivel.get(id) === nv && medidaDe(id, nv) <= util; }).sort(desc(nv));
        for (const b of barras) {
          for (const id of prox) {
            if (usado.has(id) || b.ids.includes(id)) continue;
            const l = medidaDe(id, nv);
            if (b.livre >= l - 1e-6) { b.livre -= l + k; b.ids.push(id); usado.add(id); puxadas += 1; }
          }
        }
      }
      for (const b of barras) for (const id of b.ids) { usado.add(id); ids.push(id); grupoDe.set(id, gi); }
    }
  }
  return { ids, grupoDe, puxadas };
}

/**
 * 14/12/2026 — OS PERFIS NA ORDEM EXATA DO CORTE DO TECIDO (pedido do cliente com o PED-2026/0025: "em vez de rodadas, sair na
 * sequência de corte dos rolos, lembrando do corte das cabeças das peças: se bandô, os demais perfis seguem a sequência; se
 * trilho plus, os demais seguem; se tubo, os demais seguem" — para casar as peças na montagem). Parâmetro
 * `perfis_casados_ordem: 'tecido'` (o padrão 'rolo' é a `sequenciaCasada`). A sequência das peças é a do documento Corte do tecido
 * — os grupos na ordem (antes de tudo o tecido JÁ CORTADO), e em cada grupo a ordem das faixas e das peças —, sem o melhor encaixe
 * dentro do rolo e sem adiantar peça de outro rolo: em TODOS os perfis as peças saem na ordem em que saem dos rolos; o perfil de
 * cima de cada peça (a cabeça: bandô, trilho plus ou tubo) é cortado nessa ordem e os demais perfis dela também. A barra fecha onde
 * a peça seguinte não cabe (`encaixarNaSequencia[SemRetalho]`) e pode passar de um rolo ao seguinte.
 * @param grupos [{ ids }] na ordem do corte do tecido  @param medidas Map(id → …) — só as peças com corte de perfil a fazer
 * @returns o mesmo formato de `sequenciaCasada` (`puxadas` = 0)
 */
export function sequenciaDoTecido(grupos = [], medidas = new Map()) {
  const ids = []; const grupoDe = new Map();
  grupos.forEach((g, gi) => { for (const id of (g && g.ids) || []) { const n = Number(id); if (medidas.has(n) && !grupoDe.has(n)) { grupoDe.set(n, gi); ids.push(n); } } });
  return { ids, grupoDe, puxadas: 0 };
}

/**
 * As MARGENS DE PRODUÇÃO do lote: o eco do Núcleo (`parametros.folgas_producao` da lista de materiais, v14.104)
 * ou, com o Núcleo anterior, só a serra dos parâmetros do PCP.
 * `faixa_esquadro_cm` é o CORTE ENTRE MANTAS (o nome da chave é o da v14.104 — o Núcleo v14.105 deu à margem o
 * nome que a fábrica usa). v14.105 — `esquadro_largura_lisa_cm` / `esquadro_largura_sheer_cm`: o ESQUADRO DA
 * LARGURA do rolo (o total das duas laterais); `null` = o Núcleo no ar ainda não tem a margem (anterior à v14.105).
 * @returns { fonte: 'nucleo' | 'pcp', barra_ponta_cm, serra_mm, rolo_ponta_cm, faixa_esquadro_cm, sheer_faixas_cm,
 *            esquadro_largura_lisa_cm, esquadro_largura_sheer_cm, altura_por_tubo_cm{}, largura_lisa_cm, largura_sheer_cm }
 */
export function folgasDoLote(dados, conf) {
  const eco = (dados && dados.parametros && dados.parametros.folgas_producao) || null;
  const n = (v) => (Number(v) > 0 ? Number(v) : 0);
  if (!eco || typeof eco !== 'object') {
    return {
      fonte: 'pcp', barra_ponta_cm: 0, serra_mm: n(conf && conf.serra_mm), rolo_ponta_cm: 0, faixa_esquadro_cm: 0, sheer_faixas_cm: 0,
      esquadro_largura_lisa_cm: null, esquadro_largura_sheer_cm: null,
      altura_por_tubo_cm: {}, largura_lisa_cm: null, largura_sheer_cm: null,
    };
  }
  return {
    fonte: 'nucleo',
    barra_ponta_cm: n(eco.barra_ponta_cm), serra_mm: n(eco.serra_mm), rolo_ponta_cm: n(eco.rolo_ponta_cm),
    faixa_esquadro_cm: n(eco.faixa_esquadro_cm), sheer_faixas_cm: n(eco.sheer_faixas_cm),
    esquadro_largura_lisa_cm: eco.esquadro_largura_lisa_cm != null ? n(eco.esquadro_largura_lisa_cm) : null,
    esquadro_largura_sheer_cm: eco.esquadro_largura_sheer_cm != null ? n(eco.esquadro_largura_sheer_cm) : null,
    altura_por_tubo_cm: (eco.altura_por_tubo_cm && typeof eco.altura_por_tubo_cm === 'object') ? eco.altura_por_tubo_cm : {},
    largura_lisa_cm: eco.largura_lisa_cm != null ? Number(eco.largura_lisa_cm) : null,
    largura_sheer_cm: eco.largura_sheer_cm != null ? Number(eco.largura_sheer_cm) : null,
  };
}

/**
 * 07/12/2026 — o ROLO FÍSICO de um rolo do plano (Núcleo v14.106, `rolos[].bobinas[]`): o rolo do ESTOQUE do PCP
 * (`estoque: { id, codigo, grupo, lote }` + `metros_rolo` = o que ele tinha livre para este pedido) ou um rolo
 * A COMPRAR (`a_comprar`, com o tamanho do cadastro). null = plano sem rolos físicos (Núcleo anterior).
 */
export function roloFisico(b) {
  if (!b || typeof b !== 'object') return null;
  const est = b.estoque && typeof b.estoque === 'object' ? b.estoque : null;
  if (!est && b.comprar !== true) return null;
  return {
    ...(est ? { estoque: { id: est.id != null ? Number(est.id) : null, codigo: String(est.codigo || ''), grupo: est.grupo || null, lote: est.lote || null } } : { a_comprar: true }),
    ...(Number(b.metros_rolo) > 0 ? { metros_rolo: r2(b.metros_rolo) } : {}),
    ...(Array.isArray(b.comodos) && b.comodos.length ? { comodos: [...b.comodos] } : {}),
    ...(Number(b.passo) > 0 ? { passo_cm: r1(Number(b.passo) * 100) } : {}),
  };
}

/**
 * O tecido se compra em ROLOS INTEIROS: a quantidade a comprar é "rolos × metros do rolo".
 *   · sem saldo do Compras (`falta` ausente): os rolos do plano de corte — o Núcleo já encaixou as faixas
 *     nos rolos, uma faixa nunca emendada entre dois;
 *   · com saldo: a FALTA arredondada para cima em rolos (falta zero = nada a comprar);
 *   · sem os metros do rolo: os metros, como antes.
 * @returns { metros_rolo, rolos, metros }
 */
export function compraEmRolos({ metros, bobinas, metros_bobina: metrosBobina, falta } = {}) {
  const m = Number(metrosBobina) > 0 ? Number(metrosBobina) : null;
  if (falta == null) {
    return m && Number(bobinas) > 0
      ? { metros_rolo: m, rolos: Number(bobinas), metros: r2(Number(bobinas) * m) }
      : { metros_rolo: m, rolos: null, metros: r2(Number(metros) || 0) };
  }
  if (!(Number(falta) > 0)) return { metros_rolo: m, rolos: m ? 0 : null, metros: 0 };
  if (!m) return { metros_rolo: null, rolos: null, metros: r2(falta) };
  const rolos = Math.ceil(Number(falta) / m - 1e-9);
  return { metros_rolo: m, rolos, metros: r2(rolos * m) };
}

/** A regra de uma linha do plano do Núcleo em palavras: base L/H/2H + desconto → "largura − 0,6 cm". */
export function regraDaLinhaDoNucleo(l) {
  if (!l || l.medida == null || l.delta == null || !l.base) return null;
  const base = String(l.base).toUpperCase();
  if (!['L', 'H', '2H'].includes(base)) return null;
  // Núcleo v14.107 — sheer com a folga do tubo nas duas camadas: escrito como o cliente fala
  if (l.regra === 'sheer_folga_dobrada' && Number(l.folga) > 0) return `(altura + ${String(Number(l.folga)).replace('.', ',')} cm) × 2`;
  return textoDaRegra({ base: base === 'L' ? 'L' : 'A', vezes: base === '2H' ? 2 : 1, delta: Number(l.delta) });
}

/** Linha de corte do tecido no plano por peça (o Núcleo chama de "Tecido largura" / "Tecido altura"). */
const linhaTecido = (linhas, qual) => (linhas || []).find((l) => new RegExp(`^tecido\\s+${qual}$`, 'i').test(txt(l.comp)) && l.medida != null) || null;

// o que mais a bancada precisa saber da peça e não é medida de corte: os atributos do formulário da venda
// (lado do comando, janela, cor dos componentes, afastamento, revestimento do bandô…) e as medidas extras
const ROTULO_DO_ATRIBUTO = {
  janela: 'Janela', cor_componentes: 'Cor dos componentes', afastamento: 'Afastamento', revestimento_bando: 'Revestimento do bandô',
  altura_comando: 'Altura do comando', curvas_trilho: 'Curvas do trilho', cor_trilho: 'Cor do trilho',
  acionamento_lado: 'Lado do comando', lado: 'Lado do comando', lado_comando: 'Lado do comando',
};
/**
 * Os DETALHES da peça para a montagem: `[{ rotulo, texto }]`. O acabamento já tem campo próprio; valor vazio
 * ou que não é texto/número não entra. `medidas` = as medidas extras da peça, em cm (comando), furos, modelo.
 */
export function detalhesDaPeca(atributos, medidas) {
  const out = [];
  const a = (atributos && typeof atributos === 'object' && !Array.isArray(atributos)) ? atributos : {};
  for (const [k, v] of Object.entries(a)) {
    if (k === 'acabamento') continue;
    const texto = Array.isArray(v) ? v.map((x) => txt(x)).filter(Boolean).join(', ') : (v != null && typeof v !== 'object' ? txt(v) : '');
    if (!texto) continue;
    out.push({ rotulo: ROTULO_DO_ATRIBUTO[k] || txt(k).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), texto: texto.slice(0, 160) });
  }
  const m = (medidas && typeof medidas === 'object' && !Array.isArray(medidas)) ? medidas : {};
  for (const [k, v] of Object.entries(m)) {
    if (v == null || v === '' || typeof v === 'object') continue;
    const n = Number(v);
    if (k === 'comando') out.push({ rotulo: 'Comando', texto: Number.isFinite(n) ? `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} cm` : txt(v) });
    else if (k === 'furos') out.push({ rotulo: 'Furos', texto: txt(v) });
    else out.push({ rotulo: txt(k).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), texto: txt(v).slice(0, 80) });
  }
  return out;
}

/**
 * Os setores que contam como CORTE (do tecido e dos perfis), na ordem de quem manda:
 *   1º os do parâmetro `setores_de_corte` (o PCP escolheu);
 *   2º os marcados "imprime ordem de corte" no cadastro de setores (a regra da Necessidade de materiais);
 *   3º os de nome "Corte…" (fábrica que ainda não marcou nenhum).
 * @returns { ids: number[], nomes: string[], pelo: 'parametro' | 'cadastro' | 'nome' | null }
 */
export function setoresDeCorte(setores, ids = null) {
  const todos = (setores || []).map((s) => ({ id: Number(s.id), nome: txt(s.nome), marcado: s.ordem_corte === true }));
  const sai = (lista, pelo) => ({ ids: lista.map((s) => s.id), nomes: lista.map((s) => s.nome), pelo });
  const pedidos = Array.isArray(ids) ? todos.filter((s) => ids.map(Number).includes(s.id)) : [];
  if (pedidos.length) return sai(pedidos, 'parametro');
  const marcados = todos.filter((s) => s.marcado);
  if (marcados.length) return sai(marcados, 'cadastro');
  const peloNome = todos.filter((s) => /(^|[^a-z])cortes?($|[^a-z])/.test(s.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
  if (peloNome.length) return sai(peloNome, 'nome');
  return sai([], null);
}

// "tecido", "tela" · "perfil", "alumínio", "serra", "barra" — como PALAVRA do nome do setor
const falaNoNome = (nome, palavras) => new RegExp(`(^|[^a-z])(${palavras})($|[^a-z])`).test(txt(nome).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

/**
 * O QUE um setor de corte corta, pelo nome dele:
 *   · `tecido` — nome com "tecido" ou "tela" ("Corte Tecido RL");
 *   · `perfis` — nome com "perfil", "alumínio", "serra" ou "barra" ("Corte Perfil");
 *   · `tudo`   — os demais: a CÉLULA de um produto ("PH50", "Cortina") ou o corte geral ("Corte"), que cortam o
 *     que a peça levar.
 * É a mesma leitura que dá o documento das etiquetas do setor (`sequencia-plano.js`).
 */
export function oQueOSetorCorta(nome) {
  if (falaNoNome(nome, 'tecido|tecidos|tela|telas')) return 'tecido';
  if (falaNoNome(nome, 'perfil|perfis|aluminio|aluminios|serra|serras|barra|barras')) return 'perfis';
  return 'tudo';
}

/**
 * O que a peça TEM PARA CORTAR, pelo plano do lote: `tecido` (está no plano de rolos, ou tem tecido para cortar à
 * parte) e `perfis` (tem corte de barra). `null` = o plano não diz nada da peça (Núcleo fora, peça sem plano) —
 * quem lê trata como "os dois" (o lado seguro: nunca libera a montagem cedo).
 * @param p { cortes?: [...], tecido?: { rolo_m, fora_do_plano } }
 */
export function oQueAPecaCorta(p) {
  const perfis = Array.isArray(p && p.cortes) && p.cortes.length > 0;
  const t = p && p.tecido;
  const tecido = !!(t && (t.rolo_m != null || t.fora_do_plano === true));
  return perfis || tecido ? { tecido, perfis } : null;
}

/**
 * Os setores POR ONDE AS PEÇAS DO PEDIDO PASSAM — as colunas do andamento (a fábrica com células tem setores que
 * um pedido de rolô nunca usa; com todos na tabela ela não cabe na folha):
 *   · peça COM roteiro cadastrado → os setores do roteiro dela;
 *   · peça SEM roteiro → todos os setores, menos os de corte de que ela não precisa: o que só corta o que ela não
 *     tem (o corte de perfil, na troca de tela) e a célula / corte geral quando existe setor próprio para tudo o
 *     que ela tem para cortar (a peça de rolô não passa pela célula da PH50);
 *   · e todo setor em que alguma peça já foi bipada (o que aconteceu sempre aparece).
 * Sem peça nenhuma, ou sem setor de corte identificado, valem todos.
 * @returns number[]  ids dos setores, na ordem em que vieram
 */
export function setoresDasPecas(pecas, setores, { setoresCorte = null } = {}) {
  const todos = (setores || []).map((s) => Number(s.id));
  const lista = pecas || [];
  const corte = setoresDeCorte(setores, setoresCorte);
  if (!lista.length || !corte.ids.length) return todos;
  const corta = new Map(corte.ids.map((sid, i) => [sid, oQueOSetorCorta(corte.nomes[i])]));
  const usados = new Set();
  for (const p of lista) {
    for (const e of p.etapas || []) if (e.inicio || e.fim) usados.add(Number(e.setor_id));
    const roteiro = Array.isArray(p.roteiro) ? p.roteiro.map(Number).filter((x) => Number.isFinite(x)) : [];
    if (roteiro.length) { for (const sid of roteiro) usados.add(sid); continue; }
    const precisa = (p.precisa !== undefined ? p.precisa : oQueAPecaCorta(p)) || { tecido: true, perfis: true };
    const coisas = ['tecido', 'perfis'].filter((c) => precisa[c]);
    // tem setor PRÓPRIO para cada coisa que a peça corta? então a célula / o corte geral não é o caminho dela
    const temProprio = (c) => corte.ids.some((sid) => corta.get(sid) === c);
    const precisaDoGeral = coisas.some((c) => !temProprio(c));
    for (const sid of todos) {
      if (!corta.has(sid)) usados.add(sid);                                   // montagem, embalagem…: todos
      else if (corta.get(sid) === 'tudo') { if (precisaDoGeral) usados.add(sid); }
      else if (coisas.includes(corta.get(sid))) usados.add(sid);
    }
  }
  return todos.filter((sid) => usados.has(sid));
}

/**
 * O ANDAMENTO de um conjunto de peças (uma parte), pela bipagem: por setor, cortadas (o tecido e os perfis
 * que a peça TEM PARA CORTAR já passaram pelos setores de corte — `setoresDeCorte`, `oQueOSetorCorta`,
 * `oQueAPecaCorta`), embaladas (baixa) e guardadas (gaveta).
 * `pode_montar`: a montagem da parte só começa com TODO o tecido e TODOS os perfis dela cortados.
 * @param pecas [{ embalada, guardada, etapas: [{ setor_id, inicio, fim }], roteiro?: [setor_id],
 *                 cortes?: [...], tecido?: { rolo_m, fora_do_plano }, precisa?: { tecido, perfis } | null }]
 *              (`precisa` vence `cortes`/`tecido`; sem nenhum dos três, a peça é tratada como tendo os dois para cortar)
 * @param setores [{ id, nome, ordem?, ordem_corte? }]
 * @param opts.setoresCorte  ids do parâmetro `setores_de_corte` (vazio/ausente = automático)
 */
export function andamentoDasPecas(pecas, setores, { setoresCorte = null } = {}) {
  const lista = pecas || [];
  const feita = (p, sid, campo) => (p.etapas || []).some((e) => Number(e.setor_id) === sid && e[campo]);
  const porSetor = (setores || []).map((s) => ({
    setor_id: Number(s.id), setor: s.nome,
    iniciadas: lista.filter((p) => feita(p, Number(s.id), 'inicio')).length,
    concluidas: lista.filter((p) => feita(p, Number(s.id), 'fim')).length,
  }));
  const av = avaliadorDoCorte(setores, { setoresCorte });
  const corte = av.corte;
  const roteiroDe = av.roteiroDe;
  const corta = av.corta;
  const cortadas = corte.ids.length ? lista.filter(av.estaCortada).length : null;
  const embaladas = lista.filter((p) => p.embalada).length;
  const guardadas = lista.filter((p) => p.guardada).length;
  return {
    setores: porSetor, cortadas,
    // quais setores contaram como corte, e por quê (a tela explica; sem nenhum, "cortadas" fica desconhecido)
    corte: {
      setores: corte.nomes, pelo: corte.pelo,
      // o que cada um corta (a tela explica a regra) e quantas peças estão sem roteiro cadastrado
      o_que: corte.ids.map((sid, i) => ({ setor: corte.nomes[i], corta: corta.get(sid) })),
      sem_roteiro: lista.filter((p) => !roteiroDe(p).length).length,
    },
    pode_montar: cortadas == null ? null : (lista.length > 0 && cortadas === lista.length),
    embaladas, guardadas,
    pronta: lista.length > 0 && embaladas === lista.length,
    na_expedicao: lista.length > 0 && guardadas === lista.length,
  };
}

/**
 * 15/12/2026 — a regra "PEÇA CORTADA" num lugar só: a do andamento (a montagem liberada) e a do quadro "Próximo corte — para
 * casar as peças" (`proximo-corte.js`). `estaCortada(p)` = o tecido E os perfis que a peça tem para cortar já foram cortados
 * (pronta para montar — a montagem liberada); `coisaCortada(p, 'tecido' | 'perfis')` = só aquele lado (a peça "esperando o par"
 * tem um lado só). As duas leem as MESMAS etapas dos setores de corte (bipagem ou baixa do Já cortado).
 * @returns { corte, corta, roteiroDe, estaCortada(p), coisaCortada(p, coisa) → true | false | null (a peça não tem aquilo para
 *            cortar, ou a fábrica não tem setor de corte para aquilo) }
 */
export function avaliadorDoCorte(setores, { setoresCorte = null } = {}) {
  const feita = (p, sid, campo) => (p.etapas || []).some((e) => Number(e.setor_id) === sid && e[campo]);
  const corte = setoresDeCorte(setores, setoresCorte);
  // a posição de cada setor no fluxo (o cadastro traz `ordem`; sem ela, a ordem da lista)
  const posicao = new Map((setores || []).map((s, i) => [Number(s.id), Number.isFinite(Number(s.ordem)) ? Number(s.ordem) : i]));
  const pos = (sid) => (posicao.has(sid) ? posicao.get(sid) : Infinity);
  // o que cada setor de corte corta (tecido · perfis · tudo) — `oQueOSetorCorta`
  const corta = new Map(corte.ids.map((sid, i) => [sid, oQueOSetorCorta(corte.nomes[i])]));
  const serve = (sid, coisa) => corta.get(sid) === 'tudo' || corta.get(sid) === coisa;
  const roteiroDe = (p) => (Array.isArray(p.roteiro) ? p.roteiro.map(Number).filter((x) => Number.isFinite(x)) : []);
  // CORTADA — a pergunta é "o TECIDO e os PERFIS desta peça já foram cortados?":
  //  (a) embalada; ou
  //  (b) para cada coisa que a peça TEM PARA CORTAR (pelo plano: tecido, perfis — a troca de tela e a cortina não
  //      têm corte de perfil), o corte está concluído na bipagem e nenhum setor de corte está começado e por terminar:
  //        · com o ROTEIRO cadastrado: TODOS os setores de corte do roteiro que cortam aquilo;
  //        · SEM roteiro: UM setor de corte que corte aquilo (não se sabe por quais a peça passa — exigir todos
  //          travava a parte para sempre na fábrica que tem células: a peça de rolô nunca passa pela célula da PH50);
  //      ou
  //  (c) já tem etapa concluída num setor que vem DEPOIS do corte dela (seguiu adiante: o corte ficou para trás)
  const estaCortada = (p) => {
    if (p.embalada) return true;
    const roteiro = roteiroDe(p);
    const doRoteiro = roteiro.length ? corte.ids.filter((sid) => roteiro.includes(sid)) : corte.ids;
    const precisa = (p.precisa !== undefined ? p.precisa : oQueAPecaCorta(p)) || { tecido: true, perfis: true };
    // por coisa a cortar, os setores de corte que servem (lista vazia = a fábrica não tem setor de corte para aquilo)
    const porCoisa = ['tecido', 'perfis'].filter((c) => precisa[c]).map((c) => doRoteiro.filter((sid) => serve(sid, c))).filter((l) => l.length);
    const feito = roteiro.length
      ? porCoisa.every((l) => l.every((sid) => feita(p, sid, 'fim')))
      : porCoisa.every((l) => l.some((sid) => feita(p, sid, 'fim')));
    const cortando = corte.ids.some((sid) => feita(p, sid, 'inicio') && !feita(p, sid, 'fim'));
    if (feito && !cortando) return true;
    const depoisDe = porCoisa.length ? Math.max(...porCoisa.map((l) => Math.min(...l.map(pos)))) : -Infinity;
    return (p.etapas || []).some((e) => e.fim && !corte.ids.includes(Number(e.setor_id)) && posicao.has(Number(e.setor_id)) && posicao.get(Number(e.setor_id)) > depoisDe);
  };
  // UM LADO só (tecido ou perfis), pela mesma leitura: embalada; o corte daquilo concluído (com roteiro, em todos os setores de
  // corte do roteiro que o cortam; sem roteiro, num); ou a peça já seguiu adiante do corte daquilo. A peça CORTADA (`estaCortada`)
  // tem os dois lados (o que ela tem) — o "esperando o par" é a peça com um lado só
  const coisaCortada = (p, coisa) => {
    const precisa = (p.precisa !== undefined ? p.precisa : oQueAPecaCorta(p)) || { tecido: true, perfis: true };
    if (!precisa[coisa]) return null;
    if (p.embalada || estaCortada(p)) return true;
    const roteiro = roteiroDe(p);
    const doRoteiro = roteiro.length ? corte.ids.filter((sid) => roteiro.includes(sid)) : corte.ids;
    const l = doRoteiro.filter((sid) => serve(sid, coisa));
    if (!l.length) return null;
    if (roteiro.length ? l.every((sid) => feita(p, sid, 'fim')) : l.some((sid) => feita(p, sid, 'fim'))) return true;
    const depoisDe = Math.min(...l.map(pos));
    return (p.etapas || []).some((e) => e.fim && !corte.ids.includes(Number(e.setor_id)) && posicao.has(Number(e.setor_id)) && posicao.get(Number(e.setor_id)) > depoisDe);
  };
  return { corte, corta, serve, roteiroDe, estaCortada, coisaCortada };
}

/**
 * A ORDEM DE PRIORIDADE das partes: a que o PCP definiu (`ordem`, nomes das partes na ordem de entrega) e,
 * para o que ela não cita, a ordem natural dos nomes ("PARTE 2" antes de "PARTE 10").
 */
export function prioridadeDasPartes(nomes, ordem = null) {
  const naturais = ordenarNomes(new Set(nomes || []));
  const pedida = Array.isArray(ordem) ? ordem.map((x) => txt(x)).filter((x) => naturais.includes(x)) : [];
  const vistos = new Set();
  const out = [];
  for (const n of [...pedida, ...naturais]) if (!vistos.has(n)) { vistos.add(n); out.push(n); }
  return out;
}

/**
 * O que separar para um conjunto de peças (uma parte, ou o pedido): os materiais somados por DESTINO —
 * `producao` (vai para a bancada de montagem) e `instalacao` (só é separado quando a parte sai para
 * instalar) — e o KIT de cada estrutura ("cada peça leva: 1 comando, 2 tampas…"; `varia` = a quantidade
 * depende da medida da peça, como as garras pela largura).
 * @param pecas [{ separar: [{ nome, qtd, un, destino, obs, sku, origem }], estrutura?: { id, nome } }]
 */
export function separacaoDasPecas(pecas) {
  const soma = { producao: new Map(), instalacao: new Map() };
  const kits = new Map();
  for (const p of pecas || []) {
    const lista = p.separar || [];
    if (!lista.length) continue;
    const idKit = p.estrutura ? `e${p.estrutura.id}` : `n${p.produto_nome || p.produto || ''}`;
    if (!kits.has(idKit)) kits.set(idKit, { estrutura: p.estrutura ? p.estrutura.nome : null, produto: p.produto_nome || p.produto || null, origem: p.estrutura ? 'estrutura' : 'nucleo', pecas: 0, itens: new Map() });
    const kit = kits.get(idKit);
    kit.pecas += 1;
    const daPeca = new Map(); // destino|material → quantidade desta peça (o mesmo material pode vir em duas linhas)
    for (const m of lista) {
      const destino = m.destino === 'instalacao' ? 'instalacao' : 'producao';
      const k = `${chaveMaterial(m.nome)}|${m.un || ''}`;
      const alvo = soma[destino];
      if (!alvo.has(k)) alvo.set(k, { nome: m.nome, un: m.un || 'un', qtd: 0, pecas: 0, sku: m.sku || null, obs: m.obs || null, origem: m.origem || 'estrutura' });
      const g = alvo.get(k);
      g.qtd += Number(m.qtd) || 0; g.pecas += 1;
      if (!g.obs && m.obs) g.obs = m.obs;
      if (!g.sku && m.sku) g.sku = m.sku;
      if (g.origem !== (m.origem || 'estrutura')) g.origem = 'misto';
      const ki = `${destino}|${k}`;
      if (!kit.itens.has(ki)) kit.itens.set(ki, { nome: m.nome, un: m.un || 'un', destino, min: Infinity, max: -Infinity, pecas: 0 });
      daPeca.set(ki, (daPeca.get(ki) || 0) + (Number(m.qtd) || 0));
    }
    for (const [ki, qtdDaPeca] of daPeca) {
      const it = kit.itens.get(ki);
      it.min = Math.min(it.min, qtdDaPeca); it.max = Math.max(it.max, qtdDaPeca); it.pecas += 1;
    }
  }
  const lista = (mapa) => [...mapa.values()].map((g) => ({ ...g, qtd: Math.round(g.qtd * 1000) / 1000 })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    separacao: { producao: lista(soma.producao), instalacao: lista(soma.instalacao) },
    kits: [...kits.values()].map((k) => ({
      estrutura: k.estrutura, produto: k.produto, origem: k.origem, pecas: k.pecas,
      itens: [...k.itens.values()].map((it) => {
        // material que nem toda peça do kit leva, ou em quantidades diferentes, "varia" (o total está na separação)
        const varia = it.pecas !== k.pecas || Math.abs(it.max - it.min) > 1e-9;
        return { nome: it.nome, un: it.un, destino: it.destino, ...(varia ? { varia: true, min: it.pecas !== k.pecas ? 0 : it.min, max: it.max } : { qtd: it.max }) };
      }).sort((a, b) => (a.destino === b.destino ? a.nome.localeCompare(b.nome, 'pt-BR') : (a.destino === 'producao' ? -1 : 1))),
    })).sort((a, b) => b.pecas - a.pecas),
  };
}

/**
 * O plano de corte por peça pedido ao Núcleo COMO A VENDA COTOU: a lista de materiais já resolveu cada
 * peça como ela foi vendida (produto efetivo, tubo equiparado, box que não coube, bandô) e diz a variante
 * de corte; o plano por peça resolvia por conta própria (pelo sku do item e o texto do acabamento) e
 * podia sair em OUTRA estrutura. Aqui sai, por peça, o que mandar ao `/plano-corte`:
 *   · `variante` — a da venda; ou, quando o PCP escolheu no item uma Estrutura que diz a que variante
 *     corresponde e ela NÃO é a da venda (intermediária, acoplada), a da Estrutura do item;
 *   · `produto_sku` e `modo` — os da venda (o tubo do produto é o que dá a folga da altura do tecido).
 * Peça que a lista não resolveu (ou troca de tela) fica de fora: o plano resolve como sempre.
 * @returns { [peca_id]: { variante, produto_sku?, modo? } }
 */
export function planoComoAVenda({ itens = [], pecas = [], lista = null, estruturas = [] } = {}) {
  const dados = (lista && lista.data) || null;
  const porRef = new Map(((dados && dados.pecas) || []).map((p) => [String(p.ref), p]));
  const itemPorId = new Map((itens || []).map((it) => [Number(it.id), it]));
  const out = {};
  for (const pc of pecas || []) {
    const item = itemPorId.get(Number(pc.item_id)) || {};
    const lp = porRef.get(`${pc.item_id}:${pc.id}`) || null;
    const resolvida = lp && lp.ok !== false && !lp.so_tecido ? lp : null;
    const daVenda = resolvida && txt(resolvida.variante) ? txt(resolvida.variante) : null;
    const idItem = item.produto_id != null ? Number(item.produto_id) : null;
    const doItem = idItem ? (estruturas || []).find((e) => Number(e.id) === idItem) : null;
    const dele = doItem && Array.isArray(doItem.variantes_nucleo) ? doItem.variantes_nucleo.map((v) => txt(v)).filter(Boolean) : [];
    const peloItem = dele.length > 0 && !(daVenda && dele.includes(daVenda));
    const variante = peloItem ? dele[0] : daVenda;
    if (!variante) continue;
    out[pc.id] = {
      variante,
      ...(resolvida && txt(resolvida.produto_sku) ? { produto_sku: txt(resolvida.produto_sku) } : {}),
      ...(resolvida && (resolvida.modo === 'motor' || resolvida.modo === 'manual') ? { modo: resolvida.modo } : {}),
    };
  }
  return out;
}

/**
 * Junta tudo. Entradas:
 *   itens  — linhas de `pcp_itens` do pedido (id, produto, colecao, cor_tecido, cor_perfil, acionamento,
 *            ambiente, grupo_pedido, observacoes, atributos, qnt)
 *   pecas  — linhas de `pcp_pecas` (id, item_id, numero, cod_barras, largura, altura — em cm —,
 *            conclusao, gaveta_id) + `etapas` opcional [{ setor_id, inicio, fim }]
 *   plano  — a resposta de `calcularPlanoNucleo` (ou null: Núcleo fora)
 *   lista  — a resposta de `listaMateriaisDosPedidos` (ou null)
 *   setores — [{ id, nome, ordem }] ativos, na ordem do roteiro (para o quadro das partes)
 *   porPartes — true/false = o PCP forçou; null = automático (`pedidoPorPartes`)
 */
/** de que cortes (e Estruturas) sai um perfil do Corte dos perfis — só quando informa algo: mais de um nome de corte,
 *  ou o nome do corte não é o do material da barra */
function deDoGrupo(g) {
  const de = [...g.de.entries()].map(([corte, v]) => ({ corte, estruturas: [...v.estruturas].sort((a, b) => a.localeCompare(b, 'pt-BR')), pecas: v.pecas.size }))
    .sort((a, b) => b.pecas - a.pecas || a.corte.localeCompare(b.corte, 'pt-BR'));
  if (!de.length) return null;
  if (de.length === 1 && chaveMaterial(de[0].corte) === chaveMaterial(g.material)) return null;
  return de;
}

/** o "sai de" de um grupo de barras (as de uma rodada): os cortes e as Estruturas das peças que estão nelas */
function deDaRodada(g, barras) {
  const de = new Map();
  for (const b of barras) {
    for (const c of b.cortes || []) {
      for (const [corte, estr] of (g.dePorPeca.get(Number(c.id)) || new Map())) {
        if (!de.has(corte)) de.set(corte, { estruturas: new Set(), pecas: new Set() });
        de.get(corte).estruturas.add(estr); de.get(corte).pecas.add(Number(c.id));
      }
    }
  }
  return deDoGrupo({ de, material: g.material });
}

/**
 * 12/12/2026 — a CHAVE de um rolo do plano do tecido para a baixa por rolo: o código do rolo do estoque ("R-0006") ou, rolo a
 * comprar, "<largura do rolo>|<nº do rolo no documento>" ("3|5"). Em maiúsculas, sem espaço nas pontas.
 */
export function chaveDoRolo(l, r, t = null) {
  const cod = r && r.estoque && r.estoque.codigo != null ? String(r.estoque.codigo).trim() : '';
  if (cod) return cod.toUpperCase();
  const base = `${Number(l && l.largura_rolo) || 0}|${r && r.n != null ? Number(r.n) : '-'}`;
  // 14/12/2026 (R3-03) — o rolo A COMPRAR leva o TECIDO na chave: "rolo 1 de 2,20 m" existe em cada tecido do pedido
  if (!t) return base;
  const n = (x) => String(x == null ? '' : x).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  return `${n(t.colecao)}·${n(t.cor)}|${base}`;
}

/** a chave ANTIGA do rolo a comprar ("<largura>|<nº>", sem o tecido — gravada até a 2026.12.12b) */
export const ehChaveAntigaDoRolo = (k) => /^\d+(?:\.\d+)?\|(?:\d+|-)$/.test(String(k == null ? '' : k).trim());

/**
 * 14/12/2026 (R3-03) — os ROLOS do plano do tecido com a chave de hoje (com o tecido) e a antiga. `resolverRolos(marcados)`
 * casa as chaves marcadas: a de hoje vale como está; a ANTIGA ("2.2|1") vale só se um rolo a comprar do plano tiver aquela
 * largura e nº — se dois tecidos têm, ela é AMBÍGUA e não vale para nenhum (vai em `ambiguas`, para avisar).
 * @returns { rolos: [{ chave, antiga, t, l, r }], resolver(marcados) → { chaves: Set, ambiguas: [], desconhecidas: [] } }
 */
export function rolosDoTecido(retrato) {
  const rolos = [];
  for (const t of (retrato && retrato.tecido) || []) for (const l of t.larguras || []) for (const r of l.rolos || []) {
    const chave = chaveDoRolo(l, r, t);
    if (!rolos.some((x) => x.chave === chave)) rolos.push({ chave, antiga: r && r.estoque && r.estoque.codigo ? null : chaveDoRolo(l, r), t, l, r });
  }
  const resolver = (marcados) => {
    const chaves = new Set(); const ambiguas = []; const desconhecidas = [];
    for (const k0 of marcados || []) {
      const k = String(k0 == null ? '' : k0).trim().toUpperCase();
      if (!k) continue;
      if (rolos.some((x) => x.chave === k)) { chaves.add(k); continue; }
      const velhos = ehChaveAntigaDoRolo(k) ? rolos.filter((x) => x.antiga === k) : [];
      if (velhos.length === 1) chaves.add(velhos[0].chave);
      else if (velhos.length > 1) ambiguas.push(k);
      else desconhecidas.push(k);
    }
    return { chaves, ambiguas, desconhecidas };
  };
  return { rolos, resolver };
}

/**
 * 11/12/2026 — O JÁ CORTADO NÃO MUDA NO REPLANEJAMENTO (pedido do cliente: "se no meio de uma rodada tiver um problema, preciso
 * marcar as peças que já foram cortadas, e a rodada ser recalculada sem alterar as peças que já foram cortadas"). Do plano
 * EMITIDO (`retrato`) e das marcas do PCP (`marcas` = { pecas, rodadas, liberar_pecas, liberar_rodadas }) sai o que fica
 * TRAVADO: a barra de perfil e a faixa de tecido já travadas no plano emitido, a que tem uma peça marcada e a da rodada
 * marcada — menos as liberadas. Barra e faixa vão INTEIRAS (cortada uma peça, a barra — ou a faixa — já foi aberta); a emenda
 * vai com todas as partes. `fixar` = a peça que falta cortar de um cômodo já começado num rolo do estoque vai para esse rolo
 * (a tonalidade). null = nada travado.
 */
export function travadoDoPlano(retrato, marcas, porCoisa = null) {
  if (!retrato || typeof retrato !== 'object') return null;
  const m = marcas && typeof marcas === 'object' ? marcas : {};
  const ids = (x) => new Set((Array.isArray(x) ? x : []).map(Number).filter((n) => Number.isInteger(n) && n > 0));
  const marcadas = ids(m.pecas); const rodadas = ids(m.rodadas); const soltas = ids(m.liberar_pecas); const rodadasSoltas = ids(m.liberar_rodadas);
  // 11/12/2026 — a BAIXA DO CORTE por coisa (`corte-feito.js`): o TECIDO trava só faixas e os PERFIS só barras — pelas
  // rodadas e peças marcadas e pelas peças com o corte registrado no setor (bipagem ou baixa à mão)
  const pc = porCoisa && typeof porCoisa === 'object' ? porCoisa : {};
  const daCoisa = (c) => ({ rodadas: ids(pc[c] && pc[c].rodadas), pecas: ids(pc[c] && pc[c].pecas) });
  const coisa = { tecido: daCoisa('tecido'), perfis: daCoisa('perfis') };
  // 12/12/2026 — a baixa por ROLO do tecido (`chaveDoRolo`) e por BARRA de cada perfil (o nº da barra no plano em vigor): trava
  // exatamente o que foi marcado (a barra cortada de um perfil não trava a barra do outro perfil que ainda não foi cortada)
  // 14/12/2026 (R3-03) — as chaves dos rolos marcados casam pelo rolo do plano (a antiga, sem o tecido, só se não for ambígua)
  const doTecido = rolosDoTecido(retrato);
  const resolvidos = doTecido.resolver(Array.isArray(pc.tecido && pc.tecido.rolos) ? pc.tecido.rolos : []);
  const rolosMarcados = resolvidos.chaves;
  const barrasDe = (x) => {
    const mapa = new Map();
    for (const [perfil, ns] of Object.entries((x && typeof x === 'object' && !Array.isArray(x)) ? x : {})) {
      const k = chaveMaterial(perfil); if (!k) continue;
      if (!mapa.has(k)) mapa.set(k, new Set());
      for (const n of ids(ns)) mapa.get(k).add(n);
    }
    return mapa;
  };
  const barrasMarcadas = barrasDe(pc.perfis && pc.perfis.barras);
  // 14/12/2026 (R3-07) — o que o PCP LIBEROU ("marcou errado") depois de uma reemissão: a peça, o rolo ou a barra que estava
  // travada no plano em vigor volta ao plano (como as `liberar_pecas` das marcas antigas, mas por coisa)
  const lib = (c) => (pc[c] && pc[c].liberar && typeof pc[c].liberar === 'object' ? pc[c].liberar : {});
  const soltasDe = { tecido: ids(lib('tecido').pecas), perfis: ids(lib('perfis').pecas) };
  const rolosSoltos = doTecido.resolver(Array.isArray(lib('tecido').rolos) ? lib('tecido').rolos : []).chaves;
  const barrasSoltas = barrasDe(lib('perfis').barras);
  const bipadasDe = { tecido: ids(pc.tecido && pc.tecido.bipadas), perfis: ids(pc.perfis && pc.perfis.bipadas) };
  const travar = (ja, idsDoEl, rodada, qual, solto = false) => {
    // o liberado ("marcou errado") volta ao plano — menos a faixa/barra com peça BIPADA no setor (R3-07: cortada de verdade)
    const bipada = idsDoEl.some((id) => bipadasDe[qual].has(id));
    if (!bipada && (solto || idsDoEl.some((id) => soltasDe[qual].has(id)))) return false;
    if (idsDoEl.some((id) => soltas.has(id)) || rodadasSoltas.has(Number(rodada))) return false;
    const c = coisa[qual];
    return ja === true || idsDoEl.some((id) => marcadas.has(id) || c.pecas.has(id)) || rodadas.has(Number(rodada)) || c.rodadas.has(Number(rodada));
  };
  const out = { pecas: new Set(), barras: new Map(), faixas: [], tecidoPecas: new Set(), tecidoDaPeca: new Map(), uso: new Map(), fixar: new Map(), tecidoFora: new Set(), rolos_ambiguos: resolvidos.ambiguas };
  const idsDe = (cortes) => (cortes || []).map((c) => Number(c.id)).filter(Boolean);
  for (const x of retrato.perfis || []) {
    const barras = Array.isArray(x.barras) ? x.barras : [];
    const kp = chaveMaterial(x.perfil);
    const marcadasDoPerfil = barrasMarcadas.get(kp) || null;
    const soltasDoPerfil = barrasSoltas.get(kp) || null;
    const marcadaInteira = (b) => !!(marcadasDoPerfil && marcadasDoPerfil.has(Number(b.n)));
    const sim = new Set(barras.filter((b) => travar(b.travada === true || marcadaInteira(b), idsDe(b.cortes), b.rodada, 'perfis', !!(soltasDoPerfil && soltasDoPerfil.has(Number(b.n))))));
    const emendas = new Set(); for (const b of sim) for (const c of b.cortes || []) if (c.emenda) emendas.add(`${c.id}|${c.cm}`);
    if (emendas.size) for (const b of barras) if ((b.cortes || []).some((c) => c.emenda && emendas.has(`${c.id}|${c.cm}`))) sim.add(b);
    if (!sim.size) continue;
    // 14/12/2026 (R3-11) — QUAIS cortes da barra travada foram cortados (`cortado: true`): a barra marcada inteira (ou da rodada
    // marcada), todos; a barra travada por uma PEÇA (marcada, ou com o corte registrado no setor), só os cortes daquela peça — os
    // outros ficam na barra "em uso" e não contam como cortados; a barra que já vinha travada guarda as marcas dela
    const cortouAPeca = (id) => marcadas.has(id) || coisa.perfis.pecas.has(id);
    const inteira = (b) => marcadaInteira(b) || rodadas.has(Number(b.rodada)) || coisa.perfis.rodadas.has(Number(b.rodada));
    const lista = barras.filter((b) => sim.has(b)).map((b) => {
      const tudo = inteira(b);
      return { ...b, cortes: (b.cortes || []).map((c) => ({ ...c, ...((tudo || c.cortado === true || cortouAPeca(Number(c.id))) ? { cortado: true } : {}) })), travada: true };
    });
    // a emenda cortada numa barra: as outras partes dela (em outras barras) também foram cortadas
    const emendaCortada = new Set(); for (const b of lista) for (const c of b.cortes) if (c.emenda && c.cortado) emendaCortada.add(`${c.id}|${c.cm}`);
    if (emendaCortada.size) for (const b of lista) for (const c of b.cortes) if (c.emenda && emendaCortada.has(`${c.id}|${c.cm}`)) c.cortado = true;
    for (const b of lista) for (const id of idsDe(b.cortes)) out.pecas.add(id);
    out.barras.set(kp, { nome: x.perfil, barra_m: Number(x.barra_m) || null, barras: lista });
  }
  // 14/12/2026 (R3-02) — os cortes de perfil de cada peça das barras travadas COMO ESTAVAM no plano emitido (nome do corte e
  // material da barra): é por eles que o corte já cortado é reconhecido no plano de agora quando o material foi renomeado,
  // juntado a outro ou ganhou a cor — a barra segue o material de agora e o corte não é planejado de novo
  if (out.barras.size) {
    out.cortesAntes = new Map();
    for (const p of retrato.pecas || []) {
      const id = Number(p.id);
      if (!out.pecas.has(id) || !Array.isArray(p.cortes)) continue;
      out.cortesAntes.set(id, p.cortes.filter((c) => c && c.cm != null).flatMap((c) => {
        const comp = nomeEVezes(c.comp).nome || txt(c.perfil);
        const qn = Number(c.qtd);
        const vezes = c.qtd === 0 ? 0 : (Number.isFinite(qn) && qn > 0 ? Math.min(QTD_MAX_DO_CORTE, Math.ceil(qn)) : 1);
        return Array.from({ length: vezes }, () => ({ cm: Number(c.cm), comp, material: txt(c.perfil) || comp }));
      }));
    }
  }
  const daPeca = new Map(((retrato.pecas) || []).map((p) => [Number(p.id), p]));
  const comodo = (p) => (p && p.tecido && txt(p.tecido.comodo_plano) ? `${chaveMaterial(p.colecao)}|${chaveMaterial(p.cor)}|${chaveMaterial(p.tecido.comodo_plano)}` : null);
  const comodoNoRolo = new Map();
  // 14/12/2026 (T1-R01) — QUAIS faixas do retrato ficam travadas ("<chave do rolo>#<índice da faixa>"): o "só os perfis" mantém o
  // tecido emitido e tira a marca da faixa liberada (o retrato dela ainda diz travada)
  out.faixasTravadas = new Set();
  for (const t of retrato.tecido || []) for (const l of t.larguras || []) for (const r of l.rolos || []) for (const [fi, f] of (r.faixas || []).entries()) {
    const idsF = idsDe(f.pecas);
    if (!travar(f.travada === true || rolosMarcados.has(chaveDoRolo(l, r, t)), idsF, l.rolo_a_rolo ? r.rodada : f.rodada, 'tecido', rolosSoltos.has(chaveDoRolo(l, r, t)))) continue;
    out.faixasTravadas.add(`${chaveDoRolo(l, r, t)}#${fi}`);
    out.faixas.push({ colecao: t.colecao || null, cor: t.cor || null, largura_rolo: Number(l.largura_rolo), rolo: r, faixa: { ...f, pecas: (f.pecas || []).map((y) => ({ ...y })), travada: true } });
    const est = r.estoque && r.estoque.id != null ? Number(r.estoque.id) : null;
    if (est != null) out.uso.set(est, r2((out.uso.get(est) || 0) + (Number(f.comprimento_m) || 0)));
    for (const id of idsF) {
      out.pecas.add(id); out.tecidoPecas.add(id);
      const p = daPeca.get(id);
      if (p && p.tecido) out.tecidoDaPeca.set(id, p.tecido);
      if (est != null && comodo(p)) comodoNoRolo.set(comodo(p), est);
    }
  }
  if (comodoNoRolo.size) for (const p of retrato.pecas || []) if (!out.tecidoPecas.has(Number(p.id)) && comodoNoRolo.has(comodo(p))) out.fixar.set(Number(p.id), comodoNoRolo.get(comodo(p)));
  // 14/12/2026 (R3-08) — a peça com o tecido FORA do plano de rolos (Romana, painel, peça com emenda…) já cortada: não volta à
  // lista "cortar à parte" nem à compra (a que já vinha cortada no plano emitido, a marcada, a da rodada marcada e a registrada)
  for (const p of retrato.pecas || []) {
    const id = Number(p.id);
    const tp = p && p.tecido;
    if (!tp || tp.fora_do_plano !== true || out.tecidoPecas.has(id)) continue;
    if (travar(tp.travado === true, [id], tp.rodada, 'tecido')) { out.tecidoFora.add(id); out.pecas.add(id); }
  }
  return out.pecas.size ? out : null;
}

/**
 * 14/12/2026 (R3-02) — o MESMO corte de perfil de uma peça antes (no plano emitido) e agora (no plano de agora), quando o material
 * da barra foi renomeado, juntado a outro ou ganhou a cor depois do corte. Casa, em ordem: o mesmo nome do corte e o mesmo
 * material; o mesmo nome do corte (o material da barra mudou); o mesmo material (o corte foi renomeado); o nome (ou material)
 * de antes levado pelos RENOMES de Materiais das estruturas feitos depois da emissão; e, por fim, o corte que SUMIU da peça com
 * o que APARECEU nela (renomeado sem registro) — sempre com a mesma medida. Corte sem par = a peça mudou (fica o aviso de sempre).
 * @param antes [{ cm, comp, material }]  @param agora [{ cm, comp, material }]  @param renomes [{ nome, novo_nome }] (em ordem)
 * @returns Map(índice em `antes` → índice em `agora`)
 */
export function parearCortes(antes, agora, renomes = []) {
  const par = new Map(); const usados = new Set();
  const k = (v) => chaveMaterial(v);
  const mesmaMedida = (a, b) => Math.abs(Number(a.cm) - Number(b.cm)) < 0.05;
  const depois = (nome) => { let n = k(nome); for (const r of renomes || []) if (r && n === k(r.nome) && txt(r.novo_nome)) n = k(r.novo_nome); return n; };
  const nomesAntes = new Set((antes || []).flatMap((a) => [k(a.comp), k(a.material)]));
  const nomesAgora = new Set((agora || []).flatMap((b) => [k(b.comp), k(b.material)]));
  const passos = [
    (a, b) => k(a.comp) === k(b.comp) && k(a.material) === k(b.material),
    (a, b) => k(a.comp) === k(b.comp),
    (a, b) => k(a.material) === k(b.material),
    (a, b) => (depois(a.comp) !== k(a.comp) && depois(a.comp) === k(b.comp)) || (depois(a.material) !== k(a.material) && depois(a.material) === k(b.material)),
    (a, b) => !nomesAgora.has(k(a.comp)) && !nomesAgora.has(k(a.material)) && !nomesAntes.has(k(b.comp)) && !nomesAntes.has(k(b.material)),
  ];
  for (const ok of passos) {
    (antes || []).forEach((a, i) => {
      if (par.has(i)) return;
      const j = (agora || []).findIndex((b, jj) => !usados.has(jj) && mesmaMedida(a, b) && ok(a, b));
      if (j >= 0) { par.set(i, j); usados.add(j); }
    });
  }
  return par;
}

/** as faixas TRAVADAS (já cortadas) voltam ao plano do tecido, no rolo em que foram cortadas, antes das novas */
function juntarTecidoTravado(tecido, travado, registro) {
  const novos = new Map(); const mexidas = new Set();
  const CAMPOS = ['rolo_m', 'rolos_da_largura', 'reservado_cm', 'altura_plano_cm', 'deitada', 'rolo_codigo', 'rolo_id', 'rolo_a_comprar', 'comodo_plano'];
  for (const x of travado.faixas) {
    let t = tecido.find((y) => chaveMaterial(y.colecao) === chaveMaterial(x.colecao) && chaveMaterial(y.cor) === chaveMaterial(x.cor));
    if (!t) { t = { colecao: x.colecao, cor: x.cor, pecas: 0, metros: 0, n_rolos: 0, larguras: [], comodos: [], nomes_parecidos: [] }; tecido.push(t); }
    let l = t.larguras.find((y) => Number(y.largura_rolo) === x.largura_rolo);
    if (!l) {
      l = { largura_rolo: x.largura_rolo, tecido_sku: null, metros: 0, pecas: 0, faixas: 0, rolo_a_rolo: x.rolo.n != null, n_rolos: 0, metros_rolo: Number(x.rolo.metros_rolo) || null, metros_rolo_origem: null, ponta_m: null, comodos: [], rolos: [] };
      t.larguras.push(l); t.larguras.sort((a, b) => a.largura_rolo - b.largura_rolo);
    }
    const est = x.rolo.estoque && x.rolo.estoque.id != null ? Number(x.rolo.estoque.id) : null;
    let r = est != null ? l.rolos.find((y) => y.estoque && Number(y.estoque.id) === est) : (x.rolo.n == null ? l.rolos.find((y) => y.n == null) : novos.get(x.rolo));
    const metros = Number(x.faixa.comprimento_m) || 0;
    if (!r) {
      const { faixas: _f, usado_m: _u, partes: _p, rodada: _r, n: _n, ...resto } = x.rolo;
      r = { ...resto, n: x.rolo.n == null ? null : l.rolos.reduce((s, y) => Math.max(s, Number(y.n) || 0), 0) + 1, usado_m: 0, faixas: [], travado: true };
      l.rolos.push(r);
      if (est == null && x.rolo.n != null) novos.set(x.rolo, r);
      if (r.n != null) { if (l.n_rolos != null) l.n_rolos += 1; if (t.n_rolos != null) t.n_rolos += 1; }
    } else if (est != null && Number(r.metros_rolo) > 0) r.metros_rolo = r2(Number(r.metros_rolo) + metros); // o que ele tinha livre antes do corte
    r.__trav = (r.__trav || 0) + 1;
    r.faixas.splice(r.__trav - 1, 0, x.faixa);
    r.usado_m = r2((Number(r.usado_m) || 0) + metros);
    l.metros = r2(l.metros + metros); l.pecas += x.faixa.pecas.length; l.faixas += 1;
    t.metros = r2(t.metros + metros); t.pecas += x.faixa.pecas.length;
    mexidas.add(l);
    for (const y of x.faixa.pecas) {
      const reg = registro.get(Number(y.id));
      if (!reg) continue;
      const tp = travado.tecidoDaPeca.get(Number(y.id)) || {};
      for (const k of CAMPOS) if (tp[k] !== undefined) reg.tecido[k] = tp[k];
      if (tp.altura_regra === 'plano_de_consumo') Object.assign(reg.tecido, { corte_altura_cm: tp.corte_altura_cm, altura_regra: tp.altura_regra });
      reg.tecido.travado = true;
    }
  }
  for (const l of mexidas) {
    let s = 0;
    for (const r of l.rolos) { delete r.__trav; for (const f of r.faixas) { s += 1; f.n = s; } }
    if (l.rolos_fisicos) Object.assign(l, {
      n_rolos_estoque: l.rolos.filter((r) => r.estoque).length,
      metros_estoque: r2(l.rolos.filter((r) => r.estoque).reduce((n, r) => n + (Number(r.usado_m) || 0), 0)),
      n_rolos_comprar: l.rolos.filter((r) => r.a_comprar).length,
      metros_comprar: r2(l.rolos.filter((r) => r.a_comprar).reduce((n, r) => n + (Number(r.metros_rolo) || 0), 0)),
    });
  }
}

/**
 * 15/12/2026 — o Nº DE CADA RODADA no papel (a mesma regra na página — `carregar` em `pcp/public/assets/js/producao.js` — e nas
 * etiquetas — `sequencia-plano.js`). Plano montado desde a 2026.12.15a: o `numero` da rodada (só as rodadas com o que FALTA cortar
 * ou liberar, 1, 2, 3… sem buraco). Plano emitido antes: a posição entre as rodadas com o que cortar ou liberar e as que o "só os
 * perfis" mantinha (`manter`), como a tela numerava. @returns Map(n da rodada → nº impresso) — a rodada fora do mapa não sai
 */
export function numeracaoDasRodadas(rodadas) {
  const lista = Array.isArray(rodadas) ? rodadas.filter((r) => r && typeof r === 'object') : [];
  const m = new Map();
  if (lista.some((r) => r.numero != null)) {
    for (const r of lista) if (r.numero != null && Number.isFinite(Number(r.numero))) m.set(Number(r.n), Number(r.numero));
    return m;
  }
  let i = 0;
  for (const r of lista) {
    if ((r.tecido || []).length || (r.perfis || []).length || Number(r.fora_do_plano) > 0 || (r.libera || []).length || r.manter === true) m.set(Number(r.n), (i += 1));
  }
  return m;
}

export function montarProducao({ pedido, itens = [], pecas = [], plano = null, lista = null, setores = [], porPartes = null, estruturas = [], cfg = null, ordemPartes = null, barrasConfirmadas = null, travado = null, tecidoEmitido = null } = {}) {
  const conf = cfg || PRODUCAO_CFG_PADRAO;
  const palavras = conf.instalacao_palavras;
  const regrasPorEstrutura = new Map(); // as regras em palavras, uma vez por estrutura
  const regrasDe = (e) => { if (!regrasPorEstrutura.has(e.id)) regrasPorEstrutura.set(e.id, regrasDaEstrutura(e)); return regrasPorEstrutura.get(e.id); };
  // cada aviso diz em que documentos ele IMPRIME (`docs`); `null` = aviso geral do pedido, para quem
  // planeja (sai na Visão geral e na Lista de compra; nos documentos da bancada só aparece na tela)
  const avisos = [];
  const avisar = (texto, docs = null) => { if (!avisos.some((a) => a.texto === texto)) avisos.push({ texto, docs }); };
  const pp = pedidoPorPartes(itens, pecas, porPartes);
  const itensOrd = [...itens].sort((a, b) => Number(a.id) - Number(b.id));
  const seqDoItem = new Map(itensOrd.map((it, i) => [Number(it.id), i + 1]));
  const itemPorId = new Map(itensOrd.map((it) => [Number(it.id), it]));

  const planoPorPeca = new Map();
  for (const amb of (plano && plano.ambientes) || []) for (const p of amb.pecas || []) planoPorPeca.set(Number(p.peca_id), p);
  const dados = (lista && lista.data) || null;
  const listaPorRef = new Map(((dados && dados.pecas) || []).map((p) => [String(p.ref), p]));
  // MARGENS DE PRODUÇÃO — o dono é o Núcleo de Produtos (v14.104: Regras gerais → Margens de produção): o plano
  // de consumo do tecido já vem com elas (corte entre mantas, faixas do sheer, ponta do rolo e — Núcleo v14.105 — o esquadro da largura do rolo) e as barras deste
  // lote usam a MESMA ponta e a MESMA serra da lista de materiais. Núcleo anterior (sem o eco): só a serra do PCP.
  const folgas = folgasDoLote(dados, conf);
  // a sobra de barra que ainda volta ao estoque (parâmetro do PCP); menor que isso é retalho
  folgas.sobra_minima_perfil_cm = Number(conf.consumo && conf.consumo.sobra_minima && conf.consumo.sobra_minima.perfil_cm) || 0;

  // ── as peças, com a mesma identificação em todos os documentos
  const pecasOrd = [...pecas].sort((a, b) => Number(a.item_id) - Number(b.item_id) || Number(a.numero) - Number(b.numero) || Number(a.id) - Number(b.id));
  const registro = new Map();
  for (const pc of pecasOrd) {
    const item = itemPorId.get(Number(pc.item_id)) || {};
    const pl = planoPorPeca.get(Number(pc.id)) || null;
    const lp = listaPorRef.get(`${pc.item_id}:${pc.id}`) || null;
    const linhas = (pl && pl.plano && pl.plano.linhas) || [];
    const tl = linhaTecido(linhas, 'largura'); const ta = linhaTecido(linhas, 'altura');
    // TROCA DE TELA (a venda cotou só o tecido — a lista de materiais do Núcleo diz): o plano de corte por
    // peça não sabe disso e traria os perfis da peça inteira; aqui só o tecido é cortado
    const soTecido = !!(lp && lp.so_tecido);
    const atributos = (item.atributos && typeof item.atributos === 'object' && !Array.isArray(item.atributos)) ? item.atributos : {};

    // A ESTRUTURA DO PCP da peça: a do item (o PCP escolheu) ou a da variante que a VENDA resolveu
    const varianteDaVenda = (lp && lp.variante) || null;
    const variante = (pl && pl.variante) || varianteDaVenda;
    const res = resolverEstrutura({ item, variante: varianteDaVenda || variante, estruturas });
    const est = res.estrutura;
    let pe = null; // a peça pela Estrutura: cortes conferidos com o Núcleo, componentes, erros
    if (est) {
      const calc = calcularPecaPelaEstrutura(est, pc, { palavras, regras: regrasDe(est) });
      const cf = conferirCortes(calc.cortes, linhas, { tolCm: conf.tolerancia_cm });
      pe = { ...calc, cortes: cf.cortes, so_nucleo: cf.so_nucleo, resumo: cf.resumo, tem_nucleo: linhas.length > 0 };
    }
    // de onde saem as medidas de PERFIL impressas: a Estrutura (padrão) ou o Núcleo (parâmetro `fonte_cortes`);
    // sem plano do Núcleo vale a Estrutura, e sem Estrutura o Núcleo
    const pelaEstrutura = !!pe && (conf.fonte_cortes === 'estrutura' || !linhas.length);
    const cortes = []; const medidas = [];
    if (!soTecido && pelaEstrutura) {
      for (const c of pe.cortes) {
        if (c.papel !== 'barra' && c.papel !== 'medida') continue;
        const regra = textoDaRegra(c.regra, c.unidade === 'm' ? 'm' : 'cm');
        if (c.papel === 'barra' && c.cm != null) {
          cortes.push({
            comp: c.nome, perfil: c.perfil, cm: c.cm, qtd: c.qtd, barra_m: c.barra_m, origem: 'estrutura',
            ...(regra ? { regra } : { formula: c.formula }),
            conf: c.conf.situacao,
            ...(c.conf.nucleo && c.conf.nucleo.cm != null && c.conf.situacao !== 'igual' ? { nucleo_cm: c.conf.nucleo.cm } : {}),
          });
        } else {
          medidas.push({
            comp: c.nome, medida: c.valor, unidade: c.unidade, qtd: c.qtd, origem: 'estrutura',
            ...(regra ? { regra } : { formula: c.formula }),
            ...(c.erro ? { erro: c.erro } : {}),
          });
        }
      }
      // o que SÓ o Núcleo tem (linha em texto — "Tamanho dos gomos" —, ou corte que a Estrutura não cadastrou)
      for (const n of pe.so_nucleo) {
        if (ehTecido(n.comp)) continue;
        medidas.push({ comp: n.comp, medida: n.cm, unidade: 'cm', qtd: 1, origem: 'nucleo', ...(n.formula ? { formula: n.formula } : {}) });
      }
    } else if (!soTecido) {
      for (const l of linhas) {
        if (ehTecido(l.comp)) continue;
        const { nome, vezes } = nomeEVezes(l.comp);
        if (l.medida != null) {
          const regra = regraDaLinhaDoNucleo(l);
          cortes.push({ comp: txt(l.comp), perfil: nome, cm: r1(l.medida), qtd: vezes, origem: 'nucleo', ...(regra ? { regra } : {}) });
        } else cortes.push({ comp: txt(l.comp), formula: txt(l.formula) });
      }
    }
    // o TECIDO: a medida impressa é a do Núcleo (o plano de consumo é quem compra o tecido); a Estrutura confere.
    // Sem plano do Núcleo, a da Estrutura.
    const teL = pe ? pe.cortes.find((c) => c.papel === 'tecido_largura') || null : null;
    const teA = pe ? pe.cortes.find((c) => c.papel === 'tecido_altura') || null : null;
    const largPelaEstrutura = !tl && teL && teL.cm != null;
    const altPelaEstrutura = !ta && teA && teA.cm != null;
    // o que SEPARAR para a peça: os componentes da Estrutura do PCP (com o destino — produção ou instalação);
    // peça sem Estrutura: a receita do Núcleo, com o destino pelo nome
    let separar = [];
    if (!soTecido) {
      separar = pe
        ? pe.componentes.map((c) => ({ ...c, origem: 'estrutura' }))
        : ((lp && lp.materiais) || []).filter((m) => m && m.tipo !== 'tecido' && Number(m.qtd) > 0).map((m) => ({
          nome: txt(m.descricao) || txt(m.sku), qtd: Number(m.qtd), un: txt(m.un) || 'un',
          destino: destinoPadrao(m.descricao, palavras), obs: null, sku: m.sku || null, origem: 'nucleo',
        }));
    }
    const avisoDaEstrutura = pe && pe.erros.length ? `Estrutura do PCP «${est.nome}»: ${pe.erros.slice(0, 3).join('; ')}${pe.erros.length > 3 ? '…' : ''}` : null;
    const avisoDoNucleo = (pl && pl.aviso) || (lp && lp.ok === false ? (lp.motivo || lp.error || 'não calculou') : null) || null;
    registro.set(Number(pc.id), {
      id: Number(pc.id),
      item_id: Number(pc.item_id),
      item_seq: seqDoItem.get(Number(pc.item_id)) || null,
      numero: Number(pc.numero) || null,
      etiqueta: txt(pc.cod_barras) || null,
      parte: parteDoItem(item, pp.ativo),
      comodo: comodoDoItem(item, pp.ativo),
      produto: txt(item.produto) || null,
      produto_nome: (pl && pl.produto_nome) || (lp && lp.produto_nome) || null,
      variante,
      plano_nome: (pl && pl.plano && pl.plano.nome) || null,
      // a Estrutura do Produto do PCP que vale para a peça (null = só o plano do Núcleo)
      estrutura: est ? { id: Number(est.id), nome: est.nome, origem: res.origem } : null,
      fonte_cortes: soTecido ? null : (pelaEstrutura ? 'estrutura' : (linhas.length ? 'nucleo' : null)),
      tubo: (pl && pl.tubo_efetivo) || (lp && lp.tubo) || null,
      modo: (pl && pl.modo) || (lp && lp.modo) || null,
      largura_cm: pc.largura != null ? r1(pc.largura) : null,
      altura_cm: pc.altura != null ? r1(pc.altura) : null,
      colecao: txt(item.colecao) || (lp && lp.colecao) || null,
      cor: txt(item.cor_tecido) || (lp && lp.cor) || null,
      cor_perfil: txt(item.cor_perfil) || null,
      acionamento: txt(item.acionamento) || null,
      acabamento: txt(atributos.acabamento) || null,
      observacoes: txt(item.observacoes) || null,
      // o que mais a montagem precisa saber (lado do comando, janela, cor dos componentes, medidas extras…)
      detalhes: detalhesDaPeca(atributos, pc.medidas),
      so_tecido: soTecido,
      // cortes de PERFIL (cm), cada um com o material (`perfil`), a quantidade e a regra em palavras; o tecido
      // vai à parte. `medidas` = o que não é corte de barra (cordas, lâminas, itens só em texto)
      cortes,
      medidas,
      tecido: {
        corte_largura_cm: tl ? r1(tl.medida) : (largPelaEstrutura ? teL.cm : null),
        corte_altura_cm: ta ? r1(ta.medida) : (altPelaEstrutura ? teA.cm : null),
        altura_regra: ta && ta.regra ? String(ta.regra) : (altPelaEstrutura ? 'estrutura' : null),
        // a regra em palavras ("largura − 3 cm" · "2 × altura + 15 cm") e, no painel, quantos panos por peça
        largura_como: tl ? regraDaLinhaDoNucleo(tl) : (largPelaEstrutura ? textoDaRegra(teL.regra) || teL.formula : null),
        altura_como: ta ? regraDaLinhaDoNucleo(ta) : (altPelaEstrutura ? textoDaRegra(teA.regra) || teA.formula : null),
        panos: teL && Number(teL.qtd) > 1 ? Number(teL.qtd) : 1,
        // a conferência com a fórmula da Estrutura do PCP (só quando há as duas)
        conf: pe && pe.tem_nucleo && (teL || teA) ? {
          largura: teL ? teL.conf.situacao : null, altura: teA ? teA.conf.situacao : null,
          pcp_largura_cm: teL ? teL.cm : null, pcp_altura_cm: teA ? teA.cm : null,
        } : null,
        // preenchidos pelo plano do tecido, abaixo
        rolo_m: null, rolo_n: null, rolos_da_largura: null, faixa_n: null, reservado_cm: null, altura_plano_cm: null, deitada: false,
        fora_do_plano: false,
        // a peça sozinha (quando não entra no plano): rolo e metros da própria conta
        largura_rolo_m: lp && Number(lp.largura_rolo) > 0 ? Number(lp.largura_rolo) : null,
        metros: lp && Number(lp.tecido_m) > 0 ? r2(lp.tecido_m) : null,
      },
      materiais: ((lp && lp.materiais) || []).filter((m) => m && m.tipo !== 'tecido'),
      separar,
      aviso: [avisoDoNucleo, avisoDaEstrutura].filter(Boolean).join(' · ') || null,
      embalada: !!pc.conclusao,
      guardada: pc.gaveta_id != null,
      etapas: Array.isArray(pc.etapas) ? pc.etapas : [],
      roteiro: Array.isArray(pc.roteiro) ? pc.roteiro : [],
      // internos (não vão na resposta): a peça pela Estrutura e a resolução
      pe, res, variante_da_venda: varianteDaVenda,
    });
  }
  const todas = [...registro.values()];
  // a PRIORIDADE das partes (a ordem de entrega) e a RODADA de cada uma: num pedido por partes o corte segue
  // por rodadas — primeiro os rolos e as barras que têm peça da 1ª parte, depois os que têm da 2ª… Ao fim da
  // rodada k todas as peças das partes 1…k estão cortadas (um rolo/barra entra na rodada da MENOR parte que
  // ele tem). O plano e o consumo são os mesmos; só a ordem muda.
  // 14/12/2026 (R2-02, Q1-03, Q2-03, Q3-02) — REPLANEJAR SÓ OS PERFIS: o Corte do tecido impresso continua valendo como está, com as
  // RODADAS dele — a sequência e a ordem das partes são as da EMISSÃO (a parte que sumiu guarda o nº da rodada dela, sem peça; a
  // parte NOVA — separada no Comercial e relida, por exemplo — entra depois, nas rodadas seguintes). A ordem das partes (ou a
  // sequência) mudada depois da emissão vale só na reemissão completa
  const mantem = !!(tecidoEmitido && Array.isArray(tecidoEmitido.tecido));
  const daEmissao = mantem && Array.isArray(tecidoEmitido.partes)
    ? [...tecidoEmitido.partes].filter((x) => x && txt(x.parte)).sort((a, b) => (Number(a.rodada) || 0) - (Number(b.rodada) || 0)).map((x) => txt(x.parte)) : null;
  const prioridadeDeAgora = prioridadeDasPartes(todas.map((p) => p.parte), ordemPartes);
  const prioridade = daEmissao && daEmissao.length ? [...daEmissao, ...prioridadeDeAgora.filter((n) => !daEmissao.includes(n))] : prioridadeDeAgora;
  const partesFantasmas = new Set(daEmissao ? daEmissao.filter((n) => !prioridadeDeAgora.includes(n)) : []);
  const rodadaDaParte = new Map(prioridade.map((n, i) => [n, i + 1]));
  const rodadaDe = (parte) => rodadaDaParte.get(parte) || prioridade.length || 1;
  const porRodadas = mantem && tecidoEmitido.sequencia
    ? tecidoEmitido.sequencia === 'partes' && prioridade.length > 1
    : pp.ativo && prioridade.length > 1 && conf.sequencia_de_corte !== 'pedido';

  // ── CORTE DO TECIDO — pedido inteiro, por tecido → largura do rolo → rolo → faixa → peças
  let alturaPeloPlano = 0;
  const tecido = [];
  for (const pt of (dados && dados.plano_tecido) || []) {
    const resumoLargura = new Map((pt.larguras || []).map((l) => [Number(l.largura_rolo), l]));
    const larguras = [];
    for (const rolo of pt.rolos || []) {
      const larg = Number(rolo.largura_rolo);
      const res = resumoLargura.get(larg) || {};
      const temRolos = Array.isArray(rolo.bobinas) && rolo.bobinas.length > 0;
      const grupos = new Map(); // nº do rolo → faixas
      let seq = 0;
      for (const sh of rolo.shelves || []) {
        seq += 1;
        const nRolo = temRolos ? (Number(sh.bobina) || 1) : 1;
        if (!grupos.has(nRolo)) grupos.set(nRolo, []);
        // 07/12/2026 — o ROLO FÍSICO da faixa (Núcleo v14.106): o código do rolo do estoque, ou rolo a comprar
        const fisico = temRolos ? roloFisico(rolo.bobinas.find((x) => Number(x.n) === nRolo)) : null;
        const pecasDaFaixa = [];
        for (const sp of sh.pecas || []) {
          const [, pecaId] = String(sp.ref || '').split(':');
          const reg = registro.get(Number(pecaId));
          const altPlano = Number(sp.altura) > 0 ? r1(Number(sp.altura) * 100) : null;
          const resv = Number(sp.largura) > 0 ? r1(Number(sp.largura) * 100) : null;
          if (reg) {
            Object.assign(reg.tecido, { rolo_m: larg, rolo_n: temRolos ? nRolo : null, rolos_da_largura: temRolos ? rolo.bobinas.length : null, faixa_n: seq, reservado_cm: resv, altura_plano_cm: altPlano, deitada: !!sp.rotacionado });
            if (fisico) Object.assign(reg.tecido, fisico.estoque ? { rolo_codigo: fisico.estoque.codigo, rolo_id: fisico.estoque.id } : { rolo_a_comprar: true });
            // o CÔMODO do plano (o Ambiente da peça sem o nº da janela): é por ele que o plano põe as peças no rolo
            if (fisico && txt(sp.comodo)) reg.tecido.comodo_plano = txt(sp.comodo);
            // a altura de corte é a do plano de corte da peça; se ele ainda não sabe do dobro do sheer
            // (Núcleo anterior à v14.101) vale a do plano de consumo — é a que comprou o tecido
            if (!sp.rotacionado && altPlano && (reg.tecido.corte_altura_cm == null || altPlano - reg.tecido.corte_altura_cm > 30)) {
              if (reg.tecido.corte_altura_cm != null) alturaPeloPlano += 1;
              reg.tecido.corte_altura_cm = altPlano; reg.tecido.altura_regra = 'plano_de_consumo';
            }
          }
          // a página cruza pelo `id` com `pecas[]`; peça que não está na fila leva o que o plano sabe dela
          pecasDaFaixa.push(reg
            ? { id: reg.id }
            : { id: Number(pecaId) || null, parte: txt(sp.ambiente) || null, comodo: txt(sp.ambiente_peca) || null, corte_altura_cm: altPlano, reservado_cm: resv, deitada: !!sp.rotacionado });
        }
        // `comprimento_m` é o que se PUXA do rolo; com as margens de produção ligadas no Núcleo ele é o corte
        // da faixa (a peça mais alta) + o corte entre mantas (`esquadro_cm`, o nome da v14.104) + (no tecido com
        // faixas) o que se perde para bater as faixas
        const faixa = { n: seq, comprimento_m: r2(sh.comprimento), pecas: pecasDaFaixa };
        if (sh.corte != null && Number(sh.corte) < Number(sh.comprimento)) {
          faixa.corte_m = r2(sh.corte);
          if (Number(sh.esquadro) > 0) faixa.esquadro_cm = r1(Number(sh.esquadro) * 100);
          if (Number(sh.casar_faixas) > 0) faixa.faixas_cm = r1(Number(sh.casar_faixas) * 100);
        }
        // v14.106 — tecido com PADRÃO DE FAIXAS (sheer): a manta é um múltiplo do passo (faixa de tecido + faixa de
        // tela) — corta-se sempre na tela, no mesmo ponto do padrão; `passos` = quantos passos tem a manta
        if (Number(sh.passo) > 0) {
          faixa.passo_cm = r1(Number(sh.passo) * 100);
          faixa.passos = Math.round(Number(sh.comprimento) / Number(sh.passo));
        }
        // v14.105 — a peça desta faixa é mais larga que a largura útil do rolo: sai SEM o esquadro da largura
        if (sh.sem_esquadro_largura === true) faixa.sem_esquadro_largura = true;
        grupos.get(nRolo).push(faixa);
      }
      const rolos = [...grupos.entries()].sort((x, y) => x[0] - y[0]).map(([n, faixas]) => {
        const b = temRolos ? (rolo.bobinas.find((x) => Number(x.n) === n) || {}) : {};
        return {
          n: temRolos ? n : null,
          usado_m: temRolos ? r2(b.metros) : r2(faixas.reduce((s, f) => s + f.comprimento_m, 0)),
          ponta_m: temRolos && b.ponta != null ? r2(b.ponta) : null,
          excede: !!b.excede,
          // 07/12/2026 — ROLO FÍSICO (Núcleo v14.106): o rolo do ESTOQUE (código, iguais, lote) com os metros que
          // ele tinha livres para este pedido, ou um rolo A COMPRAR; os cômodos que saem dele e o passo das faixas
          ...(roloFisico(b) || {}),
          faixas,
        };
      });
      larguras.push({
        largura_rolo: larg,
        tecido_sku: res.tecido_sku || null,
        metros: r2(res.comprimento != null ? res.comprimento : rolo.comprimento),
        pecas: Number(res.pecas) || rolos.reduce((s, r) => s + r.faixas.reduce((t, f) => t + f.pecas.length, 0), 0),
        faixas: seq,
        rolo_a_rolo: temRolos,
        n_rolos: temRolos ? rolo.bobinas.reduce((s, b) => s + (Number(b.bobinas) || 1), 0) : (res.bobinas != null ? Number(res.bobinas) : null),
        metros_rolo: Number(rolo.metros_bobina || res.metros_bobina) || null,
        metros_rolo_origem: rolo.metros_bobina_origem || res.metros_bobina_origem || null,
        // o que CABE no rolo: os metros do rolo menos a ponta que não se aproveita (só quando há a margem)
        ...(Number(rolo.metros_uteis || res.metros_uteis) > 0 ? { metros_uteis: r2(Number(rolo.metros_uteis || res.metros_uteis)) } : {}),
        // v14.105 — o ESQUADRO DA LARGURA (Núcleo): o que se corta nas duas laterais do rolo, e a largura útil — é
        // nela que as peças da faixa saem lado a lado (só quando há a margem)
        ...(Number(rolo.esquadro_largura) > 0 && Number(rolo.largura_util) > 0 ? {
          esquadro_largura_cm: r2(Number(rolo.esquadro_largura) * 100),
          largura_util_m: Math.round(Number(rolo.largura_util) * 1000) / 1000,
        } : {}),
        ponta_m: res.ponta_m != null ? r2(res.ponta_m) : null,
        comodos: [...(res.ambientes || [])],
        ...(rolo.rolos_fisicos === true || res.rolos_fisicos === true ? {
          rolos_fisicos: true,
          n_rolos_estoque: rolos.filter((r) => r.estoque).length,
          metros_estoque: r2(rolos.filter((r) => r.estoque).reduce((s, r) => s + (Number(r.usado_m) || 0), 0)),
          n_rolos_comprar: rolos.filter((r) => r.a_comprar).length,
          metros_comprar: r2(rolos.filter((r) => r.a_comprar).reduce((s, r) => s + (Number(r.metros_rolo) || 0), 0)),
        } : {}),
        rolos,
      });
    }
    larguras.sort((a, b) => a.largura_rolo - b.largura_rolo);
    tecido.push({
      colecao: pt.colecao || null, cor: pt.cor || null,
      pecas: Number(pt.pecas) || larguras.reduce((s, l) => s + l.pecas, 0),
      metros: r2(larguras.reduce((s, l) => s + l.metros, 0)),
      n_rolos: larguras.every((l) => l.n_rolos != null) ? larguras.reduce((s, l) => s + l.n_rolos, 0) : null,
      larguras,
      comodos: (pt.ambientes || []).map((a) => ({
        comodo: a.ambiente, largura_rolo: Number(a.largura_rolo), pecas: Number(a.pecas) || 0, partes: a.blocos || [],
        // v14.106 — de que rolo(s) físico(s) sai o cômodo; dividido só entre rolos IGUAIS
        ...(Array.isArray(a.rolos) ? {
          rolos: a.rolos.map((x) => ({ n: Number(x.n), ...(x.codigo ? { codigo: String(x.codigo) } : {}), ...(x.comprar ? { a_comprar: true } : {}) })),
          ...(a.dividido ? { dividido: true, iguais: a.iguais === true } : {}),
          ...(a.sem_iguais ? { sem_iguais: true } : {}),
          // dividido À MÃO: o PCP escolheu o rolo das peças (aba Corte do tecido do lote)
          ...(a.manual ? { manual: true } : {}),
        } : {}),
      })),
      nomes_parecidos: pt.ambientes_parecidos || [],
      // v14.106 — o plano por ROLO FÍSICO: a regra (o cômodo inteiro num rolo), o estoque que o PCP mandou e o
      // padrão das faixas da coleção (a manta é múltiplo de tecido + tela)
      ...(pt.rolos_fisicos === true ? {
        rolos_fisicos: true,
        comodo_no_rolo: pt.comodo_no_rolo === true,
        ...(pt.estoque ? { estoque: {
          recebidos: Number(pt.estoque.recebidos) || 0, usados: Number(pt.estoque.usados) || 0, metros_usados: r2(pt.estoque.metros_usados),
          comprar: { rolos: Number(pt.estoque.comprar && pt.estoque.comprar.rolos) || 0, metros: r2(pt.estoque.comprar && pt.estoque.comprar.metros) },
          ignorados: Array.isArray(pt.estoque.ignorados) ? pt.estoque.ignorados : [],
        } } : {}),
      } : {}),
      ...(pt.faixas_padrao && Number(pt.faixas_padrao.tecido_cm) > 0 && Number(pt.faixas_padrao.tela_cm) > 0 ? {
        faixas_padrao: { tecido_cm: Number(pt.faixas_padrao.tecido_cm), tela_cm: Number(pt.faixas_padrao.tela_cm), passo_cm: r1(Number(pt.faixas_padrao.tecido_cm) + Number(pt.faixas_padrao.tela_cm)) },
      } : {}),
    });
  }
  // 12/12/2026 — REPLANEJAR SÓ OS PERFIS: o plano do tecido é o EMITIDO, inteiro (o papel do Corte do tecido continua valendo —
  // rolos, faixas e peças como foram impressos); a faixa com peça já cortada fica "JÁ CORTADA". Só as barras são refeitas.
  if (tecidoEmitido && Array.isArray(tecidoEmitido.tecido)) {
    tecido.splice(0, tecido.length, ...JSON.parse(JSON.stringify(tecidoEmitido.tecido)));
    const cortadas = travado && travado.tecidoPecas instanceof Set ? travado.tecidoPecas : new Set();
    // 14/12/2026 (T1-R01) — a faixa travada é a que o já cortado de AGORA trava (o liberado volta a cortar, o bipado fica): o retrato
    // emitido diz travada também a faixa que o PCP liberou depois ("marcou errado"). Sem nada travado (travado null), nenhuma.
    const chaves = travado == null ? new Set() : (travado.faixasTravadas instanceof Set ? travado.faixasTravadas : null);
    for (const pe of tecidoEmitido.pecas || []) {
      const reg = registro.get(Number(pe.id));
      if (reg && pe.tecido && typeof pe.tecido === 'object') { const tp = JSON.parse(JSON.stringify(pe.tecido)); delete tp.travado; delete reg.tecido.travado; Object.assign(reg.tecido, tp); }
    }
    for (const t of tecido) for (const l of t.larguras || []) for (const r of l.rolos || []) for (const [fi, f] of (r.faixas || []).entries()) {
      const idsF = (f.pecas || []).map((x) => Number(x.id));
      if (chaves) {
        if (chaves.has(`${chaveDoRolo(l, r, t)}#${fi}`)) f.travada = true; else if (f.travada === true) delete f.travada;
      } else if (f.travada !== true && idsF.some((id) => cortadas.has(id))) f.travada = true;
      if (f.travada === true) for (const id of idsF) { const reg = registro.get(id); if (reg) reg.tecido.travado = true; }
    }
  } else if (travado && travado.faixas && travado.faixas.length) juntarTecidoTravado(tecido, travado, registro);
  // 11/12/2026 — o JÁ CORTADO do tecido: as faixas travadas voltam ao plano, no rolo em que foram cortadas (acima)
  // peças com tecido que NÃO entraram em plano nenhum (Romana, painel, cortina, peça com emenda…): cortar à parte
  const foraDoPlano = todas.filter((p) => p.tecido.rolo_m == null && (p.tecido.metros != null || p.tecido.corte_largura_cm != null));
  for (const p of foraDoPlano) { p.tecido.fora_do_plano = true; p.tecido.rodada = rodadaDe(p.parte); }
  // 14/12/2026 (R3-08) — a peça fora do plano de rolos JÁ CORTADA fica marcada e sai do "cortar à parte" e da compra
  if (travado && travado.tecidoFora instanceof Set && travado.tecidoFora.size) for (const p of foraDoPlano) if (travado.tecidoFora.has(Number(p.id))) p.tecido.travado = true;
  for (const t of tecido) {
    for (const l of t.larguras) {
      // (só os perfis) o tecido emitido fica como foi impresso: rolos, faixas, números e rodadas — nada é recalculado nem renumerado
      if (mantem) continue;
      const parteDaRef = (x) => { const reg = registro.get(Number(x.id)); return reg ? reg.parte : (txt(x.parte) || SEM_PARTE); };
      const rodadaDasPecas = (pecasDaLista) => Math.min(...pecasDaLista.map((x) => rodadaDe(parteDaRef(x))), prioridade.length || 1);
      for (const r of l.rolos) {
        const cont = new Map();
        for (const f of r.faixas) { f.rodada = f.pecas.length ? rodadaDasPecas(f.pecas) : (prioridade.length || 1); for (const x of f.pecas) cont.set(parteDaRef(x), (cont.get(parteDaRef(x)) || 0) + 1); }
        r.partes = [...cont.entries()].sort((a, b) => rodadaDe(a[0]) - rodadaDe(b[0])).map(([parte, n]) => ({ parte, pecas: n }));
        r.rodada = r.faixas.length ? Math.min(...r.faixas.map((f) => f.rodada)) : (prioridade.length || 1);
      }
      if (porRodadas) {
        // a ordem de corte: os rolos pela rodada; sem rolo a rolo (um bloco só de faixas), as faixas pela rodada
        if (l.rolo_a_rolo) l.rolos.sort((a, b) => a.rodada - b.rodada || (Number(a.n) || 0) - (Number(b.n) || 0));
        else for (const r of l.rolos) r.faixas.sort((a, b) => a.rodada - b.rodada || a.n - b.n);
        let seq = 0;
        const novoN = new Map(); // n do Núcleo → n na ordem de corte (os cômodos apontam o rolo pelo n)
        l.rolos.forEach((r, i) => {
          if (r.n != null) { novoN.set(Number(r.n), i + 1); r.n = i + 1; } // rolo 1 = o primeiro a cortar
          for (const f of r.faixas) { seq += 1; f.n = seq; }
        });
        if (novoN.size) {
          for (const cm of t.comodos || []) {
            if (Number(cm.largura_rolo) !== Number(l.largura_rolo) || !Array.isArray(cm.rolos)) continue;
            for (const x of cm.rolos) if (novoN.has(Number(x.n))) x.n = novoN.get(Number(x.n));
          }
        }
      }
      for (const r of l.rolos) {
        for (const f of r.faixas) {
          for (const x of f.pecas) {
            const reg = registro.get(Number(x.id));
            if (reg) Object.assign(reg.tecido, { rolo_n: r.n != null ? r.n : null, faixa_n: f.n, rodada: l.rolo_a_rolo ? r.rodada : f.rodada });
          }
        }
      }
    }
  }
  if (alturaPeloPlano) avisar(`Em ${alturaPeloPlano} peça(s) a altura do tecido do plano de corte era bem menor que a do plano de consumo (tecido sheer, que leva o dobro da altura): vale a do plano de consumo. Atualize o Núcleo de Produtos para a v14.101 para o plano de corte já sair assim.`, ['tecido', 'montagem']);

  // ── CORTE DOS PERFIS — pedido inteiro, por perfil (o MATERIAL da barra), com o plano de barras
  const barraDoNucleo = new Map(((dados && dados.perfis) || []).map((x) => [chaveComp(x.componente), x]));
  const porPerfil = new Map(); // chave do material → { nome, cortes[], barra_m?, regras: Map(texto → peças), origens: Set }
  const porFormula = new Map();
  // pedido com mais de uma COR de perfil: cada cor tem as suas barras (não se corta branco e preto da mesma barra)
  // (só quando DUAS cores ou mais estão informadas; peça sem a cor no item, sozinha, não separa nada)
  const cores = new Set(todas.filter((p) => p.cortes.some((c) => c.cm != null)).map((p) => chaveMaterial(p.cor_perfil)).filter(Boolean));
  const porCor = conf.barras_por_cor !== false && cores.size > 1;
  // perfil SEM COR (tubo de alumínio natural…): serve a qualquer cor, fica numa fila de barras só
  const palavrasSemCor = Array.isArray(conf.barras_sem_cor_palavras) ? conf.barras_sem_cor_palavras : [];
  const semCor = (material) => { const n = chaveMaterial(material); return palavrasSemCor.some((w) => w && n.includes(w)); };
  const cortesAgora = new Map(); // (R3-02) id da peça → os cortes de barra dela agora: { cm, comp, material, k (a fila de barras) }
  for (const p of todas) {
    for (const c of p.cortes) {
      const material = txt(c.perfil) || nomeEVezes(c.comp).nome;
      const nome = porCor && c.cm != null && !semCor(material) ? `${material} — ${txt(p.cor_perfil) || 'sem cor informada'}` : material;
      if (c.cm == null) {
        if (!porFormula.has(nome)) porFormula.set(nome, { perfil: nome, formula: c.formula, pecas: 0 });
        porFormula.get(nome).pecas += 1;
        continue;
      }
      const k = chaveMaterial(nome);
      if (!porPerfil.has(k)) porPerfil.set(k, { nome, material, cores: new Set(), cortes: [], barra_m: null, barras_m: new Set(), regras: new Map(), origens: new Set(), de: new Map(), dePorPeca: new Map() });
      const g = porPerfil.get(k);
      if (txt(p.cor_perfil)) g.cores.add(txt(p.cor_perfil));
      const qn = Number(c.qtd);
      const vezes = c.qtd === 0 ? 0 : (Number.isFinite(qn) && qn > 0 ? Math.min(QTD_MAX_DO_CORTE, Math.ceil(qn)) : 1);
      for (let i = 0; i < vezes; i += 1) g.cortes.push({ cm: c.cm, id: p.id });
      if (!cortesAgora.has(Number(p.id))) cortesAgora.set(Number(p.id), []);
      for (let i = 0; i < vezes; i += 1) cortesAgora.get(Number(p.id)).push({ cm: c.cm, comp: nomeEVezes(c.comp).nome || material, material, k });
      if (Number(c.barra_m) > 0) { g.barras_m.add(Number(c.barra_m)); if (g.barra_m == null) g.barra_m = Number(c.barra_m); }
      const como = c.regra || c.formula || null;
      if (como) g.regras.set(como, (g.regras.get(como) || 0) + 1);
      g.origens.add(c.origem || 'nucleo');
      // 08/12/2026 — DE ONDE SAI a barra: o nome do corte e a Estrutura de cada peça (o "sai de" do Corte dos perfis)
      // (o nome sem o "(×2)" do Núcleo — é o mesmo nome que vira o material)
      const nomeDoCorte = nomeEVezes(c.comp).nome || material;
      const estrDoCorte = p.estrutura && p.estrutura.nome ? p.estrutura.nome : (c.origem === 'nucleo' ? 'plano do Núcleo' : '—');
      if (!g.de.has(nomeDoCorte)) g.de.set(nomeDoCorte, { estruturas: new Set(), pecas: new Set() });
      g.de.get(nomeDoCorte).pecas.add(Number(p.id));
      g.de.get(nomeDoCorte).estruturas.add(estrDoCorte);
      // (por peça, para o "sai de" de cada RODADA: as barras de uma rodada só têm parte das peças)
      if (!g.dePorPeca.has(Number(p.id))) g.dePorPeca.set(Number(p.id), new Map());
      g.dePorPeca.get(Number(p.id)).set(nomeDoCorte, estrDoCorte);
    }
  }
  // 11/12/2026 — o JÁ CORTADO dos perfis: as barras TRAVADAS ficam como foram cortadas e os cortes delas saem das filas; o
  // plano refaz só o que sobra (corte travado que não está mais no pedido = aviso; a barra continua, como foi cortada)
  let cortesQueSairam = 0;
  let barrasQueMudaram = 0; const materiaisQueMudaram = new Set();
  if (travado && travado.barras instanceof Map) {
    // 14/12/2026 (R3-02) — a barra já cortada segue o MATERIAL DE AGORA: material renomeado, juntado a outro (ou com o material da
    // barra trocado) ou separado por cor depois do corte — cada corte travado é reconhecido no plano de agora pela peça, o nome do
    // corte e a medida (`parearCortes`), sai da fila em que está agora e a barra vai para a fila da maioria dos cortes dela. Antes,
    // a barra ficava no nome antigo e os mesmos cortes eram planejados de novo no nome novo (corte em dobro). Sem renome = como antes.
    const antes = travado.cortesAntes instanceof Map ? travado.cortesAntes : new Map();
    const pares = new Map();
    const destino = (id, cm, kAntes) => {
      const ca = antes.get(id); const cn = cortesAgora.get(id);
      if (!ca || !cn) return null;
      if (!pares.has(id)) pares.set(id, { par: parearCortes(ca, cn, travado.renomes || []), usados: new Set() });
      const pp = pares.get(id);
      // o corte de antes: o desta medida que saía da barra deste material (ainda não usado)
      const daBarra = (a) => chaveMaterial(a.material) === kAntes || kAntes.startsWith(`${chaveMaterial(a.material)} — `);
      let i = ca.findIndex((a, ii) => !pp.usados.has(ii) && Math.abs(a.cm - Number(cm)) < 0.05 && daBarra(a));
      if (i < 0) i = ca.findIndex((a, ii) => !pp.usados.has(ii) && Math.abs(a.cm - Number(cm)) < 0.05);
      if (i < 0 || !pp.par.has(i)) return null;
      pp.usados.add(i);
      return cn[pp.par.get(i)].k;
    };
    for (const [k, tb] of travado.barras) {
      for (const b of tb.barras) {
        const alvos = b.cortes.map((c) => (c.emenda && Number(c.emenda) !== 1 ? null : destino(Number(c.id), c.cm, k)));
        const conta = new Map(); for (const x of alvos) if (x) conta.set(x, (conta.get(x) || 0) + 1);
        const maior = Math.max(0, ...conta.values());
        const kb = !conta.size ? k : (conta.get(k) === maior ? k : [...conta.keys()].find((x) => conta.get(x) === maior));
        if (!porPerfil.has(kb)) porPerfil.set(kb, { nome: tb.nome, material: tb.nome, cores: new Set(), cortes: [], barra_m: tb.barra_m, barras_m: new Set(), regras: new Map(), origens: new Set(['travado']), de: new Map(), dePorPeca: new Map() });
        const g = porPerfil.get(kb);
        if (!g.travadas) { g.travadas = []; g.nTravados = 0; }
        g.travadas.push(kb === k ? b : { ...b, perfil_antes: tb.nome });
        if (kb !== k) { barrasQueMudaram += 1; materiaisQueMudaram.add(`«${tb.nome}» → «${g.nome}»`); }
        b.cortes.forEach((c, i) => {
          if (c.emenda && Number(c.emenda) !== 1) return; // a emenda conta uma vez
          g.nTravados += 1;
          // o corte sai da fila em que ele está AGORA (a do material de agora; sem par, a do nome de antes)
          const fila = porPerfil.get(alvos[i] || k);
          const j = fila ? fila.cortes.findIndex((x) => Number(x.id) === Number(c.id) && Math.abs(Number(x.cm) - Number(c.cm)) < 0.05) : -1;
          if (j >= 0) fila.cortes.splice(j, 1); else cortesQueSairam += 1;
        });
      }
    }
  }
  if (barrasQueMudaram) avisar(`JÁ CORTADO: ${barrasQueMudaram} barra(s) já cortada(s) passaram para o material de agora (${[...materiaisQueMudaram].slice(0, 4).join('; ')}${materiaisQueMudaram.size > 4 ? '…' : ''}) — o material foi renomeado ou juntado depois do corte; os cortes delas não são planejados de novo.`, ['partes', 'perfis']);
  if (travado && Array.isArray(travado.rolos_ambiguos) && travado.rolos_ambiguos.length) avisar(`JÁ CORTADO: a baixa do rolo ${travado.rolos_ambiguos.join(', ')} foi gravada antes de a chave do rolo a comprar levar o tecido, e o pedido tem esse rolo em mais de um tecido — ela NÃO foi aplicada a nenhum. Marque de novo, em «Já cortado», o rolo certo (com o tecido).`, ['partes', 'tecido']);
  if (cortesQueSairam) avisar(`JÁ CORTADO: ${cortesQueSairam} corte(s) de perfil das barras travadas não estão mais no pedido com a mesma medida (a peça mudou ou saiu): as barras continuam no plano como foram cortadas — confira na bancada.`, ['partes', 'perfis']);
  const sobraMinimaCm = Number(conf.consumo && conf.consumo.sobra_minima && conf.consumo.sobra_minima.perfil_cm) || 0;
  const grupos = [...porPerfil.values()].filter((g) => g.cortes.length || (g.travadas && g.travadas.length));
  // 12/12/2026 — OS LIMITES POR PERFIL (Parâmetros → "Perfis — sobra mínima e perda tolerável"; decisão do cliente): a SOBRA MÍNIMA
  // do perfil vale no lugar da geral em tudo (o encaixe sem retalho, o que volta ao estoque, o retalho no papel, o custo real) e o
  // TETO da perda decide se a arrumação especial vale para ele (abaixo, `comTeto`). Perfil sem limite = como sempre, byte a byte.
  // A chave é o MATERIAL da barra (sem a cor: com as barras separadas por cor, a cor não muda o limite).
  const limitesCfg = (conf.perfis_limites && typeof conf.perfis_limites === 'object' && !Array.isArray(conf.perfis_limites)) ? conf.perfis_limites : {};
  const temLimites = Object.keys(limitesCfg).length > 0;
  const numLimite = (v, max) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
  const limiteDe = (g) => {
    if (!temLimites || !g) return null;
    const m = txt(g.material);
    const l = limitesCfg[chaveMaterial(m)] || (m.includes(' — ') ? limitesCfg[chaveMaterial(m.split(' — ')[0])] : null) || null;
    if (!l || typeof l !== 'object') return null;
    const sobra = numLimite(l.sobra_minima_cm, 600); const teto = numLimite(l.perda_max_pct, 100);
    return sobra == null && teto == null ? null : { sobra_minima_cm: sobra, perda_max_pct: teto };
  };
  const sobraMinDe = (g) => { const l = limiteDe(g); return l && l.sobra_minima_cm != null ? l.sobra_minima_cm : sobraMinimaCm; };
  const tetoDe = (g) => { const l = limiteDe(g); return l ? l.perda_max_pct : null; };
  const doNucleoDe = (g) => barraDoNucleo.get(chaveComp(g.material)) || null;
  // o comprimento da barra: o do corte na Estrutura do PCP; senão o do cadastro do Núcleo; senão 6 m
  const barraMDe = (g) => { const dn = doNucleoDe(g); return g.barra_m || (dn && Number(dn.barra_m) > 0 ? Number(dn.barra_m) : 6); };
  const margensDaBarra = { serraCm: folgas.serra_mm / 10, pontaCm: folgas.barra_ponta_cm };
  const rodadaDaPeca = (id) => rodadaDe((registro.get(Number(id)) || {}).parte);
  // a RODADA da barra = a menor parte que ela tem; num pedido por partes as barras saem nessa ordem
  const daRodada = (e) => {
    for (const b of e.barras) if (b.rodada == null) b.rodada = Math.min(...b.cortes.map((c) => rodadaDaPeca(c.id)), prioridade.length || 1);
    if (porRodadas) { e.barras.sort((a, b) => a.rodada - b.rodada || a.n - b.n); e.barras.forEach((b, i) => { b.n = i + 1; }); }
    return e;
  };
  // 14/12/2026 (R2-03) — a barra já cortada guarda a rodada da emissão; com as partes mudadas depois (menos rodadas), ela ficava numa
  // rodada que não existe mais: sumia do Corte dos perfis e a parte dela nunca era "liberada". Fora das rodadas de agora = a rodada
  // das peças dela agora (a menor, como as barras novas)
  const nRodadas = prioridade.length || 1;
  const naRodadaDeAgora = (b) => (!porRodadas || (Number(b.rodada) >= 1 && Number(b.rodada) <= nRodadas) ? b
    : { ...b, rodada: Math.min(...(b.cortes || []).map((c) => rodadaDaPeca(c.id)), nRodadas) });
  // o melhor encaixe de cada perfil (o de sempre: o maior corte primeiro, na primeira barra em que couber)
  const ffd = new Map(grupos.map((g) => [g, encaixarBarras(g.cortes, barraMDe(g) * 100, margensDaBarra)]));
  // 10/12/2026 — SOBRA MÍNIMA ("tivemos muita perda"): com a sobra mínima de perfil nos Parâmetros, o plano arruma os
  // cortes para não deixar RETALHO — sem barra a mais; também nos perfis que seguem a sequência. `perfis_evita_retalho:
  // false` (ou sobra mínima zero) = o encaixe de sempre.
  // (com os limites por perfil: a arrumação vale quando a sobra mínima geral OU a de algum perfil é maior que zero; cada perfil
  // é arrumado com a dele — com zero, a arrumação não mexe nele)
  const evitaRetalho = conf.perfis_evita_retalho !== false && (sobraMinimaCm > 0 || grupos.some((g) => sobraMinDe(g) > 0));
  const arrumado = evitaRetalho
    ? new Map(grupos.map((g) => [g, semRetalhoNasBarras(ffd.get(g), barraMDe(g) * 100, { ...margensDaBarra, sobraMinimaCm: sobraMinDe(g) })]))
    : ffd;
  const melhor = evitaRetalho ? arrumado : ffd;
  // (cópia das barras: a simulação de uma guia não pode mexer no encaixe que outra simulação ainda vai usar)
  const copia = (e) => ({ ...e, barras: e.barras.map((b) => ({ ...b })) });
  // o retalho de um plano, em décimos de cm (a sobra impressa acima de zero e abaixo da mínima)
  // (a sobra mínima de CADA perfil: `encs` = Map(grupo → encaixe))
  const retalhoDe = (encs) => [...encs.entries()].reduce((s, [g, e]) => { const S = sobraMinDe(g); return s + e.barras.reduce((t, b) => t + (b.sobra_cm > 0 && b.sobra_cm < S ? Math.round(b.sobra_cm * 10) : 0), 0); }, 0);
  // 09/12/2026 — A MESMA SEQUÊNCIA EM TODOS OS PERFIS (pedido do cliente: "se são cortes do mesmo produto devem sair juntos
  // na mesma sequência"): o perfil-guia fica com o melhor encaixe e os demais seguem a ORDEM das peças dele, rodada por
  // rodada — a peça da 1ª barra do bandô sai também nas primeiras barras do tubo, da base e do rolete. Custa algumas
  // barras a mais (o encaixe na ordem não escolhe as peças que fecham a barra). A guia: a escolhida nos Parâmetros
  // (`perfil_guia`) quando o pedido a tem; senão a que custa MENOS barras a mais — cada material é simulado como guia
  // (revisão de 09/12: "o de mais barras" escolhia, por exemplo, a guia lateral do box, cortada pela ALTURA, e os perfis
  // cortados pela largura pagavam barras a mais; e trocava de guia com poucas peças sem bandô). Empate: o de mais barras,
  // mais cortes, nome. `perfis_mesma_sequencia: false` volta ao melhor encaixe de cada perfil, cada um na sua ordem.
  const materiais = new Set(grupos.map((g) => chaveMaterial(g.material)));
  // 11/12/2026 — A ORDEM PARA A SERRA (pedido do cliente: "na serra de corte, quanto mais medidas iguais na sequência mais
  // rápido serão os cortes, por mais que haja um pouco mais de perda"): cada troca de medida é o batente da serra mudando
  // de lugar. `medidaDoCorte` = a medida que vai ao batente (décimos de cm; a parte da emenda pela medida na barra)
  const medidaDoCorte = (c) => Math.round(Number(c.emenda ? (c.cm_na_barra != null ? c.cm_na_barra : c.cm) : c.cm) * 10);
  const trocasDoEncaixe = (e) => { let n = 0; let ant = null; for (const b of e.barras) for (const c of b.cortes) { const k = medidaDoCorte(c); if (k !== ant) { n += 1; ant = k; } } return n; };
  const trocasDe = (p) => [...p.encaixes.values()].reduce((s, e) => s + trocasDoEncaixe(e), 0);
  // (a) PELA MEDIDA: em cada rodada as peças em ordem de medida — o nível do perfil de cima (bandô, trilho plus, tubo), da
  // maior para a menor, e no empate as medidas dos outros perfis — e TODOS os perfis cortam nessa ordem: medidas iguais
  // seguidas em todos (a mesma sequência de sempre). Custa barras: o perfil de cima deixa de ter o melhor encaixe.
  const medidasDaPeca = new Map(); // id → Map(material → a maior medida da peça nele)
  for (const g of grupos) {
    const k = chaveMaterial(g.material);
    for (const c of g.cortes) {
      const id = Number(c.id);
      if (!medidasDaPeca.has(id)) medidasDaPeca.set(id, new Map());
      const m = medidasDaPeca.get(id); m.set(k, Math.max(m.get(k) || 0, Number(c.cm) || 0));
    }
  }
  const materiaisEmOrdem = [...materiais].sort();
  const posDaPeca = new Map(todas.map((p, i) => [Number(p.id), i]));
  const blocosPelaMedida = (niveis) => {
    const blocos = (porRodadas ? prioridade.map((_, i) => i + 1) : [null]).map((r) => ({ rodada: r, ids: [] }));
    const blocoDe = (r) => blocos[porRodadas ? Math.min(Math.max(Number(r) || 1, 1), blocos.length) - 1 : 0];
    const chave = new Map([...medidasDaPeca].map(([id, m]) => {
      let i = niveis.findIndex((ch) => ch.some((k) => m.has(k)));
      if (i < 0) i = niveis.length;
      const doNivel = i < niveis.length ? niveis[i].filter((k) => m.has(k)).map((k) => m.get(k)) : [...m.values()];
      return [id, [i, -Math.max(...doNivel), ...materiaisEmOrdem.map((k) => (m.has(k) ? -m.get(k) : 1)), posDaPeca.has(id) ? posDaPeca.get(id) : Infinity, id]];
    }));
    const ids = [...chave.keys()].sort((a, b) => { const x = chave.get(a); const y = chave.get(b); for (let j = 0; j < x.length; j += 1) if (x[j] !== y[j]) return x[j] < y[j] ? -1 : 1; return 0; });
    for (const id of ids) blocoDe(rodadaDaPeca(id)).ids.push(id);
    return blocos;
  };
  const candidatosDaSerra = (gs) => gs.some((g) => g.cortes.length > 1);
  const naSequenciaDosBlocos = (g, evita, blocos) => {
    const o = { ...margensDaBarra, blocos };
    return daRodada(evita ? encaixarNaSequenciaSemRetalho(g.cortes, barraMDe(g) * 100, { ...o, sobraMinimaCm: sobraMinDe(g) }) : encaixarNaSequencia(g.cortes, barraMDe(g) * 100, o));
  };
  // (b) REORDENADA (sem barra a mais): o encaixe pronto, com as barras do mesmo padrão juntas em cada rodada (as de medida
  // maior primeiro) e, em cada barra, os cortes iguais juntos, começando pela medida em que a barra anterior terminou
  const paraSerra = (e) => {
    const padrao = (b) => b.cortes.map(medidaDoCorte).sort((x, y) => y - x);
    const rd = (b) => (porRodadas ? Number(b.rodada) || 0 : 0);
    const cmp = (a, b) => {
      if (rd(a) !== rd(b)) return rd(a) - rd(b);
      const x = padrao(a); const y = padrao(b);
      for (let i = 0; i < Math.max(x.length, y.length); i += 1) { const d = (y[i] == null ? -1 : y[i]) - (x[i] == null ? -1 : x[i]); if (d) return d; }
      return a.n - b.n;
    };
    let ant = null;
    const barras = [...e.barras].sort(cmp).map((b, i) => {
      const runs = new Map(); for (const c of b.cortes) { const k = medidaDoCorte(c); if (!runs.has(k)) runs.set(k, []); runs.get(k).push(c); }
      const ks = [...runs.keys()].sort((x, y) => y - x);
      if (ant != null && runs.has(ant)) { ks.splice(ks.indexOf(ant), 1); ks.unshift(ant); }
      const cortes = ks.flatMap((k) => runs.get(k));
      if (cortes.length) ant = medidaDoCorte(cortes[cortes.length - 1]);
      return { ...b, n: i + 1, cortes };
    });
    return { ...e, barras };
  };
  /**
   * os perfis seguindo a guia `chave`: { encaixes: Map(grupo → encaixe), mais: barras a mais que o melhor encaixe, retalho }
   * `evita` = sem retalho nos que seguem; `guiaArrumada` = a guia com a arrumação sem retalho (as duas são simuladas: a
   * arrumação da guia muda a ordem das peças que os outros seguem)
   */
  // (12/12/2026 — `guiaForcada` = Map(grupo → encaixe): o perfil-guia num encaixe dado — o de menor perda, quando a guia passa do
  // teto da perda dela; os outros perfis seguem a ordem das peças NESSE encaixe)
  const seguir = (niveis, evita = false, guiaArrumada = false, serra = null, guiaForcada = null) => {
    if (serra === 'medida') {
      const blocosM = blocosPelaMedida(niveis);
      const encsM = new Map(); let maisM = 0;
      for (const g of grupos) { const e = naSequenciaDosBlocos(g, evita, blocosM); maisM += e.n_barras - (evita ? arrumado : ffd).get(g).n_barras; encsM.set(g, e); }
      return { encaixes: encsM, mais: maisM, retalho: evita ? retalhoDe(encsM) : 0 };
    }
    const comSerra = serra === 'reordenar' ? paraSerra : (x) => x;
    // `niveis` = [[chave do material]] em ordem de prioridade: o 1º fica com o melhor encaixe; cada nível seguinte dá a ordem
    // (pelo melhor encaixe DELE) só das peças sem corte dos níveis de cima, e corta como os outros perfis: na sequência
    const ehDaGuia = (g) => niveis[0].includes(chaveMaterial(g.material));
    const base = evita ? arrumado : ffd;
    const encs = new Map();
    for (const g of grupos.filter(ehDaGuia)) encs.set(g, comSerra(daRodada(copia((guiaForcada && guiaForcada.get(g)) || (guiaArrumada ? arrumado : ffd).get(g)))));
    // a sequência: as peças na ordem das barras da guia (com as cores separadas, uma fila de cada vez), rodada por rodada;
    // a peça sem corte da guia (trilho plus num pedido de bandô…) entra no fim da rodada da parte dela, na ordem dos itens
    const blocos = (porRodadas ? prioridade.map((_, i) => i + 1) : [null]).map((r) => ({ rodada: r, ids: [] }));
    const blocoDe = (r) => blocos[porRodadas ? Math.min(Math.max(Number(r) || 1, 1), blocos.length) - 1 : 0];
    const naSequencia = new Set();
    // 14/12/2026 (R2-07) — a peça que já teve o corte da GUIA cortado (barra travada) entra na sequência na ordem das barras cortadas
    // da guia, no começo da rodada dela — antes ia para o fim da rodada, e os outros perfis dela (os que faltam) ficavam para o fim
    for (const g of grupos.filter(ehDaGuia)) {
      for (const b of [...(g.travadas || [])].sort((x, y) => Number(x.n) - Number(y.n))) {
        for (const c of b.cortes || []) { const id = Number(c.id); if (!naSequencia.has(id)) { naSequencia.add(id); blocoDe(naRodadaDeAgora(b).rodada).ids.push(id); } }
      }
    }
    niveis.forEach((chaves, i) => {
      const ordem = new Map();
      for (const g of grupos.filter((x) => chaves.includes(chaveMaterial(x.material)))) {
        if (i === 0) { ordem.set(g, encs.get(g)); continue; }
        const cortes = g.cortes.filter((c) => !naSequencia.has(Number(c.id)));
        if (!cortes.length) continue;
        const e0 = encaixarBarras(cortes, barraMDe(g) * 100, margensDaBarra);
        ordem.set(g, comSerra(daRodada(evita && guiaArrumada ? semRetalhoNasBarras(e0, barraMDe(g) * 100, { ...margensDaBarra, sobraMinimaCm: sobraMinDe(g) }) : e0)));
      }
      const filas = [...ordem.keys()].sort((x, y) => ordem.get(y).n_barras - ordem.get(x).n_barras || x.nome.localeCompare(y.nome, 'pt-BR'));
      for (const g of filas) {
        for (const b of ordem.get(g).barras) {
          for (const c of b.cortes) { const id = Number(c.id); if (!naSequencia.has(id)) { naSequencia.add(id); blocoDe(b.rodada).ids.push(id); } }
        }
      }
    });
    const comPerfil = new Set(grupos.flatMap((g) => g.cortes.map((c) => Number(c.id))));
    for (const p of todas) if (comPerfil.has(Number(p.id)) && !naSequencia.has(Number(p.id))) { naSequencia.add(Number(p.id)); blocoDe(rodadaDaPeca(p.id)).ids.push(Number(p.id)); }
    let mais = 0;
    for (const g of grupos.filter(ehDaGuia)) mais += encs.get(g).n_barras - base.get(g).n_barras;
    for (const g of grupos.filter((x) => !ehDaGuia(x))) {
      const e = naSequenciaDosBlocos(g, evita, blocos);
      mais += e.n_barras - base.get(g).n_barras;
      encs.set(g, e);
    }
    return { encaixes: encs, mais, retalho: evita ? retalhoDe(encs) : 0, guiaArrumada };
  };
  /** o plano dos perfis: { guia, encaixes, mais } — `evita` = sem retalho (sem barra a mais: o número de barras decide antes) */
  const planoDosPerfis = (evita, serra = null) => {
    const base = evita ? arrumado : ffd;
    const candidatos = grupos.filter((g) => g.cortes.length).map((g) => ({ material: g.material, barras: ffd.get(g).n_barras, cortes: g.cortes.length }));
    if (conf.perfis_mesma_sequencia === false || materiais.size <= 1 || !candidatos.length) {
      // cada perfil na sua ordem (pela medida: as peças dele, da maior medida para a menor)
      const um = (g) => (serra === 'medida' ? naSequenciaDosBlocos(g, evita, blocosPelaMedida([[chaveMaterial(g.material)]]))
        : (serra === 'reordenar' ? paraSerra : (x) => x)(daRodada(copia(base.get(g)))));
      return { guia: null, mais: 0, encaixes: new Map(grupos.map((g) => [g, um(g)])) };
    }
    const melhorQue = (r, m) => !m || r.mais < m.mais || (r.mais === m.mais && r.retalho < m.retalho);
    const daGuia = (niveis) => (serra === 'medida' ? [seguir(niveis, evita, false, 'medida')]
      : (evita ? [seguir(niveis, true, false, serra), seguir(niveis, true, true, serra)] : [seguir(niveis, false, false, serra)])).reduce((m, r) => (melhorQue(r, m) ? r : m), null);
    const porParametro = niveisDaSequencia(candidatos, conf.perfil_guia);
    if (porParametro) return { guia: porParametro, ...daGuia(porParametro.niveis.map((n) => n.chaves)) };
    let melhorGuia = null;
    for (const m of ordemDosCandidatos(candidatos)) {
      const r = daGuia([[m.chave]]);
      if (!melhorGuia || melhorQue(r, melhorGuia.r)) melhorGuia = { m, r };
    }
    return { guia: { niveis: [{ chaves: [melhorGuia.m.chave], materiais: [melhorGuia.m.material] }], origem: 'automatico' }, ...melhorGuia.r };
  };
  const somaDasBarras = (encs) => [...encs.values()].reduce((s, e) => s + e.n_barras, 0);
  const normal = planoDosPerfis(evitaRetalho);
  // 12/12/2026 — OS PERFIS CASADOS COM O TECIDO (relato do cliente com o PED-2026/0025: o tecido de dois rolos cortado e as
  // primeiras barras de cada perfil cortadas não formavam peças — "se os perfis não estiverem cortados a montagem não consegue
  // montar a peça cortada pelo tecido"). A ORDEM DO CORTE DO TECIDO, grupo a grupo, é a travessia do documento Corte do tecido
  // (`sequencia-plano.js`): rodada → tecido → largura do rolo → rolo (sem rolo a rolo: as faixas da rodada) → faixa → peça; no
  // fim da rodada, as peças sem rolo do tecido (fora do plano de rolos, ou sem tecido), pela parte delas. Antes de tudo, as
  // peças com o tecido JÁ CORTADO e algum perfil por cortar — é o que a montagem espera agora.
  const cortadoNoTecido = (id) => { const reg = registro.get(Number(id)); return !!(reg && reg.tecido && reg.tecido.travado === true); };
  const gruposDoTecido = () => {
    const out = []; const comGrupo = new Set();
    for (const k of (porRodadas ? prioridade.map((_, i) => i + 1) : [null])) {
      tecido.forEach((t, ti) => {
        for (const l of t.larguras || []) {
          if (l.rolo_a_rolo) {
            for (const r of l.rolos || []) {
              if (k != null && r.rodada !== k) continue;
              const ids = (r.faixas || []).flatMap((f) => (f.pecas || []).map((x) => Number(x.id))).filter((id) => id && !comGrupo.has(id));
              if (!ids.length) continue;
              ids.forEach((id) => comGrupo.add(id));
              out.push({ chave: `t${ti}|${l.largura_rolo}|${r.n}`, rodada: k != null ? k : null, colecao: t.colecao || null, cor: t.cor || null, largura_rolo: Number(l.largura_rolo) || null, rolo_n: r.n != null ? Number(r.n) : null, rolo_codigo: r.estoque && r.estoque.codigo ? String(r.estoque.codigo) : null, a_comprar: !!r.a_comprar, ids });
            }
          } else {
            const ids = (l.rolos || []).flatMap((r) => (r.faixas || []).filter((f) => k == null || f.rodada === k)).flatMap((f) => (f.pecas || []).map((x) => Number(x.id))).filter((id) => id && !comGrupo.has(id));
            if (!ids.length) continue;
            ids.forEach((id) => comGrupo.add(id));
            out.push({ chave: `t${ti}|${l.largura_rolo}|rd${k}`, rodada: k, colecao: t.colecao || null, cor: t.cor || null, largura_rolo: Number(l.largura_rolo) || null, rolo_n: null, rolo_codigo: null, a_comprar: false, ids });
          }
        }
      });
      const semRolo = todas.filter((p) => !comGrupo.has(Number(p.id)) && (k == null || rodadaDe(p.parte) === k)).map((p) => Number(p.id));
      if (semRolo.length) { semRolo.forEach((id) => comGrupo.add(id)); out.push({ chave: `sem_rolo|rd${k}`, rodada: k, sem_rolo: true, ids: semRolo }); }
    }
    return out;
  };
  const rotuloDoGrupo = (g) => (g.cortado ? `tecido JÁ CORTADO${g.rolos && g.rolos.length ? ` (${g.rolos.join(', ')})` : ''}`
    : (g.sem_rolo ? 'peças sem rolo do tecido' : `${g.rolo_n != null ? `rolo ${g.rolo_n}` : 'rolos'}${g.rolo_codigo ? ` · ${g.rolo_codigo}` : (g.a_comprar ? ' · a comprar' : '')}${g.largura_rolo ? ` · ${Number(g.largura_rolo).toFixed(2).replace('.', ',')} m` : ''}`));
  const planoCasado = (evita) => {
    const comCorte = new Set(grupos.flatMap((g) => g.cortes.map((c) => Number(c.id))));
    if (!comCorte.size || !tecido.some((t) => (t.larguras || []).some((l) => (l.rolos || []).length))) return null;
    const gt = gruposDoTecido();
    const g0 = new Set([...comCorte].filter((id) => cortadoNoTecido(id)));
    let rodadaAtual = null;
    if (porRodadas) {
      // a rodada em que o corte dos perfis está = a menor rodada com peça por cortar — contando as do tecido JÁ cortado (as
      // barras delas saem primeiro e completam as peças daquela rodada; contar só as outras rotulava essas barras com uma
      // rodada posterior e o "FIM DA RODADA" deixava de liberar a parte delas — revisão de 12/12)
      const comPendente = gt.filter((g) => g.ids.some((id) => comCorte.has(id)));
      rodadaAtual = comPendente.length ? Math.min(...comPendente.map((g) => g.rodada)) : null;
    }
    const ordem = gt.flatMap((g) => g.ids);
    const gruposSeq = [
      ...(g0.size ? [{ chave: 'tecido_cortado', rodada: rodadaAtual, cortado: true, ids: ordem.filter((id) => g0.has(id)),
        rolos: [...new Set(gt.filter((g) => g.ids.some((id) => g0.has(id)) && !g.sem_rolo).map((g) => g.rolo_codigo || (g.rolo_n != null ? `rolo ${g.rolo_n}` : null)).filter(Boolean))] }] : []),
      ...gt.map((g) => ({ ...g, ids: g.ids.filter((id) => !g0.has(id)) })).filter((g) => g.ids.length),
    ];
    const medidas = new Map(); // id → Map(chave do material → a maior medida da peça nele)
    for (const g of grupos) for (const c of g.cortes) {
      const id = Number(c.id); const km = chaveMaterial(g.material);
      if (!medidas.has(id)) medidas.set(id, new Map());
      const m = medidas.get(id); m.set(km, Math.max(m.get(km) || 0, Number(c.cm) || 0));
    }
    const candidatos = grupos.filter((g) => g.cortes.length).map((g) => ({ material: g.material, barras: ffd.get(g).n_barras, cortes: g.cortes.length }));
    const mesma = conf.perfis_mesma_sequencia !== false && materiais.size > 1;
    const porParametro = mesma ? niveisDaSequencia(candidatos, conf.perfil_guia) : null;
    const primeiro = ordemDosCandidatos(candidatos)[0];
    const guiaC = mesma ? (porParametro || { niveis: [{ chaves: [primeiro.chave], materiais: [primeiro.material] }], origem: 'automatico' }) : null;
    const janela = conf.perfis_casados_janela != null ? Number(conf.perfis_casados_janela) : JANELA_CASADA_PADRAO;
    // 14/12/2026 — `perfis_casados_ordem: 'tecido'`: a ordem EXATA do Corte do tecido (rolo → faixa → peça) em todos os perfis
    const naOrdemDoTecido = conf.perfis_casados_ordem === 'tecido';
    const cache = new Map();
    const seqDe = (niveis) => {
      if (naOrdemDoTecido) { if (!cache.has('tecido')) cache.set('tecido', sequenciaDoTecido(gruposSeq, medidas)); return cache.get('tecido'); }
      const k = JSON.stringify(niveis);
      if (!cache.has(k)) {
        const gTopo = grupos.find((g) => niveis[0].includes(chaveMaterial(g.material)));
        const utilCm = (gTopo ? barraMDe(gTopo) * 100 : 600) - (Number(margensDaBarra.pontaCm) || 0);
        cache.set(k, sequenciaCasada({ grupos: gruposSeq, medidas, niveis, utilCm, serraCm: margensDaBarra.serraCm, janela }));
      }
      return cache.get(k);
    };
    const base = evita ? arrumado : ffd;
    // 15/12/2026 — com rodadas, CADA RODADA FECHA AS SUAS BARRAS (um bloco por rodada — como a sequência pelo perfil de cima já
    // fazia). Antes era um bloco só: a última barra de uma rodada se enchia com as primeiras peças da rodada seguinte e levava a
    // rodada da 1ª peça — a mesma peça saía numa rodada no Bandô e na seguinte na Base ("a sequência está embaralhada")
    const blocosPorRodada = (s) => {
      const porRd = new Map();
      for (const id of s.ids) {
        const gi = s.grupoDe.get(Number(id));
        const rd = gi != null && gruposSeq[gi] && gruposSeq[gi].rodada != null ? Number(gruposSeq[gi].rodada) : null;
        if (!porRd.has(rd)) porRd.set(rd, { rodada: rd, ids: [] });
        porRd.get(rd).ids.push(id);
      }
      return [...porRd.values()].sort((a, b) => (a.rodada == null ? Infinity : a.rodada) - (b.rodada == null ? Infinity : b.rodada));
    };
    const encs = new Map(); let mais = 0; let puxadas = 0;
    for (const g of grupos) {
      const s = seqDe(guiaC ? guiaC.niveis.map((n) => n.chaves) : [[chaveMaterial(g.material)]]);
      puxadas = Math.max(puxadas, s.puxadas);
      const o = { ...margensDaBarra, blocos: porRodadas ? blocosPorRodada(s) : [{ rodada: null, ids: s.ids }] };
      const e = evita ? encaixarNaSequenciaSemRetalho(g.cortes, barraMDe(g) * 100, { ...o, sobraMinimaCm: sobraMinDe(g) }) : encaixarNaSequencia(g.cortes, barraMDe(g) * 100, o);
      for (const b of e.barras) {
        // o grupo da barra = o 1º grupo do tecido das peças dela (a barra sai junto com ele); a rodada é a do bloco (a dele)
        const gi = Math.min(...b.cortes.map((c) => (s.grupoDe.has(Number(c.id)) ? s.grupoDe.get(Number(c.id)) : Infinity)));
        const gr = Number.isFinite(gi) ? gruposSeq[gi] : null;
        b.rodada = porRodadas ? (b.rodada != null ? b.rodada : (gr && gr.rodada != null ? gr.rodada : Math.min(...b.cortes.map((c) => rodadaDaPeca(c.id))))) : null;
        if (gr) b.tecido = { chave: gr.chave, rotulo: rotuloDoGrupo(gr), rodada: gr.rodada, rolo_n: gr.rolo_n != null ? gr.rolo_n : null, rolo_codigo: gr.rolo_codigo || null, largura_rolo: gr.largura_rolo || null, ...(gr.cortado ? { cortado: true } : {}), ...(gr.sem_rolo ? { sem_rolo: true } : {}) };
      }
      if (!porRodadas) daRodada(e);
      mais += e.n_barras - base.get(g).n_barras;
      encs.set(g, e);
    }
    return {
      guia: guiaC, encaixes: encs, mais,
      casado: {
        janela, puxadas, rodada_atual: rodadaAtual, tecido_cortado: g0.size, ...(naOrdemDoTecido ? { ordem: 'tecido' } : {}),
        grupos: gruposSeq.map((g) => ({ chave: g.chave, rotulo: rotuloDoGrupo(g), rodada: g.rodada, pecas: g.ids.length, ...(g.cortado ? { cortado: true } : {}) })),
      },
    };
  };
  const casado = conf.perfis_casados_com_tecido !== false ? planoCasado(evitaRetalho) : null;
  // 11/12/2026 — A ORDEM PARA A SERRA (Parâmetros: `perfis_serra`, `perfis_serra_limite_pct`): pela medida quando as barras a
  // mais ficam dentro do limite; senão o plano de menor consumo REORDENADO para a serra (as mesmas barras), quando ele tem
  // menos trocas de medida sem barra a mais; senão o de sempre. Com os perfis CASADOS com o tecido a ordem é a do tecido (e,
  // dentro de cada rolo, a do melhor encaixe do perfil de cima): a ordem para a serra não se aplica.
  let planoPerfis = normal; let modoSerra = null; let serraDosPerfis = { ligada: false };
  if (conf.perfis_serra && candidatosDaSerra(grupos)) {
    const limite = Math.max(0, Number(conf.perfis_serra_limite_pct) || 0);
    const bN = somaDasBarras(normal.encaixes); const tN = trocasDe(normal);
    const pelaMedida = planoDosPerfis(evitaRetalho, 'medida');
    const bM = somaDasBarras(pelaMedida.encaixes);
    if (bM <= Math.floor(bN * (1 + limite / 100) + 1e-9) && trocasDe(pelaMedida) < tN) { planoPerfis = pelaMedida; modoSerra = 'medida'; } else {
      const reordenado = planoDosPerfis(evitaRetalho, 'reordenar');
      if (somaDasBarras(reordenado.encaixes) <= bN && trocasDe(reordenado) < tN) { planoPerfis = reordenado; modoSerra = 'reordenar'; }
    }
    serraDosPerfis = {
      ligada: true, modo: modoSerra || 'sem_ganho', limite_pct: limite,
      barras: somaDasBarras(planoPerfis.encaixes), barras_sem: bN, barras_pela_medida: bM,
      trocas: trocasDe(planoPerfis), trocas_sem: tN,
    };
  }
  // (o plano que sairia SEM casar com o tecido — para dizer no documento o que casar custou)
  const semCasarAntes = planoPerfis; const modoSerraAntes = modoSerra;
  if (casado) { planoPerfis = casado; modoSerra = null; serraDosPerfis = { ligada: false }; }
  // 12/12/2026 — O TETO DA PERDA POR PERFIL (decisão do cliente: "a porcentagem de perda tolerável" é o TETO): a perda do perfil —
  // o que NÃO volta ao estoque: a ponta, a serra e os retalhos, sobre o comprimento das barras (`perdaDasBarras`, a mesma conta do
  // papel) — pode ser no máximo o teto. A arrumação especial (casar com o tecido, a ordem para a serra, a mesma sequência pelo
  // perfil-guia) só vale para o perfil enquanto ele fica dentro do teto; acima, o perfil volta ao encaixe de MENOR PERDA (o melhor
  // encaixe, ou ele sem retalho — sem ordem imposta) e o documento diz por quê; se nem o de menor perda cabe no teto, fica o de
  // menor perda e o documento avisa. Só as barras A CORTAR entram na conta: o teto vem antes das barras JÁ CORTADAS (travadas),
  // que não mudam. O perfil-guia da mesma sequência (os outros seguem as barras DELE) que volta: a sequência é refeita a partir do
  // encaixe de menor perda dele. Perfil sem limite: nada muda (sem nenhum limite cadastrado, o plano sai byte a byte o de antes).
  const decisaoDoTeto = new Map(); // grupo → { perda, especial, arrumacao, voltou, guia_refeita, acima }
  // (revisão de 14/12) a "MENOR PERDA" é medida como o TETO mede: o % do papel (1 casa); no empate, o % exato, depois menos
  // barras e menos metros. Comparar metros de perda (a conta de antes) escolhia, entre planos de números de barras diferentes, o
  // de % MAIOR — o perfil saía da arrumação e ficava mais longe do teto (casado 12 barras 2,1% → "menor perda" 11 barras 2,2%)
  const perdeMenosQue = (p, e, q, f) => {
    if (p.pct_papel !== q.pct_papel) return p.pct_papel < q.pct_papel;
    const a = p.perda_d * q.total_d; const b = q.perda_d * p.total_d; // o % exato, em inteiros
    if (a !== b) return a < b;
    if (e.n_barras !== f.n_barras) return e.n_barras < f.n_barras;
    return p.perda_d < q.perda_d;
  };
  const menores = new Map();
  const menorPerdaDe = (g) => {
    if (!menores.has(g)) {
      const S = sobraMinDe(g); const e0 = ffd.get(g);
      const cands = [e0];
      if (S > 0) { const a = evitaRetalho ? arrumado.get(g) : semRetalhoNasBarras(e0, barraMDe(g) * 100, { ...margensDaBarra, sobraMinimaCm: S }); if (a && a !== e0) cands.push(a); }
      let m = null;
      for (const e of cands) {
        const p = perdaDasBarras(e.barras, barraMDe(g), S);
        if (!m || perdeMenosQue(p, e, m.p, m.e)) m = { e, p };
      }
      menores.set(g, m);
    }
    return menores.get(g);
  };
  // o perfil só deixa a arrumação do plano quando o encaixe de menor perda perde MENOS — no % que o papel imprime e que se compara
  // com o teto: com o mesmo % (ou maior) ele sairia da ordem dos rolos / da serra / da sequência sem ganho nenhum na medida do teto
  // (fica na arrumação e o documento avisa que nenhum encaixe deste perfil perde menos)
  const trocaPelaMenorPerda = (m, p) => m.p.pct_papel < p.pct_papel;
  const perdaNoPlano = (g, e) => perdaDasBarras(e.barras, barraMDe(g), sobraMinDe(g));
  const passaDoTeto = (p, teto) => teto != null && p.pct_papel > teto + 1e-9;
  // a arrumação especial do perfil no plano (antes do teto): 'casado' | 'serra' | 'sequencia' | 'melhor_encaixe'
  const arrumacaoNoPlano = (g, plano, casadoP, serraP) => {
    if (casadoP) return 'casado';
    if (serraP === 'medida') return 'serra';
    if (plano.guia && plano.guia.niveis.length) return 'sequencia';
    return serraP === 'reordenar' ? 'serra' : 'melhor_encaixe';
  };
  const comTeto = (plano, { casadoP = false, serraP = null, registrar = false } = {}) => {
    if (!plano || !temLimites) return plano;
    const acimaNo = (g, e) => { const teto = tetoDe(g); if (teto == null || !e || !e.barras.length) return null; const p = perdaNoPlano(g, e); return passaDoTeto(p, teto) ? p : null; };
    let atual = plano; const especiais = new Map(); const guiasRefeitas = new Set();
    // (1) o perfil-guia da mesma sequência: os outros seguem as barras dele — acima do teto, a sequência é refeita com ele no
    // encaixe de menor perda (na ordem para a serra, quando o plano é o reordenado: a ordem que os outros seguem)
    if (plano.guia && !casadoP && serraP !== 'medida') {
      const forcadas = new Map();
      for (const g of grupos.filter((x) => plano.guia.niveis[0].chaves.includes(chaveMaterial(x.material)))) {
        const e = plano.encaixes.get(g); const p = acimaNo(g, e);
        if (!p) continue;
        const m = menorPerdaDe(g);
        if (trocaPelaMenorPerda(m, p)) { forcadas.set(g, m.e); especiais.set(g, p); guiasRefeitas.add(g); }
      }
      if (forcadas.size) {
        const r = seguir(plano.guia.niveis.map((n) => n.chaves), evitaRetalho, plano.guiaArrumada === true, serraP === 'reordenar' ? 'reordenar' : null, forcadas);
        atual = { ...plano, encaixes: r.encaixes, mais: r.mais };
      }
    }
    // (2) cada perfil acima do teto (menos a guia refeita): o encaixe de menor perda dele, sem ordem imposta
    let novo = null;
    for (const g of grupos) {
      if (guiasRefeitas.has(g)) continue;
      const e = atual.encaixes.get(g); const p = acimaNo(g, e);
      if (!p) continue;
      const m = menorPerdaDe(g);
      if (!trocaPelaMenorPerda(m, p)) continue;
      if (!novo) novo = { ...atual, encaixes: new Map(atual.encaixes) };
      const menor = daRodada(copia(m.e));
      novo.encaixes.set(g, menor); novo.mais = (Number(novo.mais) || 0) + menor.n_barras - e.n_barras;
      especiais.set(g, p);
    }
    const fim = novo || atual;
    if (registrar) {
      for (const g of grupos) {
        if (!limiteDe(g)) continue;
        const e = fim.encaixes.get(g);
        const perda = e ? perdaNoPlano(g, e) : perdaDasBarras([], barraMDe(g), sobraMinDe(g));
        decisaoDoTeto.set(g, {
          perda, especial: especiais.get(g) || null, arrumacao: arrumacaoNoPlano(g, plano, casadoP, serraP),
          voltou: especiais.has(g), guia_refeita: guiasRefeitas.has(g), acima: passaDoTeto(perda, tetoDe(g)),
        });
      }
    }
    return fim;
  };
  const antesDoTeto = planoPerfis;
  planoPerfis = comTeto(planoPerfis, { casadoP: !!casado, serraP: modoSerra, registrar: true });
  // a ordem para a serra: as barras e as trocas de medida do plano que ficou (o teto pode ter devolvido perfis ao menor encaixe)
  // (revisão de 14/12) com a ordem para a serra aplicada (pela medida ou reordenada): os perfis que SAÍRAM dela pela perda
  // (`fora_pela_perda`) e quantos ficaram nela (`na_ordem` — nenhum = a ordem para a serra não vale neste plano: o documento não
  // pode dizer "ordenadas para a serra"); e a comparação "custou N barra(s) a mais" / "o batente muda T vezes (seriam T0)" é com o
  // plano SEM a ordem para a serra e com o MESMO teto (`barras_sem_com_teto`, `trocas_sem_com_teto`) — as trocas dos perfis que
  // voltaram ao encaixe de menor perda entravam de um lado só da conta. `barras_sem`/`trocas_sem`/`barras_pela_medida` seguem
  // sendo os números da ESCOLHA do modo (feita antes do teto)
  if (planoPerfis !== antesDoTeto && serraDosPerfis.ligada) {
    serraDosPerfis = { ...serraDosPerfis, barras: somaDasBarras(planoPerfis.encaixes), trocas: trocasDe(planoPerfis) };
    if (modoSerra === 'medida' || modoSerra === 'reordenar') {
      const sairam = grupos.filter((g) => { const x = decisaoDoTeto.get(g); return !!(x && x.voltou && !x.guia_refeita); });
      const semSerra = comTeto(normal, { casadoP: false, serraP: null });
      serraDosPerfis = {
        ...serraDosPerfis,
        barras_sem_com_teto: somaDasBarras(semSerra.encaixes), trocas_sem_com_teto: trocasDe(semSerra),
        ...(sairam.length ? { fora_pela_perda: sairam.map((g) => g.nome), na_ordem: grupos.filter((g) => g.cortes.length && !sairam.includes(g)).length } : {}),
      };
    }
  }
  // (o plano sem casar, com o MESMO teto — a conta do que casar custou compara planos que respeitam os limites)
  const semCasar = casado ? comTeto(semCasarAntes, { casadoP: false, serraP: modoSerraAntes }) : planoPerfis;
  const { guia, encaixes } = planoPerfis;
  const barrasAMais = planoPerfis.mais;
  // o mesmo pedido sem a arrumação, para dizer no documento quanto retalho ela evitou
  // (com o teto: o perfil que voltou ao encaixe de menor perda entra aqui no melhor encaixe — a conta compara só a arrumação)
  let planoSem = evitaRetalho ? (casado ? planoCasado(false) : planoDosPerfis(false, modoSerra)) : planoPerfis;
  if (planoSem !== planoPerfis && [...decisaoDoTeto.values()].some((x) => x.voltou)) {
    planoSem = { ...planoSem, encaixes: new Map(planoSem.encaixes) };
    for (const [g, x] of decisaoDoTeto) if (x.voltou) planoSem.encaixes.set(g, daRodada(copia(ffd.get(g))));
  }
  // 12/12/2026 — os perfis casados com o tecido: quantas barras (sem as travadas) e quantas o plano de sempre levaria
  const perfisCasados = casado
    ? { ligado: true, ...casado.casado, barras: somaDasBarras(planoPerfis.encaixes), barras_sem_casar: somaDasBarras(semCasar.encaixes), trocas_de_medida: trocasDe(planoPerfis), trocas_sem_casar: trocasDe(semCasar) }
    : { ligado: conf.perfis_casados_com_tecido !== false, aplicado: false };
  // 11/12/2026 — o JÁ CORTADO volta a cada perfil: as barras travadas antes das novas da mesma rodada, numeradas de novo
  // 12/12/2026 (revisão) — SEM rodadas (sequência "pedido inteiro"): a "rodada" de cada barra é só a menor parte dela (não é a
  // ordem do corte); ordenar por ela embaralhava as barras novas — cada perfil de um jeito (a mesma sequência se perdia; com os
  // perfis casados, a ordem dos rolos do tecido) — e renumerava as barras já cortadas. Aí: as já cortadas primeiro, na ordem em
  // que estavam no plano emitido, e as novas na ordem do plano. Com rodadas, como em 11/12: pela rodada, as já cortadas antes
  // das novas da mesma rodada
  // 12/12/2026 (revisão) — a TRANSIÇÃO da 2026.12.12a: o plano emitido por ela com todos os rolos de uma rodada já cortados
  // rotulava as barras do tecido JÁ CORTADO com uma rodada POSTERIOR; replanejadas, essas barras (agora travadas) iriam para
  // depois das novas da rodada certa e mudariam de nº. A barra travada do tecido cortado fica na MENOR rodada entre a dela e a
  // dos rolos das peças dela (num plano emitido pela 2026.12.12b as duas coincidem: nada muda)
  let rodadaDoRolo = null;
  const comRodadaDoRolo = (b) => {
    if (!porRodadas || !(b.tecido && b.tecido.cortado)) return b;
    if (!rodadaDoRolo) { rodadaDoRolo = new Map(); for (const gt of gruposDoTecido()) for (const id of gt.ids) if (gt.rodada != null && !rodadaDoRolo.has(id)) rodadaDoRolo.set(id, gt.rodada); }
    const r = Math.min(...(b.cortes || []).map((c) => (rodadaDoRolo.has(Number(c.id)) ? rodadaDoRolo.get(Number(c.id)) : Infinity)));
    if (!Number.isFinite(r) || !(r < (Number(b.rodada) || Infinity))) return b;
    return { ...b, rodada: r, tecido: { ...b.tecido, rodada: r } };
  };
  // 15/12/2026 — O JÁ CORTADO NÃO ENTRA NAS RODADAS (pedido do cliente com o PED-2026/0025: "o que já foi cortado não deve entrar
  // nas rodadas"): também com rodadas as barras já cortadas vêm À PARTE, antes das novas, e as novas na ordem do plano, rodada a
  // rodada. Antes, com rodadas, as cortadas eram intercaladas pela rodada da emissão e o papel "mostrar tudo" saía 1…14 (cortadas),
  // 34…37 (novas), 15…33 (cortadas)… O nº de cada barra não muda (Q1-01): a cortada fica com o dela e as novas recebem os livres, na
  // ordem do plano — crescem na ordem impressa. A rodada da cortada fica só como registro (as rodadas do papel contam só o que falta)
  const comTravadas = (encs) => {
    for (const [g, e] of encs) {
      if (!g.travadas || !g.travadas.length) continue;
      const barras = [...g.travadas.map((b) => (porRodadas ? comRodadaDoRolo(naRodadaDeAgora({ ...b })) : naRodadaDeAgora({ ...b }))), ...e.barras];
      // 14/12/2026 (Q1-01) — o Nº DA BARRA JÁ CORTADA É FÍSICO (está no papel e escrito na barra): ela fica com o nº do plano emitido;
      // as barras novas recebem, na ordem do plano, os números que nenhuma barra cortada usa, a partir do 1 (nenhum nº de barra
      // cortada vai para uma barra nova; nenhum nº fica vago enquanto houver barra nova). Antes, todas eram renumeradas 1, 2, 3…
      // e a barra cortada nº 10 virava a 29. Duas barras cortadas com o mesmo nº (dois materiais juntados num só depois do corte):
      // a primeira fica com ele e a outra ganha um nº livre — `n_antes` diz o nº do papel (com `perfil_antes`, o material de lá)
      const usados = new Set(); const repetidas = new Set();
      for (const b of barras) {
        if (!b.travada) continue;
        const n = Number(b.n);
        if (Number.isInteger(n) && n > 0 && !usados.has(n)) usados.add(n); else repetidas.add(b);
      }
      let prox = 1;
      const livre = () => { while (usados.has(prox)) prox += 1; usados.add(prox); return prox; };
      for (const b of barras) {
        if (!b.travada) b.n = livre();
        else if (repetidas.has(b)) { b.n_antes = b.n != null ? Number(b.n) : null; b.n = livre(); }
      }
      const cortado = g.travadas.reduce((s, b) => s + b.cortes.reduce((t, c) => t + (c.emenda && Number(c.emenda) !== 1 ? 0 : Number(c.cm) || 0), 0), 0);
      encs.set(g, { ...e, barras, n_barras: barras.length, metros_cm: r1(e.metros_cm + cortado), sobra_cm: r1(e.sobra_cm + g.travadas.reduce((s, b) => s + (Number(b.sobra_cm) || 0), 0)) });
    }
  };
  comTravadas(planoPerfis.encaixes);
  if (planoSem !== planoPerfis) comTravadas(planoSem.encaixes);
  const ehGuia = (g) => !!guia && guia.niveis[0].chaves.includes(chaveMaterial(g.material));
  // o nível de baixo dá a ordem das peças sem os de cima (ex.: o tubo, nas peças sem bandô nem trilho plus)
  const nivelDe = (g) => (guia ? guia.niveis.findIndex((n) => n.chaves.includes(chaveMaterial(g.material))) : -1);
  const nomeDoNivel = (n) => n.materiais.join(' / ');
  const nomeDaGuia = guia ? guia.niveis.map(nomeDoNivel).join(' › ') : null;
  // 12/12/2026 — os LIMITES do perfil no plano (só no perfil com limite cadastrado): a sobra mínima que valeu, o teto, a perda das
  // barras a cortar (a conta do papel), a arrumação que ficou e, quando o perfil voltou ao encaixe de menor perda (ou passa do
  // teto), o MOTIVO em palavras — o documento imprime
  const pctTxt = (v) => String(Math.round(Number(v) * 10) / 10).replace('.', ',');
  // (revisão de 14/12) o TETO sai com as casas que tem (até 2 — "2,55%" não vira "2,6%"); a perda, com 1 casa (a do papel)
  const tetoTxt = (v) => String(Math.round(Number(v) * 100) / 100).replace('.', ',');
  const EM_PALAVRAS ={ casado: 'casado com o tecido', serra: 'na ordem para a serra', sequencia: 'na mesma sequência dos outros perfis', melhor_encaixe: 'no melhor encaixe' };
  // (revisão de 14/12) a ORDEM que o perfil deixa ao voltar ao encaixe de menor perda: a dos rolos do tecido (casado), a sequência
  // dos outros perfis, a ORDEM DE MEDIDA comum a todos (a ordem para a serra pela medida: "em cada rodada as peças saem em ordem
  // de medida e todos os perfis cortam nessa ordem", diz o papel — com a mesma sequência é a ordem do perfil-guia; sem ela, cada
  // perfil pela medida dele, que nas peças do mesmo produto é a mesma ordem) ou só a ordem para a serra do próprio perfil (as
  // barras de menor consumo REORDENADAS — cada perfil nas barras dele). As três primeiras são ordens COMUNS — a montagem junta os
  // cortes de cada peça por elas: o aviso vai também ao documento de Montagem
  const ordemComumDaSerra = modoSerra === 'medida';
  const DEIXOU = { casado: 'ordem_dos_rolos', sequencia: 'sequencia', serra: ordemComumDaSerra ? 'ordem_de_medida' : 'ordem_para_a_serra' };
  const deixouDe = (x) => (x && x.voltou && !x.guia_refeita ? DEIXOU[x.arrumacao] || null : null);
  const SAIU_DE = { ordem_dos_rolos: ' e NÃO segue a ordem dos rolos do tecido', sequencia: ' e NÃO segue a sequência dos outros perfis', ordem_de_medida: ' e NÃO segue a ordem de medida dos outros perfis', ordem_para_a_serra: ' e NÃO segue a ordem para a serra' };
  const ORDENS_COMUNS = new Set(['ordem_dos_rolos', 'sequencia', 'ordem_de_medida']);
  const maiuscula = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const aindaAcima = '. Mesmo assim passa do teto: confira o teto ou as medidas deste perfil';
  const motivoDoTeto = (x, teto) => {
    if (teto == null) return null;
    if (x.guia_refeita) return `Como perfil-guia da sequência, a perda seria de ${pctTxt(x.especial.pct_papel)}% — acima do teto de ${tetoTxt(teto)}%: o perfil passou ao encaixe de menor perda (${pctTxt(x.perda.pct_papel)}%) e os outros perfis seguem a sequência dele nesse encaixe${x.acima ? aindaAcima : ''}.`;
    if (x.voltou) return `${maiuscula(EM_PALAVRAS[x.arrumacao] || 'na arrumação do plano')}, a perda seria de ${pctTxt(x.especial.pct_papel)}% — acima do teto de ${tetoTxt(teto)}%: o perfil voltou ao encaixe de menor perda (${pctTxt(x.perda.pct_papel)}%)${SAIU_DE[deixouDe(x)] || ''}${x.acima ? aindaAcima : ''}.`;
    if (x.acima) return `A perda é de ${pctTxt(x.perda.pct_papel)}% — acima do teto de ${tetoTxt(teto)}% — e nenhum encaixe deste perfil perde menos: ficou ${EM_PALAVRAS[x.arrumacao] || 'no encaixe de menor perda'}.`;
    return null;
  };
  const limitesDoPerfil = (g) => {
    const x = decisaoDoTeto.get(g); const l = limiteDe(g); const teto = tetoDe(g);
    return {
      sobra_minima_cm: sobraMinDe(g),
      sobra_minima_origem: l && l.sobra_minima_cm != null ? 'perfil' : 'geral',
      teto,
      perda: x.perda.pct_papel,
      perda_m: r2(x.perda.perda_d / 1000),
      barras_a_cortar: x.perda.barras,
      arrumacao: x.voltou ? 'menor_perda' : x.arrumacao,
      ...(x.voltou ? { arrumacao_especial: x.arrumacao, perda_especial: x.especial.pct_papel } : {}),
      ...(x.guia_refeita ? { guia_refeita: true } : {}),
      // (revisão de 14/12) a ordem que ele deixou: 'ordem_dos_rolos' | 'sequencia' | 'ordem_de_medida' | 'ordem_para_a_serra'
      ...(deixouDe(x) ? { deixou: deixouDe(x) } : {}),
      acima_do_teto: x.acima,
      motivo: motivoDoTeto(x, teto),
    };
  };
  // o perfil que voltou ao encaixe de menor perda deixa a arrumação especial: não "segue" mais nem "dá" a sequência (a guia
  // refeita continua dando — os outros seguem o encaixe novo dela)
  const saiuDaArrumacao = (g) => { const x = decisaoDoTeto.get(g); return !!(x && x.voltou && !x.guia_refeita); };
  const perfis = grupos.map((g) => {
    const doNucleo = doNucleoDe(g);
    const barraM = barraMDe(g);
    const e = encaixes.get(g);
    // sobra pequena demais para voltar ao estoque = RETALHO (o mínimo aproveitável é parâmetro do PCP — o do perfil, quando
    // ele tem o seu)
    const S = sobraMinDe(g);
    for (const b of e.barras) b.retalho = b.sobra_cm > 0 && b.sobra_cm < S;
    const naSequencia = guia && !saiuDaArrumacao(g);
    return {
      perfil: g.nome,
      // a cor do perfil das peças deste grupo (uma só = o pedido tem uma cor, ou as barras estão separadas por cor)
      cor: g.cores.size === 1 ? [...g.cores][0] : null,
      barra_m: barraM,
      barra_origem: g.barra_m ? 'estrutura' : (doNucleo ? (doNucleo.barra_origem || null) : 'padrao_do_documento'),
      origem: g.origens.size > 1 ? 'misto' : [...g.origens][0],
      // como a medida é calculada, em palavras (mais de uma quando o perfil serve a estruturas diferentes)
      regras: [...g.regras.entries()].sort((a, b) => b[1] - a[1]).map(([como, n]) => ({ como, cortes: n })),
      cortes: g.cortes.length + (g.nTravados || 0),
      metros: r2(e.metros_cm / 100),
      ...(g.travadas && g.travadas.length ? { barras_travadas: g.travadas.length } : {}),
      n_barras: e.n_barras,
      sobra_m: r2(e.sobra_cm / 100),
      // o que cabe em cada barra (a barra menos a ponta que não se aproveita) e a sobra que dá para guardar
      barra_util_m: r2(e.util_cm / 100),
      sobra_guardar_m: r2(e.barras.filter((b) => !b.retalho).reduce((n, b) => n + b.sobra_cm, 0) / 100),
      // 10/12/2026 — o retalho: as sobras abaixo da mínima (o que se perde)
      retalho_m: r2(e.barras.filter((b) => b.retalho).reduce((n, b) => n + b.sobra_cm, 0) / 100),
      barras_na_lista: doNucleo && doNucleo.barras != null ? Number(doNucleo.barras) : null,
      // 11/12/2026 — quantas vezes o batente da serra muda de medida neste perfil, na ordem do documento
      trocas_de_medida: trocasDoEncaixe(e),
      barras: e.barras,
      ...(g.barras_m.size > 1 ? { barras_diferentes: [...g.barras_m].sort((a, b) => a - b) } : {}),
      ...(deDoGrupo(g) ? { de: deDoGrupo(g) } : {}),
      // 09/12/2026 — a mesma sequência: o perfil que dá a ordem das peças, ou o que a segue (e quantas barras ele
      // levaria no melhor encaixe, cada um na sua ordem)
      ...(naSequencia ? (ehGuia(g) ? { guia_da_sequencia: true } : { segue_sequencia: nomeDaGuia, barras_no_melhor_encaixe: melhor.get(g).n_barras + (g.travadas ? g.travadas.length : 0) }) : {}),
      ...(naSequencia && nivelDe(g) > 0 ? { ordena_as_pecas_sem: guia.niveis.slice(0, nivelDe(g)).map(nomeDoNivel).join(' e ') } : {}),
      // 12/12/2026 — os limites do perfil (só no perfil com limite cadastrado)
      ...(decisaoDoTeto.has(g) ? { limites: limitesDoPerfil(g) } : {}),
    };
  }).sort((a, b) => (b.guia_da_sequencia ? 1 : 0) - (a.guia_da_sequencia ? 1 : 0) || b.n_barras - a.n_barras || a.perfil.localeCompare(b.perfil, 'pt-BR'));
  // 12/12/2026 — o perfil acima do teto da perda (que voltou ao encaixe de menor perda, ou que nem nele cabe no teto): o aviso diz
  // por quê; quem deixou uma ORDEM COMUM — a dos rolos do tecido, a sequência dos outros perfis ou a ordem de medida comum a todos
  // (revisão de 14/12: a ordem para a serra pela medida, com o perfil-guia, também é a sequência de todos) — avisa também a
  // montagem (ela junta os cortes de cada peça pela ordem das barras)
  for (const x of perfis) {
    const l = x.limites;
    if (!l || !l.motivo) continue;
    const saiu = l.arrumacao === 'menor_perda' && !l.guia_refeita && ORDENS_COMUNS.has(l.deixou);
    avisar(`PERDA DO PERFIL «${x.perfil}»: ${l.motivo}`, saiu ? ['partes', 'perfis', 'montagem'] : ['partes', 'perfis']);
  }
  // 08/12/2026 — a barra de um corte é a de OUTRO corte, de nome que não é parecido: foi assim que "Base Duo" (sheer)
  // saiu das barras de "Base Quadrada Baixa" (lisa) — um "Material da barra" escolhido errado em Materiais das estruturas
  const cortesDeOutros = new Map(); // nome (chave) de um corte de barra de qualquer Estrutura ativa → as Estruturas
  for (const e of estruturas || []) {
    if (!e || e.ativo === false) continue;
    for (const c of (Array.isArray(e.cortes) ? e.cortes : [])) {
      if (papelDoCorte(c) !== 'barra' || !txt(c.nome)) continue;
      const kc = chaveMaterial(c.nome);
      if (!cortesDeOutros.has(kc)) cortesDeOutros.set(kc, new Set());
      cortesDeOutros.get(kc).add(e.nome);
    }
  }
  // 09/12/2026 — o par corte × material que o PCP CONFIRMOU na prévia ("Conferi — é o mesmo perfil") não é avisado
  // (senão o aviso sairia em todo pedido e a bancada aprenderia a ignorá-lo); e o material que NÃO é nome de corte
  // nenhum (um código do perfil, "Perfil Base 6063") também avisa quando a barra junta nomes que não são parecidos
  const confirmadas = barrasConfirmadas instanceof Set ? barrasConfirmadas : new Set();
  const listaEstr = (xs) => `${xs.slice(0, 3).join(', ')}${xs.length > 3 ? '…' : ''}`;
  for (const g of porPerfil.values()) {
    if (!g.cortes.length) continue;
    const kMat = chaveMaterial(g.material);
    const confirmado = (n) => confirmadas.has(chaveDaConfirmacao(n, g.material));
    const nomes = [...g.de.keys()];
    const donos = cortesDeOutros.get(kMat);
    const estranhos = donos
      ? nomes.filter((n) => chaveMaterial(n) !== kMat && !nomesParecidos(n, g.material) && !confirmado(n))
      : nomes.filter((n) => !confirmado(n) && nomes.some((o) => chaveMaterial(o) !== chaveMaterial(n) && !confirmado(o) && !nomesParecidos(n, o)));
    if (!estranhos.length) continue;
    const deles = [...new Set(estranhos.flatMap((n) => [...g.de.get(n).estruturas]))];
    if (donos) {
      const outras = [...donos].filter((n) => !deles.includes(n));
      avisar(`MATERIAL DA BARRA: ${estranhos.map((n) => `«${n}»`).join(', ')} (${listaEstr(deles)}) está saindo das barras de «${g.material}», que é o nome de outro corte${outras.length ? ` (${listaEstr(outras)})` : ''}. Se não é o mesmo perfil, corrija o "Material da barra" em Estrutura do Produto → Materiais das estruturas e emita o plano de novo.`, ['partes', 'perfis', 'compra']);
    } else {
      avisar(`MATERIAL DA BARRA: ${estranhos.map((n) => `«${n}»`).join(' e ')} (${listaEstr(deles)}) saem das MESMAS barras «${g.material}», mas os nomes não são parecidos. Se não é o mesmo perfil, corrija o "Material da barra" em Estrutura do Produto → Materiais das estruturas e emita o plano de novo.`, ['partes', 'perfis', 'compra']);
    }
  }
  for (const x of perfis.filter((y) => y.barras_diferentes)) avisar(`O perfil "${x.perfil}" está com comprimentos de barra diferentes nas Estruturas do PCP (${x.barras_diferentes.map((m) => `${String(m).replace('.', ',')} m`).join(' e ')}): o plano de barras usou ${String(x.barra_m).replace('.', ',')} m. Acerte o campo "Barra (m)" na Estrutura do Produto.`, ['perfis', 'compra']);
  // a comparação com as barras da lista de materiais do Núcleo só faz sentido quando TODO o corte veio do Núcleo
  // (com a Estrutura do PCP os nomes e as quantidades são os do PCP — quem compara é a conferência, abaixo)
  // (e as duas contas usam a mesma ponta e a mesma serra — só não quando a serra é a do PCP, com o Núcleo anterior)
  const soNucleo = todas.every((p) => p.fonte_cortes !== 'estrutura') && !porCor && !(folgas.fonte === 'pcp' && folgas.serra_mm > 0);
  // (o perfil que SEGUE a sequência da guia não entra: ele tem barras a mais de propósito — a conta do melhor encaixe é a
  // `barras_no_melhor_encaixe`, que é a que se compara com a lista)
  const diverge = soNucleo ? perfis.filter((x) => x.barras_na_lista != null && x.barras_na_lista !== (x.segue_sequencia ? x.barras_no_melhor_encaixe : x.n_barras)) : [];
  if (diverge.length) avisar(`O plano de barras deste documento difere da lista de materiais em ${diverge.map((x) => `${x.perfil} (${x.segue_sequencia ? x.barras_no_melhor_encaixe : x.n_barras} × ${x.barras_na_lista})`).join(', ')} — as peças do plano de corte e as da lista não resolveram a mesma estrutura.`, ['perfis', 'compra']);

  // ── CONFERÊNCIA — Estrutura do PCP × plano de corte do Núcleo, por regra (não por peça)
  const linhasConf = { comparadas: 0, iguais: 0, diferentes: 0, so_estrutura: 0, so_nucleo: 0 };
  const divergencias = new Map();
  const GRAVES = new Set(['medida', 'quantidade', 'corte_so_nucleo']);
  const pecasDivergentes = new Set();
  const semEstrutura = new Map();
  const itemDifere = new Map();
  let conferidas = 0;
  const identificacao = (p) => p.etiqueta || `Item ${p.item_seq != null ? p.item_seq : '?'} · #${p.numero != null ? p.numero : '?'}`;
  for (const p of todas) {
    if (p.so_tecido) continue;
    if (!p.pe) {
      // só conta como "sem Estrutura" a peça que TEM plano de corte de rolô no Núcleo (cortina, celular… não têm)
      if (p.variante) {
        const k = `${p.variante}|${p.res.motivo || ''}`;
        if (!semEstrutura.has(k)) semEstrutura.set(k, { variante: p.variante, plano: p.plano_nome, motivo: p.res.motivo || 'sem_estrutura', candidatas: p.res.candidatas || [], pecas: 0 });
        semEstrutura.get(k).pecas += 1;
      }
      continue;
    }
    // o PCP escolheu no item uma Estrutura que NÃO corresponde à variante da venda (ex.: intermediária):
    // vale a escolha do PCP; a comparação linha a linha com a variante da venda não diz nada
    if (p.res.origem === 'item' && p.res.variante_confere === false) {
      const vv = p.variante_da_venda || p.variante;
      const k = `${p.estrutura.id}|${vv}`;
      if (!itemDifere.has(k)) {
        // 09/12/2026: QUAIS itens e peças (pedido grande liberado antes: achar as escolhas erradas sem olhar 350 peças)
        // e a Estrutura que corresponde à venda (a que valeria sem a escolha do item; null = nenhuma ou mais de uma)
        const daVenda = resolverEstrutura({ item: null, variante: vv, estruturas });
        itemDifere.set(k, {
          estrutura: p.estrutura.nome, estrutura_id: Number(p.estrutura.id), variante: vv,
          venda_estrutura: daVenda.estrutura ? { id: Number(daVenda.estrutura.id), nome: daVenda.estrutura.nome } : null,
          venda_candidatas: (daVenda.candidatas || []).map((x) => x.nome), pecas: 0, itensMap: new Map(),
        });
      }
      const g = itemDifere.get(k);
      g.pecas += 1;
      if (!g.itensMap.has(p.item_id)) {
        g.itensMap.set(p.item_id, { item_id: Number(p.item_id), item_seq: p.item_seq != null ? p.item_seq : null, produto: p.produto_nome || p.produto || null, parte: p.parte || null, comodo: p.comodo || null, pecas: [] });
      }
      g.itensMap.get(p.item_id).pecas.push(identificacao(p));
      continue;
    }
    if (!p.pe.tem_nucleo) continue;
    conferidas += 1;
    for (const k of Object.keys(linhasConf)) linhasConf[k] += p.pe.resumo[k];
    const anota = (chave, dado, exemplo) => {
      if (!divergencias.has(chave)) divergencias.set(chave, { ...dado, pecas: 0, exemplo });
      divergencias.get(chave).pecas += 1;
      if (GRAVES.has(dado.tipo)) pecasDivergentes.add(p.id);
    };
    for (const c of p.pe.cortes) {
      const sit = c.conf.situacao;
      if (sit === 'igual') continue;
      const tipo = sit === 'difere' ? 'medida' : (sit === 'qtd_difere' ? 'quantidade' : (sit === 'texto' ? 'texto' : 'so_estrutura'));
      const nuc = c.conf.nucleo || null;
      const pcp = textoDaRegra(c.regra, c.unidade === 'm' ? 'm' : 'cm') || c.formula || null;
      anota(`${p.estrutura.id}|${p.variante}|${c.nome}|${tipo}|${tipo === 'medida' && c.regra ? c.conf.delta_cm : ''}|${nuc ? nuc.comp : ''}`, {
        tipo, estrutura: p.estrutura.nome, variante: p.variante, plano: p.plano_nome, linha: c.nome,
        pcp: tipo === 'quantidade' ? `${pcp || ''} · ${c.qtd}×`.trim() : pcp,
        nucleo: nuc ? (nuc.formula ? `${nuc.comp}: ${nuc.formula}` : `${nuc.comp}${nuc.vezes > 1 ? ` (${nuc.vezes}×)` : ''}`) : null,
        delta_cm: tipo === 'medida' ? c.conf.delta_cm : null,
      }, { peca: identificacao(p), largura_cm: p.largura_cm, altura_cm: p.altura_cm, pcp_cm: c.cm, nucleo_cm: nuc ? nuc.cm : null });
    }
    for (const n of p.pe.so_nucleo) {
      // linha do Núcleo com MEDIDA (um corte de verdade) que a Estrutura do PCP não tem: a peça pode estar sem um
      // perfil no plano de barras — grave, vai para a frente da conferência e para o papel. Linha só de texto
      // ("Tamanho dos gomos") e o tecido são informativos.
      const corteDeVerdade = n.cm != null && !ehTecido(n.comp);
      anota(`${p.estrutura.id}|${p.variante}|${n.comp}|so_nucleo`, {
        tipo: corteDeVerdade ? 'corte_so_nucleo' : 'so_nucleo', estrutura: p.estrutura.nome, variante: p.variante, plano: p.plano_nome, linha: n.comp,
        pcp: null, nucleo: n.formula ? `${n.comp}: ${n.formula}` : n.comp, delta_cm: null,
      }, { peca: identificacao(p), largura_cm: p.largura_cm, altura_cm: p.altura_cm, pcp_cm: null, nucleo_cm: n.cm });
    }
  }
  const PESO = { medida: 0, quantidade: 1, corte_so_nucleo: 2, so_estrutura: 3, so_nucleo: 4, texto: 5 };
  const listaDiv = [...divergencias.values()].sort((a, b) => (PESO[a.tipo] - PESO[b.tipo]) || (b.pecas - a.pecas) || a.linha.localeCompare(b.linha, 'pt-BR'));
  const graves = listaDiv.filter((x) => GRAVES.has(x.tipo));
  const comEstrutura = todas.filter((p) => p.pe && !p.so_tecido).length;
  const conferencia = {
    // de onde saem as medidas de perfil impressas quando a peça tem os dois cadastros
    fonte: conf.fonte_cortes,
    pecas: todas.filter((p) => !p.so_tecido).length,
    com_estrutura: comEstrutura,
    conferidas,
    linhas: linhasConf,
    // PEÇAS distintas com alguma divergência grave (a mesma peça com duas regras diferentes conta uma vez)
    divergentes: pecasDivergentes.size,
    divergencias: listaDiv,
    sem_estrutura: [...semEstrutura.values()].sort((a, b) => b.pecas - a.pecas),
    estrutura_do_item_difere: [...itemDifere.values()].sort((a, b) => b.pecas - a.pecas)
      .map(({ itensMap, ...g }) => ({ ...g, itens: [...itensMap.values()].sort((a, b) => (a.item_seq ?? 1e9) - (b.item_seq ?? 1e9) || a.item_id - b.item_id) })),
  };
  if (graves.length) {
    avisar(`CONFERÊNCIA DOS CORTES: ${graves.length} regra(s) de corte diferem entre a Estrutura do PCP e o plano do Núcleo (${graves.slice(0, 3).map((x) => `${x.linha} — ${x.estrutura}`).join('; ')}${graves.length > 3 ? '…' : ''}). ${conf.fonte_cortes === 'estrutura' ? 'Os perfis saem pelas medidas da Estrutura do PCP; o tecido, pelo plano do Núcleo (o mesmo dos rolos)' : 'Este documento usa as medidas do Núcleo'}; a lista completa está na Visão geral. Confirme com o PCP antes de cortar.`, ['partes', 'perfis', 'tecido', 'montagem']);
  }
  if (conferencia.sem_estrutura.length) {
    avisar(`${conferencia.sem_estrutura.reduce((s2, x) => s2 + x.pecas, 0)} peça(s) sem Estrutura do Produto no PCP (${conferencia.sem_estrutura.map((x) => x.plano || x.variante).slice(0, 3).join(', ')}${conferencia.sem_estrutura.length > 3 ? '…' : ''}): os cortes e os materiais delas saem só pelo Núcleo, sem conferência — cadastre a Estrutura (ou diga a que variante ela corresponde) em Estrutura do Produto.`);
  }
  const soNoNucleo = listaDiv.filter((x) => x.tipo === 'corte_so_nucleo');
  if (soNoNucleo.length) {
    avisar(`CORTE QUE SÓ O NÚCLEO DESCREVE: ${soNoNucleo.slice(0, 4).map((x) => `${x.linha} (${x.estrutura}, ${x.pecas} peça(s))`).join('; ')}${soNoNucleo.length > 4 ? '…' : ''} — a Estrutura do Produto do PCP não tem esse corte, então ele NÃO está no plano de barras nem na compra deste documento. Confira se a peça leva esse perfil: se leva, cadastre o corte na Estrutura (ou escolha a Estrutura certa no item) e emita o plano de novo.`, ['partes', 'perfis', 'compra']);
  }
  // Estrutura SEM componentes cadastrados: a separação dessas peças sairia vazia sem ninguém notar
  const semComponentes = new Map();
  for (const p of todas) if (p.pe && !p.so_tecido && !(p.pe.componentes || []).length) semComponentes.set(p.estrutura.nome, (semComponentes.get(p.estrutura.nome) || 0) + 1);
  if (semComponentes.size) {
    avisar(`ESTRUTURA SEM COMPONENTES: ${[...semComponentes.entries()].slice(0, 4).map(([nome, n]) => `${nome} (${n} peça(s))`).join('; ')}${semComponentes.size > 4 ? '…' : ''} — a separação dessas peças sai SEM os componentes delas. Cadastre os componentes na Estrutura do Produto (PCP) e emita o plano de novo.`, ['partes', 'separacao', 'montagem']);
  }

  // ── MONTAGEM — por PARTE → cômodo → peça, com os componentes de cada parte
  // em que rodada cada peça fica TODA cortada: a maior entre a do rolo do tecido dela e as das barras dos perfis
  // 15/12/2026 — SÓ O QUE FALTA CORTAR conta (pedido do cliente: "o que já foi cortado não deve entrar nas rodadas"): o tecido
  // já cortado (faixa travada, peça fora do plano já cortada) e as barras já cortadas não dão rodada à peça. A peça que tinha corte e
  // está TODA cortada fica sem rodada (null — "já cortada"); a que nunca teve corte (nem tecido nem perfil) fica, como sempre, na
  // rodada da parte dela. Sem nada cortado, a conta é a de sempre
  const rodadaDosPerfis = new Map(); const perfilCortado = new Set();
  for (const x of perfis) for (const b of x.barras) for (const c of b.cortes) {
    if (b.travada) { perfilCortado.add(Number(c.id)); continue; }
    rodadaDosPerfis.set(Number(c.id), Math.max(rodadaDosPerfis.get(Number(c.id)) || 0, b.rodada));
  }
  const restaCortar = new Set(); // as peças com tecido ou perfil AINDA por cortar
  const cortouAlgo = new Set(); // as peças com algum corte já feito (tecido ou perfil)
  for (const p of todas) {
    const tecidoCortado = p.tecido.travado === true;
    const rt = p.tecido.rodada != null && !tecidoCortado ? p.tecido.rodada : 0;
    const r = Math.max(rt, rodadaDosPerfis.get(p.id) || 0);
    if (r) restaCortar.add(Number(p.id));
    if (tecidoCortado || perfilCortado.has(Number(p.id))) cortouAlgo.add(Number(p.id));
    p.rodada_do_corte = r || (cortouAlgo.has(Number(p.id)) ? null : rodadaDe(p.parte));
  }
  // (só os perfis) a parte da emissão que não tem mais peça só guarda o nº da rodada dela — não é parte do pedido
  const nomesDasPartes = partesFantasmas.size ? prioridade.filter((n) => !partesFantasmas.has(n)) : prioridade;
  const partes = nomesDasPartes.map((nome) => {
    const daParte = todas.filter((p) => p.parte === nome);
    const comodos = [];
    const porComodo = new Map();
    for (const p of daParte) {
      const k = p.comodo || '';
      if (!porComodo.has(k)) { porComodo.set(k, { comodo: p.comodo, pecas: [] }); comodos.push(porComodo.get(k)); }
      porComodo.get(k).pecas.push(p.id);
    }
    const comp = new Map();
    for (const p of daParte) {
      for (const m of p.materiais) {
        const k = `${m.sku || ''}|${txt(m.descricao)}|${m.un || ''}`;
        if (!comp.has(k)) comp.set(k, { sku: m.sku || null, descricao: txt(m.descricao) || m.sku || '', un: m.un || '', qtd: 0, pecas: 0 });
        const g = comp.get(k);
        g.qtd += Number(m.qtd) || 0; g.pecas += 1;
      }
    }
    const { separacao, kits } = separacaoDasPecas(daParte);
    // onde está o corte desta parte: os rolos e as barras que têm peça dela AINDA POR CORTAR (15/12/2026: o já cortado não
    // conta), e a rodada em que ela fica toda cortada
    const rolos = new Set(daParte.filter((p) => p.tecido.rolo_m != null && p.tecido.travado !== true).map((p) => `${p.tecido.rolo_m}|${p.tecido.rolo_n != null ? p.tecido.rolo_n : `f${p.tecido.faixa_n}`}`));
    const barrasDaParte = perfis.reduce((n, x) => n + x.barras.filter((b) => !b.travada && b.cortes.some((c) => (registro.get(Number(c.id)) || {}).parte === nome)).length, 0);
    // 15/12/2026 — a parte com algum corte já feito fica pronta na rodada da ÚLTIMA peça dela que ainda tem o que cortar; sem nada
    // a cortar, fica sem rodada (null — "já cortada": não ocupa rodada nenhuma). Sem nada cortado, a conta é a de sempre
    const restam = daParte.filter((p) => restaCortar.has(Number(p.id))).map((p) => p.rodada_do_corte);
    const cortadaNaRodada = !daParte.length ? rodadaDe(nome)
      : (!daParte.some((p) => cortouAlgo.has(Number(p.id))) ? Math.max(...daParte.map((p) => p.rodada_do_corte)) : (restam.length ? Math.max(...restam) : null));
    return {
      parte: nome,
      // a ordem de prioridade (1 = a primeira a ficar pronta) e a rodada do corte ao fim da qual ela está toda cortada
      rodada: rodadaDe(nome),
      cortada_na_rodada: cortadaNaRodada,
      pecas: daParte.length,
      comodos,
      corte: { rolos: rolos.size, barras: barrasDaParte, fora_do_plano: daParte.filter((p) => p.tecido.fora_do_plano && p.tecido.travado !== true).length },
      // a receita do Núcleo (códigos e unidades de compra), como sempre
      componentes: [...comp.values()].map((g) => ({ ...g, qtd: Math.round(g.qtd * 1000) / 1000 })).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR')),
      // o que SEPARAR para montar a parte (PRODUÇÃO) e o que só sai na INSTALAÇÃO — pela Estrutura do PCP
      separacao,
      kits,
      andamento: andamentoDasPecas(daParte, setores, { setoresCorte: conf.setores_de_corte }),
    };
  });

  // ── AS RODADAS DO CORTE (pedido por partes): o que cortar em cada uma e que partes ela libera para a montagem
  // 15/12/2026 — SÓ O QUE FALTA CORTAR (pedido do cliente: "o que já foi cortado não deve entrar nas rodadas"): a faixa de tecido
  // e a barra de perfil JÁ CORTADAS (travadas) não são conteúdo de rodada nenhuma — o documento as mostra, se mostrar, num bloco
  // "JÁ CORTADO" à parte. `numero` = o nº que TODOS os documentos imprimem: 1, 2, 3… sem buraco, só nas rodadas que têm o que
  // cortar ou liberar (null = a rodada não sai). `n` segue a prioridade da parte (é por ele que a baixa marca a rodada).
  const aCortar = (f) => f.travada !== true;
  const rodadas = porRodadas ? prioridade.map((nome, i) => {
    const k = i + 1;
    return {
      n: k,
      parte: nome,
      tecido: tecido.flatMap((t) => t.larguras.map((l) => {
        const daRodada = l.rolo_a_rolo ? l.rolos.filter((r) => r.rodada === k && r.faixas.some(aCortar)) : [];
        const faixas = l.rolo_a_rolo ? daRodada.reduce((n, r) => n + r.faixas.filter(aCortar).length, 0) : l.rolos.reduce((n, r) => n + r.faixas.filter((f) => f.rodada === k && aCortar(f)).length, 0);
        return {
          colecao: t.colecao, cor: t.cor, largura_rolo: l.largura_rolo, rolos: daRodada.map((r) => r.n), faixas,
          metros: r2(l.rolo_a_rolo ? daRodada.reduce((n, r) => n + (r.faixas.every(aCortar) ? r.usado_m : r.faixas.filter(aCortar).reduce((m, f) => m + f.comprimento_m, 0)), 0)
            : l.rolos.reduce((n, r) => n + r.faixas.filter((f) => f.rodada === k && aCortar(f)).reduce((m, f) => m + f.comprimento_m, 0), 0)),
        };
      })).filter((x) => x.faixas > 0),
      // o "sai de" da RODADA: só os cortes das barras desta rodada (o do pedido inteiro diria peças de outras partes)
      perfis: perfis.map((x) => {
        const barrasDaRodada = x.barras.filter((b) => b.rodada === k && !b.travada);
        const g = porPerfil.get(chaveMaterial(x.perfil));
        return { perfil: x.perfil, barras: barrasDaRodada.map((b) => b.n), ...(x.de && g ? { de: deDaRodada(g, barrasDaRodada) } : {}) };
      }).filter((x) => x.barras.length),
      fora_do_plano: foraDoPlano.filter((p) => rodadaDe(p.parte) === k && p.tecido.travado !== true).length,
      // as partes que ficam TODAS cortadas ao fim desta rodada — é a hora de liberar a montagem delas
      libera: partes.filter((p) => p.cortada_na_rodada === k).map((p) => p.parte),
    };
  }) : [];
  let numeroDaRodada = 0;
  for (const r of rodadas) r.numero = (r.tecido.length || r.perfis.length || r.fora_do_plano > 0 || r.libera.length) ? (numeroDaRodada += 1) : null;

  // ── LISTA DE COMPRA do pedido — tecido em rolos, perfis em barras, componentes em unidades
  const compra = {
    tecido: tecido.flatMap((t) => t.larguras.map((l) => ({
      colecao: t.colecao, cor: t.cor, largura_rolo: l.largura_rolo, tecido_sku: l.tecido_sku,
      metros: l.metros, n_rolos: l.n_rolos, metros_rolo: l.metros_rolo, metros_rolo_origem: l.metros_rolo_origem, ponta_m: l.ponta_m,
      metros_a_comprar: l.rolos_fisicos ? l.metros_comprar : compraEmRolos({ metros: l.metros, bobinas: l.n_rolos, metros_bobina: l.metros_rolo }).metros,
      // 07/12/2026 — com o ESTOQUE DE TECIDO: quantos rolos saem do estoque (e quais) e quantos faltam comprar
      ...(l.rolos_fisicos ? {
        rolos_fisicos: true, n_rolos_estoque: l.n_rolos_estoque, metros_estoque: l.metros_estoque, n_rolos_comprar: l.n_rolos_comprar,
        rolos_estoque: l.rolos.filter((r) => r.estoque).map((r) => ({ codigo: r.estoque.codigo, grupo: r.estoque.grupo || null, metros_rolo: r.metros_rolo != null ? r.metros_rolo : null, usado_m: r.usado_m })),
      } : {}),
    }))),
    tecido_fora_do_plano: foraDoPlano.filter((p) => p.tecido.metros != null && p.tecido.travado !== true).reduce((acc, p) => {
      const k = `${p.colecao || ''}|${p.cor || ''}|${p.tecido.largura_rolo_m || ''}`;
      let g = acc.find((x) => x.k === k);
      if (!g) { g = { k, colecao: p.colecao, cor: p.cor, largura_rolo: p.tecido.largura_rolo_m, metros: 0, pecas: 0 }; acc.push(g); }
      g.metros = r2(g.metros + p.tecido.metros); g.pecas += 1;
      return acc;
    }, []).map(({ k, ...g }) => g),
    perfis: perfis.map((x) => ({ perfil: x.perfil, cortes: x.cortes, metros: x.metros, n_barras: x.n_barras, barra_m: x.barra_m, sobra_m: x.sobra_m })),
    componentes: (() => {
      const comp = new Map();
      for (const parte of partes) for (const m of parte.componentes) {
        const k = `${m.sku || ''}|${m.descricao}|${m.un}`;
        if (!comp.has(k)) comp.set(k, { sku: m.sku, descricao: m.descricao, un: m.un, qtd: 0 });
        comp.get(k).qtd += m.qtd;
      }
      return [...comp.values()].map((g) => ({ ...g, qtd: Math.round(g.qtd * 1000) / 1000 })).sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'));
    })(),
  };

  if (!plano) avisar('O plano de corte por peça não veio do Núcleo de Produtos: o corte dos perfis e as medidas de corte da montagem ficam de fora.', ['partes', 'perfis', 'montagem']);
  if (!dados) avisar(`A lista de materiais não veio do Núcleo de Produtos${lista && lista.motivo ? ` (${lista.motivo})` : ''}: o plano de corte do tecido, os componentes e a lista de compra ficam de fora.`, ['partes', 'compra', 'tecido', 'montagem']);
  for (const a of (lista && lista.avisos) || []) avisar(String(a));
  // o aviso de cada peça sai na linha dela (Montagem); aqui só a contagem — um pedido grande não pode
  // abrir todo documento com centenas de linhas de aviso
  const comAviso = todas.filter((p) => p.aviso).length;
  if (comAviso) avisar(`${comAviso} peça(s) com aviso do Núcleo de Produtos no plano de corte — o aviso está na linha da peça, no documento de Montagem.`, ['partes', 'montagem']);

  return {
    pedido: txt(pedido) || null,
    por_partes: pp,
    resumo: {
      itens: itensOrd.length, pecas: todas.length, partes: partes.length,
      embaladas: todas.filter((p) => p.embalada).length, guardadas: todas.filter((p) => p.guardada).length,
      partes_prontas: partes.filter((p) => p.andamento.pronta).length,
    },
    pecas: todas.map(({ materiais, etapas, separar, pe, res, variante_da_venda: _v, ...p }) => p),
    // os setores por onde as peças deste pedido passam (as colunas do andamento) — `setoresDasPecas`
    setores_do_pedido: setoresDasPecas(todas, setores, { setoresCorte: conf.setores_de_corte }),
    // o que o Núcleo respondeu (um plano sem a lista de materiais não tem o tecido; sem o plano por peça e sem
    // Estrutura do PCP, não tem os cortes) — a emissão do plano confere isto
    fontes: { plano: !!plano, lista: !!dados, estruturas: todas.filter((p) => p.pe).length, ...(lista && lista.estoque_incompleto ? { estoque_incompleto: lista.estoque_incompleto } : {}) },
    // a sequência do corte: por rodadas de parte (pedido por partes) ou o pedido inteiro
    sequencia: porRodadas ? 'partes' : 'pedido',
    rodadas,
    tecido,
    tecido_fora_do_plano: foraDoPlano.map((p) => p.id),
    perfis,
    // 09/12/2026 — a MESMA SEQUÊNCIA das peças em todos os perfis: o perfil que dá a ordem (guia) e o custo em barras
    // 11/12/2026 — o JÁ CORTADO deste plano (barras e faixas travadas: ficam como foram cortadas)
    travado: travado ? { pecas: travado.pecas.size, tecido_pecas: travado.tecidoPecas.size, barras: [...travado.barras.values()].reduce((n, x) => n + x.barras.length, 0), faixas: travado.faixas.length, ...(travado.tecidoFora && travado.tecidoFora.size ? { tecido_fora: travado.tecidoFora.size } : {}) } : null,
    // 12/12/2026 — os perfis CASADOS com o tecido: a ordem das barras segue os rolos do Corte do tecido
    perfis_casados: perfisCasados,
    // 12/12/2026 — REPLANEJAR SÓ OS PERFIS: o tecido deste plano é o da emissão `versao`, como estava (null = planejado agora)
    tecido_mantido: tecidoEmitido && Array.isArray(tecidoEmitido.tecido) ? { versao: tecidoEmitido.versao != null ? Number(tecidoEmitido.versao) : null } : null,
    sequencia_dos_perfis: guia
      ? {
        ligada: true, guia: nomeDaGuia, niveis: guia.niveis.map((n) => n.materiais), origem: guia.origem, perfis_que_seguem: perfis.filter((x) => x.segue_sequencia).length, barras_a_mais: barrasAMais,
        // 12/12/2026 — os perfis que saíram da sequência pela perda tolerável (o teto do perfil): voltaram ao encaixe de menor perda
        ...(grupos.some((g) => saiuDaArrumacao(g)) ? { fora_pela_perda: grupos.filter((g) => saiuDaArrumacao(g)).map((g) => g.nome) } : {}),
      }
      : { ligada: conf.perfis_mesma_sequencia !== false, guia: null, origem: null, perfis_que_seguem: 0, barras_a_mais: 0 },
    // 10/12/2026 — a sobra mínima: o retalho deste plano e o do mesmo pedido sem a arrumação (barras e retalho)
    // 11/12/2026 — a ORDEM PARA A SERRA: o modo que valeu e o que custou (barras) e ganhou (trocas de medida)
    serra_dos_perfis: serraDosPerfis,
    retalho_dos_perfis: {
      ligado: evitaRetalho, sobra_minima_cm: sobraMinimaCm,
      retalho_m: r2(retalhoDe(encaixes) / 1000), retalho_sem_m: r2(retalhoDe(planoSem.encaixes) / 1000),
      barras: somaDasBarras(encaixes), barras_sem: somaDasBarras(planoSem.encaixes),
      // 12/12/2026 — os perfis com sobra mínima PRÓPRIA (Parâmetros → Perfis): no lugar da geral
      ...(perfis.some((x) => x.limites && x.limites.sobra_minima_origem === 'perfil')
        ? { por_perfil: perfis.filter((x) => x.limites && x.limites.sobra_minima_origem === 'perfil').map((x) => ({ perfil: x.perfil, sobra_minima_cm: x.limites.sobra_minima_cm })) }
        : {}),
    },
    itens_por_formula: [...porFormula.values()],
    // as margens de produção que entraram neste plano (de onde vieram e quanto)
    folgas,
    // o nível do planejado × consumido deste plano: 'pedido' (resumido) ou 'detalhado' — os documentos de
    // corte só trazem o "REAL" rolo a rolo no detalhado
    consumo_nivel: (conf.consumo && conf.consumo.nivel) || 'pedido',
    partes,
    compra,
    // o que separar no pedido inteiro, por destino, e o kit de cada estrutura
    ...separacaoDasPecas(todas),
    conferencia,
    avisos,
  };
}
