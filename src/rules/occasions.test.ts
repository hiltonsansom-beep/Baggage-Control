import { describe, expect, it } from 'vitest';
import type { Occasion, TripItem } from '../db/types';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import {
  compareOccasions,
  deleteOccasionRecords,
  draftFromOccasion,
  emptyOccasionDraft,
  MAX_OCCASION_NAME_LENGTH,
  newOccasion,
  occasionItemFromMaster,
  occasionItemsOf,
  occasionDateWarning,
  occasionOneOffItem,
  sortOccasions,
  updateOccasion,
  validateOccasionDraft,
} from './occasions';

const { masterItems } = fixtureRecords();
const master = (id: string) => masterItems.find((m) => m.id === id)!;

const occasion = (id: string, name: string, date: string, time: string | null = null, extra: Partial<Occasion> = {}): Occasion => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  tripId: 'trip-1',
  name,
  date,
  time,
  note: '',
  ...extra,
});
const wedding = occasion('occ-wedding', 'Wedding', '2027-07-03', '15:00');

const generic = (masterId: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...tripItemFromMaster(master(masterId), 'trip-1', testContext()),
  id: `line-${masterId}`,
  ...extra,
});

describe('the occasion form', () => {
  const good = { name: 'Wedding', date: '2027-07-03', time: '15:00', note: 'Garden' };

  it('needs a name, up to 60 characters', () => {
    expect(validateOccasionDraft(good)).toBeNull();
    expect(validateOccasionDraft({ ...good, name: '   ' })).toBe('Give the occasion a name.');
    expect(validateOccasionDraft({ ...good, name: 'x'.repeat(MAX_OCCASION_NAME_LENGTH) })).toBeNull();
    expect(validateOccasionDraft({ ...good, name: 'x'.repeat(MAX_OCCASION_NAME_LENGTH + 1) })).toMatch(/60 characters/);
  });

  it('needs a real date', () => {
    expect(validateOccasionDraft({ ...good, date: '' })).toBe('Choose a date.');
    expect(validateOccasionDraft({ ...good, date: '2027-02-30' })).toBe('Choose a date.');
  });

  it('the time is optional, but when given it must be HH:MM', () => {
    expect(validateOccasionDraft({ ...good, time: '' })).toBeNull();
    expect(validateOccasionDraft({ ...good, time: '00:00' })).toBeNull();
    expect(validateOccasionDraft({ ...good, time: '23:59' })).toBeNull();
    for (const bad of ['24:00', '7:30', '12:60', 'noon', '12:5']) {
      expect(validateOccasionDraft({ ...good, time: bad })).toBe('Choose a time, or clear it.');
    }
  });

  it('starts empty on a given date, and reads back from an occasion', () => {
    expect(emptyOccasionDraft('2027-07-01')).toEqual({ name: '', date: '2027-07-01', time: '', note: '' });
    expect(draftFromOccasion(wedding)).toEqual({ name: 'Wedding', date: '2027-07-03', time: '15:00', note: '' });
    expect(draftFromOccasion(occasion('o', 'Dinner', '2027-07-04')).time).toBe('');
  });
});

describe('adding and editing an occasion', () => {
  it('makes a record with trimmed text, and null for no time', () => {
    const made = newOccasion('trip-9', { name: ' Dinner ', date: '2027-07-04', time: '', note: ' Black tie ' }, testContext(LATER));
    expect(made).toEqual({
      id: 'new-1',
      createdAt: LATER,
      updatedAt: LATER,
      deletedAt: null,
      tripId: 'trip-9',
      name: 'Dinner',
      date: '2027-07-04',
      time: null,
      note: 'Black tie',
    });
  });

  it('keeps a time when one is given', () => {
    expect(newOccasion('t', { name: 'Dinner', date: '2027-07-04', time: '19:30', note: '' }, testContext()).time).toBe('19:30');
  });

  it('editing changes the fields and stamps updatedAt', () => {
    const next = updateOccasion(wedding, { name: 'Wedding ceremony', date: '2027-07-04', time: '', note: 'Garden' }, LATER);
    expect(next).toMatchObject({ name: 'Wedding ceremony', date: '2027-07-04', time: null, note: 'Garden', updatedAt: LATER, id: wedding.id });
  });

  it('editing with nothing changed returns the same occasion, so no write is needed', () => {
    expect(updateOccasion(wedding, draftFromOccasion(wedding), LATER)).toBe(wedding);
    expect(updateOccasion(wedding, { ...draftFromOccasion(wedding), name: '  Wedding ' }, LATER)).toBe(wedding);
  });
});

