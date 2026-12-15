/**
 * O QUE A BIPAGEM FAZ ALÉM DA ETAPA (extraído da rota `/bip` em 15/12/2026, 2026.12.15b — sem mudar o que ela faz): a conclusão do
 * item (derivada das peças), a SAÍDA DE MATERIAIS no Compras na 1ª etapa da peça e o AVANÇO DO CICLO do pedido no Comercial
 * (EM_PRODUCAO na 1ª etapa; EMBALADO quando o pedido inteiro fica embalado — com a outbox). Quem usa: a bipagem, a baixa do Já
 * cortado (`/pedido/producao/corte-feito`) e a baixa manual da embalagem (`/pedido/producao/baixa-embalagem`) — os três disparam os
 * MESMOS efeitos, do mesmo jeito.
 */
import { q } from './db.js';
import { avancarPedidoSilencioso, ehPedidoComercial } from './comercial-client.js';
import { materiaisDaPecaParaBaixa } from './lista-materiais.js';
import { enviarComOutbox, comprasHabilitado } from './compras-client.js';

/** A conclusão do ITEM é sempre derivada das peças: a maior data quando todas têm baixa, senão vazia (dentro da transação). */
export async function sincronizarConclusaoItem(exec, itemId) {
  await exec(
    `UPDATE pcp_itens SET conclusao = sub.c, updated_at = now()
     FROM (
       SELECT CASE WHEN COUNT(*) FILTER (WHERE conclusao IS NULL) = 0
                   THEN MAX(conclusao) END AS c
       FROM pcp_pecas WHERE item_id = $1
     ) sub
     WHERE id = $1 AND conclusao IS DISTINCT FROM sub.c`,
    [itemId]
  );
}

/**
 * O STATUS DO ITEM numa baixa à mão (do Já cortado ou da embalagem), como a bipagem: o status do setor de maior ordem registrado
 * agora — se nenhuma peça do item já passou por um setor que vem depois dele (nunca volta o status de um item que já seguiu).
 * Dentro da transação de quem grava. (Saiu de `corte-feito-db.js` em 15/12/2026, sem mudar a conta.)
 * @param registros [{ item, setor }]
 * @returns [{ id, antes, depois }] (os itens tocados — `antes` = `depois` quando o status já era aquele)
 */
export async function statusDosItensPelaBaixa(exec, registros) {
  const { rows: ss } = await exec('SELECT id, status_id, ordem FROM pcp_setores');
  const sDe = new Map(ss.map((s) => [Number(s.id), { status: s.status_id != null ? Number(s.status_id) : null, ordem: Number(s.ordem) || 0 }]));
  const doItem = new Map();
  for (const r of registros || []) {
    const s = sDe.get(Number(r.setor));
    if (r.item == null || !s || s.status == null) continue;
    const atual = doItem.get(Number(r.item));
    if (!atual || s.ordem > atual.ordem) doItem.set(Number(r.item), s);
  }
  if (!doItem.size) return [];
  const its = [...doItem.keys()];
  const { rows: mudados } = await exec(
    `WITH antes AS (SELECT id, status_id FROM pcp_itens WHERE id = ANY($1::bigint[]) FOR UPDATE)
     UPDATE pcp_itens i SET status_id = v.status, updated_at = now()
     FROM unnest($1::bigint[], $2::bigint[], $3::numeric[]) AS v(item, status, ordem), antes a
     WHERE i.id = v.item AND a.id = i.id AND NOT EXISTS (
       SELECT 1 FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_setores s ON s.id = e.setor_id
       WHERE pp.item_id = i.id AND s.ordem > v.ordem AND (e.inicio IS NOT NULL OR e.fim IS NOT NULL))
     RETURNING i.id, a.status_id AS antes, i.status_id AS depois`,
    [its, its.map((i) => doItem.get(i).status), its.map((i) => doItem.get(i).ordem)]);
  return mudados;
}

/**
 * Baixa de produção de UMA peça no Compras (idempotente: pedido + sku + plano
 * `peca:<id>`; a marca `materiais_baixados_em` evita recomputar). Fire-and-forget
 * com outbox — nunca atrasa nem derruba a bipagem.
 */
