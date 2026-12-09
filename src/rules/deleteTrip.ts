// Rule 14 (SPEC.md): delete a trip. Sets deletedAt on the trip and on all its
// bags, trip items, occasions and trip tasks. Nothing is erased.
import type { Bag, Occasion, Trip, TripItem, TripTask } from '../db/types';
import { isLive } from './context';

export interface TripRecords {
  trip: Trip;
  bags: readonly Bag[];
  tripItems: readonly TripItem[];
  occasions: readonly Occasion[];
  tripTasks: readonly TripTask[];
}

export interface DeletedTripRecords {
  trip: Trip;
  bags: Bag[];
  tripItems: TripItem[];
  occasions: Occasion[];
  tripTasks: TripTask[];
}

/**
 * Returns the records to write. Records that were already deleted, such as
 * items the user removed earlier, keep their original deletedAt, so they are
 * not returned and nothing about them changes.
 */
export function deleteTripRecords(input: TripRecords, now: string): DeletedTripRecords {
  const mark = <T extends { tripId: string; deletedAt: string | null; updatedAt: string }>(records: readonly T[]): T[] =>
    records
      .filter((r) => r.tripId === input.trip.id && isLive(r))
      .map((r) => ({ ...r, deletedAt: now, updatedAt: now }));
  return {
    trip: isLive(input.trip) ? { ...input.trip, deletedAt: now, updatedAt: now } : input.trip,
    bags: mark(input.bags),
    tripItems: mark(input.tripItems),
    occasions: mark(input.occasions),
    tripTasks: mark(input.tripTasks),
  };
}
