// Which Packing tab groups are collapsed on each trip (SPEC.md, rule 26). Unlike the
// rest of what the Packing tab remembers (src/screens/packingUi.ts), it is kept on the
// phone, so it survives closing the app. It is kept outside the database, like the last
// exported date and the welcome screen's completion, so it is never part of the Backup
// file layout and an import does not change it.
//
// The storage is passed in, so this can be tested without a browser.
import { browserDateStore, type DateStore } from '../backup/lastExported';

/** One entry per trip: this, then the trip's ID. */
export const COLLAPSED_GROUPS_KEY = 'baggage-control-collapsed-groups';

export const collapsedGroupsKey = (tripId: string) => `${COLLAPSED_GROUPS_KEY}:${tripId}`;

/** The keys of the groups collapsed on a trip. Anything missing or unreadable means nothing is collapsed. */
export function readCollapsedGroups(tripId: string, store: DateStore | null = browserDateStore()): Set<string> {
  try {
    const text = store?.getItem(collapsedGroupsKey(tripId));
    const keys: unknown = text ? JSON.parse(text) : [];
    return new Set(Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * Keeps the collapsed groups of a trip. A phone that will not keep them must not break the
 * screen, so a failure returns false and the groups simply start expanded next time.
 */
export function writeCollapsedGroups(tripId: string, collapsed: ReadonlySet<string>, store: DateStore | null = browserDateStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(collapsedGroupsKey(tripId), JSON.stringify([...collapsed]));
    return true;
  } catch {
    return false;
  }
}
