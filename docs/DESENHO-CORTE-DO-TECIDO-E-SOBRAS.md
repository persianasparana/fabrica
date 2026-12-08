# Desenho — mudar o plano do tecido no meio do corte (manta errada) e as SOBRAS de rolo

> **Estado:** desenho com as decisões 1–4 do cliente tomadas em 08/12 (fim do documento); falta só confirmar a ordem das
> fases. Nada disto está implementado, fora a trava do corte começado (2ª entrega de 07/12).

Registro de 07/12/2026 para a próxima conversa implementar. Pedidos do cliente (07/12):
- *"preciso ter como alterar o plano caso alguma manta saia errado"* — o que já foi cortado fica travado; só a manta errada
  (ou o que falta) é replanejado;
- *"quem decide se o que sobrar dos rolos vai para o estoque é o PCP, pois por exemplo 44 centímetros de sobra de um tecido de
  um rolo não serve para nada. as pontas dos rolos não se somam porque estão divididos, cada sobra vira uma identificação
  diferente, e coloque nos parâmetros de produção a altura e a largura mínima de sobra de tecido, liso e sheer, e vision."*

Base: duas propostas independentes (chão de fábrica · estoque e rastreio), convergentes; a síntese abaixo escolhe o caminho
mais curto que destrava o PED-2026/0025.

## Já feito (2ª entrega de 07/12, aguardando publicação)
**A trava do corte começado** (`plano-emitido.js tecidoDoPlanoMudou` / `corteDoTecidoComecou`, `producao-emissao.js
travaDoCorte`): com peça do plano dos rolos bipada fora do corte de perfis, ou rolo do plano emitido sem a reserva do pedido,
a reemissão que mudaria o plano DOS ROLOS é recusada (409 `corte_iniciado`); só o administrador força, com motivo. É a
garantia mínima de "o que foi cortado fica travado" enquanto o resto não existe.
⚠ A bipagem ainda não está implantada na fábrica (cliente, 08/12): até a Fase 1a, o sinal que dispara a trava na prática é o
rolo do plano com a reserva do pedido abaixo do que o plano usa (sobra ou baixa lançada). Com a Fase 1a, a manta marcada
como cortada pelo PCP passa a ser o sinal principal (`corteDoTecidoComecou` ganha "alguma manta do pedido cortada").

## Modelo (boot, idempotente — nada muda nos planos já emitidos até a implantação)
- **`pcp_tecido_mantas`** — a MANTA (a faixa puxada do rolo) vira registro: `pedido`, `versao_criada`/`versao_cancelada`,
  `rolo_id` (NULL = a comprar) e `rolo_ref`, `largura_m`, `ordem` (nº da faixa no rolo), `puxar_m` (o que se puxa — o número
  do Núcleo, nunca recalculado aqui), `corte_m`, `situacao` planejada → cortada → errada | cancelada, `refaz_id` (a manta
  nova aponta a errada), `cortada_em/por/via` (bipagem | tela | baixa | implantação), `erro_motivo_id`
  (→ `pcp_motivos_desvio`), `erro_obs`, `erro_em/por`. **`pcp_tecido_manta_pecas`** (manta × peça).
- **Reserva = Σ puxar das mantas PLANEJADAS** do pedido no rolo (uma função, dentro da trava do estoque). Uma manta está
  reservada OU cortada — nunca as duas.
- **`pcp_tecido_movimentos`** — o razão de cada rolo/sobra: entrada, corte (manta), ajuste (medido − esperado), sobra
  (guardar), descarte, estorno; `saldo` = Σ movimentos = `pcp_tecido_rolos.metros` (conferido no boot e no deploy).
- **`pcp_tecido_rolos`** + `tipo` ('rolo' | 'sobra'), `origem_id` (o rolo de onde a sobra saiu), `comprimento`/`largura`
  da sobra; lote, faixa e grupo de iguais herdados (o mesmo tom).

## Fase 1a — a manta errada (destrava o 0025; só a Fábrica, o Núcleo não muda)
1. **Emitir** cria as mantas do retrato (faixas de cada rolo, na ordem de corte). **Implantação**: o pedido já emitido (o
   0025) ganha as mantas da versão em vigor, todas planejadas; o PCP marca na tela as que já foram cortadas.
2. **Marcar cortada — só o PCP, na tela** (decisão do cliente, 08/12: *"como a bipagem não está pronta, só o PCP quem faz"*):
   (a) por rolo: "cortadas até a manta N" e "desfazer"; (b) "Dar baixa pelo plano" vira "marcar o que falta como cortado".
   Cortar desconta o rolo (movimento `corte`) e baixa a reserva. A marcação registra quem e quando (`cortada_via = 'tela'`).
   **Melhoria futura** (quando a bipagem estiver implantada): a manta marca-se sozinha quando TODAS as peças dela têm FIM num
   setor que corta tecido (`cortada_via = 'bipagem'`) — o modelo já prevê; a tela do PCP continua valendo.
