// Database operations for trips. Each is one transaction, so a failure part-way
// leaves nothing half written. The decisions are made by the rule functions in
// src/rules; this file only reads the records they need and writes the result.
import type { BaggageControlDB } from '../db/db';
import type { Bag, Trip, TripItem, TripTask } from '../db/types';
import { autoFillTrip } from '../rules/autofill';
import { starterBags } from '../rules/bags';
import type { RuleContext } from '../rules/context';
import { deleteTripRecords } from '../rules/deleteTrip';
import { duplicateTrip } from '../rules/duplicate';
import { applyTripChange } from '../rules/tripChanges';
import { applyDraft, buildTrip, validateDates, validateTripDraft, type TripDraft } from './draft';
import type { TripChangeCounts } from './format';

const tripTables = (db: BaggageControlDB) => [
  db.trips,
  db.bags,
  db.tripItems,
  db.occasions,
  db.tripTasks,
  db.masterItems,
  db.taskTemplates,
];

export interface CreatedTrip {
  trip: Trip;
  bags: Bag[];
  tripItems: TripItem[];
  tripTasks: TripTask[];
}

/** New trip: the trip, its starter bags, auto-filled items and auto-filled tasks. */
export async function createTrip(db: BaggageControlDB, draft: TripDraft, ctx: RuleContext): Promise<CreatedTrip> {
  const problem = validateTripDraft(draft);
  if (problem) throw new Error(problem);
  return db.transaction('rw', tripTables(db), async () => {
    const [masterItems, templates] = await Promise.all([db.masterItems.toArray(), db.taskTemplates.toArray()]);
    const trip = buildTrip(draft, ctx);
    const bags = starterBags(trip.id, trip.flying, ctx);
    const { tripItems, tripTasks } = autoFillTrip(trip, masterItems, templates, ctx);
    await db.trips.add(trip);
    await db.bags.bulkAdd(bags);
    await db.tripItems.bulkAdd(tripItems);
    await db.tripTasks.bulkAdd(tripTasks);
    return { trip, bags, tripItems, tripTasks };
  });
}

export interface EditedTrip {
  trip: Trip;
  counts: TripChangeCounts;
}

/**
 * Edit trip: saves the form and applies rule 4. Changing the dates does not
 * move occasions. Bags are not changed here: when the flying switch changes,
 * the screen then makes the offer in rule 15 (see offerAfterSave in bagStore.ts).
 */
export async function editTrip(db: BaggageControlDB, tripId: string, draft: TripDraft, ctx: RuleContext): Promise<EditedTrip> {
  const problem = validateTripDraft(draft);
  if (problem) throw new Error(problem);
  return db.transaction('rw', tripTables(db), async () => {
    const before = await db.trips.get(tripId);
    if (!before || before.deletedAt !== null) throw new Error('This trip no longer exists.');
    const [masterItems, taskTemplates, tripItems, tripTasks] = await Promise.all([
      db.masterItems.toArray(),
      db.taskTemplates.toArray(),
      db.tripItems.where('tripId').equals(tripId).toArray(),
      db.tripTasks.where('tripId').equals(tripId).toArray(),
    ]);
    const result = applyTripChange({
      before,
      after: applyDraft(before, draft),
      masterItems,
      taskTemplates,
      tripItems,
      tripTasks,
      ctx,
    });
    await db.trips.put(result.trip);
    await db.tripItems.bulkAdd(result.addedItems);
    await db.tripItems.bulkPut(result.removedItems);
    await db.tripTasks.bulkAdd(result.addedTasks);
    await db.tripTasks.bulkPut(result.removedTasks);
    return {
      trip: result.trip,
      counts: {
        addedItems: result.addedItems.length,
        removedItems: result.removedItems.length,
        addedTasks: result.addedTasks.length,
        removedTasks: result.removedTasks.length,
      },
    };
  });
}

export interface DuplicateOptions {
  name: string;
  startDate: string;
  endDate: string;
}

/** Duplicate: a new trip copied from an existing one (rule 8), saved in one go. */
export async function duplicateTripInDb(
  db: BaggageControlDB,
  tripId: string,
  options: DuplicateOptions,
  ctx: RuleContext,
): Promise<Trip> {
  const name = options.name.trim();
  if (name === '') throw new Error('Give the new trip a name.');
  const dateProblem = validateDates(options.startDate, options.endDate);
  if (dateProblem) throw new Error(dateProblem);
  return db.transaction('rw', tripTables(db), async () => {
    const trip = await db.trips.get(tripId);
    if (!trip || trip.deletedAt !== null) throw new Error('This trip no longer exists.');
    const [bags, tripItems, occasions, tripTasks, masterItems] = await Promise.all([
      db.bags.where('tripId').equals(tripId).toArray(),
      db.tripItems.where('tripId').equals(tripId).toArray(),
      db.occasions.where('tripId').equals(tripId).toArray(),
      db.tripTasks.where('tripId').equals(tripId).toArray(),
      db.masterItems.toArray(),
    ]);
    const copy = duplicateTrip({
      trip,
      bags,
      tripItems,
      occasions,
      tripTasks,
      masterItems,
      newName: name,
      newStartDate: options.startDate,
      newEndDate: options.endDate,
      ctx,
    });
    await db.trips.add(copy.trip);
    await db.bags.bulkAdd(copy.bags);
    await db.tripItems.bulkAdd(copy.tripItems);
    await db.occasions.bulkAdd(copy.occasions);
    await db.tripTasks.bulkAdd(copy.tripTasks);
    return copy.trip;
  });
}

/** Delete trip (rule 14): marks the trip and everything on it deleted. Nothing is erased. */
export async function deleteTripInDb(db: BaggageControlDB, tripId: string, now: string): Promise<void> {
  await db.transaction('rw', tripTables(db), async () => {
    const trip = await db.trips.get(tripId);
    if (!trip || trip.deletedAt !== null) throw new Error('This trip no longer exists.');
    const [bags, tripItems, occasions, tripTasks] = await Promise.all([
      db.bags.where('tripId').equals(tripId).toArray(),
      db.tripItems.where('tripId').equals(tripId).toArray(),
      db.occasions.where('tripId').equals(tripId).toArray(),
      db.tripTasks.where('tripId').equals(tripId).toArray(),
    ]);
    const deleted = deleteTripRecords({ trip, bags, tripItems, occasions, tripTasks }, now);
    await db.trips.put(deleted.trip);
    await db.bags.bulkPut(deleted.bags);
    await db.tripItems.bulkPut(deleted.tripItems);
    await db.occasions.bulkPut(deleted.occasions);
    await db.tripTasks.bulkPut(deleted.tripTasks);
  });
}

