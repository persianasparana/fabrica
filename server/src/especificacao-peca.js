/**
 * A ESPECIFICAÇÃO COMPLETA da peça — tudo o que foi preenchido na venda, em texto, para os documentos de produção
 * (08/12/2026, o documento 4 · Entrega e instalação do lote; trazido para o código de 12/12 em 14/12/2026).
 *
 * Pedido do cliente: *"Preciso corrigir o documento que é gerado para a instalação pois só está as informações
 * básicas das peças lá e preciso das informações completas de cada produto."* O documento mostrava produto, coleção,
 * cor, acabamento e só os detalhes de "lado"/"janela" — a altura do comando, o local e o tipo do local de instalação,
 * o enrolamento, a cor dos componentes e do perfil, o acionamento, motor/controle, as opções da cortina, a observação
 * da peça… ficavam de fora, embora estejam no item do PCP (colunas, `atributos` da venda e `spec_nucleo`).
 *
 * Puro (sem banco, sem rede). A parte das OPÇÕES DO MOTOR DE CÁLCULO (motor/controle escolhidos, trilho plus, tubo
 * equiparado, perfil de afastamento, abas e revestimento do bandô, cortina, PH 50mm, Celular, painel) é a MESMA regra
 * do PDF do pedido do Comercial (`agenda-consultores/backend/src/reports/opcoes-da-peca.ts`, v2.140.0): só o que foi
 * preenchido, só o que vale para a peça (opção "adormecida" não sai), código sem nome do Núcleo não sai.
 *
 * MUDOU LÁ, MUDA AQUI: a paridade com o Comercial é conferida por `test/especificacao-paridade.test.mjs` contra as
 * respostas da regra do Comercial gravadas em `test/fixtures/opcoes-da-peca-comercial.json` (geradas RODANDO o
 * `opcoes-da-peca.ts` — `node test/fixtures/gerar-paridade-opcoes.mjs <caminho do .ts>`). Mudou a regra do Comercial:
 * regenere as respostas, rode o teste e traga a mudança para `opcoesDaVenda`. As diferenças DE PROPÓSITO estão no teste
 * (`DIFERENCAS_CONHECIDAS`): o "Ambiente" da peça (aqui é o cabeçalho do cômodo), o tubo equiparado com o diâmetro (a
 * Fábrica recebe o tubo resolvido em `cotacao.tubo_equiparado`) e a cor do trilho da cortina (o Comercial não a imprime;
 * a fábrica precisa saber que o trilho é o preto).
 */

const SEM = '__sem';

