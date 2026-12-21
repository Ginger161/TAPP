/** Data shapes passed from the server to client components. Safe to import anywhere. */
import type { StockStatus } from './stock';
import type { ProfitSummary } from './finance';
import type { Timeframe, TrendPoint } from './timeframe';

export type { StockStatus, ProfitSummary, Timeframe, TrendPoint };

export type Role = 'admin' | 'manager' | 'viewer';

export type ProductStockView = {
  productId: string;
  productName: string;
  stock: number;
  capacity: number;
  fill: number;
  daysRemaining: number;
  avgDailySales: number;
  status: StockStatus;
  statusByDays: StockStatus;
  statusByFill: StockStatus;
  critical: boolean;
};

export type PendingSupplyView = {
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

export type StationCard = {
  id: string;
  name: string;
  location: string | null;
  status: StockStatus;
  managerName: string | null;
  products: ProductStockView[];
  pendingSupplies: number;
  lastEodDate: string | null;
};

export type OverviewData = {
  today: string;
  kpi: { litresToday: number; revenueToday: number; pendingLitres: number; stationsRed: number; stationsTotal: number };
  stations: StationCard[];
  pendingSupplies: PendingSupplyView[];
  duplicateEods: DuplicateEodView[];
  products: { id: string; name: string }[];
  canSupply: boolean;
};

export type DuplicateEodView = { id: string; stationId: string; stationName: string; date: string; createdAt: string };

export type LedgerSale = {
  id: string;
  date: string;
  createdAt: string;
  productName: string;
  litres: number;
  pricePerLitre: number;
  total: number;
  edited: { by: string | null; originalLitres: number | null } | null;
};

export type LedgerExpense = {
  id: string;
  date: string;
  createdAt: string;
  type: string;
  description: string | null;
  amount: number;
  edited: { by: string | null; originalAmount: number | null } | null;
};

export type LedgerDay = { date: string; sales: LedgerSale[]; expenses: LedgerExpense[]; salesTotal: number; expensesTotal: number };

export type RemittanceView = {
  date: string;
  grossRevenue: number;
  expenses: number;
  pos: number;
  cash: number;
  balanceDue: number;
  duplicate: boolean;
};

export type StationDetailData = {
  station: { id: string; name: string; location: string | null };
  timeframe: Timeframe;
  stock: ProductStockView[];
  status: StockStatus;
  pendingSupplies: PendingSupplyView[];
  trend: TrendPoint[];
  profit: ProfitSummary;
  ledger: LedgerDay[];
  lastRemittance: RemittanceView | null;
  products: { id: string; name: string }[];
};

export type ManagerDashboardData = {
  stationName: string;
  today: string;
  stock: ProductStockView[];
  pendingSupplies: PendingSupplyView[];
  trend: TrendPoint[];
  monthProfit: ProfitSummary;
  todaysLog: { submitted: boolean; date: string };
  lastRemittance: RemittanceView | null;
};
