# CHANGELOG — Fábrica / PCP + Qualidade

Histórico legível por **data** (o repo não versiona por número). Reconstruído em 16/11/2026 a
partir do `git log` e das seções "Estado" do `CLAUDE.md`; entradas mais novas no topo.
**"Muda preço?"**: nunca — o PCP não calcula preço (preço é do Comercial + Núcleo). Migrations
deste módulo rodam **no boot** (`server/src/db.js`), por isso "migration: no boot" quer dizer
"só reiniciar o serviço". "Deploy" = script em `deploy/`; produção = linha em
`deploy/REGISTRO-DEPLOYS.md`.

## 15/12/2026 — 2026.12.15b — pendente de deploy (`aplicar-proximo-corte-e-previsao.sh`, cumulativo sobre a 15a): A VISÃO GERAL DO LOTE — O PRÓXIMO CORTE PARA CASAR AS PEÇAS, A PREVISÃO RODADA A RODADA E O LAYOUT + 2ª PARTE: O QUE FALTA E A BAIXA DA EMBALAGEM À MÃO
- **Pedido do cliente** (Visão geral do lote do PED-2026/0025): *"me indique os próximos tecidos que eu deveria cortar e os próximos
  perfis para casar mais as peças. fora esse problema no layout, tipo como ficaria as previsões de conclusão conforme as rodadas são
  concluídas"*.
- **O layout:** depois do "Sincronismo por parte", as notas e a tabela das "Rodadas do corte" caíam na coluna estreita do rótulo.
  Causa: o painel "Já cortado — dar baixa no corte" (11/12) abria a coluna do conteúdo e não a fechava; tudo o que vinha depois dele
  entrava na grade do painel — e no papel sumia (o painel só aparece na tela). Agora cada seção ocupa a largura toda e sai na impressão.
- **Próximo corte — para casar as peças** (no topo da Visão geral): quantas peças estão **casadas** (tecido e perfis cortados — a
  regra da montagem liberada), por parte e no total, quem está à frente (tecido ou perfis) e quantas esperam o par; em duas colunas,
  o **AGORA** do Corte do tecido (o rolo: código, largura, a comprar, faixas, peças) e do Corte dos perfis (as barras do rolo, perfil a
  perfil) — o primeiro item que falta **na ordem do papel**, mais os 3 seguintes —, cada um com "casa N" (as peças que ficam prontas
  para montar quando ele é cortado); e o "esperando o par" com o lugar do outro lado.
- **Previsão de conclusão — rodada a rodada:** por rodada (só o que falta) e as partes que ela libera, as datas previstas do tecido,
  dos perfis, da montagem e dos setores seguintes, da parte pronta e a entrega prometida ("no prazo" ou "ATRASA N dias úteis"); o que
  já foi feito mostra a data real. Em dias úteis, a partir de hoje; ritmo de cada setor = a capacidade cadastrada (PCP → Planejamento
  de carga) ou a mediana da bipagem dos últimos 10 dias úteis (a baixa do "Já cortado" não conta); sem os dois, "sem ritmo".
- **API (aditivo):** `proximo_corte` e `previsao` no fim do `GET /api/pcp/pedido/producao` — ao vivo, fora do retrato do plano
  ("Conferir com o plano de agora" não muda); o resto é byte a byte o da 15a.
- Sem migration; não muda preço, consumo, plano emitido, barras nem etiquetas; não precisa reemitir. `npm test` 384 (`proximo-corte`
  9, `previsao` 8, `visao-geral-layout` 2 — todos falham na 15a).
- **2ª parte (mesma versão, mesmo script)** — pedido do cliente: *"e as contagens do que falta de cada um"* e *"a baixa da embalagem
  eu preciso fazer manual devido ainda não ter um computador na embalagem"* (*"pode ser por peça também"*).
  - **O que falta:** por parte (coluna "O que falta" do Sincronismo por parte), por rodada ("faltam N" na previsão) e no pedido —
    cortar o tecido, cortar os perfis, montar, fechar, embalar —, só nas etapas por onde as peças passam; sai também no papel. É a
    mesma conta da previsão, agora peça a peça (o caminho de cada peça até a Embalagem); embalar = a baixa da peça (a coluna
    Embaladas).
  - **Dar baixa da embalagem (à mão):** na Visão geral, o botão de cada parte abre a lista das peças ainda não embaladas, todas
    marcadas — desmarque as que não foram embaladas —; o campo "Baixa da embalagem por etiqueta" aceita etiquetas digitadas ou
    bipadas (Enter). Antes de gravar, o resumo: quantas peças, as etapas fechadas junto (Montagem, Fechamento…) por setor e as
    puladas (já embalada, de outro pedido, etiqueta desconhecida, repetida). Grava como a bipagem: início e fim de cada etapa que
    faltava, com o nome de quem deu a baixa e a hora, marcadas à mão; a peça recebe a baixa; a saída de materiais no Compras e o
    ciclo do pedido no Comercial (EMBALADO com o pedido inteiro embalado) como na bipagem. Repetir não muda nada. "Desfazer esta
    baixa" volta exatamente o que ela gravou — nunca a bipagem nem o "Já cortado" — e avisa o que fica (o Compras e o Comercial).
  - **Roteiro de produção (aviso):** a Estrutura com o roteiro que a bipagem não consegue seguir até a Embalagem (dependência
    circular entre Corte Perfil e Corte Tecido RL, setor que não existe, sem a Embalagem) aparece na Visão geral do pedido, com o que
    fazer em PCP → Estrutura do Produto → Roteiro; a conferência do deploy lista todas (`server/bin/conferir-roteiros.js`). Nenhum
    cadastro muda sozinho.
  - **API (aditivo):** `falta`, `roteiro_producao` e `baixas_embalagem` no fim do `GET /api/pcp/pedido/producao` (o resto byte a
    byte o de antes); rotas novas `POST /api/pcp/pedido/producao/baixa-embalagem` (`simular: true` = só o resumo), `GET …?pedido=` e
    `POST …/:id/desfazer`. Os efeitos da bipagem saíram da rota para `bipagem-efeitos.js` (a bipagem segue igual).
  - Migration no boot: a tabela `pcp_baixas_manuais`. Não muda preço, consumo, plano emitido nem etiquetas. `npm test` 395
    (`caminho-producao` 5, `baixa-embalagem` 5, `previsao` 9).

## 15/12/2026 — 2026.12.15a — em produção desde 15/12/2026 14:26 (`aplicar-rodadas-so-o-que-falta.sh`, commit cb62c83): AS RODADAS SÓ DO QUE FALTA CORTAR + CADA RODADA FECHA AS SUAS BARRAS
- **Relato do cliente** (Corte dos perfis do PED-2026/0025): *"a sequência do corte está embaralhada em algumas rodadas e a rodada 4
  não está aparecendo"* · *"o que já foi cortado não deve entrar nas rodadas"*.
- **Causa:** (a) no "Replanejar só os perfis" a rodada que o papel do tecido numerava continuava na lista mesmo sem nada a cortar — o
  documento contava o número dela e não a imprimia (pulava de 3 para 5, por exemplo) e as etiquetas contavam outro total; (b) com os
  perfis casados com o tecido, as barras de todas as rodadas eram encaixadas numa sequência só: a última barra de uma rodada levava
  peças da rodada seguinte (e os "rolos à frente" puxavam peças de outra rodada) — a mesma peça saía em rodadas diferentes conforme o
  perfil; e, com "mostrar tudo", as barras já cortadas apareciam no meio das novas.
- **Agora:** as rodadas contam só o que FALTA cortar (tecido e perfis) — a rodada sem nada a cortar sai e as outras são numeradas 1,
  2, 3… sem buraco, o MESMO número no Corte do tecido, no Corte dos perfis, na Separação, na Visão geral, na Montagem e nas etiquetas;
  a parte com o corte todo feito não ocupa rodada ("Já cortada"); o já cortado sai do papel com "imprimir só o que falta" e, sem a
  caixa, vai num bloco JÁ CORTADO no fim do documento. Nos perfis casados, cada rodada fecha as suas barras: a peça tem todos os
  perfis na rodada do tecido dela, na ordem do corte do tecido com a cabeça da peça; as barras já cortadas ficam à parte, com o nº
  do papel, e as novas crescem na ordem impressa.
- **Conferência:** "Conferir com o plano de agora" diz "A NUMERAÇÃO DAS RODADAS mudou — agora N rodada(s), o papel tem M (PARTE x:
  rodada a → rodada b; …)"; o "só os perfis" avisa para reimprimir o Corte do tecido junto.
- **API (aditivo):** `rodadas[].numero` (null = nada a cortar); `partes[].cortada_na_rodada` null = já cortada; `partes[].corte` só
  com o que falta; etiquetas com o nº do papel e o já cortado no fim.
- **Custo:** fechar as barras por rodada custa poucas barras (PED-2026/0025, só os perfis: +4 a +7 a cortar, conforme a ordem dos
  Parâmetros); o que sobra volta ao estoque como sobra; o retalho não sobe. Não muda preço, consumo de tecido nem o tecido emitido.
- **Depois do deploy:** o plano já emitido não muda sozinho — Lote de produção → "Conferir com o plano de agora" → "Replanejar só os
  perfis" → Reemitir → reimprimir o Corte do tecido e o Corte dos perfis ("só o que falta").
- **Testes:** `npm test` 365 (`test/rodadas-so-o-que-falta.test.mjs`, 8 casos — 7 falham na 14d). Sem migration.

## 14/12/2026 — 2026.12.14d — em produção desde 14/12/2026 21:20 (`aplicar-ficha-de-instalacao-cliente.sh`, commit a210b79): O CLIENTE E O ENDEREÇO DA INSTALAÇÃO NA FICHA
- **Pedido do cliente:** *"esqueci de pedir uma coisa, na instalação, precisa ter os dados completos do cliente, endereço de
  instalação e etc"*.
- **Lote de produção → 4 · Entrega e instalação:** logo depois do cabeçalho, na 1ª folha (também ao imprimir uma parte só), o quadro
  **CLIENTE E ENDEREÇO DA INSTALAÇÃO** — nome e nome fantasia, CPF/CNPJ, telefone e alternativo, e-mail, o contato no local (nome,
  cargo, celular, e-mail), o endereço da instalação (o "outro endereço de entrega" informado no pedido ou, sem ele, o do cadastro do
  cliente — a mesma regra do PDF do pedido do Comercial; o quadro diz de onde veio), o empreendimento e a unidade com o endereço
  dele, o consultor, a entrega prometida e as observações do pedido. Campo vazio não sai.
- Os dados são lidos do Comercial **na hora** (`GET /pedidos/:id`, X-Service-Key; timeout 3 s, cache de 60 s por pedido) — nada é
  gravado na Fábrica. Sem o Comercial (fora do ar, sem a chave, pedido manual/legado): o nome guardado e a linha "Dados completos
  do cliente indisponíveis agora — confira o endereço no pedido antes de sair".
- API (aditivo): `cliente_instalacao` no `GET /api/pcp/pedido/producao` (fora do retrato do plano; o resto da resposta é o da 14c).
  Sem migration; não muda preço; Comercial sem deploy. `npm test` 357.

## 14/12/2026 — 2026.12.14c — em produção desde 14/12/2026 20:47 (`aplicar-ficha-de-instalacao.sh`, commit a0ca811): FICHA DE INSTALAÇÃO PARA IMPRIMIR
- **Pedido do cliente:** *"Preciso corrigir o documento que é gerado para a instalação pois só está as informações básicas das
  peças lá e preciso das informações completas de cada produto"* (08/12) e *"agora da ficha de instalação preciso finalizar o layout
  para imprimir o quanto antes"* (14/12).
