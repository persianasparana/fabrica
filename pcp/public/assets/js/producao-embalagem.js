/**
 * LOTE DE PRODUÇÃO — A BAIXA DA EMBALAGEM À MÃO (15/12/2026, 2026.12.15b).
 *
 * Pedido do cliente (15/12): *"a baixa da embalagem eu preciso fazer manual devido ainda não ter um computador na embalagem"* e
 * *"a baixa da embalagem, pode ser por peça também"*. Na Visão geral (Sincronismo por parte), o botão "Dar baixa da embalagem" de
 * cada parte abre a lista das peças dela que ainda não foram embaladas — todas marcadas; desmarque as que não foram — e o campo
 * "Baixa da embalagem por etiqueta" recebe uma ou várias etiquetas (digitadas ou bipadas, Enter acrescenta). Antes de gravar, o
 * RESUMO (quantas peças, as etapas fechadas junto por setor, as puladas); depois, "Desfazer esta baixa".
 *
 * A regra mora no servidor (`server/src/baixa-embalagem.js` — o caminho de cada peça até a Embalagem, o mesmo das contagens do que
 * falta e da previsão): esta tela só escolhe as peças e mostra o que ele responde. Rotas: POST /api/pcp/pedido/producao/baixa-embalagem
 * (`simular: true` = só o resumo) · POST /api/pcp/pedido/producao/baixa-embalagem/:id/desfazer.
 *
 * Carregado ANTES de producao.js, que chama `PCPEmbalagem.ligar(ctx)` e põe `PCPEmbalagem.painel()` na Visão geral.
 * O diálogo fica fora do `#conteudo` (o `render()` da página não o apaga) e nunca sai no papel.
 */
