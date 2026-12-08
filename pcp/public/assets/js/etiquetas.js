/**
 * Etiquetas próprias do PCP (F2) — substituem as etiquetas do SYSOP.
 *
 * Usa os helpers globais do app.js (api, esc, toast, ehAdmin, podeVer,
 * podeEditar, SETORES), o DESENHO da etiqueta (`etiqueta-desenho.js` → `PCPEtiqueta`: valor de cada campo, HTML,
 * CSS, código de barras Code 128) e o gerador de QR vendorizado (assets/vendor/qrcode.js).
 *
 * Fluxo do dia a dia: digitar o(s) pedido(s) → pré-visualizar (grupos por
 * setor, cada um com seu modelo) → imprimir tudo (uma janela por formato de
 * etiqueta) ou um setor por vez. Reimpressão avulsa por peça. O admin edita
 * os modelos (formato em mm, campos, tipo de código) no fim da página.
 *
 * 29/11/2026 — as etiquetas de cada setor saem NA SEQUÊNCIA DO PLANO de produção: a ordem das linhas do
 * documento que o setor segue no lote (corte do tecido: rolo → faixa → peça · corte dos perfis: barra a barra ·
 * montagem: parte → cômodo → peça). Quem ordena é o servidor (`sequencia-plano.js`); a tela mostra a sequência
 * de cada setor, a posição de cada peça no plano e deixa trocar a sequência só para esta impressão.
 *
 * 07/12/2026 — o EDITOR DE MODELOS com PRÉVIA ao vivo (uma peça de verdade do pedido carregado, ou a de exemplo), o
 * desenho do código (à direita, como sempre, ou embaixo dos campos — os campos ganham a largura da etiqueta), a letra
 * de cada campo em pontos, linha nova / linha inteira / várias linhas / destaque, texto fixo e linha divisória, os
 * campos novos (tubo, produto + tubo, modelo cotado, Estrutura, item, peça no pedido, altura do comando, enrolamento,
 * corte do tecido L × A e cortes de perfil) e os do formulário do Comercial pelo nome; avisos do que não coube ou saiu
 * cortado; "Duplicar" um modelo para experimentar sem mexer no que está em uso.
 */

let etqDados = null;      // última prévia { grupos, pedidos, avisos, planos, sequencias }
let etqEscolhas = {};     // a sequência escolhida na hora, por setor: { [setorId]: 'tecido' | 'perfis' | 'montagem' | 'pedido' }
let etqPedidos = [];
let etqModelos = [];
let etqCampos = [];       // dicionário de campos do backend
let etqEditor = null;     // estado do editor de modelo (admin)
let etqAmostra = null;    // a peça da prévia do editor: { etiquetas: [...], i, origem }

const ETQ = window.PCPEtiqueta;

/** SVG do QR (conteúdo = link p/ abrir a peça no PCP pelo celular). */
function etqQRSVG(codigo) {
  try {
    const url = new URL('?codigo=' + encodeURIComponent(codigo), document.baseURI).href;
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const cells = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) cells.push(`<rect x="${c}" y="${r}" width="1" height="1"/>`);
    }
    return `<svg viewBox="0 0 ${n} ${n}" style="width:100%;height:100%;display:block" ` +
      `shape-rendering="crispEdges" fill="#000" xmlns="http://www.w3.org/2000/svg">${cells.join('')}</svg>`;
  } catch (e) { return null; }
}

/** "2026-11-29 14:02" → "29/11/26 14:02" */
function etqFmtQuando(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(String(s || ''));
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)} ${m[4]}` : String(s || '');
}

/** o texto de um campo da etiqueta (o dicionário é do desenho — `etiqueta-desenho.js`) */
function etqValor(chave, e) { return ETQ.valor(chave, e); }

// ─── HTML de uma etiqueta (compartilhado: prévia, impressão e editor) ──────────
function etqHTML(e, modelo) { return ETQ.html(e, modelo, { qr: etqQRSVG }); }
/** o CSS do modelo (vale só para as etiquetas DELE — modelos diferentes na mesma página não brigam) */
function etqCSS(modelo, paraImpressao) { return ETQ.css(modelo, paraImpressao); }

// ─── Prévia ──────────────────────────────────────────────────────────────────
function etqLerPedidos() {
  return document.getElementById('etq-pedidos').value.split(',').map((s) => s.trim()).filter(Boolean);
}

async function etqPreview() {
  if (!ehAdmin() && !podeVer('etiquetas')) { toast('Sem permissão para as Etiquetas.'); return; }
  const pedidos = etqLerPedidos();
  const cont = document.getElementById('etq-conteudo');
  if (!pedidos.length) { toast('Informe ao menos um pedido.'); return; }
  cont.innerHTML = '<div style="color:var(--text3);font-size:12px;padding:8px 0">Carregando prévia...</div>';
  document.getElementById('etq-avisos').innerHTML = '';
  // pedidos diferentes dos da prévia anterior: a escolha de sequência feita na hora não vale mais
  if (pedidos.join(',') !== etqPedidos.join(',')) etqEscolhas = {};
  etqPedidos = pedidos;
  try {
    const dados = await api('pcp/etiquetas/dados?pedidos=' + encodeURIComponent(pedidos.join(',')) + etqSeqParam());
    etqDados = dados;
    etqRenderAvisos(dados.avisos || []);
    etqRenderPreview(dados);
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--red);font-size:12px;padding:8px 0">${esc(e.message)}</div>`;
  }
}

/** a sequência escolhida na hora, para a URL da prévia: "&seq=1:tecido,2:montagem" */
function etqSeqParam() {
  const pares = Object.entries(etqEscolhas).filter(([, t]) => t).map(([id, t]) => `${id}:${t}`);
  return pares.length ? '&seq=' + encodeURIComponent(pares.join(',')) : '';
}

/** troca a sequência de um setor só para esta prévia/impressão ('' = volta ao padrão) */
function etqMudarSequencia(setorId, tipo) {
  if (tipo) etqEscolhas[String(setorId)] = tipo; else delete etqEscolhas[String(setorId)];
  etqPreview();
}

/** abre a aba com o pedido já na prévia (atalho do Lote de produção: index.html?etiquetas=PED-…) */
function etqAbrirPedido(pedido) {
  if (!pedido) return;
  if (typeof goTo === 'function') goTo('etiquetas');
  const campo = document.getElementById('etq-pedidos');
  if (campo) campo.value = pedido;
  etqPreview();
}

