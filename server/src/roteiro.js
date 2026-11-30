/**
 * Roteiro por LINHA de construção (P0 do planejamento, 06/11/2026) — para as
 * peças SEM Estrutura do Produto local (cortina, cortina fixa, celular,
 * vertical, toldo). Cadastro em `pcp_config.roteiro_linhas` (JSON
 * `{ linha: [nomes de setor em ordem] }`, semeado em db.js); os nomes viram
 * ids de `pcp_setores` e o roteiro é SEQUENCIAL (cada setor depende do anterior).
 * Compartilhado pela bipagem (routes/pcp.js) e pelo planejamento de carga (carga.js).
 */
export async function roteiroDaLinha(exec, linha) {
  if (!linha) return [];
  const { rows } = await exec(`SELECT valor FROM pcp_config WHERE chave = 'roteiro_linhas'`);
  let cfg = {};
  try { cfg = rows[0] && rows[0].valor ? JSON.parse(rows[0].valor) : {}; } catch { cfg = {}; }
  const nomes = Array.isArray(cfg[linha]) ? cfg[linha] : [];
  if (!nomes.length) return [];
  const { rows: setores } = await exec('SELECT id, nome FROM pcp_setores WHERE ativo = TRUE');
  const idDe = (nome) => {
    const n = String(nome).trim().toLowerCase();
    const s = setores.find((x) => String(x.nome).trim().toLowerCase() === n);
    return s ? Number(s.id) : null;
  };
  const ids = nomes.map(idDe).filter((x) => x != null);
  return ids.map((id, i) => ({ setor_id: id, depende_de: i > 0 ? [ids[i - 1]] : [] }));
}

/**
 * O que o cadastro por LINHA resolve HOJE, para conferência e para a tela de Parâmetros: por linha, os nomes
 * gravados (na ordem), os setores que existem e os NOMES que não batem com setor ativo nenhum — esses são
 * ignorados pelo roteiro, e a bipagem recusa a peça em setor que não está no roteiro dela.
 * @returns [{ linha, nomes: [nome gravado], setores: [nome], faltam: [nome] }]
 */
export async function roteirosDasLinhas(exec, linhas = []) {
  const { rows } = await exec(`SELECT valor FROM pcp_config WHERE chave = 'roteiro_linhas'`);
  let cfg = {};
  try { cfg = rows[0] && rows[0].valor ? JSON.parse(rows[0].valor) : {}; } catch { cfg = {}; }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) cfg = {};
  const { rows: setores } = await exec('SELECT id, nome FROM pcp_setores WHERE ativo = TRUE');
  const acha = (nome) => setores.find((x) => String(x.nome).trim().toLowerCase() === String(nome).trim().toLowerCase());
  // as linhas do cadastro e as que a fábrica pode cadastrar (`linhas`), mesmo ainda sem caminho
  return [...new Set([...Object.keys(cfg), ...(linhas || [])])].sort().map((linha) => {
    const nomes = Array.isArray(cfg[linha]) ? cfg[linha].map((x) => String(x)) : [];
    return { linha, nomes, setores: nomes.map(acha).filter(Boolean).map((x) => x.nome), faltam: nomes.filter((n) => !acha(n)) };
  });
}

/**
 * Confere o caminho por linha que a tela mandou (PURO): `{ linha: [nomes] | 'a, b, c' }`.
 * Cada nome tem de ser um setor ATIVO (sem diferenciar maiúsculas) — o nome gravado é o do cadastro; lista vazia
 * = a linha fica sem caminho (a peça aceita qualquer setor). Linha que não é das "sem Estrutura" é recusada.
 * @returns { linhas: { linha: [nome do cadastro] }, erro: string | null }
 */
export function conferirRoteirosDasLinhas(dados, setoresAtivos, linhasValidas) {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return { linhas: {}, erro: 'Envie o caminho como { linha: [setores na ordem] }' };
  const acha = (nome) => (setoresAtivos || []).find((x) => String(x.nome).trim().toLowerCase() === String(nome).trim().toLowerCase());
  const linhas = {};
  for (const [linha, bruto] of Object.entries(dados)) {
    if (!(linhasValidas || []).includes(linha)) return { linhas: {}, erro: `Linha "${linha}" não é uma das linhas sem Estrutura do Produto (${(linhasValidas || []).join(', ')})` };
    const nomes = (Array.isArray(bruto) ? bruto : String(bruto == null ? '' : bruto).split(/[,;>→\n]+/)).map((x) => String(x).trim()).filter(Boolean);
    const saida = [];
    for (const n of nomes) {
      const s = acha(n);
      if (!s) return { linhas: {}, erro: `Linha ${linha}: o setor "${n}" não existe no cadastro de setores (ou está inativo)` };
      if (saida.includes(s.nome)) return { linhas: {}, erro: `Linha ${linha}: o setor "${s.nome}" aparece duas vezes` };
      saida.push(s.nome);
    }
    linhas[linha] = saida;
  }
  return { linhas, erro: null };
}

/** Grava o caminho das linhas enviadas (as outras ficam como estão). Lança o texto do erro de conferência. */
export async function gravarRoteirosDasLinhas(exec, dados, linhasValidas) {
  const { rows: setores } = await exec('SELECT id, nome FROM pcp_setores WHERE ativo = TRUE');
  const r = conferirRoteirosDasLinhas(dados, setores, linhasValidas);
  if (r.erro) { const e = new Error(r.erro); e.conferencia = true; throw e; }
  const { rows } = await exec(`SELECT valor FROM pcp_config WHERE chave = 'roteiro_linhas'`);
  let atual = {};
  try { atual = rows[0] && rows[0].valor ? JSON.parse(rows[0].valor) : {}; } catch { atual = {}; }
  if (!atual || typeof atual !== 'object' || Array.isArray(atual)) atual = {};
  const novo = { ...atual, ...r.linhas };
  await exec(`INSERT INTO pcp_config (chave, valor) VALUES ('roteiro_linhas', $1) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify(novo)]);
  return novo;
}
