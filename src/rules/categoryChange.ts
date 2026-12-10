// Rule 22 (SPEC.md): changing a line's category on a trip. The category chooser
// on the trip item sheet, and when the Masterfile question is asked. Pure, so
// both can be tested without a screen or a database. The writes are in
// src/trips/itemStore.ts (the line) and src/masterfile/store.ts (the master item).
import type { Category, MasterItem, TripItem } from '../db/types';
import { editorCategories } from '../masterfile/categoryManagement';
import { NO_CATEGORY } from '../masterfile/filter';
import { isGeneric } from './addToTrip';
import { isLive } from './context';

/**
 * What the trip item sheet's Category chooser lists: the categories that are not
 * archived, in category order (rule 20), plus the line's own category when that
 * has been archived, marked as such, so the line can stay where it is. These are
 * the item editor's choices (`editorCategories`). A line whose category no
 * longer exists shows as No category, so the chooser never holds a value it
 * cannot show.
 */
export function lineCategoryChoices(
  categories: readonly Category[],
  currentCategoryId: string,
): Pick<Category, 'id' | 'name'>[] {
  const choices = editorCategories(categories, currentCategoryId);
  return choices.some((c) => c.id === currentCategoryId) ? choices : [{ id: currentCategoryId, name: NO_CATEGORY.name }, ...choices];
}

/**
 * Rule 22: the master item that "Also change it in the Masterfile for future
 * trips?" would move to `newCategoryId`, or null when the question is not asked.
 * It is asked only for an ordinary line (linked to a master item, not an occasion
 * item), never for a one-off line, and only when that master item is still there,
 * not archived, and not already in the new category, since there would be
 * nothing to change. `master` is the line's master item, if it can be found.
 */
export function masterItemToOfferMove(
  line: Pick<TripItem, 'masterItemId' | 'occasionId'>,
  master: MasterItem | undefined,
  newCategoryId: string,
): MasterItem | null {
  if (!isGeneric(line)) return null;
  if (!master || master.id !== line.masterItemId || !isLive(master) || master.archived) return null;
  return master.categoryId === newCategoryId ? null : master;
}
