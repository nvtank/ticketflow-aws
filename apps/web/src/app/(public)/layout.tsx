'use client';

import { usePathname } from 'next/navigation';
import { TicketTransition } from '@/components/nav/TicketTransition';
import { PublicFooter } from '@/components/layout/public-footer';
import { PublicHeader } from '@/components/layout/public-header';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/login' || pathname === '/register') {
    return <main id="main-content">{children}</main>;
  }
  const isHome = pathname === '/';

  return (
    <>
      <TicketTransition />
      <PublicHeader />
      <main id="main-content" className={isHome ? 'site-home' : 'site-main'}>
        {children}
      </main>
      {!isHome && <PublicFooter />}
    </>
  );
}
