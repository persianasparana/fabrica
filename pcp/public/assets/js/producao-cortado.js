/**
 * LOTE DE PRODUÇÃO — O QUE JÁ FOI CORTADO (09/12/2026).
 *
 * Pedido do cliente (09/12/2026), com o PED-2026/0025: "desse pedido eu já imprimi a rodada 1 para corte, preciso ter onde
 * marcar isso para não alterar, e aplicar o replanejamento somente no que ainda não foi cortado, isso vale para os tecidos
 * também pois caso alguma manta dê errado durante os cortes, preciso ter como replanejar a partir dos que ainda não foram
 * cortados". O PCP marca no plano EMITIDO: a rodada inteira (um clique), a barra (Corte dos perfis), o rolo ou a faixa
 * (Corte do tecido) — e, numa barra/faixa cortada, a peça a REFAZER (o corte que deu errado volta ao plano). "Replanejar o
 * que falta" mostra o plano de agora: o cortado igual, com os mesmos números, e o resto replanejado; a reemissão grava.
 *
 * Carregado ANTES de producao.js, que chama `PCPCortado.ligar(ctx)` e usa os pedaços abaixo nos documentos.
 * Rotas: GET|PUT /api/pcp/pedido/producao/cortado · POST /api/pcp/pedido/producao/emitir (origem 'replanejamento').
 * A regra mora no servidor (`travas.js`); aqui só se mostra e se manda o que o PCP escolheu.
 */
