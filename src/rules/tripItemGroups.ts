// Groups a trip's items by category, in category order. Within a category,
// items follow master item order, with one-offs at the end in alphabetical
// order (SPEC.md, Packing tab behaviour).
import type { Category, MasterItem, TripItem } from '../db/types';
import { NO_CATEGORY } from '../masterfile/filter';
import { isLive } from './context';

export interface TripItemGroup {
  category: Pick<Category, 'id' | 'name'>;
  items: TripItem[];
}

export function groupTripItems(
  categories: readonly Category[],
  tripItems: readonly TripItem[],
  masterItems: readonly MasterItem[],
): TripItemGroup[] {
  const masterOrder = new Map(masterItems.map((m) => [m.id, m.order]));
  const compare = (a: TripItem, b: TripItem) => {
    const oa = a.masterItemId === null ? undefined : masterOrder.get(a.masterItemId);
    const ob = b.masterItemId === null ? undefined : masterOrder.get(b.masterItemId);
    if (oa !== undefined && ob !== undefined) return oa - ob || a.name.localeCompare(b.name);
    if (oa !== undefined) return -1;
    if (ob !== undefined) return 1;
    return a.name.localeCompare(b.name);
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
