import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  checkAvailabilityTool,
  createBookingTool,
  listRoomsTool,
  type ToolContext,
} from './tools.ts';
import { checkAvailabilityInput, createBookingInput } from './schemas.ts';

export function createServer(ctx: ToolContext): McpServer {
  const server = new McpServer({ name: 'booking', version: '0.1.0' });

  server.registerTool(
    'list_rooms',
    {
      description: 'Liste les salles de réunion (id, nom, capacité).',
      annotations: { readOnlyHint: true },
    },
    () => listRoomsTool(ctx, {}),
  );

  server.registerTool(
    'check_availability',
    {
      description:
        'Liste les salles libres sur [startsAt, endsAt). Les créneaux contigus ne se chevauchent pas.',
      inputSchema: checkAvailabilityInput.shape,
      annotations: { readOnlyHint: true },
    },
    (args) => checkAvailabilityTool(ctx, args),
  );

  server.registerTool(
    'create_booking',
    {
      description:
        'Crée une réservation (ÉCRITURE en base). À n’appeler qu’après avoir vérifié la disponibilité.',
      inputSchema: createBookingInput.shape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) => createBookingTool(ctx, args),
  );

  return server;
}
