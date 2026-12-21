import 'server-only';
import { z } from 'zod';
import { AuthError } from './auth';

/**
 * Every server action returns an ActionResult instead of throwing, so the browser
 * always gets a readable message and never a raw database error.
 */
export type ActionFailure = { ok: false; error: string; fieldErrors?: Record<string, string> };
export type ActionResult<T = null> = { ok: true; data: T } | ActionFailure;

export function ok(): { ok: true; data: null };
export function ok<T>(data: T): { ok: true; data: T };
export function ok<T>(data?: T) {
  return { ok: true as const, data: data === undefined ? null : data };
}

/** An error whose message is safe to show the user as-is. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserFacingError';
  }
}

const GENERIC = 'Something went wrong on our side. Please try again, or contact the admin if it keeps happening.';

export function fail(error: string, fieldErrors?: Record<string, string>): ActionFailure {
  return fieldErrors ? { ok: false, error, fieldErrors } : { ok: false, error };
}

export function toActionError(err: unknown): ActionFailure {
  if (err instanceof AuthError || err instanceof UserFacingError) return fail(err.message);
  if (err instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) fieldErrors[issue.path.join('.')] ??= issue.message;
    return fail('Some entries need fixing before this can be saved.', fieldErrors);
  }
  // Next.js uses thrown errors for redirect()/notFound(); let those propagate.
  if (err && typeof err === 'object' && 'digest' in err && typeof (err as { digest: unknown }).digest === 'string'
    && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test((err as { digest: string }).digest)) {
    throw err;
  }
  console.error('[action] unexpected error', err);
  return fail(GENERIC);
}

/** Translates a PostgREST/Postgres error into a sentence a station manager can act on. */
export function dbError(error: { code?: string; message?: string } | null | undefined, context: string): UserFacingError {
  console.error(`[db] ${context}`, error);
  const code = (error?.code ?? '').toUpperCase();
  const message = (error?.message ?? '').toLowerCase();
  if (code === '42501' || message.includes('row-level security') || message.includes('permission denied')) {
    return new UserFacingError('You do not have permission to do that. Please ask the admin.');
  }
  if (code === '23505') return new UserFacingError('This record already exists.');
  if (code === '22P02' || code === '23502' || code === '23514') {
    return new UserFacingError('Some numbers were not accepted. Check the amounts and try again.');
  }
  if (code === 'PGRST116') return new UserFacingError('That record could not be found. It may have been changed by someone else.');
  return new UserFacingError(GENERIC);
}

/** Validates input with a zod schema, throwing a ZodError that toActionError turns into field errors. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  return schema.parse(input);
}
