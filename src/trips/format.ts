// Plain-English dates and counts for trips. Dates are YYYY-MM-DD strings and
// are formatted in UTC so the device's time zone can never shift them.
import { nights } from '../rules/dates';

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

/** The label an occasion item carries in both Packing views and on its sheet, such as "Wedding · 3 Jul 2027". */
export function formatOccasionLabel(occasion: { name: string; date: string }): string {
  return `${occasion.name} · ${formatDate(occasion.date)}`;
}
