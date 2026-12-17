'use client';

import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import Image from 'next/image';
import {
  ArrowUpRight,
  MapPin,
  Search,
  Ticket,
  ArrowLeft,
  ArrowRight,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiGet, eventListSchema } from '@/lib/api-client';
import { formatCurrency } from '@/lib/utils';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { StageLink } from '@/components/nav/TicketTransition';
import { scrollToTarget } from '@/lib/lenis';
import { zones, useSeatPreview } from './seat-preview';
import styles from './live.module.css';

const date = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const time = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function BoxOffice() {
  const ref = useRef<HTMLElement>(null);
  useSectionTheme(ref, { code: 'VÉ', label: 'SẮP DIỄN', navTheme: 'light' });
  const [query, setQuery] = useState('');
  const [music, setMusic] = useState(false);
  const [highlight, setHighlight] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), pageSize: '4', sort: 'date' });
  if (query) params.set('q', query);
  if (music) params.set('category', 'MUSIC');
  const shows = useQuery({
    queryKey: ['events', 'box-office', params.toString()],
    queryFn: ({ signal }) =>
      apiGet(`/events?${params}`, eventListSchema, { signal, anonymous: true }),
    staleTime: 30000,
  });
  const active = shows.data?.items.find((item) => item.id === highlight) ?? shows.data?.items[0];
  const pages = shows.data?.pagination.totalPages ?? 1;
  return (
    <section ref={ref} className={styles.office} id="box-office">
      <div className={styles.officeGrid}>
        <div>
          <span className={styles.kicker}>
            <Ticket size={19} /> Phòng vé
          </span>
          <h2>
            Sắp
            <br />
            <em>diễn.</em>
          </h2>
          <StageLink href="/events">
            Tất cả sự kiện <ArrowUpRight size={19} />
          </StageLink>
        </div>
        <div className={styles.strips}>
          <form
            className={styles.filters}
            role="search"
            onReset={() => {
              setPage(1);
              setMusic(false);
              setQuery('');
            }}
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setQuery(String(new FormData(e.currentTarget).get('q')).trim());
            }}
          >
            <div>
              <input
                type="search"
                aria-label="Tìm sự kiện"
                name="q"
                maxLength={120}
                placeholder="Tìm sự kiện hoặc nghệ sĩ"
                onChange={(e) => {
                  if (!e.target.value) {
                    setQuery('');
                    setPage(1);
                  }
                }}
              />
              <button aria-label="Tìm kiếm">
                <Search size={19} />
              </button>
            </div>
            <button
              type="button"
              aria-pressed={music}
              onClick={() => {
                setPage(1);
                setMusic(!music);
              }}
            >
              <SlidersHorizontal size={16} /> Chỉ concert
            </button>
            {(music || query) && <button type="reset">Đặt lại</button>}
          </form>
          <div role="status" className="sr-only">
            {shows.data ? `${shows.data.pagination.total} sự kiện` : ''}
          </div>
          {shows.isPending ? (
            <p role="status">Đang tải lịch diễn…</p>
          ) : shows.isError ? (
            <button onClick={() => shows.refetch()}>Tải lại lịch diễn</button>
          ) : !shows.data.items.length ? (
            <p>Không tìm thấy sự kiện phù hợp.</p>
          ) : (
            shows.data.items.map((show) => {
              const start = new Date(show.startsAt);
              return (
                <StageLink
                  data-active={active === show}
                  onFocus={() => setHighlight(show.id)}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHighlight(show.id);
                  }}
                  className={styles.strip}
                  key={show.id}
                  href={`/events/${show.slug}`}
                >
                  <time dateTime={show.startsAt}>
                    <strong>{date.format(start)}</strong>
                    {time.format(start)}
                  </time>
                  <div className={styles.cover}>
                    <Image src={show.coverUrl || '/stage/violet.webp'} alt="" fill unoptimized />
                  </div>
                  <div className={styles.details}>
                    <h3>{show.title.replace(/ · Demo$/, '')}</h3>
                    <span>
                      <MapPin size={15} />
                      {show.city}
                      {show.slug.startsWith('demo-') ? ' · Demo' : ''}
                    </span>
                  </div>
                  <div className={styles.price}>
                    {show.availableSeats ? (
                      <>
                        Từ <b>{formatCurrency(show.minPriceVnd)}</b>
                      </>
                    ) : (
                      'Hết vé'
                    )}
                  </div>
                  <i>
                    <ArrowUpRight aria-hidden="true" />
                  </i>
                </StageLink>
              );
            })
          )}
          {shows.data && shows.data.pagination.totalPages > 1 && (
            <div className={styles.pager}>
              <button
                aria-label="Trang trước"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                <ArrowLeft size={18} />
              </button>
              <span>
                {String(page).padStart(2, '0')} / {String(pages).padStart(2, '0')}
              </span>
              <div aria-hidden="true">
                <i style={{ transform: 'scaleX(' + page / pages + ')' }} />
              </div>
              <button
                aria-label="Trang sau"
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                <ArrowRight size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// Concentric seating banks share one focal point, just above the stage.
function bank(radius: number, halfAngle: number) {
  const dx = Math.sin(halfAngle) * radius;
  const y = Math.cos(halfAngle) * radius - 65;
  return (
    'M ' + (230 - dx) + ' ' + y + ' A ' + radius + ' ' + radius + ' 0 0 0 ' + (230 + dx) + ' ' + y
  );
}

export function SeatViews() {
  const { zone, select } = useSeatPreview();
  const ref = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState<typeof zone | null>(null);
  const [zoom, setZoom] = useState(false);
  const current = preview ?? zone;
  const pick = (z: typeof zone) => {
    select(z);
    setPreview(null);
    setZoom(false);
  };
  useSectionTheme(ref, { code: 'POV', label: 'GÓC NHÌN', navTheme: 'dark' });
  return (
    <section ref={ref} className={styles.views} id="seat-views">
      <div className={styles.preview}>
        <div className={styles.console}>
          <span className={styles.kicker}>
            <span /> Góc nhìn từ ghế
          </span>
          <h2>
            Bạn ngồi <em>đâu?</em>
          </h2>
          <svg
            viewBox="0 0 460 250"
            className={styles.arena}
            aria-hidden="true"
            onPointerLeave={() => setPreview(null)}
          >
            <path d="M136 8H324L308 42Q230 56 152 42Z" fill="#fff1" stroke="#fff5" />
            <text
              x="230"
              y="32"
              fill="currentColor"
              textAnchor="middle"
              fontSize="12"
              letterSpacing="3"
            >
              SÂN KHẤU
            </text>
            {zones.map((z, i) => {
              const r = 155 + i * 61,
                angle = 0.74 + i * 0.059;
              return (
                <g
                  key={z.img}
                  data-zone={z === current}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setPreview(z);
                  }}
                  onClick={() => pick(z)}
                >
                  <path
                    d={bank(r, angle)}
                    fill="none"
                    strokeWidth="51"
                    stroke="currentColor"
                    opacity=".12"
                  />
                  {[0, 1, 2, 3].map((row) => (
                    <path
                      key={row}
                      d={bank(r - 16.5 + 11 * row, angle - 0.022)}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray="0.1 10.4"
                    />
                  ))}
                  <path d={bank(r, angle)} fill="none" strokeWidth="58" stroke="transparent" />
                </g>
              );
            })}
          </svg>
          <div
            className={styles.positions}
            role="group"
            aria-label="Chọn góc nhìn minh họa"
            onMouseLeave={() => setPreview(null)}
          >
            {zones.map((z, i) => (
              <button
                key={z.img}
                aria-label={'Xem từ khu ' + z.name}
                aria-pressed={zone === z}
                data-preview={current === z}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setPreview(z);
                }}
                onFocus={() => setPreview(z)}
                onBlur={() => setPreview(null)}
                onClick={() => pick(z)}
              >
                <span>0{i + 1}</span>
                {z.name}
                <b>{z.seatCode}</b>
              </button>
            ))}
          </div>
        </div>
        <figure
          className={styles.photo}
          data-zoom={zoom}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse') return;
            const rect = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty(
              '--mx',
              (100 * (e.clientX - rect.left)) / rect.width + '%',
            );
            e.currentTarget.style.setProperty(
              '--my',
              (100 * (e.clientY - rect.top)) / rect.height + '%',
            );
          }}
          onPointerLeave={(e) => {
            e.currentTarget.style.removeProperty('--mx');
            e.currentTarget.style.removeProperty('--my');
          }}
        >
          <div className={styles.lens}>
            <Image
              key={current.img}
              src={'/stage/' + current.img + '.webp'}
              fill
              unoptimized
              alt={'Góc nhìn minh họa từ khu ' + current.name}
            />
          </div>
          <div className={styles.finder}>
            <span>POV &nbsp; / &nbsp; {current.seatCode}</span>
            <button
              type="button"
              aria-pressed={zoom}
              onClick={() => setZoom(!zoom)}
              aria-label={zoom ? 'Thu nhỏ' : 'Phóng to góc nhìn'}
            >
              {zoom ? <ZoomOut /> : <ZoomIn />}
            </button>
          </div>
          <figcaption aria-live="polite">
            <div key={current.img}>
              <span className={styles.kicker}>Ảnh minh họa &nbsp; · &nbsp; {current.gate}</span>
              <h3>{current.name}</h3>
              <p>{current.text}</p>
            </div>
            <button
              className="story-button"
              onClick={() => {
                pick(current);
                scrollToTarget('#ticket-showcase', 0);
              }}
            >
              Thử vé ghế {current.seatCode} <Ticket size={20} />
            </button>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
