import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext.tsx';

/** Route protégée : redirige vers /login si personne n'est connecté. */
export function RequireAuth() {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <p role="status">Chargement…</p>;
  if (state.status === 'anonymous')
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
