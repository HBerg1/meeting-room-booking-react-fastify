import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { systemPrompt } from '@booking/agent/agent.ts';
import { anthropicLlm, mcpToolHost } from '@booking/agent/live.ts';
import { createDb } from '@booking/api/db/client.ts';
import { createServer } from '@booking/mcp/server.ts';
import type { OpenSession } from './chatHandler.ts';

const DEFAULT_DATABASE_URL = 'postgres://booking:booking@localhost:5432/booking';

// Un seul pool par processus (le rechargement à chaud de `next dev` réimporte ce module).
const shared = globalThis as { __bookingDb?: ReturnType<typeof createDb> };
function getDb() {
  shared.__bookingDb ??= createDb(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
  return shared.__bookingDb.db;
}

/**
 * Session réelle : API Anthropic + serveur MCP en mémoire (même protocole, sans sous-processus).
 * L'identité de l'utilisateur est fixée ici, depuis la session vérifiée, jamais par le modèle.
 */
export const openLiveSession: OpenSession = async (user) => {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY n'est pas défini");
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer({ db: getDb(), userId: user.id }).connect(serverTransport);
  const client = new Client({ name: 'booking-chat', version: '0.1.0' });
  await client.connect(clientTransport);
  const host = mcpToolHost(client);
  return {
    deps: { llm: anthropicLlm(), host, system: systemPrompt(new Date(), user.name) },
    close: () => host.close(),
  };
};
