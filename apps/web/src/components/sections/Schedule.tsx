'use client';

import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { gsap, Flip, registerGsapPlugins } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { useQuery } from '@tanstack/react-query';
import { apiGet, eventListSchema } from '@/lib/api-client';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { StageLink } from '@/components/nav/TicketTransition';
import { formatCurrency, cn } from '@/lib/utils';

const showDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function Schedule() {
  const sectionRef = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedMonth, setSelectedMonth] = useState('Tất cả');
  const [selectedCity, setSelectedCity] = useState('Tất cả');
  const [hoveredRow, setHoveredRow] = useState<string | null>(null);

  useSectionTheme(sectionRef, {
    code: 'SEC.06',
    label: 'LỊCH DIỄN',
    navTheme: 'light',
  });

  const [limit, setLimit] = useState(8);
  const concerts = useQuery({
    queryKey: ['events', 'concert-schedule'],
    queryFn: ({ signal }) =>
      apiGet('/events?category=MUSIC&pageSize=50&sort=date', eventListSchema, {
        signal,
        anonymous: true,
      }),
    staleTime: 60000,
  });
  const rows = useMemo(
    () =>
      (concerts.data?.items ?? []).map((event) => {
        const [day, month, year] = showDate.format(new Date(event.startsAt)).split('/');
        return {
          id: event.id,
          slug: event.slug,
          date: `${day}.${month}`,
          month: `Tháng ${month}/${year}`,
          title: event.title,
          city: event.city,
          venue: event.venueName,
          priceVnd: event.minPriceVnd,
          status: event.slug.startsWith('demo-')
            ? 'VÉ DEMO'
            : event.availableSeats === 0
              ? 'HẾT VÉ'
              : event.availableSeats <= 30
                ? 'SẮP CHÁY VÉ'
                : 'MỞ BÁN',
        };
      }),
    [concerts.data],
  );
  const months = ['Tất cả', ...new Set(rows.map((row) => row.month))];
  const cities = ['Tất cả', ...new Set(rows.map((row) => row.city))];
  const filtered = rows.filter(
    (row) =>
      (selectedMonth === 'Tất cả' || row.month === selectedMonth) &&
      (selectedCity === 'Tất cả' || row.city === selectedCity),
  );

  const animateFilter = (applyChange: () => void) => {
    setLimit(8);
    registerGsapPlugins();
    if (!boardRef.current || prefersReducedMotion()) {
      applyChange();
      return;
    }
    const items = boardRef.current.querySelectorAll('[data-flap-row]');
    const state = Flip.getState(items);
    applyChange();
    requestAnimationFrame(() => {
      if (!boardRef.current) return;
      Flip.from(state, {
        targets: boardRef.current.querySelectorAll('[data-flap-row]'),
        duration: 0.55,
        ease: 'expo.out',
        stagger: 0.04,
        absolute: false,
        onEnter: (els) =>
          gsap.fromTo(els, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.4 }),
      });
    });
  };

  return (
    <section
      ref={sectionRef}
      id="schedule"
      className="ds-defer-section relative z-10 bg-paper-2 py-24 sm:py-28"
    >
      <div className="stage-container">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow">SEC.06 · LỊCH CONCERT</p>
            <SplitReveal
              as="h2"
              text="Lịch Diễn Toàn Quốc"
              className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl"
            />
          </div>

          {/* Month & City Filters animated via GSAP Flip */}
          <div className="flex flex-wrap gap-4">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Lọc theo tháng"
            >
              {months.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => animateFilter(() => setSelectedMonth(m))}
                  aria-pressed={selectedMonth === m}
                  className={cn(
                    'min-h-9 rounded-lg border px-3 font-mono text-[11px] font-semibold uppercase transition-colors',
                    selectedMonth === m
                      ? 'border-ink bg-ink text-paper'
                      : 'border-ink/15 bg-paper text-ink hover:bg-highlight',
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Lọc theo thành phố"
            >
              {cities.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => animateFilter(() => setSelectedCity(c))}
                  aria-pressed={selectedCity === c}
                  className={cn(
                    'min-h-9 rounded-lg border px-3 font-mono text-[11px] font-semibold uppercase transition-colors',
                    selectedCity === c
                      ? 'border-accent bg-accent text-white'
                      : 'border-ink/15 bg-paper text-ink hover:bg-highlight',
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Split-Flap Mechanical Departure Board */}
        <div className="overflow-hidden rounded-[18px] border border-ink/25 bg-ink text-paper shadow-[0_24px_60px_-28px_rgba(18,17,16,0.35)]">
          {/* Column headers */}
          <div className="hidden grid-cols-12 gap-3 border-b border-paper/15 px-6 py-3.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-paper/60 uppercase md:grid">
            <span className="col-span-2">NGÀY DIỄN</span>
            <span className="col-span-2">THÀNH PHỐ</span>
            <span className="col-span-4">CHƯƠNG TRÌNH</span>
            <span className="col-span-2">ĐỊA ĐIỂM</span>
            <span className="col-span-2 text-right">TRẠNG THÁI</span>
          </div>

          <div ref={boardRef} className="divide-y divide-paper/10">
            {filtered.length === 0 ? (
              <div className="px-6 py-12 text-center font-mono text-sm text-paper/70">
                {concerts.isPending ? (
                  'Đang tải lịch diễn…'
                ) : concerts.isError ? (
                  <button type="button" onClick={() => concerts.refetch()}>
                    Tải lại lịch diễn
                  </button>
                ) : (
                  'Không có lịch diễn phù hợp với bộ lọc.'
                )}
              </div>
            ) : (
              filtered.slice(0, limit).map((row) => {
                const flipped = hoveredRow === row.id;
                return (
                  <StageLink
                    key={row.id}
                    href={`/events/${row.slug}`}
                    data-flap-row
                    data-flip-id={row.id}
                    data-cursor="buy"
                    data-cursor-label="ĐẶT VÉ"
                    onMouseEnter={() => setHoveredRow(row.id)}
                    onMouseLeave={() => setHoveredRow(null)}
                    className="group grid grid-cols-1 items-center gap-2 px-5 py-4 text-paper no-underline transition-colors hover:bg-paper/8 md:grid-cols-12 md:gap-3 md:px-6"
                  >
                    {/* Split-flap date tiles */}
                    <div className="flex items-center gap-1 md:col-span-2">
                      {row.date.split('').map((ch, i) => (
                        <span
                          key={i}
                          className={cn(
                            'inline-flex h-7 min-w-[18px] items-center justify-center rounded-[3px] border border-paper/15 bg-[#1D1B1A] px-0.5 font-mono text-xs font-bold tracking-wider transition-transform duration-300',
                            ch === '.' && 'border-transparent bg-transparent min-w-[6px]',
                            flipped && 'motion-safe:[transform:rotateX(360deg)] text-highlight',
                          )}
                          style={{ transitionDelay: `${i * 22}ms` }}
                        >
                          {ch}
                        </span>
                      ))}
                    </div>

                    <div className="font-mono text-xs font-semibold tracking-[0.12em] text-highlight uppercase md:col-span-2">
                      {row.city}
                    </div>

                    <div className="md:col-span-4">
                      <span className="block font-display text-xl font-semibold text-paper transition-colors group-hover:text-highlight">
                        {row.title}
                      </span>
                      <span className="font-mono text-[10px] text-paper/60">
                        TỪ {formatCurrency(row.priceVnd)}
                      </span>
                    </div>

                    <div className="text-xs text-paper/75 md:col-span-2">{row.venue}</div>

                    <div className="flex items-center justify-between gap-2 md:col-span-2 md:justify-end">
                      <span
                        className={cn(
                          'rounded px-2.5 py-1 font-mono text-[10px] font-bold tracking-[0.12em] uppercase',
                          row.status === 'SẮP CHÁY VÉ'
                            ? 'bg-accent text-white'
                            : row.status === 'MỞ BÁN'
                              ? 'bg-highlight text-ink'
                              : 'border border-paper/30 text-paper',
                        )}
                      >
                        {row.status}
                      </span>
                      <ArrowUpRight className="size-4 text-paper/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-highlight" />
                    </div>
                  </StageLink>
                );
              })
            )}
          </div>
        </div>
        {filtered.length > limit && (
          <button type="button" className="mt-6 text-link" onClick={() => setLimit(limit + 8)}>
            Xem thêm lịch diễn ({filtered.length - limit})
          </button>
        )}
      </div>
    </section>
  );
}
