import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client';
import { rowLabel, validateDates } from '../events/event-policy';
import { DEMO_CONCERT_POLICY, type shows } from './concert-catalog';
import { canSeedConcerts } from './seed-concerts';

const day = 86_400_000;
const hour = 3_600_000;
const organizations = [
  { slug: 'demo-may-ngan', name: 'Mây Ngàn Live', status: 'APPROVED' },
  { slug: 'demo-pho-ben-song', name: 'Phố Bên Sông Music', status: 'APPROVED' },
  {
    slug: 'demo-dong-am',
    name: 'Đồng Âm Studio',
    status: 'REJECTED',
    reason: 'Vui lòng bổ sung giấy ủy quyền của người đại diện.',
  },
  {
    slug: 'demo-thang-tu',
    name: 'Sân Khấu Tháng Tư',
    status: 'REJECTED',
    reason: 'Tên đơn vị trong hồ sơ và trên giấy đăng ký chưa khớp.',
  },
  { slug: 'demo-vet-nang', name: 'Vệt Nắng Entertainment', status: 'PENDING' },
  { slug: 'demo-doc-gio', name: 'Dốc Gió Acoustic', status: 'PENDING' },
  { slug: 'demo-canh-buom', name: 'Cánh Buồm Festival', status: 'PENDING' },
  { slug: 'demo-mua-ha', name: 'Mùa Hạ Productions', status: 'PENDING' },
  { slug: 'demo-cham-son', name: 'Chấm Son Creative', status: 'PENDING' },
  { slug: 'demo-hien-nha', name: 'Hiên Nhà Concerts', status: 'PENDING' },
] as const;

type Application = {
  source: (typeof shows)[number]['slug'];
  organizer: Extract<(typeof organizations)[number], { status: 'APPROVED' }>['slug'];
  reason?: string;
};

const applications: Application[] = [
  { source: 'demo-amee-dreamee', organizer: 'demo-pho-ben-song' },
  { source: 'demo-soobin-all-rounder', organizer: 'demo-may-ngan' },
  { source: 'demo-show-cua-den', organizer: 'demo-pho-ben-song' },
  { source: 'demo-vu-bao-tang', organizer: 'demo-may-ngan' },
  { source: 'demo-chillies-qua-khung-cua-so', organizer: 'demo-pho-ben-song' },
  { source: 'demo-ha-anh-tuan-sketch-a-rose', organizer: 'demo-may-ngan' },
  { source: 'demo-my-tam-tri-am', organizer: 'demo-pho-ben-song' },
  { source: 'demo-phuong-my-chi-vu-tru-co-bay', organizer: 'demo-may-ngan' },
  {
    source: 'demo-da-lab-moon',
    organizer: 'demo-may-ngan',
    reason: 'Bổ sung phương án tổ chức ngoài trời khi trời mưa và chính sách đổi lịch.',
  },
  {
    source: 'demo-tlinh-ai',
    organizer: 'demo-pho-ben-song',
    reason: 'Cần nêu rõ quy định độ tuổi và giấy tờ xuất trình tại cổng.',
  },
];

