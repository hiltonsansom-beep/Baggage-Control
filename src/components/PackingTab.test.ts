// The Packing tab with collapsible groups (SPEC.md, rule 26 and "Collapse and rename"), rendered to
// markup as the browser would get it: every heading in both views, the groups that were left collapsed
// when the app was last closed, Collapse all and Expand all, and a search holding groups open. Tapping
// is checked by hand: there is no DOM test setup yet (see the Backlog).
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DateStore } from '../backup/lastExported';
import type { Bag, TripItem } from '../db/types';
import { tripItemFromMaster } from '../rules/autofill';
import { starterBags } from '../rules/bags';
import { NO_PACKING_FILTER } from '../rules/packingView';
import { collapsedGroupsKey, writeCollapsedGroups } from '../screens/collapsedGroups';
import { DEFAULT_PACKING_UI, rememberPackingUi } from '../screens/packingUi';
import { categoryRecords } from '../test/categoryFixture';
import { makeTrip, testContext } from '../test/fixture';
import { PackingTab } from './PackingTab';

const { categories, masterItems, tags } = categoryRecords();

/** A stand-in for the phone's localStorage. Its data outlives any one render, as the phone's does. */
function phoneStorage(): DateStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

let phone: ReturnType<typeof phoneStorage>;
let n = 0;
let tripId: string;
beforeEach(() => {
  phone = phoneStorage();
  vi.stubGlobal('localStorage', phone);
  tripId = `tab-trip-${++n}`; // the tab remembers its view per trip, so each test gets its own trip
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const trip = makeTrip({ id: tripId, flying: true });
  const [onMe, cabinBag, suitcase] = starterBags(tripId, true, testContext());
  const bags: Bag[] = [onMe, cabinBag, suitcase];
  const line = (masterId: string, extra: Partial<TripItem> = {}): TripItem => {
    const master = masterItems.find((m) => m.id === masterId)!;
    return { ...tripItemFromMaster(master, tripId, testContext()), id: `line-${masterId}`, ...extra };
  };
  const items = [
    line('item-swim-shorts'),
    line('item-passport', { bagId: suitcase.id, packed: true }),
    line('item-power-bank', { bagId: onMe.id }),
    { ...line('item-power-bank'), id: 'oneoff-test', masterItemId: null, name: 'Test one-off', categoryId: 'cat-ski', bagId: cabinBag.id },
    line('item-ski-goggles', { bagId: suitcase.id }),
  ];
  return { trip, bags, items, onMe, cabinBag, suitcase };
}

function render(change: (items: TripItem[]) => TripItem[] = (items) => items) {
  const { trip, bags, items: all } = setup();
  const items = change(all);
  return renderToStaticMarkup(createElement(PackingTab, { trip, bags, items, categories, masterItems, tags, occasions: [], go: () => {} }));
}

const labels = (html: string) => [...html.matchAll(/class="group-toggle" aria-label="([^"]*)"/g)].map((m) => m[1]);
const arrows = (html: string) => html.match(/class="group-arrow"/g)?.length ?? 0;
/** Whether a line is on screen: its row name is in the markup. */
const shows = (html: string, name: string) => html.includes(`<span class="row-name" data-packed="false">${name}</span>`) || html.includes(`<span class="row-name" data-packed="true">${name}</span>`);
const bagView = () => rememberPackingUi(tripId, { ...DEFAULT_PACKING_UI, mode: 'bag' });

describe('every group heading, in both views, has an arrow and a label', () => {
  it('category view: every category and Pack last, expanded to begin with', () => {
    const html = render();
    expect(labels(html)).toEqual([
      'Peptides and injection kit, 0 of 1 packed, expanded',
      'Documents and essentials, 1 of 1 packed, expanded',
      'Tech and chargers, 0 of 1 packed, expanded',
      'Ski gear, 0 of 1 packed, expanded',
      'Pack last, 0 of 1 packed, expanded',
    ]);
    expect(arrows(html)).toBe(5);
    for (const name of ['Swim shorts', 'Passport', 'Power bank', 'Test one-off', 'Ski goggles']) expect(shows(html, name)).toBe(true);
  });

  it('bag view: Unassigned and every bag, expanded to begin with', () => {
    bagView();
    const html = render();
    expect(labels(html)).toEqual([
      'Unassigned, 0 of 1 packed, expanded',
      'On me, 0 of 1 packed, expanded',
      'Cabin bag, 0 of 1 packed, expanded',
      'Suitcase, 1 of 2 packed, expanded',
    ]);
    expect(arrows(html)).toBe(4);
  });
});

describe('Collapse all and Expand all', () => {
  it('sit above the list, once, in both views', () => {
    for (const mode of ['category', 'bag'] as const) {
      rememberPackingUi(tripId, { ...DEFAULT_PACKING_UI, mode });
      const html = render();
      expect(html.match(/Collapse all/g)).toHaveLength(1);
      expect(html.match(/Expand all/g)).toHaveLength(1);
      expect(html.indexOf('Collapse all')).toBeLessThan(html.indexOf('<section class="group">'));
      expect(html.indexOf('Expand all')).toBeLessThan(html.indexOf('<section class="group">'));
    }
  });

  it('are at least 44 by 44 points: they are shared buttons, sized by the theme', () => {
    const html = render();
    expect(html).toContain('<button type="button" class="button secondary">Collapse all</button>');
    expect(html).toContain('<button type="button" class="button secondary">Expand all</button>');
  });
});

describe('the groups left collapsed when the app was last closed (rule 26)', () => {
  it('category view opens with those groups collapsed: heading and count showing, lines not', () => {
    // A previous run of the app collapsed two groups, then the app was closed. Nothing is in memory.
    writeCollapsedGroups(tripId, new Set(['category:cat-tech', 'pack-last']), phone);
    const html = render();
    expect(labels(html)).toEqual([
      'Peptides and injection kit, 0 of 1 packed, expanded',
      'Documents and essentials, 1 of 1 packed, expanded',
      'Tech and chargers, 0 of 1 packed, collapsed',
      'Ski gear, 0 of 1 packed, expanded',
      'Pack last, 0 of 1 packed, collapsed',
    ]);
    // The count is on the collapsed heading, and the lines are not on screen.
    expect(html).toMatch(/Tech and chargers<\/span><span class="group-counts"><span class="count">0 of 1<\/span>/);
    expect(shows(html, 'Power bank')).toBe(false);
    expect(shows(html, 'Ski goggles')).toBe(false);
    // The groups that were not collapsed still show theirs.
    for (const name of ['Swim shorts', 'Passport', 'Test one-off']) expect(shows(html, name)).toBe(true);
  });

  it('bag view opens with its collapsed groups collapsed, Pack last lines included', () => {
    bagView();
    const { suitcase } = setup();
    writeCollapsedGroups(tripId, new Set([`bag:${suitcase.id}`, 'unassigned']), phone);
    const html = render();
    expect(labels(html)).toEqual([
      'Unassigned, 0 of 1 packed, collapsed',
      'On me, 0 of 1 packed, expanded',
      'Cabin bag, 0 of 1 packed, expanded',
      'Suitcase, 1 of 2 packed, collapsed',
    ]);
    expect(shows(html, 'Passport')).toBe(false);
    expect(shows(html, 'Ski goggles')).toBe(false);
    expect(shows(html, 'Swim shorts')).toBe(false);
    expect(shows(html, 'Power bank')).toBe(true);
    // Suitcase is a hold bag on a flying trip, with a keep-in-cabin line in it: its warning count stays on the heading.
    expect(html).toContain('1 cabin warning');
  });

  it('keeps the two views’ groups apart: groups collapsed in category view do not collapse in bag view', () => {
    writeCollapsedGroups(tripId, new Set(['category:cat-tech', 'pack-last']), phone);
    bagView();
    expect(labels(render()).every((label) => label.endsWith('expanded'))).toBe(true);
  });

  it('each trip has its own: groups collapsed on another trip do not collapse here', () => {
    writeCollapsedGroups('some-other-trip', new Set(['category:cat-tech']), phone);
    expect(labels(render()).every((label) => label.endsWith('expanded'))).toBe(true);
    expect(phone.data.has(collapsedGroupsKey('some-other-trip'))).toBe(true);
  });

  it('a Remove button stays on a collapsed category heading', () => {
    writeCollapsedGroups(tripId, new Set(['category:cat-tech']), phone);
    const html = render();
    expect(html).toContain('aria-label="Remove Tech and chargers"');
  });
});

describe('while a search or filter is on (rule 26)', () => {
  const searching = (query: string) =>
    rememberPackingUi(tripId, { ...DEFAULT_PACKING_UI, filtersOpen: true, filter: { ...NO_PACKING_FILTER, query } });

  it('a collapsed group that has a match is shown expanded, with its heading and arrow switched off, and what is kept is not changed', () => {
    writeCollapsedGroups(tripId, new Set(['category:cat-tech', 'pack-last']), phone);
    const kept = phone.data.get(collapsedGroupsKey(tripId));
    searching('power');
    const html = render();
    expect(labels(html)).toEqual(['Tech and chargers, 0 of 1 packed, expanded']);
    expect(shows(html, 'Power bank')).toBe(true);
    expect(html).toMatch(/class="group-toggle" aria-label="[^"]*" disabled=""/);
    expect(phone.data.get(collapsedGroupsKey(tripId))).toBe(kept);
  });

  it('Collapse all and Expand all are switched off, so what is kept cannot change while groups are held open', () => {
    searching('power');
    const html = render();
    expect(html).toContain('<button type="button" class="button secondary" disabled="">Collapse all</button>');
    expect(html).toContain('<button type="button" class="button secondary" disabled="">Expand all</button>');
  });

  it('the To buy filter holds groups open too', () => {
    writeCollapsedGroups(tripId, new Set(['category:cat-tech']), phone);
    rememberPackingUi(tripId, { ...DEFAULT_PACKING_UI, filter: { ...NO_PACKING_FILTER, toBuy: true } });
    const html = render((items) => items.map((i) => (i.id === 'line-item-power-bank' ? { ...i, toBuy: true } : i)));
    expect(labels(html)).toEqual(['Tech and chargers, 0 of 1 packed, expanded']);
    expect(shows(html, 'Power bank')).toBe(true);
    expect(html).toMatch(/class="group-toggle" aria-label="[^"]*" disabled=""/);
  });

  it('the category filter holds groups open too', () => {
    writeCollapsedGroups(tripId, new Set(['category:cat-docs']), phone);
    rememberPackingUi(tripId, { ...DEFAULT_PACKING_UI, filter: { ...NO_PACKING_FILTER, categoryId: 'cat-docs' } });
    const html = render();
    expect(labels(html)).toEqual(['Documents and essentials, 1 of 1 packed, expanded']);
    expect(shows(html, 'Passport')).toBe(true);
  });

  it('clearing the search brings the collapsed groups back as they were kept, and the controls back on', () => {
    writeCollapsedGroups(tripId, new Set(['category:cat-tech']), phone);
    searching('power');
    render();
    rememberPackingUi(tripId, { ...DEFAULT_PACKING_UI, filtersOpen: true });
    const html = render();
    expect(labels(html)).toContain('Tech and chargers, 0 of 1 packed, collapsed');
    expect(shows(html, 'Power bank')).toBe(false);
    expect(html).not.toContain('disabled=""');
  });
});

describe('Remove on a heading', () => {
  it('is still only on category headings, collapsed or not: not on Pack last, and not in bag view', () => {
    writeCollapsedGroups(tripId, new Set(['pack-last']), phone);
    expect(render()).not.toContain('aria-label="Remove Pack last"');
    bagView();
    expect(render()).not.toMatch(/aria-label="Remove (Unassigned|On me|Cabin bag|Suitcase)"/);
  });
});
