import path from 'node:path';
import { systemPrompt } from '@booking/agent/agent.ts';
import { anthropicLlm, connectMcpHost } from '@booking/agent/live.ts';
import type { OpenSession } from './chatHandler.ts';

const DEFAULT_DATABASE_URL = 'postgres://booking:booking@localhost:5432/booking';

/** Session réelle : API Anthropic + serveur MCP lancé en sous-processus. */
export const openLiveSession: OpenSession = async () => {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY n'est pas défini");
  const mcpMain = path.resolve(process.cwd(), '../mcp/src/main.ts');
  const host = await connectMcpHost(mcpMain, {
    DATABASE_URL: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
    MCP_USER_EMAIL: process.env.MCP_USER_EMAIL ?? '',
  });
  return {
    deps: { llm: anthropicLlm(), host, system: systemPrompt(new Date()) },
    close: () => host.close(),
  };
};
