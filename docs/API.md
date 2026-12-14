# API — Fábrica / PCP + Qualidade (todas as rotas)

Gerado a partir de `server/src/routes/*.js`, montados em `server/src/server.js` (16/11/2026).
Prefixo interno `/api` (pela rede, `https://192.168.0.207/fabrica/api`).

**Convenções**
- Autenticação por **sessão em cookie** (`fabrica.sid`) — todas as rotas abaixo exigem login
  (`requireAuth`, 401 "Não autenticado"), exceto `POST /api/auth/login`, `GET /healthz` e a
  seção de integração (que usa `X-API-Key`).
- **CSRF** = a rota exige o header `X-CSRF-Token` (token devolvido em `/auth/login` e
  `/auth/session`); 403 "Token CSRF inválido ou ausente".
- **Quem pode** = `admin` (role) ou a permissão por aba exigida de um `user`
  (`requirePerm(aba, 'ver'|'editar')`; admin sempre pode; 403 "Sem permissão para …").
  "autenticado" = qualquer usuário logado. Só as escritas são gateadas no servidor; o "ver"
  por aba é aplicado no frontend.
- **Erros**: JSON `{ "error": "mensagem em PT-BR" }` — este módulo **não usa códigos
  `snake_case`** (diferente dos irmãos); o que distingue é o status HTTP: 400 parâmetro
  obrigatório, 401 sem login/chave, 403 permissão/CSRF, 404 não encontrado, 409 conflito,
  410 rota aposentada, 422 validação, 429 login bloqueado, 502 vizinho inacessível/chave de
  serviço recusada, 503 integração não configurada, 500 erro interno (mensagem mascarada).
  Desde 09/12/2026 (2026.12.09a) o erro de negócio pode trazer também `codigo` (snake_case) e `dados` — hoje só nas rotas de
  Materiais das estruturas (`conflito_de_nome`, `cadastro_mudou`, `atencao_nao_confirmada`, `ja_desfeita`, `editado_depois`,
  `mudanca_posterior`, com `dados.conflitos` / `dados.avisos` / `dados.posteriores`) e no `PUT /pcp/estrutura` (`estrutura_mudou`);
  o painel lê em `erro.codigo` / `erro.dados` (`app.js api()`).
- IDs `BIGINT` chegam como **string** no JSON.

## `/healthz` (server.js)

| Método | Caminho | Quem pode | O que faz |
|---|---|---|---|
| GET | `/healthz` | público | `{ ok: true, versao: 'AAAA.MM.DD' }` — usado pelo Nginx/PM2/scripts de deploy. `versao` (29/11/2026, aditiva) é a versão do código que subiu: os scripts de deploy a conferem para provar que o processo no ar é o novo |

## `/api/auth` — `routes/auth.js`

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| POST | `/auth/login` | público | não | `{username, password}` → `{user, csrf_token}` + cookie | 401 inválido · 429 bloqueado (por usuário `MAX_LOGIN_ATTEMPTS` / por IP `MAX_LOGIN_ATTEMPTS_IP`, `LOCKOUT_SECONDS`) |
| GET | `/auth/session` | autenticado | não | Usuário atual + `csrf_token` | 401 |
| POST / DELETE | `/auth/logout` | autenticado | não | Encerra a sessão | — |

`user` = `{ id, username, full_name, role, permissoes, setores:[id] }`.