export async function baixarMateriaisDaPeca(pecaId, quem) {
  if (!comprasHabilitado()) return { ok: false, motivo: 'compras_desligado' };
  const { rows } = await q(`SELECT materiais_baixados_em FROM pcp_pecas WHERE id = $1`, [Number(pecaId)]);
  if (!rows[0]) return { ok: false, motivo: 'peca_inexistente' };
  if (rows[0].materiais_baixados_em) return { ok: true, motivo: 'ja_baixada' };
  const { rows: pend } = await q(`SELECT bloqueada FROM pcp_compras_pendencias WHERE chave = $1`, [`saida:peca:${pecaId}`]);
  // pendência em retry automático: deixa o drenador cuidar; BLOQUEADA (4xx definitivo) é reenviada agora com a lista
  // atual — foi corrigido algo (medida, de-para) e ninguém tinha como destravar
  if (pend[0] && !pend[0].bloqueada) return { ok: false, motivo: 'pendente' };
  if (pend[0] && pend[0].bloqueada) await q(`DELETE FROM pcp_compras_pendencias WHERE chave = $1`, [`saida:peca:${pecaId}`]);
  const m = await materiaisDaPecaParaBaixa(pecaId);
  if (!m) return { ok: false, motivo: 'sem_lista' };
  if (!m.itens.length) {
    await q(`UPDATE pcp_pecas SET materiais_baixados_em = now() WHERE id = $1`, [Number(pecaId)]);
    return { ok: true, motivo: 'sem_itens_com_sku', sem_sku: m.sem_sku };
  }
  const r2 = await enviarComOutbox('saida', `saida:peca:${pecaId}`, { pedido: m.pedido, plano: `peca:${pecaId}`, itens: m.itens, observacao: quem ? `bipagem por ${quem}` : 'bipagem' });
  if (r2.ok && !r2.resultado.efetiva) return { ...r2, motivo: 'sem_de_para', sem_produto: r2.resultado.sem_produto || [], sem_sku: m.sem_sku, itens: m.itens.length };
  // baixou o que tem de-para, mas sobrou sku sem produto no Compras: a peça fica ABERTA e a próxima baixa manual
  // reenvia a lista inteira (idempotente lá) — quando o comprador cadastrar o de-para, o resto sai do estoque
  if (r2.ok && r2.resultado.efetiva && !r2.resultado.completa) return { ...r2, motivo: 'parcial', sem_produto: r2.resultado.sem_produto || [], sem_sku: m.sem_sku, itens: m.itens.length };
  return { ...r2, sem_sku: m.sem_sku, itens: m.itens.length };
}

/**
 * A SAÍDA DE MATERIAIS das peças que começaram agora (a 1ª etapa de cada uma), uma depois da outra, sem atrasar a resposta: falha
 * vira pendência re-tentável (outbox) ou só um aviso no log — nunca derruba quem chamou. Sem a integração com o Compras, nada.
 */
export function baixarMateriaisDasPecas(ids, quem) {
  const lista = [...new Set((ids || []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];
  if (!lista.length || !comprasHabilitado()) return Promise.resolve();
  return lista.reduce((p, id) => p.then(() => baixarMateriaisDaPeca(id, quem)
    .then((r2) => { if ((!r2.ok && r2.motivo !== 'pendente') || r2.motivo === 'sem_de_para') console.warn(`[compras] baixa da peça ${id}: ${r2.motivo || r2.erro}${r2.sem_produto ? ` (${r2.sem_produto.length} sku sem de-para)` : ''}`); })
    .catch((e) => console.warn(`[compras] baixa da peça ${id} falhou: ${e.message}`))), Promise.resolve());
}

/**
 * O CICLO DO PEDIDO no Comercial (Fase C), sem atrasar a resposta: `concluiu` (alguma peça recebeu a baixa agora) e o pedido
 * inteiro embalado → EMBALADO (passa por EM_PRODUCAO se precisar); senão, `comecou` (alguma etapa começou agora) → EM_PRODUCAO.
 * Falha transitória vira pendência (outbox `pcp_ciclo_pendencias`). Pedido que não é do Comercial: nada.
 */
export function avancarCicloDoPedido(pedido, { comecou = false, concluiu = false, quem = null } = {}) {
  if (!ehPedidoComercial(pedido)) return;
  if (concluiu) {
    q(`SELECT BOOL_AND(pp.conclusao IS NOT NULL) AS tudo
       FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id
       WHERE i.pedido = $1`, [pedido])
      .then(({ rows: chk }) => {
        if (chk[0]?.tudo) avancarPedidoSilencioso(pedido, 'EMBALADO', quem);
        else if (comecou) avancarPedidoSilencioso(pedido, 'EM_PRODUCAO', quem);
      })
      .catch((e) => console.warn(`[ciclo] Falha ao checar baixa de ${pedido}: ${e.message}`));
    return;
  }
  if (comecou) avancarPedidoSilencioso(pedido, 'EM_PRODUCAO', quem);
}