- **Lote de produção → 4 · Entrega e instalação:** acima de cada grupo de peças, a linha com tudo o que a venda preencheu — tecido,
  acionamento, as opções do Motor com o nome (motor, controle, trilho plus, tubo equiparado, afastamento, bandô, cortina, PH 50mm,
  Celular, painel), acabamento, cor do perfil, os campos do formulário do Comercial (janela, lado e altura do comando,
  enrolamento, local e tipo do local de instalação, cor dos componentes…), as medidas do PCP e a observação da peça numa linha
  própria. Sem ruído: campo vazio ou zero não sai ("Afastamento: 0"), Sim/Não, nenhum código ou "true" cru; cada "rótulo: valor"
  inteiro numa linha; o cômodo nunca dividido entre duas folhas.
- API (aditivo): `pecas[].especificacao` no `GET /api/pcp/pedido/producao`, calculada na hora (vale para o plano já emitido, sem
  reemitir; não entra no retrato — "Conferir com o plano de agora" não muda). Sem migration; não muda preço. Cumulativo sobre a
  2026.12.14b. `npm test` 342.

## 14/12/2026 — 2026.12.14b — em produção desde 14/12/2026 20:25 (`aplicar-etiquetas-so-o-que-falta.sh`, commit 7878c82): ETIQUETAS SÓ DAS PEÇAS QUE AINDA NÃO FORAM BAIXADAS
- **Pedido do cliente:** *"na impressão das etiquetas, imprimir somente as que não foram baixadas na produção dos planos de corte"*.
- **Aba Etiquetas → "Imprimir só uma parte" → caixa "só as peças que ainda não foram baixadas neste setor"** (desmarcada = tudo como
  antes): em cada setor fica de fora a peça que já tem a etapa concluída nele — a baixa do corte do lote ("Já cortado") ou a bipagem
  do fim. Combina com parte, ambiente, rolo, rodada, item, busca e "só as que ainda não têm etiqueta"; a numeração é a da impressão
  completa e imprimir a seleção não emite plano. Cada setor diz quantas peças já foram baixadas nele; a lista das peças ganhou a
  coluna "Baixa neste setor". PED-2026/0025 (estado real): Corte Perfil 194 de 350, Corte Tecido RL 323 de 350.
- API (aditivo): `selecao.nao_baixadas` no `POST /api/pcp/etiquetas/imprimir` (resposta `selecao.ja_baixadas`) e `baixada` em cada
  etiqueta de `GET /api/pcp/etiquetas/dados`. Sem migration; não muda preço. Cumulativo sobre a 2026.12.14a. `npm test` 324.

## 14/12/2026 — 2026.12.14a — em produção desde 14/12/2026 17:03 (`aplicar-corte-na-ordem-do-tecido.sh`, commit 104d53d): O CORTE NA ORDEM DO TECIDO + IMPRIMIR SÓ O QUE FALTA
- **Pedido do cliente**, com o PED-2026/0025 já em corte: *"gerar o plano para impressão somente do que falta e, em vez de rodadas,
  sair na sequência de corte dos rolos, lembrando do corte das cabeças das peças (...) para descer para a produção e conseguir
  casar as peças"*.
- **Imprimir só o que falta:** o Corte do tecido e o Corte dos perfis não imprimem mais o que já foi cortado (os rolos, as faixas
  e as barras com baixa); uma nota no alto diz o que ficou de fora e, na tela, a caixa "imprimir só o que falta" mostra tudo.
- **Perfis na ordem exata do tecido:** Planejado × consumido → Parâmetros → "A ordem das peças nos perfis casados" = "Na ordem
  EXATA do Corte do tecido — rolo, faixa, peça": em todos os perfis as peças saem na ordem em que saem dos rolos (a cabeça de cada
  peça — bandô, trilho plus ou tubo — e os demais perfis dela juntos), sem adiantar peça de outro rolo; com a sequência do corte
  "Pedido inteiro", sem rodadas. Custa poucas barras (PED-2026/0025: 185 a cortar contra 181). O padrão ("Por rolo") é o de antes.
- **Vão juntos:** a sobra mínima e a perda tolerável por perfil (abaixo) e o replanejar depois do já cortado — o tecido já cortado
  que saiu do rolo não é reservado de novo, a baixa do corte grava só as mudanças (com a versão do plano), "marcou errado" pode ser
  liberado, as barras já cortadas ficam com o número do papel e o material de agora, e o "Replanejar só os perfis" mantém o tecido
  emitido. Tabela nova no boot (`pcp_tecido_descontado`); não muda preço. `npm test` 318.

## 12/12/2026 — SOBRA MÍNIMA E PERDA TOLERÁVEL POR PERFIL (a "2026.12.12c" — vai no deploy da 2026.12.14a)
- **Decisão do cliente:** *"sim quero um limite de sobra por perfil, preciso dessa lista dos perfis nos parâmetros para definir a
  sobra mínima de cada um além da porcentagem de perda tolerável."* Planejado × consumido → **Parâmetros** → cartão **"Perfis —
  sobra mínima e perda tolerável"**: a lista dos perfis (os materiais de barra das Estruturas e dos planos emitidos), com a barra
  e a perda no último plano emitido; cada um com a sua **sobra mínima** (vazio = a geral) e a **perda tolerável** (vazio = sem
  teto). Grava só as linhas mexidas.
- **A perda tolerável é o TETO** da perda do perfil — a ponta da barra, a serra e os retalhos (o que não volta ao estoque), em %
  do comprimento das barras dele (a mesma conta do papel). Acima do teto, aquele perfil sai no **encaixe de menor perda**: deixa a
  ordem dos rolos do tecido, a ordem para a serra ou a sequência dos outros perfis (o perfil-guia acima do teto refaz a sequência
  a partir do encaixe de menor perda dele). Se nem o encaixe de menor perda cabe no teto, fica ele e o documento avisa. As barras
  já cortadas não mudam. A sobra mínima do perfil vale no lugar da geral (o que volta ao estoque, o retalho, o custo real).
- **Documentos:** o Corte dos perfis diz a perda de cada perfil (coluna Perda, com o teto), o quadro PERDA TOLERÁVEL e o perfil que
  saiu da arrumação e por quê (também na Montagem, quando ele deixou a ordem dos rolos ou a sequência); a Visão geral tem a tabela
  "Perfis do pedido — sobra mínima e perda"; "Conferir com o plano de agora" diz "Os limites do perfil X mudaram" quando isso muda
  o plano daquele perfil.
- Sem limite nenhum cadastrado (como nasce), o plano sai byte a byte o da 12b. Sem migration; não muda preço, tecido nem o plano
  emitido (conferir e reemitir).
- **Revisão adversarial (14/12) — corrigido na mesma entrega:** o "encaixe de menor perda" passa a ser medido no mesmo % do teto
  (era em metros: o perfil saía da ordem dos rolos e ficava com a perda MAIOR) e o perfil só sai da arrumação quando ele perde
  menos; o teto aceita até 2 casas e sai no papel como foi digitado ("2,55%", não "2,6% — acima do teto de 2,6%"); na Visão geral,
  com barras já cortadas, a perda das barras a cortar aparece ao lado do teto (antes "1,8% · teto 1,7% · dentro do teto"); "Conferir
  com o plano de agora" diz "A sobra mínima geral dos perfis mudou" em vez de atribuir a mudança ao perfil; nos Parâmetros, salvar
  um cartão não descarta mais o que estava digitado nos outros (volta marcado, "ainda não salvo"); a ordem para a serra diz quem
  saiu dela também quando reordenada ("não vale neste plano" quando nenhum perfil ficou nela) e, pela medida, avisa a Montagem.
  Testes que passavam sem provar foram refeitos (margens no pedido sintético; a perda comparada com a conta da própria página).
  `npm test` 298 (`test/perfis-limites.test.mjs`, 22 casos).

## 12/12/2026 (revisão) — os perfis casados: a rodada do tecido já cortado, as barras cortadas no "pedido inteiro" e a ordem das partes (em produção desde 12/12/2026 18:59, `aplicar-perfis-casados-revisao.sh`, versão 2026.12.12b)
- **Revisão adversarial da 12a** (baterias com o ciclo do cliente e e2e no banco). No modo por partes (o do PED-2026/0025) a
  sequência e as barras cortadas estavam certas. Corrigido: (a) com **todos os rolos de uma rodada cortados**, as barras das peças
  desses rolos saíam com a rodada seguinte (o FIM DA RODADA não liberava a parte delas) — e o plano emitido assim é replanejado
  sem mudar o número das barras já cortadas; (b) na sequência **"pedido inteiro"**, replanejar com barras já cortadas mudava o
  número delas e desfazia a mesma sequência entre os perfis (vinha do "Já cortado" de 11/12) — agora as cortadas ficam no começo,
  com o mesmo número; (c) **"Replanejar só os perfis"** com a ordem das partes mudada depois da emissão é recusado (o Corte do
  tecido impresso segue a ordem de lá).
- Sem migration; não muda preço nem o tecido emitido.

## 12/12/2026 — os PERFIS CASADOS COM O TECIDO, a baixa por ROLO e por BARRA e o REPLANEJAR SÓ OS PERFIS (em produção desde 12/12/2026 12:01, `aplicar-perfis-casados.sh`, leva a baixa do corte de 11/12)
- **Pedido do cliente (PED-2026/0025):** *"falta de «casamento» entre o corte de tecidos e o corte dos perfis — se os perfis não
  estiverem cortados a montagem não consegue montar a peça cortada pelo tecido"*. O Corte dos perfis passa a seguir a **ordem do
  corte do tecido, rolo a rolo** (divisória "peças do rolo N · R-00xx" em cada perfil): cortadas as barras de um rolo, as peças dele
  têm todos os perfis. As peças com o tecido já cortado vêm primeiro; a sobra de uma barra leva peças de até 3 rolos à frente.
  Custa ~2% de barras (o documento diz quantas). Parâmetros: "PERFIS CASADOS COM O TECIDO" (ligado) e os rolos à frente.
- **Já cortado:** baixa por **rolo** (tecido) e por **barra** de cada perfil ("1 a 14, 16").
- **Replanejar só os perfis:** refaz o corte dos perfis com o **corte do tecido emitido como está** (o papel da bancada continua
  valendo); as barras já cortadas ficam. Recusa quando o pedido mudou depois da emissão.
- Sem migration; não muda preço nem o tecido emitido.

## 11/12/2026 (2ª entrega) — já cortado: a BAIXA DO CORTE no tecido e nos perfis (pendente de deploy, `aplicar-baixa-do-corte.sh`)
- **Pedido do cliente:** *"tem corte de tecido e tem corte de perfil, preciso fazer isso em cada um, pois são setores diferentes;
  na montagem fica aparecendo «aguarda o corte» — como vou dar baixa no corte?"*. Visão geral → **"Já cortado — dar baixa no
  corte"**: dois blocos (**1 Corte do tecido**, **2 Corte dos perfis**), cada um com as rodadas (peças com baixa / peças da
  rodada) e o campo das peças. **Gravar** registra a etapa (início e fim) no setor de corte de cada peça, como a bipagem — sem a
  dependência do roteiro — e a Montagem da parte passa a "Corte concluído" quando o tecido e os perfis dela têm baixa.
  Desmarcar desfaz só a baixa feita ali (a bipada fica; peça que já seguiu adiante não volta).
- **Replanejar:** o tecido com baixa trava só as faixas e os perfis só as barras; peça com o corte registrado no setor (bipagem
  ou baixa) também trava na reemissão.
- **Achado no cadastro de produção (04/12):** o roteiro das Estruturas de rolô/romana/painel tem «Corte Perfil depende de Corte
  Tecido RL» e o inverso — a bipagem dos dois cortes é sempre recusada — e não tem Montagem/Fechamento/Embalagem. O deploy lista.
- Banco (boot): `pcp_pedido_info.corte_feito`, `pcp_peca_etapas.inicio_manual/fim_manual`. Não muda preço nem plano emitido.

