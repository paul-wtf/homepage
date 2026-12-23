import { expect, type Page } from '@playwright/test';
import { PLACES, type PlaceId } from '../../src/data/places';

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

export const node = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  ready: true,
  uptime_s: 286_980,
  storage_used: 153_792_188_416,
  storage_total: 528_343_535_616,
  ...over,
});

export const cluster = (over: Record<string, unknown> = {}) => ({
  nodes_total: 3,
  nodes_ready: 3,
  pods: 168,
  workloads: 75,
  services: 15,
  kubernetes: { version: '1.36', distribution: 'RKE2' },
  nodes: [
    node('node-a'),
    node('node-b', { uptime_s: 283_616, storage_used: 177_507_315_712, storage_total: 316_967_923_712 }),
    node('node-c', { uptime_s: 199_955, storage_used: 154_977_693_696, storage_total: 211_181_367_296 }),
  ],
  storage_used: 486_277_197_824,
  storage_total: 1_056_492_826_624,
  cpu_temp_c: 75.2,
  nvme_temp_c: 72.9,
  ...over,
});

const grid = () => {
  const g = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  g[2][21] = 6;
  g[5][14] = 3;
  return g;
};

export const week = (over: Record<string, unknown> = {}) => ({
  listens: 312,
  seconds: 64_800,
  artists: [
    { name: 'Kraftklub', count: 40, image: 'https://img.test/k.svg' },
    { name: 'AnnenMayKantereit', count: 20, image: null },
  ],
  tracks: [{ track: 'Songs für Liam', artist: 'Kraftklub', count: 9 }],
  grid: grid(),
  url: 'https://tidalwave.test/s/tok',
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

export const lock = (page: Page) => page.locator('[data-lock]');

export async function lockScreen(page: Page) {
  await showLauncher(page, 'sperren');
  await page.keyboard.press('Enter');
  await expect(lock(page)).toBeVisible();
}

export const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
export const pane = (page: Page, name: string) => page.locator(`[role="tabpanel"][data-pane="${name}"]`);
export const project = (page: Page, name: string) => page.locator(`[data-project-pane="${name}"]`);
export const house = (page: Page, name: string) => page.locator(`[data-house="${name}"]`);

export const textWindow = (page: Page) => page.locator('[data-text-window]');

/** The place whose top the page rests on once it stopped moving, -1 when it stopped between two. */
export const restingPlace = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const view = document.querySelector('#view')!;
        let last = NaN;
        let still = 0;
        const look = () => {
          still = view.scrollTop === last ? still + 1 : 0;
          last = view.scrollTop;
          if (still < 5) return void requestAnimationFrame(look);
          const { top } = view.getBoundingClientRect();
          const places = [...document.querySelectorAll('[data-place]')];
          resolve(places.findIndex((el) => Math.abs(el.getBoundingClientRect().top - top) <= 1));
        };
        look();
      })
  );

export async function expectPlace(page: Page, place: number, timeout = 5_000) {
  await expect.poll(() => restingPlace(page), { message: `rests at place ${place}`, timeout }).toBe(place);
  const links = page.locator('#top-nav [data-section]');
  await expect(page.locator('#top-nav [aria-current]')).toHaveCount(place ? 1 : 0);
  if (place) await expect(links.nth(place - 1)).toHaveAttribute('aria-current', 'true');
}

export const expectAt = (page: Page, selector: string) =>
  expectPlace(page, PLACES.indexOf(selector.slice(1) as PlaceId));