describe('the order occasions are listed in', () => {
  it('goes by date, then by time, then by name', () => {
    const list = sortOccasions([
      occasion('d', 'Dinner', '2027-07-04', '19:00'),
      occasion('b', 'Brunch', '2027-07-04', '10:00'),
      occasion('w', 'Wedding', '2027-07-03', '15:00'),
      occasion('a', 'Arrival', '2027-07-01'),
      occasion('z', 'Zumba', '2027-07-04', '19:00'),
    ]);
    expect(list.map((o) => o.name)).toEqual(['Arrival', 'Wedding', 'Brunch', 'Dinner', 'Zumba']);
  });

  it('puts an occasion with no time after the timed ones on the same date', () => {
    const list = sortOccasions([occasion('n', 'All day', '2027-07-04'), occasion('t', 'Late', '2027-07-04', '23:30'), occasion('e', 'Early', '2027-07-04', '00:15')]);
    expect(list.map((o) => o.name)).toEqual(['Early', 'Late', 'All day']);
  });

  it('is steady when everything ties, and does not change the input', () => {
    const input = [occasion('b', 'Same', '2027-07-04', '10:00'), occasion('a', 'Same', '2027-07-04', '10:00')];
    expect(sortOccasions(input).map((o) => o.id)).toEqual(['a', 'b']);
    expect(input.map((o) => o.id)).toEqual(['b', 'a']);
    expect(compareOccasions(input[0], input[1])).toBeGreaterThan(0);
  });

  it('leaves out deleted occasions', () => {
    expect(sortOccasions([wedding, occasion('x', 'Gone', '2027-07-01', null, { deletedAt: NOW })]).map((o) => o.name)).toEqual(['Wedding']);
  });
});

describe('rule 7: occasion items made from a master item', () => {
  it('is a new line linked to the occasion, with the description, quantity 1 and no bag', () => {
    const item = occasionItemFromMaster(master('item-tshirt'), wedding, '  Navy linen, Hugo Boss ', testContext(LATER));
    expect(item).toMatchObject({
      tripId: 'trip-1',
      masterItemId: 'item-tshirt',
      occasionId: 'occ-wedding',
      occasionDescription: 'Navy linen, Hugo Boss',
      quantity: 1,
      bagId: null,
      packed: false,
      toBuy: false,
      note: '',
      removedByUser: false,
      deletedAt: null,
      createdAt: LATER,
    });
  });

  it('copies name, category, pack last and keep in cabin from the master item (rule 2)', () => {
    expect(occasionItemFromMaster(master('item-passport'), wedding, '', testContext())).toMatchObject({
      name: 'Passport',
      categoryId: 'cat-docs',
      keepInCabin: true,
      packLast: false,
    });
    expect(occasionItemFromMaster(master('item-toothbrush'), wedding, '', testContext())).toMatchObject({ name: 'Toothbrush', packLast: true });
  });

  it('is touched from the start, since it was added by hand (rule 3)', () => {
    expect(occasionItemFromMaster(master('item-tshirt'), wedding, '', testContext()).touched).toBe(true);
  });

  it('may have an empty description', () => {
    expect(occasionItemFromMaster(master('item-tshirt'), wedding, '   ', testContext()).occasionDescription).toBe('');
  });

  it('leaves the generic line for the same master item alone, and is a separate line from it', () => {
    const shirt = generic('item-tshirt', { quantity: 3 });
    const forWedding = occasionItemFromMaster(master('item-tshirt'), wedding, 'Navy', testContext());
    expect(forWedding.id).not.toBe(shirt.id);
    expect(shirt).toMatchObject({ quantity: 3, occasionId: null, occasionDescription: '' });
    expect(forWedding).toMatchObject({ quantity: 1, occasionId: 'occ-wedding' });
  });

  it('two items of the same type for one occasion are two lines, each with its own description', () => {
    const ctx = testContext();
    const a = occasionItemFromMaster(master('item-tshirt'), wedding, 'Navy linen', ctx);
    const b = occasionItemFromMaster(master('item-tshirt'), wedding, 'White cotton', ctx);
    expect(a.id).not.toBe(b.id);
    expect([a.occasionDescription, b.occasionDescription]).toEqual(['Navy linen', 'White cotton']);
  });
});

