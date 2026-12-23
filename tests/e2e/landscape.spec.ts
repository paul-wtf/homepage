import { gzipSync } from 'node:zlib';
import { test, expect, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { expectPlace, launcher, mockStatus, prepare, showLauncher, showTerminal } from './term';

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const SIZE_LIMIT = 184_320;

test.use({ viewport: { width: 960, height: 640 } });
test.beforeEach(async ({ page }) => mockStatus(page));

const html = (page: Page) => page.locator('html');
const canvas = (page: Page) => page.locator('[data-scene-canvas]');
const wallpaper = (page: Page) => page.locator('[data-wallpaper]');
const houses = (page: Page) => page.locator('.houses');

const position = (page: Page) => page.evaluate(() => window.__scene!.position);
const frames = (page: Page) => page.evaluate(() => window.__scene!.info.render.frame);

async function open(page: Page, path = '/?debug') {
  await page.goto(path);
  await expect(html(page)).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
}

/** The number of frames once no new one came for a while. */
async function settledFrames(page: Page) {
  let last = -1;
  await expect
    .poll(async () => {
      const before = last;
      last = await frames(page);
      return last === before;
    }, { intervals: [400], timeout: 20_000 })
    .toBe(true);
  return last;
}

const saveData = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));

const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

const loseContext = (page: Page) =>
  canvas(page).evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());

function scripts(page: Page): Set<string> {
  const urls = new Set<string>();
  page.on('request', (r) => {
    if (r.resourceType() === 'script') urls.add(r.url());
  });
  return urls;
}

/** What the page requests with the scene and not without it. */
async function sceneScripts(page: Page): Promise<string[]> {
  const without = await page.context().newPage();
  const plain = scripts(without);
  await mockStatus(without);
  await saveData(without);
  await without.goto('/');
  await expectNoScene(without);
  await without.close();
  const all = scripts(page);
  await open(page);
  return [...all].filter((url) => !plain.has(url));
}

/** Long enough for the page to become idle. */
async function expectNoScene(page: Page) {
  await page.waitForTimeout(1500);
  await expect(html(page)).toHaveAttribute('data-scene', 'off');
}

async function expectWorkingWallpaper(page: Page) {
  await expect(html(page)).toHaveAttribute('data-scene', 'off');
  await expect(canvas(page)).toBeHidden();
  await expect(wallpaper(page)).toBeVisible();
  await page.keyboard.press('2');
  await expectPlace(page, 2);
  await expect(houses(page)).toBeVisible();
  await showLauncher(page, 'kontakt');
  await page.keyboard.press('Enter');
  await expect(launcher(page)).toBeHidden();
  await expectPlace(page, 6);
  await showTerminal(page);
}

