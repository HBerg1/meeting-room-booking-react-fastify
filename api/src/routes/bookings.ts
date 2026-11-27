import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../http/auth.ts';
import { parseWith } from '../http/validation.ts';
import {
  cancelBooking,
  createBooking,
  listMyBookings,
  toBookingDto,
  updateBooking,
} from '../services/bookings.ts';

const isoInstant = z.iso.datetime().transform((value) => new Date(value));
const slotFields = { startsAt: isoInstant, endsAt: isoInstant, title: z.string() };
const createSchema = z.object({ roomId: z.number().int().positive(), ...slotFields });
const updateSchema = z.object(slotFields);
const bookingIdParams = z.object({ bookingId: z.coerce.number().int().positive() });

export interface BookingRoutesOptions {
  now: () => Date;
}

export const bookingRoutes: FastifyPluginAsync<BookingRoutesOptions> = async (app, options) => {
  app.addHook('preHandler', requireAuth);

  app.post('/', async (request, reply) => {
    const user = request.currentUser!;
    const booking = await createBooking(
      app.db,
      user.id,
      parseWith(createSchema, request.body),
      options.now(),
    );
    return reply.status(201).send(toBookingDto(booking, user.name));
  });

  app.get('/mine', async (request) =>
    listMyBookings(app.db, request.currentUser!.id, options.now()),
  );

  app.put('/:bookingId', async (request) => {
    const user = request.currentUser!;
    const { bookingId } = parseWith(bookingIdParams, request.params);
    const booking = await updateBooking(
      app.db,
      user.id,
      bookingId,
      parseWith(updateSchema, request.body),
      options.now(),
    );
    return toBookingDto(booking, user.name);
  });

  app.delete('/:bookingId', async (request, reply) => {
    const { bookingId } = parseWith(bookingIdParams, request.params);
    await cancelBooking(app.db, request.currentUser!.id, bookingId, options.now());
    return reply.status(204).send();
  });
};
