// Bulk actions on the Packing tab (SPEC.md, "Bulk actions on the Packing tab in
// phase 7b"): select mode, Remove, Move to bag and removing a whole category
// group. Pure, so the decisions can be tested without a screen or a database.
//
// Each action returns only the lines that change, so callers write nothing for
// the rest, as src/masterfile/bulk.ts does. Removing follows rule 5 and moving to
// a bag follows rule 3. Nothing here is a new rule.
import type { TripItem } from '../db/types';
import { isLive } from './context';
import type { PackingGroup } from './packingView';
import { updateTripItem } from './touched';

/** How long the Undo message stays after a bulk action. */
export const BULK_UNDO_MS = 8000;

/** Every line a view is showing right now, in both of each group's lists. */
export function onScreenLineIds(groups: readonly PackingGroup[]): Set<string> {
  return new Set(groups.flatMap((g) => [...g.lines, ...g.lastLines].map((line) => line.id)));
}

/**
 * The selected lines that are on screen. A line that was selected and is now
 * hidden by search, a filter or hide-ticked is left out, so a bulk action never
 * changes lines out of sight.
 */
export function selectedOnScreen(selected: ReadonlySet<string>, groups: readonly PackingGroup[]): Set<string> {
  const onScreen = onScreenLineIds(groups);
  return new Set([...selected].filter((id) => onScreen.has(id)));
}

/**
 * Rule 5: removing a line sets `deletedAt` and `removedByUser`. Nothing else
 * changes, so the line keeps its quantity, note, bag and tick until Add to trip
 * brings it back. Used for one line and for every bulk removal.
 */
export function removeTripItem(item: TripItem, now: string): TripItem {
  return { ...item, deletedAt: now, removedByUser: true, updatedAt: now };
}

/** Select mode, Remove: each selected live line is removed (rule 5). */
export function removeLines(items: readonly TripItem[], ids: ReadonlySet<string>, now: string): TripItem[] {
  return items.filter((i) => isLive(i) && ids.has(i.id)).map((i) => removeTripItem(i, now));
}

/**
 * Select mode, Move to bag: each selected live line moves to the bag and, as its
 * bag has changed, becomes touched (rule 3). A line already in that bag is left
 * as it is: nothing changed, so it is neither touched nor returned.
 */
export function moveLinesToBag(items: readonly TripItem[], ids: ReadonlySet<string>, bagId: string, now: string): TripItem[] {
  const moved: TripItem[] = [];
  for (const item of items) {
    if (!isLive(item) || !ids.has(item.id)) continue;
    const next = updateTripItem(item, { bagId }, now);
    if (next !== item) moved.push(next);
  }
  return moved;
}

export interface CategoryRemoval {
  /** The lines to write, each removed as rule 5 says. */
  removed: TripItem[];
  /** Occasion items in the category. They are never removed this way. */
  leftInPlace: number;
}

/**
 * Removes a whole category group: every live line in the category on the trip,
 * ticked or not and whether or not a search or filter is hiding it, including a
 * line that sits under Pack last. Occasion items are never removed this way.
 * They are counted, so the message can say how many were left in place.
 */
export function removeCategoryLines(items: readonly TripItem[], categoryId: string, now: string): CategoryRemoval {
  const inCategory = items.filter((i) => isLive(i) && i.categoryId === categoryId);
  return {
    removed: inCategory.filter((i) => i.occasionId === null).map((i) => removeTripItem(i, now)),
    leftInPlace: inCategory.filter((i) => i.occasionId !== null).length,
  };
}
