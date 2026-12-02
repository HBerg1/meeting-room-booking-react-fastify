import { ZodError, type ZodType } from 'zod';
import type { Db } from '@booking/api/db/client.ts';
import { AppError } from '@booking/api/errors';
import { listAvailableRooms } from '@booking/api/services/availability.ts';
import {
  cancelBooking,
  createBooking,
  listMyBookings,
  updateBooking,
} from '@booking/api/services/bookings.ts';
import { listRooms } from '@booking/api/services/rooms.ts';
import {
  cancelBookingInput,
  checkAvailabilityInput,
  createBookingInput,
  listMyBookingsInput,
  listRoomsInput,
  updateBookingInput,
} from './schemas.ts';

export interface ToolContext {
  db: Db;
  /** Utilisateur au nom duquel les réservations sont créées (fixé par la configuration). */
  userId: number;
  now?: () => Date;
}

export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

const ok = (value: unknown): ToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
});

const fail = (code: string, message: string, details?: unknown): ToolResult => ({
  isError: true,
  content: [{ type: 'text', text: JSON.stringify({ error: { code, message, details } }) }],
});

function parse<T>(schema: ZodType<T>, args: unknown): T {
  return schema.parse(args ?? {});
}

/** Convertit les erreurs métier et de validation en résultat d'outil `isError` ; le reste est masqué. */
async function guard(run: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return ok(await run());
  } catch (error) {
    if (error instanceof AppError) return fail(error.code, error.message, error.details);
    if (error instanceof ZodError) {
      return fail('VALIDATION_ERROR', 'Arguments invalides.', error.issues);
    }
    console.error('Erreur inattendue dans un outil MCP :', error);
    return fail('INTERNAL_ERROR', 'Erreur interne.');
  }
}

export function listRoomsTool(ctx: ToolContext, args: unknown): Promise<ToolResult> {
  return guard(async () => {
    parse(listRoomsInput, args);
    return listRooms(ctx.db);
  });
}

export function checkAvailabilityTool(ctx: ToolContext, args: unknown): Promise<ToolResult> {
  return guard(async () => {
    const input = parse(checkAvailabilityInput, args);
    const rooms = await listAvailableRooms(
      ctx.db,
      new Date(input.startsAt),
      new Date(input.endsAt),
      input.minCapacity,
    );
    return { availableRooms: rooms };
  });
}

export function createBookingTool(ctx: ToolContext, args: unknown): Promise<ToolResult> {
  return guard(async () => {
    const input = parse(createBookingInput, args);
    const booking = await createBooking(
      ctx.db,
      ctx.userId,
      {
        roomId: input.roomId,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
        title: input.title,
      },
      (ctx.now ?? (() => new Date()))(),
    );
    return {
      id: booking.id,
      roomId: booking.roomId,
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      title: booking.title,
    };
  });
}

const clock = (ctx: ToolContext) => (ctx.now ?? (() => new Date()))();

export function listMyBookingsTool(ctx: ToolContext, args: unknown): Promise<ToolResult> {
  return guard(async () => {
    parse(listMyBookingsInput, args);
    const mine = await listMyBookings(ctx.db, ctx.userId, clock(ctx));
    return mine.map(({ id, roomId, startsAt, endsAt, title }) => ({
      id,
      roomId,
      startsAt,
      endsAt,
      title,
    }));
  });
}

export function updateBookingTool(ctx: ToolContext, args: unknown): Promise<ToolResult> {
  return guard(async () => {
    const input = parse(updateBookingInput, args);
    // Seul l'auteur peut modifier : le service compare à `ctx.userId`, jamais à une valeur du modèle.
    const booking = await updateBooking(
      ctx.db,
      ctx.userId,
      input.bookingId,
      { startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt), title: input.title },
      clock(ctx),
    );
    return {
      id: booking.id,
      roomId: booking.roomId,
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      title: booking.title,
    };
  });
}

export function cancelBookingTool(ctx: ToolContext, args: unknown): Promise<ToolResult> {
  return guard(async () => {
    const input = parse(cancelBookingInput, args);
    await cancelBooking(ctx.db, ctx.userId, input.bookingId, clock(ctx));
    return { cancelled: input.bookingId };
  });
}
