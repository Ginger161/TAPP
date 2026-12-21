import { AppShell } from '@/components/shell/AppShell';
import { requirePageRole } from '@/lib/server/auth';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePageRole('admin');
  return (
    <AppShell role="admin" canSupply userId={session.userId} email={session.email} title="Tycoon Oil and Gas" subtitle="Admin">
      {children}
    </AppShell>
  );
}
