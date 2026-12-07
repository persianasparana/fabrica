#!/usr/bin/env bash
# coletar-dados-producao.sh — Fábrica/PCP: copia os CADASTROS do PCP de produção (setores, status,
# tipos, Estruturas do Produto e suas regras, gavetas, modelos de etiqueta, categorias de coleção,
# motivos de desvio e parâmetros) para a branch `dados-producao` deste repositório (04/12/2026).
# Roda NO SERVIDOR:
#
#   cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#     && bash deploy/coletar-dados-producao.sh
#
# Só LÊ o fabrica_db (transação somente leitura); não reinicia, não mexe no checkout.
# Fila, peças, pedidos, bipagens, usuários e logs ficam de fora (decisão do cliente: só cadastros).
# Opções: --sem-push · --saida DIR. Detalhes: deploy/lib-dados-producao.sh e
# docs/DADOS-PRODUCAO.md.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
DP_MODULO="fabrica"
DP_BANCO="fabrica_db"
DP_TABELAS=(pcp_status pcp_tipos pcp_setores pcp_produtos pcp_estrutura_regras pcp_gavetas
            pcp_etiqueta_modelos pcp_colecao_categorias pcp_motivos_desvio pcp_config
            pcp_tecido_rolos)   # 07/12/2026 — o estoque de tecido (os rolos e os iguais): o plano de corte usa
DP_ANONIMIZAR=()
declare -A DP_ROTULO=()
declare -A DP_REGRAS=(
  # parâmetro que um dia guarde credencial não sai (hoje: carga_cfg, producao_cfg, roteiro_linhas…)
  [pcp_config.valor]="CASE WHEN chave ~* '(senha|token|secret|segredo|api_?key|chave_servico|password)' THEN '!' ELSE {c} END"
  # quem cadastrou o rolo é nome de funcionário: não sai
  [pcp_tecido_rolos.criado_por_nome]="NULL"
)
DP_SEM_VARREDURA=()
source deploy/lib-dados-producao.sh
dp_coletar "$@"
