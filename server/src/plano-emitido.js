/**
 * PLANO EMITIDO e PLANEJADO × CONSUMIDO (29/11/2026) — a parte PURA (sem banco, sem rede; testes em
 * `test/plano-emitido.test.mjs`).
 *
 * Pedido do cliente: *"na produção preciso ter um procedimento muito importante usado em grandes
 * indústrias, o que foi planejado × o que foi efetivamente consumido"*.
 *
 * O procedimento (o mesmo da ordem de produção de uma indústria: lista de materiais congelada na
 * emissão → apontamento do consumo → desvio com motivo):
 *   1. EMITIR — o plano de produção do pedido (cortes, rolos, barras, materiais) é fotografado: é o
 *      "planejado". Os documentos do pedido passam a imprimir o retrato, e não mais a recalcular a cada
 *      abertura (o que a bancada cortou segue valendo mesmo que um cadastro mude depois). Reemitir cria
 *      outra versão, com o motivo.
 *   2. APONTAR — por linha do plano: o rolo de tecido (metros gastos e a ponta que voltou), o perfil
 *      (barras abertas e os retalhos que voltaram), o componente de cada parte (quantidade usada).
 *   3. COMPARAR — desvio em quantidade e em %, por linha; fora da tolerância do tipo de material, o
 *      apontamento pede o MOTIVO (cadastro).
 */
import crypto from 'node:crypto';
import { chaveMaterial, PRODUCAO_CFG_PADRAO } from './estrutura-peca.js';
import { andamentoDasPecas, oQueAPecaCorta, oQueOSetorCorta, setoresDasPecas, setoresDeCorte, parearCortes, nomeEVezes, numeracaoDasRodadas } from './producao.js';

