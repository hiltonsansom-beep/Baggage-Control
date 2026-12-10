import { describe, expect, it } from 'vitest';
import { fixtureRecords, LATER } from '../test/fixture';
import { addTagToItems, countWithTag, moveItemsToCategory, removeTagFromItems } from './bulk';

const { masterItems } = fixtureRecords();
const ids = (...list: string[]) => new Set(list);
const names = (items: { name: string }[]) => items.map((i) => i.name);

describe('bulk edit: add a tag', () => {
  it('adds the tag to each selected item, keeping the tags it has', () => {
    const changed = addTagToItems(masterItems, ids('item-tshirt', 'item-ski-socks'), 'tag-city', LATER);
    expect(names(changed)).toEqual(['T-shirt', 'Ski socks']);
    expect(changed.find((i) => i.id === 'item-tshirt')?.tagIds).toEqual(['tag-city']);
    expect(changed.find((i) => i.id === 'item-ski-socks')?.tagIds).toEqual(['tag-ski', 'tag-city']);
    expect(changed.every((i) => i.updatedAt === LATER)).toBe(true);
  });

  it('skips selected items that already have it, and unselected items', () => {
    const changed = addTagToItems(masterItems, ids('item-ski-socks', 'item-swimsuit'), 'tag-ski', LATER);
    expect(names(changed)).toEqual(['Swimsuit']);
  });

  it('does nothing for an empty selection, and does not change the originals', () => {
    expect(addTagToItems(masterItems, ids(), 'tag-ski', LATER)).toEqual([]);
    addTagToItems(masterItems, ids('item-tshirt'), 'tag-ski', LATER);
    expect(masterItems.find((i) => i.id === 'item-tshirt')?.tagIds).toEqual([]);
  });
});

describe('bulk edit: remove a tag', () => {
  it('removes the tag from each selected item that has it, keeping other tags', () => {
    const changed = removeTagFromItems(masterItems, ids('item-sunglasses', 'item-swimsuit', 'item-tshirt'), 'tag-ski', LATER);
    expect(names(changed)).toEqual(['Sunglasses']);
    expect(changed[0].tagIds).toEqual(['tag-beach']);
    expect(changed[0].updatedAt).toBe(LATER);
  });

  it('leaves unselected items alone', () => {
    const changed = removeTagFromItems(masterItems, ids('item-sunglasses'), 'tag-ski', LATER);
    expect(changed.map((i) => i.id)).toEqual(['item-sunglasses']);
  });

  it('can empty an item of tags, making it untagged', () => {
    const changed = removeTagFromItems(masterItems, ids('item-ski-socks'), 'tag-ski', LATER);
    expect(changed[0].tagIds).toEqual([]);
  });
});

describe('bulk edit: move to another category', () => {
  it('moves selected items to the end of the category, taking the next free order values in alphabetical order (rule 23)', () => {
    // Documents already has Passport (1) and Boarding pass (2). T-shirt has a lower order than
    // Swimsuit in Clothes, but Swimsuit comes first alphabetically, so it takes 3.
    const changed = moveItemsToCategory(masterItems, ids('item-tshirt', 'item-swimsuit'), 'cat-docs', LATER);
    expect(changed.map((i) => [i.name, i.categoryId, i.order])).toEqual([
      ['Swimsuit', 'cat-docs', 3],
      ['T-shirt', 'cat-docs', 4],
    ]);
    expect(changed.every((i) => i.updatedAt === LATER)).toBe(true);
  });

  it('leaves items already in that category where they are', () => {
    const changed = moveItemsToCategory(masterItems, ids('item-passport', 'item-tshirt'), 'cat-docs', LATER);
    expect(names(changed)).toEqual(['T-shirt']);
  });

  it('moves into an empty category starting at 1', () => {
    const none = masterItems.filter((i) => i.categoryId !== 'cat-wash');
    const changed = moveItemsToCategory(none, ids('item-tshirt'), 'cat-wash', LATER);
    expect(changed[0].order).toBe(1);
  });

  it('changes nothing else about the item', () => {
    const before = masterItems.find((i) => i.id === 'item-passport')!;
    const [after] = moveItemsToCategory(masterItems, ids('item-passport'), 'cat-clothes', LATER);
    expect({ ...after, categoryId: before.categoryId, order: before.order, updatedAt: before.updatedAt }).toEqual(before);
  });
});

describe('bulk edit: counting', () => {
  it('counts how many selected items carry a tag', () => {
    expect(countWithTag(masterItems, ids('item-ski-socks', 'item-sunglasses', 'item-tshirt'), 'tag-ski')).toBe(2);
    expect(countWithTag(masterItems, ids(), 'tag-ski')).toBe(0);
  });
});
