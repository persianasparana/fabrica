/**
 * O MODELO DE ETIQUETA — parte PURA (07/12/2026; sem banco: `test/etiqueta-modelo.test.mjs`): o dicionário de campos
 * que um modelo pode mostrar, os campos que vêm do PLANO DE PRODUÇÃO, o TUBO da peça e a conferência / normalização
 * do modelo que o editor grava (os campos com as opções de desenho e o `layout`). Quem lê o banco é `etiquetas.js`;
 * quem desenha é `pcp/public/assets/js/etiqueta-desenho.js`; as rotas são `routes/etiquetas.js`.
 */
import { HttpError } from './util.js';
import { linhaDoSku } from './nucleo-spec.js';

/**
 * Campos disponíveis para os modelos (dicionário). `attr:<chave>` também vale (qualquer campo do formulário do
 * Comercial). `grupo` organiza a lista do editor; `fonte: 'plano'` = o valor vem do PLANO DE PRODUÇÃO do pedido (fica
 * vazio sem plano — pedido antigo, Núcleo fora); `fonte: 'desenho'` = não é dado da peça (texto fixo, linha).
 */
export const CAMPOS_ETIQUETA = [
  { chave: 'pedido',       rotulo: 'Pedido', grupo: 'Pedido' },
  { chave: 'cliente',      rotulo: 'Cliente', grupo: 'Pedido' },
  { chave: 'grupo_pedido', rotulo: 'Grupo no pedido (parte/bloco do orçamento)', grupo: 'Pedido' },
  { chave: 'ambiente',     rotulo: 'Ambiente', grupo: 'Pedido' },
  { chave: 'janela',       rotulo: 'Janela/vão', grupo: 'Pedido' },
  { chave: 'data_cliente', rotulo: 'Prazo do cliente', grupo: 'Pedido' },
  { chave: 'chegada_pcp',  rotulo: 'Entrada no PCP', grupo: 'Pedido' },
  { chave: 'item',         rotulo: 'Item do pedido (nº)', grupo: 'Peça' },
  { chave: 'peca',         rotulo: 'Peça (n/total)', grupo: 'Peça' },
  { chave: 'peca_pedido',  rotulo: 'Peça no pedido (n/total do pedido)', grupo: 'Peça' },
  { chave: 'medidas',      rotulo: 'Medidas (L×A)', grupo: 'Peça' },
  { chave: 'produto',      rotulo: 'Produto (tipo da peça vendida)', grupo: 'Produto' },
  { chave: 'produto_tubo', rotulo: 'Produto + tubo (tipo da peça com o tubo)', grupo: 'Produto' },
  { chave: 'tubo',         rotulo: 'Tubo (mm)', grupo: 'Produto' },
  { chave: 'modelo',       rotulo: 'Modelo como a venda cotou (Motor de cálculo)', grupo: 'Produto' },
  { chave: 'estrutura',    rotulo: 'Estrutura do Produto (PCP)', grupo: 'Produto' },
  { chave: 'acabamento',   rotulo: 'Acabamento (Trilho Plus/Bandô...)', grupo: 'Produto' },
  { chave: 'cor_perfil',   rotulo: 'Cor do perfil', grupo: 'Produto' },
  { chave: 'cor_componentes', rotulo: 'Cor dos componentes', grupo: 'Produto' },
  { chave: 'acionamento',  rotulo: 'Acionamento', grupo: 'Comando' },
  { chave: 'lado',         rotulo: 'Lado do acionamento', grupo: 'Comando' },
  { chave: 'altura_comando', rotulo: 'Altura do comando', grupo: 'Comando' },
  { chave: 'enrolamento',  rotulo: 'Enrolamento (padrão/invertido)', grupo: 'Comando' },
  { chave: 'colecao',      rotulo: 'Coleção', grupo: 'Tecido' },
  { chave: 'cor_tecido',   rotulo: 'Cor do tecido', grupo: 'Tecido' },
  { chave: 'tecido_corte', rotulo: 'Corte do tecido L × A (plano)', grupo: 'Tecido', fonte: 'plano' },
  // 29/11/2026 — a posição da peça no plano de produção (opcionais; vazios quando o pedido não tem plano)
  { chave: 'corte_tecido', rotulo: 'Corte do tecido no plano (rolo · faixa)', grupo: 'Tecido', fonte: 'plano' },
  { chave: 'cortes_perfil', rotulo: 'Cortes de perfil da peça (plano)', grupo: 'Perfis', fonte: 'plano' },
  { chave: 'sequencia',    rotulo: 'Sequência no plano (nº/total)', grupo: 'Plano', fonte: 'plano' },
  { chave: 'setor',        rotulo: 'Setor', grupo: 'Plano' },
  { chave: 'tipo',         rotulo: 'Tipo de produção (Produção nova, Retrabalho…)', grupo: 'Plano' },
  { chave: 'observacoes',  rotulo: 'Observações', grupo: 'Outros' },
  { chave: 'atributos',    rotulo: 'Demais atributos do formulário', grupo: 'Outros' },
  { chave: 'marca',        rotulo: 'Marca (Persianas Paraná)', grupo: 'Outros' },
  { chave: '_texto',       rotulo: 'Texto fixo (o texto é o rótulo)', grupo: 'Desenho', fonte: 'desenho' },
  { chave: '_linha',       rotulo: 'Linha divisória', grupo: 'Desenho', fonte: 'desenho' },
];

