import { test, expect, type Page } from '@playwright/test';
import { contrast } from './contrast';
import { launcher, lock, lockScreen, mockStatus, prepare, showTerminal, status, textWindow } from './term';

test.use({ viewport: { width: 1400, height: 900 }, timezoneId: 'Europe/Berlin', locale: 'de-DE' });

const html = (page: Page) => page.locator('html');

async function start(page: Page, body: unknown = status()) {
  await page.clock.install({ time: new Date('2026-11-12T20:15:00+01:00') });
  await mockStatus(page, body);
  await page.goto('/');
  await expect(page.locator('[data-live="server"]')).toBeVisible();
}

test.describe('lock screen', () => {
  test('shows the time, the date and the track over a hidden page', async ({ page }) => {
    await start(page);
    await expect(lock(page)).toBeHidden();
    await showTerminal(page);
    await page.keyboard.press('Escape');
    await lockScreen(page);
    await expect(html(page)).toHaveClass(/is-locked/);
    await expect(lock(page)).toHaveAttribute('role', 'dialog');
    await expect(lock(page)).toHaveAttribute('aria-label', 'Sperrbildschirm');
    await expect(lock(page).locator('.lock-field')).toHaveText('Taste oder Klick entsperrt');
    await expect(lock(page).locator('[data-lock-time]')).toHaveText('20:15');
    await expect(lock(page).locator('[data-lock-date]')).toHaveText('Donnerstag, 12. November');
    await expect(lock(page).locator('[data-lock-track]')).toHaveText('♪ Track · Artist');
    await expect(lock(page).locator('[data-lock-time]')).toHaveCSS('color', 'rgb(193, 193, 193)');
    await expect(lock(page).locator('.note')).toHaveCSS('color', 'rgb(231, 138, 83)');
    await expect(lock(page)).toBeFocused();
    await expect(page.locator('#top-nav')).toBeHidden();
    await expect(page.locator('main')).toBeHidden();
    await expect(launcher(page)).toBeHidden();
    await page.clock.runFor(60_000);
    await expect(lock(page).locator('[data-lock-time]')).toHaveText('20:16');
  });

  test('a key unlocks and does nothing else', async ({ page }) => {
    await start(page);
    for (const key of ['t', 'Escape', '?']) {
      await lockScreen(page);
      await page.keyboard.press(key);
      await expect(lock(page)).toBeHidden();
      await expect(html(page)).not.toHaveClass(/is-locked/);
      await expect(page.locator('#top-nav')).toBeVisible();
      await expect(page.locator('[data-terminal]')).toBeHidden();
      await expect(textWindow(page)).toBeHidden();
    }
  });

  test('a click unlocks and gives the focus back', async ({ page }) => {
    await start(page);
    await showTerminal(page);
    const input = page.locator('.term input');
    await page.keyboard.type('lock');
    await page.keyboard.press('Enter');
    await expect(lock(page)).toBeVisible();
    await expect(input).not.toBeFocused();
    await expect(page.locator('[data-terminal]')).toBeHidden();
    await page.mouse.click(300, 450);
    await expect(lock(page)).toBeHidden();
    await expect(input).toBeFocused();
    await page.keyboard.type('lock');
    await page.keyboard.press('Enter');
    await expect(lock(page)).toBeVisible();
    await page.keyboard.press('x');
    await expect(lock(page)).toBeHidden();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('');
  });

  test('the unlocking click does not reach what lies below', async ({ page }) => {
    await start(page);
    const toggle = (await page.locator('#theme-toggle').boundingBox())!;
    await lockScreen(page);
    await page.mouse.click(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
    await expect(lock(page)).toBeHidden();
    await expect(page.locator('#theme-menu')).toBeHidden();
  });

  test('no track line without music', async ({ page }) => {
    await start(page, status({ music: null }));
    await lockScreen(page);
    await expect(lock(page).locator('[data-lock-track]')).toBeHidden();
  });

  for (const [flavor, clock, playing, recent, ground] of [
    ['black-metal', 'rgb(193, 193, 193)', 'rgb(231, 138, 83)', 'rgb(193, 193, 193)', 'rgb(0, 0, 0)'],
    ['mocha', 'rgb(148, 226, 213)', 'rgb(148, 226, 213)', 'rgb(148, 226, 213)', 'rgb(17, 17, 27)'],
  ]) {
    test(`the note is lit only while the music plays in ${flavor}`, async ({ page }) => {
      await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
      for (const [state, note] of [['playing', playing], ['recent', recent]]) {
        await start(page, status({ music: { ...status().music, state } }));
        await lockScreen(page);
        await expect(lock(page).locator('[data-lock-time]')).toHaveCSS('color', clock);
        await expect(lock(page).locator('.note')).toHaveCSS('color', note);
        await expect(page.locator('body')).toHaveCSS('background-color', ground);
      }
    });
  }

  for (const flavor of ['black-metal', 'latte', 'mocha']) {
    test(`is readable in ${flavor} by day and at night`, async ({ page }) => {
      await prepare(page);
      await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
      for (const is_day of [true, false]) {
        await start(page, status({ weather: { temp_c: 4.2, code: 0, is_day, wind_kmh: 11 } }));
        await lockScreen(page);
        for (const part of ['time', 'date', 'track-text']) {
          const ratio = await contrast(page, page.locator(`[data-lock-${part}]`));
          test.info().annotations.push({ type: 'contrast', description: `${part}, day ${is_day}: ${ratio.toFixed(2)}` });
          expect.soft(ratio, `${part}, day ${is_day}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  test('covers the page and has no transition under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    await lockScreen(page);
    const box = (await lock(page).boundingBox())!;
    expect([box.x, box.y, box.height]).toEqual([0, 0, 900]);
    expect(box.width).toBeGreaterThan(1380);
    expect(await lock(page).evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
    expect(await page.locator('[data-wallpaper]').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0s');
  });
});
