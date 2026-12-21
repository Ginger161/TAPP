import 'server-only';
import { notFound } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { requireManagerStation, requireRole } from './auth';
import { loadPendingSupplies, loadProducts, loadProfit, loadStockAssessments, loadTrend, type ProductStock } from './data';
import { addDays, startOfMonth, todayInLagos } from '@/lib/dates';
import { compareStatus, worstStatus } from '@/lib/stock';
import { timeframeRange, type Timeframe } from '@/lib/timeframe';
import type {
  DuplicateEodView, LedgerDay, LedgerExpense, LedgerSale, ManagerDashboardData,
  OverviewData, ProductStockView, RemittanceView, StationCard, StationDetailData,
} from '@/lib/types';

function toView(p: ProductStock): ProductStockView {
  return {
    productId: p.productId,
    productName: p.productName,
    stock: p.stock,
    capacity: p.capacity,
    fill: p.fill,
    daysRemaining: p.daysRemaining,
    avgDailySales: p.avgDailySales,
    status: p.status,
    statusByDays: p.statusByDays,
    statusByFill: p.statusByFill,
    critical: p.critical,
  };
}

type RemittanceRow = {
  date: string; gross_revenue: number; total_expenses: number; pos_to_account: number;
  cash_to_bank: number; balance_due: number; is_duplicate?: boolean | null;
};

function toRemittance(r: RemittanceRow | null | undefined): RemittanceView | null {
  if (!r) return null;
  return {
    date: r.date,
    grossRevenue: Number(r.gross_revenue) || 0,
    expenses: Number(r.total_expenses) || 0,
    pos: Number(r.pos_to_account) || 0,
    cash: Number(r.cash_to_bank) || 0,
    balanceDue: Number(r.balance_due) || 0,
    duplicate: Boolean(r.is_duplicate),
  };
}

