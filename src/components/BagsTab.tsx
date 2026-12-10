// The Bags tab (SPEC.md, Screens and "Bags and cabin warning"): the trip's bags
// with name, kind and how many lines each holds. Add, rename, change kind and
// delete. On me is built in and cannot be deleted. Deleting a bag that has
// items asks first and leaves its items unassigned.
import { useState } from 'react';
import { db } from '../db/db';
import type { Bag, BagKind, Trip, TripItem } from '../db/types';
import { BAG_KIND_LABEL, BAG_KINDS, bagItemCount, MAX_BAG_NAME_LENGTH, validateBagName } from '../rules/bagEdit';
import { bagWarningCount } from '../rules/cabin';
import { liveContext } from '../rules/context';
import { saveFailureMessage } from '../storage/errors';
import { plural } from '../trips/format';
import { addBag, deleteBag, saveBag, type BagInput } from '../trips/bagStore';
import { Sheet } from './Sheet';

type Editor = { mode: 'add' } | { mode: 'edit'; id: string } | null;

export function BagsTab({ trip, bags, items }: { trip: Trip; bags: Bag[]; items: TripItem[] }) {
  const [editor, setEditor] = useState<Editor>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const editing = editor?.mode === 'edit' ? bags.find((b) => b.id === editor.id) : undefined;

  return (
    <>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <button type="button" className="button primary" onClick={() => setEditor({ mode: 'add' })}>
        Add bag
      </button>

      <ul className="card list">
        {bags.map((bag) => {
          const count = bagItemCount(bag.id, items);
          const warnings = bagWarningCount(trip.flying, bag, items);
          const sub = [BAG_KIND_LABEL[bag.kind], bag.isOnMe ? 'Built in' : '', plural(count, 'item', 'items')].filter(Boolean).join(' · ');
          return (
            <li key={bag.id}>
              <button type="button" className="row" onClick={() => setEditor({ mode: 'edit', id: bag.id })}>
                <span className="row-main">
                  <span className="row-name">{bag.name}</span>
                  <span className="row-sub muted small">{sub}</span>
                </span>
                {warnings > 0 && <span className="warn-text small">{plural(warnings, 'cabin warning', 'cabin warnings')}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {bags.every((bag) => bag.isOnMe) && (
        <p className="muted">Only On me so far. Add a bag, such as a Cabin bag or a Suitcase, to sort what goes where.</p>
      )}
      <p className="muted small">On a flying trip, an item marked keep in cabin gets a warning when it sits in a hold bag.</p>

      {editor?.mode === 'add' && (
        <BagSheet
          key="add"
          bag={null}
          itemCount={0}
          onSave={async (input) => {
            const bag = await addBag(db, trip.id, input, liveContext());
            setEditor(null);
            setNotice(`Added “${bag.name}”.`);
          }}
          onClose={() => setEditor(null)}
        />
      )}

      {editing && (
        <BagSheet
          key={editing.id}
          bag={editing}
          itemCount={bagItemCount(editing.id, items)}
          onSave={async (input) => {
            const bag = await saveBag(db, editing.id, input, new Date().toISOString());
            setEditor(null);
            setNotice(`Saved “${bag.name}”.`);
          }}
          onDelete={async () => {
            const { unassigned } = await deleteBag(db, editing.id, new Date().toISOString());
            setEditor(null);
            setNotice(
              unassigned === 0
                ? `Deleted “${editing.name}”.`
                : `Deleted “${editing.name}”. ${plural(unassigned, 'item is', 'items are')} now unassigned.`,
            );
          }}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}

function BagSheet({
  bag,
  itemCount,
  onSave,
  onDelete,
  onClose,
}: {
  /** The bag being edited, or null when adding. */
  bag: Bag | null;
  itemCount: number;
  onSave: (input: BagInput) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(bag?.name ?? '');
  const [kind, setKind] = useState<BagKind>(bag?.kind ?? 'other');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(saveFailureMessage(e));
      setBusy(false);
    }
  }

  function save() {
    const problem = validateBagName(name);
    if (problem) {
      setError(problem);
      return;
    }
    void run(() => onSave({ name, kind }));
  }

  // An empty bag is deleted at once. A bag with items asks first.
  function startDelete() {
    if (itemCount === 0) void run(() => onDelete!());
    else setConfirming(true);
  }

  if (confirming && bag && onDelete) {
    return (
      <Sheet title={`Delete “${bag.name}”?`} onClose={onClose}>
        <p className="muted">
          {plural(itemCount, 'item is', 'items are')} in this bag. {itemCount === 1 ? 'It stays' : 'They stay'} on the trip, moved to Unassigned.
        </p>
        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="button primary danger" onClick={() => void run(onDelete)} disabled={busy}>
          Delete “{bag.name}”
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Keep it
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title={bag ? 'Edit bag' : 'Add bag'} onClose={onClose}>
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
            value={name}
            maxLength={MAX_BAG_NAME_LENGTH}
            autoFocus={!bag}
            autoCapitalize="sentences"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">Kind</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as BagKind)}>
            {BAG_KINDS.map((k) => (
              <option key={k} value={k}>
                {BAG_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">Cabin and hold matter on a flying trip: keep-in-cabin items in a hold bag get a warning.</p>

        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="button primary" disabled={busy}>
          {bag ? 'Save changes' : 'Add bag'}
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {bag && onDelete && !bag.isOnMe && (
          <button type="button" className="button secondary warn-text" onClick={startDelete} disabled={busy}>
            Delete bag
          </button>
        )}
        {bag?.isOnMe && <p className="muted small">On me is built in, so it cannot be deleted.</p>}
      </form>
    </Sheet>
  );
}
