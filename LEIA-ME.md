# Dados de produção — fabrica (`fabrica_db`)

Coletado em **2026-12-04 19:49** no servidor `aplicativos`, checkout `claude/unified-server-status-7633oz` @ `8652f34`,
por `deploy/coletar-dados-producao.sh` (biblioteca `deploy/lib-dados-producao.sh`).

Retrato consistente (uma transação somente leitura). **Dados de pessoas anonimizados**: nome, documento,
telefone, e-mail, endereço, coordenadas e texto livre das tabelas de pessoas são fictícios e estáveis entre
coletas (hash com sal guardado só no servidor). Senhas e tokens não saem.

Carregar numa réplica local: `bash deploy/carregar-dados-producao.sh` (veja `--help`).

## Tabelas

| Tabela | Linhas | Arquivos |
|---|---:|---:|
| `pcp_status` | 13 | 1 |
| `pcp_tipos` | 5 | 1 |
| `pcp_setores` | 9 | 1 |
| `pcp_produtos` | 34 | 1 |
| `pcp_estrutura_regras` | 0 | 1 |
| `pcp_gavetas` | 0 | 1 |
| `pcp_etiqueta_modelos` | 1 | 1 |
| `pcp_colecao_categorias` | 0 | 1 |
| `pcp_motivos_desvio` | 10 | 1 |
| `pcp_config` | 5 | 1 |

_Linhas = contagem no início da coleta._

## Colunas anonimizadas ou zeradas

- `pcp_config.valor` → regra do módulo

## Varredura do texto livre (trechos mascarados)

- nada encontrado

## Tabelas do banco que NÃO foram copiadas

audit_log ecommerce_fotos_arquivos ecommerce_fotos_registros login_attempts nao_conformidades pcp_ciclo_pendencias pcp_compras_pendencias pcp_consumo_real pcp_etiqueta_log pcp_expedicao_log pcp_itens pcp_ordem_corte_log pcp_peca_etapas pcp_pecas pcp_pedido_info pcp_producao_emissoes pcp_requisicoes session users usuario_setores 
