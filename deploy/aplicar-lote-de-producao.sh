#!/usr/bin/env bash
# Deploy — LOTE DE PRODUÇÃO: cortes pela Estrutura do PCP conferidos com o Núcleo, separação de materiais
#          (produção × instalação), corte em rodadas por parte, montagem liberada pelo corte, entrega por
#          parte, plano EMITIDO e PLANEJADO × CONSUMIDO (29/11/2026).
#
# Pedido do cliente (29/11), com o pedido 2026/1348 (Neodent — 350 peças, instalado em 8 partes): "Revise tudo
#   para que funcione corretamente antes de eu aplicar o deploy (...) Preciso contabilizar corretamente os
#   consumos, cruze com as fórmulas de desconto de corte que tínhamos no PCP pois com isso iremos gerar as
#   ordens de produção corretamente (...) o mais didático possível para a produção entender. Outra coisa é a
#   lista de materiais descrita no PCP legado (...) é importante separar o que é da produção do que é da
#   instalação, a separação de material da instalação só ocorre na instalação. Além do mais na produção preciso
#   ter (...) o que foi planejado X o que foi efetivamente consumido. (...) não é só esse pedido que será
#   produzido (...) portanto parametrizáveis." E, no mesmo dia: "em um lote de produção temos o plano de corte
#   dos tecidos, e o plano de corte dos perfis, temos a lista de materiais para separar e descer para a
#   produção, temos a ficha de montagem que deve seguir a lógica das partes dos pedidos, para que no final a
#   logística saiba de quem é cada coisa. Tudo ordenado, sincronizado para que um processo não atropele o
#   outro. Afinal a montagem só consegue depois que o tecido e os perfis de alumínio foram cortados. E a
#   prioridade é finalizar cada parte para que a logística possa agendar as entregas."
# Apurado: os documentos da produção por etapas (27/11) cortavam pelos padrões de corte do NÚCLEO; as fórmulas
#   de desconto da Estrutura do Produto do PCP (34 estruturas) não entravam neles. Cruzadas no 1348: 350 peças,
#   2.100 medidas — todas iguais. Fora dele: a altura do tecido SHEER das Estruturas era "altura + folga"
#   (metade do tecido — o cliente decidiu em 27/11 "o dobro da altura + a folga"); o Box corta o Perfil Lateral
#   1× no PCP e ×2 no Núcleo; 13 variantes do Núcleo não têm Estrutura; a Soft lisa SEM trilho plus saía pela
#   variante "com Trilho Plus" (Núcleo v14.103). A lista de materiais da Estrutura não dizia o que é da
#   instalação; o corte seguia o pedido inteiro (a 1ª parte só fechava quase no fim); não havia plano parado
#   nem apontamento do consumido.
# O que entra (tudo por CADASTRO e PARÂMETRO — vale para qualquer pedido):
#   · LOTE DE PRODUÇÃO (producao.html), um documento por etapa e por impressão: Visão geral (sincronismo por
#     parte) · S Separação de materiais · 1 Corte do tecido · 2 Corte dos perfis · 3 Montagem (por parte) ·
#     4 Entrega e instalação (por parte) · Planejado × consumido · Lista de compra;
#   · CORTES pela ESTRUTURA DO PRODUTO do PCP (as fórmulas de desconto do cadastro), cada medida CONFERIDA com o
#     plano de corte do Núcleo — divergência aparece na Visão geral, nunca é resolvida em silêncio; a regra do
#     desconto sai escrita no documento ("largura − 3,0 cm"). Parâmetro "fonte dos cortes" (PCP × Núcleo);
#   · RODADAS DO CORTE por PARTE, na ordem de entrega (editável por pedido): os rolos e as barras que liberam a
#     1ª parte, depois os da 2ª… A MONTAGEM de uma parte só é liberada quando o corte dela terminou (setores de
#     corte). Sequência alternativa "o pedido inteiro, uma largura / um perfil por vez" (padrão da fábrica ou
#     por pedido);
#   · SEPARAÇÃO: o que DESCE para a produção (rolos, barras, componentes da caixa de cada parte) × o material
#     de INSTALAÇÃO, que só é separado na entrega (destino por componente da Estrutura; palavras-chave como
#     padrão);
#   · PLANO EMITIDO (versão): a 1ª impressão emite a versão 1 e os documentos passam a imprimir o plano parado;
#     mudou o pedido/cadastro → "conferir com o plano de agora" mostra a diferença e a reemissão pede o motivo;
#   · PLANEJADO × CONSUMIDO: apontamento por rolo (m), por perfil (barras), por componente da parte e por
#     material de instalação, com tolerância por tipo e MOTIVO do desvio; relatório por período + CSV;
#   · CADASTRO: editor da Estrutura (componentes com destino/unidade/código, material da barra por corte,
#     variantes do Núcleo), revisão em massa de materiais, Parâmetros da produção, Motivos de desvio; permissão
#     nova "consumo" (Planejado × consumido);
#   · Plano de corte por peça manda ao Núcleo se a venda PÔS o trilho plus (v14.103).
# Migration: no BOOT do servidor — pcp_produtos.variantes_nucleo (de-para das 34 Estruturas, só onde está
#   vazio), pcp_pedido_info.ordem_partes / sequencia_corte, tabelas pcp_producao_emissoes, pcp_motivos_desvio
#   (10 motivos, só com a tabela vazia) e pcp_consumo_real, pcp_config.producao_cfg (ON CONFLICT DO NOTHING) e,
#   UMA vez, a altura do tecido SHEER nas Estruturas ("A + folga" → "2*A + folga", só na fórmula que ainda é a
#   do cadastro original — fórmula editada no PCP fica). Não muda preço (o PCP não calcula preço).
#
# 2ª PARTE (29/11/2026, depois de o cliente ver as folhas do 2026/1348): "Tem algum lugar onde eu possa colocar o
#   parâmetro de «margem» no corte de perfil? Vi ali uma sobra de 0,2 cm, isso é impossível, as pontas geralmente têm
#   defeitos. (…) o previsto versus o usado tem que ser mais resumido, precisa ser geral por pedido (…) um local
#   centralizado dessas margens de produção. No plano de corte dos tecidos ficou confuso, não ficou visível a
#   orientação do tecido, a margem de esquadrejamento (…) o que é altura e o que é largura (…) tecido com faixas (…)
#   ao adicionar informações nas fichas, sejam claras e não confusas."
#   · MARGENS DE PRODUÇÃO: o dono é o Núcleo (v14.104: Regras gerais → Margens de produção). O plano de barras do
#     lote usa a MESMA ponta de barra e a MESMA serra da lista de materiais (a ponta escura no fim de cada barra; sobra
#     abaixo do mínimo aproveitável sai como RETALHO); o tecido vem com o que se PUXA de cada faixa (corte + esquadro +
#     faixas do sheer) e o rolo útil. A tela de Parâmetros do PCP mostra as margens (somente leitura); a "perda da
#     serra" saiu do PCP;
#   · CORTE DO TECIDO redesenhado: o rolo à esquerda, a direção de puxar, a largura do rolo, cada peça com "L × A", as
#     colunas "Largura de corte — atravessada no rolo" e "Altura de corte — no comprimento do rolo", o quadro COMO
#     LER (com a regra da medida e as margens) e, no fim, o quadro "cortou a mais que o plano?";
#   · PREVISTO × USADO RESUMIDO POR PEDIDO (parâmetro "Nível do quadro"; padrão: resumido): tecido por coleção × cor ×
#     largura do rolo, perfil por perfil, componente e material de instalação no pedido inteiro; o PCP digita a
#     diferença ("a mais / a menos") que a produção informar e o resto "saiu conforme o plano". 2 folhas no 1348
#     (eram 14). O nível detalhado (rolo a rolo, parte a parte) continua disponível.
#
# 3ª PARTE (30/11/2026): "É importante na impressão da etiqueta seguir a sequência do plano."
#   Apurado: as etiquetas saíam na ordem dos ITENS do pedido (a ordem do plano de corte antigo, peça a peça); no lote
#   o corte segue o aproveitamento (rolo → faixa → peça) e a bancada teria de procurar cada etiqueta.
#   · ETIQUETAS NA SEQUÊNCIA DO PLANO: as etiquetas de cada setor saem na ordem das linhas do documento que o setor
#     segue — corte do tecido (rodada → largura → rolo → faixa → peça), corte dos perfis (barra a barra) ou montagem
#     (parte → cômodo → peça). Automático: setor de corte → corte do tecido; nome com "perfil"/"alumínio"/"serra" →
#     perfis; os demais → montagem. Parametrizável por setor (Parâmetros → Etiquetas) e trocável só numa impressão;
#   · o plano é o EMITIDO (o do papel); a impressão das etiquetas do pedido emite a versão 1 quando ele ainda não foi
#     emitido, como a 1ª impressão de qualquer documento do lote;
#   · a etiqueta segue O PAPEL QUE ESTÁ NA BANCADA: pedido não emitido que já teve o Plano de corte por peça (antigo)
#     impresso continua na ordem dos itens — nada muda nos pedidos que estão em produção hoje;
#   · a Visão geral do lote lista as etiquetas entre os documentos e AVISA quando o plano mudou de ordem depois da
#     impressão (reemissão) — é só reimprimir. Campos opcionais de etiqueta: sequência (nº/total) e rolo · faixa.
#   Migration no boot: pcp_etiqueta_log.detalhe (em que sequência cada impressão saiu). Não depende do Núcleo.
#
# ⚠ ORDEM (provedor antes do consumidor — docs/PROTOCOLO-FEDERACAO.md, regra 2):
#   1º NÚCLEO v14.104  cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-104-margens-producao.sh
#      (cumulativo: leva junto a v14.103 — a peça sem trilho plus no plano de corte)
#   2º este script.
#   O script SONDA o Núcleo e ABORTA dizendo o que aplicar antes. Com o Núcleo anterior a Soft lisa SEM trilho
#   plus acharia a Estrutura "com Trilho Plus" (um corte e componentes que a peça não leva). Para subir assim
#   mesmo:   PULAR_SONDAS=1 bash deploy/aplicar-lote-de-producao.sh
#   Logística e Comercial: SEM deploy por causa desta entrega (nenhuma chave da integração mudou).
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-lote-de-producao.sh
set -euo pipefail
cd /var/www/fabrica

