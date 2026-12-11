// Rule 23 (SPEC.md): wherever items are listed within a category or group they
// are in alphabetical order by name, ignoring case and accents, and every list
// agrees: the Masterfile, its archived view, Add to trip, the occasion item
// picker, and the Packing tab in category view and in bag view, with the Pack
// last and Unassigned groups. Uses src/test/categoryFixture.ts, whose names are
// the ones the project owner asked for. Case and accent variants of those names
// stand in where a test needs a name that sorts differently with and without them.
import { describe, expect, it } from 'vitest';
import type { MasterItem, Occasion, TripItem } from '../db/types';
import { activeItems, archivedItems, filterItems, groupByCategory, NO_FILTER } from '../masterfile/filter';
import { categoryRecords } from '../test/categoryFixture';
import { NOW, testContext } from '../test/fixture';
import { addToTripGroups, oneOffTripItem } from './addToTrip';
import { tripItemFromMaster } from './autofill';
import { starterBags } from './bags';
import { occasionItemFromMaster, occasionItemsOf, occasionOneOffItem } from './occasions';
import { buildPackingView, NO_PACKING_FILTER, type PackingGroup, type PackingMode } from './packingView';
import { groupTripItems } from './tripItemGroups';

const { categories, masterItems: seeded } = categoryRecords();
const TRIP = 'trip-1';
const ALPHABETICAL = ['Passport', 'Power bank', 'Swim shorts'];

// Three items in Documents and essentials, with `order` values that are the reverse of alphabetical,
// so any use of the order field would show.
const DOCS_ORDER: Record<string, number> = { 'item-swim-shorts': 1, 'item-power-bank': 2, 'item-passport': 3 };
const masterItems: MasterItem[] = seeded.map((m) => (m.id in DOCS_ORDER ? { ...m, categoryId: 'cat-docs', order: DOCS_ORDER[m.id] } : m));
const master = (id: string) => masterItems.find((m) => m.id === id)!;

const line = (masterId: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...tripItemFromMaster(master(masterId), TRIP, testContext()),
  id: `line-${masterId}`,
  ...extra,
});
const oneOff = (name: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...oneOffTripItem(TRIP, name, 'cat-docs', testContext()),
  id: `one-${name}`,
  ...extra,
});

const [onMe, cabin, suitcase] = starterBags(TRIP, true, testContext());
const bags = [onMe, cabin, suitcase];
const packing = (mode: PackingMode, items: TripItem[], over: { masters?: MasterItem[]; occasions?: Occasion[] } = {}): PackingGroup[] =>
  buildPackingView({
    mode,
    flying: false,
    categories,
    masterItems: over.masters ?? masterItems,
    bags,
    items,
    occasions: over.occasions ?? [],
    filter: NO_PACKING_FILTER,
    hideTicked: false,
    lingering: new Set(),
  });
const group = (groups: PackingGroup[], title: string) => groups.find((g) => g.title === title)!;
const names = (lines: TripItem[]) => lines.map((l) => l.name);
const docsGroup = (groups: PackingGroup[]) => names(group(groups, 'Documents and essentials').lines);
const inBag = (items: TripItem[], bagId: string | null) => items.map((i) => ({ ...i, bagId }));

describe('one alphabetical order in every list', () => {
  const docsNames = (groups: { category: { id: string }; items: { name: string }[] }[]) =>
    groups.find((g) => g.category.id === 'cat-docs')!.items.map((i) => i.name);
  const allThree = () => [line('item-passport'), line('item-power-bank'), line('item-swim-shorts')];

  it('the order field is the reverse of alphabetical here, so these tests can tell the two apart', () => {
    const byOrder = masterItems.filter((m) => m.categoryId === 'cat-docs').sort((a, b) => a.order - b.order);
    expect(byOrder.map((m) => m.name)).toEqual(['Swim shorts', 'Power bank', 'Passport']);
  });

  it('the Masterfile, its archived view, the occasion item picker and Add to trip all list a category alphabetically', () => {
    const masterfile = docsNames(groupByCategory(categories, activeItems(masterItems)));
    const archived = docsNames(groupByCategory(categories, archivedItems(masterItems.map((m) => ({ ...m, archived: true })))));
    // The occasion item picker builds its list this way (src/screens/AddOccasionItemScreen.tsx).
    const picker = docsNames(groupByCategory(categories, filterItems(activeItems(masterItems), { ...NO_FILTER, query: '' })));
    const addToTrip = addToTripGroups(categories, masterItems, [], '').find((g) => g.category.id === 'cat-docs')!.items.map((a) => a.master.name);
    for (const list of [masterfile, archived, picker, addToTrip]) expect(list).toEqual(ALPHABETICAL);
  });

  it('the Packing tab lists a category in that same order in category view, and every bag and Unassigned in bag view', () => {
    expect(docsGroup(packing('category', allThree()))).toEqual(ALPHABETICAL);
    expect(names(group(packing('bag', inBag(allThree(), null)), 'Unassigned').lines)).toEqual(ALPHABETICAL);
    expect(names(group(packing('bag', inBag(allThree(), suitcase.id)), 'Suitcase').lines)).toEqual(ALPHABETICAL);
  });

  it('gives the same lists whatever order the lines arrive in', () => {
    const items = [...allThree(), oneOff('passport'), oneOff('Pässport')];
    for (const mode of ['category', 'bag'] as const) {
      const forwards = packing(mode, items).map((g) => [g.title, names(g.lines)]);
      expect(packing(mode, [...items].reverse()).map((g) => [g.title, names(g.lines)])).toEqual(forwards);
    }
  });
});

