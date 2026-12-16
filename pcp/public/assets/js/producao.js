/**
 * O LOTE DE PRODUÇÃO DO PEDIDO — um documento por aba e um por impressão (27/11/2026; revisto em 29/11/2026).
 * Uso: producao.html?pedido=PED-2026/0002[&doc=partes|separacao|tecido|perfis|montagem|entrega|consumo|compra][&parte=PARTE 3]
 *
 * O que o cliente pediu (27 e 29/11): o corte do TECIDO separado do corte dos PERFIS, a lista de MATERIAIS para
 * separar e descer para a produção (o que é da instalação só se separa na instalação), a MONTAGEM seguindo as
 * PARTES do pedido — para a logística saber de quem é cada coisa —, tudo na ordem e sincronizado (só se monta o
 * que já teve o tecido e os perfis cortados; a prioridade é fechar cada parte) e o PLANEJADO × CONSUMIDO.
 *
 * A ordem de trabalho (as etapas do cabeçalho de cada documento):
 *   S  Separação de materiais — o que desce: rolos, barras e os componentes da produção, por rodada/parte;
 *   1  Corte do tecido   e   2  Corte dos perfis — num pedido por partes, em RODADAS: primeiro os rolos e as
 *      barras que têm peça da 1ª parte, depois os da 2ª… (o plano e o consumo são os mesmos; só a ordem muda);
 *   3  Montagem e embalagem — uma parte por vez, depois do corte da rodada dela;
 *   4  Entrega e instalação — o romaneio da parte e o material que só sai do almoxarifado na instalação.
 * E os de quem planeja: Visão geral (sincronismo por parte, plano emitido, conferência dos cortes),
 * Planejado × consumido (o apontamento do que foi gasto de verdade) e Lista de compra.
 *
 * O padrão dos documentos (o CSS está em producao.html):
 *   · bloco de identificação com os campos da ISO 7200 — dono (logo), tipo e título do documento, número
 *     de identificação, emissão, emitente, via, versão do plano; a folha x/y sai no rodapé de cada página;
 *   · controle de emissão e reimpressão por documento (ISO 9001, 7.5): a via impressa fica registrada, e o
 *     PLANO é emitido (congelado) por versão — o papel da bancada e a tela mostram o mesmo plano;
 *   · A4 (ISO 216); unidade sempre escrita (m, cm), vírgula decimal;
 *   · gestão visual: desenho do rolo com as faixas, a barra com os cortes em escala, andamento em barras,
 *     caixa de "feito" por linha, visto no fim. A cor nunca vai sozinha: a PARTE é um número num quadro.
 *
 * Tudo vem de GET /api/pcp/pedido/producao (server/src/producao.js — a regra mora lá, com teste); esta
 * página só desenha. Nada de dinheiro.
 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = (v, c) => (v == null || v === '' || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c == null ? 2 : c, maximumFractionDigits: c == null ? 2 : c }));
  const cm = (v) => num(v, 1);
  /** MARGEM em cm: 1 casa, ou 2 quando a 2ª existe (um esquadro de 3,25 cm não vira "3,3") — as medidas de corte seguem com 1 casa */
  const cmM = (v) => num(v, Math.abs(Math.round(Number(v) * 10) - Number(v) * 10) > 1e-6 ? 2 : 1);
  /** metros com 2 casas, ou 3 quando a 3ª existe (a largura útil de 2,20 − 3,5 cm é 2,165 m; a de 2,20 − 4 cm, 2,16 m) */
  const m23 = (v) => num(v, Math.abs(Math.round(Number(v) * 100) - Number(v) * 100) > 1e-6 ? 3 : 2);
  const qtd = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
  const pct = (a, b) => (Number(b) > 0 ? Math.round((Number(a) / Number(b)) * 100) : 0);
  const dataBR = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const quando = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : String(s || ''); };
  const agora = () => { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`; };

  let csrfToken = '';
  async function api(path, opts) {
    opts = opts || {};
    opts.credentials = 'same-origin';
    opts.headers = opts.headers || {};
    if (opts.method && opts.method !== 'GET') {
      opts.headers['X-CSRF-Token'] = csrfToken;
      if (opts.body && typeof opts.body !== 'string') {
        opts.body = JSON.stringify(opts.body);
        opts.headers['Content-Type'] = 'application/json';
      }
    }
    const res = await fetch('../api/' + path, opts);
    if (res.status === 401) { window.location.href = 'login.html'; throw new Error('Não autenticado'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // o código (ex.: 'corte_iniciado') e os dados do erro vêm junto: a tela decide pelo código, não pelo texto
      const err = new Error(data.error || 'Erro na requisição');
      err.status = res.status; err.codigo = data.codigo || null; err.dados = data.dados;
      throw err;
    }
    return data;
  }

  // os documentos do LOTE DE PRODUÇÃO, na ordem das abas; `etapa` = a ordem de trabalho na fábrica:
  // separar o material e descer → cortar o tecido → cortar os perfis → montar (parte a parte) → entregar/instalar
  const DOCS = [
    { k: 'partes', aba: 'Visão geral', titulo: 'ANDAMENTO DO PEDIDO', tipo: 'Acompanhamento da produção', cod: 'AP', sub: 'Sincronismo por parte · conferência dos cortes · documentos do pedido' },
    { k: 'separacao', aba: 'Separação', curto: 'Separar', titulo: 'SEPARAÇÃO DE MATERIAIS', tipo: 'Lista de separação', cod: 'SM', etapa: 'S', sub: 'O que desce para a produção: rolos, barras e componentes', porParte: true },
    { k: 'tecido', aba: 'Corte do tecido', curto: 'Tecido', titulo: 'CORTE DO TECIDO', tipo: 'Plano de corte', cod: 'CT', etapa: 1, sub: 'Rolo a rolo, na ordem de corte' },
    { k: 'perfis', aba: 'Corte dos perfis', curto: 'Perfis', titulo: 'CORTE DOS PERFIS', tipo: 'Plano de corte', cod: 'CP', etapa: 2, sub: 'Barra a barra, na ordem de corte' },
    { k: 'montagem', aba: 'Montagem', curto: 'Montagem', titulo: 'MONTAGEM E EMBALAGEM', tipo: 'Ordem de montagem', cod: 'MT', etapa: 3, sub: 'Uma parte por vez · cômodo a cômodo', porParte: true },
    { k: 'entrega', aba: 'Entrega e instalação', curto: 'Entrega', titulo: 'ENTREGA E INSTALAÇÃO', tipo: 'Romaneio e material de instalação', cod: 'EI', etapa: 4, sub: 'O que é de cada parte · material que só sai na instalação', porParte: true },
    { k: 'consumo', aba: 'Planejado × consumido', titulo: 'PLANEJADO × CONSUMIDO', tipo: 'Apontamento do consumo', cod: 'PC', sub: 'O que o plano previa e o que foi gasto de verdade' },
    { k: 'compra', aba: 'Lista de compra', titulo: 'LISTA DE COMPRA', tipo: 'Lista de materiais do pedido', cod: 'LC', sub: 'Tecido em rolos · perfis em barras · componentes em unidades' },
  ];
  const DOC = (k) => DOCS.find((x) => x.k === k) || DOCS[0];
  const ETAPAS = DOCS.filter((x) => x.etapa);
  // 16/12/2026 — o documento 4 · Entrega e instalação: QUAIS peças entram (todas · só as já montadas · só as já embaladas —
  // 2026.12.16a) e se as já INSTALADAS ficam de fora (a baixa da instalação, 2026.12.16b); a escolha fica lembrada no navegador
  // (quem marcou "só as embaladas" na 16a continua com ela)
  const K_PECAS = 'pcp.entrega.pecas'; const K_SEM_INST = 'pcp.entrega.semInstaladas';
  const lerLocal = (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  const gravarLocal = (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) { /* sem memória: vale só nesta página */ } };
  const lerModoEntrega = () => { const v = lerLocal(K_PECAS); return ['todas', 'montadas', 'embaladas'].includes(v) ? v : (lerLocal('pcp.entrega.soEmbaladas') === '1' ? 'embaladas' : 'todas'); };
  const estado = {
    entregaPecas: lerModoEntrega(), semInstaladas: lerLocal(K_SEM_INST) !== '0', ultimaInst: null,
    pedido: '', doc: 'partes', parte: '', d: null, porId: new Map(), usuario: '', emissao: '', quadro: new Map(), quadroPeloNome: false,
    rodadas: [],        // as rodadas do corte que têm o que cortar ou liberar (pedido por partes)
    rodadasNumeradas: false, // 15/12/2026 — as rodadas com o nº do papel (`numero`: só o que FALTA cortar — plano desde a 2026.12.15a)
    cortadoAParte: null, // 15/12/2026 — "mostrar tudo" com as rodadas só do que falta: o lote inteiro, para o bloco JÁ CORTADO do fim
    ordem: null,        // a ordem de entrega das partes sendo editada na Visão geral (null = a gravada)
    recado: '',         // aviso de tela (erro de uma ação)
    consumo: null, linhasConsumo: new Map(), sujo: new Map(), msgConsumo: null, // o planejado × consumido e o que está digitado
  };

  const peca = (id) => estado.porId.get(Number(id)) || null;
  // 14/12/2026 — IMPRESSÃO SÓ DO QUE FALTA (pedido do cliente com o PED-2026/0025: "gerar o plano para impressão somente do que
  // falta"): com o JÁ CORTADO no plano (barras de perfil e faixas de tecido travadas, peça fora do plano já cortada), o Corte do
  // tecido e o Corte dos perfis mostram — e imprimem — só o que falta cortar; o já cortado vira uma linha de resumo. As barras e os
  // rolos ficam com os números do plano (a baixa por barra/rolo usa esses números). Na tela dá para ver tudo de novo (só na tela).
  const foraCortada = (id) => { const p = peca(id); return !!(p && p.tecido && p.tecido.travado); };
  const temJaCortado = (d) => !!(d && ((d.perfis || []).some((x) => (x.barras || []).some((b) => b.travada))
    || (d.tecido || []).some((t) => (t.larguras || []).some((l) => (l.rolos || []).some((r) => (r.faixas || []).some((f) => f.travada))))
    || (d.tecido_fora_do_plano || []).some(foraCortada)));
  /** o lote SEM o já cortado: { d, cortado: { perfis[{perfil, nums, todas}], rolos[{rotulo, faixas, todas}], faixas, pecas_tecido, fora } } */
  function semOJaCortado(d) {
    const cortado = { perfis: [], rolos: [], faixas: 0, pecasTecido: new Set(), fora: 0 };
    const perfis = (d.perfis || []).map((x) => {
      const barras = (x.barras || []).filter((b) => !b.travada);
      const jc = (x.barras || []).length - barras.length;
      if (!jc) return x;
      cortado.perfis.push({ perfil: x.perfil, nums: (x.barras || []).filter((b) => b.travada).map((b) => b.n), todas: !barras.length });
      if (!barras.length) return null;
      const { barras_travadas: _bt, ...resto } = x;
      const cortes = barras.reduce((n, b) => n + (b.cortes || []).filter((c) => !(Number(c.emenda) > 1)).length, 0);
      return { ...resto, barras, n_barras: barras.length, cortes, ja_cortadas: jc };
    }).filter(Boolean);
    const somaFaixas = (r) => (r.faixas || []).reduce((m, f) => m + (Number(f.comprimento_m) || 0), 0);
    const tecido = (d.tecido || []).map((t) => {
      const larguras = (t.larguras || []).map((l) => {
        let mexeu = false;
        const rolos = (l.rolos || []).map((r) => {
          const faixas = (r.faixas || []).filter((f) => !f.travada);
          const jc = (r.faixas || []).length - faixas.length;
          if (!jc) return r;
          mexeu = true; cortado.faixas += jc;
          for (const f of r.faixas) if (f.travada) for (const pr of f.pecas || []) cortado.pecasTecido.add(Number(pr.id));
          cortado.rolos.push({ rotulo: r.estoque && r.estoque.codigo ? r.estoque.codigo : `${r.n != null ? `rolo ${r.n}` : 'faixas'} de ${num(l.largura_rolo)} m`, faixas: jc, todas: !faixas.length });
          return faixas.length ? { ...r, faixas, usado_m: null, ja_cortadas: jc } : null;
        }).filter(Boolean);
        if (!mexeu) return l;
        const fx = rolos.flatMap((r) => r.faixas || []);
        const est = rolos.filter((r) => r.estoque); const comp = rolos.filter((r) => r.a_comprar);
        const m2 = (v) => Math.round(v * 100) / 100;
        return {
          ...l, rolos, n_rolos_a_cortar: rolos.filter((r) => r.n != null).length || rolos.length, metros: m2(rolos.reduce((n, r) => n + somaFaixas(r), 0)), faixas: fx.length,
          pecas: new Set(fx.flatMap((f) => (f.pecas || []).map((x) => Number(x.id)))).size,
          ponta_m: rolos.every((r) => r.ponta_m != null) ? m2(rolos.reduce((n, r) => n + Number(r.ponta_m), 0)) : l.ponta_m,
          n_rolos_estoque: est.length, metros_estoque: m2(est.reduce((n, r) => n + (r.usado_m != null ? Number(r.usado_m) : somaFaixas(r)), 0)),
          n_rolos_comprar: comp.length, metros_comprar: comp.length === (l.n_rolos_comprar || 0) ? l.metros_comprar : m2(comp.reduce((n, r) => n + (Number(r.metros_rolo) || somaFaixas(r)), 0)),
        };
      }).filter((l) => (l.rolos || []).length);
      return larguras.length ? { ...t, larguras } : null;
    }).filter(Boolean);
    const fora = (d.tecido_fora_do_plano || []).filter((id) => { const c = foraCortada(id); if (c) cortado.fora += 1; return !c; });
    return { d: { ...d, perfis, tecido, tecido_fora_do_plano: fora }, cortado: { ...cortado, pecas_tecido: cortado.pecasTecido.size } };
  }
  /** o documento de corte (`fn`) só com o que falta — salvo quando o PCP pediu para ver tudo, ou não há nada cortado */
  const soOQueFalta = (fn) => () => {
    const d = estado.d;
    if (!temJaCortado(d)) return fn();
    // 15/12/2026 — com as rodadas só do que falta (o plano montado desde a 2026.12.15a) o já cortado NUNCA entra nas rodadas: com
    // "mostrar tudo", ele vem num bloco JÁ CORTADO à parte, no fim do documento (estado.cortadoAParte). Sem rodadas, como antes
    const aParte = !!(estado.mostrarTudo && estado.rodadasNumeradas && porRodadas());
    if (estado.mostrarTudo && !aParte) return fn();
    const f = semOJaCortado(d);
    estado.d = f.d; estado.jaCortado = f.cortado; estado.cortadoAParte = aParte ? d : null;
    try { return fn(); } finally { estado.d = d; estado.jaCortado = null; estado.cortadoAParte = null; }
  };
  /** a nota do já cortado no Corte do tecido / dos perfis (vazia quando o plano não tem nada cortado) */
  function notaDoJaCortado(oQue) {
    const jc = estado.jaCortado;
    const caixa = (marcada) => `<label class="no-print" style="display:inline-flex;gap:6px;align-items:center;margin-left:6px;font-weight:600"><input type="checkbox" id="cx-so-falta"${marcada ? ' checked' : ''}> imprimir só o que falta cortar</label>`;
    if (!jc) return temJaCortado(estado.d) ? `<div class="nt instr no-print"><span class="sinal">JÁ CORTADO</span><div>Mostrando <b>também o que já foi cortado</b> (marcado JÁ CORTADA).${caixa(false)}</div></div>` : '';
    // 15/12/2026 — "mostrar tudo" com as rodadas só do que falta: o já cortado está no bloco do fim, fora das rodadas
    if (estado.cortadoAParte) return `<div class="nt instr no-print"><span class="sinal">JÁ CORTADO</span><div>Mostrando <b>também o que já foi cortado</b> — no bloco <b>JÁ CORTADO</b>, no fim do documento: o que já foi cortado não entra nas rodadas.${caixa(false)}</div></div>`;
    const lista = (nums) => faixasDeNumeros(nums);
    const juntos = (l) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`); // (já escapados)
    const doTecido = jc.rolos.length || jc.fora
      ? `${jc.rolos.length ? `rolo(s) ${juntos(jc.rolos.map((r) => `<b>${esc(r.rotulo)}</b>${r.todas ? '' : ` (${r.faixas} faixa(s))`}`))} — ${jc.faixas} faixa(s), ${jc.pecas_tecido} peça(s)` : ''}${jc.fora ? `${jc.rolos.length ? '; ' : ''}${jc.fora} peça(s) fora do plano de rolos` : ''}` : '';
    const dosPerfis = jc.perfis.length ? jc.perfis.map((x) => `${esc(x.perfil)} <b>barra(s) ${lista(x.nums)}</b>${x.todas ? ' (todas)' : ''}`).join(' · ') : '';
    const texto = oQue === 'tecido'
      ? (doTecido ? `Já cortado — fora desta impressão: ${doTecido}.` : 'Nenhum tecido deste plano foi cortado ainda.')
      : (dosPerfis ? `Já cortado — fora desta impressão: ${dosPerfis}.` : 'Nenhuma barra deste plano foi cortada ainda.');
    return `<div class="nt instr"><span class="sinal">SÓ O QUE FALTA CORTAR</span><div>Esta impressão traz <b>só o que falta cortar</b>. ${texto} ${oQue === 'tecido' ? 'Os rolos e as faixas' : 'As barras'} ficam com os números do plano.${caixa(true)}</div></div>`;
  }
  /** "PP961-1" ou, sem etiqueta, "Item 3 · #2" */
  const idDaPeca = (p) => `<span class="etq">${p && p.etiqueta ? esc(p.etiqueta) : `Item ${p && p.item_seq != null ? p.item_seq : '?'} · #${p && p.numero != null ? p.numero : '?'}`}</span>`;

  // ── a PARTE num quadro com número: "PARTE 3" → 3; outros nomes → a ordem da parte no pedido ──
  function montarQuadros(partes) {
    const nomes = (partes || []).map((p) => p.parte);
    const pelosNomes = nomes.map((n) => { const m = /^parte\s+(\d{1,3})$/i.exec(String(n).trim()); return m ? m[1] : null; });
    const usaONome = pelosNomes.every(Boolean) && new Set(pelosNomes).size === pelosNomes.length;
    estado.quadroPeloNome = usaONome;
    estado.quadro = new Map(nomes.map((n, i) => [n, usaONome ? pelosNomes[i] : String(i + 1)]));
  }
  const temPartes = () => estado.quadro.size > 1;
  /** no pedido por partes o que fica dentro da parte é o CÔMODO; no pedido comum, o ambiente */
  const rotComodo = () => (temPartes() ? 'Cômodo' : 'Ambiente');
  const pb = (parte) => (temPartes() && estado.quadro.has(parte) ? `<i class="pb" title="${esc(parte)}">${esc(estado.quadro.get(parte))}</i>` : '');
  function legendaDasPartes() {
    if (!temPartes()) return '';
    const exemplo = [...estado.quadro.entries()][0];
    const itens = estado.quadroPeloNome
      ? `<span><i class="pb">${esc(exemplo[1])}</i> = ${esc(exemplo[0])} — o número no quadro é a <b>parte</b> do pedido a que a peça pertence</span>`
      : [...estado.quadro.entries()].map(([nome, q]) => `<span><i class="pb">${esc(q)}</i> ${esc(nome)}</span>`).join('');
    return `<div class="legenda"><span class="rot">Parte</span>${itens}</div>`;
  }

  // ── o que já foi impresso deste documento (a montagem, também por parte) ──
  function registroDoDoc(k, parte) {
    const imp = (estado.d && estado.d.impressoes) || {};
    const reg = imp[k];
    if (!reg) return null;
    if (DOC(k).porParte) return (reg.partes || {})[parte || ''] || null;
    return reg;
  }

  // ── bloco de identificação (campos da ISO 7200) ──
  const versaoDoPlano = () => (estado.d && estado.d.emissao && !estado.d.emissao.ao_vivo ? Number(estado.d.emissao.versao) : null);
  const idDoDocumento = (doc) => `PCP-${doc.cod}-${String(estado.pedido).replace(/^PED-/i, '')}${versaoDoPlano() > 1 ? ` v${versaoDoPlano()}` : ''}${doc.porParte && estado.parte ? ` · ${estado.parte}` : ''}`;
  function qrDoDocumento() {
    try {
      if (typeof qrcode !== 'function') return '';
      const u = new URL(window.location.href);
      u.searchParams.set('doc', estado.doc);
      const qr = qrcode(0, 'M');
      qr.addData(u.toString());
      qr.make();
      const n = qr.getModuleCount();
      const celulas = [];
      for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) celulas.push(`<rect x="${c}" y="${r}" width="1" height="1"/>`);
      return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" fill="#000" role="img" aria-label="Código QR: abre este documento atualizado"><title>Abre este documento atualizado</title>${celulas.join('')}</svg>`;
    } catch (e) { return ''; }
  }
  function bloco(opts) {
    const d = estado.d; const doc = DOC(estado.doc); const o = opts || {};
    const reg = registroDoDoc(doc.k, estado.parte);
    const via = !reg || !reg.vezes ? '<dd>ainda não impresso</dd>'
      : reg.vezes === 1 ? '<dd>1ª via</dd>' : `<dd class="reimp">REIMPRESSÃO · ${reg.vezes}ª via</dd>`;
    const etapas = doc.etapa
      ? `<div class="etapas">${ETAPAS.map((e, i) => `${i ? '<span class="seta"></span>' : ''}<span class="e${e.k === doc.k ? ' atual' : ''}"><i>${esc(e.etapa)}</i><span class="rot" data-abrev="${esc(String(e.curto).slice(0, 4))}.">${esc(e.curto)}</span></span>`).join('')}</div>`
      : `<div class="tb-tipo">${esc(doc.tipo)}</div>`;
    return `<header class="tb">
      <div class="tb-logo"><img src="assets/brand/logos/logo-preto.png" alt="Persianas Paraná"></div>
      <div class="tb-titulo">${etapas}<h1>${esc(o.titulo || doc.titulo)}</h1><div class="tb-sub">${esc(o.sub || doc.sub)}</div></div>
      <div class="tb-pedido"><span class="rot">Pedido</span><b>${esc(d.pedido)}</b><span class="cli">${esc(d.cliente || '')}</span><span class="qt">${d.resumo.pecas} peça(s) · ${d.resumo.itens} item(ns)${d.resumo.partes > 1 ? ` · ${d.resumo.partes} partes` : ''}</span></div>
      <div class="tb-qr">${qrDoDocumento()}</div>
      <dl class="tb-campos">
        <div><dt>Documento nº</dt><dd>${esc(idDoDocumento(doc))}</dd></div>
        <div><dt>Emissão</dt><dd>${esc(estado.emissao)}</dd></div>
        <div><dt>Emitido por</dt><dd>${esc(estado.usuario || '—')}</dd></div>
        <div><dt>Via</dt>${via}</div>
        <div><dt>Plano</dt><dd>${d.emissao && !d.emissao.ao_vivo ? `versão ${d.emissao.versao} · ${esc(quando(d.emissao.quando))}` : (d.emissao ? 'de AGORA (não emitido)' : 'não emitido')}</dd></div>
        <div><dt>Data prometida</dt><dd>${esc(dataBR(d.data_cliente) || '—')}</dd></div>
      </dl>
    </header>`;
  }
  /** rodapé de TODA folha impressa: documento · emissão, e "Folha x / y" */
  function cssDaFolha() {
    const doc = DOC(estado.doc);
    const s = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
    const esq = `${idDoDocumento(doc)}  ·  ${doc.titulo}  ·  emissão ${estado.emissao}  ·  Persianas Paraná — PCP`;
    const st = $('#css-folha');
    if (st) {
      st.textContent = `@page { size: A4; margin: 10mm 9mm 13mm 9mm;
        @bottom-left { content: "${s(esq)}"; font: 600 8px Manrope, Arial, sans-serif; color: #4B4B48; }
        @bottom-right { content: "Folha " counter(page) " / " counter(pages); font: 800 9px Manrope, Arial, sans-serif; color: #1D1D1B; } }`;
    }
  }

  // ── avisos (palavra de sinal), instruções numeradas, visto ──
  const atencao = (html) => `<div class="nt atencao"><span class="sinal">ATENÇÃO</span><div>${html}</div></div>`;
  /**
   * Os avisos do pedido. Cada um diz em que documentos IMPRIME (`docs`); o aviso geral (`docs: null`) é de
   * quem planeja: imprime na Visão geral e na Lista de compra e, nos documentos da bancada, fica só na tela.
   */
  function avisos(lista) {
    const l = (lista || []).map((a) => (typeof a === 'string' ? { texto: a, docs: null } : a));
    if (!l.length) return '';
    const geral = estado.doc === 'partes' || estado.doc === 'compra';
    const imprime = (a) => (a.docs ? a.docs.includes(estado.doc) : geral);
    const noPapel = l.filter(imprime); const soNaTela = l.filter((a) => !imprime(a));
    const caixa = (a, classe) => `<div class="nt atencao${classe}"><span class="sinal">ATENÇÃO</span><div>${esc(a.texto)}</div></div>`;
    return noPapel.slice(0, 8).map((a) => caixa(a, '')).join('')
      + (noPapel.length > 8 ? atencao(`… e mais ${noPapel.length - 8} aviso(s) — veja a Visão geral do pedido.`) : '')
      + soNaTela.slice(0, 6).map((a) => caixa(a, ' no-print')).join('')
      + (soNaTela.length > 6 ? `<div class="nt atencao no-print"><span class="sinal">ATENÇÃO</span><div>… e mais ${soNaTela.length - 6} aviso(s) do pedido na Visão geral.</div></div>` : '');
  }
  const comoFazer = (passos) => `<div class="nt instr"><span class="sinal">COMO FAZER</span><ol>${passos.map((p) => `<li>${p}</li>`).join('')}</ol></div>`;
  const visto = (campos) => `<div class="visto">${campos.map((c) => `<div>${esc(c)}</div>`).join('')}</div>`;
  const fim = () => `<div class="fim"><span>PCP — Persianas Paraná · medidas e materiais pelo Núcleo de Produtos</span><span>${esc(idDoDocumento(DOC(estado.doc)))}</span></div>`;
  const kpi = (rot, valor, det) => `<div class="kpi"><div class="rot">${esc(rot)}</div><b>${valor}</b>${det ? `<div class="det">${det}</div>` : ''}</div>`;


  // ── as RODADAS do corte (pedido por partes) ──────────────────────────────────────────────────
  // Rodada = os rolos e as barras que têm peça da parte de prioridade k e ainda não foram cortados nas
  // rodadas anteriores; ao fim dela, a(s) parte(s) que ela "libera" está(ão) toda(s) cortada(s). Só entram as
  // rodadas que têm o que cortar ou liberar; o número mostrado é a sequência delas (1, 2, 3… sem buraco).
  const rodadasDoCorte = () => estado.rodadas || [];
  const porRodadas = () => rodadasDoCorte().length > 0;
  // (15/12/2026) com as rodadas só do que falta, a rodada que não sai no papel (só tinha corte já feito) não tem nº: null
  const nRodada = (n) => { const i = rodadasDoCorte().findIndex((r) => r.n === n); return i >= 0 ? i + 1 : (estado.rodadasNumeradas ? null : n); };
  const emLista = (nomes) => { const l = (nomes || []).map((x) => esc(x)); return l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`; };
  /** "libera a montagem da PARTE 1" — o que a rodada destrava */
  const oQueLibera = (r) => ((r.libera || []).length ? `libera a montagem ${r.libera.length > 1 ? 'das partes' : 'da'} ${emLista(r.libera)}` : `adianta o corte da ${esc(r.parte)}`);
  /** "1, 2, 3" → "1 a 3" (números em sequência viram faixa) */
  function faixasDeNumeros(nums) {
    const u = [...new Set((nums || []).filter((n) => n != null).map(Number))].sort((a, b) => a - b);
    const out = []; let ini = u[0]; let ant = u[0];
    for (let i = 1; i <= u.length; i += 1) {
      if (u[i] === ant + 1) { ant = u[i]; continue; }
      if (ini != null) out.push(ini === ant ? `${ini}` : (ant === ini + 1 ? `${ini} e ${ant}` : `${ini} a ${ant}`));
      ini = u[i]; ant = u[i];
    }
    return out.join(', ');
  }
  // `previa`: só a Visão geral mostra a ordem que está sendo editada (▲▼) e ainda NÃO foi gravada; os documentos
  // e o seletor de parte usam sempre a ordem do plano (a gravada) — senão a Montagem saía numa ordem que não é a do corte
  const partesNaOrdem = (previa = false) => {
    const p = (estado.d && estado.d.partes) || [];
    if (!previa || !estado.ordem) return p;
    return [...p].sort((a, b) => estado.ordem.indexOf(a.parte) - estado.ordem.indexOf(b.parte));
  };
  const sit = (classe, texto) => `<span class="sit${classe ? ` ${classe}` : ''}">${esc(texto)}</span>`;
  /** campo para escrever à mão no papel (o REAL do planejado × consumido) */
  const real = (rotulo, largura) => `<span class="real"><span class="rot">${esc(rotulo)}</span><span class="linha" style="width:${largura || 70}px"></span></span>`;

  // ── o PLANO emitido: a faixa que abre todo documento ─────────────────────────────────────────
  function faixaDoPlano() {
    const d = estado.d; const e = d.emissao;
    if (!e) {
      return `<div class="nt instr no-print"><span class="sinal">PLANO NÃO EMITIDO</span><div>Os documentos mostram o plano calculado <b>agora</b>. A <b>primeira impressão</b> de qualquer documento emite a <b>versão 1</b>: dali em diante a tela e o papel mostram o mesmo plano parado — é o <b>planejado</b>, contra o qual se aponta o consumido.</div></div>`;
    }
    if (e.ao_vivo) {
      return `<div class="nt atencao"><span class="sinal">PLANO DE AGORA</span><div>Você está vendo o plano <b>calculado agora</b>, que <b>não foi emitido</b>. O plano em vigor é a <b>versão ${e.versao}</b>, de ${esc(quando(e.quando))}. Este não é o documento da bancada: para valer, reemita o plano na Visão geral.</div></div>`;
    }
    return e.fila_mudou
      ? atencao(`<b>O PEDIDO MUDOU depois da emissão do plano</b> (versão ${e.versao}, de ${esc(quando(e.quando))}): peça incluída, excluída ou com medida, coleção ou parte alterada. Este documento é o plano <b>emitido</b> — confira com o PCP antes de cortar.`)
      : '';
  }

  // ── VISÃO GERAL — o sincronismo por parte, o plano emitido, a conferência e os documentos ────
  function painelDoPlano() {
    const d = estado.d; const e = d.emissao;
    const botao = (acao, texto, classe) => `<button class="btn${classe ? ` ${classe}` : ''}" data-acao="${acao}" style="padding:5px 12px;font-size:11.5px">${esc(texto)}</button>`;
    const motivo = '<input id="in-motivo" type="text" maxlength="300" placeholder="Motivo da reemissão (obrigatório quando o plano mudou)" style="flex:1;min-width:260px;font-family:inherit;font-size:12px;padding:5px 8px;border:1px solid var(--linha);border-radius:4px">';
    if (!e) {
      return `<div class="painel no-print"><div class="pn-t">Plano de produção</div>
        <div class="pn-c"><b>Ainda não emitido.</b> A primeira impressão emite a versão 1; se preferir, emita agora (os documentos passam a mostrar o plano parado).</div>
        <div class="pn-a">${botao('emitir', 'Emitir o plano agora', 'btn-red')}</div></div>`;
    }
    if (e.ao_vivo && !e.diferencas) {
      return `<div class="painel no-print"><div class="pn-t">Plano de agora × plano emitido</div>
        <div class="pn-c"><b>NÃO DEU PARA COMPARAR AGORA.</b> ${esc(e.nao_comparavel || 'O plano de agora está incompleto.')}</div>
        <div class="pn-a">${botao(e.manter_tecido ? 'ver-so-perfis' : 'ver-agora', 'Tentar de novo')}${botao('ver-emitido', `Voltar ao plano emitido (versão ${e.versao})`)}</div></div>`;
    }
    if (e.ao_vivo) {
      const dif = e.diferencas || { iguais: true, itens: [] };
      // 07/12/2026 — A TRAVA DO CORTE COMEÇADO: o corte do tecido já começou e reemitir mexeria no plano dos rolos
      const trava = !dif.iguais && e.trava_corte ? e.trava_corte : null;
      const avisoTrava = trava
        ? `<div class="nt atencao" style="margin-top:8px"><span class="sinal">ATENÇÃO</span><div>${esc(trava.frase)}${estado.admin ? ' <b>Você é administrador:</b> reemitir mesmo assim muda o papel do que ainda não foi cortado — recolha os documentos da bancada e imprima de novo.' : ''}</div></div>`
        : '';
      const corpo = dif.iguais
        ? `<b>O plano de agora é IGUAL ao emitido</b> (versão ${e.versao}). Nada a reemitir.`
        : `<b>O plano de agora DIFERE do emitido</b> (versão ${e.versao}, de ${esc(quando(e.quando))}):<ul>${dif.itens.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
           Reemitir cria a <b>versão ${e.versao + 1}</b>: os documentos já impressos ficam <b>desatualizados</b> — recolha-os da bancada e imprima de novo.${d.etiquetas && d.etiquetas.vezes ? ' As <b>etiquetas</b> deste pedido já foram impressas: se a ordem do corte mudar, a pilha deixa de seguir as linhas — a Visão geral avisa, e é só reimprimir.' : ''}`;
      const soPerfis = e.manter_tecido
        ? `<div class="nt instr" style="margin-top:8px"><span class="sinal">SÓ OS PERFIS</span><div>Este é o plano de agora com o <b>corte do tecido da versão ${e.versao}, como está</b> (rolos, faixas e peças iguais ao papel da bancada). Só o <b>corte dos perfis</b> é refeito: as barras já cortadas ficam como foram cortadas e o resto segue os rolos do tecido. Reemitir troca só o Corte dos perfis (e as etiquetas do corte dos perfis, se a ordem mudar).</div></div>`
        : '';
      return `<div class="painel no-print"><div class="pn-t">Plano de agora × plano emitido${e.manter_tecido ? ' — só os perfis' : ''}</div>
        <div class="pn-c">${corpo}${soPerfis}${avisoTrava}</div>
        <div class="pn-a">${dif.iguais ? '' : (trava
          ? (estado.admin ? `${motivo}${botao('reemitir-forcado', `Reemitir mesmo assim como versão ${e.versao + 1} (administrador)`, 'btn-red')}` : '')
          : `${motivo}${botao('reemitir', `Reemitir como versão ${e.versao + 1}`, 'btn-red')}`)}${botao('ver-emitido', `Voltar ao plano emitido (versão ${e.versao})`)}</div></div>`;
    }
    const origem = { impressao: 'emitido na 1ª impressão', apontamento: 'emitido no 1º apontamento do consumo', implantacao: 'emitido na implantação (igual ao papel que já estava na bancada)', emissao: 'emitido pelo PCP' }[e.origem] || '';
    return `<div class="painel"><div class="pn-t">Plano de produção</div>
      <div class="pn-c"><b>PLANO EMITIDO — versão ${e.versao}</b> · ${esc(quando(e.quando))}${e.por ? ` · por ${esc(e.por)}` : ''}${origem ? ` · ${origem}` : ''}${e.motivo ? `<br><span class="sec2">Motivo: ${esc(e.motivo)}</span>` : ''}
        <div class="sec2">Os documentos e o planejado × consumido usam este plano, parado. Mudou o pedido, o cadastro ou a ordem das partes? Confira com o plano de agora e reemita.</div>
        ${e.origem === 'implantacao' ? `<div class="nota no-print"><b>Este pedido já tinha documento de produção impresso quando o lote de produção entrou no ar.</b> Por isso o plano em vigor é o do papel: cortes pelo plano do Núcleo, o pedido inteiro, sem rodadas por parte. Para passar o pedido às regras novas (cortes pela Estrutura do PCP, rodadas por parte, separação de materiais), clique em <b>Conferir com o plano de agora</b> e reemita — e recolha os papéis antigos da bancada.</div>` : ''}</div>
      <div class="pn-a no-print">${botao('ver-agora', 'Conferir com o plano de agora')}${botao('ver-so-perfis', 'Replanejar só os perfis (o tecido fica como está)')}</div></div>`;
  }

  // 11/12/2026 — O JÁ CORTADO: deu problema no meio do corte? marque o que já foi cortado; a reemissão mantém e refaz o resto
  // 11/12/2026 — JÁ CORTADO: a BAIXA DO CORTE em separado no TECIDO e nos PERFIS (setores diferentes) — rodadas inteiras e/ou
  // peças (código da etiqueta). Gravar registra a etapa no setor de corte de cada peça (como a bipagem): a montagem da parte
  // libera quando o tecido e os perfis dela têm baixa; na reemissão o que foi cortado fica como está e o plano refaz só o resto.
  function painelJaCortado() {
    const d = estado.d;
    if (!d.emissao) return '';
    const cf = d.corte_feito || null;
    const legado = (d.cortado && d.cortado.marcas) || null;
    const etq = (ids) => (ids || []).map((id) => (estado.porId.get(Number(id)) || {}).etiqueta || `#${id}`).join(' ');
    const t = d.travado;
    const campo = (id, ph, v) => `<input id="${id}" type="text" value="${esc(v)}" placeholder="${esc(ph)}" style="width:100%;font-family:inherit;font-size:12px;padding:5px 8px;border:1px solid var(--linha);border-radius:4px;margin-top:6px">`;
    const botao = (acao, texto, classe) => `<button class="btn${classe ? ` ${classe}` : ''}" data-acao="${acao}" style="padding:5px 12px;font-size:11.5px">${esc(texto)}</button>`;
    const daRodada = new Map(((cf && cf.rodadas) || []).map((r) => [Number(r.n), r]));
    // as rodadas da tela (pedido por partes) ou, no pedido inteiro, as do servidor numa caixa só ("todo o corte")
    const bloco = (coisa, titulo) => {
      const mk = (cf && cf.marcas && cf.marcas[coisa]) || { rodadas: [], pecas: [] };
      const tot = cf && cf.total ? cf.total[coisa] : null;
      const setores = (cf && cf.setores && cf.setores[coisa]) || [];
      const marcada = (n) => mk.rodadas.map(Number).includes(Number(n));
      const conta = (s) => (s ? ` <span class="sec2">${s.com_baixa}/${s.pecas}${s.pecas && s.com_baixa >= s.pecas ? ' ✓' : ''}</span>` : '');
      let rods;
      if (porRodadas()) {
        // 15/12/2026 — TODAS as rodadas com peça, também a que só tem corte já feito (saiu da numeração do papel): a marca dela fica
        // na tela — senão Gravar a desfaria
        const lista = estado.rodadasNumeradas ? (d.rodadas || []) : rodadasDoCorte();
        rods = lista.map((r) => {
          const s = daRodada.get(Number(r.n)) ? daRodada.get(Number(r.n))[coisa] : null;
          if (!s || !s.pecas) return '';
          const nr = nRodada(r.n);
          return `<label style="margin-right:12px;white-space:nowrap;display:inline-block"><input type="checkbox" class="cf-rod" data-coisa="${coisa}" value="${r.n}"${marcada(r.n) ? ' checked' : ''}> ${nr != null ? `Rodada ${nr}` : 'Já cortada'} — ${esc(r.parte)}${conta(s)}</label>`;
        }).join('');
      } else {
        const ns = [...daRodada.values()].filter((r) => r[coisa] && r[coisa].pecas).map((r) => Number(r.n));
        const s = ns.length ? { pecas: tot ? tot.pecas : 0, com_baixa: tot ? tot.com_baixa : 0 } : null;
        rods = ns.length ? `<label style="white-space:nowrap"><input type="checkbox" class="cf-rod" data-coisa="${coisa}" value="${ns.join(',')}"${ns.every(marcada) ? ' checked' : ''}> Todo o corte ${coisa === 'tecido' ? 'do tecido' : 'dos perfis'} do pedido${conta(s)}</label>` : '';
      }
      // 12/12/2026 — a baixa por ROLO (tecido: o rolo inteiro cortado) e por BARRA (perfis: os números do Corte dos perfis)
      const rolosHtml = coisa === 'tecido' && cf && Array.isArray(cf.rolos) && cf.rolos.length
        ? `<div class="sec2" style="margin-top:6px"><b>Rolos cortados</b> (o rolo inteiro — as peças dele têm baixa no tecido):</div><div>${cf.rolos.map((r) => `<label style="margin-right:12px;white-space:nowrap;display:inline-block"><input type="checkbox" class="cf-rolo" value="${esc(r.chave)}"${r.marcado ? ' checked' : ''}> ${r.codigo ? `<b>${esc(r.codigo)}</b> · ` : ''}rolo ${r.n != null ? r.n : '?'}${r.largura_rolo ? ` · ${num(r.largura_rolo)} m` : ''}${porRodadas() && r.rodada != null && nRodada(r.rodada) != null ? ` · rodada ${nRodada(r.rodada)}` : ''} <span class="sec2">${r.com_baixa}/${r.pecas}${r.pecas && r.com_baixa >= r.pecas ? ' ✓' : ''}</span></label>`).join('')}</div>`
        : '';
      const barrasHtml = coisa === 'perfis' && cf && Array.isArray(cf.perfis) && cf.perfis.length
        ? `<div class="sec2" style="margin-top:6px"><b>Barras cortadas</b> de cada perfil — os números do <b>Corte dos perfis</b> desta versão (ex.: 1 a 14, 16). A peça só tem baixa nos perfis quando <b>todas</b> as barras dela, em todos os perfis, estão cortadas.</div>${cf.perfis.map((x) => `<div style="display:flex;gap:8px;align-items:center;margin-top:3px"><span style="min-width:170px;font-size:12px">${esc(x.perfil)} <span class="sec2">(${x.n_barras} barra(s)${x.travadas ? ` · ${x.travadas} já travada(s)` : ''})</span></span><input type="text" class="cf-barras" data-perfil="${esc(x.perfil)}" data-max="${Number(x.numeros ? x.numeros[x.numeros.length - 1] : x.n_barras) || 0}" value="${esc(faixasDeNumeros(x.marcadas || []))}" placeholder="ex.: 1 a 14" style="flex:1;font-family:inherit;font-size:12px;padding:4px 8px;border:1px solid var(--linha);border-radius:4px"></div>`).join('')}`
        : '';
      return `<div style="flex:1;min-width:320px;border:1px solid var(--linha);border-radius:4px;padding:8px 10px">
        <div style="font-weight:800;font-size:12px;letter-spacing:.3px">${esc(titulo)}</div>
        <div class="sec2" style="margin-bottom:4px">${setores.length ? `baixa em: <b>${esc(setores.join(', '))}</b>` : '<b>nenhum setor de corte</b> para isto (Parâmetros → setores de corte)'}${tot ? ` · <b>${tot.com_baixa}</b> de ${tot.pecas} peça(s) com baixa` : ''}</div>
        ${rods || '<div class="sec2">Nenhuma peça deste pedido tem este corte.</div>'}
        ${rolosHtml}${barrasHtml}
        ${campo(`cf-pecas-${coisa}`, `Peças cortadas (fora das rodadas, rolos e barras marcados): PP12-1 PP13-2 …`, etq(mk.pecas))}</div>`;
    };
    return `<div class="painel no-print"><div class="pn-t">Já cortado — dar baixa no corte</div>
      <div class="pn-c">Marque o que <b>já foi cortado</b>, em separado no <b>tecido</b> e nos <b>perfis</b>: rodadas inteiras e/ou as peças (código da etiqueta). <b>Gravar</b> registra a baixa no setor de corte de cada peça (como a bipagem): a montagem da parte <b>libera</b> quando o tecido e os perfis dela têm baixa. Na reemissão, o que foi cortado fica <b>como foi cortado</b> e o plano refaz só o resto (barra e faixa vão inteiras). Desmarcar desfaz só a baixa feita aqui — a bipada no setor fica.
        ${t ? `<div class="sec2" style="margin-top:4px"><b>Neste plano:</b> ${t.barras} barra(s) de perfil e ${t.faixas} faixa(s) de tecido JÁ CORTADAS (${t.pecas} peça(s)) — marcadas “JÁ CORTADA” nos documentos.</div>` : ''}
        ${cf && cf.pendentes ? `<div class="nota"><b>${cf.pendentes} baixa(s) marcada(s) ainda sem registro</b> (peça que entrou depois?) — Gravar acerta.</div>` : ''}
        ${legado ? `<div class="nota"><b>Marcas antigas</b> (antes de separar tecido e perfis)${legado.por ? ` por ${esc(legado.por)}` : ''}: ${(legado.rodadas || []).length} rodada(s) e ${(legado.pecas || []).length} peça(s) — valem para os dois na próxima reemissão e <b>não</b> dão baixa. ${botao('jc-limpar', 'Apagar as marcas antigas')}</div>` : ''}
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">${bloco('tecido', '1 · CORTE DO TECIDO')}${bloco('perfis', '2 · CORTE DOS PERFIS')}</div>
        ${cf && cf.em ? `<div class="sec2" style="margin-top:4px">Última gravação${cf.por ? ` por ${esc(cf.por)}` : ''} em ${esc(new Date(cf.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))} (plano versão ${cf.versao}).</div>` : ''}</div>
      <div class="pn-a">${botao('cf-gravar', 'Gravar a baixa do corte', 'btn-red')}${botao('ver-so-perfis', 'Replanejar só os perfis (o tecido fica como está)')}${botao('ver-agora', 'Conferir com o plano de agora (replanejar o que falta)')}</div></div>`;
  }

  function painelDaConferencia() {
    const c = estado.d.conferencia;
    if (!c || !c.pecas) return '';
    const L = c.linhas || {};
    const fonte = c.fonte === 'estrutura'
      ? 'As medidas de corte dos perfis saem da <b>Estrutura do Produto do PCP</b> (as fórmulas de desconto do cadastro) e cada uma é <b>conferida com o plano de corte do Núcleo de Produtos</b>.'
      : 'As medidas de corte saem do <b>plano de corte do Núcleo de Produtos</b>; a Estrutura do Produto do PCP confere.';
    const tudoIgual = !c.divergencias.length && !c.sem_estrutura.length && !c.estrutura_do_item_difere.length;
    const tipo = { medida: 'MEDIDA DIFERENTE', quantidade: 'QUANTIDADE DIFERENTE', corte_so_nucleo: 'CORTE SÓ NO NÚCLEO (fora deste plano)', so_estrutura: 'Só no PCP', so_nucleo: 'Só no Núcleo', texto: 'Núcleo sem medida (só texto)' };
    const GRAVES = ['medida', 'quantidade', 'corte_so_nucleo'];
    const linhaDiv = (x) => {
      const ex = x.exemplo;
      const nomes = [x.estrutura, x.plano && x.plano !== x.estrutura ? x.plano : null].filter(Boolean);
      return `<tr><td><b>${esc(tipo[x.tipo] || x.tipo)}</b></td><td>${esc(nomes[0] || x.variante || '—')}${nomes[1] ? `<div class="sec2">Núcleo: ${esc(nomes[1])}</div>` : ''}</td><td><b>${esc(x.linha || '')}</b></td>
        <td class="quebra-texto">${x.pcp != null ? esc(x.pcp) : '—'}</td><td class="quebra-texto">${x.nucleo != null ? esc(x.nucleo) : '—'}</td><td class="n forte">${x.delta_cm != null ? `${cm(x.delta_cm)} cm` : '—'}</td><td class="n">${x.pecas}</td>
        <td class="sec2">${ex ? `${esc(ex.peca || '')} (${cm(ex.largura_cm)} × ${cm(ex.altura_cm)})${ex.pcp_cm != null || ex.nucleo_cm != null ? `: PCP ${ex.pcp_cm != null ? cm(ex.pcp_cm) : '—'} · Núcleo ${ex.nucleo_cm != null ? cm(ex.nucleo_cm) : '—'}` : ''}` : ''}</td></tr>`;
    };
    const cabDiv = '<thead><tr><th style="width:112px">O que</th><th style="width:170px">Estrutura do PCP</th><th style="width:120px">Corte</th><th>Pelo PCP</th><th>Pelo Núcleo</th><th class="n" style="width:74px">Diferença</th><th class="n" style="width:48px">Peças</th><th style="width:170px">Exemplo</th></tr></thead>';
    const graves = c.divergencias.filter((x) => GRAVES.includes(x.tipo));
    const leves = c.divergencias.filter((x) => !GRAVES.includes(x.tipo));
    const div = `${graves.length ? `<h2 class="h3">Diferenças que mudam o corte — decidir qual vale</h2>
      <table class="conf">${cabDiv}<tbody>${graves.map(linhaDiv).join('')}</tbody></table>
      <div class="nota">Divergência nunca é resolvida em silêncio: este pedido usa as medidas ${c.fonte === 'estrutura' ? 'da <b>Estrutura do PCP</b>' : 'do <b>Núcleo</b>'} (Parâmetros da produção → fonte dos cortes). Acerte a fórmula na Estrutura do Produto (PCP) ou o padrão de corte no Núcleo, e emita o plano de novo.</div>` : ''}
      ${leves.length ? `<details class="conf-mais"${leves.length <= 6 && !graves.length ? ' open' : ''}><summary>Linhas que só um dos cadastros tem (${leves.length}) — informativo: cordas, lâminas e itens que o outro cadastro não descreve</summary>
      <table class="conf">${cabDiv}<tbody>${leves.map(linhaDiv).join('')}</tbody></table></details>` : ''}`;
    const sem = c.sem_estrutura.length ? `<table><thead><tr><th>Peças sem Estrutura do Produto no PCP (plano do Núcleo)</th><th class="n" style="width:70px">Peças</th><th>O que fazer</th></tr></thead>
      <tbody>${c.sem_estrutura.map((x) => `<tr><td><b>${esc(x.plano || x.variante || '—')}</b> <span class="sec2">${esc(x.variante || '')}</span></td><td class="n forte">${x.pecas}</td><td class="sec2">${x.motivo === 'ambigua' ? `Mais de uma Estrutura diz corresponder a esta variante (${(x.candidatas || []).map((n) => esc(n)).join(', ')}): escolha a Estrutura no item (fila → Ver).` : 'Cadastre a Estrutura do Produto, ou diga na Estrutura a que variante do Núcleo ela corresponde. Enquanto isso os cortes e os materiais saem só pelo Núcleo, sem conferência.'}</td></tr>`).join('')}</tbody></table>` : '';
    // 09/12/2026: QUAIS itens/peças têm a Estrutura do item diferente da venda (plano emitido antes desta versão: só a contagem)
    const dif = c.estrutura_do_item_difere.length ? `<h2 class="h3">Estrutura escolhida no item diferente da que a venda pede</h2>
      <div class="nota">Nestes itens o PCP (ou a seleção automática, na liberação) escolheu uma Estrutura que não corresponde ao que foi vendido: os cortes dos perfis saem pela Estrutura do item, sem conferência com o Núcleo. Se a escolha estiver errada, troque e emita o plano de novo.</div>
      <table class="conf"><thead><tr><th>Escolhida no item</th><th>A venda pede</th><th class="n" style="width:56px">Itens</th><th class="n" style="width:56px">Peças</th><th class="no-print" style="width:210px"></th></tr></thead>
      <tbody>${c.estrutura_do_item_difere.map((x, i) => {
        const itens = Array.isArray(x.itens) ? x.itens : null;
        const venda = x.venda_estrutura ? `<b>${esc(x.venda_estrutura.nome)}</b>` : ((x.venda_candidatas || []).length ? `mais de uma: ${x.venda_candidatas.map(esc).join(', ')}` : 'nenhuma Estrutura cadastrada para esta venda');
        const acao = itens && x.venda_estrutura && estado.podeFila
          ? `<button class="btn" data-acao="estr-venda" data-grupo="${i}" style="padding:4px 10px;font-size:11px">Usar a da venda ${itens.length > 1 ? `nos ${itens.length} itens` : 'no item'}</button>`
          : (itens && !x.venda_estrutura ? '<span class="sec2">escolha no item (Fila → Ver)</span>' : '');
        const lista = itens ? `<tr><td colspan="5"><details${itens.length <= 8 ? ' open' : ''}><summary>Ver os itens e as peças (${itens.length} item(ns), ${x.pecas} peça(s))</summary>
          <table class="conf"><tbody>${itens.map((it) => `<tr><td style="width:70px" class="forte">Item ${esc(it.item_seq != null ? it.item_seq : '?')}</td><td>${esc(it.produto || '')}${it.parte || it.comodo ? `<div class="sec2">${esc([it.parte, it.comodo].filter(Boolean).join(' · '))}</div>` : ''}</td><td class="quebra-texto">${it.pecas.map(esc).join(', ')}</td><td class="no-print" style="width:60px"><a href="index.html?item=${Number(it.item_id)}" target="_blank" rel="noopener" title="Abrir o item na Fila (Estrutura do Produto, peças)">abrir</a></td></tr>`).join('')}</tbody></table></details></td></tr>` : '';
        return `<tr><td><b>${esc(x.estrutura)}</b></td><td>${venda}<div class="sec2">variante ${esc(x.variante || '—')}</div></td><td class="n forte">${itens ? itens.length : '—'}</td><td class="n forte">${x.pecas}</td><td class="no-print">${acao}</td></tr>${lista}`;
      }).join('')}</tbody></table>
      ${c.estrutura_do_item_difere.some((x) => !Array.isArray(x.itens)) ? '<div class="nota no-print">Este é o plano emitido antes da lista por item: clique em <b>Conferir com o plano de agora</b> para ver quais itens e peças.</div>' : ''}` : '';
    return `<h2>Conferência dos cortes — Estrutura do PCP × Núcleo de Produtos</h2>
      <div class="nota">${fonte}</div>
      <div class="kpis">
        ${kpi('Peças com Estrutura do PCP', `${c.com_estrutura}<small> / ${c.pecas}</small>`, `${c.conferidas} conferida(s) com o Núcleo`)}
        ${kpi('Medidas comparadas', L.comparadas || 0, `${L.iguais || 0} igual(is)`)}
        ${kpi('Medidas diferentes', L.diferentes || 0, (L.diferentes || 0) ? `${c.divergentes} peça(s) — ver a tabela` : 'nenhuma')}
        ${kpi('Só num dos cadastros', (L.so_estrutura || 0) + (L.so_nucleo || 0), `${L.so_estrutura || 0} só no PCP · ${L.so_nucleo || 0} só no Núcleo`)}
      </div>
      ${tudoIgual ? `<div class="nt instr"><span class="sinal">CONFERE</span><div>Todas as medidas de corte calculadas pela Estrutura do PCP são <b>iguais</b> às do plano de corte do Núcleo de Produtos.</div></div>` : ''}
      ${div}${sem}${dif}`;
  }

  // ── 15/12/2026 (2026.12.15b) — O PLANEJAMENTO DO LOTE (pedido do cliente: "me indique os próximos tecidos que eu deveria cortar e os
  // próximos perfis para casar mais as peças" e "como ficaria as previsões de conclusão conforme as rodadas são concluídas"). As
  // contas são do servidor (`proximo-corte.js`, `previsao.js` — dado ao vivo, fora do plano emitido); aqui só o desenho.
  const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  /** "qua 16/12" */
  const diaCurto = (isoData) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoData || ''));
    if (!m) return '';
    return `${SEMANA[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()]} ${m[3]}/${m[2]}`;
  };
  const nPecas = (n) => `${n} peça${Number(n) === 1 ? '' : 's'}`;
  const nDiasUteis = (n) => (Number(n) === 1 ? '1 dia útil' : `${n} dias úteis`);
  /** o rolo do item, em palavras: "Rodada 1 · rolo 2 · R-0011 · 3,00 m" */
  const nomeDoRoloDoItem = (it, comRodada = true) => {
    if (it.tipo === 'fora') return `${comRodada && it.rodada != null ? `Rodada ${it.rodada} · ` : ''}peças fora do plano de rolos (cortadas à parte)`;
    return `${comRodada && it.rodada != null ? `Rodada ${it.rodada} · ` : ''}${it.tecido ? `${esc(it.tecido)} · ` : ''}rolo ${it.rolo_n != null ? it.rolo_n : '?'}${it.codigo ? ` · <span class="pc-cod">${esc(it.codigo)}</span>` : (it.a_comprar ? ' · <b>a comprar</b>' : '')}${it.largura_m ? ` · ${num(it.largura_m)} m` : ''}`;
  };
  /** as barras do item, por perfil: "Bandô Vision 34 e 35 · Base Duo 34 e 35" */
  const barrasDoItem = (it) => (it.perfis || []).map((y) => `${esc(y.perfil)} <b>${faixasDeNumeros(y.barras)}</b>`).join(' · ');
  // o nome do grupo como a divisória do Corte dos perfis o imprime ("peças do rolo 2 · R-0011 · 3,00 m"; o do tecido já cortado, sem "peças do")
  const nomeDoGrupoDoItem = (it, comRodada = true) => `${comRodada && it.rodada != null ? `Rodada ${it.rodada} · ` : ''}${it.tipo === 'grupo' && !it.cortado ? `peças do ${esc(it.rotulo)}` : esc(it.rotulo)}`;
  const casaDoItem = (it) => `<span class="pc-casa${it.casa ? '' : ' zero'}">casa ${nPecas(it.casa)}</span>`;
  function quadroDoProximoCorte() {
    const pc = estado.d.proximo_corte;
    if (!pc || !pc.total || !pc.total.pecas) return '';
    const t = pc.total;
    const frente = t.a_frente && t.a_frente.lado
      ? `<b>${t.a_frente.lado === 'tecido' ? 'O tecido está' : 'Os perfis estão'} ${nPecas(t.a_frente.pecas)} à frente ${t.a_frente.lado === 'tecido' ? 'dos perfis' : 'do tecido'}</b>`
      : '<b>Tecido e perfis no mesmo passo</b>';
    const itemTecido = (it) => `${nomeDoRoloDoItem(it)}${it.tipo === 'rolo' ? ` — ${it.faixas} faixa${it.faixas === 1 ? '' : 's'}` : ''} · ${nPecas(it.pecas)} ${casaDoItem(it)}`;
    const itemPerfis = (it) => `${nomeDoGrupoDoItem(it)}: ${barrasDoItem(it)} — ${nPecas(it.pecas)} ${casaDoItem(it)}`;
    // sem item a cortar no papel: "tudo cortado" só quando nenhuma peça falta daquele lado; senão, diz quantas faltam fora do papel
    const porque = (tec) => `(fora do plano de corte, ou o papel já dá ${tec ? 'o rolo como cortado' : 'a barra como cortada'} sem a baixa delas)`;
    const coluna = (titulo, c, desenho, resto, vazio, doc) => {
      const tec = c === pc.tecido;
      const fora = c.sem_papel
        ? (c.agora ? ` E mais <b>${nPecas(c.sem_papel)}</b> por cortar sem ${tec ? 'rolo' : 'barra'} no papel ${porque(tec)} — confira o documento ${doc}.`
          : `Nenhum${tec ? ' rolo' : 'a barra'} a cortar no papel, mas <b>${nPecas(c.sem_papel)}</b> ainda ${c.sem_papel === 1 ? 'está' : 'estão'} com ${tec ? 'o tecido' : 'os perfis'} por cortar ${porque(tec)} — confira o documento ${doc}.`)
        : '';
      return `<div class="pc-col"><div class="pc-t">${titulo}</div>
      ${c.agora ? `<div class="pc-agora"><span class="pc-rot">AGORA</span>${desenho(c.agora)}</div>
        ${(c.seguintes || []).length ? `<div class="pc-dep">Depois, na ordem do papel:</div><ol class="pc-seg">${c.seguintes.map((it) => `<li>${desenho(it)}</li>`).join('')}</ol>` : ''}
        <div class="sec2">${resto}${fora}</div>`
        : `<div class="sec2" style="margin-top:4px">${fora || vazio}</div>`}</div>`;
    };
    const lugarTecido = (x) => `${nomeDoRoloDoItem(x)}: <b>${nPecas(x.pecas)}</b>`;
    const lugarPerfis = (x) => `${nomeDoGrupoDoItem(x)} (${barrasDoItem(x)}): <b>${nPecas(x.pecas)}</b>`;
    const esperando = (e, lado, lugar) => {
      if (!e || !e.pecas) return '';
      const lugares = `${(e.onde || []).map(lugar).join('; ')}${e.mais ? `; e mais ${e.mais} lugar(es)` : ''}`;
      const semLugar = e.sem_lugar ? `${nPecas(e.sem_lugar)} sem item a cortar no papel (fora do plano de corte, ou o papel já as dá como cortadas sem a baixa — confira)` : '';
      return `<li><b>${nPecas(e.pecas)} com ${lado === 'tecido' ? 'os PERFIS' : 'o TECIDO'} cortado${lado === 'tecido' ? 's' : ''} ${e.pecas === 1 ? 'espera' : 'esperam'} ${lado === 'tecido' ? 'o TECIDO' : 'os PERFIS'}</b> — ${lugares ? `o par está em: ${lugares}${semLugar ? `; ${semLugar}` : ''}` : semLugar}.</li>`;
    };
    const esp = `${esperando(pc.esperando && pc.esperando.tecido, 'tecido', lugarTecido)}${esperando(pc.esperando && pc.esperando.perfis, 'perfis', lugarPerfis)}`;
    const conta = (c) => `${c.cortadas}<small> / ${c.precisa}</small>`;
    const linhas = (pc.partes || []).map((p) => `<tr><td class="parte"><div class="onde">${pb(p.parte)}<b>${esc(p.parte)}</b></div></td>
      <td>${p.rodada != null ? `Rodada ${p.rodada}` : (p.ja_cortada && porRodadas() ? 'Já cortada' : '—')}</td><td class="n">${p.pecas}</td>
      <td class="n">${conta(p.tecido)}</td><td class="n">${conta(p.perfis)}</td><td class="n forte">${p.casadas}</td>
      <td class="n">${p.esperando_tecido || '—'}</td><td class="n">${p.esperando_perfis || '—'}</td></tr>`).join('');
    return `<h2>Próximo corte — para casar as peças</h2>
      <div class="pc-res"><span><b>${t.casadas}</b> de ${t.pecas} peças <b>casadas</b> (tecido e perfis cortados — prontas para montar)</span>
        <span>tecido cortado <b>${t.tecido.cortadas}</b> de ${t.tecido.precisa}</span><span>perfis cortados <b>${t.perfis.cortadas}</b> de ${t.perfis.precisa}</span>
        <span>${frente}${t.esperando_tecido || t.esperando_perfis ? ` — ${nPecas(t.esperando_tecido)} esperando o tecido, ${nPecas(t.esperando_perfis)} esperando os perfis` : ''}.</span></div>
      <div class="pc-cols">
        ${coluna('1 · CORTE DO TECIDO — o próximo rolo', pc.tecido, itemTecido, `Faltam ${pc.tecido.restam.rolos} rolo(s) · ${nPecas(pc.tecido.restam.pecas)} com o tecido por cortar.`, 'Todo o tecido deste pedido já foi cortado.', '1 · Corte do tecido')}
        ${coluna(`2 · CORTE DOS PERFIS — ${pc.perfis.agrupado === 'rolo' ? 'as próximas barras, pelos rolos do tecido' : 'as próximas barras, perfil a perfil'}`, pc.perfis, itemPerfis, `Faltam ${pc.perfis.restam.barras} barra(s) · ${nPecas(pc.perfis.restam.pecas)} com perfil por cortar.`, 'Todos os perfis deste pedido já foram cortados.', '2 · Corte dos perfis')}
      </div>
      ${esp ? `<div class="pc-esp"><div class="pc-t">ESPERANDO O PAR</div><ul>${esp}</ul></div>` : ''}
      <table class="pc-tab"><thead><tr><th>Parte</th><th>${porRodadas() ? 'Rodada que libera' : 'Corte'}</th><th class="n">Peças</th><th class="n">Tecido cortado</th><th class="n">Perfis cortados</th><th class="n">Casadas</th><th class="n">Esperando o tecido</th><th class="n">Esperando os perfis</th></tr></thead>
        <tbody>${linhas}</tbody><tfoot><tr><th>Total</th><th></th><th class="n">${t.pecas}</th><th class="n">${conta(t.tecido)}</th><th class="n">${conta(t.perfis)}</th><th class="n">${t.casadas}</th><th class="n">${t.esperando_tecido || '—'}</th><th class="n">${t.esperando_perfis || '—'}</th></tr></tfoot></table>
      <div class="nota"><b>Casada</b> = a peça com o tecido E os perfis cortados (a baixa no setor de corte, pela bipagem ou pelo Já cortado) — é a mesma regra da montagem liberada. O <b>AGORA</b> de cada coluna é o primeiro rolo / as primeiras barras que faltam <b>na ordem do papel</b> (a mesma das etiquetas); <b>casa N</b> = as peças que ficam prontas para montar quando aquele item é cortado, porque o outro lado delas já está cortado.</div>`;
  }
  function quadroDaPrevisao() {
    const pv = estado.d.previsao;
    if (!pv || !(pv.linhas || []).length) return '';
    // 15/12/2026 (2ª parte) — em cada célula, QUANTAS peças ainda faltam naquela etapa (as contagens do servidor, as mesmas do
    // Sincronismo por parte): por rodada; sem rodadas, o corte é o do pedido inteiro e o depois, o da parte
    const fz = estado.d.falta || null;
    const faltaDaLinha = (l) => {
      if (!fz) return {};
      if (pv.modo === 'pedido') {
        const p = (fz.partes || []).find((x) => x.parte === (l.partes || [])[0]);
        return { ...(p ? p.falta : {}), tecido: (fz.total.falta || {}).tecido, perfis: (fz.total.falta || {}).perfis };
      }
      const r = (fz.rodadas || []).find((x) => x.chave === l.chave);
      return r ? r.falta : {};
    };
    const faltam = (n) => (Number(n) > 0 ? `<div class="pv-n">faltam ${Number(n)}</div>` : '');
    const celula = (c, n) => {
      if (!c) return '<td class="c sec2">—</td>';
      if (c.feito) return `<td class="pv-f">feito${c.data ? ` ${esc(diaCurto(c.data))}` : ''}</td>`;
      if (c.sem_ritmo) return `<td class="pv-s">sem ritmo${faltam(n)}</td>`;
      return `<td class="pv-d">${esc(diaCurto(c.data))}${faltam(n)}</td>`;
    };
    const depois = pv.fluxo && pv.fluxo.depois ? pv.fluxo.depois : [];
    const linhas = pv.linhas.map((l) => {
      const e = l.entrega;
      const sit = !e ? '<td class="c sec2">—</td>'
        : (e.situacao === 'atrasa' ? `<td class="pv-a"><b>ATRASA ${nDiasUteis(e.dias)}</b></td>`
          : (e.situacao === 'no_prazo' ? `<td class="pv-ok">no prazo${e.dias ? ` <span class="sec2">(folga de ${nDiasUteis(e.dias)})</span>` : ''}</td>` : '<td class="sec2">sem previsão</td>'));
      const fl = faltaDaLinha(l);
      return `<tr><td class="forte">${esc(l.rotulo)}</td><td>${(l.partes || []).length ? `<div class="onde">${l.partes.map((x) => pb(x)).join('')}<span>${emLista(l.partes)}</span></div>` : '<span class="sec2">nenhuma parte fecha</span>'}</td>
        ${celula(l.tecido, fl.tecido)}${celula(l.perfis, fl.perfis)}${(l.setores || []).map((s) => (s.nao_passa ? '<td class="c sec2">—</td>' : celula(s, fl[`s${s.id}`]))).join('')}${celula(l.pronta)}${sit}</tr>`;
    }).join('');
    // o ritmo de cada setor (capacidade cadastrada › mediana da bipagem); os sem ritmo numa frase só, com o que fazer
    const comRitmo = (pv.ritmos || []).filter((r) => r.pecas_dia).map((r) => `${esc(r.setor)} <b>${num(r.pecas_dia, Number.isInteger(Number(r.pecas_dia)) ? 0 : 1)} peças/dia</b> (${r.origem === 'cadastro' ? 'capacidade cadastrada' : `mediana de ${nDiasUteis(r.dias)} com bipagem, ${esc(dataBR(r.de))} a ${esc(dataBR(r.ate))}`})`);
    const semRitmo = (pv.ritmos || []).filter((r) => !r.pecas_dia).map((r) => r.setor); // (emLista escapa)
    const ritmos = [comRitmo.join(' · '), semRitmo.length ? `<b>sem ritmo</b>: ${emLista(semRitmo)} — cadastre a capacidade do setor (peças por dia útil) em PCP → Planejamento de carga; sem ela, vale a mediana da bipagem dos últimos 10 dias úteis com movimento no setor` : ''].filter(Boolean).join('. ');
    return `<h2>Previsão de conclusão — rodada a rodada</h2>
      <table class="pv"><thead><tr><th>${pv.modo === 'pedido' ? 'Parte' : 'Rodada'}</th><th>Libera</th><th>Tecido cortado</th><th>Perfis cortados</th>${depois.map((s) => `<th>${esc(s.nome)}</th>`).join('')}<th>Parte pronta</th><th>${pv.entrega ? `Entrega prometida (${esc(diaCurto(pv.entrega))})` : 'Entrega prometida'}</th></tr></thead>
        <tbody>${linhas}</tbody></table>
      <div class="nota"><b>Ritmo usado:</b> ${ritmos || '—'}.</div>
      <div class="nota"><b>Como a conta é feita:</b> em dias úteis (${(pv.dias_uteis || []).map((x) => SEMANA[x]).join(', ')}), a partir de hoje (${esc(diaCurto(pv.hoje))}); cada setor faz o que falta na ordem das rodadas — as partes já cortadas primeiro —, o tecido e os perfis ao mesmo tempo, e a montagem de uma parte só começa com o corte dela concluído. Supõe o setor só neste pedido, sem os outros pedidos da fila; feriados não são descontados (contam como dia útil). "feito" = a data real (o dia em que a última peça daquela etapa foi concluída). ${pv.entrega ? `Entrega prometida ${pv.entrega_origem === 'pedido' ? 'do pedido' : 'dos itens'}: <b>${esc(dataBR(pv.entrega))}</b>.` : 'O pedido não tem data de entrega prometida.'}${pv.fluxo && pv.fluxo.suposto ? ` <b>O roteiro das Estruturas deste pedido só tem os setores de corte:</b> a previsão supõe as peças passando por ${emLista(depois.map((s) => s.nome))} (os setores da fábrica que não são de corte) — cadastre o roteiro em PCP → Estrutura do Produto.` : ''}</div>`;
  }

  function docPartes() {
    const d = estado.d;
    // as colunas: só os setores por onde as peças DESTE pedido passam (o servidor diz — `no_pedido`); a fábrica
    // com células tem setores que um pedido de rolô nunca usa, e com todos a tabela não cabe na folha
    const todosOsSetores = d.setores || [];
    const setores = todosOsSetores.filter((s) => s.no_pedido !== false);
    const foraDoPedido = todosOsSetores.filter((s) => s.no_pedido === false).map((s) => s.nome);
    const partes = partesNaOrdem(true);
    const prog = (feitas, total, emCurso) => `<div class="pg"><span class="v">${feitas}<small> / ${total}</small></span><div class="trilho"><span style="width:${pct(feitas, total)}%"></span></div></div>${emCurso > 0 ? `<div class="sec2">+ ${emCurso} em curso</div>` : ''}`;
    const iniciou = (a) => a.embaladas > 0 || a.setores.some((s) => s.iniciadas > 0);
    const situacao = (a) => {
      if (a.na_expedicao) return `${sit('expedicao', 'Na expedição')}`;
      if (a.pronta) return `${sit('pronta', 'Pronta')}<div class="sec2">avisar a expedição</div>`;
      const corte = a.pode_montar === true ? '<div class="sec2">corte concluído</div>' : (a.cortadas != null ? `<div class="sec2">cortadas ${a.cortadas}</div>` : '');
      if (a.pode_montar === true && !a.setores.some((s) => s.iniciadas > 0 && s.concluidas < s.iniciadas) && a.embaladas === 0) return `${sit('pronta', 'Liberada p/ montar')}`;
      if (iniciou(a)) return `${sit('andando', 'Em produção')}${corte}`;
      return `${sit('', a.pode_montar === false ? 'Aguarda o corte' : 'Aguardando')}`;
    };
    const editavel = temPartes();
    // 15/12/2026 (2ª parte) — O QUE FALTA de cada parte e do pedido (as contagens do servidor, `falta`: as MESMAS etapas da previsão —
    // cortar o tecido, cortar os perfis e cada setor de depois do corte, no caminho de cada peça até a Embalagem)
    const fz = d.falta || null;
    const etapasDaFalta = (fz && fz.etapas) || [];
    const nomeDaEtapa = (e) => (e.tipo === 'corte' ? (e.coisa === 'tecido' ? 'cortar o tecido' : 'cortar os perfis') : (e.embalagem ? `embalar (${e.setor})` : e.setor));
    const faltaDe = (c) => etapasDaFalta.filter((e) => c && (Number(c.falta[e.chave]) || 0) > 0).map((e) => ({ n: Number(c.falta[e.chave]), nome: nomeDaEtapa(e) }));
    const colunaFalta = (parte) => {
      const c = fz ? (fz.partes || []).find((x) => x.parte === parte) : null;
      const ls = faltaDe(c);
      const botao = window.PCPEmbalagem ? window.PCPEmbalagem.botaoDaParte(parte) : '';
      return `<td class="oq-falta">${!fz ? '<span class="sec2">—</span>' : (ls.length ? ls.map((x) => `<div class="ft"><b>${x.n}</b> ${esc(x.nome)}</div>`).join('') : '<span class="sec2">nada — tudo embalado</span>')}${botao}</td>`;
    };
    const faltaDoPedido = () => {
      if (!fz || !fz.total || !fz.total.pecas) return '';
      const ls = faltaDe(fz.total);
      return `<div class="ft-tot"><span class="ft-tot-t">O QUE FALTA NO PEDIDO</span> <span class="sec2">(${fz.total.pecas} peças)</span> ${ls.length ? ls.map((x) => `<span class="ft-i">${esc(x.nome)} <b>${x.n}</b></span>`).join('<span class="sec2"> · </span>') : '<b>nada — todas as peças embaladas</b>'}</div>`;
    };
    // 15/12/2026 (2ª parte) — o ROTEIRO DE PRODUÇÃO das Estruturas deste pedido que a bipagem não consegue seguir até a Embalagem
    // (dependência circular, setor que não existe, sem a Embalagem): aviso de cadastro — o que fazer e onde
    const avisoDoRoteiro = () => {
      const rp = d.roteiro_producao;
      if (!rp || !((rp.estruturas || []).length || (rp.linhas || []).length)) return '';
      const emb = rp.embalagem ? rp.embalagem.setor : 'Embalagem';
      // as Estruturas com o MESMO problema e a mesma sugestão numa linha só
      const grupos = new Map();
      for (const e of rp.estruturas || []) {
        const k = `${(e.problemas || []).map((x) => x.texto).join('|')}#${e.sugestao || ''}`;
        if (!grupos.has(k)) grupos.set(k, { problemas: e.problemas || [], sugestao: e.sugestao, estruturas: [] });
        grupos.get(k).estruturas.push(e);
      }
      const est = [...grupos.values()].map((g) => `<li>${g.estruturas.map((e) => `<b>${esc(e.nome)}</b> (${nPecas(e.pecas)})`).join(', ')}: ${g.problemas.map((x) => esc(x.texto)).join('; ')}.${g.sugestao ? `<div><b>Como deixar:</b> ${esc(g.sugestao)}.</div>` : ''}</li>`).join('');
      const lin = (rp.linhas || []).map((l) => `<li>linha <b>${esc(l.linha)}</b> (caminho: ${esc((l.nomes || []).join(' → '))}) — ${nPecas(l.pecas)}: ${l.problemas.map((x) => esc(x.texto)).join('; ')}. <span class="sec2">Acertar em PCP → Planejado × consumido → Parâmetros → "Peças sem Estrutura do Produto".</span></li>`).join('');
      const soltas = (rp.estruturas || []).filter((e) => !e.ligadas).length;
      const nota = soltas ? `<div class="sec2">${soltas === (rp.estruturas || []).length ? 'Os itens deste pedido ainda não estão ligados a essas Estruturas' : `${soltas} dessas Estruturas ainda não estão ligadas aos itens`} (a peça usa a Estrutura pela variante do Núcleo): hoje a bipagem aceita qualquer setor nessas peças — o roteiro passa a valer quando a Estrutura for escolhida no item.</div>` : '';
      return `<div class="nt atencao no-print" id="aviso-roteiro"><span class="sinal">ROTEIRO</span><div><b>ROTEIRO DE PRODUÇÃO A ACERTAR (cadastro).</b> O roteiro cadastrado não deixa a bipagem seguir até a <b>${esc(emb)}</b>:<ul class="rt-l">${est}${lin}</ul>${nota}
        <div><b>O que fazer:</b> PCP → Estrutura do Produto → <b>Roteiro</b>: Corte Tecido RL e Corte Perfil <b>sem depender um do outro</b>; Montagem depende dos dois; Fechamento da Montagem; Embalagem do Fechamento. Enquanto o roteiro não for acertado, use <b>Dar baixa da embalagem</b> (Sincronismo por parte, abaixo): ela fecha as etapas sem a bipagem.</div></div></div>`;
    };
    const linha = (p, i) => {
      const a = p.andamento;
      const nComodos = p.comodos.filter((c) => c.comodo).length;
      const c = p.corte || {};
      // 15/12/2026 — a parte com o corte TODO já feito não está em rodada nenhuma (cortada_na_rodada null): "Já cortada"
      const nr = p.cortada_na_rodada != null ? nRodada(p.cortada_na_rodada) : null;
      const corte = temPartes() && porRodadas()
        ? (nr != null ? `<td><b>Rodada ${nr}</b><div class="sec2">${c.rolos || 0} rolo(s) · ${c.barras || 0} barra(s)${c.fora_do_plano ? ` · ${c.fora_do_plano} fora do plano` : ''}</div></td>`
          : '<td><b>Já cortada</b><div class="sec2">tecido e perfis cortados — fora das rodadas</div></td>') : '';
      const ordem = temPartes() ? `<td class="c"><span class="forte">${i + 1}ª</span>${editavel ? `<div class="no-print" style="white-space:nowrap;margin-top:2px"><button class="mini" data-acao="ordem-subir" data-parte="${esc(p.parte)}" title="Entregar antes"${i === 0 ? ' disabled' : ''}>▲</button><button class="mini" data-acao="ordem-descer" data-parte="${esc(p.parte)}" title="Entregar depois"${i === partes.length - 1 ? ' disabled' : ''}>▼</button></div>` : ''}</td>` : '';
      return `<tr>
        ${ordem}
        <td class="parte"><div class="onde">${pb(p.parte)}<b>${esc(p.parte)}</b></div>${nComodos ? `<div class="sec2">${nComodos} ${rotComodo().toLowerCase()}(s)</div>` : ''}</td>
        <td class="n forte">${p.pecas}</td>
        ${corte}
        ${setores.map((s) => { const x = a.setores.find((y) => y.setor_id === s.id) || {}; return `<td>${prog(x.concluidas || 0, p.pecas, (x.iniciadas || 0) - (x.concluidas || 0))}</td>`; }).join('')}
        <td>${prog(a.embaladas, p.pecas, 0)}</td>
        <td>${prog(a.guardadas, p.pecas, 0)}</td>
        ${colunaFalta(p.parte)}
        <td>${situacao(a)}</td></tr>`;
    };
    const imp = d.impressoes || {};
    const impressao = (k) => {
      const reg = imp[k];
      if (!reg || !reg.vezes) return '<span class="sec2">ainda não impresso</span>';
      const ps = DOC(k).porParte ? Object.keys(reg.partes || {}).filter(Boolean) : [];
      return `<b>impresso ${reg.vezes}×</b> · última em ${esc(quando(reg.ultima))}${reg.por ? ` · ${esc(reg.por)}` : ''}${ps.length ? `<br><span class="sec2">partes já impressas: ${ps.map((x) => esc(x)).join(', ')}</span>` : ''}`;
    };
    const paraQuem = { separacao: 'Almoxarifado', tecido: 'Mesa de corte do tecido', perfis: 'Serra dos perfis', montagem: 'Bancada de montagem · embalagem', entrega: 'Expedição · instalação', consumo: 'PCP · encarregados', compra: 'Compras · almoxarifado' };
    const oQue = {
      separacao: `O que desce para a produção${porRodadas() ? ', rodada a rodada' : ''}: os rolos de tecido, as barras de perfil e os componentes da montagem. O material de instalação não desce.`,
      tecido: porRodadas() ? 'O tecido em rodadas: os rolos que liberam a 1ª parte, depois os da 2ª… Dentro da rodada, uma largura de rolo por vez.' : 'O tecido do pedido inteiro: largura de rolo → rolo → faixa → peças.',
      perfis: porRodadas() ? 'Os perfis em rodadas, junto com o tecido: as barras que liberam a 1ª parte, depois as da 2ª…' : 'Os perfis do pedido inteiro: perfil → barra → cortes.',
      montagem: temPartes() ? 'Parte a parte, na ordem de entrega: cômodo → peça, com as medidas para conferir e os componentes da parte.' : 'Ambiente a ambiente, peça a peça, com as medidas e os componentes do pedido.',
      entrega: temPartes() ? 'Por parte: o romaneio (de quem é cada peça, cômodo a cômodo) e o material de instalação, separado só quando a parte sai.' : 'O romaneio do pedido e o material de instalação, separado só quando o pedido sai.',
      consumo: 'O que o plano previa × o que foi gasto de verdade: rolo a rolo, perfil a perfil, componente a componente — com o motivo do desvio.',
      compra: 'O que o pedido consome: tecido em rolos, perfis em barras, componentes.',
    };
    // as ETIQUETAS: saem na ordem das linhas do documento que cada setor segue; aqui, em que sequência cada
    // setor já imprimiu e se essa ordem ainda é a do plano (reemitir o plano pode mudar a ordem do corte)
    const etq = d.etiquetas || null;
    const linkEtiquetas = `index.html?etiquetas=${encodeURIComponent(estado.pedido)}`;
    // 08/12/2026 — dá para imprimir só uma parte (ou um rolo, um ambiente, uma peça): cada setor diz quantas peças do
    // pedido já têm etiqueta, e o atalho de cada parte abre a aba Etiquetas já filtrada nela
    const etiquetasPorParte = temPartes() && (d.partes || []).length
      ? `<div class="no-print sec2" style="margin-top:3px">Imprimir só uma parte: ${(d.partes || []).map((p) => `<a href="${linkEtiquetas}&parte=${encodeURIComponent(p.parte)}" target="_blank" rel="noopener">${esc(p.parte)}</a>`).join(' · ')}</div>`
      : '';
    const impressaoDasEtiquetas = () => {
      if (!etq || !etq.vezes) return `<span class="sec2">ainda não impressas</span>${etiquetasPorParte}`;
      const setoresEtq = (etq.setores || []).map((x) => `${esc(x.setor)}: ${x.nome ? esc(x.nome.toLowerCase()) : 'ordem dos itens'}${x.versao != null ? ` (plano v${x.versao})` : ''}${x.pecas_total != null ? ` · ${x.completas ? 'todas as' : `${x.pecas_impressas} de`} ${x.pecas_total} peça(s)` : ''}${x.em_dia === false ? ' — <b>FORA DA ORDEM do plano</b>' : ''}`);
      return `<b>impressas ${etq.vezes}×</b>${etq.parciais ? ` (${etq.parciais} delas só de uma parte)` : ''} · última em ${esc(quando(etq.ultima))}${etq.por ? ` · ${esc(etq.por)}` : ''}${setoresEtq.length ? `<br><span class="sec2">${setoresEtq.join('<br>')}</span>` : ''}${etiquetasPorParte}`;
    };
    const foraDeOrdem = etq && etq.desatualizadas ? (etq.setores || []).filter((x) => x.em_dia === false) : [];
    const avisoDasEtiquetas = foraDeOrdem.length
      ? atencao(`<b>ETIQUETAS FORA DA ORDEM DO PLANO.</b> As etiquetas de ${foraDeOrdem.map((x) => `<b>${esc(x.setor)}</b>${x.versao != null ? ` (impressas na ordem da versão ${x.versao})` : ''}`).join(', ')} foram impressas numa sequência que <b>não é mais a deste plano</b> — a ordem do corte mudou depois. Reimprima as etiquetas (PCP → Etiquetas) antes de entregar os documentos à bancada, ou avise que a pilha não segue mais as linhas.`)
      : '';
    const t = d.tecido || [];
    const pp = d.por_partes || { ativo: temPartes(), automatico: temPartes(), forcado: null };
    const escolha = pp.forcado == null ? 'auto' : (pp.forcado ? 'sim' : 'nao');
    const se = d.sequencia_escolha || { do_pedido: null, da_fabrica: 'partes' };
    const nomeSeq = (v) => (v === 'pedido' ? 'pedido inteiro, uma largura / um perfil por vez' : 'por rodadas de parte');
    // só de tela: o PCP confirma (ou corrige) como o pedido é produzido
    const chaves = `<div class="nt instr no-print"><span class="sinal">COMO PRODUZIR</span><div>
        <div>Este pedido está sendo tratado como <b>${pp.ativo ? `instalado por partes (${d.resumo.partes})` : 'um pedido só'}</b> — ${pp.forcado == null ? 'decisão automática' : 'definido aqui pelo PCP'}.
        <select id="sel-por-partes" class="sel">
          <option value="auto"${escolha === 'auto' ? ' selected' : ''}>Automático (${pp.automatico ? 'por partes' : 'pedido inteiro'})</option>
          <option value="sim"${escolha === 'sim' ? ' selected' : ''}>Por partes</option>
          <option value="nao"${escolha === 'nao' ? ' selected' : ''}>Pedido inteiro</option>
        </select></div>
        ${pp.ativo ? `<div style="margin-top:4px">Sequência do corte: <b>${nomeSeq(d.sequencia)}</b>
        <select id="sel-sequencia" class="sel">
          <option value=""${se.do_pedido == null ? ' selected' : ''}>Padrão da fábrica (${nomeSeq(se.da_fabrica)})</option>
          <option value="partes"${se.do_pedido === 'partes' ? ' selected' : ''}>Por rodadas de parte — fecha cada parte o quanto antes</option>
          <option value="pedido"${se.do_pedido === 'pedido' ? ' selected' : ''}>Pedido inteiro — menos trocas de rolo, as partes só fecham no fim do corte</option>
        </select></div>` : ''}
        <div class="sec2" style="margin-top:3px">Por partes (automático): dois grupos ou mais no pedido e o cômodo escrito na maioria das peças. Vale para os documentos, para o andamento e para a expedição. O consumo de tecido e de barras é o MESMO nas duas sequências — só a ordem do corte muda.</div>
      </div></div>`;
    const unica = d.partes.length === 1 ? d.partes[0].andamento : null;
    const a0 = (d.partes[0] && d.partes[0].andamento) || {};
    const cortadasTotal = d.partes.every((p) => p.andamento.cortadas != null) ? d.partes.reduce((n, p) => n + p.andamento.cortadas, 0) : null;
    // a regra "peça cortada", em palavras: o que cada setor de corte corta e o que vale sem roteiro cadastrado
    const oQueCorta = (a0.corte && a0.corte.o_que) || [];
    const quemCorta = (tipo) => oQueCorta.filter((x) => x.corta === tipo).map((x) => x.setor);
    const frasesDoCorte = [
      quemCorta('tecido').length ? `o <b>tecido</b> em ${emLista(quemCorta('tecido'))}` : '',
      quemCorta('perfis').length ? `os <b>perfis</b> em ${emLista(quemCorta('perfis'))}` : '',
      quemCorta('tudo').length ? `${emLista(quemCorta('tudo'))} ${quemCorta('tudo').length > 1 ? 'cortam' : 'corta'} o que a peça levar` : '',
    ].filter(Boolean);
    const semRoteiro = d.partes.reduce((n, p) => n + ((p.andamento.corte && p.andamento.corte.sem_roteiro) || 0), 0);
    const origemDoCorte = { parametro: 'setores escolhidos nos Parâmetros da produção', cadastro: 'setores marcados "imprime ordem de corte" no cadastro', nome: 'setores de nome "Corte…" — escolha os setores certos nos Parâmetros da produção' };
    const regraDoCorte = a0.corte && a0.corte.pelo
      ? `Peça <b>cortada</b> = o que ela tem para cortar com a etapa concluída na bipagem: ${frasesDoCorte.length ? frasesDoCorte.join(' · ') : `em <b>${emLista(a0.corte.setores)}</b>`} (${origemDoCorte[a0.corte.pelo]}).${semRoteiro ? ` ${semRoteiro === d.pecas.length ? 'As peças deste pedido não têm' : `${semRoteiro} peça(s) não têm`} roteiro cadastrado na Estrutura do Produto: basta <b>um</b> setor de corte para o tecido e <b>um</b> para os perfis.` : ''}`
      : 'Nenhum setor da fábrica está identificado como de <b>corte</b>: escolha os setores de corte nos Parâmetros da produção para o quadro dizer quando a montagem de cada parte está liberada.';
    const ordemSuja = !!estado.ordem;
    const rodadas = porRodadas() ? `<h2>Rodadas do corte — o que cortar para liberar cada parte</h2>
      <table><thead><tr><th class="c" style="width:62px">Rodada</th><th>Tecido — rolos (por largura)</th><th>Perfis — barras</th><th style="width:210px">Ao fim da rodada</th></tr></thead>
      <tbody>${rodadasDoCorte().map((r, i) => `<tr><td class="c forte">${i + 1}</td>
        <td>${(r.tecido || []).map((x) => `<b>${num(x.largura_rolo)} m</b>: ${x.rolos.length ? `rolo(s) ${faixasDeNumeros(x.rolos)}` : `${x.faixas} faixa(s)`} <span class="sec2">(${num(x.metros)} m${d.tecido.length > 1 ? ` · ${esc(x.colecao || '')}` : ''})</span>`).join('<br>') || '<span class="sec2">—</span>'}${r.fora_do_plano ? `<br><span class="sec2">+ ${r.fora_do_plano} peça(s) fora do plano</span>` : ''}</td>
        <td>${(r.perfis || []).map((x) => `${esc(x.perfil)}: <b>${x.barras.length}</b> <span class="sec2">(barra ${faixasDeNumeros(x.barras)})</span>`).join('<br>') || '<span class="sec2">—</span>'}</td>
        <td>${(r.libera || []).length ? `<div class="onde">${r.libera.map((x) => pb(x)).join('')}<span><b>${emLista(r.libera)}</b> toda cortada — montar</span></div>` : '<span class="sec2">nenhuma parte fecha nesta rodada</span>'}</td></tr>`).join('')}</tbody></table>
      <div class="nota">Um rolo (ou uma barra) entra na rodada da <b>primeira</b> parte que tem peça nele; as peças das outras partes que estão no mesmo rolo já saem cortadas. O plano de corte e o consumo são os do pedido inteiro — a rodada só diz <b>por onde começar</b>.</div>` : '';
    return `${bloco()}
      ${faixaDoPlano()}
      ${avisos(d.avisos)}
      ${avisoDasEtiquetas}
      <div class="kpis">
        ${kpi('Peças', d.resumo.pecas, `${d.resumo.itens} item(ns)${temPartes() ? ` · ${d.resumo.partes} parte(s)` : ''}`)}
        ${cortadasTotal != null ? kpi('Cortadas', `${cortadasTotal}<small> / ${d.resumo.pecas}</small>`, `${pct(cortadasTotal, d.resumo.pecas)}% do pedido`) : kpi('Na expedição (gaveta)', `${d.resumo.guardadas}<small> / ${d.resumo.pecas}</small>`, `${pct(d.resumo.guardadas, d.resumo.pecas)}% do pedido`)}
        ${kpi('Embaladas', `${d.resumo.embaladas}<small> / ${d.resumo.pecas}</small>`, `${pct(d.resumo.embaladas, d.resumo.pecas)}% do pedido`)}
        ${temPartes()
    ? kpi('Partes prontas', `${d.resumo.partes_prontas}<small> / ${d.resumo.partes}</small>`, 'pronta = todas as peças embaladas')
    : kpi('Situação do pedido', unica && unica.na_expedicao ? 'Na expedição' : (unica && unica.pronta ? 'Pronto' : (unica && iniciou(unica) ? 'Em produção' : 'Aguardando')), 'pronto = todas as peças embaladas')}
      </div>
      ${quadroDoProximoCorte()}
      ${painelDoPlano()}${painelJaCortado()}
      ${chaves}
      ${avisoDoRoteiro()}
      <h2>${temPartes() ? 'Sincronismo por parte — na ordem de entrega' : 'Andamento do pedido'}</h2>
      ${faltaDoPedido()}
      <table class="andamento${setores.length > 6 ? ' muitos' : ''}">
        <thead><tr>${temPartes() ? '<th class="c c-ent">Entrega</th>' : ''}<th>${temPartes() ? 'Parte' : 'Pedido'}</th><th class="n">Peças</th>${temPartes() && porRodadas() ? '<th>Corte da parte</th>' : ''}${setores.map((s) => `<th>${esc(s.nome)}</th>`).join('')}<th>Embaladas</th><th>Na expedição</th><th class="c-falta">O que falta</th><th class="c-sit">Situação</th></tr></thead>
        <tbody>${partes.map(linha).join('')}</tbody>
      </table>
      ${window.PCPEmbalagem ? window.PCPEmbalagem.painel() : ''}
      ${temPartes() ? `<div class="no-print" style="margin:6px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        ${ordemSuja ? '<button class="btn btn-red" data-acao="ordem-gravar" style="padding:5px 12px;font-size:11.5px">Gravar a nova ordem de entrega</button><button class="btn" data-acao="ordem-cancelar" style="padding:5px 12px;font-size:11.5px">Cancelar</button>' : ''}
        ${d.info && d.info.ordem_partes && !ordemSuja ? '<button class="btn" data-acao="ordem-natural" style="padding:5px 12px;font-size:11.5px">Voltar à ordem natural das partes</button>' : ''}
        <span class="dica">A ordem de entrega (▲ ▼) é a prioridade das partes: o corte segue por rodadas nessa ordem e a montagem fecha uma parte de cada vez.</span></div>` : ''}
      ${foraDoPedido.length ? `<div class="nota" id="setores-fora">Não aparecem os setores por onde as peças deste pedido não passam: <b>${emLista(foraDoPedido)}</b>. A coluna volta assim que uma peça do pedido for bipada no setor.</div>` : ''}
      <div class="nota"><b>O que falta</b> = as peças que ainda não passaram por aquela etapa do caminho delas até a Embalagem (o mesmo caminho da previsão de conclusão); <b>embalar</b> = a baixa da peça (a coluna Embaladas — a bipagem no fim da Embalagem ou a baixa da embalagem dada aqui). ${regraDoCorte} ${temPartes() ? 'A montagem de uma parte só começa com <b>todo o tecido e todos os perfis dela cortados</b>. A parte fica <b>pronta</b> quando a última peça recebe a baixa da embalagem — é a hora de avisar a expedição para agendar a entrega daquela parte.' : 'O pedido fica <b>pronto</b> quando a última peça recebe a baixa da embalagem — é a hora de avisar a expedição.'}</div>
      ${rodadas}
      ${quadroDaPrevisao()}
      ${painelDaConferencia()}
      <h2>Documentos do lote de produção</h2>
      <table class="docs">
        <thead><tr><th class="c" style="width:46px">Etapa</th><th style="width:132px">Documento</th><th>O que traz</th><th style="width:140px">Para quem</th><th style="width:170px">Impressão</th><th class="no-print" style="width:70px"></th></tr></thead>
        <tbody>${['separacao', 'tecido', 'perfis', 'montagem', 'entrega', 'consumo', 'compra'].map((k) => { const x = DOC(k); return `<tr>
          <td class="c forte">${x.etapa || '—'}</td><td><b>${esc(x.aba)}</b></td><td>${esc(oQue[k])}</td><td>${esc(paraQuem[k])}</td><td class="st">${impressao(k)}</td>
          <td class="no-print c"><button class="btn" style="padding:4px 10px;font-size:11px" data-doc="${k}">Abrir</button></td></tr>`; }).join('')}
          <tr id="linha-etiquetas"><td class="c forte">—</td><td><b>Etiquetas</b></td><td>Uma etiqueta por peça, impressa <b>na mesma ordem das linhas</b> do documento que o setor segue: corte do tecido (rolo → faixa → peça), montagem (parte → cômodo → peça). A bancada pega a próxima etiqueta da pilha a cada peça.</td><td>PCP · todos os setores</td><td class="st">${impressaoDasEtiquetas()}</td>
          <td class="no-print c"><a class="btn" style="padding:4px 10px;font-size:11px" href="${linkEtiquetas}" target="_blank" rel="noopener">Abrir</a></td></tr></tbody>
      </table>
      ${t.length ? `<h2>Tecido do pedido</h2>
      <table><thead><tr><th>Coleção</th><th>Cor</th><th class="n">Largura do rolo</th><th class="n">Metros no plano</th><th class="n">Rolos</th><th class="n">Peças</th></tr></thead>
      <tbody>${t.map((x) => x.larguras.map((l) => `<tr><td><b>${esc(x.colecao)}</b></td><td>${esc(x.cor || '—')}</td><td class="n forte">${num(l.largura_rolo)} m</td><td class="n">${num(l.metros)} m</td><td class="n forte">${l.n_rolos != null ? `${l.n_rolos} × ${num(l.metros_rolo, 0)} m` : '—'}</td><td class="n">${l.pecas}</td></tr>`).join('')).join('')}</tbody></table>` : ''}
      ${perfisDoLote()}
      ${fim()}`;
  }
  /** (revisão de 14/12) a ordem que o perfil deixou ao voltar ao encaixe de menor perda (`limites.deixou`, do servidor) */
  const FORA_DA_ORDEM = { ordem_dos_rolos: 'fora da ordem dos rolos do tecido', sequencia: 'fora da sequência dos outros perfis', ordem_de_medida: 'fora da ordem de medida dos outros perfis', ordem_para_a_serra: 'fora da ordem para a serra' };
  // 12/12/2026 — o resumo do lote, por PERFIL: as barras, a sobra mínima que valeu (a do perfil, quando ele tem a sua), a perda (a
  // ponta, a serra e os retalhos) e o teto dos Parâmetros — e se o perfil saiu da arrumação do plano pela perda
  function perfisDoLote() {
    const d = estado.d;
    if (!(d.perfis || []).length) return '';
    const geral = Number((d.folgas || {}).sobra_minima_perfil_cm) || 0;
    // (revisão de 14/12) com barras JÁ CORTADAS o teto vale para as barras A CORTAR (as cortadas não mudam): a situação é a delas —
    // a perda dessas barras sai ao lado da do perfil inteiro, senão a coluna passava do teto com a situação "dentro do teto"
    const nasACortar = (x, l) => !!(x.barras_travadas && l && l.teto != null);
    const situacao = (x, l) => {
      if (!l || l.teto == null) return '<span class="sec2">sem teto</span>';
      // (todas as barras do perfil já cortadas: o teto não tem o que decidir)
      if (nasACortar(x, l) && !l.barras_a_cortar) return '<span class="sec2">todas as barras já cortadas</span>';
      const dasACortar = nasACortar(x, l) ? `<div class="sec2">nas ${l.barras_a_cortar} barra(s) a cortar</div>` : '';
      if (l.acima_do_teto) return `<b>ACIMA DO TETO</b>${dasACortar}${l.arrumacao === 'menor_perda' ? '<div class="sec2">no encaixe de menor perda</div>' : ''}`;
      if (l.arrumacao === 'menor_perda') return `<b>encaixe de menor perda</b>${dasACortar}<div class="sec2">${l.guia_refeita ? 'a sequência segue este encaixe' : (FORA_DA_ORDEM[l.deixou] || 'em vez do encaixe do plano')}</div>`;
      return `dentro do teto${dasACortar}`;
    };
    const linhas = d.perfis.map((x) => {
      const k = contaDoPerfil(x); const l = x.limites || null;
      const sobra = l && l.sobra_minima_origem === 'perfil' ? `<b>${cm(l.sobra_minima_cm)} cm</b><div class="sec2">do perfil</div>` : (geral > 0 ? `${cm(geral)} cm` : '<span class="sec2">—</span>');
      const perda = `${num(k.perda)} m<div class="sec2">${pctBR(perdaPct(k))}%${nasACortar(x, l) ? (l.barras_a_cortar ? ` · nas ${l.barras_a_cortar} barra(s) a cortar: <b>${pctBR(l.perda)}%</b>` : ' · todas já cortadas') : ''}</div>`;
      return `<tr><td><b>${esc(x.perfil)}</b>${x.barras_travadas ? `<div class="sec2">${x.barras_travadas} barra(s) já cortada(s)</div>` : ''}</td><td class="n forte">${x.n_barras} × ${num(x.barra_m)} m</td><td class="n">${sobra}</td><td class="n">${perda}</td><td class="n">${l && l.teto != null ? `${tetoBR(l.teto)}%` : '—'}</td><td>${situacao(x, l)}</td></tr>`;
    }).join('');
    return `<h2>Perfis do pedido — sobra mínima e perda</h2>
      <table><thead><tr><th>Perfil</th><th class="n">Barras</th><th class="n">Sobra mínima</th><th class="n">Perda</th><th class="n">Teto da perda</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table>
      <div class="nota">Perda = a ponta da barra, a serra e os retalhos (o que <b>não volta ao estoque</b>), sobre o comprimento das barras. ${d.perfis.some((x) => nasACortar(x, x.limites)) ? 'Com barras já cortadas, o teto vale para as barras <b>a cortar</b> (as cortadas não mudam). ' : ''}A sobra mínima e o teto de cada perfil ficam em PCP → Planejado × consumido → Parâmetros → Perfis.</div>`;
  }

  // ── o que é comum aos documentos de corte ────────────────────────────────────────────────────
  const larguraDe = (x) => (estado.d.tecido || []).flatMap((t) => t.larguras.map((l) => ({ t, l }))).find(({ t, l }) => t.colecao === x.colecao && (t.cor || '') === (x.cor || '') && Number(l.largura_rolo) === Number(x.largura_rolo)) || null;
  const perfilDe = (nome) => (estado.d.perfis || []).find((x) => x.perfil === nome) || null;
  const cabDaRodada = (r, i, total, direita, quebra) => `<div class="sec rd${quebra ? ' quebra' : ''}"><span class="g">RODADA ${i + 1}<small> de ${total}</small></span><span class="d">${oQueLibera(r)}</span><span class="dir">${direita}</span></div>`;
  /** a linha que fecha a rodada: é o sinal para a montagem (e ela só vale com o tecido E os perfis cortados) */
  const fimDaRodada = (r, feito) => {
    const outro = feito === 'tecido' ? 'os perfis' : 'o tecido';
    const libera = (r.libera || []).length
      ? `Com ${outro} da rodada ${nRodada(r.n)} também cortado${feito === 'tecido' ? 's' : ''}, a montagem ${r.libera.length > 1 ? 'das partes' : 'da'} <b>${emLista(r.libera)}</b> pode começar — avise a bancada.`
      : 'Nenhuma parte fecha nesta rodada: siga para a próxima.';
    return `<div class="fim-rd"><span class="cx"></span><div><b>FIM DA RODADA ${nRodada(r.n)} — ${feito === 'tecido' ? 'tecido cortado' : 'perfis cortados'}.</b> ${libera}</div><div class="quando">${real('Data e hora', 96)}${real('Visto', 70)}</div></div>`;
  };

  /**
   * 15/12/2026 — a rodada SEM corte NESTE documento (com as rodadas só do que falta, toda rodada sai nos dois documentos de corte,
   * com o mesmo nº — "a rodada 4 não está aparecendo"): ela tem o que cortar só no outro documento (ou só libera a montagem)
   */
  const rodadaSemCorte = (r, oQue) => {
    const noOutro = oQue === 'tecido' ? ((r.perfis || []).length ? 'os perfis (documento 2 · Corte dos perfis)' : '') : ((r.tecido || []).length || r.fora_do_plano > 0 ? 'o tecido (documento 1 · Corte do tecido)' : '');
    return `<div class="nt instr"><span class="sinal">SEM ${oQue === 'tecido' ? 'TECIDO' : 'PERFIL'}</span><div>Nesta rodada não há ${oQue === 'tecido' ? 'tecido' : 'perfil'} a cortar${noOutro ? ` — ela tem só ${noOutro}` : ''}. As rodadas têm o mesmo número nos dois documentos de corte.</div></div>`;
  };
  /** as rodadas que não têm corte NESTE documento: o tecido (ou o perfil) dessas partes já saiu nas rodadas anteriores */
  const notaDasRodadasSem = (todas, comCorte, oQue) => {
    const sem = todas.filter((r) => !comCorte.includes(r));
    if (!sem.length) return '';
    const nomes = sem.map((r) => `rodada ${nRodada(r.n)} (${(r.libera || []).length ? r.libera.join(', ') : r.parte})`);
    return `<div class="nt instr"><span class="sinal">SEM CORTE</span><div>${nomes.length > 1 ? 'Nas rodadas' : 'Na'} <b>${emLista(nomes)}</b> não há ${oQue === 'tecido' ? 'tecido a cortar' : 'perfil a cortar'}: ${oQue === 'tecido' ? 'o tecido' : 'os perfis'} dessas partes já ${oQue === 'tecido' ? 'saiu nos rolos' : 'saíram nas barras'} das rodadas anteriores. Elas ficam liberadas para a montagem quando ${oQue === 'tecido' ? 'os perfis' : 'o tecido'} da rodada estiver${oQue === 'tecido' ? 'em' : ''} cortado${oQue === 'tecido' ? 's' : ''}.</div></div>`;
  };

  // ── S · SEPARAÇÃO DE MATERIAIS — o que desce para a produção ─────────────────────────────────
  function docSeparacao() {
    const d = estado.d;
    const cx = '<td class="c"><span class="cx"></span></td>';
    const larguras = d.tecido.flatMap((t) => t.larguras.map((l) => ({ t, l })));
    const linhaTecido = (x, l, rolos, metros) => `<tr><td><b>${esc(x.colecao || '—')}</b>${x.cor ? ` · ${esc(x.cor)}` : ''}</td><td class="n forte">${num(x.largura_rolo)} m</td>
      <td>${rolos && rolos.length ? `rolo(s) <b>${faixasDeNumeros(rolos)}</b>${l && l.n_rolos != null ? ` <span class="sec2">de ${l.n_rolos}</span>` : ''}` : '<span class="sec2">sem numeração de rolo</span>'}</td>
      <td class="n forte">${rolos && rolos.length && l && l.metros_rolo ? `${rolos.length} rolo(s) de ${num(l.metros_rolo, 0)} m` : `${num(metros)} m`}</td><td class="n">${num(metros)} m</td>${cx}</tr>`;
    const tabTecido = (linhas) => (linhas.length ? `<table><thead><tr><th>Tecido — coleção · cor</th><th class="n" style="width:100px">Largura do rolo</th><th style="width:170px">Rolos do plano de corte</th><th class="n" style="width:130px">Levar</th><th class="n" style="width:96px">O plano usa</th><th class="c" style="width:62px">Separado</th></tr></thead><tbody>${linhas.join('')}</tbody></table>` : '');
    const linhaPerfil = (x, barras, daRodada) => `<tr><td><b>${esc(x.perfil)}</b>${x.cor && !/—/.test(x.perfil) ? ` <span class="sec2">${esc(x.cor)}</span>` : ''}${deDoPerfil(daRodada || x) ? `<div class="sec2">${deDoPerfil(daRodada || x)}</div>` : ''}</td><td class="n">${num(x.barra_m)} m</td><td>barra(s) <b>${faixasDeNumeros(barras)}</b> <span class="sec2">de ${x.n_barras}</span></td><td class="n forte">${barras.length} barra(s)</td>${cx}</tr>`;
    const tabPerfis = (linhas) => (linhas.length ? `<table><thead><tr><th>Perfil / tubo</th><th class="n" style="width:90px">Barra</th><th style="width:230px">Barras do plano de corte</th><th class="n" style="width:110px">Levar</th><th class="c" style="width:62px">Separado</th></tr></thead><tbody>${linhas.join('')}</tbody></table>` : '');
    const tabComponentes = (parte, lista) => (lista.length ? `<h2>${parte ? `Componentes da ${esc(parte)} — para a caixa da parte` : 'Componentes da montagem'}${parte && temPartes() ? ` &nbsp;${pb(parte)}` : ''}</h2>
      <table><thead><tr><th>Componente</th><th class="n" style="width:90px">Quantidade</th><th style="width:44px">Un.</th><th style="width:200px">Observação</th><th class="c" style="width:62px">Separado</th></tr></thead>
      <tbody>${lista.map((m) => `<tr><td><b>${esc(m.nome)}</b>${m.sku ? ` <span class="etq" style="font-weight:500">${esc(m.sku)}</span>` : ''}</td><td class="n forte">${qtd(m.qtd)}</td><td>${esc(m.un || '')}</td><td class="sec2">${esc(m.obs || '')}${m.origem === 'nucleo' ? `${m.obs ? ' · ' : ''}pela receita do Núcleo` : ''}</td>${cx}</tr>`).join('')}</tbody></table>` : '');
    const rodadas = rodadasDoCorte();
    const grande = d.resumo.pecas > 40;
    let corpo;
    if (rodadas.length) {
      // 15/12/2026 — as partes com o corte TODO já feito não estão em rodada nenhuma: o bloco delas vem antes (só os componentes)
      const jaCortadas = estado.rodadasNumeradas ? d.partes.filter((pt) => pt.cortada_na_rodada == null && (!estado.parte || pt.parte === estado.parte)) : [];
      const blocoJaCortadas = jaCortadas.length ? `<div class="sec rd"><span class="g">JÁ CORTADAS</span><span class="d">o tecido e os perfis ${jaCortadas.length > 1 ? 'destas partes' : 'desta parte'} já foram cortados</span><span class="dir">${jaCortadas.length} parte(s)</span></div>
          <div class="nota">Nada a cortar: ${emLista(jaCortadas.map((pt) => pt.parte))} ${jaCortadas.length > 1 ? 'não entram' : 'não entra'} nas rodadas do corte. Separe só os componentes da montagem.</div>
          ${jaCortadas.map((pt) => tabComponentes(pt.parte, (pt.separacao && pt.separacao.producao) || [])).join('')}
          <div class="visto-rd">${real('Separado por', 150)}${real('Data', 80)}${real('Recebido na produção por', 150)}${real('Visto', 70)}</div>` : '';
      // a rodada da parte escolhida = a que LIBERA a parte (é quando a montagem dela precisa dos componentes)
      const alvo = estado.parte ? (jaCortadas.length ? [] : rodadas.filter((r) => (r.libera || []).includes(estado.parte) || (!rodadas.some((y) => (y.libera || []).includes(estado.parte)) && r.parte === estado.parte))) : rodadas;
      corpo = blocoJaCortadas + (alvo.map((r, i) => {
        const tec = (r.tecido || []).map((x) => { const a = larguraDe(x); return linhaTecido(x, a ? a.l : null, x.rolos, x.metros); });
        const per = (r.perfis || []).map((x) => { const pf = perfilDe(x.perfil); return pf ? linhaPerfil(pf, x.barras, 'de' in x ? x : null) : ''; }).filter(Boolean);
        const partes = (r.libera || []).filter((n) => !estado.parte || n === estado.parte).map((n) => d.partes.find((y) => y.parte === n)).filter(Boolean);
        const nRolos = (r.tecido || []).reduce((n, x) => n + x.rolos.length, 0);
        const nBarras = (r.perfis || []).reduce((n, x) => n + x.barras.length, 0);
        return `${cabDaRodada(r, rodadas.indexOf(r), rodadas.length, `${nRolos ? `${nRolos} rolo(s) · ` : ''}${nBarras} barra(s)`, i > 0 && grande)}
          ${tec.length ? `<h2>Tecido — para a mesa de corte</h2>${tabTecido(tec)}` : ''}
          ${r.fora_do_plano ? `<div class="nota">+ o tecido de ${r.fora_do_plano} peça(s) fora do plano de corte desta parte (lista no fim do documento).</div>` : ''}
          ${per.length ? `<h2>Perfis e tubos — para a serra</h2>${tabPerfis(per)}` : ''}
          ${partes.map((pt) => tabComponentes(pt.parte, (pt.separacao && pt.separacao.producao) || [])).join('')}
          ${!tec.length && !per.length ? '<div class="nota">Nada a cortar nesta rodada: o tecido e os perfis desta parte já saíram cortados nas rodadas anteriores. Separe só os componentes.</div>' : ''}
          <div class="visto-rd">${real('Separado por', 150)}${real('Data', 80)}${real('Recebido na produção por', 150)}${real('Visto', 70)}</div>`;
      }).join('') || (blocoJaCortadas ? '' : atencao('Nenhuma rodada com este nome de parte neste pedido.')));
    } else {
      const tec = larguras.map(({ t, l }) => linhaTecido({ colecao: t.colecao, cor: t.cor, largura_rolo: l.largura_rolo }, l, l.rolo_a_rolo ? l.rolos.map((r) => r.n) : [], l.metros));
      const per = d.perfis.map((x) => linhaPerfil(x, x.barras.map((b) => b.n)));
      const partes = d.partes.filter((pt) => !estado.parte || pt.parte === estado.parte);
      corpo = `<div class="sec"><span class="g">${temPartes() ? 'PEDIDO INTEIRO' : 'MATERIAIS DO PEDIDO'}</span><span class="d">o corte segue o pedido inteiro, uma largura de rolo e um perfil por vez</span></div>
        ${tec.length ? `<h2>Tecido — para a mesa de corte</h2>${tabTecido(tec)}` : ''}
        ${per.length ? `<h2>Perfis e tubos — para a serra</h2>${tabPerfis(per)}` : ''}
        ${temPartes() ? partes.map((pt) => tabComponentes(pt.parte, (pt.separacao && pt.separacao.producao) || [])).join('') : tabComponentes(null, (d.separacao && d.separacao.producao) || [])}
        <div class="visto-rd">${real('Separado por', 150)}${real('Data', 80)}${real('Recebido na produção por', 150)}${real('Visto', 70)}</div>`;
    }
    const fora = (d.compra.tecido_fora_do_plano || []).length ? `<h2>Tecido das peças fora do plano de corte — cortar à parte</h2>
      <table><thead><tr><th>Coleção · cor</th><th class="n">Largura do rolo</th><th class="n">Metros</th><th class="n">Peças</th><th class="c" style="width:62px">Separado</th></tr></thead>
      <tbody>${d.compra.tecido_fora_do_plano.map((t) => `<tr><td><b>${esc(t.colecao || '—')}</b>${t.cor ? ` · ${esc(t.cor)}` : ''}</td><td class="n">${t.largura_rolo ? `${num(t.largura_rolo)} m` : '—'}</td><td class="n forte">${num(t.metros)} m</td><td class="n">${t.pecas}</td>${cx}</tr>`).join('')}</tbody></table>` : '';
    const totRolos = larguras.every(({ l }) => l.n_rolos != null) ? larguras.reduce((n, { l }) => n + l.n_rolos, 0) : null;
    const totMetros = larguras.reduce((n, { l }) => n + l.metros, 0);
    const prod = (d.separacao && d.separacao.producao) || []; const inst = (d.separacao && d.separacao.instalacao) || [];
    const soma = (l) => l.reduce((n, m) => n + (Number(m.qtd) || 0), 0);
    const vazio = !d.tecido.length && !d.perfis.length && !prod.length;
    return `${bloco(estado.parte ? { sub: `${estado.parte} · o que desce para a produção` } : null)}
      ${faixaDoPlano()}
      ${avisos(d.avisos)}
      <div class="kpis">
        ${kpi('Tecido', totRolos != null ? `${totRolos}<small> rolo(s)</small>` : `${num(totMetros)}<small> m</small>`, `${num(totMetros)} m no plano de corte`)}
        ${kpi('Perfis e tubos', `${d.perfis.reduce((n, x) => n + x.n_barras, 0)}<small> barra(s)</small>`, `${d.perfis.length} perfil(is)`)}
        ${kpi('Componentes da montagem', `${qtd(soma(prod))}<small> un</small>`, `${prod.length} item(ns) diferentes`)}
        ${kpi('Fica no almoxarifado', `${qtd(soma(inst))}<small> un</small>`, `${inst.length} item(ns) de instalação`)}
      </div>
      ${vazio ? atencao('Nada a separar: o Núcleo de Produtos não respondeu o plano de corte e as peças não têm Estrutura do Produto no PCP.') : comoFazer([
    rodadas.length ? '<b>Desça o material rodada a rodada</b>, na ordem: a rodada 1 primeiro — é ela que libera a primeira parte para a montagem.' : '<b>Desça o material</b> do pedido: tecido para a mesa de corte, barras para a serra.',
    '<b>Tecido:</b> os rolos da largura indicada. <b>Perfis:</b> as barras de cada perfil. Marque “separado” ao conferir.',
    temPartes() ? '<b>Componentes:</b> uma caixa por <b>parte</b>, identificada com o número da parte (o número no quadro) — é a caixa que a bancada usa para montar aquela parte.' : '<b>Componentes:</b> numa caixa identificada com o pedido — é a caixa da bancada de montagem.',
    `<b>Material de instalação</b> (${inst.length ? inst.slice(0, 3).map((m) => esc(m.nome)).join(', ') + (inst.length > 3 ? '…' : '') : 'garras, parafusos, buchas'}) <b>não desce</b>: fica no almoxarifado e só é separado quando ${temPartes() ? 'a parte' : 'o pedido'} sai para instalar — documento <b>4 · Entrega e instalação</b>.`,
  ])}
      ${legendaDasPartes()}
      ${corpo}
      ${fora}
      ${fim()}`;
  }

  // ── 1 · CORTE DO TECIDO ──────────────────────────────────────────────────────────────────────
  /** hachura a 45° de um retângulo, num traço só (um <pattern> do SVG deixava o PDF do pedido com 3,5 MB) */
  function hachura(x, y, w, h) {
    const passo = 5; const f1 = (v) => (Math.round(v * 10) / 10);
    let d = '';
    for (let c = passo; c < w + h; c += passo) {
      const x1 = c <= h ? x : x + c - h; const y1 = c <= h ? y + h - c : y;
      const x2 = c <= w ? x + c : x + w; const y2 = c <= w ? y + h : y + h - (c - w);
      d += `M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}`;
    }
    return d ? `<path d="${d}" stroke="#B9B9B4" stroke-width="0.9" fill="none"/>` : '';
  }
  /**
   * O rolo desenhado como o cortador o vê na mesa: o ROLO à esquerda, o tecido puxado para a direita. A horizontal
   * é o COMPRIMENTO do rolo (onde fica a ALTURA de corte da peça); a vertical é a LARGURA do rolo (onde fica a
   * LARGURA de corte). As faixas na ordem, em escala no comprimento; dentro da faixa, as peças lado a lado.
   */
  function desenhoDoRolo(l, r) {
    const X0 = 56; const W = 704; const topo = 15; const H = 78; const pe = 26;
    const usado = r.faixas.reduce((s, f) => s + f.comprimento_m, 0);
    // 07/12/2026 — ROLO FÍSICO: o desenho é do tamanho DESTE rolo (o do estoque tem os seus metros); a ponta que
    // não se aproveita é a mesma da margem (o rolo do cadastro − os metros úteis)
    const doCadastro = Number(l.metros_rolo) || 0;
    const doRolo = Number(r.metros_rolo) || doCadastro;
    const pontaInutil = Number(l.metros_uteis) > 0 && Number(l.metros_uteis) < doCadastro ? doCadastro - Number(l.metros_uteis) : 0;
    const util = pontaInutil > 0 && pontaInutil < doRolo ? doRolo - pontaInutil : doRolo;
    const total = Math.max(doRolo, usado) || 1;
    const sx = W / total;
    const larguraCm = Number(l.largura_rolo) * 100 || 1;
    const f2 = (v) => (Math.round(v * 100) / 100);
    // ESQUADRO DA LARGURA (Núcleo v14.105): as duas laterais do rolo que se cortam para esquadrejar — metade de cada
    // lado no desenho, nunca mais fina que 4 px e com 1 px de respiro antes das peças (em escala, 2 cm num rolo de
    // 2,20 m dariam 0,7 px e se confundiriam com a borda da faixa). Na faixa marcada "sem esquadro" a peça ocupa a
    // largura do rolo: ali não há tira lateral.
    const esqCm = Number(l.esquadro_largura_cm) || 0;
    const lateral = esqCm > 0 ? Math.max(4, (esqCm / 2 / larguraCm) * H) : 0;
    const out = [];
    // o rolo, e a largura dele (a vertical do desenho)
    out.push(`<rect x="5" y="${topo - 3}" width="19" height="${H + 6}" rx="9" fill="#E9E9E4" stroke="#1D1D1B" stroke-width="1.1"/><text transform="translate(18 ${topo + H / 2}) rotate(-90)" text-anchor="middle" class="dz-e">ROLO</text>`);
    out.push(`<path d="M41 ${topo}V${topo + H}M38 ${topo + 5}L41 ${topo}L44 ${topo + 5}M38 ${topo + H - 5}L41 ${topo + H}L44 ${topo + H - 5}" stroke="#1D1D1B" stroke-width="0.9" fill="none"/><text transform="translate(36 ${topo + H / 2}) rotate(-90)" text-anchor="middle" class="dz-e">LARGURA ${num(l.largura_rolo)} m</text>`);
    let x = X0;
    for (const f of r.faixas) {
      const w = f.comprimento_m * sx;
      // o fundo hachurado é o que sobra da faixa (lateral do rolo e fim da faixa)
      out.push(`<rect x="${f2(x)}" y="${topo}" width="${f2(w)}" height="${H}" fill="#fff" stroke="none"/>${hachura(x, topo, w, H)}`);
      const lat = f.sem_esquadro_largura ? 0 : lateral;
      const respiro = lat > 0 ? 1 : 0;
      // com as tiras, as peças ficam em escala na LARGURA ÚTIL (é nela que o Núcleo as encaixou): a tira desenhada
      // mais grossa que a escala não espreme a última peça nem esconde a sobra da faixa (revisão de 30/11)
      const escala = lat > 0 ? (H - 2 * (lat + respiro)) / Math.max(1, larguraCm - esqCm) : H / larguraCm;
      let y = topo + lat + respiro;
      for (const ref of f.pecas) {
        const p = peca(ref.id); const t = p ? p.tecido : null;
        const reservado = Number(t ? t.reservado_cm : ref.reservado_cm) || 0;
        const aoLongo = t ? (t.deitada ? t.corte_largura_cm : t.corte_altura_cm) : ref.corte_altura_cm;
        const h = Math.max(0, Math.min(topo + H - lat - respiro - y, reservado * escala));
        const wp = aoLongo ? Math.min(w, (Number(aoLongo) / 100) * sx) : w;
        if (h <= 0) continue;
        out.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(wp)}" height="${f2(h)}" fill="#F6F1E1" stroke="#1D1D1B" stroke-width="0.8"/>`);
        // dentro da peça: L (largura de corte) × A (altura de corte); sem espaço, só a largura
        const lc = t && t.corte_largura_cm != null ? cm(t.corte_largura_cm) : ''; const ac = t && t.corte_altura_cm != null ? cm(t.corte_altura_cm) : '';
        const longo = lc && ac ? `L ${lc} × A ${ac}` : ''; const curto = lc ? `L ${lc}` : '';
        const rot = h < 11 ? '' : (longo && wp >= longo.length * 5.3 + 6 ? longo : (curto && wp >= curto.length * 5.6 + 4 ? curto : ''));
        if (rot) out.push(`<text x="${f2(x + wp / 2)}" y="${f2(y + h / 2 + 3.4)}" text-anchor="middle" class="dz-p">${rot}</text>`);
        y += h;
      }
      // as tiras LATERAIS do esquadro da largura (em cima e embaixo, a faixa inteira)
      if (lat > 0) out.push(`<rect x="${f2(x)}" y="${topo}" width="${f2(w)}" height="${f2(lat)}" fill="#2B2B27" stroke="none"/><rect x="${f2(x)}" y="${f2(topo + H - lat)}" width="${f2(w)}" height="${f2(lat)}" fill="#2B2B27" stroke="none"/>`);
      // a MARGEM no fim da faixa (corte entre mantas e, no tecido com faixas, o que se perde para bater as faixas)
      const margem = f.corte_m != null ? Math.max(0, f.comprimento_m - f.corte_m) : 0;
      if (margem > 0) { const wm = Math.max(2, margem * sx); out.push(`<rect x="${f2(x + w - wm)}" y="${topo}" width="${f2(wm)}" height="${H}" fill="#8E8E89" stroke="none"/>`); }
      out.push(`<rect x="${f2(x)}" y="${topo}" width="${f2(w)}" height="${H}" fill="none" stroke="#1D1D1B" stroke-width="1.1"/>`);
      const curtoF = String(f.n); const medioF = `${f.n} · ${num(f.comprimento_m)} m`; const longoF = `Faixa ${f.n} · puxar ${num(f.comprimento_m)} m`;
      const rotF = w >= longoF.length * 5.7 + 4 ? longoF : (w >= medioF.length * 5.9 + 4 ? medioF : (w >= curtoF.length * 6.2 + 2 ? curtoF : ''));
      if (rotF) out.push(`<text x="${f2(x + w / 2)}" y="${topo - 4}" text-anchor="middle" class="dz-f">${rotF}</text>`);
      x += w;
    }
    // o que sobra no rolo (volta ao estoque) e a PONTA que não se aproveita
    const fimUtil = X0 + Math.max(util, usado) * sx;
    if (fimUtil - x > 1) {
      out.push(`<rect x="${f2(x)}" y="${topo}" width="${f2(fimUtil - x)}" height="${H}" fill="#fff" stroke="#8E8E89" stroke-width="1" stroke-dasharray="4 3"/>`);
      if (fimUtil - x >= 74) out.push(`<text x="${f2(x + (fimUtil - x) / 2)}" y="${topo + H / 2 + 3.4}" text-anchor="middle" class="dz-s">sobra ${num(Math.max(0, util - usado))} m</text>`);
    }
    if (X0 + W - fimUtil > 0.8) out.push(`<rect x="${f2(fimUtil)}" y="${topo}" width="${f2(X0 + W - fimUtil)}" height="${H}" fill="#55554F" stroke="#1D1D1B" stroke-width="0.8"/>`);
    // régua do comprimento, e o sentido
    const passo = total <= 12 ? 1 : (total <= 35 ? 5 : 10);
    for (let m = 0; m <= total + 0.001; m += passo) {
      const px = f2(X0 + m * sx);
      out.push(`<line x1="${px}" y1="${topo + H}" x2="${px}" y2="${topo + H + 4}" stroke="#6F6F69" stroke-width="1"/><text x="${px}" y="${topo + H + 13}" text-anchor="${m === 0 ? 'start' : (m >= total - 0.001 ? 'end' : 'middle')}" class="dz-r">${m} m</text>`);
    }
    out.push(`<path d="M${X0} ${topo + H + 21}h30m-5 -3l5 3l-5 3" stroke="#1D1D1B" stroke-width="1.1" fill="none"/><text x="${X0 + 37}" y="${topo + H + 24}" class="dz-e">PUXAR NESTA DIREÇÃO — é o comprimento do rolo (a ALTURA de corte das peças)</text>`);
    return `<svg viewBox="0 0 ${X0 + W} ${topo + H + pe}" role="img" aria-label="Desenho do rolo${r.n != null ? ` ${r.n}` : ''}: ${r.faixas.length} faixa(s); o comprimento do rolo é a horizontal e a largura do rolo é a vertical">${out.join('')}</svg>`;
  }
  function linhasDaFaixa(f) {
    const n = f.pecas.length || 1;
    return f.pecas.map((ref, i) => {
      const p = peca(ref.id);
      const t = p ? p.tecido : {};
      const larg = p ? (t.corte_largura_cm != null ? t.corte_largura_cm : t.reservado_cm) : ref.reservado_cm;
      const alt = p ? (t.corte_altura_cm != null ? t.corte_altura_cm : t.altura_plano_cm) : ref.corte_altura_cm;
      const parte = p ? p.parte : ref.parte; const comodo = p ? p.comodo : ref.comodo;
      const deitada = p ? t.deitada : ref.deitada;
      // a conferência com a fórmula da Estrutura do PCP: só aparece quando NÃO confere
      const cf = (t && t.conf) || {};
      const difere = (situacao, v) => (situacao && situacao !== 'igual' && v != null ? `<div class="difere">PCP: ${cm(v)}</div>` : '');
      return `<tr>
        ${i === 0 ? `<td class="fx" rowspan="${n}">${f.n}</td><td class="px" rowspan="${n}">${num(f.comprimento_m)} m${f.corte_m != null ? `<div class="px2" title="corte da faixa + margem (corte entre mantas${f.faixas_cm ? ' + bater as faixas' : ''})">corte ${num(f.corte_m)} + ${num(f.comprimento_m - f.corte_m)}</div>` : ''}${f.passo_cm && f.passos ? `<div class="px2 passo" title="a manta termina na faixa de TELA: o comprimento é múltiplo do padrão das faixas">${f.passos} × ${cmM(f.passo_cm)} cm</div>` : ''}${f.sem_esquadro_largura ? '<div class="px2 semesq">SEM esquadro<br>na largura</div>' : ''}${f.travada ? '<div class="px2 jc">JÁ CORTADA</div>' : ''}</td>` : ''}
        <td>${p ? idDaPeca(p) : `<span class="etq">peça ${esc(ref.id)}</span>`}</td>
        <td class="n forte">${cm(larg)}${difere(cf.largura, cf.pcp_largura_cm)}</td>
        <td class="n forte">${cm(alt)}${difere(cf.altura, cf.pcp_altura_cm)}</td>
        <td><div class="onde">${pb(parte)}<span>${esc(comodo || '')}${deitada ? ' <span class="sit">deitada: a largura vai no comprimento do rolo</span>' : ''}</span></div></td>
        <td class="c"><span class="cx"></span></td></tr>`;
    }).join('');
  }
  /** como a medida de corte do tecido foi calculada, em palavras (uma frase por regra diferente no pedido) */
  function regrasDoTecido() {
    const regras = new Map();
    for (const p of estado.d.pecas || []) {
      const t = p.tecido || {};
      if (t.corte_largura_cm == null && t.corte_altura_cm == null) continue;
      const k = `${t.largura_como || ''}|${t.altura_como || ''}|${t.altura_regra === 'sheer_dobro' ? 's' : ''}|${t.panos > 1 ? t.panos : ''}`;
      if (!regras.has(k)) regras.set(k, { largura: t.largura_como, altura: t.altura_como, sheer: t.altura_regra === 'sheer_dobro' || /^2\s*×/.test(String(t.altura_como || '')), panos: t.panos > 1 ? t.panos : null, pecas: 0, exemplo: p });
      regras.get(k).pecas += 1;
    }
    const lista = [...regras.values()].filter((r) => r.largura || r.altura).sort((a, b) => b.pecas - a.pecas);
    if (!lista.length) return '';
    const frase = (r) => `largura de corte = ${esc(r.largura || '—')} &nbsp;·&nbsp; altura de corte = ${esc(r.altura || '—')}${r.sheer ? ' <span class="sec2">(tecido sheer: a altura dobra)</span>' : ''}${r.panos ? ` <span class="sec2">(${r.panos} panos por peça)</span>` : ''}`;
    const ex = (r) => { const p = r.exemplo; const t = p.tecido; return t.corte_largura_cm != null && t.corte_altura_cm != null ? ` <span class="sec2">— ex.: peça de ${cm(p.largura_cm)} × ${cm(p.altura_cm)} cm corta L ${cm(t.corte_largura_cm)} × A ${cm(t.corte_altura_cm)} cm</span>` : ''; };
    return lista.length === 1 ? `${frase(lista[0])}${ex(lista[0])}` : `<ul class="semponto">${lista.slice(0, 6).map((r) => `<li>${frase(r)} <span class="sec2">· ${r.pecas} peça(s)</span></li>`).join('')}</ul>`;
  }
  /** COMO LER o plano: o sentido do rolo, o que é LARGURA e o que é ALTURA, a regra da medida e as margens que entraram */
  /**
   * O QUADRO DAS MARGENS do plano (Núcleo, Regras gerais → Margens de produção): cada margem com o número dela — o
   * MESMO da tela do Motor de cálculo —, ONDE é descontada (largura × altura), QUANDO (rolo, faixa, peça) e o que
   * valeu neste plano. O valor sai do que o plano trouxe (rolos e faixas), não do cadastro: o sheer e os lisos podem
   * ter valores diferentes.
   */
  /** o esquadro da largura de cada rolo do plano, pelo tecido (é por FAMÍLIA — sheer × lisos —, então dois tecidos do
   *  mesmo pedido podem ter valores diferentes; o nome do tecido só aparece quando o pedido tem mais de um) */
  function esquadrosDoPlano() {
    const d = estado.d; const varios = d.tecido.length > 1;
    const nome = (t) => (varios ? `${esc(t.colecao)}${t.cor ? ` · ${esc(t.cor)}` : ''} — ` : '');
    const com = []; const sem = [];
    for (const t of d.tecido) {
      for (const l of t.larguras) {
        if (l.esquadro_largura_cm) com.push(`${nome(t)}rolo de ${num(l.largura_rolo)} m: ${cmM(l.esquadro_largura_cm)} cm — <b>${m23(l.largura_util_m)} m úteis</b>`);
        else sem.push(`${nome(t)}rolo de ${num(l.largura_rolo)} m`);
      }
    }
    const unico = (a) => a.filter((x, i) => a.indexOf(x) === i);
    return { com: unico(com), sem: unico(sem) };
  }
  function quadroDasMargens() {
    const d = estado.d; const fg = d.folgas || {};
    const larguras = d.tecido.flatMap((t) => t.larguras);
    const faixas = larguras.flatMap((l) => l.rolos.flatMap((r) => r.faixas));
    const vals = (lista) => [...new Set(lista.filter((v) => Number(v) > 0).map(Number))].sort((a, b) => a - b);
    const ponta = Number(fg.rolo_ponta_cm) || 0;
    const comUtil = larguras.filter((l) => l.metros_uteis && l.metros_rolo);
    const esq = esquadrosDoPlano();
    const mantas = vals(faixas.map((f) => f.esquadro_cm)); const bater = vals(faixas.map((f) => f.faixas_cm));
    const naoUsa = '<span class="sec2">não usa</span>';
    const semEsq = faixas.filter((f) => f.sem_esquadro_largura).length;
    // o plano não diz nada do esquadro da largura: o Núcleo dele é anterior à v14.105 — num plano EMITIDO, a margem não
    // existia quando ele foi emitido (o Motor de hoje pode já ter); num plano de agora, o Motor no ar ainda não tem
    const larguraDesconhecida = fg.fonte === 'nucleo' && fg.esquadro_largura_lisa_cm == null && fg.esquadro_largura_sheer_cm == null;
    const desconhecida = versaoDoPlano() != null
      ? '<span class="sec2">não usa — o plano foi emitido antes desta margem existir no Motor de cálculo</span>'
      : '<span class="sec2">o Motor de cálculo no ar ainda não tem esta margem</span>';
    const linhas = [
      [1, 'Ponta do rolo', 'no <b>comprimento</b> do rolo', 'uma vez por <b>rolo</b>',
        ponta > 0 ? `${cmM(ponta)} cm${comUtil.length ? ` — rolo de ${num(comUtil[0].metros_rolo)} m: <b>${num(comUtil[0].metros_uteis)} m úteis</b>` : ''}` : naoUsa],
      [2, 'Esquadro da largura', 'na <b>largura</b> do rolo — as duas laterais', 'uma vez por <b>rolo</b>',
        esq.com.length ? `${esq.com.join('<br>')}${esq.sem.length ? `<br><span class="sec2">sem esquadro: ${esq.sem.join(' · ')}</span>` : ''}${semEsq ? `<br><b>${semEsq} faixa(s) SEM esquadro</b> (peça mais larga que a largura útil)` : ''}`
          : (larguraDesconhecida ? desconhecida : naoUsa)],
      [3, 'Corte entre mantas', 'na <b>altura</b> — no fim de cada faixa', 'em cada <b>faixa</b> puxada', mantas.length ? `${mantas.map(cmM).join(' / ')} cm` : naoUsa],
      [4, 'Bater as faixas (sheer)', 'na <b>altura</b> — no fim de cada faixa', 'em cada <b>faixa</b> — só sheer', bater.length ? `${bater.map(cmM).join(' / ')} cm` : naoUsa],
      ['5 · 6', 'Folga da largura e da altura (tubo)', 'na largura e na altura de cada peça', 'em cada <b>peça</b>', 'já estão na <b>medida de corte</b> — não desconte nada'],
    ];
    return `<div class="margens-quadro"><div class="mq-t">MARGENS DESTE PLANO <span class="sec2">— cadastradas no Motor de cálculo (Regras gerais → Margens de produção); o número é o mesmo da tela de lá</span></div>
      <table><thead><tr><th class="c" style="width:34px">#</th><th style="width:150px">Margem</th><th>Onde é descontada</th><th style="width:150px">Quando</th><th style="width:210px">Neste plano</th></tr></thead>
      <tbody>${linhas.map(([n, nome, onde, quando, v]) => `<tr><td class="c"><span class="mq-n">${n}</span></td><td><b>${nome}</b></td><td>${onde}</td><td>${quando}</td><td>${v}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function comoLerOTecido() {
    const d = estado.d; const fg = d.folgas || {};
    const larguras = d.tecido.flatMap((t) => t.larguras);
    const faixas = larguras.flatMap((l) => l.rolos.flatMap((r) => r.faixas));
    const esq = faixas.find((f) => f.esquadro_cm); const fxs = faixas.find((f) => f.faixas_cm);
    const comUtil = larguras.filter((l) => l.metros_uteis && l.metros_rolo);
    const esqL = larguras.filter((l) => l.esquadro_largura_cm);
    const temDeitada = (d.pecas || []).some((p) => p.tecido && p.tecido.deitada);
    // ESQUADRO DA LARGURA (Núcleo v14.105): as tiras das duas laterais, no esquema também (com o número 2 da tela do Motor)
    const lat = esqL.length ? 3 : 0;
    const esquema = `<svg viewBox="0 0 250 112" role="img" aria-label="Esquema: o rolo à esquerda, o tecido puxado para a direita; a altura de corte da peça fica no comprimento do rolo e a largura de corte fica na largura do rolo">
      <rect x="5" y="24" width="18" height="60" rx="8.5" fill="#E9E9E4" stroke="#1D1D1B" stroke-width="1.1"/><text transform="translate(17.5 54) rotate(-90)" text-anchor="middle" class="dz-e">ROLO</text>
      <rect x="29" y="24" width="210" height="60" fill="#fff" stroke="#8E8E89" stroke-width="1" stroke-dasharray="4 3"/>
      <rect x="29" y="24" width="124" height="60" fill="#fff" stroke="none"/>${hachura(29, 24, 124, 60)}
      <rect x="29" y="${24 + lat}" width="124" height="${36 - lat}" fill="#F6F1E1" stroke="#1D1D1B" stroke-width="0.9"/><rect x="29" y="60" width="100" height="18" fill="#F6F1E1" stroke="#1D1D1B" stroke-width="0.9"/>
      ${lat ? `<rect x="29" y="24" width="210" height="${lat}" fill="#2B2B27"/><rect x="29" y="${84 - lat}" width="210" height="${lat}" fill="#2B2B27"/><circle cx="246" cy="25.5" r="5.5" fill="#C6B784" stroke="#1D1D1B" stroke-width="0.8"/><text x="246" y="28.2" text-anchor="middle" class="dz-n">2</text>` : ''}
      ${esq || fxs ? `<rect x="147" y="24" width="6" height="60" fill="#8E8E89"/>${[esq ? '3' : '', fxs ? '4' : ''].filter(Boolean).map((n, i) => `<circle cx="${161 + i * 13}" cy="73" r="5.5" fill="#C6B784" stroke="#1D1D1B" stroke-width="0.8"/><text x="${161 + i * 13}" y="75.7" text-anchor="middle" class="dz-n">${n}</text>`).join('')}` : ''}
      <rect x="29" y="24" width="124" height="60" fill="none" stroke="#1D1D1B" stroke-width="1.2"/>
      <path d="M29 15h124M34 12l-5 3l5 3M148 12l5 3l-5 3" stroke="#1D1D1B" stroke-width="1" fill="none"/><text x="91" y="10" text-anchor="middle" class="dz-f">ALTURA de corte</text>
      <path d="M161 24v36M158 29l3 -5l3 5M158 55l3 5l3 -5" stroke="#1D1D1B" stroke-width="1" fill="none"/><text x="168" y="40" class="dz-f">LARGURA</text><text x="168" y="51" class="dz-f">de corte</text>
      <text x="91" y="45" text-anchor="middle" class="dz-p">peça 1</text><text x="79" y="72.5" text-anchor="middle" class="dz-p">peça 2</text>
      <text x="29" y="100" class="dz-e">UMA FAIXA = o que se puxa do rolo</text><path d="M29 106h56m-5 -3l5 3l-5 3" stroke="#1D1D1B" stroke-width="1" fill="none"/><text x="90" y="109" class="dz-e">puxar</text>
    </svg>`;
    const itens = [
      '<b>ALTURA de corte</b> fica no <b>comprimento do rolo</b> — é o que se puxa. <b>LARGURA de corte</b> fica <b>atravessada</b>, na largura do rolo. No desenho de cada rolo: <b>L</b> = largura · <b>A</b> = altura, em cm.',
    ];
    const regras = regrasDoTecido();
    if (regras) itens.push(`<b>As medidas já são as de corte</b> — não desconte nada: ${regras}`);
    const comPasso = faixas.find((f) => f.passo_cm && f.passos);
    if (comPasso) {
      itens.push(`<b>Puxar do rolo</b> = a altura de corte da peça mais alta da faixa${fxs ? ` <b>+ ${cmM(fxs.faixas_cm)} cm para bater as faixas</b>` : ''}, <b>arredondada para cima ao múltiplo de ${cmM(comPasso.passo_cm)} cm</b> (o padrão das faixas do tecido: a manta termina sempre na faixa de <b>tela</b>). Na coluna “Puxar do rolo” vem o total, a conta <b>corte + margem</b> e quantos padrões tem a manta (ex.: ${comPasso.passos} × ${cmM(comPasso.passo_cm)} cm). Comece todas as mantas no mesmo ponto do padrão.`);
    } else if (esq || fxs) {
      itens.push(`<b>Puxar do rolo</b> = a altura de corte da peça mais alta da faixa${esq ? ` <b>+ ${cmM(esq.esquadro_cm)} cm de corte entre mantas</b>` : ''}${fxs ? ` <b>+ ${cmM(fxs.faixas_cm)} cm para bater as faixas</b> (tecido com faixas)` : ''}. Na coluna “Puxar do rolo” vem o total e, embaixo, a conta: <b>corte + margem</b>. Puxe, corte atravessado e esquadreje: a peça fica na altura de corte da linha.`);
    } else {
      itens.push('<b>Puxar do rolo</b> = a altura de corte da peça mais alta da faixa. <span class="sec2">Este plano não tem margem entre as faixas: se a fábrica usa, ela se cadastra no Motor de cálculo (Regras gerais → Margens de produção).</span>');
    }
    if (esqL.length) {
      const e = esquadrosDoPlano();
      itens.push(`<b>Na LARGURA do rolo</b>: <b>esquadro nas laterais</b> (some os dois lados) — as peças de cada faixa cabem na <b>largura útil</b>: ${e.com.join(' · ')}.${e.sem.length ? ` Sem esquadro: ${e.sem.join(' · ')}.` : ''} Faixa marcada <b>SEM esquadro na largura</b>: a peça ocupa a largura do rolo — não sobra o esquadro; confira antes de cortar.`);
    }
    const fisicos = d.tecido.some((t) => t.rolos_fisicos);
    if (comUtil.length) itens.push(fisicos ? `<b>Ponta do rolo:</b> ${cmM(fg.rolo_ponta_cm)} cm de cada rolo não se aproveitam (o plano já descontou).` : `Rolo de ${num(comUtil[0].metros_rolo)} m: <b>${num(comUtil[0].metros_uteis)} m úteis</b> — ${cmM(fg.rolo_ponta_cm)} cm de ponta não se aproveitam.`);
    if (fisicos) itens.push('<b>O rolo certo:</b> cada cartão diz o <b>código do rolo</b> (a etiqueta do rolo no estoque), quantos metros ele tem e o grupo de <b>IGUAIS</b>. Use exatamente esse rolo: as peças de um mesmo cômodo saem do <b>mesmo rolo</b> (ou de rolos iguais) para não dar diferença de tom nem de faixa.');
    if (temDeitada) itens.push('Peça marcada <b>DEITADA</b> é cortada virada: a LARGURA dela vai no comprimento do rolo.');
    return `<div class="ler"><div class="ler-dz">${esquema}</div><div class="ler-tx"><span class="sinal">COMO LER</span><ul>${itens.map((x) => `<li>${x}</li>`).join('')}</ul></div></div>${quadroDasMargens()}`;
  }
  // 07/12/2026 — ROLO FÍSICO (estoque de tecido do PCP · Núcleo v14.106): o código do rolo, os metros que ele tem,
  // o grupo de IGUAIS e o lote; ou "a comprar". Plano sem rolos físicos: nada aparece.
  function etiquetaDoRolo(r) {
    if (r.estoque) {
      // do estoque, `metros_rolo` é o que o rolo tem LIVRE para este pedido (os metros menos o reservado por outros
      // pedidos), não o tamanho do rolo
      return `<span class="rolo-fis"><b class="cod">${esc(r.estoque.codigo)}</b>${r.metros_rolo != null ? ` <span>${num(r.metros_rolo)} m livres para este pedido</span>` : ''}${r.estoque.grupo ? ` <span class="ig">IGUAIS ${esc(r.estoque.grupo)}</span>` : ' <span class="sec2">sem igual</span>'}${r.estoque.lote ? ` <span class="sec2">lote ${esc(r.estoque.lote)}</span>` : ''}</span>`;
    }
    if (r.a_comprar) return `<span class="rolo-fis comprar"><b class="cod">A COMPRAR</b>${r.metros_rolo != null ? ` <span>rolo de ${num(r.metros_rolo)} m</span>` : ''}</span>`;
    return '';
  }
  function comodosDoRolo(r, t) {
    if (!(r.estoque || r.a_comprar) || !(r.comodos || []).length) return '';
    // só os cômodos DESTE tecido: a "Sala" do blackout não é a do sheer (revisão 07/12/2026)
    const dividido = new Map(((t ? [t] : estado.d.tecido) || []).flatMap((tt) => (tt.comodos || []).filter((c) => c.dividido).map((c) => [c.comodo, c])));
    return `<div class="rolo-com"><b>${r.comodos.length === 1 ? 'Cômodo deste rolo' : `Cômodos deste rolo (${r.comodos.length})`}:</b> ${r.comodos.map((c) => {
      const dv = dividido.get(c);
      return `${esc(c)}${dv ? ` <span class="ig" title="cômodo maior que um rolo: dividido entre rolos IGUAIS">dividido: ${dv.rolos.map((x) => esc(x.codigo || (x.a_comprar ? `rolo ${x.n} a comprar` : `rolo ${x.n}`))).join(' + ')}</span>` : ''}`;
    }).join(' · ')}</div>`;
  }
  /** o resumo dos rolos físicos do plano (do estoque × a comprar), com os cômodos divididos entre rolos iguais */
  function quadroDosRolosFisicos() {
    const d = estado.d;
    const ts = d.tecido.filter((t) => t.rolos_fisicos);
    if (!ts.length) return '';
    const linhas = ts.flatMap((t) => t.larguras.map((l) => `<tr><td><b>${esc(t.colecao || '')}</b>${t.cor ? ` · ${esc(t.cor)}` : ''}</td><td class="n forte">${num(l.largura_rolo)} m</td>
      <td class="n forte">${l.n_rolos_estoque || 0}</td><td class="n">${num(l.metros_estoque || 0)} m</td>
      <td class="n forte${l.n_rolos_comprar ? ' falta' : ''}">${l.n_rolos_comprar || 0}</td><td class="n">${l.n_rolos_comprar ? `${num(l.metros_comprar)} m` : '—'}</td></tr>`)).join('');
    const divididos = ts.flatMap((t) => (t.comodos || []).filter((c) => c.dividido || c.sem_iguais).map((c) => ({ ...c, tecido: `${t.colecao || ''}${t.cor ? ` · ${t.cor}` : ''}` })));
    const fp = ts.map((t) => t.faixas_padrao).find(Boolean);
    const emEstoque = ts.some((t) => t.estoque);
    return `<div class="fis"><div class="fis-t">ROLOS DESTE PLANO${ts.some((t) => t.comodo_no_rolo) ? ' — cada cômodo sai inteiro de UM rolo' : ''}</div>
      <table class="mini"><thead><tr><th>Tecido</th><th class="n">Largura</th><th class="n">Rolos do estoque</th><th class="n">Metros usados</th><th class="n">Rolos a comprar</th><th class="n">Metros a comprar</th></tr></thead><tbody>${linhas}</tbody></table>
      ${emEstoque ? '' : '<div class="nota">Nenhum rolo deste tecido está cadastrado na aba <b>Estoque de tecido</b>: o plano supõe rolos novos, do tamanho do cadastro. Cadastre os rolos que a fábrica tem (cada um com os seus metros) para o plano usar os rolos reais.</div>'}
      ${divididos.length ? `<div class="fis-d"><b>Cômodos maiores que um rolo</b> (as peças foram divididas manta a manta — nenhuma manta passa de um rolo para outro):<ul>${divididos.map((c) => `<li><b>${esc(c.comodo)}</b> <span class="sec2">${esc(c.tecido)}</span> (${c.pecas} peça(s)) — ${c.rolos.map((x) => esc(x.codigo || (x.a_comprar ? `rolo ${x.n} (a comprar)` : `rolo ${x.n}`))).join(' + ')}${c.sem_iguais ? ' <span class="falta">— SEM rolos marcados como iguais que o comportem: confira o tom e a faixa antes de cortar</span>' : (c.iguais ? ' <span class="ig">rolos IGUAIS</span>' : '')}</li>`).join('')}</ul></div>` : ''}
      ${fp ? `<div class="fis-d"><b>Tecido com faixas:</b> faixa de tecido ${cmM(fp.tecido_cm)} cm + faixa de tela ${cmM(fp.tela_cm)} cm = padrão de <b>${cmM(fp.passo_cm)} cm</b>. Toda manta termina na <b>tela</b> e tem um múltiplo de ${cmM(fp.passo_cm)} cm: comece todas no mesmo ponto do padrão.</div>` : ''}
      ${estado.d.emissao && !estado.d.emissao.ao_vivo ? '' : (emEstoque ? '<div class="nota no-print">Os rolos do estoque só ficam <b>reservados</b> para este pedido quando o plano é <b>emitido</b> (Visão geral → Emitir o plano, ou a primeira impressão).</div>' : '')}</div>`;
  }

  function docTecido() {
    const d = estado.d;
    if (!d.tecido.length && !(estado.jaCortado && (d.tecido_fora_do_plano || []).length)) {
      // (14/12) só o que falta, com TODO o tecido do plano já cortado: o documento diz isso (não "sem plano de corte")
      if (estado.jaCortado) return `${bloco()}${faixaDoPlano()}${avisos(d.avisos)}${notaDoJaCortado('tecido')}${atencao('Todo o tecido deste plano já foi cortado: não há rolo nem faixa a cortar.')}${fim()}`;
      return `${bloco()}${faixaDoPlano()}${avisos(d.avisos)}${atencao('Este pedido não tem plano de corte de tecido: o Núcleo de Produtos não respondeu, ou nenhuma peça entra no aproveitamento de rolo.')}${fim()}`;
    }
    const larguras = d.tecido.flatMap((t) => t.larguras.map((l) => ({ t, l })));
    // (14/12) com a impressão só do que falta, os rolos A CORTAR (o "ROLO n de N" do cartão segue com o total do plano)
    const nRolosDe = (l) => (l.n_rolos_a_cortar != null ? l.n_rolos_a_cortar : l.n_rolos);
    const aCortar = (l) => (l.n_rolos_a_cortar != null ? ' a cortar' : '');
    const totRolos = larguras.every(({ l }) => l.n_rolos != null) ? larguras.reduce((s, { l }) => s + nRolosDe(l), 0) : null;
    const totMetros = larguras.reduce((s, { l }) => s + l.metros, 0);
    const totPontas = larguras.every(({ l }) => l.ponta_m != null) ? larguras.reduce((s, { l }) => s + l.ponta_m, 0) : null;
    const porLargura = larguras.slice(0, larguras.length > 2 ? 4 : 2).map(({ t, l }) => kpi(`Rolo de ${num(l.largura_rolo)} m${d.tecido.length > 1 ? ` · ${t.colecao}` : ''}`,
      l.rolos_fisicos ? `${nRolosDe(l)}<small> rolo(s)${aCortar(l)}: ${l.n_rolos_estoque} do estoque${l.n_rolos_comprar ? ` · ${l.n_rolos_comprar} a comprar` : ''}</small>`
        : (l.n_rolos != null ? `${nRolosDe(l)}<small> rolo(s)${aCortar(l)} de ${num(l.metros_rolo, 0)} m</small>` : `${num(l.metros)}<small> m</small>`),
      `${num(l.metros)} m no plano · ${l.faixas} faixa(s) · ${l.pecas} peça(s)`)).join('');
    const doPedido = larguras.length <= 2 ? kpi(estado.jaCortado ? 'Tecido a cortar' : 'Tecido do pedido', totRolos != null ? `${totRolos}<small> rolo(s)</small>` : `${num(totMetros)}<small> m</small>`, `${num(totMetros)} m no plano · ${estado.jaCortado ? larguras.reduce((n, { l }) => n + (Number(l.pecas) || 0), 0) : d.resumo.pecas} peça(s)`)
      + (totPontas != null ? kpi('Sobra nas pontas dos rolos', `${num(totPontas)}<small> m</small>`, 'volta ao estoque') : '') : '';
    const cartoes = porLargura + doPedido;
    const cabDaTabela = `<thead><tr><th class="c">Faixa</th><th class="n">Puxar do rolo</th><th style="width:100px">Etiqueta</th><th class="n" style="width:98px">Largura de corte<span class="th2">atravessada no rolo · cm</span></th><th class="n" style="width:98px">Altura de corte<span class="th2">no comprimento do rolo · cm</span></th><th>${temPartes() ? 'Parte · cômodo' : 'Ambiente'}</th><th class="c" style="width:46px">Feito</th></tr></thead>`;
    // o REAL rolo a rolo só no nível detalhado; no resumido (por pedido) a bancada anota no fim só o que saiu do plano
    const detalhado = d.consumo_nivel === 'detalhado';
    const cartaoDoRolo = (l, r, t) => `<section class="rolo">
        <div class="rolo-cab"><span class="g">${r.n != null ? `ROLO ${r.n} <span class="sec2" style="font-weight:600">de ${l.n_rolos != null ? l.n_rolos : l.rolos.length}</span>` : 'FAIXAS'}</span>${etiquetaDoRolo(r)}
          <span class="d">largura ${num(l.largura_rolo)} m${l.largura_util_m ? ` (útil ${m23(l.largura_util_m)} m — ${cmM(l.esquadro_largura_cm)} cm de esquadro nas laterais)` : ''} · ${r.faixas.length} faixa(s) · puxar ao todo ${num(r.usado_m != null ? r.usado_m : r.faixas.reduce((n, f) => n + f.comprimento_m, 0))} m${temPartes() && (r.partes || []).length ? ` · peças de ${r.partes.map((x) => pb(x.parte)).join(' ')}` : ''}</span>
          <span class="dir">${r.excede ? 'FAIXA MAIOR QUE O ROLO' : (r.ponta_m != null ? `sobra no rolo ${num(r.ponta_m)} m` : '')}${r.ja_cortadas ? ` · ${r.ja_cortadas} faixa(s) já cortada(s)` : ''}</span></div>
        ${comodosDoRolo(r, t)}
        <div class="rolo-dz">${desenhoDoRolo(l, r)}</div>
        <table>${cabDaTabela}<tbody>${r.faixas.map(linhasDaFaixa).join('')}</tbody></table>
        ${detalhado ? `<div class="rolo-real"><b>REAL</b>${real('puxado do rolo (m)', 64)}${real('sobra que voltou ao estoque (m)', 64)}${real('visto', 60)}</div>` : ''}
      </section>`;
    const quadroDoReal = detalhado ? '' : `<div class="anot so-print-bloco"><div class="anot-t">CORTOU A MAIS (OU A MENOS) QUE O PLANO?</div><div class="anot-s">Anote aqui <b>só o que saiu diferente</b> e avise o PCP — é o que entra no planejado × consumido do pedido. Tudo igual ao plano: não precisa anotar.</div>
      <table><thead><tr><th style="width:170px">Tecido · largura do rolo</th><th class="n" style="width:150px">Metros a mais ( + ) ou a menos ( − )</th><th>O que aconteceu</th></tr></thead><tbody>${'<tr class="branco"><td></td><td></td><td></td></tr>'.repeat(3)}</tbody></table></div>`;
    const notaDoRolo = (l) => (l.metros_rolo_origem === 'padrao' ? `<div class="nota">O tamanho do rolo (${num(l.metros_rolo, 0)} m) é o padrão geral: os metros por rolo desta largura não estão cadastrados no Núcleo de Produtos (Cadastros → Tecidos (coleções)). Se o rolo comprado tiver outro tamanho, cadastre e emita o plano de novo.</div>` : '');
    const semTamanho = larguras.filter(({ l }) => l.metros_rolo_origem === 'padrao');
    const notaDosRolos = semTamanho.length ? `<div class="nota">O tamanho do rolo (${num(semTamanho[0].l.metros_rolo, 0)} m) é o <b>padrão geral</b> na(s) largura(s) de ${semTamanho.map(({ l }) => `${num(l.largura_rolo)} m`).join(' e ')}: os metros por rolo não estão cadastrados no Núcleo de Produtos (Cadastros → Tecidos (coleções)). Se o rolo comprado tiver outro tamanho, cadastre e emita o plano de novo.</div>` : '';
    const subDaLargura = (t, l, rolos) => `<div class="sub"><span class="g">ROLO DE ${num(l.largura_rolo)} m</span><span class="d">${esc(t.colecao || '')}${t.cor ? ` · ${esc(t.cor)}` : ''}</span><span class="dir">${rolos.some((r) => r.n != null) ? `rolo(s) ${faixasDeNumeros(rolos.map((r) => r.n))}${l.n_rolos != null ? ` de ${l.n_rolos}` : ''} · ` : ''}${num(rolos.reduce((n, r) => n + (r.usado_m != null ? r.usado_m : r.faixas.reduce((m, f) => m + f.comprimento_m, 0)), 0))} m</span></div>`;
    const tabelaDeFora = (fora) => `<table><thead><tr><th style="width:118px">Etiqueta</th><th>Tecido</th><th class="n">Largura do rolo</th><th class="n">Largura (cm)</th><th class="n">Altura (cm)</th><th class="n">Metros</th><th>${temPartes() ? 'Parte · cômodo' : 'Ambiente'}</th><th class="c" style="width:48px">Feito</th></tr></thead>
      <tbody>${fora.map((p) => `<tr><td>${idDaPeca(p)}</td><td>${esc(p.colecao || '—')}${p.cor ? ` · ${esc(p.cor)}` : ''}</td><td class="n">${p.tecido.largura_rolo_m ? `${num(p.tecido.largura_rolo_m)} m` : '—'}</td><td class="n forte">${cm(p.tecido.corte_largura_cm)}</td><td class="n forte">${cm(p.tecido.corte_altura_cm)}</td><td class="n">${p.tecido.metros != null ? `${num(p.tecido.metros)} m` : '—'}</td><td><div class="onde">${pb(p.parte)}<span>${esc(p.comodo || '')}</span></div></td><td class="c"><span class="cx"></span></td></tr>`).join('')}</tbody></table>`;
    const fora = (d.tecido_fora_do_plano || []).map(peca).filter(Boolean);
    const rodadas = rodadasDoCorte();
    const grande = d.resumo.pecas > 40;
    let blocos; let blocoFora = '';
    if (rodadas.length) {
      const prioridade = new Map(d.partes.map((pt) => [pt.parte, pt.rodada]));
      // (14/12) só o que falta: a rodada sem rolo nem peça fora do plano por cortar não sai (está na nota do já cortado)
      const restaNoTecido = (r) => !estado.jaCortado || larguras.some(({ l }) => l.rolos.some((x) => (l.rolo_a_rolo ? x.rodada === r.n : x.faixas.some((f) => f.rodada === r.n))))
        || fora.some((p) => prioridade.get(p.parte) === r.n);
      // 15/12/2026 — com as rodadas só do que falta (`rodadasNumeradas`), TODA rodada sai, com o nº do papel — a que não tem tecido,
      // com a nota (o mesmo nº nos dois documentos de corte); o já cortado não está em rodada nenhuma (bloco à parte, no fim)
      const numeradas = estado.rodadasNumeradas;
      const comCorte = numeradas ? rodadas : rodadas.filter((r) => ((r.tecido || []).length || r.fora_do_plano > 0) && restaNoTecido(r));
      blocos = comCorte.map((r, i) => {
        let nRolos = 0; let metros = 0;
        const porLarg = larguras.map(({ t, l }) => {
          const rolos = l.rolo_a_rolo ? l.rolos.filter((x) => x.rodada === r.n)
            : l.rolos.map((x) => ({ ...x, faixas: x.faixas.filter((f) => f.rodada === r.n), usado_m: null, ponta_m: null })).filter((x) => x.faixas.length);
          if (!rolos.length) return '';
          nRolos += rolos.filter((x) => x.n != null).length;
          metros += rolos.reduce((n, x) => n + x.faixas.reduce((m, f) => m + f.comprimento_m, 0), 0);
          return `${subDaLargura(t, l, rolos)}${rolos.map((x) => cartaoDoRolo(l, x, t)).join('')}`;
        }).join('');
        const foraDaRodada = fora.filter((p) => prioridade.get(p.parte) === r.n);
        const nada = !porLarg && !foraDaRodada.length;
        return `${cabDaRodada(r, rodadas.indexOf(r), rodadas.length, nada ? 'nada de tecido' : `${nRolos ? `${nRolos} rolo(s) · ` : ''}${num(metros)} m`, i > 0 && grande && !nada)}
          ${nada ? rodadaSemCorte(r, 'tecido') : ''}
          ${porLarg}
          ${foraDaRodada.length ? `<div class="sub"><span class="g">PEÇAS FORA DO PLANO</span><span class="d">cortar à parte, cada uma no seu rolo</span><span class="dir">${foraDaRodada.length} peça(s)</span></div>${tabelaDeFora(foraDaRodada)}` : ''}
          ${fimDaRodada(r, 'tecido')}`;
      }).join('') + (numeradas ? '' : notaDasRodadasSem(estado.jaCortado ? rodadas.filter(restaNoTecido) : rodadas, comCorte, 'tecido'));
    } else {
      // pedido inteiro: cada largura começa numa folha nova só em pedido grande; pedido pequeno sai corrido
      let primeira = true;
      blocos = larguras.map(({ t, l }) => {
        const quebra = primeira || !grande ? '' : ' quebra'; primeira = false;
        return `<div class="sec${quebra}"><span class="g">ROLO DE ${num(l.largura_rolo)} m</span><span class="d">${esc(t.colecao || '')}${t.cor ? ` · ${esc(t.cor)}` : ''}</span>
            <span class="dir">${l.rolos_fisicos ? `${nRolosDe(l)} rolo(s)${aCortar(l)}: ${l.n_rolos_estoque} do estoque${l.n_rolos_comprar ? ` + ${l.n_rolos_comprar} a comprar` : ''} · ` : (l.n_rolos != null ? `${nRolosDe(l)} rolo(s)${aCortar(l)} de ${num(l.metros_rolo, 0)} m · ` : '')}${num(l.metros)} m · ${l.pecas} peça(s)</span></div>
          ${notaDoRolo(l)}
          ${l.rolos.map((r) => cartaoDoRolo(l, r, t)).join('')}`;
      }).join('');
      blocoFora = fora.length ? `<div class="sec${grande ? ' quebra' : ''}"><span class="g">PEÇAS FORA DO PLANO</span><span class="d">cortar à parte, cada uma no seu rolo</span><span class="dir">${fora.length} peça(s)</span></div>
        <div class="nota">Peças que não entram no aproveitamento de rolo (Romana, painel, cortina, peça com emenda…).</div>${tabelaDeFora(fora)}` : '';
    }
    // 15/12/2026 — "mostrar tudo" com as rodadas só do que falta: o já cortado num bloco à parte, no fim (nunca no meio das rodadas)
    const blocoDoCortado = (() => {
      const o = estado.cortadoAParte;
      if (!o) return '';
      const rolosCortados = (o.tecido || []).flatMap((t) => (t.larguras || []).flatMap((l) => (l.rolos || [])
        .map((r) => ({ t, l, r: { ...r, faixas: (r.faixas || []).filter((f) => f.travada), usado_m: null, ponta_m: null, ja_cortadas: null } })).filter((x) => x.r.faixas.length)));
      const foraCortadas = (o.tecido_fora_do_plano || []).filter(foraCortada).map(peca).filter(Boolean);
      if (!rolosCortados.length && !foraCortadas.length) return '';
      return `<div class="sec${grande ? ' quebra' : ''}"><span class="g">JÁ CORTADO</span><span class="d">fora das rodadas — fica como foi cortado</span><span class="dir">${rolosCortados.reduce((n, x) => n + x.r.faixas.length, 0)} faixa(s)${foraCortadas.length ? ` · ${foraCortadas.length} peça(s) fora do plano` : ''}</span></div>
        ${rolosCortados.map(({ t, l, r }) => cartaoDoRolo(l, r, t)).join('')}
        ${foraCortadas.length ? `<div class="sub"><span class="g">PEÇAS FORA DO PLANO</span><span class="d">já cortadas</span><span class="dir">${foraCortadas.length} peça(s)</span></div>${tabelaDeFora(foraCortadas)}` : ''}`;
    })();
    const parecidos = d.tecido.flatMap((t) => t.nomes_parecidos || []);
    return `${bloco(rodadas.length ? { sub: 'Em rodadas: os rolos que liberam cada parte, na ordem de entrega' } : null)}
      ${faixaDoPlano()}
      ${avisos(d.avisos)}${notaDoJaCortado('tecido')}
      ${parecidos.length ? atencao(`Cômodos de nomes parecidos em larguras de rolo diferentes: ${parecidos.map((g) => esc((g.comodos || []).map((c) => `${c.ambiente} (${num(c.largura_rolo)} m)`).join(' × '))).join(' · ')}. Se for o mesmo cômodo, corrija o Ambiente da peça na fila e emita o plano de novo.`) : ''}
      <div class="kpis">${cartoes}</div>
      ${comoFazer([
    rodadas.length ? '<b>Siga as rodadas na ordem.</b> Cada rodada tem os rolos que liberam uma parte para a montagem; dentro dela, <b>uma largura de rolo por vez</b>.' : '<b>Uma largura de rolo por vez.</b> Monte o rolo indicado e siga os rolos e as faixas na ordem.',
    '<b>Puxe do rolo</b> a medida da coluna “Puxar do rolo” e corte atravessado. Separe as peças da faixa pela <b>largura de corte</b> e acerte cada uma na <b>altura de corte</b>.',
    `<b>Cole a etiqueta</b> na peça cortada — as etiquetas do corte são impressas <b>na mesma ordem das linhas</b> deste documento —, marque “feito” e separe ${temPartes() ? 'pela <b>parte</b> (o número no quadro) — a montagem é por parte' : 'para a montagem'}.`,
    detalhado ? 'Ao terminar o rolo, anote o <b>REAL</b>: quanto foi puxado e a sobra que voltou ao estoque — é o que alimenta o planejado × consumido.'
      : 'Cortou <b>a mais (ou a menos)</b> que o plano? Anote no quadro do fim deste documento e avise o PCP. Igual ao plano: não precisa anotar.',
  ])}
      ${comoLerOTecido()}
      ${quadroDosRolosFisicos()}
      ${window.PCPDivisao ? window.PCPDivisao.painel() : ''}
      <div class="legenda"><span class="rot">Desenho</span><span><span class="amostra peca"></span>peça</span><span><span class="amostra sobra"></span>sobra da faixa</span>${larguras.some(({ l }) => l.rolos.some((r) => r.faixas.some((f) => f.corte_m != null))) ? '<span><span class="amostra margem"></span>margem da faixa (corte entre mantas, faixas)</span>' : ''}${larguras.some(({ l }) => l.esquadro_largura_cm) ? '<span><span class="amostra esqlarg"></span>esquadro da largura (as duas laterais)</span>' : ''}<span><span class="amostra ponta"></span>sobra no rolo (volta ao estoque)</span>${larguras.some(({ l }) => l.metros_uteis) ? '<span><span class="amostra pontarolo"></span>ponta do rolo (não se aproveita)</span>' : ''}</div>
      ${rodadas.length ? notaDosRolos : ''}
      ${legendaDasPartes()}
      ${blocos}
      ${blocoFora}
      ${blocoDoCortado}
      ${quadroDoReal}
      ${visto(['Cortado por', 'Data', 'Conferido por', 'Visto'])}
      ${fim()}`;
  }

  // ── 2 · CORTE DOS PERFIS ─────────────────────────────────────────────────────────────────────
  // A barra desenhada tem ~530 px na folha A4 (a tela é mais larga): o que cabe em cada corte é decidido
  // pelo PAPEL. Corte curto demais para a etiqueta leva só a medida, e a etiqueta vai na linha de baixo.
  const BARRA_NO_PAPEL = 530;
  // 12/12/2026 — PERFIS CASADOS COM O TECIDO: antes da 1ª barra de cada rolo do tecido, a divisória que diz de qual rolo
  // são as peças (cortadas as barras até a próxima divisória, as peças daquele rolo têm todos os perfis)
  function linhasDasBarras(x, barras) {
    let ant;
    return barras.map((b) => {
      const t = b.tecido || null;
      const k = t ? t.chave : (b.travada ? 'ja-cortada' : null);
      let div = '';
      if (k !== ant && (t || b.travada)) {
        div = t
          ? `<div class="b-rolo">${t.cortado ? '' : 'peças do '}${esc(t.rotulo)}${t.rodada != null && porRodadas() && !b.travada && nRodada(t.rodada) != null ? ` <span class="sec2">· rodada ${nRodada(t.rodada)}</span>` : ''}</div>`
          : '<div class="b-rolo">barras JÁ CORTADAS <span class="sec2">· ficam como foram cortadas</span></div>';
      }
      ant = k;
      return div + linhaDaBarra(x, b);
    }).join('');
  }
  function linhaDaBarra(x, b) {
    const barraCm = Number(x.barra_m) * 100 || 600;
    const curtos = [];
    const segs = b.cortes.map((c) => {
      const p = peca(c.id);
      const naBarra = c.cm_na_barra != null ? c.cm_na_barra : c.cm;
      const larg = (Number(naBarra) / barraCm) * 100;
      const px = (larg / 100) * BARRA_NO_PAPEL - 5;
      const medida = cm(naBarra);
      const etiqueta = p ? (p.etiqueta || `Item ${p.item_seq != null ? p.item_seq : '?'} · #${p.numero != null ? p.numero : '?'}`) : '';
      const emenda = c.emenda ? `emenda ${c.emenda} · ` : '';
      const linha1 = medida.length * 7.4 + (p && pb(p.parte) ? 21 : 0);
      const linha2 = (emenda.length + etiqueta.length) * 5.9;
      if (px >= Math.max(linha1, linha2)) {
        return `<div class="seg" style="width:${larg.toFixed(3)}%"><b>${medida}${p ? pb(p.parte) : ''}</b><span class="etq">${esc(emenda)}${esc(etiqueta)}</span></div>`;
      }
      curtos.push(`<b>${medida}</b> ${esc(emenda)}<span class="etq">${esc(etiqueta)}</span> ${p ? pb(p.parte) : ''}`);
      return `<div class="seg estreito" style="width:${larg.toFixed(3)}%">${px >= medida.length * 5.9 ? `<b>${medida}</b>` : ''}</div>`;
    }).join('');
    const sobra = (Number(b.sobra_cm) / barraCm) * 100;
    const rotSobra = `${b.retalho ? 'retalho' : 'sobra'} ${cm(b.sobra_cm)}`;
    const segSobra = sobra > 0.3 ? `<div class="seg sobra" style="width:${sobra.toFixed(3)}%">${(sobra / 100) * BARRA_NO_PAPEL >= rotSobra.length * 5.4 + 12 ? `<b>${rotSobra}</b>` : ''}</div>` : '';
    // a PONTA da barra que não se aproveita (margem de produção): fica no fim da barra, escura
    const pontaCm = Number(x.barra_util_m) > 0 ? Math.max(0, barraCm - Number(x.barra_util_m) * 100) : 0;
    const segPonta = pontaCm > 0 ? `<div class="seg ponta" style="width:${Math.max(0.5, (pontaCm / barraCm) * 100).toFixed(3)}%" title="ponta que não se aproveita"></div>` : '';
    return `<div class="b-lin">
      <div class="bn">${b.n}${b.travada ? '<div class="jc">JÁ CORTADA</div>' : ''}</div>
      <div class="bd"><div class="bar">${segs}${segSobra}${segPonta}</div>${curtos.length ? `<div class="b-obs">cortes curtos, na ordem: ${curtos.join(' &nbsp;·&nbsp; ')}</div>` : ''}</div>
      <div class="bs">${cm(b.sobra_cm)}${b.retalho ? '<span class="ret">retalho</span>' : ''}</div>
      <div class="bx"><span class="cx"></span></div>
    </div>`;
  }
  /** a regra do corte do perfil, em palavras: "largura − 0,6 cm" (duas quando o perfil serve a estruturas diferentes) */
  const regraDoPerfil = (x) => { const r = (x.regras || []).map((y) => y.como).filter(Boolean); return r.length ? `medida = ${r.slice(0, 2).map((t) => esc(t)).join(' ou ')}${r.length > 2 ? '…' : ''}` : ''; };
  // 08/12/2026 — DE ONDE SAI a barra: os cortes (e as Estruturas) que o perfil junta, quando o nome não é o do perfil
  // (o material da barra) ou quando são mais de um — o próprio papel responde "de onde saiu essa barra?" Nas rodadas,
  // o "sai de" é o das barras DA RODADA (rev. 09/12/2026: antes repetia o do pedido inteiro em todas) — a chave `de` da
  // rodada vem null quando nas barras dela não há o que explicar (aí não se mostra o do pedido inteiro)
  const deDoPerfil = (x) => (Array.isArray(x.de) && x.de.length
    ? `sai de: ${x.de.map((y) => `<b>${esc(y.corte)}</b> (${esc((y.estruturas || []).slice(0, 3).join(', '))}${(y.estruturas || []).length > 3 ? '…' : ''}${y.pecas ? ` · ${y.pecas} peça(s)` : ''})`).join(' · ')}`
    : '');
  // 09/12/2026 — a MESMA SEQUÊNCIA de peças em todos os perfis: o perfil-guia dá a ordem e os outros a seguem
  const seqDosPerfis = () => { const s = estado.d && estado.d.sequencia_dos_perfis; return s && s.guia ? s : null; };
  const porRodadasNaSeq = () => rodadasDoCorte().length > 0;
  // 12/12/2026 — o perfil que passou do TETO da perda (Parâmetros → Perfis) voltou ao encaixe de menor perda: sai da arrumação
  // especial (casado com o tecido, a sequência, a ordem para a serra) — o papel diz, para a montagem não procurar a peça na ordem
  const saiuPelaPerda = (x) => !!(x && x.limites && x.limites.arrumacao === 'menor_perda' && !x.limites.guia_refeita);
  // 14/12/2026 — os perfis na ORDEM EXATA do Corte do tecido (Parâmetros → a ordem das peças nos perfis casados): a ordem não vem do
  // perfil de cima, vem das linhas do Corte do tecido — todos os perfis na mesma ordem
  const naOrdemDoTecido = () => !!(estado.d && estado.d.perfis_casados && estado.d.perfis_casados.ordem === 'tecido');
  const papelNaSequencia = (x) => (saiuPelaPerda(x) ? `<b>encaixe de menor perda</b> — ${FORA_DA_ORDEM[x.limites.deixou] || 'em vez do encaixe do plano'} (perda acima do teto)`
    : naOrdemDoTecido() && (x.guia_da_sequencia || x.segue_sequencia) ? 'na <b>ordem do Corte do tecido</b>'
    : (x.guia_da_sequencia ? `<b>dá a sequência das peças</b>${x.limites && x.limites.guia_refeita ? ' (no encaixe de menor perda)' : ''}`
      : (x.ordena_as_pecas_sem ? `dá a ordem das peças sem <b>${esc(x.ordena_as_pecas_sem)}</b>; nas outras, segue a sequência`
        : (x.segue_sequencia ? `na sequência de <b>${esc(x.segue_sequencia)}</b>` : ''))));
  /** os perfis que saíram de uma arrumação pela perda (`especial` = 'casado' | 'serra' | 'sequencia'; vazio = qualquer uma) */
  const foraPelaPerda = (especial) => (estado.d.perfis || []).filter((x) => saiuPelaPerda(x) && (!especial || x.limites.arrumacao_especial === especial));
  const nomesDosPerfis = (xs) => emLista(xs.map((x) => `«${x.perfil}»`));
  /**
   * a SOBRA MÍNIMA em palavras: a geral e a de cada perfil que tem a sua (Parâmetros → Perfis). `geral` em cm.
   * "Sobra de 50 cm ou mais volta ao estoque (com sobra mínima própria: Bandô Vision 80 cm; Tubo 32mm 30 cm); menor é retalho."
   */
  const sobrasDosPerfis = () => (estado.d.perfis || []).filter((x) => x.limites && x.limites.sobra_minima_origem === 'perfil');
  const textoDaSobra = (geral) => {
    const proprias = sobrasDosPerfis();
    const lista = proprias.map((x) => `${esc(x.perfil)} <b>${cm(x.limites.sobra_minima_cm)} cm</b>`).join('; ');
    if (proprias.length && proprias.length === (estado.d.perfis || []).length) return `Volta ao estoque a sobra de pelo menos a sobra mínima do perfil (${lista}); menor é <b>retalho</b>.`;
    if (geral > 0) return `Sobra de <b>${cm(geral)} cm ou mais</b> volta ao estoque${lista ? ` (com sobra mínima própria: ${lista})` : ''}; menor é <b>retalho</b>.`;
    return lista ? `Nos perfis com sobra mínima própria (${lista}), a sobra a partir dela volta ao estoque e a menor é <b>retalho</b>; nos outros, toda sobra volta.` : '';
  };
  /** no cabeçalho do perfil: a sobra mínima dele, quando é a própria */
  const sobraNoCabecalho = (x) => (x.limites && x.limites.sobra_minima_origem === 'perfil' ? ` · sobra mínima ${cm(x.limites.sobra_minima_cm)} cm` : '');
  /** a exceção nos quadros: "Menos «Bandô Vision»: a perda passava do teto — sai no encaixe de menor perda, fora da ordem dos rolos…" */
  const excecaoDosNomes = (nomes, fora) => (nomes.length
    ? ` <b>Menos ${emLista(nomes.map((n) => `«${n}»`))}</b>: a perda passava do teto dos Parâmetros — ${nomes.length > 1 ? 'saem' : 'sai'} no <b>encaixe de menor perda</b>, ${fora} (o motivo está no resumo); junte os cortes pela etiqueta.`
    : '');
  const excecaoDaPerda = (especial, fora) => excecaoDosNomes(foraPelaPerda(especial).map((x) => x.perfil), fora);
  // 11/12/2026 — a ordem vem do perfil de CIMA da peça (bandô ou trilho plus) e, sem nenhum, do tubo
  const ordemDosNiveis = (s) => (s.niveis && s.niveis.length > 1
    ? `A ordem das peças vem de <b>${esc(s.niveis[0].join(' / '))}</b>${s.niveis.slice(1).map((n, i) => `; na peça sem ${i ? 'nenhum dos de cima' : 'ele'}, de <b>${esc(n.join(' / '))}</b>`).join('')}`
    : `<b>${esc(s.guia)}</b> dá a ordem das peças`);
  // 09/12/2026 — as CONTAS de um conjunto de barras de um perfil (a rodada, ou o perfil inteiro): barras, cortes (a emenda
  // conta uma vez, na barra da emenda 1), peças, metros cortados (o que vai na barra), metros de barra, sobra (a soma das
  // sobras impressas em cada barra) e aproveitamento — a mesma conta do "Resumo por perfil" (metros cortados ÷ metros de
  // barra). As somas são feitas em DÉCIMOS de cm (inteiros): o total de um quadro é igual ao de outro, sem resto de
  // arredondamento. `continua` = partes de emenda (2ª em diante) cujo corte é contado em OUTRO conjunto de barras — no
  // "melhor encaixe" o resto de uma emenda pode cair numa barra de rodada anterior à das barras inteiras.
  const decimos = (v) => Math.round((Number(v) || 0) * 10);
  function contaDasBarras(x, barras) {
    const pecas = new Set(); let cortes = 0; let cortadoD = 0; let sobraD = 0; let retalhos = 0; let retalhoD = 0;
    const emendas = new Map(); // chave do corte (peça + medida) → { n1, porParte: Map(parte → quantas) }
    for (const b of barras) {
      sobraD += decimos(b.sobra_cm); if (b.retalho) { retalhos += 1; retalhoD += decimos(b.sobra_cm); }
      for (const c of b.cortes || []) {
        cortadoD += decimos(c.cm_na_barra != null ? c.cm_na_barra : c.cm);
        const parte = Number(c.emenda) || 0;
        if (!(parte > 1)) cortes += 1;
        if (c.id != null) pecas.add(c.id);
        if (parte >= 1) {
          const ch = `${c.id}|${c.cm}`; let e = emendas.get(ch);
          if (!e) { e = { n1: 0, porParte: new Map() }; emendas.set(ch, e); }
          if (parte === 1) e.n1 += 1; else e.porParte.set(parte, (e.porParte.get(parte) || 0) + 1);
        }
      }
    }
    let continua = 0;
    for (const e of emendas.values()) continua += Math.max(0, Math.max(0, ...e.porParte.values()) - e.n1);
    const barraM = Number(x.barra_m) || 6;
    // 11/12/2026 — quantas vezes o batente da serra muda de medida nestas barras, na ordem do documento
    let trocas = 0; let ant = null;
    for (const b of barras) for (const c of b.cortes || []) { const m = decimos(c.emenda ? (c.cm_na_barra != null ? c.cm_na_barra : c.cm) : c.cm); if (m !== ant) { trocas += 1; ant = m; } }
    // 12/12/2026 — a PERDA (o que NÃO volta ao estoque: a ponta, a serra e os retalhos) = barras × barra − o cortado − as sobras que
    // voltam ao estoque, em décimos de cm (a mesma conta do servidor, `perdaDasBarras`, que decide o teto do perfil)
    const totalD = barras.length * Math.round(barraM * 1000);
    const perdaD = Math.max(0, totalD - cortadoD - (sobraD - retalhoD));
    return { barras: barras.length, cortes, continua, pecas: pecas.size, metros: cortadoD / 1000, barra_m: barras.length * barraM, sobra: sobraD / 1000, retalhos, trocas, perda: perdaD / 1000, perda_d: perdaD, total_d: totalD };
  }
  const somaDasContas = (contas) => contas.reduce((t, k) => ({ barras: t.barras + k.barras, cortes: t.cortes + k.cortes, continua: t.continua + (k.continua || 0), pecas: t.pecas + k.pecas, metros: (decimos(t.metros * 100) + decimos(k.metros * 100)) / 1000, barra_m: t.barra_m + k.barra_m, sobra: (decimos(t.sobra * 100) + decimos(k.sobra * 100)) / 1000, retalhos: t.retalhos + k.retalhos, trocas: (t.trocas || 0) + (k.trocas || 0), perda: ((t.perda_d || 0) + (k.perda_d || 0)) / 1000, perda_d: (t.perda_d || 0) + (k.perda_d || 0), total_d: (t.total_d || 0) + (k.total_d || 0) }), { barras: 0, cortes: 0, continua: 0, pecas: 0, metros: 0, barra_m: 0, sobra: 0, retalhos: 0, perda: 0, perda_d: 0, total_d: 0 });
  /** a perda em % da barra (1 casa — o que se compara com o teto do perfil) */
  const perdaPct = (k) => (k.total_d > 0 ? Math.round((k.perda_d / k.total_d) * 1000) / 10 : 0);
  const pctBR = (v) => String(Math.round(Number(v) * 10) / 10).replace('.', ',');
  /** (revisão de 14/12) o TETO da perda com as casas que tem (até 2: "2,55%" não vira "2,6%"); a perda segue com 1 casa (pctBR) */
  const tetoBR = (v) => String(Math.round(Number(v) * 100) / 100).replace('.', ',');
  /** as contas do perfil INTEIRO (todas as barras) — os totais do documento saem daqui, para baterem com os das rodadas */
  const contaDoPerfil = (x) => contaDasBarras(x, x.barras || []);
  const usoDe = (k) => pct(k.metros, k.barra_m);
  const barraUso = (k) => `<span class="uso"><span style="width:${usoDe(k)}%"></span></span>${usoDe(k)}%`;
  /** a faixa de contas embaixo do nome do perfil, na rodada */
  const faixaDaConta = (k) => `<div class="pf-conta"><span><b>${k.barras}</b> barra(s)</span><span><b>${k.cortes}</b> corte(s)${k.continua ? ` + ${k.continua} parte(s) de emenda (o corte conta na rodada da emenda 1)` : ''} · ${k.pecas} peça(s)</span><span><b>${num(k.metros)} m</b> cortados de ${num(k.barra_m)} m de barra</span><span>sobra <b>${num(k.sobra)} m</b>${k.retalhos ? ` (${k.retalhos} retalho(s))` : ''}</span><span>aproveitamento <b>${usoDe(k)}%</b></span>${k.trocas != null ? `<span><b>${k.trocas}</b> troca(s) de medida</span>` : ''}</div>`;
  /** a célula "Cortes": a emenda que continua de outra rodada aparece embaixo (ela não soma no total de cortes) */
  const celCortes = (k) => `${k.cortes}${k.continua ? `<div class="sec2">+ ${k.continua} parte(s) de emenda</div>` : ''}`;
  /** a tabela das contas por perfil (o resumo da rodada) */
  const tabelaDasContas = (contas, t, { colBarrasNum } = {}) => `<table class="res-tab"><thead><tr><th>Perfil</th><th class="n">Barras</th>${colBarrasNum ? '<th>Nº das barras</th>' : ''}<th class="n">Cortes</th><th class="n">Peças</th><th class="n">Metros cortados</th><th class="n">Metros de barra</th><th class="n">Sobra</th><th style="width:118px">Aproveitamento</th></tr></thead>
    <tbody>${contas.map((k) => `<tr><td><b>${esc(k.perfil)}</b></td><td class="n forte">${k.barras}</td>${colBarrasNum ? `<td>${k.nums} <span class="sec2">de ${k.de}</span></td>` : ''}<td class="n">${celCortes(k)}</td><td class="n">${k.pecas}</td><td class="n">${num(k.metros)} m</td><td class="n">${num(k.barra_m)} m</td><td class="n">${num(k.sobra)} m</td><td>${barraUso(k)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>Total</th><th class="n">${t.barras}</th>${colBarrasNum ? '<th></th>' : ''}<th class="n">${celCortes(t)}</th><th class="n"></th><th class="n">${num(t.metros)} m</th><th class="n">${num(t.barra_m)} m</th><th class="n">${num(t.sobra)} m</th><th>${barraUso(t)}</th></tr></tfoot></table>`;
  /** o resumo do pedido POR RODADA (totais de cada rodada) e as barras de cada perfil em cada rodada */
  const RODADAS_POR_QUADRO = 8;
  function resumoPorRodada(rodadas) {
    // 15/12/2026 — com as rodadas só do que falta, TODAS as rodadas no resumo (a sem perfil, numa linha que diz isso)
    const numeradas = estado.rodadasNumeradas;
    const comCorte = numeradas ? (rodadas || []) : (rodadas || []).filter((r) => (r.perfis || []).length
      && (!estado.jaCortado || r.perfis.some((y) => { const x = perfilDe(y.perfil); return !!(x && x.barras.some((b) => b.rodada === r.n)); })));
    if (!comCorte.length || !comCorte.some((r) => (r.perfis || []).length)) return '';
    const linhas = comCorte.map((r) => {
      const contas = (r.perfis || []).map((y) => { const x = perfilDe(y.perfil); return x ? { ...contaDasBarras(x, x.barras.filter((b) => b.rodada === r.n)), perfil: x.perfil } : null; }).filter((k) => k && k.barras);
      return { r, contas, t: somaDasContas(contas) };
    });
    const geral = somaDasContas(linhas.map((l) => l.t));
    const perfis = estado.d.perfis.map((x) => x.perfil);
    const tab1 = `<table class="res-tab"><thead><tr><th class="c" style="width:62px">Rodada</th><th>Ao fim da rodada</th><th class="n">Perfis</th><th class="n">Barras</th><th class="n">Cortes</th><th class="n">Metros cortados</th><th class="n">Metros de barra</th><th class="n">Sobra</th><th style="width:118px">Aproveitamento</th></tr></thead>
      <tbody>${linhas.map(({ r, contas, t }) => `<tr><td class="c forte">${nRodada(r.n)}</td><td>${(r.libera || []).length ? `libera <b>${emLista(r.libera)}</b>` : '<span class="sec2">nenhuma parte fecha</span>'}</td>${contas.length ? `<td class="n">${contas.length}</td><td class="n forte">${t.barras}</td><td class="n">${celCortes(t)}</td><td class="n">${num(t.metros)} m</td><td class="n">${num(t.barra_m)} m</td><td class="n">${num(t.sobra)} m</td><td>${barraUso(t)}</td>` : '<td colspan="7" class="sec2">nenhum perfil a cortar nesta rodada</td>'}</tr>`).join('')}</tbody>
      <tfoot><tr><th></th><th>Total</th><th class="n"></th><th class="n">${geral.barras}</th><th class="n">${celCortes(geral)}</th><th class="n">${num(geral.metros)} m</th><th class="n">${num(geral.barra_m)} m</th><th class="n">${num(geral.sobra)} m</th><th>${barraUso(geral)}</th></tr></tfoot></table>`;
    const cel = (l, nome) => { const k = l.contas.find((c) => c.perfil === nome); return k ? `<b>${k.barras}</b><div class="sec2">${num(k.metros)} m</div>` : '<span class="sec2">—</span>'; };
    // até RODADAS_POR_QUADRO rodadas por quadro: com mais, a tabela passava da largura da folha A4 e o Chrome reduzia o
    // documento inteiro na impressão. O Total do perfil vai no último quadro.
    const blocos = [];
    for (let i = 0; i < linhas.length; i += RODADAS_POR_QUADRO) blocos.push(linhas.slice(i, i + RODADAS_POR_QUADRO));
    const tab2 = blocos.map((bl, bi) => {
      const ultimo = bi === blocos.length - 1;
      const de = nRodada(bl[0].r.n); const ate = nRodada(bl[bl.length - 1].r.n);
      const titulo = blocos.length > 1 ? `<div class="res-rd-t res-mtz-t">${de === ate ? `RODADA ${de}` : `RODADAS ${de} A ${ate}`}</div>` : '';
      return `${titulo}<table class="res-tab res-mtz"><thead><tr><th>Perfil · barras (metros cortados)</th>${bl.map(({ r }) => `<th class="c">Rodada ${nRodada(r.n)}</th>`).join('')}${ultimo ? '<th class="c">Total</th>' : ''}</tr></thead>
      <tbody>${perfis.map((nome) => { const x = perfilDe(nome); const k = contaDoPerfil(x); return `<tr><td><b>${esc(nome)}</b></td>${bl.map((l) => `<td class="c">${cel(l, nome)}</td>`).join('')}${ultimo ? `<td class="c forte">${k.barras}<div class="sec2">${num(k.metros)} m</div></td>` : ''}</tr>`; }).join('')}</tbody>
      <tfoot><tr><th>Total</th>${bl.map(({ t }) => `<th class="c">${t.barras}<div class="sec2">${num(t.metros)} m</div></th>`).join('')}${ultimo ? `<th class="c">${geral.barras}<div class="sec2">${num(geral.metros)} m</div></th>` : ''}</tr></tfoot></table>`;
    }).join('');
    return `<h2>Resumo por rodada</h2>${tab1}<h2>Barras de cada perfil em cada rodada</h2>${tab2}`;
  }
  // 10/12/2026 — o início da rodada no papel. A folha A4 (com as margens da página) tem ~1.035 px de altura útil a 96 dpi;
  // as alturas mínimas vêm do CSS (a barra desenhada tem 36 px + 10 de folga = 46 px por linha; título, contas e cabeçalho
  // das barras, ~85 px) e as máximas supõem o pior caso (cada corte da barra na lista de "cortes curtos", nome do perfil em
  // várias linhas no resumo). O cabeçalho da RODADA e o RESUMO DA RODADA só vão junto com o 1º perfil quando:
  //  (a) o 1º perfil é com certeza MAIOR que uma folha — ele vai ser dividido de qualquer jeito, e assim começa logo
  //      abaixo do resumo, em vez de deixar o cabeçalho e o resumo sozinhos no pé (ou numa folha só para eles); ou
  //  (b) os três com certeza CABEM numa folha — vão juntos para a folha seguinte quando não cabem no fim desta.
  // Entre os dois, a folha vira antes do 1º perfil (o resumo pode ficar no pé da folha anterior): nunca no meio de um
  // perfil que cabe numa folha. Junto, o Chrome trataria os três como um bloco só e poderia dividir o perfil.
  const FOLHA_UTIL_PX = 1035;
  function inicioJuntoDoPerfil(contas, barrasDoPrimeiro) {
    const n = barrasDoPrimeiro.length;
    if (!n) return false;
    const minimo = 85 + 46 * n;
    if (minimo > FOLHA_UTIL_PX * 1.1) return true;
    const maxPerfil = 150 + barrasDoPrimeiro.reduce((s, b) => s + 46 + 18 * Math.ceil(((b.cortes || []).length * 14) / 90), 0);
    const maxResumo = 70 + 48 * (contas.length + 1);
    return 60 + maxResumo + maxPerfil <= FOLHA_UTIL_PX - 35;
  }
  // 11/12/2026 — o quadro ORDEM PARA A SERRA. (revisão de 14/12) com o teto da perda por perfil: os perfis que SAÍRAM da ordem pela
  // perda (`fora_pela_perda`, do servidor) são ditos como exceção — também na ordem REORDENADA, que antes seguia dizendo
  // "ordenadas para a serra"; nenhum perfil na ordem (`na_ordem` 0) = o quadro diz que a ordem para a serra não vale neste plano;
  // "custou N barra(s)" e "seriam T trocas" comparam com o plano SEM a ordem para a serra e com o MESMO teto (`*_com_teto`) — o
  // "custaria" (a escolha do modo, feita antes do teto) segue com os números da escolha
  function quadroDaSerra(sr) {
    const acima = sr.barras_pela_medida > Math.floor(sr.barras_sem * (1 + sr.limite_pct / 100) + 1e-9);
    const bSem = sr.barras_sem_com_teto != null ? sr.barras_sem_com_teto : sr.barras_sem;
    const tSem = sr.trocas_sem_com_teto != null ? sr.trocas_sem_com_teto : sr.trocas_sem;
    const fora = sr.fora_pela_perda || [];
    const daOrdem = sr.modo === 'medida' ? 'fora da ordem de medida' : 'fora da ordem para a serra';
    const excecao = fora.length ? excecaoDosNomes(fora, daOrdem) : (sr.modo === 'medida' ? excecaoDaPerda('serra', daOrdem) : '');
    // (com perfis fora pela perda, a ordem pode não diminuir mais as trocas — o papel não diz "seriam 744" ao lado de 744)
    const semGanho = fora.length && sr.trocas >= tSem;
    const contraSem = (rotulo) => (semGanho ? ` — com a saída pela perda, a ordem para a serra não diminuiu as trocas neste plano (${rotulo}seriam ${tSem})` : ` (${rotulo}seriam ${tSem})`);
    let texto;
    if (fora.length && sr.na_ordem === 0) {
      texto = `A ordem para a serra <b>não vale neste plano</b>: a perda de ${emLista(fora.map((n) => `«${n}»`))} passava do teto dos Parâmetros — ${fora.length > 1 ? 'saíram' : 'saiu'} no <b>encaixe de menor perda</b>${fora.length > 1 ? ', cada um na sua ordem' : ''} (o motivo está no resumo); junte os cortes pela etiqueta. O batente muda <b>${sr.trocas}</b> vez(es) neste plano.`;
    } else if (sr.modo === 'medida') {
      texto = `Em cada rodada as peças saem <b>em ordem de medida</b> e todos os perfis cortam nessa ordem: as medidas iguais ficam seguidas e o batente da serra muda <b>${sr.trocas}</b> vez(es) neste plano${contraSem('no plano de menor consumo ')}. ${sr.barras > bSem ? `Custou <b>${sr.barras - bSem} barra(s) a mais</b> (limite dos Parâmetros: ${sr.limite_pct}%) — já estão nesta conta e na lista de compra.` : 'Não custou barra a mais.'}${excecao}`;
    } else if (sr.modo === 'reordenar') {
      texto = `${acima ? `Juntar as medidas custaria ${sr.barras_pela_medida - sr.barras_sem} barra(s) a mais (acima do limite de ${sr.limite_pct}% dos Parâmetros)` : 'Em ordem de medida as trocas não diminuíam'}: ficaram as barras de menor consumo, <b>ordenadas para a serra</b> — as barras iguais juntas e cada barra começando na medida em que a anterior terminou. O batente muda <b>${sr.trocas}</b> vez(es)${contraSem('')}.${excecao}`;
    } else {
      texto = `Neste pedido nenhuma ordem diminuiu as trocas de medida${acima ? ` dentro do limite de ${sr.limite_pct}% de barras a mais (em ordem de medida seriam ${sr.barras_pela_medida - sr.barras_sem} barra(s) a mais)` : ''}: ficou o plano de sempre (${sr.trocas} trocas de medida).`;
    }
    return `<div class="nt instr"><span class="sinal">ORDEM PARA A SERRA</span><div>${texto}</div></div>`;
  }
  function docPerfis() {
    const d = estado.d;
    if (!d.perfis.length && estado.jaCortado) return `${bloco()}${faixaDoPlano()}${avisos(d.avisos)}${notaDoJaCortado('perfis')}${atencao('Todas as barras de perfil deste plano já foram cortadas: não há barra a cortar.')}${fim()}`;
    if (!d.perfis.length) {
      return `${bloco()}${faixaDoPlano()}${avisos(d.avisos)}${atencao('Este pedido não tem cortes de perfil: as peças não têm Estrutura do Produto no PCP e o plano de corte por peça não veio do Núcleo de Produtos.')}${fim()}`;
    }
    // 10/12/2026 — os metros e a sobra de cada perfil saem das BARRAS (a soma das sobras impressas em cada barra), em
    // décimos de cm: o total daqui é o mesmo do Resumo por rodada e da tabela das barras em cada rodada. A sobra do total
    // é a soma das sobras (antes era "barra − cortado", que com margem de ponta e serra não batia com as linhas).
    const contaDe = new Map(d.perfis.map((x) => [x, contaDoPerfil(x)]));
    const geralDoPedido = somaDasContas([...contaDe.values()]);
    const totBarras = d.perfis.reduce((s, x) => s + x.n_barras, 0);
    const totCortes = d.perfis.reduce((s, x) => s + x.cortes, 0);
    const totMetros = geralDoPedido.metros;
    const totBarraM = d.perfis.reduce((s, x) => s + x.n_barras * x.barra_m, 0);
    const uso = (x) => pct(contaDe.get(x).metros, x.n_barras * x.barra_m);
    const detalhado = d.consumo_nivel === 'detalhado';
    const fg = d.folgas || {};
    const pontaBarra = Number(fg.barra_ponta_cm) || 0; const serra = Number(fg.serra_mm) || 0; const sobraMin = Number(fg.sobra_minima_perfil_cm) || 0;
    const temRetalho = d.perfis.some((x) => x.barras.some((b) => b.retalho));
    // 12/12/2026 — os LIMITES do perfil (Parâmetros → Perfis): a sobra mínima dele, o teto da perda e — quando passou do teto — o
    // motivo; a perda do perfil (a ponta, a serra e os retalhos) sai para todos
    const limitesNoPapel = (x) => {
      const l = x.limites;
      if (!l) return '';
      const partes = [];
      if (l.sobra_minima_origem === 'perfil') partes.push(`sobra mínima <b>${cm(l.sobra_minima_cm)} cm</b> (do perfil)`);
      if (l.teto != null) partes.push(`perda tolerável <b>${tetoBR(l.teto)}%</b>${x.barras_travadas ? (l.barras_a_cortar ? ` (nas ${l.barras_a_cortar} barra(s) a cortar: ${pctBR(l.perda)}%)` : ' (todas as barras já cortadas)') : ''}`);
      return `${partes.length ? `<div class="sec2">${partes.join(' · ')}</div>` : ''}${l.motivo ? `<div class="sec2"><b>${l.acima_do_teto ? 'ACIMA DO TETO' : 'ENCAIXE DE MENOR PERDA'}:</b> ${esc(l.motivo)}</div>` : ''}`;
    };
    // (revisão de 14/12) com barras JÁ CORTADAS o teto vale para as barras a cortar: o teto sai na coluna do perfil, ao lado da perda
    // DELAS (limitesNoPapel) — aqui, ao lado da perda do perfil inteiro, ele parecia passado ("1,8% · teto 1,7%")
    const celPerda = (k, x) => `${num(k.perda)} m<div class="sec2">${pctBR(perdaPct(k))}%${x && x.limites && x.limites.teto != null && !x.barras_travadas ? ` · teto ${tetoBR(x.limites.teto)}%` : ''}</div>`;
    const resumo = d.perfis.map((x) => `<tr><td><b>${esc(x.perfil)}</b><div class="sec2">${regraDoPerfil(x)}</div>${deDoPerfil(x) ? `<div class="sec2">${deDoPerfil(x)}</div>` : ''}${papelNaSequencia(x) ? `<div class="sec2">${papelNaSequencia(x)}</div>` : ''}${limitesNoPapel(x)}</td><td class="n">${x.cortes}</td><td class="n">${num(contaDe.get(x).metros)} m</td><td class="n forte">${x.n_barras} × ${num(x.barra_m)} m</td><td class="n">${num(contaDe.get(x).sobra)} m</td><td class="n">${celPerda(contaDe.get(x), x)}</td><td><span class="uso"><span style="width:${uso(x)}%"></span></span>${uso(x)}%</td><td class="so-print"></td>${detalhado ? '<td class="so-print"></td>' : ''}</tr>`).join('');
    // (sem sobra mínima própria em nenhum perfil, o texto de sempre)
    const textoDaSobraNoPapel = sobrasDosPerfis().length ? textoDaSobra(sobraMin) : (sobraMin > 0 ? `Sobra de <b>${cm(sobraMin)} cm ou mais</b> volta ao estoque; menor que isso é <b>retalho</b>.` : '');
    const notaDaBarra = (pontaBarra > 0 || serra > 0)
      ? `<div class="nt instr"><span class="sinal">A BARRA</span><div>${pontaBarra > 0 ? `<b>${cmM(pontaBarra)} cm de ponta não se aproveitam</b> em cada barra (barra de 6,00 m = ${num(6 - pontaBarra / 100)} m úteis) — é a parte escura no fim do desenho.` : ''}${serra > 0 ? ` A serra tira <b>${num(serra, 1)} mm</b> a cada corte — já está na conta.` : ''}${textoDaSobraNoPapel ? ` ${textoDaSobraNoPapel}` : ''}</div></div>`
      : `<div class="nota no-print">Este plano conta a barra inteira: não há margem de <b>ponta da barra</b> nem de <b>serra</b> cadastrada. Se a fábrica descarta a ponta, cadastre no Motor de cálculo (Regras gerais → Margens de produção) e emita o plano de novo.</div>`;
    // 12/12/2026 — a PERDA TOLERÁVEL: o teto de cada perfil que tem o seu, e o que ficou acima dele
    const comTeto = d.perfis.filter((x) => x.limites && x.limites.teto != null);
    const notaDaPerda = comTeto.length
      ? `<div class="nt instr"><span class="sinal">PERDA TOLERÁVEL</span><div>A perda de um perfil — a ponta, a serra e os retalhos (o que <b>não volta ao estoque</b>), sobre o comprimento das barras — pode ser no máximo o teto dos Parâmetros: ${comTeto.map((x) => `${esc(x.perfil)} <b>${tetoBR(x.limites.teto)}%</b> (${x.barras_travadas && !x.limites.barras_a_cortar ? 'todas as barras já cortadas' : `${x.barras_travadas ? 'nas barras a cortar ' : ''}${pctBR(x.limites.perda)}%`})`).join('; ')}. Acima do teto o perfil sai no <b>encaixe de menor perda</b>, fora da ordem dos outros perfis${foraPelaPerda().length ? ` — neste plano: ${nomesDosPerfis(foraPelaPerda())}` : ''}${comTeto.some((x) => x.limites.acima_do_teto) ? `; ${nomesDosPerfis(comTeto.filter((x) => x.limites.acima_do_teto))} ${comTeto.filter((x) => x.limites.acima_do_teto).length > 1 ? 'passam' : 'passa'} do teto mesmo assim (o motivo está no resumo)` : ''}.</div></div>`
      : '';
    const cabDasBarras = `<div class="b-cab"><div>Barra</div><div>Cortes na ordem, em cm · etiqueta${temPartes() ? ' · parte' : ''}</div><div style="text-align:right">Sobra (cm)</div><div style="text-align:center">Feito</div></div>`;
    const rodadas = rodadasDoCorte();
    let blocos;
    if (rodadas.length) {
      // (14/12) só o que falta: a rodada sem barra por cortar não sai (está na nota do já cortado)
      const restaNosPerfis = (r) => !estado.jaCortado || (r.perfis || []).some((y) => { const x = perfilDe(y.perfil); return !!(x && x.barras.some((b) => b.rodada === r.n)); });
      // 15/12/2026 — com as rodadas só do que falta, TODA rodada sai, com o nº do papel (a sem perfil, com a nota)
      const numeradas = estado.rodadasNumeradas;
      const comCorte = numeradas ? rodadas : rodadas.filter((r) => (r.perfis || []).length && restaNosPerfis(r));
      blocos = comCorte.map((r, i) => {
        const daRodada = (r.perfis || []).map((y) => { const x = perfilDe(y.perfil); return x ? { y, x, barras: x.barras.filter((b) => b.rodada === r.n) } : null; }).filter((z) => z && (!estado.jaCortado || z.barras.length));
        if (numeradas && !daRodada.some((z) => z.barras.length)) return `${cabDaRodada(r, rodadas.indexOf(r), rodadas.length, 'nenhuma barra', false)}${rodadaSemCorte(r, 'perfis')}${fimDaRodada(r, 'perfis')}`;
        const contas = daRodada.map((z) => ({ ...contaDasBarras(z.x, z.barras), perfil: z.x.perfil, nums: faixasDeNumeros(z.barras.map((b) => b.n)), de: z.x.n_barras + (z.x.ja_cortadas || 0) }));
        const t = somaDasContas(contas);
        // 09/12/2026 — cada perfil é um BLOCO que não se divide na folha (.perfil-bl): a quebra de página cai ENTRE um
        // perfil e outro; o perfil maior que uma folha começa numa folha nova
        const porPerfil = daRodada.map(({ y, x, barras }, j) => {
          const k = contas[j];
          return `<div class="perfil-bl"><div class="sub"><span class="g">${esc(String(x.perfil).toUpperCase())}</span><span class="d">barra de ${num(x.barra_m)} m${regraDoPerfil(x) ? ` · ${regraDoPerfil(x)}` : ''}${sobraNoCabecalho(x)}${papelNaSequencia(x) ? ` · ${papelNaSequencia(x)}` : ''}</span>
              <span class="dir">barra(s) ${k.nums} de ${x.n_barras + (x.ja_cortadas || 0)}</span></div>
            ${faixaDaConta(k)}
            ${deDoPerfil('de' in y ? y : x) ? `<div class="sec2" style="margin:-2px 0 4px">${deDoPerfil('de' in y ? y : x)}</div>` : ''}<div class="barras">${cabDasBarras}${linhasDasBarras(x, barras)}</div></div>`;
        });
        const resumoDaRodada = `<div class="res-rd"><div class="res-rd-t">RESUMO DA RODADA ${nRodada(r.n)} — por perfil</div>${tabelaDasContas(contas, t, { colBarrasNum: true })}</div>`;
        const cab = cabDaRodada(r, rodadas.indexOf(r), rodadas.length, `${t.barras} barra(s) · ${num(t.metros)} m`, i > 0 && totBarras > 30);
        // 10/12/2026 — o cabeçalho e o RESUMO DA RODADA vão na folha do 1º perfil (.rd-ini) só quando a conta das alturas no
        // papel garante que isso não divide um perfil que cabe numa folha (inicioJuntoDoPerfil); senão a folha vira antes do
        // perfil, como sempre
        const ini = daRodada.length && inicioJuntoDoPerfil(contas, daRodada[0].barras)
          ? `<div class="rd-ini">${cab}${resumoDaRodada}${porPerfil[0]}</div>${porPerfil.slice(1).join('')}`
          : `${cab}${resumoDaRodada}${porPerfil.join('')}`;
        return `${ini}${fimDaRodada(r, 'perfis')}`;
      }).join('') + (numeradas ? '' : notaDasRodadasSem(estado.jaCortado ? rodadas.filter(restaNosPerfis) : rodadas, comCorte, 'perfis'));
    } else {
      // cada perfil começa numa folha nova só em pedido grande
      const folhaPorPerfil = totBarras > 30;
      blocos = d.perfis.map((x, i) => `<div class="perfil-bl"><div class="sec${i && folhaPorPerfil ? ' quebra' : ''}"><span class="g">${esc(String(x.perfil).toUpperCase())}</span><span class="d">barra de ${num(x.barra_m)} m${regraDoPerfil(x) ? ` · ${regraDoPerfil(x)}` : ''}${sobraNoCabecalho(x)}${papelNaSequencia(x) ? ` · ${papelNaSequencia(x)}` : ''}</span>
          <span class="dir">${x.ja_cortadas ? `barra(s) ${faixasDeNumeros(x.barras.map((b) => b.n))} · ` : ''}${x.n_barras} barra(s) · ${x.cortes} corte(s) · ${num(contaDe.get(x).metros)} m · sobra ${num(contaDe.get(x).sobra)} m</span></div>
        ${deDoPerfil(x) ? `<div class="sec2" style="margin:-2px 0 4px">${deDoPerfil(x)}</div>` : ''}<div class="barras">${cabDasBarras}${linhasDasBarras(x, x.barras)}</div></div>`).join('');
    }
    // 15/12/2026 — "mostrar tudo" com as rodadas só do que falta: as barras já cortadas num bloco à parte, no fim (com o nº do papel)
    const blocoDoCortado = (() => {
      const o = estado.cortadoAParte;
      if (!o) return '';
      const comCortadas = (o.perfis || []).map((x) => ({ x, barras: (x.barras || []).filter((b) => b.travada) })).filter((z) => z.barras.length);
      if (!comCortadas.length) return '';
      return `<div class="sec${totBarras > 30 ? ' quebra' : ''}"><span class="g">JÁ CORTADO</span><span class="d">fora das rodadas — as barras ficam como foram cortadas, com o nº do papel</span><span class="dir">${comCortadas.reduce((n, z) => n + z.barras.length, 0)} barra(s)</span></div>
        ${comCortadas.map(({ x, barras }) => `<div class="perfil-bl"><div class="sub"><span class="g">${esc(String(x.perfil).toUpperCase())}</span><span class="d">barra de ${num(x.barra_m)} m</span><span class="dir">barra(s) ${faixasDeNumeros(barras.map((b) => b.n))}</span></div><div class="barras">${cabDasBarras}${linhasDasBarras(x, barras)}</div></div>`).join('')}`;
    })();
    const formulas = (d.itens_por_formula || []).length ? `<h2>Itens por fórmula (sem medida de barra)</h2>
      <table><thead><tr><th>Item</th><th>Fórmula</th><th class="n">Peças</th></tr></thead><tbody>${d.itens_por_formula.map((f) => `<tr><td>${esc(f.perfil)}</td><td>${esc(f.formula || '')}</td><td class="n">${f.pecas}</td></tr>`).join('')}</tbody></table>` : '';
    // a barra de 6 m só é "padrão" quando ninguém disse o comprimento: nem a Estrutura do PCP, nem o Núcleo
    const semCadastro = d.perfis.filter((x) => !x.barra_origem || /^padrao/.test(String(x.barra_origem)));
    const fonte = d.perfis.every((x) => x.origem === 'estrutura') ? 'As medidas são as das <b>fórmulas da Estrutura do Produto</b> (PCP), conferidas com o Núcleo de Produtos.'
      : (d.perfis.every((x) => x.origem === 'nucleo') ? 'As medidas são as do <b>plano de corte do Núcleo de Produtos</b>.' : 'As medidas vêm da <b>Estrutura do Produto</b> (PCP) e, nas peças sem Estrutura, do Núcleo de Produtos.');
    return `${bloco(rodadas.length ? { sub: 'Em rodadas: as barras que liberam cada parte, na ordem de entrega' } : null)}
      ${faixaDoPlano()}
      ${avisos(d.avisos)}${notaDoJaCortado('perfis')}
      <div class="kpis">
        ${kpi('Barras', totBarras, `${d.perfis.length} perfil(is)`)}
        ${kpi('Cortes', totCortes, `${d.resumo.pecas} peça(s)`)}
        ${kpi('Metros cortados', `${num(totMetros)}<small> m</small>`, `de ${num(totBarraM)} m em barras`)}
        ${kpi('Aproveitamento', `${pct(totMetros, totBarraM)}<small> %</small>`, 'metros cortados ÷ metros de barra')}
      </div>
      ${comoFazer([
    rodadas.length ? `<b>Siga as rodadas na ordem</b>, junto com o corte do tecido: cada rodada tem as barras que liberam uma parte. Dentro dela, <b>um perfil por vez</b>${seqDosPerfis() ? `, começando por <b>${esc(seqDosPerfis().guia)}</b>` : ''}.` : (seqDosPerfis() ? `<b>Um perfil por vez</b>, começando por <b>${esc(seqDosPerfis().guia)}</b>.` : '<b>Um perfil por vez.</b> Cada linha é uma barra: corte da esquerda para a direita, do maior para o menor.'),
    ...(d.perfis_casados && d.perfis_casados.ligado && d.perfis_casados.barras != null && naOrdemDoTecido()
      ? [`<b>Na ordem do tecido:</b> em <b>todos os perfis</b> as peças saem na <b>mesma ordem do Corte do tecido</b> — rolo, faixa, peça: a cabeça de cada peça (bandô, trilho plus ou tubo) e os demais perfis dela. A divisória “peças do rolo N” marca onde começa cada rolo: corte cada perfil até a mesma divisória e as peças daquele rolo ficam com todos os perfis. Junte os cortes pela etiqueta.${excecaoDaPerda('casado', 'fora da ordem do tecido')}`]
      : d.perfis_casados && d.perfis_casados.ligado && d.perfis_casados.barras != null
      ? [`<b>Casados com o tecido:</b> todos os perfis saem na <b>ordem do corte do tecido</b> — a divisória “peças do rolo N” marca onde começa cada rolo. Corte cada perfil até a mesma divisória: as peças daquele rolo ficam com todos os perfis para a montagem. Junte os cortes da mesma etiqueta.${excecaoDaPerda('casado', 'fora da ordem dos rolos')}`]
      : (seqDosPerfis() ? [`<b>A mesma sequência de peças em todos os perfis:</b> os outros perfis saem na ordem das peças de <b>${esc(seqDosPerfis().guia)}</b> — a peça das primeiras barras dele está nas primeiras barras de cada perfil. Junte os cortes da mesma etiqueta para a montagem.${excecaoDaPerda(null, 'fora da sequência')}`] : [])),
    `Cada linha é uma <b>barra</b>: corte da esquerda para a direita. <b>Marque a etiqueta</b> da peça no corte${temPartes() ? ' e separe pela <b>parte</b> (o número no quadro), junto com o tecido' : ''}.`,
    `Marque “feito” na barra. ${sobrasDosPerfis().length ? textoDaSobra(sobraMin) : (sobraMin > 0 ? `Sobra de <b>${cm(sobraMin)} cm ou mais</b> volta ao estoque; menor é retalho.` : 'A <b>sobra</b> hachurada volta ao estoque.')}`,
    detalhado ? 'No fim, anote o <b>REAL</b> de cada perfil no resumo: as barras que saíram do estoque e as sobras guardadas.'
      : 'Usou barra <b>a mais (ou a menos)</b> que o plano? Anote o <b>REAL</b> na linha do perfil, no resumo, e avise o PCP. Igual ao plano: não precisa anotar.',
  ])}
      ${notaDaBarra}
      ${notaDaPerda}
      ${d.retalho_dos_perfis && d.retalho_dos_perfis.ligado ? ((r) => `<div class="nt instr"><span class="sinal">SOBRA MÍNIMA</span><div>O plano arruma os cortes para que cada sobra seja quase zero ou de pelo menos ${(r.por_perfil || []).length ? `a sobra mínima${Number(r.sobra_minima_cm) > 0 ? ` (<b>${cm(r.sobra_minima_cm)} cm</b>; ` : ' ('}do perfil: ${r.por_perfil.map((y) => `${esc(y.perfil)} <b>${cm(y.sobra_minima_cm)} cm</b>`).join(', ')})` : `<b>${cm(r.sobra_minima_cm)} cm</b>`} (volta ao estoque), sem barra a mais. Retalho neste plano: <b>${num(r.retalho_m)} m</b>${r.retalho_sem_m > r.retalho_m ? ` — sem a arrumação seriam ${num(r.retalho_sem_m)} m` : ''}${r.barras < r.barras_sem ? `, e ${r.barras_sem - r.barras} barra(s) a menos` : ''}.</div></div>`)(d.retalho_dos_perfis) : ''}
      ${d.perfis_casados && d.perfis_casados.ligado && d.perfis_casados.barras != null && naOrdemDoTecido() ? ((pc) => `<div class="nt instr"><span class="sinal">NA ORDEM DO TECIDO</span><div>As barras seguem a <b>ordem exata do Corte do tecido</b>: em cada perfil as peças estão na mesma ordem das linhas do Corte do tecido (rolo → faixa → peça), sem adiantar peça de outro rolo — cortadas as barras de um rolo, as peças dele têm <b>todos os perfis</b>. ${pc.tecido_cortado ? `Primeiro as <b>${pc.tecido_cortado} peça(s) com o tecido JÁ CORTADO</b>. ` : ''}Uma barra pode terminar no rolo seguinte (a divisória marca). ${pc.barras > pc.barras_sem_casar ? `Seguir a ordem do tecido custa <b>${pc.barras - pc.barras_sem_casar} barra(s) a mais</b> que a sequência pelo perfil de cima — já estão nesta conta e na lista de compra.` : 'Neste pedido, seguir a ordem do tecido não custou barra a mais.'}${excecaoDaPerda('casado', 'fora da ordem do tecido')}${d.tecido_mantido ? ` <b>O corte do tecido é o da versão ${d.tecido_mantido.versao}</b>, como estava — só os perfis foram replanejados.` : ''}</div></div>`)(d.perfis_casados) : d.perfis_casados && d.perfis_casados.ligado && d.perfis_casados.barras != null ? ((pc) => `<div class="nt instr"><span class="sinal">CASADOS COM O TECIDO</span><div>As barras seguem a <b>ordem do corte do tecido</b>, rolo a rolo (a divisória em cada perfil diz o rolo): cortadas as barras de um rolo, as peças dele têm <b>todos os perfis</b> e a montagem pode começar. ${pc.tecido_cortado ? `Primeiro as <b>${pc.tecido_cortado} peça(s) com o tecido JÁ CORTADO</b>. ` : ''}A sobra de uma barra pode levar peças de até ${pc.janela} rolo(s) à frente${pc.puxadas ? ` (${pc.puxadas} peça(s) adiantadas assim)` : ''} — nunca deixa peça para depois do rolo dela. ${pc.barras > pc.barras_sem_casar ? `Casar custa <b>${pc.barras - pc.barras_sem_casar} barra(s) a mais</b> que a sequência pelo perfil de cima — já estão nesta conta e na lista de compra.` : 'Neste pedido, casar com o tecido não custou barra a mais.'}${excecaoDaPerda('casado', 'fora da ordem dos rolos')}${d.tecido_mantido ? ` <b>O corte do tecido é o da versão ${d.tecido_mantido.versao}</b>, como estava — só os perfis foram replanejados.` : ''}</div></div>`)(d.perfis_casados) : ''}
      ${d.serra_dos_perfis && d.serra_dos_perfis.ligada ? quadroDaSerra(d.serra_dos_perfis) : ''}
      ${seqDosPerfis() && !naOrdemDoTecido() ? `<div class="nt instr"><span class="sinal">A SEQUÊNCIA</span><div>${ordemDosNiveis(seqDosPerfis())} (${seqDosPerfis().origem === 'parametro' ? 'escolhido nos Parâmetros' : 'o que custa menos barras a mais'}); ${seqDosPerfis().perfis_que_seguem} perfil(is) seguem a mesma ordem${porRodadasNaSeq() ? ', rodada por rodada' : ''}. ${seqDosPerfis().barras_a_mais > 0 ? `Seguir a ordem custa <b>${seqDosPerfis().barras_a_mais} barra(s) a mais</b> que o melhor encaixe de cada perfil — já estão nesta conta e na lista de compra.` : 'Neste pedido, seguir a ordem não custou barra a mais.'}${d.perfis.some((x) => x.guia_da_sequencia && x.limites && x.limites.guia_refeita) ? ' A perda do perfil que dá a sequência passava do teto: ele saiu no <b>encaixe de menor perda</b> e os outros seguem a ordem das peças nesse encaixe.' : ''}${excecaoDaPerda(null, 'fora da sequência')}</div></div>` : ''}
      <div class="nt instr"><span class="sinal">A MEDIDA</span><div>${fonte} A medida de cada corte já é a <b>final</b>, em cm — não é preciso descontar nada; a regra de cada perfil está no resumo abaixo.</div></div>
      <h2>Resumo por perfil</h2>
      <table><thead><tr><th>Perfil · como a medida é calculada</th><th class="n">Cortes</th><th class="n">Metros</th><th class="n">Barras</th><th class="n">Sobra</th><th class="n">Perda</th><th style="width:116px">Aproveitamento</th><th class="so-print" style="width:${detalhado ? 74 : 110}px">${detalhado ? 'REAL barras usadas' : 'REAL: barras usadas (só se diferente)'}</th>${detalhado ? '<th class="so-print" style="width:74px">REAL sobras guardadas</th>' : ''}</tr></thead><tbody>${resumo}</tbody>
        <tfoot><tr><th>Total</th><th class="n">${totCortes}</th><th class="n">${num(totMetros)} m</th><th class="n">${totBarras} barra(s)</th><th class="n">${num(geralDoPedido.sobra)} m</th><th class="n">${celPerda(geralDoPedido, null)}</th><th><span class="uso"><span style="width:${pct(totMetros, totBarraM)}%"></span></span>${pct(totMetros, totBarraM)}%</th><th class="so-print"></th>${detalhado ? '<th class="so-print"></th>' : ''}</tr></tfoot></table>
      ${resumoPorRodada(rodadas)}
      ${semCadastro.length ? `<div class="nota">Barra de 6,00 m = padrão geral em ${semCadastro.map((x) => esc(x.perfil)).join(', ')}: o comprimento da barra não está no campo “Barra (m)” do corte na Estrutura do Produto (PCP) nem no cadastro do Núcleo. Se a barra comprada tiver outro tamanho, cadastre e emita o plano de novo.</div>` : ''}
      <div class="legenda"><span class="rot">Desenho</span><span><span class="amostra peca"></span>corte: a medida em cm e, embaixo, a etiqueta da peça</span><span><span class="amostra sobra"></span>sobra da barra${temRetalho ? ' (ou retalho, quando pequena)' : ''}</span>${pontaBarra > 0 ? '<span><span class="amostra pontarolo"></span>ponta da barra (não se aproveita)</span>' : ''}</div>
      ${legendaDasPartes()}
      ${blocos}
      ${blocoDoCortado}
      ${formulas}
      ${visto(['Cortado por', 'Data', 'Conferido por', 'Visto'])}
      ${fim()}`;
  }

  // ── 3 · MONTAGEM (por parte, na ordem de entrega) ────────────────────────────────────────────
  /** "Itens 1 a 4, 7" */
  const rotuloDosItens = (nums) => { const t = faixasDeNumeros(nums); return !t ? 'Item ?' : (/[ ,]/.test(t) ? `Itens ${t}` : `Item ${t}`); };
  /** o KIT de cada peça: o que a bancada pega da caixa para montar UMA peça daquela estrutura */
  function kitsDaParte(parte) {
    const kits = (parte.kits || []).filter((k) => (k.itens || []).some((it) => it.destino !== 'instalacao'));
    if (!kits.length) return '';
    const item = (it) => `${it.varia ? `${qtd(it.min)} a ${qtd(it.max)}` : qtd(it.qtd)} ${esc(it.nome)}`;
    return `<h2>O kit de cada peça — o que vai em UMA peça</h2>
      <table><thead><tr><th style="width:250px">Estrutura da peça</th><th class="n" style="width:60px">Peças</th><th>Cada peça leva (da caixa da ${temPartes() ? 'parte' : 'montagem'})</th></tr></thead>
      <tbody>${kits.map((k) => `<tr><td><b>${esc(k.estrutura || k.produto || '—')}</b>${k.origem === 'nucleo' ? '<div class="sec2">pela receita do Núcleo (sem Estrutura no PCP)</div>' : ''}</td><td class="n forte">${k.pecas}</td>
        <td>${k.itens.filter((it) => it.destino !== 'instalacao').map(item).join(' &nbsp;·&nbsp; ')}${k.itens.some((it) => it.destino === 'instalacao') ? `<div class="sec2">vai na instalação, não na montagem: ${k.itens.filter((it) => it.destino === 'instalacao').map(item).join(' · ')}</div>` : ''}</td></tr>`).join('')}</tbody></table>`;
  }
  function docMontagem() {
    const d = estado.d;
    const partes = partesNaOrdem().filter((p) => !estado.parte || p.parte === estado.parte);
    // o que é igual nas peças sai UMA vez, numa linha de especificação (com os itens a que vale);
    // a peça fica numa linha só
    const especificacao = (p) => {
      const opcoes = [p.acionamento, p.acabamento, p.cor_perfil ? `perfil ${p.cor_perfil}` : null].filter(Boolean).join(' · ');
      const tecido = [p.colecao, p.cor].filter(Boolean).join(' · ');
      const detalhes = (p.detalhes || []).filter((x) => x.rotulo !== 'Comando').map((x) => `${esc(x.rotulo)}: <b>${esc(x.texto)}</b>`).join(' · ');
      return `${p.so_tecido ? '<b>SOMENTE TECIDO (troca de tela)</b> · ' : ''}${esc(p.produto_nome || p.produto || '')}${p.modo === 'motor' ? ' · <b>MOTORIZADA</b>' : ''}${opcoes ? ` · ${esc(opcoes)}` : ''}${tecido ? ` · tecido <b>${esc(tecido)}</b>` : ''}${detalhes ? ` · ${detalhes}` : ''}${p.observacoes ? ` · <b>Obs.: ${esc(p.observacoes)}</b>` : ''}`;
    };
    const linhaPeca = (p) => {
      const t = p.tecido;
      const cortes = p.cortes.map((c) => `<span class="corte">${esc(c.comp)}${c.qtd > 1 ? ` (${c.qtd}×)` : ''} <b>${c.cm != null ? cm(c.cm) : esc(c.formula || '')}</b>${c.conf && c.conf !== 'igual' && c.nucleo_cm != null ? ` <span class="difere">Núcleo: ${cm(c.nucleo_cm)}</span>` : ''}</span>`);
      for (const m of p.medidas || []) cortes.push(`<span class="corte">${esc(m.comp)}${m.qtd > 1 ? ` (${qtd(m.qtd)}×)` : ''} <b>${m.medida != null ? `${num(m.medida, m.unidade === 'cm' ? 1 : 2)} ${esc(m.unidade || '')}` : esc(m.formula || m.erro || '')}</b></span>`);
      if (t.corte_largura_cm != null || t.corte_altura_cm != null) {
        cortes.push(`<span class="corte">Tecido${t.panos > 1 ? ` (${t.panos} panos)` : ''} <b>L ${cm(t.corte_largura_cm)} × A ${cm(t.corte_altura_cm)}</b>${t.rolo_m ? ` <span class="sec2">(rolo de ${num(t.rolo_m)} m${t.rolo_n != null ? ` · rolo ${t.rolo_n}` : ''}${t.faixa_n != null ? ` · faixa ${t.faixa_n}` : ''})</span>` : ''}</span>`);
      }
      const comando = (p.detalhes || []).filter((x) => x.rotulo === 'Comando').map((x) => `<span class="corte">Comando <b>${esc(x.texto)}</b></span>`);
      return `<tr>
        <td>${idDaPeca(p)}${p.etiqueta && p.item_seq != null ? `<span class="doitem">item ${p.item_seq}</span>` : ''}</td>
        <td class="n forte">${cm(p.largura_cm)} × ${cm(p.altura_cm)}</td>
        <td>${p.so_tecido ? '<b>Só o tecido</b> (não cortar perfil) · ' : ''}${[...cortes, ...comando].join(' ') || '<span class="sec2">sem medidas de corte: a peça não tem Estrutura no PCP nem plano no Núcleo — ver a Ficha de Produção</span>'}${p.aviso ? `<br><b>ATENÇÃO:</b> ${esc(p.aviso)}` : ''}${p.fora_da_fila ? '<br><b>ATENÇÃO:</b> esta peça saiu da fila depois da emissão do plano — confirme com o PCP.' : ''}</td>
        <td class="c"><span class="cx"></span></td><td class="c"><span class="cx"></span></td></tr>`;
    };
    const rodadas = rodadasDoCorte();
    const blocos = partes.map((parte, i) => {
      // a parte inteira com a mesma especificação: ela sai UMA vez, no cabeçalho da tabela (e se repete
      // sozinha a cada folha); senão, uma linha de especificação a cada grupo de peças iguais
      const specs = new Set(parte.comodos.flatMap((c) => c.pecas.map((id) => { const p = peca(id); return p ? especificacao(p) : null; })).filter(Boolean));
      const unica = specs.size === 1 ? [...specs][0] : null;
      const comodos = parte.comodos.map((c) => {
        // peças seguidas com a mesma especificação ficam sob um cabeçalho só
        const grupos = [];
        for (const id of c.pecas) {
          const p = peca(id);
          if (!p) continue;
          const spec = especificacao(p);
          const g = grupos[grupos.length - 1];
          if (g && g.spec === spec) { g.pecas.push(p); g.itens.push(p.item_seq); } else grupos.push({ spec, pecas: [p], itens: [p.item_seq] });
        }
        const linhas = grupos.map((g) => `${unica ? '' : `<tr class="item"><td colspan="5"><b>${rotuloDosItens(g.itens)}</b> · ${g.spec}</td></tr>`}${g.pecas.map(linhaPeca).join('')}`).join('');
        return `${c.comodo ? `<tr class="grupo"><th colspan="5"><span class="rot">${rotComodo()}</span>${esc(c.comodo)} <span class="sec2">· ${c.pecas.length} peça(s)</span></th></tr>` : ''}${linhas}`;
      }).join('');
      const lista = (parte.separacao && parte.separacao.producao) || [];
      const comp = lista.length ? `<h2>${temPartes() ? `Componentes da ${esc(parte.parte)}` : 'Componentes do pedido'} — conferir a caixa antes de montar</h2>
        <table><thead><tr><th>Componente</th><th class="n" style="width:92px">Quantidade</th><th style="width:44px">Un.</th><th class="c" style="width:58px">Na caixa</th><th style="width:96px">REAL usado</th><th style="width:96px">REAL devolvido</th></tr></thead>
        <tbody>${lista.map((m) => `<tr><td><b>${esc(m.nome)}</b>${m.obs ? ` <span class="sec2">${esc(m.obs)}</span>` : ''}</td><td class="n forte">${qtd(m.qtd)}</td><td>${esc(m.un || '')}</td><td class="c"><span class="cx"></span></td><td></td><td></td></tr>`).join('')}</tbody></table>` : '';
      const nComodos = parte.comodos.filter((c) => c.comodo).length;
      const a = parte.andamento;
      const c = parte.corte || {};
      // o pré-requisito: a montagem da parte só começa com TODO o tecido e TODOS os perfis dela cortados
      // 15/12/2026 — a parte com o corte TODO já feito não está em rodada nenhuma (cortada_na_rodada null)
      const nr = parte.cortada_na_rodada != null ? nRodada(parte.cortada_na_rodada) : null;
      const rodada = rodadas.length ? `a <b>rodada ${nr}</b> do corte do tecido e dos perfis concluída` : 'o corte do tecido e dos perfis concluído';
      const liberada = a.pode_montar === true ? `${sit('pronta', 'Corte concluído')} todas as ${parte.pecas} peças com baixa no corte`
        : (a.pode_montar === false ? `${sit('andando', 'Aguarda o corte')} ${a.cortadas} de ${parte.pecas} peças com baixa no corte (bipagem nos setores de corte ou «Já cortado» na Visão geral)` : '');
      const gate = rodadas.length && nr == null
        ? `<div class="gate"><b>O corte do tecido e dos perfis desta parte já foi feito</b> <span class="sec2">(fora das rodadas do corte)</span>${liberada ? `<div class="agora">Agora, na emissão deste documento: ${liberada}</div>` : ''}</div>`
        : `<div class="gate"><b>Só comece com ${rodada}</b> <span class="sec2">(${c.rolos || 0} rolo(s) e ${c.barras || 0} barra(s) têm peça desta parte)</span>${liberada ? `<div class="agora">Agora, na emissão deste documento: ${liberada}</div>` : ''}</div>`;
      return `<div class="sec${i && d.resumo.pecas > 40 ? ' quebra' : ''}"><span class="g">${esc(String(parte.parte).toUpperCase())}</span><span class="d">${temPartes() ? `${parte.rodada}ª a entregar · ` : ''}${parte.pecas} peça(s)${nComodos ? ` · ${nComodos} ${rotComodo().toLowerCase()}(s)` : ''}</span>
          <span class="dir">embaladas ${a.embaladas} / ${parte.pecas}</span></div>
        ${gate}
        <table><thead>${unica ? `<tr class="item"><th colspan="5"><span class="rot">${temPartes() ? 'Todas as peças desta parte' : 'Todas as peças do pedido'}</span>${unica}</th></tr>` : ''}<tr><th style="width:104px">Etiqueta</th><th class="n" style="width:118px">Medida L × A (cm)</th><th>Conferir os cortes (cm) — perfis · tecido</th><th class="c" style="width:52px">Mont.</th><th class="c" style="width:52px">Emb.</th></tr></thead>
        <tbody>${comodos}</tbody></table>
        ${kitsDaParte(parte)}
        ${comp}
        ${visto(['Montado por', 'Data', 'Conferido e embalado por', 'Visto'])}`;
    }).join('');
    return `${bloco(estado.parte ? { sub: `${estado.parte} · cômodo a cômodo` } : (temPartes() ? { sub: 'Uma parte por vez, na ordem de entrega · cômodo a cômodo' } : { sub: 'Pedido inteiro · ambiente a ambiente' }))}
      ${faixaDoPlano()}
      ${avisos(d.avisos)}
      ${comoFazer([
    temPartes() ? '<b>Uma parte por vez, na ordem de entrega.</b> Só comece a parte com o tecido <b>e</b> os perfis dela cortados (o quadro abaixo do nome da parte diz qual rodada).' : '<b>Só comece com o corte concluído</b>: o tecido e os perfis do pedido cortados e etiquetados.',
    `<b>Confira a caixa de componentes</b> da ${temPartes() ? 'parte' : 'montagem'} (lista no fim) — o “kit de cada peça” diz o que vai em uma peça.`,
    '<b>Confira pela etiqueta</b> o tecido e os perfis cortados com as medidas da linha, e monte.',
    `Marque <b>Mont.</b> e <b>Emb.</b> e dê a baixa da embalagem na bipagem. A última peça fecha ${temPartes() ? 'a parte' : 'o pedido'}: <b>avise a expedição</b> — ela agenda a entrega.`,
    'Sobrou ou faltou componente? Anote o <b>REAL</b> na lista da caixa — alimenta o planejado × consumido.',
  ])}
      ${blocos || atencao('Nenhuma parte com este nome neste pedido.')}
      ${fim()}`;
  }

  // ── 14/12/2026 (2026.12.14d) — CLIENTE E ENDEREÇO DA INSTALAÇÃO: o quadro logo depois da identificação do documento 4
  // (na 1ª folha, inteiro — `.ci` não se divide). Os dados completos do cliente vêm do Comercial, lidos NA HORA pelo servidor
  // (`cliente_instalacao`): nome, CPF/CNPJ, telefones, e-mail, o contato no local, o endereço da instalação (o informado no
  // pedido, ou o do cadastro do cliente — a regra do PDF do pedido), o empreendimento e a unidade, o consultor, a entrega
  // prometida e as observações do pedido. Campo vazio não sai. Sem o Comercial, o que a Fábrica tem e o aviso.
  // Servidor anterior (sem a chave): o documento de antes. O nome "Local de instalação" é de um campo da peça — aqui é ENDEREÇO.
  function quadroDoCliente() {
    const ci = estado.d && estado.d.cliente_instalacao;
    if (!ci || typeof ci !== 'object') return '';
    const tx = (v) => (v == null || String(v).trim() === '' ? '' : esc(String(v).trim()));
    // cada pedaço ("(41) 3000-0000", um e-mail…) inteiro numa linha, o "·" preso ao da esquerda (a regra da ficha, 14c)
    const juntos = (l) => { const v = l.filter(Boolean); return v.map((x, i) => `<span class="ci-pa">${x}${i < v.length - 1 ? '&nbsp;·' : ''}</span>`).join(' '); };
    const lin = (rot, html) => (html ? `<div class="ci-l"><span class="rot">${esc(rot)}</span><span>${html}</span></div>` : '');
    const c = ci.cliente || {};
    const k = ci.contato || {};
    const doc = c.documento && c.documento.texto ? c.documento : null;
    const tels = juntos([tx(c.telefone), c.telefone_alt ? `${tx(c.telefone_alt)} <span class="sec2">(alternativo)</span>` : '']);
    const contato = juntos([k.nome ? `<b>${tx(k.nome)}</b>${k.cargo ? ` — ${tx(k.cargo)}` : ''}` : tx(k.cargo), tx(k.celular), tx(k.email)]);
    const end = ci.endereco && ci.endereco.texto ? ci.endereco : null;
    const emp = ci.empreendimento || null;
    const empNome = emp ? juntos([emp.nome ? `<b>${tx(emp.nome)}</b>` : '', emp.unidade ? `Unidade ${tx(emp.unidade)}` : '']) : '';
    const aviso = (texto) => `<div class="ci-av"><span class="sinal">ATENÇÃO</span><span>${texto}</span></div>`;
    const lugar = [
      end ? `<div class="ci-r"><span class="rot">Endereço da instalação</span><span class="ci-o">${end.origem === 'pedido' ? 'informado no pedido' : 'do cadastro do cliente'}</span></div><div class="ci-end">${juntos(String(end.texto).split(' · ').map(tx))}</div>` : '',
      empNome || (emp && emp.endereco) ? `<div class="ci-r"><span class="rot">Empreendimento</span></div><div class="ci-emp">${empNome}${emp.endereco ? `<div class="sec2">${juntos(String(emp.endereco).split(' · ').map(tx))}</div>` : ''}</div>` : '',
      !ci.disponivel ? aviso('Dados completos do cliente indisponíveis agora — confira o endereço no pedido antes de sair.')
        : (!end && !(emp && emp.endereco) ? aviso('Endereço da instalação não informado no pedido nem no cadastro do cliente — confira com o consultor antes de sair.') : ''),
    ].join('');
    const pe = [
      ci.consultor ? `<span><span class="rot">Consultor</span>${tx(ci.consultor)}</span>` : '',
      ci.data_entrega ? `<span><span class="rot">Entrega prometida</span><b>${esc(dataBR(ci.data_entrega))}</b></span>` : '',
    ].join('');
    return `<section class="ci">
      <div class="ci-t">CLIENTE E ENDEREÇO DA INSTALAÇÃO</div>
      <div class="ci-g">
        <div>${lin('Cliente', c.nome ? `<b class="ci-nome">${tx(c.nome)}</b>` : '')}${lin('Nome fantasia', tx(c.nome_fantasia))}${doc ? lin(doc.rotulo, tx(doc.texto)) : ''}${lin('Telefone', tels)}${lin('E-mail', tx(c.email))}${lin('Contato no local', contato)}</div>
        <div>${lugar}</div>
      </div>
      ${pe ? `<div class="ci-p">${pe}</div>` : ''}
      ${ci.observacoes ? `<div class="ci-obs"><span class="rot">Observações do pedido</span><span class="ci-tx">${tx(ci.observacoes)}</span></div>` : ''}
    </section>`;
  }

  // ── 4 · ENTREGA E INSTALAÇÃO (por parte) — de quem é cada peça e o material que só sai na instalação ──
  function docEntrega() {
    const d = estado.d;
    // 16/12/2026 (2026.12.16a) — SÓ AS PEÇAS JÁ EMBALADAS (pedido do cliente: "imprimir somente as peças já embaladas para
    // entregar aos técnicos e eles não se confundirem"): com a caixa marcada, o romaneio leva só a peça embalada (ou já na
    // expedição); a parte sem nenhuma fica fora; o material de instalação é o das peças da lista, pelo kit de cada estrutura
    // 16/12/2026 (2026.12.16b) — A BAIXA DA INSTALAÇÃO (pedido do cliente: "uma espécie de baixa do que já foi instalado para
    // imprimir as próximas somente as novas peças montadas"): a peça marcada como instalada (coluna Instalada, na tela, ou o botão
    // da parte) fica de fora com "deixar de fora as já instaladas"; e as peças podem ser só as já MONTADAS (montagem concluída)
    const modo = estado.entregaPecas || 'todas';
    const semInst = estado.semInstaladas !== false;
    const pronta = (p) => (modo === 'embaladas' ? !!(p.embalada || p.guardada) : (modo === 'montadas' ? !!(p.montada || p.embalada || p.guardada) : true));
    const entra = (p) => !p || (pronta(p) && !(semInst && p.instalada));
    const oQue = [modo === 'embaladas' ? 'só as embaladas' : (modo === 'montadas' ? 'só as montadas' : ''), semInst ? 'sem as já instaladas' : ''].filter(Boolean).join(', ') || 'todas';
    const todas = partesNaOrdem().filter((p) => !estado.parte || p.parte === estado.parte);
    const ficaramFora = [];
    const partes = todas.map((parte) => {
      const instaladas = parte.comodos.reduce((s, c) => s + c.pecas.filter((id) => { const p = peca(id); return p && p.instalada; }).length, 0);
      const comodos = parte.comodos.map((c) => ({ ...c, pecas: c.pecas.filter((id) => entra(peca(id))) })).filter((c) => c.pecas.length);
      const n = comodos.reduce((s, c) => s + c.pecas.length, 0);
      if (!n) { ficaramFora.push(parte.parte); return null; }
      return { ...parte, comodos, prontas: n, instaladas };
    }).filter(Boolean);
    // o material de instalação das peças da lista (só quando a lista não é a parte inteira): o kit de cada estrutura × as peças
    // dela; o material que varia com a medida (as garras pela largura) sai como faixa "de … a …"
    const instDasPecas = (parte) => {
      const ids = parte.comodos.flatMap((c) => c.pecas);
      const soma = new Map();
      for (const k of parte.kits || []) {
        const n = ids.filter((id) => { const p = peca(id); return p && (p.estrutura ? k.origem !== 'nucleo' && p.estrutura.nome === k.estrutura : k.origem === 'nucleo' && (p.produto_nome || p.produto || null) === k.produto); }).length;
        if (!n) continue;
        for (const it of k.itens || []) {
          if (it.destino !== 'instalacao') continue;
          const kk = `${it.nome}|${it.un || ''}`;
          const g = soma.get(kk) || { nome: it.nome, un: it.un, min: 0, max: 0 };
          g.min += (it.varia ? Number(it.min) || 0 : Number(it.qtd) || 0) * n;
          g.max += (it.varia ? Number(it.max) || 0 : Number(it.qtd) || 0) * n;
          soma.set(kk, g);
        }
      }
      return [...soma.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        .map((g) => ({ nome: g.nome, un: g.un, qtd: g.max, faixa: Math.abs(g.max - g.min) > 1e-9 ? g.min : null }));
    };
    // 08/12/2026 — a especificação COMPLETA da peça (tudo o que a venda preencheu: acionamento, motor/controle, lado e
    // altura do comando, local e tipo do local de instalação, cores, bandô, opções da cortina, observação…). Quem monta
    // é o servidor (`especificacao` da peça); servidor anterior: o que a peça já trazia (o básico de antes + detalhes)
    // 14/12/2026 (2026.12.14c) — o LAYOUT para imprimir: cada "rótulo: valor" é um par que NÃO se parte entre duas linhas
    // (`.par`; o "·" fica preso ao par da esquerda, nenhuma linha começa por ele), o valor em preto, e a observação numa
    // linha própria, em destaque (`.obs`). No papel do instalador não sai campo vazio, ZERO ("Afastamento: 0") nem valor
    // cru ("true"): o servidor já manda assim (`especificacao-peca.js`); a mesma limpeza vale aqui só para o servidor
    // anterior, que manda os `detalhes` da peça (eles fazem parte do retrato do plano — não mudam)
    const SIM_NAO = { true: 'Sim', false: 'Não', sim: 'Sim', nao: 'Não', 'não': 'Não' };
    const semRuido = (t) => {
      const s = String(t == null ? '' : t).trim(); const k = s.toLowerCase();
      if (!s || /^-?0+([.,]0+)?\s*(m|cm|mm|m²|×|x)?$/i.test(s) || ['null', 'undefined', 'nan', '[object object]'].includes(k)) return '';
      return SIM_NAO[k] || s;
    };
    const especDaPeca = (p) => {
      const lista = Array.isArray(p.especificacao) ? p.especificacao : [
        { rotulo: 'Tecido', texto: [p.colecao, p.cor].filter(Boolean).join(' · ') }, { rotulo: 'Acionamento', texto: p.acionamento },
        { rotulo: 'Acabamento', texto: p.acabamento }, { rotulo: 'Cor do perfil', texto: p.cor_perfil },
        ...(p.detalhes || []), { rotulo: 'Obs.', texto: p.observacoes, destaque: true },
      ].map((x) => x && { ...x, texto: semRuido(x.texto) }).filter((x) => x && x.texto);
      const pares = lista.filter((x) => !x.destaque).map((x) => `${x.rotulo ? `${esc(x.rotulo)}: ` : ''}<b>${esc(x.texto)}</b>`);
      const obs = lista.filter((x) => x.destaque).map((x) => `<span class="obs">${x.rotulo ? `${esc(String(x.rotulo).replace(/:?\s*$/, ':'))} ` : ''}<b>${esc(x.texto)}</b></span>`);
      const cab = [p.so_tecido ? '<b>SOMENTE TECIDO (troca de tela)</b>' : '', `<b>${esc(p.produto_nome || p.produto || '')}</b>`, p.modo === 'motor' ? '<b>MOTORIZADA</b>' : ''].filter(Boolean);
      return [...cab, ...pares].map((x, i, l) => `<span class="par">${x}${i < l.length - 1 ? '&nbsp;·' : ''}</span>`).join(' ') + obs.join('');
    };
    const linhaPeca = (p) => `<tr>
          <td>${idDaPeca(p)}${p.etiqueta && p.item_seq != null ? `<span class="doitem">item ${p.item_seq}</span>` : ''}</td>
          <td class="n forte">${cm(p.largura_cm)} × ${cm(p.altura_cm)}</td>
          <td class="c">${p.instalada ? '<b>instalada</b>' : (p.guardada ? 'na expedição' : (p.embalada ? 'embalada' : (p.montada ? 'montada' : '<span class="sec2">em produção</span>')))}</td>
          <td class="c"><span class="cx"></span></td><td class="c" style="white-space:nowrap">${p.instalada ? `<b title="instalada em ${esc(p.instalada_em || '')}${p.instalada_por ? ` · baixa por ${esc(p.instalada_por)}` : ''}">${esc(String(p.instalada_em || '').slice(0, 5))}</b>` : '<span class="cx"></span>'}<input type="checkbox" class="no-print" data-acao="inst-peca" data-id="${Number(p.id)}"${p.instalada ? ' checked' : ''} title="Baixa da instalação desta peça (marcada = instalada)" style="margin:0 0 0 4px;vertical-align:middle"></td></tr>`;
    // 09/12/2026 — no PAPEL a especificação fica na MESMA folha das peças a que ela vale: cada bloco — o cômodo, ou o
    // pedaço dele que cabe numa folha — é um <tbody class="blk"> que não se divide entre duas folhas (`break-inside:
    // avoid`, producao.html). O cômodo maior que uma folha é dividido, e cada pedaço repete o cômodo e a especificação
    // ("continuação"). A conta é em "linhas de peça" (≈ 9 mm no A4, onde cabem ≈ 30 debaixo do cabeçalho da tabela):
    // o bloco vai até BLOCO_MAX, contando a especificação pelo tamanho do texto (2 a 4 linhas) com folga
    const BLOCO_MAX = 27;
    // as linhas da especificação: os pares (≈ 95 caracteres por linha — o par não se parte, a linha enche menos) e a
    // observação, que tem linha própria
    const altDaSpec = (spec) => {
      const [pares, ...obs] = String(spec).split('<span class="obs">');
      const linhas = (h, n) => Math.ceil(h.replace(/<[^>]*>|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().length / n);
      return 1 + 0.45 * (linhas(pares, 95) + obs.reduce((s, o) => s + Math.max(1, linhas(o, 110)), 0));
    };
    const blocosDoComodo = (comodo, grupos, unica) => {
      const n = grupos.reduce((s, g) => s + g.pecas.length, 0);
      const linhaComodo = (cont) => (comodo ? `<tr class="grupo"><th colspan="5"><span class="rot">${rotComodo()}</span>${esc(comodo)} <span class="sec2">· ${cont ? `continuação — ${n} peça(s) no ${rotComodo().toLowerCase()}` : `${n} peça(s)`}</span></th></tr>` : '');
      // os itens do rótulo são os das peças DESTE pedaço (o grupo pode juntar itens iguais: 166 e 167)
      const linhaSpec = (pecas, spec, cont) => (unica ? '' : `<tr class="item"><td colspan="5"><b>${rotuloDosItens(pecas.map((p) => p.item_seq))}</b>${cont ? ' <span class="sec2">(continuação)</span>' : ''} · ${spec}</td></tr>`);
      const vazio = comodo ? 1 : 0;
      const blocos = [];
      let atual = null;
      const abrir = () => { atual = { html: linhaComodo(blocos.length > 0), alt: vazio }; blocos.push(atual); };
      abrir();
      for (const g of grupos) {
        const alt = unica ? 0 : altDaSpec(g.spec);
        let i = 0;
        while (i < g.pecas.length) {
          // a especificação nunca fica sozinha no fim de um bloco: com ela vai ao menos uma peça
          if (atual.alt > vazio && atual.alt + alt + 1 > BLOCO_MAX) abrir();
          const fatia = g.pecas.slice(i, i + Math.max(1, Math.floor(BLOCO_MAX - atual.alt - alt)));
          atual.html += linhaSpec(fatia, g.spec, i > 0) + fatia.map(linhaPeca).join('');
          atual.alt += alt + fatia.length;
          i += fatia.length;
          if (i < g.pecas.length) abrir();
        }
      }
      return blocos.map((b) => `<tbody class="blk">${b.html}</tbody>`).join('');
    };
    const blocos = partes.map((parte, i) => {
      const a = parte.andamento;
      // a parte inteira com a mesma especificação: ela sai UMA vez, no cabeçalho da tabela (repete a cada folha);
      // senão, uma linha de especificação a cada grupo de peças seguidas iguais (o mesmo jeito da Montagem)
      const specs = new Set(parte.comodos.flatMap((c) => c.pecas.map((id) => { const p = peca(id); return p ? especDaPeca(p) : null; })).filter(Boolean));
      const unica = specs.size === 1 ? [...specs][0] : null;
      const comodos = parte.comodos.map((c) => {
        const grupos = [];
        for (const id of c.pecas) {
          const p = peca(id);
          if (!p) continue;
          const spec = especDaPeca(p);
          const g = grupos[grupos.length - 1];
          if (g && g.spec === spec) g.pecas.push(p); else grupos.push({ spec, pecas: [p] });
        }
        return blocosDoComodo(c.comodo, grupos, unica);
      }).join('');
      const parcial = parte.prontas < parte.pecas;
      const inst = parcial ? instDasPecas(parte) : ((parte.separacao && parte.separacao.instalacao) || []);
      const material = inst.length ? `<h2>Material de instalação ${temPartes() ? `da ${esc(parte.parte)}` : 'do pedido'} — separar SÓ quando ${temPartes() ? 'a parte' : 'o pedido'} sair para instalar</h2>
        <table><thead><tr><th>Material</th><th class="n" style="width:92px">Quantidade</th><th style="width:44px">Un.</th><th style="width:180px">Observação</th><th class="c" style="width:62px">Separado</th><th style="width:88px">REAL usado</th><th style="width:88px">REAL devolvido</th></tr></thead>
        <tbody>${inst.map((m) => `<tr><td><b>${esc(m.nome)}</b>${m.sku ? ` <span class="etq" style="font-weight:500">${esc(m.sku)}</span>` : ''}</td><td class="n forte">${m.faixa != null ? `${qtd(m.faixa)} a ${qtd(m.qtd)}` : qtd(m.qtd)}</td><td>${esc(m.un || '')}</td><td class="sec2">${m.faixa != null ? 'varia com a medida de cada peça — confira' : ''}${esc(m.obs || '')}${m.origem === 'nucleo' ? `${m.obs ? ' · ' : ''}pela receita do Núcleo` : ''}</td><td class="c"><span class="cx"></span></td><td></td><td></td></tr>`).join('')}</tbody></table>
        <div class="nota">${parcial ? `Só o material das ${parte.prontas} peça(s) desta lista (o kit de cada Estrutura × as peças dela). ` : ''}Quantidade calculada peça a peça (as garras, pela largura de cada peça). O que voltar da obra é anotado em “REAL devolvido” e lançado no planejado × consumido.</div>`
        : `<div class="nota">Nenhum material de instalação cadastrado para as peças ${temPartes() ? 'desta parte' : 'do pedido'} (o destino “instalação” de cada componente é marcado na Estrutura do Produto).</div>`;
      const nComodos = parte.comodos.filter((c) => c.comodo).length;
      const situacao = (a.na_expedicao ? 'toda na expedição' : (a.pronta ? 'PRONTA — todas embaladas' : `embaladas ${a.embaladas} de ${parte.pecas}`)) + (parte.instaladas ? ` · instaladas ${parte.instaladas}` : '');
      // a baixa da instalação da parte inteira (as peças desta lista que ainda não têm a baixa) — só na tela
      const naoInst = parte.comodos.flatMap((c) => c.pecas).filter((id) => { const p = peca(id); return p && !p.instalada; });
      const baixaInst = naoInst.length ? `<div class="no-print" style="margin:2px 0 6px"><button class="mini" data-acao="inst-parte" data-parte="${esc(parte.parte)}" data-ids="${naoInst.join(',')}">Baixa da instalação: as ${naoInst.length} peça(s) ${temPartes() ? 'desta parte ' : ''}nesta lista foram instaladas</button> <span class="sec2">(ou marque peça a peça na coluna Instalada)</span></div>` : '';
      return `<div class="sec${i && d.resumo.pecas > 40 ? ' quebra' : ''}"><span class="g">${esc(String(parte.parte).toUpperCase())}</span><span class="d">${temPartes() ? `${parte.rodada}ª a entregar · ` : ''}${parcial ? `${parte.prontas} de ${parte.pecas} peça(s) — ${oQue} = ${parte.prontas} volume(s)` : `${parte.pecas} peça(s) = ${parte.pecas} volume(s)`}${nComodos ? ` · ${nComodos} ${rotComodo().toLowerCase()}(s)` : ''}</span>
          <span class="dir">${situacao}</span></div>${baixaInst}
        <table><thead>${unica ? `<tr class="item"><th colspan="5"><span class="rot">${temPartes() ? 'Todas as peças desta parte' : 'Todas as peças do pedido'}</span>${unica}</th></tr>` : ''}<tr><th style="width:104px">Etiqueta</th><th class="n" style="width:118px">Medida L × A (cm)</th><th class="c" style="width:92px">Situação</th><th class="c" style="width:58px">Saiu</th><th class="c" style="width:62px">Instalada</th></tr></thead>
        ${comodos}</table>
        ${material}
        ${visto(['Material separado por (almoxarifado)', 'Data', 'Conferido e recebido por (instalador)', 'Visto'])}`;
    }).join('');
    return `${bloco(estado.parte ? { sub: `${estado.parte} · romaneio e material de instalação` } : null)}
      ${quadroDoCliente()}
      ${faixaDoPlano()}
      ${(() => {
        // quais peças entram e a baixa da instalação (só na tela); a nota IMPRESSA diz o que ficou de fora
        const nInst = (d.pecas || []).filter((p) => p.instalada).length;
        const opc = (v, t) => `<option value="${v}"${modo === v ? ' selected' : ''}>${t}</option>`;
        const ctrl = `<span class="no-print" style="display:inline-flex;gap:12px;align-items:center;flex-wrap:wrap;margin-left:6px;font-weight:600">
          <label>Peças: <select id="sel-entrega-pecas">${opc('todas', 'todas')}${opc('montadas', 'só as já montadas')}${opc('embaladas', 'só as já embaladas')}</select></label>
          <label style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="cx-sem-inst"${semInst ? ' checked' : ''}> deixar de fora as já instaladas (${nInst})</label>
          ${estado.ultimaInst ? `<button class="mini" data-acao="inst-desfazer">desfazer a última baixa da instalação (${estado.ultimaInst.ids.length} peça(s))</button>` : ''}</span>`;
        let instFora = 0; let naoProntas = 0; let m = 0;
        for (const parte of todas) for (const c of parte.comodos) for (const id of c.pecas) {
          const p = peca(id); m += 1;
          if (p && semInst && p.instalada) instFora += 1; else if (p && !pronta(p)) naoProntas += 1;
        }
        const n = partes.reduce((s, p) => s + p.prontas, 0);
        if (n === m) return `<div class="nt instr no-print"><span class="sinal">PEÇAS</span><div>Mostrando <b>todas as ${m} peça(s)</b>${nInst ? ` — ${nInst} já com a baixa da instalação (coluna Instalada)` : ''}. Depois da instalação, dê a baixa na coluna <b>Instalada</b> (ou no botão da parte): com "deixar de fora as já instaladas", a próxima impressão leva só as peças novas.${ctrl}</div></div>`;
        const fora = [instFora ? `${instFora} já instalada(s)` : '', naoProntas ? `${naoProntas} ainda na produção (não ${modo === 'montadas' ? 'montada' : 'embalada'}s)` : ''].filter(Boolean);
        return `<div class="nt instr"><span class="sinal">NESTA IMPRESSÃO</span><div>Esta impressão traz <b>só as ${n} peça(s) ${oQue}</b>, de ${m}${fora.length ? ` — ficaram de fora: ${fora.join('; ')}` : ''}.${ficaramFora.length ? ` Sem nenhuma peça nesta impressão: <b>${esc(ficaramFora.join(', '))}</b>.` : ''}${ctrl}</div></div>`;
      })()}
      ${avisos(d.avisos)}
      ${comoFazer([
    `<b>${temPartes() ? 'Uma parte por entrega.' : 'O pedido numa entrega.'}</b> Confira pela etiqueta cada volume que sai — a lista diz de que ${rotComodo().toLowerCase()} é cada peça.`,
    '<b>Antes de instalar, leia a linha de cada grupo de peças</b>: ela traz tudo o que foi vendido — acionamento e lado do comando, altura do comando, local de instalação, cores, bandô ou box, observação.',
    `<b>Só agora</b> separe o material de instalação ${temPartes() ? 'da parte' : 'do pedido'} (a lista no fim): ele não foi para a produção.`,
    'Na volta, anote o que foi <b>usado</b> e o que foi <b>devolvido</b>, e marque a peça instalada.',
    temPartes() ? 'A agenda e a baixa da entrega são feitas na <b>Logística</b>, por parte (Expedição → Por partes).' : 'A agenda e a baixa da entrega são feitas na <b>Logística</b> (Expedição).',
  ])}
      ${legendaDasPartes()}
      ${blocos || atencao(todas.length ? `Nenhuma peça ${esc(oQue)} agora — mude a escolha de "Peças" (ou desmarque "deixar de fora as já instaladas") para ver o romaneio inteiro.` : 'Nenhuma parte com este nome neste pedido.')}
      ${fim()}`;
  }

  // ── PLANEJADO × CONSUMIDO — o apontamento do que foi gasto de verdade ────────────────────────
  // "12,5" e "1.234,5" (vírgula decimal) ou "12.5" (ponto decimal, sem vírgula); vazio = null; lixo = NaN
  // "1.250" (mil duzentos e cinquenta ou 1,25?) é ambíguo = inválido — a MESMA regra do servidor (`plano-emitido.js numero`)
  const lerNumero = (v) => {
    const t = String(v == null ? '' : v).replace(/\s/g, '');
    if (!t) return null;
    if (/^\d+$/.test(t)) return Number(t);
    if (/^\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return NaN;
    if (/^\d+\.\d+$/.test(t)) return Number(t);
    return NaN;
  };
  const paraOCampo = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));
  const casasDe = (un) => (un === 'm' ? 2 : (un === 'barra' || un === 'un' ? 0 : 2));
  const unTxt = (un, n) => (un === 'barra' ? (Number(n) === 1 ? 'barra' : 'barras') : un);
  /** o desvio de uma linha com o consumido que está no campo (gravado ou digitado agora) */
  function desvioDaLinha(l, consumidoTxt, motivoTxt) {
    const c = lerNumero(consumidoTxt);
    if (c == null) return { html: '<span class="sec2">pendente</span>', classe: 'pendente' };
    if (Number.isNaN(c) || c < 0) return { html: `${sit('andando', 'número inválido')}<div class="sec2">use vírgula nos decimais, sem ponto de milhar (1250 ou 12,5)</div>`, classe: 'fora' };
    const dv = Math.round((c - l.planejado) * 1000) / 1000;
    const p = l.planejado > 0 ? Math.round((dv / l.planejado) * 1000) / 10 : (c > 0 ? 100 : 0);
    const fora = Math.abs(dv) > (l.planejado > 0 ? (l.planejado * Number(l.tolerancia_pct || 0)) / 100 : 0) + 1e-9;
    const sinal = (x) => (x > 0 ? '+' : (x < 0 ? '−' : ''));
    const texto = `${sinal(dv)}${num(Math.abs(dv), casasDe(l.unidade))} <span class="sec2">(${sinal(p)}${num(Math.abs(p), 1)}%)</span>`;
    const semMotivo = fora && (estado.consumo.parametros || {}).exigir_motivo !== false && !String(motivoTxt || '').trim();
    return { html: `${texto}<div>${fora ? sit('andando', dv > 0 ? 'ACIMA' : 'ABAIXO') : sit('pronta', 'OK')}${semMotivo ? ' <span class="difere">falta o motivo</span>' : ''}</div>`, classe: fora ? 'fora' : 'ok' };
  }
  /** nível do quadro: resumido por pedido (padrão) ou detalhado (rolo a rolo, parte a parte) */
  const consumoResumido = () => ((estado.consumo && estado.consumo.parametros) || {}).nivel !== 'detalhado';
  /** "a mais ( + ) ou a menos ( − )" que corresponde ao usado que está no campo: '' = não informado */
  const diferencaTxt = (l, consumidoTxt) => {
    const c = lerNumero(consumidoTxt);
    if (c == null || Number.isNaN(c)) return '';
    const dv = Math.round((c - Number(l.planejado)) * 1000) / 1000;
    return dv === 0 ? '0' : `${dv > 0 ? '+' : '−'}${String(Math.abs(dv)).replace('.', ',')}`;
  };
  const valorDoCampo = (l, campo) => {
    const ed = estado.sujo.get(`${l.etapa}|${l.chave}`);
    return ed && ed[campo] !== undefined ? ed[campo] : (campo === 'motivo_id' ? (l.motivo_id != null ? String(l.motivo_id) : '') : (campo === 'obs' ? (l.obs || '') : paraOCampo(l[campo])));
  };
  function linhaDoConsumo(l, motivos) {
    const k = `${l.etapa}|${l.chave}`;
    const dt = l.detalhe || {};
    const resumido = consumoResumido();
    const detalhe = l.etapa === 'tecido' ? (dt.rolo != null ? `${dt.faixas} faixa(s) · ${dt.pecas} peça(s) · sobra prevista no rolo ${num(dt.ponta_m)} m`
      : (dt.faixas != null ? `${dt.rolos != null ? `${dt.rolos} rolo(s)${dt.metros_rolo ? ` de ${num(dt.metros_rolo, 0)} m` : ''} · ` : ''}${dt.faixas} faixa(s) · ${dt.pecas} peça(s)` : `${dt.pecas != null ? `${dt.pecas} peça(s) fora do plano` : ''}`))
      : (l.etapa === 'perfis' ? `${resumido ? `${dt.cortes} corte(s) · ${num(dt.metros)} m` : `${dt.cortes} corte(s) · ${num(dt.metros)} m cortados · sobra prevista ${num(dt.sobra_m)} m`}${dt.sobra_minima_cm != null ? ` · volta ao estoque a sobra de ${cm(dt.sobra_minima_cm)} cm ou mais (${num(dt.sobra_guardar_m)} m no plano)` : ''}` : `${dt.pecas != null ? `${dt.pecas} peça(s)` : ''}${dt.linhas_juntas > 1 ? ` · em ${dt.linhas_juntas} partes` : ''}${dt.origem === 'nucleo' ? ' · pela receita do Núcleo' : ''}`);
    const dv = desvioDaLinha(l, valorDoCampo(l, 'consumido'), valorDoCampo(l, 'motivo_id'));
    const m = valorDoCampo(l, 'motivo_id');
    const campo = (nome, largura) => `<input type="text" inputmode="decimal" data-campo="${nome}" value="${esc(valorDoCampo(l, nome))}" style="width:${largura}px" autocomplete="off">`;
    return `<tr data-ap="${esc(k)}" class="${estado.sujo.has(k) ? 'sujo ' : ''}${dv.classe}">
      <td><b>${esc(l.descricao)}</b>${detalhe ? `<div class="sec2">${detalhe}</div>` : ''}${l.de_outra_versao ? `<div class="difere">Lançado na versão ${l.de_outra_versao.versao} do plano: ${num(l.de_outra_versao.consumido, casasDe(l.unidade))} ${esc(unTxt(l.unidade, l.de_outra_versao.consumido))} (o planejado era ${num(l.de_outra_versao.planejado, casasDe(l.unidade))})${l.de_outra_versao.por ? ` · ${esc(l.de_outra_versao.por)}` : ''}. Esta linha MUDOU na reemissão — confira e lance de novo.</div>` : ''}</td>
      <td class="n forte">${num(l.planejado, casasDe(l.unidade))} <small>${esc(unTxt(l.unidade, l.planejado))}</small></td>
      ${resumido ? `<td class="n"><input type="text" data-campo="delta" value="${esc(diferencaTxt(l, valorDoCampo(l, 'consumido')))}" style="width:74px" autocomplete="off" placeholder="+ ou −" aria-label="A mais ou a menos que o planejado"></td>` : ''}
      <td class="n">${campo('consumido', 66)}</td>
      ${resumido ? '' : `<td class="n">${campo('sobra', 58)}</td>`}
      <td class="n dv">${dv.html}</td>
      <td><select data-campo="motivo_id"><option value=""></option>${motivos.map((x) => `<option value="${x.id}"${String(x.id) === String(m) ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></td>
      <td><input type="text" data-campo="obs" maxlength="300" value="${esc(valorDoCampo(l, 'obs'))}" style="width:100%" autocomplete="off"></td>
      <td class="sec2 quem">${l.por ? `${esc(l.por)}<br>${esc(quando(l.quando))}` : ''}</td>
      <td class="no-print c" style="white-space:nowrap"><button class="mini" data-acao="ap-igual" title="O consumido foi igual ao planejado">= plano</button>${l.situacao !== 'pendente' || l.de_outra_versao ? ` <button class="mini" data-acao="ap-desfazer" title="Apagar este lançamento (volta a pendente)">${l.de_outra_versao ? 'apagar o antigo' : 'desfazer'}</button>` : ''}</td></tr>`;
  }
  function docConsumo() {
    const d = estado.d; const c = estado.consumo;
    if (!c) {
      if (estado.msgConsumo && estado.msgConsumo.erro) return `${bloco()}${faixaDoPlano()}<div class="nt atencao"><span class="sinal">NÃO CARREGOU</span><div>Não consegui carregar o planejado × consumido: ${esc(estado.msgConsumo.texto)}<div class="no-print" style="margin-top:6px"><button class="btn" data-acao="consumo-recarregar" style="padding:5px 12px;font-size:11.5px">Tentar de novo</button></div></div></div>`;
      return `${bloco()}${faixaDoPlano()}<div class="nota" style="padding:30px;text-align:center">Carregando o planejado × consumido…</div>`;
    }
    const T = c.totais || {}; const par = c.parametros || {}; const tol = par.tolerancia_pct || {};
    const motivos = c.motivos || [];
    const tolDaEtapa = { tecido: tol.tecido, perfis: tol.perfil, producao: tol.componente, instalacao: tol.componente };
    const resumido = consumoResumido();
    const oQueLancar = resumido ? {
      tecido: 'Por tecido e largura de rolo, no pedido inteiro: os metros realmente cortados. Cortou a mais que o plano? Digite só a diferença em “a mais”.',
      perfis: 'Por perfil, no pedido inteiro: as barras que saíram do estoque (número inteiro).',
      producao: 'Por componente, no pedido inteiro: o que foi usado de verdade na montagem.',
      instalacao: 'Por material, no pedido inteiro: o que foi usado na obra.',
    } : {
      tecido: 'Por ROLO: os metros realmente puxados do rolo; em "sobra", o que voltou ao estoque.',
      perfis: 'Por PERFIL: as barras que saíram do estoque (número inteiro); em "sobra", as sobras guardadas (cm, somadas).',
      producao: `Por componente${temPartes() ? ', parte a parte' : ''}: o que foi usado de verdade na montagem; em "sobra", o que voltou da caixa.`,
      instalacao: `Por material${temPartes() ? ', parte a parte' : ''}: o que foi usado na obra; em "sobra", o que voltou.`,
    };
    const etapas = (c.etapas || []).map((e) => {
      const grupos = new Map();
      for (const l of e.linhas) { const g = l.grupo || ''; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(l); }
      const corpo = [...grupos.entries()].map(([g, linhas]) => `${g ? `<tr class="grupo"><th colspan="9">${esc(g)} <span class="sec2">· ${linhas.filter((l) => l.situacao !== 'pendente').length} de ${linhas.length} lançada(s)</span></th></tr>` : ''}${linhas.map((l) => linhaDoConsumo(l, motivos)).join('')}`).join('');
      const tot = (e.unidades || []).map((u) => `planejado ${num(u.planejado, casasDe(u.unidade))} ${esc(unTxt(u.unidade, u.planejado))}${u.planejado_apontado > 0 ? ` · nas lançadas: ${num(u.consumido, casasDe(u.unidade))} de ${num(u.planejado_apontado, casasDe(u.unidade))}${u.desvio_pct != null ? ` (${u.desvio > 0 ? '+' : (u.desvio < 0 ? '−' : '')}${num(Math.abs(u.desvio_pct), 1)}%)` : ''}` : ''}`).join(' · ');
      return `<div class="sec"><span class="g">${esc(String(e.nome).toUpperCase())}</span><span class="d">${e.totais.apontadas} de ${e.totais.linhas} lançada(s) · tolerância ${num(tolDaEtapa[e.etapa] || 0, 1)}%</span><span class="dir">${tot}</span></div>
        <div class="nota">${oQueLancar[e.etapa] || ''} <button class="mini no-print" data-acao="ap-igual-etapa" data-etapa="${esc(e.etapa)}">Preencher as pendentes desta etapa = plano</button></div>
        <table class="ap"><thead><tr><th${resumido ? ' style="width:36%"' : ''}>Material</th><th class="n" style="width:104px">Planejado</th>${resumido ? '<th class="n" style="width:92px">A mais ( + ) ou a menos ( − )</th><th class="n" style="width:84px">Usado de fato</th>' : '<th class="n" style="width:84px">Consumido</th><th class="n" style="width:74px">Sobra que voltou</th>'}<th class="n" style="width:104px">${resumido ? 'Diferença' : 'Desvio'}</th><th style="width:170px">Motivo${resumido ? '' : ' do desvio'}</th><th>Observação</th><th style="width:86px">Lançado por</th><th class="no-print" style="width:118px"></th></tr></thead>
        <tbody>${corpo}</tbody></table>`;
    }).join('');
    const orfaos = (c.orfaos || []).length ? `<h2>Lançamentos de linhas que saíram do plano</h2>
      <div class="nota">O plano foi reemitido e estas linhas não existem mais nele (o rolo ou o material mudou). O lançamento ficou guardado; apague o que não vale mais.</div>
      <table><thead><tr><th>Etapa</th><th>Material</th><th class="n">Planejado (na época)</th><th class="n">Consumido</th><th>Motivo · observação</th><th>Lançado por</th><th class="no-print"></th></tr></thead>
      <tbody>${c.orfaos.map((o) => `<tr data-orfao="${esc(`${o.etapa}|${o.chave}`)}"><td>${esc(o.etapa)}</td><td>${esc(o.descricao)}</td><td class="n">${o.planejado != null ? `${num(o.planejado, casasDe(o.unidade))} ${esc(o.unidade)}` : '—'}</td><td class="n forte">${num(o.consumido, casasDe(o.unidade))} ${esc(o.unidade)}</td><td class="sec2">${esc([o.motivo, o.obs].filter(Boolean).join(' · '))}</td><td class="sec2">${esc(o.por || '')} ${esc(quando(o.quando || ''))}</td><td class="no-print c"><button class="mini" data-acao="ap-desfazer-orfao">apagar</button></td></tr>`).join('')}</tbody></table>` : '';
    const tecido = ((c.etapas || []).find((e) => e.etapa === 'tecido') || { unidades: [] }).unidades.find((u) => u.unidade === 'm');
    const msg = estado.msgConsumo ? `<div class="nt ${estado.msgConsumo.erro ? 'atencao' : 'instr'} no-print"><span class="sinal">${estado.msgConsumo.erro ? 'NÃO GRAVOU' : 'GRAVADO'}</span><div>${esc(estado.msgConsumo.texto)}</div></div>` : '';
    return `${bloco()}
      ${faixaDoPlano()}
      ${estado.admin ? `<div class="no-print" style="margin:6px 0 10px"><a class="btn" href="custo-real.html?pedido=${encodeURIComponent(estado.pedido)}" style="padding:5px 12px;font-size:11.5px;text-decoration:none">Custo real da matéria-prima (só administrador) →</a></div>` : ''}
      ${T.de_outra_versao ? `<div class="nt atencao"><span class="sinal">CONFIRA</span><div><b>${T.de_outra_versao} lançamento(s) foram feitos numa versão anterior do plano</b> e a linha deles mudou na reemissão (o rolo ou o perfil não é mais o mesmo). Estão marcados abaixo, como pendentes: confira e lance de novo — ou apague o antigo.</div></div>` : ''}
      ${c.emitido ? '' : '<div class="nt atencao no-print"><span class="sinal">ATENÇÃO</span><div>O plano deste pedido <b>ainda não foi emitido</b>. O primeiro lançamento emite a <b>versão 1</b>: é contra ela, parada, que o consumido é comparado.</div></div>'}
      <div class="kpis">
        ${kpi('Linhas lançadas', `${T.apontadas || 0}<small> / ${T.linhas || 0}</small>`, `${T.pendentes || 0} pendente(s)`)}
        ${kpi('Fora da tolerância', T.fora_da_tolerancia || 0, 'consumido acima ou abaixo do planejado')}
        ${kpi('Sem o motivo', T.sem_motivo || 0, par.exigir_motivo === false ? 'o motivo não é obrigatório' : 'fora da tolerância exige o motivo')}
        ${tecido ? kpi(resumido ? 'Tecido do pedido' : 'Tecido (rolos lançados)', tecido.planejado_apontado > 0 ? `${num(tecido.consumido)}<small> m de ${num(tecido.planejado_apontado)} m</small>` : `${num(tecido.planejado)}<small> m planejados</small>`, tecido.desvio_pct != null ? `desvio ${tecido.desvio > 0 ? '+' : (tecido.desvio < 0 ? '−' : '')}${num(Math.abs(tecido.desvio_pct), 1)}% · sobra devolvida ${num(tecido.sobra)} m` : (resumido ? 'nada lançado ainda' : 'nenhum rolo lançado')) : kpi('Plano', c.emissao ? `v${c.emissao.versao}` : '—', c.emissao ? quando(c.emissao.quando) : 'não emitido')}
      </div>
      <div${resumido ? ' class="no-print"' : ''}>${comoFazer(resumido ? [
    'Este quadro é <b>do pedido inteiro</b>: uma linha por material. <b>Planejado</b> é o plano emitido.',
    'A produção avisa o PCP <b>do que saiu diferente</b> do plano (o tecido cortado a mais, a barra a mais, o componente que faltou). Digite a diferença em <b>a mais ( + ) ou a menos ( − )</b> — ou o total em <b>usado de fato</b>.',
    'O resto saiu como planejado? Use <b>“O que não foi informado saiu conforme o plano”</b> e grave. Lançar de novo <b>corrige</b> o lançamento anterior.',
    `Diferença além da tolerância (tecido ${num(tol.tecido || 0, 1)}% · perfil ${num(tol.perfil || 0, 1)}% · componente ${num(tol.componente || 0, 1)}%) pede o <b>motivo</b>.`,
  ] : [
    '<b>Planejado</b> é o plano emitido do pedido. <b>Consumido</b> é o que saiu do estoque de verdade — copie os campos “REAL” anotados nos documentos de corte, de montagem e de entrega.',
    'Foi igual ao plano? Use <b>= plano</b> na linha (ou o botão da etapa). Lançar de novo <b>corrige</b> o lançamento anterior.',
    `Desvio além da tolerância (tecido ${num(tol.tecido || 0, 1)}% · perfil ${num(tol.perfil || 0, 1)}% · componente ${num(tol.componente || 0, 1)}%) pede o <b>motivo</b>. Sobra de tecido menor que ${num((par.sobra_minima || {}).tecido_m || 0)} m não volta ao estoque: é perda.`,
  ])}</div>
      ${msg}
      ${resumido && (T.pendentes || 0) > 0 ? '<div class="no-print" style="margin:6px 0"><button class="btn" data-acao="ap-igual-tudo">O que não foi informado saiu conforme o plano</button> <span class="sec2">preenche as linhas em branco com o planejado — depois é só gravar</span></div>' : ''}
      <div class="ap-barra no-print" id="ap-barra"><span id="ap-pend">${estado.sujo.size ? `<b>${estado.sujo.size}</b> lançamento(s) por gravar` : 'Nenhuma alteração por gravar'}</span><button class="btn btn-red" data-acao="ap-gravar"${estado.sujo.size ? '' : ' disabled'}>Gravar os lançamentos</button><button class="btn" data-acao="ap-descartar"${estado.sujo.size ? '' : ' disabled'}>Descartar</button><a class="btn" href="index.html#consumo" target="_blank" rel="noopener">Relatório do período</a></div>
      ${etapas || atencao('Este pedido não tem linhas planejadas (o Núcleo de Produtos não respondeu o plano).')}
      ${orfaos}
      ${visto(['Lançado por', 'Data', 'Conferido por (PCP)', 'Visto'])}
      ${fim()}`;
  }

  // ── LISTA DE COMPRA ──────────────────────────────────────────────────────────────────────────
  function docCompra() {
    const d = estado.d; const c = d.compra;
    const rolos = c.tecido.reduce((s, t) => s + (t.n_rolos || 0), 0);
    const metrosComprar = c.tecido.reduce((s, t) => s + (Number(t.metros_a_comprar) || 0), 0);
    const metrosPlano = c.tecido.reduce((s, t) => s + (Number(t.metros) || 0), 0);
    const barras = c.perfis.reduce((s, x) => s + x.n_barras, 0);
    const comEstoque = c.tecido.some((t) => t.rolos_fisicos);
    const comprarDe = (t) => (t.rolos_fisicos
      ? (t.n_rolos_comprar ? `${t.n_rolos_comprar} rolo(s) de ${num(t.metros_rolo, 0)} m${t.metros_rolo_origem === 'padrao' ? ' *' : ''}` : '<span class="ok">nada — o estoque cobre</span>')
      : (t.n_rolos != null ? `${t.n_rolos} rolo(s) de ${num(t.metros_rolo, 0)} m${t.metros_rolo_origem === 'padrao' ? ' *' : ''}` : '—'));
    const doEstoque = (t) => (t.rolos_fisicos && t.n_rolos_estoque ? `<b>${t.n_rolos_estoque} rolo(s)</b> · ${num(t.metros_estoque)} m<div class="sec2" style="font-weight:400">${(t.rolos_estoque || []).map((r) => esc(r.codigo)).join(' · ')}</div>` : '—');
    const tecido = c.tecido.length ? `<h2>Tecido — ${comEstoque ? 'do estoque e a comprar' : 'comprar em rolos'}</h2>
      <table><thead><tr><th>Coleção · cor</th><th class="n">Largura do rolo</th>${comEstoque ? '<th class="n">Do estoque de tecido</th>' : ''}<th class="n">Comprar</th><th class="n">Metros a comprar</th><th class="n">No plano de corte</th><th class="n">Sobra nas pontas</th></tr></thead>
      <tbody>${c.tecido.map((t) => `<tr><td><b>${esc(t.colecao)}</b>${t.cor ? ` · ${esc(t.cor)}` : ''}</td><td class="n forte">${num(t.largura_rolo)} m</td>${comEstoque ? `<td class="n">${doEstoque(t)}</td>` : ''}<td class="n forte">${comprarDe(t)}</td><td class="n forte">${num(t.metros_a_comprar)} m</td><td class="n">${num(t.metros)} m</td><td class="n">${t.ponta_m != null ? `${num(t.ponta_m)} m` : '—'}</td></tr>`).join('')}</tbody></table>
      ${c.tecido.some((t) => t.metros_rolo_origem === 'padrao') ? '<div class="nota">* Tamanho padrão do rolo: os metros por rolo desta largura não estão cadastrados no Núcleo de Produtos (Cadastros → Tecidos (coleções)). Confirme o tamanho do rolo do fornecedor antes de comprar.</div>' : ''}` : '';
    const fora = (c.tecido_fora_do_plano || []).length ? `<h2>Tecido das peças fora do plano de corte</h2>
      <table><thead><tr><th>Coleção</th><th>Cor</th><th class="n">Largura do rolo</th><th class="n">Metros</th><th class="n">Peças</th></tr></thead>
      <tbody>${c.tecido_fora_do_plano.map((t) => `<tr><td><b>${esc(t.colecao || '—')}</b></td><td>${esc(t.cor || '—')}</td><td class="n">${t.largura_rolo ? `${num(t.largura_rolo)} m` : '—'}</td><td class="n forte">${num(t.metros)} m</td><td class="n">${t.pecas}</td></tr>`).join('')}</tbody></table>` : '';
    const perfis = c.perfis.length ? `<h2>Perfis e tubos — comprar em barras</h2>
      <table><thead><tr><th>Perfil</th><th class="n">Comprar</th><th class="n">Metros cortados</th><th class="n">Cortes</th><th class="n">Sobra</th></tr></thead>
      <tbody>${c.perfis.map((x) => `<tr><td><b>${esc(x.perfil)}</b></td><td class="n forte">${x.n_barras} barra(s) de ${num(x.barra_m)} m</td><td class="n">${num(x.metros)} m</td><td class="n">${x.cortes}</td><td class="n">${num(x.sobra_m)} m</td></tr>`).join('')}</tbody></table>` : '';
    const comp = c.componentes.length ? `<h2>Componentes — nas unidades da receita</h2>
      <div class="nota">Lista de materiais do Núcleo de Produtos (códigos e unidades de compra), somada no pedido. Os perfis aparecem aqui pelo consumo da receita; para comprar perfil, valem as <b>barras</b> da tabela acima. A lista que a produção <b>separa</b>, com os nomes da bancada e o que é da instalação, está no documento <b>Separação</b>.</div>
      <table><thead><tr><th style="width:170px">Código</th><th>Componente</th><th class="n" style="width:110px">Quantidade</th><th style="width:48px">Un.</th></tr></thead>
      <tbody>${c.componentes.map((m) => `<tr><td class="etq" style="font-weight:500">${esc(m.sku || '—')}</td><td>${esc(m.descricao)}</td><td class="n forte">${qtd(m.qtd)}</td><td>${esc(m.un || '')}</td></tr>`).join('')}</tbody></table>` : '';
    const vazio = !tecido && !perfis && !comp ? atencao('A lista de materiais deste pedido não veio do Núcleo de Produtos.') : '';
    return `${bloco()}
      ${faixaDoPlano()}
      ${avisos(d.avisos)}
      <div class="kpis">
        ${comEstoque
    ? kpi('Tecido a comprar', `${c.tecido.reduce((n, t) => n + (t.rolos_fisicos ? (t.n_rolos_comprar || 0) : (t.n_rolos || 0)), 0)}<small> rolo(s)</small>`, `${num(metrosComprar)} m a comprar · ${c.tecido.reduce((n, t) => n + (t.n_rolos_estoque || 0), 0)} rolo(s) do estoque (${num(c.tecido.reduce((n, t) => n + (Number(t.metros_estoque) || 0), 0))} m) · ${num(metrosPlano)} m no plano`)
    : kpi('Tecido', rolos ? `${rolos}<small> rolo(s)</small>` : `${num(metrosPlano)}<small> m</small>`, rolos ? `${num(metrosComprar)} m a comprar · ${num(metrosPlano)} m no plano` : 'pelos metros do plano de corte')}
        ${kpi('Perfis e tubos', `${barras}<small> barra(s)</small>`, `${c.perfis.length} perfil(is)`)}
        ${kpi('Componentes', c.componentes.length, 'itens da lista de materiais')}
        ${kpi('Peças do pedido', d.resumo.pecas, `${d.resumo.itens} item(ns) · ${d.resumo.partes} parte(s)`)}
      </div>
      <div class="nt instr"><span class="sinal">COMO USAR</span><div>Esta lista é o que o pedido <b>consome</b>, sem descontar o estoque. A <b>solicitação de compra</b> sai pelo PCP → <b>Necessidade de materiais</b> → horizonte “Pedidos” → <b>${esc(d.pedido)}</b> → Requisitar ao Compras (desconta o saldo, quando o de-para com o Compras existe).</div></div>
      ${vazio}${tecido}${fora}${perfis}${comp}
      ${visto(['Conferido por (PCP)', 'Data', 'Recebido por (Compras)', 'Visto'])}
      ${fim()}`;
  }

  const RENDER = { partes: docPartes, separacao: docSeparacao, tecido: soOQueFalta(docTecido), perfis: soOQueFalta(docPerfis), montagem: docMontagem, entrega: docEntrega, consumo: docConsumo, compra: docCompra };

  // ── CONTROLE DE IMPRESSÃO — cada documento registra a sua (os que saem por parte, também por parte) ──
  function avisoDeImpressao() {
    const imp = estado.d.impressoes || {};
    const linhas = [];
    const doc = DOC(estado.doc);
    const reg = imp[estado.doc];
    const nome = doc.aba;
    const vez = (r) => `${r.vezes}× — última em ${esc(quando(r.ultima))}${r.por ? ` por ${esc(r.por)}` : ''}`;
    if (doc.porParte && reg) {
      const partes = reg.partes || {};
      const inteiro = partes[''];
      const daParte = estado.parte ? partes[estado.parte] : null;
      if (estado.parte && daParte) linhas.push(`O documento <b>${esc(nome)}</b> da <b>${esc(estado.parte)}</b> JÁ FOI impresso ${vez(daParte)}.`);
      if (inteiro) linhas.push(`O documento <b>${esc(nome)}</b> do <b>pedido inteiro</b> JÁ FOI impresso ${vez(inteiro)}.`);
      const outras = Object.keys(partes).filter((k) => k && k !== estado.parte);
      if (!estado.parte && outras.length) linhas.push(`Partes já impressas em separado: ${outras.map((k) => `${esc(k)} (${partes[k].vezes}×)`).join(', ')}.`);
    } else if (reg) {
      linhas.push(`O documento <b>${esc(nome)}</b> deste pedido JÁ FOI impresso ${vez(reg)}.`);
    }
    // o Plano de corte antigo (um documento só, por peça) também corta tecido e perfil
    if ((estado.doc === 'tecido' || estado.doc === 'perfis') && imp.plano_por_peca) {
      linhas.push(`O <b>Plano de corte por peça</b> deste pedido já foi impresso ${imp.plano_por_peca.vezes}× (última em ${esc(quando(imp.plano_por_peca.ultima))}) — confira se o corte já não foi feito por ele.`);
    }
    return linhas.length ? `<div class="nt atencao no-print" id="aviso-impressao"><span class="sinal">JÁ IMPRESSO</span><div>${linhas.join('<br>')}<br>Imprimir de novo fica registrado como REIMPRESSÃO e sai escrito na via.</div></div>` : '';
  }
  async function imprimirERegistrar() {
    if (estado.imprimindo) return; // duplo clique: uma via só
    // o plano de AGORA (não emitido) não é documento de bancada: reemita primeiro
    if (estado.d.emissao && estado.d.emissao.ao_vivo) {
      estado.recado = 'Este é o plano de AGORA, que não foi emitido. Para imprimir, reemita o plano (Visão geral) ou volte ao plano emitido.';
      render(); window.scrollTo(0, 0);
      return;
    }
    // ordem de entrega mexida (▲▼) e não gravada: o papel sairia numa ordem que não é a do plano
    if (estado.ordem) {
      estado.recado = 'A nova ORDEM DE ENTREGA das partes ainda não foi gravada. Grave ou cancele (Visão geral) antes de imprimir.';
      render(); window.scrollTo(0, 0);
      return;
    }
    estado.imprimindo = true;
    try {
      const r = await api('pcp/pedido/producao/impressao', { method: 'POST', body: { pedido: estado.pedido, doc: estado.doc, parte: DOC(estado.doc).porParte ? (estado.parte || null) : null } });
      // a 1ª impressão EMITE o plano (versão 1): recarrega para o papel já sair com a versão e o plano parado
      if (r && r.emitiu) await carregar();
      if (r && r.impressoes) estado.d.impressoes = r.impressoes;
      // a emissão falhou: o papel sai calculado na hora, SEM plano emitido (nem reserva de rolos) — dizer por quê
      if (r && r.falha_ao_emitir) estado.recado = `O plano NÃO foi emitido (${r.falha_ao_emitir}) — este documento saiu calculado na hora, sem versão e sem reservar os rolos. Imprima de novo em instantes para emitir.`;
    } catch (e) {
      // sem registro o documento sai do mesmo jeito — a produção não para por causa do log
      estado.recado = `Não consegui registrar a impressão (${e.message}) — o documento foi impresso SEM registro.`;
    }
    try {
      estado.emissao = agora();
      render(); // a via, a versão do plano e a hora da emissão saem no papel
      window.print();
    } finally { estado.imprimindo = false; }
  }

  // ── o que muda o PLANO (por partes, sequência, ordem das partes): grava e mostra o efeito ──
  async function aposMudarOPlano() {
    estado.ordem = null;
    // pedido já emitido: o plano emitido não muda sozinho — mostra o plano de agora com as diferenças
    await carregar({ aoVivo: !!(estado.d && estado.d.emissao) });
    render();
  }
  const moverNaOrdem = (parte, delta) => {
    const ordem = estado.ordem ? [...estado.ordem] : partesNaOrdem(true).map((p) => p.parte);
    const i = ordem.indexOf(parte); const j = i + delta;
    if (i < 0 || j < 0 || j >= ordem.length) return;
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    estado.ordem = ordem;
    render();
  };
  // 16/12/2026 (2026.12.16b) — A BAIXA DA INSTALAÇÃO (documento 4): marca (ou volta) as peças e redesenha — com "deixar de fora as
  // já instaladas", a peça marcada sai da lista; a última baixa pode ser desfeita no topo do documento
  async function darBaixaDaInstalacao(ids, instalada, desfazendo) {
    const out = await api('pcp/pedido/producao/instalacao', { method: 'PUT', body: { pedido: estado.pedido, pecas: ids, instalada } });
    const hoje = new Date().toLocaleDateString('pt-BR');
    for (const id of ids) {
      const p = peca(id);
      if (!p) continue;
      if (instalada && !p.instalada) { p.instalada_em = hoje; p.instalada_por = estado.usuario || null; }
      if (!instalada) { p.instalada_em = null; p.instalada_por = null; }
      p.instalada = instalada;
    }
    estado.ultimaInst = desfazendo || !out.alteradas ? null : { ids, instalada };
    estado.recadoSinal = 'INSTALAÇÃO';
    estado.recadoOk = desfazendo ? `Desfeito: ${out.alteradas} peça(s) ${instalada ? 'de novo com' : 'sem'} a baixa da instalação.`
      : (instalada ? `${out.alteradas} peça(s) com a baixa da instalação${out.ja_estavam ? ` (${out.ja_estavam} já tinham)` : ''}${estado.semInstaladas !== false ? ' — saíram da lista e ficam fora das próximas impressões' : ''}.`
        : `${out.alteradas} peça(s) voltaram a "não instalada" — entram de novo nas impressões.`);
    render();
  }
  async function comErro(fn) {
    try { estado.recado = ''; estado.recadoOk = ''; estado.recadoSinal = ''; await fn(); } catch (e) { estado.recado = e.message; render(); window.scrollTo(0, 0); }
  }
  const linhaDoConsumoPorChave = (k) => (estado.linhasConsumo || new Map()).get(k) || null;
  function pintarLinhaDoConsumo(tr) {
    const k = tr.getAttribute('data-ap'); const l = linhaDoConsumoPorChave(k);
    if (!l) return;
    const dv = desvioDaLinha(l, valorDoCampo(l, 'consumido'), valorDoCampo(l, 'motivo_id'));
    const cel = tr.querySelector('.dv'); if (cel) cel.innerHTML = dv.html;
    tr.className = `${estado.sujo.has(k) ? 'sujo ' : ''}${dv.classe}`;
  }
  function pintarBarraDoConsumo() {
    const b = $('#ap-barra'); if (!b) return;
    const n = estado.sujo.size;
    $('#ap-pend').innerHTML = n ? `<b>${n}</b> lançamento(s) por gravar` : 'Nenhuma alteração por gravar';
    b.querySelectorAll('button').forEach((x) => { x.disabled = !n; });
  }
  function preencherIgualAoPlano(tr) {
    const k = tr.getAttribute('data-ap'); const l = linhaDoConsumoPorChave(k);
    if (!l) return;
    const ed = estado.sujo.get(k) || {};
    ed.consumido = paraOCampo(l.planejado);
    estado.sujo.set(k, ed);
    const campo = tr.querySelector('input[data-campo="consumido"]'); if (campo) campo.value = ed.consumido;
    const dif = tr.querySelector('input[data-campo="delta"]'); if (dif) dif.value = '0';
    pintarLinhaDoConsumo(tr);
  }
  async function gravarConsumo() {
    const lancamentos = [];
    for (const [k, ed] of estado.sujo) {
      const l = linhaDoConsumoPorChave(k);
      if (!l) continue;
      const v = (campo) => valorDoCampo(l, campo);
      // linha pendente em que tudo foi apagado: não há o que lançar
      if (l.situacao === 'pendente' && !String(v('consumido')).trim() && !String(v('sobra')).trim() && !String(v('motivo_id')).trim() && !String(v('obs')).trim()) continue;
      const consumido = lerNumero(v('consumido')); const sobra = lerNumero(v('sobra'));
      lancamentos.push({ etapa: l.etapa, chave: l.chave, consumido: Number.isNaN(consumido) ? 'x' : consumido, sobra: Number.isNaN(sobra) ? 'x' : sobra, motivo_id: v('motivo_id') || null, obs: v('obs') || null });
    }
    if (!lancamentos.length) { estado.sujo.clear(); render(); return; }
    if (estado.gravando) return; // um envio por vez (duplo clique)
    estado.gravando = true;
    // o retrato do que foi ENVIADO: só sai do "por gravar" a linha que continua como foi enviada — o que o
    // operador digitou enquanto a resposta não chegava fica na tela, por gravar
    const enviado = new Map([...estado.sujo].map(([k, ed]) => [k, JSON.stringify(ed)]));
    let gravou = false; let eraEmitido = true;
    try {
      eraEmitido = !!estado.consumo.emitido;
      const r = await api('pcp/pedido/producao/consumo', { method: 'PUT', body: { pedido: estado.pedido, lancamentos } });
      guardarConsumo(r);
      for (const [k, antes] of enviado) if (estado.sujo.has(k) && JSON.stringify(estado.sujo.get(k)) === antes) estado.sujo.delete(k);
      estado.msgConsumo = { texto: `${r.gravados} lançamento(s) gravado(s).${estado.sujo.size ? ` Ainda há ${estado.sujo.size} linha(s) por gravar (digitadas durante a gravação).` : ''}` };
      gravou = true;
    } catch (e) {
      estado.msgConsumo = { erro: true, texto: e.message };
    } finally { estado.gravando = false; }
    render();
    // o 1º apontamento emitiu o plano: recarrega os documentos (uma falha AQUI não desfaz o que foi gravado)
    if (gravou && !eraEmitido) { try { await carregar(); render(); } catch (e) { /* o quadro já está gravado e na tela */ } }
  }
  function guardarConsumo(c) {
    estado.consumo = c;
    estado.linhasConsumo = new Map((c.etapas || []).flatMap((e) => e.linhas.map((l) => [`${l.etapa}|${l.chave}`, l])));
  }
  async function carregarConsumo() {
    guardarConsumo(await api('pcp/pedido/producao/consumo?pedido=' + encodeURIComponent(estado.pedido)));
  }
  async function desfazerConsumo(k) {
    const i = k.indexOf('|');
    const r = await api('pcp/pedido/producao/consumo', { method: 'DELETE', body: { pedido: estado.pedido, etapa: k.slice(0, i), chave: k.slice(i + 1) } });
    guardarConsumo(r);
    estado.sujo.delete(k);
    estado.msgConsumo = { texto: 'Lançamento apagado — a linha voltou a pendente.' };
    render();
  }

  // 07/12/2026 — a emissão RESERVA os rolos do estoque de tecido que o plano usa: diz quantos (e o aviso, se houver)
  function avisoDaReserva(r) {
    const te = r && r.tecido_estoque;
    if (!r || !r.emitido || !te) return;
    const partes = [];
    if (te.rolos_reservados) partes.push(`${te.rolos_reservados} rolo(s) do estoque de tecido reservado(s) para este pedido (${num(te.metros_reservados)} m).`);
    if (te.comprar && te.comprar.rolos) partes.push(`Faltam ${te.comprar.rolos} rolo(s) a comprar (${num(te.comprar.metros)} m) — veja a Lista de compra.`);
    if (r.aviso_estoque) partes.push(`ATENÇÃO: ${r.aviso_estoque}`);
    if (partes.length) { estado.recadoOk = `Plano emitido (versão ${r.versao}). ${partes.join(' ')}`; render(); window.scrollTo(0, 0); }
  }

  // 12/12/2026 — a comparação aberta é a do "replanejar só os perfis" (o tecido da emissão fica como está)
  const manterTecidoNaTela = () => !!(estado.d && estado.d.emissao && estado.d.emissao.ao_vivo && estado.d.emissao.manter_tecido);
  // emitir / reemitir: um clique = uma emissão (o duplo clique disputava a "versão 1")
  const umaVez = async (fn) => { if (estado.emitindo) return; estado.emitindo = true; try { await comErro(fn); } finally { estado.emitindo = false; } };
  const ACOES = {
    'inst-peca': (el) => comErro(() => darBaixaDaInstalacao([Number(el.getAttribute('data-id'))], !!el.checked)),
    'inst-parte': (el) => comErro(async () => {
      const ids = String(el.getAttribute('data-ids') || '').split(',').map(Number).filter((n) => n > 0);
      if (!ids.length || !window.confirm(`Dar a baixa da INSTALAÇÃO das ${ids.length} peça(s) de ${el.getAttribute('data-parte')} que estão nesta lista?\n\nElas ficam marcadas como instaladas e saem das próximas impressões deste documento (com "deixar de fora as já instaladas"). A peça que não foi instalada: desmarque depois na coluna Instalada (ou "desfazer a última baixa da instalação").`)) return;
      await darBaixaDaInstalacao(ids, true);
    }),
    'inst-desfazer': () => comErro(async () => { const u = estado.ultimaInst; if (u) await darBaixaDaInstalacao(u.ids, !u.instalada, true); }),
    emitir: () => umaVez(async () => { const r = await api('pcp/pedido/producao/emitir', { method: 'POST', body: { pedido: estado.pedido } }); await carregar(); render(); avisoDaReserva(r); }),
    reemitir: () => umaVez(async () => {
      const motivo = ($('#in-motivo') || {}).value || '';
      if (!motivo.trim()) throw new Error('Escreva o motivo da reemissão (fica registrado na versão nova do plano).');
      let r;
      try {
        r = await api('pcp/pedido/producao/emitir', { method: 'POST', body: { pedido: estado.pedido, motivo, ...(manterTecidoNaTela() ? { manter_tecido: true } : {}) } });
      } catch (err) {
        // o corte do tecido começou depois que a comparação foi aberta: mostra o quadro de agora (com a trava) e o recado
        if (err.codigo === 'corte_iniciado') await carregar({ aoVivo: true, manterTecido: manterTecidoNaTela() }).catch(() => {});
        throw err;
      }
      await carregar(); render(); window.scrollTo(0, 0); avisoDaReserva(r);
    }),
    'reemitir-forcado': () => umaVez(async () => {
      const motivo = ($('#in-motivo') || {}).value || '';
      if (!motivo.trim()) throw new Error('Escreva o motivo da reemissão (fica registrado na versão nova do plano).');
      if (!window.confirm('O corte do tecido deste pedido JÁ COMEÇOU e esta reemissão muda o plano dos rolos: o papel da bancada deixa de valer para o que ainda não foi cortado. Reemitir mesmo assim?')) return;
      const r = await api('pcp/pedido/producao/emitir', { method: 'POST', body: { pedido: estado.pedido, motivo, forcar_corte_iniciado: true, ...(manterTecidoNaTela() ? { manter_tecido: true } : {}) } });
      await carregar(); render(); window.scrollTo(0, 0); avisoDaReserva(r);
    }),
    'ver-agora': () => comErro(async () => { await carregar({ aoVivo: true }); render(); }),
    'ver-so-perfis': () => comErro(async () => { await carregar({ aoVivo: true, manterTecido: true }); render(); }),
    'cf-gravar': () => umaVez(async () => {
      const porEtq = new Map((estado.d.pecas || []).filter((p) => p.etiqueta).map((p) => [String(p.etiqueta).toUpperCase(), Number(p.id)]));
      const ler = (id) => {
        const cods = String(($(id) || {}).value || '').toUpperCase().split(/[\s,;]+/).filter(Boolean);
        const falta = cods.filter((c) => !porEtq.has(c));
        if (falta.length) throw new Error(`Peça(s) que não são deste pedido: ${falta.join(', ')}`);
        return cods.map((c) => porEtq.get(c));
      };
      const rods = (coisa) => [...document.querySelectorAll(`.cf-rod[data-coisa="${coisa}"]:checked`)].flatMap((x) => String(x.value).split(',').map(Number));
      // 12/12/2026 — os rolos marcados e as barras de cada perfil ("1 a 14, 16" · "1-14" · "15 e 16")
      const rolos = [...document.querySelectorAll('.cf-rolo:checked')].map((x) => x.value);
      const barras = {};
      for (const el of document.querySelectorAll('.cf-barras')) {
        const perfil = el.getAttribute('data-perfil'); const max = Number(el.getAttribute('data-max')) || 0;
        const texto = String(el.value || '').toLowerCase().replace(/[–—]/g, '-').replace(/\s+a\s+/g, '-').replace(/\s+e\s+/g, ',').replace(/\s*-\s*/g, '-');
        const ns = [];
        for (const tok of texto.split(/[,;\s]+/).filter(Boolean)) {
          const m = /^(\d+)(?:-(\d+))?$/.exec(tok);
          if (!m) throw new Error(`Barras de «${perfil}»: não entendi «${tok}» — escreva os números das barras, ex.: 1 a 14, 16`);
          const a = Number(m[1]); const b = m[2] ? Number(m[2]) : a;
          if (a < 1 || b < a || (max && b > max)) throw new Error(`Barras de «${perfil}»: «${tok}» fora das barras deste plano (1 a ${max})`);
          for (let n = a; n <= b; n += 1) ns.push(n);
        }
        barras[perfil] = [...new Set(ns)];
      }
      const quer = { tecido: { rodadas: rods('tecido'), pecas: ler('#cf-pecas-tecido'), rolos }, perfis: { rodadas: rods('perfis'), pecas: ler('#cf-pecas-perfis'), barras } };
      // 14/12/2026 (R3-04/R3-05) — vai só o que MUDOU em relação ao que a tela carregou, com a VERSÃO do plano dela: o que outra
      // aba gravou depois fica; versão diferente = 409 (nada é gravado com os números de outra versão)
      const cf = estado.d.corte_feito || {}; const mk = cf.marcas || {};
      const tinha = {
        tecido: { rodadas: ((mk.tecido || {}).rodadas || []).map(Number), pecas: ((mk.tecido || {}).pecas || []).map(Number), rolos: (cf.rolos || []).filter((x) => x.marcado).map((x) => x.chave) },
        perfis: { rodadas: ((mk.perfis || {}).rodadas || []).map(Number), pecas: ((mk.perfis || {}).pecas || []).map(Number), barras: Object.fromEntries((cf.perfis || []).map((x) => [x.perfil, (x.marcadas || []).map(Number)])) },
      };
      const sem = (a, b) => (a || []).filter((x) => !(b || []).includes(x));
      const marcar = { tecido: {}, perfis: { barras: {} } }; const desmarcar = { tecido: {}, perfis: { barras: {} } };
      for (const c of ['tecido', 'perfis']) for (const k of ['rodadas', 'pecas']) { marcar[c][k] = sem(quer[c][k], tinha[c][k]); desmarcar[c][k] = sem(tinha[c][k], quer[c][k]); }
      marcar.tecido.rolos = sem(quer.tecido.rolos, tinha.tecido.rolos); desmarcar.tecido.rolos = sem(tinha.tecido.rolos, quer.tecido.rolos);
      for (const pf of new Set([...Object.keys(quer.perfis.barras), ...Object.keys(tinha.perfis.barras)])) {
        const m = sem(quer.perfis.barras[pf], tinha.perfis.barras[pf]); const d = sem(tinha.perfis.barras[pf], quer.perfis.barras[pf] || []);
        if (m.length) marcar.perfis.barras[pf] = m;
        if (d.length) desmarcar.perfis.barras[pf] = d;
      }
      const body = { pedido: estado.pedido, versao: cf.versao, marcar, desmarcar };
      const prev = await api('pcp/pedido/producao/corte-feito', { method: 'PUT', body: { ...body, simular: true } });
      if (prev.desfeitas && !window.confirm(`Isto DESFAZ a baixa de ${prev.desfeitas} etapa(s) de corte (${prev.por_setor.filter((x) => x.desfeitas).map((x) => `${x.setor}: ${x.desfeitas}`).join(' · ')}) — as peças voltam a "aguarda o corte".${prev.fica && prev.fica.texto && prev.fica.texto.length ? `\n\nFICA: ${prev.fica.texto.join(' ')}` : ''} Continuar?`)) return;
      const r = await api('pcp/pedido/producao/corte-feito', { method: 'PUT', body });
      await carregar(); render(); window.scrollTo(0, 0);
      const partes = r.por_setor.map((x) => `${x.setor}: ${x.registradas} baixa(s)${x.desfeitas ? `, ${x.desfeitas} desfeita(s)` : ''}`);
      estado.recadoSinal = 'JÁ CORTADO';
      estado.recadoOk = `Baixa do corte gravada — ${partes.length ? partes.join(' · ') : 'nada mudou'}.${r.fica && r.fica.texto && r.fica.texto.length ? ` FICA: ${r.fica.texto.join(' ')}` : ''}${r.recusas.length ? ` ${r.recusas.length} peça(s) ficaram de fora: ${r.recusas.slice(0, 4).map((x) => `${(estado.porId.get(Number(x.peca)) || {}).etiqueta || `#${x.peca}`} (${x.motivo})`).join('; ')}${r.recusas.length > 4 ? '…' : ''}` : ''}`;
      render();
    }),
    'jc-limpar': () => umaVez(async () => {
      if (!window.confirm('Apagar as marcas do “já cortado” que ainda não foram emitidas?')) return;
      await api('pcp/pedido/producao/cortado', { method: 'PUT', body: { pedido: estado.pedido } });
      await carregar(); render();
    }),
    'ver-emitido': () => comErro(async () => { await carregar(); render(); }),
    // 09/12/2026: os itens do grupo passam à Estrutura que a venda pede (só os que ainda estão com a de antes)
    'estr-venda': (el) => comErro(async () => {
      const g = ((estado.d && estado.d.conferencia && estado.d.conferencia.estrutura_do_item_difere) || [])[Number(el.getAttribute('data-grupo'))];
      if (!g || !g.venda_estrutura || !Array.isArray(g.itens) || !g.itens.length) return;
      if (!window.confirm(`Trocar a Estrutura de ${g.itens.length} item(ns) (${g.pecas} peça(s))\n\nde «${g.estrutura}»\npara «${g.venda_estrutura.nome}» (a que a venda pede)?\n\nOs cortes dos perfis passam a sair pela Estrutura nova. Plano já emitido não muda sozinho: confira com o plano de agora e reemita.`)) return;
      el.disabled = true; el.textContent = 'Trocando e recalculando o plano…';
      const r = await api('pcp/pedido/producao/estrutura-da-venda', { method: 'PUT', body: { pedido: estado.pedido, de: g.estrutura_id, para: g.venda_estrutura.id, itens: g.itens.map((it) => it.item_id) } });
      await aposMudarOPlano();
      estado.recadoSinal = 'ESTRUTURA DO PRODUTO';
      estado.recadoOk = `${r.trocados} item(ns) passaram a «${r.estrutura}».${r.ignorados && r.ignorados.length ? ` ${r.ignorados.length} não mudaram (a Estrutura deles já tinha sido trocada).` : ''}${estado.d && estado.d.emissao && !estado.d.emissao.ao_vivo ? '' : ' Este é o plano de agora — reemita para valer na produção.'}`;
      render();
    }),
    'ordem-subir': (el) => moverNaOrdem(el.getAttribute('data-parte'), -1),
    'ordem-descer': (el) => moverNaOrdem(el.getAttribute('data-parte'), +1),
    'ordem-cancelar': () => { estado.ordem = null; render(); },
    'ordem-gravar': () => comErro(async () => { await api('pcp/pedido/producao/ordem-partes', { method: 'PUT', body: { pedido: estado.pedido, ordem_partes: estado.ordem } }); await aposMudarOPlano(); }),
    'ordem-natural': () => comErro(async () => { await api('pcp/pedido/producao/ordem-partes', { method: 'PUT', body: { pedido: estado.pedido, ordem_partes: null } }); await aposMudarOPlano(); }),
    'ap-igual': (el) => { const tr = el.closest('tr[data-ap]'); if (tr) { preencherIgualAoPlano(tr); pintarBarraDoConsumo(); } },
    'ap-igual-etapa': (el) => {
      const etapa = el.getAttribute('data-etapa');
      document.querySelectorAll('tr[data-ap]').forEach((tr) => { const l = linhaDoConsumoPorChave(tr.getAttribute('data-ap')); if (l && l.etapa === etapa && l.situacao === 'pendente' && !String(valorDoCampo(l, 'consumido')).trim()) preencherIgualAoPlano(tr); });
      pintarBarraDoConsumo();
    },
    'ap-igual-tudo': () => {
      document.querySelectorAll('tr[data-ap]').forEach((tr) => { const l = linhaDoConsumoPorChave(tr.getAttribute('data-ap')); if (l && l.situacao === 'pendente' && !String(valorDoCampo(l, 'consumido')).trim()) preencherIgualAoPlano(tr); });
      pintarBarraDoConsumo();
    },
    'ap-gravar': () => gravarConsumo(),
    'consumo-recarregar': () => { estado.msgConsumo = null; irPara('consumo'); },
    'ap-descartar': () => { estado.sujo.clear(); estado.msgConsumo = null; render(); },
    'ap-desfazer': (el) => comErro(async () => { const tr = el.closest('tr[data-ap]'); if (tr) await desfazerConsumo(tr.getAttribute('data-ap')); }),
    'ap-desfazer-orfao': (el) => comErro(async () => { const tr = el.closest('tr[data-orfao]'); if (tr) await desfazerConsumo(tr.getAttribute('data-orfao')); }),
  };

  function render() {
    const d = estado.d;
    $('#abas').innerHTML = DOCS.map((x) => {
      const reg = (d.impressoes || {})[x.k];
      return `<button class="aba${estado.doc === x.k ? ' ativa' : ''}" data-doc="${x.k}">${x.etapa ? `<span class="n">${x.etapa}</span>` : ''}${esc(x.aba)}${reg && reg.vezes ? `<span class="imp">impresso ${reg.vezes}×</span>` : ''}</button>`;
    }).join('');
    const doc = DOC(estado.doc);
    $('#filtro-parte').innerHTML = doc.porParte && d.partes.length > 1
      ? `<select id="sel-parte" title="ver e imprimir uma parte só"><option value="">Todas as partes</option>${partesNaOrdem().map((p) => `<option value="${esc(p.parte)}"${estado.parte === p.parte ? ' selected' : ''}>${esc(p.parte)} (${p.pecas} peças)</option>`).join('')}</select>` : '';
    const recado = (estado.recado ? `<div class="nt atencao no-print"><span class="sinal">ATENÇÃO</span><div>${esc(estado.recado)}</div></div>` : '')
      + (estado.recadoOk ? `<div class="nt instr no-print" id="recado-estoque"><span class="sinal">${esc(estado.recadoSinal || 'ESTOQUE DE TECIDO')}</span><div>${esc(estado.recadoOk)}</div></div>` : '');
    $('#conteudo').innerHTML = recado + avisoDeImpressao() + RENDER[estado.doc]();
    cssDaFolha();
    document.title = `${doc.aba} — ${d.pedido}`;
    const liga = (id, fn) => { const el = $(id); if (el) el.onchange = () => comErro(() => fn(el)); };
    liga('#sel-por-partes', async (el) => {
      const v = el.value === 'sim' ? true : (el.value === 'nao' ? false : null);
      el.disabled = true;
      await api('pcp/pedido/producao/por-partes', { method: 'PUT', body: { pedido: estado.pedido, por_partes: v } });
      estado.parte = '';
      await aposMudarOPlano();
    });
    liga('#cx-so-falta', async (el) => { estado.mostrarTudo = !el.checked; render(); });
    liga('#sel-entrega-pecas', async (el) => { estado.entregaPecas = el.value; gravarLocal(K_PECAS, el.value); render(); });
    liga('#cx-sem-inst', async (el) => { estado.semInstaladas = el.checked; gravarLocal(K_SEM_INST, el.checked ? '1' : '0'); render(); });
    liga('#sel-sequencia', async (el) => {
      el.disabled = true;
      await api('pcp/pedido/producao/sequencia', { method: 'PUT', body: { pedido: estado.pedido, sequencia: el.value || null } });
      await aposMudarOPlano();
    });
    const sel = $('#sel-parte');
    if (sel) {
      sel.onchange = () => {
        estado.parte = sel.value;
        const u = new URL(window.location.href);
        if (estado.parte) u.searchParams.set('parte', estado.parte); else u.searchParams.delete('parte');
        window.history.replaceState(null, '', u.toString());
        render();
      };
    }
  }

  async function irPara(doc) {
    estado.doc = RENDER[doc] ? doc : 'partes';
    estado.recado = ''; estado.recadoOk = ''; estado.recadoSinal = '';
    const u = new URL(window.location.href);
    u.searchParams.set('doc', estado.doc);
    window.history.replaceState(null, '', u.toString());
    render();
    window.scrollTo(0, 0);
    if (estado.doc === 'consumo') {
      // o quadro é lido a cada abertura (outra pessoa pode ter lançado); o que está digitado aqui fica
      try { await carregarConsumo(); } catch (e) { estado.msgConsumo = { erro: true, texto: e.message }; }
      if (estado.doc === 'consumo') render();
    }
  }

  // 07/12/2026 — a DIVISÃO À MÃO do cômodo maior que um rolo (producao-divisao.js): as ações dela entram aqui
  if (window.PCPDivisao) window.PCPDivisao.ligar({ api, estado, carregar, render, esc, num, cm, comErro, ACOES });
  // 15/12/2026 (2ª parte) — a BAIXA DA EMBALAGEM à mão (producao-embalagem.js): por parte e por etiqueta, com o resumo e o desfazer
  if (window.PCPEmbalagem) window.PCPEmbalagem.ligar({ api, estado, carregar, render, esc, num, ACOES });
  document.addEventListener('click', (ev) => {
    const alvo = ev.target.closest && ev.target.closest('[data-doc],[data-acao]');
    if (!alvo) return;
    if (alvo.hasAttribute('data-doc')) { irPara(alvo.getAttribute('data-doc')); return; }
    const fn = ACOES[alvo.getAttribute('data-acao')];
    if (fn) fn(alvo);
  });
  // o apontamento: cada campo alterado fica "por gravar" (a linha é repintada, sem redesenhar a tela)
  document.addEventListener('input', (ev) => {
    const tr = ev.target.closest && ev.target.closest('tr[data-ap]');
    const campo = ev.target.getAttribute && ev.target.getAttribute('data-campo');
    if (!tr || !campo) return;
    const k = tr.getAttribute('data-ap');
    const ed = estado.sujo.get(k) || {};
    if (campo === 'delta') {
      // "a mais ( + ) ou a menos ( − )": o usado de fato = o planejado + a diferença digitada
      const l = linhaDoConsumoPorChave(k);
      const txtDif = String(ev.target.value).trim().replace(/\u2212/g, '-');
      const corpo = txtDif.replace(/^[+-]/, '');
      const n = corpo === '' ? null : lerNumero(corpo);
      const usado = tr.querySelector('input[data-campo="consumido"]');
      if (!l) return;
      if (txtDif === '') ed.consumido = '';
      else if (n != null && !Number.isNaN(n)) ed.consumido = paraOCampo(Math.max(0, Math.round((Number(l.planejado) + (/^-/.test(txtDif) ? -n : n)) * 1000) / 1000));
      else return; // ainda digitando ("+", "3,")
      if (usado) usado.value = ed.consumido;
    } else {
      ed[campo] = ev.target.value;
      if (campo === 'consumido') { const l = linhaDoConsumoPorChave(k); const dif = tr.querySelector('input[data-campo="delta"]'); if (l && dif) dif.value = diferencaTxt(l, ev.target.value); }
    }
    estado.sujo.set(k, ed);
    pintarLinhaDoConsumo(tr);
    pintarBarraDoConsumo();
  });
  window.addEventListener('beforeunload', (ev) => { if (estado.sujo.size) { ev.preventDefault(); ev.returnValue = ''; } });

  async function carregar(opts) {
    const aoVivo = !!(opts && opts.aoVivo);
    // 12/12/2026 — REPLANEJAR SÓ OS PERFIS: o plano de agora com o tecido da emissão (só as barras refeitas)
    const manterTecido = aoVivo && !!(opts && opts.manterTecido);
    const d = await api('pcp/pedido/producao?pedido=' + encodeURIComponent(estado.pedido) + (aoVivo ? '&ao_vivo=1' : '') + (manterTecido ? '&manter_tecido=1' : ''));
    estado.d = d;
    estado.porId = new Map((d.pecas || []).map((p) => [Number(p.id), p]));
    // 15/12/2026 — as rodadas SÓ DO QUE FALTA cortar (o já cortado não ocupa rodada), com o nº do papel (`numero`: 1, 2, 3… sem
    // buraco — o mesmo em todos os documentos e nas etiquetas). O plano emitido antes da 2026.12.15a segue a regra de então: as
    // rodadas com o que cortar ou liberar e (14/12 — só os perfis) as que o papel do tecido emitido numerava (`manter`)
    const numeradas = d.sequencia === 'partes' && (d.rodadas || []).some((r) => r && r.numero != null);
    estado.rodadasNumeradas = numeradas;
    estado.rodadas = d.sequencia === 'partes'
      ? (numeradas ? (d.rodadas || []).filter((r) => r.numero != null).sort((a, b) => a.numero - b.numero)
        : (d.rodadas || []).filter((r) => (r.tecido || []).length || (r.perfis || []).length || r.fora_do_plano > 0 || (r.libera || []).length || r.manter === true)) : [];
    estado.ordem = null;
    montarQuadros(d.partes);
    if (estado.parte && !d.partes.some((p) => p.parte === estado.parte)) estado.parte = '';
  }

  (async () => {
    $('#btn-imprimir').onclick = imprimirERegistrar;
    $('#btn-fechar').onclick = () => window.close();
    const qs = new URLSearchParams(window.location.search);
    const pedido = qs.get('pedido');
    if (!pedido) {
      $('#conteudo').innerHTML = atencao('Informe o pedido na URL: <code>producao.html?pedido=PED-2026/0002</code>');
      return;
    }
    estado.pedido = pedido;
    estado.doc = RENDER[qs.get('doc')] ? qs.get('doc') : 'partes';
    estado.parte = qs.get('parte') || '';
    estado.emissao = agora();
    try {
      const sess = await api('auth/session');
      csrfToken = sess.csrf_token;
      estado.usuario = (sess.user && (sess.user.full_name || sess.user.username)) || '';
      estado.admin = !!(sess.user && sess.user.role === 'admin'); // 08/12/2026 — o custo real só o administrador vê
      estado.podeFila = estado.admin || !!(sess.user && sess.user.permissoes && sess.user.permissoes.fila === 'editar'); // 09/12/2026
      // 15/12/2026 — a baixa da embalagem: quem edita a fila ou a bipagem (o mesmo do servidor)
      estado.podeEmbalagem = estado.podeFila || !!(sess.user && sess.user.permissoes && sess.user.permissoes.bipagem === 'editar');
      await carregar();
      if (estado.doc === 'consumo') await carregarConsumo().catch((e) => { estado.msgConsumo = { erro: true, texto: e.message }; });
      render();
    } catch (e) {
      if (e.message !== 'Não autenticado') $('#conteudo').innerHTML = `<div class="nt atencao"><span class="sinal">ERRO</span><div>${esc(e.message)}</div></div>`;
    }
  })();
})();