[ -f deploy/lib-estado.sh ] || { echo "ERRO: deploy/lib-estado.sh ausente — rode git pull antes"; exit 1; }
source deploy/lib-estado.sh
estado_antes "$(basename "$0")" "lote de producao"

# ── guardas: o commit desta entrega está no checkout?
[ -f server/src/estrutura-peca.js ] || { echo "ERRO: server/src/estrutura-peca.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/plano-emitido.js ] || { echo "ERRO: server/src/plano-emitido.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/producao-emissao.js ] || { echo "ERRO: server/src/producao-emissao.js ausente — rode git pull antes"; exit 1; }
[ -f server/bin/emitir-planos.js ] || { echo "ERRO: server/bin/emitir-planos.js ausente — rode git pull antes"; exit 1; }
[ -f pcp/public/assets/js/producao-cadastros.js ] || { echo "ERRO: pcp/public/assets/js/producao-cadastros.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/estrutura-peca.test.mjs ] || { echo "ERRO: server/test/estrutura-peca.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/producao-estrutura.test.mjs ] || { echo "ERRO: server/test/producao-estrutura.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/plano-emitido.test.mjs ] || { echo "ERRO: server/test/plano-emitido.test.mjs ausente — rode git pull antes"; exit 1; }
grep -q "export function calcularPecaPelaEstrutura" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o calculo da peca pela Estrutura do PCP — rode git pull antes"; exit 1; }
grep -q "export function conferirCortes" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem a conferencia dos cortes com o Nucleo"; exit 1; }
grep -q "export function producaoCfg" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem os parametros da producao"; exit 1; }
grep -q "setores_de_corte" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o parametro dos setores de corte"; exit 1; }
grep -q "export function aplicarMudancaEmMassa" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem a revisao em massa dos materiais"; exit 1; }
grep -q "export function retratoDoPlano" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js sem o retrato do plano"; exit 1; }
grep -q "export function diferencasDoPlano" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js sem a diferenca entre o plano emitido e o de agora"; exit 1; }
grep -q "export function compararConsumo" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js sem o planejado x consumido"; exit 1; }
grep -q "export function aplicarAndamento" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js nao atualiza o andamento sobre o plano emitido"; exit 1; }
grep -q "export async function emitirPlano" server/src/producao-emissao.js \
  || { echo "ERRO: producao-emissao.js sem a emissao do plano"; exit 1; }
grep -q "export async function apontarConsumo" server/src/producao-emissao.js \
  || { echo "ERRO: producao-emissao.js sem o apontamento do consumo"; exit 1; }
grep -q "export async function relatorioDeConsumo" server/src/producao-emissao.js \
  || { echo "ERRO: producao-emissao.js sem o relatorio do planejado x consumido"; exit 1; }
grep -q "export function setoresDeCorte" server/src/producao.js \
  || { echo "ERRO: producao.js sem os setores de corte (a montagem liberada pelo corte)"; exit 1; }
grep -q "export function detalhesDaPeca" server/src/producao.js \
  || { echo "ERRO: producao.js sem os detalhes da peca para a montagem"; exit 1; }
grep -q "export async function definirSequenciaDoCorte" server/src/producao-pedido.js \
  || { echo "ERRO: producao-pedido.js sem a sequencia do corte por pedido"; exit 1; }
grep -q "export async function carregarProducaoCfg" server/src/producao-pedido.js \
  || { echo "ERRO: producao-pedido.js sem a leitura dos parametros da producao"; exit 1; }
grep -q "CREATE TABLE IF NOT EXISTS pcp_producao_emissoes" server/src/db.js \
  || { echo "ERRO: db.js sem a tabela do plano emitido"; exit 1; }
grep -q "CREATE TABLE IF NOT EXISTS pcp_consumo_real" server/src/db.js \
  || { echo "ERRO: db.js sem a tabela do consumo real"; exit 1; }
grep -q "CREATE TABLE IF NOT EXISTS pcp_motivos_desvio" server/src/db.js \
  || { echo "ERRO: db.js sem a tabela dos motivos de desvio"; exit 1; }
grep -q "ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS sequencia_corte" server/src/db.js \
  || { echo "ERRO: db.js sem a coluna sequencia_corte do pedido"; exit 1; }
grep -q "ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS ordem_partes" server/src/db.js \
  || { echo "ERRO: db.js sem a coluna ordem_partes do pedido"; exit 1; }
grep -q "ALTER TABLE pcp_produtos ADD COLUMN IF NOT EXISTS variantes_nucleo" server/src/db.js \
  || { echo "ERRO: db.js sem a coluna variantes_nucleo da Estrutura"; exit 1; }
grep -q "migracao_sheer_altura_dobro" server/src/db.js \
  || { echo "ERRO: db.js sem a correcao da altura do tecido sheer nas Estruturas"; exit 1; }
grep -q "'/pedido/producao/emitir'," server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a rota POST /pedido/producao/emitir"; exit 1; }
grep -q "'/pedido/producao/consumo'," server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem as rotas do apontamento do consumo"; exit 1; }
grep -q "'/pedido/producao/ordem-partes'," server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a rota PUT /pedido/producao/ordem-partes"; exit 1; }
grep -q "'/pedido/producao/sequencia'," server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a rota PUT /pedido/producao/sequencia"; exit 1; }
grep -q "r.get('/producao/consumo/relatorio'" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem o relatorio do planejado x consumido"; exit 1; }
grep -q "r.put('/producao/cfg'" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a gravacao dos parametros da producao"; exit 1; }
grep -q "r.get('/estrutura/materiais'" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a revisao em massa dos materiais da Estrutura"; exit 1; }
grep -q "'necessidade', 'consumo', 'busca'" server/src/routes/admin.js \
  || { echo "ERRO: routes/admin.js sem a permissao 'consumo' (Planejado x consumido)"; exit 1; }
grep -q "p.trilho_plus = spec.nucleoTrilhoPlus" server/src/ordem-corte-nucleo.js \
  || { echo "ERRO: ordem-corte-nucleo.js nao manda ao Nucleo o trilho plus da venda"; exit 1; }
grep -q "sonda-sem-trilho-plus" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem a sonda do Nucleo v14.103"; exit 1; }
grep -q "export const VERSAO = '2026.11.29c';" server/src/server.js \
  || { echo "ERRO: server.js nao esta na versao 2026.11.29c. Checkout atrasado? Rode git pull. Ja passou desta entrega (o lote foi aplicado em 30/11)? O script atual e deploy/aplicar-corte-libera-montagem.sh"; exit 1; }
# ── 2a parte: margens de producao, corte do tecido redesenhado, previsto x usado por pedido
grep -q "export function folgasDoLote(dados, conf)" server/src/producao.js \
  || { echo "ERRO: producao.js nao le as margens de producao do Nucleo"; exit 1; }
grep -q "serraCm: folgas.serra_mm / 10, pontaCm: folgas.barra_ponta_cm" server/src/producao.js \
  || { echo "ERRO: o plano de barras nao usa a ponta da barra e a serra"; exit 1; }
grep -q "faixa.corte_m = r2(sh.corte);" server/src/producao.js \
  || { echo "ERRO: a faixa do tecido nao traz o corte e a margem"; exit 1; }
grep -q "nivel: NIVEIS_DO_CONSUMO.includes(c.nivel)" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o parametro do nivel do previsto x usado"; exit 1; }
grep -q "const resumido = nivel === 'pedido';" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js sem as linhas planejadas resumidas por pedido"; exit 1; }
grep -q "As margens de produção mudaram:" server/src/plano-emitido.js \
  || { echo "ERRO: a comparacao emitido x agora nao acusa mudanca nas margens de producao"; exit 1; }
grep -q "export async function buscarMargensProducao()" server/src/produtos-client.js \
  || { echo "ERRO: produtos-client.js nao le as margens de producao do Nucleo"; exit 1; }
grep -q "folgas_nucleo: folgasNucleo" server/src/routes/pcp.js \
  || { echo "ERRO: a rota dos parametros nao devolve as margens do Nucleo"; exit 1; }
grep -q "function comoLerOTecido()" pcp/public/assets/js/producao.js \
  || { echo "ERRO: o documento de corte do tecido nao tem o quadro COMO LER"; exit 1; }
grep -q 'data-campo="delta"' pcp/public/assets/js/producao.js \
  || { echo "ERRO: o previsto x usado nao tem o campo da diferenca (a mais / a menos)"; exit 1; }
grep -q 'id="pc-margens"' pcp/public/assets/js/producao-cadastros.js && grep -q 'id="pc-nivel"' pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: a tela de Parametros do PCP nao mostra as margens de producao / o nivel do quadro"; exit 1; }
grep -q "producao.js?v=20261129c" pcp/public/producao.html && grep -q "producao-cadastros.js?v=20261129c" pcp/public/index.html \
  || { echo "ERRO: as paginas nao versionam os scripts em 20261129c (o navegador ficaria com o script antigo)"; exit 1; }
# ── 3a parte: etiquetas na sequencia do plano
[ -f server/src/sequencia-plano.js ] || { echo "ERRO: server/src/sequencia-plano.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/etiquetas-sequencia.js ] || { echo "ERRO: server/src/etiquetas-sequencia.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/sequencia-plano.test.mjs ] || { echo "ERRO: server/test/sequencia-plano.test.mjs ausente — rode git pull antes"; exit 1; }
grep -q "export function sequenciasDoPlano(doc)" server/src/sequencia-plano.js \
  || { echo "ERRO: sequencia-plano.js sem a ordem das pecas em cada documento do lote"; exit 1; }
grep -q "export function sequenciaDoSetor(setor," server/src/sequencia-plano.js \
  || { echo "ERRO: sequencia-plano.js sem a regra do documento que cada setor segue"; exit 1; }
grep -q "export async function ordenarEtiquetasPeloPlano(dados," server/src/etiquetas-sequencia.js \
  || { echo "ERRO: etiquetas-sequencia.js nao ordena as etiquetas pelo plano"; exit 1; }
grep -q "papel_antigo: { quando: antigo.ultima || null }" server/src/etiquetas-sequencia.js \
  || { echo "ERRO: etiquetas-sequencia.js nao protege o pedido que segue o plano de corte antigo (ordem dos itens)"; exit 1; }
grep -q "ordenarEtiquetasPeloPlano(await dadosEtiquetas(pedidos, { setorIds, pecaIds })" server/src/routes/etiquetas.js \
  || { echo "ERRO: a impressao das etiquetas nao passa pela sequencia do plano"; exit 1; }
grep -q "ADD COLUMN IF NOT EXISTS detalhe JSONB" server/src/db.js \
  || { echo "ERRO: db.js sem a coluna pcp_etiqueta_log.detalhe"; exit 1; }
grep -q "etiquetas: { sequencia: 'plano', setores: {} }," server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o parametro da sequencia das etiquetas"; exit 1; }
grep -q "etiquetas: await etiquetasImpressas(pedido, doc)" server/src/routes/pcp.js \
  || { echo "ERRO: a rota do lote nao diz em que sequencia as etiquetas foram impressas"; exit 1; }
grep -q "function etqMudarSequencia(setorId, tipo)" pcp/public/assets/js/etiquetas.js \
  || { echo "ERRO: a aba Etiquetas nao mostra a sequencia de cada setor"; exit 1; }
grep -q 'id="pc-etiquetas"' pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: a tela de Parametros nao tem o cartao das etiquetas"; exit 1; }
grep -q 'id="linha-etiquetas"' pcp/public/assets/js/producao.js \
  || { echo "ERRO: a Visao geral do lote nao lista as etiquetas"; exit 1; }
grep -q "typeof etqAbrirPedido === 'function'" pcp/public/assets/js/app.js \
  || { echo "ERRO: app.js sem o atalho index.html?etiquetas="; exit 1; }
grep -q "etiquetas.js?v=20261129c" pcp/public/index.html && grep -q "app.js?v=20261129c" pcp/public/index.html \
  || { echo "ERRO: index.html nao versiona etiquetas.js / app.js em 20261129c"; exit 1; }
grep -q "test/sequencia-plano.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao roda o teste da sequencia do plano"; exit 1; }
grep -q "sonda-margens" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem a sonda das margens (Nucleo v14.104)"; exit 1; }
grep -q "function docSeparacao" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o documento Separacao de materiais"; exit 1; }
grep -q "function docEntrega" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o documento Entrega e instalacao"; exit 1; }
grep -q "function docConsumo" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o Planejado x consumido"; exit 1; }
grep -q "function painelDaConferencia" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem a conferencia dos cortes PCP x Nucleo"; exit 1; }
grep -q "function renderConsumoPagina" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: producao-cadastros.js sem a aba Planejado x consumido"; exit 1; }
grep -q "function pcdSalvarParametros" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: producao-cadastros.js sem os Parametros da producao"; exit 1; }
grep -q 'data-page="consumo"' pcp/public/index.html \
  || { echo "ERRO: index.html sem a aba Planejado x consumido"; exit 1; }
