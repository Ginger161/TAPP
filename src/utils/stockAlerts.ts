import 'server-only';
import { createAdminClient } from '@/utils/supabase/admin';
import { createNotification } from './notifications';
import { loadCapacities, loadLedger, loadThresholds, loadWindowSales } from '@/lib/server/data';
import { assessStock } from '@/lib/stock';
import { costKey } from '@/lib/finance';
import { daysLeft, litres } from '@/lib/format';
import { formatDateTime } from '@/lib/dates';

const COOLDOWN_HOURS = 12;

/**
 * Re-checks one product at one station and raises a low-stock notification when it
 * drops to Yellow or Red. Repeats are held back for 12 hours unless it gets worse.
 * Uses the same assessment as every dashboard (src/lib/stock.ts).
 */
export async function evaluateStockAndAlert(stationId: string, productId: string) {
  try {
    const db = createAdminClient();
    const [thresholds, ledger, capacities, sold, { data: station }, { data: product }, { data: state }] = await Promise.all([
      loadThresholds(db),
      loadLedger(db, [stationId]),
      loadCapacities(db, [stationId]),
      loadWindowSales(db, [stationId]),
      db.from('stations').select('name').eq('id', stationId).maybeSingle(),
      db.from('products').select('name').eq('id', productId).maybeSingle(),
      db.from('alert_state').select('*').eq('station_id', stationId).eq('product_id', productId).maybeSingle(),
    ]);
    const key = costKey(stationId, productId);
    const a = assessStock({ stock: ledger.stock.get(key) ?? 0, litresSoldInWindow: sold.get(key) ?? 0, thresholds, capacity: capacities.get(key) });
    const level = a.critical ? 'Critical' : a.status;

    if (level === 'Green') {
      if (state) await db.from('alert_state').delete().eq('id', state.id);
      return;
    }

    const rank = { Yellow: 1, Red: 2, Critical: 3 } as const;
    const lastLevel = (state?.last_alert_level ?? null) as keyof typeof rank | null;
    const hoursSince = state ? (Date.now() - new Date(state.last_alert_time).getTime()) / 3_600_000 : Infinity;
    const escalated = !lastLevel || rank[level] > (rank[lastLevel] ?? 0);
    if (!escalated && hoursSince < COOLDOWN_HOURS) return;

    const stationName = station?.name ?? 'A station';
    const productName = product?.name ?? 'fuel';
    const left = `${litres(a.stock)} left (${daysLeft(a.daysRemaining)} at the current rate)`;
    const message =
      a.stock <= 0
        ? `${stationName} has no ${productName} left according to the records (${litres(a.stock)}). Send a supply now. Checked ${formatDateTime(new Date())}.`
        : level === 'Critical'
          ? `${stationName} is about to run out of ${productName}: ${left}. Send a supply today.`
          : level === 'Red'
            ? `${stationName} is low on ${productName}: ${left}, tank ${Math.round(a.fill * 100)}% full. Plan a supply.`
            : `${stationName} is getting low on ${productName}: ${left}.`;

    await createNotification({
      title: level === 'Yellow' ? `Low stock: ${productName}` : `Urgent: ${productName} at ${stationName}`,
      message,
      type: level === 'Yellow' ? 'urgent' : 'critical',
      station_id: stationId,
      product_id: productId,
    });

    const row = { last_alert_level: level, last_alert_time: new Date().toISOString() };
    if (state) await db.from('alert_state').update(row).eq('id', state.id);
    else await db.from('alert_state').insert({ station_id: stationId, product_id: productId, ...row });
  } catch (err) {
    console.error('[stockAlerts] failed', err);
  }
}
