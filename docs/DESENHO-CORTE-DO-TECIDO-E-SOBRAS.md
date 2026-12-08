# Desenho — mudar o plano do tecido no meio do corte (manta errada) e as SOBRAS de rolo

> **Estado:** desenho, aguardando as decisões do cliente (fim do documento). Nada disto está implementado, fora a trava
> do corte começado (2ª entrega de 07/12).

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
   0025) ganha as mantas da versão em vigor; peça já bipada no corte do tecido marca a manta dela.
2. **Marcar cortada**: (a) sozinha, quando TODAS as peças da manta têm FIM num setor que corta tecido (a bipagem de hoje —
   nenhum hábito novo); (b) na tela, por rolo: "cortadas até a manta N" e "desfazer"; (c) "Dar baixa pelo plano" vira
   "marcar o que falta como cortado". Cortar desconta o rolo (movimento `corte`) e baixa a reserva.
3. **Manta errada → Refazer** (só o PCP): escolhe a manta, o motivo e as peças perdidas (padrão: todas) e o destino do tecido
   estragado (perda, ou guardar como sobra). O sistema propõe onde recortar: (1) o MESMO rolo, se o livre (metros − reservas −
   ponta) comporta o puxar; (2) um rolo IGUAL (mesmo grupo, largura e padrão de faixa), de preferência um que já tem o
   cômodo; (3) senão o PCP escolhe na hora: outro rolo do tecido (aviso de diferença de tom) ou "a comprar". Grava a manta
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
6. **Cada sobra guardada é um item do estoque**, com código e etiqueta próprios (lote, faixa e grupo herdados).
7. **Parâmetros da produção**: sobra mínima (largura × comprimento) para **liso, sheer e vision** (família do Núcleo; as
   demais = liso). Valores iniciais propostos: liso 40 cm × 1,00 m · sheer 40 cm × 1,50 m (a peça de 0,60 m de altura já
   puxa 1,35 m) · vision 40 cm × 1,00 m — editáveis na tela.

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

## Decisões do cliente (pendentes)
1. Código da sobra (ex.: R-0016). 2. Os mínimos (valores iniciais acima). 3. Como a bancada diz que cortou a manta.
4. Manta errada sem lugar no rolo nem num igual. 5. A ordem das fases.
