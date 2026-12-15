/**
 * Confere a LISTA DE MATERIAIS "como a venda cotou" (25/11/2026) — usado pelo
 * script de deploy e por quem quiser conferir o servidor.
 *
 *   node bin/conferir-lista-materiais.js --sonda
 *     Sonda os dois PROVEDORES com a configuração do próprio fabrica-server
 *     (server/.env), sem gravar nada:
 *       · Núcleo de Produtos v14.97 — pede uma troca de tela (`so_tecido`) e
 *         confere que a lista volta SÓ com o tecido (eco `so_tecido: true`);
 *       · Comercial v2.140.1 — lê um pedido que está na fila e confere que os
 *         itens trazem `nucleoCotacao`.
 *     Saída: 0 = os dois prontos · 3 = Núcleo anterior à v14.97 · 4 = Comercial
 *     anterior à v2.140.1 · 5 = não deu para sondar (sem chave / fora do ar /
 *     sem pedido na fila) — o texto diz qual.
 *
 *   node bin/conferir-lista-materiais.js --materiais
 *     MATERIAIS DAS ESTRUTURAS (08/12/2026, só lê): as sugestões de nomes parecidos (a mesma peça escrita de jeitos
 *     diferentes — Juntar na tela) e os cortes de barra que saem da barra de OUTRO corte (ATENÇÃO quando o nome do
 *     material é o de outro corte, de nome que não é parecido — foi o "Base Duo" saindo das barras de "Base Quadrada
 *     Baixa"). Quem corrige é o PCP, em Estrutura do Produto → Materiais das estruturas.
 *
 *   node bin/conferir-lista-materiais.js --sonda-plano
 *     Sonda o Núcleo de Produtos v14.98 (26/11/2026 — consumo de tecido pelo
 *     melhor aproveitamento do PEDIDO, uma largura de rolo por ambiente): pede
 *     duas peças de rolô de ambientes diferentes do mesmo pedido e confere que a
 *     resposta traz `plano_tecido`. Diz também se a regra está ligada no painel
 *     do Núcleo. Saída: 0 = pronto · 3 = Núcleo anterior à v14.98 · 5 = não deu
 *     para sondar.
 *
 *   node bin/conferir-lista-materiais.js --sonda-comodo
 *     Sonda o Núcleo de Produtos v14.100 (27/11/2026 — o cômodo do plano de corte é
 *     o Ambiente escrito na peça, sem o nº da janela; plano rolo a rolo): pede duas
 *     peças do mesmo grupo do pedido com cômodos diferentes escritos nelas e confere
 *     que o Núcleo conhece as duas regras. Diz também se estão ligadas no painel.
 *     Saída: 0 = pronto · 3 = Núcleo anterior à v14.100 · 5 = não deu para sondar.
 *
 *   node bin/conferir-lista-materiais.js --sonda-corte-sheer
 *     Sonda o Núcleo de Produtos v14.101 (27/11/2026 — no plano de corte por peça, a
 *     altura do tecido SHEER é 2 × altura + folga do tubo): lê a versão do produtos-api
 *     e, se achar uma coleção sheer, pede o plano de corte de uma peça e diz se a regra
 *     está ligada no painel. Saída: 0 = pronto · 3 = Núcleo anterior à v14.101 · 5 = não
 *     deu para sondar.
 *
 *   node bin/conferir-lista-materiais.js --sonda-sem-trilho-plus
 *     Sonda o Núcleo de Produtos v14.103 (29/11/2026 — no plano de corte, a peça de rolô SEM
 *     a barra estabilizadora não corta "Trilho Plus": a Soft lisa sai pela variante
 *     `soft_lisa_semplus`, a que acha a Estrutura "Sem Plus" do PCP): lê a versão do
 *     produtos-api e, se achar uma coleção da Soft, pede o plano de uma peça e diz se a regra
 *     está ligada no painel. Saída: 0 = pronto · 3 = Núcleo anterior à v14.103 · 5 = não deu
 *     para sondar.
 *
 *   node bin/conferir-lista-materiais.js --sonda-margens
 *     Sonda o Núcleo de Produtos v14.104 (29/11/2026 — MARGENS DE PRODUÇÃO: ponta da barra, serra,
 *     ponta do rolo, esquadro da faixa e faixas do sheer, cadastradas no Núcleo e lidas pelo PCP):
 *     confere a versão, a rota de leitura e imprime os valores em vigor. Saída: 0 = pronto ·
 *     3 = Núcleo anterior à v14.104 · 5 = não deu para sondar.
 *
 *   node bin/conferir-lista-materiais.js --sonda-esquadro-largura
 *     Sonda o Núcleo de Produtos v14.105 (30/11/2026 — o ESQUADRO DA LARGURA do rolo: o que se corta nas
 *     duas laterais para esquadrejar; a largura útil do rolo = largura − esquadro; lisos e sheer têm o seu):
 *     confere a versão e se a rota das margens já traz a margem, e imprime os valores em vigor. Saída:
 *     0 = pronto · 3 = Núcleo anterior à v14.105 · 5 = não deu para sondar.
 *
 *   node bin/conferir-lista-materiais.js --sonda-rolos
 *     Sonda o Núcleo de Produtos v14.106 (07/12/2026 — o PLANO DE CORTE POR ROLO FÍSICO: os rolos do estoque
 *     de tecido do PCP, o cômodo inteiro no mesmo rolo, a divisão só entre rolos iguais e o padrão das faixas
 *     do sheer): confere a versão e se a lista de materiais já responde pela regra, e diz se ela está ligada.
 *     Saída: 0 = pronto · 3 = Núcleo anterior à v14.106 · 5 = não deu para sondar.
 *
 *   node bin/conferir-lista-materiais.js --producao [--pedido PED-AAAA/NNNN]
 *     Resumo dos documentos da PRODUÇÃO POR ETAPAS de um pedido (padrão: o pedido aberto
 *     com mais peças): se é por partes, o tecido por largura de rolo (metros e rolos), as
 *     barras por perfil e o andamento das partes. Só leitura.
 *
 *   node bin/conferir-lista-materiais.js --lote [--pedido PED-AAAA/NNNN]
 *     Resumo do LOTE DE PRODUÇÃO (29/11/2026) de um pedido (padrão: o pedido aberto com mais
 *     peças) e do cadastro que ele usa: de onde vêm os cortes (Estrutura do PCP × Núcleo), a
 *     conferência dos cortes com o Núcleo, a sequência do corte e as rodadas, a separação
 *     produção × instalação, o plano emitido, os setores de corte e a SEQUÊNCIA DAS ETIQUETAS
 *     de cada setor (o documento do lote que cada um segue). Só leitura.
 *
 *   node bin/conferir-lista-materiais.js [--pedido PED-AAAA/NNNN]
 *     Resumo da lista de um pedido (padrão: o pedido aberto mais recente com a
 *     especificação da venda): peças que calculam, peças pela reserva, itens
 *     sem "como foi cotada", avisos. Só leitura.
 */
import 'dotenv/config';
import { pool, q } from '../src/db.js';
import { chamar, configurado as comercialConfigurado } from '../src/comercial-client.js';
import { buscarListaMateriais, listaMateriaisHabilitado, erroListaMateriais, buscarPlanoCorte, planoCorteHabilitado, buscarMargensProducao } from '../src/produtos-client.js';
import { listaMateriaisDosPedidos } from '../src/lista-materiais.js';

const args = process.argv.slice(2);
const arg = (nome) => { const i = args.indexOf(nome); return i >= 0 && args[i + 1] ? String(args[i + 1]).trim() : null; };

