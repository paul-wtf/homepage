import sharp from 'sharp';
import type { Spot } from '../../src/scripts/scene/kit';
import { test, expect, type Page } from './accelerated';
import { expectPlace, mockStatus, prepare, tab } from './term';

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const NOON = '2026-12-15T11:00:00Z';
const NIGHT = '2026-12-15T23:00:00Z';

test.use({ viewport: DESKTOP });
test.beforeEach(async ({ page }) => mockStatus(page));

async function openAt(page: Page, place: number) {
  await page.goto('/?debug');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'on');
  await visit(page, place);
}

async function visit(page: Page, place: number) {
  await page.keyboard.press(place ? String(place) : 'Home');
  await expectPlace(page, place);
  await expect.poll(() => page.evaluate(() => window.__scene!.position)).toBeCloseTo(place, 2);
}

const frames = (page: Page) => page.evaluate(() => window.__scene!.info.render.frame);
const spot = (page: Page, id: Spot) => page.evaluate((name) => window.__scene!.spot(name)!, id);

for (const viewport of [DESKTOP, PHONE]) {
  test(`no place needs more than 150 draw calls at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await prepare(page);
    await openAt(page, 0);
    const calls: number[] = [];
    for (let place = 0; place < 7; place++) {
      await visit(page, place);
      calls.push(await page.evaluate(() => window.__scene!.info.render.calls));
    }
    test.info().annotations.push({ type: 'draw calls', description: calls.join(', ') });
    expect(Math.max(...calls)).toBeLessThan(150);
  });
}

test('the monitor in the workshop opens the terminal, and only there', async ({ page }) => {
  await prepare(page);
  await openAt(page, 3);
  const { left, top } = await page.locator('[data-scene-canvas]').evaluate((e) => {
    const { left, top } = e.getBoundingClientRect();
    return { left, top };
  });
  const { x, y } = await spot(page, 'terminal');
  await page.mouse.click(x + left, y + top);
  await expect(page.locator('.term input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.term input')).toBeHidden();

  await visit(page, 4);
  const away = await spot(page, 'terminal');
  await page.mouse.click(Math.max(12, away.x + left), away.y + top);
  await expect(page.locator('.term input')).toBeHidden();
});

test('the camera turns to the car and to the campfire', async ({ page }) => {
  await prepare(page);
  await openAt(page, 4);
  const car = await spot(page, 'pane:car');
  await tab(page, 'pax').click();
  await expect.poll(async () => (await spot(page, 'pane:car')).x - car.x).toBeGreaterThan(20);
  await tab(page, 'katzen').click();
  await tab(page, 'auto').click();
  await expect.poll(async () => Math.abs((await spot(page, 'pane:car')).x - car.x)).toBeLessThan(1);
});

/** The fire is more orange in Black Metal, and a little of it shows on the paint. */
for (const [flavor, tint] of [['mocha', 10], ['black-metal', 15]] as const) {
  test(`the car stays black beside the campfire, which lights the barn and the logs, in ${flavor}`, async ({ page }) => {
    await page.addInitScript((name) => localStorage.setItem('paulwtf:theme', name), flavor);
    await prepare(page);
    const color = async (x: number, y: number, width: number, height: number) => {
      const shot = await page.screenshot({ clip: { x, y, width, height } });
      const { channels } = await sharp(shot).removeAlpha().stats();
      return channels.map(({ mean }) => mean);
    };
    for (const time of [NOON, NIGHT]) {
      await page.clock.setFixedTime(time);
      await openAt(page, 4);
      const [red, , blue] = await color(935, 488, 110, 18);
      expect.soft(red, time).toBeLessThan(30);
      expect.soft(red - blue, time).toBeLessThan(tint);
    }
    for (const lit of [await color(835, 410, 60, 60), await color(630, 525, 30, 15)]) {
      const [red, , blue] = lit;
      expect(red).toBeGreaterThan(90);
      expect(red - blue).toBeGreaterThan(20);
    }
  });
}

/** The sky would change with the time of day, the server room does not. */
for (const { viewport, place, clip } of [
  { viewport: DESKTOP, place: 5, clip: { x: 830, y: 420, width: 560, height: 300 } },
  { viewport: PHONE, place: 0, clip: { x: 95, y: 700, width: 170, height: 70 } },
]) {
  test(`no sky shows through the server room at place ${place} at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await prepare(page);
    const shots: Buffer[] = [];
    for (const time of [NOON, NIGHT]) {
      await page.clock.setFixedTime(time);
      await openAt(page, place);
      shots.push(await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer());
    }
    const [noon, night] = shots;
    expect(new Set(noon).size, 'tones').toBeGreaterThan(10);
    expect(noon.reduce((most, v, i) => Math.max(most, Math.abs(v - night[i])), 0)).toBeLessThanOrEqual(2);
  });
}

test('something always moves, but not in a hidden tab and not by itself under reduced motion', async ({ page }) => {
  // The camera takes about 35 frames to the place, and the CPU draws a large one in up to a second.
  await page.setViewportSize({ width: 320, height: 300 });
  await openAt(page, 4);
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 5);
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  const hidden = await frames(page);
  await page.waitForTimeout(600);
  expect(await frames(page)).toBe(hidden);
  await hide(false);
  await expect.poll(() => frames(page)).toBeGreaterThan(hidden + 5);

  await prepare(page);
  await openAt(page, 4);
  await page.waitForTimeout(400);
  const still = await frames(page);
  await page.waitForTimeout(600);
  expect(await frames(page)).toBe(still);
});