const txt = (v) => (v == null ? '' : String(v).trim());
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** número em pt-BR sem zeros à direita (2,5 · 0,15 · 3) */
export const numeroBr = (n, casas = 2) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });
/** metros com 2 casas (1,20 m) — com `ate` casas quando a medida tem mais (1,235 m) */
const metros = (n, ate = 2) => `${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: ate })} m`;
/** id → "Central" quando não há nome cadastrado (ids legíveis: central, lateral, cadarco…) */
const idLegivel = (id) => { const s = String(id).replace(/[_-]+/g, ' ').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
/** parece código interno (m0, a12, cm_motor_ayshu)? então sem nome não sai */
const pareceCodigo = (id) => /[_\d]/.test(id) || id.length <= 3;

/** "o cliente já tem o controle" — o MESMO texto do PDF do Comercial (o cliente lê os dois papéis) */
export const SEM_CONTROLE = 'Sem controle (cliente já possui)';

/** sku/id → nome, por lista do Núcleo (o que o vendedor vê na tela) */
export const rotulosVazios = () => ({
  motores: {}, controles: {},
  cortina: { pecas: {}, estilos: {}, mecanismos: {}, aberturas: {}, emissores: {} },
  celular: { motorizacoes: {}, controles: {} },
  ph50Comandos: {},
});

// ── leitura do ACABAMENTO: a mesma do Comercial (montarCorpoPrecificar) ──
export function lerAcabamento(acabamento) {
  const acab = String(acabamento || '').toLowerCase();
  if (/box/.test(acab)) {
    const guias = !/somente\s*box|sem\s*guia|s[óo]\s*box/.test(acab);
    const guiaInferior = guias && !/somente\s*guias?\s*laterais|s[óo]\s*guias?\s*laterais/.test(acab);
    return { box: true, guias, guiaInferior, bando: null };
  }
  if (/band/.test(acab) && !/sem\s*band/.test(acab)) {
    // ordem importa: "preto" contém "reto"
    const bando = /madeira/.test(acab) ? 'madeira' : /branco/.test(acab) ? 'branco' : /preto/.test(acab) ? 'preto' : /reto/.test(acab) ? 'reto' : 'vision';
    return { box: false, guias: false, guiaInferior: false, bando };
  }
  return { box: false, guias: false, guiaInferior: false, bando: null };
}

const BANDO_COM_ABAS = ['reto', 'madeira'];
const LADOS = { esq: 'esquerda', dir: 'direita', inf: 'inferior', sup: 'superior' };
const LADOS_LEGADO = { esq: ['esq'], dir: ['dir'], inf: ['inf'], lats: ['esq', 'dir'], lats_inf: ['esq', 'dir', 'inf'] };

/** a que LINHA do motor a peça pertence (pelo produto do Núcleo; sem ele, pelo que foi preenchido) */
export function linhaDaPeca(spec) {
  const s = spec || {};
  const sku = txt(s.produto_sku).toLowerCase().replace(/^_+/, '');
  if (sku) {
    if (sku.startsWith('cortina')) return 'cortina';
    if (sku.startsWith('ph50')) return 'ph50';
    if (sku.startsWith('celular')) return 'celular';
    if (sku.startsWith('painel')) return 'painel';
    return 'outra';
  }
  const tem = (v) => { const o = obj(v); return !!o && Object.values(o).some((x) => x != null && x !== '' && x !== false); };
  if (tem(s.nucleoCortina)) return 'cortina';
  if (tem(s.nucleoPh50)) return 'ph50';
  if (tem(s.nucleoCelular)) return 'celular';
  if (tem(s.nucleoPainel)) return 'painel';
  return 'outra';
}

/** "Abertura: Central" — sem repetir a palavra quando o nome cadastrado já começa por ela */
const par = (prefixo, valor) => (semAcento(valor).startsWith(semAcento(prefixo)) ? { rotulo: null, texto: valor } : { rotulo: prefixo, texto: valor });

/**
 * As OPÇÕES DO MOTOR DE CÁLCULO preenchidas na peça (`spec_nucleo` do item): `[{ rotulo, texto }]` (rotulo null =
 * o texto se explica sozinho). `jaImpresso`: textos que a linha já mostra (nome do produto) — não repete.
 * Em texto (`rotulo: texto`), é o `opcoesDaPeca` do Comercial menos as diferenças de propósito (ver o cabeçalho).
 */
export function opcoesDaVenda(spec, rotulos = rotulosVazios(), { jaImpresso = [], acionamento = null, acabamento = null } = {}) {
  const s = spec || {};
  const out = [];
  const impresso = jaImpresso.map(semAcento).filter(Boolean);
  const jaDiz = (v) => { const t = semAcento(v); return !!t && impresso.some((x) => x.includes(t)); };
  const linha = linhaDaPeca(s);
  const acab = lerAcabamento(acabamento != null ? acabamento : s.acabamento);
  const motor = /motor/i.test(String(acionamento != null ? acionamento : (s.acionamento || '')));

  // rolô/romana motorizados: motor e controle ESCOLHIDOS (o automático não é escolha)
  if (motor && linha !== 'cortina' && linha !== 'celular') {
    const m = txt(s.nucleoMotorSku);
    if (m && rotulos.motores[m]) out.push(par('Motor', rotulos.motores[m]));
    const e = txt(s.nucleoEmissorSku);
    if (e === SEM) out.push({ rotulo: null, texto: SEM_CONTROLE });
    else if (e) {
      const nome = rotulos.controles[e] || rotulos.cortina.emissores[e];
      if (nome) out.push(par('Controle', nome));
    }
  }
  // trilho plus / tubo (rolô). Com BOX o box ocupa o lugar da barra: a escolha fica adormecida
  if (linha === 'outra') {
    if (!acab.box && s.nucleoTrilhoPlus === true) out.push({ rotulo: null, texto: 'Com trilho plus (barra estabilizadora)' });
    else if (!acab.box && s.nucleoTrilhoPlus === false) out.push({ rotulo: null, texto: 'Sem trilho plus' });
    // diferença de propósito: a Fábrica recebe o tubo JÁ RESOLVIDO (Comercial v2.140.1, `nucleoCotacao.tuboEquiparado`)
    const eq = s.cotacao && Number(s.cotacao.tubo_equiparado) > 0 ? Number(s.cotacao.tubo_equiparado) : null;
    if (eq) out.push({ rotulo: 'Tubo', texto: `${eq} mm (igual ao das outras peças do ambiente)` });
    else if (s.nucleoEquiparaTubo === true) out.push({ rotulo: null, texto: 'Tubo equiparado ao das outras peças do ambiente' });
  }
  // box: perfil de afastamento e ONDE ele vai (posições que valem para o acabamento)
  const af = obj(s.nucleoAfastamento);
  if (acab.box && af && txt(af.sku)) {
    const brutos = Array.isArray(af.lados) ? af.lados.map(String) : (LADOS_LEGADO[txt(af.lados)] || []);
    const lados = brutos.filter((l) => l === 'sup' || ((l === 'esq' || l === 'dir') && acab.guias) || (l === 'inf' && acab.guiaInferior));
    if (lados.length) {
      const qual = txt(af.tamanho) || txt(af.nome);
      out.push({ rotulo: `Perfil de afastamento${qual ? ` ${qual}` : ''}`, texto: ['esq', 'dir', 'inf', 'sup'].filter((l) => lados.includes(l)).map((l) => LADOS[l]).join(', ') });
    }
  }
  // bandô com aba (reto / madeira) e revestimento do bandô reto
  const bs = obj(s.nucleoBandoReto);
  if (acab.bando && bs) {
    if (BANDO_COM_ABAS.includes(acab.bando)) {
      const aba = (v) => { if (v == null || v === '') return null; const n = Number(v); return !Number.isFinite(n) || n < 0 ? null : (n === 0 ? 'sem aba' : `${numeroBr(n, 1)} cm`); };
      const abas = [aba(bs.abaEsqCm) ? `esquerda ${aba(bs.abaEsqCm)}` : null, aba(bs.abaDirCm) ? `direita ${aba(bs.abaDirCm)}` : null].filter(Boolean);
      if (abas.length) out.push({ rotulo: 'Abas do bandô', texto: abas.join(' · ') });
    }
    const rev = obj(bs.revestimento);
    if (acab.bando === 'reto' && rev) {
      if (rev.sem === true) out.push({ rotulo: null, texto: 'Bandô sem revestimento (só o perfil)' });
      else if (txt(rev.colecao)) out.push({ rotulo: 'Revestimento do bandô', texto: [txt(rev.colecao), txt(rev.cor)].filter(Boolean).join(' · ') });
    }
  }
  // cortina de tecido
  const c = obj(s.nucleoCortina);
  if (linha === 'cortina' && c) {
    const nomeDe = (mapa, id) => { const k = txt(id); return !k ? '' : (mapa[k] || (pareceCodigo(k) ? '' : idLegivel(k))); };
    const peca = nomeDe(rotulos.cortina.pecas, c.peca);
    if (peca && !jaDiz(peca)) out.push(par('Peça', peca));
    const estilo = nomeDe(rotulos.cortina.estilos, c.estilo);
    if (estilo && !jaDiz(estilo)) out.push(par('Estilo', estilo));
    const mec = nomeDe(rotulos.cortina.mecanismos, c.mecanismo);
    if (mec && !jaDiz(mec)) out.push(par('Mecanismo', mec));
    const ab = nomeDe(rotulos.cortina.aberturas, c.abertura);
    if (ab) out.push(par('Abertura', ab));
    const vol = Number(c.volume);
    if (c.volume != null && Number.isFinite(vol) && vol > 0) out.push({ rotulo: 'Volume', texto: `${numeroBr(vol)}×` });
    const barra = Number(c.barra);
    if (c.barra != null && c.barra !== '' && Number.isFinite(barra) && barra >= 0) out.push(barra === 0 ? { rotulo: null, texto: 'Sem barra' } : { rotulo: 'Barra', texto: metros(barra) });
    const ac = Number(c.alturaComando);
    if (c.alturaComando != null && Number.isFinite(ac) && ac > 0) out.push({ rotulo: 'Altura do comando', texto: metros(ac) });
    const curvas = Number(c.curvas);
    if (c.curvas != null && Number.isInteger(curvas) && curvas > 0) out.push({ rotulo: 'Curvas do trilho', texto: String(curvas) });
    if (c.curvo === true) out.push({ rotulo: null, texto: 'Trilho curvado' });
    // diferença de propósito: a cor do trilho (Núcleo v14.86 — o trilho PRETO é outro componente) — a fábrica precisa saber
    if (txt(c.cor)) out.push({ rotulo: 'Cor do trilho', texto: txt(c.cor) });
    const em = txt(c.emissor);
    if (em === SEM) out.push({ rotulo: null, texto: SEM_CONTROLE });
    else if (em) {
      const nome = rotulos.cortina.emissores[em] || txt(c.emissorNome);
      if (nome) out.push(par('Controle', nome));
    }
  }
  // PH 50mm
  const ph = obj(s.nucleoPh50);
  if (linha === 'ph50' && ph) {
    const cmd = txt(ph.comando);
    if (cmd) { const rot = rotulos.ph50Comandos[cmd] || idLegivel(cmd); if (rot && !jaDiz(rot)) out.push(par('Comando', rot)); }
    if (ph.monocomando === true && !jaDiz('monocomando')) out.push({ rotulo: null, texto: 'Monocomando' });
  }
  // Persiana Celular
  const cel = obj(s.nucleoCelular);
  if (linha === 'celular' && cel) {
    const mot = txt(cel.motorizacao);
    if (motor && mot && rotulos.celular.motorizacoes[mot]) out.push(par('Motorização', rotulos.celular.motorizacoes[mot]));
    const ctl = txt(cel.controle);
    if (motor && ctl === SEM) out.push({ rotulo: null, texto: SEM_CONTROLE });
    else if (motor && ctl && rotulos.celular.controles[ctl]) out.push(par('Controle', rotulos.celular.controles[ctl]));
    if (cel.angulo === true) out.push({ rotulo: null, texto: 'Celular em ângulo' });
    if (motor && cel.fonteBateria === true && mot === 'bateria') out.push({ rotulo: null, texto: 'Com fonte para carregar o motor' });
  }
  // painel japonês
  const pn = obj(s.nucleoPainel);
  if (linha === 'painel' && pn) {
    const vias = Number(pn.vias);
    if (Number.isFinite(vias) && vias >= 2 && !jaDiz(`${vias} vias`)) out.push({ rotulo: null, texto: `${vias} vias` });
    if (pn.varetas === true && !jaDiz('varetas')) out.push({ rotulo: null, texto: 'Com varetas' });
    if (pn.comando === true) out.push({ rotulo: null, texto: 'Com comando (1 pano fixo)' });
    else if (pn.comando === false) out.push({ rotulo: null, texto: 'Sem comando (panos soltos)' });
  }
  return out;
}

/** As peças de um pedido precisam dos nomes do Núcleo? (evita consultar à toa) */
export function precisaDosRotulos(specs) {
  return (specs || []).some((s0) => {
    const s = s0 || {};
    const e = txt(s.nucleoEmissorSku);
    if (txt(s.nucleoMotorSku) || (e && e !== SEM)) return true;
    const o = (v) => obj(v) || {};
    const c = o(s.nucleoCortina);
    if (txt(c.peca) || txt(c.estilo) || txt(c.mecanismo) || txt(c.abertura) || (txt(c.emissor) && txt(c.emissor) !== SEM)) return true;
    const cel = o(s.nucleoCelular);
    if (txt(cel.motorizacao) || (txt(cel.controle) && txt(cel.controle) !== SEM)) return true;
    return !!txt(o(s.nucleoPh50).comando);
  });
}

// ── os ATRIBUTOS do formulário da venda (campos do tipo de peça): nome legível e valor formatado ──
const NOME_DO_ATRIBUTO = {
  janela: 'Janela', lado: 'Lado do comando', lado_comando: 'Lado do comando', lado_do_comando: 'Lado do comando', acionamento_lado: 'Lado do comando',
  altura_comando: 'Altura do comando', altura_do_comando: 'Altura do comando', cor_componentes: 'Cor dos componentes',
  local_de_instalacao: 'Local de instalação', local_instalacao: 'Local de instalação',
  tipo_do_local_de_instalacao: 'Tipo do local de instalação', tipo_local_instalacao: 'Tipo do local de instalação',
  enrolamento: 'Enrolamento', peca_lado_a_lado: 'Peça lado a lado', afastamento: 'Afastamento',
  revestimento_bando: 'Revestimento do bandô', curvas_trilho: 'Curvas do trilho', cor_trilho: 'Cor do trilho',
  altura_menor: 'Altura menor', modelo: 'Modelo', furos: 'Furos',
};
const nomeDoAtributo = (k) => NOME_DO_ATRIBUTO[k] || txt(k).replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());

