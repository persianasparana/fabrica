/* CUSTO REAL DA MATÉRIA-PRIMA do pedido (08/12/2026) — tela do ADMINISTRADOR (o PCP não recebe dinheiro).
 * O usado vem do Planejado × consumido; as perdas (sobras menores que a sobra mínima) e o custo unitário vêm do plano e
 * do Núcleo, e podem ser corrigidos aqui. "Registrar" grava o retrato; registrar de novo acrescenta outro. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = (v, c = 2) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }));
  const rs = (v) => (v == null ? '—' : `R$ ${n(v)}`);
  const casas = (un) => (un === 'm' ? 2 : (un === 'barra' ? 0 : 2));
  const quando = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : String(s || ''); };
  const pedido = new URLSearchParams(location.search).get('pedido') || '';
  let csrf = '';
  let dados = null;
  let ocupado = false;

  async function api(path, opts) {
    opts = opts || {};
    opts.credentials = 'same-origin';
    opts.headers = opts.headers || {};
    if (opts.method && opts.method !== 'GET') {
      opts.headers['X-CSRF-Token'] = csrf;
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body || {});
    }
    const res = await fetch('../api/' + path, opts);
    if (res.status === 401) { location.href = 'login.html'; throw new Error('Não autenticado'); }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'Erro na requisição');
    return d;
  }

  const ORIGEM = { apontado: 'apontado', plano: 'pelo plano', outra_versao: 'pelo plano (apontado em outra versão)' };
  function campo(l, nome, valor, ph, cls) {
    return `<input type="text" class="${cls || ''}" data-k="${esc(`${l.etapa}|${l.chave}`)}" data-campo="${nome}" value="${esc(valor)}" placeholder="${esc(ph)}" inputmode="decimal" aria-label="${esc(nome)} de ${esc(l.descricao)}">`;
  }
  function linha(l) {
    const perfis = l.etapa === 'perfis'; const tecido = l.etapa === 'tecido';
    const perdaInput = tecido
      ? campo(l, 'perda', l.perda_origem === 'informado' ? n(l.perda, 2) : '', n(l.perda_planejada, 2))
      : (perfis ? campo(l, 'sobra_volta', l.perda_origem === 'informado' ? n(l.sobra_volta, 2) : '', n(l.sobra_volta, 2)) : '');
    const sku = tecido ? '' : campo(l, 'sku', l.sku_origem === 'informado' ? l.sku : '', l.sku ? `${l.sku}${l.sku_origem === 'estrutura' ? ' (Estrutura)' : l.sku_origem === 'mapa' ? ' (de-para)' : ''}` : 'código', 'sku');
    const unit = campo(l, 'custo_unit', l.custo_unit_origem === 'informado' ? n(l.custo_unit, 4) : '', l.custo_unit != null ? n(l.custo_unit, 4) : 'R$');
    const dif = l.diferenca == null ? '—' : `<span class="${l.diferenca > 0.004 ? 'pos' : l.diferenca < -0.004 ? 'neg' : ''}">${l.diferenca > 0 ? '+' : ''}${n(l.diferenca)}</span>`;
    return `<tr>
      <td>${esc(l.descricao)}${l.material_nucleo ? `<div class="ex">Núcleo: ${esc(l.material_nucleo.sku)} — ${esc(l.material_nucleo.nome)} (${esc(l.material_nucleo.un)})</div>` : ''}
        ${l.perda_explica ? `<div class="ex">${esc(l.perda_explica)}</div>` : ''}${l.aviso ? `<div class="av">${esc(l.aviso)}</div>` : ''}</td>
      <td class="n">${n(l.planejado, casas(l.unidade))} ${esc(l.unidade)}</td>
      <td class="n">${n(l.usado, casas(l.unidade))} ${esc(l.unidade)}<div class="ex">${esc(ORIGEM[l.usado_origem] || '')}</div></td>
      <td class="n">${tecido || perfis ? `${perdaInput}<div class="ex">${tecido ? 'perda (m)' : `sobra que voltou (m) · perda ${n(l.perda)} m`}</div>` : '—'}</td>
      <td class="n">${n(l.qtd_real, l.un_custo === 'm' ? 2 : 2)} ${esc(l.un_custo)}</td>
      <td class="n">${unit}<div class="ex">${l.custo_unit_origem === 'nucleo' ? 'do Núcleo' : l.custo_unit_origem === 'informado' ? 'informado' : 'sem custo'}</div></td>
      <td class="no-print">${sku}</td>
      <td class="n">${rs(l.custo_planejado)}</td><td class="n"><b>${rs(l.custo_real)}</b></td>
      <td class="n">${l.custo_perda ? rs(l.custo_perda) : '—'}</td><td class="n">${dif}</td>
    </tr>`;
  }
  function render() {
    const d = dados; const T = d.totais || {}; const P = d.parametros || {};
    const ult = (d.registros || [])[0];
    $('#sub').innerHTML = `${esc(d.pedido)} · ${d.emitido ? `plano emitido versão ${esc(d.emissao && d.emissao.versao)}` : '<b>plano ainda não emitido</b>'} · preços do Núcleo de ${esc(quando((d.precos_em || '').replace('T', ' ')))}${ult ? ` · último registro: ${esc(quando(ult.quando))} por ${esc(ult.por || '—')}` : ''}`;
    const avisos = [];
    if (d.fontes && d.fontes.relatorio !== 'ok') avisos.push(`Preço do tecido: ${esc(d.fontes.relatorio)}.`);
    if (d.fontes && d.fontes.catalogo !== 'ok') avisos.push(`Custo dos componentes: ${esc(d.fontes.catalogo)}.`);
    if (T.sem_custo) avisos.push(`<b>${T.sem_custo} linha(s) sem custo</b> não entram no total — escolha o <b>código do Núcleo</b> (vale para os próximos pedidos) ou digite o custo unitário.`);
    if (T.pelo_plano) avisos.push(`${T.pelo_plano} linha(s) sem apontamento usam o <b>planejado</b> como usado — aponte no Planejado × consumido do lote.`);
    if (!d.emitido) avisos.push('O plano ainda não foi emitido: dá para conferir a conta, mas o registro só é gravado com o plano emitido.');
    const blocos = (d.etapas || []).filter((e) => e.linhas.length).map((e) => `
      <h2>${esc(e.nome)} <span class="tag">${rs(e.totais.custo_real)}</span></h2>
      <div class="rolagem"><table>
        <thead><tr><th>Material</th><th class="n">Planejado</th><th class="n">Usado</th><th class="n">${e.etapa === 'tecido' ? 'Perda' : e.etapa === 'perfis' ? 'Sobra / perda' : 'Perda'}</th><th class="n">Qtd. cobrada</th><th class="n">Custo unit. (R$)</th><th class="no-print">Código do Núcleo</th><th class="n">Custo planejado</th><th class="n">Custo real</th><th class="n">Perdas (R$)</th><th class="n">Diferença</th></tr></thead>
        <tbody>${e.linhas.map(linha).join('')}</tbody>
        <tfoot><tr><td colspan="6"></td><td class="no-print"></td><td class="n">${rs(e.totais.custo_planejado)}</td><td class="n">${rs(e.totais.custo_real)}</td><td class="n">${rs(e.totais.custo_perda)}</td><td class="n">${e.totais.diferenca > 0 ? '+' : ''}${n(e.totais.diferenca)}</td></tr></tfoot>
      </table></div>`).join('');
    const hist = (d.registros || []).length ? `<h2>Registros deste pedido</h2><div class="rolagem"><table style="min-width:600px"><thead><tr><th>Quando</th><th>Por</th><th class="n">Plano</th><th class="n">Custo planejado</th><th class="n">Custo real</th><th class="n">Perdas</th><th>Observação</th></tr></thead><tbody>${d.registros.map((r) => `<tr><td>${esc(quando(r.quando))}</td><td>${esc(r.por || '—')}</td><td class="n">${r.versao_plano != null ? `v${esc(r.versao_plano)}` : '—'}</td><td class="n">${rs(r.totais && r.totais.custo_planejado)}</td><td class="n">${rs(r.totais && r.totais.custo_real)}</td><td class="n">${rs(r.totais && r.totais.custo_perda)}</td><td>${esc(r.obs || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
    $('#conteudo').innerHTML = `
      <div class="nt"><b class="s">COMO É A CONTA</b><ul>
        <li><b>Tecido</b>: (metros usados + perda) × R$/m do Núcleo na cor e na largura do rolo. Perda = as pontas de rolo menores que ${n(P.sobra_minima_tecido_m)} m (não voltam ao estoque)${P.ponta_rolo_cm ? ` + o começo de cada rolo aberto para o pedido (${n(P.ponta_rolo_cm, 1)} cm)` : ''}.</li>
        <li><b>Perfis</b>: (barras usadas × barra − sobra que voltou ao estoque) × R$/m. Só volta a sobra de ${n(P.sobra_minima_perfil_cm, 0)} cm ou mais${(P.sobra_minima_por_perfil || []).length ? ` (com sobra mínima própria: ${P.sobra_minima_por_perfil.map((x) => `${esc(x.perfil)} ${n(x.sobra_minima_cm, 0)} cm`).join('; ')})` : ''}; ponta da barra, serra e retalhos são perda.</li>
        <li><b>Componentes e instalação</b>: quantidade usada × custo unitário. <b>Usado</b> = o apontado no Planejado × consumido (sem apontamento, o planejado).</li>
        <li>Campo em branco = vale o calculado (o número cinza). Digite para corrigir a perda, a sobra ou o custo unitário (ex.: o preço da nota).</li></ul></div>
      ${avisos.length ? `<div class="nt atencao"><b class="s">ATENÇÃO</b><ul>${avisos.map((a) => `<li>${a}</li>`).join('')}</ul></div>` : ''}
      <div class="kpis">
        <div class="kpi"><div class="l">Custo planejado</div><div class="v">${rs(T.custo_planejado)}</div></div>
        <div class="kpi"><div class="l">Custo real</div><div class="v">${rs(T.custo_real)}</div></div>
        <div class="kpi"><div class="l">Perdas (sobras pequenas, pontas, serra)</div><div class="v">${rs(T.custo_perda)}</div></div>
        <div class="kpi"><div class="l">Real − planejado</div><div class="v ${T.diferenca > 0 ? 'pos' : 'neg'}">${T.diferenca > 0 ? '+' : ''}${n(T.diferenca)}${T.diferenca_pct != null ? ` <small>(${n(T.diferenca_pct, 1)}%)</small>` : ''}</div></div>
      </div>
      ${blocos}
      <h2 class="no-print">Observação do registro</h2>
      <textarea id="obs" class="no-print" maxlength="2000" placeholder="Ex.: rolo 3 com defeito no meio; nota de compra do perfil com preço diferente"></textarea>
      <div class="acoes no-print">
        <button class="btn" data-acao="recalcular">Recalcular</button>
        <button class="btn pri" data-acao="registrar" ${d.emitido ? '' : 'disabled'}>Registrar custo real</button>
        <button class="btn" data-acao="precos">Buscar os preços de novo no Núcleo</button>
        <button class="btn" data-acao="imprimir">Imprimir</button>
      </div>
      <div id="msg"></div>
      ${hist}
      <datalist id="mats">${(d.materiais_nucleo || []).map((m) => `<option value="${esc(m.sku)}" label="${esc(`${m.nome} — ${m.un} — R$ ${n(m.custo_unit, 4)}${m.no_pedido ? ' · usado no pedido' : ''}`)}"></option>`).join('')}</datalist>`;
    document.querySelectorAll('input.sku').forEach((i) => i.setAttribute('list', 'mats'));
  }
  function ajustes() {
    const m = new Map();
    document.querySelectorAll('input[data-k]').forEach((i) => {
      const v = i.value.trim();
      if (!v) return;
      const k = i.dataset.k; const p = k.indexOf('|');
      if (!m.has(k)) m.set(k, { etapa: k.slice(0, p), chave: k.slice(p + 1) });
      m.get(k)[i.dataset.campo] = v;
    });
    return [...m.values()];
  }
  async function enviar(registrar) {
    if (ocupado) return;
    ocupado = true;
    const obs = ($('#obs') || {}).value || '';
    try {
      const out = await api('pcp/pedido/producao/custo', { method: 'POST', body: { pedido, ajustes: ajustes(), registrar, obs } });
      dados = out; render();
      if (registrar) $('#msg').innerHTML = `<div class="nt"><b class="s">REGISTRADO</b>Custo real de ${esc(rs(out.totais.custo_real))} gravado (registro nº ${esc(out.registro)}).</div>`;
    } catch (e) {
      const m = $('#msg'); if (m) m.innerHTML = `<div class="nt atencao"><b class="s">NÃO GRAVOU</b>${esc(e.message)}</div>`;
    } finally { ocupado = false; }
  }
  async function carregar(renovar) {
    dados = await api(`pcp/pedido/producao/custo?pedido=${encodeURIComponent(pedido)}${renovar ? '&renovar=1' : ''}`);
    render();
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const a = b.dataset.acao;
    if (a === 'recalcular') enviar(false);
    else if (a === 'registrar') {
      if (window.confirm('Registrar o custo real deste pedido com os valores da tela? (o registro fica no histórico; registrar de novo acrescenta outro)')) enviar(true);
    } else if (a === 'precos') carregar(true).catch((e) => { $('#msg').innerHTML = `<div class="nt atencao">${esc(e.message)}</div>`; });
    else if (a === 'imprimir') window.print();
  });
  (async function () {
    $('#voltar').href = `producao.html?pedido=${encodeURIComponent(pedido)}&doc=consumo`;
    if (!pedido) { $('#sub').textContent = 'Abra pelo Lote de produção do pedido (Planejado × consumido).'; return; }
    try {
      const s = await api('auth/session');
      csrf = s.csrf_token;
      if (!s.user || s.user.role !== 'admin') { $('#sub').textContent = 'Só o administrador vê o custo da matéria-prima.'; return; }
      await carregar(false);
    } catch (e) {
      if (e.message !== 'Não autenticado') $('#conteudo').innerHTML = `<div class="nt atencao"><b class="s">ERRO</b>${esc(e.message)}</div>`;
    }
  })();
})();
