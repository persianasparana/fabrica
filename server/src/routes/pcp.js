/**
 * Rotas do PCP — fila de produção, peças/bipagem e estrutura do produto.
 *
 * Modelo de peças: cada item de planejamento (produto + qnt) gera `qnt` PEÇAS
 * individuais. A etiqueta (gerada pelo sistema de pedidos) é vinculada à peça
 * na entrada do PCP; a embalagem bipa a etiqueta para dar baixa daquela peça.
 * O item é considerado concluído quando TODAS as peças têm baixa — a coluna
 * `conclusao` do item é sempre derivada das peças.
 *
 *   GET    /api/pcp/itens              lista completa (com peças agregadas)
 *   POST   /api/pcp/itens              cria item + peças       (CSRF)
 *   POST   /api/pcp/itens/lote         importação em lote      (CSRF)
 *   PUT    /api/pcp/itens?id=N         atualização (sincroniza peças) (CSRF)
 *   DELETE /api/pcp/itens?id=N         exclui (cascade nas peças)     (CSRF)
 *   POST   /api/pcp/bip                bipagem por setor: { codigo, setor_id, evento } (CSRF)
 *                                      início = assume status do setor (após dependências);
 *                                      fim do setor "final" = baixa da peça
 *   POST   /api/pcp/bip/vincular       vincula etiqueta à próxima peça livre do pedido (CSRF)
 *   PUT    /api/pcp/pecas?id=N         ajustes por peça (desvincular/baixa/reabrir) (CSRF)
 *   GET    /api/pcp/estrutura          estrutura do produto (catálogo)
 *   POST   /api/pcp/estrutura          cria produto            (CSRF)
 *   PUT    /api/pcp/estrutura?id=N     atualiza produto        (CSRF)
 *   DELETE /api/pcp/estrutura?id=N     desativa produto        (CSRF)
 */
import { Router } from 'express';
import { requireAuth, requireAdmin, requireCsrf, requirePerm, nivelPerm, audit } from '../auth.js';
import { q, pool } from '../db.js';
import { ah, HttpError } from '../util.js';
// Fase C do ciclo — avanço automático do pedido federado (fire-and-forget): desde 15/12/2026 em `bipagem-efeitos.js`
// 30/11/2026 — data de entrega: pedido do Comercial muda só pelo Comercial, com justificativa
import { entregaPeloComercial } from '../entrega.js';
import { alterarEntregaDoPedido } from '../entrega-sync.js';
// P0 do planejamento (06/11/2026): lista de materiais pelo Núcleo + roteiro por linha
import { listaMateriaisDosPedidos } from '../lista-materiais.js';
import { registrarImpressaoDoDocumento, definirPorPartes, definirOrdemDasPartes, definirSequenciaDoCorte, estruturasDoPcp, carregarProducaoCfg, barrasConfirmadas } from '../producao-pedido.js';
// 29/11/2026 — plano EMITIDO (o retrato do plano de produção) e planejado × consumido
import {
  producaoDoPedidoEmitida, emitirPlano, marcasDoCorte, gravarMarcasDoCorte, emissaoAtual, emissoesDoPedido, consumoDoPedido, apontarConsumo, desfazerApontamento,
  motivosDeDesvio, relatorioDeConsumo, relatorioDeConsumoCsv, situacaoDoPlanoEmitido,
} from '../producao-emissao.js';
import { custoRealDoPedido, registroDeCusto } from '../custo-real-db.js';
// 14/12/2026 — a especificação COMPLETA de cada peça no lote (documento 4 · Entrega e instalação), calculada na hora
import { comEspecificacao } from '../especificacao-pedido.js';
// 14/12/2026 (2026.12.14d) — o CLIENTE E O ENDEREÇO DA INSTALAÇÃO (documento 4), lidos do Comercial na hora
import { lerClienteDaInstalacao, quadroDaInstalacao } from '../cliente-instalacao.js';
import { situacaoDaBaixa, gravarBaixaDoCorte } from '../corte-feito-db.js';
import { planejamentoDoLote } from '../previsao-db.js'; // 15/12/2026 — o próximo corte e a previsão de conclusão (Visão geral)
import {
  PRODUCAO_CFG_PADRAO, producaoCfg, materiaisDasEstruturas,
  ORDENS_DAS_ETIQUETAS, ORDENS_DOS_CASADOS, DOCUMENTOS_DO_SETOR, chaveMaterial, papelDoCorte,
  gruposDeNomesParecidos, chaveDoParDistinto, textoDaMudanca, planoDoDesfazer, validarMudancasEmMassa, previaDoConjunto,
  mudancasPosteriores, deParaDosRenomes, deParaDoDesfazer, marcadosParaJuntar,
  conferirLimitesDosPerfis, juntarLimitesDosPerfis, PERFIS_LIMITES_MAX,
} from '../estrutura-peca.js';
import { chaveRenomeada } from '../plano-emitido.js';
import { createHash } from 'node:crypto';
import { chaveDoMapa } from '../custo-real.js';
import { keyDe } from '../corte.js';
// 29/11/2026 — as etiquetas saem na sequência do plano de produção (o documento que cada setor segue)
import { sequenciaDoSetor } from '../sequencia-plano.js';
import { setoresDeCorte, oQueOSetorCorta, nomeEVezes, perfisParaOsLimites } from '../producao.js';
import { etiquetasImpressas, OPCOES_DE_SEQUENCIA } from '../etiquetas-sequencia.js';
import { buscarVariantesCorte, buscarMargensProducao } from '../produtos-client.js';
import { linhaDoSku, semEstruturaLocal, LINHAS_SEM_ESTRUTURA_LOCAL } from '../nucleo-spec.js';
import { roteiroDaLinha, roteirosDasLinhas, gravarRoteirosDasLinhas } from '../roteiro.js';
// P2 do planejamento (06/11/2026): carga por setor (capacidade × fila sequenciada)
import { carregarCarga, cargaCfg, CARGA_CFG_PADRAO } from '../carga.js';
// P1 do planejamento (06/11/2026): necessidade de materiais do horizonte
import { necessidadeMateriais, necessidadeCsv, requisitarCompras, listarRequisicoes } from '../necessidade.js';
// P3 do planejamento (06/11/2026): requisição ao Compras + baixa de produção (outbox)
import { comprasHabilitado } from '../compras-client.js';
// 15/12/2026 (2026.12.15b) — o que a bipagem faz além da etapa (conclusão do item, saída de materiais no Compras, ciclo do pedido),
// num lugar só: a bipagem, a baixa do Já cortado e a baixa manual da embalagem disparam os mesmos efeitos
import { sincronizarConclusaoItem, baixarMateriaisDaPeca, baixarMateriaisDasPecas, avancarCicloDoPedido } from '../bipagem-efeitos.js';
// 15/12/2026 (2026.12.15b) — a BAIXA MANUAL DA EMBALAGEM pelo Lote (por parte e por etiqueta) e o desfazer
import { baixaDaEmbalagem, desfazerBaixaDaEmbalagem, baixasDaEmbalagem } from '../baixa-embalagem-db.js';
import { marcarInstalacao, gravarInstalacao } from '../instalacao.js'; // 16/12/2026 — a baixa da instalação (documento 4)
import { soltarReservasDoPedido } from '../tecido-estoque-db.js'; // 07/12/2026 — pedido excluído solta a reserva dos rolos

const r = Router();
r.use(requireAuth);

/** Passa quem tem UMA das permissões (aba, nível) — ex.: apontar o consumo vale para quem edita a fila OU o consumo. */
const NIVEL = { none: 0, ver: 1, editar: 2 };
const requireUmaDe = (...pares) => (req, res, next) => {
  if (!req.session?.user) return res.status(401).json({ error: 'Não autenticado' });
  if (pares.some(([aba, nivel]) => NIVEL[nivelPerm(req.session.user, aba)] >= NIVEL[nivel])) return next();
  return res.status(403).json({ error: `Sem permissão para ${pares[0][1]} em "${pares[0][0]}"` });
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SELECT_ITEM = `
  SELECT i.id, i.produto, i.produto_id, i.pedido, i.qnt,
         to_char(i.chegada_pcp,  'YYYY-MM-DD') AS chegada_pcp,
         to_char(i.prev_inicial, 'YYYY-MM-DD') AS prev_inicial,
         to_char(i.prev_producao,'YYYY-MM-DD') AS prev_producao,
         to_char(i.conclusao,    'YYYY-MM-DD') AS conclusao,
         to_char(i.data_cliente, 'YYYY-MM-DD') AS data_cliente,
         i.tipo, i.motivo_atraso, i.observacoes, i.especial,
         i.cliente, i.colecao, i.cor_tecido, i.cor_perfil, i.acionamento,
         i.ambiente, i.grupo_pedido, i.ambiente_origem, i.atributos, i.comercial_item_id, i.produto_sku,
         i.spec_nucleo, (i.spec_nucleo IS NOT NULL) AS tem_spec, i.prioridade,
         i.status_id, st.nome AS status_nome, st.cor AS status_cor,
         COALESCE(pi.desenho_fabricacao, FALSE) AS desenho_fabricacao,
         COALESCE(pc.pecas, '[]'::json) AS pecas
  FROM pcp_itens i
  LEFT JOIN pcp_status st ON st.id = i.status_id
  LEFT JOIN pcp_pedido_info pi ON pi.pedido = i.pedido
  LEFT JOIN LATERAL (
    SELECT json_agg(json_build_object(
             'id', pp.id, 'numero', pp.numero, 'cod_barras', pp.cod_barras,
             'conclusao', to_char(pp.conclusao, 'YYYY-MM-DD'),
             'largura', pp.largura, 'altura', pp.altura, 'medidas', pp.medidas,
             'gaveta_id', pp.gaveta_id,
             'gaveta', (SELECT g.nome FROM pcp_gavetas g WHERE g.id = pp.gaveta_id)
           ) ORDER BY pp.numero) AS pecas
    FROM pcp_pecas pp WHERE pp.item_id = i.id
  ) pc ON TRUE`;

const fmtItem = async (id, exec = q) =>
  (await exec(`${SELECT_ITEM} WHERE i.id = $1`, [id])).rows[0];

export function validarItem(d, partial = false) {
  if (!partial) {
    if (!d.produto || !String(d.produto).trim()) throw new HttpError(422, 'Produto é obrigatório');
    if (!d.pedido || !String(d.pedido).trim()) throw new HttpError(422, 'Número do pedido é obrigatório');
  }
  for (const f of ['chegada_pcp', 'prev_inicial', 'prev_producao', 'conclusao', 'data_cliente']) {
    if (d[f] != null && d[f] !== '' && !DATE_RE.test(d[f]))
      throw new HttpError(422, `Data inválida em ${f} (use YYYY-MM-DD)`);
  }
  // O tipo é validado contra o cadastro de tipos (pcp_tipos) nas transações.
  for (const f of ['largura', 'altura']) {
    if (d[f] != null && d[f] !== '' && !(Number.isFinite(Number(d[f])) && Number(d[f]) > 0))
      throw new HttpError(422, `Medida inválida em ${f} (use um número maior que zero)`);
  }
  if (d.qnt != null && (!Number.isFinite(Number(d.qnt)) || Number(d.qnt) < 1))
    throw new HttpError(422, 'Quantidade deve ser um número >= 1');
  if (d.qnt != null && Number(d.qnt) > 500) throw new HttpError(422, 'Quantidade máxima por item: 500 peças');
  if (d.produto && String(d.produto).length > 160) throw new HttpError(422, 'Nome de produto muito longo');
  if (d.observacoes && String(d.observacoes).length > 5000) throw new HttpError(422, 'Observações muito longas');
  if (d.etiqueta != null && String(d.etiqueta).trim().length > 64)
    throw new HttpError(422, 'Etiqueta muito longa (máx. 64 caracteres)');
  // Spec estruturada (F1) — todos opcionais
  if (d.cliente != null && String(d.cliente).length > 160) throw new HttpError(422, 'Nome de cliente muito longo');
  for (const f of ['colecao', 'cor_tecido', 'cor_perfil', 'acionamento', 'ambiente', 'grupo_pedido']) {
    if (d[f] != null && String(d[f]).length > 120) throw new HttpError(422, `Campo ${f} muito longo (máx. 120)`);
  }
  if (d.atributos !== undefined && d.atributos !== null &&
      (typeof d.atributos !== 'object' || Array.isArray(d.atributos)))
    throw new HttpError(422, 'Campo atributos deve ser um objeto { chave: valor }');
  if (d.produto_sku != null && String(d.produto_sku).length > 64) throw new HttpError(422, 'SKU do Núcleo muito longo (máx. 64)');
  if (d.prioridade != null && d.prioridade !== '' && ![0, 1, 2].includes(Number(d.prioridade)))
    throw new HttpError(422, 'Prioridade inválida (0 normal · 1 alta · 2 urgente)');
  if (d.spec_nucleo !== undefined && d.spec_nucleo !== null &&
      (typeof d.spec_nucleo !== 'object' || Array.isArray(d.spec_nucleo)))
    throw new HttpError(422, 'Campo spec_nucleo deve ser um objeto');
  if (d.status_id != null && d.status_id !== '' && !Number.isInteger(Number(d.status_id)))
    throw new HttpError(422, 'Status de produção inválido');
}

const orNull = (v) => (v === undefined || v === null || v === '' ? null : v);

/** Garante que o status de produção existe e está ativo (dentro da transação). */
async function assertStatus(exec, id) {
  if (id == null || id === '') return;
  const { rows } = await exec('SELECT 1 FROM pcp_status WHERE id = $1 AND ativo = TRUE', [Number(id)]);
  if (!rows[0]) throw new HttpError(422, 'Status de produção inexistente ou inativo');
}

/** Garante que o tipo de produção existe e está ativo (dentro da transação). */
async function assertTipo(exec, nome) {
  if (nome == null || nome === '') return;
  const { rows } = await exec('SELECT 1 FROM pcp_tipos WHERE nome = $1 AND ativo = TRUE', [String(nome)]);
  if (!rows[0]) throw new HttpError(422, 'Tipo de produção inexistente ou inativo');
}

/** Recalcula a conclusão do item a partir das peças (derivada). */

/** Insere item + suas peças (dentro da transação do chamador).
 *  `etiqueta` (opcional) é vinculada à peça 1 — bipada no cadastro do pedido;
 *  nesse caso a chegada ao PCP é registrada automaticamente se não informada. */
export async function inserirItem(client, d, userId) {
  const exec = client.query.bind(client);
  const conclusao = orNull(d.conclusao);
  const qnt = Number(d.qnt) || 1;
  const etiqueta = d.etiqueta != null && String(d.etiqueta).trim() ? String(d.etiqueta).trim() : null;
  // Sem tipo informado, usa o tipo marcado como padrão no cadastro (pcp_tipos).
  let tipo = d.tipo != null && String(d.tipo).trim() ? String(d.tipo).trim() : null;
  if (!tipo) {
    const { rows: pad } = await exec(
      'SELECT nome FROM pcp_tipos WHERE padrao = TRUE AND ativo = TRUE ORDER BY ordem, id LIMIT 1'
    );
    tipo = (pad[0] && pad[0].nome) || 'Produção nova';
  }
  const { rows } = await exec(
    `INSERT INTO pcp_itens
       (produto, produto_id, pedido, qnt, chegada_pcp, prev_inicial, prev_producao,
        conclusao, data_cliente, tipo, motivo_atraso, observacoes, especial, created_by,
        cliente, colecao, cor_tecido, cor_perfil, acionamento, ambiente, atributos, comercial_item_id,
        produto_sku, spec_nucleo, grupo_pedido, ambiente_origem)
     VALUES ($1,$2,$3,$4,
             COALESCE($5::date, CASE WHEN $15::varchar IS NOT NULL THEN CURRENT_DATE END),
             $6,$7,$8,$9,$10,$11,$12,$13,$14,
             $16,$17,$18,$19,$20,$21,COALESCE($22::jsonb,'{}'::jsonb),$23,$24,$25::jsonb,$26,$27)
     RETURNING id`,
    [
      String(d.produto).trim(), orNull(d.produto_id), String(d.pedido).trim(),
      qnt, orNull(d.chegada_pcp), orNull(d.prev_inicial),
      orNull(d.prev_producao), conclusao, orNull(d.data_cliente),
      tipo, d.motivo_atraso || '', (d.observacoes || '').trim(),
      d.especial === true, userId, etiqueta,
      orNull(d.cliente), orNull(d.colecao), orNull(d.cor_tecido), orNull(d.cor_perfil),
      orNull(d.acionamento), orNull(d.ambiente),
      d.atributos && typeof d.atributos === 'object' && !Array.isArray(d.atributos)
        ? JSON.stringify(d.atributos) : null,
      orNull(d.comercial_item_id),
      orNull(d.produto_sku),
      d.spec_nucleo && typeof d.spec_nucleo === 'object' && !Array.isArray(d.spec_nucleo) ? JSON.stringify(d.spec_nucleo) : null,
      // 27/11/2026 — o bloco do pedido em que a peça foi lançada e de onde veio o `ambiente`
      orNull(d.grupo_pedido),
      ['peca', 'bloco'].includes(d.ambiente_origem) ? d.ambiente_origem : null,
    ]
  );
  const id = Number(rows[0].id);
  await exec(
    `INSERT INTO pcp_pecas (item_id, numero, conclusao)
     SELECT $1, gs.n, $2::date FROM generate_series(1, $3::int) AS gs(n)`,
    [id, conclusao, qnt]
  );
  if (etiqueta) {
    await exec(
      'UPDATE pcp_pecas SET cod_barras = $2, vinculada_em = now() WHERE item_id = $1 AND numero = 1',
      [id, etiqueta]
    );
  }
  // F2 — código PRÓPRIO por peça ("número de série" da peça manufaturada):
  // PP<item>-<n>, curto e único; a peça já nasce vinculada (some o passo de
  // "vincular etiqueta" do fluxo SYSOP). Usado na importação do Comercial.
  if (d.gerar_etiquetas === true) {
    await exec(
      `UPDATE pcp_pecas SET cod_barras = 'PP' || item_id || '-' || numero, vinculada_em = now()
       WHERE item_id = $1 AND cod_barras IS NULL`,
      [id]
    );
  }
  // Medidas informadas já no cadastro alimentam o cálculo de cortes. Como cada
  // produto do formulário entra com qnt=1, a medida vale para a(s) peça(s) do item.
  const larg = d.largura != null && d.largura !== '' ? Number(d.largura) : null;
  const alt  = d.altura  != null && d.altura  !== '' ? Number(d.altura)  : null;
  const medidas =
    d.medidas && typeof d.medidas === 'object' && Object.keys(d.medidas).length ? d.medidas : null;
  if (larg != null || alt != null || medidas != null) {
    await exec(
      `UPDATE pcp_pecas SET
         largura = COALESCE($2, largura),
         altura  = COALESCE($3, altura),
         medidas = COALESCE($4::jsonb, medidas)
       WHERE item_id = $1`,
      [id, larg, alt, medidas ? JSON.stringify(medidas) : null]
    );
  }
  return id;
}

/** Converte violação de unicidade da etiqueta em erro 409 legível. */
function trataEtiquetaDuplicada(e) {
  if (e && e.code === '23505' && /cod_barras/.test(e.constraint || e.detail || '')) {
    const m = /\((?:cod_barras)\)=\(([^)]+)\)/.exec(e.detail || '');
    return new HttpError(409, `Etiqueta ${m ? m[1] + ' ' : ''}já está vinculada a outra peça.`);
  }
  return e;
}

