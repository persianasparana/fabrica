#!/usr/bin/env bash
# Deploy — A BAIXA DA INSTALAÇÃO: A PRÓXIMA IMPRESSÃO DO DOCUMENTO 4 SÓ COM AS PEÇAS NOVAS (16/12/2026, versão 2026.12.16b).
#   Pedido do cliente (16/12): "agora preciso de uma espécie de baixa do que já foi instalado para imprimir as próximas somente as
#   novas peças montadas". No documento 4 · Entrega e instalação do Lote de produção:
#   · a BAIXA DA INSTALAÇÃO: marcar a peça na coluna Instalada (na tela), ou o botão da parte ("as N peça(s) desta parte nesta lista
#     foram instaladas"); "desfazer a última baixa da instalação" no topo; no papel, a coluna Instalada traz a data da baixa;
#   · "deixar de fora as já instaladas" (padrão marcado): a próxima impressão leva só as peças novas; a nota impressa diz quantas
#     ficaram de fora (já instaladas · ainda na produção) e as partes sem nenhuma peça;
#   · "Peças": todas | só as já montadas (montagem concluída) | só as já embaladas — a caixa da 2026.12.16a virou essa escolha
#     (quem marcou "só as embaladas" continua com ela).
#   Servidor: instalacao.js — PUT /api/pcp/pedido/producao/instalacao {pedido, pecas, instalada} (marca ou volta; 422 peça de outro
#   pedido) e, no lote (ao vivo, fora do retrato do plano), cada peça com instalada, instalada_em, instalada_por e montada. Colunas
#   pcp_pecas.instalada_em / instalada_por criadas no boot. É SÓ a marca da Fábrica: não mexe nas etapas, na embalagem, no Comercial
#   nem na Logística; não muda preço, plano nem etiquetas. npm test 397.
#   CUMULATIVO sobre a 2026.12.16a (aplicar-entrega-so-embaladas.sh — em produção desde 16/12/2026 20:34): depois do git pull o
#   aplicar-entrega-so-embaladas.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-baixa-instalacao.sh
#
# ── cumulativo: o cabeçalho do aplicar-entrega-so-embaladas.sh ──
# Deploy — ENTREGA E INSTALAÇÃO: IMPRIMIR SÓ AS PEÇAS JÁ EMBALADAS (16/12/2026, versão 2026.12.16a).
#   Pedido do cliente (16/12): "imprimir somente as peças já embaladas para entregar aos técnicos e eles não se confundirem".
#   No documento 4 · Entrega e instalação do Lote de produção, a caixa "imprimir só as peças já embaladas" (lembrada no
#   navegador): o romaneio leva só a peça embalada (ou já na expedição); a parte sem nenhuma embalada fica fora (a nota impressa
#   diz quais); o material de instalação da parte que sai incompleta é o das peças da lista (o kit de cada Estrutura × as peças
#   dela; o que varia com a medida, como as garras, sai como faixa "de … a …"). Só a página (producao.js) e o manual; o servidor
#   não muda; sem migration; não muda preço, plano, consumo nem etiquetas. npm test 397.
#   CUMULATIVO sobre a 2026.12.15c (aplicar-baixa-montagem.sh — a baixa à mão só até a Montagem, ainda não aplicada) e a 15b:
#   depois do git pull o aplicar-baixa-montagem.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-entrega-so-embaladas.sh
#
# ── cumulativo: o cabeçalho do aplicar-baixa-montagem.sh ──
# Deploy — A BAIXA À MÃO SÓ ATÉ A MONTAGEM, DENTRO DA BAIXA DA EMBALAGEM DO LOTE (15/12/2026, versão 2026.12.15c).
#   Pedido do cliente (15/12): "dentro da baixa de embalagem no lote de produção, eu precisava que tivesse a baixa por montagem
#   também". No diálogo da baixa (Visão geral → Sincronismo por parte → "Dar baixa da embalagem", e o campo por etiqueta), a
#   escolha "Dar baixa até: a Embalagem (peça pronta) | a Montagem (montada, sem embalar)":
#   · até a MONTAGEM: fecha só as etapas do caminho até a Montagem (os cortes que faltam e ela; início e fim agora, com o nome de
#     quem deu a baixa, à mão); a peça NÃO é embalada (sem conclusão, sem ciclo EMBALADO no Comercial); o status do item vai ao
#     da Montagem (como a bipagem); a peça já montada, já embalada ou cujo caminho não tem a Montagem (célula) fica de fora;
#     gravada em pcp_baixas_manuais com tipo 'montagem' (a mesma lista "Baixas … dadas à mão", com o Desfazer); a baixa da
#     embalagem depois fecha só o Fechamento e a Embalagem;
#   · o DESFAZER da baixa da montagem volta só o que ela gravou e não mexe na peça que já seguiu adiante (embalada, ou com etapa
#     num setor depois da Montagem);
#   · setor da Montagem = o 1º setor que não é de corte com "montag" no nome, antes da Embalagem (sem ele: 422 só para a montagem).
#   Sem migration (a coluna tipo já existe); não muda preço, plano, consumo nem etiquetas. npm test 397.
#   CUMULATIVO sobre a 2026.12.15b (aplicar-proximo-corte-e-previsao.sh — em produção desde 15/12/2026 17:59): depois do git pull
#   o aplicar-proximo-corte-e-previsao.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-baixa-montagem.sh
#
# ── cumulativo: o cabeçalho do aplicar-proximo-corte-e-previsao.sh ──
# Deploy — A VISÃO GERAL DO LOTE: O PRÓXIMO CORTE PARA CASAR AS PEÇAS, A PREVISÃO RODADA A RODADA E O LAYOUT (15/12/2026,
#   versão 2026.12.15b).
#   Pedido do cliente (15/12), na Visão geral do lote do PED-2026/0025: "me indique os próximos tecidos que eu deveria cortar e os
#   próximos perfis para casar mais as peças", "fora esse problema no layout" (depois do "Sincronismo por parte", as notas e a
#   tabela das "Rodadas do corte" caíam na coluna estreita do rótulo) e "como ficaria as previsões de conclusão conforme as
#   rodadas são concluídas".
#   · O LAYOUT: o painel "Já cortado — dar baixa no corte" (11/12) abria a coluna do conteúdo e não a fechava. O painel é uma
#     grade rótulo | conteúdo: tudo o que vinha depois dele entrava na grade, alternando entre a coluna de 150 px e a larga — e
#     no PAPEL sumia (o painel só aparece na tela). Agora cada seção volta à largura toda e sai na impressão.
#   · PRÓXIMO CORTE — PARA CASAR AS PEÇAS (no topo da Visão geral): "casada" = o tecido E os perfis cortados (a regra da
#     montagem liberada); as contas por parte e no total (tecido cortado, perfis cortados, casadas, quem espera o quê) e quem
#     está à frente; em duas colunas, o AGORA do Corte do tecido (o rolo: código, largura, a comprar, faixas, peças) e do Corte
#     dos perfis (o grupo de barras do rolo, perfil a perfil com o nº das barras) — o 1º item que falta NA ORDEM DO PAPEL (a das
#     etiquetas), mais os 3 seguintes —, cada um com "casa N" (as peças que ficam prontas para montar quando ele é cortado), e o
#     "ESPERANDO O PAR" (quantas peças de cada lado e onde está o outro lado delas).
#   · PREVISÃO DE CONCLUSÃO — RODADA A RODADA (depois das rodadas): por rodada (só o que falta, o nº do papel) e as partes que ela
#     libera, as datas previstas do tecido cortado, dos perfis cortados, da montagem e dos setores seguintes, da PARTE PRONTA
#     (embalada) e a ENTREGA PROMETIDA (data do pedido): "no prazo" ou "ATRASA N dias úteis"; rodada/parte concluída mostra a
#     data REAL. Em dias úteis (Planejamento de carga), a partir de hoje: cada setor faz o que falta na ordem das rodadas, o
#     tecido e os perfis ao mesmo tempo, a montagem de uma parte só depois do corte dela. RITMO de cada setor: a capacidade
#     cadastrada (PCP → Planejamento de carga) › a mediana das peças bipadas por dia útil nos últimos 10 dias úteis com movimento
#     (todos os pedidos; a baixa do "Já cortado" não conta) › "sem ritmo — cadastre a capacidade do setor". Supõe o setor só neste
#     pedido (sem os outros pedidos da fila); feriados não contam.
#   · API (aditivo): GET /api/pcp/pedido/producao ganha `proximo_corte` e `previsao` no fim — dado ao vivo, FORA do retrato do
#     plano ("Conferir com o plano de agora" não muda); o resto da resposta é byte a byte o da 15a.
#   Sem migration; não muda preço, consumo, plano emitido, barras nem etiquetas; não precisa reemitir.
#   2ª PARTE (15/12/2026, mesma versão 2026.12.15b) — pedido do cliente: "e as contagens do que falta de cada um" e "a baixa da
#   embalagem eu preciso fazer manual devido ainda não ter um computador na embalagem" ("pode ser por peça também").
#   · O QUE FALTA: na Visão geral, por parte (coluna "O que falta" do Sincronismo), por rodada ("faltam N" em cada célula da
#     previsão) e no pedido inteiro — falta cortar o tecido, cortar os perfis, montar, fechar, embalar —, nas etapas por onde as
#     peças passam: a MESMA conta da previsão (`caminho-producao.js`: o caminho de cada peça até a Embalagem). Embalar = a baixa da
#     peça (a coluna Embaladas). Correção junto: o fluxo da previsão era do pedido inteiro — depois da 1ª etapa na Montagem a
#     peça de roteiro só de corte saía da conta; agora é peça a peça.
#   · DAR BAIXA DA EMBALAGEM (à mão): na Visão geral, o botão de cada parte abre a lista das peças não embaladas (todas marcadas;
#     desmarque as que não foram) e o campo "Baixa da embalagem por etiqueta" aceita etiquetas digitadas ou bipadas (Enter). Antes
#     de gravar, o RESUMO: quantas peças, as etapas fechadas junto por setor, as puladas (já embalada, de outro pedido,
#     desconhecida, repetida). Grava como a bipagem: em cada peça, as etapas do caminho que faltam recebem o início (se faltar) e o
#     fim agora, com o nome de quem deu a baixa, marcadas à mão — nunca um setor por onde a peça não passa (célula de outro
#     produto); a peça recebe a baixa (conclusão); efeitos da bipagem: a saída de materiais no Compras na 1ª etapa da peça e o
#     ciclo do pedido no Comercial (EMBALADO com o pedido inteiro embalado). Mesma trava por pedido da emissão e do Já cortado;
#     repetir não muda nada. DESFAZER volta EXATAMENTE o que aquela baixa gravou (tabela nova pcp_baixas_manuais, criada no boot;
#     nunca a etapa da bipagem nem a do Já cortado). Rotas novas: POST /api/pcp/pedido/producao/baixa-embalagem (simular: true =
#     só o resumo), GET ...?pedido= e POST .../:id/desfazer — quem edita a fila ou a bipagem.
#   · ROTEIRO DE PRODUÇÃO (aviso, sem mudar cadastro): a Estrutura com dependência circular (no cadastro de 04/12, 26 das 34:
#     "Corte Perfil depende de Corte Tecido RL" e o contrário), setor que não existe ou que não chega à Embalagem — aviso na
#     Visão geral do pedido afetado (o que fazer em PCP → Estrutura do Produto → Roteiro) e a lista nesta conferência
#     (server/bin/conferir-roteiros.js, só lê).
#   · API (aditivo): o lote ganha `falta`, `roteiro_producao` e `baixas_embalagem` no fim; o resto da resposta é byte a byte o de
#     antes (a bipagem foi só reorganizada: `bipagem-efeitos.js`). Não muda preço, consumo, plano emitido nem etiquetas. npm test 395.
#   CUMULATIVO sobre a 2026.12.15a (aplicar-rodadas-so-o-que-falta.sh — em produção desde 15/12/2026 14:26): depois do git pull
#   o aplicar-rodadas-so-o-que-falta.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-proximo-corte-e-previsao.sh
#
# ── cumulativo: o cabeçalho do aplicar-rodadas-so-o-que-falta.sh ──
# Deploy — AS RODADAS SÓ DO QUE FALTA CORTAR + CADA RODADA FECHA AS SUAS BARRAS (15/12/2026, versão 2026.12.15a).
#   Relato do cliente (15/12), no "2 Corte dos perfis" do PED-2026/0025: "a sequência do corte está embaralhada em algumas rodadas
#   e a rodada 4 não está aparecendo" e "o que já foi cortado não deve entrar nas rodadas". Apurado (réplica com o estado de
#   produção do pedido): (a) no "Replanejar só os perfis" a rodada que o papel do tecido numerava ficava na lista mesmo sem nada a
#   cortar: os documentos pulavam o nº dela (RODADA 1…6 e depois RODADA 8 de 8) e as etiquetas contavam outro total; (b) casados
#   com o tecido, as barras de TODAS as rodadas eram encaixadas numa sequência só: a barra do fim de uma rodada levava peças da
#   rodada seguinte (e os "rolos à frente" puxavam peças de outra rodada) — a mesma peça saía em rodadas diferentes conforme o
#   perfil; e, com "mostrar tudo", as barras já cortadas ficavam no meio das novas.
#   · AS RODADAS CONTAM SÓ O QUE FALTA CORTAR (tecido e perfis): a rodada que ficou sem nada a cortar sai e as outras são
#     renumeradas 1, 2, 3… sem buraco — o MESMO nº no Corte do tecido, no Corte dos perfis, na Separação, na Visão geral, na
#     Montagem e nas etiquetas; toda rodada com corte aparece (a que não tem perfil diz "SEM PERFIL" e fecha a rodada). A parte
#     com o corte todo feito não ocupa rodada ("Já cortada"). O já cortado fica FORA das rodadas: com "imprimir só o que falta"
#     some; sem a caixa, vai num bloco JÁ CORTADO no fim do documento (nunca no meio das rodadas).
#   · CADA RODADA FECHA AS SUAS BARRAS (perfis casados): dentro da rodada, a sequência do corte do tecido (rolo → faixa → peça), a
#     cabeça da peça (bandô, trilho plus, tubo) puxando os demais perfis dela, como na 2026.12.14a; nenhuma barra leva peça de
#     outra rodada e os "rolos à frente" só valem dentro da rodada — a peça tem todos os perfis na rodada do tecido dela. As barras
#     já cortadas vêm à parte, com o nº do papel; as novas usam os números livres, crescendo na ordem impressa (nunca repetem o nº
#     de uma barra cortada). Custa poucas barras (a última de cada rodada fecha antes): PED-2026/0025, "só os perfis", +4 a +7
#     barras a cortar conforme a ordem dos Parâmetros; o que sobra volta ao estoque como sobra (≥ a mínima), o retalho não sobe.
#   · Conferência: "Conferir com o plano de agora" diz "A NUMERAÇÃO DAS RODADAS mudou — agora N rodada(s), o papel tem M (PARTE x:
#     rodada a → rodada b …)" e o "Replanejar só os perfis" avisa para reimprimir o Corte do tecido junto com o dos perfis.
#   · API (aditivo): `rodadas[].numero` (o nº do papel; null = nada a cortar), `partes[].cortada_na_rodada` null = já cortada,
#     `partes[].corte` só com o que falta. O plano EMITIDO antes desta versão segue com a numeração de então até reemitir.
#   Sem migration; não muda preço, consumo de tecido nem o tecido emitido (o "só os perfis" segue com o tecido do papel); a compra
#   dos perfis acompanha as barras. npm test 365.
#   CUMULATIVO sobre a 2026.12.14d (aplicar-ficha-de-instalacao-cliente.sh, que leva a 14c — em produção desde 14/12/2026 20:47):
#   depois do git pull o aplicar-ficha-de-instalacao-cliente.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-rodadas-so-o-que-falta.sh
#
# ── cumulativo: o cabeçalho do aplicar-ficha-de-instalacao-cliente.sh ──
# Deploy — FICHA DE INSTALAÇÃO: O CLIENTE E O ENDEREÇO DA INSTALAÇÃO NO DOCUMENTO 4 (14/12/2026, versão 2026.12.14d).
#   Pedido do cliente (14/12), logo depois de aprovar a ficha de instalação (2026.12.14c): "esqueci de pedir uma coisa, na
#   instalação, precisa ter os dados completos do cliente, endereço de instalação e etc". Apurado: o documento 4 só tinha o
#   nome do cliente (o que a liberação guardou) no cabeçalho; o endereço, os telefones e o contato moram no Comercial.
#   · Lote de produção → 4 · Entrega e instalação: logo depois do bloco de identificação, na 1ª folha (também ao imprimir uma
#     parte só), o quadro "CLIENTE E ENDEREÇO DA INSTALAÇÃO": nome (e nome fantasia), CPF/CNPJ, telefone e alternativo,
#     e-mail, o CONTATO no local (nome, cargo, celular, e-mail), o ENDEREÇO DA INSTALAÇÃO — o "outro endereço de entrega"
#     informado no pedido ou, sem ele, o do cadastro do cliente (a regra do PDF do pedido do Comercial), dizendo de onde
#     veio —, o empreendimento e a unidade com o endereço dele, o consultor, a entrega prometida e as observações do pedido.
#     Campo vazio, zero ou cru não sai.
#   · Os dados vêm do Comercial NA HORA (GET /pedidos/:id — a chamada da liberação, X-Service-Key): timeout de 3 s, cache de
#     60 s por pedido (a falha, 15 s); NADA é gravado no banco da Fábrica. Comercial fora do ar, sem a chave, ou pedido sem
#     vínculo (manual/legado): o documento sai assim mesmo, com o nome, a entrega e as observações guardados e a linha
#     "Dados completos do cliente indisponíveis agora — confira o endereço no pedido antes de sair".
#   · API (aditivo): GET /api/pcp/pedido/producao ganha `cliente_instalacao` — fora do retrato do plano ("Conferir com o plano
#     de agora" não muda); o resto da resposta é byte a byte o da 14c.
#   Sem migration; nenhum outro módulo muda (sem deploy do Comercial). Não muda preço, plano, consumo nem etiquetas. npm test 357.
#   CUMULATIVO sobre a 2026.12.14c (aplicar-ficha-de-instalacao.sh, que leva a 14b — em produção desde 14/12/2026 20:25):
#   depois do git pull o aplicar-ficha-de-instalacao.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-ficha-de-instalacao-cliente.sh
#
# ── cumulativo: o cabeçalho do aplicar-ficha-de-instalacao.sh ──
# Deploy — FICHA DE INSTALAÇÃO PARA IMPRIMIR: A ESPECIFICAÇÃO COMPLETA DE CADA PEÇA NO DOCUMENTO 4 (14/12/2026, versão 2026.12.14c).
#   Pedido do cliente (08/12): "Preciso corrigir o documento que é gerado para a instalação pois só está as informações básicas
#   das peças lá e preciso das informações completas de cada produto." — e (14/12): "agora da ficha de instalação preciso
#   finalizar o layout para imprimir o quanto antes". Apurado: o 4 · Entrega e instalação do lote mostrava produto, coleção,
#   cor, acabamento e só "lado"/"janela"; a altura do comando, o local e o tipo do local de instalação, o enrolamento, as cores,
#   as opções do Motor de cálculo (motor/controle, bandô, cortina…) e a observação da peça ficavam de fora.
#   · Lote de produção → 4 · Entrega e instalação: acima de cada grupo de peças seguidas iguais, a linha com TUDO o que a venda
#     preencheu — tecido, acionamento, as opções do Motor com o NOME (motor, controle, trilho plus, tubo equiparado, perfil de
#     afastamento, abas/revestimento do bandô, cortina, PH 50mm, Celular, painel), acabamento, cor do perfil, os campos do
#     formulário do Comercial (janela, lado e altura do comando, enrolamento, local e tipo do local de instalação, cor dos
#     componentes…), as medidas digitadas no PCP e a observação da peça numa linha própria ("Obs.: …").
#   · LAYOUT para imprimir (decisão conservadora): campo vazio ou ZERO não sai ("Afastamento: 0", "0,00"); Sim/Não com
#     maiúscula; nenhum código ou "true" cru; cada "rótulo: valor" inteiro numa linha, o valor em preto; o cômodo (ou o pedaço
#     dele que cabe numa folha) com a especificação nunca se divide entre duas folhas; cabeçalho e rodapé de cada folha no
#     padrão dos documentos do lote.
#   · API (aditivo): GET /api/pcp/pedido/producao — cada peça ganha `especificacao` [{rotulo, texto, destaque?}], calculada NA
#     HORA pelo item (vale também para o plano JÁ emitido, sem reemitir); fora do retrato do plano: "Conferir com o plano de
#     agora" não muda. Os nomes das opções vêm do Núcleo (/catalogo/motores, acionamentos, cortina, celular, ph50 — as listas
#     do PDF do Comercial); Núcleo fora = a opção que só tem código não sai (nunca o código).
#   Sem migration; não muda preço, plano de corte, consumo, etiquetas nem o plano emitido. npm test 342.
#   CUMULATIVO sobre a 2026.12.14b (em produção desde 14/12/2026 20:25): depois do git pull o aplicar-etiquetas-so-o-que-falta.sh
#   aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-ficha-de-instalacao.sh
#
# ── cumulativo: o cabeçalho do aplicar-etiquetas-so-o-que-falta.sh ──
# Deploy — ETIQUETAS: IMPRIMIR SÓ AS PEÇAS QUE AINDA NÃO FORAM BAIXADAS NO SETOR (14/12/2026, versão 2026.12.14b).
#   Pedido do cliente (14/12): "na impressão das etiquetas, imprimir somente as que não foram baixadas na produção dos planos
#   de corte". Apurado: a aba Etiquetas imprimia todas as peças do pedido (ou da parte, rolo, item…), inclusive as que já
#   tinham o corte baixado — a baixa do corte do lote ("Já cortado") e a bipagem do fim gravam a etapa CONCLUÍDA no setor
#   (pcp_peca_etapas.fim), mas a impressão não olhava para ela (PED-2026/0025: 156 peças já baixadas no Corte Perfil).
#   · Aba Etiquetas → "Imprimir só uma parte" → caixa nova "só as peças que ainda não foram baixadas neste setor"
#     (desmarcada = tudo como antes): em CADA setor fica de fora a peça que já tem a etapa concluída NAQUELE setor; combina
#     com parte, ambiente, rolo, rodada, item, busca e "só as que ainda não têm etiqueta". A numeração é a da impressão
#     completa (037/350, rolo · faixa) e imprimir a seleção NÃO emite plano. Cada setor diz quantas peças já foram baixadas
#     nele; a lista "Ver a lista das peças" ganhou a coluna "Baixa neste setor".
#   · API (aditivo): POST /api/pcp/etiquetas/imprimir aceita selecao.nao_baixadas (true/false; outro valor = 422) e devolve
#     selecao.ja_baixadas (só com a caixa); GET /api/pcp/etiquetas/dados traz "baixada" em cada etiqueta. Sem a caixa, as
#     respostas da impressão e o histórico são byte a byte os da 2026.12.14a.
#   Sem migration; não muda preço, plano, consumo nem o plano emitido. npm test 324.
#   CUMULATIVO sobre a 2026.12.14a (em produção desde 14/12/2026 17:03): depois do git pull o aplicar-corte-na-ordem-do-tecido.sh
#   aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-etiquetas-so-o-que-falta.sh
#
# ── cumulativo: o cabeçalho do aplicar-corte-na-ordem-do-tecido.sh ──
# Deploy — O CORTE NA ORDEM DO TECIDO + IMPRIMIR SÓ O QUE FALTA (14/12/2026, versão 2026.12.14a).
#   Pedido do cliente (14/12), com o PED-2026/0025 (rolos R-0006 e R-0019 e as rodadas 1 e 2 dos perfis já cortados): "gerar o
#   plano para impressão somente do que falta e, em vez de rodadas, sair na sequência de corte dos rolos, lembrando do corte das
#   cabeças das peças: se bandô, os demais perfis seguem a sequência; se trilho plus, os demais seguem (...) preciso
#   prioritariamente gerar o novo plano de corte com a sequência dos tecidos para descer para a produção e conseguir casar as
#   peças". Apurado (réplica com o estado de produção do pedido): o Corte do tecido e o Corte dos perfis imprimiam também o JÁ
#   CORTADO (as 13 faixas de R-0006/R-0019 e as 135 barras); e, casados com o tecido, os perfis saíam rolo a rolo no melhor
#   encaixe do perfil de cima, com peças adiantadas de até 3 rolos à frente — só 15 de ~190 peças na posição em que saem do tecido.
#   · SÓ O QUE FALTA (sempre, no Corte do tecido e no Corte dos perfis): o rolo, a faixa e a barra já cortados saem do papel e
#     uma nota diz o que ficou de fora; a caixa "imprimir só o que falta" (não sai no papel) mostra tudo de novo. Sem nada
#     cortado, o documento é o de antes, byte a byte.
#   · NA ORDEM EXATA DO TECIDO (Parâmetros → "A ordem das peças nos perfis casados" = "Na ordem EXATA do Corte do tecido"; o
#     padrão "Por rolo" é o de antes): em TODOS os perfis as peças saem na ordem em que saem dos rolos — rolo, faixa, peça —, a
#     cabeça de cada peça (bandô, trilho plus ou tubo) e os demais perfis dela na mesma posição, sem adiantar peça de outro rolo.
#     `perfis_casados_ordem: 'rolo' | 'tecido'` (422 com outro valor); o lote diz `perfis_casados.ordem: 'tecido'`. Custa poucas
#     barras (PED-2026/0025: 185 a cortar contra 181).
#   Leva junto, ainda não aplicados: a SOBRA MÍNIMA E A PERDA TOLERÁVEL POR PERFIL (12/12, a "2026.12.12c") e o REPLANEJAR
#   DEPOIS DO JÁ CORTADO (14/12, T1a/T1b: a reserva só do que falta, a chave do rolo a comprar com o tecido, a baixa do corte com
#   a versão e só as mudanças, liberar o que foi marcado errado, as barras cortadas no nº do papel e no material de agora, o "só
#   os perfis" com o tecido emitido). Tabela nova no boot: pcp_tecido_descontado. Não muda preço. npm test 318.
#   CUMULATIVO sobre a 2026.12.12b (em produção desde 12/12/2026 18:59): depois do git pull o aplicar-perfis-casados-revisao.sh
#   aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-corte-na-ordem-do-tecido.sh
#
# ── cumulativo: o cabeçalho do aplicar-perfis-casados-revisao.sh ──
# Deploy — REVISÃO DOS PERFIS CASADOS COM O TECIDO (12/12/2026, versão 2026.12.12b).
#   A revisão adversarial da 2026.12.12a (feita enquanto ela ia ao ar, 12:01) — baterias de 220 + 3 × 200 pedidos sintéticos
#   no formato do PED-2026/0025, cada um com o ciclo do cliente (v12 → baixa por rolo e por barra → só os perfis → baixa → só
#   os perfis), e o e2e no banco da réplica (emissão pelo código anterior, baixa e "Replanejar só os perfis"). No modo POR
#   PARTES (o do PED-2026/0025) a sequência e as barras cortadas saíram certas; corrigido nesta versão:
#   · RODADA DO TECIDO JÁ CORTADO: com TODOS os rolos de uma rodada cortados, as barras das peças desses rolos saíam com a
#     rodada SEGUINTE (o "FIM DA RODADA" não liberava a parte delas; a ordem das barras era a certa). Agora a rodada atual
#     conta também as peças do tecido cortado (`perfis_casados.rodada_atual`). TRANSIÇÃO: plano emitido pela 12a com esse
#     rótulo e barras dele já cortadas — replanejado agora, a barra cortada do tecido cortado volta à rodada dos rolos dela,
#     sem mudar de nº (antes mudava em 75 de 78 casos simulados).
#   · SEQUÊNCIA "PEDIDO INTEIRO" (Parâmetros/pedido: sequência do corte = pedido inteiro), casado OU NÃO: o replanejamento
#     com barras já cortadas ordenava as barras pela "rodada" (a menor parte de cada barra — não é a ordem do corte): as
#     cortadas mudavam de nº e as novas perdiam a MESMA sequência entre os perfis (51 de 60 pedidos simulados; o defeito
#     vinha do "Já cortado" de 11/12). Agora: as já cortadas primeiro, na ordem e no nº do plano emitido; as novas na ordem do
#     plano. Tudo cortado = o plano emitido, barra a barra.
#   · "REPLANEJAR SÓ OS PERFIS" com a ORDEM DAS PARTES (ou a sequência do corte) mudada depois da emissão: o tecido copiado
#     da emissão tinha as rodadas da ordem antiga e o resto do documento as da nova (o Corte do tecido impresso não bateria
#     com o dos perfis). Agora 409 `tecido_nao_serve` com `dados.ordem_mudou: true` — volte a ordem como estava ou
#     replaneje o pedido inteiro (Conferir com o plano de agora → Reemitir).
#   Sem migration; não muda preço, o tecido emitido nem o consumo. Testes: npm test 276 (perfis-casados: 12).
#   CUMULATIVO: leva a 2026.12.12a (em produção desde 12/12/2026 12:01) e tudo o que ela levava; depois do git pull o
#   aplicar-perfis-casados.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-perfis-casados-revisao.sh
#
# ── cumulativo: o cabeçalho do aplicar-perfis-casados.sh ──
# Deploy — OS PERFIS CASADOS COM O TECIDO + BAIXA POR ROLO E POR BARRA + REPLANEJAR SÓ OS PERFIS (12/12/2026, versão 2026.12.12a).
#   Relato do cliente (12/12), com o PED-2026/0025 (fotos das fichas e o PDF do Corte do tecido v12): "tivemos uma falta de
#   «casamento» entre o corte de tecidos e o corte dos perfis de alumínio (…) duas fichas concluídas de corte de tecido, rolo 19
#   e rolo 6 (…) se os perfis não estiverem cortados a montagem não consegue montar a peça cortada pelo tecido. preciso
#   primeiro dar baixa nessas peças já produzidas (…) e replanejar o corte dos perfis para casar com o corte dos tecidos (…)
#   os perfis já cortados se mantêm inalterados (…) e replaneja o restante". Apurado: no plano emitido o tecido sai rolo a
#   rolo (plano por rolo físico do Núcleo) e os perfis na sequência do perfil de cima (o melhor encaixe do Bandô Vision): das
#   32 peças com o tecido cortado (R-0006, R-0019) só 8 tinham os perfis nas barras 1–14 já cortadas.
#   · PERFIS CASADOS COM O TECIDO (padrão ligado; Parâmetros → "PERFIS CASADOS COM O TECIDO" e "Rolos à frente que podem
#     completar a barra", padrão 3): as barras de todos os perfis seguem a ORDEM DO CORTE DO TECIDO — rodada → rolo → faixa
#     → peça; as peças com o tecido JÁ CORTADO e os perfis por cortar vêm primeiro; dentro de cada rolo o melhor encaixe do
#     perfil de cima (medidas iguais juntas); a sobra de uma barra só leva peças de até N rolos À FRENTE (nunca deixa peça
#     para depois do rolo dela); a MESMA sequência em todos os perfis (contrato de 09/12). Ligado, a ordem para a serra não se
#     aplica. Cada barra diz o rolo (`barras[].tecido`; divisória no documento); o lote ganhou `perfis_casados` (barras ×
#     sem casar) e `tecido_mantido`. Medido (PED-2026/0025 reconstruído do PDF): ~317 barras contra 311 (+2%); cada rolo de
#     tecido libera a montagem com ~5 barras de Bandô Vision cortadas (com a sequência de hoje, de 24 a 77).
#   · BAIXA POR ROLO E POR BARRA (Visão geral → Já cortado): no tecido, os ROLOS cortados (o rolo inteiro); nos perfis, as
#     BARRAS de cada perfil ("1 a 14, 16" — os números do Corte dos perfis da versão em vigor). A peça só tem baixa nos perfis
#     com TODAS as barras dela cortadas; a reemissão trava exatamente essas barras e faixas. 422 fora do plano em vigor.
#   · REPLANEJAR SÓ OS PERFIS (Visão geral): o plano de agora com o TECIDO DA EMISSÃO, inteiro (o Núcleo não replaneja rolo
#     nenhum; rolos, faixas e cortes iguais ao papel da bancada) — só as barras são refeitas, as cortadas ficam.
#     `GET /pedido/producao?ao_vivo=1&manter_tecido=1` · `POST /pedido/producao/emitir {manter_tecido: true}`; 409
#     `tecido_nao_serve` (o pedido mudou depois da emissão: peça entrou/saiu, medida, coleção, cor) e `sem_plano_emitido`.
#   Sem migration (as chaves novas vivem no `producao_cfg`; ausentes = o padrão do código). Não muda preço nem o tecido emitido.
#   CUMULATIVO: leva a BAIXA DO CORTE (2026.12.11c, commit 4fe50ef — ainda não aplicada); depois do git pull o
#   aplicar-baixa-do-corte.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-perfis-casados.sh
#
# ── cumulativo: o cabeçalho do aplicar-baixa-do-corte.sh ──
# Deploy — JÁ CORTADO: A BAIXA DO CORTE NO TECIDO E NOS PERFIS (11/12/2026, versão 2026.12.11c).
#   Relato do cliente (11/12): "o já cortado está aparecendo de todos, mas tem corte de tecido e tem corte de perfil, preciso
#   fazer isso em cada um, pois são setores diferentes; além do mais, na parte da montagem fica aparecendo «aguarda o corte» —
#   como vou dar baixa no corte do tecido e do perfil?". Apurado: o "Já cortado" de 11/12 só servia ao replanejamento (não
#   registrava nada no setor) e, no cadastro de produção (retrato de 04/12), o roteiro das Estruturas de rolô/romana/painel tem
#   «Corte Perfil depende de Corte Tecido RL» e o inverso — a bipagem dos dois cortes é sempre recusada; e o roteiro delas não
#   tem Montagem/Fechamento/Embalagem (a bipagem desses setores também é recusada).
#   · Visão geral → "Já cortado — dar baixa no corte": dois blocos, 1 CORTE DO TECIDO e 2 CORTE DOS PERFIS, cada um com as
#     rodadas (quantas peças já têm baixa) e o campo das peças (código da etiqueta). Gravar registra a etapa (início e fim) no
#     SETOR DE CORTE de cada peça — Corte Tecido RL / Corte Perfil, pelo roteiro (célula: só com os dois cortados) — sem seguir a
#     dependência do roteiro (registra o que já aconteceu): a montagem da parte libera quando o tecido E os perfis dela têm
#     baixa. A rodada dos perfis dá baixa na peça quando TODAS as barras dela estão nas rodadas marcadas. Desmarcar desfaz só a
#     baixa feita ali (a bipada fica; peça que já seguiu adiante não volta). A 1ª etapa da peça avisa o Compras (baixa de
#     materiais) e o ciclo do pedido (EM_PRODUCAO), como a 1ª bipagem; o status do item acompanha (sem voltar quem já seguiu).
#   · Replanejar: o tecido marcado trava só as faixas e os perfis só as barras; a peça com o corte REGISTRADO no setor
#     (bipagem ou baixa) também trava (`travadoDoPlano(…, porCoisa)`). As marcas antigas (as duas coisas juntas) seguem valendo.
#   · Banco (no boot): `pcp_pedido_info.corte_feito` (as marcas da versão em vigor) e `pcp_peca_etapas.inicio_manual/fim_manual`.
#     Rotas `GET|PUT /api/pcp/pedido/producao/corte-feito` (PUT: fila:editar ou bipagem:editar; `simular`); o `GET
#     /pedido/producao` ganhou `corte_feito`. Não muda preço, plano emitido nem consumo.
#   Cumulativo sobre os perfis sem retalho (2026.12.11b, em produção desde 11/12/2026): depois do git pull o
#   aplicar-perfis-sem-retalho.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-baixa-do-corte.sh
# ── cumulativo: o cabeçalho do aplicar-perfis-sem-retalho.sh ──
# Deploy — CORTE DOS PERFIS: SOBRA MÍNIMA (sem retalho) + A SEQUÊNCIA PELO PERFIL DE CIMA + TRAVA DO CORTE COMEÇADO +
#   JÁ CORTADO: REPLANEJAR SÓ O QUE FALTA (11/12/2026, versão 2026.12.11b).
#   (1) SEQUÊNCIA (pedido do cliente 11/12: "é o perfil que fica lá em cima que deve ser seguido: bandô vision ou trilho plus
#   e, caso a peça não tenha nenhum dos dois, a ordem do tubo"): o parâmetro "Perfis que dão a sequência" aceita uma LISTA em
#   ordem de prioridade (`niveisDaSequencia`); o boot converte uma vez «Bandô Vision» → «Bandô Vision, Trilho Plus, Tubo»
#   (marca `migracao_perfil_guia_topo`). (2) TRAVA DO CORTE COMEÇADO (trazida da conversa de 08/12): reemitir com o corte do
#   tecido começado e o plano dos rolos mudando = 409 `corte_iniciado` (o administrador força). (3) JÁ CORTADO (pedido do
#   cliente 11/12: "se no meio de uma rodada tiver um problema, preciso marcar as peças que já foram cortadas, e a rodada ser
#   recalculada sem alterar as peças que já foram cortadas"): Visão geral → "Já cortado" (rodadas e peças pelo código da
#   etiqueta; `PUT /api/pcp/pedido/producao/cortado`; coluna `pcp_pedido_info.cortado`, criada no boot); na reemissão as
#   barras de perfil e as faixas de tecido dessas peças ficam como foram cortadas (`travadoDoPlano`) e o Núcleo replaneja só o
#   tecido do que falta, nos rolos com o que sobrou deles. A peça já cortada não conta para a trava.
#   (4) ORDEM PARA A SERRA (pedido do cliente 11/12: "na serra de corte, quanto mais medidas iguais na sequência mais rápido
#   serão os cortes, por mais que haja um pouco mais de perda"): em cada rodada as peças saem em ordem de medida e todos os
#   perfis cortam nessa ordem — medidas iguais seguidas (a mesma sequência das peças continua). Vale quando as barras a mais
#   ficam até o limite dos Parâmetros (`perfis_serra_limite_pct`, padrão 10%); acima dele, as MESMAS barras do plano de menor
#   consumo reordenadas para a serra. Medido (350 peças): prédio com medidas repetidas ~800 → ~400 trocas de medida (+8% de
#   barras); obra com 6 medidas ~900 → ~150 (+10%); casa sem repetição +17% (acima do limite: fica o reordenado).
# ── e a sobra mínima: ──
#   CORTE DOS PERFIS: SOBRA MÍNIMA — O PLANO EVITA RETALHO, SEM BARRA A MAIS.
#   Relato do cliente (10/12): "preciso ajustar uma coisa no plano de corte de perfil, uma sobra mínima do perfil, tivemos
#   muita perda." Decisão dele: SEM aumentar o número de barras, o plano arruma os cortes para que cada sobra seja quase
#   zero ou de pelo menos a SOBRA MÍNIMA (um pedaço que volta ao estoque) — também nos perfis que seguem a sequência do bandô.
#   · server/src/producao.js: `semRetalhoNasBarras` (troca cortes entre as barras do melhor encaixe — 1 por 0, 1 por 1, 2 por
#     1 — enquanto o número de barras não sobe e o retalho desce; limite de trabalho contado, resultado reproduzível) e
#     `encaixarNaSequenciaSemRetalho` (a MESMA ordem das peças; a conta escolhe onde cada barra fecha: menos barras, depois
#     menos retalho — o ótimo para a ordem, provado por força bruta). No lote a guia é simulada com e sem a arrumação e fica
#     a que dá menos barras e, no empate, menos retalho; chaves novas `retalho_dos_perfis {ligado, sobra_minima_cm,
#     retalho_m, retalho_sem_m, barras, barras_sem}` e `perfis[].retalho_m`.
#   · Parâmetro `perfis_evita_retalho` (padrão LIGADO; 422 se não for true/false) — Planejado × consumido → Parâmetros →
#     "O plano de corte dos perfis EVITA RETALHO", ao lado da "Sobra mínima de perfil (cm)" (padrão 50; zero = desliga).
#   · Corte dos perfis: o quadro "SOBRA MÍNIMA" diz o retalho do plano e o que seria sem a arrumação.
#   Não muda preço, nem o corte de cada peça, nem o tecido. Plano JÁ EMITIDO não muda sozinho ("Conferir com o plano de
#   agora" acusa "as mesmas barras, com os cortes em outra ordem") — NÃO reemita pedido cujos perfis já foram cortados.
#   ⚠ Nos perfis que SEGUEM a sequência o ganho é pequeno: a ordem das peças é fixa (cada barra repete as peças da barra do
#   bandô, cada corte alguns cm menor) — o retalho deles vem da própria sequência.
#   Cumulativo sobre os rolos escolhidos à mão (2026.12.10a, em produção desde 10/12/2026 21:28): depois do git pull o
#   aplicar-divisao-livre.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-perfis-sem-retalho.sh
#
# ── a entrega anterior (2026.12.10a), que este script também leva ─────────────────────────────────────────────────
# — CORTE DO TECIDO: OS ROLOS DO ESTOQUE ESCOLHIDOS À MÃO PARA QUALQUER PEÇA (10/12/2026, versão 2026.12.10a).
#   Pedido do cliente (10/12): "no planejamento de corte de tecido, preciso ter a autonomia de fazer o encaixe dos cortes
#   dentro dos rolos livremente (...) os rolos que não são iguais geram um alerta mas não impede a seleção manual do que vai
#   cortar aonde (...) hoje só habilita em um ambiente, preciso que seja em todos" — ex.: um rolo de 2 m quase sem uso,
#   parado no estoque desde o começo do ano, que ele quer gastar. Até aqui a divisão à mão (07/12) só abria para o cômodo
#   MAIOR que um rolo e só entre rolos IGUAIS da mesma largura (o servidor recusava o resto com 422). O que entra:
#   · Lote de produção → Corte do tecido → quadro "ROLOS DO ESTOQUE" → "Escolher à mão o rolo das peças — tecido": TODAS as
#     peças do tecido, onde o plano as põe hoje, e TODOS os rolos do estoque desse tecido (coleção · cor), de qualquer
#     largura, mais a coluna AUTOMÁTICO; arrastar/marcar as peças (ou o cômodo inteiro de um rolo) e gravar. Só as peças
#     MEXIDAS ficam no rolo escolhido; as outras seguem o plano automático. O quadro "Cômodos maiores que um rolo" abre o
#     mesmo editor só com o cômodo (como em 07/12: grava todas as peças dele);
#   · AVISO, nunca bloqueio: cômodo em rolos que não são iguais (outro grupo, sem grupo ou outra largura), peça mais larga
#     que o rolo, rolo sem espaço (estimativa). O servidor (PUT /api/pcp/tecido/divisao) deixa de recusar com 422 rolos não
#     iguais e de larguras diferentes e devolve `avisos`; continua recusando (409) a peça num rolo de OUTRO tecido e rolo
#     que não está disponível. O que o plano (Núcleo v14.106, sem deploy) não conseguir respeitar volta ao automático, com o
#     aviso "Divisão à mão" de sempre.
#   Não muda preço; muda o plano de corte do tecido só do pedido em que o PCP escolher rolos à mão. Sem migration. Plano
#   JÁ EMITIDO: depois de gravar, Conferir com o plano de agora → Reemitir (as reservas dos rolos são refeitas).
#   Cumulativo sobre a quebra entre os perfis + resumo por rodada (2026.12.09e — se ainda não foi aplicada, vai junto) e os
#   perfis na mesma sequência (2026.12.09d, em produção desde 09/12/2026 16:17): depois do git pull o
#   aplicar-perfis-resumo-rodada.sh aborta na guarda da versão e aponta este.
# ── a entrega anterior (2026.12.09e), que este script também leva ─────────────────────────────────────────────────
# Deploy — CORTE DOS PERFIS: A QUEBRA DE PÁGINA ENTRE UM PERFIL E OUTRO + RESUMO POR RODADA E POR PERFIL (09/12/2026, versão 2026.12.09e).
#   Pedido do cliente (09/12): "a quebra de página do layout das rodadas do corte de perfil dentro do lote de produção,
#   preciso que esteja entre um perfil e outro, fora que seria melhor ter um resumo por rodada e por perfil para as
#   contabilizações de barras, metros e etc." Até aqui só a RODADA começava numa folha nova; dentro dela a folha virava no
#   meio das barras de um perfil. O que entra (só a página do lote — producao.js/producao.html; nada no servidor muda):
#   · cada perfil da rodada (e do pedido inteiro) é um bloco que não se divide na folha: a quebra cai ENTRE um perfil e
#     outro; o perfil que não cabe no resto da folha começa numa folha nova (o maior que uma folha segue na seguinte);
#   · embaixo do nome de cada perfil, na rodada: barras, cortes, peças, metros cortados de quantos metros de barra, sobra
#     (e retalhos) e aproveitamento;
#   · no início de cada rodada, o RESUMO DA RODADA por perfil (barras e os números delas, cortes, peças, metros cortados,
#     metros de barra, sobra, aproveitamento, total);
#   · no resumo do documento, o RESUMO POR RODADA (totais de cada rodada e o que ela libera) e a tabela BARRAS DE CADA
#     PERFIL EM CADA RODADA (barras e metros cortados, com os totais).
#   Não muda preço, plano, barras, consumo nem as etiquetas: só o papel. Sem migration; plano emitido não precisa ser
#   reemitido (a página monta o documento a cada abertura — basta reimprimir). Cumulativo sobre os PERFIS NA MESMA
#   SEQUÊNCIA (2026.12.09d, em produção desde 09/12/2026 16:17): depois do git pull o aplicar-perfis-mesma-sequencia.sh
#   aborta na guarda da versão e aponta este.
#
# ── a entrega anterior (2026.12.09d), que este script também leva ─────────────────────────────────────────────────────
# Deploy — CORTE DOS PERFIS: OS CORTES DA MESMA PEÇA NA MESMA SEQUÊNCIA EM TODOS OS PERFIS (09/12/2026, versão 2026.12.09d).
#   Pedido do cliente (09/12), com o PED-2026/0025: "nas rodadas não está casando os perfis — o corte precisa estar na
#   sequência; base duo e rolete da base duo da mesma peça devem estar na sequência quando forem cortadas, senão não casa no
#   corte de perfil (...) quando cortar o bandô da peça PP89-1, quando for cortar o tubo, a base duo e o rolete devem estar na
#   mesma sequência do bandô, pois compõe a mesma peça (...) em resumo, se são cortes do mesmo produto devem sair juntos na
#   mesma sequência". Até aqui cada perfil tinha o seu melhor encaixe (o maior corte primeiro, na primeira barra em que
#   coubesse): a ordem das peças no bandô não era a do tubo, nem a da base, nem a do rolete. O que entra:
#   · o PERFIL-GUIA fica com o melhor encaixe de sempre; os OUTROS perfis seguem a ORDEM DAS PEÇAS dele, rodada por rodada (a
#     peça da 1ª barra do bandô sai nas primeiras barras do tubo, da base e do rolete; a peça sem corte da guia entra no fim
#     da rodada da parte dela). A guia: a escolhida nos Parâmetros — este deploy grava UMA vez «Bandô Vision» (o pedido do
#     cliente: "na mesma sequência do bandô"), só onde os parâmetros ainda não têm a chave —; o pedido que não tem o perfil
#     escolhido usa o AUTOMÁTICO = o perfil que custa menos barras a mais (cada um é simulado como guia);
#   · na ordem fixa, cada perfil usa o MENOR número de barras possível (a próxima peça vai na barra aberta se couber; o resto
#     de uma emenda também); custa algumas barras a mais que o melhor encaixe de cada um — réplica, PED-2026/1348: sem margens
#     297 × 288 (guia Bandô Vision, que é também a automática); com as margens de PRODUÇÃO (5 cm de ponta, 4 mm de serra)
#     321 × 299 pelo Bandô Vision — o automático escolheria a «Base Sheer (Duo)», 310 × 299. O documento diz quantas e elas
#     já estão na lista de compra;
#   · Corte dos perfis: a guia sai primeiro em cada rodada, cada perfil diz "dá a sequência das peças" ou "na sequência de
#     «Bandô Vision»", o COMO FAZER começa pela guia e o quadro A SEQUÊNCIA diz o custo; as ETIQUETAS do corte dos perfis
#     seguem a mesma ordem;
#   · Parâmetros (Planejado × consumido → Parâmetros → Cortes): "Os cortes da mesma peça na MESMA SEQUÊNCIA em todos os
#     perfis" (ligado por padrão) e "Perfil que dá a sequência" (Automático = o que custa menos barras a mais); desligado =
#     cada perfil no seu melhor encaixe, como até hoje. O plano emitido no modo compatível (implantação) segue sem a regra;
#   · lote: perfis[].guia_da_sequencia / segue_sequencia / barras_no_melhor_encaixe e sequencia_dos_perfis {ligada, guia,
#     origem, perfis_que_seguem, barras_a_mais} (chaves aditivas); a conferência com a lista do Núcleo compara o melhor
#     encaixe; node bin/conferir-lista-materiais.js --lote diz a guia e o custo.
#   Não muda preço nem o consumo de tecido; muda a ORDEM dos cortes de perfil e o número de barras dos perfis que seguem.
#   Plano JÁ EMITIDO não muda sozinho: Conferir com o plano de agora → Reemitir. Migração no boot (uma vez, marca
#   pcp_config.migracao_perfil_guia_bando): perfil_guia = «Bandô Vision» em pcp_config.producao_cfg quando a chave não existe
#   (a escolha feita na tela fica). Cumulativo sobre as ETIQUETAS POR RODADA (2026.12.09c, em produção desde 09/12/2026
#   13:56): depois do git pull o aplicar-etiquetas-rodada.sh aborta na guarda da versão e aponta este.
#
# ── a entrega anterior (2026.12.09c), que este script também leva ─────────────────────────────────────────────────────
# Deploy — ETIQUETAS: FILTRO POR RODADA DO CORTE DOS PERFIS (09/12/2026, versão 2026.12.09c).
#   Pedido do cliente (09/12): "as etiquetas do corte de perfil não têm o filtro de impressão das rodadas do plano de
#   corte dos perfis, que nem tem do plano do rolo". O que entra: na aba Etiquetas → "Imprimir só uma parte", o filtro
#   "Rodada do corte dos perfis" (Rodada 3 de 8 · libera PARTE 3), ao lado do "Rolo do tecido". A etiqueta da peça entra
#   na rodada da 1ª barra em que ela é cortada — a mesma posição da impressão completa (uma peça cortada em barras de
#   duas rodadas sai na primeira); só aparece em pedido cortado por partes (com rodadas). O servidor leva a rodada em
#   cada etiqueta (GET /api/pcp/etiquetas/dados → rodada_perfis {chave, n, total, libera, nome}, chave aditiva).
#   Não muda preço, plano, consumo nem a numeração das etiquetas; imprimir a seleção não emite o plano (como sempre).
#   Sem migration. Cumulativo sobre a ESTRUTURA DA VENDA (2026.12.09b, em produção desde 09/12/2026 13:33): depois do git pull o aplicar-estrutura-da-venda.sh
#   aborta na guarda da versão e aponta este.
#
# ── a entrega anterior (2026.12.09b), que este script também leva ─────────────────────────────────────────────────────
# Deploy — ACHAR E TROCAR A ESTRUTURA ERRADA DE UM ITEM (09/12/2026, versão 2026.12.09b).
#   Pergunta do cliente (09/12), com o PED-2026/0025 (350 peças, liberado antes das alterações): "como eu encontro em
#   meio a 350 peças quais as peças que foram selecionadas a estrutura errada" — e, em seguida, "são as PP89-1 e PP89-2
#   que estão com a base quadrada baixa sendo que são peças sheers, como faço para verificar a estrutura dessas duas
#   peças para alterar". O lote já CONTAVA as peças cuja Estrutura escolhida no item não é a da venda, mas não dizia
#   quais; e a Fila não achava o item pelo código da etiqueta. O que entra:
#   · Lote de produção → Visão geral → Conferência dos cortes: o quadro "Estrutura escolhida no item diferente da que a
#     venda pede" — por grupo, a Estrutura escolhida, a que a venda pede (a que corresponde à variante do Núcleo), os
#     ITENS e as PEÇAS (código da etiqueta, parte, cômodo), o link "abrir" de cada item e o botão "Usar a da venda" (troca
#     só os itens que ainda estão com a Estrutura de antes — PUT /api/pcp/pedido/producao/estrutura-da-venda, auditado);
#   · Fila de Produção: a busca acha o item pelo código da etiqueta ("PP89-1" ou "PP89" = item 89) e pelo código
#     vinculado; index.html?item=89 abre o "Ver" do item (onde fica a Estrutura do Produto); ?codigo=PP89-1 sem código
#     vinculado também acha o item.
#   Não muda preço, plano nem consumo sozinho: a troca é do PCP; plano já emitido muda só ao reemitir. Sem migration.
#   Cumulativo sobre os MATERIAIS DAS ESTRUTURAS (2026.12.09a, em produção desde 09/12/2026 12:51): depois do git pull o
#   aplicar-materiais-estruturas.sh aborta na guarda da versão e aponta este.
#
# ── a entrega anterior (2026.12.09a), que este script também leva ─────────────────────────────────────────────────────
# Deploy — MATERIAIS DAS ESTRUTURAS: renomear em massa, nomes parecidos, prévia com aviso, histórico e desfazer; "sai de"
#   no Corte dos perfis; correções da etiqueta dos rolos (09/12/2026, versão 2026.12.09a).
#   Pedido do cliente (08/12), com o PED-2026/0025 (todo sheer): "apareceu no plano de corte dos perfis base quadrada
#   baixa, sendo que todas as peças são sheer (...) de onde saiu essa base? outra coisa preciso corrigir os cadastros de
#   produtos com nome semelhante (...) na separação de materiais o nome ficou bem semelhante mas separados como se fossem
#   coisas diferentes mas é a mesma coisa". O que entra (Estrutura do Produto → Materiais das estruturas):
#   · RENOMEAR um corte ou um componente em TODAS as Estruturas de uma vez (a fórmula que cita o corte continua valendo:
#     a key antiga fica gravada no corte; o nome novo já usado na mesma Estrutura = conflito, nada é gravado);
#   · SUGESTÕES de NOMES PARECIDOS (a mesma peça escrita de jeitos diferentes, ex.: "Base Duo" × "Base Sheer (Duo)"):
#     "Juntar…" num nome só, ou "Não são a mesma peça" (some das sugestões — pcp_config.materiais_distintos);
#   · toda mudança mostra antes a PRÉVIA (as Estruturas que mudam e as que não podem mudar); ATENÇÃO quando a barra de um
#     corte passa a ser a de OUTRO corte de nome que não é parecido (foi assim que a "Base Quadrada Baixa" entrou no
#     pedido sheer) — o Confirmar só libera depois de marcar "Conferi";
#   · HISTÓRICO das mudanças (tabela nova pcp_estrutura_mudancas, criada no boot) com DESFAZER (se a Estrutura foi
#     editada depois, pergunta antes de desfazer por cima);
#   · o código do Núcleo escolhido no custo real para o nome antigo passa a valer também para o novo;
#   · no Lote de produção, o Corte dos perfis e a Separação dizem de que CORTE e de que ESTRUTURAS sai cada barra ("sai
#     de: …") e avisam MATERIAL DA BARRA quando a barra é a de outro corte de nome não parecido;
#   · conferência nova: node bin/conferir-lista-materiais.js --materiais (só lê; este script mostra no fim).
#   Correções da ETIQUETA DOS ROLOS (revisão de 08/12): no Editar, "Corrigir o cadastro" (rolo ainda não usado: "Metros
#   hoje" e "Metros na entrada" mudam juntos; zero/esgotar não vai para a entrada), aviso quando o rolo fica com mais
#   metros hoje do que na entrada, o campo da entrada marcado no erro; no campo Rolo (leitor), a leitura seguinte
#   substitui a anterior mesmo com a lista carregando e nenhuma leitura superada avisa "não encontrado"; a medida do que
#   não coube não reserva o lugar do QR quando o QR não carregou.
#   REVISÃO ADVERSARIAL (09/12, antes do deploy — 34 apontamentos confirmados; corrigidos nesta mesma entrega):
#   · juntar vários nomes = UMA mudança: prévia em sequência (o conflito do 2º nome aparece na prévia), gravada tudo ou
#     nada, um registro no histórico, desfeita junta; o servidor refaz a prévia sobre o cadastro travado — ATENÇÃO sem o
#     "Conferi" = recusado (a tela anterior gravava direto), prévia que mudou no meio = "veja a prévia de novo";
#   · os nomes parecidos não juntam o que está JUNTO numa mesma Estrutura (a tampa da base e a do rolete nas Motorizadas
#     Sheer), nem opostos (c/ × s/, esquerdo × direito, inferior × superior, alumínio × PVC, marcas diferentes); "Juntar…"
#     marca só os parecidos com o nome escolhido E entre si; os pares "não são a mesma peça" ficam listados, com desfazer;
#   · renomear leva junto o material da barra de quem saía das barras do nome antigo (a barra dividida não se separa); a
#     prévia diz de que barra cada corte sai de verdade; o destino automático (produção × instalação) fica gravado quando
#     o nome novo o mudaria; nome novo com "tecido" é recusado; corte novo com a chave de um renomeado é recusado;
#   · desfazer: da mais nova para a mais antiga nas mesmas Estruturas (a mais antiga por cima apagava a mais nova); a
#     Estrutura desativada também volta; o de-para do custo real copiado sai; trava na mesma ordem da gravação;
#   · o editor da Estrutura não grava por cima de uma mudança feita depois que ele abriu ("a Estrutura mudou"); entrar na
#     aba relê as Estruturas;
#   · no lote: o aviso MATERIAL DA BARRA também quando o material é um código de perfil, e some depois do "Conferi"; o
#     "sai de" de cada rodada é o das barras dela; "Conferir com o plano de agora" acusa o aviso que mudou; o consumo
#     apontado com o nome antigo passa ao nome novo na reemissão; o de-para do custo real só acompanha o RENOMEAR;
#   · rolos: desmarcar "Corrigir o cadastro" devolve o campo copiado; corrigir o cadastro pede confirmação (corte = Registrar
#     sobra); o rolo com mais metros hoje que na entrada é avisado ao abrir, marcado na lista e listado neste deploy;
#     sobra maior que a entrada pede confirmação; o campo Rolo só conclui "não existe" com a lista de Todas desta busca
#     (e o 2º Enter do leitor também volta à situação de antes da busca).
#   Provado: npm test 242; API 45; navegador 59 (cadastro de produção de 04/12 na réplica — juntar os roletes, material
#   de outro corte com "Conferi", prévia refeita quando outra aba mexe, desfazer na ordem, par "não são a mesma peça",
#   "só o material", editor velho recusado, rolos) e o cadastro voltou IDÊNTICO depois dos desfazer.
#   Sem par em outro módulo; não muda preço, plano de corte nem consumo — o corte só muda quando o PCP mexe no cadastro.
# CUMULATIVO: o que vem abaixo (etiqueta dos rolos e as anteriores) já está em produção desde 08/12 21:17; as guardas e o
#   boot são idempotentes. Depois do git pull o aplicar-etiqueta-rolo.sh aborta na guarda da versão e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-perfis-mesma-sequencia.sh
#
# ── cumulativo: o cabeçalho do aplicar-etiqueta-rolo.sh ──
# Deploy — ETIQUETA DOS ROLOS DE TECIDO (08/12/2026, versão 2026.12.08f).
#   Pedido do cliente: "preciso de uma etiqueta para os rolos quando chegar, identificar quem é quem para a produção".
#   O que entra (aba Estoque de tecido):
#   · a ETIQUETA DO ROLO: o código do rolo (R-0007 — o mesmo do plano de corte do tecido) em letra grande, em CÓDIGO DE
#     BARRAS (Code 128, com margem branca dos dois lados e a barra fina em pontos inteiros da Argox) e em QR (o celular
#     abre o rolo no PCP: index.html?rolo=R-0007), o grupo de IGUAIS, os metros com que o rolo entrou, a coleção, a cor
#     e a largura, o lote, a faixa do sheer e a data de entrada (Curitiba). Tamanho padrão 100 × 24 mm — a mesma
#     etiqueta das peças, a que já está na impressora; há 100 × 50, 100 × 70 e outro tamanho (50–110 × 20–150 mm);
#   · ao CADASTRAR rolos ("+ Rolos") a tela já oferece as etiquetas dos rolos novos; depois, "🏷 Etiqueta" na linha do
#     rolo ou "🏷 Etiquetas dos rolos" para os selecionados / os da lista ainda sem etiqueta; cópias de 1 a 10;
#   · a lista marca "sem etiqueta" no rolo que ainda não tem (colunas etiqueta_vezes e etiqueta_em em pcp_tecido_rolos,
#     criadas no boot; imprimir não é editar o rolo: metros, reservas e atualizado_em não mudam);
#   · o campo "Rolo" (em cima) para o LEITOR de código de barras: o código acha o rolo (Enter procura também nos esgotados
#     e inativos); o lote também filtra;
#   · rota nova POST /api/pcp/tecido/rolos/etiquetas { ids } (CSRF; quem vê o estoque E edita o estoque ou imprime
#     etiquetas): registra a impressão (auditoria tecido.rolo.etiqueta) e devolve os rolos na ordem pedida.
#   Sem par em outro módulo; não muda preço, plano de corte nem consumo.
# CUMULATIVO: leva o CUSTO REAL DA MATÉRIA-PRIMA (aplicar-custo-real.sh) e o CORTE DO SHEER (aplicar-corte-sheer-folga.sh,
#   que exige o Núcleo v14.107 ANTES) — os dois ainda não aplicados. Depois do git pull os scripts deles abortam nas
#   guardas (procuram as versões 2026.12.08d / 2026.12.08c) e apontam este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-etiqueta-rolo.sh
#
# ── cumulativo: o cabeçalho do aplicar-custo-real.sh ──
# Deploy — CUSTO REAL DA MATÉRIA-PRIMA do pedido no fim da produção, com as perdas (08/12/2026, versão 2026.12.08d).
#   Pedido do cliente: "no fim da produção eu faça um registro de custo real da matéria-prima após produção (...) preciso
#   estimar o quanto isso custou de fato. Fora as perdas, pois quando sobra pouco demais devo calcular como custo".
#   O que entra (SÓ ADMINISTRADOR — o PCP não recebe dinheiro):
#   · Lote de produção → Planejado × consumido → "Custo real da matéria-prima" (custo-real.html): linha a linha do
#     planejado × consumido, o usado (o apontado; sem apontamento, o planejado) × o custo do Núcleo + as PERDAS:
#     tecido = pontas de rolo menores que a sobra mínima + o começo de cada rolo aberto para o pedido; perfis = barras ×
#     barra − a sobra que voltou ao estoque (ponta, serra e retalhos são perda); componentes = quantidade × custo;
#   · o R$/m do tecido vem do relatório de custo do pedido no Núcleo (o preço da COR na largura do rolo) e o custo de cada
#     componente do catálogo do Núcleo pelo CÓDIGO — os materiais das Estruturas do PCP não têm o código: escolhe-se uma
#     vez na tela (fica gravado para os próximos pedidos) ou digita-se o custo (ex.: o preço da nota);
#   · "Registrar custo real" grava o retrato (tabela nova pcp_custo_real, criada no boot); registrar de novo acrescenta.
#   Sem par em outro módulo (usa rotas do Núcleo que já existem: /relatorio-orcamento e /catalogo/avulsos, com a chave de
#   serviço); não muda preço, plano de corte nem consumo.
# CUMULATIVO: leva o CORTE DO SHEER (aplicar-corte-sheer-folga.sh, que exige o Núcleo v14.107 ANTES) e o que ele cobre.
#   Depois do git pull o script do sheer aborta nas guardas (procura a versão 2026.12.08c) e aponta este.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-custo-real.sh
#
# ── cumulativo: o cabeçalho do aplicar-corte-sheer-folga.sh ──
# Deploy — CORTE DO SHEER: (altura + folga do tubo) × 2 nas Estruturas do PCP (08/12/2026, versão 2026.12.08c).
#   Relato do cliente: a etiqueta do PED-2026/0025 dizia "A 621,0" e o documento "PCP: 646,0". Correção dele: "a fórmula
#   é (3,03 + 0,15) × 2 + a regra da faixa. isso no tubo 32. já no tubo 40 é outro" — o "(A+20)*2" da Estrutura "Soft
#   Sheer Mini — Bandô Vision" (01/12) era a compensação até corrigir. Quem corta é o Núcleo v14.107 (ANTES deste); aqui:
#   · db.js (boot, UMA vez — marca migracao_sheer_folga_dobrada): as 8 Estruturas sheer passam a (A + 15) * 2 (tubo 32)
#     e (A + 20) * 2 (40/47) — só a fórmula que é a de 29/11 (ou o "(A+20)*2" da Bandô Vision); outra edição fica;
#   · a regra no papel: "(altura + 15 cm) × 2"; sonda --sonda-folga-sheer (Núcleo v14.107); /healthz 2026.12.08c.
#   Cumulativo: leva as etiquetas por seleção (imprimir só uma parte) e o QR/separação, que ainda não foram aplicados.
#   ⚠ Plano JÁ EMITIDO (PED-2026/0025) não muda sozinho: Lote de produção → "Conferir com o plano de agora" → "Reemitir"
#   e reimprimir as etiquetas.
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz && bash deploy/aplicar-corte-sheer-folga.sh
#
# ── o que segue é o script das etiquetas por seleção (cumulativo) ──
# Deploy — ETIQUETAS: imprimir só uma parte — por parte, rolo, ambiente, item ou uma peça (08/12/2026).
#
# Pedido do cliente (08/12): "a impressão das etiquetas, só consigo imprimir tudo, gostaria de poder imprimir por parte,
#   por rolo, por ambiente e etc. ou até mesmo uma só peça." O que entra (aba Etiquetas):
#   · quadro "Imprimir só uma parte": PARTE, AMBIENTE, ROLO DO TECIDO, ITEM do pedido e busca da peça pelo código (as
#     listas se restringem pela parte escolhida); o botão vira "Imprimir a seleção — N etiqueta(s)". As etiquetas saem na
#     sequência do plano e com a MESMA numeração da impressão completa (037/350); imprimir uma seleção NÃO emite o plano;
#   · "só as que ainda não têm etiqueta" (por setor) e, em cada etiqueta da prévia, "já impressa N×";
#   · UMA peça: o 🖨 em cima da etiqueta da prévia ou na lista das peças de cada setor;
#   · histórico com "O que saiu" (tudo / só uma parte: …); no Lote de produção, a linha Etiquetas diz quantas peças de cada
#     setor já têm etiqueta e cada parte tem o atalho que abre a aba já filtrada;
#   · CORREÇÃO (defeito antigo): o diálogo de impressão não abria sozinho (a proteção da página bloqueava o comando dentro
#     da janela — o operador dava Ctrl+P); agora abre.
# Sem migration; sem par em outro módulo; não muda preço, plano de corte nem consumo.
#
# CUMULATIVO: cobre o QR EM CIMA DO CÓDIGO DE BARRAS e a SEPARAÇÃO DAS INFORMAÇÕES (deploy/aplicar-etiquetas-qr-e-separacao.sh,
#   publicado em 08/12 e AINDA NÃO aplicado — vai junto) e o que ele cobre (etiquetas de 07/12, conferência dos cortes,
#   estoque de tecido e anteriores: guardas, sondas do Núcleo v14.106, conferência do boot — idempotentes). Depois do
#   git pull o script do QR aborta nas guardas (procura a versão 2026.12.08a) e aponta este: não é para rodar.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-etiquetas-por-selecao.sh
#
# ── cumulativo: o cabeçalho do aplicar-etiquetas-qr-e-separacao.sh ──
# Deploy — ETIQUETAS: o QR em cima do código de barras e a separação das informações (08/12/2026).
#
# Pedido do cliente (08/12), vendo a prévia do editor com o modelo de produção: "achei ótimo, só queria ver uma coisa,
#   a possibilidade de mudar a posição do qrcode, pois se ele ficar em cima do codigo de barras talvez fique melhor,
#   outra coisa, seria bom ter algum tipo de fundo que seja visível o inicio e o fim de uma informação, como uma margem
#   para não confundir informações". O que entra (tudo opção do MODELO, no editor — o modelo em uso não muda sozinho):
#   · QR: ao lado do código de barras (como sempre), EM CIMA ou EMBAIXO dele, na mesma coluna — no desenho "código à
#     direita". O QR deixa de ter uma coluna só dele: no modelo da prévia (100 × 24, QR 9,5 mm, margem 1 mm) os campos
#     passam de 53,5 × 22 mm para 64,5 × 22 mm; as barras continuam com 32 mm (a mesma barra fina);
#   · SEPARAR AS INFORMAÇÕES: um CONTORNO fino (0,25 mm = 2 pontos da Argox) em volta de cada informação, ou uma LINHA
#     fechando cada uma (não ocupa altura). Fundo cinza NÃO é opção: a Argox é térmica, só imprime preto — o cinza sai
#     pontilhado e as letras pequenas se perdem nos pontos (testado a 203 dpi);
#   · CORREÇÃO: o rótulo escrito com ":" no fim ("Enrl:", "Com:") saía com "::" ("ENRL:: Padrão") — agora um só.
# Coluna nova? Não: as duas opções vivem no `layout` (JSONB) que já existe. Sem migration; sem par em outro módulo;
#   não muda preço, plano de corte nem consumo.
#
# CUMULATIVO: cobre as ETIQUETAS — desenho e campos (deploy/aplicar-etiquetas-desenho.sh, em produção desde 08/12/2026
#   03:48) e o que ela cobre (conferência dos cortes, estoque de tecido e anteriores: guardas, sondas do Núcleo v14.106,
#   conferência do boot — idempotentes). Depois do git pull o script anterior aborta nas guardas (procura a versão
#   2026.12.07c): não é para rodar.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-etiquetas-qr-e-separacao.sh
#
# ── cumulativo: o cabeçalho do aplicar-etiquetas-desenho.sh ──
# Deploy — ETIQUETAS: mais campos, o desenho do modelo e o editor com prévia (07/12/2026).
#
# Pedido do cliente (07/12): a etiqueta com mais campos (o tubo no tipo da peça, por exemplo), melhor uso do espaço da
#   etiqueta de 100 × 24 mm, um editor de modelos mais flexível e a revisão do Corte dos perfis. O que entra:
#   · CAMPOS NOVOS: "Produto + tubo" (Cortina Rolô · tubo 32 — o tubo efetivo do plano de corte; sem plano, o que a
#     venda gravou; sem nada disso, o da Estrutura do PCP nas famílias de rolô), "Tubo (mm)", o modelo como a venda
#     cotou, a Estrutura do Produto, o item do pedido (nº), a peça no pedido (214/350), a altura do comando, o
#     enrolamento, o corte do tecido L × A e os cortes de perfil da peça (do plano de produção), texto fixo e linha;
#     qualquer campo do formulário do Comercial com nome e unidade (Sim/Não, 1,90 m);
#   · CORREÇÃO: o campo "Lado do acionamento" nunca saía (o Comercial manda "lado_do_comando"); as medidas saem com
#     vírgula (123,2 × 197,5 cm);
#   · DESENHO do modelo (pcp_etiqueta_modelos.layout, coluna nova no boot; vazia = o desenho de sempre): o código de
#     barras à direita (como sempre) ou EMBAIXO dos campos (em 100 × 24 mm os campos passam de ~42 × 22 mm para
#     ~80 × 16 mm; a barra fina com 0,33 mm), o tamanho do QR e das barras, a margem e o código em texto; em cada
#     campo, a letra em pt, linha nova, linha inteira, várias linhas (o texto longo não corta) e destaque;
#   · EDITOR de modelos com PRÉVIA de uma peça de verdade (tamanho real e ampliada; ◀ ▶ entre as peças do pedido),
#     avisos do que não coube / sai cortado / ficou vazio e da largura da barra do código; sugestões prontas (corte do
#     perfil, corte do tecido, montagem); Duplicar; em que setor cada modelo vale de fato (o padrão vem antes) e
#     "ao salvar, tirar o setor do outro modelo" — sem nunca deixar outro modelo sem setor (viraria o coringa);
#     cada modelo com o SEU CSS (dois modelos na mesma folha não brigam);
#   · CORTE DOS PERFIS (revisão com o PED-2026/0025, 350 peças / 1.400 cortes): as medidas e o código de cada corte
#     batem com a etiqueta — o campo "Cortes de perfil da peça" lista os mesmos cortes das barras. O documento não muda.
# O modelo em uso NÃO muda de desenho: sai igual, agora com o lado do comando e a vírgula nas medidas. Os campos e o
#   desenho novos entram pelo editor (Etiquetas → Modelos de etiqueta). Sem migration manual; sem par em outro módulo;
#   não muda preço, plano de corte nem consumo.
#
# CUMULATIVO: cobre a CONFERÊNCIA DOS CORTES (deploy/aplicar-conferencia-dos-cortes.sh — entra junto, se ainda não foi
#   aplicada) e o que ela cobre (estoque de tecido e anteriores: guardas, sondas do Núcleo v14.106, conferência do
#   boot — idempotentes). Depois do git pull o script da conferência aborta nas guardas (procura a versão
#   2026.12.07b): não é para rodar.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-etiquetas-desenho.sh
#
# ── cumulativo: o cabeçalho do aplicar-conferencia-dos-cortes.sh ──
# Deploy — CONFERÊNCIA DOS CORTES sem o alarme falso do rolete (07/12/2026).
#
# Relato do cliente (07/12, PCP-CT-2026/0025 v5): o Corte do tecido dizia "3 regra(s) de corte diferem entre a Estrutura
#   do PCP e o plano do Núcleo (Rolete da Base Duo; Tecido (Altura); Tubo rolete — Soft Sheer Mini — Bandô Vision)".
#   Duas eram ALARME FALSO: o "Rolete da Base Duo" (largura − 3,2) do PCP era comparado com a "Base Duo" do Núcleo
#   (largura − 2,8, nome parecido) em vez do "Tubo rolete" (largura − 3,2 — o mesmo corte com outro nome). Agora a
#   comparação prefere o par de medida IGUAL quando os dois lados o têm; a divergência de verdade com nome parecido
#   continua aparecendo. O aviso passa a dizer de onde sai cada medida (perfis pela Estrutura do PCP; tecido pelo plano
#   do Núcleo — o mesmo dos rolos). Só o relatório da conferência muda: nenhum corte, plano, rolo, preço ou consumo.
#   Fica a divergência REAL da altura do tecido dessa Estrutura — PCP "(A+20)*2" × Núcleo 2 × altura + 15 (folga do
#   tubo 32) —, que é cadastro: decisão do cliente.
# Sem migration; sem par em outro módulo.
#
# CUMULATIVO: cobre o ESTOQUE DE TECIDO (deploy/aplicar-estoque-de-tecido.sh, em produção desde 07/12/2026 14:10) e o
#   que ele cobre (guardas, sondas do Núcleo v14.106, conferência do boot — idempotentes). Depois do git pull o script
#   do estoque de tecido aborta nas guardas (procura a versão 2026.12.07a): não é para rodar.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-conferencia-dos-cortes.sh
#
# ── cumulativo: o cabeçalho do aplicar-estoque-de-tecido.sh ──
# Deploy — ESTOQUE DE TECIDO do PCP + PLANO DE CORTE POR ROLO FÍSICO (07/12/2026).
#
# Pedido do cliente (04/12, com o pedido 2026/1453 / PED-2026/0025, 350 peças em 8 partes): "preciso que as
#   peças desses ambientes estejam dentro do mesmo rolo (...) em rolos diferentes pode dar diferença de tonalidade e
#   até mesmo da faixa"; "um controle de rolos que vou usar na produção, pois os rolos que vieram para essa produção
#   são de quantidades diferentes"; no sheer, "a faixa de tecido é 10 cm e a faixa de tela é 6 cm". Decisões dele: o
#   estoque de rolos fica no PCP, cadastrado à mão, cada rolo com os seus metros; rolos podem ser marcados como
#   IGUAIS; o cômodo maior que um rolo só se divide entre rolos iguais — e o PCP pode escolher À MÃO as peças de cada
#   rolo (07/12); usa-se o estoque antes de comprar; "bater as faixas" continua somando antes do arredondamento (07/12).
# ⚠ ENTRA JUNTO (estava so' na branch de federacao desde 20/08/2026): `e981f14 fix(auth)` — o login deixa de
#   diferenciar maiusculas/minusculas no usuario; bloqueio = 5 erros por usuario e 15 por endereco; o login certo
#   limpa os dois contadores; o motivo da falha vai para o log. Sem variavel nova; no boot cria um indice e apaga
#   tentativas com mais de 2 dias. Atras do Nginx, sem TRUST_PROXY=1 no server/.env o endereco de todos e' 127.0.0.1
#   (15 erros de qualquer um travam o login de todos por 15 min) — a conferencia avisa.
# O que entra:
#   · aba ESTOQUE DE TECIDO (permissão "estoque"; quem vê/edita a fila também): "+ Rolos" (coleção, cor e largura do
#     Motor de cálculo; os metros de vários rolos de uma vez), código R-0001…, IGUAIS (grupo A, B…), faixa diferente
#     do padrão (sheer), reservado × disponível, "Registrar sobra", "Dar baixa pelo plano de um pedido", inativar;
#   · LOTE DE PRODUÇÃO e FICHA: o plano do pedido vai ao Núcleo com os rolos disponíveis (o rolo menos o que os outros
#     pedidos reservaram) e volta por ROLO FÍSICO — o código do rolo, os metros dele, o grupo de iguais e a manta
#     múltipla do passo das faixas em cada faixa; o que o estoque não cobre é "rolo a comprar" (Lista de compra);
#   · EMISSÃO do plano = RESERVA dos rolos (na mesma transação; 409 se outro pedido reservou antes); a Ficha diz se o
#     cálculo de agora é o plano emitido; a baixa e a sobra limpam a reserva;
#   · DIVISÃO À MÃO do cômodo maior que um rolo: Lote de produção → Corte do tecido → "Cômodos maiores que um rolo" →
#     "Escolher as peças de cada rolo" (tabela pcp_tecido_divisao; o Núcleo respeita — rolo_fixo);
#   · CORREÇÃO: "conferir com o plano de agora" acusava "N peças com a ESPECIFICAÇÃO alterada" num plano idêntico (a
#     ordem das chaves dos detalhes muda ao voltar do banco) e a reemissão pedia motivo à toa.
# Sem migration manual: 3 tabelas e 1 sequência nascem no boot (pcp_tecido_rolos, pcp_tecido_reservas,
#   pcp_tecido_divisao). Não muda preço.
#
# CUMULATIVO: cobre a DATA DE ENTREGA (deploy/aplicar-data-de-entrega.sh, em produção desde 01/12/2026 16:42), o
#   ESQUADRO DA LARGURA, a MONTAGEM LIBERADA PELO CORTE e o LOTE DE PRODUÇÃO — guardas, sondas, conferência do boot e
#   emissão de implantação deles estão aqui e são idempotentes. Depois do git pull o script da data de entrega aborta
#   nas guardas (procura a versão 2026.11.30c): não é para rodar.
#
# ⚠ ORDEM: Núcleo v14.106 ANTES (cd /var/www/produtos && git pull --ff-only origin main && bash
#   deploy/aplicar-v14-106-rolo-fisico.sh) — o script sonda e ABORTA sem ele: com o Núcleo anterior os rolos do
#   estoque seriam ignorados e o plano sairia sem o rolo de cada faixa (PULAR_SONDAS=1 sobe assim mesmo).
#   Comercial, Logística e Financeiro: sem deploy por causa desta entrega.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-estoque-de-tecido.sh
#
# ── cumulativo: o cabeçalho do aplicar-data-de-entrega.sh ──
# Deploy — DATA DE ENTREGA do pedido vinda do Comercial; o PCP altera COM JUSTIFICATIVA (30/11/2026).
#
# Pedido do cliente (30/11): "percebi que eu não consegui selecionar uma data de entrega na hora de virar pedido, só a
#   quantidade de dias, eu preciso ter como fazer isso, além do mais o PCP precisa dessa informação, além de poder
#   alterar (com justificativa) o prazo de entrega".
#   O dono da data é o COMERCIAL (v2.146.0): o vendedor escolhe os DIAS ÚTEIS ou a DATA combinada ao virar pedido; na
#   aprovação do Financeiro o pedido só com os dias ganha a data (aprovação + dias úteis); depois ela muda só com
#   justificativa (PATCH /pedidos/:id/entrega) e fica no histórico do pedido. Aqui o PCP:
# O que entra:
#   · LIBERAÇÃO: a data do cliente dos itens é a data do pedido no Comercial (entregaPrometida/dataEntregaPrometida);
#     sem ela (Comercial anterior), aprovação + prazo na data LOCAL — antes era em UTC e a aprovação depois das 21h
#     pulava um dia. O vendedor do pedido vem do consultor do Comercial (vinha vazio). pcp_pedido_info.data_entrega
#     (coluna nova, criada no boot) guarda a data que o pedido tinha;
#   · EDITAR PEDIDO: bloco "Entrega" com "Alterar data de entrega" (nova data + justificativa). A Fábrica grava no
#     Comercial PRIMEIRO (com o nome de quem alterou e a data que o PCP conhece — se ela mudou lá, o Comercial recusa
#     com 409, a Fábrica traz a data de lá e a tela recarrega: nada é gravado por cima) e só então nos itens; repetir
#     a mesma alteração dá certo; o pedido do Comercial não aceita mais a data livre no Editar Pedido nem no item (409
#     dizendo o caminho). Pedido manual/legado: data livre, como sempre. A aba Comercial do PCP mostra a data gravada
#     no pedido e a Ficha, "prazo negociado: N dias úteis";
#   · SINCRONIZAÇÃO: a cada ENTREGA_SYNC_MS (padrão 15 min; 0 desliga) o PCP relê no Comercial a data dos pedidos que
#     estão na produção e, se ela mudou lá (gestão, vendedor antes da aprovação), muda os itens que seguiam a data
#     antiga do pedido (o item que o PCP marcou com outra data fica como está).
# Sem migration (a coluna nasce no boot). Não muda preço, plano de corte nem consumo.
#
# CUMULATIVO: cobre o ESQUADRO DA LARGURA (deploy/aplicar-esquadro-da-largura.sh, em produção desde 30/11/2026 19:14),
#   a MONTAGEM LIBERADA PELO CORTE e o LOTE DE PRODUÇÃO — guardas, sondas do Núcleo, conferência do boot e emissão de
#   implantação deles estão aqui e são idempotentes. Depois do git pull o script do esquadro aborta nas guardas
#   (procura a versão 2026.11.30b): não é para rodar.
#
# ⚠ ORDEM: Comercial v2.146.0 ANTES (cd /var/www/agenda/agenda-consultores && git pull --ff-only origin
#   claude/trusting-johnson-K7jQ7 && bash deploy/aplicar-v2.146.0.sh) — o script sonda e aborta sem ele: com o
#   Comercial anterior o PCP perderia a edição livre da data e o "Alterar data de entrega" não teria para onde ir
#   (PULAR_SONDAS=1 sobe assim mesmo). Núcleo, Logística e Financeiro: sem deploy por causa desta entrega.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-data-de-entrega.sh
#
# ── cumulativo: o cabeçalho do aplicar-esquadro-da-largura.sh ──
# Deploy — O ESQUADRO DA LARGURA DO ROLO no documento "Corte do tecido" + as margens com ONDE e QUANDO (30/11/2026).
#
# Origem (30/11, o cliente na tela de Margens de produção do Motor de cálculo): "na sheer temos a margem da ponta do
#   rolo, e na largura do rolo para esquadrejar. na peça temos o corte entre mantas na altura. e mais é importante
#   especificar na tela onde esse desconto vai ser dado, se na largura ou na altura, se no rolo ou no corte individual
#   de uma tela. além do mais precisa atualizar no planejamento de corte do tecido essas margens devem aparecer lá".
#   O Núcleo v14.105 (DEPOIS dele, este) encaixa as peças lado a lado na LARGURA ÚTIL do rolo (a largura menos o
#   esquadro das duas laterais) e diz isso no plano; aqui o PCP mostra:
# O que entra:
#   · Corte do tecido: o desenho de cada rolo com as TIRAS das duas laterais (o esquadro da largura), o cabeçalho do
#     rolo com a largura útil ("largura 2,20 m (útil 2,16 m — 4,0 cm de esquadro nas laterais)"), a faixa da peça mais
#     larga que a largura útil marcada "SEM esquadro na largura", e o quadro "MARGENS DESTE PLANO" — cada margem com o
#     número da tela do Motor (1 ponta do rolo · 2 esquadro da largura · 3 corte entre mantas · 4 bater as faixas ·
#     5/6 folgas da peça), onde é descontada (largura × altura), quando (por rolo / por faixa / por peça) e o valor
#     que valeu neste plano; o "esquadro de cada faixa" passa a se chamar "corte entre mantas" (a chave é a mesma);
#   · Ficha de Produção (o plano de corte do tecido do pedido): cada largura com a largura útil, cada faixa com o que
#     se puxa e a conta "corte + margem", a faixa sem esquadro marcada e a linha "Margens deste plano" (número, valor,
#     onde e quando de cada margem);
#   · Parâmetros do PCP: o cartão das margens com o número, onde e quando de cada uma e o esquadro da largura
#     (lisos e sheer);
#   · plano emitido: mudou o esquadro da largura (ou o corte entre mantas) depois da emissão, "conferir com o plano
#     de agora" acusa;
#   · bin/conferir-lista-materiais.js --sonda-esquadro-largura (Núcleo v14.105).
# Sem migration. Não muda preço. Com o esquadro em ZERO (como chega) nada muda no plano nem no papel.
#
# CUMULATIVO: cobre a MONTAGEM LIBERADA PELO CORTE (deploy/aplicar-corte-libera-montagem.sh, em produção desde
#   30/11/2026 12:53) e o LOTE DE PRODUÇÃO — as guardas, as sondas do Núcleo, a conferência do boot e a emissão de
#   implantação deles estão aqui e são idempotentes. Depois do git pull o script anterior aborta nas guardas
#   (procura a versão 2026.11.30a): não é para rodar.
#
# ⚠ ORDEM: Núcleo v14.105 ANTES (cd /var/www/produtos && git pull --ff-only origin main &&
#   bash deploy/aplicar-v14-105-esquadro-largura.sh) — o script sonda e aborta sem ele (PULAR_SONDAS=1 sobe assim
#   mesmo: o documento sai sem o esquadro da largura). Logística e Comercial: sem deploy.
#
# Uso: cd /var/www/fabrica && git pull --ff-only origin claude/unified-server-status-7633oz \
#      && bash deploy/aplicar-esquadro-da-largura.sh
#
# ── cumulativo: o cabeçalho do aplicar-corte-libera-montagem.sh ──
# Deploy — MONTAGEM LIBERADA PELO CORTE com o cadastro REAL de setores + o caminho das linhas sem Estrutura (30/11/2026).
#
# Origem: a conferência que o cliente rodou no servidor depois do deploy do lote de produção (30/11 03:53). Ela mostrou
#   o cadastro de setores da fábrica — "setores de CORTE: Corte Perfil, Corte Tecido RL, PH50, Cortina, Bandô Vertical,
#   PH25mm (marcados no cadastro de Setores)" — que a réplica não tinha (lá: Corte · Montagem · Acabamento · Embalagem).
# Apurado (reproduzido na réplica com os setores iguais aos do servidor):
#   · a peça só contava como CORTADA com a etapa concluída em TODOS os setores de corte quando a Estrutura não tem o
#     roteiro cadastrado. Com as 4 CÉLULAS (PH50, Cortina, Bandô Vertical, PH25mm) marcadas "imprime ordem de corte", a
#     peça de rolô — que nunca passa por elas — nunca contava: 39 de 39 peças da PARTE 1 do 2026/1348 com o Corte Perfil
#     e o Corte Tecido RL concluídos = "0 cortadas", montagem nunca liberada (só depois de embalada);
#   · o quadro do andamento por parte desenhava uma coluna por setor: com os 9 setores passava da largura da folha A4
#     (791 px numa folha de 726 px — a coluna Situação saía cortada no papel);
#   · as linhas SEM Estrutura do Produto (cortina, cortina fixa, celular, vertical, toldo) têm o caminho na fábrica num
#     cadastro que só existia no banco, semeado com "Corte → Montagem → Embalagem": na fábrica não existe setor "Corte",
#     o caminho virava Montagem → Embalagem e a BIPAGEM recusava a cortina na célula "Cortina" ("Este setor não faz
#     parte do roteiro deste produto").
# O que entra:
#   · PEÇA CORTADA pelo que ela TEM PARA CORTAR (do plano do lote: tecido e/ou perfis). O nome do setor de corte diz o
#     que ele corta — "tecido"/"tela" → o tecido; "perfil"/"alumínio"/"serra"/"barra" → os perfis; qualquer outro (a
#     célula de um produto, o corte geral) → o que a peça levar. COM o roteiro cadastrado na Estrutura: todos os
#     setores de corte do roteiro que cortam algo que a peça tem. SEM roteiro: um setor para o tecido e um para os
#     perfis. A troca de tela e a cortina (sem corte de perfil) não esperam o corte de perfil;
#   · QUADRO DO ANDAMENTO só com os setores por onde as peças do pedido passam (os demais numa nota; a coluna volta
#     quando uma peça é bipada no setor); com mais de 6 setores o quadro aperta para caber na folha;
#   · PARÂMETROS: o cartão "Setores que contam como CORTE" mostra o setor de corte em vigor e o que ele corta, e quantas
#     Estruturas têm roteiro; cartão novo "Peças sem Estrutura do Produto — o caminho de cada linha" (os setores, na
#     ordem; só setor que existe; em branco = qualquer setor) — PUT /api/pcp/producao/roteiro-linhas (admin);
#   · a conferência do deploy diz o que cada setor de corte corta, a situação dos roteiros e o caminho de cada linha.
# Sem migration. Não muda preço, plano de corte nem consumo — muda quando a tela diz "liberada p/ montar".
#
# CUMULATIVO: cobre o LOTE DE PRODUÇÃO (deploy/aplicar-lote-de-producao.sh, em produção desde 30/11/2026 03:38) — as
#   guardas, as sondas do Núcleo, a conferência do boot e a emissão de implantação dele estão aqui e são idempotentes.
#   Depois do git pull o script do lote aborta nas guardas (procura a versão 2026.11.29c): não é para rodar.
#
# ⚠ ORDEM: o Núcleo v14.104 já está em produção (30/11 03:37) — o script sonda e segue. Logística e Comercial: sem deploy.
#
# (uso original: bash deploy/aplicar-corte-libera-montagem.sh — hoje, este script)
set -euo pipefail
cd /var/www/fabrica

