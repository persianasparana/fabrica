/**
 * A SEQUÊNCIA DO PLANO (29/11/2026) — a ORDEM em que as peças aparecem em cada documento do lote de produção.
 * Parte PURA (sem banco, sem rede; testes em `test/sequencia-plano.test.mjs`).
 *
 * Pedido do cliente (29/11): *"é importante na impressão da etiqueta seguir a sequência do plano"*. Até aqui
 * as etiquetas saíam na ordem dos ITENS do pedido (item 1 peça 1, peça 2…), que era a ordem do plano de corte
 * antigo (peça a peça). No lote de produção o corte segue o aproveitamento — rolo → faixa → peça, barra a
 * barra — e a bancada teria de procurar cada etiqueta no meio de centenas.
 *
 * Cada setor trabalha com UM documento, e a etiqueta dele sai na ordem das linhas desse documento:
 *   · `tecido`   — Corte do tecido: rodada → largura do rolo → rolo → faixa → peça; no fim da rodada (ou do
 *                  pedido), as peças fora do plano de rolos;
 *   · `perfis`   — Corte dos perfis: rodada → perfil → barra → corte; a peça entra na 1ª barra em que aparece
 *                  (ela tem vários cortes, a etiqueta é uma só);
 *   · `montagem` — Montagem e embalagem (e a Entrega): parte → cômodo → peça;
 *   · `pedido`   — a ordem dos itens do pedido (como era).
 *
 * ⚠ A travessia de cada documento é a MESMA que a página faz ao desenhá-lo (`pcp/public/assets/js/producao.js`
 * — `docTecido`, `docPerfis`, `docMontagem`). Mudou a ordem de um documento lá? Muda aqui também: a prova no
 * navegador compara a ordem das etiquetas com a ordem das linhas impressas.
 */
import crypto from 'node:crypto';
import { setoresDeCorte, oQueOSetorCorta } from './producao.js';
import { QTD_MAX_DO_CORTE } from './estrutura-peca.js';

