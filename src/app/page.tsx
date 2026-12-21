import { redirect } from 'next/navigation';
import { getSession, homeFor } from '@/lib/server/auth';

export default async function Home() {
  const session = await getSession();
  redirect(session ? homeFor(session.role) : '/login');
}
