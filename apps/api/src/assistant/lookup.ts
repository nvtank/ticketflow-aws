import { z } from 'zod';
import type { Principal } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import { artistSchedule, fold, matchArtist } from './search';

export const lookupSchema = z
  .object({
    table: z.enum([
      'artists',
      'artistShows',
      'shows',
      'inventory',
      'myTickets',
      'assignedShows',
      'managedShows',
      'paidSales',
      'organizations',
      'userCounts',
    ]),
    name: z.string().trim().min(1).max(180).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    status: z
      .enum([
        'PUBLISHED',
        'DRAFT',
        'REJECTED',
        'PENDING_APPROVAL',
        'CANCELLED',
        'COMPLETED',
        'POSTPONED',
      ])
      .optional(),
    after: z.iso.date().optional(),
    before: z.iso.date().optional(),
    limit: z.number().int().min(1).max(24).optional(),
  })
  .strict();
export type Lookup = z.infer<typeof lookupSchema>;
export function allowedTables(p?: Principal) {
  const role = p?.user.role;
  const tables: Lookup['table'][] = ['artists', 'artistShows', 'shows', 'inventory'];
  if (role === 'CUSTOMER') tables.push('myTickets');
  if (role === 'STAFF') tables.push('assignedShows');
  if (role === 'ADMIN' || role === 'ORGANIZER') tables.push('managedShows', 'paidSales');
  if (role === 'ADMIN') tables.push('organizations', 'userCounts');
  return tables;
}
export const localDate = (date: Date) =>
  date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  });
const showFields = {
  title: true,
  slug: true,
  startsAt: true,
  coverUrl: true,
  venue: { select: { name: true, city: true } },
};
export async function findArtist(db: DatabaseService, question: string, name?: string | null) {
  const artists = await db.artist.findMany({
    where: { isPublished: true },
    select: { id: true, name: true, slug: true },
  });
  return matchArtist(artists, question, name);
}

// The planner supplies filters only. Prisma binds all values and the authenticated
// principal supplies the access scope, including for every follow-up lookup.
export async function lookup(db: DatabaseService, p: Principal | undefined, raw: unknown) {
  const parsed = lookupSchema.safeParse(raw);
  if (!parsed.success || !allowedTables(p).includes(parsed.data.table))
    return { error: 'invalid or unauthorized lookup' };
  const query = parsed.data;
  const { table, name, city } = query;
  const userId = p?.user.id;
  if (!userId && !allowedTables().includes(table)) return { error: 'not permitted' };
  const take = query.limit ?? 12;
  const contains = (s: string) => ({ contains: s, mode: 'insensitive' as const });
  const dates = {
    ...(query.after ? { gte: new Date(query.after + 'T00:00:00+07:00') } : {}),
    ...(query.before ? { lt: new Date(query.before + 'T00:00:00+07:00') } : {}),
  };
  if (table === 'artists') {
    const rows = await db.artist.findMany({
      where: { isPublished: true },
      select: { name: true, slug: true, genre: true, tagline: true },
      orderBy: { name: 'asc' },
    });
    const matches = rows.filter((a) => !name || fold(a.name + ' ' + a.slug).includes(fold(name)));
    return { total: matches.length, items: matches.slice(0, take) };
  }
  if (table === 'artistShows') {
    if (!name) return { error: 'artist name required' };
    const artist = await findArtist(db, name, name);
    if (!artist) return { error: 'artist not found' };
    const items = await artistSchedule(db, artist.id);
    return {
      artist: artist.name,
      items: items.map((s) => ({ ...s, startsAt: localDate(s.startsAt), coverUrl: undefined })),
    };
  }
  if (table === 'userCounts')
    return db.user.groupBy({ by: ['role', 'isActive'], _count: { _all: true } });
  if (table === 'organizations')
    return db.organization.findMany({
      where: name ? { name: contains(name) } : {},
      select: { name: true, status: true, _count: { select: { events: true } } },
      take,
      orderBy: { createdAt: 'desc' },
    });
  if (table === 'myTickets' && userId)
    return db.ticket.findMany({
      where: { OR: [{ ownerId: userId }, { ownerId: null, orderItem: { order: { userId } } }] },
      select: {
        status: true,
        orderItem: {
          select: { order: { select: { event: { select: { title: true, startsAt: true } } } } },
        },
        seat: { select: { code: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  if (table === 'assignedShows' && userId)
    return db.eventStaffAssignment.findMany({
      where: { userId },
      select: { event: { select: showFields } },
      take,
    });
  const managed = table === 'managedShows' || table === 'paidSales';
  const where: Prisma.EventWhereInput = {
    ...(managed
      ? p?.user.role === 'ADMIN'
        ? {}
        : { organization: { members: { some: { userId: p!.user.id } } } }
      : { status: 'PUBLISHED', organization: { status: 'APPROVED' } }),
    ...(managed && query.status ? { status: query.status } : {}),
    ...(name ? { OR: [{ title: contains(name) }, { slug: contains(name) }] } : {}),
    ...(city ? { venue: { city: contains(city) } } : {}),
    ...(table === 'paidSales' ? {} : { startsAt: managed ? dates : { ...dates, gt: new Date() } }),
  };
  if (table === 'paidSales')
    return db.order.aggregate({
      where: { status: 'PAID', event: where, paidAt: dates },
      _count: { id: true },
      _sum: { totalVnd: true },
    });
  if (table === 'inventory') {
    if (!name) return { error: 'event title or slug required' };
    return db.event.findMany({
      where,
      take: 3,
      select: {
        title: true,
        salesStartAt: true,
        salesEndAt: true,
        waitingRoomEnabled: true,
        sections: {
          take: 12,
          select: {
            name: true,
            ticketType: { select: { priceVnd: true } },
            _count: { select: { seats: { where: { status: 'AVAILABLE' } } } },
          },
        },
      },
    });
  }
  const [total, items] = await Promise.all([
    db.event.count({ where }),
    db.event.findMany({
      where,
      take,
      orderBy: { startsAt: 'asc' },
      select: { ...showFields, status: true, organization: { select: { name: true } } },
    }),
  ]);
  return {
    total,
    items: items.map((s) => ({ ...s, startsAt: localDate(s.startsAt), coverUrl: undefined })),
  };
}
