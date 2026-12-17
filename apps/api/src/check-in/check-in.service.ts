import { attendanceTrend } from '../analytics/dashboard-trends';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AdmissionResult, AttendanceStats } from '@tixflow/shared';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import { ENVIRONMENT } from '../config/configuration.module';
import type { Environment } from '../config/environment';
import { databaseNow, lockBookingEvent } from '../booking/booking-record';
import { InventoryPublisher } from '../booking/inventory-publisher';
import {
  credentialHash,
  verifyTicketCredential,
  ticketCredential,
  ticketCredentialV2,
  verifyCredentialV2,
  validQrBucket,
  ticketKey,
} from '../tickets/ticket-credential';
import { manageEvent } from '../operations/operations-access';
import type { ManualAdmissionDto } from '../operations/operations.dto';
import { admissionMessages, admissionOutcome } from './check-in.policy';
import type { AdmissionDto } from './check-in.dto';
@Injectable()
export class CheckInService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
    @Inject(InventoryPublisher) private readonly publisher: InventoryPublisher,
  ) {}
  async assigned(tx: Prisma.TransactionClient, eventId: string, userId: string, lock = false) {
    if (lock) {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId}::uuid FOR SHARE`;
    }
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { isActive: true, role: true },
    });
    const assigned = await tx.eventStaffAssignment.findUnique({
      where: { eventId_userId: { eventId, userId } },
    });
    if (!user?.isActive || user.role !== 'STAFF' || !assigned)
      throw new ForbiddenException('Bạn chưa được phân công soát vé tại sự kiện này.');
    return assigned;
  }
  async operator(tx: Prisma.TransactionClient, eventId: string, userId: string, lock = false) {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role === 'STAFF') return this.assigned(tx, eventId, userId, lock);
    if (lock) await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR SHARE`;
    await manageEvent(tx, eventId, userId);
    return { gateIds: [] as string[] };
  }
  private async resolve(tx: Prisma.TransactionClient, credential: string) {
    const value = credential.trim();
    const modern = value.startsWith('tf2.') ? verifyCredentialV2(value, ticketKey(this.env)) : null;
    const id =
      modern?.id ??
      (value.startsWith('tf1.') ? verifyTicketCredential(value, ticketKey(this.env)) : null);
    if ((value.startsWith('tf1.') || value.startsWith('tf2.')) && !id) return null;
    if (!id && !/^TF-[A-Z0-9-]{1,46}$/i.test(value)) return null;
    const ticket = await tx.ticket.findUnique({
      where: id ? { id } : { code: value.toUpperCase() },
      include: {
        checkIn: true,
        seat: { include: { section: true } },
        orderItem: { include: { order: { include: { refunds: { where: { kind: 'ORDER' } } } } } },
      },
    });
    if (id && ticket) {
      const base =
        ticket.qrVersion === 1
          ? ticketCredential(ticket.id, ticketKey(this.env))
          : ticket.qrVersion === 2
            ? ticketCredentialV2(ticket.id, ticket.credentialRevision, ticketKey(this.env))
            : null;
      if (!base || ticket.qrTokenHash !== credentialHash(base)) return null;
      if (modern ? modern.revision !== ticket.credentialRevision : ticket.qrVersion !== 1)
        return null;
    }
    return ticket;
  }
  private async inspect(
    tx: Prisma.TransactionClient,
    input: AdmissionDto,
    userId: string,
    confirm: boolean,
    manual = false,
  ) {
    const event = await lockBookingEvent(tx, input.eventId);
    const assignment = manual
      ? (await manageEvent(tx, event.id, userId), null)
      : await this.operator(tx, event.id, userId, true);
    let ticket = await this.resolve(tx, input.credential);
    if (confirm && ticket) {
      await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id"=${ticket.id}::uuid FOR UPDATE`;
      ticket = await this.resolve(tx, input.credential);
    }
    const now = await databaseNow(tx);
    const opensAt = event.admissionOpensAt ?? new Date(event.startsAt.getTime() - 7200000);
    const closesAt = event.admissionClosesAt ?? event.endsAt;
    let outcome = admissionOutcome(
      ticket,
      event.id,
      event.status === 'PUBLISHED' &&
        event.organization.status === 'APPROVED' &&
        now >= opensAt &&
        now < closesAt,
    );
    const gates = await tx.eventGate.findMany({ where: { eventId: event.id } });
    const gate = gates.find((g) => g.id === input.gateId);
    if (outcome === 'VALID' && (gates.length > 0 || input.gateId)) {
      if (
        !gate?.enabled ||
        (assignment?.gateIds.length && !assignment.gateIds.includes(gate.id)) ||
        (gate.sectionIds.length && ticket && !gate.sectionIds.includes(ticket.seat.sectionId))
      )
        outcome = 'GATE_UNAVAILABLE';
    }
    if (outcome === 'VALID' && ticket) {
      const refund = ticket.orderItem.order.refunds.find((r) =>
        ['REQUESTED', 'APPROVED', 'COMPLETED'].includes(r.status),
      );
      if (refund && ['REQUESTED', 'APPROVED', 'COMPLETED'].includes(refund.status))
        outcome = 'REFUND_PENDING';
      else if (!manual) {
        const value = input.credential.trim(),
          modern = verifyCredentialV2(value, ticketKey(this.env));
        const isCode = /^TF-/i.test(value);
        if (isCode && (!event.manualCodeAllowed || event.dynamicQrEnabled))
          outcome = 'MANUAL_DISABLED';
        else if (
          event.dynamicQrEnabled
            ? !modern || !validQrBucket(modern.bucket, true, now)
            : modern && !validQrBucket(modern.bucket, false, now)
        )
          outcome = 'QR_EXPIRED';
      }
    }
    const result: AdmissionResult = {
      outcome,
      message: admissionMessages[outcome],
      ticket:
        ticket && ticket.eventId === event.id
          ? {
              id: ticket.id,
              code: ticket.code,
              seatCode: ticket.seat.code,
              section: ticket.seat.section.name,
              status: ticket.status,
              checkedInAt: ticket.checkIn?.createdAt.toISOString() ?? null,
            }
          : null,
    };
    return { result, ticket, event };
  }
  async verify(userId: string, input: AdmissionDto) {
    return this.db.$transaction(
      async (tx) => (await this.inspect(tx, input, userId, false)).result,
    );
  }
  async confirm(userId: string, input: AdmissionDto, manualReason?: string) {
    const result = await this.db.$transaction(
      async (tx) => {
        const { result, ticket, event } = await this.inspect(
          tx,
          input,
          userId,
          true,
          !!manualReason,
        );
        if (result.outcome !== 'VALID' || !ticket) {
          if (result.outcome === 'ALREADY_USED' || result.outcome === 'EVENT_UNAVAILABLE')
            throw new ConflictException(result.message);
          throw new UnprocessableEntityException(result.message);
        }
        const now = await databaseNow(tx);
        const changed = await tx.ticket.updateMany({
          where: { id: ticket.id, eventId: event.id, status: 'VALID' },
          data: { status: 'USED' },
        });
        if (changed.count !== 1) throw new ConflictException(admissionMessages.ALREADY_USED);
        await tx.checkIn.create({
          data: {
            ticketId: ticket.id,
            staffId: userId,
            createdAt: now,
            gateId: input.gateId,
            method: manualReason
              ? 'OVERRIDE'
              : /^TF-/i.test(input.credential.trim())
                ? 'CODE'
                : 'QR',
            reason: manualReason,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: userId,
            action: 'TICKET_CHECKED_IN',
            entityType: 'Ticket',
            entityId: ticket.id,
            metadata: {
              eventId: event.id,
              ...(input.gateId ? { gateId: input.gateId } : {}),
              ...(manualReason ? { reason: manualReason } : {}),
            },
          },
        });
        const revision = await tx.event.update({
          where: { id: event.id },
          data: { checkInRevision: { increment: 1 } },
          select: { checkInRevision: true },
        });
        return {
          view: {
            ...result,
            outcome: 'CHECKED_IN' as const,
            message: admissionMessages.CHECKED_IN,
            ticket: { ...result.ticket!, status: 'USED' as const, checkedInAt: now.toISOString() },
          },
          hint: {
            eventId: event.id,
            revision: revision.checkInRevision,
            occurredAt: now.toISOString(),
          },
        };
      },
      { maxWait: 15000, timeout: 15000 },
    );
    this.publisher.checkinChanged(result.hint);
    return result.view;
  }
  async manual(eventId: string, userId: string, input: ManualAdmissionDto) {
    await manageEvent(this.db, eventId, userId);
    const ticket = await this.db.ticket.findFirst({ where: { id: input.ticketId, eventId } });
    if (!ticket) throw new UnprocessableEntityException('Vé không thuộc sự kiện.');
    return this.confirm(
      userId,
      { eventId, credential: ticket.code, ...(input.gateId ? { gateId: input.gateId } : {}) },
      input.reason,
    );
  }
  async config(eventId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const assignment = await this.operator(tx, eventId, userId);
      const e = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        include: { gates: { orderBy: { name: 'asc' } } },
      });
      return {
        title: e.title,
        status: e.status,
        opensAt: e.admissionOpensAt ?? new Date(e.startsAt.getTime() - 7200000),
        closesAt: e.admissionClosesAt ?? e.endsAt,
        dynamicQrEnabled: e.dynamicQrEnabled,
        manualCodeAllowed: e.manualCodeAllowed,
        serverTime: await databaseNow(tx),
        gates: e.gates.filter(
          (g) => !assignment.gateIds.length || assignment.gateIds.includes(g.id),
        ),
      };
    });
  }
  async events(userId: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    const events = await this.db.event.findMany({
      where:
        user.role === 'ADMIN'
          ? {}
          : user.role === 'ORGANIZER'
            ? { organization: { members: { some: { userId } } } }
            : { assignments: { some: { userId } } },
      include: { venue: true, _count: { select: { seats: true } } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    const items = [];
    for (const e of events) {
      const total = await this.db.ticket.count({
        where: { eventId: e.id, status: { in: ['VALID', 'USED'] } },
      });
      const checkedIn = await this.db.checkIn.count({ where: { ticket: { eventId: e.id } } });
      items.push({
        id: e.id,
        title: e.title,
        startsAt: e.startsAt.toISOString(),
        status: e.status,
        venueName: e.venue.name,
        totalTickets: total,
        checkedIn,
      });
    }
    return { items };
  }
  async stats(
    eventId: string,
    userId: string,
  ): Promise<AttendanceStats & { daily: { date: string; count: number }[] }> {
    return this.db.$transaction(
      async (tx) => {
        await this.operator(tx, eventId, userId);
        const event = await tx.event.findUniqueOrThrow({
            where: { id: eventId },
            select: { checkInRevision: true },
          }),
          now = await databaseNow(tx);
        const total = await tx.ticket.count({
          where: { eventId, status: { in: ['VALID', 'USED'] } },
        });
        const checkedIn = await tx.checkIn.count({ where: { ticket: { eventId } } });
        const cancelled = await tx.ticket.count({ where: { eventId, status: 'CANCELLED' } });
        const hourly = await tx.$queryRaw<
          { label: string; count: number }[]
        >`SELECT to_char(c."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD HH24:00') AS label,count(*)::int AS count FROM "CheckIn" c JOIN "Ticket" t ON t.id=c."ticketId" WHERE t."eventId"=${eventId}::uuid AND c."createdAt">=${new Date(now.getTime() - 86400000)} GROUP BY 1 ORDER BY 1`;
        return {
          eventId,
          revision: event.checkInRevision,
          serverTime: now.toISOString(),
          totalTickets: total,
          checkedIn,
          remaining: Math.max(0, total - checkedIn),
          cancelled,
          hourly,
          daily: await attendanceTrend(tx, eventId),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