(function () {
  'use strict';

  let cx = null; // { api, estado, carregar, render, esc }
  // o diálogo aberto: { modo: 'parte' | 'etiqueta', parte, pecas: [peça do lote] (modo parte), marcadas: Set(id), etiquetas: [códigos],
  //   sim: a resposta do simular | null, conferindo, ocupado, erro, feita: a resposta da gravação | null, desfeita | null }
  let dlg = null;
  // até onde vai a baixa (2026.12.15c): 'embalagem' (a peça fica pronta) | 'montagem' (montada; a embalagem continua por fazer) — a
  // última escolha vale para o próximo diálogo enquanto a página está aberta
  let ateEscolhido = 'embalagem';
  const mont = () => !!(dlg && dlg.ate === 'montagem');
  const oQue = (ate) => (ate === 'montagem' ? 'montagem' : 'embalagem');
  let sequencia = 0; // a resposta de um simular antigo não pinta por cima da de um mais novo

  const norm = (s) => String(s == null ? '' : s).trim().toUpperCase();
  const nPecas = (n) => `${n} peça${Number(n) === 1 ? '' : 's'}`;
  const quando = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : String(s || ''); };
  const pode = () => !!(cx && cx.estado && cx.estado.podeEmbalagem);
  /** "PP12-1 PP13-2, PP14-1" → códigos */
  const codigos = (texto) => String(texto || '').split(/[\s,;]+/).map(norm).filter(Boolean);

  /** as peças do lote ainda não embaladas de uma parte (na ordem dos itens) */
  function pecasDaParte(parte) {
    const d = cx.estado.d;
    return (d.pecas || []).filter((p) => p.parte === parte && !p.embalada && !p.fora_da_fila)
      .sort((a, b) => (Number(a.item_seq) || 0) - (Number(b.item_seq) || 0) || (Number(a.numero) || 0) - (Number(b.numero) || 0));
  }
  const pecaDoLote = (id) => (cx.estado.porId && cx.estado.porId.get(Number(id))) || null;
  const medida = (p) => (p && p.largura_cm != null && p.altura_cm != null ? `${cx.num(p.largura_cm, 1)} × ${cx.num(p.altura_cm, 1)} cm` : '');

  // ── o diálogo ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  function caixa() {
    let el = document.getElementById('emb-dlg');
    if (!el) {
      el = document.createElement('div');
      el.id = 'emb-dlg'; el.className = 'emb-fundo no-print';
      el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
      document.body.appendChild(el);
    }
    return el;
  }
  function fechar() {
    if (dlg && dlg.ocupado) return;
    dlg = null;
    const el = document.getElementById('emb-dlg');
    if (el) el.remove();
  }
  /** repinta o diálogo, guardando o que está digitado no campo da etiqueta (o leitor de código continua escrevendo nele) */
  function pintar() {
    if (!dlg) { fechar(); return; }
    const campo = document.getElementById('emb-etq');
    const digitado = campo ? campo.value : '';
    const tinhaFoco = !!(campo && document.activeElement === campo);
    // a rolagem do diálogo e da lista ficam onde estavam (a lista de uma parte tem dezenas de peças)
    const antes = document.getElementById('emb-dlg');
    const rolagem = antes ? antes.scrollTop : 0;
    const lista0 = antes && antes.querySelector('.emb-lista');
    const rolagemLista = lista0 ? lista0.scrollTop : 0;
    const el = caixa();
    el.innerHTML = conteudo();
    el.scrollTop = rolagem;
    const lista1 = el.querySelector('.emb-lista');
    if (lista1) lista1.scrollTop = rolagemLista;
    const novo = document.getElementById('emb-etq');
    if (novo) { novo.value = digitado; if (tinhaFoco || dlg.focarEtq) { novo.focus(); dlg.focarEtq = false; } }
  }
  /** marcar/desmarcar uma peça (modo parte): só o resumo, o contador e o botão mudam — a tabela fica como está */
  function atualizarMarcadas() {
    if (!dlg || dlg.modo !== 'parte') return;
    const r = resumoDasMarcadas();
    document.querySelectorAll('#emb-dlg .emb-cx').forEach((x) => {
      const id = Number(x.getAttribute('data-peca'));
      x.checked = dlg.marcadas.has(id);
      const tr = x.closest('tr'); if (tr) tr.classList.toggle('desm', !x.checked);
    });
    const conta = document.getElementById('emb-conta'); if (conta) conta.textContent = textoDaConta();
    const res = document.getElementById('emb-resumo'); if (res && dlg.sim) res.innerHTML = resumoHtml(r, []);
    const bt = document.getElementById('emb-gravar');
    if (bt) { bt.textContent = `Gravar a baixa (${nPecas(r.pecas)})`; bt.disabled = !r.pecas || dlg.ocupado || dlg.conferindo; }
  }
  const textoDaConta = () => `${dlg.marcadas.size} de ${dlg.pecas.length} marcada(s) — desmarque as que ainda não foram ${mont() ? 'montadas' : 'embaladas'}`;

  /** o resumo do que a baixa faz com as peças MARCADAS (modo parte: as etapas que faltam de cada uma vieram do simular) */
  function resumoDasMarcadas() {
    const faltam = new Map(((dlg.sim && dlg.sim.lista) || []).map((x) => [Number(x.id), x.faltam || []]));
    const ordem = ((dlg.sim && dlg.sim.por_setor) || []).map((s) => s.setor);
    const porSetor = new Map();
    let n = 0;
    for (const id of dlg.marcadas) {
      if (!faltam.has(id)) continue;
      n += 1;
      for (const s of faltam.get(id)) porSetor.set(s, (porSetor.get(s) || 0) + 1);
    }
    const setores = [...porSetor.keys()].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b));
    return { pecas: n, por_setor: setores.map((s) => ({ setor: s, etapas: porSetor.get(s) })) };
  }
  function resumoHtml(r, puladas) {
    const { esc } = cx;
    const etapas = (r.por_setor || []).filter((s) => s.etapas > 0).map((s) => `${esc(s.setor)} <b>${s.etapas}</b>`).join(' · ');
    const pul = (puladas || []).map((x) => `<li><b>${esc(x.etiqueta || (pecaDoLote(x.peca) || {}).etiqueta || `#${x.peca}`)}</b> — ${esc(x.motivo_texto || x.motivo)}${x.pedido ? ` (${esc(x.pedido)})` : ''}</li>`).join('');
    return `<div class="emb-res"><div class="emb-res-t">RESUMO — o que a baixa grava</div>
      <div><b>${nPecas(r.pecas)}</b> recebe${r.pecas === 1 ? '' : 'm'} ${mont() ? 'a baixa da MONTAGEM (ficam montadas — a embalagem continua por fazer)' : 'a baixa da embalagem (ficam embaladas — prontas)'}.</div>
      <div>${etapas ? `Etapas fechadas junto (início e fim agora, com o seu nome): ${etapas}.` : (r.pecas ? 'Nenhuma etapa a fechar: só a baixa da peça (as etapas já estão fechadas).' : '')}</div>
      ${pul ? `<div style="margin-top:4px"><b>Puladas (${(puladas || []).length}):</b><ul class="emb-pul">${pul}</ul></div>` : ''}</div>`;
  }
  function erroHtml() {
    return dlg.erro ? `<div class="emb-erro">${cx.esc(dlg.erro)}</div>` : '';
  }

  function conteudo() {
    const { esc } = cx;
    const daQue = mont() ? 'DA MONTAGEM' : 'DA EMBALAGEM';
    const titulo = dlg.modo === 'parte' ? `DAR BAIXA ${daQue} — ${esc(dlg.parte)}` : `BAIXA ${daQue} POR ETIQUETA`;
    const topo = `<div class="emb-cab"><b>${titulo}</b><button class="btn emb-x" data-acao="emb-fechar" title="Fechar (Esc)"${dlg.ocupado ? ' disabled' : ''}>×</button></div>`;
    // a escolha: até a Embalagem (o padrão) ou só até a Montagem
    const bt = (a, rot) => `<button class="btn" data-acao="emb-ate" data-ate="${a}" aria-pressed="${dlg.ate === a}"${dlg.ate === a ? ' style="background:#1D1D1B;color:#fff;border-color:#1D1D1B"' : ''}${dlg.ocupado ? ' disabled' : ''}>${rot}</button>`;
    const escolha = `<div class="emb-bts" style="margin:2px 0 6px"><b>Dar baixa até:</b> ${bt('embalagem', 'a Embalagem (peça pronta)')}${bt('montagem', 'a Montagem (montada, sem embalar)')}</div>`;
    // depois de gravar (e de desfazer): o que aconteceu
    if (dlg.desfeita) {
      const r = dlg.desfeita;
      return `<div class="emb-caixa">${topo}
        <div class="emb-ok"><b>BAIXA DESFEITA.</b> ${r.tipo === 'montagem' ? `${nPecas(r.pecas_voltaram)} voltaram a "não montada"` : `${nPecas(r.pecas_reabertas)} voltaram a "não embalada"`}; ${r.etapas_apagadas} etapa(s) apagada(s) e ${r.etapas_restauradas} devolvida(s) ao que eram antes.</div>
        ${(r.ficaram || []).length ? `<div class="emb-av">${(r.ficaram || []).length} registro(s) ficaram como estão (mexidos depois da baixa — por exemplo, pela bipagem).</div>` : ''}
        ${((r.fica && r.fica.texto) || []).map((t) => `<div class="emb-av">FICA: ${esc(t)}</div>`).join('')}
        <div class="emb-bts"><button class="btn" data-acao="emb-fechar">Fechar</button></div></div>`;
    }
    if (dlg.feita) {
      const r = dlg.feita;
      return `<div class="emb-caixa">${topo}
        ${r.baixa ? `<div class="emb-ok" id="emb-feita"><b>BAIXA GRAVADA — ${nPecas(r.pecas)} ${r.ate === 'montagem' ? 'montada' : 'embalada'}${r.pecas === 1 ? '' : 's'}</b> em ${esc(quando(r.baixa.em))}${r.baixa.por ? `, por ${esc(r.baixa.por)}` : ''}.</div>`
    : '<div class="emb-av" id="emb-feita"><b>NADA GRAVADO</b> — nenhuma das peças precisava da baixa (veja as puladas).</div>'}
        ${resumoHtml({ pecas: r.pecas, por_setor: r.por_setor }, r.puladas)}
        ${r.efeitos && r.efeitos.pedido_embalado ? `<div class="emb-av">O pedido inteiro ficou embalado${r.efeitos.comercial ? ': o Comercial é avisado (EMBALADO)' : ''}.</div>` : ''}
        ${erroHtml()}
        <div class="emb-bts">${r.baixa ? `<button class="btn" data-acao="emb-desfazer-esta"${dlg.ocupado ? ' disabled' : ''}>Desfazer esta baixa</button>` : ''}<button class="btn btn-red" data-acao="emb-fechar"${dlg.ocupado ? ' disabled' : ''}>Fechar</button></div></div>`;
    }
    const explica = `${escolha}<div class="emb-s">${mont()
      ? 'Registra como a bipagem: o <b>início e o fim da Montagem</b>, com o seu nome e a hora de agora, e fecha <b>junto</b> os cortes que ainda não têm baixa. A peça fica <b>montada</b> — a embalagem continua por fazer (dê a baixa da embalagem depois). Dá para desfazer depois.'
      : 'Registra como a bipagem: o <b>início e o fim da Embalagem</b>, com o seu nome e a hora de agora, e fecha <b>junto</b> as etapas anteriores que ainda não têm baixa (montagem, fechamento…). A peça fica embalada — pronta para a expedição. Dá para desfazer depois.'}</div>`;
    if (dlg.modo === 'parte') {
      const lista = dlg.pecas.map((p) => {
        const id = Number(p.id);
        const marcada = dlg.marcadas.has(id);
        const sim = ((dlg.sim && dlg.sim.lista) || []).find((x) => Number(x.id) === id);
        const pul = !sim && dlg.sim && !dlg.conferindo ? (dlg.sim.puladas || []).find((x) => Number(x.peca) === id) : null;
        const faltam = sim ? (sim.faltam.length ? sim.faltam.map(esc).join(' → ') : '<span class="sec2">só a baixa</span>') : (pul ? `<span class="sec2">fica de fora: ${esc(pul.motivo_texto || pul.motivo)}</span>` : '<span class="sec2">…</span>');
        return `<tr class="${marcada ? '' : 'desm'}"><td class="c"><input type="checkbox" class="emb-cx" data-peca="${id}"${marcada ? ' checked' : ''}></td>
          <td class="forte">${esc(p.etiqueta || `#${id}`)}</td><td class="n">${p.item_seq != null ? esc(p.item_seq) : ''}</td><td>${esc(p.comodo || '')}</td>
          <td class="n">${esc(medida(p))}</td><td>${faltam}</td></tr>`;
      }).join('');
      const r = resumoDasMarcadas();
      return `<div class="emb-caixa">${topo}${explica}
        <div class="emb-bts" style="margin:4px 0 6px"><button class="btn" data-acao="emb-marcar">Marcar todas</button><button class="btn" data-acao="emb-desmarcar">Desmarcar todas</button>
          <span class="sec2" id="emb-conta">${textoDaConta()}</span></div>
        <div class="emb-lista"><table><thead><tr><th class="c" style="width:34px"></th><th>Etiqueta</th><th class="n">Item</th><th>Cômodo</th><th class="n">Medida</th><th>Etapas que faltam (fecham juntas)</th></tr></thead><tbody>${lista}</tbody></table></div>
        <div id="emb-resumo">${dlg.conferindo ? '<div class="sec2" style="margin-top:6px"><i>Conferindo as peças…</i></div>' : (dlg.sim ? resumoHtml(r, []) : '')}</div>
        ${erroHtml()}
        <div class="emb-bts"><button class="btn btn-red" id="emb-gravar" data-acao="emb-gravar"${!r.pecas || dlg.ocupado || dlg.conferindo ? ' disabled' : ''}>${dlg.ocupado ? 'Gravando…' : `Gravar a baixa (${nPecas(r.pecas)})`}</button><button class="btn" data-acao="emb-fechar"${dlg.ocupado ? ' disabled' : ''}>Cancelar</button></div></div>`;
    }
    // por ETIQUETA: o campo (o leitor de código de barras escreve nele e dá o Enter) e as etiquetas da lista
    const sim = dlg.sim;
    const okEtq = new Set(((sim && sim.lista) || []).map((x) => norm(x.etiqueta)));
    const pulEtq = new Map(((sim && sim.puladas) || []).filter((x) => x.etiqueta).map((x) => [norm(x.etiqueta), x]));
    const chips = dlg.etiquetas.map((e) => {
      const pul = pulEtq.get(e);
      const cls = okEtq.has(e) ? 'ok' : (pul ? 'pul' : '');
      return `<span class="emb-chip ${cls}" title="${pul ? esc(pul.motivo_texto || pul.motivo) : ''}">${esc(e)}<button class="emb-chip-x" data-acao="emb-tirar" data-cod="${esc(e)}" title="Tirar da lista">×</button></span>`;
    }).join('');
    const linhas = ((sim && sim.lista) || []).map((x) => {
      const p = pecaDoLote(x.id) || {};
      return `<tr><td class="forte">${esc(x.etiqueta || `#${x.id}`)}</td><td>${p.parte ? esc(p.parte) : ''}</td><td class="n">${p.item_seq != null ? esc(p.item_seq) : ''}</td><td>${esc(p.comodo || '')}</td><td class="n">${esc(medida(p))}</td><td>${x.faltam.length ? x.faltam.map(esc).join(' → ') : '<span class="sec2">só a baixa</span>'}</td></tr>`;
    }).join('');
    return `<div class="emb-caixa">${topo}${explica}
      <label class="emb-campo">Etiqueta — digite ou bipe e tecle <b>Enter</b> (várias de uma vez, separadas por espaço)
        <span class="emb-linha"><input id="emb-etq" type="text" autocomplete="off" spellcheck="false" placeholder="PP12-1 PP13-2"><button class="btn" data-acao="emb-acrescentar">Acrescentar</button></span></label>
      <div class="emb-chips">${chips || '<span class="sec2">nenhuma etiqueta na lista</span>'}</div>
      ${dlg.conferindo ? '<div class="sec2" style="margin-top:6px"><i>Conferindo as etiquetas…</i></div>' : ''}
      ${linhas ? `<div class="emb-lista"><table><thead><tr><th>Etiqueta</th><th>Parte</th><th class="n">Item</th><th>Cômodo</th><th class="n">Medida</th><th>Etapas que faltam (fecham juntas)</th></tr></thead><tbody>${linhas}</tbody></table></div>` : ''}
      ${sim && !dlg.conferindo ? resumoHtml({ pecas: sim.pecas, por_setor: sim.por_setor }, sim.puladas) : ''}
      ${erroHtml()}
      <div class="emb-bts"><button class="btn btn-red" id="emb-gravar" data-acao="emb-gravar"${!(sim && sim.pecas) || dlg.ocupado || dlg.conferindo ? ' disabled' : ''}>${dlg.ocupado ? 'Gravando…' : `Gravar a baixa (${nPecas(sim ? sim.pecas : 0)})`}</button>
        ${dlg.etiquetas.length ? '<button class="btn" data-acao="emb-limpar">Limpar a lista</button>' : ''}<button class="btn" data-acao="emb-fechar"${dlg.ocupado ? ' disabled' : ''}>Cancelar</button></div></div>`;
  }

  // ── servidor ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const rota = 'pcp/pedido/producao/baixa-embalagem';
  async function simular() {
    if (!dlg) return;
    const corpo = dlg.modo === 'parte' ? { pecas: dlg.pecas.map((p) => Number(p.id)) } : { etiquetas: dlg.etiquetas };
    if (dlg.modo === 'etiqueta' && !dlg.etiquetas.length) { dlg.sim = null; dlg.erro = ''; pintar(); return; }
    const minha = ++sequencia;
    dlg.conferindo = true; dlg.erro = ''; pintar();
    try {
      const r = await cx.api(rota, { method: 'POST', body: { pedido: cx.estado.pedido, ...corpo, ate: dlg.ate, simular: true } });
      if (!dlg || minha !== sequencia) return;
      dlg.sim = r;
    } catch (e) {
      if (!dlg || minha !== sequencia) return;
      dlg.erro = e.message;
    }
    dlg.conferindo = false;
    pintar();
  }
  /** a página recarrega o lote no MESMO modo em que está (o emitido, ou o plano de agora) — só o andamento muda */
  async function recarregarALote() {
    const d = cx.estado.d;
    const aoVivo = !!(d && d.emissao && d.emissao.ao_vivo);
    try { await cx.carregar({ aoVivo, manterTecido: aoVivo && !!d.emissao.manter_tecido }); cx.render(); } catch (e) { /* o que foi gravado está gravado: a tela mostra no próximo carregar */ }
  }
  async function gravar() {
    if (!dlg || dlg.ocupado || dlg.conferindo) return;
    let corpo;
    if (dlg.modo === 'parte') {
      const ids = dlg.pecas.map((p) => Number(p.id)).filter((id) => dlg.marcadas.has(id));
      if (!ids.length) return;
      corpo = { pecas: ids, descricao: `${mont() ? 'MONTAGEM — ' : ''}${dlg.parte} — ${ids.length} de ${dlg.pecas.length} peça(s)` };
    } else {
      if (!dlg.etiquetas.length) return;
      corpo = { etiquetas: dlg.etiquetas, descricao: `${mont() ? 'MONTAGEM — ' : ''}por etiqueta (${dlg.etiquetas.length})` };
    }
    dlg.ocupado = true; dlg.erro = ''; pintar();
    try {
      const r = await cx.api(rota, { method: 'POST', body: { pedido: cx.estado.pedido, ...corpo, ate: dlg.ate } });
      dlg.feita = r;
    } catch (e) {
      dlg.erro = e.message;
    }
    dlg.ocupado = false;
    pintar();
    if (dlg && dlg.feita) await recarregarALote();
  }
  async function desfazer(id) {
    const r = await cx.api(`${rota}/${Number(id)}/desfazer`, { method: 'POST', body: {} });
    await recarregarALote();
    return r;
  }

  // ── abrir ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  function abrirParte(parte) {
    if (!pode()) return;
    const pecas = pecasDaParte(parte);
    dlg = { modo: 'parte', ate: ateEscolhido, parte, pecas, marcadas: new Set(pecas.map((p) => Number(p.id))), etiquetas: [], sim: null, conferindo: false, ocupado: false, erro: '', feita: null, desfeita: null };
    pintar();
    if (pecas.length) simular(); else { dlg.erro = 'Todas as peças desta parte já estão embaladas.'; pintar(); }
  }
  function acrescentar(texto) {
    const novos = codigos(texto).filter((c) => !dlg.etiquetas.includes(c));
    if (!novos.length) return false;
    dlg.etiquetas.push(...novos);
    return true;
  }
  function abrirEtiquetas(texto) {
    if (!pode()) return;
    if (!dlg || dlg.modo !== 'etiqueta' || dlg.feita || dlg.desfeita) {
      dlg = { modo: 'etiqueta', ate: ateEscolhido, parte: null, pecas: [], marcadas: new Set(), etiquetas: [], sim: null, conferindo: false, ocupado: false, erro: '', feita: null, desfeita: null };
    }
    dlg.focarEtq = true;
    if (acrescentar(texto)) simular(); else pintar();
  }

  // ── o que a Visão geral mostra (o campo por etiqueta e as baixas feitas à mão) ────────────────────────────────────────────────
  function painel() {
    if (!cx || !cx.estado.d) return '';
    const { esc } = cx;
    const d = cx.estado.d;
    const baixas = d.baixas_embalagem || [];
    const faltam = (d.pecas || []).some((p) => !p.embalada && !p.fora_da_fila);
    const campo = pode() && faltam ? `<div class="emb-vg no-print"><label for="emb-etq-vg"><b>Baixa da embalagem por etiqueta</b> — digite ou bipe a etiqueta e tecle Enter (várias de uma vez, separadas por espaço); a lista e o resumo abrem antes de gravar:</label>
        <span class="emb-linha"><input id="emb-etq-vg" type="text" autocomplete="off" spellcheck="false" placeholder="PP12-1 PP13-2"><button class="btn" data-acao="emb-etq-vg">Conferir</button></span></div>` : '';
    const linhas = baixas.map((b) => `<tr><td>${esc(quando(b.em))}</td><td>${esc(b.por_nome || '—')}</td><td>${b.tipo === 'montagem' && !/^MONTAGEM/.test(b.descricao || '') ? 'MONTAGEM — ' : ''}${esc(b.descricao || '')}</td><td class="n">${b.pecas}</td><td class="n">${b.etapas}</td>
      <td>${b.desfeita_em ? `<span class="sec2">desfeita em ${esc(quando(b.desfeita_em))}${b.desfeita_por_nome ? ` por ${esc(b.desfeita_por_nome)}` : ''}</span>` : (b.pedido_embalado ? 'gravada · o pedido ficou todo embalado' : 'gravada')}</td>
      <td class="no-print c">${!b.desfeita_em && pode() ? `<button class="btn emb-bt" data-acao="emb-desfazer" data-id="${Number(b.id)}">Desfazer</button>` : ''}</td></tr>`).join('');
    const lista = baixas.length ? `<h2 class="h3">Baixas da montagem e da embalagem dadas à mão (as últimas ${baixas.length})</h2>
      <table class="emb-hist"><thead><tr><th style="width:110px">Quando</th><th>Por</th><th>O que</th><th class="n">Peças</th><th class="n">Etapas</th><th>Situação</th><th class="no-print" style="width:80px"></th></tr></thead><tbody>${linhas}</tbody></table>` : '';
    return `${campo}${lista}`;
  }
  /** o botão da linha da parte no Sincronismo (só de tela; nada quando todas as peças da parte já estão embaladas) */
  function botaoDaParte(parte) {
    if (!pode() || !pecasDaParte(parte).length) return '';
    return `<div class="no-print" style="margin-top:4px"><button class="btn emb-bt" data-acao="emb-parte" data-parte="${cx.esc(parte)}">Dar baixa da embalagem</button></div>`;
  }

  function ligar(ctx) {
    cx = ctx;
    Object.assign(ctx.ACOES, {
      'emb-parte': (el) => abrirParte(el.getAttribute('data-parte')),
      'emb-etq-vg': () => { const c = document.getElementById('emb-etq-vg'); if (c && c.value.trim()) { const t = c.value; c.value = ''; abrirEtiquetas(t); } },
      'emb-acrescentar': () => { const c = document.getElementById('emb-etq'); if (!c || !dlg) return; const t = c.value; c.value = ''; dlg.focarEtq = true; if (acrescentar(t)) simular(); else pintar(); },
      'emb-tirar': (el) => { if (!dlg) return; dlg.etiquetas = dlg.etiquetas.filter((x) => x !== el.getAttribute('data-cod')); simular(); },
      'emb-limpar': () => { if (!dlg) return; dlg.etiquetas = []; dlg.sim = null; dlg.focarEtq = true; pintar(); },
      'emb-marcar': () => { if (!dlg) return; dlg.marcadas = new Set(dlg.pecas.map((p) => Number(p.id))); atualizarMarcadas(); },
      'emb-desmarcar': () => { if (!dlg) return; dlg.marcadas = new Set(); atualizarMarcadas(); },
      'emb-gravar': () => gravar(),
      'emb-ate': (el) => {
        if (!dlg || dlg.ocupado || dlg.feita || dlg.desfeita) return;
        const a = el.getAttribute('data-ate') === 'montagem' ? 'montagem' : 'embalagem';
        if (a === dlg.ate) return;
        dlg.ate = ateEscolhido = a; dlg.sim = null; dlg.erro = '';
        if (dlg.modo === 'parte' && !dlg.pecas.length) { pintar(); return; }
        simular();
      },
      'emb-fechar': () => fechar(),
      'emb-desfazer-esta': async () => {
        if (!dlg || !dlg.feita || !dlg.feita.baixa || dlg.ocupado) return;
        if (!window.confirm(dlg.feita.ate === 'montagem'
          ? `Desfazer esta baixa da montagem (${nPecas(dlg.feita.pecas)})? As etapas que ela fechou voltam ao que eram (a peça volta a "não montada").`
          : `Desfazer esta baixa da embalagem (${nPecas(dlg.feita.pecas)})? As peças voltam a "não embalada" e as etapas que ela fechou voltam ao que eram.`)) return;
        dlg.ocupado = true; dlg.erro = ''; pintar();
        try { dlg.desfeita = await desfazer(dlg.feita.baixa.id); } catch (e) { dlg.erro = e.message; }
        dlg.ocupado = false; pintar();
      },
      // o Desfazer da lista das baixas (Visão geral)
      'emb-desfazer': async (el) => {
        const id = Number(el.getAttribute('data-id'));
        const b = ((cx.estado.d && cx.estado.d.baixas_embalagem) || []).find((x) => Number(x.id) === id);
        if (!b || !window.confirm(`Desfazer a baixa da ${oQue(b.tipo)} de ${esc2(quando(b.em))}${b.por_nome ? ` (${b.por_nome})` : ''} — ${nPecas(b.pecas)}? ${b.tipo === 'montagem' ? 'As etapas que ela fechou voltam ao que eram (a peça volta a "não montada").' : 'As peças voltam a "não embalada" e as etapas que ela fechou voltam ao que eram.'}`)) return;
        el.disabled = true;
        try {
          const r = await desfazer(id);
          cx.estado.recadoSinal = r.tipo === 'montagem' ? 'BAIXA DA MONTAGEM' : 'BAIXA DA EMBALAGEM';
          cx.estado.recadoOk = `Baixa desfeita: ${r.tipo === 'montagem' ? `${nPecas(r.pecas_voltaram)} voltaram a "não montada"` : `${nPecas(r.pecas_reabertas)} voltaram a "não embalada"`}; ${r.etapas_apagadas} etapa(s) apagada(s), ${r.etapas_restauradas} devolvida(s).${(r.ficaram || []).length ? ` ${(r.ficaram || []).length} registro(s) ficaram como estão (mexidos depois da baixa).` : ''}${((r.fica && r.fica.texto) || []).length ? ` FICA: ${r.fica.texto.join(' ')}` : ''}`;
        } catch (e) {
          cx.estado.recado = e.message;
        }
        cx.render(); window.scrollTo(0, 0);
      },
    });
    // marcar/desmarcar a peça (o clique no checkbox não redesenha a tabela inteira: só o resumo)
    document.addEventListener('change', (ev) => {
      const cxp = ev.target && ev.target.classList && ev.target.classList.contains('emb-cx') ? ev.target : null;
      if (!cxp || !dlg) return;
      const id = Number(cxp.getAttribute('data-peca'));
      if (cxp.checked) dlg.marcadas.add(id); else dlg.marcadas.delete(id);
      atualizarMarcadas();
    });
    // Enter no campo da etiqueta (o leitor de código de barras dá o Enter sozinho); Esc fecha o diálogo
    document.addEventListener('keydown', (ev) => {
      const id = ev.target && ev.target.id;
      if (ev.key === 'Enter' && (id === 'emb-etq' || id === 'emb-etq-vg')) {
        ev.preventDefault();
        ctx.ACOES[id === 'emb-etq' ? 'emb-acrescentar' : 'emb-etq-vg']();
        return;
      }
      if (ev.key === 'Escape' && dlg) fechar();
    });
  }
  // (o confirm é texto puro: nada de HTML)
  const esc2 = (s) => String(s == null ? '' : s);

  window.PCPEmbalagem = { ligar, painel, botaoDaParte };
})();