function etqRenderAvisos(avisos) {
  const el = document.getElementById('etq-avisos');
  if (!avisos.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div style="background:var(--amber-bg);border:1px solid #FFA000;border-radius:8px;padding:10px 14px;margin-bottom:14px">
    <div style="font-size:12px;font-weight:700;color:var(--amber);margin-bottom:4px">⚠ Avisos</div>
    <ul style="margin:0;padding-left:18px;font-size:11px;color:var(--text2)">${avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
  </div>`;
}

const ETQ_PREVIA_MAX = 6; // etiquetas mostradas por setor na prévia

function etqRenderPreview(dados) {
  const cont = document.getElementById('etq-conteudo');
  const grupos = dados.grupos || [];
  if (!grupos.length) {
    cont.innerHTML = '<div style="color:var(--text3);font-size:12px;padding:8px 0">Nada para exibir (verifique os avisos acima).</div>';
    return;
  }
  const podeImp = ehAdmin() || podeEditar('etiquetas');
  const totalPecas = new Set(grupos.flatMap((g) => g.etiquetas.map((e) => e.peca_id))).size;

  // o plano de produção que dá a ordem (o emitido — o mesmo do papel da bancada —, ou o calculado agora)
  const planos = (dados.planos || []).map((pl) => {
    const qual = pl.papel_antigo ? 'segue o Plano de corte por peça já impresso — ordem dos itens'
      : pl.sem_plano ? 'sem plano de produção — ordem dos itens'
      : (pl.ao_vivo ? 'plano calculado agora (ainda não emitido)' : `plano emitido · versão ${pl.versao}${pl.quando ? ` de ${etqFmtQuando(pl.quando)}` : ''}`);
    return `<span id="etq-plano-${esc(String(pl.pedido).replace(/[^A-Za-z0-9]/g, '_'))}" style="display:inline-block;font-size:11px;border:1px solid var(--border);border-radius:6px;padding:2px 8px;margin:0 6px 4px 0;background:var(--surface)"><b>${esc(pl.pedido)}</b>: ${esc(qual)}</span>`;
  }).join('');
  const cabecalho = `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:${planos ? 6 : 12}px">
    <div style="font-size:13px;font-weight:700">Prévia — ${totalPecas} peça(s) × ${grupos.length} setor(es): ${esc((dados.pedidos || etqPedidos).join(', '))}</div>
    ${podeImp ? `<button class="btn btn-black" style="margin-left:auto" onclick="etqImprimir(null)">🖨 Imprimir tudo</button>` : ''}
  </div>
  ${planos ? `<div id="etq-planos" style="margin-bottom:12px">${planos}</div>` : ''}`;

  const opcoes = dados.sequencias || [];
  const ORIGEM = { automatico: 'automático', parametro: 'definido nos Parâmetros da produção', escolha: 'escolhido agora — vale só para esta impressão' };
  const secoes = grupos.map((g) => {
    const cor = g.setor.cor || '#606060';
    const amostra = g.etiquetas.slice(0, ETQ_PREVIA_MAX);
    const resto = g.etiquetas.length - amostra.length;
    const sq = g.sequencia || null;
    // a sequência do setor: o documento do lote que ele segue; dá para trocar só nesta impressão
    const seletor = sq ? `<div class="etq-seq" data-setor="${g.setor.id}" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;margin-bottom:8px">
        <b>Sequência das etiquetas:</b>
        <select onchange="etqMudarSequencia(${g.setor.id}, this.value)" style="font-size:11px;padding:3px 6px">
          ${opcoes.map((o) => `<option value="${esc(o.tipo)}" ${sq.tipo === o.tipo ? 'selected' : ''}>${esc(o.nome)} — ${esc(o.como)}</option>`).join('')}
        </select>
        <span style="color:var(--text3)">${esc(ORIGEM[sq.origem] || '')}</span>
        ${sq.origem === 'escolha' ? `<button class="btn btn-outline" style="font-size:10px;padding:1px 8px" onclick="etqMudarSequencia(${g.setor.id}, '')">voltar ao padrão</button>` : ''}
      </div>` : '';
    const saida = g.etiquetas.slice(0, 10).map((e) => esc(e.codigo)).join(' → ');
    const ordem = sq && g.etiquetas.length > 1 ? `<div class="etq-ordem" style="font-size:11px;color:var(--text2);margin-top:6px"><b>Saem nesta ordem:</b> ${saida}${g.etiquetas.length > 10 ? ` → … (${g.etiquetas.length} etiquetas)` : ''}</div>` : '';
    return `<div class="card" style="margin-bottom:14px;border-left:4px solid ${cor}">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
        <span class="st-prod" style="background:${cor}22;color:${cor};border:1px solid ${cor}66;font-size:12px">${esc(g.setor.nome)}</span>
        <span style="font-size:11px;color:var(--text3)">${g.etiquetas.length} etiqueta(s) · modelo “${esc(g.modelo.nome)}” (${g.modelo.largura_mm}×${g.modelo.altura_mm} mm)</span>
        ${podeImp ? `<button class="btn btn-outline" style="margin-left:auto;font-size:10px" onclick="etqImprimir(${g.setor.id})">🖨 Imprimir só este setor</button>` : ''}
      </div>
      ${seletor}
      <style>${etqCSS(g.modelo, false)}</style>
      <div style="display:flex;flex-wrap:wrap;overflow-x:auto">
        ${amostra.map((e) => `<div style="position:relative">${etqHTML(e, g.modelo)}
          ${podeImp ? `<button class="btn btn-outline" title="Reimprimir só esta peça" style="position:absolute;top:2px;right:10px;font-size:9px;padding:1px 6px" onclick="etqReimprimirPeca(${e.peca_id}, ${g.setor.id})">↻</button>` : ''}
          ${sq ? `<div class="etq-pos" style="font-size:11px;color:var(--text2);margin:-5px 8px 8px 2px">${e.seq ? `<b>${e.seq}ª</b>` : (e.fora_do_plano ? '<b>fora do plano</b>' : '')}${e.onde ? ` · ${esc(e.onde)}` : ''}</div>` : ''}
        </div>`).join('')}
      </div>
      ${resto > 0 ? `<div style="font-size:11px;color:var(--text3);margin-top:4px">… e mais ${resto} etiqueta(s) deste setor (saem todas na impressão).</div>` : ''}
      ${ordem}
    </div>`;
  }).join('');

  const historico = `<div class="card"><div class="card-title">Histórico de impressão</div>
    <div id="etq-historico" style="font-size:12px;color:var(--text3)">Carregando…</div></div>`;

  cont.innerHTML = cabecalho + secoes + historico;
  etqCarregarHistorico();
}

async function etqCarregarHistorico() {
  const el = document.getElementById('etq-historico');
  if (!el) return;
  try {
    const rs = await Promise.all(etqPedidos.map((p) =>
      api('pcp/etiquetas/log?pedido=' + encodeURIComponent(p)).then((r) => r.data || []).catch(() => [])
    ));
    const vistos = new Set(); const linhas = [];
    rs.flat().forEach((l) => { if (!vistos.has(l.id)) { vistos.add(l.id); linhas.push(l); } });
    if (!linhas.length) { el.innerHTML = '<div style="color:var(--text3)">Nenhuma impressão registrada ainda.</div>'; return; }
    el.innerHTML = `<div class="tbl-wrap"><table style="font-size:11px">
      <thead><tr><th>Pedido(s)</th><th>Tipo</th><th>Peças</th><th>Sequência</th><th>Por</th><th>Quando</th></tr></thead>
      <tbody>${linhas.map((l) => `<tr>
        <td>${esc((l.pedidos || []).join(', ') || l.pedido || '—')}</td>
        <td>${String(l.tipo || '').includes('reimp') ? '<span class="st st-atencao" style="font-size:9px">reimpressão</span>' : '<span class="st st-ok" style="font-size:9px">impressão</span>'}</td>
        <td>${l.qtd_pecas != null ? l.qtd_pecas : '—'}</td>
        <td>${esc(l.sequencia || '—')}</td>
        <td>${esc(l.por_nome || '—')}</td>
        <td>${esc(l.quando || '—')}</td>
      </tr>`).join('')}</tbody></table></div>`;
  } catch (e) {
    el.innerHTML = `<div style="color:var(--red)">${esc(e.message)}</div>`;
  }
}

// ─── Impressão ───────────────────────────────────────────────────────────────
async function etqImprimir(setorId, pecaIds) {
  if (!ehAdmin() && !podeEditar('etiquetas')) { toast('Sem permissão para imprimir etiquetas.'); return; }
  const body = {};
  if (pecaIds && pecaIds.length) body.peca_ids = pecaIds;
  else {
    if (!etqPedidos.length) { toast('Pré-visualize antes de imprimir.'); return; }
    body.pedidos = etqPedidos;
  }
  if (setorId != null) body.setor_ids = [setorId];
  // a sequência escolhida na hora (por setor); sem escolha vale o parâmetro da produção / o automático
  if (Object.keys(etqEscolhas).length) body.sequencias = etqEscolhas;
  try {
    const r = await api('pcp/etiquetas/imprimir', { method: 'POST', body });
    if (r.codigos_gerados > 0) toast(`${r.codigos_gerados} peça(s) ganharam código próprio agora.`);
    if (r.reimpressao) toast('Atenção: REIMPRESSÃO (estas peças já tiveram etiqueta impressa).');
    const emitidos = (r.planos || []).filter((pl) => pl.emitiu);
    if (emitidos.length) toast(`Plano de produção emitido (versão ${emitidos[0].versao}) junto com as etiquetas: ${emitidos.map((pl) => pl.pedido).join(', ')}.`);
    etqAbrirImpressao(r.grupos || []);
    // a prévia é lida de novo (com TODOS os setores): o plano pode ter sido emitido agora, e os avisos mudam
    if (!(pecaIds && pecaIds.length)) await etqPreview(); else etqCarregarHistorico();
  } catch (e) { toast('Erro ao imprimir: ' + e.message); }
}

function etqReimprimirPeca(pecaId, setorId) {
  etqImprimir(setorId, [pecaId]);
}

/** Abre UMA janela de impressão por formato (mm) — cada @page tem um tamanho só. */
function etqAbrirImpressao(grupos) {
  if (!grupos.length) { toast('Nada para imprimir.'); return; }
  const porFormato = new Map();
  for (const g of grupos) {
    const k = `${g.modelo.largura_mm}x${g.modelo.altura_mm}`;
    if (!porFormato.has(k)) porFormato.set(k, []);
    porFormato.get(k).push(g);
  }
  for (const [, gs] of porFormato) {
    const modelo = gs[0].modelo;
    const W = Number(modelo.largura_mm) || 100;
    const H = Number(modelo.altura_mm) || 24;
    const corpo = gs.map((g) =>
      `<style>${etqCSS(g.modelo, true)}</style>` +
      g.etiquetas.map((e) => etqHTML(e, g.modelo)).join('')
    ).join('');
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<title>Etiquetas — ${esc(etqPedidos.join(', '))}</title>
<style>
  * { box-sizing:border-box; } body { margin:0; padding:0; }
  @page { size:${W}mm ${H}mm; margin:0; }
  @media print { .et { border:none !important; margin:0 !important; } }
</style></head>
<body>${corpo}
<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };<\/script>
</body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast('Permita pop-ups para imprimir as etiquetas.'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }
}

// ─── Modelos (admin) ─────────────────────────────────────────────────────────
async function renderEtiquetas() {
  if (!ehAdmin() && !podeVer('etiquetas')) return;
  try {
    const [modelos, campos] = await Promise.all([
      api('pcp/etiquetas/modelos'), api('pcp/etiquetas/campos'),
    ]);
    etqModelos = modelos.data || [];
    etqCampos = campos.data || [];
  } catch (e) { toast(e.message); return; }
  if (ehAdmin()) etqRenderModelos();
}

/** os nomes dos setores de uma lista de ids */
function etqNomesDosSetores(ids) {
  return (ids || []).map((id) => {
    const s = (typeof SETORES !== 'undefined' ? SETORES : []).find((x) => Number(x.id) === Number(id));
    return s ? s.nome : `#${id}`;
  });
}

