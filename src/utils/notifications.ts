import 'server-only';
import webpush, { type PushSubscription } from 'web-push';
import { createAdminClient } from '@/utils/supabase/admin';

/**
 * In-app notifications (+ web push when VAPID keys are configured).
 * Runs with the service role on purpose: a manager's EOD has to notify admins,
 * and a manager's own permissions cannot (and must not) read other users' rows.
 * Callers must already have authorised the user before calling this.
 */

let vapidReady: boolean | null = null;
function ensureVapid(): boolean {
  if (vapidReady !== null) return vapidReady;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  vapidReady = Boolean(publicKey && privateKey && subject);
  if (vapidReady) webpush.setVapidDetails(subject!, publicKey!, privateKey!);
  return vapidReady;
}

async function sendWebPush(userIds: string[], title: string, body: string, url = '/') {
  if (!userIds.length || !ensureVapid()) return;
  const admin = createAdminClient();
  const { data: subs } = await admin.from('push_subscriptions').select('id, subscription').in('user_id', userIds);
  await Promise.all(
    (subs ?? []).map(async (sub) => {
      try {
        await webpush.sendNotification(sub.subscription as PushSubscription, JSON.stringify({ title, body, url }));
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 404/410: the browser unsubscribed. Drop the dead subscription.
        if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', sub.id);
        else console.error('[push] send failed', status ?? err);
      }
    }),
  );
}

export type NotificationPayload = {
  title: string;
  message: string;
  type: 'info' | 'supply' | 'urgent' | 'critical';
  /** One recipient. Leave out to notify every admin plus the station's manager. */
  recipient_id?: string;
  station_id?: string;
  product_id?: string;
};

export async function createNotification(payload: NotificationPayload) {
  try {
    const admin = createAdminClient();
    let recipients: string[];

    if (payload.recipient_id) {
      recipients = [payload.recipient_id];
    } else {
      const [{ data: admins }, managers] = await Promise.all([
        admin.from('users').select('id').eq('role', 'admin'),
        payload.station_id
          ? admin.from('station_assignments').select('user_id, users!inner(role)').eq('station_id', payload.station_id).eq('users.role', 'manager')
          : Promise.resolve({ data: [] as { user_id: string }[] }),
      ]);
      recipients = [...new Set([...(admins ?? []).map((a) => a.id as string), ...(managers.data ?? []).map((m) => m.user_id as string)])];
    }
    if (!recipients.length) return;

    const { error } = await admin.from('notifications').insert(
      recipients.map((recipient_id) => ({
        title: payload.title,
        message: payload.message,
        type: payload.type,
        recipient_id,
        station_id: payload.station_id ?? null,
        product_id: payload.product_id ?? null,
      })),
    );
    if (error) {
      console.error('[notifications] insert failed', error);
      return;
    }
    await sendWebPush(recipients, payload.title, payload.message, '/notifications');
  } catch (err) {
    // A notification failure must never fail the user's action.
    console.error('[notifications] unexpected error', err);
  }
}
