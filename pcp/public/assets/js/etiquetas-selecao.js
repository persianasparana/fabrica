/**
 * IMPRIMIR SÓ UMA PARTE DAS ETIQUETAS (08/12/2026) — a escolha das peças na aba Etiquetas. Módulo PURO (sem DOM):
 * roda na página (`window.PCPEtqSelecao`) e nos testes do servidor (`server/test/etiquetas-selecao.test.mjs`, como
 * CommonJS).
 *
 * Pedido do cliente: *"só consigo imprimir tudo, gostaria de poder imprimir por parte, por rolo, por ambiente e etc. ou
 * até mesmo uma só peça."* A prévia (`GET /pcp/etiquetas/dados`) traz, em cada etiqueta, a PARTE (pedido por partes), o
 * CÔMODO (o da montagem), o ROLO do tecido de onde a peça sai (do plano) e quantas vezes ela já teve etiqueta impressa
 * NAQUELE setor (`impressa`). Aqui:
 *   · `opcoes(dados)`             — o que cada filtro oferece, com quantas peças cada opção tem;
 *   · `selecionadas(dados, f)`    — as peças que os filtros escolhem (todos juntos: parte E ambiente E rolo…);
 *   · `doGrupo(g, sel, f)`        — as etiquetas de um setor que saem (com "só as que ainda não têm etiqueta", as que
 *                                   nunca foram impressas NESTE setor; com "só as peças que ainda não foram baixadas
 *                                   neste setor" — 14/12/2026 —, as que ainda não têm a etapa concluída NELE: `baixada`);
 *   · `descricao(f, ops)`         — o filtro em palavras, para o histórico e o título da janela de impressão.
 * Quem imprime manda os ids ao servidor (`selecao.pecas`): sai o que se viu na prévia, na sequência do plano.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.PCPEtqSelecao = fabrica();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const txt = (v) => String(v == null ? '' : v).trim();
  /** para comparar texto: sem acento, sem diferença de maiúsculas, espaços simples */
  const norm = (v) => txt(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
  const natural = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
  const SEP = '|';

  /** o filtro sem nada escolhido (imprime-se o pedido inteiro, como sempre) */
  function filtroVazio() {
    return { parte: '', ambiente: '', rolo: '', rodada: '', item: '', busca: '', naoImpressas: false, naoBaixadas: false };
  }

  /** algum filtro escolhido? (sem nenhum, a impressão é a de sempre: o pedido ou o setor inteiro) */
  function ativo(f) {
    return !!(f && (f.parte || f.ambiente || f.rolo || f.rodada || f.item || txt(f.busca) || f.naoImpressas || f.naoBaixadas));
  }

  /** uma etiqueta por peça (as do primeiro setor que a tiver) — a parte, o cômodo e o rolo são da peça */
  function pecasDaPrevia(dados) {
    const m = new Map();
    for (const g of (dados && dados.grupos) || []) {
      for (const e of (g && g.etiquetas) || []) if (!m.has(Number(e.peca_id))) m.set(Number(e.peca_id), e);
    }
    return m;
  }

  const chaveParte = (e) => (txt(e.parte) ? `${e.pedido}${SEP}${txt(e.parte)}` : null);
  const chaveAmbiente = (e) => `${e.pedido}${SEP}${txt(e.comodo)}`;
  const chaveRolo = (e) => (e.rolo && e.rolo.chave != null ? `${e.pedido}${SEP}${e.rolo.chave}` : null);
  // 09/12/2026 — a rodada do corte dos perfis em que a etiqueta da peça sai (a da 1ª barra dela)
  const chaveRodada = (e) => (e.rodada_perfis && e.rodada_perfis.chave != null ? `${e.pedido}${SEP}${e.rodada_perfis.chave}` : null);
  const chaveItem = (e) => (e.item_seq != null ? `${e.pedido}${SEP}${e.item_seq}` : null);

  /**
   * O que cada filtro oferece: `{ total, pedidos, partes, ambientes, rolos, itens }`, cada lista `[{ valor, nome, n }]`
   * (n = quantas peças) na ordem em que o PCP procura — partes e ambientes pela ordem natural (PARTE 2 antes da PARTE
   * 10), rolos por tecido → largura → nº (os "fora dos rolos" no fim), itens pelo nº do item. Com mais de um pedido na
   * prévia, o nome leva o pedido na frente.
   * Com o filtro `f`, as listas de ambiente, rolo e item só trazem o que combina com os OUTROS filtros escolhidos (com a
   * PARTE 3 escolhida, os ambientes, os rolos e os itens da PARTE 3) e contam as peças dentro deles. A lista das PARTES
   * traz sempre todas (é ela que manda: trocar a parte limpa o ambiente que não é dela) e a busca não restringe lista
   * nenhuma (digitar não pode apagar o que foi escolhido). `total` é sempre o pedido inteiro.
   */
  function opcoes(dados, f) {
    const todas = [...pecasDaPrevia(dados).values()];
    const pedidos = [];
    for (const e of todas) if (!pedidos.includes(e.pedido)) pedidos.push(e.pedido);
    const passa = (e, exceto) => !f || exceto === 'parte'
      || ((!f.parte || chaveParte(e) === f.parte)
        && (exceto === 'ambiente' || !f.ambiente || chaveAmbiente(e) === f.ambiente)
        && (exceto === 'rolo' || !f.rolo || chaveRolo(e) === f.rolo)
        && (exceto === 'rodada' || !f.rodada || chaveRodada(e) === f.rodada)
        && (exceto === 'item' || !f.item || chaveItem(e) === f.item));
    const varios = pedidos.length > 1;
    const com = (pedido, nome) => (varios ? `${pedido} · ${nome}` : nome);
    const ordemPedido = (p) => pedidos.indexOf(p);
    const juntar = (campo, chaveDe, montar) => {
      const m = new Map();
      for (const e of todas) {
        if (!passa(e, campo)) continue;
        const k = chaveDe(e);
        if (k == null) continue;
        if (!m.has(k)) m.set(k, { valor: k, n: 0, ...montar(e) });
        m.get(k).n += 1;
      }
      return [...m.values()];
    };
    const partes = juntar('parte', chaveParte, (e) => ({ nome: com(e.pedido, txt(e.parte)), pedido: e.pedido, base: txt(e.parte) }))
      .sort((a, b) => (ordemPedido(a.pedido) - ordemPedido(b.pedido)) || natural(a.base, b.base));
    const ambientes = juntar('ambiente', chaveAmbiente, (e) => ({ nome: com(e.pedido, txt(e.comodo) || '(sem ambiente)'), pedido: e.pedido, base: txt(e.comodo) }))
      .sort((a, b) => (ordemPedido(a.pedido) - ordemPedido(b.pedido)) || ((a.base ? 0 : 1) - (b.base ? 0 : 1)) || natural(a.base, b.base));
    const rolos = juntar('rolo', chaveRolo, (e) => ({ nome: com(e.pedido, txt(e.rolo.nome) || 'rolo'), pedido: e.pedido, r: e.rolo }))
      .sort((a, b) => (ordemPedido(a.pedido) - ordemPedido(b.pedido))
        || ((a.r.fora ? 1 : 0) - (b.r.fora ? 1 : 0))
        || natural(txt(a.r.tecido), txt(b.r.tecido))
        || ((a.r.largura_m == null ? 1e9 : a.r.largura_m) - (b.r.largura_m == null ? 1e9 : b.r.largura_m))
        || ((a.r.n == null ? 0 : a.r.n) - (b.r.n == null ? 0 : b.r.n)));
    const itens = juntar('item', chaveItem, (e) => ({ nome: com(e.pedido, `Item ${e.item_seq}${txt(e.produto) ? ` — ${txt(e.produto)}` : ''}`), pedido: e.pedido, seq: Number(e.item_seq) }))
      .sort((a, b) => (ordemPedido(a.pedido) - ordemPedido(b.pedido)) || (a.seq - b.seq));
    const rodadas = juntar('rodada', chaveRodada, (e) => ({ nome: com(e.pedido, txt(e.rodada_perfis.nome) || 'rodada'), pedido: e.pedido, num: Number(e.rodada_perfis.n) || 0 }))
      .sort((a, b) => (ordemPedido(a.pedido) - ordemPedido(b.pedido)) || (a.num - b.num));
    const limpo = (lista) => lista.map((o) => ({ valor: o.valor, nome: o.nome, n: o.n }));
    return { total: todas.length, pedidos, partes: limpo(partes), ambientes: limpo(ambientes), rolos: limpo(rolos), rodadas: limpo(rodadas), itens: limpo(itens) };
  }

  /** a escolha que não existe mais nas opções (outra prévia, outro plano, ou que não combina com os outros filtros —
   *  `opcoes(dados, f)`) volta a "todas" */
  function limpar(f, ops) {
    const out = Object.assign(filtroVazio(), f || {});
    const tem = (lista, v) => (lista || []).some((o) => o.valor === v);
    if (out.parte && !tem(ops && ops.partes, out.parte)) out.parte = '';
    if (out.ambiente && !tem(ops && ops.ambientes, out.ambiente)) out.ambiente = '';
    if (out.rolo && !tem(ops && ops.rolos, out.rolo)) out.rolo = '';
    if (out.rodada && !tem(ops && ops.rodadas, out.rodada)) out.rodada = '';
    if (out.item && !tem(ops && ops.itens, out.item)) out.item = '';
    out.busca = txt(out.busca);
    out.naoImpressas = out.naoImpressas === true;
    out.naoBaixadas = out.naoBaixadas === true;
    return out;
  }

  /**
   * Os termos da busca: separados por vírgula, ponto e vírgula ou linha. Termo com cara de CÓDIGO de peça (PP961-1) =
   * aquela peça; os demais = "contém" no código, no ambiente, na parte, no produto, na coleção e na cor ("PP961" = as
   * peças do item 961; "recepção" = todos os ambientes com Recepção no nome).
   */
  function termosDaBusca(texto) {
    return txt(texto).split(/[,;\n]+/).map(norm).filter(Boolean)
      .map((t) => (/^pp\d+-\d+$/.test(t) ? { codigo: t } : { contem: t }));
  }

  function combinaBusca(e, termos) {
    if (!termos.length) return true;
    const codigo = norm(e.codigo);
    const texto = [e.codigo, e.comodo, e.parte, e.produto, e.colecao, e.cor_tecido].map(norm).join('\n');
    return termos.some((t) => (t.codigo ? codigo === t.codigo : texto.includes(t.contem)));
  }

  /**
   * As peças que os filtros escolhem (Set de ids): parte E ambiente E rolo E item E busca. Sem filtro, todas.
   * "Só as que ainda não têm etiqueta" e "só as que ainda não foram baixadas" não entram aqui — são de cada SETOR (`doGrupo`).
   */
  function selecionadas(dados, f) {
    const termos = termosDaBusca(f && f.busca);
    const out = new Set();
    for (const [id, e] of pecasDaPrevia(dados)) {
      if (f && f.parte && chaveParte(e) !== f.parte) continue;
      if (f && f.ambiente && chaveAmbiente(e) !== f.ambiente) continue;
      if (f && f.rolo && chaveRolo(e) !== f.rolo) continue;
      if (f && f.rodada && chaveRodada(e) !== f.rodada) continue;
      if (f && f.item && chaveItem(e) !== f.item) continue;
      if (!combinaBusca(e, termos)) continue;
      out.add(id);
    }
    return out;
  }

  /** as etiquetas de um setor que saem: as peças escolhidas, na ordem do setor; com "só as que ainda não têm etiqueta",
   *  as que nunca foram impressas NESTE setor; com "só as que ainda não foram baixadas", as que ainda não têm a etapa
   *  concluída NESTE setor (`baixada`) */
  function doGrupo(g, sel, f) {
    return ((g && g.etiquetas) || []).filter((e) => (!sel || sel.has(Number(e.peca_id)))
      && !(f && f.naoImpressas && Number(e.impressa) > 0)
      && !(f && f.naoBaixadas && e.baixada === true));
  }

  /** o filtro em palavras ("PARTE 1 · ambiente Recepção · só as que ainda não têm etiqueta") — sem filtro, '' */
  function descricao(f, ops) {
    if (!ativo(f)) return '';
    const nome = (lista, v) => { const o = (lista || []).find((x) => x.valor === v); return o ? o.nome : ''; };
    const partes = [];
    if (f.parte) partes.push(nome(ops && ops.partes, f.parte) || 'parte');
    if (f.ambiente) partes.push(`ambiente ${nome(ops && ops.ambientes, f.ambiente) || '?'}`);
    if (f.rolo) partes.push(`rolo ${nome(ops && ops.rolos, f.rolo) || '?'}`);
    if (f.rodada) partes.push(`corte dos perfis: ${nome(ops && ops.rodadas, f.rodada) || 'rodada'}`);
    if (f.item) partes.push(nome(ops && ops.itens, f.item) || 'item');
    if (txt(f.busca)) partes.push(`busca "${txt(f.busca)}"`);
    if (f.naoImpressas) partes.push('só as que ainda não têm etiqueta');
    if (f.naoBaixadas) partes.push('só as que ainda não foram baixadas no setor');
    return partes.join(' · ');
  }

  return { filtroVazio, ativo, pecasDaPrevia, opcoes, limpar, termosDaBusca, combinaBusca, selecionadas, doGrupo, descricao };
}));
