'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Ticket, UserRound, ArrowUpRight } from 'lucide-react';
import { useAuthState } from '@/stores/auth';
import { cn } from '@/lib/utils';

export function AccountNavigation() {
  const pathname = usePathname();
  const role = useAuthState((state) => state.user?.role);

  const links = [
    { href: '/profile', label: 'Hồ sơ & đơn hàng', icon: UserRound },
    ...(role === 'CUSTOMER'
      ? [
          { href: '/my-tickets', label: 'Vé của tôi', icon: Ticket },
          { href: '/my-tickets/transfers', label: 'Chuyển vé', icon: Ticket },
          { href: '/refunds', label: 'Hoàn tiền', icon: Ticket },
        ]
      : []),
    { href: '/notifications', label: 'Thông báo', icon: Bell },
  ];

  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-dashed border-ink/25 pb-5">
      <nav aria-label="Tài khoản của bạn" className="flex flex-wrap gap-2">
        {links.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + '/');
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-[11px] font-semibold tracking-[0.06em] uppercase no-underline transition-colors',
                active
                  ? 'border-ink bg-highlight text-ink'
                  : 'border-ink/15 bg-paper-2 text-ink-soft hover:border-ink hover:text-ink',
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </Link>
          );
        })}
      </nav>
      <Link href="/events" className="text-link">
        Khám phá concert
        <ArrowUpRight className="size-4" />
      </Link>
    </div>
  );
}
