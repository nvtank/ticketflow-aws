import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { databaseNow } from '../booking/booking-record';
import { auditEvent } from '../events/event-record';
import { notify } from '../notifications/notification-delivery';
import { manageEvent, eventOperationLock } from './operations-access';
import type { AdmissionSettingsDto, GateDto, EventActionDto } from './operations.dto';
@Injectable()
export class EventOperationsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  async settings(id: string, userId: string) {
    await manageEvent(this.db, id, userId);
    return this.snapshot(id);
  }
  async snapshot(id: string) {
    const e = await this.db.event.findUniqueOrThrow({
      where: { id },
      include: {
        gates: { orderBy: { name: 'asc' } },
        sections: { select: { id: true, name: true } },
        assignments: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });
    return {
      eventId: id,
      title: e.title,
      status: e.status,
      opensAt: e.admissionOpensAt ?? new Date(e.startsAt.getTime() - 7200000),
      closesAt: e.admissionClosesAt ?? e.endsAt,
      dynamicQrEnabled: e.dynamicQrEnabled,
      manualCodeAllowed: e.manualCodeAllowed,
      gates: e.gates,
      sections: e.sections,
      assignments: e.assignments.map((a) => ({ user: a.user, gateIds: a.gateIds })),
    };
  }
  async updateSettings(id: string, userId: string, input: AdmissionSettingsDto) {
    await this.db.$transaction(async (tx) => {
      await eventOperationLock(tx, id);
      const e = await manageEvent(tx, id, userId);
      const opensAt = new Date(input.opensAt),
        closesAt = new Date(input.closesAt);
      if (closesAt <= opensAt || closesAt > e.endsAt || opensAt > e.endsAt)
        throw new BadRequestException(
          'Giờ đóng phải sau giờ mở và không sau khi sự kiện kết thúc.',
        );
      if (input.dynamicQrEnabled && input.manualCodeAllowed)
        throw new BadRequestException(
          'Chế độ QR động yêu cầu tắt nhập mã thủ công. Dùng hỗ trợ có ghi lý do khi cần.',
        );
      await tx.event.update({
        where: { id },
        data: {
          admissionOpensAt: opensAt,
          admissionClosesAt: closesAt,
          dynamicQrEnabled: input.dynamicQrEnabled,
          manualCodeAllowed: input.manualCodeAllowed,
        },
      });
      await auditEvent(tx, id, userId, 'EVENT_ADMISSION_SETTINGS', { ...input });
    });
    return this.snapshot(id);
  }
  async gate(id: string, userId: string, input: GateDto, gateId?: string) {
    await this.db.$transaction(async (tx) => {
      await eventOperationLock(tx, id);
      await manageEvent(tx, id, userId);
      if (
        input.sectionIds.length !==
        (await tx.eventSection.count({ where: { id: { in: input.sectionIds }, eventId: id } }))
      )
        throw new BadRequestException('Khu vực không thuộc sự kiện.');
      if (gateId && !(await tx.eventGate.count({ where: { id: gateId, eventId: id } })))
        throw new BadRequestException('Cổng không thuộc sự kiện.');
      if (
        await tx.eventGate.count({
          where: {
            eventId: id,
            name: input.name.trim(),
            ...(gateId ? { id: { not: gateId } } : {}),
          },
        })
      )
        throw new ConflictException('Tên cổng đã tồn tại.');
      if (!gateId && (await tx.eventGate.count({ where: { eventId: id } })) >= 50)
        throw new BadRequestException('Mỗi sự kiện tối đa 50 cổng.');
      const data = { ...input, name: input.name.trim() };
      if (!data.name) throw new BadRequestException('Nhập tên cổng.');
      const gate = gateId
        ? await tx.eventGate.update({ where: { id: gateId }, data })
        : await tx.eventGate.create({ data: { ...data, eventId: id } });
      await auditEvent(tx, id, userId, 'EVENT_GATE_UPDATED', { gateId: gate.id, ...data });
    });
    return this.snapshot(id);
  }
  async assignGates(id: string, userId: string, staffId: string, gateIds: string[]) {
    await this.db.$transaction(async (tx) => {
      await eventOperationLock(tx, id);
      await manageEvent(tx, id, userId);
      if (
        gateIds.length !==
        (await tx.eventGate.count({ where: { eventId: id, id: { in: gateIds } } }))
      )
        throw new BadRequestException('Cổng không thuộc sự kiện.');
      const assignment = await tx.eventStaffAssignment.updateMany({
        where: { eventId: id, userId: staffId },
        data: { gateIds },
      });
      if (!assignment.count)
        throw new BadRequestException('Nhân viên chưa được phân công sự kiện.');
      await auditEvent(tx, id, userId, 'EVENT_STAFF_GATES_UPDATED', { staffId, gateIds });
    });
    return this.snapshot(id);
  }
  async action(id: string, userId: string, input: EventActionDto) {
    return this.db.$transaction(
      async (tx) => {
        await eventOperationLock(tx, id);
        const e = await manageEvent(tx, id, userId),
          now = await databaseNow(tx);
        if (!['PUBLISHED', 'POSTPONED'].includes(e.status))
          throw new ConflictException('Sự kiện không còn hoạt động.');
        const revision = e.scheduleRevision + (input.action === 'RESCHEDULE' ? 1 : 0),
          announcementId = randomUUID();
        const data: Parameters<typeof tx.event.update>[0]['data'] = { scheduleRevision: revision };
        if (input.action === 'CANCEL') data.status = 'CANCELLED';
        if (input.action === 'POSTPONE') data.status = 'POSTPONED';
        if (input.action === 'RESCHEDULE') {
          if (!input.startsAt || !input.endsAt)
            throw new BadRequestException('Nhập ngày bắt đầu và kết thúc mới.');
          const startsAt = new Date(input.startsAt),
            endsAt = new Date(input.endsAt);
          if (startsAt <= now || endsAt <= startsAt || startsAt <= e.salesStartAt)
            throw new BadRequestException(
              'Lịch mới phải ở tương lai, sau khi mở bán và kết thúc sau bắt đầu.',
            );
          data.startsAt = startsAt;
          data.endsAt = endsAt;
          data.salesEndAt = new Date(Math.min(e.salesEndAt.getTime(), startsAt.getTime()));
          data.status = 'PUBLISHED';
          data.admissionOpensAt = new Date(startsAt.getTime() - 7200000);
          data.admissionClosesAt = endsAt;
        }
        if (
          (input.venueName || input.venueAddress) &&
          !['ANNOUNCE', 'RESCHEDULE'].includes(input.action)
        )
          throw new BadRequestException('Chỉ thay địa điểm khi thông báo hoặc công bố lịch mới.');
        if (input.venueName || input.venueAddress) {
          const venue = await tx.venue.findUniqueOrThrow({ where: { id: e.venueId } });
          const created = await tx.venue.create({
            data: {
              name: input.venueName ?? venue.name,
              address: input.venueAddress ?? venue.address,
              city: venue.city,
            },
          });
          data.venueId = created.id;
        }
        await tx.event.update({ where: { id }, data });
        if (input.action === 'CANCEL') {
          await tx.ticket.updateMany({
            where: { eventId: id, status: 'VALID' },
            data: { status: 'CANCELLED' },
          });
          await tx.ticketTransfer.updateMany({
            where: { ticket: { eventId: id }, status: 'PENDING' },
            data: { status: 'CANCELLED', resolvedAt: now },
          });
          const orders = await tx.order.findMany({
            where: { eventId: id, status: 'PAID', totalVnd: { gt: 0 } },
          });
          for (const o of orders) {
            const existing = await tx.refundRequest.findUnique({
              where: { dedupeKey: `order:${o.id}` },
            });
            if (!existing || existing.status === 'REJECTED')
              await tx.refundRequest.upsert({
                where: { dedupeKey: `order:${o.id}` },
                create: {
                  dedupeKey: `order:${o.id}`,
                  orderId: o.id,
                  amountVnd: o.totalVnd,
                  reason: `Sự kiện bị hủy: ${input.reason}`.slice(0, 1000),
                },
                update: {
                  status: 'REQUESTED',
                  reviewNote: null,
                  reviewedBy: null,
                  reason: `Sự kiện bị hủy: ${input.reason}`.slice(0, 1000),
                },
              });
          }
        }
        const orders = await tx.order.findMany({
          where: { eventId: id, status: 'PAID' },
          select: { userId: true },
        });
        const tickets = await tx.ticket.findMany({
          where: { eventId: id },
          select: { ownerId: true },
        });
        const recipients = new Set([
          ...orders.map((o) => o.userId),
          ...tickets.flatMap((t) => (t.ownerId ? [t.ownerId] : [])),
        ]);
        const labels = {
          ANNOUNCE: 'Thông báo sự kiện',
          POSTPONE: 'Sự kiện tạm hoãn',
          RESCHEDULE: 'Sự kiện thay đổi lịch',
          CANCEL: 'Sự kiện đã hủy',
        };
        const schedule = input.startsAt
          ? ` Lịch mới: ${new Date(input.startsAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`
          : '';
        const venueText =
          input.venueName || input.venueAddress
            ? ` Địa điểm: ${input.venueName ?? ''} ${input.venueAddress ?? ''}.`
            : '';
        for (const recipient of recipients)
          await notify(
            tx,
            recipient,
            labels[input.action],
            `${e.title}: ${input.reason}.${schedule}${venueText}${input.action === 'CANCEL' ? ' Yêu cầu hoàn tiền được tạo cho người thanh toán; tiền chưa được chuyển hoàn.' : ''}`,
            `event:${id}:${announcementId}:${recipient}`,
          );
        await auditEvent(tx, id, userId, `EVENT_${input.action}`, {
          reason: input.reason,
          revision,
        });
        return { updated: true, recipients: recipients.size };
      },
      { timeout: 60000 },
    );
  }
}
