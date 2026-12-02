import { resume, start, type AgentDeps, type AgentEvent } from '@booking/agent/agent.ts';
import type { AuthResult, ChatUser } from './auth.ts';
import { isAllowedOrigin } from './origin.ts';
import { chatRequestSchema, type StreamLine } from './protocol.ts';
import type { Limiter } from './rateLimit.ts';
import { signState, verifyState } from './stateToken.ts';

export interface AgentSession {
  deps: Omit<AgentDeps, 'emit'>;
  close(): Promise<void>;
}

/** Ouvre une session d'agent au nom de `user`. Injectée pour pouvoir la simuler. */
export type OpenSession = (user: ChatUser) => Promise<AgentSession>;

export interface ChatHandlerOptions {
  /** Secret de signature, lu à la demande (pas au chargement du module, qui a lieu pendant le build). */
  getSecret: () => string;
  authenticate: (request: Request) => Promise<AuthResult>;
  /** Limite de requêtes par minute (messages et décisions). */
  perMinute: Limiter;
  /** Plafond de nouveaux messages par jour (chaque message coûte des appels au modèle). */
  daily: Limiter;
  /** Rejette un jeton de décision déjà utilisé. */
  consumeOnce: (token: string) => boolean;
  allowedOrigins?: readonly string[];
  now?: () => Date;
}

const json = (
  status: number,
  code: string,
  message: string,
  extra?: object,
  headers?: HeadersInit,
) => Response.json({ error: { code, message, ...extra } }, { status, headers });

export function createChatHandler(openSession: OpenSession, options: ChatHandlerOptions) {
  const now = options.now ?? (() => new Date());

  return async function POST(request: Request): Promise<Response> {
    if (!isAllowedOrigin(request, options.allowedOrigins)) {
      return json(403, 'FORBIDDEN_ORIGIN', 'Origine non autorisée.');
    }

    const auth = await options.authenticate(request);
    if (auth.status === 'unavailable') {
      return json(
        503,
        'UNAVAILABLE',
        "Impossible de vérifier la session : l'API est indisponible.",
      );
    }
    if (auth.status === 'anonymous') {
      return json(401, 'UNAUTHENTICATED', 'Connexion requise.');
    }
    const { user } = auth;

    const tooMany = (limit: { retryAfterSeconds: number }) =>
      json(429, 'RATE_LIMITED', 'Trop de requêtes, réessayez plus tard.', undefined, {
        'Retry-After': String(limit.retryAfterSeconds),
      });
    const minute = options.perMinute.hit(user.id);
    if (!minute.allowed) return tooMany(minute);

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return json(400, 'VALIDATION_ERROR', 'Corps JSON invalide.');
    }
    const parsed = chatRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return json(400, 'VALIDATION_ERROR', 'Requête invalide.', { details: parsed.error.issues });
    }
    const body = parsed.data;

    let secret: string;
    try {
      secret = options.getSecret();
    } catch (error) {
      console.error('Configuration du chat invalide :', error);
      return json(500, 'INTERNAL_ERROR', 'Le chat est mal configuré.');
    }

    // L'état vient du navigateur : on ne s'en sert qu'après vérification de la signature et de l'utilisateur.
    const priorState = body.token ? verifyState(body.token, user.id, secret, now()) : undefined;
    if (body.token && !priorState) {
      return json(403, 'INVALID_STATE', 'État de conversation invalide ou expiré.');
    }
    if (body.type === 'message') {
      if (priorState?.turn) {
        return json(409, 'PENDING_CONFIRMATION', 'Une action attend une confirmation.');
      }
      const day = options.daily.hit(user.id);
      if (!day.allowed) return tooMany(day);
    } else {
      if (!priorState?.turn) {
        return json(409, 'NOTHING_PENDING', "Aucune action n'attend de confirmation.");
      }
      // Une confirmation ne vaut qu'une fois : le même jeton ne peut pas être rejoué.
      if (!options.consumeOnce(body.token)) {
        return json(409, 'ALREADY_DECIDED', 'Cette action a déjà fait l’objet d’une décision.');
      }
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (line: StreamLine) =>
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        let session: AgentSession | undefined;
        try {
          session = await openSession(user);
          const deps: AgentDeps = { ...session.deps, emit: (event: AgentEvent) => send(event) };
          const outcome =
            body.type === 'message'
              ? await start(deps, priorState?.messages ?? [], body.text)
              : await resume(deps, priorState!, body.decision);
          send({
            type: 'outcome',
            status: outcome.status,
            token: signState(outcome.state, user.id, secret, now()),
          });
        } catch (error) {
          console.error('Erreur du chat :', error);
          send({ type: 'error', message: "L'agent a rencontré une erreur." });
        } finally {
          await session?.close().catch(() => undefined);
          controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  };
}