[ -f deploy/lib-estado.sh ] || { echo "ERRO: deploy/lib-estado.sh ausente — rode git pull antes"; exit 1; }
source deploy/lib-estado.sh
estado_antes "$(basename "$0")" "baixa da instalacao"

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
grep -q "'necessidade', 'estoque', 'consumo', 'busca'" server/src/routes/admin.js \
  || { echo "ERRO: routes/admin.js sem a permissao 'consumo' (Planejado x consumido)"; exit 1; }
grep -q "p.trilho_plus = spec.nucleoTrilhoPlus" server/src/ordem-corte-nucleo.js \
  || { echo "ERRO: ordem-corte-nucleo.js nao manda ao Nucleo o trilho plus da venda"; exit 1; }
grep -q "sonda-sem-trilho-plus" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem a sonda do Nucleo v14.103"; exit 1; }
grep -qF "export const SHEER_FOLGA_DOBRADA = [" server/src/db.js && grep -q "migracao_sheer_folga_dobrada" server/src/db.js \
  || { echo "ERRO: db.js sem a correcao das formulas sheer (altura + folga) x 2 — rode git pull antes"; exit 1; }
grep -q "regra === 'sheer_folga_dobrada'" server/src/producao.js && grep -q "sonda-folga-sheer" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: producao.js / conferir-lista-materiais.js sem a regra do sheer (Nucleo v14.107)"; exit 1; }
grep -q "a migração única das Estruturas" server/test/producao.test.mjs \
  || { echo "ERRO: npm test nao cobre a regra do sheer"; exit 1; }
