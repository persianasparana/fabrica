/**
 * ETIQUETAS NA SEQUÊNCIA DO PLANO (29/11/2026) — a parte que lê o banco e o plano de produção do pedido.
 * A regra (a ordem de cada documento, o documento que cada setor segue) é `sequencia-plano.js`, puro.
 *
 * Pedido do cliente: *"é importante na impressão da etiqueta seguir a sequência do plano"*.
 *
 *   · `ordenarEtiquetasPeloPlano(dados, …)` — recebe o que `dadosEtiquetas` montou (um grupo por setor, uma
 *     etiqueta por peça, na ordem dos itens) e devolve cada grupo na ordem do documento que o setor segue, com a
 *     posição de cada peça no plano (`seq`, `onde`, `corte_tecido`) e o plano usado (`planos`).
 *   · O plano é o EMITIDO (o mesmo do papel da bancada). Pedido ainda não emitido: na PRÉVIA, o plano calculado
 *     agora; na IMPRESSÃO, o plano é emitido (versão 1) — a etiqueta é um documento do lote como os outros, e a
 *     1ª impressão de qualquer um deles emite o plano. Sem plano (Núcleo fora, pedido antigo), a ordem dos itens,
 *     com aviso — a etiqueta nunca deixa de sair.
 *   · A etiqueta segue O PAPEL QUE ESTÁ NA BANCADA: pedido não emitido que já teve o Plano de corte por peça
 *     (o documento antigo, na ordem dos itens) impresso continua com as etiquetas na ordem dos itens — até o
 *     lote ser emitido, ou alguém escolher a sequência do lote na hora (`forcar`).
 *   · `etiquetasImpressas(pedido, doc)` — para a Visão geral do lote: em que sequência as etiquetas de cada
 *     setor foram impressas e se essa ordem ainda é a do plano (reemitir o plano pode mudar a ordem do corte).
 */
import { q } from './db.js';
import { emissaoAtual, emitirPlano } from './producao-emissao.js';
import { producaoDoPedido, carregarProducaoCfg, impressoesDoPedido } from './producao-pedido.js';
import {
  SEQUENCIAS_DE_ETIQUETA, NOME_DA_SEQUENCIA, COMO_DA_SEQUENCIA, sequenciasDoPlano, sequenciaDoSetor, ondeNoPlano,
  assinaturaDaSequencia, ordenarPelaSequencia, dadosDoPlanoPorPeca, etiquetaComOPlano,
} from './sequencia-plano.js';
import { modeloUsaPlano } from './etiquetas-modelo.js';

/** as sequências que a tela oferece, com o nome do documento e como ele anda */
export const OPCOES_DE_SEQUENCIA = SEQUENCIAS_DE_ETIQUETA.map((tipo) => ({ tipo, nome: NOME_DA_SEQUENCIA[tipo], como: COMO_DA_SEQUENCIA[tipo] }));

/** `"1:tecido,2:montagem"` ou `{ "1": "tecido" }` → `{ "1": "tecido", "2": "montagem" }` (só o que é válido) */
export function lerEscolhas(bruto) {
  const out = {};
  const pares = typeof bruto === 'string'
    ? bruto.split(',').map((x) => x.split(':'))
    : (bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? Object.entries(bruto) : []);
  for (const [id, tipo] of pares) {
    const n = Number(String(id == null ? '' : id).trim());
    const t = String(tipo == null ? '' : tipo).trim();
    if (Number.isInteger(n) && n > 0 && SEQUENCIAS_DE_ETIQUETA.includes(t)) out[String(n)] = t;
  }
  return out;
}

/**
 * O plano de um pedido para ordenar as etiquetas.
 * @param opts.emitir     na impressão: pedido ainda não emitido tem o plano EMITIDO agora (versão 1)
 * @param opts.soEmitido  reimpressão de peças avulsas: só o plano emitido (não calcula nem emite nada)
 * @param opts.forcar     alguém escolheu na hora a sequência do lote: vale mesmo com o plano de corte antigo impresso
 * @returns { doc, versao, quando, ao_vivo, emitiu, erro?, papel_antigo? }  — `doc: null` = sem plano (a ordem dos itens)
 */
