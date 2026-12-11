// The one alphabetical order for items (SPEC.md, rule 23). Every list that shows
// items within a category or group is sorted here, so no two lists can disagree:
// the Masterfile and its archived view, Add to trip, the occasion item picker,
// the items under an occasion, and both Packing tab views.
//
// Names compare in UK English and ignore case and accents (`sensitivity: 'base'`),
// so "ski goggles" and "Ski goggles" are the same name and "é" sorts with "e".
// Spaces and punctuation count, and numbers compare by value (`numeric: true`), so
// "2 pairs" comes before "10 pairs".

const collator = new Intl.Collator('en-GB', { sensitivity: 'base', numeric: true });

/** Compares two names as rule 23 does: 0 when they differ only by case, accents or the zeros at the front of a number. */
export function compareNames(a: string, b: string): number {
  return collator.compare(a, b);
}

/** Plain code-unit order, the same on every phone. Only used to keep ties steady. */
export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A copy of `items` in alphabetical order by name (rule 23). Items whose names
 * match, ignoring case and accents, go by `tieBreak` and then by id, so the
 * result never depends on the order the items arrived in.
 */
export function sortByName<T extends { id: string; name: string }>(
  items: readonly T[],
  tieBreak: (a: T, b: T) => number = () => 0,
): T[] {
  return [...items].sort((a, b) => compareNames(a.name, b.name) || tieBreak(a, b) || compareIds(a.id, b.id));
}
