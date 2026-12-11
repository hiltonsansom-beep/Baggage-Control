// Add to trip (SPEC.md, Screens) with rules 3, 5, 12 and 19: master items not on
// the trip, one-off lines, restoring removed lines, and saving a one-off to the
// masterfile.
import type { Category, MasterItem, Occasion, TripItem } from '../db/types';
import { emptyDraft, validateDraft, type ItemDraft } from '../masterfile/edit';
import { groupByCategory } from '../masterfile/filter';
import { compareNames } from '../masterfile/itemOrder';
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

/**
 * A generic line is linked to a master item and is not an occasion item (as in tripChanges.ts).
 * SPEC.md calls it an ordinary line.
 */
export const isGeneric = (item: Pick<TripItem, 'occasionId' | 'masterItemId'>) => item.occasionId === null && item.masterItemId !== null;

/**
 * Rules 5 and 19: a removed line comes back as the same record. `deletedAt`,
 * `removedByUser` and the packed tick are cleared and everything else is kept,
 * including quantity, note, bag, to-buy flag and an occasion item's description.
 * Restoring counts as adding by hand, so the line is touched (rule 3). One
 * function for every kind of line, so they cannot come back differently.
 */
function reviveItem(item: TripItem, now: string): TripItem {
  return { ...item, deletedAt: null, removedByUser: false, packed: false, touched: true, updatedAt: now };
}

/**
 * The earlier generic line that comes back for a master item. If several exist,
 * the most recently changed one.
 */
function latestRemovedGeneric(tripItems: readonly TripItem[], masterId: string): TripItem | undefined {
  return tripItems
    .filter((i) => isGeneric(i) && !isLive(i) && i.masterItemId === masterId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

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
    const earlier = latestRemovedGeneric(tripItems, id);
    if (earlier) {
      revived.push(reviveItem(earlier, ctx.now));
    } else {
      added.push({ ...tripItemFromMaster(master, tripId, ctx), touched: true });
    }
  }
  return { added, revived };
}

/** A removed one-off line or occasion item (rule 19). Removed generic lines are offered by addableMasterItems. */
export interface RemovedLine {
  line: TripItem;
  kind: 'one-off' | 'occasion';
  /** The occasion an occasion item belongs to. null for a one-off line. */
  occasion: Occasion | null;
}

/**
 * Rule 19: the removed lines Add to trip offers besides the generic ones. A
 * one-off line or occasion item counts as removed when the user removed it
 * (`removedByUser`), which is the only way either can be removed from a trip's
 * checklist: rule 4 never removes them. An occasion item is offered only while
 * its occasion is live, so items deleted along with an occasion (rule 16) are
 * never offered, and neither is one the user removed before the occasion went.
 * `tripItems` and `occasions` are this trip's, deleted ones included.
 */
export function removedLines(tripItems: readonly TripItem[], occasions: readonly Occasion[]): RemovedLine[] {
  const liveOccasions = new Map(occasions.filter(isLive).map((o) => [o.id, o]));
  const found: RemovedLine[] = [];
  for (const line of tripItems) {
    if (isLive(line) || !line.removedByUser) continue;
    if (line.occasionId !== null) {
      const occasion = liveOccasions.get(line.occasionId);
      if (occasion && occasion.tripId === line.tripId) found.push({ line, kind: 'occasion', occasion });
    } else if (line.masterItemId === null) {
      found.push({ line, kind: 'one-off', occasion: null });
    }
  }
  return found;
}

export interface RestoreLinesInput {
  tripId: string;
  /** IDs of removed one-off lines and occasion items, as removedLines offers them. */
  lineIds: readonly string[];
  /** All of the trip's lines, deleted ones included. */
  tripItems: readonly TripItem[];
  /** All of the trip's occasions, deleted ones included. */
  occasions: readonly Occasion[];
  ctx: RuleContext;
}

/**
 * Rule 19: the chosen removed one-off lines and occasion items, each returned as
 * the same record (see reviveItem). Anything that is not on offer, such as an
 * occasion item whose occasion has gone, a line that is already back, or an ID
 * listed twice, is skipped.
 */
