export interface Limiter {
  /** Compte une requête pour `key` ; refuse au-delà de `max` dans la fenêtre courante. */
  hit(key: number): { allowed: boolean; retryAfterSeconds: number };
}

/** Fenêtre fixe, en mémoire (une instance) : même principe que la limite de l'API. */
export function createLimiter(options: {
  max: number;
  windowMs: number;
  now?: () => number;
}): Limiter {
  const now = options.now ?? Date.now;
  const windows = new Map<number, { count: number; resetAt: number }>();
  return {
    hit(key) {
      const t = now();
      if (windows.size > 1000) {
        for (const [k, w] of windows) if (w.resetAt <= t) windows.delete(k);
      }
      let window = windows.get(key);
      if (!window || window.resetAt <= t) {
        window = { count: 0, resetAt: t + options.windowMs };
        windows.set(key, window);
      }
      window.count += 1;
      return {
        allowed: window.count <= options.max,
        retryAfterSeconds: Math.max(1, Math.ceil((window.resetAt - t) / 1000)),
      };
    },
  };
}

/** Mémorise des valeurs vues (ex. jetons de décision) pour refuser un rejeu, le temps de leur validité. */
export function createOnce(ttlMs: number, now: () => number = Date.now) {
  const seen = new Map<string, number>();
  return {
    /** Vrai la première fois, faux ensuite. */
    consume(value: string): boolean {
      const t = now();
      for (const [k, expiresAt] of seen) if (expiresAt <= t) seen.delete(k);
      if (seen.has(value)) return false;
      seen.set(value, t + ttlMs);
      return true;
    },
  };
}
