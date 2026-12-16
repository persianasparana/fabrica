/**
 * Manual do usuário do PCP — conteúdo estático renderizado na aba "Manual".
 * Visível pra TODOS os usuários logados (fora do esquema de permissões).
 * Atualize este arquivo sempre que uma função nova entrar no sistema.
 */

function renderManual() {
  const el = document.getElementById('manual-conteudo');
  if (!el || el.dataset.pronto) return;
  el.dataset.pronto = '1';

  const S = (titulo, corpo) => `<div class="card" style="margin-bottom:14px">
    <div class="card-title">${titulo}</div>
    <div style="font-size:13px;line-height:1.65;color:var(--text)">${corpo}</div>
  </div>`;
  const ol = (...itens) => `<ol style="padding-left:20px;margin:6px 0">${itens.map((i) => `<li style="margin-bottom:4px">${i}</li>`).join('')}</ol>`;
  const ul = (...itens) => `<ul style="padding-left:20px;margin:6px 0">${itens.map((i) => `<li style="margin-bottom:4px">${i}</li>`).join('')}</ul>`;
  const b = (t) => `<b>${t}</b>`;

  el.innerHTML = `
  <div style="font-size:12px;color:var(--text3);margin-bottom:14px">
    Manual de uso do PCP — cada seção corresponde a uma aba do menu. O que você
    enxerga depende das suas permissões (concedidas pelo admin em <b>Usuários</b>).
  </div>

  ${S('🏠 Painel', `Visão do dia: pedidos ${b('vencidos')} (prazo passou), em ${b('atenção')}
    (vence em breve) e ${b('em produção')}. Clique num pedido pra abrir os detalhes.`)}

  ${S('📋 Fila de Produção', `Todos os itens em aberto, ordenados por urgência.
    ${ul(
      `Filtros por texto, situação (aberto/concluído), tipo, status de produção, especiais e período. A busca também acha o item pelo ${b('código da etiqueta')} da peça (“PP89-1” ou “PP89” = item 89).`,
      `Selo ${b('estrutura pendente')}: item importado do Comercial sem estrutura definida — abra o item e escolha o produto, ou cadastre uma regra automática (aba Estrutura do Produto).`,
      `${b('Ver')} abre o item (peças, medidas, gaveta de cada peça); ${b('Pedido')} edita o pedido inteiro; ${b('✓')} conclui manualmente.`
    )}`)}

  ${S('📦 Pedidos Comercial (ciclo do pedido)', `Pedidos vindos do Painel Comercial após aprovação do financeiro.
    ${ol(
      `Aba ${b('Para avaliar')}: revise a spec de cada pedido. ${b('Devolver')} exige o motivo (volta ao vendedor; valores continuam travados). ${b('Liberar')} importa os itens automaticamente pra Fila com spec completa, estrutura escolhida pelas regras e etiquetas já geradas.`,
      `Aba ${b('Em produção')}: acompanhe e avance o estado se precisar (normalmente é automático: 1º bip de início → EM PRODUÇÃO; última baixa → EMBALADO; todas as peças guardadas na expedição da Logística → NA EXPEDIÇÃO).`
    )}`)}

  ${S('📟 Bipagem', `Cada setor bipa o ${b('código da peça')} (etiqueta própria PP…):
    ${ol(
      'Selecione o setor e o evento (início ou fim).',
      'Bipe a etiqueta — o sistema valida o roteiro (dependências entre setores) e assume o status do setor.',
      `O ${b('fim')} do setor marcado como final dá ${b('baixa automática')} na peça; quando todas as peças do item têm baixa, o item conclui sozinho.`
    )}
    Erros comuns: "Aguardando concluir antes: X" = o setor anterior do roteiro não deu fim ainda.`)}

  ${S('🏷 Etiquetas', `Etiquetas próprias, uma por peça, com o ${b('mesmo código em todos os setores')} (número de série da peça).
    ${ol(
      'Digite o(s) pedido(s) e Pré-visualizar: os grupos aparecem por setor, cada um com seu modelo.',
      `${b('Sequência das etiquetas')}: as etiquetas de cada setor saem ${b('na mesma ordem das linhas do documento que o setor segue')} no Lote de produção — corte do tecido (rolo → faixa → peça), corte dos perfis (barra a barra) ou montagem (parte → cômodo → peça). A bancada pega a próxima etiqueta da pilha a cada peça. Sob cada etiqueta da prévia aparece a posição (“1ª · 2,20 m · rolo 1 · faixa 1”) e, embaixo, “Saem nesta ordem”. Dá para trocar a sequência de um setor só nesta impressão; o padrão de cada setor fica em Planejado × consumido → Parâmetros → Etiquetas.`,
      'A ordem vem do plano de produção EMITIDO (o mesmo do papel). Pedido ainda não emitido: imprimir as etiquetas emite o plano (versão 1). Pedido que já teve o Plano de corte por peça (o antigo) impresso continua na ordem dos itens — a tela avisa. Se o plano for reemitido em outra ordem depois, a Visão geral do lote avisa: reimprima as etiquetas.',
      `${b('Imprimir tudo')} abre uma janela por formato (ex.: 100×24 mm na Argox — escolha a impressora térmica no diálogo, sem margens). Peças antigas sem código ganham um na primeira impressão.`,
      `${b('Imprimir só uma parte')}: no quadro abaixo do cabeçalho escolha a ${b('parte')}, o ${b('ambiente')}, o ${b('rolo do tecido')}, a ${b('rodada do corte dos perfis')} (a etiqueta da peça entra na rodada da 1ª barra em que ela é cortada — a mesma posição da impressão completa) ou o ${b('item')}, ou busque a peça pelo código — o botão vira “Imprimir a seleção”. As etiquetas saem na sequência do plano e com a ${b('mesma numeração')} da impressão completa (037/350). “Só as que ainda não têm etiqueta” deixa de fora o que já saiu em cada setor. Imprimir uma seleção ${b('não emite o plano')}. No Lote de produção, cada parte tem o atalho que abre esta tela já filtrada.`,
      `${b('Uma peça só')}: o 🖨 em cima da etiqueta da prévia, ou “Ver a lista das peças” do setor e o 🖨 da linha. Todo print fica no histórico (“O que saiu”: tudo ou só uma parte).`
    )}
    ${b('Modelos (admin)')}: no fim da página — formato em mm, setores que usam, campos exibidos
    (incluindo atributos do Comercial), código em barras (leitor), QR (celular abre a peça no PCP) ou ambos.
    ${ol(
      `${b('Editor de modelos')} (Editar, Duplicar ou + Novo modelo): a ${b('prévia')} mostra uma peça de verdade do pedido carregado (◀ ▶ troca a peça; “Peça de exemplo” sem pedido), em tamanho real e ampliada, e avisa o que ${b('não coube')}, o que ${b('sai cortado')} (com “…”), o que ficou ${b('vazio')} nesta peça e a largura de cada barra do código (abaixo de 0,19 mm o leitor pode falhar). A prévia é a tela: confira a 1ª impressão na Argox.`,
      `${b('Campos novos')}: Produto + tubo (“Cortina Rolô · tubo 32” — o tubo do plano de corte; sem plano, o que a venda gravou), Tubo (mm), Modelo como a venda cotou, Estrutura do Produto, Item do pedido, Peça no pedido (214/350), Altura do comando, Enrolamento, Corte do tecido L × A e Cortes de perfil da peça (estes dois vêm do plano de produção — os mesmos números do Corte do tecido e das barras do Corte dos perfis), Texto fixo e Linha divisória; e qualquer campo do formulário do Comercial (“Outro campo…”), com nome e unidade (Sim/Não, 1,90 m).`,
      `${b('Desenho')}: o código de barras à direita (como sempre) ou ${b('embaixo dos campos')} — os campos ganham quase o dobro da largura (em 100 × 24 mm: ~80 × 16 mm em vez de ~42 × 22 mm); o tamanho do QR e das barras, a margem e o código em texto. ${b('QR')}: ao lado do código de barras (como sempre), ${b('em cima')} ou ${b('embaixo')} dele — na mesma coluna, e os campos ganham a largura do QR (em 100 × 24 mm, ~11 mm a mais). Em etiqueta baixa (menos de ~17 mm de altura) o QR não cabe em cima com tamanho para ser lido e fica ao lado — o editor avisa. ${b('Separar as informações')}: um ${b('contorno')} em volta de cada informação ou uma ${b('linha')} fechando cada uma (esta não ocupa altura) — para se ver onde cada informação começa e termina. Fundo cinza não é opção: a Argox só imprime preto e o cinza sai pontilhado, misturado com as letras. Em cada campo: ${b('B')} negrito · ${b('↵')} começa numa linha nova · ${b('⟷')} ocupa a linha inteira · ${b('¶')} texto longo em várias linhas · ${b('■')} destaque (fundo preto) · a letra em P/M/G ou em pt. “Começar de uma sugestão” traz um desenho pronto para o corte do perfil, o corte do tecido e a montagem.`,
      `${b('Setores')}: cada setor usa o primeiro modelo que o lista — o padrão vem antes, depois o mais antigo; um modelo sem setor marcado é o coringa (vale nos setores sem modelo próprio). O editor diz em que setor o modelo vale de fato; para a cópia passar a valer num setor que o modelo de produção já usa, marque “Ao salvar, tirar esse(s) setor(es) do(s) outro(s) modelo(s)”. O modelo em uso não muda até você salvar.`
    )}`)}

  ${S('✂️ Ordem de Corte', `Calcula os cortes por setor a partir da ${b('Estrutura do Produto')} e das medidas das peças.
    ${ol(
      'Informe os pedidos e Pré-visualizar (confira os avisos — estrutura pendente ou produto sem cortes aparecem aqui).',
      'Modo Individual (uma ordem por pedido) ou Lote. Imprimir registra no histórico; reimpressão é sinalizada.'
    )}`)}

  ${S('🧩 Estrutura do Produto', `Catálogo oficial: fórmulas de corte (L/A em cm, funções SE/E/OU/ARRED…),
    componentes (BOM) e roteiro de setores por produto.
    <br><br>${b('Regras de seleção automática')} (no fim da página): ao liberar um pedido do Comercial, a primeira
    regra (menor prioridade) cujas condições casem define a estrutura do item — cortes saem sozinhos.
    ${ul(
      'Condições em E: tipo da peça, coleção, cor do tecido, medidas, área, quantidade e atributos custom; texto ignora acentos/maiúsculas.',
      `${b('🧪 Testar com uma peça de exemplo')}: digite uma spec e veja qual regra venceria, sem gravar nada.`,
      `${b('Aplicar nos itens sem estrutura')} roda as regras na fila; ${b('Reavaliar tudo')} sobrescreve inclusive escolhas manuais (confirme com cuidado).`
    )}`)}

  ${S('🚚 Expedição (gavetas)', `Peça ${b('embalada')} (com baixa) é guardada numa gaveta bipando a etiqueta.
    ${ol(
      `Modo ${b('Guardar')}: escolha a gaveta e bipe a peça (bipar de novo em outra gaveta = transferência).`,
      `Modo ${b('Retirar')}: saída pra instalação.`,
      'Quando TODAS as peças de um pedido do Comercial estão guardadas, ele vira NA EXPEDIÇÃO sozinho.',
      `${b('Onde está o pedido?')} mostra a gaveta de cada peça; o mapa mostra o conteúdo de cada gaveta.`
    )}
    Obs.: a expedição oficial do dia a dia pode ser feita também pela tela de Expedição da Logística — os dois convivem.`)}

  ${S('🔎 Buscar / ✏️ Editar Pedido / ➕ Entrada de pedidos', `${ul(
      `${b('Buscar')}: por produto, nº do pedido ou observação (o QR da etiqueta lido no celular cai aqui já filtrado).`,
      `${b('Editar Pedido')}: altera todos os itens/peças de um pedido de uma vez (datas, tipo, status, concluir/reabrir).`,
      `${b('Data de entrega')} (pedido do Comercial): vem do pedido — a data ${b('combinada com o cliente')} ao virar pedido, ou a aprovação do Financeiro + os dias de prazo. No Editar Pedido, o bloco ${b('Entrega')} mostra a data e o botão ${b('Alterar data de entrega')}: escolha a nova data e escreva a ${b('justificativa')} (ex.: falta de tecido no fornecedor) — a data muda no Comercial e em todos os itens, e a alteração fica no histórico do pedido (o vendedor e o Financeiro veem). A data do pedido do Comercial não se edita mais à mão no item. Quando a gestão muda a data lá, o PCP acompanha em até 15 minutos.`,
      `${b('Entrada de pedidos')}: SÓ pelo Comercial (aba Pedidos Comercial → Liberar produção) — o cadastro manual e a importação por Excel/PDF saíram do PCP (decisão de 05/11/2026); reposição, retrabalho e amostra entram como pedido no Comercial, que já traz a especificação completa da peça.`
    )}`)}

  ${S('📅 Planejamento de carga', `${ul(
      `O que é: a fila ABERTA sequenciada setor a setor, dia a dia, respeitando a ${b('capacidade')} de cada setor (peças por dia útil, cadastrada em Setores ou direto no card da tela) — por ${b('prioridade')} do item (Urgente › Alta › Normal, no "Ver" da fila ou em massa no Editar Pedido), peça especial, data prometida e chegada.`,
      `Cada card é um setor; cada quadradinho um dia útil: ${b('verde')} cabe, ${b('âmbar')} acima de 80%, ${b('vermelho')} estourado; clique no dia para ver as peças programadas nele. "Além do horizonte" = não coube nas semanas mostradas.`,
      `${b('Itens que vão atrasar')}: previsão de término depois de (data prometida − folga). Folga, dias úteis e horizonte padrão: botão ${b('Calendário')} (admin).`,
      `${b('Gravar previsões')} escreve a previsão calculada em "Prev. produção" dos itens abertos (quem edita a fila). Peça sem roteiro cadastrado passa por todos os setores, com aviso — cadastre o roteiro na Estrutura do Produto.`
    )}`)}

  ${S('📦 Necessidade de materiais', `${ul(
      `O que é: a lista CONSOLIDADA do que a produção vai consumir no ${b('horizonte')} escolhido — padrão ${b('“liberado e ainda não cortou”')} (peça aberta sem bipagem no setor de corte; sem setor marcado “imprime ordem de corte”, sem bipagem nenhuma); ou tudo em aberto; ou pedidos específicos; com filtro de data prometida.`,
      `Calculada pelo Núcleo de Produtos com a especificação da venda (sem preço): ${b('tecido por coleção × cor × rolo')} (metros, bobinas, sobra), ${b('perfis e tubos em barras')} e ${b('componentes')} (sku, quantidade, origem) — cada linha diz quais pedidos a puxam. Lotes acima de 250 peças são calculados em blocos (bobinas/barras somadas por bloco).`,
      `Com o Compras integrado, cada linha mostra o ${b('saldo disponível')} e a ${b('falta')} (necessidade − saldo); “sem de-para” = o produto do Compras ainda não tem o sku do Núcleo (vincule na tela Solicitações do Compras).`,
      `${b('Requisitar ao Compras')} abre uma SOLICITAÇÃO DE COMPRA (SC) com os itens marcados (pré-marcados os com falta); o mesmo conjunto nunca vira duas solicitações; Compras fora do ar = fica pendente e é reenviada sozinha. O card ${b('Requisições feitas')} mostra o número da SC e a situação (aberta · em cotação · atendida).`,
      `${b('Baixa de estoque')}: a ${b('1ª bipagem')} de cada peça baixa os materiais dela no Compras (idempotente); Editar Pedido tem o botão ${b('Baixar materiais no Compras')} para fazer à mão o que ainda não baixou. ${b('CSV')} e impressão continuam.`
    )}`)}

  ${S('🧵 Estoque de tecido', `${ul(
      `O que é: os ${b('rolos de tecido')} que a fábrica tem, cada um com os ${b('seus metros')} (um rolo de 50 m, outro de 47 m…). O ${b('plano de corte do tecido')} do Lote de produção usa estes rolos, em vez de supor rolos iguais: cada ${b('cômodo')} sai de um rolo só; um cômodo ${b('maior que um rolo')} só pode ser dividido entre rolos ${b('iguais')}.`,
      `${b('+ Rolos')}: escolha a coleção, a cor e a largura (do Motor de cálculo) e digite os ${b('metros de cada rolo')} — vários de uma vez: “50 51 47 43” (ou um por linha) = 4 rolos; vírgula nos decimais (47,5). A linha de baixo confere “4 rolos · 191 m”. Cada rolo ganha um código (R-0001, R-0002…) — ao cadastrar, a tela já oferece as ${b('etiquetas')} dos rolos novos (abaixo).`,
      `${b('Etiqueta do rolo')}: o ${b('código do rolo')} em letra grande, em ${b('código de barras')} e em ${b('QR')}, o grupo de ${b('iguais')}, os ${b('metros')} com que o rolo entrou, a coleção, a cor e a largura, o lote e a data de entrada. Imprima ao cadastrar, em ${b('🏷 Etiqueta')} na linha do rolo, ou em ${b('🏷 Etiquetas dos rolos')} para os selecionados / os da lista ${b('ainda sem etiqueta')} (a lista marca “sem etiqueta”). Tamanho padrão ${b('100 × 24 mm')}, a mesma etiqueta das peças, a que já está na impressora (há 100 × 50, 100 × 70 e outro tamanho); escolha as cópias (2 = uma para cada ponta). Cole na ponta do tubo do rolo. Para achar o rolo: o ${b('leitor de código de barras')} no campo ${b('Rolo')} (em cima) — Enter procura também nos esgotados e inativos —, ou o ${b('QR')} no celular, que abre o rolo no PCP.`,
      `${b('Iguais')}: rolos ${b('sem diferença entre si')} (mesmo tom, mesma faixa — em geral, o mesmo lote do fornecedor). Marque “todos como iguais” ao cadastrar, ou selecione os rolos na lista e use ${b('Marcar selecionados como iguais')} (só rolos do mesmo tecido, cor e largura). O grupo aparece como uma letra (A, B…); ${b('Desmarcar iguais')} tira o rolo do grupo.`,
      `${b('Faixa diferente do padrão')} (sheer): preencha a ${b('faixa de tecido')} e a ${b('faixa de tela')} (cm) só se o lote veio diferente do padrão da coleção — as duas, ou nenhuma. Vazio = o padrão da coleção (a lista mostra qual é).`,
      `${b('Reservado × disponível')}: quando o plano do pedido é ${b('emitido')}, os metros que ele vai usar de cada rolo ficam reservados para o pedido; ${b('disponível')} é o que sobra para os outros planos.`,
      `${b('Depois do corte')}: ${b('Dar baixa pelo plano de um pedido')} desconta de cada rolo o que o plano daquele pedido reservou. Mediu o rolo e deu diferente? ${b('Registrar sobra')} grava os metros medidos (e limpa a reserva). Rolo com menos de 5 cm vira ${b('esgotado')}.`,
      `${b('Editar')} um rolo ainda não usado: com ${b('Corrigir o cadastro')} marcado, os metros de hoje e os da entrada (o número grande da etiqueta) mudam juntos — é para corrigir um engano do cadastro. Se o rolo foi ${b('cortado')}, use ${b('Registrar sobra')} (a entrada fica como está). A tela avisa quando um rolo fica com ${b('mais metros hoje do que na entrada')} (confira a vírgula: 12,5 e não 125).`,
      `${b('Excluir')} só o rolo cadastrado por engano e sem reserva; rolo reservado ou que saiu do estoque: ${b('Inativar')} (o histórico fica). Os filtros de cima (coleção, cor, largura, situação) e o clique no cartão de um tecido mostram só os rolos dele.`,
      `${b('No plano do pedido')}: o Lote de produção e a Ficha mostram, em cada rolo, o ${b('código do rolo')} (R-0007), os metros dele e o grupo de iguais; o que o estoque não cobre aparece como ${b('rolo a comprar')} (e vai para a Lista de compra). Usa-se o estoque ${b('antes')} de comprar. No tecido ${b('sheer')} a manta puxada é sempre um múltiplo do passo das faixas (faixa de tecido + faixa de tela — ex.: 10 + 6 = 16 cm), para todas começarem no mesmo ponto do padrão.`,
      `${b('Rolos do estoque à mão — de qual rolo sai cada peça')}: o plano escolhe sozinho. Para mandar peças a um rolo do estoque (por exemplo, gastar um rolo parado): Lote de produção → ${b('Corte do tecido')} → quadro ${b('Rolos do estoque')} → ${b('Escolher à mão o rolo das peças — tecido')}. Aparecem ${b('todos')} os rolos do estoque desse tecido (de qualquer largura) e a coluna ${b('Automático')}; cada peça está onde o plano a põe hoje. Clique nas peças (ou no nome do cômodo, para marcar o cômodo inteiro daquele rolo) e em ${b('Trazer as marcadas para cá')}, ou arraste — a tela mostra quanto cada rolo vai usar e avisa quando ${b('não cabe')}, quando a peça é mais larga que o rolo e quando um cômodo fica em rolos que ${b('não são iguais')} (podem mudar o tom e a faixa): são ${b('avisos')}, não impedem. ${b('Gravar e recalcular o plano')} grava só as peças que você mexeu; as outras seguem o plano automático. O que não couber no rolo escolhido volta ao automático, com aviso. O quadro ${b('Cômodos maiores que um rolo')} (botão ${b('Escolher as peças de cada rolo')}) abre o mesmo editor só com o cômodo (aí todas as peças dele ficam no rolo em que estão). ${b('Voltar ao automático')} desfaz a escolha. Plano já emitido: depois de gravar, confira e ${b('reemita')}.`,
      `Quem vê e cadastra: a permissão ${b('Estoque de tecido')} (Usuários) — quem vê/edita a Fila de Produção também.`
    )}`)}

  ${S('🏭 Lote de produção', `${ul(
      `Onde abrir: ${b('Editar Pedido → Lote de produção')} (também na aba Pedidos Comercial, no Plano de Corte, na Necessidade e na Ficha). O lote é o pedido pronto para a fábrica: cada aba é ${b('um documento')}, impresso em separado para o seu setor, ${b('nesta ordem')}: ${b('S Separação de materiais → 1 Corte do tecido → 2 Corte dos perfis → 3 Montagem → 4 Entrega e instalação')}.`,
      `${b('Visão geral')}: o sincronismo por ${b('parte')} do pedido (separado, cortado, pode montar, embalado, pronto para a entrega). A montagem de uma parte só é liberada quando o corte do tecido e dos perfis dela terminou: a peça conta como ${b('cortada')} quando o tecido dela passou por um setor que corta tecido e os perfis por um setor que corta perfis (o nome do setor diz o que ele corta; a célula de um produto — PH50, Cortina… — corta o que a peça levar). O quadro mostra só os ${b('setores por onde as peças do pedido passam')}. As setas mudam a ${b('ordem de entrega')} das partes; o corte segue essa ordem em ${b('rodadas')} (os rolos e as barras que liberam a 1ª parte, depois os da 2ª…). Prefere o pedido inteiro, uma largura de rolo / um perfil por vez? Troque a sequência ali mesmo (só deste pedido) ou nos Parâmetros.`,
      `${b('De onde vêm as medidas')}: das fórmulas da ${b('Estrutura do Produto')} (PCP), conferidas uma a uma com o plano de corte do Núcleo de Produtos. Diferença aparece na Visão geral com as duas contas e um exemplo — nunca é resolvida em silêncio. A regra do desconto sai escrita no documento (“largura − 3,0 cm”). Item cuja ${b('Estrutura escolhida não é a que a venda pede')} (ex.: uma Estrutura lisa num item sheer) aparece no quadro próprio da Visão geral, com os itens e as peças, o link ${b('abrir')} e o botão ${b('Usar a da venda')}; depois, confira com o plano de agora e reemita.`,
      `${b('Separação')}: o que DESCE para a produção em cada rodada (rolos, barras e a caixa de componentes de cada parte). O material de ${b('instalação')} não desce: sai no documento 4, separado só quando a parte vai para a entrega. Quem diz o que é de instalação é o ${b('destino')} de cada componente na Estrutura do Produto.`,
      `${b('Plano emitido')}: a 1ª impressão emite a ${b('versão 1')} e os documentos passam a imprimir esse plano, parado. Mudou o pedido, o cadastro ou a ordem das partes? ${b('Conferir com o plano de agora')} mostra a diferença; reemitir pede o motivo e os papéis antigos saem da bancada. O papel sempre diz a versão do plano e a via (1ª via / reimpressão).`,
      `${b('Corte do tecido — como ler')}: no desenho o ${b('rolo fica à esquerda')} e o tecido é puxado para a direita. A ${b('altura de corte')} da peça fica no comprimento do rolo (é o que se puxa); a ${b('largura de corte')} fica atravessada. Cada peça diz “L … × A …”. A coluna ${b('Puxar do rolo')} traz o total e a conta (corte + o corte entre mantas; no tecido com faixas, + o que se perde para bater as faixas). Com o ${b('esquadro da largura')} cadastrado, o desenho mostra as tiras das duas laterais e o cabeçalho de cada rolo diz a ${b('largura útil')} (a largura menos o esquadro); faixa marcada “SEM esquadro na largura” é a da peça que ocupa a largura do rolo. O quadro ${b('COMO LER')} abre o documento e o quadro ${b('MARGENS DESTE PLANO')} diz cada margem, onde é descontada (largura ou altura) e quando (por rolo, por faixa, por peça).`,
      `${b('Corte dos perfis')}: a parte ${b('escura no fim da barra')} é a ponta que não se aproveita; a serra já está na conta; sobra pequena sai como ${b('retalho')}. Cada perfil é um bloco: a folha vira ${b('entre um perfil e outro')} (o perfil que não cabe no resto da folha começa na seguinte). O documento traz o ${b('Resumo por rodada')} e as ${b('barras de cada perfil em cada rodada')}; cada rodada abre com o ${b('resumo da rodada por perfil')} (barras, cortes, metros cortados, metros de barra, sobra, aproveitamento) e cada perfil diz as contas dele na rodada.`,
      `${b('A mesma sequência em todos os perfis')}: o perfil escolhido nos Parâmetros (ex.: o ${b('Bandô Vision')}) — ou, sem escolha, o que custa menos barras a mais — dá a ${b('ordem das peças')} e os outros a seguem, rodada por rodada — a peça que sai na 1ª barra do bandô sai também nas primeiras barras do tubo, da base e do rolete, e a montagem casa os cortes da mesma etiqueta. O documento diz quem dá a sequência e ${b('quantas barras a mais')} isso custa no pedido (já estão na lista de compra). Nos ${b('Parâmetros')} dá para escolher o perfil que dá a sequência ou desligar a regra (aí cada perfil volta ao melhor encaixe, cada um na sua ordem). Plano já emitido não muda sozinho: Conferir com o plano de agora → Reemitir.`,
      `${b('Perfis casados com o tecido')} (12/12/2026): as barras saem na ${b('ordem do corte do tecido, rolo a rolo')} — cada perfil tem uma divisória “peças do rolo N · R-00xx” antes das barras daquele rolo; cortadas as barras até a próxima divisória, as peças do rolo têm ${b('todos os perfis')} e a montagem pode começar. As peças com o tecido ${b('já cortado')} vêm primeiro. A sobra de uma barra pode levar peças de até 3 rolos à frente (Parâmetros), nunca deixa peça para depois do rolo dela; o documento diz quantas barras a mais isso custa. Desligar nos ${b('Parâmetros')} volta à sequência pelo perfil de cima.`,
      `${b('Sobra mínima e perda tolerável por perfil')} (12/12/2026; Parâmetros → Perfis): cada perfil pode ter a sua ${b('sobra mínima')} (vazio = a geral) e um ${b('teto de perda')} — a ponta, a serra e os retalhos (o que não volta ao estoque), em % do comprimento das barras dele. Acima do teto, aquele perfil sai no ${b('encaixe de menor perda')} — só quando ele perde menos, no mesmo % que o papel imprime: deixa a ordem dos rolos do tecido (ou a sequência, ou a ordem para a serra) e o Corte dos perfis diz por quê — na montagem, junte os cortes dele pela etiqueta. Se nenhum encaixe perde menos, ou se nem o de menor perda cabe no teto, o documento avisa. As barras já cortadas não mudam e o teto vale para as barras a cortar.`,
      `${b('Baixa por rolo e por barra')} (Visão geral → Já cortado): no ${b('tecido')}, marque os ${b('rolos')} já cortados (o rolo inteiro); nos ${b('perfis')}, escreva as ${b('barras')} já cortadas de cada perfil (os números do Corte dos perfis: “1 a 14, 16”). A peça só tem baixa nos perfis quando ${b('todas')} as barras dela, em todos os perfis, estão cortadas. Peças soltas continuam pelo código da etiqueta.`,
      `${b('O que falta')} (Visão geral, 15/12/2026): por parte (coluna ${b('O que falta')} do Sincronismo por parte), por rodada (na previsão de conclusão, “faltam N” em cada etapa) e no pedido inteiro — quantas peças ainda faltam ${b('cortar o tecido')}, ${b('cortar os perfis')}, montar, fechar e ${b('embalar')} (embalar = a baixa da peça, a coluna Embaladas). É a mesma conta da previsão: cada peça nas etapas do caminho dela até a Embalagem.`,
      `${b('Dar baixa da embalagem')} (Visão geral → Sincronismo por parte, 15/12/2026 — para a embalagem sem computador): o botão de cada parte abre a lista das peças ainda não embaladas, todas marcadas — ${b('desmarque')} as que não foram embaladas — com o ${b('resumo')} (quantas peças e as etapas que fecham junto, por setor). ${b('Gravar a baixa')} registra como a bipagem: o início e o fim da Embalagem, com o seu nome e a hora, e fecha junto as etapas anteriores sem bipagem (corte, montagem, fechamento) — nunca um setor por onde a peça não passa. Por ${b('etiqueta')}: digite ou bipe no campo ${b('Baixa da embalagem por etiqueta')} (Enter acrescenta; várias de uma vez, separadas por espaço); a etiqueta de outro pedido, desconhecida, repetida ou já embalada aparece como pulada. Errou? ${b('Desfazer esta baixa')} (no diálogo, logo depois de gravar) ou ${b('Desfazer')} na lista ${b('Baixas da montagem e da embalagem dadas à mão')}: volta exatamente o que a baixa gravou (a bipagem e o Já cortado ficam). A saída de materiais no Compras e o status do pedido no Comercial não são estornados pelo desfazer. ${b('Baixa só até a Montagem')} (15/12/2026): no topo do diálogo, ${b('Dar baixa até: a Montagem (montada, sem embalar)')} — fecha só os cortes que faltam e a Montagem; a peça fica montada e a embalagem continua por fazer (a baixa da embalagem, depois, fecha só o Fechamento e a Embalagem). A peça já montada, já embalada ou que não passa pela montagem (célula) aparece como pulada; desfazer uma baixa da montagem não mexe na peça que já seguiu adiante. Para os técnicos (16/12/2026): no documento ${b('4 · Entrega e instalação')}, em ${b('Peças')}, escolha ${b('só as já embaladas')} (ou ${b('só as já montadas')}) — o romaneio sai só com elas e o material de instalação só o delas. Depois da instalação, dê a ${b('baixa da instalação')}: marque a peça na coluna ${b('Instalada')} (na tela) ou use o botão da parte (${b('as N peça(s) desta parte nesta lista foram instaladas')}); com ${b('deixar de fora as já instaladas')}, a próxima impressão leva só as peças novas. Errou: desmarque a peça, ou ${b('desfazer a última baixa da instalação')}. As escolhas ficam lembradas neste computador. Quem pode: quem edita a Fila ou a Bipagem.`,
      `${b('Roteiro de produção a acertar')} (aviso na Visão geral): a Estrutura do Produto com dependência circular (Corte Perfil depende de Corte Tecido RL e o contrário), setor que não existe ou sem a Embalagem — a bipagem não consegue seguir. Acerte em PCP → Estrutura do Produto → Roteiro: Corte Tecido RL e Corte Perfil sem depender um do outro; Montagem depende dos dois; Fechamento da Montagem; Embalagem do Fechamento. Enquanto isso, a baixa da embalagem pelo Lote fecha as etapas.`,
      `${b('Replanejar só os perfis')} (Visão geral): refaz o corte dos perfis ${b('mantendo o corte do tecido emitido')} (rolos, faixas e peças iguais ao papel da bancada) — as barras já cortadas ficam como foram cortadas e o resto segue os rolos. Mostra o que muda; ${b('Reemitir')} troca só o Corte dos perfis. Se o pedido mudou depois da emissão (peça nova, medida, coleção ou cor) ou a ordem das partes mudou (a ordem do corte do tecido impresso), não dá: volte a ordem como estava ou replaneje o tecido junto (Conferir com o plano de agora → Reemitir). Sem rodadas (sequência "pedido inteiro"), as barras já cortadas ficam no começo, com o mesmo número.`,
      `${b('Planejado × consumido')} (aba do lote): é ${b('do pedido inteiro')} — uma linha por material (o tecido por coleção, cor e largura do rolo; o perfil; o componente). A produção avisa o que saiu diferente e o PCP digita a diferença em ${b('a mais ( + ) ou a menos ( − )')}; ${b('O que não foi informado saiu conforme o plano')} preenche o resto. Fora da tolerância o sistema pede o ${b('motivo')}. Rolo a rolo e parte a parte: Parâmetros → Nível do quadro → Detalhado.`
    )}`)}

  ${S('📐 Planejado × consumido (relatório e cadastro)', `${ul(
      `${b('Relatório')}: o desvio entre o planejado e o consumido no período — por etapa, por motivo, por pedido e lançamento a lançamento; exporta ${b('CSV')}.`,
      `${b('Parâmetros')} (admin): de onde saem os cortes (Estrutura do PCP × Núcleo), a sequência do corte padrão, os ${b('setores que contam como corte')} (a tela diz o que cada um corta e quantas Estruturas têm o roteiro cadastrado), o ${b('caminho das linhas sem Estrutura')} (cortina, cortina fixa, celular, vertical, toldo — os setores, na ordem; a bipagem recusa a peça fora do caminho), o ${b('nível do planejado × consumido')} (resumido por pedido ou detalhado), barras por cor de perfil (e os perfis sem cor, como o tubo natural), as palavras que marcam material de instalação e as ${b('tolerâncias')} do consumo.`,
      `${b('Margens de produção')} (ponta da barra, serra, ponta do rolo, esquadro da largura do rolo, corte entre mantas, faixas do tecido sheer): cadastram-se no ${b('Motor de cálculo → Regras gerais → Margens de produção')} — um lugar só, porque valem também na compra e no custo. A tela de Parâmetros do PCP mostra os valores em vigor. Mudou a margem? O plano já emitido não muda sozinho: confira com o plano de agora e reemita.`,
      `${b('Perfis — sobra mínima e perda tolerável')} (Parâmetros, admin): a lista dos perfis (os materiais de barra das Estruturas e dos planos emitidos), com o comprimento da barra e a perda no último plano emitido. Preencha só o que for diferente: sobra mínima vazia = a geral; perda tolerável vazia = sem teto (até 2 casas, ex.: 2,55 — sai no papel como foi digitada). ${b('Salvar os limites dos perfis')} grava só as linhas mexidas e vale para os planos emitidos daqui em diante (plano já emitido: confira com o plano de agora e reemita). Cada cartão dos Parâmetros tem o seu botão de salvar: o que estiver digitado nos outros cartões continua na tela, marcado, até você salvar com o botão dele.`,
      `${b('Motivos de desvio')} (admin): a lista que a produção escolhe quando o consumido sai da tolerância.`,
      `Em ${b('Estrutura do Produto')}: cada componente tem ${b('destino')} (produção ou instalação), unidade e código; cada corte diz o ${b('material da barra')}; a Estrutura diz a que variante do Núcleo corresponde. O quadro ${b('Materiais das estruturas')} corrige destino e material em todas as Estruturas de uma vez — e ${b('renomeia')} um corte ou um componente em todas elas (a fórmula que cita o corte segue valendo); as ${b('sugestões de nomes parecidos')} mostram a mesma peça escrita de jeitos diferentes ("Base Duo" × "Base Sheer (Duo)") para ${b('juntar')} num nome só. O ${b('Juntar…')} marca só os nomes parecidos com o escolhido (confira — desmarque o que não for a mesma peça) e grava tudo de uma vez, num registro só; o ${b('Não são a mesma peça')} tira a sugestão (o par fica listado, com ${b('desfazer')}). Toda mudança mostra antes a ${b('prévia')} (que Estruturas mudam; ${b('ATENÇÃO')} quando a barra passa a ser a de outro corte de nome que não é parecido — o Confirmar só libera depois do ${b('Conferi')}; se outra pessoa mexer nas mesmas Estruturas, a prévia é refeita) e fica no ${b('histórico')}, com ${b('Desfazer')} (da mais nova para a mais antiga). O editor da Estrutura aberto antes de uma mudança em massa não grava por cima dela: feche e abra de novo. No Corte dos perfis e na Separação, cada perfil diz ${b('de que corte e de que Estruturas')} sai a barra.`,
      `Quem aponta o consumo precisa da permissão ${b('Planejado × consumido')} (Usuários).`
    )}`)}

  ${S('📊 Indicadores', 'Números da produção no período: concluídos, atraso médio, distribuição por tipo/status.')}

  ${S('⚙️ Administração (admin)', `${ul(
      `${b('Status de Produção')}: cadastre os status; o marcado como ${b('final')} é o que dá baixa na peça no fim da bipagem.`,
      `${b('Tipos de Produção')}: tipos de entrada (Produção nova, Retrabalho…), cor e padrão.`,
      `${b('Setores')}: cor, ordem, status associado, flag ${b('imprime ordem de corte')}, ${b('capacidade por dia')} (planejamento de carga) e vínculo usuário↔setor.`,
      `${b('Usuários')}: perfis e permissão por aba (nenhum/ver/editar) — inclui as abas Pedidos Comercial, Etiquetas e Expedição.`
    )}`)}

  ${S('📷 Fotos p/ E-commerce (app do celular)', `Mini-aplicativo em ${b('<a href="fotos/" style="color:var(--red)">…/pcp/fotos/</a>')} —
    abra no navegador do celular e use "Adicionar à tela inicial" pra instalar (mesmo login do PCP).
    ${ol(
      'Tire/escolha as fotos (são comprimidas no aparelho automaticamente).',
      'Preencha a spec: linha (Soft/Premium…), produto, acabamento, trilho plus, bandô, coleção, cores, medidas, comando e observações.',
      `${b('Salvar')} grava tudo; a aba ${b('Galeria')} lista as peças (editar, adicionar fotos, excluir) e o botão ${b('Baixar CSV')} exporta as specs com os links das fotos pro e-commerce.`
    )}`)}

  ${S('❓ Problemas comuns', `${ul(
      '“O Comercial recusou a chave de serviço” em Pedidos Comercial → problema de integração (avise o admin — conferir COMERCIAL_SERVICE_KEY), sua sessão continua válida.',
      'Voltou pra tela de login → sessão expirou (8h). Entre de novo.',
      'Esqueceu a senha → peça ao admin (reset é feito no servidor).',
      'Etiqueta não bipa → confira se a peça tem código (aba Etiquetas gera na primeira impressão) e se o setor está certo.'
    )}`)}
  `;
}
