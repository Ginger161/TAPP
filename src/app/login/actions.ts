'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/utils/supabase/server';
import { homeFor, isRole } from '@/lib/server/auth';

export type LoginState = { error?: string; email?: string };

const schema = z.object({
  email: z.email().trim().toLowerCase().max(200),
  password: z.string().min(1).max(200),
});

/** Signs in and sends the person to their role's home. Errors stay generic so they don't reveal which emails exist. */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '');
  const parsed = schema.safeParse({ email, password: formData.get('password') });
  if (!parsed.success) return { error: 'Enter your email and password.', email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    const msg = error?.message.toLowerCase() ?? '';
    if (msg.includes('fetch') || msg.includes('network')) return { error: 'Cannot reach TAPP right now. Check your connection and try again.', email };
    if (error?.status === 429) return { error: 'Too many attempts. Wait a minute and try again.', email };
    return { error: 'That email and password do not match an account.', email };
  }

  const { data: profile } = await supabase.from('users').select('role').eq('id', data.user.id).maybeSingle();
  if (!isRole(profile?.role)) {
    await supabase.auth.signOut();
    return { error: 'Your account has no role yet. Ask the TAPP admin to finish setting it up.', email };
  }

  revalidatePath('/', 'layout');
  redirect(homeFor(profile.role));
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/login');
}
