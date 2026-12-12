// ─── ESTOQUE DE TECIDO (04/12/2026) ──────────────────────────────────────────
// Pedido do cliente: o plano de corte do tecido tem de usar os ROLOS que a fábrica tem — cada rolo com o seu
// comprimento — em vez de supor rolos iguais de 50 m. Aqui se cadastram os rolos (vários de uma vez), se
// marcam os rolos IGUAIS (sem diferença de tom/faixa entre si: só eles podem dividir um cômodo maior que um
// rolo), a faixa do sheer quando o rolo veio diferente do padrão da coleção, a sobra medida depois do corte e
// a baixa pelo plano de um pedido. Rotas: /api/pcp/tecido/* (routes/tecido-estoque.js).
// Arquivo novo de propósito (regra: arquivo novo > editar o app.js).

let ESTQ = {
  rolos: [], resumo: [], cartoes: [], colecoes: [], mapaColecoes: new Map(), nucleo: null, motivo: null, colecoesEm: 0,
  sel: new Set(), filtro: { colecao: '', cor: '', largura: '' }, editando: null,
  busca: '', buscaExata: false, aoCarregar: null,
  // 08/12/2026 (revisão): a carga em curso, a sequência das cargas e das buscas, e o texto já procurado em TODAS as situações
  carregando: null, cargaSeq: 0, buscaSeq: 0, procuradoEmTodas: null,
};
const ESTQ_SITUACAO = { disponivel: 'disponível', esgotado: 'esgotado', inativo: 'inativo' };
const ESTQ_SITUACAO_PLURAL = { disponivel: 'disponíveis', esgotado: 'esgotados', inativo: 'inativos', todas: 'todas as situações' };
const ESTQ_SEM_COR = '__sem__';
const estqNorm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const estqN = (v, casas = 2) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas }));
const estqM = (v) => `${estqN(v)} m`;
const estqLarg = (v) => `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} m`;
const estqChaveLarg = (v) => Number(v).toFixed(3);
const estqChaveTecido = (r) => `${estqNorm(r.colecao)}|${estqNorm(r.cor)}|${estqChaveLarg(r.largura_m)}`;
const estqPodeEditar = () => podeEditar('estoque') || podeEditar('fila');
const estqVal = (id) => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
const estqColecao = (nome) => ESTQ.mapaColecoes.get(estqNorm(nome)) || null;

