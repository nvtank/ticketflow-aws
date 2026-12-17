'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import { MapPin, X, Clock3, Ticket } from 'lucide-react';
import type { EventDetail } from '@/lib/events';
import type { BookingData } from '@/lib/booking';
import { formatCurrency } from '@/lib/utils';
import { Wordmark } from '@/components/layout/brand';
import styles from './booking-ticket.module.css';

type Seat = BookingData['seats'][number];

const localTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const localDate = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const fallbackCover = '/stage/floor.webp';

interface BookingTicketProps {
  event: EventDetail;
  seats: Seat[];
  limit: number;
  held: boolean;
  onRemove?: (id: string) => void;
  children: ReactNode;
}

// A selection is a preview only. Admission codes belong to issued tickets.
export function BookingTicket({
  event,
  seats,
  limit,
  held,
  onRemove,
  children,
}: BookingTicketProps) {
  const [failedCover, setFailedCover] = useState<string>();
  const cover = event.coverUrl && event.coverUrl !== failedCover ? event.coverUrl : fallbackCover;
  const startsAt = new Date(event.startsAt);
  const [title, ...subtitle] = event.title.split(' · ');
  const total = seats.reduce((sum, seat) => sum + seat.priceVnd, 0);
  const sections = new Map(event.sections.map((section) => [section.id, section]));
  return (
    <aside aria-label="Vé xem trước" className={styles.rail}>
      <div className={styles.pass}>
        <div className={styles.top}>
          <div className={styles.art}>
            <div className={styles.cover}>
              <Image unoptimized fill src={cover} alt="" onError={() => setFailedCover(cover)} />
            </div>
            <Wordmark />
            <time dateTime={event.startsAt}>
              <strong>{localTime.format(startsAt)}</strong>
              {localDate.format(startsAt)}
            </time>
          </div>
          <div className={styles.show}>
            <h2 aria-label={event.title}>
              {title}
              {subtitle.length > 0 && <span>{subtitle.join(' · ')}</span>}
            </h2>
            <p>
              <MapPin size={15} aria-hidden />
              {event.venue.name}
            </p>
          </div>
        </div>
        <div className={styles.stub}>
          <div className={styles.row}>
            <h3>{held ? 'Ghế bạn đang giữ' : 'Lựa chọn của bạn'}</h3>
            <span className={styles.count} title={'Tối đa ' + limit + ' vé mỗi lượt'}>
              <Ticket size={15} aria-hidden />
              {seats.length} / {limit}
            </span>
          </div>
          {seats.length ? (
            <ul className={styles.list}>
              {seats.map((seat) => {
                const section = sections.get(seat.sectionId);
                return (
                  <li key={seat.id}>
                    <b className={styles.code}>
                      <span className="sr-only">Ghế </span>
                      {seat.code}
                    </b>
                    <span>{section?.name || section?.ticketType.name || 'Ghế'}</span>
                    <strong>{formatCurrency(seat.priceVnd)}</strong>
                    {onRemove && (
                      <button
                        type="button"
                        aria-label={'Bỏ ghế ' + seat.code}
                        onClick={() => onRemove(seat.id)}
                      >
                        <X size={15} aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.empty}>Chọn tối đa {limit} ghế còn trống trên sơ đồ.</p>
          )}
          <div className={styles.total} aria-live="polite" aria-atomic="true">
            <span>
              Tổng tiền <span className="sr-only">cho {seats.length} vé</span>
            </span>
            <strong key={total}>{formatCurrency(total)}</strong>
          </div>
          <div className={styles.actions}>
            {!held && (
              <p className={styles.note}>
                <Clock3 size={15} aria-hidden />
                Sau khi giữ ghế, bạn có tối đa 5 phút để thanh toán. Tạo đơn không gia hạn thời gian
                này.
              </p>
            )}
            {children}
          </div>
        </div>
      </div>
    </aside>
  );
}
