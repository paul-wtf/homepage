import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { NARROW } from '../../src/data/breakpoint';
import { ui } from '../../src/data/ui';
import { createOrbit } from '../../src/scripts/scene/orbit';
import { test, expect, type Page } from './accelerated';
import { contrast } from './contrast';
import { openPaced } from './frames';
import { expectPlace, launcher, mockStatus, prepare, showLauncher, showTerminal, status } from './term';

declare global {
  interface Window {
    /** Runs what waits for idle time, and tells how much that was. */
    idle(): number;
  }
}

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const SIZE_LIMIT = 184_320;
/** Without the setting nginx compresses at level 1. */
const GZIP_LEVEL = Number(readFileSync('nginx.conf', 'utf8').match(/^\s*gzip_comp_level (\d);/m)?.[1] ?? 1);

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
  await expect(html(page)).toHaveAttribute('data-scene', 'on');
}

/** The value once it stayed the same for a while. */
async function settled(page: Page, read: (page: Page) => Promise<number>) {
  let last = -1;
  await expect
    .poll(async () => {
      const before = last;
      last = await read(page);
      return last === before;
    }, { intervals: [400] })
    .toBe(true);
  return last;
}
/** Only under reduced motion, otherwise something always moves. */
const settledFrames = (page: Page) => settled(page, frames);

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
    for (const url of urls) size += gzipSync(await (await page.request.get(url)).body(), { level: GZIP_LEVEL }).length;
    test.info().annotations.push({ type: 'scene size', description: `${size} of ${SIZE_LIMIT} bytes at level ${GZIP_LEVEL}` });
    expect(size, `at gzip level ${GZIP_LEVEL}`).toBeLessThanOrEqual(SIZE_LIMIT);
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