## `/api/pcp` — fila, pedido, bipagem, estrutura, status, tipos (`routes/pcp.js`)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/pcp/itens` | autenticado | não | Fila inteira (itens com `pecas[]`, status, tipo, `spec_nucleo`/`tem_spec`, prioridade; desde 27/11/2026 `grupo_pedido` — o ambiente do pedido em que a peça foi lançada — e `ambiente_origem` `'peca'`\|`'bloco'`\|null: de onde veio o `ambiente`) | — |
| POST | `/pcp/itens` | — | sim | **410** — entrada manual saiu do PCP (P0, 05/11/2026): cadastre no Comercial e libere na aba Pedidos Comercial | 410 |
| POST | `/pcp/itens/lote` | — | sim | **410** — importação Excel/CSV/PDF saiu do PCP | 410 |
| PUT | `/pcp/itens?id=N` | fila:editar | sim | Atualização parcial (datas, tipo, motivo, `especial`, `status_id`, `prioridade`, `qnt`, estrutura `produto_id`, `produto_sku`, coleção, cores, acionamento, ambiente). **30/11/2026:** item de pedido do Comercial não muda `data_cliente` aqui (409 — use o `POST /pcp/pedido/entrega`) | 400 sem id · 404 · 409 · 422 status/tipo inexistente | **27/11/2026:** quem muda o `ambiente` marca `ambiente_origem` (`'peca'`; `'bloco'` se o texto é o do próprio `grupo_pedido`) — é o cômodo que o plano de corte do tecido usa; sem mexer no ambiente a origem fica.
| DELETE | `/pcp/itens?id=N` | fila:editar | sim | Exclui o item (cascata nas peças) | 400 · 404 |
| GET | `/pcp/carga?inicio=&semanas=` | fila:ver | não | Planejamento de carga: dias por setor (capacidade × programado), previsão por peça/item, alertas | — |
| GET | `/pcp/carga/cfg` | autenticado | não | `{cfg, padrao}` do calendário (dias úteis, folga, semanas) | — |
| PUT | `/pcp/carga/cfg` | admin | sim | Grava o calendário em `pcp_config.carga_cfg` | 422 |
| POST | `/pcp/carga/previsoes` | fila:editar | sim | Grava a previsão calculada em `pcp_itens.prev_producao` (idempotente) | — |
| GET | `/pcp/necessidade?horizonte=nao_cortou\|abertos\|pedidos&ate=&pedidos=a,b[&formato=csv]` | fila:ver | não | Necessidade de materiais consolidada pelo Núcleo (tecido por coleção × cor × rolo, perfis, tubos, componentes) + saldo/falta do Compras | 502/503 via mensagem na resposta (não derruba) |
| POST | `/pcp/necessidade/requisitar` | fila:editar | sim | Abre solicitação de compra no Compras (idempotente por `origem_ref`); 201 criada · 200 já existia · 202 pendente (outbox) | 400 sem itens · 503 integração desligada |
| GET | `/pcp/necessidade/requisicoes?atualizar=1` | fila:ver | não | Requisições feitas (SC, situação, pendente de envio) | — |
| POST | `/pcp/pedido/baixa-materiais` `{pedido}` | fila:editar | sim | Baixa manual dos materiais das peças do pedido no Compras (idempotente por peça) | 400 · 404 · 503 |
| GET | `/pcp/pedido/baixa-materiais?pedido=` | fila:ver | não | Estado da baixa por peça | 400 |
| GET | `/pcp/pedido/materiais?pedido=\|pedidos=a,b` | autenticado | não | Lista de materiais do(s) pedido(s) pelo Núcleo (sem dinheiro), por item e consolidada. Desde 25/11/2026 a peça é pedida **como a venda cotou** (ver "Lista de materiais — o corpo que vai ao Núcleo"): `por_item[id]` ganhou `notas[]` (texto para a Ficha) e `so_tecido`; a resposta ganhou `itens_sem_cotacao[]` (ids de itens liberados antes de o Comercial informar como a peça foi cotada) e `reservas[]` (`{ref, pedido, motivo, nota}` — peças listadas pelos códigos gravados na venda). Chaves só acrescentadas Desde 26/11/2026: cada peça vai ao Núcleo com o `pedido` dela, um pedido nunca é partido em blocos (até 2.000 peças) e `data.plano_tecido[]` traz o **plano de corte do tecido** de cada pedido × tecido (Núcleo v14.98: `{pedido, colecao, cor, pecas, ambientes[{ambiente, largura_rolo, pecas}], larguras[], rolos[{largura_rolo, comprimento, shelves[{comprimento, pecas[{ref, largura, altura, rotacionado, ambiente}]}]}], fora_do_rolo[]}`; lista vazia com a regra desligada no Núcleo; ausente com Núcleo anterior) | 400 | **27/11/2026 (Núcleo v14.100):** a peça vai com `ambiente` = o grupo do pedido e `ambiente_peca` = o cômodo escrito nela; `data.plano_tecido[]` traz `ambientes[]` (cômodo → largura, com `origem`/`blocos`), `ambientes_parecidos[]`, e os rolos (`larguras[].bobinas`/`ponta_m`, `rolos[].bobinas[]`, `rolos[].shelves[].bobina`); `data.tecido[].bobinas` pelo encaixe.
| GET | `/pcp/pedido/producao?pedido=[&ao_vivo=1[&manter_tecido=1]]` | fila:ver ou consumo:ver | não | **Lote de produção** (27 e 29/11/2026): os documentos do pedido num JSON só (sem dinheiro). **12/12/2026:** `manter_tecido=1` (com `ao_vivo=1`) = REPLANEJAR SÓ OS PERFIS — o plano de agora com o tecido da última emissão inteiro (`emissao.manter_tecido: true`, `tecido_mantido {versao}`; 409 `tecido_nao_serve` — `dados {ok, itens, entram, saem, mudaram}` quando o pedido mudou, `dados.ordem_mudou: true` quando a ordem das partes ou a sequência do corte mudou depois da emissão (12/12, 2026.12.12b — **saiu em 14/12, T1b**: o só os perfis segue a sequência e a ordem das partes DA EMISSÃO, mantém o tecido como no papel e avisa o que não vale para o corte em andamento; `rodadas[].manter: true` = rodada que o papel do tecido numerava, a tela não a tira) — / `sem_plano_emitido`); **14/12/2026 (T1b)** `perfis[].barras[]` da barra JÁ CORTADA: fica com o nº do papel (as novas usam os números livres); `perfil_antes` (o material de lá, quando foi renomeado/juntado/separado por cor depois do corte — a barra vai para o material de agora e o corte não é planejado de novo) e `n_antes` (o nº do papel, quando dois materiais juntados tinham o mesmo nº); `perfis_casados {ligado, janela, puxadas, rodada_atual, tecido_cortado, grupos[], barras, barras_sem_casar, trocas_de_medida, trocas_sem_casar}` e `perfis[].barras[].tecido {chave, rotulo, rodada, rolo_n, rolo_codigo, largura_rolo, cortado?, sem_rolo?}` (as barras seguem os rolos do tecido). Pedido com plano EMITIDO: devolve o **retrato da última emissão** com o andamento de agora e `emissao{versao, quando, por, origem, motivo, ao_vivo: false, fila_mudou}` (`fila_mudou` = o pedido mudou depois da emissão); `ao_vivo=1` devolve o plano recalculado com `emissao.ao_vivo: true` + `emissao.diferencas{iguais, resumo, itens[]}` — ou, se o Núcleo não respondeu a lista de materiais / o plano por peça, `emissao.diferencas: null` + `emissao.nao_comparavel` (texto): não se compara plano pela metade. Pedido sem emissão: o cálculo de agora e `emissao: null`. Chaves: `por_partes{ativo, automatico, forcado}`, `resumo`, `fontes{plano, lista, estruturas}`, `sequencia` (`partes`\|`pedido`), `sequencia_escolha{do_pedido, da_fabrica}`, `pecas[]` (etiqueta, item, parte, cômodo, `estrutura{id, nome, origem}`, `fonte_cortes`, `cortes[]` de perfil em cm com `regra` e `conf`, `tecido{corte_largura_cm, corte_altura_cm, largura_como, altura_como, conf, rolo_n, faixa_n, rodada}`, `detalhes[]`, `rodada_do_corte`), `tecido[]` (coleção × cor → larguras → rolos → faixas → peças; rolo e faixa com `rodada`), `tecido_fora_do_plano[]`, `perfis[]` (perfil → barras → cortes; barra com `rodada`; `regras[]`, `barra_origem`), `rodadas[]` (`{n, parte, tecido[], perfis[], fora_do_plano, libera[]}`), `partes[]` (cômodos, `rodada`, `cortada_na_rodada`, `corte`, `separacao{producao, instalacao}`, `kits[]`, `andamento{setores, cortadas, corte{setores, pelo}, pode_montar, embaladas, guardadas, pronta, na_expedicao}`), `separacao{producao[], instalacao[]}`, `kits[]`, `conferencia{fonte, pecas, com_estrutura, conferidas, linhas{comparadas, iguais, diferentes, so_estrutura, so_nucleo}, divergentes (PEÇAS distintas com divergência grave), divergencias[{tipo: medida\|quantidade\|corte_so_nucleo\|so_estrutura\|so_nucleo\|texto, …}] (as três primeiras são graves; corte_so_nucleo = corte com medida que só o Núcleo descreve — não está no plano de barras), sem_estrutura[], estrutura_do_item_difere[]}`, `compra{…}`, `avisos[{texto, docs}]`, `impressoes`, `etiquetas {vezes, parciais, ultima, por, setores[{setor_id, setor, tipo, nome, versao, em_dia, pecas_impressas, pecas_total, completas}], desatualizadas}` (desde 08/12/2026 conta as impressões inteiras e as de só uma parte: em cada setor, quantas peças do pedido já têm etiqueta e se a ordem em que cada uma saiu ainda é a do plano) | 400 · 404 |
| — | (30/11/2026, 3ª entrega) | — | — | **Esquadro da largura do rolo** (Núcleo v14.105): o lote (`GET /pcp/pedido/producao`) traz em `folgas` `esquadro_largura_lisa_cm` / `esquadro_largura_sheer_cm` (`null` = o Núcleo no ar ainda não tem a margem); em cada largura do tecido `esquadro_largura_cm` e `largura_util_m` (só com a margem); em cada faixa `sem_esquadro_largura: true` (a peça mais larga que a largura útil). `GET /pcp/producao/cfg` → `folgas_nucleo` com as duas chaves. `GET /pcp/pedido/materiais` repassa do Núcleo, no `data.plano_tecido[]`, `rolos[].esquadro_largura` / `largura_util` (m) e `shelves[].sem_esquadro_largura` / `corte` / `esquadro` / `casar_faixas` (a Ficha de Produção mostra). `faixa_esquadro_cm` / `esquadro_cm` é o **corte entre mantas** (o nome da chave ficou) | — |
| — | (30/11/2026, 2ª entrega) | — | — | `GET /pcp/pedido/producao`: `setores_do_pedido[]` (ids) e `setores[].no_pedido` — os setores por onde as peças do pedido passam (as colunas do andamento); `partes[].andamento.corte` ganhou `o_que[] {setor, corta}` e `sem_roteiro` (peças sem roteiro cadastrado). **Peça cortada** = o que ela tem para cortar (tecido/perfis, do plano) com a etapa concluída: com roteiro, todos os setores de corte do roteiro que cortam aquilo; sem roteiro, um setor para cada coisa | — |
| — | (lote) `serra_dos_perfis` e `perfis[].trocas_de_medida` no `GET /pcp/pedido/producao`; parâmetros `perfis_serra` / `perfis_serra_limite_pct` no `PUT /pcp/producao/cfg` | — | — | **Ordem para a serra (11/12/2026):** `serra_dos_perfis {ligada, modo: medida\|reordenar\|sem_ganho, limite_pct, barras, barras_sem, barras_pela_medida, trocas, trocas_sem}`; `perfis_serra` boolean (422 se não for), `perfis_serra_limite_pct` 0–100 (422 fora) | 422 |
| GET · PUT | `/pcp/pedido/producao/cortado` — PUT `{pedido, pecas?: [ids], rodadas?: [n], liberar_pecas?: [ids], liberar_rodadas?: [n]}` | fila:ver · fila:editar | PUT | **Já cortado (11/12/2026):** as marcas do que já foi cortado (corpo vazio = apaga as marcas não emitidas). Valem na próxima emissão: as barras e faixas dessas peças/rodadas ficam como foram cortadas e o plano refaz só o resto. Devolve `{marcas, versao}` (GET) · `{pedido, versao_em_vigor, marcas}` (PUT). O `GET /pcp/pedido/producao` traz `cortado` e `travado {pecas, tecido_pecas, barras, faixas, marcas_em}` | 400 · 409 sem plano emitido · 422 peça de outro pedido / não é lista |
| GET · PUT | `/pcp/pedido/producao/corte-feito` — PUT `{pedido, versao, marcar: {tecido: {rodadas, pecas, rolos}, perfis: {rodadas, pecas, barras}}, desmarcar: {…}, simular?}` (14/12/2026, T1a da 12c: a VERSÃO do plano que a tela mostrou e só as MUDANÇAS, somadas às marcas gravadas, sob a trava da emissão; desmarcar o que está travado no plano em vigor = liberar "marcou errado" — também depois de marcado de novo (ajuste T1-R03) —, menos a faixa/barra com peça bipada no corte ou que JÁ SEGUIU ADIANTE (etapa noutro setor ou embalada: fica travada e a baixa das peças dela fica, com `recusas` dizendo por quê — ajuste T1-R02); rodada desmarcada com rolo/barra travado = 422 `rodada_travada` (nada gravado; desmarque os rolos/barras ou as peças) ou, se a rodada estava marcada nesta versão, a marca sai e `avisos` diz que o travado de antes fica; `rolos` = a chave do rolo do plano — o código do estoque ou, rolo a comprar, `"<COLEÇÃO>·<COR>|<largura>|<nº>"`; a chave antiga `"<largura>|<nº>"` vale só se não for ambígua) | fila:ver · **fila:editar** (14/12: a bipagem sozinha não grava) | PUT | **Baixa do corte (11/12/2026, 2ª entrega; 14/12):** registra a etapa (início e fim, `*_manual`) no setor de corte de cada peça pelo roteiro (sem a dependência) e desfaz a baixa à mão que deixou de valer (409 sem plano emitido; 422 peça de outro pedido/corpo/rolo ou barra fora do plano; **409 `versao_mudou`** `dados {versao_da_tela, versao_em_vigor, motivo, mudou[]}` — nada gravado; **409 `tela_desatualizada`** para o corpo antigo, o estado inteiro sem versão). Resposta `{registradas, desfeitas, por_setor[], recusas[], primeiras[], fica?: {compras_pecas[], comercial_em_producao, texto[], status_voltou?}, avisos?, situacao}` (`fica` = o que o desfazer NÃO desfaz: a saída de materiais no Compras e o pedido no Comercial). O `GET /pcp/pedido/producao` devolve `corte_feito {versao, marcas (com `liberar`), setores, rodadas[], total, rolos[] (`travado`, `liberado`), perfis[] (`travadas_n`, `liberadas`), pendentes, avisos?}` |
| POST | `/pcp/pedido/producao/emitir` `{pedido, motivo?, forcar_corte_iniciado?, manter_tecido?}` (12/12: `manter_tecido: true` = só os perfis refeitos, o tecido da emissão em vigor fica; 409 `tecido_nao_serve` quando entrou/saiu peça ou mudou medida, coleção ou cor — 14/12: a ordem das partes, a sequência ou a parte de uma peça mudadas não recusam mais, ver o GET) | fila:editar | sim | **Emite o plano**: fotografa o plano de agora como a próxima versão (`pcp_producao_emissoes`). Igual ao emitido = não cria versão (`{emitido:false, igual:true}`); diferente exige `motivo` (422). Uma emissão por vez por pedido (advisory lock). **Trava do corte começado (07/12/2026):** com o corte do tecido começado (peça do plano de rolos do plano emitido bipada fora do corte de perfis, ou rolo do estoque do plano emitido sem a reserva do pedido), a reemissão que mudaria o plano DOS ROLOS é recusada — **409** `{error, codigo: 'corte_iniciado', dados: {pecas_bipadas, setores[], rolos_sem_reserva[], tecido[]}}`; `forcar_corte_iniciado: true` só para o **administrador** (403 aos demais; o motivo da versão registra). Devolve `{emitido, versao, diferencas?, emissoes[]}`. 14/12/2026 (T1a): a reserva é só o que FALTA cortar (o já cortado que a sobra/baixa tirou do rolo não é reservado de novo; o rolo assim não conta como "sem reserva" na trava); **409 `baixa_mudou`** quando a baixa do corte foi gravada durante o cálculo (nada emitido); **409 `rolo_sem_metros`** `dados {rolos[], outros_pedidos}` quando o plano conta com mais tecido do que o rolo tem (a mensagem diz se é só deste pedido). 14/12/2026 (T1b): `apontamentos_movidos` também pelo perfil que sumiu do plano (o material de agora da maioria dos cortes dele) e pelos renomes DESFEITOS depois da emissão anterior; juntados, o planejado também soma | 400 · 403 · 404 · 409 · 422 · 503 Núcleo sem a lista de materiais (não se emite plano pela metade) |
| GET | `/pcp/pedido/producao/emissoes?pedido=` | fila:ver | não | As versões emitidas do pedido (`{versao, quando, por, origem: emissao\|impressao\|apontamento\|implantacao, motivo, resumo}`) | 400 |
| GET | `/pcp/pedido/producao/consumo?pedido=` | fila:ver ou consumo:ver | não | **Planejado × consumido** do pedido: `{pedido, emitido, emissao, parametros (tolerâncias, sobra mínima, exigir_motivo), motivos[], etapas[{etapa: tecido\|perfis\|producao\|instalacao, nome, unidades, linhas[{chave, grupo, descricao, unidade, planejado, consumido, sobra, motivo_id, obs, situacao: pendente\|ok\|acima\|abaixo, desvio, desvio_pct, tolerancia_pct, exige_motivo, de_outra_versao?{versao, planejado, consumido, sobra, por, quando}}], totais}], totais{linhas, apontadas, pendentes, fora_da_tolerancia, sem_motivo}, orfaos[]}` (`orfaos` = lançamentos de linha que saiu do plano numa reemissão; `de_outra_versao` = lançado numa versão anterior e a linha MUDOU na reemissão: volta a pendente e mostra o lançamento antigo). Linhas: por ROLO de tecido (m), por PERFIL (barras), por componente de produção e por material de instalação de cada parte | 400 · 404 |
| PUT | `/pcp/pedido/producao/consumo` `{pedido, lancamentos:[{etapa, chave, consumido, sobra?, motivo_id?, obs?}]}` | consumo:editar ou fila:editar | sim | Aponta o consumido (um lançamento por linha do plano; lançar de novo corrige). Número: `12,5`, `12.5` ou `1.234,5`; `1.250` é ambíguo e recusado; barras inteiras; fora da tolerância (decidida pela QUANTIDADE: desvio > planejado × tolerância) exige `motivo_id` (422 com a linha no texto). Pedido ainda sem plano: a versão 1 é emitida no 1º apontamento | 400 · 404 · 422 |
| DELETE | `/pcp/pedido/producao/consumo` `{pedido, etapa, chave}` | consumo:editar ou fila:editar | sim | Desfaz um apontamento | 400 · 404 |
| GET | `/pcp/pedido/producao/custo?pedido=[&renovar=1]` | **admin** | não | **Custo real da matéria-prima** (08/12/2026): `{pedido, emitido, emissao, etapas[{etapa, nome, linhas[{etapa, chave, descricao, unidade, planejado, usado, usado_origem: apontado\|plano\|outra_versao, un_custo, qtd_planejada, qtd_real, perda, perda_planejada, perda_origem, perda_explica, sobra_volta, sku, sku_origem: informado\|estrutura\|mapa, material_nucleo, custo_unit, custo_unit_origem: nucleo\|informado, custo_planejado, custo_real, custo_perda, diferenca, aviso}], totais}], totais{custo_planejado, custo_real, custo_perda, diferenca, diferenca_pct, linhas, com_custo, sem_custo, pelo_plano}, sem_custo[], parametros, fontes{relatorio, catalogo, tecidos_com_preco}, precos_em, registros[], materiais_nucleo[{sku, nome, un, custo_unit, no_pedido}]}` — preços do Núcleo (`/relatorio-orcamento` do pedido e `/catalogo/avulsos`); os ajustes do último registro valem | 400 · 403 · 404 |
| POST | `/pcp/pedido/producao/custo` `{pedido, ajustes:[{etapa, chave, perda?, sobra_volta?, custo_unit?, sku?}], registrar?, obs?}` | **admin** | sim | Recalcula com os ajustes da tela; com `registrar: true` grava o retrato em `pcp_custo_real` (só com o plano emitido — 409) e o de-para material → código do Núcleo (`pcp_config.custo_materiais`) | 400 · 403 · 409 · 422 |
| GET | `/pcp/producao/custo/:id` | **admin** | não | Um registro de custo gravado (o retrato) | 403 · 404 |
| GET | `/pcp/producao/consumo/relatorio?de=&ate=[&formato=csv]` | fila:ver ou consumo:ver | não | Relatório do período: por etapa, por motivo, por pedido e os lançamentos; CSV com `;` e vírgula decimal | — |
| GET | `/pcp/producao/motivos[?todos=1]` | autenticado | não | Motivos de desvio (cadastro) | — |
| POST · PUT | `/pcp/producao/motivos` `{nome}` · `?id=` `{nome?, ordem?, ativo?}` | admin | sim | Cria / altera / desativa um motivo | 400 · 404 · 409 · 422 |
| GET | `/pcp/producao/cfg` | autenticado | não | Parâmetros da produção: `{cfg, padrao}` — `fonte_cortes` (`estrutura`\|`nucleo`), `tolerancia_cm`, `sequencia_de_corte` (`partes`\|`pedido`), `serra_mm`, `barras_por_cor`, `barras_sem_cor_palavras[]`, `setores_de_corte[]`, `instalacao_palavras[]`, `consumo{tolerancia_pct{tecido, perfil, componente}, sobra_minima{tecido_m, perfil_cm}, exigir_motivo}` | — |
| — | (29/11, 2ª parte) | — | — | `GET /pcp/producao/cfg` devolve também **`folgas_nucleo`** — as margens de produção em vigor no Núcleo v14.104 (`barra_ponta_cm`, `serra_mm`, `rolo_ponta_cm`, `faixa_esquadro_cm`, `sheer_faixas_cm`, `altura_por_tubo_cm{}`, `largura_lisa_cm`, `largura_sheer_cm`, `barra_padrao_m`, `rolo_padrao_m`; `null` = Núcleo fora ou anterior) — e `cfg.consumo.nivel` (`pedido` = resumido \| `detalhado`; o PUT recusa outro valor com 422). O **lote** (`GET /pcp/pedido/producao`) ganhou: `folgas {fonte: nucleo\|pcp, barra_ponta_cm, serra_mm, rolo_ponta_cm, faixa_esquadro_cm, sheer_faixas_cm, altura_por_tubo_cm, largura_*_cm, sobra_minima_perfil_cm}`, `consumo_nivel`; em `perfis[]` `barra_util_m`, `sobra_guardar_m` e `barras[].retalho`; em cada faixa do tecido `corte_m`, `esquadro_cm`, `faixas_cm` (só com margem; `comprimento_m` é o que se PUXA) e na largura `metros_uteis`. O **quadro do consumo** no nível `pedido` tem as chaves `tecido\|<coleção>\|<cor>\|<largura>\|pedido`, `producao\|pedido\|<componente>\|<un>` e `instalacao\|pedido\|…` | — |
| PUT | `/pcp/producao/cfg` (as mesmas chaves; só o que vier muda) | admin | sim | Grava em `pcp_config.producao_cfg`. Número fora da faixa = **422 dizendo o campo e a faixa** (não vira o padrão em silêncio) | 422 |
| — | (30/11/2026) | — | — | **Etiquetas na sequência do plano**: `cfg.etiquetas {sequencia: plano\|pedido, setores: {setorId: tecido\|perfis\|montagem\|pedido}}` (setor fora da lista = automático); o `GET` devolve também `sequencias[] {tipo, nome, como}` e `etiquetas_setores[] {id, nome, automatico, escolhido, tipo, origem}`; no `PUT`, `etiquetas.setores` SUBSTITUI a lista gravada (vazio/`null` num setor = automático) e valor inválido = 422. `GET /pcp/pedido/producao` devolve **`etiquetas`** `{vezes, ultima, por, setores[{setor_id, setor, tipo, nome, versao, quando, por, em_dia}], desatualizadas}` — em que sequência as etiquetas de cada setor foram impressas e se essa ordem ainda é a do plano mostrado. | 422 |
| — | (30/11/2026, 2ª entrega) | — | — | **Setores de corte e roteiros**: o `GET /pcp/producao/cfg` devolve também `corte {pelo: parametro\|cadastro\|nome, setores[] {id, nome, corta: tecido\|perfis\|tudo}}` (os setores de corte em vigor e o que cada um corta, pelo nome), `setores_o_que[] {id, nome, corta}` e `roteiros {estruturas, com_roteiro, linhas[] {linha, nomes[], setores[], faltam[]}}` (quantas Estruturas têm roteiro; o caminho das linhas sem Estrutura e os nomes que não batem com setor ativo) | — |
| — | (09/12/2026, 4ª entrega) | — | — | **A mesma sequência de peças em todos os perfis**: `cfg.perfis_mesma_sequencia` (boolean; padrão `true`; o PUT recusa o que não é boolean com 422) e `cfg.perfil_guia` (texto até 120; vazio = automático: o perfil que custa menos barras a mais — cada um é simulado como guia; o boot grava UMA vez «Bandô Vision» onde a chave não existe, marca `pcp_config.migracao_perfil_guia_bando`); o `GET /pcp/producao/cfg` devolve também `materiais_de_barra[] {material, estruturas}` (os materiais de barra das Estruturas ativas, para escolher a guia). O **lote** (`GET /pcp/pedido/producao`) ganhou `sequencia_dos_perfis {ligada, guia, origem: automatico\|parametro, perfis_que_seguem, barras_a_mais}` e, em `perfis[]`, `guia_da_sequencia: true` (o perfil que dá a ordem — sai primeiro na lista) ou `segue_sequencia` (o nome da guia) + `barras_no_melhor_encaixe` (as barras que o perfil levaria no melhor encaixe, cada um na sua ordem — é o número comparado com a lista do Núcleo). As barras dos perfis que seguem têm a `rodada` da guia (a peça sai na mesma rodada em que sai na guia) | — |
| — | (14/12/2026, 2026.12.14a) | — | — | **A ordem das peças nos perfis casados**: `cfg.perfis_casados_ordem` = `'rolo'` (padrão — o de antes: dentro do rolo o melhor encaixe do perfil de cima e a sobra completada com peças de até `perfis_casados_janela` rolos à frente) \| `'tecido'` (a ordem EXATA do documento Corte do tecido em TODOS os perfis — o tecido já cortado com perfis por cortar primeiro, depois rolo → faixa → peça —, sem adiantar peça de outro rolo; a janela não vale). O `PUT` recusa outro valor com 422; chave ausente no corpo não mexe. O lote (`GET /pcp/pedido/producao`) diz `perfis_casados.ordem: 'tecido'` (chave aditiva, só nesse modo; `puxadas` 0). **Imprimir só o que falta** (Corte do tecido e Corte dos perfis) é filtro da página: a resposta não muda | 422 |
| — | (12/12/2026, a "2026.12.12c" — vai na 2026.12.14a) | — | — | **Sobra mínima e perda tolerável POR PERFIL** (decisão do cliente: o teto da perda do perfil — a ponta, a serra e os retalhos, em % das barras dele; acima do teto o perfil sai no encaixe de menor perda): `cfg.perfis_limites` = `{<chave do material da barra>: {nome, sobra_minima_cm (0–600; null = a geral), perda_max_pct (0–100, até 2 casas decimais — impresso como foi digitado; null = sem teto)}}`. O `PUT` aceita `{perfis_limites: {chave: {nome?, sobra_minima_cm, perda_max_pct} \| null}}` e muda só os perfis enviados (`null`, ou os dois campos vazios, tira o perfil; sem a chave no corpo, os limites gravados ficam); fora da faixa, ou teto com 3 casas ou mais = 422 `{codigo: 'parametro_invalido', dados: {campo: 'perfis_limites.<chave>.sobra_minima_cm' \| '….perda_max_pct'}}`. O `GET` devolve também `perfis_limites[] {chave, material, origem: estrutura\|plano\|parametro, estruturas, barra_m, barras_m[], limite, ultimo_plano {pedido, versao, quando, barras, perda_pct, perda_m, menor_perda?}}` (os materiais de barra das Estruturas ativas, os dos planos emitidos recentes e os que já têm limite). O **lote** (`GET /pcp/pedido/producao`) ganhou, só no perfil com limite, `perfis[].limites {sobra_minima_cm, sobra_minima_origem: perfil\|geral, teto, perda, perda_m, barras_a_cortar, arrumacao: casado\|serra\|sequencia\|melhor_encaixe\|menor_perda, arrumacao_especial?, perda_especial?, guia_refeita?, deixou?: ordem_dos_rolos\|sequencia\|ordem_de_medida\|ordem_para_a_serra, acima_do_teto, motivo}`, `sequencia_dos_perfis.fora_pela_perda[]`, `serra_dos_perfis.{fora_pela_perda[], na_ordem, barras_sem_com_teto, trocas_sem_com_teto}` (revisão de 14/12: os perfis que saíram da ordem para a serra pela perda, quantos ficaram nela e a comparação com o plano do mesmo teto) e `retalho_dos_perfis.por_perfil[] {perfil, sobra_minima_cm}`; a linha planejada do perfil leva `detalhe.sobra_minima_cm`, `sobra_guardar_m`, `teto_perda_pct`; o custo real, `parametros.sobra_minima_por_perfil[]`. Sem limite nenhum cadastrado, as respostas são as de antes | 422 |
| PUT | `/pcp/producao/roteiro-linhas` `{linhas: {cortina\|fixa\|celular\|vertical\|toldo: [setores] \| 'a, b, c'}}` | admin | sim | O caminho na fábrica das linhas SEM Estrutura do Produto (o roteiro que a bipagem, a carga e o andamento do lote usam para essas peças): os setores na ordem; só setor ativo (grava o nome do cadastro); lista vazia = a peça aceita qualquer setor; só as linhas enviadas mudam. Devolve `{ok, linhas[]}` | 422 (setor que não existe, repetido, linha inválida) |
| POST | `/pcp/pedido/producao/impressao` `{pedido, doc: partes\|separacao\|tecido\|perfis\|montagem\|entrega\|consumo\|compra, parte?}` | fila:ver ou consumo:ver | sim | Registra a impressão de UM documento (log `pcp_ordem_corte_log`, `modo = 'prod-<doc>'`; nos documentos por parte, `detalhe` = a parte). **A 1ª impressão emite o plano** (versão 1, origem `impressao`) — devolve `{reimpressao, impressoes, emitiu?, versao?}` | 400 · 404 · 422 documento inválido · 503 |
| PUT | `/pcp/pedido/producao/por-partes` `{pedido, por_partes: true\|false\|null}` | fila:editar | sim | O PCP define se o pedido é produzido e instalado por partes (`null` = automático: dois grupos ou mais e o cômodo escrito na maioria das peças). Grava `pcp_pedido_info.por_partes`; auditado | 400 · 404 · 422 |
| PUT | `/pcp/pedido/producao/ordem-partes` `{pedido, ordem_partes: [nomes]\|null}` | fila:editar | sim | A ordem de prioridade (de entrega) das partes — o corte segue por rodadas nessa ordem (`null` = a natural dos nomes). Grava `pcp_pedido_info.ordem_partes` | 400 · 404 · 422 |
| PUT | `/pcp/pedido/producao/estrutura-da-venda` `{pedido, de, para, itens: [ids]}` | fila:editar | sim | **09/12/2026 —** os itens do pedido que ainda estão com a Estrutura `de` passam à Estrutura `para` (a que a venda pede, mostrada na Visão geral do lote em `conferencia.estrutura_do_item_difere[].venda_estrutura`); devolve `{trocados, ignorados[], estrutura}` (ignorado = o item já não estava com a de antes); auditado `pedido.estrutura_da_venda` | 403 sem CSRF · 422 (dados, de = para, lista vazia/> 2.000, Estrutura inexistente ou desativada) |
| PUT | `/pcp/pedido/producao/sequencia` `{pedido, sequencia: 'partes'\|'pedido'\|null}` | fila:editar | sim | A sequência do corte DESTE pedido (`null` = o padrão da fábrica). Grava `pcp_pedido_info.sequencia_corte` | 400 · 404 · 422 |
| GET | `/pcp/estrutura/variantes-nucleo` | autenticado | não | As variantes do plano de corte do Núcleo (para ligar a Estrutura) | — |
| GET | `/pcp/estrutura/materiais` | estrutura:ver | não | Revisão em massa: `{componentes[{nome, destino, do_cadastro, misto, un, un_varios?, sku, sku_varios?, estruturas, onde[]}], perfis[{corte, perfil, perfil_varios?, misto, barras[], estruturas, onde[]}], palavras[], sugestoes{perfis[], componentes[]}}` — quando as Estruturas diferem o campo vem vazio e a lista em `*_varios` (nunca o texto juntado). **09/12/2026:** `sugestoes` = grupos de NOMES PARECIDOS `[{nomes[{nome, estruturas, onde[], perfil?, perfil_varios?}], pares[[i, j]], marcados[[…]]}]` (a mesma peça escrita de jeitos diferentes; nunca dois nomes que estão juntos numa mesma Estrutura nem opostos — c/ × s/, esquerdo × direito…; sem os pares marcados como distintos; `marcados[f]` = os índices que se juntam ao nome `f`: parecidos com ele E entre si); `distintos[{tipo, a, b}]` = os pares "não são a mesma peça"; `perfis[].sai_de_outra` = o corte sai das barras de outro material | — |
| POST | `/pcp/estrutura/materiais/previa` (o mesmo corpo do PUT) | estrutura:editar | sim | **09/12/2026 — a PRÉVIA**, sem gravar: `{mudancas, texto, passos[{texto, estruturas, conflitos}], estruturas[{id, nome, campo, antes, depois}], conflitos[{id, nome, motivo, passo}], avisos[] (ATENÇÃO: a barra passa a ser a de outro corte de nome não parecido, unidade/destino diferentes ao juntar…), info[], planos[], hash}` — num CONJUNTO cada passo vê o anterior (o conflito do 2º nome aparece aqui); `planos` = planos já EMITIDOS que usam o nome antigo (não mudam sozinhos); `hash` vai no PUT | 422 |
| PUT | `/pcp/estrutura/materiais` `{tipo: 'componente', nome, destino?, un?, sku?, novo_nome?}` (chave AUSENTE = não mexe; `un`/`sku` vazios apagam) ou `{tipo: 'perfil', nome, perfil?, novo_nome?}` — ou, desde 09/12, `{mudancas: [1–30 desses], hash?, confirmar_atencao?}` | estrutura:editar | sim | Aplica em TODAS as Estruturas ativas que têm aquele componente / corte; `perfil` `''` volta ao nome do corte. **09/12/2026:** `novo_nome` RENOMEIA (o corte guarda a key antiga: a fórmula que o cita segue valendo; quem saía das barras do nome antigo vai junto para o novo); o CONJUNTO é gravado tudo ou nada, num registro só do histórico (`pcp_estrutura_mudancas`, desfeito junto); o servidor refaz a prévia sobre o cadastro travado — `hash` diferente do da prévia = 409, ATENÇÃO sem `confirmar_atencao` = 422; o de-para do custo real acompanha só o RENOMEAR; devolve `{ok, estruturas_alteradas, mudanca_id, de_para_novo[], …materiais}` (nada mudou = `mudanca_id: null`) | 409 `conflito_de_nome` (`dados.conflitos` — nada é gravado) · 409 `cadastro_mudou` (as Estruturas mudaram depois da prévia) · 422 `atencao_nao_confirmada` (`dados.avisos`) · 422 |
| PUT | `/pcp/estrutura/materiais/distintos` `{tipo: 'perfil'\|'componente', nomes: [2–30]}` ou `{tipo, remover: [[a, b], …]}` | estrutura:editar | sim | **09/12/2026 —** "Não são a mesma peça": os pares saem das sugestões (`pcp_config.materiais_distintos`); `remover` desfaz pares (voltam a poder ser sugeridos); devolve os materiais | 422 |
| GET | `/pcp/estrutura/materiais/historico` | estrutura:ver | não | **09/12/2026 —** as 40 últimas mudanças em massa: `[{id, tipo, nome, resumo, por, quando, estruturas, onde[], desfeita{quando, por}?}]` | — |
| POST | `/pcp/estrutura/materiais/historico/:id/desfazer` `{forcar?}` | estrutura:editar | sim | **09/12/2026 —** volta as Estruturas ao "antes" da mudança (só as que ainda estão como ela deixou; `forcar: true` volta também as editadas depois — o que foi editado depois se perde; a Estrutura desativada também volta; o de-para do custo real copiado sai); desfaz-se da mais nova para a mais antiga nas mesmas Estruturas; devolve `{estruturas_restauradas, estruturas_que_nao_existem[], …materiais}` | 404 · 409 `ja_desfeita` · 409 `editado_depois` (`dados.conflitos`) · 409 `mudanca_posterior` (`dados.posteriores`: desfaça antes a mais nova — não há como forçar) |
| GET | `/pcp/pedido?pedido=NNN` | autenticado | não | Itens/peças do pedido + `info` (cliente, vendedor, prazo, desenhos; desde 30/11/2026 `data_entrega` — a data que o pedido tinha no Comercial) + **`entrega_pelo_comercial`** (true = pedido do Comercial: a data muda só pelo "Alterar data de entrega") | 400 · 404 |
| PUT | `/pcp/pedido?pedido=NNN` | pedido:editar | sim | Edição em massa de todos os itens + `acao: 'concluir'\|'reabrir'` (todas as peças), `status_id`, `prioridade`. **30/11/2026:** em pedido do Comercial, `data_cliente` diferente da atual (ou apagada) → 409 (a data muda só pelo `POST /pcp/pedido/entrega`); mandar a mesma data passa | 400 · 404 · 409 · 422 |
| POST | `/pcp/pedido/entrega` `{pedido, data: 'AAAA-MM-DD', motivo, data_atual?}` | pedido:editar | sim | **30/11/2026 — ALTERA A DATA DE ENTREGA com justificativa** (≥ 5 caracteres; hoje ou depois). `data_atual` = a data que a tela mostrou (01/12: se a daqui já é outra → 409 sem chamar o Comercial). Pedido do Comercial: grava no Comercial PRIMEIRO (`PATCH /pedidos/:id/entrega` com `{dataEntrega, motivo, usuario, dataAtual}` — `dataAtual` = a data que a Fábrica conhece, quando veio do Comercial) e só então em `data_cliente` de TODOS os itens e em `pcp_pedido_info.data_entrega`; pedido manual/legado: só aqui. Auditado (`pedido.entrega`). Devolve `{ok, pedido, data, anterior, inalterado, pelo_comercial, comercial{entregaPrometida, por}}` (`inalterado` = o Comercial já tinha a data; os itens ficam com ela) | 400 sem pedido · 404 pedido fora da fila · 409 a data mudou (aqui, ou no Comercial — `pedido_mudou`: a Fábrica relê o pedido lá, grava a data de lá nos itens que acompanham e responde com ela) · 422 data/justificativa · 503 integração não configurada · do Comercial, repassados com a mensagem dele: 400 (data inválida), 409 `pedido_encerrado` (entregue/cancelado), 404 (Comercial anterior à v2.146.0 ou pedido fora dele); 401/403 do Comercial viram 502 (chave de serviço) |
| DELETE | `/pcp/pedido?pedido=NNN` | pedido:editar | sim | Exclui o pedido inteiro (+ `pcp_pedido_info`, pendências do ciclo e saídas pendentes do Compras) | 400 · 404 |
| POST | `/pcp/bip` `{codigo, setor_id, evento}` | bipagem:editar | sim | Bipagem por setor: `acao` = `inicio` \| `fim` \| `baixa` \| `jafoi` \| `desconhecido`. 1ª bipagem baixa materiais no Compras e avança o pedido federado | 409 dependência do roteiro · 422 setor fora do roteiro / fim sem início / código vazio · 404 setor |
| POST | `/pcp/bip/vincular` `{codigo, pedido}` | autenticado | sim | Vincula etiqueta à próxima peça livre do pedido e registra a chegada | 409 etiqueta já usada / sem peça livre · 404 pedido · 422 |
| PUT | `/pcp/pecas?id=N` | fila:editar | sim | Por peça: `{cod_barras:null}` desvincula; `{conclusao}` baixa/reabre; `largura`, `altura`, `medidas` (cm) | 400 · 404 · 409 etiqueta duplicada · 422 |
| GET | `/pcp/estrutura` | autenticado | não | Estruturas ativas (cortes com setor, componentes, roteiro, `produto_sku`; **09/12/2026:** `versao` = o `updated_at` lido) | — |
| POST | `/pcp/estrutura` | estrutura:editar | sim | Cria estrutura | 422 |
| PUT | `/pcp/estrutura?id=N` | estrutura:editar | sim | Atualização parcial (preserva `key` dos cortes). **09/12/2026:** com `versao` (a do GET) a Estrutura alterada depois que o editor abriu NÃO é gravada; dois cortes com a mesma chave = 422 | 404 · 409 `estrutura_mudou` · 422 |
| DELETE | `/pcp/estrutura?id=N` | estrutura:editar | sim | Desativa (lógico) | 404 |
| GET | `/pcp/status` | autenticado | não | Status de produção ativos (`final` marca o que dá baixa) | — |
| POST / PUT / DELETE | `/pcp/status[?id=N]` | admin | sim | Mantém status (nome, cor, ordem, `final`) | 404 · 409 em uso · 422 |
| GET | `/pcp/tipos` | autenticado | não | Tipos de entrada de pedido (cor, ordem, padrão) | — |
| POST / PUT / DELETE | `/pcp/tipos[?id=N]` | tipos:editar | sim | Mantém tipos (renomear reflete nos itens; o padrão é o pré-selecionado) | 404 · 409 · 422 |

