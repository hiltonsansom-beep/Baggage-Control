// Database operations for a trip's lines: ticking, the item sheet, removing,
// Add to trip and saving a one-off to the masterfile. Each is one transaction.
// The decisions are made by the rule functions in src/rules; this file reads
// the records they need and writes the result.
import type { BaggageControlDB } from '../db/db';
import type { MasterItem, TripItem } from '../db/types';
import { choosableCategories } from '../masterfile/categoryManagement';
import { createMasterItem, validateDraft, validateItemName, type ItemDraft } from '../masterfile/edit';
import {
  addMasterItemsToTrip,
  linkToMasterItem,
  oneOffTripItem,
  restoreRemovedLines,
  validateOneOff,
} from '../rules/addToTrip';
import { masterItemToOfferMove } from '../rules/categoryChange';
import { isLive, type RuleContext } from '../rules/context';
import { canRenameLine, MAX_QUANTITY, QUANTITY_MESSAGE, type ItemDetails } from '../rules/itemDetails';
import { removeTripItem } from '../rules/packingBulk';
import { updateTripItem } from '../rules/touched';

async function liveLine(db: BaggageControlDB, itemId: string): Promise<TripItem> {
  const item = await db.tripItems.get(itemId);
  if (!item || !isLive(item)) throw new Error('This line is no longer on the trip.');
  return item;
}

/** Ticks or unticks a line. Ticking marks it touched (rule 3). Unticking never clears touched. */
export async function setItemPacked(db: BaggageControlDB, itemId: string, packed: boolean, now: string): Promise<void> {
  await db.transaction('rw', db.tripItems, async () => {
    const item = await liveLine(db, itemId);
    const next = updateTripItem(item, { packed }, now);
    if (next !== item) await db.tripItems.put(next);
  });
}

/**
 * Saves the item sheet. The line becomes touched only if quantity, bag, category,
 * name, to buy or note really changed (rule 3). An occasion item's description is saved
 * too, but does not count as touching it. A different category (rule 22) changes
 * this line only, and must be one that is not archived (rule 20). A different name
 * (rule 25) is only for a one-off line, and follows the one-off name rules. It is saved in
 * the same transaction as everything else on the sheet.
 */
export async function saveItemDetails(
  db: BaggageControlDB,
  itemId: string,
  details: ItemDetails,
  now: string,
): Promise<TripItem> {
  if (!Number.isInteger(details.quantity) || details.quantity < 1 || details.quantity > MAX_QUANTITY) {
    throw new Error(QUANTITY_MESSAGE);
  }
  return db.transaction('rw', [db.tripItems, db.bags, db.categories], async () => {
    const item = await liveLine(db, itemId);
    // Rule 25: a line linked to a master item is never renamed here, whatever the caller sends.
    const name = details.name?.trim();
    const renamed = name !== undefined && name !== item.name;
    if (renamed) {
      if (!canRenameLine(item)) throw new Error('This line comes from the Masterfile, so its name can only be changed there.');
      const problem = validateItemName(name);
      if (problem) throw new Error(problem);
    }
    const categoryChanged = details.categoryId !== undefined && details.categoryId !== item.categoryId;
    if (categoryChanged) {
      const choosable = choosableCategories(await db.categories.toArray());
      if (!choosable.some((c) => c.id === details.categoryId)) throw new Error('Choose a category.');
    }
    if (details.bagId !== null && details.bagId !== item.bagId) {
      const bag = await db.bags.get(details.bagId);
      if (!bag || !isLive(bag) || bag.tripId !== item.tripId) throw new Error('That bag is no longer on this trip.');
    }
    const next = updateTripItem(
      item,
      {
        quantity: details.quantity,
        bagId: details.bagId,
        toBuy: details.toBuy,
        note: details.note.trim(),
        ...(renamed ? { name } : {}),
        ...(categoryChanged ? { categoryId: details.categoryId } : {}),
        // Only an occasion item has a description. A generic line never gets one.
        ...(item.occasionId !== null && details.description !== undefined ? { occasionDescription: details.description.trim() } : {}),
      },
      now,
    );
    if (next !== item) await db.tripItems.put(next);
    return next;
  });
}

/**
 * Rule 22: the master item to ask about after a line's category changed to
 * `categoryId`, or null when the question is not asked (see masterItemToOfferMove).
 * Read after the change is saved, so it reflects the masterfile as it is now.
 */
