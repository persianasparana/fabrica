/**
 * O CAMINHO DE CADA PEÇA ATÉ A EMBALAGEM (15/12/2026, 2026.12.15b) — a regra ÚNICA de "por quais setores a peça passa".
 * Parte PURA (sem banco; testes em `test/caminho-producao.test.mjs`). Quem usa: a previsão de conclusão e as contagens do que
 * falta (`previsao.js`) e a baixa manual da embalagem (`baixa-embalagem.js`) — as três contam as MESMAS etapas.
 *
 * Pedido do cliente (15/12): *"a baixa da embalagem eu preciso fazer manual devido ainda não ter um computador na embalagem"* —
 * decisão dele: a baixa da embalagem por parte (e por peça) pelo Lote de produção, fechando JUNTO as etapas anteriores que não
 * foram bipadas (Montagem, Fechamento).
 *
 * O CAMINHO de uma peça, na ordem do cadastro de setores:
 *   · o CORTE — o(s) setor(es) em que cada coisa que a peça tem para cortar (tecido · perfis) é cortada (`setoresDaBaixa.daPeca`
 *     — o mesmo da baixa do Já cortado e da previsão);
 *   · DEPOIS do corte, até a Embalagem — com a Embalagem no roteiro da Estrutura, os setores do roteiro (o caminho cadastrado);
 *     sem ela (roteiro vazio, ou só com os setores de corte — o cadastro de produção em 04/12), os setores da fábrica que não são
 *     de corte, na ordem do cadastro, até a Embalagem (Montagem → Fechamento → Embalagem) — a premissa da previsão.
 * A EMBALAGEM: o setor (que não é de corte) de nome "Embalagem…" › o de status "final" (o fim dele dá baixa na bipagem) › o
 * último setor da fábrica que não é de corte.
 *
 * E o ROTEIRO que a bipagem não consegue seguir (`problemasDoRoteiro`): dependência circular, setor que não existe, ou sem a
 * Embalagem — o aviso da Visão geral e a lista da conferência do deploy.
 */
import { setoresDaBaixa } from './corte-feito.js';
import { oQueOSetorCorta } from './producao.js';

const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** os setores na ordem do cadastro (ordem, depois id) */
const ordenados = (setores) => [...(setores || [])].sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || Number(a.id) - Number(b.id));
/** os ids do roteiro (aceita [id] ou [{ setor_id }]) */
export const idsDoRoteiro = (roteiro) => (Array.isArray(roteiro) ? roteiro : [])
  .map((x) => Number(x && typeof x === 'object' ? x.setor_id : x)).filter((x) => Number.isFinite(x) && x > 0);

/**
 * O SETOR DA EMBALAGEM da fábrica (o fim da linha — a baixa da embalagem é a baixa da peça).
 * @param setores [{ id, nome, ordem, ordem_corte, final? }] (ativos) · setoresCorte  o parâmetro `setores_de_corte`
 * @returns { id, nome, pelo: 'nome' | 'status_final' | 'ultimo' } | null (a fábrica só tem setores de corte)
 */
export function setorDaEmbalagem(setores, setoresCorte = null) {
  const st = setoresDaBaixa(setores, setoresCorte);
  const naoCorte = ordenados(setores).filter((s) => !st.ids.includes(Number(s.id)));
  if (!naoCorte.length) return null;
  const sai = (s, pelo) => ({ id: Number(s.id), nome: s.nome, pelo });
  const porNome = naoCorte.filter((s) => /embala/.test(norm(s.nome)));
  if (porNome.length) return sai(porNome[porNome.length - 1], 'nome');
  const finais = naoCorte.filter((s) => s.final === true);
  if (finais.length) return sai(finais[0], 'status_final');
  return sai(naoCorte[naoCorte.length - 1], 'ultimo');
}

/**
 * O que o caminho de toda peça precisa da fábrica (montado uma vez por pedido).
 * @returns { st, embalagem, posicao: Map(id → nº de ordem), nome: Map(id → nome), ehCorte(id), depoisDaFabrica: [ids] }
 */
