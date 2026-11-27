import { Link } from 'react-router';
import { useQuery } from '../api/useQuery.ts';
import type { Room } from '../api/types.ts';

export function RoomsPage() {
  const { data: rooms, error, loading } = useQuery<Room[]>('/rooms');

  return (
    <section aria-labelledby="rooms-title">
      <h2 id="rooms-title">Salles</h2>
      {loading && <p role="status">Chargement…</p>}
      {error && (
        <p role="alert" className="error">
          {error.message}
        </p>
      )}
      {rooms && rooms.length === 0 && <p className="muted">Aucune salle pour le moment.</p>}
      {rooms && rooms.length > 0 && (
        <ul className="plain">
          {rooms.map((room) => (
            <li key={room.id}>
              <Link to={`/rooms/${room.id}`}>{room.name}</Link>
              <span className="muted"> · {room.capacity} places</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