grep -q "export const VERSAO = '2026.12.16b';" server/src/server.js \
  || { echo "ERRO: server.js nao esta na versao 2026.12.16b no /healthz — rode git pull antes"; exit 1; }
# ── a Entrega e instalação só com as peças já embaladas (16/12/2026, 2026.12.16a)
grep -qF "const pronta = (p) => (modo === 'embaladas' ? !!(p.embalada || p.guardada)" pcp/public/assets/js/producao.js \
  && grep -qF "liga('#sel-entrega-pecas', async (el) => {" pcp/public/assets/js/producao.js \
  && grep -qF "lerLocal('pcp.entrega.soEmbaladas') === '1'" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js sem a Entrega so com as pecas embaladas — rode git pull antes"; exit 1; }
# ── a baixa da instalação (16/12/2026, 2026.12.16b)
grep -qF "export async function gravarInstalacao(corpo, { userNome } = {}) {" server/src/instalacao.js \
  && grep -qF "ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS instalada_em TIMESTAMPTZ" server/src/db.js \
  && grep -qF "'/pedido/producao/instalacao'," server/src/routes/pcp.js \
  && grep -qF "await marcarInstalacao(lote, pedido).catch(" server/src/routes/pcp.js \
  && grep -qF "async function darBaixaDaInstalacao(ids, instalada, desfazendo) {" pcp/public/assets/js/producao.js \
  && grep -qF "liga('#cx-sem-inst', async (el) => {" pcp/public/assets/js/producao.js \
  && grep -qF "deixar de fora as já instaladas" pcp/public/assets/js/manual.js \
  || { echo "ERRO: instalacao.js / db.js / pcp.js / producao.js / manual.js sem a baixa da instalacao — rode git pull antes"; exit 1; }
