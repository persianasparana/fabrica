/**
 * Integração com o COMERCIAL (Agenda :3010) — ciclo do pedido, Fase B (PCP).
 * Ver agenda-consultores/docs/CICLO-DO-PEDIDO.md.
 *
 * O PCP avalia os pedidos APROVADOS NO FINANCEIRO (status EM_ANALISE_PCP):
 *   - DEVOLVER  → volta ao vendedor com o motivo (o que corrigir na spec);
 *                 os valores permanecem travados no Comercial.
 *   - LIBERAR   → pedido vira LIBERADO_PRODUCAO e os itens são IMPORTADOS
 *                 automaticamente para a fila de produção do PCP (idempotente:
 *                 se a fila já tem itens do PED-…, não duplica).
 * Depois, a produção avança o estado federado (EM_PRODUCAO → EMBALADO →
 * NA_EXPEDICAO) por aqui também. A fonte da verdade do pedido é o Comercial;
 * a fila interna do PCP (pcp_itens/pecas/bipagem) segue soberana na fábrica.
 *
 * Auth serviço-a-serviço por X-Service-Key (ADR-0008): COMERCIAL_SERVICE_KEY
 * deve ser IDÊNTICA ao SERVICE_API_KEY do .env do Comercial.
 */
import { Router } from 'express';
import { requireAuth, requireCsrf, requirePerm, audit } from '../auth.js';
import { dataDoPedidoComercial } from '../entrega.js'; // 30/11/2026 — data de entrega do Comercial
import { q } from '../db.js';
import { ah, HttpError } from '../util.js';
import { inserirItem, emTransacao } from './pcp.js';
import { regrasAtivas, selecionarEstrutura, contextoDeSpec, categoriasPorColecao } from '../estrutura-regras.js';
// Cliente HTTP compartilhado (também usado pelos avanços automáticos do ciclo)
import { chamar, baixarBinario } from '../comercial-client.js';
// P0 do planejamento (06/11/2026): a peça do PCP guarda a spec COMO FOI VENDIDA
import { specDoItemComercial, semEstruturaLocal, linhaDoSku, ambienteDaPecaComercial } from '../nucleo-spec.js';

const r = Router();
r.use(requireAuth);

// ===== GET /pedidos?status= — fila (default: aguardando avaliação do PCP) =====
r.get(
  '/pedidos',
  requirePerm('comercial', 'ver'),
  ah(async (req, res) => {
    const status = String(req.query.status || 'EM_ANALISE_PCP');
    const data = await chamar('GET', `/pedidos?status=${encodeURIComponent(status)}`);
    res.json({ data: Array.isArray(data) ? data : (data.data ?? []) });
  })
);

// ===== GET /pedidos/:id — detalhe (itens + spec + cliente) =====
r.get(
  '/pedidos/:id',
  requirePerm('comercial', 'ver'),
  ah(async (req, res) => {
    res.json(await chamar('GET', `/pedidos/${encodeURIComponent(req.params.id)}`));
  })
);

// ─── Desenhos de fabricação/instalação anexados ao pedido (Comercial) ────────
// O arquivo mora na Agenda; o PCP faz PROXY porque a CSP do frontend só
// permite imgSrc 'self' (o navegador nunca fala direto com o :3010).

// ===== GET /pedidos/:id/desenhos — lista { data: [{ id, tipo, ... }] } =====
r.get(
  '/pedidos/:id/desenhos',
  requirePerm('comercial', 'ver'),
  ah(async (req, res) => {
    const data = await chamar('GET', `/pedidos/${encodeURIComponent(req.params.id)}/desenhos`);
    res.json({ data: Array.isArray(data) ? data : (data.data ?? []) });
  })
);

