/**
 * Profit maths (architecture doc, Section 2A: weighted average cost).
 *
 * - Supply `cost_price` is the cost PER LITRE.
 * - COGS = litres sold × weighted-average cost per litre for that station and product.
 *   The weighted average comes from the `stock_ledger` view's `average_cost` column.
 * - Net profit = revenue − COGS − expenses.
 */

export type CostKey = `${string}:${string}`; // `${stationId}:${productId}`

export function costKey(stationId: string, productId: string): CostKey {
  return `${stationId}:${productId}`;
}

/** Folds one new delivery into a running weighted average (the formula from Section 2A). */
export function nextWeightedAverage(
  current: { litres: number; avgCost: number },
  delivery: { litres: number; costPerLitre: number },
): number {
  const totalLitres = current.litres + delivery.litres;
  if (totalLitres <= 0) return 0;
  const oldLitres = Math.max(0, current.litres);
  return (oldLitres * current.avgCost + delivery.litres * delivery.costPerLitre) / (oldLitres + delivery.litres);
}

export type SaleForCogs = { stationId: string; productId: string; litres: number };

export function costOfGoodsSold(sales: SaleForCogs[], avgCostByKey: Map<CostKey, number>): number {
  let total = 0;
  for (const sale of sales) {
    const cost = avgCostByKey.get(costKey(sale.stationId, sale.productId)) ?? 0;
    const litres = Number(sale.litres);
    if (Number.isFinite(litres) && Number.isFinite(cost)) total += litres * cost;
  }
  return total;
}

export type ProfitSummary = {
  revenue: number;
  cogs: number;
  expenses: number;
  grossProfit: number;
  netProfit: number;
};

export function profitSummary(revenue: number, cogs: number, expenses: number): ProfitSummary {
  const grossProfit = revenue - cogs;
  return { revenue, cogs, expenses, grossProfit, netProfit: grossProfit - expenses };
}

/** What the manager still owes after expenses, POS transfers and cash banked. */
export function remittanceBalance(input: {
  grossRevenue: number;
  expenses: number;
  pos: number;
  cash: number;
}): number {
  return input.grossRevenue - input.expenses - input.pos - input.cash;
}

/** Money values are stored to the kobo. */
export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