# ── a baixa à mão só até a Montagem (15/12/2026, 2026.12.15c)
grep -qF "export function setorDaMontagem(ctx) {" server/src/caminho-producao.js \
  && grep -qF "export const BAIXA_ATE = ['embalagem', 'montagem'];" server/src/baixa-embalagem.js \
  && grep -qF "if (m && m.fim) { puladas.push({ peca: Number(p.id), etiqueta, motivo: 'ja_montada' }); continue; }" server/src/baixa-embalagem.js \
  && grep -qF "const montagem = alvo.ate === 'montagem' ? setorDaMontagem(ctx) : null;" server/src/baixa-embalagem-db.js \
  && grep -qF "tipo IN ('embalagem', 'montagem')" server/src/baixa-embalagem-db.js \
  && grep -qF 'producao.baixa_${out.ate}.' server/src/routes/pcp.js \
  || { echo "ERRO: caminho-producao.js / baixa-embalagem.js / baixa-embalagem-db.js / routes/pcp.js sem a baixa ate a montagem — rode git pull antes"; exit 1; }
grep -qF "'emb-ate': (el) => {" pcp/public/assets/js/producao-embalagem.js && grep -qF "Baixa só até a Montagem" pcp/public/assets/js/manual.js \
  && grep -qF "baixa até a MONTAGEM: fecha os cortes que faltam e a Montagem" server/test/baixa-embalagem.test.mjs \
  || { echo "ERRO: a tela, o manual ou o teste sem a baixa ate a montagem — rode git pull antes"; exit 1; }