// a mesma leitura de número do servidor (tecido-estoque.js lerNumero): 12 · 12,5 · 12.5 · 1.234,5; "1.250" é ambíguo
function estqNumero(v) {
  const t = String(v ?? '').replace(/\s/g, '');
  if (t === '') return null;
  if (/^\d+$/.test(t)) return Number(t);
  if (/^\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return NaN;
  if (/^\d+\.\d+$/.test(t)) return Number(t);
  return NaN;
}
// a lista de metros (o servidor confere de novo): um número por rolo; espaço, linha ou ";" separam; vírgula é decimal
function estqLerLista(texto) {
  const metros = [];
  for (const tok of String(texto || '').split(/[\s;]+/)) {
    if (!tok || /^m$/i.test(tok)) continue;
    const t = tok.replace(/m$/i, '').replace(/,$/, '').replace(/m$/i, '');
    if (!t) continue;
    const n = estqNumero(t);
    if (n == null || Number.isNaN(n)) return { metros, erro: `“${tok}” não é um número de metros (use vírgula nos decimais, sem ponto de milhar)` };
    const m = Math.round(n * 100) / 100;
    if (!(m > 0) || m > 2000) return { metros, erro: `“${tok}”: cada rolo tem de ter mais de 0 m e no máximo 2.000 m` };
    metros.push(m);
  }
  if (metros.length > 200) return { metros, erro: `No máximo 200 rolos de uma vez (a lista tem ${metros.length})` };
  return { metros, erro: null };
}

async function estqCarregarColecoes(forcar) {
  if (!forcar && ESTQ.colecoesEm && Date.now() - ESTQ.colecoesEm < 60000) return;
  try {
    const r = await api('pcp/tecido/colecoes');
    ESTQ.colecoes = (r.data || []).slice().sort((a, b) => String(a.colecao).localeCompare(String(b.colecao), 'pt-BR'));
    ESTQ.nucleo = !!r.nucleo;
    ESTQ.motivo = r.motivo || null;
  } catch (e) {
    ESTQ.nucleo = false;
    ESTQ.motivo = e.message;
  }
  ESTQ.mapaColecoes = new Map(ESTQ.colecoes.map((c) => [estqNorm(c.colecao), c]));
  ESTQ.colecoesEm = Date.now();
}

/** carrega a lista da situação escolhida. Cargas que se sobrepõem (a situação mudou, a busca procurou em todas): só a
 *  ÚLTIMA desenha a tela — a resposta de uma carga superada é descartada; `ESTQ.carregando` é a carga em curso */
function renderEstoque() {
  const p = estqCarregarLista(++ESTQ.cargaSeq);
  ESTQ.carregando = p;
  return p.finally(() => { if (ESTQ.carregando === p) ESTQ.carregando = null; });
}
/** espera a carga em curso — e as que vierem atrás dela — terminar */
async function estqEsperarCarga() {
  while (ESTQ.carregando) { try { await ESTQ.carregando; } catch (e) { return; } }
}
async function estqCarregarLista(seq) {
  const info = document.getElementById('estq-info');
  if (!info) return;
  const pode = estqPodeEditar();
  document.querySelectorAll('#sec-estoque [data-estq-escrita]').forEach((b) => { b.style.display = pode ? '' : 'none'; });
  document.querySelectorAll('#sec-estoque [data-estq-etiqueta]').forEach((b) => { b.style.display = estqPodeEtiquetar() ? '' : 'none'; });
  info.textContent = 'Carregando…';
  const situacao = document.getElementById('estq-situacao').value;
  try {
    const [r] = await Promise.all([api('pcp/tecido/rolos?situacao=' + encodeURIComponent(situacao)), estqCarregarColecoes()]);
    if (seq !== ESTQ.cargaSeq) return;   // outra carga começou depois desta: ela é que vale
    ESTQ.rolos = r.data || [];
    ESTQ.resumo = r.resumo || [];
  } catch (e) {
    if (seq !== ESTQ.cargaSeq) return;
    ESTQ.ultimaCarga = { seq, situacao, ok: false, erro: e.message };   // a busca do campo Rolo não conclui sobre ela
    info.textContent = '';
    document.getElementById('estq-tabela').innerHTML = `<div style="color:var(--red);font-size:12px">Erro: ${esc(e.message)}</div>`;
    return;
  }
  ESTQ.ultimaCarga = { seq, situacao, ok: true };
  const ids = new Set(ESTQ.rolos.map((r) => r.id));
  ESTQ.sel = new Set([...ESTQ.sel].filter((id) => ids.has(id)));
  estqPopularFiltros();
  estqDesenhar();
  if (ESTQ.aoCarregar) { const fn = ESTQ.aoCarregar; ESTQ.aoCarregar = null; fn(); }
}

// ── FILTROS (na tela: coleção, cor, largura; a situação vai ao servidor) ─────────────────────────
function estqPopularFiltros() {
  const f = ESTQ.filtro;
  const opcoes = (lista, chave, rotulo) => {
    const vistos = new Map();
    for (const r of lista) { const k = chave(r); if (!vistos.has(k)) vistos.set(k, rotulo(r)); }
    return [...vistos.entries()];
  };
  const sel = (id, todas, pares, atual) => {
    const el = document.getElementById(id);
    const valido = pares.some(([k]) => k === atual);
    el.innerHTML = `<option value="">${todas}</option>` + pares.map(([k, rot]) => `<option value="${esc(k)}" ${valido && k === atual ? 'selected' : ''}>${esc(rot)}</option>`).join('');
    return valido ? atual : '';
  };
  const cols = opcoes(ESTQ.rolos, (r) => estqNorm(r.colecao), (r) => r.colecao).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  f.colecao = sel('estq-colecao', 'Todas', cols, f.colecao);
  const daColecao = ESTQ.rolos.filter((r) => !f.colecao || estqNorm(r.colecao) === f.colecao);
  const cores = opcoes(daColecao, (r) => (r.cor ? estqNorm(r.cor) : ESTQ_SEM_COR), (r) => r.cor || '(sem cor)').sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  f.cor = sel('estq-cor', 'Todas', cores, f.cor);
  const daCor = daColecao.filter((r) => estqPassaCor(r, f.cor));
  const larguras = opcoes(daCor, (r) => estqChaveLarg(r.largura_m), (r) => estqLarg(r.largura_m)).sort((a, b) => Number(a[0]) - Number(b[0]));
  f.largura = sel('estq-largura', 'Todas', larguras, f.largura);
}
const estqPassaCor = (r, cor) => !cor || (cor === ESTQ_SEM_COR ? !r.cor : estqNorm(r.cor) === cor);
// a busca (08/12/2026): o código do rolo — o leitor de código de barras digita "R-0007" — ou o lote. Código EXATO
// mostra só aquele rolo, sejam quais forem os outros filtros (a situação vem do servidor: ver estqBuscaEnter).
const estqPassa = (r) => {
  const b = ESTQ.busca;
  if (b && ESTQ.buscaExata) return estqNorm(r.codigo) === b;
  const f = ESTQ.filtro;
  return (!f.colecao || estqNorm(r.colecao) === f.colecao) && estqPassaCor(r, f.cor) && (!f.largura || estqChaveLarg(r.largura_m) === f.largura)
    && (!b || estqNorm(r.codigo).includes(b) || estqNorm(r.lote).includes(b));
};
function estqFiltroMudou(qual) {
  ESTQ.filtro[qual] = document.getElementById(`estq-${qual}`).value;
  if (qual === 'colecao') { ESTQ.filtro.cor = ''; ESTQ.filtro.largura = ''; }
  if (qual === 'cor') ESTQ.filtro.largura = '';
  estqPopularFiltros();
  estqDesenhar();
}
function estqFiltrarCartao(i) {
  const g = ESTQ.cartoes[i];
  if (!g) return;
  ESTQ.filtro = { colecao: estqNorm(g.colecao), cor: g.cor ? estqNorm(g.cor) : ESTQ_SEM_COR, largura: estqChaveLarg(g.largura_m) };
  estqPopularFiltros();
  estqDesenhar();
  document.getElementById('estq-tabela').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── A PÁGINA: avisos, números, um cartão por tecido e a tabela dos rolos ─────────────────────────
function estqFaixaTexto(r) {
  if (r.faixa_tecido_cm != null && r.faixa_tela_cm != null) return `<b>${estqN(r.faixa_tecido_cm)} / ${estqN(r.faixa_tela_cm)} cm</b> <small style="color:var(--text3)">deste rolo</small>`;
  const c = estqColecao(r.colecao);
  const fp = c && c.faixa_padrao;
  if (fp && fp.tecido_cm != null && fp.tela_cm != null) return `<span style="color:var(--text3)">padrão da coleção: ${estqN(fp.tecido_cm)} / ${estqN(fp.tela_cm)} cm</span>`;
  if (c && c.familia && c.familia !== 'sheer') return '<span style="color:var(--text3)" title="coleção sem faixa (não é sheer)">—</span>';
  return '<span style="color:var(--text3)">padrão da coleção</span>';
}
function estqSituacaoBadge(s) {
  const cls = s === 'disponivel' ? 'st-ok' : (s === 'esgotado' ? 'st-gray' : 'st-atencao');
  return `<span class="st ${cls}">${esc(ESTQ_SITUACAO[s] || s)}</span>`;
}

function estqDesenhar() {
  const pode = estqPodeEditar();
  const podeEtq = estqPodeEtiquetar();
  const marca = pode || podeEtq;   // a caixinha de seleção serve aos iguais (quem edita) e às etiquetas
  ESTQ.buscaExata = !!ESTQ.busca && ESTQ.rolos.some((r) => estqNorm(r.codigo) === ESTQ.busca);
  const lista = ESTQ.rolos.filter(estqPassa);
  const f = ESTQ.filtro;
  const daBusca = ESTQ.busca ? new Set(lista.map(estqChaveTecido)) : null;
  const cartoes = ESTQ.resumo.filter((g) => (daBusca
    ? daBusca.has(estqChaveTecido(g))
    : (!f.colecao || estqNorm(g.colecao) === f.colecao) && estqPassaCor(g, f.cor) && (!f.largura || estqChaveLarg(g.largura_m) === f.largura)));
  ESTQ.cartoes = cartoes;
  // os números do topo: com a busca (o leitor, o QR), os dos rolos ACHADOS — os cartões mostram os tecidos deles inteiros
  const somaRolos = { rolos: lista.length };
  if (ESTQ.busca) for (const k of ['metros', 'reservado_m', 'disponivel_m']) somaRolos[k] = lista.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const soma = (k) => (ESTQ.busca ? somaRolos[k] : cartoes.reduce((a, g) => a + (Number(g[k]) || 0), 0));
  const situacao = document.getElementById('estq-situacao').value;
  document.getElementById('estq-info').textContent = `${lista.length} rolo(s)${lista.length !== ESTQ.rolos.length ? ` de ${ESTQ.rolos.length}` : ''} · ${cartoes.length} tecido(s)`;

  const avisos = [];
  if (ESTQ.nucleo === false) avisos.push(`<div class="card" style="border-left:4px solid var(--amber);font-size:12px">⚠ Motor de cálculo (Núcleo de Produtos) sem resposta: a faixa padrão das coleções não aparece e, no cadastro, a coleção, a cor e a largura são digitadas.${ESTQ.motivo ? ` <span style="color:var(--text3)">(${esc(ESTQ.motivo)})</span>` : ''}</div>`);
  const acima = lista.filter((r) => r.reservado_m > r.metros + 0.01);
  if (acima.length) avisos.push(`<div class="card" style="border-left:4px solid var(--red);font-size:12px">⚠ ${acima.length} rolo(s) com mais tecido reservado do que têm (${esc(acima.slice(0, 6).map((r) => r.codigo).join(', '))}${acima.length > 6 ? '…' : ''}) — o plano desses pedidos conta com tecido que o rolo não tem: reemita o plano do pedido.</div>`);
  document.getElementById('estq-avisos').innerHTML = avisos.join('');

  document.getElementById('estq-metricas').innerHTML = `
    <div class="metric"><div class="metric-label">Rolos</div><div class="metric-value">${soma('rolos')}</div><div class="metric-sub">${ESTQ.busca ? `achados pela busca “${esc(estqVal('estq-busca'))}”` : esc(ESTQ_SITUACAO_PLURAL[situacao] || situacao)}</div></div>
    <div class="metric"><div class="metric-label">Metros hoje</div><div class="metric-value">${estqN(soma('metros'), 1)}</div><div class="metric-sub">o que está nos rolos</div></div>
    <div class="metric warn"><div class="metric-label">Reservado</div><div class="metric-value">${estqN(soma('reservado_m'), 1)}</div><div class="metric-sub">para os planos emitidos</div></div>
    <div class="metric ok"><div class="metric-label">Disponível</div><div class="metric-value">${estqN(soma('disponivel_m'), 1)}</div><div class="metric-sub">livre para novos planos</div></div>`;

  document.getElementById('estq-cards').innerHTML = cartoes.map((g, i) => `
    <div class="card estq-card">
      <div class="estq-card-tit" onclick="estqFiltrarCartao(${i})" title="Mostrar só os rolos deste tecido"><b>${esc(g.colecao)}</b>${g.cor ? ` · ${esc(g.cor)}` : ''} · ${estqLarg(g.largura_m)}</div>
      <div class="estq-card-num"><b>${g.rolos}</b> rolo(s) · <b>${estqM(g.metros)}</b></div>
      <div class="estq-card-sub">reservado ${estqM(g.reservado_m)} · disponível <b style="color:var(--green)">${estqM(g.disponivel_m)}</b></div>
      <div class="estq-card-grupos">${g.grupos.length
        ? 'Iguais: ' + g.grupos.map((x) => `<span class="estq-chip">${esc(x.grupo)}</span> ${x.rolos} rolo(s) · ${estqM(x.metros)}`).join(' &nbsp;')
        : '<span style="color:var(--text3)">nenhum grupo de iguais</span>'}</div>
    </div>`).join('') || (ESTQ.rolos.length ? '' : `<div class="card" style="font-size:12px;grid-column:1/-1">Nenhum rolo ${situacao === 'todas' ? 'cadastrado' : esc(ESTQ_SITUACAO[situacao] || '')} ainda.${pode ? ' Use <b>+ Rolos</b> para cadastrar — vários de uma vez (ex.: “50 51 47 43” = 4 rolos).' : ''}</div>`);

  const todosMarcados = lista.length > 0 && lista.every((r) => ESTQ.sel.has(r.id));
  document.getElementById('estq-tabela').innerHTML = lista.length ? `<table>
    <thead><tr>
      ${marca ? `<th style="width:28px"><input type="checkbox" ${todosMarcados ? 'checked' : ''} onchange="estqSelecionarTodos(this.checked)" title="selecionar todos os rolos da lista" aria-label="selecionar todos"></th>` : ''}
      <th>Código</th><th>Coleção</th><th>Cor</th><th style="text-align:right">Largura</th><th style="text-align:right">Metros hoje</th>
      <th>Reservado (pedido: m)</th><th style="text-align:right">Disponível</th><th>Iguais</th><th>Lote</th><th>Faixa tecido / tela</th><th>Situação</th>${marca ? '<th></th>' : ''}
    </tr></thead>
    <tbody>${lista.map((r) => {
      const acimaDoRolo = r.reservado_m > r.metros + 0.01;
      const acao = r.situacao === 'inativo'
        ? `<button class="btn btn-outline estq-acao" onclick="estqMudarSituacao(${r.id}, 'disponivel')">Reativar</button>`
        : (r.reservas.length
          ? `<button class="btn btn-outline estq-acao" onclick="estqMudarSituacao(${r.id}, 'inativo')" title="Rolo reservado não se exclui: inativo, ele sai do estoque e o histórico fica">Inativar</button>`
          : `<button class="btn btn-outline estq-acao" style="color:var(--red);border-color:var(--red)" onclick="estqExcluir(${r.id})">Excluir</button>`);
      return `<tr class="${ESTQ.sel.has(r.id) ? 'estq-sel' : ''}" data-estq-id="${r.id}">
        ${marca ? `<td><input type="checkbox" ${ESTQ.sel.has(r.id) ? 'checked' : ''} onchange="estqSelecionar(${r.id}, this.checked)" aria-label="selecionar ${esc(r.codigo)}"></td>` : ''}
        <td style="font-family:monospace;font-weight:700;white-space:nowrap">${esc(r.codigo)}${estqMarcaEtiqueta(r)}</td>
        <td class="td-produto">${esc(r.colecao)}</td>
        <td>${r.cor ? esc(r.cor) : '<span style="color:var(--text3)">—</span>'}</td>
        <td style="text-align:right">${estqLarg(r.largura_m)}</td>
        <td style="text-align:right;font-weight:700">${estqM(r.metros)}${r.metros_entrada != null && r.metros > r.metros_entrada + 0.004
          ? `<br><small style="color:var(--amber);font-weight:600" title="“Metros hoje” é o que o plano de corte usa: confira (Editar) — o rolo não pode ter mais do que tinha ao chegar">⚠ mais que a entrada (${estqM(r.metros_entrada)})</small>`
          : (r.metros_entrada != null && Math.abs(r.metros_entrada - r.metros) > 0.004 ? `<br><small style="color:var(--text3);font-weight:400">entrou com ${estqM(r.metros_entrada)}</small>` : '')}</td>
        <td style="font-size:11px">${r.reservas.length ? r.reservas.map((x) => `${esc(x.pedido)}: <b>${estqM(x.metros)}</b>`).join('<br>') : '<span style="color:var(--text3)">—</span>'}${acimaDoRolo ? '<br><span class="st st-vencido">acima do que o rolo tem</span>' : ''}</td>
        <td style="text-align:right;font-weight:700;color:${r.disponivel_m > 0 ? 'var(--green)' : 'var(--text3)'}">${estqM(r.disponivel_m)}</td>
        <td>${r.grupo ? `<span class="estq-chip" title="rolos iguais: mesmo grupo, mesmo tecido, cor e largura">${esc(r.grupo)}</span>` : '<span style="color:var(--text3)">—</span>'}</td>
        <td>${r.lote ? esc(r.lote) : '<span style="color:var(--text3)">—</span>'}</td>
        <td style="font-size:11px">${estqFaixaTexto(r)}</td>
        <td>${estqSituacaoBadge(r.situacao)}${r.obs ? ` <span title="${esc(r.obs)}" style="cursor:help">📝</span>` : ''}</td>
        ${marca ? `<td style="white-space:nowrap">
          ${podeEtq ? `<button class="btn btn-outline estq-acao" onclick="estqEtiquetaDoRolo(${r.id})" title="Imprimir a etiqueta deste rolo (código, iguais, metros, tecido — com código de barras e QR)">🏷 Etiqueta</button>` : ''}
          ${pode ? `<button class="btn btn-outline estq-acao" onclick="estqEditar(${r.id})">Editar</button>
          <button class="btn btn-outline estq-acao" onclick="estqSobra(${r.id})">Registrar sobra</button>
          ${acao}` : ''}</td>` : ''}
      </tr>`;
    }).join('')}</tbody></table>`
    : `<div style="color:var(--text3);font-size:12px">${ESTQ.busca ? estqTextoSemResultado() : (ESTQ.rolos.length ? 'Nenhum rolo com este filtro.' : 'Nenhum rolo nesta situação.')}</div>`;
  estqAtualizarBotoes();
}

function estqAtualizarBotoes() {
  const n = ESTQ.sel.size;
  const b1 = document.getElementById('estq-btn-iguais');
  const b2 = document.getElementById('estq-btn-desmarcar');
  if (b1) b1.textContent = `Marcar selecionados como iguais${n ? ` (${n})` : ''}`;
  if (b2) b2.textContent = `Desmarcar iguais${n ? ` (${n})` : ''}`;
  const b3 = document.getElementById('estq-btn-etiquetas');
  if (b3) b3.textContent = `🏷 Etiquetas dos rolos${n ? ` (${n} selecionado${n > 1 ? 's' : ''})` : ''}`;
}
function estqSelecionar(id, marcado) {
  if (marcado) ESTQ.sel.add(id); else ESTQ.sel.delete(id);
  const tr = document.querySelector(`#estq-tabela tr[data-estq-id="${id}"]`);
  if (tr) tr.classList.toggle('estq-sel', !!marcado);
  estqAtualizarBotoes();
}
function estqSelecionarTodos(marcado) {
  for (const r of ESTQ.rolos.filter(estqPassa)) { if (marcado) ESTQ.sel.add(r.id); else ESTQ.sel.delete(r.id); }
  estqDesenhar();
}

// ── IGUAIS ───────────────────────────────────────────────────────────────────
async function estqMarcarIguaisAgora() {
  const rolos = ESTQ.rolos.filter((r) => ESTQ.sel.has(r.id));
  if (rolos.length < 2) { toast('Selecione 2 ou mais rolos do mesmo tecido, cor e largura (caixinha à esquerda de cada rolo).'); return; }
  if (new Set(rolos.map(estqChaveTecido)).size > 1) { toast('Só rolos do mesmo tecido, da mesma cor e da mesma largura podem ser iguais.'); return; }
  if (!confirm(`Marcar ${rolos.length} rolos como IGUAIS (${rolos.map((r) => r.codigo).join(', ')})?\n\nIguais = sem diferença entre si (mesmo tom, mesma faixa). No plano de corte, só rolos iguais podem dividir um cômodo maior que um rolo.`)) return;
  try {
    const r = await api('pcp/tecido/rolos/iguais', { method: 'POST', body: { ids: rolos.map((x) => x.id) } });
    toast(`${rolos.length} rolos marcados como iguais — grupo ${r.grupo}.`);
    ESTQ.sel.clear();
    await renderEstoque();
  } catch (e) { toast('Erro: ' + e.message); }
}
async function estqDesmarcarIguaisAgora() {
  const rolos = ESTQ.rolos.filter((r) => ESTQ.sel.has(r.id) && r.grupo);
  if (!rolos.length) { toast('Selecione rolos que estão num grupo de iguais.'); return; }
  if (!confirm(`Tirar ${rolos.length} rolo(s) do grupo de iguais (${rolos.map((r) => `${r.codigo} · ${r.grupo}`).join(', ')})?`)) return;
  try {
    await api('pcp/tecido/rolos/iguais', { method: 'POST', body: { ids: rolos.map((x) => x.id), grupo: null } });
    toast(`${rolos.length} rolo(s) fora do grupo de iguais.`);
    ESTQ.sel.clear();
    await renderEstoque();
  } catch (e) { toast('Erro: ' + e.message); }
}

// ── O FORMULÁRIO (cadastro e edição): coleção, cor e largura do catálogo do Núcleo ─────────────
function estqAbrirModal(titulo, corpo, rodape) {
  document.getElementById('modal-title').textContent = titulo;
  document.getElementById('modal-body-content').innerHTML = `<div class="estq-form" style="grid-column:1/-1">${corpo}</div>`;
  document.getElementById('modal-footer').innerHTML = rodape;
  document.getElementById('modal-overlay').classList.add('open');
}
function estqControleColecao(valor) {
  const online = ESTQ.nucleo && ESTQ.colecoes.length;
  if (!online) {
    const doEstoque = [...new Set(ESTQ.rolos.map((r) => r.colecao))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return `<input type="text" id="estq-f-colecao" maxlength="200" list="estq-dl-colecoes" value="${esc(valor || '')}" placeholder="nome da coleção, como no cadastro" oninput="estqColecaoMudou()">
      <datalist id="estq-dl-colecoes">${doEstoque.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
  }
  const conhecido = !valor || ESTQ.mapaColecoes.has(estqNorm(valor));
  return `<select id="estq-f-colecao" onchange="estqColecaoMudou()">
    <option value="">— escolha a coleção —</option>
    ${conhecido ? '' : `<option value="${esc(valor)}" selected>${esc(valor)} (fora do catálogo)</option>`}
    ${ESTQ.colecoes.map((c) => `<option value="${esc(c.colecao)}" ${valor && estqNorm(c.colecao) === estqNorm(valor) ? 'selected' : ''}>${esc(c.colecao)}</option>`).join('')}
  </select>`;
}
function estqCorTexto(valor, colecao) {
  const doEstoque = [...new Set(ESTQ.rolos.filter((r) => r.cor && (!colecao || estqNorm(r.colecao) === estqNorm(colecao))).map((r) => r.cor))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return `<input type="text" id="estq-f-cor" maxlength="100" value="${esc(valor || '')}" list="estq-dl-cores" placeholder="ex.: Off White">
    <datalist id="estq-dl-cores">${doEstoque.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
}
function estqControleCor(col, valor) {
  const cores = col && col.cores && col.cores.length ? col.cores : null;
  if (!cores || (valor && !cores.some((c) => estqNorm(c) === estqNorm(valor)))) return estqCorTexto(valor, col ? col.colecao : estqVal('estq-f-colecao'));
  return `<select id="estq-f-cor" onchange="estqCorMudou()">
    <option value="">— escolha a cor —</option>
    ${cores.map((c) => `<option value="${esc(c)}" ${valor && estqNorm(c) === estqNorm(valor) ? 'selected' : ''}>${esc(c)}</option>`).join('')}
    <option value="__outra__">outra cor (digitar)…</option>
  </select>`;
}
function estqCorMudou() {
  const s = document.getElementById('estq-f-cor');
  if (s && s.value === '__outra__') {
    document.getElementById('estq-f-cor-wrap').innerHTML = estqCorTexto('', estqVal('estq-f-colecao'));
    document.getElementById('estq-f-cor').focus();
  }
}
function estqControleLargura(col, valor) {
  const larguras = col && col.larguras && col.larguras.length ? col.larguras : null;
  const temValor = valor != null && valor !== '';
  const casa = (x) => temValor && Math.abs(Number(x) - Number(valor)) < 0.0005;
  if (!larguras || (temValor && !larguras.some(casa))) {
    return `<input type="text" id="estq-f-larg" inputmode="decimal" value="${temValor ? esc(String(valor).replace('.', ',')) : ''}" placeholder="em METROS, ex.: 2,80">`;
  }
  const unica = larguras.length === 1 && !temValor;
  return `<select id="estq-f-larg"><option value="">— escolha —</option>${larguras.map((x) => `<option value="${x}" ${casa(x) || unica ? 'selected' : ''}>${estqLarg(x)}</option>`).join('')}</select>`;
}
function estqDicaFaixa(col) {
  const fp = col && col.faixa_padrao;
  const padrao = fp && fp.tecido_cm != null && fp.tela_cm != null
    ? `Padrão da coleção: faixa de tecido <b>${estqN(fp.tecido_cm)} cm</b> · faixa de tela <b>${estqN(fp.tela_cm)} cm</b>. `
    : (col ? 'O Motor de cálculo não informa a faixa padrão desta coleção. ' : '');
  const naoSheer = col && col.familia && col.familia !== 'sheer' ? ' Esta coleção não é sheer: normalmente fica vazio.' : '';
  return `${padrao}Preencha só se este lote veio diferente do padrão — as duas, ou nenhuma.${naoSheer}`;
}
function estqColecaoMudou() {
  const col = estqColecao(estqVal('estq-f-colecao'));
  const corAtual = estqVal('estq-f-cor');
  document.getElementById('estq-f-cor-wrap').innerHTML = estqControleCor(col, corAtual && corAtual !== '__outra__' ? corAtual : '');
  document.getElementById('estq-f-larg-wrap').innerHTML = estqControleLargura(col, null);
  document.getElementById('estq-f-faixa-dica').innerHTML = estqDicaFaixa(col);
}
function estqMarcarCampo(campo) {
  document.querySelectorAll('.estq-form .estq-campo-erro').forEach((el) => el.classList.remove('estq-campo-erro'));
  const ids = { colecao: 'estq-f-colecao', cor: 'estq-f-cor', largura_m: 'estq-f-larg', lista_metros: 'estq-f-metros', metros: 'estq-f-metros', metros_entrada: 'estq-f-entrada', lote: 'estq-f-lote', grupo: 'estq-f-grupo', faixa_tecido_cm: 'estq-f-ftec', faixa_tela_cm: 'estq-f-ftela', obs: 'estq-f-obs', situacao: 'estq-f-sit', pedido: 'estq-f-pedido' };
  const el = campo && document.getElementById(ids[campo] || '');
  if (el) { el.classList.add('estq-campo-erro'); el.focus(); }
}
const estqCampo = (rotulo, controle, { larga = false, dica = '', id = '' } = {}) => `<div class="form-group${larga ? ' estq-larga' : ''}"${id ? ` id="${id}"` : ''}><label>${rotulo}</label>${controle}${dica ? `<div class="estq-dica">${dica}</div>` : ''}</div>`;

// + ROLOS — vários de uma vez
async function estqNovosRolos() {
  if (!estqPodeEditar()) { toast('Você não tem permissão para cadastrar rolos.'); return; }
  await estqCarregarColecoes();
  const f = ESTQ.filtro;
  // abre já no tecido filtrado na tela (o caso de "chegou mais um lote deste tecido")
  const filtrada = f.colecao ? (ESTQ.rolos.find((r) => estqNorm(r.colecao) === f.colecao) || null) : null;
  const colIni = filtrada ? filtrada.colecao : '';
  const col = estqColecao(colIni);
  const corIni = filtrada && f.cor && f.cor !== ESTQ_SEM_COR ? (ESTQ.rolos.find((r) => estqNorm(r.colecao) === f.colecao && estqNorm(r.cor) === f.cor) || {}).cor || '' : '';
  const largIni = f.largura ? Number(f.largura) : null;
  estqAbrirModal('Cadastrar rolos de tecido', `
    ${estqCampo('Coleção *', estqControleColecao(colIni), { larga: true })}
    ${estqCampo('Cor', `<span id="estq-f-cor-wrap">${estqControleCor(col, corIni)}</span>`)}
    ${estqCampo('Largura do rolo (m) *', `<span id="estq-f-larg-wrap">${estqControleLargura(col, largIni)}</span>`)}
    ${estqCampo('Metros de cada rolo *', '<textarea id="estq-f-metros" rows="3" placeholder="50 51 47 43" oninput="estqPrevia()"></textarea>', { larga: true, dica: 'Um por linha ou separados por espaço — ex.: <b>50 51 47 43</b> = 4 rolos (vírgula nos decimais: 47,5). <span id="estq-f-previa" style="font-weight:700;color:var(--text)"></span>' })}
    <div class="form-group estq-larga"><label class="estq-check"><input type="checkbox" id="estq-f-iguais"> marcar todos como iguais (sem diferença entre si)</label>
      <div class="estq-dica">Mesmo tom, mesma faixa — por exemplo, rolos do mesmo lote do fornecedor. No plano de corte, só rolos iguais podem dividir um cômodo maior que um rolo.</div></div>
    ${estqCampo('Lote', '<input type="text" id="estq-f-lote" maxlength="80" placeholder="opcional (lote do fornecedor)">')}
    ${estqCampo('Observação', '<input type="text" id="estq-f-obs" maxlength="2000" placeholder="opcional">')}
    ${estqCampo('Faixa de tecido (cm)', '<input type="text" id="estq-f-ftec" inputmode="decimal" placeholder="vazio = padrão">')}
    ${estqCampo('Faixa de tela (cm)', '<input type="text" id="estq-f-ftela" inputmode="decimal" placeholder="vazio = padrão">')}
    <div class="estq-dica estq-larga" id="estq-f-faixa-dica">${estqDicaFaixa(col)}</div>`,
  '<button class="btn btn-outline" onclick="closeModal()">Cancelar</button><button class="btn btn-red" id="estq-f-salvar" onclick="estqSalvarNovos()">Cadastrar rolos</button>');
  setTimeout(() => document.getElementById(colIni ? 'estq-f-metros' : 'estq-f-colecao')?.focus(), 60);
}
function estqPrevia() {
  const el = document.getElementById('estq-f-previa');
  if (!el) return;
  const r = estqLerLista(estqVal('estq-f-metros'));
  if (r.erro) { el.innerHTML = `<br><span style="color:var(--red)">⚠ ${esc(r.erro)}</span>`; return; }
  el.innerHTML = r.metros.length ? `<br>${r.metros.length} rolo(s) · ${estqM(r.metros.reduce((a, m) => a + m, 0))}` : '';
}
async function estqSalvarNovos() {
  const btn = document.getElementById('estq-f-salvar');
  if (!btn || btn.disabled) return;
  const corEl = document.getElementById('estq-f-cor');
  if (!estqVal('estq-f-colecao')) { estqMarcarCampo('colecao'); toast('Escolha a coleção.'); return; }
  if (corEl && corEl.tagName === 'SELECT' && !corEl.value) { estqMarcarCampo('cor'); toast('Escolha a cor do rolo (ou “outra cor”).'); return; }
  if (!estqVal('estq-f-larg')) { estqMarcarCampo('largura_m'); toast('Informe a largura do rolo (em metros).'); return; }
  const lista = estqLerLista(estqVal('estq-f-metros'));
  if (lista.erro || !lista.metros.length) { estqMarcarCampo('lista_metros'); toast(lista.erro || 'Informe os metros de cada rolo.'); return; }
  const body = {
    colecao: estqVal('estq-f-colecao'), cor: estqVal('estq-f-cor'), largura_m: estqVal('estq-f-larg'),
    lista_metros: estqVal('estq-f-metros'), marcar_iguais: document.getElementById('estq-f-iguais').checked,
    lote: estqVal('estq-f-lote'), obs: estqVal('estq-f-obs'), faixa_tecido_cm: estqVal('estq-f-ftec'), faixa_tela_cm: estqVal('estq-f-ftela'),
  };
  btn.disabled = true;
  try {
    const r = await api('pcp/tecido/rolos', { method: 'POST', body });
    closeModal();
    const cods = (r.data || []).map((x) => x.codigo);
    toast(`${cods.length} rolo(s) cadastrado(s): ${cods.length > 3 ? `${cods[0]} … ${cods[cods.length - 1]}` : cods.join(', ')}${r.grupo && body.marcar_iguais ? ` — iguais (grupo ${r.grupo})` : ''}.`);
    await renderEstoque();
    // a etiqueta é feita para a chegada do rolo: a tela já oferece as dos rolos novos (fechar = imprimir depois)
    if ((r.data || []).length && estqPodeEtiquetar()) {
      estqEtiquetas([{ k: 'novos', rotulo: `os ${cods.length} rolo(s) cadastrado(s) agora`, rolos: r.data }], { titulo: 'Etiquetas dos rolos cadastrados' });
    }
  } catch (e) {
    btn.disabled = false;
    estqMarcarCampo(e.campo);
    toast('Erro: ' + e.message);
  }
}

// EDITAR um rolo — só o que mudou vai ao servidor
function estqEditar(id) {
  const r = ESTQ.rolos.find((x) => x.id === id);
  if (!r) return;
  ESTQ.editando = r;
  const naoUsado = estqRoloNaoUsado(r);
  const col = estqColecao(r.colecao);
  estqAbrirModal(`Rolo ${r.codigo}`, `
    ${estqCampo('Coleção *', estqControleColecao(r.colecao), { larga: true })}
    ${estqCampo('Cor', `<span id="estq-f-cor-wrap">${estqControleCor(col, r.cor)}</span>`)}
    ${estqCampo('Largura do rolo (m) *', `<span id="estq-f-larg-wrap">${estqControleLargura(col, r.largura_m)}</span>`)}
    ${estqCampo('Metros hoje', `<input type="text" id="estq-f-metros" inputmode="decimal" value="${esc(estqTextoMetros(r.metros))}" oninput="estqMetrosMudou('hoje')">`, { dica: 'O que o plano de corte usa. Depois do corte, use “Registrar sobra” (a entrada fica como está).' })}
    ${estqCampo('Metros na entrada', `<input type="text" id="estq-f-entrada" inputmode="decimal" value="${r.metros_entrada != null ? esc(estqTextoMetros(r.metros_entrada)) : ''}" oninput="estqMetrosMudou('entrada')">`, { dica: 'O que o rolo tinha ao chegar — o número grande da etiqueta.' })}
    ${naoUsado ? `<label class="estq-dica estq-larga" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer;font-size:12px"><input type="checkbox" id="estq-f-juntos" checked onchange="estqJuntosMudou(this.checked)" style="margin-top:2px"><span><b>Corrigir o cadastro</b> — o rolo ainda não foi usado: “Metros hoje” e “Metros na entrada” mudam juntos. Desmarque para mudar só os metros de hoje (a entrada fica como está).</span></label>` : ''}
    <div class="estq-dica estq-larga" id="estq-f-metros-aviso" style="color:var(--amber);font-weight:600"></div>
    ${estqCampo('Situação', `<select id="estq-f-sit">${Object.entries(ESTQ_SITUACAO).map(([k, v]) => `<option value="${k}" ${r.situacao === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
    ${estqCampo('Grupo de iguais', `<input type="text" id="estq-f-grupo" maxlength="40" value="${esc(r.grupo || '')}" placeholder="vazio = não é igual a outros">`, { dica: 'O mesmo rótulo num rolo do mesmo tecido, cor e largura = iguais.' })}
    ${estqCampo('Lote', `<input type="text" id="estq-f-lote" maxlength="80" value="${esc(r.lote || '')}">`)}
    ${estqCampo('Faixa de tecido (cm)', `<input type="text" id="estq-f-ftec" inputmode="decimal" value="${r.faixa_tecido_cm != null ? esc(String(r.faixa_tecido_cm).replace('.', ',')) : ''}" placeholder="vazio = padrão">`)}
    ${estqCampo('Faixa de tela (cm)', `<input type="text" id="estq-f-ftela" inputmode="decimal" value="${r.faixa_tela_cm != null ? esc(String(r.faixa_tela_cm).replace('.', ',')) : ''}" placeholder="vazio = padrão">`)}
    <div class="estq-dica estq-larga" id="estq-f-faixa-dica">${estqDicaFaixa(col)}</div>
    ${estqCampo('Observação', `<textarea id="estq-f-obs" rows="2" maxlength="2000">${esc(r.obs || '')}</textarea>`, { larga: true })}
    ${r.reservas.length ? `<div class="estq-dica estq-larga" style="font-size:11px;color:var(--amber)">Reservado para ${esc(r.reservas.map((x) => `${x.pedido} (${estqM(x.metros)})`).join(', '))}: o tecido, a cor e a largura deste rolo não mudam enquanto houver reserva.</div>` : ''}`,
  `<button class="btn btn-outline" onclick="closeModal()">Cancelar</button><button class="btn btn-red" id="estq-f-salvar" onclick="estqSalvarEdicao(${r.id})">Salvar</button>`);
  ESTQ.metrosMexido = null;
  estqAvisoDosMetros();   // o rolo que JÁ está com mais metros hoje do que na entrada é avisado ao abrir (rev. 09/12/2026)
}
const estqTextoMetros = (v) => String(v).replace('.', ',');
/** o rolo que ainda não foi usado: os metros de hoje = os da entrada e nenhuma reserva */
const estqRoloNaoUsado = (r) => r.metros_entrada != null && Math.abs(Number(r.metros_entrada) - Number(r.metros)) <= 0.004 && !(r.reservas || []).length;
/** Editar: com "Corrigir o cadastro" marcado (rolo ainda não usado) os dois campos de metros andam juntos — mexer num
 *  leva o outro, à vista. Só um número maior que zero vai para o outro campo: vazio, zero (esgotar o rolo) ou texto
 *  inválido devolvem ao outro o que o rolo tinha (08/12/2026: o "0" copiado para a entrada fazia o Salvar ser recusado
 *  e o consumo lançado pelo Editar apagava a entrada). Desmarcado, cada campo é o seu. */
function estqMetrosMudou(qual) {
  const r = ESTQ.editando;
  const hoje = document.getElementById('estq-f-metros');
  const ent = document.getElementById('estq-f-entrada');
  if (!r || !hoje || !ent) return;
  const juntos = document.getElementById('estq-f-juntos');
  ESTQ.metrosMexido = qual;
  if (juntos && juntos.checked) {
    const [de, para, original] = qual === 'entrada' ? [ent, hoje, r.metros] : [hoje, ent, r.metros_entrada];
    const n = estqNumero(de.value);
    para.value = n != null && !Number.isNaN(n) && n > 0 ? String(de.value).trim() : estqTextoMetros(original);
  }
  estqAvisoDosMetros();
}
/** desmarcar "Corrigir o cadastro" devolve ao campo que tinha sido COPIADO o valor do rolo (a caixa promete: "a entrada
 *  fica como está") — rev. 09/12/2026; marcar de novo copia o campo mexido por último */
function estqJuntosMudou(marcado) {
  const r = ESTQ.editando;
  const hoje = document.getElementById('estq-f-metros');
  const ent = document.getElementById('estq-f-entrada');
  if (!r || !hoje || !ent) return;
  if (!marcado) {
    if (ESTQ.metrosMexido === 'entrada') hoje.value = estqTextoMetros(r.metros);
    else ent.value = r.metros_entrada != null ? estqTextoMetros(r.metros_entrada) : '';
    estqAvisoDosMetros();
  } else if (ESTQ.metrosMexido) estqMetrosMudou(ESTQ.metrosMexido);
}
/** o aviso "mais metros hoje do que na entrada" (sem copiar campo nenhum) */
function estqAvisoDosMetros() {
  const hoje = document.getElementById('estq-f-metros');
  const ent = document.getElementById('estq-f-entrada');
  const aviso = document.getElementById('estq-f-metros-aviso');
  if (!hoje || !ent) return;
  if (aviso) {
    const mh = estqNumero(hoje.value);
    const me = estqNumero(ent.value);
    aviso.textContent = mh != null && me != null && !Number.isNaN(mh) && !Number.isNaN(me) && mh > me + 0.004
      ? `⚠ Mais metros hoje (${estqM(mh)}) do que na entrada (${estqM(me)}) — “Metros hoje” é o que o plano de corte usa. Confira.`
      : '';
  }
}
async function estqSalvarEdicao(id) {
  const r = ESTQ.editando;
  const btn = document.getElementById('estq-f-salvar');
  if (!r || r.id !== id || !btn || btn.disabled) return;
  const body = {};
  const colecao = estqVal('estq-f-colecao');
  const cor = estqVal('estq-f-cor') === '__outra__' ? '' : estqVal('estq-f-cor');
  if (colecao !== r.colecao) body.colecao = colecao;
  if (cor !== (r.cor || '')) body.cor = cor;
  const larg = estqNumero(estqVal('estq-f-larg'));
  if (larg == null || Number.isNaN(larg) || Math.abs(larg - r.largura_m) > 0.0005) body.largura_m = estqVal('estq-f-larg');
  const metros = estqNumero(estqVal('estq-f-metros'));
  if (metros == null || Number.isNaN(metros) || Math.abs(metros - r.metros) > 0.004) body.metros = estqVal('estq-f-metros');
  const entrada = estqNumero(estqVal('estq-f-entrada'));
  if (estqVal('estq-f-entrada') !== '' || r.metros_entrada != null) {
    if (entrada == null || Number.isNaN(entrada) || r.metros_entrada == null || Math.abs(entrada - r.metros_entrada) > 0.004) body.metros_entrada = estqVal('estq-f-entrada');
  }
  if (estqVal('estq-f-sit') !== r.situacao) body.situacao = estqVal('estq-f-sit');
  if (estqVal('estq-f-grupo').toUpperCase() !== (r.grupo || '')) body.grupo = estqVal('estq-f-grupo');
  if (estqVal('estq-f-lote') !== (r.lote || '')) body.lote = estqVal('estq-f-lote');
  if (estqVal('estq-f-obs') !== (r.obs || '')) body.obs = estqVal('estq-f-obs');
  const ft = estqVal('estq-f-ftec'); const fl = estqVal('estq-f-ftela');
  const mudouFaixa = (v, atual) => { const n = estqNumero(v); return atual == null ? n != null : (n == null || Number.isNaN(n) || Math.abs(n - atual) > 0.004); };
  if (mudouFaixa(ft, r.faixa_tecido_cm) || mudouFaixa(fl, r.faixa_tela_cm)) { body.faixa_tecido_cm = ft; body.faixa_tela_cm = fl; }
  if (!Object.keys(body).length) { closeModal(); toast('Nada mudou.'); return; }
  // os dois campos de metros mudando JUNTOS = corrigir o cadastro do rolo; um corte (consumo) é "Registrar sobra"
  // (rev. 09/12/2026: o consumo lançado pelo Editar apagava o "entrou com" e a etiqueta reimpressa dizia o número novo)
  const juntos = document.getElementById('estq-f-juntos');
  if (juntos && juntos.checked && body.metros !== undefined && body.metros_entrada !== undefined
    && !confirm(`Isto CORRIGE o cadastro do rolo ${r.codigo}: ele passa a ter entrado com ${body.metros_entrada} m (o número grande da etiqueta).\n\nSe foi um CORTE (o rolo foi usado), cancele e use “Registrar sobra” — a entrada fica como está.`)) return;
  btn.disabled = true;
  try {
    const out = await api(`pcp/tecido/rolos/${id}`, { method: 'PUT', body });
    closeModal();
    toast(`Rolo ${r.codigo} salvo.`);
    await renderEstoque();
    if (out.avisos && out.avisos.length) estqMostrarAvisos(`Rolo ${r.codigo}`, out.avisos);
  } catch (e) {
    btn.disabled = false;
    estqMarcarCampo(e.campo);
    toast('Erro: ' + e.message);
  }
}
function estqMostrarAvisos(titulo, avisos) {
  estqAbrirModal(titulo, `<div class="estq-larga" style="font-size:12px;line-height:1.6">${avisos.map((a) => `<div style="border-left:3px solid var(--amber);padding:4px 10px;margin-bottom:8px">⚠ ${esc(a)}</div>`).join('')}</div>`,
    '<button class="btn btn-black" onclick="closeModal()">Entendi</button>');
}

// INATIVAR / REATIVAR · EXCLUIR
async function estqMudarSituacaoAgora(id, situacao) {
  const r = ESTQ.rolos.find((x) => x.id === id);
  if (!r) return;
  if (situacao === 'inativo' && !confirm(`Inativar o rolo ${r.codigo}? Ele sai do estoque disponível (não entra em novos planos); o histórico fica.${r.reservas.length ? `\n\nAtenção: ele está reservado para ${r.reservas.map((x) => x.pedido).join(', ')} — a reserva fica até a baixa, a sobra ou a reemissão do plano.` : ''}`)) return;
  try {
    const out = await api(`pcp/tecido/rolos/${id}`, { method: 'PUT', body: { situacao } });
    toast(`Rolo ${r.codigo} ${situacao === 'inativo' ? 'inativado' : 'reativado'}.`);
    await renderEstoque();
    if (out.avisos && out.avisos.length) estqMostrarAvisos(`Rolo ${r.codigo}`, out.avisos);
  } catch (e) { toast('Erro: ' + e.message); }
}
async function estqExcluirAgora(id) {
  const r = ESTQ.rolos.find((x) => x.id === id);
  if (!r) return;
  if (!confirm(`Excluir o rolo ${r.codigo} (${r.colecao}${r.cor ? ` · ${r.cor}` : ''} · ${estqLarg(r.largura_m)} · ${estqM(r.metros)})?\n\nUse para rolo cadastrado por engano. Rolo que acabou ou saiu do estoque: Registrar sobra / Inativar.`)) return;
  try {
    await api(`pcp/tecido/rolos/${id}`, { method: 'DELETE' });
    ESTQ.sel.delete(id);
    toast(`Rolo ${r.codigo} excluído.`);
    await renderEstoque();
  } catch (e) { toast('Erro: ' + e.message); }
}

// REGISTRAR SOBRA — o que foi medido no rolo depois do corte (limpa a reserva)
function estqSobra(id) {
  const r = ESTQ.rolos.find((x) => x.id === id);
  if (!r) return;
  estqAbrirModal(`Registrar sobra — ${r.codigo}`, `
    <div class="estq-larga" style="font-size:12px">${esc(r.colecao)}${r.cor ? ` · ${esc(r.cor)}` : ''} · ${estqLarg(r.largura_m)} — hoje <b>${estqM(r.metros)}</b>${r.reservas.length ? ` · reservado: ${esc(r.reservas.map((x) => `${x.pedido} ${estqM(x.metros)}`).join(', '))}` : ''}</div>
    ${estqCampo('Metros que sobraram no rolo (medidos) *', '<input type="text" id="estq-f-metros" inputmode="decimal" placeholder="ex.: 12,5">', { dica: 'Menos de 5 cm = o rolo fica esgotado.' })}
    ${r.reservas.length ? estqCampo('Limpar a reserva de', `<select id="estq-f-pedido"><option value="">${new Set(r.reservas.map((x) => x.pedido)).size > 1 ? '— escolha o pedido —' : 'o pedido reservado'}</option>${r.reservas.map((x) => `<option value="${esc(x.pedido)}">só do ${esc(x.pedido)}</option>`).join('')}</select>`, { dica: 'O corte do pedido terminou neste rolo: a reserva dele sai.' }) : ''}`,
  `<button class="btn btn-outline" onclick="closeModal()">Cancelar</button><button class="btn btn-red" id="estq-f-salvar" onclick="estqSalvarSobra(${r.id})">Registrar</button>`);
  setTimeout(() => document.getElementById('estq-f-metros')?.focus(), 60);
}
async function estqSalvarSobra(id) {
  const r = ESTQ.rolos.find((x) => x.id === id);
  const btn = document.getElementById('estq-f-salvar');
  if (!r || !btn || btn.disabled) return;
  const metros = estqVal('estq-f-metros');
  const n = estqNumero(metros);
  if (n == null || Number.isNaN(n) || n < 0) { estqMarcarCampo('metros'); toast('Informe os metros que sobraram (ex.: 12,5).'); return; }
  if (r.metros_entrada != null && n > Number(r.metros_entrada) + 0.004
    && !confirm(`A sobra (${estqM(n)}) é MAIOR do que o rolo ${r.codigo} tinha na entrada (${estqM(r.metros_entrada)}).\n\nConfira a medida (a vírgula: 12,5 e não 125). Gravar assim mesmo?`)) { estqMarcarCampo('metros'); return; }
  btn.disabled = true;
  try {
    const out = await api(`pcp/tecido/rolos/${id}/sobra`, { method: 'POST', body: { metros, pedido: estqVal('estq-f-pedido') || null } });
    closeModal();
    const limpas = (out.reservas_removidas || []).map((x) => x.pedido);
    toast(`${r.codigo}: ${estqM(out.antes)} → ${estqM(out.data.metros)}${out.data.situacao === 'esgotado' ? ' (esgotado)' : ''}${limpas.length ? ` · reserva limpa: ${limpas.join(', ')}` : ''}.`);
    await renderEstoque();
    if (out.avisos && out.avisos.length) estqMostrarAvisos(`Rolo ${r.codigo}`, out.avisos);
  } catch (e) {
    btn.disabled = false;
    estqMarcarCampo(e.campo);
    toast('Erro: ' + e.message);
  }
}

// BAIXA PELO PLANO de um pedido — desconta de cada rolo o que o plano dele reservou
async function estqBaixaPedido() {
  if (!estqPodeEditar()) return;
  let todos = [];
  try { todos = (await api('pcp/tecido/rolos?situacao=todas')).data || []; } catch (e) { toast('Erro: ' + e.message); return; }
  const porPedido = new Map();
  for (const r of todos) for (const x of r.reservas) {
    if (!porPedido.has(x.pedido)) porPedido.set(x.pedido, []);
    porPedido.get(x.pedido).push({ rolo: r, metros: x.metros });
  }
  ESTQ.reservasPorPedido = porPedido;
  const pedidos = [...porPedido.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  estqAbrirModal('Dar baixa pelo plano de um pedido', `
    <div class="estq-larga estq-dica" style="font-size:11px">Depois do corte: cada rolo reservado para o pedido perde o que o plano dele reservou, e a reserva sai. Mediu e o rolo ficou diferente? Use <b>Registrar sobra</b> no rolo.</div>
    ${estqCampo('Pedido *', `<input type="text" id="estq-f-pedido" list="estq-dl-pedidos" placeholder="${pedidos.length ? 'ex.: ' + esc(pedidos[0]) : 'nenhum pedido com reserva'}" oninput="estqPreviaBaixa()"><datalist id="estq-dl-pedidos">${pedidos.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`, { larga: true, dica: pedidos.length ? `Pedidos com reserva: ${esc(pedidos.slice(0, 8).join(', '))}${pedidos.length > 8 ? '…' : ''}` : 'Nenhum pedido tem reserva de tecido agora (as reservas nascem na emissão do plano do pedido).' })}
    <div class="estq-larga tbl-wrap" id="estq-f-previa-baixa"></div>`,
  '<button class="btn btn-outline" onclick="closeModal()">Cancelar</button><button class="btn btn-red" id="estq-f-salvar" onclick="estqConfirmarBaixa()">Dar baixa</button>');
  if (pedidos.length === 1) { document.getElementById('estq-f-pedido').value = pedidos[0]; estqPreviaBaixa(); }
  setTimeout(() => document.getElementById('estq-f-pedido')?.focus(), 60);
}
function estqPreviaBaixa() {
  const el = document.getElementById('estq-f-previa-baixa');
  if (!el) return;
  const lista = (ESTQ.reservasPorPedido && ESTQ.reservasPorPedido.get(estqVal('estq-f-pedido'))) || [];
  el.innerHTML = lista.length ? `<table><thead><tr><th>Rolo</th><th>Tecido</th><th style="text-align:right">Hoje</th><th style="text-align:right">Baixa</th><th style="text-align:right">Fica</th></tr></thead>
    <tbody>${lista.map(({ rolo, metros }) => `<tr><td style="font-family:monospace;font-weight:700">${esc(rolo.codigo)}</td><td style="white-space:normal">${esc(rolo.colecao)}${rolo.cor ? ` · ${esc(rolo.cor)}` : ''} · ${estqLarg(rolo.largura_m)}</td>
      <td style="text-align:right">${estqM(rolo.metros)}</td><td style="text-align:right">− ${estqM(metros)}</td><td style="text-align:right;font-weight:700">${estqM(Math.max(0, Math.round((rolo.metros - metros) * 100) / 100))}</td></tr>`).join('')}</tbody></table>`
    : '';
}
async function estqConfirmarBaixa() {
  const btn = document.getElementById('estq-f-salvar');
  const pedido = estqVal('estq-f-pedido');
  if (!btn || btn.disabled) return;
  if (!pedido) { estqMarcarCampo('pedido'); toast('Informe o pedido.'); return; }
  btn.disabled = true;
  try {
    const out = await api('pcp/tecido/baixa-pedido', { method: 'POST', body: { pedido } });
    estqAbrirModal(`Baixa do ${out.pedido} — ${estqM(out.metros)} de tecido`, `<div class="estq-larga tbl-wrap"><table>
      <thead><tr><th>Rolo</th><th>Tecido</th><th style="text-align:right">Antes</th><th style="text-align:right">Baixa</th><th style="text-align:right">Ficou</th><th>Situação</th></tr></thead>
      <tbody>${out.rolos.map((r) => `<tr><td style="font-family:monospace;font-weight:700">${esc(r.codigo)}</td><td style="white-space:normal">${esc(r.colecao)}${r.cor ? ` · ${esc(r.cor)}` : ''} · ${estqLarg(r.largura_m)}</td>
        <td style="text-align:right">${estqM(r.antes)}</td><td style="text-align:right">− ${estqM(r.baixado)}</td><td style="text-align:right;font-weight:700">${estqM(r.depois)}</td><td>${estqSituacaoBadge(r.situacao)}</td></tr>`).join('')}</tbody></table></div>`,
    '<button class="btn btn-black" onclick="closeModal()">Fechar</button>');
    toast(`Baixa do ${out.pedido}: ${out.rolos.length} rolo(s), ${estqM(out.metros)}.`);
    await renderEstoque();
  } catch (e) {
    btn.disabled = false;
    estqMarcarCampo(e.campo);
    toast('Erro: ' + e.message);
  }
}

// trava de CLIQUE DUPLO das ações da lista (iguais, inativar/reativar, excluir): o 2º clique — inclusive o que
// fica na fila enquanto o confirm() está aberto — não repete a ação (o Excluir repetido dava "Erro … 404")
let ESTQ_ACAO_EM_CURSO = false;
const estqUmaVez = (fn) => async (...args) => {
  if (ESTQ_ACAO_EM_CURSO) return;
  ESTQ_ACAO_EM_CURSO = true;
  try { await fn(...args); } finally { setTimeout(() => { ESTQ_ACAO_EM_CURSO = false; }, 0); }
};
const estqMarcarIguais = estqUmaVez(estqMarcarIguaisAgora);
const estqDesmarcarIguais = estqUmaVez(estqDesmarcarIguaisAgora);
const estqMudarSituacao = estqUmaVez(estqMudarSituacaoAgora);
const estqExcluir = estqUmaVez(estqExcluirAgora);

// ── ETIQUETA DOS ROLOS (08/12/2026) ─────────────────────────────────────────────────────────────
// Pedido do cliente: "preciso de uma etiqueta para os rolos quando chegar, identificar quem é quem para a produção".
// O desenho é do módulo puro etiqueta-rolo.js (PCPEtiquetaRolo): o código do rolo em letra grande, em código de barras
// (o leitor no campo Rolo acha o rolo) e em QR (o celular abre o rolo no PCP), os iguais, os metros, o tecido, o lote.
// Aqui: quais rolos, o tamanho, as cópias, a prévia e a janela de impressão. Imprimir registra no servidor — a lista
// mostra "sem etiqueta" no rolo que ainda não tem. Quem imprime: quem edita o estoque ou quem imprime etiquetas.
const ESTQ_ETQ_PREFS = 'pcp.estoque.etiquetaRolo';
const estqPodeEtiquetar = () => estqPodeEditar() || podeEditar('etiquetas');
let ESTQ_ETQ = null;   // { grupos: [{ k, rotulo, rolos }], titulo }

function estqMarcaEtiqueta(r) {
  if (!r.etiqueta_vezes) return '<br><span class="st st-atencao estq-semetq" title="A etiqueta deste rolo ainda não foi impressa">sem etiqueta</span>';
  let quando = '';
  try {
    quando = r.etiqueta_em ? new Date(r.etiqueta_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  } catch (e) { quando = ''; }
  return ` <span class="estq-cometq" title="Etiqueta impressa ${Number(r.etiqueta_vezes)} vez(es)${quando ? ` — a última em ${esc(quando)}` : ''}">🏷</span>`;
}

function estqEtqPrefs() {
  const R = window.PCPEtiquetaRolo;
  let p = null;
  try { p = JSON.parse(localStorage.getItem(ESTQ_ETQ_PREFS) || 'null'); } catch (e) { p = null; }
  if (!p || typeof p !== 'object') p = {};
  return { tamanho: R.tamanho(p.tamanho || R.PADRAO), copias: R.copiasValidas(p.copias), qr: p.qr !== false };
}
function estqEtqGuardarPrefs(prefs) {
  try { localStorage.setItem(ESTQ_ETQ_PREFS, JSON.stringify(prefs)); } catch (e) { /* sem armazenamento: vale só agora */ }
}

/** o QR do rolo: abre o Estoque de tecido já no rolo (index.html?rolo=R-0007) — com margem branca no próprio desenho */
function estqQRSVG(codigo) {
  try {
    if (typeof qrcode !== 'function') return null;
    const url = new URL('?rolo=' + encodeURIComponent(codigo), document.baseURI).href;
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n;) {
        if (!qr.isDark(y, x)) { x++; continue; }
        let fim = x;
        while (fim < n && qr.isDark(y, fim)) fim++;
        d += `M${x} ${y}h${fim - x}v1h-${fim - x}z`;
        x = fim;
      }
    }
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">`
      + `<rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  } catch (e) { return null; }
}

/** a janela das etiquetas; `grupos` = as escolhas de rolos ("os selecionados", "os ainda sem etiqueta"…) */
function estqEtiquetas(grupos, { titulo = '' } = {}) {
  if (!estqPodeEtiquetar()) { toast('Você não tem permissão para imprimir as etiquetas dos rolos.'); return; }
  const R = window.PCPEtiquetaRolo;
  if (!R || !window.PCPEtiqueta) { toast('A etiqueta do rolo não carregou — recarregue a página (Ctrl+F5).'); return; }
  const gs = (grupos || []).filter((g) => g && Array.isArray(g.rolos) && g.rolos.length);
  if (!gs.length) { toast('Nenhum rolo para imprimir.'); return; }
  const prefs = estqEtqPrefs();
  ESTQ_ETQ = { grupos: gs, titulo };
  const iTam = R.TAMANHOS.findIndex((t) => t.largura_mm === prefs.tamanho.largura_mm && t.altura_mm === prefs.tamanho.altura_mm);
  const opTam = R.TAMANHOS.map((t, i) => `<option value="${i}" ${i === iTam ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')
    + `<option value="outro" ${iTam < 0 ? 'selected' : ''}>Outro tamanho…</option>`;
  const quais = gs.length > 1
    ? `<div class="form-group estq-larga"><label>Quais rolos</label>${gs.map((g, i) => `<label class="estq-check"><input type="radio" name="estq-etq-quais" value="${i}" ${i === 0 ? 'checked' : ''} onchange="estqEtqAtualizar()"> ${esc(g.rotulo)}</label>`).join('')}</div>`
    : '';
  const L = R.LIMITES;
  estqAbrirModal(titulo || 'Etiquetas dos rolos', `
    ${quais}
    <div class="estq-larga" id="estq-etq-resumo" style="font-size:12px"></div>
    ${estqCampo('Tamanho da etiqueta', `<select id="estq-etq-tam" onchange="estqEtqAtualizar()">${opTam}</select>`, { dica: 'O padrão é a mesma etiqueta das peças — a que já está na impressora.' })}
    ${estqCampo('Cópias de cada rolo', `<input type="text" id="estq-etq-copias" inputmode="numeric" value="${prefs.copias}" oninput="estqEtqAtualizar()">`, { dica: `De 1 a ${R.COPIAS_MAX} — ex.: 2 = uma para cada ponta do rolo.` })}
    <div class="form-group estq-larga" id="estq-etq-outro" style="${iTam < 0 ? '' : 'display:none'}"><label>Outro tamanho (largura × altura, mm)</label>
      <span style="display:flex;gap:6px;align-items:center"><input type="text" id="estq-etq-w" inputmode="decimal" style="width:80px" value="${esc(String(prefs.tamanho.largura_mm).replace('.', ','))}" oninput="estqEtqAtualizar()"> × <input type="text" id="estq-etq-h" inputmode="decimal" style="width:80px" value="${esc(String(prefs.tamanho.altura_mm).replace('.', ','))}" oninput="estqEtqAtualizar()"> mm</span>
      <div class="estq-dica">Largura de ${L.largura_min} a ${L.largura_max} mm e altura de ${L.altura_min} a ${L.altura_max} mm — o tamanho do rolo de etiquetas que está na impressora.</div></div>
    <div class="form-group estq-larga"><label class="estq-check"><input type="checkbox" id="estq-etq-qr" ${prefs.qr ? 'checked' : ''} onchange="estqEtqAtualizar()"> com QR (o celular abre o rolo no PCP)</label></div>
    <div class="estq-larga">
      <div class="estq-dica" style="margin-bottom:4px">Prévia — <span id="estq-etq-previa-de"></span></div>
      <div class="estq-etq-previa" id="estq-etq-previa"></div>
      <div id="estq-etq-aviso"></div>
      <div class="estq-dica" style="margin-top:6px">Cole a etiqueta na ponta do tubo do rolo (ou na embalagem), onde se lê com o rolo na prateleira. O código do rolo é o mesmo do plano de corte do tecido.</div>
    </div>`,
  '<button class="btn btn-outline" onclick="closeModal()">Fechar</button><button class="btn btn-red" id="estq-etq-imprimir" onclick="estqImprimirEtiquetas()">Imprimir</button>');
  estqEtqAtualizar();
}

/** o que está escolhido na janela: os rolos, o tamanho, as cópias e o QR (com o erro, se houver) */
function estqEtqEscolha() {
  const R = window.PCPEtiquetaRolo;
  const st = ESTQ_ETQ;
  if (!st || !R) return null;
  const marcado = document.querySelector('input[name="estq-etq-quais"]:checked');
  const g = st.grupos[marcado ? Number(marcado.value) : 0] || st.grupos[0];
  const L = R.LIMITES;
  let tamanho = null;
  let erro = '';
  if (estqVal('estq-etq-tam') === 'outro') {
    const w = estqNumero(estqVal('estq-etq-w'));
    const h = estqNumero(estqVal('estq-etq-h'));
    if (!(w >= L.largura_min && w <= L.largura_max && h >= L.altura_min && h <= L.altura_max)) {
      erro = `Tamanho fora dos limites: largura de ${L.largura_min} a ${L.largura_max} mm e altura de ${L.altura_min} a ${L.altura_max} mm.`;
    } else tamanho = R.tamanho({ largura_mm: w, altura_mm: h });
  } else tamanho = R.tamanho(R.TAMANHOS[Number(estqVal('estq-etq-tam'))] || R.PADRAO);
  const copias = Number(estqVal('estq-etq-copias'));
  if (!erro && !(Number.isInteger(copias) && copias >= 1 && copias <= R.COPIAS_MAX)) erro = `Cópias de cada rolo: de 1 a ${R.COPIAS_MAX}.`;
  if (!erro && g.rolos.length > R.ROLOS_MAX) erro = `São ${g.rolos.length} rolos — imprima em partes (no máximo ${R.ROLOS_MAX.toLocaleString('pt-BR')} rolos de uma vez): filtre a lista ou selecione menos.`;
  if (!erro && g.rolos.length * copias > R.ETIQUETAS_MAX) erro = `São ${g.rolos.length * copias} etiquetas — imprima em partes (no máximo ${R.ETIQUETAS_MAX.toLocaleString('pt-BR')} de uma vez).`;
  const qrEl = document.getElementById('estq-etq-qr');
  return { rolos: g.rolos, tamanho, copias: erro ? 1 : copias, qr: !!(qrEl && qrEl.checked), erro };
}

function estqEtqAtualizar() {
  const R = window.PCPEtiquetaRolo;
  const e = estqEtqEscolha();
  if (!e) return;
  const outro = document.getElementById('estq-etq-outro');
  if (outro) outro.style.display = estqVal('estq-etq-tam') === 'outro' ? '' : 'none';
  const n = e.rolos.length;
  const jaTem = e.rolos.filter((r) => Number(r.etiqueta_vezes) > 0).length;
  const cods = e.rolos.map((r) => r.codigo);
  document.getElementById('estq-etq-resumo').innerHTML = `<b>${n} rolo(s)</b>: ${esc(cods.length > 8 ? `${cods.slice(0, 4).join(', ')} … ${cods.slice(-2).join(', ')}` : cods.join(', '))}`
    + (jaTem ? ` <span style="color:var(--amber)">· ${jaTem} já ${jaTem > 1 ? 'têm' : 'tem'} etiqueta (reimpressão)</span>` : '');
  const btn = document.getElementById('estq-etq-imprimir');
  if (btn) { btn.disabled = !!e.erro; btn.textContent = e.erro ? 'Imprimir' : `Imprimir ${n * e.copias} etiqueta(s)`; }
  const prev = document.getElementById('estq-etq-previa');
  const aviso = document.getElementById('estq-etq-aviso');
  const de = document.getElementById('estq-etq-previa-de');
  if (e.erro) { prev.innerHTML = ''; de.textContent = ''; aviso.innerHTML = `<div class="estq-etq-alerta">⚠ ${esc(e.erro)}</div>`; return; }
  estqEtqGuardarPrefs({ tamanho: e.tamanho, copias: e.copias, qr: e.qr });
  const T = e.tamanho;
  const r0 = e.rolos[0];
  const px = 96 / 25.4;
  const k = Math.min(2.2, 430 / (T.largura_mm * px), 300 / (T.altura_mm * px));
  de.textContent = `${r0.codigo}${n > 1 ? ` (a 1ª de ${n})` : ''} · ${String(T.largura_mm).replace('.', ',')} × ${String(T.altura_mm).replace('.', ',')} mm, ampliada ${k.toFixed(1).replace('.', ',')}×`;
  prev.innerHTML = `<style>${R.css(T)}</style><div class="estq-etq-escala" style="width:${Math.ceil(T.largura_mm * px * k)}px;height:${Math.ceil(T.altura_mm * px * k)}px">`
    + `<div style="transform:scale(${k});transform-origin:0 0;width:${T.largura_mm}mm">${R.html(r0, { tamanho: T, qr: e.qr ? estqQRSVG : null })}</div></div>`;
  const avisos = [];
  if (e.rolos.some((r) => R.geometria(T, r.codigo, { comQR: e.qr && typeof qrcode === 'function' }).barras_finas)) avisos.push('O código de barras fica fino demais para o leitor neste tamanho — use uma etiqueta maior (ou sem QR).');
  if (e.qr && typeof qrcode !== 'function') avisos.push('O QR não carregou nesta página — a etiqueta sai sem QR (recarregue com Ctrl+F5).');
  // o que não coube — medido em CADA rolo da impressão (um de cada texto diferente), não só no da prévia
  const cortes = estqEtqMedirCortes(e.rolos, T, e.qr);
  if (cortes.length) {
    const trecho = (c) => c.cortados.map((t) => `«${t.slice(0, 40)}»`).join(', ');
    const maior = T.altura_mm < R.ALTA_MM ? ' — numa etiqueta maior cabe mais' : '';
    if (n === 1) avisos.push(`Não coube inteiro neste tamanho: ${trecho(cortes[0])} — veja a prévia${maior}.`);
    else {
      const nRolos = cortes.reduce((a, c) => a + c.codigos.length, 0);
      const quais = cortes.slice(0, 4).map((c) => `${c.codigos.slice(0, 3).join(', ')}${c.codigos.length > 3 ? ` e mais ${c.codigos.length - 3}` : ''}: ${trecho(c)}`).join('; ');
      avisos.push(`Em ${nRolos} dos ${n} rolos não coube tudo neste tamanho — ${quais}${cortes.length > 4 ? '; …' : ''}${maior}.`);
    }
  }
  aviso.innerHTML = avisos.map((a) => `<div class="estq-etq-alerta">⚠ ${esc(a)}</div>`).join('');
}

/** desenha FORA da tela a etiqueta de cada texto diferente da impressão e devolve [{ codigos, cortados: [texto] }] */
function estqEtqMedirCortes(rolos, T, comQR) {
  const R = window.PCPEtiquetaRolo;
  const grupos = new Map();
  for (const r of rolos) {
    const k = R.assinaturaDoTexto(r, T);
    if (!grupos.has(k)) grupos.set(k, { rolo: r, codigos: [] });
    grupos.get(k).codigos.push(r.codigo);
  }
  const lista = [...grupos.values()];
  const medida = document.createElement('div');
  medida.setAttribute('aria-hidden', 'true');
  medida.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none';
  // o QR só ocupa o lugar dele (o desenho não muda o encaixe do texto)
  // sem a biblioteca do QR a impressão sai sem QR (estqQRSVG devolve null): a medida também não reserva o lugar dele
  const qrDoLugar = comQR && typeof qrcode === 'function' ? () => '<svg viewBox="0 0 1 1" xmlns="http://www.w3.org/2000/svg"></svg>' : null;
  medida.innerHTML = `<style>${R.css(T)}</style>` + lista.map((g) => R.html(g.rolo, { tamanho: T, qr: qrDoLugar })).join('');
  document.body.appendChild(medida);
  const out = [];
  try {
    const etqs = medida.querySelectorAll('.etr');
    lista.forEach((g, i) => {
      const cortados = estqEtqCortados(etqs[i]);
      if (cortados.length) out.push({ codigos: g.codigos, cortados });
    });
  } finally { medida.remove(); }
  return out;
}
/** as linhas de UMA etiqueta que não saem inteiras: a que foi para a 2ª coluna (fora da etiqueta), a cortada com
 *  reticências e, dentro da 1ª linha, o grupo de IGUAIS cortado (o código e os metros nunca cortam). As medidas são
 *  as da etiqueta (offset* contam do canto dela, como os da caixa das linhas). */
function estqEtqCortados(etq) {
  const caixa = etq && etq.querySelector('.etr-linhas');
  if (!caixa) return [];
  const fundo = caixa.offsetTop + caixa.clientHeight + 0.5;
  const direita = caixa.offsetLeft + caixa.clientWidth - 1;
  const fora = (el) => el.offsetLeft >= direita || el.offsetTop + el.offsetHeight > fundo;
  const corta = (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  const out = [];
  for (const el of caixa.children) {
    if (fora(el) || corta(el)) { out.push(el.textContent.trim()); continue; }
    const ig = el.querySelector('.etr-ig');
    if (ig && corta(ig)) out.push(ig.textContent.trim());
  }
  return out;
}

async function estqImprimirEtiquetasAgora() {
  const R = window.PCPEtiquetaRolo;
  const e = estqEtqEscolha();
  if (!e || !e.rolos.length) { toast('Nenhum rolo para imprimir.'); return; }
  if (e.erro) { toast(e.erro); return; }
  const btn = document.getElementById('estq-etq-imprimir');
  if (btn) btn.disabled = true;
  // a janela abre AGORA, no clique: depois de esperar o servidor o navegador pode bloquear o pop-up
  const w = window.open('', '_blank');
  if (!w) { if (btn) btn.disabled = false; toast('Permita pop-ups para imprimir as etiquetas.'); return; }
  try {
    w.document.open();
    w.document.write('<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Etiquetas dos rolos</title></head><body style="font:14px Arial,sans-serif;padding:16px">Preparando as etiquetas…</body></html>');
    w.document.close();
  } catch (er) { /* segue: a janela recebe o documento abaixo */ }
  // a janela fechada (pelo operador ou por um bloqueador) = nada a imprimir: nem registra
  const fechada = () => { try { return !!w.closed; } catch (er) { return true; } };
  const naoImprimiu = (registrou) => {
    if (btn) btn.disabled = false;
    toast(`A janela de impressão foi fechada antes de as etiquetas ficarem prontas — nada foi impresso${registrou ? ' (o rolo aparece com a etiqueta registrada)' : ''}. Clique em Imprimir de novo.`);
  };
  if (fechada()) { naoImprimiu(false); return; }
  let resp;
  try {
    resp = await api('pcp/tecido/rolos/etiquetas', { method: 'POST', body: { ids: e.rolos.map((r) => r.id) } });
  } catch (er) {
    try { w.close(); } catch (er2) { /* já fechada */ }
    if (btn) btn.disabled = false;
    toast('Erro: ' + er.message);
    return;
  }
  const rolos = resp.data || [];
  const cods = rolos.map((r) => r.codigo);
  const titulo = `Etiquetas dos rolos — ${cods.length > 3 ? `${cods[0]} … ${cods[cods.length - 1]}` : cods.join(', ')}`;
  const html = R.documento(rolos, { tamanho: e.tamanho, copias: e.copias, qr: e.qr ? estqQRSVG : null, titulo });
  // a janela herda a proteção da página (CSP): quem pede a impressão é esta página, depois que a janela carrega
  // (o ouvinte entra depois do document.open, que apaga os ouvintes da janela) — o mesmo das etiquetas das peças
  let pedida = false;
  const imprimirJanela = () => { if (pedida || fechada()) return; pedida = true; try { w.focus(); w.print(); } catch (er) { /* o operador dá Ctrl+P */ } };
  // (no Chromium, escrever numa janela fechada não dá erro: por isso a janela é conferida antes e depois)
  let entregue = false;
  if (!fechada()) {
    try {
      w.document.open();
      w.document.write(html);
      w.addEventListener('load', () => setTimeout(imprimirJanela, 250), { once: true });
      w.document.close();
      setTimeout(imprimirJanela, 1500);
      entregue = !fechada();
    } catch (er) { entregue = false; }
  }
  if (!entregue) { naoImprimiu(true); await renderEstoque(); return; }
  closeModal();
  const falta = (resp.faltando || []).length;
  toast(`${rolos.length * e.copias} etiqueta(s) de ${rolos.length} rolo(s) para a impressora${falta ? ` — ${falta} rolo(s) não existem mais (a lista foi recarregada)` : ''}.`);
  await renderEstoque();
}
const estqImprimirEtiquetas = estqUmaVez(estqImprimirEtiquetasAgora);

/** o botão da barra: os selecionados, os da lista ainda sem etiqueta ou todos os da lista */
function estqEtiquetasDaTela() {
  const lista = ESTQ.rolos.filter(estqPassa);
  const sel = ESTQ.rolos.filter((r) => ESTQ.sel.has(r.id));
  const sem = lista.filter((r) => !r.etiqueta_vezes);
  const grupos = [];
  if (sel.length) grupos.push({ k: 'sel', rotulo: `os ${sel.length} rolo(s) selecionado(s)`, rolos: sel });
  if (sem.length) grupos.push({ k: 'sem', rotulo: `os ${sem.length} rolo(s) da lista ainda sem etiqueta`, rolos: sem });
  if (lista.length && lista.length !== sem.length) grupos.push({ k: 'lista', rotulo: `todos os ${lista.length} rolo(s) da lista`, rolos: lista });
  if (!grupos.length) { toast('Nenhum rolo na lista.'); return; }
  estqEtiquetas(grupos);
}
function estqEtiquetaDoRolo(id) {
  const r = ESTQ.rolos.find((x) => x.id === id);
  if (!r) return;
  estqEtiquetas([{ k: 'um', rotulo: `o rolo ${r.codigo}`, rolos: [r] }], { titulo: `Etiqueta do rolo ${r.codigo}` });
}

// ── O CAMPO "ROLO": o leitor de código de barras digita o código do rolo e tecla Enter ───────────
function estqBuscaMudou() {
  ++ESTQ.buscaSeq;   // uma leitura nova começou: a busca que ainda está a caminho não mexe mais no campo nem avisa
  ESTQ.busca = estqNorm(estqVal('estq-busca'));
  if (ESTQ.procuradoEmTodas !== ESTQ.busca) ESTQ.procuradoEmTodas = null;
  // campo vazio: a situação que a busca trocou para "Todas" (rolo esgotado, QR) volta à de antes
  const sit = document.getElementById('estq-situacao');
  if (!ESTQ.busca && ESTQ.situacaoAntes && sit && sit.value === 'todas') {
    sit.value = ESTQ.situacaoAntes;
    ESTQ.situacaoAntes = null;
    estqDesenhar();      // a lista volta já (com o que está carregado) e se acerta quando a situação de antes chega
    renderEstoque();
    return;
  }
  if (!ESTQ.busca) ESTQ.situacaoAntes = null;
  estqDesenhar();
}
/** o texto do campo Rolo fica SELECIONADO: a próxima leitura do leitor substitui o código em vez de emendar nele */
function estqBuscaPronta() {
  const inp = document.getElementById('estq-busca');
  if (inp) { try { inp.focus({ preventScroll: true }); inp.select(); } catch (e) { /* campo fora da tela */ } }
}
/** o que a busca acha, sem os filtros de coleção, cor e largura */
const estqPassaBusca = (r, b) => estqNorm(r.codigo) === b || estqNorm(r.codigo).includes(b) || estqNorm(r.lote).includes(b);
/** a tabela vazia com a busca: a dica do Enter só enquanto a busca ainda não correu todas as situações */
function estqTextoSemResultado() {
  const t = `“${esc(estqVal('estq-busca'))}”`;
  if (ESTQ.rolos.some((r) => estqPassaBusca(r, ESTQ.busca))) return `${t} está nesta lista, mas o filtro de coleção, cor ou largura o esconde — escolha “Todas” nos filtros.`;
  if (ESTQ.procuradoEmTodas === ESTQ.busca) return `Nenhum rolo com ${t} em situação nenhuma (procurado em todas).`;
  return `Nenhum rolo com ${t}${document.getElementById('estq-situacao').value !== 'todas' ? ' nesta situação — tecle Enter no campo Rolo para procurar em todas' : ''}.`;
}
/** Enter no campo Rolo (o leitor de código de barras tecla Enter no fim): o rolo que não está na lista da tela
 *  (esgotado, inativo, ou cadastrado depois que a lista chegou) é procurado em TODAS as situações, numa carga nova;
 *  o que não existe em nenhuma é avisado e a situação volta à de antes.
 *  Revisões de 08 e 09/12/2026: o texto fica selecionado JÁ no Enter (a leitura seguinte substitui) e de novo no fim só
 *  se o campo ainda tem o código procurado; cada busca tem um número — a superada (outra leitura, outro Enter) não
 *  conclui nada; "não existe" só sai de uma carga de Todas DESTA busca que deu certo (carga com erro = "não deu para
 *  procurar"; a situação trocada pelo usuário no meio não é forçada de volta); a situação de antes é guardada no
 *  momento em que a busca troca para Todas. */
async function estqBuscaEnter() {
  const texto = estqVal('estq-busca');
  const b = estqNorm(texto);
  const seq = ++ESTQ.buscaSeq;
  const vale = () => seq === ESTQ.buscaSeq;
  ESTQ.busca = b;
  estqBuscaPronta();
  if (!b) { estqDesenhar(); return; }
  const fim = () => { if (estqNorm(estqVal('estq-busca')) === b) estqBuscaPronta(); };
  await estqEsperarCarga();
  if (!vale()) return;
  const achado = ESTQ.rolos.find((r) => estqNorm(r.codigo) === b);
  if (achado) { estqDesenhar(); estqDestacarRolo(achado); fim(); return; }
  const naoAchou = () => toast(`Rolo “${texto}” não encontrado no estoque.`);
  const escondido = () => toast(`“${texto}” existe, mas o filtro de coleção, cor ou largura o esconde — escolha “Todas” nos filtros.`);
  const sit = document.getElementById('estq-situacao');
  if (!sit) return;
  const antes = sit.value;
  if (antes !== 'todas') ESTQ.situacaoAntes = ESTQ.situacaoAntes || antes;   // apagar o campo volta a ela
  // para onde a tela volta quando o código não existe: a situação de antes da busca — também quando ela já estava em
  // "Todas" por uma busca anterior (o 2º Enter do leitor chega com "Todas"; a escolha do usuário limpa situacaoAntes)
  const volta = antes !== 'todas' ? antes : (ESTQ.situacaoAntes || 'todas');
  sit.value = 'todas';
  renderEstoque();
  const minha = ESTQ.cargaSeq;
  await estqEsperarCarga();
  if (!vale()) return;
  const c = ESTQ.ultimaCarga;
  // outra carga passou na frente (a situação foi trocada no meio): esta busca não conclui nada nem força a situação
  if (!c || c.seq !== minha || c.situacao !== 'todas' || sit.value !== 'todas') return;
  if (!c.ok) { toast(`Não deu para procurar “${texto}” em todas as situações (${c.erro}). Tecle Enter de novo.`); return; }
  const r = ESTQ.rolos.find((x) => estqNorm(x.codigo) === b);
  if (r) { estqDestacarRolo(r); fim(); return; }
  if (ESTQ.rolos.some((x) => estqPassaBusca(x, b))) {
    if (ESTQ.rolos.some(estqPassa)) toast('Procurado em todas as situações (esgotados e inativos também).'); else escondido();
    fim();
    return;
  }
  // não existe em situação nenhuma: a tela volta à situação de antes, sem a dica do Enter (já foi procurado)
  ESTQ.procuradoEmTodas = b;
  if (volta !== 'todas') {
    sit.value = volta;
    if (ESTQ.situacaoAntes === volta) ESTQ.situacaoAntes = null;
    renderEstoque();
    await estqEsperarCarga();
    if (!vale()) return;
  } else estqDesenhar();
  naoAchou();
  fim();
}
function estqDestacarRolo(r) {
  const tr = document.querySelector(`#estq-tabela tr[data-estq-id="${r.id}"]`);
  if (tr) {
    tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    tr.classList.add('estq-achado');
    setTimeout(() => tr.classList.remove('estq-achado'), 2500);
  }
  toast(`Rolo ${r.codigo} — ${r.colecao}${r.cor ? ` · ${r.cor}` : ''} · ${estqLarg(r.largura_m)} · ${estqM(r.metros)} (${ESTQ_SITUACAO[r.situacao] || r.situacao})${r.grupo ? ` · iguais ${r.grupo}` : ''}`);
}
/** o QR da etiqueta do rolo lido no celular (index.html?rolo=R-0007): abre o Estoque de tecido no rolo */
function estqAbrirRolo(codigo) {
  const cod = String(codigo || '').trim().slice(0, 40);
  if (!cod) return;
  if (!(podeVer('estoque') || podeVer('fila'))) { toast('Sem permissão para o Estoque de tecido.'); return; }
  const sit = document.getElementById('estq-situacao');
  if (sit) {
    if (sit.value !== 'todas' && !ESTQ.situacaoAntes) ESTQ.situacaoAntes = sit.value;   // apagar o campo volta a ela
    sit.value = 'todas';
  }
  const inp = document.getElementById('estq-busca');
  if (inp) inp.value = cod;
  ESTQ.busca = estqNorm(cod);
  ESTQ.filtro = { colecao: '', cor: '', largura: '' };
  ESTQ.aoCarregar = () => {
    const r = ESTQ.rolos.find((x) => estqNorm(x.codigo) === ESTQ.busca);
    if (r) estqDestacarRolo(r); else toast(`Rolo ${cod} não encontrado no estoque.`);
  };
  goTo('estoque');
}
