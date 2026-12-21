/**
 * Date helpers. TAPP runs on Lagos time (WAT, UTC+1, no daylight saving) no matter
 * where the server or the browser is. Business dates are plain `YYYY-MM-DD` strings.
 *
 * Never use `new Date().toISOString().split('T')[0]` for a business date: that is the
 * UTC date, which is still "yesterday" in Lagos between 00:00 and 01:00.
 */

export const LAGOS_TZ = 'Africa/Lagos';

const isoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: LAGOS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's business date in Lagos, as YYYY-MM-DD. */
export function todayInLagos(now: Date = new Date()): string {
  return isoDateFormatter.format(now);
}

/** Lagos business date of any instant, as YYYY-MM-DD. */
export function lagosDateOf(instant: string | Date): string {
  return isoDateFormatter.format(new Date(instant));
}

/** Adds (or subtracts) whole days to a YYYY-MM-DD date. Pure calendar arithmetic. */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** First day of the month of a YYYY-MM-DD date. */
export function startOfMonth(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

/** DD/MM/YYYY. Date-only strings are shown as written; instants are shown in Lagos time. */
export function formatDate(input: string | Date | null | undefined): string {
  if (!input) return '—';
  if (typeof input === 'string' && DATE_ONLY.test(input)) {
    const [y, m, d] = input.split('-');
    return `${d}/${m}/${y}`;
  }
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  const [y, m, d] = lagosDateOf(date).split('-');
  return `${d}/${m}/${y}`;
}

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: LAGOS_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

/** DD/MM/YYYY hh:mm am, in Lagos time. */
export function formatDateTime(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  return `${formatDate(date)} ${timeFormatter.format(date)}`;
}

/** Short relative time for feeds: "just now", "5 min ago", "3 h ago", else the date. */
export function formatRelative(input: string | Date, now: Date = new Date()): string {
  const date = new Date(input);
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return formatDate(date);
}

/** A YYYY-MM-DD string to a local Date at midnight, for date pickers. */
export function isoDateToPickerDate(isoDate: string | null | undefined): Date | null {
  if (!isIsoDate(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** A date picker's local Date back to YYYY-MM-DD. */
export function pickerDateToIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
