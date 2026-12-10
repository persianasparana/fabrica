/**
 * RECARREGA do Comercial as INFORMAÇÕES dos itens de um pedido que JÁ ESTÁ no PCP (10/12/2026).
 *
 * Caso do cliente: o orçamento 2026/1586 virou o PED-2026/0026 e já estava na produção quando se viu que um
 * ambiente tinha de ser separado e que faltavam informações. As correções foram feitas num orçamento
 * DUPLICADO; o Comercial leva o conteúdo dele ao pedido (agenda-consultores:
 * `backend/scripts/levar-orcamento-ao-pedido.js` — o número do pedido, os valores, as medidas e o id de cada
 * item ficam) e o PCP relê o pedido aqui.
 *
 * O que muda em cada item (casado pelo `comercial_item_id`, o id do item no Comercial): o AMBIENTE (o cômodo),
 * o grupo do pedido e a origem do ambiente — com a regra da liberação (`ambienteDaPecaComercial`) —, os
 * ATRIBUTOS (a mesma regra da liberação: `atributosDoItemComercial`), as observações, a cor do perfil e o
 * acionamento (só quando o Comercial tem valor — vazio lá não apaga o daqui) e a especificação da venda
 * (`spec_nucleo`). No pedido (`pcp_pedido_info`): observações, vendedor e modalidade.
 * NÃO muda: as peças, os códigos (PP…), as bipagens, as etiquetas já impressas, a Estrutura do Produto
 * escolhida, a data de entrega, o plano emitido (fica como está até "Reemitir").
 * Se o produto (código do Motor), a coleção, a cor do tecido, a quantidade ou as medidas das peças diferirem
 * entre o PCP e o Comercial, RECUSA (isso não é "informação"); `forcar` grava só as informações e deixa a
 * especificação da venda desses itens como está.
 *
 * Depois de gravar: Lote de produção → "Conferir com o plano de agora" → "Reemitir" (o plano de corte do
 * tecido usa o cômodo novo; as reservas dos rolos são refeitas na reemissão).
 */
import { specDoItemComercial, ambienteDaPecaComercial } from './nucleo-spec.js';
import { pedidoPorPartes } from './producao.js';

const txt = (v) => (v == null ? '' : String(v).trim());
const norm = (v) => txt(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
const s120 = (v) => (v == null || v === '' ? null : String(v).slice(0, 120));
const ordenar = (v) => {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) o[k] = ordenar(v[k]); return o; }
  return v;
};
const jsonIgual = (a, b) => JSON.stringify(ordenar(a == null ? null : a)) === JSON.stringify(ordenar(b == null ? null : b));
const cm = (v) => (v == null || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
const mostra = (v) => (txt(v) === '' ? '(vazio)' : `«${txt(v).length > 80 ? `${txt(v).slice(0, 77)}…` : txt(v)}»`);

/** as chaves do atributo que mudaram, legíveis: "lado_do_comando: (vazio) → «Direito»" */
function diferencasDosAtributos(antes, depois) {
  const a = antes && typeof antes === 'object' ? antes : {};
  const d = depois && typeof depois === 'object' ? depois : {};
  const out = [];
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(d)])].sort()) {
    if (!jsonIgual(a[k], d[k])) out.push(`${k}: ${mostra(typeof a[k] === 'object' ? JSON.stringify(a[k]) : a[k])} → ${mostra(typeof d[k] === 'object' ? JSON.stringify(d[k]) : d[k])}`);
  }
  return out;
}

/**
 * PURO — o que o recarregamento faria. `itens` = linhas de pcp_itens do pedido; `pecas` = [{item_id, largura,
 * altura}]; `detalhe` = o `GET /pedidos/:id` do Comercial; `info` = a linha de pcp_pedido_info;
 * `atributosDe(itemDoComercial)` = a regra dos atributos da liberação.
 * @returns { mudancas: [{id, rotulo, set, campos[]}], estruturais: [{id, rotulo, campo, pcp, comercial}],
 *   avisos: [texto], fora: [{id, rotulo}], novos: [{id, rotulo}], info_set, info_campos[],
 *   grupos: {antes[], depois[]}, por_partes: {antes, depois} }
 */
