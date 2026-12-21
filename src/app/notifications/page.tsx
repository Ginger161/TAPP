import { getPaginatedNotifications } from '@/app/actions/notificationActions';
import { PageHeader } from '@/components/ui/primitives';
import { PushToggle } from '@/components/PushToggle';
import NotificationListClient from './NotificationListClient';

export const metadata = { title: 'Notifications' };

const PAGE_SIZE = 20;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const requested = Number((await searchParams).page);
  const page = Number.isInteger(requested) && requested > 0 ? requested : 1;
  const { data, count } = await getPaginatedNotifications(page, PAGE_SIZE);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" subtitle="Supply updates, low-stock alerts and EOD submissions." />
      <PushToggle />
      <NotificationListClient notifications={data} page={page} totalPages={Math.max(1, Math.ceil(count / PAGE_SIZE))} />
    </div>
  );
}
