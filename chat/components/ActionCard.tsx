import type { ActionStatus, Item } from '../lib/items.ts';

type Action = Extract<Item, { kind: 'action' }>;

const LABELS: Record<ActionStatus, string> = {
  running: 'En cours…',
  awaiting: 'En attente de confirmation',
  done: 'Terminée',
  error: 'Échec',
  rejected: 'Refusée',
};

const TOOL_TITLES: Record<string, string> = {
  list_rooms: 'Lister les salles',
  check_availability: 'Vérifier les disponibilités',
  create_booking: 'Créer une réservation',
  list_my_bookings: 'Lister mes réservations',
  update_booking: 'Modifier une réservation',
  cancel_booking: 'Annuler une réservation',
};

const CONFIRM_TEXT: Record<string, string> = {
  create_booking: 'Cette action crée une réservation. Confirmer ?',
  update_booking: 'Cette action modifie une réservation. Confirmer ?',
  cancel_booking: 'Cette action supprime définitivement la réservation. Confirmer ?',
};

const FIELDS: Record<string, string> = {
  roomId: 'Salle (id)',
  bookingId: 'Réservation (id)',
  startsAt: 'Début',
  endsAt: 'Fin',
  title: 'Titre',
  minCapacity: 'Capacité min.',
};

const paris = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatValue(key: string, value: unknown): string {
  if ((key === 'startsAt' || key === 'endsAt') && typeof value === 'string') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return `${paris.format(date)} (Paris)`;
  }
  return String(value);
}

export function ActionCard({
  action,
  busy,
  onDecide,
}: {
  action: Action;
  busy: boolean;
  onDecide(decision: 'approved' | 'rejected'): void;
}) {
  const title = TOOL_TITLES[action.name] ?? action.name;
  const entries =
    action.input && typeof action.input === 'object' ? Object.entries(action.input) : [];
  return (
    <article className={`card card-${action.status}`} aria-label={`Action : ${title}`}>
      <header>
        <strong>{title}</strong>
        <span className="status">{LABELS[action.status]}</span>
      </header>
      {entries.length > 0 && (
        <dl>
          {entries.map(([key, value]) => (
            <div key={key}>
              <dt>{FIELDS[key] ?? key}</dt>
              <dd>{formatValue(key, value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {action.result && (
        <details>
          <summary>Résultat</summary>
          <pre>{action.result}</pre>
        </details>
      )}
      {action.status === 'awaiting' && (
        <div className="actions">
          <p>{CONFIRM_TEXT[action.name] ?? 'Cette action écrit en base. Confirmer ?'}</p>
          <button type="button" disabled={busy} onClick={() => onDecide('approved')}>
            Confirmer
          </button>
          <button type="button" disabled={busy} onClick={() => onDecide('rejected')}>
            Refuser
          </button>
        </div>
      )}
    </article>
  );
}
