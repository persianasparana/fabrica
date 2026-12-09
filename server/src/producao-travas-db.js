/**
 * O QUE JÁ FOI CORTADO — a parte que lê e grava o banco (09/12/2026). A regra (as fotos, as chaves, o que o replanejamento
 * mantém) é `travas.js`, puro.
 *
 *   · `travasDoPedido(pedido)` — as marcas do pedido (`pcp_producao_cortado`);
 *   · `alterarCortado(pedido, { acao, … })` — marcar/desmarcar como cortado (rodada, barra, rolo, faixa) e marcar/desmarcar
 *     a peça a REFAZER, sempre sobre o plano EMITIDO em vigor (a versão que o PCP está vendo).
 */
import { pool, q } from './db.js';
import { HttpError } from './util.js';
import { travasParaMarcar, prepararTravas, chaveDoRefazer, ETAPAS_DA_TRAVA } from './travas.js';
import { chaveMaterial } from './estrutura-peca.js';

/** As marcas do pedido: [{ id, etapa, tipo, chave, versao, rodada, descricao, conteudo, por_nome, quando }] */
export async function travasDoPedido(pedido, exec = q) {
  const codigo = String(pedido || '').trim();
  if (!codigo) return [];
  const { rows } = await exec(
    `SELECT id, etapa, tipo, chave, versao, rodada, descricao, conteudo, por_nome, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS quando
     FROM pcp_producao_cortado WHERE pedido = $1 ORDER BY id`, [codigo]);
  return rows.map((r) => ({ ...r, id: Number(r.id), versao: r.versao != null ? Number(r.versao) : null, rodada: r.rodada != null ? Number(r.rodada) : null }));
}

export const ACOES_DO_CORTADO = ['marcar', 'desmarcar', 'refazer', 'desfazer_refazer'];

const etiquetaDe = (plano, id) => {
  const p = ((plano && plano.pecas) || []).find((x) => Number(x.id) === Number(id));
  return p ? (p.etiqueta || `item ${p.item_seq != null ? p.item_seq : '?'} #${p.numero != null ? p.numero : '?'}`) : `peça ${id}`;
};

/**
 * Marca/desmarca o que foi cortado no plano EMITIDO do pedido (o de maior versão).
 * @param dados {
 *   acao: 'marcar' | 'desmarcar' | 'refazer' | 'desfazer_refazer',
 *   versao: a versão do plano que a tela mostra (outra = 409: o plano foi reemitido enquanto se olhava),
 *   rodada?, etapa?: 'perfis' | 'tecido', barras?: [{ perfil, n }], rolos?: [chave], faixas?: [chave],   (marcar/desmarcar)
 *   pecas?: [{ peca_id, etapa, perfil? }], motivo?                                                       (refazer)
 * }
 * @returns { inseridas, removidas, travas }
 */
