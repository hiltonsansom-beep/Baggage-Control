import { describe, expect, it } from 'vitest';
import { fixtureRecords } from '../test/fixture';
import {
  activeItems,
  archivedItems,
  filterItems,
  groupByCategory,
  isFiltering,
  matchesFilter,
  NO_CATEGORY,
  NO_FILTER,
} from './filter';

const { masterItems, categories } = fixtureRecords();
const active = activeItems(masterItems);
const names = (items: { name: string }[]) => items.map((i) => i.name).sort();

describe('Masterfile lists', () => {
  it('shows active items only: no archived, no deleted', () => {
    const withDeleted = masterItems.map((m) =>
      m.id === 'item-umbrella' ? { ...m, deletedAt: '2027-01-01T00:00:00.000Z' } : m,
    );
    expect(names(activeItems(withDeleted))).not.toContain('Old hat');
    expect(names(activeItems(withDeleted))).not.toContain('Umbrella');
    expect(activeItems(withDeleted)).toHaveLength(7);
  });

  it('shows archived items in the archived view only', () => {
    expect(names(archivedItems(masterItems))).toEqual(['Old hat']);
  });
});

describe('Masterfile filters on their own', () => {
  it('search alone', () => {
    expect(names(filterItems(active, { ...NO_FILTER, query: 'sock' }))).toEqual(['Ski socks']);
  });

  it('category alone', () => {
    expect(names(filterItems(active, { ...NO_FILTER, categoryId: 'cat-docs' }))).toEqual([
      'Boarding pass',
      'Passport',
    ]);
  });

  it('tag alone, including a system tag', () => {
    expect(names(filterItems(active, { ...NO_FILTER, tagId: 'tag-beach' }))).toEqual(['Sunglasses', 'Swimsuit']);
    expect(names(filterItems(active, { ...NO_FILTER, tagId: 'tag-flying' }))).toEqual(['Boarding pass']);
  });

  it('no filter keeps everything', () => {
    expect(filterItems(active, NO_FILTER)).toHaveLength(active.length);
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(isFiltering({ ...NO_FILTER, query: ' ' })).toBe(false);
    expect(isFiltering({ ...NO_FILTER, tagId: 'tag-ski' })).toBe(true);
  });
});

describe('Masterfile filters combined', () => {
  it('search and category', () => {
    // "s" is in Ski socks, Sunglasses, Swimsuit, T-shirt, Passport, Boarding pass...
    const result = filterItems(active, { query: 's', categoryId: 'cat-docs', tagId: null });
    expect(names(result)).toEqual(['Boarding pass', 'Passport']);
    expect(names(filterItems(active, { query: 'sun', categoryId: 'cat-docs', tagId: null }))).toEqual([]);
  });

  it('category and tag', () => {
    expect(names(filterItems(active, { query: '', categoryId: 'cat-clothes', tagId: 'tag-ski' }))).toEqual([
      'Ski socks',
      'Sunglasses',
    ]);
    expect(filterItems(active, { query: '', categoryId: 'cat-wash', tagId: 'tag-ski' })).toEqual([]);
  });

  it('search and tag', () => {
    expect(names(filterItems(active, { query: 'sun', categoryId: null, tagId: 'tag-beach' }))).toEqual(['Sunglasses']);
    expect(filterItems(active, { query: 'sun', categoryId: null, tagId: 'tag-city' })).toEqual([]);
  });

  it('search, category and tag together', () => {
    const all = { query: 'glass', categoryId: 'cat-clothes', tagId: 'tag-ski' };
    expect(names(filterItems(active, all))).toEqual(['Sunglasses']);
    expect(filterItems(active, { ...all, tagId: 'tag-borders' })).toEqual([]);
    expect(filterItems(active, { ...all, categoryId: 'cat-docs' })).toEqual([]);
  });

  it('checks one item at a time', () => {
    const socks = masterItems.find((m) => m.id === 'item-ski-socks')!;
    expect(matchesFilter(socks, { query: 'ski', categoryId: 'cat-clothes', tagId: 'tag-ski' })).toBe(true);
    expect(matchesFilter(socks, { query: 'ski', categoryId: 'cat-clothes', tagId: 'tag-beach' })).toBe(false);
  });
});

describe('Masterfile grouping', () => {
  it('groups by category in category order, items in alphabetical order (rule 23)', () => {
    const groups = groupByCategory(categories, active);
    expect(groups.map((g) => g.category.name)).toEqual(['Clothes', 'Wash bag', 'Documents']);
    expect(groups[0].items.map((i) => i.name)).toEqual(['Ski socks', 'Sunglasses', 'Swimsuit', 'T-shirt', 'Umbrella']);
    expect(groups[2].items.map((i) => i.name)).toEqual(['Boarding pass', 'Passport']);
  });

  it('follows the category order, not the order the categories were listed in', () => {
    const reversed = [...categories].reverse();
    expect(groupByCategory(reversed, active).map((g) => g.category.id)).toEqual(['cat-clothes', 'cat-wash', 'cat-docs']);
    const reordered = categories.map((c) => (c.id === 'cat-docs' ? { ...c, order: 0 } : c));
    expect(groupByCategory(reordered, active)[0].category.id).toBe('cat-docs');
  });

  it('ignores the order field: the order items are stored in decides nothing', () => {
    const reversed = active.map((i) => ({ ...i, order: 100 - i.order }));
    expect(groupByCategory(categories, reversed)[0].items.map((i) => i.name)).toEqual([
      'Ski socks',
      'Sunglasses',
      'Swimsuit',
      'T-shirt',
      'Umbrella',
    ]);
    expect(groupByCategory(categories, [...active].reverse())[0].items.map((i) => i.name)).toEqual([
      'Ski socks',
      'Sunglasses',
      'Swimsuit',
      'T-shirt',
      'Umbrella',
    ]);
  });

  it('leaves out empty categories', () => {
    const groups = groupByCategory(categories, filterItems(active, { ...NO_FILTER, categoryId: 'cat-wash' }));
    expect(groups.map((g) => g.category.id)).toEqual(['cat-wash']);
  });

  it('puts items with a missing or deleted category in a final "No category" group', () => {
    const lostCategory = categories.map((c) => (c.id === 'cat-wash' ? { ...c, deletedAt: '2027-01-01T00:00:00.000Z' } : c));
    const groups = groupByCategory(lostCategory, active);
    expect(groups.at(-1)?.category).toEqual(NO_CATEGORY);
    expect(groups.at(-1)?.items.map((i) => i.name)).toEqual(['Toothbrush']);
  });
});
