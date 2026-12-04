#!/usr/bin/env bash
# lib-dados-producao.sh — cópia dos DADOS DE PRODUÇÃO para o repositório (04/12/2026).
#
# Pedido do cliente (04/12): "monte um deploy para atualizar as informações que temos hoje no
# servidor no repositório, até mesmo para deixar as simulações, quando for necessário, mais
# próximas da realidade com dados mais reais". Decisões dele (04/12): Núcleo (cadastro e preço),
# Comercial (orçamentos e pedidos) e Fábrica (cadastros do PCP); dados de cliente ANONIMIZADOS;
# o script commita e empurra sozinho.
#
# ARQUIVO IDÊNTICO nos repositórios produtos, agenda-consultores e fabrica (deploy/). Quem mudar
# um, copia para os outros dois no mesmo conjunto de commits.
#
# O QUE FAZ (coletar — roda NO SERVIDOR, só LÊ o banco):
#   1. abre UMA transação REPEATABLE READ READ ONLY (retrato consistente; nada é gravado no banco)
#      e exporta cada tabela da lista do módulo em CSV, ordenada pela chave primária;
#   2. anonimiza NA PRÓPRIA CONSULTA (o dado pessoal nunca chega ao disco): nome, documento,
#      telefone, e-mail, endereço, coordenadas e texto livre das tabelas de pessoas viram valores
#      fictícios estáveis (hash com um SAL que fica só no servidor — não dá para voltar ao original
#      nem por força bruta) e qualquer coluna de senha/token vira "!" ou NULL em TODAS as tabelas;
#   3. coluna que aponta para tabela NÃO exportada vira NULL (o retrato carrega sem referência
#      pendurada); se a coluna não aceita NULL, o script para e diz qual é;
#   4. uma varredura (python) procura CPF, CNPJ, e-mail e telefone que tenham sobrado em texto
#      livre e mascara o trecho, contando por tabela.coluna;
#   5. grava schema.sql (pg_dump --schema-only), tabelas/*.csv, manifesto.tsv e LEIA-ME.md e
#      commita na branch `dados-producao` do repositório SEM tocar no checkout de produção
#      (índice temporário + commit-tree + push do commit) — o `git pull --ff-only` dos deploys
#      continua funcionando.
#
# O QUE FAZ (carregar — roda na RÉPLICA LOCAL, nunca no servidor):
#   recria um banco a partir de schema.sql + CSVs, acerta as sequências e o dono das tabelas.
#
# Configuração que o script do módulo define ANTES de chamar dp_coletar/dp_carregar:
#   DP_MODULO="produtos"                      nome para mensagens e commits
#   DP_BANCO="produtos_db"                    banco de produção
#   DP_TABELAS=(a b c)                        tabelas exportadas (ordem = ordem de carga)
#   DP_ANONIMIZAR=(clients users)             tabelas de PESSOAS: regras por nome de coluna
#   declare -A DP_ROTULO=([clients]="Cliente")  prefixo do nome fictício por tabela
#   declare -A DP_REGRAS=(["t.c"]="expr")     regra explícita (vence tudo); na expr, {c} = a
#                                             coluna, {h} = hash curto (md5 da coluna + sal) e
#                                             {nulo} = NULL se a coluna aceita, senão ''
#   DP_SEM_VARREDURA=(empresa_config)          tabelas fora da varredura (dados da própria empresa)
#   DP_DONO="produtos_user"                   dono das tabelas na réplica (carregar)
#   DP_DIR_PRODUCAO="/var/www/produtos"       se existir, carregar se recusa (é o servidor)
#
# Variáveis opcionais: DP_PSQL (padrão "sudo -u postgres psql"; vazio de sudo quando já é
# postgres), DP_PG_DUMP, DP_RAMO (padrão dados-producao), DP_LINHAS (linhas por arquivo, padrão
# 10000), DP_SAL_ARQ (padrão ~/.config/persianas/dados-producao.sal).

DP_RAMO="${DP_RAMO:-dados-producao}"
DP_LINHAS="${DP_LINHAS:-10000}"
DP_SAL_ARQ="${DP_SAL_ARQ:-$HOME/.config/persianas/dados-producao.sal}"
DP_LIMITE_MB="${DP_LIMITE_MB:-90}"

