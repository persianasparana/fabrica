/**
 * LISTA DE MATERIAIS DE PRODUÇÃO de pedidos do PCP via NÚCLEO DE PRODUTOS
 * (:3070, `POST /lista-materiais`, v14.88) — P0 do planejamento de produção.
 *
 * Monta UMA peça por linha de `pcp_pecas` (medidas do PCP em cm → metros) com
 * a especificação da venda guardada em `pcp_itens.spec_nucleo` (liberação do
 * Comercial) + as colunas do item, chama o Núcleo em lote e devolve:
 *   · `data`     — a resposta do Núcleo (sem dinheiro): peças, materiais
 *                  agregados, tecido por coleção × cor, perfis em barras, tubos;
 *   · `por_item` — os materiais agregados POR ITEM do PCP (a Ficha imprime
 *                  por item) e as refs das peças.
 * Leitura, best-effort: Núcleo fora / chave ausente → `habilitado:false` com o
 * motivo (quem chama decide: a Ficha imprime sem a lista; a tela de
 * Necessidade de materiais avisa).
 */
import { q } from './db.js';
import { HttpError } from './util.js';
import { corposDaPeca, calcularComReserva, ambienteParaONucleo } from './nucleo-spec.js';
import { buscarListaMateriais, listaMateriaisHabilitado, erroListaMateriais } from './produtos-client.js';
import { rolosDisponiveisParaPedido, divisaoDoPedido } from './tecido-estoque-db.js';

/** Itens + peças dos pedidos → payload do Núcleo (1 peça por linha de pcp_pecas). */
export async function montarPayloadPedidos(pedidos, { pecaIds = null } = {}) {
  const lista = [...new Set((pedidos || []).map((p) => String(p || '').trim()).filter(Boolean))];
  // pecaIds (Necessidade de materiais): EXATAMENTE as peças do horizonte (não cortou / não baixou) — senão o
  // Σ ok+erro do Núcleo não bate com as peças do horizonte. Sem a lista (Ficha), todas as peças do pedido.
  const comIds = Array.isArray(pecaIds);
  const filtroPecas = comIds ? ' AND pp.id = ANY($2)' : '';
  const paramsPecas = comIds ? [lista, pecaIds.map(Number)] : [lista];
  if (!lista.length) throw new HttpError(422, 'Informe o(s) pedido(s)');
  const { rows: itens } = await q(
    `SELECT i.id, i.pedido, i.produto, i.produto_id, i.produto_sku, i.qnt, i.colecao, i.cor_tecido,
            i.cor_perfil, i.acionamento, i.ambiente, i.grupo_pedido, i.ambiente_origem, i.atributos, i.spec_nucleo, i.comercial_item_id,
            to_char(i.data_cliente, 'YYYY-MM-DD') AS data_cliente, i.conclusao,
            p.produto_sku AS estrutura_sku
     FROM pcp_itens i LEFT JOIN pcp_produtos p ON p.id = i.produto_id
     WHERE i.pedido = ANY($1) ORDER BY i.pedido, i.id`, [lista]);
  const { rows: pecas } = await q(
    `SELECT pp.id, pp.item_id, pp.numero, pp.largura, pp.altura, pp.medidas, pp.cod_barras,
            to_char(pp.conclusao, 'YYYY-MM-DD') AS conclusao
     FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id
     WHERE i.pedido = ANY($1)${filtroPecas} ORDER BY pp.item_id, pp.numero`, paramsPecas);
  const itemPorId = new Map(itens.map((i) => [Number(i.id), i]));
  const payload = [];
  const semSpec = new Set();
  const semCotacao = new Set();
  for (const peca of pecas) {
    const item = itemPorId.get(Number(peca.item_id));
    if (!item) continue;
    if (!item.spec_nucleo) semSpec.add(Number(item.id));
    // 25/11/2026 — o corpo vai COMO A VENDA COTOU (produto pelo tipo de peça do
    // Comercial, tecido pela coleção); os códigos gravados na venda ficam de
    // RESERVA (`corposDaPeca`). O sku da Estrutura do PCP (`estrutura_sku`)
    // segue valendo quando o item não tem sku próprio — agora resolvido lá.
    // 27/11/2026 (Núcleo v14.100) — `ambiente` = o grupo do pedido (a "parte"); `ambiente_peca` = o
    // cômodo escrito na peça, quando foi escrito: é ele que o plano de corte do tecido usa na regra
    // "uma largura de rolo por ambiente". Núcleo anterior ignora o campo novo e segue pelo grupo.
    const amb = ambienteParaONucleo(item);
    const { corpo, reserva, venda } = corposDaPeca(item, peca, { ref: `${item.id}:${peca.id}`, ambiente: amb.ambiente, ambientePeca: amb.ambiente_peca });
    if (item.spec_nucleo && !venda.tem_cotacao) semCotacao.add(Number(item.id));
    // 26/11/2026 (Núcleo v14.98) — o PEDIDO vai na peça, nos dois corpos: o consumo de tecido é
    // planejado no pedido inteiro (peças de ambientes diferentes dividem o rolo, uma largura por
    // ambiente) e nunca entre pedidos diferentes — "Sala" de dois pedidos não é o mesmo ambiente.
    // Núcleo anterior à v14.98 ignora o campo.
    if (item.pedido) {
      corpo.pedido = String(item.pedido);
      if (reserva) reserva.pedido = String(item.pedido);
    }
    // não enumeráveis: não vão ao Núcleo (JSON) — pedido (blocos), reserva e venda (conferência)
    Object.defineProperty(corpo, '__pedido', { value: item.pedido, enumerable: false });
    Object.defineProperty(corpo, '__reserva', { value: reserva, enumerable: false });
    Object.defineProperty(corpo, '__venda', { value: venda, enumerable: false });
    Object.defineProperty(corpo, '__numero', { value: peca.numero, enumerable: false });
    payload.push(corpo);
  }
  return { pedidos: lista, itens, pecas, payload, itens_sem_spec: [...semSpec], itens_sem_cotacao: [...semCotacao] };
}

