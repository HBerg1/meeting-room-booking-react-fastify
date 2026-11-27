import type { z } from 'zod';
import { AppError } from '../errors.ts';

/** Valide une entrée avec un schéma Zod ; en cas d'erreur, lève VALIDATION_ERROR avec le détail par champ. */
export function parseWith<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError('VALIDATION_ERROR', 'Les données envoyées sont invalides.', {
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });
}
