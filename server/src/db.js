/**
 * Camada de banco (PostgreSQL) — backend unificado fabrica.
 *
 * Pool de conexões `pg` + criação idempotente do schema.
 * Conexão configurada por ambiente (DATABASE_URL ou PG*).
 */
import pg from 'pg';
import { PRODUCAO_CFG_PADRAO, papelDoCorte, chaveMaterial } from './estrutura-peca.js';

const { Pool } = pg;

export const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST || '127.0.0.1',
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER || 'fabrica_user',
        password: process.env.PGPASSWORD || '',
        database: process.env.PGDATABASE || 'fabrica_db',
      }
);

/** Helper de query. */
export function q(text, params) {
  return pool.query(text, params);
}

/**
 * Cria/atualiza o schema (idempotente).
 *
 * Como as "migrations" deste módulo funcionam (diferente dos irmãos Express,
 * que têm pasta `migrations/` numerada):
 *  - rodam NO BOOT do fabrica-server (server.js → migrate()) e também em
 *    `npm run migrate` / `npm run install-app`;
 *  - são TODAS idempotentes (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT
 *    EXISTS`, `INSERT … ON CONFLICT DO NOTHING`, `UPDATE … WHERE … IS NULL`);
 *    rodar de novo nunca altera dado já existente nem edição feita no painel;
 *  - NÃO existe tabela de versão/controle — a ordem dos blocos abaixo é a
 *    ordem histórica e cada bloco precisa continuar seguro para bancos novos
 *    E para bancos já migrados;
 *  - nunca reescreva um bloco já aplicado em produção: acrescente um novo
 *    (aditivo) ao final da seção correspondente;
 *  - o DONO dos objetos é o role que roda o boot (`fabrica_user`, via PG* ou
 *    DATABASE_URL do .env). Não há `OWNER TO` explícito porque tudo é criado
 *    pelo próprio role — se alguém rodar este arquivo como `postgres`, as
 *    tabelas nascem com dono errado (bug nº 2 da federação): confira com
 *    `SELECT tableowner, count(*) FROM pg_tables WHERE schemaname='public' GROUP BY 1`.
 */
