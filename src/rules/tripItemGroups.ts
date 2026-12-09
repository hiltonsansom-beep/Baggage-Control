// Groups a trip's items by category, in category order. Within a category,
// items follow master item order, with one-offs at the end in alphabetical
// order (SPEC.md, Packing tab behaviour). Lines that tie on all of that, such as
// a generic shirt and the shirts for an occasion, keep a steady order: the
// generic line first, then occasion lines by occasion date and time, then by
// description (SPEC.md, "Occasions in phase 5").
import type { Category, MasterItem, Occasion, TripItem } from '../db/types';
import { NO_CATEGORY } from '../masterfile/filter';
import { isLive } from './context';
import { sortOccasions } from './occasions';

export interface TripItemGroup {
  category: Pick<Category, 'id' | 'name'>;
  items: TripItem[];
}

export function groupTripItems(
  categories: readonly Category[],
  tripItems: readonly TripItem[],
  masterItems: readonly MasterItem[],
  occasions: readonly Occasion[] = [],
): TripItemGroup[] {
  const masterOrder = new Map(masterItems.map((m) => [m.id, m.order]));
  const occasionRank = new Map(sortOccasions(occasions).map((o, index) => [o.id, index]));
  const rank = (i: TripItem) => (i.occasionId === null ? -1 : (occasionRank.get(i.occasionId) ?? Number.MAX_SAFE_INTEGER));
  const tieBreak = (a: TripItem, b: TripItem) =>
    Math.sign(rank(a) - rank(b)) || a.occasionDescription.localeCompare(b.occasionDescription) || a.id.localeCompare(b.id);
  const compare = (a: TripItem, b: TripItem) => {
    const oa = a.masterItemId === null ? undefined : masterOrder.get(a.masterItemId);
    const ob = b.masterItemId === null ? undefined : masterOrder.get(b.masterItemId);
    if (oa !== undefined && ob !== undefined) return oa - ob || a.name.localeCompare(b.name) || tieBreak(a, b);
    if (oa !== undefined) return -1;
    if (ob !== undefined) return 1;
    return a.name.localeCompare(b.name) || tieBreak(a, b);
  };

  const live = tripItems.filter(isLive);
  const liveCategories = categories.filter(isLive).sort((a, b) => a.order - b.order);
  const known = new Set(liveCategories.map((c) => c.id));
  const groups: TripItemGroup[] = liveCategories.map((category) => ({
    category,
    items: live.filter((i) => i.categoryId === category.id).sort(compare),
  }));
  const orphans = live.filter((i) => !known.has(i.categoryId)).sort(compare);
  if (orphans.length > 0) groups.push({ category: NO_CATEGORY, items: orphans });
  return groups.filter((g) => g.items.length > 0);
}
