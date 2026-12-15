/**
 * PRODUÇÃO POR ETAPAS do pedido — a parte que lê o banco e o Núcleo (27/11/2026).
 * A regra (o que entra em cada documento) é `producao.js`, puro.
 */
import { q } from './db.js';
import { HttpError } from './util.js';
import { calcularPlanoNucleo } from './ordem-corte-nucleo.js';
import { listaMateriaisDosPedidos } from './lista-materiais.js';
import { planoCorteHabilitado } from './produtos-client.js';
import { montarProducao, planoComoAVenda, resumoDasPartes, parteDoItem, comodoDoItem, travadoDoPlano, numeracaoDasRodadas } from './producao.js';
import { marcasDaBaixa, cortadasPelasEtapas, pecasProtegidas } from './corte-feito.js';
import { rolosDisponiveisParaPedido, divisaoDoPedido, descontadoDoPedido } from './tecido-estoque-db.js';
import { producaoCfg, chaveDaConfirmacao } from './estrutura-peca.js';
import { roteiroDaLinha } from './roteiro.js';
import { linhaDoSku, semEstruturaLocal } from './nucleo-spec.js';
import { tecidoEmitidoServe, ordemDoCorte, anotarDescontado, renomesDesde } from './plano-emitido.js';
const txt = (v) => String(v == null ? '' : v).trim();

/** itens, peças (com as etapas por setor) e setores do pedido — só leitura */
export async function filaDoPedido(pedido) {
  const { rows: itens } = await q(
    `SELECT i.id, i.produto, i.produto_id, i.produto_sku, i.colecao, i.cor_tecido, i.cor_perfil, i.acionamento,
            i.ambiente, i.grupo_pedido, i.ambiente_origem, i.observacoes, i.atributos, i.qnt, i.cliente, i.prioridade,
            to_char(i.data_cliente, 'YYYY-MM-DD') AS data_cliente
     FROM pcp_itens i WHERE i.pedido = $1 ORDER BY i.id`, [pedido]);
  const { rows: pecas } = await q(
    `SELECT pp.id, pp.item_id, pp.numero, pp.cod_barras, pp.largura, pp.altura, pp.medidas, pp.gaveta_id,
            to_char(pp.conclusao, 'YYYY-MM-DD') AS conclusao
     FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id
     WHERE i.pedido = $1 ORDER BY pp.item_id, pp.numero`, [pedido]);
  const { rows: etapas } = await q(
    `SELECT e.peca_id, e.setor_id, e.inicio, e.fim, e.inicio_manual, e.fim_manual
     FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_itens i ON i.id = pp.item_id
     WHERE i.pedido = $1`, [pedido]);
  const porPeca = new Map();
  for (const e of etapas) {
    const k = Number(e.peca_id);
    if (!porPeca.has(k)) porPeca.set(k, []);
    porPeca.get(k).push({ setor_id: Number(e.setor_id), inicio: e.inicio, fim: e.fim, inicio_manual: e.inicio_manual === true, fim_manual: e.fim_manual === true });
  }
  for (const p of pecas) p.etapas = porPeca.get(Number(p.id)) || [];
  // (15/12/2026) `final` = o status do setor é "final" (o fim dele dá baixa na bipagem) — o caminho até a Embalagem (`caminho-producao.js`)
  const { rows: setores } = await q(
    `SELECT s.id, s.nome, s.ordem, s.ordem_corte, COALESCE(st.final, FALSE) AS final
     FROM pcp_setores s LEFT JOIN pcp_status st ON st.id = s.status_id WHERE s.ativo = TRUE ORDER BY s.ordem, s.id`);
  // o ROTEIRO de cada peça (ids de setor): o da Estrutura do item; sem Estrutura local, o da linha (cortina,
  // celular…). Vazio = desconhecido. É por ele que o andamento sabe por quais setores de CORTE a peça passa.
  const { rows: rotas } = await q(
    `SELECT i.id, i.produto_id, i.produto_sku, p.roteiro
     FROM pcp_itens i LEFT JOIN pcp_produtos p ON p.id = i.produto_id WHERE i.pedido = $1`, [pedido]);
  const roteiroDoItem = new Map(); const porLinha = new Map();
  for (const r of rotas) {
    let roteiro = Array.isArray(r.roteiro) ? r.roteiro.map((x) => Number(x && x.setor_id)).filter((x) => Number.isFinite(x) && x > 0) : [];
    if (!roteiro.length && !r.produto_id && semEstruturaLocal(r.produto_sku)) {
      const linha = linhaDoSku(r.produto_sku);
      if (!porLinha.has(linha)) porLinha.set(linha, (await roteiroDaLinha(q, linha)).map((x) => Number(x.setor_id)));
      roteiro = porLinha.get(linha);
    }
    roteiroDoItem.set(Number(r.id), roteiro);
  }
  for (const p of pecas) p.roteiro = roteiroDoItem.get(Number(p.item_id)) || [];
  return { itens, pecas, setores };
}

