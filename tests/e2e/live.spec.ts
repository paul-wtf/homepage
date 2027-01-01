import { test, expect, type Page, type Request, type Route } from '@playwright/test';
import { pane, run, showTerminal, tab } from './term';

test.use({ viewport: { width: 1400, height: 900 } });

const status = (over: Record<string, unknown> = {}) => ({
  music: {
    state: 'playing',
    track: 'Track',
    artist: 'Artist',
    album: 'Album',
    image: 'https://img.test/cover.svg',
    url: 'https://www.last.fm/music/Artist/_/Track',
    played_at: null,
  },
  server: { load1: 0.42, cpu_pct: 7.5, mem_pct: 38.1, uptime_s: 13_651_200, cpu_history: [6.1, 7.0, 7.5] },
  weather: { temp_c: 4.2, code: 3, is_day: true, wind_kmh: 11.0 },
  generated_at: '2026-10-27T09:00:00Z',
  ...over,
});

async function mock(page: Page, body: unknown = status()) {
  await page.route('https://img.test/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' })
  );
  await page.route('**/api/status', (route) => route.fulfill({ json: body }));
}

const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

const widget = (page: Page, name: string) => page.locator(`[data-live="${name}"]`);
const popout = (page: Page) => page.locator('[data-live-popout]');