const r2 = (v) => Math.round(Number(v) * 100) / 100;
const r3 = (v) => Math.round(Number(v) * 1000) / 1000;
const txt = (v) => String(v == null ? '' : v).trim();
const nBR = (v, casas = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
/** margem em cm: 1 casa, ou 2 quando a 2ª existe (3,25 cm não vira "3,3") */
const cmBR = (v) => nBR(v, Math.abs(Math.round(Number(v) * 10) - Number(v) * 10) > 1e-6 ? 2 : 1);

export const ETAPAS = ['tecido', 'perfis', 'producao', 'instalacao'];
export const NOME_DA_ETAPA = { tecido: 'Corte do tecido', perfis: 'Corte dos perfis', producao: 'Montagem (componentes)', instalacao: 'Instalação (materiais)' };
/** a tolerância (%) de cada etapa vem do tipo de material */
const TIPO_DA_ETAPA = { tecido: 'tecido', perfis: 'perfil', producao: 'componente', instalacao: 'componente' };

// ── O RETRATO ──────────────────────────────────────────────────────────────────────────────────
/** O que muda sozinho (andamento, impressões, hora) não faz parte do plano emitido. */
export function retratoDoPlano(doc) {
  const { impressoes, gerado_em: _g, emissao: _e, ...resto } = doc || {};
  return JSON.parse(JSON.stringify(resto));
}

/**
 * A FILA em resumo, para saber SEM recalcular se o pedido mudou depois da emissão (peça nova ou tirada,
 * medida, coleção, cor do tecido e do perfil, acionamento, atributos da venda, observação, estrutura, parte/cômodo). Cadastro do Núcleo ou do PCP que mudou não
 * aparece aqui — para isso, "Conferir com o plano de agora" recalcula.
 */
export function assinaturaDaFila(itens, pecas) {
  const item = new Map((itens || []).map((it) => [Number(it.id), it]));
  const linhas = [...(pecas || [])].sort((a, b) => Number(a.id) - Number(b.id)).map((pc) => {
    const it = item.get(Number(pc.item_id)) || {};
    const atributos = it.atributos && typeof it.atributos === 'object' ? it.atributos : {};
    return [
      Number(pc.id), Number(pc.item_id), pc.largura != null ? Number(pc.largura) : null, pc.altura != null ? Number(pc.altura) : null,
      JSON.stringify(pc.medidas || null), it.produto_id != null ? Number(it.produto_id) : null, txt(it.produto_sku), txt(it.produto),
      txt(it.colecao), txt(it.cor_tecido), txt(it.acionamento), txt(atributos.acabamento), txt(it.grupo_pedido), txt(it.ambiente),
      // o que a Montagem e o Corte dos perfis IMPRIMEM da peça: cor do perfil, lado do comando e demais atributos, observação
      txt(it.cor_perfil), txt(it.observacoes), JSON.stringify(Object.keys(atributos).sort().map((k) => [k, atributos[k]])),
    ];
  });
  return { pecas: linhas.length, hash: crypto.createHash('sha1').update(JSON.stringify(linhas)).digest('hex') };
}

/**
 * O retrato com o ANDAMENTO de agora: as peças embaladas/guardadas e as etapas vêm da fila (isso não é
 * plano — muda a cada bipagem); todo o resto é o que foi emitido.
 * @param retrato  o plano emitido
 * @param fila     { pecas: [{ id, conclusao, gaveta_id, etapas: [{ setor_id, inicio, fim }] }], setores: [{ id, nome }], cfg }
 */
export function aplicarAndamento(retrato, { pecas = [], setores = [], cfg = null } = {}) {
  const doc = JSON.parse(JSON.stringify(retrato || {}));
  const viva = new Map((pecas || []).map((p) => [Number(p.id), p]));
  for (const p of doc.pecas || []) {
    const v = viva.get(Number(p.id));
    p.embalada = !!(v && v.conclusao);
    p.guardada = !!(v && v.gaveta_id != null);
    p.fora_da_fila = !v; // a peça saiu da fila depois da emissão
  }
  const porId = new Map((doc.pecas || []).map((p) => [Number(p.id), p]));
  for (const parte of doc.partes || []) {
    const ids = (parte.comodos || []).flatMap((c) => c.pecas || []);
    // a MESMA conta do documento calculado na hora (`producao.js`), com as etapas de agora
    const daParte = ids.map((id) => porId.get(Number(id))).filter(Boolean).map((p) => {
      const v = viva.get(Number(p.id));
      return {
        embalada: p.embalada, guardada: p.guardada, etapas: v && Array.isArray(v.etapas) ? v.etapas : [], roteiro: v && Array.isArray(v.roteiro) ? v.roteiro : [],
        // o que a peça tem para cortar é do PLANO EMITIDO (tecido no plano de rolos ou à parte; cortes de barra)
        precisa: oQueAPecaCorta(p),
      };
    });
    parte.andamento = andamentoDasPecas(daParte, setores, { setoresCorte: cfg ? cfg.setores_de_corte : null });
  }
  if (doc.resumo) {
    doc.resumo.embaladas = (doc.pecas || []).filter((p) => p.embalada).length;
    doc.resumo.guardadas = (doc.pecas || []).filter((p) => p.guardada).length;
    doc.resumo.partes_prontas = (doc.partes || []).filter((p) => p.andamento && p.andamento.pronta).length;
  }
  // as colunas do andamento: por onde as peças do plano passam, com as etapas e o roteiro de AGORA
  const comAndamento = (doc.pecas || []).map((p) => {
    const v = viva.get(Number(p.id));
    return { etapas: v && Array.isArray(v.etapas) ? v.etapas : [], roteiro: v && Array.isArray(v.roteiro) ? v.roteiro : [], precisa: oQueAPecaCorta(p) };
  });
  doc.setores_do_pedido = setoresDasPecas(comAndamento, setores, { setoresCorte: cfg ? cfg.setores_de_corte : null });
  doc.setores = (setores || []).map((s) => ({ id: Number(s.id), nome: s.nome, ordem_corte: s.ordem_corte === true, no_pedido: doc.setores_do_pedido.includes(Number(s.id)) }));
  return doc;
}

// ── PLANO EMITIDO × PLANO DE AGORA ─────────────────────────────────────────────────────────────
// o corte da peça = as MEDIDAS (e quantas vezes), não o nome que o cadastro dá a cada uma: trocar "Tubo rolete"
// por "Rolete da Base Duo" não muda o que a serra corta (a troca de nome aparece na lista dos perfis)
const cortesDe = (p) => JSON.stringify([
  (p.cortes || []).filter((c) => c.cm != null).map((c) => [c.cm, c.qtd || 1]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  (p.medidas || []).filter((m) => m.medida != null && m.origem !== 'nucleo').map((m) => [m.medida, m.qtd || 1]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
]);
const tecidoDe = (p) => JSON.stringify([p.tecido && p.tecido.corte_largura_cm, p.tecido && p.tecido.corte_altura_cm]);
// 07/12/2026 — com os ROLOS FÍSICOS (estoque de tecido) o lugar da peça é também o CÓDIGO do rolo (o mesmo "rolo 3"
// pode ser outro rolo do estoque); plano sem rolos físicos: as duas chaves ausentes dos dois lados (nada muda)
const lugarDe = (p) => JSON.stringify([p.tecido && p.tecido.rolo_m, p.tecido && p.tecido.rolo_n, p.tecido && p.tecido.faixa_n, !!(p.tecido && p.tecido.deitada),
  (p.tecido && p.tecido.rolo_codigo) || null, !!(p.tecido && p.tecido.rolo_a_comprar)]);
// 07/12/2026 — os `detalhes` ({ rotulo, texto }) comparados pelos VALORES, não pelo texto do objeto: o plano emitido
// volta do banco (jsonb) com as chaves em outra ordem ({ texto, rotulo }) e o `JSON.stringify` dizia "350 peças com a
// especificação alterada" num plano idêntico — reemitir igual pedia motivo e "conferir com o de agora" acusava tudo.
const detalhesDe = (p) => (p.detalhes || []).map((d) => (d && typeof d === 'object' ? [d.rotulo ?? null, d.texto ?? null] : d));
const especDe = (p) => JSON.stringify([p.cor_perfil || null, p.acionamento || null, p.acabamento || null, p.observacoes || null, p.colecao || null, p.cor || null,
  detalhesDe(p), p.estrutura ? p.estrutura.id : null, p.so_tecido === true]);
const etq = (p) => p.etiqueta || `item ${p.item_seq != null ? p.item_seq : '?'} #${p.numero != null ? p.numero : '?'}`;

/**
 * O que mudou entre o plano EMITIDO e o plano calculado AGORA, em frases para o PCP decidir se reemite.
 * @returns { iguais, resumo: { ... contagens }, itens: [texto] }
 */
/** a peça está no PLANO DE ROLOS do tecido (tem rolo e faixa; a peça "fora do plano" corta o tecido à parte) */
/**
 * 12/12/2026 — REPLANEJAR SÓ OS PERFIS: o tecido do plano EMITIDO ainda serve ao pedido de agora? Serve quando as peças
 * são as mesmas (nenhuma entrou, nenhuma saiu) e cada uma tem a mesma medida, coleção e cor do tecido da emissão — senão
 * o papel do Corte do tecido não é mais o do pedido e o tecido TEM de ser replanejado junto.
 * @param plano  o retrato emitido ({ pecas: [{ id, largura_cm, altura_cm, colecao, cor }] })
 * @param itens  a fila de agora (itens: colecao, cor_tecido)
 * @param pecas  a fila de agora (pecas: id, item_id, largura, altura — em cm)
 * @returns { ok, itens: [texto], entram: [id], saem: [id], mudaram: [{ id, etiqueta, o_que }] }
 */
export function tecidoEmitidoServe(plano, itens, pecas) {
  const um = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 10) / 10);
  const chave = (v) => txt(v).toUpperCase().replace(/\s+/g, ' ');
  const emitidas = new Map(((plano && plano.pecas) || []).map((p) => [Number(p.id), p]));
  const item = new Map((itens || []).map((it) => [Number(it.id), it]));
  const agora = new Map((pecas || []).map((p) => [Number(p.id), p]));
  const entram = [...agora.keys()].filter((id) => !emitidas.has(id));
  const saem = [...emitidas.keys()].filter((id) => !agora.has(id));
  const mudaram = [];
  for (const [id, pc] of agora) {
    const pe = emitidas.get(id);
    if (!pe) continue;
    const it = item.get(Number(pc.item_id)) || {};
    const o = [];
    if (um(pc.largura) !== um(pe.largura_cm)) o.push('largura');
    if (um(pc.altura) !== um(pe.altura_cm)) o.push('altura');
    // a coleção e a cor só contam quando o item as diz (a peça sem elas no item levou a do Núcleo na emissão)
    if (txt(it.colecao) && chave(it.colecao) !== chave(pe.colecao)) o.push('coleção');
    if (txt(it.cor_tecido) && chave(it.cor_tecido) !== chave(pe.cor)) o.push('cor do tecido');
    if (o.length) mudaram.push({ id, etiqueta: etq(pe), o_que: o });
  }
  const frases = [];
  if (entram.length) frases.push(`${entram.length} peça(s) entraram no pedido depois da emissão`);
  if (saem.length) frases.push(`${saem.length} peça(s) saíram do pedido depois da emissão`);
  if (mudaram.length) frases.push(`${mudaram.length} peça(s) mudaram de medida, coleção ou cor (${mudaram.slice(0, 4).map((m) => `${m.etiqueta}: ${m.o_que.join(', ')}`).join('; ')}${mudaram.length > 4 ? '…' : ''})`);
  return { ok: frases.length === 0, itens: frases, entram, saem, mudaram };
}

/**
 * 12/12/2026 (revisão) — a ORDEM do corte de um plano: a sequência ('partes' | 'pedido') e a rodada (prioridade) de cada parte.
 * O "só os perfis" só mantém o tecido emitido quando ela é a mesma da emissão — o Corte do tecido impresso segue as rodadas
 * de lá; com a ordem mudada, os rolos seriam renumerados (e a trava do corte começado recusaria com um recado confuso).
 */
export function ordemDoCorte(plano) {
  const partes = ((plano && plano.partes) || []).map((p) => [txt(p.parte), p.rodada == null ? null : Number(p.rodada)])
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  return JSON.stringify([(plano && plano.sequencia) || null, partes]);
}

export const pecaNoPlanoDeRolos = (p) => !!(p && p.tecido && !p.tecido.fora_do_plano && p.tecido.rolo_n != null);

/**
 * 07/12/2026 — A TRAVA DO CORTE COMEÇADO (pedido do cliente: "o que já foi cortado fica travado"). O plano DO TECIDO
 * mudaria entre o emitido e o de agora? Conta só o que muda o corte do tecido: as peças do plano de rolos, o lugar de
 * cada uma (rolo, faixa, deitada, o rolo do estoque ou a comprar), o corte de cada uma e os metros/rolos por largura.
 * O aviso da conferência, os perfis, as partes e a especificação NÃO contam — reemitir por eles não mexe nos rolos.
 * @returns { mudou, itens: [texto] }
 */
export function tecidoDoPlanoMudou(emitido, agora) {
  const doPlano = (d) => new Map(((d && d.pecas) || []).filter(pecaNoPlanoDeRolos).map((p) => [Number(p.id), p]));
  const A = doPlano(emitido); const B = doPlano(agora);
  const entram = [...B.keys()].filter((id) => !A.has(id));
  const saem = [...A.keys()].filter((id) => !B.has(id));
  const comuns = [...A.keys()].filter((id) => B.has(id));
  const deLugar = comuns.filter((id) => lugarDe(A.get(id)) !== lugarDe(B.get(id)));
  const deCorte = comuns.filter((id) => tecidoDe(A.get(id)) !== tecidoDe(B.get(id)));
  const itens = [];
  if (entram.length) itens.push(`${entram.length} peça(s) entrariam no plano dos rolos`);
  if (saem.length) itens.push(`${saem.length} peça(s) sairiam do plano dos rolos`);
  if (deLugar.length) itens.push(`${deLugar.length} peça(s) mudariam de rolo ou de faixa`);
  if (deCorte.length) itens.push(`${deCorte.length} peça(s) teriam o corte do tecido diferente`);
  const larguras = (d) => new Map(((d && d.tecido) || []).flatMap((t) => (t.larguras || [])
    .map((l) => [`${t.colecao || ''} · ${t.cor || ''} · ${nBR(l.largura_rolo)} m`, `${r2(Number(l.metros) || 0)}|${Number(l.n_rolos) || 0}`])));
  const LA = larguras(emitido); const LB = larguras(agora);
  const deLargura = [...new Set([...LA.keys(), ...LB.keys()])].filter((k) => LA.get(k) !== LB.get(k));
  if (deLargura.length) itens.push(`os metros de tecido mudariam em ${deLargura.length} largura(s) de rolo (${deLargura.slice(0, 3).join('; ')})`);
  return { mudou: itens.length > 0, itens };
}

/**
 * 07/12/2026 — o CORTE DO TECIDO deste pedido já começou? (a trava da reemissão)
 *   · alguma peça do plano de rolos do plano EMITIDO já foi bipada (início ou fim) num setor que não é só de perfis
 *     (o corte do tecido, uma célula, a montagem… — quem passou do corte já teve o tecido cortado);
 *   · algum rolo do estoque que o plano emitido usa perdeu a reserva deste pedido (baixa pelo plano, sobra lançada).
 * @param o { pecaIds, etapas: [{ peca_id, setor_id, inicio, fim }], setores: [{ id, nome, ordem_corte }],
 *            setoresCorteIds (parâmetro da produção), usos: [{ rolo_id, codigo, metros }], reservas: [{ rolo_id, metros }] }
 * @returns { comecou, pecas_bipadas, setores: [nome], rolos_sem_reserva: [código] }
 */
export function corteDoTecidoComecou(o) {
  const setores = (o && o.setores) || [];
  const corte = setoresDeCorte(setores, o && o.setoresCorteIds);
  const soPerfis = new Set(setores.filter((s) => corte.ids.includes(Number(s.id)) && oQueOSetorCorta(s.nome) === 'perfis').map((s) => Number(s.id)));
  const nomes = new Map(setores.map((s) => [Number(s.id), txt(s.nome)]));
  const ids = new Set(((o && o.pecaIds) || []).map(Number));
  const bipadas = new Set(); const onde = new Set();
  for (const e of (o && o.etapas) || []) {
    const pid = Number(e.peca_id); const sid = Number(e.setor_id);
    if (!ids.has(pid) || soPerfis.has(sid) || (!e.inicio && !e.fim)) continue;
    bipadas.add(pid);
    onde.add(nomes.get(sid) || `setor ${sid}`);
  }
  const reservado = new Map(((o && o.reservas) || []).map((x) => [Number(x.rolo_id), Number(x.metros) || 0]));
  const semReserva = ((o && o.usos) || []).filter((u) => (reservado.get(Number(u.rolo_id)) || 0) < (Number(u.metros) || 0) - 0.01)
    .map((u) => txt(u.codigo) || `rolo ${u.rolo_id}`);
  return { comecou: bipadas.size > 0 || semReserva.length > 0, pecas_bipadas: bipadas.size, setores: [...onde], rolos_sem_reserva: semReserva };
}

/** a frase da trava (a recusa da reemissão e o aviso da tela dizem o mesmo) */
export function fraseDaTrava(sc, mt) {
  const porque = [];
  if (sc && sc.pecas_bipadas) porque.push(`${sc.pecas_bipadas} peça(s) do plano dos rolos já bipada(s)${sc.setores && sc.setores.length ? ` (${sc.setores.slice(0, 3).join(', ')})` : ''}`);
  if (sc && sc.rolos_sem_reserva && sc.rolos_sem_reserva.length) porque.push(`rolo(s) ${sc.rolos_sem_reserva.slice(0, 6).join(', ')} com baixa ou sobra lançada`);
  return `O CORTE DO TECIDO deste pedido JÁ COMEÇOU (${porque.join('; ')}) e reemitir mudaria o plano dos rolos (${((mt && mt.itens) || []).join('; ')}). `
    + 'O que já foi cortado fica travado: a reemissão foi recusada. Siga o papel emitido; só o administrador pode reemitir mesmo assim.';
}

export function diferencasDoPlano(emitido, agora) {
  const A = new Map(((emitido && emitido.pecas) || []).map((p) => [Number(p.id), p]));
  const B = new Map(((agora && agora.pecas) || []).map((p) => [Number(p.id), p]));
  const novas = [...B.keys()].filter((id) => !A.has(id));
  const tiradas = [...A.keys()].filter((id) => !B.has(id));
  const comuns = [...A.keys()].filter((id) => B.has(id));
  const comMedida = comuns.filter((id) => A.get(id).largura_cm !== B.get(id).largura_cm || A.get(id).altura_cm !== B.get(id).altura_cm);
  const comCorte = comuns.filter((id) => cortesDe(A.get(id)) !== cortesDe(B.get(id)));
  const comTecido = comuns.filter((id) => tecidoDe(A.get(id)) !== tecidoDe(B.get(id)));
  const deLugar = comuns.filter((id) => lugarDe(A.get(id)) !== lugarDe(B.get(id)));
  // a PARTE e o CÔMODO da peça (de quem é cada coisa: montagem, separação e entrega seguem isso) e o que o
  // documento imprime dela (cor do perfil, acionamento, acabamento, lado do comando, observação, estrutura)
  const deParte = comuns.filter((id) => txt(A.get(id).parte) !== txt(B.get(id).parte));
  const deComodo = comuns.filter((id) => txt(A.get(id).comodo) !== txt(B.get(id).comodo));
  const comEspec = comuns.filter((id) => especDe(A.get(id)) !== especDe(B.get(id)));
  const itens = [];
  const lista = (ids, mapa) => { const n = ids.slice(0, 6).map((id) => etq(mapa.get(id))).join(', '); return ids.length > 6 ? `${n}… (+${ids.length - 6})` : n; };
  if (novas.length) itens.push(`${novas.length} peça(s) NOVA(S) no pedido: ${lista(novas, B)}.`);
  if (tiradas.length) itens.push(`${tiradas.length} peça(s) SAÍRAM do pedido: ${lista(tiradas, A)}.`);
  if (comMedida.length) itens.push(`${comMedida.length} peça(s) com a MEDIDA alterada: ${lista(comMedida, B)}.`);
  if (comCorte.length) itens.push(`${comCorte.length} peça(s) com corte de perfil diferente: ${lista(comCorte, B)}.`);
  if (comTecido.length) itens.push(`${comTecido.length} peça(s) com corte de tecido diferente: ${lista(comTecido, B)}.`);
  if (deLugar.length) itens.push(`${deLugar.length} peça(s) mudaram de rolo ou de faixa no plano do tecido.`);
  if (deParte.length) itens.push(`${deParte.length} peça(s) mudaram de PARTE: ${lista(deParte, B)}.`);
  if (deComodo.length) itens.push(`${deComodo.length} peça(s) com o CÔMODO alterado: ${lista(deComodo, B)}.`);
  if (comEspec.length) itens.push(`${comEspec.length} peça(s) com a ESPECIFICAÇÃO alterada (cor do perfil, acionamento, acabamento, detalhes, observação ou estrutura): ${lista(comEspec, B)}.`);
  // a sequência do corte e a ordem de prioridade das partes (mudam a numeração dos rolos e das barras)
  const seq = (d) => ((d && d.sequencia) === 'partes' ? 'por rodadas de parte' : 'o pedido inteiro');
  if (emitido && agora && (emitido.sequencia || 'pedido') !== (agora.sequencia || 'pedido')) itens.push(`A sequência do corte mudou: ${seq(emitido)} → ${seq(agora)}.`);
  const ordem = (d) => ((d && d.partes) || []).map((x) => x.parte);
  const OA = ordem(emitido); const OB = ordem(agora);
  const partesNovas = OB.filter((x) => !OA.includes(x)); const partesTiradas = OA.filter((x) => !OB.includes(x));
  if (partesNovas.length || partesTiradas.length) itens.push(`As partes do pedido mudaram${partesTiradas.length ? ` — saiu: ${partesTiradas.join(', ')}` : ''}${partesNovas.length ? ` — entrou: ${partesNovas.join(', ')}` : ''}.`);
  if (OA.length > 1 && OA.length === OB.length && OA.every((x) => OB.includes(x)) && OA.join('|') !== OB.join('|')) itens.push(`A ordem de prioridade das partes mudou: ${OA.join(' › ')} → ${OB.join(' › ')}.`);
  // as MARGENS DE PRODUÇÃO (ponta da barra, serra, ponta do rolo, corte entre mantas, faixas do sheer): mudaram no
  // Núcleo depois da emissão? Só conta a margem que vale para ESTE pedido (revisão de 30/11 — a margem de outra
  // família de tecido, ou de barra num pedido sem barra, não muda nada no papel e não pode pedir reemissão): a ponta
  // da barra e a serra se o pedido tem barra; a ponta do rolo e o corte entre mantas se tem tecido no plano de rolos;
  // as faixas do sheer se alguma faixa as leva (antes ou agora). O esquadro da LARGURA do rolo (v14.105) é por família
  // (lisos × sheer): é comparado rolo a rolo, abaixo — o valor que o Núcleo aplicou em cada largura deste pedido.
  // Plano emitido antes das margens existirem conta como "sem margem".
  const faixasDe = (d) => ((d && d.tecido) || []).flatMap((t) => (t.larguras || []).flatMap((l) => (l.rolos || []).flatMap((r) => r.faixas || [])));
  const temBarra = (d) => ((d && d.perfis) || []).length > 0;
  const temFaixa = (d) => faixasDe(d).length > 0;
  const temBater = (d) => faixasDe(d).some((f) => Number(f.faixas_cm) > 0);
  const FOLGAS = [['barra_ponta_cm', 'ponta da barra', 'cm', temBarra], ['serra_mm', 'serra', 'mm', temBarra], ['rolo_ponta_cm', 'ponta do rolo', 'cm', temFaixa],
    ['faixa_esquadro_cm', 'corte entre mantas', 'cm', temFaixa], ['sheer_faixas_cm', 'faixas do sheer', 'cm', temBater]];
  const fA = (emitido && emitido.folgas) || {}; const fB = (agora && agora.folgas) || {};
  const folgasMudaram = FOLGAS.filter(([k, , , vale]) => (vale(emitido) || vale(agora)) && (Number(fA[k]) || 0) !== (Number(fB[k]) || 0))
    .map(([k, nome, un]) => `${nome} ${cmBR(Number(fA[k]) || 0)} → ${cmBR(Number(fB[k]) || 0)} ${un}`);
  if (folgasMudaram.length) itens.push(`As margens de produção mudaram: ${folgasMudaram.join(' · ')}.`);
  // tecido por largura (e o esquadro da largura que valeu em cada uma — rolo que só existe de um lado já sai como
  // "não usava"/"não usa mais")
  const larguras = (d) => new Map(((d && d.tecido) || []).flatMap((t) => (t.larguras || []).map((l) => [`${t.colecao || ''} · ${t.cor || ''} · ${nBR(l.largura_rolo)} m`, l])));
  const LA = larguras(emitido); const LB = larguras(agora);
  for (const k of new Set([...LA.keys(), ...LB.keys()])) {
    const a = LA.get(k); const b = LB.get(k);
    const ta = a ? `${nBR(a.metros)} m${a.n_rolos != null ? ` em ${a.n_rolos} rolo(s)` : ''}` : 'não usava';
    const tb = b ? `${nBR(b.metros)} m${b.n_rolos != null ? ` em ${b.n_rolos} rolo(s)` : ''}` : 'não usa mais';
    if (ta !== tb) itens.push(`Tecido ${k}: ${ta} → ${tb}.`);
    const ea = a ? Number(a.esquadro_largura_cm) || 0 : 0; const eb = b ? Number(b.esquadro_largura_cm) || 0 : 0;
    if (a && b && ea !== eb) itens.push(`Tecido ${k}: esquadro da largura do rolo ${cmBR(ea)} → ${cmBR(eb)} cm${eb > 0 && Number(b.largura_util_m) > 0 ? ` (largura útil ${nBR(b.largura_util_m, Math.abs(Math.round(b.largura_util_m * 100) - b.largura_util_m * 100) > 1e-6 ? 3 : 2)} m)` : ''}.`);
  }
  // perfis
  const perfis = (d) => new Map(((d && d.perfis) || []).map((x) => [x.perfil, x]));
  const PA = perfis(emitido); const PB = perfis(agora);
  // 12/12/2026 — os LIMITES do perfil (Parâmetros → Perfis: a sobra mínima e a perda tolerável): sem limite próprio vale a sobra
  // mínima geral do plano e não há teto. Como as margens, a mudança só é dita quando muda o plano DAQUELE perfil (barras, ordem dos
  // cortes, o que é retalho ou a arrumação) — limite mexido que não muda nada no papel não pede reemissão
  const sobraGeral = (d) => Number(((d && d.folgas) || {}).sobra_minima_perfil_cm) || 0;
  // (revisão de 14/12) `propria` = a sobra mínima é a do PERFIL (Parâmetros → Perfis); sem ela vale a GERAL — a mudança da geral
  // não é "limite do perfil" (antes a frase dizia "os limites do perfil X mudaram: sobra mínima 50 → 80" quando só a geral mudou)
  const limitesDe = (x, d) => ({
    sobra: x && x.limites ? Number(x.limites.sobra_minima_cm) || 0 : sobraGeral(d),
    propria: !!(x && x.limites && x.limites.sobra_minima_origem === 'perfil'),
    teto: x && x.limites && x.limites.teto != null ? Number(x.limites.teto) : null,
  });
  const ordemDosCortes = (x) => JSON.stringify(x.barras.map((y) => y.cortes.map((c) => [c.cm, c.id])));
  const retalhosDe = (x) => JSON.stringify(x.barras.map((y) => !!y.retalho));
  const rodadasDasBarras = (x) => ((x.barras || []).every((y) => y.rodada != null) ? JSON.stringify(x.barras.map((y) => Number(y.rodada))) : null);
  const comLimites = [...PA.values(), ...PB.values()].some((x) => x.limites);
  let geralMudouOPlano = false;
  for (const k of new Set([...PA.keys(), ...PB.keys()])) {
    const a = PA.get(k); const b = PB.get(k);
    const ta = a ? `${a.n_barras} barra(s), ${a.cortes} corte(s)` : 'não tinha';
    const tb = b ? `${b.n_barras} barra(s), ${b.cortes} corte(s)` : 'não tem mais';
    const outraOrdem = !!(a && b && ta === tb && ordemDosCortes(a) !== ordemDosCortes(b));
    if (ta !== tb) itens.push(`Perfil ${k}: ${ta} → ${tb}.`);
    else if (outraOrdem) itens.push(`Perfil ${k}: as mesmas barras, com os cortes em outra ordem.`);
    // 14/12/2026 (Q1-02) — as mesmas barras em OUTRAS RODADAS (o papel diz em que rodada cada barra sai e o que ela libera): sem isto o
    // plano da 2026.12.12a com o tecido já cortado rotulado numa rodada posterior era "igual" e não se reemitia
    else if (a && b && rodadasDasBarras(a) && rodadasDasBarras(b) && rodadasDasBarras(a) !== rodadasDasBarras(b)) itens.push(`Perfil ${k}: as mesmas barras, em outras rodadas do corte.`);
    if (a && b && (a.limites || b.limites)) {
      const la = limitesDe(a, emitido); const lb = limitesDe(b, agora);
      // (a arrumação: o encaixe de menor perda — o perfil passou do teto — ou a do plano; sem limite = a do plano)
      const menorDe = (x) => !!(x.limites && x.limites.arrumacao === 'menor_perda');
      // (revisão de 14/12) o perfil que passou a ficar ACIMA do teto (ou deixou de ficar) na mesma arrumação: o papel muda o aviso
      const acimaDe = (x) => !!(x.limites && x.limites.acima_do_teto);
      const mudouOPlano = ta !== tb || outraOrdem || retalhosDe(a) !== retalhosDe(b) || menorDe(a) !== menorDe(b) || acimaDe(a) !== acimaDe(b);
      const partes = [];
      if (la.sobra !== lb.sobra && (la.propria || lb.propria)) partes.push(`sobra mínima ${cmBR(la.sobra)}${la.propria ? '' : ' (a geral)'} → ${cmBR(lb.sobra)} cm${lb.propria ? '' : ' (a geral)'}`);
      if (la.teto !== lb.teto) partes.push(`perda tolerável ${la.teto == null ? 'sem teto' : `${cmBR(la.teto)}%`} → ${lb.teto == null ? 'sem teto' : `${cmBR(lb.teto)}%`}`);
      const como = menorDe(a) !== menorDe(b) ? ` (agora ${menorDe(b) ? 'no encaixe de menor perda' : 'de volta à arrumação do plano'})`
        : (acimaDe(a) !== acimaDe(b) ? ` (agora ${acimaDe(b) ? 'ACIMA do teto — o documento avisa' : 'dentro do teto'})` : '');
      if (mudouOPlano && partes.length) itens.push(`Os limites do perfil ${k} mudaram: ${partes.join(' · ')}${como}.`);
      // a sobra mínima GERAL (o perfil sem a sua dos dois lados) mudou junto com o plano deste perfil: dita uma vez, abaixo
      if (mudouOPlano && !la.propria && !lb.propria && la.sobra !== lb.sobra) geralMudouOPlano = true;
    }
  }
  // (revisão de 14/12) a sobra mínima GERAL dos perfis mudou e mudou o plano de algum perfil que tem limite (sem a sobra própria):
  // dito uma vez, como a sobra geral. Sem limite nenhum no plano, a conferência é a de antes (a sobra geral não é dita — pendência)
  if (comLimites && geralMudouOPlano) itens.push(`A sobra mínima geral dos perfis mudou: ${cmBR(sobraGeral(emitido))} → ${cmBR(sobraGeral(agora))} cm (vale para os perfis sem sobra mínima própria).`);
  // materiais
  let materiais = 0;
  for (const destino of ['producao', 'instalacao']) {
    const m = (d) => new Map((((d && d.separacao) || {})[destino] || []).map((x) => [`${chaveMaterial(x.nome)}|${x.un}`, x]));
    const MA = m(emitido); const MB = m(agora);
    for (const k of new Set([...MA.keys(), ...MB.keys()])) {
      const a = MA.get(k); const b = MB.get(k);
      if ((a ? a.qtd : 0) !== (b ? b.qtd : 0)) {
        materiais += 1;
        if (materiais <= 8) itens.push(`${destino === 'instalacao' ? 'Material de instalação' : 'Componente'} ${(a || b).nome}: ${a ? nBR(a.qtd, 0) : 0} → ${b ? nBR(b.qtd, 0) : 0}.`);
      }
    }
  }
  if (materiais > 8) itens.push(`… e mais ${materiais - 8} material(is) com quantidade diferente.`);
  // os materiais POR PARTE (a caixa de componentes e o material de instalação de cada parte — são as linhas do
  // planejado × consumido): o total do pedido pode ficar igual e a peça ter trocado de parte
  const porParte = (d) => new Map(linhasPlanejadas(d).filter((l) => l.etapa === 'producao' || l.etapa === 'instalacao').map((l) => [`${l.etapa}|${l.chave}`, l.planejado]));
  const QA = porParte(emitido); const QB = porParte(agora);
  let linhasDeParte = 0;
  for (const k of new Set([...QA.keys(), ...QB.keys()])) if ((QA.get(k) || 0) !== (QB.get(k) || 0)) linhasDeParte += 1;
  if (linhasDeParte) itens.push(`Materiais POR PARTE: ${linhasDeParte} linha(s) de componente ou de material de instalação com quantidade diferente (a separação e o planejado × consumido de cada parte mudam).`);
  // a CONFERÊNCIA DOS CORTES (Estrutura do PCP × Núcleo) sai no papel como aviso: se as regras divergentes mudaram (o
  // cadastro foi acertado, ou a conferência foi corrigida — 07/12/2026), o documento emitido diz outra coisa que o de agora
  // a chave é a MESMA com que o lote separa as divergências (estrutura, VARIANTE, linha, tipo, delta, o lado do Núcleo):
  // uma Estrutura vale para várias variantes do Núcleo, e duas regras de variantes diferentes não podem virar uma só
  // (revisão de 07/12) — contadas como multiconjunto
  const conferenciaGrave = (d) => {
    if (!(d && d.conferencia && Array.isArray(d.conferencia.divergencias))) return null;
    const m = new Map();
    for (const x of d.conferencia.divergencias) {
      if (!['medida', 'quantidade', 'corte_so_nucleo'].includes(x.tipo)) continue;
      const k = `${txt(x.estrutura)}|${txt(x.variante)}|${txt(x.linha)}|${x.tipo}|${x.delta_cm == null ? '' : Number(x.delta_cm)}|${txt(x.nucleo)}`;
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  };
  const CA = conferenciaGrave(emitido); const CB = conferenciaGrave(agora);
  const nRegras = (m) => [...m.values()].reduce((s, v) => s + v, 0);
  if (CA && CB && (CA.size !== CB.size || [...CA].some(([k, v]) => CB.get(k) !== v))) {
    itens.push(`A conferência dos cortes mudou: ${nRegras(CA)} → ${nRegras(CB)} regra(s) de corte diferente(s) entre a Estrutura do PCP e o Núcleo (o aviso dos documentos muda; reemita para o papel acompanhar).`);
  }
  // o aviso do MATERIAL DA BARRA (um corte saindo das barras de outro de nome não parecido — 08/12/2026) sai no papel: se
  // ele aparece ou some (o cadastro foi acertado, ou o plano foi emitido antes do aviso existir), reemitir acompanha
  const avisosDaBarra = (d) => new Set(((d && d.avisos) || []).map((a) => txt(a && typeof a === 'object' ? a.texto : a)).filter((t) => /^MATERIAL DA BARRA/.test(t)));
  const BA = avisosDaBarra(emitido); const BB = avisosDaBarra(agora);
  if (BA.size !== BB.size || [...BA].some((t) => !BB.has(t))) {
    itens.push(`O aviso do MATERIAL DA BARRA mudou (${BA.size} → ${BB.size}): ${BB.size ? 'o plano de agora avisa que um corte sai das barras de outro de nome diferente' : 'o papel emitido traz um aviso que não vale mais'} — reemita para o papel acompanhar.`);
  }
  // 15/12/2026 — o Nº DAS RODADAS no papel: só ganha número a rodada que ainda tem o que cortar (o já cortado não ocupa rodada) — a
  // rodada que ficou sem nada a cortar sai e as outras são renumeradas. O plano emitido antes numerava pela regra de então
  // (`numeracaoDasRodadas`); o papel muda de nº → os dois documentos de corte são reimpressos
  const porPartes = (d) => !!(d && d.sequencia === 'partes');
  const NA = numeracaoDasRodadas(porPartes(emitido) ? emitido.rodadas : []);
  const NB = numeracaoDasRodadas(porPartes(agora) ? agora.rodadas : []);
  let numeracaoMudou = false;
  if (porPartes(emitido) && porPartes(agora)) {
    const parteDa = new Map([...((emitido.rodadas) || []), ...((agora.rodadas) || [])].map((r) => [Number(r.n), txt(r.parte)]));
    const renumeradas = [...new Set([...NA.keys(), ...NB.keys()])].sort((a, b) => a - b).filter((n) => NA.get(n) !== NB.get(n));
    if (renumeradas.length) {
      numeracaoMudou = true;
      const desc = renumeradas.map((n) => `${parteDa.get(n) || `rodada ${n}`}: ${NA.has(n) ? `rodada ${NA.get(n)}` : 'fora das rodadas'} → ${NB.has(n) ? `rodada ${NB.get(n)}` : 'nada a cortar — sai das rodadas'}`);
      itens.push(`A NUMERAÇÃO DAS RODADAS mudou — agora ${NB.size} rodada(s), o papel tem ${NA.size} (${desc.slice(0, 6).join('; ')}${desc.length > 6 ? '…' : ''}): só ganha número a rodada que ainda tem o que cortar (o que já foi cortado sai das rodadas). Reimprima o Corte do tecido e o Corte dos perfis com «só o que falta».`);
    }
  }
  // 14/12/2026 (Q1-02) — o que cada RODADA libera para a montagem (o "FIM DA RODADA n" do papel)
  const liberaDe = (d) => (Array.isArray(d && d.rodadas) && d.rodadas.length && d.rodadas.every((r) => Array.isArray(r.libera)) ? d.rodadas.map((r) => `${Number(r.n)}:${r.libera.join(' e ')}`) : null);
  const LIA = liberaDe(emitido); const LIB = liberaDe(agora);
  if (LIA && LIB && LIA.join('|') !== LIB.join('|')) {
    // (15/12) com o nº que o papel de agora imprime; a rodada que saiu (nada a cortar) já está na frase da numeração
    const muda = LIB.filter((x) => !LIA.includes(x)).map((x) => { const [n, ps] = x.split(/:(.*)/s); return { n: Number(n), ps }; })
      .filter((x) => NB.has(x.n) || x.ps || !numeracaoMudou)
      .map((x) => `rodada ${NB.has(x.n) ? NB.get(x.n) : x.n} → ${x.ps || 'nenhuma parte'}`);
    if (muda.length || !numeracaoMudou) itens.push(`O que cada rodada do corte libera para a montagem mudou${muda.length ? ` (${muda.slice(0, 4).join('; ')}${muda.length > 4 ? '…' : ''})` : ''}.`);
  }
  // 11/12/2026 — o JÁ CORTADO: barras e faixas que passaram a (ou deixaram de ser) TRAVADAS
  const travados = (d) => ({
    b: ((d && d.perfis) || []).reduce((s, x) => s + (x.barras || []).filter((y) => y.travada).length, 0),
    f: ((d && d.tecido) || []).reduce((s, t) => s + (t.larguras || []).reduce((u, l) => u + (l.rolos || []).reduce((v, r) => v + (r.faixas || []).filter((y) => y.travada).length, 0), 0), 0),
  });
  const TA = travados(emitido); const TB = travados(agora);
  if (TA.b !== TB.b || TA.f !== TB.f) itens.push(`O JÁ CORTADO mudou: ${TA.b} → ${TB.b} barra(s) de perfil e ${TA.f} → ${TB.f} faixa(s) de tecido travadas (ficam como foram cortadas; o plano refaz só o resto).`);
  const resumo = {
    pecas_novas: novas.length, pecas_tiradas: tiradas.length, com_medida: comMedida.length, com_corte: comCorte.length,
    com_tecido: comTecido.length, de_rolo_ou_faixa: deLugar.length, materiais,
    de_parte: deParte.length, de_comodo: deComodo.length, com_especificacao: comEspec.length, materiais_por_parte: linhasDeParte,
  };
  return { iguais: itens.length === 0, resumo, itens };
}

/**
 * A chave de um APONTAMENTO depois dos RENOMES de Materiais das estruturas (09/12/2026): o consumo apontado na linha do
 * nome antigo ("perfil|base sheer (duo)", "producao|pedido|tampa duo|un") passa para a do nome novo na reemissão — senão
 * ele ficaria "fora das linhas" e o custo real voltaria a usar o planejado. Só o RENOMEAR conta (trocar o material da barra
 * junta barras de peças diferentes: não há como dividir o que foi apontado). Os renomes valem em sequência.
 * @param etapa 'perfis' | 'producao' | 'instalacao' | 'tecido'  @param mudancas [{ tipo, nome, novo_nome }]
 */
export function chaveRenomeada(etapa, chave, mudancas) {
  let c = String(chave || '');
  for (const m of mudancas || []) {
    if (!m || m.novo_nome === undefined) continue;
    const de = chaveMaterial(m.nome); const para = chaveMaterial(m.novo_nome);
    if (de === para) continue;
    if (etapa === 'perfis' && m.tipo === 'perfil' && c.startsWith('perfil|')) {
      const resto = c.slice(7); const corte = resto.indexOf(' — ');
      const base = corte >= 0 ? resto.slice(0, corte) : resto;
      if (base === de) c = `perfil|${para}${corte >= 0 ? resto.slice(corte) : ''}`;
    } else if ((etapa === 'producao' || etapa === 'instalacao') && m.tipo === 'componente') {
      const partes = c.split('|');
      if (partes.length >= 4 && partes[2] === de) { partes[2] = para; c = partes.join('|'); }
    }
  }
  return c;
}

/**
 * 14/12/2026 (R1-03, R3-02) — os RENOMES de Materiais das estruturas que mudaram os nomes DEPOIS de uma emissão, na ordem em que
 * aconteceram: a mudança feita depois dela (de → para) e a DESFEITA depois dela (para → de, ao contrário) — antes, o desfazer de
 * um renomear já reemitido não entrava em lugar nenhum e o apontamento ficava no nome desfeito ("fora das linhas").
 * @param regs [{ mudanca, created_at, desfeita_em }]  @param desde Date | string
 * @returns [{ tipo, nome, novo_nome }]
 */
export function renomesDesde(regs, desde) {
  const t0 = new Date(desde).getTime();
  const ev = [];
  for (const r of regs || []) {
    const lista = (r.mudanca && Array.isArray(r.mudanca.mudancas) ? r.mudanca.mudancas : [r.mudanca]).filter((m) => m && m.novo_nome !== undefined && txt(m.nome) && txt(m.novo_nome));
    if (!lista.length) continue;
    const criada = new Date(r.created_at).getTime(); const desfeita = r.desfeita_em ? new Date(r.desfeita_em).getTime() : null;
    if (criada > t0) ev.push({ t: criada, ms: lista.map((m) => ({ tipo: m.tipo, nome: m.nome, novo_nome: m.novo_nome })) });
    if (desfeita != null && desfeita > t0) ev.push({ t: desfeita, ms: [...lista].reverse().map((m) => ({ tipo: m.tipo, nome: m.novo_nome, novo_nome: m.nome })) });
  }
  return ev.sort((a, b) => a.t - b.t).flatMap((e) => e.ms);
}

/**
 * 14/12/2026 (R3-02, R1-03, Q4-01) — para onde foram os PERFIS do plano emitido que não existem mais no plano de agora (o material
 * renomeado, juntado a outro — inclusive com o material da barra de outro corte —, separado ou não por cor, ou o renomear
 * desfeito): os cortes de cada peça são reconhecidos pelo nome, o material e a medida (`parearCortes`), e o perfil vai para o
 * material de agora da MAIORIA dos cortes dele. É pelo que o consumo apontado acompanha a reemissão.
 * @returns Map(chave do perfil antes → chave do perfil agora)
 */
export function destinoDosPerfis(antes, agora, renomes = []) {
  const kDe = (d) => new Set(((d && d.perfis) || []).map((x) => chaveMaterial(x.perfil)));
  const KA = kDe(antes); const KB = kDe(agora);
  const sumiram = [...KA].filter((k) => !KB.has(k));
  const out = new Map();
  if (!sumiram.length) return out;
  // a fila de barras de um corte: o material, ou o material — cor (quando o plano separa por cor: a fila que tem o corte)
  const temCorte = (d, k, id, cm) => ((d && d.perfis) || []).some((x) => chaveMaterial(x.perfil) === k && (x.barras || []).some((b) => (b.cortes || []).some((c) => Number(c.id) === id && Math.abs(Number(c.cm) - cm) < 0.05)));
  const filaDe = (d, K, material, id, cm) => {
    const b = chaveMaterial(material);
    if (K.has(b)) return b;
    return [...K].find((k) => k.startsWith(`${b} — `) && temCorte(d, k, id, cm)) || null;
  };
  const cortes = (p) => ((p && p.cortes) || []).filter((c) => c && c.cm != null).map((c) => { const comp = nomeEVezes(c.comp).nome || txt(c.perfil); return { cm: Number(c.cm), comp, material: txt(c.perfil) || comp }; });
  const pecasB = new Map(((agora && agora.pecas) || []).map((p) => [Number(p.id), p]));
  const conta = new Map(sumiram.map((k) => [k, new Map()]));
  for (const pa of (antes && antes.pecas) || []) {
    const id = Number(pa.id);
    const ca = cortes(pa); const cb = cortes(pecasB.get(id));
    if (!ca.length || !cb.length) continue;
    const par = parearCortes(ca, cb, renomes);
    ca.forEach((a, i) => {
      const ka = filaDe(antes, KA, a.material, id, a.cm);
      if (!ka || !conta.has(ka) || !par.has(i)) return;
      const b = cb[par.get(i)];
      const kb = filaDe(agora, KB, b.material, id, b.cm);
      if (kb) conta.get(ka).set(kb, (conta.get(ka).get(kb) || 0) + 1);
    });
  }
  for (const [ka, m] of conta) if (m.size) out.set(ka, [...m.entries()].sort((x, y) => y[1] - x[1])[0][0]);
  return out;
}

// ── AS LINHAS PLANEJADAS ───────────────────────────────────────────────────────────────────────
/**
 * O "planejado" do pedido, linha a linha — é contra cada uma que se aponta o consumido:
 *   tecido     → o ROLO do plano (largura × nº do rolo): metros a puxar;  [m]
 *                + o tecido das peças fora do plano, por coleção · cor · largura;
 *   perfis     → o PERFIL: barras do plano;  [barra]
 *   producao   → o componente de cada PARTE (o que a montagem separa);  [un do cadastro]
 *   instalacao → o material de instalação de cada PARTE (separado só quando a parte sai para instalar).
 * @returns [{ etapa, chave, grupo, descricao, unidade, planejado, detalhe }]
 */
export function linhasPlanejadas(doc, { nivel = 'detalhado' } = {}) {
  const out = [];
  const d = doc || {};
  // RESUMIDO POR PEDIDO (pedido do cliente, 29/11/2026: "o previsto versus o usado tem que ser mais resumido,
  // precisa ser geral por pedido — o tecido deste pedido é somente dois, da mesma coleção e de larguras
  // diferentes"): uma linha por material no pedido inteiro. 'detalhado' = rolo a rolo e parte a parte.
  const resumido = nivel === 'pedido';
  for (const t of d.tecido || []) {
    for (const l of t.larguras || []) {
      const base = `${chaveMaterial(t.colecao)}|${chaveMaterial(t.cor)}|${Number(l.largura_rolo)}`;
      const rotulo = [t.colecao, t.cor].filter(Boolean).join(' · ');
      if (resumido) {
        const nRolos = l.n_rolos != null ? Number(l.n_rolos) : null;
        out.push({
          etapa: 'tecido', chave: `tecido|${base}|pedido`, grupo: 'Tecido',
          descricao: `${rotulo} — rolo de ${nBR(l.largura_rolo)} m de largura`,
          unidade: 'm', planejado: r2(l.metros),
          detalhe: { colecao: t.colecao || null, cor: t.cor || null, largura_rolo: Number(l.largura_rolo), rolos: nRolos, metros_rolo: Number(l.metros_rolo) || null, faixas: Number(l.faixas) || 0, pecas: Number(l.pecas) || 0 },
        });
        continue;
      }
      const grupo = `Rolo de ${nBR(l.largura_rolo)} m — ${rotulo}`;
      for (const r of l.rolos || []) {
        const pecas = (r.faixas || []).reduce((s, f) => s + (f.pecas || []).length, 0);
        out.push({
          etapa: 'tecido', chave: `tecido|${base}|${r.n != null ? `rolo ${r.n}` : 'faixas'}`, grupo,
          descricao: r.n != null ? `Rolo ${r.n} de ${(l.rolos || []).length}${r.estoque && r.estoque.codigo ? ` — ${r.estoque.codigo}` : (r.a_comprar ? ' — a comprar' : '')}` : 'Faixas do plano',
          unidade: 'm', planejado: r2(r.usado_m),
          detalhe: { colecao: t.colecao || null, cor: t.cor || null, largura_rolo: Number(l.largura_rolo), rolo: r.n != null ? Number(r.n) : null, faixas: (r.faixas || []).length, pecas, ponta_m: r.ponta_m != null ? r2(r.ponta_m) : null, metros_rolo: l.metros_rolo || null },
        });
      }
    }
  }
  for (const t of (d.compra && d.compra.tecido_fora_do_plano) || []) {
    out.push({
      etapa: 'tecido', chave: `tecido-fora|${chaveMaterial(t.colecao)}|${chaveMaterial(t.cor)}|${Number(t.largura_rolo) || ''}`,
      grupo: resumido ? 'Tecido' : 'Peças fora do plano de corte (cada uma no seu rolo)',
      descricao: resumido
        ? `${[t.colecao, t.cor].filter(Boolean).join(' · ')}${t.largura_rolo ? ` — rolo de ${nBR(t.largura_rolo)} m de largura` : ''} (peças fora do plano de corte)`
        : `${[t.colecao, t.cor].filter(Boolean).join(' · ')}${t.largura_rolo ? ` · rolo de ${nBR(t.largura_rolo)} m` : ''}`,
      unidade: 'm', planejado: r2(t.metros), detalhe: { colecao: t.colecao || null, cor: t.cor || null, largura_rolo: Number(t.largura_rolo) || null, pecas: t.pecas },
    });
  }
  for (const x of d.perfis || []) {
    out.push({
      etapa: 'perfis', chave: `perfil|${chaveMaterial(x.perfil)}`, grupo: 'Perfis e tubos (barras)',
      descricao: `${x.perfil} — barra de ${nBR(x.barra_m)} m`, unidade: 'barra', planejado: Number(x.n_barras),
      detalhe: {
        perfil: x.perfil, barra_m: Number(x.barra_m), metros: r2(x.metros), cortes: Number(x.cortes), sobra_m: r2(x.sobra_m),
        // 12/12/2026 — a sobra mínima do perfil (o que volta ao estoque) e o teto da perda, quando ele tem limite próprio
        ...(x.limites ? { sobra_minima_cm: Number(x.limites.sobra_minima_cm) || 0, sobra_guardar_m: r2(x.sobra_guardar_m), teto_perda_pct: x.limites.teto != null ? Number(x.limites.teto) : null } : {}),
      },
    });
  }
  for (const parte of d.partes || []) {
    for (const destino of ['producao', 'instalacao']) {
      for (const m of ((parte.separacao || {})[destino] || [])) {
        out.push(resumido ? {
          // no pedido inteiro: a soma das partes (as linhas de mesma chave são somadas logo abaixo)
          etapa: destino, chave: `${destino}|pedido|${chaveMaterial(m.nome)}|${txt(m.un)}`,
          grupo: destino === 'producao' ? 'Componentes da produção' : 'Material de instalação',
          descricao: m.nome, unidade: txt(m.un) || 'un', planejado: r3(m.qtd),
          detalhe: { pecas: m.pecas, sku: m.sku || null, origem: m.origem || null },
        } : {
          etapa: destino, chave: `${destino}|${txt(parte.parte)}|${chaveMaterial(m.nome)}|${txt(m.un)}`, grupo: txt(parte.parte),
          descricao: m.nome, unidade: txt(m.un) || 'un', planejado: r3(m.qtd),
          detalhe: { parte: txt(parte.parte), pecas: m.pecas, sku: m.sku || null, origem: m.origem || null },
        });
      }
    }
  }
  // a chave é o que liga o apontamento à linha: duas linhas que caem na MESMA chave (a cor escrita "Bege" num item
  // e "BEGE" noutro; a mesma coleção com caixa diferente) viram UMA, com o planejado somado
  const juntas = new Map();
  for (const l of out) {
    const k = `${l.etapa}|${l.chave}`;
    const g = juntas.get(k);
    if (!g) { juntas.set(k, l); continue; }
    g.planejado = l.unidade === 'barra' ? Number(g.planejado) + Number(l.planejado) : r3(Number(g.planejado) + Number(l.planejado));
    g.detalhe = { ...(g.detalhe || {}), linhas_juntas: ((g.detalhe && g.detalhe.linhas_juntas) || 1) + 1, pecas: (Number(g.detalhe && g.detalhe.pecas) || 0) + (Number(l.detalhe && l.detalhe.pecas) || 0) };
  }
  return [...juntas.values()];
}

// ── O APONTAMENTO ──────────────────────────────────────────────────────────────────────────────
export const numero = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;               // booleano, lista, objeto: não é número
  const t = v.replace(/\s/g, '');
  if (t === '') return null;                            // vazio ou só espaços = não informado (não é zero)
  if (/^\d+$/.test(t)) return Number(t);
  if (/^\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));                                   // 12,5
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.')); // 1.234,5
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return NaN;      // "1.250": mil duzentos e cinquenta ou 1,25? — ambíguo, recusa
  if (/^\d+\.\d+$/.test(t)) return Number(t);         // 12.5 (ponto decimal)
  return NaN;                                           // "0x1C", "1e3", "10 m", texto
};

