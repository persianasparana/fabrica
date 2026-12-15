/**
 * A BAIXA MANUAL DA EMBALAGEM pelo Lote de produção (15/12/2026, 2026.12.15b) — a regra PURA (quem grava é
 * `baixa-embalagem-db.js`; testes em `test/baixa-embalagem.test.mjs`).
 *
 * Pedido do cliente (15/12): *"a baixa da embalagem eu preciso fazer manual devido ainda não ter um computador na embalagem"* e
 * *"a baixa da embalagem, pode ser por peça também"*. Decisões dele: um "Dar baixa da embalagem" POR PARTE no Sincronismo por
 * parte (desmarcando as que não foram embaladas) e por ETIQUETA, registrando como a bipagem (início e fim da Embalagem, com o nome
 * e a hora), e as etapas ANTERIORES sem bipagem fechadas JUNTO (a dependência do roteiro não é conferida — a baixa registra o que já
 * aconteceu, como a do Já cortado).
 *
 * Para cada peça, o CAMINHO dela até a Embalagem (`caminho-producao.js` — o mesmo da previsão): cada etapa sem fim recebe o início
 * (se faltar) e o fim agora, por quem deu a baixa, marcada à mão (`inicio_manual` / `fim_manual`); por fim a baixa da peça
 * (`conclusao` = hoje), como o fim do setor final. Peça já embalada fica como está (repetir não muda nada).
 */
import { caminhoDaPeca, setoresDoCaminho } from './caminho-producao.js';

/** o máximo de peças (ou etiquetas) numa baixa */
export const LIMITE_DA_BAIXA = 2000;

/** até onde a baixa à mão pode ir */
export const BAIXA_ATE = ['embalagem', 'montagem'];

const normCodigo = (s) => String(s == null ? '' : s).trim().toUpperCase();

/**
 * O CORPO da baixa: `{ pedido, pecas: [ids] }` (a parte, desmarcando as que não foram embaladas) ou `{ pedido, etiquetas: [códigos] }`
 * (digitadas ou bipadas — "PP12-1 PP13-2" também, separadas por espaço, vírgula ou ponto e vírgula); `simular: true` só diz o que faria.
 * @returns { pedido, ids: [n] | null, etiquetas: [códigos] | null, repetidas: [códigos], simular, erro: string | null }
 */
export function lerCorpoDaBaixa(corpo) {
  const c = corpo && typeof corpo === 'object' ? corpo : {};
  const pedido = String(c.pedido || '').trim();
  const simular = c.simular === true;
  // até onde vai a baixa (2026.12.15c): a EMBALAGEM (a peça fica pronta — o padrão) ou a MONTAGEM (montada; a embalagem continua por fazer)
  const ate = c.ate == null || c.ate === '' ? 'embalagem' : String(c.ate).trim().toLowerCase();
  const sai = (o) => ({ pedido, ids: null, etiquetas: null, repetidas: [], simular, ate, erro: null, ...o });
  if (!pedido) return sai({ erro: 'Informe o pedido.' });
  if (!BAIXA_ATE.includes(ate)) return sai({ erro: 'A baixa vai até a embalagem ou até a montagem (ate: "embalagem" | "montagem").' });
  const temIds = Array.isArray(c.pecas) && c.pecas.length > 0;
  const brutas = Array.isArray(c.etiquetas) ? c.etiquetas : (typeof c.etiquetas === 'string' ? [c.etiquetas] : []);
  const etqs = brutas.flatMap((x) => String(x == null ? '' : x).split(/[\s,;]+/)).map(normCodigo).filter(Boolean);
  if (temIds && etqs.length) return sai({ erro: 'Envie as peças (pecas) OU as etiquetas (etiquetas), não os dois.' });
  if (temIds) {
    if (c.pecas.length > LIMITE_DA_BAIXA) return sai({ erro: `No máximo ${LIMITE_DA_BAIXA} peças por baixa.` });
    const ids = c.pecas.map(Number);
    if (ids.some((n) => !Number.isInteger(n) || n <= 0)) return sai({ erro: 'Peça inválida na lista (envie os ids das peças).' });
    return sai({ ids: [...new Set(ids)] });
  }
  if (etqs.length) {
    if (etqs.length > LIMITE_DA_BAIXA) return sai({ erro: `No máximo ${LIMITE_DA_BAIXA} etiquetas por baixa.` });
    if (etqs.some((x) => x.length > 64)) return sai({ erro: 'Etiqueta com mais de 64 caracteres.' });
    const vistas = new Set(); const repetidas = [];
    const unicas = [];
    for (const e of etqs) { if (vistas.has(e)) { if (!repetidas.includes(e)) repetidas.push(e); } else { vistas.add(e); unicas.push(e); } }
    return sai({ etiquetas: unicas, repetidas });
  }
  return sai({ erro: `Escolha as peças (ou digite as etiquetas) para dar baixa na ${ate}.` });
}

