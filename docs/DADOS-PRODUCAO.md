# Dados de produção no repositório — branch `dados-producao`

> Arquivo **idêntico** em `produtos`, `agenda-consultores` e `fabrica` (`docs/DADOS-PRODUCAO.md`),
> junto com `deploy/lib-dados-producao.sh`. Quem mudar um, copia para os outros dois no mesmo
> conjunto de commits.

## Para que serve

Pedido do cliente (04/12/2026): *"monte um deploy para atualizar as informações que temos hoje no
servidor no repositório, até mesmo para deixar as simulações, quando for necessário, mais próximas
da realidade com dados mais reais"*.

Até aqui a réplica local de cada sessão era montada com o seed do código e com cópias antigas. As
simulações já divergiram da produção por isso. Na auditoria do 2026/1348 (v14.102), por exemplo,
foram precisos quatro dados que só existiam no servidor: a cor em rolo de 1,80 m, `folgaLargSheer`
0,02, markup 2,80 e a ordem das peças. Agora o servidor manda um **retrato** do banco para o git, e
qualquer sessão o carrega numa réplica.

**Decisões do cliente (04/12/2026):**

- **Módulos:** Núcleo (cadastro e preço), Comercial (orçamentos e pedidos) e Fábrica (só os
  cadastros do PCP).
- **Clientes:** dados de cliente **anonimizados**.
- **Envio:** o script commita e empurra sozinho.

## Rodar no SERVIDOR (atualizar o retrato)

Cada comando só **lê** o banco do módulo, numa transação somente leitura. Nada é compilado nem
reiniciado, e o checkout de produção não é tocado. O retrato vai para a branch `dados-producao` do
próprio repositório.

```bash
cd /var/www/produtos && git pull --ff-only origin main && bash deploy/coletar-dados-producao.sh
```

```bash
cd /var/www/agenda/agenda-consultores && git pull --ff-only origin claude/trusting-johnson-K7jQ7 && bash deploy/coletar-dados-producao.sh
```

```bash
cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/coletar-dados-producao.sh
```

- Se nada mudou desde a última coleta, o script avisa e não commita.
- Rode de novo sempre que quiser o retrato atualizado (antes de uma simulação importante, por
  exemplo). A ordem entre os três não importa.
- Opções: `--sem-push` (só gera, sem enviar) e `--saida DIR` (copia os arquivos também para DIR).
- O `git pull` só traz os scripts. Nos três repositórios a ponta da branch de produção é o que já
  está no ar, então nenhum outro deploy é necessário.

## Carregar na RÉPLICA LOCAL (sessão do Claude Code ou PC de desenvolvimento)

```bash
service postgresql start
```

```bash
bash deploy/carregar-dados-producao.sh --substituir
```

- O script busca `origin/dados-producao`, recria o banco local (`produtos_db`,
  `agenda_consultores` ou `fabrica_db`) com o `schema.sql` de produção, carrega os CSVs, acerta as
  sequências e passa as tabelas para o dono do app (`produtos_user`, `persianas`, `fabrica_user`)
  quando esse papel existe na máquina.
- Ele **se recusa a rodar no servidor**: se o diretório de produção existe, para.
- Opções: `--banco NOME` (outro nome, por exemplo `produtos_replica`), `--dono ROLE` e `--de DIR`
  (retrato numa pasta, sem git).
- **Usuários não vêm prontos.** No Núcleo a tabela não é copiada: crie um com `npm run
  create-admin`. No Comercial eles vêm com nome e e-mail fictícios e sem senha (`senha_hash = "!"`).

## O que é copiado

| Módulo | Tabelas | Fica de fora |
|---|---|---|
| Núcleo (`produtos_db`) | todo o cadastro: tecidos, coleções, cores, componentes, receitas, produtos, famílias e limites, motores, acionamentos, parâmetros (`parametros_json` inteiro: margens de produção, cortinaCfg…), custo_fonte, apelidos, junções | `usuarios`, `audit_log` |
| Comercial (`agenda_consultores`) | orçamentos e pedidos (itens, ambientes, taxas, pagamento, aprovação de desconto, sequências), clientes, usuários e empreendimentos **anonimizados**, configuração da venda (empresa, emissoras, formas e templates de pagamento, tipos de peça e campos, `produto_catalogo`), catálogo legado, kits, receitas, `_prisma_migrations` | agenda, visitas, medições, fotos e desenhos, eventos/históricos (têm o "antes/depois" com dados do cliente), filas de integração (`financeiro_pendencias`…), notificações, LGPD, sessões e logs |
| Fábrica (`fabrica_db`) | status, tipos, setores, Estruturas do Produto (`pcp_produtos`) e regras, gavetas, modelos de etiqueta, categorias de coleção, motivos de desvio, `pcp_config` e — desde 07/12/2026 — os rolos do estoque de tecido (`pcp_tecido_rolos`, sem o nome de quem cadastrou) | fila, peças, pedidos, bipagens, emissões, consumo, reservas e divisão dos rolos, usuários e logs |

