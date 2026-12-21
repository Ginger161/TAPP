import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { requireRole } from '@/lib/server/auth';
import { isRole, type Role } from '@/lib/server/auth';
import { PageHeader } from '@/components/ui/primitives';
import UsersClient, { type UserRow } from './UsersClient';

export const metadata = { title: 'Users' };

export default async function AdminUsersPage() {
  const session = await requireRole('admin');
  const db = await createClient();
  const [{ data: stations }, { data: profiles }, { data: assignments }] = await Promise.all([
    db.from('stations').select('id, name').order('name'),
    db.from('users').select('id, role, can_supply, is_super_admin'),
    db.from('station_assignments').select('user_id, station_id'),
  ]);

  const emails = new Map<string, string>();
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { data } = await createAdminClient().auth.admin.listUsers({ perPage: 1000 });
    for (const u of data?.users ?? []) emails.set(u.id, u.email ?? u.id);
  }
  const stationOf = new Map((assignments ?? []).map((a) => [a.user_id as string, a.station_id as string]));

  const users: UserRow[] = (profiles ?? [])
    .filter((p) => isRole(p.role))
    .map((p) => ({
      id: p.id as string,
      email: emails.get(p.id as string) ?? (p.id as string),
      role: p.role as Role,
      canSupply: !!p.can_supply,
      isSuperAdmin: !!p.is_super_admin,
      stationId: stationOf.get(p.id as string) ?? null,
    }))
    .sort((a, b) => a.role.localeCompare(b.role) || a.email.localeCompare(b.email));

  return (
    <div>
      <PageHeader title="Users" subtitle={session.isSuperAdmin ? 'Create accounts, set roles and move managers between stations.' : 'Accounts and station managers. Only the super admin can make changes.'} />
      <UsersClient users={users} stations={stations ?? []} canEdit={session.isSuperAdmin} selfId={session.userId} />
    </div>
  );
}