// ===== GET /pedidos/:id/desenhos/:desenhoId/arquivo — binário (streaming) =====
r.get(
  '/pedidos/:id/desenhos/:desenhoId/arquivo',
  requirePerm('comercial', 'ver'),
  ah(async (req, res) => {
    const { status, headers, stream } = await baixarBinario(
      `/pedidos/${encodeURIComponent(req.params.id)}/desenhos/${encodeURIComponent(req.params.desenhoId)}/arquivo`
    );
    if (status === 401 || status === 403) {
      throw new HttpError(502,
        'O Comercial recusou a chave de serviço (X-Service-Key). Confira se COMERCIAL_SERVICE_KEY no .env da fábrica é IDÊNTICA ao SERVICE_API_KEY do .env do Comercial e reinicie o fabrica-server.');
    }
    if (status === 404) throw new HttpError(404, 'Desenho não encontrado no Comercial');
    if (status >= 400) throw new HttpError(502, `Comercial respondeu HTTP ${status} ao buscar o desenho`);
    res.status(200);
    res.set('Content-Type', headers.get('content-type') || 'application/octet-stream');
    res.set('Content-Disposition', headers.get('content-disposition') || 'inline');
    const len = headers.get('content-length');
    if (len) res.set('Content-Length', len);
    res.set('Cache-Control', 'private, max-age=300');
    if (!stream) return res.end();
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  })
);

// ===== POST /pedidos/:id/devolver — { motivo } → vendedor corrige a spec =====
r.post(
  '/pedidos/:id/devolver',
  requireCsrf,
  requirePerm('comercial', 'editar'),
  ah(async (req, res) => {
    const motivo = String(req.body?.motivo || '').trim();
    if (!motivo) throw new HttpError(422, 'Informe o que precisa ser corrigido (motivo da devolução)');
    const pedido = await chamar('PATCH', `/pedidos/${encodeURIComponent(req.params.id)}/status`, {
      status: 'DEVOLVIDO_PCP',
      motivo,
      analisadoPor: req.session.user.full_name || req.session.user.username,
    });
    await audit(req.session.user.id, 'comercial', 'pedido.devolver', {
      entityType: 'pedido',
      entityId: req.params.id,
    });
    res.json(pedido);
  })
);

// ─── Estrutura do Produto na chegada do pedido ───────────────────────────────
// Cadeia de seleção: 1) regras condicionais (F3); 2) fallback conservador por
// NOME EXATO normalizado (tipo do item == nome/chave da estrutura); 3) pendente
// (o avaliador escolhe manualmente na tela antes de liberar).
const normNome = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function produtosAtivos() {
  const { rows } = await q(`SELECT id, chave, nome, familia, produto_sku FROM pcp_produtos WHERE ativo = TRUE ORDER BY nome`);
  return rows;
}

function fallbackPorNome(tipo, produtos) {
  const alvo = normNome(tipo);
  if (!alvo) return null;
  const hit = produtos.find((p) => normNome(p.nome) === alvo || normNome(p.chave) === alvo);
  return hit ? Number(hit.id) : null;
}

// F2/v2.29 — o item do pedido pode chegar com o SKU CANÔNICO do Núcleo de
// Perfil de AFASTAMENTO do box com guias (Comercial v2.96/Núcleo v14.55):
// o item chega com nucleoAfastamento {sku, lados, nome}. Vira atributo legível
// pra Ficha de Produção/etiqueta — a fábrica precisa do perfil E do lado.
const LADOS_AFASTAMENTO = {
  esq: 'lateral esquerda', dir: 'lateral direita', inf: 'inferior',
  lats: 'somente laterais', lats_inf: 'laterais e inferior',
};
function afastamentoLegivel(it) {
  const af = it && it.nucleoAfastamento;
  if (!af || typeof af !== 'object' || !af.sku) return null;
  const nome = String(af.nome || af.sku).slice(0, 120);
  // v2.98: lados é ARRAY de posições (esq/dir/inf/sup); strings antigas
  // (esq|dir|inf|lats|lats_inf) seguem aceitas.
  const ROTULO = { esq: 'lateral esquerda', dir: 'lateral direita', inf: 'inferior', sup: 'superior' };
  let lado = '';
  if (Array.isArray(af.lados)) {
    const p = af.lados.filter((l) => ROTULO[l]);
    const rot = [];
    if (p.includes('esq') && p.includes('dir')) rot.push('laterais');
    else if (p.includes('esq') || p.includes('dir')) rot.push(ROTULO[p.includes('esq') ? 'esq' : 'dir']);
    if (p.includes('inf')) rot.push('inferior');
    if (p.includes('sup')) rot.push('superior');
    lado = rot.join(' + ');
  } else {
    lado = LADOS_AFASTAMENTO[af.lados] || String(af.lados || '').slice(0, 40);
  }
  return lado ? `${nome} — ${lado}` : nome;
}

