'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, type ComponentProps } from 'react';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { ease, prefersReducedMotion } from '@/lib/motion';

let triggerTearCover: ((href: string) => boolean) | undefined;

/**
 * Link wrapper that plays the Daylight Stage "tear-ticket" transition across route changes.
 * Falls back cleanly to standard Next.js navigation under reduced motion or hash anchors.
 */
export function StageLink(props: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        let prevented = false;
        props.onNavigate?.({
          ...event,
          preventDefault: () => {
            prevented = true;
            event.preventDefault();
          },
        });
        if (typeof props.href !== 'string' || props.href.startsWith('#')) return;
        if (!prevented) triggerTearCover?.(props.href);
      }}
    />
  );
}

/**
 * Ticket-tearing page transition overlay:
 * 1) Full cream paper sheet with perforated seam slides in.
 * 2) Once the next route mounts, left ticket body and right stub tear apart along the perforation.
 */
export function TicketTransition() {
  const scopeRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const seamRef = useRef<HTMLDivElement>(null);
  const pendingPath = useRef<string | null>(null);
  const safetyTimer = useRef<number>(0);
  const pathname = usePathname();

  const { contextSafe } = useGSAP({ scope: scopeRef });

  useGSAP(
    () => {
      registerGsapPlugins();

      const cover = contextSafe((href: string) => {
        if (prefersReducedMotion()) return false;
        const nextPathname = new URL(href, window.location.origin).pathname;
        if (nextPathname === window.location.pathname) return false;
        if (pendingPath.current) return true;

        pendingPath.current = nextPathname;
        gsap.set(scopeRef.current, { autoAlpha: 1, pointerEvents: 'auto' });
        gsap.set([leftRef.current, rightRef.current], {
          xPercent: 0,
          yPercent: 105,
          rotation: 0,
        });
        gsap.set(seamRef.current, { scaleY: 0, opacity: 1 });

        const tl = gsap.timeline();
        tl.to([leftRef.current, rightRef.current], {
          yPercent: 0,
          duration: 0.34,
          ease: ease.stage,
        }).to(
          seamRef.current,
          { scaleY: 1, duration: 0.22, ease: ease.out },
          '-=0.14',
        );

        safetyTimer.current = window.setTimeout(
          contextSafe(() => {
            pendingPath.current = null;
            gsap.set(scopeRef.current, { autoAlpha: 0, pointerEvents: 'none' });
          }),
          4500,
        );
        return true;
      });

      triggerTearCover = cover;
      return () => {
        if (triggerTearCover === cover) triggerTearCover = undefined;
        window.clearTimeout(safetyTimer.current);
      };
    },
    { scope: scopeRef },
  );

  useGSAP(
    () => {
      if (!pendingPath.current || pathname !== pendingPath.current) return;
      window.clearTimeout(safetyTimer.current);
      pendingPath.current = null;

      gsap.killTweensOf([leftRef.current, rightRef.current, seamRef.current]);
      const tl = gsap.timeline({
        onComplete: () => {
          gsap.set(scopeRef.current, { autoAlpha: 0, pointerEvents: 'none' });
        },
      });

      // Tear along the perforation seam: body swings left, stub rips right
      tl.to(seamRef.current, { opacity: 0, duration: 0.12 })
        .to(
          leftRef.current,
          {
            xPercent: -108,
            rotation: -2.4,
            duration: 0.56,
            ease: ease.stage,
          },
          0.04,
        )
        .to(
          rightRef.current,
          {
            xPercent: 112,
            rotation: 4.5,
            duration: 0.52,
            ease: ease.stage,
          },
          0.04,
        );
    },
    { scope: scopeRef, dependencies: [pathname] },
  );

  return (
    <div
      ref={scopeRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[110] flex opacity-0"
      style={{ visibility: 'hidden' }}
    >
      {/* Left 72% ticket body */}
      <div
        ref={leftRef}
        className="relative flex h-full w-[72%] flex-col justify-between border-r border-dashed border-ink/35 bg-paper-2 p-8 sm:p-14"
      >
        <div className="flex items-center justify-between">
          <span className="ds-mono text-ink-soft">TICKFLOW / DAYLIGHT STAGE</span>
          <span className="ds-mono text-accent">ADMIT ONE</span>
        </div>
        <div>
          <p className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl">
            Đang mở màn sân khấu…
          </p>
          <p className="ds-mono mt-3 text-ink-soft">XÉ CUỐNG VÉ ĐỂ BƯỚC VÀO</p>
        </div>
        <div className="ds-mono text-ink-soft">SERIES 2026 · OFFSET EDITION</div>
      </div>

      {/* Center glowing perforation seam */}
      <div
        ref={seamRef}
        className="pointer-events-none absolute top-0 bottom-0 left-[72%] z-10 w-1 -translate-x-1/2 origin-top"
        style={{
          backgroundImage: 'radial-gradient(circle, var(--accent) 2px, transparent 2.3px)',
          backgroundSize: '4px 14px',
          backgroundRepeat: 'repeat-y',
        }}
      />

      {/* Right 28% tear-off ticket stub */}
      <div
        ref={rightRef}
        className="relative flex h-full w-[28%] flex-col justify-between bg-paper p-6 sm:p-10"
      >
        <span className="ds-mono text-accent">STUB</span>
        <div className="my-auto text-center">
          <span className="block font-display text-5xl font-bold text-ink sm:text-7xl">↗</span>
          <span className="ds-mono mt-2 block text-ink-soft">GATE A</span>
        </div>
        <span className="ds-mono text-ink-soft">TF-2026</span>
      </div>
    </div>
  );
}
