import { useState, type FormEvent } from 'react';
import { describeError } from './errors.ts';
import { localInputToIso } from '../lib/dates.ts';

export interface BookingFormValues {
  startsAt: string;
  endsAt: string;
  title: string;
}

interface Props {
  /** Nom accessible du formulaire (distingue la création des modifications en cours). */
  label: string;
  submitLabel: string;
  /** Valeurs initiales au format des champs `datetime-local` (heure locale). */
  initial: { start: string; end: string; title: string };
  onSubmit: (values: BookingFormValues) => Promise<void>;
  onCancel?: () => void;
}

export function BookingForm({ label, submitLabel, initial, onSubmit, onCancel }: Props) {
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [title, setTitle] = useState(initial.title);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const startsAt = new Date(start);
    const endsAt = new Date(end);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      setError('Renseignez un début et une fin valides.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({ startsAt: localInputToIso(start), endsAt: localInputToIso(end), title });
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form aria-label={label} onSubmit={handleSubmit} className="form">
      <label>
        Début
        <input
          type="datetime-local"
          step={900}
          value={start}
          onChange={(e) => setStart(e.target.value)}
          required
        />
      </label>
      <label>
        Fin
        <input
          type="datetime-local"
          step={900}
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          required
        />
      </label>
      <label>
        Titre
        <input
          type="text"
          value={title}
          maxLength={100}
          onChange={(e) => setTitle(e.target.value)}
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