/**
 * O QUE A BAIXA FAZ, peça a peça (sem gravar).
 * @param o.pecas     as peças DO PEDIDO: [{ id, item_id, cod_barras, numero?, conclusao, roteiro, etapas: [{ setor_id, inicio, fim }] }]
 * @param o.alvo      `lerCorpoDaBaixa`: { ids } ou { etiquetas, repetidas }
 * @param o.outros    Map(etiqueta MAIÚSCULA → pedido) das etiquetas digitadas que são de OUTRO pedido
 * @param o.precisaDe Map(id → { tecido, perfis } | null) — o que a peça tem para cortar, do plano emitido (sem: os dois)
 * @param o.ctx       `contextoDoCaminho`
 * @param o.ateSetor  a baixa "até a Montagem": o id do setor da Montagem (`setorDaMontagem`) — as etapas do caminho só até ele (os
 *                    cortes que faltam e ele); a peça que não passa por ele, ou com ele já fechado, é pulada; a peça NÃO é embalada
 * @returns {
 *   baixar: [{ peca, item, etiqueta, numero, etapas: [{ setor, criar, inicio }], primeira }],   // a etapa: criar = não existe
 *   puladas: [{ peca?, etiqueta?, motivo: 'ja_embalada' | 'outro_pedido' | 'desconhecida' | 'fora_do_pedido' | 'repetida', pedido? }],
 *   por_setor: [{ setor_id, setor, etapas, inicios }], etapas: n
 * }
 */
export function planoDaBaixa({ pecas = [], alvo = {}, outros = new Map(), precisaDe = new Map(), ctx, ateSetor = null } = {}) {
  const porId = new Map((pecas || []).map((p) => [Number(p.id), p]));
  const porEtq = new Map((pecas || []).filter((p) => p.cod_barras).map((p) => [normCodigo(p.cod_barras), p]));
  const escolhidas = [];
  const puladas = [];
  if (Array.isArray(alvo.ids)) {
    for (const id of alvo.ids) {
      const p = porId.get(Number(id));
      if (!p) puladas.push({ peca: Number(id), motivo: 'fora_do_pedido' });
      else escolhidas.push(p);
    }
  } else {
    for (const e of alvo.etiquetas || []) {
      const p = porEtq.get(e);
      if (p) escolhidas.push(p);
      else if (outros.has(e)) puladas.push({ etiqueta: e, motivo: 'outro_pedido', pedido: outros.get(e) });
      else puladas.push({ etiqueta: e, motivo: 'desconhecida' });
    }
    for (const e of alvo.repetidas || []) puladas.push({ etiqueta: e, motivo: 'repetida' });
  }
  const baixar = [];
  const porSetor = new Map();
  for (const p of escolhidas) {
    const etiqueta = p.cod_barras ? String(p.cod_barras) : null;
    if (p.conclusao) { puladas.push({ peca: Number(p.id), etiqueta, motivo: 'ja_embalada' }); continue; }
    const caminho = caminhoDaPeca({ roteiro: p.roteiro, precisa: precisaDe.has(Number(p.id)) ? precisaDe.get(Number(p.id)) : null }, ctx);
    let setores = setoresDoCaminho(caminho, ctx);
    if (ateSetor != null) {
      const i = setores.indexOf(Number(ateSetor));
      if (i < 0) { puladas.push({ peca: Number(p.id), etiqueta, motivo: 'sem_montagem' }); continue; }
      const m = (p.etapas || []).find((x) => Number(x.setor_id) === Number(ateSetor));
      if (m && m.fim) { puladas.push({ peca: Number(p.id), etiqueta, motivo: 'ja_montada' }); continue; }
      setores = setores.slice(0, i + 1);
    }
    const etapas = [];
    for (const sid of setores) {
      const e = (p.etapas || []).find((x) => Number(x.setor_id) === sid) || null;
      if (e && e.fim) continue; // já fechada (pela bipagem, pelo Já cortado ou por outra baixa)
      etapas.push({ setor: sid, criar: !e, inicio: !(e && e.inicio) });
      if (!porSetor.has(sid)) porSetor.set(sid, { setor_id: sid, setor: ctx.nome.get(sid) || `#${sid}`, etapas: 0, inicios: 0 });
      const ps = porSetor.get(sid); ps.etapas += 1; if (!(e && e.inicio)) ps.inicios += 1;
    }
    baixar.push({
      peca: Number(p.id), item: p.item_id != null ? Number(p.item_id) : null, etiqueta, numero: p.numero != null ? Number(p.numero) : null, etapas,
      // a 1ª etapa da peça (nenhum setor começado antes): como a 1ª bipagem, avisa o Compras (saída dos materiais)
      primeira: !(p.etapas || []).some((x) => x.inicio),
    });
  }
  const pos = (sid) => (ctx.posicao.has(sid) ? ctx.posicao.get(sid) : Infinity);
  return {
    baixar, puladas,
    por_setor: [...porSetor.values()].sort((a, b) => pos(a.setor_id) - pos(b.setor_id)),
    etapas: baixar.reduce((n, b) => n + b.etapas.length, 0),
  };
}

