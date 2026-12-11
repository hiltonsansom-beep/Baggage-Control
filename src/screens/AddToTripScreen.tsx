// Add to trip (SPEC.md, Screens and phase 8): a Removed earlier list of every line
// removed from the trip (rule 19), then master items not on the trip grouped by
// category, with search and multi-select, including default-off items. Also a
// one-off line with a name and category. Every line added here is touched from
// the moment it is added (rule 3), and a line removed earlier comes back as the
// same line (rules 5 and 19); both are done by the store, not here.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { ScreenHeader } from '../components/ScreenHeader';
import { Sheet } from '../components/Sheet';
import { db } from '../db/db';
import { choosableCategories } from '../masterfile/categoryManagement';
import { MAX_NAME_LENGTH } from '../masterfile/edit';
import { addableMasterItems, addToTripView, removedLines, validateOneOff, type RemovedEntry } from '../rules/addToTrip';
import { isLive, liveContext } from '../rules/context';
import { saveFailureMessage } from '../storage/errors';
import { describeAddToTripEmpty, describeItemsAdded, describeRemovedEntry } from '../trips/format';
import { addItemsToTrip } from '../trips/itemStore';
import type { TripsRoute } from './tripsRoute';

async function loadAddData(tripId: string) {
  const trip = await db.trips.get(tripId);
  if (!trip || !isLive(trip)) return { trip: null };
  const [categories, masterItems, tripItems, occasions] = await Promise.all([
    db.categories.toArray(),
    db.masterItems.toArray(),
    db.tripItems.where('tripId').equals(tripId).toArray(),
    db.occasions.where('tripId').equals(tripId).toArray(),
  ]);
  return { trip, categories: categories.filter(isLive).sort((a, b) => a.order - b.order), masterItems, tripItems, occasions };
}

// A row is selected by a key that says what it is: a master item (brought back, or made, from the
// masterfile) or a removed line (brought back by its own id). The two kinds of id never clash.
const MASTER = 'master:';
const LINE = 'line:';
const keyOf = (entry: RemovedEntry) => (entry.kind === 'master' ? `${MASTER}${entry.id}` : `${LINE}${entry.id}`);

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
  const { trip, categories, masterItems, tripItems, occasions } = data;
  const backToTrip = (message?: string) => go({ name: 'trip', id: trip.id, tab: 'packing', message });

  const view = addToTripView(categories, masterItems, tripItems, occasions, query);
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'No category';
  // Only what can still be added counts, in case the list changed while items were selected.
  const available = new Set([
    ...addableMasterItems(masterItems, tripItems).map((a) => `${MASTER}${a.master.id}`),
    ...removedLines(tripItems, occasions).map((r) => `${LINE}${r.line.id}`),
  ]);
  const chosen = [...selected].filter((key) => available.has(key));
  const empty = describeAddToTripEmpty(view, query.trim() !== '', masterItems.some((m) => isLive(m) && !m.archived));

  function toggle(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  async function addChosen() {
    setBusy(true);
    try {
      const masterIds = chosen.filter((k) => k.startsWith(MASTER)).map((k) => k.slice(MASTER.length));
      const lineIds = chosen.filter((k) => k.startsWith(LINE)).map((k) => k.slice(LINE.length));
      const counts = await addItemsToTrip(db, trip.id, { masterIds, lineIds }, liveContext());
      backToTrip(describeItemsAdded(counts));
    } catch (e) {
      setNotice({ text: saveFailureMessage(e), problem: true });
      setBusy(false);
    }
  }

  function row(key: string, name: string, extras: { description?: string; detail?: string }) {
    const on = selected.has(key);
    return (
      <li key={key}>
        <button type="button" className="row" role="checkbox" aria-checked={on} onClick={() => toggle(key)}>
          <span className="check" data-on={on} aria-hidden="true">
            {on ? '✓' : ''}
          </span>
          <span className="row-main">
            <span className="row-name">{name}</span>
            {extras.description && <span className="row-desc">{extras.description}</span>}
            {extras.detail && <span className="row-sub muted small">{extras.detail}</span>}
          </span>
        </button>
      </li>
    );
  }

  return (
    <>
      <ScreenHeader>
        <button type="button" className="button secondary back" onClick={() => backToTrip()}>
          Back to trip
        </button>
        <h1>Add to trip</h1>
        <p className="muted">{trip.name}</p>
      </ScreenHeader>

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

      {empty.nothingMatches && (
        <div className="card">
          <p className="muted">{empty.nothingMatches}</p>
        </div>
      )}

      {!empty.nothingMatches && (
        <section className="group">
          <h2 className="group-title">
            <span>Removed earlier</span>
            <span className="count">{view.removed.length}</span>
          </h2>
          {empty.removed ? (
            <div className="card">
              <p className="muted">{empty.removed}</p>
            </div>
          ) : (
            <ul className="card list">
              {view.removed.map((entry) => {
                const text = describeRemovedEntry(entry, categoryName(entry.categoryId));
                return row(keyOf(entry), entry.name, text);
              })}
            </ul>
          )}
        </section>
      )}

      {empty.groups && (
        <div className="card">
          <p className="muted">{empty.groups}</p>
        </div>
      )}

      {view.groups.map(({ category, items }) => (
        <section key={category.id || 'none'} className="group">
          <h2 className="group-title">
            <span>{category.name}</span>
            <span className="count">{items.length}</span>
          </h2>
          <ul className="card list">
            {items.map(({ master }) => row(`${MASTER}${master.id}`, master.name, { detail: master.defaultOn ? '' : 'Off by default' }))}
          </ul>
        </section>
      ))}

      {oneOffOpen && (
        <OneOffSheet
          tripId={trip.id}
          categories={choosableCategories(categories)}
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
      setError(saveFailureMessage(e));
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
