// ─── PRODUÇÃO: PLANEJADO × CONSUMIDO, PARÂMETROS E CADASTROS (29/11/2026) ────
// Pedido do cliente: *"na produção preciso ter um procedimento muito importante usado em grandes indústrias,
// o que foi planejado X o que foi efetivamente consumido (...) temos que ter o cuidado de que possamos usar em
// diversas situações esses procedimentos, portanto parametrizáveis"*.
//
// Esta página (aba "Planejado × consumido") tem:
//   · o RELATÓRIO do período — todos os pedidos apontados, por etapa, por pedido e por motivo (com CSV);
//   · os PARÂMETROS da produção (admin) — de onde saem os cortes, a sequência do corte, a perda da serra, os
//     setores que contam como corte, as tolerâncias do consumo, as palavras do material de instalação;
//   · os MOTIVOS de desvio (admin).
// E, na aba Estrutura do Produto, a revisão EM MASSA dos materiais: o que é de produção × de instalação e de
// que perfil (material da barra) sai cada corte — sem abrir estrutura por estrutura.
//
// O apontamento em si é feito no pedido (producao.html?pedido=…&doc=consumo). Rotas: /api/pcp/producao/*
// e /api/pcp/estrutura/materiais. Arquivo novo de propósito (regra: arquivo novo > editar o app.js).

let PCD = { rel: null, cfg: null, padrao: null, motivos: null, mat: null, aba: 'relatorio', filtroMat: '', matVisiveis: { comps: [], perfis: [] },
  // o que foi digitado e ainda não salvo (por nome do material / id do motivo) — sobrevive ao redesenho da tabela
  editMat: { comps: new Map(), perfis: new Map() }, editMotivos: new Map(), matHist: [], matEditor: null, matPrevia: null, matHistTudo: false,
  matSeq: 0, matPreviaSeq: 0 };
const pcdNum = (v, casas) => (v == null || v === '' || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas == null ? 2 : casas, maximumFractionDigits: casas == null ? 2 : casas }));
const pcdCasas = (un) => (un === 'm' ? 2 : 0);
const PCD_ETAPA = { tecido: 'Corte do tecido', perfis: 'Corte dos perfis', producao: 'Montagem (componentes)', instalacao: 'Instalação (materiais)' };
const pcdDesvio = (g) => `${g.desvio > 0 ? '+' : (g.desvio < 0 ? '−' : '')}${pcdNum(Math.abs(g.desvio), pcdCasas(g.unidade))}${g.desvio_pct != null ? ` (${g.desvio > 0 ? '+' : (g.desvio < 0 ? '−' : '')}${pcdNum(Math.abs(g.desvio_pct), 1)}%)` : ''}`;
const pcdCorDoDesvio = (g) => (g.desvio > 0 ? 'var(--red)' : (g.desvio < 0 ? 'var(--amber)' : 'var(--green)'));

function pcdAba(qual) { PCD.aba = qual; renderConsumoPagina(); }

async function renderConsumoPagina() {
  const el = document.getElementById('consumo-conteudo');
  if (!el) return;
  const abas = [['relatorio', 'Relatório do período'], ...(ehAdmin() ? [['parametros', 'Parâmetros da produção'], ['motivos', 'Motivos de desvio']] : [])];
  document.getElementById('consumo-abas').innerHTML = abas.map(([k, rot]) => `<button class="btn ${PCD.aba === k ? 'btn-black' : 'btn-outline'}" onclick="pcdAba('${k}')">${rot}</button>`).join('');
  if (!abas.some(([k]) => k === PCD.aba)) PCD.aba = 'relatorio';
  document.getElementById('consumo-filtro').style.display = PCD.aba === 'relatorio' ? '' : 'none';
  el.innerHTML = '<div style="color:var(--text3);font-size:12px;padding:8px 0">Carregando…</div>';
  try {
    if (PCD.aba === 'relatorio') await pcdRelatorio();
    else if (PCD.aba === 'parametros') await pcdParametros();
    else await pcdMotivos();
  } catch (e) {
    el.innerHTML = `<div class="card" style="border-left:4px solid var(--red);font-size:12px">Erro: ${esc(e.message)}</div>`;
  }
}

// ── o RELATÓRIO do período ──────────────────────────────────────────────────
function pcdQuery() {
  const qs = new URLSearchParams();
  const de = document.getElementById('consumo-de').value; const ate = document.getElementById('consumo-ate').value;
  if (de) qs.set('de', de);
  if (ate) qs.set('ate', ate);
  return qs.toString();
}
function pcdCsv() { window.location.href = '../api/pcp/producao/consumo/relatorio?' + pcdQuery() + (pcdQuery() ? '&' : '') + 'formato=csv'; }
async function pcdRelatorio() {
  const el = document.getElementById('consumo-conteudo');
  const r = await api('pcp/producao/consumo/relatorio?' + pcdQuery());
  PCD.rel = r;
  if (!r.lancamentos) {
    el.innerHTML = `<div class="card" style="font-size:12px">Nenhum consumo apontado ${r.de || r.ate ? 'neste período' : 'ainda'}.<br><span style="color:var(--text3)">O apontamento é feito no pedido: fila → pedido → <b>Lote de produção</b> → aba <b>Planejado × consumido</b>. Lá o “planejado” é o plano emitido do pedido (rolo a rolo, perfil a perfil, componente a componente).</span></div>`;
    return;
  }
  const linhaGrupo = (g, primeira) => `<tr>${primeira}<td>${esc(PCD_ETAPA[g.etapa] || g.etapa)}</td><td style="text-align:right">${g.linhas}</td>
    <td style="text-align:right">${pcdNum(g.planejado, pcdCasas(g.unidade))} ${esc(g.unidade)}</td><td style="text-align:right;font-weight:700">${pcdNum(g.consumido, pcdCasas(g.unidade))} ${esc(g.unidade)}</td>
    <td style="text-align:right;font-weight:700;color:${pcdCorDoDesvio(g)}">${pcdDesvio(g)}</td><td style="text-align:right">${g.sobra ? `${pcdNum(g.sobra, pcdCasas(g.unidade))} ${esc(g.unidade === 'barra' ? 'cm' : g.unidade)}` : '—'}</td></tr>`;
  const cab = (primeira) => `<thead><tr>${primeira}<th>Etapa</th><th style="text-align:right">Lançamentos</th><th style="text-align:right">Planejado</th><th style="text-align:right">Consumido</th><th style="text-align:right" title="consumido − planejado">Desvio</th><th style="text-align:right">Sobra que voltou</th></tr></thead>`;
  const tecido = r.por_etapa.find((g) => g.etapa === 'tecido' && g.unidade === 'm');
  const perfis = r.por_etapa.find((g) => g.etapa === 'perfis');
  const comMotivo = r.por_motivo.reduce((n, g) => n + g.linhas, 0);
  el.innerHTML = `
    <div class="metrics">
      <div class="metric"><div class="metric-label">Pedidos apontados</div><div class="metric-value">${r.pedidos}</div><div class="metric-sub">${r.lancamentos} lançamento(s)</div></div>
      <div class="metric ${tecido && tecido.desvio > 0 ? 'danger' : 'ok'}"><div class="metric-label">Tecido</div><div class="metric-value">${tecido ? pcdDesvio(tecido).split(' ')[0] + ' m' : '—'}</div><div class="metric-sub">${tecido ? `${pcdNum(tecido.consumido)} m consumidos de ${pcdNum(tecido.planejado)} m planejados${tecido.desvio_pct != null ? ` · ${pcdNum(Math.abs(tecido.desvio_pct), 1)}%` : ''}` : 'nenhum rolo apontado'}</div></div>
      <div class="metric ${perfis && perfis.desvio > 0 ? 'danger' : 'ok'}"><div class="metric-label">Perfis</div><div class="metric-value">${perfis ? pcdDesvio(perfis).split(' ')[0] + ' barra(s)' : '—'}</div><div class="metric-sub">${perfis ? `${pcdNum(perfis.consumido, 0)} de ${pcdNum(perfis.planejado, 0)} barra(s) planejada(s)` : 'nenhum perfil apontado'}</div></div>
      <div class="metric"><div class="metric-label">Desvios com motivo</div><div class="metric-value">${comMotivo}</div><div class="metric-sub">${r.por_motivo.length} motivo(s) diferentes</div></div>
    </div>
    <div class="card"><h3 style="font-size:13px;margin-bottom:8px">Por etapa</h3><table>${cab('')}<tbody>${r.por_etapa.map((g) => linhaGrupo(g, '')).join('')}</tbody></table>
      <div style="font-size:10px;color:var(--text3);margin-top:6px">Planejado = o plano EMITIDO de cada pedido (só as linhas já apontadas entram na conta). Desvio positivo = gastou mais que o plano.</div></div>
    ${r.por_motivo.length ? `<div class="card"><h3 style="font-size:13px;margin-bottom:8px">Por motivo do desvio</h3><table>${cab('<th>Motivo</th>')}<tbody>${r.por_motivo.map((g) => linhaGrupo(g, `<td><b>${esc(g.motivo)}</b></td>`)).join('')}</tbody></table></div>` : ''}
    <div class="card"><h3 style="font-size:13px;margin-bottom:8px">Por pedido</h3><table>${cab('<th>Pedido</th>')}<tbody>${r.por_pedido.map((g) => linhaGrupo(g, `<td><a href="producao.html?pedido=${encodeURIComponent(g.pedido)}&doc=consumo" target="_blank" rel="noopener"><b>${esc(g.pedido)}</b></a></td>`)).join('')}</tbody></table></div>
    <div class="card"><h3 style="font-size:13px;margin-bottom:8px">Lançamentos (${r.linhas.length})</h3>
      <table><thead><tr><th>Pedido</th><th>Etapa</th><th>Material</th><th style="text-align:right">Planejado</th><th style="text-align:right">Consumido</th><th style="text-align:right">Desvio</th><th>Motivo · observação</th><th>Lançado por</th></tr></thead>
      <tbody>${r.linhas.slice(0, 500).map((l) => { const dv = l.planejado != null ? Math.round((l.consumido - l.planejado) * 1000) / 1000 : null; return `<tr><td>${esc(l.pedido)}</td><td>${esc(PCD_ETAPA[l.etapa] || l.etapa)}</td><td>${esc(l.descricao)}</td>
        <td style="text-align:right">${l.planejado != null ? pcdNum(l.planejado, pcdCasas(l.unidade)) : '—'} ${esc(l.unidade)}</td><td style="text-align:right;font-weight:700">${pcdNum(l.consumido, pcdCasas(l.unidade))} ${esc(l.unidade)}</td>
        <td style="text-align:right;color:${dv > 0 ? 'var(--red)' : (dv < 0 ? 'var(--amber)' : 'var(--text3)')}">${dv == null || dv === 0 ? '—' : `${dv > 0 ? '+' : '−'}${pcdNum(Math.abs(dv), pcdCasas(l.unidade))}`}</td>
        <td style="font-size:11px">${esc([l.motivo, l.obs].filter(Boolean).join(' · '))}</td><td style="font-size:11px;color:var(--text3)">${esc(l.por || '')}<br>${esc(l.quando || '')}</td></tr>`; }).join('')}</tbody></table>
      ${r.linhas.length > 500 ? `<div style="font-size:11px;color:var(--text3);margin-top:6px">Mostrando os 500 primeiros — o CSV traz todos os ${r.linhas.length}.</div>` : ''}</div>`;
}

