import type { Trip } from '../db/types';
import { SYSTEM_TAG_IDS, TAG_BORDERS, TAG_FLYING } from '../db/types';

/**
 * A trip's active tags: its chosen activity tags plus any active system tags
 * (SPEC.md, System tags). System tags come only from the switches, so a system
 * tag ID stored in `activeTagIds` by mistake is ignored.
 */
export function tripActiveTagIds(
  trip: Pick<Trip, 'activeTagIds' | 'flying' | 'crossingBorders'>,
): Set<string> {
  const active = new Set(trip.activeTagIds.filter((id) => !SYSTEM_TAG_IDS.includes(id)));
  if (trip.flying) active.add(TAG_FLYING);
  if (trip.crossingBorders) active.add(TAG_BORDERS);
  return active;
}

/** A record matches when it has no tags, or shares at least one with the active set. */
export function matchesActiveTags(tagIds: readonly string[], active: ReadonlySet<string>): boolean {
  return tagIds.length === 0 || tagIds.some((id) => active.has(id));
}

/** True when the record shares at least one tag with the given set (untagged never does). */
export function sharesTag(tagIds: readonly string[], tags: ReadonlySet<string>): boolean {
  return tagIds.some((id) => tags.has(id));
}
