import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CheckInService } from '../check-in/check-in.service';
import { manageEvent } from './operations-access';
import type { GuestQueryDto, ReportQueryDto } from './operations.dto';
import type { Prisma } from '../generated/prisma/client';
import { databaseNow } from '../booking/booking-record';
import { reportNumber } from '../analytics/reporting-policy';
export function csvCell(value: unknown) {
  let text = value == null ? '' : String(value);
  if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
const guestInclude = {
  owner: { select: { name: true, email: true, phone: true } },
  seat: { include: { section: { select: { name: true } } } },
  orderItem: {
    include: {
      order: {
        select: {
          id: true,
          user: { select: { name: true, email: true, phone: true } },
          refunds: { where: { kind: 'ORDER' }, select: { status: true } },
        },
      },
    },
  },
  checkIn: { include: { staff: { select: { name: true } }, gate: { select: { name: true } } } },
} satisfies Prisma.TicketInclude;
type Guest = Prisma.TicketGetPayload<{ include: typeof guestInclude }>;
const guestView = (t: Guest) => ({
  id: t.id,
  code: t.code,
  orderId: t.orderItem.order.id,
  status: t.status,
  seatCode: t.seat.code,
  section: t.seat.section.name,
  owner: t.owner ?? t.orderItem.order.user,
  refundStatus: t.orderItem.order.refunds[0]?.status ?? null,
  checkedInAt: t.checkIn?.createdAt ?? null,
  gate: t.checkIn?.gate?.name ?? null,
  staff: t.checkIn?.staff.name ?? null,
  method: t.checkIn?.method ?? null,
  reason: t.checkIn?.reason ?? null,
});
@Injectable()
export class AttendanceReportService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CheckInService) private readonly checkIn: CheckInService,
  ) {}
  async access(eventId: string, userId: string, manage = false) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.role === 'STAFF' && !manage) await this.checkIn.assigned(this.db, eventId, userId);
    else await manageEvent(this.db, eventId, userId);
  }
  private where(eventId: string, q: GuestQueryDto): Prisma.TicketWhereInput {
    const person = q.q
      ? {
          OR: [
            { name: { contains: q.q, mode: 'insensitive' as const } },
            { email: { contains: q.q, mode: 'insensitive' as const } },
            { phone: { contains: q.q } },
          ],
        }
      : undefined;
    return {
      eventId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              ...(/^[a-f0-9-]{36}$/i.test(q.q) ? [{ orderItem: { orderId: q.q } }] : []),
              { owner: person },
              { ownerId: null, orderItem: { order: { user: person } } },
            ],
          }
        : {}),
    };
  }
  async guests(eventId: string, userId: string, q: GuestQueryDto) {
    await this.access(eventId, userId);
    return this.db.$transaction(
      async (tx) => {
        const where = this.where(eventId, q),
          total = await tx.ticket.count({ where });
        const rows = await tx.ticket.findMany({
          where,
          include: guestInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: q.pageSize,
          skip: (q.page - 1) * q.pageSize,
        });
        return {
          items: rows.map(guestView),
          pagination: {
            page: q.page,
            pageSize: q.pageSize,
            total,
            totalPages: Math.ceil(total / q.pageSize),
          },
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async exportGuests(eventId: string, userId: string, q: GuestQueryDto) {
    await this.access(eventId, userId, true);
    const where = this.where(eventId, q);
    return this.db.$transaction(
      async (tx) => {
        if ((await tx.ticket.count({ where })) > 10000)
          throw new BadRequestException('Tối đa 10.000 vé mỗi lần xuất. Hãy lọc danh sách.');
        const rows = await tx.ticket.findMany({
          where,
          include: guestInclude,
          orderBy: { id: 'asc' },
        });
        const data = rows.map((t) => {
          const v = guestView(t);
          return [
            v.code,
            v.orderId,
            v.owner.name,
            v.owner.email,
            v.owner.phone,
            v.section,
            v.seatCode,
            v.status,
            v.checkedInAt?.toISOString(),
            v.gate,
            v.staff,
            v.method,
            v.reason,
          ];
        });
        return {
          filename: `guests-${eventId}.csv`,
          csv:
            '\uFEFF' +
            [
              [
                'Mã vé',
                'Mã đơn',
                'Họ tên',
                'Email',
                'Điện thoại',
                'Khu vực',
                'Ghế',
                'Trạng thái',
                'Vào lúc (UTC)',
                'Cổng',
                'Người xác nhận',
                'Phương thức',
                'Lý do',
              ],
              ...data,
            ]
              .map((row) => row.map(csvCell).join(','))
              .join('\r\n'),
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  async report(eventId: string, userId: string, q: ReportQueryDto) {
    await this.access(eventId, userId, true);
    return this.db.$transaction(
      async (tx) => {
        const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } }),
          now = await databaseNow(tx);
        const from = q.from
          ? new Date(q.from)
          : new Date((event.admissionOpensAt ?? event.startsAt).getTime() - 86400000);
        const to = q.to ? new Date(q.to) : new Date(event.endsAt.getTime() + 1);
        if (from >= to || to.getTime() - from.getTime() > 366 * 86400000)
          throw new BadRequestException('Khoảng báo cáo không hợp lệ hoặc quá 366 ngày.');
        const where = { ticket: { eventId }, createdAt: { gte: from, lt: to } };
        const grouped = await tx.checkIn.groupBy({
          by: ['gateId', 'staffId'],
          where,
          _count: true,
        });
        const gates = await tx.eventGate.findMany({ where: { eventId } });
        const staff = await tx.user.findMany({
          where: { id: { in: grouped.map((g) => g.staffId) } },
          select: { id: true, name: true },
        });
        const hourly = await tx.$queryRaw<{ label: string; count: number }[]>`
        SELECT to_char(date_bin(interval '15 minutes',c."createdAt",timestamptz '2000-01-01') AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:MI') AS label,
        count(*)::int AS count FROM "CheckIn" c JOIN "Ticket" t ON t.id=c."ticketId"
        WHERE t."eventId"=${eventId}::uuid AND c."createdAt">=${from} AND c."createdAt"<${to} GROUP BY 1 ORDER BY 1`;
        const totalTickets = await tx.ticket.count({
          where: { eventId, status: { in: ['VALID', 'USED'] } },
        });
        const checkedIn = await tx.checkIn.count({ where: { ticket: { eventId } } });
        const refunds = await tx.refundRequest.aggregate({
          where: { order: { eventId }, kind: 'ORDER', status: 'COMPLETED' },
          _sum: { amountVnd: true },
        });
        const paid = await tx.order.aggregate({
          where: { eventId, status: 'PAID' },
          _sum: { totalVnd: true },
        });
        const finalized =
          now >= (event.admissionClosesAt ?? event.endsAt) ||
          ['COMPLETED', 'CANCELLED'].includes(event.status);
        return {
          eventId,
          title: event.title,
          from: from.toISOString(),
          to: to.toISOString(),
          serverTime: now.toISOString(),
          totalTickets,
          checkedIn,
          notArrived: Math.max(0, totalTickets - checkedIn),
          finalized,
          noShowRate:
            finalized && totalTickets ? Math.max(0, totalTickets - checkedIn) / totalTickets : null,
          grossRevenueVnd: reportNumber(paid._sum.totalVnd),
          refundedVnd: reportNumber(refunds._sum.amountVnd),
          netRevenueVnd: reportNumber(
            reportNumber(paid._sum.totalVnd) - reportNumber(refunds._sum.amountVnd),
          ),
          rows: grouped.map((g) => ({
            gate: gates.find((x) => x.id === g.gateId)?.name ?? 'Chưa phân cổng',
            staff: staff.find((x) => x.id === g.staffId)?.name ?? 'Nhân viên',
            count: g._count,
          })),
          hourly,
          peak: hourly.reduce<{ label: string; count: number } | null>(
            (best, r) => (!best || r.count > best.count ? r : best),
            null,
          ),
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  async reportCsv(eventId: string, userId: string, q: ReportQueryDto) {
    const report = await this.report(eventId, userId, q);
    const rows: unknown[][] = [
      ['Sự kiện', report.title],
      ['Tổng vé hợp lệ', report.totalTickets],
      ['Đã vào', report.checkedIn],
      ['Chưa đến', report.notArrived],
      ['Chốt số liệu', report.finalized],
      ['Tỷ lệ không đến', report.noShowRate],
      ['Doanh thu gộp', report.grossRevenueVnd],
      ['Đã hoàn', report.refundedVnd],
      ['Doanh thu ròng', report.netRevenueVnd],
      [],
      ['Cổng', 'Nhân viên', 'Lượt vào'],
      ...report.rows.map((r) => [r.gate, r.staff, r.count]),
      [],
      ['Khung 15 phút (giờ Việt Nam)', 'Lượt vào'],
      ...report.hourly.map((r) => [r.label, r.count]),
    ];
    return {
      filename: `attendance-${eventId}.csv`,
      csv: '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'),
    };
  }
}
