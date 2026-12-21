import { AppNav, DesktopBar } from './Nav';
import type { Role } from '@/lib/types';

/**
 * The frame around every signed-in page.
 *   < 768px  phone:   top bar + bottom tab bar
 *   768px+   tablet:  icon rail on the left
 *   1024px+  desktop: full sidebar with labels
 *   spanning a foldable hinge: top + bottom bars, content split across the two screens
 */
export function AppShell({ role, canSupply, userId, email, title, subtitle, pendingSupplies, children }: {
  role: Role; canSupply: boolean; userId: string; email: string; title: string; subtitle?: string; pendingSupplies?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh md:pl-20 lg:pl-64 spanned:pl-0">
      <AppNav role={role} canSupply={canSupply} userId={userId} email={email} title={title} subtitle={subtitle} pendingSupplies={pendingSupplies} />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl px-4 pb-[calc(var(--app-bottom-nav)+env(safe-area-inset-bottom)+1.5rem)] pt-5 outline-none xs:px-5 sm:px-6 md:pb-10 lg:px-8 lg:pt-8 spanned:max-w-none spanned:px-6 spanned:pb-[calc(var(--app-bottom-nav)+2rem)]"
      >
        <div>
          <DesktopBar userId={userId} title={title} subtitle={subtitle} showBell={role === 'admin'} />
          {children}
        </div>
      </main>
    </div>
  );
}