describe('rule 7: occasion items that are one-offs', () => {
  it('has no master item, the chosen name and category, and the description', () => {
    const item = occasionOneOffItem(wedding, ' Fascinator ', 'cat-clothes', ' Sage green ', testContext(LATER));
    expect(item).toMatchObject({
      tripId: 'trip-1',
      masterItemId: null,
      name: 'Fascinator',
      categoryId: 'cat-clothes',
      occasionId: 'occ-wedding',
      occasionDescription: 'Sage green',
      quantity: 1,
      bagId: null,
      packLast: false,
      keepInCabin: false,
      touched: true,
      deletedAt: null,
    });
  });
});

describe('an occasion’s items', () => {
  const items = [
    generic('item-tshirt'),
    occasionItemFromMaster(master('item-tshirt'), wedding, 'White cotton', { ...testContext(), newId: () => 'w2' }),
    occasionItemFromMaster(master('item-tshirt'), wedding, 'Navy linen', { ...testContext(), newId: () => 'w1' }),
    occasionOneOffItem(wedding, 'Fascinator', 'cat-clothes', 'Sage', { ...testContext(), newId: () => 'w3' }),
    occasionItemFromMaster(master('item-tshirt'), occasion('occ-other', 'Dinner', '2027-07-04'), 'Cream', { ...testContext(), newId: () => 'o1' }),
    { ...occasionItemFromMaster(master('item-swimsuit'), wedding, 'Red', { ...testContext(), newId: () => 'w4' }), deletedAt: NOW },
  ];

  it('are the live lines of that occasion, by name then description, and never the generic lines', () => {
    expect(occasionItemsOf('occ-wedding', items).map((i) => `${i.name}: ${i.occasionDescription}`)).toEqual([
      'Fascinator: Sage',
      'T-shirt: Navy linen',
      'T-shirt: White cotton',
    ]);
  });

  it('is empty for an occasion with no items', () => {
    expect(occasionItemsOf('occ-empty', items)).toEqual([]);
  });
});

