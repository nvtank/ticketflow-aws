'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { gsap } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { apiGet } from '@/lib/api-client';
import { artistListSchema } from '@/lib/discovery';
import { SHOWCASE_ARTISTS } from '@/data/stage-catalog';
import { STAGE_IMAGES } from '@/lib/images';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { StageLink } from '@/components/nav/TicketTransition';
import { cn } from '@/lib/utils';

export function Lineup() {
  const sectionRef = useRef<HTMLElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const lastPtrX = useRef(0);

  useSectionTheme(sectionRef, {
    code: 'SEC.03',
    label: 'NGHỆ SĨ',
    navTheme: 'light',
    ribbonMode: 'wave',
  });

  const artistsQuery = useQuery({
    queryKey: ['artists', 'home-lineup'],
    queryFn: ({ signal }) =>
      apiGet('/artists?pageSize=6', artistListSchema, { signal, anonymous: true }),
    retry: false,
    staleTime: 60_000,
  });

  const lineup = useMemo(() => {
    const live = artistsQuery.data?.items ?? [];
    if (!live.length) return SHOWCASE_ARTISTS;
    return live.slice(0, 6).map((ar, i) => ({
      id: ar.id,
      slug: ar.slug,
      index: String(i + 1).padStart(2, '0'),
      name: ar.name,
      genre: ar.genre,
      dateLabel: `${ar.upcomingEvents} SHOW SẮP TỚI`,
      city: 'TOÀN QUỐC',
      tagline: ar.tagline,
      portrait: ar.imageUrl
        ? { src: ar.imageUrl, blurDataURL: '' }
        : STAGE_IMAGES.lineupPortraits[i % STAGE_IMAGES.lineupPortraits.length]!,
    }));
  }, [artistsQuery.data?.items]);

  // Cursor-following portrait preview with quickTo + velocity-based rotation
  useEffect(() => {
    const section = sectionRef.current;
    const floater = floatRef.current;
    if (!section || !floater || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const xTo = gsap.quickTo(floater, 'x', { duration: 0.34, ease: 'power3.out' });
    const yTo = gsap.quickTo(floater, 'y', { duration: 0.34, ease: 'power3.out' });
    const rotTo = gsap.quickTo(floater, 'rotation', { duration: 0.45, ease: 'power3.out' });

    const onMove = (e: PointerEvent) => {
      const rect = section.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const vx = e.clientX - lastPtrX.current;
      lastPtrX.current = e.clientX;
      xTo(relX + 28);
      yTo(relY - 140);
      rotTo(Math.max(-9, Math.min(9, vx * 0.45)));
    };

    section.addEventListener('pointermove', onMove, { passive: true });
    return () => section.removeEventListener('pointermove', onMove);
  }, []);

  const activeArtist = hoveredIdx !== null ? lineup[hoveredIdx] : null;

  return (
    <section
      ref={sectionRef}
      id="lineup"
      className="relative z-10 overflow-hidden bg-paper py-20 sm:py-28"
    >
      <div className="stage-container relative">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow">SEC.03 · ĐỘI HÌNH NGHỆ SĨ</p>
            <SplitReveal
              as="h2"
              text="Âm Sắc Trên Sân Khấu Mùa Này"
              className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl"
            />
          </div>
          <StageLink href="/artists" className="text-link">
            Toàn bộ nghệ sĩ <ArrowUpRight className="size-4" />
          </StageLink>
        </div>

        {/* Typographic artist rows */}
        <ul
          className="relative z-10 border-t border-ink/20"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {lineup.map((artist, idx) => {
            const isActive = hoveredIdx === idx;
            const dimmed = hoveredIdx !== null && !isActive;

            return (
              <li
                key={artist.id}
                className="relative border-b border-dashed border-ink/20"
                onMouseEnter={() => setHoveredIdx(idx)}
                onFocus={() => setHoveredIdx(idx)}
              >
                {/* Sliding --highlight wipe background from left */}
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute inset-0 origin-left bg-highlight transition-transform duration-300 ease-[cubic-bezier(0.7,0,0.2,1)]',
                    isActive ? 'scale-x-100' : 'scale-x-0',
                  )}
                />

                <StageLink
                  href={artistsQuery.data?.items.length ? `/artists/${artist.slug}` : '/artists'}
                  data-cursor="view"
                  data-cursor-label="HỒ SƠ"
                  className={cn(
                    'relative z-10 grid grid-cols-12 items-center gap-3 px-3 py-5 text-ink no-underline transition-opacity duration-300 sm:px-5 sm:py-6',
                    dimmed ? 'opacity-38' : 'opacity-100',
                  )}
                >
                  <span className="ds-mono col-span-2 text-accent sm:col-span-1">
                    {artist.index}
                  </span>
                  <span className="col-span-10 flex min-w-0 items-center gap-3 font-display text-2xl leading-tight font-semibold tracking-tight sm:col-span-5 sm:text-3xl lg:text-[clamp(1.9rem,3vw,3.4rem)]">
                    <Image
                      src={artist.portrait.src}
                      alt=""
                      width={56}
                      height={56}
                      className="size-11 shrink-0 rounded-full object-cover object-[50%_20%] sm:size-14"
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{artist.name}</span>
                  </span>
                  <span className="ds-mono col-span-6 text-ink-soft sm:col-span-3">
                    {artist.genre}
                  </span>
                  <span className="ds-mono col-span-6 text-right text-ink sm:col-span-2">
                    {artist.dateLabel}
                  </span>
                  <span className="hidden justify-end sm:col-span-1 sm:flex">
                    <ArrowUpRight className="size-5 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </span>
                </StageLink>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Desktop cursor-following portrait preview (upper 1/3 face crop!) */}
      <div
        ref={floatRef}
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-0 left-0 z-20 hidden w-[240px] overflow-hidden rounded-2xl border-2 border-ink bg-paper-2 shadow-[0_28px_60px_-18px_rgba(18,17,16,0.38)] transition-opacity duration-200 lg:block',
          activeArtist ? 'opacity-100' : 'opacity-0',
        )}
      >
        {activeArtist && (
          <div className="relative aspect-[3/4] w-full">
            <Image
              key={activeArtist.portrait.src}
              src={activeArtist.portrait.src}
              alt=""
              fill
              loading="lazy"
              placeholder={activeArtist.portrait.blurDataURL ? 'blur' : 'empty'}
              blurDataURL={activeArtist.portrait.blurDataURL || undefined}
              sizes="240px"
              className="object-cover object-[50%_20%]"
            />
            <div className="absolute right-2.5 bottom-2.5 left-2.5 rounded-lg bg-paper/92 px-3 py-2 backdrop-blur-xs">
              <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-accent uppercase">
                {activeArtist.genre}
              </p>
              <p className="mt-0.5 truncate text-xs font-medium text-ink">{activeArtist.tagline}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
