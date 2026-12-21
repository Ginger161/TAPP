import { createClient } from '@/utils/supabase/server';
import { requireManagerStation } from '@/lib/server/auth';
import { loadPendingSupplies, loadProducts } from '@/lib/server/data';
import { PageHeader } from '@/components/ui/primitives';
import SupplyListClient, { type ReceivedSupply } from './SupplyListClient';

export const metadata = { title: 'Supplies' };

export default async function ManagerSuppliesPage() {
  const { stationId, stationName } = await requireManagerStation();
  const db = await createClient();
  const [pending, products, { data: received }] = await Promise.all([
    loadPendingSupplies(db, stationId),
    loadProducts(db),
    db.from('supply_transactions')
      .select('id, quantity, supplier, date, status, accepted_at, products(name)')
      .eq('station_id', stationId)
      .in('status', ['accepted', 'rejected'])
      .order('created_at', { ascending: false })
      .limit(30),
  ]);
  const history: ReceivedSupply[] = ((received ?? []) as unknown as {
    id: string; quantity: number; supplier: string | null; date: string; status: 'accepted' | 'rejected'; accepted_at: string | null; products: { name: string } | null;
  }[]).map((r) => ({ id: r.id, litres: Number(r.quantity), supplier: r.supplier ?? '', date: r.date, status: r.status, productName: r.products?.name ?? 'Fuel' }));

  return (
    <div>
      <PageHeader title="Supplies" subtitle={`Deliveries to ${stationName}. Accept a delivery only once it is fully offloaded.`} />
      <SupplyListClient pending={pending} history={history} products={products} />
    </div>
  );
}
