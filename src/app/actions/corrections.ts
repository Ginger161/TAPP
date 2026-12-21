'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { requireRole } from '@/lib/server/auth';
import { dbError, ok, parseInput, toActionError, UserFacingError, type ActionResult } from '@/lib/server/action';
import { audit } from '@/lib/server/audit';
import { roundMoney } from '@/lib/finance';
import { evaluateStockAndAlert } from '@/utils/stockAlerts';

const schema = z.object({
  kind: z.enum(['sale', 'expense']),
  recordId: z.string().min(1).max(64),
  /** Litres for a sale, naira for an expense. */
  newValue: z.coerce.number().finite().positive('Enter a value greater than zero.').max(100_000_000_000),
  reason: z.string().trim().min(3, 'Say why this is being corrected.').max(300),
});

/**
 * Admin correction of a submitted sale (litres) or expense (amount).
 * The original is never lost: it is kept on the record, in `corrections`, and in the audit log.
 * The "before" value always comes from the database, never from the browser.
 */
export async function correctRecord(input: z.input<typeof schema>): Promise<ActionResult> {
  try {
    const session = await requireRole('admin');
    const data = parseInput(schema, input);
    const db = await createClient();
    const table = data.kind === 'sale' ? 'sales_transactions' : 'expenses';

    if (data.kind === 'sale') {
      const { data: row } = await db
        .from('sales_transactions')
        .select('id, station_id, product_id, quantity_sold, selling_price, original_value, is_edited')
        .eq('id', data.recordId)
        .maybeSingle();
      if (!row) throw new UserFacingError('That sale could not be found.');
      const before = Number(row.quantity_sold);
      if (before === data.newValue) throw new UserFacingError('That is the same as the current value.');
      const price = Number(row.selling_price) || 0;

      await logCorrection(db, session.userId, table, row.id, { litres: before }, { litres: data.newValue }, data.reason);
      const { error } = await db
        .from('sales_transactions')
        .update({
          quantity_sold: data.newValue,
          total_amount: roundMoney(data.newValue * price),
          is_edited: true,
          edited_by: session.email,
          original_value: row.is_edited ? row.original_value : before,
        })
        .eq('id', row.id);
      if (error) throw dbError(error, 'correctRecord:sale');
      await audit(db, {
        userId: session.userId, table, recordId: row.id,
        action: `Corrected sale from ${before} L to ${data.newValue} L. Reason: ${data.reason}`,
        details: { before, after: data.newValue, reason: data.reason },
      });
      evaluateStockAndAlert(row.station_id as string, row.product_id as string).catch((e) => console.error(e));
    } else {
      const { data: row } = await db
        .from('expenses')
        .select('id, amount, original_value, is_edited')
        .eq('id', data.recordId)
        .maybeSingle();
      if (!row) throw new UserFacingError('That expense could not be found.');
      const before = Number(row.amount);
      if (before === data.newValue) throw new UserFacingError('That is the same as the current value.');

      await logCorrection(db, session.userId, table, row.id, { amount: before }, { amount: data.newValue }, data.reason);
      const { error } = await db
        .from('expenses')
        .update({
          amount: roundMoney(data.newValue),
          is_edited: true,
          edited_by: session.email,
          original_value: row.is_edited ? row.original_value : before,
        })
        .eq('id', row.id);
      if (error) throw dbError(error, 'correctRecord:expense');
      await audit(db, {
        userId: session.userId, table, recordId: row.id,
        action: `Corrected expense from ₦${before} to ₦${data.newValue}. Reason: ${data.reason}`,
        details: { before, after: data.newValue, reason: data.reason },
      });
    }

    revalidatePath('/admin', 'layout');
    revalidatePath('/viewer', 'layout');
    revalidatePath('/manager', 'layout');
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

async function logCorrection(
  db: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  table: string,
  recordId: string,
  before: Record<string, number>,
  after: Record<string, number>,
  reason: string,
) {
  const { error } = await db.from('corrections').insert({
    table_name: table,
    record_id: recordId,
    original_value: { ...before, reason },
    new_value: after,
    corrected_by_id: userId,
  });
  if (error) throw dbError(error, 'logCorrection');
}
