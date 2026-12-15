/**
 * O ROTEIRO DE PRODUÇÃO que a bipagem não consegue seguir até a Embalagem (15/12/2026, 2026.12.15b) — AVISO, não muda cadastro.
 * A regra é `caminho-producao.js problemasDoRoteiro` (pura, com teste); aqui o banco: as Estruturas do Produto (`pcp_produtos.roteiro`)
 * e o caminho por linha das peças sem Estrutura (`pcp_config.roteiro_linhas`).
 *
 * No retrato de produção de 04/12: 26 das 34 Estruturas com "Corte Perfil depende de Corte Tecido RL" e o inverso (dependência
 * circular) e nenhuma com a Embalagem; o caminho da cortina e da cortina fixa cita o setor "Corte", que não existe. Quem lê: o aviso
 * da Visão geral do pedido afetado (`roteiroDoPedido`) e a conferência do deploy (`bin/conferir-roteiros.js`).
 */
import { q } from './db.js';
import { contextoDoCaminho, problemasDoRoteiro } from './caminho-producao.js';
import { roteirosDasLinhas, roteiroDaLinha } from './roteiro.js';
import { LINHAS_SEM_ESTRUTURA_LOCAL, linhaDoSku, semEstruturaLocal } from './nucleo-spec.js';

/** os setores ativos com o `final` do status (o mesmo de `filaDoPedido`) */
export async function setoresAtivos(exec = q) {
  const { rows } = await exec(
    `SELECT s.id, s.nome, s.ordem, s.ordem_corte, COALESCE(st.final, FALSE) AS final
     FROM pcp_setores s LEFT JOIN pcp_status st ON st.id = s.status_id WHERE s.ativo = TRUE ORDER BY s.ordem, s.id`);
  return rows.map((s) => ({ ...s, id: Number(s.id) }));
}

/**
 * As Estruturas e as linhas com roteiro que a bipagem não consegue seguir até a Embalagem.
 * @param o.estruturas  ids (só estas) · null = todas · o.linhas  nomes de linha (só estas) · null = todas
 * @returns { embalagem: { id, nome, pelo } | null, estruturas: [{ id, nome, ativo, problemas, sugestao }], linhas: [{ linha, problemas, sugestao }],
 *            vazias: n (Estruturas sem roteiro — a bipagem aceita qualquer setor) }
 */
export async function conferirRoteiros({ setores = null, setoresCorte = null, estruturas = null, linhas = null } = {}) {
  const sets = setores || await setoresAtivos();
  const ctx = contextoDoCaminho(sets, { setoresCorte });
  const ids = Array.isArray(estruturas) ? [...new Set(estruturas.map(Number).filter((x) => Number.isInteger(x) && x > 0))] : null;
  const { rows } = ids && !ids.length ? { rows: [] } : await q(
    `SELECT id, nome, ativo, roteiro FROM pcp_produtos ${ids ? 'WHERE id = ANY($1::bigint[])' : ''} ORDER BY nome, id`, ids ? [ids] : []);
  const outE = []; let vazias = 0;
  for (const e of rows) {
    const r = problemasDoRoteiro(Array.isArray(e.roteiro) ? e.roteiro : [], ctx);
    if (r.vazio) { vazias += 1; continue; }
    if (r.problemas.length) outE.push({ id: Number(e.id), nome: e.nome, ativo: e.ativo !== false, problemas: r.problemas, sugestao: r.sugestao });
  }
  const outL = [];
  const quais = Array.isArray(linhas) ? linhas : LINHAS_SEM_ESTRUTURA_LOCAL;
  if (quais.length) {
    for (const l of await roteirosDasLinhas(q, quais)) {
      if (!quais.includes(l.linha) || !l.nomes.length) continue;
      const resolvido = await roteiroDaLinha(q, l.linha);
      const r = problemasDoRoteiro(resolvido, ctx, { faltam: l.faltam });
      if (r.problemas.length) outL.push({ linha: l.linha, nomes: l.nomes, problemas: r.problemas, sugestao: r.sugestao });
    }
  }
  return { embalagem: ctx.embalagem, estruturas: outE, linhas: outL, vazias };
}

/**
 * O aviso da Visão geral: as Estruturas das peças DESTE pedido (a ligada ao item, ou a do lote pela variante do Núcleo) e as linhas
 * das peças sem Estrutura, com roteiro que a bipagem não consegue seguir. `null` = nada a avisar.
 * @param lote  a resposta do lote (`pecas[].estrutura { id, nome, origem }`) · fila  `filaDoPedido` (itens: produto_id, produto_sku)
 */
export async function roteiroDoPedido(lote, fila, { setores = null, setoresCorte = null } = {}) {
  const porEstrutura = new Map();
  for (const p of (lote && lote.pecas) || []) {
    const e = p && p.estrutura;
    if (!e || e.id == null) continue;
    const k = Number(e.id);
    if (!porEstrutura.has(k)) porEstrutura.set(k, { pecas: 0, ligadas: 0 });
    const c = porEstrutura.get(k); c.pecas += 1; if (e.origem === 'item') c.ligadas += 1;
  }
  const linhasDoPedido = new Map();
  for (const it of (fila && fila.itens) || []) {
    if (it.produto_id || !semEstruturaLocal(it.produto_sku)) continue;
    const l = linhaDoSku(it.produto_sku);
    linhasDoPedido.set(l, (linhasDoPedido.get(l) || 0) + (Number(it.qnt) || 0));
  }
  if (!porEstrutura.size && !linhasDoPedido.size) return null;
  const r = await conferirRoteiros({ setores, setoresCorte, estruturas: [...porEstrutura.keys()], linhas: [...linhasDoPedido.keys()] });
  if (!r.estruturas.length && !r.linhas.length) return null;
  return {
    embalagem: r.embalagem ? { setor_id: r.embalagem.id, setor: r.embalagem.nome } : null,
    estruturas: r.estruturas.map((e) => ({ ...e, pecas: porEstrutura.get(e.id).pecas, ligadas: porEstrutura.get(e.id).ligadas })),
    linhas: r.linhas.map((l) => ({ ...l, pecas: linhasDoPedido.get(l.linha) || 0 })),
  };
}
