/**
 * Made-up data for the dev-only preview screens (/dev/preview/...).
 * Lets every screen be checked at every screen size without a database.
 * Station names and figures are invented.
 */
import { assessStock } from '@/lib/stock';
import { profitSummary } from '@/lib/finance';
import { timeframeRange } from '@/lib/timeframe';
import { addDays } from '@/lib/dates';
import type { StockStatus } from '@/lib/stock';
import type {
  LedgerDay, ManagerDashboardData, OverviewData, PendingSupplyView, ProductStockView, StationCard, StationDetailData,
} from '@/lib/types';
import type { AnalyticsData } from '@/components/AnalyticsView';

export const TODAY = '2026-12-21';
export const PRODUCTS = [
  { id: 'p-pms', name: 'PMS (Petrol)' },
  { id: 'p-ago', name: 'AGO (Diesel)' },
  { id: 'p-dpk', name: 'DPK (Kerosene)' },
];

function stock(productIdx: number, litres: number, soldIn7Days: number, capacity = 45000): ProductStockView {
  const a = assessStock({ stock: litres, litresSoldInWindow: soldIn7Days, capacity });
  return {
    productId: PRODUCTS[productIdx].id,
    productName: PRODUCTS[productIdx].name,
    stock: a.stock,
    capacity: a.capacity,
    fill: a.fill,
    daysRemaining: a.daysRemaining,
    avgDailySales: a.avgDailySales,
    status: a.status,
    statusByDays: a.statusByDays,
    statusByFill: a.statusByFill,
    critical: a.critical,
  };
}

const worst = (s: ProductStockView[]): StockStatus => (s.some((p) => p.status === 'Red') ? 'Red' : s.some((p) => p.status === 'Yellow') ? 'Yellow' : 'Green');

const stationStock: Record<string, ProductStockView[]> = {
  ikeja: [stock(0, 2500, 6650), stock(1, 18000, 14000), stock(2, 6000, 2100, 20000)],
  lekki: [stock(0, 21000, 28000), stock(1, 9000, 9800)],
  ajah: [stock(0, 39000, 31500), stock(1, 30000, 12000), stock(2, 15000, 3500, 20000)],
  yaba: [stock(0, 12500, 17500), stock(1, 4100, 3200)],
};

const stationMeta = [
  { id: 'ikeja', name: 'Ikeja Main', location: 'Obafemi Awolowo Way, Ikeja', manager: 'adaeze.o@tycoon.example', lastEod: addDays(TODAY, -1), pending: 1 },
  { id: 'lekki', name: 'Lekki Phase 1', location: 'Admiralty Way, Lekki', manager: 'tunde.b@tycoon.example', lastEod: addDays(TODAY, -3), pending: 0 },
  { id: 'ajah', name: 'Ajah Junction', location: 'Lekki–Epe Expressway, Ajah', manager: 'chioma.e@tycoon.example', lastEod: addDays(TODAY, -1), pending: 1 },
  { id: 'yaba', name: 'Yaba Tech Gate', location: 'Herbert Macaulay Way, Yaba', manager: null, lastEod: null, pending: 0 },
];

export const PENDING: PendingSupplyView[] = [
  { id: 's1', stationId: 'ikeja', stationName: 'Ikeja Main', productId: 'p-pms', productName: 'PMS (Petrol)', litres: 33000, costPerLitre: 1145, supplier: 'Apapa Depot', date: TODAY },
  { id: 's2', stationId: 'ajah', stationName: 'Ajah Junction', productId: 'p-ago', productName: 'AGO (Diesel)', litres: 15000, costPerLitre: 1320.5, supplier: 'Ibafo Depot', date: addDays(TODAY, -1) },
];

const RANK = { Red: 0, Yellow: 1, Green: 2 } as const;

export function overview(canSupply = true): OverviewData {
  const stations: StationCard[] = stationMeta.map((m) => ({
    id: m.id,
    name: m.name,
    location: m.location,
    status: worst(stationStock[m.id]),
    managerName: m.manager,
    products: stationStock[m.id],
    pendingSupplies: m.pending,
    lastEodDate: m.lastEod,
  })).sort((a, b) => RANK[a.status] - RANK[b.status]);
  return {
    today: TODAY,
    kpi: { litresToday: 24830, revenueToday: 29_423_550, pendingLitres: 48000, stationsRed: stations.filter((s) => s.status === 'Red').length, stationsTotal: stations.length },
    stations,
    pendingSupplies: PENDING,
    duplicateEods: [{ id: 'd1', stationId: 'ajah', stationName: 'Ajah Junction', date: addDays(TODAY, -2), createdAt: `${addDays(TODAY, -1)}T08:12:00Z` }],
    products: PRODUCTS,
    canSupply,
  };
}

