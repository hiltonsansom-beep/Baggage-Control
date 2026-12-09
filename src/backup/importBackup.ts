import type { BaggageControlDB } from '../db/db';
import type { AllRecords } from '../db/types';
import { LIST_NAMES } from '../db/types';

/**
 * Replaces every record on the phone with the backup's records, in one
 * transaction: if anything fails, the existing data is left exactly as it was.
 * Only call this after the user has confirmed.
 */
export async function replaceAllData(db: BaggageControlDB, records: AllRecords): Promise<void> {
  const tables = LIST_NAMES.map((name) => db.tableFor(name));
  await db.transaction('rw', tables, async () => {
    for (const name of LIST_NAMES) {
      const table = db.tableFor(name);
      await table.clear();
      await table.bulkAdd(records[name]);
    }
  });
}
