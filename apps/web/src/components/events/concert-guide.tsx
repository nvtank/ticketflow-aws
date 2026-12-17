'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Gift,
  Images,
  MapPin,
  Maximize2,
  MessageCircle,
  Play,
  Star,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { apiGet } from '@/lib/api-client';
import type { EventDetail } from '@/lib/events';
import { QueryNotice } from '@/components/ui/query-notice';
import styles from './concert-guide.module.css';

const caption = z.object({ place: z.string(), title: z.string() });
const mediaSchema = z.union([
  caption.extend({ youtube: z.string().regex(/^[a-zA-Z0-9_-]{11}$/) }),
  caption.extend({
    photo: z.string().regex(/^[a-z0-9-]+$/),
    author: z.string(),
    license: z.enum(['by/4.0', 'by/2.0', 'by-sa/4.0']),
    source: z.string().startsWith('https://commons.wikimedia.org/wiki/File:'),
  }),
]);
const guideSchema = z.object({
  headline: z.string(),
  story: z.string(),
  edition: z.string(),
  color: z.string().regex(/^#[\da-f]{6}$/i),
  print: z.string(),
  media: z.array(mediaSchema).min(1),
});
type Guide = z.infer<typeof guideSchema>;
type Media = z.infer<typeof mediaSchema>;

function preview(item: Media) {
  if ('youtube' in item) return '/catalog/live/' + item.youtube + '.jpg';
  return item.photo === 'bigbang'
    ? '/catalog/artists/bigbang.jpg'
    : '/catalog/live/' + item.photo + '.jpg';
}

function Credit({ item }: { item: Media }) {
  return 'youtube' in item ? (
    <a
      href={'https://www.youtube.com/watch?v=' + item.youtube}
      target="_blank"
      rel="noopener noreferrer"
    >
      Xem trên YouTube <ArrowUpRight size={15} />
    </a>
  ) : (
    <span>
      Ảnh{' '}
      <a href={item.source} target="_blank" rel="noopener noreferrer">
        {item.author}
      </a>{' '}
      ·{' '}
      <a
        href={'https://creativecommons.org/licenses/' + item.license + '/'}
        target="_blank"
        rel="noopener noreferrer"
      >
        CC {item.license.toUpperCase().replace('/', ' ')} <ArrowUpRight size={14} />
      </a>
    </span>
  );
}

function Archive({ guide }: { guide: Guide }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const item = guide.media[index]!;
  function select(i: number) {
    setPlaying(false);
    setIndex((i + guide.media.length) % guide.media.length);
  }
  const video = 'youtube' in item;
  const zoom = () => dialog.current?.showModal();
  const control = (
    <>
      <button aria-label="Tư liệu trước" onClick={() => select(index - 1)}>
        <ArrowLeft size={18} />
      </button>
      <span>
        {String(index + 1).padStart(2, '0')} / {String(guide.media.length).padStart(2, '0')}
      </span>
      <button aria-label="Tư liệu tiếp theo" onClick={() => select(index + 1)}>
        <ArrowRight size={18} />
      </button>
    </>
  );
  return (
    <section id="ky-uc" className={styles.archive}>
      <header>
        <div>
          <p className={styles.kicker}>01 &nbsp; / &nbsp; Ký ức sân khấu</p>
          <h2>{guide.headline}</h2>
        </div>
        <p>{guide.story}</p>
      </header>
      <div className={styles.deck}>
        <div className="min-w-0">
          <div className={styles.screen}>
            {video && playing ? (
              <iframe
                title={item.title}
                src={'https://www.youtube-nocookie.com/embed/' + item.youtube + '?autoplay=1&rel=0'}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            ) : (
              <button
                key={index}
                className={styles.cover}
                aria-label={(video ? 'Phát video ' : 'Phóng to ảnh ') + item.title}
                onClick={() => (video ? setPlaying(true) : zoom())}
              >
                <Image
                  src={preview(item)}
                  alt={item.title + ' · ' + item.place}
                  unoptimized
                  fill
                  className={video ? 'object-cover' : 'object-contain'}
                />
                <span className={styles.play}>
                  {video ? <Play size={27} fill="currentColor" /> : <Maximize2 size={24} />}
                </span>
              </button>
            )}
            {video && !playing && (
              <button className={styles.zoom} onClick={zoom} aria-label="Phóng to ảnh xem trước">
                <Maximize2 size={18} />
              </button>
            )}
          </div>
          <div className={styles.caption} aria-live="polite">
            <div>
              <strong>{item.place}</strong> · {item.title}
            </div>
            <Credit item={item} />
          </div>
        </div>
        <div className="min-w-0">
          <div className={styles.controls}>
            <strong>Ảnh & video</strong>
            {control}
          </div>
          <div className={styles.reel} data-lenis-prevent>
            {guide.media.map((entry, i) => {
              const clip = 'youtube' in entry;
              return (
                <button key={preview(entry)} aria-pressed={i === index} onClick={() => select(i)}>
                  <span className={styles.thumb}>
                    <Image src={preview(entry)} fill unoptimized alt="" className="object-cover" />
                    {clip ? <Play size={15} fill="white" /> : <Images size={16} />}
                  </span>
                  <span>
                    <small>
                      {clip ? 'Video' : 'Ảnh'} · {entry.place}
                    </small>
                    <b>{entry.title}</b>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <dialog
        ref={dialog}
        data-lenis-prevent
        className={styles.lightbox}
        aria-label="Xem ảnh lớn"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') select(index - 1);
          if (e.key === 'ArrowRight') select(index + 1);
        }}
      >
        <div className={styles.controls}>
          <strong>{video ? 'Ảnh xem trước' : 'Ảnh sân khấu'}</strong>
          {control}
          <button aria-label="Đóng ảnh" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <div className="relative h-[65dvh]">
          <Image fill unoptimized src={preview(item)} alt={item.title} className="object-contain" />
        </div>
        <div className={styles.caption}>
          <div>
            {item.place} · {item.title}
          </div>
          <Credit item={item} />
        </div>
      </dialog>
    </section>
  );
}

function GiftDesk({ guide, event }: { guide: Guide; event: EventDetail }) {
  const [back, setBack] = useState(false);
  const time = (value: string, offset = 0) =>
    new Date(Date.parse(value) + offset * 60000).toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
    });
  const date = new Date(event.startsAt).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const venue = event.venue;
  return (
    <section id="qua-tang" className={styles.desk}>
      <button
        className={styles.studio}
        onClick={() => setBack((v) => !v)}
        aria-label="Xoay bình nước"
        aria-pressed={back}
      >
        <span className={styles.kicker}>TF / {guide.edition}</span>
        <span className={styles.bottle}>
          <span className={styles.cap} />
          <span className={styles.flask}>
            <span className={styles.mark} key={String(back)}>
              <span>{back ? 'TICKFLOW' : guide.print}</span>
              <small>{back ? date : guide.edition}</small>
              <svg aria-hidden="true" viewBox="0 0 100 56">
                {Array.from({ length: 22 }, (_, i) => (
                  <path
                    key={i}
                    d={`M-10 ${i * 2} Q25 ${55 - i * 2} 50 ${i * 2 + 7} T110 ${i + 10}`}
                    stroke="currentColor"
                    strokeWidth="1"
                    fill="none"
                  />
                ))}
              </svg>
            </span>
            <small>{event.city}</small>
          </span>
        </span>
        <span className={styles.turn}>↻ &nbsp; Xem mặt {back ? 'trước' : 'sau'}</span>
      </button>
      <div className={styles.gift}>
        <p className={styles.kicker}>02 &nbsp; / &nbsp; Quà tặng mô phỏng</p>
        <h2>Bình nước {guide.edition}</h2>
        <p>
          Thiết kế riêng cho đêm diễn tại {event.city}. Phiên bản 500 ml in tên concert ở mặt trước,
          ngày diễn ở mặt sau.
        </p>
        <dl>
          {Array.from(new Set(event.sections.map((s) => s.ticketType.name))).map((tier) => (
            <div key={tier}>
              <dt>{tier}</dt>
              <dd>
                {tier === 'VIP'
                  ? 'Bình nước, bộ ảnh và dây đeo'
                  : tier === 'Premium'
                    ? 'Bình nước và bộ ảnh'
                    : 'Bình nước'}
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.notice}>
          Mỗi vé demo tương ứng một phần quà minh họa. Không phát quà thực tế.
        </p>
      </div>
      <div className={styles.itinerary}>
        <p className={styles.kicker}>03 &nbsp; / &nbsp; Lịch trình gợi ý</p>
        <p>{date} · Giờ Việt Nam</p>
        <ol>
          <li>
            <time>{time(event.startsAt, -90)}</time>Đến địa điểm
          </li>
          <li>
            <time>{time(event.startsAt, -45)}</time>Kiểm tra vé, tìm ghế
          </li>
          <li>
            <time>{time(event.startsAt)}</time>Bắt đầu đêm diễn
          </li>
          <li>
            <time>{time(event.endsAt)}</time>Kết thúc dự kiến
          </li>
        </ol>
        <a
          href={
            'https://www.google.com/maps/search/?api=1&query=' +
            encodeURIComponent([venue.name, venue.address, venue.city].join(', '))
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          <MapPin size={16} /> {venue.name} <ArrowUpRight size={16} />
        </a>
        <p>
          {venue.address}, {venue.city}
        </p>
      </div>
    </section>
  );
}

export function ConcertGuide({ event }: { event: EventDetail }) {
  const query = useQuery({
    queryKey: ['concert-guide', event.id],
    queryFn: ({ signal }) =>
      apiGet('/events/' + event.id + '/guide', z.object({ guide: guideSchema.nullable() }), {
        anonymous: true,
        signal,
      }),
    retry: 1,
  });
  const guide = query.data?.guide;
  useEffect(() => {
    if (!query.isFetched) return;
    const target = location.hash.slice(1);
    if (!['ky-uc', 'qua-tang', 'comments', 'reviews', 'interactive-zones'].includes(target)) return;
    const frame = requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [query.isFetched]);
  return (
    <div className={styles.guide} style={{ '--edition': guide?.color } as CSSProperties}>
      <nav className={styles.jump} aria-label="Trong đêm diễn">
        {guide && (
          <>
            <a href="#ky-uc">
              <Images />
              Ảnh & video
            </a>
            <a href="#qua-tang">
              <Gift />
              Quà & lịch trình
            </a>
          </>
        )}
        <a href="#interactive-zones">
          <ArrowDown />
          Hạng vé
        </a>
        <a href="#comments">
          <MessageCircle />
          Bình luận
        </a>
        <a href="#reviews">
          <Star />
          Đánh giá
        </a>
      </nav>
      {guide ? (
        <>
          <Archive guide={guide} />
          <GiftDesk guide={guide} event={event} />
        </>
      ) : query.isError ? (
        <QueryNotice pending={false} error={query.error} retry={() => void query.refetch()} />
      ) : null}
    </div>
  );
}