// ── os PARÂMETROS da produção (admin) ───────────────────────────────────────
async function pcdParametros() {
  const el = document.getElementById('consumo-conteudo');
  const r = await api('pcp/producao/cfg');
  PCD.cfg = r.cfg; PCD.padrao = r.padrao;
  const c = r.cfg; const k = c.consumo;
  // MARGENS DE PRODUÇÃO: o dono é o Motor de cálculo (Núcleo de Produtos) — aqui só se LEEM, para ficar tudo à vista
  const fn = r.folgas_nucleo || null;
  const brn = (v, casas = 1) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas }));
  const linhaM = (rot, valor, obs, ondeQuando) => `<tr><td style="padding:4px 10px 4px 0">${rot}${ondeQuando ? `<div style="font-size:10px;color:var(--text3)">${ondeQuando}</div>` : ''}</td><td style="padding:4px 10px;text-align:right;font-weight:700;white-space:nowrap">${valor}</td><td style="padding:4px 0;font-size:11px;color:var(--text3)">${obs}</td></tr>`;
  const semValor = (v) => !(Number(v) > 0);
  // o número de cada margem do tecido é o MESMO da tela do Motor de cálculo e do documento "Corte do tecido"
  const nM = (n) => `<b style="display:inline-block;min-width:16px;text-align:center;border-radius:8px;background:#C6B784;color:#1D1D1B;font-size:10px;margin-right:4px">${n}</b>`;
  const largNaoSabe = fn && fn.esquadro_largura_lisa_cm == null && fn.esquadro_largura_sheer_cm == null;
  const cartaoMargens = fn ? `<div class="card" id="pc-margens"><h3 style="font-size:13px;margin-bottom:4px">Margens de produção <span style="font-weight:500;color:var(--text3)">— cadastradas no Motor de cálculo</span></h3>
      <div style="font-size:11px;color:var(--text3);margin-bottom:8px">As folgas e perdas do corte ficam <b>num lugar só</b>: no Motor de cálculo (Núcleo de Produtos) → <b>Regras gerais → Margens de produção</b>. O plano de corte, a compra e o planejado × consumido usam estes números. Cada uma diz <b>onde</b> é descontada (largura × altura) e <b>quando</b> (por rolo, por faixa, por peça). Mudou lá? O plano já emitido não muda sozinho: confira “com o plano de agora” e reemita.</div>
      <table style="border-collapse:collapse;font-size:12px;width:100%;max-width:760px">
        <tr><th colspan="3" style="text-align:left;font-size:10px;letter-spacing:.06em;color:var(--text3);padding:2px 0">PERFIS (BARRAS)</th></tr>
        ${linhaM('Barra padrão', `${brn(fn.barra_padrao_m, 2)} m`, 'cada perfil pode ter a sua (campo “Barra (m)” do corte, na Estrutura do Produto)')}
        ${linhaM('Ponta da barra que não se aproveita', `${brn(fn.barra_ponta_cm)} cm`, semValor(fn.barra_ponta_cm) ? '<b style="color:var(--amber)">sem margem: o plano conta a barra inteira</b>' : `a barra padrão tem ${brn(Number(fn.barra_padrao_m) - Number(fn.barra_ponta_cm) / 100, 3)} m úteis`, 'no comprimento da barra · uma vez por barra')}
        ${linhaM('Espessura da serra', `${brn(fn.serra_mm)} mm`, semValor(fn.serra_mm) ? 'sem perda de serra na conta' : 'gasta a cada corte', 'no comprimento da barra · em cada corte')}
        <tr><th colspan="3" style="text-align:left;font-size:10px;letter-spacing:.06em;color:var(--text3);padding:8px 0 2px">TECIDO (ROLOS)</th></tr>
        ${linhaM('Metros por rolo — padrão', `${brn(fn.rolo_padrao_m, 2)} m`, 'vale para a largura sem o “m por rolo” no cadastro de tecidos')}
        ${linhaM(`${nM(1)}Ponta do rolo que não se aproveita`, `${brn(fn.rolo_ponta_cm)} cm`, semValor(fn.rolo_ponta_cm) ? '<b style="color:var(--amber)">sem margem: o plano enche o rolo até o fim</b>' : 'o plano enche cada rolo só até o rolo menos a ponta', 'no COMPRIMENTO do rolo · uma vez por ROLO')}
        ${linhaM(`${nM(2)}Esquadro da largura do rolo`, largNaoSabe ? '—' : `lisos ${brn(fn.esquadro_largura_lisa_cm)} cm · sheer ${brn(fn.esquadro_largura_sheer_cm)} cm`, largNaoSabe ? '<b style="color:var(--amber)">o Motor de cálculo no ar ainda não tem esta margem (Núcleo anterior à v14.105)</b>' : (semValor(fn.esquadro_largura_lisa_cm) && semValor(fn.esquadro_largura_sheer_cm) ? '<b style="color:var(--amber)">sem margem: o plano usa a largura inteira do rolo</b>' : 'a largura útil do rolo é a largura menos este valor (as duas laterais somadas)'), 'na LARGURA do rolo, as duas laterais · uma vez por ROLO')}
        ${linhaM(`${nM(3)}Corte entre mantas`, `${brn(fn.faixa_esquadro_cm)} cm`, semValor(fn.faixa_esquadro_cm) ? '<b style="color:var(--amber)">sem margem entre as faixas</b>' : 'entra no “puxar do rolo” de cada faixa', 'na ALTURA · em cada FAIXA puxada')}
        ${linhaM(`${nM(4)}Tecido com faixas (sheer) — para bater as faixas`, `${brn(fn.sheer_faixas_cm)} cm`, semValor(fn.sheer_faixas_cm) ? 'sem perda para bater as faixas' : 'a mais em cada faixa de tecido sheer', 'na ALTURA · em cada FAIXA · só sheer')}
        ${linhaM(`${nM(5)}Folga da LARGURA do tecido`, `lisas ${brn(fn.largura_lisa_cm)} cm · sheer ${brn(fn.largura_sheer_cm)} cm`, 'o que cada peça reserva na largura do rolo — já está na medida de corte', 'na LARGURA · em cada PEÇA')}
        ${linhaM(`${nM(6)}Folga da ALTURA do tecido, por tubo`, Object.entries(fn.altura_por_tubo_cm || {}).map(([d, v]) => `${d} mm: ${brn(v)}`).join(' · ') || '—', 'cm somados à altura da peça (sheer: 2 × altura + folga) — esta entra no preço', 'na ALTURA · em cada PEÇA')}
      </table></div>`
    : `<div class="card" id="pc-margens"><h3 style="font-size:13px;margin-bottom:4px">Margens de produção</h3><div style="font-size:11px;color:var(--amber)">Não consegui ler as margens de produção no Motor de cálculo (Núcleo de Produtos fora do ar, ou anterior à v14.104). Elas se cadastram lá, em <b>Regras gerais → Margens de produção</b>.</div></div>`;
  const campo = (id, rot, valor, dica, extra) => `<div class="form-group"><label>${rot}</label><input type="text" id="${id}" value="${esc(String(valor).replace('.', ','))}" ${extra || ''} style="max-width:140px"><div style="font-size:10px;color:var(--text3);margin-top:2px">${dica}</div></div>`;
  // ETIQUETAS: em que ordem saem — a do documento do lote que cada setor segue (29/11/2026)
  const et = c.etiquetas || { sequencia: 'plano', setores: {} };
  const seqs = r.sequencias || [];
  const nomeSeq = (tipo) => { const o = seqs.find((x) => x.tipo === tipo); return o ? `${o.nome} — ${o.como}` : tipo; };
  const cartaoEtiquetas = `<div class="card" id="pc-etiquetas"><h3 style="font-size:13px;margin-bottom:4px">Etiquetas — a sequência de impressão</h3>
      <div style="font-size:11px;color:var(--text3);margin-bottom:8px">As etiquetas de cada setor saem <b>na mesma ordem das linhas do documento que o setor segue</b> no lote de produção — a bancada pega a próxima etiqueta da pilha a cada peça, sem procurar. Na aba <b>Etiquetas</b> dá para trocar a sequência só de uma impressão.</div>
      <div class="form-group" style="max-width:640px"><label>Ordem das etiquetas</label>
        <select id="pc-etq-ordem"><option value="plano" ${et.sequencia !== 'pedido' ? 'selected' : ''}>Na sequência do plano de produção — o documento de cada setor</option><option value="pedido" ${et.sequencia === 'pedido' ? 'selected' : ''}>Na ordem dos itens do pedido (como era antes)</option></select></div>
      <table style="border-collapse:collapse;font-size:12px;width:100%;max-width:760px">
        <thead><tr><th style="text-align:left;padding:4px 10px 4px 0">Setor</th><th style="text-align:left;padding:4px 0">O documento que as etiquetas do setor seguem</th></tr></thead>
        <tbody>${(r.etiquetas_setores || []).map((x) => `<tr><td style="padding:4px 10px 4px 0;font-weight:700">${esc(x.nome)}</td>
          <td style="padding:4px 0"><select class="pc-etq-setor" data-setor="${x.id}" style="font-size:12px;max-width:440px">
            <option value="" ${!x.escolhido ? 'selected' : ''}>Automático: ${esc(nomeSeq(x.automatico))}</option>
            ${seqs.map((o) => `<option value="${esc(o.tipo)}" ${x.escolhido === o.tipo ? 'selected' : ''}>${esc(o.nome)} — ${esc(o.como)}</option>`).join('')}
          </select></td></tr>`).join('') || '<tr><td colspan="2" style="color:var(--text3)">Cadastre os setores primeiro.</td></tr>'}</tbody>
      </table>
      <div style="font-size:10px;color:var(--text3);margin-top:6px"><b>Automático</b>: setor de corte → corte do tecido (é onde a etiqueta é colada); setor com “perfil”, “alumínio” ou “serra” no nome → corte dos perfis; os demais → montagem (parte → cômodo → peça). No corte dos perfis a peça entra na primeira barra em que aparece. Pedido sem plano de produção: a ordem dos itens, com aviso.</div></div>`;
  const marcados = new Set((c.setores_de_corte || []).map(Number));
  // o que cada setor corta (pelo nome), os setores de corte em vigor e a situação dos roteiros — vêm do servidor
  const oQue = new Map((r.setores_o_que || []).map((x) => [Number(x.id), x.corta]));
  const NOME_DO_CORTE = { tecido: 'o tecido', perfis: 'os perfis', tudo: 'o que a peça levar' };
  const emVigor = (r.corte && r.corte.setores) || [];
  const rot = r.roteiros || { estruturas: 0, com_roteiro: 0, linhas: [] };
  const NOME_DA_LINHA = { cortina: 'Cortina de tecido', fixa: 'Cortina fixa', celular: 'Celular', vertical: 'Vertical', toldo: 'Toldo / por m²' };
  const cartaoLinhas = `<div class="card" id="pc-linhas"><h3 style="font-size:13px;margin-bottom:4px">Peças sem Estrutura do Produto (pelo Núcleo) — o caminho de cada linha</h3>
      <div style="font-size:11px;color:var(--text3);margin-bottom:8px">Estas linhas não têm Estrutura do Produto no PCP: o caminho delas na fábrica é o cadastrado aqui — os setores <b>na ordem</b> em que a peça passa, separados por vírgula. A bipagem <b>recusa</b> a peça em setor fora do caminho; em branco, a peça aceita qualquer setor.</div>
      <table style="border-collapse:collapse;font-size:12px;width:100%;max-width:860px">
        <thead><tr><th style="text-align:left;padding:4px 10px 4px 0;width:140px">Linha</th><th style="text-align:left;padding:4px 10px 4px 0;width:340px">Setores, na ordem</th><th style="text-align:left;padding:4px 0">Situação</th></tr></thead>
        <tbody>${(rot.linhas || []).map((x) => `<tr><td style="padding:4px 10px 4px 0;font-weight:700">${esc(NOME_DA_LINHA[x.linha] || x.linha)}</td>
          <td style="padding:4px 10px 4px 0"><input type="text" class="pc-linha" data-linha="${esc(x.linha)}" data-original="${esc((x.nomes || []).join(', '))}" value="${esc((x.nomes || []).join(', '))}" placeholder="qualquer setor" style="width:100%;font-size:12px"></td>
          <td style="padding:4px 0">${(x.faltam || []).length ? `<b style="color:var(--amber)">ATENÇÃO:</b> ${x.faltam.map((n) => `“${esc(n)}”`).join(', ')} não existe no cadastro de setores — hoje vale só ${x.setores.length ? `<b>${esc(x.setores.join(' → '))}</b>` : 'qualquer setor'}` : (x.setores.length ? esc(x.setores.join(' → ')) : '<span style="color:var(--text3)">sem caminho — aceita qualquer setor</span>')}</td></tr>`).join('')}</tbody>
      </table>
      <div style="font-size:10px;color:var(--text3);margin-top:6px">Setores cadastrados: ${esc(SETORES.map((s) => s.nome).join(' · ')) || '—'}.</div>
      <div style="margin-top:8px"><button class="btn" id="pc-linhas-salvar" onclick="pcdSalvarLinhas()">Salvar os caminhos</button></div></div>`;
  const cartaoCorteEmVigor = emVigor.length ? `<table id="pc-corte-vigor" style="border-collapse:collapse;font-size:12px;margin:2px 0 8px">
        <thead><tr><th style="text-align:left;padding:3px 16px 3px 0">Setor de corte em vigor</th><th style="text-align:left;padding:3px 0">O que ele corta</th></tr></thead>
        <tbody>${emVigor.map((x) => `<tr><td style="padding:3px 16px 3px 0;font-weight:700">${esc(x.nome)}</td><td style="padding:3px 0">${esc(NOME_DO_CORTE[x.corta] || x.corta)}${x.corta === 'tudo' ? ' <span style="color:var(--text3)">(célula de um produto, ou corte geral)</span>' : ''}</td></tr>`).join('')}</tbody></table>` : '';
  const automatico = SETORES.filter((s) => s.ordem_corte).length ? SETORES.filter((s) => s.ordem_corte).map((s) => s.nome) : SETORES.filter((s) => /(^|[^a-z])cort/.test(String(s.nome).toLowerCase())).map((s) => s.nome);
  // 12/12/2026 — OS LIMITES POR PERFIL (decisão do cliente: "um limite de sobra por perfil (...) a sobra mínima de cada um além da
  // porcentagem de perda tolerável"): a lista dos perfis (os materiais de barra das Estruturas, os dos planos emitidos recentes e os
  // que já têm limite), cada um com a sobra mínima própria (vazio = a geral) e o teto da perda (vazio = sem teto). Só as linhas
  // MEXIDAS vão ao servidor (pcdSalvarLimitesPerfis) — o "Salvar parâmetros" geral não mexe nelas.
  const geralCm = k.sobra_minima.perfil_cm;
  const valorBR = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));
  const ORIGEM_DO_PERFIL = { estrutura: '', plano: 'só nos planos emitidos (sem Estrutura do PCP)', parametro: 'limite gravado — o perfil não está mais nas Estruturas nem nos planos recentes' };
  const listaLimites = r.perfis_limites || [];
  const cartaoPerfis = `<div class="card" id="pc-perfis-limites"><h3 style="font-size:13px;margin-bottom:4px">Perfis — sobra mínima e perda tolerável</h3>
      <div style="font-size:11px;color:var(--text3);margin-bottom:8px">Cada perfil pode ter a sua <b>sobra mínima</b> (a sobra a partir dela volta ao estoque; menor é retalho — vazio = a geral, ${esc(valorBR(geralCm))} cm) e a <b>perda tolerável</b>: o teto, em % do comprimento das barras, para a perda do perfil — a ponta da barra, a serra e os retalhos (o que <b>não volta ao estoque</b>). Acima do teto, o plano corta o perfil no <b>encaixe de menor perda</b>: ele deixa a arrumação do plano (casado com o tecido, a ordem para a serra, a mesma sequência dos outros perfis) e o Corte dos perfis diz por quê. As barras já cortadas não mudam. Vale para os planos emitidos daqui em diante; plano já emitido não muda sozinho.</div>
      <table style="border-collapse:collapse;font-size:12px;width:100%;max-width:980px">
        <thead><tr><th style="text-align:left;padding:4px 10px 4px 0">Perfil (material da barra)</th><th style="text-align:right;padding:4px 10px;width:70px">Barra</th><th style="text-align:left;padding:4px 10px;width:120px">Sobra mínima (cm)</th><th style="text-align:left;padding:4px 10px;width:130px">Perda tolerável (%)</th><th style="text-align:left;padding:4px 0">No último plano emitido</th></tr></thead>
        <tbody>${listaLimites.map((x) => {
          const l = x.limite || {}; const s = valorBR(l.sobra_minima_cm); const t = valorBR(l.perda_max_pct);
          const u = x.ultimo_plano;
          const origem = x.origem === 'estrutura' ? `${x.estruturas} Estrutura${x.estruturas === 1 ? '' : 's'}${(x.barras_m || []).length > 1 ? ` · barras de ${x.barras_m.map((v) => `${valorBR(v)} m`).join(' e ')}` : ''}` : ORIGEM_DO_PERFIL[x.origem];
          return `<tr data-chave="${esc(x.chave)}" data-nome="${esc(x.material)}"><td style="padding:4px 10px 4px 0"><b>${esc(x.material)}</b><div style="font-size:10px;color:var(--text3)">${esc(origem)}</div></td>
            <td style="padding:4px 10px;text-align:right;white-space:nowrap">${x.barra_m != null ? `${esc(valorBR(x.barra_m))} m` : '—'}</td>
            <td style="padding:4px 10px"><input type="text" class="pc-pl-sobra" inputmode="decimal" data-original="${esc(s)}" value="${esc(s)}" placeholder="${esc(valorBR(geralCm))} (geral)" style="width:100%;font-size:12px" autocomplete="off"></td>
            <td style="padding:4px 10px"><input type="text" class="pc-pl-teto" inputmode="decimal" data-original="${esc(t)}" value="${esc(t)}" placeholder="sem teto" style="width:100%;font-size:12px" autocomplete="off"></td>
            <td style="padding:4px 0;font-size:11px">${u ? `perda <b>${esc(valorBR(u.perda_pct))}%</b> (${esc(valorBR(u.perda_m))} m em ${u.barras} barra(s))<div style="font-size:10px;color:var(--text3)">${esc(u.pedido || '')}${u.versao != null ? ` · versão ${u.versao}` : ''}${u.menor_perda ? ' · saiu no encaixe de menor perda' : ''}</div>` : '<span style="color:var(--text3)">nenhum plano emitido com este perfil</span>'}</td></tr>`;
        }).join('') || '<tr><td colspan="5" style="color:var(--text3);padding:6px 0">Nenhum perfil nas Estruturas do Produto nem nos planos emitidos.</td></tr>'}</tbody>
      </table>
      <div style="font-size:10px;color:var(--text3);margin-top:6px">A perda do último plano é a do plano emitido mais novo em que o perfil aparece (a mesma conta do papel: barras × barra − o cortado − as sobras que voltam ao estoque). Os dois campos vazios = o perfil sem limite próprio.</div>
      <div style="margin-top:8px"><button class="btn" id="pc-perfis-salvar" onclick="pcdSalvarLimitesPerfis()">Salvar os limites dos perfis</button></div></div>`;
  el.innerHTML = `
    ${cartaoMargens}
    <div class="card"><h3 style="font-size:13px;margin-bottom:4px">Cortes</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 24px">
        <div class="form-group"><label>De onde saem as medidas de corte dos perfis</label>
          <select id="pc-fonte"><option value="estrutura" ${c.fonte_cortes === 'estrutura' ? 'selected' : ''}>Estrutura do Produto (PCP) — conferida com o Núcleo</option><option value="nucleo" ${c.fonte_cortes === 'nucleo' ? 'selected' : ''}>Plano de corte do Núcleo de Produtos</option></select>
          <div style="font-size:10px;color:var(--text3);margin-top:2px">Vale quando a peça tem as duas fontes. A outra confere: toda diferença aparece na Visão geral do pedido. O corte do TECIDO é sempre o do plano de consumo do Núcleo.</div></div>
        <div class="form-group"><label>Sequência do corte no pedido por partes</label>
          <select id="pc-sequencia"><option value="partes" ${c.sequencia_de_corte === 'partes' ? 'selected' : ''}>Por rodadas de parte — fecha cada parte o quanto antes</option><option value="pedido" ${c.sequencia_de_corte === 'pedido' ? 'selected' : ''}>Pedido inteiro — uma largura de rolo / um perfil por vez</option></select>
          <div style="font-size:10px;color:var(--text3);margin-top:2px">O consumo é o MESMO; muda a ordem. Cada pedido pode ter a sua (Lote de produção → Visão geral).</div></div>
        ${campo('pc-tol-cm', 'Diferença tolerada na conferência (cm)', c.tolerancia_cm, 'Até este valor, a medida do PCP e a do Núcleo contam como iguais.')}
        <div class="form-group"><label style="display:flex;gap:8px;align-items:center;text-transform:none"><input type="checkbox" id="pc-cor" ${c.barras_por_cor ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--red)"> Cada cor de perfil tem as suas barras</label>
          <div style="font-size:10px;color:var(--text3);margin-top:2px">Pedido com perfil branco e preto: os cortes não dividem a mesma barra.</div></div>
        <div class="form-group"><label>Perfis SEM COR (não são separados por cor)</label>
          <input type="text" id="pc-sem-cor" value="${esc((c.barras_sem_cor_palavras || []).join(', '))}" placeholder="natural">
          <div style="font-size:10px;color:var(--text3);margin-top:2px">Palavras do nome do perfil, separadas por vírgula. Ex.: “natural” — o “Tubo 32mm Natural” serve à peça branca e à preta, numa fila de barras só.</div></div>
        <div class="form-group"><label style="display:flex;gap:8px;align-items:center;text-transform:none"><input type="checkbox" id="pc-mesma-seq" ${c.perfis_mesma_sequencia !== false ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--red)"> Os cortes da mesma peça na MESMA SEQUÊNCIA em todos os perfis</label>
          <div style="font-size:10px;color:var(--text3);margin-top:2px">O perfil que dá a sequência fica com o melhor encaixe; os outros seguem a ordem das peças dele, rodada por rodada — a peça da 1ª barra do bandô sai também nas primeiras barras do tubo, da base e do rolete, e a montagem casa os cortes. Custa algumas barras a mais (o Corte dos perfis diz quantas). Desmarcado: cada perfil no seu melhor encaixe, cada um na sua ordem.</div></div>
        <div class="form-group"><label>Perfis que dão a sequência</label>
          <input id="pc-guia" list="pc-guia-lista" value="${esc(c.perfil_guia || '')}" placeholder="Automático — o perfil que custa menos barras a mais"><datalist id="pc-guia-lista">${(r.materiais_de_barra || []).map((m) => `<option value="${esc(m.material)}">${m.estruturas} Estrutura${m.estruturas === 1 ? '' : 's'}</option>`).join('')}</datalist>
          <div style="font-size:10px;color:var(--text3);margin-top:2px">Em ordem de prioridade, separados por vírgula. Ex.: “Bandô Vision, Trilho Plus, Tubo” — cada peça segue o perfil de CIMA que ela tem (o bandô; sem ele, o trilho plus) e, sem nenhum dos dois, a ordem do tubo (“Tubo” vale para Tubo 32mm, 40mm…, não para o rolete). Os demais perfis seguem essa ordem. O automático testa cada perfil do pedido como guia e fica com o que custa menos barras a mais; o pedido que não tem o perfil escolhido também usa o automático.</div></div>
      </div></div>
    <div class="card" id="pc-corte"><h3 style="font-size:13px;margin-bottom:4px">Setores que contam como CORTE</h3>
      <div style="font-size:11px;color:var(--text3);margin-bottom:8px">A montagem de uma parte só fica <b>liberada</b> quando o <b>tecido</b> e os <b>perfis</b> de todas as peças dela foram cortados — etapa concluída na bipagem nestes setores. Sem nenhum marcado vale o automático: ${automatico.length ? `<b>${esc(automatico.join(', '))}</b>` : '<b style="color:var(--amber)">nenhum setor identificado — marque abaixo</b>'}.</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">${SETORES.map((s) => `<label style="display:flex;align-items:center;gap:5px;font-size:12px;border:1px solid var(--border);border-radius:6px;padding:5px 9px;cursor:pointer"><input type="checkbox" class="pc-setor" value="${s.id}" ${marcados.has(Number(s.id)) ? 'checked' : ''} style="accent-color:var(--red)"> ${esc(s.nome)}</label>`).join('') || '<span style="font-size:11px;color:var(--text3)">Cadastre os setores primeiro.</span>'}</div>
      ${cartaoCorteEmVigor}
      <div style="font-size:11px;color:var(--text3)">O <b>nome</b> do setor diz o que ele corta: “tecido” ou “tela” → o tecido; “perfil”, “alumínio”, “serra” ou “barra” → os perfis; qualquer outro nome → o que a peça levar.</div>
      <div id="pc-corte-roteiro" style="font-size:11px;color:var(--text3);margin-top:6px"><b>Roteiro:</b> ${rot.com_roteiro} de ${rot.estruturas} Estrutura(s) do Produto com o roteiro cadastrado. <b>Com</b> o roteiro, a peça precisa de <b>todos</b> os setores de corte do roteiro dela que cortam algo que ela tem. <b>Sem</b> roteiro, basta <b>um</b> setor de corte para o tecido e <b>um</b> para os perfis — a peça de rolô não passa pela célula de outro produto. A peça que não tem perfil para cortar (troca de tela, cortina) não espera o corte de perfil.</div></div>
    ${cartaoLinhas}
    ${cartaoEtiquetas}
    <div class="card"><h3 style="font-size:13px;margin-bottom:4px">Produção × instalação</h3>
      <div class="form-group"><label>Palavras que marcam um componente como de INSTALAÇÃO quando o cadastro não diz</label>
        <input type="text" id="pc-palavras" value="${esc((c.instalacao_palavras || []).join(', '))}" placeholder="garra, parafuso, bucha">
        <div style="font-size:10px;color:var(--text3);margin-top:2px">Separadas por vírgula. É só o padrão: o que vale é o <b>destino</b> de cada componente na Estrutura do Produto (ou na revisão em massa, na aba Estrutura do Produto). O material de instalação não desce para a produção: só é separado quando o pedido — ou a parte — sai para instalar.</div></div></div>
    <div class="card"><h3 style="font-size:13px;margin-bottom:4px">Planejado × consumido</h3>
      <div class="form-group" style="max-width:640px"><label>Nível do quadro</label>
        <select id="pc-nivel"><option value="pedido" ${k.nivel !== 'detalhado' ? 'selected' : ''}>Resumido — por pedido (uma linha por material)</option><option value="detalhado" ${k.nivel === 'detalhado' ? 'selected' : ''}>Detalhado — rolo a rolo e parte a parte</option></select>
        <div style="font-size:10px;color:var(--text3);margin-top:2px"><b>Resumido</b>: o tecido por coleção, cor e largura do rolo; o perfil por perfil; o componente no pedido inteiro. O PCP lança o que a produção informar — em geral, só o que passou do planejado. <b>Detalhado</b>: uma linha por rolo e por parte, com o “REAL” em cada rolo do documento de corte.</div></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px 24px">
        ${campo('pc-tol-tecido', 'Tolerância do tecido (%)', k.tolerancia_pct.tecido, 'Desvio além disso pede o motivo.')}
        ${campo('pc-tol-perfil', 'Tolerância dos perfis (%)', k.tolerancia_pct.perfil, 'Em barras inteiras.')}
        ${campo('pc-tol-comp', 'Tolerância dos componentes (%)', k.tolerancia_pct.componente, '0 = qualquer diferença pede o motivo.')}
        ${campo('pc-sobra-tecido', 'Sobra mínima de tecido (m)', k.sobra_minima.tecido_m, 'Menor que isso não volta ao estoque: é perda.')}
        ${campo('pc-sobra-perfil', 'Sobra mínima de perfil (cm)', k.sobra_minima.perfil_cm, 'Ponta de barra que vale guardar.')}
        <div class="form-group"><label style="display:flex;gap:8px;align-items:center;text-transform:none"><input type="checkbox" id="pc-sem-retalho" ${c.perfis_evita_retalho !== false ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--red)"> O plano de corte dos perfis EVITA RETALHO</label>
          <div style="font-size:11px;color:var(--text3)">Sem barra a mais, os cortes são arrumados para que cada sobra seja quase zero ou de pelo menos a sobra mínima de perfil (volta ao estoque) — também nos perfis que seguem a sequência. Desmarcado = o encaixe de sempre.</div></div>
        <div class="form-group"><label style="display:flex;gap:8px;align-items:center;text-transform:none"><input type="checkbox" id="pc-casados" ${c.perfis_casados_com_tecido !== false ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--red)"> PERFIS CASADOS COM O TECIDO: o corte dos perfis segue os rolos</label>
          <div style="font-size:11px;color:var(--text3)">As barras saem na ordem do corte do tecido, rolo a rolo: cortadas as barras de um rolo, as peças dele têm todos os perfis e a montagem pode começar (as peças com o tecido já cortado vêm primeiro). Ligado, a ordem para a serra não se aplica. Desmarcado = a sequência pelo perfil de cima, como até 11/12.</div></div>
        <div class="form-group"><label for="pc-casados-ordem">A ordem das peças nos perfis casados</label>
          <select id="pc-casados-ordem"><option value="rolo"${c.perfis_casados_ordem !== 'tecido' ? ' selected' : ''}>Por rolo — dentro do rolo, o melhor encaixe do perfil de cima</option><option value="tecido"${c.perfis_casados_ordem === 'tecido' ? ' selected' : ''}>Na ordem EXATA do Corte do tecido — rolo, faixa, peça</option></select>
          <div style="font-size:11px;color:var(--text3)">Na ordem exata, todos os perfis cortam as peças na mesma ordem em que elas saem dos rolos do tecido (a cabeça de cada peça — bandô, trilho plus ou tubo — e os demais perfis dela): a montagem casa o tecido e os perfis na ordem. Pode custar algumas barras a mais; os rolos à frente (abaixo) não valem nela.</div></div>
        ${campo('pc-casados-janela', 'Rolos à frente que podem completar a barra', c.perfis_casados_janela != null ? c.perfis_casados_janela : 3, 'A sobra de uma barra pode levar peças de até tantos rolos à frente (nunca de rolos para trás). 0 = cada rolo só com as peças dele (mais barras).')}
        <div class="form-group"><label style="display:flex;gap:8px;align-items:center;text-transform:none"><input type="checkbox" id="pc-serra" ${c.perfis_serra !== false ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--red)"> ORDEM PARA A SERRA: medidas iguais seguidas</label>
          <div style="font-size:11px;color:var(--text3)">Em cada rodada as peças saem em ordem de medida e todos os perfis cortam nessa ordem (a mesma sequência): o batente da serra muda menos vezes. Custa barras quando as medidas não fecham a barra — vale até o limite abaixo; acima dele ficam as barras de menor consumo, reordenadas para a serra.</div></div>
        ${campo('pc-serra-limite', 'Barras a mais aceitas para juntar as medidas (%)', c.perfis_serra_limite_pct != null ? c.perfis_serra_limite_pct : 10, 'Ex.: 10 = aceita até 10% de barras a mais que o plano de menor consumo. 0 = só quando não custa barra.')}
        <div class="form-group"><label style="display:flex;gap:8px;align-items:center;text-transform:none"><input type="checkbox" id="pc-motivo" ${k.exigir_motivo ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--red)"> Exigir o motivo fora da tolerância</label></div>
      </div></div>
    <div style="display:flex;gap:8px;align-items:center"><button class="btn btn-red" onclick="pcdSalvarParametros()">Salvar parâmetros</button><span style="font-size:11px;color:var(--text3)">Valem para os planos emitidos daqui em diante; plano já emitido não muda sozinho (reemita o pedido). Os <b>caminhos das linhas</b> e os <b>limites dos perfis</b> têm o seu próprio botão de salvar.</span></div>
    ${cartaoPerfis}`;
  // (revisão de 14/12) o que a tela mostra agora = o gravado: o que for digitado depois é "por salvar" (pcdDigitadoFora)
  PCD.paramRender = pcdCamposDosParametros();
}
// (revisão de 14/12) os três botões de salvar dos Parâmetros — os parâmetros gerais, os caminhos das linhas e os limites dos perfis —
// recarregam a tela: o que estava DIGITADO e ainda não salvo nos OUTROS cartões é guardado antes e devolvido depois, marcado "por
// salvar" (antes voltava ao valor gravado, sem aviso). O campo é reconhecido pelo id ou pela classe + perfil/linha/setor.
function pcdChaveDoCampo(el) {
  if (el.id) return `#${el.id}`;
  const tr = el.closest('tr[data-chave]');
  return [el.className, tr ? tr.dataset.chave : '', el.dataset.linha || '', el.dataset.setor || '', el.type === 'checkbox' ? el.value : ''].join('|');
}
function pcdCamposDosParametros() {
  const m = new Map();
  for (const el of document.querySelectorAll('#consumo-conteudo input, #consumo-conteudo select, #consumo-conteudo textarea')) {
    m.set(pcdChaveDoCampo(el), { el, valor: el.type === 'checkbox' ? el.checked : el.value });
  }
  return m;
}
/** o digitado e ainda não salvo FORA do cartão que está sendo salvo (`doCartao(el)` = o campo é desse cartão) */
function pcdDigitadoFora(doCartao) {
  const desenhado = PCD.paramRender || new Map();
  const out = [];
  for (const [chave, { el, valor }] of pcdCamposDosParametros()) {
    if (doCartao(el)) continue;
    const d = desenhado.get(chave);
    if (d && d.valor !== valor) out.push({ chave, valor });
  }
  return out;
}
/** devolve o digitado depois de redesenhar: o campo fica marcado; diz quantos voltaram (e quantos não existem mais na tela) */
function pcdDevolverDigitado(lista) {
  const agora = pcdCamposDosParametros();
  let voltaram = 0;
  for (const { chave, valor } of lista) {
    const c = agora.get(chave);
    if (!c) continue;
    if (c.el.type === 'checkbox') c.el.checked = valor; else c.el.value = valor;
    c.el.style.outline = '2px solid var(--amber)';
    c.el.title = 'Digitado e ainda NÃO salvo — use o botão de salvar deste cartão';
    voltaram += 1;
  }
  return { voltaram, perdidos: lista.length - voltaram };
}
const pcdFraseDoDigitado = (r) => (r.voltaram || r.perdidos
  ? ` ${r.voltaram ? `O que estava digitado em outro cartão (${r.voltaram} campo(s), marcados) continua na tela e AINDA NÃO FOI SALVO.` : ''}${r.perdidos ? ` ${r.perdidos} campo(s) digitado(s) não existem mais na tela.` : ''}`
  : '');
