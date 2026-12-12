// 11/12/2026 — A BAIXA DO CORTE pelo Lote de produção: grava as marcas (por coisa: tecido · perfis) e registra / desfaz
// as etapas nos setores de corte. A regra (o que é cortado, onde vai a baixa) é `corte-feito.js`; aqui, o banco.
import { pool, q } from './db.js';
import { HttpError } from './util.js';
import { filaDoPedido, carregarProducaoCfg } from './producao-pedido.js';
import { baixaDoCorte, marcasDaBaixa, lerMarcasDaBaixa, COISAS } from './corte-feito.js';
import { chaveMaterial } from './estrutura-peca.js';

async function planoEmVigor(codigo, exec = q) {
  const { rows } = await exec('SELECT versao, plano FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
  return rows[0] || null;
}

/** por setor: quantas etapas a baixa registra / desfaz (a tela e a auditoria dizem) */
function porSetor(b, setores) {
  const nome = new Map((setores || []).map((s) => [Number(s.id), s.nome]));
  const m = new Map();
  const de = (sid) => { if (!m.has(sid)) m.set(sid, { setor: nome.get(sid) || `#${sid}`, registradas: 0, desfeitas: 0 }); return m.get(sid); };
  for (const r of b.registrar) de(r.setor).registradas += 1;
  for (const r of b.desfazer) de(r.setor).desfeitas += 1;
  return [...m.values()];
}

/**
 * A situação da BAIXA DO CORTE de um pedido (a tela da Visão geral): as marcas em vigor, os setores de cada coisa e, por
 * rodada e no total, quantas peças têm o corte com baixa. `null` = o plano ainda não foi emitido.
 */
export async function situacaoDaBaixa(pedido) {
  const codigo = String(pedido || '').trim();
  if (!codigo) return null;
  const em = await planoEmVigor(codigo);
  if (!em) return null;
  const [{ pecas, setores }, cfg, info] = await Promise.all([
    filaDoPedido(codigo), carregarProducaoCfg(), q('SELECT corte_feito FROM pcp_pedido_info WHERE pedido = $1', [codigo]),
  ]);
  const marcas = marcasDaBaixa(info.rows[0] && info.rows[0].corte_feito, em.versao);
  const b = baixaDoCorte({ retrato: em.plano, marcas, pecas, setores, setoresCorte: cfg.setores_de_corte });
  return {
    versao: Number(em.versao), por: marcas.por, em: marcas.em,
    marcas: { tecido: marcas.tecido, perfis: marcas.perfis },
    setores: b.setores, rodadas: b.rodadas, total: b.total,
    // 12/12/2026 — a baixa por ROLO do tecido e por BARRA de cada perfil: os rolos e os perfis do plano em vigor
    rolos: b.rolos, perfis: b.perfis,
    // o que as marcas pedem e ainda não está registrado (ex.: peça que entrou na fila depois) — Gravar acerta
    pendentes: b.registrar.length,
  };
}

/**
 * GRAVA a baixa do corte: `corpo` = { tecido: { rodadas, pecas }, perfis: { rodadas, pecas } } — o estado DESEJADO.
 * Registra a etapa (início e fim, `*_manual`) do que passou a valer e desfaz a baixa À MÃO que deixou de valer (a bipada
 * fica; peça que já seguiu adiante também — vai em `recusas`). `simular` = só diz o que faria.
 * @returns { pedido, versao, simulado, registradas, desfeitas, por_setor, recusas, primeiras: [ids], itens: [ids] }
 */
export async function gravarBaixaDoCorte(pedido, corpo, { userId = null, userNome = null, simular = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const lido = lerMarcasDaBaixa(corpo);
  if (lido.erro) throw new HttpError(422, lido.erro);
  const { marcas } = lido;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // uma baixa por vez por pedido (duas telas gravando juntas não se desfazem)
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pcp:corte-feito:${codigo}`]);
    const em = await planoEmVigor(codigo, (sql, p) => client.query(sql, p));
    if (!em) throw new HttpError(409, 'O plano deste pedido ainda não foi emitido: imprima um documento do Lote de produção (ou emita na Visão geral) antes de dar baixa no corte.');
    const todas = [...new Set(COISAS.flatMap((c) => marcas[c].pecas))];
    if (todas.length) {
      const { rows } = await client.query('SELECT pc.id FROM pcp_pecas pc JOIN pcp_itens i ON i.id = pc.item_id WHERE i.pedido = $1 AND pc.id = ANY($2::bigint[])', [codigo, todas]);
      const doPedido = new Set(rows.map((r) => Number(r.id)));
      const fora = todas.filter((id) => !doPedido.has(id));
      if (fora.length) throw new HttpError(422, `${fora.length} peça(s) não são deste pedido.`);
    }
    const [{ pecas, setores }, cfg] = await Promise.all([filaDoPedido(codigo), carregarProducaoCfg()]);
    const b = baixaDoCorte({ retrato: em.plano, marcas, pecas, setores, setoresCorte: cfg.setores_de_corte });
    // 12/12/2026 — o rolo e a barra marcados têm de existir no plano EM VIGOR (o papel da bancada é desta versão)
    const rolosDoPlano = new Set(b.rolos.map((r) => r.chave));
    const rolosFora = marcas.tecido.rolos.filter((k) => !rolosDoPlano.has(k));
    if (rolosFora.length) throw new HttpError(422, `Rolo(s) que não estão no plano em vigor (versão ${em.versao}): ${rolosFora.join(', ')}.`);
    for (const [perfil, ns] of Object.entries(marcas.perfis.barras)) {
      const p = b.perfis.find((x) => x.chave === chaveMaterial(perfil));
      if (!p) throw new HttpError(422, `O perfil «${perfil}» não está no plano em vigor (versão ${em.versao}).`);
      const alem = ns.filter((n) => n > p.n_barras);
      if (alem.length) throw new HttpError(422, `«${p.perfil}» tem ${p.n_barras} barra(s) no plano em vigor (versão ${em.versao}): ${alem.join(', ')} não existe(m).`);
    }
    const out = {
      pedido: codigo, versao: Number(em.versao), simulado: !!simular,
      registradas: b.registrar.length, desfeitas: b.desfazer.length, por_setor: porSetor(b, setores),
      recusas: b.recusas, primeiras: [...new Set(b.registrar.filter((r) => r.primeira).map((r) => r.peca))],
      itens: [...new Set(b.registrar.map((r) => r.item).filter((x) => x != null))],
    };
    if (simular) { await client.query('ROLLBACK'); return out; }
    if (b.registrar.length) {
      // início e fim de uma vez; o que a bipagem já registrou (início ou fim) fica como está
      await client.query(
        `INSERT INTO pcp_peca_etapas (peca_id, setor_id, inicio, inicio_por, fim, fim_por, inicio_manual, fim_manual)
         SELECT v.peca, v.setor, now(), $3, now(), $3, true, true FROM unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         ON CONFLICT (peca_id, setor_id) DO UPDATE SET
           inicio_manual = CASE WHEN pcp_peca_etapas.inicio IS NULL THEN true ELSE pcp_peca_etapas.inicio_manual END,
           inicio        = COALESCE(pcp_peca_etapas.inicio, now()),
           inicio_por    = CASE WHEN pcp_peca_etapas.inicio IS NULL THEN $3 ELSE pcp_peca_etapas.inicio_por END,
           fim_manual    = CASE WHEN pcp_peca_etapas.fim IS NULL THEN true ELSE pcp_peca_etapas.fim_manual END,
           fim           = COALESCE(pcp_peca_etapas.fim, now()),
           fim_por       = CASE WHEN pcp_peca_etapas.fim IS NULL THEN $3 ELSE pcp_peca_etapas.fim_por END`,
        [b.registrar.map((r) => r.peca), b.registrar.map((r) => r.setor), userId]);
      // o STATUS do item, como a bipagem: o do setor (o de maior ordem registrado agora) — se nenhuma peça do item já
      // passou por um setor que vem depois dele (nunca volta o status de um item que já seguiu)
      const { rows: ss } = await client.query('SELECT id, status_id, ordem FROM pcp_setores');
      const sDe = new Map(ss.map((s) => [Number(s.id), { status: s.status_id != null ? Number(s.status_id) : null, ordem: Number(s.ordem) || 0 }]));
      const doItem = new Map();
      for (const r of b.registrar) {
        const s = sDe.get(r.setor);
        if (r.item == null || !s || s.status == null) continue;
        const atual = doItem.get(r.item);
        if (!atual || s.ordem > atual.ordem) doItem.set(r.item, s);
      }
      if (doItem.size) {
        const its = [...doItem.keys()];
        await client.query(
          `UPDATE pcp_itens i SET status_id = v.status, updated_at = now()
           FROM unnest($1::bigint[], $2::bigint[], $3::numeric[]) AS v(item, status, ordem)
           WHERE i.id = v.item AND NOT EXISTS (
             SELECT 1 FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_setores s ON s.id = e.setor_id
             WHERE pp.item_id = i.id AND s.ordem > v.ordem AND (e.inicio IS NOT NULL OR e.fim IS NOT NULL))`,
          [its, its.map((i) => doItem.get(i).status), its.map((i) => doItem.get(i).ordem)]);
      }
    }
    if (b.desfazer.length) {
      const pc = b.desfazer.map((r) => r.peca); const st = b.desfazer.map((r) => r.setor);
      await client.query(
        `UPDATE pcp_peca_etapas e SET fim = NULL, fim_por = NULL, fim_manual = false
         FROM unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         WHERE e.peca_id = v.peca AND e.setor_id = v.setor AND e.fim_manual`, [pc, st]);
      await client.query(
        `DELETE FROM pcp_peca_etapas e USING unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         WHERE e.peca_id = v.peca AND e.setor_id = v.setor AND e.inicio_manual AND e.fim IS NULL`, [pc, st]);
    }
    const valor = { versao: Number(em.versao), tecido: marcas.tecido, perfis: marcas.perfis, por: userNome || null, em: new Date().toISOString() };
    await client.query(
      `INSERT INTO pcp_pedido_info (pedido, corte_feito, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (pedido) DO UPDATE SET corte_feito = EXCLUDED.corte_feito, updated_at = now()`, [codigo, JSON.stringify(valor)]);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
