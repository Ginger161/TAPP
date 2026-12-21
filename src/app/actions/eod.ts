'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/utils/supabase/server';
import { requireManagerStation } from '@/lib/server/auth';
import { dbError, ok, toActionError, UserFacingError, type ActionResult } from '@/lib/server/action';
import { audit } from '@/lib/server/audit';
import { eodPayloadSchema } from '@/lib/eod';
import { formatDate } from '@/lib/dates';
import { remittanceBalance, roundMoney } from '@/lib/finance';
import { naira } from '@/lib/format';
import { createNotification } from '@/utils/notifications';
import { evaluateStockAndAlert } from '@/utils/stockAlerts';

/** Tables an EOD submission writes to, all tagged with its submission_id. */
const EOD_TABLES = ['sales_transactions', 'expenses', 'tank_dippings', 'daily_remittance'] as const;

export type EodResult = ActionResult<{ duplicate: boolean; alreadySaved: boolean }>;

/**
 * Saves a manager's End-of-Day log: sales per product, tank dips, expenses and the remittance.
 *
 * - Validated with the same schema the form uses (src/lib/eod.ts).
 * - Idempotent: a retried submission (same submissionId) is recognised and not saved twice.
 * - A second log for a date that already has one is saved but flagged `is_duplicate` for admin review.
 * - If any write fails, rows already written for this submission are deleted again.
 *   (Planned: move into one Postgres function so it is a single transaction. See docs/DATABASE_TODO.md.)
 */
export async function submitEod(input: unknown): Promise<EodResult> {
  let cleanup: (() => Promise<void>) | null = null;
  try {
    const { userId, stationId, stationName } = await requireManagerStation();
    const payload = eodPayloadSchema().parse(input);
    const db = await createClient();
    const sid = payload.submissionId;

    const { data: existing } = await db
      .from('daily_remittance')
      .select('id, submission_id')
      .eq('station_id', stationId)
      .eq('date', payload.date);
    if (existing?.some((r) => r.submission_id === sid)) {
      return ok({ duplicate: false, alreadySaved: true });
    }
    const duplicate = (existing?.length ?? 0) > 0;

    const { data: validProducts } = await db.from('products').select('id').in('id', payload.products.map((p) => p.productId));
    if ((validProducts?.length ?? 0) !== new Set(payload.products.map((p) => p.productId)).size) {
      throw new UserFacingError('A product on this form no longer exists. Refresh the page and try again.');
    }

    cleanup = async () => {
      for (const table of EOD_TABLES) {
        const { error } = await db.from(table).delete().eq('submission_id', sid).eq('station_id', stationId);
        if (error) console.error(`[eod] cleanup of ${table} failed for ${sid}`, error);
      }
    };

    const sales = payload.products.flatMap((p) =>
      p.batches.map((b) => ({
        station_id: stationId,
        product_id: p.productId,
        date: payload.date,
        start_meter: b.startMeter,
        close_meter: b.closeMeter,
        quantity_sold: b.litres,
        selling_price: b.pricePerLitre,
        total_amount: roundMoney(b.litres * b.pricePerLitre),
        submitted_by_id: userId,
        submission_id: sid,
      })),
    );
    const expenses = payload.expenses
      .filter((e) => e.amount > 0)
      .map((e) => ({
        station_id: stationId,
        expense_type: e.type,
        amount: roundMoney(e.amount),
        date: payload.date,
        description: e.description,
        submitted_by_id: userId,
        status: 'approved',
        submission_id: sid,
      }));
    const dips = payload.products.map((p) => ({
      station_id: stationId,
      tank_id: `${p.productId}-tank`,
      product_id: p.productId,
      date: payload.date,
      dipped_volume: p.dipVolume,
      submission_id: sid,
    }));

    const gross = roundMoney(sales.reduce((s, r) => s + r.total_amount, 0));
    const expenseTotal = roundMoney(expenses.reduce((s, r) => s + r.amount, 0));

    if (sales.length) {
      const { error } = await db.from('sales_transactions').insert(sales);
      if (error) throw dbError(error, 'eod:sales');
    }
    if (expenses.length) {
      const { error } = await db.from('expenses').insert(expenses);
      if (error) throw dbError(error, 'eod:expenses');
    }
    {
      const { error } = await db.from('tank_dippings').insert(dips);
      if (error) throw dbError(error, 'eod:dips');
    }
    {
      const { error } = await db.from('daily_remittance').insert({
        station_id: stationId,
        date: payload.date,
        manager_id: userId,
        gross_revenue: gross,
        total_expenses: expenseTotal,
        pos_to_account: roundMoney(payload.pos),
        cash_to_bank: roundMoney(payload.cash),
        balance_due: roundMoney(remittanceBalance({ grossRevenue: gross, expenses: expenseTotal, pos: payload.pos, cash: payload.cash })),
        is_duplicate: duplicate,
        submission_id: sid,
      });
      if (error) throw dbError(error, 'eod:remittance');
    }
    cleanup = null; // fully saved

    await audit(db, {
      userId, table: 'daily_remittance', action: `${stationName} filed the EOD log for ${formatDate(payload.date)}${duplicate ? ' (second log for this date)' : ''}`,
      details: { submissionId: sid, gross, expenses: expenseTotal, duplicate },
    });

    await createNotification({
      title: duplicate ? 'Second EOD log for the same day' : 'EOD log submitted',
      message: duplicate
        ? `${stationName} filed another EOD log for ${formatDate(payload.date)}. Both are saved; please review them. Sales ${naira(gross)}, expenses ${naira(expenseTotal)}.`
        : `${stationName} filed the EOD log for ${formatDate(payload.date)}. Sales ${naira(gross)}, expenses ${naira(expenseTotal)}.`,
      type: duplicate ? 'urgent' : 'info',
      station_id: stationId,
    });

    for (const productId of new Set(sales.map((s) => s.product_id))) {
      evaluateStockAndAlert(stationId, productId).catch((e) => console.error(e));
    }

    revalidatePath('/manager', 'layout');
    revalidatePath('/admin', 'layout');
    revalidatePath('/viewer', 'layout');
    return ok({ duplicate, alreadySaved: false });
  } catch (err) {
    if (cleanup) await cleanup();
    return toActionError(err);
  }
}
