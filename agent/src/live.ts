import Anthropic from '@anthropic-ai/sdk';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import type { AssistantBlock, LlmClient, ToolHost } from './types.ts';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

/** Client LLM réel (API Anthropic). La clé vient de `ANTHROPIC_API_KEY`. */
export function anthropicLlm(model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL): LlmClient {
  const anthropic = new Anthropic();
  return {
    async complete({ system, messages, tools }) {
      const response = await anthropic.messages.create({
        model,
        max_tokens: 2048,
        system,
        messages,
        tools: tools.map((t) => ({
          name: t.name,
          description: t.description ?? '',
          input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
        })),
      });
      const blocks: AssistantBlock[] = [];
      for (const block of response.content) {
        if (block.type === 'text') blocks.push({ type: 'text', text: block.text });
        if (block.type === 'tool_use') {
          blocks.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input });
        }
      }
      return blocks;
    },
  };
}

/** Lance le serveur MCP (`mcpMain` = chemin de mcp/src/main.ts) en sous-processus (stdio) et expose ses outils. À fermer avec `close()`. */
export async function connectMcpHost(
  mcpMain: string,
  env: { DATABASE_URL: string; MCP_USER_EMAIL: string },
): Promise<ToolHost & { close(): Promise<void> }> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcpMain],
    env: { ...getDefaultEnvironment(), ...env },
    stderr: 'inherit',
  });
  const client = new Client({ name: 'booking-agent', version: '0.1.0' });
  await client.connect(transport);
  return mcpToolHost(client);
}

/** Adapte un client MCP déjà connecté (stdio ou mémoire) à l'interface `ToolHost` de l'agent. */
export function mcpToolHost(client: Client): ToolHost & { close(): Promise<void> } {
  return {
    async listTools() {
      const { tools } = await client.listTools();
      return tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as Record<string, unknown>,
      }));
    },
    async callTool(name, args) {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
      const content = result.content as Array<{ type: string; text?: string }>;
      const text = content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      return { text, isError: Boolean(result.isError) };
    },
    close: () => client.close(),
  };
}
