'use server';

import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { requireRole } from '@/lib/server/auth';

export type AuditEntry = {
  id: string;
  at: string;
  who: string;
  role: string | null;
  action: string;
  table: string;
};

const optsSchema = z.object({ page: z.number().int().min(1).max(10_000), table: z.string().max(64).optional() });
const PAGE = 50;

/** The system-wide audit trail (architecture doc, Section 8), newest first, with who did each thing. */
export async function getAuditLog(page = 1, table?: string): Promise<{ entries: AuditEntry[]; hasMore: boolean }> {
  await requireRole('admin');
  const o = optsSchema.parse({ page, table: table || undefined });
  const db = await createClient();
  let q = db.from('audit_log').select('id, created_at, user_id, action, table_name').order('created_at', { ascending: false }).range((o.page - 1) * PAGE, o.page * PAGE);
  if (o.table) q = q.eq('table_name', o.table);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; created_at: string; user_id: string | null; action: string; table_name: string }[];

  const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
  const who = new Map<string, { email: string; role: string | null }>();
  if (ids.length && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createAdminClient();
    const [{ data: auth }, { data: profiles }] = await Promise.all([
      admin.auth.admin.listUsers({ perPage: 1000 }),
      admin.from('users').select('id, role').in('id', ids),
    ]);
    const roles = new Map((profiles ?? []).map((p) => [p.id as string, p.role as string]));
    for (const u of auth?.users ?? []) if (ids.includes(u.id)) who.set(u.id, { email: u.email ?? u.id, role: roles.get(u.id) ?? null });
  }

  return {
    entries: rows.slice(0, PAGE).map((r) => ({
      id: r.id,
      at: r.created_at,
      who: (r.user_id && who.get(r.user_id)?.email) || 'System',
      role: (r.user_id && who.get(r.user_id)?.role) || null,
      action: r.action,
      table: r.table_name,
    })),
    hasMore: rows.length > PAGE,
  };
}
