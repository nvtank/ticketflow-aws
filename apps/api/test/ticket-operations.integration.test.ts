import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bookingFixture } from './booking-fixture';
import type * as Mail from '../src/notifications/email-delivery.service';
import type * as Credential from '../src/tickets/ticket-credential';
import type * as Env from '../src/config/environment';
const require = createRequire(import.meta.url);
const { EmailDeliveryService } =
  require('../dist/notifications/email-delivery.service.js') as typeof Mail;
const { ticketCredentialV2, QR_PERIOD_MS } =
  require('../dist/tickets/ticket-credential.js') as typeof Credential;
const { parseEnvironment } = require('../dist/config/environment.js') as typeof Env;
describe('Ticket operations across real database and HTTP', () => {
  let f: Awaited<ReturnType<typeof bookingFixture>>;
  beforeAll(async () => {
    f = await bookingFixture(5);
    await f.db.user.update({ where: { id: f.ids[2]! }, data: { role: 'STAFF' } });
    await f.db.user.update({ where: { id: f.ids[3]! }, data: { role: 'ADMIN' } });
    await f.db.organizationMember.create({
      data: { organizationId: (await f.event()).organizationId, userId: f.ids[5]! },
    });
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await f?.close();
  });
  const op = (path: string) => '/api/v1/operations' + path;
  async function paid(count = 1, priceVnd = 1200000) {
    const e = await f.event(count);
    if (priceVnd !== 1200000)
      await f.db.ticketType.updateMany({ where: { eventId: e.id }, data: { priceVnd } });
    await f.db.eventStaffAssignment.create({ data: { eventId: e.id, userId: f.ids[2]! } });
    const hold = await f
      .hold(
        e.id,
        e.seats.map((s) => s.id),
      )
      .expect(201);
    const order = await f
      .http()
      .post('/api/v1/orders')
      .set(f.headers())
      .send({ holdId: hold.body.id, idempotencyKey: randomUUID() })
      .expect(201);
    const payment = await f
      .http()
      .post('/api/v1/payments/create')
      .set(f.headers())
      .send({ orderId: order.body.id, idempotencyKey: randomUUID() })
      .expect(201);
    await f
      .http()
      .post(`/api/v1/payments/${payment.body.id}/simulate`)
      .set(f.headers())
      .send({ outcome: 'success' })
      .expect(200);
    const tickets = await f.db.ticket.findMany({
      where: { eventId: e.id },
      orderBy: { id: 'asc' },
    });
    const ticket = tickets[0]!;
    return {
      e,
      orderId: order.body.id as string,
      ticket,
      tickets,
      body: { eventId: e.id, credential: ticket.code },
    };
  }
  const verify = (body: object) =>
    f.http().post('/api/v1/check-in/verify').set(f.headers(2)).send(body);
  const confirm = (body: object) =>
    f.http().post('/api/v1/check-in/confirm').set(f.headers(2)).send(body);
  async function transfer(ticketId: string) {
    const recipient = await f.db.user.findUniqueOrThrow({ where: { id: f.ids[1]! } });
    return f
      .http()
      .post(op(`/tickets/${ticketId}/transfers`))
      .set(f.headers())
      .send({ email: recipient.email })
      .expect(201);
  }
  it('validates management permissions, gate windows and QR/manual-code policy', async () => {
    const { e } = await paid();
    await f
      .http()
      .get(op(`/events/${e.id}/settings`))
      .set(f.headers())
      .expect(403);
    await f
      .http()
      .get(op(`/events/${e.id}/settings`))
      .set(f.headers(5))
      .expect(200);
    const settings = {
      opensAt: new Date(Date.now() - 1000).toISOString(),
      closesAt: e.endsAt.toISOString(),
      dynamicQrEnabled: true,
      manualCodeAllowed: true,
    };
    await f
      .http()
      .patch(op(`/events/${e.id}/settings`))
      .set(f.headers(5))
      .send(settings)
      .expect(400);
    await f
      .http()
      .patch(op(`/events/${e.id}/settings`))
      .set(f.headers(5))
      .send({ ...settings, manualCodeAllowed: false })
      .expect(200);
    await f
      .http()
      .patch(op(`/events/${e.id}/settings`))
      .set(f.headers(5))
      .send({ ...settings, opensAt: e.endsAt.toISOString(), closesAt: settings.opensAt })
      .expect(400);
  });
  it('enforces admission time on both verification and confirmation', async () => {
    const x = await paid();
    await f.db.event.update({
      where: { id: x.e.id },
      data: { admissionOpensAt: new Date(Date.now() + 60000) },
    });
    expect((await verify(x.body).expect(201)).body.outcome).toBe('EVENT_UNAVAILABLE');
    await confirm(x.body).expect(409);
    await f.db.event.update({
      where: { id: x.e.id },
      data: {
        admissionOpensAt: new Date(Date.now() - 60000),
        admissionClosesAt: new Date(Date.now() - 1000),
      },
    });
    expect((await verify(x.body).expect(201)).body.outcome).toBe('EVENT_UNAVAILABLE');
  });
  it('lets admin scan normally while organizer access remains scoped to membership', async () => {
    const x = await paid(),
      ticket = await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers()).expect(200);
    await f.db.user.update({ where: { id: f.ids[4]! }, data: { role: 'ORGANIZER' } });
    try {
      await f.http().get(`/api/v1/check-in/events/${x.e.id}/config`).set(f.headers(4)).expect(403);
      await f.http().get(`/api/v1/check-in/events/${x.e.id}/config`).set(f.headers(5)).expect(200);
      await f
        .http()
        .post('/api/v1/check-in/confirm')
        .set(f.headers(3))
        .send({ eventId: x.e.id, credential: ticket.body.qrCredential })
        .expect(201);
      const row = await f.db.checkIn.findUniqueOrThrow({ where: { ticketId: x.ticket.id } });
      expect(row.method).toBe('QR');
      expect(row.staffId).toBe(f.ids[3]);
    } finally {
      await f.db.user.update({ where: { id: f.ids[4]! }, data: { role: 'CUSTOMER' } });
    }
  });
  it('requires an enabled assigned gate and rejects a section from another event', async () => {
    const x = await paid(),
      other = await f.event();
    await f
      .http()
      .post(op(`/events/${x.e.id}/gates`))
      .set(f.headers(5))
      .send({ name: 'Invalid gate', enabled: true, sectionIds: [other.seats[0]!.sectionId] })
      .expect(400);
    const result = await f
      .http()
      .post(op(`/events/${x.e.id}/gates`))
      .set(f.headers(5))
      .send({ name: 'Gate A', enabled: true, sectionIds: [] })
      .expect(201);
    const gateId = result.body.gates[0].id as string;
    expect((await verify(x.body).expect(201)).body.outcome).toBe('GATE_UNAVAILABLE');
    expect((await verify({ ...x.body, gateId }).expect(201)).body.outcome).toBe('VALID');
    await f
      .http()
      .patch(op(`/events/${x.e.id}/gates/${gateId}`))
      .set(f.headers(5))
      .send({ name: 'Gate A', enabled: false, sectionIds: [] })
      .expect(200);
    expect((await verify({ ...x.body, gateId }).expect(201)).body.outcome).toBe('GATE_UNAVAILABLE');
  });
  it('restricts staff to their assigned gates and ticket sections', async () => {
    const x = await paid();
    const sectionId = x.e.seats[0]!.sectionId;
    const a = await f.db.eventGate.create({
      data: { eventId: x.e.id, name: 'A', sectionIds: [sectionId] },
    });
    const b = await f.db.eventGate.create({ data: { eventId: x.e.id, name: 'B' } });
    await f
      .http()
      .patch(op(`/events/${x.e.id}/staff/${f.ids[2]}/gates`))
      .set(f.headers(5))
      .send({ gateIds: [a.id] })
      .expect(200);
    expect((await verify({ ...x.body, gateId: b.id }).expect(201)).body.outcome).toBe(
      'GATE_UNAVAILABLE',
    );
    expect((await verify({ ...x.body, gateId: a.id }).expect(201)).body.outcome).toBe('VALID');
    const config = await f
      .http()
      .get(`/api/v1/check-in/events/${x.e.id}/config`)
      .set(f.headers(2))
      .expect(200);
    expect(config.body.gates.map((g: { id: string }) => g.id)).toEqual([a.id]);
  });
  it('rejects stale dynamic QR, static QR and code bypass while accepting fresh QR', async () => {
    const x = await paid();
    const old = await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers()).expect(200);
    await f.db.event.update({
      where: { id: x.e.id },
      data: { dynamicQrEnabled: true, manualCodeAllowed: false },
    });
    const fresh = await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers()).expect(200);
    expect(fresh.body.dynamicQr).toBe(true);
    expect((await verify(x.body)).body.outcome).toBe('MANUAL_DISABLED');
    expect((await verify({ ...x.body, credential: old.body.qrCredential })).body.outcome).toBe(
      'QR_EXPIRED',
    );
    const stale = ticketCredentialV2(
      x.ticket.id,
      1,
      process.env.TICKET_SIGNING_KEY!,
      Math.floor(Date.now() / QR_PERIOD_MS) - 3,
    );
    expect((await verify({ ...x.body, credential: stale })).body.outcome).toBe('QR_EXPIRED');
    expect((await verify({ ...x.body, credential: fresh.body.qrCredential })).body.outcome).toBe(
      'VALID',
    );
  });
  it('reissues both QR and manual code and rejects old credentials permanently', async () => {
    const x = await paid(),
      old = await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers()).expect(200);
    await f
      .http()
      .post(op(`/tickets/${x.ticket.id}/reissue`))
      .set(f.headers(1))
      .send({ reason: 'Tôi nghi ngờ mã đã bị lộ' })
      .expect(403);
    await f
      .http()
      .post(op(`/tickets/${x.ticket.id}/reissue`))
      .set(f.headers())
      .send({ reason: 'Tôi nghi ngờ mã đã bị lộ' })
      .expect(201);
    const fresh = await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers()).expect(200);
    expect(fresh.body.code).not.toBe(x.ticket.code);
    expect((await verify(x.body)).body.outcome).toBe('INVALID');
    expect((await verify({ ...x.body, credential: old.body.qrCredential })).body.outcome).toBe(
      'INVALID',
    );
    expect((await verify({ ...x.body, credential: fresh.body.qrCredential })).body.outcome).toBe(
      'VALID',
    );
  });
  it('accepts a transfer exactly once, changes ownership and preserves original payment privacy', async () => {
    const x = await paid(),
      invitation = await transfer(x.ticket.id);
    await f
      .http()
      .post(op(`/transfers/${invitation.body.id}/accept`))
      .set(f.headers(4))
      .expect(403);
    const replies = await Promise.all(
      [1, 2].map(() =>
        f
          .http()
          .post(op(`/transfers/${invitation.body.id}/accept`))
          .set(f.headers(1)),
      ),
    );
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
    await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers()).expect(403);
    const ticket = await f
      .http()
      .get(`/api/v1/tickets/${x.ticket.id}`)
      .set(f.headers(1))
      .expect(200);
    expect(ticket.body.isOriginalBuyer).toBe(false);
    await f.http().get(`/api/v1/orders/${x.orderId}`).set(f.headers(1)).expect(403);
    expect((await verify(x.body)).body.outcome).toBe('INVALID');
    expect((await verify({ ...x.body, credential: ticket.body.qrCredential })).body.outcome).toBe(
      'VALID',
    );
  });
  it('cancels/expirs invitations and blocks transfer of used tickets', async () => {
    const x = await paid(),
      invite = await transfer(x.ticket.id);
    await f
      .http()
      .post(op(`/transfers/${invite.body.id}/cancel`))
      .set(f.headers())
      .expect(201);
    await f
      .http()
      .post(op(`/transfers/${invite.body.id}/accept`))
      .set(f.headers(1))
      .expect(409);
    const second = await transfer(x.ticket.id);
    await f.db.ticketTransfer.update({
      where: { id: second.body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(
      (
        await f
          .http()
          .post(op(`/transfers/${second.body.id}/accept`))
          .set(f.headers(1))
          .expect(201)
      ).body.status,
    ).toBe('EXPIRED');
    await confirm(x.body).expect(201);
    const recipient = await f.db.user.findUniqueOrThrow({ where: { id: f.ids[1]! } });
    await f
      .http()
      .post(op(`/tickets/${x.ticket.id}/transfers`))
      .set(f.headers())
      .send({ email: recipient.email })
      .expect(409);
  });
  it('serializes admission against transfer so an old credential cannot enter after ownership changes', async () => {
    const x = await paid(),
      invite = await transfer(x.ticket.id);
    const [admit, accept] = await Promise.all([
      confirm(x.body),
      f
        .http()
        .post(op(`/transfers/${invite.body.id}/accept`))
        .set(f.headers(1)),
    ]);
    expect([admit.status, accept.status].filter((s) => s === 201)).toHaveLength(1);
    expect([admit.status, accept.status].every((s) => [201, 409, 422].includes(s))).toBe(true);
    const t = await f.db.ticket.findUniqueOrThrow({ where: { id: x.ticket.id } });
    expect(t.status === 'USED' ? t.ownerId === f.ids[0] : t.ownerId === f.ids[1]).toBe(true);
  });
  it('reserves refund tickets, rejects unauthorized reviews and completes only with admin receipt', async () => {
    const x = await paid(2);
    await f
      .http()
      .post(op(`/orders/${x.orderId}/refund`))
      .set(f.headers(1))
      .send({ reason: 'Tôi không thể tham gia sự kiện' })
      .expect(403);
    const request = await f
      .http()
      .post(op(`/orders/${x.orderId}/refund`))
      .set(f.headers())
      .send({ reason: 'Tôi không thể tham gia sự kiện' })
      .expect(201);
    expect((await verify(x.body)).body.outcome).toBe('REFUND_PENDING');
    expect(
      (await f.http().get(`/api/v1/tickets/${x.ticket.id}`).set(f.headers())).body.qrCredential,
    ).toBeNull();
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers())
      .send({ action: 'APPROVE', note: 'Chấp nhận theo chính sách sự kiện' })
      .expect(403);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(5))
      .send({ action: 'APPROVE', note: 'Chấp nhận theo chính sách sự kiện' })
      .expect(201);
    expect(await f.db.ticket.count({ where: { eventId: x.e.id, status: 'CANCELLED' } })).toBe(2);
    const complete = {
      action: 'COMPLETE',
      note: 'Đã kiểm tra chứng từ chuyển tiền thực tế',
      paymentReference: 'refund-' + randomUUID(),
    };
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(5))
      .send(complete)
      .expect(403);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(3))
      .send({ ...complete, paymentReference: undefined })
      .expect(400);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(3))
      .send(complete)
      .expect(201);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(5))
      .send(complete)
      .expect(403);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(3))
      .send({ ...complete, paymentReference: 'different-' + randomUUID() })
      .expect(409);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(3))
      .send(complete)
      .expect(201);
    const report = await f
      .http()
      .get(op(`/events/${x.e.id}/report`))
      .set(f.headers(5))
      .expect(200);
    expect(report.body.netRevenueVnd).toBe(0);
    expect(report.body.refundedVnd).toBe(2400000);
    expect(
      await f.db.auditLog.count({
        where: { entityId: request.body.id, action: 'REFUND_COMPLETED' },
      }),
    ).toBe(1);
  });
  it('rejects refund requests with transferred tickets and restores QR when request is rejected', async () => {
    const x = await paid(),
      request = await f
        .http()
        .post(op(`/orders/${x.orderId}/refund`))
        .set(f.headers())
        .send({ reason: 'Yêu cầu hoàn vì lịch cá nhân thay đổi' })
        .expect(201);
    await f
      .http()
      .post(op(`/refunds/${request.body.id}/review`))
      .set(f.headers(5))
      .send({ action: 'REJECT', note: 'Không thuộc điều kiện hoàn trong chính sách' })
      .expect(201);
    expect((await verify(x.body)).body.outcome).toBe('VALID');
    const invite = await transfer(x.ticket.id);
    await f
      .http()
      .post(op(`/transfers/${invite.body.id}/accept`))
      .set(f.headers(1))
      .expect(201);
    await f
      .http()
      .post(op(`/orders/${x.orderId}/refund`))
      .set(f.headers())
      .send({ reason: 'Yêu cầu hoàn sau khi chuyển cho bạn' })
      .expect(409);
  });
  it('cancels free tickets without creating a zero-value refund or rolling back cancellation', async () => {
    const x = await paid(1, 0);
    await f
      .http()
      .post(op(`/orders/${x.orderId}/refund`))
      .set(f.headers())
      .send({ reason: 'Không thể tham dự sự kiện miễn phí' })
      .expect(400);
    await f
      .http()
      .post(op(`/events/${x.e.id}/actions`))
      .set(f.headers(5))
      .send({ action: 'CANCEL', reason: 'Sự kiện miễn phí đã bị hủy theo kế hoạch mới' })
      .expect(201);
    expect((await f.db.ticket.findUniqueOrThrow({ where: { id: x.ticket.id } })).status).toBe(
      'CANCELLED',
    );
    expect(await f.db.refundRequest.count({ where: { orderId: x.orderId } })).toBe(0);
  });
  it('postpones, reschedules and cancels with persisted notifications and automatic refund requests', async () => {
    const x = await paid(),
      recipient = await transfer(x.ticket.id);
    await f
      .http()
      .post(op(`/events/${x.e.id}/actions`))
      .set(f.headers(5))
      .send({ action: 'POSTPONE', reason: 'Tạm hoãn do điều kiện địa điểm thay đổi' })
      .expect(201);
    expect((await verify(x.body)).body.outcome).toBe('EVENT_UNAVAILABLE');
    await f.http().get(`/api/v1/events/${x.e.slug}`).expect(200);
    await f
      .http()
      .post(op(`/events/${x.e.id}/actions`))
      .set(f.headers(5))
      .send({
        action: 'RESCHEDULE',
        reason: 'Công bố lịch mới sau khi xác nhận địa điểm',
        startsAt: new Date(Date.now() + 86400000 * 4).toISOString(),
        endsAt: new Date(Date.now() + 86400000 * 5).toISOString(),
      })
      .expect(201);
    await f
      .http()
      .post(op(`/events/${x.e.id}/actions`))
      .set(f.headers(5))
      .send({ action: 'CANCEL', reason: 'Sự kiện không thể tiếp tục theo kế hoạch' })
      .expect(201);
    expect((await f.db.ticket.findUniqueOrThrow({ where: { id: x.ticket.id } })).status).toBe(
      'CANCELLED',
    );
    expect(
      (await f.db.refundRequest.findUniqueOrThrow({ where: { dedupeKey: `order:${x.orderId}` } }))
        .status,
    ).toBe('REQUESTED');
    expect(
      (await f.db.ticketTransfer.findUniqueOrThrow({ where: { id: recipient.body.id } })).status,
    ).toBe('CANCELLED');
    expect(
      await f.db.emailDelivery.count({ where: { dedupeKey: { startsWith: `event:${x.e.id}:` } } }),
    ).toBe(3);
  });
  it('requires manager approval/reason for manual admission and exports audited gate history', async () => {
    const x = await paid();
    await f.db.event.update({
      where: { id: x.e.id },
      data: { dynamicQrEnabled: true, manualCodeAllowed: false },
    });
    const gate = await f.db.eventGate.create({ data: { eventId: x.e.id, name: 'VIP gate' } });
    const body = {
      ticketId: x.ticket.id,
      gateId: gate.id,
      reason: 'Khách hết pin, đã đối chiếu thông tin đặt vé',
    };
    await f
      .http()
      .post(op(`/events/${x.e.id}/manual-admission`))
      .set(f.headers(2))
      .send(body)
      .expect(403);
    await f
      .http()
      .post(op(`/events/${x.e.id}/manual-admission`))
      .set(f.headers(5))
      .send({ ...body, reason: 'short' })
      .expect(400);
    await f
      .http()
      .post(op(`/events/${x.e.id}/manual-admission`))
      .set(f.headers(5))
      .send(body)
      .expect(201);
    const checkin = await f.db.checkIn.findUniqueOrThrow({ where: { ticketId: x.ticket.id } });
    expect(checkin.method).toBe('OVERRIDE');
    expect(checkin.reason).toBe(body.reason);
    expect(checkin.gateId).toBe(gate.id);
    const guests = await f
      .http()
      .get(op(`/events/${x.e.id}/guests?status=USED`))
      .set(f.headers(2))
      .expect(200);
    expect(guests.body.items[0].gate).toBe('VIP gate');
    const report = await f
      .http()
      .get(op(`/events/${x.e.id}/report`))
      .set(f.headers(5))
      .expect(200);
    expect(report.body.rows[0].count).toBe(1);
    expect(report.body.peak.count).toBe(1);
    await f
      .http()
      .get(op(`/events/${x.e.id}/guests/export`))
      .set(f.headers(2))
      .expect(403);
    const csv = await f
      .http()
      .get(op(`/events/${x.e.id}/guests/export`))
      .set(f.headers(5))
      .expect(200);
    expect(csv.body.csv).toContain('VIP gate');
    expect(csv.body.csv).toContain(body.reason);
    await f
      .http()
      .get(op(`/events/${x.e.id}/report`))
      .set(f.headers(4))
      .expect(403);
  });
  it('queues reminders once per schedule revision without sending when email is disabled', async () => {
    const x = await paid();
    await f.db.event.update({
      where: { id: x.e.id },
      data: {
        startsAt: new Date(Date.now() + 3600000),
        salesEndAt: new Date(Date.now() + 1800000),
      },
    });
    const service = f.app.get(EmailDeliveryService);
    await service.reminders();
    await service.reminders();
    expect(
      await f.db.emailDelivery.count({ where: { dedupeKey: `reminder:${x.e.id}:0:${f.ids[0]}` } }),
    ).toBe(1);
    const receipt = await f.db.emailDelivery.findUniqueOrThrow({
      where: { dedupeKey: `receipt:${x.orderId}` },
    });
    expect(receipt.status).toBe('PENDING');
  });
  it('uses durable claims, retries provider failures and marks only confirmed sends as sent', async () => {
    const delivery = await f.db.emailDelivery.create({
      data: {
        userId: f.ids[0]!,
        to: 'test@example.com',
        subject: 'Worker fixture',
        text: 'Fixture body',
        dedupeKey: randomUUID(),
      },
    });
    // Temporarily defer unrelated fixture mails so this test only exercises its own delivery.
    const unrelated = await f.db.emailDelivery.findMany({
      where: { id: { not: delivery.id }, status: 'PENDING' },
      select: { id: true },
    });
    await f.db.emailDelivery.updateMany({
      where: { id: { in: unrelated.map((m) => m.id) } },
      data: { nextAttemptAt: new Date(Date.now() + 86400000) },
    });
    const env = parseEnvironment({
      ...process.env,
      EMAIL_PROVIDER: 'resend',
      EMAIL_API_KEY: 'test-only',
      EMAIL_FROM: 'test@example.com',
    });
    const service = new EmailDeliveryService(f.db, env);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'provider-fixture-id' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetcher);
    await service.tick();
    let row = await f.db.emailDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
    expect(row.status).toBe('PENDING');
    expect(row.attempts).toBe(1);
    expect(row.lastError).toBe('provider-http-503');
    await f.db.emailDelivery.update({
      where: { id: row.id },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });
    await service.tick();
    row = await f.db.emailDelivery.findUniqueOrThrow({ where: { id: delivery.id } });
    expect(row.status).toBe('SENT');
    expect(row.providerId).toBe('provider-fixture-id');
    expect(fetcher.mock.calls[0]?.[1].headers['Idempotency-Key']).toBe(delivery.id);
    expect(fetcher.mock.calls[1]?.[1].headers['Idempotency-Key']).toBe(delivery.id);
    vi.unstubAllGlobals();
  });
});
