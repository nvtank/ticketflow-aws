'use client';

import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowUpRight, MapPin, Search, ScanLine, Ticket } from 'lucide-react';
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
  return (
    <section ref={ref} className={styles.office} id="box-office">
      <div className={styles.officeGrid}>
        <div>
          <span className={styles.kicker}>
            <Ticket /> PHÒNG VÉ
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
              Chỉ concert
            </button>
            {(music || query) && (
              <button
                type="reset"
                onClick={() => {
                  setPage(1);
                  setMusic(false);
                  setQuery('');
                }}
              >
                Đặt lại
              </button>
            )}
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
                <StageLink className={styles.strip} key={show.id} href={`/events/${show.slug}`}>
                  <time dateTime={show.startsAt}>
                    <strong>{date.format(start)}</strong>
                    {time.format(start)}
                  </time>
                  <div>
                    <h3>{show.title}</h3>
                    <span>
                      <MapPin size={15} />
                      {show.city}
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
                  <ArrowUpRight aria-hidden="true" />
                </StageLink>
              );
            })
          )}
          {shows.data && shows.data.pagination.totalPages > 1 && (
            <div className={styles.pager}>
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                ← Trước
              </button>
              <span>
                {page} / {shows.data.pagination.totalPages}
              </span>
              <button
                disabled={page >= shows.data.pagination.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Sau →
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function SeatViews() {
  const { zone: current, select } = useSeatPreview();
  const ref = useRef<HTMLElement>(null);
  useSectionTheme(ref, { code: 'POV', label: 'GÓC NHÌN', navTheme: 'dark' });
  return (
    <section ref={ref} className={styles.views} id="seat-views">
      <div className={styles.preview}>
        <div>
          <span className={styles.kicker}>
            <ScanLine /> GÓC NHÌN TỪ GHẾ
          </span>
          <h2>
            Bạn muốn
            <br />
            ngồi <em>đâu?</em>
          </h2>
          <div className={styles.plan} role="group" aria-label="Sơ đồ khu vực">
            <span>SÂN KHẤU</span>
            {zones.map((v, i) => (
              <button
                key={v.img}
                aria-label={`Xem từ khu ${v.name}`}
                aria-pressed={v === current}
                onClick={() => select(v)}
              >
                {Array.from({ length: 2 }, (_, r) => (
                  <span key={r}>
                    {Array.from({ length: 15 + 4 * i }, (_, n) => (
                      <i key={n} />
                    ))}
                  </span>
                ))}
              </button>
            ))}
          </div>
          <div className={styles.positions} role="group" aria-label="Chọn góc nhìn minh họa">
            {zones.map((v, i) => (
              <button key={v.img} aria-pressed={v === current} onClick={() => select(v)}>
                <span>0{i + 1}</span>
                {v.name}
              </button>
            ))}
          </div>
        </div>
        <figure className={styles.photo}>
          <Image
            unoptimized
            key={current.img}
            src={`/stage/${current.img}.webp`}
            fill
            alt={`Minh họa góc nhìn từ khu ${current.name.toLowerCase()}`}
          />
          <small>ẢNH MINH HỌA</small>
          <figcaption aria-live="polite">
            <h3>{current.name}</h3>
            <p>{current.text}</p>
            <button className={styles.buy} onClick={() => scrollToTarget('#ticket-showcase')}>
              Thử vé ghế {current.seatCode} <Ticket size={19} />
            </button>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