## `/api/pcp` — setores e usuários (`routes/admin.js`)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/pcp/setores` | autenticado | não | Setores (status associado, `ordem_corte`, `capacidade_dia`) | — |
| POST / PUT / DELETE | `/pcp/setores[?id=N]` | admin | sim | Mantém setores (`capacidade_dia`: `''`/`null` limpa, ausente preserva, texto = 422) | 404 · 409 · 422 |
| GET | `/pcp/usuarios` | admin | não | Usuários com `permissoes` e `setores` | — |
| POST | `/pcp/usuarios` | admin | sim | Cria `{username, password, full_name, role, permissoes, setores}` | 409 · 422 |
| PUT | `/pcp/usuarios?id=N` | admin | sim | Atualiza (inclui `password`, `active`) | 404 · 422 |
| DELETE | `/pcp/usuarios?id=N` | admin | sim | Exclui (não o último admin, nem a si) | 404 · 409 |

Abas válidas em `permissoes`: `painel, fila, alertas, carga, necessidade, busca, pedido,
indicadores, bipagem, estrutura, tipos, comercial, etiquetas, expedicao` (`ABAS` em `admin.js`).

## `/api/pcp/ordem-corte` (`routes/ordem-corte.js`) — todos autenticados

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/ordem-corte/preview?pedidos=a,b&setor_id=N` | autenticado | não | Cortes calculados por setor (usado pela Ficha de Produção) | 400 |
| GET | `/ordem-corte/status?pedidos=a,b` | autenticado | não | Se já foi impresso + histórico | — |
| POST | `/ordem-corte/imprimir` `{pedidos, setor_id?, modo}` | autenticado | sim | **Legado** (OC local aposentada em 09/08/2026; sem ponto de entrada na UI) | — |
| POST | `/ordem-corte/registrar` `{pedidos}` | autenticado | sim | Registra impressão do plano do Núcleo (log/reimpressão) | 400 |
| GET | `/ordem-corte/plano-nucleo?pedido=X` | autenticado | não | Plano de corte via Núcleo de Produtos (`POST /plano-corte` lá) | 503 sem `PRODUTOS_SERVICE_KEY` · 502 Núcleo fora · 404 pedido |
| POST | `/ordem-corte/plano-nucleo` `{pedido, overrides}` | autenticado | sim | Idem, com variante de peça escolhida pelo operador | idem |
| GET | `/ordem-corte/log?pedido=X` | autenticado | não | Histórico recente | — |

## `/api/pcp/etiquetas` (`routes/etiquetas.js`)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/etiquetas/campos` | autenticado | não | Dicionário de campos disponíveis para o modelo — desde 07/12/2026 cada campo traz `grupo` (Pedido · Peça · Produto · Comando · Tecido · Perfis · Plano · Outros · Desenho) e, quando o valor vem do plano de produção do pedido, `fonte: 'plano'` (`tecido_corte`, `corte_tecido`, `cortes_perfil`, `sequencia`); `fonte: 'desenho'` = não é dado da peça (`_texto`, `_linha`) | — |
| GET | `/etiquetas/modelos` | autenticado | não | Modelos ativos (editor/preview) | — |
| POST / PUT / DELETE | `/etiquetas/modelos[?id=N]` | admin | sim | Cria / atualiza / desativa modelo (formato mm, setores, campos, código). Desde 07/12/2026: cada campo `{chave, rotulo (≤ 60), tam: P\|M\|G, negrito, pt? (4–24), quebra?, linha_inteira?, varias_linhas?, destaque?}` (as opções só gravadas quando ligadas) e o **`layout`** do modelo `{posicao: direita\|embaixo, qr_mm (8–40), barras_mm (3–20), margem_mm (0,5–5), numero, qr_posicao: lado\|acima\|abaixo, caixas: nenhuma\|contorno\|divisoria}` (08/12/2026: `qr_posicao` = o QR ao lado, em cima ou embaixo do código de barras no desenho "à direita"; `caixas` = cada informação com contorno ou fechada por uma linha; ausentes = `lado`/`nenhuma`, o desenho de antes; o QR só fica em cima/embaixo quando cabe com 8 mm e as barras com 3 mm — senão sai ao lado) — número vazio = automático; `layout: null` = o desenho de sempre; no PUT, `layout` ausente não mexe no gravado, e **`qr_posicao`/`caixas` ausentes dentro do `layout` enviado (ou `layout: null`) preservam o gravado** (a tela anterior às opções de 08/12 não as conhece — para voltar ao padrão, mande `lado`/`nenhuma`); tudo no padrão é gravado como null (`pcp_etiqueta_modelos.layout`, coluna criada no boot) | 404 · 422 (letra, posição do código ou do QR, separação ou medida do desenho fora da faixa) |
| GET | `/etiquetas/dados?pedidos=a,b[&setores=1,2][&seq=1:tecido,2:montagem]` | etiquetas:ver | não | Prévia dos dados (sem registrar) | 400 | (cada etiqueta traz `ambiente` — o cômodo da peça — e, desde 27/11/2026, `grupo_pedido` quando o ambiente não é o próprio grupo; o campo `grupo_pedido` está no dicionário de `GET /etiquetas/campos`) — desde 30/11/2026 cada grupo vem **na sequência do plano de produção** (o documento que o setor segue): `grupos[].sequencia {tipo: tecido\|perfis\|montagem\|pedido, nome, como, origem: escolha\|parametro\|automatico, pedidos[]}`, `etiquetas[].{seq, seq_total, onde, corte_tecido, fora_do_plano}`, `planos[] {pedido, versao, quando, ao_vivo, emitiu, sem_plano, papel_antigo}`, `sequencias[]`. `seq` = a escolha da hora, por setor. A prévia não emite nem grava nada. Desde 07/12/2026 cada etiqueta traz também `item_seq` (o nº do item no pedido — o dos documentos do lote), `peca_seq`/`pecas_pedido` (a peça no pedido, 214/350), `tubo` (mm) + `tubo_origem` (`plano` = o tubo efetivo do plano de corte · `venda` = o que a venda gravou · `estrutura` = o da Estrutura do PCP, só nas famílias de rolô), `modelo` (como a venda cotou no Motor), `estrutura` (a Estrutura do Produto do PCP) e, do plano de produção, `tecido_corte {l, a, panos}` (cm) e `cortes[] {comp, perfil, cm, qtd}` — os mesmos cortes das barras do Corte dos perfis. O plano é lido quando algum setor segue o plano **ou** quando o modelo de algum setor mostra um campo do plano. Desde 08/12/2026 (imprimir só uma parte) cada etiqueta traz também `parte` (pedido por partes; null no pedido comum), `comodo`, `rolo {chave, nome, tecido, largura_m, n, codigo, a_comprar, faixa, fora}` (o rolo do Corte do tecido; null quando o corte não cita a peça) e `impressa` (quantas vezes a peça já teve etiqueta impressa NESTE setor). Desde 09/12/2026 também `rodada_perfis {chave, n, total, libera[], nome}` — a rodada do corte dos perfis em que a etiqueta da peça sai (a da 1ª barra em que ela é cortada, com o nº que o documento Corte dos perfis imprime); null no pedido cortado inteiro ou na peça sem corte de perfil.
| POST | `/etiquetas/imprimir` `{pedidos, setor_ids?, peca_ids?, sequencias?}` | etiquetas:editar | sim | Gera códigos faltantes + registra log + devolve os dados de impressão | 400 | — (30/11/2026) as etiquetas saem na sequência do plano; a impressão do PEDIDO **emite o plano** (versão 1) quando ele ainda não foi emitido (`planos[].emitiu`); peça avulsa (`peca_ids`) não emite; pedido que segue o Plano de corte por peça (antigo) fica na ordem dos itens (`papel_antigo`); `sequencias = {setorId: tipo}`. O log guarda a sequência (`pcp_etiqueta_log.detalhe`). Desde 08/12/2026: `selecao {pecas: [ids], nao_impressas?: bool, descricao?}` imprime só essas peças — montadas no pedido inteiro, na sequência do plano, com a mesma posição da impressão completa; **não emite o plano**; `nao_impressas` tira, em cada setor, a peça que já teve etiqueta nele; 422 para seleção vazia/inválida/acima de 5.000 peças/nada a imprimir; resposta `selecao {pecas, etiquetas, descricao, fora, ja_impressas}`; o log grava `detalhe.completo = false` + `detalhe.selecao`.
| GET | `/etiquetas/log?pedido=x` | etiquetas:ver | não | Histórico recente | — | (cada linha traz `sequencia` — em que ordem saiu, em palavras; desde 08/12/2026 `parcial` e `selecao` — o que foi escolhido)