/** Manager display names, from the auth emails. Only ever called after an admin/viewer check. */
async function managerNames(stationIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || stationIds.length === 0) return names;
  const admin = createAdminClient();
  const [{ data: assignments }, { data: auth }] = await Promise.all([
    admin.from('station_assignments').select('station_id, user_id, users!inner(role)').in('station_id', stationIds).eq('users.role', 'manager'),
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const emails = new Map((auth?.users ?? []).map((u) => [u.id, u.email ?? '']));
  for (const a of (assignments ?? []) as { station_id: string; user_id: string }[]) {
    const email = emails.get(a.user_id);
    if (email && !names.has(a.station_id)) names.set(a.station_id, email.split('@')[0]);
  }
  return names;
}

// ---------------------------------------------------------------------------
// Admin and viewer: all stations
// ---------------------------------------------------------------------------

export async function getOverview(): Promise<OverviewData> {
  const session = await requireRole('admin', 'viewer');
  const db = await createClient();
  const today = todayInLagos();

  const [{ data: stationRows }, products, pendingSupplies, { data: salesToday }, { data: remittances }] = await Promise.all([
    db.from('stations').select('*').order('name'),
    loadProducts(db),
    loadPendingSupplies(db),
    db.from('sales_transactions').select('quantity_sold, total_amount').eq('date', today),
    db.from('daily_remittance').select('*').gte('date', addDays(today, -30)).order('created_at', { ascending: false }),
  ]);

  const stations = (stationRows ?? []) as { id: string; name: string; location?: string | null }[];
  const ids = stations.map((s) => s.id);
  const [{ byStation }, names] = await Promise.all([loadStockAssessments(db, ids, products), managerNames(ids)]);

  const remitRows = (remittances ?? []) as (RemittanceRow & { id: string; station_id: string; created_at: string })[];
  const lastEod = new Map<string, string>();
  for (const r of remitRows) if (!lastEod.has(r.station_id) || r.date > lastEod.get(r.station_id)!) lastEod.set(r.station_id, r.date);

  const cards: StationCard[] = stations.map((s) => {
    const stock = (byStation.get(s.id) ?? []).map(toView);
    return {
      id: s.id,
      name: s.name,
      location: s.location ?? null,
      status: stock.length ? worstStatus(...stock.map((p) => p.status)) : 'Green',
      managerName: names.get(s.id) ?? null,
      products: stock,
      pendingSupplies: pendingSupplies.filter((p) => p.stationId === s.id).length,
      lastEodDate: lastEod.get(s.id) ?? null,
    };
  });
  cards.sort((a, b) => compareStatus(a.status, b.status) || a.name.localeCompare(b.name));

  const nameById = new Map(stations.map((s) => [s.id, s.name]));
  const duplicateEods: DuplicateEodView[] = remitRows
    .filter((r) => r.is_duplicate)
    .map((r) => ({ id: r.id, stationId: r.station_id, stationName: nameById.get(r.station_id) ?? 'Unknown station', date: r.date, createdAt: r.created_at }));

  const sales = (salesToday ?? []) as { quantity_sold: number; total_amount: number }[];
  return {
    today,
    kpi: {
      litresToday: sales.reduce((s, r) => s + (Number(r.quantity_sold) || 0), 0),
      revenueToday: sales.reduce((s, r) => s + (Number(r.total_amount) || 0), 0),
      pendingLitres: pendingSupplies.reduce((s, p) => s + p.litres, 0),
      stationsRed: cards.filter((c) => c.status === 'Red').length,
      stationsTotal: cards.length,
    },
    stations: cards,
    pendingSupplies,
    duplicateEods,
    products,
    canSupply: session.canSupply,
  };
}

// ---------------------------------------------------------------------------
// Admin and viewer: one station
// ---------------------------------------------------------------------------

const LEDGER_DAYS = 30;

export async function getStationDetail(stationId: string, timeframe: Timeframe): Promise<StationDetailData> {
  await requireRole('admin', 'viewer');
  const db = await createClient();
  const { data: station } = await db.from('stations').select('*').eq('id', stationId).maybeSingle();
  if (!station) notFound();

  const today = todayInLagos();
  const ledgerStart = addDays(today, -(LEDGER_DAYS - 1));
  const products = await loadProducts(db);
  const [{ byStation, avgCost }, pendingSupplies, trend, { data: sales }, { data: expenses }, { data: remittance }] = await Promise.all([
    loadStockAssessments(db, [stationId], products),
    loadPendingSupplies(db, stationId),
    loadTrend(db, timeframe, stationId),
    db.from('sales_transactions').select('id, date, created_at, quantity_sold, selling_price, total_amount, is_edited, edited_by, original_value, products(name)')
      .eq('station_id', stationId).gte('date', ledgerStart).order('created_at', { ascending: false }).limit(500),
    db.from('expenses').select('id, date, created_at, expense_type, description, amount, is_edited, edited_by, original_value')
      .eq('station_id', stationId).gte('date', ledgerStart).order('created_at', { ascending: false }).limit(500),
    db.from('daily_remittance').select('*').eq('station_id', stationId).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const profit = await loadProfit(db, timeframeRange(timeframe, today), avgCost, stationId);
  const stock = (byStation.get(stationId) ?? []).map(toView);

  return {
    station: { id: station.id, name: station.name, location: station.location ?? null },
    timeframe,
    stock,
    status: stock.length ? worstStatus(...stock.map((p) => p.status)) : 'Green',
    pendingSupplies,
    trend,
    profit,
    ledger: groupLedger(sales ?? [], expenses ?? []),
    lastRemittance: toRemittance(remittance as RemittanceRow | null),
    products,
  };
}

type SaleRow = {
  id: string; date: string; created_at: string; quantity_sold: number; selling_price: number | null; total_amount: number | null;
  is_edited?: boolean | null; edited_by?: string | null; original_value?: number | null; products?: { name: string } | null;
};
type ExpenseRow = {
  id: string; date: string; created_at: string; expense_type: string; description: string | null; amount: number;
  is_edited?: boolean | null; edited_by?: string | null; original_value?: number | null;
};

export function groupLedger(saleRows: unknown[], expenseRows: unknown[]): LedgerDay[] {
  const days = new Map<string, LedgerDay>();
  const day = (date: string) => {
    if (!days.has(date)) days.set(date, { date, sales: [], expenses: [], salesTotal: 0, expensesTotal: 0 });
    return days.get(date)!;
  };
  for (const r of saleRows as SaleRow[]) {
    const litres = Number(r.quantity_sold) || 0;
    const price = Number(r.selling_price) || 0;
    const total = r.total_amount != null ? Number(r.total_amount) : litres * price;
    const sale: LedgerSale = {
      id: r.id, date: r.date, createdAt: r.created_at, productName: r.products?.name ?? 'Fuel',
      litres, pricePerLitre: price, total,
      edited: r.is_edited ? { by: r.edited_by ?? null, originalLitres: r.original_value ?? null } : null,
    };
    const d = day(r.date);
    d.sales.push(sale);
    d.salesTotal += total;
  }
  for (const r of expenseRows as ExpenseRow[]) {
    const expense: LedgerExpense = {
      id: r.id, date: r.date, createdAt: r.created_at, type: r.expense_type, description: r.description,
      amount: Number(r.amount) || 0,
      edited: r.is_edited ? { by: r.edited_by ?? null, originalAmount: r.original_value ?? null } : null,
    };
    const d = day(r.date);
    d.expenses.push(expense);
    d.expensesTotal += expense.amount;
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// ---------------------------------------------------------------------------
// Manager: own station
// ---------------------------------------------------------------------------

export async function getManagerDashboard(): Promise<ManagerDashboardData> {
  const { stationId, stationName } = await requireManagerStation();
  const db = await createClient();
  const today = todayInLagos();
  const products = await loadProducts(db);

  const [{ byStation, avgCost }, pendingSupplies, trend, { data: todays }, { data: last }] = await Promise.all([
    loadStockAssessments(db, [stationId], products),
    loadPendingSupplies(db, stationId),
    loadTrend(db, '7D', stationId),
    db.from('daily_remittance').select('id').eq('station_id', stationId).eq('date', today).limit(1),
    db.from('daily_remittance').select('*').eq('station_id', stationId).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const monthProfit = await loadProfit(db, { startDate: startOfMonth(today), endDate: today }, avgCost, stationId);

  return {
    stationName,
    today,
    stock: (byStation.get(stationId) ?? []).map(toView),
    pendingSupplies,
    trend,
    monthProfit,
    todaysLog: { submitted: (todays ?? []).length > 0, date: today },
    lastRemittance: toRemittance(last as RemittanceRow | null),
  };
}
