import { describe, expect, it } from 'vitest';
import type { Tag } from '../db/types';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import { activeItems } from './filter';
import {
  archivedTags,
  archiveTag,
  createActivityTag,
  isSystemTag,
  MAX_TAG_NAME_LENGTH,
  renameTag,
  restoreTag,
  selectableTags,
  validateTagName,
} from './tagManagement';

const { tags, masterItems } = fixtureRecords();
const tag = (id: string) => tags.find((t) => t.id === id)!;

describe('tag names', () => {
  it('accepts a new name', () => {
    expect(validateTagName('Hiking', tags)).toBeNull();
  });

  it('rejects an empty or very long name', () => {
    expect(validateTagName('  ', tags)).toMatch(/name/);
    expect(validateTagName('x'.repeat(MAX_TAG_NAME_LENGTH + 1), tags)).toMatch(/characters/);
  });

  it('rejects a name already used, ignoring case, accents and spacing', () => {
    expect(validateTagName('ski', tags)).toMatch(/already exists/);
    expect(validateTagName('  SKI ', tags)).toMatch(/already exists/);
    expect(validateTagName('Crossing Borders', tags)).toMatch(/already exists/); // a system tag
  });

  it('rejects a name used by an archived tag, and says so', () => {
    const withArchived = tags.map((t) => (t.id === 'tag-city' ? { ...t, archived: true } : t));
    expect(validateTagName('City', withArchived)).toMatch(/archived/);
  });

  it('lets a tag keep its own name when renamed (for example to change the case)', () => {
    expect(validateTagName('SKI', tags, 'tag-ski')).toBeNull();
    expect(validateTagName('Beach', tags, 'tag-ski')).toMatch(/already exists/);
  });
});

describe('activity tags: create, rename, archive, restore', () => {
  it('creates an activity tag with a new id, not archived', () => {
    expect(createActivityTag('  Hiking ', testContext())).toEqual({
      id: 'new-1',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      name: 'Hiking',
      kind: 'activity',
      archived: false,
    });
  });

  it('renames, keeping the id so items stay tagged', () => {
    const renamed = renameTag(tag('tag-ski'), ' Skiing ', LATER);
    expect(renamed).toMatchObject({ id: 'tag-ski', name: 'Skiing', updatedAt: LATER });
    const stillTagged = masterItems.filter((m) => m.tagIds.includes(renamed.id));
    expect(stillTagged.length).toBe(2);
  });

  it('archives and restores, leaving items tagged throughout', () => {
    const archived = archiveTag(tag('tag-ski'), LATER);
    expect(archived).toMatchObject({ archived: true, deletedAt: null });
    expect(masterItems.find((m) => m.id === 'item-ski-socks')?.tagIds).toContain('tag-ski');
    const restored = restoreTag(archived, LATER);
    expect(restored.archived).toBe(false);
    expect({ ...restored, updatedAt: NOW }).toEqual(tag('tag-ski'));
  });

  it('is harmless to archive an archived tag or restore an active one', () => {
    const archived = archiveTag(tag('tag-ski'), LATER);
    expect(archiveTag(archived, LATER)).toBe(archived);
    expect(restoreTag(tag('tag-ski'), LATER)).toBe(tag('tag-ski'));
  });
});

describe('system tags cannot be changed', () => {
  it.each(['tag-flying', 'tag-borders'])('%s cannot be renamed, archived or restored', (id) => {
    expect(isSystemTag(tag(id))).toBe(true);
    expect(() => renameTag(tag(id), 'Other', LATER)).toThrow(/system tag/);
    expect(() => archiveTag(tag(id), LATER)).toThrow(/system tag/);
    expect(() => restoreTag(tag(id), LATER)).toThrow(/system tag/);
  });

  it('is recognised by its fixed id even if the kind is wrong', () => {
    const odd: Tag = { ...tag('tag-flying'), kind: 'activity' };
    expect(isSystemTag(odd)).toBe(true);
    expect(isSystemTag(tag('tag-ski'))).toBe(false);
  });
});

describe('tag lists', () => {
  it('offers system tags first, then activity tags by name, leaving out archived and deleted ones', () => {
    const list = tags.map((t) =>
      t.id === 'tag-city' ? { ...t, archived: true } : t.id === 'tag-beach' ? { ...t, deletedAt: NOW } : t,
    );
    expect(selectableTags(list).map((t) => t.name)).toEqual(['Crossing borders', 'Flying', 'Ski']);
  });

  it('lists archived activity tags for restoring', () => {
    const list = tags.map((t) => (t.id === 'tag-city' ? { ...t, archived: true } : t));
    expect(archivedTags(list).map((t) => t.name)).toEqual(['City']);
  });

  it('still shows items that carry an archived tag', () => {
    expect(activeItems(masterItems.filter((m) => m.tagIds.includes('tag-city'))).map((m) => m.name)).toEqual(['Umbrella']);
  });
});