## `/api/pcp/estrutura-regras` (`routes/estrutura-regras.js`)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/estrutura-regras/campos` | autenticado | não | Campos + operadores das condições | — |
| GET | `/estrutura-regras/` | estrutura:ver | não | Regras (inclusive inativas) | — |
| POST | `/estrutura-regras/` | estrutura:editar | sim | Cria regra `{descricao, produto_id, prioridade, condicoes[]}` | 422 |
| PUT | `/estrutura-regras/?id=N` | estrutura:editar | sim | Atualiza regra | 404 · 422 |
| DELETE | `/estrutura-regras/?id=N` | estrutura:editar | sim | Exclui regra | 404 |
| POST | `/estrutura-regras/testar` `{spec}` | estrutura:ver | não | Avalia uma peça de exemplo (não grava) | 422 |
| POST | `/estrutura-regras/aplicar` `{pedidos?, sobrescrever?}` | fila:editar | sim | (Re)aplica as regras na fila em aberto | — |
| GET | `/estrutura-regras/categorias-colecao` | estrutura:ver | não | Categoria de tecido por coleção (variável `categoria` das regras) | — |
| POST / DELETE | `/estrutura-regras/categorias-colecao` | estrutura:editar | sim | Grava / remove categoria de uma coleção | 422 |

