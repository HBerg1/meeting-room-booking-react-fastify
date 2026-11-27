import { Route, Routes } from 'react-router';
import { LoginPage } from './auth/LoginPage.tsx';
import { RequireAdmin } from './auth/RequireAdmin.tsx';
import { RequireAuth } from './auth/RequireAuth.tsx';
import { AdminRoomsPage } from './admin/AdminRoomsPage.tsx';
import { MyBookingsPage } from './bookings/MyBookingsPage.tsx';
import { Layout } from './layout/Layout.tsx';
import { RoomPage } from './rooms/RoomPage.tsx';
import { RoomsPage } from './rooms/RoomsPage.tsx';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<RoomsPage />} />
          <Route path="/rooms/:roomId" element={<RoomPage />} />
          <Route path="/mes-reservations" element={<MyBookingsPage />} />
          <Route element={<RequireAdmin />}>
            <Route path="/admin/salles" element={<AdminRoomsPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