grep -q "function epCarregarApoio" pcp/public/assets/js/app.js \
  || { echo "ERRO: app.js sem o editor da Estrutura com destino / material da barra / variantes"; exit 1; }
grep -q "export const QTD_MAX_DO_CORTE = 500;" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o teto da quantidade por formula (uma formula ruim derrubava o servidor)"; exit 1; }
grep -q "barras_sem_cor_palavras" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o parametro dos perfis sem cor"; exit 1; }
grep -q "de_outra_versao" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js nao separa o lancamento feito noutra versao do plano"; exit 1; }
grep -q "const deParte = comuns.filter" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js nao enxerga a peca que troca de parte (emitido x agora)"; exit 1; }
grep -q "nao_comparavel" server/src/producao-emissao.js \
  || { echo "ERRO: producao-emissao.js compara o plano de agora mesmo com o Nucleo sem responder"; exit 1; }
grep -q "const estaCortada = (p) =>" server/src/producao.js \
  || { echo "ERRO: producao.js nao libera a montagem pelo roteiro da peca"; exit 1; }
grep -q "const FOLGA = 1e-6;" server/src/producao.js \
  || { echo "ERRO: producao.js sem o encaixe das barras a prova de ponto flutuante"; exit 1; }
grep -q "un_varios" server/src/estrutura-peca.js \
  || { echo "ERRO: a revisao em massa ainda devolve unidade/codigo juntados"; exit 1; }
