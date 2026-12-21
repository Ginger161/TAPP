import { AnalyticsView } from '@/components/AnalyticsView';
import { loadAnalytics } from '@/lib/server/analytics-page';

export const metadata = { title: 'Analytics' };

export default async function Page({ searchParams }: { searchParams: Promise<{ station?: string; range?: string; years?: string }> }) {
  return <AnalyticsView data={await loadAnalytics(await searchParams)} />;
}
