// Which Packing tab groups are collapsed, kept per trip on the phone (SPEC.md, rule 26): outside the
// database, so it survives closing the app and is never part of the Backup file layout.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupJson, readAllData } from '../backup/exportBackup';
import { replaceAllData } from '../backup/importBackup';
import type { DateStore } from '../backup/lastExported';
import { BaggageControlDB } from '../db/db';
import { LIST_NAMES } from '../db/types';
import { collapseGroups, expandGroups, toggleGroup } from '../rules/packingCollapse';
import { packingRecords } from '../test/packingFixture';
import { COLLAPSED_GROUPS_KEY, collapsedGroupsKey, readCollapsedGroups, writeCollapsedGroups } from './collapsedGroups';

/** A stand-in for the phone's localStorage: its data outlives any one reader, as the phone's does. */
function phoneStorage(): DateStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const broken: DateStore = {
  getItem: () => {
    throw new Error('no storage');
  },
  setItem: () => {
    throw new Error('no storage');
  },
};

describe('kept per trip', () => {
  it('starts with nothing collapsed on a trip that has never had a group collapsed', () => {
    expect([...readCollapsedGroups('trip-1', phoneStorage())]).toEqual([]);
  });

  it('gives back what was written, for the trip it was written for', () => {
    const phone = phoneStorage();
    expect(writeCollapsedGroups('trip-1', new Set(['category:cat-tech', 'pack-last']), phone)).toBe(true);
    expect([...readCollapsedGroups('trip-1', phone)].sort()).toEqual(['category:cat-tech', 'pack-last']);
  });

  it('keeps each trip’s groups apart: collapsing on one trip changes no other', () => {
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['category:cat-tech']), phone);
    writeCollapsedGroups('trip-2', new Set(['unassigned']), phone);
    expect([...readCollapsedGroups('trip-1', phone)]).toEqual(['category:cat-tech']);
    expect([...readCollapsedGroups('trip-2', phone)]).toEqual(['unassigned']);
    expect([...readCollapsedGroups('trip-3', phone)]).toEqual([]);
    expect(phone.data.has(collapsedGroupsKey('trip-1'))).toBe(true);
    expect(phone.data.has(collapsedGroupsKey('trip-2'))).toBe(true);
  });

  it('changing one trip’s groups leaves the other trip’s stored value exactly as it was', () => {
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['category:cat-tech']), phone);
    const before = phone.data.get(collapsedGroupsKey('trip-1'));
    writeCollapsedGroups('trip-2', new Set(['pack-last', 'unassigned']), phone);
    expect(phone.data.get(collapsedGroupsKey('trip-1'))).toBe(before);
  });

  it('keeps both views’ groups for a trip together, since their keys never clash', () => {
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['category:cat-tech', 'bag:bag-1']), phone);
    expect([...readCollapsedGroups('trip-1', phone)].sort()).toEqual(['bag:bag-1', 'category:cat-tech']);
  });
});

describe('survives closing and reopening the app', () => {
  it('a reader created afterwards, over the same phone storage, finds the groups as they were left', () => {
    const phone = phoneStorage();
    // The first run of the app: two groups collapsed, then a third, then one expanded again.
    let collapsed: ReadonlySet<string> = readCollapsedGroups('trip-1', phone);
    for (const key of ['category:cat-tech', 'pack-last', 'category:cat-docs']) {
      collapsed = toggleGroup(collapsed, key);
      writeCollapsedGroups('trip-1', collapsed, phone);
    }
    collapsed = toggleGroup(collapsed, 'pack-last');
    writeCollapsedGroups('trip-1', collapsed, phone);

    // The app is closed. Nothing is in memory now. The next run reads the phone's storage.
    const reopened = readCollapsedGroups('trip-1', { getItem: (key) => phone.getItem(key), setItem: () => {} });
    expect([...reopened].sort()).toEqual(['category:cat-docs', 'category:cat-tech']);
  });

  it('survives the module being loaded afresh, as a reload does, because it lives in the storage and not in memory', async () => {
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['unassigned', 'bag:bag-1']), phone);
    vi.resetModules();
    const fresh = await import('./collapsedGroups');
    expect([...fresh.readCollapsedGroups('trip-1', phone)].sort()).toEqual(['bag:bag-1', 'unassigned']);
  });

  it('Collapse all and Expand all are kept the same way', () => {
    const phone = phoneStorage();
    const keys = ['category:cat-docs', 'category:cat-tech', 'pack-last'];
    writeCollapsedGroups('trip-1', collapseGroups(readCollapsedGroups('trip-1', phone), keys), phone);
    expect([...readCollapsedGroups('trip-1', phone)].sort()).toEqual(keys);
    writeCollapsedGroups('trip-1', expandGroups(readCollapsedGroups('trip-1', phone), keys), phone);
    expect([...readCollapsedGroups('trip-1', phone)]).toEqual([]);
  });

  it('a group that no longer exists is simply kept and ignored: it does not stop the others being read', () => {
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['category:cat-gone', 'category:cat-docs']), phone);
    expect(readCollapsedGroups('trip-1', phone).has('category:cat-docs')).toBe(true);
  });
});