const txt = (v) => String(v == null ? '' : v).trim();
const nBR = (v, casas = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** as sequências em que as etiquetas de um setor podem sair */
export const SEQUENCIAS_DE_ETIQUETA = ['tecido', 'perfis', 'montagem', 'pedido'];
/** o documento do lote que dá nome a cada sequência */
export const NOME_DA_SEQUENCIA = {
  tecido: 'Corte do tecido', perfis: 'Corte dos perfis', montagem: 'Montagem e embalagem', pedido: 'Ordem dos itens do pedido',
};
/** como a sequência anda, em palavras */
export const COMO_DA_SEQUENCIA = {
  tecido: 'rolo → faixa → peça', perfis: 'barra a barra', montagem: 'parte → cômodo → peça', pedido: 'item → peça',
};

/**
 * As RODADAS que os documentos de corte mostram: só num pedido cortado por partes, e só as que têm o que cortar
 * ou liberar (a mesma regra da página — `estado.rodadas`).
 */
export function rodadasDoPlano(doc) {
  if (!doc || doc.sequencia !== 'partes') return [];
  return (doc.rodadas || []).filter((r) => (r.tecido || []).length || (r.perfis || []).length || r.fora_do_plano > 0 || (r.libera || []).length);
}

/**
 * A ordem das peças em cada documento do lote.
 * @param doc  o plano de produção do pedido (o EMITIDO ou o calculado agora — `montarProducao`)
 * @returns {
 *   tecido:   [{ id, rolo_m?, rolo_n?, faixa_n?, tecido?, rolo_codigo?, rolo_comprar?, fora?, sem_posicao? }],
 *   perfis:   [{ id, perfil?, barra_n?, sem_posicao? }],
 *   montagem: [{ id, parte?, comodo?, sem_posicao? }],
 *   pedido:   [{ id, item_seq, numero }],
 *   total, tem: { tecido, perfis, montagem }   // `tem` = o documento tem ao menos uma peça posicionada
 * }
 * Toda lista traz TODAS as peças do plano uma vez: a que o documento não cita (peça sem tecido no corte do
 * tecido, cortina no corte dos perfis…) vai para o fim, na ordem dos itens, com `sem_posicao`.
 */
export function sequenciasDoPlano(doc) {
  const d = doc || {};
  const pecas = Array.isArray(d.pecas) ? d.pecas : [];
  const porId = new Map(pecas.map((p) => [Number(p.id), p]));
  const rodadas = rodadasDoPlano(d);

  const nova = () => ({ lista: [], vistos: new Set() });
  const por = (acc, id, onde) => {
    const k = Number(id);
    if (!Number.isFinite(k) || k <= 0 || acc.vistos.has(k)) return;
    acc.vistos.add(k);
    acc.lista.push({ id: k, ...onde });
  };
  /** completa com as peças do plano que o documento não cita (no fim, na ordem dos itens) */
  const fechar = (acc) => {
    const posicionadas = acc.lista.length;
    for (const p of pecas) if (!acc.vistos.has(Number(p.id))) { acc.vistos.add(Number(p.id)); acc.lista.push({ id: Number(p.id), sem_posicao: true }); }
    return { lista: acc.lista, posicionadas };
  };

  // ── CORTE DO TECIDO — a travessia de `docTecido`
  const tecido = nova();
  const larguras = (d.tecido || []).flatMap((t) => (t.larguras || []).map((l) => ({ t, l })));
  const fora = (d.tecido_fora_do_plano || []).map((id) => porId.get(Number(id))).filter(Boolean);
  // 08/12/2026 — com o TECIDO (coleção · cor) e o rolo do estoque: é por eles que a etiqueta é escolhida "por rolo"
  // (a impressão digital da ordem — `assinaturaDaSequencia` — só lê os ids: as chaves a mais não a mudam)
  const daFaixa = (t, l, rolo, f) => {
    const fisico = rolo.estoque && txt(rolo.estoque.codigo) ? { rolo_codigo: txt(rolo.estoque.codigo) } : (rolo.a_comprar ? { rolo_comprar: true } : {});
    // 09/12/2026 — a peça a REFAZER fica na faixa cortada só como registro: a etiqueta dela segue a faixa nova
    for (const ref of f.pecas || []) if (!(f.cortada && ref.refazer)) por(tecido, ref.id, { rolo_m: Number(l.largura_rolo) || null, rolo_n: rolo.n != null ? Number(rolo.n) : null, faixa_n: f.n != null ? Number(f.n) : null, tecido: nomeDoTecido(t), ...fisico });
  };
  if (rodadas.length) {
    const prioridade = new Map((d.partes || []).map((pt) => [pt.parte, pt.rodada]));
    const comCorte = rodadas.filter((r) => (r.tecido || []).length || r.fora_do_plano > 0);
    for (const r of comCorte) {
      for (const { t, l } of larguras) {
        const rolos = l.rolo_a_rolo ? (l.rolos || []).filter((x) => x.rodada === r.n)
          : (l.rolos || []).map((x) => ({ ...x, faixas: (x.faixas || []).filter((f) => f.rodada === r.n) })).filter((x) => x.faixas.length);
        for (const rolo of rolos) for (const f of rolo.faixas || []) daFaixa(t, l, rolo, f);
      }
      for (const p of fora.filter((x) => prioridade.get(x.parte) === r.n)) por(tecido, p.id, { fora: true });
    }
  } else {
    for (const { t, l } of larguras) for (const rolo of l.rolos || []) for (const f of rolo.faixas || []) daFaixa(t, l, rolo, f);
    for (const p of fora) por(tecido, p.id, { fora: true });
  }

  // ── CORTE DOS PERFIS — a travessia de `docPerfis`; a peça entra na 1ª barra em que aparece
  const perfis = nova();
  // (o corte a REFAZER numa barra cortada não conta: a etiqueta segue a barra nova)
  const daBarra = (x, b, rd) => { for (const c of b.cortes || []) if (!(b.cortada && c.refazer)) por(perfis, c.id, { perfil: x.perfil, barra_n: Number(b.n) || null, ...(rd || {}) }); };
  // 09/12/2026 — a RODADA com o nº que o documento Corte dos perfis imprime (a posição entre as rodadas do plano):
  // a tela escolhe as etiquetas "por rodada do corte dos perfis" (as chaves a mais não mudam a impressão digital)
  const rdDe = (r) => ({
    rodada_n: rodadas.indexOf(r) + 1, rodada_total: rodadas.length,
    rodada_libera: (r.libera || []).map(txt).filter(Boolean), rodada_parte: txt(r.parte) || null,
  });
  const guias = (d.perfis || []).filter((x) => x.guia_da_sequencia);
  if (guias.length) {
    // COM O PERFIL-GUIA ("a mesma sequência", 09/12/2026): a etiqueta segue a SEQUÊNCIA das peças — rodada por rodada, as
    // peças na ordem das barras da guia e, no fim da rodada, as que não têm corte da guia (na ordem dos itens). É a ordem
    // que os outros perfis seguem; com a barra que não fecha na rodada, o corte de uma peça da rodada seguinte pode sair
    // antes num outro perfil — a etiqueta dela fica na rodada dela, junto com a guia.
    const conta = (b, c) => !(b.cortada && c.refazer);
    const naGuia = new Set();
    for (const x of guias) for (const b of x.barras || []) for (const c of b.cortes || []) if (conta(b, c)) naGuia.add(Number(c.id));
    const primeiro = new Map(); // a peça sem corte da guia: o perfil e a barra em que ela aparece primeiro
    for (const x of d.perfis || []) {
      if (x.guia_da_sequencia) continue;
      for (const b of x.barras || []) for (const c of b.cortes || []) if (conta(b, c) && !primeiro.has(Number(c.id))) primeiro.set(Number(c.id), { perfil: x.perfil, barra_n: Number(b.n) || null });
    }
    const rodadaDaParte = new Map((d.partes || []).map((pt) => [pt.parte, Number(pt.rodada)]));
    const semGuia = (filtro, rd) => {
      for (const p of pecas) {
        const id = Number(p.id);
        if (naGuia.has(id) || !primeiro.has(id) || !filtro(p)) continue;
        por(perfis, id, { ...primeiro.get(id), ...(rd || {}) });
      }
    };
    if (rodadas.length) {
      for (const r of rodadas) {
        const rd = rdDe(r);
        for (const x of guias) for (const b of (x.barras || []).filter((z) => z.rodada === r.n)) daBarra(x, b, rd);
        semGuia((p) => rodadaDaParte.get(p.parte) === Number(r.n), rd);
      }
      semGuia(() => true, null);
    } else {
      for (const x of guias) for (const b of x.barras || []) daBarra(x, b);
      semGuia(() => true, null);
    }
  } else if (rodadas.length) {
    for (const r of rodadas.filter((x) => (x.perfis || []).length)) {
      const rd = rdDe(r);
      for (const y of r.perfis) {
        const x = (d.perfis || []).find((z) => z.perfil === y.perfil);
        if (!x) continue;
        for (const b of (x.barras || []).filter((z) => z.rodada === r.n)) daBarra(x, b, rd);
      }
    }
  } else {
    for (const x of d.perfis || []) for (const b of x.barras || []) daBarra(x, b);
  }

  // ── MONTAGEM (e ENTREGA) — parte → cômodo → peça, na ordem de entrega das partes
  const montagem = nova();
  const variasPartes = (d.partes || []).length > 1;
  for (const parte of d.partes || []) {
    for (const c of parte.comodos || []) for (const id of c.pecas || []) por(montagem, id, { parte: variasPartes ? txt(parte.parte) || null : null, comodo: txt(c.comodo) || null });
  }

  const t = fechar(tecido); const p = fechar(perfis); const m = fechar(montagem);
  return {
    tecido: t.lista, perfis: p.lista, montagem: m.lista,
    pedido: pecas.map((x) => ({ id: Number(x.id), item_seq: x.item_seq != null ? Number(x.item_seq) : null, numero: x.numero != null ? Number(x.numero) : null })),
    total: pecas.length,
    tem: { tecido: t.posicionadas > 0, perfis: p.posicionadas > 0, montagem: m.posicionadas > 0 },
  };
}

/** o tecido de um grupo do plano, em palavras: "SHEAR ELEGANCE TRADICIONAL · OFF WHITE" */
export function nomeDoTecido(t) {
  return [txt(t && t.colecao), txt(t && t.cor)].filter(Boolean).join(' · ') || 'tecido';
}

/**
 * 08/12/2026 — o ROLO do tecido de onde a peça sai, para escolher as etiquetas "por rolo": o tecido, a largura, o nº
 * do rolo no documento Corte do tecido (e o código do rolo do estoque) e a faixa. `chave` = a mesma em todas as peças do
 * rolo. null = o corte do tecido não cita a peça; a peça "fora dos rolos" (cortada à parte) tem `fora`.
 * @param x  a entrada da peça na sequência `tecido` (`sequenciasDoPlano`)
 */
export function roloDaPeca(x) {
  if (!x || x.sem_posicao) return null;
  if (x.fora) return { chave: 'fora', fora: true, tecido: null, largura_m: null, n: null, codigo: null, a_comprar: false, faixa: null, nome: 'fora dos rolos — cortada à parte' };
  const tecido = txt(x.tecido) || null;
  const largura = x.rolo_m != null && Number.isFinite(Number(x.rolo_m)) ? Number(x.rolo_m) : null;
  const n = x.rolo_n != null && Number.isFinite(Number(x.rolo_n)) ? Number(x.rolo_n) : null;
  const codigo = txt(x.rolo_codigo) || null;
  const nome = [tecido, largura != null ? `${nBR(largura)} m` : null, n != null ? `rolo ${n}` : null].filter(Boolean).join(' · ')
    + (codigo ? ` (${codigo})` : (x.rolo_comprar ? ' (a comprar)' : ''));
  return {
    chave: [tecido || '', largura != null ? largura : '', n != null ? n : ''].join('|'),
    fora: false, tecido, largura_m: largura, n, codigo, a_comprar: !!x.rolo_comprar,
    faixa: x.faixa_n != null && Number.isFinite(Number(x.faixa_n)) ? Number(x.faixa_n) : null,
    nome: nome || 'rolo',
  };
}

/**
 * 09/12/2026 — a RODADA do corte dos perfis em que a etiqueta da peça sai (a da 1ª barra em que ela aparece — a mesma
 * posição da impressão do pedido inteiro), para escolher as etiquetas "por rodada": o nº impresso no documento Corte dos
 * perfis e o que a rodada libera. null = pedido cortado inteiro (sem rodadas) ou peça sem corte de perfil.
 * @param x  a entrada da peça na sequência `perfis` (`sequenciasDoPlano`)
 */
export function rodadaDosPerfisDaPeca(x) {
  if (!x || x.sem_posicao || x.rodada_n == null) return null;
  const n = Number(x.rodada_n);
  if (!Number.isFinite(n) || n <= 0) return null;
  const total = x.rodada_total != null && Number.isFinite(Number(x.rodada_total)) ? Number(x.rodada_total) : null;
  const libera = Array.isArray(x.rodada_libera) ? x.rodada_libera.map(txt).filter(Boolean) : [];
  const lista = libera.length > 1 ? `${libera.slice(0, -1).join(', ')} e ${libera[libera.length - 1]}` : libera[0] || '';
  // curto (cabe no campo da tela): "Rodada 3 de 8 · libera PARTE 3" — o documento diz "libera a montagem da PARTE 3"
  const oQue = libera.length ? `libera ${lista}` : (txt(x.rodada_parte) ? `adianta ${txt(x.rodada_parte)}` : '');
  return { chave: String(n), n, total, libera, nome: `Rodada ${n}${total ? ` de ${total}` : ''}${oQue ? ` · ${oQue}` : ''}` };
}

/** Onde a peça está no documento, em palavras curtas ("2,20 m · rolo 3 · faixa 12"). Vazio = o documento não a cita. */
export function ondeNoPlano(tipo, x) {
  if (!x || x.sem_posicao) return '';
  if (tipo === 'tecido') {
    if (x.fora) return 'fora dos rolos — cortar à parte';
    return [x.rolo_m != null ? `${nBR(x.rolo_m)} m` : null, x.rolo_n != null ? `rolo ${x.rolo_n}` : null, x.faixa_n != null ? `faixa ${x.faixa_n}` : null].filter(Boolean).join(' · ');
  }
  if (tipo === 'perfis') return [txt(x.perfil) || null, x.barra_n != null ? `barra ${x.barra_n}` : null].filter(Boolean).join(' · ');
  if (tipo === 'montagem') return [x.parte, x.comodo].filter(Boolean).join(' · ');
  if (tipo === 'pedido') return x.item_seq != null ? `item ${x.item_seq}${x.numero != null ? ` · peça ${x.numero}` : ''}` : '';
  return '';
}

/** Uma "impressão digital" curta da ordem (para saber depois se as etiquetas foram impressas nesta ordem). */
export function assinaturaDaSequencia(lista) {
  return crypto.createHash('sha1').update((lista || []).map((x) => Number(x && x.id != null ? x.id : x)).join(',')).digest('hex').slice(0, 12);
}

// ── QUAL DOCUMENTO CADA SETOR SEGUE ────────────────────────────────────────────────────────────

/**
 * O documento que o setor segue quando ninguém disse (automático):
 *   · nome com "tecido"/"tela" → corte do tecido;  · nome com "perfil"/"alumínio"/"serra"/"barra" → corte dos perfis;
 *   · setor de CORTE (os `setoresDeCorte` da fábrica) → corte do tecido (é onde a etiqueta é colada);
 *   · os demais (montagem, acabamento, embalagem, qualidade…) → montagem (parte → cômodo → peça).
 */
export function sequenciaAutomaticaDoSetor(setor, idsDeCorte = []) {
  // o nome diz o que o setor corta (a MESMA leitura da regra "peça cortada" — `producao.js oQueOSetorCorta`)
  const corta = oQueOSetorCorta(setor && setor.nome);
  if (corta !== 'tudo') return corta;
  if ((idsDeCorte || []).map(Number).includes(Number(setor && setor.id))) return 'tecido';
  return 'montagem';
}

/**
 * A sequência das etiquetas de um setor, na ordem de quem manda:
 *   1º a escolha feita na hora da impressão (`escolha`);
 *   2º o parâmetro geral `etiquetas.sequencia = 'pedido'` (a fábrica quer a ordem dos itens em tudo);
 *   3º o parâmetro do setor (`etiquetas.setores[id]`);
 *   4º o automático.
 * @returns { tipo, origem: 'escolha' | 'parametro' | 'automatico' }
 */
export function sequenciaDoSetor(setor, { cfg = null, setores = [], escolha = null } = {}) {
  if (SEQUENCIAS_DE_ETIQUETA.includes(escolha)) return { tipo: escolha, origem: 'escolha' };
  const e = (cfg && cfg.etiquetas) || {};
  if (e.sequencia === 'pedido') return { tipo: 'pedido', origem: 'parametro' };
  const doSetor = e.setores && e.setores[String(setor && setor.id)];
  if (SEQUENCIAS_DE_ETIQUETA.includes(doSetor)) return { tipo: doSetor, origem: 'parametro' };
  const corte = setoresDeCorte(setores, cfg ? cfg.setores_de_corte : null);
  return { tipo: sequenciaAutomaticaDoSetor(setor, corte.ids), origem: 'automatico' };
}

/**
 * Ordena `itens` pela sequência: quem está na lista, na ordem dela; quem não está (peça que entrou na fila
 * depois da emissão do plano) vai para o fim, na ordem em que veio. Ordenação estável.
 * @param idDe  como tirar o id da peça de um item (padrão: `item.peca_id`)
 */
export function ordenarPelaSequencia(itens, lista, idDe = (x) => x.peca_id) {
  const pos = new Map((lista || []).map((x, i) => [Number(x.id), i]));
  return (itens || []).map((item, i) => ({ item, i, p: pos.has(Number(idDe(item))) ? pos.get(Number(idDe(item))) : Infinity }))
    .sort((a, b) => (a.p - b.p) || (a.i - b.i)).map((x) => x.item);
}

// ── O QUE A ETIQUETA LÊ DO PLANO (07/12/2026) ─────────────────────────────────────────────────

/**
 * O que a ETIQUETA de cada peça tira do plano de produção (o emitido, ou o calculado agora): o tubo efetivo do
 * plano de corte (o tubo que se corta), a Estrutura do Produto do PCP que vale para a peça, o modelo como o Núcleo o
 * resolveu, o item no pedido, o corte do tecido (L × A, em cm, com os panos) e os cortes de perfil da peça
 * (material e medida em cm, como na Montagem). Peça sem algo disso = o campo fica vazio na etiqueta.
 * @returns Map(id → { tubo, estrutura, produto_nome, item_seq, tecido_corte: { l, a, panos } | null, cortes: [{ comp, perfil, cm, qtd }] })
 */
export function dadosDoPlanoPorPeca(doc) {
  const out = new Map();
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  for (const p of (doc && Array.isArray(doc.pecas) ? doc.pecas : [])) {
    const id = Number(p && p.id);
    if (!Number.isFinite(id) || id <= 0) continue;
    const t = p.tecido && typeof p.tecido === 'object' ? p.tecido : {};
    const l = num(t.corte_largura_cm); const a = num(t.corte_altura_cm);
    const tubo = num(p.tubo);
    out.set(id, {
      tubo: tubo && tubo > 0 ? tubo : null,
      estrutura: p.estrutura && txt(p.estrutura.nome) ? txt(p.estrutura.nome) : null,
      produto_nome: txt(p.produto_nome) || null,
      item_seq: num(p.item_seq),
      tecido_corte: l != null || a != null ? { l, a, panos: num(t.panos) > 1 ? num(t.panos) : 1 } : null,
      // os cortes de perfil, com as MESMAS vezes do documento Corte dos perfis (`producao.js`): quantidade 0 (a
      // fórmula deu 0, deu erro ou passou do teto) não é cortada; fração arredonda para cima
      cortes: (Array.isArray(p.cortes) ? p.cortes : []).filter((c) => c && num(c.cm) != null)
        .map((c) => ({ comp: txt(c.comp) || txt(c.perfil), perfil: txt(c.perfil) || txt(c.comp), cm: num(c.cm), qtd: vezesDoCorte(c.qtd) }))
        .filter((c) => c.qtd > 0),
    });
  }
  return out;
}

/** quantas vezes um corte de perfil sai — a conta do documento Corte dos perfis (`producao.js`) */
export function vezesDoCorte(qtd) {
  const qn = Number(qtd);
  return qtd === 0 ? 0 : (Number.isFinite(qn) && qn > 0 ? Math.min(QTD_MAX_DO_CORTE, Math.ceil(qn)) : 1);
}

/**
 * A etiqueta com o que o plano diz da peça. O TUBO é o que a VENDA cobrou e a lista de materiais separa — o tubo do
 * plano de corte é o da variante de corte (o nominal do produto: na linha "53" da tabela de limites ele diz 47) e só
 * completa a peça de rolô cuja venda não disse o tubo; quando os dois divergem, a etiqueta fica com o vendido e leva
 * `tubo_plano` (a tela avisa). A Estrutura e o nº do item são os do plano (os que os documentos usam); o modelo
 * cotado só completa.
 */
export function etiquetaComOPlano(e, dp) {
  if (!dp) return e;
  const tuboDoPlano = e.de_rolo === false ? null : dp.tubo;
  const vendido = e.tubo_origem === 'venda' && e.tubo != null;
  return {
    ...e,
    tubo: vendido ? e.tubo : (tuboDoPlano != null ? tuboDoPlano : e.tubo),
    tubo_origem: vendido ? 'venda' : (tuboDoPlano != null ? 'plano' : (e.tubo_origem || null)),
    ...(vendido && tuboDoPlano != null && Number(tuboDoPlano) !== Number(e.tubo) ? { tubo_plano: tuboDoPlano } : {}),
    estrutura: dp.estrutura || e.estrutura || null,
    modelo: e.modelo || dp.produto_nome || null,
    // o nº do item como nos documentos do lote (o plano emitido é o papel da bancada)
    item_seq: dp.item_seq != null ? dp.item_seq : e.item_seq,
    tecido_corte: dp.tecido_corte,
    cortes: dp.cortes,
  };
}
