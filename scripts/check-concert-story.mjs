/* global document, window, process, console */
import { chromium, expect } from '@playwright/test';

// Exercise the running local homepage in fresh sessions without creating orders.
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const origin = 'http://localhost:3000/';
const errors = [];
try {
  for (const mode of ['desktop', 'touch', 'reduced']) {
    const touch = mode === 'touch';
    const page = await browser.newPage({
      viewport: touch ? { width: 390, height: 844 } : { width: 1366, height: 768 },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference',
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.flying-pass canvas')).toHaveCount(1, { timeout: 20000 });
    await expect(page.locator('.record-track article')).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const shelf = page.locator('#featured-concerts');
    await shelf.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const posters = page.locator('.record-track a');
    const scroller = page.locator('.record-mask');
    if (mode === 'desktop') {
      await expect(shelf).toHaveAttribute('data-sticky', '');
      const y = () => page.evaluate(() => window.scrollY);
      const start = await y();
      await page.mouse.move(900, 390);
      await page.mouse.down();
      await page.mouse.move(600, 390, { steps: 12 });
      await page.mouse.up();
      await expect.poll(y).toBeGreaterThan(start + 220);
      await expect(page).toHaveURL(origin);
      await posters.first().focus();
      await page.keyboard.press('End');
      await expect(posters.last()).toBeFocused();
      await expect(posters.last()).toBeInViewport({ ratio: 0.85 });
      await page.mouse.wheel(0, 1100);
      await expect(page.locator('#box-office')).toBeInViewport();
      // Let the wheel ease finish before aligning the form for pointer input.
      await expect(page.locator('html')).not.toHaveClass(/lenis-scrolling/);
      const office = page.locator('#box-office');
      await office.evaluate((el) => el.scrollIntoView());
      const search = office.getByRole('searchbox');
      await search.fill('Anh Trai');
      await search.press('Enter');
      await expect(office.locator('h3').first()).toContainText(/anh trai/i);
      await office.getByRole('button', { name: 'Đặt lại' }).click();
      await expect(search).toHaveValue('');
      await expect(office.locator('h3')).toHaveCount(4);
      await page.locator('#seat-views').evaluate((el) => el.scrollIntoView());
      await page.getByRole('button', { name: 'Xem từ khu Khán đài cao' }).click();
      await page.getByRole('button', { name: 'Phóng to góc nhìn' }).click();
      await page.getByRole('button', { name: 'Thu nhỏ', exact: true }).click();
      await expect(page.locator('.finale-flip')).toContainText('K08');
      await page.getByRole('button', { name: 'Thử vé ghế K08' }).click();
      const studio = page.locator('#ticket-showcase');
      await expect(studio).toBeInViewport({ ratio: 0.6 });
      await expect(studio).toContainText('Đổi ghế K08');
      await studio.getByRole('textbox').fill('Tháng mười hai');
      await expect(studio).toContainText('Tháng mười hai');
      const presets = studio.getByRole('group', { name: 'Kiểu in' });
      const firstStyle = presets.getByRole('button').first();
      await studio.getByRole('button', { name: 'Phối ngẫu nhiên' }).click();
      await expect(firstStyle).toHaveAttribute('aria-pressed', 'false');
      await studio.getByRole('button', { name: 'Đặt lại mẫu vé' }).click();
      await expect(firstStyle).toHaveAttribute('aria-pressed', 'true');
      await expect(studio.getByRole('textbox')).toHaveValue('');
      await page.locator('#gallery').evaluate((el) => el.scrollIntoView());
      await page.locator('.film-strip button').nth(1).click();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('dialog[open] img')).toHaveAttribute('src', '/stage/fans.webp');
      await page.keyboard.press('Escape');
      await expect(page.locator('html')).not.toHaveClass(/lenis-stopped/);
      await page.locator('#story-end').evaluate((el) => el.scrollIntoView());
      await page.getByRole('button', { name: 'Tắt âm thanh', exact: true }).click();
      await page.locator('.encore-key').first().click();
      await page.keyboard.press('8');
      await expect(page.locator('.encore-key').last()).toBeFocused();
      await page.locator('.end-grid button').click();
      await expect.poll(y).toBeLessThan(2);
    } else {
      await expect(shelf).not.toHaveAttribute('data-sticky', '');
      const next = page.getByRole('button', { name: 'Poster sau' });
      if (touch) await next.tap();
      else await next.click();
      await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    // A cold entry must load the shared footer without relying on homepage CSS.
    await page.goto(origin + 'guide', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    if (mode !== 'reduced') await expect(page.locator('html')).toHaveClass(/lenis/);
    const backdrop = page.locator('.ds-stage-background');
    await expect(backdrop).toHaveCSS('pointer-events', 'none');
    await expect(backdrop.locator('canvas, svg')).toBeVisible();
    if (mode === 'reduced') await expect(backdrop.locator('svg')).toHaveCount(1);
    const keys = page.locator('#story-end .encore-keys');
    await expect(keys).toHaveCSS('display', 'grid');
    await page.mouse.move(0, 0);
    await keys.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(keys.locator('button').last()).toHaveCSS('opacity', '1');
    await expect(keys.locator('button').last()).toHaveCSS('transform', 'none');
    // A decorative layer can obscure text even when hit testing ignores it.
    // Force a solid background so this test is independent of the wave's position.
    await page.addStyleTag({
      content: '.ds-stage-background { opacity: 1; background: magenta }',
    });
    await expect
      .poll(async () => {
        await backdrop.evaluate((el) => el.style.removeProperty('visibility'));
        const withBackdrop = await keys.screenshot();
        await backdrop.evaluate((el) => el.style.setProperty('visibility', 'hidden'));
        return withBackdrop.equals(await keys.screenshot());
      })
      .toBe(true);
    await page.close();
    console.log(mode, 'OK');
  }
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
