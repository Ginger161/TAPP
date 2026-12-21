import Image from 'next/image';
import { redirect } from 'next/navigation';
import { getSession, homeFor } from '@/lib/server/auth';
import LoginForm from './LoginForm';

export const metadata = { title: 'Sign in' };

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect(homeFor(session.role));

  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image src="/logo.png" alt="Tycoon Oil and Gas" width={160} height={160} priority className="mb-4 h-auto w-28" />
          <h1 className="text-2xl font-bold tracking-tight">Sign in to TAPP</h1>
          <p className="mt-1 text-sm text-ink-muted">Tycoon Oil &amp; Gas station operations</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-ink-muted">Forgot your password? Ask your TAPP admin to reset it.</p>
      </div>
    </main>
  );
}