## `/api/pcp/expedicao` (`routes/expedicao.js`)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/expedicao/gavetas` | autenticado | não | Gavetas com ocupação | — |
| POST / PUT / DELETE | `/expedicao/gavetas[?id=N]` | expedicao:editar | sim | Cria / atualiza / desativa (só vazia) | 404 · 409 · 422 |
| POST | `/expedicao/guardar` `{codigo, gaveta_id}` | expedicao:editar | sim | Guarda/transfere a peça embalada; com todas as peças do PED- guardadas avança para `NA_EXPEDICAO` (outbox se o Comercial cair) | 404 etiqueta · 409 peça sem baixa · 422 |
| POST | `/expedicao/retirar` `{codigo}` | expedicao:editar | sim | Saída para instalação | 404 · 422 |
| GET | `/expedicao/mapa` | autenticado | não | Gavetas com as peças dentro | — |
| GET | `/expedicao/pedido?pedido=X` | autenticado | não | Onde está cada peça do pedido | 400 |
| GET | `/expedicao/log?pedido=X` | autenticado | não | Movimentações recentes | — |

## `/api/pcp/tecido` — estoque de tecido (`routes/tecido-estoque.js`, 04/12/2026)

Os ROLOS de tecido que a fábrica tem, cada um com os seus metros — o plano de corte do tecido usa estes rolos
(em vez de supor rolos iguais de 50 m). Tabelas (boot, `db.js`): `pcp_tecido_rolos` (código `R-0001`… pela
sequência `pcp_tecido_rolo_seq`) e `pcp_tecido_reservas` (rolo × pedido: os metros que o plano EMITIDO do pedido
usa). Regras puras: `server/src/tecido-estoque.js` (teste `server/test/tecido-estoque.test.mjs`); banco:
`server/src/tecido-estoque-db.js`. **Ler** = `estoque:ver` ou `fila:ver`; **escrever** = `estoque:editar` ou
`fila:editar` (aba nova `estoque` em Usuários). Erro de validação com o campo: `{ error, campo }` (422). Toda
escrita é auditada (`audit_log`, entidade `tecido_rolo`, id = o código do rolo).