/** os campos que vêm do PLANO DE PRODUÇÃO — o modelo que usa algum deles faz a etiqueta ler o plano do pedido */
export const CAMPOS_DO_PLANO = new Set(CAMPOS_ETIQUETA.filter((c) => c.fonte === 'plano').map((c) => c.chave));

/** o modelo mostra algum campo que vem do plano de produção? */
export function modeloUsaPlano(modelo) {
  return !!(modelo && Array.isArray(modelo.campos) && modelo.campos.some((c) => c && CAMPOS_DO_PLANO.has(String(c.chave))));
}

/** famílias de Estrutura do PCP em que o campo "tubo" é o TUBO da peça (nas horizontais é a lâmina) */
const FAMILIAS_DE_ROLO = new Set(['SOFT', 'PREMIUM', 'MOTORIZADAS', 'INTERMEDIARIO', 'ACOPLADA']);

/**
 * A peça é de ROLÔ (tem tubo)? Pela linha do SKU do Núcleo — o da peça (`pcp_itens.produto_sku`), senão o que a venda
 * gravou na especificação — e, sem SKU reconhecido, pela família da Estrutura do Produto do PCP.
 * @returns true (rolô) | false (painel, romana, cortina, cortina fixa, PH25/PH50, vertical, celular, toldo…) | null (não dá para saber)
 */
export function pecaDeRolo({ sku = null, spec = null, estruturaFamilia = null } = {}) {
  const s = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {};
  // o sentinela do Núcleo ("__painel") também diz a linha
  const daLinha = (x) => linhaDoSku(String(x == null ? '' : x).trim().replace(/^_+/, ''));
  const linha = daLinha(sku) || daLinha(s.produto_sku)
    || daLinha(s.cotacao && typeof s.cotacao === 'object' ? s.cotacao.produto : null);
  if (linha) return linha === 'rolo';
  const familia = String(estruturaFamilia || '').trim().toUpperCase();
  return familia ? FAMILIAS_DE_ROLO.has(familia) : null;
}