async function seedApprovals(tx: Prisma.TransactionClient) {
  const now = Date.now();
  const organizer = await tx.user.findUniqueOrThrow({
    where: { email: 'organizer@tixflow.local', role: 'ORGANIZER', isActive: true },
    select: { id: true },
  });
  let addedOrganizations = 0,
    addedEvents = 0,
    addedSeats = 0;
  for (const [index, entry] of organizations.entries()) {
    const name = entry.name + ' · Demo';
    const existing = await tx.organization.findUnique({ where: { slug: entry.slug } });
    if (existing) {
      if (existing.name !== name)
        throw new Error('Organization slug already in use: ' + entry.slug);
      continue;
    }
    const createdAt = new Date(now - (15 - index) * day);
    const reason = 'reason' in entry ? entry.reason : null;
    const updatedAt = entry.status === 'PENDING' ? createdAt : new Date(createdAt.getTime() + day);
    const org = await tx.organization.create({
      data: {
        slug: entry.slug,
        name,
        status: entry.status,
        rejectionReason: reason,
        createdAt,
        updatedAt,
        members: { create: { userId: organizer.id, createdAt } },
      },
    });
    addedOrganizations++;
    const log = { entityType: 'Organization', entityId: org.id, metadata: { demo: true } };
    await tx.auditLog.create({ data: { ...log, action: 'ORGANIZATION_SUBMITTED', createdAt } });
    if (entry.status !== 'PENDING') {
      await tx.auditLog.create({
        data: {
          ...log,
          action: 'ORGANIZATION_' + entry.status,
          createdAt: updatedAt,
          metadata: { demo: true, reason: reason ?? 'Hồ sơ mẫu đã đủ thông tin đăng ký.' },
        },
      });
    }
  }

  // Add separate performances. Never reset a review decision or copy sold inventory.
  const today = new Date(now + 7 * hour).toISOString().slice(0, 10);
  const first = Date.parse(today + 'T19:30:00+07:00') + 75 * day;
  for (const [index, entry] of applications.entries()) {
    const slug = entry.source + '-dem-2';
    if (await tx.event.findUnique({ where: { slug }, select: { id: true } })) continue;
    const org = await tx.organization.findFirstOrThrow({
      where: {
        slug: entry.organizer,
        status: 'APPROVED',
        members: { some: { userId: organizer.id } },
      },
    });
    const source = await tx.event.findUniqueOrThrow({
      where: { slug: entry.source, ticketPolicy: DEMO_CONCERT_POLICY },
      include: {
        artists: true,
        guide: true,
        sections: { include: { ticketType: true }, orderBy: { ticketType: { priceVnd: 'desc' } } },
      },
    });
    if (!source.sections.length) throw new Error('Missing seating for ' + entry.source);
    const createdAt = new Date(now - (48 - index * 3) * hour);
    const submittedAt = new Date(createdAt.getTime() + 2 * hour);
    const updatedAt = entry.reason ? new Date(submittedAt.getTime() + hour) : submittedAt;
    const start = first + index * 3 * day;
    const dates = {
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + 3 * hour).toISOString(),
      salesStartAt: new Date(now + 2 * day).toISOString(),
      salesEndAt: new Date(start - hour).toISOString(),
    };
    validateDates(dates);
    const event = await tx.event.create({
      data: {
        slug,
        organizationId: org.id,
        venueId: source.venueId,
        title: source.title.replace(/ · Demo$/, '') + ' · Đêm 2 · Demo',
        category: source.category,
        description: source.description,
        coverUrl: source.coverUrl,
        ticketPolicy: DEMO_CONCERT_POLICY,
        status: entry.reason ? 'REJECTED' : 'PENDING_APPROVAL',
        rejectionReason: entry.reason,
        createdAt,
        updatedAt,
        ...dates,
        artists: { create: source.artists.map(({ artistId }) => ({ artistId })) },
        ...(source.guide?.content ? { guide: { create: { content: source.guide.content } } } : {}),
      },
    });
    addedEvents++;
    let offset = 0;
    for (const section of source.sections) {
      const { name, rowCount, columnCount, ticketType } = section;
      const tier = await tx.ticketType.create({
        data: { eventId: event.id, name: ticketType.name, priceVnd: ticketType.priceVnd },
      });
      const zone = await tx.eventSection.create({
        data: { name, rowCount, columnCount, eventId: event.id, ticketTypeId: tier.id },
      });
      const inventory = await tx.seat.createMany({
        data: Array.from({ length: rowCount * columnCount }, (_, i) => {
          const row = rowLabel(offset + Math.floor(i / columnCount));
          const columnNumber = (i % columnCount) + 1;
          return {
            eventId: event.id,
            sectionId: zone.id,
            rowLabel: row,
            columnNumber,
            code: row + String(columnNumber).padStart(2, '0'),
          };
        }),
      });
      addedSeats += inventory.count;
      offset += rowCount;
    }
    const log = { entityType: 'Event', entityId: event.id, metadata: { demo: true } };
    await tx.auditLog.createMany({
      data: [
        { ...log, action: 'EVENT_CREATED', createdAt },
        { ...log, action: 'EVENT_GRID_GENERATED', createdAt: new Date(createdAt.getTime() + hour) },
        { ...log, action: 'EVENT_SUBMITTED', createdAt: submittedAt },
      ],
    });
    if (entry.reason)
      await tx.auditLog.create({
        data: {
          ...log,
          action: 'EVENT_REJECTED',
          createdAt: updatedAt,
          metadata: { demo: true, reason: entry.reason },
        },
      });
  }
  return { addedOrganizations, addedEvents, addedSeats };
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (
    !connectionString ||
    !canSeedConcerts(process.env) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname)
  )
    throw new Error('Approval fixtures require a local development or test database.');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 2 }) });
  try {
    console.log(await db.$transaction(seedApprovals, { timeout: 60_000 }));
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Approval seed failed');
    process.exitCode = 1;
  });
