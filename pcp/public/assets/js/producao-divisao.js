/**
 * LOTE DE PRODUÇÃO — ROLOS DO ESTOQUE À MÃO: de qual rolo sai cada peça (07/12/2026; LIVRE em 10/12/2026).
 *
 * 07/12/2026 (pedido do cliente de 04/12): o cômodo maior que um rolo — o PCP escolhe quais peças vão para qual rolo,
 * só entre rolos IGUAIS. 10/12/2026: "preciso ter a autonomia de fazer o encaixe dos cortes dentro dos rolos
 * livremente (...) os rolos que não são iguais geram um alerta mas não impede a seleção manual (...) preciso que seja
 * em todos" (ex.: gastar um rolo parado no estoque). Agora: QUALQUER peça do tecido, em QUALQUER rolo do estoque do
 * mesmo tecido (coleção · cor), de qualquer largura. Rolos não iguais, peça mais larga que o rolo e rolo sem espaço
 * são AVISO, nunca bloqueio. A coluna AUTOMÁTICO devolve a peça ao plano.
 *
 * Dois jeitos de abrir: o TECIDO inteiro (grava só as peças MEXIDAS — as outras seguem o plano automático, que se
 * ajusta em volta delas) e o CÔMODO da tabela "Cômodos maiores que um rolo" (grava todas as peças do cômodo no rolo
 * em que estão, como em 07/12). O plano é recalculado respeitando a escolha (`rolo_fixo` em cada peça, Núcleo
 * v14.106); o que não couber no rolo escolhido volta ao automático, com aviso.
 *
 * Carregado ANTES de producao.js, que chama `PCPDivisao.ligar(ctx)` e põe `PCPDivisao.painel()` no Corte do tecido.
 * Rotas: GET /api/pcp/tecido/rolos?pedido= · GET|PUT /api/pcp/tecido/divisao. A regra mora no servidor.
 */
