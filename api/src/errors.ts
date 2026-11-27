export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'BOOKING_CONFLICT'
  | 'BOOKING_IN_PAST'
  | 'ROOM_HAS_BOOKINGS'
  | 'ROOM_NAME_TAKEN'
  | 'BOOKING_STARTED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

/** Statut HTTP associé à chaque code d'erreur (voir docs/openapi.yaml). */
const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  BOOKING_IN_PAST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  BOOKING_CONFLICT: 409,
  ROOM_HAS_BOOKINGS: 409,
  ROOM_NAME_TAKEN: 409,
  BOOKING_STARTED: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

/** Erreur métier, convertie en réponse `{ error: { code, message, details? } }` par la couche HTTP. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }
}
