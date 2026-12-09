import { describe, expect, it } from 'vitest';
import type { Bag, TripItem } from '../db/types';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { starterBags } from './bags';
import { describeFlyingOffer, FLIGHT_BAGS, flightBagRecords, flyingOffer } from './flyingBags';

const { masterItems } = fixtureRecords();
const line = (masterId: string, bagId: string | null, extra: Partial<TripItem> = {}): TripItem => ({
  ...tripItemFromMaster(masterItems.find((m) => m.id === masterId)!, 'trip-1', testContext()),
  id: `line-${masterId}`,
  bagId,
  ...extra,
});

// A trip that was flying: On me, Cabin bag, Suitcase. A trip that was not: On me, Bag.
const [onMe, cabin, suitcase] = starterBags('trip-1', true, testContext());
const [, plainBag] = starterBags('trip-1', false, testContext());
const kinds = (offer: ReturnType<typeof flyingOffer>) => offer && offer.bags.map((b) => b.kind);

describe('rule 15: flying turned on', () => {
  it('offers a Cabin bag and a Suitcase when the trip has neither', () => {
    const offer = flyingOffer(false, true, [onMe, plainBag], []);
    expect(offer).toEqual({ direction: 'add', bags: [...FLIGHT_BAGS] });
    expect(offer?.bags).toEqual([
      { name: 'Cabin bag', kind: 'cabin' },
      { name: 'Suitcase', kind: 'hold' },
    ]);
  });

  it('adds only the kinds the trip does not already have', () => {
    expect(kinds(flyingOffer(false, true, [onMe, cabin], []))).toEqual(['hold']);
    expect(kinds(flyingOffer(false, true, [onMe, suitcase], []))).toEqual(['cabin']);
  });

  it('offers nothing when the trip already has both kinds', () => {
    expect(flyingOffer(false, true, [onMe, cabin, suitcase], [])).toBeNull();
  });

  it('a bag of the right kind counts whatever it is called', () => {
    const renamed: Bag = { ...suitcase, name: 'Big blue case' };
    expect(kinds(flyingOffer(false, true, [onMe, renamed], []))).toEqual(['cabin']);
  });

  it('a deleted bag does not count as one the trip has', () => {
    const deleted: Bag = { ...cabin, deletedAt: NOW };
    expect(kinds(flyingOffer(false, true, [onMe, deleted, suitcase], []))).toEqual(['cabin']);
  });

  it('builds the bags at the end of the trip’s list, in order, with the offered names and kinds', () => {
    const offer = flyingOffer(false, true, [onMe, plainBag], []);
    if (offer?.direction !== 'add') throw new Error('expected an add offer');
    const made = flightBagRecords('trip-1', offer.bags, [onMe, plainBag], testContext(LATER));
    expect(made.map((b) => [b.name, b.kind, b.order, b.isOnMe, b.tripId])).toEqual([
      ['Cabin bag', 'cabin', 3, false, 'trip-1'],
      ['Suitcase', 'hold', 4, false, 'trip-1'],
    ]);
    expect(new Set(made.map((b) => b.id)).size).toBe(2);
  });
});

describe('rule 15: flying turned off', () => {
  it('offers to remove the cabin and hold bags that have no items', () => {
    const offer = flyingOffer(true, false, [onMe, cabin, suitcase], []);
    expect(offer?.direction).toBe('remove');
    expect(offer?.bags.map((b) => b.name)).toEqual(['Cabin bag', 'Suitcase']);
  });

  it('never offers a bag that has items in it', () => {
    const offer = flyingOffer(true, false, [onMe, cabin, suitcase], [line('item-passport', cabin.id)]);
    expect(offer?.bags.map((b) => b.name)).toEqual(['Suitcase']);
  });

  it('offers nothing when every cabin and hold bag has items', () => {
    const items = [line('item-passport', cabin.id), line('item-tshirt', suitcase.id)];
    expect(flyingOffer(true, false, [onMe, cabin, suitcase], items)).toBeNull();
  });

  it('lines removed from the trip do not count as items in a bag', () => {
    const removed = line('item-passport', cabin.id, { deletedAt: NOW, removedByUser: true });
    expect(flyingOffer(true, false, [onMe, cabin], [removed])?.bags.map((b) => b.name)).toEqual(['Cabin bag']);
  });

  it('never offers On me, even when its kind has been changed to cabin or hold', () => {
    const odd: Bag = { ...onMe, kind: 'hold' };
    expect(flyingOffer(true, false, [odd], [])).toBeNull();
  });

  it('never offers other bags, whatever they are called', () => {
    const named: Bag = { ...plainBag, name: 'Suitcase' };
    expect(flyingOffer(true, false, [onMe, named], [])).toBeNull();
  });

  it('does not offer bags that are already deleted', () => {
    const deleted: Bag = { ...cabin, deletedAt: NOW };
    expect(flyingOffer(true, false, [onMe, deleted], [])).toBeNull();
  });
});

describe('rule 15: no change to the switch', () => {
  it.each([true, false])('makes no offer when flying stays %s', (flying) => {
    expect(flyingOffer(flying, flying, [onMe], [])).toBeNull();
  });
});

describe('the notice after an offer is accepted', () => {
  it('names the bags', () => {
    expect(describeFlyingOffer('add', ['Cabin bag', 'Suitcase'])).toBe('Added Cabin bag and Suitcase.');
    expect(describeFlyingOffer('add', ['Suitcase'])).toBe('Added Suitcase.');
    expect(describeFlyingOffer('remove', ['Cabin bag', 'Suitcase'])).toBe('Removed Cabin bag and Suitcase.');
  });
});
