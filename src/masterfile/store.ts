// Writes for the Masterfile and tag management. Kept thin: the decisions are
// made by the pure functions in this folder.
import type { BaggageControlDB } from '../db/db';
import type { Category, MasterItem, Tag } from '../db/types';
import { isLive } from '../rules/context';
import { archiveCategory, type ArchiveResult } from './categoryManagement';

export async function saveMasterItems(db: BaggageControlDB, items: readonly MasterItem[]): Promise<void> {
  if (items.length === 0) return;
  await db.masterItems.bulkPut([...items]);
}

export async function saveTag(db: BaggageControlDB, tag: Tag): Promise<void> {
  await db.tags.put(tag);
}

export async function saveCategory(db: BaggageControlDB, category: Category): Promise<void> {
  await db.categories.put(category);
}

/**
 * Rule 20: archives a category only if it has no active master items. The
 * items are counted in the same transaction as the write, so an item added in
 * the meantime is never left in an archived category.
 */
export async function archiveCategoryInDb(db: BaggageControlDB, categoryId: string, now: string): Promise<ArchiveResult> {
  return db.transaction('rw', [db.categories, db.masterItems], async () => {
    const category = await db.categories.get(categoryId);
    if (!category || !isLive(category)) throw new Error('That category no longer exists.');
    const result = archiveCategory(category, await db.masterItems.where('categoryId').equals(categoryId).toArray(), now);
    if (result.ok && result.category !== category) await db.categories.put(result.category);
    return result;
  });
}
