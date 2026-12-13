import type { Prisma } from '../generated/prisma/client';
export const ownedTicket = (userId: string): Prisma.TicketWhereInput => ({
  OR: [{ ownerId: userId }, { ownerId: null, orderItem: { order: { userId } } }],
});
export const ticketOwnerId = (ticket: {
  ownerId: string | null;
  orderItem: { order: { userId: string } };
}) => ticket.ownerId ?? ticket.orderItem.order.userId;
