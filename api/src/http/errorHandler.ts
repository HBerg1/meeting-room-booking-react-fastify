import type { FastifyError, FastifyInstance } from 'fastify';
import { AppError, type ErrorCode } from '../errors.ts';

function body(code: ErrorCode, message: string, details?: Record<string, unknown>) {
  return { error: { code, message, ...(details ? { details } : {}) } };
}

/** Toutes les erreurs HTTP sortent au format `{ error: { code, message, details? } }`. */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send(body(error.code, error.message, error.details));
    }
    const status = (error as FastifyError).statusCode;
    if (status !== undefined && status >= 400 && status < 500) {
      // Erreurs du client gérées par Fastify : JSON mal formé, type de contenu, corps trop gros…
      return reply.status(status).send(body('VALIDATION_ERROR', 'Requête invalide.'));
    }
    request.log.error(error);
    return reply.status(500).send(body('INTERNAL_ERROR', 'Erreur interne du serveur.'));
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send(body('NOT_FOUND', 'Ressource introuvable.'));
  });
}