// v2.121.0 (Comercial) / Núcleo v14.75 — REVESTIMENTO do bandô reto: o item
// chega com nucleoBandoReto.revestimento {colecao, cor, sem} (a escolha da
// venda) e/ou nucleoBandoRetoEco.revestimento (o que o motor usou). Vira o
// atributo legível `revestimento_bando` pra Ficha de Produção/etiqueta — a
// fábrica precisa saber DE QUAL coleção cortar a tira (ou que não há tira).
function revestimentoBandoLegivel(it) {
  const sel = it && it.nucleoBandoReto && typeof it.nucleoBandoReto === 'object' ? it.nucleoBandoReto.revestimento : null;
  const eco = it && it.nucleoBandoRetoEco && typeof it.nucleoBandoRetoEco === 'object' ? it.nucleoBandoRetoEco.revestimento : null;
  const acab = String((it && it.acabamento) || '').toLowerCase();
  const ehReto = /band/.test(acab) && !/sem\s*band/.test(acab) && !/branco|preto|madeira|box/.test(acab) && /reto/.test(acab);
  if (!ehReto) return null;
  if (sel && sel.sem === true) return 'SEM revestimento (só o perfil)';
  const colecao = sel && sel.colecao ? String(sel.colecao).trim() : (eco && eco.colecao ? String(eco.colecao).trim() : '');
  const cor = sel && sel.cor ? String(sel.cor).trim() : (eco && eco.cor ? String(eco.cor).trim() : '');
  if (colecao) return `tira de ${colecao}${cor ? ` cor ${cor}` : ''}`.slice(0, 120);
  if (eco && eco.origem === 'nenhum') return 'SEM revestimento (só o perfil)';
  if (eco && eco.origem === 'pendente') return 'PENDENTE — coleção do revestimento não escolhida no Comercial';
  return 'tira do tecido da própria peça';
}

// v2.122.0 / Núcleo v14.76 — ALTURA DO COMANDO do acionamento por cordão da
// cortina de tecido (mecanismo "com acionamento"): vai para a Ficha/etiqueta
// como atributo legível. Lê a seleção da peça (nucleoCortina.alturaComando)
// e, sem ela, o eco (nucleoCortinaEco) — que diz também quando o Comercial
// não informou (o Núcleo cobrou pela altura da peça).
function alturaComandoLegivel(it) {
  const sel = it && it.nucleoCortina && typeof it.nucleoCortina === 'object' ? it.nucleoCortina : null;
  const eco = it && it.nucleoCortinaEco && typeof it.nucleoCortinaEco === 'object' ? it.nucleoCortinaEco : null;
  const fmt = (v) => Number(v).toFixed(2).replace('.', ',') + ' m';
  if (sel && Number(sel.alturaComando) > 0) return fmt(sel.alturaComando);
  if (eco && eco.comando === true && Number(eco.alturaComando) > 0) {
    return eco.alturaComandoOrigem === 'altura_peca'
      ? `${fmt(eco.alturaComando)} (NÃO informada no Comercial — altura da peça)`
      : fmt(eco.alturaComando);
  }
  return null;
}