grep -q "function pcdEditMat" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: producao-cadastros.js perde o que foi editado noutra linha ao salvar"; exit 1; }
grep -q "estado.imprimindo = true;" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem a trava do duplo clique na impressao"; exit 1; }
grep -q "test/estrutura-peca.test.mjs test/producao-estrutura.test.mjs test/plano-emitido.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao roda os testes desta entrega"; exit 1; }
echo "== commit da entrega confirmado =="

node --check pcp/public/assets/js/producao.js
node --check pcp/public/assets/js/producao-cadastros.js
node --check pcp/public/assets/js/app.js
node --check server/src/server.js
node --check server/src/routes/admin.js
( cd server && npm run -s check > /tmp/fabrica-check-lote.log 2>&1 ) \
  || { echo "ERRO: npm run check falhou:"; tail -20 /tmp/fabrica-check-lote.log; exit 1; }
( cd server && npm test > /tmp/fabrica-testes-lote.log 2>&1 ) \
  || { echo "ERRO: os testes sem banco falharam:"; tail -40 /tmp/fabrica-testes-lote.log; exit 1; }
echo "== testes sem banco OK ($(grep -E '^# pass' /tmp/fabrica-testes-lote.log | grep -o '[0-9]*' | head -1) testes) =="

# ── sondas do PROVEDOR (com a configuracao do proprio fabrica-server; nada e gravado)
echo "== sonda: Nucleo v14.104 (margens de producao: ponta da barra, serra, ponta do rolo, esquadro, faixas do sheer) =="
set +e
( cd server && node bin/conferir-lista-materiais.js --sonda-margens )
SONDA_M=$?
set -e
case "$SONDA_M" in
  0) echo "== margens de producao: o PCP le do Nucleo ==" ;;
  5) echo "AVISO: nao deu para sondar as margens no Nucleo (motivo acima) — o deploy segue; confira depois com:"
     echo "       cd /var/www/fabrica/server && node bin/conferir-lista-materiais.js --sonda-margens" ;;
  3)
     if [ "${PULAR_SONDAS:-0}" = "1" ]; then
       echo "AVISO: PULAR_SONDAS=1 — subindo com o Nucleo ANTERIOR a v14.104 (acima). Os documentos saem SEM as margens"
       echo "       de producao (a barra e o rolo contados inteiros, como antes) ate o Nucleo v14.104 entrar."
     else
       echo "ERRO: Nucleo anterior a v14.104 (acima) — aplique-o ANTES e rode este script de novo:"
       echo "      cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-104-margens-producao.sh"
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-lote-de-producao.sh)"
       exit 1
     fi ;;
  *) echo "ERRO: a sonda das margens falhou (saida $SONDA_M) — veja a mensagem acima"; exit 1 ;;
