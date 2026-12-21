import { createClient } from '@/utils/supabase/server';
import { requireManagerStation } from '@/lib/server/auth';
import { loadProducts } from '@/lib/server/data';
import { todayInLagos } from '@/lib/dates';
import { PageHeader } from '@/components/ui/primitives';
import EODClient from './EODClient';

export const metadata = { title: 'End-of-Day log' };

export default async function ManagerEODPage() {
  const { stationId, stationName } = await requireManagerStation();
  const db = await createClient();
  const today = todayInLagos();
  const [products, { data: recent }] = await Promise.all([
    loadProducts(db),
    db.from('daily_remittance').select('date').eq('station_id', stationId).gte('date', today.slice(0, 8) + '01').order('date', { ascending: false }),
  ]);
  return (
    <div>
      <PageHeader title="End-of-Day log" subtitle={`${stationName}: sales, tank dips, expenses and remittance in one report.`} />
      <EODClient stationId={stationId} products={products} today={today} loggedDates={[...new Set((recent ?? []).map((r) => r.date as string))]} />
    </div>
  );
}
