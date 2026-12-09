import { describe, expect, it } from 'vitest';
import { testContext } from '../test/fixture';
import { starterBags } from './bags';

describe('starter bags (SPEC.md, Bags and cabin warning)', () => {
  it('on a flying trip: On me, Cabin bag and Suitcase, in that order', () => {
    const bags = starterBags('trip-1', true, testContext());
    expect(bags.map((b) => [b.name, b.kind, b.isOnMe, b.order])).toEqual([
      ['On me', 'other', true, 1],
      ['Cabin bag', 'cabin', false, 2],
      ['Suitcase', 'hold', false, 3],
    ]);
  });

  it('on a trip that is not flying: On me and Bag', () => {
    const bags = starterBags('trip-1', false, testContext());
    expect(bags.map((b) => [b.name, b.kind, b.isOnMe, b.order])).toEqual([
      ['On me', 'other', true, 1],
      ['Bag', 'other', false, 2],
    ]);
  });

  it('gives each bag a new id, the trip id, timestamps and no deletedAt', () => {
    const bags = starterBags('trip-9', true, testContext());
    expect(new Set(bags.map((b) => b.id)).size).toBe(3);
    expect(bags.every((b) => b.tripId === 'trip-9' && b.deletedAt === null && b.createdAt === b.updatedAt)).toBe(true);
  });

  it('only On me is built in', () => {
    expect(starterBags('t', true, testContext()).filter((b) => b.isOnMe)).toHaveLength(1);
  });
});