/**
 * Valida UM lançamento contra a linha planejada. Devolve o lançamento normalizado ou lança Error com a
 * mensagem (em português, para a tela).
 * @param entrada { consumido, sobra?, motivo_id?, obs? }   @param linha a linha planejada (ou null)
 */
export function validarApontamento(entrada, linha, cfg = PRODUCAO_CFG_PADRAO) {
  const e = entrada || {};
  if (!linha) throw new Error('Esta linha não está no plano emitido do pedido — recarregue a tela');
  const consumido = numero(e.consumido);
  if (consumido == null) throw new Error(`Informe o consumido de "${linha.descricao}"`);
  if (Number.isNaN(consumido) || consumido < 0) throw new Error(`Consumido inválido em "${linha.descricao}" — use um número com vírgula nos decimais e sem ponto de milhar (ex.: 1250 ou 12,5)`);
  if (consumido > 1e6) throw new Error(`Consumido alto demais em "${linha.descricao}"`);
  if (linha.unidade === 'barra' && !Number.isInteger(consumido)) throw new Error(`"${linha.descricao}": o consumido é em BARRAS inteiras (a sobra que voltou vai no campo ao lado)`);
  const sobra = numero(e.sobra);
  if (Number.isNaN(sobra) || (sobra != null && sobra < 0)) throw new Error(`Sobra inválida em "${linha.descricao}"`);
  const mid = e.motivo_id;
  const motivoId = mid === '' || mid == null ? null : ((typeof mid === 'number' || (typeof mid === 'string' && /^\d+$/.test(mid.trim()))) ? Number(mid) : NaN);
  if (motivoId != null && !(Number.isInteger(motivoId) && motivoId > 0)) throw new Error('Motivo inválido');
  const obs = txt(e.obs).slice(0, 500) || null;
  const comp = compararLinha(linha, { consumido, sobra, motivo_id: motivoId, obs }, cfg);
  if (comp.exige_motivo) throw new Error(`"${linha.descricao}": o consumido (${nBR(consumido, linha.unidade === 'm' ? 2 : 0)}) está ${comp.situacao === 'acima' ? 'ACIMA' : 'ABAIXO'} do planejado (${nBR(linha.planejado, linha.unidade === 'm' ? 2 : 0)}) além da tolerância de ${nBR(comp.tolerancia_pct, 1)}% — escolha o MOTIVO`);
  return { consumido: r3(consumido), sobra: sobra == null ? null : r3(sobra), motivo_id: motivoId, obs };
}

