# deploy/ — como a Fábrica vai para o ar

Produção = checkout git de **`claude/unified-server-status-7633oz`** em `/var/www/fabrica`,
processo PM2 `fabrica-server` (porta 3020), banco `fabrica_db`. **Nunca** dê `git checkout` de
outra branch no servidor (incidente 16/07/2026). Primeira instalação: `docs/DEPLOYMENT.md`.

## O que está no ar (fonte da verdade: `REGISTRO-DEPLOYS.md`)

| Data | Commit | O que subiu |
|---|---|---|
| 10/11/2026 | `44bde24` | **P3 do planejamento de produção** (cobre P0/P1/P2) — `aplicar-planejamento-p3.sh` |
| 03/08/2026 | `a9009df` | Plano de Corte via Núcleo — `aplicar-plano-corte-nucleo.sh` |
| 21/07/2026 | `06f5dbe` | F3 BOM+custo na OC + seleção por SKU |

**Pendente (15/12/2026, 2ª entrega): `aplicar-proximo-corte-e-previsao.sh`** (versão 2026.12.15b — a Visão geral do lote: o layout (o
painel "Já cortado" deixava a coluna aberta e tudo o que vinha depois dele caía na coluna estreita do rótulo e sumia no papel); no topo,
"Próximo corte — para casar as peças" (casadas, quem está à frente, o AGORA do tecido e dos perfis na ordem do papel com "casa N",
esperando o par); depois das rodadas, "Previsão de conclusão — rodada a rodada" (dias úteis; parte pronta; entrega prometida: no prazo /
atrasa N dias úteis; o feito com a data real). Sem migration; não muda preço, consumo, plano emitido, barras nem etiquetas; **não precisa
reemitir**). Cumulativo sobre a 2026.12.15a (em produção desde 15/12/2026 14:26) — depois do `git pull` o `aplicar-rodadas-so-o-que-falta.sh`
aborta e aponta este. **Para a previsão sair com datas:** cada setor precisa de ritmo — a capacidade (peças por dia útil) em PCP →
Planejamento de carga; sem ela, vale a mediana da bipagem dos últimos 10 dias úteis do setor (a baixa do "Já cortado" não conta); o
script lista o ritmo de cada setor. Depois do deploy: Ctrl+F5 no PCP e abrir a Visão geral do lote.

