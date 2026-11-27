import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './client.ts';

interface Result<T> {
  /** Clé de la requête qui a produit ce résultat (chemin + numéro de rechargement). */
  key: string;
  data: T | undefined;
  error: ApiError | undefined;
}

/**
 * GET d'une ressource ; recharge quand `path` change ou quand `reload()` est appelé. `path` nul = pas d'appel.
 * `loading` est dérivé : il vaut vrai tant que le dernier résultat reçu ne correspond pas à la requête courante,
 * donc une réponse tardive d'une ancienne requête n'est jamais affichée.
 */
export function useQuery<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result<T> | undefined>(undefined);
  const key = path === null ? null : `${version}:${path}`;

  useEffect(() => {
    if (path === null || key === null) return;
    let cancelled = false;
    api<T>(path)
      .then((data) => !cancelled && setResult({ key, data, error: undefined }))
      .catch((error: unknown) => {
        if (cancelled) return;
        const apiError =
          error instanceof ApiError
            ? error
            : new ApiError(0, 'UNKNOWN_ERROR', 'Erreur inattendue.');
        setResult({ key, data: undefined, error: apiError });
      });
    return () => {
      cancelled = true;
    };
  }, [path, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = result !== undefined && result.key === key;
  return {
    // Pendant un rechargement, on garde les anciennes données affichées (évite le clignotement).
    data: result?.data,
    error: current ? result.error : undefined,
    loading: key !== null && !current,
    reload,
  };
}
