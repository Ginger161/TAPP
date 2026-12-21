import { redirect } from 'next/navigation';
import { AppShell } from '@/components/shell/AppShell';
import { getSession } from '@/lib/server/auth';

export default async function NotificationsLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/login');
  const subtitle = { admin: 'Admin', manager: 'Station manager', viewer: 'Viewer (read only)' }[session.role];
  return (
    <AppShell role={session.role} canSupply={session.canSupply} userId={session.userId} email={session.email} title="Notifications" subtitle={subtitle}>
      {children}
    </AppShell>
  );
}
