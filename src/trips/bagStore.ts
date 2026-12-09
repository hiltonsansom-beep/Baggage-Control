// Database operations for a trip's bags, and for the flying offer (rule 15).
// Each is one transaction. The decisions are made by the rule functions in
// src/rules; this file reads the records they need and writes the result.
import type { BaggageControlDB } from '../db/db';
import type { Bag, BagKind, Trip } from '../db/types';
import { deleteBagRecords, newBag, updateBag, validateBagName } from '../rules/bagEdit';
import { isLive, type RuleContext } from '../rules/context';
import { flightBagRecords, flyingOffer, type FlyingOffer } from '../rules/flyingBags';

const bagTables = (db: BaggageControlDB) => [db.trips, db.bags, db.tripItems];

async function liveTrip(db: BaggageControlDB, tripId: string): Promise<Trip> {
  const trip = await db.trips.get(tripId);
  if (!trip || !isLive(trip)) throw new Error('This trip no longer exists.');
  return trip;
}

async function liveBag(db: BaggageControlDB, bagId: string): Promise<Bag> {
  const bag = await db.bags.get(bagId);
  if (!bag || !isLive(bag)) throw new Error('This bag is no longer on the trip.');
  return bag;
}

export interface BagInput {
  name: string;
  kind: BagKind;
}

export async function addBag(db: BaggageControlDB, tripId: string, input: BagInput, ctx: RuleContext): Promise<Bag> {
  const problem = validateBagName(input.name);
  if (problem) throw new Error(problem);
  return db.transaction('rw', bagTables(db), async () => {
    await liveTrip(db, tripId);
    const existing = await db.bags.where('tripId').equals(tripId).toArray();
    const bag = newBag(tripId, input.name, input.kind, existing, ctx);
    await db.bags.add(bag);
    return bag;
  });
}

/** Renames a bag and changes its kind. On me may be changed too. */
export async function saveBag(db: BaggageControlDB, bagId: string, input: BagInput, now: string): Promise<Bag> {
  const problem = validateBagName(input.name);
  if (problem) throw new Error(problem);
  return db.transaction('rw', db.bags, async () => {
    const bag = await liveBag(db, bagId);
    const next = updateBag(bag, input, now);
    if (next !== bag) await db.bags.put(next);
    return next;
  });
}

/** Deletes a bag and leaves its items unassigned. On me cannot be deleted. Returns how many live lines were unassigned. */
export async function deleteBag(db: BaggageControlDB, bagId: string, now: string): Promise<{ unassigned: number }> {
  return db.transaction('rw', bagTables(db), async () => {
    const bag = await liveBag(db, bagId);
    const items = await db.tripItems.where('tripId').equals(bag.tripId).toArray();
    const deleted = deleteBagRecords(bag, items, now);
    await db.bags.put(deleted.bag);
    await db.tripItems.bulkPut(deleted.items);
    return { unassigned: deleted.items.filter(isLive).length };
  });
}

/**
 * The offer to make after Edit trip has saved (rule 15), or null for none. Read
 * from the database as it is now, so it reflects items the save added or removed.
 */
export async function offerAfterSave(
  db: BaggageControlDB,
  tripId: string,
  flyingBefore: boolean,
  flyingAfter: boolean,
): Promise<FlyingOffer | null> {
  if (flyingBefore === flyingAfter) return null;
  const [bags, items] = await Promise.all([
    db.bags.where('tripId').equals(tripId).toArray(),
    db.tripItems.where('tripId').equals(tripId).toArray(),
  ]);
  return flyingOffer(flyingBefore, flyingAfter, bags, items);
}

/**
 * Accepts the "add" side of the flying offer: adds whichever of Cabin bag and
 * Suitcase the trip does not have. The offer is worked out again here, so a
 * stale offer can never add something twice. Does nothing unless the trip is flying.
 */
export async function addFlyingBags(db: BaggageControlDB, tripId: string, ctx: RuleContext): Promise<Bag[]> {
  return db.transaction('rw', bagTables(db), async () => {
    const trip = await liveTrip(db, tripId);
    if (!trip.flying) return [];
    const [bags, items] = await Promise.all([
      db.bags.where('tripId').equals(tripId).toArray(),
      db.tripItems.where('tripId').equals(tripId).toArray(),
    ]);
    const offer = flyingOffer(false, true, bags, items);
    if (!offer || offer.direction !== 'add') return [];
    const made = flightBagRecords(tripId, offer.bags, bags.filter(isLive), ctx);
    await db.bags.bulkAdd(made);
    return made;
  });
}

/**
 * Accepts the "remove" side of the flying offer: deletes the trip's cabin and
 * hold bags that have no items. Bags with items are never removed. Does nothing
 * while the trip is flying.
 */
export async function removeFlyingBags(db: BaggageControlDB, tripId: string, now: string): Promise<Bag[]> {
  return db.transaction('rw', bagTables(db), async () => {
    const trip = await liveTrip(db, tripId);
    if (trip.flying) return [];
    const [bags, items] = await Promise.all([
      db.bags.where('tripId').equals(tripId).toArray(),
      db.tripItems.where('tripId').equals(tripId).toArray(),
    ]);
    const offer = flyingOffer(true, false, bags, items);
    if (!offer || offer.direction !== 'remove') return [];
    const removed: Bag[] = [];
    for (const bag of offer.bags) {
      const deleted = deleteBagRecords(bag, items, now);
      await db.bags.put(deleted.bag);
      // Only lines that were already deleted can still point at an empty bag; they stop doing so.
      await db.tripItems.bulkPut(deleted.items);
      removed.push(deleted.bag);
    }
    return removed;
  });
}
