import { resume, start, type AgentDeps, type AgentEvent } from '@booking/agent/agent.ts';
import { chatRequestSchema, type StreamLine } from './protocol.ts';

export interface AgentSession {
  deps: Omit<AgentDeps, 'emit'>;
  close(): Promise<void>;
}

/** Ouvre une session d'agent (modèle + outils) pour une requête. Injectée pour pouvoir la simuler. */
export type OpenSession = () => Promise<AgentSession>;

const json = (status: number, body: unknown) => Response.json(body, { status });

export function createChatHandler(openSession: OpenSession) {
  return async function POST(request: Request): Promise<Response> {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return json(400, { error: { code: 'VALIDATION_ERROR', message: 'Corps JSON invalide.' } });
    }
    const parsed = chatRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return json(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Requête invalide.',
          details: parsed.error.issues,
        },
      });
    }
    const body = parsed.data;

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (line: StreamLine) =>
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        let session: AgentSession | undefined;
        try {
          session = await openSession();
          const deps: AgentDeps = { ...session.deps, emit: (event: AgentEvent) => send(event) };
          const outcome =
            body.type === 'message'
              ? await start(deps, body.messages, body.text)
              : await resume(deps, body.state, body.decision);
          send({ type: 'outcome', status: outcome.status, state: outcome.state });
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