describe('not part of the database or the backup file (SPEC.md, "Backup file layout")', () => {
  let db: BaggageControlDB | undefined;
  afterEach(async () => {
    await db?.delete();
    db = undefined;
  });

  it('is kept under its own key in the phone’s storage, and adds no list to the nine in the layout', () => {
    expect(COLLAPSED_GROUPS_KEY).toBe('baggage-control-collapsed-groups');
    expect(collapsedGroupsKey('trip-1')).toBe('baggage-control-collapsed-groups:trip-1');
    expect(LIST_NAMES).toEqual(['categories', 'tags', 'masterItems', 'taskTemplates', 'trips', 'bags', 'tripItems', 'occasions', 'tripTasks']);
  });

  it('is never written to a backup file', async () => {
    db = new BaggageControlDB('collapsed-groups-backup-test');
    await replaceAllData(db, packingRecords());
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['category:cat-tech']), phone);
    const file = backupJson(await readAllData(db));
    expect(file).not.toContain('collapsed');
    expect(file).not.toContain('category:cat-tech');
    expect(Object.keys(JSON.parse(file) as object).sort()).toEqual(['format', 'version', ...LIST_NAMES].sort());
  });

  it('is not changed by an import, which replaces the database and nothing else', async () => {
    db = new BaggageControlDB('collapsed-groups-import-test');
    const phone = phoneStorage();
    writeCollapsedGroups('trip-1', new Set(['category:cat-tech']), phone);
    await replaceAllData(db, packingRecords());
    expect([...readCollapsedGroups('trip-1', phone)]).toEqual(['category:cat-tech']);
  });
});

describe('a phone that will not keep it, or holds something unreadable', () => {
  it('reads as nothing collapsed, and never throws', () => {
    expect([...readCollapsedGroups('trip-1', broken)]).toEqual([]);
    expect([...readCollapsedGroups('trip-1', null)]).toEqual([]);
  });

  it('a failed write returns false and never throws, so the screen is not broken', () => {
    expect(writeCollapsedGroups('trip-1', new Set(['pack-last']), broken)).toBe(false);
    expect(writeCollapsedGroups('trip-1', new Set(['pack-last']), null)).toBe(false);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['JSON that is not a list', '{"pack-last":true}'],
    ['a number', '3'],
    ['null', 'null'],
    ['an empty string', ''],
  ])('%s reads as nothing collapsed', (_label, stored) => {
    const phone = phoneStorage();
    phone.data.set(collapsedGroupsKey('trip-1'), stored);
    expect([...readCollapsedGroups('trip-1', phone)]).toEqual([]);
  });

  it('ignores anything in the list that is not a group key', () => {
    const phone = phoneStorage();
    phone.data.set(collapsedGroupsKey('trip-1'), JSON.stringify(['pack-last', 4, null, { a: 1 }, 'unassigned']));
    expect([...readCollapsedGroups('trip-1', phone)].sort()).toEqual(['pack-last', 'unassigned']);
  });
});