esac
echo "== sonda: Nucleo v14.103 (no plano de corte, a peca de rolo SEM trilho plus nao corta 'Trilho Plus') =="
set +e
( cd server && node bin/conferir-lista-materiais.js --sonda-sem-trilho-plus )
SONDA=$?
set -e
case "$SONDA" in
  0) echo "== provedor pronto ==" ;;
  5) echo "AVISO: nao deu para sondar o Nucleo (motivo acima) — o deploy segue; confira depois com:"
     echo "       cd /var/www/fabrica/server && node bin/conferir-lista-materiais.js --sonda-sem-trilho-plus" ;;
  3)
     if [ "${PULAR_SONDAS:-0}" = "1" ]; then
       echo "AVISO: PULAR_SONDAS=1 — subindo com o Nucleo ANTERIOR (acima). A Soft lisa SEM trilho plus vai achar a"
       echo "       Estrutura 'com Trilho Plus' (um corte e componentes que a peca nao leva) ate o Nucleo v14.103 entrar;"
       echo "       enquanto isso, escolha a Estrutura 'Sem Plus' no item (fila > Ver) ou nao emita o plano dessas pecas."
     else
       echo "ERRO: Nucleo anterior a v14.103 (acima) — aplique-o ANTES e rode este script de novo."
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-lote-de-producao.sh)"
       exit 1
     fi ;;
  *) echo "ERRO: a sonda falhou (saida $SONDA) — veja a mensagem acima"; exit 1 ;;
