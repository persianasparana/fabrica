/**
 * O ROTEIRO DE PRODUÇÃO que a bipagem não consegue seguir até a Embalagem (15/12/2026, 2026.12.15b) — só LÊ, não muda cadastro.
 * Usado pela conferência do deploy (`deploy/aplicar-proximo-corte-e-previsao.sh`) e por quem quiser conferir o servidor:
 *
 *   node bin/conferir-roteiros.js
 *
 * Lista: o setor da EMBALAGEM da fábrica (e se o fim dele dá baixa na peça pela bipagem — status "final"); as ESTRUTURAS DO PRODUTO
 * com roteiro que tem dependência circular, setor que não existe ou que não chega à Embalagem (com a sugestão de roteiro); e o
 * caminho por LINHA das peças sem Estrutura (cortina, cortina fixa, celular, vertical, toldo) com o mesmo problema. A regra é
 * `src/caminho-producao.js problemasDoRoteiro` (com teste). O que fazer: PCP → Estrutura do Produto → Roteiro (e Parâmetros →
 * "Peças sem Estrutura do Produto" para as linhas). Enquanto isso, a baixa da embalagem pelo Lote de produção fecha as etapas sem a
 * bipagem. Saída: 0 = nada a acertar · 1 = há roteiro a acertar (só aviso — o deploy segue) · 2 = não deu para ler.
 */
import 'dotenv/config';
import { pool, q } from '../src/db.js';
import { conferirRoteiros, setoresAtivos } from '../src/roteiro-producao.js';
import { carregarProducaoCfg } from '../src/producao-pedido.js';

let rc = 0;
try {
  const [setores, cfg] = await Promise.all([setoresAtivos(), carregarProducaoCfg()]);
  const r = await conferirRoteiros({ setores, setoresCorte: cfg.setores_de_corte });
  const { rows: st } = await q(`SELECT st.nome AS status, COALESCE(st.final, FALSE) AS final FROM pcp_setores s LEFT JOIN pcp_status st ON st.id = s.status_id WHERE s.id = $1`, [r.embalagem ? r.embalagem.id : 0]);
  const { rows: tot } = await q('SELECT count(*)::int AS n FROM pcp_produtos');
  console.log(`  Embalagem: ${r.embalagem ? `«${r.embalagem.nome}» (pelo ${r.embalagem.pelo === 'nome' ? 'nome' : r.embalagem.pelo === 'status_final' ? 'status final' : 'último setor que não é de corte'})` : 'NENHUM setor que não seja de corte — cadastre a Embalagem em Setores'}`);
  if (r.embalagem && st[0] && !st[0].final) console.log(`    ATENÇÃO: o status do setor («${st[0].status || 'nenhum'}») não é "final" — o FIM da Embalagem pela bipagem NÃO dá baixa na peça (a baixa da embalagem pelo Lote dá). Para a bipagem dar: Setores/Status → marque o status do setor como final.`);
  console.log(`  Estruturas do Produto: ${tot[0].n} · ${r.vazias} sem roteiro (a bipagem aceita qualquer setor) · ${r.estruturas.length} com roteiro a acertar`);
  const porProblema = new Map();
  for (const e of r.estruturas) {
    const chave = `${e.problemas.map((p) => p.texto).join(' · ')}|${e.sugestao || ''}`;
    if (!porProblema.has(chave)) porProblema.set(chave, { problemas: e.problemas, sugestao: e.sugestao, nomes: [] });
    porProblema.get(chave).nomes.push(`${e.nome}${e.ativo ? '' : ' (inativa)'}`);
  }
  for (const g of porProblema.values()) {
    console.log(`    ATENÇÃO — ${g.nomes.length} Estrutura(s): ${g.nomes.slice(0, 6).join('; ')}${g.nomes.length > 6 ? `; e mais ${g.nomes.length - 6}` : ''}`);
    for (const p of g.problemas) console.log(`      · ${p.texto}`);
    if (g.sugestao) console.log(`      O que fazer (PCP → Estrutura do Produto → Roteiro): ${g.sugestao}`);
  }
  for (const l of r.linhas) {
    console.log(`    ATENÇÃO — linha "${l.linha}" (caminho: ${l.nomes.join(' → ')})`);
    for (const p of l.problemas) console.log(`      · ${p.texto}`);
    console.log('      O que fazer: PCP → Planejado × consumido → Parâmetros → "Peças sem Estrutura do Produto"');
  }
  if (!r.estruturas.length && !r.linhas.length) console.log('    OK: nenhum roteiro a acertar');
  else rc = 1;
} catch (e) {
  console.log(`  não deu para conferir os roteiros: ${e.message}`);
  rc = 2;
}
await pool.end();
process.exit(rc);
