// The Trips tab (SPEC.md, Screens): upcoming trips with packed-of-total, past
// trips below with no count, and a New trip button. Also routes to a single
// trip and to the New and Edit forms.
import { useLiveQuery } from 'dexie-react-hooks';
import { ScreenHeader } from '../components/ScreenHeader';
import { db } from '../db/db';
import type { Trip, TripItem } from '../db/types';
import { isLive } from '../rules/context';
import { todayLocal } from '../rules/dates';
import { packedCount } from '../rules/progress';
import { splitTrips } from '../rules/tripList';
import { formatDateRange, nightsLabel } from '../trips/format';
import { AddOccasionItemScreen } from './AddOccasionItemScreen';
import { AddToTripScreen } from './AddToTripScreen';
import { EditTripScreen, NewTripScreen } from './TripFormScreen';
import { TripScreen } from './TripScreen';
import type { TripsRoute } from './tripsRoute';

async function loadList() {
  const [trips, items] = await Promise.all([db.trips.toArray(), db.tripItems.toArray()]);
  const byTrip = new Map<string, TripItem[]>();
  for (const item of items.filter(isLive)) {
    const list = byTrip.get(item.tripId) ?? [];
    list.push(item);
    byTrip.set(item.tripId, list);
  }
  return { trips, byTrip };
}

export function TripsScreen({ route, go }: { route: TripsRoute; go: (route: TripsRoute) => void }) {
  if (route.name === 'new') return <NewTripScreen go={go} />;
  if (route.name === 'edit') return <EditTripScreen tripId={route.id} go={go} />;
  if (route.name === 'add') return <AddToTripScreen tripId={route.id} go={go} />;
  if (route.name === 'occasion-item') return <AddOccasionItemScreen tripId={route.id} occasionId={route.occasionId} go={go} />;
  // Keyed by trip, so opening another trip (after Duplicate) starts with no sheet open.
  if (route.name === 'trip') return <TripScreen key={route.id} tripId={route.id} tab={route.tab} message={route.message} go={go} />;
  return <TripList go={go} />;
}

function TripList({ go }: { go: (route: TripsRoute) => void }) {
  const data = useLiveQuery(loadList, []);
  if (!data) return null;
  const { upcoming, past } = splitTrips(data.trips, todayLocal());

  const open = (trip: Trip) => go({ name: 'trip', id: trip.id, tab: 'packing' });
  const details = (trip: Trip) =>
    [trip.destination, formatDateRange(trip), nightsLabel(trip)].filter((part) => part !== '').join(' · ');

  return (
    <>
      <ScreenHeader>
        <h1>Baggage Control</h1>
        <p className="muted">Trips</p>
      </ScreenHeader>

      <button type="button" className="button primary" onClick={() => go({ name: 'new' })}>
        New trip
      </button>

      {upcoming.length === 0 && past.length === 0 && (
        <div className="card">
          <p className="muted">No trips yet. Add one and the suitcase can start filling itself.</p>
        </div>
      )}

      {(upcoming.length > 0 || past.length > 0) && (
        <section className="group">
          <h2 className="group-title">
            Upcoming <span className="count">{upcoming.length}</span>
          </h2>
          {upcoming.length === 0 ? (
            <p className="muted small">No upcoming trips.</p>
          ) : (
            <ul className="trip-list">
              {upcoming.map((trip) => {
                const count = packedCount(data.byTrip.get(trip.id) ?? []);
                const percent = count.total === 0 ? 0 : Math.round((count.packed / count.total) * 100);
                return (
                  <li key={trip.id}>
                    <button type="button" className="card trip-card" onClick={() => open(trip)}>
                      <span className="strong">{trip.name}</span>
                      <span className="muted small">{details(trip)}</span>
                      <span className="small">
                        {count.packed} of {count.total} packed
                      </span>
                      <span className="progress" aria-hidden="true">
                        <span className="progress-fill" style={{ width: `${percent}%` }} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {past.length > 0 && (
        <section className="group">
          <h2 className="group-title">
            Past trips <span className="count">{past.length}</span>
          </h2>
          <ul className="trip-list">
            {past.map((trip) => (
              <li key={trip.id}>
                <button type="button" className="card trip-card" onClick={() => open(trip)}>
                  <span className="strong">{trip.name}</span>
                  <span className="muted small">{details(trip)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
