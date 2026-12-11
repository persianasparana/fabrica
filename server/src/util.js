/** Erro HTTP com status e mensagem JSON. */
export class HttpError extends Error {
  /** `extra` (opcional): `{ codigo, dados }` — saem na resposta ao lado de `error` (a tela decide pelo código) */
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    if (extra && typeof extra === 'object') {
      if (extra.codigo) this.codigo = String(extra.codigo);
      if (extra.dados !== undefined) this.dados = extra.dados;
    }
  }
}

/** Envolve handlers async para encaminhar erros ao error handler do Express. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