Rolo na resposta: `{ id, codigo, colecao, cor, largura_m, metros (hoje), metros_entrada, grupo (rótulo dos
"iguais" ou null), lote, faixa_tecido_cm, faixa_tela_cm (as duas null = o padrão da coleção), situacao
(disponivel|esgotado|inativo), obs, criado_por, criado_por_nome, criado_em, atualizado_em, reservado_m (todas as
reservas), disponivel_m (metros − reservas dos OUTROS pedidos quando `pedido` é dado; 0 se não está disponível),
reservas[{pedido, metros, versao}] }`. **Iguais** = o mesmo `grupo` + mesma coleção/cor/largura (sem acento/caixa):
rolos sem diferença entre si — só eles podem dividir um cômodo maior que um rolo.

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/pcp/tecido/rolos?colecao=&cor=&largura=&situacao=&pedido=` | estoque:ver ou fila:ver | não | `{ data: [rolos — desde 08/12/2026 com `etiqueta_vezes` e `etiqueta_em`], resumo: [{ colecao, cor, largura_m, rolos, metros, reservado_m, disponivel_m, grupos[{grupo, rolos, metros, disponivel_m}] }] }`. Filtros: coleção/cor sem acento/caixa (igualdade), largura em m, `situacao` `disponivel`\|`esgotado`\|`inativo`\|`todas` (vazio = todas) | 422 situação/largura inválida |
| POST | `/pcp/tecido/rolos` `{ colecao, cor?, largura_m, metros \| lista_metros, grupo?, marcar_iguais?, lote?, faixa_tecido_cm?, faixa_tela_cm?, obs?, situacao? }` | estoque:editar ou fila:editar | sim | Cadastra UM ou VÁRIOS rolos do mesmo tecido: `lista_metros` = texto "50 51 47 43" (espaço, linha ou `;` separam; vírgula é decimal; até 200 rolos; cada um 0 < m ≤ 2000). `marcar_iguais: true` sem `grupo` = um rótulo novo (o próximo livre no tecido: A…Z, AA…) para todos; `grupo` dado = entram nele. Largura em METROS (0,30–6,00 — "220" é recusado dizendo que é em metros). Faixa: as duas (0 < cm ≤ 100) ou nenhuma. → **201** `{ grupo, data: [rolos] }` | 422 (com `campo`) |
| PUT | `/pcp/tecido/rolos/:id` (só os campos enviados; desde 08/12/2026 também `metros_entrada`, > 0 e ≤ 2000 — o número grande da etiqueta) | estoque:editar ou fila:editar | sim | Altera o rolo → `{ data, avisos[] }`. Rolo reservado não muda de tecido/cor/largura (409); mudou de tecido sem mandar `grupo` = sai do grupo de iguais (aviso); metros mudados sem `situacao` ajustam a situação (< 5 cm = esgotado; esgotado que volta = disponível); metros abaixo do reservado / inativar rolo reservado = aviso | 400 id · 404 · 409 · 422 |
| DELETE | `/pcp/tecido/rolos/:id` | estoque:editar ou fila:editar | sim | Exclui o rolo (cadastro por engano) → `{ ok, codigo }` | 404 · 409 rolo reservado (use inativar) |
| POST | `/pcp/tecido/rolos/iguais` `{ ids: [..], grupo?: texto\|null }` | estoque:editar ou fila:editar | sim | Marca os rolos como iguais (todos do mesmo tecido, cor e largura). Sem `grupo`: se os selecionados já têm UM rótulo, os outros entram nele; senão, rótulo novo. `grupo: null` (ou `''`) = desmarca → `{ grupo, data: [rolos] }` | 404 rolo · 422 tecidos diferentes / ids |
| POST | `/pcp/tecido/rolos/etiquetas` `{ ids: [..] }` (até 500 rolos; mais de 2.000 ids recebidos = 422 na hora) | (estoque:ver ou fila:ver) E (estoque:editar, fila:editar ou etiquetas:editar) | sim | **Etiqueta do rolo** (08/12/2026): registra a impressão (`etiqueta_vezes + 1`, `etiqueta_em = agora`; não mexe em metros, reservas nem `atualizado_em`; auditoria `tecido.rolo.etiqueta`) → `{ data: [rolos, na ORDEM pedida], faltando: [ids que não existem mais] }`. Ids 1–500, repetidos contam uma vez. O desenho da etiqueta é da página (`etiqueta-rolo.js`) | 404 nenhum rolo · 422 `ids` (com `campo`) |
| POST | `/pcp/tecido/rolos/:id/sobra` `{ metros, pedido? }` | estoque:editar ou fila:editar | sim | A sobra MEDIDA no rolo: `metros` passa a ser o valor medido e as reservas do rolo são limpas (todas, ou só as de `pedido`); < 5 cm = esgotado. 14/12/2026 (R3-01): o que o pedido JÁ CORTOU do rolo (plano em vigor + já cortado) fica em `pcp_tecido_descontado` — a reemissão não reserva de novo nem desconta outra vez essas mantas → `{ data, antes, reservas_removidas[{pedido, metros}], avisos[] }` | 400 · 404 · 422 |
| POST | `/pcp/tecido/baixa-pedido` `{ pedido }` | estoque:editar ou fila:editar | sim | **Baixa pelo plano** (depois do corte): cada rolo reservado para o pedido perde o que o plano reservou (nunca abaixo de 0; < 5 cm = esgotado) e a reserva some (14/12: o baixado soma em `pcp_tecido_descontado` — R3-01) → `{ pedido, metros, rolos[{id, codigo, colecao, cor, largura_m, versao, antes, baixado, depois, situacao_antes, situacao}] }` | 400 · 404 sem reserva (plano sem rolos do estoque, ou baixa já dada) |
| GET | `/pcp/tecido/colecoes` | estoque:ver ou fila:ver | não | Coleções do Núcleo (`GET /catalogo/colecoes`, cache de 60 s, sem preço): `{ data: [{ colecao, familia, larguras[], cores[], faixa_padrao: {tecido_cm, tela_cm}\|null }], nucleo: bool, motivo? }` — Núcleo fora = a última lista boa (ou `[]`) com `nucleo: false` | — |

**Para o plano de corte** (funções de `tecido-estoque-db.js`, sem rota): `rolosDisponiveisParaPedido(pedido,
tecidos)` → os rolos disponíveis com o que cada um tem livre para o plano do pedido (`[{ id, codigo, colecao, cor,
largura, metros, grupo, lote, faixa_tecido_cm, faixa_tela_cm }]`); `gravarReservas(client, pedido, versao, usos)`
dentro da transação da emissão (troca as reservas do pedido; 409 rolo inexistente, fora de `disponivel` ou
reservado acima do que tem). Toda escrita em reserva ou metros usa a mesma trava
(`pg_advisory_xact_lock(hashtext('pcp_tecido_reservas'))`).

### O estoque no plano do pedido, a reserva e a divisão à mão (07/12/2026 — Núcleo v14.106)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/pcp/tecido/divisao?pedido=` | estoque:ver ou fila:ver | não | A divisão À MÃO do pedido: `{ pedido, data: [{ peca_id, rolo_id }] }` (peça sem linha = o plano escolhe) | 400 sem pedido |
| PUT | `/pcp/tecido/divisao` `{ pedido, escolhas: [{ peca_id, rolo_id \| null }] }` | estoque:editar ou fila:editar | sim | Grava (ou apaga, com `rolo_id: null`) o rolo escolhido para cada peça → `{ pedido, gravadas, limpas, rolos: [{ id, codigo, grupo }], avisos: [texto] }`. Qualquer peça do pedido, em qualquer rolo `disponivel` do tecido dela, de qualquer largura (10/12/2026); o cômodo que fica em rolos que NÃO são iguais entre si (outro grupo, sem grupo ou outra largura) volta em `avisos` — não é recusado. Auditado (`tecido.divisao`) | 400 · 409 rolo inexistente / fora de `disponivel` / de outro tecido · 422 peça de outro pedido |

