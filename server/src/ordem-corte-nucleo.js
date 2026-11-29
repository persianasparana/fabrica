/**
 * PLANEJAMENTO DE CORTE do pedido via NÚCLEO DE PRODUTOS (:3070).
 *
 * Alternativa "documento do motor" à Ordem de Corte local (ordem-corte.js —
 * caminho quente em produção, NÃO é tocado aqui): monta o lote de peças do
 * pedido (medidas do PCP em cm → METROS pro Núcleo), resolve produto/variante
 * no Núcleo em UMA chamada batch e devolve o plano por peça, agrupado por
 * ambiente, pra página imprimível plano-corte-nucleo.html. Medidas de corte
 * das linhas do plano vêm em CENTÍMETROS (convenção das planilhas oficiais).
 *
 * `overrides` = { [peca_id]: variante } — o operador troca a variante de uma
 * peça no navegador antes de imprimir (o override explícito SEMPRE vence no
 * resolvedor do Núcleo).
 */
import { q } from './db.js';
import { HttpError } from './util.js';
import { buscarPlanoCorte, buscarVariantesCorte } from './produtos-client.js';

export async function calcularPlanoNucleo(pedido, overrides = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');

  const { rows: itens } = await q(
    `SELECT i.id, i.produto, i.colecao, i.acionamento, i.ambiente, i.grupo_pedido, i.atributos, i.spec_nucleo,
            i.produto_sku, p.produto_sku AS estrutura_sku
     FROM pcp_itens i LEFT JOIN pcp_produtos p ON p.id = i.produto_id
     WHERE i.pedido = $1 ORDER BY i.id`, [codigo]);
  if (!itens.length) throw new HttpError(404, 'Pedido não encontrado na fila do PCP');

  const { rows: pecas } = await q(
    `SELECT pp.id, pp.item_id, pp.numero, pp.largura, pp.altura, pp.medidas, pp.cod_barras
     FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id
     WHERE i.pedido = $1 ORDER BY pp.item_id, pp.numero`, [codigo]);

  const itemPorId = new Map(itens.map((i) => [Number(i.id), i]));
  const avisos = [];

  // Payload por PEÇA (Núcleo trabalha em METROS; PCP armazena cm)
  const payload = pecas.map((peca) => {
    const item = itemPorId.get(Number(peca.item_id)) || {};
    // Acabamento não tem coluna própria em pcp_itens — vive em atributos
    // (atributos.acabamento, vindo do formulário dinâmico do Comercial).
    const acab = JSON.stringify(item.atributos || {}).toLowerCase();
    const p = {
      ref: peca.id,
      produto_sku: item.produto_sku || item.estrutura_sku || null,
      tipo: item.produto || null,
      colecao: item.colecao || null,
      largura: peca.largura != null ? Number(peca.largura) / 100 : 0,
      altura: peca.altura != null ? Number(peca.altura) / 100 : 0,
      modo: /motor/i.test(item.acionamento || '') ? 'motor' : 'manual',
      // v09/08 — "box" é o BANDÔ BOX e é exclusivo (não combina com outro
      // bandô): acabamento com "box" corta a variante box, sem bandô junto.
      bando: !acab.includes('box') && acab.includes('band') && !acab.includes('sem band'),
      box: acab.includes('box'),
    };
    // v10/08 — dois kits do box: "somente box"/"sem guias"/"só box" no
    // acabamento = SOMENTE BOX → o Núcleo tira as linhas de guia do plano.
    if (p.box && /somente\s*box|sem\s*guia|s[oó]\s*box/.test(acab)) p.box_guias = false;
    // 29/11/2026 — TRILHO PLUS da peça (a barra estabilizadora): a venda põe ou tira (`nucleoTrilhoPlus` da
    // especificação) e o Núcleo v14.103 escolhe a variante de corte por isso — a Soft lisa sem a barra sai
    // pela variante "sem Trilho Plus". Sem a escolha da venda, vale a receita do produto (o Núcleo decide).
    const spec = (item.spec_nucleo && typeof item.spec_nucleo === 'object') ? item.spec_nucleo : {};
    if (spec.nucleoTrilhoPlus === true || spec.nucleoTrilhoPlus === false) p.trilho_plus = spec.nucleoTrilhoPlus;
    else if (/trilho\s*plus/.test(acab) && !/sem\s*trilho/.test(acab)) p.trilho_plus = true; // item antigo: só o texto do acabamento
    // override por peça: o texto da variante (o operador trocou na tela do Plano de corte) ou, 29/11/2026,
    // { variante, produto_sku, modo } — a peça COMO A VENDA COTOU (a lista de materiais resolveu assim: tubo
    // equiparado, box que não coube…), para o plano por peça não resolver outra estrutura por conta própria
    const ov = overrides ? overrides[peca.id] : null;
    if (ov && typeof ov === 'object') {
      if (String(ov.variante || '').trim()) p.variante = String(ov.variante).trim();
      if (String(ov.produto_sku || '').trim()) p.produto_sku = String(ov.produto_sku).trim();
      if (ov.modo === 'motor' || ov.modo === 'manual') p.modo = ov.modo;
    } else if (ov != null && String(ov).trim()) p.variante = String(ov).trim();
    return p;
  });
  if (!payload.length) throw new HttpError(422, 'Pedido sem peças cadastradas');

  // UMA chamada batch ao Núcleo (máx. 500 peças — limite do próprio PCP por item)
  const resp = await buscarPlanoCorte(payload);
  if (!resp) throw new HttpError(502, 'Núcleo de Produtos indisponível — plano de corte não gerado');
  const data = resp.pecas;
  const porRef = new Map(data.map((d) => [String(d.ref), d]));

  // Agrupa por ambiente do ITEM (ordem de chegada)
  const grupos = new Map(); // ambiente -> { ambiente, pecas: [] }
  for (const peca of pecas) {
    const item = itemPorId.get(Number(peca.item_id)) || {};
    const r = porRef.get(String(peca.id)) || {};
    const aviso = r.ok === false ? (r.message || 'Peça não resolvida pelo Núcleo') : (r.aviso || null);
    if (aviso) avisos.push(`Peça nº ${peca.numero} (${item.produto || 'item'}): ${aviso}`);
    // 27/11/2026 — a página agrupa pelo GRUPO do pedido (o bloco em que a peça foi lançada: "PARTE 1");
    // quando o cômodo foi escrito na peça ele é o `ambiente` do item e sai na linha da peça. Item sem
    // grupo (liberado antes, ou pedido sem blocos): o ambiente do item, como sempre.
    const amb = item.grupo_pedido || item.ambiente || '(sem ambiente)';
    if (!grupos.has(amb)) grupos.set(amb, { ambiente: amb, pecas: [] });
    grupos.get(amb).pecas.push({
      ambiente: item.ambiente && item.ambiente !== amb ? item.ambiente : null,
      item_id: Number(peca.item_id),
      peca_id: Number(peca.id),
      numero: peca.numero,
      cod_barras: peca.cod_barras || null,
      produto: item.produto || null,
      colecao: item.colecao || null,
      largura_cm: peca.largura != null ? Number(peca.largura) : null,
      altura_cm: peca.altura != null ? Number(peca.altura) : null,
      produto_efetivo: r.produto_efetivo || null,
      produto_nome: r.produto_nome || null,
      tubo_efetivo: r.tubo_efetivo || null,
      modo: r.modo || null,
      box: !!r.box,
      bando: !!r.bando,
      variante: r.variante || null,
      plano: r.plano || null,
      aviso,
    });
  }

  return {
    pedido: codigo,
    gerado_em: new Date().toISOString(),
    habilitado: true,
    avisos,
    variantes: await buscarVariantesCorte(),
    ambientes: [...grupos.values()],
    // v09/08 — TECIDO do pedido (consumo por coleção + bobinas, calculado
    // pelo Núcleo com a mesma conta da precificação)
    resumo_tecido: resp.resumoTecido || [],
  };
}
