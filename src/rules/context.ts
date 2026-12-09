// Rule functions never read the clock or make IDs themselves. They take a
// context, so tests can pass fixed values and get repeatable results.

export interface RuleContext {
  /** ISO 8601 date-time used for createdAt, updatedAt and deletedAt. */
  now: string;
  /** Makes a new permanent ID. */
  newId: () => string;
}

export function liveContext(): RuleContext {
  return { now: new Date().toISOString(), newId: () => crypto.randomUUID() };
}

/** True when a record has not been deleted. Lists ignore deleted records. */
export function isLive(record: { deletedAt: string | null }): boolean {
  return record.deletedAt === null;
}