describe('case and accents are ignored', () => {
  it('a one-off typed in lower case sorts among the capitals, in both views', () => {
    const items = [line('item-swim-shorts'), oneOff('passport'), line('item-power-bank')];
    expect(docsGroup(packing('category', items))).toEqual(['passport', 'Power bank', 'Swim shorts']);
    expect(names(group(packing('bag', items), 'Unassigned').lines)).toEqual(['passport', 'Power bank', 'Swim shorts']);
  });

  it('a one-off with an accent sorts with its plain letter, in both views', () => {
    const items = [line('item-power-bank'), line('item-swim-shorts'), oneOff('Pässport')];
    expect(docsGroup(packing('category', items))).toEqual(['Pässport', 'Power bank', 'Swim shorts']);
    expect(names(group(packing('bag', items), 'Unassigned').lines)).toEqual(['Pässport', 'Power bank', 'Swim shorts']);
  });

  it('a master item renamed with a different case or an accent sorts the same way in the Masterfile and Add to trip', () => {
    const renamed = masterItems.map((m) => (m.id === 'item-power-bank' ? { ...m, name: 'power bank' } : m.id === 'item-passport' ? { ...m, name: 'Pässport' } : m));
    const expected = ['Pässport', 'power bank', 'Swim shorts'];
    expect(groupByCategory(categories, activeItems(renamed)).find((g) => g.category.id === 'cat-docs')!.items.map((i) => i.name)).toEqual(expected);
    expect(addToTripGroups(categories, renamed, [], '').find((g) => g.category.id === 'cat-docs')!.items.map((a) => a.master.name)).toEqual(expected);
  });
});

describe('one-off items are mixed in alphabetically, not placed at the end', () => {
  it('puts a one-off between master items, in both views', () => {
    const items = [line('item-swim-shorts'), oneOff('Power bank'), line('item-passport')];
    expect(docsGroup(packing('category', items))).toEqual(ALPHABETICAL);
    expect(names(group(packing('bag', items), 'Unassigned').lines)).toEqual(ALPHABETICAL);
    // In the old order the one-off came last.
    expect(groupTripItems(categories, items)[0].items.map((i) => i.masterItemId === null)).toEqual([false, true, false]);
  });

  it('puts a one-off first when its name comes first', () => {
    const items = [line('item-passport'), oneOff('Ski goggles'), line('item-swim-shorts')];
    expect(docsGroup(packing('category', items))).toEqual(['Passport', 'Ski goggles', 'Swim shorts']);
    const early = [line('item-power-bank'), oneOff('Passport')];
    expect(docsGroup(packing('category', early))).toEqual(['Passport', 'Power bank']);
  });
});