test.describe('building', () => {
  /** The browser is idle only when the test says so. */
  async function openBusy(page: Page, path = '/?debug') {
    await prepare(page);
    await page.addInitScript(() => {
      let queue: IdleRequestCallback[] = [];
      window.requestIdleCallback = (cb) => queue.push(cb);
      window.idle = () => {
        const due = queue;
        queue = [];
        for (const cb of due) cb({ didTimeout: false, timeRemaining: () => 50 });
        return due.length;
      };
    });
    await page.goto(path);
    await idleUntil(page, 'loading');
  }
  const idleUntil = (page: Page, state: string) =>
    expect
      .poll(() => page.evaluate(() => (window.idle(), document.documentElement.dataset.scene)), { intervals: [5] })
      .toBe(state);
  const isBuilt = (page: Page) => page.evaluate(() => !!window.__scene);

  /** Goes on for `most` steps or until everything is built. The download comes before the first one. */
  async function build(page: Page, most = Infinity): Promise<number> {
    let steps = 0;
    await expect
      .poll(
        async () => {
          steps += await page.evaluate(() => window.idle());
          return steps >= most || (await isBuilt(page));
        },
        { intervals: [5] }
      )
      .toBe(true);
    return steps;
  }

  test('takes many steps, and the page answers between them', async ({ page }) => {
    await openBusy(page);
    await build(page, 5);
    await page.keyboard.press('2');
    await expectPlace(page, 2);
    expect(await isBuilt(page)).toBe(false);
    expect(await build(page)).toBeGreaterThanOrEqual(6);
    await idleUntil(page, 'on');
    await expect.poll(() => position(page)).toBeCloseTo(2, 2);
  });

  test('rests while the page moves', async ({ page }) => {
    await openBusy(page);
    await build(page, 2);
    await page.evaluate(async () => {
      const view = document.querySelector('#view')!;
      view.setAttribute('style', 'scroll-snap-type: none');
      for (const end = performance.now() + 2000; performance.now() < end; ) {
        view.scrollTop = view.scrollTop ? 0 : 9;
        await new Promise(requestAnimationFrame);
        window.idle();
      }
    });
    expect(await isBuilt(page)).toBe(false);
    await idleUntil(page, 'on');
  });

  test('the project buttons stay until the picture is there, then the labels take over', async ({ page }) => {
    const labels = page.locator('[data-labels-layer] button');
    await openBusy(page, '/?debug#projects');
    await expectPlace(page, 2);
    await build(page);
    await expect(labels).not.toHaveCount(0);
    await expect(houses(page)).toBeVisible();
    await expect(labels.filter({ visible: true })).toHaveCount(0);

    const pointers = await page.evaluate(() => {
      const view = document.querySelector<HTMLElement>('#view')!;
      const seen = new Set<string>();
      for (let x = 20; x < innerWidth; x += 10) {
        for (let y = 60; y < innerHeight; y += 10) {
          const target = document.elementFromPoint(x, y)!;
          target.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
          seen.add(view.style.cursor);
        }
      }
      return [...seen];
    });
    expect(pointers).toEqual(['']);

    await houses(page).locator('button').last().focus();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement!.closest('[data-labels-layer]'))).toBe(false);
    }
    await page.keyboard.press('2');
    await expectPlace(page, 2);
    await page.locator('[data-house="studyrun"]').focus();
    await expect(html(page)).toHaveAttribute('data-scene', 'loading');

    await idleUntil(page, 'on');
    await expect(houses(page)).toBeHidden();
    await expect(page.locator('[data-label="project:studyrun"]')).toBeFocused();
    await expect(labels.filter({ visible: true })).toHaveCount(await labels.count());
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-project-pane="studyrun"] h3')).toBeVisible();
  });

  test('notices a change of the setting for reduced motion', async ({ page }) => {
    await openBusy(page);
    await build(page, 3);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await idleUntil(page, 'on');
    const before = await frames(page);
    await expect.poll(() => frames(page)).toBeGreaterThan(before + 5);
  });

  test('ends when the context is lost in between', async ({ page }) => {
    await openBusy(page);
    await build(page, 5);
    const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('context lost'));
    await loseContext(page);
    await expect(html(page)).toHaveAttribute('data-scene', 'off');
    await page.evaluate(() => window.idle());
    await warned;
    expect(await isBuilt(page)).toBe(false);
    await expectWorkingWallpaper(page);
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

  test('an error while warming up leads back to the wallpaper', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      WebGL2RenderingContext.prototype.linkProgram = () => {
        throw new Error('no shaders today');
      };
    });
    const warned = page.waitForEvent('console', (m) => m.type() === 'warning' && m.text().includes('no shaders today'));
    await page.goto('/?debug');
    await warned;
    await expectWorkingWallpaper(page);
    expect(errors).toEqual([]);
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
    await expect(html(page)).toHaveClass(/\bjs\b/);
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
      }, { intervals: [30] })
      .toBeCloseTo(3, 2);
    expect(seen.size, 'positions on the way').toBeGreaterThan(2);
    expect(await settled(page, position)).toBe(3);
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
    await expect(html(page)).toHaveAttribute('data-scene', 'on');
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

  /** The pointer goes back and forth, so that the camera never rests. `perPixel` makes the gaps follow the resolution. */
  const run = (page: Page, gaps: number[], perPixel = false) =>
    page.evaluate(([list, scaled]) => {
      list.forEach((gap, i) => {
        window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: i % 2 ? 0 : innerWidth }));
        window.frame(scaled ? gap * window.__scene!.ratio ** 2 : gap);
      });
    }, [gaps, perPixel] as const);

  test('goes down in steps while frames take too long, and not below 0.75', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 300 });
    await openPaced(page);
    expect(await ratio(page)).toBe(1);
    await run(page, Array(60).fill(60), true);
    expect(await ratio(page)).toBeCloseTo(0.8);
    await run(page, Array(120).fill(60), true);
    expect(await ratio(page)).toBe(0.75);
  });

  test('comes back when fewer pixels do not make the frames shorter', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 300 });
    await openPaced(page);
    await run(page, Array(60).fill(33.3));
    expect(await ratio(page)).toBeCloseTo(0.8);
    await run(page, Array(160).fill(33.3));
    expect(await ratio(page)).toBe(1);
  });

  test('is full in the still picture, and goes on from the last step with motion', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 300 });
    await openPaced(page);
    const size = () => canvas(page).evaluate((c: HTMLCanvasElement) => c.width);
    const full = await size();
    await run(page, Array(230).fill(60), true);
    expect(await ratio(page)).toBe(0.75);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => ratio(page)).toBe(1);
    expect(await size()).toBe(full);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => ratio(page)).toBe(0.75);
  });

  test('a new size takes back a step whose effect is not known yet', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 300 });
    await openPaced(page);
    await run(page, Array(60).fill(40));
    expect(await ratio(page)).toBeCloseTo(0.8);
    const before = await canvas(page).evaluate((c: HTMLCanvasElement) => c.height);
    await page.setViewportSize({ width: 320, height: 420 });
    await expect.poll(() => canvas(page).evaluate((c: HTMLCanvasElement) => c.height)).toBeGreaterThan(before);
    expect(await ratio(page)).toBe(1);
    await run(page, Array(55).fill(60));
    expect(await ratio(page)).toBeCloseTo(0.8);
  });

  test('follows the window to a denser screen', async ({ page }) => {
    await prepare(page);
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
    await page.setViewportSize({ width: 320, height: 300 });
    await openPaced(page);
    await run(page, [...Array(20).fill(16), 9000, 700, ...Array(100).fill(16)]);
    expect(await ratio(page)).toBe(1);
  });
});

