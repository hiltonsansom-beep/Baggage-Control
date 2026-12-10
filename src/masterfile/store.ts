// Writes for the Masterfile and tag management. Kept thin: the decisions are
// made by the pure functions in this folder.
import type { BaggageControlDB } from '../db/db';
import type { Category, MasterItem, Tag } from '../db/types';
import { isLive } from '../rules/context';
import { archiveCategory, choosableCategories, type ArchiveResult } from './categoryManagement';
import { draftFromItem, updateMasterItem, validateDraft } from './edit';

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

/**
 * Rule 22: Yes to "Also change it in the Masterfile for future trips?". Moves the
 * master item to the category with the Masterfile's own edit code, so it behaves
 * exactly as editing the item there does: it takes the next `order` at the end
 * of the new category and nothing else about it changes. The item and the
 * category are checked in the same transaction as the write. The item must still
 * be there and not archived, and the category must not be archived (rule 20). No
 * trip line is changed (rule 2).
 */
export async function moveMasterItemToCategoryInDb(
  db: BaggageControlDB,
  masterItemId: string,
  categoryId: string,
  now: string,
): Promise<MasterItem> {
  return db.transaction('rw', [db.masterItems, db.categories], async () => {
    const master = await db.masterItems.get(masterItemId);
    if (!master || !isLive(master) || master.archived) throw new Error('That item is no longer in the masterfile.');
    const choosable = choosableCategories(await db.categories.toArray());
    const draft = { ...draftFromItem(master), categoryId };
    const problem = validateDraft(draft, choosable.map((c) => c.id));
    if (problem) throw new Error(problem);
    const next = updateMasterItem(master, draft, await db.masterItems.toArray(), now);
    if (next !== master) await db.masterItems.put(next);
    return next;
  });
}
