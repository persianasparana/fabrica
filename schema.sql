--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    user_id bigint,
    app character varying(16),
    action character varying(64) NOT NULL,
    entity_type character varying(32),
    entity_id character varying(64),
    details text,
    ip_address character varying(45),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_log_id_seq OWNED BY public.audit_log.id;


--
-- Name: ecommerce_fotos_arquivos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ecommerce_fotos_arquivos (
    id bigint NOT NULL,
    registro_id bigint NOT NULL,
    arquivo character varying(200) NOT NULL,
    mime character varying(60) DEFAULT 'image/jpeg'::character varying NOT NULL,
    tamanho integer,
    ordem integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ecommerce_fotos_arquivos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ecommerce_fotos_arquivos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ecommerce_fotos_arquivos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ecommerce_fotos_arquivos_id_seq OWNED BY public.ecommerce_fotos_arquivos.id;


--
-- Name: ecommerce_fotos_registros; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ecommerce_fotos_registros (
    id bigint NOT NULL,
    titulo character varying(160) DEFAULT ''::character varying NOT NULL,
    familia character varying(40),
    produto character varying(160),
    acabamento character varying(120),
    trilho_plus boolean,
    bando boolean,
    colecao character varying(120),
    cor_tecido character varying(120),
    cor_perfil character varying(120),
    largura_cm numeric(8,2),
    altura_cm numeric(8,2),
    acionamento character varying(60),
    comando character varying(60),
    observacoes text DEFAULT ''::text NOT NULL,
    criado_por bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ecommerce_fotos_registros_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ecommerce_fotos_registros_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ecommerce_fotos_registros_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ecommerce_fotos_registros_id_seq OWNED BY public.ecommerce_fotos_registros.id;


--
-- Name: login_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.login_attempts (
    id bigint NOT NULL,
    username character varying(64) NOT NULL,
    ip_address character varying(45),
    attempted_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: login_attempts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.login_attempts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: login_attempts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.login_attempts_id_seq OWNED BY public.login_attempts.id;


--
-- Name: nao_conformidades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nao_conformidades (
    id bigint NOT NULL,
    pedido character varying(64),
    data_ocorrencia date NOT NULL,
    descricao text NOT NULL,
    causa_raiz text,
    acao_imediata text,
    acao_corretiva text,
    impacto character varying(16) DEFAULT 'Médio'::character varying NOT NULL,
    status character varying(32) DEFAULT 'Aberta'::character varying NOT NULL,
    responsavel character varying(128),
    prazo date,
    setores jsonb DEFAULT '[]'::jsonb NOT NULL,
    origens jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_by bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nao_conformidades_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nao_conformidades_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nao_conformidades_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nao_conformidades_id_seq OWNED BY public.nao_conformidades.id;


--
-- Name: pcp_ciclo_pendencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_ciclo_pendencias (
    pedido character varying(64) NOT NULL,
    alvo character varying(32) NOT NULL,
    quem character varying(128),
    tentativas integer DEFAULT 0 NOT NULL,
    ultimo_erro text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_colecao_categorias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_colecao_categorias (
    colecao_norm character varying(160) NOT NULL,
    colecao character varying(160) NOT NULL,
    categoria character varying(40) NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_compras_pendencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_compras_pendencias (
    id bigint NOT NULL,
    tipo character varying(20) NOT NULL,
    chave character varying(160) NOT NULL,
    payload jsonb NOT NULL,
    tentativas integer DEFAULT 0 NOT NULL,
    ultimo_erro text,
    bloqueada boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pcp_compras_pendencias_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['solicitacao'::character varying, 'saida'::character varying])::text[])))
);


--
-- Name: pcp_compras_pendencias_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_compras_pendencias_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_compras_pendencias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_compras_pendencias_id_seq OWNED BY public.pcp_compras_pendencias.id;


--
-- Name: pcp_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_config (
    chave character varying(64) NOT NULL,
    valor text
);


--
-- Name: pcp_consumo_real; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_consumo_real (
    id bigint NOT NULL,
    pedido character varying(64) NOT NULL,
    etapa character varying(20) NOT NULL,
    chave character varying(300) NOT NULL,
    descricao character varying(300) DEFAULT ''::character varying NOT NULL,
    unidade character varying(12) DEFAULT ''::character varying NOT NULL,
    versao_plano integer,
    planejado numeric(14,3),
    consumido numeric(14,3) NOT NULL,
    sobra numeric(14,3),
    motivo_id bigint,
    obs text,
    por bigint,
    por_nome character varying(160),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pcp_consumo_real_etapa_check CHECK (((etapa)::text = ANY ((ARRAY['tecido'::character varying, 'perfis'::character varying, 'producao'::character varying, 'instalacao'::character varying])::text[])))
);


--
-- Name: pcp_consumo_real_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_consumo_real_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_consumo_real_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_consumo_real_id_seq OWNED BY public.pcp_consumo_real.id;


--
-- Name: pcp_estrutura_regras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_estrutura_regras (
    id bigint NOT NULL,
    descricao character varying(160) NOT NULL,
    produto_id bigint NOT NULL,
    prioridade integer DEFAULT 100 NOT NULL,
    condicoes jsonb DEFAULT '[]'::jsonb NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_estrutura_regras_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_estrutura_regras_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_estrutura_regras_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_estrutura_regras_id_seq OWNED BY public.pcp_estrutura_regras.id;


--
-- Name: pcp_etiqueta_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_etiqueta_log (
    id bigint NOT NULL,
    pedido character varying(64),
    pedidos jsonb DEFAULT '[]'::jsonb NOT NULL,
    setor_id bigint,
    modelo_id bigint,
    pecas jsonb DEFAULT '[]'::jsonb NOT NULL,
    tipo character varying(16) DEFAULT 'impressao'::character varying NOT NULL,
    por bigint,
    por_nome character varying(128),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    detalhe jsonb
);


--
-- Name: pcp_etiqueta_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_etiqueta_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_etiqueta_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_etiqueta_log_id_seq OWNED BY public.pcp_etiqueta_log.id;


--
-- Name: pcp_etiqueta_modelos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_etiqueta_modelos (
    id bigint NOT NULL,
    nome character varying(80) NOT NULL,
    largura_mm numeric(6,1) DEFAULT 100 NOT NULL,
    altura_mm numeric(6,1) DEFAULT 24 NOT NULL,
    setores jsonb DEFAULT '[]'::jsonb NOT NULL,
    campos jsonb DEFAULT '[]'::jsonb NOT NULL,
    codigo character varying(10) DEFAULT 'AMBOS'::character varying NOT NULL,
    padrao boolean DEFAULT false NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_etiqueta_modelos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_etiqueta_modelos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_etiqueta_modelos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_etiqueta_modelos_id_seq OWNED BY public.pcp_etiqueta_modelos.id;


--
-- Name: pcp_expedicao_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_expedicao_log (
    id bigint NOT NULL,
    peca_id bigint,
    codigo character varying(64),
    pedido character varying(64),
    gaveta_id bigint,
    gaveta_nome character varying(60),
    acao character varying(16) NOT NULL,
    por bigint,
    por_nome character varying(128),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_expedicao_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_expedicao_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_expedicao_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_expedicao_log_id_seq OWNED BY public.pcp_expedicao_log.id;


--
-- Name: pcp_gavetas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_gavetas (
    id bigint NOT NULL,
    nome character varying(60) NOT NULL,
    descricao character varying(160) DEFAULT ''::character varying NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_gavetas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_gavetas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_gavetas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_gavetas_id_seq OWNED BY public.pcp_gavetas.id;


--
-- Name: pcp_itens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_itens (
    id bigint NOT NULL,
    produto character varying(160) NOT NULL,
    produto_id bigint,
    pedido character varying(64) NOT NULL,
    qnt integer DEFAULT 1 NOT NULL,
    chegada_pcp date,
    prev_inicial date,
    prev_producao date,
    conclusao date,
    data_cliente date,
    tipo character varying(40) DEFAULT 'Produção nova'::character varying NOT NULL,
    motivo_atraso character varying(80) DEFAULT ''::character varying NOT NULL,
    observacoes text DEFAULT ''::text NOT NULL,
    created_by bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    especial boolean DEFAULT false NOT NULL,
    status_id bigint,
    cliente character varying(160),
    colecao character varying(120),
    cor_tecido character varying(120),
    cor_perfil character varying(120),
    acionamento character varying(120),
    ambiente character varying(120),
    atributos jsonb DEFAULT '{}'::jsonb NOT NULL,
    comercial_item_id character varying(64),
    largura numeric(10,3),
    altura numeric(10,3),
    produto_sku character varying(64),
    spec_nucleo jsonb,
    prioridade smallint DEFAULT 0 NOT NULL,
    grupo_pedido character varying(120),
    ambiente_origem character varying(10)
);


--
-- Name: pcp_itens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_itens_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_itens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_itens_id_seq OWNED BY public.pcp_itens.id;


--
-- Name: pcp_motivos_desvio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_motivos_desvio (
    id bigint NOT NULL,
    nome character varying(120) NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_motivos_desvio_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_motivos_desvio_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_motivos_desvio_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_motivos_desvio_id_seq OWNED BY public.pcp_motivos_desvio.id;


--
-- Name: pcp_ordem_corte_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_ordem_corte_log (
    id bigint NOT NULL,
    pedido character varying(64),
    setor_id bigint,
    modo character varying(16) DEFAULT 'individual'::character varying NOT NULL,
    tipo character varying(16) DEFAULT 'impressao'::character varying NOT NULL,
    pedidos jsonb DEFAULT '[]'::jsonb NOT NULL,
    por bigint,
    por_nome character varying(128),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    detalhe character varying(160)
);


--
-- Name: pcp_ordem_corte_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_ordem_corte_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_ordem_corte_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_ordem_corte_log_id_seq OWNED BY public.pcp_ordem_corte_log.id;


--
-- Name: pcp_peca_etapas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_peca_etapas (
    id bigint NOT NULL,
    peca_id bigint NOT NULL,
    setor_id bigint NOT NULL,
    inicio timestamp with time zone,
    fim timestamp with time zone,
    inicio_por bigint,
    fim_por bigint
);


--
-- Name: pcp_peca_etapas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_peca_etapas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_peca_etapas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_peca_etapas_id_seq OWNED BY public.pcp_peca_etapas.id;


--
-- Name: pcp_pecas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_pecas (
    id bigint NOT NULL,
    item_id bigint NOT NULL,
    numero integer NOT NULL,
    cod_barras character varying(64),
    conclusao date,
    concluida_por bigint,
    vinculada_em timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    largura numeric(8,2),
    altura numeric(8,2),
    medidas jsonb,
    gaveta_id bigint,
    guardada_em timestamp with time zone,
    guardada_por bigint,
    materiais_baixados_em timestamp with time zone
);


--
-- Name: pcp_pecas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_pecas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_pecas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_pecas_id_seq OWNED BY public.pcp_pecas.id;


--
-- Name: pcp_pedido_info; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_pedido_info (
    pedido character varying(64) NOT NULL,
    comercial_id character varying(64),
    cliente character varying(160),
    vendedor character varying(160),
    modalidade character varying(40),
    observacoes text,
    prazo_dias integer,
    aprovado_fin date,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    desenho_fabricacao boolean DEFAULT false NOT NULL,
    desenho_instalacao boolean DEFAULT false NOT NULL,
    por_partes boolean,
    ordem_partes jsonb,
    sequencia_corte character varying(10),
    data_entrega date
);


--
-- Name: pcp_producao_emissoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_producao_emissoes (
    id bigint NOT NULL,
    pedido character varying(64) NOT NULL,
    versao integer NOT NULL,
    plano jsonb NOT NULL,
    resumo jsonb DEFAULT '{}'::jsonb NOT NULL,
    origem character varying(20) DEFAULT 'emissao'::character varying NOT NULL,
    motivo text,
    por bigint,
    por_nome character varying(160),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_producao_emissoes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_producao_emissoes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_producao_emissoes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_producao_emissoes_id_seq OWNED BY public.pcp_producao_emissoes.id;


--
-- Name: pcp_produtos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_produtos (
    id bigint NOT NULL,
    chave character varying(64) NOT NULL,
    nome character varying(160) NOT NULL,
    familia character varying(40) NOT NULL,
    tubo character varying(40),
    unidade character varying(10) DEFAULT 'cm'::character varying NOT NULL,
    cortes jsonb DEFAULT '[]'::jsonb NOT NULL,
    componentes jsonb DEFAULT '[]'::jsonb NOT NULL,
    calculo_extra_fonte text,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    roteiro jsonb DEFAULT '[]'::jsonb NOT NULL,
    produto_sku character varying(64),
    variantes_nucleo jsonb
);


--
-- Name: pcp_produtos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_produtos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_produtos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_produtos_id_seq OWNED BY public.pcp_produtos.id;


--
-- Name: pcp_requisicoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_requisicoes (
    id bigint NOT NULL,
    origem_ref character varying(120) NOT NULL,
    numero_sc character varying(30),
    status_sc character varying(20),
    horizonte character varying(20),
    pedidos jsonb DEFAULT '[]'::jsonb NOT NULL,
    itens jsonb DEFAULT '[]'::jsonb NOT NULL,
    data_necessidade date,
    observacoes text,
    criado_por bigint,
    criado_por_nome character varying(160),
    enviada_em timestamp with time zone,
    erro text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_requisicoes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_requisicoes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_requisicoes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_requisicoes_id_seq OWNED BY public.pcp_requisicoes.id;


--
-- Name: pcp_setores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_setores (
    id bigint NOT NULL,
    nome character varying(60) NOT NULL,
    cor character varying(7) DEFAULT '#606060'::character varying NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    status_id bigint,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ordem_corte boolean DEFAULT false NOT NULL,
    capacidade_dia numeric(8,2)
);


--
-- Name: pcp_setores_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_setores_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_setores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_setores_id_seq OWNED BY public.pcp_setores.id;


--
-- Name: pcp_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_status (
    id bigint NOT NULL,
    nome character varying(40) NOT NULL,
    cor character varying(7) DEFAULT '#606060'::character varying NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    final boolean DEFAULT false NOT NULL
);


--
-- Name: pcp_status_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_status_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_status_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_status_id_seq OWNED BY public.pcp_status.id;


--
-- Name: pcp_tipos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pcp_tipos (
    id bigint NOT NULL,
    nome character varying(40) NOT NULL,
    cor character varying(7) DEFAULT '#3949AB'::character varying NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    padrao boolean DEFAULT false NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pcp_tipos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pcp_tipos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pcp_tipos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pcp_tipos_id_seq OWNED BY public.pcp_tipos.id;


--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    username character varying(64) NOT NULL,
    password_hash character varying(255) NOT NULL,
    full_name character varying(128) NOT NULL,
    role character varying(32) DEFAULT 'user'::character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_login timestamp with time zone,
    permissoes jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: usuario_setores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuario_setores (
    user_id bigint NOT NULL,
    setor_id bigint NOT NULL
);


--
-- Name: audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN id SET DEFAULT nextval('public.audit_log_id_seq'::regclass);


--
-- Name: ecommerce_fotos_arquivos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ecommerce_fotos_arquivos ALTER COLUMN id SET DEFAULT nextval('public.ecommerce_fotos_arquivos_id_seq'::regclass);


--
-- Name: ecommerce_fotos_registros id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ecommerce_fotos_registros ALTER COLUMN id SET DEFAULT nextval('public.ecommerce_fotos_registros_id_seq'::regclass);


--
-- Name: login_attempts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_attempts ALTER COLUMN id SET DEFAULT nextval('public.login_attempts_id_seq'::regclass);


--
-- Name: nao_conformidades id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nao_conformidades ALTER COLUMN id SET DEFAULT nextval('public.nao_conformidades_id_seq'::regclass);


--
-- Name: pcp_compras_pendencias id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_compras_pendencias ALTER COLUMN id SET DEFAULT nextval('public.pcp_compras_pendencias_id_seq'::regclass);


--
-- Name: pcp_consumo_real id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_consumo_real ALTER COLUMN id SET DEFAULT nextval('public.pcp_consumo_real_id_seq'::regclass);


--
-- Name: pcp_estrutura_regras id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_estrutura_regras ALTER COLUMN id SET DEFAULT nextval('public.pcp_estrutura_regras_id_seq'::regclass);


--
-- Name: pcp_etiqueta_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_log ALTER COLUMN id SET DEFAULT nextval('public.pcp_etiqueta_log_id_seq'::regclass);


--
-- Name: pcp_etiqueta_modelos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_modelos ALTER COLUMN id SET DEFAULT nextval('public.pcp_etiqueta_modelos_id_seq'::regclass);


--
-- Name: pcp_expedicao_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_expedicao_log ALTER COLUMN id SET DEFAULT nextval('public.pcp_expedicao_log_id_seq'::regclass);


--
-- Name: pcp_gavetas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_gavetas ALTER COLUMN id SET DEFAULT nextval('public.pcp_gavetas_id_seq'::regclass);


--
-- Name: pcp_itens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_itens ALTER COLUMN id SET DEFAULT nextval('public.pcp_itens_id_seq'::regclass);


--
-- Name: pcp_motivos_desvio id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_motivos_desvio ALTER COLUMN id SET DEFAULT nextval('public.pcp_motivos_desvio_id_seq'::regclass);


--
-- Name: pcp_ordem_corte_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_ordem_corte_log ALTER COLUMN id SET DEFAULT nextval('public.pcp_ordem_corte_log_id_seq'::regclass);


--
-- Name: pcp_peca_etapas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_peca_etapas ALTER COLUMN id SET DEFAULT nextval('public.pcp_peca_etapas_id_seq'::regclass);


--
-- Name: pcp_pecas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pecas ALTER COLUMN id SET DEFAULT nextval('public.pcp_pecas_id_seq'::regclass);


--
-- Name: pcp_producao_emissoes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_producao_emissoes ALTER COLUMN id SET DEFAULT nextval('public.pcp_producao_emissoes_id_seq'::regclass);


--
-- Name: pcp_produtos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_produtos ALTER COLUMN id SET DEFAULT nextval('public.pcp_produtos_id_seq'::regclass);


--
-- Name: pcp_requisicoes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_requisicoes ALTER COLUMN id SET DEFAULT nextval('public.pcp_requisicoes_id_seq'::regclass);


--
-- Name: pcp_setores id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_setores ALTER COLUMN id SET DEFAULT nextval('public.pcp_setores_id_seq'::regclass);


--
-- Name: pcp_status id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_status ALTER COLUMN id SET DEFAULT nextval('public.pcp_status_id_seq'::regclass);


--
-- Name: pcp_tipos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_tipos ALTER COLUMN id SET DEFAULT nextval('public.pcp_tipos_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: ecommerce_fotos_arquivos ecommerce_fotos_arquivos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ecommerce_fotos_arquivos
    ADD CONSTRAINT ecommerce_fotos_arquivos_pkey PRIMARY KEY (id);


--
-- Name: ecommerce_fotos_registros ecommerce_fotos_registros_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ecommerce_fotos_registros
    ADD CONSTRAINT ecommerce_fotos_registros_pkey PRIMARY KEY (id);


--
-- Name: login_attempts login_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_attempts
    ADD CONSTRAINT login_attempts_pkey PRIMARY KEY (id);


--
-- Name: nao_conformidades nao_conformidades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nao_conformidades
    ADD CONSTRAINT nao_conformidades_pkey PRIMARY KEY (id);


--
-- Name: pcp_ciclo_pendencias pcp_ciclo_pendencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_ciclo_pendencias
    ADD CONSTRAINT pcp_ciclo_pendencias_pkey PRIMARY KEY (pedido);


--
-- Name: pcp_colecao_categorias pcp_colecao_categorias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_colecao_categorias
    ADD CONSTRAINT pcp_colecao_categorias_pkey PRIMARY KEY (colecao_norm);


--
-- Name: pcp_compras_pendencias pcp_compras_pendencias_chave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_compras_pendencias
    ADD CONSTRAINT pcp_compras_pendencias_chave_key UNIQUE (chave);


--
-- Name: pcp_compras_pendencias pcp_compras_pendencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_compras_pendencias
    ADD CONSTRAINT pcp_compras_pendencias_pkey PRIMARY KEY (id);


--
-- Name: pcp_config pcp_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_config
    ADD CONSTRAINT pcp_config_pkey PRIMARY KEY (chave);


--
-- Name: pcp_consumo_real pcp_consumo_real_pedido_etapa_chave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_consumo_real
    ADD CONSTRAINT pcp_consumo_real_pedido_etapa_chave_key UNIQUE (pedido, etapa, chave);


--
-- Name: pcp_consumo_real pcp_consumo_real_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_consumo_real
    ADD CONSTRAINT pcp_consumo_real_pkey PRIMARY KEY (id);


--
-- Name: pcp_estrutura_regras pcp_estrutura_regras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_estrutura_regras
    ADD CONSTRAINT pcp_estrutura_regras_pkey PRIMARY KEY (id);


--
-- Name: pcp_etiqueta_log pcp_etiqueta_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_log
    ADD CONSTRAINT pcp_etiqueta_log_pkey PRIMARY KEY (id);


--
-- Name: pcp_etiqueta_modelos pcp_etiqueta_modelos_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_modelos
    ADD CONSTRAINT pcp_etiqueta_modelos_nome_key UNIQUE (nome);


--
-- Name: pcp_etiqueta_modelos pcp_etiqueta_modelos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_modelos
    ADD CONSTRAINT pcp_etiqueta_modelos_pkey PRIMARY KEY (id);


--
-- Name: pcp_expedicao_log pcp_expedicao_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_expedicao_log
    ADD CONSTRAINT pcp_expedicao_log_pkey PRIMARY KEY (id);


--
-- Name: pcp_gavetas pcp_gavetas_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_gavetas
    ADD CONSTRAINT pcp_gavetas_nome_key UNIQUE (nome);


--
-- Name: pcp_gavetas pcp_gavetas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_gavetas
    ADD CONSTRAINT pcp_gavetas_pkey PRIMARY KEY (id);


--
-- Name: pcp_itens pcp_itens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_itens
    ADD CONSTRAINT pcp_itens_pkey PRIMARY KEY (id);


--
-- Name: pcp_motivos_desvio pcp_motivos_desvio_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_motivos_desvio
    ADD CONSTRAINT pcp_motivos_desvio_nome_key UNIQUE (nome);


--
-- Name: pcp_motivos_desvio pcp_motivos_desvio_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_motivos_desvio
    ADD CONSTRAINT pcp_motivos_desvio_pkey PRIMARY KEY (id);


--
-- Name: pcp_ordem_corte_log pcp_ordem_corte_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_ordem_corte_log
    ADD CONSTRAINT pcp_ordem_corte_log_pkey PRIMARY KEY (id);


--
-- Name: pcp_peca_etapas pcp_peca_etapas_peca_id_setor_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_peca_etapas
    ADD CONSTRAINT pcp_peca_etapas_peca_id_setor_id_key UNIQUE (peca_id, setor_id);


--
-- Name: pcp_peca_etapas pcp_peca_etapas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_peca_etapas
    ADD CONSTRAINT pcp_peca_etapas_pkey PRIMARY KEY (id);


--
-- Name: pcp_pecas pcp_pecas_cod_barras_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pecas
    ADD CONSTRAINT pcp_pecas_cod_barras_key UNIQUE (cod_barras);


--
-- Name: pcp_pecas pcp_pecas_item_id_numero_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pecas
    ADD CONSTRAINT pcp_pecas_item_id_numero_key UNIQUE (item_id, numero);


--
-- Name: pcp_pecas pcp_pecas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pecas
    ADD CONSTRAINT pcp_pecas_pkey PRIMARY KEY (id);


--
-- Name: pcp_pedido_info pcp_pedido_info_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pedido_info
    ADD CONSTRAINT pcp_pedido_info_pkey PRIMARY KEY (pedido);


--
-- Name: pcp_producao_emissoes pcp_producao_emissoes_pedido_versao_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_producao_emissoes
    ADD CONSTRAINT pcp_producao_emissoes_pedido_versao_key UNIQUE (pedido, versao);


--
-- Name: pcp_producao_emissoes pcp_producao_emissoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_producao_emissoes
    ADD CONSTRAINT pcp_producao_emissoes_pkey PRIMARY KEY (id);


--
-- Name: pcp_produtos pcp_produtos_chave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_produtos
    ADD CONSTRAINT pcp_produtos_chave_key UNIQUE (chave);


--
-- Name: pcp_produtos pcp_produtos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_produtos
    ADD CONSTRAINT pcp_produtos_pkey PRIMARY KEY (id);


--
-- Name: pcp_requisicoes pcp_requisicoes_origem_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_requisicoes
    ADD CONSTRAINT pcp_requisicoes_origem_ref_key UNIQUE (origem_ref);


--
-- Name: pcp_requisicoes pcp_requisicoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_requisicoes
    ADD CONSTRAINT pcp_requisicoes_pkey PRIMARY KEY (id);


--
-- Name: pcp_setores pcp_setores_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_setores
    ADD CONSTRAINT pcp_setores_nome_key UNIQUE (nome);


--
-- Name: pcp_setores pcp_setores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_setores
    ADD CONSTRAINT pcp_setores_pkey PRIMARY KEY (id);


--
-- Name: pcp_status pcp_status_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_status
    ADD CONSTRAINT pcp_status_nome_key UNIQUE (nome);


--
-- Name: pcp_status pcp_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_status
    ADD CONSTRAINT pcp_status_pkey PRIMARY KEY (id);


--
-- Name: pcp_tipos pcp_tipos_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_tipos
    ADD CONSTRAINT pcp_tipos_nome_key UNIQUE (nome);


--
-- Name: pcp_tipos pcp_tipos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_tipos
    ADD CONSTRAINT pcp_tipos_pkey PRIMARY KEY (id);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (sid);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: usuario_setores usuario_setores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_setores
    ADD CONSTRAINT usuario_setores_pkey PRIMARY KEY (user_id, setor_id);


--
-- Name: IDX_session_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_session_expire" ON public.session USING btree (expire);


--
-- Name: idx_attempts; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attempts ON public.login_attempts USING btree (username, attempted_at);


--
-- Name: idx_consumo_real_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_consumo_real_pedido ON public.pcp_consumo_real USING btree (pedido);


--
-- Name: idx_ecommerce_fotos_reg; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ecommerce_fotos_reg ON public.ecommerce_fotos_arquivos USING btree (registro_id);


--
-- Name: idx_estrutura_regras_prio; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_estrutura_regras_prio ON public.pcp_estrutura_regras USING btree (prioridade, id);


--
-- Name: idx_etiqueta_log_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_etiqueta_log_pedido ON public.pcp_etiqueta_log USING btree (pedido);


--
-- Name: idx_expedicao_log_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_expedicao_log_pedido ON public.pcp_expedicao_log USING btree (pedido);


--
-- Name: idx_itens_data_cliente; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_itens_data_cliente ON public.pcp_itens USING btree (data_cliente);


--
-- Name: idx_itens_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_itens_pedido ON public.pcp_itens USING btree (pedido);


--
-- Name: idx_itens_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_itens_status ON public.pcp_itens USING btree (status_id);


--
-- Name: idx_nc_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nc_data ON public.nao_conformidades USING btree (data_ocorrencia);


--
-- Name: idx_nc_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_nc_status ON public.nao_conformidades USING btree (status);


--
-- Name: idx_ordem_corte_pedido; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ordem_corte_pedido ON public.pcp_ordem_corte_log USING btree (pedido);


--
-- Name: idx_ordem_corte_setor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ordem_corte_setor ON public.pcp_ordem_corte_log USING btree (setor_id);


--
-- Name: idx_peca_etapas_peca; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_peca_etapas_peca ON public.pcp_peca_etapas USING btree (peca_id);


--
-- Name: idx_pecas_gaveta; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pecas_gaveta ON public.pcp_pecas USING btree (gaveta_id);


--
-- Name: idx_pecas_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pecas_item ON public.pcp_pecas USING btree (item_id);


--
-- Name: idx_prod_familia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_prod_familia ON public.pcp_produtos USING btree (familia);


--
-- Name: ecommerce_fotos_arquivos ecommerce_fotos_arquivos_registro_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ecommerce_fotos_arquivos
    ADD CONSTRAINT ecommerce_fotos_arquivos_registro_id_fkey FOREIGN KEY (registro_id) REFERENCES public.ecommerce_fotos_registros(id) ON DELETE CASCADE;


--
-- Name: pcp_consumo_real pcp_consumo_real_motivo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_consumo_real
    ADD CONSTRAINT pcp_consumo_real_motivo_id_fkey FOREIGN KEY (motivo_id) REFERENCES public.pcp_motivos_desvio(id) ON DELETE SET NULL;


--
-- Name: pcp_estrutura_regras pcp_estrutura_regras_produto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_estrutura_regras
    ADD CONSTRAINT pcp_estrutura_regras_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES public.pcp_produtos(id) ON DELETE CASCADE;


--
-- Name: pcp_etiqueta_log pcp_etiqueta_log_modelo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_log
    ADD CONSTRAINT pcp_etiqueta_log_modelo_id_fkey FOREIGN KEY (modelo_id) REFERENCES public.pcp_etiqueta_modelos(id) ON DELETE SET NULL;


--
-- Name: pcp_etiqueta_log pcp_etiqueta_log_setor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_etiqueta_log
    ADD CONSTRAINT pcp_etiqueta_log_setor_id_fkey FOREIGN KEY (setor_id) REFERENCES public.pcp_setores(id) ON DELETE SET NULL;


--
-- Name: pcp_expedicao_log pcp_expedicao_log_gaveta_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_expedicao_log
    ADD CONSTRAINT pcp_expedicao_log_gaveta_id_fkey FOREIGN KEY (gaveta_id) REFERENCES public.pcp_gavetas(id) ON DELETE SET NULL;


--
-- Name: pcp_expedicao_log pcp_expedicao_log_peca_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_expedicao_log
    ADD CONSTRAINT pcp_expedicao_log_peca_id_fkey FOREIGN KEY (peca_id) REFERENCES public.pcp_pecas(id) ON DELETE SET NULL;


--
-- Name: pcp_itens pcp_itens_produto_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_itens
    ADD CONSTRAINT pcp_itens_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES public.pcp_produtos(id) ON DELETE SET NULL;


--
-- Name: pcp_itens pcp_itens_status_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_itens
    ADD CONSTRAINT pcp_itens_status_id_fkey FOREIGN KEY (status_id) REFERENCES public.pcp_status(id) ON DELETE SET NULL;


--
-- Name: pcp_ordem_corte_log pcp_ordem_corte_log_setor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_ordem_corte_log
    ADD CONSTRAINT pcp_ordem_corte_log_setor_id_fkey FOREIGN KEY (setor_id) REFERENCES public.pcp_setores(id) ON DELETE SET NULL;


--
-- Name: pcp_peca_etapas pcp_peca_etapas_peca_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_peca_etapas
    ADD CONSTRAINT pcp_peca_etapas_peca_id_fkey FOREIGN KEY (peca_id) REFERENCES public.pcp_pecas(id) ON DELETE CASCADE;


--
-- Name: pcp_peca_etapas pcp_peca_etapas_setor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_peca_etapas
    ADD CONSTRAINT pcp_peca_etapas_setor_id_fkey FOREIGN KEY (setor_id) REFERENCES public.pcp_setores(id) ON DELETE CASCADE;


--
-- Name: pcp_pecas pcp_pecas_gaveta_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pecas
    ADD CONSTRAINT pcp_pecas_gaveta_id_fkey FOREIGN KEY (gaveta_id) REFERENCES public.pcp_gavetas(id) ON DELETE SET NULL;


--
-- Name: pcp_pecas pcp_pecas_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_pecas
    ADD CONSTRAINT pcp_pecas_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.pcp_itens(id) ON DELETE CASCADE;


--
-- Name: pcp_setores pcp_setores_status_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pcp_setores
    ADD CONSTRAINT pcp_setores_status_id_fkey FOREIGN KEY (status_id) REFERENCES public.pcp_status(id) ON DELETE SET NULL;


--
-- Name: usuario_setores usuario_setores_setor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_setores
    ADD CONSTRAINT usuario_setores_setor_id_fkey FOREIGN KEY (setor_id) REFERENCES public.pcp_setores(id) ON DELETE CASCADE;


--
-- Name: usuario_setores usuario_setores_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario_setores
    ADD CONSTRAINT usuario_setores_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