export async function planoParaAsEtiquetas(pedido, { emitir = false, soEmitido = false, forcar = false, userId = null, userNome = null } = {}) {
  const codigo = String(pedido || '').trim();
  let e = await emissaoAtual(codigo, { comPlano: true });
  let emitiu = false; let falhaAoEmitir = null;
  // pedido NÃO emitido que já teve o PLANO DE CORTE POR PEÇA (o documento antigo) impresso e nenhum documento do
  // lote: a bancada corta por aquele papel, que é na ordem dos itens — a etiqueta segue ele, e nada é emitido
  if (!e && !soEmitido && !forcar) {
    const imp = await impressoesDoPedido(codigo).catch(() => ({}));
    const antigo = imp.plano_por_peca && imp.plano_por_peca.vezes > 0 ? imp.plano_por_peca : null;
    const doLote = Object.keys(imp).some((k) => k !== 'plano_por_peca' && imp[k] && imp[k].vezes > 0);
    if (antigo && !doLote) return { doc: null, versao: null, quando: null, ao_vivo: false, emitiu: false, papel_antigo: { quando: antigo.ultima || null } };
  }
  if (!e && emitir && !soEmitido) {
    try {
      const out = await emitirPlano(codigo, { origem: 'impressao', motivo: 'emitido na impressão das etiquetas', userId, userNome });
      emitiu = !!out.emitido;
      e = await emissaoAtual(codigo, { comPlano: true });
    } catch (err) { falhaAoEmitir = err.message; }
  }
  if (e) return { doc: e.plano, versao: Number(e.versao), quando: e.quando, ao_vivo: false, emitiu };
  if (soEmitido) return { doc: null, versao: null, quando: null, ao_vivo: false, emitiu: false, sem_emissao: true };
  try {
    const doc = await producaoDoPedido(codigo);
    return { doc, versao: null, quando: null, ao_vivo: true, emitiu: false, ...(falhaAoEmitir ? { falha_ao_emitir: falhaAoEmitir } : {}) };
  } catch (err) {
    return { doc: null, versao: null, quando: null, ao_vivo: false, emitiu: false, erro: err.message };
  }
}

/** não deixa a etiqueta esperando o Núcleo: passou do limite, segue sem o plano (a ordem dos itens, com aviso) */
function comLimite(promessa, ms) {
  let t;
  const limite = new Promise((resolve) => {
    t = setTimeout(() => resolve({ doc: null, versao: null, quando: null, ao_vivo: false, emitiu: false, erro: `o plano de produção não respondeu em ${Math.round(ms / 1000)} s` }), ms);
    if (t.unref) t.unref();
  });
  // erro ao ler o plano (banco, Núcleo) também não segura a etiqueta: segue sem o plano, dizendo por quê
  const segura = promessa.catch((err) => ({ doc: null, versao: null, quando: null, ao_vivo: false, emitiu: false, erro: err && err.message ? err.message : 'erro ao ler o plano' }));
  return Promise.race([segura.finally(() => clearTimeout(t)), limite]);
}

/**
 * Põe cada grupo (setor) na ordem do documento que o setor segue e anota a posição de cada peça no plano.
 * @param dados  o resultado de `dadosEtiquetas` — `{ grupos: [{ setor, modelo, etiquetas }], pedidos, avisos }`
 * @param opts.escolhas  `{ [setorId]: 'tecido' | 'perfis' | 'montagem' | 'pedido' }` — a escolha feita na hora
 * @returns os mesmos dados, com `grupos[].sequencia`, `etiquetas[].{seq, seq_total, onde, corte_tecido, fora_do_plano}`,
 *          `planos[]` (o plano usado por pedido), `sequencias` (as opções da tela) e `detalhe` (o que vai para o log)
 */
