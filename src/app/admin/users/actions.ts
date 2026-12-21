'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createAdminClient } from '@/utils/supabase/admin';
import { ROLES, requireSuperAdmin } from '@/lib/server/auth';
import { dbError, ok, parseInput, toActionError, UserFacingError, type ActionResult } from '@/lib/server/action';
import { audit } from '@/lib/server/audit';
import { MIN_PASSWORD_LENGTH } from '@/lib/users';

const id = z.string().min(1).max(64);
const role = z.enum(ROLES);


const createSchema = z
  .object({
    email: z.email('Enter a valid email address.').trim().toLowerCase().max(200),
    password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`).max(200),
    role,
    stationId: z.string().max(64).optional().default(''),
    canSupply: z.boolean().optional().default(false),
  })
  .refine((d) => d.role !== 'manager' || d.stationId, { path: ['stationId'], message: 'Pick the station this manager runs.' });

export async function createUser(input: z.input<typeof createSchema>): Promise<ActionResult> {
  try {
    const session = await requireSuperAdmin();
    const data = parseInput(createSchema, input);
    const admin = createAdminClient();

    const { data: created, error: authError } = await admin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });
    if (authError || !created.user) {
      if (authError?.message?.toLowerCase().includes('already')) throw new UserFacingError('An account with that email already exists.');
      throw dbError(authError, 'createUser:auth');
    }
    const userId = created.user.id;

    const { error: profileError } = await admin.from('users').insert({
      id: userId,
      role: data.role,
      can_supply: data.role === 'viewer' ? data.canSupply : false,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(userId);
      throw dbError(profileError, 'createUser:profile');
    }

    if (data.role === 'manager') {
      const { error } = await admin.from('station_assignments').insert({ user_id: userId, station_id: data.stationId });
      if (error) {
        await admin.from('users').delete().eq('id', userId);
        await admin.auth.admin.deleteUser(userId);
        throw dbError(error, 'createUser:assignment');
      }
    }

    await audit(admin, {
      userId: session.userId, table: 'users', recordId: userId,
      action: `Created ${data.role} account ${data.email}`, details: { role: data.role, stationId: data.stationId || null, canSupply: data.canSupply },
    });
    revalidatePath('/admin/users');
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

const reassignSchema = z.object({
  managerId: id,
  stationId: z.string().max(64).nullable(),
  adminPassword: z.string().min(1, 'Enter your password to confirm.'),
});

/** Moves a manager to another station (or unassigns them). Needs the admin's password as confirmation. */
export async function reassignManager(input: z.input<typeof reassignSchema>): Promise<ActionResult> {
  try {
    const session = await requireSuperAdmin();
    const data = parseInput(reassignSchema, input);

    // Confirm the password without touching the admin's own session cookies.
    const { createClient: createPlainClient } = await import('@supabase/supabase-js');
    const verifier = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: pwError } = await verifier.auth.signInWithPassword({ email: session.email, password: data.adminPassword });
    if (pwError) throw new UserFacingError('That password is not correct. Nothing was changed.');

    const admin = createAdminClient();
    const { data: target } = await admin.from('users').select('id, role').eq('id', data.managerId).maybeSingle();
    if (!target || target.role !== 'manager') throw new UserFacingError('Only manager accounts can be assigned to a station.');

    let stationName = 'no station';
    if (data.stationId) {
      const { data: station } = await admin.from('stations').select('name').eq('id', data.stationId).maybeSingle();
      if (!station) throw new UserFacingError('That station no longer exists.');
      stationName = station.name;
    }

    const { error: delError } = await admin.from('station_assignments').delete().eq('user_id', data.managerId);
    if (delError) throw dbError(delError, 'reassign:delete');
    if (data.stationId) {
      const { error } = await admin.from('station_assignments').insert({ station_id: data.stationId, user_id: data.managerId });
      if (error) throw dbError(error, 'reassign:insert');
    }

    const { data: authUser } = await admin.auth.admin.getUserById(data.managerId);
    await audit(admin, {
      userId: session.userId, table: 'station_assignments', recordId: data.managerId,
      action: `Assigned manager ${authUser?.user?.email ?? data.managerId} to ${stationName}`,
      details: { stationId: data.stationId, managerId: data.managerId },
    });
    revalidatePath('/admin/users');
    revalidatePath('/admin/dashboard');
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

const roleSchema = z.object({ userId: id, role });

export async function updateUserRole(input: z.input<typeof roleSchema>): Promise<ActionResult> {
  try {
    const session = await requireSuperAdmin();
    const data = parseInput(roleSchema, input);
    if (data.userId === session.userId) throw new UserFacingError('You cannot change your own role. Ask another super admin.');

    const admin = createAdminClient();
    const { data: before } = await admin.from('users').select('role').eq('id', data.userId).maybeSingle();
    if (!before) throw new UserFacingError('That account could not be found.');
    if (before.role === data.role) return ok();

    const { error } = await admin
      .from('users')
      .update({ role: data.role, ...(data.role !== 'viewer' ? { can_supply: false } : {}) })
      .eq('id', data.userId);
    if (error) throw dbError(error, 'updateUserRole');
    if (data.role !== 'manager') await admin.from('station_assignments').delete().eq('user_id', data.userId);

    await audit(admin, {
      userId: session.userId, table: 'users', recordId: data.userId,
      action: `Changed role from ${before.role} to ${data.role}`, details: { from: before.role, to: data.role },
    });
    revalidatePath('/admin/users');
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}

const supplySchema = z.object({ userId: id, canSupply: z.boolean() });

export async function toggleViewerSupplyPermission(input: z.input<typeof supplySchema>): Promise<ActionResult> {
  try {
    const session = await requireSuperAdmin();
    const data = parseInput(supplySchema, input);
    const admin = createAdminClient();
    const { data: target } = await admin.from('users').select('role').eq('id', data.userId).maybeSingle();
    if (target?.role !== 'viewer') throw new UserFacingError('Only viewer accounts can be given the supply permission.');

    const { error } = await admin.from('users').update({ can_supply: data.canSupply }).eq('id', data.userId);
    if (error) throw dbError(error, 'toggleViewerSupplyPermission');
    await audit(admin, {
      userId: session.userId, table: 'users', recordId: data.userId,
      action: `${data.canSupply ? 'Granted' : 'Removed'} the supply permission`, details: { canSupply: data.canSupply },
    });
    revalidatePath('/admin/users');
    return ok();
  } catch (err) {
    return toActionError(err);
  }
}
