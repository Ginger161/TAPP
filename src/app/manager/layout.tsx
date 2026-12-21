import { createClient } from '@/utils/supabase/server';
import { AppShell } from '@/components/shell/AppShell';
import { requirePageRole } from '@/lib/server/auth';
import { EmptyState } from '@/components/ui/primitives';
import { MapPinOff } from 'lucide-react';

export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePageRole('manager');
  const db = await createClient();
  const { data: assignment } = await db
    .from('station_assignments')
    .select('station_id, stations(name)')
    .eq('user_id', session.userId)
    .limit(1)
    .maybeSingle();

  const stationName = (assignment?.stations as unknown as { name?: string } | null)?.name;
  let pending = 0;
  if (assignment) {
    const { count } = await db.from('supply_transactions').select('id', { count: 'exact', head: true })
      .eq('station_id', assignment.station_id).eq('status', 'pending');
    pending = count ?? 0;
  }

  return (
    <AppShell role="manager" canSupply={false} userId={session.userId} email={session.email}
      title={stationName ?? 'No station assigned'} subtitle="Station manager" pendingSupplies={pending}>
      {assignment ? children : (
        <EmptyState icon={MapPinOff} title="No station assigned yet">
          Your account is set up, but an admin still needs to assign you to a station. Ask them to do it from Users.
        </EmptyState>
      )}
    </AppShell>
  );
}