/**
 * UM bloco no Núcleo com a CONFERÊNCIA contra a venda (25/11/2026 — a regra
 * mora em `nucleo-spec.js calcularComReserva`): 1ª chamada como a venda; peça
 * que não calculou, ou calculou OUTRA estrutura que a vendida, volta pela
 * RESERVA (os códigos gravados na venda). No caso normal é uma chamada só.
 * @returns { data, decisoes: Map ref → { usar, motivo, nota } } — `data` null = Núcleo não respondeu
 */
export async function calcularBloco(bloco, extras = null) {
  return calcularComReserva(
    bloco.map((c) => ({ corpo: c, reserva: c.__reserva || null, venda: c.__venda || null })),
    extras ? (pecas) => buscarListaMateriais(pecas, extras) : buscarListaMateriais,
  );
}

/** chave de agregação de uma linha de material (a mesma do Núcleo) */
const chave = (m) => `${m.tipo}::${m.sku || String(m.descricao || '').toLowerCase()}`;

// O Núcleo limita as peças por chamada (`lote_grande`: 300 até a v14.94; 2.000 desde a
// v14.95). A P1 (necessidade do horizonte) junta muitos pedidos → blocos de até LOTE_MAX
// peças, fechados na FRONTEIRA DO PEDIDO, e os blocos são MESCLADOS: materiais por chave
// (qtd/peças somadas, refs e origens unidas), tecido por coleção × cor × rolo, perfis por
// componente, tubos por Ø — metros/bobinas/barras/sobras SOMADOS por bloco (o aninhamento
// e o encaixe de barras não cruzam blocos: pode sobrar 1 bobina/barra a mais).
//
// 26/11/2026 — o PEDIDO NUNCA É PARTIDO (até o teto do Núcleo, LOTE_PEDIDO_MAX): o consumo de
// tecido é planejado no pedido inteiro, com UMA largura de rolo por ambiente (Núcleo v14.98) —
// um pedido de 300 peças partido em dois blocos teria dois planos e o mesmo ambiente poderia
// sair de larguras diferentes. Pedido maior que LOTE_MAX vai sozinho no seu bloco; só acima de
// LOTE_PEDIDO_MAX ele se divide (aí o aviso do lote em blocos vale para ele).
export const LOTE_MAX = 250;
export const LOTE_PEDIDO_MAX = 2000;
export function dividirEmBlocos(payload, max = LOTE_MAX, maxPedido = LOTE_PEDIDO_MAX) {
  // agrupa por pedido (na ordem em que cada pedido aparece) — as peças vêm por item, e itens de
  // duas liberações simultâneas podem se intercalar
  const porPedido = new Map();
  for (const pc of payload) {
    const ped = String(pc.__pedido || '');
    if (!porPedido.has(ped)) porPedido.set(ped, []);
    porPedido.get(ped).push(pc);
  }
  const blocos = [];
  let atual = [];
  const fechar = () => { if (atual.length) { blocos.push(atual); atual = []; } };
  for (const pecas of porPedido.values()) {
    if (pecas.length > maxPedido) {               // passa do teto do Núcleo: só aí o pedido se divide
      fechar();
      for (let k = 0; k < pecas.length; k += maxPedido) blocos.push(pecas.slice(k, k + maxPedido));
      continue;
    }
    if (atual.length && atual.length + pecas.length > max) fechar();   // o pedido não cabe inteiro neste bloco
    atual.push(...pecas);
    if (atual.length >= max) fechar();            // pedido grande (ou bloco cheio) segue sozinho
  }
  fechar();
  return blocos;
}
const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
function somar(mapa, k, linha, campos, listas) {
  if (!mapa.has(k)) { mapa.set(k, { ...linha }); for (const l of listas) mapa.get(k)[l] = [...(linha[l] || [])]; return; }
  const a = mapa.get(k);
  for (const c of campos) { if (a[c] == null && linha[c] == null) continue; a[c] = r4((Number(a[c]) || 0) + (Number(linha[c]) || 0)); }
  for (const l of listas) for (const x of (linha[l] || [])) if (!a[l].includes(x)) a[l].push(x);
}
/** mescla as respostas (data) de vários blocos numa só */
export function mesclarRespostas(blocos) {
  if (blocos.length === 1) return blocos[0];
  const out = { pecas: [], avisos: [], totais: { pecas: 0, pecas_ok: 0, pecas_erro: 0, avulsos: 0 }, parametros: blocos[0].parametros };
  const mat = new Map(), tec = new Map(), perf = new Map(), tub = new Map();
  for (const d of blocos) {
    out.pecas.push(...(d.pecas || []));
    for (const a of (d.avisos || [])) if (!out.avisos.includes(a)) out.avisos.push(a);
    for (const k of Object.keys(out.totais)) out.totais[k] += Number(d.totais?.[k]) || 0;
    for (const m of (d.materiais || [])) somar(mat, chave(m), m, ['qtd', 'pecas'], ['refs', 'origens']);
    for (const t of (d.tecido || [])) somar(tec, `${t.colecao}::${t.cor || ''}::${t.largura_rolo || ''}`, t, ['metros', 'bobinas', 'sobra', 'pecas', 'bobinas_por_metros', 'faixas'], ['refs']); // + rolo a rolo (Núcleo v14.100)
    for (const x of (d.perfis || [])) somar(perf, `${x.sku || x.componente}`, x, ['cortes', 'metros', 'barras', 'sobra_m'], ['refs']);
    for (const t of (d.tubos || [])) somar(tub, `${t.tubo}::${t.corte || ''}`, t, ['cortes', 'metros', 'barras'], []);
  }
  out.materiais = [...mat.values()];
  out.tecido = [...tec.values()];
  out.tecido_totais = { metros: r4(out.tecido.reduce((s, t) => s + (Number(t.metros) || 0), 0)), bobinas: out.tecido.reduce((s, t) => s + (Number(t.bobinas) || 0), 0) };
  out.perfis = [...perf.values()];
  out.perfis_totais = { barras: out.perfis.reduce((s, x) => s + (Number(x.barras) || 0), 0), metros: r4(out.perfis.reduce((s, x) => s + (Number(x.metros) || 0), 0)) };
  out.tubos = [...tub.values()];
  // Núcleo v14.98 — plano de corte do tecido: um por pedido × tecido (os blocos fecham na fronteira do pedido)
  out.plano_tecido = blocos.flatMap((d) => d.plano_tecido || []);
  out.avisos.push(`Lote de ${out.totais.pecas} peças calculado em ${blocos.length} blocos (cada pedido inteiro num bloco): bobinas e barras somadas por bloco — pode sobrar uma a mais do que num cálculo único.`);
  return out;
}

