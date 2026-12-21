'use server';

import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { requireRole } from '@/lib/server/auth';
import { loadLedger } from '@/lib/server/data';
import { costKey } from '@/lib/finance';
import { startOfMonth, todayInLagos, addDays } from '@/lib/dates';
import { toCsv } from '@/lib/csv';

export type MultiYearSalesData = { name: string } & Record<string, number | string | null>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stationIdSchema = z.string().min(1).max(64).optional();
const yearsSchema = z.array(z.string().regex(/^\d{4}$/)).max(10).optional();

/** Litres sold per month, one series per year, for the year-on-year chart. */
export async function getMultiYearSalesData(stationId?: string, targetYears?: string[]): Promise<{ data: MultiYearSalesData[]; years: string[]; stationName: string }> {
  await requireRole('admin', 'viewer');
  const sid = stationIdSchema.parse(stationId || undefined);
  const today = todayInLagos();
  const currentYear = today.slice(0, 4);
  const years = yearsSchema.parse(targetYears)?.length ? targetYears! : [0, 1, 2].map((n) => String(Number(currentYear) - n));
  const db = await createClient();

  let query = db.from('sales_transactions').select('date, quantity_sold').gte('date', `${Math.min(...years.map(Number))}-01-01`);
  if (sid) query = query.eq('station_id', sid);
  const [{ data: sales }, station] = await Promise.all([
    query,
    sid ? db.from('stations').select('name').eq('id', sid).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const result: MultiYearSalesData[] = MONTHS.map((name) => ({ name, ...Object.fromEntries(years.map((y) => [y, 0])) }));
  for (const sale of (sales ?? []) as { date: string; quantity_sold: number }[]) {
    const y = sale.date.slice(0, 4);
    const m = Number(sale.date.slice(5, 7)) - 1;
    if (years.includes(y) && m >= 0 && m < 12) result[m][y] = (Number(result[m][y]) || 0) + (Number(sale.quantity_sold) || 0);
  }
  // Future months of the current year are blank, not zero, so the line stops instead of crashing to 0.
  const thisMonth = Number(today.slice(5, 7)) - 1;
  if (years.includes(currentYear)) for (let m = thisMonth + 1; m < 12; m++) result[m][currentYear] = null;

  return { data: result, years, stationName: (station.data as { name?: string } | null)?.name ?? 'All stations' };
}

export async function getAvailableYears(): Promise<string[]> {
  await requireRole('admin', 'viewer');
  const db = await createClient();
  const { data: first } = await db.from('sales_transactions').select('date').order('date', { ascending: true }).limit(1).maybeSingle();
  const current = Number(todayInLagos().slice(0, 4));
  const start = first?.date ? Number(String(first.date).slice(0, 4)) : current;
  const years: string[] = [];
  for (let y = current; y >= Math.max(start, current - 9); y--) years.push(String(y));
  return years;
}

export type DateRange = '7d' | '30d' | 'MTD' | 'YTD' | 'All Time';
const rangeSchema = z.enum(['7d', '30d', 'MTD', 'YTD', 'All Time']);

function rangeStart(range: DateRange, today: string): string {
  switch (range) {
    case '7d': return addDays(today, -6);
    case '30d': return addDays(today, -29);
    case 'MTD': return startOfMonth(today);
    case 'YTD': return `${today.slice(0, 4)}-01-01`;
    default: return '2000-01-01';
  }
}

export type FinancialMetrics = {
  grossRevenue: number;
  totalExpenses: number;
  cogs: number;
  netProfit: number;
  litresSold: number;
  productBreakdown: { productId: string; productName: string; litres: number; revenue: number; cogs: number }[];
};

export async function getFinancialMetrics(range: DateRange, stationId?: string): Promise<FinancialMetrics> {
  await requireRole('admin', 'viewer');
  const r = rangeSchema.parse(range);
  const sid = stationIdSchema.parse(stationId || undefined);
  const today = todayInLagos();
  const start = rangeStart(r, today);
  const db = await createClient();

  let sales = db.from('sales_transactions').select('station_id, product_id, quantity_sold, total_amount, products(name)').gte('date', start).lte('date', today);
  let expenses = db.from('expenses').select('amount').eq('status', 'approved').gte('date', start).lte('date', today);
  if (sid) {
    sales = sales.eq('station_id', sid);
    expenses = expenses.eq('station_id', sid);
  }
  const [{ data: saleRows }, { data: expenseRows }, { avgCost }] = await Promise.all([sales, expenses, loadLedger(db, sid ? [sid] : undefined)]);

  const byProduct = new Map<string, { productName: string; litres: number; revenue: number; cogs: number }>();
  let grossRevenue = 0;
  let cogs = 0;
  let litresSold = 0;
  for (const s of (saleRows ?? []) as unknown as { station_id: string; product_id: string; quantity_sold: number; total_amount: number; products: { name: string } | null }[]) {
    const litres = Number(s.quantity_sold) || 0;
    const revenue = Number(s.total_amount) || 0;
    const cost = litres * (avgCost.get(costKey(s.station_id, s.product_id)) ?? 0);
    grossRevenue += revenue;
    cogs += cost;
    litresSold += litres;
    const p = byProduct.get(s.product_id) ?? { productName: s.products?.name ?? 'Unknown', litres: 0, revenue: 0, cogs: 0 };
    p.litres += litres;
    p.revenue += revenue;
    p.cogs += cost;
    byProduct.set(s.product_id, p);
  }
  const totalExpenses = ((expenseRows ?? []) as { amount: number }[]).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  return {
    grossRevenue,
    totalExpenses,
    cogs,
    netProfit: grossRevenue - cogs - totalExpenses,
    litresSold,
    productBreakdown: [...byProduct.entries()].map(([productId, p]) => ({ productId, ...p })),
  };
}

/** CSV of sales, accepted supplies and expenses. Opens cleanly in Excel. */
export async function exportFinancialReport(range: DateRange, stationId?: string): Promise<{ csv: string; filename: string }> {
  await requireRole('admin', 'viewer');
  const r = rangeSchema.parse(range);
  const sid = stationIdSchema.parse(stationId || undefined);
  const today = todayInLagos();
  const start = rangeStart(r, today);
  const db = await createClient();

  let sales = db.from('sales_transactions').select('date, quantity_sold, selling_price, total_amount, stations(name), products(name)').gte('date', start).lte('date', today);
  let supplies = db.from('supply_transactions').select('date, quantity, cost_price, supplier, stations(name), products(name)').eq('status', 'accepted').gte('date', start).lte('date', today);
  let expenses = db.from('expenses').select('date, amount, expense_type, description, stations(name)').gte('date', start).lte('date', today);
  if (sid) {
    sales = sales.eq('station_id', sid);
    supplies = supplies.eq('station_id', sid);
    expenses = expenses.eq('station_id', sid);
  }
  const [{ data: s }, { data: sup }, { data: e }] = await Promise.all([sales, supplies, expenses]);

  type Named = { name?: string } | null;
  const rows: (string | number)[][] = [];
  for (const x of (s ?? []) as unknown as { date: string; quantity_sold: number; selling_price: number; total_amount: number; stations: Named; products: Named }[]) {
    rows.push([x.date, x.stations?.name ?? '', 'Sale', x.products?.name ?? '', Number(x.quantity_sold), Number(x.selling_price), Number(x.total_amount), '']);
  }
  for (const x of (sup ?? []) as unknown as { date: string; quantity: number; cost_price: number; supplier: string; stations: Named; products: Named }[]) {
    const litres = Number(x.quantity);
    const perLitre = Number(x.cost_price);
    rows.push([x.date, x.stations?.name ?? '', 'Supply received', x.products?.name ?? '', litres, perLitre, -(litres * perLitre), x.supplier ?? '']);
  }
  for (const x of (e ?? []) as unknown as { date: string; amount: number; expense_type: string; description: string | null; stations: Named }[]) {
    rows.push([x.date, x.stations?.name ?? '', 'Expense', x.expense_type, '', '', -Number(x.amount), x.description ?? '']);
  }
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  const csv = toCsv(['Date', 'Station', 'Type', 'Product / category', 'Litres', 'Price per litre (NGN)', 'Amount (NGN)', 'Notes'], rows);
  return { csv, filename: `tapp-report-${r.replace(/\s+/g, '-').toLowerCase()}-${today}.csv` };
}