/**
 * O TUBO da peça (mm) para a etiqueta, pelo que a VENDA gravou — é o tubo cobrado e o que a lista de materiais separa:
 * o tubo forçado pelo admin (`nucleoTuboManual`) › o tubo equiparado do ambiente (`cotacao.tubo_equiparado`) › o
 * "(tubo NN)" do nome cotado (`nucleoProdutoNome` — o tubo efetivo da cotação, já com a equiparação) › o tubo que
 * a peça teria sozinha (`nucleoTuboAuto`, o "tubo natural" que o Motor ecoa) — e, sem nada disso, o tubo da
 * Estrutura do Produto do PCP (só nas famílias de rolô: nas persianas horizontais o campo "tubo" da Estrutura é a
 * lâmina). Peça que NÃO é de rolô (painel, romana, cortina…) não tem tubo, mesmo que a venda tenha ecoado um.
 * O plano de produção só completa o tubo que a venda não disse (`sequencia-plano.js etiquetaComOPlano`).
 * @returns { mm, origem: 'venda' | 'estrutura' } | null
 */
export function tuboDaPeca({ spec = null, estruturaTubo = null, estruturaFamilia = null, sku = null } = {}) {
  const s = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {};
  if (pecaDeRolo({ sku, spec: s, estruturaFamilia }) === false) return null;
  // o número do tubo: 32, "32", "32mm", "47 mm", "32,5" — o primeiro número do texto, com o sinal (negativo não é tubo)
  const mm = (v) => {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    const m = typeof v === 'number' ? [String(v)] : /-?\d+(?:[.,]\d+)?/.exec(String(v));
    const n = m ? Number(m[0].replace(',', '.')) : NaN;
    return Number.isFinite(n) && n > 0 && n < 500 ? n : null;
  };
  const doNome = () => { const m = /\(tubo\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\)/i.exec(String(s.nucleoProdutoNome || '')); return m ? mm(m[1]) : null; };
  const daVenda = mm(s.nucleoTuboManual)
    ?? mm(s.cotacao && typeof s.cotacao === 'object' ? s.cotacao.tubo_equiparado : null)
    ?? doNome()
    ?? mm(s.nucleoTuboAuto);
  if (daVenda) return { mm: daVenda, origem: 'venda' };
  const daEstrutura = FAMILIAS_DE_ROLO.has(String(estruturaFamilia || '').trim().toUpperCase()) ? mm(estruturaTubo) : null;
  return daEstrutura ? { mm: daEstrutura, origem: 'estrutura' } : null;
}

/** o código impresso na etiqueta */
export const CODIGOS = ['NENHUM', 'BARRAS', 'QR', 'AMBOS'];

