import { describe, expect, it } from 'vitest';
import type { Bag, TripItem } from '../db/types';
import { fixtureRecords, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { starterBags } from './bags';
import {
  buildPackingView,
  isFilteringPacking,
  NO_PACKING_FILTER,
  type PackingFilter,
  type PackingGroup,
  type PackingViewInput,
} from './packingView';
import { packedCount } from './progress';

const { categories, masterItems } = fixtureRecords();
const [onMe, cabin, suitcase] = starterBags('trip-1', true, testContext());
const bags: Bag[] = [onMe, cabin, suitcase];

function line(masterId: string, extra: Partial<TripItem> = {}): TripItem {
  const master = masterItems.find((m) => m.id === masterId)!;
  return { ...tripItemFromMaster(master, 'trip-1', testContext()), id: `line-${masterId}`, ...extra };
}
function oneOff(name: string, extra: Partial<TripItem> = {}): TripItem {
  return { ...line('item-tshirt'), id: `oneoff-${name}`, masterItemId: null, name, ...extra };
}

/** A small flying trip: six lines across three categories, one of them pack-last. */
function items(): TripItem[] {
  return [
    line('item-tshirt'),
    line('item-ski-socks'),
    line('item-sunglasses'),
    line('item-toothbrush'), // pack last, Wash bag
    line('item-passport'), // keep in cabin, Documents
    line('item-boarding-pass'), // keep in cabin, Documents
  ];
}

const view = (over: Partial<PackingViewInput> = {}): PackingGroup[] =>
  buildPackingView({
    mode: 'category',
    flying: true,
    categories,
    masterItems,
    bags,
    items: items(),
    filter: NO_PACKING_FILTER,
    hideTicked: false,
    lingering: new Set(),
    ...over,
  });
const bagView = (over: Partial<PackingViewInput> = {}) => view({ mode: 'bag', ...over });
const filter = (f: Partial<PackingFilter>): PackingFilter => ({ ...NO_PACKING_FILTER, ...f });
const names = (lines: TripItem[]) => lines.map((l) => l.name);
const titles = (groups: PackingGroup[]) => groups.map((g) => g.title);
const group = (groups: PackingGroup[], title: string) => groups.find((g) => g.title === title)!;

describe('category view', () => {
  it('groups in category order, with master item order inside each group', () => {
    const groups = view();
    expect(titles(groups)).toEqual(['Clothes', 'Documents', 'Pack last']);
    expect(names(groups[0].lines)).toEqual(['T-shirt', 'Ski socks', 'Sunglasses']);
    expect(names(groups[1].lines)).toEqual(['Passport', 'Boarding pass']);
  });

  it('puts pack-last lines in their own group at the end, and takes them out of their category (rule 10)', () => {
    const groups = view();
    expect(groups.at(-1)).toMatchObject({ title: 'Pack last', total: 1 });
    expect(names(groups.at(-1)!.lines)).toEqual(['Toothbrush']);
    // Wash bag held only the toothbrush, so it has no group of its own.
    expect(titles(groups)).not.toContain('Wash bag');
  });

  it('orders the pack-last group by category, then master item order', () => {
    const teeLast = items().map((i) => (i.name === 'T-shirt' ? { ...i, packLast: true } : i));
    const groups = view({ items: teeLast });
    // T-shirt is in Clothes and the toothbrush in Wash bag, so Clothes comes first.
    expect(names(groups.at(-1)!.lines)).toEqual(['T-shirt', 'Toothbrush']);
    expect(names(groups[0].lines)).toEqual(['Ski socks', 'Sunglasses']);
  });

  it('has no divider lines: pack-last lines are never split off inside a group', () => {
    expect(view().every((g) => g.lastLines.length === 0)).toBe(true);
  });

  it('puts one-off lines at the end of their category, in alphabetical order', () => {
    const groups = view({ items: [...items(), oneOff('Zip bag'), oneOff('Beach tent')] });
    expect(names(groups[0].lines)).toEqual(['T-shirt', 'Ski socks', 'Sunglasses', 'Beach tent', 'Zip bag']);
  });

  it('ignores lines that have been removed from the trip', () => {
    const groups = view({ items: [...items(), line('item-swimsuit', { deletedAt: NOW })] });
    expect(names(groups[0].lines)).not.toContain('Swimsuit');
    expect(groups[0].total).toBe(3);
  });

  it('shows nothing for a trip with no lines', () => {
    expect(view({ items: [] })).toEqual([]);
  });
});

describe('bag view', () => {
  const placed = (): TripItem[] => [
    line('item-passport', { bagId: cabin.id }),
    line('item-boarding-pass', { bagId: cabin.id }),
    line('item-tshirt', { bagId: suitcase.id }),
    line('item-ski-socks', { bagId: suitcase.id }),
    line('item-toothbrush', { bagId: suitcase.id }), // pack last
    line('item-sunglasses'), // no bag
  ];

  it('shows Unassigned first, then each bag in bag order, and leaves out bags with no lines', () => {
    expect(titles(bagView({ items: placed() }))).toEqual(['Unassigned', 'Cabin bag', 'Suitcase']);
  });

  it('follows the order field of the bags, not the order they are passed in', () => {
    expect(titles(bagView({ items: placed(), bags: [suitcase, cabin, onMe] }))).toEqual(['Unassigned', 'Cabin bag', 'Suitcase']);
    expect(titles(bagView({ items: placed(), bags: [{ ...cabin, order: 9 }, suitcase, onMe] }))).toEqual([
      'Unassigned',
      'Suitcase',
      'Cabin bag',
    ]);
  });

  it('puts pack-last lines at the bottom of their bag, under the divider (rule 10)', () => {
    const groups = bagView({ items: placed() });
    const suit = group(groups, 'Suitcase');
    expect(names(suit.lines)).toEqual(['T-shirt', 'Ski socks']);
    expect(names(suit.lastLines)).toEqual(['Toothbrush']);
    expect(group(groups, 'Cabin bag').lastLines).toEqual([]);
  });

  it('puts lines with no bag in Unassigned at the top (rule 11), with their pack-last lines under the divider', () => {
    const groups = bagView({ items: [...placed(), line('item-toothbrush', { id: 'spare-brush', bagId: null })] });
    expect(groups[0].title).toBe('Unassigned');
    expect(names(groups[0].lines)).toEqual(['Sunglasses']);
    expect(names(groups[0].lastLines)).toEqual(['Toothbrush']);
  });

  it('treats a line whose bag has been deleted or is missing as unassigned, so it never vanishes', () => {
    const gone = line('item-umbrella', { bagId: 'bag-that-was-deleted' });
    const deletedBag: Bag = { ...suitcase, id: 'bag-deleted', deletedAt: NOW };
    const inDeletedBag = line('item-swimsuit', { bagId: 'bag-deleted' });
    const groups = bagView({ items: [...placed(), gone, inDeletedBag], bags: [...bags, deletedBag] });
    expect(names(groups[0].lines)).toEqual(['Sunglasses', 'Swimsuit', 'Umbrella']);
  });

  it('keeps the same order inside a bag as category view: category order, then master item order, one-offs last', () => {
    const groups = bagView({
      items: [oneOff('Beach tent', { bagId: suitcase.id }), ...placed().filter((i) => i.bagId === suitcase.id), line('item-passport', { id: 'p2', bagId: suitcase.id })],
    });
    expect(names(group(groups, 'Suitcase').lines)).toEqual(['T-shirt', 'Ski socks', 'Beach tent', 'Passport']);
  });

  it('shows no bag that holds only removed lines', () => {
    const groups = bagView({ items: [line('item-tshirt', { bagId: suitcase.id, deletedAt: NOW })] });
    expect(groups).toEqual([]);
  });
});

describe('ticking, counts and hide-ticked', () => {
  const ticked = (): TripItem[] =>
    items().map((i) => (['T-shirt', 'Ski socks', 'Passport'].includes(i.name) ? { ...i, packed: true, touched: true } : i));

  it('counts ticked lines over all lines in each group', () => {
    const groups = view({ items: ticked() });
    expect([groups[0].packed, groups[0].total]).toEqual([2, 3]); // Clothes
    expect([groups[1].packed, groups[1].total]).toEqual([1, 2]); // Documents
    expect([groups[2].packed, groups[2].total]).toEqual([0, 1]); // Pack last
  });

  it('shows ticked lines where they are when hide-ticked is off', () => {
    expect(names(view({ items: ticked() })[0].lines)).toEqual(['T-shirt', 'Ski socks', 'Sunglasses']);
  });

  it('hides ticked lines in category view, with counts still showing full totals', () => {
    const groups = view({ items: ticked(), hideTicked: true });
    expect(names(groups[0].lines)).toEqual(['Sunglasses']);
    expect([groups[0].packed, groups[0].total]).toEqual([2, 3]);
    expect(names(groups[1].lines)).toEqual(['Boarding pass']);
    expect([groups[1].packed, groups[1].total]).toEqual([1, 2]);
  });

  it('hides ticked lines in bag view too, pack-last lines included, with counts still showing full totals', () => {
    const all = ticked().map((i) => ({ ...i, bagId: suitcase.id })).map((i) => (i.name === 'Toothbrush' ? { ...i, packed: true } : i));
    const suit = group(bagView({ items: all, hideTicked: true }), 'Suitcase');
    expect(names(suit.lines)).toEqual(['Sunglasses', 'Boarding pass']);
    expect(suit.lastLines).toEqual([]); // the toothbrush is ticked
    expect([suit.packed, suit.total]).toEqual([4, 6]);
  });

  it('keeps a group on screen, with its count, when every line in it is ticked and hidden', () => {
    const all = items().map((i) => ({ ...i, packed: true }));
    const groups = view({ items: all, hideTicked: true });
    expect(titles(groups)).toEqual(['Clothes', 'Documents', 'Pack last']);
    expect(groups.every((g) => g.lines.length === 0 && g.packed === g.total)).toBe(true);
    expect(titles(bagView({ items: all, hideTicked: true }))).toEqual(['Unassigned']);
  });

  it('group counts add up to the overall packed count in both views, whether or not ticked lines are hidden', () => {
    const all = ticked();
    const overall = packedCount(all);
    expect(overall).toEqual({ packed: 3, total: 6 });
    for (const hideTicked of [false, true]) {
      for (const mode of ['category', 'bag'] as const) {
        const groups = buildPackingView({ mode, flying: true, categories, masterItems, bags, items: all, filter: NO_PACKING_FILTER, hideTicked, lingering: new Set() });
        expect(groups.reduce((n, g) => n + g.packed, 0)).toBe(overall.packed);
        expect(groups.reduce((n, g) => n + g.total, 0)).toBe(overall.total);
      }
    }
  });

  it('keeps a just-ticked line visible while it is lingering, so a mis-tap can be undone, and hides the other ticked ones', () => {
    const groups = view({ items: ticked(), hideTicked: true, lingering: new Set(['line-item-ski-socks']) });
    expect(names(groups[0].lines)).toEqual(['Ski socks', 'Sunglasses']);
  });

  it('lingering has no effect when hide-ticked is off, or on lines that are not ticked', () => {
    expect(names(view({ items: ticked(), lingering: new Set(['line-item-tshirt']) })[0].lines)).toEqual(['T-shirt', 'Ski socks', 'Sunglasses']);
    expect(names(view({ items: items(), hideTicked: true, lingering: new Set(['line-item-tshirt']) })[0].lines)).toEqual(['T-shirt', 'Ski socks', 'Sunglasses']);
  });
});

describe('search and filters', () => {
  const withBuy = (): TripItem[] =>
    items().map((i) => (['Passport', 'Ski socks'].includes(i.name) ? { ...i, toBuy: true } : i));

  it('is not filtering by default', () => {
    expect(isFilteringPacking(NO_PACKING_FILTER)).toBe(false);
    expect(isFilteringPacking(filter({ query: '  ' }))).toBe(false);
    expect(isFilteringPacking(filter({ toBuy: true }))).toBe(true);
    expect(isFilteringPacking(filter({ categoryId: 'cat-docs' }))).toBe(true);
  });

  it('search matches every word, in any order, ignoring case and accents', () => {
    const groups = view({ filter: filter({ query: 'SOCKS  ski' }) });
    expect(titles(groups)).toEqual(['Clothes']);
    expect(names(groups[0].lines)).toEqual(['Ski socks']);
    expect(view({ filter: filter({ query: 'zzz' }) })).toEqual([]);
  });

  it('search finds lines in the pack-last group and in bag view', () => {
    expect(names(view({ filter: filter({ query: 'tooth' }) })[0].lines)).toEqual(['Toothbrush']);
    const groups = bagView({ filter: filter({ query: 'tooth' }) });
    expect(titles(groups)).toEqual(['Unassigned']);
    expect(names(groups[0].lastLines)).toEqual(['Toothbrush']);
  });

  it('the category filter uses the category stored on the line', () => {
    const groups = view({ filter: filter({ categoryId: 'cat-docs' }) });
    expect(titles(groups)).toEqual(['Documents']);
    const moved = view({ items: [line('item-tshirt', { categoryId: 'cat-docs' })], filter: filter({ categoryId: 'cat-docs' }) });
    expect(names(moved[0].lines)).toEqual(['T-shirt']);
  });

  it('the category filter also narrows the pack-last group', () => {
    const groups = view({ filter: filter({ categoryId: 'cat-wash' }) });
    expect(titles(groups)).toEqual(['Pack last']);
    expect(titles(view({ filter: filter({ categoryId: 'cat-docs' }) }))).not.toContain('Pack last');
  });

  it('the tag filter uses the master item’s tags: ski finds ski socks and sunglasses, flying finds the boarding pass', () => {
    expect(names(view({ filter: filter({ tagId: 'tag-ski' }) })[0].lines)).toEqual(['Ski socks', 'Sunglasses']);
    const flying = view({ filter: filter({ tagId: 'tag-flying' }) });
    expect(titles(flying)).toEqual(['Documents']);
    expect(names(flying[0].lines)).toEqual(['Boarding pass']);
  });

  it('a one-off that is not in the masterfile matches no tag, but still matches search and category', () => {
    const all = [...items(), oneOff('Beach tent')];
    expect(names(view({ items: all, filter: filter({ tagId: 'tag-ski' }) })[0].lines)).toEqual(['Ski socks', 'Sunglasses']);
    expect(names(view({ items: all, filter: filter({ query: 'tent' }) })[0].lines)).toEqual(['Beach tent']);
  });

  it('to buy shows only lines with to buy set, across groups', () => {
    const groups = view({ items: withBuy(), filter: filter({ toBuy: true }) });
    expect(titles(groups)).toEqual(['Clothes', 'Documents']);
    expect(names(groups[0].lines)).toEqual(['Ski socks']);
    expect(names(groups[1].lines)).toEqual(['Passport']);
  });

  it('to buy works in bag view and in the pack-last group', () => {
    const toothbrushBuy = items().map((i) => (i.name === 'Toothbrush' ? { ...i, toBuy: true } : i));
    expect(titles(view({ items: toothbrushBuy, filter: filter({ toBuy: true }) }))).toEqual(['Pack last']);
    const groups = bagView({ items: withBuy(), filter: filter({ toBuy: true }) });
    expect(titles(groups)).toEqual(['Unassigned']);
    // Nothing is in a bag, so both are Unassigned, in category order: Clothes before Documents.
    expect(names(groups[0].lines)).toEqual(['Ski socks', 'Passport']);
  });

  it('search, category, tag and to buy combine: a line must pass every one that is set', () => {
    const all = withBuy();
    expect(names(view({ items: all, filter: filter({ toBuy: true, categoryId: 'cat-docs' }) })[0].lines)).toEqual(['Passport']);
    expect(names(view({ items: all, filter: filter({ toBuy: true, tagId: 'tag-ski' }) })[0].lines)).toEqual(['Ski socks']);
    expect(names(view({ items: all, filter: filter({ toBuy: true, tagId: 'tag-ski', query: 'sock' }) })[0].lines)).toEqual(['Ski socks']);
    // Passport is to buy, in Documents and tagged for borders, so a ski tag or a clothes search rules it out.
    expect(view({ items: all, filter: filter({ toBuy: true, categoryId: 'cat-docs', tagId: 'tag-ski' }) })).toEqual([]);
    expect(view({ items: all, filter: filter({ toBuy: true, query: 'passport', categoryId: 'cat-clothes' }) })).toEqual([]);
    expect(view({ items: all, filter: filter({ query: 'sunglasses', toBuy: true }) })).toEqual([]);
  });

  it('counts still show the full totals of a group while a filter hides some of its lines', () => {
    const groups = view({ items: withBuy().map((i) => (i.name === 'Ski socks' ? { ...i, packed: true } : i)), filter: filter({ toBuy: true }) });
    expect(names(groups[0].lines)).toEqual(['Ski socks']);
    expect([groups[0].packed, groups[0].total]).toEqual([1, 3]); // Clothes: 3 lines, 1 ticked
    const docs = view({ items: withBuy(), filter: filter({ query: 'passport' }) })[0];
    expect([docs.packed, docs.total]).toEqual([0, 2]);
  });

  it('a group whose matching lines are all ticked stays on screen with hide-ticked on, and one with no matches does not', () => {
    const all = withBuy().map((i) => (i.name === 'Ski socks' ? { ...i, packed: true } : i));
    const groups = view({ items: all, filter: filter({ toBuy: true }), hideTicked: true });
    expect(titles(groups)).toEqual(['Clothes', 'Documents']);
    expect(groups[0].lines).toEqual([]);
    expect(names(groups[1].lines)).toEqual(['Passport']);
  });
});

describe('cabin warning count on a bag (bag view)', () => {
  const inSuitcase = (extra: (i: TripItem) => Partial<TripItem> = () => ({})) =>
    items().map((i) => ({ ...i, bagId: suitcase.id, ...extra(i) }));

  it('counts keep-in-cabin lines in a hold bag on a flying trip', () => {
    expect(group(bagView({ items: inSuitcase() }), 'Suitcase').warnings).toBe(2); // passport and boarding pass
  });

  it('is zero for a cabin bag, even with keep-in-cabin lines in it', () => {
    const inCabin = items().map((i) => ({ ...i, bagId: cabin.id }));
    expect(group(bagView({ items: inCabin }), 'Cabin bag').warnings).toBe(0);
  });

  it('is zero when the trip is not flying', () => {
    expect(group(bagView({ items: inSuitcase(), flying: false }), 'Suitcase').warnings).toBe(0);
  });

  it('still counts keep-in-cabin lines that are ticked and hidden', () => {
    const suit = group(bagView({ items: inSuitcase(() => ({ packed: true })), hideTicked: true }), 'Suitcase');
    expect(suit.lines).toEqual([]);
    expect(suit.warnings).toBe(2);
  });

  it('still shows the full count while a search or filter narrows the lines', () => {
    const suit = group(bagView({ items: inSuitcase(), filter: filter({ query: 'passport' }) }), 'Suitcase');
    expect(names(suit.lines)).toEqual(['Passport']);
    expect(suit.warnings).toBe(2);
  });

  it('is never shown in category view', () => {
    expect(view({ items: inSuitcase() }).every((g) => g.warnings === 0)).toBe(true);
  });

  it('follows a bag whose kind is changed to hold', () => {
    const asHold = bags.map((b) => (b.id === cabin.id ? { ...b, kind: 'hold' as const } : b));
    const inCabin = items().map((i) => ({ ...i, bagId: cabin.id }));
    expect(group(bagView({ items: inCabin, bags: asHold }), 'Cabin bag').warnings).toBe(2);
  });
});
