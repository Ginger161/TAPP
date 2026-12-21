import { AppShell } from '@/components/shell/AppShell';
import { requirePageRole } from '@/lib/server/auth';

export default async function ViewerLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePageRole('viewer');
  return (
    <AppShell role="viewer" canSupply={session.canSupply} userId={session.userId} email={session.email} title="Tycoon Oil and Gas" subtitle="Viewer (read only)">
      {children}
    </AppShell>
  );
}
