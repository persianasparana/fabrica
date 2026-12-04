#!/usr/bin/env bash
# carregar-dados-producao.sh — Fábrica/PCP: monta a RÉPLICA LOCAL com o último retrato dos
# cadastros de produção (branch `dados-producao`). Nunca no servidor.
#
#   service postgresql start
#   bash deploy/carregar-dados-producao.sh --substituir     # recria fabrica_db (dono fabrica_user)
#
# O retrato traz só os cadastros: as demais tabelas nascem vazias (fila, peças, usuários). O
# servidor cria/atualiza colunas no boot (db.js) — pode subir normalmente em cima da réplica.
# Opções: --banco NOME · --dono ROLE · --de DIR · --substituir
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
DP_MODULO="fabrica"
DP_BANCO="fabrica_db"
DP_DONO="fabrica_user"
DP_DIR_PRODUCAO="/var/www/fabrica"
declare -A DP_REGRAS=() DP_ROTULO=()
source deploy/lib-dados-producao.sh
dp_carregar "$@"
