// Database operations for occasions and occasion items. Each is one transaction.
// The decisions are made by the rule functions in src/rules/occasions.ts; this
// file reads the records they need and writes the result.
import type { BaggageControlDB } from '../db/db';
import type { Occasion, Trip, TripItem } from '../db/types';
import { choosableCategories } from '../masterfile/categoryManagement';
import { validateOneOff } from '../rules/addToTrip';
import { isLive, type RuleContext } from '../rules/context';
import {
  deleteOccasionRecords,
  newOccasion,
  occasionItemFromMaster,
  occasionOneOffItem,
  updateOccasion,
  validateOccasionDraft,
  type OccasionDraft,
} from '../rules/occasions';

const occasionTables = (db: BaggageControlDB) => [db.trips, db.occasions, db.tripItems, db.masterItems, db.categories];

async function liveTrip(db: BaggageControlDB, tripId: string): Promise<Trip> {
  const trip = await db.trips.get(tripId);
  if (!trip || !isLive(trip)) throw new Error('This trip no longer exists.');
  return trip;
}

async function liveOccasion(db: BaggageControlDB, occasionId: string): Promise<Occasion> {
  const occasion = await db.occasions.get(occasionId);
  if (!occasion || !isLive(occasion)) throw new Error('This occasion is no longer on the trip.');
  return occasion;
}

export async function addOccasion(db: BaggageControlDB, tripId: string, draft: OccasionDraft, ctx: RuleContext): Promise<Occasion> {
  const problem = validateOccasionDraft(draft);
  if (problem) throw new Error(problem);
  return db.transaction('rw', occasionTables(db), async () => {
    await liveTrip(db, tripId);
    const occasion = newOccasion(tripId, draft, ctx);
    await db.occasions.add(occasion);
    return occasion;
  });
}

export async function saveOccasion(db: BaggageControlDB, occasionId: string, draft: OccasionDraft, now: string): Promise<Occasion> {
  const problem = validateOccasionDraft(draft);
  if (problem) throw new Error(problem);
  return db.transaction('rw', occasionTables(db), async () => {
    const occasion = await liveOccasion(db, occasionId);
    const next = updateOccasion(occasion, draft, now);
    if (next !== occasion) await db.occasions.put(next);
    return next;
  });
}

/** Rule 16: marks the occasion and its items deleted. Returns how many items went with it. */
export async function deleteOccasion(db: BaggageControlDB, occasionId: string, now: string): Promise<{ items: number }> {
  return db.transaction('rw', occasionTables(db), async () => {
    const occasion = await liveOccasion(db, occasionId);
    const tripItems = await db.tripItems.where('tripId').equals(occasion.tripId).toArray();
    const deleted = deleteOccasionRecords(occasion, tripItems, now);
    await db.occasions.put(deleted.occasion);
    await db.tripItems.bulkPut(deleted.items);
    return { items: deleted.items.length };
  });
}

export type OccasionItemInput =
  | { kind: 'master'; masterItemId: string; description: string }
  | { kind: 'one-off'; name: string; categoryId: string; description: string };

/**
 * Rule 7: adds an occasion item. It is always a new line, even if the trip
 * already has a generic line for the same master item. Archived master items
 * cannot be used (rule 13).
 */
export async function addOccasionItem(
  db: BaggageControlDB,
  occasionId: string,
  input: OccasionItemInput,
  ctx: RuleContext,
): Promise<TripItem> {
  return db.transaction('rw', occasionTables(db), async () => {
    const occasion = await liveOccasion(db, occasionId);
    await liveTrip(db, occasion.tripId);
    let item: TripItem;
    if (input.kind === 'master') {
      const master = await db.masterItems.get(input.masterItemId);
      if (!master || !isLive(master) || master.archived) throw new Error('That item is no longer in the masterfile.');
      item = occasionItemFromMaster(master, occasion, input.description, ctx);
    } else {
      // Rule 20: a one-off occasion item can only go in a category that is not archived.
      const categoryIds = choosableCategories(await db.categories.toArray()).map((c) => c.id);
      const problem = validateOneOff(input.name, input.categoryId, categoryIds);
      if (problem) throw new Error(problem);
      item = occasionOneOffItem(occasion, input.name, input.categoryId, input.description, ctx);
    }
    await db.tripItems.add(item);
    return item;
  });
}