3. **Manta errada → Refazer** (só o PCP): escolhe a manta, o motivo e as peças perdidas (padrão: todas) e o destino do tecido
   estragado (perda, ou guardar como sobra). O sistema propõe onde recortar: (1) o MESMO rolo, se o livre (metros − reservas −
   ponta) comporta o puxar; (2) um rolo IGUAL (mesmo grupo, largura e padrão de faixa), de preferência um que já tem o
   cômodo; (3) senão **o PCP escolhe na hora** (decisão do cliente, 08/12): outro rolo do tecido — com o aviso de diferença
   de tom — ou "a comprar". Grava a manta
   nova (o mesmo puxar), a versão `retificacao` do plano (o retrato acompanha: a errada marcada, a nova no rolo) e as
   reservas; reabre o corte do tecido das peças perdidas (a montagem da parte espera); sai a **Folha de recorte** (1 página:
   ERRADA · REFAZER · ETIQUETAS NOVAS) e a reimpressão das etiquetas dessas peças.
4. **Rolo trocado / curto**: rolo medido abaixo do que falta → aviso com as mantas que não cabem → "Mover" (= refazer de
   manta não cortada).

## Fase 1b — fechar o rolo e as SOBRAS (decisão do cliente: o PCP decide; cada sobra é um item)
5. **Fechar o rolo** (o rolo sem manta planejada; ou quando o PCP decide): a bancada mede o que sobrou — a PONTA (o que
   ficou no tubo) e cada TIRA ou retalho, largura × comprimento. O sistema **sugere** guardar ou descartar pelos mínimos da
   família do tecido; **o PCP decide peça a peça**; nada se soma. Ajuste = medido − esperado (com motivo acima da
   tolerância). "Registrar sobra" de hoje vira este fluxo.
6. **Cada sobra guardada é um item do estoque**, com código e etiqueta próprios (lote, faixa e grupo herdados). **Código**
   (decisão do cliente, 08/12): a PONTA que fica no tubo continua com o código do rolo (R-0016), com etiqueta nova (os metros
   de agora); cada pedaço que SAI do rolo vira `R-0016-1`, `R-0016-2`… (`origem_id` = o R-0016), na ordem em que é guardado.
7. **Parâmetros da produção**: sobra mínima (largura × comprimento) para **liso, sheer e vision** (família do Núcleo; as
   demais = liso). **Valores iniciais aprovados pelo cliente (08/12): liso 40 cm × 1,00 m · sheer 40 cm × 1,50 m (a peça de
   0,60 m de altura já puxa 1,35 m) · vision 40 cm × 1,00 m** — editáveis na tela. Abaixo do mínimo o sistema SUGERE descartar
   e o PCP confirma (ele pode guardar assim mesmo).

## Fase 2 — replanejar o que falta (Núcleo v14.107, aditivo)
8. O pedido vai ao Núcleo só com as peças sem manta viva; as mantas cortadas ficam TRAVADAS (mesmos códigos); o cômodo
   começado fica no rolo em que começou (ou nos iguais) — `rolo_travado`/âncora; aviso quando não dá. A trava do corte
   começado passa a oferecer "replanejar só o que falta" em vez de recusar.

## Fase 3 — depois
Código de barras da manta (uma leitura por manta); etiqueta da sobra no modelo Argox; Necessidade de materiais desconta
rolos e sobras; excluir rolo com manta/escolha à mão bloqueia; item movido recalcula a reserva; sobras estreitas no plano.

## Testes que o desenho já fixou (PED-2026/0025: passo 16 cm, bater 20 cm, ponta 32 cm)
- Puxar de 3 peças de 1,60 m: 2 × 1,60 + 0,15 + 0,20 = 3,55 → 23 passos = **3,68 m**; refazer usa 3,68.
- R-0016 50,00 m, 13 mantas de 3,68 = 47,84 m reservados; M01 cortada → metros 46,32, reserva 44,16. Repetir a marcação:
  nada; dez leituras juntas: um desconto.
- M07 errada depois de 7 cortadas: livre 24,24 − 22,08 − 0,32 = 1,84 < 3,68 → rolo IGUAL R-0011 (livre 4,10) → manta nova.
- Fechar: R-0016 medido 1,90 (previsto 2,16) → ajuste −0,26; ≥ mínimo → sugere guardar. R-0003 com 0,44 → sugere descartar.
- Invariantes: entrada + Σ movimentos = metros; reserva = Σ mantas planejadas; peça em no máximo uma manta viva.

## Decisões do cliente
Tomadas em 08/12/2026:
1. **Código da sobra** — a ponta no tubo continua R-0016 (etiqueta nova); cada pedaço que sai do rolo vira R-0016-1, R-0016-2…
2. **Os mínimos** — liso 40 cm × 1,00 m · sheer 40 cm × 1,50 m · vision 40 cm × 1,00 m; abaixo, o sistema sugere descartar e o
   PCP confirma.
3. **Quem diz que a manta foi cortada** — só o PCP, na tela (a bipagem não está implantada). Melhoria futura: a bipagem marcar a
   manta sozinha quando estiver implantada.
4. **Manta errada sem lugar no rolo nem num igual** — o PCP escolhe na hora outro rolo do tecido (com aviso de tom) ou comprar.

Pendente:
5. A ordem das fases (proposta: 1a manta errada → 1b fechar o rolo e as sobras → 2 replanejar o que falta → 3).

## Melhorias futuras (anotadas a pedido do cliente)
- **Bipagem marcando a manta cortada** (quando a bipagem estiver implantada na fábrica): a manta vira cortada sozinha quando
  todas as peças dela têm FIM num setor que corta tecido; a trava do corte começado passa a enxergar a bipagem de verdade.