test('on a fast screen the picture at rest gets 60 frames a second, and all of them while the camera moves', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 300 });
  await openPaced(page);
  const count = (gap: number, frames: number, sway = false) =>
    page.evaluate(([gap, frames, sway]) => {
      const { render } = window.__scene!.info;
      const before = render.frame;
      for (let i = 0; i < frames; i++) {
        if (sway) window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: i % 2 ? 0 : innerWidth }));
        window.frame(gap);
      }
      return render.frame - before;
    }, [gap, frames, sway] as const);
  // The camera comes to rest first.
  await count(16.7, 120);
  expect(await count(1000 / 60, 60), 'at 60 Hz').toBe(60);
  const slow = await count(1000 / 120, 120);
  expect(slow, 'at 120 Hz').toBeGreaterThanOrEqual(59);
  expect(slow, 'at 120 Hz').toBeLessThanOrEqual(61);
  expect(await count(1000 / 120, 60, true), 'at 120 Hz, moving').toBe(60);
});

test.describe('sun and moon', () => {
  /** The lines of the text on the start with each weather, in pixels of the canvas. */
  const lines = (page: Page, weathers: string[]) =>
    page.evaluate((texts) => {
      const { left, top } = document.querySelector('[data-scene-canvas]')!.getBoundingClientRect();
      const range = document.createRange();
      const weather = document.querySelector<HTMLElement>('[data-weather-line]')!;
      weather.hidden = false;
      return texts.flatMap((text) => {
        weather.textContent = text;
        return [...document.querySelectorAll('#start :is(h1, em, p)')].flatMap((e) => {
          range.selectNodeContents(e.firstChild!);
          return [...range.getClientRects()].map((r) => ({ x0: r.left - left, x1: r.right - left, y0: r.top - top, y1: r.bottom - top }));
        });
      });
    }, weathers);

  const orbitOf = (page: Page) =>
    page
      .evaluate((narrow) => {
        const { clientWidth, clientHeight } = document.querySelector('[data-scene-canvas]')!;
        return [clientWidth, clientHeight, matchMedia(narrow).matches, window.__scene!.text!] as const;
      }, NARROW)
      .then((input) => ({ width: input[0], height: input[1], ...createOrbit(...input) }));

  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [844, 390], [1440, 900]]) {
    for (const lang of ['de', 'en'] as const) {
      test(`keep clear of the text all day at ${width}x${height}, ${lang}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await prepare(page);
        await open(page, lang === 'de' ? '/?debug' : '/en?debug');
        await page.evaluate(() => document.fonts.ready);
        const orbit = await orbitOf(page);
        const { conditions, atHome } = ui[lang].live;
        const boxes = await lines(page, Object.values(conditions).map((text) => `-12°, ${text}, ${atHome}`));
        const minutes = 480;
        const day = Array.from({ length: minutes + 1 }, (_, i) => orbit.sun(i / minutes));

        const shown = [...day, orbit.moon].filter((body) => body.opacity);
        const gaps = shown.flatMap(({ x, y, r }) =>
          boxes.map(({ x0, x1, y0, y1 }) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)) - r)
        );
        expect(Math.min(...gaps)).toBeGreaterThan(0);
        expect(Math.min(...shown.map(({ x, r }) => x - r))).toBeGreaterThanOrEqual(0);
        expect(Math.max(...shown.map(({ x, r }) => x + r))).toBeLessThanOrEqual(orbit.width);
        for (const body of [day[minutes / 2], orbit.moon]) {
          expect(body.opacity).toBe(1);
          expect(body.y).toBeGreaterThan(body.r);
          expect(body.y).toBeLessThan(orbit.height * 0.45);
        }
        for (const end of [day[0], day[minutes]]) expect(end.opacity).toBe(0);
        const steps = day.slice(1).map(({ x, y }, i) => Math.hypot(x - day[i].x, y - day[i].y));
        expect(Math.max(...steps)).toBeLessThan(4);
      });
    }
  }

  test('do not move when the weather comes', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await prepare(page);
    const text = async () => {
      await open(page);
      return page.evaluate(() => window.__scene!.text);
    };
    const known = await text();
    await mockStatus(page, { ...status(), weather: null });
    expect(await text()).toEqual(known);
    await mockStatus(page, { ...status(), weather: { temp_c: -12.3, code: 57, is_day: true, wind_kmh: 11 } });
    expect(await text()).toEqual(known);
  });

  test('stay where they are in the sky when the camera leaves the start', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await prepare(page);
    await open(page);
    const text = () => page.evaluate(() => window.__scene!.text);
    const before = await text();
    await page.keyboard.press('3');
    await expectPlace(page, 3);
    await page.setViewportSize({ width: 360, height: 641 });
    await settledFrames(page);
    const after = await text();
    expect(after!.right).toBeCloseTo(before!.right, 0);
    expect(after!.bottom).toBeCloseTo(before!.bottom, 0);
  });

  test('without room next to the text they are not there', () => {
    const { sun, moon } = createOrbit(300, 500, true, { right: 295, bottom: 400, name: { right: 290, bottom: 200 }, travel: 500 });
    expect(moon.opacity).toBe(0);
    for (let day = 0; day <= 1; day += 0.1) expect(sun(day).opacity).toBe(0);
  });
});

test.describe('text on the picture', () => {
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
      test.setTimeout(270_000);
      await page.setViewportSize(viewport);
      await prepare(page);
      for (const [name, time] of Object.entries(TIMES)) {
        for (const flavor of ['black-metal', 'mocha', 'latte']) {
          await page.clock.setFixedTime(time);
          const chosen = await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
          await open(page, '/#contact');
          if (flavor === 'black-metal') await expect(html(page)).not.toHaveAttribute('data-theme');
          else await expect(html(page)).toHaveAttribute('data-theme', flavor);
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
            if (flavor === 'black-metal') await expect(page.locator('#contact .mail')).toHaveCSS('text-decoration-line', 'none');
            await text.hover();
            if (flavor === 'black-metal') await expect(page.locator('#contact .mail')).toHaveCSS('text-decoration-line', 'underline');
            else await expect(text).not.toHaveCSS('color', plain);
            expect.soft(await contrast(page, text), `${selector} under the pointer, ${name}, ${flavor}`).toBeGreaterThanOrEqual(4.5);
            await page.mouse.move(0, 0);
          }
          // Only the hash would change otherwise, and the page would keep its theme.
          await page.goto('about:blank');
          // Playwright leaves the order of several init scripts open.
          await chosen.dispose();
        }
      }
    });
  }

  const SKIES = { 'full moon': '2026-12-23T23:00:00Z', 'new moon': '2026-12-09T00:30:00Z', noon: '2026-12-15T11:20:00Z' };

  for (const [width, height] of [[320, 568], [360, 640]]) {
    test(`is readable under sun and moon in both languages at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await prepare(page);
      for (const path of ['/', '/en']) {
        for (const [name, time] of Object.entries(SKIES)) {
          await page.clock.setFixedTime(time);
          await open(page, `${path}?debug`);
          await page.evaluate(() => document.fonts.ready);
          await settle(page);
          for (const selector of ['h1', 'h1 em', '.tagline', '[data-weather-line]']) {
            const text = page.locator(`#start ${selector}`);
            expect.soft(await contrast(page, text), `${selector}, ${name}, ${path}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    });
  }

  const START = ['h1', 'h1 em', '.tagline', '[data-weather-line]'];

  const MOUNTAINS = [
    { title: 'where the name stands on the mountains', time: SKIES.noon },
    {
      title: 'in front of snowy mountains at sunset',
      time: TIMES.sunset,
      weather: { temp_c: -3, code: 0, is_day: true, wind_kmh: 5, snow_cm: 30 },
    },
  ];

  for (const { title, time, weather } of MOUNTAINS) {
    for (const [width, height] of [[932, 430], [1280, 600]]) {
      test(`is readable ${title} at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await prepare(page);
        if (weather) await mockStatus(page, status({ weather }));
        await page.clock.setFixedTime(time);
        await open(page);
        await page.evaluate(() => document.fonts.ready);
        if (weather) await expect(page.locator('#start [data-weather-line]')).toContainText(`${weather.temp_c}°`);
        await settle(page);
        for (const selector of START) {
          const text = page.locator(`#start ${selector}`);
          if (await text.isVisible()) expect.soft(await contrast(page, text), selector).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  /** Checks the texts that are still fully visible in a window too low to snap. */
  async function expectReadableAt(page: Page, part: number, sky: string) {
    await page.locator('#view').evaluate((view, p) => (view.scrollTop = p * view.clientHeight), part);
    await settled(page, position);
    for (const selector of START) {
      const text = page.locator(`#start ${selector}`);
      const hidden = await text.evaluate((e) => e.getBoundingClientRect().top < document.querySelector('#view')!.getBoundingClientRect().top);
      if (hidden) continue;
      expect.soft(await contrast(page, text), `${selector}, ${sky}, scrolled ${part}`).toBeGreaterThanOrEqual(4.5);
    }
  }

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`stays readable while a low window scrolls it away under ${reducedMotion}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 844, height: 390 });
      await prepare(page);
      await page.emulateMedia({ reducedMotion });
      for (const sky of ['noon', 'full moon'] as const) {
        await page.clock.setFixedTime(SKIES[sky]);
        await open(page);
        await page.evaluate(() => document.fonts.ready);
        // Back from the next place the camera cuts in the middle, and the text comes into view after that.
        const back = reducedMotion === 'reduce' ? [1, 0.45, 0.2, 0] : [];
        for (const part of [0.15, 0.3, 0.45, ...back]) await expectReadableAt(page, part, sky);
      }
    });
  }

  test('stays readable where it scrolls over the sun', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 460 });
    await prepare(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.clock.setFixedTime(TIMES.dawn);
    await open(page);
    await page.evaluate(() => document.fonts.ready);
    for (const part of [0.2, 0.25, 0.3]) await expectReadableAt(page, part, 'dawn');
  });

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