function etqRenderModelos() {
  const box = document.getElementById('etq-modelos-box');
  if (!box) return;
  box.style.display = '';
  if (etqEditor) { etqRenderEditor(box); return; }
  const amostra = etqAmostraAtual();
  const linhas = etqModelos.map((m) => {
    const setores = etqNomesDosSetores(m.setores);
    const desenho = m.layout && m.layout.posicao === 'embaixo' ? 'código embaixo' : 'código à direita';
    return `<tr>
      <td><strong>${esc(m.nome)}</strong>${m.padrao ? ' <span class="st st-ok" style="font-size:9px">padrão</span>' : ''}
        <div style="font-size:10px;color:var(--text3);margin-top:2px">${Number(m.largura_mm)} × ${Number(m.altura_mm)} mm · ${(m.campos || []).length} campo(s) · ${esc(m.codigo)} · ${desenho}</div>
        <div style="font-size:10px;color:var(--text2);margin-top:2px">${setores.length ? esc(setores.join(', ')) : '<span style="color:var(--text3)">todos os setores (coringa)</span>'}</div></td>
      <td class="etq-mini"><style>${etqCSS(m, false)}</style><div style="zoom:.8">${etqHTML(amostra, m)}</div></td>
      <td style="white-space:nowrap;vertical-align:middle">
        <button class="btn btn-outline" style="font-size:10px" onclick="etqEditarModelo(${Number(m.id)})">Editar</button>
        <button class="btn btn-outline" style="font-size:10px" title="Cria uma cópia para experimentar sem mexer neste modelo" onclick="etqDuplicarModelo(${Number(m.id)})">Duplicar</button>
        <button class="btn btn-outline" style="font-size:10px;color:var(--red);border-color:var(--red)" onclick="etqExcluirModelo(${Number(m.id)})">Excluir</button>
      </td>
    </tr>`;
  }).join('');
  box.innerHTML = `<div class="card" style="margin-top:6px">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <div class="card-title" style="margin:0">Modelos de etiqueta (admin)</div>
      <button class="btn btn-red" style="margin-left:auto;font-size:11px" onclick="etqEditarModelo(null)">+ Novo modelo</button>
    </div>
    <div style="font-size:11px;color:var(--text3);margin-bottom:8px">
      Cada setor usa o primeiro modelo que o lista (o padrão vem antes; depois o mais antigo); um modelo sem setor
      marcado é o coringa — vale nos setores que não têm modelo próprio.
      Formato padrão atual: 100×24 mm (térmica contínua, Argox iX4-250). O código impresso pode ser
      barras (leitor da fábrica), QR (celular abre a peça no PCP) ou ambos. A prévia ao lado usa
      ${amostra.peca_id ? `a peça <b>${esc(amostra.codigo)}</b> do pedido carregado acima` : 'uma <b>peça de exemplo</b> (carregue um pedido acima para ver uma peça de verdade)'}.
      Para experimentar sem mexer no modelo em uso: <b>Duplicar</b> e ajustar com a prévia (nada muda até salvar); ao
      salvar a cópia, marque os setores dela e “tirar esses setores do outro modelo” — o editor diz em que setor cada
      modelo vale de fato.
    </div>
    <div class="tbl-wrap"><table style="font-size:12px">
      <thead><tr><th>Modelo</th><th>Prévia</th><th></th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="3" style="color:var(--text3)">Nenhum modelo ativo.</td></tr>'}</tbody>
    </table></div>
  </div>`;
}

/** copia o modelo para o editor (só os dados, sem referências) */
function etqCopiaDoModelo(m) {
  return {
    nome: m.nome, largura_mm: Number(m.largura_mm), altura_mm: Number(m.altura_mm),
    setores: (m.setores || []).map(Number), campos: (m.campos || []).map((c) => ({ ...c })),
    codigo: m.codigo || 'AMBOS', padrao: !!m.padrao,
    layout: m.layout ? { ...m.layout } : null,
  };
}

