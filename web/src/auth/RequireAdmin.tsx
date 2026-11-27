import { Outlet } from 'react-router';
import { useAuth } from './AuthContext.tsx';

/** À placer sous RequireAuth : affiche « Accès refusé » à un utilisateur qui n'est pas administrateur. */
export function RequireAdmin() {
  const { state } = useAuth();
  if (state.user?.role !== 'admin') {
    return (
      <section aria-labelledby="denied-title">
        <h2 id="denied-title">Accès refusé</h2>
        <p>Cette page est réservée aux administrateurs.</p>
      </section>
    );
  }
  return <Outlet />;
}
