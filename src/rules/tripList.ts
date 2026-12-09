// The Trips screen lists (SPEC.md, Screens): upcoming trips by start date,
// past trips below, newest first. Whether a trip is upcoming is worked out
// from its end date and never stored.
import type { Trip } from '../db/types';
import { isLive } from './context';
import { isUpcoming } from './dates';

const byName = (a: Trip, b: Trip) => a.name.localeCompare(b.name);

/** Soonest first. Ties: earlier end date, then name. */
export function compareUpcoming(a: Trip, b: Trip): number {
  return a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate) || byName(a, b);
}

/** Newest first, by start date. Ties: later end date, then name. */
export function comparePast(a: Trip, b: Trip): number {
  return b.startDate.localeCompare(a.startDate) || b.endDate.localeCompare(a.endDate) || byName(a, b);
}

/** Deleted trips are ignored. `today` is a YYYY-MM-DD date. */
export function splitTrips(trips: readonly Trip[], today: string): { upcoming: Trip[]; past: Trip[] } {
  const live = trips.filter(isLive);
  return {
    upcoming: live.filter((t) => isUpcoming(t, today)).sort(compareUpcoming),
    past: live.filter((t) => !isUpcoming(t, today)).sort(comparePast),
  };
}