- **`GET /pcp/pedido/producao`** (lote): com rolos no estoque, o plano volta por rolo físico — por peça
  `tecido.rolo_codigo` / `rolo_id` / `rolo_a_comprar` / `comodo_plano`; por faixa `passo_cm` / `passos`; por rolo
  `estoque {id, codigo, grupo, lote}` ou `a_comprar`, `metros_rolo`, `comodos[]`; por largura `rolos_fisicos`,
  `n_rolos_estoque`, `metros_estoque`, `n_rolos_comprar`, `metros_comprar`; por tecido `rolos_fisicos`, `comodo_no_rolo`,
  `estoque`, `faixas_padrao {tecido_cm, tela_cm, passo_cm}`, `comodos[] {rolos[{n, codigo?, a_comprar?}], dividido, iguais,
  sem_iguais, manual}`; em `compra.tecido[]` `metros_a_comprar` (só o que o estoque não cobre), `n_rolos_estoque`,
  `metros_estoque`, `n_rolos_comprar`, `rolos_estoque[{codigo, grupo, metros_rolo, usado_m}]`. Sem estoque: as chaves do
  rolo físico vêm do Núcleo com `a_comprar`. Tudo entra no retrato do plano emitido.
- **`POST /pcp/pedido/producao/emitir`** e a 1ª impressão: gravam as **reservas** dos rolos na mesma transação. A
  resposta ganha `tecido_estoque {rolos_reservados, metros_reservados, comprar {rolos, metros}}` e, se for o caso,
  `aviso_estoque`. **409** quando um rolo do plano já foi reservado por outro pedido (ou saiu de `disponivel`) entre o
  cálculo e a emissão — recalcule ("Conferir com o plano de agora") e emita de novo.
- **`GET /pcp/pedido/materiais?pedido=`** (Ficha, um pedido): `estoque_tecido {rolos_enviados, pecas_com_rolo_escolhido?}` e
  **`plano_emitido`** `{emitido, versao?, quando?, reservas[{codigo, metros}], usa_estoque, confere, baixado}` — se o
  cálculo de agora é o plano que foi emitido. Com `pedidos=a,b` (Necessidade) os rolos NÃO são enviados.
- **Corpo que vai ao Núcleo** (`POST /lista-materiais`): `rolos: [{ id, codigo, colecao, cor, largura, metros, grupo, lote,
  faixa_tecido_cm, faixa_tela_cm }]` (os disponíveis; `metros` = o rolo menos o reservado pelos outros pedidos) e, na
  peça, `rolo_fixo` (id do rolo da divisão à mão). Núcleo anterior à v14.106 ignora as duas chaves.