## 11/12/2026 — já cortado (replanejar só o que falta), a sequência pelo perfil de cima e a trava do corte começado (em produção desde 11/12/2026, `aplicar-perfis-sem-retalho.sh`)
- **Ordem para a serra:** em cada rodada as peças saem em ordem de medida e todos os perfis cortam nessa ordem — medidas iguais
  seguidas (o batente muda menos). Vale até 10% de barras a mais (Parâmetros); acima, as mesmas barras reordenadas para a serra.
  O Corte dos perfis diz as trocas de medida e o custo em barras.
- **Já cortado:** Visão geral → "Já cortado": marque as rodadas e/ou as peças que já foram cortadas; na reemissão, as barras de perfil e
  as faixas de tecido delas ficam como foram cortadas ("JÁ CORTADA" no papel) e o plano refaz só o resto (o tecido do que falta nos
  rolos com o que sobrou). Coluna `pcp_pedido_info.cortado` (boot). Rota `GET|PUT /api/pcp/pedido/producao/cortado`.
- **Sequência dos perfis:** "Bandô Vision, Trilho Plus, Tubo" — o perfil de cima de cada peça dá a ordem; sem nenhum dos dois, o tubo.
- **Trava do corte começado:** reemitir com o corte do tecido começado e o plano dos rolos mudando = 409 (o administrador força).
- Muda preço? não.

## 11/12/2026 — corte dos perfis: sobra mínima, o plano evita retalho (pendente de deploy, `aplicar-perfis-sem-retalho.sh`)
- Relato do cliente: *"uma sobra mínima do perfil, tivemos muita perda"*. Sem barra a mais, o plano arruma os cortes para que cada
  sobra seja quase zero ou de pelo menos a sobra mínima de perfil (Parâmetros, padrão 50 cm); também nos perfis que seguem a sequência
  (a ordem das peças não muda). Quadro "SOBRA MÍNIMA" no Corte dos perfis; parâmetro `perfis_evita_retalho` (padrão ligado).
- Muda preço? não. Migration: não. Plano já emitido não muda sozinho.

## 10/12/2026 — corte do tecido: os rolos do estoque escolhidos à mão para qualquer peça (em produção desde 10/12/2026 21:28, `aplicar-divisao-livre.sh`)
- Pedido do cliente: *"preciso ter a autonomia de fazer o encaixe dos cortes dentro dos rolos livremente (...) os rolos que não são
  iguais geram um alerta mas não impede a seleção manual (...) hoje só habilita em um ambiente, preciso que seja em todos"* (ex.:
  gastar um rolo de 2 m parado no estoque desde o começo do ano).
- Corte do tecido → quadro **ROLOS DO ESTOQUE** → "Escolher à mão o rolo das peças — tecido": todas as peças do tecido (onde o plano
  as põe hoje), todos os rolos do estoque desse tecido (qualquer largura) e a coluna **Automático**; marcar/arrastar peças (ou o
  cômodo inteiro de um rolo); grava só as peças mexidas. O quadro "Cômodos maiores que um rolo" abre o mesmo editor só com o cômodo.
- Rolos não iguais, de outra largura, peça mais larga que o rolo e rolo sem espaço = **aviso**, nunca bloqueio:
  `conferirDivisaoDoPedido` devolve `{ avisos }` (era 422) e `gravarDivisao` não exige mais o mesmo grupo nem a mesma largura;
  segue o 409 da peça num rolo de outro tecido. Muda preço? não. Migration: não. Núcleo: sem deploy (v14.106 já aceita).
- `server.js VERSAO = '2026.12.10a'`; `producao-divisao.js` e `manual.js` em `?v=20261210a`; `npm test` = 246.

## 09/12/2026 (5ª entrega) — corte dos perfis: a quebra de página entre um perfil e outro + resumo por rodada e por perfil (pendente de deploy, `aplicar-perfis-resumo-rodada.sh`)
- Pedido do cliente: *"a quebra de página do layout das rodadas do corte de perfil dentro do lote de produção, preciso que esteja
  entre um perfil e outro, fora que seria melhor ter um resumo por rodada e por perfil para as contabilizações de barras, metros e
  etc."* Só a página do lote (`producao.js`/`producao.html`): cada perfil é um bloco que não se divide na folha (a folha vira entre
  os perfis); embaixo de cada perfil, as contas dele na rodada; no início de cada rodada, o resumo da rodada por perfil; no resumo do
  documento, o resumo por rodada e as barras de cada perfil em cada rodada. Não muda plano, barras, etiquetas nem consumo; nada a
  reemitir (basta reimprimir). Sem migration. Versão `2026.12.09e`; `npm test` 246.
- Revisão de 10/12/2026, antes do deploy (mesma versão): os totais de metros e de sobra saem todos das barras (o KPI, o Resumo por
  perfil, o Resumo por rodada, as barras de cada perfil em cada rodada e o resumo de cada rodada dão o mesmo número — antes
  divergiam em 0,01–0,02 m, e a Sobra do rodapé do Resumo por perfil era "barra − cortado", que com ponta e serra não batia com as
  linhas); a emenda cujo resto cai em outra rodada aparece como "+ N parte(s) de emenda" (o corte conta na rodada da emenda 1); a
  tabela das barras em cada rodada sai em quadros de até 8 rodadas (com 12 ou mais ela passava da largura do A4 e o Chrome
  reduzia o documento inteiro); o FIM DA RODADA não abre uma folha sozinho; e o cabeçalho e o resumo da rodada vão na folha do 1º
  perfil quando ele é maior que uma folha ou quando os três cabem numa folha — no meio-termo a folha vira antes do perfil (nunca no
  meio de um perfil que cabe numa folha).

## 09/12/2026 (4ª entrega) — corte dos perfis: os cortes da MESMA PEÇA na MESMA SEQUÊNCIA em todos os perfis (em produção desde 09/12/2026 16:17, `aplicar-perfis-mesma-sequencia.sh`)
- Pedido do cliente, com o PED-2026/0025: *"nas rodadas não está casando os perfis (...) base duo e rolete da base duo da mesma peça
  devem estar na sequência quando forem cortadas, senão não casa no corte de perfil (...) quando cortar o bandô da peça PP89-1, o
  tubo, a base duo e o rolete devem estar na mesma sequência do bandô, pois compõe a mesma peça (...) em resumo, se são cortes do
  mesmo produto devem sair juntos na mesma sequência"*. Até aqui cada perfil tinha o seu melhor encaixe (o maior corte primeiro):
  a ordem das peças no bandô não era a do tubo, da base nem do rolete.
- `producao.js`: o **perfil-guia** fica com o melhor encaixe de sempre; os outros seguem a **ordem das peças** dele, rodada por
  rodada (`encaixarNaSequencia`: a próxima peça vai na barra aberta se couber — e o resto de uma emenda também —; para a ordem fixa
  é o menor número de barras, conferido por programação dinâmica; a rodada fecha a barra; a peça sem corte da guia entra no fim da
  rodada da parte dela). A guia é a escolhida nos Parâmetros (`perfil_guia`) — o **boot grava UMA vez «Bandô Vision»** onde os
  parâmetros ainda não têm a chave (pedido do cliente: "na mesma sequência do bandô"; marca `migracao_perfil_guia_bando`) —; sem
  escolha, ou no pedido sem o perfil escolhido, a **automática = a que custa menos barras a mais** (cada perfil é simulado como
  guia; empate: mais barras, mais cortes, nome — `ordemDosCandidatos`). A guia sai primeiro no Corte dos perfis e nas etiquetas do corte dos perfis. Lote: `perfis[]`
  `guia_da_sequencia` / `segue_sequencia` / `barras_no_melhor_encaixe` e `sequencia_dos_perfis {ligada, guia, origem,
  perfis_que_seguem, barras_a_mais}` (aditivas); a conferência com a lista do Núcleo compara o melhor encaixe.
- **Custa barras:** a ordem fixa não escolhe as peças que fecham a barra — na réplica, PED-2026/1348 sem margens 297 × 288 (+9, a
  guia Bandô Vision é também a automática); com as margens de PRODUÇÃO (5 cm de ponta da barra, 4 mm de serra) 321 × 299 (+22) pelo
  Bandô Vision — a automática seria a «Base Sheer (Duo)», 310 × 299 (+11). O documento diz quantas (quadro "A SEQUÊNCIA") e elas entram na lista de
  compra. Parâmetros → Cortes: "Os cortes da mesma peça na MESMA SEQUÊNCIA em todos os perfis" (ligado por padrão) e "Perfil que
  dá a sequência" (`perfis_mesma_sequencia`, `perfil_guia`; `GET /producao/cfg` → `materiais_de_barra[]`). Desligado = como até
  hoje; o plano emitido no modo compatível (implantação) segue sem a regra. Não muda preço nem o tecido. Versão `2026.12.09d`;
  `npm test` 246.
- Provado na réplica (PED-2026/1348): os 7 perfis que seguem o Bandô Vision com 0 corte fora de ordem; a peça do corte 2 da barra
  1 do bandô é o corte 2 da barra 1 do rolete, do tubo e da base; a guia automática ≤ cada escolha possível (sem margens e com as de
  produção); a migração do boot roda uma vez (a escolha "Automático" feita depois sobrevive ao reboot); documento e Parâmetros no
  navegador (14).
- Revisão adversarial (09/12, antes do deploy — corrigido na mesma entrega): a guia "de mais barras" podia ser a pior escolha (a
  guia lateral do box, cortada pela altura; ou trocar de guia com poucas peças); o resto da emenda abria barra nova mesmo cabendo na
  aberta; a tela dos Parâmetros comparava o perfil-guia com acento; o modo compatível seguia a guia.
- ⚠ Plano já emitido não muda sozinho: Conferir com o plano de agora → Reemitir. Cumulativo sobre as etiquetas por rodada
  (2026.12.09c, em produção desde 09/12/2026 13:56).

## 09/12/2026 (3ª entrega) — etiquetas: filtro por RODADA do corte dos perfis (em produção desde 09/12/2026 13:56, commit b2e2db3, `aplicar-etiquetas-rodada.sh`)
- Pedido do cliente: *"as etiquetas do corte de perfil não têm o filtro de impressão das rodadas do plano de corte dos perfis, que
  nem tem do plano do rolo"*. Aba Etiquetas → "Imprimir só uma parte": o filtro **Rodada do corte dos perfis** ("Rodada 3 de 8 ·
  libera PARTE 3", com quantas peças), ao lado do "Rolo do tecido"; só aparece em pedido cortado por partes. A etiqueta da peça
  entra na rodada da **1ª barra em que ela é cortada** — a mesma posição da impressão completa (a peça cortada em barras de duas
  rodadas sai na primeira; por isso a Rodada 1 do PED-2026/1348 traz 155 peças: barras da rodada 1 levam cortes de outras partes).
- `sequencia-plano.js rodadaDosPerfisDaPeca`; `GET /etiquetas/dados` → `rodada_perfis {chave, n, total, libera, nome}` (aditiva).
  Não muda preço, plano, consumo nem a numeração; imprimir a seleção não emite o plano. Sem migration. Versão `2026.12.09c`;
  `npm test` 243. Provado na réplica (PED-2026/1348: rodadas 1, 2, 3, 4 e 6; imprimir a Rodada 3 = 65 etiquetas na ordem do plano).
- Cumulativo sobre a estrutura da venda (2026.12.09b); depois do `git pull` o `aplicar-estrutura-da-venda.sh` aborta e aponta este.

## 09/12/2026 (2ª entrega) — achar e trocar a Estrutura errada de um item (em produção desde 09/12/2026 13:33, `aplicar-estrutura-da-venda.sh`, commit 70c7003)
- Pergunta do cliente, com o PED-2026/0025 (350 peças, liberado antes das alterações): como achar as peças com a Estrutura
  errada — eram as PP89-1 e PP89-2, sheer, com a Base Quadrada Baixa. O lote contava essas peças ("o PCP escolheu no item uma
  Estrutura que não é a da variante vendida · N peça(s)") sem dizer quais. Agora a Visão geral do lote mostra o quadro "Estrutura
  escolhida no item diferente da que a venda pede": a escolhida, a que a venda pede, os itens e as peças (código da etiqueta,
  parte, cômodo), o link "abrir" e o botão "Usar a da venda" (`PUT /api/pcp/pedido/producao/estrutura-da-venda`; troca só quem
  ainda está com a Estrutura de antes; auditado). A busca da Fila acha o item pelo código da etiqueta ("PP89-1"),
  `index.html?item=89` abre o "Ver" do item e `?codigo=PP89-1` sem código vinculado também acha. Muda preço? Não. Plano emitido
  muda só ao reemitir. Testes 242 (versão 2026.12.09b; cumulativo sobre a 2026.12.09a).

