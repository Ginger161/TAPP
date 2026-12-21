import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import { homeFor, requirePageRole } from '@/lib/server/auth';
import { loadProducts } from '@/lib/server/data';
import { Card, PageHeader } from '@/components/ui/primitives';
import { SupplyForm } from '@/components/SupplyForm';

export const metadata = { title: 'Send supply' };

export default async function Page({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  const session = await requirePageRole('viewer');
  if (!session.canSupply) redirect(homeFor(session.role));
  const db = await createClient();
  const [{ data: stations }, products, { station }] = await Promise.all([
    db.from('stations').select('id, name').order('name'),
    loadProducts(db),
    searchParams,
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Send supply" subtitle="Stock only goes up when the station manager accepts the delivery." />
      <Card className="p-4 sm:p-6">
        <SupplyForm stations={stations ?? []} products={products} defaultStationId={station} />
      </Card>
    </div>
  );
}