(function () {
  'use strict';

  let cx = null; // { api, estado, carregar, render, esc, num, comErro, ACOES }

  const esc = (v) => (cx ? cx.esc(v) : String(v == null ? '' : v));
  const d = () => (cx && cx.estado.d) || {};
  const emissao = () => d().emissao || null;
  /** marcar só no plano EMITIDO (o da bancada) e com permissão */
  const podeMarcar = () => !!(cx && cx.estado.podeCortado && emissao() && !emissao().ao_vivo);
  const quandoBR = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]} ${m[4]}` : ''; };
  const quemQuando = (m) => (m && typeof m === 'object' ? [m.por, quandoBR(m.em)].filter(Boolean).join(' · ') : '');

  async function enviar(corpo, recado) {
    if (cx.estado.marcandoCortado) return;
    cx.estado.marcandoCortado = true;
    try {
      await cx.comErro(async () => {
        await cx.api('pcp/pedido/producao/cortado', { method: 'PUT', body: { pedido: cx.estado.pedido, versao: emissao() ? emissao().versao : null, ...corpo } });
        await cx.carregar();
        cx.estado.recadoSinal = 'O QUE JÁ FOI CORTADO';
        cx.estado.recadoOk = recado || '';
        cx.render();
      });
    } finally { cx.estado.marcandoCortado = false; }
  }

  // ── os botões (nunca no papel) ──────────────────────────────────────────────────────────────────────────
  const mini = (acao, texto, attrs, titulo) => `<button class="mini no-print" data-acao="${acao}"${attrs || ''}${titulo ? ` title="${esc(titulo)}"` : ''}>${esc(texto)}</button>`;

  /** na linha da barra: o carimbo "CORTADA" com quem marcou e quando (também no papel, embaixo da barra) e, na coluna
   *  "feito", o botão de marcar/desmarcar (um ícone: a coluna tem 44 px) */
  function daBarra(x, b) {
    const carimbo = b.cortada ? `<div class="b-ct"><span class="carimbo">CORTADA</span>${quemQuando(b.cortada) ? `<span class="carimbo-q">${esc(quemQuando(b.cortada))}</span>` : ''}</div>` : '';
    if (!podeMarcar()) return { carimbo, botao: '' };
    const attrs = ` data-perfil="${esc(x.perfil)}" data-n="${Number(b.n)}"`;
    return { carimbo, botao: b.cortada ? mini('ct-barra-desmarcar', '↺', attrs, 'Desmarcar: esta barra NÃO foi cortada (volta a poder mudar no próximo replanejamento)') : mini('ct-barra', '✓', attrs, 'Marcar esta barra como CORTADA: ela fica igual em todo replanejamento') };
  }
  /**
   * Numa barra CORTADA: a linha dos cortes a REFAZER (também no papel — o corte que deu errado, que volta ao plano) e, só na
   * tela, um botão por corte para marcar/desmarcar o "refazer". Barra sem corte a refazer e sem permissão = nada.
   * @param etiquetaDe (c) => o código da peça do corte ("PP3-5")
   */
  function refazerDaBarra(x, b, etiquetaDe, medidaDe) {
    if (!b.cortada) return '';
    const marcados = b.cortes.filter((c) => c.refazer);
    const papel = marcados.length ? `<div class="b-ref"><span class="refazer">REFAZER</span> ${marcados.map((c) => `<b>${esc(medidaDe(c))}</b> ${esc(etiquetaDe(c))}`).join(' &nbsp;·&nbsp; ')} <span class="sec2">— o corte volta ao plano numa barra que falta cortar</span></div>` : '';
    if (!podeMarcar()) return papel;
    const botoes = b.cortes.map((c) => {
      const attrs = ` data-perfil="${esc(x.perfil)}" data-peca="${Number(c.id)}"`;
      return c.refazer
        ? mini('ct-refazer-desfazer', `${etiquetaDe(c)} ✕`, ` data-etapa="perfis"${attrs}`, 'O corte desta peça ficou bom: tirar a marca de refazer')
        : mini('ct-refazer', etiquetaDe(c), ` data-etapa="perfis"${attrs}`, `Refazer o corte de ${medidaDe(c)} cm desta peça (deu errado): ele volta ao plano no replanejamento`);
    }).join(' ');
    return `${papel}<div class="b-ref no-print"><span class="sec2">refazer um corte desta barra:</span> ${botoes}</div>`;
  }
  /** no cabeçalho do rolo (corte do tecido): o carimbo e "rolo cortado" */
  function doRolo(r) {
    const carimbo = r.cortado === 'rolo' ? '<span class="carimbo">ROLO CORTADO</span>' : (r.cortado === 'parte' ? '<span class="carimbo meio">EM PARTE CORTADO</span>' : '');
    if (!podeMarcar() || !r.chave_trava) return { carimbo, botao: '' };
    const attrs = ` data-chave="${esc(r.chave_trava)}"`;
    return { carimbo, botao: r.cortado === 'rolo' ? mini('ct-rolo-desmarcar', 'desmarcar o rolo', attrs, 'Este rolo NÃO foi cortado inteiro') : mini('ct-rolo', 'rolo cortado', attrs, 'Marcar o rolo inteiro como CORTADO: as faixas dele ficam iguais e o rolo sai do replanejamento') };
  }
  /** na faixa: o carimbo e "faixa cortada" (o rolo segue aberto: o que sobrar nele entra no replanejamento) */
  function daFaixa(r, f) {
    const carimbo = f.cortada ? '<div class="carimbo">CORTADA</div>' : '';
    if (!podeMarcar() || !f.chave_trava || r.cortado === 'rolo') return carimbo;
    const attrs = ` data-chave="${esc(f.chave_trava)}"`;
    return `${carimbo}${f.cortada ? mini('ct-faixa-desmarcar', '↺', attrs, 'Desmarcar: esta faixa NÃO foi cortada') : mini('ct-faixa', '✓', attrs, 'Marcar esta faixa como CORTADA: ela fica igual; o resto do rolo entra no replanejamento')}`;
  }
  /** a peça numa faixa cortada: "refazer" a manta dela */
  function daPecaNaFaixa(f, ref) {
    if (!f.cortada) return '';
    const marca = ref.refazer ? '<span class="refazer">REFAZER</span>' : '';
    if (!podeMarcar()) return marca;
    const attrs = ` data-peca="${Number(ref.id)}"`;
    return `${marca}${ref.refazer ? mini('ct-refazer-desfazer', 'não refazer', ` data-etapa="tecido"${attrs}`, 'A manta desta peça ficou boa') : mini('ct-refazer', 'refazer', ` data-etapa="tecido"${attrs}`, 'A manta desta peça deu errado: ela volta ao plano do tecido, a partir dos rolos que ainda não foram cortados')}`;
  }
  /** no cabeçalho da rodada: o que já foi cortado dela e "marcar a rodada como cortada" (só o documento em que se está) */
  function daRodada(r, etapa) {
    const c = d().cortado;
    const rd = c && (c.rodadas || []).find((x) => Number(x.n) === Number(r.n));
    const dela = rd ? (etapa === 'perfis' ? rd.barras : rd.faixas) : null;
    const toda = dela && dela.total > 0 && dela.cortadas === dela.total;
    const algo = dela && dela.cortadas > 0;
    const carimbo = toda ? ' <span class="carimbo">CORTADA</span>' : (algo ? ` <span class="carimbo meio">${dela.cortadas} de ${dela.total} ${etapa === 'perfis' ? 'barras' : 'faixas'} cortadas</span>` : '');
    if (!podeMarcar()) return carimbo;
    const attrs = ` data-rodada="${Number(r.n)}" data-etapa="${etapa}"`;
    return `${carimbo} ${toda ? mini('ct-rodada-desmarcar', 'desmarcar a rodada', attrs) : mini('ct-rodada', `marcar a rodada como cortada (${etapa === 'perfis' ? 'perfis' : 'tecido'})`, attrs, 'Tudo desta rodada neste documento foi cortado: fica igual em todo replanejamento')}`;
  }

  // ── a Visão geral ─────────────────────────────────────────────────────────────────────────────────────
  /** o quadro "O QUE JÁ FOI CORTADO" — por rodada, as peças a refazer, os conflitos e o "Replanejar o que falta" */
  function painel() {
    const c = d().cortado;
    const e = emissao();
    if (!e || !c) return '';
    const rodadas = (cx.estado.rodadas || []).map((r) => ({ r, x: (c.rodadas || []).find((y) => Number(y.n) === Number(r.n)) || null }));
    const nRodada = (r) => cx.estado.rodadas.indexOf(r) + 1;
    const fracao = (o, nome) => (o && o.total ? `${o.cortadas} de ${o.total} ${nome}` : '—');
    const linhas = rodadas.map(({ r, x }) => `<tr><td class="forte">Rodada ${nRodada(r)}</td><td>${esc((r.libera || []).join(', ') || r.parte || '')}</td><td class="n">${fracao(x && x.barras, 'barras')}</td><td class="n">${fracao(x && x.faixas, 'faixas')}</td>
      <td class="no-print">${podeMarcar() ? (x && x.toda ? mini('ct-rodada-desmarcar', 'desmarcar', ` data-rodada="${Number(r.n)}"`) : mini('ct-rodada', 'marcar a rodada como cortada', ` data-rodada="${Number(r.n)}"`, 'Os perfis E o tecido desta rodada foram cortados')) : ''}</td></tr>`).join('');
    const refazer = (c.refazer || []).length ? `<table class="conf"><thead><tr><th>Peça a refazer</th><th>O quê</th><th>Situação</th><th class="no-print"></th></tr></thead><tbody>${c.refazer.map((x) => `<tr><td class="forte">${esc(x.etiqueta || `peça ${x.peca_id}`)}</td><td>${x.etapa === 'tecido' ? 'a manta (tecido)' : `o corte de ${esc(x.perfil || '')}`}</td><td>${x.planejada ? 'já tem lugar no plano' : '<b>espera o replanejamento</b>'}</td>
      <td class="no-print">${podeMarcar() ? mini('ct-refazer-desfazer', 'não refazer', ` data-etapa="${esc(x.etapa)}" data-peca="${Number(x.peca_id)}"${x.perfil ? ` data-perfil="${esc(x.perfil)}"` : ''}`) : ''}</td></tr>`).join('')}</tbody></table>` : '';
    const conflitos = (c.conflitos || []).length ? `<div class="nt atencao"><span class="sinal">CONFERIR</span><div>${c.conflitos.slice(0, 6).map(esc).join('<br>')}${c.conflitos.length > 6 ? '…' : ''}<br>Use <b>Replanejar o que falta</b>: o plano novo põe o que foi cortado de volta, igual.</div></div>` : '';
    const totais = `${c.barras.cortadas} de ${c.barras.total} barra(s)${c.rolos.total ? ` · ${c.rolos.cortados} de ${c.rolos.total} rolo(s)` : ''} · ${c.faixas.cortadas} de ${c.faixas.total} faixa(s)`;
    const botao = !e.ao_vivo && cx.estado.podeCortado
      ? `<button class="btn${c.replanejar ? ' btn-red' : ''}" data-acao="ct-replanejar" style="padding:5px 12px;font-size:11.5px">Replanejar o que falta</button>` : '';
    const nota = c.tem
      ? `O que está marcado como cortado <b>não muda</b>: em todo replanejamento ele volta igual, com os mesmos números (o papel que já está na bancada continua valendo), e só o resto é planejado de novo — nos perfis, em barras inteiras (a sobra de uma barra cortada não entra); no tecido, a partir dos rolos que ainda não foram cortados (o rolo cortado em parte segue com o que sobrou nele).`
      : 'Nada marcado como cortado. Marque a rodada (aqui ou no documento de corte), a barra, o rolo ou a faixa assim que forem cortados: daí em diante o replanejamento muda só o que falta cortar.';
    return `<h2>O que já foi cortado</h2>
      <div class="nota">${nota}</div>
      <div class="kpis">${cx.kpi('Cortado', c.tem ? `${c.barras.cortadas + c.faixas.cortadas}<small> item(ns)</small>` : '—', totais)}${cx.kpi('Peças a refazer', (c.refazer || []).length, (c.refazer || []).some((x) => !x.planejada) ? 'esperando o replanejamento' : 'nenhuma esperando')}</div>
      ${conflitos}
      ${rodadas.length ? `<table><thead><tr><th style="width:84px">Rodada</th><th>Libera</th><th class="n">Perfis</th><th class="n">Tecido</th><th class="no-print" style="width:200px"></th></tr></thead><tbody>${linhas}</tbody></table>` : ''}
      ${refazer}
      ${c.replanejar ? '<div class="nt atencao no-print"><span class="sinal">REPLANEJAR</span><div>Há peça a refazer sem lugar no plano (ou marca que não confere com o plano emitido): clique em <b>Replanejar o que falta</b>, confira e emita.</div></div>' : ''}
      <div class="no-print" style="margin:6px 0 10px">${botao}</div>`;
  }

  /** "só o que falta cortar": a tela e a impressão do documento de corte sem o que já foi cortado (o resto fica igual) */
  const soFalta = () => !!(cx && cx.estado.soFalta && d().cortado && d().cortado.tem);
  function chaveSoFalta(etapa) {
    const c = d().cortado;
    if (!c || !c.tem) return '';
    const n = etapa === 'perfis' ? c.barras.cortadas : c.faixas.cortadas;
    if (!n) return '';
    return `<div class="no-print so-falta">${soFalta()
      ? `Mostrando <b>só o que falta cortar</b> — ${n} ${etapa === 'perfis' ? 'barra(s)' : 'faixa(s)'} já cortada(s) fora da tela e da impressão.`
      : `O que já foi cortado sai com o carimbo <b>CORTADA</b> (${n} ${etapa === 'perfis' ? 'barra(s)' : 'faixa(s)'}).`} ${mini('ct-so-falta', soFalta() ? 'mostrar o documento inteiro' : 'mostrar e imprimir só o que falta cortar')}</div>`;
  }
  /** as barras a mostrar (com "só o que falta", sem as cortadas) e a linha que diz o que saiu */
  function barrasVisiveis(barras) {
    if (!soFalta()) return { barras, nota: '' };
    const fora = barras.filter((b) => b.cortada);
    const nums = fora.map((b) => b.n);
    return { barras: barras.filter((b) => !b.cortada), nota: fora.length ? `<div class="nota cortado-fora">Barra(s) ${esc(nums.join(', '))}: já cortada(s) — fora desta impressão.</div>` : '' };
  }
  /** os rolos a mostrar (o rolo cortado inteiro sai; o cortado em parte mostra só as faixas que faltam) */
  function rolosVisiveis(rolos) {
    if (!soFalta()) return { rolos, nota: '' };
    const inteiros = rolos.filter((r) => r.cortado === 'rolo');
    const out = rolos.filter((r) => r.cortado !== 'rolo').map((r) => (r.cortado === 'parte' ? { ...r, faixas: (r.faixas || []).filter((f) => !f.cortada) } : r)).filter((r) => (r.faixas || []).length);
    const faixasFora = rolos.filter((r) => r.cortado === 'parte').reduce((n, r) => n + (r.faixas || []).filter((f) => f.cortada).length, 0);
    const partes = [];
    if (inteiros.length) partes.push(`rolo(s) ${esc(inteiros.map((r) => r.n).join(', '))} cortado(s) inteiro(s)`);
    if (faixasFora) partes.push(`${faixasFora} faixa(s) já cortada(s) de rolos em andamento`);
    return { rolos: out, nota: partes.length ? `<div class="nota cortado-fora">${partes.join(' · ')} — fora desta impressão.</div>` : '' };
  }

  /** o motivo padrão da reemissão quando há o que já foi cortado */
  function motivoPadrao() {
    const c = d().cortado;
    if (!c || !c.tem) return '';
    const partes = [];
    if (c.barras.cortadas) partes.push(`${c.barras.cortadas} barra(s)`);
    if (c.rolos.cortados) partes.push(`${c.rolos.cortados} rolo(s)`);
    else if (c.faixas.cortadas) partes.push(`${c.faixas.cortadas} faixa(s)`);
    const ref = (c.refazer || []).length;
    return `Replanejamento do que falta cortar (mantidos: ${partes.join(', ') || 'o cortado'}${ref ? `; ${ref} peça(s) a refazer` : ''})`;
  }

  function ligar(ctx) {
    cx = ctx;
    const A = ctx.ACOES;
    const el2 = (el, k) => el.getAttribute(k);
    A['ct-so-falta'] = () => { cx.estado.soFalta = !cx.estado.soFalta; cx.render(); };
    A['ct-rodada'] = (el) => {
      const rodada = Number(el2(el, 'data-rodada')); const etapa = el2(el, 'data-etapa') || null;
      if (!window.confirm(`Marcar a RODADA como cortada${etapa ? ` (${etapa === 'perfis' ? 'os perfis' : 'o tecido'})` : ' (os perfis e o tecido)'}?\n\nO que está nela fica IGUAL em todo replanejamento.`)) return;
      enviar({ acao: 'marcar', rodada, ...(etapa ? { etapa } : {}) }, 'Rodada marcada como cortada.');
    };
    A['ct-rodada-desmarcar'] = (el) => {
      const rodada = Number(el2(el, 'data-rodada')); const etapa = el2(el, 'data-etapa') || null;
      if (!window.confirm('Desmarcar a rodada? O que está nela volta a poder mudar no próximo replanejamento.')) return;
      enviar({ acao: 'desmarcar', rodada, ...(etapa ? { etapa } : {}) }, 'Rodada desmarcada.');
    };
    A['ct-barra'] = (el) => enviar({ acao: 'marcar', barras: [{ perfil: el2(el, 'data-perfil'), n: Number(el2(el, 'data-n')) }] }, `Barra ${el2(el, 'data-n')} de «${el2(el, 'data-perfil')}» marcada como cortada.`);
    A['ct-barra-desmarcar'] = (el) => enviar({ acao: 'desmarcar', barras: [{ perfil: el2(el, 'data-perfil'), n: Number(el2(el, 'data-n')) }] }, 'Barra desmarcada.');
    A['ct-rolo'] = (el) => enviar({ acao: 'marcar', rolos: [el2(el, 'data-chave')] }, 'Rolo marcado como cortado.');
    A['ct-rolo-desmarcar'] = (el) => { if (window.confirm('Desmarcar o rolo (e as faixas dele)?')) enviar({ acao: 'desmarcar', rolos: [el2(el, 'data-chave')] }, 'Rolo desmarcado.'); };
    A['ct-faixa'] = (el) => enviar({ acao: 'marcar', faixas: [el2(el, 'data-chave')] }, 'Faixa marcada como cortada.');
    A['ct-faixa-desmarcar'] = (el) => enviar({ acao: 'desmarcar', faixas: [el2(el, 'data-chave')] }, 'Faixa desmarcada.');
    A['ct-refazer'] = (el) => {
      const etapa = el2(el, 'data-etapa'); const perfil = el2(el, 'data-perfil');
      const motivo = window.prompt(`REFAZER ${etapa === 'tecido' ? 'a manta desta peça' : `o corte de «${perfil}» desta peça`}?\n\nO corte perdido fica registrado e a peça volta ao plano no próximo replanejamento.\nO que aconteceu? (opcional)`, '');
      if (motivo === null) return;
      enviar({ acao: 'refazer', motivo, pecas: [{ peca_id: Number(el2(el, 'data-peca')), etapa, ...(perfil ? { perfil } : {}) }] }, 'Peça marcada para refazer — clique em "Replanejar o que falta" na Visão geral para ela ganhar lugar no plano.');
    };
    A['ct-refazer-desfazer'] = (el) => {
      const etapa = el2(el, 'data-etapa') || (el2(el, 'data-perfil') ? 'perfis' : 'tecido'); const perfil = el2(el, 'data-perfil');
      enviar({ acao: 'desfazer_refazer', pecas: [{ peca_id: Number(el2(el, 'data-peca')), etapa, ...(perfil ? { perfil } : {}) }] }, 'Marca de refazer retirada.');
    };
    // o plano de agora com o cortado igual e o resto replanejado; o painel do plano mostra o que mudou e emite
    A['ct-replanejar'] = () => cx.comErro(async () => {
      await cx.carregar({ aoVivo: true });
      cx.estado.recadoSinal = 'REPLANEJAMENTO';
      cx.estado.recadoOk = 'Este é o plano de agora: o que já foi cortado ficou igual e o resto foi replanejado. Confira as diferenças e emita a nova versão no quadro "Plano de agora × plano emitido".';
      cx.render();
      window.scrollTo(0, 0);
    });
  }

  window.PCPCortado = { ligar, painel, daBarra, refazerDaBarra, doRolo, daFaixa, daPecaNaFaixa, daRodada, motivoPadrao, chaveSoFalta, barrasVisiveis, rolosVisiveis };
})();
