// Add to trip (SPEC.md, Screens): master items not on the trip, grouped by
// category, with search and multi-select, including default-off items and
// items removed earlier. Also a one-off line with a name and category. Every
// line added here is touched from the moment it is added (rule 3), and an item
// removed earlier comes back as the same line (rule 5); both are done by the
// store, not here.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Sheet } from '../components/Sheet';
import { db } from '../db/db';
import { MAX_NAME_LENGTH } from '../masterfile/edit';
import { addableMasterItems, addToTripGroups, validateOneOff } from '../rules/addToTrip';
import { isLive, liveContext } from '../rules/context';
import { plural } from '../trips/format';
import { addItemsToTrip } from '../trips/itemStore';
import type { TripsRoute } from './tripsRoute';

async function loadAddData(tripId: string) {
  const trip = await db.trips.get(tripId);
  if (!trip || !isLive(trip)) return { trip: null };
  const [categories, masterItems, tripItems] = await Promise.all([
    db.categories.toArray(),
    db.masterItems.toArray(),
    db.tripItems.where('tripId').equals(tripId).toArray(),
  ]);
  return { trip, categories: categories.filter(isLive).sort((a, b) => a.order - b.order), masterItems, tripItems };
}

export function AddToTripScreen({ tripId, go }: { tripId: string; go: (route: TripsRoute) => void }) {
  const data = useLiveQuery(() => loadAddData(tripId), [tripId]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [oneOffOpen, setOneOffOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; problem: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const missing = data !== undefined && data.trip === null;
  useEffect(() => {
    if (missing) go({ name: 'list' });
  }, [missing, go]);

  if (!data || !data.trip) return null;
  const { trip, categories, masterItems, tripItems } = data;
  const backToTrip = (message?: string) => go({ name: 'trip', id: trip.id, tab: 'packing', message });

  const groups = addToTripGroups(categories, masterItems, tripItems, query);
  // Only what can still be added counts, in case the list changed while items were selected.
  const addableIds = new Set(addableMasterItems(masterItems, tripItems).map((a) => a.master.id));
  const chosen = [...selected].filter((id) => addableIds.has(id));

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function addChosen() {
    setBusy(true);
    try {
      const counts = await addItemsToTrip(db, trip.id, { masterIds: chosen }, liveContext());
      backToTrip(`Added ${plural(counts.added + counts.revived, 'item', 'items')} to the trip.`);
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), problem: true });
      setBusy(false);
    }
  }

  const subline = (removedEarlier: boolean, defaultOn: boolean) =>
    [removedEarlier ? 'Removed earlier' : '', defaultOn ? '' : 'Off by default'].filter(Boolean).join(' · ');

  return (
    <>
      <header className="screen-header">
        <button type="button" className="button secondary back" onClick={() => backToTrip()}>
          Back to trip
        </button>
        <h1>Add to trip</h1>
        <p className="muted">{trip.name}</p>
      </header>

      {notice && (
        <p className={notice.problem ? 'notice warn' : 'notice'} role={notice.problem ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <div className="card stack">
        <input
          className="input"
          type="search"
          aria-label="Search items"
          placeholder="Search items"
          value={query}
          autoCapitalize="none"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="button secondary" onClick={() => setOneOffOpen(true)}>
          Add a one-off item
        </button>
      </div>

      <div className="selectbar card stack" role="toolbar" aria-label="Add selected items">
        <div className="selectbar-top">
          <span className="strong">{chosen.length} selected</span>
          <button type="button" className="button primary" disabled={chosen.length === 0 || busy} onClick={() => void addChosen()}>
            Add to trip
          </button>
        </div>
      </div>

      {groups.length === 0 && (
        <div className="card">
          <p className="muted">
            {query.trim() !== ''
              ? 'Nothing matches that search. A one-off item might be the answer.'
              : 'Everything in your masterfile is already on this trip. Impressive.'}
          </p>
        </div>
      )}

      {groups.map(({ category, items }) => (
        <section key={category.id || 'none'} className="group">
          <h2 className="group-title">
            <span>{category.name}</span>
            <span className="count">{items.length}</span>
          </h2>
          <ul className="card list">
            {items.map(({ master, removedEarlier }) => {
              const on = selected.has(master.id);
              const sub = subline(removedEarlier, master.defaultOn);
              return (
                <li key={master.id}>
                  <button type="button" className="row" role="checkbox" aria-checked={on} onClick={() => toggle(master.id)}>
                    <span className="check" data-on={on} aria-hidden="true">
                      {on ? '✓' : ''}
                    </span>
                    <span className="row-main">
                      <span className="row-name">{master.name}</span>
                      {sub && <span className="row-sub muted small">{sub}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {oneOffOpen && (
        <OneOffSheet
          tripId={trip.id}
          categories={categories}
          onAdded={(name) => {
            setOneOffOpen(false);
            setNotice({ text: `Added “${name}” to the trip as a one-off.`, problem: false });
          }}
          onClose={() => setOneOffOpen(false)}
        />
      )}
    </>
  );
}

function OneOffSheet({
  tripId,
  categories,
  onAdded,
  onClose,
}: {
  tripId: string;
  categories: { id: string; name: string }[];
  onAdded: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const problem = validateOneOff(name, categoryId, categories.map((c) => c.id));
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await addItemsToTrip(db, tripId, { masterIds: [], oneOffs: [{ name, categoryId }] }, liveContext());
      onAdded(name.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Add a one-off item" onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="muted small">
          For something this trip needs that is not in your masterfile. You can save it to the masterfile later, from the line itself.
        </p>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            type="text"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            autoCapitalize="sentences"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">Category</span>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button primary" disabled={busy}>
          Add to trip
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </form>
    </Sheet>
  );
}
