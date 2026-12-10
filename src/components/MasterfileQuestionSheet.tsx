// Rule 22 (SPEC.md): shown after a line's category was changed on a trip, for an
// ordinary line whose master item is not archived. Yes moves the master item to
// the new category too. No, or closing the sheet, leaves the masterfile as it is.
import { useState } from 'react';
import { saveFailureMessage } from '../storage/errors';
import { Sheet } from './Sheet';

export function MasterfileQuestionSheet({
  itemName,
  categoryName,
  onYes,
  onNo,
}: {
  itemName: string;
  /** The category the line has just moved to. */
  categoryName: string;
  /** Moves the master item, then moves on. Throws to show a message here instead. */
  onYes: () => Promise<void>;
  /** No, or closing the sheet. */
  onNo: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function yes() {
    setBusy(true);
    try {
      await onYes();
    } catch (e) {
      setError(saveFailureMessage(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Also change it in the Masterfile for future trips?" onClose={onNo}>
      <p className="muted">
        “{itemName}” is now in {categoryName} on this trip. Yes moves it there in the Masterfile too, so new trips start with
        it there. No leaves the Masterfile as it is. Trips you have already made are not changed either way.
      </p>
      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="button primary" onClick={() => void yes()} disabled={busy}>
        Yes
      </button>
      <button type="button" className="button secondary" onClick={onNo} disabled={busy}>
        No
      </button>
    </Sheet>
  );
}
