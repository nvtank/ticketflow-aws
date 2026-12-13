'use client';

import { useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap, Draggable, ScrollTrigger, registerGsapPlugins } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { apiGet, eventListSchema } from '@/lib/api-client';
import { categoryLabel } from '@/lib/events';
import { SHOWCASE_CONCERTS } from '@/data/stage-catalog';
import { STAGE_IMAGES } from '@/lib/images';
import { resolveConcertAccent } from '@/lib/colors';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { VelocitySkew } from '@/components/ui/VelocitySkew';
import { StageLink } from '@/components/nav/TicketTransition';
import { ConcertPosterCard, type ConcertPosterCardData } from './ConcertPosterCard';

export function FeaturedConcerts() {
  const sectionRef = useRef<HTMLElement>(null);
  const pinWrapRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  useSectionTheme(sectionRef, {
    code: 'SEC.02',
    label: 'CONCERT',
    navTheme: 'light',
    ribbonMode: 'rail',
  });

  // Live API events merged seamlessly with curated portrait Daylight Stage showcases
  const eventsQuery = useQuery({
    queryKey: ['events', 'home-featured'],
    queryFn: ({ signal }) =>
      apiGet('/events?pageSize=6&sort=date&category=MUSIC', eventListSchema, {
        signal,
        anonymous: true,
      }),
    retry: false,
    staleTime: 30_000,
  });

  const cards = useMemo<ConcertPosterCardData[]>(() => {
    const liveItems = eventsQuery.data?.items ?? [];
    const mappedLive: ConcertPosterCardData[] = liveItems.map((ev, i) => {
      const portrait = STAGE_IMAGES.featuredConcerts[i % STAGE_IMAGES.featuredConcerts.length]!;
      return {
        id: ev.id,
        slug: ev.slug,
        title: ev.title,
        subtitle: categoryLabel[ev.category] ?? ev.category,
        city: ev.city,
        venueName: ev.venueName,
        startsAt: ev.startsAt,
        minPriceVnd: ev.minPriceVnd,
        availableSeats: ev.availableSeats,
        statusTag:
          ev.availableSeats === 0
            ? 'HẾT VÉ'
            : ev.availableSeats <= 30
              ? 'SẮP CHÁY VÉ'
              : 'ĐANG MỞ BÁN',
        coverSrc:
          ev.coverUrl && !liveItems.slice(0, i).some((other) => other.coverUrl === ev.coverUrl)
            ? ev.coverUrl
            : portrait.src,
        blurDataURL: portrait.blurDataURL,
        posterMeta: portrait,
        accentColor: resolveConcertAccent({
          coverUrl: ev.coverUrl,
          slug: ev.slug,
          title: ev.title,
        }),
        href: `/events/${ev.slug}`,
      };
    });

    if (mappedLive.length >= 6) return mappedLive.slice(0, 6);

    const liveSlugs = new Set(mappedLive.map((m) => m.slug));
    const fallbackFill: ConcertPosterCardData[] = SHOWCASE_CONCERTS.filter(
      (c) => !liveSlugs.has(c.slug) && !mappedLive.some((item) => item.coverSrc === c.poster.src),
    ).map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      subtitle: c.artist,
      city: c.city,
      venueName: c.venueName,
      startsAt: c.startsAt,
      minPriceVnd: c.minPriceVnd,
      availableSeats: c.availableSeats,
      statusTag: 'MINH HỌA',
      coverSrc: c.poster.src,
      blurDataURL: c.poster.blurDataURL,
      posterMeta: c.poster,
      accentColor: c.accentColor,
      href: '/events',
    }));

    return [...mappedLive, ...fallbackFill].slice(0, 6);
  }, [eventsQuery.data?.items]);

  // Desktop: pinned vertical scroll -> horizontal rail + parallel mouse drag with inertia
  useGSAP(
    () => {
      const pinWrap = pinWrapRef.current;
      const rail = railRef.current;
      if (!pinWrap || !rail || prefersReducedMotion()) return;
      registerGsapPlugins();

      const mm = gsap.matchMedia();
      mm.add('(min-width: 1024px)', () => {
        const getDistance = () => Math.max(0, rail.scrollWidth - pinWrap.clientWidth + 96);

        const tween = gsap.to(rail, {
          x: () => -getDistance(),
          ease: 'none',
          scrollTrigger: {
            trigger: pinWrap,
            start: 'top top',
            end: () => `+=${Math.max(700, getDistance())}`,
            pin: true,
            scrub: 0.65,
            invalidateOnRefresh: true,
            anticipatePin: 1,
          },
        });

        // Parallel horizontal mouse drag with InertiaPlugin synced to scroll position
        const proxy = document.createElement('div');
        const draggables = Draggable.create(proxy, {
          trigger: rail,
          type: 'x',
          inertia: true,
          dragClickables: true,
          onDrag() {
            const st = tween.scrollTrigger;
            if (!st) return;
            const nextScroll = st.scroll() - this.deltaX * 1.4;
            window.scrollTo({ top: Math.max(st.start, Math.min(st.end, nextScroll)) });
          },
        });

        return () => {
          draggables.forEach((d) => d.kill());
          tween.scrollTrigger?.kill();
          tween.kill();
          ScrollTrigger.refresh();
        };
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [cards.length] },
  );

  return (
    <section
      ref={sectionRef}
      id="featured-concerts"
      className="relative z-10 overflow-hidden bg-paper py-16 lg:py-0"
    >
      <div ref={pinWrapRef} className="flex flex-col justify-center lg:min-h-[100svh] lg:py-20">
        <div className="stage-container mb-8 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow">SEC.02 · CONCERT NỔI BẬT</p>
            <SplitReveal
              as="h2"
              text="Những Đêm Diễn Đang Chờ Bạn"
              className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <span className="ds-mono hidden text-ink-soft lg:inline">
              CUỘN DỌC HOẶC KÉO NGANG ĐỂ LƯỚT POSTER →
            </span>
            <StageLink href="/events" className="text-link">
              Tất cả concert <ArrowUpRight className="size-4" />
            </StageLink>
          </div>
        </div>

        {/* Horizontal poster track: pinned on desktop, touch snap swipe carousel on mobile */}
        <div className="w-full overflow-x-auto pb-4 lg:overflow-visible lg:pb-0">
          <div
            ref={railRef}
            data-cursor="drag"
            data-cursor-label="KÉO"
            className="flex snap-x snap-mandatory gap-5 px-4 sm:px-8 lg:w-max lg:snap-none lg:gap-7 lg:px-[max(2rem,calc((100vw-1440px)/2+2rem))]"
          >
            {cards.map((item, idx) => (
              <VelocitySkew
                key={item.id}
                axis="x"
                maxDeg={3.5}
                className="w-[78vw] max-w-[330px] shrink-0 snap-start sm:w-[310px] lg:w-[330px]"
              >
                <ConcertPosterCard item={item} index={idx} className="h-full" />
              </VelocitySkew>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
