import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/primitives';

export default function NotFound() {
  return (
    <main className="grid min-h-[70vh] place-items-center p-4 text-center">
      <div>
        <Compass size={40} className="mx-auto mb-4 text-ink-muted" aria-hidden />
        <h1 className="mb-2 text-xl font-bold">Page not found</h1>
        <p className="mb-6 text-sm text-ink-muted">The link may be old, or the station may have been removed.</p>
        <ButtonLink href="/dashboard">Go to home</ButtonLink>
      </div>
    </main>
  );
}
