// Database operations for the bulk actions on the Packing tab (SPEC.md, "Bulk
// actions on the Packing tab in phase 7b"). Each is one transaction. The
// decisions are made by the rule functions in src/rules/packingBulk.ts; this
// file reads the trip's lines, writes the result and hands back the lines as they
// were, so Undo can put them back exactly.
import type { BaggageControlDB } from '../db/db';
import type { TripItem } from '../db/types';
import { isLive } from '../rules/context';
import { moveLinesToBag, removeCategoryLines, removeLines } from '../rules/packingBulk';

export interface BulkOutcome {
  /** How many lines the action changed. */
  changed: number;
  /** Those lines exactly as they were before the action, ready for undoBulk. */
  before: TripItem[];
}

/** All of the trip's lines, deleted ones included. Read inside the caller's transaction. */
const tripLines = (db: BaggageControlDB, tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();

/** Writes the changed lines and returns the stored versions they replace. */
async function writeChanged(db: BaggageControlDB, lines: readonly TripItem[], changed: TripItem[]): Promise<BulkOutcome> {
  const stored = new Map(lines.map((line) => [line.id, line]));
  await db.tripItems.bulkPut(changed);
  return { changed: changed.length, before: changed.map((line) => stored.get(line.id)!) };
}

/** Select mode, Remove: each line is removed as rule 5 says. Lines not live on this trip are ignored. */
export async function removeLinesInDb(
  db: BaggageControlDB,
  tripId: string,
  ids: ReadonlySet<string>,
  now: string,
): Promise<BulkOutcome> {
  return db.transaction('rw', db.tripItems, async () => {
    const lines = await tripLines(db, tripId);
    return writeChanged(db, lines, removeLines(lines, ids, now));
  });
}

/**
 * Select mode, Move to bag: each line moves to the bag and becomes touched
 * (rule 3). Lines already in it are left alone. Lines not live on this trip are ignored.
 */
export async function moveLinesToBagInDb(
  db: BaggageControlDB,
  tripId: string,
  ids: ReadonlySet<string>,
  bagId: string,
  now: string,
): Promise<BulkOutcome> {
  return db.transaction('rw', [db.tripItems, db.bags], async () => {
    const bag = await db.bags.get(bagId);
    if (!bag || !isLive(bag) || bag.tripId !== tripId) throw new Error('That bag is no longer on this trip.');
    const lines = await tripLines(db, tripId);
    return writeChanged(db, lines, moveLinesToBag(lines, ids, bagId, now));
  });
}

/**
 * Removes a whole category group: every live generic line in the category on the
 * trip, ticked or not (rule 5). Occasion items are left in place and counted.
 */
export async function removeCategoryInDb(
  db: BaggageControlDB,
  tripId: string,
  categoryId: string,
  now: string,
): Promise<BulkOutcome & { leftInPlace: number }> {
  return db.transaction('rw', db.tripItems, async () => {
    const lines = await tripLines(db, tripId);
    const { removed, leftInPlace } = removeCategoryLines(lines, categoryId, now);
    return { ...(await writeChanged(db, lines, removed)), leftInPlace };
  });
}

/**
 * Undo: puts each line back exactly as it was, every field included. A change
 * made to the same lines since the action is overwritten.
 */
export async function undoBulk(db: BaggageControlDB, before: readonly TripItem[]): Promise<void> {
  await db.transaction('rw', db.tripItems, async () => {
    await db.tripItems.bulkPut([...before]);
  });
}
