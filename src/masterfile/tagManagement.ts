// Tag management in Settings. Activity tags can be created, renamed and
// archived. The two system tags are fixed (SPEC.md, System tags).
import type { Tag } from '../db/types';
import { SYSTEM_TAG_IDS } from '../db/types';
import type { RuleContext } from '../rules/context';
import { isLive } from '../rules/context';
import { normalizeText } from './search';

export const MAX_TAG_NAME_LENGTH = 30;

export function isSystemTag(tag: Pick<Tag, 'id' | 'kind'>): boolean {
  return tag.kind === 'system' || SYSTEM_TAG_IDS.includes(tag.id);
}

/**
 * Returns a message to show the user, or null when the name is fine. Names
 * must be unique ignoring case and accents, across every tag including system
 * and archived ones, so a restored tag can never clash with a new one.
 */
export function validateTagName(
  name: string,
  tags: readonly Tag[],
  ignoreTagId: string | null = null,
): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the tag a name.';
  if (trimmed.length > MAX_TAG_NAME_LENGTH) {
    return `Keep the name to ${MAX_TAG_NAME_LENGTH} characters or fewer.`;
  }
  const clash = tags.find(
    (t) => isLive(t) && t.id !== ignoreTagId && normalizeText(t.name) === normalizeText(trimmed),
  );
  if (clash) {
    return clash.archived ? `“${clash.name}” already exists in the archived tags.` : `“${clash.name}” already exists.`;
  }
  return null;
}

export function createActivityTag(name: string, ctx: RuleContext): Tag {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    name: name.trim(),
    kind: 'activity',
    archived: false,
  };
}

function assertEditable(tag: Tag): void {
  if (isSystemTag(tag)) throw new Error(`“${tag.name}” is a system tag and cannot be changed.`);
}

export function renameTag(tag: Tag, name: string, now: string): Tag {
  assertEditable(tag);
  const trimmed = name.trim();
  return trimmed === tag.name ? tag : { ...tag, name: trimmed, updatedAt: now };
}

/**
 * Archiving hides a tag from new choices. Items that carry it keep it, so
 * restoring the tag puts everything back as it was.
 */
export function archiveTag(tag: Tag, now: string): Tag {
  assertEditable(tag);
  return tag.archived ? tag : { ...tag, archived: true, updatedAt: now };
}

export function restoreTag(tag: Tag, now: string): Tag {
  assertEditable(tag);
  return tag.archived ? { ...tag, archived: false, updatedAt: now } : tag;
}

const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name);

/** Tags the user can pick when tagging an item or filtering: system tags first, then activity tags by name. */
export function selectableTags(tags: readonly Tag[]): Tag[] {
  const live = tags.filter((t) => isLive(t) && !t.archived);
  return [...live.filter(isSystemTag).sort(byName), ...live.filter((t) => !isSystemTag(t)).sort(byName)];
}

export function archivedTags(tags: readonly Tag[]): Tag[] {
  return tags.filter((t) => isLive(t) && t.archived && !isSystemTag(t)).sort(byName);
}