**Em produção desde 15/12/2026 14:26: `aplicar-rodadas-so-o-que-falta.sh`** (versão 2026.12.15a — as rodadas só do que falta cortar: a rodada sem
nada a cortar sai e as outras são numeradas 1, 2, 3… sem buraco, o mesmo número no Corte do tecido, no Corte dos perfis, na Separação,
na Visão geral, na Montagem e nas etiquetas; o já cortado fica fora das rodadas — some com "só o que falta" e, sem a caixa, vai num
bloco JÁ CORTADO no fim; nos perfis casados, cada rodada fecha as suas barras — a peça tem todos os perfis na rodada do tecido dela, na
ordem do corte do tecido; as barras já cortadas à parte com o nº do papel. Sem migration; não muda preço, consumo de tecido nem o tecido
emitido). Cumulativo sobre a 2026.12.14d (em produção desde 14/12/2026 21:20) — depois do `git pull` o `aplicar-ficha-de-instalacao-cliente.sh`
aborta e aponta este. **O plano já emitido não muda sozinho:** Lote de produção do pedido → Visão geral → "Conferir com o plano de agora" (diz "A
NUMERAÇÃO DAS RODADAS mudou…") → "Replanejar só os perfis (o tecido fica como está)" → motivo → "Reemitir como versão N" → reimprimir
"1 Corte do tecido" e "2 Corte dos perfis" com "imprimir só o que falta" marcada (e as etiquetas do Corte Perfil que faltam).

**Em produção desde 14/12/2026 21:20 (4ª entrega): `aplicar-ficha-de-instalacao-cliente.sh`** (versão 2026.12.14d — o cliente e o endereço da
instalação na ficha: no 4 · Entrega e instalação, logo depois do cabeçalho, o quadro "CLIENTE E ENDEREÇO DA INSTALAÇÃO" — nome,
CPF/CNPJ, telefones, e-mail, contato no local, o endereço da instalação (informado no pedido ou do cadastro do cliente), o
empreendimento e a unidade, o consultor, a entrega e as observações do pedido —, lido do Comercial na hora, nada gravado. Sem
migration; não muda preço; Comercial sem deploy). **Cumulativo: leva a 2026.12.14c abaixo** — depois do `git pull` o
`aplicar-ficha-de-instalacao.sh` aborta e aponta este. A conferência do script diz se o `server/.env` tem `COMERCIAL_API_BASE` e
`COMERCIAL_SERVICE_KEY` (sem mostrar valores) e se o Comercial responde (só aviso). Para imprimir: Lote de produção do pedido →
aba "4 Entrega e instalação" → "Imprimir este documento" (A4, retrato).

**Em produção desde 14/12/2026 20:47 (3ª entrega): `aplicar-ficha-de-instalacao.sh`** (versão 2026.12.14c — a ficha de instalação para
imprimir: no Lote de produção → 4 · Entrega e instalação, acima de cada grupo de peças, a linha com tudo o que a venda preencheu e
a observação da peça; campo vazio ou zero não sai; o cômodo nunca dividido entre folhas. Sem migration; não muda preço; o plano
emitido não precisa ser reemitido). **Cumulativo sobre a 2026.12.14b** — depois do `git pull` o `aplicar-etiquetas-so-o-que-falta.sh`
aborta e aponta este. Para imprimir: Lote de produção do pedido → aba "4 Entrega e instalação" (a parte no seletor do topo) →
"Imprimir este documento" (A4, retrato).

**Em produção desde 14/12/2026 20:25 (commit 7878c82): `aplicar-etiquetas-so-o-que-falta.sh`** (versão 2026.12.14b — etiquetas só das peças que
ainda não foram baixadas: aba Etiquetas → "Imprimir só uma parte" → caixa "só as peças que ainda não foram baixadas neste setor";
em cada setor fica de fora a peça com a etapa concluída nele — a baixa do corte do lote ou a bipagem do fim. Sem migration; não
muda preço). **Cumulativo sobre a 2026.12.14a** — depois do `git pull` o `aplicar-corte-na-ordem-do-tecido.sh` aborta e aponta
este. O script mostra (só leitura) quantas peças já foram baixadas por setor nos PED-2026/0025 e 0026.

**Em produção desde 14/12/2026 17:03 (commit 104d53d): `aplicar-corte-na-ordem-do-tecido.sh`** (versão 2026.12.14a — o corte na ordem do tecido e imprimir
só o que falta: o Corte do tecido e o Corte dos perfis saem só com o que falta cortar e, nos Parâmetros, "A ordem das peças nos
perfis casados" = "Na ordem EXATA do Corte do tecido"; leva junto a sobra mínima e a perda tolerável por perfil e o replanejar
depois do já cortado; tabela `pcp_tecido_descontado` no boot). **Cumulativo sobre a 2026.12.12b**, `aplicar-perfis-casados-revisao.sh`,
em produção desde 12/12/2026 18:59 — depois do `git pull` ele aborta e aponta este. O próprio script mostra (só leitura) o plano em
vigor e a baixa gravada do PED-2026/0025 e diz os passos para imprimir o que falta; detalhe no `CLAUDE.md` § Estado (14/12/2026).
As entregas de 07/12 a 12/12 (12a e 12b) estão em produção (linhas em `REGISTRO-DEPLOYS.md`).

Pendente (histórico): `e981f14 fix(auth)` (só na branch de federação), a revisão de 16/11/2026
(`SESSION_SECRET` obrigatória — **confira que o `server/.env` tem a chave antes de reiniciar**) e a
**lista de materiais como a venda** (25/11/2026 — `aplicar-lista-como-a-venda.sh`; exige o Núcleo
v14.97 e o Comercial v2.140.1 ANTES — as duas últimas entraram em 26/11/2026 17:48) e o **plano de corte
do tecido na Ficha + ambiente da peça** (26/11/2026 — `aplicar-plano-de-corte-do-tecido.sh`; exige o
Núcleo v14.98 ANTES) — em produção desde 26/11/2026 19:06 — e **o cômodo é o Ambiente escrito
na peça + plano de corte rolo a rolo** (27/11/2026 — `aplicar-comodo-da-peca.sh`; exige o Núcleo v14.100 ANTES) —
em produção desde 27/11/2026 12:49 — e a **produção por etapas** (27/11/2026 — `aplicar-producao-por-etapas.sh`;
exige o Núcleo v14.101 ANTES) — em produção desde 27/11/2026 19:14 — e a **Necessidade sem o tubo em dobro**
(27/11/2026 — `aplicar-necessidade-sem-tubo-dobrado.sh`) — em produção desde 28/11/2026 03:53 — e o
**lote de produção** (29–30/11/2026 — `aplicar-lote-de-producao.sh`; exige o Núcleo v14.104 ANTES — cumulativo, leva a
v14.103) — em produção desde 30/11/2026 03:38.

E a **montagem liberada pelo corte com o cadastro real de setores** + o caminho das linhas sem Estrutura (30/11/2026 —
`aplicar-corte-libera-montagem.sh`; cumulativo: cobre o lote de produção; sem migration) — em produção desde 30/11/2026
12:53. Depois do `git pull` o `aplicar-lote-de-producao.sh` aborta nas guardas (procura a versão `2026.11.29c`): não é
para rodar.

E o **esquadro da largura do rolo e as margens no Corte do tecido** (30/11/2026 — `aplicar-esquadro-da-largura.sh`;
exigiu o Núcleo v14.105 antes; cumulativo: cobre a montagem liberada pelo corte e o lote) — em produção desde 30/11/2026
19:14.

**Pendente de deploy:** **rolos do estoque escolhidos à mão para qualquer peça** (10/12/2026 — `aplicar-divisao-livre.sh`; versão `2026.12.10a`; cumulativo: leva a 5ª entrega de 09/12 abaixo, se ainda não aplicada; sem migration; não muda preço). No Corte do tecido, o quadro **ROLOS DO ESTOQUE** abre o editor do tecido inteiro: qualquer peça em qualquer rolo do estoque do mesmo tecido (qualquer largura) e a coluna Automático; rolos não iguais, de outra largura ou sem espaço só AVISAM (o `PUT /api/pcp/tecido/divisao` deixa de recusar com 422 e devolve `avisos`). Depois do `git pull` o `aplicar-perfis-resumo-rodada.sh` aborta na guarda e aponta este.

E, dentro dele: **corte dos perfis: a quebra de página entre um perfil e outro + resumo por rodada e por perfil** (09/12/2026, 5ª entrega — `aplicar-perfis-resumo-rodada.sh`; versão `2026.12.09e`): só a página do lote; nada a reemitir. Cumulativo sobre o **corte dos perfis: os cortes da mesma peça na mesma sequência em todos os perfis** (09/12/2026, 4ª entrega — `aplicar-perfis-mesma-sequencia.sh`; versão `2026.12.09d`; **em produção desde 09/12/2026 16:17**, commit `92ddb93` — depois do `git pull` o script dela aborta na guarda de versão e aponta este): o perfil-guia (o escolhido em Parâmetros → Cortes — o deploy grava «Bandô Vision» uma vez —; sem escolha, o que custa menos barras a mais) fica com o melhor encaixe e os outros seguem a ordem das peças dele, rodada por rodada; custa algumas barras a mais (o Corte dos perfis diz quantas); depois do deploy, reemitir o PED-2026/0025. Cumulativo sobre as **etiquetas: filtro por rodada do corte dos perfis** (09/12/2026, 3ª entrega — `aplicar-etiquetas-rodada.sh`; versão `2026.12.09c`; **em produção desde 09/12/2026 13:56**, commit `b2e2db3` — depois do `git pull` o script dela aborta na guarda de versão e aponta este). **Em produção desde 09/12/2026 13:33:** **achar e trocar a Estrutura errada de um item** (09/12/2026, 2ª entrega — `aplicar-estrutura-da-venda.sh`; versão `2026.12.09b`): a Visão geral do lote lista os itens e as peças cuja Estrutura escolhida não é a da venda, com o botão "Usar a da venda"; a busca da Fila acha o item pelo código da etiqueta ("PP89-1"); `index.html?item=` abre o item. Cumulativo sobre os materiais das estruturas; depois do `git pull` o `aplicar-materiais-estruturas.sh` aborta na guarda de versão e aponta este.

Em **produção desde 09/12/2026 12:51**: os **materiais das estruturas** (09/12/2026 — `aplicar-materiais-estruturas.sh`; versão `2026.12.09a`, com as correções da revisão adversarial de 09/12): renomear
corte/componente em todas as Estruturas, sugestões de nomes parecidos (Juntar / Não são a mesma peça), prévia com ATENÇÃO quando a
barra passa a ser a de outro corte, histórico com Desfazer (tabela `pcp_estrutura_mudancas` no boot); "sai de" no Corte dos perfis
e na Separação; correções da etiqueta dos rolos. Cumulativo sobre a etiqueta dos rolos (já em produção); depois do `git pull` o
`aplicar-etiqueta-rolo.sh` aborta na guarda e aponta este. Depois do deploy: Estrutura do Produto → Materiais das estruturas →
"Juntar…" nos nomes parecidos do sheer (leia a prévia), confira os cortes com "sai de outra barra" e reemita o PED-2026/0025.

**Em produção desde 08/12/2026 21:17:** a **etiqueta dos rolos de tecido** (08/12/2026 — `aplicar-etiqueta-rolo.sh`, commit `2df4eb2`; versão `2026.12.08f`, com as correções da revisão;
colunas `pcp_tecido_rolos.etiqueta_vezes`/`etiqueta_em` no boot). **Cumulativo:** leva o **custo real da matéria-prima**
(`aplicar-custo-real.sh`, `2026.12.08d`; tabela `pcp_custo_real` no boot) e o **corte do sheer (altura + folga do tubo) × 2**
(`aplicar-corte-sheer-folga.sh`, `2026.12.08c`), que exige o **Núcleo v14.107 ANTES** (`aplicar-v14-107-corte-sheer-folga.sh`;
o script sonda e aborta sem ele). Depois do `git pull` os dois scripts anteriores abortam nas guardas e apontam este. Depois do
deploy: Estoque de tecido → "🏷 Etiquetas dos rolos" → os ainda sem etiqueta (imprima UMA primeiro e confira na Argox); o plano do
PED-2026/0025, se já emitido, precisa de "Conferir com o plano de agora" → "Reemitir" (o corte do sheer).

**Em produção desde 08/12/2026 16:09:** as **etiquetas por seleção** (imprimir só uma parte) com o **QR em cima do código de
barras e a separação das informações** (`aplicar-etiquetas-por-selecao.sh`, commit `a4f5262`, cumulativo com
`aplicar-etiquetas-qr-e-separacao.sh`, que não chegou a rodar sozinho).

**Em produção desde 08/12/2026 03:48:** as **etiquetas com mais campos, o desenho do modelo e o editor com prévia** (07/12/2026, 3ª
entrega — `aplicar-etiquetas-desenho.sh`, commit `2728cc7`; versão `2026.12.07c`; cumulativo: leva junto a **conferência dos cortes sem o
alarme falso do rolete** — 2ª entrega, `2026.12.07b`, que não chegou a ser aplicada — e o estoque de tecido, que entrou em
07/12 14:10; sem migration manual — a coluna `pcp_etiqueta_modelos.layout` nasce no boot). Depois do `git pull` o
`aplicar-conferencia-dos-cortes.sh` e o `aplicar-estoque-de-tecido.sh` abortam nas guardas (procuram as versões
`2026.12.07b`/`2026.12.07a`) e apontam o script atual. Depois do deploy: o modelo de etiqueta em uso sai igual (agora com o
lado do comando); os campos novos e o código embaixo entram pelo editor — Etiquetas → Modelos de etiqueta → Duplicar.
⚠ **Entra junto** o `e981f14 fix(auth)` (estava só na branch de federação desde 20/08/2026): o login deixa de diferenciar
maiúsculas/minúsculas no usuário; bloqueio = 5 erros por usuário e 15 por endereço; o login certo limpa os dois contadores.
Sem variável nova. Sem `TRUST_PROXY=1` no `server/.env`, atrás do Nginx todos vêm de 127.0.0.1 e 15 senhas erradas de
qualquer pessoa travam o login de todos por 15 min — o script avisa na conferência.

Entrega anterior (em produção desde 01/12/2026 16:42): a **data de entrega vinda do Comercial, alterada pelo PCP com justificativa** (30/11/2026 —
`aplicar-data-de-entrega.sh`; exige o **Comercial v2.146.0 ANTES** — `aplicar-v2.146.0.sh`; cumulativo: cobre o
esquadro, a montagem liberada pelo corte e o lote; sem migration — a coluna nasce no boot). Depois do `git pull` o
`aplicar-esquadro-da-largura.sh` aborta nas guardas (procura a versão `2026.11.30b`) e aponta o script atual: não é
para rodar.

## Arquivos

| Arquivo | Para quê |
|---|---|
| `install.sh` | Primeira instalação no servidor (pergunta admin/senhas, cria role+banco, `npm ci`, `install-app`, PM2). Idempotente. Imprime o único passo manual (include no Nginx). |
| `ecosystem.config.js` | Definição do processo PM2 (`cwd` = `server/`, `NODE_ENV=production`, envs do `server/.env`). |
| `aplicar-esquadro-da-largura.sh` | Deploy do esquadro da largura do rolo e das margens no Corte do tecido (30/11/2026 — tiras laterais no desenho do rolo, largura útil no cabeçalho, faixa "sem esquadro" marcada, quadro MARGENS DESTE PLANO com onde e quando de cada margem; a Ficha de Produção com a largura útil, o "corte + margem" das faixas e a linha das margens; cartão das margens nos Parâmetros). **Cumulativo**: cobre a montagem liberada pelo corte e o lote (guardas, sondas do Núcleo v14.105/v14.104/v14.103, conferência do boot, emissão de implantação — idempotentes): guardas (132), `node --check`, `npm run check`, os testes sem banco (132), restart, `/healthz` com a versão `2026.11.30b`, páginas no ar e a conferência. Ensaiado inteiro no servidor simulado (ordem certa, Fábrica antes do Núcleo → aborta na sonda, `PULAR_SONDAS=1`, reexecução, o script anterior por engano → aborta na guarda). |
| `aplicar-divisao-livre.sh` | Deploy dos ROLOS DO ESTOQUE ESCOLHIDOS À MÃO PARA QUALQUER PEÇA no Corte do tecido (10/12/2026 — versão `2026.12.10a`; cumulativo sobre `aplicar-perfis-resumo-rodada.sh`; sem migration; não muda preço) |
| `aplicar-perfis-resumo-rodada.sh` | (superado pelo `aplicar-divisao-livre.sh` — depois do `git pull` aborta na guarda de versão e aponta o atual) Deploy da QUEBRA DE PÁGINA ENTRE UM PERFIL E OUTRO + RESUMO POR RODADA E POR PERFIL no Corte dos perfis (09/12/2026, 5ª entrega — só a página do lote; versão `2026.12.09e`). **Cumulativo** (perfis na mesma sequência e o que eles cobrem): 364 guardas (`checar-guardas.py`: 0 falha), `npm test` (246), as sondas do Núcleo, restart, versão no `/healthz` e registro. |
| `aplicar-perfis-mesma-sequencia.sh` | (aplicado em 09/12/2026 16:17; superado pelo `aplicar-perfis-resumo-rodada.sh` — depois do `git pull` aborta na guarda de versão e aponta o atual) Deploy da MESMA SEQUÊNCIA DE PEÇAS EM TODOS OS PERFIS (09/12/2026, 4ª entrega — o perfil-guia dá a ordem das peças e os outros perfis a seguem, rodada por rodada; Parâmetros → Cortes; `sequencia_dos_perfis` no lote; versão `2026.12.09d`). **Cumulativo** (etiquetas por rodada e o que elas cobrem): 351 guardas, `npm test` (246), as sondas do Núcleo, restart, versão no `/healthz`, conferência com a guia e o custo em barras, e registro. |
| `aplicar-etiquetas-rodada.sh` | (não aplicado; superado pelo `aplicar-perfis-mesma-sequencia.sh` — depois do `git pull` aborta na guarda de versão e aponta o atual) Deploy do FILTRO POR RODADA DO CORTE DOS PERFIS nas etiquetas (09/12/2026, 3ª entrega — no "Imprimir só uma parte", a rodada ao lado do rolo do tecido; `GET /etiquetas/dados` → `rodada_perfis`; versão `2026.12.09c`). **Cumulativo** (estrutura da venda e o que ela cobre): 337 guardas, `npm test` (243), as sondas do Núcleo, restart, versão no `/healthz` e registro. |
| `aplicar-estrutura-da-venda.sh` | (em produção desde 09/12/2026 13:33; superado pelo `aplicar-etiquetas-rodada.sh` — depois do `git pull` aborta na guarda de versão e aponta o atual) Deploy de ACHAR E TROCAR A ESTRUTURA ERRADA DE UM ITEM (09/12/2026, 2ª entrega — quadro na Visão geral do lote com os itens e as peças cuja Estrutura não é a da venda e o botão "Usar a da venda" — `PUT /api/pcp/pedido/producao/estrutura-da-venda`; busca da Fila pelo código da etiqueta; `index.html?item=`; versão `2026.12.09b`). **Cumulativo** (materiais das estruturas e o que eles cobrem): 329 guardas, `npm test` (242), as sondas do Núcleo, restart, versão no `/healthz` e registro. |
| `aplicar-materiais-estruturas.sh` | Deploy dos MATERIAIS DAS ESTRUTURAS (em produção desde 09/12/2026 12:51; superado pelo `aplicar-estrutura-da-venda.sh` — depois do `git pull` aborta na guarda de versão e aponta o atual) (09/12/2026 — renomear corte/componente em todas as Estruturas, nomes parecidos, prévia com ATENÇÃO, histórico com Desfazer (`pcp_estrutura_mudancas`), "sai de" no Corte dos perfis e na Separação, correções da etiqueta dos rolos; versão `2026.12.09a`, com a revisão adversarial de 09/12). **Cumulativo** (etiqueta dos rolos e o que ela cobre): 320 guardas, `npm test` (242), as sondas do Núcleo, restart, versão no `/healthz`, a tabela nova conferida depois do boot, a fórmula do sheer conferida pelo TUBO de cada Estrutura, `conferir-lista-materiais.js --materiais` e registro. |
| `aplicar-etiqueta-rolo.sh` | Deploy da ETIQUETA DOS ROLOS DE TECIDO (em produção desde 08/12/2026 21:17; superado pelo `aplicar-materiais-estruturas.sh` — depois do `git pull` aborta na guarda de versão e aponta o atual) (08/12/2026 — código do rolo grande, Code 128 e QR, iguais, metros, tecido, lote; oferecida ao cadastrar; "sem etiqueta" na lista; campo Rolo para o leitor; `POST /api/pcp/tecido/rolos/etiquetas`; versão `2026.12.08f`). **Cumulativo** (custo real, corte do sheer e o que eles cobrem): 292 guardas, `node --check`, `npm run check`, `npm test` (225), as sondas do Núcleo (v14.107 aborta sem ele), restart, versão no `/healthz`, as colunas da etiqueta e a tabela do custo real conferidas depois do boot, páginas no ar (com `etiqueta-rolo.js`) e registro. |
| `aplicar-custo-real.sh` | Deploy do CUSTO REAL DA MATÉRIA-PRIMA (08/12/2026, só administrador; versão `2026.12.08d`; cumulativo com o corte do sheer). Superado pelo `aplicar-materiais-estruturas.sh`: depois do `git pull` aborta na guarda de versão e aponta o atual. |
| `aplicar-corte-sheer-folga.sh` | Deploy do CORTE DO SHEER (altura + folga do tubo) × 2 nas Estruturas do PCP (08/12/2026; versão `2026.12.08c`; exige o Núcleo v14.107). Superado pelo `aplicar-materiais-estruturas.sh`. |
| `aplicar-etiquetas-qr-e-separacao.sh` | Deploy do QR EM CIMA (ou embaixo) do código de barras e da SEPARAÇÃO DAS INFORMAÇÕES na etiqueta (08/12/2026 — opções do modelo no editor: QR ao lado / em cima / embaixo, contorno ou linha em cada informação; o "::" do rótulo; versão `2026.12.08a`; sem migration; cumulativo sobre `aplicar-etiquetas-desenho.sh`). |
| `aplicar-etiquetas-desenho.sh` | Deploy das ETIQUETAS — mais campos (o tubo no tipo, o item e a peça no pedido, o comando, o corte do tecido e os cortes de perfil do plano), o desenho do modelo (código embaixo dos campos, QR, barras, margem; opções por campo), o editor com prévia de peça real e a correção do lado do comando (07/12/2026, 3ª entrega). **Cumulativo** (conferência dos cortes, estoque de tecido e o que eles cobrem): 220 guardas, `node --check`, `npm run check`, `npm test` (180), as sondas do Núcleo v14.106, restart, versão `2026.12.07c` no `/healthz`, a coluna `pcp_etiqueta_modelos.layout` conferida depois do boot, páginas no ar, a lista dos modelos de etiqueta (desenho e setores em que valem) e registro. O modelo em uso não muda de desenho. |
| `aplicar-conferencia-dos-cortes.sh` | Deploy da CONFERÊNCIA DOS CORTES sem o alarme falso do rolete (07/12/2026, 2ª entrega — o par de medida igual vence o nome parecido; o aviso diz que os perfis saem pela Estrutura do PCP e o tecido pelo plano do Núcleo). **Cumulativo** (estoque de tecido e o que ele cobre): 198 guardas, `npm test` (163), as sondas do Núcleo v14.106, restart, versão `2026.12.07b` no `/healthz` e registro. Sem migration; nenhum corte, plano, preço ou consumo muda. |
| `aplicar-estoque-de-tecido.sh` | Deploy do ESTOQUE DE TECIDO + plano de corte por rolo físico (07/12/2026 — aba Estoque de tecido, o lote e a Ficha com o rolo de cada faixa, reserva dos rolos na emissão, divisão à mão). **Cumulativo** (data de entrega, esquadro, montagem liberada pelo corte, lote): 195 guardas, `npm run check`, `npm test` (159), **sonda do Núcleo v14.106** (`--sonda-rolos` — ABORTA sem ele; `PULAR_SONDAS=1` sobe assim mesmo) e as sondas anteriores, restart, versão `2026.12.07a` no `/healthz`, conferência das 3 tabelas e da sequência criadas no boot, páginas no ar e registro. |
| `aplicar-data-de-entrega.sh` | Deploy da DATA DE ENTREGA do Comercial (30/11/2026 — a liberação grava a data do pedido no Comercial; o Editar Pedido ganha "Alterar data de entrega" com justificativa, gravada no Comercial e depois nos itens; o pedido do Comercial não aceita mais a data livre; sincronização a cada `ENTREGA_SYNC_MS`). **Cumulativo**: cobre o esquadro, a montagem liberada pelo corte e o lote (guardas, sondas do Núcleo, conferência do boot, emissão de implantação — idempotentes) + a **sonda do Comercial v2.146.0** (aborta sem ele; `PULAR_SONDAS=1` sobe assim mesmo), a coluna `pcp_pedido_info.data_entrega` conferida depois do boot e o `/healthz` com a versão `2026.11.30c`. |
| `aplicar-corte-libera-montagem.sh` | Deploy da montagem liberada pelo corte com o cadastro real de setores (30/11/2026 — a peça conta como cortada pelo que tem para cortar; quadro do andamento só com os setores do pedido; caminho das linhas sem Estrutura com tela). **Cumulativo**: traz as guardas, as sondas do Núcleo (v14.104 e v14.103), a conferência do boot e a emissão de implantação do lote de produção, todas idempotentes: guardas (112), `node --check`, `npm run check`, os testes sem banco (129), restart, `/healthz` com a versão `2026.11.30a`, páginas no ar e a conferência (`--lote`: o que cada setor de corte corta, os roteiros e o caminho de cada linha). Ensaiado inteiro no servidor simulado. |
| `aplicar-lote-de-producao.sh` | Deploy do lote de produção (29/11/2026 — cortes pela Estrutura do PCP conferidos com o Núcleo, separação produção × instalação, rodadas por parte, plano emitido, planejado × consumido): guardas (95), `node --check`, `npm run check`, `npm test` (125), **sondas** do Núcleo v14.104 (`--sonda-margens`) e v14.103 (`conferir-lista-materiais.js --sonda-sem-trilho-plus`; aborta com a instrução, `PULAR_SONDAS=1` sobe assim mesmo), cópia de `pcp_produtos`/`pcp_pedido_info`/`pcp_config`, restart, health, **prova de que o processo no ar é o novo** (o `/healthz` passou a dizer a `versao`), confere o que o boot criou (3 colunas, 3 tabelas, 2 chaves e `pcp_etiqueta_log.detalhe`), mostra a correção única da altura do tecido sheer nas Estruturas (antes × agora), emite no modo compatível o plano dos pedidos que já tinham documento impresso (`bin/emitir-planos.js`), resumo do lote (`--lote` — inclui o documento que as etiquetas de cada setor seguem) e registra. Leva também a 2ª parte (margens de produção lidas do Núcleo, corte do tecido redesenhado, previsto × usado por pedido) e a 3ª (30/11/2026 — etiquetas na sequência do plano). Ensaiado nos quatro caminhos (Fábrica antes do Núcleo → aborta; Núcleo primeiro → OK; reexecução; `PULAR_SONDAS=1`). |
| `aplicar-necessidade-sem-tubo-dobrado.sh` | Deploy da correção da Necessidade de materiais (27/11/2026 — a métrica "Perfis / tubos" e o CSV não somam mais o tubo de enrolar duas vezes): guardas (3), `node --check`, `npm run check`, os testes sem banco, informa a versão do Núcleo (a v14.102 já tira o rolete dos tubos — não obrigatório), restart, health, sonda da lista de materiais, registra. |
| `aplicar-producao-por-etapas.sh` | Deploy da produção por etapas (27/11/2026 — corte do tecido, corte dos perfis e montagem em documentos separados, andamento por parte, compra em rolos, partes na integração): guardas (33), `node --check`, os cinco testes sem banco, **sonda** do Núcleo v14.101 (`conferir-lista-materiais.js --sonda-corte-sheer`; aborta com a instrução, `PULAR_SONDAS=1` sobe assim mesmo), cópia das duas tabelas que ganham coluna, restart, health, confere as colunas criadas no boot (a prova de que o processo no ar é o novo), a página no ar e as chaves novas da integração, resumo do maior pedido aberto, registra. |
| `aplicar-comodo-da-peca.sh` | Deploy do cômodo da peça + plano rolo a rolo (27/11/2026): guardas, `node --check`, os quatro testes sem banco, **sonda** do Núcleo v14.100 (`conferir-lista-materiais.js --sonda-comodo`; aborta com a instrução; `PULAR_SONDAS=1` sobe assim mesmo), `pm2 restart` (as duas colunas novas de `pcp_itens` nascem no boot — o script confere), `completar-ambiente.js --detalhe` (relê no Comercial as peças já na fila: o ambiente vira o cômodo escrito na peça onde estava vazio ou era o nome do bloco), conferência e registro. |
| `aplicar-plano-de-corte-do-tecido.sh` | Deploy do plano de corte do tecido + ambiente da peça (26/11/2026): guardas, `node --check`, os quatro testes sem banco, **sonda** do Núcleo v14.98 (`conferir-lista-materiais.js --sonda-plano`; aborta com a instrução; `PULAR_SONDAS=1` sobe assim mesmo), `pm2 restart`, health, `completar-ambiente.js` (preenche o ambiente das peças já na fila), conferência e registro. |
| `aplicar-lista-como-a-venda.sh` | Deploy da lista de materiais como a venda (25/11/2026): guardas, `node --check`, os dois testes sem banco, **sonda** do Núcleo v14.97 e do Comercial v2.140.1 (aborta com a instrução; `PULAR_SONDAS=1` sobe assim mesmo), `pm2 restart`, health, `bin/completar-spec-nucleo.js` (completa as peças já na fila), conferência e registro. Sem migration. |
| `lib-estado.sh` | Preâmbulo dos scripts novos (cópia da biblioteca de Agenda/Núcleo/Compras/Financeiro): `estado_antes` diz se o deploy já foi aplicado, grava a saída em `deploy/logs/<script>-<data>.log` (fora do git) e, se o script abortar, anexa uma linha **FALHOU/INTERROMPIDO** ao registro (commit + push); `registrar_deploy` grava a linha de sucesso. |
| `checar-guardas.py` | `python3 deploy/checar-guardas.py . deploy/<script>` — confere cada `grep -q`/`[ -f ]` do script contra o checkout (guarda com string errada bloqueia o deploy à toa). |
| `aplicar-planejamento-p3.sh` | Deploy do P3 (cobre P0–P2): confere o commit (grep nos arquivos), `node --check`, roda o teste do sequenciador, avisa se `COMPRAS_SERVICE_KEY` falta ou o Compras não tem a migration 013, `pm2 restart`, health, conferência no banco, linha no REGISTRO + commit + push. |
| `aplicar-planejamento-p0.sh` / `p1.sh` / `p2.sh` | Mesma mecânica para cada fase (já cobertas pelo p3; ficam para rollback/histórico). |
| `aplicar-plano-corte-nucleo.sh` | Deploy do plano de corte via Núcleo (03/08/2026). |
| `REGISTRO-DEPLOYS.md` | **Append-only**: cada deploy anexa `- AAAA-MM-DD HH:MM \| commit <hash> \| <processos> \| <o que subiu> \| <resultado>` e dá push no próprio servidor. Qualquer conversa confere aqui antes de assumir estado. |
| `diag-servidor.sh` | Raio-X **read-only** do servidor compartilhado (PM2, portas, bancos/donos, Nginx, `/var/www`, health, disco). `sudo bash deploy/diag-servidor.sh 2>&1 \| tee /tmp/estado-servidor-$(date +%F).txt`. Morava em `docs/` até 16/11/2026. |

## Como publicar uma entrega

1. Confira a **ordem com os vizinhos** (regra "provedor antes do consumidor" do
   `docs/PROTOCOLO-FEDERACAO.md`): o Núcleo e o Compras sobem ANTES da Fábrica quando ela
   depende de rota/versão deles; a Logística/Agenda depois. Para o planejamento P0–P6 o bloco
   único está em `docs/ROTEIRO-DEPLOY-PLANEJAMENTO.md`.
2. No servidor:
   ```bash
   cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
     && bash deploy/aplicar-<entrega>.sh
   ```
   O script aborta com a instrução certa se o commit não está no checkout, se uma env falta ou
   se o vizinho não tem a versão esperada; rodar de novo é seguro.
3. Se o script não cobrir (mudança só de frontend/docs): `git pull --ff-only …`,
   `pm2 restart fabrica-server` (se não pegar: `pm2 delete fabrica-server && pm2 start
   deploy/ecosystem.config.js --only fabrica-server && pm2 save`), `curl -s
   http://127.0.0.1:3020/healthz`, e anexe a linha ao `REGISTRO-DEPLOYS.md` + push.
4. **Migrations** rodam no boot (`server/src/db.js migrate()`, idempotentes, sem tabela de
   versão) — não há passo separado; faça `pg_dump` antes se a entrega cria/alter tabela:
   `pg_dump -U fabrica_user -h 127.0.0.1 fabrica_db | gzip > /tmp/fabrica_$(date +%F).sql.gz`.
5. Depois do deploy, **cadastros** que o código não faz sozinho: capacidade por setor, roteiros
   nas estruturas, estruturas por SKU novo (`romanatetomot`, `fixa_*`), de-para no Compras.

## Como escrever o script da próxima entrega

Copie `aplicar-lista-como-a-venda.sh` (o padrão desde 25/11/2026: `source deploy/lib-estado.sh`,
`estado_antes`, guardas, testes, **sonda do provedor**, restart, health, conferência,
`registrar_deploy`) e valide as guardas com `checar-guardas.py`. Ensaiar inteiro num `/var/www`
simulado antes de publicar (cenários: provedor anterior → aborta; `PULAR_SONDAS=1`; caminho feliz;
checkout sem o commit). O modelo antigo, sem a biblioteca, é o `aplicar-planejamento-p3.sh`: `set -euo pipefail`, `cd /var/www/fabrica`, guardas com
`grep -q` nos arquivos que a entrega trouxe (abortam com "rode git pull antes"), `node --check`
nos JS tocados, `node server/test/carga.test.mjs`, avisos de env/vizinho, `pm2 restart`, `sleep`,
`curl -sf …/healthz`, conferência no banco, linha no REGISTRO com `git rev-parse --short HEAD`,
commit e push na branch de produção. Tudo em PT-BR, idempotente, sem placeholder para editar.
