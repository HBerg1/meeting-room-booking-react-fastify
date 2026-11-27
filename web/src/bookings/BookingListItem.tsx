import { useState } from 'react';
import { api } from '../api/client.ts';
import type { Booking } from '../api/types.ts';
import { describeError } from './errors.ts';
import { BookingForm } from './BookingForm.tsx';
import { formatDateTime, formatRange, isoToLocalInput } from '../lib/dates.ts';

interface Props {
  booking: Booking;
  /** Nom de la salle (page « Mes réservations »). */
  roomName?: string;
  /** Affiche la date complète plutôt que la seule plage horaire. */
  showDate?: boolean;
  /** Propose Modifier / Annuler (réservations de l'utilisateur connecté). */
  canEdit: boolean;
  onChanged: () => void;
}

export function BookingListItem({
  booking,
  roomName,
  showDate = false,
  canEdit,
  onChanged,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setError(null);
    try {
      await api<void>(`/bookings/${booking.id}`, { method: 'DELETE' });
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
      setConfirmingCancel(false);
    }
  }

  return (
    <li>
      <strong>
        {showDate
          ? formatDateTime(booking.startsAt)
          : formatRange(booking.startsAt, booking.endsAt)}
      </strong>
      {showDate && <span> – {formatRange(booking.startsAt, booking.endsAt).split(' – ')[1]}</span>}{' '}
      · {booking.title}
      {roomName && <span className="muted"> · {roomName}</span>}
      <span className="muted"> · {booking.userName}</span>
      {canEdit && !editing && (
        <div className="actions">
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Modifier la réservation « ${booking.title} »`}
          >
            Modifier
          </button>
          {!confirmingCancel ? (
            <button
              type="button"
              onClick={() => setConfirmingCancel(true)}
              aria-label={`Annuler la réservation « ${booking.title} »`}
            >
              Annuler
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void cancel()}
                aria-label={`Confirmer l'annulation de « ${booking.title} »`}
              >
                Confirmer l'annulation
              </button>
              <button type="button" onClick={() => setConfirmingCancel(false)}>
                Garder la réservation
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
        <BookingForm
          label={`Modifier la réservation « ${booking.title} »`}
          submitLabel="Enregistrer"
          initial={{
            start: isoToLocalInput(booking.startsAt),
            end: isoToLocalInput(booking.endsAt),
            title: booking.title,
          }}
          onSubmit={async (values) => {
            await api<Booking>(`/bookings/${booking.id}`, { method: 'PUT', body: values });
            setEditing(false);
            onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      )}
    </li>
  );
}
