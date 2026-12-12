/**
 * ESTOQUE DE TECIDO (04/12/2026) — regras PURAS (sem banco; teste: test/tecido-estoque.test.mjs).
 *
 * Pedido do cliente: o plano de corte do tecido tem de usar os ROLOS que a fábrica tem — cada rolo com o seu
 * comprimento —, em vez de supor rolos iguais de 50 m. Rolos sem diferença entre si (mesmo tom, mesma faixa)
 * são marcados como "iguais" (o mesmo `grupo`): só rolos iguais podem dividir um cômodo maior que um rolo.
 * No sheer, o rolo pode vir com a faixa (faixa de tecido / faixa de tela, em cm) diferente do padrão da coleção.
 *
 * Aqui: a leitura da lista de metros digitada ("50 51 47 43"), a validação de um rolo, o próximo rótulo de
 * grupo (A…Z, AA, AB…), o resumo por tecido e o que o planejador (Núcleo de Produtos) recebe de cada rolo.
 * O banco é `tecido-estoque-db.js`; as rotas, `routes/tecido-estoque.js`.
 */
import { HttpError } from './util.js';

export const SITUACOES = ['disponivel', 'esgotado', 'inativo'];
export const MAX_METROS_ROLO = 2000;      // um rolo nunca passa disso (o campo é NUMERIC(8,2))
export const MAX_ROLOS_DE_UMA_VEZ = 200;  // cadastro em lote
export const LARGURA_MIN_M = 0.3;
export const LARGURA_MAX_M = 6;
export const FAIXA_MAX_CM = 100;
export const RESTO_MINIMO_M = 0.05;       // menos que isso no rolo = esgotado (5 cm não é tecido aproveitável)

export const arred2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const arred3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const numOuNull = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Erro de validação (422) com o CAMPO — a tela marca o campo. */
export function erroDeCampo(message, campo, status = 422) {
  const e = new HttpError(status, message);
  if (campo) e.campo = campo;
  return e;
}

/** Número em metros/cm para as mensagens: vírgula decimal, até 3 casas. */
export const fmtNum = (n, casas = 3) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });

/**
 * Lê um número digitado: `12`, `12,5`, `12.5`, `1.234,5`. `1.250` (ponto de milhar ou decimal?) é ambíguo e
 * é recusado — a mesma regra do apontamento do consumo (plano-emitido.js `numero`).
 * @returns number · null (vazio = não informado) · NaN (não é número)
 */
export function lerNumero(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;                      // booleano, lista, objeto: não é número
  const t = v.replace(/\s/g, '');
  if (t === '') return null;
  if (/^\d+$/.test(t)) return Number(t);
  if (/^\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));                                   // 12,5
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.')); // 1.234,5
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return NaN;              // "1.250": ambíguo, recusa
  if (/^\d+\.\d+$/.test(t)) return Number(t);                 // 12.5 (ponto decimal)
  return NaN;
}

/** Uma medida digitada, aceitando a unidade no fim ("2,80 m", "10 cm"): lerNumero sem a unidade. */
export function lerMedida(v, unidade = 'm') {
  if (typeof v !== 'string') return lerNumero(v);
  return lerNumero(v.trim().replace(unidade === 'cm' ? /\s*cm$/i : /\s*m$/i, ''));
}

/** Texto de cadastro: espaços juntados, sem espaço nas pontas. */
export const texto = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Chave de comparação de nomes: sem acento, sem caixa, espaços juntados. */
export const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** O tecido (coleção × cor) para comparar: "AM 2861" = "am  2861"; "Bege" = "BEGE"; "Açaí" = "acai". */
export const chaveDoTecido = (colecao, cor) => `${normalizar(colecao)}|${normalizar(cor)}`;

/** O tecido E a largura do rolo — o que "iguais" exige em comum. */
export const chaveDoRolo = (r) => `${chaveDoTecido(r && r.colecao, r && r.cor)}|${arred3(Number(r && r.largura_m)).toFixed(3)}`;

/** Os dois rolos são do mesmo tecido, cor e largura? */
export const mesmoTecido = (a, b) => chaveDoRolo(a) === chaveDoRolo(b);

/**
 * Lista de metros digitada no cadastro em lote — um rolo por número. Separadores: espaço, quebra de linha e
 * ";". A VÍRGULA é decimal ("47,5"); vírgula no fim do número ("50, 51, 47") é só separador. Aceita o "m"
 * da unidade ("50m", "50 m").
 * @returns number[] (cada um com 2 casas) · lança 422 dizendo a entrada que não serve
 */