export function contextoDoCaminho(setores, { setoresCorte = null } = {}) {
  const st = setoresDaBaixa(setores, setoresCorte);
  const ord = ordenados(setores);
  const posicao = new Map(ord.map((s, i) => [Number(s.id), i]));
  const nome = new Map(ord.map((s) => [Number(s.id), s.nome]));
  const embalagem = setorDaEmbalagem(setores, setoresCorte);
  const limite = embalagem ? posicao.get(embalagem.id) : Infinity;
  const ehCorte = (sid) => st.ids.includes(Number(sid));
  // depois do corte, até a Embalagem: os setores da fábrica que não são de corte, na ordem do cadastro
  const depoisDaFabrica = ord.filter((s) => !ehCorte(s.id) && posicao.get(Number(s.id)) <= limite).map((s) => Number(s.id));
  return { st, embalagem, posicao, nome, ehCorte, depoisDaFabrica, ordem: ord };
}

/**
 * O SETOR DA MONTAGEM (a baixa à mão "até a Montagem", 2026.12.15c): o 1º setor que não é de corte com "montag" no nome, antes da
 * Embalagem. null = a fábrica não tem.
 * @returns { id, nome, depois: [ids dos setores que não são de corte depois dela — o que a peça faz quando "segue adiante"] } | null
 */
export function setorDaMontagem(ctx) {
  const pos = (sid) => (ctx.posicao.has(Number(sid)) ? ctx.posicao.get(Number(sid)) : Infinity);
  const limite = ctx.embalagem ? pos(ctx.embalagem.id) : Infinity;
  const s = (ctx.ordem || []).find((x) => !ctx.ehCorte(x.id) && /montag/.test(norm(x.nome)) && pos(x.id) < limite);
  if (!s) return null;
  const depois = (ctx.ordem || []).filter((x) => !ctx.ehCorte(x.id) && pos(x.id) > pos(s.id)).map((x) => Number(x.id));
  return { id: Number(s.id), nome: s.nome, depois };
}

/**
 * O CAMINHO da peça até a Embalagem.
 * @param p.roteiro  o roteiro da peça (ids ou { setor_id }) — o da Estrutura ligada ao item, ou o da linha (`filaDoPedido`)
 * @param p.precisa  o que a peça tem para cortar ({ tecido, perfis }, do plano); null = os dois (o lado seguro)
 * @returns { corte: [{ id, coisas: ['tecido' | 'perfis'] }], depois: [ids], pelo: 'roteiro' | 'fabrica' | 'suposto' }
 *   `pelo`: 'roteiro' = a Embalagem está no roteiro (vale o caminho cadastrado); 'fabrica' = sem roteiro; 'suposto' = o roteiro
 *   existe mas não chega à Embalagem (vale a premissa: os setores da fábrica depois do corte) — a tela avisa.
 */
export function caminhoDaPeca({ roteiro = [], precisa = null } = {}, ctx) {
  const rot = idsDoRoteiro(roteiro);
  const p = precisa || { tecido: true, perfis: true };
  const corte = [];
  for (const coisa of ['tecido', 'perfis']) {
    if (!p[coisa]) continue;
    for (const sid of ctx.st.daPeca(rot, coisa)) {
      let c = corte.find((x) => x.id === Number(sid));
      if (!c) { c = { id: Number(sid), coisas: [] }; corte.push(c); }
      c.coisas.push(coisa);
    }
  }
  const pos = (sid) => (ctx.posicao.has(sid) ? ctx.posicao.get(sid) : Infinity);
  corte.sort((a, b) => pos(a.id) - pos(b.id));
  const emb = ctx.embalagem ? ctx.embalagem.id : null;
  const temEmb = emb != null && rot.includes(emb);
  const depois = temEmb
    ? [...new Set(rot)].filter((sid) => !ctx.ehCorte(sid) && ctx.posicao.has(sid) && pos(sid) <= pos(emb)).sort((a, b) => pos(a) - pos(b))
    : depoisSemEmbalagem(rot, ctx);
  return { corte, depois, pelo: temEmb ? 'roteiro' : (rot.length ? 'suposto' : 'fabrica') };
}

/**
 * DEPOIS do corte quando o roteiro não chega à Embalagem: o roteiro só de CÉLULAS (o setor que faz o produto inteiro — PH50,
 * Cortina…) vai direto à Embalagem (com os setores que não são de corte que o roteiro tiver); os demais (vazio, ou só os cortes
 * do rolô), os setores da fábrica depois do corte — Montagem → Fechamento → Embalagem. Nunca um setor que a peça não usa.
 */
