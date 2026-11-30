// 30/11/2026 — DATA DE ENTREGA: alterar pelo PCP (com justificativa, pelo Comercial) e acompanhar as mudanças
// feitas no Comercial. A regra (pura) está em entrega.js; aqui o banco e o Comercial.
//
//   alterarEntregaDoPedido — a tela Editar Pedido manda { data, motivo }: a Fábrica pede ao Comercial
//     (PATCH /pedidos/:id/entrega, chave de serviço do PCP, com o nome de quem alterou) e SÓ ENTÃO grava a
//     data nos itens do pedido e em pcp_pedido_info. Comercial fora → nada muda (a tela diz por quê).
//   sincronizarDatasDeEntrega — a cada ENTREGA_SYNC_MS (padrão 15 min; 0 desliga) lê do Comercial os pedidos
//     que estão na produção e, onde a data mudou lá (gestão, vendedor antes da aprovação), atualiza os itens
//     que acompanham a data do pedido (entrega.js itensQueAcompanham). Fail-soft: Comercial fora = tenta na
//     próxima volta.
import { q, pool } from './db.js';
import { chamar, configurado } from './comercial-client.js';
import { audit } from './auth.js';
import { dataDoPedidoComercial, entregaPeloComercial, isoLocal, itensQueAcompanham, validarAlteracao, STATUS_NA_PRODUCAO } from './entrega.js';
import { HttpError } from './util.js';

const SEM_USUARIO = null;

/** transação (o mesmo padrão de routes/pcp.js — importar de lá faria um ciclo) */
async function emTransacao(fn) {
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

/** a linha de pcp_pedido_info do pedido (ou null) */
async function infoDoPedido(pedido) {
  const { rows } = await q(
    `SELECT pedido, comercial_id, prazo_dias, to_char(data_entrega, 'YYYY-MM-DD') AS data_entrega
       FROM pcp_pedido_info WHERE pedido = $1`, [pedido]);
  return rows[0] || null;
}

/**
 * Alteração pela tela (PCP). `usuario` = { id, nome }. Devolve { pedido, data, anterior, comercial }.
 */
export async function alterarEntregaDoPedido(pedido, { data, motivo }, usuario) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(400, 'Informe o pedido.');
  const erro = validarAlteracao({ data, motivo }, isoLocal(new Date()));
  if (erro) throw new HttpError(422, erro);
  const nova = String(data).slice(0, 10);
  const justificativa = String(motivo).trim().slice(0, 500);
  const { rows: itens } = await q(`SELECT id, to_char(data_cliente, 'YYYY-MM-DD') AS data_cliente FROM pcp_itens WHERE pedido = $1`, [codigo]);
  if (!itens.length) throw new HttpError(404, `Pedido ${codigo} não encontrado na fila`);
  const info = await infoDoPedido(codigo);
  let comercial = null;
  if (entregaPeloComercial(codigo, info)) {
    if (!configurado()) throw new HttpError(503, 'A integração com o Comercial não está configurada — a data de entrega deste pedido muda pelo Comercial.');
    // o Comercial é o dono da data: grava lá primeiro (com a justificativa e quem alterou); só então aqui
    comercial = await chamar('PATCH', `/pedidos/${encodeURIComponent(info.comercial_id)}/entrega`, {
      dataEntrega: nova,
      motivo: justificativa,
      usuario: String((usuario && usuario.nome) || 'PCP').slice(0, 160),
    });
  }
  const anterior = (info && info.data_entrega) || (itens.find((i) => i.data_cliente) || {}).data_cliente || null;
  await emTransacao(async (exec) => {
    // a alteração explícita vale para o pedido inteiro (todos os itens)
    await exec(`UPDATE pcp_itens SET data_cliente = $2::date, updated_at = now() WHERE pedido = $1`, [codigo, nova]);
    if (info) {
      await exec(
        `UPDATE pcp_pedido_info SET data_entrega = $2::date, prazo_dias = COALESCE($3, prazo_dias), updated_at = now() WHERE pedido = $1`,
        [codigo, nova, comercial && Number.isFinite(Number(comercial.prazoEntregaDias)) ? Number(comercial.prazoEntregaDias) : null],
      );
    }
  });
  // (a justificativa, o de → para e quem alterou ficam no HISTÓRICO do pedido no Comercial — o dono da data;
  // aqui o registro de quem fez a ação)
  await audit(usuario && usuario.id, 'pcp', 'pedido.entrega', { entityType: 'pcp_pedido', entityId: codigo });
  return { pedido: codigo, data: nova, anterior, pelo_comercial: Boolean(comercial), comercial: comercial ? { entregaPrometida: comercial.entregaPrometida || null, por: comercial.por || null } : null };
}