export function lerListaDeMetros(entrada) {
  const bruto = Array.isArray(entrada) ? entrada.join(' ') : (typeof entrada === 'number' ? String(entrada) : String(entrada ?? ''));
  const out = [];
  for (const tok of bruto.split(/[\s;]+/)) {
    if (!tok || /^m$/i.test(tok)) continue;
    const t = tok.replace(/m$/i, '').replace(/,$/, '').replace(/m$/i, '');
    if (!t) continue;                                         // a vírgula solta de "50 , 51"
    const n = lerNumero(t);
    if (n == null || Number.isNaN(n)) {
      throw erroDeCampo(`“${tok}” não é um número de metros — um número por rolo, com vírgula nos decimais e sem ponto de milhar (ex.: 50 51 47,5 43)`, 'lista_metros');
    }
    const m = arred2(n);
    if (!(m > 0) || m > MAX_METROS_ROLO) {
      throw erroDeCampo(`“${tok}”: cada rolo tem de ter mais de 0 m e no máximo ${fmtNum(MAX_METROS_ROLO)} m`, 'lista_metros');
    }
    out.push(m);
  }
  if (!out.length) throw erroDeCampo('Informe os metros de cada rolo — um por linha ou separados por espaço (ex.: 50 51 47 43)', 'lista_metros');
  if (out.length > MAX_ROLOS_DE_UMA_VEZ) throw erroDeCampo(`No máximo ${MAX_ROLOS_DE_UMA_VEZ} rolos de uma vez (a lista tem ${out.length})`, 'lista_metros');
  return out;
}

/**
 * Valida (e normaliza) um rolo.
 * `parcial: false` (cadastro): coleção, largura e metros (> 0) obrigatórios; todas as chaves voltam.
 * `parcial: true` (edição): só as chaves PRESENTES no corpo voltam (e são validadas); metros pode ser 0.
 * Faixa: as duas vazias (= o padrão da coleção) ou as duas com número (0 < x ≤ 100 cm); na edição, quem manda
 * uma das duas manda as duas.
 * @returns { colecao, cor, largura_m, metros, grupo, lote, faixa_tecido_cm, faixa_tela_cm, obs, situacao }
 * Erros: 422 `{ status, message, campo }`.
 */