async function sondarNucleo() {
  if (!listaMateriaisHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente (ou PRODUTOS_LISTA_MATERIAIS_ENABLED=0) em server/.env — a lista de materiais está desligada; nada a sondar' };
  const base = (process.env.PRODUTOS_API_BASE || 'http://127.0.0.1:3070/api/v1').replace(/\/+$/, '');
  let colecoes = [];
  try {
    const r = await fetch(`${base}/catalogo/colecoes?produto_sku=__auto`, { headers: { 'X-Service-Key': process.env.PRODUTOS_SERVICE_KEY || '' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { rc: 5, msg: `Núcleo: /catalogo/colecoes respondeu HTTP ${r.status} — confira a chave (PRODUTOS_SERVICE_KEY) e o produtos-api` };
    const j = await r.json();
    colecoes = (Array.isArray(j && j.data) ? j.data : []).map((c) => c && c.colecao).filter(Boolean);
  } catch (e) { return { rc: 5, msg: `Núcleo inacessível em ${base} (${e.message})` }; }
  if (!colecoes.length) return { rc: 5, msg: 'Núcleo: nenhuma coleção de rolô no catálogo — não deu para sondar a troca de tela' };
  // a 1ª coleção em que uma troca de tela de 1,00 × 1,60 calcula
  for (const colecao of colecoes.slice(0, 12)) {
    const data = await buscarListaMateriais([{ ref: 'sonda', qtd: 1, largura: 1.0, altura: 1.6, colecao, so_tecido: true }]);
    if (!data) return { rc: 5, msg: `Núcleo não respondeu o /lista-materiais (${erroListaMateriais() || 'sem detalhe'})` };
    const pc = Array.isArray(data.pecas) ? data.pecas[0] : null;
    if (!pc || pc.ok === false) continue;
    const comps = (pc.materiais || []).filter((m) => m.tipo !== 'tecido').length;
    if (pc.so_tecido === true && comps === 0) return { rc: 0, msg: `Núcleo v14.97 OK — troca de tela de "${colecao}" volta só com o tecido` };
    return { rc: 3, msg: `Núcleo ANTERIOR à v14.97 — a troca de tela de "${colecao}" voltou com ${comps} componente(s) da estrutura. Aplique antes, no repo produtos: cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-97-troca-de-tela-lista.sh` };
  }
  return { rc: 5, msg: 'Núcleo: nenhuma das 12 primeiras coleções cotou uma troca de tela de 1,00 × 1,60 — não deu para sondar' };
}

async function sondarPlano() {
  if (!listaMateriaisHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente (ou PRODUTOS_LISTA_MATERIAIS_ENABLED=0) em server/.env — a lista de materiais está desligada; nada a sondar' };
  const base = (process.env.PRODUTOS_API_BASE || 'http://127.0.0.1:3070/api/v1').replace(/\/+$/, '');
  let colecoes = [];
  try {
    const r = await fetch(`${base}/catalogo/colecoes?produto_sku=__auto`, { headers: { 'X-Service-Key': process.env.PRODUTOS_SERVICE_KEY || '' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { rc: 5, msg: `Núcleo: /catalogo/colecoes respondeu HTTP ${r.status} — confira a chave (PRODUTOS_SERVICE_KEY) e o produtos-api` };
    const j = await r.json();
    colecoes = (Array.isArray(j && j.data) ? j.data : []).map((c) => c && c.colecao).filter(Boolean);
  } catch (e) { return { rc: 5, msg: `Núcleo inacessível em ${base} (${e.message})` }; }
  if (!colecoes.length) return { rc: 5, msg: 'Núcleo: nenhuma coleção de rolô no catálogo — não deu para sondar o plano de corte' };
  const ANTES = 'cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-98-consumo-tecido-pedido.sh';
  // a 1ª coleção em que duas peças de rolô (ambientes diferentes, mesmo pedido) calculam
  for (const colecao of colecoes.slice(0, 12)) {
    const data = await buscarListaMateriais([
      { ref: 'sonda:1', pedido: 'PED-SONDA', ambiente: 'Sala', qtd: 1, largura: 1.2, altura: 1.6, colecao },
      { ref: 'sonda:2', pedido: 'PED-SONDA', ambiente: 'Quarto', qtd: 1, largura: 0.8, altura: 1.6, colecao },
    ]);
    if (!data) return { rc: 5, msg: `Núcleo não respondeu o /lista-materiais (${erroListaMateriais() || 'sem detalhe'})` };
    if (!Array.isArray(data.plano_tecido)) return { rc: 3, msg: `Núcleo ANTERIOR à v14.98 — o /lista-materiais não devolve o plano de corte do tecido (plano_tecido). Aplique antes, no repo produtos: ${ANTES}` };
    const calculam = (Array.isArray(data.pecas) ? data.pecas : []).filter((p) => p && p.ok !== false).length;
    if (calculam < 2) continue;
    const ligada = data.parametros && data.parametros.consumo_tecido_pedido === true;
    if (!ligada) return { rc: 0, msg: 'Núcleo v14.98 OK — mas a regra está DESLIGADA no painel do Núcleo (Regras gerais → Parâmetros → "Consumo de tecido — melhor aproveitamento do pedido"): a Ficha sai sem o plano de corte e o tecido é calculado AMBIENTE POR AMBIENTE, sem dividir rolo entre ambientes (mais tecido do que no plano do pedido)' };
    const pl = data.plano_tecido.find((t) => t && t.pedido === 'PED-SONDA');
    const rolos = pl ? (pl.rolos || []).map((r) => `${Number(r.largura_rolo).toFixed(2)} m × ${Number(r.comprimento).toFixed(2)} m`).join(' + ') : '';
    return { rc: 0, msg: `Núcleo v14.98 OK — plano de corte de "${colecao}" (duas peças, dois ambientes): ${rolos || 'sem rolo compartilhado nesta coleção'}` };
  }
  return { rc: 5, msg: 'Núcleo: nenhuma das 12 primeiras coleções cotou as duas peças da sonda — não deu para conferir o plano de corte' };
}

async function sondarComodo() {
  if (!listaMateriaisHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente (ou PRODUTOS_LISTA_MATERIAIS_ENABLED=0) em server/.env — a lista de materiais está desligada; nada a sondar' };
  const base = (process.env.PRODUTOS_API_BASE || 'http://127.0.0.1:3070/api/v1').replace(/\/+$/, '');
  let colecoes = [];
  try {
    const r = await fetch(`${base}/catalogo/colecoes?produto_sku=__auto`, { headers: { 'X-Service-Key': process.env.PRODUTOS_SERVICE_KEY || '' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { rc: 5, msg: `Núcleo: /catalogo/colecoes respondeu HTTP ${r.status} — confira a chave (PRODUTOS_SERVICE_KEY) e o produtos-api` };
    const j = await r.json();
    colecoes = (Array.isArray(j && j.data) ? j.data : []).map((c) => c && c.colecao).filter(Boolean);
  } catch (e) { return { rc: 5, msg: `Núcleo inacessível em ${base} (${e.message})` }; }
  if (!colecoes.length) return { rc: 5, msg: 'Núcleo: nenhuma coleção de rolô no catálogo — não deu para sondar o cômodo da peça' };
  const ANTES = 'cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-100-comodo-e-rolos.sh';
  for (const colecao of colecoes.slice(0, 12)) {
    const data = await buscarListaMateriais([
      { ref: 'sonda:1', pedido: 'PED-SONDA', ambiente: 'PARTE 1', ambiente_peca: 'Sala - 01', qtd: 1, largura: 1.2, altura: 1.6, colecao },
      { ref: 'sonda:2', pedido: 'PED-SONDA', ambiente: 'PARTE 1', ambiente_peca: 'Quarto', qtd: 1, largura: 0.8, altura: 1.6, colecao },
    ]);
    if (!data) return { rc: 5, msg: `Núcleo não respondeu o /lista-materiais (${erroListaMateriais() || 'sem detalhe'})` };
    const par = data.parametros || {};
    if (!('comodo_pela_peca' in par) || !('plano_rolo_a_rolo' in par)) {
      return { rc: 3, msg: `Núcleo ANTERIOR à v14.100 — ele ainda não lê o Ambiente escrito na peça (\`ambiente_peca\`) nem monta o plano rolo a rolo: a Ficha segue com o plano pelo grupo do pedido. Aplique antes, no repo produtos: ${ANTES}` };
    }
    const calculam = (Array.isArray(data.pecas) ? data.pecas : []).filter((p) => p && p.ok !== false).length;
    if (calculam < 2) continue;
    if (par.consumo_tecido_pedido !== true) return { rc: 0, msg: 'Núcleo v14.100 OK — mas o consumo pelo pedido está DESLIGADO no painel do Núcleo (Regras gerais → Parâmetros): sem ele o cômodo da peça e o rolo a rolo não agem' };
    const desligadas = [par.comodo_pela_peca !== true ? '"Plano de corte — o cômodo é o Ambiente escrito na peça"' : null, par.plano_rolo_a_rolo !== true ? '"Plano de corte — rolo a rolo"' : null].filter(Boolean);
    if (desligadas.length) return { rc: 0, msg: `Núcleo v14.100 OK — mas ${desligadas.join(' e ')} ${desligadas.length > 1 ? 'estão DESLIGADAS' : 'está DESLIGADA'} no painel do Núcleo (Regras gerais → Parâmetros)` };
    const pl = (data.plano_tecido || []).find((t) => t && t.pedido === 'PED-SONDA');
    const comodos = pl ? (pl.ambientes || []).map((a) => a.ambiente).join(' · ') : '';
    return { rc: 0, msg: `Núcleo v14.100 OK — "${colecao}": o grupo "PARTE 1" virou os cômodos ${comodos || '(sem plano nesta coleção)'}${pl && (pl.larguras || []).some((l) => l.bobinas != null) ? ', com os rolos contados' : ''}` };
  }
  return { rc: 5, msg: 'Núcleo: nenhuma das 12 primeiras coleções cotou as duas peças da sonda — não deu para conferir o cômodo da peça' };
}

async function sondarCorteSheer() {
  if (!planoCorteHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente em server/.env — o plano de corte pelo Núcleo está desligado; nada a sondar' };
  const base = (process.env.PRODUTOS_API_BASE || 'http://127.0.0.1:3070/api/v1').replace(/\/+$/, '');
  let versao = '';
  try {
    // o /api/health fica ao lado do /api/v1 e diz a versão do produtos-api
    const r = await fetch(`${base.replace(/\/v\d+$/, '')}/health`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { rc: 5, msg: `Núcleo: /health respondeu HTTP ${r.status}` };
    versao = String(((await r.json()) || {}).versao || '');
  } catch (e) { return { rc: 5, msg: `Núcleo inacessível em ${base} (${e.message})` }; }
  const m = /^(\d+)\.(\d+)/.exec(versao);
  if (!m) return { rc: 5, msg: `Núcleo: /health sem versão legível ("${versao}")` };
  // comparação NUMÉRICA (14.101 vem depois de 14.99; como texto viria antes)
  const temARegra = Number(m[1]) > 14 || (Number(m[1]) === 14 && Number(m[2]) >= 101);
  if (!temARegra) return { rc: 3, msg: `Núcleo ANTERIOR à v14.101: está na ${versao} — o plano de corte por peça ainda manda "altura + folga" no tecido sheer. Aplique no produtos: bash deploy/aplicar-v14-101-corte-sheer.sh` };
  // a regra está ligada? (melhor esforço: precisa de uma coleção sheer no catálogo)
  let ligada = null;
  try {
    const r = await fetch(`${base}/catalogo/colecoes?produto_sku=soft_sheer`, { headers: { 'X-Service-Key': process.env.PRODUTOS_SERVICE_KEY || '' }, signal: AbortSignal.timeout(8000) });
    const colecoes = r.ok ? ((await r.json()).data || []).map((c) => c && c.colecao).filter(Boolean) : [];
    for (const colecao of colecoes.slice(0, 6)) {
      const plano = await buscarPlanoCorte([{ ref: 1, produto_sku: 'soft_sheer', colecao, largura: 1.2, altura: 1.6, modo: 'manual', bando: false, box: false }]);
      const linhas = (plano && plano.pecas && plano.pecas[0] && plano.pecas[0].plano && plano.pecas[0].plano.linhas) || [];
      const altura = linhas.find((l) => /^tecido\s+altura$/i.test(String(l.comp || '').trim()));
      if (!altura) continue;
      ligada = altura.regra === 'sheer_dobro';
      break;
    }
  } catch { /* fica sem saber: a versão já basta */ }
  const estado = ligada == null ? 'não deu para conferir se a regra está ligada (sem coleção sheer que corte na sonda)'
    : ligada ? 'regra LIGADA: o tecido sheer sai com 2 × altura + folga do tubo'
      : 'ATENÇÃO: a regra está DESLIGADA no painel do Núcleo (Regras gerais → Parâmetros → "Plano de corte — altura do tecido SHEER") — o plano por peça segue "altura + folga"; os documentos da produção por etapas usam a altura do plano de consumo e avisam';
  return { rc: 0, msg: `Núcleo OK (v${versao}): ${estado}` };
}

// 29/11/2026 — a versão do produtos-api (o /api/health fica ao lado do /api/v1)
async function versaoDoNucleo() {
  const base = (process.env.PRODUTOS_API_BASE || 'http://127.0.0.1:3070/api/v1').replace(/\/+$/, '');
  try {
    const r = await fetch(`${base.replace(/\/v\d+$/, '')}/health`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { base, erro: `Núcleo: /health respondeu HTTP ${r.status}` };
    const versao = String(((await r.json()) || {}).versao || '');
    const m = /^(\d+)\.(\d+)/.exec(versao);
    if (!m) return { base, erro: `Núcleo: /health sem versão legível ("${versao}")` };
    return { base, versao, maior: Number(m[1]), menor: Number(m[2]) };
  } catch (e) { return { base, erro: `Núcleo inacessível em ${base} (${e.message})` }; }
}

/**
 * MARGENS DE PRODUÇÃO — Núcleo v14.104 (29/11/2026): a ponta da barra, a serra, a ponta do rolo, o esquadro da
 * faixa e as faixas do sheer ficam no Núcleo (Regras gerais → Margens de produção) e o PCP as LÊ. Confere a
 * versão e a rota de leitura, e diz os valores em vigor. Saída: 0 = pronto · 3 = Núcleo anterior · 5 = não deu.
 */
async function sondarMargens() {
  if (!planoCorteHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente em server/.env — nada a sondar' };
  const v = await versaoDoNucleo();
  if (v.erro) return { rc: 5, msg: v.erro };
  const tem = v.maior > 14 || (v.maior === 14 && v.menor >= 104); // comparação NUMÉRICA (14.104 vem depois de 14.99)
  if (!tem) return { rc: 3, msg: `Núcleo ANTERIOR à v14.104: está na ${v.versao} — as margens de produção (ponta da barra, serra, ponta do rolo, esquadro, faixas do sheer) ainda não existem lá. No Núcleo: cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-104-margens-producao.sh` };
  const m = await buscarMargensProducao();
  if (!m) return { rc: 3, msg: `Núcleo na ${v.versao}, mas GET /catalogo/margens-producao não respondeu — o processo no ar pode ser o antigo (pm2 restart produtos-api)` };
  const br = (x) => String(x == null ? '—' : x).replace('.', ',');
  const zeradas = !['barra_ponta_cm', 'serra_mm', 'rolo_ponta_cm', 'faixa_esquadro_cm', 'sheer_faixas_cm', 'esquadro_largura_lisa_cm', 'esquadro_largura_sheer_cm'].some((k) => Number(m[k]) > 0);
  // v14.105 — o esquadro da LARGURA do rolo (só aparece quando o Núcleo no ar já o tem)
  const largura = m.esquadro_largura_lisa_cm != null || m.esquadro_largura_sheer_cm != null
    ? ` · esquadro da largura do rolo: lisos ${br(m.esquadro_largura_lisa_cm)} cm, sheer ${br(m.esquadro_largura_sheer_cm)} cm` : '';
  return {
    rc: 0,
    msg: `Núcleo v${v.versao} — margens de produção: ponta da barra ${br(m.barra_ponta_cm)} cm · serra ${br(m.serra_mm)} mm · ponta do rolo ${br(m.rolo_ponta_cm)} cm · corte entre mantas ${br(m.faixa_esquadro_cm)} cm · faixas do sheer ${br(m.sheer_faixas_cm)} cm${largura}${zeradas ? ' — TODAS EM ZERO: o plano conta a barra e o rolo inteiros até serem preenchidas (Motor de cálculo → Regras gerais → Margens de produção)' : ''}`,
  };
}

/**
 * PLANO DE CORTE POR ROLO FÍSICO — Núcleo v14.106 (07/12/2026): o PCP manda os rolos do estoque de tecido
 * (`rolos` no POST /lista-materiais) e o Núcleo planeja com eles — o cômodo inteiro num rolo, o cômodo maior que
 * um rolo dividido só entre rolos iguais (sozinho ou pela escolha do PCP, `rolo_fixo`), a manta do sheer múltipla
 * do passo das faixas. Saída: 0 = pronto · 3 = Núcleo anterior à v14.106 · 5 = não deu.
 */
async function sondarRolosFisicos() {
  if (!listaMateriaisHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente em server/.env — nada a sondar' };
  const v = await versaoDoNucleo();
  if (v.erro) return { rc: 5, msg: v.erro };
  const tem = v.maior > 14 || (v.maior === 14 && v.menor >= 106); // comparação NUMÉRICA (14.106 vem depois de 14.99)
  if (!tem) return { rc: 3, msg: `Núcleo ANTERIOR à v14.106: está na ${v.versao} — o plano de corte por ROLO FÍSICO (rolos do estoque, cômodo no mesmo rolo, faixas do sheer) ainda não existe lá. No Núcleo: cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-106-rolo-fisico.sh` };
  const d = await buscarListaMateriais([{ ref: 'sonda-rolos' }], { rolos: [] });
  const p = d && d.parametros;
  if (!p) return { rc: 5, msg: `Núcleo na ${v.versao}, mas POST /lista-materiais não respondeu (${erroListaMateriais() || 'sem resposta'})` };
  if (!('comodo_no_mesmo_rolo' in p)) return { rc: 3, msg: `Núcleo na ${v.versao}, mas a lista de materiais não traz a regra do rolo físico — o processo no ar é o antigo (no Núcleo: pm2 restart produtos-api)` };
  const base = p.consumo_tecido_pedido && p.plano_rolo_a_rolo;
  const estado = !base
    ? 'ATENÇÃO: o consumo pelo pedido ou o plano rolo a rolo está DESLIGADO no painel do Núcleo — sem eles o plano não sai por rolo físico'
    : p.comodo_no_mesmo_rolo
      ? 'o cômodo inteiro sai do mesmo rolo (regra LIGADA)'
      : 'ATENÇÃO: "o cômodo inteiro sai do mesmo rolo físico" está DESLIGADA no painel do Núcleo (Regras gerais → Parâmetros) — os rolos do estoque são usados, mas um cômodo pode sair de mais de um rolo';
  return { rc: 0, msg: `Núcleo v${v.versao} — plano de corte por rolo físico: ${estado}` };
}

/**
 * SHEER com a folga do tubo nas DUAS camadas — Núcleo v14.107 (08/12/2026): o corte do tecido sheer é
 * (altura + folga do tubo) × 2 no plano de corte e no plano de consumo. Saída: 0 = pronto · 3 = Núcleo
 * anterior à v14.107 · 5 = não deu.
 */
async function sondarFolgaSheer() {
  if (!listaMateriaisHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente em server/.env — nada a sondar' };
  const v = await versaoDoNucleo();
  if (v.erro) return { rc: 5, msg: v.erro };
  const tem = v.maior > 14 || (v.maior === 14 && v.menor >= 107); // comparação NUMÉRICA (14.107 vem depois de 14.99)
  if (!tem) return { rc: 3, msg: `Núcleo ANTERIOR à v14.107: está na ${v.versao} — o corte do sheer ainda é 2 × altura + folga. No Núcleo: cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-107-corte-sheer-folga.sh` };
  const d = await buscarListaMateriais([{ ref: 'sonda-folga-sheer' }]);
  const p = d && d.parametros;
  if (!p) return { rc: 5, msg: `Núcleo na ${v.versao}, mas POST /lista-materiais não respondeu (${erroListaMateriais() || 'sem resposta'})` };
  if (!('corte_sheer_folga_dobrada' in p)) return { rc: 3, msg: `Núcleo na ${v.versao}, mas a lista de materiais não traz a regra do sheer — o processo no ar é o antigo (no Núcleo: pm2 restart produtos-api)` };
  return { rc: 0, msg: `Núcleo v${v.versao} — corte do sheer: ${p.corte_sheer_folga_dobrada ? '(altura + folga do tubo) × 2 (regra LIGADA)' : 'ATENÇÃO: a regra "(altura + folga) × 2" está DESLIGADA no painel do Núcleo (Regras gerais → Parâmetros) — o corte segue 2 × altura + folga'}` };
}

/**
 * ESQUADRO DA LARGURA do rolo — Núcleo v14.105 (30/11/2026): a margem que se corta nas duas laterais do rolo para
 * esquadrejar (lisos e sheer têm o seu valor). O documento "Corte do tecido" desenha as tiras laterais e diz a
 * largura útil de cada rolo. Saída: 0 = pronto · 3 = Núcleo anterior à v14.105 · 5 = não deu.
 */
async function sondarEsquadroLargura() {
  if (!planoCorteHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente em server/.env — nada a sondar' };
  const v = await versaoDoNucleo();
  if (v.erro) return { rc: 5, msg: v.erro };
  const tem = v.maior > 14 || (v.maior === 14 && v.menor >= 105); // comparação NUMÉRICA (14.105 vem depois de 14.99)
  if (!tem) return { rc: 3, msg: `Núcleo ANTERIOR à v14.105: está na ${v.versao} — o esquadro da LARGURA do rolo ainda não existe lá. No Núcleo: cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-105-esquadro-largura.sh` };
  const m = await buscarMargensProducao();
  if (!m) return { rc: 3, msg: `Núcleo na ${v.versao}, mas GET /catalogo/margens-producao não respondeu — o processo no ar pode ser o antigo (pm2 restart produtos-api)` };
  if (m.esquadro_largura_lisa_cm == null || m.esquadro_largura_sheer_cm == null) return { rc: 3, msg: `Núcleo na ${v.versao}, mas as margens não trazem o esquadro da largura — o processo no ar é o antigo (pm2 restart produtos-api)` };
  const br = (x) => String(x == null ? '—' : x).replace('.', ',');
  const zerado = !(Number(m.esquadro_largura_lisa_cm) > 0) && !(Number(m.esquadro_largura_sheer_cm) > 0);
  return {
    rc: 0,
    msg: `Núcleo v${v.versao} — esquadro da largura do rolo: lisos ${br(m.esquadro_largura_lisa_cm)} cm · sheer ${br(m.esquadro_largura_sheer_cm)} cm${zerado ? ' — EM ZERO: o plano usa a largura inteira do rolo até ser preenchido (Motor de cálculo → Regras gerais → Margens de produção)' : ''}`,
  };
}

async function sondarSemTrilhoPlus() {
  if (!planoCorteHabilitado()) return { rc: 5, msg: 'Núcleo: PRODUTOS_SERVICE_KEY ausente em server/.env — o plano de corte pelo Núcleo está desligado; nada a sondar' };
  const v = await versaoDoNucleo();
  if (v.erro) return { rc: 5, msg: v.erro };
  // comparação NUMÉRICA (14.103 vem depois de 14.99; como texto viria antes)
  const temARegra = v.maior > 14 || (v.maior === 14 && v.menor >= 103);
  if (!temARegra) return { rc: 3, msg: `Núcleo ANTERIOR à v14.103: está na ${v.versao} — a Soft lisa SEM trilho plus ainda sai pela variante "com Trilho Plus" (a peça acharia a Estrutura errada no PCP). Aplique no produtos: bash deploy/aplicar-v14-103-corte-sem-trilho-plus.sh` };
  // a regra está ligada? (melhor esforço: precisa de uma coleção da Soft no catálogo)
  let ligada = null;
  try {
    const r = await fetch(`${v.base}/catalogo/colecoes?produto_sku=soft`, { headers: { 'X-Service-Key': process.env.PRODUTOS_SERVICE_KEY || '' }, signal: AbortSignal.timeout(8000) });
    const colecoes = r.ok ? ((await r.json()).data || []).map((c) => c && c.colecao).filter(Boolean) : [];
    for (const colecao of colecoes.slice(0, 6)) {
      const plano = await buscarPlanoCorte([{ ref: 1, produto_sku: 'soft', colecao, largura: 1.2, altura: 1.6, modo: 'manual', bando: false, box: false, trilho_plus: false }]);
      const p = plano && plano.pecas && plano.pecas[0];
      if (!p || p.ok === false || !('trilho_plus_efetivo' in p)) continue;
      if (p.trilho_plus_efetivo !== false) continue;   // nesta coleção a Soft leva a barra (cadastro) — não serve de sonda
      ligada = p.sem_trilho_plus === true;
      break;
    }
  } catch { /* fica sem saber: a versão já basta */ }
  const estado = ligada == null ? 'não deu para conferir se a regra está ligada (sem peça da Soft sem trilho plus que corte na sonda)'
    : ligada ? 'regra LIGADA: a peça de rolô sem a barra estabilizadora não corta "Trilho Plus" (a Soft lisa sai pela variante "sem Trilho Plus")'
      : 'ATENÇÃO: a regra está DESLIGADA no painel do Núcleo (Regras gerais → Parâmetros → "Plano de corte — peça sem TRILHO PLUS") — a Soft lisa sem trilho plus segue pela variante "com Trilho Plus"; no PCP, escolha a Estrutura "Sem Plus" no item, ou ligue a regra';
  return { rc: 0, msg: `Núcleo OK (v${v.versao}): ${estado}` };
}

async function sondarComercial() {
  if (!comercialConfigurado()) return { rc: 5, msg: 'Comercial: COMERCIAL_API_BASE/COMERCIAL_SERVICE_KEY ausentes em server/.env — nada a sondar' };
  const { rows } = await q(`SELECT pedido, comercial_id FROM pcp_pedido_info WHERE comercial_id IS NOT NULL ORDER BY updated_at DESC LIMIT 5`);
  if (!rows.length) return { rc: 5, msg: 'Comercial: nenhum pedido liberado na fila (pcp_pedido_info vazia) — não deu para sondar; a 1ª liberação já traz a informação se o Comercial estiver na v2.140.1' };
  let ultimoErro = null;
  for (const r of rows) {
    let det;
    try { det = await chamar('GET', `/pedidos/${encodeURIComponent(r.comercial_id)}`); } catch (e) { ultimoErro = e.message; continue; }
    const pecas = (Array.isArray(det && det.itens) ? det.itens : []).filter((i) => i && i.isAcessorio !== true);
    if (!pecas.length) continue;
    if (pecas.some((i) => i.nucleoCotacao && typeof i.nucleoCotacao === 'object')) return { rc: 0, msg: `Comercial v2.140.1 OK — os itens do ${r.pedido} trazem nucleoCotacao` };
    return { rc: 4, msg: `Comercial ANTERIOR à v2.140.1 — os itens do ${r.pedido} não trazem nucleoCotacao. Aplique antes, no repo agenda-consultores: cd /var/www/agenda/agenda-consultores && git pull --ff-only origin claude/trusting-johnson-K7jQ7 && bash deploy/aplicar-v2.140.1.sh` };
  }
  return { rc: 5, msg: `Comercial: não deu para ler um pedido da fila (${ultimoErro || 'pedidos sem peças'})` };
}

// 29/11/2026 — o LOTE DE PRODUÇÃO de um pedido e o cadastro que ele usa, em resumo (só leitura)
async function resumoDoLote(pedidoPedido) {
  const { carregarProducaoCfg } = await import('../src/producao-pedido.js');
  const { setoresDeCorte, oQueOSetorCorta } = await import('../src/producao.js');
  const { roteirosDasLinhas } = await import('../src/roteiro.js');
  const cfg = await carregarProducaoCfg();
  const { rows: setores } = await q('SELECT id, nome, ordem, ordem_corte FROM pcp_setores WHERE ativo = TRUE ORDER BY ordem, id');
  const sc = setoresDeCorte(setores, cfg.setores_de_corte);
  const { rows: [est] } = await q(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE jsonb_typeof(variantes_nucleo) = 'array' AND jsonb_array_length(variantes_nucleo) > 0)::int AS com_variante,
      count(*) FILTER (WHERE jsonb_typeof(roteiro) = 'array' AND jsonb_array_length(roteiro) > 0)::int AS com_roteiro
    FROM pcp_produtos WHERE ativo`);
  const { rows: [mot] } = await q('SELECT count(*) FILTER (WHERE ativo)::int AS ativos FROM pcp_motivos_desvio');
  const { rows: [emi] } = await q('SELECT count(DISTINCT pedido)::int AS pedidos, count(*)::int AS versoes FROM pcp_producao_emissoes');
  const { rows: [con] } = await q('SELECT count(*)::int AS linhas, count(DISTINCT pedido)::int AS pedidos FROM pcp_consumo_real');
  const nomeSeq = (s) => (s === 'pedido' ? 'o pedido inteiro (uma largura de rolo / um perfil por vez)' : 'por rodadas de parte (na ordem de entrega)');
  console.log('  CADASTRO E PARÂMETROS DA PRODUÇÃO');
  console.log(`    · cortes pelos: ${cfg.fonte_cortes === 'nucleo' ? 'plano de corte do NÚCLEO (peça a peça)' : 'ESTRUTURA DO PRODUTO do PCP, conferidos com o Núcleo'} · sequência do corte (padrão da fábrica): ${nomeSeq(cfg.sequencia_de_corte)}`);
  // 09/12/2026 — a mesma sequência de peças em todos os perfis (e quem dá a ordem)
  console.log(`    · corte dos perfis: ${cfg.perfis_mesma_sequencia === false ? 'cada perfil no seu melhor encaixe (a mesma sequência DESLIGADA)' : `a MESMA sequência de peças em todos os perfis — dá a ordem: ${cfg.perfil_guia ? `«${cfg.perfil_guia}» (Parâmetros; o pedido sem ele usa o automático)` : 'o perfil que custa menos barras a mais (automático)'}`}`);
  console.log(`    · Estruturas ativas: ${est.total} — ${est.com_variante} ligadas a uma variante do plano de corte do Núcleo`);
  console.log(`    · setores de CORTE: ${sc.nomes.length ? sc.nomes.join(', ') + (sc.pelo === 'parametro' ? ' (definidos nos Parâmetros)' : sc.pelo === 'cadastro' ? ' (marcados no cadastro de Setores)' : ' (reconhecidos pelo NOME — confirme nos Parâmetros)') : 'NENHUM — sem eles a Montagem não sabe quando o corte de uma parte terminou (Planejado × consumido → Parâmetros)'}`);
  // 30/11/2026 — o que cada setor de corte corta (pelo nome) e a regra da "peça cortada" que libera a montagem
  if (sc.nomes.length) {
    const de = (tipo) => sc.nomes.filter((n) => oQueOSetorCorta(n) === tipo);
    const frases = [
      de('tecido').length ? `TECIDO em ${de('tecido').join(', ')}` : '',
      de('perfis').length ? `PERFIS em ${de('perfis').join(', ')}` : '',
      de('tudo').length ? `${de('tudo').join(', ')} = ${de('tudo').length > 1 ? 'cortam' : 'corta'} o que a peça levar (célula de um produto, ou corte geral)` : '',
    ].filter(Boolean);
    console.log(`      o que cada um corta (pelo nome): ${frases.join(' · ')}`);
    console.log(`      ROTEIRO cadastrado em ${est.com_roteiro} de ${est.total} Estrutura(s): COM o roteiro, a peça conta como cortada com todos os setores de corte do roteiro dela concluídos; SEM roteiro, com UM setor de corte para o tecido e UM para os perfis (a peça de rolô não passa pela célula de outro produto).`);
  }
  const linhasDoRoteiro = (await roteirosDasLinhas(q)).filter((x) => x.nomes.length);
  if (linhasDoRoteiro.length) {
    console.log(`    · peças SEM Estrutura (pelo Núcleo) — o caminho por linha: ${linhasDoRoteiro.map((x) => `${x.linha}: ${x.setores.join(' → ') || 'qualquer setor'}`).join(' · ')}`);
    for (const x of linhasDoRoteiro.filter((y) => y.faltam.length)) {
      console.log(`      ATENÇÃO: o caminho da linha "${x.linha}" cita ${x.faltam.map((n) => `"${n}"`).join(', ')}, que não existe no cadastro de setores — a bipagem recusa a peça dessa linha fora de: ${x.setores.join(' → ') || '(sem restrição)'}.`);
    }
  }
  console.log(`    · tolerância do consumo: tecido ${cfg.consumo.tolerancia_pct.tecido}% · perfis ${cfg.consumo.tolerancia_pct.perfil}% · componentes ${cfg.consumo.tolerancia_pct.componente}% — motivo ${cfg.consumo.exigir_motivo ? 'obrigatório' : 'opcional'} acima dela · ${mot.ativos} motivo(s) de desvio ativos`);
  console.log(`    · planos emitidos: ${emi.pedidos} pedido(s), ${emi.versoes} versão(ões) · apontamentos de consumo: ${con.linhas} linha(s) em ${con.pedidos} pedido(s)`);
  // as ETIQUETAS: o documento do lote que as etiquetas de cada setor seguem (29/11/2026)
  const { sequenciaDoSetor, sequenciasDoPlano, rodadasDoPlano, NOME_DA_SEQUENCIA, COMO_DA_SEQUENCIA } = await import('../src/sequencia-plano.js');
  const doSetor = setores.map((x) => ({ nome: x.nome, ...sequenciaDoSetor(x, { cfg, setores }) }));
  console.log(`    · ETIQUETAS — ${cfg.etiquetas.sequencia === 'pedido' ? 'na ORDEM DOS ITENS do pedido (parâmetro da fábrica)' : 'na SEQUÊNCIA DO PLANO, o documento de cada setor'}: ${doSetor.map((x) => `${x.nome} → ${NOME_DA_SEQUENCIA[x.tipo].toLowerCase()}${x.origem === 'automatico' ? '' : ' (definido nos Parâmetros)'}`).join(' · ') || 'nenhum setor ativo'}`);
  if (cfg.etiquetas.sequencia !== 'pedido' && doSetor.length && !doSetor.some((x) => x.tipo === 'tecido')) {
    console.log('      ATENÇÃO: nenhum setor ficou com a sequência do CORTE DO TECIDO — diga qual setor corta o tecido em PCP > Planejado × consumido > Parâmetros > Etiquetas.');
  }
  let pedido = pedidoPedido;
  if (!pedido) {
    const { rows } = await q(`SELECT i.pedido FROM pcp_itens i JOIN pcp_pecas pp ON pp.item_id = i.id
      WHERE i.conclusao IS NULL AND btrim(COALESCE(i.pedido, '')) <> ''
      GROUP BY i.pedido ORDER BY count(*) DESC, max(i.id) DESC LIMIT 1`);
    pedido = rows[0] ? rows[0].pedido : null;
  }
  if (!pedido) { console.log('  nenhum pedido aberto na fila — o lote da 1ª liberação já sai pelas regras novas.'); return; }
  const { producaoDoPedido } = await import('../src/producao-pedido.js');
  const d = await producaoDoPedido(pedido);
  const c = d.conferencia || {};
  const l = c.linhas || {};
  console.log(`  LOTE DO ${pedido}: ${d.resumo.itens} item(ns), ${d.resumo.pecas} peça(s) — ${d.por_partes.ativo ? `POR PARTES (${d.resumo.partes})` : 'pedido inteiro'} · sequência: ${nomeSeq(d.sequencia)}`);
  console.log(`    · cortes: ${c.com_estrutura ?? 0} de ${c.pecas ?? d.resumo.pecas} peça(s) pela Estrutura do PCP${(c.sem_estrutura || []).length ? ` — ${(c.sem_estrutura || []).length} grupo(s) SEM Estrutura (saem pelo Núcleo)` : ''} · conferência com o Núcleo: ${l.comparadas ?? 0} medida(s), ${l.iguais ?? 0} iguais, ${l.diferentes ?? 0} diferentes, ${l.so_estrutura ?? 0} só no PCP, ${l.so_nucleo ?? 0} só no Núcleo`);
  // (15/12/2026) as rodadas como o papel as numera — só o que FALTA cortar (o já cortado não ocupa rodada)
  const rd = rodadasDoPlano(d);
  if (rd.length) console.log(`    · rodadas do corte (só o que falta cortar): ${rd.length} — ${rd.slice(0, 10).map((r, i) => `${i + 1}ª ${r.parte || 'pedido'}`).join(' · ')}${rd.length > 10 ? '…' : ''}`);
  const sep = d.separacao || {};
  console.log(`    · separação: ${(sep.producao || []).length} componente(s) de PRODUÇÃO (descem com o lote) · ${(sep.instalacao || []).length} material(is) de INSTALAÇÃO (separados só na entrega)`);
  const { rows: [ult] } = await q('SELECT versao, origem, created_at FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [pedido]);
  console.log(`    · plano: ${ult ? `EMITIDO — versão ${ult.versao} (${ult.origem}), em ${new Date(ult.created_at).toLocaleString('pt-BR')}` : 'ainda não emitido (a 1ª impressão de um documento emite a versão 1)'}`);
  // as primeiras etiquetas do corte, na ordem em que saem (a das linhas do documento Corte do tecido)
  const seqs = sequenciasDoPlano(d);
  if (seqs.tem.tecido) {
    const etq = new Map(d.pecas.map((x) => [x.id, x.etiqueta || `item ${x.item_seq} #${x.numero}`]));
    console.log(`    · etiquetas do corte, na ordem do documento (${COMO_DA_SEQUENCIA.tecido}): ${seqs.tecido.slice(0, 6).map((x) => etq.get(x.id)).join(' → ')}${seqs.total > 6 ? ` → … (${seqs.total})` : ''}`);
  } else console.log('    · etiquetas: este pedido não tem plano de corte de tecido por rolo — saem na ordem dos itens.');
  for (const a of (d.avisos || []).slice(0, 6)) console.log(`    · ${a.texto}`);
}

/** 08/12/2026 — MATERIAIS DAS ESTRUTURAS (só lê): as sugestões de nomes parecidos (a mesma peça escrita de jeitos
 *  diferentes) e os cortes que saem da barra de OUTRO corte — o "Base Duo" do sheer saindo das barras de "Base
 *  Quadrada Baixa" foi isso. Quem corrige é o PCP, na tela (Estrutura do Produto → Materiais das estruturas). */
async function resumoDosMateriais() {
  const { materiaisDasEstruturas, gruposDeNomesParecidos, chaveMaterial, nomesParecidos, chaveDoParDistinto } = await import('../src/estrutura-peca.js');
  const { rows } = await q('SELECT id, nome, ativo, cortes, componentes FROM pcp_produtos ORDER BY id');
  const ests = rows.map((r) => ({ id: r.id, nome: r.nome, ativo: r.ativo !== false, cortes: Array.isArray(r.cortes) ? r.cortes : [], componentes: Array.isArray(r.componentes) ? r.componentes : [] }));
  const m = materiaisDasEstruturas(ests);
  let distintos = new Set();
  try {
    const c = await q("SELECT valor FROM pcp_config WHERE chave = 'materiais_distintos'");
    const v = c.rows[0] ? JSON.parse(c.rows[0].valor) : [];
    // os pares "não são a mesma peça" ({ tipo, a, b } desde 09/12/2026; antes, a chave em texto "tipo|a|b")
    if (Array.isArray(v)) {
      distintos = new Set(v.map((x) => {
        if (x && typeof x === 'object') return chaveDoParDistinto(x.tipo, x.a, x.b);
        const [t, a, b] = String(x).split('|'); return chaveDoParDistinto(t, a, b);
      }));
    }
  } catch (e) { /* sem a configuração: nenhum par ignorado */ }
  const lista = (xs) => xs.map((x) => `«${x.nome}» (${x.estruturas})`).join(' ~ ');
  // `onde`: dois nomes juntos numa mesma Estrutura são peças diferentes ali (a mesma regra da tela)
  const gp = gruposDeNomesParecidos(m.perfis.map((x) => ({ nome: x.corte, estruturas: x.estruturas, onde: x.onde })), 'perfil', distintos);
  const gc = gruposDeNomesParecidos(m.componentes.map((x) => ({ nome: x.nome, estruturas: x.estruturas, onde: x.onde })), 'componente', distintos);
  console.log(`  ${ests.filter((e) => e.ativo).length} Estrutura(s) ativa(s) · ${m.perfis.length} corte(s) de barra · ${m.componentes.length} componente(s)`);
  console.log(`  nomes parecidos — a mesma peça? (Juntar ou "Não são a mesma peça" na tela): ${gp.length + gc.length} grupo(s)`);
  for (const g of gp) console.log(`    corte de barra: ${lista(g.nomes)}`);
  for (const g of gc) console.log(`    componente:     ${lista(g.nomes)}`);
  const nomesDeCorte = new Map(m.perfis.map((x) => [chaveMaterial(x.corte), x]));
  const deOutra = m.perfis.filter((x) => x.perfil && chaveMaterial(x.perfil) !== chaveMaterial(x.corte));
  console.log(`  cortes que saem da barra de OUTRO material: ${deOutra.length}${m.perfis.some((x) => x.misto) ? ` · com material diferente entre as Estruturas: ${m.perfis.filter((x) => x.misto).length}` : ''}`);
  for (const x of deOutra) {
    const dono = nomesDeCorte.get(chaveMaterial(x.perfil));
    const atencao = dono && !nomesParecidos(x.corte, x.perfil);
    console.log(`    ${atencao ? 'ATENÇÃO ' : ''}«${x.corte}» (${x.estruturas} Estrutura(s)) sai das barras de «${x.perfil}»${atencao ? ` — que é o nome de OUTRO corte (${dono.estruturas} Estrutura(s)), de nome que não é parecido: confira` : ''}`);
  }
  for (const x of m.perfis.filter((y) => y.misto)) console.log(`    «${x.corte}»: o material está diferente entre as Estruturas (${(x.perfil_varios || []).join(' / ')})`);
  try {
    const h = await q('SELECT count(*)::int AS n, count(*) FILTER (WHERE desfeita_em IS NULL)::int AS ativas FROM pcp_estrutura_mudancas');
    console.log(`  histórico de mudanças em massa: ${h.rows[0].n} (${h.rows[0].ativas} de pé)`);
  } catch (e) { console.log('  histórico de mudanças em massa: (tabela ainda não criada — o boot desta versão cria)'); }
}

let rc = 0;
try {
  if (args.includes('--sonda-folga-sheer')) {
    const n = await sondarFolgaSheer();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--sonda-rolos')) {
    const n = await sondarRolosFisicos();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--sonda-esquadro-largura')) {
    const n = await sondarEsquadroLargura();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--sonda-margens')) {
    const n = await sondarMargens();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--sonda-sem-trilho-plus')) {
    const n = await sondarSemTrilhoPlus();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--lote')) {
    await resumoDoLote(arg('--pedido'));
  } else if (args.includes('--materiais')) {
    await resumoDosMateriais();
  } else if (args.includes('--sonda-corte-sheer')) {
    const n = await sondarCorteSheer();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--sonda-comodo')) {
    const n = await sondarComodo();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--sonda-plano')) {
    const n = await sondarPlano();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    rc = n.rc;
  } else if (args.includes('--producao')) {
    // 27/11/2026 — os documentos da produção por etapas de um pedido, em resumo
    let pedido = arg('--pedido');
    if (!pedido) {
      const { rows } = await q(`SELECT i.pedido FROM pcp_itens i JOIN pcp_pecas pp ON pp.item_id = i.id
        WHERE i.conclusao IS NULL AND i.spec_nucleo IS NOT NULL AND btrim(COALESCE(i.pedido, '')) <> ''
        GROUP BY i.pedido ORDER BY count(*) DESC, max(i.id) DESC LIMIT 1`);
      pedido = rows[0] ? rows[0].pedido : null;
    }
    if (!pedido) console.log('  nenhum pedido aberto com a especificação da venda na fila — nada a conferir.');
    else {
      const { producaoDoPedido } = await import('../src/producao-pedido.js');
      const d = await producaoDoPedido(pedido);
      const m2 = (v) => Number(v || 0).toFixed(2).replace('.', ',');
      const como = d.por_partes.forcado == null ? 'automático' : 'definido pelo PCP';
      console.log(`  ${pedido}: ${d.resumo.itens} item(ns), ${d.resumo.pecas} peça(s) — ${d.por_partes.ativo ? `POR PARTES (${d.resumo.partes}; ${como})` : `pedido inteiro (${como})`}`);
      for (const t of d.tecido) for (const l of t.larguras) console.log(`    ✂ ${t.colecao}${t.cor ? ' · ' + t.cor : ''} — rolo de ${m2(l.largura_rolo)} m: ${m2(l.metros)} m${l.n_rolos != null ? ` em ${l.n_rolos} rolo(s) de ${m2(l.metros_rolo)} m` : ''} · ${l.faixas} faixa(s) · ${l.pecas} peça(s)`);
      if (!d.tecido.length) console.log('    ✂ sem plano de corte do tecido');
      console.log(`    ▭ perfis: ${d.perfis.length ? `${d.perfis.map((x) => `${x.perfil} ${x.n_barras}`).join(' · ')} barra(s)` : 'nenhum corte de perfil'}`);
      // 09/12/2026 — a mesma sequência de peças em todos os perfis
      const sq = d.sequencia_dos_perfis;
      if (sq && sq.guia) console.log(`    ⇉ a mesma sequência nos perfis: «${sq.guia}» dá a ordem (${sq.origem === 'parametro' ? 'escolhido nos Parâmetros' : 'o que custa menos barras a mais'}); ${sq.perfis_que_seguem} perfil(is) seguem — ${sq.barras_a_mais} barra(s) a mais que o melhor encaixe de cada um`);
      else if (sq && sq.ligada === false) console.log('    ⇉ a mesma sequência nos perfis: DESLIGADA nos Parâmetros (cada perfil no seu melhor encaixe)');
      if (d.por_partes.ativo) console.log(`    ▣ partes: ${d.partes.map((p) => `${p.parte} ${p.andamento.embaladas}/${p.pecas}${p.andamento.pronta ? ' PRONTA' : ''}`).join(' · ')}`);
      for (const a of d.avisos.slice(0, 6)) console.log(`    · ${a.texto}`);
    }
  } else if (args.includes('--sonda')) {
    const n = await sondarNucleo();
    const c = await sondarComercial();
    console.log(`  ${n.rc === 0 ? '✓' : n.rc === 5 ? '?' : '✗'} ${n.msg}`);
    console.log(`  ${c.rc === 0 ? '✓' : c.rc === 5 ? '?' : '✗'} ${c.msg}`);
    rc = n.rc === 3 ? 3 : c.rc === 4 ? 4 : (n.rc === 5 || c.rc === 5) ? 5 : 0;
  } else {
    let pedido = arg('--pedido');
    if (!pedido) {
      const { rows } = await q(`SELECT i.pedido FROM pcp_itens i WHERE i.spec_nucleo IS NOT NULL AND i.conclusao IS NULL AND btrim(COALESCE(i.pedido, '')) <> '' ORDER BY i.id DESC LIMIT 1`);
      pedido = rows[0] ? rows[0].pedido : null;
    }
    if (!pedido) console.log('  nenhum pedido aberto com a especificação da venda na fila — nada a conferir (a 1ª liberação já sai pela regra nova).');
    else {
      const lm = await listaMateriaisDosPedidos([pedido]);
      if (!lm.habilitado || !lm.data) console.log(`  ${pedido}: lista indisponível — ${lm.motivo}`);
      else {
        const t = lm.data.totais || {};
        const trocas = Object.values(lm.por_item).filter((x) => x.so_tecido).length;
        console.log(`  ${pedido}: ${lm.itens} item(ns), ${lm.pecas} peça(s) — calculam ${t.pecas_ok}, não calculam ${t.pecas_erro}; pela reserva (códigos gravados na venda) ${lm.reservas.length}; itens sem "como foi cotada" ${lm.itens_sem_cotacao.length}; trocas de tela ${trocas}`);
        // 26/11/2026 — plano de corte do tecido (Núcleo v14.98) e ambientes das peças
        const planos = Array.isArray(lm.data.plano_tecido) ? lm.data.plano_tecido : null;
        const ambs = new Set((lm.data.pecas || []).map((p) => String(p.ambiente || '').trim()).filter(Boolean));
        const m2 = (v) => Number(v || 0).toFixed(2).replace('.', ',');
        if (planos === null) console.log('    · plano de corte do tecido: o Núcleo é anterior à v14.98 (sem plano_tecido)');
        else if (!planos.length) console.log('    · plano de corte do tecido: nenhum (regra desligada no painel do Núcleo, ou o pedido não tem peça de rolô que aninha)');
        else for (const t of planos) console.log(`    ✂ ${t.colecao}${t.cor ? ' · ' + t.cor : ''}: ${(t.rolos || []).map((r, ri) => `rolo ${m2(r.largura_rolo)} m × ${m2(r.comprimento)} m${(t.larguras || [])[ri] && (t.larguras || [])[ri].bobinas != null ? ` em ${(t.larguras || [])[ri].bobinas} rolo(s) de ${m2((t.larguras || [])[ri].metros_bobina)} m` : ''}`).join(' + ')} — ${(t.ambientes || []).length} ${t.comodo_pela_peca ? 'cômodo(s)' : 'ambiente(s)'}${(t.ambientes_parecidos || []).length ? ` · ⚠ ${t.ambientes_parecidos.length} grupo(s) de nomes parecidos em larguras diferentes` : ''}`);
        // 27/11/2026 — de onde vem o ambiente de cada item (o cômodo escrito na peça × o grupo do pedido)
        const { rows: origens } = await q(`SELECT COALESCE(ambiente_origem, 'nao_relido') AS o, count(*)::int AS n FROM pcp_itens WHERE pedido = $1 GROUP BY 1`, [pedido]);
        const nOrigem = (o) => (origens.find((x) => x.o === o) || { n: 0 }).n;
        console.log(`    · ambiente dos itens: ${nOrigem('peca')} com o cômodo escrito na peça · ${nOrigem('bloco')} pelo grupo do pedido${nOrigem('nao_relido') ? ` · ${nOrigem('nao_relido')} ainda não relido(s) no Comercial (rode: node bin/completar-ambiente.js --pedido ${pedido})` : ''}`);
        const porComodo = (planos || []).some((t) => t && t.comodo_pela_peca);
        console.log(`    · ${porComodo ? 'grupos do pedido nas peças' : 'ambientes nas peças'}: ${ambs.size ? [...ambs].slice(0, 8).join(', ') + (ambs.size > 8 ? '…' : '') : 'NENHUM (as peças estão sem ambiente — rode: node bin/completar-ambiente.js)'}`);
        for (const pc of (lm.data.pecas || []).filter((p) => p.ok === false).slice(0, 5)) console.log(`    ✗ peça ${pc.ref}: ${pc.motivo || pc.error}`);
        for (const a of lm.avisos.slice(0, 6)) console.log(`    · ${a}`);
      }
    }
  }
} catch (e) {
  console.error('ERRO:', e.message);
  rc = 1;
}
await pool.end();
process.exit(rc);
