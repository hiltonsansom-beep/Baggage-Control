// Add to trip (SPEC.md, Screens) with rules 3, 5 and 12: master items not on
// the trip, one-off lines, and saving a one-off to the masterfile.
import type { Category, MasterItem, TripItem } from '../db/types';
import { emptyDraft, validateDraft } from '../masterfile/edit';
import { groupByCategory } from '../masterfile/filter';
import { matchesSearch } from '../masterfile/search';
import { tripItemFromMaster } from './autofill';
import { isLive, type RuleContext } from './context';

export interface AddableItem {
  master: MasterItem;
  /** The trip had a line for this item that was removed, by the user or by a tag or switch turned off. */
  removedEarlier: boolean;
}

export interface AddableGroup {
  category: Pick<Category, 'id' | 'name'>;
  items: AddableItem[];
}

/** A generic line is linked to a master item and is not an occasion item (as in tripChanges.ts). */
const isGeneric = (item: TripItem) => item.occasionId === null && item.masterItemId !== null;

/**
 * Master items that can be added: live and not archived (rule 13), with no live
 * generic line on the trip. Default-off items and items removed earlier are
 * included. `tripItems` are this trip's lines, deleted ones included.
 */
export function addableMasterItems(masterItems: readonly MasterItem[], tripItems: readonly TripItem[]): AddableItem[] {
  const lines = tripItems.filter(isGeneric);
  const onTrip = new Set(lines.filter(isLive).map((i) => i.masterItemId));
  const removed = new Set(lines.filter((i) => !isLive(i)).map((i) => i.masterItemId));
  return masterItems
    .filter((m) => isLive(m) && !m.archived && !onTrip.has(m.id))
    .map((master) => ({ master, removedEarlier: removed.has(master.id) }));
}

/** The Add to trip list: addable items matching the search, grouped by category in category order. */
export function addToTripGroups(
  categories: readonly Category[],
  masterItems: readonly MasterItem[],
  tripItems: readonly TripItem[],
  query: string,
): AddableGroup[] {
  const addable = addableMasterItems(masterItems, tripItems).filter((a) => matchesSearch(a.master.name, query));
  const removed = new Set(addable.filter((a) => a.removedEarlier).map((a) => a.master.id));
  return groupByCategory(
    categories,
    addable.map((a) => a.master),
  ).map((g) => ({
    category: g.category,
    items: g.items.map((master) => ({ master, removedEarlier: removed.has(master.id) })),
  }));
}

export interface AddMasterItemsInput {
  tripId: string;
  masterIds: readonly string[];
  masterItems: readonly MasterItem[];
  /** All of this trip's lines, deleted ones included. */
  tripItems: readonly TripItem[];
  ctx: RuleContext;
}

/**
 * Lines to write for the chosen master items. An item removed earlier comes
 * back as the same line: deletedAt, removedByUser and the packed tick are
 * cleared (rule 5), so it needs packing again. Its quantity, note, bag and
 * to-buy flag are kept. Anything else gets a new line from the master item
 * (rule 2). Either way the line is touched from the moment it is added
 * (rule 3). Items that cannot be added, such as archived ones or ones already
 * on the trip, are skipped.
 */
export function addMasterItemsToTrip(input: AddMasterItemsInput): { added: TripItem[]; revived: TripItem[] } {
  const { tripId, masterIds, masterItems, ctx } = input;
  const tripItems = input.tripItems.filter((i) => i.tripId === tripId);
  const addable = new Map(addableMasterItems(masterItems, tripItems).map((a) => [a.master.id, a.master]));
  const added: TripItem[] = [];
  const revived: TripItem[] = [];
  for (const id of new Set(masterIds)) {
    const master = addable.get(id);
    if (!master) continue;
    // If several earlier lines exist for the item, the most recently changed one comes back.
    const earlier = tripItems
      .filter((i) => isGeneric(i) && !isLive(i) && i.masterItemId === id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (earlier) {
      revived.push({ ...earlier, deletedAt: null, removedByUser: false, packed: false, touched: true, updatedAt: ctx.now });
    } else {
      added.push({ ...tripItemFromMaster(master, tripId, ctx), touched: true });
    }
  }
  return { added, revived };
}

/** Returns a message for the user, or null when the one-off can be added. */
export function validateOneOff(name: string, categoryId: string, categoryIds: readonly string[]): string | null {
  return validateDraft({ ...emptyDraft(categoryId), name }, categoryIds);
}

/** A one-off line: a name and a category, quantity 1, no flags, touched from the start (rule 3). */
export function oneOffTripItem(tripId: string, name: string, categoryId: string, ctx: RuleContext): TripItem {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    masterItemId: null,
    name: name.trim(),
    categoryId,
    quantity: 1,
    bagId: null,
    packed: false,
    toBuy: false,
    note: '',
    packLast: false,
    keepInCabin: false,
    occasionId: null,
    occasionDescription: '',
    touched: true,
    removedByUser: false,
  };
}

/**
 * Rule 12: once a one-off has been saved as a master item, the trip line is
 * linked to it. It also takes the master item's name, category, pack last and
 * keep in cabin, as a new line would (rule 2), so what the user chose in the
 * editor shows on the trip.
 */
export function linkToMasterItem(item: TripItem, master: MasterItem, now: string): TripItem {
  return {
    ...item,
    masterItemId: master.id,
    name: master.name,
    categoryId: master.categoryId,
    packLast: master.packLast,
    keepInCabin: master.keepInCabin,
    updatedAt: now,
  };
}