const pcdDoCartaoPerfis = (el) => !!el.closest('#pc-perfis-limites');
const pcdDoCartaoLinhas = (el) => !!el.closest('#pc-linhas');
const pcdDosParametrosGerais = (el) => !pcdDoCartaoPerfis(el) && !pcdDoCartaoLinhas(el);
// 12/12/2026 — os LIMITES POR PERFIL: só vai ao servidor a linha MEXIDA (o valor ≠ o que veio). Os dois campos vazios = o perfil
// sem limite próprio. Número inválido = a tela não manda nada e diz o perfil e o campo (o servidor também recusa com 422).
async function pcdSalvarLimitesPerfis() {
  // (revisão de 14/12) o teto da perda aceita até 2 casas decimais e sai no papel com as casas que tem ("2,55%"); mais que isso a
  // tela recusa (o servidor também, com 422)
  const lido = (el, nome, campo, min, max, casas) => {
    const t = el.value.trim();
    if (t === '') return null;
    const v = Number(t.replace(',', '.'));
    if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${campo} do perfil «${nome}»: informe um número de ${min} a ${max}, ou deixe vazio`);
    if (casas != null && Math.abs(Math.round(v * 10 ** casas) - v * 10 ** casas) > 1e-6) throw new Error(`${campo} do perfil «${nome}»: no máximo ${casas} casas decimais — ex.: 2,5 ou 2,55`);
    return v;
  };
  const perfis = {};
  try {
    for (const tr of document.querySelectorAll('#pc-perfis-limites tr[data-chave]')) {
      const s = tr.querySelector('.pc-pl-sobra'); const t = tr.querySelector('.pc-pl-teto');
      if (s.value.trim() === (s.dataset.original || '').trim() && t.value.trim() === (t.dataset.original || '').trim()) continue;
      const nome = tr.dataset.nome;
      const sobra = lido(s, nome, 'Sobra mínima (cm)', 0, 600);
      const teto = lido(t, nome, 'Perda tolerável (%)', 0, 100, 2);
      perfis[tr.dataset.chave] = sobra == null && teto == null ? null : { nome, sobra_minima_cm: sobra, perda_max_pct: teto };
    }
  } catch (e) { toast(e.message); return; }
  if (!Object.keys(perfis).length) { toast('Nenhum limite de perfil foi alterado.'); return; }
  const botao = document.getElementById('pc-perfis-salvar');
  if (botao) botao.disabled = true;
  const digitado = pcdDigitadoFora(pcdDoCartaoPerfis);
  try {
    await api('pcp/producao/cfg', { method: 'PUT', body: { perfis_limites: perfis } });
    await pcdParametros();
    const r = pcdDevolverDigitado(digitado);
    toast(`Limites dos perfis salvos — valem para os planos emitidos daqui em diante.${pcdFraseDoDigitado(r)}`);
    const card = document.getElementById('pc-perfis-limites');
    if (card) card.scrollIntoView({ block: 'nearest' });
  } catch (e) { toast('Erro ao salvar os limites: ' + e.message); if (botao) botao.disabled = false; }
}
// O caminho das linhas sem Estrutura: só vai ao servidor a linha que foi MEXIDA (texto ≠ o que veio)
async function pcdSalvarLinhas() {
  const linhas = {};
  for (const el of document.querySelectorAll('.pc-linha')) {
    if (el.value.trim() !== (el.dataset.original || '').trim()) linhas[el.dataset.linha] = el.value;
  }
  if (!Object.keys(linhas).length) { toast('Nenhum caminho foi alterado.'); return; }
  const botao = document.getElementById('pc-linhas-salvar');
  if (botao) botao.disabled = true;
  const digitado = pcdDigitadoFora(pcdDoCartaoLinhas);
  try {
    await api('pcp/producao/roteiro-linhas', { method: 'PUT', body: { linhas } });
    await pcdParametros();
    toast(`Caminhos das linhas salvos.${pcdFraseDoDigitado(pcdDevolverDigitado(digitado))}`);
  } catch (e) { toast('Erro ao salvar os caminhos: ' + e.message); if (botao) botao.disabled = false; }
}

async function pcdSalvarParametros() {
  const n = (id) => { const t = document.getElementById(id).value.trim().replace(',', '.'); const v = Number(t); if (t === '' || !Number.isFinite(v) || v < 0) throw new Error('Número inválido em “' + document.querySelector(`#${id}`).closest('.form-group').querySelector('label').textContent + '”'); return v; };
  let corpo;
  try {
    corpo = {
      fonte_cortes: document.getElementById('pc-fonte').value,
      sequencia_de_corte: document.getElementById('pc-sequencia').value,
      tolerancia_cm: n('pc-tol-cm'),
      barras_por_cor: document.getElementById('pc-cor').checked,
      barras_sem_cor_palavras: document.getElementById('pc-sem-cor').value.split(',').map((x) => x.trim()).filter(Boolean),
      perfis_mesma_sequencia: document.getElementById('pc-mesma-seq').checked,
      perfis_evita_retalho: document.getElementById('pc-sem-retalho').checked,
      perfis_serra: document.getElementById('pc-serra').checked,
      perfis_casados_com_tecido: document.getElementById('pc-casados').checked,
      perfis_casados_janela: n('pc-casados-janela'),
      perfis_casados_ordem: document.getElementById('pc-casados-ordem').value,
      perfis_serra_limite_pct: n('pc-serra-limite'),
      perfil_guia: document.getElementById('pc-guia').value,
      setores_de_corte: [...document.querySelectorAll('.pc-setor:checked')].map((x) => Number(x.value)),
      instalacao_palavras: document.getElementById('pc-palavras').value.split(',').map((x) => x.trim()).filter(Boolean),
      // etiquetas: a ordem geral e o documento de cada setor (vazio = automático)
      etiquetas: {
        sequencia: document.getElementById('pc-etq-ordem').value,
        setores: Object.fromEntries([...document.querySelectorAll('.pc-etq-setor')].map((x) => [x.dataset.setor, x.value || null])),
      },
      consumo: {
        tolerancia_pct: { tecido: n('pc-tol-tecido'), perfil: n('pc-tol-perfil'), componente: n('pc-tol-comp') },
        sobra_minima: { tecido_m: n('pc-sobra-tecido'), perfil_cm: n('pc-sobra-perfil') },
        exigir_motivo: document.getElementById('pc-motivo').checked,
        nivel: document.getElementById('pc-nivel').value,
      },
    };
  } catch (e) { toast(e.message); return; }
  const digitado = pcdDigitadoFora(pcdDosParametrosGerais);
  try {
    await api('pcp/producao/cfg', { method: 'PUT', body: corpo });
    EP_PALAVRAS_INSTALACAO = null; // o editor da Estrutura relê as palavras
    await pcdParametros();
    toast(`Parâmetros da produção salvos.${pcdFraseDoDigitado(pcdDevolverDigitado(digitado))}`);
  } catch (e) { toast('Erro ao salvar: ' + e.message); }
}

// ── os MOTIVOS de desvio (admin) ────────────────────────────────────────────
async function pcdMotivos() {
  const el = document.getElementById('consumo-conteudo');
  const r = await api('pcp/producao/motivos?todos=1');
  PCD.motivos = r.data || [];
  el.innerHTML = `<div class="card"><h3 style="font-size:13px;margin-bottom:4px">Motivos de desvio</h3>
    <div style="font-size:11px;color:var(--text3);margin-bottom:8px">É a lista que aparece no apontamento quando o consumido foge do planejado além da tolerância. Motivo desativado some da lista, mas continua nos lançamentos já feitos.</div>
    <table><thead><tr><th style="width:70px">Ordem</th><th>Motivo</th><th style="width:90px">Situação</th><th style="width:170px"></th></tr></thead>
    <tbody>${PCD.motivos.map((m) => `<tr>
      <td><input type="text" id="pm-ordem-${m.id}" value="${esc((PCD.editMotivos.get(String(m.id)) || {}).ordem !== undefined ? PCD.editMotivos.get(String(m.id)).ordem : m.ordem)}" oninput="pcdEditMotivo(${m.id}, 'ordem', this.value)" style="width:54px;font-size:11px"></td>
      <td><input type="text" id="pm-nome-${m.id}" value="${esc((PCD.editMotivos.get(String(m.id)) || {}).nome !== undefined ? PCD.editMotivos.get(String(m.id)).nome : m.nome)}" oninput="pcdEditMotivo(${m.id}, 'nome', this.value)" maxlength="120" style="width:100%;font-size:12px"></td>
      <td>${m.ativo ? '<span class="st st-ok">ativo</span>' : '<span class="st st-gray">desativado</span>'}</td>
      <td style="white-space:nowrap"><button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdMotivoSalvar(${m.id})">Salvar</button> <button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdMotivoAtivar(${m.id}, ${m.ativo ? 'false' : 'true'})">${m.ativo ? 'Desativar' : 'Reativar'}</button></td></tr>`).join('')}</tbody></table>
    <div style="display:flex;gap:8px;margin-top:10px"><input type="text" id="pm-novo" placeholder="Novo motivo (ex.: Tecido com emenda de fábrica)" maxlength="120" style="flex:1;max-width:460px"><button class="btn btn-red" onclick="pcdMotivoNovo()">+ Adicionar</button></div></div>`;
}
async function pcdMotivoNovo() {
  const nome = document.getElementById('pm-novo').value.trim();
  if (!nome) { toast('Escreva o motivo.'); return; }
  try { await api('pcp/producao/motivos', { method: 'POST', body: { nome } }); toast('Motivo adicionado.'); await pcdMotivos(); } catch (e) { toast('Erro: ' + e.message); }
}
async function pcdMotivoSalvar(id) {
  const txtOrdem = document.getElementById('pm-ordem-' + id).value.trim();
  if (txtOrdem && !/^\d+$/.test(txtOrdem)) { toast('A ordem é um número inteiro (ex.: 10, 20, 30).'); return; }
  const corpo = { nome: document.getElementById('pm-nome-' + id).value.trim() };
  if (txtOrdem) corpo.ordem = Number(txtOrdem); // vazio = a ordem fica como está
  try { await api('pcp/producao/motivos?id=' + id, { method: 'PUT', body: corpo }); PCD.editMotivos.delete(String(id)); toast('Motivo salvo.'); await pcdMotivos(); } catch (e) { toast('Erro: ' + e.message); }
}
// [20] o que foi digitado noutra linha não some quando UMA linha é salva (a tabela é redesenhada)
function pcdEditMotivo(id, campo, valor) { const k = String(id); const ed = PCD.editMotivos.get(k) || {}; ed[campo] = valor; PCD.editMotivos.set(k, ed); }
async function pcdMotivoAtivar(id, ativo) {
  try { await api('pcp/producao/motivos?id=' + id, { method: 'PUT', body: { ativo } }); await pcdMotivos(); } catch (e) { toast('Erro: ' + e.message); }
}

// ── ESTRUTURA DO PRODUTO: os materiais de todas as estruturas, de uma vez ───
// produção × instalação (componentes) e o material da barra (perfil) de cada corte
async function renderMateriaisEstrutura() {
  const el = document.getElementById('estrutura-materiais');
  if (!el) return;
  if (!podeVer('estrutura')) { el.innerHTML = ''; return; }
  // [rev. 09/12/2026] cada carga tem número: a resposta de uma carga mais velha (que chegou depois) é descartada
  const seq = (PCD.matSeq = (PCD.matSeq || 0) + 1);
  try {
    const [m, h] = await Promise.all([api('pcp/estrutura/materiais'), api('pcp/estrutura/materiais/historico').catch(() => ({ data: [] }))]);
    if (seq !== PCD.matSeq) return;
    pcdAplicarMateriais(m); PCD.matHist = h.data || [];
  } catch (e) {
    if (seq === PCD.matSeq) el.innerHTML = `<div class="card" style="border-left:4px solid var(--red);font-size:12px">Materiais das estruturas: ${esc(e.message)}</div>`;
    return;
  }
  pintarMateriaisEstrutura();
}
function pcdFiltrarMateriais(v) { PCD.filtroMat = String(v || '').toLowerCase(); pintarMateriaisEstrutura(true); }

// ── 08/12/2026: NOMES PARECIDOS · RENOMEAR · PRÉVIA · HISTÓRICO ─────────────────────────────────
// Toda mudança desta tela passa por uma PRÉVIA (as Estruturas que mudam, o que não pode mudar e os avisos) e fica no
// HISTÓRICO, com Desfazer. O aviso que importa: a barra de um corte passar a ser a de OUTRO corte de nome diferente —
// foi assim que a "Base Quadrada Baixa" apareceu no Corte dos perfis de um pedido só de sheer.
// [rev. 09/12/2026] juntar vários nomes é UMA mudança (prévia em sequência, gravada tudo ou nada, um registro no
// histórico); a prévia some quando algo do que ela mostra é mexido; o servidor confere a prévia (hash) e o "Conferi".
const pcdTipoDe = (qual) => (qual === 'comps' ? 'componente' : 'perfil');
const pcdChave = (n) => String(n == null ? '' : n).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const pcdNomesDoGrupo = (g) => g.nomes.map((x) => pcdChave(x.nome)).sort().join('|');
/** os materiais que chegaram do servidor: a tela passa a mostrar estes (o editor e o que foi digitado acompanham) */
function pcdAplicarMateriais(r) {
  PCD.mat = { componentes: r.componentes || [], perfis: r.perfis || [], palavras: r.palavras || [], sugestoes: r.sugestoes || { perfis: [], componentes: [] }, distintos: r.distintos || [] };
  const ed = PCD.matEditor;
  // o editor guarda NOMES (não a posição na lista): se o grupo (ou o nome) não existe mais, ele fecha
  if (ed && ed.modo === 'juntar' && !pcdGrupoDoEditor(ed)) PCD.matEditor = null;
  if (ed && ed.modo === 'renomear' && !(ed.tipo === 'perfil' ? PCD.mat.perfis.some((c) => pcdChave(c.corte) === pcdChave(ed.nome)) : PCD.mat.componentes.some((c) => pcdChave(c.nome) === pcdChave(ed.nome)))) PCD.matEditor = null;
  // o que foi digitado e não salvo fica pelo NOME: nome que não existe mais = descartado, e a tela diz
  let fora = 0;
  for (const [qual, lista, campo] of [['comps', PCD.mat.componentes, 'nome'], ['perfis', PCD.mat.perfis, 'corte']]) {
    const existe = new Set(lista.map((c) => c[campo]));
    for (const k of [...PCD.editMat[qual].keys()]) if (!existe.has(k)) { PCD.editMat[qual].delete(k); fora += 1; }
  }
  if (fora) toast(`${fora} linha(s) digitada(s) e não salva(s) foram descartadas: o nome não existe mais.`);
}
/** o grupo de nomes parecidos que o editor "Juntar" está mostrando (pelos NOMES), ou null */
function pcdGrupoDoEditor(ed) {
  const s = ((PCD.mat && PCD.mat.sugestoes) || {})[ed.tipo === 'perfil' ? 'perfis' : 'componentes'] || [];
  return s.find((g) => pcdNomesDoGrupo(g) === ed.chaveGrupo) || null;
}
/** a prévia some (sem redesenhar a tela inteira — quem está digitando não perde o foco) */
function pcdInvalidarPrevia() {
  if (PCD.matPrevia && PCD.matPrevia.aplicando) return;
  PCD.matPreviaSeq = (PCD.matPreviaSeq || 0) + 1; // a prévia que ainda está a caminho também não vale mais
  if (!PCD.matPrevia) return;
  PCD.matPrevia = null;
  const el = document.getElementById('mat-previa'); if (el) el.remove();
}
function pcdHtmlSugestoes(m, pode) {
  const sug = m.sugestoes || { perfis: [], componentes: [] };
  const grupos = [...(sug.perfis || []).map((g) => ({ g, tipo: 'perfil' })), ...(sug.componentes || []).map((g) => ({ g, tipo: 'componente' }))];
  const distintos = m.distintos || [];
  if (!grupos.length && !distintos.length) return '';
  const ed = PCD.matEditor && PCD.matEditor.modo === 'juntar' ? PCD.matEditor : null;
  return `<div class="card" style="border-left:4px solid var(--amber);margin-bottom:12px">
    <h3 style="font-size:13px">Nomes parecidos — a mesma peça escrita de jeitos diferentes?</h3>
    <div style="font-size:11px;color:var(--text3);margin:4px 0 8px">Nomes diferentes saem em linhas separadas na Separação e em filas de barras separadas no Corte dos perfis. Se forem a mesma peça, junte num nome só (vale para todas as Estruturas; tem prévia e dá para desfazer). Se não forem, clique em “Não são a mesma peça”. Dois nomes que estão juntos numa mesma Estrutura nunca são sugeridos (lá eles são peças diferentes).</div>
    ${grupos.length ? '' : '<div style="font-size:12px;color:var(--text3)">Nenhuma sugestão agora.</div>'}
    ${grupos.map(({ g, tipo }, n) => {
      const aberto = ed && ed.tipo === tipo && ed.chaveGrupo === pcdNomesDoGrupo(g);
      return `<div style="border-top:1px solid var(--border);padding:6px 0">
        <span class="st st-atencao" style="font-size:9px">${tipo === 'perfil' ? 'corte de barra' : 'componente'}</span>
        ${g.nomes.map((x) => `<b>${esc(x.nome)}</b> <span style="font-size:10px;color:var(--text3)" title="${esc((x.onde || []).join('\n'))}">(${x.estruturas} estrutura(s))</span>`).join(' &nbsp;·&nbsp; ')}
        ${pode && !aberto ? ` <button class="btn btn-outline" style="font-size:10px;padding:2px 8px;margin-left:6px" onclick="pcdAbrirJuntar('${tipo}', ${n})">Juntar…</button>
          <button class="btn btn-outline" style="font-size:10px;padding:2px 8px" onclick="pcdIgnorarGrupo('${tipo}', ${n})">Não são a mesma peça</button>` : ''}
        ${aberto ? pcdHtmlJuntar(g, ed) : ''}
      </div>`;
    }).join('')}
    ${distintos.length ? `<details style="margin-top:8px;font-size:11px"><summary style="cursor:pointer;color:var(--text3)">${distintos.length} par(es) marcado(s) como “não são a mesma peça”</summary>
      <table style="margin-top:4px"><tbody>${distintos.map((p, i) => `<tr><td style="font-size:11px">${p.tipo === 'perfil' ? 'corte' : 'componente'}: <b>${esc(p.a)}</b> × <b>${esc(p.b)}</b></td>${pode ? `<td style="width:90px"><button class="btn btn-outline" style="font-size:10px;padding:2px 8px" onclick="pcdDesfazerDistinto(${i})">desfazer</button></td>` : ''}</tr>`).join('')}</tbody></table></details>` : ''}
  </div>`;
}
/** o grupo na ordem em que a tela o mostra: a lista "perfis" e depois "componentes" (o índice do botão) */
function pcdGrupoNaTela(tipo, n) {
  const sug = (PCD.mat && PCD.mat.sugestoes) || {};
  const todos = [...(sug.perfis || []).map((g) => ({ g, tipo: 'perfil' })), ...(sug.componentes || []).map((g) => ({ g, tipo: 'componente' }))];
  const x = todos[n];
  return x && x.tipo === tipo ? x.g : null;
}
/** o material da barra do nome escolhido (juntar leva os outros para a MESMA barra); null = difere entre as Estruturas */
function pcdMaterialDoFinal(x) { return x.perfil_varios ? null : (x.perfil || x.nome); }
function pcdHtmlJuntar(g, ed) {
  const fin = g.nomes[ed.final];
  const mat = ed.tipo === 'perfil' ? pcdMaterialDoFinal(fin) : null;
  const semMaterial = ed.tipo === 'perfil' && mat == null;
  const proprio = mat && pcdChave(mat) !== pcdChave(fin.nome);
  return `<div style="margin:8px 0 4px 12px;font-size:12px">
    <div style="margin-bottom:4px"><b>Fica com o nome:</b> ${g.nomes.map((x, i) => `<label style="margin-right:10px"><input type="radio" name="mat-final" ${ed.final === i ? 'checked' : ''} onchange="pcdJuntarFinal(${i})"> ${esc(x.nome)}</label>`).join('')}</div>
    <div style="margin-bottom:4px"><b>Juntar a ele:</b> ${g.nomes.map((x, i) => (i === ed.final ? '' : `<label style="margin-right:10px"><input type="checkbox" ${ed.marcados.has(i) ? 'checked' : ''} onchange="pcdJuntarMarcar(${i}, this.checked)"> ${esc(x.nome)}</label>`)).join('')}
      <div style="font-size:10px;color:var(--text3)">Marcados: os parecidos com o nome escolhido e entre si. Confira — um grupo pode juntar peças diferentes.</div></div>
    ${semMaterial ? `<div style="color:var(--red);margin-bottom:4px">«${esc(fin.nome)}» sai de barras DIFERENTES entre as Estruturas (${esc((fin.perfil_varios || []).join(' / '))}): acerte o material da barra dele na tabela abaixo (ou escolha outro nome) antes de juntar.</div>` : ''}
    ${ed.tipo === 'perfil' && !semMaterial ? `<div style="margin-bottom:4px"><label><input type="radio" name="mat-como" ${!ed.soMaterial ? 'checked' : ''} onchange="pcdJuntarComo(false)"> Renomear os cortes para «${esc(fin.nome)}» (o nome muda em todas as Estruturas — recomendado)${proprio ? ` e todos saem das barras de «${esc(mat)}», como ele` : ''}</label><br>
      <label><input type="radio" name="mat-como" ${ed.soMaterial ? 'checked' : ''} onchange="pcdJuntarComo(true)"> Só o material da barra: os cortes ficam com o nome de hoje e passam a sair das barras de «${esc(mat)}»</label></div>` : ''}
    <button class="btn btn-black" style="font-size:11px;padding:3px 10px" ${semMaterial ? 'disabled' : ''} onclick="pcdJuntarPrevia()">Ver a prévia</button>
    <button class="btn btn-outline" style="font-size:11px;padding:3px 10px" onclick="pcdFecharEditor()">Cancelar</button>
  </div>`;
}
function pcdHtmlRenomear(ed) {
  // os parecidos ficam no editor e o link leva só o índice (o nome nunca entra no onclick)
  ed.parecidos = [...new Set(((PCD.mat.sugestoes || {})[ed.tipo === 'perfil' ? 'perfis' : 'componentes'] || [])
    .filter((g) => g.nomes.some((x) => x.nome === ed.nome)).flatMap((g) => g.nomes.map((x) => x.nome)).filter((n) => n !== ed.nome))];
  return `<div class="card" style="border-left:4px solid var(--gold);margin-bottom:12px;font-size:12px">
    <b>Renomear ${ed.tipo === 'perfil' ? 'o corte' : 'o componente'} «${esc(ed.nome)}» em todas as Estruturas para:</b>
    <input type="text" id="mat-novo-nome" maxlength="120" value="${esc(ed.novo || '')}" oninput="PCD.matEditor.novo=this.value;pcdInvalidarPrevia()" style="width:300px;font-size:12px;margin:0 6px" autocomplete="off">
    <button class="btn btn-black" style="font-size:11px;padding:3px 10px" onclick="pcdRenomearPrevia()">Ver a prévia</button>
    <button class="btn btn-outline" style="font-size:11px;padding:3px 10px" onclick="pcdFecharEditor()">Cancelar</button>
    ${ed.parecidos.length ? `<div style="font-size:11px;color:var(--text3);margin-top:4px">Parecidos: ${ed.parecidos.map((n, i) => `<a href="#" onclick="event.preventDefault();pcdUsarNome(${i})">${esc(n)}</a>`).join(' · ')}</div>` : ''}
    ${ed.tipo === 'perfil' ? '<div style="font-size:11px;color:var(--text3);margin-top:4px">A fórmula que cita este corte continua valendo. Quem saía das barras deste corte vai junto para o nome novo. A prévia diz de que barra cada corte passa a sair — confira antes de confirmar.</div>' : ''}
  </div>`;
}
function pcdHtmlPrevia(pv) {
  const p = pv.previa;
  const temConflito = (p.conflitos || []).length > 0;
  const nada = !(p.estruturas || []).length;
  const atencao = (p.avisos || []).length > 0;
  const pode = !temConflito && !nada && !pv.aplicando && (!atencao || pv.conferi);
  return `<div class="card" id="mat-previa" style="border-left:4px solid ${atencao || temConflito ? 'var(--red)' : 'var(--gold)'};margin-bottom:12px;font-size:12px">
    <h3 style="font-size:13px">Prévia — ${esc(pv.titulo)}</h3>
    ${(p.passos || []).map((x, i) => `<div style="border-top:1px solid var(--border);padding:6px 0">
      <div><b>${(p.passos.length > 1 ? `${i + 1}. ` : '')}${esc(x.texto)}</b></div>
      <div style="color:var(--text3)">${(x.estruturas || []).length ? `Muda em ${x.estruturas.length} Estrutura(s): ${esc(x.estruturas.map((e) => e.nome).join(', '))}` : 'Nenhuma Estrutura muda neste passo.'}</div>
      ${(x.conflitos || []).map((c) => `<div style="color:var(--red)">✗ Não dá para mudar «${esc(c.nome)}»: ${esc(c.motivo)}</div>`).join('')}
    </div>`).join('')}
    <div style="border-top:1px solid var(--border);padding:6px 0">
      <div style="color:var(--text3)">${nada ? 'Nenhuma Estrutura muda.' : `Ao todo, ${p.estruturas.length} Estrutura(s) mudam.`}</div>
      ${(p.avisos || []).map((a) => `<div style="border-left:3px solid var(--red);padding:2px 8px;margin:4px 0;color:var(--red)">⚠ ${esc(a)}</div>`).join('')}
      ${(p.info || []).map((a) => `<div style="color:var(--text2)">• ${esc(a)}</div>`).join('')}
    </div>
    ${temConflito ? '<div style="color:var(--red);margin:6px 0">Há Estruturas que não podem mudar (acima): desmarque esse nome, ou acerte essas Estruturas à mão. Nada será gravado assim.</div>' : ''}
    ${atencao && !temConflito && !nada ? `<label style="display:block;margin:6px 0;color:var(--red)"><input type="checkbox" id="mat-conferi" ${pv.conferi ? 'checked' : ''} onchange="pcdConferi(this.checked)"> Conferi os avisos acima e quero gravar assim mesmo</label>` : ''}
    <button class="btn btn-red" id="mat-confirmar" style="font-size:11px;padding:3px 12px" ${pode ? '' : 'disabled'} onclick="pcdConfirmarPrevia()">${pv.aplicando ? 'Gravando…' : 'Confirmar'}</button>
    <button class="btn btn-outline" style="font-size:11px;padding:3px 12px" ${pv.aplicando ? 'disabled' : ''} onclick="pcdCancelarPrevia()">Cancelar</button>
  </div>`;
}
function pcdConferi(sim) {
  const pv = PCD.matPrevia; if (!pv) return;
  pv.conferi = !!sim;
  const b = document.getElementById('mat-confirmar'); if (b) b.disabled = !pv.conferi || pv.aplicando;
}
function pcdHtmlHistorico() {
  const h = PCD.matHist || [];
  if (!h.length) return '';
  const pode = podeEditar('estrutura');
  const linhas = h.slice(0, PCD.matHistTudo ? 40 : 10);
  return `<h3 style="font-size:13px;margin:16px 0 4px">Histórico das mudanças desta tela</h3>
    <div style="font-size:11px;color:var(--text3);margin-bottom:4px">Desfaz-se da mais nova para a mais antiga quando mexem nas mesmas Estruturas.</div>
    <table><thead><tr><th style="width:120px">Quando</th><th style="width:120px">Quem</th><th>O que mudou</th><th style="width:110px">Estruturas</th>${pode ? '<th style="width:90px"></th>' : ''}</tr></thead>
    <tbody>${linhas.map((x) => `<tr${x.desfeita ? ' style="opacity:.6"' : ''}><td style="font-size:11px">${esc(x.quando)}</td><td style="font-size:11px">${esc(x.por || '—')}</td>
      <td style="font-size:11px">${esc(x.resumo || '')}${x.desfeita ? ` <span class="st" style="font-size:9px">desfeita em ${esc(x.desfeita.quando)}${x.desfeita.por ? ` por ${esc(x.desfeita.por)}` : ''}</span>` : ''}</td>
      <td style="font-size:11px" title="${esc((x.onde || []).join('\n'))}">${x.estruturas}</td>
      ${pode ? `<td>${x.desfeita ? '' : `<button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdDesfazer(${x.id})">Desfazer</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>
    ${h.length > 10 && !PCD.matHistTudo ? '<a href="#" style="font-size:11px" onclick="event.preventDefault();PCD.matHistTudo=true;pintarMateriaisEstrutura()">ver mais</a>' : ''}`;
}
function pintarMateriaisEstrutura(manterFoco) {
  const el = document.getElementById('estrutura-materiais');
  const m = PCD.mat; if (!el || !m) return;
  const pode = podeEditar('estrutura');
  const f = PCD.filtroMat;
  const casa = (nome, onde) => !f || String(nome).toLowerCase().includes(f) || (onde || []).some((x) => String(x).toLowerCase().includes(f));
  const comps = m.componentes.filter((c) => casa(c.nome, c.onde));
  const perfis = m.perfis.filter((c) => casa(c.corte, c.onde) || casa(c.perfil, []));
  const nInst = m.componentes.filter((c) => c.destino === 'instalacao').length;
  const onde = (c) => `<span title="${esc((c.onde || []).join('\n'))}" style="font-size:11px;color:var(--text3)">${c.estruturas} estrutura(s)</span>`;
  const ed = PCD.matEditor;
  const html = `${PCD.matPrevia ? pcdHtmlPrevia(PCD.matPrevia) : ''}
    ${ed && ed.modo === 'renomear' ? pcdHtmlRenomear(ed) : ''}
    ${pcdHtmlSugestoes(m, pode)}
    <div class="card">
    <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><h3 style="font-size:13px">Materiais das estruturas — produção × instalação · material das barras</h3>
      <span style="font-size:11px;color:var(--text3)">${m.componentes.length} componente(s), ${nInst} de instalação · ${m.perfis.length} corte(s) de barra</span>
      <input type="text" id="mat-busca" placeholder="Filtrar por nome ou estrutura…" value="${esc(PCD.filtroMat)}" oninput="pcdFiltrarMateriais(this.value)" style="margin-left:auto;width:230px;font-size:11px"></div>
    <div style="font-size:11px;color:var(--text3);margin:4px 0 10px">A mudança vale para <b>todas as estruturas</b> que usam o material. <b>Instalação</b> = não desce para a produção: só é separado quando o pedido (ou a parte) sai para instalar. “Automático” segue as palavras dos Parâmetros da produção (${esc((m.palavras || []).join(', '))}).</div>
    <table><thead><tr><th>Componente</th><th style="width:150px">Destino</th><th style="width:70px">Un.</th><th style="width:130px">Código</th><th style="width:120px">Onde</th>${pode ? '<th style="width:150px"></th>' : ''}</tr></thead>
    <tbody>${comps.map((c, i) => { const ed2 = PCD.editMat.comps.get(c.nome) || {}; const dest = ed2.destino !== undefined ? ed2.destino : c.destino; const sujo = Object.keys(ed2).length > 0; return `<tr${sujo ? ' style="background:rgba(198,183,132,.16)"' : ''}>
      <td><b>${esc(c.nome)}</b>${c.misto ? ' <span class="st st-atencao" style="font-size:9px" title="o destino está diferente entre as estruturas — salvar aqui unifica">misto</span>' : ''}${sujo ? ' <span class="st st-atencao" style="font-size:9px">por salvar</span>' : ''}</td>
      <td>${pode ? `<select id="mt-dest-${i}" onchange="pcdEditMat('comps', ${i}, 'destino', this.value)" style="font-size:11px"><option value="producao" ${dest === 'producao' ? 'selected' : ''}>Produção</option><option value="instalacao" ${dest === 'instalacao' ? 'selected' : ''}>Instalação</option></select>` : (c.destino === 'instalacao' ? 'Instalação' : 'Produção')}${!c.do_cadastro ? ' <span style="font-size:9px;color:var(--text3)" title="o cadastro não diz: vale a regra das palavras">auto</span>' : ''}</td>
      <td>${pode ? `<input type="text" id="mt-un-${i}" value="${esc(ed2.un !== undefined ? ed2.un : (c.un || ''))}" oninput="pcdEditMat('comps', ${i}, 'un', this.value)" maxlength="12" ${c.un_varios ? `placeholder="vários" title="hoje: ${esc(c.un_varios.join(' / '))} — deixe vazio para não mexer"` : ''} style="width:54px;font-size:11px">` : esc(c.un_varios ? c.un_varios.join(' / ') : (c.un || ''))}</td>
      <td>${pode ? `<input type="text" id="mt-sku-${i}" value="${esc(ed2.sku !== undefined ? ed2.sku : (c.sku || ''))}" oninput="pcdEditMat('comps', ${i}, 'sku', this.value)" maxlength="64" ${c.sku_varios ? `placeholder="vários" title="hoje: ${esc(c.sku_varios.join(' / '))} — deixe vazio para não mexer"` : ''} style="width:112px;font-size:11px;font-family:monospace">` : esc(c.sku_varios ? c.sku_varios.join(' / ') : (c.sku || '—'))}</td>
      <td>${onde(c)}</td>${pode ? `<td style="white-space:nowrap"><button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdSalvarComponente(${i})">Salvar</button> <button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdAbrirRenomear('comps', ${i})">Renomear…</button></td>` : ''}</tr>`; }).join('') || '<tr><td colspan="6" style="color:var(--text3);font-size:12px">Nenhum componente com este filtro.</td></tr>'}</tbody></table>
    <h3 style="font-size:13px;margin:16px 0 4px">Cortes de barra — de que material (perfil) sai cada um</h3>
    <div style="font-size:11px;color:var(--text3);margin-bottom:8px">Cortes de <b>nomes diferentes</b> que saem do <b>mesmo perfil</b> devem ter o mesmo “material da barra”: aí dividem a barra no plano de corte (ex.: “Rolete da Base Duo” e “Tubo Rolete Duo”). Vazio = o nome do corte. <b>Salvar mostra antes a prévia</b> — confira se o material escolhido é mesmo o perfil desse corte.</div>
    <table><thead><tr><th>Corte (como está nas estruturas)</th><th style="width:260px">Material da barra</th><th style="width:90px">Barra</th><th style="width:120px">Onde</th>${pode ? '<th style="width:150px"></th>' : ''}</tr></thead>
    <tbody>${perfis.map((c, i) => { const ed2 = PCD.editMat.perfis.get(c.corte) || {}; const sujo = Object.keys(ed2).length > 0; return `<tr${sujo ? ' style="background:rgba(198,183,132,.16)"' : ''}>
      <td><b>${esc(c.corte)}</b>${c.misto ? ' <span class="st st-atencao" style="font-size:9px" title="o material está diferente entre as estruturas — escolha um e salve para unificar">misto</span>' : ''}${c.sai_de_outra ? ` <span class="st st-atencao" style="font-size:9px" title="este corte sai das barras de «${esc(c.perfil)}»">sai de outra barra</span>` : ''}${sujo ? ' <span class="st st-atencao" style="font-size:9px">por salvar</span>' : ''}</td>
      <td>${pode ? `<input type="text" id="mp-perfil-${i}" value="${esc(ed2.perfil !== undefined ? ed2.perfil : (c.perfil || ''))}" oninput="pcdEditMat('perfis', ${i}, 'perfil', this.value)" maxlength="120" autocomplete="off" ${c.perfil_varios ? `placeholder="vários — escolha um" title="hoje: ${esc(c.perfil_varios.join(' / '))}"` : ''} style="width:240px;font-size:11px">` : esc(c.perfil_varios ? c.perfil_varios.join(' / ') : (c.perfil || c.corte))}</td>
      <td style="font-size:11px">${(c.barras || []).length ? (c.barras || []).map((b) => `${pcdNum(b)} m`).join(' / ') : '—'}${(c.barras || []).length > 1 ? ' <span class="st st-atencao" style="font-size:9px" title="comprimentos de barra diferentes entre as estruturas">difere</span>' : ''}</td>
      <td>${onde(c)}</td>${pode ? `<td style="white-space:nowrap"><button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdSalvarPerfil(${i})">Salvar</button> <button class="btn btn-outline" style="font-size:10px;padding:3px 8px" onclick="pcdAbrirRenomear('perfis', ${i})">Renomear…</button></td>` : ''}</tr>`; }).join('') || '<tr><td colspan="5" style="color:var(--text3);font-size:12px">Nenhum corte de barra com este filtro.</td></tr>'}</tbody></table>
    ${pcdHtmlHistorico()}</div>`;
  el.innerHTML = html;
  PCD.matVisiveis = { comps, perfis };
  if (manterFoco) { const b = document.getElementById('mat-busca'); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }
}
/** o servidor gravou: a tela mostra os materiais novos NA HORA (os botões das linhas apontam para a lista certa) e,
 *  depois, o histórico e a lista das Estruturas */
async function pcdRecarregarEstruturas(r, msg) {
  const seq = (PCD.matSeq = (PCD.matSeq || 0) + 1);
  pcdAplicarMateriais(r);
  pintarMateriaisEstrutura();
  if (msg) toast(msg);
  const [h] = await Promise.all([
    api('pcp/estrutura/materiais/historico').catch(() => null),
    typeof recarregarListaEstrutura === 'function' ? recarregarListaEstrutura() : Promise.resolve(),
  ]);
  if (seq !== PCD.matSeq || !h) return;
  PCD.matHist = h.data || [];
  pintarMateriaisEstrutura();
}
// [20] cada campo mexido fica guardado pelo NOME do material: salvar uma linha (ou filtrar) redesenha a tabela
// e as outras linhas continuam com o que foi digitado, marcadas "por salvar"
function pcdEditMat(qual, i, campo, valor) {
  const c = (PCD.matVisiveis[qual] || [])[i]; if (!c) return;
  const chave = qual === 'comps' ? c.nome : c.corte;
  const ed = PCD.editMat[qual].get(chave) || {};
  ed[campo] = valor;
  PCD.editMat[qual].set(chave, ed);
  pcdInvalidarPrevia();
}
/** depois de RENOMEAR, o que foi digitado (e não salvo) na linha do nome antigo passa para a do nome novo */
function pcdMoverDigitados(corpos) {
  for (const c of corpos || []) {
    if (c.novo_nome === undefined) continue;
    const qual = c.tipo === 'perfil' ? 'perfis' : 'comps';
    const v = PCD.editMat[qual].get(c.nome);
    if (!v) continue;
    PCD.editMat[qual].delete(c.nome);
    if (!PCD.editMat[qual].has(c.novo_nome)) PCD.editMat[qual].set(c.novo_nome, v);
  }
}
let pcdSalvando = false;
async function pcdSalvarComponente(i) {
  const c = PCD.matVisiveis.comps[i]; if (!c || pcdSalvando) return;
  // o DESTINO do select vai sempre (clicar em Salvar confirma o que está escolhido — é assim que se unifica um
  // "misto"); a UNIDADE e o CÓDIGO só vão quando foram MEXIDOS — senão o que está em cada Estrutura fica como está
  const corpo = { tipo: 'componente', nome: c.nome, destino: document.getElementById('mt-dest-' + i).value };
  const un = document.getElementById('mt-un-' + i).value.trim(); const sku = document.getElementById('mt-sku-' + i).value.trim();
  if (un !== (c.un_varios ? '' : (c.un || ''))) corpo.un = un;
  if (sku !== (c.sku || '')) corpo.sku = sku;
  pcdSalvando = true;
  try {
    const r = await api('pcp/estrutura/materiais', { method: 'PUT', body: corpo });
    PCD.editMat.comps.delete(c.nome);
    await pcdRecarregarEstruturas(r, `“${c.nome}” salvo — ${r.estruturas_alteradas} estrutura(s) alterada(s)${r.estruturas_alteradas ? ' (dá para desfazer no Histórico)' : ''}.`);
  } catch (e) { toast('Erro: ' + e.message); } finally { pcdSalvando = false; }
}
// o material da barra: PRÉVIA antes de gravar (o engano de 08/12 — "Base Duo" saindo das barras de "Base Quadrada Baixa")
async function pcdSalvarPerfil(i) {
  const c = PCD.matVisiveis.perfis[i]; if (!c) return;
  const perfil = document.getElementById('mp-perfil-' + i).value.trim();
  if (!perfil && c.perfil_varios) { toast(`Escolha o material da barra de “${c.corte}” (hoje está diferente entre as estruturas: ${c.perfil_varios.join(' / ')}).`); return; }
  await pcdPrevia([{ tipo: 'perfil', nome: c.corte, perfil }], `material da barra de “${c.corte}”`, () => PCD.editMat.perfis.delete(c.corte));
}
function pcdFecharEditor() { PCD.matEditor = null; pcdInvalidarPrevia(); pintarMateriaisEstrutura(); }
function pcdAbrirRenomear(qual, i) {
  const c = (PCD.matVisiveis[qual] || [])[i]; if (!c) return;
  pcdInvalidarPrevia();
  PCD.matEditor = { modo: 'renomear', tipo: pcdTipoDe(qual), nome: qual === 'comps' ? c.nome : c.corte, novo: '' };
  pintarMateriaisEstrutura();
  const inp = document.getElementById('mat-novo-nome'); if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); }
}
function pcdUsarNome(i) { const ed = PCD.matEditor; const n = ed && (ed.parecidos || [])[i]; if (n == null) return; ed.novo = n; pcdInvalidarPrevia(); const inp = document.getElementById('mat-novo-nome'); if (inp) inp.value = n; }
async function pcdRenomearPrevia() {
  const ed = PCD.matEditor; if (!ed || ed.modo !== 'renomear') return;
  const novo = String(ed.novo || '').trim();
  if (!novo) { toast('Escreva o nome novo.'); return; }
  if (novo === ed.nome) { toast('O nome novo é igual ao de hoje.'); return; }
  await pcdPrevia([{ tipo: ed.tipo, nome: ed.nome, novo_nome: novo }], `renomear “${ed.nome}”`);
}
function pcdAbrirJuntar(tipo, n) {
  const g = pcdGrupoNaTela(tipo, n); if (!g) return;
  pcdInvalidarPrevia();
  PCD.matEditor = { modo: 'juntar', tipo, chaveGrupo: pcdNomesDoGrupo(g), final: 0, marcados: new Set((g.marcados || [])[0] || []), soMaterial: false };
  pintarMateriaisEstrutura();
}
function pcdJuntarFinal(i) {
  const ed = PCD.matEditor; const g = ed && pcdGrupoDoEditor(ed); if (!g) return;
  // marcados = os que o servidor diz que se juntam a este nome: parecidos com ele E entre si
  ed.final = i; ed.marcados = new Set((g.marcados || [])[i] || []);
  pcdInvalidarPrevia(); pintarMateriaisEstrutura();
}
function pcdJuntarMarcar(i, sim) { const ed = PCD.matEditor; if (!ed) return; if (sim) ed.marcados.add(i); else ed.marcados.delete(i); pcdInvalidarPrevia(); }
function pcdJuntarComo(soMaterial) { const ed = PCD.matEditor; if (!ed) return; ed.soMaterial = !!soMaterial; pcdInvalidarPrevia(); }
async function pcdJuntarPrevia() {
  const ed = PCD.matEditor; const g = ed && pcdGrupoDoEditor(ed);
  if (!g) { PCD.matEditor = null; pintarMateriaisEstrutura(); toast('Os nomes mudaram — abra o “Juntar…” de novo.'); return; }
  const fin = g.nomes[ed.final];
  const outros = [...ed.marcados].filter((i) => i !== ed.final && g.nomes[i]).map((i) => g.nomes[i].nome);
  if (!outros.length) { toast('Marque ao menos um nome para juntar.'); return; }
  let corpos;
  if (ed.tipo === 'perfil') {
    const mat = pcdMaterialDoFinal(fin);
    if (mat == null) { toast(`Acerte antes o material da barra de “${fin.nome}”.`); return; }
    // juntar = o mesmo nome E a mesma barra do nome escolhido; "só o material" = a mesma barra, cada um com o seu nome
    corpos = outros.map((n) => (ed.soMaterial ? { tipo: 'perfil', nome: n, perfil: mat } : { tipo: 'perfil', nome: n, novo_nome: fin.nome, perfil: pcdChave(mat) === pcdChave(fin.nome) ? '' : mat }));
  } else corpos = outros.map((n) => ({ tipo: 'componente', nome: n, novo_nome: fin.nome }));
  await pcdPrevia(corpos, `juntar em “${fin.nome}”`);
}
async function pcdIgnorarGrupo(tipo, n) {
  const g = pcdGrupoNaTela(tipo, n); if (!g || pcdSalvando) return;
  if (!confirm(`Estes nomes NÃO são a mesma peça?\n\n${g.nomes.map((x) => '• ' + x.nome).join('\n')}\n\nA sugestão some desta tela (as Estruturas não mudam; dá para desfazer na lista dos pares, logo abaixo das sugestões).`)) return;
  pcdSalvando = true;
  try {
    const r = await api('pcp/estrutura/materiais/distintos', { method: 'PUT', body: { tipo, nomes: g.nomes.map((x) => x.nome) } });
    PCD.matSeq = (PCD.matSeq || 0) + 1;
    pcdAplicarMateriais(r); pintarMateriaisEstrutura();
    toast('Sugestão ignorada.');
  } catch (e) { toast('Erro: ' + e.message); } finally { pcdSalvando = false; }
}
async function pcdDesfazerDistinto(i) {
  const p = ((PCD.mat && PCD.mat.distintos) || [])[i]; if (!p || pcdSalvando) return;
  pcdSalvando = true;
  try {
    const r = await api('pcp/estrutura/materiais/distintos', { method: 'PUT', body: { tipo: p.tipo, remover: [[p.a, p.b]] } });
    PCD.matSeq = (PCD.matSeq || 0) + 1;
    pcdAplicarMateriais(r); pintarMateriaisEstrutura();
    toast(`“${p.a}” × “${p.b}” voltou a poder ser sugerido.`);
  } catch (e) { toast('Erro: ' + e.message); } finally { pcdSalvando = false; }
}
/** a PRÉVIA de um conjunto de mudanças (uma chamada; a 2ª mudança vê a 1ª) */
async function pcdPrevia(corpos, titulo, aoConfirmar) {
  const seq = (PCD.matPreviaSeq = (PCD.matPreviaSeq || 0) + 1);
  try {
    const r = await api('pcp/estrutura/materiais/previa', { method: 'POST', body: { mudancas: corpos } });
    if (seq !== PCD.matPreviaSeq) return; // algo foi mexido enquanto ela vinha: vale a próxima
    PCD.matPrevia = { titulo, corpos, previa: r, aplicando: false, conferi: false, aoConfirmar: aoConfirmar || null };
    pintarMateriaisEstrutura();
    const el = document.getElementById('mat-previa'); if (el) el.scrollIntoView({ block: 'start' });
  } catch (e) { if (seq === PCD.matPreviaSeq) toast('Erro: ' + e.message); }
}
function pcdCancelarPrevia() { if (PCD.matPrevia && PCD.matPrevia.aplicando) return; PCD.matPreviaSeq = (PCD.matPreviaSeq || 0) + 1; PCD.matPrevia = null; pintarMateriaisEstrutura(); }
async function pcdConfirmarPrevia() {
  const pv = PCD.matPrevia; if (!pv || pv.aplicando) return;
  const atencao = (pv.previa.avisos || []).length > 0;
  if (atencao && !pv.conferi) return;
  pv.aplicando = true; pintarMateriaisEstrutura();
  try {
    const r = await api('pcp/estrutura/materiais', { method: 'PUT', body: { mudancas: pv.corpos, hash: pv.previa.hash, confirmar_atencao: atencao && pv.conferi } });
    if (pv.aoConfirmar) pv.aoConfirmar();
    pcdMoverDigitados(pv.corpos);
    PCD.matPrevia = null; PCD.matEditor = null;
    const n = r.estruturas_alteradas;
    await pcdRecarregarEstruturas(r, `${pv.titulo.charAt(0).toUpperCase()}${pv.titulo.slice(1)} — ${n} estrutura(s) alterada(s)${n ? ' (dá para desfazer no Histórico)' : ''}.`);
  } catch (e) {
    pv.aplicando = false;
    if (['cadastro_mudou', 'conflito_de_nome', 'atencao_nao_confirmada'].includes(e.codigo)) {
      // o cadastro mudou depois da prévia (ou ela tem conflito/aviso que a tela não mostrou): a prévia de AGORA
      toast(e.codigo === 'cadastro_mudou' ? 'As Estruturas mudaram depois da prévia — confira a prévia nova antes de confirmar.' : e.message);
      PCD.matPrevia = null;
      await renderMateriaisEstrutura();
      await pcdPrevia(pv.corpos, pv.titulo, pv.aoConfirmar);
      return;
    }
    toast('Erro: ' + e.message);
    pintarMateriaisEstrutura();
  }
}
async function pcdDesfazer(id, forcar) {
  const h = (PCD.matHist || []).find((x) => x.id === id);
  if (pcdSalvando) return;
  if (!forcar && !confirm(`Desfazer esta mudança?\n\n${h ? h.resumo : ''}\n\nAs Estruturas voltam como estavam antes dela.`)) return;
  pcdSalvando = true;
  try {
    const r = await api(`pcp/estrutura/materiais/historico/${id}/desfazer`, { method: 'POST', body: forcar ? { forcar: true } : {} });
    PCD.matPreviaSeq = (PCD.matPreviaSeq || 0) + 1; PCD.matPrevia = null; PCD.matEditor = null;
    const sumiram = r.estruturas_que_nao_existem || [];
    await pcdRecarregarEstruturas(r, `Mudança desfeita — ${r.estruturas_restauradas} estrutura(s) voltaram como estavam${sumiram.length ? ` (${sumiram.length} não existe(m) mais: ${sumiram.join(', ')})` : ''}.`);
  } catch (e) {
    pcdSalvando = false;
    if (!forcar && e.codigo === 'editado_depois') {
      if (confirm(`${e.message}\n\nDesfazer mesmo assim? O que foi editado depois nessas Estruturas se perde.`)) return await pcdDesfazer(id, true);
      return;
    }
    // mudanca_posterior: desfaz-se primeiro a mais nova (a mensagem diz qual); ja_desfeita: a tela estava velha
    toast('Erro: ' + e.message);
    if (e.codigo === 'ja_desfeita' || e.codigo === 'mudanca_posterior') await renderMateriaisEstrutura();
  } finally { pcdSalvando = false; }
}

// o link "Relatório do período" do apontamento abre o PCP direto nesta aba (index.html#consumo)
window.addEventListener('load', () => {
  if (window.location.hash !== '#consumo') return;
  const tenta = (n) => { if (typeof usuario !== 'undefined' && usuario && document.getElementById('sec-consumo')) { if (podeVer('consumo') || podeVer('fila')) goTo('consumo'); } else if (n > 0) setTimeout(() => tenta(n - 1), 250); };
  tenta(40);
});