describe('numbers are compared by value, so "2 pairs" comes before "10 pairs"', () => {
  // Two one-off lines named as the project owner asked for this check, among ordinary lines.
  const mixedWithNumbers = () => [oneOff('10 pairs'), line('item-swim-shorts'), oneOff('2 pairs'), line('item-passport')];
  const EXPECTED = ['2 pairs', '10 pairs', 'Passport', 'Swim shorts'];

  it('on the Packing tab in category view', () => {
    expect(docsGroup(packing('category', mixedWithNumbers()))).toEqual(EXPECTED);
  });

  it('on the Packing tab in bag view: Unassigned and a bag', () => {
    expect(names(group(packing('bag', mixedWithNumbers()), 'Unassigned').lines)).toEqual(EXPECTED);
    expect(names(group(packing('bag', inBag(mixedWithNumbers(), suitcase.id)), 'Suitcase').lines)).toEqual(EXPECTED);
  });

  it('in the Pack last group and under the Pack last divider', () => {
    const packLast = mixedWithNumbers().map((i) => ({ ...i, packLast: true }));
    expect(names(group(packing('category', packLast), 'Pack last').lines)).toEqual(EXPECTED);
    expect(names(group(packing('bag', packLast), 'Unassigned').lastLines)).toEqual(EXPECTED);
  });

  it('whatever order the lines arrive in', () => {
    expect(docsGroup(packing('category', [...mixedWithNumbers()].reverse()))).toEqual(EXPECTED);
  });

  it('under an occasion', () => {
    const wedding: Occasion = { id: 'occ-w', tripId: TRIP, name: 'Wedding', date: '2027-07-03', time: null, note: '', createdAt: NOW, updatedAt: NOW, deletedAt: null };
    const items = [
      { ...occasionOneOffItem(wedding, '10 pairs', 'cat-docs', '', testContext()), id: 'oo-10' },
      { ...occasionOneOffItem(wedding, '2 pairs', 'cat-docs', '', testContext()), id: 'oo-2' },
    ];
    expect(occasionItemsOf(wedding.id, items).map((i) => i.name)).toEqual(['2 pairs', '10 pairs']);
  });

  it('and the numbers do not disturb the order of the letters around them', () => {
    expect(docsGroup(packing('category', [...mixedWithNumbers(), oneOff('Power bank')]))).toEqual(['2 pairs', '10 pairs', 'Passport', 'Power bank', 'Swim shorts']);
  });
});

describe('occasion items sit directly after the ordinary line of the same item', () => {
  const occasion = (id: string, name: string, date: string, time: string | null): Occasion => ({
    id, name, date, time, tripId: TRIP, note: '', createdAt: NOW, updatedAt: NOW, deletedAt: null,
  });
  const brunch = occasion('occ-brunch', 'Brunch', '2027-07-03', '09:00');
  const wedding = occasion('occ-wedding', 'Wedding', '2027-07-03', '15:00');
  const dinner = occasion('occ-dinner', 'Dinner', '2027-07-04', null);
  const occasions = [dinner, wedding, brunch]; // deliberately not in date order
  const forOccasion = (masterId: string, occ: Occasion, description: string): TripItem => ({
    ...occasionItemFromMaster(master(masterId), occ, description, testContext()),
    id: `${occ.id}-${masterId}-${description}`,
  });
  const described = (lines: TripItem[]) => lines.map((l) => (l.occasionId === null ? l.name : `${l.name} (${l.occasionDescription})`));

  const lines = (): TripItem[] => [
    line('item-swim-shorts'),
    forOccasion('item-passport', dinner, 'Navy'),
    line('item-passport'),
    forOccasion('item-passport', wedding, 'White'),
    forOccasion('item-passport', wedding, 'Black'),
    line('item-power-bank'),
    forOccasion('item-passport', brunch, 'Grey'),
  ];
  const expected = [
    'Passport',
    'Passport (Grey)', // Brunch, 3 July 09:00
    'Passport (Black)', // Wedding, 3 July 15:00, then by description
    'Passport (White)',
    'Passport (Navy)', // Dinner, 4 July, no time
    'Power bank',
    'Swim shorts',
  ];

  it('follows the ordinary line, then goes by occasion date and time, then description, and is not pushed to the end', () => {
    expect(described(group(packing('category', lines(), { occasions }), 'Documents and essentials').lines)).toEqual(expected);
  });

  it('does the same in bag view', () => {
    expect(described(group(packing('bag', lines(), { occasions }), 'Unassigned').lines)).toEqual(expected);
    expect(described(group(packing('bag', inBag(lines(), suitcase.id), { occasions }), 'Suitcase').lines)).toEqual(expected);
  });

  it('does the same whatever order the lines arrive in', () => {
    expect(described(group(packing('category', [...lines()].reverse(), { occasions }), 'Documents and essentials').lines)).toEqual(expected);
  });

  it('keeps the lines of one master item together when two master items share a name', () => {
    // A second master item that is also called Passport, so two ordinary lines have the same name.
    const twinLine: TripItem = { ...line('item-passport'), id: 'twin', masterItemId: 'item-passport-twin' };
    const items = [twinLine, forOccasion('item-passport', wedding, 'White'), line('item-passport')];
    const groups = groupTripItems(categories, items, [wedding]);
    // 'item-passport' sorts before 'item-passport-twin', so its occasion item stays directly after it.
    expect(groups[0].items.map((i) => i.id)).toEqual(['line-item-passport', 'occ-wedding-item-passport-White', 'twin']);
    expect(groupTripItems(categories, [...items].reverse(), [wedding])[0].items.map((i) => i.id)).toEqual(
      groups[0].items.map((i) => i.id),
    );
  });

  it('sorts the items under each occasion alphabetically too, ignoring case, then by description', () => {
    const items = [
      forOccasion('item-swim-shorts', wedding, 'White'),
      forOccasion('item-passport', wedding, 'Navy'),
      { ...occasionOneOffItem(wedding, 'power bank', 'cat-docs', 'Spare', testContext()), id: 'oo-1' },
      forOccasion('item-swim-shorts', wedding, 'Black'),
      forOccasion('item-passport', dinner, 'Not this one'),
    ];
    expect(occasionItemsOf(wedding.id, items).map((i) => `${i.name}|${i.occasionDescription}`)).toEqual([
      'Passport|Navy',
      'power bank|Spare',
      'Swim shorts|Black',
      'Swim shorts|White',
    ]);
  });
});

