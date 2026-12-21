import { getOverview } from '@/lib/server/dashboards';
import { StationsOverview } from '@/components/StationsOverview';

export const metadata = { title: 'Stations' };

export default async function Page() {
  const data = await getOverview();
  return <StationsOverview data={data} basePath="/viewer" />;
}
