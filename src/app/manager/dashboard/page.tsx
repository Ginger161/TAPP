import { getManagerDashboard } from '@/lib/server/dashboards';
import { ManagerHome } from './ManagerHome';

export const metadata = { title: 'Station dashboard' };

export default async function ManagerDashboardPage() {
  const data = await getManagerDashboard();
  return <ManagerHome data={data} />;
}
