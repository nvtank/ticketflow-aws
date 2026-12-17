'use client';

import { Wordmark } from '@/components/layout/brand';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { ArrowUpRight, UserRound, Search, Ticket, Bell } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap } from '@/lib/gsap';
import { ease, prefersReducedMotion } from '@/lib/motion';
import { scrollToTarget, useStageStore } from '@/lib/lenis';
import { usePublicNavigation } from './usePublicNavigation';
import { apiGet } from '@/lib/api-client';
import styles from './navigation.module.css';
import { MenuOverlay } from './MenuOverlay';
import { StageLink } from './TicketTransition';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const ticketCountSchema = z.object({
  pagination: z.object({ total: z.number().int().nonnegative() }),
});

/**
 * Shoots a tiny animated ticket stub from any trigger DOM element into the navbar's
 * "Vé của tôi" stub button and bumps the badge count.
 */
export function flyMiniTicketToNav(sourceEl: HTMLElement | null) {
  useStageStore.getState().bumpTicketCount(1);
  if (typeof document === 'undefined' || prefersReducedMotion() || !sourceEl) return;
  const targetEl = document.getElementById('ds-nav-my-tickets');
  if (!targetEl) return;

  const from = sourceEl.getBoundingClientRect();
  const to = targetEl.getBoundingClientRect();
  const flyer = document.createElement('div');
  flyer.textContent = 'VÉ +1';
  flyer.setAttribute('aria-hidden', 'true');
  Object.assign(flyer.style, {
    position: 'fixed',
    left: `${from.left + from.width / 2}px`,
    top: `${from.top + from.height / 2}px`,
    zIndex: '120',
    padding: '4px 10px',
    borderRadius: '6px',
    background: 'var(--accent)',
    color: '#FFFFFF',
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    fontWeight: '700',
    letterSpacing: '0.12em',
    pointerEvents: 'none',
    transform: 'translate(-50%, -50%)',
    boxShadow: '0 8px 20px rgba(18,17,16,0.22)',
  });
  document.body.appendChild(flyer);

  const tl = gsap.timeline({
    onComplete: () => {
      flyer.remove();
      gsap.fromTo(
        targetEl,
        { scale: 1 },
        { scale: 1.12, duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out' },
      );
    },
  });
  tl.to(flyer, {
    x: to.left + to.width / 2 - (from.left + from.width / 2),
    y: to.top + to.height / 2 - (from.top + from.height / 2),
    rotation: 18,
    scale: 0.65,
    duration: 0.72,
    ease: ease.stage,
  });
}

type NavbarProps = {
  workspace?: { title: string; onOpen: () => void };
};

export function Navbar({ workspace }: NavbarProps) {
  const pathname = usePathname();
  const { user, account, tickets, links } = usePublicNavigation();
  const ticketCount = useStageStore((s) => s.ticketCount);
  const navTheme = useStageStore((s) => s.navTheme);
  const [compact, setCompact] = useState(false);
  const [panel, setPanel] = useState<'menu' | 'search' | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const foldRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const light =
    pathname === '/login' || pathname === '/register' || (pathname === '/' && navTheme === 'dark');
  const destination =
    !user && pathname === '/login' ? { href: '/register', label: 'Đăng ký' } : account;

  const myTicketsQuery = useQuery({
    queryKey: ['tickets', 'nav-count', user?.id],
    queryFn: () => apiGet('/tickets/me?page=1&pageSize=1', ticketCountSchema),
    enabled: !!tickets,
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    useStageStore.getState().setTicketCount(myTicketsQuery.data?.pagination.total ?? 0);
  }, [myTicketsQuery.data?.pagination.total]);

  useEffect(() => {
    if (!panel) return;
    const store = useStageStore.getState();
    store.setMenuOpen(true);
    return () => store.setMenuOpen(false);
  }, [panel]);

  // Accumulate small trackpad deltas and leave room for a deliberate reversal.
  useEffect(() => {
    let anchor = Math.max(0, window.scrollY);
    let folded = false;
    function onScroll() {
      const y = Math.max(0, window.scrollY);
      if (useStageStore.getState().menuOpen || foldRef.current?.querySelector(':focus-visible')) {
        anchor = y;
        return;
      }
      if (folded) {
        anchor = Math.max(anchor, y);
        if (y > 90 && anchor - y < 30) return;
      } else {
        anchor = Math.min(anchor, y);
        if (y < 154 || y - anchor < 66) return;
      }
      folded = !folded;
      anchor = y;
      setCompact(folded);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useGSAP(
    () => {
      if (!prefersReducedMotion()) {
        gsap.from(headerRef.current, {
          y: -22,
          opacity: 0,
          duration: 0.7,
          ease: 'expo.out',
          clearProps: 'transform,opacity',
        });
      }
    },
    { scope: headerRef },
  );

  useGSAP(
    () => {
      const fold = foldRef.current;
      if (!fold) return;
      const motion = !prefersReducedMotion() && fold.offsetParent !== null;
      gsap.to(fold, {
        width: compact ? 0 : 'auto',
        opacity: compact ? 0 : 1,
        duration: motion ? 0.49 : 0,
        ease: 'power3.inOut',
        overwrite: true,
        clearProps: compact ? '' : 'width,opacity',
      });
    },
    { scope: headerRef, dependencies: [compact] },
  );

  const highlight = (item: HTMLElement | null) => {
    const marker = highlightRef.current;
    if (!marker) return;
    const duration = prefersReducedMotion() ? 0 : 0.34;
    gsap.to(marker, {
      ...(item ? { x: item.offsetLeft, width: item.offsetWidth } : {}),
      opacity: item ? 1 : 0,
      duration,
      ease: 'power3.out',
      overwrite: true,
    });
  };

  return (
    <header
      ref={headerRef}
      className={cn(styles.bar, workspace && 'workspace-header', workspace && styles.workspace)}
      data-light={light}
      data-compact={compact}
      data-navbar=""
    >
      <StageLink
        href="/"
        id="ds-nav-logo"
        aria-label="TickFlow — Trang chủ"
        className={styles.logo}
      >
        <Wordmark />
      </StageLink>
      <div ref={foldRef} className={styles.fold} inert={compact}>
        <nav
          aria-label="Điều hướng chính"
          className={styles.links}
          onPointerLeave={() => highlight(null)}
          onBlur={() => highlight(null)}
        >
          <span aria-hidden ref={highlightRef} className={styles.marker} />
          {links.map((link) => {
            const active = pathname === link.href || pathname.startsWith(link.href + '/');
            return (
              <StageLink
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                onPointerEnter={(e) => highlight(e.currentTarget)}
                onFocus={(e) => highlight(e.currentTarget)}
                onClick={(e) => {
                  if (
                    pathname !== '/' ||
                    !link.homeHash ||
                    e.metaKey ||
                    e.ctrlKey ||
                    e.shiftKey ||
                    e.altKey
                  )
                    return;
                  if (document.querySelector(link.homeHash)) {
                    e.preventDefault();
                    scrollToTarget(link.homeHash);
                  }
                }}
              >
                {link.label}
              </StageLink>
            );
          })}
        </nav>
      </div>
      <div className={styles.actions}>
        <SearchDialog
          open={panel === 'search'}
          onOpenChange={(open) => setPanel(open ? 'search' : null)}
        />
        {user && (
          <StageLink
            className={cn(styles.icon, styles.bell)}
            data-cursor="magnet"
            aria-label="Thông báo"
            href="/notifications"
            title="Thông báo"
          >
            <Bell size={17} />
          </StageLink>
        )}
        {tickets && (
          <StageLink
            id="ds-nav-my-tickets"
            data-cursor="magnet"
            href={tickets.href}
            className={cn(styles.icon, styles.ticket)}
            aria-label={tickets.label + ' · ' + ticketCount}
            title={tickets.label}
          >
            <Ticket size={19} />
            {ticketCount > 0 && <b>{ticketCount > 99 ? '99+' : ticketCount}</b>}
          </StageLink>
        )}
        <StageLink
          href={destination.href}
          className={styles.account}
          aria-label={destination.label}
          title={workspace?.title ?? destination.label}
        >
          <span>{destination.label}</span>
          <ArrowUpRight size={15} />
          <UserRound size={17} />
        </StageLink>
        {workspace && (
          <button
            type="button"
            data-cursor="magnet"
            aria-label="Mở điều hướng dashboard"
            onClick={workspace.onOpen}
            className={cn(styles.toggle, styles.sidebarToggle)}
          >
            <span />
            <span />
          </button>
        )}
        <MenuOverlay
          open={panel === 'menu'}
          onOpenChange={(open) => setPanel(open ? 'menu' : null)}
          workspace={!!workspace}
        />
      </div>
    </header>
  );
}

function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          data-cursor="magnet"
          aria-label="Tìm kiếm concert"
          className={styles.icon}
        >
          <Search size={18} />
        </button>
      </DialogTrigger>
      <DialogContent data-lenis-prevent className="rounded-3xl" closeLabel="Đóng tìm kiếm">
        <DialogTitle className="pr-8 font-display text-2xl font-semibold">
          Tìm đêm diễn tiếp theo
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm text-ink-soft">
          Nhập tên concert, nghệ sĩ hoặc thành phố bạn muốn tham dự.
        </DialogDescription>
        <form action="/events" className="mt-5 flex gap-2">
          <label htmlFor="ds-nav-search-input" className="sr-only">
            Tên concert hoặc nghệ sĩ
          </label>
          <input
            id="ds-nav-search-input"
            name="q"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Ví dụ: Đêm nhạc Hà Nội, Indie, Jazz…"
            className="h-12 min-w-0 flex-1 rounded-lg border border-ink/20 bg-paper-2 px-4 text-sm text-ink outline-none focus-visible:border-accent"
          />
          <button
            type="submit"
            className="inline-flex h-12 items-center gap-1.5 rounded-lg bg-ink px-5 font-mono text-xs font-semibold text-paper uppercase hover:bg-accent"
          >
            Tìm <ArrowUpRight className="size-4" />
          </button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { label: 'Âm nhạc', cat: 'MUSIC' },
            { label: 'Workshop', cat: 'WORKSHOP' },
            { label: 'Hội nghị', cat: 'CONFERENCE' },
            { label: 'Thể thao', cat: 'SPORTS' },
          ].map((item) => (
            <DialogClose asChild key={item.cat}>
              <Link
                href={`/events?category=${item.cat}`}
                className="rounded-md border border-dashed border-ink/25 bg-paper-2 px-3 py-1.5 font-mono text-[11px] font-semibold text-ink uppercase hover:bg-highlight"
              >
                {item.label} ↗
              </Link>
            </DialogClose>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
