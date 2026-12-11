// Rule 8 (SPEC.md): duplicate a trip.
import type { Bag, MasterItem, Occasion, Trip, TripItem, TripTask } from '../db/types';
import { isLive, type RuleContext } from './context';
import { addDays, daysBetween } from './dates';

export interface DuplicateInput {
  trip: Trip;
  bags: readonly Bag[];
  tripItems: readonly TripItem[];
  occasions: readonly Occasion[];
  tripTasks: readonly TripTask[];
  masterItems: readonly MasterItem[];
  newStartDate: string;
  newEndDate: string;
  /** Defaults to the source trip's name. */
  newName?: string;
  ctx: RuleContext;
}

export interface DuplicateResult {
  trip: Trip;
  bags: Bag[];
  tripItems: TripItem[];
  occasions: Occasion[];
  tripTasks: TripTask[];
}

/**
 * Creates a new trip copying settings, bags, items, quantities, allocations,
 * notes, occasions and tasks. Clears every tick and to-buy flag and resets
 * touched, except that a copied line that has a bag is marked touched, a copied
 * line whose category differs from its master item's category is marked
 * touched, and a copied task keeps addedByHand and is marked touched when it is
 * set, so a later tag switch-off cannot remove any of them. Occasion dates move
 * by the same number of days as the start date. Items whose master item is now
 * archived are left out.
 *
 * Details where SPEC.md is silent:
 * - Deleted records (including user removals) are not copied.
 * - Items whose master item is deleted or missing are left out, like archived ones.
 * - A reference to a bag or occasion that was not copied becomes null.
 * - A one-off line has no master item, so its category cannot differ from one.
 */
export function duplicateTrip(input: DuplicateInput): DuplicateResult {
  const { trip, ctx } = input;
  const shift = daysBetween(trip.startDate, input.newStartDate);
  const stamp = { createdAt: ctx.now, updatedAt: ctx.now, deletedAt: null };

  const newTrip: Trip = {
    ...trip,
    ...stamp,
    id: ctx.newId(),
    name: input.newName ?? trip.name,
    startDate: input.newStartDate,
    endDate: input.newEndDate,
    activeTagIds: [...trip.activeTagIds],
  };

  const bagIds = new Map<string, string>();
  const bags = input.bags
    .filter((b) => b.tripId === trip.id && isLive(b))
    .map((b) => {
      const id = ctx.newId();
      bagIds.set(b.id, id);
      return { ...b, ...stamp, id, tripId: newTrip.id };
    });

  const occasionIds = new Map<string, string>();
  const occasions = input.occasions
    .filter((o) => o.tripId === trip.id && isLive(o))
    .map((o) => {
      const id = ctx.newId();
      occasionIds.set(o.id, id);
      return { ...o, ...stamp, id, tripId: newTrip.id, date: addDays(o.date, shift) };
    });

  const usableMasters = new Map(
    input.masterItems.filter((m) => isLive(m) && !m.archived).map((m) => [m.id, m]),
  );
  const tripItems = input.tripItems
    .filter((i) => i.tripId === trip.id && isLive(i))
    .filter((i) => i.masterItemId === null || usableMasters.has(i.masterItemId))
    .map((i) => {
      const bagId = i.bagId === null ? null : (bagIds.get(i.bagId) ?? null);
      // Rule 8: a line that sits in a different category from its master item was moved on the trip (rule 22).
      const master = i.masterItemId === null ? undefined : usableMasters.get(i.masterItemId);
      const inOtherCategory = master !== undefined && master.categoryId !== i.categoryId;
      return {
        ...i,
        ...stamp,
        id: ctx.newId(),
        tripId: newTrip.id,
        bagId,
        occasionId: i.occasionId === null ? null : (occasionIds.get(i.occasionId) ?? null),
        packed: false,
        toBuy: false,
        // Rule 8: touched is reset, except for a line that has a bag in the copy, and a line in
        // another category than its master item, so a later tag switch-off cannot remove either.
        touched: bagId !== null || inOtherCategory,
        removedByUser: false,
      };
    });

  const tripTasks = input.tripTasks
    .filter((t) => t.tripId === trip.id && isLive(t))
    .map((t) => {
      // Rule 8: a task added by hand stays touched in the copy; every other task is reset.
      // A task stored without addedByHand counts as false (SPEC.md, Records).
      const addedByHand = t.addedByHand === true;
      return {
        ...t,
        ...stamp,
        id: ctx.newId(),
        tripId: newTrip.id,
        done: false,
        touched: addedByHand,
        addedByHand,
        removedByUser: false,
      };
    });

  return { trip: newTrip, bags, tripItems, occasions, tripTasks };
}
