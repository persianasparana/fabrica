/**
 * CUSTO REAL DA MATÉRIA-PRIMA do pedido (08/12/2026) — o lado do banco e do Núcleo. A regra é `custo-real.js` (puro).
 * Só administrador: o PCP não recebe dinheiro (as rotas são `requireAdmin`).
 *   · o usado vem do Planejado × consumido (`consumoDoPedido`, com o plano para as sobras);
 *   · os preços vêm do Núcleo: o relatório de custo do pedido (o R$/m do tecido na cor e largura) e o catálogo
 *     (o custo de cada componente pelo código);
 *   · o de-para material do PCP → código do Núcleo fica em `pcp_config.custo_materiais` (vale para todos os pedidos);
 *   · cada registro é um retrato em `pcp_custo_real` (o último vale; os anteriores ficam no histórico).
 */
import { q } from './db.js';
import { HttpError } from './util.js';
import { consumoDoPedido } from './producao-emissao.js';
import { carregarProducaoCfg } from './producao-pedido.js';
import { listaMateriaisDosPedidos } from './lista-materiais.js';
import { buscarMateriaisNucleo } from './produtos-client.js';
import { custoDoPedido, precosDoNucleo, validarAjustes, mapaDosAjustes } from './custo-real.js';

const CHAVE_MAPA = 'custo_materiais';

export async function mapaDeMateriais() {
  const { rows } = await q('SELECT valor FROM pcp_config WHERE chave = $1', [CHAVE_MAPA]);
  try { const v = rows[0] ? JSON.parse(rows[0].valor) : {}; return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
async function gravarMapa(novos) {
  if (!Object.keys(novos).length) return;
  const atual = await mapaDeMateriais();
  for (const [k, v] of Object.entries(novos)) { if (v) atual[k] = v; else delete atual[k]; }
  await q(`INSERT INTO pcp_config (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [CHAVE_MAPA, JSON.stringify(atual)]);
}

// os preços do Núcleo para um pedido ficam 2 min na memória (cada "Recalcular" da tela não refaz o relatório inteiro)
const cachePrecos = new Map();
async function precosDoPedido(pedido, { renovar = false } = {}) {
  const c = cachePrecos.get(pedido);
  if (!renovar && c && Date.now() - c.t < 2 * 60 * 1000) return c.v;
  const [rel, catalogo] = await Promise.all([
    listaMateriaisDosPedidos([pedido], { rota: 'relatorio-orcamento' }).catch((e) => ({ data: null, motivo: e.message })),
    buscarMateriaisNucleo().catch(() => null),
  ]);
  const precos = precosDoNucleo(rel && rel.data, catalogo);
  const v = {
    precos,
    catalogo: catalogo || [],
    fontes: {
      relatorio: rel && rel.data ? 'ok' : ((rel && rel.motivo) || 'o Núcleo não respondeu o relatório de custo do pedido'),
      catalogo: catalogo ? 'ok' : 'o Núcleo não respondeu o catálogo de materiais',
      tecidos_com_preco: precos.tecido.size,
    },
    em: new Date().toISOString(),
  };
  cachePrecos.set(pedido, { t: Date.now(), v });
  if (cachePrecos.size > 50) cachePrecos.delete(cachePrecos.keys().next().value);
  return v;
}

export async function registrosDoPedido(pedido) {
  const { rows } = await q(
    `SELECT id, versao_plano, totais, obs, por_nome, to_char(created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') AS quando
       FROM pcp_custo_real WHERE pedido = $1 ORDER BY id DESC LIMIT 50`, [pedido]);
  return rows.map((r) => ({ id: Number(r.id), versao_plano: r.versao_plano, totais: r.totais, obs: r.obs, por: r.por_nome, quando: r.quando }));
}
async function ultimoRegistro(pedido) {
  const { rows } = await q('SELECT id, ajustes, etapas, totais, versao_plano FROM pcp_custo_real WHERE pedido = $1 ORDER BY id DESC LIMIT 1', [pedido]);
  return rows[0] || null;
}

/**
 * O custo real do pedido: calculado agora (com os ajustes enviados, ou os do último registro) e, com `registrar`,
 * gravado como um registro novo (e o de-para dos códigos escolhidos, para os próximos pedidos).
 */
export async function custoRealDoPedido(pedido, { ajustes, registrar = false, obs = null, renovarPrecos = false, userId = null, userNome = null } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const consumo = await consumoDoPedido(codigo, { comPlano: true });
  const [cfg, mapa, ultimo, P] = await Promise.all([carregarProducaoCfg(), mapaDeMateriais(), ultimoRegistro(codigo), precosDoPedido(codigo, { renovar: renovarPrecos })]);
  let aj;
  try { aj = validarAjustes(ajustes !== undefined ? ajustes : (ultimo ? ultimo.ajustes : [])); } catch (e) { throw new HttpError(422, e.message); }
  const conta = custoDoPedido({ etapas: consumo.etapas, plano: consumo.plano, precos: P.precos, cfg, ajustes: aj, mapa });
  const versao = consumo.emissao && consumo.emissao.versao != null ? Number(consumo.emissao.versao) : null;
  let registro = null;
  if (registrar) {
    if (!consumo.emitido) throw new HttpError(409, 'O plano deste pedido ainda não foi emitido — o custo real é registrado contra o plano emitido (emita na Visão geral do lote ou faça o primeiro apontamento do consumo)');
    if (obs != null && String(obs).length > 2000) throw new HttpError(422, 'Observação longa demais (até 2.000 caracteres)');
    const listaAj = [...aj.entries()].map(([k, v]) => { const i = k.indexOf('|'); return { etapa: k.slice(0, i), chave: k.slice(i + 1), ...v }; });
    const { rows } = await q(
      `INSERT INTO pcp_custo_real (pedido, versao_plano, etapas, totais, ajustes, obs, por, por_nome)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [codigo, versao, JSON.stringify(conta.etapas), JSON.stringify({ ...conta.totais, precos_em: P.em }), JSON.stringify(listaAj), obs ? String(obs).trim() : null, userId, userNome]);
    registro = Number(rows[0].id);
    await gravarMapa(mapaDosAjustes(consumo.etapas, aj));
  }
  const doPedido = P.precos.doPedido;
  return {
    pedido: codigo,
    emitido: consumo.emitido,
    emissao: consumo.emissao,
    ...conta,
    fontes: P.fontes,
    precos_em: P.em,
    registro,
    registros: await registrosDoPedido(codigo),
    // a lista para escolher o código do Núcleo de um material (os que este pedido usa primeiro)
    materiais_nucleo: P.catalogo
      .filter((m) => Number.isFinite(m.custo_unit))
      .map((m) => ({ sku: m.sku, nome: m.nome, un: m.un, custo_unit: m.custo_unit, no_pedido: doPedido.has(m.sku) }))
      .sort((a, b) => (b.no_pedido - a.no_pedido) || a.nome.localeCompare(b.nome, 'pt-BR')),
  };
}

/** um registro gravado (o retrato, como foi registrado) */
export async function registroDeCusto(id) {
  const { rows } = await q(
    `SELECT id, pedido, versao_plano, etapas, totais, ajustes, obs, por_nome, to_char(created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') AS quando
       FROM pcp_custo_real WHERE id = $1`, [Number(id) || 0]);
  if (!rows[0]) throw new HttpError(404, 'Registro de custo não encontrado');
  const r = rows[0];
  return { id: Number(r.id), pedido: r.pedido, versao_plano: r.versao_plano, etapas: r.etapas, totais: r.totais, ajustes: r.ajustes, obs: r.obs, por: r.por_nome, quando: r.quando };
}