function etqEditarModelo(id) {
  const m = id != null ? etqModelos.find((x) => Number(x.id) === Number(id)) : null;
  if (m) etqEditor = { id: Number(m.id), ...etqCopiaDoModelo(m) };
  else {
    const sug = ETQ.SUGESTOES.montagem;
    etqEditor = {
      id: null, nome: '', largura_mm: 100, altura_mm: 24, setores: [], codigo: 'AMBOS', padrao: false,
      campos: sug.campos.map((c) => ({ ...c })), layout: { ...sug.layout },
    };
  }
  etqEditor.alterado = false;
  etqRenderModelos();
  document.getElementById('etq-modelos-box')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** "Duplicar": o editor abre com uma cópia do modelo (sem setores e sem ser o padrão) — nada muda no que está em uso */
function etqDuplicarModelo(id) {
  const m = etqModelos.find((x) => Number(x.id) === Number(id));
  if (!m) return;
  const nomes = new Set(etqModelos.map((x) => x.nome));
  let nome = `${m.nome} (cópia)`.slice(0, 80); let n = 2;
  while (nomes.has(nome)) nome = `${m.nome} (cópia ${n++})`.slice(0, 80);
  etqEditor = { id: null, ...etqCopiaDoModelo(m), nome, setores: [], padrao: false, alterado: true };
  etqRenderModelos();
  document.getElementById('etq-modelos-box')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── a peça da prévia do editor ──
/** as peças que a prévia pode mostrar: as do pedido carregado na prévia da aba (ou o exemplo) */
function etqAmostraAtual() {
  if (etqAmostra && etqAmostra.etiquetas && etqAmostra.etiquetas.length) {
    return etqAmostra.etiquetas[Math.min(etqAmostra.i, etqAmostra.etiquetas.length - 1)];
  }
  const g = etqDados && (etqDados.grupos || [])[0];
  if (g && g.etiquetas && g.etiquetas.length) {
    etqAmostra = { etiquetas: g.etiquetas, i: 0, origem: (etqDados.pedidos || []).join(', ') };
    return g.etiquetas[0];
  }
  return ETQ.EXEMPLO;
}
function etqAmostraIr(delta) {
  if (!etqAmostra || !etqAmostra.etiquetas.length) return;
  const n = etqAmostra.etiquetas.length;
  etqAmostra.i = (etqAmostra.i + delta + n) % n;
  etqEdPrevia();
}
function etqAmostraExemplo() { etqAmostra = { etiquetas: [ETQ.EXEMPLO], i: 0, origem: '' }; etqRenderEditor(document.getElementById('etq-modelos-box')); }
/** carrega as peças de um pedido para a prévia do editor (não imprime, não emite nada) */
async function etqAmostraCarregar() {
  const campo = document.getElementById('etq-ed-amostra-pedido');
  const pedido = campo ? campo.value.trim() : '';
  if (!pedido) { toast('Informe o pedido para a prévia.'); return; }
  try {
    const dados = await api('pcp/etiquetas/dados?pedidos=' + encodeURIComponent(pedido));
    const g = (dados.grupos || [])[0];
    if (!g || !g.etiquetas.length) { toast((dados.avisos || [])[0] || 'Nenhuma peça para a prévia.'); return; }
    // a peça com mais dados primeiro: a que tem corte de perfil e de tecido (pedido com plano)
    etqAmostra = { etiquetas: g.etiquetas, i: 0, origem: pedido };
    etqRenderEditor(document.getElementById('etq-modelos-box'));
  } catch (e) { toast(e.message); }
}

// ── o editor ──
const ETQ_TAMANHOS = [['P', 'P · 5 pt'], ['M', 'M · 6,5 pt'], ['G', 'G · 8,5 pt'], [4.5], [5.5], [6], [7], [7.5], [8], [9], [10], [11], [12], [14]];
const ETQ_OPCOES = [
  ['negrito', 'B', 'Negrito'],
  ['quebra', '↵', 'Começa numa linha nova'],
  ['linha_inteira', '⟷', 'Ocupa a linha inteira (o próximo campo vai para baixo)'],
  ['varias_linhas', '¶', 'Texto longo continua na linha de baixo (em vez de cortar com “…”)'],
  ['destaque', '■', 'Destaque: fundo preto, letra branca'],
];
const ETQ_GRUPOS = ['Pedido', 'Peça', 'Produto', 'Comando', 'Tecido', 'Perfis', 'Plano', 'Outros', 'Desenho'];

/** o nome do campo no editor ("Tubo (mm)", "Lado do comando" para attr:lado_do_comando) */
function etqNomeDoCampo(chave) {
  const k = String(chave || '');
  if (k.startsWith('attr:')) return ETQ.rotuloDoAtributo(k.slice(5)) || 'Campo do formulário';
  const d = etqCampos.find((x) => x.chave === k);
  return d ? d.rotulo : k;
}
/** a lista de campos do editor: os do dicionário por grupo, os do formulário do Comercial e "outro campo…" */
function etqOpcoesDoCampo(c, amostra) {
  const ex = (chave) => {
    if (chave === '_texto' || chave === '_linha') return '';
    const v = ETQ.valor(chave, amostra);
    return v ? ` — ${v.length > 34 ? v.slice(0, 33) + '…' : v}` : ' — (vazio nesta peça)';
  };
  const grupos = ETQ_GRUPOS.map((g) => {
    const itens = etqCampos.filter((k) => (k.grupo || 'Outros') === g);
    if (!itens.length) return '';
    return `<optgroup label="${esc(g)}">${itens.map((k) => `<option value="${esc(k.chave)}" ${c.chave === k.chave ? 'selected' : ''}>${esc(k.rotulo + ex(k.chave))}</option>`).join('')}</optgroup>`;
  }).join('');
  // os campos do formulário do Comercial: os da peça da prévia + os conhecidos
  const daPeca = Object.keys((amostra && amostra.atributos) || {});
  const chaves = [...new Set([...daPeca, ...Object.keys(ETQ.ATRIBUTOS)])].filter((k) => k && !['acionamento_lado', 'lado', 'lado_comando'].includes(k));
  const attrs = chaves.map((k) => `attr:${k}`);
  const atual = String(c.chave || '');
  const outro = atual.startsWith('attr:') && !attrs.includes(atual);
  return `${grupos}<optgroup label="Formulário do Comercial">${attrs.map((v) => `<option value="${esc(v)}" ${atual === v ? 'selected' : ''}>${esc(ETQ.rotuloDoAtributo(v.slice(5)) + ex(v))}</option>`).join('')}
    <option value="attr:" ${outro || atual === 'attr:' ? 'selected' : ''}>Outro campo do formulário (digitar a chave)…</option></optgroup>`;
}

function etqEditorCampoRow(c, ix, amostra) {
  const atual = String(c.chave || '');
  const ehOutro = atual.startsWith('attr:') && (atual === 'attr:' || !(atual.slice(5) in ETQ.ATRIBUTOS) && !Object.keys((amostra && amostra.atributos) || {}).includes(atual.slice(5)));
  const tamAtual = c.pt != null ? String(c.pt) : (c.tam || 'M');
  const tamanhos = ETQ_TAMANHOS.map(([v, rot]) => {
    const val = String(v);
    return `<option value="${esc(val)}" ${tamAtual === val ? 'selected' : ''}>${esc(rot || `${String(v).replace('.', ',')} pt`)}</option>`;
  }).join('') + (c.pt != null && !ETQ_TAMANHOS.some(([v]) => String(v) === String(c.pt)) ? `<option value="${esc(String(c.pt))}" selected>${esc(String(c.pt).replace('.', ','))} pt</option>` : '');
  const opcoes = ETQ_OPCOES.map(([k, txt, titulo]) => `<button type="button" class="etq-tg${c[k] ? ' on' : ''}" title="${esc(titulo)}" aria-pressed="${c[k] ? 'true' : 'false'}" onclick="etqEdAlternar(${ix},'${k}')">${txt}</button>`).join('');
  const rotuloPh = atual === '_texto' ? 'o texto' : (atual === '_linha' ? '—' : '(sem rótulo)');
  return `<tr class="etq-ed-lin" data-ix="${ix}">
    <td style="white-space:nowrap">
      <button class="btn btn-outline etq-mv" title="Subir" onclick="etqEdMove(${ix},-1)">↑</button><button class="btn btn-outline etq-mv" title="Descer" onclick="etqEdMove(${ix},1)">↓</button>
    </td>
    <td>
      <select onchange="etqEdCampo(${ix},'chave',this.value)" style="font-size:11px;max-width:230px">${etqOpcoesDoCampo(c, amostra)}</select>
      ${ehOutro ? `<input type="text" value="${esc(atual.slice(5))}" placeholder="chave do campo (ex.: suporte)"
        style="font-size:11px;width:150px;margin-top:3px;display:block" onchange="etqEdCampo(${ix},'chave','attr:'+this.value.trim())">` : ''}
    </td>
    <td><input type="text" value="${esc(c.rotulo || '')}" placeholder="${esc(rotuloPh)}" maxlength="60" ${atual === '_linha' ? 'disabled' : ''}
        style="font-size:11px;width:${atual === '_texto' ? 150 : 80}px" oninput="etqEdTexto(${ix},this.value)"></td>
    <td><select onchange="etqEdTamanho(${ix},this.value)" style="font-size:11px" ${atual === '_linha' ? 'disabled' : ''}>${tamanhos}</select></td>
    <td style="white-space:nowrap">${opcoes}</td>
    <td><button class="btn btn-outline etq-mv" style="color:var(--red)" title="Tirar o campo" onclick="etqEdRemove(${ix})">✕</button></td>
  </tr>`;
}

function etqRenderEditor(box) {
  const ed = etqEditor;
  if (!box || !ed) return;
  const amostra = etqAmostraAtual();
  const L = ed.layout || {};
  const setores = (typeof SETORES !== 'undefined' ? SETORES : []).filter((s) => s.ativo !== false);
  const setoresChk = setores.map((s) => `<label style="display:inline-flex;align-items:center;gap:4px;margin:2px 10px 2px 0;font-size:11px">
    <input type="checkbox" ${ed.setores.includes(Number(s.id)) ? 'checked' : ''} onchange="etqEdSetor(${Number(s.id)},this.checked)">${esc(s.nome)}
  </label>`).join('');
  const num = (v) => (v == null || v === '' ? '' : String(v));
  const sugestoes = Object.entries(ETQ.SUGESTOES).map(([k, sg]) => `<button class="btn btn-outline" style="font-size:10px" onclick="etqEdSugestao('${k}')">${esc(sg.nome)}</button>`).join(' ');
  box.innerHTML = `<div class="card etq-ed" style="margin-top:6px;border-left:4px solid var(--red)">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <div class="card-title" style="margin:0">${ed.id ? 'Editar modelo' : 'Novo modelo'} de etiqueta</div>
      <div style="margin-left:auto;display:flex;gap:8px">
        <button class="btn btn-red" onclick="etqSalvarModelo()">Salvar modelo</button>
        <button class="btn btn-outline" onclick="etqCancelarEditor()">Cancelar</button>
      </div>
    </div>
    <div class="form-grid" style="margin:10px 0 8px">
      <div class="form-group"><label>Nome *</label><input type="text" id="etq-ed-nome" value="${esc(ed.nome)}" maxlength="80" oninput="etqEditor.nome=this.value;etqEditor.alterado=true"></div>
      <div class="form-group"><label>Largura (mm)</label><input type="number" id="etq-ed-larg" value="${ed.largura_mm}" min="10" max="500" step="0.5" oninput="etqEdNumero('largura_mm',this.value)"></div>
      <div class="form-group"><label>Altura (mm)</label><input type="number" id="etq-ed-alt" value="${ed.altura_mm}" min="10" max="500" step="0.5" oninput="etqEdNumero('altura_mm',this.value)"></div>
      <div class="form-group"><label>Código impresso</label>
        <select id="etq-ed-codigo" onchange="etqEditor.codigo=this.value;etqEditor.alterado=true;etqEdPrevia()">${[['AMBOS', 'Barras + QR'], ['BARRAS', 'Só barras'], ['QR', 'Só QR'], ['NENHUM', 'Nenhum']].map(([c, n]) => `<option value="${c}" ${ed.codigo === c ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </div>
      <div class="form-group"><label>Modelo padrão (coringa)</label>
        <select id="etq-ed-padrao" onchange="etqEditor.padrao=this.value==='sim';etqEditor.alterado=true;etqEdSetoresAviso()"><option value="nao" ${!ed.padrao ? 'selected' : ''}>Não</option><option value="sim" ${ed.padrao ? 'selected' : ''}>Sim</option></select>
      </div>
    </div>
    <div style="margin-bottom:10px">
      <div class="etq-ed-sec">Setores que usam este modelo (nenhum marcado = todos)</div>
      ${setoresChk || '<span style="font-size:11px;color:var(--text3)">Nenhum setor cadastrado.</span>'}
      <div id="etq-ed-setores-aviso" style="margin-top:4px"></div>
    </div>
    <div class="etq-ed-grade">
      <div class="etq-ed-esq">
        <div class="etq-ed-sec">Desenho</div>
        <div class="etq-ed-desenho">
          <label>Código de barras
            <select onchange="etqEdLayout('posicao',this.value)">
              <option value="direita" ${L.posicao !== 'embaixo' ? 'selected' : ''}>à direita dos campos (como sempre)</option>
              <option value="embaixo" ${L.posicao === 'embaixo' ? 'selected' : ''}>embaixo dos campos (mais espaço para o texto)</option>
            </select></label>
          <label>QR
            <select id="etq-ed-qrpos" onchange="etqEdLayout('qr_posicao',this.value)">
              <option value="lado" ${!['acima', 'abaixo'].includes(L.qr_posicao) ? 'selected' : ''}>ao lado do código de barras (como sempre)</option>
              <option value="acima" ${L.qr_posicao === 'acima' ? 'selected' : ''}>em cima do código de barras (mais espaço para os campos)</option>
              <option value="abaixo" ${L.qr_posicao === 'abaixo' ? 'selected' : ''}>embaixo do código de barras</option>
            </select><span id="etq-ed-qrpos-nota" class="etq-ed-nota"></span></label>
          <label>Separar as informações
            <select id="etq-ed-caixas" onchange="etqEdLayout('caixas',this.value)">
              <option value="nenhuma" ${!['contorno', 'divisoria'].includes(L.caixas) ? 'selected' : ''}>sem separação (como sempre)</option>
              <option value="contorno" ${L.caixas === 'contorno' ? 'selected' : ''}>contorno em volta de cada informação</option>
              <option value="divisoria" ${L.caixas === 'divisoria' ? 'selected' : ''}>linha fechando cada informação (não ocupa altura)</option>
            </select></label>
          <label>QR (mm)<input type="number" min="8" max="40" step="0.5" value="${num(L.qr_mm)}" placeholder="auto" oninput="etqEdLayout('qr_mm',this.value)"></label>
          <label>Barras: altura (mm)<input type="number" min="3" max="20" step="0.5" value="${num(L.barras_mm)}" placeholder="auto" oninput="etqEdLayout('barras_mm',this.value)"></label>
          <label>Margem (mm)<input type="number" min="0.5" max="5" step="0.1" value="${num(L.margem_mm)}" placeholder="auto" oninput="etqEdLayout('margem_mm',this.value)"></label>
          <label class="etq-ed-chk"><input type="checkbox" ${L.numero !== false ? 'checked' : ''} onchange="etqEdLayout('numero',this.checked)"> código em texto (PP…)</label>
        </div>
        <div class="etq-ed-sec" style="margin-top:10px">Campos — na ordem em que saem, da esquerda para a direita e de cima para baixo</div>
        <div class="tbl-wrap"><table class="etq-ed-tab" style="font-size:11px">
          <thead><tr><th></th><th>Campo</th><th>Rótulo</th><th>Letra</th><th title="B negrito · ↵ linha nova · ⟷ linha inteira · ¶ várias linhas · ■ destaque">Opções</th><th></th></tr></thead>
          <tbody>${ed.campos.map((c, ix) => etqEditorCampoRow(c, ix, amostra)).join('')}</tbody>
        </table></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px">
          <button class="btn btn-outline" style="font-size:10px" onclick="etqEdAdd()">+ Adicionar campo</button>
          <span style="font-size:10px;color:var(--text3);margin-left:6px">Começar de uma sugestão (100 × 24 mm):</span> ${sugestoes}
        </div>
        <div style="font-size:10px;color:var(--text3);margin-top:6px">Opções de cada campo: <b>B</b> negrito · <b>↵</b> começa numa linha nova · <b>⟷</b> ocupa a linha inteira · <b>¶</b> texto longo em várias linhas · <b>■</b> destaque (fundo preto). Campo sem valor na peça não sai — e os outros sobem.</div>
      </div>
      <div class="etq-ed-dir">
        <div class="etq-ed-sec">Prévia — <span id="etq-ed-amostra-nome"></span></div>
        <div id="etq-ed-previa"></div>
        <div class="etq-ed-amostra">
          ${etqAmostra && etqAmostra.etiquetas.length > 1 ? `<button class="btn btn-outline etq-mv" onclick="etqAmostraIr(-1)" title="Peça anterior">◀</button><button class="btn btn-outline etq-mv" onclick="etqAmostraIr(1)" title="Próxima peça">▶</button>` : ''}
          <input type="text" id="etq-ed-amostra-pedido" placeholder="pedido para a prévia (ex.: PED-2026/0025)" value="${esc(etqAmostra && etqAmostra.origem || '')}" style="font-size:11px;width:190px" onkeydown="if(event.key==='Enter')etqAmostraCarregar()">
          <button class="btn btn-outline" style="font-size:10px" onclick="etqAmostraCarregar()">Ver com este pedido</button>
          <button class="btn btn-outline" style="font-size:10px" onclick="etqAmostraExemplo()">Peça de exemplo</button>
        </div>
        <div id="etq-ed-avisos"></div>
      </div>
    </div>
  </div>`;
  etqEdSetoresAviso();
  etqEdPrevia();
}

/** a prévia do editor: a etiqueta em tamanho real e ampliada, com os avisos do que não coube */
function etqEdPrevia() {
  const ed = etqEditor; const el = document.getElementById('etq-ed-previa');
  if (!ed || !el) return;
  const modelo = { ...ed, id: 'editor', campos: ed.campos.filter((c) => c.chave && c.chave !== 'attr:') };
  const e = etqAmostraAtual();
  const nome = document.getElementById('etq-ed-amostra-nome');
  if (nome) nome.textContent = e && e.peca_id
    ? `peça ${e.codigo} (${etqAmostra.i + 1} de ${etqAmostra.etiquetas.length}${etqAmostra.origem ? ` · ${etqAmostra.origem}` : ''})`
    : 'peça de exemplo (carregue um pedido para ver uma peça de verdade)';
  el.innerHTML = `<style>${etqCSS(modelo, false)}</style>
    <div class="etq-ed-real"><div class="etq-ed-legenda">tamanho real</div>${etqHTML(e, modelo)}</div>
    <div class="etq-ed-zoom"><div class="etq-ed-legenda" id="etq-ed-zoom-legenda">ampliada</div><div id="etq-ed-zoom-alvo">${etqHTML(e, modelo)}</div></div>`;
  etqEdAjustarZoom();
  etqEdEstadoDoQR(modelo);
  etqEdAvisos(modelo, e);
}

/** a posição do QR só vale no desenho "código à direita" e com QR impresso — o seletor diz quando não vale */
function etqEdEstadoDoQR(modelo) {
  const sel = document.getElementById('etq-ed-qrpos'); const nota = document.getElementById('etq-ed-qrpos-nota');
  if (!sel) return;
  const L = ETQ.layoutDe(modelo);
  const semQR = modelo.codigo === 'BARRAS' || modelo.codigo === 'NENHUM';
  const motivo = L.posicao === 'embaixo' ? 'com o código embaixo dos campos, o QR fica à direita'
    : (semQR ? 'o modelo não imprime QR' : '');
  sel.disabled = !!motivo;
  // pedido em cima/embaixo, mas a etiqueta é baixa demais: o QR fica ao lado (o desenho diz por quê)
  const recusada = !motivo ? ETQ.geometria(modelo).pilha_recusada : null;
  const baixa = recusada ? `etiqueta baixa demais: o QR fica ao lado — precisa de ${ETQ.numBR(recusada.altura_min)} mm de altura` : '';
  if (nota) nota.textContent = motivo ? ` (${motivo})` : (baixa ? ` (${baixa})` : '');
}

/**
 * a etiqueta ampliada cabe na largura da prévia: até 3 ×, nunca menor que o tamanho real (sem rolar para o lado).
 * Ampliada com `transform` (a etiqueta é montada no tamanho real e só então desenhada maior): com `zoom` o navegador
 * remontava o texto na escala ampliada e a quebra das linhas podia mudar — a ampliada mostrava uma linha a mais (e um
 * campo fora) que o papel não tem.
 */
function etqEdAjustarZoom() {
  const real = document.querySelector('#etq-ed-previa .etq-ed-real .et');
  const caixa = document.querySelector('#etq-ed-previa .etq-ed-zoom');
  const alvo = document.getElementById('etq-ed-zoom-alvo');
  const leg = document.getElementById('etq-ed-zoom-legenda');
  if (!real || !caixa || !alvo) return;
  const w = real.getBoundingClientRect().width;
  const livre = caixa.clientWidth - 4;
  const f = w > 0 && livre > 0 ? Math.max(1, Math.min(3, Math.floor((livre / w) * 10) / 10)) : 3;
  const et = alvo.querySelector('.et');
  if (et) { et.style.transformOrigin = '0 0'; et.style.transform = `scale(${f})`; }
  alvo.style.width = `${w * f}px`;
  alvo.style.height = `${real.getBoundingClientRect().height * f}px`;
  if (leg) leg.textContent = `ampliada ${f.toLocaleString('pt-BR')} ×`;
}
let etqEdZoomTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(etqEdZoomTimer);
  etqEdZoomTimer = setTimeout(() => { if (etqEditor) etqEdAjustarZoom(); }, 150);
});

/**
 * O texto do campo passa da largura dele (sai com “…”)? Compara a largura do TEXTO (Range) com a do espaço útil do
 * campo, na mesma escala — o scrollWidth é arredondado ao pixel e deixava passar o corte de 1 ou 2 pixels.
 */
function etqEdCortado(c) {
  if (c.classList.contains('et-vl')) return c.scrollHeight > c.clientHeight + 2;
  if (c.scrollWidth > c.clientWidth + 1) return true;
  const r = c.getBoundingClientRect();
  if (!c.offsetWidth || !r.width) return false;
  const k = r.width / c.offsetWidth; // a escala da prévia ampliada
  const st = getComputedStyle(c);
  const util = (c.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0)) * k;
  const rg = document.createRange();
  rg.selectNodeContents(c);
  return rg.getBoundingClientRect().width > util + 0.1 * k;
}

/**
 * O QR, as barras ou o número em texto passam da margem da etiqueta? Margem grande, QR maior que a altura, barras
 * altas. 'borda' = passam da borda da etiqueta (saem cortados); 'margem' = só invadem a margem; null = cabem.
 */
function etqEdCodigoFora(et) {
  const rEt = et.getBoundingClientRect();
  if (!et.offsetWidth || !rEt.width) return null;
  const k = rEt.width / et.offsetWidth;
  const st = getComputedStyle(et);
  const px = (v) => (parseFloat(v) || 0) * k;
  const bl = px(st.borderLeftWidth); const br = px(st.borderRightWidth); const bt = px(st.borderTopWidth); const bb = px(st.borderBottomWidth);
  const borda = { l: rEt.left + bl, r: rEt.right - br, t: rEt.top + bt, b: rEt.bottom - bb };
  const area = { l: borda.l + px(st.paddingLeft), r: borda.r - px(st.paddingRight), t: borda.t + px(st.paddingTop), b: borda.b - px(st.paddingBottom) };
  const tol = 0.3 * k;
  const passa = (r, a) => r.left < a.l - tol || r.right > a.r + tol || r.top < a.t - tol || r.bottom > a.b + tol;
  let res = null;
  for (const x of et.querySelectorAll('.et-qr, .et-bar, .et-num')) {
    const r = x.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    if (passa(r, borda)) return 'borda';
    if (passa(r, area)) res = 'margem';
  }
  return res;
}

/**
 * A etiqueta COMO SAI NA IMPRESSÃO, fora da tela: o mesmo CSS da janela de impressão (sem a borda tracejada da prévia),
 * em tamanho real. Os avisos medem NELA — a prévia ampliada arredonda as medidas pelo zoom e tem a borda da prévia: o
 * encaixe dela podia diferir do papel na última linha (o editor dizia que cabia e a impressão cortava).
 */
function etqEdCopiaDeMedida(modelo, e) {
  let box = document.getElementById('etq-ed-medida');
  if (!box) {
    box = document.createElement('div');
    box.id = 'etq-ed-medida';
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none;';
    document.body.appendChild(box);
  }
  const m = { ...modelo, id: 'editor-medida' };
  box.innerHTML = `<style>${etqCSS(m, true)}</style>${etqHTML(e, m)}`;
  return box.querySelector('.et');
}

/** o que não coube, o que saiu cortado e o que ficou vazio nesta peça; a largura de cada barra do código */
function etqEdAvisos(modelo, e) {
  const box = document.getElementById('etq-ed-avisos');
  const et = etqEdCopiaDeMedida(modelo, e) || document.querySelector('#etq-ed-previa .etq-ed-zoom .et');
  if (!box || !et) return;
  // folga da medida: a cópia está em tamanho real (1 px = 0,26 mm) — 0,25 px só absorve o arredondamento do navegador
  const TOL = 0.25;
  const cont = et.querySelector('.et-campos');
  const r0 = cont.getBoundingClientRect();
  const fora = []; const cortados = [];
  et.querySelectorAll('.et-cp').forEach((c) => {
    const r = c.getBoundingClientRect();
    const nome = etqNomeDoCampo(c.getAttribute('data-campo'));
    if (r.bottom > r0.bottom + TOL || r.right > r0.right + TOL) fora.push(nome);
    else if (etqEdCortado(c)) cortados.push(nome);
  });
  // a linha separadora também pode ficar fora (embaixo) — antes o editor não conferia
  const linhasFora = [...et.querySelectorAll('.et-hr')].filter((h) => h.getBoundingClientRect().bottom > r0.bottom + TOL).length;
  if (linhasFora) fora.push(linhasFora > 1 ? `${linhasFora} linhas separadoras` : 'Linha separadora');
  // o número do código em texto na faixa de baixo: cortado (“…”) ou encostando no QR
  const num = et.querySelector('.et-codb .et-num'); const qrBox = et.querySelector('.et-qr');
  const numCortado = !!num && (etqEdCortado(num)
    || (qrBox && num.getBoundingClientRect().right > qrBox.getBoundingClientRect().left + 0.5));
  const Ld = ETQ.layoutDe(modelo);
  const embaixo = Ld.posicao === 'embaixo';
  // 08/12/2026 — o QR na coluna do código (em cima ou embaixo das barras): o número cortado e o que não coube na coluna
  const numColuna = et.querySelector('.et-emp .et-cod .et-num');
  const numColunaCortado = !!numColuna && etqEdCortado(numColuna);
  const codigoFora = etqEdCodigoFora(et);
  const chavesDoModelo = new Set(modelo.campos.map((c) => c.chave));
  const vazios = modelo.campos.filter((c) => !['_texto', '_linha'].includes(c.chave) && !ETQ.valor(c.chave, e, chavesDoModelo)).map((c) => {
    const d = etqCampos.find((x) => x.chave === c.chave);
    return etqNomeDoCampo(c.chave) + (d && d.fonte === 'plano' ? ' (vem do plano de produção — o pedido precisa de plano)' : '');
  });
  const g = ETQ.geometria(modelo, e.codigo);
  const linhas = [];
  if (!modelo.campos.length) linhas.push(['erro', 'O modelo não tem campos.']);
  // "ponha o QR em cima do código" só quando ele caberia em cima nesta etiqueta
  const mAcima = { ...modelo, layout: { ...(modelo.layout || {}), qr_posicao: 'acima' } };
  const cabeEmCima = !!(ETQ.colunaDoCodigo(mAcima, ETQ.layoutDe(mAcima)) || {}).cabe;
  const dicaEspaco = embaixo ? ' ou tire campos'
    : `, tire campos${Ld.qr_posicao === 'lado' && g.qr && cabeEmCima ? ', ponha o QR em cima do código' : ''} ou use o código embaixo`;
  if (fora.length) linhas.push(['erro', `<b>Não couberam</b> (ficam fora da etiqueta): ${fora.map(esc).join(', ')}. Diminua a letra${dicaEspaco}${Ld.caixas === 'contorno' ? ' (o contorno ocupa um pouco de altura em cada linha; a “linha fechando cada informação” não ocupa)' : ''}.`]);
  if (cortados.length) linhas.push(['atencao', `<b>Saem cortados</b> (com “…”): ${cortados.map(esc).join(', ')}. Use ¶ (várias linhas), ⟷ (linha inteira) ou uma letra menor.`]);
  if (!fora.length && !cortados.length && modelo.campos.length) linhas.push(['ok', 'Todos os campos com valor nesta peça cabem inteiros.']);
  if (vazios.length) linhas.push(['info', `Sem valor nesta peça (não saem): ${vazios.map(esc).join(', ')}.`]);
  if (numCortado) linhas.push(['atencao', '<b>O número do código em texto não cabe inteiro</b> na faixa de baixo (sai cortado, com “…”). Diminua o QR, tire o número em texto ou use uma etiqueta mais larga.']);
  if (numColunaCortado) linhas.push(['atencao', '<b>O número do código em texto não cabe inteiro</b> na coluna do código (sai cortado, com “…”). Aumente o QR (a coluna acompanha) ou use o QR ao lado do código.']);
  if (g.empilhado) {
    if (Ld.qr_mm != null && g.qr < Ld.qr_mm - 0.05) {
      linhas.push(['atencao', `<b>O QR ficou com ${g.qr.toLocaleString('pt-BR')} mm</b> (pedido: ${Number(Ld.qr_mm).toLocaleString('pt-BR')} mm) — ${g.barras
        ? 'com as barras na mesma coluna não cabe mais. Diminua as barras, a margem ou use uma etiqueta mais alta.'
        : 'com o código em texto na mesma coluna não cabe mais. Diminua a margem ou use uma etiqueta mais alta.'}`]);
    }
    if (g.barras && Ld.barras_mm != null && g.barras.h < Ld.barras_mm - 0.05) {
      linhas.push(['atencao', `<b>As barras ficaram com ${g.barras.h.toLocaleString('pt-BR')} mm de altura</b> (pedido: ${Number(Ld.barras_mm).toLocaleString('pt-BR')} mm) — com o QR na mesma coluna não cabe mais. Diminua o QR, a margem ou use uma etiqueta mais alta.`]);
    }
    if (g.barras && g.barras.h < ETQ.BARRAS_MIN_PILHA_MM - 0.05) {
      linhas.push(['erro', `<b>As barras ficaram com ${g.barras.h.toLocaleString('pt-BR')} mm de altura</b> — baixas demais para o leitor. Diminua o QR ou use o QR ao lado do código.`]);
    }
  }
  if (g.pilha_recusada) {
    const onde = g.pilha_recusada.qr_posicao === 'abaixo' ? 'embaixo do' : 'em cima do';
    linhas.push(['atencao', `<b>O QR ficou ao lado do código</b>: para o QR ${onde} ${g.barras ? 'código de barras' : 'número do código'} a etiqueta precisa de pelo menos ${ETQ.numBR(g.pilha_recusada.altura_min)} mm de altura — o QR com 8 mm${g.barras ? ' e as barras com 3 mm' : ''}, menos que isso o leitor não garante a leitura. Use uma etiqueta mais alta ou uma margem menor${g.barras && Ld.numero ? ', ou tire o número em texto' : ''}.`]);
  }
  if (codigoFora === 'borda') {
    linhas.push(['erro', `<b>O código não cabe na etiqueta</b>: o QR, as barras ou o número em texto passam da borda e saem cortados. ${embaixo ? 'Diminua o QR, as barras ou a margem' : 'Diminua o QR, as barras ou a margem, ou use o código embaixo'}.`]);
  } else if (codigoFora === 'margem') {
    linhas.push(['atencao', `<b>O código invade a margem</b>: o QR, as barras ou o número em texto passam da margem da etiqueta (a impressora pode não imprimir perto da borda). ${embaixo ? 'Diminua o QR, as barras ou a margem' : 'Diminua o QR, as barras ou a margem, ou use o código embaixo'}.`]);
  }
  if (g.barras && !g.barras.modulo_mm && g.barras.w < 1) {
    linhas.push(['erro', `<b>Não sobra espaço para o código de barras</b>${embaixo ? ' na faixa de baixo' : ''}. ${embaixo ? 'Diminua o QR, tire o número em texto' : 'Use o código embaixo'} ou uma etiqueta mais larga.`]);
  } else if (g.barras && g.barras.modulo_mm) {
    const pontos = g.barras.modulo_mm / 0.125;
    const fino = g.barras.modulo_mm < ETQ.MODULO_MIN_MM;
    linhas.push([fino ? 'atencao' : 'info', `Código de barras: ${g.barras.w.toLocaleString('pt-BR')} mm de largura — cada barra fina com ${g.barras.modulo_mm.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mm (≈ ${pontos.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pontos da Argox de 203 dpi)${fino ? `. Estreito: o leitor pode falhar — ${embaixo ? 'diminua o QR, tire o número em texto' : 'use o código embaixo'} ou uma etiqueta mais larga.` : '.'}`]);
  }
  linhas.push(['info', `Espaço dos campos: ${g.campos.w.toLocaleString('pt-BR')} × ${g.campos.h.toLocaleString('pt-BR')} mm. A prévia é a tela; confira a primeira impressão na Argox.`]);
  const COR = { erro: 'var(--red)', atencao: 'var(--amber)', ok: 'var(--green, #2E7D32)', info: 'var(--text3)' };
  box.innerHTML = linhas.map(([t, h]) => `<div class="etq-ed-aviso" data-tipo="${t}" style="color:${COR[t]}">${h}</div>`).join('');
}

function etqEdMarcar() { if (etqEditor) etqEditor.alterado = true; }
function etqEdCampo(ix, prop, valor) {
  const c = etqEditor && etqEditor.campos[ix];
  if (!c) return;
  c[prop] = valor;
  etqEdMarcar();
  etqRenderEditor(document.getElementById('etq-modelos-box'));
}
function etqEdTexto(ix, valor) { const c = etqEditor && etqEditor.campos[ix]; if (!c) return; c.rotulo = valor; etqEdMarcar(); etqEdPrevia(); }
function etqEdTamanho(ix, v) {
  const c = etqEditor && etqEditor.campos[ix];
  if (!c) return;
  if (['P', 'M', 'G'].includes(v)) { c.tam = v; delete c.pt; } else {
    const n = Number(v);
    if (Number.isFinite(n)) { c.pt = n; c.tam = n <= 5.5 ? 'P' : (n <= 7.5 ? 'M' : 'G'); }
  }
  etqEdMarcar(); etqEdPrevia();
}
function etqEdAlternar(ix, k) {
  const c = etqEditor && etqEditor.campos[ix];
  if (!c) return;
  if (c[k]) delete c[k]; else c[k] = true;
  if (k === 'negrito') c.negrito = !!c.negrito;
  etqEdMarcar();
  const lin = document.querySelector(`#etq-modelos-box .etq-ed-lin[data-ix="${ix}"]`);
  if (lin) lin.querySelectorAll('.etq-tg').forEach((b, i) => { const on = !!c[ETQ_OPCOES[i][0]]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  etqEdPrevia();
}
function etqEdLayout(k, v) {
  if (!etqEditor) return;
  const L = etqEditor.layout || { posicao: 'direita', qr_mm: null, barras_mm: null, numero: true, margem_mm: null, qr_posicao: 'lado', caixas: 'nenhuma' };
  if (k === 'numero') L.numero = !!v;
  else if (k === 'posicao') L.posicao = v === 'embaixo' ? 'embaixo' : 'direita';
  else if (k === 'qr_posicao') L.qr_posicao = ETQ.QR_POSICOES.includes(v) ? v : 'lado';
  else if (k === 'caixas') L.caixas = ETQ.CAIXAS.includes(v) ? v : 'nenhuma';
  else L[k] = v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  etqEditor.layout = L;
  etqEdMarcar(); etqEdPrevia();
}
function etqEdNumero(k, v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 10 || n > 500) return;
  etqEditor[k] = n; etqEdMarcar(); etqEdPrevia();
}
function etqEdMove(ix, delta) {
  const c = etqEditor.campos; const j = ix + delta;
  if (j < 0 || j >= c.length) return;
  [c[ix], c[j]] = [c[j], c[ix]];
  etqEdMarcar();
  etqRenderModelos();
}
function etqEdRemove(ix) { etqEditor.campos.splice(ix, 1); etqEdMarcar(); etqRenderModelos(); }
function etqEdAdd() { etqEditor.campos.push({ chave: 'tubo', rotulo: 'Tubo', tam: 'M', negrito: true }); etqEdMarcar(); etqRenderModelos(); }
function etqEdSetor(id, on) {
  const s = etqEditor.setores;
  const ix = s.indexOf(Number(id));
  if (on && ix < 0) s.push(Number(id));
  if (!on && ix >= 0) s.splice(ix, 1);
  etqEdMarcar();
  etqEdSetoresAviso();
}

// ── qual modelo cada setor usa DE FATO (a mesma regra do servidor, `resolverModelo`): o primeiro modelo que lista
//    o setor, na ordem padrão antes → mais antigo; sem nenhum, o primeiro sem setor marcado (o coringa); sem coringa,
//    o setor não imprime etiqueta. O editor simula como fica com ESTE modelo gravado.
/** os modelos ativos como ficariam com o modelo do editor gravado, na ordem do servidor */
function etqModelosComOEditor(ed) {
  const outros = etqModelos.filter((m) => !ed.id || Number(m.id) !== Number(ed.id))
    .map((m) => ({ id: Number(m.id), nome: m.nome, padrao: !!m.padrao, setores: (m.setores || []).map(Number) }));
  const este = { id: ed.id ? Number(ed.id) : Number.MAX_SAFE_INTEGER, nome: ed.nome || 'este modelo', padrao: !!ed.padrao, setores: ed.setores.map(Number), este: true };
  return [...outros, este].sort((a, b) => (Number(b.padrao) - Number(a.padrao)) || (a.id - b.id));
}
/** o modelo que o setor usa nesta lista: o primeiro que o lista; senão o coringa; senão nenhum */
function etqModeloDoSetor(lista, setorId) {
  return lista.find((m) => m.setores.includes(Number(setorId))) || lista.find((m) => !m.setores.length) || null;
}
/** os outros modelos que perdem setores para este ao salvar (com "tirar dos outros"); `fica_sem` = ficaria sem setor */
function etqSetoresATomar(ed) {
  const meus = new Set(ed.setores.map(Number));
  return etqModelos.filter((m) => (!ed.id || Number(m.id) !== Number(ed.id)) && (m.setores || []).some((s) => meus.has(Number(s))))
    .map((m) => {
      const resta = (m.setores || []).map(Number).filter((s) => !meus.has(s));
      return { id: Number(m.id), nome: m.nome, tira: (m.setores || []).map(Number).filter((s) => meus.has(s)), resta, fica_sem: !resta.length };
    });
}
/** o aviso embaixo dos setores: em que setor este modelo vale de fato, e quem continua valendo onde ele não vale */
function etqEdSetoresAviso() {
  const ed = etqEditor; const box = document.getElementById('etq-ed-setores-aviso');
  if (!ed || !box) return;
  const setores = (typeof SETORES !== 'undefined' ? SETORES : []).filter((s) => s.ativo !== false);
  const nomeDo = (id) => { const s = setores.find((x) => Number(x.id) === Number(id)); return s ? s.nome : `setor ${id}`; };
  const lista = etqModelosComOEditor(ed);
  const linhas = [];
  if (ed.setores.length) {
    const perdidos = ed.setores.map((id) => ({ id, m: etqModeloDoSetor(lista, id) })).filter((x) => x.m && !x.m.este);
    if (perdidos.length) {
      const porModelo = new Map();
      for (const x of perdidos) { if (!porModelo.has(x.m.nome)) porModelo.set(x.m.nome, []); porModelo.get(x.m.nome).push(nomeDo(x.id)); }
      const quem = [...porModelo].map(([nome, ss]) => `<b>${ss.map(esc).join(', ')}</b> continua(m) com o modelo «${esc(nome)}»`).join('; ');
      const tomar = etqSetoresATomar(ed);
      const ficaSem = tomar.filter((t) => t.fica_sem);
      linhas.push(['atencao', `${quem} — ele vem antes (o padrão primeiro; depois o mais antigo), então este modelo não vale nesse(s) setor(es).`]);
      linhas.push(['acao', `<label style="display:inline-flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" ${ed.tomarSetores ? 'checked' : ''} onchange="etqEditor.tomarSetores=this.checked;etqEdSetoresAviso()"> Ao salvar, tirar esse(s) setor(es) do(s) outro(s) modelo(s) — este passa a valer neles</label>`]);
      if (ficaSem.length) {
        linhas.push(['atencao', `«${ficaSem.map((t) => esc(t.nome)).join('», «')}» ficaria(m) sem setor nenhum — e um modelo sem setor é o coringa (passaria a imprimir nos setores que não têm modelo próprio). Por isso ${ficaSem.length > 1 ? 'eles não são mexidos' : 'ele não é mexido'}: deixe um setor ${ficaSem.length > 1 ? 'em cada um' : 'nele'} ou desative-o (Excluir) depois de salvar este.`]);
      }
    }
    const valeEm = ed.setores.filter((id) => { const m = etqModeloDoSetor(lista, id); return m && m.este; });
    if (valeEm.length) linhas.push(['ok', `Este modelo vale em: ${valeEm.map((id) => esc(nomeDo(id))).join(', ')}.`]);
  } else {
    const coringa = lista.find((m) => !m.setores.length);
    if (coringa && !coringa.este) {
      linhas.push(['atencao', `Sem setor marcado, este modelo seria o coringa — mas o coringa em uso é «${esc(coringa.nome)}», que vem antes: este não valeria em setor nenhum. Marque os setores.`]);
    } else {
      const sem = setores.filter((s) => !lista.some((m) => !m.este && m.setores.includes(Number(s.id))));
      const antes = etqModelos.find((m) => (!ed.id || Number(m.id) !== Number(ed.id)) && !(m.setores || []).length);
      linhas.push(['atencao', `Sem setor marcado = <b>CORINGA</b>: vale em todo setor que não tem modelo próprio${sem.length ? ` — hoje: ${sem.map((s) => esc(s.nome)).join(', ')}${antes ? '' : ' (que hoje <b>não imprimem</b> etiqueta e passam a imprimir com este)'}` : ' (todos os setores têm modelo próprio)'}. Para testar sem mexer na impressão, marque o(s) setor(es) que vão usar este modelo.`]);
    }
  }
  const COR = { atencao: 'var(--amber)', ok: 'var(--green, #2E7D32)', acao: 'var(--text2)' };
  box.innerHTML = linhas.map(([t, h]) => `<div class="etq-ed-aviso" data-tipo="${t}" style="color:${COR[t]}">${h}</div>`).join('');
}
/** começa de uma sugestão: troca os campos e o desenho (o nome, o tamanho, os setores e o código ficam) */
function etqEdSugestao(k) {
  const sg = ETQ.SUGESTOES[k];
  if (!sg || !etqEditor) return;
  if (etqEditor.campos.length && !confirm(`Trocar os campos e o desenho deste modelo pela sugestão “${sg.nome}”? Nada é gravado até você salvar.`)) return;
  etqEditor.campos = sg.campos.map((c) => ({ ...c }));
  etqEditor.layout = { ...sg.layout };
  if (etqEditor.codigo === 'NENHUM') etqEditor.codigo = 'AMBOS';
  etqEdMarcar();
  etqRenderModelos();
}
function etqCancelarEditor() {
  if (etqEditor && etqEditor.alterado && !confirm('Sair do editor sem salvar as mudanças deste modelo?')) return;
  etqEditor = null; etqRenderModelos();
}

/** o desenho a gravar — SEMPRE com as opções de 08/12 escritas (qr_posicao, caixas): o servidor preserva a opção que
 *  NÃO vem no corpo (é a tela anterior, aberta antes do deploy, que não as conhece) e grava null quando tudo é o de
 *  sempre (código à direita, tudo automático, número em texto, QR ao lado do código, sem separação) */
function etqLayoutParaGravar(L) {
  const l = L || {};
  const n = (v) => (v == null || v === '' ? null : v);
  return {
    posicao: l.posicao === 'embaixo' ? 'embaixo' : 'direita', qr_mm: n(l.qr_mm), barras_mm: n(l.barras_mm), margem_mm: n(l.margem_mm),
    numero: l.numero !== false,
    qr_posicao: ETQ.QR_POSICOES.includes(l.qr_posicao) ? l.qr_posicao : 'lado',
    caixas: ETQ.CAIXAS.includes(l.caixas) ? l.caixas : 'nenhuma',
  };
}

let etqSalvando = false;
async function etqSalvarModelo() {
  const ed = etqEditor;
  if (!ed || etqSalvando) return;
  const body = {
    nome: String(ed.nome || '').trim(),
    largura_mm: Number(ed.largura_mm),
    altura_mm: Number(ed.altura_mm),
    codigo: ed.codigo,
    padrao: !!ed.padrao,
    setores: ed.setores,
    campos: ed.campos.filter((c) => c.chave && c.chave !== 'attr:'),
    layout: etqLayoutParaGravar(ed.layout),
  };
  if (!body.nome) { toast('Informe o nome do modelo.'); return; }
  // "tirar os setores dos outros modelos": decidido ANTES de gravar (a lista é a de agora); o modelo que ficaria sem
  // setor nenhum não é mexido (sem setor = coringa: passaria a imprimir nos setores sem modelo próprio)
  const tomar = ed.tomarSetores && ed.setores.length ? etqSetoresATomar(ed).filter((t) => !t.fica_sem) : [];
  etqSalvando = true;
  try {
    if (ed.id) await api('pcp/etiquetas/modelos?id=' + ed.id, { method: 'PUT', body });
    else await api('pcp/etiquetas/modelos', { method: 'POST', body });
    // só depois de este estar gravado: se ele falhar, nenhum outro modelo perde setor
    const falhas = [];
    for (const t of tomar) {
      try { await api('pcp/etiquetas/modelos?id=' + t.id, { method: 'PUT', body: { setores: t.resta } }); } catch (e) { falhas.push(`«${t.nome}»: ${e.message}`); }
    }
    if (tomar.length && !falhas.length) toast(`Modelo salvo — ${etqNomesDosSetores([...new Set(tomar.flatMap((t) => t.tira))]).join(', ')} passa(m) a usar este modelo.`);
    else if (falhas.length) toast('Modelo salvo, mas não deu para tirar o setor de: ' + falhas.join('; '));
    else toast('Modelo salvo.');
    etqEditor = null;
    await renderEtiquetas();
    if (etqPedidos.length && document.getElementById('etq-conteudo')?.querySelector('.et')) etqPreview();
  } catch (e) { toast('Erro ao salvar: ' + e.message); } finally { etqSalvando = false; }
}

async function etqExcluirModelo(id) {
  if (!confirm('Desativar este modelo de etiqueta?')) return;
  try {
    await api('pcp/etiquetas/modelos?id=' + id, { method: 'DELETE' });
    toast('Modelo desativado.');
    await renderEtiquetas();
  } catch (e) { toast(e.message); }
}