/** Uma linha planejada × o seu apontamento (ou null = pendente). */
export function compararLinha(linha, ap, cfg = PRODUCAO_CFG_PADRAO) {
  const consumo = (cfg && cfg.consumo) || PRODUCAO_CFG_PADRAO.consumo;
  const tol = Number((consumo.tolerancia_pct || {})[TIPO_DA_ETAPA[linha.etapa]]) || 0;
  if (!ap || ap.consumido == null) return { situacao: 'pendente', tolerancia_pct: tol, desvio: null, desvio_pct: null, exige_motivo: false };
  const planejado = Number(linha.planejado) || 0;
  const consumido = Number(ap.consumido) || 0;
  const desvio = r3(consumido - planejado);
  const pct = planejado > 0 ? Math.round((desvio / planejado) * 1000) / 10 : (consumido > 0 ? 100 : 0);
  // decidido pela quantidade: com o % arredondado a 1 casa, 2501 sobre 2500 (0,04 %) passava com tolerância 0
  const limite = planejado > 0 ? (planejado * tol) / 100 : 0;
  const fora = Math.abs(desvio) > limite + 1e-9;
  const situacao = !fora ? 'ok' : (desvio > 0 ? 'acima' : 'abaixo');
  // sobra que não chega à medida mínima não volta ao estoque: é perda (só informa)
  const min = linha.etapa === 'tecido' ? Number((consumo.sobra_minima || {}).tecido_m) || 0 : 0;
  const sobraCurta = linha.etapa === 'tecido' && ap.sobra != null && Number(ap.sobra) > 0 && Number(ap.sobra) < min;
  return {
    situacao, tolerancia_pct: tol, desvio, desvio_pct: pct,
    exige_motivo: fora && consumo.exigir_motivo !== false && !ap.motivo_id,
    ...(sobraCurta ? { sobra_curta: true } : {}),
  };
}

