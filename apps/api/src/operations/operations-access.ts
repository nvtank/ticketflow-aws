import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { requireMember } from '../events/event-record';
export async function manageEvent(tx: Prisma.TransactionClient, eventId: string, userId: string) {
  const event = await tx.event.findUnique({ where: { id: eventId } });
  if (!event) throw new NotFoundException('Không tìm thấy sự kiện.');
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (!user?.isActive || !['ORGANIZER', 'ADMIN'].includes(user.role))
    throw new ForbiddenException();
  if (user.role !== 'ADMIN') await requireMember(tx, event.organizationId, userId);
  return event;
}
export async function eventOperationLock(tx: Prisma.TransactionClient, eventId: string) {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Event" WHERE id=${eventId}::uuid FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Không tìm thấy sự kiện.');
}
export async function ticketOperationLock(tx: Prisma.TransactionClient, ticketId: string) {
  const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new NotFoundException('Không tìm thấy vé.');
  // All administrative/ownership mutations take the event lock first. Check-in takes
  // KEY SHARE before Ticket FOR UPDATE; cancellation cannot interleave with admission.
  await eventOperationLock(tx, ticket.eventId);
  await tx.$queryRaw`SELECT id FROM "Ticket" WHERE id=${ticketId}::uuid FOR UPDATE`;
  const locked = await tx.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    include: {
      orderItem: {
        include: { order: { include: { refunds: { where: { kind: 'ORDER' } }, event: true } } },
      },
    },
  });
  return { ...locked, event: locked.orderItem.order.event };
}
