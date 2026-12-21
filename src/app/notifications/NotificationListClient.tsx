'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useTransition } from 'react';
import { AlertTriangle, BellOff, CheckCheck, Info, Truck } from 'lucide-react';
import { markAllAsRead, markNotificationsAsRead, type NotificationItem } from '@/app/actions/notificationActions';
import { Button, EmptyState, buttonClass, cx } from '@/components/ui/primitives';
import { formatDateTime, formatRelative } from '@/lib/dates';

const ICONS = { supply: Truck, critical: AlertTriangle, urgent: AlertTriangle, info: Info } as const;

export default function NotificationListClient({ notifications, page, totalPages }: { notifications: NotificationItem[]; page: number; totalPages: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);

  // Opening the page counts as reading what is on it.
  useEffect(() => {
    if (!unreadIds.length) return;
    const t = setTimeout(() => {
      markNotificationsAsRead(unreadIds).then(() => window.dispatchEvent(new Event('tapp:notifications-read')));
    }, 1500);
    return () => clearTimeout(t);
  }, [unreadIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!notifications.length) {
    return <EmptyState icon={BellOff} title="No notifications yet">You will see supply updates and stock alerts here.</EmptyState>;
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => startTransition(async () => {
          await markAllAsRead();
          window.dispatchEvent(new Event('tapp:notifications-read'));
          router.refresh();
        })}>
          <CheckCheck size={16} aria-hidden /> Mark all as read
        </Button>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {notifications.map((n) => {
          const Icon = ICONS[n.type as keyof typeof ICONS] ?? Info;
          const urgent = n.type === 'critical' || n.type === 'urgent';
          return (
            <li key={n.id} className={cx('flex gap-3 p-4', !n.is_read && 'bg-tycoon-red-soft/40')}>
              <span className={cx('mt-0.5 grid size-9 shrink-0 place-items-center rounded-full', urgent ? 'bg-alert-red-soft text-alert-red' : 'bg-canvas text-ink-soft')}>
                <Icon size={18} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cx('text-sm', n.is_read ? 'font-medium text-ink-soft' : 'font-bold text-ink')}>
                  {!n.is_read && <span className="sr-only">Unread: </span>}{n.title}
                </p>
                <p className="mt-0.5 text-sm text-ink-soft">{n.message}</p>
                <time dateTime={n.created_at} title={formatDateTime(n.created_at)} className="mt-1 block text-xs text-ink-muted">{formatRelative(n.created_at)}</time>
              </div>
            </li>
          );
        })}
      </ul>
      {totalPages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
          <Link aria-disabled={page <= 1} href={`?page=${page - 1}`} className={cx(buttonClass('secondary', 'sm'), page <= 1 && 'pointer-events-none opacity-40')}>Newer</Link>
          <span className="text-sm text-ink-muted">Page {page} of {totalPages}</span>
          <Link aria-disabled={page >= totalPages} href={`?page=${page + 1}`} className={cx(buttonClass('secondary', 'sm'), page >= totalPages && 'pointer-events-none opacity-40')}>Older</Link>
        </nav>
      )}
    </div>
  );
}
