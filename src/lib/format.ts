/** Number formatting for money and volumes. All figures render in tabular numerals in the UI. */

const nairaFull = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const nairaCompact = new Intl.NumberFormat('en-NG', { notation: 'compact', maximumFractionDigits: 1 });
const litresFormat = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 });

function safe(value: number | string | null | undefined): number {
  const n = typeof value === 'string' ? Number(value) : value ?? 0;
  return Number.isFinite(n) ? (n as number) : 0;
}

/** ₦1,234,567.5 — or ₦1.2M with `compact`. Negative values get a leading minus. */
export function naira(value: number | string | null | undefined, opts: { compact?: boolean } = {}): string {
  const n = safe(value);
  const body = (opts.compact ? nairaCompact : nairaFull).format(Math.abs(n));
  return `${n < 0 ? '-' : ''}₦${body}`;
}

/** 12,500 L — or 12.5K L with `compact`. */
export function litres(value: number | string | null | undefined, opts: { compact?: boolean } = {}): string {
  const n = safe(value);
  const body = opts.compact ? nairaCompact.format(n) : litresFormat.format(n);
  return `${body} L`;
}

export function plainNumber(value: number | string | null | undefined): string {
  return litresFormat.format(safe(value));
}

/** "2.6 days", "1 day", "No recent sales" for Infinity. */
export function daysLeft(days: number): string {
  if (!Number.isFinite(days)) return 'No recent sales';
  if (days <= 0) return 'Empty';
  const rounded = days < 10 ? Math.round(days * 10) / 10 : Math.round(days);
  return `${rounded} ${rounded === 1 ? 'day' : 'days'}`;
}

export function percent(value: number): string {
  return `${Math.round(safe(value))}%`;
}