test.describe('live bar', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('widgets render from status', async ({ page }) => {
    await mock(page);
    await page.goto('/');
    await expect(widget(page, 'music')).toContainText('Track · Artist');
    await expect(widget(page, 'server')).toContainText('7.5%');
    await expect(widget(page, 'weather')).toContainText('4°');
  });

  test('no widgets when the request fails', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (
        m.text().startsWith('Failed to load resource') &&
        (m.location().url.endsWith('/api/status') || m.location().url.endsWith('/api/github'))
      ) {
        return;
      }
      errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    let hits = 0;
    await page.route('**/api/status', (route) => {
      hits++;
      return route.abort();
    });
    await page.goto('/');
    await expect.poll(() => hits).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-live]:visible')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('null field hides only that widget', async ({ page }) => {
    await mock(page, status({ server: null }));
    await page.goto('/');
    await expect(widget(page, 'music')).toBeVisible();
    await expect(widget(page, 'weather')).toBeVisible();
    await expect(widget(page, 'server')).toBeHidden();
  });

  test('popout opens on click and closes on Esc', async ({ page }) => {
    await mock(page);
    await page.goto('/');
    const music = widget(page, 'music');
    await expect(music).toHaveAttribute('aria-expanded', 'false');
    await music.click();
    await expect(music).toHaveAttribute('aria-expanded', 'true');
    await expect(popout(page)).toBeVisible();
    await expect(popout(page).locator('img')).toHaveAttribute('alt', /Album/);
    const link = popout(page).locator('a[href="https://www.last.fm/music/Artist/_/Track"]');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(popout(page)).toContainText('spielt gerade');
    await page.keyboard.press('Escape');
    await expect(popout(page)).toBeHidden();
    await expect(music).toHaveAttribute('aria-expanded', 'false');
    await expect(music).toBeFocused();
  });

  test('the music popout links to linkhop', async ({ page }) => {
    await mock(page, status({ music: { ...status().music, track: 'Songs für Liam', artist: 'Kraftklub', url: null } }));
    await page.goto('/');
    await widget(page, 'music').click();
    const link = popout(page).locator('a[href^="https://linkhop.paul.wtf/"]');
    await expect(link).toHaveAttribute(
      'href',
      'https://linkhop.paul.wtf/match?type=track&artist=Kraftklub&title=Songs+f%C3%BCr+Liam&album=Album'
    );
    await expect(link).toHaveText('in deinem Dienst öffnen ↗');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(popout(page).locator('a')).toHaveCount(1);
  });

  test('popout closes on a click outside and shows server details', async ({ page }) => {
    await mock(page);
    await page.goto('/');
    await widget(page, 'server').click();
    await expect(popout(page)).toContainText('158 Tage');
    await expect(popout(page).locator('svg polyline')).toHaveCount(1);
    await widget(page, 'weather').click();
    await expect(popout(page)).toContainText('bewölkt');
    await expect(popout(page)).toContainText('zuhause');
    await expect(widget(page, 'server')).toHaveAttribute('aria-expanded', 'false');
    await page.mouse.click(700, 600);
    await expect(popout(page)).toBeHidden();
  });

  test('recent music shows how long ago', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-10-27T09:00:00Z') });
    await mock(
      page,
      status({ music: { ...status().music, state: 'recent', played_at: '2026-10-27T08:48:00Z' } })
    );
    await page.goto('/');
    await widget(page, 'music').click();
    await expect(popout(page)).toContainText('zuletzt · vor 12 min');
  });

  for (const [flavor, playing, recent] of [
    ['black-metal', 'rgb(231, 138, 83)', 'rgb(193, 193, 193)'],
    ['mocha', 'rgb(148, 226, 213)', 'rgb(148, 226, 213)'],
  ]) {
    test(`note and equalizer in ${flavor} show whether the music still plays`, async ({ page }) => {
      await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
      for (const [state, color] of [['playing', playing], ['recent', recent]]) {
        await mock(page, status({ music: { ...status().music, state } }));
        await page.goto('/');
        const music = widget(page, 'music');
        await expect(music).toHaveAttribute('data-state', state);
        await expect(music.locator('.note')).toHaveCSS('color', color);
        for (const bar of await music.locator('.eq i').all()) await expect(bar).toHaveCSS('background-color', color);
      }
    });
  }

  for (const [flavor, weight] of [['black-metal', '2px'], ['mocha', 'auto']]) {
    test(`a hovered popout link is ${weight} underlined in ${flavor}`, async ({ page }) => {
      await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
      await mock(page);
      await page.goto('/');
      await widget(page, 'music').click();
      const link = popout(page).locator('a').first();
      await link.hover();
      await expect(link).toHaveCSS('text-decoration-thickness', weight);
    });
  }

  test('only one request in flight', async ({ page }) => {
    await page.clock.install();
    let hits = 0;
    await page.route('**/api/status', (_route: Route) => {
      hits++;
      return new Promise<void>(() => {});
    });
    await page.goto('/');
    await expect.poll(() => hits).toBe(1);
    await page.clock.runFor(90_000);
    await page.waitForTimeout(200);
    expect(hits).toBe(1);
  });

  test('polls every 30 s and backs off to 120 s after an error', async ({ page }) => {
    await page.clock.install();
    let hits = 0;
    let fail = false;
    await page.route('**/api/status', (route) => {
      hits++;
      return fail ? route.fulfill({ status: 502, body: '' }) : route.fulfill({ json: status() });
    });
    let served = 0;
    const count = (r: Request) => {
      if (r.url().endsWith('/api/status')) served++;
    };
    page.on('requestfinished', count);
    // Chromium reports the 502, whose body the page never reads, as ERR_ABORTED.
    page.on('requestfailed', count);
    const settled = async (n: number) => {
      await expect.poll(() => served).toBe(n);
      await page.waitForTimeout(100);
    };
    await page.goto('/');
    await settled(1);
    await page.clock.runFor(30_000);
    await settled(2);
    fail = true;
    await page.clock.runFor(30_000);
    await settled(3);
    await page.clock.runFor(90_000);
    await page.waitForTimeout(200);
    expect(hits).toBe(3);
    await page.clock.runFor(30_000);
    await expect.poll(() => hits).toBe(4);
  });

  test('pauses while hidden and polls again when visible', async ({ page }) => {
    await page.clock.install();
    let hits = 0;
    await page.route('**/api/status', (route) => {
      hits++;
      return route.fulfill({ json: status() });
    });
    await page.goto('/');
    await expect.poll(() => hits).toBe(1);
    await setVisibility(page, 'hidden');
    await page.clock.runFor(90_000);
    await page.waitForTimeout(200);
    expect(hits).toBe(1);
    await setVisibility(page, 'visible');
    await expect.poll(() => hits).toBe(2);
  });

  test('returning to the tab keeps the error backoff', async ({ page }) => {
    await page.clock.install();
    let hits = 0;
    await page.route('**/api/status', (route) => {
      hits++;
      return route.fulfill({ status: 502, body: '' });
    });
    await page.goto('/');
    await expect.poll(() => hits).toBe(1);
    await page.waitForTimeout(200);
    await setVisibility(page, 'hidden');
    await page.clock.runFor(31_000);
    await setVisibility(page, 'visible');
    await page.waitForTimeout(200);
    expect(hits).toBe(1);
    await page.clock.runFor(89_000);
    await expect.poll(() => hits).toBe(2);
  });

  test('music links and art only over https', async ({ page }) => {
    await mock(
      page,
      status({ music: { ...status().music, url: 'javascript:alert(1)', image: 'http://example.com/a.png' } })
    );
    await page.goto('/');
    await widget(page, 'music').click();
    await expect(popout(page)).toContainText('spielt gerade');
    await expect(popout(page).locator('a')).toHaveCount(1);
    await expect(popout(page).locator('a')).toHaveAttribute('href', /^https:\/\/linkhop\.paul\.wtf\//);
    await expect(popout(page).locator('img')).toHaveCount(0);
  });

  test('bar never overflows', async ({ page }) => {
    await mock(page, status({ music: { ...status().music, track: 'x'.repeat(300) } }));
    for (const width of [1181, 1180, 960, 780, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(widget(page, 'music')).toBeVisible();
      for (const id of ['[data-live="music"]', '#search-open', '#theme-toggle', '.langs a']) {
        const free = await page.locator(`#top-nav ${id}`).evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hits = [r.left + 2, (r.left + r.right) / 2, r.right - 2].map((x) => document.elementFromPoint(x, r.top + r.height / 2));
          return hits.every((hit) => el.contains(hit));
        });
        expect(free, `${id} at ${width}px is not covered`).toBe(true);
      }
      const { scroll, client } = await page
        .locator('#top-nav')
        .evaluate((n) => ({ scroll: n.scrollWidth, client: n.clientWidth }));
      expect(scroll, `nav at ${width}px`).toBeLessThanOrEqual(client);
      const docWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(docWidth, `page at ${width}px`).toBeLessThanOrEqual(width);
    }
  });

  test('breakpoints', async ({ page }) => {
    await mock(page);
    const labelWidth = () =>
      page.locator('#top-nav .label').first().evaluate((e) => e.getBoundingClientRect().width);

    await page.setViewportSize({ width: 1300, height: 900 });
    await page.goto('/');
    await expect(widget(page, 'music')).toBeVisible();
    expect(await labelWidth()).toBeGreaterThan(10);

    await page.setViewportSize({ width: 1100, height: 900 });
    expect(await labelWidth()).toBeLessThanOrEqual(1);
    await expect(widget(page, 'server')).toBeVisible();
    await expect(widget(page, 'weather')).toBeVisible();

    await page.setViewportSize({ width: 900, height: 900 });
    await expect(widget(page, 'music')).toBeVisible();
    await expect(widget(page, 'music').locator('.live-text')).toBeVisible();
    await expect(widget(page, 'server')).toBeHidden();
    await expect(widget(page, 'weather')).toBeHidden();

    await page.setViewportSize({ width: 700, height: 900 });
    await expect(widget(page, 'music')).toBeVisible();
    await expect(widget(page, 'music').locator('.live-text')).toBeHidden();
    await expect(widget(page, 'server')).toBeHidden();
    await expect(widget(page, 'weather')).toBeHidden();
    await widget(page, 'music').click();
    await expect(popout(page)).toBeVisible();
    const box = await popout(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(700);
  });

  test('terminal nowplaying uses live data', async ({ page }) => {
    await mock(page);
    await page.goto('/');
    await expect(widget(page, 'music')).toBeVisible();
    await showTerminal(page);
    await run(page, 'nowplaying');
    await expect(page.locator('.term')).toContainText('Artist – Track');
  });

  test('Esc closes the popout before the terminal', async ({ page }) => {
    await mock(page);
    await page.goto('/');
    await showTerminal(page);
    await widget(page, 'weather').click();
    await expect(popout(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popout(page)).toBeHidden();
    await expect(page.locator('[data-terminal]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-terminal]')).toBeHidden();
  });

  test('the places show server, weather, cluster and week on mobile', async ({ page }) => {
    const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    grid[0][12] = 5;
    await mock(
      page,
      status({
        cluster: {
          nodes_total: 3,
          nodes_ready: 3,
          pods: 140,
          workloads: 60,
          services: 12,
          kubernetes: { version: '1.36', distribution: 'RKE2' },
          nodes: [{ name: 'node-a', ready: true, uptime_s: 172_800, storage_used: 100e9, storage_total: 500e9 }],
          storage_used: 100e9,
          storage_total: 500e9,
          cpu_temp_c: 55.0,
          nvme_temp_c: 48.0,
        },
        week: {
          listens: 210,
          seconds: 36_000,
          artists: [{ name: 'Kraftklub', count: 30, image: null }],
          tracks: [{ track: 'Songs für Liam', artist: 'Kraftklub', count: 6 }],
          grid,
          url: 'https://tidalwave.test/s/tok',
        },
      })
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('#start [data-weather-line]')).toContainText('zuhause');
    await expect(page.locator('#homelab [data-server]')).toContainText('7.5%');
    await expect(page.locator('#homelab [data-cluster-stats]')).toContainText('3/3');
    await expect(page.locator('#homelab [data-cluster]')).toContainText('node-a');
    await tab(page, 'musik').click();
    await expect(pane(page, 'music')).toContainText('210 Scrobbles');
    await expect(pane(page, 'music')).toContainText('Kraftklub');
  });
});
