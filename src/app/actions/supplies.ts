'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { requireManagerStation, requireRole, requireSupplyPermission } from '@/lib/server/auth';
import { dbError, ok, parseInput, toActionError, UserFacingError, type ActionResult } from '@/lib/server/action';
import { audit } from '@/lib/server/audit';
import { createNotification } from '@/utils/notifications';
import { evaluateStockAndAlert } from '@/utils/stockAlerts';
import { todayInLagos } from '@/lib/dates';
import { litres as fmtLitres, naira } from '@/lib/format';

const MAX_LITRES = 1_000_000;
const MAX_COST_PER_LITRE = 1_000_000;

const id = z.string().min(1).max(64);
const litres = z.coerce.number().finite().positive('Enter the litres.').max(MAX_LITRES, 'That is more than any tanker carries. Check the litres.');
const costPerLitre = z.coerce.number().finite().positive('Enter the cost per litre.').max(MAX_COST_PER_LITRE, 'Enter the cost per LITRE, not the total.');

const createSchema = z.object({
  stationId: id,
  productId: id,
  litres,
  costPerLitre,
  supplier: z.string().trim().min(2, 'Enter the supplier.').max(120),
});

function revalidateSupplyViews() {
  revalidatePath('/manager', 'layout');
  revalidatePath('/admin', 'layout');
  revalidatePath('/viewer', 'layout');
}

/** Admin (or a viewer with the supply permission) sends fuel to a station. Stays pending until the manager accepts. */
export async function createSupply(input: z.input<typeof createSchema>): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSupplyPermission();
    const data = parseInput(createSchema, input);
    const db = await createClient();

    const [{ data: station }, { data: product }] = await Promise.all([
      db.from('stations').select('id, name').eq('id', data.stationId).maybeSingle(),
      db.from('products').select('id, name').eq('id', data.productId).maybeSingle(),
    ]);
    if (!station || !product) throw new UserFacingError('That station or product no longer exists.');

    const { data: row, error } = await db
      .from('supply_transactions')
      .insert({
        station_id: data.stationId,
        product_id: data.productId,
        quantity: data.litres,
        cost_price: data.costPerLitre,
        supplier: data.supplier,
        date: todayInLagos(),
        status: 'pending',
        initiator_id: session.userId,
      })
      .select('id')
      .single();
    if (error || !row) throw dbError(error, 'createSupply');

    await audit(db, {
      userId: session.userId, table: 'supply_transactions', recordId: row.id,
      action: `Sent ${fmtLitres(data.litres)} ${product.name} to ${station.name} at ${naira(data.costPerLitre)}/L`,
      details: { ...data },
    });

    const manager = await stationManagerId(data.stationId);
    if (manager) {
      await createNotification({
        title: 'Supply on its way',
        message: `${fmtLitres(data.litres)} of ${product.name} from ${data.supplier} is on its way to ${station.name}. Accept it once it is offloaded.`,
        type: 'supply',
        recipient_id: manager,
        station_id: data.stationId,
        product_id: data.productId,
      });
    }

    revalidateSupplyViews();
    return ok({ id: row.id as string });
  } catch (err) {
    return toActionError(err);
  }
}

const updateSchema = z.object({ supplyId: id, litres, costPerLitre });

