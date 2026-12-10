// Plain-English dates and counts for trips. Dates are YYYY-MM-DD strings and
// are formatted in UTC so the device's time zone can never shift them.
import type { AddToTripView, RemovedEntry } from '../rules/addToTrip';
import { nights } from '../rules/dates';
import { occasionDateWarning } from '../rules/occasions';
import type { AddTaskView } from '../rules/tripTasks';

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function formatDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return DATE.format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatDateRange(trip: { startDate: string; endDate: string }): string {
  return trip.startDate === trip.endDate
    ? formatDate(trip.startDate)
    : `${formatDate(trip.startDate)} to ${formatDate(trip.endDate)}`;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function nightsLabel(trip: { startDate: string; endDate: string }): string {
  return plural(nights(trip), 'night', 'nights');
}

export interface TripChangeCounts {
  addedItems: number;
  removedItems: number;
  addedTasks: number;
  removedTasks: number;
}

/** The message shown after Edit trip saves (SPEC.md, rule 4). */
export function describeTripChange(c: TripChangeCounts): string {
  return (
    `Trip saved. Added ${plural(c.addedItems, 'item', 'items')} and ${plural(c.addedTasks, 'task', 'tasks')}. ` +
    `Removed ${plural(c.removedItems, 'item', 'items')} and ${plural(c.removedTasks, 'task', 'tasks')}.`
  );
}

/** After Remove in select mode (SPEC.md, "Bulk actions on the Packing tab in phase 7b"). */
export function describeLinesRemoved(count: number): string {
  return count === 0 ? 'Those lines are no longer on the trip.' : `Removed ${plural(count, 'line', 'lines')}.`;
}

/** After Move to bag. A line already in the bag is not counted. */
export function describeLinesMoved(count: number, bagName: string): string {
  return count === 0 ? `Those lines are already in ${bagName}.` : `Moved ${plural(count, 'line', 'lines')} to ${bagName}.`;
}

/** After removing a whole category group. Occasion items are left in place and counted. */
export function describeCategoryRemoved(count: number, categoryName: string, leftInPlace: number): string {
  const left = leftInPlace === 0 ? '' : ` ${plural(leftInPlace, 'occasion item', 'occasion items')} left in place.`;
  return count === 0
    ? `Nothing to remove from ${categoryName}.${left}`
    : `Removed ${plural(count, 'line', 'lines')} from ${categoryName}.${left}`;
}

/** After Add to trip: what was added, and what came back from the Removed earlier list (rule 19). */
export function describeItemsAdded(counts: { added: number; revived: number }): string {
  const { added, revived } = counts;
  if (added === 0 && revived === 0) return 'Nothing was added to the trip.';
  if (revived === 0) return `Added ${plural(added, 'item', 'items')} to the trip.`;
  if (added === 0) return `Restored ${plural(revived, 'item', 'items')} to the trip.`;
  return `Added ${plural(added, 'item', 'items')} to the trip and restored ${plural(revived, 'item', 'items')}.`;
}

/** After the Masterfile question is answered Yes (rule 22). */
export function describeMasterfileMoved(itemName: string, categoryName: string): string {
  return `Moved “${itemName}” to ${categoryName} in the Masterfile too.`;
}

/** After Add task adds one task. `restored` is true when a removed task came back (rule 19). */
export function describeTaskAdded(name: string, restored: boolean): string {
  return `${restored ? 'Restored' : 'Added'} “${name}”.`;
}

export interface AddToTripEmpty {
  /** Set when a search finds nothing in either list: one message instead of one per list. */
  nothingMatches: string | null;
  /** Said under Removed earlier when that list is empty. */
  removed: string | null;
  /** Said where the category groups would be, when they are empty and nothing explains why. */
  groups: string | null;
}

/**
 * What Add to trip says where a list has nothing to show (SPEC.md, phase 8).
 * A list that has something gets null. `searching` is true while a search is
 * typed, and `hasMasterItems` is whether the masterfile has any item at all.
 */
export function describeAddToTripEmpty(
  view: Pick<AddToTripView, 'removed' | 'removedTotal' | 'groups'>,
  searching: boolean,
  hasMasterItems: boolean,
): AddToTripEmpty {
  if (searching && view.removed.length === 0 && view.groups.length === 0) {
    return { nothingMatches: 'Nothing matches that search. A one-off item might be the answer.', removed: null, groups: null };
  }
  const removed =
    view.removed.length > 0
      ? null
      : view.removedTotal === 0
        ? 'Nothing removed earlier. Anything you take off this trip waits here until you want it back.'
        : 'Nothing removed earlier matches that search.';
  // With a search typed and the Removed earlier list holding matches, the empty groups need no comment.
  const groups =
    view.groups.length > 0 || searching
      ? null
      : !hasMasterItems
        ? 'The masterfile has no items yet. Add some in the Masterfile tab, or add a one-off item here.'
        : view.removed.length > 0
          ? 'Everything else in your masterfile is already on this trip. Impressive.'
          : 'Everything in your masterfile is already on this trip. Impressive.';
  return { nothingMatches: null, removed, groups };
}

/**
 * What the Add task sheet says where a list has nothing to show. A list that has
 * something gets null. `libraryHasTasks` is whether the library has any active task.
 */
export function describeAddTaskEmpty(
  view: Pick<AddTaskView, 'removed' | 'fromLibrary'>,
  libraryHasTasks: boolean,
): { removed: string | null; fromLibrary: string | null } {
  return {
    removed: view.removed.length > 0 ? null : 'Nothing removed earlier. Any task you remove from this trip waits here until you want it back.',
    fromLibrary:
      view.fromLibrary.length > 0
        ? null
        : libraryHasTasks
          ? 'Everything else in the library is already on this trip.'
          : 'The library has no tasks yet. Add some in the Task library tab, or make up a one-off below.',
  };
}

/**
 * The words on a Removed earlier row in Add to trip: an occasion item's
 * description, then its category, followed by "One-off" for a one-off line or
 * the occasion's name and date for an occasion item.
 */
export function describeRemovedEntry(entry: RemovedEntry, categoryName: string): { description: string; detail: string } {
  const where =
    entry.kind === 'one-off' ? 'One-off' : entry.kind === 'occasion' && entry.occasion ? formatOccasionLabel(entry.occasion) : '';
  return { description: entry.description, detail: [categoryName, where].filter(Boolean).join(' · ') };
}

/**
 * The warning shown on an occasion card and in the occasion form (rule 17), or
 * null when the date is inside the trip's dates.
 */
export function occasionDateWarningText(date: string, trip: { startDate: string; endDate: string }): string | null {
  const warning = occasionDateWarning(date, trip);
  if (warning === 'before-start') return `This date is before the trip starts on ${formatDate(trip.startDate)}.`;
  if (warning === 'after-end') return `This date is after the trip ends on ${formatDate(trip.endDate)}.`;
  return null;
}

/** The label an occasion item carries in both Packing views and on its sheet, such as "Wedding · 3 Jul 2027". */
export function formatOccasionLabel(occasion: { name: string; date: string }): string {
  return `${occasion.name} · ${formatDate(occasion.date)}`;
}
