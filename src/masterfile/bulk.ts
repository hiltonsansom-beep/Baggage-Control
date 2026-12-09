// Bulk edit (select mode): tags and categories only. Each function returns
// only the items that actually change, so callers write nothing for the rest.
import type { MasterItem } from '../db/types';
import { compareItems } from './filter';
import { nextOrder } from './edit';

export function addTagToItems(
  items: readonly MasterItem[],
  selectedIds: ReadonlySet<string>,
  tagId: string,
  now: string,
): MasterItem[] {
  return items
    .filter((i) => selectedIds.has(i.id) && !i.tagIds.includes(tagId))
    .map((i) => ({ ...i, tagIds: [...i.tagIds, tagId], updatedAt: now }));
}

export function removeTagFromItems(
  items: readonly MasterItem[],
  selectedIds: ReadonlySet<string>,
  tagId: string,
  now: string,
): MasterItem[] {
  return items
    .filter((i) => selectedIds.has(i.id) && i.tagIds.includes(tagId))
    .map((i) => ({ ...i, tagIds: i.tagIds.filter((t) => t !== tagId), updatedAt: now }));
}

/**
 * Moves the selected items to the end of another category, keeping their order
 * relative to each other. Items already in that category stay where they are.
 */
export function moveItemsToCategory(
  items: readonly MasterItem[],
  selectedIds: ReadonlySet<string>,
  categoryId: string,
  now: string,
): MasterItem[] {
  const moving = items
    .filter((i) => selectedIds.has(i.id) && i.categoryId !== categoryId)
    .sort(compareItems);
  let order = nextOrder(items, categoryId);
  return moving.map((i) => ({ ...i, categoryId, order: order++, updatedAt: now }));
}

/** How many of the selected items carry the tag. Used to offer only useful choices. */
export function countWithTag(
  items: readonly MasterItem[],
  selectedIds: ReadonlySet<string>,
  tagId: string,
): number {
  return items.filter((i) => selectedIds.has(i.id) && i.tagIds.includes(tagId)).length;
}
