/** Code d'erreur PostgreSQL (SQLSTATE) : Drizzle enveloppe l'erreur de `pg` dans `cause`. */
export function pgErrorCode(error: unknown): string | undefined {
  const err = error as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = err?.cause?.code ?? err?.code;
  return typeof code === 'string' ? code : undefined;
}

export const PG_EXCLUSION_VIOLATION = '23P01';
