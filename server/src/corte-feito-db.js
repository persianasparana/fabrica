// 11/12/2026 — A BAIXA DO CORTE pelo Lote de produção: grava as marcas (por coisa: tecido · perfis) e registra / desfaz
// as etapas nos setores de corte. A regra (o que é cortado, onde vai a baixa) é `corte-feito.js`; aqui, o banco.
import { pool, q } from './db.js';
import { HttpError } from './util.js';
import { filaDoPedido, carregarProducaoCfg } from './producao-pedido.js';
import { baixaDoCorte, marcasDaBaixa, lerMudancasDaBaixa, aplicarMudancas, travadosDoPlano, rodadasTravadasDesmarcadas, COISAS } from './corte-feito.js';
import { rolosDoTecido } from './producao.js';
import { diferencasDoPlano } from './plano-emitido.js';
import { ehPedidoComercial } from './comercial-client.js';
import { chaveMaterial } from './estrutura-peca.js';

async function planoEmVigor(codigo, exec = q) {
  const { rows } = await exec('SELECT versao, plano FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
  return rows[0] || null;
}

/** por setor: quantas etapas a baixa registra / desfaz (a tela e a auditoria dizem) */
function porSetor(b, setores) {
  const nome = new Map((setores || []).map((s) => [Number(s.id), s.nome]));
  const m = new Map();
  const de = (sid) => { if (!m.has(sid)) m.set(sid, { setor: nome.get(sid) || `#${sid}`, registradas: 0, desfeitas: 0 }); return m.get(sid); };
  for (const r of b.registrar) de(r.setor).registradas += 1;
  for (const r of b.desfazer) de(r.setor).desfeitas += 1;
  return [...m.values()];
}

/**
 * A situação da BAIXA DO CORTE de um pedido (a tela da Visão geral): as marcas em vigor, os setores de cada coisa e, por
 * rodada e no total, quantas peças têm o corte com baixa. `null` = o plano ainda não foi emitido.
 */
export async function situacaoDaBaixa(pedido) {
  const codigo = String(pedido || '').trim();
  if (!codigo) return null;
  const em = await planoEmVigor(codigo);
  if (!em) return null;
  const [{ pecas, setores }, cfg, info] = await Promise.all([
    filaDoPedido(codigo), carregarProducaoCfg(), q('SELECT corte_feito FROM pcp_pedido_info WHERE pedido = $1', [codigo]),
  ]);
  const marcas = marcasDaBaixa(info.rows[0] && info.rows[0].corte_feito, em.versao);
  const b = baixaDoCorte({ retrato: em.plano, marcas, pecas, setores, setoresCorte: cfg.setores_de_corte });
  // a tela compara o que tem marcado com a chave de hoje do rolo (a antiga, sem o tecido, vem resolvida — R3-03)
  const res = rolosDoTecido(em.plano).resolver;
  marcas.tecido.rolos = [...res(marcas.tecido.rolos).chaves];
  marcas.tecido.liberar.rolos = [...res(marcas.tecido.liberar.rolos || []).chaves];
  return {
    versao: Number(em.versao), por: marcas.por, em: marcas.em,
    marcas: { tecido: marcas.tecido, perfis: marcas.perfis },
    setores: b.setores, rodadas: b.rodadas, total: b.total,
    ...(b.rolos_ambiguos ? { avisos: [`A baixa do rolo ${b.rolos_ambiguos.join(', ')} foi gravada antes de a chave do rolo a comprar levar o tecido e serve a mais de um tecido deste pedido — não vale para nenhum: marque de novo o rolo certo.`] } : {}),
    // 12/12/2026 — a baixa por ROLO do tecido e por BARRA de cada perfil: os rolos e os perfis do plano em vigor
    rolos: b.rolos, perfis: b.perfis,
    // o que as marcas pedem e ainda não está registrado (ex.: peça que entrou na fila depois) — Gravar acerta
    pendentes: b.registrar.length,
  };
}

/**
 * GRAVA a baixa do corte. `corpo` = { versao (a do plano que a tela mostrou), marcar: {tecido, perfis}, desmarcar: {tecido,
 * perfis} } — só as MUDANÇAS (14/12/2026, R3-04/R3-05): somadas às marcas gravadas da versão em vigor, sob a MESMA trava da
 * emissão do plano. Versão diferente da em vigor = 409 `versao_mudou` (os números de barra e rolo da tela são de outra versão);
 * corpo antigo (o estado inteiro, sem versão) = 409 `tela_desatualizada`. Registra a etapa (início e fim, `*_manual`) do que
 * passou a valer e desfaz a baixa À MÃO que deixou de valer (a bipada fica; peça que já seguiu adiante também — `recusas`).
 * `simular` = só diz o que faria.
 * @returns { pedido, versao, simulado, registradas, desfeitas, por_setor, recusas, primeiras: [ids], itens: [ids], fica?, avisos? }
 */
export async function gravarBaixaDoCorte(pedido, corpo, { userId = null, userNome = null, simular = false } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const mud = lerMudancasDaBaixa(corpo);
  if (mud.antigo) throw new HttpError(409, 'Esta tela está desatualizada (grava o estado inteiro da baixa, sem a versão do plano) — recarregue a página (Ctrl+F5) e marque de novo.', { codigo: 'tela_desatualizada' });
  if (mud.erro) throw new HttpError(422, mud.erro);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // a MESMA trava da emissão do plano: a baixa e a reemissão não se cruzam (R3-04)
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pcp:emissao:${codigo}`]);
    const exec = (sql, p) => client.query(sql, p);
    const em = await planoEmVigor(codigo, exec);
    if (!em) throw new HttpError(409, 'O plano deste pedido ainda não foi emitido: imprima um documento do Lote de produção (ou emita na Visão geral) antes de dar baixa no corte.');
    if (Number(em.versao) !== mud.versao) {
      const { rows: tela } = await exec('SELECT plano FROM pcp_producao_emissoes WHERE pedido = $1 AND versao = $2', [codigo, mud.versao]);
      const { rows: ult } = await exec('SELECT versao, motivo, por_nome, created_at FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
      const dif = tela[0] ? diferencasDoPlano(tela[0].plano, em.plano) : null;
      throw new HttpError(409, `O plano deste pedido mudou: a tela mostra a versão ${mud.versao} e a em vigor é a ${em.versao}${ult[0] && ult[0].motivo ? ` (${String(ult[0].motivo).slice(0, 160)})` : ''}. Os números de rolo e de barra são de outra versão — NADA foi gravado. Recarregue a página e marque de novo pelo papel da versão ${em.versao}.`, {
        codigo: 'versao_mudou',
        dados: { versao_da_tela: mud.versao, versao_em_vigor: Number(em.versao), motivo: (ult[0] && ult[0].motivo) || null, por: (ult[0] && ult[0].por_nome) || null, quando: (ult[0] && ult[0].created_at) || null, mudou: dif ? dif.itens : [] },
      });
    }
    const { rows: inf } = await exec('SELECT corte_feito FROM pcp_pedido_info WHERE pedido = $1 FOR UPDATE', [codigo]);
    const anterior = inf[0] && inf[0].corte_feito && typeof inf[0].corte_feito === 'object' ? inf[0].corte_feito : null;
    const gravado = marcasDaBaixa(anterior, em.versao);
    // a chave antiga do rolo a comprar (sem o tecido) passa à de hoje quando não é ambígua (R3-03)
    const doTecido = rolosDoTecido(em.plano);
    const avisos = [];
    const g0 = doTecido.resolver(gravado.tecido.rolos);
    if (g0.ambiguas.length) avisos.push(`A baixa do rolo ${g0.ambiguas.join(', ')} (gravada antes de a chave do rolo a comprar levar o tecido) é ambígua neste pedido e foi descartada — marque de novo o rolo certo.`);
    gravado.tecido.rolos = [...g0.chaves];
    gravado.tecido.liberar.rolos = [...doTecido.resolver(gravado.tecido.liberar.rolos || []).chaves];
    for (const k of ['marcar', 'desmarcar']) {
      const r = doTecido.resolver(mud[k].tecido.rolos);
      if (r.ambiguas.length) throw new HttpError(422, `Rolo(s) ${r.ambiguas.join(', ')}: a chave sem o tecido serve a mais de um tecido deste pedido — recarregue a página.`);
      if (r.desconhecidas.length) throw new HttpError(422, `Rolo(s) que não estão no plano em vigor (versão ${em.versao}): ${r.desconhecidas.join(', ')}.`);
      mud[k].tecido.rolos = [...r.chaves];
    }
    const novasPecas = [...new Set(COISAS.flatMap((c) => [...mud.marcar[c].pecas, ...mud.desmarcar[c].pecas]))];
    if (novasPecas.length) {
      const { rows } = await exec('SELECT pc.id FROM pcp_pecas pc JOIN pcp_itens i ON i.id = pc.item_id WHERE i.pedido = $1 AND pc.id = ANY($2::bigint[])', [codigo, novasPecas]);
      const doPedido = new Set(rows.map((r) => Number(r.id)));
      const fora = novasPecas.filter((id) => !doPedido.has(id));
      if (fora.length) throw new HttpError(422, `${fora.length} peça(s) não são deste pedido.`);
    }
    const tvs = travadosDoPlano(em.plano);
    // 14/12/2026 (T1-R03) — a RODADA desmarcada com rolo/barra cortado antes da reemissão: não diz quais não foram cortados
    const rod = rodadasTravadasDesmarcadas(gravado, mud, tvs);
    const doc = (c) => (c === 'tecido' ? 'corte do tecido' : 'corte dos perfis');
    if (rod.recusar.length) {
      throw new HttpError(422, `Rodada ${rod.recusar.map((r) => `${r.rodada} do ${doc(r.coisa)}`).join(', ')}: tem rolo/barra cortado ANTES da reemissão — desmarcar a rodada não diz qual não foi cortado. Desmarque os rolos/barras (ou as peças) que não foram cortados. Nada foi gravado.`, { codigo: 'rodada_travada', dados: { rodadas: rod.recusar } });
    }
    for (const r of rod.avisar) avisos.push(`Rodada ${r.rodada} do ${doc(r.coisa)} desmarcada: os rolos/barras dela cortados ANTES da reemissão continuam como cortados — para dizer que algum não foi, desmarque o rolo/barra.`);
    const marcas = aplicarMudancas(gravado, mud, tvs);
    const [{ pecas, setores }, cfg] = await Promise.all([filaDoPedido(codigo), carregarProducaoCfg()]);
    const b = baixaDoCorte({ retrato: em.plano, marcas, pecas, setores, setoresCorte: cfg.setores_de_corte });
    // 12/12/2026 — a barra marcada tem de existir no plano EM VIGOR (o papel da bancada é desta versão)
    for (const k of ['marcar', 'desmarcar']) for (const [perfil, ns] of Object.entries(mud[k].perfis.barras)) {
      const p = b.perfis.find((x) => x.chave === chaveMaterial(perfil));
      if (!p) throw new HttpError(422, `O perfil «${perfil}» não está no plano em vigor (versão ${em.versao}).`);
      const alem = ns.filter((n) => (p.numeros ? !p.numeros.includes(n) : n > p.n_barras));
      if (alem.length) throw new HttpError(422, `«${p.perfil}» tem ${p.n_barras} barra(s) no plano em vigor (versão ${em.versao}${p.numeros ? `: nº ${p.numeros[0]} a ${p.numeros[p.numeros.length - 1]}, as já cortadas no nº do papel` : ''}): ${alem.join(', ')} não existe(m).`);
    }
    const out = {
      pedido: codigo, versao: Number(em.versao), simulado: !!simular,
      registradas: b.registrar.length, desfeitas: b.desfazer.length, por_setor: porSetor(b, setores),
      recusas: b.recusas, primeiras: [...new Set(b.registrar.filter((r) => r.primeira).map((r) => r.peca))],
      itens: [...new Set(b.registrar.map((r) => r.item).filter((x) => x != null))],
      ...(avisos.length ? { avisos } : {}),
    };
    // 14/12/2026 (R3-06) — o que o DESFAZER não desfaz (fica): a saída de materiais no Compras e o pedido no Comercial
    if (b.desfazer.length) out.fica = await oQueFica(exec, codigo, b.desfazer);
    if (simular) { await client.query('ROLLBACK'); return out; }
    const statusItens = anterior && anterior.status_itens && typeof anterior.status_itens === 'object' ? { ...anterior.status_itens } : {};
    if (b.registrar.length) {
      // início e fim de uma vez; o que a bipagem já registrou (início ou fim) fica como está
      await exec(
        `INSERT INTO pcp_peca_etapas (peca_id, setor_id, inicio, inicio_por, fim, fim_por, inicio_manual, fim_manual)
         SELECT v.peca, v.setor, now(), $3, now(), $3, true, true FROM unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         ON CONFLICT (peca_id, setor_id) DO UPDATE SET
           inicio_manual = CASE WHEN pcp_peca_etapas.inicio IS NULL THEN true ELSE pcp_peca_etapas.inicio_manual END,
           inicio        = COALESCE(pcp_peca_etapas.inicio, now()),
           inicio_por    = CASE WHEN pcp_peca_etapas.inicio IS NULL THEN $3 ELSE pcp_peca_etapas.inicio_por END,
           fim_manual    = CASE WHEN pcp_peca_etapas.fim IS NULL THEN true ELSE pcp_peca_etapas.fim_manual END,
           fim           = COALESCE(pcp_peca_etapas.fim, now()),
           fim_por       = CASE WHEN pcp_peca_etapas.fim IS NULL THEN $3 ELSE pcp_peca_etapas.fim_por END`,
        [b.registrar.map((r) => r.peca), b.registrar.map((r) => r.setor), userId]);
      // o STATUS do item, como a bipagem: o do setor (o de maior ordem registrado agora) — se nenhuma peça do item já
      // passou por um setor que vem depois dele (nunca volta o status de um item que já seguiu)
      const { rows: ss } = await exec('SELECT id, status_id, ordem FROM pcp_setores');
      const sDe = new Map(ss.map((s) => [Number(s.id), { status: s.status_id != null ? Number(s.status_id) : null, ordem: Number(s.ordem) || 0 }]));
      const doItem = new Map();
      for (const r of b.registrar) {
        const s = sDe.get(r.setor);
        if (r.item == null || !s || s.status == null) continue;
        const atual = doItem.get(r.item);
        if (!atual || s.ordem > atual.ordem) doItem.set(r.item, s);
      }
      if (doItem.size) {
        const its = [...doItem.keys()];
        const { rows: mudados } = await exec(
          `WITH antes AS (SELECT id, status_id FROM pcp_itens WHERE id = ANY($1::bigint[]) FOR UPDATE)
           UPDATE pcp_itens i SET status_id = v.status, updated_at = now()
           FROM unnest($1::bigint[], $2::bigint[], $3::numeric[]) AS v(item, status, ordem), antes a
           WHERE i.id = v.item AND a.id = i.id AND NOT EXISTS (
             SELECT 1 FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_setores s ON s.id = e.setor_id
             WHERE pp.item_id = i.id AND s.ordem > v.ordem AND (e.inicio IS NOT NULL OR e.fim IS NOT NULL))
           RETURNING i.id, a.status_id AS antes, i.status_id AS depois`,
          [its, its.map((i) => doItem.get(i).status), its.map((i) => doItem.get(i).ordem)]);
        // o status que a BAIXA pôs (o de antes dela fica guardado: o desfazer volta, se nada mais mexeu no item)
        for (const x of mudados) if (String(x.antes) !== String(x.depois) && !(String(x.id) in statusItens)) statusItens[String(x.id)] = { antes: x.antes == null ? null : Number(x.antes), depois: Number(x.depois) };
      }
    }
    if (b.desfazer.length) {
      const pc = b.desfazer.map((r) => r.peca); const st = b.desfazer.map((r) => r.setor);
      await exec(
        `UPDATE pcp_peca_etapas e SET fim = NULL, fim_por = NULL, fim_manual = false
         FROM unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         WHERE e.peca_id = v.peca AND e.setor_id = v.setor AND e.fim_manual`, [pc, st]);
      await exec(
        `DELETE FROM pcp_peca_etapas e USING unnest($1::bigint[], $2::bigint[]) AS v(peca, setor)
         WHERE e.peca_id = v.peca AND e.setor_id = v.setor AND e.inicio_manual AND e.fim IS NULL`, [pc, st]);
      // R3-06 — o status do item volta ao de antes da baixa só quando NENHUMA peça dele tem etapa e ninguém mudou o status depois
      const its = Object.keys(statusItens).map(Number);
      if (its.length) {
        const { rows: sem } = await exec(
          `SELECT i.id, i.status_id FROM pcp_itens i WHERE i.id = ANY($1::bigint[]) AND NOT EXISTS (
             SELECT 1 FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id WHERE pp.item_id = i.id AND (e.inicio IS NOT NULL OR e.fim IS NOT NULL))`, [its]);
        const voltaram = [];
        for (const x of sem) {
          const reg = statusItens[String(x.id)];
          if (reg && Number(x.status_id) === Number(reg.depois)) {
            await exec('UPDATE pcp_itens SET status_id = $2, updated_at = now() WHERE id = $1', [x.id, reg.antes]);
            voltaram.push(Number(x.id));
          }
          delete statusItens[String(x.id)];
        }
        if (out.fica) out.fica.status_voltou = voltaram;
      }
    }
    const valor = { versao: Number(em.versao), tecido: marcas.tecido, perfis: marcas.perfis, por: userNome || null, em: new Date().toISOString(), ...(Object.keys(statusItens).length ? { status_itens: statusItens } : {}) };
    await exec(
      `INSERT INTO pcp_pedido_info (pedido, corte_feito, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (pedido) DO UPDATE SET corte_feito = EXCLUDED.corte_feito, updated_at = now()`, [codigo, JSON.stringify(valor)]);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * R3-06 — o que fica depois de DESFAZER a baixa: a saída de materiais no Compras (as peças com `materiais_baixados_em` — o
 * estorno é manual, no Compras) e o pedido no Comercial (não volta de EM_PRODUCAO). Nada é estornado nem avisado sozinho.
 */
async function oQueFica(exec, codigo, desfazer) {
  const ids = [...new Set(desfazer.map((r) => Number(r.peca)))];
  const { rows } = await exec('SELECT id FROM pcp_pecas WHERE id = ANY($1::bigint[]) AND materiais_baixados_em IS NOT NULL ORDER BY id', [ids]);
  const compras = rows.map((r) => Number(r.id));
  const comercial = ehPedidoComercial(codigo);
  const texto = [];
  if (compras.length) texto.push(`${compras.length} peça(s) já tiveram a SAÍDA DE MATERIAIS lançada no Compras na 1ª baixa — desfazer a baixa NÃO estorna: faça o estorno à mão no Compras, se for o caso.`);
  if (comercial) texto.push('O pedido no Comercial continua EM PRODUÇÃO (o desfazer não volta o status do pedido).');
  return { compras_pecas: compras, comercial_em_producao: comercial, texto };
}