# ── a Visão geral do lote: o próximo corte para casar as peças, a previsão rodada a rodada e o layout (15/12/2026, 2026.12.15b)
[ -f server/src/proximo-corte.js ] || { echo "ERRO: server/src/proximo-corte.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/previsao.js ] || { echo "ERRO: server/src/previsao.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/previsao-db.js ] || { echo "ERRO: server/src/previsao-db.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/proximo-corte.test.mjs ] || { echo "ERRO: server/test/proximo-corte.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/previsao.test.mjs ] || { echo "ERRO: server/test/previsao.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/visao-geral-layout.test.mjs ] || { echo "ERRO: server/test/visao-geral-layout.test.mjs ausente — rode git pull antes"; exit 1; }
grep -qF "export function proximoCorte({ doc, fila = [], setores = [], setoresCorte = null, corteFeito = null, marcasValem = false, seguintes = SEGUINTES } = {}) {" server/src/proximo-corte.js \
  && grep -qF "export function avaliadorDoCorte(setores, { setoresCorte = null } = {}) {" server/src/producao.js \
  && grep -qF "const av = avaliadorDoCorte(setores, { setoresCorte });" server/src/producao.js \
  && grep -qF "const semPapelPerfis = todas.filter((s) => s.perfis === false && !pendentes.has(s.id)).length;" server/src/proximo-corte.js \
  || { echo "ERRO: proximo-corte.js / producao.js sem o proximo corte para casar as pecas — rode git pull antes"; exit 1; }
grep -qF "export function preverConclusao({" server/src/previsao.js && grep -qF "export function ritmoDoSetor({" server/src/previsao.js \
  && grep -qF "export const DIAS_DO_RITMO = 10;" server/src/previsao.js \
  && grep -qF "WHERE e.fim IS NOT NULL AND e.fim_manual IS NOT TRUE AND e.setor_id = ANY(" server/src/previsao-db.js \
  || { echo "ERRO: previsao.js / previsao-db.js sem a previsao de conclusao rodada a rodada — rode git pull antes"; exit 1; }
grep -qF "import { planejamentoDoLote } from '../previsao-db.js';" server/src/routes/pcp.js \
  && grep -qF "res.json({ ...resposta, proximo_corte: plan.proximo_corte, previsao: plan.previsao, falta: plan.falta, roteiro_producao: plan.roteiro_producao, baixas_embalagem: baixas });" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js nao devolve o proximo corte e a previsao no lote — rode git pull antes"; exit 1; }
grep -qF "function quadroDoProximoCorte() {" pcp/public/assets/js/producao.js && grep -qF "function quadroDaPrevisao() {" pcp/public/assets/js/producao.js \
  && grep -qF ".pc-cols { display: grid; grid-template-columns: 1fr 1fr;" pcp/public/producao.html && grep -qF "table.pv td.pv-a {" pcp/public/producao.html \
  || { echo "ERRO: a pagina do lote sem o proximo corte / a previsao (producao.js, producao.html) — rode git pull antes"; exit 1; }
grep -qF "test/proximo-corte.test.mjs test/previsao.test.mjs test/visao-geral-layout.test.mjs" server/package.json \
  && grep -qF "node --check src/proximo-corte.js && node --check src/previsao.js && node --check src/previsao-db.js" server/package.json \
  && grep -qF "toda função da página fecha cada <div>, <table> e <section> que abre" server/test/visao-geral-layout.test.mjs \
  || { echo "ERRO: npm test / npm run check nao cobrem o proximo corte, a previsao e o layout da Visao geral (server/package.json)"; exit 1; }
# ── a 2ª parte da 15b: o que falta, a baixa da embalagem à mão e o aviso do roteiro (15/12/2026, 2026.12.15b)
[ -f server/src/caminho-producao.js ] || { echo "ERRO: server/src/caminho-producao.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/baixa-embalagem.js ] || { echo "ERRO: server/src/baixa-embalagem.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/baixa-embalagem-db.js ] || { echo "ERRO: server/src/baixa-embalagem-db.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/bipagem-efeitos.js ] || { echo "ERRO: server/src/bipagem-efeitos.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/roteiro-producao.js ] || { echo "ERRO: server/src/roteiro-producao.js ausente — rode git pull antes"; exit 1; }
[ -f server/bin/conferir-roteiros.js ] || { echo "ERRO: server/bin/conferir-roteiros.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/caminho-producao.test.mjs ] || { echo "ERRO: server/test/caminho-producao.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/baixa-embalagem.test.mjs ] || { echo "ERRO: server/test/baixa-embalagem.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f pcp/public/assets/js/producao-embalagem.js ] || { echo "ERRO: pcp/public/assets/js/producao-embalagem.js ausente — rode git pull antes"; exit 1; }
grep -qF "export function caminhoDaPeca({ roteiro = [], precisa = null } = {}, ctx) {" server/src/caminho-producao.js \
  && grep -qF "export function problemasDoRoteiro(roteiro, ctx, { faltam = [] } = {}) {" server/src/caminho-producao.js \
  && grep -qF "export function depoisSemEmbalagem(roteiro, ctx) {" server/src/caminho-producao.js \
  && grep -qF "const feitoDepois = (sid) => x.embalada || (!(ctx.embalagem && Number(ctx.embalagem.id) === Number(sid))" server/src/previsao.js \
  && grep -qF "return { unidades, modo: porRodadas ? 'rodadas' : 'pedido', contagens };" server/src/previsao.js \
  || { echo "ERRO: caminho-producao.js / previsao.js sem o caminho de cada peca e as contagens do que falta — rode git pull antes"; exit 1; }
grep -qF "export function planoDaBaixa({ pecas = [], alvo = {}, outros = new Map(), precisaDe = new Map(), ctx, ateSetor = null } = {}) {" server/src/baixa-embalagem.js \
  && grep -qF "export function planoDoDesfazer(detalhe, agora) {" server/src/baixa-embalagem.js \
  && grep -qF "export async function desfazerBaixaDaEmbalagem(id, { userId = null, userNome = null } = {}) {" server/src/baixa-embalagem-db.js \
  && grep -qF "await client.query('SELECT pg_advisory_xact_lock(hashtext(\$1))', [TRAVA(codigo)]);" server/src/baixa-embalagem-db.js \
  && grep -qF "export function avancarCicloDoPedido(pedido, { comecou = false, concluiu = false, quem = null } = {}) {" server/src/bipagem-efeitos.js \
  || { echo "ERRO: baixa-embalagem.js / baixa-embalagem-db.js / bipagem-efeitos.js sem a baixa da embalagem a mao — rode git pull antes"; exit 1; }
grep -qF "CREATE TABLE IF NOT EXISTS pcp_baixas_manuais (" server/src/db.js \
  || { echo "ERRO: db.js sem a tabela das baixas a mao (pcp_baixas_manuais)"; exit 1; }
grep -qF "'/pedido/producao/baixa-embalagem'," server/src/routes/pcp.js && grep -qF "'/pedido/producao/baixa-embalagem/:id/desfazer'," server/src/routes/pcp.js \
  && grep -qF "if (out.acao === 'inicio' && primeiraBipagem) baixarMateriaisDasPecas([peca.id]" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem as rotas da baixa da embalagem / a bipagem com os efeitos de bipagem-efeitos.js — rode git pull antes"; exit 1; }
grep -qF 'assets/js/producao-embalagem.js?v=20261215c' pcp/public/producao.html && grep -qF 'window.PCPEmbalagem = { ligar, painel, botaoDaParte };' pcp/public/assets/js/producao-embalagem.js \
  && grep -qF '<th class="c-falta">O que falta</th>' pcp/public/assets/js/producao.js && grep -qF 'const avisoDoRoteiro = () => {' pcp/public/assets/js/producao.js \
  && grep -qF '.emb-fundo { position: fixed;' pcp/public/producao.html && grep -qF "Dar baixa da embalagem" pcp/public/assets/js/manual.js \
  || { echo "ERRO: a pagina do lote sem a baixa da embalagem / o que falta / o aviso do roteiro (producao.js, producao-embalagem.js, producao.html, manual.js) — rode git pull antes"; exit 1; }
grep -qF "test/caminho-producao.test.mjs test/baixa-embalagem.test.mjs" server/package.json \
  && grep -qF "node --check src/baixa-embalagem-db.js && node --check src/bipagem-efeitos.js && node --check src/roteiro-producao.js && node --check bin/conferir-roteiros.js && node --check ../pcp/public/assets/js/producao-embalagem.js" server/package.json \
  && grep -qF "o módulo da baixa da embalagem é carregado antes da página" server/test/baixa-embalagem.test.mjs \
  || { echo "ERRO: npm test / npm run check nao cobrem o caminho, a baixa da embalagem e a tela (server/package.json)"; exit 1; }
# ── as rodadas só do que falta cortar + cada rodada fecha as suas barras (15/12/2026, 2026.12.15a)
[ -f server/test/rodadas-so-o-que-falta.test.mjs ] || { echo "ERRO: server/test/rodadas-so-o-que-falta.test.mjs ausente — rode git pull antes"; exit 1; }
grep -qF "export function numeracaoDasRodadas(rodadas) {" server/src/producao.js \
  && grep -qF "for (const r of rodadas) r.numero = (r.tecido.length || r.perfis.length || r.fora_do_plano > 0 || r.libera.length) ? (numeroDaRodada += 1) : null;" server/src/producao.js \
  && grep -qF "blocos: porRodadas ? blocosPorRodada(s) : [{ rodada: null, ids: s.ids }]" server/src/producao.js \
  && grep -qF "rodadaDoGrupo(g) === rodadaDoGrupo(gi)" server/src/producao.js \
  && grep -qF "const barras = [...g.travadas.map((b) => (porRodadas ? comRodadaDoRolo(naRodadaDeAgora({ ...b })) : naRodadaDeAgora({ ...b }))), ...e.barras];" server/src/producao.js \
  || { echo "ERRO: producao.js sem as rodadas so do que falta / as barras fechadas por rodada — rode git pull antes"; exit 1; }
grep -qF "import { setoresDeCorte, oQueOSetorCorta, numeracaoDasRodadas } from './producao.js';" server/src/sequencia-plano.js \
  && grep -qF "const numDaRodada = numeracaoDasRodadas(d.rodadas);" server/src/sequencia-plano.js \
  || { echo "ERRO: sequencia-plano.js sem o no da rodada do papel nas etiquetas — rode git pull antes"; exit 1; }
grep -qF "A NUMERAÇÃO DAS RODADAS mudou — agora" server/src/plano-emitido.js && grep -qF "A NUMERAÇÃO DAS RODADAS mudou — agora" server/src/producao-pedido.js \
  && grep -qF "só ganha número a rodada que ainda tem o que cortar" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js / producao-pedido.js sem a conferencia da numeracao das rodadas — rode git pull antes"; exit 1; }
grep -qF "rodadasNumeradas: false," pcp/public/assets/js/producao.js && grep -qF "const rodadaSemCorte = (r, oQue) => {" pcp/public/assets/js/producao.js \
  && grep -qF "fora das rodadas — fica como foi cortado" pcp/public/assets/js/producao.js \
  && grep -qF "fora das rodadas — as barras ficam como foram cortadas, com o nº do papel" pcp/public/assets/js/producao.js \
  && grep -qF "assets/js/producao.js?v=20261216b" pcp/public/producao.html \
  || { echo "ERRO: a pagina do lote sem as rodadas so do que falta (producao.js / producao.html em 20261215a) — rode git pull antes"; exit 1; }
grep -qF "test/perfis-limites.test.mjs test/rodadas-so-o-que-falta.test.mjs" server/package.json \
  && grep -qF "o já cortado NÃO entra nas rodadas: numeração 1, 2, 3… sem buraco, só do que falta cortar" server/test/rodadas-so-o-que-falta.test.mjs \
  && grep -qF "perfis casados: cada rodada fecha as suas barras" server/test/rodadas-so-o-que-falta.test.mjs \
  || { echo "ERRO: npm test nao cobre as rodadas so do que falta (server/package.json, server/test/rodadas-so-o-que-falta.test.mjs)"; exit 1; }
# ── o cliente e o endereço da instalação no documento 4 (14/12/2026, 2026.12.14d)
[ -f server/src/cliente-instalacao.js ] || { echo "ERRO: server/src/cliente-instalacao.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/cliente-instalacao.test.mjs ] || { echo "ERRO: server/test/cliente-instalacao.test.mjs ausente — rode git pull antes"; exit 1; }
grep -qF "export function quadroDaInstalacao({ local = null, detalhe = null, motivo = null } = {}, doc = null) {" server/src/cliente-instalacao.js \
  && grep -qF "export async function lerClienteDaInstalacao(pedido, {" server/src/cliente-instalacao.js \
  && grep -qF "undefined, { timeoutMs: TIMEOUT_MS })" server/src/cliente-instalacao.js \
  && grep -qF "export const TIMEOUT_MS = 3000;" server/src/cliente-instalacao.js && grep -qF "export const CACHE_OK_MS = 60_000;" server/src/cliente-instalacao.js \
  && grep -qF "export function enderecoDe(x) {" server/src/cliente-instalacao.js \
  || { echo "ERRO: cliente-instalacao.js sem o quadro do cliente / a leitura no Comercial com timeout curto e cache — rode git pull antes"; exit 1; }
grep -qF "export async function chamar(metodo, caminho, body, { timeoutMs = 8000 } = {}) {" server/src/comercial-client.js \
  && grep -qF "signal: AbortSignal.timeout(timeoutMs)," server/src/comercial-client.js \
  || { echo "ERRO: comercial-client.js sem o timeout por chamada — rode git pull antes"; exit 1; }
grep -qF "import { lerClienteDaInstalacao, quadroDaInstalacao } from '../cliente-instalacao.js';" server/src/routes/pcp.js \
  && grep -qF "const clienteInst = lerClienteDaInstalacao(pedido).catch(() => ({ local: null, detalhe: null, motivo: 'erro' }));" server/src/routes/pcp.js \
  && grep -qF "cliente_instalacao: quadroDaInstalacao(await clienteInst, lote)," server/src/routes/pcp.js \
  || { echo "ERRO: GET /pedido/producao sem o cliente_instalacao (routes/pcp.js) — rode git pull antes"; exit 1; }
grep -qF "function quadroDoCliente() {" pcp/public/assets/js/producao.js && grep -qF '${quadroDoCliente()}' pcp/public/assets/js/producao.js \
  && grep -qF "Dados completos do cliente indisponíveis agora — confira o endereço no pedido antes de sair." pcp/public/assets/js/producao.js \
  && grep -qF ".ci { border: 1.5px solid var(--preto); margin: 0 0 10px; break-inside: avoid; background: #fff; }" pcp/public/producao.html \
  || { echo "ERRO: a pagina do lote sem o quadro do cliente no documento 4 (producao.js / producao.html) — rode git pull antes"; exit 1; }
grep -qF "test/especificacao-lote.test.mjs test/cliente-instalacao.test.mjs" server/package.json \
  && grep -qF "node --check src/cliente-instalacao.js" server/package.json \
  && grep -qF 'endereço da instalação: o "outro endereço de entrega" do pedido vence o do cadastro' server/test/cliente-instalacao.test.mjs \
  || { echo "ERRO: npm test / npm run check nao cobrem o quadro do cliente (server/package.json, server/test/cliente-instalacao.test.mjs)"; exit 1; }
# ── a ficha de instalação: a especificação completa de cada peça no documento 4 (14/12/2026, 2026.12.14c)
[ -f server/src/especificacao-peca.js ] || { echo "ERRO: server/src/especificacao-peca.js ausente — rode git pull antes"; exit 1; }
[ -f server/src/especificacao-pedido.js ] || { echo "ERRO: server/src/especificacao-pedido.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/especificacao-peca.test.mjs ] || { echo "ERRO: server/test/especificacao-peca.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/especificacao-paridade.test.mjs ] || { echo "ERRO: server/test/especificacao-paridade.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/especificacao-lote.test.mjs ] || { echo "ERRO: server/test/especificacao-lote.test.mjs ausente — rode git pull antes"; exit 1; }
[ -f server/test/fixtures/opcoes-da-peca-comercial.json ] || { echo "ERRO: server/test/fixtures/opcoes-da-peca-comercial.json ausente (a paridade com o Comercial) — rode git pull antes"; exit 1; }
grep -qF "export function especificacaoDaPeca({ item, medidas = null, produtoNome = null, rotulos = rotulosVazios() } = {}) {" server/src/especificacao-peca.js \
  && grep -qF "export function opcoesDaVenda(spec, rotulos = rotulosVazios(), { jaImpresso = [], acionamento = null, acabamento = null } = {}) {" server/src/especificacao-peca.js \
  && grep -qF "export const ehZero = (t) =>" server/src/especificacao-peca.js \
  && grep -qF "if (!t || ehZero(t) || CRU.has(semAcento(t))) return;" server/src/especificacao-peca.js \
  && grep -qF "if (typeof v === 'boolean') return v ? 'Sim' : 'Não';" server/src/especificacao-peca.js \
  || { echo "ERRO: especificacao-peca.js sem a especificacao completa da peca (ou sem o layout sem ruido: zero, Sim/Nao) — rode git pull antes"; exit 1; }
grep -qF "export async function comEspecificacao(doc, pedido, { exec = q, rotulosDe = buscarRotulosDasOpcoes } = {}) {" server/src/especificacao-pedido.js \
  && grep -qF "export async function buscarRotulosDasOpcoes() {" server/src/produtos-client.js \
  && grep -qF "import { comEspecificacao } from '../especificacao-pedido.js';" server/src/routes/pcp.js \
  && grep -qF "const lote = await comEspecificacao(doc, pedido);" server/src/routes/pcp.js \
  && grep -qF "...lote, etiquetas: await etiquetasImpressas(pedido, doc).catch(() => null)," server/src/routes/pcp.js \
  || { echo "ERRO: GET /pedido/producao sem a especificacao de cada peca (especificacao-pedido.js / produtos-client.js / routes/pcp.js) — rode git pull antes"; exit 1; }
grep -qF "const especDaPeca = (p) => {" pcp/public/assets/js/producao.js && grep -qF "const semRuido = (t) => {" pcp/public/assets/js/producao.js \
  && grep -qF '<span class="obs">' pcp/public/assets/js/producao.js && grep -qF "return blocos.map((b) => \`<tbody class=\"blk\">\${b.html}</tbody>\`).join('');" pcp/public/assets/js/producao.js \
  && grep -qF "tbody.blk { break-inside: avoid; }" pcp/public/producao.html && grep -qF "tr.item .par { display: inline-block; max-width: 100%; }" pcp/public/producao.html \
  || { echo "ERRO: a pagina do lote sem a ficha de instalacao (producao.js docEntrega / producao.html) — rode git pull antes"; exit 1; }
grep -qF "test/especificacao-peca.test.mjs test/especificacao-paridade.test.mjs test/especificacao-lote.test.mjs" server/package.json \
  && grep -qF "ficha de instalação sem ruído: vazio e ZERO não saem; Sim/Não com maiúscula; nenhum true/false/null cru" server/test/especificacao-peca.test.mjs \
  || { echo "ERRO: npm test nao cobre a especificacao da peca / o layout da ficha de instalacao (server/package.json, server/test/especificacao-peca.test.mjs)"; exit 1; }
# ── etiquetas: só as peças que ainda não foram baixadas no setor (14/12/2026, 2026.12.14b)
grep -qF "export function baixasPorPeca(linhas)" server/src/etiquetas-selecao.js && grep -qF "export function foiBaixada(baixas, pecaId, setorId)" server/src/etiquetas-selecao.js \
  && grep -qF "if (sel.nao_baixadas && e.baixada === true) { porBaixa.add(id); continue; }" server/src/etiquetas-selecao.js \
  && grep -qF "bruto.nao_baixadas !== undefined && typeof bruto.nao_baixadas !== 'boolean'" server/src/etiquetas-selecao.js \
  || { echo "ERRO: etiquetas-selecao.js sem o 'so as que ainda nao foram baixadas' — rode git pull antes"; exit 1; }
grep -qF "...(baixadas ? { baixada: foiBaixada(baixadas, p.peca_id, setor.id) } : {})," server/src/etiquetas.js \
  && grep -qF "SELECT peca_id, setor_id FROM pcp_peca_etapas WHERE peca_id = ANY(" server/src/etiquetas.js \
  && grep -qF "dadosEtiquetas(pedidos, { setorIds, baixas: true })" server/src/routes/etiquetas.js \
  && grep -qF "...(sel.nao_baixadas ? { ja_baixadas: jaBaixadas } : {})," server/src/routes/etiquetas.js \
  || { echo "ERRO: a previa/impressao das etiquetas nao olha a baixa do setor (etiquetas.js / routes/etiquetas.js) — rode git pull antes"; exit 1; }
grep -qF 'id="etq-f-baixa"' pcp/public/assets/js/etiquetas.js && grep -qF "...(etqFiltro.naoBaixadas ? { nao_baixadas: true } : {})" pcp/public/assets/js/etiquetas.js \
  && grep -qF "&& !(f && f.naoBaixadas && e.baixada === true));" pcp/public/assets/js/etiquetas-selecao.js \
  || { echo "ERRO: a aba Etiquetas sem a caixa 'so as pecas que ainda nao foram baixadas neste setor' — rode git pull antes"; exit 1; }
grep -qF 'assets/js/etiquetas-selecao.js?v=20261214b' pcp/public/index.html && grep -qF 'assets/js/etiquetas.js?v=20261214b' pcp/public/index.html \
  || { echo "ERRO: index.html nao versiona os scripts das etiquetas em 20261214b (o navegador ficaria com o antigo) — rode git pull antes"; exit 1; }
grep -qF "baixas: em cada setor sai só a peça que ainda não foi baixada NELE" server/test/etiquetas-selecao.test.mjs \
  && grep -qF "baixas: SEM a caixa nada muda" server/test/etiquetas-selecao.test.mjs \
  || { echo "ERRO: npm test nao cobre o 'so as que ainda nao foram baixadas' (server/test/etiquetas-selecao.test.mjs)"; exit 1; }
# ── o corte na ordem do tecido e imprimir só o que falta (14/12/2026, 2026.12.14a)
grep -q "export function sequenciaDoTecido" server/src/producao.js && grep -qF "const naOrdemDoTecido = conf.perfis_casados_ordem === 'tecido';" server/src/producao.js \
  && grep -qF "export const ORDENS_DOS_CASADOS = ['rolo', 'tecido'];" server/src/estrutura-peca.js && grep -qF "perfis_casados_ordem: 'rolo'," server/src/estrutura-peca.js \
  && grep -qF "d.perfis_casados_ordem !== undefined && !ORDENS_DOS_CASADOS.includes(d.perfis_casados_ordem)" server/src/routes/pcp.js \
  || { echo "ERRO: a ordem exata do tecido nos perfis casados nao esta no checkout (producao.js / estrutura-peca.js / rotas) — rode git pull antes"; exit 1; }
grep -qF "const soOQueFalta = (fn) => () => {" pcp/public/assets/js/producao.js && grep -qF "function notaDoJaCortado(oQue)" pcp/public/assets/js/producao.js \
  && grep -qF "tecido: soOQueFalta(docTecido), perfis: soOQueFalta(docPerfis)," pcp/public/assets/js/producao.js \
  && grep -qF '<span class="sinal">NA ORDEM DO TECIDO</span>' pcp/public/assets/js/producao.js && grep -qF 'id="pc-casados-ordem"' pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: as telas (imprimir so o que falta / a ordem do tecido nos Parametros) nao estao no checkout — rode git pull antes"; exit 1; }
grep -qF "assets/js/producao.js?v=20261216b" pcp/public/producao.html && grep -qF "producao-cadastros.js?v=20261214a" pcp/public/index.html \
  && grep -qF "manual.js?v=20261216b" pcp/public/index.html && grep -qF "custo-real.js?v=20261214a" pcp/public/custo-real.html \
  || { echo "ERRO: as paginas nao versionam os scripts (producao.js em 20261215a; producao-cadastros/manual/custo-real em 20261214a) — o navegador ficaria com o antigo; rode git pull antes"; exit 1; }
grep -qF "14/12 — sequenciaDoTecido" server/test/perfis-casados.test.mjs && grep -qF "14/12 — perfis_casados_ordem" server/test/perfis-casados.test.mjs \
  || { echo "ERRO: npm test nao cobre a ordem exata do tecido (server/test/perfis-casados.test.mjs)"; exit 1; }
# ── a sobra mínima e a perda tolerável POR PERFIL (12/12/2026, a "2026.12.12c") e o replanejar depois do já cortado (14/12, T1)
[ -f server/test/perfis-limites.test.mjs ] && [ -f server/test/baixa-corte-t1a.test.mjs ] && [ -f server/test/baixa-corte-t1-ajuste.test.mjs ] \
  && grep -qF "test/perfis-limites.test.mjs" server/package.json && grep -qF "test/baixa-corte-t1a.test.mjs" server/package.json \
  && grep -qF "test/baixa-corte-t1-ajuste.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre os limites por perfil / o replanejar depois do ja cortado — rode git pull antes"; exit 1; }
grep -q "export function limitesDosPerfis" server/src/estrutura-peca.js && grep -q "export function perfisParaOsLimites" server/src/producao.js \
  && grep -qF 'id="pc-perfis-limites"' pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: a sobra minima e a perda toleravel POR PERFIL nao estao no checkout — rode git pull antes"; exit 1; }
grep -qF "CREATE TABLE IF NOT EXISTS pcp_tecido_descontado (" server/src/db.js && grep -q "export function pecasProtegidas" server/src/corte-feito.js \
  && grep -q "export function lerMudancasDaBaixa" server/src/corte-feito.js && grep -q "export function renomesDesde" server/src/plano-emitido.js \
  && grep -q "export function parearCortes" server/src/producao.js \
  || { echo "ERRO: o replanejar depois do ja cortado (T1) nao esta no checkout (db.js / corte-feito.js / plano-emitido.js / producao.js) — rode git pull antes"; exit 1; }
# ── a revisão dos perfis casados (12/12/2026, 2026.12.12b)
grep -q "export function ordemDoCorte" server/src/plano-emitido.js && grep -qF "ordem: ordemDoCorte(pl)," server/src/producao-pedido.js \
  || { echo "ERRO: o 'so os perfis' com a ordem do corte da emissao nao esta no checkout — rode git pull antes"; exit 1; }
grep -qF "comTravadas(planoPerfis.encaixes);" server/src/producao.js && grep -qF "const comRodadaDoRolo = (b) =>" server/src/producao.js \
  && grep -qF "const comPendente = gt.filter((g) => g.ids.some((id) => comCorte.has(id)));" server/src/producao.js \
  || { echo "ERRO: a revisao das barras ja cortadas / da rodada do tecido cortado nao esta no checkout (producao.js) — rode git pull antes"; exit 1; }
grep -qF "manual.js?v=20261216b" pcp/public/index.html && grep -qF "ou a ordem das partes mudou" pcp/public/assets/js/manual.js \
  || { echo "ERRO: o manual da revisao (ordem das partes no 'so os perfis') nao esta no checkout — rode git pull antes"; exit 1; }
grep -q "transição da 2026.12.12a" server/test/perfis-casados.test.mjs && grep -q "sem rodadas (pedido inteiro), casado ou não" server/test/perfis-casados.test.mjs \
  || { echo "ERRO: npm test nao cobre a revisao dos perfis casados (server/test/perfis-casados.test.mjs)"; exit 1; }
# ── os perfis casados com o tecido, a baixa por rolo e por barra e o replanejar só os perfis (12/12/2026, 2026.12.12a)
grep -q "export function sequenciaCasada" server/src/producao.js && grep -q "export function chaveDoRolo" server/src/producao.js \
  && grep -qF "perfis_casados: perfisCasados," server/src/producao.js && grep -qF "tecido_mantido:" server/src/producao.js \
  && grep -qF "perfis_casados_com_tecido: true" server/src/estrutura-peca.js && grep -qF "perfis_casados_janela" server/src/estrutura-peca.js \
  || { echo "ERRO: os perfis casados com o tecido nao estao no checkout (producao.js / estrutura-peca.js) — rode git pull antes"; exit 1; }
grep -q "export function tecidoEmitidoServe" server/src/plano-emitido.js && grep -qF "manterTecido = false" server/src/producao-pedido.js \
  && grep -qF "codigo: 'tecido_nao_serve'" server/src/producao-pedido.js && grep -qF "manterTecido: req.body?.manter_tecido === true" server/src/routes/pcp.js \
  && grep -qF "manter_tecido" server/src/producao-emissao.js && grep -qF "perfis_casados_com_tecido: envie true" server/src/routes/pcp.js \
  || { echo "ERRO: o 'replanejar so os perfis' nao esta no checkout (plano-emitido / producao-pedido / producao-emissao / rotas) — rode git pull antes"; exit 1; }
grep -qF "porCoisa.perfis.barras = mb.perfis.barras" server/src/producao-pedido.js && grep -qF "perfisDoPlano" server/src/corte-feito.js \
  && grep -qF "que não estão no plano em vigor" server/src/corte-feito-db.js \
  || { echo "ERRO: a baixa por rolo e por barra nao esta no checkout (corte-feito / producao-pedido) — rode git pull antes"; exit 1; }
grep -qF "'ver-so-perfis'" pcp/public/assets/js/producao.js && grep -qF 'class="cf-rolo"' pcp/public/assets/js/producao.js \
  && grep -qF 'class="cf-barras"' pcp/public/assets/js/producao.js && grep -qF "CASADOS COM O TECIDO" pcp/public/assets/js/producao.js \
  && grep -qF ".b-rolo {" pcp/public/producao.html && grep -qF 'id="pc-casados"' pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: as telas dos perfis casados / baixa por rolo e barra / replanejar so os perfis nao estao no checkout — rode git pull antes"; exit 1; }
grep -qF "test/perfis-casados.test.mjs" server/package.json && [ -f server/test/perfis-casados.test.mjs ] \
  || { echo "ERRO: npm test nao cobre os perfis casados com o tecido (server/test/perfis-casados.test.mjs)"; exit 1; }
# ── a baixa do corte no tecido e nos perfis (11/12/2026, 2026.12.11c)
[ -f server/src/corte-feito.js ] && [ -f server/src/corte-feito-db.js ] \
  || { echo "ERRO: server/src/corte-feito.js / corte-feito-db.js ausentes — rode git pull antes"; exit 1; }
grep -q "export function baixaDoCorte" server/src/corte-feito.js && grep -q "export async function gravarBaixaDoCorte" server/src/corte-feito-db.js \
  && grep -qF "ADD COLUMN IF NOT EXISTS corte_feito JSONB" server/src/db.js && grep -qF "ADD COLUMN IF NOT EXISTS fim_manual BOOLEAN" server/src/db.js \
  && grep -qF "'/pedido/producao/corte-feito'" server/src/routes/pcp.js && grep -qF "cortadasPelasEtapas(pecas, setores, setoresCorte)" server/src/producao-pedido.js \
  && grep -qF "idsDe(b.cortes), b.rodada, 'perfis', " server/src/producao.js && grep -qF "'cf-gravar': () => umaVez(" pcp/public/assets/js/producao.js \
  || { echo "ERRO: a baixa do corte (tecido e perfis) nao esta no checkout — rode git pull antes"; exit 1; }
grep -q "BAIXA DO CORTE" server/test/producao.test.mjs && grep -q "corte-feito.js" server/package.json \
  || { echo "ERRO: npm test / npm run check nao cobrem a baixa do corte"; exit 1; }
# ── a sobra mínima no corte dos perfis (11/12/2026, 2026.12.11b)
grep -q "export function semRetalhoNasBarras" server/src/producao.js && grep -q "export function encaixarNaSequenciaSemRetalho" server/src/producao.js \
  || { echo "ERRO: producao.js sem a arrumacao sem retalho — rode git pull antes"; exit 1; }
grep -qF "retalho_dos_perfis: {" server/src/producao.js && grep -qF "const evitaRetalho = conf.perfis_evita_retalho !== false && (sobraMinimaCm > 0 || grupos.some((g) => sobraMinDe(g) > 0));" server/src/producao.js \
  || { echo "ERRO: producao.js (lote) sem a sobra minima nos perfis — rode git pull antes"; exit 1; }
grep -qF "perfis_evita_retalho: true," server/src/estrutura-peca.js && grep -qF "d.perfis_evita_retalho !== undefined" server/src/routes/pcp.js \
  || { echo "ERRO: o parametro perfis_evita_retalho (cadastro/rota) nao esta no checkout — rode git pull antes"; exit 1; }
grep -qF "const blocosPelaMedida = (niveis) => {" server/src/producao.js && grep -qF "serra_dos_perfis: serraDosPerfis," server/src/producao.js \
  && grep -qF "perfis_serra_limite_pct: 10," server/src/estrutura-peca.js && grep -qF "'pc-serra-limite'" pcp/public/assets/js/producao-cadastros.js \
  && grep -qF "ORDEM PARA A SERRA" pcp/public/assets/js/producao.js \
  || { echo "ERRO: a ordem para a serra nao esta no checkout — rode git pull antes"; exit 1; }
grep -q "export function niveisDaSequencia" server/src/producao.js && grep -qF "migracao_perfil_guia_topo" server/src/db.js \
  || { echo "ERRO: a sequencia pelo perfil de CIMA (niveis) nao esta no checkout — rode git pull antes"; exit 1; }
grep -q "export async function travaDoCorte" server/src/producao-emissao.js && grep -qF "corte_iniciado" server/src/producao-emissao.js \
  || { echo "ERRO: a trava do corte comecado nao esta no checkout — rode git pull antes"; exit 1; }
grep -q "export function travadoDoPlano" server/src/producao.js && grep -qF "ADD COLUMN IF NOT EXISTS cortado JSONB" server/src/db.js \
  && grep -qF "'/pedido/producao/cortado'" server/src/routes/pcp.js && grep -q "async function tecidoDoQueFalta" server/src/producao-pedido.js \
  && grep -qF "'jc-limpar'" pcp/public/assets/js/producao.js \
  || { echo "ERRO: o JA CORTADO (replanejar so o que falta) nao esta no checkout — rode git pull antes"; exit 1; }
grep -qF 'id="pc-sem-retalho"' pcp/public/assets/js/producao-cadastros.js && grep -qF '<span class="sinal">SOBRA MÍNIMA</span>' pcp/public/assets/js/producao.js \
  || { echo "ERRO: as telas (Parametros / Corte dos perfis) sem a sobra minima — rode git pull antes"; exit 1; }
[ -f server/test/perfis-sem-retalho.test.mjs ] && grep -q "perfis-sem-retalho.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre a arrumacao sem retalho"; exit 1; }
# ── os rolos do estoque escolhidos à mão para qualquer peça (10/12/2026, 2026.12.10a)
grep -qF "return { avisos };" server/src/tecido-estoque.js && grep -qF "avisos.push(\`O cômodo «\${comodo}» ficou dividido entre rolos que NÃO são iguais" server/src/tecido-estoque.js \
  || { echo "ERRO: tecido-estoque.js ainda recusa o comodo em rolos nao iguais — rode git pull antes"; exit 1; }
grep -qF "const { avisos } = conferirDivisaoDoPedido(" server/src/tecido-estoque-db.js && grep -qF "rolos de larguras diferentes e que NÃO são iguais entre si são aceitos" server/src/tecido-estoque-db.js \
  || { echo "ERRO: tecido-estoque-db.js (gravarDivisao) ainda recusa rolos nao iguais / de outra largura — rode git pull antes"; exit 1; }
grep -qF "'div-abrir-tecido': (el) => abrir(null," pcp/public/assets/js/producao-divisao.js && grep -qF "ed.rolos = [{ id: 0, codigo: 'AUTOMÁTICO' }, ...rolos];" pcp/public/assets/js/producao-divisao.js \
  || { echo "ERRO: producao-divisao.js (pagina) sem o editor do tecido inteiro / a coluna AUTOMATICO — rode git pull antes"; exit 1; }
grep -qF 'producao-divisao.js?v=20261210a' pcp/public/producao.html && grep -qF '.divm-col.auto {' pcp/public/producao.html \
  || { echo "ERRO: producao.html sem a versao nova do producao-divisao.js — rode git pull antes"; exit 1; }
grep -qF "o cômodo em rolos não iguais AVISA (10/12)" server/test/tecido-estoque.test.mjs \
  || { echo "ERRO: npm test nao cobre o aviso do comodo em rolos nao iguais"; exit 1; }
# ── a quebra entre um perfil e outro + resumo por rodada e por perfil (09/12/2026, 2026.12.09e)
grep -qF "function contaDasBarras(x, barras)" pcp/public/assets/js/producao.js && grep -qF "function resumoPorRodada(rodadas)" pcp/public/assets/js/producao.js && grep -qF 'RESUMO DA RODADA ${nRodada(r.n)} — por perfil' pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o resumo por rodada e por perfil — rode git pull antes"; exit 1; }
grep -qF '.perfil-bl { break-inside: avoid; }' pcp/public/producao.html && grep -qF 'assets/js/producao.js?v=20261216b' pcp/public/producao.html \
  || { echo "ERRO: producao.html sem a quebra entre os perfis / a versao nova do producao.js — rode git pull antes"; exit 1; }
# ── os cortes da mesma peça na MESMA SEQUÊNCIA em todos os perfis (09/12/2026, 2026.12.09d)
grep -qF "export function encaixarNaSequencia(cortes, barraCm" server/src/producao.js && grep -qF "export function escolherPerfilGuia(grupos" server/src/producao.js \
  || { echo "ERRO: producao.js sem o encaixe na sequencia da guia — rode git pull antes"; exit 1; }
grep -qF "sequencia_dos_perfis: guia" server/src/producao.js && grep -qF "barras_no_melhor_encaixe: melhor.get(g).n_barras" server/src/producao.js \
  || { echo "ERRO: producao.js nao diz a guia e o custo da sequencia — rode git pull antes"; exit 1; }
grep -qF "perfis_mesma_sequencia: true," server/src/estrutura-peca.js && grep -qF "perfil_guia: typeof o.perfil_guia === 'string'" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem o parametro da mesma sequencia — rode git pull antes"; exit 1; }
grep -qF "d.perfis_mesma_sequencia !== undefined && typeof d.perfis_mesma_sequencia !== 'boolean'" server/src/routes/pcp.js && grep -qF "materiais_de_barra: [...materiaisDeBarra.values()]" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a validacao e a lista do perfil-guia — rode git pull antes"; exit 1; }
grep -qF 'id="pc-mesma-seq"' pcp/public/assets/js/producao-cadastros.js && grep -qF "perfil_guia: document.getElementById('pc-guia').value" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: tela dos Parametros sem a mesma sequencia — rode git pull antes"; exit 1; }
grep -qF "const papelNaSequencia = (x) =>" pcp/public/assets/js/producao.js && grep -qF 'span class="sinal">A SEQUÊNCIA' pcp/public/assets/js/producao.js \
  || { echo "ERRO: Corte dos perfis sem a guia da sequencia — rode git pull antes"; exit 1; }
grep -qF "MESMA SEQUÊNCIA no lote: os outros perfis seguem a ordem das peças do perfil-guia" server/test/producao-estrutura.test.mjs \
  || { echo "ERRO: npm test nao cobre a mesma sequencia nos perfis"; exit 1; }
grep -qF "a mesma sequência nos perfis:" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js nao diz a guia da sequencia"; exit 1; }
grep -qF "export function ordemDosCandidatos(grupos)" server/src/producao.js && grep -qF "for (const m of ordemDosCandidatos(candidatos))" server/src/producao.js \
  || { echo "ERRO: producao.js sem a guia automatica pelo menor numero de barras a mais — rode git pull antes"; exit 1; }
grep -qF "const naAberta = !!atual && atual.sobra >= falta - FOLGA;" server/src/producao.js \
  || { echo "ERRO: producao.js sem o resto da emenda na barra aberta — rode git pull antes"; exit 1; }
grep -qF "'migracao_perfil_guia_bando'" server/src/db.js && grep -qF "chaveMaterial(m) === 'bando vision'" server/src/db.js \
  || { echo "ERRO: db.js sem a migracao do perfil-guia (Bando Vision) — rode git pull antes"; exit 1; }
grep -qF "sequencia_de_corte: 'pedido', perfis_mesma_sequencia: false }" server/src/producao-pedido.js \
  || { echo "ERRO: producao-pedido.js: o modo compativel ainda segue a guia — rode git pull antes"; exit 1; }
grep -qF "pc-guia-lista" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: tela dos Parametros sem a lista dos perfis da sequencia — rode git pull antes"; exit 1; }
grep -qF "com EMENDAS (cortes maiores que a barra): o MENOR nº de barras para a ordem fixa" server/test/producao-estrutura.test.mjs \
  || { echo "ERRO: npm test nao cobre a emenda na sequencia"; exit 1; }
# ── o filtro por RODADA do corte dos perfis nas etiquetas (09/12/2026, 2026.12.09c)
grep -qF "export function rodadaDosPerfisDaPeca(x)" server/src/sequencia-plano.js && grep -qF "rodada_n: numDaRodada.get(Number(r.n)), rodada_total: rodadas.length," server/src/sequencia-plano.js \
  || { echo "ERRO: sequencia-plano.js sem a rodada do corte dos perfis — rode git pull antes"; exit 1; }
grep -qF "rodada_perfis: noPerfis.has(Number(e.peca_id))" server/src/etiquetas-sequencia.js \
  || { echo "ERRO: etiquetas-sequencia.js nao leva a rodada em cada etiqueta — rode git pull antes"; exit 1; }
grep -qF "const chaveRodada = (e) =>" pcp/public/assets/js/etiquetas-selecao.js && grep -qF "'Rodada do corte dos perfis'" pcp/public/assets/js/etiquetas.js \
  || { echo "ERRO: tela das etiquetas sem o filtro da rodada — rode git pull antes"; exit 1; }
grep -qF 'assets/js/etiquetas-selecao.js?v=20261214b' pcp/public/index.html && grep -qF 'assets/js/etiquetas.js?v=20261214b' pcp/public/index.html \
  || { echo "ERRO: index.html sem a versao nova dos scripts das etiquetas — rode git pull antes"; exit 1; }
grep -qF "rodada do corte dos perfis da etiqueta (09/12/2026)" server/test/sequencia-plano.test.mjs \
  || { echo "ERRO: npm test nao cobre a rodada das etiquetas"; exit 1; }
# ── a Estrutura errada de um item (09/12/2026, 2026.12.09b): quadro com os itens e as pecas, troca, busca pela etiqueta
grep -qF "venda_estrutura: daVenda.estrutura ?" server/src/producao.js && grep -qF "g.itensMap.get(p.item_id).pecas.push(identificacao(p));" server/src/producao.js \
  || { echo "ERRO: producao.js sem os itens e a Estrutura da venda na conferencia — rode git pull antes"; exit 1; }
grep -qF "'/pedido/producao/estrutura-da-venda'," server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a rota PUT /pedido/producao/estrutura-da-venda — rode git pull antes"; exit 1; }
grep -qF "'estr-venda': (el) => comErro(" pcp/public/assets/js/producao.js && grep -qF 'assets/js/producao.js?v=20261216b' pcp/public/producao.html \
  || { echo "ERRO: producao.js (pagina) sem o quadro da Estrutura da venda — rode git pull antes"; exit 1; }
grep -qF "function casaBuscaDaFila(item, q)" pcp/public/assets/js/app.js && grep -qF "get('item'));" pcp/public/assets/js/app.js && grep -qF 'assets/js/app.js?v=20261209b' pcp/public/index.html \
  || { echo "ERRO: app.js sem a busca pela etiqueta / o ?item= — rode git pull antes"; exit 1; }
grep -qF "venda_estrutura: { id: idDa('soft-sheer-bando-vision')" server/test/producao-estrutura.test.mjs \
  || { echo "ERRO: npm test nao cobre a lista dos itens com a Estrutura diferente da venda"; exit 1; }
# ── materiais das estruturas (09/12/2026): renomear em massa, nomes parecidos, previa, historico; "sai de" no lote
[ -f server/test/materiais-estruturas.test.mjs ] \
  || { echo "ERRO: falta server/test/materiais-estruturas.test.mjs — rode git pull antes"; exit 1; }
grep -q "test/materiais-estruturas.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre os materiais das estruturas"; exit 1; }
grep -q "CREATE TABLE IF NOT EXISTS pcp_estrutura_mudancas" server/src/db.js \
  || { echo "ERRO: db.js sem a tabela do historico das mudancas em massa (pcp_estrutura_mudancas) — rode git pull antes"; exit 1; }
grep -q "estrutura/materiais/historico/:id/desfazer" server/src/routes/pcp.js && grep -q "estrutura/materiais/previa" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem as rotas da previa e do historico dos materiais — rode git pull antes"; exit 1; }
grep -q "export function nomesParecidos" server/src/estrutura-peca.js && grep -q "export function planoDoDesfazer" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem os nomes parecidos / o desfazer — rode git pull antes"; exit 1; }
grep -q "MATERIAL DA BARRA" server/src/producao.js && grep -q "function deDoGrupo" server/src/producao.js \
  || { echo "ERRO: producao.js sem o 'sai de' e o aviso do material da barra — rode git pull antes"; exit 1; }
grep -q "pcdHtmlPrevia" pcp/public/assets/js/producao-cadastros.js && grep -q "deDoPerfil" pcp/public/assets/js/producao.js \
  || { echo "ERRO: as telas da previa dos materiais / do 'sai de' nao estao no checkout — rode git pull antes"; exit 1; }
grep -q "'--materiais'" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem a conferencia --materiais — rode git pull antes"; exit 1; }
grep -q "estq-f-juntos" pcp/public/assets/js/tecido-estoque.js && grep -q "estqEsperarCarga" pcp/public/assets/js/tecido-estoque.js \
  || { echo "ERRO: tecido-estoque.js sem as correcoes da etiqueta dos rolos — rode git pull antes"; exit 1; }
# a revisao adversarial de 09/12: conjunto, desfazer em ordem, versao da Estrutura, apontamentos, rolos
grep -q "export function previaDoConjunto" server/src/estrutura-peca.js && grep -q "export function mudancasPosteriores" server/src/estrutura-peca.js && grep -q "export function deParaDosRenomes" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem a previa do conjunto / o desfazer em ordem / o de-para dos renomes (revisao de 09/12) — rode git pull antes"; exit 1; }
grep -q "ADD COLUMN IF NOT EXISTS confirmadas JSONB" server/src/db.js && grep -q "estrutura_mudou" server/src/routes/pcp.js && grep -q "atencao_nao_confirmada" server/src/routes/pcp.js \
  || { echo "ERRO: db.js / routes/pcp.js sem as confirmacoes, a versao da Estrutura e a ATENCAO exigida (revisao de 09/12) — rode git pull antes"; exit 1; }
grep -q "async function moverApontamentosRenomeados(client, pedido, desde" server/src/producao-emissao.js && grep -q "export function chaveRenomeada" server/src/plano-emitido.js \
  || { echo "ERRO: producao-emissao.js / plano-emitido.js sem o consumo apontado acompanhando o renomear (revisao de 09/12) — rode git pull antes"; exit 1; }
grep -q "function recarregarListaEstrutura" pcp/public/assets/js/app.js && grep -q "function pcdGrupoDoEditor" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: app.js / producao-cadastros.js sem as telas da revisao de 09/12 — rode git pull antes"; exit 1; }
grep -q "function estqJuntosMudou" pcp/public/assets/js/tecido-estoque.js && grep -q "ESTQ.ultimaCarga" pcp/public/assets/js/tecido-estoque.js && grep -q "do que na entrada" server/src/tecido-estoque-db.js && grep -qF "const volta = antes !== 'todas' ? antes : (ESTQ.situacaoAntes || 'todas');" pcp/public/assets/js/tecido-estoque.js \
  || { echo "ERRO: tecido-estoque.js / tecido-estoque-db.js sem as correcoes dos rolos da revisao de 09/12 — rode git pull antes"; exit 1; }
# ── etiqueta dos rolos de tecido (08/12/2026): desenho puro, tela, colunas no boot, rota e teste
[ -f pcp/public/assets/js/etiqueta-rolo.js ] && [ -f server/test/etiqueta-rolo.test.mjs ] \
  || { echo "ERRO: faltam pcp/public/assets/js/etiqueta-rolo.js / server/test/etiqueta-rolo.test.mjs — rode git pull antes"; exit 1; }
grep -q "ALTER TABLE pcp_tecido_rolos ADD COLUMN IF NOT EXISTS etiqueta_vezes" server/src/db.js && grep -q "ALTER TABLE pcp_tecido_rolos ADD COLUMN IF NOT EXISTS etiqueta_em" server/src/db.js \
  || { echo "ERRO: db.js sem as colunas da etiqueta do rolo (etiqueta_vezes, etiqueta_em)"; exit 1; }
grep -q "r.post('/rolos/etiquetas', requireCsrf, LER, ETIQUETA" server/src/routes/tecido-estoque.js && grep -q "export async function registrarEtiquetas" server/src/tecido-estoque-db.js \
  || { echo "ERRO: falta a rota POST /api/pcp/tecido/rolos/etiquetas (registrarEtiquetas)"; exit 1; }
grep -q "function estqEtiquetas(" pcp/public/assets/js/tecido-estoque.js && grep -q "function estqAbrirRolo(" pcp/public/assets/js/tecido-estoque.js \
  || { echo "ERRO: tecido-estoque.js sem a tela das etiquetas dos rolos / o QR do rolo"; exit 1; }
grep -qF 'assets/js/etiqueta-rolo.js?v=20261208f' pcp/public/index.html && grep -qF 'assets/js/tecido-estoque.js?v=20261209a' pcp/public/index.html \
  || { echo "ERRO: index.html sem etiqueta-rolo.js / tecido-estoque.js na versao 20261208f"; exit 1; }
# a revisao adversarial (08/12): teto da lista recebida antes do laco, 500 rolos na tela como no servidor, metros na
# entrada editaveis, o aviso do que nao coube medido em cada rolo e o grupo de iguais que quebra na etiqueta alta
grep -qF "export const MAX_IDS_RECEBIDOS_ETIQUETAS" server/src/tecido-estoque.js && grep -qF "'metros_entrada', 'grupo'" server/src/tecido-estoque-db.js \
  || { echo "ERRO: tecido-estoque.js / tecido-estoque-db.js sem as correcoes da revisao (teto dos ids, metros na entrada)"; exit 1; }
grep -qF "const ROLOS_MAX = 500;" pcp/public/assets/js/etiqueta-rolo.js && grep -qF ".etr-alta .etr-ig { white-space:normal" pcp/public/assets/js/etiqueta-rolo.js \
  || { echo "ERRO: etiqueta-rolo.js sem as correcoes da revisao (500 rolos, iguais em 2 linhas na etiqueta alta)"; exit 1; }
grep -qF "function estqEtqMedirCortes(" pcp/public/assets/js/tecido-estoque.js && grep -qF "function estqBuscaPronta(" pcp/public/assets/js/tecido-estoque.js \
  || { echo "ERRO: tecido-estoque.js sem as correcoes da revisao (aviso de cada rolo, leitor no campo Rolo)"; exit 1; }
grep -q "estqAbrirRolo(roloQR.trim())" pcp/public/assets/js/app.js \
  || { echo "ERRO: app.js sem o atalho do QR do rolo (index.html?rolo=)"; exit 1; }
grep -q "test/etiqueta-rolo.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre a etiqueta do rolo"; exit 1; }
# ── custo real da materia-prima (08/12/2026): modulo puro, banco, rotas so do administrador, tela e teste
[ -f server/src/custo-real.js ] && [ -f server/src/custo-real-db.js ] && [ -f pcp/public/custo-real.html ] && [ -f pcp/public/assets/js/custo-real.js ] \
  || { echo "ERRO: faltam os arquivos do custo real (custo-real.js, custo-real-db.js, custo-real.html) — rode git pull antes"; exit 1; }
