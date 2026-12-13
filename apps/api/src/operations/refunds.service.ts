import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { databaseNow } from '../booking/booking-record';
import { eventOperationLock, manageEvent } from './operations-access';
import { notify } from '../notifications/notification-delivery';
import type { RefundQueryDto, RefundReviewDto } from './operations.dto';
@Injectable()
export class RefundsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  async request(orderId: string, userId: string, reason: string) {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.order.findUnique({ where: { id: orderId } });
      if (!initial) throw new NotFoundException('Không tìm thấy đơn hàng.');
      if (initial.userId !== userId)
        throw new ForbiddenException('Chỉ người thanh toán được yêu cầu hoàn tiền.');
      await eventOperationLock(tx, initial.eventId);
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          event: true,
          refunds: { where: { kind: 'ORDER' } },
          items: { include: { ticket: true } },
        },
      });
      const existing = order.refunds[0];
      if (existing && existing.status !== 'REJECTED')
        return { id: existing.id, status: existing.status };
      if (order.status !== 'PAID')
        throw new ConflictException('Chỉ đơn đã thanh toán được yêu cầu hoàn tiền.');
      if (order.totalVnd <= 0) throw new BadRequestException('Đơn miễn phí không có tiền để hoàn.');
      if (order.event.status !== 'CANCELLED') {
        if (
          order.event.startsAt <= (await databaseNow(tx)) ||
          order.items.some(
            (i) =>
              !i.ticket ||
              i.ticket.status !== 'VALID' ||
              (i.ticket.ownerId && i.ticket.ownerId !== userId),
          )
        )
          throw new ConflictException(
            'Vé đã dùng, đã chuyển hoặc sự kiện đã bắt đầu. Liên hệ ban tổ chức.',
          );
      }
      if (
        await tx.ticketTransfer.count({
          where: {
            ticket: { orderItem: { orderId } },
            status: 'PENDING',
            expiresAt: { gt: new Date() },
          },
        })
      )
        throw new ConflictException('Hủy lời mời chuyển vé trước khi yêu cầu hoàn tiền.');
      const refund = await tx.refundRequest.upsert({
        where: { dedupeKey: `order:${orderId}` },
        create: { dedupeKey: `order:${orderId}`, orderId, reason, amountVnd: order.totalVnd },
        update: { status: 'REQUESTED', reason, reviewNote: null, reviewedBy: null },
      });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'REFUND_REQUESTED',
          entityType: 'Refund',
          entityId: refund.id,
          metadata: { orderId, amountVnd: refund.amountVnd, reason },
        },
      });
      await notify(
        tx,
        userId,
        'Đã nhận yêu cầu hoàn tiền',
        'Vé tạm ngừng check-in trong khi xét yêu cầu. Tiền chưa được chuyển hoàn.',
        `refund:${refund.id}:requested:${refund.updatedAt.getTime()}`,
        `/checkout/${orderId}`,
      );
      return { id: refund.id, status: refund.status };
    });
  }
  async list(userId: string, role: string, q: RefundQueryDto) {
    const scope =
      role === 'ADMIN'
        ? {}
        : role === 'ORGANIZER'
          ? { order: { event: { organization: { members: { some: { userId } } } } } }
          : { order: { userId } };
    const where = {
      ...scope,
      ...(q.orderId ? { orderId: q.orderId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.eventId
        ? {
            order: {
              ...(role === 'CUSTOMER'
                ? { userId }
                : role === 'ORGANIZER'
                  ? { event: { organization: { members: { some: { userId } } } } }
                  : {}),
              eventId: q.eventId,
            },
          }
        : {}),
    };
    return this.db.$transaction(async (tx) => {
      const total = await tx.refundRequest.count({ where });
      const items = await tx.refundRequest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        include: {
          order: {
            select: {
              event: { select: { title: true } },
              user: { select: { name: true, email: true } },
            },
          },
        },
      });
      return {
        items: items.map((r) => ({
          id: r.id,
          orderId: r.orderId,
          kind: r.kind,
          status: r.status,
          amountVnd: r.amountVnd,
          reason: r.reason,
          reviewNote: r.reviewNote,
          paymentReference: r.paymentReference,
          createdAt: r.createdAt,
          completedAt: r.completedAt,
          eventTitle: r.order.event.title,
          customer: r.order.user,
        })),
        pagination: {
          page: q.page,
          pageSize: q.pageSize,
          total,
          totalPages: Math.ceil(total / q.pageSize),
        },
      };
    });
  }
  async review(id: string, userId: string, input: RefundReviewDto) {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.refundRequest.findUnique({
        where: { id },
        include: { order: true },
      });
      if (!initial) throw new NotFoundException('Không tìm thấy yêu cầu.');
      await eventOperationLock(tx, initial.order.eventId);
      const event = await manageEvent(tx, initial.order.eventId, userId);
      const refund = await tx.refundRequest.findUniqueOrThrow({
        where: { id },
        include: { order: { include: { items: { include: { ticket: true } } } } },
      });
      const now = await databaseNow(tx);
      const status =
        input.action === 'APPROVE'
          ? 'APPROVED'
          : input.action === 'REJECT'
            ? 'REJECTED'
            : 'COMPLETED';
      if (input.action === 'COMPLETE') {
        const actor = await tx.user.findUniqueOrThrow({ where: { id: userId } });
        if (actor.role !== 'ADMIN')
          throw new ForbiddenException('ADMIN xác nhận chứng từ chuyển hoàn.');
      }
      if (refund.status === status) {
        if (status === 'COMPLETED' && input.paymentReference?.trim() !== refund.paymentReference)
          throw new ConflictException('Yêu cầu đã hoàn bằng mã giao dịch khác.');
        return { status };
      }
      if (input.action === 'COMPLETE') {
        if (refund.status !== 'APPROVED' || !input.paymentReference?.trim())
          throw new BadRequestException(
            'Chỉ ghi nhận đã hoàn sau khi duyệt và có mã giao dịch chuyển tiền thực tế.',
          );
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`refund-reference:${input.paymentReference.trim()}`},0))::text`;
        if (
          await tx.refundRequest.count({
            where: { paymentReference: input.paymentReference.trim(), id: { not: id } },
          })
        )
          throw new ConflictException('Mã giao dịch hoàn tiền đã được dùng.');
      } else if (refund.status !== 'REQUESTED')
        throw new ConflictException('Yêu cầu không còn chờ duyệt.');
      if (input.action === 'APPROVE' && refund.kind === 'ORDER') {
        if (
          event.status !== 'CANCELLED' &&
          refund.order.items.some(
            (i) =>
              i.ticket?.status === 'USED' ||
              (i.ticket?.ownerId && i.ticket.ownerId !== refund.order.userId),
          )
        )
          throw new ConflictException(
            'Vé đã sử dụng hoặc đã chuyển. Không thể duyệt hoàn toàn bộ đơn.',
          );
        await tx.ticket.updateMany({
          where: { orderItem: { orderId: refund.orderId }, status: 'VALID' },
          data: { status: 'CANCELLED' },
        });
        await tx.ticketTransfer.updateMany({
          where: { ticket: { orderItem: { orderId: refund.orderId } }, status: 'PENDING' },
          data: { status: 'CANCELLED', resolvedAt: now },
        });
      }
      await tx.refundRequest.update({
        where: { id },
        data: {
          status,
          reviewNote: input.note,
          reviewedBy: userId,
          ...(input.action === 'COMPLETE'
            ? { paymentReference: input.paymentReference!.trim(), completedAt: now }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: `REFUND_${status}`,
          entityType: 'Refund',
          entityId: id,
          metadata: {
            orderId: refund.orderId,
            note: input.note,
            amountVnd: refund.amountVnd,
            ...(input.paymentReference ? { paymentReference: input.paymentReference } : {}),
          },
        },
      });
      const messages = {
        APPROVED:
          refund.kind === 'ORDER'
            ? 'Yêu cầu đã duyệt. Vé đã hủy. Tiền đang chờ chuyển hoàn.'
            : 'Yêu cầu hoàn khoản thanh toán bất thường đã được duyệt. Tiền đang chờ chuyển hoàn.',
        REJECTED: `Yêu cầu chưa được chấp nhận: ${input.note}`,
        COMPLETED: `Đã ghi nhận chuyển hoàn ${refund.amountVnd.toLocaleString('vi-VN')} ₫. Mã giao dịch: ${input.paymentReference}.`,
      };
      await notify(
        tx,
        refund.order.userId,
        'Cập nhật hoàn tiền',
        messages[status],
        `refund:${id}:${status}`,
        `/checkout/${refund.orderId}`,
      );
      return { status };
    });
  }
}
