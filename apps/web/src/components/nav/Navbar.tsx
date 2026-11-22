'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { ArrowUpRight, Menu, Search, Ticket, Bell } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion } from '@/lib/motion';
import { scrollToTarget, stageTelemetry, useStageStore } from '@/lib/lenis';
import { useAuthState } from '@/stores/auth';
import { roleHome } from '@/lib/auth-session';
import { apiGet } from '@/lib/api-client';
import { RollText } from '@/components/ui/RollText';
import { SectionIndicator } from './SectionIndicator';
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

const NAV_LINKS = [
  { href: '/events', label: 'Concert', homeHash: '#featured-concerts' },
  { href: '/artists', label: 'Nghệ sĩ', homeHash: '#lineup' },
  { href: '/organizer/events/new', label: 'Tạo vé', homeHash: '#ticket-showcase' },
  { href: '/guide', label: 'Hướng dẫn', homeHash: '#schedule' },
];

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

export function Navbar() {
  const pathname = usePathname();
  const user = useAuthState((s) => s.user);
  const navTheme = useStageStore((s) => s.navTheme);
  const ticketCount = useStageStore((s) => s.ticketCount);
  const menuOpen = useStageStore((s) => s.menuOpen);
  const setMenuOpen = useStageStore((s) => s.setMenuOpen);

  const [compact, setCompact] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const headerRef = useRef<HTMLElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(0);

  // Sync live ticket count for authenticated customers (preserves all API logic)
  const myTicketsQuery = useQuery({
    queryKey: ['tickets', 'nav-count', user?.id],
    queryFn: () => apiGet('/tickets/me?page=1&pageSize=1', ticketCountSchema),
    enabled: user?.role === 'CUSTOMER',
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (typeof myTicketsQuery.data?.pagination.total === 'number') {
      useStageStore.getState().setTicketCount(myTicketsQuery.data.pagination.total);
    }
  }, [myTicketsQuery.data?.pagination.total]);

  // Continuous perforation tear progress & scroll-direction pill collapse
  useEffect(() => {
    registerGsapPlugins();
    let rafId = 0;

    const update = () => {
      const y = window.scrollY;
      const delta = y - lastScrollY.current;
      if (y > 160 && delta > 7 && !menuOpen && !searchOpen) {
        setCompact(true);
      } else if (delta < -6 || y <= 110) {
        setCompact(false);
      }
      lastScrollY.current = y;

      if (progressBarRef.current) {
        const pct = Math.max(0, Math.min(1, stageTelemetry.progress));
        progressBarRef.current.style.transform = `scaleX(${pct})`;
      }
      rafId = requestAnimationFrame(update);
    };

    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, [menuOpen, searchOpen]);

  // Smooth GSAP morph between full ticket navbar and compact floating pill
  useGSAP(
    () => {
      if (!shellRef.current) return;
      if (prefersReducedMotion()) {
        shellRef.current.style.maxWidth = compact ? '520px' : '1408px';
        return;
      }
      gsap.to(shellRef.current, {
        maxWidth: compact ? 520 : 1408,
        duration: dur.sm,
        ease: ease.out,
        overwrite: 'auto',
      });
    },
    { scope: headerRef, dependencies: [compact] },
  );

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const darkSurface = navTheme === 'dark';

  return (
    <>
      <header
        ref={headerRef}
        onFocusCapture={() => setCompact(false)}
        className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-4 sm:pt-4"
      >
        <div
          ref={shellRef}
          className={cn(
            'pointer-events-auto relative mx-auto flex h-[62px] w-full items-center justify-between gap-2 rounded-[12px] border px-4 shadow-[0_12px_34px_-18px_rgba(18,17,16,0.28)] backdrop-blur-md transition-colors duration-300 sm:h-[68px] sm:px-6',
            darkSurface
              ? 'border-paper/20 bg-ink/88 text-paper'
              : 'border-ink/18 bg-paper/92 text-ink',
          )}
        >
          {/* Left & Right ticket semi-circular notches */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -left-[7px] size-3.5 -translate-y-1/2 rounded-full border-r border-ink/20 bg-paper"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -right-[7px] size-3.5 -translate-y-1/2 rounded-full border-l border-ink/20 bg-paper"
          />

          {/* Left ticket half: Brand + Vertical Perforation + Section Indicator */}
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <StageLink
              href="/"
              id="ds-nav-logo"
              data-cursor="magnet"
              aria-label="TikFlow — Trang chủ"
              className="group inline-flex shrink-0 items-center gap-2.5 text-current no-underline"
            >
              <span className="inline-flex size-8 items-center justify-center rounded-[7px] bg-accent font-mono text-[11px] font-bold tracking-wider text-white transition-transform duration-300 group-hover:-rotate-6">
                TF
              </span>
              <span className="flex flex-col leading-none">
                <span className="font-display text-[21px] font-bold tracking-[-0.04em]">
                  TikFlow<sup className="ml-0.5 font-mono text-[9px] font-semibold">®</sup>
                </span>
                <span className="hidden font-mono text-[8px] tracking-[0.18em] opacity-65 sm:block">
                  DAYLIGHT STAGE
                </span>
              </span>
            </StageLink>

            {/* Vertical perforation separating brand from navigation */}
            <span
              aria-hidden="true"
              className="ds-perf-rule-v hidden h-8 md:block"
            />

            <SectionIndicator />
          </div>

          {/* Center navigation links (hidden cleanly when collapsed to compact pill) */}
          {!compact && (
            <nav
              aria-label="Điều hướng chính"
              className="hidden items-center gap-1 md:flex"
            >
              {NAV_LINKS.map((link) => {
                const active = isActive(link.href);
                const handleHashClick = (e: React.MouseEvent) => {
                  if (pathname === '/' && link.homeHash && e.metaKey === false && e.ctrlKey === false) {
                    const target = document.querySelector(link.homeHash);
                    if (target) {
                      e.preventDefault();
                      scrollToTarget(link.homeHash);
                    }
                  }
                };
                return (
                  <StageLink
                    key={link.href}
                    href={link.href}
                    onClick={handleHashClick}
                    aria-current={active ? 'page' : undefined}
                    data-cursor="magnet"
                    className={cn(
                      'group relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-medium no-underline transition-colors',
                      darkSurface ? 'text-paper/90 hover:text-paper' : 'text-ink/85 hover:text-ink',
                    )}
                  >
                    {/* Circular stamp dot popping on hover or active */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        'size-1.5 rounded-full bg-accent transition-transform duration-200',
                        active ? 'scale-100' : 'scale-0 group-hover:scale-100',
                      )}
                    />
                    <RollText text={link.label} />
                  </StageLink>
                );
              })}
            </nav>
          )}

          {/* Right ticket stub actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!compact && (
              <>
                {user && (
                  <StageLink
                    href="/notifications"
                    aria-label="Thông báo"
                    data-cursor="magnet"
                    className={cn(
                      'inline-flex size-10 items-center justify-center rounded-lg border transition-colors',
                      darkSurface
                        ? 'border-paper/20 hover:bg-paper/10'
                        : 'border-ink/15 hover:bg-highlight',
                    )}
                  >
                    <Bell className="size-4" />
                  </StageLink>
                )}

                <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      aria-label="Tìm kiếm concert"
                      data-cursor="magnet"
                      className={cn(
                        'inline-flex size-10 items-center justify-center rounded-lg border transition-colors',
                        darkSurface
                          ? 'border-paper/20 hover:bg-paper/10'
                          : 'border-ink/15 hover:bg-highlight',
                      )}
                    >
                      <Search className="size-4" />
                    </button>
                  </DialogTrigger>
                  <DialogContent closeLabel="Đóng tìm kiếm">
                    <DialogTitle className="font-display text-2xl font-semibold">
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
                        className="h-12 flex-1 rounded-lg border border-ink/20 bg-paper-2 px-4 text-sm text-ink outline-none focus-visible:border-accent"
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

                {/* Ticket-stub button: "Vé của tôi" with live badge */}
                <StageLink
                  id="ds-nav-my-tickets"
                  href="/my-tickets"
                  data-cursor="buy"
                  data-cursor-label="VÉ"
                  className="ds-stub-shape hidden h-10 items-center gap-2 bg-accent px-4 font-mono text-[11px] font-bold tracking-[0.1em] text-white uppercase no-underline transition-colors hover:bg-ink hover:text-paper sm:inline-flex"
                >
                  <Ticket className="size-3.5" />
                  <span>Vé của tôi</span>
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-highlight px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                    {ticketCount}
                  </span>
                </StageLink>

                <StageLink
                  href={user ? roleHome(user.role) : '/login'}
                  data-cursor="magnet"
                  className={cn(
                    'hidden h-10 items-center gap-1 rounded-lg border px-3.5 font-mono text-[11px] font-semibold tracking-[0.08em] uppercase no-underline transition-colors xl:inline-flex',
                    darkSurface
                      ? 'border-paper/25 text-paper hover:bg-paper hover:text-ink'
                      : 'border-ink/20 bg-paper-2 text-ink hover:bg-highlight',
                  )}
                >
                  {user ? 'Tài khoản' : 'Đăng nhập'}
                  <ArrowUpRight className="size-3.5" />
                </StageLink>
              </>
            )}

            {/* Menu booklet trigger */}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-expanded={menuOpen}
              aria-label="Mở sổ vé điều hướng"
              data-cursor="magnet"
              className={cn(
                'inline-flex h-10 items-center gap-2 rounded-lg border px-3 font-mono text-[11px] font-semibold tracking-[0.12em] uppercase transition-colors',
                darkSurface
                  ? 'border-paper/30 bg-paper/10 text-paper hover:bg-accent hover:border-accent'
                  : 'border-ink bg-ink text-paper hover:bg-accent hover:border-accent',
              )}
            >
              <Menu className="size-4" />
              <span className="hidden sm:inline">Menu</span>
            </button>
          </div>

          {/* Bottom perforated scroll-progress tear track */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-4 bottom-0 left-4 h-[3px] overflow-hidden"
          >
            <div
              className="h-full w-full opacity-25"
              style={{
                backgroundImage:
                  'radial-gradient(circle, currentColor 1.2px, transparent 1.4px)',
                backgroundSize: '10px 3px',
                backgroundRepeat: 'repeat-x',
              }}
            />
            <div
              ref={progressBarRef}
              className="absolute inset-0 origin-left will-change-transform"
              style={{
                transform: 'scaleX(0)',
                backgroundImage:
                  'radial-gradient(circle, var(--accent) 1.4px, transparent 1.6px)',
                backgroundSize: '10px 3px',
                backgroundRepeat: 'repeat-x',
              }}
            />
          </div>
        </div>
      </header>

      <MenuOverlay open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
