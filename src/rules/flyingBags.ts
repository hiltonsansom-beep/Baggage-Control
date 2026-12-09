// Rule 15 (SPEC.md): flying switch and bags. When Edit trip turns flying on,
// offer to add a Cabin bag (kind cabin) and a Suitcase (kind hold), only the
// kinds the trip does not already have. When it turns flying off, offer to
// remove the trip's cabin and hold bags that have no items. Bags with items
// are never removed. The user can decline either offer.
import type { Bag, BagKind, TripItem } from '../db/types';
import { bagItemCount, newBag } from './bagEdit';
import { isLive, type RuleContext } from './context';

export interface FlightBagSpec {
  name: string;
  kind: BagKind;
}

/** The two bags offered when flying is turned on. Same names and kinds as the starter bags. */
export const FLIGHT_BAGS: readonly FlightBagSpec[] = [
  { name: 'Cabin bag', kind: 'cabin' },
  { name: 'Suitcase', kind: 'hold' },
];

export type FlyingOffer =
  | { direction: 'add'; bags: FlightBagSpec[] }
  | { direction: 'remove'; bags: Bag[] };

/**
 * Null when there is nothing to offer: the switch did not change, or there is
 * nothing to add or remove. Work it out from the trip's bags and items as they
 * are after the trip was saved, since saving can add or remove items.
 *
 * Any live bag of a kind counts as having that kind, On me included. On me is
 * never offered for removal.
 */
export function flyingOffer(
  flyingBefore: boolean,
  flyingAfter: boolean,
  bags: readonly Bag[],
  items: readonly TripItem[],
): FlyingOffer | null {
  if (flyingBefore === flyingAfter) return null;
  const liveBags = bags.filter(isLive);
  if (flyingAfter) {
    const missing = FLIGHT_BAGS.filter((spec) => !liveBags.some((b) => b.kind === spec.kind));
    return missing.length === 0 ? null : { direction: 'add', bags: [...missing] };
  }
  const empty = liveBags.filter(
    (b) => !b.isOnMe && (b.kind === 'cabin' || b.kind === 'hold') && bagItemCount(b.id, items) === 0,
  );
  return empty.length === 0 ? null : { direction: 'remove', bags: empty };
}

/** The bag records for an add offer, placed at the end of the trip's list in order. */
export function flightBagRecords(
  tripId: string,
  specs: readonly FlightBagSpec[],
  existing: readonly Bag[],
  ctx: RuleContext,
): Bag[] {
  const made: Bag[] = [];
  for (const spec of specs) made.push(newBag(tripId, spec.name, spec.kind, [...existing, ...made], ctx));
  return made;
}

/** Wording for the notice after an offer is accepted, such as "Added a Cabin bag and a Suitcase." */
export function describeFlyingOffer(direction: FlyingOffer['direction'], names: readonly string[]): string {
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : names.join(', ');
  return direction === 'add' ? `Added ${list}.` : `Removed ${list}.`;
}
