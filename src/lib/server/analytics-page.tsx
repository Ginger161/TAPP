import 'server-only';
import { createClient } from '@/utils/supabase/server';
import { getAvailableYears, getFinancialMetrics, getMultiYearSalesData, type DateRange } from '@/app/admin/analytics/actions';
import type { AnalyticsData } from '@/components/AnalyticsView';

const RANGES: DateRange[] = ['7d', '30d', 'MTD', 'YTD', 'All Time'];

/** Loads the analytics page from its URL (?station=&range=&years=). Role checks happen inside each action. */
export async function loadAnalytics(sp: { station?: string; range?: string; years?: string }): Promise<AnalyticsData> {
  const db = await createClient();
  const range = (RANGES as string[]).includes(sp.range ?? '') ? (sp.range as DateRange) : '30d';
  const availableYears = await getAvailableYears();
  const wanted = (sp.years ?? '').split(',').filter((y) => availableYears.includes(y));
  const years = wanted.length ? wanted : availableYears.slice(0, 3);
  const [{ data: stations }, financials, yearly] = await Promise.all([
    db.from('stations').select('id, name').order('name'),
    getFinancialMetrics(range, sp.station || undefined),
    getMultiYearSalesData(sp.station || undefined, years),
  ]);
  const stationId = (stations ?? []).some((s) => s.id === sp.station) ? sp.station! : '';
  return { stations: stations ?? [], stationId, range, financials, years: yearly.years, availableYears, yearly: yearly.data };
}
