'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';

/**
 * Re-renders the page when rows change in the given tables (Supabase Realtime),
 * so a dashboard stays current without a manual refresh. Bursts are debounced.
 */
export function LiveRefresh({ tables, filter, channel }: { tables: string[]; filter?: string; channel: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = tables.join(',');

  useEffect(() => {
    const supabase = createClient();
    const ch = supabase.channel(channel);
    for (const table of key.split(',')) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 600);
      });
    }
    ch.subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(ch);
    };
  }, [key, filter, channel, router]);

  return null;
}
