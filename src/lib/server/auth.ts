import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';

/**
 * Data-access authorization. Every server action and loader calls one of these
 * before touching data. The proxy only decides which page to show; it is NOT the
 * security boundary (a server action can be POSTed from any page). Row Level
 * Security in Postgres is the final boundary; these checks are the second layer.
 */

export const ROLES = ['admin', 'manager', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export type Session = {
  userId: string;
  email: string;
  role: Role;
  canSupply: boolean;
  isSuperAdmin: boolean;
};

export class AuthError extends Error {
  constructor(message = 'You do not have permission to do that.') {
    super(message);
    this.name = 'AuthError';
  }
}

/** The signed-in user and their role, or null. Cached for the lifetime of one request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from('users')
    .select('role, can_supply, is_super_admin')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile || !isRole(profile.role)) return null;

  return {
    userId: user.id,
    email: user.email ?? '',
    role: profile.role,
    canSupply: profile.role === 'admin' || (profile.role === 'viewer' && Boolean(profile.can_supply)),
    isSuperAdmin: profile.role === 'admin' && Boolean(profile.is_super_admin),
  };
});

/** For server actions: throws AuthError unless the user has one of the roles. */
export async function requireRole(...roles: Role[]): Promise<Session> {
  const session = await getSession();
  if (!session) throw new AuthError('Your session has ended. Please sign in again.');
  if (!roles.includes(session.role)) throw new AuthError();
  return session;
}

/** Admins, and viewers an admin has granted the supply permission. */
export async function requireSupplyPermission(): Promise<Session> {
  const session = await requireRole('admin', 'viewer');
  if (!session.canSupply) throw new AuthError('You do not have permission to send supplies.');
  return session;
}

export async function requireSuperAdmin(): Promise<Session> {
  const session = await requireRole('admin');
  if (!session.isSuperAdmin) throw new AuthError('Only a super admin can manage user accounts.');
  return session;
}

/** A manager and the one station they run. */
export const requireManagerStation = cache(async (): Promise<Session & { stationId: string; stationName: string }> => {
  const session = await requireRole('manager');
  const supabase = await createClient();
  const { data } = await supabase
    .from('station_assignments')
    .select('station_id, stations(name)')
    .eq('user_id', session.userId)
    .limit(1)
    .maybeSingle();
  if (!data) throw new AuthError('No station is assigned to your account yet. Ask an admin to assign you.');
  const station = data.stations as unknown as { name?: string } | null;
  return { ...session, stationId: data.station_id as string, stationName: station?.name ?? 'Your station' };
});

/** For pages and layouts: redirects instead of throwing. */
export async function requirePageRole(...roles: Role[]): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (!roles.includes(session.role)) redirect(homeFor(session.role));
  return session;
}

export function homeFor(role: Role): string {
  return `/${role}/dashboard`;
}
