/**
 * 16/12/2026 (2026.12.16b) — A BAIXA DA INSTALAÇÃO. Pedido do cliente (16/12): "agora preciso de uma espécie de baixa do que já
 * foi instalado para imprimir as próximas somente as novas peças montadas". A peça instalada no cliente é marcada
 * (`pcp_pecas.instalada_em` / `instalada_por`) e o documento 4 · Entrega e instalação pode deixá-la de fora. É SÓ a marca: não
 * mexe nas etapas, na embalagem, no Comercial nem na Logística. O lote não leva as etapas das peças, então a página também lê
 * aqui a MONTAGEM CONCLUÍDA de cada uma (etapa terminada num setor com "montag" no nome — a regra de `setorDaMontagem`).
 * Dado AO VIVO, acrescentado depois do plano: fora do retrato emitido e da comparação com o plano de agora.
 */
import { q } from './db.js';
import { HttpError } from './util.js';

export const INSTALACAO_MAX_PECAS = 5000;

/** as peças do lote ganham `instalada`, `instalada_em` (DD/MM/AAAA, Curitiba), `instalada_por` e `montada` */
export async function marcarInstalacao(lote, pedido) {
  const { rows } = await q(
    `SELECT pp.id, to_char(pp.instalada_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') AS em, pp.instalada_por AS por,
            EXISTS (SELECT 1 FROM pcp_peca_etapas e JOIN pcp_setores s ON s.id = e.setor_id
                    WHERE e.peca_id = pp.id AND e.fim IS NOT NULL AND s.nome ILIKE '%montag%') AS montou
     FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1`, [pedido]);
  const porId = new Map(rows.map((r) => [Number(r.id), r]));
  for (const p of (lote && lote.pecas) || []) {
    const r = porId.get(Number(p.id));
    p.instalada = !!(r && r.em);
    p.instalada_em = p.instalada ? r.em : null;
    p.instalada_por = p.instalada ? r.por || null : null;
    p.montada = !!(p.embalada || p.guardada || (r && r.montou));
  }
  return lote;
}

/** lê o corpo { pedido, pecas: [ids], instalada: true | false } — puro */
export function lerCorpoDaInstalacao(corpo) {
  const c = corpo || {};
  const pedido = String(c.pedido || '').trim();
  const ids = [...new Set((Array.isArray(c.pecas) ? c.pecas : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!pedido || typeof c.instalada !== 'boolean' || !ids.length) {
    throw new HttpError(422, 'Envie { pedido, pecas: [ids das peças], instalada: true (instalada) | false (voltar) }.');
  }
  if (ids.length > INSTALACAO_MAX_PECAS) throw new HttpError(422, `No máximo ${INSTALACAO_MAX_PECAS} peças por vez.`);
  return { pedido, ids, instalada: c.instalada };
}

/** marca (instalada: true) ou volta (false) as peças do pedido; repetir não muda nada (a data da 1ª baixa fica) */
export async function gravarInstalacao(corpo, { userNome } = {}) {
  const { pedido, ids, instalada } = lerCorpoDaInstalacao(corpo);
  const { rows: dele } = await q(
    `SELECT pp.id FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = $1 AND pp.id = ANY($2::bigint[])`, [pedido, ids]);
  if (dele.length < ids.length) throw new HttpError(422, `${ids.length - dele.length} peça(s) não são do pedido ${pedido} — recarregue a página.`);
  const { rows } = await q(
    `UPDATE pcp_pecas SET instalada_em = CASE WHEN $2::boolean THEN now() END, instalada_por = CASE WHEN $2::boolean THEN $3::text END
     WHERE id = ANY($1::bigint[]) AND (instalada_em IS NULL) = $2::boolean RETURNING id`, [ids, instalada, userNome || null]);
  return { pedido, instalada, pedidas: ids.length, alteradas: rows.length, ja_estavam: ids.length - rows.length };
}
