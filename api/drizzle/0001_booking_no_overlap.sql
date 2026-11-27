-- Interdit à la base elle-même deux réservations qui se chevauchent sur une même salle.
-- Intervalle semi-ouvert [début, fin) : deux réservations qui se touchent restent autorisées.
-- Violation => erreur PostgreSQL 23P01 (exclusion_violation), convertie en 409 par l'API.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist ("room_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&);
