// Category management in Settings (SPEC.md, "Friend-ready" and rule 20):
// categories can be added, renamed, archived and restored. Names follow the
// rules for tag names. Pure, so it can be tested without a phone; the writes are
// in ./store.ts.
import type { Category, MasterItem } from '../db/types';
import type { RuleContext } from '../rules/context';
import { isLive } from '../rules/context';
import { activeItems } from './filter';
import { normalizeText } from './search';
import { MAX_TAG_NAME_LENGTH } from './tagManagement';

/** The same limit as a tag name. */
export const MAX_CATEGORY_NAME_LENGTH = MAX_TAG_NAME_LENGTH;

const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name);

/**
 * Returns a message to show the user, or null when the name is fine. Names
 * must be unique ignoring case and accents, across every category including
 * archived ones, so a restored category can never clash with a new one.
 */
export function validateCategoryName(
  name: string,
  categories: readonly Category[],
  ignoreCategoryId: string | null = null,
): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the category a name.';
  if (trimmed.length > MAX_CATEGORY_NAME_LENGTH) {
    return `Keep the name to ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.`;
  }
  const clash = categories.find(
    (c) => isLive(c) && c.id !== ignoreCategoryId && normalizeText(c.name) === normalizeText(trimmed),
  );
  if (clash) {
    return clash.archived
      ? `“${clash.name}” already exists in the archived categories.`
      : `“${clash.name}” already exists.`;
  }
  return null;
}

/** A new category at the end of the order: one more than the highest live category's, archived ones included. */
export function createCategory(name: string, existing: readonly Category[], ctx: RuleContext): Category {
  const orders = existing.filter(isLive).map((c) => c.order);
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    name: name.trim(),
    order: orders.length === 0 ? 1 : Math.max(...orders) + 1,
    archived: false,
  };
}

/** Keeps the ID, so items and trip lines show the new name. Returns the same object when nothing changed. */
export function renameCategory(category: Category, name: string, now: string): Category {
  const trimmed = name.trim();
  return trimmed === category.name ? category : { ...category, name: trimmed, updatedAt: now };
}

/** How many active master items (live, not archived) are in the category. */
export function activeItemCount(categoryId: string, items: readonly MasterItem[]): number {
  return activeItems(items).filter((i) => i.categoryId === categoryId).length;
}

export type ArchiveResult =
  | { ok: true; category: Category }
  /** Rule 20: not archived, because the category still has this many active items. */
  | { ok: false; activeItems: number };

/**
 * Rule 20: a category can be archived only when it has no active master items.
 * Archiving sets `archived`, never `deletedAt`. Archived items and trip lines
 * keep the category.
 */
export function archiveCategory(category: Category, items: readonly MasterItem[], now: string): ArchiveResult {
  const count = activeItemCount(category.id, items);
  if (count > 0) return { ok: false, activeItems: count };
  return { ok: true, category: category.archived ? category : { ...category, archived: true, updatedAt: now } };
}

/** Restoring clears `archived` and leaves everything else as it was. */
export function restoreCategory(category: Category, now: string): Category {
  return category.archived ? { ...category, archived: false, updatedAt: now } : category;
}

/** The message when a category cannot be archived yet: how many items, and how to move them. */
export function archiveBlockedMessage(name: string, count: number): string {
  const items = count === 1 ? '1 item' : `${count} items`;
  const them = count === 1 ? 'it' : 'them';
  return `“${name}” still has ${items} in the Masterfile, so it can’t be archived yet. Move ${them} to another category first: in the Masterfile, tap Select, choose the items, then Move.`;
}

/**
 * Rule 20: the categories every chooser offers (the item editor, bulk Move, the
 * one-off forms, Save to masterfile and the category filters): live and not
 * archived, in order.
 */
export function choosableCategories(categories: readonly Category[]): Category[] {
  return categories.filter((c) => isLive(c) && !c.archived).sort(byOrder);
}

/** Archived categories, in order, for the Restore list in Settings. */
export function archivedCategories(categories: readonly Category[]): Category[] {
  return categories.filter((c) => isLive(c) && c.archived).sort(byOrder);
}

/**
 * The item editor's choices for an item already in a category: the choosable
 * categories, plus the item's own category if it has been archived, marked as
 * such, so the item can stay where it is or move. An archived item restored into
 * an archived category is the only way this happens.
 */
export function editorCategories(categories: readonly Category[], currentCategoryId: string | null): Category[] {
  const choosable = choosableCategories(categories);
  const current = categories.find((c) => c.id === currentCategoryId && isLive(c) && c.archived);
  return current ? [...choosable, { ...current, name: `${current.name} (archived)` }] : choosable;
}
