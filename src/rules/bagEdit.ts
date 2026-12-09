// Bags tab (SPEC.md, Screens and "Bags and cabin warning"): add, rename,
// change kind and delete. On me is built in and cannot be deleted. Deleting a
// bag that has items leaves its items unassigned.
import type { Bag, BagKind, TripItem } from '../db/types';
import { isLive, type RuleContext } from './context';
import { updateTripItem } from './touched';

export const MAX_BAG_NAME_LENGTH = 40;

export const BAG_KINDS: readonly BagKind[] = ['cabin', 'hold', 'other'];

export const BAG_KIND_LABEL: Record<BagKind, string> = { cabin: 'Cabin', hold: 'Hold', other: 'Other' };

/** Returns a message for the user, or null when the name is fine. Names need not be unique. */
export function validateBagName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the bag a name.';
  if (trimmed.length > MAX_BAG_NAME_LENGTH) return `Keep the name to ${MAX_BAG_NAME_LENGTH} characters or fewer.`;
  return null;
}

/** A new bag at the end of the trip's list. Only the starter On me bag is ever built in. */
export function newBag(tripId: string, name: string, kind: BagKind, existing: readonly Bag[], ctx: RuleContext): Bag {
  const orders = existing.filter((b) => b.tripId === tripId && isLive(b)).map((b) => b.order);
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    name: name.trim(),
    kind,
    isOnMe: false,
    order: orders.length === 0 ? 1 : Math.max(...orders) + 1,
  };
}

/**
 * Renames a bag and changes its kind. On me may be renamed or given another
 * kind, it just cannot be deleted. Returns the same object when nothing changes.
 */
export function updateBag(bag: Bag, change: { name: string; kind: BagKind }, now: string): Bag {
  const name = change.name.trim();
  if (name === bag.name && change.kind === bag.kind) return bag;
  return { ...bag, name, kind: change.kind, updatedAt: now };
}

/** Lines in the bag that are still on the trip. */
export function bagItemCount(bagId: string, items: readonly TripItem[]): number {
  return items.filter((i) => isLive(i) && i.bagId === bagId).length;
}

export interface DeletedBag {
  bag: Bag;
  /** Lines that pointed at the bag, now unassigned. Deleted lines are included so they never come back with a dangling bag. */
  items: TripItem[];
}

/**
 * Sets deletedAt on the bag and unassigns every line that pointed at it. The
 * lines' bag changes, so rule 3 (touched) applies to them. Throws for On me.
 */
export function deleteBagRecords(bag: Bag, tripItems: readonly TripItem[], now: string): DeletedBag {
  if (bag.isOnMe) throw new Error('On me is built in and cannot be deleted.');
  return {
    bag: { ...bag, deletedAt: bag.deletedAt ?? now, updatedAt: now },
    items: tripItems
      .filter((i) => i.tripId === bag.tripId && i.bagId === bag.id)
      .map((i) => updateTripItem(i, { bagId: null }, now)),
  };
}