/**
 * Uma volta da sincronização. Devolve { lidos, atualizados: [{ pedido, de, para, itens }], erro? }.
 */
export async function sincronizarDatasDeEntrega() {
  if (!configurado()) return { lidos: 0, atualizados: [], desligado: true };
  const { rows: abertos } = await q(
    `SELECT pi.pedido, pi.comercial_id, to_char(pi.data_entrega, 'YYYY-MM-DD') AS data_entrega
       FROM pcp_pedido_info pi
      WHERE pi.comercial_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM pcp_itens i WHERE i.pedido = pi.pedido AND i.conclusao IS NULL)`);
  if (!abertos.length) return { lidos: 0, atualizados: [] };
  const porCodigo = new Map(abertos.map((a) => [a.pedido, a]));
  const doComercial = new Map();
  for (const status of STATUS_NA_PRODUCAO) {
    const lista = await chamar('GET', `/pedidos?status=${encodeURIComponent(status)}`);
    for (const p of (Array.isArray(lista) ? lista : (lista && lista.data) || [])) {
      if (p && p.pedidoCodigo && porCodigo.has(p.pedidoCodigo)) doComercial.set(p.pedidoCodigo, p);
    }
  }
  const atualizados = [];
  for (const [codigo, p] of doComercial) {
    // só a data GRAVADA no Comercial manda (pedido antigo sem a data fica como o PCP o recebeu)
    if (!p.dataEntregaPrometida) continue;
    const { data } = dataDoPedidoComercial({ dataEntregaPrometida: p.dataEntregaPrometida });
    const info = porCodigo.get(codigo);
    if (!data || data === info.data_entrega) continue;
    const n = await emTransacao(async (exec) => {
      const { rows: itens } = await exec(`SELECT id, to_char(data_cliente, 'YYYY-MM-DD') AS data_cliente FROM pcp_itens WHERE pedido = $1`, [codigo]);
      const ids = itensQueAcompanham(itens, info.data_entrega);
      if (ids.length) await exec(`UPDATE pcp_itens SET data_cliente = $2::date, updated_at = now() WHERE id = ANY($1::bigint[])`, [ids, data]);
      await exec(
        `UPDATE pcp_pedido_info SET data_entrega = $2::date, prazo_dias = COALESCE($3, prazo_dias), updated_at = now() WHERE pedido = $1`,
        [codigo, data, p.prazoEntregaDias != null ? Number(p.prazoEntregaDias) : null],
      );
      return ids.length;
    });
    atualizados.push({ pedido: codigo, de: info.data_entrega, para: data, itens: n });
    await audit(SEM_USUARIO, 'pcp', 'pedido.entrega.sync', { entityType: 'pcp_pedido', entityId: codigo });
  }
  return { lidos: doComercial.size, atualizados };
}

let timer = null;
/** liga a sincronização periódica (ENTREGA_SYNC_MS, padrão 15 min; 0 desliga) */
export function iniciarSyncEntrega() {
  const ms = process.env.ENTREGA_SYNC_MS === undefined ? 15 * 60 * 1000 : Number(process.env.ENTREGA_SYNC_MS);
  if (!Number.isFinite(ms) || ms <= 0) return;
  const volta = async () => {
    try {
      const r = await sincronizarDatasDeEntrega();
      if (r.atualizados && r.atualizados.length) {
        console.log(`[entrega] ${r.atualizados.length} pedido(s) com a data de entrega atualizada pelo Comercial: ${r.atualizados.map((a) => `${a.pedido} ${a.de || '—'} → ${a.para}`).join('; ')}`);
      }
    } catch (err) {
      console.warn(`[entrega] sincronização com o Comercial falhou (tenta de novo na próxima volta): ${err.message}`);
    }
  };
  setTimeout(volta, 60 * 1000).unref?.();
  timer = setInterval(volta, ms);
  timer.unref?.();
}