test.describe('loading', () => {
  test('the canvas fills the frame once the page is idle', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/github', (route) => route.fulfill({ json: {} }));
    await page.setViewportSize(DESKTOP);
    await open(page, '/');
    await expect(canvas(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(canvas(page)).toBeVisible();
    expect(await canvas(page).boundingBox()).toEqual({ x: 10, y: 44, width: 1420, height: 846 });
    await expect(canvas(page)).toHaveCSS('opacity', '1');
    await expect(wallpaper(page)).toBeHidden();
    expect(await page.evaluate(() => '__scene' in window)).toBe(false);
    expect(errors).toEqual([]);
  });

  test('its scripts come after the load event and stay within the limit', async ({ page }) => {
    const urls = await sceneScripts(page);
    expect(urls.length).toBeGreaterThan(0);
    const early = await page.evaluate((names) => {
      const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      return names.filter((name) => performance.getEntriesByName(name)[0].startTime < visit.loadEventStart);
    }, urls);
    expect(early).toEqual([]);
    let size = 0;
    for (const url of urls) size += gzipSync(await (await page.request.get(url)).body(), { level: 9 }).length;
    test.info().annotations.push({ type: 'scene size', description: `${size} of ${SIZE_LIMIT} bytes` });
    expect(size).toBeLessThanOrEqual(SIZE_LIMIT);
  });

  test('the 404 page keeps the wallpaper', async ({ page }) => {
    const requested = scripts(page);
    await page.goto('/nope');
    const before = requested.size;
    await page.waitForTimeout(1500);
    expect(requested.size).toBe(before);
    await expect(canvas(page)).toHaveCount(0);
    await expect(wallpaper(page)).toBeVisible();
  });

  test('the particles of the wallpaper stop behind it', async ({ page }) => {
    await mockStatus(page, { weather: { temp_c: 1, code: 73, is_day: false, wind_kmh: 5 } });
    await open(page);
    await expect(wallpaper(page)).toHaveAttribute('data-weather', 'snow');
    await expect(page.locator('[data-particles]')).toBeHidden();
    await loseContext(page);
    await expect(page.locator('[data-particles]')).toBeVisible();
  });
});

test.describe('fallback', () => {
  test.beforeEach(async ({ page }) => prepare(page));

  for (const { name, setup } of [
    { name: 'the data saver', setup: saveData },
    {
      name: 'missing WebGL 2',
      setup: (page: Page) =>
        page.addInitScript(() => {
          const real = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
            return args[0] === 'webgl2' ? null : Reflect.apply(real, this, args);
          } as typeof real;
        }),
    },
  ]) {
    test(`with ${name} nothing is requested and the wallpaper stays`, async ({ page }) => {
      const requested = scripts(page);
      await setup(page);
      await page.goto('/', { waitUntil: 'load' });
      const before = requested.size;
      await expectNoScene(page);
      expect(requested.size).toBe(before);
      await expectWorkingWallpaper(page);
    });
  }

  test('an error while building leads back to the wallpaper', async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        return args[0] === '2d' && this.width > 1000 ? null : Reflect.apply(real, this, args);
      } as typeof real;
    });
    const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('3D scene'));
    await page.goto('/?debug');
    await warned;
    expect(await page.evaluate(() => window.__scene)).toBeUndefined();
    expect(await canvas(page).evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.isContextLost())).toBe(true);
    await expectWorkingWallpaper(page);
  });

  test('a failed download leads back to the wallpaper', async ({ page, context }) => {
    const probe = await context.newPage();
    await prepare(probe);
    const urls = await sceneScripts(probe);
    await probe.close();
    for (const url of urls) await page.route(url, (route) => route.abort());
    const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('3D scene'));
    await page.goto('/');
    await warned;
    await expectWorkingWallpaper(page);
  });

  test('an error while drawing a new size leads back to the wallpaper', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    await settledFrames(page);
    await page.evaluate(() => {
      WebGL2RenderingContext.prototype.clear = () => {
        throw new Error('no drawing today');
      };
    });
    const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('no drawing today'));
    await page.setViewportSize({ width: 900, height: 700 });
    await warned;
    await expectWorkingWallpaper(page);
    expect(errors).toEqual([]);
  });

  test('the windows stay where they are when the scene goes', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page);
    const boxes = () =>
      page.$$eval('[data-win]', (windows) => windows.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.height]));
    const before = await boxes();
    await loseContext(page);
    await expect(html(page)).toHaveAttribute('data-scene', 'off');
    expect(await boxes()).toEqual(before);
  });

  test('a lost context leads back to the wallpaper and frees everything', async ({ page }) => {
    await open(page);
    await expect(wallpaper(page)).toBeHidden();
    await expect(houses(page)).toBeHidden();
    const scene = await page.evaluateHandle(() => window.__scene!);
    expect(await scene.evaluate((s) => s.info.memory.geometries)).toBeGreaterThan(3);
    await loseContext(page);
    await expectWorkingWallpaper(page);
    expect(await scene.evaluate((s) => ({ ...s.info.memory }))).toMatchObject({ geometries: 0, textures: 0 });
    expect(await page.evaluate(() => window.__scene)).toBeUndefined();
    const drawn = await scene.evaluate((s) => s.info.render.frame);
    await page.setViewportSize({ width: 800, height: 700 });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Home');
    await expectPlace(page, 0);
    expect(await scene.evaluate((s) => s.info.render.frame)).toBe(drawn);
  });
});

