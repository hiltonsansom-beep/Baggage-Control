// Rule 3 (SPEC.md): when trip items and trip tasks become touched.
import type { SyncFields, TripItem, TripTask } from '../db/types';

export type TripItemPatch = Partial<Omit<TripItem, keyof SyncFields | 'tripId' | 'touched'>>;
// addedByHand is set only when a task is added, never by a later edit.
export type TripTaskPatch = Partial<Omit<TripTask, keyof SyncFields | 'tripId' | 'touched' | 'addedByHand'>>;

// `name` is here for rule 25: only a one-off line is ever renamed on a trip, so only a one-off line is touched by it.
const ITEM_TOUCHING_FIELDS = ['quantity', 'bagId', 'categoryId', 'name', 'note', 'toBuy'] as const;

function changedKeys<T extends object>(record: T, patch: Partial<T>): (keyof T)[] {
  return (Object.keys(patch) as (keyof T)[]).filter(
    (key) => patch[key] !== undefined && patch[key] !== record[key],
  );
}

/**
 * Applies a change to a trip item. It becomes touched when it is ticked, or
 * when its quantity, bag, category, name, note or to-buy flag changes. Once touched
 * it stays touched. Returns the same object when nothing actually changes.
 */
export function updateTripItem(item: TripItem, patch: TripItemPatch, now: string): TripItem {
  const changed = changedKeys(item, patch);
  if (changed.length === 0) return item;
  const ticked = changed.includes('packed') && patch.packed === true;
  const touches = ticked || ITEM_TOUCHING_FIELDS.some((f) => changed.includes(f));
  return { ...item, ...patch, touched: item.touched || touches, updatedAt: now };
}

/**
 * Applies a change to a trip task. It becomes touched when it is ticked or
 * renamed. Returns the same object when nothing actually changes.
 */
export function updateTripTask(task: TripTask, patch: TripTaskPatch, now: string): TripTask {
  const changed = changedKeys(task, patch);
  if (changed.length === 0) return task;
  const ticked = changed.includes('done') && patch.done === true;
  const touches = ticked || changed.includes('name');
  return { ...task, ...patch, touched: task.touched || touches, updatedAt: now };
}
