'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Bell, BarChart3, ClipboardList, FileText, Home, LayoutDashboard, LogOut, Truck, Users, Send, type LucideIcon,
} from 'lucide-react';
import { logout } from '@/app/login/actions';
import { createClient } from '@/utils/supabase/client';
import { getRecentNotifications } from '@/app/actions/notificationActions';
import { cx } from '@/components/ui/primitives';
import type { Role } from '@/lib/types';

type NavItem = { href: string; label: string; short?: string; icon: LucideIcon; badge?: 'supplies' | 'alerts'; match?: string };

function navFor(role: Role, canSupply: boolean): NavItem[] {
  if (role === 'manager') {
    return [
      { href: '/manager/dashboard', label: 'Home', icon: Home },
      { href: '/manager/eod', label: 'End of Day', short: 'EOD', icon: FileText },
      { href: '/manager/supplies', label: 'Supplies', icon: Truck, badge: 'supplies' },
      { href: '/notifications', label: 'Alerts', icon: Bell, badge: 'alerts' },
    ];
  }
  if (role === 'admin') {
    return [
      { href: '/admin/dashboard', label: 'Stations', icon: LayoutDashboard, match: '/admin/stations' },
      { href: '/admin/supplies/new', label: 'Send supply', short: 'Supply', icon: Send },
      { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
      { href: '/admin/global-analytics', label: 'Activity log', short: 'Activity', icon: ClipboardList },
      { href: '/admin/users', label: 'Users', icon: Users },
    ];
  }
  return [
    { href: '/viewer/dashboard', label: 'Stations', icon: LayoutDashboard, match: '/viewer/stations' },
    ...(canSupply ? [{ href: '/viewer/supplies/new', label: 'Send supply', short: 'Supply', icon: Send }] : []),
    { href: '/viewer/analytics', label: 'Analytics', icon: BarChart3 },
    { href: '/notifications', label: 'Alerts', icon: Bell, badge: 'alerts' as const },
  ];
}

function isActive(pathname: string, item: NavItem) {
  return pathname === item.href || pathname.startsWith(item.href + '/') || (item.match ? pathname.startsWith(item.match) : false);
}

/** Live unread-notification count (Supabase Realtime), refreshed on any change to the user's notifications. */
function useUnreadCount(userId: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (userId.startsWith('preview-')) return; // dev preview: no backend
    let alive = true;
    const refresh = () => getRecentNotifications().then((r) => alive && setCount(r.unreadCount)).catch(() => {});
    refresh();
    const supabase = createClient();
    const channel = supabase
      .channel(`unread-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, refresh)
      .subscribe();
    window.addEventListener('tapp:notifications-read', refresh);
    return () => {
      alive = false;
      window.removeEventListener('tapp:notifications-read', refresh);
      supabase.removeChannel(channel);
    };
  }, [userId]);
  return count;
}

function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span className={cx('figure grid h-[18px] min-w-[18px] place-items-center rounded-full bg-tycoon-red px-1 text-[11px] font-bold leading-none text-white ring-2 ring-surface', className)}>
      {count > 99 ? '99+' : count}
      <span className="sr-only"> new</span>
    </span>
  );
}

export type NavProps = {
  role: Role;
  canSupply: boolean;
  userId: string;
  email: string;
  title: string;
  subtitle?: string;
  pendingSupplies?: number;
};

export function AppNav({ role, canSupply, userId, email, title, subtitle, pendingSupplies = 0 }: NavProps) {
  const pathname = usePathname() ?? '';
  const items = navFor(role, canSupply);
  const unread = useUnreadCount(userId);
  const badgeCount = (b?: NavItem['badge']) => (b === 'supplies' ? pendingSupplies : b === 'alerts' ? unread : 0);
  const showHeaderBell = !items.some((i) => i.badge === 'alerts');
  const home = items[0].href;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lg">
        Skip to content
      </a>

      {/* Sidebar: icon rail on tablets, full sidebar on desktop. Hidden on phones and when spanning a hinge. */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-20 flex-col border-r border-line bg-surface md:flex lg:w-64 spanned:hidden">
        <Link href={home} className="flex h-20 items-center justify-center border-b border-line px-3 lg:justify-start lg:px-5">
          <Image src="/logo-mark.png" alt="" width={40} height={40} className="size-10 shrink-0" priority />
          <span className="ml-3 hidden leading-tight lg:block">
            <span className="block text-lg font-extrabold tracking-tight text-ink">TAPP</span>
            <span className="block text-xs text-ink-muted">Tycoon Oil &amp; Gas</span>
          </span>
          <span className="sr-only lg:hidden">TAPP home</span>
        </Link>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-4 lg:px-3">
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold transition-colors lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-sm',
                      active ? 'bg-tycoon-red-soft text-tycoon-red' : 'text-ink-soft hover:bg-canvas hover:text-ink',
                    )}
                  >
                    <span className="relative">
                      <Icon size={20} aria-hidden />
                      <Badge count={badgeCount(item.badge)} className="absolute -right-2.5 -top-2 lg:hidden" />
                    </span>
                    <span className="text-center lg:text-left">{item.short ? <><span className="lg:hidden">{item.short}</span><span className="hidden lg:inline">{item.label}</span></> : item.label}</span>
                    <Badge count={badgeCount(item.badge)} className="ml-auto hidden lg:grid" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-line p-2 lg:p-3">
          <p className="hidden truncate px-3 pb-2 text-xs text-ink-muted lg:block" title={email}>{email}</p>
          <form action={logout}>
            <button type="submit" className="flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold text-ink-soft hover:bg-canvas hover:text-tycoon-red lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-sm">
              <LogOut size={20} aria-hidden />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Top bar: phones, tablets and spanned foldables. On desktop the page header takes its place. */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden spanned:block">
        <div className="flex h-14 items-center gap-3 px-4">
          <Link href={home} className="shrink-0 md:hidden spanned:block" aria-label="Home">
            <Image src="/logo-mark.png" alt="" width={32} height={32} className="size-8" priority />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold leading-tight text-ink">{title}</p>
            {subtitle && <p className="truncate text-xs text-ink-muted">{subtitle}</p>}
          </div>
          {showHeaderBell && (
            <Link href="/notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} className="relative grid size-11 place-items-center rounded-full text-ink-soft hover:bg-canvas">
              <Bell size={20} aria-hidden />
              <Badge count={unread} className="absolute right-1 top-1" />
            </Link>
          )}
          <form action={logout} className="md:hidden spanned:block">
            <button type="submit" aria-label="Sign out" className="grid size-11 place-items-center rounded-full text-ink-soft hover:bg-canvas hover:text-tycoon-red">
              <LogOut size={20} aria-hidden />
            </button>
          </form>
        </div>
      </header>

      {/* Bottom tab bar: phones and spanned foldables. */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden spanned:block">
        {/* Spanned: tabs sit on the right-hand screen so none lands on the hinge. */}
        <ul className="mx-auto flex h-[var(--app-bottom-nav)] max-w-xl items-stretch spanned:mr-0 spanned:ml-[env(viewport-segment-left_1_0,50%)] spanned:max-w-none">
          {items.map((item) => {
            const active = isActive(pathname, item);
            const Icon = item.icon;
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cx('flex h-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold', active ? 'text-tycoon-red' : 'text-ink-muted')}
                >
                  <span className="relative">
                    <Icon size={22} aria-hidden strokeWidth={active ? 2.4 : 2} />
                    <Badge count={badgeCount(item.badge)} className="absolute -right-3 -top-2" />
                  </span>
                  <span className="max-w-full truncate">{item.short ?? item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

/** Desktop-only bar above page content (bell + current station). */
export function DesktopBar({ userId, title, subtitle, showBell }: { userId: string; title: string; subtitle?: string; showBell: boolean }) {
  const unread = useUnreadCount(userId);
  return (
    <div className="mb-6 hidden items-center justify-between gap-4 lg:flex spanned:hidden">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{subtitle}</p>
        <p className="truncate text-sm font-semibold text-ink">{title}</p>
      </div>
      {showBell && (
        <Link href="/notifications" className="relative inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink-soft hover:bg-canvas">
          <Bell size={18} aria-hidden /> Notifications
          <Badge count={unread} />
        </Link>
      )}
    </div>
  );
}
