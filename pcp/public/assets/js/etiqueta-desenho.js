/**
 * O DESENHO DA ETIQUETA (07/12/2026) — parte PURA: o valor de cada campo, o HTML e o CSS de uma etiqueta e a conta
 * do espaço (o que sobra para os campos, a largura de cada barra do código). Quem usa: a prévia, a impressão e o
 * editor de modelos da aba Etiquetas (`etiquetas.js`). Testes sem navegador: `server/test/etiqueta-desenho.test.mjs`.
 *
 * Pedido do cliente: mais campos (o tubo no tipo da peça), melhor uso do espaço da etiqueta de 100 × 24 mm e um
 * editor mais flexível. O que o modelo diz:
 *   · `campos[]` — `{ chave, rotulo, tam: 'P'|'M'|'G', negrito, pt?, quebra?, linha_inteira?, varias_linhas?, destaque? }`
 *       pt = a letra em pontos (vence o P/M/G) · quebra = começa numa linha nova · linha_inteira = ocupa a linha ·
 *       varias_linhas = o texto longo continua na linha de baixo (em vez de "…") · destaque = fundo preto, letra branca.
 *       `_texto` = um texto fixo (o rótulo) · `_linha` = uma linha divisória.
 *   · `layout` — `{ posicao: 'direita' | 'embaixo', qr_mm, barras_mm, numero, margem_mm, qr_posicao, caixas }`; sem
 *       `layout`, o desenho de sempre (campos à esquerda, barras e QR à direita) — o modelo que ninguém editou sai
 *       IGUAL ao de antes. `embaixo`: as barras ficam numa faixa embaixo dos campos e os campos ganham a largura da
 *       etiqueta até o QR.
 *       08/12/2026 (pedido do cliente, vendo a prévia): `qr_posicao` = 'lado' (como sempre) | 'acima' | 'abaixo' — no
 *       desenho "à direita", o QR em cima (ou embaixo) do código de barras, na mesma coluna: os campos ganham a largura
 *       do QR; `caixas` = 'nenhuma' (como sempre) | 'contorno' | 'divisoria' — cada informação numa caixa de linha
 *       fina (ou fechada por uma linha vertical) para se ver onde começa e onde termina. Os dois ausentes = o desenho
 *       de antes.
 *
 * O código de barras (Code 128 B) é desenhado aqui, em SVG. O QR vem de fora (`opts.qr`, o gerador vendorizado da
 * página). Todo texto passa por `esc`.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.PCPEtiqueta = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // ─── Code 128 (subset B) ────────────────────────────────────────────────────────────────────
  // Tabela padrão de larguras (índices 0..106; 106 = stop com barra final).
  const C128 = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
  ];

  /** a sequência de larguras do Code 128 B do texto (null = caractere fora do subset B) */
  function code128(texto) {
    const vals = [104]; // Start B
    for (const ch of String(texto)) {
      const v = ch.charCodeAt(0) - 32;
      if (v < 0 || v > 95) return null;
      vals.push(v);
    }
    let soma = vals[0];
    for (let i = 1; i < vals.length; i++) soma += vals[i] * i;
    vals.push(soma % 103);
    vals.push(106); // Stop
    return vals.map((v) => C128[v]).join('');
  }

  /** quantos MÓDULOS (a barra mais fina) o código tem — é por ele que se sabe a largura de cada barra no papel */
  function modulosCode128(texto) {
    const seq = code128(texto);
    return seq ? [...seq].reduce((s, d) => s + Number(d), 0) : null;
  }

  /** SVG do Code 128 B (largura proporcional; estica via CSS) */
  function barrasSVG(texto) {
    const seq = code128(texto);
    if (!seq) return null;
    let x = 0; const rects = []; let barra = true;
    for (const d of seq) {
      const w = Number(d);
      if (barra) rects.push(`<rect x="${x}" y="0" width="${w}" height="10" fill="#000"/>`);
      x += w; barra = !barra;
    }
    return `<svg viewBox="0 0 ${x} 10" preserveAspectRatio="none" ` +
      `style="width:100%;height:100%;display:block" xmlns="http://www.w3.org/2000/svg">${rects.join('')}</svg>`;
  }

  // ─── Números e datas (pt-BR) ────────────────────────────────────────────────────────────────
  /** 123.2 → "123,2" · 132 → "132" · casas = no máximo */
  function numBR(v, casas = 1) {
    const n = Number(v);
    if (!Number.isFinite(n)) return String(v == null ? '' : v);
    return n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });
  }
  /** com casas fixas: 120 → "120,0" */
  const numFixo = (v, casas = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  function dataCurta(iso) {
    if (!iso) return '';
    const [a, m, d] = String(iso).slice(0, 10).split('-');
    return (d && m && a) ? `${d}/${m}/${a.slice(2)}` : String(iso);
  }
  const pad = (n, w) => String(n).padStart(w, '0');

  // ─── Atributos do formulário do Comercial ──────────────────────────────────────────────────
  /** os campos do formulário do Comercial que chegam à Fábrica (`pcp_itens.atributos`): nome e unidade */
  const ATRIBUTOS = {
    lado_do_comando: { rotulo: 'Lado do comando' },
    altura_do_comando: { rotulo: 'Altura do comando', un: 'm' },
    enrolamento: { rotulo: 'Enrolamento' },
    afastamento: { rotulo: 'Afastamento' },
    peca_lado_a_lado: { rotulo: 'Peça lado a lado' },
    local_de_instalacao: { rotulo: 'Local de instalação' },
    tipo_do_local_de_instalacao: { rotulo: 'Tipo do local de instalação' },
    tamanho_do_gomo: { rotulo: 'Tamanho do gomo' },
    cadarco_ou_fita: { rotulo: 'Cadarço ou fita' },
    fechamento_laminas: { rotulo: 'Fechamento das lâminas' },
    vias: { rotulo: 'Vias' },
    suporte: { rotulo: 'Suporte' },
    ponteira: { rotulo: 'Ponteira' },
    diametro_do_varao: { rotulo: 'Diâmetro do varão' },
    cor_do_varao_e_acessorios: { rotulo: 'Cor do varão e acessórios' },
    barra: { rotulo: 'Barra', un: 'cm' },
    altura_menor: { rotulo: 'Altura menor', un: 'm' },
    acabamento_cortina: { rotulo: 'Acabamento da cortina' },
    // os que a liberação do PCP monta a partir da venda
    acabamento: { rotulo: 'Acabamento' },
    janela: { rotulo: 'Janela' },
    cor_componentes: { rotulo: 'Cor dos componentes' },
    revestimento_bando: { rotulo: 'Revestimento do bandô' },
    altura_comando: { rotulo: 'Altura do comando' },
    curvas_trilho: { rotulo: 'Curvas do trilho' },
    cor_trilho: { rotulo: 'Cor do trilho' },
    acionamento_lado: { rotulo: 'Lado do comando' },
    lado: { rotulo: 'Lado do comando' },
    lado_comando: { rotulo: 'Lado do comando' },
  };
  /** "lado_do_comando" → "Lado do comando" (o nome do dicionário, ou a chave escrita por extenso) */
  function rotuloDoAtributo(k) {
    const d = ATRIBUTOS[k];
    if (d) return d.rotulo;
    const t = String(k || '').replace(/_/g, ' ').trim();
    return t ? t[0].toUpperCase() + t.slice(1) : '';
  }
  /** o valor do atributo como se lê: Sim/Não, número com vírgula e unidade (1,90 m), listas com vírgula */
  function valorDoAtributo(k, v) {
    if (v == null || v === '') return '';
    if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
    if (Array.isArray(v)) return v.map((x) => valorDoAtributo(k, x)).filter(Boolean).join(', ');
    if (typeof v === 'object') return '';
    const d = ATRIBUTOS[k] || {};
    if (typeof v === 'number' || (/^-?\d+(\.\d+)?$/.test(String(v).trim()) && d.un)) {
      const n = Number(v);
      if (!Number.isFinite(n)) return String(v);
      if (d.un === 'm') return `${numFixo(n, 2)} m`;
      if (d.un === 'cm') return `${numBR(n, 1)} cm`;
      return numBR(n, 2);
    }
    const t = String(v).trim();
    if (t === 'true') return 'Sim';
    if (t === 'false') return 'Não';
    return t;
  }
  /** chaves que têm campo próprio na etiqueta e ficam SEMPRE fora de "Demais atributos" (as de antes) */
  const COM_CAMPO_PROPRIO = new Set(['acabamento', 'janela', 'cor_componentes', 'acionamento_lado', 'lado']);
  /** as chaves do formulário que um campo novo mostra — saem de "Demais atributos" só quando o modelo tem o campo */
  const CHAVES_DO_CAMPO = {
    lado: ['lado_do_comando', 'lado_comando'],
    altura_comando: ['altura_do_comando', 'altura_comando'],
    enrolamento: ['enrolamento'],
  };
  /** o atributo `k` já sai por um campo do modelo (`chaves` = as chaves dos campos do modelo)? */
  function atributoComCampo(k, chaves) {
    if (COM_CAMPO_PROPRIO.has(k)) return true;
    if (!chaves) return false;
    if (chaves.has('attr:' + k)) return true;
    return Object.keys(CHAVES_DO_CAMPO).some((campo) => chaves.has(campo) && CHAVES_DO_CAMPO[campo].includes(k));
  }
  const proprio = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ─── O valor de cada campo ─────────────────────────────────────────────────────────────────
  /**
   * O texto de um campo para uma etiqueta `e` (o que `GET /pcp/etiquetas/dados` devolve por peça).
   * Campo vazio = não sai na etiqueta. `chaves` (opcional) = as chaves dos campos do modelo: o que já sai por um
   * campo próprio não se repete em "Demais atributos".
   */
  function valor(chave, e, chaves) {
    const a = (e && e.atributos && typeof e.atributos === 'object') ? e.atributos : {};
    if (String(chave).startsWith('attr:')) {
      const k = String(chave).slice(5);
      // só o que o formulário mandou (nada herdado do objeto: "constructor", "toString"…)
      return proprio(a, k) ? valorDoAtributo(k, a[k]) : '';
    }
    switch (chave) {
      case 'pedido': return e.pedido || '';
      case 'cliente': return e.cliente || '';
      case 'produto': return e.produto || '';
      // 07/12/2026 — "o tubo no tipo": o tipo da peça com o tubo ("Cortina Rolô · tubo 32"); o nome que já diz o
      // tubo ("Motorizada (Tubo 47mm)") não repete
      case 'produto_tubo': {
        const p = e.produto || '';
        if (!e.tubo || /\btubo\s*\d/i.test(p)) return p;
        return p ? `${p} · tubo ${numBR(e.tubo, 1)}` : `Tubo ${numBR(e.tubo, 1)}`;
      }
      case 'tubo': return e.tubo ? `${numBR(e.tubo, 1)} mm` : '';
      case 'modelo': return e.modelo || '';
      case 'estrutura': return e.estrutura || '';
      case 'item': return e.item_seq ? String(e.item_seq) : '';
      case 'peca': return `${pad(e.peca_numero, 2)}/${pad(e.peca_total, 2)}`;
      case 'peca_pedido': {
        if (!e.peca_seq) return '';
        const w = String(e.pecas_pedido || e.peca_seq).length;
        return `${pad(e.peca_seq, w)}/${e.pecas_pedido || '?'}`;
      }
      case 'medidas': {
        const l = e.largura != null ? e.largura : null;
        const h = e.altura != null ? e.altura : null;
        if (l == null && h == null) return '';
        return `${l != null ? numBR(l, 1) : '?'} × ${h != null ? numBR(h, 1) : '?'} cm`;
      }
      case 'colecao': return e.colecao || '';
      case 'cor_tecido': return e.cor_tecido || '';
      case 'cor_perfil': return e.cor_perfil || '';
      case 'acionamento': return e.acionamento || '';
      case 'ambiente': return e.ambiente || '';
      case 'grupo_pedido': return e.grupo_pedido || '';
      case 'chegada_pcp': return dataCurta(e.chegada_pcp);
      case 'data_cliente': return dataCurta(e.data_cliente);
      case 'tipo': return e.tipo || '';
      case 'observacoes': return e.observacoes || '';
      case 'setor': return e.setor || '';
      case 'acabamento': return valorDoAtributo('acabamento', a.acabamento);
      // o Comercial manda o lado do comando como `lado_do_comando` (campo do formulário dele)
      case 'lado': return valorDoAtributo('lado', a.lado_do_comando || a.acionamento_lado || a.lado || a.lado_comando);
      case 'altura_comando': return a.altura_do_comando != null && a.altura_do_comando !== ''
        ? valorDoAtributo('altura_do_comando', a.altura_do_comando) : valorDoAtributo('altura_comando', a.altura_comando);
      case 'enrolamento': return valorDoAtributo('enrolamento', a.enrolamento);
      case 'cor_componentes': return valorDoAtributo('cor_componentes', a.cor_componentes);
      case 'janela': return valorDoAtributo('janela', a.janela);
      case 'atributos': return Object.entries(a)
        .filter(([k]) => !atributoComCampo(k, chaves || null))
        .map(([k, v]) => [k, valorDoAtributo(k, v)])
        .filter(([, v]) => v)
        .map(([k, v]) => `${rotuloDoAtributo(k)}: ${v}`)
        .join(' · ');
      case 'marca': return 'Persianas Paraná · Produzido no Brasil';
      // a posição da peça no plano de produção (vazio quando o pedido não tem plano)
      case 'sequencia': return e.seq ? `${pad(e.seq, 3)}/${e.seq_total || '?'}` : '';
      case 'corte_tecido': return e.corte_tecido || '';
      // 07/12/2026 — do plano de produção: o corte do tecido (L × A, em cm) e os cortes de perfil da peça
      case 'tecido_corte': {
        const t = e.tecido_corte;
        if (!t || (t.l == null && t.a == null)) return '';
        const panos = t.panos > 1 ? `${t.panos} panos · ` : '';
        return `${panos}L ${t.l != null ? numFixo(t.l, 1) : '?'} × A ${t.a != null ? numFixo(t.a, 1) : '?'} cm`;
      }
      case 'cortes_perfil': return (Array.isArray(e.cortes) ? e.cortes : [])
        // quantidade 0 = o documento Corte dos perfis não corta (a fórmula deu 0)
        .filter((c) => c && c.cm != null && c.qtd !== 0)
        // o nome do PERFIL (o material da barra) — é o título do grupo no documento Corte dos perfis
        .map((c) => `${c.perfil || c.comp}${Number(c.qtd) > 1 ? ` ${Math.ceil(Number(c.qtd))}×` : ''} ${numFixo(c.cm, 1)}`)
        .join(' · ');
      default: return '';
    }
  }

  // ─── Medidas do desenho (mm) ───────────────────────────────────────────────────────────────
  const FONTE_PT = { P: 5, M: 6.5, G: 8.5 };
  /** a letra do campo em pontos: `pt` (quando há) › P/M/G */
  const tamanhoPt = (c) => {
    const pt = Number(c && c.pt);
    return Number.isFinite(pt) && pt >= 4 && pt <= 24 ? pt : (FONTE_PT[c && c.tam] || FONTE_PT.M);
  };
  /** a largura-alvo de uma barra fina do código no desenho "embaixo" (0,33 mm ≈ 2,6 pontos da Argox de 203 dpi) */
  const MODULO_ALVO_MM = 0.33;
  /** abaixo disso a barra fina sai com menos de 1,5 ponto da Argox de 203 dpi — o editor avisa que o leitor pode falhar */
  const MODULO_MIN_MM = 0.19;
  /** a largura de um caractere do código em texto na faixa "embaixo" (6,5 pt, negrito, com o espaçamento) */
  const MM_POR_CARACTERE = 1.5;
  // 08/12/2026 — o QR em cima (ou embaixo) do código de barras: a coluna do código empilha QR, barras e número
  /** onde fica o QR no desenho "à direita" e como as informações se separam */
  const QR_POSICOES = ['lado', 'acima', 'abaixo'];
  const CAIXAS = ['nenhuma', 'contorno', 'divisoria'];
  /** o espaço entre o QR, as barras e o número na coluna do código */
  const GAP_PILHA_MM = 0.6;
  /** a linha do código em texto (5,5 pt) na coluna do código */
  const NUM_LINHA_MM = 2.2;
  /** com o QR na coluna, as barras não ficam mais baixas que isto (o leitor precisa de altura para ler) */
  const BARRAS_MIN_PILHA_MM = 3;
  /** o QR automático na coluna: um pouco mais da metade do que sobra, entre 8 e 14 mm */
  const QR_PILHA_MIN_MM = 8;
  const QR_PILHA_MAX_MM = 14;
  /** a largura de um caractere do código em texto na coluna (5,5 pt, com o espaçamento) */
  const MM_POR_CARACTERE_COLUNA = 1.25;

  /** o desenho do modelo, com os padrões preenchidos */
  function layoutDe(modelo) {
    const l = (modelo && modelo.layout && typeof modelo.layout === 'object') ? modelo.layout : null;
    const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    return {
      novo: !!l,
      posicao: l && l.posicao === 'embaixo' ? 'embaixo' : 'direita',
      qr_mm: l ? num(l.qr_mm) : null,
      barras_mm: l ? num(l.barras_mm) : null,
      numero: !l || l.numero !== false,
      margem_mm: l ? num(l.margem_mm) : null,
      qr_posicao: l && QR_POSICOES.includes(l.qr_posicao) ? l.qr_posicao : 'lado',
      caixas: l && CAIXAS.includes(l.caixas) ? l.caixas : 'nenhuma',
    };
  }
  /** o modelo PEDE o QR na coluna do código (em cima ou embaixo das barras)? Só no desenho "à direita", com QR impresso */
  const qrEmpilhado = (L, temQR) => !!temQR && L.posicao !== 'embaixo' && L.qr_posicao !== 'lado';

  /**
   * A coluna do código com o QR em cima (ou embaixo) das barras: a altura que sobra para o QR e as barras, e se ela
   * CABE nesta etiqueta. Abaixo de 8 mm o QR do PCP (33 módulos) fica com menos de 2 pontos da Argox por módulo e a
   * leitura deixa de ser garantida; abaixo de 3 mm as barras não são lidas. Quando não cabe, o QR fica AO LADO (o
   * desenho de sempre) e o editor avisa — melhor que imprimir um QR que ninguém lê. A decisão é do MODELO (não depende
   * da peça): o HTML, o CSS e a conta do espaço usam esta mesma função.
   * @returns null quando o modelo não pede o QR na coluna; senão { resto, numLinha, minimo, cabe, altura_min }
   */
  function colunaDoCodigo(modelo, L) {
    const cod = (modelo && modelo.codigo) || 'AMBOS';
    const temBarras = cod === 'BARRAS' || cod === 'AMBOS';
    const temQR = cod === 'QR' || cod === 'AMBOS';
    if (!qrEmpilhado(L, temQR)) return null;
    const H = Number(modelo && modelo.altura_mm) || 24;
    const mv = L.margem_mm != null ? L.margem_mm : 1.2;
    const numLinha = (L.numero || !temBarras) ? NUM_LINHA_MM : 0;
    const itens = 1 + (temBarras ? 1 : 0) + (numLinha ? 1 : 0);
    const fixo = 2 * mv + numLinha + GAP_PILHA_MM * (itens - 1);
    const resto = Math.max(0, H - fixo);
    const minimo = QR_PILHA_MIN_MM + (temBarras ? BARRAS_MIN_PILHA_MM : 0);
    return { resto, numLinha, minimo, cabe: resto >= minimo - 1e-9, altura_min: Math.ceil((minimo + fixo) * 10 - 1e-6) / 10 };
  }

  /**
   * A conta do espaço da etiqueta (mm) — a mesma que o CSS usa:
   * @param codigo  um código de exemplo (para a largura de cada barra)
   * @returns { W, H, posicao, margem: { v, h }, qr, barras: { w, h, modulo_mm } | null, campos: { w, h } }
   */
  function geometria(modelo, codigo = 'PP12345-12') {
    const W = Number(modelo && modelo.largura_mm) || 100;
    const H = Number(modelo && modelo.altura_mm) || 24;
    const cod = (modelo && modelo.codigo) || 'AMBOS';
    const temBarras = cod === 'BARRAS' || cod === 'AMBOS';
    const temQR = cod === 'QR' || cod === 'AMBOS';
    const L = layoutDe(modelo);
    const gap = 1.5;
    const mv = L.margem_mm != null ? L.margem_mm : 1.2;
    const mh = L.margem_mm != null ? L.margem_mm : 1.6;
    const internoW = W - 2 * mh; const internoH = H - 2 * mv;
    const qr = temQR ? (L.qr_mm != null ? Math.min(L.qr_mm, internoH) : Math.max(10, Math.min(H - 3, 20))) : 0;
    const mods = modulosCode128(codigo) || 0;
    if (L.posicao === 'embaixo') {
      // [campos com a largura até o QR][QR] — embaixo dos campos, a faixa das barras e do código em texto
      const colW = internoW - (temQR ? qr + gap : 0);
      const bh = temBarras ? (L.barras_mm != null ? L.barras_mm : Math.max(4, Math.min(7, H * 0.24))) : 0;
      const faixa = faixaDoCodigo(L, temBarras, bh);
      // a faixa: [2 mm][barras][3 mm][número em texto] — 2 e 3 mm são a zona livre do leitor. O número (6,5 pt,
      // negrito) pede ~1,5 mm por caractere do código desta etiqueta. As barras ficam com a barra fina de 0,33 mm
      // quando cabe; encolhem até 0,19 mm para o número sair inteiro; abaixo disso é o número que cede (sai com "…")
      const disponivel = Math.max(0, colW - 5);
      const numW = L.numero ? Math.min(disponivel, String(codigo || '').length * MM_POR_CARACTERE + 1) : 0;
      let bw = 0;
      if (temBarras) {
        bw = Math.min(mods * MODULO_ALVO_MM, Math.max(0, disponivel - numW));
        if (bw < mods * MODULO_MIN_MM) bw = Math.min(mods * MODULO_MIN_MM, disponivel);
        bw = Math.max(bw, Math.min(25, Math.max(0, disponivel - numW))); // código curto: pelo menos 25 mm, se couber
      }
      return {
        W, H, posicao: 'embaixo', margem: { v: mv, h: mh }, qr,
        barras: temBarras ? { w: round(bw), h: round(bh), modulo_mm: mods ? round(bw / mods, 3) : null } : null,
        campos: { w: round(colW), h: round(internoH - (faixa ? faixa + 0.5 : 0)) },
      };
    }
    // à direita (o desenho de sempre): [campos][bloco do código: barras + número][QR] — o bloco do código tem a
    // largura de sempre mesmo sem barras (só com o número), como antes
    const blocoCod = Math.min(W * 0.32, 34);
    const pilha = colunaDoCodigo(modelo, L);
    if (pilha && pilha.cabe) {
      // 08/12/2026 — o QR em cima (ou embaixo) das barras: [campos][coluna do código: QR + barras + número]. O QR
      // deixa de ter uma coluna só dele e os campos ganham a largura dele. A altura da coluna se divide: o número, as
      // folgas, o QR (nunca abaixo de 8 mm) e as barras (nunca abaixo de 3 mm) — o que o modelo pedir, se couber
      const { resto, numLinha } = pilha;
      let q; let bhp = 0;
      if (temBarras) {
        if (L.qr_mm != null) {
          // o QR pedido vale (até onde as barras ainda ficam com 3 mm); as barras pedidas, até onde sobrar
          q = Math.min(L.qr_mm, resto - BARRAS_MIN_PILHA_MM);
          bhp = L.barras_mm != null ? Math.min(L.barras_mm, resto - q) : resto - q;
        } else if (L.barras_mm != null) {
          // as barras pedidas valem (até onde o QR ainda fica com 8 mm); o QR automático fica com o resto
          bhp = Math.min(L.barras_mm, resto - QR_PILHA_MIN_MM);
          q = Math.min(QR_PILHA_MAX_MM, resto - bhp);
        } else {
          // tudo automático: o QR com um pouco mais da metade (entre 8 e 14 mm), as barras com o resto
          q = Math.min(QR_PILHA_MAX_MM, Math.max(QR_PILHA_MIN_MM, resto * 0.55), resto - BARRAS_MIN_PILHA_MM);
          bhp = resto - q;
        }
      } else {
        q = Math.min(L.qr_mm != null ? L.qr_mm : Math.max(10, Math.min(H - 3, 20)), resto);
      }
      // centésimos para baixo: o QR e as barras somados nunca passam do que sobra (o CSS usa estes números)
      q = paraBaixo(q); bhp = paraBaixo(bhp);
      // só o QR (sem barras): a coluna tem a largura do QR ou a do código em texto DESTA peça — o HTML põe a largura
      // na própria etiqueta, para o espaço dos campos ser o desta conta
      const numW = numLinha ? Math.min(blocoCod, String(codigo || '').length * MM_POR_CARACTERE_COLUNA + 1) : 0;
      const colW = temBarras ? Math.max(blocoCod, q) : Math.max(q, numW);
      return {
        W, H, posicao: 'direita', qr_posicao: L.qr_posicao, empilhado: true, margem: { v: mv, h: mh }, qr: round(q),
        barras: temBarras ? { w: round(colW), h: round(bhp), modulo_mm: mods ? round(colW / mods, 3) : null } : null,
        campos: { w: round(internoW - colW - gap), h: round(internoH) },
        cod: { w: round(colW) },
      };
    }
    const bh = temBarras ? (L.barras_mm != null ? L.barras_mm : Math.max(6, H * 0.45)) : 0;
    const camposW = internoW - blocoCod - gap - (temQR ? qr + gap : 0);
    const g = {
      W, H, posicao: 'direita', margem: { v: mv, h: mh }, qr,
      barras: temBarras ? { w: round(blocoCod), h: round(bh), modulo_mm: mods ? round(blocoCod / mods, 3) : null } : null,
      campos: { w: round(camposW), h: round(internoH) },
    };
    // o modelo pediu o QR na coluna, mas a etiqueta é baixa demais: o QR ficou ao lado (o editor diz o porquê)
    if (pilha) g.pilha_recusada = { qr_posicao: L.qr_posicao, altura_min: pilha.altura_min };
    return g;
  }
  /** a altura da faixa do código no desenho "embaixo": as barras e/ou o número em texto (0 = sem faixa) */
  function faixaDoCodigo(L, temBarras, bh) {
    if (temBarras) return Math.max(bh, L.numero ? 2.6 : 0);
    return L.numero ? 2.6 : 0;
  }
  function round(v, casas = 2) { const f = 10 ** casas; return Math.round(v * f) / f; }
  /** centésimos de mm para baixo (a folga de 1e-6 absorve o erro do ponto flutuante: 18,2 × 0,55 = 10,01) */
  function paraBaixo(v) { return Math.floor(v * 100 + 1e-6) / 100; }

  // ─── HTML e CSS ────────────────────────────────────────────────────────────────────────────
  /** a classe do modelo: cada modelo tem o SEU CSS (duas etiquetas de modelos diferentes na mesma página não brigam) */
  function classeDoModelo(modelo) {
    const id = modelo && modelo.id != null ? String(modelo.id) : 'novo';
    return 'etm-' + id.replace(/[^A-Za-z0-9_-]/g, '_');
  }

  /** o HTML de um campo (vazio = não sai) */
  function htmlDoCampo(c, e, chaves) {
    const chave = String(c && c.chave || '');
    if (chave === '_linha') return '<span class="et-hr"></span>';
    const v = chave === '_texto' ? String(c.rotulo || '').trim() : valor(chave, e, chaves);
    if (!v) return '';
    const cls = ['et-cp'];
    if (c.linha_inteira || c.varias_linhas) cls.push('et-li');
    if (c.varias_linhas) cls.push('et-vl');
    if (c.destaque) cls.push('et-dq');
    // os dois-pontos são do desenho: o rótulo escrito com ":" no fim ("Enrl:") não sai com "::" (08/12/2026)
    const rotulo = String(c.rotulo || '').replace(/[\s:：]+$/u, '');
    const rot = chave !== '_texto' && rotulo.trim() ? `<span class="et-rot">${esc(rotulo)}:</span> ` : '';
    const estilo = `font-size:${tamanhoPt(c)}pt;${c.negrito ? 'font-weight:800;' : ''}`;
    return `${c.quebra ? '<span class="et-br"></span>' : ''}<span class="${cls.join(' ')}" data-campo="${esc(chave)}" style="${estilo}">${rot}${esc(v)}</span>`;
  }

  /**
   * O HTML de UMA etiqueta. `opts.qr(codigo)` desenha o QR (SVG) — sem ele, a caixa do QR fica vazia.
   * Modelo sem `layout`: o mesmo HTML de antes (campos + bloco do código + QR).
   */
  function html(e, modelo, opts = {}) {
    const cod = (modelo && modelo.codigo) || 'AMBOS';
    const temBarras = cod === 'BARRAS' || cod === 'AMBOS';
    const temQR = cod === 'QR' || cod === 'AMBOS';
    const L = layoutDe(modelo);
    const lista = (modelo && Array.isArray(modelo.campos)) ? modelo.campos : [];
    const chaves = new Set(lista.map((c) => String(c && c.chave || '')));
    const campos = lista.map((c) => htmlDoCampo(c, e, chaves)).filter(Boolean).join('');
    const qrSVG = temQR && typeof opts.qr === 'function' ? (opts.qr(e.codigo) || '') : '';
    const qr = temQR ? `<div class="et-qr">${qrSVG}</div>` : '';
    const svg = temBarras ? (barrasSVG(e.codigo) || '<span style="font-size:5pt">código inválido p/ barras</span>') : '';
    const classe = `et ${classeDoModelo(modelo)}`;
    if (L.posicao === 'embaixo') {
      const g = geometria(modelo, e.codigo);
      const barras = temBarras ? `<div class="et-bar" style="width:${g.barras.w}mm">${svg}</div>` : '';
      const numero = L.numero ? `<div class="et-num">${esc(e.codigo)}</div>` : '';
      const faixa = barras || numero ? `<div class="et-codb">${barras}${numero}</div>` : '';
      return `<div class="${classe} et-emb"><div class="et-col"><div class="et-campos">${campos}</div>${faixa}</div>${qr}</div>`;
    }
    const numero = L.numero || !temBarras ? `<div class="et-num">${esc(e.codigo)}</div>` : '';
    const coluna = colunaDoCodigo(modelo, L);
    if (coluna && coluna.cabe) {
      // 08/12/2026 — a coluna do código: o QR em cima das barras (ou embaixo do número); o número fica sob as barras.
      // Só o QR (sem barras): a largura da coluna é a desta peça (o código em texto de cada peça tem o seu tamanho)
      const barras = temBarras ? `<div class="et-bar">${svg}</div>` : '';
      const pilha = L.qr_posicao === 'abaixo' ? `${barras}${numero}${qr}` : `${qr}${barras}${numero}`;
      const largura = temBarras ? '' : ` style="width:${geometria(modelo, e.codigo).cod.w}mm"`;
      return `<div class="${classe} et-emp"><div class="et-campos">${campos}</div><div class="et-cod"${largura}>${pilha}</div></div>`;
    }
    const blocoCod = (temBarras || temQR)
      ? `<div class="et-cod">${temBarras ? `<div class="et-bar">${svg}</div>${numero}` : numero}</div>${qr}`
      : `<div class="et-cod">${numero || `<div class="et-num">${esc(e.codigo)}</div>`}</div>`;
    return `<div class="${classe}"><div class="et-campos">${campos}</div>${blocoCod}</div>`;
  }

  /**
   * O CSS do modelo (só vale para as etiquetas dele: `.et.etm-<id>`). Modelo sem `layout`: as mesmas medidas de antes.
   * @param paraImpressao  true = uma etiqueta por página, sem borda; false = prévia (borda tracejada, lado a lado)
   */
  function css(modelo, paraImpressao) {
    const W = Number(modelo && modelo.largura_mm) || 100;
    const H = Number(modelo && modelo.altura_mm) || 24;
    const L = layoutDe(modelo);
    const g = geometria(modelo);
    const s = `.et.${classeDoModelo(modelo)}`;
    const qrLado = g.empilhado ? g.qr : (g.qr || Math.max(10, Math.min(H - 3, 20)));
    const comum = `
  ${s} { width:${W}mm; height:${H}mm; box-sizing:border-box; overflow:hidden;
        display:flex; align-items:stretch; gap:1.5mm; padding:${g.margem.v}mm ${g.margem.h}mm;
        font-family:Arial,Helvetica,sans-serif; color:#000; background:#fff;
        ${paraImpressao ? 'page-break-after:always;' : 'outline:1px dashed #bbb; outline-offset:-1px; margin:0 8px 8px 0;'} }
  ${s} .et-campos { flex:1; min-width:0; display:flex; flex-wrap:wrap; align-content:flex-start;
               column-gap:2.2mm; row-gap:0.4mm; overflow:hidden; }
  ${s} .et-cp { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; line-height:1.15; }
  ${s} .et-rot { font-weight:400; font-size:80%; text-transform:uppercase; color:inherit; }
  ${s} .et-br { flex-basis:100%; height:0; }
  ${s} .et-li { flex-basis:100%; }
  ${s} .et-vl { white-space:normal; text-overflow:clip; overflow-wrap:anywhere; }
  ${s} .et-dq { background:#000; color:#fff; padding:0 0.6mm; border-radius:0.4mm; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  ${s} .et-hr { flex-basis:100%; height:0; border-top:0.25mm solid #000; margin:0.2mm 0; }
  ${s} .et-qr { width:${qrLado}mm; height:${qrLado}mm; align-self:center; flex:0 0 auto; }`;
    if (L.posicao === 'embaixo') {
      const bh = g.barras ? g.barras.h : 0;
      return comum + `
  ${s} .et-col { flex:1; min-width:0; display:flex; flex-direction:column; gap:0.5mm; }
  ${s} .et-campos { flex:1 1 auto; min-height:0; }
  ${s} .et-codb { flex:0 0 auto; height:${faixaDoCodigo(L, !!g.barras, bh)}mm; display:flex; align-items:center; gap:3mm; overflow:hidden; }
  ${s} .et-bar { height:${bh}mm; flex:0 0 auto; margin-left:2mm; }
  ${s} .et-num { font-size:6.5pt; font-weight:700; letter-spacing:.06em; white-space:nowrap; flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; }` + cssDasCaixas(s, L);
    }
    if (g.empilhado) {
      // 08/12/2026 — a coluna do código com o QR em cima (ou embaixo) das barras; o número nunca sai da coluna
      return comum + `
  ${s} .et-cod { width:${g.cod.w}mm; flex:0 0 auto; display:flex; flex-direction:column; justify-content:center; gap:${GAP_PILHA_MM}mm; }
  ${s} .et-bar { height:${g.barras ? g.barras.h : 0}mm; flex:0 0 auto; }
  ${s} .et-num { font-size:5.5pt; line-height:1.1; text-align:center; letter-spacing:.06em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:0 0 auto; }` + cssDasCaixas(s, L);
    }
    return comum + `
  ${s} .et-cod { width:${Math.min(W * 0.32, 34)}mm; display:flex; flex-direction:column; justify-content:center; }
  ${s} .et-bar { height:${L.barras_mm != null ? L.barras_mm : Math.max(6, H * 0.45)}mm; }
  ${s} .et-num { font-size:5.5pt; text-align:center; letter-spacing:.06em; margin-top:0.4mm; }` + cssDasCaixas(s, L);
  }

  /**
   * 08/12/2026 — "um fundo que mostre o início e o fim de cada informação" (pedido do cliente). A Argox é térmica:
   * só imprime preto — um fundo cinza sai PONTILHADO e as letras pequenas se perdem nos pontos (testado a 203 dpi).
   * Por isso, em preto puro:
   *   · 'contorno'  — cada informação numa caixa de linha fina (0,25 mm = 2 pontos da Argox), cantos arredondados;
   *   · 'divisoria' — uma linha vertical fecha cada informação (não gasta altura: para etiqueta cheia).
   * O espaço entre as linhas passa a ser a margem de baixo de cada campo (o `row-gap` dobrava na linha forçada pelo
   * "linha nova" — com as caixas, a diferença aparece). 'nenhuma' = nada muda no CSS.
   * A linha NÃO é borda: borda fina é arredondada pelo navegador conforme o zoom (na impressão 0,25 mm vira 1 px =
   * 0,265 mm; na prévia ampliada, 0,18 mm) e, somada linha a linha, a impressão cortava a última linha que a prévia
   * dizia caber. O contorno é um `outline` desenhado por DENTRO da caixa do campo (`outline-offset` negativo, sem
   * ocupar lugar), com o espaço dele reservado no padding: a caixa do campo é a moldura inteira — o que a conferência
   * do editor mede (a caixa cabe?) vale para a moldura (desenhado por fora, a linha de baixo da última linha podia
   * sair cortada com o editor dizendo que cabia). A divisória é um traço posicionado dentro da folga da direita. O
   * encaixe é o mesmo na tela e no papel.
   */
  function cssDasCaixas(s, L) {
    // contorno: as caixas com a altura do próprio texto (esticadas, o texto pequeno ficava colado no alto da caixa)
    if (L.caixas === 'contorno') return `
  ${s} .et-campos { column-gap:1mm; row-gap:0; align-items:center; }
  ${s} .et-cp { box-sizing:border-box; outline:0.25mm solid #000; outline-offset:-0.25mm; border-radius:0.6mm; padding:0.35mm 0.85mm 0.25mm; line-height:1.1; margin:0 0 0.4mm; }`;
    // a divisória não entra no campo que ocupa a linha inteira (o fim dele é o fim da linha) nem no destaque (fundo preto)
    if (L.caixas === 'divisoria') return `
  ${s} .et-campos { column-gap:1mm; row-gap:0; }
  ${s} .et-cp { box-sizing:border-box; position:relative; padding-right:1.25mm; margin-bottom:0.4mm; }
  ${s} .et-cp::after { content:''; position:absolute; top:0; right:0; bottom:0; border-right:0.25mm solid #000; }
  ${s} .et-cp.et-li { padding-right:0; }
  ${s} .et-cp.et-dq { padding-right:0.6mm; }
  ${s} .et-cp.et-li::after, ${s} .et-cp.et-dq::after { content:none; }`;
    return '';
  }

  // ─── Modelos sugeridos (o editor oferece; o PCP confere na prévia e salva) ───────────────────
  const C = (chave, rotulo, tam, negrito, extra) => Object.assign({ chave, rotulo, tam, negrito: !!negrito }, extra || {});
  /** desenhos de partida para 100 × 24 mm, um por tipo de setor — o código embaixo, os campos com a largura toda */
  const SUGESTOES = {
    perfis: {
      nome: 'Corte do perfil',
      layout: { posicao: 'embaixo', qr_mm: 15, barras_mm: 5, numero: true, margem_mm: null },
      campos: [
        C('tubo', 'Tubo', 'G', true, { destaque: true }),
        C('estrutura', '', 'M', true),
        C('medidas', '', 'G', true, { quebra: true }),
        C('cor_perfil', 'Perfil', 'M', false),
        C('acabamento', '', 'M', false),
        C('cortes_perfil', '', 'P', false, { varias_linhas: true }),
        C('pedido', '', 'P', true, { quebra: true }),
        C('item', 'Item', 'P', false),
        C('peca', 'Peça', 'P', false),
        C('grupo_pedido', '', 'P', true, { destaque: true }),
        C('ambiente', '', 'P', false),
      ],
    },
    tecido: {
      nome: 'Corte do tecido',
      layout: { posicao: 'embaixo', qr_mm: 15, barras_mm: 5, numero: true, margem_mm: null },
      campos: [
        C('colecao', '', 'M', true),
        C('cor_tecido', '', 'M', true),
        C('tecido_corte', 'Corte', 'G', true, { quebra: true, destaque: true }),
        C('corte_tecido', '', 'M', false),
        C('medidas', 'Peça', 'P', false, { quebra: true }),
        C('produto_tubo', '', 'P', false),
        C('pedido', '', 'P', true, { quebra: true }),
        C('item', 'Item', 'P', false),
        C('peca', 'Peça', 'P', false),
        C('grupo_pedido', '', 'P', true, { destaque: true }),
        C('ambiente', '', 'P', false),
      ],
    },
    montagem: {
      nome: 'Montagem',
      layout: { posicao: 'embaixo', qr_mm: 15, barras_mm: 5, numero: true, margem_mm: null },
      campos: [
        C('produto_tubo', '', 'G', true),
        C('medidas', '', 'G', true),
        C('acionamento', '', 'M', false, { quebra: true }),
        C('lado', 'Lado', 'M', true),
        C('altura_comando', 'Cmd', 'M', false),
        C('enrolamento', 'Enrol', 'M', false),
        C('colecao', '', 'P', false, { quebra: true }),
        C('cor_tecido', '', 'P', false),
        C('cor_perfil', 'Perfil', 'P', false),
        C('acabamento', '', 'P', false),
        C('pedido', '', 'P', true, { quebra: true }),
        C('item', 'Item', 'P', false),
        C('peca', 'Peça', 'P', false),
        C('grupo_pedido', '', 'P', true, { destaque: true }),
        C('ambiente', '', 'P', false),
      ],
    },
  };

  /** uma etiqueta de EXEMPLO (para o editor, quando não há um pedido carregado) — dados de uma peça típica */
  const EXEMPLO = {
    peca_id: 0, codigo: 'PP12345-12', pedido: 'PED-2026/0025', cliente: 'Cliente Exemplo Ltda',
    produto: 'Cortina Rolô', peca_numero: 12, peca_total: 12, item_seq: 37, peca_seq: 214, pecas_pedido: 350,
    largura: 123.2, altura: 197.5, colecao: 'SHEAR ELEGANCE TRADICIONAL', cor_tecido: 'OFF WHITE', cor_perfil: 'Branco',
    acionamento: 'Manual', ambiente: '3º Pavimento - Sala Jogos', grupo_pedido: 'PARTE 3',
    chegada_pcp: '2026-12-01', data_cliente: '2026-12-22', tipo: 'Produção nova', observacoes: 'Sentido esquerda para direita',
    atributos: {
      acabamento: 'Com bandô Vision', janela: 'Vão Alumínio', cor_componentes: 'Branco', lado_do_comando: 'Direito',
      altura_do_comando: 1.9, enrolamento: 'Padrão', afastamento: 0, peca_lado_a_lado: true, local_de_instalacao: 'Livre',
    },
    tubo: 32, tubo_origem: 'plano', modelo: 'Rolô Soft Sheer (Sheer Stripe) (tubo 32)', estrutura: 'Soft Sheer Mini — Bandô Vision',
    tecido_corte: { l: 120.2, a: 410, panos: 1 },
    cortes: [
      { comp: 'Bandô Vision', perfil: 'Bandô Vision', cm: 122.6, qtd: 1 },
      { comp: 'Tubo 32mm Natural', perfil: 'Tubo 32mm Natural', cm: 120.4, qtd: 1 },
      { comp: 'Base Sheer (Duo)', perfil: 'Base Sheer (Duo)', cm: 120.4, qtd: 1 },
      { comp: 'Rolete da Base Duo', perfil: 'Rolete da Base Duo', cm: 120, qtd: 1 },
    ],
    seq: 37, seq_total: 350, corte_tecido: '3,00 m · rolo 3 · faixa 22', setor: 'Corte Perfil', concluida: false,
  };

  return {
    esc, code128, modulosCode128, barrasSVG, numBR, dataCurta,
    ATRIBUTOS, rotuloDoAtributo, valorDoAtributo, valor,
    FONTE_PT, tamanhoPt, MODULO_ALVO_MM, MODULO_MIN_MM, QR_POSICOES, CAIXAS, BARRAS_MIN_PILHA_MM, QR_PILHA_MIN_MM,
    layoutDe, colunaDoCodigo, geometria, classeDoModelo, htmlDoCampo, html, css, SUGESTOES, EXEMPLO,
  };
});