export function depoisSemEmbalagem(roteiro, ctx) {
  const rot = idsDoRoteiro(roteiro);
  const cortes = rot.filter((sid) => ctx.ehCorte(sid) && ctx.nome.has(sid));
  const soCelulas = cortes.length > 0 && cortes.every((sid) => oQueOSetorCorta(ctx.nome.get(sid)) === 'tudo');
  if (!soCelulas || !ctx.embalagem) return ctx.depoisDaFabrica.slice();
  const pos = (sid) => (ctx.posicao.has(sid) ? ctx.posicao.get(sid) : Infinity);
  const emb = ctx.embalagem.id;
  const proprios = rot.filter((sid) => !ctx.ehCorte(sid) && ctx.posicao.has(sid) && pos(sid) <= pos(emb));
  return [...new Set([...proprios, emb])].sort((a, b) => pos(a) - pos(b));
}

/** os setores do caminho: o corte e, depois dele, os setores até a Embalagem (cada parte na ordem do cadastro — a célula de um
 *  produto, que no cadastro vem depois da Embalagem, fica no corte, antes dela) */
export function setoresDoCaminho(caminho, ctx) {
  return [...new Set([...caminho.corte.map((c) => c.id), ...caminho.depois])];
}

/**
 * O ROTEIRO que a bipagem não consegue seguir até a Embalagem (o aviso da Visão geral e a lista da conferência do deploy):
 *   · `ciclo` — dependência circular (A depende de B e B de A): a bipagem não consegue começar nenhum dos dois;
 *   · `setor_inexistente` — setor (no roteiro ou numa dependência) que não está no cadastro de setores ativos;
 *   · `sem_embalagem` — o roteiro não chega à Embalagem: a bipagem recusa os setores que não estão nele.
 * Roteiro vazio não é problema (a bipagem aceita qualquer setor). Não muda cadastro nenhum.
 * @param roteiro  [{ setor_id, depende_de: [ids] }] (o da Estrutura) ou [ids] (a linha: sequencial)
 * @param o.faltam  os NOMES do caminho por linha que não batem com setor ativo (`roteirosDasLinhas`) — a linha guarda nomes
 * @returns { vazio, problemas: [{ tipo, texto, setores: [nomes] }], sugestao: string | null }
 */
