# CLAUDE.md — Fábrica / PCP (Persianas Paraná)

> ## ⚠️ Antes de mexer em INTEGRAÇÃO — leia `docs/PROTOCOLO-FEDERACAO.md` (24/09/2026)
> Este módulo é um dos 8 da federação (Logística · Comercial/Agenda · Fábrica · RH · Financeiro ·
> Compras · Fiscal · Núcleo de Produtos). O protocolo traz o mapa de portas/branches/deploy, a
> **matriz de quem chama quem** (rotas, envs dos dois lados, comportamento sem o vizinho), as regras
> e o **checklist obrigatório** para mudar rota, campo, status, chave, env, porta, Nginx/hub ou ordem
> de deploy — e deve ser **atualizado nos 8 repositórios** no mesmo conjunto de commits.
> **Branch de produção deste repo:** `claude/unified-server-status-7633oz`; `main` está em 09/06/2026 — NÃO é referência.


> **LEIA PRIMEIRO.** Contexto para trabalhar neste repositório sem quebrar nada nem
> divergir das outras conversas da federação ERP.

## O que é
Sistema da **Fábrica**: PCP (fila de produção, bipagem por setor, gavetas), Qualidade,
Expedição, **etiquetas** (Argox iX4-250), **Ordem de Corte** (motor de cálculo + plano
de barras) e **Ficha de Produção**. É o consumidor de produção do **Pedido do Comercial**
(Agenda) — Fase 3 da federação. Cliente real em produção.

## ⚠️ Branch e produção (incidente 16/07/2026 — LEIA)
- Branch de trabalho de TODAS as conversas: **`claude/unified-server-status-7633oz`**.
- **Produção (`/var/www/fabrica`) é um checkout git DESSA branch.** Nunca dar checkout
  de outra branch no servidor: fazer isso derrubou login/abas (versão antiga no ar).
  Deploy = `git pull --ff-only origin claude/unified-server-status-7633oz && pm2 restart fabrica-server`.
- Health check: `curl -s http://127.0.0.1:3020/healthz` (não é `/api/health`).
- Coordenação entre conversas: docs no repo `compras` (`PLANO-INTEGRACAO-ERP.md`,
  `MAPA-DO-SERVIDOR.md`, `HANDOFF-CONTINUIDADE.md`, `DIRETRIZES-REVISAO-ERP.md`).

## Estado atual (16/12/2026)
- **Pendente de deploy (16/12/2026, 2ª entrega): A BAIXA DA INSTALAÇÃO — a próxima impressão do documento 4 só com as peças novas** —
  `deploy/aplicar-baixa-instalacao.sh` (versão `2026.12.16b`; cumulativo sobre a 16a; colunas `pcp_pecas.instalada_em`/`instalada_por`
  no boot; não muda preço, plano, etapas nem etiquetas). Pedido do cliente (16/12): *"uma espécie de baixa do que já foi instalado para
  imprimir as próximas somente as novas peças montadas"*. `instalacao.js`: `PUT /api/pcp/pedido/producao/instalacao {pedido, pecas,
  instalada}` (marca ou volta; repetir não muda; 422 peça de outro pedido) e, no lote (ao vivo, depois do plano — fora do retrato), cada
  peça com `instalada`, `instalada_em`, `instalada_por` e `montada` (etapa concluída num setor "montag…", ou embalada). Documento 4: em
  "Peças", **todas | só as já montadas | só as já embaladas** (a caixa da 16a virou essa escolha; `localStorage` `pcp.entrega.pecas`, a
  marca antiga vale) + **"deixar de fora as já instaladas"** (padrão marcado; `pcp.entrega.semInstaladas`); a coluna Instalada ganha a
  marcação na tela (no papel: a data da baixa, ou a caixa vazia), o botão da parte dá a baixa das peças da lista e o topo tem "desfazer a
  última baixa da instalação". ⚠ É só a marca: não avisa o Comercial nem a Logística (a agenda e a baixa da entrega seguem lá).
- **Em produção desde 16/12/2026 20:34 (commit 17aa328; a 1ª tentativa, às 20:30, parou numa guarda do próprio script — `${…}` entre
  aspas duplas; o `checar-guardas.py` passou a acusar): ENTREGA E INSTALAÇÃO SÓ COM AS PEÇAS JÁ EMBALADAS** — `deploy/aplicar-entrega-so-embaladas.sh`
  (versão `2026.12.16a`; cumulativo sobre a 15c abaixo, que vai junto, e a 15b; só a página e o manual; sem migration; não muda preço,
  plano nem etiquetas). Pedido do cliente (16/12): *"imprimir somente as peças já embaladas para entregar aos técnicos e eles não se
  confundirem"*. No documento 4 (`producao.js docEntrega`), a caixa **"imprimir só as peças já embaladas"** (`#cx-so-emb`, lembrada
  no `localStorage` `pcp.entrega.soEmbaladas`): o romaneio leva só a peça `embalada` ou `guardada`; a parte sem nenhuma fica fora e a
  nota IMPRESSA diz quais; na parte que sai incompleta o material de instalação é o das peças da lista (`instDasPecas`: o kit de cada
  Estrutura × as peças dela — a peça com Estrutura casa pelo nome dela, a sem Estrutura pelo produto do Núcleo; o que varia com a
  medida sai em faixa "de … a …"), porque a separação por peça (`separar`) não vai na resposta do lote. Provado no navegador com um
  lote de teste (9: todas × só as embaladas, a nota, a parte fora, "9 de 18", o material pelas peças, a escolha lembrada, a caixa fora
  do papel, 0 erros de JS). ⚠ Para quem for mexer: duas Estruturas com o MESMO nome no pedido somariam o kit uma da outra (raro).
- **Pendente de deploy (15/12/2026, 3ª entrega) — vai no script da 16a: A BAIXA À MÃO SÓ ATÉ A MONTAGEM, dentro da baixa da embalagem do lote** —
  `deploy/aplicar-baixa-montagem.sh` (versão `2026.12.15c`; cumulativo sobre a 15b — o script dela aborta depois do `git pull` e aponta
  este; sem migration; não muda preço, plano, consumo nem etiquetas). Pedido do cliente (15/12): *"dentro da baixa de embalagem no lote
  de produção, eu precisava que tivesse a baixa por montagem também"*. No diálogo (por parte e por etiqueta), "Dar baixa até: a
  Embalagem | a Montagem": `POST …/baixa-embalagem {ate: 'montagem'}` fecha só as etapas do caminho até a Montagem
  (`caminho-producao.js setorDaMontagem`: o 1º setor que não é de corte com "montag" no nome, antes da Embalagem) — os cortes que
  faltam e ela —, a peça NÃO é embalada, o status do item vai ao da Montagem; pulada a peça já montada (`ja_montada`), já embalada
  ou cujo caminho não tem a Montagem (`sem_montagem`, a célula); `pcp_baixas_manuais.tipo = 'montagem'` (a mesma lista, com o
  Desfazer — que não mexe na peça que seguiu adiante: embalada ou com etapa num setor depois da Montagem, `detalhe.depois`).
  `npm test` 397; provado no banco de teste (simular, gravar, repetir, a embalagem depois, desfazer os dois, `ate` inválido).
- **Em produção desde 15/12/2026 17:59 (commit 217ca1e; 2ª entrega): A VISÃO GERAL DO LOTE — O PRÓXIMO CORTE PARA CASAR AS PEÇAS, A PREVISÃO RODADA A
  RODADA E O LAYOUT; 2ª PARTE: O QUE FALTA, A BAIXA DA EMBALAGEM À MÃO (POR PARTE E POR ETIQUETA) E O AVISO DO ROTEIRO** —
  `deploy/aplicar-proximo-corte-e-previsao.sh` (versão `2026.12.15b`; cumulativo sobre a 15a — o script dela aborta depois do `git pull`
  e aponta este; tabela nova `pcp_baixas_manuais` no boot; não muda preço, consumo, plano emitido, barras nem etiquetas; não precisa
  reemitir). Para a previsão sair com datas: capacidade de cada setor em PCP → Planejamento de carga (ou a bipagem dos últimos 10 dias
  úteis). Depois do deploy (cadastro, do cliente): o ROTEIRO das Estruturas que a conferência lista (a bipagem não segue até a
  Embalagem) e o status do setor Embalagem como final. Seção "Estado (15/12/2026, 2ª entrega)" abaixo.
- **Em produção desde 15/12/2026 14:26 (commit cb62c83): AS RODADAS SÓ DO QUE FALTA CORTAR + CADA RODADA FECHA AS SUAS BARRAS** —
  `deploy/aplicar-rodadas-so-o-que-falta.sh` (versão `2026.12.15a`; cumulativo sobre a 14d; sem migration; não muda preço, consumo de
  tecido nem o tecido emitido). O plano já emitido não muda sozinho: Lote de produção → "Conferir com o plano de agora" → "Replanejar
  só os perfis" → Reemitir → reimprimir o Corte do tecido E o Corte dos perfis ("só o que falta"). Seção "Estado (15/12/2026)" abaixo.
- **Em produção desde 14/12/2026 21:20 (commit a210b79; 4ª entrega): FICHA DE INSTALAÇÃO COM O CLIENTE E O ENDEREÇO DA INSTALAÇÃO** —
  `deploy/aplicar-ficha-de-instalacao-cliente.sh` (versão `2026.12.14d`; cumulativo sobre a 14c; sem migration; não muda preço;
  nenhum outro módulo muda).
  Seção "Estado (14/12/2026)" abaixo, último item.
- **Em produção desde 14/12/2026 20:47 (commit a0ca811; 3ª entrega): FICHA DE INSTALAÇÃO PARA
  IMPRIMIR — a especificação completa de cada peça no 4 · Entrega e instalação** — `deploy/aplicar-ficha-de-instalacao.sh` (versão
  `2026.12.14c`; cumulativo sobre a 14b; sem migration; não muda preço). Seção "Estado (14/12/2026)" abaixo.
- **Em produção desde 14/12/2026 20:25 (commit 7878c82): ETIQUETAS SÓ DAS PEÇAS QUE AINDA NÃO FORAM BAIXADAS** —
  `deploy/aplicar-etiquetas-so-o-que-falta.sh` (versão `2026.12.14b`; sem migration; não muda preço). Seção "Estado (14/12/2026)".
- **Em produção desde 14/12/2026 17:03 (commit 104d53d): O CORTE NA ORDEM DO TECIDO + IMPRIMIR SÓ O QUE FALTA** —
  `deploy/aplicar-corte-na-ordem-do-tecido.sh` (versão `2026.12.14a`; tabela `pcp_tecido_descontado` no boot; não muda preço).
  Levou junto a sobra mínima e a perda tolerável POR PERFIL (a antiga "2026.12.12c") e o replanejar depois do já cortado
  (T1a/T1b). Seção "Estado (14/12/2026)" abaixo.
- **Novo (10/12/2026): RECARREGAR UM PEDIDO JÁ NA FILA** — `server/bin/recarregar-pedido.js --pedido PED-… [--aplicar]`
  (`src/recarregar-pedido.js`, teste `test/recarregar-pedido.test.mjs`): relê o pedido no Comercial e atualiza NO LUGAR os campos
  descritivos dos itens (ambiente/cômodo e grupo, atributos, observações, cor do perfil e acionamento quando vierem, a spec da
  venda) e do pedido (observações, vendedor, modalidade) — pareando pelo `comercial_item_id`; RECUSA (saída 2) se mudou medida,
  quantidade, produto, coleção ou cor do tecido (`--forcar` grava assim mesmo, sem recalcular a spec). Não mexe em peças,
  bipagens nem plano emitido: depois, Lote de produção → "Conferir com o plano de agora" → "Reemitir". Par do script do Comercial
  `backend/scripts/levar-orcamento-ao-pedido.js` (o duplicado de um orçamento levado ao pedido). Sem deploy: roda depois do
  `git pull` (o `routes/comercial.js` só passou a exportar `atributosDoItemComercial`, a mesma regra da liberação).
- **Em produção desde 12/12/2026 18:59 (commit add3038): REVISÃO DOS PERFIS CASADOS** — `deploy/aplicar-perfis-casados-revisao.sh` (versão
  `2026.12.12b`; cumulativo sobre a 12a abaixo — o script dela aborta depois do `git pull` e aponta este; sem migration; não muda
  preço nem o tecido emitido). A rodada do tecido já cortado, as barras já cortadas na sequência "pedido inteiro" (casado ou não) e
  o "só os perfis" com a ordem das partes mudada. Seção "Estado (12/12/2026)" → "Revisão (2026.12.12b)" abaixo.
- **Em produção desde 12/12/2026 12:01 (commit dccdcda): OS PERFIS CASADOS COM O TECIDO + BAIXA POR ROLO E POR BARRA + REPLANEJAR
  SÓ OS PERFIS** — `deploy/aplicar-perfis-casados.sh` (versão `2026.12.12a`; levou a baixa do corte abaixo; sem migration; não
  muda preço nem o tecido emitido). Seção "Estado (12/12/2026)" abaixo.
- **Em produção desde 12/12/2026 12:01, dentro do `aplicar-perfis-casados.sh` (11/12/2026, 2ª entrega): JÁ CORTADO — A BAIXA DO CORTE NO TECIDO E NOS PERFIS** — `deploy/aplicar-baixa-do-corte.sh`
  (versão `2026.12.11c`; cumulativo sobre os perfis sem retalho abaixo — o script deles aborta depois do `git pull` e aponta este;
  colunas `pcp_pedido_info.corte_feito` e `pcp_peca_etapas.inicio_manual/fim_manual` no boot; não muda preço). Seção "Estado
  (11/12/2026, 2ª entrega)" abaixo.
- **Em produção desde 11/12/2026 14:58 (commit efc6f7c): SOBRA MÍNIMA NOS PERFIS + A SEQUÊNCIA PELO PERFIL DE CIMA + TRAVA DO CORTE
  COMEÇADO + JÁ CORTADO (REPLANEJAR SÓ O QUE FALTA) + ORDEM PARA A SERRA** — `deploy/aplicar-perfis-sem-retalho.sh` (versão
  `2026.12.11b`; coluna `pcp_pedido_info.cortado` e a conversão única do `perfil_guia` no boot; não muda preço). Seção "Estado
  (11/12/2026)" abaixo.
- **Em produção desde 10/12/2026 21:28 (commit 8831403): CORTE DO TECIDO — OS ROLOS DO ESTOQUE ESCOLHIDOS À MÃO PARA QUALQUER PEÇA** —
  `deploy/aplicar-divisao-livre.sh` (versão `2026.12.10a`; levou junto a 5ª entrega abaixo; sem migration; não muda preço). Seção "Estado (10/12/2026)" abaixo.
- **Em produção desde 10/12/2026 21:28, dentro do deploy dos rolos à mão (09/12/2026, 5ª entrega): CORTE DOS PERFIS — A QUEBRA DE PÁGINA ENTRE UM PERFIL E OUTRO + RESUMO POR RODADA E POR
  PERFIL** — `deploy/aplicar-perfis-resumo-rodada.sh` (versão `2026.12.09e`; cumulativo sobre a 4ª entrega abaixo, em produção desde
  09/12/2026 16:17 — o script dela aborta depois do `git pull` e aponta este; só a página do lote; sem migration; não muda plano, barras,
  etiquetas nem preço). Seção "Estado (09/12/2026, 5ª entrega)" abaixo.
- **Em produção desde 09/12/2026 16:17 (commit 92ddb93; 4ª entrega): CORTE DOS PERFIS — OS CORTES DA MESMA PEÇA NA MESMA SEQUÊNCIA EM TODOS OS PERFIS** —
  `deploy/aplicar-perfis-mesma-sequencia.sh` (versão `2026.12.09d`; cumulativo sobre as etiquetas por rodada abaixo, em produção desde
  09/12/2026 13:56 — o script delas aborta depois do `git pull` e aponta este; migração única no boot: `perfil_guia` = «Bandô Vision»
  onde a chave não existe; não muda preço nem o tecido). Seção "Estado (09/12/2026, 4ª entrega)" abaixo.
- **Em produção desde 09/12/2026 13:56 (commit b2e2db3; 3ª entrega): ETIQUETAS — FILTRO POR RODADA DO CORTE DOS PERFIS** — `deploy/aplicar-etiquetas-rodada.sh`
  (versão `2026.12.09c`; cumulativo sobre a 2ª entrega abaixo, já em produção; sem migration; não muda preço, plano nem numeração). Pedido do
  cliente: o "Imprimir só uma parte" das Etiquetas não filtrava pelas rodadas do Corte dos perfis, como já filtrava pelo rolo do
  tecido. Agora: filtro **"Rodada do corte dos perfis"** (`etiquetas-selecao.js` da página, chave `rodada`); o servidor leva a
  rodada em cada etiqueta (`sequencia-plano.js rodadaDosPerfisDaPeca` → `GET /etiquetas/dados` `rodada_perfis {chave, n, total,
  libera, nome}`; o nº é o que o documento imprime — a posição entre as rodadas do plano). ⚠ A etiqueta da peça entra na rodada da
  **1ª barra em que ela é cortada** (a mesma regra da sequência: uma etiqueta por peça e setor) — peça com cortes em barras de duas
  rodadas sai na primeira. Provado na réplica (PED-2026/1348: rodadas 1/2/3/4/6 com 155/90/65/35/5 peças; imprimir a Rodada 3 = 65
  etiquetas na ordem do plano; tela sem erros). `npm test` = 243.
- **Em produção desde 09/12/2026 13:33 (commit 70c7003; 2ª entrega): ACHAR E TROCAR A ESTRUTURA ERRADA DE UM ITEM** — `deploy/aplicar-estrutura-da-venda.sh`
  (versão `2026.12.09b`; cumulativo sobre os materiais das estruturas; sem migration; não muda preço). Pergunta do cliente com o
  PED-2026/0025: como achar, entre 350 peças, as que ficaram com a Estrutura errada (eram as PP89-1/PP89-2, sheer, com a Base
  Quadrada Baixa de uma Estrutura lisa). O lote só CONTAVA essas peças; agora a Visão geral → Conferência dos cortes mostra o
  quadro "Estrutura escolhida no item diferente da que a venda pede" (`conferencia.estrutura_do_item_difere[]` ganhou
  `estrutura_id`, `venda_estrutura {id, nome}`, `venda_candidatas[]` e `itens[{item_id, item_seq, produto, parte, comodo,
  pecas[]}]`), com o link "abrir" (`index.html?item=ID` abre o "Ver" do item) e o botão "Usar a da venda" (`PUT
  /api/pcp/pedido/producao/estrutura-da-venda {pedido, de, para, itens}` — só troca quem ainda está com a `de`; auditado). A busca
  da Fila acha o item pelo código da etiqueta ("PP89-1" = item 89, `casaBuscaDaFila`) e `?codigo=PP89-1` sem código vinculado
  também. Plano já emitido aparece com a contagem antiga até "Conferir com o plano de agora"; muda só ao reemitir. Provado na
  réplica (27: grupo com os itens e as peças, recusas 422/403, busca, `?item=`, `?codigo=`, o botão e o recado, repetição
  ignorada, auditoria). `npm test` = 242.
- **Em produção desde 09/12/2026 12:51 (commit 16c4e6d): MATERIAIS DAS ESTRUTURAS — renomear em massa, nomes parecidos, prévia com aviso, histórico
  e desfazer; "sai de" no Corte dos perfis; correções da etiqueta dos rolos** — `deploy/aplicar-materiais-estruturas.sh`
  (versão `2026.12.09a`, com a revisão adversarial de 09/12; cumulativo sobre a etiqueta dos rolos; tabela `pcp_estrutura_mudancas` no boot; sem
  par em outro módulo; não muda preço, plano nem consumo — o corte só muda quando o PCP mexe no cadastro). Seção "Estado
  (09/12/2026)" abaixo.
- **Em produção desde 08/12/2026 21:17 (commit 2df4eb2; 5ª entrega): ETIQUETA DOS ROLOS DE TECIDO** — `deploy/aplicar-etiqueta-rolo.sh` (versão
  `2026.12.08f`; **cumulativo: leva o custo real e o corte do sheer abaixo**, que exige o **Núcleo v14.107 ANTES**; colunas
  `pcp_tecido_rolos.etiqueta_vezes`/`etiqueta_em` no boot; não muda preço, plano nem consumo). Seção "Estado (08/12/2026,
  5ª entrega)" abaixo.
- **Em produção desde 08/12/2026 21:17, dentro do deploy da etiqueta dos rolos (4ª entrega): CUSTO REAL DA MATÉRIA-PRIMA DO PEDIDO (com as perdas)** —
  `deploy/aplicar-custo-real.sh` (versão `2026.12.08d`; **cumulativo: leva o corte do sheer abaixo**, que exige o **Núcleo
  v14.107 ANTES**; tabela `pcp_custo_real` no boot; só administrador; não muda preço, plano nem consumo). Seção "Estado
  (08/12/2026, 4ª entrega)" abaixo.
- **Em produção desde 08/12/2026 21:17, dentro do deploy da etiqueta dos rolos (3ª entrega): CORTE DO SHEER (altura + folga do tubo) × 2** — `deploy/aplicar-corte-sheer-folga.sh`
  (versão `2026.12.08c`; cumulativo sobre as etiquetas por seleção, em produção desde 08/12/2026 16:09 — o script delas aborta
  depois do `git pull` e aponta este). Exige o **Núcleo v14.107 ANTES**. Seção "Estado (08/12/2026, 3ª entrega)" abaixo.
- **Em produção desde 08/12/2026 16:09 (commit a4f5262; 2ª entrega): ETIQUETAS — IMPRIMIR SÓ UMA PARTE (por parte, rolo, ambiente, item ou uma
  peça)** — `deploy/aplicar-etiquetas-por-selecao.sh` (versão `2026.12.08b`; **cumulativo: leva junto o QR e a separação
  abaixo, que ainda não foram aplicados** — o script deles aborta depois do `git pull` e aponta este; sem migration; não
  muda preço, plano nem consumo). Na aba Etiquetas, o quadro "Imprimir só uma parte"; a numeração é a da impressão
  completa e imprimir uma seleção não emite o plano; o diálogo de impressão passa a abrir sozinho. Seção "Estado
  (08/12/2026, 2ª entrega)" abaixo.
- **Em produção desde 08/12/2026 16:09, dentro do deploy da 2ª entrega: ETIQUETAS — o QR EM CIMA do código de barras e a SEPARAÇÃO DAS INFORMAÇÕES** —
  `deploy/aplicar-etiquetas-qr-e-separacao.sh` (versão `2026.12.08a`; cumulativo sobre as etiquetas de 07/12, já
  aplicadas; sem migration — as opções vivem no `layout` JSONB do modelo; não muda preço, plano nem consumo). Opções do
  MODELO no editor: o QR ao lado, em cima ou embaixo do código de barras (os campos ganham a largura do QR) e cada
  informação com contorno ou fechada por uma linha; o "::" do rótulo escrito com ":" saiu. O modelo em uso não muda
  sozinho. Seção "Estado (08/12/2026)" abaixo.
- **Em produção desde 08/12/2026 03:48 (07/12/2026, 3ª entrega): ETIQUETAS — mais campos, o desenho do modelo e o editor com prévia** —
  `deploy/aplicar-etiquetas-desenho.sh` (versão `2026.12.07c`; cumulativo: leva junto a conferência dos cortes abaixo,
  que não chegou a ser aplicada, e o estoque de tecido; coluna `pcp_etiqueta_modelos.layout` no boot; não muda preço,
  plano nem consumo). O tubo no tipo da peça ("Cortina Rolô · tubo 32"), o item e a peça no pedido, o comando, o corte do
  tecido e os cortes de perfil do plano; o código embaixo dos campos; o editor com prévia de peça real; o lado do comando
  passa a sair. O modelo em uso não muda de desenho. Revisão adversarial corrigida na mesma entrega (tubo vendido vence o
  do plano; a impressão na ordem dos itens não emite plano). Exige o Núcleo v14.106 (já no ar desde 07/12). Seção "Estado (07/12/2026, 3ª entrega)" abaixo.
- **Em produção desde 08/12/2026 03:48, DENTRO do deploy das etiquetas (07/12/2026, 2ª entrega): CONFERÊNCIA DOS CORTES sem o alarme falso do rolete** —
  `deploy/aplicar-conferencia-dos-cortes.sh` (versão `2026.12.07b`; cumulativo sobre o estoque de tecido; sem migration;
  nenhum corte, plano, preço ou consumo muda). Relato do cliente com o PCP-CT-2026/0025 v5: o Corte do tecido acusava 3
  regras diferentes na "Soft Sheer Mini — Bandô Vision" — duas eram alarme falso (`estrutura-peca.js conferirCortes`: o
  "Rolete da Base Duo" L − 3,2 do PCP era casado com a "Base Duo" L − 2,8 do Núcleo, de nome parecido, e sobravam o "Tubo
  rolete" L − 3,2 do Núcleo e a "Base Sheer (Duo)" do PCP; o padrão de corte de produção chama a base de "Base Duo", a
  réplica de "Base Sheer"). Agora o par "nome parecido, medida diferente" fica para depois quando os DOIS lados ainda têm
  um par de medida igual livre (revisão adversarial de 07/12 — o adiamento NUNCA esconde divergência: não adia quando os
  dois parceiros de medida igual formam entre si outro par de nome parecido com medida diferente — medidas TROCADAS entre
  dois cortes —, nem quando o parceiro de medida igual não divide nenhuma palavra com o corte — coincidência —, e cada
  adiamento é CONFIRMADO no fim: se um lado ficou sem par de medida igual, a comparação é refeita sem adiar; 20 mil
  combinações sorteadas: nunca menos divergências graves que a versão de produção; `diferencasDoPlano` compara a
  conferência pela chave do lote — com a VARIANTE e o lado do Núcleo — como multiconjunto); o aviso diz "os perfis saem pelas medidas da Estrutura do PCP; o tecido, pelo plano do
  Núcleo"; "Conferir com o plano de agora" acusa a conferência que mudou (o aviso fica GRAVADO no plano emitido — reemitir
  o PED-2026/0025 depois do deploy SÓ se a única diferença for a conferência; nenhum rolo, corte ou faixa muda).
  **JUNTO — A TRAVA DO CORTE COMEÇADO** (pedido do cliente, 07/12: "o que já foi cortado fica travado"): reemitir depois que
  o corte do tecido começou replanejava o pedido inteiro — inclusive as mantas cortadas — quando o estoque tinha mudado
  (sobra lançada, baixa). Agora `emitirPlano` recusa (**409 `corte_iniciado`**, `codigo`/`dados` na resposta — o handler de
  erro passou a devolver os dois quando o `HttpError` os traz) a reemissão que mudaria o plano DOS ROLOS
  (`plano-emitido.js tecidoDoPlanoMudou`: peças do plano de rolos, lugar — rolo, faixa, deitada, rolo do estoque ou a
  comprar —, corte de cada uma, metros/rolos por largura) quando o corte do tecido COMEÇOU (`corteDoTecidoComecou`: peça do
  plano de rolos do plano EMITIDO com etapa — início ou fim — num setor que não é só de perfis, ou rolo do estoque do plano
  emitido com a reserva do pedido abaixo do que o plano usa); a decisão é tomada dentro da trava da emissão
  (`travaDoCorte`). `POST /pcp/pedido/producao/emitir {forcar_corte_iniciado: true}` = só o **administrador** (403 aos
  outros), e o motivo da versão leva "[reemitido pelo administrador com o corte do tecido já começado: …]". "Conferir com o
  plano de agora" mostra a trava antes do clique (`emissao.trava_corte {comecou, pecas_bipadas, setores, rolos_sem_reserva,
  tecido[], frase}`; o botão Reemitir some — para o administrador vira "Reemitir mesmo assim"). Reemitir o que NÃO mexe nos
  rolos (conferência, perfil, especificação) continua livre. Testes 166 (+ `scratchpad/trava/e2e-trava.mjs` contra o banco
  da réplica — o SQL da trava, 8 casos — não versionado). ⚠ **Fica a divergência REAL (cadastro, decisão do cliente):** a Tecido (Altura) dessa Estrutura é
  `(A+20)*2` em produção (editada em 01/12 19:53; a irmã "Soft Sheer Mini — Trilho Plus" segue `2*A + 15`) e o Núcleo
  corta 2 × altura + 15 (folga do tubo 32, decisão de 27/11) — 25 cm a mais por peça no PCP; o documento corta o tecido
  pelo Núcleo (o mesmo número do plano de rolos). Testes 163.
- **Em produção desde 07/12/2026 14:10: ESTOQUE DE TECIDO + PLANO DE CORTE POR ROLO FÍSICO** — `deploy/aplicar-estoque-de-tecido.sh`,
  commit `4c3aadc`, health OK (linha em `deploy/REGISTRO-DEPLOYS.md`; versão `2026.12.07a`; tabelas no boot; não muda preço).
  O provedor entrou antes — **Núcleo v14.106** (`aplicar-v14-106-rolo-fisico.sh`). Aba nova "Estoque de tecido" (os rolos, cada um com os seus metros; iguais;
  sobra; baixa), o plano do pedido por rolo físico (o cômodo inteiro num rolo; rolos a comprar), a reserva dos rolos na
  emissão do plano e a divisão à mão do cômodo maior que um rolo. Seção "Estado (07/12/2026)" abaixo.
- **Novo (04/12/2026): DADOS DE PRODUÇÃO NA RÉPLICA** — `deploy/coletar-dados-producao.sh` (roda no servidor, só lê os
  CADASTROS do PCP e manda o retrato para a branch `dados-producao`) e `deploy/carregar-dados-producao.sh` (monta a réplica
  local). Não é deploy de código: não reinicia nada. Seção "Dados de produção na réplica" abaixo e `docs/DADOS-PRODUCAO.md`.
- **Em produção desde 01/12/2026 16:42: A DATA DE ENTREGA VEM DO COMERCIAL; O PCP ALTERA COM JUSTIFICATIVA** (commit
  `02a570c`, linha em `deploy/REGISTRO-DEPLOYS.md`; o Comercial v2.146.0 entrou no mesmo minuto) —
  `deploy/aplicar-data-de-entrega.sh` (versão `2026.11.30c`; cumulativo sobre o esquadro, a montagem liberada pelo corte
  e o lote; sem migration — a coluna `pcp_pedido_info.data_entrega` nasce no boot; não muda preço). Exige o **Comercial
  v2.146.0 ANTES** (`aplicar-v2.146.0.sh` — a data de entrega como campo do pedido e o `PATCH /pedidos/:id/entrega`).
  Seção "Estado (30/11/2026, 4ª entrega)" abaixo.
- **Em produção desde 30/11/2026 19:14: O ESQUADRO DA LARGURA DO ROLO E AS MARGENS NO CORTE DO TECIDO** —
  `deploy/aplicar-esquadro-da-largura.sh`, commit `2f6bbd7`, health OK (versão `2026.11.30b`), na 1ª tentativa (linha em
  `deploy/REGISTRO-DEPLOYS.md`; seção "Estado (30/11/2026, 3ª entrega)" abaixo). O provedor entrou antes — **Núcleo
  v14.105** às 19:13. As margens seguem em ZERO até o cliente preencher (Motor de cálculo → Regras gerais → Margens de
  produção).
- **Em produção desde 30/11/2026 12:53: MONTAGEM LIBERADA PELO CORTE COM O CADASTRO REAL DE SETORES + CAMINHO DAS
  LINHAS SEM ESTRUTURA** — `deploy/aplicar-corte-libera-montagem.sh`, commit `aae28ad`, health OK (versão
  `2026.11.30a`), na 1ª tentativa (linha em `deploy/REGISTRO-DEPLOYS.md`; seção "Estado (30/11/2026, 2ª entrega)"
  abaixo). Cumulativo sobre o lote; sem migration; não muda preço, plano de corte nem consumo. Nasceu da conferência
  que o cliente rodou no servidor depois do deploy do lote: os setores da fábrica são 9, com 4 CÉLULAS marcadas como
  setor de corte. ⚠ **O que a conferência deste deploy mostrou no servidor — e ficou para o cliente (cadastro):**
  (1) o caminho das linhas **cortina** e **cortina fixa** cita o setor "Corte", que não existe lá — vale só
  `Montagem → Embalagem` e a bipagem recusa a peça na célula "Cortina": acertar em PCP → Planejado × consumido →
  Parâmetros → "Peças sem Estrutura do Produto" (a linha **vertical** também está `Montagem → Embalagem` — conferir
  se o caminho real passa pela célula "Bandô Vertical"); (2) o roteiro está cadastrado em **31 de 34** Estruturas —
  faltam 3; (3) as margens de produção seguem em ZERO.
- **Em produção desde 30/11/2026 03:38: LOTE DE PRODUÇÃO** — `deploy/aplicar-lote-de-producao.sh`, commit `baefc9e`,
  health OK, na 1ª tentativa (linha em `deploy/REGISTRO-DEPLOYS.md`; seções "Estado (29/11/2026)" e "Estado
  (30/11/2026)" abaixo): cortes pela Estrutura do Produto do PCP conferidos com o Núcleo, separação de materiais
  produção × instalação, corte em rodadas por parte, montagem liberada pelo corte, plano EMITIDO e planejado ×
  consumido — tudo por cadastro e parâmetro; **2ª parte:** margens de produção lidas do Núcleo (ponta da barra, serra,
  ponta do rolo, esquadro, faixas do sheer), corte do tecido redesenhado e previsto × usado RESUMIDO por pedido;
  **3ª parte:** ETIQUETAS NA SEQUÊNCIA DO PLANO — cada setor imprime na ordem das linhas do documento que segue. O
  provedor entrou antes — **Núcleo v14.104** às 03:37 (cumulativo: levou a v14.103). Migration no boot; não muda preço.
  ⚠ **O que ficou para o cliente depois do deploy (cadastro, uma vez):** os VALORES das margens de produção (chegaram
  em zero — Motor de cálculo → Regras gerais → Margens de produção); conferir o documento que as etiquetas de cada
  setor seguem e os setores de corte (PCP → Planejado × consumido → Parâmetros); o destino dos componentes e o material
  da barra (Estrutura do Produto → Materiais das estruturas). Plano de produção já emitido não muda sozinho: "Conferir
  com o plano de agora" → "Reemitir".
- **Em produção** (`/var/www/fabrica`, branch `claude/unified-server-status-7633oz`): tudo até o
  **P3 do planejamento de produção**, publicado em **10/11/2026** pelo `deploy/aplicar-planejamento-p3.sh`
  (cobre P0–P2) — commit `44bde24` (linha em `deploy/REGISTRO-DEPLOYS.md`). As seções "Estado"
  abaixo de 20/07, 07/08 e 06/11 (P0/P1/P2/P3) estão TODAS no ar.
- **Pendente de deploy, só na branch de federação** (`claude/persianas-parana-federation-64icd0`):
  `e981f14 fix(auth): login recusava credencial certa — caixa do usuário e bloqueio por IP`
  (auth.js, server.js, db.js, bin/reset-senha.js). Precisa ser levado à `unified` e publicado.
- **Em produção desde 26/11/2026 17:48: LISTA DE MATERIAIS COMO A VENDA COTOU** — `deploy/aplicar-lista-como-a-venda.sh`,
  commit `48f66c6`, health OK (linha em `deploy/REGISTRO-DEPLOYS.md`; seção "Estado (25/11/2026)" abaixo). Os
  provedores entraram antes, no mesmo dia e nesta ordem: **Núcleo v14.97** às 17:45 → **Comercial v2.140.1** às 17:48.
- **Em produção desde 28/11/2026 03:53: A NECESSIDADE NÃO SOMA O TUBO DUAS VEZES** —
  `deploy/aplicar-necessidade-sem-tubo-dobrado.sh`, commit `f9e8334`, health OK, na 1ª tentativa (linha em
  `deploy/REGISTRO-DEPLOYS.md`). Os provedores entraram antes, na ordem: **Núcleo v14.102** às 02:42 → **Comercial
  v2.143.0** às 03:52. Achado na auditoria do Relatório de custo do 2026/1348: o Núcleo
  devolve o tubo de enrolar em `perfis` (linha "Tubo 32mm" do plano de corte) e em `tubos` (por diâmetro); a métrica
  "Perfis / tubos" e o CSV da Necessidade somavam os dois (e, até o Núcleo v14.102, o `tubos` ainda levava o rolete —
  118 barras de 32 mm no 1348, são 59). `necessidade.js tubosForaDosPerfis` (a regra da Ficha). Não muda preço nem
  consumo; não depende de versão do Núcleo.
  ⚠ Do Núcleo v14.102 (revisão adversarial de 28/11), para o PCP saber: o plano de corte do tecido passa a nunca sair
  acima de "cortar cada ambiente do orçamento no seu rolo" quando cada cômodo está num ambiente só — caso raro em
  pedido pequeno por partes; o plano desse tecido muda na Ficha (recalculada a cada abertura), SEMPRE para menos
  tecido. No 2026/1348 nada muda.
- **Em produção desde 27/11/2026 19:14: PRODUÇÃO POR ETAPAS** — `deploy/aplicar-producao-por-etapas.sh`, commit `b527da9`,
  health OK (linha em `deploy/REGISTRO-DEPLOYS.md`; seção "Estado (27/11/2026)" abaixo): corte do tecido, corte dos
  perfis e montagem em documentos separados, o andamento por parte, a lista de compra em rolos/barras e as partes na
  integração com a Logística. O provedor entrou antes — **Núcleo v14.101** às 19:13. Colunas novas criadas no boot
  (`pcp_ordem_corte_log.detalhe`, `pcp_pedido_info.por_partes`); não muda preço. A expedição por parte na Logística
  (FASE 2) é a **Logística v5.47** — **em produção desde 27/11/2026 19:14** (conferido em 30/11: o health de lá responde `5.47.0`).
- **Em produção desde 27/11/2026 12:49: O CÔMODO É O AMBIENTE ESCRITO NA PEÇA + PLANO DE CORTE ROLO A ROLO** —
  `deploy/aplicar-comodo-da-peca.sh`, commit `a5df5a8`, health OK, na 1ª tentativa (linha em
  `deploy/REGISTRO-DEPLOYS.md`; seção "Estado (27/11/2026)" abaixo). O provedor entrou antes — **Núcleo v14.100**
  às 12:48 — e o Comercial v2.142.0 (Relatório de custo pelo mesmo cômodo) às 12:52. Colunas novas em `pcp_itens`
  criadas no boot (`grupo_pedido`, `ambiente_origem`); não muda preço. ⚠ Pedido JÁ LIBERADO não precisa ser
  refeito: o deploy rodou o `completar-ambiente` nas peças que estavam na fila e a lista de materiais e o plano de
  corte da Ficha são calculados na hora, a cada abertura; o que já foi requisitado ao Compras ou cortado não muda.
- **Em produção desde 26/11/2026 19:06: PLANO DE CORTE DO TECIDO NA FICHA + AMBIENTE DA PEÇA** —
  `deploy/aplicar-plano-de-corte-do-tecido.sh`, commit `99b21cf`, health OK (linha em `deploy/REGISTRO-DEPLOYS.md`;
  seção "Estado (26/11/2026)" abaixo). O provedor entrou antes — **Núcleo v14.98** às 19:05 — e o Comercial
  v2.141.0 (Relatório de custo pelo plano do pedido) às 19:08. ⚠ Pedido JÁ LIBERADO não precisa ser refeito: a
  lista de materiais e o plano de corte da Ficha são calculados na hora, a cada abertura (o deploy rodou o
  `completar-ambiente` nas peças que já estavam na fila); o que já foi requisitado ao Compras ou cortado não muda.
- **Revisão da federação de 16/11/2026** (commit `5f82e5b`) — **em produção desde 26/11/2026 17:48**: estava
  na branch sem deploy e entrou no mesmo `git pull` da lista de materiais como a venda (o serviço subiu com
  health OK — o `server/.env` de produção tem a `SESSION_SECRET`). `SESSION_SECRET` passou a ser
  obrigatória no boot; CI ajustado ao 410 do `POST /itens`; `npm test`/`npm run check`; vendor
  pdf.js/SheetJS removidos; `docs/diag-servidor.sh` → `deploy/diag-servidor.sh`; docs padrão novos.
- **Documentação para humanos** (leia nesta ordem): `docs/VISAO-GERAL.md` → `README.md` →
  `docs/README.md` (índice) → `docs/API.md` (todas as rotas) → `CHANGELOG.md` → `deploy/README.md`.

## Dados de produção na réplica (branch `dados-producao`, 04/12/2026)
Para simular com os dados REAIS (setores, Estruturas do Produto e regras, `pcp_config` — `producao_cfg`, `roteiro_linhas`, `carga_cfg` — como estão no ar): `service postgresql start && bash deploy/carregar-dados-producao.sh --substituir`
recria o banco local a partir do último retrato que o servidor mandou para a branch `dados-producao` (CSV + `schema.sql`,
clientes anonimizados). Para atualizar o retrato, o cliente roda NO SERVIDOR `bash deploy/coletar-dados-producao.sh` (só lê
o banco, não reinicia, não mexe no checkout). Veja a data em `git show origin/dados-producao:LEIA-ME.md` antes de confiar num
número; se estiver velho para a área tocada, peça a coleta. Tabela nova com dado útil à simulação entra em `DP_TABELAS` do
script de coleta (e em `DP_ANONIMIZAR` se tiver dado de pessoa). Tudo em **`docs/DADOS-PRODUCAO.md`** (idêntico nos repos
produtos, agenda-consultores e fabrica, com `deploy/lib-dados-producao.sh`).

## ⚠️ Servidor compartilhado
Mesmo servidor dos outros 6 apps. **Isolado**: porta **3020**, banco **`fabrica_db`**
(role **`fabrica_user`**), PM2 **`fabrica-server`**, dir **`/var/www/fabrica`**.
NUNCA usar portas/bancos/processos dos outros (3000/3010/3011/3030/3040/3050/3060/**3070 = Produtos**).

## Stack e estrutura (diferente dos irmãos Express!)
Node + Express em **ESM** (`import`, não `require`) · PostgreSQL via `pg` (sem ORM) ·
**sessão por cookie + CSRF** (header `X-CSRF-Token` nas escritas — NÃO é JWT) ·
frontend HTML/CSS/JS vanilla em `pcp/public/` servido estático pelo próprio server.
- `server/src/server.js` — entrada (porta 3020). Rotas em `server/src/routes/`
  (`pcp.js`, `comercial.js`, `ordem-corte.js`, `estrutura-regras.js`, `etiquetas.js`,
  `qualidade.js`, `expedicao.js`, `admin.js`, `auth.js`…).
- `server/src/db.js` — **migrations idempotentes rodam no boot** (CREATE TABLE IF NOT
  EXISTS + ALTERs). Não há pasta de migrations.
- `server/src/corte.js` — motor de fórmulas dos cortes (FUNCS: SE/OU/ARRED… +
  GARRASPORLARGURA/VARETASROMANA/VARETASROMANATETO). Cortes referenciam-se por `key`.
- `server/src/ordem-corte.js` — calcula a OC (escopo por peça, conversão cm↔m pela
  `unidade` do produto, componentes/BOM por peça).
- `server/src/comercial-client.js` — cliente REST do Comercial (X-Service-Key) +
  **outbox `pcp_ciclo_pendencias`** (retry do avanço de ciclo com o Comercial fora).
- `server/src/compras-client.js` — cliente REST do Compras (X-Service-Key) + **outbox
  `pcp_compras_pendencias`** (requisição de compra e saída de produção — P3, 06/11/2026).
- `server/src/producao.js` (puro) + `producao-pedido.js` — **lote de produção** (27 e 29/11/2026): os documentos
  do pedido (separação, corte do tecido, corte dos perfis, montagem, entrega), as rodadas do corte por parte, o
  andamento por parte, a compra em rolos e a regra "pedido por partes"; página `pcp/public/producao.html` +
  `assets/js/producao.js`.
- `server/src/estrutura-peca.js` (puro, 29/11/2026) — a peça pela **Estrutura do Produto do PCP**: cortes pelas
  fórmulas de desconto, componentes com destino (produção × instalação), conferência medida a medida com o plano
  de corte do Núcleo, revisão em massa dos materiais e os **parâmetros da produção** (`PRODUCAO_CFG_PADRAO` /
  `producaoCfg` — gravados em `pcp_config.producao_cfg`).
- `server/src/sequencia-plano.js` (puro, 30/11/2026) + `etiquetas-sequencia.js` (banco) — a **SEQUÊNCIA DO PLANO**: a
  ordem das peças em cada documento do lote (corte do tecido, corte dos perfis, montagem), o documento que cada setor
  segue e as **etiquetas** impressas nessa ordem (`routes/etiquetas.js`; `pcp_etiqueta_log.detalhe`).
- `server/src/etiquetas-modelo.js` (puro, 07/12/2026) — o **MODELO DE ETIQUETA**: o dicionário de campos
  (`CAMPOS_ETIQUETA`, com `grupo` e `fonte: 'plano'`), o tubo da peça (`tuboDaPeca`), a conferência e a normalização do
  que o editor grava (`validarModelo`, `normCampos`, `normLayout`); `etiquetas.js` (banco) lê as peças e
  `pcp/public/assets/js/etiqueta-desenho.js` (UMD, puro — `window.PCPEtiqueta`) desenha: o valor de cada campo, o HTML,
  o CSS por modelo (`.et.etm-<id>`) e a conta do espaço (`geometria`); o editor fica em `etiquetas.js` (página).
- `server/src/plano-emitido.js` (puro) + `producao-emissao.js` (banco) — o **plano EMITIDO** (retrato versionado
  do lote: `pcp_producao_emissoes`) e o **planejado × consumido** (`pcp_consumo_real`, `pcp_motivos_desvio`):
  linhas planejadas, validação do apontamento, tolerância, relatório. Tela do cadastro/relatório:
  `pcp/public/assets/js/producao-cadastros.js` (aba "Planejado × consumido" e "Materiais das estruturas").
- `server/src/proximo-corte.js` (puro) + `previsao.js` (puro) + `previsao-db.js` (banco) — o **PLANEJAMENTO DO LOTE** na Visão geral
  (15/12/2026): o próximo corte para casar as peças (o AGORA do tecido e dos perfis na ordem do papel, "casa N", esperando o par) e a
  previsão de conclusão rodada a rodada (dias úteis, ritmo pela capacidade do setor ou pela bipagem); chaves `proximo_corte` e
  `previsao` do lote, ao vivo e fora do retrato do plano.
- `server/src/caminho-producao.js` (puro) — o CAMINHO de cada peça até a Embalagem e os roteiros que a bipagem não segue (15/12/2026,
  2ª parte); `baixa-embalagem.js` (puro) + `baixa-embalagem-db.js` (banco, `pcp_baixas_manuais`) — a **BAIXA DA EMBALAGEM À MÃO**
  (por parte e por etiqueta, com o desfazer; tela `pcp/public/assets/js/producao-embalagem.js`); `bipagem-efeitos.js` — os efeitos
  da bipagem (status do item, Compras na 1ª etapa, ciclo no Comercial), da rota `/bip` e da baixa à mão; `roteiro-producao.js` +
  `bin/conferir-roteiros.js` — o aviso do roteiro (Visão geral e conferência do deploy).
- `server/src/custo-real.js` (puro) + `custo-real-db.js` (banco + Núcleo) — o **CUSTO REAL DA MATÉRIA-PRIMA** do pedido (08/12/2026,
  só administrador): usado × custo do Núcleo + perdas; tela `pcp/public/custo-real.html`.
- `server/src/tecido-estoque.js` (puro) + `tecido-estoque-db.js` (banco) + `routes/tecido-estoque.js` — o **ESTOQUE DE
  TECIDO** (07/12/2026): os rolos (`pcp_tecido_rolos`), os iguais, a sobra, a baixa, as reservas do plano emitido
  (`pcp_tecido_reservas`), os rolos disponíveis para o plano de um pedido e a divisão à mão (`pcp_tecido_divisao`); telas
  `pcp/public/assets/js/tecido-estoque.js` (aba) e `producao-divisao.js` (editor no lote).
- `server/bin/` — `install.js` (schema+seed+admin), `migrate.js` (só o schema), `reset-senha.js`
  (recuperar senha pelo servidor), `limpar-fila.js` (zera a fila, preserva cadastros), `completar-spec-nucleo.js` e
  `completar-ambiente.js` (completam as peças JÁ NA FILA relendo o pedido no Comercial — o segundo relê o AMBIENTE:
  o cômodo escrito na peça e o grupo do pedido, 27/11), `conferir-lista-materiais.js`
  (sondas dos provedores + resumo da lista de um pedido; `--producao` = resumo dos documentos; `--lote` = cadastro,
  parâmetros e o lote de um pedido; `--sonda-sem-trilho-plus` = Núcleo v14.103; `--sonda-margens` = Núcleo v14.104 e
  as margens de produção em vigor), `emitir-planos.js` (emite no modo
  compatível o plano dos pedidos que já tinham documento impresso — o deploy do lote roda uma vez) e utilitários
  da Estrutura: `preencher-barras.js`, `reparar-keys.js`, `preencher-medidas.js`,
  `preencher-componentes.js`, `seed-tipos.js`, `validar-cortes.js` (motor de corte × planilhas,
  sem banco), `atualizar-horizontais.js`.
- `server/test/carga.test.mjs`, `nucleo-spec.test.mjs`, `lista-materiais.test.mjs`, `ambiente.test.mjs`,
  `producao.test.mjs`, `estrutura-peca.test.mjs`, `producao-estrutura.test.mjs` e `plano-emitido.test.mjs` — as
  suítes sem banco (com `sequencia-plano.test.mjs`, `entrega.test.mjs`, `tecido-estoque.test.mjs`,
  `rolos-fisicos.test.mjs`, `etiqueta-modelo.test.mjs`, `etiqueta-desenho.test.mjs` e, desde 15/12, `proximo-corte.test.mjs`,
  `previsao.test.mjs`, `visao-geral-layout.test.mjs`, `caminho-producao.test.mjs` e `baixa-embalagem.test.mjs` — `npm test`, 395
  casos em 15/12/2026);
  `npm run check` = `node --check` nos módulos principais.
- `pcp/public/assets/js/` — `app.js` (fila/editar pedido/estrutura), `comercial.js`
  (análise/liberação), `ordem-corte-plano.js` (FFD/desenho/CSV), `ficha-producao.js`,
  `regras-estrutura.js`, `etiquetas.js`.

## Unidades (fonte de bug clássica)
`pcp_pecas.largura/altura` e `medidas` (JSONB, ex. `comando`) são **sempre em cm** (UI
digita metros ×100). A OC converte para a unidade do PRODUTO (`unidade='m'` → fator
0.01); funções de componentes trabalham em cm (conversão de volta interna).

## Fluxo Comercial → PCP → produção (o coração do app)
1. Aba **Comercial** lista pedidos `EM_ANALISE_PCP` (REST na Agenda, dona do Pedido).
2. **Ver** mostra a prévia da **Estrutura do Produto por item** (`GET
   /comercial/pedidos/:id/estrutura-previa`): override manual > **regras condicionais**
   (F3, com variável `categoria` via `pcp_colecao_categorias`) > SKU único > nome exato >
   **"pelo Núcleo"** (linha SEM estrutura local — cortina, cortina fixa, celular, vertical,
   toldo: `origem:'nucleo'`, `sem_estrutura_local:true`; não é pendência) > ⚠ pendente.
3. **Liberar produção** (idempotente por PED-): PATCH status na Agenda + importa itens/
   peças pra fila **com a especificação da venda em `pcp_itens.spec_nucleo`** (P0 do
   planejamento, 06/11/2026: produto/tecido/cor + todas as seleções `nucleo*`) + grava
   `pcp_pedido_info` (vendedor/modalidade/obs/prazo — alimenta a Ficha offline do Comercial).
   **A entrada de peças é SÓ esta** — o "Novo Pedido" manual e a importação Excel/CSV/PDF/
   JSON saíram do PCP (decisão do cliente 05/11; `POST /pcp/itens[/lote]` responde 410).
4. **Ficha de Produção** (`ficha-producao.html?pedido=PED-…`): specs + infos do pedido +
   **cortes calculados por setor** (seletor de setor) + **lista de materiais por item e o
   resumo do pedido** (tecido por coleção × cor × rolo com bobinas, perfis/tubos em barras,
   componentes) vindos do Núcleo (`GET /api/pcp/pedido/materiais?pedido=` →
   `POST /lista-materiais` v14.88; sem dinheiro; Núcleo fora = ficha sai sem a lista).
   **Ordem de Corte**: tabela item×corte igual às planilhas oficiais + SAÍDA DE PERFIS
   (ceil(metros/barra)) + desenho das barras (FFD) + SAÍDA DE MATERIAIS + CSV.
   **Lote de produção** (`producao.html?pedido=PED-…`, 27 e 29/11/2026): os documentos SEPARADOS do pedido, na
   ordem do processo — S Separação de materiais → 1 Corte do tecido → 2 Corte dos perfis → 3 Montagem (por parte)
   → 4 Entrega e instalação (por parte) —, a Visão geral (sincronismo por parte), o Planejado × consumido e a Lista
   de compra. Cortes pela Estrutura do PCP conferidos com o Núcleo; corte em rodadas por parte; a 1ª impressão EMITE
   o plano (versão) e cada documento registra a própria via. É o caminho para gerar as ordens de produção.
5. Produção avança o ciclo federado: EM_PRODUCAO → EMBALADO → NA_EXPEDICAO (avanço
   automático com outbox se o Comercial estiver fora).
6. Excluir pedido (Editar Pedido) limpa itens/peças em cascata **e** `pcp_pedido_info`
   + `pcp_ciclo_pendencias`.

## Convenções
- **Tudo em PT-BR** (UI, erros, commits). Erros `{ error: 'mensagem' }`.
- Escritas exigem sessão + `X-CSRF-Token` (pegar em `GET /api/auth/session`).
- `audit()` nunca lança (defensivo); `audit_log.entity_id` é VARCHAR(64) (aceita UUID).
- PM2: se restart não pegar, `delete + start`. Nginx: `^~` + `types{}` explícito.

## Rodar/testar (réplica local desta nuvem)
```bash
service postgresql start                 # cai com frequência — sempre conferir
cd server && node bin/install.js         # schema + seed + admin (admin/Senha123)
# mock do Comercial (detalhe do PED-2026/0002) em :3995 — scratchpad/mock-comercial.mjs (não versionado; prova feita na réplica da sessão)
COMERCIAL_API_BASE=http://127.0.0.1:3995 COMERCIAL_SERVICE_KEY=chave-teste node src/server.js  # :3021 via .env
# NUNCA `pkill -f "node src/server.js"` (mata o wrapper) — usar `fuser -k 3021/tcp`
```

## Estado (15/12/2026, 2ª entrega) — PENDENTE DE DEPLOY (`aplicar-proximo-corte-e-previsao.sh`, versão 2026.12.15b; cumulativo sobre a 15a): **A VISÃO GERAL DO LOTE — O PRÓXIMO CORTE PARA CASAR AS PEÇAS, A PREVISÃO RODADA A RODADA E O LAYOUT** + **2ª PARTE: O QUE FALTA, A BAIXA DA EMBALAGEM À MÃO E O AVISO DO ROTEIRO**
Pedido do cliente (15/12), na Visão geral do lote do PED-2026/0025: *"Preciso melhorar essa parte do planejamento do lote, onde me
indique os próximos tecidos que eu deveria cortar e os próximos perfiz para casar mais as peças. fora esse problema no layout, tipo
como ficaria as previsoes de conclusao conforme as rodadas sao concluidas."*
- **O LAYOUT (defeito da 11c, em produção desde 12/12):** o painel "Já cortado — dar baixa no corte" (`painelJaCortado`) abria a
  coluna do conteúdo (`.pn-c`) e não a fechava. O `.painel` é uma grade rótulo (150 px) | conteúdo: tudo o que vinha depois dele
  (Como produzir, Sincronismo por parte, as notas, Rodadas do corte, Conferência, Documentos, Tecido, Perfis) entrava na grade,
  alternando entre a coluna estreita e a larga (medido: 21 blocos dentro do painel; a tabela das rodadas com 295 de 1012 px = 29 %) — e
  no PAPEL sumia (o painel é `no-print`: a Visão geral impressa parava no plano). Corrigido (100 % da largura; 8 seções no papel).
  Teste `visao-geral-layout`: toda função da página fecha cada `<div>`/`<table>`/`<section>` que abre (falha na 15a: `painelJaCortado:
  17 <div> × 16 </div>`).
- **PRÓXIMO CORTE — PARA CASAR AS PEÇAS** (`server/src/proximo-corte.js`, puro; no topo da Visão geral): "casada" = tecido E perfis
  cortados — a MESMA regra da montagem liberada (`avaliadorDoCorte`, extraído de `andamentoDasPecas` sem mudar a conta; `coisaCortada`
  diz cada lado: setores do roteiro, ou um setor de corte que corte aquilo, ou seguiu adiante, ou embalada). Contas por parte (com a
  rodada que a libera) e no total: tecido cortado, perfis cortados, casadas, esperando o tecido, esperando os perfis, e quem está à
  frente. Em duas colunas, o **AGORA** de cada posto = o 1º item que falta **na ordem do papel** (a mesma das etiquetas — a travessia
  do `sequenciasDoPlano`): no tecido, o rolo (rodada → largura → rolo: código do estoque ou "a comprar", largura, faixas, peças; peças
  fora do plano de rolos como item à parte); nos perfis, o grupo de barras do rolo do tecido (perfis casados — o nome da divisória do
  papel; o do tecido já cortado sem "peças do") ou, sem casar, perfil a perfil, com o nº das barras; mais os 3 seguintes. Cada item
  diz **"casa N"**: as peças que ficam prontas para montar quando ele é cortado (o outro lado delas já cortado; nos perfis, só quando
  a ÚLTIMA barra pendente da peça é cortada). Rolo/faixa/barra travados, marcados na baixa desta versão ou com todas as peças
  cortadas não contam. "ESPERANDO O PAR": quantas peças de cada lado e o lugar do papel onde está o outro lado (até 6 lugares).
  Sem rodadas e sem perfis casados, o quadro se adapta (rolo a rolo; perfil a perfil); peça por cortar SEM item no papel (fora do
  plano de corte, ou o papel já dá o rolo/a barra como cortados sem a baixa dela) é contada à parte (`sem_papel`) — nunca "tudo cortado".
- **PREVISÃO DE CONCLUSÃO — RODADA A RODADA** (`server/src/previsao.js`, puro; `previsao-db.js` lê o banco): por rodada (só o que
  falta — o nº do papel; antes delas, as partes "Já cortadas") e as partes que ela libera, as datas previstas do tecido cortado, dos
  perfis cortados, da montagem e dos setores seguintes, da PARTE PRONTA (embalada) e a ENTREGA PROMETIDA (`pcp_pedido_info.data_entrega`;
  sem ela, a data dos itens): "no prazo (folga de N dias úteis)" ou "ATRASA N dias úteis"; o que já foi feito mostra a data REAL (a
  última etapa). O modelo, em dias úteis (`carga_cfg.dias_uteis`) a partir de hoje (America/Sao_Paulo): cada setor faz o que falta na
  ordem das rodadas, o tecido e os perfis em paralelo, a montagem de uma parte só depois do corte DELA — fim(S,k) = max(fim(S,k−1),
  fim do que a unidade k espera) + falta(S,k) ÷ ritmo(S). **Ritmo**: `pcp_setores.capacidade_dia` › a MEDIANA das peças concluídas por
  dia útil nos últimos 10 dias úteis com movimento (bipagem de todos os pedidos, `pcp_peca_etapas.fim` com `fim_manual` falso — a baixa
  do Já cortado fica fora; o dia de hoje não conta; janela de 120 dias) › "sem ritmo — cadastre a capacidade do setor (PCP →
  Planejamento de carga)" (e o que depende dele fica sem data). A linha "Ritmo usado" diz a origem de cada um; a premissa está escrita
  (o setor só neste pedido, sem os outros pedidos da fila; feriados não contam). Roteiro das Estruturas só com setores de corte (o de
  produção): a previsão supõe os setores da fábrica que não são de corte, e avisa.
- **API (aditivo):** `GET /api/pcp/pedido/producao` ganha `proximo_corte` e `previsao` no FIM — dado ao vivo, fora do retrato do plano
  ("Conferir com o plano de agora" não muda); o resto da resposta é byte a byte o da 15a (provado no estado real: normal, `ao_vivo=1` e
  `ao_vivo=1&manter_tecido=1`). Custo: ~+50 ms por abertura.
- Provado no estado real (cópia `tmp_r3`, PED-2026/0025 v3): contadores = contagem direta no banco (total e as 8 partes); AGORA = o 1º
  rolo do Corte do tecido (Rodada 1 · rolo 1 · R-0001, depois R-0011, rolo 4 a comprar, R-0002) e as 1as barras do Corte dos perfis
  (Bandô Vision/Base Duo/Rolete 34–35, Tubo 32 24–25, a divisória "tecido JÁ CORTADO (R-0019)"); ritmo observado com bipagens
  fictícias NA CÓPIA (mediana 23,5/41,5/17/32; a baixa e o dia de hoje fora; capacidade 45 vence) e a rodada 1 concluída com as datas
  reais. Playwright 1366/1920 + A4: nenhum bloco na coluna do rótulo, rodadas 100 %, 0 erros de JS, nada fora da folha (4 folhas).
  `npm test` 384.
- ⚠ **Para quem for mexer:** (a) "casada" é a regra da montagem liberada — mudou `avaliadorDoCorte`, mudam os dois juntos (o teste
  compara com `andamentoDasPecas`); (b) a ordem dos itens é a do PAPEL: mudou a travessia de um documento de corte, mude
  `proximo-corte.js` junto com `sequencia-plano.js` (o teste compara com as etiquetas); (c) nada disto entra no retrato do plano
  (`retratoDoPlano`) — senão todo plano emitido acusaria diferença; (d) bloco novo na Visão geral: feche cada caixa na mesma função (o
  teste do layout acusa).
- ⚠ **Pendências/limites (decisão do cliente):** a previsão não enxerga os outros pedidos da fila (para isso, o Planejamento de carga);
  feriados não contam; em produção nenhum setor tem capacidade cadastrada — sem ela vale a bipagem (só o que é bipado; a baixa do Já
  cortado não conta); o roteiro das Estruturas de rolô só tem os setores de corte (a previsão supõe Montagem → Fechamento → Embalagem).

- **2ª PARTE (15/12/2026, a mesma versão `2026.12.15b` e o mesmo script) — O QUE FALTA, A BAIXA DA EMBALAGEM À MÃO E O AVISO DO
  ROTEIRO.** Pedido do cliente (15/12), na mesma Visão geral: *"e as contagens do que falta de cada um"* e *"a baixa da embalagem eu
  preciso fazer manual devido ainda não ter um computador na embalagem"*. Decisões dele: um "Dar baixa da embalagem" POR PARTE no
  Sincronismo por parte (a lista das peças da parte, desmarcando as que não foram embaladas), registrando como a bipagem (início e fim
  da Embalagem, com o nome e a hora), as etapas anteriores sem bipagem (Montagem, Fechamento) fechadas JUNTO, e *"a baixa da
  embalagem, pode ser por peça também"* (por etiqueta).
- **O CAMINHO DE CADA PEÇA** (`server/src/caminho-producao.js`, puro — a regra ÚNICA de "por quais setores a peça passa": a previsão,
  as contagens e a baixa contam as MESMAS etapas): o corte (o setor que corta cada coisa que a peça tem para cortar — `setoresDaBaixa`,
  a mesma regra da baixa do Já cortado) e, depois dele, até a Embalagem: o roteiro da Estrutura quando ele chega à Embalagem; senão os
  setores da fábrica que não são de corte (Montagem → Fechamento → Embalagem); roteiro só de células (PH50, PH25mm…) = a célula + a
  Embalagem (nunca um setor por onde a peça não passa). A Embalagem (`setorDaEmbalagem`): o setor de nome "Embala…" › o de status
  final › o último que não é de corte. A etapa Embalagem só está FEITA com a BAIXA da peça (a coluna Embaladas) — em produção o status
  do setor Embalagem («Em embalagem») NÃO é final e o fim dele na bipagem não dá baixa. Correção junto: a previsão usava o fluxo do
  pedido inteiro — com a 1ª etapa na Montagem, a peça de roteiro só de corte saía da conta; agora é peça a peça.
- **O QUE FALTA** (`previsao.js unidadesDoLote` → `contagens`; chave `falta` do lote): por parte (coluna "O que falta" do Sincronismo
  por parte), por rodada ("faltam N" em cada célula da previsão) e no pedido ("O QUE FALTA NO PEDIDO", em cima do Sincronismo): cortar
  o tecido, cortar os perfis, montar, fechar, embalar — só as etapas por onde as peças passam; no papel também. No PED-2026/0025 (cópia
  de produção, plano v3): 323 a cortar o tecido, 194 os perfis, 350 a montar, a fechar e a embalar; as rodadas somam o total.
- **DAR BAIXA DA EMBALAGEM** (`baixa-embalagem.js` puro · `baixa-embalagem-db.js` · tela `pcp/public/assets/js/producao-embalagem.js`
  — `window.PCPEmbalagem`, carregado antes de `producao.js`): o botão "Dar baixa da embalagem" de cada parte abre a lista das peças NÃO
  embaladas, todas marcadas (etiqueta, item, cômodo, medida, as etapas que faltam; "desmarcar todas"); o campo "Baixa da embalagem por
  etiqueta" (na Visão geral e no diálogo) aceita etiquetas digitadas ou bipadas — Enter acrescenta, o leitor de código de barras
  funciona. Antes de gravar, o RESUMO (`simular: true`): quantas peças, as etapas fechadas junto por setor, as puladas (já embalada,
  de outro pedido, etiqueta desconhecida, repetida). Grava numa transação, sob a MESMA trava por pedido da emissão e do Já cortado
  (`pcp:emissao:<pedido>`): em cada peça, as etapas do caminho sem fim recebem o início (se faltar) e o fim no mesmo instante, por quem
  deu a baixa, `*_manual`; a peça recebe a baixa (`conclusao` = hoje, `concluida_por`), o item é sincronizado e o status do item vai ao
  do último setor (como a bipagem); a dependência do roteiro NÃO é conferida (a baixa registra o que já aconteceu, como a do Já
  cortado); auditoria por peça (`embalagem.baixa_manual`). Repetir não muda nada (peça embalada = pulada). Depois da transação, os
  EFEITOS DA BIPAGEM, que saíram da rota `/bip` para `server/src/bipagem-efeitos.js` (a bipagem segue igual — só reorganizada): a saída
  de materiais no Compras na 1ª etapa da peça (idempotente por peça) e o ciclo do pedido no Comercial (outbox; EMBALADO quando o pedido
  inteiro fica embalado). **DESFAZER** (`POST …/baixa-embalagem/:id/desfazer` — logo depois de gravar e na lista "Baixas da embalagem
  dadas à mão"): volta EXATAMENTE o que aquela baixa gravou (`pcp_baixas_manuais.detalhe`: a etapa que ela criou é apagada, a que ela
  completou volta ao início/fim de antes, a peça é reaberta, o status do item volta se ainda é o que ela pôs) — nunca a etapa da
  bipagem nem a do Já cortado; o que mudou depois (outra baixa, a bipagem) fica. NÃO volta a saída de materiais no Compras nem o status
  do pedido no Comercial (a resposta diz, `fica.texto`).
- **ROTEIRO DE PRODUÇÃO** (aviso, sem mudar cadastro — `caminho-producao.js problemasDoRoteiro` puro, `roteiro-producao.js`,
  `bin/conferir-roteiros.js`): dependência circular, setor que não existe e roteiro que não chega à Embalagem (a bipagem recusa os
  setores que não estão nele), com a sugestão escrita ("«Corte Perfil» e «Corte Tecido RL» sem depender um do outro; «Montagem»
  depende dos dois; «Fechamento» depende de «Montagem»; «Embalagem» depende de «Fechamento»"). Na Visão geral do pedido afetado
  (`roteiro_producao`, as Estruturas agrupadas pelo mesmo problema) e na conferência do deploy (saída 0 nada · 1 há o que acertar ·
  2 erro). No cadastro de produção (retrato de 04/12): 34 Estruturas — 3 sem roteiro, 31 que a bipagem não segue até a Embalagem
  (26 com «Corte Perfil» ↔ «Corte Tecido RL» circular — numa delas, a Intermediária Bandô Vision 32mm — Lisa, o roteiro tem também a
  célula «PH50»: conferir —; as 4 PH 50mm e a PH 25mm sem a Embalagem), e as linhas cortina e fixa citando o setor «Corte», que não
  existe. As peças do PED-2026/0025 não estão ligadas às Estruturas (itens sem `produto_id`: a bipagem aceita qualquer setor nelas) — o
  aviso diz isso.
- **API (aditivo):** o lote ganha no FIM `falta {etapas[], total, partes[], rodadas[]}`, `roteiro_producao` e `baixas_embalagem[]`
  (fora do retrato do plano); o resto é byte a byte o de antes (provado no estado real: normal, `ao_vivo=1`, `ao_vivo=1&manter_tecido=1`).
  Rotas novas: `POST /api/pcp/pedido/producao/baixa-embalagem`, `GET …?pedido=` e `POST …/:id/desfazer` (`docs/API.md`). Banco (boot):
  `pcp_baixas_manuais` (pedido, tipo, descrição, peças, etapas, `detalhe` JSONB, por, em, `desfeita_*`) + índice por pedido.
- Provado no estado real (cópia `tmp_r4`, PED-2026/0025 v3, Comercial falso; 39 verificações): baixa da PARTE 3 desmarcando 2 → 36
  peças, 174 etapas fechadas à mão, as 6 etapas da bipagem/Já cortado intactas, as outras partes intactas, nenhuma etapa em célula,
  auditoria 36; Visão geral (embaladas 36, faltam 2) e próximo corte coerentes; repetir = 0 peças; por etiqueta (as 2 que faltavam +
  uma desconhecida, uma repetida e uma já embalada) → a PARTE 3 concluída para a Logística (`/api/integracao/pedidos`, 38/38);
  desfazer as duas = o banco igual ao de antes (2ª vez = 409); o pedido inteiro → EMBALADO no Comercial e desfeito de novo. Playwright
  1366 px (27): diálogo, resumo, gravar, desfazer, campo por etiqueta com Enter, o papel (O QUE FALTA impresso; botão e campo fora),
  0 erros de JS. `npm test` 395 (`caminho-producao` 5 e `baixa-embalagem` 5 — não rodam na 15b de antes —, `previsao` 9 — 3 falham nela).
- ⚠ **Para quem for mexer:** (a) "por quais setores a peça passa" é UMA regra (`caminhoDaPeca`) — previsão, contagens e baixa a
  usam; (b) efeito novo da bipagem entra em `bipagem-efeitos.js` (a baixa à mão o herda); (c) o desfazer reconhece o que a baixa
  gravou pelo instante dela (`fim = em`, o `now()` da transação, texto com a precisão inteira) — não arredonde esse campo; (d) chave
  nova do planejamento entra no FIM da resposta do lote e fora do retrato.
- ⚠ **Pendências (decisão/cadastro do cliente):** (1) o ROTEIRO das Estruturas (a lista da conferência) e o caminho das linhas cortina
  e fixa; (2) o status do setor Embalagem como FINAL (para a bipagem dar baixa — sem isso só a baixa à mão embala); (3) o desfazer não
  estorna a saída de materiais no Compras nem volta o status do pedido no Comercial (avisa); (4) a baixa à mão não confere a
  dependência do roteiro (decisão: registra o que já aconteceu).

## Estado (15/12/2026) — EM PRODUÇÃO desde 15/12/2026 14:26 (commit cb62c83, `aplicar-rodadas-so-o-que-falta.sh`, versão 2026.12.15a; cumulativo sobre a 14d): **AS RODADAS SÓ DO QUE FALTA CORTAR + CADA RODADA FECHA AS SUAS BARRAS**
Relato do cliente (15/12), no "2 Corte dos perfis" do PED-2026/0025 em produção: *"revise a parte do layout de corte de perfil pois
eu vi que a sequencia do corte esta embaralhada em algumas rodadas. e a rodada 4 nao esta aparecendo"* e *"o que já foi cortado nao
deve entrar nas rodadas, acredito que o problema seja esse"*. **Apurado (réplica com o estado de produção do pedido, código da 14d):**
(a) RODADA QUE SOME — no "Replanejar só os perfis" (T1b) a rodada que o papel do tecido numerava ficava na lista (`manter`) mesmo sem
nada a cortar; a página a numerava pela posição mas não a imprimia (RODADA 1…6 de 8 e depois RODADA 8 de 8 — no fixture é a 7; em
produção, a 4) e as etiquetas não a contavam ("Rodada 7 de 7" × "RODADA 8 de 8"); (b) SEQUÊNCIA EMBARALHADA — casados com o tecido, as
barras de TODAS as rodadas eram encaixadas numa sequência só: a barra do fim de uma rodada levava peças da seguinte e os "rolos à
frente" puxavam peças de outra rodada (a barra ficava com a rodada da 1ª peça): 7–12 peças por perfil cortadas fora da rodada do
tecido delas e 9 peças com rodadas DIFERENTES entre os perfis (22 com 2 rolos à frente); com "mostrar tudo", as barras já cortadas
(1–33) no meio das novas.
- **As rodadas contam só o que FALTA cortar** (`producao.js`): `rodadas[].numero` = 1, 2, 3… só na rodada com tecido, perfis ou peça
  fora do plano a cortar (ou que libera uma parte); `null` = nada a cortar. Os blocos da rodada contam só o que falta (faixa/barra
  `travada` fora); `partes[].corte` idem; `partes[].cortada_na_rodada` = a última rodada em que a parte ainda tem corte, **null** = a
  parte já está toda cortada (não ocupa rodada); `pecas[].rodada_do_corte` null = a peça já está toda cortada. **`numeracaoDasRodadas
  (rodadas)`** (exportada) é a regra ÚNICA do nº do papel — com `numero`, ele; plano emitido antes (sem `numero`) = a regra de então,
  com as `manter` — e vale na página, nas etiquetas (`sequencia-plano.js`), na conferência (`plano-emitido.js`), nos avisos do "só os
  perfis" (`producao-pedido.js`) e no `conferir-lista-materiais.js --lote`. O "só os perfis" deixou de marcar `manter`.
- **Cada rodada fecha as suas barras** (perfis casados com sequência por partes — `planoCasado`): o encaixe vai rodada a rodada (os
  `blocos` da rodada do grupo do tecido; os rolos à frente só da MESMA rodada); dentro da rodada, a ordem do tecido com a cabeça da
  peça puxando os demais perfis, como a 14a (nas duas ordens, `rolo` e `tecido`). As barras já cortadas vêm SEMPRE primeiro (à parte),
  com o nº do papel; as novas usam os números livres na ordem do plano — crescem na ordem impressa e nunca repetem o nº de uma cortada.
- **Página** (`producao.js`): com as rodadas numeradas, cada documento lista TODAS as rodadas com número ("RODADA k de N"; a que não
  tem corte daquele documento diz "SEM PERFIL"/"SEM TECIDO" e fecha); "só o que falta" tira o já cortado; sem a caixa ("mostrar
  tudo"), o já cortado vai num bloco **JÁ CORTADO** no FIM do documento (tecido e perfis), nunca no meio das rodadas; Separação com as
  partes já cortadas antes das rodadas; Visão geral e Montagem "Já cortada"; o painel da baixa lista todas as rodadas (a sem número
  como "Já cortada" — a marcação não se perde). `producao.js?v=20261215a`.
- **Etiquetas** (`sequencia-plano.js`): a rodada do Corte dos perfis é o nº do papel (`rodada_n`; `rodada_total` = rodadas numeradas);
  o já cortado vai para o fim, na ordem do papel.
- **Conferência**: "A NUMERAÇÃO DAS RODADAS mudou — agora N rodada(s), o papel tem M (PARTE x: rodada a → rodada b; …): só ganha número
  a rodada que ainda tem o que cortar…" (`diferencasDoPlano`) e o aviso do "só os perfis" (`notasDoTecidoMantido`) pedem os DOIS
  documentos de corte reimpressos; a frase do que cada rodada libera usa o nº do papel e não cita a rodada que saiu.
- **Custo** (fechar as barras por rodada): PED-2026/0025, "só os perfis" no estado real — ordem tecido 182 → 189 barras a cortar;
  por rolo com 0 rolos à frente 182 → 189; com 2, 180 → 185; com 3 (o padrão) 181 → 185. Os metros a mais voltam ao estoque como sobra (≥ a
  mínima); o retalho não sobe. Plano inteiro sem baixa (rolo/3): 319 → 337 barras (ordem tecido: 333 → 339).
- **Provas** (réplica com o estado de produção do PED-2026/0025, Núcleo v14.107; caminho do cliente: a baixa como está → "Replanejar
  só os perfis" → v3 → imprimir "só o que falta"; ordens tecido/0, rolo/0, rolo/2 e rolo/3): Corte do tecido e Corte dos perfis
  "RODADA 1 … 7 de 7" (a rodada interna 7, sem nada a cortar, saiu), FIM DA RODADA 1…7 nos dois, a mesma numeração na Visão geral,
  na Separação e na Montagem; nenhuma peça já cortada dentro de uma rodada (com "mostrar tudo": 27 linhas de tecido e 135 barras no
  bloco JÁ CORTADO, no fim); 0 peças com rodadas diferentes entre os perfis, 0 cortes fora da rodada do tecido, 0 nº de barra que
  desce; ordem tecido: 0 peças fora da ordem do Corte do tecido em cada rodada (em `rolo`, dentro do rolo, o melhor encaixe — como
  antes); etiquetas do Corte Perfil 194/194 na ordem do papel + 156 já cortadas no fim, "Rodada k de 7" = papel; Corte do tecido
  323/323 + 27; nada fora da folha A4, 0 erros de JS. Pedido SEM baixa (checkpoint do estado): plano emitido, texto dos 5 documentos
  e etiquetas idênticos byte a byte (fora a hora da emissão); plano de agora sem casar igual fora `rodadas[].numero`; pedido inteiro
  igual. `npm test` 365 (`test/rodadas-so-o-que-falta.test.mjs`: 8 casos — 7 falham na 14d).
- ⚠ **Para quem for mexer:** (a) o nº de rodada impresso é o de `numeracaoDasRodadas` — nunca a posição na lista nem o `n` interno;
  (b) bloco novo de rodada conta só o que falta (`travada !== true`); (c) encaixe novo de perfis casados por partes = bloco a bloco da
  rodada (nada atravessa rodada); (d) chave nova na rodada entra no retrato — pense em `diferencasDoPlano`.
- ⚠ **Pendências:** (1) o plano emitido ANTES desta versão segue com a numeração de então até reemitir ("Conferir com o plano de agora"
  diz); etiquetas já impressas com a rodada antiga: reimprimir as do que falta; (2) em `rolo` (o padrão), dentro do rolo vale o melhor
  encaixe da cabeça — a ordem EXATA das faixas é Parâmetros → "Na ordem EXATA do Corte do tecido"; (3) fechar por rodada custa barras
  (acima) — aproveitar a sobra do fim de uma rodada na seguinte embaralharia a rodada de novo (não feito); (4) o "só os perfis" mantém
  o tecido emitido: quando o nº das rodadas muda, o papel do tecido precisa ser reimpresso (o aviso diz).

## Estado (14/12/2026) — EM PRODUÇÃO desde 14/12/2026 17:03 (commit 104d53d, `aplicar-corte-na-ordem-do-tecido.sh`, versão 2026.12.14a): **O CORTE NA ORDEM DO TECIDO + IMPRIMIR SÓ O QUE FALTA** (leva os limites por perfil e o replanejar depois do já cortado) — a 2026.12.14b (etiquetas só das peças que ainda não foram baixadas) em produção desde 14/12/2026 20:25 a ficha de instalação para imprimir (2026.12.14c) em produção desde 14/12/2026 20:47 e, no deploy da 2026.12.15a, o cliente e o endereço da instalação nela (2026.12.14d, último item)
Pedido do cliente (14/12), com o PED-2026/0025 já em corte (rolos R-0006 e R-0019 e as rodadas 1 e 2 dos perfis cortados):
*"gerar o plano para impressão somente do que falta e, em vez de rodadas, sair na sequência de corte dos rolos, lembrando do corte
das cabeças das peças: se bandô, os demais perfis seguem a sequência; se trilho plus, os demais seguem (...) preciso
prioritariamente gerar o novo plano de corte com a sequência dos tecidos para descer para a produção e conseguir casar as
peças."* Um deploy, três entregas:
- **Imprimir só o que falta** (página `producao.js`: `soOQueFalta`, `semOJaCortado`, `notaDoJaCortado`): no Corte do tecido e no
  Corte dos perfis o rolo/faixa e a barra já cortados (`travada`) e a peça fora do plano já cortada saem do papel (contas e
  números recontados só com o que falta); a nota "SÓ O QUE FALTA CORTAR" diz o que ficou de fora; a caixa `#cx-so-falta` (só na
  tela) mostra tudo. Sem nada cortado, ou com a caixa desmarcada, o documento é byte a byte o de antes (7/7 documentos × 911c45c,
  nas duas situações). É só a página: o lote, o retrato e a emissão não mudam.
- **Perfis na ordem EXATA do tecido** (`producao.js sequenciaDoTecido`; parâmetro `perfis_casados_ordem: 'rolo' | 'tecido'`, padrão
  `'rolo'` = o de antes; 422 com outro valor; Parâmetros → "A ordem das peças nos perfis casados"): com os perfis casados ligados,
  TODOS os perfis cortam as peças na ordem do documento Corte do tecido — o tecido já cortado com perfis por cortar primeiro,
  depois rolo → faixa → peça —, sem o melhor encaixe dentro do rolo e sem adiantar peça de outro rolo (`perfis_casados_janela`
  não vale); a barra fecha onde a peça seguinte não cabe e pode passar de um rolo ao seguinte. Lote: `perfis_casados.ordem:
  'tecido'` (chave só nesse modo; `puxadas` 0). Documento: quadro "NA ORDEM DO TECIDO" e a linha no COMO FAZER; o quadro "A
  SEQUÊNCIA" sai (a cabeça não ordena as peças). Sem a opção: lote, retrato, linhas planejadas, custo e comparação byte a byte os
  da 911c45c (420/420).
- **Leva junto:** a sobra mínima e a perda tolerável POR PERFIL (seção abaixo, a antiga "2026.12.12c") e o replanejar depois do já
  cortado — T1a (`pcp_tecido_descontado` no boot: o já cortado que saiu do rolo não é reservado de novo; a chave do rolo a comprar
  com o tecido; a baixa do corte com a versão e só as mudanças, sob a trava da emissão; liberar o "marcou errado"; peça fora do
  plano já cortada; barra em uso), T1b (as barras cortadas seguem o material de agora e ficam com o nº do papel; rodada válida; o
  "só os perfis" com o tecido emitido, sem recusar a ordem mudada) e o ajuste T1 (`pecasProtegidas`; rodada travada desmarcada =
  422) — detalhe em `docs/API.md` (corte-feito, emitir, sobra, baixa-pedido).
- Provado na réplica com o estado de produção do PED-2026/0025 (Núcleo v14.107): pedido inteiro + ordem do tecido → reemitir →
  Corte do tecido 22 folhas e Corte dos perfis 16 folhas A4, sem "RODADA", nada já cortado como "a cortar" (as 13 faixas e as 135
  barras fora; 323 peças de tecido e 185 barras a cortar), em cada perfil as peças na ordem do tecido (776 peça × perfil
  conferidas), cortes nas barras + já cortados = cortes das peças (776 + 624 = 1.400), nada fora da folha; por rodadas de parte
  também. Custo: 185 barras a cortar contra 181 na ordem por rolo (Bandô, Base, Rolete e Tubo 32: +1 cada). `npm test` 318.
- ⚠ **Para quem for mexer:** (a) a ordem do tecido é a de `gruposDoTecido` — a MESMA travessia do documento Corte do tecido: se a
  ordem do documento mudar, os perfis mudam junto; (b) "só o que falta" é filtro da PÁGINA (o servidor devolve tudo): documento
  novo de corte que precise dele entra no `RENDER` com `soOQueFalta`; (c) as etiquetas saem para todas as peças, inclusive as
  já cortadas — a não ser com a caixa "só as peças que ainda não foram baixadas neste setor" (2026.12.14b, abaixo).
- ⚠ **Pendências:** os valores dos limites por perfil (nenhum nasce cadastrado); o aviso "Divisão à mão — … fixada(s) no rolo
  R-0006 pedem … m" sai também quando o rolo é o já cortado (Visão geral e Lista de compra; não muda o plano); a ordem do tecido
  custa algumas barras (o PCP escolhe nos Parâmetros).
- **2026.12.14b — EM PRODUÇÃO desde 14/12/2026 20:25 (commit 7878c82, `aplicar-etiquetas-so-o-que-falta.sh`): ETIQUETAS SÓ DAS PEÇAS QUE
  AINDA NÃO FORAM BAIXADAS.** Pedido do cliente (14/12): *"na impressão das etiquetas, imprimir somente as que não foram baixadas na
  produção dos planos de corte"*. Aba Etiquetas → "Imprimir só uma parte" → caixa **"só as peças que ainda não foram baixadas neste
  setor"** (desmarcada = nada muda): a mesma mecânica do `nao_impressas`, POR SETOR — fica de fora a peça com a etapa CONCLUÍDA
  naquele setor (`pcp_peca_etapas.fim`: a baixa do corte do lote ou a bipagem do fim); combina com os outros filtros; numeração da
  impressão completa; não emite plano. Servidor: `etiquetas-selecao.js` (`lerSelecao` aceita `nao_baixadas`; `aplicarSelecao` →
  `ja_baixadas`; `baixasPorPeca`/`foiBaixada`), `etiquetas.js dadosEtiquetas({ baixas })` (só a prévia e a seleção com a caixa
  leem as etapas — sem a caixa a etiqueta não ganha chave nenhuma) e a rota (`selecao.nao_baixadas`, `selecao.ja_baixadas`, 422
  "já foram baixadas"); tela: `etiquetas-selecao.js` (`naoBaixadas` no filtro), `etiquetas.js` (a caixa, "N peça(s) já baixada(s)
  neste setor" no cartão, coluna "Baixa neste setor" na lista). Provado no estado real do PED-2026/0025: sem a caixa, 14 saídas
  byte a byte as da 14a (fora o `baixada` da prévia); com ela, Corte Perfil 194 de 350 e Corte Tecido RL 323 de 350, as baixadas =
  as do banco, posição/HTML iguais aos da impressão completa, nada emitido (API 30); navegador 22. `npm test` 324.
- **2026.12.14c — EM PRODUÇÃO desde 14/12/2026 20:47 (commit a0ca811, `aplicar-ficha-de-instalacao.sh`, cumulativo sobre a 14b): FICHA DE INSTALAÇÃO PARA IMPRIMIR.**
  Pedido do cliente (08/12 e 14/12: *"agora da ficha de instalação preciso finalizar o layout para imprimir o quanto antes"*). O 4 ·
  Entrega e instalação ganha, acima de cada grupo de peças, a linha com TUDO o que a venda preencheu — trazido da trilha T4 por
  cherry-pick (`b764295`/`206c7b1`/`15c93ec`): `especificacao-peca.js` (puro; paridade com o `opcoes-da-peca.ts` do Comercial por fixtures),
  `especificacao-pedido.js` (`comEspecificacao`: `pecas[].especificacao` no `GET /pedido/producao`, calculada na hora, FORA do
  retrato do plano — "Conferir com o plano de agora" não muda), `produtos-client.buscarRotulosDasOpcoes` (nomes das opções do
  Núcleo). LAYOUT (decisão conservadora): campo vazio ou ZERO não sai ("Afastamento: 0" saía em 154 das 350 peças do 0025), Sim/Não
  com maiúscula, nenhum código ou "true" cru; cada "rótulo: valor" inteiro numa linha (`.par`), a observação numa linha própria
  (`.obs`); o cômodo (ou o pedaço que cabe numa folha) com a especificação nunca dividido entre folhas (`tbody.blk`). O recarregar
  do pedido da T4 NÃO veio (fica para depois). Provado no estado real do 0025: o lote sem a chave = a 14b byte a byte (emitido,
  ao vivo, só os perfis); PDF A4 35 folhas, nada fora da folha, 108 blocos e nenhuma especificação partida, 0 erros de JS.
  `npm test` 342.
- **2026.12.14d — EM PRODUÇÃO desde 14/12/2026 21:20 (commit a210b79, `aplicar-ficha-de-instalacao-cliente.sh`, cumulativo sobre a 14c): O CLIENTE E O ENDEREÇO DA
  INSTALAÇÃO.** Pedido do cliente (14/12): *"esqueci de pedir uma coisa, na instalação, precisa ter os dados completos do cliente,
  endereço de instalação e etc"*. No 4 · Entrega e instalação, logo depois do bloco de identificação (na 1ª folha, também ao
  imprimir uma parte só; `section.ci`, nunca dividido), o quadro **CLIENTE E ENDEREÇO DA INSTALAÇÃO**: nome e nome fantasia,
  CPF/CNPJ, telefone e alternativo, e-mail, o contato no local (nome, cargo, celular, e-mail), o **endereço da instalação** pela
  regra do PDF do pedido do Comercial (`enderecoEntrega` › o do cadastro; o quadro diz de onde veio), o empreendimento e a
  unidade com o endereço dele, o consultor, a entrega prometida (`pcp_pedido_info.data_entrega`) e as observações do pedido.
  `cliente-instalacao.js`: lê o `GET /pedidos/:id` do Comercial NA HORA (a chamada da liberação; `comercial-client.chamar` ganhou
  `timeoutMs` — aqui 3 s), em paralelo com o plano, cache em memória de 60 s por pedido (a falha, 15 s; só o que o quadro usa),
  **nada gravado no banco**; a rota acrescenta `cliente_instalacao` depois do plano (fora do retrato). Sem o Comercial (fora, sem
  a chave, pedido sem `comercial_id`): o nome, a entrega e as observações guardados + "Dados completos do cliente indisponíveis
  agora — confira o endereço no pedido antes de sair". Provado no estado real do 0025 com um Comercial falso no formato do
  `findPedido`: API 35 (o lote sem a chave = a 14c byte a byte), tela/papel 38 (quadro inteiro na 1ª folha, 35 folhas A4, 0 erros
  de JS). `npm test` 357. ⚠ **Para quem for mexer:** o dono dos dados do cliente é o Comercial — não grave endereço/telefone
  aqui; campo novo no quadro = `extrairDoPedido` (o que o cache guarda) + `quadroDaInstalacao` + `quadroDoCliente` (página).

## Estado (12/12/2026) — vai no deploy da 2026.12.14a (`aplicar-corte-na-ordem-do-tecido.sh`): **SOBRA MÍNIMA E PERDA TOLERÁVEL POR PERFIL**
Decisão do cliente (12/12), revisando o lote do PED-2026/0025: *"sim quero um limite de sobra por perfil, preciso dessa lista dos
perfis nos parâmetros para definir a sobra mínima de cada um além da porcentagem de perda tolerável."* A **perda tolerável** é o
TETO da perda do perfil — a ponta da barra, a serra e os retalhos (o que NÃO volta ao estoque) — em % do comprimento das barras
dele. A arrumação especial dos perfis (casar com o tecido, a ordem para a serra, a mesma sequência pelo perfil-guia) só vale para
o perfil enquanto ele fica dentro do teto. Publicada na 2026.12.14a (`aplicar-corte-na-ordem-do-tecido.sh`); sem migration; não muda
preço, tecido nem o plano emitido; **sem nenhum limite cadastrado o plano sai byte a byte o da 12b**. Revisão adversarial de
14/12 corrigida na mesma entrega (abaixo).
- **Cadastro** (`estrutura-peca.js`): `producao_cfg.perfis_limites` = `{ <chave do material da barra, chaveMaterial>: { nome,
  sobra_minima_cm (0–600; null = a geral, consumo.sobra_minima.perfil_cm), perda_max_pct (0–100, até 2 casas decimais —
  `CASAS_DO_TETO`; null = sem teto) } }` — `limitesDosPerfis` saneia (até 200 perfis; os dois vazios = o perfil sai; teto gravado
  à mão com mais casas vale arredondado a 2), `conferirLimitesDosPerfis` diz o campo errado e `juntarLimitesDosPerfis` junta só
  os perfis enviados (`null` tira). `PUT /api/pcp/producao/cfg {perfis_limites}`: fora da faixa, ou teto com 3 casas ou mais =
  422 `{codigo: 'parametro_invalido', dados: {campo: 'perfis_limites.<chave>.sobra_minima_cm' | '….perda_max_pct'}}`; sem a
  chave no corpo os limites gravados ficam. `GET` devolve `perfis_limites[]` (`producao.js perfisParaOsLimites`): os materiais
  de barra das Estruturas ativas (com o comprimento da barra do cadastro), os dos planos emitidos recentes (a última versão de
  cada pedido, os 20 mais novos; o perfil separado por cor conta no material dele) e os que já têm limite —
  `{chave, material, origem: estrutura|plano|parametro, estruturas, barra_m, barras_m[], limite, ultimo_plano {pedido, versao,
  quando, barras, perda_pct, perda_m, menor_perda?}}`; falha ao ler os planos = a lista sai sem a perda.
- **O plano** (`montarProducao`, puro): a **sobra mínima do perfil** vale no lugar da geral em tudo (a arrumação sem retalho —
  que passa a valer também quando só algum perfil tem sobra mínima —, o retalho no papel, o que volta ao estoque, o custo real).
  O **teto** entra depois da escolha entre casado / ordem para a serra / sequência (`comTeto`): a perda das barras A CORTAR
  (`perdaDasBarras` — a MESMA conta do papel, `contaDasBarras` da página, com 1 casa: é a perda como o papel a imprime que se
  compara com o teto) acima do teto → o perfil volta ao **encaixe de menor perda** (o melhor encaixe ou ele sem retalho, o de
  menor % — `menorPerdaDe`/`perdeMenosQue`), sem ordem imposta, **só quando ele perde MENOS nesse %** (`trocaPelaMenorPerda`;
  com o mesmo % ou maior o perfil fica na arrumação e o documento diz "nenhum encaixe deste perfil perde menos"); o
  **perfil-guia** da mesma sequência acima do teto → a sequência é REFEITA a partir do encaixe de menor perda dele e os outros
  seguem nesse encaixe (`guia_refeita`); se nem o de menor perda cabe no teto, fica ele e o documento avisa. As barras já
  cortadas (travadas) não mudam e não entram na conta. As contas "o que casar custou" (`barras_sem_casar`) e "o que a ordem para
  a serra custou/ganhou" (`barras_sem_com_teto`, `trocas_sem_com_teto`) comparam planos com o mesmo teto.
- **Lote** (chaves aditivas, só com limite): `perfis[].limites {sobra_minima_cm, sobra_minima_origem: perfil|geral, teto, perda,
  perda_m, barras_a_cortar, arrumacao: casado|serra|sequencia|melhor_encaixe|menor_perda, arrumacao_especial?, perda_especial?,
  guia_refeita?, deixou?: ordem_dos_rolos|sequencia|ordem_de_medida|ordem_para_a_serra, acima_do_teto, motivo}`;
  `sequencia_dos_perfis.fora_pela_perda[]`; `serra_dos_perfis.{fora_pela_perda[], na_ordem, barras_sem_com_teto,
  trocas_sem_com_teto}` (com a ordem para a serra aplicada e algum perfil fora dela pela perda; `na_ordem` 0 = a ordem para a serra
  não vale neste plano); `retalho_dos_perfis.por_perfil[]`; aviso "PERDA DO PERFIL «X»: …" (Visão geral e Corte dos perfis;
  também a **Montagem** quando o perfil deixou uma ordem COMUM — a dos rolos do tecido, a sequência ou a ordem de medida da ordem
  para a serra pela medida, que o papel diz ser a de todos os perfis). O motivo imprime o teto com as casas que ele tem ("acima do
  teto de 2,55%"). `linhasPlanejadas`: sobra mínima e teto no detalhe da linha do perfil. `custoDoPedido`: o retalho pela sobra do
  perfil (e `parametros.sobra_minima_por_perfil`). `diferencasDoPlano` — só quando o plano DAQUELE perfil muda (cortes, ordem,
  retalho, arrumação ou acima/dentro do teto): "Os limites do perfil X mudaram: sobra mínima a → b cm · perda tolerável x → y%
  (agora no encaixe de menor perda | de volta à arrumação do plano | ACIMA do teto — o documento avisa | dentro do teto)" — a
  sobra só quando um dos lados é a PRÓPRIA do perfil ("50,0 (a geral) → 600,0 cm"); a sobra mínima GERAL que mudou o plano de
  um perfil com limite é dita uma vez: "A sobra mínima geral dos perfis mudou: 50,0 → 80,0 cm (vale para os perfis sem sobra
  mínima própria)".
- **Telas**: Planejado × consumido → **Parâmetros** → cartão **"Perfis — sobra mínima e perda tolerável"** (`#pc-perfis-limites`,
  `producao-cadastros.js`): a lista, o comprimento da barra, os dois campos (o padrão no placeholder: "50 (geral)", "sem teto";
  teto com até 2 casas — 3 casas a tela recusa) e a perda no último plano emitido; **"Salvar os limites dos perfis"** manda só as
  linhas mexidas (o "Salvar parâmetros" geral não mexe nelas). Os três botões de salvar dos Parâmetros (gerais, caminhos das
  linhas, limites dos perfis) redesenham a tela: o que estava DIGITADO e não salvo nos outros cartões volta para a tela, marcado,
  e o aviso diz que ainda não foi salvo (`pcdDigitadoFora`/`pcdDevolverDigitado`). **Corte dos perfis** (`producao.js` da página):
  coluna Perda (com o teto) no Resumo por perfil, quadro **PERDA TOLERÁVEL**, a exceção nos quadros CASADOS COM O TECIDO / A
  SEQUÊNCIA / ORDEM PARA A SERRA (pela medida e reordenada — "não vale neste plano" quando nenhum perfil ficou nela) / SOBRA
  MÍNIMA e no COMO FAZER, a sobra do perfil no cabeçalho dele; com barras já cortadas o teto sai ao lado da perda das barras A
  CORTAR. **Visão geral**: tabela "Perfis do pedido — sobra mínima e perda" (com barras já cortadas: a perda das barras a cortar
  ao lado da do perfil inteiro, a Situação pela mesma conta; todas cortadas = "todas as barras já cortadas"). O teto sai com as
  casas que tem (`tetoBR`); a perda, com 1 (`pctBR`). **Custo real**: a sobra de cada perfil na explicação. **Manual**: dois itens.
- **Revisão adversarial (14/12, antes da publicação — 7 achados, todos reproduzidos; corrigidos na mesma entrega):** (R01) a
  "menor perda" era medida em METROS e o teto em % — o perfil saía da arrumação e ficava com o % maior (5.760 perfis com teto 0:
  132 com o % pior, 181 com o mesmo; o texto dizia "a perda seria de 2,1% … voltou ao encaixe de menor perda (2,2%)") → agora
  pelo % do papel, e só troca quando perde menos (0 de 5.760); (R02) testes que passavam sem provar: o pedido sintético não tinha
  margens (perda 0) e os blocos condicionais nunca entravam; as duas mutações do revisor ("acima do teto" sempre falso; a
  conferência sem o retalho) passavam a suíte inteira → margens no pedido sintético, asserções incondicionais, e a perda
  comparada com a `contaDasBarras` lida do próprio arquivo da página; (R03) Visão geral com barras já cortadas: "Perda 1,8% ·
  Teto 1,7% · dentro do teto" → a perda das barras a cortar ao lado; (R04) "Os limites do perfil X mudaram: sobra mínima 50 → 80"
  quando só a GERAL mudou → a frase da sobra geral; (R05) teto 2,55 impresso "2,6" ("a perda seria de 2,6% — acima do teto de
  2,6%") → impresso como foi digitado, até 2 casas; (R06) cada botão de salvar dos Parâmetros descartava, sem aviso, o digitado nos
  outros cartões → devolvido à tela, marcado; (R07) ordem para a serra: no modo reordenado o quadro seguia dizendo "ordenadas para
  a serra" sem a exceção, e na ordem de medida o perfil que saía não avisava a Montagem → a exceção nos dois modos, "não vale neste
  plano" sem nenhum perfil nela, as trocas comparadas com o plano do mesmo teto, e a Montagem avisada na ordem de medida.
- Provado: `npm test` **298** (`test/perfis-limites.test.mjs`, **22** casos); mutações (15, numa cópia inteira da worktree, a
  suíte inteira a cada uma): as duas do revisor e outras 12 pegas — a escolha do % no ponto de troca (R01), a frase da sobra
  geral (R04), o teto com 1 casa no motivo, no cadastro e na página (R05), a Montagem na ordem de medida (com e sem a mesma
  sequência), o `fora_pela_perda`, as trocas sem o mesmo teto, o `deixou` (R07) e o "acima" na mesma arrumação —; a 15ª (a escolha
  entre o melhor encaixe e ele sem retalho medida em metros) é equivalente: os dois candidatos têm o mesmo número de barras (a
  arrumação nunca tirou barra em 400 mil sorteios), e aí metros e % ordenam igual. Identidade byte a byte com a 12b (add3038), sem
  limite cadastrado: 420/420 (14 pedidos × 11 conjuntos de parâmetros × por partes / pedido inteiro, com e sem barras travadas: o
  lote, o retrato, as linhas planejadas, o custo e a comparação) + 576/576 com margens (12 sementes × 2 margens × 6 modos × por
  partes / pedido inteiro × com e sem barras travadas) + o PED-2026/0025 na réplica (dados de 04/12, Núcleo v14.108 — o lote inteiro
  igual, 1.026.666 bytes sem o `gerado_em`, com as baixas do corte da prova abaixo). Fuzz de 400 planos com limites aleatórios (e
  outro com tetos de 2 casas): 0 exceção, invariantes certos. Réplica, PED-2026/0025: ordem para a serra pela medida SEM a mesma
  sequência, teto 0 nos perfis (pela API) — 6 saem, todos com "NÃO segue a ordem de medida dos outros perfis" e o aviso na Montagem
  (24 verificações); páginas de verdade (Playwright): teto 2,15 e ordem para a serra pela medida / reordenada — com um perfil na
  ordem e com nenhum ("não vale neste plano") — **24/24**; barras já cortadas + teto (v1 → baixa → v2) e a sobra geral na
  conferência (v3) **19/19**; Parâmetros (o digitado preservado nos dois sentidos, 2,55 aceito, 2,555 recusado) **16/16**; casados
  com o tecido + teto (papel A4) **11/11** — 0 erro no console. Roteiros no scratchpad da sessão (não versionados).
- ⚠ **Para quem for mexer:** (a) a chave do limite é o MATERIAL da barra sem a cor (`chaveMaterial`): com as barras separadas por
  cor, "Bandô Vision — Branco" usa o limite do "Bandô Vision"; (b) a perda é a conta do PAPEL — o teste "perda = papel" lê
  `decimos`/`contaDasBarras`/`somaDasContas`/`perdaPct` do arquivo da página (`pcp/public/assets/js/producao.js`) e compara com
  `perdaDasBarras`: mudou um lado, o teste acusa; (c) arrumação nova dos perfis entra ANTES do `comTeto` (senão ela escapa do
  teto) — e se ela for uma ordem COMUM a todos os perfis, entra em `ORDENS_COMUNS` (o aviso vai à Montagem); (d) "menor perda" é
  sempre no % do papel, o mesmo do teto — nunca em metros; (e) sem limite, nada pode mudar no lote: confira a identidade byte a
  byte contra a versão anterior.
- ⚠ **Pendências (decisão do cliente):** os VALORES (nenhum perfil nasce com limite); plano já emitido não muda sozinho (conferir
  e reemitir); renomear o material em "Materiais das estruturas" não leva o limite — ele aparece na lista como "limite gravado — o
  perfil não está mais nas Estruturas" (o mesmo acontece hoje com o perfil-guia); com o teto de 1% o Bandô Vision do PED-2026/0025
  não cabe nem no encaixe de menor perda (1,1%). Escolhas desta revisão, fáceis de trocar: o teto aceita até 2 casas
  (`CASAS_DO_TETO`; a alternativa era aceitar só 1) — a decisão compara com a perda COMO O PAPEL A IMPRIME (1 casa), então a
  2ª casa só aparece no papel: 2,55 decide como 2,5 (perda impressa 2,5% = dentro; 2,6% = acima), nunca "2,6% dentro do teto";
  na ordem para a serra pela medida SEM a mesma sequência o perfil que sai também avisa a Montagem (`ordemComumDaSerra`; o papel
  diz que todos os perfis cortam nessa ordem). Antigo (12b), não mexido: a
  conferência não acusa a sobra mínima GERAL que mudou só o retalho de perfis SEM limite (sem nenhum limite, a conferência é a de
  antes). Versão: publicada como 2026.12.14a (os `?v=` de `producao.js`, `producao-cadastros.js`, `manual.js` e `custo-real.js` em
  `20261214a`).

## Estado (12/12/2026) — EM PRODUÇÃO desde 12/12/2026 12:01 (commit dccdcda, `aplicar-perfis-casados.sh`, versão 2026.12.12a; a revisão 2026.12.12b — `aplicar-perfis-casados-revisao.sh` — em produção desde 12/12/2026 18:59, commit add3038, no fim desta seção): **OS PERFIS CASADOS COM O TECIDO + BAIXA POR ROLO E POR BARRA + REPLANEJAR SÓ OS PERFIS**
Relato do cliente (12/12), com o PED-2026/0025 (fotos das fichas e o PDF do Corte do tecido v12): *"tivemos uma falta de
«casamento» entre o corte de tecidos e o corte dos perfis (…) duas fichas concluídas de corte de tecido, rolo 19 e rolo 6 (…) se os
perfis não estiverem cortados a montagem não consegue montar a peça cortada pelo tecido (…) dar baixa nessas peças já produzidas
(…) replanejar o corte dos perfis para casar com o corte dos tecidos (…) os perfis já cortados se mantêm inalterados"*. (A altura
do sheer já tinha sido acertada em outra conversa: (altura + folga do tubo) × 2, 08/12.) **Apurado:** o tecido sai rolo a rolo (o
plano por rolo físico do Núcleo) e os perfis na sequência do perfil de cima: das 32 peças com o tecido cortado (R-0006, R-0019)
só 8 tinham os perfis nas barras 1–14 cortadas; para liberar cada rolo de tecido eram precisas de 24 a 77 barras de Bandô Vision.
- **`producao.js`** (puro — `test/perfis-casados.test.mjs`, 7 casos): `sequenciaCasada({grupos, medidas, niveis, utilCm, serraCm,
  janela})` — a ordem das peças pelos ROLOS do tecido (rodada → tecido → largura → rolo → faixa; depois as peças sem rolo da
  rodada): por grupo e por nível (o perfil de cima), o melhor encaixe das peças do rolo e a sobra das barras completada com peças
  de até `janela` rolos À FRENTE (nunca para trás); o grupo 0 = as peças com o tecido JÁ CORTADO e perfis por cortar. Todos os
  perfis cortam nessa sequência (um bloco só — a barra pode passar de um rolo ao seguinte; a rodada da barra é a do rolo).
  `barras[].tecido {chave, rotulo, rodada, rolo_n, rolo_codigo, largura_rolo, cortado?, sem_rolo?}`; lote: `perfis_casados
  {ligado, janela, puxadas, rodada_atual, tecido_cortado, grupos[], barras, barras_sem_casar, trocas_de_medida, trocas_sem_casar}`
  (`barras`/`barras_sem_casar` contam só as barras planejadas agora — sem as travadas). Ligado, a ordem para a serra não se
  aplica (`serra_dos_perfis.ligada: false`). Parâmetros `perfis_casados_com_tecido` (padrão **ligado**) e `perfis_casados_janela`
  (0–10, padrão 3; 422 fora). Medido (PED-2026/0025 reconstruído do PDF, simulação): 317 barras contra 311 (+2%); cada rolo
  libera a montagem com ~5 barras de Bandô Vision.
- **Baixa por ROLO e por BARRA** (`corte-feito.js`, `corte-feito-db.js`): marcas `tecido.rolos` (chave `chaveDoRolo`: o código do
  estoque em maiúsculas, senão `"<largura>|<n>"`) e `perfis.barras` (`{perfil: [n]}` — os números da versão em vigor); a peça
  tem baixa nos perfis só com TODAS as barras dela (em todos os perfis) marcadas ou travadas; `travadoDoPlano` trava exatamente
  essas barras e as faixas dos rolos marcados; `situacaoDaBaixa` devolve `rolos[]` e `perfis[]`; 422 para rolo/perfil/barra fora
  do plano em vigor.
- **Replanejar só os perfis** (`producaoDoPedido(…, {manterTecido})`, `plano-emitido.js tecidoEmitidoServe`): o plano de agora com o
  TECIDO DA ÚLTIMA EMISSÃO copiado inteiro (`montarProducao({tecidoEmitido})` — a faixa com peça cortada fica `travada`); a lista
  vai ao Núcleo SEM os rolos do estoque e o plano do tecido que volta é descartado; `tecido_mantido {versao}` no lote; 409
  `tecido_nao_serve` (peça entrou/saiu, medida, coleção ou cor mudou) e `sem_plano_emitido`. Rotas: `GET /pcp/pedido/producao?
  ao_vivo=1&manter_tecido=1` (`emissao.manter_tecido`), `POST /pcp/pedido/producao/emitir {manter_tecido: true}` (o motivo ganha
  "[só os perfis replanejados — o tecido da versão N foi mantido como estava]"; auditoria `producao.emitir.vN.so-perfis`). A trava
  do corte começado não dispara (o tecido não muda); as reservas de rolos ficam as mesmas.
- **Telas:** Visão geral → Já cortado: os ROLOS (caixas) no bloco do tecido e as BARRAS de cada perfil ("1 a 14, 16") no bloco
  dos perfis; botão **"Replanejar só os perfis (o tecido fica como está)"** (também no quadro do plano emitido); o quadro da
  comparação diz "SÓ OS PERFIS". Corte dos perfis: a divisória "peças do rolo N · R-00xx" antes das barras de cada rolo e o
  aviso **CASADOS COM O TECIDO**. Parâmetros: "PERFIS CASADOS COM O TECIDO" e "Rolos à frente que podem completar a barra".
- Provado: `npm test` 271; réplica com os cadastros de produção e o Núcleo local (`scratchpad/casar/e2e-casar.mjs`, não
  versionado): emitir v1 pela sequência de hoje → baixa por rolo e barra (e as três recusas 422) → prévia "só os perfis" (tecido
  igual, sem trava, peças do rolo cortado primeiro, barras 1–3 intactas) → emitir v2 (tecido da v2 = o da v1) → 409 com a medida
  mudada e sem emissão. **Não provado no navegador.**
- ⚠ **Para quem for mexer:** (a) a ordem das barras de um perfil continua CONTRATO com a bancada (a mesma sequência em todos os
  perfis) — o casado só muda QUAL é a sequência; (b) a baixa por barra usa os números da versão EM VIGOR: reemitir antes de dar
  baixa muda os números; (c) "manter o tecido" nunca pode chamar o `tecidoDoQueFalta` nem juntar faixas travadas (o tecido já vem
  inteiro da emissão); (d) `pcp_config.valor` é TEXTO — script que mexer no `producao_cfg` faz `(valor::jsonb || …)::text`.
- ⚠ **Pendente (decisão do cliente):** a ordem para a serra (medidas iguais seguidas, 11/12) e o casamento com o tecido disputam a
  ordem; com o casado ligado vale o casado (dentro de cada rolo as medidas iguais ficam juntas). Mais trocas de medida no batente
  (na réplica, 68 × 40).
- **Revisão (2026.12.12b — em produção desde 12/12/2026 18:59, `aplicar-perfis-casados-revisao.sh`):** revisão adversarial feita enquanto a 12a
  ia ao ar — baterias de 220 + 3 × 200 pedidos sintéticos no formato do PED-2026/0025 com o ciclo do cliente (v12 → baixa por rolo e
  barra → só os perfis → baixa → só os perfis) e o e2e no banco (emissão pelo código anterior, baixa, só os perfis). No modo POR
  PARTES (o do PED-2026/0025) nada de errado na sequência nem nas barras cortadas. Corrigido:
  (a) **rodada do tecido já cortado** (`planoCasado`): a rodada atual contava só os grupos sem as peças do tecido cortado — com
  todos os rolos de uma rodada cortados, as barras dessas peças saíam com a rodada SEGUINTE (o FIM DA RODADA não liberava a parte
  delas). **Transição** (`comRodadaDoRolo`): barra TRAVADA do tecido cortado vai para a menor rodada entre a dela e a dos rolos das
  peças dela — o plano emitido pela 12a com o rótulo errado é replanejado sem mudar o nº das barras cortadas (num plano da 12b as
  duas coincidem);
  (b) **sem rodadas (sequência "pedido inteiro"), casado ou não** (`comTravadas`, `travadasPrimeiro = !porRodadas`): o
  replanejamento com barras já cortadas ordenava as barras pela "rodada" (a menor parte de cada barra — não é a ordem do corte):
  as cortadas mudavam de nº e as novas perdiam a MESMA sequência entre os perfis (o defeito vinha do "Já cortado" de 11/12: 51 de
  60 pedidos simulados). Agora as cortadas primeiro, na ordem do plano emitido; as novas na ordem do plano;
  (c) **"só os perfis" com a ordem das partes (ou a sequência do corte) mudada depois da emissão**: o tecido copiado tinha as
  rodadas da ordem antiga e o resto do documento as da nova — agora 409 `tecido_nao_serve` com `dados.ordem_mudou: true`
  (`plano-emitido.js ordemDoCorte`, comparada em `producao-pedido.js` depois de montar).
  Provado: `npm test` 276 (perfis-casados 12: os testes 9–12 falham no código da 12a); baterias 0 falhas; e2e no banco ✓
  (`rodada_atual` 1). ⚠ **Para quem for mexer:** a ordem das barras de um perfil com travadas é contrato com a bancada — com
  rodadas, pela rodada (as cortadas antes das novas da mesma rodada); sem rodadas, as cortadas primeiro, na ordem emitida. A
  rodada de uma barra sem rodadas é só informação (a menor parte dela), nunca chave de ordenação.

## Estado (11/12/2026, 2ª entrega) — PENDENTE DE DEPLOY (`aplicar-baixa-do-corte.sh`, versão 2026.12.11c): **JÁ CORTADO — A BAIXA DO CORTE NO TECIDO E NOS PERFIS**
Relato do cliente (11/12), depois do deploy dos perfis sem retalho: *"o já cortado está aparecendo de todos, mas tem corte de tecido
e tem corte de perfil, preciso fazer isso em cada um, pois são setores diferentes; além do mais, na parte da montagem fica aparecendo
«aguarda o corte» — como vou dar baixa no corte do tecido e do perfil se não aparece aqui?"*. **Apurado:** o "Já cortado" da 1ª
entrega só servia ao replanejamento (não registrava etapa nenhuma) e a montagem da parte só libera pela etapa terminada nos setores de
corte (`andamentoDasPecas`). E no cadastro de produção (retrato de 04/12) o roteiro de 26 Estruturas de rolô/romana/painel tem
**«Corte Perfil depende de Corte Tecido RL» e o inverso** — a bipagem dos dois cortes é SEMPRE recusada (409 "Aguardando concluir
antes") — e não tem Montagem/Fechamento/Embalagem (a bipagem desses setores é recusada: "Este setor não faz parte do roteiro").
- **`server/src/corte-feito.js`** (puro; testes "BAIXA DO CORTE" em `test/producao.test.mjs`): `setoresDaBaixa` (o setor de corte de
  cada coisa: com roteiro, todos os de corte do roteiro que cortam aquilo; sem roteiro, o que corta exatamente aquilo, ou a célula);
  `baixaDoCorte({retrato, marcas, pecas, setores, setoresCorte})` → o que registrar / desfazer / recusar, por rodada e no total
  (tecido: a rodada da faixa; perfis: TODAS as barras da peça nas rodadas marcadas ou travadas; célula 'tudo' só com os dois
  cortados; o que foi BIPADO conta como cortado e nunca é desfeito; peça que já seguiu adiante não volta); `marcasDaBaixa` (só as da
  versão em vigor do plano); `cortadasPelasEtapas` (a reemissão trava a peça com o corte registrado no setor).
- **`server/src/corte-feito-db.js`**: `situacaoDaBaixa`, `gravarBaixaDoCorte` (transação com trava por pedido; início e fim de uma vez
  com `inicio_manual`/`fim_manual`; status do item como a bipagem, sem voltar quem já seguiu; desfazer só o manual; `simular`).
  Rotas `GET|PUT /api/pcp/pedido/producao/corte-feito` (PUT: `fila:editar` ou `bipagem:editar`); a 1ª etapa da peça baixa os
  materiais no Compras e passa o pedido do Comercial a EM_PRODUCAO, como a 1ª bipagem. `GET /pedido/producao` → `corte_feito`.
- **`travadoDoPlano(retrato, marcas, porCoisa)`**: o tecido trava só faixas e os perfis só barras; `producaoDoPedido` passa as marcas
  da versão em vigor + as peças com o corte registrado (bipagem ou baixa) — o "Já cortado" antigo (as duas coisas juntas) segue.
- **Tela** (`producao.js`, `?v=20261211c`): Visão geral → "Já cortado — dar baixa no corte", blocos 1 CORTE DO TECIDO e 2 CORTE DOS
  PERFIS (rodadas com "peças com baixa / peças", campo das peças); Gravar simula antes e pede confirmação se for DESFAZER; a Montagem
  diz "N de M peças com baixa no corte (bipagem nos setores de corte ou «Já cortado» na Visão geral)".
- Provado: `npm test` 264; banco descartável 18 (registrar, simular, desfazer, a bipada que fica, peça que seguiu, 409, 422);
  navegador 13 (o quadro com os dois blocos, gravar, a Montagem da parte com "Corte concluído", desfazer com confirmação, código de
  fora; console sem erro). Deploy: 409 guardas; o script lista (só leitura) as Estruturas com os cortes dependendo um do outro e sem
  Montagem.
- ⚠ **Para quem for mexer:** (a) a baixa NÃO segue `depende_de` (registra o que aconteceu) — a bipagem segue; (b) só a etapa com
  `*_manual` se desfaz pela tela (a bipagem nunca é apagada por ela); (c) marca nova de baixa vale só na versão em vigor do plano —
  na reemissão o que tinha baixa já fica travado.
- ⚠ **Pendente (cadastro, decisão do cliente):** acertar o roteiro das Estruturas (os dois cortes sem dependência entre si; Montagem
  depois dos dois; Fechamento; Embalagem) — sem isso a bipagem dos cortes e da Montagem segue recusada.

## Estado (11/12/2026) — EM PRODUÇÃO desde 11/12/2026 14:58 (commit efc6f7c, `aplicar-perfis-sem-retalho.sh`, versão 2026.12.11b): **CORTE DOS PERFIS — SOBRA MÍNIMA, O PLANO EVITA RETALHO**
**JUNTO, no mesmo script (11/12/2026):**
- **A ORDEM PARA A SERRA** (pedido do cliente: *"na serra de corte, quanto mais medidas iguais na sequência mais rápido serão os
  cortes, por mais que haja um pouco mais de perda"*): cada mudança de medida é o batente da serra mudando de lugar. `producao.js`:
  (a) **pela medida** (`blocosPelaMedida`): em cada rodada as peças em ordem de medida — o nível do perfil de cima, da maior para a
  menor, e no empate as medidas dos outros perfis — e TODOS os perfis cortam nessa ordem com o encaixe na sequência (com a sobra
  mínima): medidas iguais seguidas em todos, a mesma sequência das peças continua; (b) **reordenada** (`paraSerra`, sem barra a
  mais): o plano de menor consumo com as barras do mesmo padrão juntas e cada barra começando na medida em que a anterior terminou.
  Vale (a) quando as barras a mais ficam até `perfis_serra_limite_pct` (padrão 10%) do plano de sempre e as trocas diminuem; senão
  (b) se diminui as trocas sem barra a mais; senão o de sempre. Parâmetros `perfis_serra` (padrão ligado) e
  `perfis_serra_limite_pct` (0–100; 422 fora); tela Parâmetros (`pc-serra`, `pc-serra-limite`). Lote: `serra_dos_perfis {ligada,
  modo: medida|reordenar|sem_ganho, limite_pct, barras, barras_sem, barras_pela_medida, trocas, trocas_sem}` e
  `perfis[].trocas_de_medida`; Corte dos perfis: aviso ORDEM PARA A SERRA e "N troca(s) de medida" na conta de cada perfil. Medido
  (20 pedidos sintéticos de 350 peças, ponta 5 cm, serra 4 mm, sobra mínima 50): prédio (60% em 4 medidas) 795 → 408 trocas com +8%
  de barras; obra (90% em 6 medidas) 899 → 148 com +10%; casa sem repetição 1.111 → 643 com +17% (acima do limite: o reordenado,
  sem barra a mais, ganha pouco). As barras a mais viram sobra que volta ao estoque (≥ sobra mínima), pouco retalho. Testes: `npm
  test` 258. ⚠ Quem mexer: (1) a ordem das peças de um perfil é CONTRATO com a bancada (a mesma sequência em todos os perfis) — a
  ordem pela medida é UMA para todos; (2) as trocas contam a medida que vai ao batente (a parte da emenda pela medida na barra).
- **A SEQUÊNCIA PELO PERFIL DE CIMA** (pedido do cliente: *"não é só o bandô, o trilho plus também, é o perfil que fica lá em cima que
  deve ser seguido: bandô vision ou trilho plus e, caso a peça não tenha nenhum dos dois, a ordem do tubo"*): `perfil_guia` aceita uma
  LISTA em ordem de prioridade (`producao.js niveisDaSequencia`: o nome casa com o material pela chave, ou chave + " " + número —
  "Tubo" → "Tubo 32mm", não "Tubo Rolete Duo"); o 1º nível fica com o melhor encaixe, cada nível seguinte ordena só as peças que os
  de cima não ordenaram, e todos os outros perfis seguem a sequência. Boot (uma vez, marca `migracao_perfil_guia_topo`): «Bandô
  Vision» → «Bandô Vision, Trilho Plus, Tubo». Parâmetros: campo com lista (`pc-guia` + `pc-guia-lista`). Lote:
  `sequencia_dos_perfis.niveis`, `perfis[].ordena_as_pecas_sem`.
- **A TRAVA DO CORTE COMEÇADO** (commit 31aaa66 da conversa de 08/12, trazido para o código atual): ver a 2ª entrega de 07/12 abaixo.
- **JÁ CORTADO — REPLANEJAR SÓ O QUE FALTA** (pedido do cliente: *"se no meio de uma rodada tiver um problema, preciso marcar as peças
  que já foram cortadas, e a rodada ser recalculada sem alterar as peças que já foram cortadas"*): Visão geral → "Já cortado"
  (rodadas e peças pelo código da etiqueta; `GET|PUT /api/pcp/pedido/producao/cortado {pedido, pecas, rodadas, liberar_pecas,
  liberar_rodadas}` — 409 sem plano emitido, 422 peça de outro pedido; `pcp_pedido_info.cortado = {versao, marcas}`). Na reemissão:
  `producao.js travadoDoPlano(retrato, marcas)` = a barra de perfil e a faixa de tecido já travadas no plano emitido + as que têm
  peça marcada ou são da rodada marcada − as liberadas (barra e faixa INTEIRAS; a emenda com todas as partes); `montarProducao({
  travado })` tira os cortes das barras travadas das filas, planeja o resto e põe as travadas de volta (`travada: true`, antes das
  novas da mesma rodada); o tecido do que falta sai de uma 2ª chamada ao Núcleo (`producao-pedido.js tecidoDoQueFalta`: só as
  peças sem faixa travada, nos rolos com o que sobrou — o rolo menos as faixas cortadas —, e a peça de um cômodo já começado num
  rolo do estoque vai para esse rolo, `rolo_fixo`) e as faixas travadas voltam ao rolo em que foram cortadas (`juntarTecidoTravado`).
  A emissão limpa as marcas que entraram no plano (`marcasAplicadas`; marca gravada depois do cálculo fica). A peça com faixa
  travada não conta para a trava do corte começado; "Conferir com o plano de agora" acusa "O JÁ CORTADO mudou". Papel: "JÁ CORTADA"
  na barra e na faixa. Provado: testes (`producao.test.mjs`, 2 casos) e as gravações num banco de teste local.
  ⚠ **Limites:** (1) se o PCP já lançou baixa/sobra do rolo, os metros das faixas travadas saem duas vezes do rolo no replanejamento
  (confira o rolo na aba Estoque de tecido); (2) a faixa travada de um rolo A COMPRAR (fora do estoque) volta como rolo à parte e a
  sobra física desse rolo não entra no plano — cadastre o rolo no estoque para aproveitá-la; (3) a ponta do rolo é descontada de novo
  no que sobrou de um rolo já aberto.

Relato do cliente (10/12): *"preciso ajustar uma coisa no plano de corte de perfil, uma sobra mínima do perfil, tivemos muita perda."*
Decisão dele: **sem aumentar o número de barras**, o plano arruma os cortes para que cada sobra seja quase zero ou de pelo menos a
**sobra mínima** (`consumo.sobra_minima.perfil_cm`, padrão 50 cm — a ponta que volta ao estoque); também nos perfis que seguem a
sequência do bandô. RETALHO = a sobra impressa (1 casa) acima de zero e abaixo da mínima (a mesma marca `b.retalho` de sempre).
- **`producao.js`** (puro — `test/perfis-sem-retalho.test.mjs`): `semRetalhoNasBarras(enc, barraCm, {serraCm, pontaCm, sobraMinimaCm,
  limite})` — busca local sobre o melhor encaixe (1 corte de uma barra para outra, troca 1×1, 2×1 e 1×2) aceitando só o que tira
  barra ou diminui o retalho; a barra inteira da emenda fica; limite de trabalho CONTADO (`LIMITE_SEM_RETALHO`, reproduzível); sem
  melhora devolve o MESMO objeto; dentro da barra os cortes do maior para o menor (restos de emenda por último).
  `encaixarNaSequenciaSemRetalho` — a MESMA ordem das peças (`ordemDaSequencia`, compartilhada com `encaixarNaSequencia`); programação
  dinâmica por rodada escolhe onde cada barra fecha: menos barras, depois menos retalho (resto de emenda só no começo/fim do trecho;
  empate = o trecho mais longo = a sequência de sempre); só vale se sair MELHOR que a sequência de sempre. O teste confere por força
  bruta (500 casos) e a busca local (400 casos: nunca barra a mais, os mesmos cortes, a barra respeitada).
- **Lote**: `perfis_evita_retalho` (padrão ligado) e sobra mínima > 0 = a arrumação; a guia é simulada com e sem ela e fica a de menos
  barras e, no empate, menos retalho (`planoDosPerfis`). Chaves novas: `perfis[].retalho_m` e `retalho_dos_perfis {ligado,
  sobra_minima_cm, retalho_m, retalho_sem_m, barras, barras_sem}` (o "sem" = o mesmo pedido sem a arrumação). Parâmetros: checkbox
  `pc-sem-retalho` (422 se não for booleano); Corte dos perfis: quadro **SOBRA MÍNIMA**.
- Medido (20 pedidos sintéticos de 350 peças, ponta 5 cm, serra 4 mm, sobra mínima 50): no melhor encaixe o retalho cai de 21,4 m para
  0,8 m por pedido (4 perfis, as mesmas barras); nos perfis que SEGUEM a sequência, só ~4–9% — a ordem é fixa: cada barra repete as
  peças da barra do bandô, cada corte alguns cm menor (o tubo L − 3,2…), e a barra cheia do bandô deixa 10–16 cm no outro perfil.
  Deixar as peças da MESMA barra do bandô em qualquer ordem nos outros perfis tiraria mais ~29% (protótipo, não entregue: muda a regra
  da sequência — decisão do cliente).
- ⚠ Plano JÁ EMITIDO não muda sozinho (Conferir → "as mesmas barras, com os cortes em outra ordem"); não reemitir pedido cujos perfis
  já foram cortados. `npm test` = 251.

## Estado (10/12/2026) — EM PRODUÇÃO desde 10/12/2026 21:28 (commit 8831403, `aplicar-divisao-livre.sh`, versão 2026.12.10a): **OS ROLOS DO ESTOQUE ESCOLHIDOS À MÃO PARA QUALQUER PEÇA**
Pedido do cliente (10/12): *"no planejamento de corte de tecido, preciso ter a autonomia de fazer o encaixe dos cortes dentro dos
rolos livremente (...) os rolos que não são iguais geram um alerta mas não impede a seleção manual (...) hoje só habilita em um
ambiente, preciso que seja em todos"* — ex.: gastar um rolo de 2 m parado no estoque. **Apurado:** a divisão à mão de 07/12 só
abria para o cômodo MAIOR que um rolo, os candidatos eram só os rolos da mesma largura e do mesmo grupo de iguais, e o servidor
recusava o resto com 422 (`gravarDivisao` e `conferirDivisaoDoPedido`). O Núcleo v14.106 já aceitava qualquer `rolo_fixo` (rolo
não igual = aviso `fixo_nao_iguais`) — **sem deploy no Núcleo**.
- **Servidor:** `conferirDivisaoDoPedido` devolve `{ avisos }` (o cômodo em rolos não iguais — outro grupo, sem grupo ou outra
  largura) em vez do 422; `gravarDivisao` não chama mais `conferirMesmoTecido` (exigia a mesma largura) nem o 422 dos iguais e
  devolve `avisos`; seguem o 409 da peça em rolo de OUTRO tecido e do rolo fora de `disponivel`.
- **Tela** (`producao-divisao.js`): quadro **ROLOS DO ESTOQUE** em todo tecido com rolos do estoque no plano (`rolos_fisicos &&
  estoque`), botão por tecido; editor com TODAS as peças do tecido onde o plano as põe hoje, TODOS os rolos `disponivel` do tecido
  (qualquer largura; "fora do plano" marcado) e a coluna **AUTOMÁTICO** (id 0 → `rolo_id: null`); clique no nome do cômodo marca o
  cômodo daquele rolo; avisos na tela (cômodo em rolos não iguais, peça mais larga que o rolo, NÃO CABE pela estimativa); barra
  preta = peça já escolhida à mão (`GET /tecido/divisao`). Modo TECIDO grava só as peças MEXIDAS; modo CÔMODO (tabela "Cômodos
  maiores que um rolo") grava todas as peças do cômodo, como em 07/12; "Voltar ao automático" apaga só as escolhidas. O texto do
  aviso `fixo_resto` do Núcleo ("não couberam nos rolos iguais aos escolhidos") é mostrado como "seguem o plano automático".
- Provado: `npm test` 246 (o teste da divisão do pedido passou a conferir os avisos); a tela num roteiro Node com DOM simulado
  (scratchpad da sessão): editor do tecido, rolo de outra largura e sem grupo, AUTOMÁTICO, marcar cômodo, aviso, PUT só das mexidas,
  modo cômodo e voltar ao automático. **Não provado no navegador nem com o Núcleo de verdade.**
- ⚠ **Para quem for mexer:** só as peças MEXIDAS são fixadas no modo tecido — fixar todas congelaria o plano e, como o Núcleo
  encaixa as fixadas por cômodo e rolo antes de tudo, pode gastar mais tecido. Aberto (decisão do cliente): um parâmetro "usar
  este rolo primeiro" (prioridade de rolo no plano automático) pediria mudança no Núcleo (`plano-rolos.js`).

## Estado (09/12/2026, 5ª entrega) — EM PRODUÇÃO desde 10/12/2026 21:28, dentro do `aplicar-divisao-livre.sh` (versão 2026.12.09e): **CORTE DOS PERFIS — A QUEBRA ENTRE UM PERFIL E OUTRO + RESUMO POR RODADA E POR PERFIL**
Pedido do cliente (09/12): *"a quebra de página do layout das rodadas do corte de perfil dentro do lote de produção, preciso que
esteja entre um perfil e outro, fora que seria melhor ter um resumo por rodada e por perfil para as contabilizações de barras, metros
e etc."* **Apurado:** nas rodadas, só o cabeçalho da RODADA tinha `.quebra` (folha nova em pedido com mais de 30 barras); dentro dela a
folha virava no meio das barras de um perfil, e o único resumo era o do pedido inteiro por perfil.
- **Só a página** (`pcp/public/assets/js/producao.js` → `docPerfis`; CSS em `producao.html`). Nada no servidor nem no lote muda.
- **Quebra:** cada perfil (nas rodadas e no pedido inteiro) vai num `<div class="perfil-bl">` com `break-inside: avoid` — a folha vira
  entre um perfil e outro; o perfil que não cabe no resto da folha começa na seguinte; o maior que uma folha continua na seguinte
  (inevitável). O cabeçalho da rodada segue com a folha nova de antes.
- **Contas** (`contaDasBarras(x, barras)` — mesma conta do "Resumo por perfil": metros cortados = Σ medida na barra; a emenda conta
  um corte; aproveitamento = metros cortados ÷ metros de barra): faixa `.pf-conta` embaixo do nome de cada perfil na rodada (barras,
  cortes, peças, metros cortados de quantos metros de barra, sobra e retalhos, aproveitamento); **RESUMO DA RODADA — por perfil** no
  início de cada rodada (com os nºs das barras); no resumo do documento, **Resumo por rodada** (totais e o que cada rodada libera) e
  **Barras de cada perfil em cada rodada** (barras e metros cortados, com os totais) — `resumoPorRodada(rodadas)`.
- Provado com um lote de 140 peças / 4 partes montado por `montarProducao` (fixture dos testes) e a página no Chromium com a API
  simulada: PDF A4 de 16 folhas; uma folha só começa no meio de um perfil quando ele é MAIOR que uma folha (a continuação dele);
  totais das tabelas = os do Resumo por perfil (157 barras, 855,80 m); sem erro no console. `npm test` = 246. `server.js VERSAO =
  '2026.12.09e'`; `producao.js` e `manual.js` em `?v=20261209e`.
- **Revisão (10/12/2026, antes do deploy — a mesma versão 2026.12.09e):**
  · **totais iguais em todos os quadros:** `contaDasBarras` soma em décimos de cm (inteiros) e os metros/sobra de cada perfil saem
    das barras (`contaDoPerfil`) — o KPI, o Resumo por perfil (linha e rodapé), o Resumo por rodada, as barras de cada perfil em
    cada rodada e o resumo de cada rodada dão o mesmo total (antes 0,01–0,02 m de diferença); a Sobra do rodapé do Resumo por
    perfil passou a ser a soma das sobras (era "barra − cortado", que com ponta e serra não batia com as linhas). Uma linha somada à
    mão pode diferir do rodapé em 0,01 m (arredondamento de cada linha);
  · **emenda entre rodadas:** no melhor encaixe o resto de uma emenda pode cair numa barra de rodada anterior à das barras inteiras
    — essa rodada mostra "+ N parte(s) de emenda (o corte conta na rodada da emenda 1)" (`continua`); a soma dos cortes das rodadas
    continua = o total do perfil;
  · **tabela das barras em cada rodada em quadros de até 8 rodadas** (`RODADAS_POR_QUADRO`): com 12 ou mais ela passava da largura
    do A4 e o Chrome REDUZIA O DOCUMENTO INTEIRO na impressão; o Total do perfil vai no último quadro;
  · **FIM DA RODADA** não abre uma folha sozinho (`.perfil-bl + .fim-rd, .rd-ini + .fim-rd { break-before: avoid }`);
  · **o cabeçalho e o RESUMO DA RODADA vão na folha do 1º perfil** (`.rd-ini`, com `break-inside: avoid`) só quando
    `inicioJuntoDoPerfil` garante pelas alturas mínimas e máximas no papel (a barra desenhada tem 46 px; a folha útil ~1.035 px):
    o 1º perfil é com certeza maior que uma folha (≥ ~23 barras — ele é dividido de qualquer jeito e começa logo abaixo do resumo)
    ou os três com certeza cabem numa folha. No meio-termo (o perfil cabe sozinho numa folha mas não com o resumo) a folha vira antes
    do perfil: o resumo fica no pé da folha anterior ou, na rodada que começa em folha nova, numa folha só com ele.
  · Provado em 18 lotes (4 a 16 rodadas, emendas, nomes longos, pedido inteiro, pedido pequeno), versão anterior × revisada, com o
    PDF analisado folha a folha: nenhum perfil que cabe numa folha dividido (nas duas); FIM DA RODADA sozinho no alto de uma folha:
    8 casos → 0; a tabela larga reduzindo o documento: 4 lotes → 0; o resumo da rodada separado do 1º perfil: 18 casos → 14 (os que
    sobram são o meio-termo); os totais iguais em todos os quadros em 9 lotes (na versão anterior, 3 divergiam).
- ⚠ **Para quem for mexer:** um bloco novo dentro do perfil entra DENTRO do `.perfil-bl` (senão a quebra pode cair entre ele e o
  perfil). ⚠ `break-after: avoid` no resumo da rodada FORA do `.rd-ini` (ou `break-before: avoid` antes de um perfil) faz o Chrome
  DIVIDIR o 1º perfil em vez de virar a folha antes dele — provado; a decisão de juntar é do `inicioJuntoDoPerfil`.

## Estado (09/12/2026, 4ª entrega) — EM PRODUÇÃO desde 09/12/2026 16:17 (`aplicar-perfis-mesma-sequencia.sh`, versão 2026.12.09d): **OS CORTES DA MESMA PEÇA NA MESMA SEQUÊNCIA EM TODOS OS PERFIS**
Pedido do cliente (09/12), com o PED-2026/0025: *"nas rodadas não está casando os perfis — o corte precisa estar na sequência; base
duo e rolete da base duo da mesma peça devem estar na sequência quando forem cortadas, senão não casa no corte de perfil (...)
quando cortar o bandô da peça PP89-1, quando for cortar o tubo, a base duo e o rolete devem estar na mesma sequência do bandô, pois
compõe a mesma peça (...) em resumo, se são cortes do mesmo produto devem sair juntos na mesma sequência"*. **Apurado:** cada perfil
tinha o seu melhor encaixe (`encaixarBarras`: o maior corte primeiro, na primeira barra em que coubesse) — a ordem das peças no bandô
não era a do tubo, da base nem do rolete. (Antes, a pergunta "por que as etiquetas saíram em outra ordem que a rodada" era a pilha da
impressora: a 1ª etiqueta fica embaixo — o cliente achou sozinho; decidiu deixar como está.)
- **A regra** (`producao.js`, puro — `test/producao-estrutura.test.mjs`): o **perfil-guia** (o escolhido nos Parâmetros —
  `perfil_guia`, pelo nome do material, sem acento/caixa — quando o pedido o tem; senão o AUTOMÁTICO: cada material é simulado
  como guia e fica o que custa MENOS barras a mais — empate pela ordem de `ordemDosCandidatos`: mais barras, mais cortes, nome; com
  as barras separadas por cor, as filas de todas as cores do material) fica com o encaixe de sempre; os outros seguem a **ordem das peças** dele (`encaixarNaSequencia`: blocos por rodada — as peças na ordem das barras da
  guia e, no fim de cada rodada, as que não têm corte da guia, na ordem dos itens, na rodada da parte delas; a próxima peça vai na
  barra aberta se couber, senão abre outra — para a ordem fixa é o MENOR nº de barras possível, o teste confere por programação
  dinâmica, também com emendas; a rodada fecha a barra; a peça com 2+ cortes sai com eles juntos; emenda = barras inteiras e o
  resto na barra aberta quando cabe, senão depois das inteiras).
  As barras de quem segue ficam na rodada em que a peça sai na guia (nunca depois da parte dela). `perfis_mesma_sequencia: false` =
  o melhor encaixe de cada perfil, como até 09/12.
- **Lote** (chaves aditivas): `perfis[]` com `guia_da_sequencia: true` (sai PRIMEIRO na lista — e por isso primeiro em cada rodada
  e nas etiquetas do corte dos perfis) ou `segue_sequencia` (o nome da guia) + `barras_no_melhor_encaixe`; `sequencia_dos_perfis
  {ligada, guia, origem: automatico|parametro, perfis_que_seguem, barras_a_mais}`. A conferência com a lista do Núcleo
  (`barras_na_lista`) compara o melhor encaixe do perfil que segue.
- **Migração única no boot** (`db.js`, marca `pcp_config.migracao_perfil_guia_bando`): grava `perfil_guia` = «Bandô Vision» (como
  está escrito numa Estrutura ativa) só quando o `producao_cfg` gravado não tem a chave — o cliente pediu "na mesma sequência do
  bandô"; a escolha feita depois na tela (inclusive "Automático") sobrevive aos reboots. O modo compatível (plano de implantação)
  segue sem a regra (`perfis_mesma_sequencia: false`).
- **Custa barras** (a ordem fixa não escolhe as peças que fecham a barra) — réplica, PED-2026/1348: sem margens 297 × 288 (+9; o
  Bandô Vision é também a automática); com as margens de PRODUÇÃO (5 cm de ponta, 4 mm de serra) 321 × 299 (+22) pelo Bandô Vision —
  a automática seria a «Base Sheer (Duo)», 310 × 299 (+11). O Corte dos perfis diz quantas (quadro **A SEQUÊNCIA**) e elas entram na
  Lista de compra e no custo real. A Necessidade de materiais (pelo Núcleo) segue contando pelo melhor encaixe.
- **Parâmetros** (Planejado × consumido → Parâmetros → Cortes): "Os cortes da mesma peça na MESMA SEQUÊNCIA em todos os perfis"
  (`perfis_mesma_sequencia`, padrão ligado; o PUT recusa não-boolean com 422) e "Perfil que dá a sequência" (`perfil_guia`; o `GET
  /producao/cfg` devolve `materiais_de_barra[] {material, estruturas}`). **Corte dos perfis**: a guia "dá a sequência das peças", os
  outros "na sequência de «Bandô Vision»", COMO FAZER começa pela guia. `bin/conferir-lista-materiais.js --lote` diz a guia e o custo.
- Testes sem banco: `npm test` = **246**. `server.js VERSAO = '2026.12.09d'`; `producao.js`, `producao-cadastros.js` e `manual.js` em
  `?v=20261209d`. Provado na réplica (PED-2026/1348): os 7 perfis que seguem o Bandô Vision com 0 corte fora de ordem; a peça do corte
  2 de 5 da barra 1 do bandô é o corte 2 de 5 da barra 1 do rolete, do tubo e da base; navegador 14 (documento reemitido, Parâmetros
  gravando e voltando ao padrão, 422); a guia automática ≤ cada escolha possível (sem margens e com as de produção); a migração do
  boot roda uma vez (o "Automático" escolhido depois sobrevive ao reboot).
- **Revisão adversarial (09/12, antes do deploy — corrigido na mesma entrega):** a guia "de mais barras" podia ser a pior escolha
  (a guia lateral do box, cortada pela altura; ou trocar de guia com poucas peças); o resto da emenda abria barra nova mesmo cabendo
  na aberta; a tela comparava o perfil-guia com acento; o modo compatível seguia a guia.
- ⚠ **Para quem for mexer:** (a) a ordem das barras de um perfil que segue é CONTRATO com a bancada (a montagem casa os cortes pela
  ordem) — não reordenar as barras dele por tamanho/sobra; (b) perfil novo no lote = entra na sequência sozinho; (c) quem mexer no
  encaixe da guia (`encaixarBarras`) muda a ordem de todos os perfis; (d) plano emitido não muda sozinho — reemitir.

## Estado (09/12/2026) — EM PRODUÇÃO desde 09/12/2026 12:51 (commit 16c4e6d, `aplicar-materiais-estruturas.sh`): **MATERIAIS DAS ESTRUTURAS — RENOMEAR EM MASSA, NOMES PARECIDOS, PRÉVIA E HISTÓRICO; "SAI DE" NO CORTE DOS PERFIS**
Pedido do cliente (08/12), com o PED-2026/0025 (todo sheer): *"a estrutura do produto pelo que verifiquei está certa mas apareceu no
plano de corte dos perfis base quadrada baixa, sendo que todas as peças são sheer e a base usada é a base duo e o rolete da base duo.
de onde saiu essa base? outra coisa preciso corrigir os cadastros de produtos com nome semelhante (...) na separação de materiais o
nome ficou bem semelhante mas separados como se fossem coisas diferentes mas é a mesma coisa."* **Apurado:** a barra do lote é
agrupada pelo **material da barra** do corte (`txt(c.perfil) || nome`), e o material escolhido em Materiais das estruturas vale
para TODAS as Estruturas com aquele nome de corte — "Base Quadrada Baixa" como material de "Base Duo" leva as bases das 7
Estruturas sheer para as barras da base lisa (reproduzido na réplica). E a mesma peça com nomes diferentes (produção, 04/12:
"Base Duo" (7) × "Base Sheer (Duo)" (1); "Rolete Base Duo" / "Rolete da Base Duo" / "Rolete Duo" / "Tubo Rolete Duo"; as
tampas) sai em linhas e filas de barras separadas.
- **Regras puras** (`estrutura-peca.js`, teste `test/materiais-estruturas.test.mjs`): `validarMudancaEmMassa` aceita `novo_nome`
  (corte e componente; 1–120); `aplicarMudancaEmMassa` RENOMEIA guardando a **key antiga** no corte (`keyDe` de `corte.js` —
  a fórmula que cita o corte segue valendo) e devolve `{ conflito }` quando o nome novo já é de outro corte/componente da
  mesma Estrutura (nada é gravado); `fichasDoNome` / `nomesParecidos` / `gruposDeNomesParecidos` (a mesma peça principal, as
  outras peças contidas, número/tamanho/tipo/cor que não se contradizem e ≥ 2 palavras em comum — "Base Duo" × "Base Quadrada
  Baixa" NÃO); `chaveDoParDistinto` (`pcp_config.materiais_distintos`); `previaDaMudancaEmMassa` (mudanças, conflitos, avisos
  — **ATENÇÃO** quando a barra passa a ser a de outro corte de nome não parecido —, informações); `planoDoDesfazer` (volta o
  "antes" só onde a Estrutura ainda está como a mudança deixou — `mesmoJson`, ordem das chaves não conta; editada depois =
  conflito, `forcar`); `deParaDepoisDaMudanca` (o código do Núcleo escolhido no custo real para o nome antigo vale para o novo;
  nada é apagado).
- **Rotas** (`routes/pcp.js`; escrita = CSRF + `estrutura:editar`): `GET /estrutura/materiais` (+ `sugestoes`), `POST
  /estrutura/materiais/previa`, `PUT /estrutura/materiais` (`FOR UPDATE`; 409 `conflito_de_nome` com `dados.conflitos`; grava o
  histórico e o de-para; devolve `mudanca_id`, `de_para_novo`), `PUT /estrutura/materiais/distintos`, `GET
  /estrutura/materiais/historico`, `POST /estrutura/materiais/historico/:id/desfazer` (409 `ja_desfeita` / `editado_depois` com
  `dados.conflitos`; `{ forcar: true }`). O erro da API leva `codigo` e `dados` (`server.js`; `app.js api()` → `erro.codigo`,
  `erro.dados`). Banco (boot): **`pcp_estrutura_mudancas`** (tipo, nome, mudança, resumo, estruturas [{id, nome, campo, antes,
  depois}], custo_novas, por, desfeita_em/por).
- **Tela** (`producao-cadastros.js`, Estrutura do Produto → Materiais das estruturas): quadro "Nomes parecidos" (Juntar… /
  Não são a mesma peça), "Renomear…" em cada linha (com os parecidos como atalho), **PRÉVIA** de toda mudança (Confirmar só
  depois de "Conferi" quando há ATENÇÃO; com conflito, nada é gravado), selo "sai de outra barra" no corte cujo material é
  outro, **Histórico** com Desfazer. O material da barra deixou de ter lista de sugestões (o clique errado numa sugestão foi o
  provável caminho do "Base Quadrada Baixa").
- **Lote** (`producao.js`): `perfis[].de` = [{ corte, estruturas, pecas }] quando a barra junta mais de um nome ou o nome não é
  o do material; aviso `MATERIAL DA BARRA` (documentos partes/perfis/compra) quando a barra é a de outro corte de nome não
  parecido. Página: "sai de: …" no resumo e no cabeçalho de cada perfil do Corte dos perfis e na Separação.
- **Etiqueta dos rolos** (achados da revisão de 08/12): Editar com **"Corrigir o cadastro"** (rolo não usado: "Metros hoje" e
  "Metros na entrada" andam juntos; zero/vazio/inválido devolve ao outro campo o valor do rolo), aviso na tela e do servidor
  (`atualizarRolo`) quando fica mais metros hoje que na entrada, 422 da entrada marca o campo; carga da lista com sequência
  (`renderEstoque` → `estqCarregarLista(seq)`: a resposta superada é descartada; `estqEsperarCarga`); busca do campo Rolo com
  número de sequência (a leitura superada não conclui nada; o texto fica selecionado já no Enter; sem a dica do Enter depois de
  procurar em todas; avisa o filtro de coleção/cor/largura que esconde o achado); a medida do que não coube só reserva o QR
  com a biblioteca carregada.
- `bin/conferir-lista-materiais.js --materiais` (só lê: os grupos de nomes parecidos e os cortes que saem da barra de OUTRO
  corte, com ATENÇÃO quando o nome não é parecido); `server.js VERSAO = '2026.12.09a'`; `app.js`, `producao-cadastros.js`,
  `tecido-estoque.js`, `manual.js` e `producao.js` em `?v=20261209a`; `npm test` = 242.
- **Revisão adversarial (09/12, antes do deploy — 34 apontamentos confirmados, corrigidos na mesma entrega):** (1) juntar
  vários nomes = UMA mudança — `{mudancas: [...]}` (até 30; `previaDoConjunto`: cada passo vê o anterior, o conflito do 2º nome
  aparece na prévia), gravada tudo ou nada, um registro no histórico, desfeita junta; (2) o servidor refaz a prévia sobre o
  cadastro TRAVADO: `hash` diferente do da prévia = 409 `cadastro_mudou`, ATENÇÃO sem `confirmar_atencao` = 422
  `atencao_nao_confirmada` (a tela anterior gravava direto); a confirmação fica em `pcp_estrutura_mudancas.confirmadas` e cala o
  aviso MATERIAL DA BARRA do lote (`barrasConfirmadas`); (3) nomes parecidos: nunca dois nomes que convivem numa mesma Estrutura
  (a tampa da base e a do rolete nas Motorizadas Sheer), nem opostos (c/ × s/, esquerdo × direito, inferior × superior, alumínio
  × PVC, marcas), flexão de gênero; `marcados[final]` = os parecidos com o nome escolhido E entre si; os distintos ficam
  listados com desfazer (`remover`); (4) renomear leva junto o material da barra de quem saía das barras do nome antigo; a prévia
  diz de que barra cada corte sai de verdade; destino automático gravado quando o nome novo o mudaria; corte novo com a chave de um
  renomeado = 422; (5) desfazer da mais nova para a mais antiga nas mesmas Estruturas (409 `mudanca_posterior`, sem forçar), a
  Estrutura desativada também volta, o de-para copiado sai, travas na ordem do id; (6) o editor da Estrutura manda a `versao`
  (`updated_at`) — gravada por cima de mudança posterior = 409 `estrutura_mudou`, o editor fica aberto; entrar na aba relê as
  Estruturas; (7) lote: aviso MATERIAL DA BARRA também com material-código, "sai de" por RODADA, o aviso entra no "emitido ×
  agora", o consumo apontado com o nome antigo passa ao novo na reemissão (`moverApontamentosRenomeados`); (8) telas: a prévia
  some a cada mudança no editor, sem índices velhos, recarga sem corrida (`recarregarListaEstrutura`), selo pela chave do servidor
  (`sai_de_outra`); (9) rolos: desmarcar "Corrigir o cadastro" devolve o campo copiado, corrigir pede confirmação, sobra maior que
  a entrada pede confirmação (e o servidor avisa), o rolo com mais metros que a entrada é marcado na lista e listado no deploy, a
  busca do campo Rolo só conclui com a lista de Todas DESTA busca (500 = "Não deu para procurar"), o Enter duplo do leitor volta à
  situação de antes, a medida das barras finas só reserva o QR com a biblioteca carregada.
- **Provado na réplica** (cadastro de produção de 04/12): API materiais 23 + aviso dos rolos 7; navegador materiais e
  documentos 24 + rolos 18; depois da revisão: API **45** e navegador **59** (juntar os 4 roletes num registro só; material de
  outro corte com "Conferi"; outra aba mexendo depois da prévia → prévia nova; desfazer fora de ordem recusado e na ordem aceito;
  conflito trava o Confirmar; "não são a mesma peça" e o desfazer do par; "só o material"; editor velho recusado; rolos) — e o
  cadastro (`pcp_produtos` e `pcp_config`) voltou IDÊNTICO ao retrato depois dos desfazer (roteiros no scratchpad da sessão).
  Deploy ensaiado no `/var/www` simulado a partir de d191963 (produção): o `aplicar-etiqueta-rolo.sh` por engano aborta e
  aponta este; este rc=0 (320 guardas, 242 testes, a tabela criada no boot, versão 2026.12.09a no ar); reexecução = REAPLICADO. A conferência das Estruturas sheer passou a comparar a
  fórmula inteira com a do TUBO de cada uma (`(A+20)*2` no tubo 32 é acusado).
- ⚠ **Para quem for mexer:** (a) renomear um corte nunca pode perder a `key` (as fórmulas citam a key); quem editar cortes por
  outro caminho preserva a `key`; (b) mudança em massa de Estruturas passa pela prévia e pelo histórico — não grave Estruturas
  em massa por fora; (c) "nomes parecidos" é sugestão: quem decide é o PCP; (d) `perfis[].de` é exibição — não entra na
  comparação do plano emitido (o aviso MATERIAL DA BARRA entra); (e) quem gravar materiais pela API manda o `hash` da prévia e
  `confirmar_atencao` quando ela tem aviso; (f) tela que grava uma Estrutura inteira manda a `versao` que leu.
- ⚠ **Depois do deploy (cadastro, uma vez):** Juntar os nomes parecidos do sheer, conferir os cortes com "sai de outra barra"
  e reemitir o PED-2026/0025 (Conferir com o plano de agora → Reemitir).
- **Em aberto (decisão do cliente):** na etiqueta do rolo 100 × 50, um grupo de iguais longo em 2 linhas tira a linha da cor
  e da largura (o aviso diz o que saiu).

## Estado (08/12/2026, 5ª entrega) — EM PRODUÇÃO desde 08/12/2026 21:17 (commit 2df4eb2, `aplicar-etiqueta-rolo.sh`): **ETIQUETA DOS ROLOS DE TECIDO**
Pedido do cliente (08/12): *"preciso de uma etiqueta para os rolos quando chegar identificar quem é quem para a produção."*
O rolo já tinha código (`R-0001`…, `pcp_tecido_rolos.codigo`) e é por ele que o Corte do tecido diz de qual rolo sai cada
faixa; faltava a etiqueta física. Aba **Estoque de tecido**:
- **O desenho** (`pcp/public/assets/js/etiqueta-rolo.js`, UMD puro — `window.PCPEtiquetaRolo`; usa o `esc`, o Code 128 e o
  `modulosCode128` de `etiqueta-desenho.js`; teste `server/test/etiqueta-rolo.test.mjs`): o CÓDIGO do rolo em letra grande, em
  **código de barras** (Code 128 B com 10 barras finas de margem branca dos dois lados — sem ela o leitor falha com a etiqueta
  colada num tecido escuro ou encostada no QR — e a barra fina em pontos inteiros da Argox: 0,125 mm × 4 = 0,5 mm; abaixo de
  2 pontos a tela avisa) e em **QR** (`index.html?rolo=R-0007`, gerado na página, com 2 módulos de margem branca); o grupo de
  **IGUAIS**, os **metros de entrada**, a coleção, a cor e a largura, o lote, a faixa do sheer (quando o rolo tem a sua) e a data
  de entrada no calendário de Curitiba; usado = "hoje N m". Etiqueta **baixa** (< 40 mm): QR na altura útil à direita, barras
  embaixo do texto; **alta** (≥ 40 mm): faixa do código de barras embaixo, na largura inteira, e também reservas e observação.
  ⚠ Toda área tem **ALTURA FIXA** (`geometria`: `topo_mm`, `linhas_mm`, `barras_altura_mm`): no PDF da janela de impressão o
  Chrome NÃO encolhe uma área flexível como faz na tela — o texto passava por cima do código de barras (a prévia estava certa).
  As linhas ficam numa coluna que quebra (`flex-wrap`): a que não cabe vai inteira para uma 2ª coluna fora da etiqueta (nunca
  sai cortada ao meio); na alta, cada linha quebra em até 2 — também o grupo de iguais (revisão). Tamanhos: **100 × 24 mm (padrão — a etiqueta das peças, a que já
  está na Argox)**, 100 × 50, 100 × 70 e outro (50–110 × 20–150 mm; fora disso, o padrão); cópias 1–10 por rolo; no máximo 1.000
  etiquetas por impressão (`ETIQUETAS_MAX`) e 500 rolos (`ROLOS_MAX` = o teto do servidor; o teste compara); o QR de cada rolo é feito uma vez só (as cópias reaproveitam).
- **A tela** (`tecido-estoque.js`, seção "ETIQUETA DOS ROLOS"): ao **cadastrar** ("+ Rolos") a janela das etiquetas dos rolos
  novos abre sozinha (fechar = imprimir depois); **🏷 Etiqueta** na linha do rolo; **🏷 Etiquetas dos rolos** na barra (os
  selecionados · os da lista ainda sem etiqueta · todos da lista); prévia ampliada de uma etiqueta de verdade, aviso do que não
  coube (medido em CADA rolo da impressão, fora da tela — `assinaturaDoTexto` agrupa os de texto igual —, com o grupo de iguais
  cortado; diz quais rolos); tamanho/cópias/QR lembrados no navegador (`localStorage` `pcp.estoque.etiquetaRolo`, com try/catch). A janela de
  impressão abre NO CLIQUE (antes do POST — pop-up depois de esperar o servidor pode ser bloqueado) e a impressão é pedida pela
  página depois do `load` (a CSP bloqueia script dentro da janela), o mesmo das etiquetas das peças. A lista marca **"sem
  etiqueta"** (ou 🏷 com quantas vezes e quando). Campo **"Rolo"** na barra para o **leitor de código de barras**: o código exato
  mostra só aquele rolo, sejam quais forem os filtros; depois do Enter o texto fica SELECIONADO (a próxima leitura substitui);
  Enter com um código fora da situação da tela procura em todas (não existe em nenhuma = "não encontrado" e a situação volta);
  apagar o campo volta à situação de antes; com a busca, as métricas do topo são as dos rolos achados; o lote também filtra.
  **Editar** ganhou **"Metros na entrada"** (o número grande da etiqueta; acompanha os metros enquanto o rolo não foi usado). **Atalho do QR** (`app.js`): `index.html?rolo=R-0007` abre o Estoque de tecido no rolo (`estqAbrirRolo`).
- **Servidor**: `db.js` (boot) `pcp_tecido_rolos.etiqueta_vezes INT NOT NULL DEFAULT 0` e `etiqueta_em TIMESTAMPTZ`;
  `formatarRolo` devolve as duas (chaves aditivas no `GET /api/pcp/tecido/rolos`); `lerIdsDasEtiquetas` (1–500, na ordem, sem
  repetir; mais de 2.000 ids recebidos = 422 ANTES de percorrer — revisão; 422 `campo: 'ids'`); `PUT /rolos/:id` aceita
  `metros_entrada` (> 0 e ≤ 2000; `COLUNAS_EDITAVEIS`); `registrarEtiquetas(ids)` (`tecido-estoque-db.js`): `+1` e `now()` num UPDATE (não mexe em
  metros, reservas nem `atualizado_em`; sem a trava do estoque), auditoria `tecido.rolo.etiqueta` por rolo, devolve os rolos na
  ORDEM pedida + `faltando`; nenhum = 404. Rota **`POST /api/pcp/tecido/rolos/etiquetas { ids }`** (CSRF; quem VÊ o estoque —
  `estoque:ver`/`fila:ver` — E edita o estoque ou imprime etiquetas — `estoque:editar`/`fila:editar`/`etiquetas:editar`).
- Testes sem banco: `npm test` = **225**. `server.js VERSAO = '2026.12.08f'`; `index.html` com `etiqueta-rolo.js` e
  `tecido-estoque.js` em `?v=20261208f` (`app.js`, `manual.js` e `style.css` em `?v=20261208e`).
- **Provado na réplica:** API **24** (ordem, contagem, `atualizado_em` intacto, repetidos, `faltando`, 404, 422 × 5, 403 sem CSRF,
  auditoria, esgotado também imprime, permissões de 4 usuários); navegador **43** (oferta depois do "+ Rolos", prévia com tudo
  dentro da etiqueta, 2 cópias = 4 etiquetas na ordem, `@page`, diálogo pedido uma vez, "sem etiqueta" → 🏷, seleção, outro
  tamanho e limites, aviso das barras finas, preferências, o campo Rolo com o leitor, o QR `?rolo=`, permissões na tela, nenhum
  erro no console); **papel 32** (8 tamanhos × 4 rolos — típico, textos longos, mínimo, código de 8 caracteres —: PDF no `@page`
  → 203 dpi em 1 bit → o Code 128 e o QR **lidos** pelo zxing-cpp em todos, menos o 50 × 20 — barra de 1 ponto, avisado —;
  uma página por etiqueta; nada do que identifica o rolo fora da etiqueta; 0 pixel de texto na faixa do código de barras).
  Roteiros no scratchpad da sessão (não versionados).
- **Revisão adversarial (08/12, antes do deploy — 23 apontamentos, 15 confirmados, ~9 distintos; corrigido na mesma entrega):**
  a lista de ids era O(n²) e só conferia o teto depois (200 mil ids paravam o processo ~17 s); a tela deixava pedir 501–1.000
  rolos (o servidor recusa) — agora barra; janela de impressão fechada antes da resposta dava "para a impressora" — agora diz
  que nada foi impresso; o aviso do que não coube media só o 1º rolo e não via o grupo de iguais cortado — agora mede cada rolo;
  o grupo de iguais longo saía cortado justo nas etiquetas MAIORES (dois grupos iguais no papel) — agora quebra em 2 linhas;
  o leitor no campo Rolo emendava a 2ª leitura na 1ª; as métricas com a busca somavam o tecido inteiro; os metros de entrada
  (número grande da etiqueta) não se corrigiam; o script de deploy dava ATENÇÃO falso nas Estruturas sheer (conferia a regra
  de 27/11) e o DEPOIS DO DEPLOY não dizia para reemitir o PED-2026/0025 e reimprimir as etiquetas. Provas refeitas: API 24,
  navegador 43 + 14 (Editar e leitor) + 5 (aviso em outro tamanho), papel 32, e os roteiros da revisão.
- ⚠ **Para quem for mexer:** (a) área nova na etiqueta = altura FIXA calculada em `geometria` (nunca flex que encolhe — o
  PDF não encolhe) e o teste do papel; (b) o desenho é PURO: o QR vem da página (`opts.qr`), que precisa do `qrcode` vendorizado;
  (c) imprimir não é editar o rolo — não usar `atualizarRolo` nem a trava do estoque para registrar etiqueta.
- **Limites/opções (não feitos):** não há modelo editável para a etiqueta do rolo (o desenho é fixo, com os tamanhos);
  a impressão registra mesmo se o operador cancelar o diálogo (o contador diz "impressa"); o leitor no campo "Rolo" depende do
  foco no campo (não há captura global do leitor na página).

## Estado (08/12/2026, 4ª entrega) — EM PRODUÇÃO desde 08/12/2026 21:17 (dentro do `aplicar-etiqueta-rolo.sh`): **CUSTO REAL DA MATÉRIA-PRIMA DO PEDIDO**
Pedido do cliente (08/12): *"no fim da produção eu faça um registro de custo real da matéria-prima após produção (...)
preciso estimar o quanto isso custou de fato. Fora as perdas, pois quando sobra pouco demais devo calcular como custo."*
**Só ADMINISTRADOR** (o PCP não recebe dinheiro): Lote de produção → Planejado × consumido → **"Custo real da matéria-prima"**
(`pcp/public/custo-real.html` + `assets/js/custo-real.js`).
- **A conta** (`server/src/custo-real.js`, puro — `test/custo-real.test.mjs`), linha a linha do Planejado × consumido; usado =
  o apontado (sem apontamento, o planejado — a linha diz "pelo plano"):
  · TECIDO = (metros usados + perda) × R$/m. Perda (`perdaDoTecido`) = as pontas de rolo do plano (`ponta_m`) menores que
    `consumo.sobra_minima.tecido_m` + o começo de cada rolo NOVO (a "ponta do rolo" das margens de produção, `folgas.ponta_rolo_cm`;
    rolo com `estoque` não conta). Peças fora do plano: perda 0 com aviso;
  · PERFIS = (barras usadas × barra − sobra que voltou ao estoque) × R$/m; a sobra que volta = a informada no registro › a
    apontada › a do plano (`sobra_guardar_m`: só as sobras ≥ `sobra_minima.perfil_cm`); perda = o cobrado − os cortes;
  · COMPONENTES e INSTALAÇÃO = quantidade usada × custo unitário.
- **Preços do Núcleo** (`custo-real-db.js`): o R$/m do TECIDO pelo `POST /relatorio-orcamento` do pedido (o MESMO corpo da lista
  de materiais — `listaMateriaisDosPedidos(..., { rota: 'relatorio-orcamento' })`; o preço da COR na largura, do `aproveitamento[].larguras`
  custo ÷ comprimento) e o custo de cada componente pelo `GET /catalogo/avulsos?com_ocultos=1` (`buscarMateriaisNucleo`, cache 5 min;
  custo efetivo, alumínio pelo peso). Os preços de um pedido ficam 2 min na memória ("Buscar os preços de novo" renova).
- **Código do Núcleo**: em produção NENHUM componente nem corte das Estruturas tem o código (04/12: 0 de 230 e 0 de 219) e os nomes
  diferem ("Tubo 32mm Natural" × "Perfil rolô tubo 32mm PE-0,32") — a tela oferece a lista do Núcleo (os usados no pedido primeiro);
  o código escolhido vale para os próximos pedidos (`pcp_config.custo_materiais`, `{ "perfil|<nome>" | "componente|<nome>": sku }`).
  Ordem: o escolhido no registro › o `sku` do componente na Estrutura › o de-para gravado. Sem código e sem custo digitado = a
  linha fica SEM CUSTO e fora do total (a tela diz quantas). Custo digitado à mão (ex.: o preço da nota) vence o do Núcleo.
- **Registro**: `pcp_custo_real` (boot): retrato das etapas, totais, ajustes, obs, por; registrar de novo acrescenta (histórico);
  só com o plano EMITIDO (409). Abrir de novo traz os ajustes do último registro. Rotas (`requireAdmin`; POST com CSRF):
  `GET /api/pcp/pedido/producao/custo?pedido=[&renovar=1]`, `POST /api/pcp/pedido/producao/custo {pedido, ajustes:[{etapa, chave,
  perda?, sobra_volta?, custo_unit?, sku?}], registrar?, obs?}` (422 número inválido), `GET /api/pcp/producao/custo/:id`.
- Testes sem banco: `npm test` = **210**. `server.js VERSAO = '2026.12.08d'`; `producao.js` em `?v=20261208d`.
- **Provado na réplica** (pedido 2026/1348, Núcleo v14.107): tecido 2,20 m R$ 37,95/m e 2,90 m R$ 74,25/m (a cor OFF WHITE), 14 pontas
  pequenas (6,56 m de perda); Bandô Vision com o código escolhido: 71 barras × 6 m − 13,87 m que voltam = 412,13 m (perda 4,71 m);
  registro gravado; 422/403; tela no navegador (link só para o administrador, recalcular, registrar, 0 erros).
- ⚠ **Limites/pendências (decisão do cliente):** (1) o custo unitário é o do cadastro do Núcleo de HOJE (sincronizado do Compras para
  os componentes com de-para) — o preço pago de verdade de cada rolo/barra (nota) entra digitado; (2) a perda do tecido por rolo é a
  do PLANO (a sobra real de cada rolo não é apontada no nível "pedido"; corrige-se digitando a perda); (3) motor/emissor seguem como
  componentes (quantidade × custo); (4) não há relatório do período (um registro por pedido); (5) o Compras/Financeiro não recebem
  este custo.

## Estado (08/12/2026, 3ª entrega) — EM PRODUÇÃO desde 08/12/2026 21:17 (dentro do `aplicar-etiqueta-rolo.sh`; Núcleo v14.107 antes): **O CORTE DO SHEER É (ALTURA + FOLGA DO TUBO) × 2**
Relato do cliente (08/12) com a etiqueta do PP171-1 (PED-2026/0025, Soft Sheer Mini com bandô Vision, 128 × 303, tubo 32): a
etiqueta dizia "A 621,0" e o Corte do tecido "PCP: 646,0". Os dois documentos imprimiam o plano do Núcleo (621 = 2 × 303 + 15);
o 646 era a Estrutura `(A+20)*2`, posta pelo PCP em 01/12 para compensar. Correção dele: *"a fórmula é (3,03 + 0,15) × 2 + a
regra da faixa. isso no tubo 32. já no tubo 40 é outro"*. O corte vem do **Núcleo v14.107** (`produtos/CLAUDE.md` § v14.107);
aqui:
- **`db.js`** (boot, UMA vez — marca `pcp_config.migracao_sheer_folga_dobrada`; mapa `SHEER_FOLGA_DOBRADA`): as 8 Estruturas sheer
  passam a `(A + 15) * 2` (tubo 32) e `(A + 20) * 2` (40/47) — só quando a fórmula é a de 29/11 (`2*A + 15/20`) ou, na Bandô
  Vision, o `(A+20)*2` de 01/12; qualquer outra edição fica. O semente (`data/estrutura-produtos.json`) segue com a de 29/11: a
  instalação nova é corrigida pela mesma migração no 1º boot.
- **`producao.js regraDaLinhaDoNucleo`** (exportada): a regra `sheer_folga_dobrada` sai "(altura + 15 cm) × 2".
- `bin/conferir-lista-materiais.js --sonda-folga-sheer` (0 pronto · 3 Núcleo anterior · 5 não deu); `/healthz` `2026.12.08c`.
- Provado na réplica (pedido Neodent, peça PP1089-1 = 128 × 303): lote, documento e etiqueta com **125 × 636**, nenhuma peça
  divergindo da Estrutura; `npm test` 205.
- ⚠ **Plano JÁ EMITIDO não muda sozinho**: no PED-2026/0025, Lote de produção → "Conferir com o plano de agora" → "Reemitir"
  (as reservas de rolos são refeitas) e reimprimir as etiquetas. Com o cadastro de produção o pedido vai de 845,28 m para
  868,16 m (sem estoque); a peça 128 × 303 corta 6,36 m e puxa 6,56 m.

## Estado (08/12/2026, 2ª entrega) — EM PRODUÇÃO desde 08/12/2026 16:09 (commit a4f5262, `aplicar-etiquetas-por-selecao.sh`): **ETIQUETAS — IMPRIMIR SÓ UMA PARTE**
Pedido do cliente (08/12), antes de aplicar o QR: *"a impressão das etiquetas, só consigo imprimir tudo, gostaria de poder
imprimir por parte, por rolo, por ambiente e etc. ou até mesmo uma só peça."* **Apurado:** a aba imprimia o pedido inteiro
(ou um setor inteiro); a reimpressão de uma peça só existia nas 6 etiquetas que a prévia desenha de cada setor.
- **A regra** (`server/src/etiquetas-selecao.js`, puro — `test/etiquetas-selecao.test.mjs`): a TELA escolhe as peças e manda
  os ids (`selecao.pecas` — imprime-se o que se viu); o SERVIDOR monta as etiquetas do pedido INTEIRO na sequência do plano
  (a posição "037/350", rolo · faixa, é a mesma da impressão completa) e só então separa as escolhidas (`aplicarSelecao`).
  **Imprimir uma seleção NÃO emite o plano** (uma etiqueta de teste não reserva rolos do estoque): vale o emitido ou o
  calculado agora. `nao_impressas` = só as peças que ainda não tiveram etiqueta impressa NAQUELE setor.
  `contarImpressoes`/`vezesImpressa` leem o histórico (`pcp_etiqueta_log`: linha antiga sem setor nem `detalhe` = todos os
  setores; seleção com "só as que faltam" grava as peças de cada setor em `detalhe.grupos[].pecas` — `gruposDoHistorico`).
  `coberturaDasEtiquetas` (Visão geral do lote): por setor, quantas peças do pedido já têm etiqueta (`pecas_impressas`,
  `pecas_total`, `completas`) e se a ordem em que CADA UMA foi impressa ainda é a do plano (`em_dia`); `parciais`.
- **Etiqueta da prévia** (`GET /etiquetas/dados`): `parte` (pedido por partes — `partesDosPedidos`), `comodo`, `rolo`
  (`sequencia-plano.js roloDaPeca`: `{chave, nome, tecido, largura_m, n, codigo, a_comprar, faixa, fora}` — o rolo do Corte
  do tecido) e `impressa` (quantas vezes neste setor). **`POST /etiquetas/imprimir`** aceita `selecao {pecas, nao_impressas?,
  descricao?}` (422 vazia/inválida/acima de 5.000 peças/nada a imprimir) e devolve `selecao {pecas, etiquetas, descricao,
  fora, ja_impressas}`; o log grava `completo: false` + `selecao`; só os pedidos com etiqueta impressa entram no histórico.
  `GET /etiquetas/log` → `parcial`, `selecao`. O caminho antigo `peca_ids` (avulsa) segue aceito.
- **Tela** (`pcp/public/assets/js/etiquetas-selecao.js`, UMD puro — `window.PCPEtqSelecao`; `etiquetas.js`): quadro
  **"Imprimir só uma parte"** — Parte, Ambiente, Rolo do tecido, Item do pedido (cada lista com quantas peças; as de
  ambiente/rolo/item se restringem pelos outros filtros; a de Parte traz sempre todas), busca (código `PP961-1` = aquela
  peça; o resto = "contém", sem acento) e "só as que ainda não têm etiqueta"; o botão vira "Imprimir a seleção — N
  etiqueta(s)"; cada setor com "N de M" e "Ver a lista das peças" (ordem, código, item, parte, ambiente, no plano, medida,
  já impressa) com o 🖨 de cada linha; o 🖨 em cima de cada etiqueta da prévia; histórico com "O que saiu". Atalho
  `index.html?etiquetas=PED&parte=PARTE 3` (o Lote de produção tem um por parte, na linha Etiquetas da Visão geral, que
  passa a dizer "N de M peça(s)" por setor e quantas impressões foram parciais).
- **Correção (defeito antigo):** a janela de impressão herda a CSP da página (`script-src 'self'`) e o `<script>` escrito nela
  não rodava — o diálogo de impressão não abria sozinho (o operador dava Ctrl+P). Agora a página pede a impressão da janela
  depois do `load` (o ouvinte entra DEPOIS do `document.open`, que apaga os ouvintes da janela), uma vez só.
- Testes sem banco: `npm test` = **204**. `server.js VERSAO = '2026.12.08b'`; `app.js`, `etiquetas.js`, `etiquetas-selecao.js`,
  `manual.js` em `?v=20261208b` (index.html) e `producao.js` em `?v=20261208b` (producao.html).
- **Provado na réplica** com o PED-2026/1348 (350 peças, 8 partes, 104 ambientes, 33 rolos; Núcleo v14.106): API **27**
  (parte, "só as que faltam", rolo num setor, uma peça, recusas, histórico, Visão geral, a impressão completa como antes) e
  navegador **20** (atalho com a parte, listas restritas, impressão com o diálogo chamado uma vez, filtro mantido, rolo, busca,
  🖨 da lista, histórico, Lote de produção). Roteiros no scratchpad da sessão (não versionados).
- ⚠ **Para quem for mexer:** (a) a seleção é por PEÇA (todos os setores escolhidos imprimem a mesma lista) — campo novo de
  filtro entra em `etiquetas-selecao.js` da página (`opcoes`/`selecionadas`/`descricao`) e o servidor não muda; (b) a
  impressão de seleção nunca emite plano nem reserva rolo — não ligar sem decisão; (c) a numeração "037/350" é do pedido
  inteiro: não renumerar a seleção.
- ⚠ **Achado no ensaio do deploy (08/12):** a guarda `grep -qF "WHERE id = $1 …"` do script do QR (publicado e não aplicado)
  tinha `$1` entre aspas DUPLAS — com `set -u` o bash para com "unbound variable" e o deploy abortaria em produção. Corrigido
  nos dois scripts (aspas simples). O `deploy/checar-guardas.py` não pega esse caso (lê o texto como literal); quem pega é o
  ensaio inteiro no `/var/www` simulado — guarda nova com `$` no texto procurado vai SEMPRE entre aspas simples.
- ⚠ **Limites/opções (não feitos):** filtro por FAIXA ou por BARRA do corte dos perfis (hoje: rolo do tecido); um "rolo" é o
  do documento Corte do tecido — com rodadas por parte, o mesmo nº de rolo pode aparecer em rodadas diferentes (a chave é o
  tecido + largura + nº, como no documento).

## Estado (08/12/2026) — EM PRODUÇÃO desde 08/12/2026 16:09 (dentro do `aplicar-etiquetas-por-selecao.sh`): **ETIQUETAS — O QR EM CIMA DO CÓDIGO DE BARRAS E A SEPARAÇÃO DAS INFORMAÇÕES**
Pedido do cliente (08/12), vendo a prévia do editor com o modelo de produção (PED-2026/0025): *"achei ótimo, só queria ver
uma coisa, a possibilidade de mudar a posição do qrcode, pois se ele ficar em cima do codigo de barras talvez fique
melhor, outra coisa, seria bom ter algum tipo de fundo que seja visível o inicio e o fim de uma informação, como uma
margem para não confundir informações"*. Na prévia: o QR numa coluna só dele à direita das barras (campos com 53,5 × 22
mm), as informações umas coladas nas outras ("PEÇA: 01/01 PRODUTO: … COR PER: …") e "ENRL::"/"COM::" (rótulos escritos
com ":" pelo cliente; o desenho põe outro).
- **`layout.qr_posicao`** = `'lado'` (como sempre) | `'acima'` | `'abaixo'` — só no desenho `posicao: 'direita'` com QR
  impresso (`qrEmpilhado` em `etiqueta-desenho.js`): a coluna do código (`.et-cod`) empilha QR + barras + número
  (`'abaixo'`: barras + número + QR) e a raiz ganha a classe `et-emp`. **Só empilha quando CABE**
  (`colunaDoCodigo(modelo, L)` — a decisão é do MODELO e o HTML, o CSS e a `geometria` usam a mesma função): o QR com pelo
  menos 8 mm (`QR_PILHA_MIN_MM`; abaixo disso o QR de 33 módulos tem menos de 2 pontos da Argox por módulo e não foi lido
  na simulação) e as barras com 3 mm (`BARRAS_MIN_PILHA_MM`), mais o número (2,2 mm) e as folgas (0,6 mm); senão o QR fica
  **ao lado** (o desenho de sempre) e `geometria` devolve `pilha_recusada {qr_posicao, altura_min}` (com as margens
  automáticas, 16,8 mm de altura). Repartição: QR pedido vale (até as barras ficarem com 3 mm); barras pedidas com QR
  automático valem (até o QR ficar com 8 mm) e o QR fica com o resto (até 14 mm); tudo automático = QR com 55 % do resto
  (8–14 mm); centésimos para baixo (`paraBaixo`: a soma nunca passa). A coluna tem a largura das barras de sempre
  (`min(W × 0,32, 34)`), o QR centrado; os campos ganham `qr + 1,5 mm`. Devolve `empilhado`, `qr_posicao` e `cod.w`. Só QR
  (`codigo: 'QR'`): QR + número na coluna, com a largura **desta peça** posta na própria etiqueta (`style="width:…"` em
  `.et-cod`, como as barras do "embaixo"). Sem QR (`BARRAS`/`NENHUM`) ou código embaixo: a posição do QR não muda nada (o
  editor desabilita o seletor e diz por quê — `etqEdEstadoDoQR`, que também diz quando a etiqueta é baixa demais).
- **`layout.caixas`** = `'nenhuma'` (como sempre) | `'contorno'` | `'divisoria'` — só CSS (`cssDasCaixas`, ACRESCENTA
  regras ao CSS de sempre; o HTML não muda): contorno de 0,25 mm (2 pontos da Argox) com cantos de 0,6 mm em cada
  `.et-cp` (caixas com a altura do próprio texto: `align-items:center`), ou um traço fechando cada uma (sem no campo de
  linha inteira e no destaque). **A linha NÃO é borda:** borda fina é arredondada pelo navegador conforme o zoom (na
  impressão 0,25 mm vira 1 px = 0,265 mm; na prévia ampliada, 0,18 mm) e, somada linha a linha, a impressão cortava a
  última linha que a prévia dizia caber (achado da verificação, provado no PDF a 203 dpi). O contorno é `outline`
  desenhado por DENTRO da caixa do campo (`outline-offset:-0.25mm`), com o espaço dele reservado no `padding`: a caixa
  do campo é a moldura inteira, e o que o editor confere (a caixa cabe?) vale para a moldura (desenhado por fora, a linha
  de baixo da última linha podia sair cortada com o editor dizendo que cabia — revisão final); a divisória é `::after`
  posicionado na folga da direita (`position:relative` no campo). O encaixe é o mesmo na tela e no papel. Nos dois, o espaço entre as
  linhas passa a ser a margem de baixo do campo (`row-gap:0`): o `row-gap` dobrava na linha forçada por "linha nova" e,
  com as caixas, a diferença aparecia. **Fundo cinza testado e descartado** (simulado a 203 dpi, 1 bit): a Argox é
  térmica, o cinza sai pontilhado e as letras de 5–6 pt se perdem nos pontos — o servidor recusa `caixas: 'fundo'` (422).
- **Rótulo**: os dois-pontos são do desenho — o rótulo com ":" (ou espaços) no fim não sai mais com "::"
  (`htmlDoCampo`); rótulo só com ":" = sem rótulo.
- **Servidor** (`etiquetas-modelo.js`): `QR_POSICOES`, `CAIXAS`; `validarModelo` recusa valor fora da lista (e o que
  não é texto) com 422; `normLayout` grava os dois (padrão `'lado'`/`'nenhuma'`). **`layoutParaGravar(enviado,
  gravado)`** (POST e PUT): a opção de 08/12 que **não vem no corpo** preserva a gravada — a aba aberta ANTES do deploy
  roda o editor anterior, que não conhece `qr_posicao`/`caixas` e apagaria as duas ao salvar; tudo no padrão = `null` (o
  banco guarda null, como antes). **Editor** (`etiquetas.js`): os seletores "QR" e "Separar as informações" no bloco
  Desenho; `etqLayoutParaGravar` manda SEMPRE as duas opções escritas (voltar ao padrão = `'lado'`/`'nenhuma'`). Avisos:
  o QR que ficou ao lado (altura que faltou), o QR ou as barras menores que o pedido (o texto do "Só QR" não fala de
  barras), o código (QR/barras/número) passando da margem (`etqEdCodigoFora`), o número cortado na coluna, a linha
  separadora fora (`.et-hr`) e o campo cortado por 1–2 px (`etqEdCortado`: largura do texto por `Range` × espaço útil, na
  mesma escala — o `scrollWidth` arredondado deixava passar); "Não couberam" sugere o QR em cima só quando ele caberia e
  lembra que o contorno gasta altura.
- **Contrato preservado:** modelo sem as chaves (ou com `lado`/`nenhuma`) = o MESMO HTML, o mesmo CSS e a mesma
  geometria do código anterior — conferido em 5.400 combinações (larguras, alturas, códigos impressos, desenhos, códigos
  de peça; roteiro no scratchpad da sessão) e nos testes.
- Testes sem banco: `npm test` = **194** (`etiqueta-desenho.test.mjs`: QR em cima/embaixo — a prévia do cliente 53,5 →
  64,5 mm —, automático em 5 tamanhos, QR grande demais, só QR com a largura da peça, sem QR, código embaixo; a coluna só
  quando cabe — 16 mil combinações de altura, margem, QR, barras e número, HTML × CSS × conta decidindo igual, o QR nunca
  abaixo de 8 mm empilhado, o limite exato de 16,8 mm; as barras pedidas; separação — só acrescenta regras, nenhuma borda
  que ocupe lugar no campo, só preto e branco, HTML igual; o "::"; `etiqueta-modelo.test.mjs`: validação, gravação e a aba
  antiga que não apaga as opções).
  `server.js VERSAO = '2026.12.08a'`; `index.html` com `etiqueta-desenho.js`, `etiquetas.js`, `manual.js` e `style.css` em
  `?v=20261208a`. Prévias renderizadas (tela e simulação da Argox a 203 dpi) no scratchpad da sessão.
- **Verificação independente (08/12, antes do deploy — revisão do código, editor de verdade na réplica e matriz de 80 mil
  combinações com impressão simulada a 203 dpi e leitura dos códigos):** o contrato vale (0 diferenças em 752 mil
  comparações fora o "::"); achados corrigidos na mesma entrega — o contorno (e, raramente, a divisória) cortava a última
  linha no papel com o editor dizendo que cabia; o QR automático empilhado caía abaixo de 8 mm (até sumir) em etiqueta
  baixa, sem aviso, e não era lido; as barras pedidas encolhiam sem aviso; o "Só QR" com a largura da coluna pelo código de
  exemplo; a aba antiga apagando as opções; o aviso do "Só QR" falando de barras; caixas esticadas com o texto no alto; e
  três pré-existentes nos avisos (campo cortado por 1–2 px, linha separadora fora, código fora da margem). Não mexidos
  (pré-existentes, documentados): no desenho de sempre o QR automático e as barras não se limitam pela área com margem
  grande, nem as barras altas no "embaixo" — agora o editor AVISA (`etqEdCodigoFora`).
- **Revisão final (08/12, antes do deploy):** geometria × HTML × CSS em 300 mil combinações, editor de verdade (14/14) e
  API (19/19) certos; corrigido — a moldura de baixo da última linha cortada no papel com o aviso verde (contorno por
  dentro da caixa; varredura de 2.970 etiquetas: nenhuma moldura cortada sem aviso); a PRÉVIA não era o papel (a borda
  tracejada de 1 px ocupava 0,53 mm e a ampliada com `zoom` remontava o texto na escala — uma linha a mais e um campo
  fora): o tracejado virou `outline` por dentro (não ocupa lugar) e a ampliada é desenhada com `transform: scale` (0 de
  3.510 casos com a ampliada diferente do papel; o CSS da prévia é a ÚNICA diferença para o código de produção — 5.400
  comparações); o aviso do "Só QR" falava em código de barras; a altura mínima dita pelo editor arredondada para CIMA
  (margem com 2 casas); o PUT lê o desenho gravado com a linha TRAVADA (`FOR UPDATE`) — a aba antiga e a nova gravando
  juntas desfaziam a opção nova (18 de 150 rodadas → 0). Pré-existente, NÃO mexido (07/07/2026): a CSP (helmet,
  `script-src 'self'`) bloqueia o `window.print()` automático da janela de impressão das etiquetas — o operador dá
  Ctrl+P; correção simples (chamar `print()` pelo opener depois do `load`), se o cliente quiser.
- ⚠ **Para quem for mexer:** (a) opção nova de desenho = `layoutDe` (página) + `normLayout`/`validarModelo` (servidor) +
  `etqLayoutParaGravar` (editor) + `CHAVES_NOVAS_DO_LAYOUT` (se a tela anterior não a conhece) — o teste confere que página
  e servidor aceitam os MESMOS valores; (b) nada de cinza no papel — a Argox só imprime preto (o teste das caixas confere as
  cores); (c) a coluna empilhada tem altura fixa: elemento novo nela entra em `colunaDoCodigo` e na conta de `geometria`;
  (d) linha desenhada num campo NUNCA como borda (o encaixe da prévia ampliada e o do papel divergem): `outline` ou
  pseudo-elemento fora do fluxo.
- ⚠ **Pendências/opções (decisão do cliente):** o modelo de produção não foi trocado — as opções entram pelo editor; a 1ª
  impressão com o contorno precisa ser conferida na Argox (a linha de 0,25 mm = 2 pontos).

## Estado (07/12/2026, 3ª entrega) — EM PRODUÇÃO desde 08/12/2026 03:48 (commit 2728cc7, `aplicar-etiquetas-desenho.sh`): **ETIQUETAS — MAIS CAMPOS, O DESENHO DO MODELO E O EDITOR COM PRÉVIA**
Pedido do cliente (07/12; as palavras dele ficaram na conversa anterior, o resumo é este): a etiqueta com **mais campos
(o tubo no tipo da peça, por exemplo)**, **melhor uso do espaço** da etiqueta de 100 × 24 mm, um **editor mais
flexível** e a **revisão do Corte dos perfis**. **Apurado:** o tipo da peça que chega do Comercial é só "Cortina Rolô" (o
tubo está na cotação — `spec_nucleo.nucleoTuboAuto` / `nucleoProdutoNome` "… (tubo 32)" — e no plano de corte); o modelo de
produção espremia 13 campos em ~42 × 22 mm ao lado das barras e do QR; o editor era uma lista sem prévia; o campo "Lado do
acionamento" **nunca saía** (o Comercial manda `lado_do_comando` e a etiqueta lia `acionamento_lado`/`lado`).
- **Campos novos** (`server/src/etiquetas-modelo.js CAMPOS_ETIQUETA`): `produto_tubo` ("Cortina Rolô · tubo 32"; não repete
  o tubo quando o nome já o diz), `tubo` ("32 mm"), `modelo` (como a venda cotou), `estrutura` (a Estrutura do PCP),
  `item` (nº do item no pedido), `peca_pedido` (214/350), `altura_comando`, `enrolamento`, `tecido_corte` (L × A cm) e
  `cortes_perfil` (os cortes de perfil da peça — os dois do PLANO de produção), `_texto` (texto fixo = o rótulo) e `_linha`;
  qualquer `attr:<chave>` do formulário do Comercial com nome e unidade (`ATRIBUTOS` em `etiqueta-desenho.js`: Sim/Não,
  "1,90 m"). As chaves de antes ficaram (o teste confere as 24).
- **O tubo** (`tuboDaPeca`): o forçado pelo admin (`nucleoTuboManual`) › o equiparado (`cotacao.tubo_equiparado`) › o do Motor
  (`nucleoTuboAuto`) › o "(tubo NN)" do nome cotado › o da Estrutura do PCP **só nas famílias de rolô** (na HORIZONTAL o campo
  "tubo" da Estrutura é a lâmina). Com o plano de produção, **o plano vence** (`etiquetaComOPlano`: o tubo efetivo do plano
  de corte, a Estrutura e o nº do item dos documentos; `tubo_origem` = `plano` | `venda` | `estrutura`).
- **O plano na etiqueta** (`sequencia-plano.js dadosDoPlanoPorPeca`): o plano é lido quando algum setor segue o plano **ou**
  quando o modelo de algum setor mostra um campo de `fonte: 'plano'` (`modeloUsaPlano`) — sem plano (pedido antigo, Núcleo
  fora) esses campos saem vazios. O lote não muda de forma (o retrato do plano emitido é o mesmo).
- **O desenho** (`pcp_etiqueta_modelos.layout` JSONB, coluna no boot; NULL = o desenho de sempre): `{posicao: direita |
  embaixo, qr_mm, barras_mm, margem_mm, numero}`; "embaixo" = os campos com a largura até o QR e as barras numa faixa
  embaixo (100 × 24 mm: campos ~80,3 × 16,1 mm; barra fina 0,33 mm ≈ 2,6 pontos da Argox; abaixo de 0,19 mm o editor
  avisa). Em cada campo: `pt` (4–24), `quebra`, `linha_inteira`, `varias_linhas`, `destaque`. **O modelo sem `layout` sai
  com o MESMO HTML e as mesmas medidas de antes** (o teste confere; o Code 128 é byte a byte o de antes). O CSS de cada
  modelo é escopado (`.et.etm-<id>`): dois modelos na mesma folha não brigam (antes o último CSS valia para todos).
- **O editor** (`pcp/public/assets/js/etiquetas.js`, aba Etiquetas → Modelos): prévia de uma peça de verdade (a do pedido
  carregado; ◀ ▶; "Peça de exemplo"), em tamanho real e ampliada (até 3 ×, cabendo na tela), avisos medidos no DOM (não
  couberam / saem cortados / vazios / a barra do código / o espaço dos campos), sugestões (`SUGESTOES`: corte do perfil, corte
  do tecido, montagem), Duplicar, mover/remover campos, "Outro campo…" do formulário do Comercial. **Setores**: o editor diz
  em que setor o modelo vale DE FATO (a regra do servidor: o 1º modelo que lista o setor, padrão antes, depois o mais antigo;
  sem setor = coringa) e oferece "Ao salvar, tirar esse(s) setor(es) do(s) outro(s) modelo(s)" — gravado DEPOIS do modelo, e
  nunca deixando outro modelo sem setor (viraria o coringa e os setores sem modelo passariam a imprimir).
- **Corte dos perfis** (revisão com o PED-2026/0025): as medidas e o código de cada corte das barras são os mesmos que a
  etiqueta lista em "Cortes de perfil da peça" (350 peças, 1.400 cortes; teste em `sequencia-plano.test.mjs`). O documento
  não mudou — o vínculo está na etiqueta (o nome do PERFIL, como o título do grupo no documento).
- Rotas: `GET /etiquetas/campos` com `grupo`/`fonte`; `POST|PUT /etiquetas/modelos` com `layout` e as opções dos campos (PUT
  sem `layout` não mexe; `layout: null` volta ao de sempre — desde 08/12, menos a posição do QR e a separação, que só
  voltam ao padrão quando vêm escritas; 422 fora da faixa); `GET /etiquetas/dados` com `item_seq`,
  `peca_seq`, `pecas_pedido`, `tubo`, `tubo_origem`, `modelo`, `estrutura`, `tecido_corte`, `cortes[]` (`docs/API.md`).
- Testes sem banco: `npm test` = **185** (`etiqueta-modelo.test.mjs`, `etiqueta-desenho.test.mjs` — o módulo da página
  carregado como CommonJS — e 2 em `sequencia-plano.test.mjs`). `server.js VERSAO = '2026.12.07c'`; `index.html` com
  `etiqueta-desenho.js`, `etiquetas.js`, `manual.js` e `style.css` em `?v=20261207c`.
- **Provado na réplica** com o PED-2026/0025 liberado do Comercial real (Núcleo v14.106): API (campos; dados com o tubo do
  plano — 32 e 40 mm —, item, peça no pedido, Estrutura, corte do tecido e cortes de perfil; POST/PUT/DELETE do modelo com o
  desenho: o nome não mexe no desenho, o desenho não mexe nos campos, `layout: null`, 422, sem CSRF) e navegador **16 + 11**
  (o modelo de produção com o desenho de sempre e o lado do comando; a janela de impressão com 350 etiquetas, `@page` 100 ×
  24 e o CSS escopado; o editor gravando, editando e excluindo; o setor na ordem dos itens com modelo que usa o plano; os
  avisos dos setores, o "tirar dos outros" e a proteção do coringa). Roteiros no scratchpad da sessão (não versionados).
- **Revisão adversarial (07–08/12, antes do deploy; corrigido na mesma entrega):** (1) o tubo VENDIDO vence o do plano
  de corte (o do plano é o da variante de corte — na linha 53 da tabela ele diz 47); o plano só completa e a divergência
  vira aviso; peça que não é de rolô não sai com tubo; o "(tubo NN)" do nome cotado vem antes do tubo natural do Motor;
  (2) etiquetas na ordem dos ITENS com campo do plano no modelo: só o plano JÁ emitido — a impressão não calcula, não emite
  e não reserva rolos por causa do modelo; (3) cortes de perfil com as quantidades do documento (quantidade 0 não sai);
  (4) código "embaixo": o número não passa por cima do QR (barra fina ≥ 0,19 mm; o número corta com "…"; o editor avisa);
  (5) "Demais atributos" só esconde lado/altura/enrolamento quando o modelo mostra o campo próprio; (6) validação do
  modelo (setores, código impresso, nome em branco, chave `attr:`, id) e o nome de um modelo excluído fica livre. Editor e
  script de deploy conferidos depois (HTML escapado em todo texto vindo do cadastro/Comercial; CSS só com números e a
  classe saneada; guardas 220/0).
- ⚠ **Para quem for mexer:** (a) campo novo = `CAMPOS_ETIQUETA` (servidor) + `valor()` em `etiqueta-desenho.js` + o teste;
  campo que vem do plano leva `fonte: 'plano'` e entra em `dadosDoPlanoPorPeca` — **sem mexer no retrato do plano**
  (`detalhesDaPeca` e as chaves do lote entram na comparação "emitido × agora"); (b) o desenho do modelo sem `layout` é
  contrato: não mude o HTML/CSS dele sem decisão (é o que está impresso hoje); (c) todo texto da peça passa por `esc` (o teste
  de injeção cobre campo, rótulo, texto fixo e código); (d) a regra "qual modelo o setor usa" existe nos dois lados
  (`resolverModelo` no servidor, `etqModeloDoSetor` no editor) — mudou uma, mude a outra.
- ⚠ **Pendências/opções (decisão do cliente):** (1) o modelo de produção não foi trocado — os campos novos entram pelo
  editor (Duplicar → sugestão → setores → "tirar dos outros"); (2) **uma etiqueta por CORTE de perfil** (hoje é uma por peça
  e setor: no Corte Perfil a etiqueta sai na 1ª barra em que a peça aparece e lista os cortes dela) — dá para fazer como
  uma sequência nova do setor, com o perfil e a medida de cada corte, mas multiplica as etiquetas (1.400 no 2026/1453 contra
  350); (3) um índice "peça → barras" no fim do Corte dos perfis, para achar um corte que faltou; (4) a prévia é a tela —
  a 1ª impressão de um modelo novo precisa ser conferida na Argox (largura da barra fina, contraste do destaque).

## Estado (07/12/2026) — EM PRODUÇÃO desde 07/12/2026 14:10 (commit 4c3aadc, `aplicar-estoque-de-tecido.sh`; Núcleo v14.106 antes): **ESTOQUE DE TECIDO + PLANO DE CORTE POR ROLO FÍSICO**
Pedido do cliente (04/12), com o pedido 2026/1453 (PED-2026/0025 — Neodent, 350 peças em 8 partes; SHEAR ELEGANCE
TRADICIONAL · OFF WHITE): *"preciso que as peças desses ambientes estejam dentro do mesmo rolo (…) em rolos diferentes
pode dar diferença de tonalidade e até mesmo da faixa"*; *"um controle de rolos que vou usar na produção, pois os rolos
que vieram para essa produção são de quantidades diferentes"* (19 rolos de 3,00 m com 14 a 52 m e 1 de 2,20 m com 50 m);
no sheer, *"a faixa de tecido é 10 cm e a faixa de tela é 6 cm"*. **Decisões dele:** o estoque fica no PCP, cadastrado à
mão; rolos podem ser marcados como IGUAIS; o cômodo maior que um rolo só se divide entre rolos iguais, manta a manta, no
menor número de rolos — e (07/12) o PCP pode **escolher à mão** as peças de cada rolo; usa-se o estoque antes de comprar;
(07/12) "bater as faixas" continua somando antes do arredondamento ao passo. Quem planeja é o **Núcleo v14.106**
(`produtos/CLAUDE.md` § v14.106); a parte do PCP:
- **O estoque** — `server/src/tecido-estoque.js` (puro: leitura da lista de metros "50 51 47,5", rótulo dos iguais, situação
  do rolo, resumo por tecido; `test/tecido-estoque.test.mjs`), `tecido-estoque-db.js` (banco) e `routes/tecido-estoque.js`
  (`/api/pcp/tecido/*`). Tabelas no boot (`db.js`): **`pcp_tecido_rolos`** (código `R-0001`… pela sequência
  `pcp_tecido_rolo_seq`; coleção, cor, largura, `metros`, `metros_entrada`, `grupo` = o rótulo de IGUAIS, lote,
  `faixa_tecido_cm`/`faixa_tela_cm` = padrão do próprio rolo, situação `disponivel|esgotado|inativo`),
  **`pcp_tecido_reservas`** (rolo × pedido: os metros que o plano EMITIDO do pedido usa) e **`pcp_tecido_divisao`**
  (pedido × peça → rolo escolhido à mão). Permissão nova **`estoque`** (aba "Estoque de tecido"; quem vê/edita a fila também
  passa). Tela: `pcp/public/assets/js/tecido-estoque.js` — "+ Rolos" (vários de uma vez), marcar/desmarcar iguais, faixa do
  lote, reservado × disponível, "Registrar sobra", "Dar baixa pelo plano de um pedido", inativar/excluir.
- **O plano com os rolos** — `listaMateriaisDosPedidos([pedido], { rolos: true })` (o lote de produção e a Ficha de UM
  pedido): manda ao Núcleo `rolos` = `rolosDisponiveisParaPedido(pedido)` (cada rolo com o que tem livre: os metros menos o
  reservado pelos OUTROS pedidos — a reserva do próprio pedido não desconta) e, na peça, `rolo_fixo` (a divisão à mão).
  Só com UM pedido num bloco só; estoque vazio = nada é enviado (o plano sai por "rolos a comprar"). `producao.js`:
  `roloFisico(b)` e, no lote, por peça `tecido.rolo_codigo` / `rolo_id` / `rolo_a_comprar` / `comodo_plano`; por faixa
  `passo_cm` / `passos`; por largura `rolos_fisicos`, `n_rolos_estoque`, `metros_estoque`, `n_rolos_comprar`,
  `metros_comprar`; por tecido `rolos_fisicos`, `comodo_no_rolo`, `estoque`, `faixas_padrao`, `comodos[].rolos` / `dividido` /
  `iguais` / `sem_iguais` / `manual`; a **Lista de compra** pede só o que o estoque não cobre (`metros_a_comprar`,
  `rolos_estoque[]`).
- **Emitir o plano = RESERVAR os rolos** (`producao-emissao.js emitirPlano` → `gravarReservas(client, pedido, versao,
  usoDoEstoqueNoPlano(doc).usos)` na MESMA transação; 409 quando outro pedido reservou o rolo antes; trava
  `pg_advisory_xact_lock(hashtext('pcp_tecido_reservas'))` em toda escrita de reserva ou de metros). Reemitir troca as
  reservas do pedido; "plano igual ao emitido" não mexe nelas. A resposta traz `tecido_estoque {rolos_reservados,
  metros_reservados, comprar}` e `aviso_estoque` (a versão anterior usava estoque e o pedido já não tinha reservas — baixa
  ou sobra registrada antes). **A Ficha** (`GET /pcp/pedido/materiais` de um pedido) devolve `plano_emitido {emitido,
  versao, quando, reservas[], usa_estoque, confere, baixado}` (`situacaoDoPlanoEmitido`) e diz, no plano de corte: não
  emitido · emitido e conferindo (rolos reservados) · NÃO confere com o emitido · já baixado.
- **Divisão à mão** — `gravarDivisao(pedido, escolhas[{peca_id, rolo_id|null}])`: as peças têm de ser do pedido (422), os
  rolos disponíveis e do mesmo tecido (409), e mais de um rolo só com o MESMO grupo de iguais (422). Rotas `GET|PUT
  /api/pcp/tecido/divisao`. Tela: `pcp/public/assets/js/producao-divisao.js` (`window.PCPDivisao`) — no Corte do tecido,
  o quadro **"Cômodos maiores que um rolo"** → "Escolher as peças de cada rolo" (clicar/arrastar as peças entre os rolos
  iguais, estimativa de metros por rolo e "NÃO CABE", "Gravar e recalcular o plano", "Voltar ao automático"). O que o
  Núcleo não consegue respeitar volta como AVISO ("Divisão à mão: …") e a peça segue o automático.
- **Documentos** (`producao.js` da página, `ficha-producao.js`): cada rolo com o CÓDIGO, os metros do rolo, o grupo de
  iguais e os cômodos; "rolo a comprar" quando não é do estoque; a manta com "N × 16,0 cm" quando há padrão de faixas;
  quadro dos rolos físicos e o COMO LER com as duas regras.
- **Correção (defeito antigo, em produção desde o lote):** `diferencasDoPlano` comparava os `detalhes` da peça com
  `JSON.stringify` — o retrato volta do banco (JSONB) com as chaves em outra ordem e TODO plano emitido era acusado de
  "N peça(s) com a ESPECIFICAÇÃO alterada" ao conferir com o plano de agora; a reemissão de um plano idêntico pedia motivo.
  Agora compara `[rotulo, texto]` (`detalhesDe`); teste de regressão em `test/rolos-fisicos.test.mjs`.
- Testes sem banco: `npm test` = **161** (`tecido-estoque.test.mjs`, `rolos-fisicos.test.mjs`). `bin/conferir-lista-materiais.js
  --sonda-rolos` (Núcleo v14.106 pela versão do `/api/health` e por `parametros.comodo_no_mesmo_rolo`; 0 pronto · 3 Núcleo
  anterior · 5 não deu). `server.js VERSAO = '2026.12.07a'`; páginas em `?v=20261207a`.
- **Provado na réplica** com os dados de produção (branch `dados-producao`) e os três módulos de verdade (Comercial →
  Fábrica → Núcleo v14.106), o pedido 2026/1453 liberado e os 20 rolos do cliente cadastrados (16 de 43–52 m marcados
  iguais "A"): **850,08 m, os 20 rolos, nada a comprar** (sobram 56,92 m); 62 cômodos — 59 inteiros num rolo e 3
  divididos só entre rolos iguais; 172 mantas, todas múltiplas de 16 cm. Sem estoque cadastrado: 845,28 m em 18 rolos a
  comprar. Estoque pela API 11 · lote/emissão/reserva/Ficha/baixa 33 · navegador (aba, Corte do tecido, Lista de compra,
  emissão, Ficha) 18 · divisão à mão pela API 23 e no navegador 17. Roteiros no scratchpad da sessão (não versionados).
- ⚠ **Para quem for mexer:** (a) o estoque é do PCP — o Núcleo nunca grava rolo e nenhum outro módulo lê estas tabelas;
  (b) quem pedir a lista de materiais com `rolos` manda UM pedido (dois pedidos usariam o mesmo rolo duas vezes) — a
  Necessidade (vários pedidos) não manda; (c) reserva e metros só mudam dentro da trava (`comTrava` /
  `gravarReservas`); (d) chave nova do rolo no lote entra no RETRATO do plano — pense em `diferencasDoPlano` (`lugarDe`)
  e em `usoDoEstoqueNoPlano`; (e) texto que vem do cadastro (código, lote, obs, cômodo) passa por `esc()` nas telas.
- ⚠ **Limites conhecidos (não mexidos):** (1) reemitir depois da BAIXA replaneja o pedido inteiro e reserva de novo o que
  o plano usar do que sobrou (a emissão avisa — `aviso_estoque`); (2) o apontamento do consumido e a baixa pelo plano são
  coisas separadas (a baixa desconta o PLANEJADO; a sobra medida corrige); (3) pedido com mais de 2.000 peças (dois
  blocos) sai sem os rolos, com aviso; (4) a divisão à mão é por peça — peça que sai do pedido leva a escolha junto; rolo
  excluído apaga as escolhas dele (a peça volta ao automático); (5) o Compras não é avisado dos "rolos a comprar" (a
  Lista de compra do lote é o documento; a requisição ao Compras segue pela Necessidade); (6) a baixa de estoque de
  COMPONENTES na 1ª bipagem não tem relação com estes rolos.
- **Depende de**: **Núcleo v14.106 ANTES** (`aplicar-v14-106-rolo-fisico.sh`; o script daqui sonda e ABORTA;
  `PULAR_SONDAS=1` sobe assim mesmo — aí o estoque pode ser cadastrado, mas o plano ignora os rolos). Comercial,
  Logística e Financeiro: sem deploy. Tabelas no boot; não muda preço.
- **Revisão adversarial (07/12/2026, antes do deploy) — corrigido:** (a) **sobra sem pedido** num rolo reservado para
  2+ pedidos soltava a reserva de TODOS (a tela vinha com "todos os pedidos") → agora 422 pedindo o pedido; com UM pedido
  segue limpando o dele; (b) **excluir o pedido** não soltava as reservas dele (`pcp_tecido_reservas.pedido` é texto, sem
  cascata) → `soltarReservasDoPedido` no `DELETE /api/pcp/pedido`; (c) o **editor da divisão à mão** e o **cartão impresso
  do rolo** identificavam o cômodo só pelo NOME — a "Sala" do sheer e a do blackout se misturavam (peças de outro tecido
  gravadas num rolo do sheer; gravação sempre recusada; "Voltar ao automático" apagava o outro tecido; o rolo do blackout
  dizia "dividido: R-0001 + R-0002" do sheer) → o cômodo é tecido + nome (as peças do tecido saem das faixas do plano);
  a lista de cômodos divididos e o alerta da Ficha dizem o tecido; Gravar com trava de clique duplo; (d) o deploy avisa
  que leva junto o `e981f14 fix(auth)` e confere o `TRUST_PROXY`. **Pendentes baixos — corrigidos depois (07/12/2026, 2ª rodada):** (1) a 1ª impressão que não
  consegue emitir devolve `falha_ao_emitir` e o lote avisa ("o plano NÃO foi emitido… sem reservar os rolos") — a
  permissão segue a da impressão (`fila`/`consumo` ver), como antes; (2) falha ao ler o estoque ou a divisão à mão
  NÃO vira "sem estoque" em silêncio: a lista sai com `estoque_incompleto` + aviso, `fontes.estoque_incompleto` no lote
  e `emitirPlano` recusa com 503 (não apaga as reservas do pedido); (3) no corte por rodadas o
  `comodos[].rolos[].n` acompanha a renumeração dos rolos (teste em `rolos-fisicos.test.mjs`); (4) `gravarDivisao`
  confere, depois de gravar, a divisão do PEDIDO inteiro (`conferirDivisaoDoPedido`): a peça só num rolo do tecido
  dela (coleção/cor do item ou da `spec_nucleo`; 409) e o cômodo (Ambiente sem o nº da janela) só entre rolos iguais
  e da mesma largura, também entre gravações separadas (422; a transação desfaz); (5) trava de clique duplo nas
  ações da lista do Estoque de tecido (iguais, inativar/reativar, excluir — `estqUmaVez`); (6) o rolo do estoque
  impresso diz "N m livres para este pedido" (era "rolo de N m"; o tamanho do rolo não vem no plano). **Segue em
  aberto (observação):** `GET /pcp/pedido/materiais` sem `requirePerm` (já era assim; agora devolve códigos/metros
  das reservas). O algoritmo do Núcleo
  (`plano-rolos.js`) NÃO foi revisado nesta rodada.

## Estado (30/11/2026, 4ª entrega) — PENDENTE DE DEPLOY (`aplicar-data-de-entrega.sh`; Comercial v2.146.0 antes): **A DATA DE ENTREGA VEM DO COMERCIAL; O PCP ALTERA COM JUSTIFICATIVA**
Pedido do cliente (30/11): *"percebi que eu não consegui selecionar uma data de entrega na hora de virar pedido, só a
quantidade de dias, eu preciso ter como fazer isso, além do mais o PCP precisa dessa informação, além de poder alterar
(com justificativa) o prazo de entrega"*. O dono da data é o **Comercial v2.146.0** (`agenda-consultores/CLAUDE.md`):
o vendedor informa os DIAS ÚTEIS ou a DATA combinada ao virar pedido; na aprovação do Financeiro o pedido só com os dias
ganha a data (aprovação + dias ÚTEIS); depois ela muda só com JUSTIFICATIVA (`PATCH /pedidos/:id/entrega`) e fica no
histórico do pedido (que o Financeiro mostra). O prazo em dias que chega ao PCP (`prazo_dias`) é o NEGOCIADO (o da
proposta) — não acompanha a data. **Apurado aqui:** a liberação calculava a data como "aprovação + prazo" em UTC (a
aprovação depois das 21h pulava um dia), o vendedor chegava vazio (o detalhe não trazia o consultor) e a data do
cliente era editável livre, peça a peça, sem registro.
- **`server/src/entrega.js`** (puro — `test/entrega.test.mjs`): `dataDoPedidoComercial(p)` (`entregaPrometida.data` ›
  `dataEntregaPrometida` › aprovação + prazo na data LOCAL; `origem: 'comercial' | 'calculada'`), `entregaPeloComercial`
  (PED- com `pcp_pedido_info.comercial_id`), `validarAlteracao` (data de calendário, hoje ou depois, justificativa ≥ 5),
  `itensQueAcompanham(itens, dataAnterior)` (com a data anterior conhecida, só os itens sem data ou com ela; sem ela —
  pedido liberado antes desta versão —, todos), `STATUS_NA_PRODUCAO`.
- **`server/src/entrega-sync.js`**: `alterarEntregaDoPedido(pedido, {data, motivo, dataAtual}, usuario)` — pedido do
  Comercial: `PATCH /pedidos/:id/entrega` PRIMEIRO (`{dataEntrega, motivo, usuario, dataAtual}` — o nome de quem alterou
  vai para o histórico do pedido; `dataAtual` = a data que a Fábrica conhece, só quando ela veio do Comercial) e só então,
  numa transação, `data_cliente` de TODOS os itens + `pcp_pedido_info.data_entrega`; pedido manual/legado: só aqui;
  auditado (`pedido.entrega`). **Revisão de 01/12:** a tela manda a data que MOSTROU (`data_atual`) — se a daqui já é
  outra, 409 na própria Fábrica; se a do Comercial é outra (alterada lá e ainda não sincronizada), o Comercial responde
  409 `pedido_mudou` e **`atualizarEntregaDoComercial`** relê o pedido (`GET /pedidos/:id`), grava a data de lá nos itens
  que acompanham e a tela recebe 409 com a data de agora — nada é gravado por cima; a mesma data de novo (a resposta
  anterior se perdeu depois de o Comercial gravar) volta `inalterado` e os itens ficam com ela. `comercial-client.js`
  passa a repassar `codigo`/`dados` do erro do Comercial. `sincronizarDatasDeEntrega()` + `iniciarSyncEntrega()`
  (boot): a cada `ENTREGA_SYNC_MS` (padrão 15 min; 0 desliga; 1ª volta 1 min depois do boot) lê `GET /pedidos?status=`
  dos status de produção, e só onde o Comercial tem a data GRAVADA e ela difere da guardada, muda os itens que
  acompanham (o item que o PCP marcou com outra data fica) — auditado (`pedido.entrega.sync`). Comercial fora = tenta na
  próxima volta.
- **Liberação** (`routes/comercial.js`): `data_cliente` = `dataDoPedidoComercial(detalhe)`; `pcp_pedido_info.data_entrega`
  (coluna nova, boot) e o vendedor pelo `consultor` do detalhe.
- **Rotas** (`routes/pcp.js`): **`POST /api/pcp/pedido/entrega`** (`requireCsrf`, `pedido:editar`); `GET /pcp/pedido`
  devolve `info.data_entrega` + `entrega_pelo_comercial`; **`recusarDataLivre`** — `PUT /pcp/pedido` e `PUT /pcp/itens`
  respondem 409 quando mudam (ou apagam) a `data_cliente` de pedido do Comercial (a mesma data passa: o formulário manda
  o campo inteiro).
- **Tela** (`app.js`, `?v=20261130c`): Editar Pedido com o bloco **"Entrega"** (a data e a origem) e **"Alterar data de
  entrega"** (nova data + justificativa; no 409 a tela recarrega o pedido e mantém a justificativa digitada); o campo
  livre "Data do cliente" some no pedido do Comercial e fica desabilitado no modal do item. A aba **Comercial** do PCP
  (`comercial.js`, `?v=20261130c`) mostra a data GRAVADA no pedido (antes: aprovação + dias corridos); a **Ficha**
  (`ficha-producao.js`, `?v=20261130c`) diz "(prazo negociado: N dias úteis)" ao lado da data prometida.
- Testes sem banco: `npm test` = **136** (`entrega.test.mjs`). Provado na réplica com o Comercial e o Financeiro REAIS
  (roteiros no scratchpad da sessão, não versionados): e2e da data de entrega (Comercial → Financeiro → Fábrica, **54**:
  liberação com a data em dias úteis, PCP alterando, repetição `inalterado`, PCP por cima da data que não viu → 409 e a
  Fábrica trazendo a de lá, a tela com a data velha → 409 local, sincronização idempotente, o histórico do Financeiro
  com o PCP como autor) e o Editar Pedido no navegador (data do Comercial, justificativa curta recusada, salvar, salvar
  o resto do pedido mantém a data, a alteração do PCP no histórico do Financeiro).
- `server.js VERSAO = '2026.11.30c'`.
- **2ª revisão adversarial (01/12, antes do deploy):** `parseDate` lê 'AAAA-MM-DD' como data de calendário; o modal "Ver" não manda a data travada; `producaoDoPedidoEmitida` sobrepõe a data de agora; a tela manda `data_atual` = a data que mostrou; item movido para pedido do Comercial leva a data do destino; `entrega.js isoLocal` = calendário de Curitiba e o fallback da liberação = dia UTC + corridos (a conta do Comercial para o pedido antigo); `pedido_encerrado` → 422; a sincronização guarda a data dos pedidos liberados antes (só `pcp_pedido_info`). Testes 136.
- ⚠ **Para quem for mexer:** (a) a data de entrega de pedido do Comercial NÃO se edita no PCP por fora do
  `alterarEntregaDoPedido` — todo caminho novo que grave `data_cliente` passa por `recusarDataLivre`; (b) a ordem é
  Comercial primeiro, banco depois: se o banco falhar depois do Comercial aceitar, a sincronização corrige na próxima
  volta (a data do Comercial manda); (c) o 401/403 do Comercial vira 502 no `chamar` (nunca deslogar o usuário).
- ⚠ **Pendências/observações:** (1) pedido liberado ANTES desta versão (sem `data_entrega` guardada): na primeira vez que
  o Comercial tiver a data gravada (alteração com justificativa), TODOS os itens passam a ela — inclusive os que o PCP
  tinha mudado à mão antes desta versão; (2) a sincronização lê os status de produção inteiros a cada volta (sem
  paginação) — bom para o volume de hoje; (3) a Logística não lê a data de entrega (agenda a instalação por conta); (4)
  `docs/PROTOCOLO-FEDERACAO.md` (mantido centralmente): a linha C (Comercial ↔ Fábrica) não cita `PATCH
  /pedidos/:id/entrega` (`dataAtual`, `pedido_mudou`, `inalterado`), `entregaPrometida` nem `consultor` — registrar na
  próxima versão do protocolo.

## Estado (30/11/2026, 3ª entrega) — EM PRODUÇÃO desde 30/11/2026 19:14 (commit 2f6bbd7, `aplicar-esquadro-da-largura.sh`; Núcleo v14.105 às 19:13): **O ESQUADRO DA LARGURA DO ROLO E AS MARGENS NO CORTE DO TECIDO**
Pedido do cliente (30/11), na tela de Margens de produção do Motor de cálculo: *"na sheer temos a margem da ponta do rolo, e na
largura do rolo para esquadrejar. na peça temos o corte entre mantas na altura. e mais é importante especificar na tela onde
esse desconto vai ser dado, se na largura ou na altura, se no rolo ou no corte individual de uma tela. além do mais precisa
atualizar no planejamento de corte do tecido essas margens devem aparecer lá (…) falta só corrigir essa questão do desconto na
largura do rolo para esquadrejar"*. O dono da regra é o **Núcleo v14.105** (`produtos/CLAUDE.md` § v14.105): o plano de consumo
encaixa as peças lado a lado na **largura útil** do rolo (a largura menos o esquadro das duas laterais; um valor para o sheer,
outro para os demais); a peça mais larga que a largura útil sai sozinha e SEM o esquadro (marcada). O "esquadro de cada faixa"
da v14.104 é o **corte entre mantas** (a chave `faixa_esquadro_cm` ficou). Aqui o PCP só LÊ e MOSTRA:
- **`producao.js` (servidor)**: `folgasDoLote` ganha `esquadro_largura_lisa_cm` / `esquadro_largura_sheer_cm` (`null` = o
  Núcleo no ar ainda não tem a margem — diferente de 0); cada largura do tecido traz `esquadro_largura_cm` e `largura_util_m`
  (do rolo do plano, só com a margem) e cada faixa `sem_esquadro_largura: true` quando o Núcleo a marcou.
- **`plano-emitido.js`**: `diferencasDoPlano` acusa a mudança do esquadro da largura (lisos e sheer) e chama a margem da faixa
  de "corte entre mantas" (plano emitido antes da v14.105 = sem a chave = zero: não acusa diferença falsa).
- **Corte do tecido** (`pcp/public/assets/js/producao.js`): o desenho de cada rolo com as **tiras das duas laterais** (escuras,
  em cima e embaixo de cada faixa, nunca mais finas que 4 px e com 1 px de respiro antes das peças — em escala, 2 cm num
  rolo de 2,20 m sumiriam; a faixa "sem esquadro" não tem tira); o cabeçalho do rolo com a **largura útil** ("largura 2,20 m
  (útil 2,16 m — 4,0 cm de esquadro nas laterais)"; 3 casas só quando a 3ª existe — `m23`); a coluna "Puxar do rolo" com a
  marca **"SEM esquadro na largura"**; o COMO LER com o corte entre mantas e a largura útil (o esquema pequeno ganha as tiras
  e os números 2 e 3); e o quadro **MARGENS DESTE PLANO** (`quadroDasMargens`) — cada margem com o NÚMERO da tela do Motor
  (1 ponta do rolo · 2 esquadro da largura · 3 corte entre mantas · 4 bater as faixas · 5/6 folgas da peça, que já estão na
  medida de corte), **onde** é descontada, **quando** e o valor que valeu NESTE plano (sai dos rolos e das faixas, não do
  cadastro: sheer e lisos podem ter valores diferentes). Legenda nova "esquadro da largura (as duas laterais)".
- **Ficha de Produção** (`ficha-producao.js`, o plano de corte do tecido do pedido): cada largura/rolo com a **largura útil**
  ("Largura 2,20 m · útil 2,16 m (4,0 cm de esquadro nas laterais)"), cada faixa com o que se **puxa** e, embaixo, a conta
  **"corte + margem"**, a faixa sem esquadro marcada "SEM esquadro na largura" e a linha **"Margens deste plano"** (número da
  tela do Motor, valor, onde e quando de cada margem que valeu). Margens em zero = a Ficha sai como antes.
- **Parâmetros do PCP** (`producao-cadastros.js`): o cartão "Margens de produção" com o número, onde e quando de cada margem
  e o esquadro da largura (lisos e sheer); Núcleo anterior = "o Motor de cálculo no ar ainda não tem esta margem".
- `bin/conferir-lista-materiais.js --sonda-esquadro-largura` (saída 0 pronto · 3 Núcleo anterior à v14.105 · 5 não deu); a
  `--sonda-margens` passa a dizer o esquadro da largura quando o Núcleo o tem. Manual (Corte do tecido e Margens) atualizado.
- Testes sem banco: `npm test` = **132** (`producao.test.mjs`: o esquadro da largura no lote — "não sei" × zero, largura útil,
  faixa marcada, shape de sempre sem a margem; `plano-emitido.test.mjs`: a frase das margens que mudaram).
- **Provado na réplica** (Núcleo v14.105 + Fábrica, pedido 2026/1348): pela API — margens em zero, o plano de sempre (958,38 m
  em 33 rolos); com ponta do rolo 30 cm, corte entre mantas 4 cm, bater as faixas 8 cm e esquadro da largura 4 cm (sheer):
  974,31 m em 34 rolos, cada largura com 4 cm de esquadro e a largura útil = rolo − 4 cm, nenhuma faixa acima da largura útil,
  nenhuma peça sem esquadro; no navegador (13): o cabeçalho de cada rolo com a largura útil, as tiras nas 198 faixas, o quadro
  das margens, o COMO LER, a legenda, nada fora da folha A4 (28 folhas), o cartão dos Parâmetros; a Ficha (5): a linha das
  margens, a largura útil de cada largura, o "corte + margem" das faixas e, com as margens em zero, a Ficha de antes. Só o
  esquadro da largura, sem as outras margens (sheer): 1 cm 957,22 m · 2–4 cm 964,1 m (33 rolos) · 5–6 cm 940,4 m (32 rolos) ·
  8 cm 920,89 m · 10 cm 932,70 m — o CUSTO do tecido sobe a cada passo (R$ 57.754 → 57.840 → 57.922 → 58.089 → 58.232 →
  58.294), os metros podem CAIR: o plano escolhe as larguras pelo custo e, com menos largura útil, cômodos passam ao rolo de
  2,90 m (mais caro por metro, menos faixas). ⚠ Em casos raros o plano COM esquadro sai até mais curto e mais barato que o
  SEM ele — o encaixe do Núcleo não é monótono na largura (`produtos/CLAUDE.md` § v14.105): não é erro do PCP. Com o Núcleo ANTERIOR no ar (só com `PULAR_SONDAS=1`): o lote sai igual (958,38 m),
  as chaves do esquadro chegam `null`, o cartão diz que o Motor ainda não tem a margem. Roteiros no scratchpad da sessão
  (não versionados).
- **Deploy ensaiado inteiro** no `/var/www` simulado, partindo do estado de produção de 30/11 (Núcleo `9d1114b` v14.104,
  Fábrica `9d8dd66` 2026.11.30a): Núcleo v14.105 → rc=0 (todas as suítes; conferência com o exemplo do encaixe; sonda do
  processo no ar); Fábrica → rc=0 (132 guardas, 132 testes, sondas, `/healthz` 2026.11.30b); reexecução → rc=0; o
  `aplicar-corte-libera-montagem.sh` por engano depois do `git pull` → aborta na guarda da versão (rc=1, linha FALHOU, processo
  intacto); Fábrica ANTES do Núcleo → aborta na sonda do v14.105 (rc=1, instrução do que rodar); `PULAR_SONDAS=1` → rc=0 com aviso.
- **Revisão adversarial (30/11, antes do deploy; corrigido na mesma entrega):** (1) o desenho do rolo espremia a última peça da
  faixa (as tiras são desenhadas com no mínimo 4 px e as peças seguiam na escala da largura INTEIRA — no 1348 com 4 cm, 134
  peças menores que a escala e algumas sem o rótulo L × A): agora, com as tiras, as peças ficam em escala na **largura útil**;
  (2) "conferir com o plano de agora" acusava "as margens mudaram" por margem que não vale para o pedido (o esquadro dos LISOS
  num pedido só de sheer, a ponta da barra num pedido sem barra) e a reemissão pedia motivo para uma versão idêntica:
  `diferencasDoPlano` só conta a margem que vale para o pedido e compara o esquadro da largura **rolo a rolo** (o valor que o
  Núcleo aplicou em cada largura); (3) plano emitido com o Núcleo v14.104 dizia "o Motor de cálculo no ar ainda não tem esta
  margem" depois do upgrade — agora "não usa — o plano foi emitido antes desta margem existir"; (4) na Ficha, a linha das
  margens vem ANTES das tabelas do plano (ela manda olhar a largura útil "em cada rolo abaixo"); (5) o esquema do COMO LER
  numerava "3" a margem do fim da faixa mesmo com só "bater as faixas" (4) — agora 3, 4 ou os dois; (6) o COMO LER citava o
  esquadro da 1ª largura para todos os rolos — o esquadro é por família: agora por tecido e largura, com os rolos sem
  esquadro; (7) margem em cm com 1 casa, ou 2 quando existe (3,25 cm não vira "3,3"); (8) depois do `git pull`, os scripts
  superados (`aplicar-lote-de-producao.sh`, `aplicar-corte-libera-montagem.sh`) apontam o script atual; (9)
  `deploy/checar-guardas.py` ganhou a leitura de `grep -qF`/`grep -c` do Núcleo (as guardas `-qF` ficavam fora da conta).
  Testes 132 (`plano-emitido.test.mjs`: margem que não vale para o pedido não pede reemissão). Provado no navegador sobre o
  código corrigido (12): no PED-2026/9101 com 3 cm de esquadro, as 10 peças desenhadas com a altura exata da escala da
  largura útil (com a escala antiga, 2 seriam espremidas); o COMO LER com os 4 tecidos; "3,25 cm" no cabeçalho e no quadro;
  plano emitido × esquadro do sheer (pedido de lisos) = o mesmo plano, × esquadro dos lisos = acusado rolo a rolo; retrato
  sem as chaves = "emitido antes desta margem existir"; números 3/4 no esquema; a Ficha com as margens antes das tabelas —
  e as provas anteriores repetidas (Corte do tecido 13, Ficha 5).
- `server.js VERSAO = '2026.11.30b'`; `producao.js`, `producao-cadastros.js`, `manual.js` e `ficha-producao.js` em `?v=20261130b`.
- ⚠ **Para quem for mexer:** (a) margem nova de produção NÃO se cadastra no PCP — entra no Núcleo (`folgas.js`) e chega pelo eco;
  o quadro das margens (`quadroDasMargens`) lista cada uma com o número da tela do Motor — margem nova ganha linha lá e na tela
  de Parâmetros; (b) o desenho das peças da faixa empilha pela largura reservada a partir da tira de cima — com o esquadro, a
  primeira peça começa depois da tira e do respiro; (c) a peça "sem esquadro" é decisão do Núcleo (fica no rolo da venda) — o
  PCP só marca e avisa.
- ⚠ **Pendências (decisão/dado do cliente):** os VALORES das margens (chegam em zero); a peça mais larga que a largura útil fica
  no rolo da venda, sem esquadro e avisada — se a fábrica preferir outro rolo, é uma chave no Núcleo; a família Vision usa o
  esquadro dos lisos.

## Estado (30/11/2026, 2ª entrega) — EM PRODUÇÃO desde 30/11/2026 12:53 (commit aae28ad, `aplicar-corte-libera-montagem.sh`): **MONTAGEM LIBERADA PELO CORTE COM O CADASTRO REAL DE SETORES + CAMINHO DAS LINHAS SEM ESTRUTURA**
Origem: o cliente pediu *"verifique se tudo foi aplicado"* e rodou a conferência no servidor (30/11 03:53). Estava tudo
aplicado (Núcleo `14.104.0`, Fábrica `2026.11.29c`, Logística `5.47.0`) — e a saída mostrou, pela primeira vez, o
**cadastro de setores da produção**:

| Setor (na ordem) | "Imprime ordem de corte" | O que é |
|---|---|---|
| Corte Perfil | sim | corte dos perfis (linha de rolô) |
| Corte Tecido RL | sim | corte do tecido (linha de rolô) |
| Montagem · Fechamento · Embalagem | não | a linha de rolô |
| PH50 · Cortina · Bandô Vertical · PH25mm | sim | **células**: cada uma faz o seu produto inteiro |

A réplica tem Corte · Montagem · Acabamento · Embalagem (nenhum marcado) — **todas as provas do lote rodaram nesse
formato**. Com os setores iguais aos do servidor, três defeitos (reproduzidos na réplica; o "antes" foi medido com o
código de produção no MESMO banco):
**O que o servidor mostrou no deploy (30/11 12:53) — o que eu não enxergava daqui:** o **roteiro está cadastrado em
31 das 34 Estruturas** (na réplica, em nenhuma) e o caminho das linhas sem Estrutura é o semeado. Logo, em produção:
o defeito 1 atingia as peças das **3 Estruturas sem roteiro** e toda **troca de tela** (com o roteiro cadastrado a
regra antiga já olhava só os setores de corte do roteiro — a peça de rolô das outras 31 contava certo); o defeito 2
valia para a peça sem roteiro (com roteiro, as colunas agora são as do roteiro); o defeito 3 está **confirmado**:
cortina e cortina fixa com o caminho `Montagem → Embalagem`.
1. **A montagem nunca era liberada.** Sem roteiro na Estrutura a regra exigia a etapa concluída em TODOS os setores de
   corte — os seis. A peça de rolô nunca passa pelas células: PARTE 1 do 2026/1348 com o Corte Perfil e o Corte Tecido RL
   concluídos nas 39 peças = "0 de 39 cortadas" (só contava depois de embalada); a peça que já tinha a Montagem concluída
   também não contava ("seguiu adiante" olhava a última célula).
2. **O quadro do andamento passava da folha.** Uma coluna por setor: com 9, 791 px numa folha A4 de 726 px — a coluna
   Situação saía cortada no papel.
3. **A bipagem recusava a cortina na célula "Cortina".** As linhas SEM Estrutura (cortina, cortina fixa, celular,
   vertical, toldo) têm o caminho em `pcp_config.roteiro_linhas`, semeado no P0 com `Corte → Montagem → Embalagem`; na
   fábrica não existe setor "Corte", o caminho vira `Montagem → Embalagem` e o setor fora dele dá 422 ("Este setor não
   faz parte do roteiro deste produto"). Só dava para mexer no banco. ⚠ Em produção desde 10/11 (P0): a conferência
   do deploy de 30/11 confirmou que o cadastro de lá é o semeado (ATENÇÃO nas linhas cortina e fixa).
- **A regra "peça cortada"** (`producao.js`, puro — `test/producao-estrutura.test.mjs`): a pergunta é *"o tecido e os
  perfis desta peça já foram cortados?"*.
  - `oQueAPecaCorta(p)` → `{ tecido, perfis }` pelo PLANO do lote (tecido = está no plano de rolos ou tem tecido para
    cortar à parte; perfis = tem corte de barra); `null` = o plano não diz nada → vale "os dois" (o lado seguro);
  - `oQueOSetorCorta(nome)` → `'tecido'` (nome com "tecido"/"tela") · `'perfis'` ("perfil"/"alumínio"/"serra"/"barra") ·
    `'tudo'` (qualquer outro: a célula de um produto ou o corte geral — corta o que a peça levar). É a MESMA leitura do
    documento automático das etiquetas (`sequencia-plano.js` chama esta função);
  - `estaCortada` (dentro de `andamentoDasPecas`): (a) embalada; ou (b) para cada coisa que a peça tem para cortar, o
    corte concluído — **com** o roteiro cadastrado, TODOS os setores de corte do roteiro que cortam aquilo; **sem**
    roteiro, UM setor de corte que corte aquilo — e nenhum setor de corte começado e por terminar; ou (c) etapa
    concluída num setor que não é de corte e vem DEPOIS do corte dela (o menor setor de corte de cada coisa);
  - a troca de tela e a cortina (sem corte de perfil no plano) não esperam o corte de perfil — nem com o roteiro da
    Estrutura do rolô cadastrado (era um buraco do roteiro: a troca de tela usa a mesma Estrutura).
- **As colunas do andamento** — `setoresDasPecas(pecas, setores, {setoresCorte})`: peça COM roteiro → os setores do
  roteiro; SEM roteiro → todos, menos o corte de que ela não precisa (o que só corta o que ela não tem; a célula /
  corte geral quando existe setor próprio para tudo o que ela corta); e todo setor em que alguma peça já foi bipada.
  A resposta do lote ganhou `setores_do_pedido` (ids) e `setores[].no_pedido`; a página desenha só essas colunas e diz
  as outras numa nota (`#setores-fora`). Mais de 6 colunas de setor = classe `muitos` (quadro compacto; 9 setores cabem
  no A4). `andamento.corte` ganhou `o_que [{setor, corta}]` e `sem_roteiro`.
- **O caminho das linhas sem Estrutura** tem tela: Parâmetros → cartão **"Peças sem Estrutura do Produto (pelo Núcleo) —
  o caminho de cada linha"** (`#pc-linhas`): por linha, os setores **na ordem**, separados por vírgula; só setor ativo
  (o nome gravado é o do cadastro); em branco = a peça aceita qualquer setor; só a linha mexida vai ao servidor.
  `roteiro.js`: `roteirosDasLinhas(exec, linhas)` (o que o cadastro resolve hoje: `nomes`, `setores`, `faltam`),
  `conferirRoteirosDasLinhas` (puro) e `gravarRoteirosDasLinhas`. Rota **`PUT /api/pcp/producao/roteiro-linhas
  { linhas: { cortina: 'Cortina, Embalagem' | [..] } }`** (admin + CSRF; 422 dizendo o setor que não existe; auditado).
- **Parâmetros** (`GET /api/pcp/producao/cfg`): chaves novas `corte {pelo, setores[{id, nome, corta}]}`,
  `setores_o_que[]` e `roteiros {estruturas, com_roteiro, linhas[]}`. O cartão "Setores que contam como CORTE"
  (`#pc-corte`) mostra o quadro **"setor de corte em vigor · o que ele corta"** e a situação dos roteiros.
- **Conferência do deploy** (`bin/conferir-lista-materiais.js --lote`): o que cada setor de corte corta, "ROTEIRO
  cadastrado em N de M Estruturas" e o caminho de cada linha sem Estrutura (ATENÇÃO quando cita setor que não existe).
- Testes sem banco: `npm test` = **129** (4 novos: a regra no cadastro real, o corte geral, as colunas, o caminho das
  linhas). Provas na réplica com os setores no formato da produção (roteiros no scratchpad da sessão, não versionados):
  API **24** (bipagem de verdade: perfis 39/39 → 0 cortadas; tecido em corte → 0; falta uma → 38; todas → 39 e
  "liberada p/ montar"; plano emitido = plano de agora; parâmetro com os 2 setores da linha = mesma leitura) · navegador
  **20** (a frase da regra, as colunas, a nota, os Parâmetros) · caminho das linhas API **12** e navegador **9**
  (antes: bipagem da cortina na célula = 422; depois de cadastrar "Cortina, Embalagem" = 200) · papel A4: os 8
  documentos do 1348 dentro da folha, com 5 e com 9 colunas de setor. E as provas antigas, com os setores da réplica:
  etiquetas 54 · formas 48 · papel antigo 11 · margens 33 · telas novas 28 · fluxos 41 · cadastro 32 · API 64.
- **Deploy ensaiado inteiro** no `/var/www` simulado, partindo do estado de produção de 30/11 (checkout em `cd5d646`,
  processo na `2026.11.29c`, lote aplicado): rc=0 — 112 guardas, 129 testes, sondas do Núcleo, `/healthz` versão
  `2026.11.30a`, a conferência com as linhas novas; reexecução → REAPLICADO; o `aplicar-lote-de-producao.sh` rodado por
  engano depois do `git pull` aborta na guarda de versão (rc=1, linha FALHOU, processo intacto) e diz qual é o script
  atual; e as provas (API 24 · navegador 20 + 9) repetidas contra a árvore implantada, com os setores no formato da
  produção.
- `server.js VERSAO = '2026.11.30a'`; `producao.js`, `producao-cadastros.js` e `manual.js` em `?v=20261130a`.
- ⚠ **Para quem for mexer:** (a) **a réplica não tem os setores da produção** — prova que depende de setor (corte,
  andamento, bipagem, etiquetas por setor, carga) roda com os setores iguais aos da tabela acima (na réplica: renomeie
  os 4 e crie os 5 que faltam, depois devolva); (b) "o que o setor corta" é pelo NOME — setor de corte novo com nome
  que não diz o que corta é tratado como célula (corta tudo); quem manda de verdade é o **roteiro** da Estrutura;
  (c) coluna nova no quadro do andamento: confira no papel com 9 setores; (d) `roteiro_linhas` guarda NOMES de setor —
  renomear um setor desfaz o caminho da linha (a tela de Parâmetros acusa "não existe").
- ⚠ **Limites conhecidos (não mexidos):** (1) sem roteiro, dois setores de corte "gerais" em sequência ("Corte 1" →
  "Corte 2") contam como alternativos — a peça conta como cortada depois do primeiro; com o roteiro cadastrado, os
  dois; (2) célula concluída vale por tudo o que a peça tem para cortar, mesmo que parte seja cortada noutro setor
  (cortina com o trilho no Corte Perfil): o roteiro resolve; (3) a aba **Etiquetas** continua gerando um grupo por
  setor com TODAS as peças do pedido (com o modelo padrão, o pedido de rolô sai também para PH50, Cortina…) — é o
  comportamento de sempre; imprimir só os setores do pedido seria mudança de rotina, não pedida; (4) o Planejamento
  de carga segue tratando a peça sem roteiro como passando por TODOS os setores (avisa "roteiro padrão").
- ⚠ **Depois do deploy é CADASTRO (do cliente; a conferência de 30/11 12:53 apontou):** (1) o caminho das linhas
  **cortina** e **cortina fixa** — Parâmetros → "Peças sem Estrutura do Produto" (ex.: `Cortina, Embalagem`); enquanto
  não acertar, a bipagem dessas peças só aceita Montagem → Embalagem; conferir também a **vertical** (hoje `Montagem →
  Embalagem`; a fábrica tem a célula "Bandô Vertical"); (2) as **3 Estruturas sem roteiro** (PCP → Estrutura do
  Produto) — para listar: `SELECT nome FROM pcp_produtos WHERE ativo AND (jsonb_typeof(roteiro) <> 'array' OR
  jsonb_array_length(roteiro) = 0)`; (3) os valores das margens de produção (no Núcleo).
- **Em produção desde 30/11/2026 12:53** — `aplicar-corte-libera-montagem.sh`, commit `aae28ad`, `/healthz` versão
  `2026.11.30a`, 112 guardas e 129 testes no servidor, na 1ª tentativa; nenhum pedido aberto na fila e nenhum plano
  emitido no momento do deploy.

## Estado (30/11/2026) — EM PRODUÇÃO desde 30/11/2026 03:38 (commit baefc9e, `aplicar-lote-de-producao.sh`): **ETIQUETAS NA SEQUÊNCIA DO PLANO**
Pedido do cliente (30/11), logo depois de ver as folhas do lote: *"é importante na impressão da etiqueta seguir a sequência
do plano."* **Apurado:** a aba Etiquetas imprime um grupo por SETOR (cada um com o seu modelo), uma etiqueta por peça —
sempre na ordem dos ITENS do pedido (`ORDER BY pedido, item, número`). Era a ordem do plano de corte antigo (peça a peça);
no lote o corte segue o aproveitamento (rolo → faixa → peça, barra a barra) e a bancada teria de procurar cada etiqueta no
meio de centenas (no 2026/1348, 350).
- **A regra** (`server/src/sequencia-plano.js`, puro — `test/sequencia-plano.test.mjs`): a etiqueta de cada setor sai na
  ordem das LINHAS do documento do lote que o setor segue — `sequenciasDoPlano(doc)` → `{ tecido, perfis, montagem, pedido,
  total, tem }`, cada lista com TODAS as peças do plano uma vez (a que o documento não cita vai para o fim, `sem_posicao`):
  - `tecido` — Corte do tecido: rodada → largura do rolo → rolo → faixa → peça; no fim da rodada (ou do pedido), as peças
    fora do plano de rolos;
  - `perfis` — Corte dos perfis: rodada → perfil → barra → corte; a peça entra na 1ª barra em que aparece;
  - `montagem` — Montagem (e Entrega): parte → cômodo → peça;
  - `pedido` — a ordem dos itens (como era).
  ⚠ A travessia é a MESMA que a página faz ao desenhar cada documento (`pcp/public/assets/js/producao.js docTecido /
  docPerfis / docMontagem`): **mudou a ordem de um documento lá, muda em `sequencia-plano.js`** — a prova no navegador
  compara a ordem das etiquetas com a ordem das linhas desenhadas.
- **Qual documento cada setor segue** (`sequenciaDoSetor`): a escolha feita na hora da impressão › o parâmetro
  `producao_cfg.etiquetas` (`{ sequencia: 'plano' | 'pedido', setores: { id: 'tecido' | 'perfis' | 'montagem' | 'pedido' } }`)
  › o automático (`sequenciaAutomaticaDoSetor`: nome com "tecido"/"tela" → tecido; "perfil"/"alumínio"/"serra"/"barra" →
  perfis; setor de CORTE — os `setoresDeCorte` da fábrica — → tecido; os demais → montagem). `etiquetas.sequencia =
  'pedido'` devolve tudo à ordem dos itens (e o plano nem é consultado).
- **Qual plano** (`server/src/etiquetas-sequencia.js`): o EMITIDO (o do papel da bancada). Pedido não emitido: a PRÉVIA
  (`GET /pcp/etiquetas/dados`) usa o plano calculado agora, sem gravar nada; a IMPRESSÃO do pedido
  (`POST /pcp/etiquetas/imprimir`) **emite o plano** (versão 1, origem `impressao`, motivo "emitido na impressão das
  etiquetas") — a etiqueta é um documento do lote, e a 1ª impressão de qualquer um deles emite. Reimpressão de peça
  avulsa (`peca_ids`) não calcula nem emite nada. Sem plano (Núcleo fora, pedido antigo, limite de 25 s), a ordem dos
  itens, com aviso — a etiqueta nunca deixa de sair.
- **A etiqueta segue o PAPEL QUE ESTÁ NA BANCADA**: pedido NÃO emitido que já teve o **Plano de corte por peça** (o
  documento antigo, na ordem dos itens — log `pcp_ordem_corte_log` com modo que não é `prod-…`) impresso, e nenhum
  documento do lote, continua com as etiquetas na ordem dos itens (`papel_antigo`), sem emitir nada — a tela diz por quê.
  Vale a sequência do lote quando alguém a escolhe na hora, ou quando o plano é emitido na Visão geral. É o que mantém os
  pedidos em produção no dia do deploy como estavam.
- **Rotas** (`routes/etiquetas.js`): `GET /dados?…&seq=1:tecido,2:montagem` e `POST /imprimir { …, sequencias: { setorId:
  tipo } }` — resposta com `grupos[].sequencia {tipo, nome, como, origem, pedidos[]}`, `etiquetas[].{seq, seq_total, onde,
  corte_tecido, fora_do_plano}`, `planos[] {pedido, versao, quando, ao_vivo, emitiu, sem_plano, papel_antigo}`,
  `sequencias[]`; `GET /log` devolve `sequencia` (em palavras). `GET /pcp/producao/cfg` devolve `sequencias` e
  `etiquetas_setores[] {id, nome, automatico, escolhido, tipo, origem}`; `PUT` aceita `etiquetas` (422 no que é inválido;
  `setores` substitui a lista gravada; sem a chave nada muda). `GET /pcp/pedido/producao` devolve **`etiquetas`**
  `{vezes, ultima, por, setores[{setor, tipo, versao, em_dia}], desatualizadas}` (fora do retrato do plano).
- **Banco (boot)**: `pcp_etiqueta_log.detalhe JSONB` — por impressão, a sequência de cada setor e a "impressão digital" da
  ordem de cada documento (`assinaturaDaSequencia`); é por ela que a Visão geral sabe se as etiquetas ainda estão na ordem
  do plano (reemitir pode mudar a ordem do corte). `completo: false` = peça avulsa (não conta).
- **Telas**: aba **Etiquetas** (`assets/js/etiquetas.js`): o plano que dá a ordem, em cada setor o seletor "Sequência das
  etiquetas" (troca só nesta impressão; "voltar ao padrão"), a posição sob cada etiqueta ("1ª · 2,20 m · rolo 1 · faixa
  1"), a linha "Saem nesta ordem" e a sequência no histórico; atalho `index.html?etiquetas=PED-…`. **Parâmetros** →
  cartão "Etiquetas — a sequência de impressão" (`#pc-etiquetas`). **Lote** (`producao.js`): a linha "Etiquetas" na tabela
  de documentos da Visão geral (`#linha-etiquetas`), o aviso "ETIQUETAS FORA DA ORDEM DO PLANO" quando a reemissão mudou
  a ordem depois da impressão, e o Corte do tecido dizendo que as etiquetas vêm na ordem das linhas. Campos opcionais
  de etiqueta (modelos): `sequencia` ("037/350") e `corte_tecido` ("2,20 m · rolo 3 · faixa 12").
- Testes sem banco: `npm test` = **125**. Provas na réplica (roteiros no scratchpad da sessão, não versionados): navegador
  **53** (a ordem das etiquetas — prévia e janela de impressão — = a ordem das linhas desenhadas nos documentos Corte do
  tecido e Montagem do 2026/1348; perfis barra a barra; emissão pela impressão; aviso depois da reemissão em outra ordem;
  parâmetros; pedido sem plano), **48** em várias formas de plano (rodadas, pedido inteiro, ordem de entrega trocada,
  4 tecidos com peças fora do plano, por partes forçado, plano SEM rolo a rolo) e **11** do plano de corte antigo; as
  provas antigas do lote seguem certas (e2e das margens 33 · telas novas 28).
- **Deploy ensaiado inteiro** no `/var/www` simulado, partindo do estado de produção de 28/11 (Núcleo v14.104 já no ar,
  banco sem as tabelas do lote e sem `pcp_etiqueta_log.detalhe`): rc=0 — 95 guardas, 125 testes, sondas do Núcleo, o
  boot criou tudo (inclusive a coluna das etiquetas), `/healthz` versão `2026.11.29c`, a conferência diz o documento de
  cada setor; reexecução → REAPLICADO; e as provas no navegador (54 + 11) repetidas contra a árvore implantada.
- `server.js VERSAO = '2026.11.29c'`; scripts das páginas em `?v=20261129c` (inclusive `app.js` e `etiquetas.js`).
  `bin/conferir-lista-materiais.js --lote` diz o documento que as etiquetas de cada setor seguem e as primeiras etiquetas
  do corte, na ordem.
- ⚠ **Para quem for mexer:** (a) mudou a ordem das linhas de um documento do lote → `sequencia-plano.js` + o teste + a
  prova no navegador; (b) documento novo com etiqueta própria = uma sequência nova em `SEQUENCIAS_DE_ETIQUETA` (e em
  `DOCUMENTOS_DO_SETOR` de `estrutura-peca.js` — as duas listas são iguais); (c) quem imprimir etiquetas por outro
  caminho passa por `ordenarEtiquetasPeloPlano` — nunca ordene na tela; (d) a resposta das etiquetas não leva dinheiro.
- ⚠ **Depois do deploy:** a conferência do script diz o documento de cada setor — se o setor que corta o tecido não ficou
  com "corte do tecido" (o automático reconhece pelo nome e pelos setores de corte), acerte em Parâmetros → Etiquetas.
- ⚠ **Pendências/observações (não mexidas):** (1) a etiqueta é UMA por peça e setor: no corte dos perfis ela segue a 1ª
  barra em que a peça aparece (a peça tem vários cortes, em barras diferentes); (2) imprimir as etiquetas emite o plano —
  mudar a ordem das partes depois pede reemissão, e a Visão geral avisa as etiquetas fora de ordem; (3) etiqueta separadora
  por rolo/parte na pilha (uma etiqueta "ROLO 3 de 12") não foi feita — ideia, se a bancada pedir; (4) a Ficha de Produção
  e o Plano de corte por peça (antigo) continuam na ordem dos itens.

## Estado (29/11/2026, 2ª parte) — EM PRODUÇÃO desde 30/11/2026 03:38 (commit baefc9e, `aplicar-lote-de-producao.sh`; Núcleo v14.104 às 03:37): **MARGENS DE PRODUÇÃO · CORTE DO TECIDO LEGÍVEL · PREVISTO × USADO POR PEDIDO**
Retorno do cliente (29/11), depois de ver as folhas do lote do 2026/1348: *"Tem algum lugar onde eu possa colocar o
parâmetro de «margem» no corte de perfil? Pois vi ali no plano de corte uma sobra de 0,2 cm, isso é impossível. Pois as
pontas geralmente têm defeitos. Outra coisa, o previsto versus o usado tem que ser mais resumido, precisa ser geral por
pedido. Veja, o tecido que será usado nesse pedido é somente dois, da mesma coleção e de larguras diferentes; o PCP deverá
informar, com base no que os funcionários informarem, o corte superior ao planejado. (…) nos parâmetros termos um local
centralizado dessas margens de produção. No plano de corte dos tecidos ficou confuso, pois não ficou visível a orientação
do tecido. Fora a margem de esquadrejamento (…) ficar mais claro o que é altura e o que é largura (…) tecidos com faixas
(…) Hoje a ficha de produção é o pedido com todas as informações daquela peça, [com] um plano de corte com as medidas com
desconto grampeado. Bem simples. Precisamos ter o cuidado de, ao adicionar informações nas fichas, sejam claras e não
confusas."* **Apurado:** o plano de barras fechava 5 × 120,0 cm numa barra de 600 (40 barras do 1348 com menos de 1 cm de
sobra); o previsto × usado saía rolo a rolo e parte a parte (121 linhas, 14 folhas); o desenho do rolo não dizia o sentido
nem o que era largura e altura.
- **MARGENS DE PRODUÇÃO — o dono é o Núcleo** (v14.104: Regras gerais → **Margens de produção**; `produtos/CLAUDE.md` §
  v14.104): ponta da barra, serra, ponta do rolo, esquadro de cada faixa e "bater as faixas" do sheer (+ as folgas de
  altura por tubo e de largura, que já existiam). Um lugar só porque a MESMA conta roda nos dois lados (lista de
  materiais/compra/custo no Núcleo; plano de barras e documentos aqui). O PCP só LÊ:
  - `producao.js folgasDoLote(dados, conf)` → `folgas` no lote: o eco `parametros.folgas_producao` da lista de materiais
    (`fonte: 'nucleo'`); Núcleo anterior = `fonte: 'pcp'`, só a `serra_mm` antiga dos parâmetros do PCP;
  - `encaixarBarras(cortes, barraCm, { serraCm, pontaCm })`: o que cabe é a barra **menos a ponta**; devolve `util_cm`,
    `ponta_cm`. Em `perfis[]`: `barra_util_m`, `sobra_guardar_m`; em cada barra `retalho` (sobra > 0 e menor que
    `consumo.sobra_minima.perfil_cm`). A comparação "barras do PCP × da lista" volta a valer (as duas contas usam a mesma
    ponta e a mesma serra);
  - tecido: cada faixa traz `comprimento_m` (o que se PUXA) e, quando há margem, `corte_m`, `esquadro_cm`, `faixas_cm`; a
    largura traz `metros_uteis` (o rolo menos a ponta). A medida de corte da PEÇA não muda com as margens;
  - `plano-emitido.js diferencasDoPlano`: frase "As margens de produção mudaram: ponta da barra 5,0 → 0,0 cm · …" (plano
    emitido antes das margens = sem margem);
  - tela **PCP → Planejado × consumido → Parâmetros**: cartão **"Margens de produção — cadastradas no Motor de cálculo"**
    (somente leitura, `#pc-margens`; `GET /api/pcp/producao/cfg` devolve `folgas_nucleo` via `produtos-client
    buscarMargensProducao` → `GET /catalogo/margens-producao`); o campo "Perda da serra" **saiu** da tela (a chave
    `serra_mm` continua no cfg só como reserva para o Núcleo anterior).
- **CORTE DO TECIDO redesenhado** (`assets/js/producao.js desenhoDoRolo`, `linhasDaFaixa`, `comoLerOTecido`): o desenho
  tem o **ROLO à esquerda**, a cota **"LARGURA 2,20 m"** na vertical, a seta **"PUXAR NESTA DIREÇÃO — é o comprimento do
  rolo (a ALTURA de corte das peças)"**, as faixas como "Faixa n · puxar x m", cada peça com **"L 121,0 × A 621,0"**, a
  margem da faixa em cinza no fim dela e a ponta do rolo escura; a tabela diz **"Largura de corte — atravessada no rolo ·
  cm"** e **"Altura de corte — no comprimento do rolo · cm"**; a coluna **Puxar do rolo** traz o total e a conta ("corte
  7,36 + 0,18"). No começo do documento, o quadro **COMO LER** (esquema + o que é altura/largura + a regra da medida, com
  a folga do tubo + o que se puxa + o rolo útil). No fim (só no papel), o quadro **"CORTOU A MAIS (OU A MENOS) QUE O
  PLANO?"**. No Corte dos perfis: a ponta escura em cada barra, "retalho" na sobra pequena e a nota **A BARRA**. Na
  Montagem, o tecido sai "L … × A …".
- **PREVISTO × USADO RESUMIDO POR PEDIDO** — parâmetro `consumo.nivel` (`'pedido'` = padrão | `'detalhado'`;
  `estrutura-peca.js NIVEIS_DO_CONSUMO`; tela Parâmetros → "Nível do quadro"; `PUT /producao/cfg` valida):
  `linhasPlanejadas(doc, { nivel })` — no nível `pedido`: TECIDO uma linha por coleção × cor × **largura do rolo** (chave
  `tecido|…|pedido`), PERFIS como antes, COMPONENTES e INSTALAÇÃO somados no pedido (chave `producao|pedido|…`). No 1348:
  **23 linhas** (2 de tecido · 8 perfis · 11 componentes · 2 de instalação), **2 folhas** (eram 121 linhas / 14 folhas).
  Na tela: coluna **"A mais ( + ) ou a menos ( − )"** (digitar "+3,5" preenche o "Usado de fato"; digitar o usado mostra a
  diferença), botão **"O que não foi informado saiu conforme o plano"**, sem a coluna "sobra que voltou". O lote leva
  `consumo_nivel`: no resumido os documentos de corte não trazem o "REAL" rolo a rolo. Trocar o nível não perde
  lançamento (o do outro nível aparece como "fora das linhas" e volta quando o nível volta). O nível detalhado é o de
  antes, intacto (as provas antigas passam nele).
- Testes sem banco: `npm test` = **115**. Provas na réplica (Núcleo v14.104 real, roteiros no scratchpad da sessão):
  e2e API das margens e do nível **33** (1348 sem margem = o plano de sempre, 958,38 m / 33 rolos / 288 barras; com
  ponta 5 cm · serra 3 mm · ponta do rolo 30 cm · esquadro 10 cm · faixas 8 cm → 980,62 m / 34 rolos / 299 barras, toda
  faixa = corte + 18 cm, nenhum rolo acima de 29,70 m, barras do PCP = as da lista do Núcleo, medida de corte de nenhuma
  peça muda; plano emitido não muda quando a margem muda — "conferir com o plano de agora" acusa); Playwright das telas
  novas **28**; e as provas antigas no nível detalhado (e2e 64 + a da serra, que virou do Núcleo · fluxos 41 · cadastro
  32 · XSS 22); papel A4 do 1348 com as margens: tecido 26 · perfis 23 · consumo **2** folhas, nada fora da folha.
- **Deploy ensaiado inteiro** no `/var/www` simulado, partindo do estado de produção de 28/11: Fábrica ANTES do Núcleo →
  para na sonda das margens (rc=1, linha FALHOU, o processo antigo segue no ar); Núcleo v14.104 → rc=0; Fábrica → rc=0
  (`/healthz` versão `2026.11.29b`, nível "pedido", margens lidas do Núcleo — em zero, o 1348 com as mesmas 288 barras e
  958,38 m); reexecução → REAPLICADO.
- ⚠ **Para quem for mexer:** (a) margem de produção NÃO se cadastra no PCP — entra no Núcleo (`folgas.js`) e chega pelo
  eco; se mexe em barra, as duas contas (`motor.empacotarBarras` lá, `encaixarBarras` aqui) mudam juntas; (b) linha nova
  do previsto × usado: pense nos DOIS níveis (`linhasPlanejadas`), e a `chave` do nível resumido não leva parte nem rolo;
  (c) informação nova em documento da bancada: uma linha, por extenso, e de preferência no quadro COMO LER/COMO FAZER — o
  cliente pediu fichas "claras e não confusas"; confira no papel (`BARRA_NO_PAPEL`, folhas A4).
- ⚠ **Pendências (decisão/dado do cliente):** os VALORES das margens (chegam em zero — o deploy diz); levar a perda do
  tecido ao PREÇO (números em `produtos/CLAUDE.md` § v14.104); o passo da faixa por coleção (hoje a perda do sheer é um
  valor fixo por faixa); a Ficha de Produção e o Plano de corte por peça continuam no layout antigo.

## Estado (29/11/2026) — EM PRODUÇÃO desde 30/11/2026 03:38 (commit baefc9e, `aplicar-lote-de-producao.sh`; Núcleo v14.104 às 03:37 — levou a v14.103): **LOTE DE PRODUÇÃO — cortes pela Estrutura do PCP, separação produção × instalação, rodadas por parte, plano emitido e planejado × consumido**
Pedido do cliente (29/11), com o pedido 2026/1348 (Neodent — 350 peças, 8 partes): *"Revise tudo para que funcione
corretamente antes de eu aplicar o deploy (...) Preciso contabilizar corretamente os consumos, cruze com as fórmulas
de desconto de corte que tínhamos no PCP pois com isso iremos gerar as ordens de produção corretamente (...) o mais
didático possível para a produção entender. Outra coisa é a lista de materiais descrita no PCP legado (...) separar o
que é da produção do que é da instalação, a separação de material da instalação só ocorre na instalação. (...) o que
foi planejado X o que foi efetivamente consumido. (...) não é só esse pedido (...) portanto parametrizáveis."* E:
*"em um lote de produção temos o plano de corte dos tecidos, e o plano de corte dos perfis, temos a lista de materiais
para separar e descer para a produção, temos a ficha de montagem que deve seguir a lógica das partes dos pedidos, para
que no final a logística saiba de quem é cada coisa. Tudo ordenado, sincronizado (...) a montagem só consegue depois que
o tecido e os perfis de alumínio foram cortados. E a prioridade é finalizar cada parte para que a logística possa
agendar as entregas."* **Apurado:** os documentos de 27/11 cortavam pelos padrões de corte do NÚCLEO; as fórmulas de
desconto da **Estrutura do Produto** do PCP (34 estruturas) não entravam neles. Cruzadas no 1348: **350 peças, 2.100
medidas — todas iguais**. Fora dele: a altura do tecido SHEER das Estruturas era "A + folga" (metade — decisão do
cliente de 27/11: o dobro + a folga); Box: "Perfil Lateral" 1× no PCP × 2 no Núcleo; 13 variantes do Núcleo sem
Estrutura; a Soft lisa sem trilho plus saía pela variante "com Trilho Plus" (**Núcleo v14.103**). A lista de materiais
da Estrutura não dizia o que é da instalação; o corte seguia o pedido inteiro (a 1ª parte só fechava quase no fim); não
havia plano parado nem apontamento do consumido.
- **De onde saem os cortes** (`estrutura-peca.js`, puro — `test/estrutura-peca.test.mjs`): por peça,
  `resolverEstrutura({item, variante, estruturas})` = a Estrutura escolhida no item (`produto_id`) › a que diz
  corresponder à variante do plano de corte do Núcleo como a venda cotou (`pcp_produtos.variantes_nucleo`) › nenhuma
  (a peça sai pelo Núcleo, com aviso; duas Estruturas com a mesma variante = ambígua = nenhuma).
  `calcularPecaPelaEstrutura` avalia as fórmulas do cadastro (o MESMO motor da Ordem de Corte, `corte.js`) e devolve
  cortes em cm (1 casa) com a **regra em palavras** (`textoDaRegra`: "largura − 3,0 cm") e os componentes com o
  **destino**. `conferirCortes(cortes, linhasDoNucleo, {tolCm})` compara medida a medida (igual · medida diferente ·
  quantidade diferente · só no PCP · só no Núcleo · Núcleo só com texto) — **divergência nunca é resolvida em
  silêncio**: vai para `conferencia` e para a Visão geral, com as duas contas e um exemplo. Parâmetro
  `fonte_cortes`: `'estrutura'` (padrão) | `'nucleo'`. O TECIDO segue pelo plano de consumo do Núcleo (rolos e
  faixas); a Estrutura confere a largura e a altura de corte.
- **O lote** (`producao.js montarProducao` → `GET /api/pcp/pedido/producao`): chaves novas `fontes`, `sequencia`
  (`'partes'` | `'pedido'`), `rodadas[]`, `separacao {producao[], instalacao[]}`, `kits[]`, `conferencia`,
  `sequencia_escolha`, `emissao`; em cada peça `estrutura`, `fonte_cortes`, `cortes[].{regra, conf}`,
  `tecido.{largura_como, altura_como, conf, rodada}`, `detalhes[]`, `rodada_do_corte`; em cada parte `rodada`,
  `cortada_na_rodada`, `corte`, `separacao`, `kits`, `andamento.{cortadas, corte, pode_montar}`.
  - **RODADAS** (pedido por partes, sequência `'partes'`): as partes em ordem de prioridade (a natural dos nomes, ou
    `pcp_pedido_info.ordem_partes`); o rolo / a barra pertence à rodada da parte de MAIOR prioridade que contém; a
    rodada k "libera" a parte k (tudo dela foi cortado até ali). O plano e o consumo são os MESMOS do pedido inteiro
    — muda a ordem. Rodada sem nada a cortar nem liberar não aparece (a tela numera em sequência). Sequência
    `'pedido'` = o pedido inteiro, uma largura de rolo / um perfil por vez (o pedido do cliente de 27/11): padrão da
    fábrica (`sequencia_de_corte`) ou por pedido (`pcp_pedido_info.sequencia_corte`).
  - **PERFIS**: `encaixarBarras` (first-fit do maior para o menor; a ponta da barra e a serra vêm do Núcleo — 2ª parte); `barras_por_cor` separa as
    barras por cor de perfil quando o pedido tem duas cores ou mais (o nome do perfil leva a cor), menos os perfis
    SEM COR (`barras_sem_cor_palavras`, padrão "natural" — o tubo de alumínio natural serve a qualquer cor).
  - **SEPARAÇÃO**: `producao` = o que desce para a fábrica (por parte: a caixa de componentes); `instalacao` = só
    na entrega. O destino é o campo `destino` do componente na Estrutura; sem ele, vale o padrão por palavra
    (`instalacao_palavras`, padrão garra/parafuso/bucha — o resto é produção, suportes inclusive).
  - **MONTAGEM liberada pelo corte**: `setoresDeCorte(setores, ids)` = parâmetro `setores_de_corte` › setores com
    "imprime ordem de corte" › setores de nome "Corte…"; `pode_montar` só com TODAS as peças da parte concluídas em
    todos eles.
- **Plano EMITIDO** (`plano-emitido.js` + `producao-emissao.js`; tabela `pcp_producao_emissoes`, uma linha por
  versão): `GET /pedido/producao` devolve o RETRATO da última emissão com o andamento de agora
  (`aplicarAndamento`); `?ao_vivo=1` recalcula e devolve `emissao.diferencas` (peça nova/removida/alterada, rolo ou
  faixa, barras, sequência, ordem das partes, materiais). A **1ª impressão** de qualquer documento emite a versão 1
  (`POST /pedido/producao/impressao` devolve `emitiu`); imprimir o plano "de agora" é recusado na tela; reemitir
  (`POST /pedido/producao/emitir {pedido, motivo}`) exige o MOTIVO quando o plano mudou. Advisory lock por pedido
  (duas impressões juntas não criam duas "versão 1"). Sem a lista de materiais do Núcleo o plano NÃO é emitido (503).
  `bin/emitir-planos.js`: no deploy, o pedido que já tinha documento impresso recebe a versão 1 no **modo
  compatível** (cortes do Núcleo, pedido inteiro — igual ao papel da bancada; origem `implantacao`); a tela explica
  como passar às regras novas (Conferir com o plano de agora → Reemitir).
- **Planejado × consumido** (`pcp_consumo_real`, um lançamento por pedido + etapa + chave): `linhasPlanejadas(plano)`
  = por ROLO de tecido (m) · por PERFIL (barras inteiras) · por componente de produção de cada parte · por material
  de instalação de cada parte. `validarApontamento`: vírgula decimal, barras inteiras, vazio = não informado; fora da
  tolerância (`consumo.tolerancia_pct` por tipo — padrão tecido 3 %, perfil 3 %, componente 0 %) exige o **motivo**
  (`pcp_motivos_desvio`, 10 no seed; `consumo.exigir_motivo`). Apontamento de linha que saiu do plano na reemissão
  fica como ÓRFÃO, à vista. Relatório por período (etapa · motivo · pedido · lançamentos) + CSV.
- **Rotas novas** (`routes/pcp.js`; escrita = CSRF): `POST /pedido/producao/emitir` · `GET /pedido/producao/emissoes`
  · `GET|PUT|DELETE /pedido/producao/consumo` · `GET /producao/consumo/relatorio[?formato=csv]` · `GET|POST|PUT
  /producao/motivos` · `GET|PUT /producao/cfg` · `PUT /pedido/producao/ordem-partes` · `PUT
  /pedido/producao/sequencia` · `GET /estrutura/variantes-nucleo` · `GET|PUT /estrutura/materiais`. Permissão nova
  **`consumo`** (aba "Planejado × consumido": ver = relatório e leitura dos documentos; editar = apontar) —
  `requireUmaDe` aceita `fila` OU `consumo`. `/healthz` devolve `versao` (aditiva; a prova, no deploy, de que o
  processo no ar é o novo).
- **Banco (boot, `db.js`)**: `pcp_produtos.variantes_nucleo` JSONB (de-para `DE_PARA_VARIANTE` das 34 Estruturas, só
  onde NULL; `[]` = esvaziada de propósito), `pcp_pedido_info.ordem_partes` / `sequencia_corte`,
  `pcp_producao_emissoes`, `pcp_motivos_desvio`, `pcp_consumo_real`, `pcp_config.producao_cfg` (`ON CONFLICT DO
  NOTHING`) e, UMA vez (`pcp_config.migracao_sheer_altura_dobro`), a altura do tecido das 8 Estruturas sheer
  (`SHEER_ALTURA_DOBRO`: "A + 15/20" → "2*A + 15/20"; só a fórmula que ainda é a do cadastro original).
- **Cadastro (telas)**: editor da Estrutura (`app.js`, modal largo): componentes com **destino / unidade / código**,
  corte com o **material da barra** (`perfil` — o mesmo material com dois nomes vira duas filas de barras), variantes
  do Núcleo; o editor PRESERVA as chaves que não conhece. Aba Estrutura → **Materiais das estruturas** (revisão em
  massa: destino por componente, material por corte — `PUT /estrutura/materiais`). Aba **Planejado × consumido**
  (`producao-cadastros.js`): Relatório · Parâmetros · Motivos.
- **Página** (`producao.html` + `assets/js/producao.js`): documentos `PCP-<AP|SM|CT|CP|MT|EI|PC|LC>-<pedido>` no
  padrão dos documentos de produção (seção de 27/11); o bloco de identificação diz o **plano** (versão) e a **via**;
  cada documento de corte fecha a rodada com "FIM DA RODADA n — … a montagem da PARTE x pode começar"; campos **REAL** no papel
  (puxado do rolo, sobra, barras usadas) para o apontamento.
- Testes sem banco: `npm test` = **115** (os 59 de antes + `estrutura-peca`, `producao-estrutura`, `plano-emitido` +
  as margens e o nível do previsto × usado, da 2ª parte).
- **Revisão independente antes do deploy (29/11 — 3 revisores, 24 apontamentos, todos tratados).** O que ficou de
  REGRA (não desfazer): (1) **quantidade por fórmula** que não dá número, ou acima do teto (`QTD_MAX_DO_CORTE` 500 /
  `QTD_MAX_DO_COMPONENTE` 10.000), é ERRO da peça — nunca um laço (derrubava o servidor inteiro); (2) **emitido ×
  agora** compara também a PARTE, o CÔMODO, a especificação impressa (cor do perfil, acionamento, acabamento,
  detalhes, observação, estrutura) e os materiais POR PARTE; a `assinaturaDaFila` leva cor do perfil, observação e
  todos os atributos; (3) **lançamento de outra versão**: se a linha mudou na reemissão (o "rolo 1" é outro rolo), ela
  volta a PENDENTE com `de_outra_versao` — não é comparada com o planejado novo; (4) a `chave` das linhas planejadas é
  ÚNICA (linhas na mesma chave somam); (5) a tolerância é decidida pela QUANTIDADE (o % arredondado é só para
  mostrar) — servidor e tela com a mesma conta; (6) o número digitado: `12,5`, `12.5`, `1.234,5`; `1.250` é ambíguo
  = recusado (tela e servidor); (7) "conferir com o plano de agora" com o Núcleo sem responder NÃO compara
  (`nao_comparavel`); (8) **montagem liberada** pelos setores de corte DO ROTEIRO da peça (`filaDoPedido` carrega o
  roteiro; desconhecido = todos) — ⚠ **refeito em 30/11 (2ª entrega)**: "desconhecido = todos" travava a fábrica que tem células; agora, sem roteiro, basta um setor de corte para cada coisa que a peça tem para cortar, ou quando ela já seguiu adiante/embalou; setor de corte pelo nome = a PALAVRA
  "corte(s)" ("Cortina" não); (9) conferência PCP × Núcleo: o MESMO nome casa primeiro; corte com medida que só o
  Núcleo descreve = `corte_so_nucleo`, GRAVE, com aviso impresso (não está no plano de barras); Estrutura sem
  componentes = aviso; `divergentes` = peças distintas; (10) `encaixarBarras` com folga e arredondamento (igual à
  conta exata; o MESMO ajuste está no Núcleo v14.103 — as duas contas seguem iguais); (11) revisão em massa: a lista
  nunca devolve valores juntados (`un_varios`/`sku_varios`/`perfil_varios`), a tela só manda o que foi MEXIDO e
  guarda o que está por salvar (`PCD.editMat`, `PCD.editMotivos`); (12) parâmetro fora da faixa = 422 com o campo;
  (13) na página: a ordem ▲▼ não gravada só aparece na Visão geral e bloqueia a impressão; o que é digitado durante
  a gravação fica por gravar; imprimir/gravar/emitir têm trava de duplo clique; erro ao carregar o quadro aparece com
  "Tentar de novo"; o CSV neutraliza texto que começa com = + - @; a trilha das etapas cabe no A4.
- **Depende de**: **Núcleo v14.104** ANTES (cumulativo: leva a v14.103; o script daqui sonda as duas coisas e aborta;
  `PULAR_SONDAS=1` sobe assim mesmo). Sem a v14.104 os documentos saem sem as margens de produção; sem a v14.103, sem
  ele a Soft lisa sem trilho plus acha a Estrutura "com Trilho Plus". Logística e Comercial: sem deploy (nenhuma
  chave da integração mudou). Migration no boot; não muda preço.
- **Provado na réplica** (Núcleo v14.103 real): cruzamento do 1348 — 350 peças / 2.100 medidas iguais; 958,38 m em
  33 rolos; 288 barras (Bandô Vision 71 · Rolete da Base Duo 59 · Tubo 32mm 59 · Base Sheer 57 · Base Duo 15 · Tubo
  40mm 12 · Tubo Rolete Duo 12 · Trilho Plus 3); **invariantes em 132 pedidos × 2 modos, 0 violação** (cada peça
  uma vez no plano; soma dos rolos/barras das rodadas = total; nenhuma peça cortada depois da rodada que libera a
  parte; pedido = soma das partes na separação; chaves do apontamento únicas) + cenário de duas cores de perfil; e2e
  API **65**; Playwright: fluxos **41**, cadastro **31**, pós-deploy **13** (plano do papel → conferir → reemitir),
  injeção de HTML **22** (nenhum texto vira tag), pontos da revisão **13** (duplo clique, ordem pendente, gravação
  concorrente, erro de carga, Núcleo fora, revisão em massa, faixa dos parâmetros); papel A4 do 1348 — Visão geral 3 · Separação 9 · Corte do tecido 22
  · Corte dos perfis 21 · Montagem 33 · Entrega 25 · Consumo 14 · Compra 2 folhas. **Deploy ensaiado inteiro** no
  `/var/www` simulado, partindo do estado de produção de 28/11: Fábrica ANTES do Núcleo → para na sonda (rc=1, linha
  FALHOU); Núcleo v14.103 → rc=0 (boot cria tudo, as 8 fórmulas do sheer corrigidas, o 1348 emitido no modo
  compatível); reexecução → REAPLICADO; `PULAR_SONDAS=1` com o Núcleo anterior → rc=0 com aviso. Roteiros no
  scratchpad da sessão (não versionados).
- ⚠ **Para quem for mexer:** (a) regra de produto NÃO entra em `producao.js`: corte = Estrutura do PCP (ou Núcleo),
  consumo de tecido = Núcleo; (b) chave nova na resposta do lote entra no RETRATO (`retratoDoPlano`) — pense em
  `diferencasDoPlano` (o que conta como "o plano mudou") e em `linhasPlanejadas` (a `chave` da linha é o que liga o
  apontamento ao plano: mudou a chave, o apontamento vira órfão); (c) parâmetro novo = `PRODUCAO_CFG_PADRAO` +
  `producaoCfg` (saneia) + a tela Parâmetros — chave ausente no banco = o padrão do código; (d) documento novo segue
  o padrão de 27/11 (sem emoji, cor nunca sozinha, cm com 1 casa) e imprime o plano EMITIDO; (e) a resposta não pode
  ter chave com custo/preço/valor no nome; (f) em script de deploy a prova de "processo novo no ar" é a `versao` do
  `/healthz` — suba a constante `VERSAO` do `server.js` a cada entrega.
- ⚠ **Depois do deploy é CADASTRO** (uma vez; vale para todos os pedidos): marcar os **setores de corte**
  (Parâmetros); revisar o **destino** dos componentes (Materiais das estruturas — o padrão só manda garra, parafuso e
  bucha para a instalação); **unificar o material da barra** onde o mesmo perfil tem dois nomes (na réplica "Rolete
  da Base Duo" e "Tubo Rolete Duo": unificados, um perfil com 350 cortes, sem barra a mais); conferir as
  tolerâncias e os motivos; ligar a variante do Núcleo nas Estruturas criadas fora do de-para.
- ⚠ **Pendências/observações (não mexidas — decisão ou dado do cliente):**
  (a) **o plano do tecido é do PEDIDO inteiro**: no 1348 a rodada 1 precisa de 11 dos 33 rolos para liberar a 1ª
  parte (as peças dela estão espalhadas pelo aproveitamento). Planejar o tecido POR PARTE fecharia cada parte com
  menos rolos abertos e custaria ≈ +1 % de tecido (+1 rolo no cenário medido) — ficaria como parâmetro; é decisão;
  (b) divergências de cadastro PCP × Núcleo fora do 1348: Box "Perfil Lateral" 1× × 2 e "Tampa Box" só no PCP;
  Motorizada Sheer 47 Base Duo (L − 3,3/4,2 × L − 3,1/4,0); Painel 3 vias (− 0,3 só no PCP); PH 50mm (cordas: texto
  no Núcleo); 13 variantes do Núcleo sem Estrutura (lista em `produtos/CLAUDE.md` § v14.103); Plus Size/Vision sem a
  barra na receita — a Visão geral do pedido acusa cada uma quando a peça aparece;
  (c) o apontamento do consumido NÃO baixa estoque no Compras (a baixa segue pela 1ª bipagem, peça a peça); ligar os
  dois é a próxima fase (o componente já aceita `sku`);
  (d) o documento 4 (Entrega e instalação) é impresso AQUI; a Logística (v5.47, expedição por parte) não lê a lista do
  material de instalação — fase 2;
  (e) o modo compatível só existe para a emissão de implantação; (f) a Ficha de Produção e o Plano de corte por peça
  continuam no layout antigo; (g) `barras_sem_cor_palavras` é por NOME do perfil (padrão "natural") — perfil sem cor
  com outro nome entra na lista pelos Parâmetros; (h) o ciclo federado (EMBALADO / NA_EXPEDICAO) continua por pedido
  inteiro; (i) `docs/PROTOCOLO-FEDERACAO.md`: nada a registrar (nenhuma chave de integração mudou; o `/healthz` ganhou
  `versao`, aditiva).

## Estado (27/11/2026) — EM PRODUÇÃO desde 27/11/2026 19:14 (commit b527da9, `aplicar-producao-por-etapas.sh`): **PRODUÇÃO POR ETAPAS — corte do tecido, corte dos perfis e montagem em documentos separados**
Pedido do cliente (27/11), com o pedido 2026/1348 (350 peças, instalado em 8 partes): *"Preciso que na produção eu
consiga imprimir um planejamento de corte de tecido separado do planejamento de corte do perfil e no final a montagem.
(...) quando for cortar os tecidos, preciso concentrar a produção por largura de tecido para que na produção não precise
ficar puxando tecido diferente o tempo inteiro, também preciso de alguma forma avisar a expedição quando as partes desse
pedido grande estiverem concluídas para eles agendarem a instalação (...) tudo tem que estar sincronizado e planejado
corretamente, além do mais vou precisar ver a solicitação de compra"*; e, no mesmo dia: *"o layout do PCP para a
produção deve ser claro, objetivo, visual, e seguindo padrões internacionais."* **Apurado:** havia UM documento de corte
(Plano de corte por peça: tecido e perfis juntos, peça a peça) e a Ficha; o total de tecido desse plano era a soma peça a
peça sem aproveitamento (réplica, o pedido do relato: 1.613 m / 54 rolos × 958,38 m / 33 rolos do plano do pedido); o
plano por peça mandava cortar o tecido SHEER com "altura + folga" — metade do que a peça leva (fechado no **Núcleo
v14.101**); pedido com mais de 500 peças ficava sem plano de corte; o andamento era só por pedido; a requisição ao
Compras pedia o tecido em metros soltos. **Decisões dele (27/11):** (1) tecido sheer = 2 × altura + folga do tubo; (2)
corte dos PERFIS do pedido inteiro, por perfil (como o tecido, por largura); (3) a expedição por parte é NA LOGÍSTICA
(fase 2); (4) o pedido só vira ENTREGUE na última parte (fase 2). Esta entrega é a **FASE 1** (Fábrica + Núcleo v14.101).
- **`server/src/producao.js`** (puro; `test/producao.test.mjs`, 30 casos) — junta a fila, o plano de corte por peça
  (`calcularPlanoNucleo`) e a lista de materiais (`listaMateriaisDosPedidos`); **não recalcula regra de produto**:
  - `montarProducao({pedido, itens, pecas, plano, lista, setores, porPartes})` → `{pedido, por_partes{ativo, automatico,
    forcado}, resumo, pecas[] (a identificação da peça é a MESMA nos documentos: `etiqueta`, `item_seq`, `numero`, `parte`,
    `comodo`; `cortes[]` de perfil em cm; `tecido{corte_largura_cm, corte_altura_cm, altura_regra, rolo_m, rolo_n, faixa_n,
    reservado_cm, deitada, fora_do_plano}`; `so_tecido`), tecido[] (coleção × cor → larguras → rolos → faixas → `{id}`),
    tecido_fora_do_plano[], perfis[] (perfil → barras → cortes `{cm, id}`; `barras_na_lista` = as do Núcleo),
    itens_por_formula[], partes[] (parte → cômodos → ids; `componentes[]` da parte; `andamento{setores[], embaladas,
    guardadas, pronta, na_expedicao}`), compra{tecido[], tecido_fora_do_plano[], perfis[], componentes[]}, avisos[{texto,
    docs}]}`. Sem dinheiro;
  - **`pedidoPorPartes(itens, pecas, forcado)`**: o pedido é produzido e instalado POR PARTES? Automático = dois grupos
    (`grupo_pedido`) ou mais **e** o cômodo escrito em pelo menos metade das peças (Ambiente da peça ≠ nome do bloco); o
    PCP pode forçar. **Pedido comum** (bloco = cômodo: Sala, Quarto) = UMA parte ("Pedido inteiro"), os blocos são os
    cômodos — nada de "parte pronta" por cômodo, nem folha por cômodo. `parteDoItem(item, porPartes)`,
    `comodoDoItem(item, porPartes)`, `resumoDasPartes(itens, forcado)` (para a integração);
  - `encaixarBarras(cortes, barraCm)` — First-Fit do maior para o menor, a MESMA conta do `motor.empacotarBarras` do
    Núcleo (o teste compara 300 casos com uma cópia dela); corte maior que a barra vira `emenda`;
  - altura de corte do tecido: vale a linha "Tecido altura" do plano por peça; se a do plano de CONSUMO passar dela em
    mais de 30 cm (Núcleo anterior à v14.101), vale a do plano de consumo e sai AVISO;
  - **troca de tela** (`so_tecido` da lista): a peça não entra no corte dos perfis (o plano por peça não sabe da troca);
  - `compraEmRolos({metros, bobinas, metros_bobina, falta})` — o tecido se compra em rolos inteiros: os rolos do plano ×
    metros do rolo; com saldo do Compras, a FALTA arredondada para cima em rolos;
  - avisos com `docs`: o aviso geral (`docs: null`) imprime só na Visão geral e na Lista de compra; nos documentos da
    bancada só aparece na tela. O aviso por peça fica na linha da peça (uma contagem no topo, não 300 caixas).
- **`server/src/producao-pedido.js`** (banco + Núcleo): `producaoDoPedido(pedido)` (plano e lista em paralelo, cada um
  falha sozinho), `impressoesDoPedido`/`registrarImpressaoDoDocumento(pedido, doc, {parte})` (log
  `pcp_ordem_corte_log`, `modo = 'prod-<doc>'`, `detalhe` = a parte na montagem de uma parte só),
  `definirPorPartes(pedido, true|false|null)`, `partesDosPedidos(pedidos)` (a integração, numa consulta).
- **Rotas** (`routes/pcp.js`): `GET /api/pcp/pedido/producao?pedido=` (fila:ver) · `POST
  /api/pcp/pedido/producao/impressao {pedido, doc, parte?}` (CSRF; reimpressão = o MESMO documento — na montagem, a parte
  ou o pedido inteiro) · `PUT /api/pcp/pedido/producao/por-partes {pedido, por_partes: true|false|null}` (CSRF,
  fila:editar; auditado). **`db.js`** (boot): `pcp_ordem_corte_log.detalhe VARCHAR(160)` e `pcp_pedido_info.por_partes
  BOOLEAN` (NULL = automático; a liberação não mexe nela).
- **`produtos-client.buscarPlanoCorte`**: o `/plano-corte` do Núcleo aceita 500 peças por chamada — agora vai em blocos
  (antes o pedido maior voltava "Núcleo indisponível" e ficava sem plano).
- **Página** `pcp/public/producao.html` + `assets/js/producao.js` (`?pedido=&doc=partes|compra|tecido|perfis|montagem
  &parte=`): cinco documentos, um por aba e um por impressão — **Visão geral** (andamento por parte em barras, situação
  "Pronta · avisar a expedição" / "Na expedição", documentos do pedido com o que já foi impresso, chave "POR PARTES?"),
  **Lista de compra** (tecido em rolos, perfis em barras, componentes), **1 Corte do tecido** (largura de rolo → cartão
  do ROLO com o desenho das faixas → uma linha por peça: faixa, puxar do rolo, etiqueta, largura × altura de corte,
  parte · cômodo, feito), **2 Corte dos perfis** (perfil → cada BARRA desenhada em escala: medida, parte no quadro,
  etiqueta; sobra hachurada; corte curto demais para a etiqueta vai na linha de baixo), **3 Montagem** (parte → cômodo →
  peça com as medidas de conferência; especificação igual sai uma vez; componentes da parte; seletor de uma parte só).
  Atalhos: Editar Pedido, aba Pedidos Comercial, aba Plano de Corte, Necessidade ("Compra e produção"), Ficha e Plano
  de corte por peça.
- **PADRÃO DOS DOCUMENTOS DE PRODUÇÃO** (vale para todo documento novo de chão de fábrica — o CSS está comentado no
  topo de `producao.html`): bloco de identificação com os campos da **ISO 7200** (dono/logo, etapa ou tipo, título, nº
  do documento `PCP-<CT|CP|MT|AP|LC>-<pedido>`, emissão, emitido por, via); **"Folha x / y"** + documento + emissão no
  rodapé de TODA folha (caixas de margem do `@page`, escritas pelo script em `#css-folha`); **QR** do documento (abre a
  versão atualizada); **via registrada** — "1ª via" / "REIMPRESSÃO · Nª via" no papel (ISO 9001, 7.5); A4 (ISO 216);
  unidade sempre escrita (m, cm), vírgula decimal; avisos com palavra de sinal (ATENÇÃO / COMO FAZER); "feito" por
  linha e visto no fim; **a cor nunca vai sozinha** (a PARTE é um número num quadro; sobra = hachura) — imprime igual
  em preto e branco; sem emoji no papel; quebra de folha por seção só em pedido grande (> 40 peças / > 30 barras).
  ⚠ Medidas de corte em **centímetros com 1 casa** (138,9) — **decisão do cliente (27/11)**, perguntado entre cm (a
  convenção das planilhas de corte e do Plano de corte da fábrica) e mm (o padrão ISO de desenho técnico): fica cm. Não
  trocar a unidade de um documento de corte sem nova decisão dele.
- **Plano de corte por peça** (`plano-corte-nucleo.js`): a seção "Tecido do pedido" passou a mostrar o tecido do PLANO
  DO PEDIDO (lista de materiais: metros e rolos — o mesmo número da Ficha e da compra); a soma peça a peça só aparece
  como "ESTIMATIVA" quando a lista não vem. A linha "Tecido altura" do sheer sai `2H+folga` com o Núcleo v14.101.
- **Integração com a Logística** (`routes/integracao.js`, chaves ADITIVAS — quem não lê segue como antes):
  `/pedidos` → `por_partes`, `partes[{parte, total_pecas, pecas_concluidas, pecas_guardadas, concluida, na_expedicao}]`;
  `/peca` → `por_partes`, `parte`, `comodo`, `total_pecas_parte`, `pecas_concluidas_parte`; `/expedicao` →
  `por_partes`, `partes[]` e `parte`/`comodo` em cada peça. Pedido comum: `por_partes: false`, `partes: []`, `parte: null`.
- **Compra**: `necessidade.js` devolve `tecido[].comprar {metros_rolo, rolos, metros}`; a tabela mostra "13 × 30 m" e o
  modal "Requisitar ao Compras" sugere os rolos inteiros (a descrição que vai ao Compras diz "— N rolo(s) de X m").
  Perfis em barras NÃO entram na requisição por código: o plano de corte não liga o perfil a um sku do cadastro.
- `bin/conferir-lista-materiais.js --sonda-corte-sheer` (Núcleo v14.101 pela versão do `/api/health`, comparada como
  NÚMERO; diz se a regra está ligada; saída 3 = Núcleo anterior) e `--producao [--pedido]` (resumo dos documentos).
- Testes sem banco: `npm test` = **59** (os 29 de antes + 30 de `producao.test.mjs`).
- **Depende de**: **Núcleo v14.101** ANTES (`aplicar-v14-101-corte-sheer.sh`; o script daqui sonda e aborta;
  `PULAR_SONDAS=1` sobe assim mesmo). Nada quebra na ordem inversa: o Corte do tecido usa a altura do plano de consumo
  e avisa. Logística e Comercial: sem deploy (as chaves da integração são aditivas). Migration no boot; não muda preço.
- **Provado na réplica** com o pedido do relato (Núcleo v14.101 real): e2e API **58** (958,38 m em 13 + 20 rolos; as
  350 peças no plano uma vez cada, na ordem de corte; nenhuma peça mais alta que a faixa nem mais larga que o rolo;
  altura do sheer = 2 × altura + folga em todas; um cômodo numa largura só; barras por perfil = as do Núcleo — 71 / 71 /
  59 / 57 / 15 / 12 / 3 —, 1.400 cortes com a peça de origem; componentes = lista de materiais; impressão/reimpressão
  por documento e por parte; por partes automático/forçado; integração; bipagem → parte pronta → na expedição) ·
  Playwright **28** (bloco de identificação, 33 rolos desenhados, 288 barras somando 100%, nada cortado nem fora da
  largura do A4, via no papel, atalhos) + **21** em pedidos comuns (uma parte só, sem quadros, legado sem medidas) + **6**
  da requisição em rolos com um Compras simulado (saldo de 100 m → 270 m = 9 rolos). Folhas A4 do pedido do relato:
  Visão geral 1 · Lista de compra 2 · Corte do tecido 19 · Corte dos perfis 17 · Montagem 31 (uma parte: ~3). Roteiros
  no scratchpad da sessão (não versionados).
- **Deploy ensaiado inteiro** no `/var/www` simulado, partindo do estado de produção de 27/11 (Núcleo no registro da
  v14.100, Fábrica no registro do cômodo da peça, sem a chave e sem as colunas): Fábrica ANTES do Núcleo → para na
  sonda com a instrução (rc=1, linha FALHOU no registro); Núcleo v14.101 → rc=0 (todas as suítes, chave semeada);
  Fábrica de novo → rc=0; reexecução com `INTEGRACAO_API_KEY` no `.env` → REAPLICADO e a integração conferida. A
  Fábrica implantada no ensaio passou nas 28 verificações do navegador.
- ⚠ **Para quem for mexer:** (a) documento novo de produção segue o PADRÃO acima (copie o bloco `bloco()`/`cssDaFolha()`
  e as classes de `producao.html`) — e confira no papel: a tela é mais larga que o A4 (o que cabe num corte da barra é
  decidido pela largura do PAPEL, `BARRA_NO_PAPEL`); (b) `confirm()`/emoji/cor sozinha não entram em documento impresso;
  (c) a regra "por partes" é UMA (`pedidoPorPartes`) — documentos, andamento e integração leem dela; (d) chave nova na
  resposta não pode ter custo/preço/valor no nome (a prova confere "sem dinheiro" pelo nome da chave).
  (e) em script de deploy, "a rota nova responde 401" NÃO prova que o processo no ar é o novo: todo `/api/pcp/*`
  responde 401 sem sessão, exista a rota ou não (`r.use(requireAuth)` vem antes) — o ensaio pegou isso; a prova é o
  que só o boot do código novo faz (coluna criada) ou uma rota de integração com a chave.
- ⚠ **Pendências/observações (não mexidas):**
  (a) **FASE 2 — Logística: FEITA na Logística v5.47, em produção desde 27/11/2026 19:14** — `logistica/CLAUDE.md`
  § v5.47. A Logística passou a LER daqui: `/api/integracao/peca` (`por_partes`, `parte`, `comodo`,
  `total_pecas_parte` — grava na peça ao bipar), `/api/integracao/pedidos?pedido=|?desde=` (`por_partes`, `partes[]`:
  pergunta a cada 5 min e avisa no sino "a fábrica concluiu a PARTE n"; painel "Por partes") e
  `/api/integracao/expedicao?pedido=` (relê a parte/cômodo das peças já bipadas). ⚠ **Essas chaves viraram CONTRATO**:
  não renomear `por_partes`, `partes[].{parte,total_pecas,pecas_concluidas,concluida}`, `parte`, `comodo`,
  `total_pecas_parte`, `pecas[].codigo` sem mexer na Logística (`backend/src/services/expedicao-partes*.js`). Lá a
  agenda e a baixa são por parte e o Comercial só recebe ENTREGUE na última parte. A Logística NÃO lê `pecas_guardadas`/`na_expedicao` (as gavetas do PCP): a situação "Na expedição"
  daqui e a expedição de lá são coisas diferentes;
  (b) o plano de corte por peça segue pelo sku do item (não pela seleção "como a venda cotou"): quando a lista de
  materiais resolve outra estrutura, o documento AVISA ("o plano de barras difere da lista…"); na linha "tubo 53" o
  corte segue pela variante do tubo do produto (pendência do Núcleo v14.80.1);
  (c) os documentos não conhecem a troca de VARIANTE feita na tela do Plano de corte por peça (ela não é gravada);
  (d) perfis em barras sem código do cadastro → não entram na requisição ao Compras (só os componentes da receita);
  (e) o tamanho do rolo (30 m) e da barra (6 m) são os padrões enquanto o Núcleo não tiver o cadastro — os documentos
  dizem quando é padrão;
  (f) o ciclo federado (EMBALADO / NA_EXPEDICAO) continua por PEDIDO inteiro;
  (g) a Ficha de Produção e o Plano de corte por peça continuam no layout antigo (não foram pedidos nesta entrega);
  (h) `docs/PROTOCOLO-FEDERACAO.md` (mantido nos 8 repos): a linha B (Logística → Fábrica) ainda não cita
  `por_partes`/`partes`/`parte`/`comodo` — registrar na próxima versão do protocolo.

## Estado (27/11/2026) — EM PRODUÇÃO desde 27/11/2026 12:49 (commit a5df5a8, `aplicar-comodo-da-peca.sh`): **O CÔMODO É O AMBIENTE ESCRITO NA PEÇA + PLANO ROLO A ROLO**
Pedido do cliente (27/11), com o PDF da proposta 2026/1348 (350 peças, 185 itens, lançadas em 8 ambientes do pedido
"PARTE 1…8", com o cômodo escrito no campo Ambiente de cada peça): *"Nesse pedido foi feito essa separação em partes
como ambiente mas foi descrito o ambiente na peça. Preciso calcular os materiais que serão usados com as regras
recentes de aproveitamento de tecido dado que o ambiente teve que ser descrito diferente. Como podemos resolver isso?
E deixar o aproveitamento de tecido mais preciso possível?"*. **Apurado:** a regra de 26/11 (o ambiente do pedido
vence o texto da peça) gravava "PARTE 3" em 40 peças de 20 cômodos — a Ficha e a etiqueta perdiam o cômodo e o plano
de corte do tecido (uma largura de rolo por ambiente) prendia a parte inteira numa largura. Réplica, o pedido
inteiro pelos três módulos: **1.360,58 m** de tecido pelas partes × **958,38 m** pelos 62 cômodos das peças.
**Decisões dele (27/11):** (1) se a peça tem o Ambiente preenchido, ele é o cômodo (sem o número da janela do fim);
a parte segue como agrupamento; (2) a Ficha mostra de qual largura sai cada cômodo e avisa os nomes parecidos em
larguras diferentes — para juntar, corrige-se o texto; (3) o plano sai rolo a rolo. Quem calcula (o cômodo sem o
nº da janela, os nomes parecidos, os rolos) é o **Núcleo v14.100**; a parte do PCP:
- **`nucleo-spec.js`** (puro; testes em `test/ambiente.test.mjs`):
  - `ambienteDaPecaComercial(it, ambientes)` → `{ambiente, grupo_pedido, ambiente_origem}` — o que a liberação grava:
    `ambiente` = o texto escrito na peça › o nome do bloco; `grupo_pedido` = o bloco do pedido; `ambiente_origem` =
    `'peca'` | `'bloco'` (texto igual ao nome do bloco = `'bloco'`). O número da janela NÃO é tirado aqui;
  - `ambienteParaONucleo(item)` → `{ambiente, ambiente_peca?}`: `ambiente` = o grupo (sem grupo, o próprio ambiente —
    assim o Núcleo anterior segue como hoje) e `ambiente_peca` só quando a origem é a peça;
  - `ambienteParaReler(atual, itemComercial, ambientes)` — a peça JÁ NA FILA (`ambiente_origem` nulo): troca o
    `ambiente` só quando está vazio ou é o nome do bloco; texto digitado no PCP fica (ganha grupo e origem `'peca'`);
  - `ambienteDoItemComercial` (26/11) segue existindo: é "o nome do bloco".
- **`db.js`** (boot): `pcp_itens.grupo_pedido VARCHAR(120)` e `pcp_itens.ambiente_origem VARCHAR(10)` (NULL = item
  liberado antes, ainda não relido). **`routes/comercial.js`**: a liberação grava os três; a prévia e a seleção de
  estrutura usam o mesmo ambiente. **`routes/pcp.js`**: `GET` ecoa `grupo_pedido`/`ambiente_origem`; no
  `PUT /pcp/itens`, quem MUDA o `ambiente` (modal "Ver") marca a origem — `'peca'`, ou `'bloco'` se digitou o nome do
  próprio grupo; sem mexer no ambiente a origem fica.
- **`lista-materiais.js`**: manda `ambiente` (grupo) + `ambiente_peca` (cômodo) nos dois corpos (venda e reserva);
  a mescla de blocos soma também `bobinas_por_metros` e `faixas` (só quando existem).
- **`completar-ambiente.js` + `bin/completar-ambiente.js`** (`--simular`, `--pedido`, `--concluidos`, `--detalhe`):
  relê os itens com `ambiente_origem` nulo; ações `trocado` (o ambiente virou o cômodo da peça, ou o bloco onde
  estava vazio) e `marcado` (já estava certo: ganhou grupo e origem). Idempotente; saída 2 = depende do Comercial.
- **Ficha de Produção** (`ficha-producao.js`): item com **Ambiente** (o cômodo) e **Grupo no pedido**; no plano de
  corte: tabela **"Largura do rolo → cômodos"** (cada cômodo com as peças; o que aparece em mais de um grupo diz
  quais), o aviso **"cômodos de nomes parecidos em larguras de rolo diferentes"** (do Núcleo) e o plano **rolo a
  rolo** — uma tabela por largura ("369,30 m de tecido em 13 rolo(s) de 30,00 m"), "Rolo n de N — m usados · sobra",
  faixas numeradas na ordem de corte, cada peça com item, peça e o texto dela. Tabela de tecido: "13 × 30 m" e, se
  diferir, "(pelos metros seriam N)". Núcleo anterior (sem `bobinas`): o bloco sai como antes.
- **Outros**: modal "Ver" (o campo Ambiente explica que é o cômodo do plano e mostra o grupo); aba Comercial mostra
  "cômodo (PARTE N)"; etiqueta ganhou o campo opcional `grupo_pedido` ("Grupo no pedido") — o campo `ambiente` dos
  modelos existentes passa a imprimir o cômodo; **Plano de Corte via Núcleo** agrupa pelo grupo do pedido e mostra o
  cômodo na peça; `bin/conferir-lista-materiais.js --sonda-comodo` (Núcleo v14.100: `parametros.comodo_pela_peca` e
  `plano_rolo_a_rolo` existem; saída 3 = Núcleo anterior) e, no resumo `--pedido`, os rolos por largura e a origem
  do ambiente dos itens; `deploy/checar-guardas.py` confere também as guardas com expressão regular.
- Testes sem banco: `npm test` = **29** (regra da liberação, envio ao Núcleo, corpo/reserva, releitura da fila,
  mescla com o rolo a rolo).
- **Depende de**: **Núcleo v14.100** ANTES (`aplicar-v14-100-comodo-e-rolos.sh`; o script daqui sonda e aborta;
  `PULAR_SONDAS=1` sobe assim mesmo). Nada quebra na ordem inversa: com o Núcleo anterior a lista segue pelo grupo
  do pedido (o que é hoje) e a Ficha sai sem a lista de cômodos e sem os rolos. Comercial: sem deploy por causa
  desta entrega (o contrato `itens[].ambiente` + `ambienteId` + `ambientes[]` do `GET /pedidos/:id` já existe); a
  v2.142.0 dele só leva o mesmo cômodo ao Relatório de custo. **Os três entraram em 27/11/2026, na ordem:** Núcleo
  v14.100 às 12:48 → Fábrica às 12:49 → Comercial v2.142.0 às 12:52. ⚠ A linha desse deploy no registro saiu SEM a
  coluna do processo (`fabrica-server`): a chamada `registrar_deploy` do script tinha perdido o 3º argumento
  (devolvido em 27/11 — quem derivar o próximo script confere que a chamada termina com `"fabrica-server"`); nada
  lê essa coluna e a linha gravada não foi reescrita.
- **Provado na réplica** com o pedido do relato lançado no **Comercial real** (backend NestJS compilado, 8 ambientes
  "PARTE n", 185 itens com o texto do cômodo) → Fábrica → **Núcleo v14.100**: e2e **42** (liberação grava cômodo,
  grupo e origem; lista 350 peças em 1,4 s; plano com 62 cômodos, cada peça na largura do cômodo dela, 958,38 m em
  13 + 20 rolos; chaves do Núcleo desligadas → 1.360,58 m pelas partes, como hoje; etiqueta e Necessidade; pedido
  liberado antes → `completar-ambiente` troca 184 e preserva o digitado no PCP; corrigir o Ambiente no modal refaz o
  plano; nome com uma letra a mais em outra largura → aviso, corrigido some) · Playwright da Ficha **13** · deploy
  ensaiado inteiro no `/var/www` simulado. Roteiros no scratchpad da sessão (não versionados).
- ⚠ **Pendências/observações (não mexidas):**
  (a) **etiqueta**: o campo `ambiente` dos modelos passa a imprimir o cômodo (com o nº da janela) no lugar do nome
  do bloco — nos pedidos em que a peça tem o texto; etiqueta já impressa não muda;
  (b) a **baixa de estoque** da 1ª bipagem segue pedindo a peça SOZINHA ao Núcleo (pendência (a) de 26/11);
  (c) o texto do cômodo corrigido no PCP (modal "Ver") NÃO volta ao Comercial — o Relatório de custo de lá usa o
  texto do orçamento; se a correção importa para os dois, corrija nos dois;
  (d) item sem ambiente nenhum no Comercial fica com `ambiente_origem` nulo e é relido a cada execução do
  `completar-ambiente` (aparece como "sem ambiente no Comercial"; inofensivo);
  (e) regra de estrutura (F3) que testasse a variável `ambiente` com o nome do bloco passa a receber o cômodo
  quando a peça tem o texto (nenhuma regra assim cadastrada na réplica; conferir em produção se houver);
  (f) `docs/PROTOCOLO-FEDERACAO.md` (mantido nos 8 repos): a linha D (Fábrica → Núcleo) ainda não cita
  `ambiente_peca` nem a v14.100 — registrar na próxima versão do protocolo.

## Estado (26/11/2026) — EM PRODUÇÃO desde 26/11/2026 19:06 (commit 99b21cf, `aplicar-plano-de-corte-do-tecido.sh`): **PLANO DE CORTE DO TECIDO + AMBIENTE DA PEÇA**
Pedido do cliente (26/11): *"Para o cálculo de consumo de tecido eu preciso do melhor aproveitamento de tecido
economizando o máximo que pudermos mesmo que usemos larguras diferentes do mesmo tecido, só não pode usar larguras
diferentes do mesmo tecido no mesmo ambiente"*. Quem calcula é o **Núcleo v14.98** (`consumo-tecido.js`: cada tecido
do pedido é planejado no PEDIDO inteiro — peças de ambientes diferentes dividem o rolo, o pedido pode usar larguras
diferentes, cada AMBIENTE sai de UMA largura; chave `consumoTecidoPedido` no painel do Núcleo). A parte do PCP:
- **O pedido vai na peça** (`lista-materiais.js montarPayloadPedidos`: `corpo.pedido`, também na reserva): o tecido
  nunca é planejado entre pedidos diferentes e "Sala" de dois pedidos não é o mesmo ambiente. Núcleo anterior ignora.
- **O pedido NUNCA é partido em blocos** (`dividirEmBlocos`): agrupa por pedido e só divide acima de
  `LOTE_PEDIDO_MAX` = 2.000 peças (teto do Núcleo desde a v14.95); `LOTE_MAX` = 250 segue sendo o alvo quando o lote
  junta vários pedidos (Necessidade). Antes um pedido de 300 peças virava dois blocos = dois planos, e o mesmo
  ambiente poderia sair de duas larguras. `mesclarRespostas` leva `plano_tecido` de cada bloco.
- **Ficha de Produção**: bloco **"✂ Plano de corte — coleção · cor"** logo abaixo da tabela de tecido do pedido
  (`ficha-producao.js blocoPlanoTecido`): rolo (largura e metros) → faixa (comprimento) → peças lado a lado
  ("Item N · peça #M", ambiente, largura de corte × altura de fábrica, "(deitada)") + o aviso **"Corte o tecido
  seguindo o plano acima"**. Os metros de tecido da lista só valem se a fábrica cortar ASSIM — cortando ambiente por
  ambiente gasta mais do que o separado/comprado. Núcleo anterior ou regra desligada = bloco não aparece.
- **AMBIENTE da peça** (defeito antigo, era a pendência (c) da entrega de 25/11): a liberação gravava `it.ambiente`,
  a coluna de TEXTO do item do Comercial — legada e **nula em todo pedido montado com ambientes** (o nome mora em
  `pedido.ambientes[]`, pelo `ambienteId`). A Ficha e a etiqueta saíam sem ambiente e o Núcleo tratava o pedido
  inteiro como UM ambiente: réplica, casa de 5 janelas FILTRA SOL 5% — **14,50 m²** numa largura só, contra
  **12,68 m²** com os ambientes certos (o número do Relatório de custo do Comercial). Agora
  `nucleo-spec.js ambienteDoItemComercial(it, ambientes)` (a MESMA regra do Comercial, `nomeDoAmbiente` v2.87.0: o
  ambiente do pedido pelo id vence o texto da peça; texto só quando o id não resolve) é usada na liberação, na prévia
  (contexto das regras de estrutura) e na aba Comercial (`comercial.js ambienteDe`).
- **Peças já na fila**: `src/completar-ambiente.js` + `bin/completar-ambiente.js` (`--simular`, `--pedido`,
  `--concluidos`) relê o pedido no Comercial e preenche `pcp_itens.ambiente` SÓ onde está vazio (o que alguém digitou
  no modal "Ver" fica; idempotente). Saída 2 = pendência que depende do Comercial (fora do ar / pedido sem id).
- **`bin/conferir-lista-materiais.js`**: `--sonda-plano` (Núcleo v14.98: a resposta traz `plano_tecido`; diz se a
  regra está desligada no painel; saída 3 = Núcleo anterior) e, no resumo `--pedido`, os rolos do plano e os
  ambientes das peças ("NENHUM" = rode o completar-ambiente).
- Testes sem banco (no `npm test`, 19): `test/lista-materiais.test.mjs` (blocos: pedido inteiro, teto, pedidos
  intercalados, nada perdido; mescla com o plano) e `test/ambiente.test.mjs` (regra do ambiente e do completar).
- **Depende de**: **Núcleo v14.98** ANTES (o script sonda e aborta; `PULAR_SONDAS=1` sobe assim mesmo). ⚠ **A ordem
  importa:** com o ambiente das peças preenchido, o Núcleo ANTERIOR (ou a regra desligada no painel dele) calcula o
  tecido AMBIENTE POR AMBIENTE, sem dividir rolo entre ambientes — a lista do PCP pede MAIS tecido do que pedia
  quando o pedido inteiro ia como um ambiente só. Medido na réplica, a mesma casa de 5 janelas: **14,50 m²** (PCP de
  até hoje, peças sem ambiente) → **18,00 m²** (ambientes certos + Núcleo v14.97) → **12,68 m²** (ambientes certos +
  Núcleo v14.98). O Comercial v2.141.0 (Relatório de custo explica o plano) é independente. Sem migration; não muda
  preço.
- **Provado na réplica** (Núcleo v14.98 real + Comercial simulado devolvendo o pedido como a produção — `ambientes[]`
  + `ambienteId`, texto nulo): e2e API **30** (liberação grava os 5 ambientes; plano 2,00 m × 4,15 m + 2,50 m ×
  1,75 m = 12,68 m², uma largura por ambiente; sem ambiente 14,50 m²; completar-ambiente com `--simular`, item
  digitado preservado, 2ª execução sem mudança; **pedido de 260 peças em 26 ambientes numa chamada só — 0,8 s, um
  plano, nenhum ambiente em duas larguras, conferido prateleira a prateleira**; Necessidade dos dois pedidos = soma
  dos planos; sondas) · Playwright da Ficha **11** (bloco do plano, rolos e metros, peça/ambiente, ambiente no item,
  Ficha do pedido grande) · Fábrica nova × Núcleo ANTERIOR (v14.97): sonda acusa (saída 3) e a lista segue · deploy
  ensaiado inteiro no `/var/www` simulado. Roteiros no scratchpad da sessão (não versionados).
- ⚠ **Pendências/observações (não mexidas):**
  (a) a **baixa de estoque** da 1ª bipagem (`materiaisDaPecaParaBaixa`) pede a peça SOZINHA ao Núcleo — rolo e metros
  individuais; com o plano do pedido a peça pode sair de OUTRA largura de rolo (o sku do tecido muda) e a soma das
  baixas passa do tecido cortado. Já era assim com o aninhamento por ambiente; só importa com o estoque de tecido
  controlado pelo Compras (de-para por cor). Caminho: baixar pela linha da peça na lista do PEDIDO;
  (b) a linha de tecido POR ITEM (Ficha) diz o rolo do plano e o comprimento de corte da própria peça — a soma dos
  itens não é o consumo do pedido (peças lado a lado dividem a faixa); o consumo é o da tabela de tecido do pedido;
  (c) etiqueta JÁ impressa não muda com o completar-ambiente (reimprimir se precisar do ambiente);
  (d) a Necessidade de materiais soma o plano de CADA pedido — não corta tecido entre pedidos (decisão em aberto com
  o cliente; juntar pedidos pediria a fábrica cortar pedidos diferentes na mesma faixa);
  (e) peças FORA do aproveitamento (Romana, painel, cortina, peça com emenda) seguem cada uma no seu rolo — o
  Núcleo avisa quando o mesmo tecido fica em duas larguras no ambiente por causa delas.

## Estado (25/11/2026) — EM PRODUÇÃO desde 26/11/2026 17:48 (commit 48f66c6, `aplicar-lista-como-a-venda.sh`): **LISTA DE MATERIAIS COMO A VENDA COTOU**
Origem: pendência registrada pelo Comercial na v2.139.1 (25/11) — *"`corpoDaPeca` é o espelho do corpo
ANTIGO (fixa `produto_sku`/`tecido_sku` da venda) — na lista de materiais do PCP valem as mesmas três
diferenças"*. **Reproduzido na réplica (Núcleo :3070) com o corpo de produção:**
(a) BK COLISEU 2,17 × 2,26 manual, `produto_sku: premium47` → lista com `p47_tubo` (a venda cobrou o tubo
53: R$ 1.316,40 × R$ 1.345,28 com o sku fixo); (b) troca de tela FILTRA SOL 5% 1,50 × 1,60 → 15 componentes
+ tecido (a venda cobrou só a tela, R$ 431,75); (c) AM 3059 2,17 × 2,26 com `tecido_sku: t0` → 422
`peca_excede_rolo` ("peças que não calcularam").
- **`nucleo-spec.js`** (puro; `server/test/nucleo-spec.test.mjs`, 64 verificações):
  - `specDoItemComercial` guarda **`spec.cotacao {produto, tubo_equiparado}`** quando o item do Comercial
    traz `nucleoCotacao` (v2.140.1; a ausência da chave = Comercial anterior, diferente de `produto: null`);
  - `corpoDaPeca` monta o corpo **como a tela do Comercial**: PRODUTO por `cotacao.produto` (`__auto` → sem
    `produto_sku`; `__so_tecido` → `so_tecido: true`; sentinela/sku → `produto_sku`) + `tubo_equiparado`;
    TECIDO pela `colecao` (+ cor; `tecido_sku` só sem coleção). Sku FIXO como antes quando: a peça não tem
    `cotacao`, o tipo não aponta produto do motor (`produto: null`), ou o PCP trocou o "SKU do Núcleo" do
    item (modal Ver — `produto_sku` do item ≠ o da venda). `so_tecido` vai em QUALQUER modo;
  - `corposDaPeca` → `{corpo, reserva, venda}`: a **RESERVA** é o corpo de até 25/11 (`fixarSkus`: os
    códigos gravados na venda); `pecasParaReserva`/`decidirReserva`/`calcularComReserva(pecas, buscar)`:
    peça que **não calcula** pelo corpo como a venda, ou calcula **OUTRA estrutura** que a vendida, é
    pedida de novo pela reserva, que só vale se calculou (1 chamada no caso normal; 2 com reserva; 3 quando
    o resultado é misto, para os agregados saírem de uma resposta só). **Por construção, peça que
    calculava com o corpo antigo continua calculando.**
- **`lista-materiais.js`**: `montarPayloadPedidos` passa o item inteiro (o sku da Estrutura do PCP,
  `estrutura_sku`, é resolvido no módulo puro) e devolve `itens_sem_cotacao`; `calcularBloco`;
  `por_item[id].notas[]` ("SOMENTE TECIDO (troca de tela)…", "Peça N: … lista pelos códigos gravados na
  venda") e `so_tecido`; `reservas[]`; avisos do pedido (peças pela reserva; itens liberados antes; troca
  de tela com Núcleo anterior à v14.97). `materiaisDaPecaParaBaixa` usa a mesma decisão.
- **Peças já na fila**: `src/completar-spec.js` + `bin/completar-spec-nucleo.js` (`--simular`, `--pedido`,
  `--concluidos`) relê o pedido no Comercial e ACRESCENTA `spec_nucleo.cotacao` só onde falta (idempotente;
  não completa se o tipo do item mudou no Comercial). `bin/conferir-lista-materiais.js` (`--sonda` |
  `--pedido`): sonda dos provedores e resumo da lista de um pedido.
- **Ficha de Produção**: as notas do item saem acima da lista (impressas).
- ⚠ **Numeração dos provedores**: esta entrega foi escrita com "Núcleo v14.95" e "Comercial v2.139.2";
  outras sessões publicaram esses números com outro conteúdo (25–26/11), então os pares daqui são a
  **v14.97** e a **v2.140.1** — os scripts `aplicar-v14-97-troca-de-tela-lista.sh` e `aplicar-v2.140.1.sh`.
- **Depende de** (provedor antes do consumidor): **Núcleo v14.97** (o `/lista-materiais` passa a devolver
  só o tecido para `so_tecido` — antes devolvia a receita inteira mesmo com a marca; eco
  `pecas[].so_tecido`) e **Comercial v2.140.1** (`nucleoCotacao` em cada item do `GET /pedidos/:id`).
  Sem eles nada quebra: sem o Núcleo novo a troca de tela segue com a estrutura e a tela AVISA; sem o
  Comercial novo a peça segue pelo sku gravado e só o tecido passa a ir pela coleção.
- **Provado na réplica**: unitário 64 · varredura em processo de **51.816 vendas simuladas** (todas as
  linhas de produto; corpo antigo × novo × a tela): nenhuma regressão, lista nova = lista da venda em 100%
  (antigo → novo: 83,7% igual · 8,1% troca de tela só com o tecido · 4,2% passaram a calcular · 3,6% tubo
  da linha · 0,3% rolo; repetida em 26/11 com a regra do rolo da v14.96 LIGADA — venda nova já grava o
  rolo certo —: 51.881 vendas, nenhuma regressão, 100% igual à venda; 86,6% igual · 8,4% troca de tela ·
  3,9% tubo da linha · 0,8% passaram a calcular · 0,2% rolo) · e2e API 54 (mock do Comercial com a regra real do `nucleoCotacao` compilada +
  Núcleo real: liberação, lista, necessidade, pedido liberado antes + completar, sku trocado no PCP) ·
  **e2e com os TRÊS módulos de verdade, 48** (26/11: backend NestJS do Comercial v2.140.1 compilado, com
  Prisma num banco próprio → Fábrica → Núcleo v14.97 com a regra do rolo da v14.96 ligada; pedido de 14
  itens em 4 ambientes: contrato do `GET /pedidos/:id` pela chave de serviço, liberação — o Comercial passa
  a `LIBERADO_PRODUCAO` —, as três peças do relato batendo com o que a venda cobrou, a peça larga gravada
  no rolo estreito saindo no rolo que a comporta, demais famílias iguais às de antes, sonda e
  completar-spec contra o Comercial real) · deploy ensaiado no `/var/www` simulado (provedor anterior →
  aborta; `PULAR_SONDAS=1`; caminho feliz; checkout sem o commit; e a cadeia inteira Núcleo → Comercial →
  Fábrica com os provedores reais). Roteiros no scratchpad da sessão (não versionados).
- **`deploy/lib-estado.sh`** chegou à Fábrica (cópia do Núcleo): log em `deploy/logs/` e linha
  FALHOU/INTERROMPIDO no registro; `deploy/checar-guardas.py` idem.
- ⚠ **Pendências/observações (não mexidas):**
  (a) **rolo da peça larga — FECHADO pelo Núcleo v14.96** (a largura do rolo escolhida tem de comportar a
  peça; decisão do cliente, em produção desde 26/11/2026 11:40): mandando a COLEÇÃO, a peça vendida antes
  no rolo estreito CALCULA e a linha de tecido dela (Ficha por item e baixa de estoque) sai no rolo que a
  comporta — réplica: AM 3059 2,17 × 2,26 gravada com o `t0` (2,00 m) → lista com o `t47` (2,80 m). Só com
  a regra DESLIGADA no painel do Núcleo a linha da peça volta ao rolo estreito (o resumo `tecido[]` não);
  (b) o **Plano de Corte via Núcleo** (`ordem-corte-nucleo.js`) e a **Ordem de Corte local** não sabem da
  troca de tela nem da seleção automática (seguem pelo sku do item) — a troca de tela chega com a
  Estrutura do rolô e os cortes da peça inteira; quem avisa a bancada é o nome do item ("Somente Tecido")
  e a nota da Ficha;
  (c) **ambiente da peça — FECHADO em 26/11/2026** (seção "Estado (26/11/2026)" acima): a coluna legada
  `ambiente` do item do Comercial é NULA nos pedidos montados com ambientes (o nome vem de `ambientes[]`
  por `ambienteId`) — a liberação gravava `ambiente` vazio, a Ficha/etiqueta saíam sem ambiente e o
  Núcleo aninhava o tecido do pedido inteiro num grupo só;
  (d) `docs/PROTOCOLO-FEDERACAO.md` (mantido nos 8 repos): a linha C/D da matriz ainda não cita
  `nucleoCotacao` nem a v14.97 — registrar na próxima versão do protocolo.

## Estado (06/11/2026) — EM PRODUÇÃO desde 10/11/2026 (commit 44bde24, `aplicar-planejamento-p3.sh`, que cobre P0–P2): **P3 do PLANEJAMENTO — integração com o COMPRAS**
## (espec `docs/ESPEC-PLANEJAMENTO-PRODUCAO.md` §3.2 d/e + §3.3; exige o Compras com a migration 013)
- **`server/src/compras-client.js`**: `saldos(skus)` (best-effort → null com o Compras fora),
  `criarSolicitacao`/`saidaProducao` (lançam) e a **OUTBOX `pcp_compras_pendencias`**
  (`enviarComOutbox(tipo, chave, payload)`: falha transitória = pendência re-tentável a cada
  `COMPRAS_RETRY_MS` (5 min, `iniciarRetryCompras()` no boot); 4xx definitivo = `bloqueada`).
  Envs `COMPRAS_API_BASE`/`COMPRAS_SERVICE_KEY` (= `SERVICE_KEY_PCP` do Compras),
  `COMPRAS_INTEGRACAO_ENABLED=0` desliga. Sem chave: nada quebra, nada requisita, nada baixa.
- **Sku do Compras** (`lista-materiais.js skuCompras`): componente = `sku` do Núcleo; **tecido por
  COR = `<sku do tecido>:<COR>`** (`t1:BEGE`) — é o `produtos.nucleo_sku` que o comprador cadastra
  na tela Solicitações do Compras ("De-para com o Núcleo"). `necessidade.js` enriquece cada linha
  com `sku_compras`, `compras {saldo, reservado, em_oc, disponivel}` (null = sem de-para),
  `saldo`, `falta` (= necessidade − disponível) e devolve `compras_habilitado`/`compras_online`.
- **Requisitar** (`POST /api/pcp/necessidade/requisitar`, `requirePerm('fila','editar')`):
  `requisitarCompras()` grava em `pcp_requisicoes` (origem_ref = `pcp:nec:<sha1 do conteúdo>` —
  o MESMO conjunto sku+qtd+pedidos nunca vira duas SCs, dos dois lados) e envia com outbox;
  resposta 201 (SC criada) · 200 (já existia) · 202 (pendente, Compras fora). `GET
  /api/pcp/necessidade/requisicoes?atualizar=1` lista com o status atual da SC no Compras.
- **Baixa de estoque**: `baixarMateriaisDaPeca(pecaId)` (materiais de UMA peça pelo Núcleo —
  `materiaisDaPecaParaBaixa` —, plano `peca:<id>`, chave `saida:peca:<id>`) roda na **1ª bipagem**
  (`/bip` inicio sem etapa anterior, fire-and-forget) e na baixa manual `POST /api/pcp/pedido/
  baixa-materiais {pedido}` (+ `GET` com o estado). `pcp_pecas.materiais_baixados_em` só é marcada
  quando o Compras baixou/já tinha baixado ao menos um sku — peça cujos itens NÃO têm de-para fica
  aberta (`sem_de_para`) para quando o cadastro existir.
- **Tela**: Necessidade com colunas Saldo/Falta ("sem de-para" · "Compras fora"), botão
  **Requisitar ao Compras** (modal: pré-marca os itens com falta, quantidade sugerida = falta, data
  de necessidade, obs) e card **Requisições feitas** (SC · situação · pendente de envio); Editar
  Pedido: **"Baixar materiais no Compras"**. Manual atualizado.
- Provado na réplica (Compras real :3051 + Núcleo :3070): e2e `scratchpad/e2e-pcp-p3.mjs` (não
  versionado; prova feita na réplica da sessão) 31
  (saldo por de-para, tecido:COR, requisição idempotente, reservado, Compras derrubado → 202 +
  outbox → religado → reenvio automático vira SC, 1ª bipagem baixa e marca, 2ª não repete, baixa
  manual idempotente) · Playwright `pw-pcp-p3.js` (não versionado) 11. Deploy `deploy/aplicar-planejamento-p3.sh`
  (sem migration manual; ORDEM: Compras `aplicar-solicitacoes-compra.sh` ANTES; depois o .env
  daqui com `COMPRAS_*` + restart). ⚠ Depois: o comprador faz o DE-PARA no Compras.

## Estado (06/11/2026) — EM PRODUÇÃO desde 10/11/2026 (commit 44bde24, `aplicar-planejamento-p3.sh`, que cobre P0–P2): **P1 do PLANEJAMENTO — aba "Necessidade de materiais"**
## (espec `docs/ESPEC-PLANEJAMENTO-PRODUCAO.md` §3.2 d; exige o Núcleo v14.88 — reaproveita o P0)
- **`server/src/necessidade.js`**: `pedidosDoHorizonte({horizonte, ate, pedidos})` — `nao_cortou`
  (padrão: peça aberta SEM etapa iniciada no setor de CORTE = `pcp_setores.ordem_corte`; sem setor
  marcado, sem etapa nenhuma), `abertos`, `pedidos` (lista), `ate` = data prometida; item com pedido
  vazio fica fora (`totais.itens_sem_pedido`). `necessidadeMateriais()` chama
  `listaMateriaisDosPedidos` em lote e devolve `{pedidos[], totais, tecido[] (coleção × cor × rolo),
  tecido_totais, perfis[], perfis_totais, tubos[], componentes[] (≠ tecido), pecas_erro[], por_item}`
  — cada linha com **`pedidos[]`** derivado das refs `item:peca`. `necessidadeCsv()` (BOM, `;`,
  vírgula decimal). Rota **`GET /api/pcp/necessidade?horizonte=&ate=&pedidos=&formato=csv`**
  (`requirePerm('fila','ver')`); aba `necessidade` em `ABAS`/`ABAS_PERM`.
- **Limite do Núcleo**: `/lista-materiais` aceita até **300 peças** (`lote_grande`) — o horizonte
  passa disso. `lista-materiais.js` ganhou `dividirEmBlocos` (≤ 250 peças, fechando na fronteira do
  PEDIDO; um pedido só se divide se sozinho excede) + `mesclarRespostas` (materiais por chave,
  tecido por coleção × cor × rolo, perfis por componente, tubos por Ø — metros/bobinas/barras
  SOMADOS por bloco, com aviso "pode sobrar uma a mais"), blocos em paralelo de 3;
  `produtos-client.buscarListaMateriais` passou a guardar o motivo da falha (`erroListaMateriais()`,
  timeout 60 s) — a tela diz "HTTP 422 — Máximo de 300 peças" em vez de "indisponível". Vale também
  para a Ficha (P0) de pedido grande.
- **Tela** (`pcp/public/assets/js/necessidade.js` + `sec-necessidade`): horizonte / pedidos / data,
  Calcular, CSV (download pela rota), Imprimir, **"Requisitar ao Compras" desabilitado (P3)**;
  métricas, avisos (Núcleo fora com o motivo, itens sem spec, peças que não calcularam com o
  motivo, itens sem pedido, blocos), tabelas Tecido · Perfis/tubos · Componentes (filtro) · Pedidos
  (link para a Ficha). Manual atualizado.
- Provado na réplica (Núcleo real :3070): e2e API `scratchpad/e2e-pcp-p1.mjs` (não versionado;
  prova feita na réplica da sessão) 20 (422s, 0002 com
  AM 3059 BEGE, pedidos nas linhas, sem dinheiro, horizonte de 540 peças em blocos, peça bipada no
  Corte sai do "não cortou", filtro `ate`, CSV) · Playwright `pw-pcp-p1.js` (não versionado) 16. Deploy
  `deploy/aplicar-planejamento-p1.sh` (sem migration; Núcleo v14.88 ANTES).
  ⚠ Na réplica 536 das 540 peças do seed não calculam ("Informe largura e altura") — itens antigos
  sem spec/medida; em produção, itens liberados depois do P0 chegam completos.

## Estado (06/11/2026) — EM PRODUÇÃO desde 10/11/2026 (commit 44bde24, `aplicar-planejamento-p3.sh`, que cobre P0–P2): **P2 do PLANEJAMENTO — aba "Planejamento de carga"**
## (espec `docs/ESPEC-PLANEJAMENTO-PRODUCAO.md` §3.2 f; sem dependência de versão do Núcleo)
- **`server/src/carga.js`**: `sequenciar({inicio, semanas, cfg, setores, pecas})` é PURO (teste
  `server/test/carga.test.mjs`, 15 casos, sem banco): peças ABERTAS ordenadas por **prioridade**
  (2 urgente › 1 alta › 0 normal) › especial › `data_cliente` › `chegada_pcp` › id, alocadas setor a
  setor (ordem do roteiro) no 1º dia útil com capacidade a partir do dia do setor anterior (fila
  contínua); etapa com `fim` em `pcp_peca_etapas` não é programada; devolve por setor os dias
  `{data, total, capacidade, estourado, ocupacao_pct, pecas[]}`, por peça/item `previsao`,
  `data_limite` (= data prometida − `folga_dias`), `atrasa`, `alem_horizonte`, e `alertas`
  (setores estourados, itens que atrasam, sem roteiro, sem data, sem capacidade, roteiro padrão).
  `carregarCarga()` lê a fila (`pcp_pecas.conclusao IS NULL`), o roteiro da ESTRUTURA ou da LINHA
  (`server/src/roteiro.js roteiroDaLinha` — saiu de `routes/pcp.js`, compartilhado com a bipagem);
  **peça sem roteiro cadastrado passa por TODOS os setores ativos em ordem** (`roteiro_padrao`,
  com aviso na tela) — espelha a bipagem, onde roteiro vazio aceita qualquer setor.
- **Cadastro (migrations no boot)**: `pcp_setores.capacidade_dia NUMERIC` (peças/dia útil; NULL =
  sem limite — `GET/PUT /pcp/setores` ecoam/aceitam; `''`/`null` explícito limpa, chave ausente
  preserva, texto = 422), `pcp_itens.prioridade SMALLINT DEFAULT 0` (`PUT /pcp/itens` e
  `PUT /pcp/pedido` aceitam 0/1/2; `GET /itens` ecoa), `pcp_config.carga_cfg`
  `{dias_uteis:[1..5], folga_dias:1, semanas:2}` (seed `ON CONFLICT DO NOTHING`).
- **Rotas** (`routes/pcp.js`): `GET /api/pcp/carga?inicio=&semanas=` (quem vê a fila),
  `GET/PUT /api/pcp/carga/cfg` (PUT admin + CSRF), `POST /api/pcp/carga/previsoes` (grava a
  previsão em `pcp_itens.prev_producao` dos itens abertos; `requirePerm('fila','editar')`;
  idempotente — só regrava quando muda). Aba `carga` em `ABAS` (admin.js) e `ABAS_PERM` (app.js).
- **Tela** (`pcp/public/assets/js/carga.js` + `sec-carga` no index + CSS `.carga-*`): toolbar
  (início, semanas 1–8, Recalcular, Gravar previsões, ⚙ Calendário), 4 métricas, avisos (roteiro
  padrão, setor sem capacidade), um card por setor com **capacidade editável inline** (admin) e a
  grade de dias (verde/âmbar ≥ 80 %/vermelho estourado; clique lista as peças do dia), tabela
  "Itens que vão atrasar". Prioridade: select no modal "Ver" (`#ed-prioridade`), em massa no
  Editar Pedido (`#ped-prioridade`, "(manter atual)"), badge ⚡/▲ na fila e `priorityOrder`
  (prioridade vence a especial). Capacidade também em Setores (coluna + editar). Manual atualizado.
- Provado na réplica: unitário 15 (`server/test/carga.test.mjs`, versionado) · e2e API
  `scratchpad/e2e-pcp-p2.mjs` 25 · Playwright `pw-pcp-p2.js` 21 (os dois NÃO versionados; prova
  feita na réplica da sessão) (aba, grade 12/dia, clique no dia, capacidade inline → 20, modal/editor/fila com
  prioridade, Setores). Deploy `deploy/aplicar-planejamento-p2.sh` (sem migration manual; roda o
  teste do sequenciador; cobre o P0 se pendente). ⚠ Depois do deploy é CADASTRO: capacidade por setor
  e roteiros nas estruturas (na réplica as 34 estruturas estão com roteiro `[]`).

## Estado (06/11/2026) — EM PRODUÇÃO desde 10/11/2026 (commit 44bde24, `aplicar-planejamento-p3.sh`, que cobre P0–P2): **P0 do PLANEJAMENTO DE PRODUÇÃO**
## (espec `docs/ESPEC-PLANEJAMENTO-PRODUCAO.md`; decisões do cliente 05/11; ordem P0 → P2 → P1 → P3)
- **`pcp_itens.spec_nucleo`** (JSONB, migration no boot): a peça COMO FOI VENDIDA
  (`server/src/nucleo-spec.js specDoItemComercial`), gravada na liberação; `GET /pcp/pedido`
  e `/itens` ecoam `spec_nucleo` + `tem_spec`. **`corpoDaPeca(item, peca)`** (mesmo módulo
  puro) monta o corpo do `/lista-materiais` = espelho de `montarCorpoPrecificar` do Comercial
  (acabamento → box/bandô/guias/abas/revestimento, motorização, cortina/ph50/celular/painel,
  afastamento); medidas da PEÇA (cm→m) vencem a spec; sem L×H vai `area_m2`. ⚠ Desde 25/11/2026
  o produto e o tecido vão COMO A VENDA COTOU, com os códigos gravados de reserva (seção acima).
- **`server/src/lista-materiais.js`**: `montarPayloadPedidos` (1 peça por `pcp_pecas`, ref
  `item:peca`) + `listaMateriaisDosPedidos` (chama o Núcleo via `produtos-client.buscarListaMateriais`,
  `PRODUTOS_LISTA_MATERIAIS_ENABLED=0` desliga; devolve `data` sem dinheiro + `por_item`
  agregado + `itens_sem_spec` com aviso). Rota **`GET /api/pcp/pedido/materiais?pedido=`**
  (`?pedidos=a,b` em lote — base da P1). Ficha de Produção imprime por item + resumo.
- **Estruturas com SKU**: migration no boot preenche `pcp_produtos.produto_sku` nas 34
  estruturas pelo de-para (`DE_PARA_SKU` em `db.js`) SÓ onde está NULL (edição no editor
  de Estrutura preservada). Rolô Soft/Premium são N:1 de propósito; romana/painel/PH25/PH50
  1:1 → o casamento por SKU da liberação passa a acontecer.
- **Linhas SEM estrutura local** (`nucleo-spec.js LINHAS_SEM_ESTRUTURA_LOCAL`: cortina, fixa,
  celular, vertical, toldo): a peça não fica "estrutura pendente" (badge **"pelo Núcleo"** na
  fila, na prévia da aba Comercial e na Ficha) e a **bipagem** usa o roteiro por LINHA de
  `pcp_config.roteiro_linhas` (JSON `{linha: [nomes de setor em ordem]}`, semeado com
  `ON CONFLICT DO NOTHING`; sequencial — Corte → Montagem → Embalagem na cortina).
- **Entrada manual removida**: sidebar/topo sem "Novo Pedido" e sem Importar Excel/PDF; seção,
  modais JSON/PDF, a referência ao `pdf.min.js` e o bloco de importação do `app.js` saíram (os
  arquivos `pdf.min.js`/`pdf.worker.min.js`/`xlsx.full.min.js` de `assets/vendor/` foram apagados do
  repo em 16/11/2026 — só o `qrcode.js` fica); `POST /pcp/itens`
  e `/itens/lote` → **410** apontando para o Comercial; `ABAS` sem `novo`. Topo ganhou
  "+ Pedido (Comercial)" (abre a aba Pedidos Comercial).
- **DEFEITO fechado no modal "Ver" da fila**: `salvarEdicao` casava a estrutura pelo NOME
  digitado e, como o nome do item do Comercial nunca é o nome da estrutura, **regravava
  `produto_id = null` a cada edição** (a peça virava "estrutura pendente" e a Ordem de Corte
  sumia). Agora a estrutura é um SELECT (`#ed-estrutura`; vazio = sem estrutura/pelo Núcleo) e
  o modal edita também SKU do Núcleo, coleção, cores, acionamento e ambiente (`PUT /pcp/itens`
  aceita `produto_sku`, `colecao`, `cor_tecido`, `cor_perfil`, `acionamento`, `ambiente`).
- Prévia da aba Comercial deixa de listar ACESSÓRIO (a liberação já o pulava).
- Provado na réplica: E2E (`scratchpad/e2e-pcp-p0.mjs` — não versionado; prova feita na réplica
  da sessão —, mock do Comercial em :3995 + Núcleo
  real :3070 — 30 checagens: prévia, liberação com spec, idempotência, lista de materiais por
  item/cor/sem dinheiro, PUT preserva `produto_id`, 410, roteiro por linha na bipagem, pedido
  antigo sem spec só avisa) + Playwright (17 checagens: navegação, modal, badges, Ficha).
- Deploy: `deploy/aplicar-planejamento-p0.sh` (migrations no boot; **exige o Núcleo v14.88**
  no ar — `aplicar-v14-88-lista-materiais.sh` ANTES; sem ele a Ficha sai sem a lista).
- ⚠ Pendências: reavaliar as regras/estruturas das peças de rolô na produção (com `produto_sku`
  preenchido o casamento por SKU só decide quando a estrutura é única); itens ANTIGOS da fila
  não têm `spec_nucleo` (a lista usa produto/coleção/medidas e avisa).

## Estado (07/08/2026) — EM PRODUÇÃO desde 10/11/2026 (commit `b127d6d` entrou no deploy 44bde24 do P3; conferido no REGISTRO): **desenhos de fabricação/instalação
## do Comercial no PCP** — a liberação grava flags em `pcp_pedido_info` (`desenho_fabricacao`/
## `desenho_instalacao`), o arquivo é servido por PROXY (`/api/comercial/pedidos/:id/desenhos[...]`,
## CSP imgSrc 'self'); badge 📐 na fila/aba Comercial e seção "DESENHO DE FABRICAÇÃO" na
## Ficha de Produção (imagem inline imprimível; PDF vira link). Validado local com mock. Antes:

## Estado (20/07/2026) — EM PRODUÇÃO desde 21/07/2026 (commit `06f5dbe`, linha de 2026-07-21 no REGISTRO): F3 BOM+custo na OC; **seleção de
## estrutura por SKU canônico** (item do pedido chega com `produtoSku` do Núcleo v2.29:
## regra > sku (quando 1 única estrutura tem o SKU) > nome > pendente; badge "sku" na
## prévia) e campo "SKU do Núcleo" no editor de Estrutura (CRUD expõe `produto_sku`).
## Validado local ponta a ponta (mock Comercial + banco real). Antes disso:

## Estado (17/07/2026) — tudo EM PRODUÇÃO até `5b1c80e`
- OC alinhada às planilhas de planejamento de corte (medidas de barra por corte,
  `bin/preencher-barras.js`); comando (bastão) por peça em `medidas.comando`.
- Seleção automática de estrutura (regras F3 + categorias por coleção + fallback nome)
  com conferência ANTES de liberar; "Aplicar/Reavaliar" na fila existente.
- Ficha de Produção completa; etiquetas com acabamento/lado/cor_componentes/janela/atributos.
- Fixes da revisão federada: outbox do ciclo, idempotência da liberação, audit VARCHAR.
- **Em validação com o cliente:** reconhecimento da estrutura usando os 2 pedidos de
  teste que já estão no PCP (regras reais ainda não cadastradas).
- **Pendente fora deste repo:** deploy da Agenda (prazo obrigatório `f8bed67` + chaves
  por módulo/lente 5 `b9ba2fb`) e do agendador de reconciliação do Compras (`068b708`).

## ⚠️ Norma de revisão da federação (14/07/2026)

Toda revisão de código, PR ou análise de impacto — neste e nos demais repos — segue as
**5 lentes** e o formato de saída de **`compras/docs/DIRETRIZES-REVISAO-ERP.md`**:
1) contrato entre módulos (consumidores/compatibilidade), 2) resiliência e idempotência
(retry, saga, sem duplicar NF/lançamento), 3) bounded contexts (sem cross-database, sem
vazamento de domínio), 4) concorrência e N+1, 5) segurança service-to-service (X-Service-Key).

## 🎨 Identidade visual

Marca, cores, tipografia e logos: ver **`docs/IDENTIDADE-VISUAL.md`** (guia replicado em todos os repos da federação; §8 = onde os assets vivem NESTE repo). Fonte de verdade: `logistica/docs/identidade-visual/` (BRAND-GUIDE.pdf).
