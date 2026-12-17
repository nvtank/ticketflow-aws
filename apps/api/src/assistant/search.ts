import type { DatabaseService } from '../database/database.service';
import { isAvailable } from '../events/event-record';
import { upcomingArtistEvents } from '../discovery/discovery.service';

export const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');

const normalizeName = (value: string) =>
  fold(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function matchArtist(
  artists: { id: string; name: string; slug: string }[],
  query: string,
  artist?: string | null,
) {
  const phrase = ' ' + normalizeName(query) + ' ';
  const extracted = normalizeName(artist ?? '');
  const exact = artists.find(
    (a) => normalizeName(a.name) === extracted || normalizeName(a.slug) === extracted,
  );
  if (exact) return exact;
  const matches = artists
    .filter((a) =>
      [a.name, a.slug].some((value) => {
        const key = normalizeName(value);
        return key.length >= 3 && key !== 'den' && phrase.includes(' ' + key + ' ');
      }),
    )
    .sort((a, b) => b.name.length - a.name.length);
  if (matches.length) return matches[0];
  if (!extracted) return;
  const partial = artists.filter((a) =>
    (' ' + normalizeName(a.name) + ' ').includes(' ' + extracted + ' '),
  );
  if (partial.length === 1) return partial[0];
}

export async function artistSchedule(db: DatabaseService, artistId: string) {
  return db.event.findMany({
    ...upcomingArtistEvents(artistId),
    select: {
      title: true,
      slug: true,
      startsAt: true,
      coverUrl: true,
      venue: { select: { name: true, city: true } },
    },
  });
}
export function preferences(q: string) {
  const n = q.match(/\b(\d+|mot|hai|ba|bon|nam|sau)\s*(?:nguoi|ve|ghe)\b/)?.[1];
  const count = n
    ? Number(n) || ['', 'mot', 'hai', 'ba', 'bon', 'nam', 'sau'].indexOf(n)
    : /ban gai|ban trai|nguoi yeu|hen ho|cap doi/.test(q)
      ? 2
      : 1;
  const money = q.match(/(\d+(?:[.,]\d+)?)\s*(trieu|tr|k|nghin|ngan)\b/);
  const raw = q.match(/\b(?:\d{1,3}(?:[., ]\d{3}){2}|\d{5,9})\b/);
  const budget = money
    ? Math.round(Number(money[1]!.replace(',', '.')) * (money[2]!.startsWith('tr') ? 1e6 : 1000))
    : raw
      ? Number(raw[0].replace(/\D/g, ''))
      : Infinity;
  const city = /sai gon|hcm|ho chi minh/.test(q)
    ? 'ho chi minh'
    : q.match(/ha noi|da nang|da lat|hai phong|can tho|hue|nha trang/)?.[0];
  return { city, count, budget: budget * (/moi (ve|nguoi)|\/(ve|nguoi)/.test(q) ? count : 1) };
}
export async function recommend(
  db: DatabaseService,
  q: string,
  filters?: {
    city?: string | null;
    count?: number | null;
    budget?: number | null;
    genre?: string | null;
    artistId?: string;
    eventTitle?: string | null;
  },
) {
  const now = new Date();
  const local = preferences(q);
  const count = filters?.count ?? local.count;
  const budget = Math.min(local.budget, filters?.budget ?? Infinity);
  const city =
    local.city ?? (filters?.city ? fold(filters.city).replace(/^tp\.?\s+/, '') : undefined);
  if (!Number.isSafeInteger(count) || count < 1 || count > 100) return [];
  const events = await db.event.findMany({
    where: {
      status: 'PUBLISHED',
      ...(filters?.artistId ? { artists: { some: { artistId: filters.artistId } } } : {}),
      organization: { status: 'APPROVED' },
      salesStartAt: { lte: now },
      salesEndAt: { gt: now },
      startsAt: { gt: now },
      maxTicketsPerOrder: { gte: count },
    },
    orderBy: { startsAt: 'asc' },
    select: {
      id: true,
      title: true,
      description: true,
      slug: true,
      coverUrl: true,
      waitingRoomEnabled: true,
      startsAt: true,
      venue: { select: { city: true, name: true } },
    },
  });
  const title = normalizeName(filters?.eventTitle ?? '');
  const chill = /chill|nhe nhang|lang man|ballad/.test(q + ' ' + fold(filters?.genre ?? ''));
  const candidates = events
    .filter(
      (e) =>
        (!city || fold(e.venue.city).includes(city)) &&
        (!title || normalizeName(e.title + ' ' + e.slug).includes(title)),
    )
    .map((e) => ({
      ...e,
      vibe: chill && /piano|ballad|tinh ca|guitar moc|acoustic|chill/.test(fold(e.description)),
    }))
    .sort((a, b) => Number(b.vibe) - Number(a.vibe));
  const cards = [];
  for (const e of candidates.slice(0, 20)) {
    const sections = await db.eventSection.findMany({
      where: {
        eventId: e.id,
        ticketType: { priceVnd: { lte: Math.min(2147483647, Math.floor(budget / count)) } },
      },
      orderBy: { ticketType: { priceVnd: 'asc' } },
      select: {
        name: true,
        ticketType: { select: { priceVnd: true } },
        seats: {
          orderBy: [{ rowLabel: 'asc' }, { columnNumber: 'asc' }],
          select: {
            id: true,
            code: true,
            status: true,
            rowLabel: true,
            columnNumber: true,
            hold: { select: { releasedAt: true, expiresAt: true } },
          },
        },
      },
    });
    for (const section of sections) {
      const seats = section.seats.map((s) => ({
        id: s.id,
        code: s.code,
        row: s.rowLabel,
        col: s.columnNumber,
        free: isAvailable(s, now),
      }));
      const index = seats.findIndex(
        (s, i) =>
          i + count <= seats.length &&
          seats
            .slice(i, i + count)
            .every((x, j) => x.free && x.row === s.row && x.col === s.col + j),
      );
      if (index < 0) continue;
      const chosen = seats.slice(index, index + count);
      cards.push({
        id: e.id,
        waitingRoomEnabled: e.waitingRoomEnabled,
        slug: e.slug,
        title: e.title,
        cover: e.coverUrl,
        city: e.venue.city,
        venue: e.venue.name,
        date: e.startsAt,
        section: section.name,
        price: section.ticketType.priceVnd,
        total: section.ticketType.priceVnd * count,
        chosen: chosen.map((s) => s.code),
        seats,
        initialRow: chosen[0]!.row,
        description: e.description.slice(0, 160),
      });
      break;
    }
    if (cards.length === 3) break;
  }
  return cards;
}
