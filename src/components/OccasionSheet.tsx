// Add or edit an occasion (SPEC.md, Screens): name, date, optional time and
// note. Delete (rule 16) lives here, and always asks first, naming the occasion.
import { useState } from 'react';
import { draftFromOccasion, emptyOccasionDraft, MAX_OCCASION_NAME_LENGTH, validateOccasionDraft, type OccasionDraft } from '../rules/occasions';
import type { Occasion } from '../db/types';
import { plural } from '../trips/format';
import { Sheet } from './Sheet';

export function OccasionSheet({
  occasion,
  defaultDate,
  itemCount,
  onSave,
  onDelete,
  onClose,
}: {
  /** The occasion being edited, or null when adding. */
  occasion: Occasion | null;
  /** The date a new occasion starts on. */
  defaultDate: string;
  /** How many items would go with it if it were deleted. */
  itemCount: number;
  onSave: (draft: OccasionDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<OccasionDraft>(() => (occasion ? draftFromOccasion(occasion) : emptyOccasionDraft(defaultDate)));
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof OccasionDraft>(key: K, value: OccasionDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setError(null);
  };

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  function save() {
    const problem = validateOccasionDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    void run(() => onSave(draft));
  }

  if (confirming && occasion && onDelete) {
    return (
      <Sheet title={`Delete “${occasion.name}”?`} onClose={onClose}>
        <p className="muted">
          {itemCount === 0
            ? 'It has no items.'
            : `${plural(itemCount, 'item', 'items')} for this occasion will be removed from the trip with it.`}{' '}
          Your masterfile is not affected.
        </p>
        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="button primary danger" onClick={() => void run(onDelete)} disabled={busy}>
          Delete “{occasion.name}”
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Keep it
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title={occasion ? 'Edit occasion' : 'Add occasion'} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            type="text"
            value={draft.name}
            maxLength={MAX_OCCASION_NAME_LENGTH}
            placeholder="For example, Wedding"
            autoFocus={!occasion}
            autoCapitalize="sentences"
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <div className="filter-row">
          <label className="field">
            <span className="field-label">Date</span>
            <input className="input" type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Time (optional)</span>
            <input className="input" type="time" value={draft.time} onChange={(e) => set('time', e.target.value)} />
          </label>
        </div>
        {draft.time !== '' && (
          <button type="button" className="button secondary" onClick={() => set('time', '')}>
            Clear time
          </button>
        )}
        <label className="field">
          <span className="field-label">Note</span>
          <textarea
            className="input"
            rows={2}
            value={draft.note}
            placeholder="Dress code, venue, anything worth remembering"
            autoCapitalize="sentences"
            onChange={(e) => set('note', e.target.value)}
          />
        </label>

        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="button primary" disabled={busy}>
          {occasion ? 'Save changes' : 'Add occasion'}
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {occasion && onDelete && (
          <button type="button" className="button secondary warn-text" onClick={() => setConfirming(true)} disabled={busy}>
            Delete occasion
          </button>
        )}
      </form>
    </Sheet>
  );
}
