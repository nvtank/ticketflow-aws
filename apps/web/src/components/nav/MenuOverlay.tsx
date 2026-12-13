'use client';

import { Wordmark } from '@/components/layout/brand';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, X, Sparkles } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion, stagger } from '@/lib/motion';
import { STAGE_IMAGES } from '@/lib/images';
import { usePublicNavigation } from './usePublicNavigation';

export function MenuOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const { account, menu } = usePublicNavigation();
  const rootRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [hoveredHref, setHoveredHref] = useState<string>('/events');

  const previewImg = STAGE_IMAGES.menuPreviews[hoveredHref] ?? STAGE_IMAGES.hero;

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const controls = rootRef.current?.querySelectorAll<HTMLElement>('a[href], button');
      if (!controls?.length) return;
      const first = controls[0]!;
      const last = controls[controls.length - 1]!;
      if (document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  useGSAP(
    () => {
      if (!open || !rootRef.current || prefersReducedMotion()) return;
      registerGsapPlugins();

      gsap.fromTo(
        rootRef.current,
        { opacity: 0 },
        { opacity: 1, duration: dur.xs, ease: ease.out },
      );

      gsap.fromTo(
        '[data-booklet-sheet]',
        { y: 36, opacity: 0, rotate: -1.5 },
        {
          y: 0,
          opacity: 1,
          rotate: 0,
          duration: dur.sm,
          stagger: stagger.items * 0.7,
          ease: ease.out,
          clearProps: 'transform',
        },
      );
    },
    { scope: rootRef, dependencies: [open] },
  );

  if (!open) return null;

  return (
    <div
      ref={rootRef}
      data-lenis-prevent
      role="dialog"
      aria-modal="true"
      aria-label="Sổ vé điều hướng TickFlow"
      className="fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-paper/98 backdrop-blur-md"
    >
      {/* Top ticket-book header */}
      <div className="stage-container flex items-center justify-between border-b border-dashed border-ink/25 py-5">
        <div className="flex items-center gap-3">
          <Wordmark />
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={account.href}
            onClick={onClose}
            className="rounded-lg border border-ink/25 bg-paper-2 px-2 py-2 text-center font-mono text-[10px] sm:px-4 sm:text-[11px] font-semibold tracking-[0.1em] text-ink uppercase transition-colors hover:bg-highlight"
          >
            {account.label}
          </Link>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng sổ vé điều hướng"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-ink bg-ink text-paper transition-colors hover:bg-accent hover:border-accent"
          >
            <X className="size-5" />
          </button>
        </div>
      </div>

      {/* Main ticket booklet sheets + live destination image preview */}
      <div className="stage-container grid flex-1 items-center gap-10 py-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <nav aria-label="Điều hướng toàn trang" className="space-y-2.5">
          {menu.map((item, index) => {
            const isCurrent = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                onMouseEnter={() => setHoveredHref(item.href)}
                onFocus={() => setHoveredHref(item.href)}
                data-booklet-sheet
                data-cursor="view"
                data-cursor-label="MỞ"
                aria-current={isCurrent ? 'page' : undefined}
                className="group relative flex items-center justify-between gap-4 rounded-xl border border-ink/15 bg-paper-2 px-5 py-4 transition-colors hover:border-ink hover:bg-highlight"
              >
                <div className="flex items-baseline gap-4 min-w-0">
                  <span className="ds-mono shrink-0 text-accent group-hover:text-ink">
                    TK-{String(index + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <span className="block font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-soft group-hover:text-ink/80">
                      {item.subtitle}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  {isCurrent && (
                    <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                      Đang xem
                    </span>
                  )}
                  <span className="ds-perf-rule-v hidden h-8 sm:block" aria-hidden="true" />
                  <ArrowUpRight className="size-5 text-ink transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Preview ticket poster card on desktop */}
        <div className="hidden flex-col gap-5 lg:flex">
          <div className="overflow-hidden rounded-2xl border border-ink/20 bg-paper-2 p-3 shadow-sm">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-paper-3">
              <Image
                key={previewImg.src}
                src={previewImg.src}
                alt={previewImg.alt}
                width={previewImg.width}
                height={previewImg.height}
                placeholder="blur"
                blurDataURL={previewImg.blurDataURL}
                fetchPriority="low"
                loading="lazy"
                sizes="38vw"
                className="size-full object-cover transition-transform duration-500"
              />
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-dashed border-ink/20 pt-3">
              <span className="ds-mono text-ink-soft">PREVIEW / {hoveredHref.replace('/', '') || 'HOME'}</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-accent">
                <Sparkles className="size-3.5" />
                DAYLIGHT PASS
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-ink/25 bg-paper-2/60 p-4 font-mono text-[11px] leading-relaxed text-ink-soft">
            MỌI CONCERT TRÊN TICKFLOW ĐỀU TỰ SINH MỘT TẤM VÉ OFFSET ĐỘC BẢN — CÓ HOLOGRAM, MÃ QR BẢO MẬT & BẢN LƯU NIỆM PNG.
          </div>
        </div>
      </div>
    </div>
  );
}