export async function ordenarEtiquetasPeloPlano(dados, { escolhas = null, emitir = false, soEmitido = false, userId = null, userNome = null, limiteMs = 25000 } = {}) {
  const grupos = (dados && dados.grupos) || [];
  const avisos = [...((dados && dados.avisos) || [])];
  const avisar = (texto) => { if (!avisos.includes(texto)) avisos.push(texto); };
  if (!grupos.length) return { ...dados, avisos, planos: [], sequencias: OPCOES_DE_SEQUENCIA, detalhe: null };

  const cfg = await carregarProducaoCfg();
  const { rows: setores } = await q('SELECT id, nome, ordem, ordem_corte FROM pcp_setores WHERE ativo = TRUE ORDER BY ordem, id');
  const escolhidas = lerEscolhas(escolhas);
  // alguém escolheu na hora uma sequência do lote: ela vale mesmo no pedido que segue o plano de corte antigo
  const forcar = Object.values(escolhidas).some((t) => t !== 'pedido');
  const dataBR = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const tipoDe = new Map(grupos.map((g) => [Number(g.setor.id), sequenciaDoSetor(g.setor, { cfg, setores, escolha: escolhidas[String(g.setor.id)] || null })]));
  // os pedidos, na ordem em que as etiquetas vieram (um pedido inteiro antes do outro)
  const pedidos = [...new Set(grupos.flatMap((g) => g.etiquetas.map((e) => e.pedido)))];

  // o plano de cada pedido — quando algum setor segue o plano, ou quando o modelo de algum setor mostra um campo
  // que vem do plano (07/12/2026: corte do tecido L × A, cortes de perfil, posição no plano). Só os CAMPOS (todos
  // os setores na ordem dos itens): só o plano JÁ EMITIDO — nada é calculado no Núcleo nem emitido (emitir reserva
  // os rolos do estoque de tecido; quem emite é a impressão na sequência do plano ou o lote)
  const planos = new Map();
  const seguePlano = [...tipoDe.values()].some((x) => x.tipo !== 'pedido');
  const soOsCampos = !seguePlano && grupos.some((g) => modeloUsaPlano(g.modelo));
  if (seguePlano || soOsCampos) {
    for (const pedido of pedidos) {
      const pl = await comLimite(planoParaAsEtiquetas(pedido, { emitir: emitir && seguePlano, soEmitido: soEmitido || soOsCampos, forcar, userId, userNome }), limiteMs);
      planos.set(pedido, { ...pl, seqs: pl.doc ? sequenciasDoPlano(pl.doc) : null, porPeca: pl.doc ? dadosDoPlanoPorPeca(pl.doc) : null });
    }
  }
  for (const [pedido, pl] of planos) {
    if (soOsCampos) {
      if (pl.sem_emissao) avisar(`Pedido ${pedido}: o plano de produção ainda NÃO foi emitido — os campos do plano no modelo (corte do tecido, cortes de perfil, posição no plano) saem vazios. Emita o plano no Lote de produção (Visão geral) e gere as etiquetas de novo.`);
      else if (!pl.doc) avisar(`Pedido ${pedido}: sem o plano de produção${pl.erro ? ` (${pl.erro})` : ''} — os campos do plano no modelo saem vazios.`);
      continue;
    }
    if (pl.emitiu) avisar(`Pedido ${pedido}: o plano de produção foi EMITIDO agora (versão ${pl.versao}), junto com as etiquetas — os documentos do lote passam a mostrar este mesmo plano.`);
    else if (pl.ao_vivo && emitir) avisar(`Pedido ${pedido}: o plano de produção não pôde ser emitido agora${pl.falha_ao_emitir ? ` (${pl.falha_ao_emitir})` : ''} — as etiquetas seguem o plano calculado neste momento. Confira a ordem com o documento de corte antes de usar.`);
    else if (pl.ao_vivo) avisar(`Pedido ${pedido}: o plano de produção ainda NÃO foi emitido — a sequência mostrada é a do plano calculado agora. Ao imprimir as etiquetas o plano é emitido (versão 1), como na primeira impressão de qualquer documento do lote.`);
    else if (pl.papel_antigo) avisar(`Pedido ${pedido}: o Plano de corte por peça (o documento antigo, na ordem dos itens) já foi impresso${pl.papel_antigo.quando ? ` em ${dataBR(pl.papel_antigo.quando)}` : ''} e o lote de produção deste pedido ainda não foi emitido — as etiquetas saem na ORDEM DOS ITENS, que é a daquele papel. Para a sequência do lote (rolo → faixa → peça), escolha-a em "Sequência das etiquetas" ou emita o plano em Lote de produção → Visão geral.`);
    else if (!pl.doc && !pl.sem_emissao) avisar(`Pedido ${pedido}: sem plano de produção${pl.erro ? ` (${pl.erro})` : ''} — as etiquetas saem na ordem dos itens do pedido.`);
  }

  const saida = grupos.map((g) => {
    const { tipo, origem } = tipoDe.get(Number(g.setor.id));
    const porPedido = new Map();
    for (const e of g.etiquetas) { if (!porPedido.has(e.pedido)) porPedido.set(e.pedido, []); porPedido.get(e.pedido).push(e); }
    const etiquetas = []; const dosPedidos = [];
    for (const pedido of pedidos) {
      const es = porPedido.get(pedido) || [];
      if (!es.length) continue;
      const pl = planos.get(pedido) || null;
      const seqs = pl && pl.seqs;
      // o documento pedido não existe neste plano (pedido sem corte de tecido por rolo…): vale a ordem dos itens
      const efetivo = !seqs || tipo === 'pedido' ? 'pedido' : (seqs.tem[tipo] ? tipo : 'pedido');
      if (seqs && tipo !== 'pedido' && efetivo === 'pedido') avisar(`Pedido ${pedido}: o plano não tem ${NOME_DA_SEQUENCIA[tipo].toLowerCase()} — as etiquetas do setor ${g.setor.nome} saem na ordem dos itens do pedido.`);
      const lista = seqs ? seqs[efetivo] : null;
      const pos = new Map((lista || []).map((x, i) => [Number(x.id), { n: i + 1, x }]));
      const noTecido = new Map(((seqs && seqs.tecido) || []).map((x) => [Number(x.id), x]));
      let fora = 0;
      for (const e of (lista ? ordenarPelaSequencia(es, lista) : es)) {
        const p = pos.get(Number(e.peca_id)) || null;
        if (lista && !p) fora += 1;
        etiquetas.push({
          // 07/12/2026 — o que o plano diz da peça: o tubo efetivo, a Estrutura, o corte do tecido, os cortes de perfil
          ...etiquetaComOPlano(e, pl && pl.porPeca ? pl.porPeca.get(Number(e.peca_id)) || null : null),
          // a posição da peça na sequência do pedido (a mesma, imprima-se o pedido inteiro ou uma peça só)
          seq: p ? p.n : null,
          seq_total: lista ? lista.length : null,
          onde: p ? ondeNoPlano(efetivo, p.x) : '',
          corte_tecido: noTecido.has(Number(e.peca_id)) ? ondeNoPlano('tecido', noTecido.get(Number(e.peca_id))) : '',
          fora_do_plano: !!(lista && !p),
        });
      }
      // peça que não está no plano = entrou na fila depois dele (no plano calculado agora isso não acontece)
      if (fora && pl && !pl.ao_vivo) avisar(`Pedido ${pedido}: ${fora} peça(s) não estão no plano emitido (versão ${pl.versao}) — entraram na fila depois; as etiquetas delas saem no fim. Confira com o plano de agora (Lote de produção → Visão geral) e reemita.`);
      dosPedidos.push({ pedido, tipo: efetivo, versao: pl ? pl.versao : null, ao_vivo: !!(pl && pl.ao_vivo), fora_do_plano: fora });
    }
    return {
      ...g,
      etiquetas,
      // o documento que o setor segue (o pedido) e o que valeu em cada pedido
      sequencia: { tipo, nome: NOME_DA_SEQUENCIA[tipo], como: COMO_DA_SEQUENCIA[tipo], origem, pedidos: dosPedidos },
    };
  });

  // o tubo do plano de corte diferente do vendido: a etiqueta fica com o VENDIDO (o separado); a variante de corte
  // do plano é de outro tubo — a bancada confere antes de cortar
  const tuboDiverge = new Map();
  for (const g of saida) for (const e of g.etiquetas) {
    if (e.tubo_plano == null) continue;
    if (!tuboDiverge.has(e.pedido)) tuboDiverge.set(e.pedido, new Map());
    tuboDiverge.get(e.pedido).set(Number(e.peca_id), e);
  }
  for (const [pedido, m] of tuboDiverge) {
    const ex = [...m.values()][0];
    avisar(`Pedido ${pedido}: ${m.size} peça(s) com o tubo do plano de corte diferente do vendido (ex.: ${ex.codigo} — vendido ${ex.tubo} mm, plano ${ex.tubo_plano} mm). A etiqueta mostra o tubo VENDIDO (o da lista de materiais); confira a variante de corte dessas peças no Lote de produção.`);
  }

  const listaDePlanos = pedidos.map((pedido) => {
    const pl = planos.get(pedido) || null;
    return { pedido, versao: pl ? pl.versao : null, quando: pl ? pl.quando : null, ao_vivo: !!(pl && pl.ao_vivo), emitiu: !!(pl && pl.emitiu), sem_plano: !pl || !pl.doc, papel_antigo: !!(pl && pl.papel_antigo) };
  });
  // o que fica no log da impressão: a sequência de cada setor e a "impressão digital" da ordem de cada documento
  const detalhe = {
    grupos: saida.map((g) => ({ setor_id: Number(g.setor.id), tipo: g.sequencia.tipo, origem: g.sequencia.origem, pedidos: g.sequencia.pedidos.map((x) => ({ pedido: x.pedido, tipo: x.tipo })) })),
    planos: pedidos.map((pedido) => {
      const pl = planos.get(pedido) || null;
      const s = pl && pl.seqs;
      return { pedido, versao: pl ? pl.versao : null, ao_vivo: !!(pl && pl.ao_vivo), ordem: s ? { tecido: assinaturaDaSequencia(s.tecido), perfis: assinaturaDaSequencia(s.perfis), montagem: assinaturaDaSequencia(s.montagem) } : null };
    }),
  };
  return { ...dados, grupos: saida, avisos, planos: listaDePlanos, sequencias: OPCOES_DE_SEQUENCIA, detalhe };
}