// Comercial v2.130.0 / Núcleo v14.86 — CURVAS do trilho suíço CAIXA ALTA (por
// unidade) e COR do trilho da cortina de tecido: vão para a Ficha/etiqueta como
// atributos legíveis. Lê a seleção da peça (nucleoCortina.curvas / .cor) e, sem
// ela, o eco (nucleoCortinaEco) — que só traz as chaves quando a venda mandou.
function curvasTrilhoLegivel(it) {
  const sel = it && it.nucleoCortina && typeof it.nucleoCortina === 'object' ? it.nucleoCortina : null;
  const eco = it && it.nucleoCortinaEco && typeof it.nucleoCortinaEco === 'object' ? it.nucleoCortinaEco : null;
  const n = sel && Number.isInteger(Number(sel.curvas)) && Number(sel.curvas) > 0 ? Number(sel.curvas)
    : eco && Number.isInteger(Number(eco.curvas)) && Number(eco.curvas) > 0 ? Number(eco.curvas) : 0;
  if (!n) return null;
  return `${n} curva${n > 1 ? 's' : ''} no trilho (só o trilho suíço caixa alta)`;
}
function corTrilhoLegivel(it) {
  const sel = it && it.nucleoCortina && typeof it.nucleoCortina === 'object' ? it.nucleoCortina : null;
  const eco = it && it.nucleoCortinaEco && typeof it.nucleoCortinaEco === 'object' ? it.nucleoCortinaEco : null;
  const cor = (sel && typeof sel.cor === 'string' && sel.cor.trim()) ? sel.cor.trim()
    : (eco && typeof eco.cor === 'string' && eco.cor.trim()) ? eco.cor.trim() : null;
  if (!cor) return null;
  return cor === 'preto' ? 'trilho PRETO' : `trilho ${cor}`;
}

// Os ATRIBUTOS que a liberação grava em pcp_itens.atributos (o formulário do Comercial + os campos base sem coluna
// própria + os legíveis acima). Exportada em 10/12/2026: o `recarregar-pedido.js` relê o pedido com a MESMA regra.
export function atributosDoItemComercial(it) {
  const a = (it.atributos && typeof it.atributos === 'object' && !Array.isArray(it.atributos))
    ? { ...it.atributos } : {};
  if (it.acabamento) a.acabamento = it.acabamento;
  if (it.janela) a.janela = it.janela;
  if (it.corComponentes) a.cor_componentes = it.corComponentes;
  const af = afastamentoLegivel(it);
  if (af) a.afastamento = af;
  const rb = revestimentoBandoLegivel(it);
  if (rb) a.revestimento_bando = rb;
  const ac = alturaComandoLegivel(it);
  if (ac) a.altura_comando = ac;
  const cv = curvasTrilhoLegivel(it);
  if (cv) a.curvas_trilho = cv;
  const ct = corTrilhoLegivel(it);
  if (ct) a.cor_trilho = ct;
  return a;
}

// Produtos (it.produtoSku, gravado pelo Comercial na cotação). Se exatamente
// UMA estrutura ativa aponta pra esse SKU (pcp_produtos.produto_sku), ela é a
// escolha certa. Com N estruturas no mesmo SKU (variantes com/sem plus, box…)
// o SKU sozinho não decide — as regras condicionais/nome continuam decidindo.
function porSkuCanonico(it, produtos) {
  const sku = String(it.produtoSku || '').trim();
  if (!sku) return null;
  const candidatas = produtos.filter((p) => String(p.produto_sku || '').trim() === sku);
  return candidatas.length === 1 ? Number(candidatas[0].id) : null;
}

