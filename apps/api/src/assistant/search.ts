import type { DatabaseService } from '../database/database.service';
import { isAvailable } from '../events/event-record';
import { upcomingArtistEvents } from '../discovery/discovery.service';

export const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');

export const normalizeName = (value: string) =>
  fold(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// Match names independently of accent, punctuation and the position of "concert".
// Generic words alone never identify a particular show.
const generic = new Set(
  'toi minh ban tao cho em anh chi muon can giup voi nhe xin la va o tai di ve cua tim mua dat xem doi thanh lay them chon hang doi gia bao nhieu mot hai ba bon nam sau bay tam chin muoi nguoi cho ghe gia lien nhau gan re hon duoi tren khong qua tong vip standard con co nao ngay lan truoc nay do khac moi nhac dem dien show concert event su kien live tour music fest festival demo da nang noi ha minh ho chi thanh pho trung tam tp phong hang doi tri thu so ngay choi cua mua gia cuoi tuan thoai khach muon binh luan danh gia luc khi moi giup thoi cung them re it nhat yeu thich thi sinh vien'.split(
    ' ',
  ),
);
function keywords(text: string) {
  return normalizeName(text)
    .split(' ')
    .filter((t) => t.length > 1 && !generic.has(t) && !/^\d+$/.test(t));
}
export function namedEvents<T extends { title: string; slug: string }>(
  events: T[],
  question: string,
): T[] {
  const q = ' ' + normalizeName(question) + ' ';
  const exact = events.filter((e) =>
    [e.title, e.slug].some(
      (value) => keywords(value).length && q.includes(' ' + normalizeName(value) + ' '),
    ),
  );
  if (exact.length) return exact;
  const terms = new Set(keywords(question));
  const ranked = events.map((event) => {
    const common = keywords(event.title).filter((term) => terms.has(term));
    const score = common.reduce((sum, word) => sum + word.length, 0);
    return { event, score };
  });
  const best = ranked.reduce((max, row) => Math.max(max, row.score), 0);
  return best >= 3 ? ranked.filter((r) => r.score === best).map((r) => r.event) : [];
}

export function titleMatches(event: { title: string; slug: string }, title: string) {
  const name = ' ' + normalizeName(event.title + ' ' + event.slug) + ' ';
  const terms = normalizeName(title)
    .split(' ')
    .filter((t) => !['concert', 'show', 'event'].includes(t));
  return (
    name.includes(' ' + normalizeName(title) + ' ') ||
    (terms.length > 0 && terms.every((term) => name.includes(' ' + term + ' ')))
  );
}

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
export function quantity(q: string) {
  const words = ['khong', 'mot', 'hai', 'ba', 'bon', 'nam', 'sau', 'bay', 'tam', 'chin', 'muoi'];
  const n = [
    ...q.matchAll(
      /\b(\d{1,4}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s*(?:cai |tam |chiec )?(?:nguoi|ve|ghe|cho ngoi|tickets?)\b/g,
    ),
  ].at(-1)?.[1];
  if (n) return /^\d/.test(n) ? Number(n) : words.indexOf(n);
  if (/ban gai|ban trai|nguoi yeu|hen ho|cap doi|di doi/.test(q)) return 2;
}
export function preferences(q: string, defaultCount = 1) {
  const count = quantity(q) ?? defaultCount;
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
    section?: string;
    eventIds?: string[];
  },
) {
  const now = new Date();
  const local = preferences(q, filters?.count ?? 1);
  const count = filters?.count ?? local.count;
  const budget = Math.min(local.budget, filters?.budget ?? Infinity);
  const city =
    local.city ?? (filters?.city ? fold(filters.city).replace(/^tp\.?\s+/, '') : undefined);
  if (!Number.isSafeInteger(count) || count < 1 || count > 100) return [];
  const events = await db.event.findMany({
    where: {
      status: 'PUBLISHED',
      ...(filters?.eventIds ? { id: { in: filters.eventIds } } : {}),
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
      (e) => (!city || fold(e.venue.city).includes(city)) && (!title || titleMatches(e, title)),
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
        ticketType: { select: { priceVnd: true, name: true } },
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
      if (
        filters?.section &&
        !normalizeName(section.name + ' ' + (section.ticketType.name ?? ''))
          .split(' ')
          .includes(normalizeName(filters.section))
      )
        continue;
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