grep -q "CREATE TABLE IF NOT EXISTS pcp_custo_real" server/src/db.js \
  || { echo "ERRO: db.js sem a tabela pcp_custo_real"; exit 1; }
grep -q "r.get('/pedido/producao/custo', requireAdmin" server/src/routes/pcp.js && grep -q "r.post('/pedido/producao/custo', requireCsrf, requireAdmin" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem as rotas do custo real (so administrador)"; exit 1; }
grep -qF "extras.rota === 'relatorio-orcamento'" server/src/produtos-client.js && grep -q "export async function buscarMateriaisNucleo" server/src/produtos-client.js \
  || { echo "ERRO: produtos-client.js sem o relatorio de custo / o catalogo de materiais do Nucleo"; exit 1; }
grep -q "test/custo-real.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre o custo real"; exit 1; }
# ── conferencia dos cortes (07/12): o par de medida igual vence o nome parecido; o aviso diz de onde sai cada medida
grep -qF "const naoAdiar = new Set();" server/src/estrutura-peca.js \
  || { echo "ERRO: estrutura-peca.js sem a correcao da conferencia dos cortes (o rolete seria comparado com a Base Duo)"; exit 1; }
grep -q "Os perfis saem pelas medidas da Estrutura do PCP; o tecido, pelo plano do Núcleo" server/src/producao.js \
  || { echo "ERRO: producao.js sem o aviso novo da conferencia dos cortes"; exit 1; }
grep -q "A conferência dos cortes mudou" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js nao compara a conferencia dos cortes (o plano JA EMITIDO nao poderia ser reemitido)"; exit 1; }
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
grep -q "producao.js?v=20261216b" pcp/public/producao.html && grep -q "producao-cadastros.js?v=20261214a" pcp/public/index.html \
  || { echo "ERRO: as paginas nao versionam producao.js em 20261208b / producao-cadastros.js em 20261130b (o navegador ficaria com o script antigo)"; exit 1; }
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
grep -q "etiquetas.js?v=20261214b" pcp/public/index.html && grep -q "app.js?v=20261209b" pcp/public/index.html \
  || { echo "ERRO: index.html nao versiona etiquetas.js / app.js em 20261208b"; exit 1; }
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
# ── desta entrega (30/11): a peça cortada pelo que tem para cortar, as colunas do andamento, o caminho das linhas
grep -q "export function oQueOSetorCorta" server/src/producao.js \
  || { echo "ERRO: producao.js sem a leitura do que cada setor de corte corta — rode git pull antes"; exit 1; }
grep -q "export function oQueAPecaCorta" server/src/producao.js \
  || { echo "ERRO: producao.js sem a leitura do que a peca tem para cortar"; exit 1; }
grep -q "export function setoresDasPecas" server/src/producao.js \
  || { echo "ERRO: producao.js sem os setores por onde as pecas do pedido passam"; exit 1; }
grep -q "const cortando = corte.ids.some" server/src/producao.js \
  || { echo "ERRO: producao.js ainda exige TODOS os setores de corte da peca sem roteiro"; exit 1; }
grep -q "precisa: oQueAPecaCorta(p)" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js nao leva ao andamento o que a peca do plano emitido tem para cortar"; exit 1; }
grep -q "doc.setores_do_pedido = setoresDasPecas" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js sem as colunas do andamento do plano emitido"; exit 1; }
grep -q "no_pedido: (doc.setores_do_pedido" server/src/producao-pedido.js \
  || { echo "ERRO: producao-pedido.js nao diz quais setores sao coluna do andamento do pedido"; exit 1; }
grep -q "export function conferirRoteirosDasLinhas" server/src/roteiro.js \
  || { echo "ERRO: roteiro.js sem a conferencia do caminho das linhas sem Estrutura"; exit 1; }
grep -q "r.put('/producao/roteiro-linhas'" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem a rota do caminho das linhas sem Estrutura"; exit 1; }
grep -q "oQueOSetorCorta(setor && setor.nome)" server/src/sequencia-plano.js \
  || { echo "ERRO: sequencia-plano.js nao usa a mesma leitura do nome do setor"; exit 1; }
grep -q "roteirosDasLinhas" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem o caminho das linhas na conferencia"; exit 1; }
grep -q "function pcdSalvarLinhas" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: producao-cadastros.js sem o cadastro do caminho das linhas sem Estrutura"; exit 1; }
grep -q 'id="pc-corte-vigor"' pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: producao-cadastros.js sem o quadro do setor de corte em vigor"; exit 1; }
grep -q 'id="setores-fora"' pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) desenha uma coluna para todo setor (nao cabe na folha com as celulas)"; exit 1; }
grep -q "andamento.muitos" pcp/public/producao.html \
  || { echo "ERRO: producao.html sem o quadro compacto para o pedido que passa por muitos setores"; exit 1; }
grep -q "oQueOSetorCorta(s.nome)" server/test/producao-estrutura.test.mjs \
  || { echo "ERRO: os testes nao cobrem os setores no formato da producao"; exit 1; }
grep -q "manual.js?v=20261216b" pcp/public/index.html \
  || { echo "ERRO: index.html nao versiona o manual em 20261212b (o navegador ficaria com o manual antigo)"; exit 1; }
# ── desta entrega (30/11, 2a): o esquadro da largura do rolo e as margens com onde e quando (Nucleo v14.105)
grep -q "esquadro_largura_lisa_cm: eco.esquadro_largura_lisa_cm != null" server/src/producao.js \
  || { echo "ERRO: producao.js nao le o esquadro da largura do rolo do Nucleo — rode git pull antes"; exit 1; }
grep -qF "largura_util_m: Math.round(Number(rolo.largura_util) * 1000) / 1000" server/src/producao.js \
  || { echo "ERRO: producao.js nao leva a largura util do rolo ao plano"; exit 1; }
grep -q "if (sh.sem_esquadro_largura === true) faixa.sem_esquadro_largura = true;" server/src/producao.js \
  || { echo "ERRO: producao.js nao marca a faixa da peca sem esquadro na largura"; exit 1; }
grep -qF 'esquadro da largura do rolo ${cmBR(ea)} → ${cmBR(eb)} cm' server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js nao acusa a mudanca do esquadro da largura (rolo a rolo) depois da emissao"; exit 1; }
grep -qF 'const temBater = (d) => faixasDe(d).some((f) => Number(f.faixas_cm) > 0);' server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js acusa margem que nao vale para o pedido (pede reemissao a toa)"; exit 1; }
grep -q "function quadroDasMargens()" pcp/public/assets/js/producao.js && grep -q 'fill="#2B2B27"' pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o quadro das margens e as tiras do esquadro da largura"; exit 1; }
grep -q "margens-quadro" pcp/public/producao.html && grep -q "amostra.esqlarg" pcp/public/producao.html \
  || { echo "ERRO: producao.html sem o estilo do quadro das margens e da legenda do esquadro"; exit 1; }
grep -q "const largNaoSabe" pcp/public/assets/js/producao-cadastros.js \
  || { echo "ERRO: producao-cadastros.js sem o esquadro da largura no cartao das margens"; exit 1; }
grep -q "sonda-esquadro-largura" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem a sonda do Nucleo v14.105"; exit 1; }
grep -qF "margens (Núcleo v14.105)" server/test/producao.test.mjs && grep -qF "diferenças (Núcleo v14.105)" server/test/plano-emitido.test.mjs \
  || { echo "ERRO: os testes nao cobrem o esquadro da largura"; exit 1; }
grep -q "const margensDoPlano = " pcp/public/assets/js/ficha-producao.js && grep -q "SEM esquadro na largura" pcp/public/assets/js/ficha-producao.js \
  || { echo "ERRO: ficha-producao.js sem as margens no plano de corte do tecido da Ficha"; exit 1; }
grep -qF 'return margensDoPlano + blocoFisico + planos.map((t) => {' pcp/public/assets/js/ficha-producao.js \
  || { echo "ERRO: ficha-producao.js com a linha das margens depois das tabelas do plano"; exit 1; }
grep -q "function esquadrosDoPlano()" pcp/public/assets/js/producao.js \
  && grep -qF 'const escala = lat > 0 ? (H - 2 * (lat + respiro)) / Math.max(1, larguraCm - esqCm) : H / larguraCm;' pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o esquadro por tecido no COMO LER ou sem as pecas em escala na largura util"; exit 1; }
grep -qF "margem que não vale para o pedido não pede reemissão" server/test/plano-emitido.test.mjs \
  || { echo "ERRO: os testes nao cobrem a margem que nao vale para o pedido"; exit 1; }
grep -Eq "ficha-producao\.js\?v=2026120[7-9][a-z]" pcp/public/ficha-producao.html \
  || { echo "ERRO: ficha-producao.html nao versiona o script em 20261207a ou depois (o navegador ficaria com o script antigo)"; exit 1; }
# ── desta entrega (30/11, 3a): a DATA DE ENTREGA vem do Comercial; o PCP altera com justificativa; sincronizacao
[ -f server/src/entrega.js ] && [ -f server/src/entrega-sync.js ] && [ -f server/test/entrega.test.mjs ] \
  || { echo "ERRO: entrega.js / entrega-sync.js / test/entrega.test.mjs ausentes — rode git pull antes"; exit 1; }
grep -q "export function dataDoPedidoComercial(" server/src/entrega.js \
  && grep -q "export function itensQueAcompanham(" server/src/entrega.js \
  || { echo "ERRO: entrega.js sem a data do pedido do Comercial / os itens que acompanham a data"; exit 1; }
grep -q "export async function alterarEntregaDoPedido(" server/src/entrega-sync.js \
  && grep -q "export function iniciarSyncEntrega(" server/src/entrega-sync.js \
  || { echo "ERRO: entrega-sync.js sem a alteracao pelo PCP / a sincronizacao"; exit 1; }
grep -q "iniciarSyncEntrega();" server/src/server.js \
  || { echo "ERRO: server.js nao liga a sincronizacao da data de entrega"; exit 1; }
grep -qF "'/pedido/entrega'," server/src/routes/pcp.js && grep -q "async function recusarDataLivre(" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js sem POST /pedido/entrega ou sem a trava da data livre do pedido do Comercial"; exit 1; }
grep -q "dataDoPedidoComercial(detalhe).data" server/src/routes/comercial.js \
  || { echo "ERRO: a liberacao nao le a data de entrega do Comercial"; exit 1; }
grep -q "ADD COLUMN IF NOT EXISTS data_entrega DATE" server/src/db.js \
  || { echo "ERRO: db.js sem pcp_pedido_info.data_entrega"; exit 1; }
grep -q "test/entrega.test.mjs" server/package.json && grep -q "node --check src/entrega-sync.js" server/package.json \
  || { echo "ERRO: npm test/check nao cobrem a data de entrega"; exit 1; }
grep -q "function blocoEntregaComercial(" pcp/public/assets/js/app.js && grep -q "async function salvarEntrega(" pcp/public/assets/js/app.js \
  || { echo "ERRO: app.js (tela) sem o bloco Entrega do Editar Pedido"; exit 1; }
grep -q "app.js?v=20261209b" pcp/public/index.html \
  || { echo "ERRO: index.html nao versiona o app.js em 20261208b (o navegador ficaria com o script antigo)"; exit 1; }
grep -q "Alterar data de entrega" pcp/public/assets/js/manual.js \
  || { echo "ERRO: o manual nao explica o Alterar data de entrega"; exit 1; }
# revisao adversarial (01/12): a data que o PCP conhece vai ao Comercial (409 pedido_mudou = traz a data de la e nao
# grava por cima); a tela manda a data que mostrou; a aba Comercial e a Ficha leem a data gravada / o prazo negociado
grep -qF "dataAtual: info.data_entrega" server/src/entrega-sync.js && grep -qF "e.codigo === 'pedido_mudou'" server/src/entrega-sync.js \
  && grep -q "export async function atualizarEntregaDoComercial(" server/src/entrega-sync.js \
  || { echo "ERRO: entrega-sync.js sem a conferencia da data que o PCP viu (dataAtual / pedido_mudou)"; exit 1; }
grep -qF "erro.codigo = typeof payload.error === 'string'" server/src/comercial-client.js \
  || { echo "ERRO: comercial-client.js nao repassa o codigo do erro do Comercial"; exit 1; }
grep -qF "data_atual: mostrada" pcp/public/assets/js/app.js \
  || { echo "ERRO: app.js (tela) nao manda a data que mostrou ao alterar a entrega"; exit 1; }
grep -qF "dataDoPedidoNaFila(destino)" server/src/routes/pcp.js \
  || { echo "ERRO: routes/pcp.js nao confere a data do pedido de DESTINO ao mover o item (2a revisao)"; exit 1; }
grep -qF "e.codigo === 'pedido_encerrado'" server/src/entrega-sync.js \
  || { echo "ERRO: entrega-sync.js sem o 422 do pedido encerrado (2a revisao)"; exit 1; }
grep -qF "timeZone: 'America/Sao_Paulo'" server/src/entrega.js \
  || { echo "ERRO: entrega.js sem o 'hoje' de Curitiba (2a revisao)"; exit 1; }
grep -qF "data_cliente: itens.map((i) => i.data_cliente)" server/src/producao-emissao.js \
  || { echo "ERRO: o plano emitido nao mostra a data prometida de agora (2a revisao)"; exit 1; }
grep -q "comercial.js?v=20261130c" pcp/public/index.html && grep -q "ficha-producao.js?v=20261207a" pcp/public/ficha-producao.html \
  || { echo "ERRO: index.html / ficha-producao.html nao versionam comercial.js (20261130c) / ficha-producao.js (20261207a)"; exit 1; }
# ── desta entrega (07/12): ESTOQUE DE TECIDO + plano de corte por ROLO FISICO (Nucleo v14.106)
[ -f server/src/tecido-estoque.js ] && [ -f server/src/tecido-estoque-db.js ] && [ -f server/src/routes/tecido-estoque.js ] \
  && [ -f pcp/public/assets/js/tecido-estoque.js ] && [ -f pcp/public/assets/js/producao-divisao.js ] \
  && [ -f server/test/tecido-estoque.test.mjs ] && [ -f server/test/rolos-fisicos.test.mjs ] \
  || { echo "ERRO: arquivos do estoque de tecido ausentes — rode git pull antes"; exit 1; }
grep -q "CREATE TABLE IF NOT EXISTS pcp_tecido_rolos" server/src/db.js && grep -q "CREATE TABLE IF NOT EXISTS pcp_tecido_reservas" server/src/db.js \
  && grep -q "CREATE TABLE IF NOT EXISTS pcp_tecido_divisao" server/src/db.js \
  || { echo "ERRO: db.js sem as tabelas do estoque de tecido (rolos, reservas, divisao a mao)"; exit 1; }
grep -q "app.use('/api/pcp/tecido', tecidoEstoqueRoutes);" server/src/server.js \
  || { echo "ERRO: server.js nao monta as rotas do estoque de tecido"; exit 1; }
grep -qF "r.put('/divisao', requireCsrf, ESCREVER" server/src/routes/tecido-estoque.js \
  || { echo "ERRO: routes/tecido-estoque.js sem a divisao a mao (PUT /divisao)"; exit 1; }
grep -qF "extras = { ...(extras || {}), rolos };" server/src/lista-materiais.js && grep -qF "c.rolo_fixo = rid;" server/src/lista-materiais.js \
  || { echo "ERRO: lista-materiais.js nao manda os rolos do estoque / o rolo escolhido a mao ao Nucleo"; exit 1; }
grep -qF "{ rolos: extras.rolos }" server/src/produtos-client.js \
  || { echo "ERRO: produtos-client.js nao leva os rolos no POST /lista-materiais"; exit 1; }
grep -qF "listaMateriaisDosPedidos([codigo], { rolos: !mantido })" server/src/producao-pedido.js \
  || { echo "ERRO: o lote de producao nao planeja com os rolos do estoque"; exit 1; }
grep -q "export function roloFisico(" server/src/producao.js \
  || { echo "ERRO: producao.js sem o rolo fisico de cada faixa"; exit 1; }
grep -q "export function usoDoEstoqueNoPlano(" server/src/plano-emitido.js && grep -q "const detalhesDe = (p) =>" server/src/plano-emitido.js \
  || { echo "ERRO: plano-emitido.js sem o uso do estoque no plano / sem a correcao da especificacao (ordem das chaves)"; exit 1; }
