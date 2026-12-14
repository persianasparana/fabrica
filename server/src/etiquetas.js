/**
 * Etiquetas próprias do PCP (F2) — substituem as etiquetas do SYSOP.
 *
 * Cada peça tem UM código ("número de série" da peça manufaturada, decisão do
 * cliente em 07/07/2026): o mesmo código sai em todas as etiquetas da peça,
 * mesmo quando os componentes passam por setores distintos. O conteúdo da
 * etiqueta varia por setor via MODELOS parametrizáveis (pcp_etiqueta_modelos).
 *
 * Resolução do modelo de um setor: primeiro modelo ativo que lista o setor em
 * `setores`; senão o fallback (modelo ativo com `setores = []`, o padrão
 * primeiro). Setor sem modelo não imprime etiqueta.
 *
 * 07/12/2026 — MAIS CAMPOS e o DESENHO da etiqueta: o tubo da peça (o tipo da peça "Cortina Rolô" não diz qual rolô
 * nem o tubo — o pedido do cliente: "o tubo no tipo"), o modelo como a venda cotou no Motor, a Estrutura do Produto
 * do PCP, o item e a peça no pedido (37/350), o lado e a altura do comando, o enrolamento, o corte do tecido (L × A)
 * e os cortes de perfil da peça (do plano de produção). O desenho (onde vai o código, o tamanho de cada campo, linhas,
 * destaque) é do modelo: `layout` + as opções de cada campo; quem desenha é `pcp/public/assets/js/etiqueta-desenho.js`.
 */
import { q } from './db.js';
import { tuboDaPeca, pecaDeRolo } from './etiquetas-modelo.js';
import { partesDosPedidos } from './producao-pedido.js';
import { contarImpressoes, vezesImpressa, baixasPorPeca, foiBaixada } from './etiquetas-selecao.js';

// o dicionário de campos, os campos do plano e o tubo da peça moram no módulo PURO (07/12/2026)
export { CAMPOS_ETIQUETA, CAMPOS_DO_PLANO, modeloUsaPlano, tuboDaPeca, pecaDeRolo } from './etiquetas-modelo.js';

const SELECT_PECAS = `
  SELECT pp.id AS peca_id, pp.numero, pp.cod_barras, pp.largura, pp.altura,
         to_char(pp.conclusao, 'YYYY-MM-DD') AS conclusao,
         i.id AS item_id, i.pedido, i.produto, i.qnt, i.tipo, i.observacoes,
         i.cliente, i.colecao, i.cor_tecido, i.cor_perfil, i.acionamento,
         i.ambiente, i.grupo_pedido, i.atributos, i.spec_nucleo, i.produto_sku,
         pr.nome AS estrutura_nome, pr.tubo AS estrutura_tubo, pr.familia AS estrutura_familia,
         to_char(i.chegada_pcp,  'YYYY-MM-DD') AS chegada_pcp,
         to_char(i.data_cliente, 'YYYY-MM-DD') AS data_cliente,
         (SELECT COUNT(*)::int FROM pcp_pecas t WHERE t.item_id = i.id) AS peca_total
  FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id
  LEFT JOIN pcp_produtos pr ON pr.id = i.produto_id`;

/**
 * A posição de cada peça NO PEDIDO (a mesma numeração do lote de produção): o item pela ordem dos itens (`item_seq`,
 * 1…N) e a peça pela ordem item → peça (`peca_seq` de `pecas_pedido`). Vale também na reimpressão de uma peça só.
 */
async function posicoesNoPedido(pedidos) {
  const lista = [...new Set((pedidos || []).map((p) => String(p || '').trim()).filter(Boolean))];
  const itemSeq = new Map(); const pecaSeq = new Map();
  if (!lista.length) return { itemSeq, pecaSeq };
  const [{ rows: itens }, { rows: pecas }] = await Promise.all([
    q(`SELECT id, ROW_NUMBER() OVER (PARTITION BY pedido ORDER BY id)::int AS seq
       FROM pcp_itens WHERE pedido = ANY($1)`, [lista]),
    q(`SELECT pp.id, ROW_NUMBER() OVER (PARTITION BY i.pedido ORDER BY i.id, pp.numero, pp.id)::int AS seq,
              COUNT(*) OVER (PARTITION BY i.pedido)::int AS total
       FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE i.pedido = ANY($1)`, [lista]),
  ]);
  for (const r of itens) itemSeq.set(Number(r.id), Number(r.seq));
  for (const r of pecas) pecaSeq.set(Number(r.id), { seq: Number(r.seq), total: Number(r.total) });
  return { itemSeq, pecaSeq };
}