export async function masterItemToOffer(db: BaggageControlDB, itemId: string, categoryId: string): Promise<MasterItem | null> {
  const item = await db.tripItems.get(itemId);
  if (!item || !isLive(item) || item.masterItemId === null) return null;
  return masterItemToOfferMove(item, await db.masterItems.get(item.masterItemId), categoryId);
}

/** Rule 5: sets deletedAt and removedByUser. Add to trip can bring the line back. */
export async function removeItemFromTrip(db: BaggageControlDB, itemId: string, now: string): Promise<void> {
  await db.transaction('rw', db.tripItems, async () => {
    const item = await liveLine(db, itemId);
    await db.tripItems.put(removeTripItem(item, now));
  });
}

export interface OneOffInput {
  name: string;
  categoryId: string;
}

export interface AddToTripInput {
  masterIds: readonly string[];
  oneOffs?: readonly OneOffInput[];
  /** Removed one-off lines and occasion items to bring back (rule 19), by line ID. */
  lineIds?: readonly string[];
}

export interface AddedCounts {
  /** New lines made from master items. */
  added: number;
  /** Lines removed earlier that came back, of any kind (rules 5 and 19). */
  revived: number;
  oneOffs: number;
}

/**
 * Add to trip: the chosen master items and any one-off lines, all touched from
 * the moment they are added (rule 3). Lines removed earlier come back as the
 * same line (rules 5 and 19): master items by master item ID, one-off lines and
 * occasion items by line ID. It is one transaction, so a failure writes nothing.
 */
export async function addItemsToTrip(
  db: BaggageControlDB,
  tripId: string,
  input: AddToTripInput,
  ctx: RuleContext,
): Promise<AddedCounts> {
  return db.transaction('rw', [db.trips, db.tripItems, db.masterItems, db.categories, db.occasions], async () => {
    const trip = await db.trips.get(tripId);
    if (!trip || !isLive(trip)) throw new Error('This trip no longer exists.');
    const [masterItems, tripItems, categories, occasions] = await Promise.all([
      db.masterItems.toArray(),
      db.tripItems.where('tripId').equals(tripId).toArray(),
      db.categories.toArray(),
      db.occasions.where('tripId').equals(tripId).toArray(),
    ]);
    // Rule 20: a one-off line can only go in a category that is not archived.
    const categoryIds = choosableCategories(categories).map((c) => c.id);
    const oneOffInputs = input.oneOffs ?? [];
    for (const oneOff of oneOffInputs) {
      const problem = validateOneOff(oneOff.name, oneOff.categoryId, categoryIds);
      if (problem) throw new Error(problem);
    }
    const { added, revived } = addMasterItemsToTrip({ tripId, masterIds: input.masterIds, masterItems, tripItems, ctx });
    const restored = restoreRemovedLines({ tripId, lineIds: input.lineIds ?? [], tripItems, occasions, ctx });
    const oneOffs = oneOffInputs.map((o) => oneOffTripItem(tripId, o.name, o.categoryId, ctx));
    await db.tripItems.bulkAdd([...added, ...oneOffs]);
    await db.tripItems.bulkPut([...revived, ...restored]);
    return { added: added.length, revived: revived.length + restored.length, oneOffs: oneOffs.length };
  });
}

/**
 * Rule 12: saves a one-off line as a new master item with the category, tags
 * and flags the user picked, then links the line to it.
 */
export async function saveOneOffToMasterfile(
  db: BaggageControlDB,
  itemId: string,
  draft: ItemDraft,
  ctx: RuleContext,
): Promise<MasterItem> {
  return db.transaction('rw', [db.tripItems, db.masterItems, db.categories], async () => {
    const item = await liveLine(db, itemId);
    if (item.masterItemId !== null) throw new Error('This line is already linked to the masterfile.');
    // Rule 20: the new master item can only go in a category that is not archived.
    const categories = choosableCategories(await db.categories.toArray());
    const problem = validateDraft(draft, categories.map((c) => c.id));
    if (problem) throw new Error(problem);
    const master = createMasterItem(draft, await db.masterItems.toArray(), ctx);
    await db.masterItems.add(master);
    await db.tripItems.put(linkToMasterItem(item, master, ctx.now));
    return master;
  });
}