grep -qF "gravarReservas(client, codigo, versao, usoDoEstoque.usos)" server/src/producao-emissao.js \
  && grep -q "export async function situacaoDoPlanoEmitido(" server/src/producao-emissao.js \
  || { echo "ERRO: producao-emissao.js nao reserva os rolos na emissao do plano"; exit 1; }
grep -qF "out.plano_emitido = await situacaoDoPlanoEmitido(" server/src/routes/pcp.js \
  || { echo "ERRO: a Ficha nao sabe se o calculo de agora e o plano emitido"; exit 1; }
grep -q "'estoque'" server/src/routes/admin.js \
  || { echo "ERRO: routes/admin.js sem a permissao 'estoque' (Estoque de tecido)"; exit 1; }
grep -q "sonda-rolos" server/bin/conferir-lista-materiais.js \
  || { echo "ERRO: conferir-lista-materiais.js sem a sonda do Nucleo v14.106"; exit 1; }
grep -q "test/tecido-estoque.test.mjs" server/package.json && grep -q "test/rolos-fisicos.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre o estoque de tecido / os rolos fisicos"; exit 1; }
grep -q "function quadroDosRolosFisicos(" pcp/public/assets/js/producao.js && grep -qF "window.PCPDivisao.painel()" pcp/public/assets/js/producao.js \
  || { echo "ERRO: producao.js (pagina) sem o quadro dos rolos fisicos / a divisao a mao"; exit 1; }
grep -q "producao.js?v=20261216b" pcp/public/producao.html && grep -q "producao-divisao.js?v=20261210a" pcp/public/producao.html \
  || { echo "ERRO: producao.html nao versiona producao.js em 20261209e / producao-divisao.js em 20261210a"; exit 1; }
grep -q "tecido-estoque.js?v=20261209a" pcp/public/index.html && grep -q 'id="sec-estoque"' pcp/public/index.html \
  || { echo "ERRO: index.html sem a aba Estoque de tecido (ou sem a versao 20261207a do script)"; exit 1; }
grep -q "Estoque de tecido" pcp/public/assets/js/manual.js && grep -q "Escolher as pe" pcp/public/assets/js/manual.js \
  || { echo "ERRO: o manual nao explica o estoque de tecido / a divisao a mao"; exit 1; }
# ── desta entrega (07/12, 2a): ETIQUETAS — campos novos, o desenho do modelo e o editor com previa
[ -f server/src/etiquetas-modelo.js ] && [ -f pcp/public/assets/js/etiqueta-desenho.js ] \
  && [ -f server/test/etiqueta-modelo.test.mjs ] && [ -f server/test/etiqueta-desenho.test.mjs ] \
  || { echo "ERRO: faltam os arquivos das etiquetas (etiquetas-modelo.js, etiqueta-desenho.js e os testes) — rode git pull antes"; exit 1; }
grep -q "export function tuboDaPeca(" server/src/etiquetas-modelo.js && grep -q "export function modeloUsaPlano(" server/src/etiquetas-modelo.js \
  || { echo "ERRO: etiquetas-modelo.js sem o tubo da peca / os campos do plano"; exit 1; }
grep -qF "import { validarModelo, normCampos, layoutParaGravar, idDeSetor, idDoModelo } from '../etiquetas-modelo.js';" server/src/routes/etiquetas.js \
  && grep -qF 'layout     = CASE WHEN $9 THEN $10::jsonb ELSE layout END,' server/src/routes/etiquetas.js \
  || { echo "ERRO: a rota dos modelos nao grava o desenho da etiqueta (layout)"; exit 1; }
grep -q "ALTER TABLE pcp_etiqueta_modelos ADD COLUMN IF NOT EXISTS layout JSONB" server/src/db.js \
  || { echo "ERRO: db.js sem a coluna pcp_etiqueta_modelos.layout"; exit 1; }
grep -q "LEFT JOIN pcp_produtos pr ON pr.id = i.produto_id" server/src/etiquetas.js && grep -q "async function posicoesNoPedido(" server/src/etiquetas.js \
  || { echo "ERRO: etiquetas.js sem o tubo / a Estrutura da peca e o item / a peca no pedido"; exit 1; }
grep -q "export function dadosDoPlanoPorPeca(doc)" server/src/sequencia-plano.js && grep -q "export function etiquetaComOPlano(e, dp)" server/src/sequencia-plano.js \
  || { echo "ERRO: sequencia-plano.js nao leva o que o plano diz da peca para a etiqueta"; exit 1; }
grep -qF "grupos.some((g) => modeloUsaPlano(g.modelo))" server/src/etiquetas-sequencia.js \
  || { echo "ERRO: etiquetas-sequencia.js nao le o plano quando o modelo pede um campo dele"; exit 1; }
grep -qF "a.lado_do_comando || a.acionamento_lado" pcp/public/assets/js/etiqueta-desenho.js \
  || { echo "ERRO: etiqueta-desenho.js nao le o lado do comando como o Comercial manda (lado_do_comando)"; exit 1; }
grep -q "function etqEdAvisos(" pcp/public/assets/js/etiquetas.js && grep -q "function etqEdSetoresAviso(" pcp/public/assets/js/etiquetas.js \
  && grep -q "function etqSetoresATomar(" pcp/public/assets/js/etiquetas.js \
  || { echo "ERRO: etiquetas.js (pagina) sem o editor com previa / os avisos dos setores"; exit 1; }
grep -q "etiqueta-desenho.js?v=20261208a" pcp/public/index.html && grep -q "style.css?v=20261208e" pcp/public/index.html \
  || { echo "ERRO: index.html nao versiona etiqueta-desenho.js / style.css em 20261208a (o navegador ficaria com o antigo)"; exit 1; }
grep -q "test/etiqueta-modelo.test.mjs test/etiqueta-desenho.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre as etiquetas"; exit 1; }
grep -q "Editor de modelos" pcp/public/assets/js/manual.js \
  || { echo "ERRO: o manual nao explica o editor de etiquetas"; exit 1; }
# ── desta entrega (08/12): o QR em cima / embaixo do codigo de barras e a separacao das informacoes
grep -q "const qrEmpilhado = " pcp/public/assets/js/etiqueta-desenho.js && grep -q "function cssDasCaixas(s, L)" pcp/public/assets/js/etiqueta-desenho.js \
  && grep -qF "const CAIXAS = ['nenhuma', 'contorno', 'divisoria'];" pcp/public/assets/js/etiqueta-desenho.js \
  || { echo "ERRO: etiqueta-desenho.js sem o QR na coluna do codigo / a separacao das informacoes — rode git pull antes"; exit 1; }
grep -qF "export const QR_POSICOES = ['lado', 'acima', 'abaixo'];" server/src/etiquetas-modelo.js \
  && grep -qF "export const CAIXAS = ['nenhuma', 'contorno', 'divisoria'];" server/src/etiquetas-modelo.js \
  || { echo "ERRO: etiquetas-modelo.js nao aceita a posicao do QR / a separacao (o modelo nao gravaria)"; exit 1; }
grep -q "function etqEdEstadoDoQR(" pcp/public/assets/js/etiquetas.js && grep -q "id=\"etq-ed-caixas\"" pcp/public/assets/js/etiquetas.js \
  || { echo "ERRO: o editor de modelos (etiquetas.js) sem a posicao do QR / a separacao das informacoes"; exit 1; }
grep -q "QR EM CIMA do código de barras" server/test/etiqueta-desenho.test.mjs \
  || { echo "ERRO: os testes da posicao do QR nao estao no checkout"; exit 1; }
# ── a verificacao de 08/12 (antes do deploy): o QR so empilha quando cabe, a linha da separacao fora do encaixe, a tela
#    antiga nao apaga as opcoes, os avisos novos do editor
grep -q "function colunaDoCodigo(modelo, L)" pcp/public/assets/js/etiqueta-desenho.js \
  && grep -qF "outline:0.25mm solid #000; outline-offset:-0.25mm;" pcp/public/assets/js/etiqueta-desenho.js \
  && grep -qF "'outline:1px dashed #bbb; outline-offset:-1px; margin:0 8px 8px 0;'" pcp/public/assets/js/etiqueta-desenho.js \
  && grep -qF "altura_min: Math.ceil((minimo + fixo) * 10 - 1e-6) / 10" pcp/public/assets/js/etiqueta-desenho.js \
  && grep -qF ".et-cp::after { content:''; position:absolute;" pcp/public/assets/js/etiqueta-desenho.js \
  || { echo "ERRO: etiqueta-desenho.js sem as correcoes da verificacao (QR so quando cabe / separacao fora do encaixe)"; exit 1; }
grep -q "export function layoutParaGravar(enviado, gravado)" server/src/etiquetas-modelo.js \
  && grep -qF "layoutParaGravar(d.layout, atual" server/src/routes/etiquetas.js \
  && grep -qF 'WHERE id = $1 AND ativo = TRUE FOR UPDATE' server/src/routes/etiquetas.js \
  || { echo "ERRO: o servidor sem a regra que preserva o QR em cima / a separacao ao salvar por uma tela antiga"; exit 1; }
grep -q "function etqEdCortado(c)" pcp/public/assets/js/etiquetas.js && grep -q "function etqEdCodigoFora(et)" pcp/public/assets/js/etiquetas.js \
  && grep -qF "et.style.transform = \`scale(\${f})\`" pcp/public/assets/js/etiquetas.js \
  || { echo "ERRO: o editor de modelos sem os avisos novos (campo cortado, codigo fora da etiqueta)"; exit 1; }
grep -q "QR em cima só quando CABE" server/test/etiqueta-desenho.test.mjs \
  && grep -q "a aba aberta ANTES do deploy" server/test/etiqueta-modelo.test.mjs \
  || { echo "ERRO: os testes da verificacao de 08/12 nao estao no checkout"; exit 1; }
grep -q "Separar as informações" pcp/public/assets/js/manual.js \
  || { echo "ERRO: o manual nao explica a posicao do QR / a separacao das informacoes"; exit 1; }
# ── desta entrega (08/12): imprimir so uma parte — por parte, rolo, ambiente, item ou uma peca
[ -f server/src/etiquetas-selecao.js ] || { echo "ERRO: server/src/etiquetas-selecao.js ausente — rode git pull antes"; exit 1; }
[ -f pcp/public/assets/js/etiquetas-selecao.js ] || { echo "ERRO: pcp/public/assets/js/etiquetas-selecao.js ausente — rode git pull antes"; exit 1; }
[ -f server/test/etiquetas-selecao.test.mjs ] || { echo "ERRO: server/test/etiquetas-selecao.test.mjs ausente — rode git pull antes"; exit 1; }
grep -q "export function lerSelecao(bruto)" server/src/etiquetas-selecao.js && grep -q "export function aplicarSelecao(grupos, sel)" server/src/etiquetas-selecao.js \
  && grep -q "export function coberturaDasEtiquetas(" server/src/etiquetas-selecao.js \
  || { echo "ERRO: etiquetas-selecao.js sem a selecao / a cobertura das etiquetas"; exit 1; }
grep -q "async function imprimirSelecao(req, res" server/src/routes/etiquetas.js && grep -qF "lerSelecao(req.body ? req.body.selecao : undefined)" server/src/routes/etiquetas.js \
  || { echo "ERRO: a rota de impressao nao aceita a selecao (so imprimiria tudo)"; exit 1; }
grep -q "export function roloDaPeca(x)" server/src/sequencia-plano.js && grep -q "impressa: vezesImpressa(" server/src/etiquetas.js \
  || { echo "ERRO: as etiquetas da previa sem o rolo do tecido / o 'ja impressa'"; exit 1; }
grep -q "function etqAtualizarOpcoes()" pcp/public/assets/js/etiquetas.js && grep -q 'id="etq-filtro"' pcp/public/assets/js/etiquetas.js \
  && grep -qF "w.addEventListener('load', () => setTimeout(imprimirJanela, 250), { once: true });" pcp/public/assets/js/etiquetas.js \
  || { echo "ERRO: a aba Etiquetas sem o quadro 'Imprimir so uma parte' / a impressao que abre sozinha"; exit 1; }
grep -q "etiquetas-selecao.js?v=20261214b" pcp/public/index.html && grep -q "producao.js?v=20261216b" pcp/public/producao.html \
  || { echo "ERRO: index.html / producao.html nao versionam os scripts em 20261208b (o navegador ficaria com o antigo)"; exit 1; }
grep -q "test/etiquetas-selecao.test.mjs" server/package.json \
  || { echo "ERRO: npm test nao cobre a impressao de uma selecao"; exit 1; }
grep -q "Imprimir só uma parte" pcp/public/assets/js/manual.js \
  || { echo "ERRO: o manual nao explica a impressao de so uma parte"; exit 1; }
echo "== commit da entrega confirmado =="

node --check pcp/public/assets/js/producao.js
node --check pcp/public/assets/js/producao-cadastros.js
node --check pcp/public/assets/js/custo-real.js
node --check pcp/public/assets/js/ficha-producao.js
node --check pcp/public/assets/js/app.js
node --check pcp/public/assets/js/tecido-estoque.js
node --check pcp/public/assets/js/producao-divisao.js
node --check pcp/public/assets/js/manual.js
node --check pcp/public/assets/js/etiquetas.js
node --check pcp/public/assets/js/etiquetas-selecao.js
node --check server/src/etiquetas-selecao.js
node --check server/src/especificacao-peca.js
node --check server/src/especificacao-pedido.js
node --check server/src/cliente-instalacao.js
node --check server/src/proximo-corte.js
node --check server/src/previsao.js
node --check server/src/previsao-db.js
node --check server/src/comercial-client.js
node --check server/src/produtos-client.js
node --check server/src/routes/pcp.js
node --check pcp/public/assets/js/etiqueta-desenho.js
node --check server/src/server.js
node --check server/src/routes/admin.js
( cd server && npm run -s check > /tmp/fabrica-check-lote.log 2>&1 ) \
  || { echo "ERRO: npm run check falhou:"; tail -20 /tmp/fabrica-check-lote.log; exit 1; }
( cd server && npm test > /tmp/fabrica-testes-lote.log 2>&1 ) \
  || { echo "ERRO: os testes sem banco falharam:"; tail -40 /tmp/fabrica-testes-lote.log; exit 1; }
echo "== testes sem banco OK ($(grep -E '^# pass' /tmp/fabrica-testes-lote.log | grep -o '[0-9]*' | head -1) testes) =="

# ── sonda do PROVEDOR desta entrega: o Nucleo v14.107 (o corte do sheer com a folga nas duas camadas)
echo "== sonda: Nucleo v14.107 (corte do sheer: (altura + folga do tubo) x 2) =="
set +e
( cd server && node bin/conferir-lista-materiais.js --sonda-folga-sheer )
SONDA_F=$?
set -e
case "$SONDA_F" in
  0) echo "== corte do sheer: o Nucleo ja corta (altura + folga) x 2 ==" ;;
  5) echo "AVISO: nao deu para sondar o Nucleo v14.107 (motivo acima) — o deploy segue; confira depois com:"
     echo "       cd /var/www/fabrica/server && node bin/conferir-lista-materiais.js --sonda-folga-sheer" ;;
  3)
     if [ "${PULAR_SONDAS:-0}" = "1" ]; then
       echo "AVISO: PULAR_SONDAS=1 — subindo com o Nucleo ANTERIOR a v14.107: as Estruturas passam a (A + folga) * 2 e o"
       echo "       documento vai acusar a diferenca (PCP: ...) ate o Nucleo v14.107 entrar."
     else
       echo "ERRO: Nucleo anterior a v14.107 (acima) — aplique-o ANTES e rode este script de novo:"
       echo "      cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-107-corte-sheer-folga.sh"
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-divisao-livre.sh)"
       exit 1
     fi ;;
  *) echo "ERRO: a sonda do Nucleo v14.107 falhou (saida $SONDA_F) — veja a mensagem acima"; exit 1 ;;
esac

# ── sonda do PROVEDOR desta entrega: o Nucleo v14.106 (plano de corte por rolo fisico)
echo "== sonda: Nucleo v14.106 (plano de corte por ROLO FISICO: rolos do estoque, comodo no mesmo rolo, faixas do sheer) =="
set +e
( cd server && node bin/conferir-lista-materiais.js --sonda-rolos )
SONDA_R=$?
set -e
case "$SONDA_R" in
  0) echo "== rolo fisico: o Nucleo planeja com os rolos do estoque do PCP ==" ;;
  5) echo "AVISO: nao deu para sondar o Nucleo v14.106 (motivo acima) — o deploy segue; confira depois com:"
     echo "       cd /var/www/fabrica/server && node bin/conferir-lista-materiais.js --sonda-rolos" ;;
  3)
     if [ "${PULAR_SONDAS:-0}" = "1" ]; then
       echo "AVISO: PULAR_SONDAS=1 — subindo com o Nucleo ANTERIOR a v14.106 (acima). O estoque de tecido pode ser"
       echo "       cadastrado, mas o plano do pedido IGNORA os rolos (sai como antes) ate o Nucleo v14.106 entrar."
     else
       echo "ERRO: Nucleo anterior a v14.106 (acima) — aplique-o ANTES e rode este script de novo:"
       echo "      cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-106-rolo-fisico.sh"
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-divisao-livre.sh)"
       exit 1
     fi ;;
  *) echo "ERRO: a sonda do Nucleo v14.106 falhou (saida $SONDA_R) — veja a mensagem acima"; exit 1 ;;
esac

# ── sondas do PROVEDOR (com a configuracao do proprio fabrica-server; nada e gravado)
echo "== sonda: Nucleo v14.105 (o esquadro da LARGURA do rolo: as duas laterais que se cortam para esquadrejar) =="
set +e
( cd server && node bin/conferir-lista-materiais.js --sonda-esquadro-largura )
SONDA_E=$?
set -e
case "$SONDA_E" in
  0) echo "== esquadro da largura: o PCP le do Nucleo ==" ;;
  5) echo "AVISO: nao deu para sondar o esquadro da largura no Nucleo (motivo acima) — o deploy segue; confira depois com:"
     echo "       cd /var/www/fabrica/server && node bin/conferir-lista-materiais.js --sonda-esquadro-largura" ;;
  3)
     if [ "${PULAR_SONDAS:-0}" = "1" ]; then
       echo "AVISO: PULAR_SONDAS=1 — subindo com o Nucleo ANTERIOR a v14.105 (acima). O Corte do tecido sai SEM o esquadro"
       echo "       da largura (o rolo inteiro e util, como antes) ate o Nucleo v14.105 entrar."
     else
       echo "ERRO: Nucleo anterior a v14.105 (acima) — aplique-o ANTES e rode este script de novo:"
       echo "      cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-105-esquadro-largura.sh"
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-divisao-livre.sh)"
       exit 1
     fi ;;
  *) echo "ERRO: a sonda do esquadro da largura falhou (saida $SONDA_E) — veja a mensagem acima"; exit 1 ;;
esac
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
       echo "      cd /var/www/produtos && git pull --ff-only origin main && bash deploy/aplicar-v14-105-esquadro-largura.sh"
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-divisao-livre.sh)"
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
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-divisao-livre.sh)"
       exit 1
     fi ;;
  *) echo "ERRO: a sonda falhou (saida $SONDA) — veja a mensagem acima"; exit 1 ;;
esac

# ── sonda do PROVEDOR desta entrega: o Comercial (v2.146.0) tem a data de entrega? A rota nova
#    PATCH /pedidos/:id/entrega responde 401 sem credencial; no Comercial anterior ela nao existe (404). Nada e gravado.
echo "== sonda: Comercial v2.146.0 (data de entrega do pedido: PATCH /pedidos/:id/entrega) =="
COM_BASE="$(grep -E '^COMERCIAL_API_BASE=' server/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
COM_BASE="${COM_BASE:-http://127.0.0.1:3010}"
COM_CODE="$(curl -s -m 10 -o /dev/null -w '%{http_code}' -X PATCH "${COM_BASE%/}/pedidos/00000000-0000-0000-0000-000000000000/entrega" -H 'Content-Type: application/json' -d '{}' 2>/dev/null || echo 000)"
case "$COM_CODE" in
  401) echo "== Comercial pronto (a rota da data de entrega responde: HTTP 401 sem credencial) ==" ;;
  404)
     if [ "${PULAR_SONDAS:-0}" = "1" ]; then
       echo "AVISO: PULAR_SONDAS=1 — subindo com o Comercial ANTERIOR a v2.146.0. Ate ele entrar: a liberacao usa aprovacao +"
       echo "       prazo (data local), o 'Alterar data de entrega' do PCP responde erro e a data do pedido do Comercial nao"
       echo "       pode ser editada no PCP."
     else
       echo "ERRO: o Comercial em ${COM_BASE} ainda nao tem a data de entrega (HTTP 404 na rota nova) — aplique-o ANTES:"
       echo "      cd /var/www/agenda/agenda-consultores && git pull --ff-only origin claude/trusting-johnson-K7jQ7 && bash deploy/aplicar-v2.146.0.sh"
       echo "      (para subir assim mesmo: PULAR_SONDAS=1 bash deploy/aplicar-divisao-livre.sh)"
       exit 1
     fi ;;
  *) echo "AVISO: nao deu para sondar o Comercial em ${COM_BASE} (HTTP $COM_CODE) — o deploy segue; confira depois com:"
     echo "       curl -s -o /dev/null -w '%{http_code}' -X PATCH ${COM_BASE%/}/pedidos/00000000-0000-0000-0000-000000000000/entrega  (esperado 401)" ;;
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
  *'"versao":"2026.12.16b"'*) echo "== processo no ar e o desta entrega (healthz: versao 2026.12.16b) ==" ;;
  *) echo "ERRO: o /healthz nao diz a versao 2026.12.16b (respondeu: ${NO_AR:-nada}) — o processo no ar e o ANTIGO."
     echo "      Tente: pm2 delete fabrica-server && cd /var/www/fabrica/server && pm2 start src/server.js --name fabrica-server && pm2 save"
     exit 1 ;;
esac
TAB_MUD="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name = 'pcp_estrutura_mudancas'" 2>/dev/null || true)"
[ "$TAB_MUD" = "1" ] || { echo "ERRO: o boot nao criou a tabela pcp_estrutura_mudancas (historico das mudancas em massa) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
DONO_MUD="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename = 'pcp_estrutura_mudancas' AND tableowner <> 'fabrica_user'" 2>/dev/null || true)"
[ "${DONO_MUD:-0}" = "0" ] || echo "AVISO: a tabela pcp_estrutura_mudancas nao e do fabrica_user — confira o dono (ALTER TABLE pcp_estrutura_mudancas OWNER TO fabrica_user)"
echo "== banco: pcp_estrutura_mudancas criada no boot (o historico de Materiais das estruturas, com desfazer) =="
TAB_DESC="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name = 'pcp_tecido_descontado'" 2>/dev/null || true)"
[ "$TAB_DESC" = "1" ] || { echo "ERRO: o boot nao criou a tabela pcp_tecido_descontado (o que o pedido ja cortou e ja saiu do rolo) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
DONO_DESC="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename = 'pcp_tecido_descontado' AND tableowner <> 'fabrica_user'" 2>/dev/null || true)"
[ "${DONO_DESC:-0}" = "0" ] || echo "AVISO: a tabela pcp_tecido_descontado nao e do fabrica_user — confira o dono (ALTER TABLE pcp_tecido_descontado OWNER TO fabrica_user)"
echo "== banco: pcp_tecido_descontado criada no boot (o ja cortado que saiu do rolo nao e reservado de novo) =="
COL_ROLO_ETQ="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'pcp_tecido_rolos' AND column_name IN ('etiqueta_vezes','etiqueta_em')" 2>/dev/null || true)"
[ "$COL_ROLO_ETQ" = "2" ] || { echo "ERRO: o boot nao criou as colunas da etiqueta do rolo (achei ${COL_ROLO_ETQ:-?} de 2: etiqueta_vezes, etiqueta_em) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: pcp_tecido_rolos.etiqueta_vezes / etiqueta_em criadas no boot (a lista marca o rolo ainda sem etiqueta) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   rolos no estoque (fora os inativos): '||count(*)||' | ainda SEM etiqueta: '||count(*) FILTER (WHERE etiqueta_vezes = 0) FROM pcp_tecido_rolos WHERE situacao <> 'inativo'" 2>/dev/null || true
# o rolo com MAIS metros hoje do que na entrada (ex.: corrigido so' pela entrada, como mandava a orientacao de 08/12):
# o plano de corte conta com os metros de HOJE
ROLOS_MAIS="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '     '||codigo||' — '||colecao||COALESCE(' · '||cor,'')||' · '||largura_m||' m de largura: hoje '||metros||' m, entrada '||metros_entrada||' m' FROM pcp_tecido_rolos WHERE situacao <> 'inativo' AND metros_entrada IS NOT NULL AND metros > metros_entrada + 0.01 ORDER BY codigo" 2>/dev/null || true)"
if [ -n "$ROLOS_MAIS" ]; then
  echo "   ATENCAO: rolo(s) com MAIS metros hoje do que na entrada — o plano de corte conta com os metros de hoje:"
  echo "$ROLOS_MAIS"
  echo "   Confira cada um no Estoque de tecido -> Editar: 'Metros hoje' = o que o rolo tem de verdade; se a entrada mudar,"
  echo "   imprima a etiqueta de novo. (A lista marca esses rolos com '⚠ mais que a entrada'.)"
fi
TAB_CUSTO="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.tables WHERE table_name = 'pcp_custo_real'" 2>/dev/null || true)"
[ "$TAB_CUSTO" = "1" ] && echo "== tabela pcp_custo_real criada pelo boot ==" || { echo "ERRO: o boot nao criou a tabela pcp_custo_real"; exit 1; }
echo "== Estruturas sheer: altura do tecido (o boot corrige UMA vez para (A + folga) * 2) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '  '||nome||': '||COALESCE((SELECT c->>'formula' FROM jsonb_array_elements(cortes) c WHERE c->>'nome' ILIKE 'Tecido%' AND upper(COALESCE(c->>'dim','L'))='A' LIMIT 1),'(sem a linha)') FROM pcp_produtos WHERE chave IN ('soft-sheer-trilho-plus','soft-sheer-bando-vision','intermed-plus-32-sheer','intermed-bv-32-sheer','premium-sheer-bando-vision','premium-sheer-trilho-plus','motor-sheer-trilho-plus-47','motor-sheer-bando-vision-47') ORDER BY id" || true