test.describe('camera', () => {
  test('follows from place to place and rests there', async ({ page }) => {
    await open(page);
    expect(await position(page)).toBe(0);
    await page.keyboard.press('3');
    const seen = new Set<number>();
    await expect
      .poll(async () => {
        const at = await position(page);
        seen.add(at);
        return at;
      }, { intervals: [30], timeout: 15_000 })
      .toBeCloseTo(3, 2);
    expect(seen.size, 'positions on the way').toBeGreaterThan(2);
    const still = await settledFrames(page);
    await page.waitForTimeout(500);
    expect(await frames(page)).toBe(still);
  });

  test('starts at the place the page starts at', async ({ page }) => {
    await open(page);
    await page.keyboard.press('4');
    await expectPlace(page, 4);
    await page.addInitScript(() => {
      new MutationObserver(() => {
        const { scene } = document.documentElement.dataset;
        if (scene === 'on') sessionStorage.setItem('first', String(window.__scene!.position));
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-scene'] });
    });
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
    expect(Number(await page.evaluate(() => sessionStorage.getItem('first')))).toBeCloseTo(4, 2);
    expect(await position(page)).toBeCloseTo(4, 2);
  });

  test('under reduced motion it changes at once, and only then a frame is drawn', async ({ page }) => {
    await prepare(page);
    await open(page);
    await expect(canvas(page)).toHaveCSS('transition-duration', '0s');
    const idle = await settledFrames(page);
    await page.mouse.move(300, 300);
    await page.mouse.move(700, 500);
    await page.waitForTimeout(400);
    expect(await frames(page)).toBe(idle);
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      const look = () => {
        seen.push(window.__scene!.position);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.keyboard.press('3');
    const seen = () => page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    await expect.poll(async () => (await seen()).at(-1)).toBe(3);
    expect(new Set(await seen())).toEqual(new Set([0, 3]));
    const after = await settledFrames(page);
    expect(after).toBeGreaterThan(idle);
    await page.waitForTimeout(400);
    expect(await frames(page)).toBe(after);
  });

  test('a hidden tab draws nothing and catches up when it is shown', async ({ page }) => {
    await prepare(page);
    await open(page);
    await settledFrames(page);
    await setVisibility(page, 'hidden');
    const idle = await frames(page);
    await page.keyboard.press('2');
    await page.setViewportSize({ width: 900, height: 700 });
    await expectPlace(page, 2);
    await page.waitForTimeout(400);
    expect(await frames(page)).toBe(idle);
    await setVisibility(page, 'visible');
    await expect.poll(() => frames(page)).toBeGreaterThan(idle);
    expect(await position(page)).toBe(2);
    expect(await canvas(page).evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([880, 646]);
  });
});

test.describe('resolution', () => {
  const ratio = (page: Page) => page.evaluate(() => window.__scene!.ratio);

  test.describe('on a dense screen', () => {
    test.use({ deviceScaleFactor: 3, viewport: { width: 320, height: 400 } });

    test('starts at 1.75 at most', async ({ page }) => {
      await prepare(page);
      await open(page);
      expect(await ratio(page)).toBe(1.75);
      expect(await canvas(page).evaluate((c: HTMLCanvasElement) => c.width)).toBe(525);
    });
  });

  /** Frames come when the test says so. */
  async function paced(page: Page) {
    await page.addInitScript(() => {
      let queue: FrameRequestCallback[] = [];
      let now = 1000;
      let id = 0;
      window.requestAnimationFrame = (cb) => {
        queue.push(cb);
        return ++id;
      };
      window.cancelAnimationFrame = () => {};
      Object.assign(window, {
        frame: (gap: number) => {
          const due = queue;
          queue = [];
          now += gap;
          for (const cb of due) cb(now);
        },
      });
    });
    await page.goto('/?debug');
    await expect(html(page)).toHaveAttribute('data-scene', 'loading', { timeout: 20_000 });
    // Not waitForFunction, which waits for the frames replaced above.
    await expect.poll(() => page.evaluate(() => !!window.__scene), { timeout: 20_000 }).toBe(true);
    await run(page, [16, 16]);
    await expect(html(page)).toHaveAttribute('data-scene', 'on');
  }

  /** The pointer goes back and forth, so that the camera never rests. `perPixel` makes the gaps follow the resolution. */
  const run = (page: Page, gaps: number[], perPixel = false) =>
    page.evaluate(([list, scaled]) => {
      list.forEach((gap, i) => {
        window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: i % 2 ? 0 : innerWidth }));
        const time = scaled ? gap * window.__scene!.ratio ** 2 : gap;
        (window as unknown as { frame(gap: number): void }).frame(time);
      });
    }, [gaps, perPixel] as const);

  test('goes down in steps while frames take too long, and not below 0.75', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 300 });
    await paced(page);
    expect(await ratio(page)).toBe(1);
    await run(page, Array(60).fill(60), true);
    expect(await ratio(page)).toBeCloseTo(0.8);
    await run(page, Array(120).fill(60), true);
    expect(await ratio(page)).toBe(0.75);
  });

  test('comes back when fewer pixels do not make the frames shorter', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 300 });
    await paced(page);
    await run(page, Array(60).fill(33.3));
    expect(await ratio(page)).toBeCloseTo(0.8);
    await run(page, Array(160).fill(33.3));
    expect(await ratio(page)).toBe(1);
  });

  test('follows the window to a denser screen', async ({ page }) => {
    await prepare(page);
  test('a new size does not count as a step without effect', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 300 });
    await paced(page);
    await run(page, Array(60).fill(40));
    expect(await ratio(page)).toBeCloseTo(0.8);
    const before = await canvas(page).evaluate((c: HTMLCanvasElement) => c.height);
    await page.setViewportSize({ width: 320, height: 420 });
    await expect.poll(() => canvas(page).evaluate((c: HTMLCanvasElement) => c.height)).toBeGreaterThan(before);
    await run(page, Array(55).fill(60));
    expect(await ratio(page)).toBe(0.75);
  });

    await page.setViewportSize({ width: 320, height: 400 });
    await open(page);
    await settledFrames(page);
    expect(await ratio(page)).toBe(1);
    const client = await page.context().newCDPSession(page);
    const move = async (deviceScaleFactor: number, colorScheme: 'light' | 'dark') => {
      await client.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 400, deviceScaleFactor, mobile: false });
      // An emulated density alone does not make Chromium look at the media queries again, another screen does.
      await page.emulateMedia({ colorScheme });
    };
    await move(1.5, 'dark');
    await expect.poll(() => ratio(page)).toBe(1.5);
    expect(await canvas(page).evaluate((c: HTMLCanvasElement) => [c.clientWidth, c.width])).toEqual([300, 450]);
    await move(1, 'light');
    await expect.poll(() => ratio(page)).toBe(1);
  });

  test('one long frame does not change it', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 300 });
    await paced(page);
    await run(page, [...Array(20).fill(16), 9000, 700, ...Array(100).fill(16)]);
    expect(await ratio(page)).toBe(1);
  });
});

