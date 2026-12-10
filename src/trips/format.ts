// Plain-English dates and counts for trips. Dates are YYYY-MM-DD strings and
// are formatted in UTC so the device's time zone can never shift them.
import { nights } from '../rules/dates';
import { occasionDateWarning } from '../rules/occasions';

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
