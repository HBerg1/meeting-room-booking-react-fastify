import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['user', 'admin']);

export const users = pgTable('users', {
  id: serial().primaryKey(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text('password_hash').notNull(),
  role: userRole().notNull().default('user'),
});

export const rooms = pgTable(
  'rooms',
  {
    id: serial().primaryKey(),
    name: text().notNull().unique(),
    capacity: integer().notNull(),
  },
  (t) => [check('rooms_capacity_positive', sql`${t.capacity} > 0`)],
);

// La contrainte d'exclusion anti-chevauchement (`bookings_no_overlap`) n'est pas modélisable
// ici : elle est écrite en SQL dans la migration `0001_booking_no_overlap.sql`.
export const bookings = pgTable(
  'bookings',
  {
    id: serial().primaryKey(),
    roomId: integer('room_id')
      .notNull()
      .references(() => rooms.id),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    title: text().notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    check('bookings_valid_range', sql`${t.endsAt} > ${t.startsAt}`),
    index('bookings_room_starts_idx').on(t.roomId, t.startsAt),
    index('bookings_user_starts_idx').on(t.userId, t.startsAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Room = typeof rooms.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