/** Modelos ativos, padrão primeiro. */
export async function modelosAtivos() {
  const { rows } = await q(
    `SELECT id, nome, largura_mm, altura_mm, setores, campos, codigo, padrao, ativo, layout
     FROM pcp_etiqueta_modelos WHERE ativo = TRUE
     ORDER BY padrao DESC, id`
  );
  return rows;
}

/** Modelo que atende um setor (específico > fallback com setores=[]). */
export function resolverModelo(setorId, modelos) {
  const especifico = modelos.find(
    (m) => Array.isArray(m.setores) && m.setores.map(Number).includes(Number(setorId))
  );
  if (especifico) return especifico;
  return modelos.find((m) => !Array.isArray(m.setores) || m.setores.length === 0) || null;
}

/**
 * Gera o código próprio (PP<item>-<n>) das peças SEM código dos pedidos
 * informados — reaproveita peças antigas da fila sem quebrar nada.
 */
export async function gerarCodigosFaltantes(pedidos) {
  const { rowCount } = await q(
    `UPDATE pcp_pecas pp SET cod_barras = 'PP' || pp.item_id || '-' || pp.numero,
            vinculada_em = now(), updated_at = now()
     FROM pcp_itens i
     WHERE i.id = pp.item_id AND i.pedido = ANY($1) AND pp.cod_barras IS NULL`,
    [pedidos]
  );
  return rowCount;
}

/**
 * Monta os dados de impressão: um grupo por SETOR (na ordem dos setores),
 * cada um com seu modelo e uma etiqueta por peça — aqui, na ordem dos ITENS do pedido. Quem põe cada grupo na
 * sequência do plano de produção (corte do tecido, corte dos perfis, montagem) é
 * `etiquetas-sequencia.js ordenarEtiquetasPeloPlano`, chamado pelas rotas logo depois.
 * @param pedidos lista de códigos de pedido (PED-… ou nº da fila)
 * @param opts { setorIds: [..] | null, pecaIds: [..] | null, baixas: bool } — `baixas` (14/12/2026): cada etiqueta diz
 *             se a peça já foi BAIXADA no setor dela (`baixada`: etapa concluída) — a prévia e o "só as que ainda não
 *             foram baixadas"; sem ele, a etiqueta é a de sempre
 */
