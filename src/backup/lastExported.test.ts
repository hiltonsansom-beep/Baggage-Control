import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BaggageControlDB } from '../db/db';
import { fixtureRecords } from '../test/fixture';
import { backupFile, saveAndRecord, type SaveTarget } from './exportBackup';
import { replaceAllData } from './importBackup';
import {
  browserDateStore,
  LAST_EXPORTED_KEY,
  lastExportedLine,
  readLastExported,
  recordExport,
  STALE_AFTER_DAYS,
  type DateStore,
} from './lastExported';

/** A store that behaves like localStorage, so nothing here touches a browser. */
function memoryStore(initial: Record<string, string> = {}): DateStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-10T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

describe('keeping the date on the phone', () => {
  it('has never been exported until a date is recorded', () => {
    expect(readLastExported(memoryStore())).toBeNull();
  });

  it('reads back the moment that was recorded', () => {
    const store = memoryStore();
    expect(recordExport(new Date('2026-12-09T14:32:10.000Z'), store)).toBe(true);
    expect(readLastExported(store)?.toISOString()).toBe('2026-12-09T14:32:10.000Z');
  });

  it('keeps only the latest export', () => {
    const store = memoryStore();
    recordExport(new Date('2026-11-01T09:00:00.000Z'), store);
    recordExport(new Date('2026-12-09T14:32:00.000Z'), store);
    expect(readLastExported(store)?.toISOString()).toBe('2026-12-09T14:32:00.000Z');
  });

  it('treats a stored value that is not a date as never exported', () => {
    expect(readLastExported(memoryStore({ [LAST_EXPORTED_KEY]: 'yesterday-ish' }))).toBeNull();
    expect(readLastExported(memoryStore({ [LAST_EXPORTED_KEY]: '' }))).toBeNull();
  });

  it('does not turn a good export into an error when the phone will not keep the date', () => {
    const refusing: DateStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    expect(recordExport(NOW, refusing)).toBe(false);
    expect(readLastExported(refusing)).toBeNull();
    expect(recordExport(NOW, null)).toBe(false);
    expect(readLastExported(null)).toBeNull();
  });

  it('uses the phone’s localStorage where there is one, and gives null, rather than failing, where there is none or it will not open', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    try {
      const phone = memoryStore();
      Object.defineProperty(globalThis, 'localStorage', { value: phone, configurable: true });
      expect(browserDateStore()).toBe(phone);

      Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });
      expect(browserDateStore()).toBeNull();

      // Some private modes throw just from looking at it.
      Object.defineProperty(globalThis, 'localStorage', {
        get() {
          throw new DOMException('Access is denied', 'SecurityError');
        },
        configurable: true,
      });
      expect(browserDateStore()).toBeNull();
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('is kept apart from the database: an import changes nothing about it, and no backup file holds it', async () => {
    const store = memoryStore();
    recordExport(new Date('2026-12-09T14:32:00.000Z'), store);
    const db = new BaggageControlDB('last-exported-test-1');
    try {
      await replaceAllData(db, fixtureRecords());
      expect(readLastExported(store)?.toISOString()).toBe('2026-12-09T14:32:00.000Z');
      expect(await backupFile(fixtureRecords()).text()).not.toContain(LAST_EXPORTED_KEY);
    } finally {
      await db.delete();
    }
  });
});

describe('the last exported line', () => {
  it('says Never exported when there has been no export', () => {
    expect(lastExportedLine(null, true, NOW).text).toBe('Never exported');
    expect(lastExportedLine(null, false, NOW).text).toBe('Never exported');
  });

  it('shows the date and time of the last export in the phone’s own time', () => {
    const when = new Date('2026-12-09T14:32:00.000Z');
    expect(lastExportedLine(when, true, NOW, 'UTC').text).toBe('Last exported: 9 Dec 2026, 14:32');
    expect(lastExportedLine(when, true, NOW, 'Asia/Tokyo').text).toBe('Last exported: 9 Dec 2026, 23:32');
    // A 24-hour clock, so just after midnight is 00:05 and not 24:05.
    expect(lastExportedLine(new Date('2026-12-09T00:05:00.000Z'), true, NOW, 'UTC').text).toBe('Last exported: 9 Dec 2026, 00:05');
  });

  describe('the warning, while the phone holds data', () => {
    it('warns when there has never been an export', () => {
      expect(lastExportedLine(null, true, NOW).warn).toBe(true);
    });

    it('stops warning at 30 days: the limit is 30 days and the warning starts after it', () => {
      expect(STALE_AFTER_DAYS).toBe(30);
      expect(lastExportedLine(daysAgo(0), true, NOW).warn).toBe(false);
      expect(lastExportedLine(daysAgo(29), true, NOW).warn).toBe(false);
      expect(lastExportedLine(new Date(NOW.getTime() - 30 * DAY + 1), true, NOW).warn).toBe(false); // a millisecond short of 30 days
      expect(lastExportedLine(daysAgo(30), true, NOW).warn).toBe(false); // exactly 30 days is not more than 30
      expect(lastExportedLine(new Date(NOW.getTime() - 30 * DAY - 1), true, NOW).warn).toBe(true); // a millisecond over
      expect(lastExportedLine(daysAgo(31), true, NOW).warn).toBe(true);
      expect(lastExportedLine(daysAgo(400), true, NOW).warn).toBe(true);
    });

    it('does not warn about an export dated in the future, such as after the phone’s clock was changed', () => {
      expect(lastExportedLine(new Date(NOW.getTime() + 5 * DAY), true, NOW).warn).toBe(false);
    });
  });

  describe('with nothing on the phone', () => {
    it('never warns, because there is nothing to lose', () => {
      expect(lastExportedLine(null, false, NOW).warn).toBe(false);
      expect(lastExportedLine(daysAgo(90), false, NOW).warn).toBe(false);
    });
  });
});