/**
 * O quadro PLANEJADO × CONSUMIDO do pedido.
 * @param linhas        saída de `linhasPlanejadas(planoEmitido)`
 * @param apontamentos  linhas de `pcp_consumo_real`: [{ etapa, chave, consumido, sobra, motivo_id, motivo?, obs, por_nome, quando, descricao, unidade, planejado }]
 * @returns { etapas: [{ etapa, nome, unidade(s), linhas[], totais }], totais, orfaos[] }
 */
export function compararConsumo(linhas, apontamentos, cfg = PRODUCAO_CFG_PADRAO, { versao = null } = {}) {
  const ap = new Map((apontamentos || []).map((a) => [`${a.etapa}|${a.chave}`, a]));
  const usados = new Set();
  const etapas = ETAPAS.map((etapa) => {
    const daEtapa = (linhas || []).filter((l) => l.etapa === etapa).map((l) => {
      const a = ap.get(`${l.etapa}|${l.chave}`) || null;
      if (a) usados.add(`${l.etapa}|${l.chave}`);
      // lançado numa versão ANTERIOR do plano, e esta linha mudou na reemissão (o "rolo 1" de agora é outro rolo,
      // o perfil tem outro nº de barras): não se compara com o planejado de agora — a linha volta a PENDENTE e
      // mostra o que foi lançado, para conferir e lançar de novo (lançar corrige o registro antigo)
      if (a && versao != null && a.versao_plano != null && Number(a.versao_plano) !== Number(versao)
        && a.planejado != null && Math.abs(Number(a.planejado) - Number(l.planejado)) > 0.0005) {
        return {
          ...l, consumido: null, sobra: null, motivo_id: null, motivo: null, obs: null, por: null, quando: null,
          ...compararLinha(l, null, cfg),
          de_outra_versao: {
            versao: Number(a.versao_plano), planejado: Number(a.planejado), consumido: Number(a.consumido), sobra: a.sobra != null ? Number(a.sobra) : null,
            motivo: a.motivo || null, obs: a.obs || null, por: a.por_nome || null, quando: a.quando || null,
          },
        };
      }
      const c = compararLinha(l, a, cfg);
      return {
        ...l,
        consumido: a ? Number(a.consumido) : null,
        sobra: a && a.sobra != null ? Number(a.sobra) : null,
        motivo_id: a && a.motivo_id != null ? Number(a.motivo_id) : null,
        motivo: a ? (a.motivo || null) : null,
        obs: a ? (a.obs || null) : null,
        por: a ? (a.por_nome || null) : null,
        quando: a ? (a.quando || null) : null,
        ...c,
      };
    });
    // os totais só somam linhas da MESMA unidade (metros com metros, barras com barras)
    const porUnidade = new Map();
    for (const l of daEtapa) {
      if (!porUnidade.has(l.unidade)) porUnidade.set(l.unidade, { unidade: l.unidade, planejado: 0, planejado_apontado: 0, consumido: 0, sobra: 0 });
      const g = porUnidade.get(l.unidade);
      g.planejado += Number(l.planejado) || 0;
      if (l.consumido != null) { g.planejado_apontado += Number(l.planejado) || 0; g.consumido += l.consumido; g.sobra += l.sobra || 0; }
    }
    const unidades = [...porUnidade.values()].map((g) => {
      const desvio = r3(g.consumido - g.planejado_apontado);
      return {
        unidade: g.unidade, planejado: r3(g.planejado), planejado_apontado: r3(g.planejado_apontado), consumido: r3(g.consumido), sobra: r3(g.sobra),
        desvio, desvio_pct: g.planejado_apontado > 0 ? Math.round((desvio / g.planejado_apontado) * 1000) / 10 : null,
      };
    });
    return {
      etapa, nome: NOME_DA_ETAPA[etapa], linhas: daEtapa, unidades,
      totais: {
        linhas: daEtapa.length,
        apontadas: daEtapa.filter((l) => l.situacao !== 'pendente').length,
        pendentes: daEtapa.filter((l) => l.situacao === 'pendente').length,
        fora_da_tolerancia: daEtapa.filter((l) => l.situacao === 'acima' || l.situacao === 'abaixo').length,
        de_outra_versao: daEtapa.filter((l) => l.de_outra_versao).length,
        sem_motivo: daEtapa.filter((l) => l.exige_motivo).length,
      },
    };
  }).filter((e) => e.linhas.length);
  const soma = (k) => etapas.reduce((s, e) => s + e.totais[k], 0);
  return {
    etapas,
    totais: { linhas: soma('linhas'), apontadas: soma('apontadas'), pendentes: soma('pendentes'), fora_da_tolerancia: soma('fora_da_tolerancia'), sem_motivo: soma('sem_motivo'), de_outra_versao: soma('de_outra_versao') },
    // lançamentos de uma linha que não está mais no plano (o plano foi reemitido e a linha mudou)
    orfaos: (apontamentos || []).filter((a) => !usados.has(`${a.etapa}|${a.chave}`)).map((a) => ({
      etapa: a.etapa, chave: a.chave, descricao: a.descricao || a.chave, unidade: a.unidade || '', planejado: a.planejado != null ? Number(a.planejado) : null,
      consumido: Number(a.consumido), sobra: a.sobra != null ? Number(a.sobra) : null, motivo: a.motivo || null, obs: a.obs || null, por: a.por_nome || null, quando: a.quando || null,
    })),
  };
}

