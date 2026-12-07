// 30/11/2026 — DATA DE ENTREGA: alterar pelo PCP (com justificativa, pelo Comercial) e acompanhar as mudanças
// feitas no Comercial. A regra (pura) está em entrega.js; aqui o banco e o Comercial.
//
//   alterarEntregaDoPedido — a tela Editar Pedido manda { data, motivo, data_atual }: a Fábrica pede ao
//     Comercial (PATCH /pedidos/:id/entrega, chave de serviço do PCP, com o nome de quem alterou e a data que
//     o PCP conhece — `dataAtual`) e SÓ ENTÃO grava a data nos itens do pedido e em pcp_pedido_info. Se a
//     data mudou no Comercial depois disso (409 `pedido_mudou`), a Fábrica traz a data de lá, não grava a
//     nova por cima e a tela recarrega. Comercial fora → nada muda (a tela diz por quê). A MESMA data de
//     novo (a resposta anterior se perdeu depois de o Comercial gravar) dá certo: o Comercial responde
//     `inalterado` e os itens daqui ficam com ela.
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
 * A data de UM pedido, relida do Comercial (GET /pedidos/:id — a regra única de lá): grava em
 * pcp_pedido_info e nos itens que acompanham a data do pedido. Devolve { de, para, itens } ou null (sem data).
 */
export async function atualizarEntregaDoComercial(codigo, info) {
  if (!info || !info.comercial_id) return null;
  const detalhe = await chamar('GET', `/pedidos/${encodeURIComponent(info.comercial_id)}`);
  const { data, origem } = dataDoPedidoComercial(detalhe);
  if (!data || origem !== 'comercial' || data === info.data_entrega) return { de: info.data_entrega, para: data || info.data_entrega, itens: 0 };
  const n = await emTransacao(async (exec) => {
    const { rows: itens } = await exec(`SELECT id, to_char(data_cliente, 'YYYY-MM-DD') AS data_cliente FROM pcp_itens WHERE pedido = $1`, [codigo]);
    const ids = itensQueAcompanham(itens, info.data_entrega);
    if (ids.length) await exec(`UPDATE pcp_itens SET data_cliente = $2::date, updated_at = now() WHERE id = ANY($1::bigint[])`, [ids, data]);
    await exec(`UPDATE pcp_pedido_info SET data_entrega = $2::date, updated_at = now() WHERE pedido = $1`, [codigo, data]);
    return ids.length;
  });
  await audit(SEM_USUARIO, 'pcp', 'pedido.entrega.sync', { entityType: 'pcp_pedido', entityId: codigo });
  return { de: info.data_entrega, para: data, itens: n };
}

/** "10/12/2026" */
function dataBR(iso) {
  return iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : 'sem data';
}

/**
 * Alteração pela tela (PCP). `usuario` = { id, nome }. `dataAtual` = a data que a tela mostrava (pode faltar —
 * tela anterior). Devolve { pedido, data, anterior, inalterado, comercial }.
 */
