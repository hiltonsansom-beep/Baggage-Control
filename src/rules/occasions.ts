// Occasions (SPEC.md, Screens, and rules 3, 7 and 16): the form, the order they
// are listed in, occasion items, and deleting an occasion. Pure, so the logic
// can be tested without a screen or a database.
import type { MasterItem, Occasion, Trip, TripItem } from '../db/types';
import { compareNames, sortByName } from '../masterfile/itemOrder';
import { oneOffTripItem } from './addToTrip';
import { tripItemFromMaster } from './autofill';
import { isLive, type RuleContext } from './context';
import { isDateString } from './dates';

export const MAX_OCCASION_NAME_LENGTH = 60;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The occasion form. An empty `time` means no time. */
export interface OccasionDraft {
  name: string;
  date: string;
  time: string;
  note: string;
}

export function emptyOccasionDraft(date: string): OccasionDraft {
  return { name: '', date, time: '', note: '' };
}

export function draftFromOccasion(occasion: Occasion): OccasionDraft {
  return { name: occasion.name, date: occasion.date, time: occasion.time ?? '', note: occasion.note };
}

/** Returns a message for the user, or null when the occasion can be saved. */
export function validateOccasionDraft(draft: OccasionDraft): string | null {
  const name = draft.name.trim();
  if (name === '') return 'Give the occasion a name.';
  if (name.length > MAX_OCCASION_NAME_LENGTH) return `Keep the name to ${MAX_OCCASION_NAME_LENGTH} characters or fewer.`;
  if (!isDateString(draft.date)) return 'Choose a date.';
  if (draft.time !== '' && !TIME_PATTERN.test(draft.time)) return 'Choose a time, or clear it.';
  return null;
}

export function newOccasion(tripId: string, draft: OccasionDraft, ctx: RuleContext): Occasion {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    name: draft.name.trim(),
    date: draft.date,
    time: draft.time === '' ? null : draft.time,
    note: draft.note.trim(),
  };
}

/** Applies the form. Returns the same object when nothing changed, so no write is needed. */
export function updateOccasion(occasion: Occasion, draft: OccasionDraft, now: string): Occasion {
  const name = draft.name.trim();
  const time = draft.time === '' ? null : draft.time;
  const note = draft.note.trim();
  if (name === occasion.name && draft.date === occasion.date && time === occasion.time && note === occasion.note) {
    return occasion;
  }
  return { ...occasion, name, date: draft.date, time, note, updatedAt: now };
}

export type OccasionDateWarning = 'before-start' | 'after-end';

/**
 * Rule 17: an occasion dated before the trip's start date or after its end date
 * gets a warning. The start and end dates themselves are inside. Worked out
 * from the dates as they are now and never stored, so it follows the trip's
 * dates. It never blocks saving. A date that is not a valid date has no warning,
 * since the form's own check handles that.
 */
export function occasionDateWarning(date: string, trip: Pick<Trip, 'startDate' | 'endDate'>): OccasionDateWarning | null {
  if (!isDateString(date)) return null;
  if (date < trip.startDate) return 'before-start';
  if (date > trip.endDate) return 'after-end';
  return null;
}

/** Date, then time (an occasion with no time follows the timed ones that day), then name. */
export function compareOccasions(a: Occasion, b: Occasion): number {
  const timeA = a.time ?? '99:99';
  const timeB = b.time ?? '99:99';
  return a.date.localeCompare(b.date) || timeA.localeCompare(timeB) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** Live occasions in the order the Occasions tab lists them. */
export function sortOccasions(occasions: readonly Occasion[]): Occasion[] {
  return occasions.filter(isLive).sort(compareOccasions);
}

/** An occasion's live items, in name order (rule 23), then description. */
export function occasionItemsOf(occasionId: string, items: readonly TripItem[]): TripItem[] {
  return sortByName(
    items.filter((i) => isLive(i) && i.occasionId === occasionId),
    (a, b) => compareNames(a.occasionDescription, b.occasionDescription),
  );
}

/**
 * Rule 7: an occasion item made from a master item. It is always a new line,
 * even when the trip already has a generic line for the same master item, and
 * it never changes that line. It copies name, category, pack last and keep in
 * cabin from the master item (rule 2). It was added by hand, so it starts
 * touched (rule 3).
 */
export function occasionItemFromMaster(master: MasterItem, occasion: Occasion, description: string, ctx: RuleContext): TripItem {
  return {
    ...tripItemFromMaster(master, occasion.tripId, ctx),
    occasionId: occasion.id,
    occasionDescription: description.trim(),
    touched: true,
  };
}

/** Rule 7: an occasion item with its own name and category, not from the masterfile. */
export function occasionOneOffItem(
  occasion: Occasion,
  name: string,
  categoryId: string,
  description: string,
  ctx: RuleContext,
): TripItem {
  return { ...oneOffTripItem(occasion.tripId, name, categoryId, ctx), occasionId: occasion.id, occasionDescription: description.trim() };
}

export interface DeletedOccasion {
  occasion: Occasion;
  /** The occasion's items that were still on the trip, now deleted. */
  items: TripItem[];
}

/**
 * Rule 16: sets deletedAt on the occasion and on all its occasion items.
 * Nothing is erased. Items that were already removed keep their original
 * deletedAt, so they are not returned.
 */
export function deleteOccasionRecords(occasion: Occasion, tripItems: readonly TripItem[], now: string): DeletedOccasion {
  return {
    occasion: isLive(occasion) ? { ...occasion, deletedAt: now, updatedAt: now } : occasion,
    items: tripItems
      .filter((i) => i.tripId === occasion.tripId && i.occasionId === occasion.id && isLive(i))
      .map((i) => ({ ...i, deletedAt: now, updatedAt: now })),
  };
}
