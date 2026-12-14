/**
 * O CLIENTE E O ENDEREÇO DA INSTALAÇÃO no documento 4 · Entrega e instalação (14/12/2026, versão 2026.12.14d).
 * Pedido do cliente, logo depois de aprovar a ficha de instalação (2026.12.14c): "esqueci de pedir uma coisa, na instalação,
 * precisa ter os dados completos do cliente, endereço de instalação e etc".
 *
 * O dono desses dados é o COMERCIAL: eles são lidos NA HORA do `GET /pedidos/:id` de lá (a MESMA chamada da liberação,
 * X-Service-Key, `pcp_pedido_info.comercial_id`), com timeout curto (3 s) e cache curto em memória (60 s por pedido; 15 s
 * quando falha) — NADA é gravado no banco da Fábrica. A rota acrescenta o quadro DEPOIS do plano (`cliente_instalacao` ao lado de
 * `etiquetas`/`corte_feito`): fora do retrato do plano emitido, e "Conferir com o plano de agora" não muda por causa dele.
 *
 * O ENDEREÇO DA INSTALAÇÃO é o da MESMA regra do PDF do pedido do Comercial (v2.93.0 — `pdf-pedido.ts`): o "outro endereço
 * de entrega" informado no pedido (`enderecoEntrega`) quando preenchido; senão o endereço do CADASTRO do cliente (endereço,
 * número · complemento · bairro · cidade/UF · CEP). O quadro diz de onde veio. O EMPREENDIMENTO (e a unidade) do pedido vai
 * junto, com o endereço dele.
 *
 * Mesma regra da ficha (2026.12.14c): campo vazio, ZERO ou valor cru ("null", "true") não sai. Sem o Comercial (fora do
 * ar, sem a chave, ou pedido manual/legado sem `comercial_id`): o que a Fábrica já tem (o nome do cliente, o vendedor, a
 * data de entrega, as observações do pedido) com `disponivel: false` — o documento sai assim mesmo, com o aviso.
 */
import { q } from './db.js';
import { chamar, configurado } from './comercial-client.js';

/** o tempo máximo de espera pelo Comercial (a leitura corre junto com o cálculo do plano; no plano JÁ emitido, que sai
 *  em décimos de segundo, é o que o lote pode esperar a mais — o Comercial na mesma máquina responde em menos de 1 s) */
export const TIMEOUT_MS = 3000;
/** quanto tempo a resposta do Comercial vale (por pedido); a falha vale menos (o Comercial pode voltar logo) — e, com o
 *  Comercial travado, nem toda abertura de documento espera o timeout */
export const CACHE_OK_MS = 60_000;
export const CACHE_FALHA_MS = 15_000;
const CACHE_MAX = 100;
/** as observações do pedido no quadro (o quadro inteiro tem de caber na 1ª folha) */
export const OBS_MAX = 1500;

const CRU = new Set(['null', 'undefined', 'nan', '[object object]', 'true', 'false']);
const ehZero = (s) => /^-?0+([.,]0+)?$/.test(s);

/** texto de UMA linha sem ruído: vazio, ZERO ("0", "0,00") ou valor cru ("null", "true") = null */
export function limpo(v) {
  if (v == null || typeof v === 'object') return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (!s || CRU.has(s.toLowerCase()) || ehZero(s)) return null;
  return s;
}