test.describe('text on the picture', () => {
  const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]: Iterable<number>) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

  /** Contrast of the text to the pixels in and next to its letters. */
  async function contrast(page: Page, text: Locator): Promise<number> {
    const { clip, color } = await text.evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e.firstChild!);
      const { x, y, width, height } = range.getBoundingClientRect();
      return { clip: { x, y, width, height }, color: getComputedStyle(e).color.match(/[\d.]+/g)!.map(Number) };
    });
    const shot = async (fill: string) => {
      await text.evaluate((e: HTMLElement, value) => e.style.setProperty('-webkit-text-fill-color', value), fill);
      const png = await page.screenshot({ clip });
      return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    };
    const { data: bare, info } = await shot('transparent');
    const { data: marked } = await shot('#f0f');
    await text.evaluate((e: HTMLElement) => e.style.removeProperty('-webkit-text-fill-color'));

    const { width, height, channels } = info;
    const near = new Set<number>();
    for (let i = 0; i < width * height; i++) {
      const at = i * channels;
      if (Math.abs(bare[at] - marked[at]) + Math.abs(bare[at + 1] - marked[at + 1]) < 60) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = (i % width) + dx;
          const y = Math.floor(i / width) + dy;
          if (x >= 0 && x < width && y >= 0 && y < height) near.add(y * width + x);
        }
      }
    }
    expect(near.size, 'letters found').toBeGreaterThan(200);
    const fg = luminance(color);
    const ratios = [...near].map((i) => {
      const bg = luminance(bare.subarray(i * channels, i * channels + 3));
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    // Stars are specks and not the background.
    return ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 100)];
  }

  // A mid-December day in Berlin: sunrise at 7:55, sunset at 16:20.
  const TIMES = {
    night: '2026-12-15T23:00:00Z',
    dawn: '2026-12-15T07:31:00Z',
    morning: '2026-12-15T09:10:00Z',
    noon: '2026-12-15T11:00:00Z',
    dusk: '2026-12-15T14:38:00Z',
    sunset: '2026-12-15T15:20:00Z',
  };

  for (const viewport of [DESKTOP, PHONE, { width: 1280, height: 720 }]) {
    test(`is readable at every time of day at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(viewport);
      await prepare(page);
      for (const [name, time] of Object.entries(TIMES)) {
        for (const flavor of ['mocha', 'latte']) {
          await page.clock.setFixedTime(time);
          await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
          await open(page, '/#contact');
          await page.evaluate(() => document.fonts.ready);
          for (const selector of ['.mail span', 'h1', 'h1 em', '.tagline', '[data-weather-line]']) {
            const text = page.locator(`:is(#start, #contact) ${selector}`);
            if (!(await text.isVisible())) continue;
            if (!selector.startsWith('.mail')) {
              await page.keyboard.press('Home');
              await expectPlace(page, 0);
              await settle(page);
            }
            expect.soft(await contrast(page, text), `${selector}, ${name}, ${flavor}`).toBeGreaterThanOrEqual(4.5);
            if (!selector.startsWith('.mail')) continue;
            const plain = await text.evaluate((e) => getComputedStyle(e).color);
            await text.hover();
            await expect(text).not.toHaveCSS('color', plain);
            expect.soft(await contrast(page, text), `${selector} under the pointer, ${name}, ${flavor}`).toBeGreaterThanOrEqual(4.5);
            await page.mouse.move(0, 0);
          }
        }
      }
    });
  }

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`its colors ${reducedMotion === 'reduce' ? 'change at once' : 'fade in with the picture'} under ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.addInitScript(() => {
        localStorage.setItem('paulwtf:theme', 'latte');
        const looks: Record<string, string[]> = {};
        const look = () => {
          const styles = ['#start h1', '#start h1 em', '#start .tagline', '#contact .mail'].map((s) =>
            getComputedStyle(document.querySelector(s)!)
          );
          return [...styles.map((s) => s.color), styles[3].textShadow];
        };
        Object.assign(window, { look, looks });
        new MutationObserver(() => {
          const { scene } = document.documentElement.dataset;
          if (scene) looks[scene] ??= look();
        }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-scene'] });
      });
      await open(page);
      await page.waitForTimeout(1500);
      const { looks, last } = await page.evaluate(() => {
        const { looks, look } = window as unknown as { looks: Record<string, string[]>; look(): string[] };
        return { looks, last: look() };
      });
      const ink = 'rgb(238, 242, 255)';
      expect(last.slice(0, 4)).toEqual([ink, 'rgb(148, 226, 213)', ink, ink]);
      for (const [i, value] of last.entries()) {
        expect(looks.loading[i]).not.toBe(value);
        if (reducedMotion === 'reduce') expect(looks.on[i]).toBe(value);
        else expect(looks.on[i]).not.toBe(value);
      }
    });
  }

  const settle = (page: Page) =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
});
