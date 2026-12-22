import { expect, type Page } from '@playwright/test';

export const status = (over: Record<string, unknown> = {}) => ({
  music: {
    state: 'playing',
    track: 'Track',
    artist: 'Artist',
    album: 'Album',
    image: 'https://img.test/cover.svg',
    url: 'https://www.last.fm/music/Artist/_/Track',
    played_at: null,
  },
  server: { load1: 0.42, cpu_pct: 7.5, mem_pct: 38.1, uptime_s: 13_651_200, cpu_history: [6.1, 7.0, 7.5, 30, 12] },
  weather: { temp_c: 4.2, code: 3, is_day: true, wind_kmh: 11.0 },
  generated_at: '2026-10-27T09:00:00Z',
  ...over,
});

export async function mockStatus(page: Page, body: unknown = status()) {
  await page.route('https://img.test/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' })
  );
  await page.route('**/api/status', (route) => route.fulfill({ json: body }));
}

export async function prepare(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

export async function showTerminal(page: Page) {
  await page.keyboard.press('t');
  await expect(page.locator('.term input')).toBeFocused();
}

export async function openTerminal(page: Page, path = '/') {
  await page.goto(path);
  await showTerminal(page);
}

export async function run(page: Page, line: string) {
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

export const launcher = (page: Page) => page.locator('[data-launcher]');
export const options = (page: Page) => launcher(page).locator('[role="option"]');
export const selected = (page: Page) => launcher(page).locator('[role="option"][aria-selected="true"]');

export async function showLauncher(page: Page, query = '') {
  await page.keyboard.press('/');
  await expect(launcher(page).locator('input')).toBeFocused();
  await page.keyboard.type(query);
}

export const textWindow = (page: Page) => page.locator('[data-text-window]');

export async function expectAt(page: Page, selector: string) {
  await expect(async () => {
    const { top, bottom, line, atEnd } = await page.locator(selector).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        line: innerHeight * 0.35,
        atEnd: scrollY + innerHeight >= document.documentElement.scrollHeight - 2,
      };
    });
    expect(bottom).toBeGreaterThan(0);
    if (!atEnd) expect(top).toBeLessThan(line);
    expect(top).toBeLessThan(line / 0.35);
    expect(top).toBeGreaterThan(0);
  }).toPass({ timeout: 5_000 });
}
