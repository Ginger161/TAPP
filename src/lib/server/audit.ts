import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Writes an audit_log row (architecture doc, Section 8: every write action is audited).
 * Best-effort: a failed audit write is logged but never undoes the user's action.
 */
export async function audit(
  db: SupabaseClient,
  entry: { userId: string; table: string; recordId?: string | null; action: string; details?: Record<string, unknown> },
) {
  const { error } = await db.from('audit_log').insert({
    user_id: entry.userId,
    table_name: entry.table,
    record_id: entry.recordId ?? null,
    action: entry.action,
    details: entry.details ?? {},
  });
  if (error) console.error('[audit] failed to write audit_log', error);
}
