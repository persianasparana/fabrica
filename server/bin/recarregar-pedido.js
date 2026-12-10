#!/usr/bin/env node
/**
 * Relê no Comercial as INFORMAÇÕES dos itens de um pedido que já está no PCP (10/12/2026) — ver
 * src/recarregar-pedido.js. Sem --aplicar só MOSTRA o que mudaria.
 *
 *   cd /var/www/fabrica/server
 *   node bin/recarregar-pedido.js --pedido PED-2026/0026             # mostra
 *   node bin/recarregar-pedido.js --pedido PED-2026/0026 --aplicar   # grava
 *   (--forcar: grava mesmo com diferença de estrutura — só as informações)
 *
 * Saída: 0 = feito (ou nada a mudar) · 1 = erro · 2 = recusado (diferença de estrutura).
 */
import 'dotenv/config';
import { pool } from '../src/db.js';
import { recarregarPedido, textoDoRecarregar } from '../src/recarregar-pedido.js';

const args = process.argv.slice(2);
const i = args.indexOf('--pedido');
const pedido = i >= 0 ? String(args[i + 1] || '').trim() : '';
const aplicar = args.includes('--aplicar');
const forcar = args.includes('--forcar');
if (!pedido) {
  console.error('Uso: node bin/recarregar-pedido.js --pedido PED-AAAA/NNNN [--aplicar] [--forcar]');
  process.exit(1);
}

let codigo = 0;
try {
  const r = await recarregarPedido(pedido, { aplicar, forcar });
  console.log(textoDoRecarregar(pedido, r));
  if (r.recusado) {
    console.log('\nRECUSADO: há diferença de ESTRUTURA entre o PCP e o Comercial (lista acima). Nada foi gravado.');
    console.log('Se as informações podem ser gravadas assim mesmo (a estrutura fica a do PCP): repita com --aplicar --forcar');
    codigo = 2;
  } else if (r.aplicado) {
    console.log('\nGRAVADO. Agora, no PCP: Lote de produção do pedido → "Conferir com o plano de agora" → "Reemitir"');
    console.log('(o Corte do tecido passa a usar o cômodo novo e as reservas dos rolos são refeitas). Reimprima as etiquetas');
    console.log('das peças que mudaram de ambiente, se a etiqueta mostra o ambiente.');
  } else if (!aplicar) {
    console.log('\nSIMULAÇÃO — nada foi gravado. Para gravar: repita com --aplicar');
  }
} catch (e) {
  console.error(`ERRO: ${e.message}`);
  codigo = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exit(codigo);