## `/api/pcp/fotos-ecommerce` (`routes/fotos-ecommerce.js`) — mini-PWA `/pcp/fotos/`

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/fotos-ecommerce/` | autenticado | não | Registros (com contagem e 1ª foto) | — |
| POST | `/fotos-ecommerce/` | autenticado | sim | Cria registro (spec da peça fotografada) | 422 |
| PUT | `/fotos-ecommerce/?id=N` | autenticado | sim | Atualiza spec | 404 |
| DELETE | `/fotos-ecommerce/?id=N` | autenticado | sim | Exclui registro + fotos do disco | 404 |
| POST | `/fotos-ecommerce/:id/foto` (corpo binário `image/*`) | autenticado | sim | Upload da foto comprimida (sem multer; `express.raw`) | 404 · 413 · 415 |
| GET | `/fotos-ecommerce/foto/:arquivoId` | autenticado | não | Stream da foto (nunca público) | 404 |
| DELETE | `/fotos-ecommerce/foto/:arquivoId` | autenticado | sim | Exclui uma foto | 404 |
| GET | `/fotos-ecommerce/export.csv` | autenticado | não | Specs + links para o e-commerce | — |

Pasta das fotos: `ECOMMERCE_FOTOS_DIR` (padrão `<repo>/uploads/ecommerce`, fora do git).

## `/api/qualidade` (`routes/qualidade.js`)

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/qualidade/ncs[?id=N]` (filtros `status, impacto, data_inicio, data_fim`) | autenticado | não | Lista / lê NC | 404 |
| POST | `/qualidade/ncs` | autenticado | sim | Cria NC (`data_ocorrencia`, `descricao` obrigatórios) → `{id}` | 422 |
| PUT | `/qualidade/ncs?id=N` | autenticado | sim | Atualização parcial → `{ok, message}` | 400 · 404 · 422 |
| DELETE | `/qualidade/ncs?id=N` | autenticado | sim | Remove → `{ok, message}` | 400 · 404 |
| GET | `/qualidade/kpis` | autenticado | não | Indicadores agregados (status, impacto, origens, setores) | — |

## `/api/comercial` — ciclo do pedido, Fases B/C (`routes/comercial.js`)

Todas chamam o **Comercial** (:3010) com `X-Service-Key` (`COMERCIAL_API_BASE` /
`COMERCIAL_SERVICE_KEY`). Erros de integração chegam ao navegador: **503** integração não
configurada · **502** Comercial inacessível ou chave de serviço recusada (nunca 401/403, que
deslogariam o usuário).

| Método | Caminho | Quem pode | CSRF | O que faz | Erros |
|---|---|---|---|---|---|
| GET | `/comercial/pedidos?status=` | comercial:ver | não | Fila do Comercial (`GET /pedidos?status=`; padrão `EM_ANALISE_PCP`) | 502 · 503 |
| GET | `/comercial/pedidos/:id` | comercial:ver | não | Detalhe (itens + spec + cliente) | 404 · 502 · 503 |
| GET | `/comercial/pedidos/:id/desenhos` | comercial:ver | não | Lista desenhos de fabricação/instalação | 502 · 503 |
| GET | `/comercial/pedidos/:id/desenhos/:desenhoId/arquivo` | comercial:ver | não | Proxy binário do desenho (CSP `imgSrc 'self'`) | 404 · 502 |
| GET | `/comercial/pedidos/:id/estrutura-previa` | comercial:ver | não | Por item, a estrutura que a liberação escolheria (override > regra > SKU > nome > "pelo Núcleo" > pendente) | 502 · 503 |
| POST | `/comercial/pedidos/:id/devolver` `{motivo}` | comercial:editar | sim | `DEVOLVIDO_PCP` com o motivo (vendedor corrige a spec) | 422 motivo · 502 |
| POST | `/comercial/pedidos/:id/liberar` | comercial:editar | sim | `LIBERADO_PRODUCAO` + importa itens/peças para a fila com `spec_nucleo` e `pcp_pedido_info` (**idempotente por PED-**; acessório é pulado). Desde 25/11/2026 a spec guarda `cotacao {produto, tubo_equiparado}` quando o item do Comercial traz `nucleoCotacao` (v2.140.1). **30/11/2026:** a `data_cliente` dos itens = a data de entrega do pedido no Comercial (`entregaPrometida.data` / `dataEntregaPrometida`, v2.146.0; sem ela, aprovação do Financeiro + prazo na data LOCAL), gravada também em `pcp_pedido_info.data_entrega`; o vendedor vem do `consultor` do detalhe | 409 · 502 |
| POST | `/comercial/pedidos/:id/status` `{status}` | comercial:editar | sim | Avança o estado federado: só `EM_PRODUCAO`, `EMBALADO`, `NA_EXPEDICAO` | 422 status · 502 |

## Lista de materiais — o corpo que vai ao Núcleo (25/11/2026)

`server/src/nucleo-spec.js` (puro, teste `server/test/nucleo-spec.test.mjs`) monta, por peça, o
corpo do `POST /lista-materiais` **como a venda cotou** — o mesmo que a tela do Comercial manda ao
`/precificar` (Comercial v2.139.1):

| Parte | Regra | De onde vem |
|---|---|---|
| Produto | `spec_nucleo.cotacao.produto`: `__auto` → sem `produto_sku` (o Núcleo escolhe estrutura e tubo pela coleção + medidas); `__so_tecido` → `so_tecido: true`; sentinela (`__ph50`, `__painel`) ou sku → `produto_sku` | `nucleoCotacao.produto` do item do pedido (cadastro "Tipos de peça" do Comercial) |
| Tubo equiparado | `tubo_equiparado` junto da seleção automática | `nucleoCotacao.tuboEquiparado` (regra do Comercial, já resolvida) |
| Tecido | `colecao` (+ `cor`); `tecido_sku` só sem coleção escrita | colunas do item do PCP › spec |
| Sku FIXO (como antes) | peça sem `cotacao` (liberada antes), tipo que não aponta produto do motor, ou "SKU do Núcleo" trocado no PCP | `pcp_itens.produto_sku` › sku da Estrutura › sku da venda |

**Reserva** (`corposDaPeca` → `calcularComReserva`): os códigos efetivos gravados na venda
(`produto_sku` + `tecido_sku`) formam o corpo de até 25/11. A peça que **não calcula** pelo corpo
como a venda, ou calcula **outra estrutura** que a vendida (o cadastro mudou depois da venda), é
pedida de novo por eles — e a reserva só vale se calculou. Caso normal = 1 chamada por bloco; com
reserva, 2 (3 quando o resultado é misto). `so_tecido` acompanha a peça também na reserva.

Utilitários (em `server/`, com o `.env` do serviço):

| Comando | O que faz |
|---|---|
| `node bin/completar-spec-nucleo.js [--simular] [--pedido PED-…] [--concluidos]` | Acrescenta `spec_nucleo.cotacao` às peças já na fila relendo o pedido no Comercial (só onde falta; idempotente). Saída 0 = tudo completo · 2 = ficou pendência (motivo no texto) · 1 = erro |
| `node bin/conferir-lista-materiais.js --sonda` | Sonda os provedores: Núcleo v14.97 (troca de tela volta só com o tecido) e Comercial v2.140.1 (itens com `nucleoCotacao`). Saída 0 · 3 Núcleo anterior · 4 Comercial anterior · 5 não deu para sondar |
| `node bin/conferir-lista-materiais.js --sonda-plano` | Sonda o Núcleo v14.98 (consumo de tecido pelo plano do pedido): a resposta do `/lista-materiais` traz `plano_tecido`; diz se a regra está desligada no painel do Núcleo. Saída 0 · 3 Núcleo anterior · 5 não deu para sondar |
| `node bin/conferir-lista-materiais.js --sonda-comodo` | Sonda o Núcleo v14.100 (o cômodo pela peça + plano rolo a rolo): a resposta do `/lista-materiais` traz `parametros.comodo_pela_peca` e `plano_rolo_a_rolo`; diz se estão desligadas no painel do Núcleo. Saída 0 · 3 Núcleo anterior · 5 não deu para sondar |
| `node bin/conferir-lista-materiais.js --sonda-corte-sheer` | Sonda o Núcleo v14.101 (no plano de corte por peça, o tecido sheer sai com 2 × altura + folga do tubo): lê a versão do `/api/health` (comparada como número) e diz se a regra está ligada. Saída 0 · 3 Núcleo anterior · 5 não deu para sondar |
| `node bin/conferir-lista-materiais.js --lote [--pedido PED-…]` | Resumo do **lote de produção** (29/11/2026): cadastro e parâmetros (fonte dos cortes, sequência, Estruturas ligadas a variante, setores de corte, tolerâncias, planos emitidos) e o lote do pedido (cortes pela Estrutura, conferência com o Núcleo, rodadas, separação, plano emitido). Só leitura |
| `node bin/conferir-lista-materiais.js --sonda-sem-trilho-plus` | Sonda o **Núcleo v14.103** (peça de rolô sem trilho plus não corta "Trilho Plus"): versão comparada como número; diz se a regra está ligada. Saída 0 pronto · 3 Núcleo anterior · 5 não deu para sondar |
| `node bin/emitir-planos.js [--simular] [--pedido X] [--todos-abertos]` | Emite no **modo compatível** (cortes do Núcleo, pedido inteiro — igual ao papel) o plano dos pedidos que já tinham documento de produção impresso e ainda não têm emissão. Idempotente; o deploy do lote roda uma vez |
| `node bin/conferir-lista-materiais.js --producao [--pedido PED-…]` | Resumo dos documentos da produção por etapas (padrão: o pedido aberto com mais peças): por partes?, tecido por largura (metros e rolos), barras por perfil, andamento das partes |
| `node bin/conferir-lista-materiais.js [--pedido PED-…]` | Resumo da lista de um pedido: peças que calculam, pela reserva, itens sem "como foi cotada", os rolos do plano de corte do tecido, os ambientes das peças, avisos |
| `node bin/completar-ambiente.js [--simular] [--pedido PED-…] [--concluidos] [--detalhe]` | Relê no Comercial o AMBIENTE das peças já na fila ainda não relidas (`ambiente_origem` nulo): grava o grupo do pedido e a origem e, onde o `ambiente` está vazio ou é o nome do bloco, o cômodo escrito na peça (27/11/2026); o que foi digitado no PCP fica; idempotente. Saída 0 · 2 = ficou pendência que depende do Comercial |

## Integração servidor-a-servidor — `/api/integracao` (`routes/integracao.js`)

Consumidor: backend da **Logística** (`persianas-api`). **Não usa sessão nem CSRF**: header
**`X-API-Key`** igual a `INTEGRACAO_API_KEY` do `.env` daqui (= `FABRICA_API_KEY` na
Logística; comparação em tempo constante). É a **exceção** ao padrão `X-Service-Key` da
federação (linha B da matriz do `PROTOCOLO-FEDERACAO.md`). **Somente leitura.**

| Método | Caminho | O que faz | Erros |
|---|---|---|---|
| GET | `/integracao/pedidos?concluidos=1&desde=YYYY-MM-DD&pedido=NNN` | Pedidos agrupados com progresso das peças (`total_pecas`, `pecas_concluidas`, `itens[]`); itens sem número de pedido são ignorados | 422 data inválida |
| GET | `/integracao/peca?codigo=` | Uma peça pela etiqueta: `conclusao`, `gaveta`, `guardada_em`, pedido, produto, progresso do pedido (a Expedição da Logística só aceita se `conclusao != null`) | 422 · 404 |
| GET | `/integracao/expedicao?pedido=` | Localização de todas as peças do pedido nas gavetas: `{pedido, total_pecas, embaladas, guardadas, completo_na_expedicao, pecas[]}` | 422 · 404 |

Comuns às três: **503** `INTEGRACAO_API_KEY` não configurada · **401** chave inválida ou ausente.

**Pedido por partes (27/11/2026 — chaves ADITIVAS; quem não lê segue como antes).** A regra é a dos documentos de
produção (`server/src/producao.js pedidoPorPartes`: dois grupos ou mais no pedido e o cômodo escrito na maioria das
peças, ou o que o PCP definiu). **Consumidas pela Logística v5.47** (expedição, agenda e baixa por parte — é
CONTRATO: `por_partes`, `partes[].{parte, total_pecas, pecas_concluidas, concluida}`, `parte`, `comodo`,
`total_pecas_parte` e `pecas[].codigo` não mudam de nome sem mexer lá):

| Rota | Chaves novas |
|---|---|
| `/integracao/pedidos` | por pedido: `por_partes` (bool) e `partes[]` = `{parte, total_pecas, pecas_concluidas, pecas_guardadas, concluida, na_expedicao}` (vazio no pedido comum) |
| `/integracao/peca` | `por_partes`, `parte` (nulo no pedido comum), `comodo`, `total_pecas_parte`, `pecas_concluidas_parte` |
| `/integracao/expedicao` | `por_partes`, `partes[]` e, em cada peça, `parte` e `comodo` |

## O que a Fábrica CHAMA nos vizinhos (para referência cruzada)

| Vizinho | Rotas (lado deles) | Cliente aqui | Fail-soft |
|---|---|---|---|
| Comercial :3010 | `GET /pedidos?status=` (desde 30/11/2026 também a **sincronização da data de entrega**: a cada `ENTREGA_SYNC_MS`, os status de produção, lendo `dataEntregaPrometida`) · `PATCH /pedidos/:id/entrega` (30/11/2026 — "Alterar data de entrega" do PCP; Comercial v2.146.0) · `GET /pedidos?codigo=` · `GET /pedidos/:id` (cada item com **`nucleoCotacao {produto, tuboEquiparado}`** desde a v2.140.1 — chave aditiva; ausente = Comercial anterior; o **ambiente** da peça é lido de `ambientes[]` pelo `ambienteId` do item — a coluna de texto `ambiente` do item é legada) · `PATCH /pedidos/:id/status` · `GET /pedidos/:id/desenhos[/:id/arquivo]` | `server/src/comercial-client.js` (+ `completar-spec.js`, só leitura) | outbox `pcp_ciclo_pendencias` (`CICLO_RETRY_MS`) |
| Núcleo de Produtos :3070 | `GET /api/v1/catalogo/colecoes` (Estoque de tecido, 04/12/2026 — coleções, larguras, cores e `faixa_padrao`; cache de 60 s) · `GET /api/v1/catalogo/produtos/:sku/bom` · `POST /api/v1/plano-corte` · `GET /api/v1/plano-corte/variantes` · `POST /api/v1/lista-materiais` (peça **como a venda cotou**; a troca de tela exige o Núcleo **v14.97** para voltar só com o tecido — eco `pecas[].so_tecido`; desde 26/11/2026 cada peça leva o **`pedido`** e a resposta traz **`plano_tecido[]`** — Núcleo **v14.98**) | `server/src/produtos-client.js` | best-effort (null/[]), flags `PRODUTOS_*` |
| Compras :3050 | `GET /api/v1/integracao/estoque/saldos?skus=` · `POST …/solicitacoes-compra` · `GET …/solicitacoes-compra/:numero` · `POST …/estoque/saida-producao` | `server/src/compras-client.js` | outbox `pcp_compras_pendencias` (`COMPRAS_RETRY_MS`) |
