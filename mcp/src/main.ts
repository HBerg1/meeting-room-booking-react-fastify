import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createDb, requireDatabaseUrl } from '@booking/api/db/client.ts';
import { resolveUserId } from './config.ts';
import { createServer } from './server.ts';

// stdout est réservé au protocole MCP : tout journal passe par stderr.
const { db, pool } = createDb(requireDatabaseUrl());
const userId = await resolveUserId(db, process.env.MCP_USER_EMAIL);
const server = createServer({ db, userId });

process.on('SIGTERM', () => void pool.end().then(() => process.exit(0)));
await server.connect(new StdioServerTransport());
console.error(`Serveur MCP « booking » prêt (utilisateur ${userId}).`);