/**
 * 07/12/2026 — o que o plano usa do ESTOQUE DE TECIDO: `{ rolos, metros, comprar: { rolos, metros }, usos: [{ rolo_id,
 * codigo, metros }] }` (um por rolo do estoque; `usos` é o que a emissão RESERVA). Plano sem rolos físicos: zeros.
 */
export function usoDoEstoqueNoPlano(doc) {
  const usos = new Map();
  let comprarRolos = 0; let comprarMetros = 0;
  for (const t of (doc && doc.tecido) || []) {
    for (const l of t.larguras || []) {
      for (const r of l.rolos || []) {
        if (r.estoque && r.estoque.id != null && Number(r.usado_m) > 0) {
          // 14/12/2026 (R3-01) — o já cortado que já saiu dos metros do rolo (sobra/baixa) não é reservado de novo
          const m = r2(Number(r.usado_m) - (Number(r.descontado_m) || 0));
          if (m <= 0.009) continue;
          const id = Number(r.estoque.id);
          const u = usos.get(id) || { rolo_id: id, codigo: r.estoque.codigo || null, metros: 0 };
          u.metros = r2(u.metros + m);
          usos.set(id, u);
        } else if (r.a_comprar) { comprarRolos += 1; comprarMetros += Number(r.metros_rolo) || 0; }
      }
    }
  }
  const lista = [...usos.values()];
  return { rolos: lista.length, metros: r2(lista.reduce((s, u) => s + u.metros, 0)), comprar: { rolos: comprarRolos, metros: r2(comprarMetros) }, usos: lista };
}

