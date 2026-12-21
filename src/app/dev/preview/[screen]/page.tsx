import { notFound } from 'next/navigation';
import { AppShell } from '@/components/shell/AppShell';
import { StationsOverview } from '@/components/StationsOverview';
import { StationDetail } from '@/components/StationDetail';
import { AnalyticsView } from '@/components/AnalyticsView';
import { SupplyForm } from '@/components/SupplyForm';
import { Card, PageHeader } from '@/components/ui/primitives';
import { ManagerHome } from '@/app/manager/dashboard/ManagerHome';
import EODClient from '@/app/manager/eod/EODClient';
import SupplyListClient from '@/app/manager/supplies/SupplyListClient';
import UsersClient from '@/app/admin/users/UsersClient';
import * as fx from '../fixtures';

/**
 * DEV ONLY. Renders each screen with made-up data so layouts can be checked
 * on phones, tablets, desktops and foldables without a database.
 * Returns 404 in production builds.
 */
export const metadata = { title: 'Preview', robots: { index: false } };

const SCREENS = ['admin-overview', 'admin-station', 'admin-supply', 'admin-users', 'analytics', 'viewer-overview', 'manager-home', 'manager-home-done', 'manager-eod', 'manager-supplies'] as const;
type Screen = (typeof SCREENS)[number];

export function generateStaticParams() {
  return process.env.NODE_ENV === 'production' ? [] : SCREENS.map((screen) => ({ screen }));
}

export default async function Preview({ params }: { params: Promise<{ screen: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { screen } = await params;
  if (!(SCREENS as readonly string[]).includes(screen)) notFound();
  const s = screen as Screen;

  const role = s.startsWith('manager') ? 'manager' : s.startsWith('viewer') ? 'viewer' : 'admin';
  const shell = {
    role,
    canSupply: role !== 'manager',
    userId: 'preview-user',
    email: `${role}@tycoon.example`,
    title: role === 'manager' ? 'Ikeja Main' : 'Tycoon Oil & Gas',
    subtitle: role === 'manager' ? 'Station manager' : role === 'admin' ? 'Admin' : 'Viewer',
    pendingSupplies: role === 'manager' ? 1 : 0,
  } as const;

  return <AppShell {...shell}>{body(s)}</AppShell>;
}

function body(s: Screen) {
  switch (s) {
    case 'admin-overview': return <StationsOverview data={fx.overview()} basePath="/admin" preview />;
    case 'viewer-overview': return <StationsOverview data={fx.overview(false)} basePath="/viewer" preview />;
    case 'admin-station': return <StationDetail data={fx.stationDetail()} basePath="/admin" canCorrect preview />;
    case 'analytics': return <AnalyticsView data={fx.analytics()} />;
    case 'admin-supply': return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Send supply" subtitle="Stock only goes up when the station manager accepts the delivery." />
        <Card className="p-4 sm:p-6"><SupplyForm stations={fx.overview().stations} products={fx.PRODUCTS} /></Card>
      </div>
    );
    case 'admin-users': return (
      <UsersClient canEdit selfId="u1" stations={fx.overview().stations.map(({ id, name }) => ({ id, name }))} users={[
        { id: 'u1', email: 'owner@tycoon.example', role: 'admin', canSupply: true, isSuperAdmin: true, stationId: null },
        { id: 'u2', email: 'adaeze.o@tycoon.example', role: 'manager', canSupply: false, isSuperAdmin: false, stationId: 'ikeja' },
        { id: 'u3', email: 'tunde.b@tycoon.example', role: 'manager', canSupply: false, isSuperAdmin: false, stationId: 'lekki' },
        { id: 'u4', email: 'chioma.e@tycoon.example', role: 'manager', canSupply: false, isSuperAdmin: false, stationId: 'ajah' },
        { id: 'u5', email: 'new.manager@tycoon.example', role: 'manager', canSupply: false, isSuperAdmin: false, stationId: null },
        { id: 'u6', email: 'accounts@tycoon.example', role: 'viewer', canSupply: true, isSuperAdmin: false, stationId: null },
      ]} />
    );
    case 'manager-home': return <ManagerHome data={fx.managerHome(false)} preview />;
    case 'manager-home-done': return <ManagerHome data={fx.managerHome(true)} preview />;
    case 'manager-eod': return (
      <div>
        <PageHeader title="End-of-Day log" subtitle="Ikeja Main: sales, tank dips, expenses and remittance in one report." />
        <EODClient stationId="preview" products={fx.PRODUCTS} today={fx.TODAY} loggedDates={[]} />
      </div>
    );
    case 'manager-supplies': return (
      <div>
        <PageHeader title="Supplies" subtitle="Deliveries to Ikeja Main. Accept a delivery only once it is fully offloaded." />
        <SupplyListClient pending={fx.PENDING.slice(0, 1)} history={fx.MANAGER_SUPPLY_HISTORY} products={fx.PRODUCTS} preview />
      </div>
    );
  }
}