/** As Estruturas do Produto do PCP (todas — o item pode apontar para uma desativada) */
export async function estruturasDoPcp() {
  const { rows } = await q(
    `SELECT id, chave, nome, familia, tubo, unidade, cortes, componentes, variantes_nucleo, produto_sku, ativo
     FROM pcp_produtos ORDER BY id`);
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

/**
 * Os pares corte × material da barra CONFIRMADOS na prévia de Materiais das estruturas ("Conferi — é o mesmo perfil"),
 * das mudanças em vigor: o lote não avisa "MATERIAL DA BARRA" para eles (09/12/2026). Set de `chaveDaConfirmacao`.
 */
export async function barrasConfirmadas(exec = q) {
  const { rows } = await exec('SELECT confirmadas FROM pcp_estrutura_mudancas WHERE desfeita_em IS NULL AND confirmadas IS NOT NULL');
  const out = new Set();
  for (const r of rows) for (const c of (Array.isArray(r.confirmadas) ? r.confirmadas : [])) if (c && c.corte && c.material) out.add(chaveDaConfirmacao(c.corte, c.material));
  return out;
}

/** Os parâmetros da produção (`pcp_config.producao_cfg`), saneados; sem a chave, o padrão do código. */
export async function carregarProducaoCfg() {
  const { rows } = await q(`SELECT valor FROM pcp_config WHERE chave = 'producao_cfg'`);
  return producaoCfg(rows[0] ? rows[0].valor : null);
}

/** as sequências de corte que um pedido pode ter (a da fábrica é `producao_cfg.sequencia_de_corte`) */
export const SEQUENCIAS = ['partes', 'pedido'];

/** os documentos da produção por etapas — cada um é impresso (e registrado) em separado */
export const DOCS_DE_PRODUCAO = ['partes', 'separacao', 'tecido', 'perfis', 'montagem', 'entrega', 'consumo', 'compra'];
/** os documentos que saem POR PARTE (a impressão de uma parte só fica registrada com a parte) */
const DOCS_POR_PARTE = ['montagem', 'entrega', 'separacao'];
const MODO = (doc) => `prod-${doc}`;

/**
 * O que já foi impresso deste pedido: por documento `{ vezes, ultima, por }` (a montagem também por
 * parte) e `plano_por_peca` — o Plano de corte antigo (um documento só, por peça), para a bancada não
 * cortar duas vezes por documentos diferentes. Mesmo log da Ordem de Corte (`pcp_ordem_corte_log`).
 */
export async function impressoesDoPedido(pedido) {
  const { rows } = await q(
    `SELECT l.modo, l.detalhe, l.por_nome, to_char(l.created_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_ordem_corte_log l
     WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.pedidos) e WHERE e = $1)
     ORDER BY l.created_at DESC, l.id DESC`, [pedido]);
  const out = {};
  const soma = (alvo, r) => {
    if (!alvo.vezes) { alvo.ultima = r.quando; alvo.por = r.por_nome || null; }
    alvo.vezes = (alvo.vezes || 0) + 1;
  };
  for (const r of rows) {
    const doc = String(r.modo || '').startsWith('prod-') ? String(r.modo).slice(5) : 'plano_por_peca';
    if (!out[doc]) out[doc] = { vezes: 0, ultima: null, por: null };
    soma(out[doc], r);
    if (DOCS_POR_PARTE.includes(doc)) {
      const parte = r.detalhe || '';
      if (!out[doc].partes) out[doc].partes = {};
      if (!out[doc].partes[parte]) out[doc].partes[parte] = { vezes: 0, ultima: null, por: null };
      soma(out[doc].partes[parte], r);
    }
  }
  return out;
}

/** Registra a impressão de UM documento do pedido; diz se é reimpressão daquele documento (e parte). */
export async function registrarImpressaoDoDocumento(pedido, doc, { parte = null, userId = null, userNome = null } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  if (!DOCS_DE_PRODUCAO.includes(doc)) throw new HttpError(422, `Documento inválido — use um de: ${DOCS_DE_PRODUCAO.join(', ')}`);
  const { rows: existe } = await q('SELECT 1 FROM pcp_itens WHERE pedido = $1 LIMIT 1', [codigo]);
  if (!existe.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  const detalhe = DOCS_POR_PARTE.includes(doc) && String(parte || '').trim() ? String(parte).trim().slice(0, 160) : null;
  // reimpressão = o MESMO documento já saiu; na montagem de uma parte, conta a parte ou o pedido inteiro
  const { rows: antes } = await q(
    `SELECT COUNT(*)::int AS c FROM pcp_ordem_corte_log l
     WHERE l.modo = $2 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.pedidos) e WHERE e = $1)
       AND ($3::text IS NULL OR l.detalhe IS NULL OR l.detalhe = $3)`, [codigo, MODO(doc), detalhe]);
  const reimpressao = antes[0].c > 0;
  await q(
    `INSERT INTO pcp_ordem_corte_log (pedido, setor_id, modo, tipo, pedidos, por, por_nome, detalhe)
     VALUES ($1, NULL, $2, $3, $4::jsonb, $5, $6, $7)`,
    [codigo, MODO(doc), reimpressao ? 'reimpressao' : 'impressao', JSON.stringify([codigo]), userId, userNome, detalhe]);
  return { reimpressao, impressoes: await impressoesDoPedido(codigo) };
}

/**
 * Os documentos de produção do pedido: corte do tecido, corte dos perfis, montagem, partes e compra.
 * O plano de corte por peça e a lista de materiais vêm do Núcleo, em paralelo; cada um falha sozinho
 * (o documento que depende do que faltou diz que ficou de fora).
 */
/**
 * `compativel`: calcula como os documentos saíam ATÉ 29/11/2026 — cortes pelas linhas do Núcleo e o pedido
 * inteiro na ordem do plano (sem rodadas). É o que a emissão de implantação usa nos pedidos que já tinham
 * documento impresso: o retrato fica igual ao papel que está na bancada.
 */
/**
 * 12/12/2026 — `manterTecido`: REPLANEJAR SÓ OS PERFIS. O plano do tecido é o da última emissão, inteiro (o papel do Corte
 * do tecido que está na bancada continua valendo); o Núcleo não replaneja rolo nenhum e só as barras dos perfis são
 * refeitas — as já cortadas ficam. Recusa (409 `tecido_nao_serve`) quando o pedido mudou depois da emissão (peça que
 * entrou/saiu, medida, coleção, cor): aí o tecido tem de ser replanejado junto.
 */
export async function producaoDoPedido(pedido, { compativel = false, manterTecido = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe ?pedido=');
  const { itens, pecas, setores } = await filaDoPedido(codigo);
  if (!itens.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  const { rows: info } = await q(
    `SELECT cliente, vendedor, modalidade, observacoes, prazo_dias, to_char(aprovado_fin, 'YYYY-MM-DD') AS aprovado_fin, por_partes, ordem_partes, sequencia_corte, cortado, corte_feito
     FROM pcp_pedido_info WHERE pedido = $1`, [codigo]);
  const [estruturas, cfgGravada, impressoes, confirmadas] = await Promise.all([
    estruturasDoPcp(), carregarProducaoCfg(), impressoesDoPedido(codigo).catch(() => ({})), barrasConfirmadas().catch(() => new Set()),
  ]);
  // a sequência do corte: a escolhida para ESTE pedido vence o padrão da fábrica
  const doPedido = info[0] && SEQUENCIAS.includes(info[0].sequencia_corte) ? info[0].sequencia_corte : null;
  const cfg = compativel
    ? { ...cfgGravada, fonte_cortes: 'nucleo', sequencia_de_corte: 'pedido', perfis_mesma_sequencia: false }
    : (doPedido ? { ...cfgGravada, sequencia_de_corte: doPedido } : cfgGravada);
  // 1º a lista de materiais (a peça como a venda cotou — é ela que diz a variante de corte); 2º o plano de
  // corte por peça, pedido com essa variante. Cada um falha sozinho.
  // 11/12/2026 — o JÁ CORTADO: as marcas do PCP e o que o plano emitido já tinha travado (o modo compatível não trava nada)
  const cortado = info[0] && info[0].cortado && typeof info[0].cortado === 'object' ? info[0].cortado : null;
  // 11/12/2026 — e a BAIXA DO CORTE (por coisa: as marcas da versão em vigor e as peças com o corte registrado no setor)
  const corteFeito = info[0] && info[0].corte_feito && typeof info[0].corte_feito === 'object' ? info[0].corte_feito : null;
  let mantido = null;
  if (manterTecido && !compativel) {
    const { rows: em } = await q('SELECT versao, plano FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
    if (!em.length) throw new HttpError(409, 'O plano deste pedido ainda não foi emitido — não há corte do tecido para manter. Emita o plano primeiro.', { codigo: 'sem_plano_emitido' });
    const serve = tecidoEmitidoServe(em[0].plano, itens, pecas);
    if (!serve.ok) {
      throw new HttpError(409, `Não dá para manter o tecido da versão ${Number(em[0].versao)}: ${serve.itens.join('; ')}. O tecido tem de ser replanejado junto (Reemitir).`, { codigo: 'tecido_nao_serve', dados: serve });
    }
    const pl = em[0].plano || {};
    mantido = {
      versao: Number(em[0].versao), tecido: pl.tecido || [], pecas: pl.pecas || [], ordem: ordemDoCorte(pl),
      // (R2-02, Q2-03, Q3-01) a sequência, a ordem das partes, as rodadas e os avisos do papel emitido
      sequencia: pl.sequencia || null, partes: pl.partes || null, rodadas: pl.rodadas || null, avisos: pl.avisos || [],
    };
  }
  const travado = !compativel ? await travadoDoPedido(codigo, cortado, corteFeito, pecas, setores, cfgGravada.setores_de_corte) : null;
  // 14/12/2026 (R3-01) — o que o pedido já cortou de cada rolo e já saiu dos metros dele (sobra/baixa registrada)
  const descontado = travado ? await descontadoDoPedido(codigo) : new Map();
  // mantendo o tecido emitido, o Núcleo não precisa dos rolos do estoque (o plano do tecido que vier é descartado)
  let lista = await listaMateriaisDosPedidos([codigo], { rolos: !mantido }).catch((e) => ({ habilitado: false, motivo: e.message, data: null, avisos: [] }));
  if (mantido && lista && lista.data) {
    // 14/12/2026 (Q3-01) — o plano do tecido que o Núcleo fez agora é DESCARTADO (vale o emitido): os avisos dele também (eram avisos
    // de compra de um plano que não existe — "compre 3 rolos do mesmo lote" com a compra de 1 rolo); valem os avisos do tecido EMITIDO
    const tecidos = [...(lista.data.plano_tecido || []), ...(mantido.tecido || [])];
    const doEmitido = ((mantido.avisos || []).map((a) => txt(a && typeof a === 'object' ? a.texto : a))).filter((t) => ehAvisoDoTecido(t, mantido.tecido || []));
    lista = { ...lista, avisos: [...semAvisosDoTecido(lista.avisos, tecidos), ...doEmitido], data: { ...lista.data, plano_tecido: [] } };
  }
  if (!mantido && travado && travado.tecidoPecas.size && lista && lista.data) lista = await tecidoDoQueFalta(codigo, pecas, lista, travado, descontado);
  const plano = planoCorteHabilitado()
    ? await calcularPlanoNucleo(codigo, planoComoAVenda({ itens, pecas, lista, estruturas })).catch(() => null)
    : null;
  const doc = montarProducao({
    pedido: codigo, itens, pecas, plano, setores, estruturas, cfg, barrasConfirmadas: confirmadas,
    lista: lista && lista.data ? lista : (lista ? { ...lista, data: null } : null),
    porPartes: info[0] ? info[0].por_partes : null,
    ordemPartes: info[0] ? info[0].ordem_partes : null,
    travado,
    tecidoEmitido: mantido,
  });
  // 14/12/2026 (R2-02, Q1-03, Q2-03, Q3-02) — "só os perfis" com as partes, a ordem delas ou a sequência mudadas depois da emissão: o
  // tecido EMITIDO fica como está no papel (rolos, faixas, números e rodadas — montarProducao segue a ordem da emissão); os perfis,
  // a montagem e a entrega são replanejados. Antes: 409 "volte a ordem das partes" (impossível depois de separar uma parte no
  // Comercial). O que mudou e não vale para o corte em andamento é DITO no documento
  if (mantido) notasDoTecidoMantido(doc, mantido, ordemPartesDoPedido(info[0]), doPedido, cfgGravada.sequencia_de_corte);
  if (doc.travado) doc.travado.marcas_em = (cortado && cortado.marcas && cortado.marcas.em) || null;
  anotarDescontado(doc, descontado); // a reserva da emissão é só o que falta cortar do rolo (R3-01)
  return {
    ...doc,
    gerado_em: new Date().toISOString(),
    cliente: (info[0] && info[0].cliente) || (itens.find((i) => i.cliente) || {}).cliente || null,
    info: info[0] || null,
    data_cliente: itens.map((i) => i.data_cliente).filter(Boolean).sort()[0] || null,
    // `no_pedido`: o setor é coluna do andamento deste pedido (as peças passam por ele, ou já foram bipadas nele)
    setores: setores.map((s) => ({ id: Number(s.id), nome: s.nome, ordem_corte: s.ordem_corte === true, no_pedido: (doc.setores_do_pedido || []).includes(Number(s.id)) })),
    // a escolha da sequência do corte: a deste pedido (null = segue a fábrica) e a da fábrica
    sequencia_escolha: { do_pedido: doPedido, da_fabrica: cfgGravada.sequencia_de_corte },
    impressoes,
  };
}

const ordemPartesDoPedido = (info) => (info && Array.isArray(info.ordem_partes) ? info.ordem_partes : null);

/**
 * 14/12/2026 (Q2-03, R2-02, Q1-03) — o documento do "só os perfis": os avisos do que NÃO vale para o corte em andamento: a ordem
 * das partes ou a sequência mudada (só na reemissão completa), a parte nova (vem depois, nas rodadas seguintes) e o que cada rodada
 * libera, quando difere do papel do tecido.
 * 15/12/2026 — as rodadas contam só o que FALTA cortar (pedido do cliente: "o que já foi cortado não deve entrar nas rodadas"): a
 * rodada que só tinha corte já feito sai e as outras são renumeradas 1, 2, 3… — o mesmo nº em todos os documentos. Antes a rodada
 * que o papel do tecido emitido numerava ficava na lista (`manter`), mesmo vazia: o Corte dos perfis pulava o nº dela (a "rodada 4
 * não aparece"). Quando o nº das rodadas de agora não é o do papel do tecido, o aviso pede os DOIS documentos de corte reimpressos.
 */
function notasDoTecidoMantido(doc, mantido, ordemAgora, seqDoPedido, seqDaFabrica) {
  const avisar = (texto, docs) => { if (!(doc.avisos || []).some((a) => a.texto === texto)) (doc.avisos = doc.avisos || []).push({ texto, docs }); };
  const v = mantido.versao;
  const antes = Array.isArray(mantido.rodadas) ? mantido.rodadas : [];
  const doPapel = numeracaoDasRodadas(mantido.sequencia === 'partes' ? antes : []);
  const deAgora = numeracaoDasRodadas(doc.sequencia === 'partes' ? doc.rodadas : []);
  const renumeradas = [...new Set([...doPapel.keys(), ...deAgora.keys()])].filter((n) => doPapel.get(n) !== deAgora.get(n));
  if (doPapel.size && renumeradas.length) {
    avisar(`A NUMERAÇÃO DAS RODADAS mudou — agora ${deAgora.size} rodada(s), numeradas 1 a ${deAgora.size}; o Corte do tecido impresso (versão ${v}) tem ${doPapel.size}: só ganha número a rodada que ainda tem o que cortar (o que já foi cortado sai das rodadas). Reimprima o Corte do tecido com «só o que falta» junto com o Corte dos perfis: os rolos, as faixas e as peças são os mesmos do papel, só o nº das rodadas muda.`, ['partes', 'tecido', 'perfis']);
  } else {
    // o que cada rodada libera: o papel do tecido × agora (com a mesma numeração das rodadas)
    const lib = new Map(antes.map((r) => [Number(r.n), (r.libera || []).join(' e ')]));
    const difs = (doc.rodadas || []).filter((r) => deAgora.has(Number(r.n)) && lib.has(Number(r.n)) && lib.get(Number(r.n)) !== (r.libera || []).join(' e '))
      .map((r) => `rodada ${deAgora.get(Number(r.n))}: o papel diz ${lib.get(Number(r.n)) || 'nenhuma parte'}; agora ${(r.libera || []).join(' e ') || 'nenhuma parte'}`);
    if (difs.length) avisar(`O Corte do tecido impresso (versão ${v}) continua valendo — rolos, faixas e rodadas não mudam —, mas o «FIM DA RODADA» dele não diz mais tudo o que cada rodada libera para a montagem: ${difs.slice(0, 4).join('; ')}${difs.length > 4 ? '…' : ''}. Vale o que está nos documentos de perfis e de montagem desta versão.`, ['partes', 'tecido']);
  }
  const daEmissao = (mantido.partes || []).map((x) => txt(x.parte));
  const novas = (doc.partes || []).map((x) => x.parte).filter((n) => !daEmissao.includes(n));
  if (novas.length) avisar(`Parte(s) nova(s) depois da emissão (${novas.join(', ')}): o tecido delas está nos rolos do Corte do tecido impresso (versão ${v}), como foi planejado; os perfis e a montagem delas vêm nas rodadas seguintes às do papel.`, ['partes', 'perfis', 'montagem']);
  const ordemNova = Array.isArray(ordemAgora) && ordemAgora.length ? ordemAgora.filter((n) => daEmissao.includes(n)) : null;
  const seqAgora = seqDoPedido || seqDaFabrica || null;
  const mudouOrdem = ordemNova && ordemNova.join('|') !== daEmissao.filter((n) => ordemNova.includes(n)).join('|');
  const mudouSeq = mantido.sequencia && seqAgora && ((seqAgora === 'pedido') !== (mantido.sequencia === 'pedido'));
  if (mudouOrdem || mudouSeq) avisar(`${mudouOrdem ? 'A ordem das partes' : 'A sequência do corte'} mudou depois da emissão, mas NÃO vale para este corte: o tecido está sendo cortado pelo papel da versão ${v} e os perfis seguem as rodadas dele. A ordem nova só vale com «Conferir com o plano de agora → Reemitir» (o pedido inteiro): os rolos e as faixas AINDA NÃO CORTADOS são planejados de novo e o Corte do tecido tem de ser reimpresso.`, ['partes', 'tecido', 'perfis']);
}

/** 14/12/2026 (Q3-01) — o aviso do plano do TECIDO de um tecido do pedido ("<coleção> · <cor> (pedido …): …", do Núcleo) */
function ehAvisoDoTecido(texto, tecidos) {
  const t = txt(texto);
  return (tecidos || []).some((x) => { const r = `${txt(x.colecao)}${txt(x.cor) ? ` · ${txt(x.cor)}` : ''}`; return !!r && (t.startsWith(`${r} (pedido `) || t.startsWith(`${r}: `)); });
}
const semAvisosDoTecido = (avisos, tecidos) => (avisos || []).filter((a) => !ehAvisoDoTecido(a, tecidos));

/**
 * o JÁ CORTADO do pedido: o plano emitido em vigor + as marcas antigas do PCP (`cortado`, as duas coisas juntas) + a BAIXA
 * DO CORTE por coisa (`corte_feito` da versão em vigor) + as peças com o corte REGISTRADO no setor (bipagem ou baixa à mão).
 * null = nada travado (ou o plano ainda não foi emitido).
 */
async function travadoDoPedido(codigo, cortado, corteFeito, pecas, setores, setoresCorte) {
  const { rows } = await q('SELECT versao, plano, created_at FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
  if (!rows.length) return null;
  const mb = marcasDaBaixa(corteFeito, rows[0].versao);
  const pelasEtapas = cortadasPelasEtapas(pecas, setores, setoresCorte);
  const porCoisa = {};
  for (const c of ['tecido', 'perfis']) porCoisa[c] = { rodadas: mb[c].rodadas, pecas: [...mb[c].pecas, ...pelasEtapas[c]] };
  // 12/12/2026 — e a baixa por ROLO do tecido e por BARRA de cada perfil
  porCoisa.tecido.rolos = mb.tecido.rolos || [];
  porCoisa.perfis.barras = mb.perfis.barras || {};
  // 14/12/2026 (R3-07) — o que o PCP liberou ("marcou errado") volta ao plano
  porCoisa.tecido.liberar = mb.tecido.liberar || {};
  porCoisa.perfis.liberar = mb.perfis.liberar || {};
  // o BIPADO no setor (a bancada registrou) não volta ao plano por um "liberar" — a bipagem só se desfaz na bipagem; nem a peça
  // que JÁ SEGUIU ADIANTE (etapa noutro setor ou embalada — T1-R02: a baixa dela fica, e o corte dela não é planejado de novo)
  const bipadas = pecasProtegidas(pecas, setores, setoresCorte);
  porCoisa.tecido.bipadas = bipadas.tecido;
  porCoisa.perfis.bipadas = bipadas.perfis;
  const travado = travadoDoPlano(rows[0].plano, (cortado && cortado.marcas) || null, porCoisa);
  // 14/12/2026 (R3-02) — os renomes de Materiais das estruturas depois da emissão (e os desfeitos): ajudam a reconhecer o corte já
  // cortado no plano de agora quando dois cortes da peça têm a mesma medida
  if (travado && travado.barras.size) {
    const { rows: regs } = await q('SELECT mudanca, created_at, desfeita_em FROM pcp_estrutura_mudancas WHERE created_at > $1 OR desfeita_em > $1 ORDER BY id', [rows[0].created_at]);
    travado.renomes = renomesDesde(regs, rows[0].created_at).filter((m) => m.tipo === 'perfil');
  }
  return travado;
}

/**
 * 14/12/2026 (R3-01) — o que o pedido JÁ CORTOU de cada rolo do estoque, pelo plano em vigor e o já cortado (marcas e etapas):
 * Map(rolo_id → metros). É o que a sobra registrada tira do rolo (a reemissão não reserva de novo essas mantas).
 */
export async function metrosCortadosPorRolo(pedido) {
  const codigo = String(pedido || '').trim();
  if (!codigo) return new Map();
  const [{ pecas, setores }, cfg, { rows: info }] = await Promise.all([
    filaDoPedido(codigo), carregarProducaoCfg(), q('SELECT cortado, corte_feito FROM pcp_pedido_info WHERE pedido = $1', [codigo]),
  ]);
  const ob = (x) => (x && typeof x === 'object' ? x : null);
  const travado = await travadoDoPedido(codigo, ob(info[0] && info[0].cortado), ob(info[0] && info[0].corte_feito), pecas, setores, cfg.setores_de_corte);
  return travado ? travado.uso : new Map();
}

/**
 * o tecido do que FALTA cortar: o Núcleo planeja só as peças sem faixa travada, nos rolos com o que sobrou deles (o rolo menos
 * as faixas já cortadas); a peça de um cômodo já começado num rolo do estoque vai para esse rolo (a escolha à mão vence).
 * Não deu = o plano sai sem o tecido novo e a emissão recusa (`estoque_incompleto`).
 */
async function tecidoDoQueFalta(codigo, pecas, lista, travado, descontado = new Map()) {
  const restantes = pecas.map((p) => Number(p.id)).filter((id) => !travado.tecidoPecas.has(id));
  try {
    const rolos = (await rolosDisponiveisParaPedido(codigo))
      // o rolo menos o que este pedido já cortou dele — menos a parte que a sobra/baixa já tirou dos metros (R3-01)
      .map((r) => ({ ...r, metros: Math.round((Number(r.metros) - Math.max(0, (travado.uso.get(Number(r.id)) || 0) - (descontado.get(Number(r.id)) || 0))) * 100) / 100 }))
      .filter((r) => r.metros > 0.009);
    const divisao = new Map([...travado.fixar, ...(await divisaoDoPedido(codigo))]);
    const l2 = restantes.length ? await listaMateriaisDosPedidos([codigo], { rolos, pecaIds: restantes, divisao }) : { data: { plano_tecido: [] }, avisos: [] };
    if (!l2 || !l2.data) throw new Error((l2 && l2.motivo) || 'o Núcleo não respondeu');
    return {
      ...lista,
      data: { ...lista.data, plano_tecido: l2.data.plano_tecido || [] },
      // (Q3-01) os avisos do tecido do cálculo inteiro (descartado) saem: valem os do que falta cortar
      avisos: [...new Set([...semAvisosDoTecido(lista.avisos, lista.data.plano_tecido || []), ...(l2.avisos || [])])],
      ...(l2.estoque_incompleto ? { estoque_incompleto: l2.estoque_incompleto } : {}),
    };
  } catch (e) {
    const motivo = `não deu para planejar o tecido do que falta cortar (${(e && e.message) || e})`;
    return { ...lista, data: { ...lista.data, plano_tecido: [] }, estoque_incompleto: motivo, avisos: [...(lista.avisos || []), `JÁ CORTADO: ${motivo}. Recarregue antes de emitir.`] };
  }
}

/** A SEQUÊNCIA DO CORTE deste pedido: 'partes' (rodadas por parte), 'pedido' (inteiro) ou null = padrão da fábrica. */
export async function definirSequenciaDoCorte(pedido, valor) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  if (!(valor === null || SEQUENCIAS.includes(valor))) throw new HttpError(422, 'sequencia deve ser "partes", "pedido" ou null (padrão da fábrica)');
  const { rows: existe } = await q('SELECT 1 FROM pcp_itens WHERE pedido = $1 LIMIT 1', [codigo]);
  if (!existe.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  await q(
    `INSERT INTO pcp_pedido_info (pedido, sequencia_corte, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (pedido) DO UPDATE SET sequencia_corte = EXCLUDED.sequencia_corte, updated_at = now()`, [codigo, valor]);
  return { pedido: codigo, sequencia: valor };
}

/** O PCP diz se o pedido é por partes: true / false, ou null para voltar ao automático. */
export async function definirPorPartes(pedido, valor) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  if (!(valor === true || valor === false || valor === null)) throw new HttpError(422, 'por_partes deve ser true, false ou null (automático)');
  const { rows: existe } = await q('SELECT 1 FROM pcp_itens WHERE pedido = $1 LIMIT 1', [codigo]);
  if (!existe.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  await q(
    `INSERT INTO pcp_pedido_info (pedido, por_partes, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (pedido) DO UPDATE SET por_partes = EXCLUDED.por_partes, updated_at = now()`, [codigo, valor]);
  return { pedido: codigo, por_partes: valor };
}

/** A ORDEM DE PRIORIDADE das partes do pedido (a ordem de entrega): lista de nomes, ou null = a ordem natural. */
export async function definirOrdemDasPartes(pedido, ordem) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  let lista = null;
  if (ordem != null) {
    if (!Array.isArray(ordem)) throw new HttpError(422, 'ordem_partes deve ser a lista dos nomes das partes, na ordem de entrega (ou null)');
    lista = [...new Set(ordem.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 200);
    if (!lista.length) lista = null;
  }
  const { rows: existe } = await q('SELECT 1 FROM pcp_itens WHERE pedido = $1 LIMIT 1', [codigo]);
  if (!existe.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  await q(
    `INSERT INTO pcp_pedido_info (pedido, ordem_partes, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (pedido) DO UPDATE SET ordem_partes = EXCLUDED.ordem_partes, updated_at = now()`, [codigo, lista ? JSON.stringify(lista) : null]);
  return { pedido: codigo, ordem_partes: lista };
}

/**
 * Para a INTEGRAÇÃO (Logística): por pedido, se ele é por partes, o andamento de cada parte e — por
 * item — a parte e o cômodo. É a MESMA regra dos documentos (`producao.js`), numa consulta só.
 * @returns Map(pedido → { por_partes, partes[], porItem: Map(item_id → { parte, comodo }) })
 */
export async function partesDosPedidos(pedidos) {
  const lista = [...new Set((pedidos || []).map((p) => String(p || '').trim()).filter(Boolean))];
  const out = new Map();
  if (!lista.length) return out;
  const { rows } = await q(
    `SELECT i.pedido, i.id, i.grupo_pedido, i.ambiente,
            COUNT(pp.id)::int AS pecas,
            (COUNT(pp.id) FILTER (WHERE pp.conclusao IS NOT NULL))::int AS concluidas,
            (COUNT(pp.id) FILTER (WHERE pp.gaveta_id IS NOT NULL))::int AS guardadas
     FROM pcp_itens i LEFT JOIN pcp_pecas pp ON pp.item_id = i.id
     WHERE i.pedido = ANY($1) GROUP BY i.pedido, i.id ORDER BY i.id`, [lista]);
  const { rows: info } = await q('SELECT pedido, por_partes FROM pcp_pedido_info WHERE pedido = ANY($1)', [lista]);
  const forcado = new Map(info.map((r) => [r.pedido, r.por_partes]));
  const porPedido = new Map();
  for (const r of rows) { if (!porPedido.has(r.pedido)) porPedido.set(r.pedido, []); porPedido.get(r.pedido).push(r); }
  for (const [pedido, itens] of porPedido) {
    const resumo = resumoDasPartes(itens, forcado.has(pedido) ? forcado.get(pedido) : null);
    const porItem = new Map(itens.map((it) => [Number(it.id), {
      parte: resumo.por_partes ? parteDoItem(it, true) : null,
      comodo: comodoDoItem(it, resumo.por_partes),
    }]));
    out.set(pedido, { ...resumo, porItem });
  }
  return out;
}