_dp_log()  { printf '\033[36m[dados-%s]\033[0m %s\n' "${DP_MODULO:-?}" "$*"; }
_dp_aviso(){ printf '\033[33m[dados-%s] AVISO:\033[0m %s\n' "${DP_MODULO:-?}" "$*"; }
_dp_erro() { printf '\033[31m[dados-%s] ERRO:\033[0m %s\n' "${DP_MODULO:-?}" "$*" >&2; }

_dp_psql_cmd() {
  if [ -n "${DP_PSQL:-}" ]; then echo "$DP_PSQL"
  elif [ "$(id -un)" = "postgres" ]; then echo "psql"
  else echo "sudo -u postgres psql"; fi
}
_dp_pgdump_cmd() {
  if [ -n "${DP_PG_DUMP:-}" ]; then echo "$DP_PG_DUMP"
  elif [ "$(id -un)" = "postgres" ]; then echo "pg_dump"
  else echo "sudo -u postgres pg_dump"; fi
}
# psql -At no banco do módulo, consulta pela entrada padrão (sem nada na linha de comando)
_dp_q() { $(_dp_psql_cmd) -X -At -v ON_ERROR_STOP=1 -P pager=off "$1" <<<"$2"; }

_dp_contem() { local x="$1"; shift; local e; for e in "$@"; do [ "$e" = "$x" ] && return 0; done; return 1; }

# ── classes de coluna por NOME ────────────────────────────────────────────────────────────────
# Segredo vale em TODA tabela; as demais só nas tabelas de pessoas (DP_ANONIMIZAR).
_DP_RE_SEGREDO='(senha|password|passwd|token|secret|segredo|api_key|apikey|chave_privada|private_key|hash)'
_DP_RE_DIGITOS='^(cpf|cnpj|cpf_cnpj|rg|ie|inscricao_estadual|cep|pis|celular|whatsapp|fone|.*telefone.*|.*_celular|.*_fone|.*_normalizado)$'
_DP_RE_EMAIL='email'
_DP_RE_NOME='^(nome|name|nome_completo|nome_fantasia|razao_social|apelido|contato_nome|contato|responsavel|construtora)$'
_DP_RE_ENDERECO='^(endereco.*|logradouro|rua)$'
_DP_RE_APAGAR='^(numero|complemento|bairro|ponto_referencia|referencia|latitude|longitude|lat|lng|.*_lat|.*_lng|crea|contato_cargo|assinatura.*|foto.*|avatar.*)$'
_DP_RE_TEXTO='(observac|^obs_|^obs$|motivo|comentario|justificativa|sugestao|anotac|enviado_para|delete_reason|nota_interna)'

