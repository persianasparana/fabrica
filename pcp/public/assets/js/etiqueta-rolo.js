/**
 * ETIQUETA DO ROLO DE TECIDO (08/12/2026) — pedido do cliente: "preciso de uma etiqueta para os rolos quando chegar,
 * identificar quem é quem para a produção".
 *
 * PURO (sem DOM, sem rede): a página dá o QR (`opts.qr(codigo)` → SVG, ou null) e imprime. O código de barras
 * (Code 128 B) e o `esc` são os da etiqueta das peças (etiqueta-desenho.js → `PCPEtiqueta`).
 *
 * O que a etiqueta diz, do mais importante para o menos (o que não cabe é cortado do fim — o código do rolo, o código
 * de barras e o QR ficam sempre inteiros):
 *   · o CÓDIGO do rolo — o mesmo do plano de corte ("Rolo R-0007") —, em letra grande, em barras (o leitor digita
 *     "R-0007" no campo Rolo do Estoque de tecido) e no QR (o celular abre o rolo no PCP);
 *   · o grupo de IGUAIS (só rolos iguais dividem um cômodo) e os metros com que o rolo ENTROU;
 *   · a coleção, a cor e a largura do rolo;
 *   · os metros de hoje (quando o rolo já foi usado), o lote, a faixa do sheer quando o rolo tem a sua e a data de
 *     entrada;
 *   · na etiqueta ALTA (40 mm ou mais), também os pedidos que reservaram o rolo e a observação.
 * Tamanho padrão: 100 × 24 mm — a mesma etiqueta das peças, a que já está na Argox (não precisa trocar o rolo de
 * etiquetas para imprimir). Todo texto passa por `esc`; a classe do tamanho só leva números.
 *
 * O código de barras tem MARGEM BRANCA dos dois lados (10 barras finas — sem ela o leitor falha quando a etiqueta
 * está colada num tecido escuro ou encostada no QR) e a barra fina é um número inteiro de pontos da Argox (203 dpi:
 * 1 ponto = 0,125 mm; o alvo é 4 pontos = 0,5 mm).
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./etiqueta-desenho.js'));
  else raiz.PCPEtiquetaRolo = fabrica(raiz.PCPEtiqueta);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  const esc = E.esc;
  const TAMANHOS = [
    { largura_mm: 100, altura_mm: 24, nome: '100 × 24 mm — a mesma etiqueta das peças' },
    { largura_mm: 100, altura_mm: 50, nome: '100 × 50 mm' },
    { largura_mm: 100, altura_mm: 70, nome: '100 × 70 mm' },
  ];
  const PADRAO = { largura_mm: 100, altura_mm: 24 };
  const LIMITES = { largura_min: 50, largura_max: 110, altura_min: 20, altura_max: 150 };
  const MARGEM_MM = 1.2;          // em volta da etiqueta (a Argox não imprime colado na borda)
  const PONTO_MM = 0.125;         // 1 ponto da Argox de 203 dpi
  const PONTOS_ALVO = 4;          // a barra mais fina do Code 128: 4 pontos = 0,5 mm
  const PONTOS_MIN = 2;           // abaixo disso (0,25 mm) o leitor erra — a etiqueta avisa (`barras_finas`)
  const ZONA_MODULOS = 10;        // margem branca de cada lado do código de barras, em barras finas
  const ALTA_MM = 40;             // daqui para cima, a etiqueta "alta": o código de barras numa faixa embaixo
  const COPIAS_MAX = 10;
  const ETIQUETAS_MAX = 1000;     // de uma vez (rolos × cópias) — mais que isso a janela de impressão fica pesada
  const ROLOS_MAX = 500;          // rolos de uma vez — o MESMO teto do servidor (MAX_ETIQUETAS_DE_UMA_VEZ; o teste compara)
  const PT = 0.3528;              // 1 pt em mm
  const FONTES_BAIXA = { codigo: 14, iguais: 7, metros: 9, colecao: 8.5, linha: 6.5 };   // 100 × 24
  const FONTES_ALTA = { codigo: 26, iguais: 10, metros: 13, colecao: 12.5, linha: 9 };     // 100 × 50
  const REF_BAIXA = { texto: 74.5 };
  const REF_ALTA = { texto: 66.1, topo: 35.6 };

  const arred = (n, casas) => { const f = 10 ** casas; return Math.round(n * f) / f; };

  /** o tamanho pedido, dentro dos limites; fora deles (ou ilegível) = o padrão 100 × 24 */
  function tamanho(t) {
    const l = Number(t && t.largura_mm);
    const a = Number(t && t.altura_mm);
    if (!(l >= LIMITES.largura_min && l <= LIMITES.largura_max && a >= LIMITES.altura_min && a <= LIMITES.altura_max)) return { ...PADRAO };
    return { largura_mm: arred(l, 1), altura_mm: arred(a, 1) };
  }
  const classeDoTamanho = (T) => `etr-${String(T.largura_mm).replace('.', '_')}x${String(T.altura_mm).replace('.', '_')}`;
  const copiasValidas = (n) => Math.max(1, Math.min(COPIAS_MAX, Math.floor(Number(n) || 1)));

  /** a barra fina do código de barras que cabe em `largura` mm com as margens brancas: pontos inteiros, até 4 */
  function moduloQueCabe(mods, largura) {
    if (!mods) return { pontos: 0, modulo: 0 };
    const pontos = Math.min(PONTOS_ALVO, Math.floor(largura / ((mods + 2 * ZONA_MODULOS) * PONTO_MM) + 1e-9));
    return { pontos, modulo: arred(Math.max(pontos, 0) * PONTO_MM, 3) };
  }

  /**
   * A conta do espaço (mm e pt) — a mesma para o HTML, o CSS e o teste.
   *   BAIXA (< 40 mm de altura): o QR quadrado à direita, na altura útil; o texto no resto; o código de barras
   *     embaixo do texto, centrado nele.
   *   ALTA (40 mm ou mais): em cima o texto e o QR (até 30 mm); embaixo, uma faixa com o código de barras centrado
   *     na largura inteira.
   *   As letras pela etiqueta (as de 100 × 24 e de 100 × 50 são a referência) e o código do rolo nunca passa de
   *   60% da largura do texto.
   */
  function geometria(t, codigo, { comQR = true } = {}) {
    const T = tamanho(t);
    const W = T.largura_mm; const H = T.altura_mm;
    const alta = H >= ALTA_MM;
    const utilW = arred(W - 2 * MARGEM_MM, 2);
    const utilH = arred(H - 2 * MARGEM_MM, 2);
    const mods = E.modulosCode128(String(codigo || '')) || 0;
    const gapV = 1;                                 // entre o topo e a faixa do código de barras (alta)
    const barrasH = alta ? arred(Math.min(12, H * 0.22), 1) : arred(Math.max(4, Math.min(6.5, utilH - 15)), 1);
    const topoH = alta ? arred(utilH - barrasH - gapV, 2) : utilH;
    const qr = comQR ? arred(Math.min(topoH, alta ? 30 : topoH, W / 3), 2) : 0;
    const linhasH = alta ? topoH : arred(topoH - barrasH - 0.4, 2);   // a área das linhas de texto (a baixa: acima das barras)
    const gap = comQR ? 1.5 : 0;
    const textoW = arred(utilW - qr - gap, 2);
    const faixaBarras = alta ? utilW : textoW;      // a largura onde o código de barras é centrado
    const { pontos, modulo } = moduloQueCabe(mods, faixaBarras);
    const barrasW = arred(mods * modulo, 2);
    const zona = arred(ZONA_MODULOS * modulo, 2);
    // as letras
    const ref = alta ? REF_ALTA : REF_BAIXA;
    const base = alta ? FONTES_ALTA : FONTES_BAIXA;
    const escala = alta
      ? Math.max(0.6, Math.min(1.3, textoW / ref.texto, topoH / ref.topo))
      : Math.max(0.7, Math.min(1, textoW / ref.texto));
    const nCod = Math.max(6, String(codigo || '').length);
    const codMax = (0.6 * textoW) / (nCod * 0.62 * PT);
    const fontes = {};
    for (const k of Object.keys(base)) fontes[k] = arred(base[k] * escala, 1);
    fontes.codigo = Math.floor(Math.min(fontes.codigo, codMax) * 10 + 1e-9) / 10;   // para baixo: nunca passa do limite
    return {
      largura_mm: W, altura_mm: H, alta, margem_mm: MARGEM_MM, util_mm: utilW, topo_mm: topoH, linhas_mm: linhasH,
      qr_mm: qr, gap_mm: gap, texto_mm: textoW,
      modulos: mods, pontos, modulo_mm: modulo, zona_mm: zona, barras_mm: barrasW, barras_altura_mm: barrasH, faixa_barras_mm: faixaBarras,
      barras_finas: mods > 0 && pontos < PONTOS_MIN, fontes,
    };
  }

  // ─── O conteúdo ─────────────────────────────────────────────────────────────────────────────
  const numOk = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  const metrosTxt = (v) => (numOk(v) ? `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` : '');
  const larguraTxt = (v) => (Number(v) > 0 ? `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} m` : '');
  const cm = (v) => E.numBR(v, 1);

  /** a data de entrada no calendário de Curitiba (o servidor grava em UTC: 22h30 do dia 8 é 01h30 do dia 9 em UTC) */
  function dataLocal(iso) {
    if (!iso) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return E.dataCurta(iso);
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' });
    } catch (e) { return E.dataCurta(String(iso)); }
  }

  /** as linhas de texto do rolo (sem HTML) — a prévia e o teste usam as mesmas */
  function linhas(r, { alta = false } = {}) {
    const rolo = r || {};
    const entrada = numOk(rolo.metros_entrada) ? Number(rolo.metros_entrada) : (numOk(rolo.metros) ? Number(rolo.metros) : null);
    const usado = entrada != null && numOk(rolo.metros) && Math.abs(entrada - Number(rolo.metros)) > 0.004;
    const faixa = numOk(rolo.faixa_tecido_cm) && numOk(rolo.faixa_tela_cm) ? `faixa ${cm(rolo.faixa_tecido_cm)} + ${cm(rolo.faixa_tela_cm)} cm` : '';
    const hoje = usado ? `hoje ${metrosTxt(rolo.metros)}` : '';
    const entradaTxt = dataLocal(rolo.criado_em);
    const out = {
      codigo: String(rolo.codigo || ''),
      iguais: rolo.grupo ? `IGUAIS ${String(rolo.grupo)}` : '',
      metros: metrosTxt(entrada),
      colecao: String(rolo.colecao || ''),
      tecido: [rolo.cor ? String(rolo.cor) : 'sem cor', larguraTxt(rolo.largura_m) ? `rolo de ${larguraTxt(rolo.largura_m)}` : ''].filter(Boolean).join(' · '),
      detalhe: [alta ? '' : hoje, rolo.lote ? `Lote ${String(rolo.lote)}` : '', faixa, entradaTxt ? `entrada ${entradaTxt}` : ''].filter(Boolean).join(' · '),
      hoje: alta && hoje ? `Hoje: ${metrosTxt(rolo.metros)}` : '',
      reservas: '',
      obs: '',
    };
    if (alta) {
      const res = Array.isArray(rolo.reservas) ? rolo.reservas : [];
      if (res.length) out.reservas = `Reservado: ${res.map((x) => `${String(x.pedido)} (${metrosTxt(x.metros)})`).join(' · ')}`;
      if (rolo.obs) out.obs = `Obs.: ${String(rolo.obs).replace(/\s+/g, ' ').trim()}`;
    }
    return out;
  }

  /** o HTML de UMA etiqueta. `opts.qr(codigo)` → SVG (ou null = sem QR). */
  function html(r, opts = {}) {
    const T = tamanho(opts.tamanho);
    const codigo = String((r && r.codigo) || '');
    const qrSvg = codigo && typeof opts.qr === 'function' ? opts.qr(codigo) : null;
    const g = geometria(T, codigo, { comQR: !!qrSvg });
    const L = linhas(r, { alta: g.alta });
    const svgBarras = codigo && g.pontos > 0 ? E.barrasSVG(codigo) : null;
    const barras = svgBarras ? `<div class="etr-bar" style="width:${g.barras_mm}mm;height:${g.barras_altura_mm}mm">${svgBarras}</div>` : '';
    const linha = (txt, cls = 'etr-l') => (txt ? `<div class="${cls}">${esc(txt)}</div>` : '');
    // as linhas em ordem de importância: se a etiqueta não comporta todas, as do fim são as cortadas
    return `<div class="etr ${classeDoTamanho(T)}${g.alta ? ' etr-alta' : ''}">`
      + '<div class="etr-topo">'
      + '<div class="etr-txt"><div class="etr-linhas">'
      + `<div class="etr-l1"><span class="etr-cod">${esc(L.codigo)}</span>${L.iguais ? `<span class="etr-ig">${esc(L.iguais)}</span>` : ''}${L.metros ? `<span class="etr-m">${esc(L.metros)}</span>` : ''}</div>`
      + linha(L.colecao, 'etr-col')
      + linha(L.tecido)
      + linha(L.hoje)
      + linha(L.detalhe)
      + linha(L.reservas)
      + linha(L.obs, 'etr-l etr-obs')
      + '</div>'
      + (g.alta ? '' : barras)
      + '</div>'
      + (qrSvg ? `<div class="etr-qr">${qrSvg}</div>` : '')
      + '</div>'
      + (g.alta && barras ? `<div class="etr-faixa">${barras}</div>` : '')
      + '</div>';
  }

  /** o CSS das etiquetas de UM tamanho (`impressao` = com o @page do papel) */
  function css(t, { impressao = false } = {}) {
    const T = tamanho(t);
    const g = geometria(T, 'R-0000');
    const f = g.fontes;
    const c = `.etr.${classeDoTamanho(T)}`;
    return `${impressao ? `@page { size:${T.largura_mm}mm ${T.altura_mm}mm; margin:0; }\n* { box-sizing:border-box; } body { margin:0; padding:0; }\n` : ''}`
      + `${c} { box-sizing:border-box; position:relative; width:${T.largura_mm}mm; height:${T.altura_mm}mm; overflow:hidden; padding:${MARGEM_MM}mm;`
      + ' display:flex; flex-direction:column; background:#fff; color:#000; font-family:Arial, Helvetica, sans-serif; break-after:page; page-break-after:always; }\n'
      + `${c}:last-child { break-after:auto; page-break-after:auto; }\n`
      // as áreas com ALTURA FIXA (a conta da geometria): na impressão em PDF o Chrome não encolhe uma área flexível
      // como faz na tela — o texto passava por cima do código de barras. As linhas ficam numa coluna que QUEBRA:
      // a linha que não cabe vai inteira para uma 2ª coluna, fora da etiqueta (some inteira, nunca cortada ao meio)
      + `${c} .etr-topo { flex:0 0 auto; height:${g.topo_mm}mm; display:flex; gap:${g.gap_mm || 1.5}mm; overflow:hidden; }\n`
      + `${c} .etr-txt { flex:1 1 auto; min-width:0; height:100%; display:flex; flex-direction:column; overflow:hidden; }\n`
      + `${c} .etr-linhas { flex:0 0 auto; height:${g.linhas_mm}mm; overflow:hidden; display:flex; flex-direction:column; flex-wrap:wrap; align-content:flex-start; }\n`
      + `${c} .etr-linhas > div { flex:0 0 auto; width:100%; }\n`
      + `${c} .etr-qr { flex:0 0 auto; width:${g.qr_mm}mm; height:${g.qr_mm}mm; }\n`
      + `${c} .etr-l1 { display:flex; flex-wrap:wrap; align-items:baseline; column-gap:1.6mm; row-gap:0; white-space:nowrap; min-width:0; }\n`
      + `${c} .etr-cod { font-weight:900; font-size:${f.codigo}pt; line-height:1.05; letter-spacing:.02em; flex:0 0 auto; }\n`
      + `${c} .etr-ig { font-weight:700; font-size:${f.iguais}pt; line-height:1.15; padding:0 .8mm; outline:.25mm solid #000; outline-offset:-.25mm; flex:0 1 auto; min-width:0; max-width:100%; overflow:hidden; text-overflow:ellipsis; }\n`
      // na etiqueta ALTA a letra dos iguais é grande: o grupo longo (o cadastro aceita 40 letras) QUEBRA em até 2 linhas,
      // como a coleção — cortado com reticências, dois grupos diferentes saíam iguais no papel (revisão de 08/12)
      + `${c}.etr-alta .etr-ig { white-space:normal; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }\n`
      + `${c} .etr-m { margin-left:auto; font-weight:700; font-size:${f.metros}pt; line-height:1.1; flex:0 0 auto; }\n`
      + `${c} .etr-col { font-weight:700; font-size:${f.colecao}pt; line-height:1.12; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }\n`
      + `${c}.etr-alta .etr-col { white-space:normal; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }\n`
      + `${c} .etr-l { font-size:${f.linha}pt; line-height:1.15; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }\n`
      + `${c}.etr-alta .etr-l { white-space:normal; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }\n`
      + `${c} .etr-bar { flex:0 0 auto; align-self:center; margin-top:.4mm; }\n`
      + `${c} .etr-faixa { flex:0 0 auto; height:${g.barras_altura_mm}mm; margin-top:1mm; display:flex; justify-content:center; }\n`
      + `${c} .etr-faixa .etr-bar { margin-top:0; }\n`
      + `${c} .etr-qr svg, ${c} .etr-bar svg { display:block; width:100%; height:100%; }\n`
      + `@media screen { ${c} { outline:1px dashed #bbb; margin:0 0 4px; } }\n`;
  }

  /**
   * O que decide o ENCAIXE do texto de uma etiqueta: as linhas e o tamanho do código. Rolos com a mesma assinatura
   * ocupam a etiqueta do mesmo jeito — a janela mede UM de cada para dizer quais rolos perdem linhas no tamanho escolhido.
   */
  function assinaturaDoTexto(r, t) {
    const T = tamanho(t);
    const L = linhas(r, { alta: T.altura_mm >= ALTA_MM });
    return JSON.stringify([String((r && r.codigo) || '').length, L.iguais, L.metros, L.colecao, L.tecido, L.hoje, L.detalhe, L.reservas, L.obs]);
  }

  /** o documento da janela de impressão: cada rolo com as suas cópias, na ordem dos rolos */
  function documento(rolos, { tamanho: t, copias = 1, qr = null, titulo = '' } = {}) {
    const T = tamanho(t);
    const n = copiasValidas(copias);
    // o QR de cada rolo é feito uma vez só (as cópias usam o mesmo desenho)
    const memo = new Map();
    const qrUmaVez = typeof qr === 'function' ? (cod) => { if (!memo.has(cod)) memo.set(cod, qr(cod)); return memo.get(cod); } : null;
    const corpo = (Array.isArray(rolos) ? rolos : []).flatMap((r) => {
      const uma = html(r, { tamanho: T, qr: qrUmaVez });
      return Array.from({ length: n }, () => uma);
    }).join('');
    return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">'
      + `<title>${esc(titulo || 'Etiquetas dos rolos')}</title><style>${css(T, { impressao: true })}</style></head>`
      + `<body>${corpo}</body></html>`;
  }

  return {
    TAMANHOS, PADRAO, LIMITES, MARGEM_MM, PONTO_MM, PONTOS_ALVO, PONTOS_MIN, ZONA_MODULOS, ALTA_MM, COPIAS_MAX, ETIQUETAS_MAX, ROLOS_MAX,
    tamanho, classeDoTamanho, copiasValidas, geometria, dataLocal, linhas, html, css, documento, assinaturaDoTexto,
  };
});
