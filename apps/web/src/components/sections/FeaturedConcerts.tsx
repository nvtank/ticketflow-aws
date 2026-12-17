'use client';

import { useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap, ScrollTrigger } from '@/lib/gsap';
import { useStageStore } from '@/lib/lenis';
import { formatCurrency } from '@/lib/utils';
import { apiGet, eventListSchema } from '@/lib/api-client';
import { categoryLabel } from '@/lib/events';
import { SHOWCASE_CONCERTS } from '@/data/stage-catalog';
import { STAGE_IMAGES } from '@/lib/images';
import { resolveConcertAccent } from '@/lib/colors';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { StageLink } from '@/components/nav/TicketTransition';
import type { ConcertPosterCardData } from './ConcertPosterCard';

export function FeaturedConcerts() {
  const sectionRef = useRef<HTMLElement>(null);
  const jump = useRef<(direction: number) => void>(() => {});
  const pinWrapRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  useSectionTheme(sectionRef, {
    code: 'SEC.02',
    label: 'CONCERT',
    navTheme: 'light',
    ribbonMode: 'rail',
  });

  // Keep the same number of sleeves while live events load.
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

  useGSAP(
    () => {
      const section = sectionRef.current!;
      const viewport = pinWrapRef.current!;
      const rail = railRef.current!;
      const mm = gsap.matchMedia();
      mm.add(
        {
          wide: '(min-width: 960px) and (min-height: 640px) and (pointer: fine)',
          reduce: '(prefers-reduced-motion: reduce)',
          all: 'all',
        },
        (ctx) => {
          const { wide, reduce } = ctx.conditions!;
          const sticky = wide && !reduce && rail.offsetWidth > viewport.clientWidth;
          let trackWidth = 0,
            visibleWidth = 0;
          const distance = () => Math.max(0, trackWidth - visibleWidth);
          let centers: number[] = [];
          const sleeves = Array.from(rail.children) as HTMLElement[];
          const step = () =>
            sleeves.length > 1 ? sleeves[1]!.offsetLeft - sleeves[0]!.offsetLeft : 0;
          let trigger: ScrollTrigger | undefined;
          let offset = 0;
          const paint = (x: number) => {
            offset = x;
            if (sticky) rail.style.transform = 'translate3d(' + -x + 'px,0,0)';
            section.style.setProperty(
              '--played',
              String((visibleWidth + x) / Math.max(1, trackWidth)),
            );
            if (!sticky) return;
            const middle = visibleWidth / 2;
            for (const [index, sleeve] of sleeves.entries()) {
              const d = ((centers[index] ?? 0) - x - middle) / Math.max(1, middle);
              const k = Math.min(1, Math.abs(d));
              sleeve.style.transform =
                'perspective(1200px) rotateY(' +
                -d * 11 +
                'deg) rotateZ(' +
                d * 3 +
                'deg) translateY(' +
                k * k * 24 +
                'px)';
            }
          };
          const sync = () => paint(viewport.scrollLeft);
          if (sticky) {
            section.dataset.sticky = '';
            viewport.scrollLeft = 0;
            trigger = ScrollTrigger.create({
              trigger: section,
              start: 'top top',
              end: 'bottom bottom',
              onUpdate: (self) => paint(self.progress * distance()),
              onRefresh: (self) => paint(self.progress * distance()),
            });
          } else {
            viewport.addEventListener('scroll', sync, { passive: true });
          }
          const resize = () => {
            trackWidth = rail.offsetWidth;
            visibleWidth = viewport.clientWidth;
            centers = sleeves.map((el) => el.offsetLeft + el.offsetWidth / 2);
            if (sticky) {
              section.style.setProperty('--travel', distance() + 'px');
              ScrollTrigger.refresh();
            } else sync();
          };
          const observer = new ResizeObserver(resize);
          observer.observe(viewport);
          observer.observe(rail);
          resize();

          // Vertical scroll is the sole source of truth on desktop, even during a drag.
          const move = (x: number, now = false) => {
            const pos = gsap.utils.clamp(0, distance(), x);
            if (!trigger) {
              viewport.scrollTo({ left: pos, behavior: now || reduce ? 'instant' : 'smooth' });
              return;
            }
            const y = trigger.start + pos;
            const lenis = useStageStore.getState().lenis;
            if (lenis) lenis.scrollTo(y, { immediate: now, duration: 0.5 });
            else window.scrollTo({ top: y, behavior: now ? 'instant' : 'smooth' });
          };
          jump.current = (direction) => move(offset + direction * step());
          let start: number | undefined,
            initial = 0,
            drag = false;
          const down = (e: PointerEvent) => {
            drag = false;
            if (e.button !== 0 || e.pointerType !== 'mouse') return;
            start = e.clientX;
            initial = offset;
          };
          const dragMove = (e: PointerEvent) => {
            if (start === undefined || !e.buttons) return;
            const dx = start - e.clientX;
            if (!drag && Math.abs(dx) < 6) return;
            if (!drag) {
              rail.setPointerCapture(e.pointerId);
              drag = true;
              rail.dataset.dragging = '';
            }
            move(initial + dx, true);
          };
          const end = () => {
            start = undefined;
            delete rail.dataset.dragging;
          };
          const blockClick = (e: MouseEvent) => {
            if (drag && e.detail) {
              e.preventDefault();
              e.stopPropagation();
              drag = false;
            }
          };
          const focus = (e: FocusEvent) => {
            const tile = (e.target as HTMLElement).closest('article');
            if (tile && sticky && (e.target as HTMLElement).matches(':focus-visible')) {
              move(tile.offsetLeft + (tile.offsetWidth - viewport.clientWidth) / 2, true);
            }
          };
          const keys = (event: KeyboardEvent) => {
            if (event.altKey || event.metaKey || event.ctrlKey) return;
            const anchor = event.target as HTMLElement;
            const current = sleeves.findIndex((tile) => tile.contains(anchor));
            if (current === -1) return;
            const target =
              event.key === 'ArrowRight'
                ? current + 1
                : event.key === 'ArrowLeft'
                  ? current - 1
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? sleeves.length - 1
                      : undefined;
            if (target === undefined) return;
            event.preventDefault();
            const tile = sleeves[target];
            if (!tile) return;
            tile.querySelector('a')?.focus({ preventScroll: true });
            if (!sticky) move(tile.offsetLeft + (tile.offsetWidth - visibleWidth) / 2);
          };
          rail.addEventListener('keydown', keys);
          rail.addEventListener('pointerdown', down);
          rail.addEventListener('pointermove', dragMove);
          window.addEventListener('pointerup', end);
          window.addEventListener('pointercancel', end);
          rail.addEventListener('click', blockClick, true);
          rail.addEventListener('focusin', focus);
          return () => {
            observer.disconnect();
            trigger?.kill();
            rail.removeEventListener('keydown', keys);
            rail.removeEventListener('pointerdown', down);
            rail.removeEventListener('pointermove', dragMove);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            rail.removeEventListener('click', blockClick, true);
            rail.removeEventListener('focusin', focus);
            viewport.removeEventListener('scroll', sync);
            rail.style.removeProperty('transform');
            sleeves.forEach((tile) => tile.style.removeProperty('transform'));
            delete section.dataset.sticky;
            section.style.removeProperty('--travel');
          };
        },
      );
      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [cards.map((c) => c.id).join(',')], revertOnUpdate: true },
  );

  return (
    <section
      id="featured-concerts"
      ref={sectionRef}
      className="record-shop"
      aria-labelledby="record-title"
    >
      <div className="record-window">
        <div className="record-top">
          <div>
            <p className="story-kicker">02 &nbsp; / &nbsp; Concert nổi bật</p>
            <h2 id="record-title" className="story-title">
              Chọn một <em>đêm diễn.</em>
            </h2>
          </div>
          <StageLink href="/events" className="story-link">
            Tất cả concert <ArrowUpRight size={19} />
          </StageLink>
        </div>
        <div ref={pinWrapRef} className="record-mask">
          <div
            className="record-track"
            ref={railRef}
            onDragStart={(e) => e.preventDefault()}
            data-cursor="drag"
          >
            {cards.map((item, index) => (
              <article key={item.id}>
                <StageLink
                  draggable={false}
                  href={item.href!}
                  aria-label={item.title}
                  onClick={(e) => {
                    const rect = e.currentTarget.querySelector('figure')!.getBoundingClientRect();
                    useStageStore.getState().setFlipPoster({
                      src: item.coverSrc,
                      slug: item.slug,
                      rect: {
                        left: rect.left,
                        top: rect.top,
                        width: rect.width,
                        height: rect.height,
                      },
                      accentColor: item.accentColor,
                    });
                  }}
                >
                  <div className="record-sleeve">
                    <div className="record-vinyl" aria-hidden="true">
                      <span>
                        TF
                        <br />0{index + 1}
                      </span>
                    </div>
                    <figure>
                      <Image src={item.coverSrc} alt="" fill unoptimized draggable={false} />
                      <small>
                        {item.statusTag === 'MINH HỌA'
                          ? 'Minh họa'
                          : item.slug.startsWith('demo-')
                            ? 'Demo'
                            : item.statusTag}
                      </small>
                      <i>
                        <ArrowUpRight />
                      </i>
                    </figure>
                  </div>
                  <div className="record-note">
                    <time dateTime={item.startsAt}>
                      {new Date(item.startsAt).toLocaleDateString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        timeZone: 'Asia/Ho_Chi_Minh',
                      })}
                    </time>
                    <div>
                      <h3>{item.title.replace(/ · Demo$/, '')}</h3>
                      <p>
                        {item.city} ·{' '}
                        {item.availableSeats ? formatCurrency(item.minPriceVnd) : 'Hết vé'}
                      </p>
                    </div>
                  </div>
                </StageLink>
              </article>
            ))}
          </div>
        </div>
        <div className="record-control">
          <button aria-label="Poster trước" onClick={() => jump.current(-1)}>
            <ArrowLeft />
          </button>
          <button aria-label="Poster sau" onClick={() => jump.current(1)}>
            <ArrowRight />
          </button>
          <div aria-hidden="true" />
          <span>Kéo ngang để lướt đĩa</span>
        </div>
      </div>
    </section>
  );
}