// 14/12/2026 (2026.12.14c) — a ficha de instalação para IMPRIMIR: nenhum valor cru de programa no papel do instalador
const SIM_NAO = { true: 'Sim', false: 'Não', sim: 'Sim', nao: 'Não' };
const CRU = new Set(['null', 'undefined', 'nan', '[object object]']);
/** texto que não diz nada ao instalador: ZERO ("0", "0,00", "0,00 m", "0 cm") — "Afastamento: 0" = nada a fazer */
export const ehZero = (t) => /^-?0+([.,]0+)?\s*(m|cm|mm|m²|×|x)?$/i.test(txt(t));

/** valor do atributo em texto: Sim/Não, número em pt-BR (altura do comando em metros), listas com vírgula */
export function valorDoAtributo(chave, v) {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (Array.isArray(v)) return v.map((x) => valorDoAtributo(chave, x)).filter(Boolean).join(', ');
  if (typeof v === 'object') return '';
  if (typeof v === 'string') {
    const k = semAcento(v);
    if (Object.prototype.hasOwnProperty.call(SIM_NAO, k)) return SIM_NAO[k];
    if (CRU.has(k)) return '';
  }
  if (typeof v === 'number' || (typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v))) {
    const n = Number(String(v).replace(',', '.'));
    if (Number.isFinite(n)) {
      // a altura do comando é digitada em METROS na venda (1,9 numa peça de 1,97 m de altura)
      if (/altura.*comando/.test(chave) && n > 0 && n <= 10) return metros(n);
      return numeroBr(n, 3);
    }
  }
  return txt(v).slice(0, 160);
}

