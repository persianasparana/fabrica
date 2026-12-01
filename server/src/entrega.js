// 30/11/2026 — DATA DE ENTREGA do pedido no PCP (módulo puro, sem banco).
//
// Pedido do cliente (30/11): "percebi que eu não consegui selecionar uma data de entrega na hora de virar
// pedido, só a quantidade de dias, eu preciso ter como fazer isso, além do mais o PCP precisa dessa
// informação, além de poder alterar (com justificativa) o prazo de entrega".
//
// O dono da data é o COMERCIAL (v2.146.0): ela é escolhida ao virar pedido (ou nasce na aprovação do
// Financeiro = aprovação + dias) e muda só com JUSTIFICATIVA (PATCH /pedidos/:id/entrega). O PCP:
//   • recebe a data na liberação (`entregaPrometida` do GET /pedidos/:id) — é a `data_cliente` dos itens;
//   • altera pela tela Editar Pedido, com justificativa — a Fábrica chama o Comercial e só então grava;
//   • acompanha as mudanças feitas no Comercial (sincronização periódica — entrega-sync.js).
// Pedido SEM vínculo com o Comercial (manual/legado) continua com a data livre, como sempre.

export const JUSTIFICATIVA_MINIMA = 5;
const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** YYYY-MM-DD de calendário de verdade */
export function dataValida(s) {
  const m = RE.exec(String(s ?? ''));
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** Date → YYYY-MM-DD na data LOCAL (às 22h de Curitiba a data não pode pular de dia) */
export function isoLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function somarDiasISO(iso, n) {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * A data de entrega de um pedido do Comercial (detalhe do GET /pedidos/:id ou linha do GET /pedidos):
 *   1) `entregaPrometida.data` (Comercial v2.146.0 — a regra única de lá);
 *   2) `dataEntregaPrometida` (a coluna; a lista do Comercial não traz o eco calculado);
 *   3) Comercial anterior: aprovação do Financeiro (data LOCAL) + prazo em dias — o cálculo de sempre,
 *      sem o pulo de dia do UTC.
 * Devolve { data, origem: 'comercial' | 'calculada' | null }.
 */
export function dataDoPedidoComercial(p) {
  if (!p || typeof p !== 'object') return { data: null, origem: null };
  const eco = p.entregaPrometida && p.entregaPrometida.data;
  if (eco && dataValida(String(eco).slice(0, 10)) && p.entregaPrometida.origem !== 'previsao') {
    return { data: String(eco).slice(0, 10), origem: 'comercial' };
  }
  const col = p.dataEntregaPrometida ? String(p.dataEntregaPrometida).slice(0, 10) : '';
  if (col && dataValida(col)) return { data: col, origem: 'comercial' };
  if (p.aprovadoFinanceiroEm && p.prazoEntregaDias != null && Number.isFinite(Number(p.prazoEntregaDias))) {
    const aprovado = new Date(p.aprovadoFinanceiroEm);
    if (!Number.isNaN(aprovado.getTime())) {
      return { data: somarDiasISO(isoLocal(aprovado), Math.max(0, Math.floor(Number(p.prazoEntregaDias)))), origem: 'calculada' };
    }
  }
  return { data: null, origem: null };
}

/**
 * Pedido do Comercial: a data muda só pelo Comercial, com justificativa. Pedido manual/legado: livre.
 * `info` = a linha de pcp_pedido_info (null para pedido manual).
 */
export function entregaPeloComercial(pedido, info) {
  return /^PED-/i.test(String(pedido || '').trim()) && Boolean(info && info.comercial_id);
}

/**
 * Valida o pedido de alteração vindo da tela: data (YYYY-MM-DD, hoje ou depois) e justificativa.
 * Devolve null quando está bom; senão a mensagem.
 */
export function validarAlteracao({ data, motivo }, hojeISO) {
  if (!dataValida(String(data ?? '').slice(0, 10))) return 'Informe a nova data de entrega (AAAA-MM-DD).';
  if (String(data).slice(0, 10) < hojeISO) return 'A nova data de entrega já passou — informe hoje ou uma data futura.';
  if (String(motivo ?? '').trim().length < JUSTIFICATIVA_MINIMA) return 'Escreva a justificativa da alteração — ela vai para o histórico do pedido no Comercial.';
  return null;
}

/**
 * Sincronização: dos itens do pedido, quais ACOMPANHAM a data do pedido (e mudam junto)?
 *   • `dataAnterior` (pcp_pedido_info.data_entrega) conhecida → os itens sem data ou com ela; o item que o
 *     PCP marcou com outra data (pedido manual/legado, antes desta versão) fica como está;
 *   • sem `dataAnterior` (pedido liberado antes desta versão) → todos (a data do Comercial passou a valer).
 * `itens` = [{ id, data_cliente }]. Devolve os ids.
 */
export function itensQueAcompanham(itens, dataAnterior) {
  const lista = Array.isArray(itens) ? itens : [];
  if (!dataAnterior) return lista.map((i) => i.id);
  return lista.filter((i) => !i.data_cliente || String(i.data_cliente).slice(0, 10) === dataAnterior).map((i) => i.id);
}

/** status do Comercial em que o pedido está (ou pode estar) na fila do PCP — o que a sincronização lê */
export const STATUS_NA_PRODUCAO = ['EM_ANALISE_PCP', 'LIBERADO_PRODUCAO', 'EM_PRODUCAO', 'EMBALADO', 'NA_EXPEDICAO', 'INSTALACAO_AGENDADA', 'DEVOLVIDO_PCP'];