## 09/12/2026 — materiais das estruturas: renomear em massa, nomes parecidos, prévia e histórico; "sai de" no corte dos perfis (em produção desde 09/12/2026 12:51, `aplicar-materiais-estruturas.sh`)
- Pedido do cliente, com o PED-2026/0025 (todo sheer): de onde saiu a "Base Quadrada Baixa" no Corte dos perfis, e a mesma peça
  com nomes parecidos saindo separada na Separação. Apurado: o "Material da barra" escolhido em Materiais das estruturas vale para
  todas as Estruturas com aquele nome de corte. Em Estrutura do Produto → Materiais das estruturas: renomear corte/componente em
  todas as Estruturas (a fórmula que cita o corte segue valendo), sugestões de nomes parecidos (Juntar / Não são a mesma peça),
  prévia de toda mudança com ATENÇÃO quando a barra passa a ser a de outro corte (Confirmar só depois de "Conferi"), histórico com
  Desfazer (tabela `pcp_estrutura_mudancas`, boot); o código do custo real acompanha o nome novo. No lote, o Corte dos perfis e a
  Separação dizem de que corte e de que Estruturas sai cada barra, com o aviso MATERIAL DA BARRA. Conferência
  `conferir-lista-materiais.js --materiais`. Muda preço? Não. Testes 242 (versão 2026.12.09a).
- Etiqueta dos rolos (achados da revisão de 08/12): "Corrigir o cadastro" no Editar (rolo não usado: os metros de hoje e os da
  entrada andam juntos; esgotar não mexe na entrada), aviso de mais metros hoje do que na entrada, o campo da entrada marcado no
  erro, campo Rolo sem avisos errados com a lista carregando, medida do que não coube sem o QR que não carregou. O deploy confere a
  fórmula do sheer pelo tubo de cada Estrutura.
- Revisão adversarial (09/12, antes do deploy — 34 apontamentos confirmados, corrigidos na mesma entrega): juntar vários nomes
  é UMA mudança (prévia em sequência — o conflito do 2º nome aparece na prévia —, gravada tudo ou nada, um registro no histórico,
  desfeita junta); o servidor refaz a prévia sobre o cadastro travado (ATENÇÃO sem "Conferi" = recusado; prévia que mudou no meio
  = "veja a prévia de novo"); nomes parecidos não juntam o que convive numa mesma Estrutura nem opostos (c/ × s/, esquerdo ×
  direito…), "Juntar…" marca só os parecidos com o nome escolhido e entre si, pares "não são a mesma peça" com desfazer; renomear
  leva junto o material da barra de quem saía das barras do nome antigo; desfazer da mais nova para a mais antiga nas mesmas
  Estruturas (a Estrutura desativada também volta); o editor da Estrutura não grava por cima de uma mudança feita depois que ele
  abriu; no lote, o aviso MATERIAL DA BARRA também com material-código e confirmado pelo "Conferi", o "sai de" de cada rodada, o
  consumo apontado acompanha o nome novo na reemissão; rolos: desmarcar "Corrigir o cadastro" devolve o campo, corrigir pede
  confirmação, sobra maior que a entrada pede confirmação, o rolo com mais metros que a entrada é marcado na lista e listado no
  deploy, a busca do campo Rolo só conclui com a lista de Todas desta busca (e o Enter duplo do leitor volta à situação de antes).
  Provado na réplica com o cadastro de produção: API 45, navegador 59, e o cadastro voltou idêntico depois dos desfazer.

## 08/12/2026 — etiqueta dos rolos de tecido (em produção desde 08/12/2026 21:17, `aplicar-etiqueta-rolo.sh`, commit `2df4eb2`; levou o custo real e o sheer)
- Pedido do cliente: "preciso de uma etiqueta para os rolos quando chegar, identificar quem é quem para a produção". Na aba Estoque de
  tecido: a etiqueta do rolo — código (o mesmo do plano de corte) em letra grande, em código de barras e em QR (abre o rolo no PCP),
  iguais, metros de entrada, coleção/cor/largura, lote, faixa e data de entrada. 100 × 24 mm (a etiqueta das peças, já na Argox) ou
  100 × 50 / 100 × 70 / outro; cópias por rolo. Oferecida ao cadastrar os rolos; "🏷 Etiqueta" por rolo e "🏷 Etiquetas dos rolos"
  (selecionados / sem etiqueta / todos); a lista marca "sem etiqueta". Campo "Rolo" para o leitor de código de barras e atalho
  `index.html?rolo=` do QR. Rota `POST /api/pcp/tecido/rolos/etiquetas`; colunas `etiqueta_vezes`/`etiqueta_em` (boot). Muda
  preço? Não. Testes 225 (versão 2026.12.08f).
- Revisão adversarial antes do deploy, corrigida: lista de ids com teto antes do laço (uma lista enorme parava o servidor);
  no máximo 500 rolos por impressão também na tela; janela fechada antes da resposta não diz mais "para a impressora"; o aviso
  do que não coube vale para cada rolo e pega o grupo de iguais cortado, que na etiqueta alta passa a quebrar em 2 linhas; o
  leitor no campo Rolo (a próxima leitura substitui; "não encontrado"; apagar volta a situação); métricas pelos rolos achados;
  "Metros na entrada" editável; o script de deploy sem o ATENÇÃO falso do sheer e com reemitir/reimprimir o PED-2026/0025.

## 08/12/2026 — custo real da matéria-prima do pedido, com as perdas (em produção desde 08/12/2026 21:17, dentro do `aplicar-etiqueta-rolo.sh`)
- Pedido do cliente: registrar no fim da produção o custo REAL da matéria-prima, contando como custo as sobras pequenas demais.
  Só administrador: Lote de produção → Planejado × consumido → "Custo real da matéria-prima". Usado (apontado ou planejado) × custo
  do Núcleo (R$/m do tecido na cor e largura; componente pelo código) + perdas (pontas de rolo < sobra mínima e começo do rolo novo;
  barras × barra − sobra que voltou). Código do Núcleo escolhido uma vez por material (vale para os próximos pedidos); custo digitado
  vence. Registro em `pcp_custo_real` (boot). Não muda preço, plano nem consumo. Testes 210.

## 08/12/2026 — corte do sheer (altura + folga do tubo) × 2 (em produção desde 08/12/2026 21:17, dentro do `aplicar-etiqueta-rolo.sh`)
- Relato do cliente: etiqueta do PED-2026/0025 com "A 621,0" e o documento com "PCP: 646,0". Correção dele: *"(3,03 + 0,15) × 2 +
  a regra da faixa"*. O corte vem do Núcleo v14.107; aqui as 8 Estruturas sheer passam UMA vez a `(A + 15) * 2` / `(A + 20) * 2`
  (no boot) e a regra sai no papel como "(altura + 15 cm) × 2". Muda preço? Não. Migration: no boot. Deploy:
  `deploy/aplicar-corte-sheer-folga.sh` (DEPOIS do Núcleo `aplicar-v14-107-corte-sheer-folga.sh`). Plano já emitido: reemitir.

## 08/12/2026 — etiquetas: imprimir só uma parte (em produção desde 08/12/2026 16:09, `aplicar-etiquetas-por-selecao.sh`, commit `a4f5262`)
- Pedido do cliente: "só consigo imprimir tudo, gostaria de poder imprimir por parte, por rolo, por ambiente e etc. ou até
  mesmo uma só peça". Na aba Etiquetas, o quadro **"Imprimir só uma parte"**: Parte, Ambiente, Rolo do tecido, Item, busca da
  peça e "só as que ainda não têm etiqueta" (por setor); uma peça pelo 🖨 da etiqueta ou da lista de cada setor. As
  etiquetas saem na sequência do plano com a MESMA numeração da impressão completa; imprimir uma seleção não emite o plano.
- A prévia diz "já impressa N×"; o histórico, o que saiu; o Lote de produção, quantas peças de cada setor já têm etiqueta e o
  atalho de cada parte.
- Correção: o diálogo de impressão não abria sozinho (a proteção da página bloqueava o script da janela) — agora abre.
- Sem migration; não muda preço, plano nem consumo. `npm test` 204. Deploy `deploy/aplicar-etiquetas-por-selecao.sh`
  (cumulativo: leva o QR e a separação abaixo).