/** Executa fn dentro de uma transação. */
export async function emTransacao(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client.query.bind(client), client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ─── Itens da fila ───────────────────────────────────────────────────────────

r.get(
  '/itens',
  ah(async (req, res) => {
    const { rows } = await q(`${SELECT_ITEM} ORDER BY i.id`);
    res.json({ data: rows });
  })
);

// P0 do planejamento (decisão do cliente 05/11/2026: "pode remover pedido
// manual no PCP, vamos utilizar somente o comercial para entrada de pedidos"):
// POST /itens e POST /itens/lote (formulário Novo Pedido, importação Excel/
// CSV/PDF/JSON) saíram. A entrada de peças é SÓ a liberação do pedido do
// Comercial (routes/comercial.js → inserirItem), que traz a spec completa.
r.post('/itens', requireCsrf, (req, res) => {
  res.status(410).json({ error: 'A entrada manual de pedidos saiu do PCP: cadastre o pedido no Comercial e libere a produção na aba Pedidos Comercial.' });
});
r.post('/itens/lote', requireCsrf, (req, res) => {
  res.status(410).json({ error: 'A importação de pedidos (Excel/CSV/PDF) saiu do PCP: cadastre o pedido no Comercial e libere a produção na aba Pedidos Comercial.' });
});

r.put(
  '/itens',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const d = req.body || {};
    validarItem(d, true);
    // DATA DE ENTREGA de pedido do Comercial (2ª revisão, 01/12/2026):
    //   • item que MUDA de pedido para um pedido do Comercial leva a data DO DESTINO (a conferência era contra o
    //     pedido de origem e o item entrava com data livre — e deixava de acompanhar a data do pedido);
    //   • no mesmo pedido, a data só passa se for a de agora — e não é regravada (a sincronização pode tê-la mudado
    //     entre a conferência e o UPDATE, e o COALESCE gravaria a velha de volta).
    const { rows: it } = await q(`SELECT pedido, to_char(data_cliente, 'YYYY-MM-DD') AS data_cliente FROM pcp_itens WHERE id = $1`, [id]);
    const origem = it[0] ? it[0].pedido : null;
    const destino = d.pedido != null && String(d.pedido).trim() !== '' ? String(d.pedido).trim() : origem;
    if (origem && destino && destino !== origem) {
      const dest = await dataDoPedidoNaFila(destino);
      if (dest.comercial) {
        // a data que veio é a que o item já tinha (o formulário manda o campo inteiro) → o item passa à do destino;
        // uma data DIFERENTE das duas foi escolhida de propósito → recusa (a data do pedido do Comercial não é livre)
        const enviada = d.data_cliente === undefined ? undefined : (d.data_cliente ? String(d.data_cliente).slice(0, 10) : null);
        if (enviada !== undefined && dest.data && enviada !== dest.data && enviada !== (it[0].data_cliente || null)) {
          throw new HttpError(409, `O item vai para o pedido ${destino}, do Comercial: a data de entrega é a do pedido (${dest.data ? dest.data.split('-').reverse().join('/') : 'sem data'}) — ela muda só pelo "Alterar data de entrega", com a justificativa.`);
        }
        if (dest.data) d.data_cliente = dest.data; else delete d.data_cliente;
      }
    } else if (origem && d.data_cliente !== undefined) {
      await recusarDataLivre(origem, [id], d.data_cliente);
      const { rows: info } = await q(`SELECT comercial_id FROM pcp_pedido_info WHERE pedido = $1`, [origem]);
      if (entregaPeloComercial(origem, info[0] || null)) delete d.data_cliente;
    }

    await emTransacao(async (exec) => {
      await assertStatus(exec, d.status_id);
      await assertTipo(exec, d.tipo);
      const result = await exec(
        `UPDATE pcp_itens SET
           produto       = COALESCE($2, produto),
           produto_id    = CASE WHEN $12 THEN NULL ELSE COALESCE($3, produto_id) END,
           pedido        = COALESCE($4, pedido),
           qnt           = COALESCE($5, qnt),
           chegada_pcp   = CASE WHEN $13 THEN NULL ELSE COALESCE($6,  chegada_pcp)   END,
           prev_inicial  = COALESCE($7, prev_inicial),
           prev_producao = CASE WHEN $14 THEN NULL ELSE COALESCE($8,  prev_producao) END,
           data_cliente  = CASE WHEN $15 THEN NULL ELSE COALESCE($9,  data_cliente)  END,
           tipo          = COALESCE($10, tipo),
           motivo_atraso = COALESCE($11, motivo_atraso),
           observacoes   = COALESCE($16, observacoes),
           especial      = COALESCE($17, especial),
           status_id     = CASE WHEN $18 THEN NULL ELSE COALESCE($19::bigint, status_id) END,
           produto_sku   = CASE WHEN $20 THEN NULL ELSE COALESCE($21, produto_sku) END,
           colecao       = COALESCE($22, colecao),
           cor_tecido    = COALESCE($23, cor_tecido),
           cor_perfil    = COALESCE($24, cor_perfil),
           acionamento   = COALESCE($25, acionamento),
           ambiente      = COALESCE($26, ambiente),
           -- 27/11/2026: quem ESCREVE o ambiente no modal "Ver" está dizendo o cômodo da peça
           -- ('peca' — é ele que o plano de corte do tecido usa); se digitou o nome do próprio
           -- grupo do pedido, volta a ser 'bloco'. Sem mexer no ambiente, a origem fica.
           ambiente_origem = CASE
             WHEN $26::varchar IS NULL OR btrim($26::varchar) = btrim(COALESCE(ambiente, '')) THEN ambiente_origem
             WHEN grupo_pedido IS NOT NULL AND lower(btrim($26::varchar)) = lower(btrim(grupo_pedido)) THEN 'bloco'
             ELSE 'peca' END,
           prioridade    = COALESCE($27::smallint, prioridade),
           updated_at    = now()
         WHERE id = $1`,
        [
          id,
          orNull(d.produto), orNull(d.produto_id), orNull(d.pedido),
          d.qnt != null ? Number(d.qnt) : null,
          orNull(d.chegada_pcp), orNull(d.prev_inicial), orNull(d.prev_producao),
          orNull(d.data_cliente),
          orNull(d.tipo),
          d.motivo_atraso !== undefined ? d.motivo_atraso : null,
          d.produto_id === null,
          d.chegada_pcp === null,
          d.prev_producao === null,
          d.data_cliente === null,
          d.observacoes !== undefined ? d.observacoes : null,
          typeof d.especial === 'boolean' ? d.especial : null,
          d.status_id === null,
          d.status_id != null && d.status_id !== '' ? Number(d.status_id) : null,
          // P0 do planejamento — a spec editável da peça (sku do Núcleo, coleção,
          // cores, acionamento, ambiente); produto_sku null explícito limpa
          d.produto_sku === null,
          orNull(d.produto_sku), orNull(d.colecao), orNull(d.cor_tecido), orNull(d.cor_perfil),
          orNull(d.acionamento), orNull(d.ambiente),
          d.prioridade != null && d.prioridade !== '' ? Number(d.prioridade) : null, // P2
        ]
      );
      if (result.rowCount === 0) throw new HttpError(404, 'Item não encontrado');

      // Sincroniza as peças com a quantidade do item
      if (d.qnt != null) {
        const qnt = Number(d.qnt);
        await exec(
          `INSERT INTO pcp_pecas (item_id, numero)
           SELECT $1, gs.n FROM generate_series(1, $2::int) AS gs(n)
           WHERE NOT EXISTS (SELECT 1 FROM pcp_pecas WHERE item_id = $1 AND numero = gs.n)`,
          [id, qnt]
        );
        await exec(
          `DELETE FROM pcp_pecas
           WHERE item_id = $1 AND numero > $2 AND cod_barras IS NULL AND conclusao IS NULL`,
          [id, qnt]
        );
        const { rows: sobras } = await exec(
          'SELECT COUNT(*)::int AS c FROM pcp_pecas WHERE item_id = $1 AND numero > $2',
          [id, qnt]
        );
        if (sobras[0].c > 0)
          throw new HttpError(422,
            'Não é possível reduzir a quantidade: há peças excedentes com etiqueta vinculada ou baixa registrada. Desvincule/reabra essas peças antes.');
      }

      // Conclusão manual do item cascateia para as peças
      if (d.conclusao === null) {
        await exec('UPDATE pcp_pecas SET conclusao = NULL, updated_at = now() WHERE item_id = $1', [id]);
      } else if (d.conclusao) {
        await exec(
          'UPDATE pcp_pecas SET conclusao = $2, concluida_por = $3, updated_at = now() WHERE item_id = $1 AND conclusao IS NULL',
          [id, d.conclusao, req.session.user.id]
        );
      }
      await sincronizarConclusaoItem(exec, id);
    });

    await audit(req.session.user.id, 'pcp', 'item.update', { entityType: 'pcp_item', entityId: id });
    res.json({ ok: true, item: await fmtItem(id) });
  })
);

r.delete(
  '/itens',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const result = await q('DELETE FROM pcp_itens WHERE id = $1', [id]);
    if (result.rowCount === 0) throw new HttpError(404, 'Item não encontrado');
    await audit(req.session.user.id, 'pcp', 'item.delete', { entityType: 'pcp_item', entityId: id });
    res.json({ ok: true });
  })
);

// ─── Pedido (edição em massa de todos os itens/peças) ───────────────────────

// GET /api/pcp/pedido?pedido=NNN -> { pedido, itens: [...] }
// ─── P2 do planejamento — CARGA por setor ────────────────────────────────────
// GET /carga?inicio=YYYY-MM-DD&semanas=N — calendário por setor (capacidade ×
// programado), previsão por peça/item e alertas. Leitura: quem vê a fila vê.
r.get(
  '/carga',
  requirePerm('fila', 'ver'),
  ah(async (req, res) => {
    res.json(await carregarCarga({ inicio: req.query.inicio, semanas: req.query.semanas }));
  })
);
r.get('/carga/cfg', ah(async (req, res) => { res.json({ cfg: await cargaCfg(), padrao: CARGA_CFG_PADRAO }); }));
r.put(
  '/carga/cfg',
  requireAdmin,
  requireCsrf,
  ah(async (req, res) => {
    const d = req.body || {};
    const dias = Array.isArray(d.dias_uteis) ? [...new Set(d.dias_uteis.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : null;
    if (dias && !dias.length) throw new HttpError(422, 'Informe ao menos um dia útil (0 = domingo … 6 = sábado)');
    const folga = d.folga_dias != null ? Number(d.folga_dias) : null;
    if (folga != null && !(Number.isInteger(folga) && folga >= 0 && folga <= 30)) throw new HttpError(422, 'Folga inválida (0–30 dias)');
    const semanas = d.semanas != null ? Number(d.semanas) : null;
    if (semanas != null && !(Number.isInteger(semanas) && semanas >= 1 && semanas <= 8)) throw new HttpError(422, 'Semanas inválidas (1–8)');
    const atual = await cargaCfg();
    const novo = { dias_uteis: dias || atual.dias_uteis, folga_dias: folga != null ? folga : atual.folga_dias, semanas: semanas != null ? semanas : atual.semanas };
    await q(`INSERT INTO pcp_config (chave, valor) VALUES ('carga_cfg', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify(novo)]);
    await audit(req.session.user.id, 'pcp', 'carga.cfg', { entityType: 'pcp_config', entityId: 0 });
    res.json({ ok: true, cfg: novo });
  })
);
// POST /carga/previsoes — grava a previsão calculada em pcp_itens.prev_producao
// dos itens abertos (quem edita a fila). Idempotente (recalcula e regrava).
r.post(
  '/carga/previsoes',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const carga = await carregarCarga({ inicio: req.body?.inicio, semanas: req.body?.semanas });
    let gravados = 0;
    await emTransacao(async (exec) => {
      for (const it of carga.itens) {
        if (!it.previsao) continue;
        const r2 = await exec(`UPDATE pcp_itens SET prev_producao = $2::date, updated_at = now() WHERE id = $1 AND conclusao IS NULL AND prev_producao IS DISTINCT FROM $2::date`, [it.item_id, it.previsao]);
        gravados += r2.rowCount;
      }
    });
    await audit(req.session.user.id, 'pcp', 'carga.previsoes', { entityType: 'pcp_item', entityId: 0 });
    res.json({ ok: true, gravados, itens: carga.itens.length, sem_previsao: carga.itens.filter((i) => !i.previsao).length });
  })
);

// ─── P1 do planejamento — NECESSIDADE DE MATERIAIS ──────────────────────────
// GET /necessidade?horizonte=nao_cortou|abertos|pedidos&ate=YYYY-MM-DD&pedidos=a,b
// (&formato=csv). Leitura: quem vê a fila. Consolidado do Núcleo (sem dinheiro)
// com os pedidos que puxam cada linha.
r.get(
  '/necessidade',
  requirePerm('fila', 'ver'),
  ah(async (req, res) => {
    const opts = {
      horizonte: String(req.query.horizonte || 'nao_cortou'),
      ate: req.query.ate ? String(req.query.ate) : null,
      pedidos: String(req.query.pedidos || '').split(',').map((x) => x.trim()).filter(Boolean),
    };
    const n = await necessidadeMateriais(opts);
    if (String(req.query.formato || '') === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="necessidade-materiais-${new Date().toISOString().slice(0, 10)}.csv"`);
      return res.send(necessidadeCsv(n));
    }
    res.json(n);
  })
);

// P3 — REQUISITAR ao Compras (quem edita a fila) · requisições feitas · baixa manual
r.post(
  '/necessidade/requisitar',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const b = req.body || {};
    const r2 = await requisitarCompras({ ...b, usuario: { id: req.session.user.id, nome: req.session.user.full_name } });
    await audit(req.session.user.id, 'pcp', r2.ok ? 'compras.requisitar' : 'compras.requisitar.pendente', { entityType: 'pcp_requisicao', entityId: Number(r2.requisicao?.id) || 0 });
    res.status(r2.ok ? (r2.criada ? 201 : 200) : 202).json(r2);
  })
);
r.get('/necessidade/requisicoes', requirePerm('fila', 'ver'), ah(async (req, res) => {
  res.json(await listarRequisicoes({ atualizar: String(req.query.atualizar || '') === '1', limite: req.query.limite }));
}));

