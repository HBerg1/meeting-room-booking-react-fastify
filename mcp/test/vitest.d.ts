// Valeur fournie par le setup global de `api/` (voir ../vitest.config.ts).
declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}
export {};
