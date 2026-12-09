// Calendar-date helpers for `YYYY-MM-DD` strings. All arithmetic is done in UTC
// so daylight-saving changes never shift a date.

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === value;
}

function toUtcMs(date: string): number {
  if (!isDateString(date)) throw new Error(`Not a YYYY-MM-DD date: ${date}`);
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from `from` to `to`. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Nights equal the number of days between start and end date. Never stored. */
export function nights(trip: { startDate: string; endDate: string }): number {
  return daysBetween(trip.startDate, trip.endDate);
}

/** A trip is upcoming while its end date is today or later. Never stored. */
export function isUpcoming(trip: { endDate: string }, today: string): boolean {
  return trip.endDate >= today;
}

/** Today's date on this device, as `YYYY-MM-DD`. */
export function todayLocal(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