r.post(
  '/pedido/baixa-materiais',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
    if (!comprasHabilitado()) throw new HttpError(503, 'Integração com o Compras não configurada');
    const { rows } = await q(`SELECT pp.id, pp.materiais_baixados_em FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1 ORDER BY pp.id`, [pedido]);
    if (!rows.length) throw new HttpError(404, `Pedido ${pedido} não encontrado`);
    const out = { pedido, pecas: rows.length, baixadas: 0, ja_baixadas: 0, parciais: 0, pendentes: 0, sem_lista: 0, sem_de_para: 0, sem_sku: [], sem_produto: [] };
    for (const p of rows) {
      if (p.materiais_baixados_em) { out.ja_baixadas++; continue; }
      const r2 = await baixarMateriaisDaPeca(p.id, `${req.session.user.full_name} (manual)`);
      if (r2.ok && r2.motivo === 'ja_baixada') out.ja_baixadas++;
      else if (r2.ok && r2.motivo === 'sem_de_para') out.sem_de_para++;
      else if (r2.ok && r2.motivo === 'parcial') out.parciais++;
      else if (r2.ok) out.baixadas++;
      else if (r2.motivo === 'sem_lista') out.sem_lista++;
      else out.pendentes++;
      for (const s2 of (r2.sem_sku || [])) if (!out.sem_sku.includes(s2)) out.sem_sku.push(s2);
      for (const s2 of (r2.sem_produto || [])) if (!out.sem_produto.includes(s2)) out.sem_produto.push(s2);
    }
    await audit(req.session.user.id, 'pcp', 'compras.baixa_manual', { entityType: 'pcp_pedido', entityId: 0 });
    res.json(out);
  })
);
r.get('/pedido/baixa-materiais', requirePerm('fila', 'ver'), ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  const { rows } = await q(
    `SELECT count(*) AS pecas, count(*) FILTER (WHERE pp.materiais_baixados_em IS NOT NULL) AS baixadas,
            (SELECT count(*) FROM pcp_compras_pendencias cp WHERE cp.tipo = 'saida' AND cp.chave = ANY(array_agg('saida:peca:' || pp.id::text))) AS pendentes
     FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1`, [pedido]);
  res.json({ pedido, pecas: Number(rows[0].pecas), baixadas: Number(rows[0].baixadas), pendentes: Number(rows[0].pendentes), compras_habilitado: comprasHabilitado() });
}));

// P0 do planejamento — LISTA DE MATERIAIS do(s) pedido(s) pelo Núcleo (:3070,
// /lista-materiais v14.88): sem dinheiro; por item (Ficha) e consolidada
// (tecido por coleção × cor, perfis em barras, tubos). ?pedidos=a,b ou ?pedido=
r.get(
  '/pedido/materiais',
  ah(async (req, res) => {
    const pedidos = String(req.query.pedidos || req.query.pedido || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!pedidos.length) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
    // 07/12/2026 — UM pedido (a Ficha de Produção): o plano do tecido usa os rolos do ESTOQUE DE TECIDO, como o
    // lote de produção; `plano_emitido` diz se este cálculo de agora é o plano que foi emitido (os rolos reservados)
    const unico = pedidos.length === 1;
    const out = await listaMateriaisDosPedidos(pedidos, unico ? { rolos: true } : {});
    if (unico && out.data) out.plano_emitido = await situacaoDoPlanoEmitido(pedidos[0], out.data.plano_tecido).catch(() => null);
    res.json(out);
  })
);

// 27/11/2026 — PRODUÇÃO POR ETAPAS: os documentos SEPARADOS do pedido (corte do tecido por largura →
// rolo → faixa; corte dos perfis com o plano de barras; montagem por PARTE), o quadro das partes e a
// lista de compra em rolos/barras/unidades. Só leitura; a regra é `producao.js` (puro).
r.get(
  '/pedido/producao',
  requireUmaDe(['fila', 'ver'], ['consumo', 'ver']),
  ah(async (req, res) => {
    const pedido = String(req.query.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
    // 14/12/2026 (2026.12.14d) — o CLIENTE E O ENDEREÇO DA INSTALAÇÃO: a leitura no Comercial começa JÁ e corre enquanto o
    // plano é calculado (timeout curto, cache de 60 s, nada gravado aqui; nunca rejeita). Entra no fim, fora do retrato
    const clienteInst = lerClienteDaInstalacao(pedido).catch(() => ({ local: null, detalhe: null, motivo: 'erro' }));
    // pedido EMITIDO: os documentos mostram o retrato da emissão (com o andamento de agora); `ao_vivo=1`
    // recalcula e diz o que mudou em relação ao emitido. Pedido não emitido: o cálculo de agora.
    // 12/12/2026 — `manter_tecido=1` (com `ao_vivo=1`): o plano de agora com o tecido da emissão — só os perfis refeitos
    const doc = await producaoDoPedidoEmitida(pedido, { aoVivo: String(req.query.ao_vivo || '') === '1', manterTecido: String(req.query.manter_tecido || '') === '1' });
    // 14/12/2026 — a ESPECIFICAÇÃO COMPLETA de cada peça (tudo o que a venda preencheu), do item como está AGORA: entra
    // depois do plano — fora do retrato emitido e da comparação com o plano de agora (`especificacao-pedido.js`)
    const lote = await comEspecificacao(doc, pedido);
    // 16/12/2026 (2026.12.16b) — a BAIXA DA INSTALAÇÃO e a MONTAGEM concluída de cada peça (documento 4): ao vivo, fora do retrato
    await marcarInstalacao(lote, pedido).catch((e) => console.warn(`[lote] instalacao do ${pedido}: ${e.message}`));
    // as ETIQUETAS do pedido: em que sequência cada setor imprimiu e se essa ordem ainda é a deste plano
    const resposta = {
      ...lote, etiquetas: await etiquetasImpressas(pedido, doc).catch(() => null), cortado: await marcasDoCorte(pedido).catch(() => null),
      // 11/12/2026 — a BAIXA DO CORTE (tecido · perfis): marcas, setores, por rodada e total
      corte_feito: await situacaoDaBaixa(pedido).catch(() => null),
      // 14/12/2026 (2026.12.14d) — os dados completos do cliente e o endereço da instalação (documento 4); sem o Comercial,
      // o que a Fábrica tem e `disponivel: false` (`cliente-instalacao.js`)
      cliente_instalacao: quadroDaInstalacao(await clienteInst, lote),
    };
    // 15/12/2026 (2026.12.15b) — O PLANEJAMENTO DO LOTE (Visão geral): o próximo corte para casar as peças e a previsão de conclusão
    // rodada a rodada — dado AO VIVO (as etapas e o ritmo de agora), no fim: fora do retrato do plano e da comparação com o de agora
    const plan = await planejamentoDoLote(pedido, lote, { corteFeito: resposta.corte_feito }).catch((e) => { console.warn(`[lote] planejamento do ${pedido}: ${e.message}`); return { proximo_corte: null, previsao: null, falta: null, roteiro_producao: null }; });
    // 15/12/2026 (2026.12.15b, 2ª parte) — as CONTAGENS DO QUE FALTA (por parte, rodada e total), o AVISO DO ROTEIRO das Estruturas
    // deste pedido e as BAIXAS DA EMBALAGEM dadas pelo Lote (com o Desfazer) — também ao vivo, no fim
    const baixas = await baixasDaEmbalagem(pedido).catch(() => []);
    res.json({ ...resposta, proximo_corte: plan.proximo_corte, previsao: plan.previsao, falta: plan.falta, roteiro_producao: plan.roteiro_producao, baixas_embalagem: baixas });
  })
);

// 15/12/2026 (2026.12.15b) — A BAIXA MANUAL DA EMBALAGEM pelo Lote (Visão geral → Sincronismo por parte; pedido do cliente: "ainda
// não tenho um computador na embalagem"): por PARTE (as peças, desmarcando as que não foram embaladas) ou por ETIQUETA (digitadas ou
// bipadas); `simular: true` = o resumo sem gravar; `ate: 'montagem'` (2026.12.15c) = só até a Montagem (a peça não é embalada). Fecha junto as etapas anteriores sem bipagem (decisão do cliente) e dispara os
// efeitos da bipagem (Compras e ciclo do Comercial). Quem bipa ou quem edita a fila. O desfazer volta exatamente o que a baixa gravou.
r.post(
  '/pedido/producao/baixa-embalagem',
  requireCsrf,
  requireUmaDe(['bipagem', 'editar'], ['fila', 'editar']),
  ah(async (req, res) => {
    const out = await baixaDaEmbalagem(req.body, { userId: req.session.user.id, userNome: req.session.user.full_name });
    if (out.baixa) await audit(req.session.user.id, 'pcp', `producao.baixa_${out.ate}.${out.pecas}p`, { entityType: 'pcp_pedido', entityId: out.pedido });
    res.json({ ok: true, ...out });
  })
);
r.get('/pedido/producao/baixa-embalagem', requireUmaDe(['fila', 'ver'], ['consumo', 'ver'], ['bipagem', 'editar']), ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  res.json({ data: await baixasDaEmbalagem(pedido, 50) });
}));
r.post(
  '/pedido/producao/baixa-embalagem/:id/desfazer',
  requireCsrf,
  requireUmaDe(['bipagem', 'editar'], ['fila', 'editar']),
  ah(async (req, res) => {
    const out = await desfazerBaixaDaEmbalagem(req.params.id, { userId: req.session.user.id, userNome: req.session.user.full_name });
    await audit(req.session.user.id, 'pcp', `producao.baixa_${out.tipo}.desfeita.${out.tipo === 'montagem' ? out.pecas_voltaram : out.pecas_reabertas}p`, { entityType: 'pcp_pedido', entityId: out.pedido });
    res.json(out);
  })
);

// 16/12/2026 (2026.12.16b) — A BAIXA DA INSTALAÇÃO (Lote → 4 · Entrega e instalação; pedido do cliente: "uma espécie de baixa do
// que já foi instalado para imprimir as próximas somente as novas peças montadas"): marca as peças instaladas no cliente
// ({ instalada: true }) ou volta ({ instalada: false }). Só a marca. Quem bipa ou quem edita a fila — os mesmos da baixa da embalagem
r.put(
  '/pedido/producao/instalacao',
  requireCsrf,
  requireUmaDe(['bipagem', 'editar'], ['fila', 'editar']),
  ah(async (req, res) => {
    const out = await gravarInstalacao(req.body, { userNome: req.session.user.full_name });
    if (out.alteradas) await audit(req.session.user.id, 'pcp', `producao.instalacao.${out.instalada ? 'baixa' : 'volta'}.${out.alteradas}p`, { entityType: 'pcp_pedido', entityId: out.pedido });
    res.json({ ok: true, ...out });
  })
);

// EMITIR o plano de produção: fotografa o plano de agora como a próxima versão (o "planejado")
r.post(
  '/pedido/producao/emitir',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, motivo?, forcar_corte_iniciado?, manter_tecido? }');
    // 07/12/2026 — reemitir com o corte do tecido já começado (o plano dos rolos mudaria): só o administrador
    const forcar = req.body?.forcar_corte_iniciado === true;
    if (forcar && req.session.user.role !== 'admin') throw new HttpError(403, 'Só o administrador pode reemitir o plano com o corte do tecido já começado.');
    const out = await emitirPlano(pedido, {
      motivo: req.body?.motivo || null, origem: 'emissao', seIgual: req.body?.mesmo_igual === true ? 'emitir' : 'pular',
      userId: req.session.user.id, userNome: req.session.user.full_name, forcarCorteIniciado: forcar,
      // 12/12/2026 — REPLANEJAR SÓ OS PERFIS: o tecido da emissão em vigor fica como está
      manterTecido: req.body?.manter_tecido === true,
    });
    if (out.emitido) await audit(req.session.user.id, 'pcp', `producao.emitir.v${out.versao}${req.body?.manter_tecido === true ? '.so-perfis' : ''}${forcar ? '.forcado' : ''}`, { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out, emissoes: await emissoesDoPedido(pedido) });
  })
);
// 11/12/2026 — O JÁ CORTADO: o PCP marca as peças e as rodadas que já foram cortadas (e libera o que marcou errado); a
// próxima emissão as mantém como foram cortadas e refaz só o resto
r.get('/pedido/producao/cortado', requirePerm('fila', 'ver'), ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  res.json(await marcasDoCorte(pedido));
}));
r.put(
  '/pedido/producao/cortado',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, pecas?: [ids], rodadas?: [n], liberar_pecas?: [ids], liberar_rodadas?: [n] }');
    const out = await gravarMarcasDoCorte(pedido, req.body, { userNome: req.session.user.full_name });
    await audit(req.session.user.id, 'pcp', `producao.cortado${out.marcas ? `.${out.marcas.pecas.length}p.${out.marcas.rodadas.length}r` : '.limpo'}`, { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out });
  })
);
// 11/12/2026 — A BAIXA DO CORTE pelo Lote de produção: o PCP marca o que JÁ FOI CORTADO, em separado no tecido e nos perfis
// (rodadas e peças); a etapa vai para o setor de corte de cada peça (como a bipagem) e a montagem da parte libera
r.get('/pedido/producao/corte-feito', requirePerm('fila', 'ver'), ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  res.json(await situacaoDaBaixa(pedido));
}));
r.put(
  '/pedido/producao/corte-feito',
  requireCsrf,
  // 14/12/2026 (R3-10) — a mesma permissão da tela que grava (Lote de produção → Visão geral): editar a FILA. Quem só tem a
  // bipagem não dá nem desfaz baixa de rodadas inteiras por aqui (a bipagem segue pela tela de bipagem)
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, versao, marcar: { tecido: {…}, perfis: {…} }, desmarcar: { tecido: {…}, perfis: {…} }, simular? }');
    const simular = req.body?.simular === true;
    const out = await gravarBaixaDoCorte(pedido, req.body, { userId: req.session.user.id, userNome: req.session.user.full_name, simular });
    if (!simular) {
      await audit(req.session.user.id, 'pcp', `producao.corte_feito.${out.registradas}r.${out.desfeitas}d`, { entityType: 'pcp_pedido', entityId: pedido });
      // como a 1ª BIPAGEM: a peça que começou agora baixa os materiais no Compras (em fila, sem atrasar a resposta) e o
      // pedido do Comercial passa a EM_PRODUCAO (`bipagem-efeitos.js`)
      baixarMateriaisDasPecas(out.primeiras, `${req.session.user.full_name} (baixa do corte)`);
      if (out.registradas) avancarCicloDoPedido(pedido, { comecou: true, quem: req.session.user.full_name });
    }
    res.json({ ok: true, ...out, situacao: simular ? null : await situacaoDaBaixa(pedido).catch(() => null) });
  })
);
r.get('/pedido/producao/emissoes', requirePerm('fila', 'ver'), ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  res.json({ data: await emissoesDoPedido(pedido) });
}));

