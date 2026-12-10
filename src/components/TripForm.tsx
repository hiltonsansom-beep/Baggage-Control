// The form shared by New trip and Edit trip.
import { useState } from 'react';
import type { Tag } from '../db/types';
import { saveFailureMessage } from '../storage/errors';
import { validateTripDraft, withStartDate, type TripDraft } from '../trips/draft';

export function TripForm({
  initial,
  tags,
  carriedTagIds,
  submitLabel,
  hint,
  onSubmit,
  onCancel,
}: {
  initial: TripDraft;
  /** Activity tags that can be chosen (archived ones left out). */
  tags: readonly Tag[];
  /** Tags already on the trip that are archived now, so they can still be switched off. */
  carriedTagIds: readonly string[];
  submitLabel: string;
  hint?: string;
  onSubmit: (draft: TripDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<TripDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof TripDraft>(key: K, value: TripDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setError(null);
  };
  const toggleTag = (id: string) =>
    set('activeTagIds', draft.activeTagIds.includes(id) ? draft.activeTagIds.filter((t) => t !== id) : [...draft.activeTagIds, id]);

  async function submit() {
    const problem = validateTripDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(draft);
    } catch (e) {
      setError(saveFailureMessage(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card stack">
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            type="text"
            value={draft.name}
            placeholder="For example, Ski week"
            autoCapitalize="sentences"
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">Destination</span>
          <input
            className="input"
            type="text"
            value={draft.destination}
            autoCapitalize="words"
            onChange={(e) => set('destination', e.target.value)}
          />
        </label>
        <div className="filter-row">
          <label className="field">
            <span className="field-label">Start date</span>
            <input
              className="input"
              type="date"
              value={draft.startDate}
              onChange={(e) => {
                setDraft((d) => withStartDate(d, e.target.value));
                setError(null);
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">End date</span>
            <input
              className="input"
              type="date"
              value={draft.endDate}
              min={draft.startDate || undefined}
              onChange={(e) => set('endDate', e.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="card stack">
        <label className="switch-row">
          <span className="row-main">
            <span className="row-name">Flying</span>
            <span className="row-sub muted small">Adds a cabin bag and a suitcase, and flying items</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={draft.flying} onChange={(e) => set('flying', e.target.checked)} />
        </label>
        <label className="switch-row">
          <span className="row-main">
            <span className="row-name">Crossing borders</span>
            <span className="row-sub muted small">Adds passport-and-paperwork items</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={draft.crossingBorders}
            onChange={(e) => set('crossingBorders', e.target.checked)}
          />
        </label>
      </div>

      <div className="card stack" role="group" aria-labelledby="trip-activities">
        <span id="trip-activities" className="field-label">Activities</span>
        {tags.length === 0 && carriedTagIds.length === 0 ? (
          <p className="muted">No activity tags yet. You can create them in Settings.</p>
        ) : (
          <div className="chips">
            {tags.map((t) => (
              <button key={t.id} type="button" className="chip-toggle" aria-pressed={draft.activeTagIds.includes(t.id)} onClick={() => toggleTag(t.id)}>
                {t.name}
              </button>
            ))}
            {carriedTagIds.map((id) => (
              <button key={id} type="button" className="chip-toggle" aria-pressed={draft.activeTagIds.includes(id)} onClick={() => toggleTag(id)}>
                Archived tag
              </button>
            ))}
          </div>
        )}
        {hint && <p className="muted small">{hint}</p>}
      </div>

      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="button primary" disabled={busy}>
        {submitLabel}
      </button>
      <button type="button" className="button secondary" onClick={onCancel} disabled={busy}>
        Cancel
      </button>
    </form>
  );
}
