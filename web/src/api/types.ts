// Types écrits à la main d'après docs/openapi.yaml (décision D10).
export type Role = 'user' | 'admin';

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
}

export interface Room {
  id: number;
  name: string;
  capacity: number;
}

export interface Booking {
  id: number;
  roomId: number;
  userId: number;
  userName: string;
  /** Instant UTC, ISO 8601 avec suffixe Z. */
  startsAt: string;
  endsAt: string;
  title: string;
}

export interface RoomInput {
  name: string;
  capacity: number;
}
