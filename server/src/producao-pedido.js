/**
 * PRODUÇÃO POR ETAPAS do pedido — a parte que lê o banco e o Núcleo (27/11/2026).
 * A regra (o que entra em cada documento) é `producao.js`, puro.
 */
import { q } from './db.js';
import { HttpError } from './util.js';
import { calcularPlanoNucleo } from './ordem-corte-nucleo.js';
import { listaMateriaisDosPedidos } from './lista-materiais.js';
import { planoCorteHabilitado } from './produtos-client.js';
import { montarProducao, planoComoAVenda, resumoDasPartes, parteDoItem, comodoDoItem } from './producao.js';
import { producaoCfg, chaveDaConfirmacao } from './estrutura-peca.js';
import { roteiroDaLinha } from './roteiro.js';
import { linhaDoSku, semEstruturaLocal } from './nucleo-spec.js';
import { travasDoPedido } from './producao-travas-db.js';
import { prepararTravas, rolosParaReplanejar, avisoDoPlanoDoTecido } from './travas.js';
import { rolosDisponiveisParaPedido, reservasDoPedido, divisaoDoPedido } from './tecido-estoque-db.js';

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
    `SELECT e.peca_id, e.setor_id, e.inicio, e.fim
     FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_itens i ON i.id = pp.item_id
     WHERE i.pedido = $1`, [pedido]);
  const porPeca = new Map();
  for (const e of etapas) {
    const k = Number(e.peca_id);
    if (!porPeca.has(k)) porPeca.set(k, []);
    porPeca.get(k).push({ setor_id: Number(e.setor_id), inicio: e.inicio, fim: e.fim });
  }
  for (const p of pecas) p.etapas = porPeca.get(Number(p.id)) || [];
  const { rows: setores } = await q('SELECT id, nome, ordem, ordem_corte FROM pcp_setores WHERE ativo = TRUE ORDER BY ordem, id');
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
export async function producaoDoPedido(pedido, { compativel = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe ?pedido=');
  const { itens, pecas, setores } = await filaDoPedido(codigo);
  if (!itens.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');
  const { rows: info } = await q(
    `SELECT cliente, vendedor, modalidade, observacoes, prazo_dias, to_char(aprovado_fin, 'YYYY-MM-DD') AS aprovado_fin, por_partes, ordem_partes, sequencia_corte
     FROM pcp_pedido_info WHERE pedido = $1`, [codigo]);
  const [estruturas, cfgGravada, impressoes, confirmadas, marcas] = await Promise.all([
    estruturasDoPcp(), carregarProducaoCfg(), impressoesDoPedido(codigo).catch(() => ({})), barrasConfirmadas().catch(() => new Set()),
    travasDoPedido(codigo),
  ]);
  // 09/12/2026 — O QUE JÁ FOI CORTADO (marcado no plano emitido): volta igual e só o resto é planejado
  const travas = prepararTravas(marcas);
  // a sequência do corte: a escolhida para ESTE pedido vence o padrão da fábrica
  const doPedido = info[0] && SEQUENCIAS.includes(info[0].sequencia_corte) ? info[0].sequencia_corte : null;
  const cfg = compativel
    ? { ...cfgGravada, fonte_cortes: 'nucleo', sequencia_de_corte: 'pedido', perfis_mesma_sequencia: false }
    : (doPedido ? { ...cfgGravada, sequencia_de_corte: doPedido } : cfgGravada);
  // 1º a lista de materiais (a peça como a venda cotou — é ela que diz a variante de corte); 2º o plano de
  // corte por peça, pedido com essa variante. Cada um falha sozinho.
  // (com TECIDO CORTADO, o plano do tecido do pedido inteiro não serve: ele sai do replanejamento, logo abaixo)
  const lista = await listaMateriaisDosPedidos([codigo], travas.tem.tecido ? {} : { rolos: true }).catch((e) => ({ habilitado: false, motivo: e.message, data: null, avisos: [] }));
  if (travas.tem.tecido && lista && lista.data) await replanejarOTecido(codigo, pecas, travas, lista);
  const plano = planoCorteHabilitado()
    ? await calcularPlanoNucleo(codigo, planoComoAVenda({ itens, pecas, lista, estruturas })).catch(() => null)
    : null;
  const doc = montarProducao({
    pedido: codigo, itens, pecas, plano, setores, estruturas, cfg, barrasConfirmadas: confirmadas,
    lista: lista && lista.data ? lista : (lista ? { ...lista, data: null } : null),
    porPartes: info[0] ? info[0].por_partes : null,
    ordemPartes: info[0] ? info[0].ordem_partes : null,
    travas,
  });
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

/**
 * 09/12/2026 — O REPLANEJAMENTO DO TECIDO: com faixas/rolos marcados como CORTADOS, o plano do tecido sai de uma 2ª consulta
 * ao Núcleo só com as peças que FALTAM (fora das faixas cortadas, mais as peças a refazer) e com os rolos do estoque que
 * ainda não foram cortados (o rolo cortado inteiro sai; o cortado em parte entra com o que sobrou). A lista do pedido
 * inteiro (`lista`, a 1ª consulta) segue valendo para o resto (cada peça, os perfis, as margens); o plano do tecido dela e
 * os avisos sobre ele são trocados pelos do replanejamento. Se o replanejamento não responder, o plano sai só com o
 * cortado e com `estoque_incompleto` — a emissão recusa (não fotografa um plano pela metade). `lista` é alterada.
 */
async function replanejarOTecido(codigo, pecas, travas, lista) {
  const cobertas = new Set([...travas.pecasNoTecidoCortado].filter((id) => !travas.refazer.tecido.has(id)));
  const restantes = pecas.map((p) => Number(p.id)).filter((id) => !cobertas.has(id));
  const tecidosDoPedido = (lista.data.plano_tecido || []).map((pt) => ({ colecao: pt.colecao, cor: pt.cor }));
  let planoTecido = []; let avisosDoTecido = [];
  if (restantes.length) {
    try {
      const [rolos, reservas, divisao] = await Promise.all([rolosDisponiveisParaPedido(codigo), reservasDoPedido(codigo), divisaoDoPedido(codigo)]);
      const aj = rolosParaReplanejar(rolos, travas, reservas);
      const b = await listaMateriaisDosPedidos([codigo], { rolos: aj.rolos, divisao, pecaIds: restantes });
      if (!b || !b.data) throw new Error((b && b.motivo) || 'o Núcleo de Produtos não respondeu');
      planoTecido = b.data.plano_tecido || [];
      avisosDoTecido = (b.avisos || []).filter((a) => avisoDoPlanoDoTecido(a, [...tecidosDoPedido, ...planoTecido]));
      if (b.estoque_incompleto) lista.estoque_incompleto = b.estoque_incompleto;
      lista.replanejamento_tecido = { pecas: restantes.length, cortadas: cobertas.size, rolos_fechados: aj.fechados.length, rolos_em_parte: aj.descontados.length };
    } catch (e) {
      lista.estoque_incompleto = `o replanejamento do tecido (o que falta cortar) não respondeu: ${(e && e.message) || e}`;
      avisosDoTecido = [`O REPLANEJAMENTO DO TECIDO não respondeu (${(e && e.message) || e}): o plano mostra só o que já foi cortado. Recarregue antes de emitir.`];
    }
  }
  lista.avisos = [...(lista.avisos || []).filter((a) => !avisoDoPlanoDoTecido(a, tecidosDoPedido)), ...avisosDoTecido];
  lista.data = { ...lista.data, plano_tecido: planoTecido };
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
