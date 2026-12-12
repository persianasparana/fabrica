// 11/12/2026 — A BAIXA DO CORTE pelo Lote de produção (regra PURA; quem grava é `corte-feito-db.js`).
//
// Pedido do cliente (11/12): "tem corte de tecido e tem corte de perfil, preciso fazer isso em cada um, pois são setores
// diferentes; além do mais, na parte da montagem fica aparecendo «aguarda o corte» — como vou dar baixa no corte do tecido
// e do perfil?". O PCP marca o que JÁ FOI CORTADO, em separado no TECIDO e nos PERFIS:
//   · por RODADA — o documento de corte daquela rodada inteiro (o tecido: os rolos/faixas da rodada; os perfis: as barras);
//   · por PEÇA — o código da etiqueta (o tecido e/ou os perfis daquela peça).
// Gravar registra a etapa (início e fim) no SETOR DE CORTE de cada peça, como a bipagem faria — a montagem da parte libera
// quando o tecido e os perfis dela têm baixa (`andamentoDasPecas`) — e, na reemissão, o que foi cortado fica como está
// (`travadoDoPlano`). Desmarcar desfaz só a baixa feita AQUI (a bipada no setor fica).
//
// ⚠ A baixa NÃO segue a dependência do roteiro (`depende_de`): ela registra o que já aconteceu. (No cadastro de produção de
// 04/12 o roteiro das Estruturas de rolô tinha "Corte Perfil depende de Corte Tecido RL" e o inverso — a bipagem dos dois
// cortes ficava sempre recusada.)
import { setoresDeCorte, oQueOSetorCorta, oQueAPecaCorta } from './producao.js';

export const COISAS = ['tecido', 'perfis'];