export async function alterarCortado(pedido, dados = {}, { userId = null, userNome = null } = {}) {
  const codigo = String(pedido || '').trim();
  if (!codigo) throw new HttpError(422, 'Informe o pedido');
  const acao = String(dados.acao || '');
  if (!ACOES_DO_CORTADO.includes(acao)) throw new HttpError(422, `Ação inválida — use uma de: ${ACOES_DO_CORTADO.join(', ')}`);
  const etapa = dados.etapa == null || dados.etapa === '' ? null : String(dados.etapa);
  if (etapa != null && !ETAPAS_DA_TRAVA.includes(etapa)) throw new HttpError(422, 'etapa deve ser "perfis" ou "tecido"');
  const rodada = dados.rodada == null || dados.rodada === '' ? null : Number(dados.rodada);
  if (rodada != null && !(Number.isInteger(rodada) && rodada > 0 && rodada < 1000)) throw new HttpError(422, 'rodada inválida');
  const lista = (v, max, nome) => {
    if (v == null) return [];
    if (!Array.isArray(v)) throw new HttpError(422, `${nome}: envie uma lista`);
    if (v.length > max) throw new HttpError(422, `${nome}: no máximo ${max} por vez`);
    return v;
  };
  const barras = lista(dados.barras, 2000, 'barras');
  const rolos = lista(dados.rolos, 500, 'rolos').map((x) => String(x || '').slice(0, 300));
  const faixas = lista(dados.faixas, 3000, 'faixas').map((x) => String(x || '').slice(0, 300));
  const pecas = lista(dados.pecas, 500, 'pecas');
  const motivo = String(dados.motivo || '').trim().slice(0, 200) || null;

  const client = await pool.connect();
  const exec = (sql, params) => client.query(sql, params);
  try {
    await client.query('BEGIN');
    // a marca e a emissão não se cruzam (a mesma trava da emissão: uma de cada vez por pedido)
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pcp:emissao:${codigo}`]);
    const { rows: ult } = await client.query('SELECT versao, plano FROM pcp_producao_emissoes WHERE pedido = $1 ORDER BY versao DESC LIMIT 1', [codigo]);
    if (!ult[0]) throw new HttpError(409, 'O plano deste pedido ainda não foi EMITIDO — emita o plano (ou imprima um documento do lote) antes de marcar o que foi cortado.');
    const versao = Number(ult[0].versao);
    if (dados.versao != null && Number(dados.versao) !== versao) {
      throw new HttpError(409, `O plano foi reemitido (agora é a versão ${versao}) enquanto a tela mostrava a versão ${Number(dados.versao)} — recarregue e marque de novo.`);
    }
    const plano = ult[0].plano || {};
    const atuais = await travasDoPedido(codigo, exec);
    let inseridas = 0; let removidas = 0;

    if (acao === 'marcar') {
      if (rodada == null && !barras.length && !rolos.length && !faixas.length) throw new HttpError(422, 'Diga o que marcar: a rodada, as barras, os rolos ou as faixas');
      const { linhas, nao_achados: naoAchados } = travasParaMarcar(plano, { rodada, etapa, barras, rolos, faixas });
      if (naoAchados.length) throw new HttpError(422, `Não está no plano emitido (versão ${versao}): ${naoAchados.slice(0, 5).join('; ')}${naoAchados.length > 5 ? '…' : ''} — recarregue a tela.`);
      if (!linhas.length) throw new HttpError(422, rodada != null ? `A rodada ${rodada} não tem ${etapa === 'perfis' ? 'barras' : (etapa === 'tecido' ? 'tecido' : 'nada')} a marcar neste plano.` : 'Nada a marcar.');
      for (const l of linhas) {
        const r = await client.query(
          `INSERT INTO pcp_producao_cortado (pedido, etapa, tipo, chave, versao, rodada, descricao, conteudo, por, por_nome)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10) ON CONFLICT (pedido, etapa, tipo, chave) DO NOTHING`,
          [codigo, l.etapa, l.tipo, l.chave, versao, l.rodada, String(l.descricao || '').slice(0, 300), JSON.stringify(l.conteudo), userId, userNome]);
        inseridas += r.rowCount;
      }
    } else if (acao === 'desmarcar') {
      // o que desmarcar: a rodada (as marcas dela), ou as barras/rolos/faixas escolhidos
      let alvos = [];
      if (rodada != null) {
        alvos = atuais.filter((x) => x.tipo !== 'refazer' && Number(x.rodada) === rodada && (!etapa || x.etapa === etapa));
      }
      if (barras.length || rolos.length || faixas.length) {
        const { linhas } = travasParaMarcar(plano, { barras, rolos, faixas });
        const chaves = new Set(linhas.map((l) => `${l.tipo}|${l.chave}`));
        // desmarcar o ROLO desmarca também as faixas dele
        for (const l of linhas.filter((x) => x.tipo === 'rolo')) {
          for (const f of (l.conteudo.rolo && l.conteudo.rolo.faixas) || []) chaves.add(`faixa|f|${l.chave.split('|').slice(1, 4).join('|')}|${Number(f.n)}`);
        }
        alvos.push(...atuais.filter((x) => chaves.has(`${x.tipo}|${x.chave}`)));
      }
      if (!alvos.length) throw new HttpError(422, 'Não há marca de cortado para desmarcar aí.');
      const ids = [...new Set(alvos.map((x) => Number(x.id)))];
      const r = await client.query('DELETE FROM pcp_producao_cortado WHERE pedido = $1 AND id = ANY($2::bigint[])', [codigo, ids]);
      removidas += r.rowCount;
      // a peça a REFAZER que não está mais em nada cortado: a marca não tem mais o que fazer
      const restam = prepararTravas(atuais.filter((x) => !ids.includes(Number(x.id))));
      const orfas = atuais.filter((x) => x.tipo === 'refazer' && !ids.includes(Number(x.id)) && !refazerValido(restam, x.etapa, x.conteudo));
      if (orfas.length) {
        const r2 = await client.query('DELETE FROM pcp_producao_cortado WHERE pedido = $1 AND id = ANY($2::bigint[])', [codigo, orfas.map((x) => Number(x.id))]);
        removidas += r2.rowCount;
      }
    } else if (acao === 'refazer') {
      if (!pecas.length) throw new HttpError(422, 'Diga as peças a refazer: [{ peca_id, etapa, perfil? }]');
      const tv = prepararTravas(atuais);
      for (const p of pecas) {
        const id = Number(p && p.peca_id);
        const et = String((p && p.etapa) || '');
        const perfil = p && p.perfil != null ? String(p.perfil).trim().slice(0, 160) : null;
        if (!Number.isInteger(id) || id <= 0) throw new HttpError(422, 'peca_id inválido');
        if (!ETAPAS_DA_TRAVA.includes(et)) throw new HttpError(422, 'etapa da peça a refazer deve ser "perfis" ou "tecido"');
        if (et === 'perfis' && !perfil) throw new HttpError(422, 'Diga o perfil da peça a refazer');
        const conteudo = { peca_id: id, ...(et === 'perfis' ? { perfil } : {}), ...(motivo ? { motivo } : {}) };
        if (!refazerValido(tv, et, conteudo)) {
          throw new HttpError(422, `${etiquetaDe(plano, id)}: ${et === 'tecido' ? 'a peça não está numa faixa marcada como cortada' : `a peça não tem corte numa barra cortada de «${perfil}»`} — só se refaz o que já foi cortado (o resto já entra no replanejamento).`);
        }
        const r = await client.query(
          `INSERT INTO pcp_producao_cortado (pedido, etapa, tipo, chave, versao, rodada, descricao, conteudo, por, por_nome)
           VALUES ($1,$2,'refazer',$3,$4,NULL,$5,$6::jsonb,$7,$8) ON CONFLICT (pedido, etapa, tipo, chave) DO NOTHING`,
          [codigo, et, chaveDoRefazer(et, id, perfil), versao, `Refazer ${etiquetaDe(plano, id)} — ${et === 'tecido' ? 'tecido' : perfil}`.slice(0, 300), JSON.stringify(conteudo), userId, userNome]);
        inseridas += r.rowCount;
      }
    } else {
      // desfazer_refazer
      if (!pecas.length) throw new HttpError(422, 'Diga as peças: [{ peca_id, etapa, perfil? }]');
      const chaves = pecas.map((p) => chaveDoRefazer(String((p && p.etapa) || ''), Number(p && p.peca_id), p && p.perfil));
      const r = await client.query(`DELETE FROM pcp_producao_cortado WHERE pedido = $1 AND tipo = 'refazer' AND chave = ANY($2::text[])`, [codigo, chaves]);
      removidas += r.rowCount;
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  const travas = await travasDoPedido(codigo);
  return { versao_marcada: travas.length ? Math.max(...travas.map((x) => Number(x.versao) || 0)) : null, travas };
}

/** a peça a refazer está mesmo no que foi cortado (no tecido: numa faixa cortada; nos perfis: numa barra cortada do perfil) */
function refazerValido(tv, etapa, conteudo) {
  const id = Number(conteudo && conteudo.peca_id);
  if (etapa === 'tecido') return tv.pecasNoTecidoCortado.has(id);
  const barras = tv.perfis.get(chaveMaterial(conteudo && conteudo.perfil)) || [];
  return barras.some((b) => (b.cortes || []).some((c) => Number(c.id) === id));
}

/** Pedido excluído: as marcas dele saem junto (a tabela guarda o código do pedido, sem cascata). */
export async function apagarCortadoDoPedido(pedido) {
  const codigo = String(pedido || '').trim();
  if (!codigo) return 0;
  const r = await q('DELETE FROM pcp_producao_cortado WHERE pedido = $1', [codigo]);
  return r.rowCount;
}
