/**
 * LOTE DE PRODUÇÃO — DIVISÃO À MÃO do cômodo maior que um rolo (07/12/2026).
 *
 * Pedido do cliente (04/12/2026): "quando um cômodo der maior que um rolo, o PCP escolhe quais peças vão para qual
 * rolo — só entre rolos IGUAIS, manta a manta". O plano (Núcleo v14.106) divide sozinho; aqui o PCP troca as peças
 * de rolo: escolhe o rolo de cada peça do cômodo (arrastando, ou marcando as peças e clicando "Trazer para cá"),
 * grava e o plano é recalculado respeitando a escolha (`rolo_fixo` em cada peça). O que não couber no rolo
 * escolhido volta ao automático, com aviso. Só entre rolos marcados como iguais (o servidor recusa o resto).
 *
 * Carregado ANTES de producao.js, que chama `PCPDivisao.ligar(ctx)` e põe `PCPDivisao.painel()` no Corte do tecido.
 * Rotas: GET /api/pcp/tecido/rolos?pedido= · PUT /api/pcp/tecido/divisao. A regra mora no servidor.
 */
(function () {
  'use strict';

  let cx = null; // { api, estado, carregar, render, esc, num, cm, comErro }
  let ed = null; // o editor aberto: { comodo, ti (índice do tecido), rolos[], onde: Map(peca → rolo_id), inicial: Map, sel: Set, carregando, erro }

  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const r2 = (v) => Math.round(Number(v) * 100) / 100;

  /** os cômodos em mais de um rolo (ou sem rolos iguais), com o tecido e a largura de cada um */
  function comodosDivididos() {
    const d = cx.estado.d;
    const out = [];
    ((d && d.tecido) || []).forEach((t, ti) => {
      if (!t.rolos_fisicos || !t.estoque) return;
      for (const c of t.comodos || []) if (c.dividido || c.sem_iguais || c.manual) out.push({ t, c, ti });
    });
    return out;
  }
  /** as peças (id) que o plano põe nas faixas deste TECIDO: o mesmo nome de cômodo pode existir em outro tecido
   *  (a "Sala" do sheer e a do blackout) — o cômodo do editor é sempre tecido + nome (revisão 07/12/2026) */
  function idsDoTecido(t) {
    const s = new Set();
    for (const l of (t && t.larguras) || []) for (const r of l.rolos || []) for (const f of r.faixas || []) for (const x of f.pecas || []) s.add(Number(x.id));
    return s;
  }
  const pecasDoComodo = (comodo, t) => {
    const ids = idsDoTecido(t);
    return (cx.estado.d.pecas || []).filter((p) => p.tecido && p.tecido.comodo_plano === comodo && ids.has(Number(p.id)));
  };
  const tecidoDoEditor = () => (cx.estado.d.tecido || [])[ed.ti];
  /** a parte da peça na manta dela (m): a manta dividida pelas peças lado a lado — a estimativa do que ela ocupa */
  function parteDaPeca() {
    const m = new Map();
    for (const t of cx.estado.d.tecido || []) for (const l of t.larguras || []) for (const r of l.rolos || []) for (const f of r.faixas || []) {
      for (const x of f.pecas || []) m.set(Number(x.id), Number(f.comprimento_m) / Math.max(1, f.pecas.length));
    }
    return m;
  }
  /** rolo do plano (por id do estoque): os metros usados por OUTROS cômodos */
  function usoDosOutros(comodo, t) {
    const ids = new Set(pecasDoComodo(comodo, t).map((p) => Number(p.id)));
    const m = new Map();
    for (const t of cx.estado.d.tecido || []) for (const l of t.larguras || []) for (const r of l.rolos || []) {
      if (!r.estoque || r.estoque.id == null) continue;
      let outros = 0;
      for (const f of r.faixas || []) {
        const n = (f.pecas || []).length || 1;
        const daqui = (f.pecas || []).filter((x) => ids.has(Number(x.id))).length;
        outros += Number(f.comprimento_m) * ((n - daqui) / n);
      }
      m.set(Number(r.estoque.id), r2(outros));
    }
    return m;
  }

  function painel() {
    if (!cx || !cx.estado.d) return '';
    const { esc } = cx;
    const lista = comodosDivididos();
    if (!lista.length) return '';
    const d = cx.estado.d;
    const emitido = d.emissao && !d.emissao.ao_vivo;
    const avisos = (d.avisos || []).map((a) => a.texto || '').filter((x) => /Divisão à mão/.test(x));
    const linhas = lista.map(({ t, c, ti }) => {
      const rolos = (c.rolos || []).map((x) => esc(x.codigo || (x.a_comprar ? `rolo ${x.n} (a comprar)` : `rolo ${x.n}`))).join(' + ');
      const como = c.sem_iguais ? '<span class="falta">sem rolos iguais que o comportem</span>'
        : (c.manual ? `<span class="ig">À MÃO</span>${c.dividido && !c.iguais ? ' <span class="falta">rolos NÃO iguais</span>' : ''}` : 'automática');
      const pode = !c.sem_iguais && (c.rolos || []).some((x) => x.codigo);
      return `<tr><td><b>${esc(c.comodo)}</b><div class="sec2">${esc(t.colecao || '')}${t.cor ? ` · ${esc(t.cor)}` : ''}</div></td><td class="n">${c.pecas}</td><td>${rolos}</td><td>${como}</td>
        <td class="c">${pode ? `<button class="btn" data-acao="div-abrir" data-comodo="${esc(c.comodo)}" data-tecido="${ti}" style="padding:3px 10px;font-size:11px">Escolher as peças de cada rolo</button>` : '<span class="sec2">marque os rolos iguais no Estoque de tecido</span>'}</td></tr>`;
    }).join('');
    return `<div class="divm no-print" id="divm">
      <div class="divm-t">CÔMODOS MAIORES QUE UM ROLO — a divisão das peças entre os rolos</div>
      <div class="divm-s">O plano divide sozinho (só entre rolos <b>iguais</b>, manta a manta). Para escolher <b>à mão</b> quais peças saem de qual rolo, abra o cômodo.${emitido ? ' <b>O plano já foi emitido:</b> mudar a divisão recalcula o plano de agora — depois é preciso <b>reemitir</b> (Visão geral) para valer na bancada.' : ''}</div>
      ${avisos.length ? `<div class="divm-av">${avisos.map((a) => `<div>⚠ ${esc(a)}</div>`).join('')}</div>` : ''}
      <table><thead><tr><th>Cômodo</th><th class="n">Peças</th><th>Rolos</th><th>Divisão</th><th></th></tr></thead><tbody>${linhas}</tbody></table>
      <div id="divm-editor">${ed ? editor() : ''}</div>
    </div>`;
  }

  function editor() {
    const { esc, num } = cx;
    if (ed.carregando) return '<div class="divm-ed"><i>Carregando os rolos do estoque…</i></div>';
    if (ed.erro && !ed.rolos) return `<div class="divm-ed"><div class="divm-av">${esc(ed.erro)}</div><button class="btn" data-acao="div-fechar">Fechar</button></div>`;
    const pecas = pecasDoComodo(ed.comodo, tecidoDoEditor());
    const parte = ed.parte;
    const colunas = ed.rolos.map((r) => {
      const daqui = pecas.filter((p) => ed.onde.get(Number(p.id)) === r.id);
      const precisa = r2(daqui.reduce((s, p) => s + (parte.get(Number(p.id)) || 0), 0));
      const cabe = r2(Math.max(0, r.livre_m - r.outros_m));
      const estoura = precisa > cabe + 0.005;
      const chips = daqui.map((p) => `<span class="divm-chip${ed.sel.has(Number(p.id)) ? ' sel' : ''}${ed.inicial.get(Number(p.id)) !== r.id ? ' mud' : ''}" draggable="true" data-peca="${Number(p.id)}" title="clique para marcar · arraste para outro rolo">${esc(p.etiqueta || `#${p.id}`)}<small>${p.tecido.corte_largura_cm != null ? `${cx.cm(p.tecido.corte_largura_cm)} × ${cx.cm(p.tecido.corte_altura_cm)}` : ''}</small></span>`).join('');
      return `<div class="divm-col${estoura ? ' estoura' : ''}" data-rolo="${r.id}">
        <div class="divm-col-t"><b class="cod">${esc(r.codigo)}</b> <span>rolo de ${num(r.metros)} m</span>${r.grupo ? ` <span class="ig">IGUAIS ${esc(r.grupo)}</span>` : ''}</div>
        <div class="divm-col-s">cabem deste cômodo <b>${num(cabe)} m</b>${r.outros_m > 0 ? ` <span class="sec2">(outros cômodos usam ${num(r.outros_m)} m)</span>` : ''}</div>
        <div class="divm-col-s ${estoura ? 'falta' : ''}">${daqui.length} peça(s) · ≈ <b>${num(precisa)} m</b>${estoura ? ' — NÃO CABE' : ''}</div>
        <div class="divm-chips">${chips || '<span class="sec2">nenhuma peça</span>'}</div>
        <button class="btn" data-acao="div-mover" data-rolo="${r.id}" style="padding:3px 8px;font-size:11px;margin-top:6px"${ed.sel.size ? '' : ' disabled'}>Trazer as marcadas para cá</button>
      </div>`;
    }).join('');
    const mudou = [...ed.onde].some(([p, r]) => ed.inicial.get(p) !== r);
    return `<div class="divm-ed">
      <div class="divm-ed-t">${esc(ed.comodo)} — ${pecas.length} peça(s). Clique nas peças para marcar e depois em “Trazer as marcadas para cá”, ou arraste a peça para o rolo.</div>
      ${ed.erro ? `<div class="divm-av">${esc(ed.erro)}</div>` : ''}
      <div class="divm-cols">${colunas}</div>
      <div class="divm-ed-s">Os metros são uma <b>estimativa</b> (a parte de cada peça na manta dela); ao gravar, o plano encaixa de novo as peças de cada rolo e diz se alguma não coube. Só aparecem os rolos marcados como <b>iguais</b> aos deste cômodo.</div>
      <div class="divm-ed-a">
        <button class="btn btn-red" data-acao="div-gravar"${mudou ? '' : ' disabled'}>Gravar e recalcular o plano</button>
        <button class="btn" data-acao="div-auto" title="Apaga a escolha deste cômodo: o plano volta a dividir sozinho">Voltar ao automático</button>
        <button class="btn" data-acao="div-fechar">Cancelar</button>
      </div></div>`;
  }
  const repintar = () => { const el = document.getElementById('divm-editor'); if (el) el.innerHTML = ed ? editor() : ''; };

  async function abrir(comodo, ti) {
    const { api, estado } = cx;
    if (ed && ed.ocupado) return;
    ed = { comodo, ti, carregando: true, sel: new Set(), onde: new Map(), inicial: new Map(), rolos: null, erro: '' };
    repintar();
    try {
      const d = estado.d;
      const alvo = comodosDivididos().find((x) => x.ti === ti && x.c.comodo === comodo);
      if (!alvo) throw new Error('Este cômodo não está mais dividido no plano — recarregue a página.');
      const pecas = pecasDoComodo(comodo, alvo.t);
      // os rolos do plano em que o cômodo está (com o id do estoque) e o grupo de iguais deles
      const doPlano = new Map();
      for (const l of alvo.t.larguras || []) for (const r of l.rolos || []) if (r.estoque && r.estoque.id != null) doPlano.set(Number(r.estoque.id), { ...r, largura: Number(l.largura_rolo) });
      const usados = [...new Set(pecas.map((p) => Number(p.tecido.rolo_id)).filter((x) => x > 0))];
      const grupos = new Set(usados.map((id) => (doPlano.get(id) && doPlano.get(id).estoque.grupo) || '').filter(Boolean));
      const largura = Number(alvo.c.largura_rolo);
      const est = await api('pcp/tecido/rolos?situacao=disponivel&pedido=' + encodeURIComponent(estado.pedido));
      const ponta = Number((d.folgas || {}).rolo_ponta_cm || 0) / 100;
      const outros = usoDosOutros(comodo, alvo.t);
      const candidatos = (est.data || []).filter((r) => norm(r.colecao) === norm(alvo.t.colecao) && norm(r.cor) === norm(alvo.t.cor)
        && Math.abs(Number(r.largura_m) - largura) < 0.006 && (usados.includes(Number(r.id)) || (r.grupo && grupos.has(r.grupo))));
      if (!candidatos.length) throw new Error('Não encontrei no Estoque de tecido os rolos deste cômodo (foram excluídos ou inativados?). Recalcule o plano.');
      ed.rolos = candidatos.map((r) => ({
        id: Number(r.id), codigo: r.codigo, grupo: r.grupo || null, metros: Number(r.metros),
        livre_m: r2(Math.max(0, Number(r.disponivel_m) - ponta)), outros_m: outros.get(Number(r.id)) || 0,
      })).sort((a, b) => (usados.includes(b.id) - usados.includes(a.id)) || String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true }));
      for (const p of pecas) { const rid = Number(p.tecido.rolo_id) || ed.rolos[0].id; ed.onde.set(Number(p.id), rid); ed.inicial.set(Number(p.id), rid); }
      ed.parte = parteDaPeca();
      ed.carregando = false;
    } catch (e) { ed.carregando = false; ed.erro = e.message; }
    repintar();
  }
  function mover(ids, roloId) {
    if (!ed || !ed.rolos || !ed.rolos.some((r) => r.id === roloId)) return;
    for (const id of ids) if (ed.onde.has(id)) ed.onde.set(id, roloId);
    ed.sel.clear(); ed.erro = '';
    repintar();
  }
  async function gravar(limpar) {
    const { api, estado, carregar, render } = cx;
    if (!ed || !ed.rolos || ed.ocupado) return; // clique duplo: um PUT só
    const eraEmitido = !!estado.d.emissao;
    const comodo = ed.comodo;
    const escolhas = [...ed.onde].map(([peca_id, rolo_id]) => ({ peca_id, rolo_id: limpar ? null : rolo_id }));
    ed.ocupado = true;
    let gravou = null;
    try {
      gravou = await api('pcp/tecido/divisao', { method: 'PUT', body: { pedido: estado.pedido, comodo, escolhas } });
    } catch (e) { ed.ocupado = false; ed.erro = e.message; repintar(); return; }
    const avisosDaDivisao = gravou && Array.isArray(gravou.avisos) && gravou.avisos.length ? ` ATENÇÃO: ${gravou.avisos.join(' ')}` : '';
    ed = null;
    try { await carregar({ aoVivo: eraEmitido }); } catch (e) { estado.recadoOk = ''; estado.recado = `A divisão foi gravada, mas o plano não recarregou (${e.message}) — recarregue a página.`; render(); return; }
    estado.recadoOk = limpar ? `Divisão à mão do cômodo «${comodo}» apagada: o plano voltou a dividir sozinho.${eraEmitido ? ' Este é o plano de AGORA — reemita na Visão geral para valer.' : ''}`
      : `Divisão à mão do cômodo «${comodo}» gravada e o plano recalculado.${eraEmitido ? ' Este é o plano de AGORA — reemita na Visão geral para valer na bancada (e reservar os rolos).' : ''}${avisosDaDivisao}`;
    render();
    const el = document.getElementById('divm'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }

  function ligar(ctx) {
    cx = ctx;
    Object.assign(ctx.ACOES, {
      'div-abrir': (el) => abrir(el.getAttribute('data-comodo'), Number(el.getAttribute('data-tecido'))),
      'div-fechar': () => { ed = null; repintar(); },
      'div-mover': (el) => mover([...ed.sel], Number(el.getAttribute('data-rolo'))),
      'div-gravar': () => gravar(false),
      'div-auto': () => gravar(true),
    });
    // marcar a peça (clique) e arrastar para outro rolo
    document.addEventListener('click', (ev) => {
      const chip = ev.target.closest && ev.target.closest('.divm-chip');
      if (!chip || !ed) return;
      const id = Number(chip.getAttribute('data-peca'));
      if (ed.sel.has(id)) ed.sel.delete(id); else ed.sel.add(id);
      repintar();
    });
    document.addEventListener('dragstart', (ev) => {
      const chip = ev.target.closest && ev.target.closest('.divm-chip');
      if (!chip || !ed) return;
      const id = Number(chip.getAttribute('data-peca'));
      const ids = ed.sel.has(id) ? [...ed.sel] : [id];
      ev.dataTransfer.setData('text/plain', ids.join(','));
      ev.dataTransfer.effectAllowed = 'move';
    });
    document.addEventListener('dragover', (ev) => { if (ed && ev.target.closest && ev.target.closest('.divm-col')) ev.preventDefault(); });
    document.addEventListener('drop', (ev) => {
      const col = ev.target.closest && ev.target.closest('.divm-col');
      if (!col || !ed) return;
      ev.preventDefault();
      const ids = String(ev.dataTransfer.getData('text/plain') || '').split(',').map(Number).filter((x) => x > 0);
      mover(ids, Number(col.getAttribute('data-rolo')));
    });
  }

  window.PCPDivisao = { ligar, painel };
})();
