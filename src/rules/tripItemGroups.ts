// Groups a trip's items by category, in category order, and puts every group of
// lines on the Packing tab in alphabetical order by name (SPEC.md, rule 23).
// Lines that match on name, such as a generic shirt and the shirts for an
// occasion, keep a steady order: lines of one master item stay together, the
// generic line first, then occasion lines by occasion date and time, then by
// description (SPEC.md, "Occasions in phase 5").
import type { Category, Occasion, TripItem } from '../db/types';
import { NO_CATEGORY } from '../masterfile/filter';
import { compareIds, compareNames, sortByName } from '../masterfile/itemOrder';
import { isLive } from './context';
import { sortOccasions } from './occasions';

export interface TripItemGroup {
  category: Pick<Category, 'id' | 'name'>;
  items: TripItem[];
}

/**
 * Rule 23: a copy of the lines in alphabetical order by name, one-offs and
 * occasion items mixed in. It does not look at categories, so a group that gathers
 * lines from several of them (Pack last, Unassigned, a bag) is in name order
 * across all of them. `occasions` orders occasion items that share a name.
 */
export function sortTripItems(items: readonly TripItem[], occasions: readonly Occasion[] = []): TripItem[] {
  const occasionRank = new Map(sortOccasions(occasions).map((o, index) => [o.id, index]));
  const rank = (i: TripItem) => (i.occasionId === null ? -1 : (occasionRank.get(i.occasionId) ?? Number.MAX_SAFE_INTEGER));
  return sortByName(
    items,
    (a, b) =>
      compareIds(a.masterItemId ?? '', b.masterItemId ?? '') ||
      Math.sign(rank(a) - rank(b)) ||
      compareNames(a.occasionDescription, b.occasionDescription),
  );
}

export function groupTripItems(
  categories: readonly Category[],
  tripItems: readonly TripItem[],
  occasions: readonly Occasion[] = [],
): TripItemGroup[] {
  const live = tripItems.filter(isLive);
  const liveCategories = categories.filter(isLive).sort((a, b) => a.order - b.order);
  const known = new Set(liveCategories.map((c) => c.id));
  const groups: TripItemGroup[] = liveCategories.map((category) => ({
    category,
    items: sortTripItems(live.filter((i) => i.categoryId === category.id), occasions),
  }));
  const orphans = sortTripItems(live.filter((i) => !known.has(i.categoryId)), occasions);
  if (orphans.length > 0) groups.push({ category: NO_CATEGORY, items: orphans });
  return groups.filter((g) => g.items.length > 0);
}
