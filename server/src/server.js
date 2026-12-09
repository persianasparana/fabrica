/**
 * Backend unificado fabrica (PCP + Qualidade) — Node + Express + PostgreSQL.
 *
 * Serve as duas APIs sob /api/* e, opcionalmente, os dois frontends estáticos
 * (/pcp e /qualidade). Projetado para rodar atrás do Nginx em 127.0.0.1.
 */
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';

import { pool, migrate } from './db.js';
import { iniciarRetryCiclo } from './comercial-client.js';
import { iniciarRetryCompras } from './compras-client.js';
import { iniciarSyncEntrega } from './entrega-sync.js'; // 30/11/2026 — data de entrega do Comercial
import authRoutes from './routes/auth.js';
import pcpRoutes from './routes/pcp.js';
import adminRoutes from './routes/admin.js';
import qualidadeRoutes from './routes/qualidade.js';
import comercialRoutes from './routes/comercial.js';
import integracaoRoutes from './routes/integracao.js';
import ordemCorteRoutes from './routes/ordem-corte.js';
import etiquetasRoutes from './routes/etiquetas.js';
import estruturaRegrasRoutes from './routes/estrutura-regras.js';
import expedicaoRoutes from './routes/expedicao.js';
import fotosEcommerceRoutes from './routes/fotos-ecommerce.js';
import tecidoEstoqueRoutes from './routes/tecido-estoque.js'; // 04/12/2026 — estoque de tecido (rolos)

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');

const app = express();
// Porta na faixa de apps novos do servidor compartilhado (>= 3020).
const PORT = Number(process.env.PORT || 3020);
const HOST = process.env.HOST || '127.0.0.1';

if (process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
} else if (process.env.NODE_ENV === 'production') {
  // Sem TRUST_PROXY atrás do Nginx, req.ip é 127.0.0.1 para TODO MUNDO: o
  // contador de tentativas de login por IP passa a ser global e as falhas de
  // um usuário bloqueiam os outros. Ver .env.example.
  console.warn('[cfg] TRUST_PROXY não definido: o IP de todos os acessos vira 127.0.0.1 '
    + '(bloqueio de login por IP fica compartilhado). Defina TRUST_PROXY=1 no server/.env.');
}

// Segurança — CSP compatível com os frontends (estilos inline; scripts externos).
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // o PCP usa handlers de evento inline (onclick) — atributos apenas;
        // blocos <script> inline continuam bloqueados (scriptSrc 'self')
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use(express.json({ limit: '1.5mb' }));

// SESSION_SECRET é OBRIGATÓRIA em qualquer ambiente (revisão da federação,
// 16/11/2026): antes havia um valor padrão no código, e um .env sem a chave
// subia em produção assinando os cookies de sessão com um segredo público.
// Gere com: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
if (!process.env.SESSION_SECRET || !String(process.env.SESSION_SECRET).trim()) {
  console.error('[cfg] SESSION_SECRET não definida — o fabrica-server NÃO sobe sem ela. '
    + 'Defina SESSION_SECRET no server/.env (ver server/.env.example) e reinicie.');
  process.exit(1);
}

const PgStore = connectPgSimple(session);
const cookieSecure =
  process.env.COOKIE_SECURE === 'auto' ? 'auto' : process.env.COOKIE_SECURE === '1';

app.use(
  session({
    name: 'fabrica.sid',
    store: new PgStore({ pool, createTableIfMissing: true }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      maxAge: Number(process.env.SESSION_MAX_AGE_MS || 8 * 60 * 60 * 1000),
    },
  })
);

// Health check (para o Nginx / monitoração)
// `versao` sobe a cada entrega: é a prova, nos scripts de deploy, de que o processo NO AR é o do código novo
// (toda rota de /api/pcp responde 401 sem sessão, exista ou não — não serve de sonda). Chave aditiva.
export const VERSAO = '2026.12.09b';
app.get('/healthz', (req, res) => res.json({ ok: true, versao: VERSAO }));

// APIs
app.use('/api/auth', authRoutes);
app.use('/api/pcp', pcpRoutes);
app.use('/api/pcp', adminRoutes);
app.use('/api/pcp/ordem-corte', ordemCorteRoutes);
app.use('/api/pcp/etiquetas', etiquetasRoutes);
app.use('/api/pcp/estrutura-regras', estruturaRegrasRoutes);
app.use('/api/pcp/expedicao', expedicaoRoutes);
app.use('/api/pcp/fotos-ecommerce', fotosEcommerceRoutes);
app.use('/api/pcp/tecido', tecidoEstoqueRoutes);
app.use('/api/qualidade', qualidadeRoutes);
// Ciclo do pedido (Fase B) — avaliação do PCP + produção (Comercial :3010)
app.use('/api/comercial', comercialRoutes);
// Integração servidor-a-servidor (Logística) — autenticada por X-API-Key, não usa sessão
app.use('/api/integracao', integracaoRoutes);

// Frontends estáticos (opcional — o Nginx também pode servir diretamente)
if (process.env.SERVE_STATIC !== '0') {
  const pcpDir = process.env.PCP_DIR || path.join(root, 'pcp', 'public');
  const qualidadeDir = process.env.QUALIDADE_DIR || path.join(root, 'qualidade', 'public');

  // PCP (estático)
  app.use('/pcp', express.static(pcpDir));
  app.get('/pcp', (req, res) => res.redirect('/pcp/'));

  // Qualidade (estático)
  app.use('/qualidade', express.static(qualidadeDir));
  app.get('/qualidade', (req, res) => res.redirect('/qualidade/'));

  app.get('/', (req, res) => res.redirect('/pcp/'));
}

// 404 para rotas de API desconhecidas
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

// Tratamento de erros -> JSON. 502/503 são erros de INTEGRAÇÃO (Comercial/
// Logística fora do ar, chave de serviço errada) — a mensagem é escrita pra
// orientar o usuário e DEVE chegar ao navegador; só o 500 genérico é mascarado.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[erro]', err);
  const expor = status < 500 || status === 502 || status === 503;
  // 08/12/2026 — o erro pode trazer um CÓDIGO e DADOS para a tela decidir (ex.: 409 editado_depois no desfazer)
  res.status(status).json({ error: expor ? err.message : 'Erro interno do servidor',
    ...(expor && err.codigo ? { codigo: String(err.codigo) } : {}), ...(expor && err.dados ? { dados: err.dados } : {}) });
});

async function start() {
  await migrate();
  iniciarRetryCiclo();   // reenvio das pendências do ciclo (Comercial fora do ar)
  iniciarRetryCompras(); // P3: reenvio das requisições/saídas de produção (Compras fora do ar)
  iniciarSyncEntrega();  // 30/11/2026: acompanha a data de entrega alterada no Comercial (ENTREGA_SYNC_MS)
  app.listen(PORT, HOST, () => {
    console.log(`fabrica-server ouvindo em http://${HOST}:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Falha ao iniciar:', err);
  process.exit(1);
});

export default app;