function trend(days: number, base: number) {
  return timeframeRange(days === 30 ? '30D' : '7D', TODAY).keys.map((date, i) => ({
    date,
    volume: Math.round(base * (0.75 + 0.35 * Math.abs(Math.sin(i * 1.7))) + (i % 7 === 5 ? base * 0.3 : 0)),
  }));
}

const ledger: LedgerDay[] = [0, 1, 2, 3].map((d) => {
  const date = addDays(TODAY, -(d + 1));
  const sales = [
    { id: `ls${d}a`, date, createdAt: `${date}T19:40:00Z`, productName: 'PMS (Petrol)', litres: 920 + d * 35, pricePerLitre: 1185, total: (920 + d * 35) * 1185, edited: d === 1 ? { by: 'Admin', originalLitres: 9200 } : null },
    { id: `ls${d}b`, date, createdAt: `${date}T19:40:00Z`, productName: 'AGO (Diesel)', litres: 1800 - d * 40, pricePerLitre: 1390, total: (1800 - d * 40) * 1390, edited: null },
  ];
  const expenses = [
    { id: `le${d}a`, date, createdAt: `${date}T19:40:00Z`, type: 'Generator Fuel', description: 'Diesel for the station generator', amount: 18000, edited: null },
    ...(d % 2 === 0 ? [{ id: `le${d}b`, date, createdAt: `${date}T19:40:00Z`, type: 'Others', description: 'Replaced nozzle on pump 3', amount: 42500, edited: null }] : []),
  ];
  return { date, sales, expenses, salesTotal: sales.reduce((s, x) => s + x.total, 0), expensesTotal: expenses.reduce((s, x) => s + x.amount, 0) };
});

const remittance = { date: addDays(TODAY, -1), grossRevenue: 3_592_200, expenses: 60_500, pos: 2_100_000, cash: 1_400_000, balanceDue: 31_700, duplicate: false };

export function stationDetail(): StationDetailData {
  return {
    station: { id: 'ikeja', name: 'Ikeja Main', location: 'Obafemi Awolowo Way, Ikeja' },
    timeframe: '30D',
    stock: stationStock.ikeja,
    status: worst(stationStock.ikeja),
    pendingSupplies: PENDING.filter((p) => p.stationId === 'ikeja'),
    trend: trend(30, 2600),
    profit: profitSummary(94_210_000, 81_640_000, 1_820_000),
    ledger,
    lastRemittance: remittance,
    products: PRODUCTS,
  };
}

export function managerHome(submitted = false): ManagerDashboardData {
  return {
    stationName: 'Ikeja Main',
    today: TODAY,
    stock: stationStock.ikeja,
    pendingSupplies: PENDING.filter((p) => p.stationId === 'ikeja'),
    trend: trend(7, 2600),
    monthProfit: profitSummary(61_300_000, 53_050_000, 1_120_000),
    todaysLog: { submitted, date: TODAY },
    lastRemittance: remittance,
  };
}

export function analytics(): AnalyticsData {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return {
    stations: stationMeta.map((s) => ({ id: s.id, name: s.name })),
    stationId: '',
    range: '30d',
    financials: {
      grossRevenue: 312_450_000, cogs: 271_900_000, totalExpenses: 6_310_000, netProfit: 34_240_000, litresSold: 241_300,
      productBreakdown: [
        { productId: 'p-pms', productName: 'PMS (Petrol)', litres: 151_000, revenue: 178_935_000, cogs: 172_895_000 },
        { productId: 'p-ago', productName: 'AGO (Diesel)', litres: 78_300, revenue: 108_837_000, cogs: 85_400_000 },
        { productId: 'p-dpk', productName: 'DPK (Kerosene)', litres: 12_000, revenue: 24_678_000, cogs: 13_605_000 },
      ],
    },
    years: ['2026', '2025'],
    availableYears: ['2026', '2025', '2024'],
    yearly: months.map((name, i) => ({
      name,
      '2026': 180_000 + i * 6_000 + (i % 3) * 9_000,
      '2025': 150_000 + i * 5_000 + (i % 4) * 7_000,
    })) as AnalyticsData['yearly'],
  };
}

export const MANAGER_SUPPLY_HISTORY = [
  { id: 'h1', litres: 33000, supplier: 'Apapa Depot', date: addDays(TODAY, -6), status: 'accepted' as const, productName: 'PMS (Petrol)' },
  { id: 'h2', litres: 15000, supplier: 'Ibafo Depot', date: addDays(TODAY, -9), status: 'rejected' as const, productName: 'AGO (Diesel)' },
];
