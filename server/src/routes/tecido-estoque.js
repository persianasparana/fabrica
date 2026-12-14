/**
 * ESTOQUE DE TECIDO (04/12/2026) — os rolos de tecido que a fábrica tem (cada um com o seu comprimento), para
 * o plano de corte do tecido usar os rolos reais. Montado em /api/pcp/tecido.
 *
 *   GET    /api/pcp/tecido/rolos?colecao=&cor=&largura=&situacao=&pedido=  rolos + resumo por tecido
 *   POST   /api/pcp/tecido/rolos             cadastra um ou vários rolos (metros | lista_metros)   (CSRF)
 *   PUT    /api/pcp/tecido/rolos/:id         altera um rolo (só os campos enviados)                (CSRF)
 *   DELETE /api/pcp/tecido/rolos/:id         exclui (só rolo sem reserva; com reserva: inativar)   (CSRF)
 *   POST   /api/pcp/tecido/rolos/iguais      { ids, grupo? } marca como iguais · grupo null desmarca (CSRF)
 *   POST   /api/pcp/tecido/rolos/:id/sobra   { metros, pedido? } a sobra medida + limpa a reserva  (CSRF)
 *   POST   /api/pcp/tecido/rolos/etiquetas   { ids } registra a impressão das etiquetas dos rolos e devolve os
 *                                            rolos na ordem pedida (+ `faltando`) — quem edita o estoque ou
 *                                            imprime etiquetas (08/12/2026)                         (CSRF)
 *   POST   /api/pcp/tecido/baixa-pedido      { pedido } baixa pelo plano (desconta as reservas)    (CSRF)
 *   GET    /api/pcp/tecido/colecoes          coleções do Núcleo (larguras, cores, faixa padrão)
 *   GET    /api/pcp/tecido/divisao?pedido=   a divisão À MÃO do pedido: [{ peca_id, rolo_id }]
 *   PUT    /api/pcp/tecido/divisao           { pedido, escolhas: [{ peca_id, rolo_id | null }] } — o rolo de cada peça
 *                                            (qualquer peça, qualquer rolo do tecido — 10/12/2026; null = volta ao
 *                                            automático); devolve `avisos` (cômodo em rolos não iguais)   (CSRF)
 *
 * Ler = estoque:ver OU fila:ver · escrever = estoque:editar OU fila:editar. Erro de validação com o campo:
 * `{ error, campo }` (a tela marca o campo).
 */
import { Router } from 'express';
import { requireAuth, requireCsrf, nivelPerm, clientIp } from '../auth.js';
import { ah, HttpError } from '../util.js';
import { resumirRolos } from '../tecido-estoque.js';
import {
  listarRolos, criarRolos, atualizarRolo, excluirRolo, marcarIguais, registrarSobra, baixaPeloPlano,
  divisaoDoPedido, gravarDivisao, registrarEtiquetas,
} from '../tecido-estoque-db.js';
import { consultarColecoesNucleo } from '../produtos-client.js';
import { metrosCortadosPorRolo } from '../producao-pedido.js';

const r = Router();
r.use(requireAuth);

/** Passa quem tem UMA das permissões (aba, nível) — a mesma regra de routes/pcp.js. */
const NIVEL = { none: 0, ver: 1, editar: 2 };
const requireUmaDe = (...pares) => (req, res, next) => {
  if (!req.session?.user) return res.status(401).json({ error: 'Não autenticado' });
  if (pares.some(([aba, nivel]) => NIVEL[nivelPerm(req.session.user, aba)] >= NIVEL[nivel])) return next();
  return res.status(403).json({ error: `Sem permissão para ${pares[0][1]} em "${pares[0][0]}"` });
};
const LER = requireUmaDe(['estoque', 'ver'], ['fila', 'ver']);
const ESCREVER = requireUmaDe(['estoque', 'editar'], ['fila', 'editar']);
// a etiqueta do rolo: quem edita o estoque OU quem imprime etiquetas (e vê o estoque — sem isso não chega à tela)
const ETIQUETA = requireUmaDe(['estoque', 'editar'], ['fila', 'editar'], ['etiquetas', 'editar']);

