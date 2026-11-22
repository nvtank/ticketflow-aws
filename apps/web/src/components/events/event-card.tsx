'use client';

import Link from 'next/link';
import { AudioLines } from 'lucide-react';
import type { z } from 'zod';
import type { eventListSchema } from '@/lib/api-client';
import { categoryLabel } from '@/lib/events';
import { getConcertPortrait } from '@/lib/images';
import { resolveConcertAccent } from '@/lib/colors';
import { ConcertPosterCard } from '@/components/sections/ConcertPosterCard';

type Event = z.infer<typeof eventListSchema>['items'][number];

export function EventCard({ event, index = 0 }: { event: Event; index?: number }) {
  const portrait = getConcertPortrait(event.slug, index);
  const accentColor = resolveConcertAccent({
    coverUrl: event.coverUrl,
    slug: event.slug,
    title: event.title,
  });

  return (
    <ConcertPosterCard
      index={index}
      item={{
        id: event.id,
        slug: event.slug,
        title: event.title,
        subtitle: categoryLabel[event.category] ?? event.category,
        city: event.city,
        venueName: event.venueName,
        startsAt: event.startsAt,
        minPriceVnd: event.minPriceVnd,
        availableSeats: event.availableSeats,
        statusTag:
          event.availableSeats === 0
            ? 'HẾT VÉ'
            : event.availableSeats <= 30
              ? 'SẮP CHÁY VÉ'
              : 'CÒN VÉ',
        coverSrc: event.coverUrl || portrait.src,
        blurDataURL: portrait.blurDataURL,
        posterMeta: portrait,
        accentColor,
        href: `/events/${event.slug}`,
      }}
      className="h-full"
    />
  );
}

export function EventGrid({ events }: { events: Event[] }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {events.map((event, idx) => (
        <EventCard key={event.id} event={event} index={idx} />
      ))}
    </div>
  );
}

export function EventEmptyHint() {
  return (
    <div className="flex gap-3 rounded-2xl border border-dashed border-ink/25 bg-paper-2 p-6 text-sm text-ink">
      <AudioLines className="size-5 shrink-0 text-accent" />
      <p>
        Lịch diễn sẽ xuất hiện tại đây khi có sự kiện được công bố. Khám phá{' '}
        <Link href="/events" className="font-semibold text-accent underline">
          các sự kiện khác
        </Link>{' '}
        trong lúc chờ nhé.
      </p>
    </div>
  );
}