/**
 * Lista de materiais dos pedidos. `{ habilitado, motivo?, pedidos, avisos,
 * data, por_item: { [item_id]: { pecas: n, materiais: [] } }, itens_sem_spec }`.
 */
export async function listaMateriaisDosPedidos(pedidos, opts = {}) {
  const m = await montarPayloadPedidos(pedidos, opts);
  const out = {
    pedidos: m.pedidos, habilitado: listaMateriaisHabilitado(), motivo: null,
    itens: m.itens.length, pecas: m.pecas.length, itens_sem_spec: m.itens_sem_spec,
    itens_sem_cotacao: m.itens_sem_cotacao, reservas: [],
    avisos: [], data: null, por_item: {},
  };
  if (!out.habilitado) {
    out.motivo = 'Integração com o Núcleo de Produtos não configurada (PRODUTOS_SERVICE_KEY) — lista de materiais indisponível';
    return out;
  }
  if (!m.payload.length) { out.motivo = 'Pedido sem peças cadastradas'; return out; }
  if (m.itens_sem_spec.length) {
    out.avisos.push(`${m.itens_sem_spec.length} item(ns) sem a especificação do Comercial (pedido anterior ao planejamento ou entrada manual) — a lista usa só produto/coleção/medidas desses itens.`);
  }
  if (m.itens_sem_cotacao.length) {
    out.avisos.push(`${m.itens_sem_cotacao.length} item(ns) liberados antes de o Comercial informar como a peça foi cotada (seleção automática / somente tecido) — a lista desses itens usa a estrutura gravada na venda. Complete com: node bin/completar-spec-nucleo.js`);
  }
  // blocos em PARALELO (até 3 por vez — o Núcleo é Express, aguenta; o tempo de
  // parede cai a ~1/3 num horizonte de 500+ peças)
  const blocos = dividirEmBlocos(m.payload);
  // 07/12/2026 — ESTOQUE DE TECIDO: com `opts.rolos` (o lote de produção e a Ficha de UM pedido) o Núcleo recebe
  // os rolos que o plano deste pedido pode usar (cada um com o que tem livre — o rolo menos o que os OUTROS
  // pedidos reservaram) e planeja por ROLO FÍSICO: o cômodo inteiro num rolo, o estoque antes da compra. Só com
  // UM pedido num bloco só (dois blocos usariam o mesmo rolo duas vezes); estoque vazio = nada é enviado.
  let extras = null;
  if (opts.rolos && m.pedidos.length === 1) {
    // falha ao LER o estoque/a divisão NÃO vira "sem estoque" em silêncio: o plano sai pelos rolos a comprar, com
    // aviso, e `estoque_falhou` impede a emissão (emitir agora apagaria as reservas do pedido)
    const falhaDoEstoque = (oque, e) => {
      out.estoque_falhou = `não foi possível ler ${oque} (${(e && e.message) || e})`;
      out.avisos.push(`ATENÇÃO: ${out.estoque_falhou} — o plano do tecido saiu SEM os rolos do estoque. Não emita o plano agora; tente de novo em instantes.`);
    };
    const rolos = Array.isArray(opts.rolos) ? opts.rolos
      : await rolosDisponiveisParaPedido(m.pedidos[0]).catch((e) => { falhaDoEstoque('o estoque de tecido', e); return null; });
    if (rolos && rolos.length && blocos.length === 1) {
      extras = { rolos };
      out.estoque_tecido = { rolos_enviados: rolos.length };
      // DIVISÃO À MÃO: o rolo que o PCP escolheu para a peça (cômodo maior que um rolo) vai na própria peça
      // (`rolo_fixo`, Núcleo v14.106) — nos dois corpos (como a venda e a reserva)
      const divisao = opts.divisao instanceof Map ? opts.divisao
        : await divisaoDoPedido(m.pedidos[0]).catch((e) => { falhaDoEstoque('a divisão à mão dos rolos', e); extras = null; delete out.estoque_tecido; return new Map(); });
      if (divisao.size) {
        let fixadas = 0;
        for (const c of m.payload) {
          const rid = divisao.get(Number(String(c.ref || '').split(':')[1]));
          if (rid == null) continue;
          c.rolo_fixo = rid;
          if (c.__reserva) c.__reserva.rolo_fixo = rid;
          fixadas += 1;
        }
        out.estoque_tecido.pecas_com_rolo_escolhido = fixadas;
      }
    } else if (rolos && rolos.length) {
      out.avisos.push(`O pedido passa de ${LOTE_PEDIDO_MAX} peças e foi calculado em blocos: o plano do tecido saiu SEM os rolos do estoque (um rolo não pode ser dividido entre dois blocos).`);
    }
  }
  const respostas = new Array(blocos.length).fill(null);
  const decisoes = new Map(); // ref → { usar, motivo, nota } (25/11/2026 — conferência contra a venda)
  for (let i = 0; i < blocos.length; i += 3) {
    const fatia = blocos.slice(i, i + 3);
    const cs = await Promise.all(fatia.map((b) => calcularBloco(b, extras)));
    const rs = cs.map((c) => c.data);
    for (const c of cs) for (const [ref, d] of c.decisoes) decisoes.set(ref, d);
    rs.forEach((r, j) => { respostas[i + j] = r; });
    const falhou = rs.findIndex((r) => !r);
    if (falhou >= 0) {
      out.habilitado = false;
      out.motivo = `Núcleo de Produtos não respondeu a lista de materiais${erroListaMateriais() ? ` (${erroListaMateriais()})` : ''}${blocos.length > 1 ? ` — bloco ${i + falhou + 1}/${blocos.length}` : ''}`;
      return out;
    }
  }
  const resp = mesclarRespostas(respostas);
  out.data = resp;
  out.avisos.push(...(resp.avisos || []));
  // agrega por ITEM do PCP (ref = "item:peca"; cada peça é 1 unidade)
  const porItem = {};
  const corpoPorRef = new Map(m.payload.map((c) => [String(c.ref), c]));
  let trocaSemNucleo = 0; // troca de tela que o Núcleo (anterior à v14.97) devolveu com a estrutura
  for (const pc of (resp.pecas || [])) {
    const [itemId] = String(pc.ref || '').split(':');
    if (!itemId) continue;
    if (!porItem[itemId]) porItem[itemId] = { pecas: 0, pecas_erro: 0, erros: [], materiais: new Map(), avisos: [], notas: [], so_tecido: false };
    const agg = porItem[itemId];
    agg.pecas += 1;
    // 25/11/2026 — o que a conferência contra a venda decidiu para esta peça
    const corpo = corpoPorRef.get(String(pc.ref));
    const dec = decisoes.get(String(pc.ref));
    if (dec && dec.nota) {
      const nota = `Peça ${corpo && corpo.__numero != null ? corpo.__numero : '?'}: ${dec.nota}`;
      if (!agg.notas.includes(nota)) agg.notas.push(nota);
      if (dec.usar === 'reserva') out.reservas.push({ ref: String(pc.ref), pedido: corpo ? corpo.__pedido : null, motivo: dec.motivo, nota });
    }
    if (corpo && corpo.__venda && corpo.__venda.so_tecido) {
      agg.so_tecido = true;
      if (pc.ok && pc.so_tecido !== true && (pc.materiais || []).some((x) => x.tipo !== 'tecido')) trocaSemNucleo += 1;
    }
    if (!pc.ok) { agg.pecas_erro += 1; if (pc.motivo && !agg.erros.includes(pc.motivo)) agg.erros.push(pc.motivo); continue; }
    for (const a of (pc.avisos || [])) if (!agg.avisos.includes(a)) agg.avisos.push(a);
    for (const mat of (pc.materiais || [])) {
      const k = chave(mat);
      if (!agg.materiais.has(k)) agg.materiais.set(k, { ...mat, qtd: 0 });
      agg.materiais.get(k).qtd += Number(mat.qtd) || 0;
    }
  }
  if (out.reservas.length) {
    out.avisos.push(`${out.reservas.length} peça(s) listada(s) pelos códigos gravados na venda (o Núcleo de hoje não reproduz a seleção da venda — tipo de peça, coleção ou tabela de limites mudaram): veja a nota no item, na Ficha do pedido.`);
  }
  if (trocaSemNucleo) {
    out.avisos.push(`${trocaSemNucleo} peça(s) de TROCA DE TELA (somente tecido) vieram com a estrutura na lista — o Núcleo de Produtos precisa da v14.97 (aplicar-v14-97 no repo produtos) para listar só o tecido.`);
  }
  for (const [k, v] of Object.entries(porItem)) {
    if (v.so_tecido) v.notas.unshift('SOMENTE TECIDO (troca de tela) — a venda cobrou só a tela: a lista traz só o tecido.');
    out.por_item[k] = {
      pecas: v.pecas, pecas_erro: v.pecas_erro, erros: v.erros, avisos: v.avisos, notas: v.notas, so_tecido: v.so_tecido,
      materiais: [...v.materiais.values()]
        .map((x) => ({ ...x, qtd: Math.round(x.qtd * 10000) / 10000 }))
        .sort((a, b) => (a.tipo === b.tipo ? b.qtd - a.qtd : String(a.tipo).localeCompare(String(b.tipo)))),
    };
  }
  return out;
}

