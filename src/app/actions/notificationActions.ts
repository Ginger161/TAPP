'use server';

import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { getSession } from '@/lib/server/auth';

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
};

const FIELDS = 'id, title, message, type, is_read, created_at';

async function scoped() {
  const session = await getSession();
  if (!session) return null;
  return { session, db: await createClient() };
}

export async function getRecentNotifications(): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
  const ctx = await scoped();
  if (!ctx) return { notifications: [], unreadCount: 0 };
  const [{ data }, { count }] = await Promise.all([
    ctx.db.from('notifications').select(FIELDS).eq('recipient_id', ctx.session.userId).order('created_at', { ascending: false }).limit(10),
    ctx.db.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', ctx.session.userId).eq('is_read', false),
  ]);
  return { notifications: (data ?? []) as NotificationItem[], unreadCount: count ?? 0 };
}

const pageSchema = z.object({ page: z.number().int().min(1).max(10_000), limit: z.number().int().min(1).max(100) });

export async function getPaginatedNotifications(page = 1, limit = 20): Promise<{ data: NotificationItem[]; count: number }> {
  const ctx = await scoped();
  if (!ctx) return { data: [], count: 0 };
  const p = pageSchema.parse({ page, limit });
  const from = (p.page - 1) * p.limit;
  const { data, count } = await ctx.db
    .from('notifications')
    .select(FIELDS, { count: 'exact' })
    .eq('recipient_id', ctx.session.userId)
    .order('created_at', { ascending: false })
    .range(from, from + p.limit - 1);
  return { data: (data ?? []) as NotificationItem[], count: count ?? 0 };
}

const idsSchema = z.array(z.string().min(1).max(64)).min(1).max(200);

export async function markNotificationsAsRead(ids: string[]): Promise<{ ok: boolean }> {
  const ctx = await scoped();
  if (!ctx) return { ok: false };
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false };
  const { error } = await ctx.db.from('notifications').update({ is_read: true }).in('id', parsed.data).eq('recipient_id', ctx.session.userId);
  return { ok: !error };
}

export async function markAllAsRead(): Promise<{ ok: boolean }> {
  const ctx = await scoped();
  if (!ctx) return { ok: false };
  const { error } = await ctx.db.from('notifications').update({ is_read: true }).eq('recipient_id', ctx.session.userId).eq('is_read', false);
  return { ok: !error };
}