export function restoreRemovedLines(input: RestoreLinesInput): TripItem[] {
  const { tripId, lineIds, ctx } = input;
  const offered = new Map(
    removedLines(
      input.tripItems.filter((i) => i.tripId === tripId),
      input.occasions.filter((o) => o.tripId === tripId),
    ).map((r) => [r.line.id, r.line]),
  );
  return [...new Set(lineIds)].flatMap((id) => {
    const line = offered.get(id);
    return line ? [reviveItem(line, ctx.now)] : [];
  });
}

/** One row in the Removed earlier list (SPEC.md, phase 8). */
export interface RemovedEntry {
  /** 'master' is a masterfile line, brought back through its master item. The others are brought back by line. */
  kind: 'master' | 'one-off' | 'occasion';
  /** What to pass back to restore it: the master item's ID for 'master', the line's ID for the others. */
  id: string;
  name: string;
  categoryId: string;
  /** An occasion item's description, otherwise empty. */
  description: string;
  /** The occasion an occasion item belongs to, otherwise null. */
  occasion: Occasion | null;
  /** When it was removed, to put the latest first. */
  removedAt: string;
}

export interface AddToTripView {
  /** The Removed earlier list, matching the search: latest removed first, then by name. */
  removed: RemovedEntry[];
  /** How many lines are removed earlier before the search narrows the list. */
  removedTotal: number;
  /** Master items that can be added and are not removed earlier, by category. */
  groups: AddableGroup[];
}

const byRemoval = (a: RemovedEntry, b: RemovedEntry) =>
  b.removedAt.localeCompare(a.removedAt) || compareNames(a.name, b.name) || a.id.localeCompare(b.id);

/**
 * What the Add to trip screen shows (SPEC.md, rule 19 and phase 8): the Removed
 * earlier list, then the master items by category. A master item removed earlier
 * is in the list and not in its category, so nothing shows twice. Built on
 * addableMasterItems and addToTripGroups, which decide what can be added.
 * `tripItems` and `occasions` are this trip's, deleted ones included.
 */
export function addToTripView(
  categories: readonly Category[],
  masterItems: readonly MasterItem[],
  tripItems: readonly TripItem[],
  occasions: readonly Occasion[],
  query: string,
): AddToTripView {
  const grouped = addToTripGroups(categories, masterItems, tripItems, query);
  const generic: RemovedEntry[] = grouped.flatMap((g) =>
    g.items
      .filter((a) => a.removedEarlier)
      .map(({ master }) => ({
        kind: 'master' as const,
        id: master.id,
        name: master.name,
        categoryId: master.categoryId,
        description: '',
        occasion: null,
        removedAt: latestRemovedGeneric(tripItems, master.id)?.deletedAt ?? '',
      })),
  );
  const lines = removedLines(tripItems, occasions);
  const matching: RemovedEntry[] = lines
    .filter(({ line, occasion }) => matchesSearch(`${line.name} ${line.occasionDescription} ${occasion?.name ?? ''}`, query))
    .map(({ line, kind, occasion }) => ({
      kind,
      id: line.id,
      name: line.name,
      categoryId: line.categoryId,
      description: line.occasionDescription,
      occasion,
      removedAt: line.deletedAt ?? '',
    }));
  const removedGenericTotal = addableMasterItems(masterItems, tripItems).filter((a) => a.removedEarlier).length;
  return {
    removed: [...generic, ...matching].sort(byRemoval),
    removedTotal: removedGenericTotal + lines.length,
    groups: grouped
      .map((g) => ({ category: g.category, items: g.items.filter((a) => !a.removedEarlier) }))
      .filter((g) => g.items.length > 0),
  };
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
 * Rule 12: what the item editor starts with when a one-off line is saved to the masterfile. It has the
 * line's current name (rule 25) and the line's category, or the first category that is not archived
 * when the line's own is archived or gone (rule 20).
 */
export function saveToMasterfileDraft(item: Pick<TripItem, 'categoryId'>, name: string, choosableIds: readonly string[]): ItemDraft {
  return { ...emptyDraft(choosableIds.includes(item.categoryId) ? item.categoryId : (choosableIds[0] ?? '')), name };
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
