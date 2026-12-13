import { execFileSync } from 'node:child_process';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const password = 'TixFlowDemo!2026',
  origin = process.env.TIXFLOW_E2E_WEB_ORIGIN ?? 'http://127.0.0.1:3000',
  api = origin + '/api/v1';
const roles = ['customer', 'customer2', 'staff', 'organizer', 'admin'] as const;
type Role = (typeof roles)[number];
test.describe.configure({ mode: 'serial' });
const contexts = {} as Record<Role, BrowserContext>,
  tokens = {} as Record<Role, string>,
  pages = {} as Record<Role, Page>;
async function call(role: Role, method: string, path: string, data?: unknown) {
  const response = await contexts[role].request.fetch(api + path, {
    method,
    data,
    headers: { Authorization: `Bearer ${tokens[role]}` },
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return response.status() === 204 ? undefined : response.json();
}
test.beforeAll(async ({ browser }, info) => {
  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://tixflow_test:tixflow_test_only@127.0.0.1:55432/tixflow_test';
  const parsed = new URL(url);
  if (
    !['127.0.0.1', 'localhost'].includes(parsed.hostname) ||
    parsed.port !== '55432' ||
    parsed.pathname !== '/tixflow_test'
  )
    throw new Error('Requires isolated test DB.');
  execFileSync('pnpm', ['--filter', '@tixflow/api', 'exec', 'node', 'dist/seed.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: url,
      DEMO_PASSWORD: password,
      TICKET_SIGNING_KEY: 'test-only-persistent-ticket-signing-key-for-isolated-database-2026',
    },
    stdio: 'pipe',
  });
  for (const role of roles) {
    contexts[role] = await browser.newContext({
      baseURL: origin,
      viewport: info.project.name.includes('mobile')
        ? { width: 390, height: 844 }
        : { width: 1440, height: 1000 },
    });
    const response = await contexts[role].request.post(api + '/auth/login', {
      data: { email: `${role}@tixflow.local`, password },
      headers: { Origin: origin },
    });
    expect(response.ok(), `Login ${role}: ${await response.text()}`).toBe(true);
    tokens[role] = (await response.json()).accessToken as string;
    pages[role] = await contexts[role].newPage();
  }
});
test.afterAll(async () => {
  for (const context of Object.values(contexts)) await context.close();
});
async function purchase() {
  const organization = (await call('organizer', 'GET', '/organizations/me'))[0];
  const stamp = Date.now(),
    title = `Operations ${test.info().project.name} ${stamp}`;
  const event = await call('organizer', 'POST', '/organizer/events', {
    organizationId: organization.id,
    title,
    description: 'Sự kiện kiểm chứng đầy đủ các luồng vận hành trên database thật.',
    category: 'MUSIC',
    venue: { name: 'Operations Arena', address: '123 Đường kiểm thử', city: 'Đà Nẵng' },
    startsAt: new Date(stamp + 2 * 86400000).toISOString(),
    endsAt: new Date(stamp + 3 * 86400000).toISOString(),
    salesStartAt: new Date(stamp - 86400000).toISOString(),
    salesEndAt: new Date(stamp + 86400000).toISOString(),
    ticketPolicy: 'Hoàn toàn bộ đơn theo xét duyệt trước giờ diễn.',
    galleryUrls: [],
    maxTicketsPerOrder: 4,
  });
  await call('organizer', 'POST', `/organizer/events/${event.id}/seat-map`, {
    sections: [{ name: 'VIP', ticketName: 'VIP', priceVnd: 200000, rows: 1, columns: 4 }],
  });
  await call('organizer', 'POST', `/organizer/events/${event.id}/staff`, {
    email: 'staff@tixflow.local',
  });
  await call('organizer', 'POST', `/organizer/events/${event.id}/submit`);
  await call('admin', 'PATCH', `/admin/events/${event.id}/approve`);
  await call('organizer', 'PATCH', `/operations/events/${event.id}/settings`, {
    opensAt: new Date(stamp - 3600000).toISOString(),
    closesAt: event.endsAt,
    dynamicQrEnabled: false,
    manualCodeAllowed: true,
  });
  const inventory = await call('customer', 'GET', `/events/${event.id}/seats`);
  const hold = await call('customer', 'POST', `/events/${event.id}/holds`, {
    seatIds: [inventory.seats[0].id],
    idempotencyKey: crypto.randomUUID(),
  });
  const order = await call('customer', 'POST', '/orders', {
    holdId: hold.id,
    idempotencyKey: crypto.randomUUID(),
  });
  const payment = await call('customer', 'POST', '/payments/create', {
    orderId: order.id,
    idempotencyKey: crypto.randomUUID(),
  });
  await call('customer', 'POST', `/payments/${payment.id}/simulate`, { outcome: 'success' });
  const ticket = (await call('customer', 'GET', '/tickets/me?pageSize=50')).items.find(
    (t: { eventId: string }) => t.eventId === event.id,
  );
  return { event, ticket, order, title };
}
test('organizer configures gates, camera continuously admits a real rendered QR and reports export', async () => {
  const { event, ticket } = await purchase(),
    org = pages.organizer,
    staff = pages.staff;
  await org.goto(`/organizer/events/${event.id}/operations`);
  await org.getByLabel('Tên cổng mới', { exact: true }).fill('Cổng VIP E2E');
  await org.getByRole('button', { name: 'Tạo cổng', exact: true }).click();
  await expect(org.getByText('Đã lưu cổng.', { exact: true })).toBeVisible();
  const csvPromise = org.waitForEvent('download');
  await org.getByRole('button', { name: 'Xuất danh sách CSV', exact: true }).click();
  const csv = await csvPromise;
  expect(await readFile((await csv.path())!, 'utf8')).toContain(ticket.code);
  execFileSync(
    process.execPath,
    ['scripts/render-test-camera.mjs', ticket.qrCredential, '/tmp/tixflow-operations-camera.y4m'],
    { stdio: 'pipe' },
  );
  await staff.goto(`/staff/events/${event.id}/scan`);
  await staff
    .getByRole('combobox', { name: 'Cổng đang làm việc', exact: true })
    .selectOption({ label: 'Cổng VIP E2E' });
  await staff.getByLabel('Tự động xác nhận vé hợp lệ', { exact: false }).check();
  await staff.getByRole('button', { name: 'Bật camera quét QR', exact: true }).click();
  await expect(staff.getByText('Check-in thành công.', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await staff.getByRole('button', { name: 'Dừng camera', exact: true }).click();
  await org.reload();
  await expect(org.locator('#guests').getByText('Cổng VIP E2E', { exact: false })).toBeVisible();
  const reportPromise = org.waitForEvent('download');
  await org.getByRole('button', { name: 'Xuất báo cáo CSV', exact: true }).click();
  expect(await readFile((await (await reportPromise).path())!, 'utf8')).toContain('Cổng VIP E2E');
  expect(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    (await staff.getByRole('textbox', { name: 'Tìm khách', exact: true }).boundingBox())!.width,
  ).toBeGreaterThan(200);
  await staff.screenshot({
    path: test.info().outputPath('continuous-camera-admission.png'),
    fullPage: true,
  });
});
test('customer reissues and transfers a ticket, recipient receives dynamic QR without the original order', async () => {
  const { event, ticket } = await purchase(),
    buyer = pages.customer,
    recipient = pages.customer2,
    org = pages.organizer;
  await buyer.goto(`/my-tickets/${ticket.id}`);
  await buyer.getByRole('button', { name: 'Cấp lại mã vé', exact: true }).click();
  await buyer
    .getByLabel('Lý do cấp lại', { exact: true })
    .fill('Mã QR có thể đã được chia sẻ trước đó');
  await buyer.getByRole('button', { name: 'Xác nhận thu hồi và cấp lại', exact: true }).click();
  await expect(
    buyer.getByText('Đã thu hồi mã cũ và cấp mã vé mới.', { exact: true }),
  ).toBeVisible();
  await buyer.getByRole('button', { name: 'Chuyển vé cho bạn bè', exact: true }).click();
  await buyer.getByLabel('Email người nhận', { exact: true }).fill('customer2@tixflow.local');
  await buyer.getByRole('button', { name: 'Gửi lời mời chuyển vé', exact: true }).click();
  await expect(
    buyer.getByText('Đã gửi lời mời. Vé chỉ đổi chủ khi người nhận chấp nhận.', { exact: true }),
  ).toBeVisible();
  await recipient.goto('/my-tickets/transfers');
  const invitation = recipient
    .getByRole('heading', { name: `${event.title} · ${ticket.seatCode}`, exact: true })
    .locator('..');
  await invitation.getByRole('button', { name: 'Chấp nhận nhận vé', exact: true }).click();
  await expect(
    recipient.getByText('Đã nhận vé. Mã mới đã có trong Vé của tôi.', { exact: true }),
  ).toBeVisible();
  await org.goto(`/organizer/events/${event.id}/operations`);
  await org.getByLabel('QR động, thay mã mỗi 30 giây', { exact: false }).check();
  await org.getByRole('button', { name: 'Lưu cấu hình vào cổng', exact: true }).click();
  await expect(
    org.getByText('Đã lưu giờ cổng và chính sách mã vé.', { exact: true }),
  ).toBeVisible();
  await recipient.goto(`/my-tickets/${ticket.id}`);
  await expect(recipient.getByRole('img', { name: /^Mã QR vé/ })).toBeVisible();
  await expect(recipient.getByText('QR tự thay đổi', { exact: false })).toBeVisible();
  await expect(recipient.getByRole('link', { name: 'Xem đơn hàng', exact: true })).toHaveCount(0);
  await buyer.reload();
  await expect(buyer.getByText('Bạn không sở hữu vé này.', { exact: true })).toBeVisible();
  expect(await recipient.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await recipient.screenshot({
    path: test.info().outputPath('transferred-dynamic-ticket.png'),
    fullPage: true,
  });
});
test('customer requests refund, organizer approves and admin records an actual-payment reference', async () => {
  const { event, order } = await purchase(),
    buyer = pages.customer,
    org = pages.organizer,
    admin = pages.admin;
  await buyer.goto(`/checkout/${order.id}`);
  await buyer
    .getByLabel('Lý do yêu cầu', { exact: true })
    .fill('Tôi không thể tham gia vì thay đổi lịch cá nhân');
  await buyer.getByRole('button', { name: 'Gửi yêu cầu hoàn toàn bộ đơn', exact: true }).click();
  await expect(
    buyer.getByText('Đã gửi yêu cầu. Vé tạm ngừng check-in trong thời gian xét duyệt.', {
      exact: true,
    }),
  ).toBeVisible();
  await org.goto(`/organizer/events/${event.id}/operations`);
  await org.getByRole('button', { name: 'Duyệt hoàn tiền', exact: true }).click();
  await org
    .getByLabel('Ghi chú xét duyệt', { exact: true })
    .fill('Chấp nhận hoàn theo chính sách sự kiện');
  await org.getByRole('button', { name: 'Xác nhận xử lý hoàn tiền', exact: true }).click();
  await expect(
    org.getByRole('article').getByText('Đã duyệt, chờ chuyển tiền', { exact: true }),
  ).toBeVisible();
  await admin.goto(`/admin/events/${event.id}/operations`);
  await admin.getByRole('button', { name: 'Ghi nhận đã chuyển tiền', exact: true }).click();
  await admin
    .getByLabel('Ghi chú xét duyệt', { exact: true })
    .fill('Chứng từ mô phỏng phục vụ kiểm thử, không có chuyển khoản thật');
  await admin
    .getByLabel('Mã giao dịch chuyển hoàn', { exact: true })
    .fill(`E2E-NO-REAL-TRANSFER-${Date.now()}`);
  await admin.getByRole('button', { name: 'Xác nhận xử lý hoàn tiền', exact: true }).click();
  await expect(
    admin.getByRole('article').getByText('Đã ghi nhận chuyển hoàn', { exact: true }),
  ).toBeVisible();
  await buyer.reload();
  await expect(buyer.getByText('Đã ghi nhận chuyển hoàn', { exact: true })).toBeVisible();
  await admin.goto('/admin/email-deliveries');
  await expect(admin.getByText('Chưa bật dịch vụ email.', { exact: false })).toBeVisible();
});
test('organizer postpones and cancels, customer receives event notifications and refund review', async () => {
  const { event, order } = await purchase(),
    org = pages.organizer,
    buyer = pages.customer;
  await org.goto(`/organizer/events/${event.id}/operations`);
  await org.getByRole('combobox', { name: 'Thao tác', exact: true }).selectOption('POSTPONE');
  await org
    .getByLabel('Nội dung / lý do', { exact: true })
    .fill('Tạm hoãn vì địa điểm chưa đủ điều kiện tổ chức');
  await org.getByRole('button', { name: 'Xem và xác nhận thay đổi', exact: true }).click();
  await org.getByRole('button', { name: 'Xác nhận cập nhật', exact: true }).click();
  await expect(
    org.getByText('Đã cập nhật và tạo thông báo cho 1 khách.', { exact: true }),
  ).toBeVisible();
  await buyer.goto(`/events/${event.slug}`);
  await expect(buyer.getByText('Sự kiện đang tạm hoãn.', { exact: false })).toBeVisible();
  await org.getByRole('combobox', { name: 'Thao tác', exact: true }).selectOption('CANCEL');
  await org
    .getByLabel('Nội dung / lý do', { exact: true })
    .fill('Hủy sự kiện do không thể đảm bảo địa điểm thay thế');
  await org.getByRole('button', { name: 'Xem và xác nhận thay đổi', exact: true }).click();
  await org.getByRole('button', { name: 'Xác nhận cập nhật', exact: true }).click();
  await expect(
    org.locator('#refunds').getByRole('article').getByText('Chờ xét duyệt', { exact: true }),
  ).toBeVisible();
  await buyer.goto(`/checkout/${order.id}`);
  await expect(buyer.getByText('Chờ xét duyệt', { exact: true })).toBeVisible();
  await buyer.goto('/notifications');
  await expect(buyer.getByRole('heading', { name: /Sự kiện đã hủy/ }).first()).toBeVisible();
});