describe('categories keep their own order; only the items inside them are sorted', () => {
  // Each category holds one item here, and Ski goggles is not pack last, so every category shows.
  const spread = seeded.map((m) => ({ ...m, packLast: false }));
  const spreadLines = () => spread.map((m) => ({ ...tripItemFromMaster(m, TRIP, testContext()), id: `line-${m.id}` }));
  const inCategoryOrder = ['Peptides and injection kit', 'Documents and essentials', 'Tech and chargers', 'Ski gear'];

  it('the category order is not alphabetical here, so the check means something', () => {
    expect([...inCategoryOrder].sort((a, b) => a.localeCompare(b))).not.toEqual(inCategoryOrder);
  });

  it('keeps it on the Packing tab, in the Masterfile and in Add to trip', () => {
    expect(packing('category', spreadLines(), { masters: spread }).map((g) => g.title)).toEqual(inCategoryOrder);
    expect(groupByCategory(categories, activeItems(spread)).map((g) => g.category.name)).toEqual(inCategoryOrder);
    expect(addToTripGroups(categories, spread, [], '').map((g) => g.category.name)).toEqual(inCategoryOrder);
  });

  it('follows the order of the category records, not the order they are listed in', () => {
    const reordered = categories.map((c) => (c.id === 'cat-ski' ? { ...c, order: 0 } : c));
    expect(groupByCategory(reordered, activeItems(spread))[0].category.name).toBe('Ski gear');
  });
});

describe('Pack last, Unassigned and bags are in name order across categories', () => {
  // Passport and Swim shorts are in Documents and essentials (category 2), Ski goggles in Ski gear (4).
  // By category first, Ski goggles would come last; by name it comes before Swim shorts.
  const packLastToo = ['item-passport', 'item-swim-shorts', 'item-ski-goggles'];
  const mixed = (): TripItem[] =>
    [line('item-passport'), line('item-power-bank'), line('item-ski-goggles'), line('item-swim-shorts')].map((i) => ({
      ...i,
      packLast: packLastToo.includes(i.masterItemId!),
    }));

  it('the Pack last group in category view', () => {
    const last = group(packing('category', mixed()), 'Pack last');
    expect(names(last.lines)).toEqual(['Passport', 'Ski goggles', 'Swim shorts']);
    // The lines that are not pack last stay in their category.
    expect(docsGroup(packing('category', mixed()))).toEqual(['Power bank']);
  });

  it('the Unassigned group in bag view, with its Pack last divider', () => {
    const unassigned = group(packing('bag', mixed()), 'Unassigned');
    expect(names(unassigned.lines)).toEqual(['Power bank']);
    expect(names(unassigned.lastLines)).toEqual(['Passport', 'Ski goggles', 'Swim shorts']);
  });

  it('the Unassigned group when nothing is pack last', () => {
    const plain = mixed().map((i) => ({ ...i, packLast: false }));
    expect(names(group(packing('bag', plain), 'Unassigned').lines)).toEqual(['Passport', 'Power bank', 'Ski goggles', 'Swim shorts']);
  });

  it('a bag, with its Pack last divider', () => {
    const suit = group(packing('bag', inBag(mixed(), suitcase.id)), 'Suitcase');
    expect(names(suit.lines)).toEqual(['Power bank']);
    expect(names(suit.lastLines)).toEqual(['Passport', 'Ski goggles', 'Swim shorts']);
    const plain = group(packing('bag', inBag(mixed(), suitcase.id).map((i) => ({ ...i, packLast: false }))), 'Suitcase');
    expect(names(plain.lines)).toEqual(['Passport', 'Power bank', 'Ski goggles', 'Swim shorts']);
  });

  it('bags keep their own order; only the lines inside them are sorted', () => {
    const items = [line('item-swim-shorts', { bagId: cabin.id }), line('item-passport', { bagId: suitcase.id })];
    expect(packing('bag', items).map((g) => g.title)).toEqual(['Cabin bag', 'Suitcase']);
  });
});
