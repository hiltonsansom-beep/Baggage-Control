// The New trip and Edit trip form: its values, checks, and how it becomes a Trip.
import type { Trip } from '../db/types';
import { SYSTEM_TAG_IDS } from '../db/types';
import type { RuleContext } from '../rules/context';
import { addDays, daysBetween, isDateString } from '../rules/dates';

export interface TripDraft {
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  flying: boolean;
  crossingBorders: boolean;
  /** Chosen activity tags. System tags come from the two switches. */
  activeTagIds: string[];
}

export const MAX_TRIP_TEXT_LENGTH = 60;

/** A new trip starts today and lasts a week, which is easy to adjust. */
export function emptyTripDraft(today: string): TripDraft {
  return {
    name: '',
    destination: '',
    startDate: today,
    endDate: addDays(today, 7),
    flying: false,
    crossingBorders: false,
    activeTagIds: [],
  };
}

export function draftFromTrip(trip: Trip): TripDraft {
  return {
    name: trip.name,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    flying: trip.flying,
    crossingBorders: trip.crossingBorders,
    activeTagIds: trip.activeTagIds.filter((id) => !SYSTEM_TAG_IDS.includes(id)),
  };
}

/** Returns a message for the user, or null when the dates are fine. */
export function validateDates(startDate: string, endDate: string): string | null {
  if (!isDateString(startDate)) return 'Choose a start date.';
  if (!isDateString(endDate)) return 'Choose an end date.';
  if (endDate < startDate) return 'The end date must be on or after the start date.';
  return null;
}

/** Returns a message for the user, or null when the trip can be saved. */
export function validateTripDraft(draft: TripDraft): string | null {
  const name = draft.name.trim();
  if (name === '') return 'Give the trip a name.';
  if (name.length > MAX_TRIP_TEXT_LENGTH) return `Keep the name to ${MAX_TRIP_TEXT_LENGTH} characters or fewer.`;
  if (draft.destination.trim().length > MAX_TRIP_TEXT_LENGTH) {
    return `Keep the destination to ${MAX_TRIP_TEXT_LENGTH} characters or fewer.`;
  }
  return validateDates(draft.startDate, draft.endDate);
}

/** Changing the start date past the end date drags the end date along with it. */
export function withStartDate(draft: TripDraft, startDate: string): TripDraft {
  const endDate = isDateString(startDate) && isDateString(draft.endDate) && draft.endDate < startDate ? startDate : draft.endDate;
  return { ...draft, startDate, endDate };
}

const uniqueActivityTags = (ids: readonly string[]) => [...new Set(ids.filter((id) => !SYSTEM_TAG_IDS.includes(id)))];

/** A new Trip record from the form. */
export function buildTrip(draft: TripDraft, ctx: RuleContext): Trip {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    name: draft.name.trim(),
    destination: draft.destination.trim(),
    startDate: draft.startDate,
    endDate: draft.endDate,
    flying: draft.flying,
    crossingBorders: draft.crossingBorders,
    activeTagIds: uniqueActivityTags(draft.activeTagIds),
  };
}

/** The trip as it would be after saving the form. applyTripChange stamps updatedAt. */
export function applyDraft(trip: Trip, draft: TripDraft): Trip {
  return {
    ...trip,
    name: draft.name.trim(),
    destination: draft.destination.trim(),
    startDate: draft.startDate,
    endDate: draft.endDate,
    flying: draft.flying,
    crossingBorders: draft.crossingBorders,
    activeTagIds: uniqueActivityTags(draft.activeTagIds),
  };
}

/**
 * For Duplicate: picking a new start date moves the end date with it, so the
 * trip keeps its length. Returns the end date unchanged if either date is not valid.
 */
export function endKeepingLength(oldStart: string, oldEnd: string, newStart: string): string {
  if (!isDateString(oldStart) || !isDateString(oldEnd) || !isDateString(newStart)) return oldEnd;
  return addDays(newStart, daysBetween(oldStart, oldEnd));
}