# ── o boot criou tudo? (3 colunas, 3 tabelas e 2 chaves de configuracao)
CRIADOS="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT (SELECT count(*) FROM information_schema.columns WHERE (table_name='pcp_produtos' AND column_name='variantes_nucleo') OR (table_name='pcp_pedido_info' AND column_name IN ('ordem_partes','sequencia_corte'))) + (SELECT count(*) FROM information_schema.tables WHERE table_name IN ('pcp_producao_emissoes','pcp_motivos_desvio','pcp_consumo_real')) + (SELECT count(*) FROM pcp_config WHERE chave IN ('producao_cfg','migracao_sheer_altura_dobro'));" 2>/dev/null || true)"
[ "$CRIADOS" = "8" ] || { echo "ERRO: o boot nao criou tudo (achei ${CRIADOS:-?} de 8: 3 colunas, 3 tabelas, 2 chaves de configuracao) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: colunas, tabelas e parametros desta entrega criados no boot =="

COL_ETQ="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'pcp_etiqueta_log' AND column_name = 'detalhe'" 2>/dev/null || true)"
[ "$COL_ETQ" = "1" ] || { echo "ERRO: o boot nao criou pcp_etiqueta_log.detalhe (achei ${COL_ETQ:-?}) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: pcp_etiqueta_log.detalhe criada no boot (a sequencia em que cada impressao de etiquetas saiu) =="
COL_LAY="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'pcp_etiqueta_modelos' AND column_name = 'layout'" 2>/dev/null || true)"
[ "$COL_LAY" = "1" ] || { echo "ERRO: o boot nao criou pcp_etiqueta_modelos.layout (achei ${COL_LAY:-?}) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: pcp_etiqueta_modelos.layout criada no boot (o desenho de cada modelo; vazia = o desenho de sempre) =="

COL_ENT="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'pcp_pedido_info' AND column_name = 'data_entrega'" 2>/dev/null || true)"
[ "$COL_ENT" = "1" ] || { echo "ERRO: o boot nao criou pcp_pedido_info.data_entrega (achei ${COL_ENT:-?}) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: pcp_pedido_info.data_entrega criada no boot (a data de entrega que o pedido tinha no Comercial) =="
COL_INST="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM information_schema.columns WHERE table_name = 'pcp_pecas' AND column_name IN ('instalada_em','instalada_por')" 2>/dev/null || true)"
[ "$COL_INST" = "2" ] || { echo "ERRO: o boot nao criou pcp_pecas.instalada_em / instalada_por (achei ${COL_INST:-?} de 2) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
echo "== banco: pcp_pecas.instalada_em / instalada_por criadas no boot (a baixa da instalacao) =="
TAB_EST="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('pcp_tecido_rolos','pcp_tecido_reservas','pcp_tecido_divisao')) + (SELECT count(*) FROM information_schema.sequences WHERE sequence_schema='public' AND sequence_name='pcp_tecido_rolo_seq')" 2>/dev/null || true)"
[ "$TAB_EST" = "4" ] || { echo "ERRO: o boot nao criou o estoque de tecido (achei ${TAB_EST:-?} de 4: pcp_tecido_rolos, pcp_tecido_reservas, pcp_tecido_divisao e a sequencia pcp_tecido_rolo_seq) — veja: pm2 logs fabrica-server --lines 40"; exit 1; }
DONO_EST="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename IN ('pcp_tecido_rolos','pcp_tecido_reservas','pcp_tecido_divisao') AND tableowner <> 'fabrica_user'" 2>/dev/null || true)"
[ "${DONO_EST:-0}" = "0" ] || echo "AVISO: ${DONO_EST} tabela(s) do estoque de tecido nao sao do fabrica_user — confira o dono (ALTER TABLE ... OWNER TO fabrica_user)"
echo "== banco: estoque de tecido criado no boot (rolos, reservas, divisao a mao) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   rolos cadastrados: '||count(*)||' ('||COALESCE(sum(metros) FILTER (WHERE situacao='disponivel'),0)||' m disponiveis) | reservas de plano emitido: '||(SELECT count(*) FROM pcp_tecido_reservas)||' | pecas com o rolo escolhido a mao: '||(SELECT count(*) FROM pcp_tecido_divisao) FROM pcp_tecido_rolos" 2>/dev/null || true
echo "== pedidos do Comercial na fila (abertos): com a data de entrega guardada x liberados antes desta versao =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||count(*)||' pedido(s) do Comercial com peca aberta | data guardada: '||count(*) FILTER (WHERE pi.data_entrega IS NOT NULL)||' | liberados antes (a data passa a vir do Comercial quando ele tiver a data gravada): '||count(*) FILTER (WHERE pi.data_entrega IS NULL) FROM pcp_pedido_info pi WHERE pi.comercial_id IS NOT NULL AND EXISTS (SELECT 1 FROM pcp_itens i WHERE i.pedido = pi.pedido AND i.conclusao IS NULL);" 2>/dev/null || echo "   (nao deu para contar — segue)"
SYNC_MS="$(grep -E '^ENTREGA_SYNC_MS=' server/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' || true)"
case "${SYNC_MS:-}" in
  '') echo "== sincronizacao da data com o Comercial: a cada 15 min (padrao; ENTREGA_SYNC_MS no server/.env muda — 0 desliga) ==" ;;
  0)  echo "== sincronizacao da data com o Comercial: DESLIGADA (ENTREGA_SYNC_MS=0 no server/.env) ==" ;;
  *)  echo "== sincronizacao da data com o Comercial: a cada ${SYNC_MS} ms (ENTREGA_SYNC_MS no server/.env) ==" ;;
esac
for ARQ in pcp/producao.html pcp/assets/js/producao.js pcp/assets/js/producao-cadastros.js pcp/assets/js/etiquetas.js pcp/assets/js/etiqueta-desenho.js pcp/assets/js/tecido-estoque.js pcp/assets/js/producao-divisao.js pcp/assets/js/etiqueta-rolo.js pcp/custo-real.html pcp/assets/js/custo-real.js; do
  HTTP="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:3020/$ARQ" || true)"
  [ "$HTTP" = "200" ] || { echo "ERRO: /$ARQ respondeu HTTP ${HTTP:-?} (esperado 200)"; exit 1; }
done
echo "== paginas no ar (producao.html + producao.js + producao-cadastros.js + etiquetas.js + etiqueta-desenho.js + tecido-estoque.js + producao-divisao.js + etiqueta-rolo.js + custo-real) =="

# ── a correcao UNICA da altura do tecido sheer nas Estruturas (decisao do cliente de 08/12: (altura + folga do tubo) x 2)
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
# a regra em vigor (08/12): '(A + 15) * 2' no tubo 32 e '(A + 20) * 2' no 40/47 — conferida pelo TUBO da Estrutura, a
# formula inteira e sem espacos (o '(A+20)*2' no tubo 32 NAO e a regra: era a compensacao de 01/12)
SQL_SHEER_FORA="SELECT '     '||p.nome||' (tubo '||COALESCE(p.tubo,'?')||'): '||(c->>'formula')||'  <- esperado: '||CASE WHEN p.tubo ILIKE '32%' THEN '(A + 15) * 2' WHEN p.tubo ILIKE '40%' OR p.tubo ILIKE '47%' THEN '(A + 20) * 2' ELSE '(tubo sem a regra conhecida)' END FROM pcp_produtos p, jsonb_array_elements(CASE WHEN jsonb_typeof(p.cortes) = 'array' THEN p.cortes ELSE '[]'::jsonb END) c WHERE p.ativo AND p.chave ILIKE '%sheer%' AND (c->>'nome') ILIKE '%tecido%' AND upper(COALESCE(c->>'dim','L')) = 'A' AND regexp_replace(COALESCE(c->>'formula',''), '\s', '', 'g') IS DISTINCT FROM CASE WHEN p.tubo ILIKE '32%' THEN '(A+15)*2' WHEN p.tubo ILIKE '40%' OR p.tubo ILIKE '47%' THEN '(A+20)*2' END ORDER BY p.nome"
SHEER_FORA="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "$SQL_SHEER_FORA" 2>/dev/null || true)"
SEM_REGRA="$(echo "$SHEER_FORA" | grep -c . || true)"
if [ "${SEM_REGRA:-0}" = "0" ]; then
  [ -z "$SHEER_DEPOIS" ] || echo "   (todas com '(A + folga do tubo) * 2' — tubo 32: (A + 15) * 2; 40/47: (A + 20) * 2 — a regra de 08/12, a mesma do Nucleo v14.107; nao mexa nelas)"
else
  echo "   ATENCAO: $SEM_REGRA Estrutura(s) sheer ativa(s) NAO estao com a formula do tubo dela (a regra de 08/12):"
  echo "$SHEER_FORA"
  echo "   Foram editadas no PCP depois do cadastro original e o boot nao as tocou: corrija no editor de Estrutura (a"
  echo "   Visao geral do lote acusa a diferenca para o Nucleo)."
fi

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
echo "== materiais das estruturas: nomes parecidos e cortes que saem da barra de outro corte (so le) =="
( cd server && node bin/conferir-lista-materiais.js --materiais ) || echo "   (nao deu para conferir — segue; rode depois: cd /var/www/fabrica/server && node bin/conferir-lista-materiais.js --materiais)"
# o fix(auth) de 20/08 entra junto: o bloqueio por endereco so' e' por pessoa com o IP real (TRUST_PROXY)
TP_ENV="$(grep -E '^TRUST_PROXY=' server/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
if [ -n "$TP_ENV" ]; then
  echo "== login: TRUST_PROXY definido no server/.env (o bloqueio por endereco usa o IP real) =="
else
  echo "AVISO: server/.env sem TRUST_PROXY — atras do Nginx todo acesso vem de 127.0.0.1 e o bloqueio de login por"
  echo "       endereco (fix(auth) de 20/08: 15 erros em 15 min) fica COMPARTILHADO: 15 senhas erradas de qualquer"
  echo "       pessoa travam o login de todos. Recomendado: TRUST_PROXY=1 no server/.env e reiniciar o fabrica-server."
fi

echo "== modelos de etiqueta: o desenho de cada um e os setores em que vale ('de sempre' = sai igual a antes) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||m.nome||' | '||round(m.largura_mm)||' x '||round(m.altura_mm)||' mm | '||m.codigo||' | '||jsonb_array_length(m.campos)||' campo(s) | desenho: '||COALESCE(m.layout->>'posicao','de sempre')||' | setores: '||COALESCE((SELECT string_agg(s.nome, ', ' ORDER BY s.ordem) FROM pcp_setores s WHERE s.ativo AND jsonb_typeof(m.setores) = 'array' AND m.setores @> to_jsonb(s.id)), 'nenhum marcado (coringa)')||CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(m.campos) c WHERE c->>'chave' = 'lado') THEN ' | o lado do comando passa a sair' ELSE '' END FROM pcp_etiqueta_modelos m WHERE m.ativo ORDER BY m.padrao DESC, m.id" 2>/dev/null || echo "   (nao deu para listar os modelos — segue)"

echo "== roteiro das Estruturas (so leitura): corte que espera o outro corte (a BIPAGEM dos dois e recusada sempre) e corte sem Montagem =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "WITH r AS (SELECT p.nome, (e->>'setor_id') AS sid, COALESCE(e->'depende_de', '[]'::jsonb) AS dep FROM pcp_produtos p, jsonb_array_elements(CASE WHEN jsonb_typeof(p.roteiro) = 'array' THEN p.roteiro ELSE '[]'::jsonb END) e WHERE p.ativo), c AS (SELECT DISTINCT a.nome FROM r a JOIN r b ON a.nome = b.nome AND a.sid <> b.sid WHERE (a.dep @> to_jsonb(b.sid::bigint) OR a.dep @> to_jsonb(b.sid)) AND (b.dep @> to_jsonb(a.sid::bigint) OR b.dep @> to_jsonb(a.sid))) SELECT '   ATENCAO: '||count(*)||' Estrutura(s) com dois setores que dependem um do outro: '||string_agg(nome, ', ' ORDER BY nome) FROM c HAVING count(*) > 0" 2>/dev/null || true
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   ATENCAO: '||count(*)||' Estrutura(s) com corte no roteiro e SEM a Montagem (a bipagem da Montagem e recusada): '||string_agg(p.nome, ', ' ORDER BY p.nome) FROM pcp_produtos p WHERE p.ativo AND jsonb_typeof(p.roteiro) = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p.roteiro) e JOIN pcp_setores s ON s.id::text = e->>'setor_id' WHERE s.nome ILIKE 'corte%') AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p.roteiro) e JOIN pcp_setores s ON s.id::text = e->>'setor_id' WHERE s.nome ILIKE 'montagem%') HAVING count(*) > 0" 2>/dev/null || true

echo "== roteiro de producao (so leitura — server/bin/conferir-roteiros.js): o que a bipagem nao consegue seguir ate a Embalagem =="
set +e
( cd server && node bin/conferir-roteiros.js )
ROTEIROS=$?
set -e
case "$ROTEIROS" in
  0) echo "   (nenhum roteiro a acertar)" ;;
  1) echo "   -> o aviso tambem sai na Visao geral do pedido afetado. Enquanto o roteiro nao for acertado, a 'Dar baixa da embalagem'"
     echo "      do Lote fecha as etapas sem a bipagem." ;;
  *) echo "   (nao deu para conferir agora — rode depois: cd /var/www/fabrica/server && node bin/conferir-roteiros.js)" ;;
esac
echo "== baixas da embalagem dadas a mao (so leitura) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||count(*)||' baixa(s) a mao registrada(s) · '||count(*) FILTER (WHERE desfeita_em IS NOT NULL)||' desfeita(s)' FROM pcp_baixas_manuais" 2>/dev/null || echo "   (tabela ainda nao existe — o boot do fabrica-server a cria)"
echo "== PED-2026/0025 e PED-2026/0026 (so leitura): o plano em vigor e a baixa do corte gravada =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||e.pedido||': plano em vigor v'||e.versao||' ('||to_char(e.created_at,'DD/MM HH24:MI')||') · sequencia '||COALESCE(e.plano->>'sequencia','?')||' · barras ja cortadas no plano: '||jsonb_array_length(jsonb_path_query_array(e.plano, '\$.perfis[*].barras[*] ? (@.travada == true)'))||' · faixas ja cortadas no plano: '||jsonb_array_length(jsonb_path_query_array(e.plano, '\$.tecido[*].larguras[*].rolos[*].faixas[*] ? (@.travada == true)'))||' · baixa gravada: rolos '||COALESCE(pi.corte_feito->'tecido'->>'rolos','[]')||', rodadas dos perfis '||COALESCE(pi.corte_feito->'perfis'->>'rodadas','[]') FROM pcp_producao_emissoes e LEFT JOIN pcp_pedido_info pi ON pi.pedido = e.pedido WHERE e.pedido IN ('PED-2026/0025','PED-2026/0026') AND e.versao = (SELECT max(x.versao) FROM pcp_producao_emissoes x WHERE x.pedido = e.pedido) ORDER BY e.pedido" 2>/dev/null || echo "   (nao deu para listar — segue)"
echo "== perfis casados com o tecido e limites por perfil (Parametros) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   casados com o tecido: '||COALESCE((valor::jsonb)->>'perfis_casados_com_tecido','(padrao: ligado)')||' · ordem das pecas: '||COALESCE((valor::jsonb)->>'perfis_casados_ordem','(padrao: rolo)')||' · rolos a frente: '||COALESCE((valor::jsonb)->>'perfis_casados_janela','(padrao: 3)')||' · perfis com limite: '||CASE WHEN jsonb_typeof((valor::jsonb)->'perfis_limites') = 'object' THEN (SELECT count(*) FROM jsonb_object_keys((valor::jsonb)->'perfis_limites'))::text ELSE '0' END FROM pcp_config WHERE chave = 'producao_cfg'" 2>/dev/null || echo "   (nao deu para ler os parametros — segue)"
echo
echo "== etiquetas: pecas ja BAIXADAS por setor (etapa concluida — o que a caixa nova tira da impressao; so leitura) =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||i.pedido||' · '||s.nome||': '||count(DISTINCT e.peca_id)||' peca(s) baixada(s)' FROM pcp_peca_etapas e JOIN pcp_pecas pp ON pp.id = e.peca_id JOIN pcp_itens i ON i.id = pp.item_id JOIN pcp_setores s ON s.id = e.setor_id WHERE e.fim IS NOT NULL AND i.pedido IN ('PED-2026/0025','PED-2026/0026') GROUP BY i.pedido, s.nome, s.ordem ORDER BY i.pedido, s.ordem" 2>/dev/null || true
echo
# ── a FICHA DE INSTALACAO le os dados do cliente no Comercial (GET /pedidos/:id, com a chave do PCP) — so AVISO, nunca aborta:
#    sem o Comercial o documento sai assim mesmo, com o nome guardado e a linha "dados completos indisponiveis". Nenhum dado
#    do cliente e mostrado aqui: so se ele existe.
echo "== ficha de instalacao: os dados do cliente vem do Comercial (GET /pedidos/:id) =="
COM_BASE_ENV="$(grep -E '^COMERCIAL_API_BASE=' server/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
COM_KEY_ENV="$(grep -E '^COMERCIAL_SERVICE_KEY=' server/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
if [ -n "$COM_BASE_ENV" ]; then echo "   COMERCIAL_API_BASE: definido no server/.env"; else echo "   COMERCIAL_API_BASE: NAO definido no server/.env (vale o padrao http://127.0.0.1:3010)"; fi
if [ -z "$COM_KEY_ENV" ]; then
  echo "AVISO: COMERCIAL_SERVICE_KEY NAO definida no server/.env — o quadro do cliente sai so com o nome guardado e a linha"
  echo "       'Dados completos do cliente indisponiveis agora'. Defina-a (IDENTICA ao SERVICE_API_KEY_PCP — ou SERVICE_API_KEY"
  echo "       legada — do .env do Comercial: a mesma chave da liberacao de pedidos) e reinicie: pm2 restart fabrica-server"
else
  echo "   COMERCIAL_SERVICE_KEY: definida no server/.env (o valor nao e mostrado)"
  COM_URL="${COM_BASE_ENV:-http://127.0.0.1:3010}"
  # um pedido da fila com o vinculo do Comercial (o PED-2026/0025, se estiver na fila); sem nenhum, o id de teste (404 esperado)
  PED_ID="$(sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT pi.comercial_id FROM pcp_pedido_info pi WHERE pi.comercial_id IS NOT NULL AND EXISTS (SELECT 1 FROM pcp_itens i WHERE i.pedido = pi.pedido) ORDER BY (pi.pedido = 'PED-2026/0025') DESC, pi.updated_at DESC NULLS LAST LIMIT 1" 2>/dev/null || true)"
  RESP_CLI="$(mktemp)"
  COD_CLI="$(printf 'X-Service-Key: %s\n' "$COM_KEY_ENV" | curl -s -m 10 -H @- -o "$RESP_CLI" -w '%{http_code}' "${COM_URL%/}/pedidos/${PED_ID:-00000000-0000-0000-0000-000000000000}" 2>/dev/null || true)"
  case "${COD_CLI:-000}" in
    200)
      echo "== Comercial responde e aceita a chave (HTTP 200). O que o quadro vai mostrar (so se existe — nada do cliente aqui): =="
      node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const c=d.client||{};const t=(v)=>v!=null&&typeof v!=="object"&&String(v).trim()!=="";const j=(p,s)=>p.filter(t).map((x)=>String(x).trim()).join(s);const cad=j([j([c.endereco,c.numero],", "),c.complemento,c.bairro,j([c.cidade,c.estado],"/"),c.cep]," - ");const end=t(d.enderecoEntrega)?"informado no pedido":(cad?"do cadastro do cliente":"NAO INFORMADO (o documento avisa)");const s=(v)=>(t(v)?"sim":"nao");console.log("   "+(d.pedidoCodigo||"(pedido)")+": cliente "+s(c.nome)+" | CPF/CNPJ "+s(c.cpfCnpj)+" | telefone "+s(c.telefone)+" | e-mail "+s(c.email)+" | contato no local "+s(c.contatoNome||c.contatoCelular)+" | endereco da instalacao: "+end+" | empreendimento "+s(d.empreendimento&&d.empreendimento.nome));' "$RESP_CLI" 2>/dev/null \
        || echo "   (a resposta nao e o pedido — confira COMERCIAL_API_BASE no server/.env)" ;;
    404)
      if [ -z "$PED_ID" ]; then echo "== Comercial responde e aceita a chave (HTTP 404 no pedido de teste — nenhum pedido da fila com vinculo) =="
      else echo "AVISO: o Comercial nao achou o pedido da fila (HTTP 404) — confira COMERCIAL_API_BASE no server/.env"; fi ;;
    401|403)
      echo "AVISO: o Comercial RECUSOU a chave (HTTP $COD_CLI) — COMERCIAL_SERVICE_KEY do server/.env tem de ser IDENTICA ao"
      echo "       SERVICE_API_KEY_PCP (ou SERVICE_API_KEY legada) do .env do Comercial — a mesma chave da liberacao de pedidos."
      echo "       Ate acertar, o quadro sai com 'Dados completos do cliente indisponiveis'." ;;
    *)
      echo "AVISO: o Comercial nao respondeu em ${COM_URL} (HTTP ${COD_CLI:-000}) — o quadro sai com 'Dados completos do cliente"
      echo "       indisponiveis agora' ate ele voltar. Confira: pm2 status agenda-api" ;;
  esac
  rm -f "$RESP_CLI"
fi
echo
echo "== rodadas do corte do PED-2026/0025 (so leitura): o plano em vigor ja numera so o que falta? =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||e.pedido||': plano em vigor v'||e.versao||' ('||to_char(e.created_at,'DD/MM HH24:MI')||') · '||CASE WHEN COALESCE(e.plano->>'sequencia','') <> 'partes' THEN 'sem rodadas (pedido inteiro) — nada muda no papel' WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.plano->'rodadas') = 'array' THEN e.plano->'rodadas' ELSE '[]'::jsonb END) r WHERE r ? 'numero') THEN 'ja emitido por esta versao: '||(SELECT count(*) FROM jsonb_array_elements(e.plano->'rodadas') r WHERE jsonb_typeof(r->'numero') = 'number')||' rodada(s) com corte' ELSE 'emitido ANTES desta versao ('||jsonb_array_length(CASE WHEN jsonb_typeof(e.plano->'rodadas') = 'array' THEN e.plano->'rodadas' ELSE '[]'::jsonb END)||' rodada(s) na lista) — o papel novo sai depois de REEMITIR (Conferir com o plano de agora -> Replanejar so os perfis)' END FROM pcp_producao_emissoes e WHERE e.pedido IN ('PED-2026/0025','PED-2026/0026') AND e.versao = (SELECT max(x.versao) FROM pcp_producao_emissoes x WHERE x.pedido = e.pedido) ORDER BY e.pedido" 2>/dev/null || echo "   (nao deu para listar — segue)"
echo
echo "== previsao de conclusao (so leitura): o RITMO de cada setor — capacidade cadastrada ou as bipagens dos ultimos 30 dias =="
sudo -u postgres psql fabrica_db -At -P pager=off -c "SELECT '   '||s.nome||': '||CASE WHEN s.capacidade_dia > 0 THEN 'capacidade cadastrada '||s.capacidade_dia||' peca(s)/dia' ELSE 'SEM capacidade cadastrada' END||' · bipagens nos ultimos 30 dias (fora a baixa do Ja cortado): '||COALESCE(b.n, 0)||' em '||COALESCE(b.dias, 0)||' dia(s)' FROM pcp_setores s LEFT JOIN LATERAL (SELECT count(*) AS n, count(DISTINCT (e.fim AT TIME ZONE 'America/Sao_Paulo')::date) AS dias FROM pcp_peca_etapas e WHERE e.setor_id = s.id AND e.fim >= now() - interval '30 days' AND e.fim_manual IS NOT TRUE) b ON true WHERE s.ativo ORDER BY s.ordem, s.id" 2>/dev/null || echo "   (nao deu para ler — segue)"
echo "   (setor SEM capacidade e SEM bipagem sai 'sem ritmo' na previsao — cadastre a capacidade em PCP -> Planejamento de carga)"
echo
echo "DEPOIS DO DEPLOY (Ctrl+F5 no PCP) — A BAIXA DA INSTALACAO (documento 4 · Entrega e instalacao; nada a reemitir):"
echo " 1. Lote de producao do pedido -> 4 Entrega e instalacao. Em 'Pecas': todas | so as ja montadas | so as ja embaladas"
echo "    (quem marcou 'so as embaladas' continua com ela). 'deixar de fora as ja instaladas' ja vem marcado."
echo " 2. Depois da instalacao: marque a peca na coluna 'Instalada' (so na tela), ou o botao da parte 'as N peca(s) desta parte"
echo "    nesta lista foram instaladas'. A peca marcada sai da lista: a proxima impressao leva so as pecas novas."
echo " 3. Errou: 'desfazer a ultima baixa da instalacao' (no topo do documento), ou desmarque 'deixar de fora as ja instaladas'"
echo "    e desmarque a peca na coluna Instalada."
echo " 4. E so a marca da Fabrica: a agenda e a baixa da entrega continuam na Logistica; o Comercial nao e avisado."
echo
echo "DEPOIS DO DEPLOY (Ctrl+F5 no PCP) — a VISAO GERAL do lote (nada a reemitir: o plano emitido nao muda):"
echo " 1. Lote de producao do pedido (ou producao.html?pedido=PED-2026/0025) -> Visao geral: cada secao volta a largura toda"
echo "    (o 'Sincronismo por parte', as notas e as 'Rodadas do corte' nao caem mais na coluna estreita) e sai na impressao."
echo " 2. No topo, 'PROXIMO CORTE — PARA CASAR AS PECAS': o AGORA do tecido (o rolo) e dos perfis (as barras), na ordem do papel,"
echo "    quantas pecas cada um casa e quem espera o par. Corte primeiro o lado que esta atras (a frase em negrito diz qual)."
echo " 3. Depois das rodadas, 'PREVISAO DE CONCLUSAO — RODADA A RODADA'. Para sair com datas, cada setor precisa de RITMO:"
echo "    cadastre a capacidade (pecas por dia util) em PCP -> Planejamento de carga; sem ela, vale a mediana da bipagem dos"
echo "    ultimos 10 dias uteis do setor (a baixa do 'Ja cortado' nao conta). Setor sem os dois = 'sem ritmo' (lista acima)."
echo " 4. O QUE FALTA: a coluna 'O que falta' do Sincronismo por parte (cortar o tecido, cortar os perfis, montar, fechar, embalar),"
echo "    o total do pedido logo acima da tabela e 'faltam N' em cada celula da previsao."
echo " 5. DAR BAIXA DA EMBALAGEM (a embalagem sem computador): na Visao geral, botao 'Dar baixa da embalagem' da parte -> desmarque"
echo "    as pecas que NAO foram embaladas -> confira o resumo -> 'Gravar a baixa'. Por etiqueta: digite ou bipe no campo 'Baixa da"
echo "    embalagem por etiqueta' (Enter). Errou: 'Desfazer esta baixa' (no dialogo) ou 'Desfazer' na lista das baixas a mao."
echo "    Quem pode: quem edita a Fila ou a Bipagem."
echo " 6. ROTEIRO A ACERTAR (lista acima e aviso na Visao geral): PCP -> Estrutura do Produto -> Roteiro: Corte Tecido RL e Corte"
echo "    Perfil sem depender um do outro; Montagem depende dos dois; Fechamento da Montagem; Embalagem do Fechamento. E, para a"
echo "    bipagem do fim da Embalagem dar baixa na peca: Status de Producao -> marque como FINAL o status do setor Embalagem."
echo " As orientacoes das entregas anteriores (inclusive as rodadas so do que falta, 2026.12.15a) continuam em deploy/README.md."
registrar_deploy "baixa da instalacao" "BAIXA DA INSTALACAO (2026.12.16b): no documento 4 a peca instalada e marcada (coluna Instalada na tela ou o botao da parte; desfazer a ultima) e 'deixar de fora as ja instaladas' faz a proxima impressao levar so as pecas novas; a escolha das pecas virou todas | so as ja montadas | so as ja embaladas. pcp_pecas.instalada_em/instalada_por no boot; PUT /api/pcp/pedido/producao/instalacao. Cumulativo sobre a 2026.12.16a. npm test 397" "fabrica-server"