/** Fix a typo on a supply that the station has not accepted yet. */
export async function updatePendingSupply(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  try {
    const session = await requireSupplyPermission();
    const data = parseInput(updateSchema, input);
    const db = await createClient();
    const { data: before } = await db.from('supply_transactions').select('quantity, cost_price, status').eq('id', data.supplyId).maybeSingle();
    if (!before) throw new UserFacingError('That supply could not be found.');
    if (before.status !== 'pending') throw new UserFacingError('This supply has already been accepted or rejected, so it can no longer be edited.');

    const { data: updated, error } = await db
      .from('supply_transactions')
      .update({ quantity: data.litres, cost_price: data.costPerLitre })
      .eq('id', data.supplyId)
      .eq('status', 'pending')
      .select('id');
    if (error) throw dbError(error, 'updatePendingSupply');
    if (!updated?.length) throw new UserFacingError('This supply was accepted or rejected a moment ago, so it was not changed.');

    await audit(db, {
      userId: session.userId, table: 'supply_transactions', recordId: data.supplyId,
      action: 'Edited a pending supply',
      details: { before: { litres: before.quantity, costPerLitre: before.cost_price }, after: { litres: data.litres, costPerLitre: data.costPerLitre } },
    });
    revalidateSupplyViews();
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

const decideSchema = z.object({
  supplyId: id,
  reason: z.string().trim().max(300).optional(),
});

/**
 * The station manager accepts (stock goes up) or rejects a pending delivery.
 * Admins may accept on a manager's behalf. Only `pending` supplies can change:
 * the update is conditional, so a double tap or a race cannot accept twice.
 */
async function decideSupply(input: z.input<typeof decideSchema>, decision: 'accepted' | 'rejected'): Promise<ActionResult> {
  try {
    const data = parseInput(decideSchema, input);
    const db = await createClient();

    const session = await requireRole('manager', 'admin');
    let stationScope: string | null = null;
    if (session.role === 'manager') stationScope = (await requireManagerStation()).stationId;
    else if (decision === 'rejected') throw new UserFacingError('Only the station manager can reject a delivery.');

    const { data: supply } = await db
      .from('supply_transactions')
      .select('id, station_id, product_id, initiator_id, quantity, status, stations(name), products(name)')
      .eq('id', data.supplyId)
      .maybeSingle();
    if (!supply || (stationScope && supply.station_id !== stationScope)) throw new UserFacingError('That supply could not be found.');
    if (supply.status !== 'pending') throw new UserFacingError(`This supply was already ${supply.status}.`);

    const patch = decision === 'accepted'
      ? { status: 'accepted', accepted_by_id: session.userId, accepted_at: new Date().toISOString() }
      : { status: 'rejected' };
    const { data: changed, error } = await db
      .from('supply_transactions')
      .update(patch)
      .eq('id', supply.id)
      .eq('status', 'pending')
      .select('id');
    if (error) throw dbError(error, `decideSupply:${decision}`);
    if (!changed?.length) throw new UserFacingError('This supply was already handled.');

    const stationName = (supply.stations as unknown as { name?: string } | null)?.name ?? 'A station';
    const productName = (supply.products as unknown as { name?: string } | null)?.name ?? 'fuel';
    const what = `${fmtLitres(Number(supply.quantity))} ${productName}`;
    const verb = decision === 'accepted' ? 'accepted' : 'rejected';
    const reason = data.reason ? ` Reason: ${data.reason}` : '';

    await audit(db, {
      userId: session.userId, table: 'supply_transactions', recordId: supply.id,
      action: `${stationName} ${verb} ${what}${session.role === 'admin' ? ' (admin, on behalf of the station)' : ''}.${reason}`,
      details: { decision, reason: data.reason ?? null },
    });

    if (supply.initiator_id && supply.initiator_id !== session.userId) {
      await createNotification({
        title: decision === 'accepted' ? 'Supply accepted' : 'Supply rejected',
        message: `${stationName} ${verb} the delivery of ${what}.${reason}`,
        type: 'supply',
        recipient_id: supply.initiator_id as string,
        station_id: supply.station_id as string,
        product_id: supply.product_id as string,
      });
    }
    if (decision === 'accepted') {
      evaluateStockAndAlert(supply.station_id as string, supply.product_id as string).catch((e) => console.error(e));
    }

    revalidateSupplyViews();
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

export async function acceptSupply(input: z.input<typeof decideSchema>) {
  return decideSupply(input, 'accepted');
}

export async function rejectSupply(input: z.input<typeof decideSchema>) {
  return decideSupply(input, 'rejected');
}

const transferSchema = z.object({
  productId: id,
  litres,
  destination: z.string().trim().min(2, 'Enter where the fuel went.').max(120),
  managerInCharge: z.string().trim().min(2, 'Enter who received it.').max(120),
  comment: z.string().trim().max(500).optional().default(''),
});

/** A manager records fuel moved out of their station to another site. */
export async function recordStockTransfer(input: z.input<typeof transferSchema>): Promise<ActionResult> {
  try {
    const { userId, stationId, stationName } = await requireManagerStation();
    const data = parseInput(transferSchema, input);
    const db = await createClient();
    const { error } = await db.from('stock_transfers').insert({
      source_station_id: stationId,
      product_id: data.productId,
      volume: data.litres,
      destination: data.destination,
      manager_in_charge: data.managerInCharge,
      comment: data.comment,
    });
    if (error) throw dbError(error, 'recordStockTransfer');
    await audit(db, {
      userId, table: 'stock_transfers', action: `${stationName} transferred ${fmtLitres(data.litres)} to ${data.destination}`, details: { ...data },
    });
    await createNotification({
      title: 'Stock transferred out',
      message: `${stationName} moved ${fmtLitres(data.litres)} to ${data.destination} (received by ${data.managerInCharge}).`,
      type: 'info',
      station_id: stationId,
      product_id: data.productId,
    });
    revalidateSupplyViews();
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

async function stationManagerId(stationId: string): Promise<string | null> {
  // Service role: the sender (admin/viewer) may not be allowed to read other users' rows.
  const admin = createAdminClient();
  const { data } = await admin
    .from('station_assignments')
    .select('user_id, users!inner(role)')
    .eq('station_id', stationId)
    .eq('users.role', 'manager')
    .limit(1)
    .maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}
