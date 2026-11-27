import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthContext.tsx';

export function Layout() {
  const { state, logout } = useAuth();
  const user = state.user;

  return (
    <>
      <header className="header">
        <h1>Réservation de salles</h1>
        {user && (
          <>
            <nav aria-label="Navigation principale">
              <NavLink to="/" end>
                Salles
              </NavLink>
              <NavLink to="/mes-reservations">Mes réservations</NavLink>
              {user.role === 'admin' && <NavLink to="/admin/salles">Administration</NavLink>}
            </nav>
            <div className="session">
              <span>
                {user.name} ({user.role === 'admin' ? 'admin' : 'utilisateur'})
              </span>
              <button type="button" onClick={() => void logout()}>
                Se déconnecter
              </button>
            </div>
          </>
        )}
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
