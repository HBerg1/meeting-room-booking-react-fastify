import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Les workspaces sont du TypeScript non compilé (imports en .ts) : Next doit les transpiler.
  transpilePackages: ['@booking/agent', '@booking/mcp'],
  // Le client MCP lance un sous-processus : on ne le fait pas empaqueter.
  serverExternalPackages: ['@modelcontextprotocol/sdk', '@anthropic-ai/sdk'],
  turbopack: { root: path.resolve(import.meta.dirname, '..') },
};

export default config;
