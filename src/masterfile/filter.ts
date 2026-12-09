// Filtering and grouping for the Masterfile. Search, category and tag combine:
// an item must pass all of the ones that are set.
import type { Category, MasterItem } from '../db/types';
import { isLive } from '../rules/context';
import { matchesSearch } from './search';

export interface MasterfileFilter {
  query: string;
  /** null means all categories. */
  categoryId: string | null;
  /** null means all tags. An item passes when this tag is one of its tags. */
  tagId: string | null;
}

export const NO_FILTER: MasterfileFilter = { query: '', categoryId: null, tagId: null };

export function isFiltering(filter: MasterfileFilter): boolean {
  return filter.query.trim() !== '' || filter.categoryId !== null || filter.tagId !== null;
}

export function matchesFilter(item: MasterItem, filter: MasterfileFilter): boolean {
  if (!matchesSearch(item.name, filter.query)) return false;
  if (filter.categoryId !== null && item.categoryId !== filter.categoryId) return false;
  if (filter.tagId !== null && !item.tagIds.includes(filter.tagId)) return false;
  return true;
}

export function filterItems(items: readonly MasterItem[], filter: MasterfileFilter): MasterItem[] {
  return items.filter((item) => matchesFilter(item, filter));
}

/** Items shown in the main list: not deleted, not archived (rule 13). */
export function activeItems(items: readonly MasterItem[]): MasterItem[] {
  return items.filter((i) => isLive(i) && !i.archived);
}

/** Items shown in the archived view. */
export function archivedItems(items: readonly MasterItem[]): MasterItem[] {
  return items.filter((i) => isLive(i) && i.archived);
}

/** Within a category: master item order, then name. */
export function compareItems(a: MasterItem, b: MasterItem): number {
  return a.order - b.order || a.name.localeCompare(b.name);
}

export interface ItemGroup {
  category: Pick<Category, 'id' | 'name'>;
  items: MasterItem[];
}

/** Used for items whose category is missing or deleted, so they never vanish. */
export const NO_CATEGORY = { id: '', name: 'No category' } as const;

/**
 * Groups items by category, in category order. Empty groups are left out.
 * Items whose category is missing or deleted go in a final "No category" group.
 */
export function groupByCategory(
  categories: readonly Category[],
  items: readonly MasterItem[],
): ItemGroup[] {
  const liveCategories = categories.filter(isLive).sort((a, b) => a.order - b.order);
  const known = new Set(liveCategories.map((c) => c.id));
  const groups: ItemGroup[] = liveCategories.map((category) => ({
    category,
    items: items.filter((i) => i.categoryId === category.id).sort(compareItems),
  }));
  const orphans = items.filter((i) => !known.has(i.categoryId)).sort(compareItems);
  if (orphans.length > 0) groups.push({ category: NO_CATEGORY, items: orphans });
  return groups.filter((g) => g.items.length > 0);
}