describe('the date is recorded only when an export finishes', () => {
  const file = backupFile(fixtureRecords(), new Date(2026, 11, 9));
  const FINISHED = new Date('2026-12-09T16:45:00.000Z');

  function target(overrides: Partial<SaveTarget> = {}): SaveTarget & { download: ReturnType<typeof vi.fn> } {
    return {
      canShare: vi.fn(() => true),
      share: vi.fn(async () => undefined),
      download: vi.fn(),
      ...overrides,
    } as SaveTarget & { download: ReturnType<typeof vi.fn> };
  }
  const earlier = '2026-11-20T08:00:00.000Z';

  it('records it when the share sheet saves the file', async () => {
    const store = memoryStore();
    expect(await saveAndRecord(file, target(), store, () => FINISHED)).toBe('shared');
    expect(readLastExported(store)?.toISOString()).toBe(FINISHED.toISOString());
  });

  it('records it when the file is downloaded instead', async () => {
    const store = memoryStore();
    const download = target({ canShare: vi.fn(() => false) });
    expect(await saveAndRecord(file, download, store, () => FINISHED)).toBe('downloaded');
    expect(download.download).toHaveBeenCalledWith(file);
    expect(readLastExported(store)?.toISOString()).toBe(FINISHED.toISOString());
  });

  it('records it when sharing fails and the download works', async () => {
    const store = memoryStore();
    const t = target({ share: vi.fn(async () => Promise.reject(new DOMException('No', 'NotAllowedError'))) });
    expect(await saveAndRecord(file, t, store, () => FINISHED)).toBe('downloaded');
    expect(readLastExported(store)?.toISOString()).toBe(FINISHED.toISOString());
  });

  it('records nothing when the share sheet is closed without saving, and leaves the earlier date as it was', async () => {
    const store = memoryStore({ [LAST_EXPORTED_KEY]: earlier });
    const t = target({ share: vi.fn(async () => Promise.reject(new DOMException('Share cancelled', 'AbortError'))) });
    expect(await saveAndRecord(file, t, store, () => FINISHED)).toBe('cancelled');
    expect(store.data.get(LAST_EXPORTED_KEY)).toBe(earlier);
    expect(t.download).not.toHaveBeenCalled();
  });

  it('records nothing the first time either, so a closed share sheet leaves it at Never exported', async () => {
    const store = memoryStore();
    const t = target({ share: vi.fn(async () => Promise.reject(new DOMException('Share cancelled', 'AbortError'))) });
    await saveAndRecord(file, t, store, () => FINISHED);
    expect(readLastExported(store)).toBeNull();
    expect(lastExportedLine(readLastExported(store), true, FINISHED).text).toBe('Never exported');
  });

  it('records nothing when the export fails, and the failure still reaches the screen', async () => {
    const store = memoryStore({ [LAST_EXPORTED_KEY]: earlier });
    const t = target({
      canShare: vi.fn(() => false),
      download: vi.fn(() => {
        throw new DOMException('full', 'QuotaExceededError');
      }),
    });
    await expect(saveAndRecord(file, t, store, () => FINISHED)).rejects.toThrow();
    expect(store.data.get(LAST_EXPORTED_KEY)).toBe(earlier);
  });

  it('records when the export finished, not when it started', async () => {
    const store = memoryStore();
    let clock = new Date('2026-12-09T16:00:00.000Z');
    const t = target({
      share: vi.fn(async () => {
        clock = new Date('2026-12-09T16:00:07.000Z'); // the user takes a few seconds to choose Save to Files
      }),
    });
    await saveAndRecord(file, t, store, () => clock);
    expect(readLastExported(store)?.toISOString()).toBe('2026-12-09T16:00:07.000Z');
  });

  it('still opens the share sheet before anything is awaited, so it stays tied to the tap', () => {
    const t = target();
    void saveAndRecord(file, t, memoryStore(), () => FINISHED);
    expect(t.share).toHaveBeenCalledTimes(1);
  });

  it('is still a good export when the phone will not keep the date', async () => {
    const refusing: DateStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    expect(await saveAndRecord(file, target(), refusing, () => FINISHED)).toBe('shared');
    expect(await saveAndRecord(file, target(), null, () => FINISHED)).toBe('shared');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