## 08/12/2026 — etiquetas: o QR em cima do código de barras e a separação das informações (em produção desde 08/12/2026 16:09, dentro do `aplicar-etiquetas-por-selecao.sh`)
- Pedido do cliente, vendo a prévia do editor com o modelo de produção: poder mudar a posição do QR ("se ele ficar em cima
  do código de barras talvez fique melhor") e "algum tipo de fundo que seja visível o início e o fim de uma informação".
- **QR** (opção do modelo, no desenho "código à direita"): ao lado do código de barras (como sempre), **em cima** ou
  **embaixo** dele, na mesma coluna. O QR deixa de ter uma coluna só dele: no modelo da prévia (100 × 24 mm, QR 9,5 mm,
  margem 1 mm) o espaço dos campos passa de 53,5 × 22 mm para **64,5 × 22 mm**; as barras ficam com os mesmos 32 mm.
  Automático: QR de 8 a 14 mm e as barras com o resto (nunca abaixo de 3 mm); QR ou barras pedidos maiores do que cabe
  encolhem e o editor avisa. **Etiqueta baixa demais** para o QR com 8 mm em cima das barras com 3 mm (abaixo de
  16,8 mm de altura com as margens automáticas): o QR fica **ao lado**, como sempre, e o editor diz a altura que faltou —
  abaixo de 8 mm o leitor não garante a leitura do QR.
- **Separar as informações**: um **contorno** fino (0,25 mm = 2 pontos da Argox) em volta de cada informação, ou uma
  **linha** fechando cada uma (não ocupa altura). Fundo cinza testado e descartado: a Argox é térmica, só imprime preto —
  o cinza sai pontilhado e as letras pequenas se perdem nos pontos. A linha não é borda (borda fina é arredondada pelo
  navegador conforme o zoom e a impressão cortava a última linha que a prévia dizia caber): o encaixe é o mesmo na
  tela e no papel.
- Correção: o rótulo escrito com ":" (ou espaço) no fim ("Enrl:", "Com:") saía com "::" — agora um só.
- **Editor**: avisos novos — o QR que ficou ao lado (e por quê), as barras menores que o pedido, o código (QR, barras ou
  número) passando da margem, a linha separadora fora da etiqueta e o campo cortado por 1 ou 2 pixels (antes passava).
  Só o QR na coluna: a largura da coluna é a do código de cada peça (o espaço dos campos que o editor mostra é o desenhado).
- **Aba aberta antes do deploy**: salvar o modelo por ela não apaga mais o QR em cima nem a separação (o servidor
  preserva a opção que a tela antiga não manda — e lê o que está gravado com o modelo travado: duas abas gravando juntas
  não desfazem uma à outra).
- **A prévia do editor é o papel**: o tracejado em volta da etiqueta não ocupa mais espaço e a ampliada é a mesma
  etiqueta desenhada maior (antes ela podia mostrar uma linha a mais e uma informação fora que o papel não tem). O
  **contorno** é desenhado por dentro da caixa de cada informação: se a moldura da última linha não cabe inteira, o
  editor avisa (antes ela podia sair cortada embaixo com o aviso "cabem inteiros").
- O modelo em uso **não muda de desenho** sozinho (sem as opções, o mesmo HTML e o mesmo CSS de impressão — conferido
  em 5.400 combinações contra o código anterior; só o tracejado da prévia mudou). Não muda preço, plano nem consumo.
- Pendente (de 07/07, não mexido): a janela de impressão das etiquetas não abre o diálogo de impressão sozinha (a
  política de segurança da página bloqueia) — Ctrl+P, como hoje.
- Migration: nenhuma (as opções vivem no `layout` JSONB do modelo). Testes: 194. Deploy:
  `deploy/aplicar-etiquetas-qr-e-separacao.sh` (cumulativo; versão `2026.12.08a`).

## 07/12/2026 (3ª entrega) — etiquetas: mais campos, o desenho do modelo e o editor com prévia (em produção desde 08/12/2026 03:48, commit 2728cc7)
- Pedido do cliente: a etiqueta com mais campos (o tubo no tipo da peça, por exemplo), melhor uso do espaço da etiqueta
  de 100 × 24 mm, um editor de modelos mais flexível e a revisão do Corte dos perfis.
- **Campos novos**: Produto + tubo ("Cortina Rolô · tubo 32" — o tubo efetivo do plano de corte; sem plano, o que a venda
  gravou; sem nada disso, o da Estrutura do PCP nas famílias de rolô), Tubo (mm), Modelo como a venda cotou, Estrutura do
  Produto, Item do pedido, Peça no pedido (214/350), Altura do comando, Enrolamento, Corte do tecido L × A e Cortes de
  perfil da peça (do plano de produção), Texto fixo, Linha divisória; qualquer campo do formulário do Comercial com nome e
  unidade (Sim/Não, 1,90 m).
- **Correção**: o campo "Lado do acionamento" nunca saía (o Comercial manda `lado_do_comando`); as medidas saem com vírgula.
- **Desenho do modelo** (`pcp_etiqueta_modelos.layout`, coluna no boot; vazia = o desenho de sempre): o código de barras à
  direita ou **embaixo dos campos** (em 100 × 24 mm os campos passam de ~42 × 22 mm para ~80 × 16 mm, a barra fina com
  0,33 mm), o tamanho do QR e das barras, a margem e o código em texto; em cada campo a letra em pt, linha nova, linha
  inteira, várias linhas e destaque (fundo preto). Cada modelo com o seu CSS.
- **Editor** com prévia de uma peça de verdade (tamanho real e ampliada, ◀ ▶ entre as peças do pedido), avisos do que não
  coube / sai cortado / ficou vazio e da largura da barra do código, sugestões prontas (corte do perfil, corte do tecido,
  montagem), Duplicar, em que setor cada modelo vale de fato (o padrão vem antes) e "ao salvar, tirar o setor do outro
  modelo" (nunca deixando outro modelo sem setor — viraria o coringa).
- **Corte dos perfis**: revisado com o PED-2026/0025 (350 peças, 1.400 cortes) — as medidas e o código de cada corte batem
  com a etiqueta; o campo "Cortes de perfil da peça" lista os mesmos cortes das barras. O documento não muda.
- O modelo em uso **não muda de desenho** (sai igual, com o lado do comando e a vírgula). Não muda preço, plano nem consumo.
- Revisão adversarial antes do deploy (corrigida na mesma entrega): o tubo VENDIDO vence o do plano de corte (a
  divergência vira aviso; peça que não é de rolô não sai com tubo); com as etiquetas na ordem dos itens a impressão não
  emite o plano nem reserva rolos por causa do modelo; cortes de perfil com as quantidades do documento; o número do código
  não passa por cima do QR; validação mais forte do modelo e o nome de um modelo excluído fica livre.
- Migration: no boot (`pcp_etiqueta_modelos.layout`). Testes: 185 (`etiqueta-modelo`, `etiqueta-desenho` e 2 em
  `sequencia-plano`). Deploy: `deploy/aplicar-etiquetas-desenho.sh` (cumulativo; versão `2026.12.07c`).

## 07/12/2026 (2ª entrega) — conferência dos cortes sem o alarme falso do rolete (pendente de deploy)
- Relato do cliente com o Corte do tecido do PCP-CT-2026/0025 v5: *"3 regra(s) de corte diferem entre a Estrutura do PCP e
  o plano do Núcleo (Rolete da Base Duo; Tecido (Altura); Tubo rolete — Soft Sheer Mini — Bandô Vision)"*.
- Duas eram **alarme falso**: a conferência casava o "Rolete da Base Duo" (largura − 3,2) do PCP com a "Base Duo" do Núcleo
  (largura − 2,8, nome parecido) em vez do "Tubo rolete" (largura − 3,2). Agora o par de medida igual vence quando os dois
  lados o têm; a divergência de verdade com nome parecido continua aparecendo (teste com o cadastro de produção). A revisão
  adversarial (07/12) apertou o adiamento: medidas TROCADAS entre dois cortes, coincidência de medida entre nomes sem
  palavra em comum e o par de medida igual que não se confirma voltam a acusar; duas variantes da mesma Estrutura não viram
  uma regra só na comparação do plano emitido.
- O aviso diz de onde sai cada medida: os perfis pela Estrutura do PCP; o tecido pelo plano do Núcleo (o dos rolos).
- O aviso fica gravado no plano emitido: "Conferir com o plano de agora" passa a acusar a conferência que mudou
  ("3 → 1 regra(s)") e a reemissão atualiza o papel (nenhum rolo, corte ou faixa muda).
- Fica a divergência **real** da altura do tecido dessa Estrutura: PCP `(A+20)*2` (editada em 01/12) × Núcleo 2 × altura
  + 15 (folga do tubo 32). Cadastro — decisão do cliente.
- **Trava do corte começado** (pedido do cliente: "o que já foi cortado fica travado"): com peça do plano dos rolos já bipada
  fora do corte de perfis, ou rolo do estoque do plano sem a reserva do pedido (baixa, sobra lançada), a reemissão que
  mudaria o plano dos rolos é recusada (409 `corte_iniciado`); a tela do lote avisa antes; só o administrador reemite mesmo
  assim, com motivo. Reemitir o que não mexe nos rolos continua livre. Antes, a reemissão replanejava o pedido inteiro —
  inclusive as mantas já cortadas.
- Nenhum corte, plano, rolo, preço ou consumo muda. Sem migration. Testes: 166. Deploy:
  `deploy/aplicar-conferencia-dos-cortes.sh` (cumulativo; versão `2026.12.07b`).

## 07/12/2026 — estoque de tecido do PCP + plano de corte por rolo físico (em produção desde 07/12/2026 14:10, commit 4c3aadc; Núcleo v14.106 antes)
- Pedido do cliente (04/12), com o pedido 2026/1453: *"preciso que as peças desses ambientes estejam dentro do mesmo rolo
  (…) em rolos diferentes pode dar diferença de tonalidade e até mesmo da faixa"*; *"um controle de rolos que vou usar na
  produção, pois os rolos que vieram para essa produção são de quantidades diferentes"*.
- **Aba "Estoque de tecido"** (permissão nova `estoque`; quem vê/edita a fila também): os rolos da fábrica, cada um com os
  seus metros e um código (R-0001…); "+ Rolos" cadastra vários de uma vez; rolos **iguais** (sem diferença de tom nem de
  faixa); faixa do lote diferente do padrão; reservado × disponível; "Registrar sobra"; "Dar baixa pelo plano de um pedido".
- **O plano do pedido por rolo físico** (Lote de produção e Ficha): cada cômodo sai inteiro de UM rolo; o cômodo maior que
  um rolo só é dividido entre rolos iguais; usa-se o estoque antes de comprar e o que falta sai como "rolo a comprar" (Lista
  de compra); no sheer a manta é múltipla do passo das faixas. Cada faixa do Corte do tecido diz o código do rolo.
- **Emitir o plano reserva os rolos** para o pedido (outro pedido não pode usá-los); a baixa e a sobra limpam a reserva.
- **Divisão à mão**: no Corte do tecido, "Cômodos maiores que um rolo" → "Escolher as peças de cada rolo".
- **Correção:** "conferir com o plano de agora" acusava "peças com a ESPECIFICAÇÃO alterada" em plano idêntico (e a reemissão
  pedia motivo à toa) — defeito desde o lote de produção.
- No 2026/1453, com os 20 rolos do cliente: 850,08 m, tudo do estoque, nada a comprar; 59 cômodos inteiros num rolo e 3
  divididos só entre rolos iguais.
- Migration: no boot (`pcp_tecido_rolos`, `pcp_tecido_reservas`, `pcp_tecido_divisao`). Testes: 161. Deploy:
  `deploy/aplicar-estoque-de-tecido.sh` (cumulativo; **Núcleo v14.106 antes** — o script sonda e aborta).

## 30/11/2026 (4ª entrega) — a data de entrega vem do Comercial; o PCP altera com justificativa (em produção desde 01/12/2026 16:42, commit 02a570c)
- Pedido do cliente: *"percebi que eu não consegui selecionar uma data de entrega na hora de virar pedido, só a quantidade
  de dias, eu preciso ter como fazer isso, além do mais o PCP precisa dessa informação, além de poder alterar (com
  justificativa) o prazo de entrega"*. O dono da data é o Comercial (v2.146.0).
- **Liberação:** a data do cliente dos itens é a data de entrega do pedido no Comercial (sem ela, a aprovação do
  Financeiro + o prazo, agora na data LOCAL — em UTC, a aprovação depois das 21h pulava um dia); a data fica guardada em
  `pcp_pedido_info.data_entrega` (coluna nova, no boot). O vendedor do pedido passou a vir (chegava vazio).
- **Editar Pedido:** bloco "Entrega" com a data e **"Alterar data de entrega"** (nova data + justificativa) — grava no
  Comercial primeiro (com o nome de quem alterou; vai para o histórico do pedido, que o Financeiro vê) e depois nos
  itens. O pedido do Comercial não aceita mais a data livre no Editar Pedido nem no item (409 dizendo o caminho).
  Pedido manual/legado: data livre, como sempre.
- **Sincronização:** a cada `ENTREGA_SYNC_MS` (padrão 15 min; 0 desliga) o PCP relê a data dos pedidos em produção no
  Comercial e muda os itens que seguiam a data antiga.
- **Revisão de 01/12:** o PCP manda ao Comercial a data que conhece — se ela mudou lá e a sincronização ainda não trouxe,
  o Comercial recusa (409), a Fábrica traz a data de lá e a tela recarrega com ela (nada por cima); a tela manda a data
  que mostrou; repetir a mesma alteração dá certo (o Comercial responde "inalterado"). A aba Comercial do PCP mostra a data
  gravada no pedido; a Ficha diz "prazo negociado: N dias úteis".
- `POST /api/pcp/pedido/entrega` (`data_atual` opcional); `GET /pcp/pedido` com `data_entrega` e `entrega_pelo_comercial`.
  `/healthz` versão `2026.11.30c`. Testes sem banco: 136.
- **2ª revisão adversarial (01/12, antes do deploy):** data de calendário na tela (`parseDate`: '2026-12-20' não vira 19/12 em Curitiba — conserta também a coluna da fila); o modal "Ver" não manda a data travada (salvar outro campo dava 409 com a fila velha); o plano EMITIDO mostra a data prometida de agora; a tela manda a data que MOSTROU; item movido para pedido do Comercial leva a data do destino; "hoje" de Curitiba no servidor e a conta antiga da liberação pelo dia UTC (igual ao Comercial); pedido encerrado no Comercial = 422 (não reabre o formulário); a sincronização guarda em `pcp_pedido_info.data_entrega` a data dos pedidos liberados antes (sem mexer nos itens).
- Muda preço? Não. Migration: no boot (`pcp_pedido_info.data_entrega`). Deploy: **`deploy/aplicar-data-de-entrega.sh`**
  (cumulativo; Comercial v2.146.0 antes).

## 30/11/2026 (3ª entrega) — o esquadro da largura do rolo e as margens (onde e quando) no Corte do tecido · deploy 30/11 19:14 (`aplicar-esquadro-da-largura.sh`; Núcleo v14.105 às 19:13)
- Pedido do cliente, na tela de Margens de produção do Motor de cálculo: *"na sheer temos a margem da ponta do rolo, e na
  largura do rolo para esquadrejar. na peça temos o corte entre mantas na altura. (…) especificar na tela onde esse
  desconto vai ser dado, se na largura ou na altura, se no rolo ou no corte individual de uma tela. além do mais precisa
  atualizar no planejamento de corte do tecido essas margens devem aparecer lá"*.
- O Núcleo v14.105 encaixa as peças lado a lado na **largura útil** do rolo (a largura menos o esquadro das duas
  laterais). O documento **Corte do tecido** passa a mostrar: as **tiras laterais** do esquadro no desenho de cada rolo, a
  **largura útil** no cabeçalho do rolo ("largura 2,20 m (útil 2,16 m — 4,0 cm de esquadro nas laterais)"), a faixa da peça
  mais larga que a largura útil marcada **"SEM esquadro na largura"** e o quadro **MARGENS DESTE PLANO** — cada margem com
  o número da tela do Motor (1 ponta do rolo · 2 esquadro da largura · 3 corte entre mantas · 4 bater as faixas · 5/6
  folgas da peça), onde é descontada (largura × altura), quando (por rolo, por faixa, por peça) e o valor que valeu. O
  "esquadro de cada faixa" passa a se chamar **corte entre mantas** (a chave é a mesma).
- **Ficha de Produção** (plano de corte do tecido do pedido): cada largura com a largura útil, cada faixa com o que se
  puxa e a conta "corte + margem", a faixa sem esquadro marcada e a linha "Margens deste plano" (número, valor, onde e
  quando). Margens em zero = a Ficha de antes.
- **Parâmetros do PCP**: o cartão das margens com o número, onde e quando de cada uma e o esquadro da largura (lisos e
  sheer). **Plano emitido**: mudou o esquadro da largura depois da emissão, "conferir com o plano de agora" acusa. Manual
  atualizado.
- No 2026/1348 (sheer, rolos de 2,20 e 2,90 m), só com o esquadro da largura: o custo do tecido sobe a cada passo; os
  metros podem cair (com menos largura útil o plano passa cômodos ao rolo de 2,90 m — mais caro por metro, menos faixas).
  Com todas as margens de exemplo (ponta 30 · entre mantas 4 · faixas 8 · esquadro 4 cm): 958,38 m / 33 rolos → 974,31 m /
  34 rolos. Em casos raros o plano com esquadro sai até mais barato (o encaixe do Núcleo não é monótono na largura).
- **Revisão adversarial (mesma entrega):** as peças do desenho do rolo em escala na largura útil (a última peça da faixa não
  é mais espremida); "conferir com o plano de agora" só acusa a margem que vale para o pedido e compara o esquadro rolo a
  rolo (o esquadro dos lisos não pede reemissão de um pedido só de sheer); o plano emitido antes da v14.105 diz que a margem
  não existia quando ele foi emitido; na Ficha a linha das margens vem antes das tabelas; o COMO LER numera 3 e 4 certo e
  diz o esquadro de cada tecido; margem em cm com 2 casas quando existe; os scripts superados apontam o atual; o
  verificador de guardas lê `grep -qF`.
- Sem migration. Não muda preço. Com o esquadro em zero (como chega) nada muda. `npm test` 132. Deploy
  `aplicar-esquadro-da-largura.sh` (cumulativo: cobre a montagem liberada pelo corte e o lote; exige o Núcleo v14.105 ANTES).

## 30/11/2026 (2ª entrega) — montagem liberada pelo corte com o cadastro real de setores + caminho das linhas sem Estrutura (em produção desde 30/11/2026 12:53)
- **No servidor (conferência do deploy):** o roteiro está cadastrado em 31 das 34 Estruturas — o defeito da montagem
  atingia as 3 sem roteiro e a troca de tela; o caminho das linhas cortina e cortina fixa cita o setor "Corte", que
  não existe lá (vale Montagem → Embalagem) — o cliente acerta em Parâmetros.
- Origem: a conferência que o cliente rodou no servidor depois do deploy do lote mostrou os setores da fábrica — 9,
  com quatro **células** (PH50, Cortina, Bandô Vertical, PH25mm) marcadas "imprime ordem de corte" junto com o Corte
  Perfil e o Corte Tecido RL. A réplica tinha quatro setores e nenhum marcado; as provas do lote rodaram assim.
- **A montagem nunca era liberada**: sem roteiro na Estrutura, a peça só contava como cortada com a etapa concluída
  nos SEIS setores de corte — e a peça de rolô nunca passa pelas células. Agora a peça conta como cortada pelo que ela
  **tem para cortar** (tecido e/ou perfis, do plano do lote): o tecido num setor que corta tecido e os perfis num setor
  que corta perfis (o nome do setor diz; a célula corta o que a peça levar). Com o roteiro cadastrado valem os setores
  de corte do roteiro. A troca de tela e a cortina não esperam o corte de perfil.
- **O quadro do andamento** mostra só os setores por onde as peças do pedido passam (com os 9 passava da folha A4); os
  demais ficam numa nota e a coluna volta quando uma peça é bipada no setor.
- **Peças sem Estrutura** (cortina, cortina fixa, celular, vertical, toldo): o caminho delas na fábrica ganhou tela nos
  Parâmetros. O cadastro original cita um setor "Corte" que a fábrica não tem — o caminho virava Montagem → Embalagem e
  a bipagem recusava a cortina na célula "Cortina".
- Parâmetros: o cartão dos setores de corte mostra o que cada um corta e quantas Estruturas têm roteiro. A conferência
  do deploy diz o mesmo.
- Muda preço? Não. Muda plano de corte ou consumo? Não. Migration: nenhuma. Deploy: `aplicar-corte-libera-montagem.sh`
  (cumulativo: cobre o lote de produção). Testes sem banco: 129.

## 30/11/2026 — etiquetas na sequência do plano (em produção desde 30/11/2026 03:38 — mesmo script do lote)
- Pedido do cliente: "é importante na impressão da etiqueta seguir a sequência do plano". As etiquetas saíam na ordem dos
  itens do pedido; no lote o corte segue o aproveitamento (rolo → faixa → peça) e a bancada teria de procurar cada uma.
- **Cada setor imprime na ordem das linhas do documento que segue**: corte do tecido (rodada → largura → rolo → faixa →
  peça), corte dos perfis (barra a barra) ou montagem (parte → cômodo → peça). Automático pelo setor (setor de corte →
  corte do tecido; os demais → montagem), parametrizável por setor (Parâmetros → Etiquetas) e trocável só numa impressão.
- O plano é o emitido (o do papel); imprimir as etiquetas do pedido emite a versão 1 quando ele ainda não foi emitido.
  Pedido que já teve o Plano de corte por peça (antigo) impresso continua na ordem dos itens — a etiqueta acompanha o
  papel que está na bancada.
- A aba Etiquetas mostra a sequência de cada setor, a posição de cada peça no plano ("2,20 m · rolo 1 · faixa 1") e a
  ordem de saída; a Visão geral do lote lista as etiquetas entre os documentos e avisa quando o plano mudou de ordem
  depois da impressão. Campos opcionais de etiqueta: sequência (nº/total) e rolo · faixa.
- Muda preço? Não. Migration: no boot (`pcp_etiqueta_log.detalhe`). Deploy: `aplicar-lote-de-producao.sh` (o mesmo; o
  Núcleo v14.104 antes). Testes sem banco: 125.

## 29/11/2026 (2ª parte) — margens de produção, corte do tecido legível e previsto × usado por pedido (em produção desde 30/11/2026 03:38 — mesmo script do lote)
- Retorno do cliente ao ver as folhas do 2026/1348: a sobra de 0,2 cm na barra é impossível (as pontas têm defeito);
  o previsto × usado tem de ser resumido, geral por pedido; um lugar centralizado para as margens de produção; no
  plano de corte do tecido não dava para ver a orientação, o esquadro, nem o que é altura e o que é largura; fichas
  claras, não confusas.
- **Margens de produção** (ponta da barra, serra, ponta do rolo, esquadro de cada faixa, faixas do sheer): cadastradas
  no **Motor de cálculo** (Núcleo v14.104 → Regras gerais → Margens de produção) e LIDAS pelo PCP — o plano de barras
  desconta a ponta e a serra (a ponta aparece escura no fim da barra; sobra pequena sai como "retalho"), o tecido vem
  com o que se puxa de cada faixa e o rolo útil. A tela de Parâmetros do PCP mostra as margens; a "perda da serra"
  saiu dela.
- **Corte do tecido**: o rolo à esquerda, a direção de puxar, a largura do rolo, cada peça com "L × A", colunas
  "Largura de corte — atravessada no rolo" e "Altura de corte — no comprimento do rolo", "Puxar do rolo" com a conta
  (corte + margem), o quadro COMO LER e, no fim, "cortou a mais que o plano?".
- **Previsto × usado resumido por pedido** (parâmetro "Nível do quadro"; o detalhado continua): tecido por coleção ×
  cor × largura do rolo, perfil por perfil, componente no pedido inteiro — 23 linhas e 2 folhas no 1348 (eram 121 e
  14). O PCP digita a diferença ("a mais / a menos") e o resto "saiu conforme o plano".
- Muda preço? Não. Migration: no boot (nada novo). Deploy: `aplicar-lote-de-producao.sh`, com o **Núcleo v14.104
  ANTES** (`aplicar-v14-104-margens-producao.sh`, que leva a v14.103). Testes sem banco: 115.

## 29/11/2026 — LOTE DE PRODUÇÃO: cortes pela Estrutura do PCP, separação produção × instalação, rodadas por parte, plano emitido e planejado × consumido (em produção desde 30/11/2026 03:38)
- Pedido do cliente com o pedido 2026/1348 (Neodent, 350 peças em 8 partes): cruzar os cortes com as fórmulas de
  desconto do PCP para gerar as ordens de produção certas, o mais didático possível; separar o material da
  produção do material da instalação (que só é separado na instalação); planejado × efetivamente consumido; tudo
  parametrizável. E: o lote de produção = plano de corte do tecido + plano de corte dos perfis + lista de
  materiais para descer + ficha de montagem por parte, sincronizados (a montagem só depois do corte; prioridade =
  fechar cada parte para a logística agendar).
- **Cortes pela Estrutura do Produto do PCP** (as fórmulas de desconto do cadastro), conferidos medida a medida
  com o plano de corte do Núcleo — no 1348: 350 peças, 2.100 medidas, todas iguais. Divergência aparece na Visão
  geral com as duas contas; a regra do desconto sai escrita no documento. Parâmetro "fonte dos cortes".
- **Lote** (`producao.html`): Visão geral (sincronismo por parte) · S Separação de materiais · 1 Corte do tecido ·
  2 Corte dos perfis · 3 Montagem · 4 Entrega e instalação · Planejado × consumido · Lista de compra.
- **Rodadas do corte por parte**, na ordem de entrega (editável por pedido); a montagem de uma parte só é
  liberada quando o corte dela terminou (setores de corte). Alternativa: o pedido inteiro, uma largura de rolo /
  um perfil por vez (padrão da fábrica ou por pedido). O plano e o consumo são os mesmos — muda a ordem.
- **Separação produção × instalação** pelo destino de cada componente da Estrutura (padrão por palavra); o
  material de instalação sai no documento 4, por parte.
- **Plano emitido** (versão): a 1ª impressão emite a versão 1; "conferir com o plano de agora" mostra a
  diferença; reemitir pede o motivo. Pedido que já tinha papel impresso recebe, no deploy, a versão 1 no modo
  compatível (igual ao papel).
- **Planejado × consumido**: apontamento por rolo (m), perfil (barras), componente da parte e material de
  instalação; tolerância por tipo; motivo do desvio; relatório por período e CSV. Permissão nova "Planejado ×
  consumido".
- **Cadastro**: editor da Estrutura com destino / unidade / código do componente, material da barra por corte e
  variantes do Núcleo; revisão em massa dos materiais; Parâmetros da produção; Motivos de desvio.
- **Correção única no boot**: a altura do tecido das 8 Estruturas sheer passa de "A + folga" para "2*A + folga"
  (decisão do cliente de 27/11) — só a fórmula que ainda é a do cadastro original.
- Revisão das contas antes do deploy: invariantes em 132 pedidos × 2 modos (0 violação); em pedido com duas cores
  de perfil o tubo natural era separado por cor (barras a mais) → parâmetro "perfis sem cor" (padrão "natural");
  consumido só com espaços não conta mais como zero.
- **Revisão independente (3 revisores, 24 apontamentos — todos tratados antes do deploy)**: fórmula de quantidade
  com divisão por zero derrubava o servidor (agora é erro na peça, com teto); "plano igual" quando a peça trocava
  de parte, de cômodo, de cor de perfil ou de atributo (a comparação e a assinatura da fila passam a ver); o
  lançamento do consumo feito numa versão anterior do plano era comparado com o rolo errado depois da reemissão
  (volta a pendente, mostrando o antigo); chave de linha repetida (um apontamento valia por duas linhas);
  tolerância decidida pelo % arredondado (2501 sobre 2500 passava com 0 %); "1.250" virava 1,25; CSV com fórmula;
  "conferir com o plano de agora" com o Núcleo fora listava diferenças falsas; a montagem nunca era liberada para
  peça que não passa por todos os setores de corte (agora pelo roteiro dela); a conferência PCP × Núcleo casava
  um nome parecido antes do mesmo nome; corte que só o Núcleo descreve sumia em silêncio (agora é divergência
  grave, com aviso no papel); "Cortina" contava como setor de corte; barra a mais por erro de ponto flutuante (o
  mesmo ajuste foi para o Núcleo v14.103); a revisão em massa gravava unidade/código juntados ("un / pc") em
  todas as Estruturas e perdia o que estava digitado noutra linha; ordem de entrega não gravada vazava para o
  papel; o digitado durante a gravação sumia; duplo clique imprimia duas vias; parâmetro fora da faixa virava o
  padrão em silêncio; cabeçalho das etapas não cabia no A4.
- Migration: no boot (`variantes_nucleo`, `ordem_partes`, `sequencia_corte`, `pcp_producao_emissoes`,
  `pcp_motivos_desvio`, `pcp_consumo_real`, `pcp_config.producao_cfg`). `/healthz` passa a dizer a `versao`.
  `npm test` = 108. Deploy: `aplicar-lote-de-producao.sh` (ensaiado nos quatro caminhos). **Depende do Núcleo
  v14.103 ANTES** (a Soft lisa sem trilho plus sai pela variante certa). Logística e Comercial: sem deploy.

## 27/11/2026 — a Necessidade de materiais não soma o tubo duas vezes (em produção desde 28/11/2026 03:53)
- Achado na auditoria do Relatório de custo do pedido 2026/1348 (o cliente perguntou se o aproveitamento de tecido
  estava certo — o tecido está): a métrica "Perfis / tubos" e o CSV da Necessidade de materiais contavam o tubo de
  enrolar duas vezes — ele vem do Núcleo na linha do perfil ("Tubo 32mm") e de novo na lista de tubos por diâmetro
  (que, até o Núcleo v14.102, ainda levava o tubo rolete: 118 barras de 32 mm no 1348, quando são 59). A Necessidade
  passa a devolver só o tubo que não tem linha própria nos perfis (a mesma regra da Ficha e da tabela da tela).
- Muda preço? não · migration: não · deploy: `aplicar-necessidade-sem-tubo-dobrado.sh` (não depende de versão do Núcleo).

## 27/11/2026 — produção por etapas: corte do tecido, corte dos perfis e montagem em documentos separados (em produção desde 27/11/2026 19:14)
- **Pedido do cliente** (27/11), com um pedido de 350 peças que será instalado em 8 partes: imprimir o corte do
  tecido separado do corte dos perfis e, no fim, a montagem; cortar o tecido concentrado por largura; saber quando
  cada parte fica pronta para avisar a expedição; ver a compra dos materiais. E o layout: claro, objetivo, visual e
  dentro de padrões internacionais.
- **O que muda para a fábrica** — a página **Produção por etapas** (Editar Pedido, aba Pedidos Comercial, Plano de
  Corte, Necessidade e Ficha levam a ela), com cinco documentos, cada um impresso em separado para o seu setor:
  - **1 Corte do tecido** — o pedido inteiro, uma largura de rolo por vez: cada rolo com o **desenho das faixas** e
    uma linha por peça (faixa, quanto puxar do rolo, etiqueta, largura × altura de corte, parte e cômodo, "feito");
  - **2 Corte dos perfis** — o pedido inteiro, um perfil por vez: **cada barra desenhada** com os cortes na ordem, a
    etiqueta e a parte de cada corte, e a sobra;
  - **3 Montagem** — uma parte por vez (dá para imprimir uma parte só), cômodo a cômodo, com as medidas para
    conferir e os componentes da parte;
  - **Visão geral** — o andamento de cada parte por setor, embaladas e na expedição; a parte fica **"Pronta"** quando
    a última peça dela recebe a baixa da embalagem;
  - **Lista de compra** — tecido em **rolos inteiros**, perfis em **barras**, componentes.
- **Padrão dos documentos**: bloco de identificação (pedido, cliente, nº do documento, emissão, emitido por, via),
  "Folha x / y" em toda folha, QR do documento, **via registrada** (reimpressão sai escrita no papel), instruções
  numeradas, caixa de "feito" e visto; a parte é um número num quadro e a sobra é hachura — imprime igual em preto e
  branco. Campos do bloco pela ISO 7200; controle de emissão pela ISO 9001 (7.5); A4. As medidas de corte seguem em
  **centímetros** (decisão do cliente: a convenção das planilhas da fábrica, não o milímetro da ISO).
- **Pedido por partes × pedido comum**: o sistema decide sozinho (dois grupos ou mais no pedido e o cômodo escrito na
  maioria das peças) e o PCP pode corrigir na Visão geral. No pedido comum os blocos são os cômodos e o pedido é uma
  parte só.
- **Compra**: a Necessidade de materiais e o "Requisitar ao Compras" passam a sugerir o tecido em rolos inteiros
  (com saldo do Compras, a falta arredondada para cima em rolos).
- **Correções que vieram junto**: o Plano de corte por peça mostrava o tecido do pedido somando peça a peça (no
  pedido do relato, 1.613 m contra 958 m do plano de corte) — agora mostra o plano do pedido; pedido com mais de
  500 peças ficava sem plano de corte; a troca de tela não entra mais no corte dos perfis.
- **Para a Logística (fase 2)**: a integração passa a dizer se o pedido é por partes, o andamento de cada parte e a
  parte de cada peça (chaves novas, nada muda para quem não lê). A expedição e a agenda por parte ficaram prontas na
  **Logística v5.47** (27/11/2026): ela lê essas chaves, avisa quando a fábrica conclui uma parte e só dá o pedido
  como ENTREGUE na última parte.
- `bin/conferir-lista-materiais.js --sonda-corte-sheer` e `--producao`; `npm test` = 59.
- Deploy: `deploy/aplicar-producao-por-etapas.sh` — ⚠ **Núcleo v14.101 ANTES** (o script sonda e aborta dizendo o que
  aplicar). Migration: no boot (uma coluna em `pcp_ordem_corte_log`, uma em `pcp_pedido_info`). Muda preço? Não.

## 27/11/2026 — o cômodo é o Ambiente escrito na peça + plano de corte rolo a rolo (em produção desde 27/11/2026 12:49)
- **Pedido do cliente** (27/11), com um pedido de 350 peças lançado em 8 "partes" e o cômodo escrito no campo
  Ambiente de cada peça: calcular os materiais com o aproveitamento de tecido certo, o mais preciso possível.
  Desde 26/11 o PCP gravava como ambiente da peça o nome do ambiente do pedido — aqui, "PARTE 3" —, e o plano de
  corte prendia a parte inteira numa largura de rolo (na réplica: 1.360,58 m de tecido; pelos cômodos, 958,38 m).
- **O que muda para a fábrica**:
  - a Ficha e a etiqueta mostram o **cômodo escrito na peça**; a parte aparece como **"Grupo no pedido"**. Peça sem
    o campo preenchido segue com o ambiente do pedido;
  - nos materiais do pedido, a tabela **"Largura do rolo → cômodos"** diz de qual largura sai cada cômodo, e um aviso
    aponta **nomes parecidos que saíram de larguras diferentes** (uma letra de diferença; o mesmo nome mudando só o
    número) — se for o mesmo cômodo, corrige-se o Ambiente da peça no modal "Ver" e a Ficha refaz o plano;
  - o **plano de corte sai rolo a rolo**: quantos rolos de cada largura, as faixas de cada rolo na ordem de corte
    e a sobra de cada um (nenhuma faixa começa num rolo e termina em outro). A tabela de tecido conta esses rolos.
- **Pedidos já na fila**: `bin/completar-ambiente.js` relê cada pedido no Comercial e troca o ambiente só onde ele
  está vazio ou é o nome da parte (o que a própria liberação gravou); o que alguém digitou no PCP fica.
- Quem calcula o cômodo (sem o número da janela), os nomes parecidos e os rolos é o Núcleo de Produtos **v14.100**.
- `bin/conferir-lista-materiais.js --sonda-comodo`; etiqueta com o campo opcional "Grupo no pedido"; `npm test` = 29.
- Deploy: `deploy/aplicar-comodo-da-peca.sh` — ⚠ **Núcleo v14.100 ANTES** (o script sonda e aborta dizendo o que
  aplicar). Migration: no boot (duas colunas em `pcp_itens`). Muda preço? Não.

## 26/11/2026 — plano de corte do tecido na Ficha + ambiente da peça (em produção desde 26/11/2026 19:06)
- **Pedido do cliente** (26/11): o consumo de tecido tem de sair do melhor aproveitamento do pedido — larguras
  de rolo diferentes entre ambientes, nunca no mesmo ambiente. Quem calcula é o Núcleo de Produtos **v14.98**;
  aqui é a parte do PCP.
- **O que muda para a fábrica**: a Ficha de Produção ganhou o bloco **"Plano de corte"** do tecido (rolo → faixa →
  peças lado a lado, com item, peça e ambiente). O tecido da lista só dá se o corte seguir o plano — cortando
  ambiente por ambiente gasta mais. Na réplica, casa de 5 janelas: 12,68 m² pelo plano (2,00 m × 4,15 m +
  2,50 m × 1,75 m).
- **Ambiente da peça** (defeito antigo): em todo pedido montado com ambientes a liberação gravava o ambiente
  VAZIO (lia a coluna de texto legada do item; o nome mora no cadastro de ambientes do pedido). A Ficha e a
  etiqueta saíam sem o cômodo e o tecido do pedido inteiro era calculado como se fosse um ambiente só (14,50 m²
  no mesmo exemplo). A liberação passa a gravar o nome certo; `bin/completar-ambiente.js` preenche as peças que
  já estão na fila (só onde está vazio).
- **Pedido grande**: um pedido não é mais partido em blocos de 250 peças na lista de materiais (até 2.000 por
  chamada) — partido, teria dois planos e o mesmo ambiente poderia sair de duas larguras. Provado com 260 peças
  em 26 ambientes: uma chamada, 0,8 s.
- `bin/conferir-lista-materiais.js --sonda-plano`; testes sem banco novos (`npm test` = 19).
- Deploy: `deploy/aplicar-plano-de-corte-do-tecido.sh` — ⚠ **Núcleo v14.98 ANTES** (o script sonda e aborta
  dizendo o que aplicar). Migration: não. Muda preço? Não.

## 25/11/2026 — lista de materiais COMO A VENDA COTOU (em produção desde 26/11/2026 17:48)
- **O que estava errado** (medido na réplica; as mesmas três diferenças que o Comercial fechou na
  recotação dele, v2.139.1): `nucleo-spec.js corpoDaPeca` fixava os códigos efetivos gravados na
  venda e o Núcleo trata sku fixado de outro jeito — peça manual da linha "tubo 53" listada com o
  perfil do tubo 47; troca de tela listada como a peça inteira (15 componentes); peça larga de
  coleção com rolos de duas larguras em "peças que não calcularam" (422 `peca_excede_rolo`).
- **Agora**: o corpo vai como a tela do Comercial — produto pelo cadastro do tipo de peça que o
  Comercial manda em `nucleoCotacao` (seleção automática, somente tecido, sentinela/sku, tubo
  equiparado) e tecido pela coleção. Os códigos gravados viram **reserva**: peça que não calcula
  ou calcula outra estrutura que a vendida volta por eles (`corposDaPeca`, `calcularComReserva`).
  Varredura de 51.816 vendas simuladas: nenhuma peça que calculava deixou de calcular; a lista
  nova é igual à da venda em 100%; 4,2% passaram a calcular, 3,6% trocaram o tubo para o da
  linha, 8,1% (trocas de tela) ficaram só com o tecido. Repetida em 26/11 com a regra do rolo do
  Núcleo v14.96 ligada (51.881 vendas): nenhuma regressão, 100% igual à venda.
- Ficha de Produção: nota no item ("SOMENTE TECIDO (troca de tela)…", "lista pelos códigos
  gravados na venda…"). `GET /pcp/pedido/materiais`: `por_item[].notas/so_tecido`,
  `itens_sem_cotacao`, `reservas` (aditivo). A baixa de materiais da 1ª bipagem usa a mesma decisão.
- Peças já na fila: `bin/completar-spec-nucleo.js` relê o pedido no Comercial e acrescenta
  `spec_nucleo.cotacao` (só onde falta). `bin/conferir-lista-materiais.js` sonda os provedores.
- Testes: `server/test/nucleo-spec.test.mjs` (64 verificações, sem banco) entra no `npm test` e no CI.
- Deploy: `deploy/aplicar-lista-como-a-venda.sh` (com `deploy/lib-estado.sh`, trazido do Núcleo:
  log em `deploy/logs/` + linha FALHOU/INTERROMPIDO no registro). **Ordem: Núcleo v14.97 →
  Comercial v2.140.1 → Fábrica** (o script sonda os dois e aborta dizendo o que aplicar).
- Migration: não. Muda preço? Não (o PCP não calcula preço).

## 16/11/2026 — revisão da federação (em produção desde 26/11/2026 17:48, no mesmo `git pull` da lista de materiais)
- `SESSION_SECRET` passou a ser **obrigatória**: sem ela o `fabrica-server` aborta o boot com
  mensagem clara (antes havia um segredo padrão no código). Conferir o `server/.env` antes do
  próximo restart — o `deploy/install.sh` já a gera desde 10/06/2026.
- CI (`.github/workflows/ci.yml`): smoke test ajustado ao **410** de `POST /api/pcp/itens[/lote]`
  (peças de teste entram por SQL); passos `npm run check` e `npm test` novos.
- `server/package.json`: scripts `test` (sequenciador de carga) e `check` (`node --check`).
- `server/.env.example`: removida `PCP_DIST` (nunca foi lida — o código lê `PCP_DIR`);
  acrescentadas `PCP_DIR` (comentada), `NODE_ENV`, `ECOMMERCE_FOTOS_DIR`, `CICLO_RETRY_MS`,
  `COMPRAS_RETRY_MS`, com comentários; `SESSION_SECRET` marcada como obrigatória.
- Vendor: `pdf.min.js`, `pdf.worker.min.js` e `xlsx.full.min.js` apagados (sem referência desde
  o P0); `qrcode.js` fica. `docs/diag-servidor.sh` → `deploy/diag-servidor.sh`.
- `routes/qualidade.js`: PUT/DELETE de NC devolvem `{ ok: true, message }` (aditivo).
- Documentação padrão da federação: `README.md`, `docs/README.md`, `docs/VISAO-GERAL.md`,
  `docs/API.md`, `CHANGELOG.md`, `deploy/README.md`, `.editorconfig`; `DEPLOYMENT.md`,
  `ARCHITECTURE.md`, `INTEGRACAO.md`, `SERVIDOR-COMPARTILHADO.md`, `server/README.md`,
  `pcp/README.md`, `CLAUDE.md` atualizados ao estado real (P3 em produção).
- Migration: não. Deploy: entra no próximo script cumulativo.

## 10/11/2026 — P3 do planejamento EM PRODUÇÃO (commit `44bde24`)
- `deploy/aplicar-planejamento-p3.sh` publicou P0 + P2 + P1 + P3 de uma vez (migrations no boot).
  Envs `COMPRAS_API_BASE`/`COMPRAS_SERVICE_KEY` e `PRODUTOS_LISTA_MATERIAIS_ENABLED=1` gravadas
  pelo roteiro (`docs/ROTEIRO-DEPLOY-PLANEJAMENTO.md`). Health OK.

## 09/11/2026 — revisão adversarial P1/P3 (`564d58f`)
- Falta desconta o que já está a caminho (reservado/em OC); baixa parcial deixa a peça aberta;
  pendência bloqueada da outbox pode ser reenviada; outbox do Compras limpa na exclusão do
  pedido; payload da Necessidade = só as peças do horizonte. Sem migration.

## 06/11/2026 — Planejamento de produção P0 → P2 → P1 → P3 (espec `docs/ESPEC-PLANEJAMENTO-PRODUCAO.md`)
- **P0** (`da89578`): `pcp_itens.spec_nucleo` (a peça como foi vendida) gravado na liberação;
  lista de materiais pelo Núcleo v14.88 (`GET /api/pcp/pedido/materiais`) na Ficha de Produção;
  estruturas ganham `produto_sku` por de-para; linhas sem estrutura local ("pelo Núcleo") com
  roteiro por linha; **entrada manual e importação Excel/PDF removidas** (`POST /itens[/lote]`
  → 410); modal "Ver" da fila não apaga mais `produto_id`. Migration: no boot.
- **P2** (`5c5b256`): aba **Planejamento de carga** — capacidade por setor (`pcp_setores.capacidade_dia`),
  prioridade do item (`pcp_itens.prioridade`), calendário (`pcp_config.carga_cfg`), sequenciador
  puro `server/src/carga.js` (teste `server/test/carga.test.mjs`). Migration: no boot.
- **P1** (`f2229c6`): aba **Necessidade de materiais** — horizonte "liberado e não cortou",
  tecido por coleção × cor × rolo, perfis em barras, componentes, CSV; lista de materiais em
  blocos de ≤250 peças. Sem migration.
- **P3** (`d3180dd`): integração com o **Compras** — saldo/falta por sku, "Requisitar ao
  Compras" (`pcp_requisicoes`, idempotente), baixa de materiais na 1ª bipagem e manual,
  outbox `pcp_compras_pendencias` com reenvio. Migration: no boot.
- Deploy: `aplicar-planejamento-p0/p1/p2/p3.sh` (o p3 cobre todos).

## 03/11/2026 — atributos `curvas_trilho` e `cor_trilho` na Ficha/etiqueta (`ff75230`)
- Par do Comercial v2.130.0 / Núcleo v14.86 (trilho suíço caixa alta). Sem migration; deploy `git pull` + restart.

## 29/09/2026 — atributo `altura_comando` na Ficha/etiqueta (`681fa9c`) · 28/09 — `revestimento_bando` (`25d2b0b`)
- Pares do Comercial v2.122.0/v2.121.0. Sem migration.

## 02–03/09/2026 — perfil de afastamento na Ficha e etiqueta (`87dcd08`, `0f3650e`) · 01/09 — profundidade e cor no painel (`9f86444`)
- Atributo legível "Perfil … — laterais + inferior + superior"; visual do painel no padrão do Compras. Sem migration.

## 20/08/2026 — fix(auth): login recusava credencial certa (`e981f14`) — **PENDENTE DE DEPLOY**
- Caixa do nome de usuário e bloqueio por IP (`TRUST_PROXY`). Só na branch de federação; precisa
  ir à `claude/unified-server-status-7633oz` e ser publicado.

## 14/08/2026 — acessório do Comercial não entra na fila (`e06a710`)
- A liberação pula itens ACESSORIO (par da Agenda v2.61.0). Sem migration.

## 09–10/08/2026 — plano de corte só pelo Núcleo (`3eb74ea`, `6dfb28d`, `16925e6`, `0c9f914`)
- OC local aposentada: a aba abre `plano-corte-nucleo.html`; tecido/bobinas + saída de perfis
  no plano; peça "somente box" vai sem guias; acabamento com "box" corta a variante certa.

## 07/08/2026 — desenhos de fabricação/instalação do Comercial no PCP (`b127d6d`)
- Flags em `pcp_pedido_info`, proxy do arquivo, badge na fila e seção na Ficha. Migration: no boot.
  Em produção desde 10/11 (entrou no deploy do P3).

## 03/08/2026 — Plano de Corte do pedido via Núcleo (`a9009df`) — EM PRODUÇÃO (registro 03/08)
- Rota `/plano-nucleo`, página imprimível, `pcp_itens.produto_sku`. Deploy `aplicar-plano-corte-nucleo.sh`.

## 20–21/07/2026 — F3 BOM+custo na OC + seleção de estrutura por SKU (`36a0a71`, `06f5dbe`) — EM PRODUÇÃO (registro 21/07)
- Saída de Materiais enriquecida com o BOM do Núcleo (`PRODUTOS_BOM_ENABLED`); estrutura casada
  pelo `produtoSku` do pedido (regra > sku > nome > pendente); campo SKU no editor.

## 13–16/07/2026 — Ordem de Corte, Ficha de Produção e fixes da revisão federada
- OC no formato das planilhas + desenho das barras + saída de perfis (`5231278`); componentes/BOM
  na OC; altura do comando por peça; reordenar cortes; ficha com peças separadas; estrutura
  conferível antes de liberar + Ficha imprimível (`ec4d53b`); ficha com infos do pedido +
  categorias de tecido + etiquetas completas (`e997945`); outbox do ciclo (`382fb12`);
  `audit_log.entity_id` VARCHAR (`c10688b`); excluir pedido limpa infos e pendências (`5b1c80e`).

## 06–07/07/2026 — ciclo do pedido (Fase B/C), etiquetas, regras, expedição, fotos, manual
- Fase B: avaliação do PCP + produção com o Comercial (`cdcd86d`); etiquetas próprias + spec
  estruturada (F1+F2, `f5bc8e0`); seleção automática da Estrutura por regras (F3+F4, `0c187a3`);
  expedição com gavetas + avanço automático do ciclo (`285f4a4`); login split-screen (`ad16e90`);
  erros 502/503 chegam ao navegador e 401 do Comercial não desloga (`e35b354`, `58ee75e`);
  aba Manual (`70bea75`); mini-PWA Fotos p/ e-commerce (`8d105c5`).

## 11–23/06/2026 — novo modelo do PCP
- Novo modelo de planejamento + Estrutura do Produto (`6ee6ede`); bipagem por peça; novo pedido
  em 2 etapas (removido em 06/11); editar pedido em massa; status configuráveis; setores +
  usuários com permissão por aba; estrutura com cortes por setor + roteiro; bipagem por setor
  com dependências e baixa; editar status; `bin/reset-senha.js` (`bf9501d`); fix edição de usuário.

## 09–10/06/2026 — base do monorepo
- Qualidade (identidade visual, segurança, UX); identidade visual oficial (`58d9430`); instalador
  único `deploy/install.sh` (`017b92d`); PCP migrado do app Vite/React + PHP para o backend
  unificado Node + PostgreSQL.
