/**
 * Stock urgency: the single source of truth for Red / Yellow / Green.
 *
 * A product's status is the WORSE of two readings:
 *   1. Days left   = stock ÷ average daily sales over the last 7 days,
 *                    compared against the day thresholds in `urgency_config`.
 *   2. Tank fill % = stock ÷ tank capacity.
 *
 * Day thresholds are the lower bound of each band:
 *   days ≥ green_threshold   → Green
 *   days ≥ yellow_threshold  → Yellow
 *   otherwise                → Red
 * `red_threshold` marks "critical": at or below it the pumps are about to run dry,
 * which escalates alerts even if the station was already Red.
 *
 * Spec check (architecture doc, Phase 5): 2,500 L left, 950 L/day → 2.6 days → Red.
 */

export type StockStatus = 'Red' | 'Yellow' | 'Green';

export type UrgencyThresholds = {
  green: number;
  yellow: number;
  red: number;
};

export const DEFAULT_THRESHOLDS: UrgencyThresholds = { green: 7, yellow: 3, red: 1 };
export const DEFAULT_TANK_CAPACITY_LITRES = 45_000;
export const ROLLING_WINDOW_DAYS = 7;

/** Fill-level bands, as a fraction of tank capacity. */
export const FILL_RED_BELOW = 0.1;
export const FILL_YELLOW_AT_OR_BELOW = 0.5;

const SEVERITY: Record<StockStatus, number> = { Green: 0, Yellow: 1, Red: 2 };

type ConfigRow = {
  green_threshold?: number | string | null;
  yellow_threshold?: number | string | null;
  red_threshold?: number | string | null;
} | null | undefined;

export function thresholdsFromConfig(row: ConfigRow): UrgencyThresholds {
  const pick = (v: number | string | null | undefined, fallback: number) => {
    const n = Number(v);
    return v !== null && v !== undefined && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  return {
    green: pick(row?.green_threshold, DEFAULT_THRESHOLDS.green),
    yellow: pick(row?.yellow_threshold, DEFAULT_THRESHOLDS.yellow),
    red: pick(row?.red_threshold, DEFAULT_THRESHOLDS.red),
  };
}

export function averageDailySales(totalLitresInWindow: number, windowDays = ROLLING_WINDOW_DAYS): number {
  if (!Number.isFinite(totalLitresInWindow) || totalLitresInWindow <= 0 || windowDays <= 0) return 0;
  return totalLitresInWindow / windowDays;
}

/** 0 when empty or in deficit; Infinity when there were no recent sales. */
export function daysRemaining(stock: number, avgDailySales: number): number {
  if (stock <= 0) return 0;
  if (avgDailySales <= 0) return Infinity;
  return stock / avgDailySales;
}

export function statusFromDays(days: number, t: UrgencyThresholds): StockStatus {
  if (days >= t.green) return 'Green';
  if (days >= t.yellow) return 'Yellow';
  return 'Red';
}

export function fillFraction(stock: number, capacity: number): number {
  if (!(capacity > 0)) return 0;
  return Math.max(0, Math.min(1, stock / capacity));
}

export function statusFromFill(stock: number, capacity: number): StockStatus {
  const fill = capacity > 0 ? stock / capacity : 0;
  if (fill < FILL_RED_BELOW) return 'Red';
  if (fill <= FILL_YELLOW_AT_OR_BELOW) return 'Yellow';
  return 'Green';
}

export function worstStatus(...statuses: StockStatus[]): StockStatus {
  return statuses.reduce<StockStatus>((worst, s) => (SEVERITY[s] > SEVERITY[worst] ? s : worst), 'Green');
}

export function compareStatus(a: StockStatus, b: StockStatus): number {
  return SEVERITY[b] - SEVERITY[a];
}

export type StockAssessment = {
  stock: number;
  capacity: number;
  avgDailySales: number;
  daysRemaining: number;
  fill: number;
  statusByDays: StockStatus;
  statusByFill: StockStatus;
  status: StockStatus;
  /** At or below the critical day threshold (or empty / in deficit). */
  critical: boolean;
};

export function assessStock(input: {
  stock: number;
  litresSoldInWindow: number;
  thresholds?: UrgencyThresholds;
  capacity?: number | null;
  windowDays?: number;
}): StockAssessment {
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const capacity = input.capacity && input.capacity > 0 ? input.capacity : DEFAULT_TANK_CAPACITY_LITRES;
  const stock = Number.isFinite(input.stock) ? input.stock : 0;
  const avg = averageDailySales(input.litresSoldInWindow, input.windowDays);
  const days = daysRemaining(stock, avg);
  const statusByDays = statusFromDays(days, thresholds);
  const statusByFill = statusFromFill(stock, capacity);
  return {
    stock,
    capacity,
    avgDailySales: avg,
    daysRemaining: days,
    fill: fillFraction(stock, capacity),
    statusByDays,
    statusByFill,
    status: worstStatus(statusByDays, statusByFill),
    critical: stock <= 0 || days <= thresholds.red,
  };
}
