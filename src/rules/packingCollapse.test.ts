// Collapsible groups on the Packing tab (SPEC.md, rule 26 and "Collapse and rename"): collapsing
// and expanding a group in both views, the count on a collapsed heading, Collapse all and Expand all,
// search and filters, and select mode. The fixture uses only the item, tag and category names the
// project owner asked for, plus one one-off made only for these tests.
import { describe, expect, it } from 'vitest';
import type { Bag, TripItem } from '../db/types';
import { categoryRecords } from '../test/categoryFixture';
import { LATER, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { starterBags } from './bags';
import { moveLinesToBag, onScreenLineIds, removeCategoryLines, removeLines, selectedOnScreen } from './packingBulk';
import { collapseGroups, expandGroups, groupToggleLabel, isGroupCollapsed, toggleGroup } from './packingCollapse';
import { buildPackingView, NO_PACKING_FILTER, type PackingFilter, type PackingGroup, type PackingViewInput } from './packingView';

const { categories, masterItems } = categoryRecords();
const [onMe, cabinBag, suitcase] = starterBags('trip-1', true, testContext());
const bags: Bag[] = [onMe, cabinBag, suitcase];

function line(masterId: string, extra: Partial<TripItem> = {}): TripItem {
  const master = masterItems.find((m) => m.id === masterId)!;
  return { ...tripItemFromMaster(master, 'trip-1', testContext()), id: `line-${masterId}`, ...extra };
}

/**
 * A flying trip. Category view: Swim shorts (Peptides and injection kit), Passport (Documents and
 * essentials, ticked), Power bank (Tech and chargers), a one-off (Ski gear) and Ski goggles, which is
 * pack last. Bag view: Swim shorts unassigned, Power bank on me, the one-off in the Cabin bag, and
 * Passport (keep in cabin, so a warning) and Ski goggles (pack last) in the Suitcase.
 */
function items(): TripItem[] {
  return [
    line('item-swim-shorts'),
    line('item-passport', { bagId: suitcase.id, packed: true }),
    line('item-power-bank', { bagId: onMe.id }),
    { ...line('item-power-bank'), id: 'oneoff-test', masterItemId: null, name: 'Test one-off', categoryId: 'cat-ski', bagId: cabinBag.id },
    line('item-ski-goggles', { bagId: suitcase.id }),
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
const keys = (groups: PackingGroup[]) => groups.map((g) => g.key);
const group = (groups: PackingGroup[], key: string) => groups.find((g) => g.key === key)!;

const CATEGORY_KEYS = ['category:cat-peptides', 'category:cat-docs', 'category:cat-tech', 'category:cat-ski', 'pack-last'];
const BAG_KEYS = ['unassigned', `bag:${onMe.id}`, `bag:${cabinBag.id}`, `bag:${suitcase.id}`];

describe('the groups to collapse', () => {
  it('category view has a group for every category with lines, then Pack last, each with its own key', () => {
    expect(keys(view())).toEqual(CATEGORY_KEYS);
  });

  it('bag view has Unassigned first, then each bag, each with its own key', () => {
    expect(keys(bagView())).toEqual(BAG_KEYS);
  });

  it('the two views share no key, so collapsing in one never collapses a group in the other', () => {
    expect(CATEGORY_KEYS.filter((key) => BAG_KEYS.includes(key))).toEqual([]);
  });

  it('nothing is collapsed to begin with, with or without a kept set', () => {
    for (const groups of [view(), bagView(), view({ collapsed: new Set() }), bagView({ collapsed: new Set() })]) {
      expect(groups.every((g) => !g.collapsed)).toBe(true);
      expect(groups.every((g) => g.lines.length + g.lastLines.length > 0)).toBe(true);
    }
  });
});

describe('collapsing and expanding a group in category view (rule 26)', () => {
  it('a collapsed category shows no lines, and the other groups are untouched', () => {
    const open = view();
    const groups = view({ collapsed: new Set(['category:cat-tech']) });
    expect(group(groups, 'category:cat-tech')).toMatchObject({ collapsed: true, lines: [], lastLines: [] });
    for (const key of CATEGORY_KEYS.filter((k) => k !== 'category:cat-tech')) {
      expect(group(groups, key)).toEqual(group(open, key));
    }
  });

  it('a collapsed group stays on screen as a heading, so it can be expanded again', () => {
    expect(keys(view({ collapsed: new Set(CATEGORY_KEYS) }))).toEqual(CATEGORY_KEYS);
  });

  it('the Pack last group collapses like any other', () => {
    const groups = view({ collapsed: new Set(['pack-last']) });
    expect(group(groups, 'pack-last')).toMatchObject({ collapsed: true, lines: [], title: 'Pack last' });
    expect(group(groups, 'category:cat-tech').collapsed).toBe(false);
  });

  it('toggling brings the lines back exactly as they were, in their alphabetical place', () => {
    const collapsed = toggleGroup(new Set(), 'category:cat-ski');
    expect(group(view({ collapsed }), 'category:cat-ski').lines).toEqual([]);
    const expanded = toggleGroup(collapsed, 'category:cat-ski');
    expect(expanded.size).toBe(0);
    expect(view({ collapsed: expanded })).toEqual(view());
  });
});

describe('collapsing and expanding a group in bag view (rule 26)', () => {
  it('Unassigned and every bag collapse', () => {
    for (const key of BAG_KEYS) {
      const groups = bagView({ collapsed: new Set([key]) });
      expect(group(groups, key)).toMatchObject({ collapsed: true, lines: [], lastLines: [] });
      expect(groups.filter((g) => g.collapsed)).toHaveLength(1);
    }
  });

  it('a collapsed bag hides its Pack last lines too, since they are part of the bag', () => {
    const open = group(bagView(), `bag:${suitcase.id}`);
    expect(names(open.lastLines)).toEqual(['Ski goggles']);
    const closed = group(bagView({ collapsed: new Set([`bag:${suitcase.id}`]) }), `bag:${suitcase.id}`);
    expect(closed.lines).toEqual([]);
    expect(closed.lastLines).toEqual([]);
  });

  it('expanding brings back the lines and the Pack last divider’s lines', () => {
    const collapsed = toggleGroup(new Set(), `bag:${suitcase.id}`);
    expect(bagView({ collapsed: toggleGroup(collapsed, `bag:${suitcase.id}`) })).toEqual(bagView());
  });
});

describe('the count on a collapsed heading (rule 9)', () => {
  it('a collapsed group keeps its ticked and total counts', () => {
    const groups = view({ collapsed: new Set(CATEGORY_KEYS) });
    expect(group(groups, 'category:cat-docs')).toMatchObject({ packed: 1, total: 1, collapsed: true });
    expect(group(groups, 'category:cat-tech')).toMatchObject({ packed: 0, total: 1, collapsed: true });
    expect(groups.map((g) => [g.packed, g.total])).toEqual(view().map((g) => [g.packed, g.total]));
  });

  it('a collapsed bag keeps its counts and its cabin warning count', () => {
    const closed = group(bagView({ collapsed: new Set([`bag:${suitcase.id}`]) }), `bag:${suitcase.id}`);
    // Passport (ticked, keep in cabin) and Ski goggles are in the Suitcase, a hold bag on a flying trip.
    expect(closed).toMatchObject({ packed: 1, total: 2, warnings: 1, collapsed: true });
  });

  it('hide-ticked does not change a count, collapsed or not', () => {
    const groups = view({ hideTicked: true, collapsed: new Set(['category:cat-docs']) });
    expect(group(groups, 'category:cat-docs')).toMatchObject({ packed: 1, total: 1 });
  });

  it('collapsing changes no line and no tick', () => {
    const before = items();
    view({ collapsed: new Set(CATEGORY_KEYS) });
    expect(items()).toEqual(before);
  });
});

describe('Collapse all and Expand all (rule 26)', () => {
  it('Collapse all collapses every group of the view on show', () => {
    const collapsed = collapseGroups(new Set(), keys(view()));
    const groups = view({ collapsed });
    expect(groups.every((g) => g.collapsed)).toBe(true);
    expect(groups.flatMap((g) => [...g.lines, ...g.lastLines])).toEqual([]);
    // Every heading, and its count, is still there.
    expect(groups.map((g) => g.title)).toEqual(view().map((g) => g.title));
  });

  it('Expand all expands every group of the view on show', () => {
    const everything = new Set([...CATEGORY_KEYS, ...BAG_KEYS]);
    const groups = view({ collapsed: expandGroups(everything, keys(view())) });
    expect(groups.every((g) => !g.collapsed)).toBe(true);
    expect(groups.flatMap((g) => [...g.lines, ...g.lastLines])).toHaveLength(items().length);
  });

  it('acts on the view on show only: the other view’s groups are left as they were', () => {
    const collapsedInBags = new Set([`bag:${suitcase.id}`]);
    const afterCollapseAll = collapseGroups(collapsedInBags, keys(view()));
    expect(bagView({ collapsed: afterCollapseAll }).filter((g) => g.collapsed).map((g) => g.key)).toEqual([`bag:${suitcase.id}`]);
    const afterExpandAll = expandGroups(afterCollapseAll, keys(view()));
    expect([...afterExpandAll]).toEqual([`bag:${suitcase.id}`]);
  });

  it('keeps what was already collapsed, and does not change the set it was given', () => {
    const kept = new Set(['category:cat-tech']);
    const next = collapseGroups(kept, keys(view()));
    expect([...kept]).toEqual(['category:cat-tech']);
    expect(next.size).toBe(CATEGORY_KEYS.length);
    expect(expandGroups(next, keys(view())).size).toBe(0);
    expect(collapseGroups(next, keys(view()))).toEqual(next);
  });

  it('works from a mixed state: some groups collapsed, some not', () => {
    const mixed = new Set(['category:cat-docs', 'pack-last']);
    expect(view({ collapsed: collapseGroups(mixed, keys(view())) }).every((g) => g.collapsed)).toBe(true);
    expect(view({ collapsed: expandGroups(mixed, keys(view())) }).every((g) => !g.collapsed)).toBe(true);
  });
});

describe('search and filters show collapsed groups that have matches, without changing what is kept (rule 26)', () => {
  const kept = new Set(CATEGORY_KEYS);
  const snapshot = [...kept];

  it('a search shows a collapsed group that has a matching line, expanded, with that line', () => {
    const groups = view({ collapsed: kept, filter: filter({ query: 'power' }) });
    expect(keys(groups)).toEqual(['category:cat-tech']);
    expect(group(groups, 'category:cat-tech')).toMatchObject({ collapsed: false });
    expect(names(group(groups, 'category:cat-tech').lines)).toEqual(['Power bank']);
    expect([...kept]).toEqual(snapshot);
  });

  it('a group with no match is not shown, as before, collapsed or not', () => {
    expect(keys(view({ collapsed: kept, filter: filter({ query: 'passport' }) }))).toEqual(['category:cat-docs']);
  });

  it.each([
    ['the category filter', filter({ categoryId: 'cat-docs' }), 'category:cat-docs'],
    ['the tag filter', filter({ tagId: 'tag-borders' }), 'category:cat-docs'],
  ])('%s shows a collapsed group that has matches, expanded', (_label, f, key) => {
    const groups = view({ collapsed: kept, filter: f });
    expect(group(groups, key)).toMatchObject({ collapsed: false });
    expect(group(groups, key).lines).toHaveLength(1);
    expect(groups.every((g) => !g.collapsed)).toBe(true);
  });

  it('To buy shows a collapsed group that has a line to buy, expanded', () => {
    const toBuy = items().map((i) => (i.id === 'line-item-swim-shorts' ? { ...i, toBuy: true } : i));
    const groups = view({ collapsed: kept, items: toBuy, filter: filter({ toBuy: true }) });
    expect(keys(groups)).toEqual(['category:cat-peptides']);
    expect(names(groups[0].lines)).toEqual(['Swim shorts']);
    expect(groups[0].collapsed).toBe(false);
  });

  it('works the same in bag view', () => {
    const bagKept = new Set(BAG_KEYS);
    const groups = bagView({ collapsed: bagKept, filter: filter({ query: 'ski goggles' }) });
    expect(keys(groups)).toEqual([`bag:${suitcase.id}`]);
    expect(group(groups, `bag:${suitcase.id}`)).toMatchObject({ collapsed: false });
    expect(names(group(groups, `bag:${suitcase.id}`).lastLines)).toEqual(['Ski goggles']);
    expect(bagKept.size).toBe(BAG_KEYS.length);
  });

  it('clearing the search and filters brings the collapsed groups back as they were kept', () => {
    const searching = view({ collapsed: kept, filter: filter({ query: 'power' }) });
    expect(searching.some((g) => g.collapsed)).toBe(false);
    const cleared = view({ collapsed: kept, filter: NO_PACKING_FILTER });
    expect(cleared.every((g) => g.collapsed)).toBe(true);
    expect([...kept]).toEqual(snapshot);
  });

  it('is decided by isGroupCollapsed: collapsed only when kept and not filtering', () => {
    expect(isGroupCollapsed(kept, 'pack-last', false)).toBe(true);
    expect(isGroupCollapsed(kept, 'pack-last', true)).toBe(false);
    expect(isGroupCollapsed(kept, 'category:cat-nowhere', false)).toBe(false);
  });

  it('hide-ticked is not a filter and does not open a collapsed group', () => {
    const groups = view({ collapsed: new Set(['category:cat-docs']), hideTicked: true });
    expect(group(groups, 'category:cat-docs')).toMatchObject({ collapsed: true, lines: [] });
  });

  it('a group whose ticked lines are hidden, and that is not collapsed, still shows its heading as before', () => {
    const groups = view({ hideTicked: true });
    expect(group(groups, 'category:cat-docs')).toMatchObject({ collapsed: false, lines: [], total: 1 });
  });
});

describe('select mode acts only on lines on screen, so never on a collapsed group (rule 26, phase 7b)', () => {
  const everything = new Set(items().map((i) => i.id));

  it('lines in a collapsed group are not on screen, and Select all does not select them', () => {
    const groups = view({ collapsed: new Set(['category:cat-tech', 'pack-last']) });
    const onScreen = onScreenLineIds(groups);
    expect(onScreen.has('line-item-power-bank')).toBe(false);
    expect(onScreen.has('line-item-ski-goggles')).toBe(false);
    expect([...onScreen].sort()).toEqual(['line-item-passport', 'line-item-swim-shorts', 'oneoff-test']);
  });

  it('a line that was selected and is now in a collapsed group is left alone and not counted', () => {
    const groups = view({ collapsed: new Set(['category:cat-tech']) });
    const chosen = selectedOnScreen(everything, groups);
    expect(chosen.size).toBe(everything.size - 1);
    expect(chosen.has('line-item-power-bank')).toBe(false);
  });

  it('Remove never removes a line in a collapsed group', () => {
    const groups = view({ collapsed: new Set(['category:cat-tech']) });
    const removed = removeLines(items(), selectedOnScreen(everything, groups), LATER);
    expect(names(removed).sort()).toEqual(['Passport', 'Ski goggles', 'Swim shorts', 'Test one-off']);
    expect(removed.every((l) => l.deletedAt === LATER && l.removedByUser)).toBe(true);
  });

  it('Move to bag never moves a line in a collapsed group', () => {
    const groups = bagView({ collapsed: new Set([`bag:${onMe.id}`]) });
    const moved = moveLinesToBag(items(), selectedOnScreen(everything, groups), cabinBag.id, LATER);
    // Power bank is On me, which is collapsed. The one-off is already in the Cabin bag, so it is not changed either.
    expect(names(moved).sort()).toEqual(['Passport', 'Ski goggles', 'Swim shorts']);
  });

  it('expanding the group brings its lines back on screen, and a line that is still selected counts again', () => {
    const collapsed = view({ collapsed: new Set(['category:cat-tech']) });
    expect(selectedOnScreen(everything, collapsed).has('line-item-power-bank')).toBe(false);
    expect(selectedOnScreen(everything, view()).has('line-item-power-bank')).toBe(true);
  });

  it('the Remove on a category heading still removes the whole category, collapsed or not', () => {
    const { removed } = removeCategoryLines(items(), 'cat-tech', LATER);
    expect(names(removed)).toEqual(['Power bank']);
    // It looks at the trip's lines, not at what is on screen, so a collapsed group makes no difference.
    expect(group(view({ collapsed: new Set(['category:cat-tech']) }), 'category:cat-tech').collapsed).toBe(true);
  });

  it('with every group collapsed, nothing is on screen to act on', () => {
    const groups = view({ collapsed: collapseGroups(new Set(), CATEGORY_KEYS) });
    expect(onScreenLineIds(groups).size).toBe(0);
    expect(selectedOnScreen(everything, groups).size).toBe(0);
  });
});

describe('toggleGroup', () => {
  it('adds a group that is not collapsed and removes one that is, without changing the set it was given', () => {
    const kept = new Set(['pack-last']);
    expect([...toggleGroup(kept, 'category:cat-docs')].sort()).toEqual(['category:cat-docs', 'pack-last']);
    expect([...toggleGroup(kept, 'pack-last')]).toEqual([]);
    expect([...kept]).toEqual(['pack-last']);
  });
});

describe('the heading’s accessible label', () => {
  it('names the group, its count and whether it is expanded or collapsed', () => {
    const docs = { title: 'Documents and essentials', packed: 1, total: 3 };
    expect(groupToggleLabel(docs, false)).toBe('Documents and essentials, 1 of 3 packed, expanded');
    expect(groupToggleLabel(docs, true)).toBe('Documents and essentials, 1 of 3 packed, collapsed');
    expect(groupToggleLabel({ title: 'Unassigned', packed: 0, total: 2 }, true)).toBe('Unassigned, 0 of 2 packed, collapsed');
  });

  it('follows the group, so a collapsed group built by the view says collapsed', () => {
    const closed = group(view({ collapsed: new Set(['category:cat-tech']) }), 'category:cat-tech');
    expect(groupToggleLabel(closed, closed.collapsed)).toBe('Tech and chargers, 0 of 1 packed, collapsed');
  });
});
