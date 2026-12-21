'use server';

import { z } from 'zod';
import webpush, { type PushSubscription } from 'web-push';
import { createClient } from '@/utils/supabase/server';
import { getSession } from '@/lib/server/auth';
import { dbError, fail, ok, parseInput, toActionError, UserFacingError, type ActionResult } from '@/lib/server/action';

const subscriptionSchema = z.object({
  endpoint: z.url().refine((u) => u.startsWith('https://'), 'Push endpoint must be https.'),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** Stores this device's push subscription for the signed-in user (one per device endpoint). */
export async function savePushSubscription(input: unknown): Promise<ActionResult> {
  try {
    const session = await getSession();
    if (!session) throw new UserFacingError('Please sign in again.');
    const subscription = parseInput(subscriptionSchema, input);
    const db = await createClient();
    await db.from('push_subscriptions').delete().eq('user_id', session.userId).eq('subscription->>endpoint', subscription.endpoint);
    const { error } = await db.from('push_subscriptions').insert({ user_id: session.userId, subscription });
    if (error) throw dbError(error, 'savePushSubscription');
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

/** Sends a test push to the signed-in user's own saved devices only. */
export async function sendTestPush(): Promise<ActionResult> {
  try {
    const session = await getSession();
    if (!session) throw new UserFacingError('Please sign in again.');
    const { NEXT_PUBLIC_VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subject } = process.env;
    if (!pub || !priv || !subject) return fail('Push notifications are not set up on the server yet.');
    webpush.setVapidDetails(subject, pub, priv);
    const db = await createClient();
    const { data: subs } = await db.from('push_subscriptions').select('subscription').eq('user_id', session.userId);
    if (!subs?.length) return fail('Turn on notifications on this device first.');
    await Promise.allSettled(
      subs.map((s) => webpush.sendNotification(s.subscription as PushSubscription, JSON.stringify({ title: 'TAPP test', body: 'Notifications are working on this device.', url: '/notifications' }))),
    );
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}
