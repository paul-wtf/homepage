import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import ts from 'typescript';
import type { Navigator as Places } from '../../src/scripts/site/navigator';
import { mockStatus, prepare } from './term';

test.use({ viewport: { width: 1440, height: 900 } });

type Probe = { nav: Places; places: number[]; positions: number[] };
type Win = Window & { probe: Probe };

const source = ts.transpileModule(readFileSync('src/scripts/site/navigator.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;

async function start(page: Page) {
  await page.goto('/');
  await page.addScriptTag({
    type: 'module',
    content: `${source}
      const nav = createNavigator();
      window.probe = { nav, places: [], positions: [] };
      nav.onChange((place) => window.probe.places.push(place));
      nav.onScroll((position) => window.probe.positions.push(position));`,
  });
  await page.waitForFunction(() => !!(window as unknown as Win).probe);
}

const current = (page: Page) => page.evaluate(() => (window as unknown as Win).probe.nav.current);
const places = (page: Page) => page.evaluate(() => (window as unknown as Win).probe.places);
const position = (page: Page) => page.evaluate(() => (window as unknown as Win).probe.positions.at(-1));

test.beforeEach(async ({ page }) => prepare(page));

test('go reports the place it leads to and its position', async ({ page }) => {
  await start(page);
  expect(await current(page)).toBe(0);
  for (const place of [2, 4, 1, 3, 6, 0]) {
    await page.evaluate((p) => (window as unknown as Win).probe.nav.go(p, { instant: true }), place);
    await expect.poll(() => position(page)).toBeCloseTo(place, 1);
    expect(await current(page)).toBe(place);
  }
  expect(await places(page)).toEqual([2, 4, 1, 3, 6, 0]);
});

test('scrolling by hand reports positions between two places', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const top = (s: string) => document.querySelector(s)!.getBoundingClientRect().top + scrollY;
    scrollTo(0, (top('#projects') + top('#tools')) / 2);
  });
  await expect.poll(() => position(page)).toBeGreaterThan(2.3);
  expect(await position(page)).toBeLessThan(2.7);
  expect(await current(page)).toBe(2);
  expect(await places(page)).toEqual([2]);
});

test('step goes one place on, over a homelab without data, and stops at the ends', async ({ page }) => {
  await start(page);
  const step = (direction: 1 | -1) =>
    page.evaluate((d) => (window as unknown as Win).probe.nav.step(d), direction);
  await step(-1);
  expect(await current(page)).toBe(0);
  for (const place of [1, 2, 3, 4, 6, 6]) {
    await step(1);
    await expect.poll(() => current(page)).toBe(place);
  }
  await step(-1);
  await expect.poll(() => current(page)).toBe(4);
});

test('homelab is a place of its own once there is data', async ({ page }) => {
  await mockStatus(page);
  await start(page);
  await expect(page.locator('[data-live-drawer]')).toBeVisible();
  await page.evaluate(() => (window as unknown as Win).probe.nav.go(4));
  await expect.poll(() => current(page)).toBe(4);
  await page.evaluate(() => (window as unknown as Win).probe.nav.step(1));
  await expect.poll(() => page.locator('.live-drawer').getAttribute('open')).toBe('');
});
