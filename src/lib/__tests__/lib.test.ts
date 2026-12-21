import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatDate, formatDateTime, isIsoDate, todayInLagos } from '../dates';
import { naira, litres, daysLeft } from '../format';
import { assessStock, statusFromDays, statusFromFill, thresholdsFromConfig, worstStatus, DEFAULT_THRESHOLDS } from '../stock';
import { costKey, costOfGoodsSold, nextWeightedAverage, profitSummary, remittanceBalance } from '../finance';
import { draftTotals, emptyDraft, litresFromMeters, validateDraft } from '../eod';

const ID = '3b241101-e2bb-4255-8caf-4136c566a962';

describe('dates (Lagos business day)', () => {
  it('uses the Lagos date, not the UTC date, just after midnight', () => {
    // 23:30 UTC on the 20th is 00:30 on the 21st in Lagos.
    expect(todayInLagos(new Date('2026-12-20T23:30:00Z'))).toBe('2026-12-21');
    expect(todayInLagos(new Date('2026-12-20T22:59:00Z'))).toBe('2026-12-20');
  });
  it('does calendar arithmetic across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-01', '2026-12-21')).toBe(20);
  });
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('21/12/2026')).toBe(false);
  });
  it('formats date-only strings without shifting the day', () => {
    expect(formatDate('2026-12-21')).toBe('21/12/2026');
    expect(formatDateTime('2026-12-20T23:30:00Z')).toMatch(/^21\/12\/2026 12:30 am$/i);
  });
});

describe('format', () => {
  it('formats naira and litres', () => {
    expect(naira(1234567.5)).toBe('₦1,234,567.5');
    expect(naira(-2500)).toBe('-₦2,500');
    expect(naira(1_250_000, { compact: true })).toBe('₦1.3M');
    expect(litres(12500)).toBe('12,500 L');
    expect(naira('not a number')).toBe('₦0');
  });
  it('describes days left', () => {
    expect(daysLeft(Infinity)).toBe('No recent sales');
    expect(daysLeft(0)).toBe('Empty');
    expect(daysLeft(2.63)).toBe('2.6 days');
    expect(daysLeft(1)).toBe('1 day');
  });
});

describe('stock urgency', () => {
  it('matches the spec example: 2,500 L at 950 L/day is about 2.6 days and Red', () => {
    const a = assessStock({ stock: 2500, litresSoldInWindow: 950 * 7, capacity: 2500 / 0.6 });
    expect(a.daysRemaining).toBeCloseTo(2.63, 2);
    expect(a.statusByDays).toBe('Red');
    expect(a.status).toBe('Red');
  });
  it('uses thresholds as band lower bounds', () => {
    expect(statusFromDays(7, DEFAULT_THRESHOLDS)).toBe('Green');
    expect(statusFromDays(6.9, DEFAULT_THRESHOLDS)).toBe('Yellow');
    expect(statusFromDays(3, DEFAULT_THRESHOLDS)).toBe('Yellow');
    expect(statusFromDays(2.9, DEFAULT_THRESHOLDS)).toBe('Red');
  });
  it('rates fill level against capacity', () => {
    expect(statusFromFill(4000, 45000)).toBe('Red');
    expect(statusFromFill(22500, 45000)).toBe('Yellow');
    expect(statusFromFill(30000, 45000)).toBe('Green');
  });
  it('takes the worse of days-left and tank fill', () => {
    // Plenty of days (slow seller) but the tank is nearly empty → Red.
    const slow = assessStock({ stock: 3000, litresSoldInWindow: 70, capacity: 45000 });
    expect(slow.statusByDays).toBe('Green');
    expect(slow.statusByFill).toBe('Red');
    expect(slow.status).toBe('Red');
    // Full tank but selling fast → Yellow from days.
    const fast = assessStock({ stock: 40000, litresSoldInWindow: 8000 * 7, capacity: 45000 });
    expect(fast.status).toBe('Yellow');
    expect(worstStatus('Green', 'Yellow', 'Green')).toBe('Yellow');
  });
  it('treats empty or deficit stock as critical, and no sales as infinite days', () => {
    expect(assessStock({ stock: -200, litresSoldInWindow: 700 }).critical).toBe(true);
    expect(assessStock({ stock: 40000, litresSoldInWindow: 0 }).daysRemaining).toBe(Infinity);
  });
  it('falls back to default thresholds for missing or bad config', () => {
    expect(thresholdsFromConfig(null)).toEqual(DEFAULT_THRESHOLDS);
    expect(thresholdsFromConfig({ green_threshold: '10', yellow_threshold: 'x', red_threshold: null })).toEqual({ green: 10, yellow: 3, red: 1 });
  });
});

