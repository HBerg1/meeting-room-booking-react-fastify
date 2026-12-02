/**
 * Contrôle d'origine d'une requête qui écrit (défense CSRF en plus du cookie SameSite) : l'en-tête
 * `Origin` est obligatoire et son hôte doit être celui auquel la requête a été adressée (`Host`),
 * ou figurer dans `CHAT_ALLOWED_ORIGINS` (liste séparée par des virgules, utile derrière un proxy
 * qui réécrit `Host`). On ne se fie pas à `request.url`, que le serveur reconstruit.
 */
export function isAllowedOrigin(request: Request, extra: readonly string[] = []): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  if (extra.includes(origin)) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false; // par exemple « null »
  }
  const host = request.headers.get('host') ?? new URL(request.url).host;
  return originHost === host;
}

export function allowedOriginsFromEnv(
  env: Record<string, string | undefined> = process.env,
): string[] {
  return (env.CHAT_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