/** O `detalhe` de uma linha do histórico, em palavras: "Corte: corte do tecido · Montagem: montagem e embalagem (plano v2)" */
export function resumoDaSequencia(detalhe, nomeDoSetor = new Map()) {
  if (!detalhe || !Array.isArray(detalhe.grupos) || !detalhe.grupos.length) return null;
  const grupos = detalhe.grupos.map((g) => `${nomeDoSetor.get(Number(g.setor_id)) || `setor ${g.setor_id}`}: ${(NOME_DA_SEQUENCIA[g.tipo] || 'ordem dos itens').toLowerCase()}`);
  const versoes = [...new Set((detalhe.planos || []).filter((p) => p && p.versao != null).map((p) => `v${p.versao}`))];
  const aoVivo = (detalhe.planos || []).some((p) => p && p.ao_vivo);
  return `${grupos.join(' · ')}${versoes.length ? ` (plano ${versoes.join(', ')})` : (aoVivo ? ' (plano não emitido)' : '')}`;
}

/**
 * As etiquetas já impressas do pedido, para a Visão geral do lote: por setor, a última impressão do pedido
 * INTEIRO (reimpressão de peça avulsa não conta), em que sequência saiu e se essa ordem ainda é a do plano.
 * @param doc  o plano que a tela está mostrando (o emitido, ou o de agora)
 * @returns { vezes, ultima, por, setores: [{ setor_id, setor, tipo, nome, versao, quando, por, em_dia }], desatualizadas }
 *   `em_dia`: true = a ordem impressa é a do plano; false = o plano mudou de ordem depois; null = não dá para
 *   saber (impressão antiga, ou etiquetas na ordem dos itens)
 */
