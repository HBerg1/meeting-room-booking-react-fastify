import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '../api/useQuery.ts';
import type { Booking, Room } from '../api/types.ts';
import { api } from '../api/client.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { BookingForm } from '../bookings/BookingForm.tsx';
import { BookingListItem } from '../bookings/BookingListItem.tsx';
import { formatRange, freeSlots, localDayWindow, toDateInputValue } from '../lib/dates.ts';

const OPEN_HOUR = 8;
const CLOSE_HOUR = 20;

export function RoomPage() {
  const roomId = Number(useParams().roomId);
  const { state } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedDay = searchParams.get('jour');
  // Le jour choisi vit dans l'URL (`?jour=AAAA-MM-JJ`) : la page est partageable et testable.
  const day =
    requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay)
      ? requestedDay
      : toDateInputValue(new Date());

  const rooms = useQuery<Room[]>('/rooms');
  const room = rooms.data?.find((r) => r.id === roomId);

  const window = useMemo(() => localDayWindow(day), [day]);
  const bookingsPath = Number.isInteger(roomId)
    ? `/rooms/${roomId}/bookings?from=${encodeURIComponent(window.start.toISOString())}&to=${encodeURIComponent(window.end.toISOString())}`
    : null;
  const bookings = useQuery<Booking[]>(bookingsPath);

  const openWindow = {
    start: new Date(
      window.start.getFullYear(),
      window.start.getMonth(),
      window.start.getDate(),
      OPEN_HOUR,
    ),
    end: new Date(
      window.start.getFullYear(),
      window.start.getMonth(),
      window.start.getDate(),
      CLOSE_HOUR,
    ),
  };
  const free = bookings.data
    ? freeSlots(
        bookings.data.map((b) => ({ start: new Date(b.startsAt), end: new Date(b.endsAt) })),
        openWindow,
      )
    : [];

  if (rooms.data && !room) {
    return (
      <section>
        <h2>Salle introuvable</h2>
        <Link to="/">Retour aux salles</Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="room-title">
      <p>
        <Link to="/">← Toutes les salles</Link>
      </p>
      <h2 id="room-title">{room ? room.name : 'Salle'}</h2>
      {room && <p className="muted">{room.capacity} places</p>}

      <label>
        Jour{' '}
        <input
          type="date"
          value={day}
          onChange={(e) =>
            e.target.value && setSearchParams({ jour: e.target.value }, { replace: true })
          }
        />
      </label>

      <h3>Réservations du jour</h3>
      {bookings.loading && <p role="status">Chargement…</p>}
      {bookings.error && (
        <p role="alert" className="error">
          {bookings.error.message}
        </p>
      )}
      {bookings.data && bookings.data.length === 0 && (
        <p className="muted">Aucune réservation ce jour-là.</p>
      )}
      {bookings.data && bookings.data.length > 0 && (
        <ul className="plain" aria-label="Réservations du jour">
          {bookings.data.map((b) => (
            <BookingListItem
              key={b.id}
              booking={b}
              canEdit={b.userId === state.user?.id}
              onChanged={bookings.reload}
            />
          ))}
        </ul>
      )}

      {bookings.data && (
        <>
          <h3>
            Créneaux libres ({OPEN_HOUR}h–{CLOSE_HOUR}h)
          </h3>
          {free.length === 0 ? (
            <p className="muted">Aucun créneau libre.</p>
          ) : (
            <ul className="plain" aria-label="Créneaux libres">
              {free.map((slot) => (
                <li key={slot.start.getTime()}>
                  {formatRange(slot.start.toISOString(), slot.end.toISOString())}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {room && (
        <>
          <h3>Réserver cette salle</h3>
          <BookingForm
            key={day}
            label="Nouvelle réservation"
            submitLabel="Réserver"
            initial={{ start: `${day}T09:00`, end: `${day}T10:00`, title: '' }}
            onSubmit={async (values) => {
              await api('/bookings', { method: 'POST', body: { roomId, ...values } });
              bookings.reload();
            }}
          />
        </>
      )}
    </section>
  );
}
