// Writes for the Masterfile and tag management. Kept thin: the decisions are
// made by the pure functions in this folder.
import type { BaggageControlDB } from '../db/db';
import type { MasterItem, Tag } from '../db/types';

export async function saveMasterItems(db: BaggageControlDB, items: readonly MasterItem[]): Promise<void> {
  if (items.length === 0) return;
  await db.masterItems.bulkPut([...items]);
}

export async function saveTag(db: BaggageControlDB, tag: Tag): Promise<void> {
  await db.tags.put(tag);
}
