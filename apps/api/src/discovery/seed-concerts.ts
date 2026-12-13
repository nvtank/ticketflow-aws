import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { DEMO_CONCERT_POLICY, performers, shows } from './concert-catalog';

const venues = {
  'my-dinh': ['Sân vận động Quốc gia Mỹ Đình', 'Hà Nội', 'Đường Lê Đức Thọ, Mỹ Đình'],
  'ha-noi': ['Trung tâm Hội nghị Quốc gia', 'Hà Nội', 'Đường Phạm Hùng, Mễ Trì'],
  'van-phuc': ['Vạn Phúc City', 'TP. Hồ Chí Minh', 'Quốc lộ 13, Hiệp Bình Phước'],
  'cong-vien': ['Công viên bờ sông Sài Gòn', 'TP. Hồ Chí Minh', 'Đường Trần Bạch Đằng, Thủ Thiêm'],
  'quan-khu': ['Sân vận động Quân khu 7', 'TP. Hồ Chí Minh', '202 Hoàng Văn Thụ'],
  'thu-duc': ['Khu đô thị The Global City', 'TP. Hồ Chí Minh', 'Đường Đỗ Xuân Hợp, An Phú'],
  'da-lat': ['Quảng trường Lâm Viên', 'Đà Lạt', 'Đường Trần Quốc Toản'],
  'da-nang': ['Cung thể thao Tiên Sơn', 'Đà Nẵng', 'Đường Phan Đăng Lưu'],
  'phu-tho': ['Nhà thi đấu Phú Thọ', 'TP. Hồ Chí Minh', '1 Lữ Gia'],
} as const;
const tiers = [
  { name: 'VIP', rows: 3, multiplier: 3 },
  { name: 'Premium', rows: 5, multiplier: 2 },
  { name: 'Standard', rows: 8, multiplier: 1 },
];
const day = 86_400_000;
const policy = DEMO_CONCERT_POLICY;
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const awsDemoRdsHost = /^tixflow72\.[a-z0-9]+\.ap-southeast-1\.rds\.amazonaws\.com$/;

export function canSeedConcerts(env: NodeJS.ProcessEnv): boolean {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) return false;
  let hostname: string;
  try {
    hostname = new URL(connectionString).hostname.toLowerCase();
  } catch {
    return false;
  }
  const nodeEnv = env.NODE_ENV ?? '';
  if (localHosts.has(hostname) && ['development', 'test'].includes(nodeEnv)) return true;
  return (
    env.TIXFLOW_AWS_DEMO_SEED === '1' && nodeEnv === 'test' && awsDemoRdsHost.test(hostname)
  );
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !canSeedConcerts(process.env)) {
    throw new Error(
      'Concert fixtures require a local development/test database or explicitly opted-in AWS demo init.',
    );
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 2 }) });
  try {
    const result = await db.$transaction(
      async (tx) => {
        const organization = await tx.organization.findUniqueOrThrow({
          where: { slug: 'tixflow-live', status: 'APPROVED' },
        });
        const artists = new Map<string, string>();
        for (const profile of performers) {
          const record = await tx.artist.upsert({
            where: { slug: profile.slug },
            update: {},
            create: { ...profile, isDemo: true, isPublished: true },
          });
          if (!record.isDemo || record.imageUrl !== profile.imageUrl)
            throw new Error('Artist slug already in use: ' + profile.slug);
          artists.set(profile.slug, record.id);
        }

        const now = new Date();
        // Anchor the first show to 19:30 in Vietnam, independent of the host time zone.
        const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
        const first = Date.parse(today + 'T19:30:00+07:00') + 3 * day;
        let added = 0,
          seats = 0,
          links = 0;
        for (const [index, show] of shows.entries()) {
          const existing = await tx.event.findUnique({ where: { slug: show.slug } });
          if (existing) {
            if (existing.organizationId !== organization.id || existing.ticketPolicy !== policy)
              throw new Error('Event slug already in use: ' + show.slug);
            continue; // Preserve the original calendar, inventory, holds and transactions.
          }
          const [name, city, address] = venues[show.venue];
          const venue =
            (await tx.venue.findFirst({ where: { name, city } })) ??
            (await tx.venue.create({ data: { name, city, address } }));
          const startsAt = new Date(first + index * 2 * day);
          const event = await tx.event.create({
            data: {
              organizationId: organization.id,
              venueId: venue.id,
              slug: show.slug,
              title: show.title + ' · Demo',
              category: 'MUSIC',
              status: 'PUBLISHED',
              description: show.description + '\n\n' + policy,
              ticketPolicy: policy,
              startsAt,
              endsAt: new Date(startsAt.getTime() + 3 * 3600000),
              salesStartAt: new Date(now.getTime() - day),
              salesEndAt: new Date(startsAt.getTime() - 3600000),
              coverUrl: show.coverUrl,
            },
          });
          added++;
          const lineup = await tx.eventArtist.createMany({
            data: show.lineup.map((slug) => {
              const artistId = artists.get(slug);
              if (!artistId) throw new Error('Unknown artist: ' + slug);
              return { eventId: event.id, artistId };
            }),
          });
          links += lineup.count;
          const columns = show.priceVnd >= 1000000 ? 24 : show.priceVnd >= 600000 ? 18 : 12;
          let rowOffset = 0;
          for (const tier of tiers) {
            const type = await tx.ticketType.create({
              data: {
                eventId: event.id,
                name: tier.name,
                priceVnd: show.priceVnd * tier.multiplier,
              },
            });
            const section = await tx.eventSection.create({
              data: {
                eventId: event.id,
                ticketTypeId: type.id,
                name: tier.name,
                rowCount: tier.rows,
                columnCount: columns,
              },
            });
            const inventory = await tx.seat.createMany({
              data: Array.from({ length: tier.rows * columns }, (_, n) => {
                const rowLabel = String.fromCharCode(65 + rowOffset + Math.floor(n / columns));
                const columnNumber = (n % columns) + 1;
                return {
                  eventId: event.id,
                  sectionId: section.id,
                  rowLabel,
                  columnNumber,
                  code: rowLabel + String(columnNumber).padStart(2, '0'),
                };
              }),
            });
            seats += inventory.count;
            rowOffset += tier.rows;
          }
        }
        return { artists: artists.size, addedEvents: added, addedLinks: links, addedSeats: seats };
      },
      { timeout: 60000 },
    );
    console.log(result);
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) {
  void main().catch((error: unknown) => {
    console.error(
      'Local concert seed failed.',
      error instanceof Error ? error.message.split('\n').at(-1) : '',
    );
    process.exitCode = 1;
  });
}
