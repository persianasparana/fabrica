#!/usr/bin/env node
/**
 * EMITE o plano de produção dos pedidos que JÁ TINHAM documento de produção impresso (29/11/2026).
 *
 * Até aqui os documentos da Produção por etapas eram recalculados a cada abertura. Com o plano EMITIDO,
 * o pedido passa a imprimir o retrato da emissão — e é contra ele que se aponta o consumido. Para os
 * pedidos que já estavam com papel na bancada, este script fotografa o plano no MODO COMPATÍVEL (cortes
 * pelas linhas do Núcleo, pedido inteiro na ordem do plano, sem rodadas): o retrato fica igual ao papel
 * já impresso. O PCP reemite quando quiser passar o pedido para as regras novas (botão "Reemitir").
 *
 * Uso:  node bin/emitir-planos.js [--simular] [--pedido PED-2026/1348] [--todos-abertos]
 *   (sem opção)       os pedidos com documento de produção impresso, com peça em aberto e ainda sem emissão
 *   --pedido X        só este pedido (mesmo sem impressão)
 *   --todos-abertos   todo pedido com peça em aberto e sem emissão (não só os impressos)
 *   --simular         só lista o que faria
 * Saída: 0 = feito (ou nada a fazer) · 2 = algum pedido não pôde ser emitido (Núcleo fora, por exemplo).
 * Idempotente: pedido que já tem emissão é pulado.
 */
import 'dotenv/config';
import { pool, q, migrate } from '../src/db.js';
import { emitirPlano } from '../src/producao-emissao.js';

const args = process.argv.slice(2);
const tem = (f) => args.includes(f);
const valor = (f) => { const i = args.indexOf(f); return i >= 0 ? String(args[i + 1] || '').trim() : ''; };
const simular = tem('--simular');
const pedido = valor('--pedido');

async function main() {
  await migrate();
  let pedidos;
  if (pedido) {
    pedidos = [pedido];
  } else {
    const { rows } = await q(`
      SELECT DISTINCT i.pedido
      FROM pcp_itens i JOIN pcp_pecas pp ON pp.item_id = i.id
      WHERE pp.conclusao IS NULL AND i.pedido <> ''
        AND NOT EXISTS (SELECT 1 FROM pcp_producao_emissoes e WHERE e.pedido = i.pedido)
        ${tem('--todos-abertos') ? '' : `AND EXISTS (
          SELECT 1 FROM pcp_ordem_corte_log l
          WHERE l.modo LIKE 'prod-%' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(l.pedidos) x WHERE x = i.pedido))`}
      ORDER BY i.pedido`);
    pedidos = rows.map((r) => r.pedido);
  }
  if (!pedidos.length) { console.log('Nenhum pedido para emitir (nenhum com documento de produção impresso, peça em aberto e sem emissão).'); return 0; }
  console.log(`${simular ? '[simulação] ' : ''}${pedidos.length} pedido(s): ${pedidos.join(', ')}`);
  let falhas = 0;
  for (const p of pedidos) {
    if (simular) { console.log(`  ${p}: seria emitido no modo compatível (cortes do Núcleo, pedido inteiro)`); continue; }
    try {
      const r = await emitirPlano(p, {
        origem: 'implantacao', compativel: true, seIgual: 'pular',
        motivo: 'plano em vigor na implantação (documentos já impressos) — modo compatível: cortes pelas linhas do Núcleo, pedido inteiro na ordem do plano',
        userNome: 'implantação',
      });
      console.log(`  ${p}: ${r.emitido ? `EMITIDO — versão ${r.versao}` : `já emitido (versão ${r.versao})`}`);
    } catch (e) {
      falhas += 1;
      console.log(`  ${p}: NÃO emitido — ${e.message}`);
    }
  }
  if (falhas) console.log(`\n${falhas} pedido(s) não emitido(s): rode de novo depois (o documento deles segue calculado na hora, como antes).`);
  return falhas ? 2 : 0;
}

main().then(async (rc) => { await pool.end(); process.exit(rc); }).catch(async (e) => { console.error('ERRO:', e.message); await pool.end().catch(() => {}); process.exit(1); });
