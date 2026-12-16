#!/usr/bin/env python3
"""Valida as GUARDAS de um script de deploy contra o checkout real.

Guarda de pré-requisito com string errada = falso alarme que BLOQUEIA o deploy
(aconteceu com a v2.84.0: procurava `acessorios_no_diam` no custo-motor-modal,
string que nunca existiu ali). Este checker extrai cada `grep -q "X" ARQUIVO` e
cada `[ -f ARQUIVO ]` do script e confere no repo.

27/11/2026 — confere também as guardas com EXPRESSÃO REGULAR (`grep -Eq` / `grep -qE`),
rodando o próprio `grep -E` no arquivo: o ensaio da v14.100 abortou numa guarda antiga
que só aceitava a versão do painel em `14.8x`/`14.9x` e o checker não a via.

Uso: checar-guardas.py <repo_dir> <script.sh>
"""
import re
import subprocess
import sys
from pathlib import Path

repo, script = Path(sys.argv[1]), Path(sys.argv[2])
texto = script.read_text()
falhas = 0
total = 0

# grep -q "PADRAO" ARQUIVO   (aceita aspas simples/duplas e caminho com ou sem aspas)
padrao = re.compile(r'grep -q ([\'"])(.+?)\1 ("?)([^\s\\"]+)\3', re.M)
for m in padrao.finditer(texto):
    alvo, arq = m.group(2), m.group(4)
    total += 1
    alvo_real = alvo.replace('\\"', '"')
    caminho = repo / arq
    if not caminho.exists():
        print(f'  ✗ ARQUIVO NAO EXISTE: {arq}  (guarda "{alvo_real[:40]}")')
        falhas += 1
        continue
    if alvo_real in caminho.read_text():
        print(f'  ✓ {arq} contém "{alvo_real[:48]}"')
    else:
        print(f'  ✗ FALSO ALARME: {arq} NAO contém "{alvo_real[:48]}"')
        falhas += 1

# grep -Eq "REGEX" ARQUIVO / grep -qE "REGEX" ARQUIVO — o próprio grep -E decide
padrao_re = re.compile(r'grep -(?:Eq|qE) ([\'"])(.+?)\1 ("?)([^\s\\"]+)\3', re.M)
for m in padrao_re.finditer(texto):
    alvo, arq = m.group(2), m.group(4)
    total += 1
    caminho = repo / arq
    if not caminho.exists():
        print(f'  ✗ ARQUIVO NAO EXISTE: {arq}  (guarda regex "{alvo[:40]}")')
        falhas += 1
        continue
    # entre aspas duplas o shell tira a barra de \" \$ \` \\ — o resto chega ao grep como está
    alvo_real = re.sub(r'\\(["$`\\])', r'\1', alvo) if m.group(1) == '"' else alvo
    rc = subprocess.run(['grep', '-Eq', alvo_real, str(caminho)]).returncode
    if rc == 0:
        print(f'  ✓ {arq} casa com /{alvo_real[:48]}/')
    else:
        print(f'  ✗ FALSO ALARME: {arq} NAO casa com /{alvo_real[:48]}/')
        falhas += 1

# 28/11/2026 — grep -qF "TEXTO" ARQUIVO / grep -Fq: texto FIXO (entre aspas duplas o shell tira a barra de
# \" \$ \` \\). Antes o checker não as via e a contagem não acusava guarda nova escrita assim.
padrao_f = re.compile(r'grep -(?:qF|Fq) (?:"((?:[^"\\]|\\.)*)"|\'([^\']*)\') ("?)([^\s\\"]+)\3', re.M)
for m in padrao_f.finditer(texto):
    alvo_real = re.sub(r'\\(["$`\\])', r'\1', m.group(1)) if m.group(1) is not None else m.group(2)
    arq = m.group(4)
    total += 1
    caminho = repo / arq
    if not caminho.exists():
        print(f'  ✗ ARQUIVO NAO EXISTE: {arq}  (guarda fixa "{alvo_real[:40]}")')
        falhas += 1
        continue
    if alvo_real in caminho.read_text():
        print(f'  ✓ {arq} contém (fixo) "{alvo_real[:48]}"')
    else:
        print(f'  ✗ FALSO ALARME: {arq} NAO contém (fixo) "{alvo_real[:48]}"')
        falhas += 1

# [ "$(grep -c "TEXTO" ARQUIVO)" -ge N ] — o texto aparece pelo menos N vezes (linhas)
padrao_c = re.compile(r'\[ "\$\(grep -c "((?:[^"\\]|\\.)*)" ("?)([^\s\\"]+)\2\)" -ge (\d+) \]', re.M)
for m in padrao_c.finditer(texto):
    alvo_real = re.sub(r'\\(["$`\\])', r'\1', m.group(1))
    arq, minimo = m.group(3), int(m.group(4))
    total += 1
    caminho = repo / arq
    if not caminho.exists():
        print(f'  ✗ ARQUIVO NAO EXISTE: {arq}  (contagem "{alvo_real[:40]}")')
        falhas += 1
        continue
    rc = subprocess.run(['grep', '-c', alvo_real, str(caminho)], capture_output=True, text=True)
    n = int((rc.stdout or '0').strip() or 0)
    if n >= minimo:
        print(f'  ✓ {arq} tem {n} linha(s) com "{alvo_real[:40]}" (mínimo {minimo})')
    else:
        print(f'  ✗ FALSO ALARME: {arq} tem {n} linha(s) com "{alvo_real[:40]}" (mínimo {minimo})')
        falhas += 1

for m in re.finditer(r'\[ -f ([^\s\]]+) \]', texto):
    arq = m.group(1)
    total += 1
    if (repo / arq).exists():
        print(f'  ✓ existe {arq}')
    else:
        print(f'  ✗ FALSO ALARME: {arq} nao existe')
        falhas += 1

# 16/12/2026 — o texto de um grep entre ASPAS DUPLAS com $ ou ` sem barra é EXPANDIDO pelo bash antes do grep: "${out.ate}" aborta
# o deploy com "bad substitution" (com set -u, "$1" para com "unbound variable") — o texto vai entre aspas simples
for m in re.finditer(r'grep -[A-Za-z]*q[A-Za-z]* "((?:[^"\\]|\\.)*)"', texto):
    total += 1
    if re.search(r'(?<!\\)(\$[{(A-Za-z_0-9]|`)', m.group(1)):
        linha = texto.count('\n', 0, m.start()) + 1
        print(f'  ✗ EXPANDE NO BASH (linha {linha}): "{m.group(1)[:60]}" — use aspas simples ou escape o $ e a crase')
        falhas += 1

print(f'\n{total} guarda(s) · {falhas} falha(s)')
sys.exit(1 if falhas else 0)