describe('rule 16: deleting an occasion', () => {
  const mine = (id: string, extra: Partial<TripItem> = {}) => ({
    ...occasionItemFromMaster(master('item-tshirt'), wedding, id, { ...testContext(), newId: () => id }),
    ...extra,
  });
  const items = [
    mine('shirt'),
    mine('hat', { packed: true, bagId: 'bag-1' }),
    mine('removed', { deletedAt: NOW, removedByUser: true }),
    { ...occasionItemFromMaster(master('item-tshirt'), occasion('occ-other', 'Dinner', '2027-07-04'), 'cream', testContext()), id: 'dinner-shirt' },
    generic('item-tshirt'),
    mine('elsewhere', { tripId: 'trip-2' }),
  ];

  it('sets deletedAt on the occasion', () => {
    const result = deleteOccasionRecords(wedding, items, LATER);
    expect(result.occasion).toEqual({ ...wedding, deletedAt: LATER, updatedAt: LATER });
  });

  it('sets deletedAt on all its occasion items that are still on the trip, and changes nothing else on them', () => {
    const result = deleteOccasionRecords(wedding, items, LATER);
    expect(result.items.map((i) => i.id).sort()).toEqual(['hat', 'shirt']);
    expect(result.items.every((i) => i.deletedAt === LATER && i.updatedAt === LATER)).toBe(true);
    expect(result.items.find((i) => i.id === 'hat')).toMatchObject({ packed: true, bagId: 'bag-1', occasionId: 'occ-wedding' });
  });

  it('leaves items already removed alone, so they keep their original deletedAt', () => {
    expect(deleteOccasionRecords(wedding, items, LATER).items.map((i) => i.id)).not.toContain('removed');
  });

  it('does not touch another occasion’s items, the generic lines, or lines on another trip', () => {
    const ids = deleteOccasionRecords(wedding, items, LATER).items.map((i) => i.id);
    expect(ids).not.toContain('dinner-shirt');
    expect(ids).not.toContain('line-item-tshirt');
    expect(ids).not.toContain('elsewhere');
  });

  it('an occasion with no items just deletes the occasion', () => {
    const result = deleteOccasionRecords(occasion('occ-empty', 'Quiet', '2027-07-05'), items, LATER);
    expect(result.occasion.deletedAt).toBe(LATER);
    expect(result.items).toEqual([]);
  });

  it('keeps the original deletedAt of an occasion that was already deleted', () => {
    const gone = { ...wedding, deletedAt: NOW };
    expect(deleteOccasionRecords(gone, items, LATER).occasion).toBe(gone);
  });

  it('does not change the records it was given', () => {
    deleteOccasionRecords(wedding, items, LATER);
    expect(wedding.deletedAt).toBeNull();
    expect(items[0].deletedAt).toBeNull();
  });
});

describe('rule 17: occasion date warning', () => {
  const trip = { startDate: '2027-07-01', endDate: '2027-07-08' };

  it('warns when the date is before the trip starts', () => {
    expect(occasionDateWarning('2027-06-30', trip)).toBe('before-start');
    expect(occasionDateWarning('2026-12-31', trip)).toBe('before-start');
  });

  it('warns when the date is after the trip ends', () => {
    expect(occasionDateWarning('2027-07-09', trip)).toBe('after-end');
    expect(occasionDateWarning('2028-01-01', trip)).toBe('after-end');
  });

  it('does not warn for a date inside the trip, the start and end dates included', () => {
    expect(occasionDateWarning('2027-07-01', trip)).toBeNull();
    expect(occasionDateWarning('2027-07-03', trip)).toBeNull();
    expect(occasionDateWarning('2027-07-08', trip)).toBeNull();
  });

  it('works for a one-day trip', () => {
    const oneDay = { startDate: '2027-07-01', endDate: '2027-07-01' };
    expect(occasionDateWarning('2027-07-01', oneDay)).toBeNull();
    expect(occasionDateWarning('2027-06-30', oneDay)).toBe('before-start');
    expect(occasionDateWarning('2027-07-02', oneDay)).toBe('after-end');
  });

  it('follows the trip’s dates: the same occasion date gains and loses the warning as they change', () => {
    expect(occasionDateWarning('2027-07-10', trip)).toBe('after-end');
    expect(occasionDateWarning('2027-07-10', { ...trip, endDate: '2027-07-12' })).toBeNull();
    expect(occasionDateWarning('2027-07-10', { startDate: '2027-07-11', endDate: '2027-07-18' })).toBe('before-start');
  });

  it('gives no warning for a date that is not a valid date, since the form’s own check handles that', () => {
    expect(occasionDateWarning('', trip)).toBeNull();
    expect(occasionDateWarning('2027-02-30', trip)).toBeNull();
  });

  it('never blocks saving: a date outside the trip still passes the form check', () => {
    expect(validateOccasionDraft({ name: 'Wedding', date: '2028-01-01', time: '', note: '' })).toBeNull();
  });
});