# expressão SQL da coluna $1 (tabela $2, tipo $3, nullable YES/NO, sal $5) → em _DP_EXPR
# (variável global, não echo: roda fora de subshell para o registro _DP_ANON valer)
_dp_expr() {
  local col="$1" tab="$2" tipo="$3" nul="$4" sal="$5" chave="$2.$1" regra rot texto=0
  local c="\"$col\"" nulo h lc
  [ "$nul" = "YES" ] && nulo="NULL" || nulo="''"
  # $tipo = udt_name (o tipo real): citext, varchar, bpchar e text são texto; o data_type do
  # information_schema diria "USER-DEFINED" para citext e a coluna escaparia das regras
  case "$tipo" in varchar|bpchar|text|citext|name) texto=1 ;; esac
  h="upper(substr(md5(${c}::text || '${sal}'),1,6))"
  lc=$(printf '%s' "$col" | tr 'A-Z' 'a-z')
  _DP_EXPR="$c"
  if [ -n "${DP_REGRAS[$chave]+x}" ]; then
    regra="${DP_REGRAS[$chave]}"
    regra="${regra//\{c\}/$c}"; regra="${regra//\{h\}/$h}"; regra="${regra//\{nulo\}/$nulo}"
    _DP_EXPR="$regra AS $c"
    [ "${DP_REGRAS[$chave]}" = "{c}" ] || _DP_ANON+=("$chave=regra do módulo")
    return
  fi
  if [ "$texto" = 1 ] && [[ "$lc" =~ $_DP_RE_SEGREDO ]]; then
    if [ "$nul" = "YES" ]; then _DP_EXPR="NULL::text AS $c"; else _DP_EXPR="CASE WHEN $c IS NULL THEN NULL ELSE '!' END AS $c"; fi
    _DP_ANON+=("$chave=segredo (NULL ou '!')"); return
  fi
  _dp_contem "$tab" "${DP_ANONIMIZAR[@]}" || return 0
  # "numero"/"complemento"/"bairro" só em coluna de TEXTO (orcamentos.numero é o número do orçamento)
  if [[ "$lc" =~ $_DP_RE_APAGAR ]] && { [ "$texto" = 1 ] || [[ ! "$lc" =~ ^(numero|complemento|bairro)$ ]]; }; then
    if [ "$nul" = "YES" ]; then _DP_EXPR="NULL AS $c"
    elif [ "$texto" = 1 ]; then _DP_EXPR="CASE WHEN $c IS NULL THEN NULL ELSE '' END AS $c"
    else return 0; fi
    _DP_ANON+=("$chave=apagado"); return
  fi
  [ "$texto" = 1 ] || return 0
  if [[ "$lc" =~ $_DP_RE_EMAIL ]]; then
    _DP_EXPR="CASE WHEN $c IS NULL OR $c = '' THEN $c ELSE 'x' || substr(md5($c || '${sal}'),1,12) || '@exemplo.invalid' END AS $c"
    _DP_ANON+=("$chave=e-mail fictício"); return
  fi
  if [[ "$lc" =~ $_DP_RE_DIGITOS ]]; then
    # cada dígito trocado por outro, com um mapa que muda por valor (hash + sal): ficam o formato e a
    # quantidade de dígitos (PF × PJ, celular × fixo), não o número
    _DP_EXPR="CASE WHEN $c IS NULL THEN NULL ELSE translate($c, '0123456789', substr(regexp_replace(md5($c || '${sal}'),'[^0-9]','','g') || '5803917264',1,10)) END AS $c"
    _DP_ANON+=("$chave=dígitos trocados"); return
  fi
  if [[ "$lc" =~ $_DP_RE_NOME ]]; then
    rot="${DP_ROTULO[$tab]:-Anonimizado}"
    _DP_EXPR="CASE WHEN $c IS NULL OR $c = '' THEN $c ELSE '${rot} ' || ${h} END AS $c"
    _DP_ANON+=("$chave=nome fictício"); return
  fi
  if [[ "$lc" =~ $_DP_RE_ENDERECO ]]; then
    _DP_EXPR="CASE WHEN $c IS NULL OR $c = '' THEN $c ELSE 'Endereço ' || ${h} END AS $c"
    _DP_ANON+=("$chave=endereço fictício"); return
  fi
  if [[ "$lc" =~ $_DP_RE_TEXTO ]]; then
    _DP_EXPR="CASE WHEN $c IS NULL THEN NULL ELSE ${nulo} END AS $c"
    _DP_ANON+=("$chave=texto livre apagado"); return
  fi
  return 0
}