export function problemasDoRoteiro(roteiro, ctx, { faltam = [] } = {}) {
  const lista = Array.isArray(roteiro) ? roteiro : [];
  const semNome = [...new Set((faltam || []).map((x) => String(x).trim()).filter(Boolean))];
  const passos = lista.map((x, i) => (x && typeof x === 'object'
    ? { id: Number(x.setor_id), dep: (Array.isArray(x.depende_de) ? x.depende_de : []).map(Number) }
    : { id: Number(x), dep: i > 0 ? [Number(lista[i - 1])] : [] }))
    .filter((x) => Number.isFinite(x.id) && x.id > 0);
  if (!passos.length && !semNome.length) return { vazio: true, problemas: [], sugestao: null };
  const nomeDe = (sid) => ctx.nome.get(Number(sid)) || `setor #${sid}`;
  const problemas = [];
  // 1) setor que não existe (o passo ou uma dependência; na linha, o nome que não bate com setor ativo)
  const inexistentes = [...new Set([...passos.map((x) => x.id), ...passos.flatMap((x) => x.dep)].filter((sid) => !ctx.nome.has(sid)))].map((sid) => `#${sid}`);
  const naoExistem = [...semNome.map((n) => `«${n}»`), ...inexistentes];
  if (naoExistem.length) problemas.push({ tipo: 'setor_inexistente', setores: [...semNome, ...inexistentes], texto: `${naoExistem.length > 1 ? 'os setores' : 'o setor'} ${naoExistem.join(', ')} ${naoExistem.length > 1 ? 'não existem' : 'não existe'} no cadastro de setores (a peça não passa por ${naoExistem.length > 1 ? 'eles' : 'ele'} na bipagem)` });
  // 2) dependência circular (busca em profundidade; cada ciclo uma vez)
  const dep = new Map(passos.map((x) => [x.id, x.dep.filter((d) => d !== x.id)]));
  const ciclos = []; const vistos = new Set();
  const estado = new Map(); // 1 = no caminho, 2 = terminado
  const pilha = [];
  const dfs = (v) => {
    estado.set(v, 1); pilha.push(v);
    for (const w of dep.get(v) || []) {
      if (!dep.has(w)) continue;
      if (estado.get(w) === 1) {
        const ciclo = pilha.slice(pilha.indexOf(w));
        const chave = [...ciclo].sort((a, b) => a - b).join(',');
        if (!vistos.has(chave)) { vistos.add(chave); ciclos.push(ciclo); }
      } else if (!estado.get(w)) dfs(w);
    }
    pilha.pop(); estado.set(v, 2);
  };
  for (const x of passos) if (!estado.get(x.id)) dfs(x.id);
  for (const c of ciclos) {
    const nomes = c.map(nomeDe);
    problemas.push({ tipo: 'ciclo', setores: nomes, texto: `dependência circular — ${nomes.length === 2 ? `«${nomes[0]}» depende de «${nomes[1]}» e «${nomes[1]}» depende de «${nomes[0]}»` : nomes.map((n) => `«${n}»`).join(' → ') + ` → «${nomes[0]}»`} (a bipagem não consegue começar ${nomes.length === 2 ? 'nenhum dos dois' : 'nenhum deles'})` });
  }
  // 3) sem a Embalagem
  const emb = ctx.embalagem;
  if (emb && !passos.some((x) => x.id === emb.id)) {
    // os setores que a peça precisa depois do corte e o roteiro não tem (o mesmo caminho da baixa da embalagem e da previsão)
    const fora = depoisSemEmbalagem(passos.map((x) => x.id), ctx).filter((sid) => !passos.some((x) => x.id === sid)).map(nomeDe);
    problemas.push({ tipo: 'sem_embalagem', setores: fora, texto: `não chega à ${emb.nome} — a bipagem recusa ${fora.length ? fora.map((n) => `«${n}»`).join(', ') : `«${emb.nome}»`} nas peças que seguem este roteiro ("Este setor não faz parte do roteiro deste produto")` });
  }
  return { vazio: false, problemas, sugestao: problemas.length ? sugestaoDeRoteiro(passos.map((x) => x.id), ctx) : null };
}

/**
 * A SUGESTÃO de roteiro, em palavras: os setores de corte do roteiro sem depender um do outro; depois os setores da fábrica até
 * a Embalagem, cada um dependendo do anterior (o primeiro, dos cortes). Quando o roteiro só tem células (o setor que faz o produto
 * inteiro — PH50, Cortina…), a célula e, depois dela, a Embalagem.
 */
export function sugestaoDeRoteiro(ids, ctx) {
  const nomeDe = (sid) => ctx.nome.get(Number(sid)) || `setor #${sid}`;
  const cortes = [...new Set(ids)].filter((sid) => ctx.ehCorte(sid) && ctx.nome.has(sid)).sort((a, b) => ctx.posicao.get(a) - ctx.posicao.get(b));
  const soCelulas = cortes.length > 0 && cortes.every((sid) => oQueOSetorCorta(nomeDe(sid)) === 'tudo');
  const emb = ctx.embalagem;
  if (!emb) return null;
  const depois = soCelulas ? [emb.id] : ctx.depoisDaFabrica;
  const partes = [];
  const q = (sid) => `«${nomeDe(sid)}»`;
  const lista = (ids) => (ids.length > 1 ? `${ids.slice(0, -1).map(q).join(', ')} e ${q(ids[ids.length - 1])}` : ids.map(q).join(''));
  if (cortes.length > 1) partes.push(`${lista(cortes)} sem depender ${cortes.length === 2 ? 'um do outro' : 'uns dos outros'}`);
  else if (cortes.length === 1) partes.push(`${q(cortes[0])} sem dependência`);
  depois.forEach((sid, i) => {
    const antes = i === 0 ? cortes : [depois[i - 1]];
    const de = antes.length === 2 ? 'dos dois' : (antes.length > 2 ? `de ${lista(antes)}` : `de ${antes.length ? q(antes[0]) : ''}`);
    partes.push(antes.length ? `${q(sid)} depende ${de}` : `${q(sid)} sem dependência`);
  });
  return partes.join('; ');
}
