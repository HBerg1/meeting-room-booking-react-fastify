import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, requireRole } from '../http/auth.ts';
import { parseWith } from '../http/validation.ts';
import { AppError } from '../errors.ts';
import { listRoomBookings } from '../services/bookings.ts';
import { createRoom, deleteRoom, listRooms, updateRoom } from '../services/rooms.ts';

const roomSchema = z.object({
  name: z.string().trim().min(1).max(60),
  capacity: z.number().int().min(1).max(500),
});
const roomIdParams = z.object({ roomId: z.coerce.number().int().positive() });
const isoInstant = z.iso.datetime().transform((value) => new Date(value));
const windowQuery = z.object({ from: isoInstant, to: isoInstant });

const MAX_WINDOW_MS = 31 * 24 * 60 * 60 * 1000;

export interface RoomRoutesOptions {
  now: () => Date;
}

export const roomRoutes: FastifyPluginAsync<RoomRoutesOptions> = async (app, options) => {
  const admin = [requireAuth, requireRole('admin')];

  app.get('/', { preHandler: [requireAuth] }, async () => listRooms(app.db));

  app.post('/', { preHandler: admin }, async (request, reply) => {
    const room = await createRoom(app.db, parseWith(roomSchema, request.body));
    return reply.status(201).send(room);
  });

  app.put('/:roomId', { preHandler: admin }, async (request) => {
    const { roomId } = parseWith(roomIdParams, request.params);
    return updateRoom(app.db, roomId, parseWith(roomSchema, request.body));
  });

  app.delete('/:roomId', { preHandler: admin }, async (request, reply) => {
    const { roomId } = parseWith(roomIdParams, request.params);
    await deleteRoom(app.db, roomId, options.now());
    return reply.status(204).send();
  });

  app.get('/:roomId/bookings', { preHandler: [requireAuth] }, async (request) => {
    const { roomId } = parseWith(roomIdParams, request.params);
    const { from, to } = parseWith(windowQuery, request.query);
    if (to.getTime() <= from.getTime() || to.getTime() - from.getTime() > MAX_WINDOW_MS) {
      throw new AppError(
        'VALIDATION_ERROR',
        'La fenêtre doit être positive et ne pas dépasser 31 jours.',
      );
    }
    return listRoomBookings(app.db, roomId, from, to);
  });
};