_dp_sal() {
  if [ ! -s "$DP_SAL_ARQ" ]; then
    mkdir -p "$(dirname "$DP_SAL_ARQ")" && chmod 700 "$(dirname "$DP_SAL_ARQ")"
    ( umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DP_SAL_ARQ" )
    _dp_log "sal novo criado em $DP_SAL_ARQ (fica SÓ no servidor; não apague — com ele os nomes fictícios ficam iguais entre uma coleta e outra)"
  fi
  tr -cd '0-9a-f' < "$DP_SAL_ARQ"
}

# ── COLETAR ───────────────────────────────────────────────────────────────────────────────────
# uso: dp_coletar [--saida DIR] [--sem-push]
dp_coletar() { _DP_TMP=""; _dp_coletar "$@"; local rc=$?; [ -n "$_DP_TMP" ] && rm -rf "$_DP_TMP"; return $rc; }
_dp_coletar() {
  local saida="" push=1
  while [ $# -gt 0 ]; do
    case "$1" in
      --saida) saida="$2"; shift 2 ;;
      --sem-push) push=0; shift ;;
      -h|--help) echo "uso: $0 [--saida DIR] [--sem-push]"; return 0 ;;
      *) _dp_erro "opção desconhecida: $1"; return 2 ;;
    esac
  done
  local raiz; raiz=$(git rev-parse --show-toplevel 2>/dev/null) || { _dp_erro "rode de dentro do checkout do repositório"; return 1; }
  cd "$raiz" || return 1
  command -v python3 >/dev/null || { _dp_erro "python3 não encontrado"; return 1; }
  _dp_q "$DP_BANCO" "SELECT 1" >/dev/null || { _dp_erro "não consegui ler o banco $DP_BANCO com '$(_dp_psql_cmd)'"; return 1; }

  local sal; sal=$(_dp_sal) || return 1
  [ ${#sal} -ge 32 ] || { _dp_erro "sal inválido em $DP_SAL_ARQ"; return 1; }

  local stage; stage=$(mktemp -d /tmp/dados-producao.XXXXXX) || return 1
  _DP_TMP="$stage"
  mkdir -p "$stage/out/tabelas"
  # o psql roda como postgres e grava os CSVs (\o); só o resultado JÁ anonimizado passa por aqui
  chmod 711 "$stage"; chmod 777 "$stage/out/tabelas"

  local versao commit_prod
  commit_prod=$(git rev-parse --short HEAD 2>/dev/null || echo '?')
  _dp_log "banco $DP_BANCO · checkout $(git rev-parse --abbrev-ref HEAD) @ $commit_prod"

  # tabelas que existem de fato
  local existentes; existentes=$(_dp_q "$DP_BANCO" "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1")
  local tabs=() t
  for t in "${DP_TABELAS[@]}"; do
    if grep -qx "$t" <<<"$existentes"; then tabs+=("$t"); else _dp_aviso "tabela $t não existe neste banco — pulada"; fi
  done
  local fora; fora=$(grep -vxF -f <(printf '%s\n' "${tabs[@]}") <<<"$existentes" | tr '\n' ' ')

  # monta o script SQL (com o sal literal, lido pela entrada padrão: nada na linha de comando)
  local sql="$stage/coleta.sql" manif="$stage/out/manifesto.tsv"
  ( umask 077; : > "$sql" )
  printf 'tabela\tarquivo\tlinhas_aprox\n' > "$manif"
  {
    echo "\\set ON_ERROR_STOP 1"
    echo "\\pset pager off"
    echo "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;"
  } >> "$sql"
  _DP_ANON=()
  local fks
  fks=$(_dp_q "$DP_BANCO" "SELECT cl.relname, a.attname, cl2.relname, CASE WHEN a.attnotnull THEN 'NO' ELSE 'YES' END
    FROM pg_constraint k JOIN pg_class cl ON cl.oid=k.conrelid JOIN pg_class cl2 ON cl2.oid=k.confrelid
    JOIN pg_namespace n ON n.oid=cl.relnamespace AND n.nspname='public'
    JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum = ANY(k.conkey)
    WHERE k.contype='f' ORDER BY 1,2")
  local erro_fk=0
  for t in "${tabs[@]}"; do
    local cols exprs=() linha col tipo nul pk n paginas p arq lim ref refnul
    cols=$(_dp_q "$DP_BANCO" "SELECT column_name, udt_name, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='$t' ORDER BY ordinal_position" | tr '|' '\t')
    while IFS=$'\t' read -r col tipo nul; do
      [ -n "$col" ] || continue
      ref=$(awk -F'|' -v t="$t" -v c="$col" '$1==t && $2==c {print $3; exit}' <<<"$fks")
      if [ -n "$ref" ] && ! _dp_contem "$ref" "${tabs[@]}"; then
        if [ "$nul" = "YES" ]; then exprs+=("NULL AS \"$col\""); _DP_ANON+=("$t.$col=NULL (aponta para $ref, não copiada)"); continue
        else _dp_erro "$t.$col aponta para $ref (não exportada) e não aceita NULL — inclua $ref ou tire $t da lista"; erro_fk=1; continue; fi
      fi
      _dp_expr "$col" "$t" "$tipo" "$nul" "$sal"; exprs+=("$_DP_EXPR")
    done <<<"$cols"
    pk=$(_dp_q "$DP_BANCO" "SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY array_position(i.indkey::int2[], a.attnum)) FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid='public.\"$t\"'::regclass AND i.indisprimary")
    [ -n "$pk" ] || pk="1"
    n=$(_dp_q "$DP_BANCO" "SELECT count(*) FROM public.\"$t\"")
    paginas=$(( (n + DP_LINHAS - 1) / DP_LINHAS )); [ "$paginas" -ge 1 ] || paginas=1
    local lista; lista=$(IFS=,; echo "${exprs[*]}")
    for ((p=1; p<=paginas; p++)); do
      if [ "$paginas" -eq 1 ]; then arq="$t.csv"; else arq=$(printf '%s.parte-%03d.csv' "$t" "$p"); fi
      lim=""; [ "$p" -lt "$paginas" ] && lim="LIMIT $DP_LINHAS"
      echo "\\o '$stage/out/tabelas/$arq'" >> "$sql"
      echo "COPY (SELECT $lista FROM public.\"$t\" ORDER BY $pk $lim OFFSET $(( (p-1) * DP_LINHAS ))) TO STDOUT WITH (FORMAT csv, HEADER true);" >> "$sql"
      printf '%s\t%s\t%s\n' "$t" "$arq" "$n" >> "$manif"
    done
  done
  [ "$erro_fk" = 0 ] || return 1
  echo "\\o" >> "$sql"; echo "COMMIT;" >> "$sql"
  # os CSVs nascem do usuário postgres; o deploy roda como o usuário da aplicação (não root), que
  # precisa reescrevê-los na varredura e apagá-los no fim
  echo "\\! chmod a+rw '$stage/out/tabelas'/*.csv" >> "$sql"

  _dp_log "exportando ${#tabs[@]} tabela(s) num retrato só (transação somente leitura)..."
  $(_dp_psql_cmd) -X -q "$DP_BANCO" < "$sql" || { _dp_erro "a exportação falhou (nada foi gravado no banco nem no git)"; return 1; }
  rm -f "$sql"

  _dp_log "schema (pg_dump --schema-only)..."
  # sem as linhas \restrict/\unrestrict (token aleatório a cada execução do pg_dump 16.10+: mudaria
  # o arquivo toda vez) e sem os comentários de versão
  $(_dp_pgdump_cmd) --schema-only --no-owner --no-privileges "$DP_BANCO" > "$stage/schema.bruto" || { _dp_erro "pg_dump do schema falhou"; return 1; }
  grep -v -E '^\\(restrict|unrestrict) |^-- Dumped (from|by) ' "$stage/schema.bruto" > "$stage/out/schema.sql"; rm -f "$stage/schema.bruto"

  _dp_log "varredura de CPF/CNPJ/e-mail/telefone que tenha sobrado em texto livre..."
  local varr="$stage/varredura.tsv"
  python3 -I - "$stage/out/tabelas" "$varr" "${DP_SEM_VARREDURA[@]}" <<'PY' || { _dp_erro "varredura falhou"; return 1; }
import csv, os, re, sys
pasta, saida, pular = sys.argv[1], sys.argv[2], set(sys.argv[3:])
csv.field_size_limit(1 << 30)
UUID = re.compile(r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
PADROES = [
  ('email', re.compile(r'[A-Za-z0-9._%+-]+@(?!exemplo\.invalid\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}'), lambda m: 'x@exemplo.invalid'),
  ('cnpj',  re.compile(r'(?<![\d.\-/])\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}(?![\d\-])'), lambda m: re.sub(r'\d', '0', m.group(0))),
  ('cpf',   re.compile(r'(?<![\d.\-])\d{3}\.\d{3}\.\d{3}-\d{2}(?![\d\-])'), lambda m: re.sub(r'\d', '0', m.group(0))),
  ('telefone', re.compile(r'\(\s?\d{2}\s?\)\s?9?\s?\d{4}[-\s]?\d{4}(?!\d)|(?<![\w.\-/])\d{2}\s9\s?\d{4}-\d{4}(?!\d)|(?<![\w.\-/])9\d{4}-\d{4}(?!\d)'), lambda m: re.sub(r'\d', '0', m.group(0))),
]
contagem = {}
for nome in sorted(os.listdir(pasta)):
    tab = nome.split('.')[0]
    if tab in pular or not nome.endswith('.csv'):
        continue
    cam = os.path.join(pasta, nome)
    with open(cam, newline='', encoding='utf-8') as f:
        linhas = list(csv.reader(f))
    if not linhas:
        continue
    cab, mudou = linhas[0], False
    for row in linhas[1:]:
        for i, v in enumerate(row):
            if not v or UUID.match(v):
                continue
            novo = v
            for tipo, rx, sub in PADROES:
                novo, k = rx.subn(sub, novo)
                if k:
                    chave = f"{tab}.{cab[i]}\t{tipo}"
                    contagem[chave] = contagem.get(chave, 0) + k
            if novo != v:
                row[i] = novo; mudou = True
    if mudou:
        with open(cam, 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f, lineterminator='\n'); w.writerows(linhas)
with open(saida, 'w', encoding='utf-8') as f:
    for k in sorted(contagem):
        f.write(f"{k}\t{contagem[k]}\n")
PY
  # os CSVs saem do COPY com \n; o csv.writer também — comparação estável entre coletas

  local grande; grande=$(find "$stage/out" -type f -size +"${DP_LIMITE_MB}"M -printf '%f ' )
  [ -z "$grande" ] || { _dp_erro "arquivo acima de ${DP_LIMITE_MB} MB ($grande) — rode com DP_LINHAS menor (hoje $DP_LINHAS)"; return 1; }

  # LEIA-ME
  local agora; agora=$(date '+%Y-%m-%d %H:%M')
  {
    echo "# Dados de produção — ${DP_MODULO} (\`${DP_BANCO}\`)"
    echo
    echo "Coletado em **${agora}** no servidor \`$(hostname)\`, checkout \`$(git rev-parse --abbrev-ref HEAD)\` @ \`${commit_prod}\`,"
    echo "por \`deploy/coletar-dados-producao.sh\` (biblioteca \`deploy/lib-dados-producao.sh\`)."
    echo
    echo "Retrato consistente (uma transação somente leitura). **Dados de pessoas anonimizados**: nome, documento,"
    echo "telefone, e-mail, endereço, coordenadas e texto livre das tabelas de pessoas são fictícios e estáveis entre"
    echo "coletas (hash com sal guardado só no servidor). Senhas e tokens não saem."
    echo
    echo "Carregar numa réplica local: \`bash deploy/carregar-dados-producao.sh\` (veja \`--help\`)."
    echo
    echo "## Tabelas"
    echo
    echo "| Tabela | Linhas | Arquivos |"
    echo "|---|---:|---:|"
    awk -F'\t' 'NR>1 {n[$1]=$3; a[$1]++; if(!($1 in o)){o[$1]=++k; ord[k]=$1}} END {for(i=1;i<=k;i++){t=ord[i]; printf "| `%s` | %s | %s |\n", t, n[t], a[t]}}' "$manif"
    echo
    echo "_Linhas = contagem no início da coleta._"
    echo
    echo "## Colunas anonimizadas ou zeradas"
    echo
    if [ ${#_DP_ANON[@]} -gt 0 ]; then printf '%s\n' "${_DP_ANON[@]}" | sort -u | awk '{i=index($0,"="); printf "- `%s` → %s\n", substr($0,1,i-1), substr($0,i+1)}'; else echo "- (nenhuma)"; fi
    echo
    echo "## Varredura do texto livre (trechos mascarados)"
    echo
    if [ -s "$varr" ]; then awk -F'\t' '{printf "- `%s` — %s: %s\n", $1, $2, $3}' "$varr"; else echo "- nada encontrado"; fi
    echo
    echo "## Tabelas do banco que NÃO foram copiadas"
    echo
    echo "${fora:-(nenhuma)}"
  } > "$stage/out/LEIA-ME.md"
  chmod -R a+rX "$stage/out" 2>/dev/null || true   # os CSVs são do postgres (já liberados pelo psql)

  if [ -n "$saida" ]; then
    mkdir -p "$saida" && cp -r "$stage/out/." "$saida/" && _dp_log "arquivos copiados para $saida"
  fi
  [ "$push" = 1 ] || { _dp_log "--sem-push: nada enviado ao git."; return 0; }

  # commit na branch DP_RAMO sem tocar no checkout (índice temporário + commit-tree)
  local gitdir; gitdir=$(git rev-parse --absolute-git-dir)
  GIT_TERMINAL_PROMPT=0 git fetch -q origin "+refs/heads/${DP_RAMO}:refs/remotes/origin/${DP_RAMO}" 2>/dev/null || true
  local pai; pai=$(git rev-parse -q --verify "refs/remotes/origin/${DP_RAMO}^{commit}" 2>/dev/null || true)
  local arvore novo
  arvore=$(GIT_INDEX_FILE="$stage/index" git --git-dir="$gitdir" --work-tree="$stage/out" add -A . && \
           GIT_INDEX_FILE="$stage/index" git --git-dir="$gitdir" --work-tree="$stage/out" write-tree) || { _dp_erro "git write-tree falhou"; return 1; }
  # o LEIA-ME tem a hora da coleta: só os DADOS decidem se há o que enviar
  if [ -n "$pai" ] && git diff-tree --quiet "$pai^{tree}" "$arvore" -- schema.sql manifesto.tsv tabelas; then
    _dp_log "nada mudou desde a última coleta ($(git log -1 --format='%cd' --date=short "$pai")) — nada a enviar."
    return 0
  fi
  local msg="dados(${DP_MODULO}): produção de ${agora} — ${#tabs[@]} tabelas, anonimizado (checkout ${commit_prod})"
  novo=$(GIT_AUTHOR_NAME="Deploy aplicativos" GIT_AUTHOR_EMAIL="deploy@persianasparana.com.br" \
         GIT_COMMITTER_NAME="Deploy aplicativos" GIT_COMMITTER_EMAIL="deploy@persianasparana.com.br" \
         git commit-tree "$arvore" ${pai:+-p "$pai"} -m "$msg") || { _dp_erro "git commit-tree falhou"; return 1; }
  local tentativa espera=2
  for tentativa in 1 2 3 4; do
    if GIT_TERMINAL_PROMPT=0 git push -q origin "${novo}:refs/heads/${DP_RAMO}"; then
      git update-ref "refs/remotes/origin/${DP_RAMO}" "$novo" 2>/dev/null || true
      _dp_log "OK — enviado para a branch '${DP_RAMO}' (commit ${novo:0:7}). O checkout de produção não foi tocado."
      return 0
    fi
    _dp_aviso "push falhou (tentativa $tentativa) — nova tentativa em ${espera}s"; sleep "$espera"; espera=$((espera*2))
  done
  _dp_erro "não consegui enviar ao git. O commit ${novo:0:7} ficou só no servidor; rode o script de novo mais tarde."
  return 1
}

# ── CARREGAR (réplica local) ──────────────────────────────────────────────────────────────────
# uso: dp_carregar [--banco NOME] [--dono ROLE] [--de DIR] [--substituir]
dp_carregar() { _DP_TMP=""; _dp_carregar "$@"; local rc=$?; [ -n "$_DP_TMP" ] && rm -rf "$_DP_TMP"; return $rc; }
_dp_carregar() {
  local banco="$DP_BANCO" dono="${DP_DONO:-}" de="" substituir=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --banco) banco="$2"; shift 2 ;;
      --dono) dono="$2"; shift 2 ;;
      --de) de="$2"; shift 2 ;;
      --substituir) substituir=1; shift ;;
      -h|--help) echo "uso: $0 [--banco NOME (padrão $DP_BANCO)] [--dono ROLE (padrão ${DP_DONO:-nenhum})] [--de DIR] [--substituir]"; return 0 ;;
      *) _dp_erro "opção desconhecida: $1"; return 2 ;;
    esac
  done
  if [ -n "${DP_DIR_PRODUCAO:-}" ] && [ -d "$DP_DIR_PRODUCAO" ] && [ "${DP_FORCAR_SERVIDOR:-0}" != 1 ]; then
    _dp_erro "isto parece o SERVIDOR de produção — carregar é só para a réplica local (DP_FORCAR_SERVIDOR=1 para ignorar)"; return 1
  fi
  local tmp; tmp=$(mktemp -d /tmp/dados-producao-carga.XXXXXX) || return 1
  _DP_TMP="$tmp"
  chmod 755 "$tmp"
  if [ -n "$de" ]; then
    cp -r "$de/." "$tmp/"
  else
    local raiz; raiz=$(git rev-parse --show-toplevel 2>/dev/null) || { _dp_erro "rode de dentro do repositório (ou use --de DIR)"; return 1; }
    GIT_TERMINAL_PROMPT=0 git -C "$raiz" fetch -q origin "+refs/heads/${DP_RAMO}:refs/remotes/origin/${DP_RAMO}" \
      || { _dp_erro "branch '${DP_RAMO}' não encontrada no remoto — a coleta já rodou no servidor?"; return 1; }
    git -C "$raiz" archive "refs/remotes/origin/${DP_RAMO}" | tar -x -C "$tmp" || return 1
    _dp_log "retrato: $(git -C "$raiz" log -1 --format='%s' "refs/remotes/origin/${DP_RAMO}")"
  fi
  [ -f "$tmp/schema.sql" ] && [ -f "$tmp/manifesto.tsv" ] || { _dp_erro "retrato incompleto (falta schema.sql ou manifesto.tsv)"; return 1; }
  chmod -R a+rX "$tmp"

  local existe; existe=$(_dp_q postgres "SELECT 1 FROM pg_database WHERE datname='$banco'")
  if [ "$existe" = 1 ]; then
    [ "$substituir" = 1 ] || { _dp_erro "o banco '$banco' já existe — use --substituir para apagá-lo e recriar"; return 1; }
    _dp_log "apagando o banco local '$banco'..."
    _dp_q postgres "DROP DATABASE \"$banco\" WITH (FORCE)" >/dev/null || return 1
  fi
  _dp_q postgres "CREATE DATABASE \"$banco\"" >/dev/null || return 1
  _dp_log "schema..."
  grep -v -E '^\\(restrict|unrestrict) ' "$tmp/schema.sql" | $(_dp_psql_cmd) -X -q -v ON_ERROR_STOP=1 "$banco" >/dev/null || { _dp_erro "schema.sql falhou"; return 1; }

  _dp_log "dados..."
  local sql="$tmp/carga.sql" t arq cab
  { echo "\\set ON_ERROR_STOP 1"; echo "BEGIN;"; echo "SET session_replication_role = replica;"; } > "$sql"
  while IFS=$'\t' read -r t arq _; do
    [ "$t" = "tabela" ] && continue
    cab=$(head -1 "$tmp/tabelas/$arq" | tr -d '\r' | awk -F, '{for(i=1;i<=NF;i++){gsub(/"/,"",$i); printf "%s\"%s\"", (i>1?",":""), $i}}')
    echo "\\copy public.\"$t\" ($cab) FROM '$tmp/tabelas/$arq' WITH (FORMAT csv, HEADER true)" >> "$sql"
  done < "$tmp/manifesto.tsv"
  cat >> "$sql" <<'SQL'