esac

# ── copia das tabelas que o BOOT altera (Estruturas: variantes do Nucleo e, uma vez, a altura do tecido sheer)
COPIA="/tmp/fabrica-lote-de-producao-$(date +%F-%H%M%S).sql.gz"   # com os segundos: reexecutar nao pisa a copia anterior
if sudo -u postgres pg_dump fabrica_db -t pcp_produtos -t pcp_pedido_info -t pcp_config 2>/dev/null | gzip > "$COPIA"; then
  echo "== copia de pcp_produtos, pcp_pedido_info e pcp_config em $COPIA =="
else
  echo "AVISO: nao consegui copiar as tabelas antes (o deploy segue: colunas novas aceitam nulo; a altura do sheer so"
  echo "       muda na formula que ainda e a do cadastro original)"
fi

# a altura do tecido nas Estruturas SHEER, antes do boot (para mostrar o que a correcao unica muda)
SQL_SHEER="SELECT p.nome||' — '||(c->>'nome')||': '||(c->>'formula') FROM pcp_produtos p, jsonb_array_elements(CASE WHEN jsonb_typeof(p.cortes) = 'array' THEN p.cortes ELSE '[]'::jsonb END) c WHERE p.chave ILIKE '%sheer%' AND (c->>'nome') ILIKE '%tecido%' AND upper(COALESCE(c->>'dim','L')) = 'A' ORDER BY p.nome"
SHEER_ANTES="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "$SQL_SHEER" 2>/dev/null || true)"

pm2 restart fabrica-server
sleep 4
curl -sf http://127.0.0.1:3020/healthz >/dev/null
echo "== health OK =="

# ── o processo NO AR e o desta entrega? (o /healthz diz a versao do codigo que subiu — toda rota de /api/pcp
#    responde 401 sem sessao, exista ou nao, entao rota nova nao serve de sonda)
NO_AR="$(curl -s http://127.0.0.1:3020/healthz || true)"
case "$NO_AR" in
  *'"versao":"2026.11.29c"'*) echo "== processo no ar e o desta entrega (healthz: versao 2026.11.29c) ==" ;;
  *) echo "ERRO: o /healthz nao diz a versao 2026.11.29c (respondeu: ${NO_AR:-nada}) — o processo no ar e o ANTIGO."
     echo "      Tente: pm2 delete fabrica-server && cd /var/www/fabrica/server && pm2 start src/server.js --name fabrica-server && pm2 save"
     exit 1 ;;
esac

# ── o boot criou tudo? (3 colunas, 3 tabelas e 2 chaves de configuracao)
CRIADOS="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT (SELECT count(*) FROM information_schema.columns WHERE (table_name='pcp_produtos' AND column_name='variantes_nucleo') OR (table_name='pcp_pedido_info' AND column_name IN ('ordem_partes','sequencia_corte'))) + (SELECT count(*) FROM information_schema.tables WHERE table_name IN ('pcp_producao_emissoes','pcp_motivos_desvio','pcp_consumo_real')) + (SELECT count(*) FROM pcp_config WHERE chave IN ('producao_cfg','migracao_sheer_altura_dobro'));" 2>/dev/null || true)"
[ "$CRIADOS" = "8" ] || { echo "ERRO: o boot nao criou tudo (achei ${CRIADOS:-?} de 8: 3 colunas, 3 tabelas, 2 chaves de configuracao) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: colunas, tabelas e parametros desta entrega criados no boot =="

COL_ETQ="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'pcp_etiqueta_log' AND column_name = 'detalhe'" 2>/dev/null || true)"
[ "$COL_ETQ" = "1" ] || { echo "ERRO: o boot nao criou pcp_etiqueta_log.detalhe (achei ${COL_ETQ:-?}) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: pcp_etiqueta_log.detalhe criada no boot (a sequencia em que cada impressao de etiquetas saiu) =="

for ARQ in pcp/producao.html pcp/assets/js/producao.js pcp/assets/js/producao-cadastros.js pcp/assets/js/etiquetas.js; do
  HTTP="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:3020/$ARQ" || true)"
  [ "$HTTP" = "200" ] || { echo "ERRO: /$ARQ respondeu HTTP ${HTTP:-?} (esperado 200)"; exit 1; }
done
echo "== paginas no ar (producao.html + producao.js + producao-cadastros.js + etiquetas.js) =="