/** o que cada motivo de "pulada" quer dizer (a tela e a resposta dizem igual) */
export const MOTIVOS_DA_PULADA = {
  ja_embalada: 'já embalada',
  outro_pedido: 'é de outro pedido',
  desconhecida: 'etiqueta desconhecida',
  fora_do_pedido: 'não é deste pedido',
  repetida: 'repetida na lista',
  ja_montada: 'já montada',
  sem_montagem: 'não passa pela montagem (o caminho dela não tem o setor)',
};

/**
 * O que o DESFAZER de uma baixa reverte, pelo registro dela (`detalhe`) e pelo estado de agora: só o que AQUELA baixa criou ou
 * mudou e que ninguém mexeu depois (a etapa com o fim/início dela, à mão, pelo mesmo usuário; a peça com a baixa dela). A etapa que
 * veio da bipagem ou do Já cortado nunca está no registro — fica como está.
 * @param detalhe  { em, hoje, por, etapas: [{ peca, setor, criada, inicio_antes, inicio_por_antes, inicio_manual_antes, fim_por_antes, fim_manual_antes }], pecas: [{ id, item }] }
 * @param agora    { etapas: [{ peca_id, setor_id, inicio_da_baixa, fim_da_baixa, inicio_por, fim_por, inicio_manual, fim_manual }]
 *                   (as do registro; `*_da_baixa` = o início / o fim gravado é o instante da baixa — o banco compara),
 *                   pecas: [{ id, conclusao: 'AAAA-MM-DD' | null, concluida_por }] }
 *                   seguiram: Set(ids) — a baixa da MONTAGEM: as peças que seguiram adiante depois dela (fechamento, embalagem…):
 *                   as etapas delas ficam como estão (desfazer deixaria a peça embalada sem a montagem)
 * @returns { apagar: [{ peca, setor }], restaurar: [{ peca, setor, inicio: bool, ... antes }], reabrir: [ids], ficaram: [{ peca, setor?, motivo }] }
 */
export function planoDoDesfazer(detalhe, agora) {
  const d = detalhe || {};
  const por = d.por != null ? Number(d.por) : null;
  const etapaAgora = new Map(((agora && agora.etapas) || []).map((e) => [`${Number(e.peca_id)}|${Number(e.setor_id)}`, e]));
  const apagar = []; const restaurar = []; const ficaram = [];
  const minha = (v) => (v == null ? null : Number(v)) === por;
  const seguiram = (agora && agora.seguiram) || new Set();
  for (const r of d.etapas || []) {
    if (seguiram.has(Number(r.peca))) { ficaram.push({ peca: Number(r.peca), setor: Number(r.setor), motivo: 'a peça seguiu adiante depois da baixa' }); continue; }
    const e = etapaAgora.get(`${Number(r.peca)}|${Number(r.setor)}`) || null;
    const fimMeu = !!(e && e.fim_da_baixa === true && e.fim_manual === true && minha(e.fim_por));
    if (!fimMeu) { ficaram.push({ peca: Number(r.peca), setor: Number(r.setor), motivo: e ? 'a etapa mudou depois da baixa' : 'a etapa não existe mais' }); continue; }
    const inicioMeu = !!(e.inicio_da_baixa === true && e.inicio_manual === true && minha(e.inicio_por));
    if (r.criada && inicioMeu) { apagar.push({ peca: Number(r.peca), setor: Number(r.setor) }); continue; }
    restaurar.push({
      peca: Number(r.peca), setor: Number(r.setor),
      // o início só volta ao de antes quando foi ESTA baixa que o pôs (e ele não mudou)
      inicio: !r.criada && r.inicio_antes == null && inicioMeu,
      inicio_por_antes: r.inicio_por_antes == null ? null : Number(r.inicio_por_antes),
      inicio_manual_antes: r.inicio_manual_antes === true,
      fim_por_antes: r.fim_por_antes == null ? null : Number(r.fim_por_antes),
      fim_manual_antes: r.fim_manual_antes === true,
      criada: !!r.criada,
    });
  }
  const pecaAgora = new Map(((agora && agora.pecas) || []).map((p) => [Number(p.id), p]));
  const reabrir = [];
  for (const p of d.pecas || []) {
    const a = pecaAgora.get(Number(p.id));
    if (a && a.conclusao && String(a.conclusao).slice(0, 10) === String(d.hoje) && minha(a.concluida_por)) reabrir.push(Number(p.id));
    else ficaram.push({ peca: Number(p.id), motivo: a && a.conclusao ? 'a baixa da peça mudou depois' : 'a peça já foi reaberta' });
  }
  return { apagar, restaurar, reabrir, ficaram };
}