export function validarRolo(bruto, { parcial = false } = {}) {
  const d = bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {};
  const tem = (k) => Object.prototype.hasOwnProperty.call(d, k) && d[k] !== undefined;
  const pede = (k) => !parcial || tem(k);
  const out = {};

  if (pede('colecao')) {
    const c = texto(d.colecao);
    if (!c) throw erroDeCampo('Informe a coleção do tecido', 'colecao');
    if (c.length > 200) throw erroDeCampo('Coleção muito longa (máx. 200 caracteres)', 'colecao');
    out.colecao = c;
  }
  if (pede('cor')) {
    const c = texto(d.cor);
    if (c.length > 100) throw erroDeCampo('Cor muito longa (máx. 100 caracteres)', 'cor');
    out.cor = c;
  }
  if (pede('largura_m')) {
    const n = lerMedida(d.largura_m, 'm');
    if (n == null) throw erroDeCampo('Informe a largura do rolo, em metros (ex.: 2,80)', 'largura_m');
    if (Number.isNaN(n)) throw erroDeCampo('Largura inválida — informe em METROS, com vírgula nos decimais (ex.: 2,80)', 'largura_m');
    if (n > LARGURA_MAX_M) throw erroDeCampo(`A largura é em METROS: ${fmtNum(n)} passa de ${fmtNum(LARGURA_MAX_M)} m — para um rolo de 2,20 m de largura digite “2,20”, não “220”`, 'largura_m');
    if (n < LARGURA_MIN_M) throw erroDeCampo(`Largura inválida — o rolo tem de ${fmtNum(LARGURA_MIN_M, 2)} m a ${fmtNum(LARGURA_MAX_M, 2)} m de largura (em metros, ex.: 2,80)`, 'largura_m');
    out.largura_m = arred3(n);
  }
  if (pede('metros')) {
    const n = lerMedida(d.metros, 'm');
    if (n == null) throw erroDeCampo('Informe os metros do rolo', 'metros');
    if (Number.isNaN(n)) throw erroDeCampo('Metros inválidos — use vírgula nos decimais e sem ponto de milhar (ex.: 47,5)', 'metros');
    const m = arred2(n);
    if (m < 0 || m > MAX_METROS_ROLO) throw erroDeCampo(`Metros inválidos — o rolo tem de 0 a ${fmtNum(MAX_METROS_ROLO)} m`, 'metros');
    if (!parcial && !(m > 0)) throw erroDeCampo('O rolo tem de ter mais de 0 m', 'metros');
    out.metros = m;
  }
  // os metros com que o rolo ENTROU (o número grande da etiqueta): no cadastro são os próprios metros; na edição
  // corrigem o erro de digitação do cadastro (revisão de 08/12: antes, só excluindo e recadastrando o rolo)
  if (parcial && tem('metros_entrada')) {
    const n = lerMedida(d.metros_entrada, 'm');
    if (n == null || Number.isNaN(n)) throw erroDeCampo('Metros na entrada inválidos — use vírgula nos decimais (ex.: 50 ou 47,5)', 'metros_entrada');
    const m = arred2(n);
    if (!(m > 0) || m > MAX_METROS_ROLO) throw erroDeCampo(`Metros na entrada inválidos — o rolo entra com mais de 0 e até ${fmtNum(MAX_METROS_ROLO)} m`, 'metros_entrada');
    out.metros_entrada = m;
  }
  if (pede('grupo')) {
    const g = texto(d.grupo).toUpperCase();
    if (g.length > 40) throw erroDeCampo('Grupo de iguais muito longo (máx. 40 caracteres)', 'grupo');
    out.grupo = g || null;
  }
  if (pede('lote')) {
    const l = texto(d.lote);
    if (l.length > 80) throw erroDeCampo('Lote muito longo (máx. 80 caracteres)', 'lote');
    out.lote = l || null;
  }
  if (!parcial || tem('faixa_tecido_cm') || tem('faixa_tela_cm')) {
    const ft = lerMedida(d.faixa_tecido_cm, 'cm');
    const fl = lerMedida(d.faixa_tela_cm, 'cm');
    if (ft == null && fl == null) {
      out.faixa_tecido_cm = null;
      out.faixa_tela_cm = null;
    } else {
      const ok = (x) => x != null && !Number.isNaN(x) && x > 0 && x <= FAIXA_MAX_CM;
      if (!ok(ft) || !ok(fl)) {
        throw erroDeCampo(`Informe a faixa de tecido e a faixa de tela (cm, até ${FAIXA_MAX_CM}), ou deixe as duas vazias (= o padrão da coleção)`, ok(ft) ? 'faixa_tela_cm' : 'faixa_tecido_cm');
      }
      out.faixa_tecido_cm = arred2(ft);
      out.faixa_tela_cm = arred2(fl);
    }
  }
  if (pede('obs')) {
    const o = String(d.obs ?? '').trim();
    if (o.length > 2000) throw erroDeCampo('Observação muito longa (máx. 2000 caracteres)', 'obs');
    out.obs = o || null;
  }
  if (pede('situacao')) {
    const s = normalizar(d.situacao) || (parcial ? '' : 'disponivel');
    if (!SITUACOES.includes(s)) throw erroDeCampo('Situação inválida — use disponível, esgotado ou inativo', 'situacao');
    out.situacao = s;
  }
  return out;
}