// ─── P3 do planejamento (06/11/2026) — sku do COMPRAS por linha de material ─────
// O de-para do Compras (`produtos.nucleo_sku`) é o sku do Núcleo: componente =
// sku do componente; TECIDO POR COR = `<sku do tecido>:<COR>` (sem cor = só o sku).
export function skuCompras(mat) {
  if (!mat || !mat.sku) return null;
  if (mat.tipo === 'tecido') {
    const cor = mat.cor || (mat.extra && mat.extra.cor) || null;
    return cor ? `${mat.sku}:${String(cor).trim().toUpperCase()}` : String(mat.sku);
  }
  return String(mat.sku);
}

/**
 * Materiais de UMA peça (para a baixa de produção na 1ª bipagem): consulta o
 * Núcleo só com essa peça. Devolve { pedido, ref, itens:[{sku, quantidade,
 * descricao, un}], sem_sku:[descricao] } ou null (Núcleo fora / peça não cota).
 */
export async function materiaisDaPecaParaBaixa(pecaId) {
  const { rows } = await q(`SELECT pp.id, i.pedido FROM pcp_pecas pp JOIN pcp_itens i ON i.id = pp.item_id WHERE pp.id = $1`, [Number(pecaId)]);
  if (!rows[0]) return null;
  const m = await montarPayloadPedidos([rows[0].pedido]);
  const ref = `${m.pecas.find((p) => Number(p.id) === Number(pecaId))?.item_id}:${pecaId}`;
  const corpo = m.payload.find((pc) => pc.ref === ref);
  if (!corpo) return null;
  // a MESMA conferência da lista (como a venda › reserva): a baixa sai do que a Ficha mostrou
  const { data: resp } = await calcularBloco([corpo]);
  const pc = resp && Array.isArray(resp.pecas) ? resp.pecas[0] : null;
  if (!pc || !pc.ok) return null;
  const agg = new Map(); const semSku = [];
  for (const mat of (pc.materiais || [])) {
    if (mat.tipo === 'servico' || !(Number(mat.qtd) > 0)) continue;
    const sku = skuCompras(mat);
    if (!sku) { semSku.push(mat.descricao || '?'); continue; }
    if (!agg.has(sku)) agg.set(sku, { sku, quantidade: 0, descricao: mat.descricao || sku, un: mat.un || null });
    agg.get(sku).quantidade = Math.round((agg.get(sku).quantidade + Number(mat.qtd)) * 10000) / 10000;
  }
  return { pedido: rows[0].pedido, ref, itens: [...agg.values()], sem_sku: semSku };
}
