// The Packing tab (SPEC.md, "Packing tab behaviour" and rules 9, 10 and 11):
// turns a trip's lines into the groups shown on screen, in category view or
// bag view. Pure, so the grouping, counts and filtering can be tested.
//
// Details where SPEC.md is silent are recorded in SPEC.md, "Packing and Bags
// in phase 4": counts are always full totals (they ignore hide-ticked, search
// and filters), a group is shown while any of its lines matches the search and
// filters, and the tag filter uses the master item's current tags.
import type { Bag, Category, MasterItem, Occasion, TripItem } from '../db/types';
import { matchesSearch } from '../masterfile/search';
import { bagWarningCount } from './cabin';
import { isLive } from './context';
import { isGroupCollapsed, type CollapsedGroups } from './packingCollapse';
import { groupTripItems, sortTripItems } from './tripItemGroups';

export type PackingMode = 'category' | 'bag';

export interface PackingFilter {
  query: string;
  /** null means all categories. */
  categoryId: string | null;
  /** null means all tags. */
  tagId: string | null;
  /** True shows only lines with to buy set. */
  toBuy: boolean;
}

export const NO_PACKING_FILTER: PackingFilter = { query: '', categoryId: null, tagId: null, toBuy: false };

export function isFilteringPacking(filter: PackingFilter): boolean {
  return filter.query.trim() !== '' || filter.categoryId !== null || filter.tagId !== null || filter.toBuy;
}

/** How long a ticked line stays visible, with hide-ticked on, so a mis-tap can be undone. */
export const TICK_UNDO_MS = 4000;

export interface PackingGroup {
  /** Stable key for React. */
  key: string;
  title: string;
  /**
   * Category view: the category this group shows, which gets a Remove button on
   * its heading (SPEC.md, "Bulk actions on the Packing tab in phase 7b"). Null for
   * Pack last, for lines with no category, and for every group in bag view.
   */
  categoryId: string | null;
  /** Ticked lines in the whole group. Never changed by hide-ticked, search or filters. */
  packed: number;
  /** All lines in the whole group. Never changed by hide-ticked, search or filters. */
  total: number;
  /** Bag view, hold bag on a flying trip: keep-in-cabin lines it holds. Otherwise 0. */
  warnings: number;
  /**
   * Shown collapsed (rule 26): only its heading, with its count, is on screen. Never while a search or
   * filter is on. A collapsed group has no lines to show, so none of its lines is on screen.
   */
  collapsed: boolean;
  /** Lines to show. */
  lines: TripItem[];
  /** Bag view only: pack-last lines, shown below a Pack last divider. Always empty in category view. */
  lastLines: TripItem[];
}

export interface PackingViewInput {
  mode: PackingMode;
  flying: boolean;
  categories: readonly Category[];
  /** Used for the tag filter. */
  masterItems: readonly MasterItem[];
  bags: readonly Bag[];
  items: readonly TripItem[];
  /** The trip's occasions. Used to order occasion items and to search by occasion name. */
  occasions?: readonly Occasion[];
  filter: PackingFilter;
  hideTicked: boolean;
  /** Lines ticked a moment ago. With hide-ticked on they stay visible until the moment passes. */
  lingering: ReadonlySet<string>;
  /** The keys of the collapsed groups, as kept for the trip (rule 26). None are collapsed when left out. */
  collapsed?: CollapsedGroups;
}

const notNull = <T>(value: T | null): value is T => value !== null;

export function buildPackingView(input: PackingViewInput): PackingGroup[] {
  const { mode, flying, categories, masterItems, bags, items, filter, hideTicked, lingering } = input;
  const occasions = input.occasions ?? [];
  const live = items.filter(isLive);
  const keptCollapsed = input.collapsed ?? new Set<string>();
  const filtering = isFilteringPacking(filter);
  const masterTags = new Map(masterItems.map((m) => [m.id, m.tagIds]));
  const occasionNames = new Map(occasions.filter(isLive).map((o) => [o.id, o.name]));

  // Search looks at the name. An occasion item is also found by its description and its occasion's name.
  const searchText = (item: TripItem): string =>
    item.occasionId === null ? item.name : `${item.name} ${item.occasionDescription} ${occasionNames.get(item.occasionId) ?? ''}`;

  const matches = (item: TripItem): boolean =>
    matchesSearch(searchText(item), filter.query) &&
    (filter.categoryId === null || item.categoryId === filter.categoryId) &&
    (filter.tagId === null ||
      (item.masterItemId !== null && (masterTags.get(item.masterItemId) ?? []).includes(filter.tagId))) &&
    (!filter.toBuy || item.toBuy);

  const shown = (item: TripItem): boolean => !(hideTicked && item.packed && !lingering.has(item.id));

  /** `all` is every line in the group, in display order. Null when no line matches the search and filters. */
  const makeGroup = (
    key: string,
    title: string,
    all: TripItem[],
    warnings: number,
    splitPackLast: boolean,
    categoryId: string | null = null,
  ) => {
    if (!all.some(matches)) return null;
    // Rule 26: a collapsed group keeps its heading and its counts but shows no lines, so none is on screen.
    const collapsed = isGroupCollapsed(keptCollapsed, key, filtering);
    const visible = collapsed ? [] : all.filter(matches).filter(shown);
    const group: PackingGroup = {
      key,
      title,
      categoryId,
      packed: all.filter((i) => i.packed).length,
      total: all.length,
      warnings,
      collapsed,
      lines: splitPackLast ? visible.filter((i) => !i.packLast) : visible,
      lastLines: splitPackLast ? visible.filter((i) => i.packLast) : [],
    };
    return group;
  };

  if (mode === 'category') {
    // Rule 10: pack-last lines leave their category and form one group at the end. Rule 23: that
    // group is in name order across every category, like each category's own lines.
    const regular = groupTripItems(categories, live.filter((i) => !i.packLast), occasions);
    const last = sortTripItems(live.filter((i) => i.packLast), occasions);
    return [
      ...regular.map((g) => makeGroup(`category:${g.category.id}`, g.category.name, g.items, 0, false, g.category.id || null)),
      makeGroup('pack-last', 'Pack last', last, 0, false),
    ].filter(notNull);
  }

  // Rule 23: one list in name order across every category. Each bag, Unassigned and each Pack last
  // divider draw their lines from it, so they are in name order too.
  const ordered = sortTripItems(live, occasions);
  const liveBags = bags.filter(isLive).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const knownBagIds = new Set(liveBags.map((b) => b.id));
  return [
    // Rule 11: Unassigned sits at the top. A line whose bag is gone counts as unassigned.
    makeGroup('unassigned', 'Unassigned', ordered.filter((i) => i.bagId === null || !knownBagIds.has(i.bagId)), 0, true),
    ...liveBags.map((bag) =>
      makeGroup(`bag:${bag.id}`, bag.name, ordered.filter((i) => i.bagId === bag.id), bagWarningCount(flying, bag, live), true),
    ),
  ].filter(notNull);
}
