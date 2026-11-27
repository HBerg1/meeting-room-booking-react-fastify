import { useQuery } from '../api/useQuery.ts';
import type { Booking, Room } from '../api/types.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { BookingListItem } from './BookingListItem.tsx';

export function MyBookingsPage() {
  const { state } = useAuth();
  const bookings = useQuery<Booking[]>('/bookings/mine');
  const rooms = useQuery<Room[]>('/rooms');
  const roomName = (id: number) => rooms.data?.find((r) => r.id === id)?.name;

  return (
    <section aria-labelledby="mine-title">
      <h2 id="mine-title">Mes réservations</h2>
      {bookings.loading && !bookings.data && <p role="status">Chargement…</p>}
      {bookings.error && (
        <p role="alert" className="error">
          {bookings.error.message}
        </p>
      )}
      {bookings.data && bookings.data.length === 0 && (
        <p className="muted">Vous n'avez aucune réservation à venir.</p>
      )}
      {bookings.data && bookings.data.length > 0 && (
        <ul className="plain" aria-label="Mes réservations à venir">
          {bookings.data.map((booking) => (
            <BookingListItem
              key={booking.id}
              booking={booking}
              roomName={roomName(booking.roomId)}
              showDate
              canEdit={booking.userId === state.user?.id}
              onChanged={bookings.reload}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