export function planoDoRecarregar({ itens = [], pecas = [], detalhe = {}, info = {}, atributosDe }) {
  const doComercial = Array.isArray(detalhe && detalhe.itens) ? detalhe.itens : [];
  const ambientes = Array.isArray(detalhe && detalhe.ambientes) ? detalhe.ambientes : [];
  const porId = new Map(doComercial.map((c) => [String(c.id), c]));
  const pecasDe = new Map();
  for (const p of pecas) { const k = Number(p.item_id); if (!pecasDe.has(k)) pecasDe.set(k, []); pecasDe.get(k).push(p); }
  const out = { mudancas: [], estruturais: [], avisos: [], fora: [], novos: [], info_set: {}, info_campos: [], grupos: {}, por_partes: {} };
  const usados = new Set();
  const depois = [];
  for (const it of itens) {
    const rotulo = `item ${it.id} · ${txt(it.produto)} · ${txt(it.ambiente) || 'sem ambiente'}`;
    const c = it.comercial_item_id != null ? porId.get(String(it.comercial_item_id)) : null;
    if (!c) { out.fora.push({ id: Number(it.id), rotulo }); depois.push(it); continue; }
    usados.add(String(c.id));
    // a ESTRUTURA da peça tem de ser a mesma dos dois lados (o recarregamento é só de informação)
    const estr = [];
    const qComercial = Math.min(Number(c.quantidade) || 1, 500);
    if (Number(it.qnt) !== qComercial) estr.push(['quantidade', it.qnt, qComercial]);
    if (norm(it.produto_sku) !== norm(c.produtoSku)) estr.push(['produto (código do Motor)', it.produto_sku, c.produtoSku]);
    if (norm(it.colecao) !== norm(s120(c.colecao))) estr.push(['coleção', it.colecao, c.colecao]);
    if (norm(it.cor_tecido) !== norm(s120(c.corTecido))) estr.push(['cor do tecido', it.cor_tecido, c.corTecido]);
    for (const p of pecasDe.get(Number(it.id)) || []) {
      const dl = p.largura != null && Number(c.larguraCm) > 0 && Math.abs(Number(p.largura) - Number(c.larguraCm)) > 0.05;
      const da = p.altura != null && Number(c.alturaCm) > 0 && Math.abs(Number(p.altura) - Number(c.alturaCm)) > 0.05;
      if (dl || da) { estr.push(['medida da peça (cm)', `${cm(p.largura)} × ${cm(p.altura)}`, `${cm(c.larguraCm)} × ${cm(c.alturaCm)}`]); break; }
    }
    for (const [campo, pcp, comercial] of estr) out.estruturais.push({ id: Number(it.id), rotulo, campo, pcp: txt(pcp), comercial: txt(comercial) });
    if (norm(it.produto) !== norm(String(c.tipo || 'Peça').slice(0, 160))) {
      out.avisos.push(`${rotulo}: o tipo no Comercial é «${txt(c.tipo)}» (no PCP, «${txt(it.produto)}») — não é mudado.`);
    }
    const amb = ambienteDaPecaComercial(c, ambientes);
    const novo = {
      ambiente: s120(amb.ambiente),
      grupo_pedido: s120(amb.grupo_pedido),
      ambiente_origem: amb.ambiente_origem || null,
      atributos: atributosDe(c),
      observacoes: String(c.observacoesTecnicas || '').slice(0, 5000),
      cor_perfil: s120(c.corPerfil) != null ? s120(c.corPerfil) : (it.cor_perfil ?? null),
      acionamento: s120(c.acionamento) != null ? s120(c.acionamento) : (it.acionamento ?? null),
    };
    if (!estr.length) novo.spec_nucleo = specDoItemComercial(c);
    const campos = [];
    for (const k of ['ambiente', 'grupo_pedido', 'ambiente_origem', 'observacoes', 'cor_perfil', 'acionamento']) {
      if (txt(it[k]) !== txt(novo[k])) campos.push(`${k}: ${mostra(it[k])} → ${mostra(novo[k])}`);
    }
    const at = diferencasDosAtributos(it.atributos, novo.atributos);
    if (at.length) campos.push(`atributos — ${at.join(' · ')}`);
    if ('spec_nucleo' in novo && !jsonIgual(it.spec_nucleo, novo.spec_nucleo)) campos.push('especificação da venda (spec_nucleo) atualizada');
    if (campos.length) out.mudancas.push({ id: Number(it.id), rotulo, set: novo, campos });
    depois.push({ ...it, ambiente: novo.ambiente, grupo_pedido: novo.grupo_pedido, ambiente_origem: novo.ambiente_origem });
  }
  for (const c of doComercial) {
    if (usados.has(String(c.id)) || !(Number(c.quantidade) > 0) || c.isAcessorio === true || c.is_acessorio === true) continue;
    out.novos.push({ id: String(c.id), rotulo: `${txt(c.tipo)} ${cm(c.larguraCm)} × ${cm(c.alturaCm)} cm (${txt(c.ambiente) || 'sem texto de ambiente'})` });
  }
  // o pedido (pcp_pedido_info): o que a liberação grava
  const vInfo = {
    observacoes: detalhe.observacoes != null ? detalhe.observacoes : null,
    vendedor: (detalhe.consultor && detalhe.consultor.nome) || null,
    modalidade: detalhe.modalidade || null,
  };
  for (const [k, v] of Object.entries(vInfo)) {
    if (v != null && txt(v) !== txt(info[k])) { out.info_set[k] = v; out.info_campos.push(`${k}: ${mostra(info[k])} → ${mostra(v)}`); }
  }
  const grupos = (lista) => [...new Set(lista.map((i) => txt(i.grupo_pedido) || txt(i.ambiente)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  out.grupos = { antes: grupos(itens), depois: grupos(depois) };
  const forcado = info.por_partes == null ? null : !!info.por_partes;
  out.por_partes = { antes: !!pedidoPorPartes(itens, pecas, forcado).ativo, depois: !!pedidoPorPartes(depois, pecas, forcado).ativo };
  return out;
}

/** PURO — o relatório em texto (o que o script imprime). */
export function textoDoRecarregar(pedido, r) {
  const L = [];
  L.push(`PEDIDO ${pedido} — recarregar as informações do Comercial`);
  L.push(`  ambientes do pedido antes: ${r.grupos.antes.join(' · ') || '—'}`);
  L.push(`  ambientes do pedido agora: ${r.grupos.depois.join(' · ') || '—'}`);
  if (r.por_partes.antes || r.por_partes.depois) {
    L.push(`  ATENÇÃO: o pedido ${r.por_partes.antes ? 'é' : 'não é'} por partes e ${r.por_partes.depois ? 'fica' : 'deixa de ser'} por partes — as RODADAS do corte (tecido e perfis) seguem as partes: confira o Corte dos perfis em "Conferir com o plano de agora" antes de reemitir.`);
  }
  if (r.estruturais.length) {
    L.push(`\nDIFERENÇAS DE ESTRUTURA entre o PCP e o Comercial (${r.estruturais.length}) — NÃO é informação; o recarregamento recusa:`);
    for (const e of r.estruturais.slice(0, 40)) L.push(`  ${e.rotulo}: ${e.campo} — PCP ${mostra(e.pcp)} · Comercial ${mostra(e.comercial)}`);
    if (r.estruturais.length > 40) L.push(`  … e mais ${r.estruturais.length - 40}`);
  }
  if (r.fora.length) { L.push(`\nItens do PCP que NÃO estão no pedido do Comercial (${r.fora.length}) — ficam como estão:`); for (const f of r.fora.slice(0, 20)) L.push(`  ${f.rotulo}`); }
  if (r.novos.length) { L.push(`\nPeças do Comercial que NÃO estão no PCP (${r.novos.length}) — este script não cria peça:`); for (const n of r.novos.slice(0, 20)) L.push(`  ${n.rotulo}`); }
  for (const a of r.avisos.slice(0, 20)) L.push(`  aviso: ${a}`);
  L.push(`\nITENS QUE MUDAM (${r.mudancas.length}):`);
  for (const m of r.mudancas) { L.push(`  ${m.rotulo}`); for (const c of m.campos) L.push(`      ${c}`); }
  if (r.info_campos.length) { L.push('\nPEDIDO (Ficha de Produção):'); for (const c of r.info_campos) L.push(`  ${c}`); }
  if (!r.mudancas.length && !r.info_campos.length) L.push('  nada a mudar — o PCP já está com as informações do Comercial.');
  return L.join('\n');
}

/**
 * Lê o pedido no banco e no Comercial e (com `aplicar`) grava. `forcar` grava mesmo com diferença de estrutura
 * (só as informações; a especificação da venda desses itens fica).
 * @returns o plano + { aplicado, recusado? }
 */
export async function recarregarPedido(pedido, { aplicar = false, forcar = false } = {}) {
  const { q, pool } = await import('./db.js');
  const { chamar } = await import('./comercial-client.js');
  const { atributosDoItemComercial } = await import('./routes/comercial.js');
  const codigo = txt(pedido);
  const { rows: infos } = await q('SELECT pedido, comercial_id, observacoes, vendedor, modalidade, por_partes FROM pcp_pedido_info WHERE pedido = $1', [codigo]);
  if (!infos.length || !infos[0].comercial_id) throw new Error(`O pedido ${codigo} não está no PCP como pedido do Comercial (pcp_pedido_info sem o id do Comercial).`);
  const info = infos[0];
  const { rows: itens } = await q(
    `SELECT id, comercial_item_id, produto, produto_sku, qnt, colecao, cor_tecido, cor_perfil, acionamento, ambiente,
            grupo_pedido, ambiente_origem, atributos, observacoes, spec_nucleo
       FROM pcp_itens WHERE pedido = $1 ORDER BY id`, [codigo]);
  if (!itens.length) throw new Error(`O pedido ${codigo} não tem itens no PCP.`);
  const { rows: pecas } = await q(
    'SELECT p.id, p.item_id, p.largura, p.altura FROM pcp_pecas p JOIN pcp_itens i ON i.id = p.item_id WHERE i.pedido = $1', [codigo]);
  const detalhe = await chamar('GET', `/pedidos/${encodeURIComponent(info.comercial_id)}`);
  if (detalhe && detalhe.pedidoCodigo && txt(detalhe.pedidoCodigo) !== codigo) {
    throw new Error(`O Comercial devolveu o pedido ${detalhe.pedidoCodigo} para o id ${info.comercial_id} — não é o ${codigo}. Nada foi feito.`);
  }
  const plano = planoDoRecarregar({ itens, pecas, detalhe, info, atributosDe: atributosDoItemComercial });
  if (!aplicar) return { ...plano, aplicado: false };
  if (plano.estruturais.length && !forcar) return { ...plano, aplicado: false, recusado: 'estrutura' };
  if (!plano.mudancas.length && !plano.info_campos.length) return { ...plano, aplicado: false };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const m of plano.mudancas) {
      const s = m.set;
      await client.query(
        `UPDATE pcp_itens SET ambiente = $2, grupo_pedido = $3, ambiente_origem = $4, atributos = $5::jsonb, observacoes = $6,
                cor_perfil = $7, acionamento = $8, spec_nucleo = COALESCE($9::jsonb, spec_nucleo), updated_at = now()
          WHERE id = $1 AND pedido = $10`,
        [m.id, s.ambiente, s.grupo_pedido, s.ambiente_origem, JSON.stringify(s.atributos || {}), s.observacoes,
          s.cor_perfil, s.acionamento, 'spec_nucleo' in s ? JSON.stringify(s.spec_nucleo) : null, codigo]);
    }
    const ks = Object.keys(plano.info_set);
    if (ks.length) {
      await client.query(
        `UPDATE pcp_pedido_info SET ${ks.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE pedido = $1`,
        [codigo, ...ks.map((k) => plano.info_set[k])]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
  const { audit } = await import('./auth.js');
  await audit(null, 'pcp', 'pedido.recarregar', { entityType: 'pcp_pedido', entityId: codigo });
  return { ...plano, aplicado: true };
}
