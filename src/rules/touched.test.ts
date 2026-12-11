import { describe, expect, it } from 'vitest';
import type { TripItem, TripTask } from '../db/types';
import { fixtureRecords, LATER, testContext } from '../test/fixture';
import { tripItemFromMaster, tripTaskFromTemplate } from './autofill';
import { updateTripItem, updateTripTask } from './touched';

const { masterItems, taskTemplates } = fixtureRecords();

function freshItem(): TripItem {
  return tripItemFromMaster(masterItems[0], 'trip-1', testContext());
}
function freshTask(): TripTask {
  return tripTaskFromTemplate(taskTemplates[0], 'trip-1', testContext());
}

describe('rule 3: touched trip items', () => {
  it('becomes touched when ticked', () => {
    const item = updateTripItem(freshItem(), { packed: true }, LATER);
    expect(item.packed).toBe(true);
    expect(item.touched).toBe(true);
    expect(item.updatedAt).toBe(LATER);
  });

  it.each([
    ['quantity', { quantity: 3 }],
    ['bag', { bagId: 'bag-1' }],
    ['category', { categoryId: 'cat-docs' }],
    ['name, on a one-off line (rule 25)', { name: 'A different name' }],
    ['note', { note: 'The blue one' }],
    ['to-buy flag', { toBuy: true }],
  ])('becomes touched when its %s changes', (_label, patch) => {
    expect(updateTripItem(freshItem(), patch, LATER).touched).toBe(true);
  });

  it('a one-off line that is renamed becomes touched, even when it was not before, and is rewritten', () => {
    const oneOff: TripItem = { ...freshItem(), masterItemId: null, name: 'Test one-off', touched: false };
    const renamed = updateTripItem(oneOff, { name: 'Renamed one-off' }, LATER);
    expect(renamed).toMatchObject({ name: 'Renamed one-off', touched: true, updatedAt: LATER });
  });

  it('is not touched, and not rewritten, when the name is set to what it already is', () => {
    const oneOff: TripItem = { ...freshItem(), masterItemId: null, name: 'Test one-off', touched: false };
    expect(updateTripItem(oneOff, { name: 'Test one-off' }, LATER)).toBe(oneOff);
  });

  it('is not touched by changes to other fields', () => {
    const item = updateTripItem(freshItem(), { occasionDescription: 'Navy, linen' }, LATER);
    expect(item.occasionDescription).toBe('Navy, linen');
    expect(item.touched).toBe(false);
    expect(item.updatedAt).toBe(LATER);
  });

  it('is not touched, and not rewritten, when a value is set to what it already is', () => {
    const before = freshItem();
    const after = updateTripItem(before, { quantity: 1, note: '', toBuy: false, packed: false }, LATER);
    expect(after).toBe(before);
  });

  it('stays touched after the change is undone', () => {
    const ticked = updateTripItem(freshItem(), { packed: true }, LATER);
    const unticked = updateTripItem(ticked, { packed: false }, LATER);
    expect(unticked.packed).toBe(false);
    expect(unticked.touched).toBe(true);
  });
});

describe('rule 3: touched trip tasks', () => {
  it('becomes touched when ticked', () => {
    expect(updateTripTask(freshTask(), { done: true }, LATER).touched).toBe(true);
  });

  it('becomes touched when renamed', () => {
    const task = updateTripTask(freshTask(), { name: 'Water the plants and the cat' }, LATER);
    expect(task.touched).toBe(true);
    expect(task.updatedAt).toBe(LATER);
  });

  it('is not touched by a change of order', () => {
    expect(updateTripTask(freshTask(), { order: 9 }, LATER).touched).toBe(false);
  });
});
