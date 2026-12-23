import { PLACES } from '../../src/data/places';
import { test, expect, type Page } from './accelerated';
import { contrast } from './contrast';
import { cluster, expectPlace, lock, lockScreen, mockStatus, prepare, status } from './term';

const NOON = '2026-12-15T11:00:00Z';
const NIGHT = '2026-12-15T21:00:00Z';

test.use({ viewport: { width: 1440, height: 900 }, timezoneId: 'Europe/Berlin', locale: 'de-DE' });
test.beforeEach(async ({ page }) => mockStatus(page));

const canvas = (page: Page) => page.locator('[data-scene-canvas]');
const floating = (page: Page) => page.locator('.scene-label, .scene-label-line').filter({ visible: true });
const frames = (page: Page) => page.evaluate(() => window.__scene!.info.render.frame);

async function open(page: Page, place: number, time: string) {
  await page.clock.setFixedTime(time);
  await page.goto(`/?debug#${PLACES[place]}`);
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
  await expectPlace(page, place);
}

for (const [flavor, name, time] of [['mocha', 'noon', NOON], ['latte', 'night', NIGHT]] as const) {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    test(`the lock screen is readable in ${flavor} at ${name} at ${width}x${height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await prepare(page);
      await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
      for (const place of [0, 1, 2, 4, 5, 6]) {
        await open(page, place, time);
        await page.evaluate(() => document.fonts.ready);
        await lockScreen(page);
        for (const part of ['time', 'date', 'track-text']) {
          const ratio = await contrast(page, page.locator(`[data-lock-${part}]`));
          test.info().annotations.push({ type: 'contrast', description: `${PLACES[place]}, ${part}: ${ratio.toFixed(2)}` });
          expect.soft(ratio, `${PLACES[place]}, ${part}`).toBeGreaterThanOrEqual(4.5);
        }
        await page.goto('about:blank');
      }
    });
  }
}

for (const place of [2, 5]) {
  test(`no label of place ${place} shows on the lock screen, and unlocking brings all back`, async ({ page }) => {
    await mockStatus(page, status({ cluster: cluster() }));
    await prepare(page);
    await open(page, place, NOON);
    await expect(floating(page)).not.toHaveCount(0);
    const before = await floating(page).count();
    const label = page.locator('button.scene-label').first();
    if (place === 2) await label.focus();

    await lockScreen(page);
    await expect(floating(page)).toHaveCount(0);
    await expect(canvas(page)).toHaveCSS('filter', /blur\(8px\)/);
    await label.focus();
    await expect(lock(page)).toBeFocused();

    await page.keyboard.press('x');
    await expect(lock(page)).toBeHidden();
    await expect(floating(page)).toHaveCount(before);
    await expect(canvas(page)).toHaveCSS('filter', 'none');
    if (place === 2) await expect(label).toBeFocused();
  });
}

test('nothing is drawn behind the lock screen, and the picture goes on after it', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await open(page, 1, NOON);
  const start = await frames(page);
  await expect.poll(() => frames(page), { timeout: 15_000 }).toBeGreaterThan(start + 5);
  await lockScreen(page);
  const locked = await frames(page);
  await page.waitForTimeout(800);
  expect(await frames(page)).toBe(locked);

  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(() => canvas(page).evaluate((c: HTMLCanvasElement) => c.width)).toBe(880);
  const resized = await frames(page);
  expect(resized, 'a new size empties the canvas').toBeGreaterThan(locked);
  await page.waitForTimeout(400);
  expect(await frames(page)).toBe(resized);

  await page.keyboard.press('x');
  await expect.poll(() => frames(page), { timeout: 15_000 }).toBeGreaterThan(resized + 5);
});

test('a scene that gets ready behind the lock screen shows after it', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route('**/_astro/scene.*.js', async (route) => {
    const response = await route.fetch();
    // The scripts of the page have a small part of that name.
    if ((await response.body()).length > 100_000) await held;
    await route.fulfill({ response });
  });
  await page.goto('/?debug');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'loading', { timeout: 20_000 });
  await lockScreen(page);
  arrive();
  await expect.poll(() => page.evaluate(() => '__scene' in window), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'loading');
  await page.keyboard.press('x');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
});
