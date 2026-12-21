'use client';

import { useActionState, useState } from 'react';
import { AlertCircle, Eye, EyeOff, LogIn } from 'lucide-react';
import { login, type LoginState } from './actions';
import { Button, Field, inputClass } from '@/components/ui/primitives';

export default function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="space-y-4">
      <Field id="email" label="Email">
        <input id="email" name="email" type="email" required autoComplete="username" inputMode="email" defaultValue={state.email} className={inputClass} />
      </Field>
      <Field id="password" label="Password">
        <div className="relative">
          <input id="password" name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" className={`${inputClass} pr-12`} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
            className="absolute inset-y-0 right-0 grid w-12 place-items-center text-ink-muted hover:text-ink">
            {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
          </button>
        </div>
      </Field>
      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-alert-red-soft p-3 text-sm text-alert-red">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden /> {state.error}
        </p>
      )}
      <Button type="submit" size="lg" full disabled={pending}>
        <LogIn size={18} aria-hidden /> {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