const ids = (x, max = 5000) => [...new Set((Array.isArray(x) ? x : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, max);

/**
 * As marcas gravadas (`pcp_pedido_info.corte_feito`) que valem: só as da versão EM VIGOR do plano. As de uma versão
 * anterior já entraram no plano (o que foi cortado ficou travado na reemissão) e as peças já têm a etapa registrada.
 * @returns { versao, por, em, tecido: { rodadas, pecas }, perfis: { rodadas, pecas } }
 */
export function marcasDaBaixa(gravado, versao) {
  const g = gravado && typeof gravado === 'object' && !Array.isArray(gravado) ? gravado : null;
  const vale = !!(g && versao != null && Number(g.versao) === Number(versao));
  const out = { versao: versao != null ? Number(versao) : null, por: vale ? (g.por || null) : null, em: vale ? (g.em || null) : null };
  for (const c of COISAS) {
    const x = vale && g[c] && typeof g[c] === 'object' ? g[c] : {};
    out[c] = { rodadas: ids(x.rodadas, 200), pecas: ids(x.pecas) };
  }
  return out;
}

/**
 * O corpo da gravação: `{ tecido: { rodadas, pecas }, perfis: { rodadas, pecas } }` (cada lista = o estado DESEJADO).
 * @returns { marcas } ou { erro } (texto para o 422)
 */
export function lerMarcasDaBaixa(corpo) {
  const b = corpo && typeof corpo === 'object' ? corpo : {};
  const marcas = {};
  for (const c of COISAS) {
    const x = b[c] == null ? {} : b[c];
    if (typeof x !== 'object' || Array.isArray(x)) return { erro: `${c} deve ser { rodadas: [números], pecas: [ids] }` };
    for (const k of ['rodadas', 'pecas']) if (x[k] != null && !Array.isArray(x[k])) return { erro: `${c}.${k} deve ser uma lista de números` };
    marcas[c] = { rodadas: ids(x.rodadas, 200), pecas: ids(x.pecas) };
  }
  return { marcas };
}

/**
 * Os SETORES DE CORTE e o que cada um corta (`setoresDeCorte` + `oQueOSetorCorta` — a mesma leitura do andamento).
 * @returns { ids, nomes, corta: Map(id → 'tecido' | 'perfis' | 'tudo'), serve(id, coisa), daPeca(roteiro, coisa) }
 *   `daPeca`: os setores em que a baixa daquela coisa vai — com o ROTEIRO cadastrado, todos os setores de corte do roteiro
 *   que cortam aquilo (o andamento exige todos); sem roteiro, UM: o que corta exatamente aquilo, ou a célula/corte geral.
 */
export function setoresDaBaixa(setores, setoresCorte = null) {
  const corte = setoresDeCorte(setores, setoresCorte);
  const corta = new Map(corte.ids.map((sid, i) => [sid, oQueOSetorCorta(corte.nomes[i])]));
  const serve = (sid, coisa) => corta.get(sid) === 'tudo' || corta.get(sid) === coisa;
  const daPeca = (roteiro, coisa) => {
    const rot = Array.isArray(roteiro) ? roteiro.map(Number).filter((x) => Number.isFinite(x)) : [];
    if (rot.length) return corte.ids.filter((sid) => rot.includes(sid) && serve(sid, coisa));
    const exato = corte.ids.find((sid) => corta.get(sid) === coisa);
    if (exato != null) return [exato];
    const geral = corte.ids.find((sid) => corta.get(sid) === 'tudo');
    return geral != null ? [geral] : [];
  };
  return { ids: corte.ids, nomes: corte.nomes, corta, serve, daPeca };
}

/**
 * As peças com o corte de cada coisa REGISTRADO (fim da etapa num setor de corte que corta aquilo — bipagem ou baixa à
 * mão). É o que a reemissão trava além das marcas (`travadoDoPlano`, `porCoisa`).
 * @param pecas [{ id, etapas: [{ setor_id, fim }] }]
 * @returns { tecido: number[], perfis: number[] }
 */
export function cortadasPelasEtapas(pecas, setores, setoresCorte = null) {
  const s = setoresDaBaixa(setores, setoresCorte);
  const out = { tecido: [], perfis: [] };
  for (const p of pecas || []) {
    const fins = (p.etapas || []).filter((e) => e.fim && s.corta.has(Number(e.setor_id))).map((e) => Number(e.setor_id));
    for (const c of COISAS) if (fins.some((sid) => s.serve(sid, c))) out[c].push(Number(p.id));
  }
  return out;
}

/**
 * O CORTE de cada peça do plano emitido e as AÇÕES da baixa (o que registrar e o que desfazer).
 * @param o.retrato  o plano EMITIDO em vigor (`pecas`, `perfis[].barras[]`)
 * @param o.marcas   { tecido: { rodadas, pecas }, perfis: { rodadas, pecas } } — o estado desejado
 * @param o.pecas    a fila: [{ id, item_id, cod_barras?, conclusao, roteiro: [setor_id],
 *                             etapas: [{ setor_id, inicio, fim, inicio_manual, fim_manual }] }]
 * @param o.setores  [{ id, nome, ordem, ordem_corte }] · o.setoresCorte  ids do parâmetro `setores_de_corte`
 * @returns {
 *   setores: { tecido: [nomes], perfis: [nomes] },
 *   registrar: [{ peca, setor, item, inicio_novo, primeira }],   // etapa a registrar (início e fim) à mão
 *   desfazer: [{ peca, setor }],                                // baixa à mão que deixou de valer
 *   recusas: [{ peca, coisa, motivo }],
 *   rodadas: [{ n, tecido: { pecas, com_baixa }, perfis: { pecas, com_baixa } }],
 *   total: { tecido: { pecas, com_baixa, marcadas }, perfis: { … } } }
 */
export function baixaDoCorte({ retrato, marcas, pecas, setores, setoresCorte = null }) {
  const st = setoresDaBaixa(setores, setoresCorte);
  const nomeDe = new Map((setores || []).map((s) => [Number(s.id), s.nome]));
  const m = marcas || {};
  const conj = (c, k) => new Set(((m[c] && m[c][k]) || []).map(Number));
  const rodadas = { tecido: conj('tecido', 'rodadas'), perfis: conj('perfis', 'rodadas') };
  const marcadas = { tecido: conj('tecido', 'pecas'), perfis: conj('perfis', 'pecas') };
  const doPlano = new Map(((retrato && retrato.pecas) || []).map((p) => [Number(p.id), p]));
  // as barras de cada peça: a rodada de cada uma e se já estava travada (cortada antes da reemissão)
  const barrasDe = new Map();
  for (const x of (retrato && retrato.perfis) || []) {
    for (const b of x.barras || []) {
      for (const c of b.cortes || []) {
        const id = Number(c.id);
        if (!id) continue;
        if (!barrasDe.has(id)) barrasDe.set(id, []);
        barrasDe.get(id).push({ rodada: b.rodada == null ? null : Number(b.rodada), travada: b.travada === true });
      }
    }
  }
  const registrar = []; const desfazer = []; const recusas = [];
  const porRodada = new Map();
  const conta = (n, coisa, comBaixa) => {
    if (n == null) return;
    if (!porRodada.has(n)) porRodada.set(n, { n, tecido: { pecas: 0, com_baixa: 0 }, perfis: { pecas: 0, com_baixa: 0 } });
    const r = porRodada.get(n)[coisa];
    r.pecas += 1; if (comBaixa) r.com_baixa += 1;
  };
  const total = { tecido: { pecas: 0, com_baixa: 0, marcadas: marcadas.tecido.size }, perfis: { pecas: 0, com_baixa: 0, marcadas: marcadas.perfis.size } };
  const comInicio = new Set();
  for (const p of pecas || []) if ((p.etapas || []).some((e) => e.inicio)) comInicio.add(Number(p.id));
  for (const p of pecas || []) {
    const id = Number(p.id);
    const pp = doPlano.get(id);
    // o que a peça TEM PARA CORTAR pelo plano (fora do plano emitido: os dois — o lado seguro, como o andamento)
    const precisa = (pp && oQueAPecaCorta(pp)) || { tecido: true, perfis: true };
    const etapas = p.etapas || [];
    const etapaEm = (sid) => etapas.find((e) => Number(e.setor_id) === sid) || null;
    // BIPADO: a etapa de um setor que corta aquilo terminou pela bipagem (não pela baixa à mão)
    const bipado = (coisa) => etapas.some((e) => e.fim && !e.fim_manual && st.corta.has(Number(e.setor_id)) && st.serve(Number(e.setor_id), coisa));
    const bs = barrasDe.get(id) || [];
    const t = pp && pp.tecido ? pp.tecido : null;
    // MARCADO pelo PCP (a peça, ou a rodada inteira do documento daquela coisa)
    const pelaRodada = {
      tecido: !!(t && t.rodada != null && rodadas.tecido.has(Number(t.rodada))),
      // todas as barras com corte da peça já cortadas: as das rodadas marcadas e as travadas (ao menos uma rodada marcada)
      perfis: bs.some((b) => b.rodada != null && rodadas.perfis.has(b.rodada)) && bs.every((b) => b.travada || (b.rodada != null && rodadas.perfis.has(b.rodada))),
    };
    const marcado = (c) => marcadas[c].has(id) || pelaRodada[c];
    // CORTADO: o que o PCP marcou, o que o plano já trazia travado (cortado antes da reemissão) ou o que foi bipado
    const cortado = {
      tecido: precisa.tecido ? (marcado('tecido') || bipado('tecido') || !!(t && t.travado === true)) : null,
      perfis: precisa.perfis ? (marcado('perfis') || bipado('perfis') || (bs.length > 0 && bs.every((b) => b.travada))) : null,
    };
    // os setores da baixa: por setor, as coisas que ele corta e a peça tem para cortar
    const daCoisa = { tecido: precisa.tecido ? st.daPeca(p.roteiro, 'tecido') : [], perfis: precisa.perfis ? st.daPeca(p.roteiro, 'perfis') : [] };
    const porSetor = new Map();
    for (const c of COISAS) {
      if (!precisa[c]) continue;
      if (!daCoisa[c].length) {
        if (marcado(c)) recusas.push({ peca: id, coisa: c, motivo: `sem setor de corte ${c === 'tecido' ? 'do tecido' : 'dos perfis'} ${(p.roteiro || []).length ? 'no roteiro da Estrutura' : 'cadastrado'}` });
        continue;
      }
      for (const sid of daCoisa[c]) {
        if (!porSetor.has(sid)) porSetor.set(sid, []);
        porSetor.get(sid).push(c);
      }
    }
    const progrediu = !!p.conclusao || etapas.some((e) => (e.inicio || e.fim) && !st.corta.has(Number(e.setor_id)));
    const daPecaAgora = [];
    for (const [sid, coisas] of porSetor) {
      const quer = coisas.every((c) => cortado[c] === true);
      const e = etapaEm(sid);
      if (quer && !(e && e.fim)) {
        daPecaAgora.push({ peca: id, setor: sid, item: p.item_id != null ? Number(p.item_id) : null, inicio_novo: !(e && e.inicio), primeira: false });
      } else if (!quer && e && e.fim && e.fim_manual) {
        if (progrediu) recusas.push({ peca: id, coisa: coisas.join('+'), motivo: `a peça já seguiu adiante (${p.conclusao ? 'embalada' : 'etapa noutro setor'}) — a baixa de ${nomeDe.get(sid) || 'corte'} fica` });
        else desfazer.push({ peca: id, setor: sid });
      }
    }
    // a 1ª etapa da peça (nenhum setor começado antes): quem grava avisa o Compras e o ciclo, como a 1ª bipagem
    if (!comInicio.has(id) && daPecaAgora.some((r) => r.inicio_novo)) for (const r of daPecaAgora) r.primeira = true;
    registrar.push(...daPecaAgora);
    // a situação de cada coisa: COM BAIXA = todos os setores dela com a etapa terminada (agora, antes de gravar)
    for (const c of COISAS) {
      if (!precisa[c]) continue;
      const lista = daCoisa[c];
      const comBaixa = lista.length > 0 && lista.every((sid) => { const e = etapaEm(sid); return !!(e && e.fim); });
      total[c].pecas += 1; if (comBaixa) total[c].com_baixa += 1;
      const n = c === 'tecido' ? (t && t.rodada != null ? Number(t.rodada) : null) : (bs.length ? Math.max(...bs.map((b) => (b.rodada == null ? 0 : b.rodada))) || null : null);
      conta(n, c, comBaixa);
    }
  }
  const nomes = (c) => [...new Set((pecas || []).flatMap((p) => st.daPeca(p.roteiro, c)))].map((sid) => nomeDe.get(sid) || `#${sid}`);
  return {
    setores: { tecido: nomes('tecido'), perfis: nomes('perfis') },
    registrar, desfazer, recusas,
    rodadas: [...porRodada.values()].sort((a, b) => a.n - b.n),
    total,
  };
}