/** confere o modelo que chega do editor (POST inteiro; PUT parcial) — 422 com o que está errado */
export function validarModelo(d, partial = false) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new HttpError(422, 'Modelo inválido');
  if ((!partial || d.nome !== undefined) && (d.nome == null || typeof d.nome === 'object' || !String(d.nome).trim()))
    throw new HttpError(422, 'Nome do modelo é obrigatório');
  if (d.nome != null && String(d.nome).length > 80) throw new HttpError(422, 'Nome muito longo (máx. 80)');
  for (const f of ['largura_mm', 'altura_mm']) {
    if (d[f] != null && !(Number.isFinite(Number(d[f])) && Number(d[f]) >= 10 && Number(d[f]) <= 500))
      throw new HttpError(422, `Medida inválida em ${f} (entre 10 e 500 mm)`);
  }
  if (d.codigo != null && (typeof d.codigo !== 'string' || !CODIGOS.includes(d.codigo)))
    throw new HttpError(422, `Código impresso inválido (use ${CODIGOS.join(', ')})`);
  if (d.setores !== undefined && (!Array.isArray(d.setores) || d.setores.some((x) => idDeSetor(x) == null)))
    throw new HttpError(422, 'Campo setores deve ser uma lista de IDs de setor');
  if (d.campos !== undefined) {
    if (!Array.isArray(d.campos)) throw new HttpError(422, 'Campo campos deve ser uma lista');
    for (const c of d.campos) {
      if (!c || typeof c !== 'object' || !c.chave || typeof c.chave === 'object' || !String(c.chave).trim())
        throw new HttpError(422, 'Cada campo do modelo precisa de uma chave');
      // campo do formulário do Comercial: `attr:` + a chave dele (letras, números, espaço e _ . - ( ) / %)
      if (String(c.chave).trim().startsWith('attr:') && !CHAVE_ATTR.test(String(c.chave).trim()))
        throw new HttpError(422, `Campo do formulário inválido: "${String(c.chave).slice(0, 40)}"`);
      if (c.tam != null && !['P', 'M', 'G'].includes(String(c.tam)))
        throw new HttpError(422, 'Tamanho de campo inválido (P, M ou G)');
      if (c.pt != null && c.pt !== '' && numNaFaixa(c.pt, PT_MIN, PT_MAX) == null)
        throw new HttpError(422, `Tamanho da letra inválido em "${String(c.rotulo || c.chave).slice(0, 40)}" (entre ${PT_MIN} e ${PT_MAX} pt)`);
    }
  }
  if (d.layout !== undefined && d.layout !== null) {
    const l = d.layout;
    if (typeof l !== 'object' || Array.isArray(l)) throw new HttpError(422, 'Desenho da etiqueta inválido');
    if (l.posicao != null && !POSICOES_DO_CODIGO.includes(String(l.posicao)))
      throw new HttpError(422, `Posição do código inválida (use ${POSICOES_DO_CODIGO.join(' ou ')})`);
    if (l.qr_posicao != null && (typeof l.qr_posicao !== 'string' || !QR_POSICOES.includes(l.qr_posicao)))
      throw new HttpError(422, `Posição do QR inválida (use ${QR_POSICOES.join(', ')})`);
    if (l.caixas != null && (typeof l.caixas !== 'string' || !CAIXAS.includes(l.caixas)))
      throw new HttpError(422, `Separação das informações inválida (use ${CAIXAS.join(', ')})`);
    for (const [k, min, max, nome] of FAIXAS_DO_LAYOUT) {
      if (l[k] != null && l[k] !== '' && numNaFaixa(l[k], min, max) == null)
        throw new HttpError(422, `${nome} inválido (entre ${String(min).replace('.', ',')} e ${max} mm)`);
    }
  }
}

