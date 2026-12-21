'use client';

import { useEffect } from 'react';
import { AlertOctagon, RefreshCcw } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/primitives';

/** Shared error boundary body. Shows no internals; the digest lets support match server logs. */
export function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  return (
    <div className="grid min-h-[60vh] place-items-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center sm:p-8">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-alert-red-soft text-alert-red"><AlertOctagon size={28} aria-hidden /></div>
        <h1 className="mb-2 text-xl font-bold">{offline ? 'You are offline' : 'This page did not load'}</h1>
        <p className="mb-6 text-sm text-ink-muted">
          {offline ? 'Check your data or Wi-Fi, then try again.' : 'Try again. If it keeps happening, tell the TAPP admin'}
          {!offline && error.digest ? <> and quote code <code className="font-mono">{error.digest}</code>.</> : !offline ? '.' : null}
        </p>
        <div className="flex flex-col gap-2 xs:flex-row xs:justify-center">
          <Button onClick={reset}><RefreshCcw size={16} aria-hidden /> Try again</Button>
          <ButtonLink href="/dashboard" variant="secondary">Go to home</ButtonLink>
        </div>
      </div>
    </div>
  );
}
