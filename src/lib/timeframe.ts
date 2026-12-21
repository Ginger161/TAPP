import { addDays, todayInLagos } from './dates';

export const TIMEFRAMES = ['7D', '30D', '90D', '6M', '1Y', '3Y'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

export const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  '7D': 'Last 7 days',
  '30D': 'Last 30 days',
  '90D': 'Last 90 days',
  '6M': 'Last 6 months',
  '1Y': 'Last 12 months',
  '3Y': 'Last 3 years',
};

export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === 'string' && (TIMEFRAMES as readonly string[]).includes(value);
}

export type TimeframeRange = {
  startDate: string;
  endDate: string;
  bucket: 'day' | 'month';
  /** Every bucket key in order: YYYY-MM-DD for days, YYYY-MM for months. */
  keys: string[];
};

export function timeframeRange(tf: Timeframe, today: string = todayInLagos()): TimeframeRange {
  const dayCount = { '7D': 7, '30D': 30, '90D': 90 } as const;
  if (tf in dayCount) {
    const n = dayCount[tf as keyof typeof dayCount];
    const startDate = addDays(today, -(n - 1));
    const keys = Array.from({ length: n }, (_, i) => addDays(startDate, i));
    return { startDate, endDate: today, bucket: 'day', keys };
  }
  const months = { '6M': 6, '1Y': 12, '3Y': 36 }[tf as '6M' | '1Y' | '3Y'];
  const [y, m] = today.split('-').map(Number);
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  return { startDate: `${keys[0]}-01`, endDate: today, bucket: 'month', keys };
}

export type TrendPoint = { date: string; volume: number };

/** Sums litres sold into the range's buckets. Rows outside the range are ignored. */
export function bucketSales(range: TimeframeRange, rows: { date: string; quantity_sold: number | string }[]): TrendPoint[] {
  const totals = new Map(range.keys.map((k) => [k, 0]));
  for (const row of rows) {
    const key = range.bucket === 'day' ? row.date : row.date?.slice(0, 7);
    if (key && totals.has(key)) totals.set(key, totals.get(key)! + (Number(row.quantity_sold) || 0));
  }
  return range.keys.map((date) => ({ date, volume: totals.get(date)! }));
}