O `LEIA-ME.md` de cada retrato lista:

- as tabelas, com o número de linhas;
- cada coluna anonimizada e como;
- o que a varredura mascarou;
- **todas as tabelas do banco que não foram copiadas** (tabela nova aparece ali e só passa a ser
  copiada quando alguém a põe na lista do módulo).

## Anonimização (como e por quê)

A troca é feita **na própria consulta**: o dado pessoal original nunca chega ao disco nem ao git.

**Nas tabelas de pessoas** (`DP_ANONIMIZAR`: no Comercial `users`, `clients`, `empreendimentos`,
`orcamentos` e `desconto_aprovacao_log`), pelo NOME da coluna:

| Coluna | Vira |
|---|---|
| nome, razão social, nome fantasia, contato | `Cliente 3FA2C1`, `Usuário 61F8F6`… (fictício e estável) |
| CPF/CNPJ, telefone, CEP, `*_normalizado` | cada dígito trocado por outro: o formato fica (PF × PJ, celular × fixo), o número não |
| e-mail | `x…@exemplo.invalid` |
| endereço | `Endereço 51E8D0` |
| número, complemento, bairro, coordenadas, assinatura, foto | apagados |
| observações, motivos, comentários, justificativas, `enviado_para` | apagados |
| cidade e UF | ficam |

**Em todas as tabelas:** coluna de senha, token, segredo ou hash vira `!` ou NULL.

**Regras por módulo** (`DP_REGRAS`):

- `orcamentos.financeiro_analise_por` → nome fictício;
- `orcamento_itens.desconto_justificativa` → apagada;
- `orcamento_ambiente.foto_url` → apagada;
- `orcamento_pagamento.observacoes` → apagada;
- `pcp_config.valor` → `!` quando a chave parece credencial.

**Fica REAL** (é o que dá valor à simulação): medidas, produtos, coleções e cores, ambientes e
janelas, observações técnicas das peças, preços, custos, descontos, status, datas, códigos de
orçamento e pedido.

**"Estável"** quer dizer que o mesmo cliente tem o mesmo nome fictício em todas as coletas. É um
hash com um **sal guardado só no servidor** (`~/.config/persianas/dados-producao.sal`, criado na
primeira coleta, permissão 600). Sem o sal, nem por força bruta se volta do valor fictício ao
original. Não apague o arquivo: sem ele os nomes fictícios mudam na próxima coleta, o que não quebra
nada, só gera um diff grande.

**Varredura:** depois da exportação, um script Python passa por todos os CSVs, exceto os dados da
própria empresa (`empresas_emissoras` e `empresa_config`). Procura CPF, CNPJ, e-mail e telefone
escritos em texto livre (como "ligar no (41) 98888-7777" numa observação técnica) e troca os
dígitos por zero no próprio trecho. O `LEIA-ME.md` conta quantos foram mascarados, por coluna.

**Referência para tabela não copiada:** a coluna vira NULL (por exemplo,
`orcamentos.appointment_id`). Se a coluna não aceita NULL, a coleta para e diz qual é: aí a tabela
referenciada entra na lista, ou a que referencia sai.

## Formato da branch `dados-producao`

```
LEIA-ME.md        resumo da coleta (data, commit no ar, tabelas, anonimização, varredura)
manifesto.tsv     tabela → arquivo(s), na ordem de carga
schema.sql        pg_dump --schema-only --no-owner (sem as linhas \restrict, que mudam a cada execução)
tabelas/*.csv     um CSV por tabela, com cabeçalho e ordenado pela chave primária (diff legível entre coletas);
                  tabelas grandes saem em partes de 10.000 linhas (tabela.parte-001.csv…)
```

- A branch **não é código** e não tem ancestral comum com as branches de produção.
- **Nunca** dê checkout dela no servidor nem faça merge dela em outra branch.
- Para ler sem carregar: `git fetch origin dados-producao` e depois
  `git show origin/dados-producao:LEIA-ME.md`.

## Para quem for mexer

- **Tabela nova que deve ir para o retrato:** acrescente-a em `DP_TABELAS` do
  `deploy/coletar-dados-producao.sh` do módulo. Se ela tiver dado de pessoa, ponha-a também em
  `DP_ANONIMIZAR` e confira no `LEIA-ME.md` da próxima coleta se cada coluna pessoal aparece na
  lista de anonimizadas.
- **Coluna pessoal com nome fora do padrão** (como `financeiro_analise_por`): regra explícita em
  `DP_REGRAS`. Na expressão, `{c}` é a coluna, `{h}` um hash curto e `{nulo}` vale NULL ou ''.
- **Teste antes de pedir a coleta no servidor:** monte um banco local com dados falsos, rode
  `bash deploy/coletar-dados-producao.sh --sem-push --saida /tmp/x` e procure os valores originais
  nos CSVs com `grep`.
- **Suítes e simulações** continuam *production-safe*: o retrato é uma cópia, então mexer na réplica
  não muda nada em produção.
