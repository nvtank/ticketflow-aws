'use client';

import { usePathname } from 'next/navigation';
import { TicketTransition } from '@/components/nav/TicketTransition';
import { PublicFooter } from '@/components/layout/public-footer';
import { PublicHeader } from '@/components/layout/public-header';
import './concert-story.css';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuth = pathname === '/login' || pathname === '/register';
  const isHome = pathname === '/';

  return (
    <>
      <TicketTransition />
      <PublicHeader />
      <main id="main-content" className={isHome ? 'site-home' : isAuth ? undefined : 'site-main'}>
        {children}
      </main>
      {!isHome && !isAuth && <PublicFooter />}
    </>
  );
}
