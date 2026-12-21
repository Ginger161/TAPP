import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, todayInLagos } from '@/lib/dates';
import { assessStock, thresholdsFromConfig, ROLLING_WINDOW_DAYS, type StockAssessment, type UrgencyThresholds } from '@/lib/stock';
import { costKey, costOfGoodsSold, profitSummary, type CostKey, type ProfitSummary } from '@/lib/finance';
import { bucketSales, timeframeRange, type Timeframe, type TrendPoint } from '@/lib/timeframe';

/**
 * Shared loaders behind every dashboard. They take an already-authorised Supabase
 * client (RLS still applies) and return plain, minimal objects for the UI.
 */

type Db = SupabaseClient;

export type Product = { id: string; name: string };
export type ProductStock = StockAssessment & { productId: string; productName: string };

export async function loadThresholds(db: Db): Promise<UrgencyThresholds> {
  const { data } = await db.from('urgency_config').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle();
  return thresholdsFromConfig(data);
}

export async function loadProducts(db: Db): Promise<Product[]> {
  const { data } = await db.from('products').select('id, name').order('name');
  return (data ?? []) as Product[];
}

type LedgerRow = { station_id: string; product_id: string; quantity: number | string; average_cost?: number | string | null };

/** Current stock and weighted-average cost per station/product, from the `stock_ledger` view. */
export async function loadLedger(db: Db, stationIds?: string[]) {
  let q = db.from('stock_ledger').select('*');
  if (stationIds) q = q.in('station_id', stationIds);
  const { data } = await q;
  const stock = new Map<CostKey, number>();
  const avgCost = new Map<CostKey, number>();
  for (const row of (data ?? []) as LedgerRow[]) {
    const key = costKey(row.station_id, row.product_id);
    stock.set(key, Number(row.quantity) || 0);
    avgCost.set(key, Number(row.average_cost) || 0);
  }
  return { stock, avgCost };
}

/**
 * Tank capacity per station/product. Reads the optional `station_tanks` table
 * (added by the pending migration). Until it exists, every tank uses the default.
 */
export async function loadCapacities(db: Db, stationIds?: string[]): Promise<Map<CostKey, number>> {
  const map = new Map<CostKey, number>();
  let q = db.from('station_tanks').select('station_id, product_id, capacity_litres');
  if (stationIds) q = q.in('station_id', stationIds);
  const { data, error } = await q;
  if (error) return map; // table not created yet
  for (const row of (data ?? []) as { station_id: string; product_id: string; capacity_litres: number | string }[]) {
    map.set(costKey(row.station_id, row.product_id), Number(row.capacity_litres) || 0);
  }
  return map;
}

/** Litres sold per station/product over the rolling window ending today (Lagos). */
export async function loadWindowSales(db: Db, stationIds?: string[], today = todayInLagos()) {
  const start = addDays(today, -(ROLLING_WINDOW_DAYS - 1));
  let q = db.from('sales_transactions').select('station_id, product_id, quantity_sold').gte('date', start).lte('date', today);
  if (stationIds) q = q.in('station_id', stationIds);
  const { data } = await q;
  const sold = new Map<CostKey, number>();
  for (const row of (data ?? []) as { station_id: string; product_id: string; quantity_sold: number | string }[]) {
    const key = costKey(row.station_id, row.product_id);
    sold.set(key, (sold.get(key) ?? 0) + (Number(row.quantity_sold) || 0));
  }
  return sold;
}

/** Stock assessments for a set of stations, every product, in one batch of queries. */
export async function loadStockAssessments(db: Db, stationIds: string[], products: Product[]) {
  const [thresholds, ledger, capacities, sold] = await Promise.all([
    loadThresholds(db),
    loadLedger(db, stationIds),
    loadCapacities(db, stationIds),
    loadWindowSales(db, stationIds),
  ]);
  const byStation = new Map<string, ProductStock[]>();
  for (const stationId of stationIds) {
    byStation.set(
      stationId,
      products.map((p) => {
        const key = costKey(stationId, p.id);
        return {
          productId: p.id,
          productName: p.name,
          ...assessStock({
            stock: ledger.stock.get(key) ?? 0,
            litresSoldInWindow: sold.get(key) ?? 0,
            thresholds,
            capacity: capacities.get(key),
          }),
        };
      }),
    );
  }
  return { byStation, avgCost: ledger.avgCost, thresholds };
}

/** Revenue, COGS (litres sold × average cost) and expenses for one or all stations in a date range. */
export async function loadProfit(
  db: Db,
  range: { startDate: string; endDate: string },
  avgCost: Map<CostKey, number>,
  stationId?: string,
): Promise<ProfitSummary> {
  let sales = db.from('sales_transactions').select('station_id, product_id, quantity_sold, total_amount').gte('date', range.startDate).lte('date', range.endDate);
  let expenses = db.from('expenses').select('amount').eq('status', 'approved').gte('date', range.startDate).lte('date', range.endDate);
  if (stationId) {
    sales = sales.eq('station_id', stationId);
    expenses = expenses.eq('station_id', stationId);
  }
  const [{ data: saleRows }, { data: expenseRows }] = await Promise.all([sales, expenses]);
  const rows = (saleRows ?? []) as { station_id: string; product_id: string; quantity_sold: number | string; total_amount: number | string }[];
  const revenue = rows.reduce((s, r) => s + (Number(r.total_amount) || 0), 0);
  const cogs = costOfGoodsSold(
    rows.map((r) => ({ stationId: r.station_id, productId: r.product_id, litres: Number(r.quantity_sold) || 0 })),
    avgCost,
  );
  const expenseTotal = ((expenseRows ?? []) as { amount: number | string }[]).reduce((s, e) => s + (Number(e.amount) || 0), 0);
  return profitSummary(revenue, cogs, expenseTotal);
}

export async function loadTrend(db: Db, tf: Timeframe, stationId?: string): Promise<TrendPoint[]> {
  const range = timeframeRange(tf);
  let q = db.from('sales_transactions').select('date, quantity_sold').gte('date', range.startDate).lte('date', range.endDate);
  if (stationId) q = q.eq('station_id', stationId);
  const { data } = await q;
  return bucketSales(range, (data ?? []) as { date: string; quantity_sold: number }[]);
}

export type PendingSupply = {
  id: string;
  stationId: string;
  stationName: string;
  productId: string;
  productName: string;
  litres: number;
  costPerLitre: number;
  supplier: string;
  date: string;
};

export async function loadPendingSupplies(db: Db, stationId?: string): Promise<PendingSupply[]> {
  let q = db
    .from('supply_transactions')
    .select('id, station_id, product_id, quantity, cost_price, supplier, date, stations(name), products(name)')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (stationId) q = q.eq('station_id', stationId);
  const { data } = await q;
  return ((data ?? []) as unknown as {
    id: string; station_id: string; product_id: string; quantity: number; cost_price: number; supplier: string | null; date: string;
    stations: { name: string } | null; products: { name: string } | null;
  }[]).map((r) => ({
    id: r.id,
    stationId: r.station_id,
    stationName: r.stations?.name ?? 'Unknown station',
    productId: r.product_id,
    productName: r.products?.name ?? 'Unknown product',
    litres: Number(r.quantity) || 0,
    costPerLitre: Number(r.cost_price) || 0,
    supplier: r.supplier ?? '',
    date: r.date,
  }));
}
