import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Les workspaces sont du TypeScript non compilé (imports en .ts) : Next doit les transpiler.
  transpilePackages: ['@booking/agent', '@booking/mcp', '@booking/api'],
  // Paquets serveur à ne pas empaqueter (client SQL natif, SDK).
  serverExternalPackages: ['@modelcontextprotocol/sdk', '@anthropic-ai/sdk', 'pg'],
  turbopack: { root: path.resolve(import.meta.dirname, '..') },
};

export default config;