export async function etiquetasImpressas(pedido, doc) {
  const codigo = String(pedido || '').trim();
  const vazio = { vezes: 0, ultima: null, por: null, setores: [], desatualizadas: false };
  if (!codigo) return vazio;
  const { rows } = await q(
    `SELECT l.id, l.setor_id, l.por_nome, l.detalhe, to_char(l.created_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_etiqueta_log l
     WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.pedidos) e WHERE e = $1)
     ORDER BY l.created_at DESC, l.id DESC LIMIT 80`, [codigo]);
  // só a impressão do pedido inteiro (`completo`); as de antes desta regra não têm `detalhe` — contam como inteiras
  const inteiras = rows.filter((r) => !r.detalhe || r.detalhe.completo !== false);
  if (!inteiras.length) return vazio;
  const { rows: setores } = await q('SELECT id, nome, ordem FROM pcp_setores ORDER BY ordem, id');
  const nomeDoSetor = new Map(setores.map((s) => [Number(s.id), s.nome]));
  const ordemDoSetor = new Map(setores.map((s, i) => [Number(s.id), i]));
  const agora = doc ? sequenciasDoPlano(doc) : null;
  const porSetor = new Map();
  for (const r of inteiras) {
    const d = r.detalhe || null;
    const plano = d && Array.isArray(d.planos) ? d.planos.find((x) => x && x.pedido === codigo) || null : null;
    const grupos = d && Array.isArray(d.grupos) ? d.grupos : (r.setor_id != null ? [{ setor_id: Number(r.setor_id), tipo: null }] : []);
    for (const g of grupos) {
      const sid = Number(g.setor_id);
      if (!Number.isFinite(sid) || porSetor.has(sid)) continue;
      // o que valeu NESTE pedido (o documento pode não existir no plano dele: aí foi a ordem dos itens)
      const doPedido = Array.isArray(g.pedidos) ? g.pedidos.find((x) => x && x.pedido === codigo) : null;
      const tipo = SEQUENCIAS_DE_ETIQUETA.includes(doPedido && doPedido.tipo) ? doPedido.tipo : (SEQUENCIAS_DE_ETIQUETA.includes(g.tipo) ? g.tipo : null);
      const impressa = plano && plano.ordem && tipo && tipo !== 'pedido' ? plano.ordem[tipo] || null : null;
      const emDia = impressa && agora ? impressa === assinaturaDaSequencia(agora[tipo]) : null;
      porSetor.set(sid, {
        setor_id: sid, setor: nomeDoSetor.get(sid) || `setor ${sid}`, tipo, nome: tipo ? NOME_DA_SEQUENCIA[tipo] : null,
        versao: plano && plano.versao != null ? Number(plano.versao) : null, quando: r.quando, por: r.por_nome || null, em_dia: emDia,
      });
    }
  }
  const lista = [...porSetor.values()].sort((a, b) => (ordemDoSetor.get(a.setor_id) ?? 1e9) - (ordemDoSetor.get(b.setor_id) ?? 1e9));
  return {
    vezes: inteiras.length, ultima: inteiras[0].quando, por: inteiras[0].por_nome || null,
    setores: lista, desatualizadas: lista.some((s) => s.em_dia === false),
  };
}
