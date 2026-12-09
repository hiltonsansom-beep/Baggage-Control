import { describe, expect, it } from 'vitest';
import type { TripItem } from '../db/types';
import { fixtureRecords, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { lineText, type LineLookup } from './lineText';
import { occasionItemFromMaster } from './occasions';

const { masterItems } = fixtureRecords();
const master = (id: string) => masterItems.find((m) => m.id === id)!;
const wedding = { id: 'occ-wedding', tripId: 'trip-1', name: 'Wedding', date: '2027-07-03', time: null, note: '', createdAt: '', updatedAt: '', deletedAt: null };

const lookup: LineLookup = {
  categoryName: (id) => ({ 'cat-clothes': 'Clothes', 'cat-docs': 'Documents' })[id] ?? 'No category',
  bagName: (id) => ({ 'bag-case': 'Suitcase' })[id],
  occasionLabel: (id) => (id === 'occ-wedding' ? 'Wedding · 3 Jul 2027' : undefined),
};

const generic = (extra: Partial<TripItem> = {}): TripItem => ({ ...tripItemFromMaster(master('item-tshirt'), 'trip-1', testContext()), ...extra });
const forWedding = (extra: Partial<TripItem> = {}): TripItem => ({
  ...occasionItemFromMaster(master('item-tshirt'), wedding, 'Navy linen, Hugo Boss', testContext()),
  ...extra,
});

describe('the words under a line’s name', () => {
  it('a generic line has no description and no occasion label', () => {
    expect(lineText(generic(), 'category', lookup)).toEqual({ description: '', detail: '', occasion: '' });
    expect(lineText(generic(), 'bag', lookup).occasion).toBe('');
  });

  it('category view says which bag the line is in, and bag view says which category', () => {
    const inCase = generic({ bagId: 'bag-case' });
    expect(lineText(inCase, 'category', lookup).detail).toBe('Suitcase');
    expect(lineText(inCase, 'bag', lookup).detail).toBe('Clothes');
  });

  it('category view says nothing about the bag of an unassigned line, or of one whose bag has gone', () => {
    expect(lineText(generic(), 'category', lookup).detail).toBe('');
    expect(lineText(generic({ bagId: 'bag-gone' }), 'category', lookup).detail).toBe('');
  });

  it('adds To buy and the note after the place', () => {
    const line = generic({ bagId: 'bag-case', toBuy: true, note: 'Wool' });
    expect(lineText(line, 'category', lookup).detail).toBe('Suitcase · To buy · Wool');
    expect(lineText(line, 'bag', lookup).detail).toBe('Clothes · To buy · Wool');
  });

  it('an occasion item shows its description and the occasion name and date in category view', () => {
    expect(lineText(forWedding(), 'category', lookup)).toEqual({ description: 'Navy linen, Hugo Boss', detail: '', occasion: 'Wedding · 3 Jul 2027' });
  });

  it('an occasion item shows its description and the occasion name and date in bag view too', () => {
    expect(lineText(forWedding({ bagId: 'bag-case' }), 'bag', lookup)).toEqual({
      description: 'Navy linen, Hugo Boss',
      detail: 'Clothes',
      occasion: 'Wedding · 3 Jul 2027',
    });
  });

  it('an occasion item keeps its label alongside its bag, to-buy flag and note', () => {
    const text = lineText(forWedding({ bagId: 'bag-case', toBuy: true, note: 'Iron it' }), 'category', lookup);
    expect(text).toEqual({ description: 'Navy linen, Hugo Boss', detail: 'Suitcase · To buy · Iron it', occasion: 'Wedding · 3 Jul 2027' });
  });

  it('an occasion item whose occasion is missing shows no label rather than a wrong one', () => {
    expect(lineText(forWedding({ occasionId: 'occ-nowhere' }), 'category', lookup).occasion).toBe('');
  });

  it('an occasion item with no description shows only its label', () => {
    expect(lineText(forWedding({ occasionDescription: '' }), 'bag', lookup)).toMatchObject({ description: '', occasion: 'Wedding · 3 Jul 2027' });
  });
});