/**
 * A especificação completa da peça para o documento, na ordem em que a instalação lê:
 * `[{ rotulo, texto, destaque? }]` (rotulo null = o texto se explica sozinho; destaque = a observação).
 *   item    — a linha do PCP (`pcp_itens`: produto, colecao, cor_tecido, cor_perfil, acionamento, observacoes,
 *             atributos, spec_nucleo)
 *   medidas — as medidas extras da peça (`pcp_pecas.medidas`, em cm: comando, furos…)
 *   produtoNome — o nome do produto do Núcleo (o que a linha mostra em destaque — não se repete)
 *
 * Um rótulo sai UMA vez: a opção da venda vem antes do campo do formulário com o mesmo nome (a liberação grava no
 * formulário cópias legíveis das opções — altura do comando, curvas, cor do trilho, revestimento do bandô). A MEDIDA do
 * PCP nunca some por causa disso (R4-06, revisão de 12/12): igual ao que a venda diz, sai uma vez; diferente, sai com
 * "(PCP)" no nome. A medida "comando" é a altura do comando/bastão (o PCP digita em metros, grava em cm).
 */
export function especificacaoDaPeca({ item, medidas = null, produtoNome = null, rotulos = rotulosVazios() } = {}) {
  const it = item || {};
  const spec = obj(it.spec_nucleo) || {};
  const atr = obj(it.atributos) || {};
  const out = [];
  const usados = new Map(); // rótulo normalizado → texto normalizado
  const pus = (rotulo, texto, extra = {}) => {
    const t = txt(texto);
    // 14/12/2026 — campo vazio ou ZERO não sai no papel (o rótulo continua LIVRE: um valor de verdade com o mesmo nome sai)
    if (!t || ehZero(t) || CRU.has(semAcento(t))) return;
    const k = semAcento(rotulo || t);
    if (usados.has(k)) return;
    usados.set(k, semAcento(t));
    out.push({ rotulo: rotulo || null, texto: t, ...extra });
  };
  // a medida do PCP: com o rótulo livre, sai com ele; já usado com o MESMO texto, não repete; com outro texto, "(PCP)"
  const pusMedida = (rotulo, texto) => {
    const t = txt(texto);
    if (!t || ehZero(t) || CRU.has(semAcento(t))) return;
    const k = semAcento(rotulo);
    if (!usados.has(k)) { pus(rotulo, t); return; }
    if (usados.get(k) === semAcento(t)) return;
    pus(`${rotulo} (PCP)`, t);
  };
  const nome = txt(produtoNome) || txt(spec.nucleoProdutoNome) || txt(it.produto);
  pus('Tecido', [txt(it.colecao) || txt(spec.colecao), txt(it.cor_tecido) || txt(spec.cor)].filter(Boolean).join(' · '));
  const acionamento = txt(it.acionamento) || txt(spec.acionamento);
  pus('Acionamento', acionamento);
  const acabamento = txt(atr.acabamento) || txt(spec.acabamento);
  for (const o of opcoesDaVenda(spec, rotulos, { jaImpresso: [nome, txt(it.produto)], acionamento, acabamento })) pus(o.rotulo, o.texto);
  pus('Acabamento', acabamento);
  pus('Cor do perfil', txt(it.cor_perfil) || txt(spec.cor_perfil));
  // o `afastamento` que a liberação grava no formulário quando a venda escolheu o PERFIL de afastamento é uma cópia
  // legível dele, SEM a pertinência (sai também na peça sem box, onde o motor ignora o perfil): vale o das opções acima
  const afastamentoDaVenda = !!(obj(spec.nucleoAfastamento) && txt(spec.nucleoAfastamento.sku));
  for (const [k, v] of Object.entries(atr)) {
    if (k === 'acabamento') continue;
    if (k === 'afastamento' && afastamentoDaVenda) continue;
    pus(nomeDoAtributo(k), valorDoAtributo(k, v));
  }
  const m = obj(medidas) || {};
  for (const [k, v] of Object.entries(m)) {
    if (v == null || v === '' || typeof v === 'object') continue;
    const n = Number(v);
    if (k === 'comando') pusMedida('Altura do comando', Number.isFinite(n) ? metros(n / 100, 3) : txt(v).slice(0, 80));
    else pusMedida(nomeDoAtributo(k), valorDoAtributo(k, v).slice(0, 80));
  }
  pus('Obs.', txt(it.observacoes), { destaque: true });
  return out;
}
