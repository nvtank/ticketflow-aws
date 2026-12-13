'use client';

import Image from 'next/image';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { StageLink } from '@/components/nav/TicketTransition';
import { useTilt } from '@/hooks/useTilt';
import { useStageStore } from '@/lib/lenis';
import { formatCurrency, cn } from '@/lib/utils';
import type { ImageManifestEntry } from '@/lib/images';

export interface ConcertPosterCardData {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  city: string;
  venueName: string;
  startsAt: string;
  minPriceVnd: number;
  availableSeats: number;
  statusTag?: string;
  coverSrc: string;
  blurDataURL?: string;
  posterMeta?: ImageManifestEntry;
  accentColor: string;
  href?: string;
}

export function ConcertPosterCard({
  item,
  index,
  className,
}: {
  item: ConcertPosterCardData;
  index: number;
  className?: string;
}) {
  const { cardRef, mediaRef } = useTilt<HTMLElement>({ maxAngle: 8, parallaxPx: 12 });
  const date = new Date(item.startsAt);
  const validDate = !Number.isNaN(date.getTime());
  const day = validDate
    ? date.toLocaleDateString('vi-VN', { day: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    : '12';
  const month = validDate
    ? date.toLocaleDateString('vi-VN', { month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    : '12';

  const album = item.coverSrc.startsWith('/catalog/concerts/');
  const isDemo = album || item.slug.startsWith('demo-');
  const isExternal = /^https?:\/\//.test(item.coverSrc);
  const useBlur = !album && !isExternal && Boolean(item.blurDataURL);
  const targetHref = item.href ?? `/events/${item.slug}`;

  const captureFlipSource = () => {
    const posterBox = cardRef.current?.querySelector('[data-poster-frame]');
    if (!posterBox) return;
    const rect = posterBox.getBoundingClientRect();
    useStageStore.getState().setFlipPoster({
      src: item.coverSrc,
      slug: item.slug,
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      accentColor: item.accentColor,
    });
  };

  return (
    <article
      ref={cardRef}
      data-cursor="view"
      data-cursor-label="XEM"
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-[16px] border border-ink/15 bg-paper-2 transition-colors duration-300 hover:border-ink',
        className,
      )}
    >
      {/* Dynamic cursor-tracked spotlight shimmer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-300"
        style={{
          opacity: 'var(--spot-opacity, 0)',
          background:
            'radial-gradient(380px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(233, 255, 91, 0.24), transparent 65%)',
        }}
      />

      <StageLink
        href={targetHref}
        onClick={captureFlipSource}
        className="flex h-full flex-col text-ink no-underline"
      >
        {/* Strict portrait 3:4 frame */}
        <div
          data-poster-frame
          data-cursor-image
          className="relative aspect-[3/4] w-full overflow-hidden bg-paper-3"
        >
          <div
            ref={mediaRef}
            className="relative size-full scale-[1.06] transition-transform duration-700"
          >
            <Image
              src={item.coverSrc}
              alt={`Poster concert ${item.title}`}
              fill
              unoptimized={isExternal}
              loading="lazy"
              placeholder={useBlur ? 'blur' : 'empty'}
              blurDataURL={useBlur ? item.blurDataURL : undefined}
              sizes="(max-width: 768px) 82vw, (max-width: 1200px) 42vw, 340px"
              className={cn(
                'transition-transform duration-700 motion-safe:group-hover:scale-105',
                album ? 'object-contain bg-ink' : 'object-cover object-[50%_22%]',
              )}
            />
          </div>

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" />

          {/* Top left index & scarcity tag */}
          <div className="absolute top-3.5 right-3.5 left-3.5 flex items-center justify-between gap-2">
            <span className="rounded-md bg-paper/92 px-2 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-ink backdrop-blur-xs">
              NO.{String(index + 1).padStart(2, '0')}
            </span>
            <span
              className="rounded-md px-2.5 py-1 font-mono text-[10px] font-bold tracking-[0.12em] uppercase"
              style={{
                backgroundColor:
                  item.availableSeats <= 50 ? 'var(--highlight)' : 'rgba(245,241,234,0.92)',
                color: '#121110',
              }}
            >
              {isDemo ? 'VÉ DEMO' : item.statusTag || (item.availableSeats ? 'CÒN VÉ' : 'HẾT VÉ')}
            </span>
          </div>

          {/* Bottom left bold mono date block */}
          <div className="absolute right-3.5 bottom-3.5 left-3.5 flex items-end justify-between text-paper">
            <div>
              <span className="block font-mono text-4xl font-extrabold leading-none tracking-tight">
                {day}.{month}
              </span>
              <span className="mt-1 block font-mono text-[10px] tracking-[0.16em] opacity-85 uppercase">
                {item.city}
              </span>
            </div>
            <span
              className="inline-flex size-10 items-center justify-center rounded-full text-white transition-transform duration-300 group-hover:scale-110"
              style={{ backgroundColor: item.accentColor }}
            >
              <ArrowUpRight className="size-4" />
            </span>
          </div>
        </div>

        {/* Perforation seam between poster and ticket metadata */}
        <div className="ds-perf-rule-h opacity-65" aria-hidden="true" />

        {/* Ticket stub footer */}
        <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
          <div>
            <h3 className="font-display text-xl font-semibold leading-snug tracking-tight text-ink group-hover:text-accent transition-colors">
              {item.title}
            </h3>
            {item.subtitle && (
              <p className="mt-1 truncate font-mono text-[11px] text-ink-soft uppercase">
                {item.subtitle}
              </p>
            )}
            <p className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-soft">
              <MapPin className="size-3.5 shrink-0 text-accent" />
              <span className="truncate">
                {item.venueName}, {item.city}
              </span>
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-dashed border-ink/15 pt-3">
            <div>
              <span className="block font-mono text-[9px] tracking-[0.14em] text-ink-soft uppercase">
                GIÁ TỪ
              </span>
              <strong className="font-mono text-sm font-bold text-ink">
                {formatCurrency(item.minPriceVnd)}
              </strong>
            </div>
            <span className="rounded-md border border-dashed border-ink/25 bg-paper px-2.5 py-1 font-mono text-[10px] font-semibold text-ink uppercase group-hover:bg-highlight">
              Chi tiết ↗
            </span>
          </div>
        </div>
      </StageLink>
    </article>
  );
}