/**
 * 14/12/2026 (R3-01) — o já cortado de cada rolo do estoque que JÁ SAIU dos metros dele: em cada rolo do plano com faixas
 * travadas (cortadas), `descontado_m` = o menor entre o registrado (sobra/baixa — `descontado`: Map(rolo_id → m)) e o que as
 * faixas travadas do rolo somam. `usoDoEstoqueNoPlano` reserva só o resto. Sem registro, o plano não muda. Muda `doc`.
 */
export function anotarDescontado(doc, descontado) {
  if (!descontado || !descontado.size) return doc;
  for (const t of (doc && doc.tecido) || []) for (const l of t.larguras || []) for (const r of l.rolos || []) {
    if (!r.estoque || r.estoque.id == null) continue;
    const reg = Number(descontado.get(Number(r.estoque.id))) || 0;
    const cortado = (r.faixas || []).filter((f) => f.travada === true).reduce((s, f) => s + (Number(f.comprimento_m) || 0), 0);
    const d = r2(Math.min(reg, cortado));
    if (d > 0.009) r.descontado_m = d;
  }
  return doc;
}

/**
 * Para a TRAVA do corte começado: o que cada rolo do estoque do plano EMITIDO ainda precisa reservado — o uso menos o já
 * cortado (faixa travada, ou com todas as peças cortadas agora — `cortadas`) que já saiu dos metros do rolo (`descontado`).
 * @returns [{ rolo_id, codigo, metros }] (o mesmo formato de `usoDoEstoqueNoPlano(doc).usos`)
 */