const quem = (req) => ({
  userId: req.session.user.id,
  userNome: req.session.user.full_name || req.session.user.username,
  ip: clientIp(req),
});
const corpo = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

r.get('/rolos', LER, ah(async (req, res) => {
  const qs = req.query;
  const data = await listarRolos({
    colecao: qs.colecao || null,
    cor: qs.cor || null,
    largura: qs.largura || null,
    situacao: qs.situacao || null,
    pedido: String(qs.pedido || '').trim() || null,
  });
  res.json({ data, resumo: resumirRolos(data) });
}));

r.post('/rolos', requireCsrf, ESCREVER, ah(async (req, res) => {
  const out = await criarRolos(corpo(req), quem(req));
  res.status(201).json(out);
}));

// /rolos/iguais antes de /rolos/:id… (rotas de caminhos diferentes, mas a ordem deixa explícito)
r.post('/rolos/iguais', requireCsrf, ESCREVER, ah(async (req, res) => {
  const d = corpo(req);
  const grupo = Object.prototype.hasOwnProperty.call(d, 'grupo') ? d.grupo : undefined;
  res.json(await marcarIguais(d.ids, grupo, quem(req)));
}));

// a impressão das etiquetas dos rolos: registra (+1, quando, auditoria) e devolve os rolos na ordem pedida
r.post('/rolos/etiquetas', requireCsrf, LER, ETIQUETA, ah(async (req, res) => {
  const b = corpo(req);
  res.json(await registrarEtiquetas(b.ids, quem(req)));
}));

r.put('/rolos/:id', requireCsrf, ESCREVER, ah(async (req, res) => {
  res.json(await atualizarRolo(req.params.id, corpo(req), quem(req)));
}));

r.delete('/rolos/:id', requireCsrf, ESCREVER, ah(async (req, res) => {
  res.json(await excluirRolo(req.params.id, quem(req)));
}));

r.post('/rolos/:id/sobra', requireCsrf, ESCREVER, ah(async (req, res) => {
  const d = corpo(req);
  // R3-01 — a sobra é medida depois do corte: o que o pedido já cortou do rolo fica registrado como já descontado dele
  res.json(await registrarSobra(req.params.id, { metros: d.metros, pedido: d.pedido }, quem(req), { cortadoNoRolo: metrosCortadosPorRolo }));
}));

r.post('/baixa-pedido', requireCsrf, ESCREVER, ah(async (req, res) => {
  const pedido = String(corpo(req).pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Envie { pedido }');
  res.json(await baixaPeloPlano(pedido, quem(req)));
}));

// DIVISÃO À MÃO (07/12/2026; livre em 10/12/2026): o rolo de cada peça, em qualquer rolo do tecido — o plano de corte respeita
r.get('/divisao', LER, ah(async (req, res) => {
  const pedido = String(req.query.pedido || '').trim();
  if (!pedido) throw new HttpError(400, 'Parâmetro "pedido" obrigatório');
  const m = await divisaoDoPedido(pedido);
  res.json({ pedido, data: [...m].map(([peca_id, rolo_id]) => ({ peca_id, rolo_id })) });
}));
r.put('/divisao', requireCsrf, ESCREVER, ah(async (req, res) => {
  const d = corpo(req);
  res.json({ ok: true, ...(await gravarDivisao(d.pedido, d.escolhas, quem(req))) });
}));

r.get('/colecoes', LER, ah(async (req, res) => {
  const out = await consultarColecoesNucleo();
  res.json({ data: out.data, nucleo: out.nucleo, ...(out.motivo ? { motivo: out.motivo } : {}) });
}));

// erro de validação com o CAMPO: { error, campo } — o resto segue para o tratador geral (server.js)
// eslint-disable-next-line no-unused-vars
r.use((err, req, res, next) => {
  if (err && err.campo && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message, campo: err.campo });
  return next(err);
});

export default r;
