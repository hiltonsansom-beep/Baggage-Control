// SPEC.md, Bags and cabin warning: on a flying trip, a trip item with
// keepInCabin placed in a hold bag shows a warning, and in bag view that bag
// shows a warning count.
import type { Bag, TripItem } from '../db/types';
import { isLive } from './context';

/** True when the line is a keep-in-cabin line sitting in a live hold bag on a flying trip. */
export function hasCabinWarning(
  flying: boolean,
  item: Pick<TripItem, 'keepInCabin' | 'bagId'>,
  bags: readonly Bag[],
): boolean {
  if (!flying || !item.keepInCabin || item.bagId === null) return false;
  return bags.some((b) => b.id === item.bagId && isLive(b) && b.kind === 'hold');
}

/**
 * How many keep-in-cabin lines a bag holds, when it is a hold bag on a flying
 * trip. Counts every live line in the bag, ticked or not.
 */
export function bagWarningCount(flying: boolean, bag: Pick<Bag, 'id' | 'kind'>, items: readonly TripItem[]): number {
  if (!flying || bag.kind !== 'hold') return 0;
  return items.filter((i) => isLive(i) && i.bagId === bag.id && i.keepInCabin).length;
}