export function usoPendenteDoEstoque(doc, { cortadas = new Set(), descontado = new Map() } = {}) {
  const usos = new Map();
  for (const t of (doc && doc.tecido) || []) for (const l of t.larguras || []) for (const r of l.rolos || []) {
    if (!r.estoque || r.estoque.id == null || !(Number(r.usado_m) > 0)) continue;
    const id = Number(r.estoque.id);
    const cortado = (r.faixas || []).filter((f) => f.travada === true || ((f.pecas || []).length && (f.pecas || []).every((x) => cortadas.has(Number(x.id)))))
      .reduce((s, f) => s + (Number(f.comprimento_m) || 0), 0);
    const d = Math.min(Math.max(Number(r.descontado_m) || 0, Number(descontado.get(id)) || 0), cortado);
    const u = usos.get(id) || { rolo_id: id, codigo: r.estoque.codigo || null, metros: 0 };
    u.metros = r2(u.metros + Math.max(0, Number(r.usado_m) - d));
    usos.set(id, u);
  }
  return [...usos.values()];
}

/** O resumo do plano que fica ao lado do retrato (para listar as emissões sem abrir o JSON inteiro). */
export function resumoDoPlano(doc, fila) {
  const d = doc || {};
  return {
    pecas: (d.pecas || []).length,
    partes: (d.partes || []).length,
    tecido_m: r2(((d.tecido || []).flatMap((t) => t.larguras || [])).reduce((s, l) => s + (Number(l.metros) || 0), 0)),
    rolos: ((d.tecido || []).flatMap((t) => t.larguras || [])).reduce((s, l) => s + (Number(l.n_rolos) || 0), 0),
    // 07/12/2026 — os rolos do ESTOQUE DE TECIDO que este plano usa (são os que a emissão reserva) e os a comprar;
    // só quando o plano é por rolo físico (plano de antes: o resumo de sempre)
    ...(((u) => (u.rolos || u.comprar.rolos ? { tecido_estoque: { rolos: u.rolos, metros: u.metros, comprar: u.comprar } } : {}))(usoDoEstoqueNoPlano(d))),
    barras: (d.perfis || []).reduce((s, x) => s + (Number(x.n_barras) || 0), 0),
    fonte_cortes: d.conferencia ? d.conferencia.fonte : null,
    divergencias: d.conferencia ? (d.conferencia.divergencias || []).filter((x) => x.tipo === 'medida' || x.tipo === 'quantidade').length : 0,
    fila: fila || null,
  };
}