# ── a correcao UNICA da altura do tecido sheer nas Estruturas (decisao do cliente de 27/11: 2 x altura + folga)
SHEER_DEPOIS="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "$SQL_SHEER" 2>/dev/null || true)"
echo "== Estruturas SHEER — a formula da altura do tecido =="
if [ -z "$SHEER_DEPOIS" ]; then
  echo "   (nenhuma Estrutura com 'sheer' na chave e corte de altura do tecido — nada a corrigir)"
elif [ "$SHEER_ANTES" = "$SHEER_DEPOIS" ]; then
  echo "$SHEER_DEPOIS" | sed 's/^/   /'
  echo "   (nada mudou neste boot: ja estavam assim — ou a formula foi editada no PCP e fica como esta)"
else
  echo "   ANTES:"; echo "${SHEER_ANTES:-(vazio)}" | sed 's/^/     /'
  echo "   AGORA:"; echo "$SHEER_DEPOIS" | sed 's/^/     /'
fi
SEM_DOBRO="$(echo "$SHEER_DEPOIS" | grep -v '2 *\* *A' | grep -c . || true)"
[ "${SEM_DOBRO:-0}" = "0" ] || echo "   ATENCAO: $SEM_DOBRO Estrutura(s) sheer acima NAO estao com '2*A + folga' — confira no editor de Estrutura (a Visao geral do lote acusa a diferenca para o Nucleo)."

# ── pedidos que JA tinham documento de producao impresso: o plano deles e emitido no MODO COMPATIVEL (igual
#    ao papel que esta na bancada). O PCP reemite quando quiser passar o pedido para as regras novas.
echo "== plano emitido dos pedidos que ja tinham documento impresso (modo compativel) =="
set +e
( cd server && node bin/emitir-planos.js )
EMISSAO=$?
set -e
case "$EMISSAO" in
  0) ;;
  2) echo "AVISO: algum pedido nao pode ser emitido agora (motivo acima) — rode de novo depois:"
     echo "       cd /var/www/fabrica/server && node bin/emitir-planos.js" ;;
  *) echo "AVISO: a emissao de implantacao falhou (saida $EMISSAO, mensagem acima) — o deploy segue; os documentos desses"
     echo "       pedidos continuam calculados na hora. Rode depois: cd /var/www/fabrica/server && node bin/emitir-planos.js" ;;
esac

echo "== conferencia =="
( cd server && node bin/conferir-lista-materiais.js --lote ) || true

echo
echo "DEPOIS DO DEPLOY (Ctrl+F5 no PCP):"
echo " 1. ONDE ABRIR: Editar Pedido > 'Lote de producao' (tambem na aba Pedidos Comercial, no Plano de Corte, na"
echo "    Necessidade e na Ficha). Cada aba e UM documento, impresso em separado para o seu setor, nesta ordem:"
echo "    S Separacao de materiais > 1 Corte do tecido > 2 Corte dos perfis > 3 Montagem > 4 Entrega e instalacao."
echo " 2. VISAO GERAL: o sincronismo por PARTE (separado, cortado, pode montar, embalado, pronto para a entrega), a ordem"
echo "    de prioridade das partes (setas), a sequencia do corte e a CONFERENCIA dos cortes PCP x Nucleo. Diferenca de"
echo "    medida aparece ali com as duas contas e um exemplo — decida qual vale e acerte o cadastro."
echo " 3. PLANO EMITIDO: a 1a impressao emite a versao 1 e os documentos passam a imprimir esse plano, parado. Mudou o"
echo "    pedido, o cadastro ou a ordem das partes? 'Conferir com o plano de agora' mostra a diferenca; reemitir pede o"
echo "    motivo e os papeis antigos saem da bancada. Pedido que JA tinha papel impresso ficou com o plano do papel"
echo "    (lista acima): para passar as regras novas, 'Conferir com o plano de agora' > 'Reemitir'."
echo " 4. RODADAS: o corte segue a ordem das partes — os rolos e as barras que liberam a 1a parte, depois a 2a... A"
echo "    MONTAGEM de uma parte so e liberada quando o corte dela terminou. Prefere o pedido inteiro, uma largura de"
echo "    rolo / um perfil por vez? Troque na Visao geral (so deste pedido) ou nos Parametros (padrao da fabrica)."
echo " 5. SEPARACAO: o documento S diz o que DESCE para a producao em cada rodada (rolos, barras, a caixa de componentes"
echo "    de cada parte). O material de INSTALACAO nao desce: sai no documento 4, separado so na entrega da parte."
echo " 6. PLANEJADO x CONSUMIDO: aba do lote, RESUMIDO POR PEDIDO — uma linha por material (o tecido por colecao, cor e"
echo "    largura do rolo; o perfil por perfil; o componente no pedido inteiro). A producao avisa o que saiu diferente:"
echo "    o PCP digita a diferenca em 'a mais ( + ) ou a menos ( - )' e usa 'O que nao foi informado saiu conforme o"
echo "    plano' para o resto. Fora da tolerancia pede o MOTIVO. Quer rolo a rolo e parte a parte? Parametros > 'Nivel do"
echo "    quadro' > Detalhado. Relatorio por periodo e CSV em PCP > Planejado x consumido. Quem aponta precisa da"
echo "    permissao 'Planejado x consumido' (Usuarios)."
echo " 6b. MARGENS DE PRODUCAO (a sobra de 0,2 cm na barra): cadastre no MOTOR DE CALCULO > Regras gerais > Margens de"
echo "    producao — a ponta da barra que nao se aproveita, a serra, a ponta do rolo, o esquadro de cada faixa e o que"
echo "    se perde para bater as faixas do tecido sheer. Chegam em ZERO (a sonda acima diz os valores em vigor). O PCP"
echo "    so LE: PCP > Planejado x consumido > Parametros mostra todas. Depois de preencher, o plano de agora ja sai com"
echo "    elas; pedido com plano JA EMITIDO: 'Conferir com o plano de agora' > 'Reemitir'."
echo " 6c. CORTE DO TECIDO: o desenho tem o ROLO a esquerda e a direcao de puxar; cada peca diz L (largura de corte,"
echo "    atravessada no rolo) x A (altura de corte, no comprimento do rolo); a coluna 'Puxar do rolo' traz o total e a"
echo "    conta (corte + margem). O quadro COMO LER, no comeco do documento, explica — mostre a bancada."
echo " 6d. ETIQUETAS NA SEQUENCIA DO PLANO: na aba Etiquetas, as etiquetas de cada setor saem na ordem das linhas do"
echo "    documento que o setor segue (corte do tecido: rolo > faixa > peca · montagem: parte > comodo > peca) — a"
echo "    bancada pega a proxima etiqueta da pilha. A conferencia acima diz o documento de cada setor: se o setor que"
echo "    corta o tecido NAO ficou com 'corte do tecido', acerte em PCP > Planejado x consumido > Parametros > Etiquetas."
echo "    Imprimir as etiquetas do pedido EMITE o plano (versao 1), como a 1a impressao de um documento do lote. Pedido"
echo "    que ja teve o Plano de corte por peca (o antigo) impresso continua na ordem dos itens — a tela avisa e deixa"
echo "    escolher. Se o plano for reemitido em outra ordem, a Visao geral do lote avisa: reimprima as etiquetas."
echo " 7. CADASTRO (uma vez, vale para todos os pedidos) — PCP > Planejado x consumido > Parametros:"
echo "    a) SETORES DE CORTE: marque quais setores cortam tecido e perfil (a conferencia acima diz os que o sistema"
echo "       reconheceu pelo nome) — e por eles que a montagem sabe que o corte da parte terminou;"
echo "    b) PRODUCAO x INSTALACAO: PCP > Estrutura do Produto > 'Materiais das estruturas' lista cada componente com o"
echo "       destino. O sistema so sugere 'instalacao' para garra, parafuso e bucha; TODO o resto nasce como 'producao'"
echo "       (suportes inclusive). Revise a lista e corrija em massa — vale para todas as Estruturas de uma vez;"
echo "    c) MATERIAL DA BARRA: o mesmo perfil com dois nomes em Estruturas diferentes vira duas filas de barras —"
echo "       unifique o nome na mesma tela; d) tolerancias, sobra minima que volta ao estoque e motivos de desvio."
echo " 8. Pecas SEM Estrutura do PCP (a Visao geral lista) saem pelo plano de corte do Nucleo, com aviso. Para elas"
echo "    entrarem pela Estrutura: cadastre a Estrutura e ligue a variante do Nucleo no editor."

