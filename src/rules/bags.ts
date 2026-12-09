// SPEC.md, Bags and cabin warning: the bags a new trip starts with.
import type { Bag } from '../db/types';
import type { RuleContext } from './context';

/**
 * Always On me (kind other, isOnMe). When flying, also Cabin bag (cabin) and
 * Suitcase (hold). When not flying, also Bag (other). Switches changed later
 * do not change bags (rule 4), so this is only used when a trip is created.
 */
export function starterBags(tripId: string, flying: boolean, ctx: RuleContext): Bag[] {
  const make = (name: string, kind: Bag['kind'], isOnMe: boolean, order: number): Bag => ({
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    name,
    kind,
    isOnMe,
    order,
  });
  return flying
    ? [make('On me', 'other', true, 1), make('Cabin bag', 'cabin', false, 2), make('Suitcase', 'hold', false, 3)]
    : [make('On me', 'other', true, 1), make('Bag', 'other', false, 2)];
}