/** a chave de um campo do formulário do Comercial (`attr:lado_do_comando`) */
export const CHAVE_ATTR = /^attr:[\p{L}\p{N}_ .()/%-]{1,60}$/u;
/** o id de um setor (inteiro positivo; "5" vale) — null quando não é */
export function idDeSetor(v) {
  if (v == null || typeof v === 'boolean' || typeof v === 'object' || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}
/** o id de um modelo na rota (`?id=`) — inteiro positivo, senão null */
export function idDoModelo(v) { return idDeSetor(v); }

// 07/12/2026 — o DESENHO da etiqueta: cada campo pode ter a letra em pt (além de P/M/G), começar numa linha nova,
// ocupar a linha inteira, continuar em várias linhas e sair em destaque (fundo preto); o modelo tem o `layout` (onde
// vão as barras — à direita, como sempre, ou embaixo dos campos —, o tamanho do QR e das barras, o código em texto e a
// margem). Quem desenha é `pcp/public/assets/js/etiqueta-desenho.js`; o que não vier fica como sempre foi.
export const PT_MIN = 4; export const PT_MAX = 24;
export const POSICOES_DO_CODIGO = ['direita', 'embaixo'];
// 08/12/2026 (pedido do cliente vendo a prévia): o QR em cima (ou embaixo) do código de barras, na mesma coluna — no
// desenho "à direita"; e cada informação separada por um contorno ou por uma linha vertical (a Argox só imprime preto:
// um fundo cinza sairia pontilhado). Ausentes = 'lado' e 'nenhuma', o desenho de antes.
export const QR_POSICOES = ['lado', 'acima', 'abaixo'];
export const CAIXAS = ['nenhuma', 'contorno', 'divisoria'];
export const FAIXAS_DO_LAYOUT = [
  ['qr_mm', 8, 40, 'Tamanho do QR'], ['barras_mm', 3, 20, 'Altura das barras'], ['margem_mm', 0.5, 5, 'Margem'],
];
export const OPCOES_DO_CAMPO = ['quebra', 'linha_inteira', 'varias_linhas', 'destaque'];
/** número (vírgula aceita) dentro da faixa, com 1 casa; fora dela = null */
export function numNaFaixa(v, min, max) {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : null;
}

/** os campos como ficam gravados: só as chaves conhecidas (as opções só quando ligadas) */
export const normCampos = (campos) => (campos || []).map((c) => {
  const out = {
    chave: String(c.chave).trim().slice(0, 80),
    rotulo: c.rotulo != null ? String(c.rotulo).slice(0, 60) : '',
    tam: ['P', 'M', 'G'].includes(String(c.tam)) ? String(c.tam) : 'M',
    negrito: c.negrito === true,
  };
  const pt = c.pt != null && c.pt !== '' ? numNaFaixa(c.pt, PT_MIN, PT_MAX) : null;
  if (pt != null) out.pt = pt;
  for (const k of OPCOES_DO_CAMPO) if (c[k] === true) out[k] = true;
  return out;
});

/** o desenho gravado: só as chaves conhecidas; número fora da faixa ou vazio = automático (null) */
export function normLayout(l) {
  if (l == null || typeof l !== 'object' || Array.isArray(l)) return null;
  const out = { posicao: POSICOES_DO_CODIGO.includes(String(l.posicao)) ? String(l.posicao) : 'direita', numero: l.numero !== false };
  out.qr_posicao = QR_POSICOES.includes(l.qr_posicao) ? l.qr_posicao : 'lado';
  out.caixas = CAIXAS.includes(l.caixas) ? l.caixas : 'nenhuma';
  for (const [k, min, max] of FAIXAS_DO_LAYOUT) out[k] = l[k] != null && l[k] !== '' ? numNaFaixa(l[k], min, max) : null;
  return out;
}

/** as opções do desenho de 08/12/2026 — a tela anterior a elas não as conhece */
export const CHAVES_NOVAS_DO_LAYOUT = ['qr_posicao', 'caixas'];

/** o desenho de sempre? (código à direita, tudo automático, número em texto, QR ao lado, sem separação) */
export function layoutEhPadrao(l) {
  const n = normLayout(l);
  return !n || (n.posicao === 'direita' && n.numero !== false && n.qr_posicao === 'lado' && n.caixas === 'nenhuma'
    && FAIXAS_DO_LAYOUT.every(([k]) => n[k] == null));
}

/**
 * O desenho a GRAVAR (08/12/2026). `enviado` é o `layout` do corpo (null = o desenho de sempre); `gravado`, o que
 * está no banco (null no POST). A aba do PCP aberta ANTES do deploy roda o editor anterior, que não conhece
 * `qr_posicao` nem `caixas`: salvar por ela apagaria em silêncio o QR em cima e a separação. Por isso a opção que
 * NÃO VEM no corpo preserva a gravada (o editor de hoje sempre manda as duas; quem quer voltar ao padrão manda
 * 'lado'/'nenhuma'). Tudo no padrão = null (o desenho de sempre — o banco guarda null, como antes).
 */
export function layoutParaGravar(enviado, gravado) {
  const novo = normLayout(enviado) || normLayout({});
  const objeto = enviado != null && typeof enviado === 'object' && !Array.isArray(enviado);
  const antes = normLayout(gravado);
  if (antes) {
    for (const k of CHAVES_NOVAS_DO_LAYOUT) {
      if (!objeto || !Object.prototype.hasOwnProperty.call(enviado, k)) novo[k] = antes[k];
    }
  }
  return layoutEhPadrao(novo) ? null : novo;
}