/** texto livre (observações, o endereço digitado no pedido): as linhas ficam, os espaços sobrando saem; `max` corta */
export function textoLivre(v, max = 0) {
  if (v == null || typeof v === 'object') return null;
  const linhas = String(v).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t\f\v]+/g, ' ').trim()).filter(Boolean);
  let s = linhas.join('\n');
  if (!s || CRU.has(s.toLowerCase()) || ehZero(s)) return null;
  if (max > 0 && s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, '')}… (continua no pedido)`;
  return s;
}

const juntar = (partes, sep) => partes.map(limpo).filter(Boolean).join(sep);

/**
 * O endereço de um cadastro (cliente ou empreendimento) em UMA linha — a regra do PDF do pedido do Comercial
 * (`pdf-pedido.ts`, v2.93.0): "endereço, número · complemento · bairro · cidade/UF · CEP". Sem nada = null.
 */
export function enderecoDe(x) {
  if (!x || typeof x !== 'object') return null;
  return juntar([juntar([x.endereco, x.numero], ', '), x.complemento, x.bairro, juntar([x.cidade, x.estado], '/'), x.cep], ' · ') || null;
}

/** CPF ou CNPJ com o rótulo certo (pelo número de dígitos; sem conseguir, pelo tipo de pessoa); só dígitos = formatado */
export function documentoDe(c) {
  const bruto = limpo(c && c.cpfCnpj);
  if (!bruto) return null;
  const dig = bruto.replace(/\D/g, '');
  const tipo = String((c && c.tipoPessoa) || '').toUpperCase();
  const rotulo = dig.length === 14 ? 'CNPJ' : dig.length === 11 ? 'CPF' : tipo === 'PJ' ? 'CNPJ' : tipo === 'PF' ? 'CPF' : 'CPF/CNPJ';
  let texto = bruto;
  if (/^\d+$/.test(bruto) && dig.length === 11) texto = dig.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  if (/^\d+$/.test(bruto) && dig.length === 14) texto = dig.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  return { rotulo, texto };
}

/**
 * Do detalhe do pedido do Comercial, SÓ o que o quadro usa (o detalhe inteiro traz todos os itens — é isso que fica 60 s
 * na memória, não o pedido inteiro).
 */
export function extrairDoPedido(detalhe) {
  if (!detalhe || typeof detalhe !== 'object' || Array.isArray(detalhe)) return null;
  const c = detalhe.client && typeof detalhe.client === 'object' ? detalhe.client : null;
  const e = detalhe.empreendimento && typeof detalhe.empreendimento === 'object' ? detalhe.empreendimento : null;
  const pega = (o, chaves) => (o ? Object.fromEntries(chaves.map((k) => [k, o[k] == null ? null : o[k]])) : null);
  return {
    pedidoCodigo: detalhe.pedidoCodigo == null ? null : detalhe.pedidoCodigo,
    enderecoEntrega: detalhe.enderecoEntrega == null ? null : detalhe.enderecoEntrega,
    unidade: detalhe.unidade == null ? null : detalhe.unidade,
    observacoes: detalhe.observacoes == null ? null : detalhe.observacoes,
    consultor: detalhe.consultor && typeof detalhe.consultor === 'object' ? { nome: detalhe.consultor.nome == null ? null : detalhe.consultor.nome } : null,
    client: pega(c, ['nome', 'nomeFantasia', 'tipoPessoa', 'cpfCnpj', 'telefone', 'telefoneAlt', 'email', 'contatoNome', 'contatoCargo',
      'contatoCelular', 'contatoEmail', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado', 'cep']),
    empreendimento: pega(e, ['nome', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado', 'cep']),
  };
}

const dataIso = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);
const iguais = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * PURO — o quadro "CLIENTE E ENDEREÇO DA INSTALAÇÃO" (a chave `cliente_instalacao` do lote). `leitura` = o que
 * `lerClienteDaInstalacao` devolveu ({ local, detalhe, motivo }); `doc` = o lote (o nome do cliente e a data prometida
 * de reserva). Nada é tocado. Campo vazio = null (a página não o imprime).
 *   { disponivel, motivo, cliente: { nome, nome_fantasia, documento: {rotulo, texto}, telefone, telefone_alt, email },
 *     contato: { nome, cargo, celular, email } | null, endereco: { texto, origem: 'pedido' | 'cadastro' } | null,
 *     empreendimento: { nome, unidade, endereco } | null, consultor, data_entrega: 'AAAA-MM-DD', observacoes }
 */
export function quadroDaInstalacao({ local = null, detalhe = null, motivo = null } = {}, doc = null) {
  const l = local && typeof local === 'object' ? local : {};
  const d = detalhe && typeof detalhe === 'object' && !Array.isArray(detalhe) ? detalhe : null;
  const nomeLocal = limpo(l.cliente) || limpo(doc && doc.cliente);
  // a data prometida guardada no PCP (sincronizada com o Comercial); sem ela, a do lote (a do cabeçalho do documento)
  const dataEntrega = dataIso(l.data_entrega) || dataIso(doc && doc.data_cliente);
  if (!d) {
    return {
      disponivel: false,
      motivo: motivo || 'indisponivel',
      cliente: { nome: nomeLocal, nome_fantasia: null, documento: null, telefone: null, telefone_alt: null, email: null },
      contato: null,
      endereco: null,
      empreendimento: null,
      consultor: limpo(l.vendedor),
      data_entrega: dataEntrega,
      observacoes: textoLivre(l.observacoes, OBS_MAX),
    };
  }
  const c = d.client && typeof d.client === 'object' ? d.client : {};
  const nome = limpo(c.nome) || nomeLocal;
  const fantasia = limpo(c.nomeFantasia);
  const telefone = limpo(c.telefone);
  const telefoneAlt = limpo(c.telefoneAlt);
  const contato = { nome: limpo(c.contatoNome), cargo: limpo(c.contatoCargo), celular: limpo(c.contatoCelular), email: limpo(c.contatoEmail) };
  // o endereço da instalação: o "outro endereço de entrega" do pedido › o do cadastro do cliente (a regra do PDF do pedido)
  const entrega = textoLivre(d.enderecoEntrega);
  const cadastro = enderecoDe(c);
  const emp = d.empreendimento && typeof d.empreendimento === 'object' ? d.empreendimento : null;
  const empreendimento = { nome: limpo(emp && emp.nome), unidade: limpo(d.unidade), endereco: enderecoDe(emp) };
  return {
    disponivel: true,
    motivo: null,
    cliente: {
      nome,
      nome_fantasia: fantasia && !iguais(fantasia, nome) ? fantasia : null,
      documento: documentoDe(c),
      telefone,
      telefone_alt: telefoneAlt && telefoneAlt.replace(/\D/g, '') !== String(telefone || '').replace(/\D/g, '') ? telefoneAlt : null,
      email: limpo(c.email),
    },
    contato: Object.values(contato).some(Boolean) ? contato : null,
    endereco: entrega ? { texto: entrega.split('\n').join(' · '), origem: 'pedido' } : (cadastro ? { texto: cadastro, origem: 'cadastro' } : null),
    empreendimento: Object.values(empreendimento).some(Boolean) ? empreendimento : null,
    consultor: limpo(d.consultor && d.consultor.nome) || limpo(l.vendedor),
    data_entrega: dataEntrega,
    observacoes: textoLivre(d.observacoes, OBS_MAX),
  };
}

// ── a leitura no Comercial, com o cache curto ─────────────────────────────────────────────────────────────────────
const cache = new Map(); // `${pedido}|${comercial_id}` → { ate, promessa }

/** (testes) esvazia o cache */
export function limparCacheDaInstalacao() { cache.clear(); }

const erroCom = (mensagem, motivo) => Object.assign(new Error(mensagem), { motivo });

/**
 * O que o quadro precisa: a linha do pedido no PCP (`pcp_pedido_info`: o vínculo com o Comercial e o que a liberação
 * guardou) e o detalhe do pedido no Comercial (só o que o quadro usa). NUNCA rejeita: sem o Comercial, `detalhe: null` e o
 * `motivo` — 'sem_comercial_id' (pedido manual ou anterior à integração) · 'nao_configurado' (sem COMERCIAL_SERVICE_KEY)
 * · 'comercial_indisponivel' (fora do ar, sem resposta a tempo, chave recusada, erro) · 'resposta_invalida' ·
 * 'pedido_diferente' (o Comercial devolveu outro pedido — o quadro nunca mostra o cliente de outro pedido) · 'banco'.
 */
export async function lerClienteDaInstalacao(pedido, {
  exec = q, chamarComercial = chamar, estaConfigurado = configurado, agora = Date.now,
} = {}) {
  const codigo = String(pedido || '').trim();
  let local = null;
  try {
    const { rows } = await exec(
      `SELECT comercial_id, cliente, vendedor, observacoes, to_char(data_entrega, 'YYYY-MM-DD') AS data_entrega
         FROM pcp_pedido_info WHERE pedido = $1`, [codigo]);
    local = rows[0] || null;
  } catch (e) {
    console.warn(`[instalacao] ${codigo}: não consegui ler o pedido no PCP (${e.message})`);
    return { local: null, detalhe: null, motivo: 'banco' };
  }
  const id = limpo(local && local.comercial_id);
  if (!id) return { local, detalhe: null, motivo: 'sem_comercial_id' };
  if (!estaConfigurado()) return { local, detalhe: null, motivo: 'nao_configurado' };
  const chave = `${codigo}|${id}`;
  const t = agora();
  for (const [k, v] of cache) if (v.ate <= t) cache.delete(k); // o que venceu sai (o mapa é pequeno)
  let entrada = cache.get(chave);
  if (!entrada) {
    entrada = { ate: t + CACHE_OK_MS, promessa: null };
    const esta = entrada;
    esta.promessa = Promise.resolve()
      .then(() => chamarComercial('GET', `/pedidos/${encodeURIComponent(id)}`, undefined, { timeoutMs: TIMEOUT_MS }))
      .then((resposta) => {
        const detalhe = extrairDoPedido(resposta);
        if (!detalhe) throw erroCom('o Comercial respondeu sem o pedido', 'resposta_invalida');
        if (detalhe.pedidoCodigo && String(detalhe.pedidoCodigo).trim() !== codigo) {
          throw erroCom(`o Comercial devolveu o pedido ${String(detalhe.pedidoCodigo).slice(0, 40)}`, 'pedido_diferente');
        }
        return { detalhe, motivo: null };
      })
      .catch((e) => {
        esta.ate = agora() + CACHE_FALHA_MS;
        console.warn(`[instalacao] ${codigo}: dados do cliente indisponíveis no Comercial agora (${String(e.message || e).slice(0, 200)})`);
        return { detalhe: null, motivo: e.motivo || 'comercial_indisponivel' };
      });
    cache.set(chave, esta);
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  const r = await entrada.promessa;
  return { local, detalhe: r.detalhe, motivo: r.motivo };
}
