// One trip: header with the packed count and Edit, Duplicate and Delete, then
// four tabs. In phase 3 the tabs are read-only so trips can be compared;
// ticking, bag editing and occasions arrive in phases 4 and 5.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Sheet } from '../components/Sheet';
import { db } from '../db/db';
import type { Bag, BagKind, Trip } from '../db/types';
import { isLive, liveContext } from '../rules/context';
import { addDays, nights, todayLocal } from '../rules/dates';
import { packedCount } from '../rules/progress';
import { groupTripItems } from '../rules/tripItemGroups';
import { endKeepingLength, validateDates } from '../trips/draft';
import { formatDateRange, nightsLabel } from '../trips/format';
import { deleteTripInDb, duplicateTripInDb } from '../trips/store';
import type { TripsRoute, TripTab } from './tripsRoute';

async function loadTripView(tripId: string) {
  const trip = await db.trips.get(tripId);
  if (!trip || trip.deletedAt !== null) return { trip: null };
  const [bags, items, tasks, categories, masterItems] = await Promise.all([
    db.bags.where('tripId').equals(tripId).toArray(),
    db.tripItems.where('tripId').equals(tripId).toArray(),
    db.tripTasks.where('tripId').equals(tripId).toArray(),
    db.categories.toArray(),
    db.masterItems.toArray(),
  ]);
  return {
    trip,
    bags: bags.filter(isLive).sort((a, b) => a.order - b.order),
    items: items.filter(isLive),
    tasks: tasks.filter(isLive).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    categories,
    masterItems,
  };
}

const TABS: { id: TripTab; label: string }[] = [
  { id: 'packing', label: 'Packing' },
  { id: 'bags', label: 'Bags' },
  { id: 'occasions', label: 'Occasions' },
  { id: 'tasks', label: 'Tasks' },
];

const KIND_LABEL: Record<BagKind, string> = { cabin: 'Cabin', hold: 'Hold', other: 'Other' };