export async function migrate() {
  await q(`
    CREATE TABLE IF NOT EXISTS users (
      id            BIGSERIAL PRIMARY KEY,
      username      VARCHAR(64) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      full_name     VARCHAR(128) NOT NULL,
      role          VARCHAR(32) NOT NULL DEFAULT 'user',
      active        BOOLEAN NOT NULL DEFAULT TRUE,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login    TIMESTAMPTZ
    )
  `);

  // Rate limiting de login persistido (por usuário + IP)
  await q(`
    CREATE TABLE IF NOT EXISTS login_attempts (
      id           BIGSERIAL PRIMARY KEY,
      username     VARCHAR(64) NOT NULL,
      ip_address   VARCHAR(45),
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_attempts ON login_attempts (username, attempted_at)`);
  // a checagem de bloqueio também conta por IP — sem este índice a metade IP
  // do OR varre a tabela inteira
  await q(`CREATE INDEX IF NOT EXISTS idx_attempts_ip ON login_attempts (ip_address, attempted_at)`);
  // a tabela só serve pra janela de bloqueio (15 min): o resto é lixo que
  // crescia pra sempre. Limpeza no boot (idempotente, barata).
  await q(`DELETE FROM login_attempts WHERE attempted_at < now() - interval '2 days'`);

  // Auditoria comum aos dois apps
  await q(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id          BIGSERIAL PRIMARY KEY,
      user_id     BIGINT,
      app         VARCHAR(16),
      action      VARCHAR(64) NOT NULL,
      entity_type VARCHAR(32),
      entity_id   VARCHAR(64),
      details     TEXT,
      ip_address  VARCHAR(45),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // entity_id era BIGINT e quebrava com o UUID do Comercial ("Liberar produção"
  // devolvia 500 com o pedido já liberado). Ids do sistema são mistos → VARCHAR.
  await q(`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'audit_log' AND column_name = 'entity_id'
                    AND data_type = 'bigint') THEN
        ALTER TABLE audit_log ALTER COLUMN entity_id TYPE VARCHAR(64) USING entity_id::varchar;
      END IF;
    END $$
  `);

  // PCP: limpeza do modelo antigo (kv-store substituído por tabelas reais)
  await q(`DROP TABLE IF EXISTS pcp_kv_store`);

  // PCP: estrutura do produto (catálogo oficial — fórmulas de corte + BOM)
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_produtos (
      id          BIGSERIAL PRIMARY KEY,
      chave       VARCHAR(64) UNIQUE NOT NULL,
      nome        VARCHAR(160) NOT NULL,
      familia     VARCHAR(40) NOT NULL,
      tubo        VARCHAR(40),
      unidade     VARCHAR(10) NOT NULL DEFAULT 'cm',
      cortes      JSONB NOT NULL DEFAULT '[]',
      componentes JSONB NOT NULL DEFAULT '[]',
      calculo_extra_fonte TEXT,
      ativo       BOOLEAN NOT NULL DEFAULT TRUE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_prod_familia ON pcp_produtos (familia)`);

  // PCP: fila de produção (itens de pedido — modelo de negócio do planejamento)
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_itens (
      id            BIGSERIAL PRIMARY KEY,
      produto       VARCHAR(160) NOT NULL,
      produto_id    BIGINT REFERENCES pcp_produtos(id) ON DELETE SET NULL,
      pedido        VARCHAR(64) NOT NULL,
      qnt           INTEGER NOT NULL DEFAULT 1,
      chegada_pcp   DATE,
      prev_inicial  DATE,
      prev_producao DATE,
      conclusao     DATE,
      data_cliente  DATE,
      tipo          VARCHAR(40) NOT NULL DEFAULT 'Produção nova',
      motivo_atraso VARCHAR(80) NOT NULL DEFAULT '',
      observacoes   TEXT NOT NULL DEFAULT '',
      especial      BOOLEAN NOT NULL DEFAULT FALSE,
      created_by    BIGINT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_itens_pedido ON pcp_itens (pedido)`);
  await q(`CREATE INDEX IF NOT EXISTS idx_itens_data_cliente ON pcp_itens (data_cliente)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS especial BOOLEAN NOT NULL DEFAULT FALSE`);

  // PCP: status de produção configuráveis (admin cadastra/exclui). Atribuídos
  // manualmente pelo PCP por item ou no pedido inteiro — distinto do indicador
  // de prazo (vencido/atenção) e da baixa por peça.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_status (
      id         BIGSERIAL PRIMARY KEY,
      nome       VARCHAR(40) UNIQUE NOT NULL,
      cor        VARCHAR(7) NOT NULL DEFAULT '#606060',
      ordem      INTEGER NOT NULL DEFAULT 0,
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS status_id BIGINT REFERENCES pcp_status(id) ON DELETE SET NULL`);
  await q(`CREATE INDEX IF NOT EXISTS idx_itens_status ON pcp_itens (status_id)`);

  // PCP: tipos de entrada de pedido (configuráveis pelo admin). Antes era uma
  // lista fixa no código; agora o admin cadastra/edita/exclui e define a cor do
  // badge, a ordem e qual é o tipo padrão. O item guarda o tipo como TEXTO
  // (pcp_itens.tipo) — a renomeação de um tipo reflete nos itens existentes.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_tipos (
      id         BIGSERIAL PRIMARY KEY,
      nome       VARCHAR(40) UNIQUE NOT NULL,
      cor        VARCHAR(7) NOT NULL DEFAULT '#3949AB',
      ordem      INTEGER NOT NULL DEFAULT 0,
      padrao     BOOLEAN NOT NULL DEFAULT FALSE,
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Seed idempotente: preserva os tipos atuais e suas cores (não altera nada já
  // existente; ON CONFLICT evita duplicar quando rodar de novo).
  await q(`
    INSERT INTO pcp_tipos (nome, cor, ordem, padrao) VALUES
      ('Produção nova',    '#3949AB', 10, TRUE),
      ('Retrabalho',       '#E65100', 20, FALSE),
      ('Higienização',     '#0D47A1', 30, FALSE),
      ('Carry-over 2025',  '#C1212D', 40, FALSE),
      ('Showroom',         '#7B1FA2', 50, FALSE)
    ON CONFLICT (nome) DO NOTHING
  `);

  // PCP: peças individuais — cada peça tem etiqueta própria (gerada pelo
  // sistema de pedidos) e baixa de produção própria. O item agrega qnt peças.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_pecas (
      id           BIGSERIAL PRIMARY KEY,
      item_id      BIGINT NOT NULL REFERENCES pcp_itens(id) ON DELETE CASCADE,
      numero       INTEGER NOT NULL,
      cod_barras   VARCHAR(64) UNIQUE,
      conclusao    DATE,
      concluida_por BIGINT,
      vinculada_em TIMESTAMPTZ,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (item_id, numero)
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_pecas_item ON pcp_pecas (item_id)`);

  // Upgrade do modelo anterior (etiqueta ficava no item): move o código para a
  // peça 1 e gera as peças de itens que ainda não têm. Idempotente.
  const { rows: temCodBarras } = await q(`
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'pcp_itens' AND column_name = 'cod_barras'
  `);
  if (temCodBarras.length) {
    await q(`
      INSERT INTO pcp_pecas (item_id, numero, cod_barras, conclusao)
      SELECT i.id, gs.n,
             CASE WHEN gs.n = 1 AND m.id IS NOT NULL THEN i.cod_barras END,
             i.conclusao
      FROM pcp_itens i
      LEFT JOIN (
        SELECT DISTINCT ON (cod_barras) id, cod_barras
        FROM pcp_itens WHERE cod_barras IS NOT NULL ORDER BY cod_barras, id
      ) m ON m.id = i.id
      CROSS JOIN LATERAL generate_series(1, GREATEST(i.qnt, 1)) AS gs(n)
      WHERE NOT EXISTS (SELECT 1 FROM pcp_pecas p WHERE p.item_id = i.id)
    `);
    await q(`ALTER TABLE pcp_itens DROP COLUMN cod_barras`);
  } else {
    await q(`
      INSERT INTO pcp_pecas (item_id, numero, conclusao)
      SELECT i.id, gs.n, i.conclusao
      FROM pcp_itens i
      CROSS JOIN LATERAL generate_series(1, GREATEST(i.qnt, 1)) AS gs(n)
      WHERE NOT EXISTS (SELECT 1 FROM pcp_pecas p WHERE p.item_id = i.id)
    `);
  }

  // PCP: status pode ser marcado como "final" (o 'fim' nesse status dá baixa)
  await q(`ALTER TABLE pcp_status ADD COLUMN IF NOT EXISTS final BOOLEAN NOT NULL DEFAULT FALSE`);

  // PCP: setores de produção (admin). Cada setor é associado a um status —
  // ao bipar 'início' do setor, a peça assume esse status.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_setores (
      id         BIGSERIAL PRIMARY KEY,
      nome       VARCHAR(60) UNIQUE NOT NULL,
      cor        VARCHAR(7) NOT NULL DEFAULT '#606060',
      ordem      INTEGER NOT NULL DEFAULT 0,
      status_id  BIGINT REFERENCES pcp_status(id) ON DELETE SET NULL,
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  // Permissões por aba (JSONB: { aba: 'none'|'ver'|'editar' }) no usuário
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS permissoes JSONB NOT NULL DEFAULT '{}'`);

  // Associação usuário ↔ setores (N:N)
  await q(`
    CREATE TABLE IF NOT EXISTS usuario_setores (
      user_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      setor_id BIGINT NOT NULL REFERENCES pcp_setores(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, setor_id)
    )
  `);

  // Roteiro de produção por produto: setores + dependências entre eles.
  // JSONB: [ { setor_id, depende_de: [setor_id, ...] }, ... ]
  await q(`ALTER TABLE pcp_produtos ADD COLUMN IF NOT EXISTS roteiro JSONB NOT NULL DEFAULT '[]'`);
  // F3 — de-para para o Núcleo de Produtos (:3070): a estrutura do PCP aponta
  // o SKU do produto lá para PUXAR o BOM com custo (enriquecimento OPCIONAL da
  // Saída de Materiais). NULL = sem enriquecimento. N:1 (várias estruturas → 1 SKU).
  await q(`ALTER TABLE pcp_produtos ADD COLUMN IF NOT EXISTS produto_sku VARCHAR(64)`);

  // Etapas de produção por peça (bipagem por setor: início/fim)
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_peca_etapas (
      id          BIGSERIAL PRIMARY KEY,
      peca_id     BIGINT NOT NULL REFERENCES pcp_pecas(id) ON DELETE CASCADE,
      setor_id    BIGINT NOT NULL REFERENCES pcp_setores(id) ON DELETE CASCADE,
      inicio      TIMESTAMPTZ,
      fim         TIMESTAMPTZ,
      inicio_por  BIGINT,
      fim_por     BIGINT,
      UNIQUE (peca_id, setor_id)
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_peca_etapas_peca ON pcp_peca_etapas (peca_id)`);

  // Qualidade: não conformidades
  await q(`
    CREATE TABLE IF NOT EXISTS nao_conformidades (
      id              BIGSERIAL PRIMARY KEY,
      pedido          VARCHAR(64),
      data_ocorrencia DATE NOT NULL,
      descricao       TEXT NOT NULL,
      causa_raiz      TEXT,
      acao_imediata   TEXT,
      acao_corretiva  TEXT,
      impacto         VARCHAR(16) NOT NULL DEFAULT 'Médio',
      status          VARCHAR(32) NOT NULL DEFAULT 'Aberta',
      responsavel     VARCHAR(128),
      prazo           DATE,
      setores         JSONB NOT NULL DEFAULT '[]',
      origens         JSONB NOT NULL DEFAULT '[]',
      created_by      BIGINT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_nc_data ON nao_conformidades (data_ocorrencia)`);
  await q(`CREATE INDEX IF NOT EXISTS idx_nc_status ON nao_conformidades (status)`);

  // ─── Corte / Ordem de Produção ──────────────────────────────────────────
  // Medidas por peça que alimentam o cálculo de cortes. Híbrido: chegam na
  // importação quando existirem e são editáveis no PCP. `medidas` (JSONB)
  // guarda entradas extras específicas de alguns produtos.
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS largura NUMERIC(8,2)`);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS altura  NUMERIC(8,2)`);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS medidas JSONB`);

  // Setor que imprime ordem de produção de corte (parâmetro marcado pelo admin).
  // Cada corte do produto aponta para um setor via cortes[].setor_id (JSONB).
  await q(`ALTER TABLE pcp_setores ADD COLUMN IF NOT EXISTS ordem_corte BOOLEAN NOT NULL DEFAULT FALSE`);

  // Log de impressão/reimpressão das ordens de corte (rastreabilidade).
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_ordem_corte_log (
      id         BIGSERIAL PRIMARY KEY,
      pedido     VARCHAR(64),
      setor_id   BIGINT REFERENCES pcp_setores(id) ON DELETE SET NULL,
      modo       VARCHAR(16) NOT NULL DEFAULT 'individual',
      tipo       VARCHAR(16) NOT NULL DEFAULT 'impressao',
      pedidos    JSONB NOT NULL DEFAULT '[]',
      por        BIGINT,
      por_nome   VARCHAR(128),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_ordem_corte_pedido ON pcp_ordem_corte_log (pedido)`);
  // 27/11/2026 — produção por etapas: cada documento do pedido (corte do tecido, corte dos perfis,
  // montagem…) registra a própria impressão em `modo` ('prod-tecido', 'prod-perfis', 'prod-montagem'…);
  // `detalhe` guarda a PARTE quando a montagem é impressa de uma parte só.
  await q(`ALTER TABLE pcp_ordem_corte_log ADD COLUMN IF NOT EXISTS detalhe VARCHAR(160)`);
  await q(`CREATE INDEX IF NOT EXISTS idx_ordem_corte_setor ON pcp_ordem_corte_log (setor_id)`);

  // Outbox do ciclo do pedido (norma de revisão, lente 2 — saga/pendência):
  // avanço automático que falhou com o Comercial fora do ar fica registrado
  // aqui e é re-tentado pelo agendador (comercial-client.iniciarRetryCiclo).
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_ciclo_pendencias (
      pedido     VARCHAR(64) PRIMARY KEY,
      alvo       VARCHAR(32) NOT NULL,
      quem       VARCHAR(128),
      tentativas INT NOT NULL DEFAULT 0,
      ultimo_erro TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  // Informações de NÍVEL DE PEDIDO vindas do Comercial na liberação (vendedor,
  // observações do pedido, modalidade) — alimentam a Ficha de Produção sem
  // depender do Comercial estar no ar na hora de imprimir.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_pedido_info (
      pedido       VARCHAR(64) PRIMARY KEY,
      comercial_id VARCHAR(64),
      cliente      VARCHAR(160),
      vendedor     VARCHAR(160),
      modalidade   VARCHAR(40),
      observacoes  TEXT,
      prazo_dias   INT,
      aprovado_fin DATE,
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // O pedido chegou do Comercial com desenho anexado (fabricação/instalação)?
  // Gravado na liberação; o arquivo em si fica no Comercial (proxy sob demanda).
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS desenho_fabricacao BOOLEAN NOT NULL DEFAULT FALSE`);
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS desenho_instalacao BOOLEAN NOT NULL DEFAULT FALSE`);
  // 27/11/2026 — produção por etapas: o pedido é produzido e instalado POR PARTES? NULL = automático
  // (producao.js pedidoPorPartes: dois grupos ou mais e o cômodo escrito nas peças); TRUE/FALSE = o PCP
  // forçou. A liberação não mexe nesta coluna.
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS por_partes BOOLEAN`);
  // 30/11/2026 — DATA DE ENTREGA do pedido (o Comercial é o dono: escolhida ao virar pedido ou na aprovação
  // do Financeiro; muda só com justificativa). Gravada na liberação, na alteração pelo PCP (entrega-sync.js)
  // e na sincronização periódica. NULL = pedido liberado antes desta versão (vale a data_cliente dos itens).
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS data_entrega DATE`);

  // Categoria de tecido POR COLEÇÃO (Lisa/Sheer/Vision...) — parametrizada pelo
  // PCP (não é o vendedor que escolhe); vira a variável `categoria` nas regras
  // de seleção automática da Estrutura do Produto.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_colecao_categorias (
      colecao_norm VARCHAR(160) PRIMARY KEY,
      colecao      VARCHAR(160) NOT NULL,
      categoria    VARCHAR(40)  NOT NULL,
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  // Config chave/valor do PCP (ex.: modo padrão da ordem de corte: individual|lote)
  await q(`CREATE TABLE IF NOT EXISTS pcp_config (chave VARCHAR(64) PRIMARY KEY, valor TEXT)`);
  await q(`INSERT INTO pcp_config (chave, valor) VALUES ('ordem_corte_modo_padrao', 'individual') ON CONFLICT (chave) DO NOTHING`);

  // ─── Spec estruturada do item (F1 — etiquetas/estrutura automática) ───────
  // A importação do Comercial (rota /api/comercial/.../liberar) preenche estes
  // campos; antes a spec chegava achatada em `observacoes`. Aditivo.
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS cliente     VARCHAR(160)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS colecao     VARCHAR(120)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS cor_tecido  VARCHAR(120)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS cor_perfil  VARCHAR(120)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS acionamento VARCHAR(120)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS ambiente    VARCHAR(120)`);
  // 27/11/2026 — o AMBIENTE da peça é o que foi ESCRITO NELA no Comercial (o cômodo), quando há;
  // o ambiente do pedido em que ela foi lançada (o bloco: "PARTE 1", um pavimento, um apartamento)
  // fica em `grupo_pedido`. `ambiente_origem` diz de onde veio o `ambiente`: 'peca' (escrito na
  // peça — é o cômodo da regra "uma largura de rolo por ambiente" do Núcleo v14.100), 'bloco' (o
  // nome do bloco) ou NULL (item liberado antes desta entrega: `bin/completar-ambiente.js` relê).
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS grupo_pedido    VARCHAR(120)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS ambiente_origem VARCHAR(10)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS atributos   JSONB NOT NULL DEFAULT '{}'`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS comercial_item_id VARCHAR(64)`);
  // SKU canônico do produto do MOTOR (Núcleo de Produtos :3070) vindo do item
  // do pedido do Comercial (v2.29+); NULL = item antigo/manual. Alimenta o
  // Planejamento de Corte via Núcleo (plano-corte-nucleo.html).
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS produto_sku VARCHAR(64)`);

  // ─── P0 do PLANEJAMENTO DE PRODUÇÃO (06/11/2026; espec docs/ESPEC-PLANEJAMENTO-PRODUCAO.md)
  // A peça do PCP carrega a especificação COMO FOI VENDIDA (tudo que o Núcleo
  // lê: produto/tecido/cor + seleções nucleo*), gravada na liberação do
  // Comercial. É o que alimenta a lista de materiais (/lista-materiais do
  // Núcleo v14.88). NULL = item anterior ao planejamento / entrada antiga.
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS spec_nucleo JSONB`);

  // Estruturas com SKU do Núcleo (§3.2 c): preenche `pcp_produtos.produto_sku`
  // pelo de-para evidente SÓ onde ainda está NULL (edição manual no editor de
  // Estrutura é preservada; idempotente). Rolô Soft/Premium são N:1 de
  // propósito (variantes com/sem plus, box… — as regras continuam decidindo);
  // romana/painel/PH25/PH50 ficam 1:1 e o casamento por SKU passa a acontecer.
  const DE_PARA_SKU = [
    ['soft-lisa-sem-plus', 'soft'], ['soft-lisa-com-plus', 'soft'], ['soft-lisa-bando-vision', 'soft'],
    ['soft-lisa-box-70', 'soft'], ['soft-sheer-trilho-plus', 'soft_sheer'], ['soft-sheer-bando-vision', 'soft_sheer'],
    ['premium-lisa-bando-vision', 'premium'], ['premium-lisa-trilho-plus', 'premium'],
    ['premium-vision-bando-vision', 'premium'], ['premium-vision-trilho-plus', 'premium'],
    ['premium-sheer-bando-vision', 'premium_sheer'], ['premium-sheer-trilho-plus', 'premium_sheer'],
    ['premium-lisa-box-90', 'premium'],
    ['motor-lisa-trilho-plus-47', 'premium47'], ['motor-lisa-bando-vision-47', 'premium47'],
    ['motor-sheer-trilho-plus-47', 'premium_sheer_47'], ['motor-sheer-bando-vision-47', 'premium_sheer_47'],
    ['motor-box-90-47', 'premium47'],
    ['intermed-plus-32-lisa', 'soft'], ['intermed-plus-32-sheer', 'soft_sheer'],
    ['intermed-bv-32-lisa', 'soft'], ['intermed-bv-32-sheer', 'soft_sheer'], ['intermed-plus-40-lisa', 'premium'],
    ['acoplada-bv-47-lisa', 'premium47'], ['acoplada-plus-47-lisa', 'premium47'],
    ['romana-padrao', 'romana'], ['romana-teto', 'romanateto'],
    ['painel-3-vias', 'painel3'], ['painel-4-vias', 'painel4'],
    ['ph-25mm', 'ph25'], ['ph-50mm-aluminio', 'ph50aluminiocad'], ['ph-50mm-mad-sintetica', 'ph50madsintcad'],
    ['ph-50mm-mad-natural', 'ph50madnatcad'], ['ph-50mm-pvc', 'ph50pvccad'],
  ];
  for (const [chave, sku] of DE_PARA_SKU) {
    await q(`UPDATE pcp_produtos SET produto_sku = $2, updated_at = now() WHERE chave = $1 AND produto_sku IS NULL`, [chave, sku]);
  }
  // P3 do planejamento (06/11/2026) — integração com o COMPRAS: OUTBOX das escritas
  // (requisição de compra e saída de produção; reenvio automático), registro das
  // REQUISIÇÕES feitas pela Necessidade de materiais (idempotentes por origem_ref)
  // e a marca de "materiais baixados no Compras" por peça (1ª bipagem ou manual).
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_compras_pendencias (
      id          BIGSERIAL PRIMARY KEY,
      tipo        VARCHAR(20) NOT NULL CHECK (tipo IN ('solicitacao','saida')),
      chave       VARCHAR(160) NOT NULL UNIQUE,
      payload     JSONB NOT NULL,
      tentativas  INT NOT NULL DEFAULT 0,
      ultimo_erro TEXT,
      bloqueada   BOOLEAN NOT NULL DEFAULT FALSE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_requisicoes (
      id          BIGSERIAL PRIMARY KEY,
      origem_ref  VARCHAR(120) NOT NULL UNIQUE,
      numero_sc   VARCHAR(30),
      status_sc   VARCHAR(20),
      horizonte   VARCHAR(20),
      pedidos     JSONB NOT NULL DEFAULT '[]'::jsonb,
      itens       JSONB NOT NULL DEFAULT '[]'::jsonb,
      data_necessidade DATE,
      observacoes TEXT,
      criado_por  BIGINT,
      criado_por_nome VARCHAR(160),
      enviada_em  TIMESTAMPTZ,
      erro        TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS materiais_baixados_em TIMESTAMPTZ`);
  // P2 do planejamento — CAPACIDADE por setor (peças por dia útil; NULL = sem
  // limite), PRIORIDADE do item (0 normal · 1 alta · 2 urgente) e a config do
  // calendário (dias úteis, folga antes da data prometida, semanas do horizonte).
  await q(`ALTER TABLE pcp_setores ADD COLUMN IF NOT EXISTS capacidade_dia NUMERIC(8,2)`);
  await q(`ALTER TABLE pcp_itens ADD COLUMN IF NOT EXISTS prioridade SMALLINT NOT NULL DEFAULT 0`);
  await q(`INSERT INTO pcp_config (chave, valor) VALUES ('carga_cfg', '{"dias_uteis":[1,2,3,4,5],"folga_dias":1,"semanas":2}') ON CONFLICT (chave) DO NOTHING`);
  // Roteiro por LINHA para as peças SEM Estrutura do Produto local (cortina,
  // cortina fixa, celular, vertical, toldo): nomes de setor em ordem. Editável
  // em pcp_config (JSON); ON CONFLICT DO NOTHING preserva a edição.
  await q(
    `INSERT INTO pcp_config (chave, valor) VALUES ('roteiro_linhas', $1) ON CONFLICT (chave) DO NOTHING`,
    [JSON.stringify({
      cortina: ['Corte', 'Montagem', 'Embalagem'], fixa: ['Corte', 'Montagem', 'Embalagem'],
      celular: ['Embalagem'], vertical: ['Montagem', 'Embalagem'], toldo: ['Embalagem'],
    })],
  );

  // ─── Etiquetas próprias (F2) ──────────────────────────────────────────────
  // Modelos parametrizáveis pelo admin: formato físico (mm), setores que usam,
  // campos exibidos (dicionário + atributos custom) e tipo de código impresso.
  // `setores = []` significa "vale para todos os setores" (fallback); um modelo
  // com o setor listado explicitamente tem prioridade sobre o fallback.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_etiqueta_modelos (
      id         BIGSERIAL PRIMARY KEY,
      nome       VARCHAR(80) UNIQUE NOT NULL,
      largura_mm NUMERIC(6,1) NOT NULL DEFAULT 100,
      altura_mm  NUMERIC(6,1) NOT NULL DEFAULT 24,
      setores    JSONB NOT NULL DEFAULT '[]',
      campos     JSONB NOT NULL DEFAULT '[]',
      codigo     VARCHAR(10) NOT NULL DEFAULT 'AMBOS',
      padrao     BOOLEAN NOT NULL DEFAULT FALSE,
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Seed: modelo 100×24mm (térmica contínua Argox iX4-250 — formato atual do
  // cliente, "Etiqueta Produção 10.40 x 2.50" do SYSOP), campos espelhando a
  // etiqueta de referência. Idempotente; o admin edita depois.
  await q(`
    INSERT INTO pcp_etiqueta_modelos (nome, largura_mm, altura_mm, setores, campos, codigo, padrao)
    VALUES ('Produção 100×24 (padrão)', 100, 24, '[]', $1::jsonb, 'AMBOS', TRUE)
    ON CONFLICT (nome) DO NOTHING
  `, [JSON.stringify([
    { chave: 'pedido',       rotulo: 'Pedido',   tam: 'G', negrito: true },
    { chave: 'peca',         rotulo: 'Peça',     tam: 'G', negrito: true },
    { chave: 'produto',      rotulo: '',         tam: 'G', negrito: true },
    { chave: 'medidas',      rotulo: 'Med',      tam: 'G', negrito: true },
    { chave: 'colecao',      rotulo: 'Col',      tam: 'M', negrito: false },
    { chave: 'cor_tecido',   rotulo: 'Cor Tec',  tam: 'M', negrito: false },
    { chave: 'acionamento',  rotulo: 'Acion',    tam: 'M', negrito: false },
    { chave: 'ambiente',     rotulo: 'Amb',      tam: 'M', negrito: false },
    { chave: 'data_cliente', rotulo: 'Prazo',    tam: 'M', negrito: false },
    { chave: 'cliente',      rotulo: 'Cliente',  tam: 'P', negrito: false },
    { chave: 'marca',        rotulo: '',         tam: 'P', negrito: false },
  ])]);

  // Log de impressão/reimpressão de etiquetas (rastreabilidade, igual à ordem
  // de corte). `pecas` = [{ id, codigo }] impressas na tacada.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_etiqueta_log (
      id         BIGSERIAL PRIMARY KEY,
      pedido     VARCHAR(64),
      pedidos    JSONB NOT NULL DEFAULT '[]',
      setor_id   BIGINT REFERENCES pcp_setores(id) ON DELETE SET NULL,
      modelo_id  BIGINT REFERENCES pcp_etiqueta_modelos(id) ON DELETE SET NULL,
      pecas      JSONB NOT NULL DEFAULT '[]',
      tipo       VARCHAR(16) NOT NULL DEFAULT 'impressao',
      por        BIGINT,
      por_nome   VARCHAR(128),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_etiqueta_log_pedido ON pcp_etiqueta_log (pedido)`);
  // 07/12/2026 — o DESENHO da etiqueta (onde vai o código, tamanho do QR e das barras, margem). NULL = o desenho de
  // sempre (campos à esquerda, barras e QR à direita): o modelo que ninguém editou sai igual ao de antes.
  await q(`ALTER TABLE pcp_etiqueta_modelos ADD COLUMN IF NOT EXISTS layout JSONB`);
  // 29/11/2026 — em que SEQUÊNCIA do plano de produção as etiquetas saíram (por setor) e a ordem do plano usado
  await q(`ALTER TABLE pcp_etiqueta_log ADD COLUMN IF NOT EXISTS detalhe JSONB`);

  // ─── Regras de seleção automática da Estrutura do Produto (F3) ───────────
  // Cada regra aponta para UMA estrutura (pcp_produtos) e tem condições em E
  // sobre a spec estruturada do item (F1): [{ campo, operador, valor, valor2? }].
  // Menor prioridade avalia primeiro; a primeira que casar vence. Item sem
  // regra que case fica com produto_id NULL = "estrutura pendente" na fila.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_estrutura_regras (
      id         BIGSERIAL PRIMARY KEY,
      descricao  VARCHAR(160) NOT NULL,
      produto_id BIGINT NOT NULL REFERENCES pcp_produtos(id) ON DELETE CASCADE,
      prioridade INTEGER NOT NULL DEFAULT 100,
      condicoes  JSONB NOT NULL DEFAULT '[]',
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_estrutura_regras_prio ON pcp_estrutura_regras (prioridade, id)`);

  // ─── Expedição: gavetas (Fase C do ciclo do pedido) ───────────────────────
  // Peça embalada (baixa) é GUARDADA numa gaveta bipando a etiqueta; a
  // logística consulta onde cada peça está (via /api/integracao) e RETIRA na
  // hora da instalação. Quando todas as peças de um PED-… estão guardadas, o
  // pedido federado avança sozinho para NA_EXPEDICAO no Comercial.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_gavetas (
      id         BIGSERIAL PRIMARY KEY,
      nome       VARCHAR(60) UNIQUE NOT NULL,
      descricao  VARCHAR(160) NOT NULL DEFAULT '',
      ordem      INTEGER NOT NULL DEFAULT 0,
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS gaveta_id BIGINT REFERENCES pcp_gavetas(id) ON DELETE SET NULL`);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS guardada_em TIMESTAMPTZ`);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS guardada_por BIGINT`);
  await q(`CREATE INDEX IF NOT EXISTS idx_pecas_gaveta ON pcp_pecas (gaveta_id)`);

  // Movimentações da expedição (entrada/transferência/saída por peça)
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_expedicao_log (
      id          BIGSERIAL PRIMARY KEY,
      peca_id     BIGINT REFERENCES pcp_pecas(id) ON DELETE SET NULL,
      codigo      VARCHAR(64),
      pedido      VARCHAR(64),
      gaveta_id   BIGINT REFERENCES pcp_gavetas(id) ON DELETE SET NULL,
      gaveta_nome VARCHAR(60),
      acao        VARCHAR(16) NOT NULL,
      por         BIGINT,
      por_nome    VARCHAR(128),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_expedicao_log_pedido ON pcp_expedicao_log (pedido)`);

  // ─── Fotos p/ e-commerce (mini-PWA /pcp/fotos/) ───────────────────────────
  // Registro = uma peça fotografada com a spec (mesmo vocabulário da F1) +
  // N arquivos de foto no disco (uploads/ecommerce, fora do git).
  await q(`
    CREATE TABLE IF NOT EXISTS ecommerce_fotos_registros (
      id          BIGSERIAL PRIMARY KEY,
      titulo      VARCHAR(160) NOT NULL DEFAULT '',
      familia     VARCHAR(40),
      produto     VARCHAR(160),
      acabamento  VARCHAR(120),
      trilho_plus BOOLEAN,
      bando       BOOLEAN,
      colecao     VARCHAR(120),
      cor_tecido  VARCHAR(120),
      cor_perfil  VARCHAR(120),
      largura_cm  NUMERIC(8,2),
      altura_cm   NUMERIC(8,2),
      acionamento VARCHAR(60),
      comando     VARCHAR(60),
      observacoes TEXT NOT NULL DEFAULT '',
      criado_por  BIGINT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS ecommerce_fotos_arquivos (
      id          BIGSERIAL PRIMARY KEY,
      registro_id BIGINT NOT NULL REFERENCES ecommerce_fotos_registros(id) ON DELETE CASCADE,
      arquivo     VARCHAR(200) NOT NULL,
      mime        VARCHAR(60) NOT NULL DEFAULT 'image/jpeg',
      tamanho     INTEGER,
      ordem       INTEGER NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`CREATE INDEX IF NOT EXISTS idx_ecommerce_fotos_reg ON ecommerce_fotos_arquivos (registro_id)`);

  // ─── 29/11/2026 — A ESTRUTURA DO PCP NOS DOCUMENTOS DE PRODUÇÃO + PLANEJADO × CONSUMIDO ─────
  // Pedido do cliente (29/11): cruzar os cortes com as fórmulas de desconto do PCP, separar o material
  // pela lista do PCP dividindo PRODUÇÃO × INSTALAÇÃO, e o procedimento "planejado × efetivamente
  // consumido" — tudo por cadastro.
  //
  // (a) `variantes_nucleo`: a que VARIANTES do plano de corte do Núcleo a Estrutura corresponde — é por
  //     elas que a peça acha a sua Estrutura quando o PCP não escolheu uma no item. NULL = nunca
  //     preenchida (o de-para abaixo entra UMA vez); '[]' = o PCP esvaziou de propósito (não volta).
  await q(`ALTER TABLE pcp_produtos ADD COLUMN IF NOT EXISTS variantes_nucleo JSONB`);
  for (const [chave, variante] of DE_PARA_VARIANTE) {
    await q(
      `UPDATE pcp_produtos SET variantes_nucleo = $2::jsonb, updated_at = now() WHERE chave = $1 AND variantes_nucleo IS NULL`,
      [chave, JSON.stringify([variante])],
    );
  }
  // (b) parâmetros da produção (fonte dos cortes, tolerâncias, palavras do material de instalação):
  //     ON CONFLICT DO NOTHING preserva o que o PCP gravou na tela de Parâmetros
  await q(
    `INSERT INTO pcp_config (chave, valor) VALUES ('producao_cfg', $1) ON CONFLICT (chave) DO NOTHING`,
    [JSON.stringify(PRODUCAO_CFG_PADRAO)],
  );
  // (c) ALTURA DO TECIDO SHEER nas Estruturas — decisão do cliente de 27/11/2026: *"é o dobro da altura
  //     + a folga cadastrada por tubo"* (o Núcleo já corta assim desde a v14.101). As Estruturas do seed
  //     traziam "altura + folga", a metade do tecido que a peça leva. Corrige UMA vez (marca em
  //     pcp_config) e só a fórmula que ainda é a do seed — fórmula editada no PCP fica como está.
  const { rows: marcaSheer } = await q(
    `INSERT INTO pcp_config (chave, valor) VALUES ('migracao_sheer_altura_dobro', $1) ON CONFLICT (chave) DO NOTHING RETURNING chave`,
    [new Date().toISOString()],
  );
  if (marcaSheer.length) {
    const semEspaco = (f) => String(f || '').replace(/\s+/g, '').toLowerCase();
    for (const [chave, antiga, nova] of SHEER_ALTURA_DOBRO) {
      const { rows } = await q('SELECT id, cortes FROM pcp_produtos WHERE chave = $1', [chave]);
      if (!rows[0] || !Array.isArray(rows[0].cortes)) continue;
      let mudou = false;
      const cortes = rows[0].cortes.map((c) => {
        const ehAlturaDoTecido = /tecido/i.test(String(c.nome || '')) && String(c.dim || 'L').toUpperCase() === 'A';
        if (ehAlturaDoTecido && semEspaco(c.formula) === semEspaco(antiga)) { mudou = true; return { ...c, formula: nova }; }
        return c;
      });
      if (mudou) await q('UPDATE pcp_produtos SET cortes = $2::jsonb, updated_at = now() WHERE id = $1', [rows[0].id, JSON.stringify(cortes)]);
    }
  }
  // (c2) 08/12/2026 — correção do cliente: *"a fórmula é (3,03 + 0,15) × 2 + a regra da faixa"* — a folga do
  //      tubo vale nas DUAS camadas do sheer (o Núcleo corta assim desde a v14.107). Corrige UMA vez (marca em
  //      pcp_config) e só a fórmula que é uma das conhecidas (a de 29/11 e, na Bandô Vision, o "(A+20)*2" que o
  //      PCP pôs em 01/12 para compensar a regra errada) — qualquer outra edição do PCP fica como está.
  const { rows: marcaFolga } = await q(
    `INSERT INTO pcp_config (chave, valor) VALUES ('migracao_sheer_folga_dobrada', $1) ON CONFLICT (chave) DO NOTHING RETURNING chave`,
    [new Date().toISOString()],
  );
  if (marcaFolga.length) {
    const semEspaco = (f) => String(f || '').replace(/\s+/g, '').toLowerCase();
    for (const [chave, antigas, nova] of SHEER_FOLGA_DOBRADA) {
      const { rows } = await q('SELECT id, cortes FROM pcp_produtos WHERE chave = $1', [chave]);
      if (!rows[0] || !Array.isArray(rows[0].cortes)) continue;
      let mudou = false;
      const cortes = rows[0].cortes.map((c) => {
        const ehAlturaDoTecido = /tecido/i.test(String(c.nome || '')) && String(c.dim || 'L').toUpperCase() === 'A';
        if (ehAlturaDoTecido && antigas.some((a) => semEspaco(c.formula) === semEspaco(a))) { mudou = true; return { ...c, formula: nova }; }
        return c;
      });
      if (mudou) await q('UPDATE pcp_produtos SET cortes = $2::jsonb, updated_at = now() WHERE id = $1', [rows[0].id, JSON.stringify(cortes)]);
    }
  }
  // (c3) 09/12/2026 — o PERFIL QUE DÁ A SEQUÊNCIA no Corte dos perfis. Pedido do cliente: *"quando cortar o bandô da
  //      peça PP89-1, quando for cortar o tubo, a base duo e o rolete devem estar na mesma sequência do bandô"*. A guia
  //      automática é a que custa menos barras a mais (pode não ser o bandô); por isso grava UMA vez (marca em
  //      pcp_config) «Bandô Vision» — como está escrito numa Estrutura ativa — e só quando os parâmetros gravados ainda
  //      não têm a chave `perfil_guia` (quem já escolheu na tela fica como está; trocar depois é em Parâmetros).
  const { rows: marcaGuia } = await q(
    `INSERT INTO pcp_config (chave, valor) VALUES ('migracao_perfil_guia_bando', $1) ON CONFLICT (chave) DO NOTHING RETURNING chave`,
    [new Date().toISOString()],
  );
  if (marcaGuia.length) {
    const { rows: cfgGravada } = await q(`SELECT valor FROM pcp_config WHERE chave = 'producao_cfg'`);
    let cfg = null;
    try { cfg = cfgGravada[0] ? JSON.parse(cfgGravada[0].valor) : null; } catch { cfg = null; }
    if (cfg && typeof cfg === 'object' && !Array.isArray(cfg) && !Object.prototype.hasOwnProperty.call(cfg, 'perfil_guia')) {
      const { rows: estruturas } = await q('SELECT cortes FROM pcp_produtos WHERE ativo = TRUE ORDER BY id');
      let bando = null;
      for (const e of estruturas) {
        for (const c of (Array.isArray(e.cortes) ? e.cortes : [])) {
          if (papelDoCorte(c) !== 'barra') continue;
          const m = String((c.perfil != null && String(c.perfil).trim()) || c.nome || '').trim();
          if (m && chaveMaterial(m) === 'bando vision') { bando = m; break; }
        }
        if (bando) break;
      }
      if (bando) {
        await q(`UPDATE pcp_config SET valor = $1 WHERE chave = 'producao_cfg'`, [JSON.stringify({ ...cfg, perfil_guia: bando })]);
        await q(`UPDATE pcp_config SET valor = $1 WHERE chave = 'migracao_perfil_guia_bando'`, [`${new Date().toISOString()} perfil_guia=${bando}`]);
      }
    }
  }
  // 11/12/2026 — a ordem vem do perfil de CIMA da peça (bandô vision ou trilho plus) e, sem nenhum dos dois, do tubo (pedido do
  // cliente): onde a guia gravada é só o «Bandô Vision», passa a «Bandô Vision, Trilho Plus, Tubo» — UMA vez (a escolha feita
  // depois na tela fica; `producao.js niveisDaSequencia`)
  const { rows: marcaTopo } = await q(
    `INSERT INTO pcp_config (chave, valor) VALUES ('migracao_perfil_guia_topo', $1) ON CONFLICT (chave) DO NOTHING RETURNING chave`,
    [new Date().toISOString()],
  );
  if (marcaTopo.length) {
    const { rows: cfgTopo } = await q(`SELECT valor FROM pcp_config WHERE chave = 'producao_cfg'`);
    let cfg = null;
    try { cfg = cfgTopo[0] ? JSON.parse(cfgTopo[0].valor) : null; } catch { cfg = null; }
    if (cfg && typeof cfg === 'object' && !Array.isArray(cfg) && typeof cfg.perfil_guia === 'string' && chaveMaterial(cfg.perfil_guia) === 'bando vision') {
      const novo = `${cfg.perfil_guia.trim()}, Trilho Plus, Tubo`;
      await q(`UPDATE pcp_config SET valor = $1 WHERE chave = 'producao_cfg'`, [JSON.stringify({ ...cfg, perfil_guia: novo })]);
      await q(`UPDATE pcp_config SET valor = $1 WHERE chave = 'migracao_perfil_guia_topo'`, [`${new Date().toISOString()} perfil_guia=${novo}`]);
    }
  }
  // a ORDEM DE PRIORIDADE das partes do pedido (a ordem de entrega): o corte segue por rodadas nessa ordem.
  // NULL = a ordem natural dos nomes ("PARTE 1", "PARTE 2"…); a liberação não mexe nela.
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS ordem_partes JSONB`);
  // 11/12/2026 — o JÁ CORTADO: as marcas do PCP (peças e rodadas cortadas) até a próxima emissão e a versão que travou
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS cortado JSONB`);
  // 11/12/2026 — a BAIXA DO CORTE pelo Lote de produção (`corte-feito-db.js`): as marcas por coisa (tecido · perfis) da versão
  // em vigor do plano e, na etapa, o que foi registrado à mão (só isso se desfaz por lá — a bipagem fica)
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS corte_feito JSONB`);
  await q(`ALTER TABLE pcp_peca_etapas ADD COLUMN IF NOT EXISTS inicio_manual BOOLEAN NOT NULL DEFAULT false`);
  await q(`ALTER TABLE pcp_peca_etapas ADD COLUMN IF NOT EXISTS fim_manual BOOLEAN NOT NULL DEFAULT false`);
  // a SEQUÊNCIA DO CORTE escolhida para este pedido: 'partes' (rodadas por parte) | 'pedido' (inteiro, uma
  // largura de rolo / um perfil por vez); NULL = o padrão da fábrica (`producao_cfg.sequencia_de_corte`)
  await q(`ALTER TABLE pcp_pedido_info ADD COLUMN IF NOT EXISTS sequencia_corte VARCHAR(10)`);
  // (d) PLANO EMITIDO — o retrato do plano de produção do pedido (cortes, rolos, barras, materiais) no
  //     momento em que a ordem foi emitida. É contra ELE que se compara o que foi consumido; os documentos
  //     de um pedido emitido imprimem o retrato (não recalculam), e reemitir cria outra versão.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_producao_emissoes (
      id         BIGSERIAL PRIMARY KEY,
      pedido     VARCHAR(64) NOT NULL,
      versao     INTEGER NOT NULL,
      plano      JSONB NOT NULL,
      resumo     JSONB NOT NULL DEFAULT '{}'::jsonb,
      origem     VARCHAR(20) NOT NULL DEFAULT 'emissao',
      motivo     TEXT,
      por        BIGINT,
      por_nome   VARCHAR(160),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (pedido, versao)
    )`);
  // (e) MOTIVOS do desvio entre o planejado e o consumido (cadastro; o seed entra só com a tabela vazia)
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_motivos_desvio (
      id         BIGSERIAL PRIMARY KEY,
      nome       VARCHAR(120) NOT NULL UNIQUE,
      ordem      INTEGER NOT NULL DEFAULT 0,
      ativo      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  const { rows: temMotivo } = await q('SELECT 1 FROM pcp_motivos_desvio LIMIT 1');
  if (!temMotivo.length) {
    const motivos = [
      'Erro de corte (medida errada)', 'Defeito no material (mancha, risco, amassado)', 'Rolo ou barra menor que o padrão',
      'Medida da peça alterada depois do plano', 'Retrabalho (peça refeita)', 'Plano de corte não seguido',
      'Sobra de outro pedido aproveitada', 'Material trocado por outro equivalente', 'Perda na montagem (quebra, extravio)', 'Outro (descrever na observação)',
    ];
    for (let i = 0; i < motivos.length; i += 1) {
      await q('INSERT INTO pcp_motivos_desvio (nome, ordem) VALUES ($1, $2) ON CONFLICT (nome) DO NOTHING', [motivos[i], (i + 1) * 10]);
    }
  }
  // (f) CONSUMO REAL — o apontamento, por material do plano emitido. `chave` identifica a linha planejada
  //     (o rolo, o perfil, o componente da parte); um lançamento por linha (lançar de novo corrige).
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_consumo_real (
      id           BIGSERIAL PRIMARY KEY,
      pedido       VARCHAR(64) NOT NULL,
      etapa        VARCHAR(20) NOT NULL CHECK (etapa IN ('tecido','perfis','producao','instalacao')),
      chave        VARCHAR(300) NOT NULL,
      descricao    VARCHAR(300) NOT NULL DEFAULT '',
      unidade      VARCHAR(12) NOT NULL DEFAULT '',
      versao_plano INTEGER,
      planejado    NUMERIC(14,3),
      consumido    NUMERIC(14,3) NOT NULL,
      sobra        NUMERIC(14,3),
      motivo_id    BIGINT REFERENCES pcp_motivos_desvio(id) ON DELETE SET NULL,
      obs          TEXT,
      por          BIGINT,
      por_nome     VARCHAR(160),
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (pedido, etapa, chave)
    )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_consumo_real_pedido ON pcp_consumo_real (pedido)`);
  // (f2) 08/12/2026 — o HISTÓRICO das mudanças em massa da tela "Materiais das estruturas" (renomear, material da
  //      barra, destino…): cada mudança guarda as Estruturas como estavam ANTES e como ficaram — é o que permite
  //      ver quem mudou o quê e DESFAZER (a "Base Quadrada Baixa" no Corte dos perfis do sheer veio de uma mudança dessas)
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_estrutura_mudancas (
      id                BIGSERIAL PRIMARY KEY,
      tipo              VARCHAR(20) NOT NULL,
      nome              VARCHAR(160) NOT NULL,
      mudanca           JSONB NOT NULL,
      resumo            TEXT,
      estruturas        JSONB NOT NULL DEFAULT '[]'::jsonb,
      custo_novas       JSONB,
      por               BIGINT,
      por_nome          VARCHAR(160),
      created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      desfeita_em       TIMESTAMPTZ,
      desfeita_por      BIGINT,
      desfeita_por_nome VARCHAR(160),
      confirmadas       JSONB
    )`);
  // 09/12/2026 — a CONFIRMAÇÃO da prévia ("Conferi — é o mesmo perfil"): os pares corte × material da barra que o PCP
  // confirmou dividir a barra; enquanto a mudança está em vigor, o lote não avisa "MATERIAL DA BARRA" para esses pares
  await q(`ALTER TABLE pcp_estrutura_mudancas ADD COLUMN IF NOT EXISTS confirmadas JSONB`);
  // 08/12/2026 — CUSTO REAL DA MATÉRIA-PRIMA do pedido (só administrador): cada registro é um retrato (as linhas com o
  // usado, a perda e o custo unitário daquele momento) — registrar de novo acrescenta outro; o último é o que vale
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_custo_real (
      id           BIGSERIAL PRIMARY KEY,
      pedido       VARCHAR(64) NOT NULL,
      versao_plano INTEGER,
      etapas       JSONB NOT NULL,
      totais       JSONB NOT NULL,
      ajustes      JSONB NOT NULL DEFAULT '[]'::jsonb,
      obs          TEXT,
      por          BIGINT,
      por_nome     VARCHAR(160),
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_custo_real_pedido ON pcp_custo_real (pedido, id DESC)`);

  // ── ESTOQUE DE TECIDO (04/12/2026) ─────────────────────────────────────────────────────────────
  // Os ROLOS de tecido que a fábrica tem, cada um com o seu comprimento, para o plano de corte do tecido
  // usar os rolos reais (em vez de supor rolos iguais de 50 m). `grupo` = rolos "iguais" (mesmo tom/faixa):
  // o mesmo rótulo + mesma coleção/cor/largura = sem diferença entre si — só rolos iguais podem dividir um
  // cômodo maior que um rolo. `faixa_*_cm` = a faixa do sheer DESTE rolo (as duas nulas = o padrão da
  // coleção, no Núcleo). Regras e escrita: server/src/tecido-estoque.js (puro) + tecido-estoque-db.js.
  // Código do rolo: R-0001, R-0002… pela sequência (passa de 4 dígitos sem truncar — ver tecido-estoque-db.js).
  await q(`CREATE SEQUENCE IF NOT EXISTS pcp_tecido_rolo_seq`);
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_tecido_rolos (
      id              SERIAL PRIMARY KEY,
      codigo          VARCHAR(20) NOT NULL UNIQUE,
      colecao         VARCHAR(200) NOT NULL,
      cor             VARCHAR(100) NOT NULL DEFAULT '',
      largura_m       NUMERIC(6,3) NOT NULL CHECK (largura_m > 0),
      metros          NUMERIC(8,2) NOT NULL CHECK (metros >= 0),
      metros_entrada  NUMERIC(8,2),
      grupo           VARCHAR(40),
      lote            VARCHAR(80),
      faixa_tecido_cm NUMERIC(6,2),
      faixa_tela_cm   NUMERIC(6,2),
      situacao        VARCHAR(20) NOT NULL DEFAULT 'disponivel' CHECK (situacao IN ('disponivel','esgotado','inativo')),
      obs             TEXT,
      criado_por      INT,
      criado_por_nome VARCHAR(120),
      criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
      atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tecido_rolos_tecido ON pcp_tecido_rolos (colecao, cor, largura_m)`);
  // ETIQUETA DO ROLO (08/12/2026): quantas vezes a etiqueta do rolo foi impressa e a última vez — a tela do estoque
  // mostra "sem etiqueta" no rolo que ainda não tem (imprimir não é editar o rolo: `atualizado_em` não muda).
  await q(`ALTER TABLE pcp_tecido_rolos ADD COLUMN IF NOT EXISTS etiqueta_vezes INT NOT NULL DEFAULT 0`);
  await q(`ALTER TABLE pcp_tecido_rolos ADD COLUMN IF NOT EXISTS etiqueta_em TIMESTAMPTZ`);
  // RESERVAS: os metros de cada rolo que o plano EMITIDO de um pedido vai usar (gravadas na emissão do plano;
  // limpas pela baixa do pedido, pela sobra registrada ou pela reemissão). Um registro por rolo × pedido.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_tecido_reservas (
      id        SERIAL PRIMARY KEY,
      rolo_id   INT NOT NULL REFERENCES pcp_tecido_rolos(id) ON DELETE CASCADE,
      pedido    VARCHAR(64) NOT NULL,
      metros    NUMERIC(8,2) NOT NULL CHECK (metros >= 0),
      versao    INT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (rolo_id, pedido)
    )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tecido_reservas_pedido ON pcp_tecido_reservas (pedido)`);
  // 14/12/2026 (R3-01) — o que o pedido JÁ CORTOU do rolo e já SAIU dos metros dele (sobra medida ou baixa pelo plano): na
  // reemissão essas mantas não são reservadas de novo nem descontadas outra vez do rolo. Um registro por pedido × rolo.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_tecido_descontado (
      pedido    VARCHAR(64) NOT NULL,
      rolo_id   INT NOT NULL REFERENCES pcp_tecido_rolos(id) ON DELETE CASCADE,
      metros    NUMERIC(10,2) NOT NULL CHECK (metros >= 0),
      origem    VARCHAR(12) NOT NULL,
      em        TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (pedido, rolo_id)
    )`);
  // DIVISÃO À MÃO (07/12/2026): o rolo que o PCP escolheu para cada peça de um cômodo maior que um rolo. O plano de
  // corte (Núcleo v14.106, `rolo_fixo`) respeita; peça sem linha aqui = o plano escolhe. Some com a peça ou com o rolo.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_tecido_divisao (
      pedido    VARCHAR(64) NOT NULL,
      peca_id   INT NOT NULL REFERENCES pcp_pecas(id) ON DELETE CASCADE,
      rolo_id   INT NOT NULL REFERENCES pcp_tecido_rolos(id) ON DELETE CASCADE,
      por       INT,
      por_nome  VARCHAR(120),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (pedido, peca_id)
    )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_tecido_divisao_rolo ON pcp_tecido_divisao (rolo_id)`);
  // 15/12/2026 (2026.12.15b) — a BAIXA MANUAL DA EMBALAGEM pelo Lote de produção (por parte e por etiqueta): uma linha por baixa,
  // com o que ela criou e mudou (`detalhe`: as etapas, as peças, o status dos itens) — é por ela que o DESFAZER volta exatamente
  // aquilo (nunca a etapa da bipagem nem a do Já cortado). `tipo` deixa a tabela servir a outra baixa à mão no futuro.
  await q(`
    CREATE TABLE IF NOT EXISTS pcp_baixas_manuais (
      id                BIGSERIAL PRIMARY KEY,
      pedido            VARCHAR(64) NOT NULL,
      tipo              VARCHAR(20) NOT NULL DEFAULT 'embalagem',
      descricao         VARCHAR(160),
      pecas             INTEGER NOT NULL DEFAULT 0,
      etapas            INTEGER NOT NULL DEFAULT 0,
      detalhe           JSONB NOT NULL DEFAULT '{}'::jsonb,
      por               BIGINT,
      por_nome          VARCHAR(160),
      em                TIMESTAMPTZ NOT NULL DEFAULT now(),
      desfeita_em       TIMESTAMPTZ,
      desfeita_por      BIGINT,
      desfeita_por_nome VARCHAR(160),
      desfeita          JSONB
    )`);
  await q(`CREATE INDEX IF NOT EXISTS idx_baixas_manuais_pedido ON pcp_baixas_manuais (pedido, id)`);
  // 16/12/2026 (2026.12.16b) — A BAIXA DA INSTALAÇÃO (Lote → 4 · Entrega e instalação): a peça instalada no cliente sai das
  // próximas impressões do documento 4. Só a marca — não mexe nas etapas, na embalagem, no Comercial nem na Logística
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS instalada_em TIMESTAMPTZ`);
  await q(`ALTER TABLE pcp_pecas ADD COLUMN IF NOT EXISTS instalada_por VARCHAR(160)`);
  // a sequência nunca fica ATRÁS do maior código gravado (banco montado de um retrato — CSV sem a sequência —
  // daria "R-0001 já existe" no 1º rolo novo). Só avança: código de rolo excluído não volta a ser usado.
  await q(`
    DO $$
    DECLARE mx BIGINT; lv BIGINT; chamado BOOLEAN;
    BEGIN
      SELECT COALESCE(MAX(substring(codigo FROM 3)::bigint), 0) INTO mx FROM pcp_tecido_rolos WHERE codigo ~ '^R-[0-9]{1,15}$';
      SELECT last_value, is_called INTO lv, chamado FROM pcp_tecido_rolo_seq;
      IF mx > 0 AND (mx > lv OR (mx = lv AND NOT chamado)) THEN
        PERFORM setval('pcp_tecido_rolo_seq', mx, TRUE);
      END IF;
    END $$`);
}

// Estrutura do PCP → variante do plano de corte do Núcleo (as 34 estruturas do cadastro oficial; 13
// variantes do Núcleo não têm Estrutura no PCP — a peça delas segue só pelo Núcleo até alguém cadastrar).
export const DE_PARA_VARIANTE = [
  ['soft-lisa-sem-plus', 'soft_lisa_semplus'], ['soft-lisa-com-plus', 'soft_lisa_plus'], ['soft-lisa-bando-vision', 'soft_lisa_bando'],
  ['soft-lisa-box-70', 'soft_lisa_box70'], ['soft-sheer-trilho-plus', 'soft_sheer_plus'], ['soft-sheer-bando-vision', 'soft_sheer_bando'],
  ['premium-lisa-bando-vision', 'prem_lisa_bando_40'], ['premium-lisa-trilho-plus', 'prem_lisa_plus_40'],
  ['premium-vision-bando-vision', 'prem_vis_bando_40'], ['premium-vision-trilho-plus', 'prem_vis_plus_40'],
  ['premium-sheer-bando-vision', 'prem_sheer_bando_40'], ['premium-sheer-trilho-plus', 'prem_sheer_plus_40'],
  ['premium-lisa-box-90', 'prem_box90_40'],
  ['motor-lisa-trilho-plus-47', 'mot_lisa_plus_47'], ['motor-lisa-bando-vision-47', 'mot_lisa_bando_47'],
  ['motor-sheer-trilho-plus-47', 'mot_sheer_plus_47'], ['motor-sheer-bando-vision-47', 'mot_sheer_bando_47'],
  ['motor-box-90-47', 'mot_box90_47'],
  ['intermed-plus-32-lisa', 'int_plus_32_lisa'], ['intermed-plus-32-sheer', 'int_plus_32_sheer'],
  ['intermed-bv-32-lisa', 'int_bv_32_lisa'], ['intermed-bv-32-sheer', 'int_bv_32_sheer'], ['intermed-plus-40-lisa', 'int_plus_40_lisa'],
  ['acoplada-bv-47-lisa', 'aco_bv_47_lisa'], ['acoplada-plus-47-lisa', 'aco_plus_47_lisa'],
  ['romana-padrao', 'romana'], ['romana-teto', 'romana_teto'],
  ['painel-3-vias', 'painel_3vias'], ['painel-4-vias', 'painel_4vias'],
  ['ph-25mm', 'ph25'], ['ph-50mm-aluminio', 'ph50_aluminio'], ['ph-50mm-mad-sintetica', 'ph50_mad_sintetica'],
  ['ph-50mm-mad-natural', 'ph50_mad_natural'], ['ph-50mm-pvc', 'ph50_pvc'],
];
// Estrutura sheer → [fórmula do seed, fórmula certa] da altura do tecido: 2 × altura + a folga do tubo
// (32 mm = 15 cm · 40 e 47 mm = 20 cm — a tabela `enrolTubo` do Núcleo, a mesma do consumo).
// 08/12/2026 — (altura + folga do tubo) × 2: [chave, fórmulas antigas aceitas, fórmula nova] (tubo 32 = 15; 40 e 47 = 20)
export const SHEER_FOLGA_DOBRADA = [
  ['soft-sheer-trilho-plus', ['2*A + 15'], '(A + 15) * 2'], ['soft-sheer-bando-vision', ['2*A + 15', '(A+20)*2'], '(A + 15) * 2'],
  ['intermed-plus-32-sheer', ['2*A + 15'], '(A + 15) * 2'], ['intermed-bv-32-sheer', ['2*A + 15'], '(A + 15) * 2'],
  ['premium-sheer-bando-vision', ['2*A + 20'], '(A + 20) * 2'], ['premium-sheer-trilho-plus', ['2*A + 20'], '(A + 20) * 2'],
  ['motor-sheer-trilho-plus-47', ['2*A + 20'], '(A + 20) * 2'], ['motor-sheer-bando-vision-47', ['2*A + 20'], '(A + 20) * 2'],
];
export const SHEER_ALTURA_DOBRO = [
  ['soft-sheer-trilho-plus', 'A + 15', '2*A + 15'], ['soft-sheer-bando-vision', 'A + 15', '2*A + 15'],
  ['intermed-plus-32-sheer', 'A + 15', '2*A + 15'], ['intermed-bv-32-sheer', 'A + 15', '2*A + 15'],
  ['premium-sheer-bando-vision', 'A + 15', '2*A + 20'], ['premium-sheer-trilho-plus', 'A + 15', '2*A + 20'],
  ['motor-sheer-trilho-plus-47', 'A + 20', '2*A + 20'], ['motor-sheer-bando-vision-47', 'A + 20', '2*A + 20'],
];
