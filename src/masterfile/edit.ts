// Adding, editing, archiving and restoring master items.
import type { MasterItem } from '../db/types';
import type { RuleContext } from '../rules/context';
import { isLive } from '../rules/context';

export interface ItemDraft {
  name: string;
  categoryId: string;
  tagIds: string[];
  defaultOn: boolean;
  packLast: boolean;
  keepInCabin: boolean;
}

export const MAX_NAME_LENGTH = 60;

export function emptyDraft(categoryId: string): ItemDraft {
  return { name: '', categoryId, tagIds: [], defaultOn: true, packLast: false, keepInCabin: false };
}

export function draftFromItem(item: MasterItem): ItemDraft {
  return {
    name: item.name,
    categoryId: item.categoryId,
    tagIds: [...item.tagIds],
    defaultOn: item.defaultOn,
    packLast: item.packLast,
    keepInCabin: item.keepInCabin,
  };
}

/**
 * Returns a message to show the user, or null when the name is fine: not empty and at most
 * MAX_NAME_LENGTH characters once trimmed. The one check for a master item's name, a one-off
 * line's name (Add to trip and the occasion item picker) and a one-off line's new name (rule 25).
 */
export function validateItemName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the item a name.';
  if (trimmed.length > MAX_NAME_LENGTH) return `Keep the name to ${MAX_NAME_LENGTH} characters or fewer.`;
  return null;
}

/** Returns a message to show the user, or null when the draft can be saved. */
export function validateDraft(draft: ItemDraft, categoryIds: readonly string[]): string | null {
  const problem = validateItemName(draft.name);
  if (problem) return problem;
  if (!categoryIds.includes(draft.categoryId)) return 'Choose a category.';
  return null;
}

/** The next free position at the end of a category. Counts archived items too. */
export function nextOrder(items: readonly MasterItem[], categoryId: string): number {
  const orders = items.filter((i) => isLive(i) && i.categoryId === categoryId).map((i) => i.order);
  return orders.length === 0 ? 1 : Math.max(...orders) + 1;
}

const uniqueIds = (ids: readonly string[]) => [...new Set(ids)];

/** A new master item, placed at the end of its category. Not archived. */
export function createMasterItem(
  draft: ItemDraft,
  existing: readonly MasterItem[],
  ctx: RuleContext,
): MasterItem {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    name: draft.name.trim(),
    categoryId: draft.categoryId,
    order: nextOrder(existing, draft.categoryId),
    tagIds: uniqueIds(draft.tagIds),
    defaultOn: draft.defaultOn,
    packLast: draft.packLast,
    keepInCabin: draft.keepInCabin,
    archived: false,
  };
}

/**
 * Applies an edit. If the category changes, the item moves to the end of its
 * new category. Returns the same object when nothing changed, so callers can
 * skip the write. Editing never changes existing trip items (rule 2).
 */
export function updateMasterItem(
  item: MasterItem,
  draft: ItemDraft,
  all: readonly MasterItem[],
  now: string,
): MasterItem {
  const name = draft.name.trim();
  const tagIds = uniqueIds(draft.tagIds);
  const sameTags = tagIds.length === item.tagIds.length && tagIds.every((t) => item.tagIds.includes(t));
  if (
    name === item.name &&
    draft.categoryId === item.categoryId &&
    sameTags &&
    draft.defaultOn === item.defaultOn &&
    draft.packLast === item.packLast &&
    draft.keepInCabin === item.keepInCabin
  ) {
    return item;
  }
  const moved = draft.categoryId !== item.categoryId;
  return {
    ...item,
    name,
    categoryId: draft.categoryId,
    order: moved ? nextOrder(all.filter((i) => i.id !== item.id), draft.categoryId) : item.order,
    tagIds,
    defaultOn: draft.defaultOn,
    packLast: draft.packLast,
    keepInCabin: draft.keepInCabin,
    updatedAt: now,
  };
}

/**
 * Rule 13: an archived item disappears from the masterfile, auto-fill and Add
 * to trip, but stays on existing trips. It is not deleted, so it can be restored.
 */
export function archiveItem(item: MasterItem, now: string): MasterItem {
  return item.archived ? item : { ...item, archived: true, updatedAt: now };
}

/** Rule 13: restoring brings the item back with every setting as it was. */
export function restoreItem(item: MasterItem, now: string): MasterItem {
  return item.archived ? { ...item, archived: false, updatedAt: now } : item;
}