export function TripScreen({ tripId, tab, message, go }: { tripId: string; tab: TripTab; message?: string; go: (route: TripsRoute) => void }) {
  const data = useLiveQuery(() => loadTripView(tripId), [tripId]);
  const [sheet, setSheet] = useState<'duplicate' | 'delete' | null>(null);
  const missing = data !== undefined && data.trip === null;

  useEffect(() => {
    if (missing) go({ name: 'list' });
  }, [missing, go]);

  if (!data || !data.trip) return null;
  const { trip, bags, items, tasks, categories, masterItems } = data;
  const count = packedCount(items);
  const percent = count.total === 0 ? 0 : Math.round((count.packed / count.total) * 100);
  const groups = groupTripItems(categories, items, masterItems);

  return (
    <>
      <header className="screen-header">
        <button type="button" className="button secondary back" onClick={() => go({ name: 'list' })}>
          Back to trips
        </button>
        <h1>{trip.name}</h1>
        {trip.destination && <p className="muted">{trip.destination}</p>}
        <p className="muted small">
          {formatDateRange(trip)} · {nightsLabel(trip)}
        </p>
      </header>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <div className="card stack">
        <div className="card-row">
          <span className="strong">
            {count.packed} of {count.total} packed
          </span>
          <span className="muted small">{percent}%</span>
        </div>
        <div className="progress" role="img" aria-label={`${count.packed} of ${count.total} packed`}>
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <div className="button-row">
          <button type="button" className="button secondary" onClick={() => go({ name: 'edit', id: trip.id })}>
            Edit
          </button>
          <button type="button" className="button secondary" onClick={() => setSheet('duplicate')}>
            Duplicate
          </button>
          <button type="button" className="button secondary warn-text" onClick={() => setSheet('delete')}>
            Delete
          </button>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="Trip sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            className="segment"
            onClick={() => go({ name: 'trip', id: trip.id, tab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'packing' &&
        (groups.length === 0 ? (
          <div className="card">
            <p className="muted">Nothing on this trip yet. Nothing to forget, either.</p>
          </div>
        ) : (
          groups.map(({ category, items: lines }) => (
            <section key={category.id || 'none'} className="group">
              <h2 className="group-title">
                {category.name} <span className="count">{lines.length}</span>
              </h2>
              <ul className="card list">
                {lines.map((line) => (
                  <li key={line.id}>
                    <div className="row">
                      <span className="row-main">
                        <span className="row-name">{line.name}</span>
                      </span>
                      <span className="count">× {line.quantity}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ))}

      {tab === 'bags' && <BagList bags={bags} />}

      {tab === 'occasions' && (
        <div className="card">
          <p className="muted">Occasions arrive in a later phase. Weddings, dinners and anything with a dress code will live here.</p>
        </div>
      )}

      {tab === 'tasks' &&
        (tasks.length === 0 ? (
          <div className="card">
            <p className="muted">No tasks on this trip.</p>
          </div>
        ) : (
          <ul className="card list">
            {tasks.map((task) => (
              <li key={task.id}>
                <div className="row">
                  <span className="row-main">
                    <span className="row-name">{task.name}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ))}

      {sheet === 'duplicate' && (
        <DuplicateSheet
          trip={trip}
          onClose={() => setSheet(null)}
          onDone={(copy) => go({ name: 'trip', id: copy.id, tab: 'packing', message: `Duplicated from “${trip.name}”. Ticks and to-buy flags are cleared.` })}
        />
      )}
      {sheet === 'delete' && (
        <DeleteSheet
          trip={trip}
          onClose={() => setSheet(null)}
          onDone={() => go({ name: 'list' })}
        />
      )}
    </>
  );
}

function BagList({ bags }: { bags: Bag[] }) {
  return (
    <>
      <ul className="card list">
        {bags.map((bag) => (
          <li key={bag.id}>
            <div className="row">
              <span className="row-main">
                <span className="row-name">{bag.name}</span>
                <span className="row-sub muted small">{bag.isOnMe ? 'Built in' : ''}</span>
              </span>
              <span className="count">{KIND_LABEL[bag.kind]}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">Adding, renaming and changing bags comes in a later phase.</p>
    </>
  );
}

function DuplicateSheet({ trip, onDone, onClose }: { trip: Trip; onDone: (copy: Trip) => void; onClose: () => void }) {
  const length = nights(trip);
  const today = todayLocal();
  const [name, setName] = useState(`${trip.name} (copy)`);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDays(today, length));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const problem = name.trim() === '' ? 'Give the new trip a name.' : validateDates(startDate, endDate);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      onDone(await duplicateTripInDb(db, trip.id, { name, startDate, endDate }, liveContext()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Duplicate trip" onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="muted small">
          Copies the settings, bags, items, quantities, notes, occasions and tasks. Ticks and to-buy flags start clear. Occasion dates move with the start date.
        </p>
        <label className="field">
          <span className="field-label">Name</span>
          <input className="input" type="text" value={name} autoFocus onChange={(e) => { setName(e.target.value); setError(null); }} />
        </label>
        <div className="filter-row">
          <label className="field">
            <span className="field-label">Start date</span>
            <input
              className="input"
              type="date"
              value={startDate}
              onChange={(e) => {
                setEndDate(endKeepingLength(startDate, endDate, e.target.value));
                setStartDate(e.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">End date</span>
            <input className="input" type="date" value={endDate} min={startDate || undefined} onChange={(e) => { setEndDate(e.target.value); setError(null); }} />
          </label>
        </div>
        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button primary" disabled={busy}>
          Duplicate trip
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </form>
    </Sheet>
  );
}

function DeleteSheet({ trip, onDone, onClose }: { trip: Trip; onDone: () => void; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await deleteTripInDb(db, trip.id, new Date().toISOString());
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title={`Delete “${trip.name}”?`} onClose={onClose}>
      <p className="muted">
        This removes the trip, with its bags, items, occasions and tasks, from the app. Your masterfile is not affected.
      </p>
      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="button primary danger" onClick={() => void confirm()} disabled={busy}>
        Delete “{trip.name}”
      </button>
      <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
        Keep it
      </button>
    </Sheet>
  );
}
