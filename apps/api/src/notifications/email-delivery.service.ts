import {
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ENVIRONMENT } from '../config/configuration.module';
import type { Environment } from '../config/environment';
import { notify } from './notification-delivery';
import { ownedTicket } from '../tickets/ticket-owner';
import type { EmailDelivery } from '../generated/prisma/client';
@Injectable()
export class EmailDeliveryService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private active?: Promise<void>;
  private lastReminder = 0;
  private readonly logger = new Logger(EmailDeliveryService.name);
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
  ) {}
  onModuleInit() {
    if (this.env.NOTIFICATION_INTERVAL_MS > 0) {
      this.timer = setInterval(() => {
        if (!this.active)
          this.active = this.tick()
            .catch(() => {
              this.logger.warn('Notification worker failed; pending deliveries remain queued.');
            })
            .finally(() => {
              this.active = undefined;
            });
      }, this.env.NOTIFICATION_INTERVAL_MS);
      this.timer.unref();
    }
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.active;
  }
  async reminders(now = new Date()) {
    const events = await this.db.event.findMany({
      where: {
        status: 'PUBLISHED',
        startsAt: { gt: now, lte: new Date(now.getTime() + 86400000) },
      },
      orderBy: { startsAt: 'asc' },
      take: 100,
    });
    for (const event of events) {
      const tickets = await this.db.ticket.findMany({
        where: { eventId: event.id, status: 'VALID' },
        select: { ownerId: true, orderItem: { select: { order: { select: { userId: true } } } } },
      });
      const owners = new Set(tickets.map((t) => t.ownerId ?? t.orderItem.order.userId));
      for (const id of owners)
        await this.db.$transaction(async (tx) => {
          // Event lock serializes reminders with cancellation and rescheduling.
          await tx.$queryRaw`SELECT id FROM "Event" WHERE id=${event.id}::uuid FOR KEY SHARE`;
          const current = await tx.event.findUniqueOrThrow({ where: { id: event.id } });
          if (current.status !== 'PUBLISHED' || current.scheduleRevision !== event.scheduleRevision)
            return;
          if (
            !(await tx.ticket.count({
              where: { eventId: event.id, status: 'VALID', ...ownedTicket(id) },
            }))
          )
            return;
          await notify(
            tx,
            id,
            'Sự kiện sắp diễn ra',
            `${event.title} bắt đầu lúc ${event.startsAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}. Hãy chuẩn bị vé và đến cổng sớm.`,
            `reminder:${event.id}:${event.scheduleRevision}:${id}`,
          );
        });
    }
  }
  async tick() {
    if (Date.now() - this.lastReminder > 60000) {
      await this.reminders();
      this.lastReminder = Date.now();
    }
    if (this.env.EMAIL_PROVIDER === 'disabled') return;
    const rows = await this.db.$queryRaw<EmailDelivery[]>`
      UPDATE "EmailDelivery" SET status='SENDING', "lockedAt"=clock_timestamp(), attempts=attempts+1
      WHERE id IN (SELECT id FROM "EmailDelivery" WHERE attempts<5 AND
        ((status='PENDING' AND "nextAttemptAt"<=clock_timestamp()) OR
         (status='SENDING' AND "lockedAt"<clock_timestamp()-interval '5 minutes'))
        ORDER BY "nextAttemptAt",id FOR UPDATE SKIP LOCKED LIMIT 10) RETURNING *`;
    for (const mail of rows) {
      try {
        const href = new URL('/notifications', this.env.PAYMENT_RETURN_ORIGIN).href;
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: AbortSignal.timeout(15000),
          headers: {
            Authorization: `Bearer ${this.env.EMAIL_API_KEY}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': mail.id,
          },
          body: JSON.stringify({
            from: this.env.EMAIL_FROM,
            to: [mail.to],
            subject: mail.subject,
            text: `${mail.text}\n${href}`,
          }),
        });
        if (!response.ok) throw new Error(`provider-http-${response.status}`);
        const result = (await response.json()) as { id?: string };
        if (!result.id) throw new Error('provider-invalid-response');
        await this.db.emailDelivery.updateMany({
          where: { id: mail.id, status: 'SENDING', attempts: mail.attempts },
          data: {
            status: 'SENT',
            providerId: result.id,
            sentAt: new Date(),
            lockedAt: null,
            lastError: null,
          },
        });
      } catch (error) {
        const safeError =
          error instanceof Error && /^provider-http-\d+$/.test(error.message)
            ? error.message
            : 'delivery-failed';
        await this.db.emailDelivery.updateMany({
          where: { id: mail.id, status: 'SENDING', attempts: mail.attempts },
          data: {
            status: mail.attempts >= 5 ? 'FAILED' : 'PENDING',
            lockedAt: null,
            lastError: safeError,
            nextAttemptAt: new Date(Date.now() + 60000 * 2 ** mail.attempts),
          },
        });
      }
    }
    // A process may have crashed on its final attempt.
    await this.db.emailDelivery.updateMany({
      where: {
        status: 'SENDING',
        attempts: { gte: 5 },
        lockedAt: { lt: new Date(Date.now() - 300000) },
      },
      data: { status: 'FAILED', lastError: 'delivery-uncertain' },
    });
  }
}
