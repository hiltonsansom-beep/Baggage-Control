// Rule 15 (SPEC.md): shown after Edit trip saves with the flying switch changed.
// Flying on offers a Cabin bag and a Suitcase (only the kinds missing). Flying
// off offers to remove empty cabin and hold bags. Closing the sheet declines.
import { useState } from 'react';
import type { FlyingOffer } from '../rules/flyingBags';
import { saveFailureMessage } from '../storage/errors';
import { Sheet } from './Sheet';

export function FlyingOfferSheet({
  offer,
  onAccept,
  onDecline,
}: {
  offer: FlyingOffer;
  /** Does the work, then moves on. Throws to show a message here instead. */
  onAccept: () => Promise<void>;
  onDecline: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const adding = offer.direction === 'add';

  async function accept() {
    setBusy(true);
    try {
      await onAccept();
    } catch (e) {
      setError(saveFailureMessage(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title={adding ? 'Add bags for flying?' : 'Remove the empty flight bags?'} onClose={onDecline}>
      <p className="muted">
        {adding
          ? 'Your trip is saved, and you are flying now. Shall I add these bags, so you can place things in them?'
          : 'Your trip is saved, and you are no longer flying. These bags have nothing in them. Shall I remove them? Bags with items are never removed.'}
      </p>
      <ul className="plain-list">
        {offer.bags.map((b, i) => (
          <li key={`${b.name}-${i}`}>
            <span className="strong">{b.name}</span>
            {adding && <span className="muted"> ({b.kind === 'cabin' ? 'cabin' : 'hold'})</span>}
          </li>
        ))}
      </ul>
      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="button primary" onClick={() => void accept()} disabled={busy}>
        {adding ? 'Add them' : 'Remove them'}
      </button>
      <button type="button" className="button secondary" onClick={onDecline} disabled={busy}>
        {adding ? 'No thanks' : 'Keep them'}
      </button>
    </Sheet>
  );
}
