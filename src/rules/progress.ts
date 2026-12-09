// Rule 9 (SPEC.md): packed count equals ticked lines over all lines on the
// trip. Tasks are not counted. Counts always show full totals, even when
// ticked items are hidden, so pass every line, never a filtered view.
import type { TripItem } from '../db/types';
import { isLive } from './context';

export interface PackedCount {
  packed: number;
  total: number;
}

/** One tick per line whatever the quantity (rule 6). Deleted lines are ignored. */
export function packedCount(items: readonly TripItem[]): PackedCount {
  const live = items.filter(isLive);
  return { packed: live.filter((i) => i.packed).length, total: live.length };
}