describe('finance', () => {
  it('computes the weighted average from Section 2A', () => {
    // 10,000 L at ₦1,000 + 5,000 L at ₦1,300 → ₦1,100/L
    expect(nextWeightedAverage({ litres: 10000, avgCost: 1000 }, { litres: 5000, costPerLitre: 1300 })).toBe(1100);
  });
  it('charges COGS only on litres sold, at the average cost', () => {
    const costs = new Map([[costKey('s1', 'pms'), 1100], [costKey('s1', 'ago'), 1500]]);
    const cogs = costOfGoodsSold(
      [
        { stationId: 's1', productId: 'pms', litres: 2000 },
        { stationId: 's1', productId: 'ago', litres: 100 },
        { stationId: 's1', productId: 'unknown', litres: 50 },
      ],
      costs,
    );
    expect(cogs).toBe(2000 * 1100 + 100 * 1500);
    expect(profitSummary(3_000_000, cogs, 100_000)).toMatchObject({ grossProfit: 650_000, netProfit: 550_000 });
  });
  it('works out the remittance balance', () => {
    expect(remittanceBalance({ grossRevenue: 1_000_000, expenses: 50_000, pos: 600_000, cash: 300_000 })).toBe(50_000);
  });
});

describe('EOD validation', () => {
  const today = '2026-12-21';
  const base = () => {
    const d = emptyDraft(['pms', 'ago'], ID, today);
    d.products[0].dipVolume = '12000';
    d.products[1].dipVolume = '0';
    return d;
  };

  it('accepts a minimal valid log (dips only)', () => {
    const r = validateDraft(base(), today);
    expect(r.ok).toBe(true);
  });
  it('requires a tank dip for every product', () => {
    const d = base();
    d.products[1].dipVolume = '';
    const r = validateDraft(d, today);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors['products.1.dipVolume']).toMatch(/tank dip/);
  });
  it('rejects a sales row with litres but no price, instead of dropping it', () => {
    const d = base();
    d.products[0].batches[0].litres = '1500';
    const r = validateDraft(d, today);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors['products.0.batches.0.pricePerLitre']).toBeDefined();
  });
  it('rejects a close meter below the start meter', () => {
    const d = base();
    Object.assign(d.products[0].batches[0], { startMeter: '5000', closeMeter: '4000', litres: '1000', pricePerLitre: '1100' });
    const r = validateDraft(d, today);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors['products.0.batches.0.closeMeter']).toMatch(/lower/);
  });
  it('rejects future dates and dates older than the backdate limit', () => {
    const future = base();
    future.date = '2026-12-22';
    expect(validateDraft(future, today).ok).toBe(false);
    const old = base();
    old.date = '2026-11-30';
    expect(validateDraft(old, today).ok).toBe(false);
  });
  it('requires a comment for an "Others" expense', () => {
    const d = base();
    d.expenses[d.expenses.length - 1].amount = '5000';
    const r = validateDraft(d, today);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors['expenses.6.description']).toMatch(/Others/);
  });
  it('accepts formatted numbers like 1,500 and computes totals', () => {
    const d = base();
    Object.assign(d.products[0].batches[0], { litres: '1,500', pricePerLitre: '₦1,100' });
    d.expenses[0].amount = '20000';
    d.pos = '1,000,000';
    d.cash = '400000';
    expect(validateDraft(d, today).ok).toBe(true);
    expect(draftTotals(d)).toMatchObject({ sales: 1_650_000, expenses: 20_000, balanceDue: 230_000 });
  });
  it('derives litres from meters', () => {
    expect(litresFromMeters({ startMeter: '1000.5', closeMeter: '2500' })).toBe(1499.5);
    expect(litresFromMeters({ startMeter: '3000', closeMeter: '2000' })).toBeNull();
    expect(litresFromMeters({ startMeter: '', closeMeter: '2000' })).toBeNull();
  });
});

import { bucketSales, timeframeRange } from '../timeframe';

describe('timeframes', () => {
  it('builds day buckets ending today', () => {
    const r = timeframeRange('7D', '2026-12-21');
    expect(r.startDate).toBe('2026-12-15');
    expect(r.keys).toHaveLength(7);
    expect(r.keys.at(-1)).toBe('2026-12-21');
  });
  it('builds month buckets across a year boundary', () => {
    const r = timeframeRange('6M', '2027-02-10');
    expect(r.keys).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
    expect(r.startDate).toBe('2026-09-01');
  });
  it('sums sales into buckets and ignores rows outside the range', () => {
    const r = timeframeRange('7D', '2026-12-21');
    const points = bucketSales(r, [
      { date: '2026-12-21', quantity_sold: 100 },
      { date: '2026-12-21', quantity_sold: '50' },
      { date: '2026-12-01', quantity_sold: 999 },
    ]);
    expect(points.at(-1)).toEqual({ date: '2026-12-21', volume: 150 });
    expect(points.reduce((s, p) => s + p.volume, 0)).toBe(150);
  });
});

import { csvCell, toCsv } from '../csv';

describe('csv', () => {
  it('escapes quotes and commas, keeps numbers numeric', () => {
    expect(csvCell('Ikeja, "Main"')).toBe('"Ikeja, ""Main"""');
    expect(csvCell(-1500.5)).toBe('-1500.5');
  });
  it('neutralises spreadsheet formulas in text', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
  });
  it('builds a BOM-prefixed CRLF file', () => {
    expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('\uFEFFa,b\r\n1,x\r\n');
  });
});
