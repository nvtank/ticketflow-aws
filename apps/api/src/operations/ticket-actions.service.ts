import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ENVIRONMENT } from '../config/configuration.module';
import type { Environment } from '../config/environment';
import type { Prisma } from '../generated/prisma/client';
import { databaseNow } from '../booking/booking-record';
import { ticketOwnerId } from '../tickets/ticket-owner';
import { credentialHash, ticketCredentialV2, ticketKey } from '../tickets/ticket-credential';
import { notify } from '../notifications/notification-delivery';
import { ticketOperationLock } from './operations-access';
export function rotatedCredential(ticket: { id: string; credentialRevision: number }, key: string) {
  const revision = ticket.credentialRevision + 1;
  return {
    credentialRevision: revision,
    qrVersion: 2,
    code: 'TF-' + randomUUID().replaceAll('-', '').toUpperCase(),
    qrTokenHash: credentialHash(ticketCredentialV2(ticket.id, revision, key)),
  };
}
@Injectable()
export class TicketActionsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
  ) {}
  private async audit(
    tx: Prisma.TransactionClient,
    actorId: string,
    id: string,
    action: string,
    metadata: Prisma.InputJsonObject,
  ) {
    await tx.auditLog.create({
      data: { actorId, entityType: 'Ticket', entityId: id, action, metadata },
    });
  }
  async reissue(id: string, userId: string, reason: string) {
    return this.db.$transaction(async (tx) => {
      const t = await ticketOperationLock(tx, id);
      if (ticketOwnerId(t) !== userId) throw new ForbiddenException('Bạn không sở hữu vé này.');
      if (
        t.status !== 'VALID' ||
        t.event.endsAt <= (await databaseNow(tx)) ||
        t.event.status !== 'PUBLISHED' ||
        t.orderItem.order.refunds.some((r) =>
          ['REQUESTED', 'APPROVED', 'COMPLETED'].includes(r.status),
        )
      )
        throw new ConflictException('Vé hiện không được cấp lại.');
      await tx.ticket.update({ where: { id }, data: rotatedCredential(t, ticketKey(this.env)) });
      await tx.ticketTransfer.updateMany({
        where: { ticketId: id, status: 'PENDING' },
        data: { status: 'CANCELLED', resolvedAt: new Date() },
      });
      await this.audit(tx, userId, id, 'TICKET_REISSUED', { reason });
      await notify(
        tx,
        userId,
        'Mã vé đã được cấp lại',
        'QR và mã nhập tay cũ đã bị thu hồi. Hãy mở lại vé để dùng mã mới.',
        `reissue:${id}:${t.credentialRevision + 1}`,
        `/my-tickets/${id}`,
      );
      return { reissued: true };
    });
  }
  async createTransfer(id: string, userId: string, emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    return this.db.$transaction(async (tx) => {
      const t = await ticketOperationLock(tx, id),
        now = await databaseNow(tx);
      if (ticketOwnerId(t) !== userId) throw new ForbiddenException('Bạn không sở hữu vé này.');
      if (
        t.status !== 'VALID' ||
        t.event.status !== 'PUBLISHED' ||
        t.event.startsAt <= now ||
        t.orderItem.order.refunds.some((r) =>
          ['REQUESTED', 'APPROVED', 'COMPLETED'].includes(r.status),
        )
      )
        throw new ConflictException(
          'Vé đã sử dụng, đang hoàn tiền hoặc sự kiện không còn cho phép chuyển vé.',
        );
      const recipient = await tx.user.findUnique({ where: { email } });
      if (!recipient?.isActive || recipient.role !== 'CUSTOMER')
        throw new BadRequestException(
          'Người nhận cần đăng ký tài khoản khách hàng đang hoạt động bằng email này.',
        );
      if (recipient.id === userId)
        throw new BadRequestException('Không thể chuyển vé cho chính mình.');
      await tx.ticketTransfer.updateMany({
        where: { ticketId: id, status: 'PENDING', expiresAt: { lte: now } },
        data: { status: 'EXPIRED', resolvedAt: now },
      });
      if (await tx.ticketTransfer.count({ where: { ticketId: id, status: 'PENDING' } }))
        throw new ConflictException(
          'Vé đang có lời mời chuyển. Hãy hủy lời mời trước khi tạo mới.',
        );
      const transfer = await tx.ticketTransfer.create({
        data: {
          ticketId: id,
          senderId: userId,
          recipientEmail: email,
          recipientId: recipient.id,
          expiresAt: new Date(Math.min(now.getTime() + 86400000, t.event.startsAt.getTime())),
        },
      });
      await notify(
        tx,
        recipient.id,
        'Bạn được mời nhận vé',
        `Bạn có lời mời nhận vé ${t.event.title}. Xác nhận trước ${transfer.expiresAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`,
        `transfer-invite:${transfer.id}`,
        '/my-tickets/transfers',
      );
      await this.audit(tx, userId, id, 'TICKET_TRANSFER_REQUESTED', {
        transferId: transfer.id,
        recipientId: recipient.id,
      });
      return { id: transfer.id, status: transfer.status, expiresAt: transfer.expiresAt };
    });
  }
  async transfers(userId: string, page: number, pageSize: number) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    const where = {
      OR: [{ senderId: userId }, { recipientId: userId, recipientEmail: user.email }],
    };
    return this.db.$transaction(async (tx) => {
      const total = await tx.ticketTransfer.count({ where });
      const records = await tx.ticketTransfer.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: pageSize,
        skip: (page - 1) * pageSize,
        include: {
          ticket: {
            include: {
              orderItem: {
                include: { order: { include: { event: { select: { title: true } } } } },
              },
              seat: { select: { code: true } },
            },
          },
        },
      });
      const now = await databaseNow(tx);
      return {
        items: records.map((r) => ({
          id: r.id,
          ticketId: r.ticketId,
          eventTitle: r.ticket.orderItem.order.event.title,
          seatCode: r.ticket.seat.code,
          status: r.status === 'PENDING' && r.expiresAt <= now ? 'EXPIRED' : r.status,
          recipientEmail: r.recipientEmail,
          incoming: r.recipientId === userId,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt,
        })),
        pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      };
    });
  }
  async resolveTransfer(id: string, userId: string, accept: boolean) {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.ticketTransfer.findUnique({ where: { id } });
      if (!initial) throw new NotFoundException('Không tìm thấy lời mời.');
      const t = await ticketOperationLock(tx, initial.ticketId),
        now = await databaseNow(tx);
      const transfer = await tx.ticketTransfer.findUniqueOrThrow({ where: { id } });
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const recipient =
        user.isActive &&
        user.role === 'CUSTOMER' &&
        transfer.recipientId === userId &&
        user.email === transfer.recipientEmail;
      if (accept ? !recipient : !(recipient || transfer.senderId === userId))
        throw new ForbiddenException();
      if (transfer.status !== 'PENDING') throw new ConflictException('Lời mời đã được xử lý.');
      if (transfer.expiresAt <= now) {
        await tx.ticketTransfer.update({
          where: { id },
          data: { status: 'EXPIRED', resolvedAt: now },
        });
        return { status: 'EXPIRED' };
      }
      if (!accept) {
        await tx.ticketTransfer.update({
          where: { id },
          data: { status: 'CANCELLED', resolvedAt: now },
        });
        await this.audit(tx, userId, t.id, 'TICKET_TRANSFER_CANCELLED', { transferId: id });
        return { status: 'CANCELLED' };
      }
      if (
        ticketOwnerId(t) !== transfer.senderId ||
        t.status !== 'VALID' ||
        t.event.status !== 'PUBLISHED' ||
        t.event.startsAt <= now ||
        t.orderItem.order.refunds.some((r) =>
          ['REQUESTED', 'APPROVED', 'COMPLETED'].includes(r.status),
        )
      )
        throw new ConflictException('Vé không còn đủ điều kiện chuyển.');
      await tx.ticket.update({
        where: { id: t.id },
        data: { ownerId: userId, ...rotatedCredential(t, ticketKey(this.env)) },
      });
      await tx.ticketTransfer.update({
        where: { id },
        data: { status: 'ACCEPTED', resolvedAt: now },
      });
      await this.audit(tx, userId, t.id, 'TICKET_TRANSFER_ACCEPTED', {
        transferId: id,
        senderId: transfer.senderId,
        recipientId: userId,
      });
      await notify(
        tx,
        userId,
        'Đã nhận vé',
        `Vé ${t.event.title} đã thuộc tài khoản của bạn. Mã vé mới đã được phát hành.`,
        `transfer-accepted:${id}:recipient`,
        `/my-tickets/${t.id}`,
      );
      await notify(
        tx,
        transfer.senderId,
        'Đã chuyển vé',
        'Người nhận đã nhận vé. QR và mã vé trước đó đã bị thu hồi.',
        `transfer-accepted:${id}:sender`,
      );
      return { status: 'ACCEPTED' };
    });
  }
}
