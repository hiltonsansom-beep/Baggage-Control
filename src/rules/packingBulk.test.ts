import { describe, expect, it } from 'vitest';
import type { Bag, Occasion, TripItem } from '../db/types';
import { packingRecords } from '../test/packingFixture';
import { LATER, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { starterBags } from './bags';
import { occasionItemFromMaster } from './occasions';
import {
  BULK_UNDO_MS,
  moveLinesToBag,
  onScreenLineIds,
  removeCategoryLines,
  removeLines,
  removeTripItem,
  selectedOnScreen,
} from './packingBulk';
import { buildPackingView, NO_PACKING_FILTER, type PackingFilter, type PackingGroup } from './packingView';

const { categories, masterItems } = packingRecords();
const [onMe, cabin, suitcase] = starterBags('trip-1', true, testContext());
const bags: Bag[] = [onMe, cabin, suitcase];

function line(masterId: string, extra: Partial<TripItem> = {}): TripItem {
  const master = masterItems.find((m) => m.id === masterId)!;
  return { ...tripItemFromMaster(master, 'trip-1', testContext()), id: `line-${masterId}`, ...extra };
}

const wedding: Occasion = {
  id: 'occasion-1',
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  tripId: 'trip-1',
  name: 'Wedding',
  date: '2027-03-03',
  time: null,
  note: '',
};
const powerBankForWedding = (extra: Partial<TripItem> = {}): TripItem => ({
  ...occasionItemFromMaster(masterItems.find((m) => m.id === 'item-power-bank')!, wedding, 'Black', testContext()),
  id: 'line-wedding-power-bank',
  ...extra,
});

/** Four lines: Power bank and Ski goggles (pack last) in Peptides and injection kit, Swim shorts, Passport. */
const lines = (): TripItem[] => [line('item-power-bank'), line('item-ski-goggles'), line('item-swim-shorts'), line('item-passport')];

const view = (mode: 'category' | 'bag', over: { items?: TripItem[]; filter?: Partial<PackingFilter>; hideTicked?: boolean; lingering?: string[] } = {}): PackingGroup[] =>
  buildPackingView({
    mode,
    flying: true,
    categories,
    masterItems,
    bags,
    items: over.items ?? lines(),
    occasions: [wedding],
    filter: { ...NO_PACKING_FILTER, ...over.filter },
    hideTicked: over.hideTicked ?? false,
    lingering: new Set(over.lingering ?? []),
  });
const ids = (...list: string[]) => new Set(list);
const names = (list: TripItem[]) => list.map((l) => l.name);

describe('what is on screen', () => {
  it('counts every line a view shows, pack-last lines included, in both views', () => {
    const everything = ['line-item-power-bank', 'line-item-ski-goggles', 'line-item-swim-shorts', 'line-item-passport'];
    expect([...onScreenLineIds(view('category'))].sort()).toEqual([...everything].sort());
    // In bag view the pack-last line sits in lastLines, below the Pack last divider.
    const bagView = view('bag');
    expect(bagView.some((g) => g.lastLines.length > 0)).toBe(true);
    expect([...onScreenLineIds(bagView)].sort()).toEqual([...everything].sort());
  });

  it.each(['category', 'bag'] as const)('select mode acts only on selected lines that are on screen: search hides the rest (%s view)', (mode) => {
    const selected = ids('line-item-swim-shorts', 'line-item-passport', 'line-item-power-bank');
    const searched = view(mode, { filter: { query: 'swim' } });
    expect([...selectedOnScreen(selected, searched)]).toEqual(['line-item-swim-shorts']);
    // The hidden selected lines are not acted on, even though they are still selected.
    const acted = removeLines(lines(), selectedOnScreen(selected, searched), LATER);
    expect(names(acted)).toEqual(['Swim shorts']);
  });

  it('a category, tag or to-buy filter hides lines from select mode too', () => {
    const everyone = new Set(lines().map((l) => l.id));
    expect(names(removeLines(lines(), selectedOnScreen(everyone, view('category', { filter: { categoryId: 'cat-docs' } })), LATER))).toEqual(['Passport']);
    expect(names(removeLines(lines(), selectedOnScreen(everyone, view('category', { filter: { tagId: 'tag-ski' } })), LATER))).toEqual(['Ski goggles']);
    const toBuy = lines().map((l) => (l.name === 'Power bank' ? { ...l, toBuy: true } : l));
    expect(names(removeLines(toBuy, selectedOnScreen(everyone, view('category', { items: toBuy, filter: { toBuy: true } })), LATER))).toEqual(['Power bank']);
  });

  it('hide-ticked hides ticked lines from select mode, unless the tick is still lingering', () => {
    const ticked = lines().map((l) => (['Passport', 'Swim shorts'].includes(l.name) ? { ...l, packed: true } : l));
    const everyone = new Set(ticked.map((l) => l.id));
    const hidden = view('category', { items: ticked, hideTicked: true });
    expect(selectedOnScreen(everyone, hidden).size).toBe(2); // Power bank and Ski goggles
    const lingering = view('category', { items: ticked, hideTicked: true, lingering: ['line-item-passport'] });
    expect(selectedOnScreen(everyone, lingering).has('line-item-passport')).toBe(true);
    expect(selectedOnScreen(everyone, lingering).has('line-item-swim-shorts')).toBe(false);
  });

  it('ignores a selected id that is not on screen at all', () => {
    expect(selectedOnScreen(ids('line-gone', 'line-item-passport'), view('category')).size).toBe(1);
  });
});

describe('Remove (rule 5)', () => {
  it('sets deletedAt and removedByUser on each selected line, and changes nothing else', () => {
    const ticked = line('item-swim-shorts', { packed: true, touched: true, quantity: 3, note: 'Navy', bagId: cabin.id, toBuy: true });
    const removed = removeLines([ticked, line('item-passport')], ids(ticked.id), LATER);
    expect(removed).toHaveLength(1);
    expect(removed[0]).toEqual({ ...ticked, deletedAt: LATER, removedByUser: true, updatedAt: LATER });
  });

  it('is the same as removing a single line', () => {
    const swim = line('item-swim-shorts');
    expect(removeLines([swim], ids(swim.id), LATER)).toEqual([removeTripItem(swim, LATER)]);
  });

  it('leaves unselected lines, and lines that were already removed, alone', () => {
    const gone = line('item-passport', { deletedAt: NOW, removedByUser: true });
    const removed = removeLines([line('item-swim-shorts'), line('item-power-bank'), gone], ids('line-item-swim-shorts', gone.id), LATER);
    expect(names(removed)).toEqual(['Swim shorts']);
  });

  it('does not change the lines it was given', () => {
    const swim = line('item-swim-shorts');
    removeLines([swim], ids(swim.id), LATER);
    expect(swim).toMatchObject({ deletedAt: null, removedByUser: false });
  });

  it('removes a selected occasion item like any other selected line', () => {
    const occasionItem = powerBankForWedding();
    expect(removeLines([occasionItem], ids(occasionItem.id), LATER)[0]).toMatchObject({ deletedAt: LATER, removedByUser: true });
  });
});

describe('Move to bag (rule 3)', () => {
  it('moves each selected line to the bag and marks it touched', () => {
    const swim = line('item-swim-shorts');
    const goggles = line('item-ski-goggles');
    expect(swim.touched).toBe(false);
    const moved = moveLinesToBag([swim, goggles, line('item-passport')], ids(swim.id, goggles.id), cabin.id, LATER);
    expect(names(moved)).toEqual(['Swim shorts', 'Ski goggles']);
    for (const m of moved) expect(m).toMatchObject({ bagId: cabin.id, touched: true, updatedAt: LATER });
  });

  it('moves to On me as readily as to any other bag', () => {
    const swim = line('item-swim-shorts', { bagId: suitcase.id });
    expect(moveLinesToBag([swim], ids(swim.id), onMe.id, LATER)[0]).toMatchObject({ bagId: onMe.id, touched: true });
  });

  it('leaves a line already in that bag as it is: not touched, not counted', () => {
    const inCabin = line('item-swim-shorts', { bagId: cabin.id });
    const elsewhere = line('item-ski-goggles', { bagId: suitcase.id });
    const moved = moveLinesToBag([inCabin, elsewhere], ids(inCabin.id, elsewhere.id), cabin.id, LATER);
    expect(names(moved)).toEqual(['Ski goggles']);
    expect(inCabin).toMatchObject({ touched: false, updatedAt: NOW });
  });

  it('changes nothing about a line but its bag, touched and updatedAt', () => {
    const before = line('item-passport', { packed: true, quantity: 2, note: 'Blue', toBuy: true });
    const [after] = moveLinesToBag([before], ids(before.id), suitcase.id, LATER);
    expect({ ...after, bagId: before.bagId, touched: before.touched, updatedAt: before.updatedAt }).toEqual(before);
  });

  it('leaves unselected lines and removed lines alone, and does not change the originals', () => {
    const removed = line('item-passport', { deletedAt: NOW, removedByUser: true });
    const swim = line('item-swim-shorts');
    const moved = moveLinesToBag([swim, line('item-power-bank'), removed], ids(swim.id, removed.id), cabin.id, LATER);
    expect(names(moved)).toEqual(['Swim shorts']);
    expect(swim.bagId).toBeNull();
  });
});

describe('removing a whole category group (rule 5)', () => {
  it('removes every line in the category, ticked or not, pack last included', () => {
    const all = [line('item-power-bank', { packed: true }), line('item-ski-goggles'), line('item-swim-shorts'), line('item-passport')];
    const { removed, leftInPlace } = removeCategoryLines(all, 'cat-peptides', LATER);
    expect(names(removed)).toEqual(['Power bank', 'Ski goggles']); // Ski goggles is pack last
    for (const r of removed) expect(r).toMatchObject({ deletedAt: LATER, removedByUser: true, updatedAt: LATER });
    expect(leftInPlace).toBe(0);
  });

  it('never removes occasion items, and counts how many it left in place', () => {
    const all = [line('item-power-bank'), powerBankForWedding(), powerBankForWedding({ id: 'line-second-occasion-power-bank' }), line('item-swim-shorts')];
    const { removed, leftInPlace } = removeCategoryLines(all, 'cat-peptides', LATER);
    expect(removed.map((r) => r.id)).toEqual(['line-item-power-bank']);
    expect(leftInPlace).toBe(2);
  });

  it('with only occasion items in the category, removes nothing', () => {
    const { removed, leftInPlace } = removeCategoryLines([powerBankForWedding()], 'cat-peptides', LATER);
    expect(removed).toEqual([]);
    expect(leftInPlace).toBe(1);
  });

  it('leaves other categories, and lines that were already removed, alone', () => {
    const already = line('item-power-bank', { deletedAt: NOW, removedByUser: true });
    const { removed, leftInPlace } = removeCategoryLines([already, line('item-swim-shorts'), line('item-passport')], 'cat-peptides', LATER);
    expect(removed).toEqual([]);
    expect(leftInPlace).toBe(0);
  });

  it('ignores search, filters and hide-ticked: it works from the trip, not the screen', () => {
    // Only Passport is on screen, but the Peptides and injection kit group is removed whole.
    const searched = view('category', { filter: { query: 'passport' } });
    expect(names(searched.flatMap((g) => g.lines))).toEqual(['Passport']);
    expect(names(removeCategoryLines(lines(), 'cat-peptides', LATER).removed)).toEqual(['Power bank', 'Ski goggles']);
  });
});

describe('the Remove button on a heading', () => {
  it('category view gives each category group its id, and Pack last none', () => {
    const groups = view('category');
    expect(groups.map((g) => [g.title, g.categoryId])).toEqual([
      ['Peptides and injection kit', 'cat-peptides'],
      ['Clothes', 'cat-clothes'],
      ['Documents', 'cat-docs'],
      ['Pack last', null],
    ]);
  });

  it('bag view groups have no category to remove', () => {
    expect(view('bag').every((g) => g.categoryId === null)).toBe(true);
  });

  it('a group of lines with no category has none either', () => {
    const orphan = line('item-swim-shorts', { categoryId: 'cat-missing' });
    expect(view('category', { items: [orphan] }).map((g) => [g.title, g.categoryId])).toEqual([['No category', null]]);
  });
});

describe('the Undo window', () => {
  it('is about 8 seconds', () => {
    expect(BULK_UNDO_MS).toBe(8000);
  });
});