/** 1 → A, 26 → Z, 27 → AA, 28 → AB… (as colunas da planilha). */
export function rotuloDoGrupo(n) {
  let s = '';
  let x = Math.floor(Number(n));
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

/** O próximo rótulo de grupo LIVRE: A…Z, depois AA, AB… (`existentes` = os rótulos em uso; caixa não conta). */
export function proximoGrupo(existentes) {
  const usados = new Set((existentes || []).filter((v) => v != null).map((v) => texto(v).toUpperCase()).filter(Boolean));
  for (let n = 1; n < 1e6; n += 1) {
    const r = rotuloDoGrupo(n);
    if (!usados.has(r)) return r;
  }
  throw new Error('rótulos de grupo esgotados');
}

/** Só rolos do mesmo tecido, cor e largura podem ser "iguais" — lança 422 dizendo os tecidos selecionados. */
export function conferirMesmoTecido(rolos) {
  const lista = rolos || [];
  const tecidos = new Map();
  for (const r of lista) {
    const k = chaveDoRolo(r);
    if (!tecidos.has(k)) tecidos.set(k, `${texto(r.colecao)}${texto(r.cor) ? ` · ${texto(r.cor)}` : ''} · ${fmtNum(Number(r.largura_m))} m`);
  }
  if (tecidos.size > 1) {
    throw erroDeCampo(`Só rolos do mesmo tecido, da mesma cor e da mesma largura podem ser iguais — os selecionados são de: ${[...tecidos.values()].join('; ')}`, 'ids');
  }
}

/**
 * A situação do rolo depois que os metros mudam (sobra, baixa, edição): menos de 5 cm = esgotado; o esgotado
 * que volta a ter tecido volta a disponível; o inativo continua inativo.
 */
export function situacaoPelosMetros(atual, metros) {
  if (!(Number(metros) >= RESTO_MINIMO_M)) return 'esgotado';
  if (!atual || atual === 'esgotado') return 'disponivel';
  return atual;
}

/** A BAIXA pelo plano num rolo: desconta o que o plano reservou (nunca abaixo de 0). */
export function baixaNoRolo(rolo, reservado) {
  const antes = arred2(Number(rolo && rolo.metros) || 0);
  const baixado = arred2(Math.max(0, Number(reservado) || 0));
  const depois = arred2(Math.max(0, antes - baixado));
  return { antes, baixado, depois, situacao: situacaoPelosMetros(rolo && rolo.situacao, depois) };
}

/** O CÔMODO de uma peça como o Núcleo o lê (v14.100): o Ambiente sem o número da janela do fim ("Galeria - 01"). */
export const chaveDoComodo = (ambiente) => normalizar(texto(ambiente).replace(/\s*[-–—]\s*\d{1,2}$/, ''));

/**
 * A DIVISÃO À MÃO do pedido inteiro (depois de gravar), peça a peça: `linhas` = [{ peca_id, ambiente, colecao, cor,
 * rolo: { codigo, grupo, colecao, cor, largura_m } }] (colecao/cor = o tecido da PEÇA, como a venda cotou).
 * (1) a peça só vai a rolo do tecido dela (409); (2) o mesmo cômodo do mesmo tecido em rolos que NÃO são iguais
 * entre si (ou de larguras diferentes) NÃO é recusado (10/12/2026: o PCP encaixa as peças à mão em qualquer rolo) —
 * vira AVISO, também quando as escolhas vieram em gravações diferentes. Devolve { avisos: [texto] }.
 */
export function conferirDivisaoDoPedido(linhas) {
  const outroTecido = [];
  const porComodo = new Map();
  for (const l of linhas || []) {
    const r = l.rolo || {};
    if (texto(l.colecao) && (normalizar(l.colecao) !== normalizar(r.colecao)
      || (texto(l.cor) && texto(r.cor) && normalizar(l.cor) !== normalizar(r.cor)))) {
      outroTecido.push(`peça ${l.peca_id} (${texto(l.colecao)}${texto(l.cor) ? ` · ${texto(l.cor)}` : ''}) → ${r.codigo} (${texto(r.colecao)}${texto(r.cor) ? ` · ${texto(r.cor)}` : ''})`);
      continue;
    }
    const k = `${chaveDoTecido(r.colecao, r.cor)}|${chaveDoComodo(l.ambiente)}`;
    if (!porComodo.has(k)) porComodo.set(k, { comodo: texto(l.ambiente).replace(/\s*[-–—]\s*\d{1,2}$/, '') || '(sem ambiente)', rolos: new Map() });
    porComodo.get(k).rolos.set(r.codigo, r);
  }
  if (outroTecido.length) {
    throw erroDeCampo(`A peça só pode ir a um rolo do tecido dela: ${outroTecido.slice(0, 5).join(' · ')}${outroTecido.length > 5 ? ` (e mais ${outroTecido.length - 5})` : ''}. Recarregue o lote de produção e escolha de novo.`, 'rolo_id', 409);
  }
  const avisos = [];
  for (const { comodo, rolos } of porComodo.values()) {
    const lista = [...rolos.values()];
    if (lista.length < 2) continue;
    const grupos = new Set(lista.map((x) => texto(x.grupo).toUpperCase()));
    const larguras = new Set(lista.map((x) => Number(x.largura_m)));
    if (grupos.size > 1 || grupos.has('') || larguras.size > 1) {
      avisos.push(`O cômodo «${comodo}» ficou dividido entre rolos que NÃO são iguais entre si (${lista.map((x) => `${x.codigo}: ${fmtNum(Number(x.largura_m))} m, ${x.grupo ? `iguais ${x.grupo}` : 'sem igual'}`).join(' · ')}) — confira o tom e a faixa antes de cortar.`);
    }
  }
  return { avisos };
}

/**
 * Os rolos de um tecido-filtro? `tecidos` = [{ colecao, cor }]; `cor` AUSENTE (null/undefined) = qualquer cor
 * da coleção; `cor: ''` = só os rolos sem cor. `null` = todos.
 */
export function filtrarPorTecidos(rolos, tecidos) {
  if (!Array.isArray(tecidos)) return rolos || [];
  const exatos = new Set();
  const colecoes = new Set();
  for (const t of tecidos) {
    if (!t) continue;
    if (t.cor == null) colecoes.add(normalizar(t.colecao));
    else exatos.add(chaveDoTecido(t.colecao, t.cor));
  }
  return (rolos || []).filter((r) => exatos.has(chaveDoTecido(r.colecao, r.cor)) || colecoes.has(normalizar(r.colecao)));
}

/**
 * Uma linha do banco (`pcp_tecido_rolos` + `reservas` agregadas) no formato da API: números como números,
 * `reservado_m` (todas as reservas) e `disponivel_m` = o rolo menos as reservas — dos OUTROS pedidos quando
 * `pedido` é dado (o que o plano DESTE pedido pode usar). Rolo que não está disponível (esgotado/inativo) tem
 * `disponivel_m` 0.
 */
export function formatarRolo(row, { pedido = null } = {}) {
  const metros = arred2(Number(row.metros) || 0);
  const reservas = (Array.isArray(row.reservas) ? row.reservas : []).map((x) => ({
    pedido: x.pedido,
    metros: arred2(Number(x.metros) || 0),
    versao: x.versao == null ? null : Number(x.versao),
  }));
  const reservado = arred2(reservas.reduce((a, x) => a + x.metros, 0));
  const ped = pedido == null ? '' : String(pedido).trim();
  const deOutros = ped ? arred2(reservas.filter((x) => x.pedido !== ped).reduce((a, x) => a + x.metros, 0)) : reservado;
  return {
    id: Number(row.id),
    codigo: row.codigo,
    colecao: row.colecao,
    cor: row.cor ?? '',
    largura_m: arred3(Number(row.largura_m)),
    metros,
    metros_entrada: numOuNull(row.metros_entrada) == null ? null : arred2(Number(row.metros_entrada)),
    grupo: row.grupo || null,
    lote: row.lote || null,
    faixa_tecido_cm: numOuNull(row.faixa_tecido_cm),
    faixa_tela_cm: numOuNull(row.faixa_tela_cm),
    situacao: row.situacao,
    obs: row.obs || null,
    criado_por: row.criado_por == null ? null : Number(row.criado_por),
    criado_por_nome: row.criado_por_nome || null,
    criado_em: row.criado_em ?? null,
    atualizado_em: row.atualizado_em ?? null,
    reservado_m: reservado,
    disponivel_m: row.situacao === 'disponivel' ? Math.max(0, arred2(metros - deOutros)) : 0,
    reservas,
    etiqueta_vezes: Number(row.etiqueta_vezes) || 0,
    etiqueta_em: row.etiqueta_em ?? null,
  };
}

export const MAX_ETIQUETAS_DE_UMA_VEZ = 500;
// a lista que CHEGA (com repetidos) também tem teto: acima dele nem se percorre (revisão de 08/12: uma lista de 200 mil
// ids, abaixo do limite do corpo JSON, parava o processo da Fábrica por ~17 s antes de o teto de 500 ser conferido)
export const MAX_IDS_RECEBIDOS_ETIQUETAS = 4 * MAX_ETIQUETAS_DE_UMA_VEZ;

/**
 * Os ids dos rolos de uma impressão de etiquetas (08/12/2026), na ORDEM em que vieram (a da tela), sem repetir.
 * Lista vazia, id inválido, mais de 500 rolos ou mais de 2.000 ids recebidos = 422 com o campo.
 */
export function lerIdsDasEtiquetas(ids) {
  if (!Array.isArray(ids) || !ids.length) throw erroDeCampo('Escolha os rolos das etiquetas (ids)', 'ids');
  const demais = () => erroDeCampo(`No máximo ${MAX_ETIQUETAS_DE_UMA_VEZ} rolos de uma vez`, 'ids');
  if (ids.length > MAX_IDS_RECEBIDOS_ETIQUETAS) throw demais();
  const vistos = new Set();
  const lista = [];
  for (const x of ids) {
    const n = typeof x === 'string' && /^\s*\d+\s*$/.test(x) ? Number(x) : x;
    if (!Number.isInteger(n) || n <= 0 || n > 2147483647) throw erroDeCampo('Rolo inválido na lista das etiquetas', 'ids');
    if (vistos.has(n)) continue;
    vistos.add(n);
    lista.push(n);
    if (lista.length > MAX_ETIQUETAS_DE_UMA_VEZ) throw demais();
  }
  return lista;
}

/**
 * O que o PLANEJADOR do corte (Núcleo de Produtos) recebe: só os rolos disponíveis, com o que cada um tem
 * livre (`disponivel_m` — o rolo menos o que os OUTROS pedidos reservaram, quando a lista é de um pedido).
 * @param rolos linhas de `listarRolos` (com `disponivel_m`)
 * @returns [{ id, codigo, colecao, cor, largura, metros, grupo, lote, faixa_tecido_cm, faixa_tela_cm }]
 */
export function rolosParaONucleo(rolos) {
  return (rolos || [])
    .filter((r) => r && r.situacao === 'disponivel' && Number(r.disponivel_m) > 0.009)
    .map((r) => ({
      id: Number(r.id),
      codigo: r.codigo,
      colecao: r.colecao,
      cor: r.cor ?? '',
      largura: Number(r.largura_m),
      metros: arred2(Number(r.disponivel_m)),
      grupo: r.grupo || null,
      lote: r.lote || null,
      faixa_tecido_cm: numOuNull(r.faixa_tecido_cm),
      faixa_tela_cm: numOuNull(r.faixa_tela_cm),
    }));
}

const ordemDoRotulo = (a, b) => (a.length - b.length) || a.localeCompare(b, 'pt-BR');

/**
 * O resumo por TECIDO (coleção · cor · largura): rolos, metros, reservado, disponível e os grupos de iguais.
 * @param rolos linhas de `listarRolos` (com `reservado_m` e `disponivel_m`)
 * @returns [{ colecao, cor, largura_m, rolos, metros, reservado_m, disponivel_m, grupos: [{ grupo, rolos, metros, disponivel_m }] }]
 */
export function resumirRolos(rolos) {
  const mapa = new Map();
  for (const r of rolos || []) {
    if (!r) continue;
    const k = chaveDoRolo(r);
    if (!mapa.has(k)) {
      mapa.set(k, { colecao: texto(r.colecao), cor: texto(r.cor), largura_m: arred3(Number(r.largura_m)), rolos: 0, metros: 0, reservado_m: 0, disponivel_m: 0, grupos: new Map() });
    }
    const g = mapa.get(k);
    g.rolos += 1;
    g.metros += Number(r.metros) || 0;
    g.reservado_m += Number(r.reservado_m) || 0;
    g.disponivel_m += Number(r.disponivel_m) || 0;
    if (r.grupo) {
      const gg = g.grupos.get(r.grupo) || { grupo: r.grupo, rolos: 0, metros: 0, disponivel_m: 0 };
      gg.rolos += 1;
      gg.metros += Number(r.metros) || 0;
      gg.disponivel_m += Number(r.disponivel_m) || 0;
      g.grupos.set(r.grupo, gg);
    }
  }
  return [...mapa.values()]
    .map((g) => ({
      ...g,
      metros: arred2(g.metros),
      reservado_m: arred2(g.reservado_m),
      disponivel_m: arred2(g.disponivel_m),
      grupos: [...g.grupos.values()]
        .sort((a, b) => ordemDoRotulo(a.grupo, b.grupo))
        .map((x) => ({ ...x, metros: arred2(x.metros), disponivel_m: arred2(x.disponivel_m) })),
    }))
    .sort((a, b) => a.colecao.localeCompare(b.colecao, 'pt-BR') || a.cor.localeCompare(b.cor, 'pt-BR') || a.largura_m - b.largura_m);
}
