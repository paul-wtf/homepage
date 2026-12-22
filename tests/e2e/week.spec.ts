import { test, expect, type Page } from '@playwright/test';
import { mockStatus, prepare, status } from './term';

test.use({ viewport: { width: 1400, height: 900 } });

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

const drawer = (page: Page) => page.locator('[data-live-drawer]');
const card = (page: Page) => drawer(page).locator('[data-week]');

async function openDrawer(page: Page, path = '/') {
  await page.goto(path);
  await drawer(page).locator('summary').click();
  await expect(drawer(page).locator('[data-drawer-server]')).toBeVisible();
}

test.describe('week in the live drawer', () => {
  test.beforeEach(async ({ page }) => prepare(page));

  test('is absent without a week', async ({ page }) => {
    await mockStatus(page, status());
    await openDrawer(page);
    await expect(card(page)).toBeHidden();
  });

  test('shows the top artists, the grid and the link', async ({ page }) => {
    await mockStatus(page, status({ week: week() }));
    await openDrawer(page);
    const w = card(page);
    await expect(w).toBeVisible();
    await expect(w.locator('[data-week-total]')).toHaveText('312 Scrobbles · 18 Std.');
    const artists = w.locator('[data-week-artists] li');
    await expect(artists).toHaveCount(2);
    await expect(artists.nth(0)).toContainText('Kraftklub');
    await expect(artists.nth(0)).toContainText('40');
    await expect(artists.nth(0).locator('img')).toHaveAttribute('src', 'https://img.test/k.svg');
    await expect(artists.nth(1).locator('img')).toHaveCount(0);
    const bars = await artists.locator('.bar').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.width));
    expect(bars).toEqual(['100%', '50%']);
    const cells = w.locator('[data-week-grid] .cell');
    await expect(cells).toHaveCount(168);
    await expect(cells.nth(2 * 24 + 21)).toHaveAttribute('data-level', '4');
    await expect(cells.nth(2 * 24 + 21)).toHaveCSS('background-color', 'rgb(148, 226, 213)');
    await expect(cells.nth(5 * 24 + 14)).toHaveAttribute('data-level', '2');
    await expect(cells.nth(0)).toHaveAttribute('data-level', '0');
    const track = w.locator('[data-week-tracks] a');
    await expect(track).toHaveText(/Songs für Liam.*Kraftklub/);
    await expect(track).toHaveAttribute(
      'href',
      'https://linkhop.paul.wtf/match?type=track&artist=Kraftklub&title=Songs+f%C3%BCr+Liam'
    );
    await expect(w.locator('a[data-week-link]')).toHaveAttribute('href', 'https://tidalwave.test/s/tok');
  });

  test('appears with a later answer, follows the next one and goes away again', async ({ page }) => {
    await page.clock.install();
    let body: unknown = status();
    await page.route('https://img.test/**', (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' })
    );
    await page.route('**/api/status', (route) => route.fulfill({ json: body }));
    await openDrawer(page);
    await expect(card(page)).toBeHidden();
    body = status({ week: week() });
    await page.clock.runFor(30_000);
    await expect(card(page).locator('[data-week-total]')).toHaveText('312 Scrobbles · 18 Std.');
    body = status({ week: week({ listens: 400 }) });
    await page.clock.runFor(30_000);
    await expect(card(page).locator('[data-week-total]')).toHaveText('400 Scrobbles · 18 Std.');
    body = status({ week: null });
    await page.clock.runFor(30_000);
    await expect(card(page)).toBeHidden();
    await expect(drawer(page)).toBeVisible();
  });

  test('ignores a malformed week', async ({ page }) => {
    await mockStatus(page, status({ week: week({ grid: [[1, 2]] }) }));
    await openDrawer(page);
    await expect(card(page)).toBeHidden();
  });

  test('english', async ({ page }) => {
    await mockStatus(page, status({ week: week() }));
    await openDrawer(page, '/en');
    const w = card(page);
    await expect(w.locator('[data-week-total]')).toHaveText('312 scrobbles · 18 h');
    await expect(w.locator('a[data-week-link]')).toHaveText('More on tidalwave');
  });
});
