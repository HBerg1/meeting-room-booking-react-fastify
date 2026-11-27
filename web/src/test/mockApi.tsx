import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App.tsx';
import { AuthProvider } from '../auth/AuthContext.tsx';

export interface MockResponse {
  status?: number;
  body?: unknown;
}
export type Handler = MockResponse | ((request: { url: URL; body: unknown }) => MockResponse);
/** Clé : « MÉTHODE /chemin » (sans /api, sans query). */
export type Routes = Record<string, Handler>;

export interface RecordedCall {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

/** Remplace `fetch` par un faux serveur et enregistre les appels. Une route absente fait échouer le test. */
export function mockApi(routes: Routes) {
  const calls: RecordedCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api/, '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, search: url.search, body });
    const handler = routes[`${method} ${path}`];
    if (!handler) throw new Error(`Appel non prévu dans le test : ${method} ${path}`);
    const { status = 200, body: payload } =
      typeof handler === 'function' ? handler({ url, body }) : handler;
    return new Response(payload === undefined ? null : JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

export const BOB = { id: 2, email: 'bob@example.test', name: 'Bob Martin', role: 'user' as const };
export const ADMIN = {
  id: 1,
  email: 'admin@example.test',
  name: 'Alice Admin',
  role: 'admin' as const,
};
export const UNAUTHENTICATED = {
  status: 401,
  body: { error: { code: 'UNAUTHENTICATED', message: 'Authentification requise.' } },
};
