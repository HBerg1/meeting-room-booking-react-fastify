import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  cancelBookingTool,
  checkAvailabilityTool,
  createBookingTool,
  listMyBookingsTool,
  listRoomsTool,
  updateBookingTool,
  type ToolContext,
} from './tools.ts';
import {
  cancelBookingInput,
  checkAvailabilityInput,
  createBookingInput,
  updateBookingInput,
} from './schemas.ts';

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

  server.registerTool(
    'list_my_bookings',
    {
      description:
        'Liste mes réservations en cours ou à venir (id, salle, créneau, titre). À appeler avant de modifier ou annuler.',
      annotations: { readOnlyHint: true },
    },
    () => listMyBookingsTool(ctx, {}),
  );

  server.registerTool(
    'update_booking',
    {
      description:
        'Modifie le créneau et le titre de MA réservation (ÉCRITURE en base ; la salle ne change pas).',
      inputSchema: updateBookingInput.shape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (args) => updateBookingTool(ctx, args),
  );

  server.registerTool(
    'cancel_booking',
    {
      description:
        'Annule (supprime) MA réservation (ÉCRITURE destructive). Refusé si elle a déjà commencé.',
      inputSchema: cancelBookingInput.shape,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    (args) => cancelBookingTool(ctx, args),
  );

  return server;
}
