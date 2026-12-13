import type { Prisma } from '../generated/prisma/client';
export async function notify(
  tx: Prisma.TransactionClient,
  userId: string,
  title: string,
  message: string,
  dedupeKey: string,
  href = '/my-tickets',
) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) return;
  await tx.notification.upsert({
    where: { dedupeKey },
    update: {},
    create: { userId, title, message, dedupeKey, href },
  });
  // Written in the business transaction; never make network calls before commit.
  await tx.emailDelivery.upsert({
    where: { dedupeKey },
    update: {},
    create: {
      userId,
      to: user.email,
      subject: title,
      text: `${message}\n\nMở vé và thông báo trong tài khoản TixFlow.`,
      dedupeKey,
    },
  });
}
