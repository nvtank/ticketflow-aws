/* global process, console, document, window, getComputedStyle, innerWidth, innerHeight */
import { chromium, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const base = process.env.FLOW_QA_URL || 'http://127.0.0.1:3000/';
const output = join(tmpdir(), 'tickflow-nav-motion');
const b = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
await fs.mkdir(output, { recursive: true });
for (const width of [1440, 390, 320]) {
  const c = await b.newContext({
    viewport: { width, height: 1000 },
    isMobile: width < 700,
    hasTouch: width < 700,
  });
  const p = await c.newPage();
  p.setDefaultNavigationTimeout(180_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.stack));
  p.on('console', (m) => {
    if (m.type() === 'error' && /RangeError|Maximum call stack/.test(m.text()))
      errors.push(m.text());
  });
  await p.route('**/api/v1/auth/refresh', (r) =>
    r.fulfill({ status: 401, json: { message: 'QA' } }),
  );
  await p.goto(base, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready.then(() => true));
  const bar = p.locator('header[data-navbar]');
  await expect(bar).toHaveCSS('opacity', '1');
  await expect(p.locator('.flying-pass canvas')).toHaveCount(1);
  const expanded = await bar.evaluate((el) => el.offsetWidth);
  expect(expanded).toBeLessThan(Math.min(760, width - 18));
  const centered = () =>
    bar.evaluate((el) =>
      Math.abs(el.getBoundingClientRect().left + el.offsetWidth / 2 - innerWidth / 2),
    );
  expect(await centered()).toBeLessThan(2);
  await p.screenshot({ path: `${output}/${width}-hero.png` });
  if (width > 1100) {
    const links = p.locator('[data-navbar] nav a');
    await expect(bar.getByRole('link', { name: 'Sự kiện', exact: true })).toHaveAttribute(
      'href',
      '/events',
    );
    await expect(bar.getByRole('link', { name: 'Cộng đồng', exact: true })).toHaveAttribute(
      'href',
      '/community',
    );
    await links.nth(0).hover();
    await p.waitForTimeout(500);
    const before = await p
      .locator('[data-navbar] nav > span')
      .evaluate((x) => getComputedStyle(x).transform);
    await links.nth(2).hover();
    await p.waitForTimeout(500);
    const after = await p
      .locator('[data-navbar] nav > span')
      .evaluate((x) => getComputedStyle(x).transform);
    if (before === after) throw Error('Highlight did not move');
    await p.screenshot({ path: `${output}/${width}-hover.png` });
    await p.mouse.move(800, 600);
    await p.evaluate(() => {
      document.activeElement?.blur();
      window.scrollTo(0, 900);
    });
    await expect(bar).toHaveAttribute('data-compact', 'true');
    await expect.poll(() => bar.evaluate((el) => el.offsetWidth)).toBeLessThan(expanded - 180);
    expect(await centered()).toBeLessThan(2);
    await p.evaluate(() => window.scrollTo(0, 650));
    await expect(bar).toHaveAttribute('data-compact', 'false');
    await expect.poll(() => bar.evaluate((el) => el.offsetWidth)).toBe(expanded);
  }
  const trigger = p.getByRole('button', { name: 'Mở menu', exact: true });
  await trigger.focus();
  await trigger.click();
  await expect(p.locator('[data-menu-link]').last()).toHaveCSS('opacity', '1');
  const dialog = p.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const [name, href] of [
    ['Sự kiện', '/events'],
    ['Concert', '/events?category=MUSIC'],
    ['Cộng đồng', '/community'],
    ['Đội ngũ', '/contributors'],
  ]) {
    await expect(dialog.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  }
  await p.screenshot({ path: `${output}/${width}-menu.png` });
  const overflow = await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return (
      el.scrollWidth > el.clientWidth + 1 ||
      r.left < 0 ||
      r.top < 0 ||
      r.right > innerWidth + 1 ||
      r.bottom > innerHeight + 1
    );
  });
  if (overflow) throw Error('Menu overflow');
  // Changing the preference must leave the entire menu visible.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((el) => getComputedStyle(el).clipPath))
    .not.toContain('100%');
  await p.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  // Reopening immediately also exercises timeline cleanup and focus restoration.
  await trigger.click();
  await expect(dialog).toBeVisible();
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() => dialog.evaluate((el) => getComputedStyle(el).clipPath))
    .not.toContain('100%');
  await p.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await p.getByRole('button', { name: 'Tìm kiếm concert', exact: true }).click();
  await expect(p.getByRole('searchbox', { name: 'Tên concert hoặc nghệ sĩ' })).toBeFocused();
  await p.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(p.locator('html')).not.toHaveClass(/lenis-stopped/);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1))
    throw Error('Page overflow');
  if (errors.length) throw Error(errors.join('\n'));
  console.log(JSON.stringify({ width, passed: true, errors }));
  await c.close();
}
await b.close();