// PLANEJADO × CONSUMIDO do pedido: o quadro (leitura) e o apontamento (um lançamento por linha do plano)
r.get('/pedido/producao/consumo', requireUmaDe(['fila', 'ver'], ['consumo', 'ver']), ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  res.json(await consumoDoPedido(pedido));
}));
r.put(
  '/pedido/producao/consumo',
  requireCsrf,
  requireUmaDe(['consumo', 'editar'], ['fila', 'editar']),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, lancamentos: [{ etapa, chave, consumido, sobra?, motivo_id?, obs? }] }');
    const out = await apontarConsumo(pedido, req.body?.lancamentos, { userId: req.session.user.id, userNome: req.session.user.full_name });
    await audit(req.session.user.id, 'pcp', `producao.consumo.${out.gravados}`, { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out });
  })
);
r.delete(
  '/pedido/producao/consumo',
  requireCsrf,
  requireUmaDe(['consumo', 'editar'], ['fila', 'editar']),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || req.query.pedido || '').trim();
    const out = await desfazerApontamento(pedido, req.body?.etapa || req.query.etapa, req.body?.chave || req.query.chave);
    await audit(req.session.user.id, 'pcp', 'producao.consumo.desfazer', { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out });
  })
);
// 08/12/2026 — CUSTO REAL DA MATÉRIA-PRIMA do pedido no fim da produção (só ADMINISTRADOR — o PCP não recebe dinheiro):
// o usado do Planejado × consumido + as perdas (sobras menores que a sobra mínima) × o custo do Núcleo (ou o informado).
// GET calcula (com os ajustes do último registro); POST recalcula com os ajustes da tela e, com `registrar`, grava.
r.get('/pedido/producao/custo', requireAdmin, ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  res.json(await custoRealDoPedido(pedido, { renovarPrecos: String(req.query.renovar || '') === '1' }));
}));
r.post('/pedido/producao/custo', requireCsrf, requireAdmin, ah(async (req, res) => {
  const pedido = String(req.body?.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Envie { pedido, ajustes: [{ etapa, chave, perda?, sobra_volta?, custo_unit?, sku? }], registrar?, obs? }');
  const registrar = req.body?.registrar === true;
  const out = await custoRealDoPedido(pedido, {
    ajustes: Array.isArray(req.body?.ajustes) ? req.body.ajustes : [], registrar, obs: req.body?.obs || null,
    userId: req.session.user.id, userNome: req.session.user.full_name,
  });
  if (registrar) await audit(req.session.user.id, 'pcp', `producao.custo_real.${out.registro}`, { entityType: 'pcp_pedido', entityId: pedido });
  res.json({ ok: true, ...out });
}));
r.get('/producao/custo/:id', requireAdmin, ah(async (req, res) => { res.json(await registroDeCusto(req.params.id)); }));

// o relatório do período (todos os pedidos apontados), em JSON ou CSV
r.get('/producao/consumo/relatorio', requireUmaDe(['fila', 'ver'], ['consumo', 'ver']), ah(async (req, res) => {
  const rel = await relatorioDeConsumo({ de: req.query.de, ate: req.query.ate });
  if (String(req.query.formato || '') === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="planejado-x-consumido${rel.de ? `-${rel.de}` : ''}${rel.ate ? `-a-${rel.ate}` : ''}.csv"`);
    return res.send(relatorioDeConsumoCsv(rel));
  }
  return res.json(rel);
}));

// MOTIVOS do desvio (cadastro) — qualquer usuário lê; admin mantém
r.get('/producao/motivos', ah(async (req, res) => {
  res.json({ data: await motivosDeDesvio({ soAtivos: String(req.query.todos || '') !== '1' }) });
}));
r.post('/producao/motivos', requireAdmin, requireCsrf, ah(async (req, res) => {
  const nome = String(req.body?.nome || '').trim();
  if (!nome || nome.length > 120) throw new HttpError(422, 'Informe o motivo (até 120 caracteres)');
  const { rows } = await q(
    `INSERT INTO pcp_motivos_desvio (nome, ordem) VALUES ($1, COALESCE((SELECT MAX(ordem) FROM pcp_motivos_desvio), 0) + 10)
     ON CONFLICT (nome) DO UPDATE SET ativo = TRUE RETURNING id`, [nome]);
  await audit(req.session.user.id, 'pcp', 'producao.motivo.create', { entityType: 'pcp_motivo_desvio', entityId: Number(rows[0].id) });
  res.status(201).json({ ok: true, id: Number(rows[0].id), data: await motivosDeDesvio({ soAtivos: false }) });
}));
r.put('/producao/motivos', requireAdmin, requireCsrf, ah(async (req, res) => {
  const id = Number(req.query.id || 0);
  if (!id) throw new HttpError(400, 'ID obrigatório');
  const d = req.body || {};
  const nome = d.nome !== undefined ? String(d.nome || '').trim() : null;
  if (nome !== null && (!nome || nome.length > 120)) throw new HttpError(422, 'Informe o motivo (até 120 caracteres)');
  const ordem = d.ordem !== undefined && d.ordem !== null && String(d.ordem).trim() !== '' ? Number(d.ordem) : null;
  if (d.ordem !== undefined && (ordem === null || !Number.isInteger(ordem) || ordem < 0 || ordem > 100000)) throw new HttpError(422, 'Ordem inválida — use um número inteiro (0 a 100000)');
  const ativo = d.ativo === true || d.ativo === false ? d.ativo : null;
  try {
    const out = await q(
      `UPDATE pcp_motivos_desvio SET nome = COALESCE($2, nome), ordem = COALESCE($3, ordem), ativo = COALESCE($4, ativo) WHERE id = $1`,
      [id, nome, ordem, ativo]);
    if (!out.rowCount) throw new HttpError(404, 'Motivo não encontrado');
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Já existe um motivo com esse nome');
    throw e;
  }
  await audit(req.session.user.id, 'pcp', 'producao.motivo.update', { entityType: 'pcp_motivo_desvio', entityId: id });
  res.json({ ok: true, data: await motivosDeDesvio({ soAtivos: false }) });
}));

// 12/12/2026 — a lista dos perfis para os LIMITES (Parâmetros → "Perfis — sobra mínima e perda tolerável"): os materiais de barra
// das Estruturas, os dos planos emitidos recentes (a última versão de cada pedido, os 20 mais novos) e os que já têm limite. A perda
// "no último plano" é a do plano emitido mais novo em que o perfil aparece (a mesma conta do papel). Falha ao ler os planos = a
// lista sai sem a perda (nunca derruba os Parâmetros).
async function listaDosPerfisDosLimites(cfg, materiaisDeBarra, barrasDoMaterial) {
  let planos = [];
  try {
    const { rows } = await q(`
      SELECT e.pedido, e.versao, e.created_at, e.plano->'perfis' AS perfis
        FROM pcp_producao_emissoes e
        JOIN (SELECT DISTINCT ON (pedido) id FROM pcp_producao_emissoes ORDER BY pedido, versao DESC) u ON u.id = e.id
       ORDER BY e.created_at DESC
       LIMIT 20`);
    planos = rows.map((r) => ({ pedido: r.pedido, versao: Number(r.versao), quando: r.created_at, perfis: Array.isArray(r.perfis) ? r.perfis : [] }));
  } catch (e) {
    console.error('[pcp] limites dos perfis: falha ao ler os planos emitidos', e.message);
  }
  return perfisParaOsLimites({ materiais: [...materiaisDeBarra.values()], barras: barrasDoMaterial, planos, limites: cfg.perfis_limites });
}

// PARÂMETROS da produção (fonte dos cortes, tolerâncias, palavras do material de instalação)
// `folgas_nucleo` = as margens de produção em vigor no Núcleo de Produtos (somente leitura aqui; null = Núcleo
// fora do ar ou anterior à v14.104) — a tela de Parâmetros mostra junto, para ficar tudo à vista num lugar
// `etiquetas_setores` = o documento do lote que as etiquetas de cada setor seguem (o que vale agora e o que o
// automático escolheria) e `sequencias` = as opções — a tela de Parâmetros monta o cartão das etiquetas com isto
r.get('/producao/cfg', ah(async (req, res) => {
  const [cfg, folgasNucleo, setores] = await Promise.all([
    carregarProducaoCfg(), buscarMargensProducao(),
    q('SELECT id, nome, ordem, ordem_corte FROM pcp_setores WHERE ativo = TRUE ORDER BY ordem, id').then((x) => x.rows),
  ]);
  const semEscolha = { ...cfg, etiquetas: { sequencia: 'plano', setores: {} } };
  // os setores de corte EM VIGOR (parâmetro › cadastro › nome) e o que cada um corta; quantas Estruturas têm o
  // roteiro cadastrado; e o caminho das linhas sem Estrutura (pelo Núcleo) — a tela explica a regra "peça cortada"
  const emVigor = setoresDeCorte(setores, cfg.setores_de_corte);
  const [estruturas, linhas, cortesDasEstruturas] = await Promise.all([
    q(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE jsonb_typeof(roteiro) = 'array' AND jsonb_array_length(roteiro) > 0)::int AS com_roteiro
         FROM pcp_produtos WHERE ativo = TRUE`).then((x) => x.rows[0]),
    roteirosDasLinhas(q, LINHAS_SEM_ESTRUTURA_LOCAL),
    q('SELECT cortes FROM pcp_produtos WHERE ativo = TRUE ORDER BY id').then((x) => x.rows),
  ]);
  // 09/12/2026 — os MATERIAIS DE BARRA das Estruturas ativas (o "perfil que dá a sequência" é escolhido entre eles)
  const materiaisDeBarra = new Map();
  const barrasDoMaterial = new Map(); // chave → Map(comprimento da barra em m → quantos cortes) — o da lista de limites
  for (const e of cortesDasEstruturas) {
    for (const c of (Array.isArray(e.cortes) ? e.cortes : [])) {
      if (papelDoCorte(c) !== 'barra') continue;
      const m = String((c.perfil != null && String(c.perfil).trim()) || c.nome || '').trim();
      if (!m) continue;
      const k = chaveMaterial(m);
      if (!materiaisDeBarra.has(k)) materiaisDeBarra.set(k, { material: m, estruturas: 0 });
      materiaisDeBarra.get(k).estruturas += 1;
      if (Number(c.barra) > 0) {
        if (!barrasDoMaterial.has(k)) barrasDoMaterial.set(k, new Map());
        barrasDoMaterial.get(k).set(Number(c.barra), (barrasDoMaterial.get(k).get(Number(c.barra)) || 0) + 1);
      }
    }
  }
  res.json({
    cfg, padrao: PRODUCAO_CFG_PADRAO, folgas_nucleo: folgasNucleo,
    corte: { pelo: emVigor.pelo, setores: emVigor.ids.map((id, i) => ({ id, nome: emVigor.nomes[i], corta: oQueOSetorCorta(emVigor.nomes[i]) })) },
    setores_o_que: setores.map((s) => ({ id: Number(s.id), nome: s.nome, corta: oQueOSetorCorta(s.nome) })),
    roteiros: { estruturas: Number(estruturas.total) || 0, com_roteiro: Number(estruturas.com_roteiro) || 0, linhas },
    materiais_de_barra: [...materiaisDeBarra.values()].sort((a, b) => b.estruturas - a.estruturas || a.material.localeCompare(b.material, 'pt-BR')),
    // 12/12/2026 — a LISTA DOS PERFIS para os limites (sobra mínima e perda tolerável de cada um): os materiais de barra das
    // Estruturas ativas, os que aparecem nos planos emitidos recentes e os que já têm limite gravado — com o comprimento da
    // barra e a perda no último plano emitido em que o perfil aparece
    perfis_limites: await listaDosPerfisDosLimites(cfg, materiaisDeBarra, barrasDoMaterial),
    sequencias: OPCOES_DE_SEQUENCIA,
    etiquetas_setores: setores.map((s) => ({
      id: Number(s.id), nome: s.nome,
      automatico: sequenciaDoSetor(s, { cfg: semEscolha, setores }).tipo,
      escolhido: cfg.etiquetas.setores[String(s.id)] || null,
      ...sequenciaDoSetor(s, { cfg, setores }),
    })),
  });
}));
// O CAMINHO NA FÁBRICA das linhas SEM Estrutura do Produto (pelo Núcleo): os setores, na ordem — é o roteiro
// que a bipagem, o planejamento de carga e o andamento do lote usam para essas peças. Só as linhas enviadas mudam.
r.put('/producao/roteiro-linhas', requireAdmin, requireCsrf, ah(async (req, res) => {
  const d = req.body && req.body.linhas;
  try {
    await gravarRoteirosDasLinhas(q, d, LINHAS_SEM_ESTRUTURA_LOCAL);
  } catch (e) {
    if (e && e.conferencia) throw new HttpError(422, e.message);
    throw e;
  }
  await audit(req.session.user.id, 'pcp', 'producao.roteiro_linhas', { entityType: 'pcp_config', entityId: 0 });
  res.json({ ok: true, linhas: await roteirosDasLinhas(q, LINHAS_SEM_ESTRUTURA_LOCAL) });
}));
r.put('/producao/cfg', requireAdmin, requireCsrf, ah(async (req, res) => {
  const d = req.body || {};
  if (typeof d !== 'object' || Array.isArray(d)) throw new HttpError(422, 'Envie os parâmetros como objeto');
  const atual = await carregarProducaoCfg();
  // só o que veio muda; o que não veio fica como está (tela antiga em cache não apaga parâmetro novo)
  const junto = {
    ...atual, ...d,
    consumo: {
      ...atual.consumo, ...(d.consumo || {}),
      tolerancia_pct: { ...atual.consumo.tolerancia_pct, ...((d.consumo && d.consumo.tolerancia_pct) || {}) },
      sobra_minima: { ...atual.consumo.sobra_minima, ...((d.consumo && d.consumo.sobra_minima) || {}) },
    },
    // etiquetas: a ordem geral e o documento de cada setor — a lista de setores que vem SUBSTITUI a gravada
    // (setor sem documento = automático); sem a chave, nada muda
    etiquetas: { ...atual.etiquetas, ...((d.etiquetas && typeof d.etiquetas === 'object' && !Array.isArray(d.etiquetas)) ? d.etiquetas : {}) },
  };
  if (d.etiquetas !== undefined) {
    const e = d.etiquetas;
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new HttpError(422, 'etiquetas: envie { sequencia, setores }');
    if (e.sequencia !== undefined && !ORDENS_DAS_ETIQUETAS.includes(e.sequencia)) throw new HttpError(422, 'A ordem das etiquetas deve ser "plano" (a sequência do plano de produção) ou "pedido" (a ordem dos itens do pedido)');
    if (e.setores !== undefined) {
      if (!e.setores || typeof e.setores !== 'object' || Array.isArray(e.setores)) throw new HttpError(422, 'etiquetas.setores: envie { idDoSetor: documento }');
      for (const [id, doc] of Object.entries(e.setores)) {
        if (doc === null || doc === '') continue; // vazio = automático
        if (!DOCUMENTOS_DO_SETOR.includes(doc)) throw new HttpError(422, `Etiquetas do setor ${id}: escolha um de ${DOCUMENTOS_DO_SETOR.join(', ')} (vazio = automático)`);
      }
    }
  }
  if (d.fonte_cortes !== undefined && !['estrutura', 'nucleo'].includes(d.fonte_cortes)) throw new HttpError(422, 'fonte_cortes deve ser "estrutura" ou "nucleo"');
  if (d.sequencia_de_corte !== undefined && !['partes', 'pedido'].includes(d.sequencia_de_corte)) throw new HttpError(422, 'sequencia_de_corte deve ser "partes" ou "pedido"');
  if (d.perfis_mesma_sequencia !== undefined && typeof d.perfis_mesma_sequencia !== 'boolean') throw new HttpError(422, 'perfis_mesma_sequencia: envie true (a mesma sequência das peças em todos os perfis) ou false (cada perfil no seu melhor encaixe)');
  if (d.perfis_serra !== undefined && typeof d.perfis_serra !== 'boolean') throw new HttpError(422, 'perfis_serra: envie true (as medidas iguais seguidas na serra) ou false (a ordem de sempre)');
  if (d.perfis_evita_retalho !== undefined && typeof d.perfis_evita_retalho !== 'boolean') throw new HttpError(422, 'perfis_evita_retalho: envie true (o plano evita retalho — sobra abaixo da sobra mínima — sem barra a mais) ou false (o encaixe de sempre)');
  if (d.perfis_casados_com_tecido !== undefined && typeof d.perfis_casados_com_tecido !== 'boolean') throw new HttpError(422, 'perfis_casados_com_tecido: envie true (o corte dos perfis segue o corte do tecido, rolo a rolo) ou false (a sequência pelo perfil de cima, como até 11/12)');
  if (d.perfis_casados_ordem !== undefined && !ORDENS_DOS_CASADOS.includes(d.perfis_casados_ordem)) throw new HttpError(422, 'perfis_casados_ordem: envie "rolo" (por rolo, no melhor encaixe do perfil de cima) ou "tecido" (na ordem exata do Corte do tecido: rolo, faixa, peça)');
  if (d.perfil_guia !== undefined && (typeof d.perfil_guia !== 'string' || d.perfil_guia.trim().length > 300)) throw new HttpError(422, 'Perfis que dão a sequência: informe os nomes dos materiais da barra, em ordem de prioridade e separados por vírgula (até 300 caracteres), ou deixe vazio (automático)');
  if (d.consumo && d.consumo.nivel !== undefined && !['pedido', 'detalhado'].includes(d.consumo.nivel)) throw new HttpError(422, 'O nível do planejado × consumido deve ser "pedido" (resumido) ou "detalhado" (rolo a rolo e parte a parte)');
  // número fora da faixa NÃO vira o padrão em silêncio: recusa dizendo o campo
  const faixa = (valor, nome, min, max) => {
    if (valor === undefined) return;
    const n = typeof valor === 'number' ? valor : Number(String(valor == null ? '' : valor).trim().replace(',', '.'));
    if (valor === null || valor === '' || !Number.isFinite(n) || n < min || n > max) throw new HttpError(422, `${nome}: informe um número de ${String(min).replace('.', ',')} a ${String(max).replace('.', ',')}`);
  };
  const dc = (d.consumo && typeof d.consumo === 'object') ? d.consumo : {};
  const dt = (dc.tolerancia_pct && typeof dc.tolerancia_pct === 'object') ? dc.tolerancia_pct : {};
  const ds = (dc.sobra_minima && typeof dc.sobra_minima === 'object') ? dc.sobra_minima : {};
  faixa(d.tolerancia_cm, 'Diferença tolerada na conferência (cm)', 0, 5);
  faixa(d.serra_mm, 'Perda da serra por corte (mm)', 0, 20);
  faixa(dt.tecido, 'Tolerância do tecido (%)', 0, 100);
  faixa(dt.perfil, 'Tolerância dos perfis (%)', 0, 100);
  faixa(dt.componente, 'Tolerância dos componentes (%)', 0, 100);
  faixa(ds.tecido_m, 'Sobra mínima do tecido (m)', 0, 50);
  faixa(ds.perfil_cm, 'Sobra mínima do perfil (cm)', 0, 600);
  faixa(d.perfis_serra_limite_pct, 'Barras a mais aceitas para juntar as medidas na serra (%)', 0, 100);
  faixa(d.perfis_casados_janela, 'Rolos à frente que podem completar a barra (perfis casados com o tecido)', 0, 10);
  if (d.perfis_casados_janela !== undefined && !Number.isInteger(Number(String(d.perfis_casados_janela).replace(',', '.')))) throw new HttpError(422, 'Rolos à frente que podem completar a barra: informe um número inteiro de 0 a 10');
  // 12/12/2026 — os LIMITES POR PERFIL: só os perfis enviados mudam (null tira os limites do perfil; os dois campos vazios
  // também); valor fora da faixa = 422 dizendo o perfil e o campo
  if (d.perfis_limites !== undefined) {
    const erro = conferirLimitesDosPerfis(d.perfis_limites);
    if (erro) throw new HttpError(422, erro.mensagem, { codigo: 'parametro_invalido', dados: { campo: erro.campo } });
    junto.perfis_limites = juntarLimitesDosPerfis(atual.perfis_limites, d.perfis_limites);
    if (Object.keys(junto.perfis_limites).length > PERFIS_LIMITES_MAX) throw new HttpError(422, `Limites dos perfis: no máximo ${PERFIS_LIMITES_MAX} perfis com limite próprio`, { codigo: 'parametro_invalido', dados: { campo: 'perfis_limites' } });
  } else junto.perfis_limites = atual.perfis_limites;
  const novo = producaoCfg(junto);
  await q(`INSERT INTO pcp_config (chave, valor) VALUES ('producao_cfg', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify(novo)]);
  await audit(req.session.user.id, 'pcp', 'producao.cfg', { entityType: 'pcp_config', entityId: 0 });
  res.json({ ok: true, cfg: novo });
}));

// cada documento registra a própria impressão (controle de reimpressão por documento; a montagem,
// também por parte) — o mesmo log do Plano de corte (`pcp_ordem_corte_log`, modo 'prod-<documento>')
r.post(
  '/pedido/producao/impressao',
  requireCsrf,
  requireUmaDe(['fila', 'ver'], ['consumo', 'ver']),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, doc }');
    const r2 = await registrarImpressaoDoDocumento(pedido, String(req.body?.doc || '').trim(), {
      parte: req.body?.parte || null, userId: req.session.user.id, userNome: req.session.user.full_name,
    });
    // a 1ª impressão de qualquer documento EMITE o plano (versão 1): dali em diante os documentos do pedido
    // imprimem esse retrato — é o "planejado" contra o qual se aponta o consumido
    let emissao = await emissaoAtual(pedido);
    let emitiu = false; let falhaAoEmitir = null;
    if (!emissao) {
      try {
        await emitirPlano(pedido, { origem: 'impressao', motivo: 'emitido na primeira impressão', userId: req.session.user.id, userNome: req.session.user.full_name });
        emissao = await emissaoAtual(pedido); emitiu = true;
      } catch (e) { falhaAoEmitir = e.message || String(e); /* o documento sai do mesmo jeito, calculado na hora — a tela avisa */ }
    }
    res.json({ ok: true, ...r2, emitiu, ...(falhaAoEmitir ? { falha_ao_emitir: falhaAoEmitir } : {}), emissao: emissao ? { versao: Number(emissao.versao), quando: emissao.quando, por: emissao.por_nome, origem: emissao.origem } : null });
  })
);

// o PCP diz se o pedido é produzido e instalado POR PARTES (true/false) ou deixa no automático (null)
r.put(
  '/pedido/producao/por-partes',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, por_partes }');
    const v = req.body?.por_partes;
    const out = await definirPorPartes(pedido, v === undefined ? null : v);
    await audit(req.session.user.id, 'pcp', `producao.por_partes.${out.por_partes == null ? 'auto' : (out.por_partes ? 'sim' : 'nao')}`, { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out });
  })
);

// a ORDEM DE PRIORIDADE das partes (a ordem de entrega): o corte segue por rodadas nessa ordem. null = natural
r.put(
  '/pedido/producao/ordem-partes',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, ordem_partes: [nomes] | null }');
    const out = await definirOrdemDasPartes(pedido, req.body?.ordem_partes === undefined ? null : req.body.ordem_partes);
    await audit(req.session.user.id, 'pcp', 'producao.ordem_partes', { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out });
  })
);

// 09/12/2026 — os itens do pedido cuja Estrutura escolhida NÃO é a da venda (Visão geral → Conferência dos cortes)
// passam à Estrutura que corresponde à venda, de uma vez. Só troca o item que ainda está com a Estrutura de antes
// (`de`): o que alguém mudou depois de a tela abrir fica como está e volta em `ignorados`.
r.put(
  '/pedido/producao/estrutura-da-venda',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const b = req.body || {};
    const pedido = String(b.pedido || '').trim();
    const de = Number(b.de); const para = Number(b.para);
    const itens = Array.isArray(b.itens) ? [...new Set(b.itens.map(Number))] : [];
    if (!pedido || !Number.isInteger(de) || de <= 0 || !Number.isInteger(para) || para <= 0 || de === para) {
      throw new HttpError(422, 'Envie { pedido, de: id da Estrutura de agora, para: id da Estrutura da venda, itens: [ids] }');
    }
    if (!itens.length || itens.length > 2000 || itens.some((x) => !Number.isInteger(x) || x <= 0)) throw new HttpError(422, 'Lista de itens inválida (1 a 2.000 ids).');
    const { rows: est } = await q('SELECT id, nome FROM pcp_produtos WHERE id = $1 AND ativo', [para]);
    if (!est.length) throw new HttpError(422, 'A Estrutura da venda não existe (ou está desativada) — recarregue a Visão geral.');
    const { rows } = await q(
      `UPDATE pcp_itens SET produto_id = $3 WHERE pedido = $1 AND id = ANY($2::int[]) AND produto_id = $4 RETURNING id`,
      [pedido, itens, para, de]
    );
    const trocados = rows.map((x) => Number(x.id));
    await audit(req.session.user.id, 'pcp', 'pedido.estrutura_da_venda', { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, estrutura: est[0].nome, trocados: trocados.length, ignorados: itens.filter((x) => !trocados.includes(x)) });
  })
);

// a SEQUÊNCIA DO CORTE deste pedido: 'partes' (rodadas por parte) | 'pedido' (inteiro) | null = padrão da fábrica
r.put(
  '/pedido/producao/sequencia',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.body?.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Envie { pedido, sequencia: "partes" | "pedido" | null }');
    const out = await definirSequenciaDoCorte(pedido, req.body?.sequencia === undefined ? null : req.body.sequencia);
    await audit(req.session.user.id, 'pcp', 'producao.sequencia', { entityType: 'pcp_pedido', entityId: pedido });
    res.json({ ok: true, ...out });
  })
);

r.get(
  '/pedido',
  ah(async (req, res) => {
    const pedido = String(req.query.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
    const { rows } = await q(`${SELECT_ITEM} WHERE i.pedido = $1 ORDER BY i.id`, [pedido]);
    if (!rows.length) throw new HttpError(404, `Pedido ${pedido} não encontrado`);
    // Infos de nível de pedido do Comercial (vendedor, obs, modalidade) —
    // gravadas na liberação; alimentam a Ficha de Produção. null p/ manuais.
    const { rows: info } = await q(
      `SELECT cliente, vendedor, modalidade, observacoes, prazo_dias,
              to_char(aprovado_fin, 'YYYY-MM-DD') AS aprovado_fin,
              to_char(data_entrega, 'YYYY-MM-DD') AS data_entrega,
              desenho_fabricacao, desenho_instalacao, comercial_id
       FROM pcp_pedido_info WHERE pedido = $1`, [pedido]);
    // 30/11/2026 — pedido do Comercial: a data de entrega muda pelo botão "Alterar data de entrega"
    // (com justificativa, gravada no Comercial); manual/legado: livre, como sempre
    res.json({ pedido, itens: rows, info: info[0] || null, entrega_pelo_comercial: entregaPeloComercial(pedido, info[0] || null) });
  })
);

/**
 * A data de entrega de um pedido JÁ NA FILA: `{ comercial, data }` — `comercial` = a data é do Comercial (muda só
 * pelo "Alterar data de entrega"); `data` = a guardada em pcp_pedido_info ou, sem ela, a comum dos itens (null quando
 * varia ou não há).
 */
async function dataDoPedidoNaFila(pedido) {
  const { rows: info } = await q(`SELECT comercial_id, to_char(data_entrega, 'YYYY-MM-DD') AS data_entrega FROM pcp_pedido_info WHERE pedido = $1`, [pedido]);
  const comercial = entregaPeloComercial(pedido, info[0] || null);
  if (!comercial) return { comercial: false, data: null };
  if (info[0].data_entrega) return { comercial: true, data: info[0].data_entrega };
  const { rows } = await q(`SELECT DISTINCT to_char(data_cliente, 'YYYY-MM-DD') AS d FROM pcp_itens WHERE pedido = $1`, [pedido]);
  return { comercial: true, data: rows.length === 1 ? rows[0].d : null };
}

/**
 * 30/11/2026 — pedido do Comercial: a DATA DO CLIENTE (data de entrega) muda só pelo "Alterar data de
 * entrega" (com justificativa, gravada no Comercial — o dono da data). Mandar a MESMA data que já está
 * (o formulário manda o campo inteiro) passa; mudar ou apagar → 409.
 */
async function recusarDataLivre(pedido, itemIds, novaData) {
  if (novaData === undefined) return;
  const { rows: info } = await q(`SELECT comercial_id FROM pcp_pedido_info WHERE pedido = $1`, [pedido]);
  if (!entregaPeloComercial(pedido, info[0] || null)) return;
  const { rows } = await q(
    `SELECT DISTINCT to_char(data_cliente, 'YYYY-MM-DD') AS d FROM pcp_itens WHERE pedido = $1 ${itemIds ? 'AND id = ANY($2::bigint[])' : ''}`,
    itemIds ? [pedido, itemIds] : [pedido]);
  const atual = rows.map((r) => r.d);
  const nova = novaData === null || novaData === '' ? null : String(novaData).slice(0, 10);
  if (atual.length === 1 && atual[0] === nova) return;
  throw new HttpError(409, `A data de entrega do pedido ${pedido} é do Comercial — mude pelo botão "Alterar data de entrega" (com a justificativa; ela vai para o histórico do pedido).`);
}

// POST /api/pcp/pedido/entrega — { pedido, data: 'YYYY-MM-DD', motivo, data_atual? } — ALTERA A DATA DE ENTREGA com
// justificativa. Pedido do Comercial: grava no Comercial (PATCH /pedidos/:id/entrega, chave do PCP) e só
// então nos itens; manual/legado: só aqui. (entrega-sync.js)
r.post(
  '/pedido/entrega',
  requireCsrf,
  requirePerm('pedido', 'editar'),
  ah(async (req, res) => {
    const d = req.body || {};
    const u = req.session.user || {};
    const r2 = await alterarEntregaDoPedido(d.pedido, { data: d.data, motivo: d.motivo, dataAtual: d.data_atual }, { id: u.id, nome: u.full_name || u.username });
    res.json({ ok: true, ...r2 });
  })
);

// PUT /api/pcp/pedido?pedido=NNN — aplica mudanças a TODOS os itens do pedido.
// Campos comuns só alteram o que for enviado. `acao` muda o status de TODAS as
// peças de uma vez: 'concluir' (baixa) ou 'reabrir'.
r.put(
  '/pedido',
  requireCsrf,
  requirePerm('pedido', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.query.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
    const d = req.body || {};
    validarItem(d, true);
    const acao = d.acao;
    if (acao && !['concluir', 'reabrir'].includes(acao)) throw new HttpError(422, 'Ação inválida');
    if (acao === 'concluir' && d.conclusao && !DATE_RE.test(d.conclusao))
      throw new HttpError(422, 'Data de conclusão inválida (use YYYY-MM-DD)');
    await recusarDataLivre(pedido, null, d.data_cliente);

    const n = await emTransacao(async (exec) => {
      await assertStatus(exec, d.status_id);
      await assertTipo(exec, d.tipo);
      const { rows: itens } = await exec('SELECT id FROM pcp_itens WHERE pedido = $1', [pedido]);
      if (!itens.length) throw new HttpError(404, `Pedido ${pedido} não encontrado`);

      await exec(
        `UPDATE pcp_itens SET
           data_cliente  = CASE WHEN $3 THEN NULL ELSE COALESCE($2, data_cliente)  END,
           chegada_pcp   = CASE WHEN $5 THEN NULL ELSE COALESCE($4, chegada_pcp)   END,
           prev_producao = CASE WHEN $7 THEN NULL ELSE COALESCE($6, prev_producao) END,
           tipo          = COALESCE($8, tipo),
           motivo_atraso = COALESCE($9, motivo_atraso),
           observacoes   = COALESCE($10, observacoes),
           especial      = COALESCE($11, especial),
           status_id     = CASE WHEN $12 THEN NULL ELSE COALESCE($13::bigint, status_id) END,
           prioridade    = COALESCE($14::smallint, prioridade),
           updated_at    = now()
         WHERE pedido = $1`,
        [
          pedido,
          orNull(d.data_cliente), d.data_cliente === null,
          orNull(d.chegada_pcp), d.chegada_pcp === null,
          orNull(d.prev_producao), d.prev_producao === null,
          orNull(d.tipo),
          d.motivo_atraso !== undefined ? d.motivo_atraso : null,
          d.observacoes !== undefined ? d.observacoes : null,
          typeof d.especial === 'boolean' ? d.especial : null,
          d.status_id === null,
          d.status_id != null && d.status_id !== '' ? Number(d.status_id) : null,
          d.prioridade != null && d.prioridade !== '' ? Number(d.prioridade) : null, // P2
        ]
      );

      if (acao === 'concluir') {
        await exec(
          `UPDATE pcp_pecas SET conclusao = COALESCE($2::date, CURRENT_DATE), concluida_por = $3, updated_at = now()
           WHERE conclusao IS NULL AND item_id IN (SELECT id FROM pcp_itens WHERE pedido = $1)`,
          [pedido, orNull(d.conclusao), req.session.user.id]
        );
      } else if (acao === 'reabrir') {
        await exec(
          `UPDATE pcp_pecas SET conclusao = NULL, concluida_por = NULL, updated_at = now()
           WHERE item_id IN (SELECT id FROM pcp_itens WHERE pedido = $1)`,
          [pedido]
        );
      }
      for (const it of itens) await sincronizarConclusaoItem(exec, it.id);
      return itens.length;
    });

    await audit(req.session.user.id, 'pcp', acao ? `pedido.${acao}` : 'pedido.update', { entityType: 'pcp_pedido' });
    const { rows } = await q(`${SELECT_ITEM} WHERE i.pedido = $1 ORDER BY i.id`, [pedido]);
    res.json({ ok: true, pedido, count: n, itens: rows });
  })
);

// DELETE /api/pcp/pedido?pedido=NNN — exclui o pedido inteiro
r.delete(
  '/pedido',
  requireCsrf,
  requirePerm('pedido', 'editar'),
  ah(async (req, res) => {
    const pedido = String(req.query.pedido || '').trim();
    if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
    const result = await q('DELETE FROM pcp_itens WHERE pedido = $1', [pedido]);
    if (result.rowCount === 0) throw new HttpError(404, `Pedido ${pedido} não encontrado`);
    // limpa o que não cai em cascata: infos do Comercial e pendências do ciclo
    // (senão o agendador re-tentaria avançar no Comercial um pedido excluído)
    await q('DELETE FROM pcp_pedido_info WHERE pedido = $1', [pedido]);
    await q('DELETE FROM pcp_ciclo_pendencias WHERE pedido = $1', [pedido]);
    // outbox do Compras: pendência de peça excluída baixaria estoque de pedido que não existe mais
    await q(`DELETE FROM pcp_compras_pendencias WHERE tipo = 'saida' AND payload->>'pedido' = $1`, [pedido]).catch(() => {});
    // estoque de tecido: a reserva dos rolos é por texto do pedido (sem cascata) — solta os metros
    await soltarReservasDoPedido(pedido).catch((e) => console.warn(`[pedido.delete] reservas de tecido do ${pedido} não soltas: ${e.message}`));
    await audit(req.session.user.id, 'pcp', 'pedido.delete', { entityType: 'pcp_pedido' });
    res.json({ ok: true, count: result.rowCount });
  })
);

// ─── Bipagem por setor (início / fim) ────────────────────────────────────────
// Cada setor bipa sua parte da peça: 'início' assume o status do setor (após as
// dependências do roteiro estarem 'fim'); o 'fim' do setor cujo status é "final"
// dá baixa na peça.

// Etapas registradas (progresso) de uma peça
async function progressoPeca(pecaId, exec = q) {
  const { rows } = await exec(
    `SELECT s.id AS setor_id, s.nome AS setor_nome, s.cor, st.final AS final,
            to_char(pe.inicio, 'YYYY-MM-DD HH24:MI') AS inicio,
            to_char(pe.fim,    'YYYY-MM-DD HH24:MI') AS fim
     FROM pcp_peca_etapas pe
     JOIN pcp_setores s ON s.id = pe.setor_id
     LEFT JOIN pcp_status st ON st.id = s.status_id
     WHERE pe.peca_id = $1 ORDER BY s.ordem, s.nome`,
    [pecaId]
  );
  return rows.map((r) => ({ ...r, setor_id: Number(r.setor_id) }));
}

r.post(
  '/bip',
  requireCsrf,
  requirePerm('bipagem', 'editar'),
  ah(async (req, res) => {
    const codigo = String(req.body?.codigo || '').trim();
    const setorId = Number(req.body?.setor_id || 0);
    const evento = req.body?.evento === 'fim' ? 'fim' : 'inicio';
    if (!codigo) throw new HttpError(422, 'Código é obrigatório');
    if (!setorId) throw new HttpError(422, 'Selecione o setor');

    const { rows } = await q(
      `SELECT pp.id, pp.item_id, pp.numero, to_char(pp.conclusao, 'YYYY-MM-DD') AS conclusao,
              i.produto_id, i.pedido, i.produto_sku
       FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE pp.cod_barras = $1`,
      [codigo]
    );
    const peca = rows[0];
    if (!peca) return res.json({ acao: 'desconhecido' });

    let primeiraBipagem = false; // P3: 1ª bipagem da peça → baixa de materiais no Compras
    const out = await emTransacao(async (exec) => {
      // roteiro do produto (se houver)
      let roteiro = [];
      if (peca.produto_id) {
        const { rows: pr } = await exec('SELECT roteiro FROM pcp_produtos WHERE id = $1', [peca.produto_id]);
        roteiro = pr[0]?.roteiro || [];
      } else if (semEstruturaLocal(peca.produto_sku)) {
        // P0 do planejamento — peça de linha SEM estrutura local (cortina, fixa,
        // celular, vertical, toldo): roteiro do cadastro por LINHA
        // (pcp_config.roteiro_linhas: nomes de setor em ordem → ids, sequencial).
        roteiro = await roteiroDaLinha(exec, linhaDoSku(peca.produto_sku));
      }
      const noRoteiro = roteiro.find((x) => Number(x.setor_id) === setorId);
      if (roteiro.length && !noRoteiro)
        throw new HttpError(422, 'Este setor não faz parte do roteiro deste produto.');

      // dados do setor
      const { rows: ss } = await exec(
        `SELECT s.id, s.nome, s.status_id, st.final
         FROM pcp_setores s LEFT JOIN pcp_status st ON st.id = s.status_id WHERE s.id = $1`,
        [setorId]
      );
      const setor = ss[0];
      if (!setor) throw new HttpError(404, 'Setor não encontrado');

      // etapas já registradas desta peça
      const { rows: regs } = await exec(
        'SELECT setor_id, inicio, fim FROM pcp_peca_etapas WHERE peca_id = $1',
        [peca.id]
      );
      const reg = {};
      regs.forEach((rr) => (reg[Number(rr.setor_id)] = rr));

      if (evento === 'inicio') {
        primeiraBipagem = !regs.some((rr) => rr.inicio);
        const dep = (noRoteiro?.depende_de || []).map(Number);
        const pendentes = dep.filter((d) => !reg[d] || !reg[d].fim);
        if (pendentes.length) {
          const { rows: nm } = await exec('SELECT nome FROM pcp_setores WHERE id = ANY($1::bigint[])', [pendentes]);
          throw new HttpError(409, `Aguardando concluir antes: ${nm.map((x) => x.nome).join(', ')}`);
        }
        await exec(
          `INSERT INTO pcp_peca_etapas (peca_id, setor_id, inicio, inicio_por)
           VALUES ($1,$2,now(),$3)
           ON CONFLICT (peca_id, setor_id)
             DO UPDATE SET inicio = COALESCE(pcp_peca_etapas.inicio, now()),
                           inicio_por = COALESCE(pcp_peca_etapas.inicio_por, $3)`,
          [peca.id, setorId, req.session.user.id]
        );
        if (setor.status_id)
          await exec('UPDATE pcp_itens SET status_id = $2, updated_at = now() WHERE id = $1', [peca.item_id, setor.status_id]);
        return { acao: 'inicio', setor_nome: setor.nome };
      }

      // evento === 'fim'
      if (!reg[setorId] || !reg[setorId].inicio)
        throw new HttpError(422, `Bipe o INÍCIO de ${setor.nome} antes do FIM.`);
      if (reg[setorId].fim) return { acao: 'jafoi', setor_nome: setor.nome };

      await exec('UPDATE pcp_peca_etapas SET fim = now(), fim_por = $3 WHERE peca_id = $1 AND setor_id = $2', [
        peca.id, setorId, req.session.user.id,
      ]);
      if (setor.status_id)
        await exec('UPDATE pcp_itens SET status_id = $2, updated_at = now() WHERE id = $1', [peca.item_id, setor.status_id]);

      let acao = 'fim';
      if (setor.final && !peca.conclusao) {
        await exec('UPDATE pcp_pecas SET conclusao = CURRENT_DATE, concluida_por = $2, updated_at = now() WHERE id = $1', [
          peca.id, req.session.user.id,
        ]);
        await sincronizarConclusaoItem(exec, peca.item_id);
        acao = 'baixa';
      }
      return { acao, setor_nome: setor.nome };
    });

    if (out.acao !== 'jafoi')
      await audit(req.session.user.id, 'pcp', 'bip.' + out.acao, { entityType: 'pcp_peca', entityId: Number(peca.id) });

    // P3 do planejamento — a 1ª BIPAGEM da peça baixa os materiais dela no estoque do
    // Compras (idempotente por peça; falha vira pendência re-tentável; nunca atrasa o bip)
    if (out.acao === 'inicio' && primeiraBipagem) baixarMateriaisDasPecas([peca.id], req.session.user.full_name);

    // Ciclo do pedido (Fase C) — avanço automático do estado federado, sem
    // atrasar a resposta da bipagem: 1º início → EM_PRODUCAO; última baixa
    // do pedido → EMBALADO (`bipagem-efeitos.js`).
    if (out.acao === 'inicio') avancarCicloDoPedido(peca.pedido, { comecou: true, quem: req.session.user.full_name });
    else if (out.acao === 'baixa') avancarCicloDoPedido(peca.pedido, { concluiu: true, quem: req.session.user.full_name });
    res.json({
      acao: out.acao,
      setor_nome: out.setor_nome,
      item: await fmtItem(peca.item_id),
      peca_numero: Number(peca.numero),
      etapas: await progressoPeca(peca.id),
    });
  })
);

// Entrada no PCP: vincula a etiqueta à PRÓXIMA peça livre (sem etiqueta e sem
// baixa) do pedido informado e registra a chegada do item, se ainda não houver.
r.post(
  '/bip/vincular',
  requireCsrf,
  ah(async (req, res) => {
    const codigo = String(req.body?.codigo || '').trim();
    const pedido = String(req.body?.pedido || '').trim();
    if (!codigo || !pedido) throw new HttpError(422, 'Código e pedido são obrigatórios');

    const { rows: existente } = await q(
      `SELECT pp.numero, i.pedido, i.produto FROM pcp_pecas pp
       JOIN pcp_itens i ON i.id = pp.item_id WHERE pp.cod_barras = $1`,
      [codigo]
    );
    if (existente[0])
      throw new HttpError(409,
        `Etiqueta já vinculada à peça ${existente[0].numero} do pedido ${existente[0].pedido} (${existente[0].produto}). Desvincule antes de reutilizar.`);

    const out = await emTransacao(async (exec) => {
      const { rows: livres } = await exec(
        `SELECT pp.id, pp.item_id, pp.numero FROM pcp_pecas pp
         JOIN pcp_itens i ON i.id = pp.item_id
         WHERE i.pedido = $1 AND pp.cod_barras IS NULL AND pp.conclusao IS NULL
         ORDER BY pp.item_id, pp.numero
         LIMIT 1 FOR UPDATE OF pp`,
        [pedido]
      );
      const livre = livres[0];
      if (!livre) {
        const { rows: tem } = await exec('SELECT 1 FROM pcp_itens WHERE pedido = $1 LIMIT 1', [pedido]);
        throw new HttpError(tem[0] ? 409 : 404,
          tem[0]
            ? `Todas as peças em aberto do pedido ${pedido} já têm etiqueta vinculada.`
            : `Pedido ${pedido} não encontrado.`);
      }
      await exec(
        'UPDATE pcp_pecas SET cod_barras = $2, vinculada_em = now(), updated_at = now() WHERE id = $1',
        [livre.id, codigo]
      );
      await exec(
        'UPDATE pcp_itens SET chegada_pcp = COALESCE(chegada_pcp, CURRENT_DATE), updated_at = now() WHERE id = $1',
        [livre.item_id]
      );
      const { rows: prog } = await exec(
        `SELECT COUNT(*) FILTER (WHERE pp.cod_barras IS NOT NULL)::int AS vinculadas,
                COUNT(*)::int AS total
         FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1`,
        [pedido]
      );
      return { pecaId: Number(livre.id), itemId: livre.item_id, numero: Number(livre.numero), progresso: prog[0] };
    });

    await audit(req.session.user.id, 'pcp', 'bip.vincular', { entityType: 'pcp_peca', entityId: out.pecaId });
    res.json({
      acao: 'vinculada',
      item: await fmtItem(out.itemId),
      peca_numero: out.numero,
      progresso: out.progresso,
    });
  })
);

// Ajustes por peça: desvincular etiqueta, baixa manual, reabrir.
//   { cod_barras: null }            -> desvincula a etiqueta
//   { conclusao: 'YYYY-MM-DD' }     -> baixa manual
//   { conclusao: null }             -> reabre a peça
r.put(
  '/pecas',
  requireCsrf,
  requirePerm('fila', 'editar'),
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const d = req.body || {};
    if (d.conclusao != null && !DATE_RE.test(d.conclusao))
      throw new HttpError(422, 'Data de conclusão inválida (use YYYY-MM-DD)');
    if (d.cod_barras !== undefined && d.cod_barras !== null && !String(d.cod_barras).trim())
      throw new HttpError(422, 'Código de barras não pode ser vazio (use null para desvincular)');

    const itemId = await emTransacao(async (exec) => {
      const { rows } = await exec('SELECT item_id FROM pcp_pecas WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) throw new HttpError(404, 'Peça não encontrada');
      if (d.cod_barras !== undefined) {
        const novo = d.cod_barras === null ? null : String(d.cod_barras).trim();
        if (novo) {
          const { rows: dup } = await exec(
            'SELECT 1 FROM pcp_pecas WHERE cod_barras = $1 AND id <> $2', [novo, id]);
          if (dup[0]) throw new HttpError(409, 'Esta etiqueta já está vinculada a outra peça.');
        }
        await exec(
          `UPDATE pcp_pecas SET cod_barras = $2::varchar,
                  vinculada_em = CASE WHEN $2::varchar IS NULL THEN NULL ELSE now() END,
                  updated_at = now()
           WHERE id = $1`,
          [id, novo]
        );
      }
      if (d.conclusao !== undefined) {
        await exec(
          `UPDATE pcp_pecas SET conclusao = $2::date,
                  concluida_por = CASE WHEN $2::date IS NULL THEN NULL ELSE $3::bigint END,
                  updated_at = now()
           WHERE id = $1`,
          [id, d.conclusao, req.session.user.id]
        );
      }
      // Medidas da peça (alimentam o cálculo de cortes): largura, altura, extras
      if (d.largura !== undefined || d.altura !== undefined || d.medidas !== undefined) {
        await exec(
          `UPDATE pcp_pecas SET
             largura = COALESCE($2, largura),
             altura  = COALESCE($3, altura),
             medidas = COALESCE($4::jsonb, medidas),
             updated_at = now()
           WHERE id = $1`,
          [
            id,
            d.largura != null && d.largura !== '' ? Number(d.largura) : null,
            d.altura != null && d.altura !== '' ? Number(d.altura) : null,
            d.medidas !== undefined && d.medidas !== null ? JSON.stringify(d.medidas) : null,
          ]
        );
      }
      await sincronizarConclusaoItem(exec, rows[0].item_id);
      return rows[0].item_id;
    });

    await audit(req.session.user.id, 'pcp', 'peca.update', { entityType: 'pcp_peca', entityId: id });
    res.json({ ok: true, item: await fmtItem(itemId) });
  })
);

// ─── Estrutura do produto (catálogo oficial) ─────────────────────────────────

r.get(
  '/estrutura',
  ah(async (req, res) => {
    const { rows } = await q(
      `SELECT id, chave, nome, familia, tubo, unidade, cortes, componentes,
              calculo_extra_fonte, roteiro, produto_sku, variantes_nucleo, ativo, updated_at::text AS versao
       FROM pcp_produtos WHERE ativo = TRUE ORDER BY familia, nome`
    );
    res.json({ data: rows });
  })
);

// as variantes do plano de corte do Núcleo (para o editor dizer a que variante a Estrutura corresponde)
r.get('/estrutura/variantes-nucleo', ah(async (req, res) => {
  res.json({ data: await buscarVariantesCorte() });
}));

// OS MATERIAIS DE TODAS AS ESTRUTURAS, por nome: o que é de PRODUÇÃO e o que é de INSTALAÇÃO (componentes) e de
// que perfil sai cada corte de barra — para rever o cadastro de uma vez, sem abrir estrutura por estrutura.
// 08/12/2026 — + as SUGESTÕES de nomes parecidos (a mesma peça escrita de jeitos diferentes), RENOMEAR em massa com
// PRÉVIA (Estruturas que mudam, conflitos e o aviso quando a barra passa a ser a de outro corte de nome diferente) e
// o HISTÓRICO com DESFAZER (pcp_estrutura_mudancas).
const CHAVE_DISTINTOS = 'materiais_distintos';
const tx = (v) => String(v == null ? '' : v).trim();
/** os pares "não são a mesma peça": [{ tipo, a, b }] com os nomes como o PCP os viu (lê também o formato de chaves) */
function lerDistintos(valor) {
  let v; try { v = valor ? JSON.parse(valor) : []; } catch { v = []; }
  const lista = []; const vistos = new Set();
  for (const x of Array.isArray(v) ? v : []) {
    let par = null;
    if (x && typeof x === 'object' && ['perfil', 'componente'].includes(x.tipo) && tx(x.a) && tx(x.b)) par = { tipo: x.tipo, a: tx(x.a), b: tx(x.b) };
    else if (typeof x === 'string') { const [tipo, pa, pb] = x.split('|'); if (['perfil', 'componente'].includes(tipo) && tx(pa) && tx(pb)) par = { tipo, a: tx(pa), b: tx(pb) }; }
    if (!par) continue;
    const k = chaveDoParDistinto(par.tipo, par.a, par.b);
    if (vistos.has(k)) continue;
    vistos.add(k); lista.push(par);
  }
  return lista;
}
async function paresDistintos(exec = q) {
  const { rows } = await exec('SELECT valor FROM pcp_config WHERE chave = $1', [CHAVE_DISTINTOS]);
  const lista = lerDistintos(rows[0] && rows[0].valor);
  return { lista, chaves: new Set(lista.map((x) => chaveDoParDistinto(x.tipo, x.a, x.b))) };
}
/** as sugestões de nomes parecidos, com o que a tela marca para juntar a cada nome escolhido (`marcados[final]`) */
function sugestoesDeMateriais(mat, distintos) {
  const comMarcados = (grupos) => grupos.map((g) => ({ ...g, marcados: g.nomes.map((_, f) => [...marcadosParaJuntar(g, f)]) }));
  return {
    // `perfil` = de que barra o corte sai hoje ('' + `perfil_varios` quando difere entre as Estruturas): juntar leva o
    // material do nome escolhido junto
    perfis: comMarcados(gruposDeNomesParecidos(mat.perfis.map((x) => ({ nome: x.corte, estruturas: x.estruturas, onde: x.onde, perfil: x.perfil, perfil_varios: x.perfil_varios })), 'perfil', distintos)),
    componentes: comMarcados(gruposDeNomesParecidos(mat.componentes.map((x) => ({ nome: x.nome, estruturas: x.estruturas, onde: x.onde })), 'componente', distintos)),
  };
}
async function materiaisParaATela(exec = q) {
  const [estruturas, cfg, distintos] = await Promise.all([estruturasDoPcp(), carregarProducaoCfg(), paresDistintos(exec)]);
  const mat = materiaisDasEstruturas(estruturas, cfg.instalacao_palavras);
  // o selo "sai de outra barra" pela MESMA comparação do lote (chaveMaterial: sem acento, espaços juntos)
  for (const x of mat.perfis) x.sai_de_outra = !!(x.perfil && chaveMaterial(x.perfil) !== chaveMaterial(x.corte));
  return { ...mat, palavras: cfg.instalacao_palavras, sugestoes: sugestoesDeMateriais(mat, distintos.chaves), distintos: distintos.lista };
}
/** o contexto das prévias: palavras do destino automático, palavras "sem cor" e os pares já confirmados */
async function contextoDaPrevia(exec = q) {
  const [cfg, confirmados] = await Promise.all([carregarProducaoCfg(), barrasConfirmadas(exec)]);
  return { palavras: cfg.instalacao_palavras, semCor: cfg.barras_sem_cor_palavras, confirmados };
}
/** a "impressão digital" da prévia: o que muda (antes → depois), os avisos e os conflitos — o PUT confere que é a mesma */
const hashDaPrevia = (p) => createHash('sha1').update(JSON.stringify([p.mudancas.map((x) => [x.id, x.campo, x.antes, x.depois]), p.avisos, p.conflitos.map((c) => [c.id, c.motivo])])).digest('hex').slice(0, 20);
/** os pedidos ainda na fila cujo plano EMITIDO usa um dos nomes antigos — eles só mudam se forem reemitidos */
async function planosQueUsamOsNomes(mudancas) {
  const perf = new Set(mudancas.filter((m) => m.tipo === 'perfil').map((m) => chaveMaterial(m.nome)));
  const comp = new Set(mudancas.filter((m) => m.tipo === 'componente').map((m) => chaveMaterial(m.nome)));
  if (!perf.size && !comp.size) return [];
  const { rows } = await q(`SELECT DISTINCT ON (e.pedido) e.pedido, e.versao, e.plano->'perfis' AS perfis, e.plano->'separacao' AS separacao, e.plano->'pecas' AS pecas
    FROM pcp_producao_emissoes e
    WHERE e.pedido IN (SELECT DISTINCT pedido FROM pcp_itens WHERE conclusao IS NULL AND btrim(COALESCE(pedido, '')) <> '')
    ORDER BY e.pedido, e.versao DESC`);
  const usa = (r) => (Array.isArray(r.perfis) ? r.perfis : []).some((x) => perf.has(chaveMaterial(String(x && x.perfil || '').split(' — ')[0]))
      || (Array.isArray(x && x.de) && x.de.some((y) => perf.has(chaveMaterial(y && y.corte)))))
    // o plano emitido antes do "sai de" (2026.12.09a) não diz de que corte a barra sai: os cortes das PEÇAS dizem
    || (perf.size > 0 && (Array.isArray(r.pecas) ? r.pecas : []).some((pc) => (Array.isArray(pc && pc.cortes) ? pc.cortes : []).some((c) => perf.has(chaveMaterial(nomeEVezes(c && c.comp).nome)))))
    || ['producao', 'instalacao'].some((d) => ((r.separacao && r.separacao[d]) || []).some((x) => comp.has(chaveMaterial(x && x.nome))));
  const planos = rows.filter(usa).map((r) => ({ pedido: r.pedido, versao: Number(r.versao) }));
  if (!planos.length) return planos;
  // o CONSUMO já apontado nesses pedidos com o nome antigo: na reemissão ele passa para o nome novo (renomear)
  const { rows: aps } = await q('SELECT pedido, etapa, chave FROM pcp_consumo_real WHERE pedido = ANY($1::text[])', [planos.map((x) => x.pedido)]);
  for (const pl of planos) {
    pl.apontamentos = aps.filter((a) => a.pedido === pl.pedido && chaveRenomeada(a.etapa, a.chave, mudancas) !== a.chave).length;
  }
  return planos;
}
async function previaDasMudancas(mudancas) {
  const [estruturas, ctx] = await Promise.all([estruturasDoPcp(), contextoDaPrevia()]);
  const p = previaDoConjunto(estruturas, mudancas, ctx);
  const planos = p.mudancas.length ? await planosQueUsamOsNomes(mudancas) : [];
  if (planos.length) {
    p.info.push(`O plano já EMITIDO de ${planos.map((x) => `${x.pedido} (versão ${x.versao})`).join(', ')} usa ${mudancas.length > 1 ? 'esses nomes' : `«${mudancas[0].nome}»`}: ele não muda sozinho — depois de confirmar, reemita o plano (Visão geral do lote) para valer.`);
    const comAp = planos.filter((x) => x.apontamentos);
    if (comAp.length && mudancas.some((m) => m.novo_nome !== undefined)) p.info.push(`${comAp.map((x) => x.pedido).join(', ')}: o consumo já apontado com o nome antigo passa para o nome novo na reemissão (Planejado × consumido).`);
  }
  return {
    texto: mudancas.map((m) => textoDaMudanca(m)).join(' · '),
    passos: p.passos,
    estruturas: [...new Map(p.mudancas.map((x) => [x.id, { id: x.id, nome: x.nome }])).values()],
    conflitos: p.conflitos, avisos: p.avisos, info: p.info, planos, hash: hashDaPrevia(p),
  };
}
const corpoDasMudancas = (body) => { try { return validarMudancasEmMassa(body); } catch (e) { throw new HttpError(422, e.message); } };

r.get('/estrutura/materiais', requirePerm('estrutura', 'ver'), ah(async (req, res) => {
  res.json(await materiaisParaATela());
}));
// a PRÉVIA de uma mudança (ou de um conjunto — { mudancas: [...] }): nada é gravado
r.post('/estrutura/materiais/previa', requireCsrf, requirePerm('estrutura', 'editar'), ah(async (req, res) => {
  const mudancas = corpoDasMudancas(req.body);
  res.json({ ok: true, mudancas, ...(await previaDasMudancas(mudancas)) });
}));
// GRAVAR: o conjunto inteiro numa transação (tudo ou nada) e UM registro no histórico (desfaz-se junto). A prévia é
// refeita aqui, sobre o cadastro travado: conflito = 409 (nada muda); ATENÇÃO sem `confirmar_atencao` = 422 (a tela
// anterior a esta versão gravava sem prévia — foi assim que o engano de 08/12 aconteceu); `hash` diferente do da prévia
// que a tela mostrou = 409 `cadastro_mudou` (alguém mudou as Estruturas no meio — veja a prévia de novo).
r.put(
  '/estrutura/materiais',
  requireCsrf,
  requirePerm('estrutura', 'editar'),
  ah(async (req, res) => {
    const mudancas = corpoDasMudancas(req.body);
    const confirmar = req.body && req.body.confirmar_atencao === true;
    const hashVisto = req.body && typeof req.body.hash === 'string' ? req.body.hash : null;
    const client = await pool.connect();
    let mudadas = 0; let mudancaId = null; let novasDePara = [];
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT id, nome, ativo, cortes, componentes FROM pcp_produtos WHERE ativo = TRUE ORDER BY id FOR UPDATE');
      const ctx = await contextoDaPrevia((sql, ps) => client.query(sql, ps));
      const previa = previaDoConjunto(rows, mudancas, ctx);
      const resumo = mudancas.map((m) => textoDaMudanca(m)).join(' · ');
      if (previa.conflitos.length) {
        const e = new HttpError(409, `Não dá para ${resumo.replace(/(^|· )(Corte|Componente): /g, '$1')}: ${previa.conflitos.map((x) => `«${x.nome}» ${x.motivo}`).join('; ')}. Nada foi mudado.`);
        e.codigo = 'conflito_de_nome'; e.dados = { conflitos: previa.conflitos };
        throw e;
      }
      if (hashVisto && hashVisto !== hashDaPrevia(previa)) {
        const e = new HttpError(409, 'As Estruturas mudaram depois da prévia (outra pessoa ou outra tela gravou). Nada foi mudado — veja a prévia de novo.');
        e.codigo = 'cadastro_mudou';
        throw e;
      }
      if (previa.avisos.length && !confirmar) {
        const e = new HttpError(422, `Confira antes de gravar: ${previa.avisos.join(' ')} Nada foi mudado.`);
        e.codigo = 'atencao_nao_confirmada'; e.dados = { avisos: previa.avisos };
        throw e;
      }
      for (const x of previa.mudancas) {
        await client.query(`UPDATE pcp_produtos SET ${x.campo === 'componentes' ? 'componentes' : 'cortes'} = $2::jsonb, updated_at = now() WHERE id = $1`, [x.id, JSON.stringify(x.depois)]);
      }
      mudadas = new Set(previa.mudancas.map((x) => x.id)).size;
      if (previa.mudancas.length) {
        // o de-para do custo real acompanha o RENOMEAR (o nome novo é a mesma peça); o desfazer tira o que foi copiado
        if (mudancas.some((m) => m.novo_nome !== undefined)) {
          const { rows: cm } = await client.query("SELECT valor FROM pcp_config WHERE chave = 'custo_materiais' FOR UPDATE");
          let mapa = {}; try { mapa = cm[0] ? JSON.parse(cm[0].valor) || {} : {}; } catch { mapa = {}; }
          const dp = deParaDosRenomes(mapa, mudancas, chaveDoMapa);
          if (dp.novas.length) {
            novasDePara = dp.novas;
            await client.query(`INSERT INTO pcp_config (chave, valor) VALUES ('custo_materiais', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify(dp.mapa)]);
          }
        }
        const { rows: ins } = await client.query(
          `INSERT INTO pcp_estrutura_mudancas (tipo, nome, mudanca, resumo, estruturas, custo_novas, por, por_nome, confirmadas)
           VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb) RETURNING id`,
          [mudancas.every((m) => m.tipo === mudancas[0].tipo) ? mudancas[0].tipo : 'misto', String(mudancas[0].nome).slice(0, 160),
            JSON.stringify({ mudancas }), resumo,
            JSON.stringify(previa.mudancas.map((x) => ({ id: x.id, nome: x.nome, campo: x.campo, antes: x.antes, depois: x.depois }))),
            novasDePara.length ? JSON.stringify(novasDePara) : null, req.session.user.id, req.session.user.full_name || null,
            previa.confirmacoes.length && confirmar ? JSON.stringify(previa.confirmacoes) : null]);
        mudancaId = Number(ins[0].id);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    await audit(req.session.user.id, 'pcp', `estrutura.materiais.${mudancas[0].tipo}`, { entityType: 'pcp_estrutura_mudanca', entityId: mudancaId != null ? mudancaId : 0 });
    res.json({ ok: true, estruturas_alteradas: mudadas, mudanca_id: mudancaId, de_para_novo: novasDePara.map((x) => x.chave), ...(await materiaisParaATela()) });
  })
);
// "Não são a mesma peça": a sugestão some (pares guardados em pcp_config.materiais_distintos) — `remover` desfaz pares
r.put('/estrutura/materiais/distintos', requireCsrf, requirePerm('estrutura', 'editar'), ah(async (req, res) => {
  const tipo = req.body && req.body.tipo;
  if (!['perfil', 'componente'].includes(tipo)) throw new HttpError(422, 'Tipo inválido — use "perfil" ou "componente"');
  const nomes = Array.isArray(req.body && req.body.nomes) ? [...new Set(req.body.nomes.map((x) => tx(x)).filter(Boolean))] : [];
  const remover = Array.isArray(req.body && req.body.remover) ? req.body.remover : null;
  if (!remover && (nomes.length < 2 || nomes.length > 30)) throw new HttpError(422, 'Envie de 2 a 30 nomes');
  if (remover && (remover.length < 1 || remover.length > 200 || remover.some((p) => !Array.isArray(p) || p.length !== 2 || !tx(p[0]) || !tx(p[1])))) throw new HttpError(422, 'remover: lista de pares [nome, nome]');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT valor FROM pcp_config WHERE chave = $1 FOR UPDATE', [CHAVE_DISTINTOS]);
    let lista = lerDistintos(rows[0] && rows[0].valor);
    if (remover) {
      const fora = new Set(remover.map((p) => chaveDoParDistinto(tipo, p[0], p[1])));
      lista = lista.filter((x) => !(x.tipo === tipo && fora.has(chaveDoParDistinto(x.tipo, x.a, x.b))));
    } else {
      const tem = new Set(lista.map((x) => chaveDoParDistinto(x.tipo, x.a, x.b)));
      for (let i = 0; i < nomes.length; i += 1) {
        for (let j = i + 1; j < nomes.length; j += 1) {
          const k = chaveDoParDistinto(tipo, nomes[i], nomes[j]);
          if (!tem.has(k)) { tem.add(k); lista.push({ tipo, a: nomes[i], b: nomes[j] }); }
        }
      }
    }
    await client.query(`INSERT INTO pcp_config (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [CHAVE_DISTINTOS, JSON.stringify(lista.slice(-5000))]);
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
  await audit(req.session.user.id, 'pcp', remover ? 'estrutura.materiais.distintos.desfazer' : 'estrutura.materiais.distintos', { entityType: 'pcp_config', entityId: CHAVE_DISTINTOS });
  res.json({ ok: true, ...(await materiaisParaATela()) });
}));
// o HISTÓRICO das mudanças em massa (as mais novas primeiro)
r.get('/estrutura/materiais/historico', requirePerm('estrutura', 'ver'), ah(async (req, res) => {
  const { rows } = await q(`SELECT id, tipo, nome, resumo, por_nome, estruturas,
      to_char(created_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS quando,
      to_char(desfeita_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS desfeita_quando, desfeita_por_nome
    FROM pcp_estrutura_mudancas ORDER BY id DESC LIMIT 40`);
  res.json({ data: rows.map((x) => {
    const estrs = Array.isArray(x.estruturas) ? x.estruturas : [];
    const onde = [...new Set(estrs.map((e) => e.nome))];
    return {
      id: Number(x.id), tipo: x.tipo, nome: x.nome, resumo: x.resumo, por: x.por_nome || null, quando: x.quando,
      estruturas: onde.length, onde,
      desfeita: x.desfeita_quando ? { quando: x.desfeita_quando, por: x.desfeita_por_nome || null } : null,
    };
  }) });
}));
// DESFAZER: as Estruturas voltam como estavam — só as que ainda estão como a mudança deixou (senão 409, a não ser com
// `forcar`). A mudança MAIS NOVA do próprio histórico, em vigor, sobre as mesmas Estruturas NÃO se força: desfaz-se
// primeiro a mais nova (409 `mudanca_posterior`) — forçar por cima dela a apagava, e desfazê-la depois trazia de volta
// a antiga (revisão de 09/12/2026). Estrutura desativada também volta (pode voltar a ser usada).
r.post('/estrutura/materiais/historico/:id/desfazer', requireCsrf, requirePerm('estrutura', 'editar'), ah(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Mudança inválida');
  const forcar = req.body && req.body.forcar === true;
  const client = await pool.connect();
  let restauradas = 0; let sumiram = [];
  try {
    await client.query('BEGIN');
    // a mesma trava (e na mesma ordem) da gravação: as Estruturas ativas por id, antes do registro
    await client.query('SELECT id FROM pcp_produtos WHERE ativo = TRUE ORDER BY id FOR UPDATE');
    const { rows: [reg] } = await client.query('SELECT * FROM pcp_estrutura_mudancas WHERE id = $1 FOR UPDATE', [id]);
    if (!reg) throw new HttpError(404, 'Mudança não encontrada');
    if (reg.desfeita_em) { const e = new HttpError(409, 'Esta mudança já foi desfeita'); e.codigo = 'ja_desfeita'; throw e; }
    const { rows: depois } = await client.query('SELECT id, resumo, estruturas FROM pcp_estrutura_mudancas WHERE id > $1 AND desfeita_em IS NULL ORDER BY id DESC', [id]);
    const posteriores = mudancasPosteriores(reg, depois);
    if (posteriores.length) {
      const e = new HttpError(409, `Desfaça antes ${posteriores.length > 1 ? 'as mudanças mais novas' : 'a mudança mais nova'} que mexe${posteriores.length > 1 ? 'm' : ''} nas mesmas Estruturas: ${posteriores.map((x) => `«${x.resumo}» (${listaDeNomes(x.estruturas)})`).join('; ')}. Nada foi desfeito.`);
      e.codigo = 'mudanca_posterior'; e.dados = { posteriores };
      throw e;
    }
    const ids = (Array.isArray(reg.estruturas) ? reg.estruturas : []).map((e) => Number(e.id)).filter(Number.isInteger);
    const { rows: atuais } = ids.length
      ? await client.query('SELECT id, cortes, componentes FROM pcp_produtos WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [ids])
      : { rows: [] };
    const plano = planoDoDesfazer(reg, new Map(atuais.map((x) => [Number(x.id), x])), { forcar });
    if (plano.conflitos.length && !forcar) {
      const e = new HttpError(409, `${plano.conflitos.map((x) => `«${x.nome}» ${x.motivo}`).join('; ')} — desfazer apagaria o que foi editado depois nessas Estruturas. Nada foi desfeito.`);
      e.codigo = 'editado_depois'; e.dados = { conflitos: plano.conflitos };
      throw e;
    }
    for (const x of plano.restaurar) {
      await client.query(`UPDATE pcp_produtos SET ${x.campo === 'componentes' ? 'componentes' : 'cortes'} = $2::jsonb, updated_at = now() WHERE id = $1`, [x.id, JSON.stringify(x.valor)]);
    }
    restauradas = new Set(plano.restaurar.map((x) => x.id)).size; sumiram = plano.sumiram;
    // o de-para do custo real: tira o que esta mudança copiou (se ninguém escolheu outro código depois)
    if (Array.isArray(reg.custo_novas) && reg.custo_novas.length) {
      const { rows: cm } = await client.query("SELECT valor FROM pcp_config WHERE chave = 'custo_materiais' FOR UPDATE");
      let mapa = {}; try { mapa = cm[0] ? JSON.parse(cm[0].valor) || {} : {}; } catch { mapa = {}; }
      const dp = deParaDoDesfazer(mapa, reg.custo_novas);
      if (dp.tiradas.length) await client.query(`UPDATE pcp_config SET valor = $1 WHERE chave = 'custo_materiais'`, [JSON.stringify(dp.mapa)]);
    }
    await client.query('UPDATE pcp_estrutura_mudancas SET desfeita_em = now(), desfeita_por = $2, desfeita_por_nome = $3 WHERE id = $1', [id, req.session.user.id, req.session.user.full_name || null]);
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
  await audit(req.session.user.id, 'pcp', 'estrutura.materiais.desfazer', { entityType: 'pcp_estrutura_mudanca', entityId: id });
  res.json({ ok: true, estruturas_restauradas: restauradas, estruturas_que_nao_existem: sumiram.map((x) => x.nome), ...(await materiaisParaATela()) });
}));
const listaDeNomes = (xs) => `${xs.slice(0, 3).join(', ')}${xs.length > 3 ? ` e mais ${xs.length - 3}` : ''}`;

function validarProduto(d, partial = false) {
  if (!partial) {
    if (!d.nome || !String(d.nome).trim()) throw new HttpError(422, 'Nome é obrigatório');
    if (!d.familia || !String(d.familia).trim()) throw new HttpError(422, 'Família é obrigatória');
  }
  for (const f of ['cortes', 'componentes', 'roteiro']) {
    if (d[f] !== undefined && !Array.isArray(d[f]))
      throw new HttpError(422, `Campo ${f} deve ser uma lista`);
  }
  if (d.unidade && !['cm', 'm'].includes(d.unidade)) throw new HttpError(422, "Unidade deve ser 'cm' ou 'm'");
  if (d.variantes_nucleo !== undefined && d.variantes_nucleo !== null) {
    if (!Array.isArray(d.variantes_nucleo) || d.variantes_nucleo.some((v) => typeof v !== 'string' || !v.trim() || v.length > 64))
      throw new HttpError(422, 'variantes_nucleo deve ser uma lista de códigos de variante do Núcleo');
  }
  for (const c of (Array.isArray(d.componentes) ? d.componentes : [])) {
    if (c && c.destino !== undefined && !['producao', 'instalacao'].includes(c.destino))
      throw new HttpError(422, `Componente "${c.nome || ''}": destino deve ser "producao" ou "instalacao"`);
  }
  // 09/12/2026 — as fórmulas citam o corte pela CHAVE (a do nome, ou a gravada quando o corte foi renomeado em Materiais
  // das estruturas): duas linhas com a mesma chave fariam a fórmula — e o próprio corte — dar a medida do outro, calado
  const chaves = new Map();
  for (const c of (Array.isArray(d.cortes) ? d.cortes : [])) {
    if (!c || !String(c.nome || '').trim()) continue;
    const k = keyDe(c);
    if (!k) continue;
    if (chaves.has(k)) throw new HttpError(422, `Dois cortes com a mesma chave «${k}»: «${chaves.get(k)}» e «${c.nome}». A chave é o que as fórmulas citam — um deles foi renomeado e guarda a chave do nome antigo. Dê outro nome ao corte novo (ou use a chave nas fórmulas que o citam).`);
    chaves.set(k, c.nome);
  }
}
/** a lista de variantes como vai ao banco: sem repetição; lista vazia fica '[]' (decisão do PCP), nunca NULL */
const variantesParaOBanco = (v) => JSON.stringify([...new Set((v || []).map((x) => String(x).trim()).filter(Boolean))]);

const slug = (s) =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 64);

r.post(
  '/estrutura',
  requireCsrf,
  requirePerm('estrutura', 'editar'),
  ah(async (req, res) => {
    const d = req.body || {};
    validarProduto(d);
    const chave = d.chave ? slug(d.chave) : slug(d.nome);
    const { rows } = await q(
      `INSERT INTO pcp_produtos (chave, nome, familia, tubo, unidade, cortes, componentes, roteiro, produto_sku, variantes_nucleo)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10::jsonb)
       ON CONFLICT (chave) DO NOTHING
       RETURNING id`,
      [
        chave, String(d.nome).trim(), String(d.familia).trim().toUpperCase(),
        orNull(d.tubo), d.unidade || 'cm',
        JSON.stringify(d.cortes || []), JSON.stringify(d.componentes || []),
        JSON.stringify(d.roteiro || []),
        // F3/v2.29 — SKU canônico do Núcleo de Produtos (BOM/custo + seleção
        // de estrutura pelo SKU do pedido). Opcional; N estruturas → 1 SKU.
        d.produto_sku ? String(d.produto_sku).trim().slice(0, 64) : null,
        // a que variantes do plano de corte do Núcleo a Estrutura corresponde ('[]' = nenhuma, por decisão)
        variantesParaOBanco(d.variantes_nucleo),
      ]
    );
    if (!rows[0]) throw new HttpError(409, 'Já existe um produto com essa chave/nome');
    const id = Number(rows[0].id);
    await audit(req.session.user.id, 'pcp', 'produto.create', { entityType: 'pcp_produto', entityId: id });
    res.status(201).json({ id, chave });
  })
);

r.put(
  '/estrutura',
  requireCsrf,
  requirePerm('estrutura', 'editar'),
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const d = req.body || {};
    validarProduto(d, true);
    // 09/12/2026 — a tela manda a VERSÃO que leu (updated_at): se a Estrutura mudou depois (uma mudança em massa em
    // Materiais das estruturas, outra aba), gravar a cópia velha desfaria a mudança calada — 409 e nada é gravado.
    // Sem `versao` (tela anterior a esta versão) grava como antes.
    if (d.versao !== undefined && d.versao !== null) {
      const { rows: [atual] } = await q('SELECT updated_at::text AS versao FROM pcp_produtos WHERE id = $1 AND ativo = TRUE', [id]);
      if (!atual) throw new HttpError(404, 'Produto não encontrado');
      if (String(d.versao) !== atual.versao) {
        const e = new HttpError(409, 'Esta Estrutura foi alterada depois que você a abriu (por exemplo, por uma mudança em Materiais das estruturas, ou em outra aba). Nada foi gravado — feche, abra de novo e refaça a edição.');
        e.codigo = 'estrutura_mudou';
        throw e;
      }
    }
    const result = await q(
      `UPDATE pcp_produtos SET
         nome        = COALESCE($2, nome),
         familia     = COALESCE($3, familia),
         tubo        = CASE WHEN $8 THEN NULL ELSE COALESCE($4, tubo) END,
         unidade     = COALESCE($5, unidade),
         cortes      = COALESCE($6::jsonb, cortes),
         componentes = COALESCE($7::jsonb, componentes),
         roteiro     = COALESCE($9::jsonb, roteiro),
         produto_sku = CASE WHEN $11 THEN NULL ELSE COALESCE($10, produto_sku) END,
         variantes_nucleo = COALESCE($12::jsonb, variantes_nucleo),
         updated_at  = now()
       WHERE id = $1 AND ativo = TRUE AND ($13::text IS NULL OR updated_at::text = $13::text)`,
      [
        id, orNull(d.nome), d.familia ? String(d.familia).toUpperCase() : null,
        orNull(d.tubo), orNull(d.unidade),
        d.cortes !== undefined ? JSON.stringify(d.cortes) : null,
        d.componentes !== undefined ? JSON.stringify(d.componentes) : null,
        d.tubo === null,
        d.roteiro !== undefined ? JSON.stringify(d.roteiro) : null,
        // F3/v2.29 — SKU canônico do Núcleo ($10 valor, $11 = limpar)
        d.produto_sku ? String(d.produto_sku).trim().slice(0, 64) : null,
        d.produto_sku === null,
        // chave ausente no corpo (tela antiga em cache) preserva o gravado; lista vazia grava '[]'
        d.variantes_nucleo !== undefined && d.variantes_nucleo !== null ? variantesParaOBanco(d.variantes_nucleo) : null,
        d.versao !== undefined && d.versao !== null ? String(d.versao) : null,
      ]
    );
    if (result.rowCount === 0) {
      if (d.versao !== undefined && d.versao !== null) {
        const e = new HttpError(409, 'Esta Estrutura foi alterada enquanto você gravava. Nada foi gravado — feche, abra de novo e refaça a edição.');
        e.codigo = 'estrutura_mudou';
        throw e;
      }
      throw new HttpError(404, 'Produto não encontrado');
    }
    await audit(req.session.user.id, 'pcp', 'produto.update', { entityType: 'pcp_produto', entityId: id });
    res.json({ ok: true });
  })
);

// Exclusão lógica (itens antigos podem referenciar o produto)
r.delete(
  '/estrutura',
  requireCsrf,
  requirePerm('estrutura', 'editar'),
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const result = await q('UPDATE pcp_produtos SET ativo = FALSE, updated_at = now() WHERE id = $1 AND ativo = TRUE', [id]);
    if (result.rowCount === 0) throw new HttpError(404, 'Produto não encontrado');
    await audit(req.session.user.id, 'pcp', 'produto.delete', { entityType: 'pcp_produto', entityId: id });
    res.json({ ok: true });
  })
);

// ─── Status de produção (configuráveis pelo admin) ──────────────────────────

const COR_RE = /^#[0-9a-fA-F]{6}$/;

// GET é aberto a qualquer usuário autenticado (alimenta os seletores)
r.get(
  '/status',
  ah(async (req, res) => {
    const { rows } = await q(
      'SELECT id, nome, cor, ordem, final FROM pcp_status WHERE ativo = TRUE ORDER BY ordem, nome'
    );
    res.json({ data: rows });
  })
);

r.post(
  '/status',
  requireAdmin,
  requireCsrf,
  ah(async (req, res) => {
    const nome = String(req.body?.nome || '').trim();
    const cor = String(req.body?.cor || '#606060').trim();
    const ordem = Number.isFinite(Number(req.body?.ordem)) ? Number(req.body.ordem) : 0;
    if (!nome) throw new HttpError(422, 'Nome do status é obrigatório');
    if (nome.length > 40) throw new HttpError(422, 'Nome muito longo (máx. 40 caracteres)');
    if (!COR_RE.test(cor)) throw new HttpError(422, 'Cor inválida (use #RRGGBB)');
    const { rows } = await q(
      `INSERT INTO pcp_status (nome, cor, ordem) VALUES ($1, $2, $3)
       ON CONFLICT (nome) DO NOTHING RETURNING id`,
      [nome, cor, ordem]
    );
    if (!rows[0]) throw new HttpError(409, 'Já existe um status com esse nome');
    await audit(req.session.user.id, 'pcp', 'status.create', { entityType: 'pcp_status', entityId: Number(rows[0].id) });
    res.status(201).json({ id: Number(rows[0].id) });
  })
);

r.put(
  '/status',
  requireAdmin,
  requireCsrf,
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const d = req.body || {};
    if (d.cor != null && !COR_RE.test(String(d.cor))) throw new HttpError(422, 'Cor inválida (use #RRGGBB)');
    if (d.nome != null && (!String(d.nome).trim() || String(d.nome).length > 40))
      throw new HttpError(422, 'Nome inválido');
    let result;
    try {
      result = await q(
        `UPDATE pcp_status SET nome = COALESCE($2, nome), cor = COALESCE($3, cor),
                ordem = COALESCE($4, ordem), final = COALESCE($5, final)
         WHERE id = $1`,
        [
          id,
          d.nome != null ? String(d.nome).trim() : null,
          d.cor != null ? String(d.cor) : null,
          d.ordem != null && Number.isFinite(Number(d.ordem)) ? Number(d.ordem) : null,
          typeof d.final === 'boolean' ? d.final : null,
        ]
      );
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'Já existe um status com esse nome');
      throw e;
    }
    if (result.rowCount === 0) throw new HttpError(404, 'Status não encontrado');
    await audit(req.session.user.id, 'pcp', 'status.update', { entityType: 'pcp_status', entityId: id });
    res.json({ ok: true });
  })
);

r.delete(
  '/status',
  requireAdmin,
  requireCsrf,
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const { rows: uso } = await q('SELECT COUNT(*)::int AS c FROM pcp_itens WHERE status_id = $1', [id]);
    const result = await q('DELETE FROM pcp_status WHERE id = $1', [id]); // itens: ON DELETE SET NULL
    if (result.rowCount === 0) throw new HttpError(404, 'Status não encontrado');
    await audit(req.session.user.id, 'pcp', 'status.delete', { entityType: 'pcp_status', entityId: id });
    res.json({ ok: true, itens_afetados: uso[0].c });
  })
);

// ─── Tipos de entrada de pedido (configuráveis pelo admin) ──────────────────
// O item guarda o tipo como TEXTO (pcp_itens.tipo). Renomear um tipo reflete
// nos itens existentes; o tipo "padrão" é o pré-selecionado no novo pedido.

// GET é aberto a qualquer usuário autenticado (alimenta os seletores)
r.get(
  '/tipos',
  ah(async (req, res) => {
    const { rows } = await q(
      'SELECT id, nome, cor, ordem, padrao FROM pcp_tipos WHERE ativo = TRUE ORDER BY ordem, nome'
    );
    res.json({ data: rows });
  })
);

r.post(
  '/tipos',
  requirePerm('tipos', 'editar'),
  requireCsrf,
  ah(async (req, res) => {
    const nome = String(req.body?.nome || '').trim();
    const cor = String(req.body?.cor || '#3949AB').trim();
    const ordem = Number.isFinite(Number(req.body?.ordem)) ? Number(req.body.ordem) : 0;
    const padrao = req.body?.padrao === true;
    if (!nome) throw new HttpError(422, 'Nome do tipo é obrigatório');
    if (nome.length > 40) throw new HttpError(422, 'Nome muito longo (máx. 40 caracteres)');
    if (!COR_RE.test(cor)) throw new HttpError(422, 'Cor inválida (use #RRGGBB)');
    const id = await emTransacao(async (exec) => {
      const { rows } = await exec(
        `INSERT INTO pcp_tipos (nome, cor, ordem, padrao) VALUES ($1, $2, $3, $4)
         ON CONFLICT (nome) DO NOTHING RETURNING id`,
        [nome, cor, ordem, padrao]
      );
      if (!rows[0]) throw new HttpError(409, 'Já existe um tipo com esse nome');
      const novoId = Number(rows[0].id);
      if (padrao) await exec('UPDATE pcp_tipos SET padrao = FALSE WHERE id <> $1', [novoId]);
      return novoId;
    });
    await audit(req.session.user.id, 'pcp', 'tipo.create', { entityType: 'pcp_tipo', entityId: id });
    res.status(201).json({ id });
  })
);

r.put(
  '/tipos',
  requirePerm('tipos', 'editar'),
  requireCsrf,
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const d = req.body || {};
    if (d.cor != null && !COR_RE.test(String(d.cor))) throw new HttpError(422, 'Cor inválida (use #RRGGBB)');
    if (d.nome != null && (!String(d.nome).trim() || String(d.nome).length > 40))
      throw new HttpError(422, 'Nome inválido');
    await emTransacao(async (exec) => {
      const { rows: cur } = await exec('SELECT nome FROM pcp_tipos WHERE id = $1', [id]);
      if (!cur[0]) throw new HttpError(404, 'Tipo não encontrado');
      const novoNome = d.nome != null ? String(d.nome).trim() : null;
      let result;
      try {
        result = await exec(
          `UPDATE pcp_tipos SET nome = COALESCE($2, nome), cor = COALESCE($3, cor),
                  ordem = COALESCE($4, ordem), padrao = COALESCE($5, padrao)
           WHERE id = $1`,
          [
            id,
            novoNome,
            d.cor != null ? String(d.cor) : null,
            d.ordem != null && Number.isFinite(Number(d.ordem)) ? Number(d.ordem) : null,
            typeof d.padrao === 'boolean' ? d.padrao : null,
          ]
        );
      } catch (e) {
        if (e.code === '23505') throw new HttpError(409, 'Já existe um tipo com esse nome');
        throw e;
      }
      if (result.rowCount === 0) throw new HttpError(404, 'Tipo não encontrado');
      // Renomear reflete nos itens já cadastrados (tipo é armazenado como texto).
      if (novoNome && novoNome !== cur[0].nome)
        await exec('UPDATE pcp_itens SET tipo = $2, updated_at = now() WHERE tipo = $1', [cur[0].nome, novoNome]);
      if (d.padrao === true) await exec('UPDATE pcp_tipos SET padrao = FALSE WHERE id <> $1', [id]);
    });
    await audit(req.session.user.id, 'pcp', 'tipo.update', { entityType: 'pcp_tipo', entityId: id });
    res.json({ ok: true });
  })
);

r.delete(
  '/tipos',
  requirePerm('tipos', 'editar'),
  requireCsrf,
  ah(async (req, res) => {
    const id = Number(req.query.id || 0);
    if (!id) throw new HttpError(400, 'ID obrigatório');
    const { rows: cur } = await q('SELECT nome, padrao FROM pcp_tipos WHERE id = $1', [id]);
    if (!cur[0]) throw new HttpError(404, 'Tipo não encontrado');
    if (cur[0].padrao)
      throw new HttpError(422, 'Não é possível excluir o tipo padrão. Defina outro tipo como padrão antes.');
    const { rows: uso } = await q('SELECT COUNT(*)::int AS c FROM pcp_itens WHERE tipo = $1', [cur[0].nome]);
    await q('DELETE FROM pcp_tipos WHERE id = $1', [id]);
    await audit(req.session.user.id, 'pcp', 'tipo.delete', { entityType: 'pcp_tipo', entityId: id });
    res.json({ ok: true, itens_afetados: uso[0].c });
  })
);

export default r;