(function () {
  'use strict';

  let cx = null; // { api, estado, carregar, render, esc, num, cm, comErro, ACOES }
  // o editor aberto: { comodo (null = o tecido inteiro), ti, ids: Set(peças do tecido), rolos[] (id 0 = AUTOMÁTICO),
  //   onde: Map(peça → rolo_id | 0), inicial: Map, fixas: Map(peça → rolo gravado à mão), sel: Set, parte: Map, carregando, erro, ocupado }
  let ed = null;

  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const r2 = (v) => Math.round(Number(v) * 100) / 100;
  const nomeDoTecido = (t) => `${t.colecao || ''}${t.cor ? ` · ${t.cor}` : ''}`;

  /** os tecidos do plano com rolos do ESTOQUE (só neles a peça pode ir a um rolo escolhido) */
  function tecidosComEstoque() {
    const out = [];
    ((cx.estado.d && cx.estado.d.tecido) || []).forEach((t, ti) => { if (t.rolos_fisicos && t.estoque) out.push({ t, ti }); });
    return out;
  }
  /** os cômodos em mais de um rolo (ou sem rolos iguais, ou já divididos à mão) */
  function comodosDivididos() {
    const out = [];
    for (const { t, ti } of tecidosComEstoque()) for (const c of t.comodos || []) if (c.dividido || c.sem_iguais || c.manual) out.push({ t, c, ti });
    return out;
  }
  /** as peças (id) que o plano põe nas faixas deste TECIDO: o mesmo nome de cômodo pode existir em outro tecido
   *  (a "Sala" do sheer e a do blackout) — o cômodo do editor é sempre tecido + nome (revisão 07/12/2026) */
  function idsDoTecido(t) {
    const s = new Set();
    for (const l of (t && t.larguras) || []) for (const r of l.rolos || []) for (const f of r.faixas || []) for (const x of f.pecas || []) s.add(Number(x.id));
    return s;
  }
  const pecasDoEditor = () => (cx.estado.d.pecas || []).filter((p) => p.tecido && ed.ids.has(Number(p.id))
    && (ed.comodo == null || p.tecido.comodo_plano === ed.comodo));
  const comodoDe = (p) => p.tecido.comodo_plano || '(sem ambiente)';
  const larguraDaPeca = (p) => Number(p.tecido.corte_largura_cm) / 100;
  /** a parte da peça na manta dela (m): a manta dividida pelas peças lado a lado — a estimativa do que ela ocupa */
  function parteDaPeca() {
    const m = new Map();
    for (const t of cx.estado.d.tecido || []) for (const l of t.larguras || []) for (const r of l.rolos || []) for (const f of r.faixas || []) {
      for (const x of f.pecas || []) m.set(Number(x.id), Number(f.comprimento_m) / Math.max(1, f.pecas.length));
    }
    return m;
  }
  /** rolo do plano (por id do estoque): os metros usados pelas peças que NÃO estão no editor */
  function usoDosOutros(ids) {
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
  /** o aviso do Núcleo "as peças sem rolo escolhido não couberam nos rolos iguais aos escolhidos" vale também quando o
   *  rolo escolhido não tem iguais — dito do jeito que serve aos dois casos */
  const fraseDoAviso = (x) => x.replace(/sem rolo escolhido não couberam nos rolos iguais aos escolhidos — foram planejadas automaticamente/, 'sem rolo escolhido seguem o plano automático');

  function painel() {
    if (!cx || !cx.estado.d) return '';
    const { esc } = cx;
    const tecs = tecidosComEstoque();
    if (!tecs.length) return '';
    const d = cx.estado.d;
    const emitido = d.emissao && !d.emissao.ao_vivo;
    const avisos = (d.avisos || []).map((a) => a.texto || '').filter((x) => /Divisão à mão/.test(x)).map(fraseDoAviso);
    const lista = comodosDivididos();
    const linhas = lista.map(({ t, c, ti }) => {
      const rolos = (c.rolos || []).map((x) => esc(x.codigo || (x.a_comprar ? `rolo ${x.n} (a comprar)` : `rolo ${x.n}`))).join(' + ');
      const como = c.sem_iguais ? '<span class="falta">sem rolos iguais que o comportem</span>'
        : (c.manual ? `<span class="ig">À MÃO</span>${c.dividido && !c.iguais ? ' <span class="falta">rolos NÃO iguais</span>' : ''}` : 'automática');
      return `<tr><td><b>${esc(c.comodo)}</b><div class="sec2">${esc(nomeDoTecido(t))}</div></td><td class="n">${c.pecas}</td><td>${rolos}</td><td>${como}</td>
        <td class="c"><button class="btn" data-acao="div-abrir" data-comodo="${esc(c.comodo)}" data-tecido="${ti}" style="padding:3px 10px;font-size:11px">Escolher as peças de cada rolo</button></td></tr>`;
    }).join('');
    const botoes = tecs.map(({ t, ti }) => `<button class="btn" data-acao="div-abrir-tecido" data-tecido="${ti}" style="padding:3px 10px;font-size:11px">Escolher à mão o rolo das peças — ${esc(nomeDoTecido(t))}</button>`).join('');
    return `<div class="divm no-print" id="divm">
      <div class="divm-t">ROLOS DO ESTOQUE — escolher à mão de qual rolo sai cada peça</div>
      <div class="divm-s">O plano escolhe sozinho. Para mandar peças a um rolo do estoque (por exemplo, gastar um rolo parado), abra o tecido e arraste as peças: <b>qualquer peça, em qualquer rolo do mesmo tecido</b>, de qualquer largura. Rolos que não são iguais entre si só geram <b>aviso</b> — podem mudar o tom e a faixa.${emitido ? ' <b>O plano já foi emitido:</b> mudar a escolha recalcula o plano de agora — depois é preciso <b>reemitir</b> (Visão geral) para valer na bancada.' : ''}</div>
      <div class="divm-bts">${botoes}</div>
      ${avisos.length ? `<div class="divm-av">${avisos.map((a) => `<div>⚠ ${esc(a)}</div>`).join('')}</div>` : ''}
      ${lista.length ? `<div class="divm-t" style="margin-top:10px">CÔMODOS MAIORES QUE UM ROLO</div>
      <table><thead><tr><th>Cômodo</th><th class="n">Peças</th><th>Rolos</th><th>Divisão</th><th></th></tr></thead><tbody>${linhas}</tbody></table>` : ''}
      <div id="divm-editor">${ed ? editor() : ''}</div>
    </div>`;
  }

  /** o cômodo que ficou em rolos NÃO iguais entre si (outro grupo, sem grupo ou outra largura): aviso, não bloqueio */
  function avisosDoEditor(pecas) {
    const porComodo = new Map();
    for (const p of pecas) {
      const rid = ed.onde.get(Number(p.id));
      if (!rid) continue;
      if (!porComodo.has(comodoDe(p))) porComodo.set(comodoDe(p), new Set());
      porComodo.get(comodoDe(p)).add(rid);
    }
    const out = [];
    for (const [c, ids] of porComodo) {
      if (ids.size < 2) continue;
      const rs = [...ids].map((id) => ed.rolos.find((r) => r.id === id));
      const grupos = new Set(rs.map((r) => String(r.grupo || '').toUpperCase()));
      if (grupos.size > 1 || grupos.has('') || new Set(rs.map((r) => r.largura)).size > 1) {
        out.push(`«${c}» fica em ${rs.map((r) => r.codigo).join(' + ')} — rolos que NÃO são iguais entre si: confira o tom e a faixa antes de cortar.`);
      }
    }
    return out;
  }

  function editor() {
    const { esc, num, cm } = cx;
    if (ed.carregando) return '<div class="divm-ed"><i>Carregando os rolos do estoque…</i></div>';
    if (ed.erro && !ed.rolos) return `<div class="divm-ed"><div class="divm-av">${esc(ed.erro)}</div><button class="btn" data-acao="div-fechar">Fechar</button></div>`;
    const pecas = pecasDoEditor();
    const doTecido = ed.comodo == null;
    const chip = (p, r) => {
      const id = Number(p.id);
      const fixo = ed.fixas.get(id);
      const larga = r.id !== 0 && larguraDaPeca(p) > r.largura + 0.005;
      const cls = ['divm-chip', ed.sel.has(id) && 'sel', ed.inicial.get(id) !== ed.onde.get(id) && 'mud', fixo != null && 'fixa', larga && 'larga'].filter(Boolean).join(' ');
      const dica = `${comodoDe(p)}${fixo != null ? ` · escolhida à mão: ${(ed.rolos.find((x) => x.id === fixo) || {}).codigo || `rolo #${fixo}`}` : ''}${larga ? ' · mais larga que este rolo' : ''} — clique para marcar · arraste para outro rolo`;
      return `<span class="${cls}" draggable="true" data-peca="${id}" title="${esc(dica)}">${esc(p.etiqueta || `#${p.id}`)}<small>${p.tecido.corte_largura_cm != null ? `${cm(p.tecido.corte_largura_cm)} × ${cm(p.tecido.corte_altura_cm)}` : ''}</small></span>`;
    };
    const colunas = ed.rolos.map((r) => {
      const auto = r.id === 0;
      const daqui = pecas.filter((p) => ed.onde.get(Number(p.id)) === r.id)
        .sort((a, b) => comodoDe(a).localeCompare(comodoDe(b), 'pt-BR', { numeric: true }) || String(a.etiqueta || '').localeCompare(String(b.etiqueta || ''), 'pt-BR', { numeric: true }));
      const precisa = r2(daqui.reduce((s, p) => s + (ed.parte.get(Number(p.id)) || 0), 0));
      const cabe = auto ? 0 : r2(Math.max(0, r.livre_m - r.outros_m));
      const estoura = !auto && precisa > cabe + 0.005;
      const largas = auto ? 0 : daqui.filter((p) => larguraDaPeca(p) > r.largura + 0.005).length;
      const chips = [];
      let ult = null;
      for (const p of daqui) {
        if (doTecido && comodoDe(p) !== ult) {
          ult = comodoDe(p);
          const n = daqui.filter((x) => comodoDe(x) === ult).length;
          chips.push(`<span class="divm-cl" data-comodo-sel="${esc(ult)}" data-rolo="${r.id}" title="marcar as ${n} peça(s) deste cômodo neste rolo">${esc(ult)} (${n})</span>`);
        }
        chips.push(chip(p, r));
      }
      return `<div class="divm-col${auto ? ' auto' : ''}${estoura || largas ? ' estoura' : ''}" data-rolo="${r.id}">
        <div class="divm-col-t">${auto ? '<b>AUTOMÁTICO</b> <span class="sec2">o plano escolhe</span>'
          : `<b class="cod">${esc(r.codigo)}</b> <span>${num(r.largura)} m de largura · rolo de ${num(r.metros)} m</span>${r.grupo ? ` <span class="ig">IGUAIS ${esc(r.grupo)}</span>` : ''}${r.plano ? '' : ' <span class="sec2">(fora do plano)</span>'}`}</div>
        <div class="divm-col-s">${auto ? '<span class="sec2">rolo a comprar ou o do estoque que o plano achar melhor</span>'
          : `livre <b>${num(cabe)} m</b>${r.outros_m > 0 ? ` <span class="sec2">(outras peças usam ${num(r.outros_m)} m)</span>` : ''}`}</div>
        <div class="divm-col-s ${estoura ? 'falta' : ''}">${daqui.length} peça(s)${auto ? '' : ` · ≈ <b>${num(precisa)} m</b>${estoura ? ' — NÃO CABE' : ''}`}</div>
        ${largas ? `<div class="divm-col-s falta">${largas} peça(s) mais larga(s) que este rolo — se não puder(em) ir deitada(s), volta(m) ao automático</div>` : ''}
        <div class="divm-chips">${chips.join('') || '<span class="sec2">nenhuma peça</span>'}</div>
        <button class="btn" data-acao="div-mover" data-rolo="${r.id}" style="padding:3px 8px;font-size:11px;margin-top:6px"${ed.sel.size ? '' : ' disabled'}>Trazer as marcadas para cá</button>
      </div>`;
    }).join('');
    const mudou = [...ed.onde].some(([p, r]) => ed.inicial.get(p) !== r);
    const avs = avisosDoEditor(pecas);
    const titulo = doTecido ? `${nomeDoTecido(tecidoDoEditor())} — o tecido inteiro` : `${ed.comodo} (${nomeDoTecido(tecidoDoEditor())})`;
    return `<div class="divm-ed">
      <div class="divm-ed-t">${esc(titulo)} — ${pecas.length} peça(s), onde o plano as põe hoje. Clique nas peças${doTecido ? ' (ou no nome do cômodo)' : ''} para marcar e depois em “Trazer as marcadas para cá”, ou arraste a peça para o rolo.</div>
      ${ed.erro ? `<div class="divm-av">${esc(ed.erro)}</div>` : ''}
      ${avs.length ? `<div class="divm-av">${avs.map((a) => `<div>⚠ ${esc(a)}</div>`).join('')}</div>` : ''}
      <div class="divm-cols">${colunas}</div>
      <div class="divm-ed-s">${doTecido ? 'Ao gravar, só as peças que você <b>mexeu</b> (contorno vermelho) ficam no rolo escolhido; as outras seguem o plano automático, que se ajusta em volta delas. '
        : 'Ao gravar, todas as peças deste cômodo ficam no rolo em que estão aqui (as da coluna AUTOMÁTICO voltam ao plano). '}Barra preta à esquerda = peça já escolhida à mão antes. Os metros são uma <b>estimativa</b> (a parte de cada peça na manta dela); ao gravar, o plano encaixa de novo as peças de cada rolo e avisa o que não coube (essa peça volta ao automático). Rolos que não são iguais entre si, de outra largura ou sem espaço só geram <b>aviso</b>.</div>
      <div class="divm-ed-a">
        <button class="btn btn-red" data-acao="div-gravar"${mudou || !doTecido ? '' : ' disabled'}>Gravar e recalcular o plano</button>
        <button class="btn" data-acao="div-auto" title="Apaga as escolhas à mão ${doTecido ? 'deste tecido' : 'deste cômodo'}: o plano volta a escolher sozinho">Voltar ao automático</button>
        <button class="btn" data-acao="div-fechar">Cancelar</button>
      </div></div>`;
  }
  const tecidoDoEditor = () => (cx.estado.d.tecido || [])[ed.ti] || {};
  const repintar = () => { const el = document.getElementById('divm-editor'); if (el) el.innerHTML = ed ? editor() : ''; };

  async function abrir(comodo, ti) {
    const { api, estado } = cx;
    if (ed && ed.ocupado) return;
    ed = { comodo, ti, carregando: true, sel: new Set(), onde: new Map(), inicial: new Map(), fixas: new Map(), rolos: null, erro: '' };
    repintar();
    try {
      const d = estado.d;
      const t = (d.tecido || [])[ti];
      if (!t || !t.rolos_fisicos || !t.estoque) throw new Error('Este tecido não tem rolos do estoque no plano — recarregue a página.');
      ed.ids = idsDoTecido(t);
      const pecas = pecasDoEditor();
      if (!pecas.length) throw new Error(`Nenhuma peça ${comodo != null ? 'deste cômodo' : 'deste tecido'} no plano de agora — recarregue a página.`);
      const [est, div] = await Promise.all([
        api('pcp/tecido/rolos?situacao=disponivel&pedido=' + encodeURIComponent(estado.pedido)),
        api('pcp/tecido/divisao?pedido=' + encodeURIComponent(estado.pedido)),
      ]);
      for (const x of (div && div.data) || []) ed.fixas.set(Number(x.peca_id), Number(x.rolo_id));
      const ponta = Number((d.folgas || {}).rolo_ponta_cm || 0) / 100;
      const outros = usoDosOutros(new Set(pecas.map((p) => Number(p.id))));
      const noPlano = new Set(pecas.map((p) => Number(p.tecido.rolo_id)).filter((x) => x > 0));
      const doTecido = (est.data || []).filter((r) => norm(r.colecao) === norm(t.colecao) && norm(r.cor) === norm(t.cor));
      if (!doTecido.length) throw new Error(`Nenhum rolo de ${nomeDoTecido(t)} disponível no Estoque de tecido.`);
      const rolos = doTecido.map((r) => ({
        id: Number(r.id), codigo: r.codigo, grupo: r.grupo || null, largura: Number(r.largura_m), metros: Number(r.metros),
        livre_m: r2(Math.max(0, Number(r.disponivel_m) - ponta)), outros_m: outros.get(Number(r.id)) || 0, plano: noPlano.has(Number(r.id)),
      })).sort((a, b) => (b.plano - a.plano) || (a.largura - b.largura) || String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true }));
      ed.rolos = [{ id: 0, codigo: 'AUTOMÁTICO' }, ...rolos];
      for (const p of pecas) {
        const rid = rolos.some((r) => r.id === Number(p.tecido.rolo_id)) ? Number(p.tecido.rolo_id) : 0;
        ed.onde.set(Number(p.id), rid); ed.inicial.set(Number(p.id), rid);
      }
      ed.parte = parteDaPeca();
      ed.carregando = false;
    } catch (e) { ed.carregando = false; ed.rolos = null; ed.erro = e.message; }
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
    const pecas = pecasDoEditor().map((p) => Number(p.id));
    const alvo = ed.comodo != null ? `do cômodo «${ed.comodo}»` : `de ${nomeDoTecido(tecidoDoEditor())}`;
    let escolhas;
    if (limpar) escolhas = pecas.filter((id) => ed.fixas.has(id)).map((peca_id) => ({ peca_id, rolo_id: null }));
    else if (ed.comodo != null) escolhas = pecas.map((peca_id) => ({ peca_id, rolo_id: ed.onde.get(peca_id) || null }));
    else escolhas = pecas.filter((id) => ed.onde.get(id) !== ed.inicial.get(id)).map((peca_id) => ({ peca_id, rolo_id: ed.onde.get(peca_id) || null }));
    if (!escolhas.length) {
      ed.erro = limpar ? `Nenhuma peça ${alvo} está com rolo escolhido à mão — o plano já é o automático.` : 'Nenhuma peça mudou de rolo.';
      repintar(); return;
    }
    ed.ocupado = true;
    let resp;
    try {
      resp = await api('pcp/tecido/divisao', { method: 'PUT', body: { pedido: estado.pedido, comodo: ed.comodo, escolhas } });
    } catch (e) { ed.ocupado = false; ed.erro = e.message; repintar(); return; }
    ed = null;
    const avisos = (resp && resp.avisos) || [];
    try { await carregar({ aoVivo: eraEmitido }); } catch (e) { estado.recadoOk = ''; estado.recado = `A escolha foi gravada, mas o plano não recarregou (${e.message}) — recarregue a página.`; render(); return; }
    estado.recadoSinal = 'ROLOS À MÃO';
    estado.recadoOk = (limpar ? `Escolha à mão ${alvo} apagada (${escolhas.length} peça(s)): o plano voltou a escolher sozinho.`
      : `Rolo escolhido à mão para ${escolhas.length} peça(s) ${alvo}; plano recalculado — confira os avisos do Corte do tecido.`)
      + (avisos.length ? ` ATENÇÃO: ${avisos.join(' ')}` : '')
      + (eraEmitido ? ' Este é o plano de AGORA — reemita na Visão geral para valer na bancada (e reservar os rolos).' : '');
    render();
    const el = document.getElementById('divm'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }

  function ligar(ctx) {
    cx = ctx;
    Object.assign(ctx.ACOES, {
      'div-abrir': (el) => abrir(el.getAttribute('data-comodo'), Number(el.getAttribute('data-tecido'))),
      'div-abrir-tecido': (el) => abrir(null, Number(el.getAttribute('data-tecido'))),
      'div-fechar': () => { ed = null; repintar(); },
      'div-mover': (el) => mover([...ed.sel], Number(el.getAttribute('data-rolo'))),
      'div-gravar': () => gravar(false),
      'div-auto': () => gravar(true),
    });
    // marcar a peça (clique), marcar o cômodo de um rolo (clique no nome) e arrastar para outro rolo
    document.addEventListener('click', (ev) => {
      if (!ed || !ed.rolos || !ev.target.closest) return;
      const cl = ev.target.closest('.divm-cl');
      if (cl) {
        const c = cl.getAttribute('data-comodo-sel');
        const rid = Number(cl.getAttribute('data-rolo'));
        const ids = pecasDoEditor().filter((p) => comodoDe(p) === c && ed.onde.get(Number(p.id)) === rid).map((p) => Number(p.id));
        const todas = ids.every((id) => ed.sel.has(id));
        for (const id of ids) { if (todas) ed.sel.delete(id); else ed.sel.add(id); }
        repintar(); return;
      }
      const chip = ev.target.closest('.divm-chip');
      if (!chip) return;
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