export async function dadosEtiquetas(pedidos, { setorIds = null, pecaIds = null, baixas = false } = {}) {
  const lista = [...new Set((pedidos || []).map((p) => String(p).trim()).filter(Boolean))];
  const avisos = [];

  let pecas;
  if (pecaIds && pecaIds.length) {
    ({ rows: pecas } = await q(
      `${SELECT_PECAS} WHERE pp.id = ANY($1::bigint[]) ORDER BY i.pedido, pp.item_id, pp.numero`,
      [pecaIds.map(Number)]
    ));
  } else {
    if (!lista.length) return { grupos: [], pedidos: [], avisos: ['Nenhum pedido informado'] };
    ({ rows: pecas } = await q(
      `${SELECT_PECAS} WHERE i.pedido = ANY($1) ORDER BY i.pedido, pp.item_id, pp.numero`,
      [lista]
    ));
  }
  if (!pecas.length) return { grupos: [], pedidos: lista, avisos: ['Nenhuma peça encontrada'] };

  const semCodigo = pecas.filter((p) => !p.cod_barras).length;
  if (semCodigo) avisos.push(`${semCodigo} peça(s) ainda sem código — será gerado na impressão.`);

  const { rows: setores } = await q(
    'SELECT id, nome, cor, ordem FROM pcp_setores WHERE ativo = TRUE ORDER BY ordem, nome'
  );
  const modelos = await modelosAtivos();
  if (!modelos.length) return { grupos: [], pedidos: lista, avisos: ['Nenhum modelo de etiqueta ativo — cadastre um na aba Etiquetas.'] };

  const { itemSeq, pecaSeq } = await posicoesNoPedido(pecas.map((p) => p.pedido));
  // 08/12/2026 — a PARTE e o CÔMODO de cada peça (as regras do lote de produção — `producao-pedido.js partesDosPedidos`)
  // e quantas vezes ela já teve etiqueta impressa em cada setor: a tela escolhe as etiquetas por parte, ambiente… e
  // "só as que ainda não têm etiqueta"
  const pedidosDasPecas = [...new Set(pecas.map((p) => p.pedido))];
  const [partes, impressoes, baixadas] = await Promise.all([
    partesDosPedidos(pedidosDasPecas), impressoesDosPedidos(pedidosDasPecas),
    baixas ? baixasDasPecas(pecas.map((p) => Number(p.peca_id))) : null,
  ]);
  const etiquetaDe = (p, setor) => {
    const setorNome = setor.nome;
    const spec = p.spec_nucleo && typeof p.spec_nucleo === 'object' ? p.spec_nucleo : null;
    const deRolo = pecaDeRolo({ sku: p.produto_sku, spec, estruturaFamilia: p.estrutura_familia });
    const tubo = tuboDaPeca({ spec, estruturaTubo: p.estrutura_tubo, estruturaFamilia: p.estrutura_familia, sku: p.produto_sku });
    const pos = pecaSeq.get(Number(p.peca_id)) || null;
    return {
      peca_id: Number(p.peca_id),
      codigo: p.cod_barras || `PP${p.item_id}-${p.numero}`,
      pedido: p.pedido,
      cliente: p.cliente,
      produto: p.produto,
      peca_numero: Number(p.numero),
      peca_total: Number(p.peca_total),
      // 07/12/2026 — o item e a peça na ordem do PEDIDO (o item 12 do pedido; a peça 37 de 350)
      item_seq: itemSeq.get(Number(p.item_id)) || null,
      peca_seq: pos ? pos.seq : null,
      pecas_pedido: pos ? pos.total : null,
      largura: p.largura != null ? Number(p.largura) : null,
      altura: p.altura != null ? Number(p.altura) : null,
      colecao: p.colecao,
      cor_tecido: p.cor_tecido,
      cor_perfil: p.cor_perfil,
      acionamento: p.acionamento,
      ambiente: p.ambiente,
      // 27/11/2026 — o bloco do pedido, só quando não é o próprio ambiente (cômodo escrito na peça)
      grupo_pedido: p.grupo_pedido && p.grupo_pedido !== p.ambiente ? p.grupo_pedido : null,
      chegada_pcp: p.chegada_pcp,
      data_cliente: p.data_cliente,
      tipo: p.tipo,
      observacoes: p.observacoes,
      atributos: p.atributos || {},
      // 07/12/2026 — o tubo (o que a venda cobrou; o plano de produção só completa quando a venda não disse), o modelo
      // como a venda cotou no Motor ("Rolô Soft Sheer (Sheer Stripe) (tubo 32)") e a Estrutura do PCP. `de_rolo`:
      // a peça é de rolô? (false = painel, romana, cortina… — sem tubo; null = não dá para saber)
      tubo: tubo ? tubo.mm : null,
      tubo_origem: tubo ? tubo.origem : null,
      de_rolo: deRolo,
      modelo: spec && spec.nucleoProdutoNome ? String(spec.nucleoProdutoNome).trim() || null : null,
      estrutura: p.estrutura_nome || null,
      // do plano de produção (preenchidos por `etiquetas-sequencia.js` quando o pedido tem plano)
      tecido_corte: null,
      cortes: [],
      setor: setorNome,
      concluida: !!p.conclusao,
      // 08/12/2026 — para escolher as etiquetas: a parte (só no pedido por partes), o cômodo (o da montagem) e quantas
      // vezes a peça já teve etiqueta impressa NESTE setor
      ...partesDaPeca(partes, p),
      impressa: vezesImpressa(impressoes, p.peca_id, setor.id),
      // 14/12/2026 — a peça já foi BAIXADA neste setor (etapa concluída: a baixa do corte do lote ou a bipagem do fim)
      ...(baixadas ? { baixada: foiBaixada(baixadas, p.peca_id, setor.id) } : {}),
    };
  };

  const grupos = [];
  for (const s of setores) {
    if (setorIds && setorIds.length && !setorIds.map(Number).includes(Number(s.id))) continue;
    const modelo = resolverModelo(s.id, modelos);
    if (!modelo) continue;
    grupos.push({
      setor: { id: Number(s.id), nome: s.nome, cor: s.cor, ordem: s.ordem },
      modelo,
      etiquetas: pecas.map((p) => etiquetaDe(p, s)),
    });
  }
  if (!grupos.length) avisos.push('Nenhum setor com modelo de etiqueta (verifique os modelos na aba Etiquetas).');

  return { grupos, pedidos: lista, avisos };
}

