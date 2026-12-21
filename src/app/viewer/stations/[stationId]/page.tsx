import { getStationDetail } from '@/lib/server/dashboards';
import { StationDetail } from '@/components/StationDetail';
import { isTimeframe } from '@/lib/timeframe';

export const metadata = { title: 'Station' };

export default async function Page({ params, searchParams }: { params: Promise<{ stationId: string }>; searchParams: Promise<{ tf?: string }> }) {
  const [{ stationId }, { tf }] = await Promise.all([params, searchParams]);
  const data = await getStationDetail(stationId, isTimeframe(tf) ? tf : '30D');
  return <StationDetail data={data} basePath="/viewer" canCorrect={false} />;
}