// ===== GET /pedidos/:id/estrutura-previa — o que a Ordem de Corte vai usar ====
// Devolve, POR ITEM, a estrutura que a importação escolheria (regra/nome) —
// o avaliador confere e corrige ANTES de liberar (a OC depende disso).
r.get(
  '/pedidos/:id/estrutura-previa',
  requirePerm('comercial', 'ver'),
  ah(async (req, res) => {
    const detalhe = await chamar('GET', `/pedidos/${encodeURIComponent(req.params.id)}`);
    const regras = await regrasAtivas();
    const categorias = await categoriasPorColecao();
    const produtos = await produtosAtivos();
    const porId = new Map(produtos.map((p) => [Number(p.id), p]));
    // P0 do planejamento — a prévia mostra o MESMO conjunto que a liberação
    // importa (acessório não é peça de produção — v14/08/2026)
    const itens = (detalhe.itens || [])
      .filter((it) => Number(it.quantidade) > 0)
      .filter((it) => it.isAcessorio !== true && it.is_acessorio !== true)
      .map((it) => {
      const a = (it.atributos && typeof it.atributos === 'object' && !Array.isArray(it.atributos)) ? { ...it.atributos } : {};
      if (it.acabamento) a.acabamento = it.acabamento;
      if (it.janela) a.janela = it.janela;
      if (it.corComponentes) a.cor_componentes = it.corComponentes;
      const afPrev = afastamentoLegivel(it);
      if (afPrev) a.afastamento = afPrev;
      const rbPrev = revestimentoBandoLegivel(it);
      if (rbPrev) a.revestimento_bando = rbPrev;
      const acPrev = alturaComandoLegivel(it);
      if (acPrev) a.altura_comando = acPrev;
      const cvPrev = curvasTrilhoLegivel(it);
      if (cvPrev) a.curvas_trilho = cvPrev;
      const ctPrev = corTrilhoLegivel(it);
      if (ctPrev) a.cor_trilho = ctPrev;
      const regra = selecionarEstrutura(contextoDeSpec({
        produto: it.tipo, colecao: it.colecao, cor_tecido: it.corTecido,
        cor_perfil: it.corPerfil, acionamento: it.acionamento, ambiente: ambienteDaPecaComercial(it, detalhe.ambientes).ambiente,
        atributos: a, largura: it.larguraCm, altura: it.alturaCm, qnt: it.quantidade,
      }, categorias), regras);
      let produtoId = regra ? Number(regra.produto_id) : null;
      let origem = regra ? 'regra' : null;
      if (!produtoId) {
        produtoId = porSkuCanonico(it, produtos);
        if (produtoId) origem = 'sku';
      }
      if (!produtoId) {
        produtoId = fallbackPorNome(it.tipo, produtos);
        if (produtoId) origem = 'nome';
      }
      // P0 do planejamento — linha SEM Estrutura do Produto local (cortina,
      // fixa, celular, vertical, toldo): cortes/materiais vêm do Núcleo e o
      // roteiro do cadastro por linha; não é "pendente".
      const semLocal = !produtoId && semEstruturaLocal(it.produtoSku);
      return {
        item_id: it.id != null ? String(it.id) : null,
        tipo: it.tipo || null, colecao: it.colecao || null,
        produto_id: produtoId,
        produto_nome: produtoId && porId.get(produtoId) ? porId.get(produtoId).nome : null,
        origem: origem || (semLocal ? 'nucleo' : null), // 'regra' | 'sku' | 'nome' | 'nucleo' (linha sem estrutura local) | null (pendente)
        regra_nome: regra ? regra.nome || null : null,
        produto_sku: it.produtoSku || null,
        linha: linhaDoSku(it.produtoSku),
        sem_estrutura_local: semLocal,
      };
    });
    res.json({ itens, estruturas: produtos.map((p) => ({ id: Number(p.id), nome: p.nome, familia: p.familia })) });
  })
);