export async function alterarEntregaDoPedido(pedido, { data, motivo, dataAtual }, usuario) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(400, 'Informe o pedido.');
  const erro = validarAlteracao({ data, motivo }, isoLocal(new Date()));
  if (erro) throw new HttpError(422, erro);
  const nova = String(data).slice(0, 10);
  const justificativa = String(motivo).trim().slice(0, 500);
  const { rows: itens } = await q(`SELECT id, to_char(data_cliente, 'YYYY-MM-DD') AS data_cliente FROM pcp_itens WHERE pedido = $1`, [codigo]);
  if (!itens.length) throw new HttpError(404, `Pedido ${codigo} não encontrado na fila`);
  const info = await infoDoPedido(codigo);
  // a tela mostrava uma data e a daqui já é outra (a sincronização trouxe a mudança feita no Comercial depois
  // que a tela foi aberta): não grava por cima de uma data que a pessoa não viu
  const vista = typeof dataAtual === 'string' && dataAtual ? dataAtual.slice(0, 10) : '';
  if (vista && info && info.data_entrega && vista !== info.data_entrega && nova !== info.data_entrega) {
    throw new HttpError(409, `A data de entrega do ${codigo} mudou para ${dataBR(info.data_entrega)} desde que a tela foi aberta — confira e, se ainda precisar, altere de novo.`);
  }
  let comercial = null;
  if (entregaPeloComercial(codigo, info)) {
    if (!configurado()) throw new HttpError(503, 'A integração com o Comercial não está configurada — a data de entrega deste pedido muda pelo Comercial.');
    // o Comercial é o dono da data: grava lá primeiro (com a justificativa, quem alterou e a data que o PCP
    // conhece — se lá ela já for outra, o Comercial recusa com 409); só então aqui
    try {
      comercial = await chamar('PATCH', `/pedidos/${encodeURIComponent(info.comercial_id)}/entrega`, {
        dataEntrega: nova,
        motivo: justificativa,
        usuario: String((usuario && usuario.nome) || 'PCP').slice(0, 160),
        // só a data que veio do Comercial (pedido liberado antes desta versão não tem — sem conferência)
        ...(info.data_entrega ? { dataAtual: info.data_entrega } : {}),
      });
    } catch (e) {
      // o pedido já foi entregue ou cancelado no Comercial: a data não muda mais — 422 (o 409 é só "o pedido mudou":
      // a tela recarrega e reabre o formulário para tentar de novo, o que aqui nunca passaria — 2ª revisão, 01/12)
      if (e && e.codigo === 'pedido_encerrado') throw new HttpError(422, e.message || 'O pedido está encerrado no Comercial — a data de entrega não muda mais.');
      if (e && e.status === 409 && e.codigo === 'pedido_mudou') {
        // a data mudou no Comercial e a sincronização ainda não tinha trazido: traz agora e não grava por cima
        const r = await atualizarEntregaDoComercial(codigo, info).catch(() => null);
        const agora = (r && r.para) || (e.dados && e.dados.dataEntrega) || null;
        throw new HttpError(409, `A data de entrega do ${codigo} mudou no Comercial para ${dataBR(agora)} — a tela foi atualizada; confira e, se ainda precisar, altere de novo.`);
      }
      throw e;
    }
  }
  const anterior = (info && info.data_entrega) || (itens.find((i) => i.data_cliente) || {}).data_cliente || null;
  await emTransacao(async (exec) => {
    // a alteração explícita vale para o pedido inteiro (todos os itens)
    await exec(`UPDATE pcp_itens SET data_cliente = $2::date, updated_at = now() WHERE pedido = $1`, [codigo, nova]);
    if (info) {
      await exec(`UPDATE pcp_pedido_info SET data_entrega = $2::date, updated_at = now() WHERE pedido = $1`, [codigo, nova]);
    }
  });
  // (a justificativa, o de → para e quem alterou ficam no HISTÓRICO do pedido no Comercial — o dono da data;
  // aqui o registro de quem fez a ação)
  await audit(usuario && usuario.id, 'pcp', 'pedido.entrega', { entityType: 'pcp_pedido', entityId: codigo });
  return {
    pedido: codigo,
    data: nova,
    anterior,
    inalterado: Boolean(comercial && comercial.inalterado),
    pelo_comercial: Boolean(comercial),
    comercial: comercial ? { entregaPrometida: comercial.entregaPrometida || null, por: comercial.por || null } : null,
  };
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
  const guardados = [];
  for (const [codigo, p] of doComercial) {
    const info0 = porCodigo.get(codigo);
    // só a data GRAVADA no Comercial muda os itens. O pedido aprovado antes da v2.146.0 (sem a data gravada) tem a
    // data de sempre — aprovação + dias corridos, a mesma que a liberação gravou nos itens: ela só é GUARDADA em
    // pcp_pedido_info quando ainda não está (2ª revisão, 01/12) — liga a conferência da data que a tela mostrou
    // (`dataAtual`) e faz a próxima mudança feita no Comercial acompanhar só os itens com ela; os itens não mudam.
    if (!p.dataEntregaPrometida) {
      const { data: dataAntiga } = dataDoPedidoComercial(p);
      if (dataAntiga && !info0.data_entrega) {
        const g = await q(`UPDATE pcp_pedido_info SET data_entrega = $2::date, updated_at = now() WHERE pedido = $1 AND data_entrega IS NULL`, [codigo, dataAntiga]);
        if (g.rowCount) guardados.push({ pedido: codigo, data: dataAntiga });
      }
      continue;
    }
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
  return { lidos: doComercial.size, atualizados, guardados };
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
      if (r.guardados && r.guardados.length) {
        console.log(`[entrega] ${r.guardados.length} pedido(s) liberado(s) antes da data de entrega do Comercial: a data de lá foi guardada (os itens não mudam): ${r.guardados.map((a) => `${a.pedido} ${a.data}`).join('; ')}`);
      }
    } catch (err) {
      console.warn(`[entrega] sincronização com o Comercial falhou (tenta de novo na próxima volta): ${err.message}`);
    }
  };
  setTimeout(volta, 60 * 1000).unref?.();
  timer = setInterval(volta, ms);
  timer.unref?.();
}