DO $$ DECLARE r record; m bigint; BEGIN
  FOR r IN SELECT s.relname AS seq, t.relname AS tab, a.attname AS col
           FROM pg_class s JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a','i')
           JOIN pg_class t ON t.oid = d.refobjid JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
           JOIN pg_namespace n ON n.oid = s.relnamespace AND n.nspname = 'public' WHERE s.relkind = 'S'
  LOOP
    EXECUTE format('SELECT max(%I) FROM public.%I', r.col, r.tab) INTO m;
    PERFORM setval(format('public.%I', r.seq), COALESCE(m, 0) + 1, false);
  END LOOP;
END $$;
COMMIT;
SQL
  $(_dp_psql_cmd) -X -q "$banco" < "$sql" >/dev/null || { _dp_erro "a carga dos CSVs falhou"; return 1; }

  if [ -n "$dono" ]; then
    if [ "$(_dp_q postgres "SELECT 1 FROM pg_roles WHERE rolname='$dono'")" = 1 ]; then
      _dp_q "$banco" "ALTER DATABASE \"$banco\" OWNER TO \"$dono\";
        DO \$\$ DECLARE r record; BEGIN
          FOR r IN SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                   WHERE n.nspname='public' AND (c.relkind IN ('r','v','m','p') OR (c.relkind = 'S' AND NOT EXISTS
                     (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a','i')))) LOOP
            EXECUTE format('ALTER %s public.%I OWNER TO %I', CASE r.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END, r.relname, '$dono');
          END LOOP;
          FOR r IN SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace
                   WHERE n.nspname='public' AND t.typtype='e' LOOP
            EXECUTE format('ALTER TYPE public.%I OWNER TO %I', r.typname, '$dono');
          END LOOP;
        END \$\$;
        ALTER SCHEMA public OWNER TO \"$dono\";" >/dev/null || _dp_aviso "não consegui passar as tabelas para '$dono'"
    else
      _dp_aviso "role '$dono' não existe nesta máquina — tabelas ficaram com o postgres"
    fi
  fi
  _dp_log "OK — banco '$banco' carregado:"
  awk -F'\t' 'NR>1 && !s[$1]++ {print $1}' "$tmp/manifesto.tsv" | while read -r t; do
    printf '   %-32s %s\n' "$t" "$(_dp_q "$banco" "SELECT count(*) FROM public.\"$t\"")"
  done
}
