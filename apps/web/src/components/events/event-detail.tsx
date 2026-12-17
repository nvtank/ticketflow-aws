'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  MapPin,
  Minus,
  Plus,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { apiGet, eventListSchema } from '@/lib/api-client';
import {
  eventDetailSchema,
  dateTime,
  categoryLabel,
  type EventDetail as EventData,
} from '@/lib/events';
import { DEFAULT_ACCENT, resolveConcertAccent } from '@/lib/colors';
import { getConcertPortrait } from '@/lib/images';
import { useStageStore } from '@/lib/lenis';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion } from '@/lib/motion';
import { formatCurrency, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { QueryNotice } from '@/components/ui/query-notice';
export { QueryNotice } from '@/components/ui/query-notice';
import { LayoutCanvas } from '@/components/seating/layout-canvas';
import { ArtistCollection } from '@/components/discovery/artists';
import { EventReviews } from '@/components/discovery/reviews';
import { ConcertGuide } from './concert-guide';
import { ConcertComments } from './concert-comments';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { PerforationDivider } from '@/components/ui/PerforationDivider';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import {
  defaultTemplateForCategory,
  TICKET_TEMPLATE_LIST,
  type TicketTemplateId,
} from '@/components/ticket/ticketTemplates';
import {
  ConcertPosterCard,
  type ConcertPosterCardData,
} from '@/components/sections/ConcertPosterCard';
import { StageLink } from '@/components/nav/TicketTransition';
import { flyMiniTicketToNav } from '@/components/nav/Navbar';
import { SHOWCASE_CONCERTS } from '@/data/stage-catalog';

const ZONE_COLORS = ['#FF4A1C', '#2F45FF', '#0E7C66', '#B84A00', '#9A1D8E', '#C81E4B'];

function formatSectionLabel(section?: EventData['sections'][number]) {
  if (!section) return 'CHỌN KHU · VÉ CHUẨN';
  if (section.name.trim().toLowerCase() === section.ticketType.name.trim().toLowerCase()) {
    return section.name;
  }
  return `${section.name} · ${section.ticketType.name}`;
}

export function EventInformation({
  event,
  community = false,
}: {
  event: EventData;
  community?: boolean;
}) {
  const heroPosterRef = useRef<HTMLDivElement>(null);
  const totalDisplayRef = useRef<HTMLSpanElement>(null);

  const portraitFallback = useMemo(() => getConcertPortrait(event.slug), [event.slug]);
  const concertAccent = useMemo(
    () =>
      resolveConcertAccent({
        coverUrl: event.coverUrl,
        slug: event.slug,
        title: event.title,
      }),
    [event.coverUrl, event.slug, event.title],
  );

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    () => event.sections[0]?.id ?? '',
  );
  const [hoveredSectionId, setHoveredSectionId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [ticketVariant, setTicketVariant] = useState<TicketTemplateId>(() =>
    defaultTemplateForCategory(event.category),
  );

  const activeSection = event.sections.find((s) => s.id === selectedSectionId) ?? event.sections[0];
  const previewSection =
    event.sections.find((s) => s.id === (hoveredSectionId ?? selectedSectionId)) ??
    event.sections[0];

  // Tween site-wide --accent lighting to match this concert's signature stage color
  useEffect(() => {
    const store = useStageStore.getState();
    store.setAccentColor(concertAccent);
    store.setActiveSection({ code: 'CONCERT', label: event.city.toUpperCase() });
    store.setNavTheme('light');
    return () => {
      useStageStore.getState().setAccentColor(DEFAULT_ACCENT);
    };
  }, [concertAccent, event.city]);

  // Shared-element Flip arrival animation when navigating from a Concert Card
  useEffect(() => {
    const posterEl = heroPosterRef.current;
    const payload = useStageStore.getState().flipPoster;
    if (!posterEl || !payload || payload.slug !== event.slug) return;
    useStageStore.getState().setFlipPoster(null);
    if (prefersReducedMotion()) return;

    registerGsapPlugins();
    const target = posterEl.getBoundingClientRect();
    const dx = payload.rect.left + payload.rect.width / 2 - (target.left + target.width / 2);
    const dy = payload.rect.top + payload.rect.height / 2 - (target.top + target.height / 2);
    const sx = Math.max(0.25, payload.rect.width / Math.max(1, target.width));
    const sy = Math.max(0.25, payload.rect.height / Math.max(1, target.height));

    gsap.fromTo(
      posterEl,
      { x: dx, y: dy, scaleX: sx, scaleY: sy, borderRadius: 16 },
      {
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        duration: dur.md,
        ease: ease.out,
        clearProps: 'transform',
      },
    );
  }, [event.slug]);

  // Smooth animated counter whenever quantity or chosen zone price changes
  const totalVnd = (activeSection?.ticketType.priceVnd ?? 0) * quantity;
  const previousTotal = useRef(totalVnd);

  useEffect(() => {
    const el = totalDisplayRef.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      el.textContent = formatCurrency(totalVnd);
      previousTotal.current = totalVnd;
      return;
    }
    const obj = { val: previousTotal.current };
    const tween = gsap.to(obj, {
      val: totalVnd,
      duration: 0.45,
      ease: 'expo.out',
      onUpdate: () => {
        el.textContent = formatCurrency(Math.round(obj.val));
      },
    });
    previousTotal.current = totalVnd;
    return () => {
      tween.kill();
    };
  }, [totalVnd]);

  // Related concerts query ("Concert khác")
  const relatedQuery = useQuery({
    queryKey: ['events', 'related', event.slug],
    queryFn: ({ signal }) =>
      apiGet('/events?pageSize=4&sort=date', eventListSchema, { signal, anonymous: true }),
    retry: false,
    staleTime: 60_000,
  });

  const relatedCards = useMemo<ConcertPosterCardData[]>(() => {
    const live = (relatedQuery.data?.items ?? [])
      .filter((item) => item.slug !== event.slug)
      .slice(0, 3)
      .map((ev, i) => {
        const poster = getConcertPortrait(ev.slug, i + 1);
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
          statusTag: ev.availableSeats ? 'CÒN VÉ' : 'HẾT VÉ',
          coverSrc: ev.coverUrl || poster.src,
          blurDataURL: poster.blurDataURL,
          accentColor: resolveConcertAccent({
            coverUrl: ev.coverUrl,
            slug: ev.slug,
            title: ev.title,
          }),
          href: `/events/${ev.slug}`,
        };
      });

    if (live.length >= 3) return live;
    const fill = SHOWCASE_CONCERTS.filter((c) => c.slug !== event.slug)
      .slice(0, 3 - live.length)
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        subtitle: c.artist,
        city: c.city,
        venueName: c.venueName,
        startsAt: c.startsAt,
        minPriceVnd: c.minPriceVnd,
        availableSeats: c.availableSeats,
        statusTag: c.statusTag,
        coverSrc: c.poster.src,
        blurDataURL: c.poster.blurDataURL,
        accentColor: c.accentColor,
        href: '/events',
      }));
    return [...live, ...fill];
  }, [relatedQuery.data?.items, event.slug]);

  const startDate = new Date(event.startsAt);
  const endDate = new Date(event.endsAt);
  const durationHours = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / 3600000),
  );
  const posterSrc = event.coverUrl || portraitFallback.src;
  const isExternalCover = /^https?:\/\//.test(posterSrc);
  const isDemoEvent = event.slug.startsWith('demo-') || posterSrc.startsWith('/catalog/');
  const usePosterBlur =
    !isExternalCover && !event.coverUrl && Boolean(portraitFallback.blurDataURL);

  return (
    <div className="space-y-12 pb-28">
      {['POSTPONED', 'CANCELLED'].includes(event.status) && (
        <p
          role="status"
          className="rounded-xl border border-dashed border-warning bg-warning/10 p-4 font-mono text-xs text-warning"
        >
          {event.status === 'POSTPONED'
            ? 'SỰ KIỆN ĐANG TẠM HOÃN — Việc bán vé và check-in tạm dừng; khách có vé theo dõi thông báo để biết lịch mới.'
            : 'SỰ KIỆN ĐÃ HỦY — Khách đã thanh toán xem tiến trình hoàn tiền trong tài khoản.'}
        </p>
      )}

      {/* ── HERO: Flip Portrait Poster + Editorial Display Header ── */}
      <div className="grid items-start gap-8 lg:grid-cols-12">
        <div
          ref={heroPosterRef}
          data-cursor-image
          className="relative aspect-[3/4] w-full max-w-[420px] overflow-hidden rounded-[18px] border border-ink/20 bg-paper-2 shadow-[0_24px_60px_-24px_rgba(18,17,16,0.28)] lg:col-span-5"
        >
          <Image
            unoptimized={isExternalCover}
            priority
            fetchPriority="high"
            fill
            sizes="(max-width: 1024px) 100vw, 420px"
            placeholder={usePosterBlur ? 'blur' : 'empty'}
            blurDataURL={usePosterBlur ? portraitFallback.blurDataURL : undefined}
            src={posterSrc}
            alt={`Poster sự kiện ${event.title}`}
            className={
              posterSrc.startsWith('/catalog/')
                ? 'object-contain bg-ink'
                : 'object-cover object-[50%_22%]'
            }
          />
          <div className="absolute top-4 left-4 flex items-center gap-2">
            <span
              className="rounded-md px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-white uppercase"
              style={{ backgroundColor: concertAccent }}
            >
              {categoryLabel[event.category] ?? event.category}
            </span>
            {isDemoEvent && (
              <span className="rounded-md bg-paper/92 px-2.5 py-1 font-mono text-[10px] font-bold tracking-[0.12em] text-ink uppercase">
                VÉ DEMO
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-6 lg:col-span-7">
          <div>
            <p className="eyebrow">
              {event.organization.name} · {event.city}
            </p>
            <SplitReveal
              as="h1"
              immediate
              text={event.title}
              className="mt-3 font-display text-[clamp(2.4rem,5.4vw,4.6rem)] font-semibold leading-[1.02] tracking-tight text-ink"
            />
          </div>

          {/* Mono Ticket Spec Table ("bảng thông số vé") */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-ink/20 bg-ink/15 sm:grid-cols-4">
            <div className="bg-paper-2 p-4">
              <span className="ds-mono flex items-center gap-1.5 text-ink-soft">
                <CalendarDays className="size-3.5 text-accent" /> NGÀY DIỄN
              </span>
              <strong className="mt-2 block font-mono text-sm font-bold text-ink">
                {startDate.toLocaleDateString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  timeZone: 'Asia/Ho_Chi_Minh',
                })}
              </strong>
            </div>
            <div className="bg-paper-2 p-4">
              <span className="ds-mono flex items-center gap-1.5 text-ink-soft">
                <Clock3 className="size-3.5 text-accent" /> GIỜ & THỜI LƯỢNG
              </span>
              <strong className="mt-2 block font-mono text-sm font-bold text-ink">
                {startDate.toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Asia/Ho_Chi_Minh',
                })}{' '}
                · ~{durationHours}h
              </strong>
            </div>
            <div className="bg-paper-2 p-4">
              <span className="ds-mono flex items-center gap-1.5 text-ink-soft">
                <MapPin className="size-3.5 text-accent" /> ĐỊA ĐIỂM
              </span>
              <strong className="mt-2 block truncate font-mono text-sm font-bold text-ink">
                {event.venue.name}
              </strong>
              <span className="mt-0.5 block truncate text-[11px] text-ink-soft">
                {event.venue.address}
              </span>
            </div>
            <div className="bg-paper-2 p-4">
              <span className="ds-mono flex items-center gap-1.5 text-ink-soft">
                <Users className="size-3.5 text-accent" /> GIỚI HẠN ĐẶT
              </span>
              <strong className="mt-2 block font-mono text-sm font-bold text-ink">
                Tối đa {event.maxTicketsPerOrder} vé/đơn
              </strong>
              <span className="mt-0.5 block text-[11px] text-ink-soft">
                Bán đến {dateTime(event.salesEndAt)}
              </span>
            </div>
          </div>

          {/* About + Policy summary */}
          <Card className="bg-paper-2/85">
            <h2 className="font-display text-2xl font-semibold">Về đêm diễn</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
              {event.description}
            </p>
          </Card>

          {event.status === 'PUBLISHED' && (
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="stub" size="lg">
                <Link href={`/events/${event.slug}/booking`}>
                  <Ticket className="size-4" />
                  Mở sơ đồ ghế trực tiếp
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
              <a
                href="#interactive-zones"
                className="inline-flex min-h-13 items-center gap-2 rounded-[10px] border border-dashed border-ink/30 bg-paper-2 px-5 font-mono text-xs font-semibold text-ink uppercase no-underline hover:bg-highlight"
              >
                Xem trước tấm vé & khu ghế ↓
              </a>
            </div>
          )}
        </div>
      </div>

      {community && <ConcertGuide event={event} />}
      <PerforationDivider code="ZONE.MAP" label="SƠ ĐỒ KHU VỰC & VÉ PREVIEW" />

      {/* ── INTERACTIVE TOP-DOWN SEAT / ZONE OVERVIEW + LIVE TICKET PREVIEW ── */}
      <section id="interactive-zones" className="grid items-start gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          <div>
            <p className="eyebrow">CHỌN KHU VỰC ĐỂ XEM GIÁ & VÉ</p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-ink">
              Bố trí sân khấu & hạng ghế
            </h2>
          </div>

          {/* Interactive SVG Top-Down Stage & Zone Selector */}
          <div className="rounded-[18px] border border-ink/20 bg-paper-2 p-5">
            <svg
              viewBox="0 0 540 320"
              role="img"
              aria-label="Sơ đồ khu vực chỗ ngồi nhìn từ trên xuống"
              className="w-full select-none"
            >
              {/* Stage Deck */}
              <path
                d="M 110 20 L 430 20 L 405 74 L 135 74 Z"
                fill="#121110"
                stroke={concertAccent}
                strokeWidth="2.5"
              />
              <text
                x="270"
                y="52"
                textAnchor="middle"
                fill="#F5F1EA"
                fontSize="13"
                fontFamily="monospace"
                fontWeight="700"
                letterSpacing="4"
              >
                SÂN KHẤU CHÍNH
              </text>

              {/* Dynamic Zone Arcs from real event.sections */}
              {event.sections.map((section, idx) => {
                const count = Math.max(1, event.sections.length);
                const rowY = 98 + idx * Math.min(54, Math.floor(195 / count));
                const boxH = Math.min(44, Math.floor(170 / count));
                const inset = Math.max(24, 96 - idx * 22);
                const w = 540 - inset * 2;
                const isSelected = section.id === activeSection?.id;
                const isHovered = section.id === hoveredSectionId;
                const fillHex = ZONE_COLORS[idx % ZONE_COLORS.length]!;
                return (
                  <g
                    key={section.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Khu ${section.name}, giá ${formatCurrency(section.ticketType.priceVnd)}, còn ${section.availableSeats} ghế`}
                    onClick={() => setSelectedSectionId(section.id)}
                    onMouseEnter={() => setHoveredSectionId(section.id)}
                    onMouseLeave={() => setHoveredSectionId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSectionId(section.id);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={inset}
                      y={rowY}
                      width={w}
                      height={boxH}
                      rx="10"
                      fill={isSelected || isHovered ? fillHex : '#F5F1EA'}
                      fillOpacity={isSelected ? 0.92 : isHovered ? 0.65 : 1}
                      stroke={isSelected || isHovered ? '#121110' : fillHex}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      x={inset + 16}
                      y={rowY + boxH / 2 + 4}
                      fill={isSelected || isHovered ? '#FFFFFF' : '#121110'}
                      fontSize="12"
                      fontFamily="monospace"
                      fontWeight="700"
                    >
                      {formatSectionLabel(section)}
                    </text>
                    <text
                      x={inset + w - 16}
                      y={rowY + boxH / 2 + 4}
                      textAnchor="end"
                      fill={isSelected || isHovered ? '#E9FF5B' : '#5B5650'}
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight="700"
                    >
                      {formatCurrency(section.ticketType.priceVnd)} ({section.availableSeats}/
                      {section.totalSeats})
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Zone buttons list for crisp mobile accessibility */}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {event.sections.map((section, idx) => {
                const selected = section.id === activeSection?.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => setSelectedSectionId(section.id)}
                    onMouseEnter={() => setHoveredSectionId(section.id)}
                    onMouseLeave={() => setHoveredSectionId(null)}
                    aria-pressed={selected}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors',
                      selected
                        ? 'border-ink bg-highlight text-ink'
                        : 'border-ink/15 bg-paper text-ink hover:border-ink/50',
                    )}
                  >
                    <div className="min-w-0">
                      <span className="flex items-center gap-2 font-mono text-xs font-bold uppercase">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: ZONE_COLORS[idx % ZONE_COLORS.length] }}
                        />
                        {section.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-ink-soft">
                        Còn {section.availableSeats}/{section.totalSeats} ghế
                      </span>
                    </div>
                    <strong className="shrink-0 font-mono text-xs font-bold">
                      {formatCurrency(section.ticketType.priceVnd)}
                    </strong>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preserve real saved venue LayoutCanvas when configured */}
          {event.seatMapLayout && (
            <Card>
              <h3 className="mb-4 font-display text-xl font-semibold">
                Mặt bằng chi tiết sân khấu
              </h3>
              <LayoutCanvas design={event.seatMapLayout} />
              <p className="mt-3 text-xs text-ink-soft">
                Trạng thái từng ghế trống được khóa theo thời gian thực ở bước chọn ghế.
              </p>
            </Card>
          )}
        </div>

        {/* Right 6 cols: Live Concert Ticket Preview syncing with hovered/selected zone */}
        <div className="space-y-4 lg:sticky lg:top-24 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="ds-mono inline-flex items-center gap-1.5 text-accent">
              <Sparkles className="size-3.5" /> VÉ PREVIEW THEO KHU GHẾ ĐANG CHỌN
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TICKET_TEMPLATE_LIST.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTicketVariant(tpl.id)}
                  className={cn(
                    'rounded-md border px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors',
                    ticketVariant === tpl.id
                      ? 'border-ink bg-ink text-paper'
                      : 'border-ink/20 bg-paper-2 text-ink hover:bg-highlight',
                  )}
                >
                  {tpl.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <ConcertTicket
            concert={{
              id: event.id,
              slug: event.slug,
              title: event.title,
              artist: event.organization.name,
              category: event.category,
              startsAt: event.startsAt,
              venueName: event.venue.name,
              city: event.city,
              address: event.venue.address,
              coverUrl: posterSrc,
              accentColor: concertAccent,
            }}
            seat={{
              section: previewSection?.name ?? 'GENERAL',
              row: 'A',
              seatCode: previewSection
                ? `${previewSection.name.slice(0, 1).toUpperCase()}08`
                : 'A08',
              gate: 'CỔNG 01',
              tier: previewSection?.ticketType.name ?? 'STANDARD',
              priceVnd: previewSection?.ticketType.priceVnd ?? event.minPriceVnd,
            }}
            variant={ticketVariant}
            interactive
            tearable
          />

          <Card>
            <h3 className="font-display text-xl font-semibold">Chính sách vé</h3>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-ink-soft">
              {event.ticketPolicy}
            </p>
          </Card>
        </div>
      </section>

      {/* Gallery & Artists */}
      {event.galleryUrls.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {event.galleryUrls.map((url, index) => (
            <Image
              unoptimized
              width={1280}
              height={720}
              key={url + index}
              src={url}
              loading="lazy"
              alt={`Ảnh giới thiệu sự kiện ${event.title} #${index + 1}`}
              className="aspect-video w-full rounded-xl border border-ink/15 object-cover"
            />
          ))}
        </div>
      )}

      {event.category === 'MUSIC' && (
        <section>
          <p className="eyebrow mb-2">LINEUP</p>
          <h2 className="mb-5 font-display text-3xl font-semibold">Âm sắc của sự kiện</h2>
          <ArtistCollection query={`eventId=${event.id}`} limit={12} />
        </section>
      )}

      {community && (
        <div className="grid items-start gap-12 lg:grid-cols-[1.25fr_1fr]">
          <ConcertComments eventId={event.id} slug={event.slug} />
          <div className="min-w-0">
            <EventReviews eventId={event.id} slug={event.slug} />
          </div>
        </div>
      )}
      <PerforationDivider code="MORE.SHOWS" label="CONCERT KHÁC" />

      {/* "Concert khác" reusing exact ConcertPosterCard from Section 6.3 */}
      <section>
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">TIẾP NỐI SÂN KHẤU</p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-ink">Concert khác</h2>
          </div>
          <StageLink href="/events" className="text-link">
            Xem tất cả <ArrowUpRight className="size-4" />
          </StageLink>
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {relatedCards.map((card, i) => (
            <ConcertPosterCard key={card.id} item={card} index={i} />
          ))}
        </div>
      </section>

      {/* ── STICKY TICKET-STUB BUY BAR AT BOTTOM ── */}
      {event.status === 'PUBLISHED' && (
        <div className="fixed inset-x-0 bottom-3 z-40 px-3 sm:bottom-4 sm:px-6">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-[14px] border border-ink bg-paper/95 px-4 py-3 shadow-[0_20px_50px_-14px_rgba(18,17,16,0.38)] backdrop-blur-md sm:px-6">
            <div className="min-w-0">
              <span className="ds-mono block text-accent">{formatSectionLabel(activeSection)}</span>
              <span className="block font-mono text-lg font-extrabold text-ink sm:text-xl">
                <span ref={totalDisplayRef}>{formatCurrency(totalVnd)}</span>
              </span>
            </div>

            <div className="flex items-center gap-3">
              {/* Quantity stepper */}
              <div className="inline-flex items-center rounded-lg border border-ink/20 bg-paper-2">
                <button
                  type="button"
                  aria-label="Giảm số lượng vé"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="inline-flex size-9 items-center justify-center text-ink hover:bg-highlight disabled:opacity-40"
                >
                  <Minus className="size-3.5" />
                </button>
                <span className="w-8 text-center font-mono text-xs font-bold text-ink">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Tăng số lượng vé"
                  disabled={quantity >= event.maxTicketsPerOrder}
                  onClick={() => setQuantity((q) => Math.min(event.maxTicketsPerOrder, q + 1))}
                  className="inline-flex size-9 items-center justify-center text-ink hover:bg-highlight disabled:opacity-40"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>

              <Link
                href={`/events/${event.slug}/booking`}
                data-cursor="buy"
                data-cursor-label="CHỌN GHẾ"
                onClick={(e) => flyMiniTicketToNav(e.currentTarget)}
                className="ds-stub-shape inline-flex min-h-11 items-center gap-2 bg-accent px-5 font-mono text-xs font-bold tracking-[0.12em] text-white uppercase no-underline transition-colors hover:bg-ink hover:text-paper"
              >
                <Ticket className="size-4" />
                Chọn ghế
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PublicEventDetail({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ['events', 'detail', slug],
    queryFn: ({ signal }) =>
      apiGet(`/events/${encodeURIComponent(slug)}`, eventDetailSchema, { signal, anonymous: true }),
    retry: false,
  });

  return (
    <div className="stage-container py-6 md:py-10">
      <Button asChild variant="ghost" className="mb-6">
        <Link href="/events">
          <ArrowLeft />
          Tất cả sự kiện
        </Link>
      </Button>
      {query.data ? (
        <EventInformation
          key={query.data.id}
          event={query.data}
          community={['PUBLISHED', 'COMPLETED'].includes(query.data.status)}
        />
      ) : (
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      )}
    </div>
  );
}