// ===== POST /pedidos/:id/liberar — libera produção + importa itens pra fila =====
r.post(
  '/pedidos/:id/liberar',
  requireCsrf,
  requirePerm('comercial', 'editar'),
  ah(async (req, res) => {
    const id = req.params.id;
    const detalhe = await chamar('GET', `/pedidos/${encodeURIComponent(id)}`);
    const codigo = detalhe.pedidoCodigo;
    if (!codigo) throw new HttpError(422, 'Documento não é um pedido');

    // 1) Estado federado no Comercial (idempotente se já liberado)
    const pedido = await chamar('PATCH', `/pedidos/${encodeURIComponent(id)}/status`, {
      status: 'LIBERADO_PRODUCAO',
      analisadoPor: req.session.user.full_name || req.session.user.username,
    });

    // 2) Importa os itens pra fila do PCP — idempotente por PED-…
    const { rows } = await q('SELECT COUNT(*)::int AS n FROM pcp_itens WHERE pedido = $1', [codigo]);
    let importados = 0;
    if (rows[0].n === 0) {
      // data_cliente = a DATA DE ENTREGA do pedido. 30/11/2026: o Comercial (v2.146.0) manda a data
      // (escolhida ao virar pedido ou gravada na aprovação = aprovação + dias); Comercial anterior: a conta
      // de sempre (aprovação + dias), agora na data LOCAL (em UTC, a aprovação depois das 21h pulava um dia).
      const dataCliente = dataDoPedidoComercial(detalhe).data;
      // 14/08/2026 — ACESSÓRIO não é peça de produção. Até aqui todo item do
      // orçamento entrava na fila (o filtro só olhava quantidade), então
      // acessório virava linha de `pcp_itens` com ESTRUTURA PENDENTE e etiqueta
      // bipável — e agora que o Comercial cobra o controle/emissor como
      // acessório DO AMBIENTE (1 emissor para várias peças motorizadas), isso
      // encheria a fila de "peças" que a fábrica não fabrica.
      const itens = (detalhe.itens || [])
        .filter((it) => Number(it.quantidade) > 0)
        .filter((it) => it.isAcessorio !== true && it.is_acessorio !== true);
      const cliente = (detalhe.client && (detalhe.client.nome || detalhe.client.name)) || null;
      // F1 — spec ESTRUTURADA: colunas próprias + atributos custom do formulário
      // dinâmico do Comercial (alimentam etiquetas e as futuras regras de
      // estrutura automática). Campos BASE sem coluna própria vão no JSONB.
      const atributosDe = atributosDoItemComercial;
      const s120 = (v) => (v == null || v === '' ? null : String(v).slice(0, 120));
      // F3 — seleção da Estrutura do Produto: override MANUAL do avaliador
      // (body.estruturas, vindo da tela) > regras condicionais > nome exato.
      const overrides = (req.body && req.body.estruturas && typeof req.body.estruturas === 'object')
        ? req.body.estruturas : {};
      const regras = await regrasAtivas();
      const categorias = await categoriasPorColecao();
      const produtos = await produtosAtivos();
      const idsValidos = new Set(produtos.map((p) => Number(p.id)));
      const estruturaDe = (it) => {
        const manual = it.id != null ? Number(overrides[String(it.id)]) : NaN;
        if (Number.isFinite(manual) && manual > 0 && idsValidos.has(manual)) return manual;
        const regra = selecionarEstrutura(contextoDeSpec({
          produto: it.tipo, colecao: it.colecao, cor_tecido: it.corTecido,
          cor_perfil: it.corPerfil, acionamento: it.acionamento, ambiente: ambienteDaPecaComercial(it, detalhe.ambientes).ambiente,
          atributos: atributosDe(it), largura: it.larguraCm, altura: it.alturaCm,
          qnt: it.quantidade,
        }, categorias), regras);
        if (regra) return Number(regra.produto_id);
        return porSkuCanonico(it, produtos) || fallbackPorNome(it.tipo, produtos);
      };
      await emTransacao(async (exec, client) => {
        for (const it of itens) {
          const amb = ambienteDaPecaComercial(it, detalhe.ambientes);
          await inserirItem(client, {
            produto: String(it.tipo || 'Peça').slice(0, 160),
            produto_id: estruturaDe(it),
            pedido: codigo,
            qnt: Math.min(Number(it.quantidade) || 1, 500),
            data_cliente: dataCliente,
            tipo: 'Produção nova',
            observacoes: String(it.observacoesTecnicas || '').slice(0, 5000),
            cliente: cliente ? String(cliente).slice(0, 160) : null,
            colecao: s120(it.colecao),
            cor_tecido: s120(it.corTecido),
            cor_perfil: s120(it.corPerfil),
            acionamento: s120(it.acionamento),
            // 27/11/2026 — o AMBIENTE da peça é o que foi escrito NELA (o cômodo), quando há; senão o
            // nome do ambiente do pedido (`pedido.ambientes[]` pelo `ambienteId` — a regra de 26/11).
            // O ambiente do pedido em que a peça foi lançada fica em `grupo_pedido`: quando o vendedor
            // usa os ambientes como agrupamento ("PARTE 1…8") e escreve o cômodo na peça, a Ficha e a
            // etiqueta mostram o cômodo, e o plano de corte do tecido (Núcleo v14.100) usa o cômodo —
            // e não a parte inteira — na regra "uma largura de rolo por ambiente".
            ambiente: s120(amb.ambiente),
            grupo_pedido: s120(amb.grupo_pedido),
            ambiente_origem: amb.ambiente_origem,
            atributos: atributosDe(it),
            comercial_item_id: it.id != null ? String(it.id).slice(0, 64) : null,
            // SKU canônico do MOTOR (Núcleo :3070) — alimenta o Plano de Corte
            produto_sku: it.produtoSku ? String(it.produtoSku).slice(0, 64) : null,
            // P0 do planejamento — a especificação completa da venda (tudo que o
            // Núcleo lê: tecido/cor, cortina, ph50, painel, box/bandô, motor…)
            // para a lista de materiais (/lista-materiais) e o plano de corte.
            spec_nucleo: specDoItemComercial(it),
            // medidas por peça (cm) — alimentam a Ordem de Corte e a etiqueta
            largura: Number(it.larguraCm) > 0 ? Number(it.larguraCm) : null,
            altura: Number(it.alturaCm) > 0 ? Number(it.alturaCm) : null,
            // F2 — a peça já nasce com o código próprio PP<item>-<n>
            gerar_etiquetas: true,
          }, req.session.user.id);
          importados += 1;
        }
      });
    }

    // Infos de NÍVEL DE PEDIDO pra Ficha de Produção (vendedor, obs, modalidade)
    // + flags de desenho anexado (fabricação/instalação) — o arquivo fica no
    // Comercial e é servido sob demanda pelo proxy /pedidos/:id/desenhos/....
    const desenhos = Array.isArray(detalhe.desenhos) ? detalhe.desenhos : [];
    const temFab = desenhos.some((d) => d && d.tipo === 'FABRICACAO');
    const temInst = desenhos.some((d) => d && d.tipo === 'INSTALACAO');
    await q(
      `INSERT INTO pcp_pedido_info (pedido, comercial_id, cliente, vendedor, modalidade, observacoes, prazo_dias, aprovado_fin, desenho_fabricacao, desenho_instalacao, data_entrega, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,now())
       ON CONFLICT (pedido) DO UPDATE SET
         comercial_id=EXCLUDED.comercial_id, cliente=EXCLUDED.cliente, vendedor=EXCLUDED.vendedor,
         modalidade=EXCLUDED.modalidade, observacoes=EXCLUDED.observacoes,
         prazo_dias=EXCLUDED.prazo_dias, aprovado_fin=EXCLUDED.aprovado_fin,
         desenho_fabricacao=EXCLUDED.desenho_fabricacao, desenho_instalacao=EXCLUDED.desenho_instalacao,
         data_entrega=COALESCE(EXCLUDED.data_entrega, pcp_pedido_info.data_entrega), updated_at=now()`,
      [codigo, String(id).slice(0, 64),
       (detalhe.client && (detalhe.client.nome || detalhe.client.name)) || null,
       (detalhe.consultor && detalhe.consultor.nome) || null,
       detalhe.modalidade || null,
       detalhe.observacoes || null,
       detalhe.prazoEntregaDias != null ? Number(detalhe.prazoEntregaDias) : null,
       detalhe.aprovadoFinanceiroEm ? String(detalhe.aprovadoFinanceiroEm).slice(0, 10) : null,
       temFab, temInst,
       // 30/11/2026 — a data de entrega do pedido (a mesma que foi para a data_cliente dos itens)
       dataDoPedidoComercial(detalhe).data]
    );

    await audit(req.session.user.id, 'comercial', 'pedido.liberar', {
      entityType: 'pedido',
      entityId: id,
    });
    res.json({ pedido, importados, jaNaFila: rows[0].n > 0 });
  })
);

// ===== POST /pedidos/:id/status — produção avança o estado federado =====
// Permitidos aqui: EM_PRODUCAO, EMBALADO, NA_EXPEDICAO (o resto é de outros setores).
const STATUS_FABRICA = ['EM_PRODUCAO', 'EMBALADO', 'NA_EXPEDICAO'];
r.post(
  '/pedidos/:id/status',
  requireCsrf,
  requirePerm('comercial', 'editar'),
  ah(async (req, res) => {
    const status = String(req.body?.status || '');
    if (!STATUS_FABRICA.includes(status)) {
      throw new HttpError(422, `Status inválido para a fábrica (permitidos: ${STATUS_FABRICA.join(', ')})`);
    }
    const pedido = await chamar('PATCH', `/pedidos/${encodeURIComponent(req.params.id)}/status`, {
      status,
      analisadoPor: req.session.user.full_name || req.session.user.username,
    });
    await audit(req.session.user.id, 'comercial', 'pedido.status', {
      entityType: 'pedido',
      entityId: req.params.id,
    });
    res.json(pedido);
  })
);

export default r;