/** a parte e o cômodo da peça (`partesDosPedidos`); sem a informação, o ambiente da peça */
function partesDaPeca(partes, p) {
  const doPedido = partes && partes.get(p.pedido);
  const it = doPedido && doPedido.porItem ? doPedido.porItem.get(Number(p.item_id)) : null;
  if (it) return { parte: it.parte || null, comodo: it.comodo || null };
  return { parte: null, comodo: p.ambiente || p.grupo_pedido || null };
}

/** quantas vezes cada peça dos pedidos já teve etiqueta impressa, por setor (o histórico — `contarImpressoes`) */
async function impressoesDosPedidos(pedidos) {
  if (!pedidos.length) return new Map();
  const { rows } = await q(
    `SELECT l.setor_id, l.detalhe, l.pecas FROM pcp_etiqueta_log l
     WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.pedidos) e WHERE e = ANY($1))`,
    [pedidos]
  );
  return contarImpressoes(rows);
}

/** 14/12/2026 — as etapas CONCLUÍDAS das peças, por setor (`baixasPorPeca`): a baixa do corte do lote e a bipagem do fim */
async function baixasDasPecas(ids) {
  if (!ids.length) return new Map();
  const { rows } = await q(
    'SELECT peca_id, setor_id FROM pcp_peca_etapas WHERE peca_id = ANY($1::bigint[]) AND fim IS NOT NULL',
    [ids]
  );
  return baixasPorPeca(rows);
}

/**
 * Registra a impressão e informa se é reimpressão (mesmas peças já impressas).
 * `detalhe` (29/11/2026): em que SEQUÊNCIA cada setor saiu e a ordem do plano usado — é por ele que a Visão geral
 * do lote sabe se as etiquetas ainda estão na ordem do plano (`etiquetas-sequencia.js etiquetasImpressas`).
 */
export async function registrarImpressao(pedidos, pecas, { setorIds = null, userId, userNome, detalhe = null } = {}) {
  const lista = [...new Set((pedidos || []).map((p) => String(p).trim()).filter(Boolean))];
  const ids = (pecas || []).map((p) => Number(p.peca_id ?? p.id ?? p)).filter(Boolean);
  const { rows: ant } = await q(
    `SELECT COUNT(*)::int AS c FROM pcp_etiqueta_log l
     WHERE EXISTS (
       SELECT 1 FROM jsonb_array_elements(l.pecas) e
       WHERE (e->>'id')::bigint = ANY($1::bigint[])
     )`,
    [ids.length ? ids : [0]]
  );
  const reimpressao = ant[0].c > 0;
  await q(
    `INSERT INTO pcp_etiqueta_log (pedido, pedidos, setor_id, pecas, tipo, por, por_nome, detalhe)
     VALUES ($1, $2::jsonb, $3, $4::jsonb, $5, $6, $7, $8::jsonb)`,
    [
      lista.length === 1 ? lista[0] : null,
      JSON.stringify(lista),
      setorIds && setorIds.length === 1 ? Number(setorIds[0]) : null,
      JSON.stringify((pecas || []).map((p) => ({ id: Number(p.peca_id ?? p.id ?? p), codigo: p.codigo || null }))),
      reimpressao ? 'reimpressao' : 'impressao',
      userId || null,
      userNome || null,
      detalhe ? JSON.stringify(detalhe) : null,
    ]
  );
  return { reimpressao };
}
