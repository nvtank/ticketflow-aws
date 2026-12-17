import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
const password = 'TixFlowDemo!2026';
test.beforeAll(() => {
  const url =
      process.env.TEST_DATABASE_URL ??
      'postgresql://tixflow_test:tixflow_test_only@127.0.0.1:55432/tixflow_test',
    p = new URL(url);
  if (
    !['localhost', '127.0.0.1'].includes(p.hostname) ||
    p.port !== '55432' ||
    p.pathname !== '/tixflow_test'
  )
    throw new Error('Requires isolated local test DB.');
  execFileSync('pnpm', ['--filter', '@tixflow/api', 'exec', 'node', 'dist/seed.js'], {
    stdio: 'pipe',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: url,
      DEMO_PASSWORD: password,
      TICKET_SIGNING_KEY: 'test-only-persistent-ticket-signing-key-for-isolated-database-2026',
    },
  });
});

test('chat restores the offer, passes two seats through the queue and opens the owned QR', async ({
  page,
}, info) => {
  const origin = '/api/v1';
  const login = await page.request.post(origin + '/auth/login', {
    data: { email: 'organizer@tixflow.local', password },
  });
  const headers = { Authorization: 'Bearer ' + (await login.json()).accessToken };
  const events = await page.request.get(origin + '/events?q=TixFlow%20Music');
  const event = (await events.json()).items[0];
  const settings = origin + '/events/' + event.id + '/waiting-room/settings';
  expect(
    (await page.request.patch(settings, { headers, data: { enabled: true, capacity: 10 } })).ok(),
  ).toBe(true);
  await page.context().clearCookies();
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/register');
    await page.getByLabel('Họ và tên', { exact: true }).fill('Khách TickFlow AI');
    await page
      .getByLabel('Email', { exact: true })
      .fill('ai-' + crypto.randomUUID() + '@e2e.local');
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    await expect(page).toHaveURL(/\/profile$/);
    const open = () => page.getByRole('button', { name: 'Mở TickFlow AI' }).click();
    const chat = page.getByRole('dialog', { name: 'TickFlow AI' });
    const ask = async (question: string) => {
      await chat.getByLabel('Nhắn TickFlow AI').fill(question);
      await chat.getByRole('button', { name: 'Gửi', exact: true }).click();
      await expect(chat.locator('.tf-log')).toHaveAttribute('aria-busy', 'false');
    };
    await open();
    await ask('tôi mua 2 vé concert TixFlow Music Festival');
    await expect(chat.locator('.tf-answer').last()).toContainText('2 vé');
    await expect(chat.getByRole('link', { name: /Mở phòng chờ · 2 vé/ })).toBeVisible();
    await chat.screenshot({ path: info.outputPath('chat-offer.png') });
    await chat.getByLabel('Cuộc trò chuyện mới').click();
    await ask('Xem vé của tôi');
    await expect(chat.getByText(/chưa có vé hợp lệ/)).toBeVisible();
    await chat.getByLabel('Lịch sử trò chuyện').click();
    await chat.getByRole('button', { name: /^tôi mua 2 vé/ }).click();
    await expect(chat.getByRole('link', { name: /Mở phòng chờ · 2 vé/ })).toBeVisible();
    await ask('mua 2 vé');
    await expect(chat.locator('.tf-answer').last()).toContainText('TixFlow Music Festival');
    await chat
      .getByRole('link', { name: /Mở phòng chờ · 2 vé/ })
      .last()
      .click();
    await expect(page).toHaveURL(/\/booking\?seats=[a-f0-9-]{36},[a-f0-9-]{36}$/);
    await page.getByRole('button', { name: 'Vào hàng đợi', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Bỏ ghế / })).toHaveCount(2);
    await page.getByRole('button', { name: 'Xác nhận giữ ghế', exact: true }).click();
    await expect(page).toHaveURL(/\/checkout\/[a-f0-9-]+$/);
    await page.goto('/profile');
    await open();
    await ask('Tiếp tục thanh toán');
    await chat.locator('a[href^="/checkout/"]').first().click();
    await page.getByRole('button', { name: 'Thanh toán mô phỏng (local)', exact: true }).click();
    await page.getByRole('button', { name: 'Thanh toán thành công', exact: true }).click();
    await page.getByRole('link', { name: 'Xem vé của tôi', exact: true }).click();
    await open();
    await ask('Cho tôi xem mã QR');
    const own = chat.locator('a[href^="/my-tickets/"]');
    await expect(own).toHaveCount(2);
    const target = await own.first().getAttribute('href');
    await own.first().click();
    await expect(page).toHaveURL(target!);
    await expect(
      page.getByRole('img', { name: /^Mã QR vé TF-/ }).and(page.locator('svg[width="216"]')),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await page.request.patch(settings, { headers, data: { enabled: false, capacity: 20 } });
  }
});
