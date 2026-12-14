/**
 * A ESPECIFICAÇÃO COMPLETA de cada peça no lote de produção (`GET /api/pcp/pedido/producao`) — 14/12/2026, o documento
 * 4 · Entrega e instalação (pedido do cliente de 08/12: "preciso das informações completas de cada produto").
 *
 * Calculada NA HORA pelo item do PCP (`especificacao-peca.js`, puro) e acrescentada DEPOIS do plano (a rota chama
 * `comEspecificacao` sobre o que `producaoDoPedidoEmitida` devolveu): ela NÃO entra no retrato do plano emitido, então
 *   · vale para o plano JÁ emitido, sem reemitir (o documento mostra o item como está agora — depois de um "recarregar
 *     o pedido", por exemplo);
 *   · "Conferir com o plano de agora" não acusa diferença por causa dela (a comparação é feita antes, sem ela);
 *   · peça do retrato que saiu da fila fica sem a chave (o documento mostra o básico, como antes).
 * Chave ADITIVA em cada peça: `especificacao: [{ rotulo, texto, destaque? }]`.
 */
import { q } from './db.js';
import { especificacaoDaPeca, precisaDosRotulos, rotulosVazios } from './especificacao-peca.js';
import { buscarRotulosDasOpcoes } from './produtos-client.js';

/**
 * PURO — o lote com a especificação em cada peça. `itens` = linhas de `pcp_itens` (produto, colecao, cor_tecido,
 * cor_perfil, acionamento, observacoes, atributos, spec_nucleo); `pecas` = `[{ id, item_id, medidas }]`.
 * Devolve um objeto NOVO (o `doc` não é tocado).
 */
export function especificacaoNasPecas(doc, { itens = [], pecas = [], rotulos = rotulosVazios() } = {}) {
  if (!doc || !Array.isArray(doc.pecas) || !doc.pecas.length) return doc;
  const item = new Map((itens || []).map((i) => [Number(i.id), i]));
  const peca = new Map((pecas || []).map((p) => [Number(p.id), p]));
  return {
    ...doc,
    pecas: doc.pecas.map((p) => {
      const pc = peca.get(Number(p.id));
      const it = pc ? item.get(Number(pc.item_id)) : null;
      return it ? { ...p, especificacao: especificacaoDaPeca({ item: it, medidas: pc.medidas, produtoNome: p.produto_nome, rotulos }) } : p;
    }),
  };
}

/**
 * O lote do pedido com a especificação de cada peça (lê os itens e as medidas das peças; os nomes das opções vêm do
 * Núcleo só quando alguma peça tem opção gravada como código). Nunca derruba o lote: qualquer falha devolve o `doc`.
 */
export async function comEspecificacao(doc, pedido, { exec = q, rotulosDe = buscarRotulosDasOpcoes } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo || !doc || !Array.isArray(doc.pecas) || !doc.pecas.length) return doc;
  try {
    const [{ rows: itens }, { rows: pecas }] = await Promise.all([
      exec(`SELECT id, produto, colecao, cor_tecido, cor_perfil, acionamento, observacoes, atributos, spec_nucleo
              FROM pcp_itens WHERE pedido = $1`, [codigo]),
      exec(`SELECT p.id, p.item_id, p.medidas FROM pcp_pecas p JOIN pcp_itens i ON i.id = p.item_id WHERE i.pedido = $1`, [codigo]),
    ]);
    const rotulos = precisaDosRotulos(itens.map((i) => i.spec_nucleo))
      ? await Promise.resolve().then(rotulosDe).catch(() => rotulosVazios())
      : rotulosVazios();
    return especificacaoNasPecas(doc, { itens, pecas, rotulos });
  } catch (e) {
    console.warn(`[especificacao] lote do ${codigo} sem a especificação das peças: ${e.message}`);
    return doc;
  }
}
