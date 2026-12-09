import { describe, expect, it } from 'vitest';
import type { Bag, TripItem } from '../db/types';
import { fixtureRecords, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { bagWarningCount, hasCabinWarning } from './cabin';

const { masterItems } = fixtureRecords();
const master = (id: string) => masterItems.find((m) => m.id === id)!;

const bag = (id: string, kind: Bag['kind'], extra: Partial<Bag> = {}): Bag => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  tripId: 'trip-1',
  name: id,
  kind,
  isOnMe: false,
  order: 1,
  ...extra,
});
const line = (masterId: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...tripItemFromMaster(master(masterId), 'trip-1', testContext()),
  id: `line-${masterId}`,
  ...extra,
});

const bags = [bag('cabin', 'cabin'), bag('suitcase', 'hold'), bag('day', 'other'), bag('gone', 'hold', { deletedAt: NOW })];

describe('cabin warning (SPEC.md, Bags and cabin warning)', () => {
  it('warns about a keep-in-cabin line in a hold bag on a flying trip', () => {
    expect(hasCabinWarning(true, line('item-passport', { bagId: 'suitcase' }), bags)).toBe(true);
  });

  it('does not warn when the trip is not flying', () => {
    expect(hasCabinWarning(false, line('item-passport', { bagId: 'suitcase' }), bags)).toBe(false);
  });

  it.each([
    ['a cabin bag', 'cabin'],
    ['an other bag', 'day'],
    ['no bag', null],
    ['a bag that has been deleted', 'gone'],
    ['a bag that does not exist', 'nowhere'],
  ])('does not warn for a keep-in-cabin line in %s', (_label, bagId) => {
    expect(hasCabinWarning(true, line('item-passport', { bagId }), bags)).toBe(false);
  });

  it('does not warn about a line that is not keep-in-cabin, even in a hold bag', () => {
    expect(hasCabinWarning(true, line('item-tshirt', { bagId: 'suitcase' }), bags)).toBe(false);
  });

  it('uses the keep-in-cabin flag copied onto the trip line (rule 2), not the master item', () => {
    expect(hasCabinWarning(true, line('item-tshirt', { bagId: 'suitcase', keepInCabin: true }), bags)).toBe(true);
    expect(hasCabinWarning(true, line('item-passport', { bagId: 'suitcase', keepInCabin: false }), bags)).toBe(false);
  });
});

describe('warning count on a bag', () => {
  const items = [
    line('item-passport', { bagId: 'suitcase' }),
    line('item-boarding-pass', { bagId: 'suitcase', packed: true }),
    line('item-tshirt', { bagId: 'suitcase' }),
    line('item-ski-socks', { bagId: 'suitcase', keepInCabin: true, deletedAt: NOW }),
    line('item-sunglasses', { bagId: 'cabin', keepInCabin: true }),
  ];

  it('counts keep-in-cabin lines in a hold bag, ticked ones included', () => {
    expect(bagWarningCount(true, bags[1], items)).toBe(2);
  });

  it('ignores lines that have been removed from the trip', () => {
    expect(bagWarningCount(true, bags[1], [items[3]])).toBe(0);
  });

  it('is zero for cabin and other bags', () => {
    expect(bagWarningCount(true, bags[0], items)).toBe(0);
    expect(bagWarningCount(true, bags[2], items)).toBe(0);
  });

  it('is zero when the trip is not flying', () => {
    expect(bagWarningCount(false, bags[1], items)).toBe(0);
  });
});