registrar_deploy "lote de producao" "LOTE DE PRODUCAO (29/11; par do Nucleo v14.104 — com as MARGENS DE PRODUCAO lidas do Nucleo [ponta da barra, serra, ponta do rolo, esquadro, faixas do sheer], o corte do tecido redesenhado [sentido do rolo, L x A, o que se puxa] e o PREVISTO x USADO RESUMIDO POR PEDIDO — pedido do cliente com o 2026/1348: cruzar os cortes com as formulas de desconto do PCP, separar producao x instalacao, planejado x consumido, tudo parametrizavel; lote = separacao > corte do tecido > corte dos perfis > montagem por parte > entrega, sincronizado): producao.html com oito documentos (Visao geral com o sincronismo por parte, S Separacao de materiais, 1 Corte do tecido, 2 Corte dos perfis, 3 Montagem, 4 Entrega e instalacao, Planejado x consumido, Lista de compra); cortes pela ESTRUTURA DO PRODUTO do PCP conferidos medida a medida com o Nucleo (estrutura-peca.js; no 1348, 2.100 medidas iguais), regra do desconto escrita no documento; RODADAS do corte por parte na ordem de entrega e montagem liberada pelo corte (setores de corte); separacao producao x instalacao pelo destino do componente; PLANO EMITIDO por versao (1a impressao emite; reemissao com motivo) e PLANEJADO x CONSUMIDO com tolerancia e motivo de desvio + relatorio/CSV; cadastro: editor da Estrutura (destino, material da barra, variantes do Nucleo), revisao em massa, Parametros da producao, permissao 'consumo'. Boot: pcp_produtos.variantes_nucleo, pcp_pedido_info.ordem_partes/sequencia_corte, pcp_producao_emissoes, pcp_motivos_desvio, pcp_consumo_real, pcp_config.producao_cfg e, uma vez, a altura do tecido sheer nas Estruturas (2 x altura + folga). /healthz passa a dizer a versao. Revisao independente antes do deploy: 24 apontamentos corrigidos. 3a parte (30/11): ETIQUETAS NA SEQUENCIA DO PLANO — cada setor imprime na ordem das linhas do documento que segue (corte do tecido: rolo > faixa > peca; perfis: barra a barra; montagem: parte > comodo > peca), parametrizavel por setor e trocavel na hora; a impressao emite o plano; pedido com o plano de corte antigo impresso segue na ordem dos itens; a Visao geral avisa etiqueta fora da ordem; boot: pcp_etiqueta_log.detalhe. npm test 125. Nao muda preco" "fabrica-server"
