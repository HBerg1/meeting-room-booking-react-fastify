import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client.ts';
import type { Room, RoomInput } from '../api/types.ts';
import { useQuery } from '../api/useQuery.ts';

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Une erreur inattendue est survenue.';
}

interface RoomFormProps {
  label: string;
  submitLabel: string;
  initial: { name: string; capacity: string };
  onSubmit: (input: RoomInput) => Promise<void>;
  onCancel?: () => void;
}

function RoomForm({ label, submitLabel, initial, onSubmit, onCancel }: RoomFormProps) {
  const [name, setName] = useState(initial.name);
  const [capacity, setCapacity] = useState(initial.capacity);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ name, capacity: Number(capacity) });
      if (!onCancel) {
        setName('');
        setCapacity('');
      }
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form aria-label={label} onSubmit={handleSubmit} className="form">
      <label>
        Nom
        <input
          type="text"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>
      <label>
        Capacité
        <input
          type="number"
          min={1}
          max={500}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          required
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={submitting}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Fermer
          </button>
        )}
      </div>
    </form>
  );
}

function RoomRow({ room, onChanged }: { room: Room; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setError(null);
    try {
      await api<void>(`/rooms/${room.id}`, { method: 'DELETE' });
      onChanged();
    } catch (caught) {
      setError(messageOf(caught));
      setConfirmingDelete(false);
    }
  }

  return (
    <li>
      <strong>{room.name}</strong>
      <span className="muted"> · {room.capacity} places</span>
      {!editing && (
        <div className="actions">
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Modifier la salle « ${room.name} »`}
          >
            Modifier
          </button>
          {!confirmingDelete ? (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Supprimer la salle « ${room.name} »`}
            >
              Supprimer
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void remove()}
                aria-label={`Confirmer la suppression de « ${room.name} »`}
              >
                Confirmer la suppression
              </button>
              <button type="button" onClick={() => setConfirmingDelete(false)}>
                Garder la salle
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {editing && (
        <RoomForm
          label={`Modifier la salle « ${room.name} »`}
          submitLabel="Enregistrer"
          initial={{ name: room.name, capacity: String(room.capacity) }}
          onSubmit={async (input) => {
            await api<Room>(`/rooms/${room.id}`, { method: 'PUT', body: input });
            setEditing(false);
            onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      )}
    </li>
  );
}

export function AdminRoomsPage() {
  const rooms = useQuery<Room[]>('/rooms');

  return (
    <section aria-labelledby="admin-title">
      <h2 id="admin-title">Administration des salles</h2>
      {rooms.error && (
        <p role="alert" className="error">
          {rooms.error.message}
        </p>
      )}
      {rooms.data && rooms.data.length === 0 && (
        <p className="muted">Aucune salle pour le moment.</p>
      )}
      {rooms.data && rooms.data.length > 0 && (
        <ul className="plain" aria-label="Salles">
          {rooms.data.map((room) => (
            <RoomRow key={room.id} room={room} onChanged={rooms.reload} />
          ))}
        </ul>
      )}
      <h3>Ajouter une salle</h3>
      <RoomForm
        label="Nouvelle salle"
        submitLabel="Ajouter la salle"
        initial={{ name: '', capacity: '' }}
        onSubmit={async (input) => {
          await api<Room>('/rooms', { method: 'POST', body: input });
          rooms.reload();
        }}
      />
    </section>
  );
}
