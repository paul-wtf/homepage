import sharp from 'sharp';
import type { Spot, Zone } from '../../src/scripts/scene/kit';
import { BARN } from '../../src/scripts/scene/yard';
import type { Flavor } from '../../src/scripts/theme';
import { PREVIEW_PRESETS } from '../../src/scripts/wallpaper/scene';
import { test, expect, type Page } from './accelerated';
import { contrast, luminance } from './contrast';
import { openPaced } from './frames';
import {
  cluster, expectPlace, launcher, lock, lockScreen, mockStatus, node, prepare, run, showLauncher, showTerminal, status,
} from './term';

const DESKTOP = { width: 1440, height: 900 };
const NOON = '2026-12-15T11:00:00Z';
const NIGHT = '2026-12-15T21:00:00Z';

const CLEAR = { clouds: 0, fog: false, rain: 0, snow: 0, storm: false };
const weather = (code: number, over: Record<string, unknown> = {}) => ({
  weather: { temp_c: 1, code, is_day: true, wind_kmh: 5, snow_cm: 0, ...over },
});

test.use({ viewport: DESKTOP });
test.beforeEach(async ({ page }) => {
  await mockStatus(page);
  await page.clock.setFixedTime(NOON);
});

const values = (page: Page) => page.evaluate(() => window.__scene!.values!);
const frames = (page: Page) => page.evaluate(() => window.__scene!.info.render.frame);
const spot = (page: Page, id: Spot) => page.evaluate((name) => window.__scene!.spot(name)!, id);

const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

async function open(page: Page, path = '/?debug') {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'on');
}

async function visit(page: Page, place: number) {
  await page.keyboard.press(place ? String(place) : 'Home');
  await expectPlace(page, place);
  await expect.poll(() => page.evaluate(() => window.__scene!.position)).toBeCloseTo(place, 2);
  await settle(page);
}

const store = (page: Page, flavor: Flavor) =>
  page.addInitScript((name) => localStorage.setItem('paulwtf:theme', name), flavor);

const announce = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** The page as it is at another time. */
async function setTime(page: Page, time: string) {
  await page.clock.setFixedTime(time);
  await announce(page);
  await settle(page);
}

/** Gets a new status by letting the time pass after which the page asks again. */
async function update(page: Page, body: unknown, minute: number) {
  await mockStatus(page, body);
  await page.clock.setFixedTime(Date.parse(NOON) + minute * 60_000);
  const answer = page.waitForResponse('**/api/status');
  await announce(page);
  await answer;
  await settle(page);
}

interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}
const pixels = async (page: Page, clip: Clip) =>
  sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer();

const brightness = (rgb: Buffer) => {
  let sum = 0;
  for (let i = 0; i < rgb.length; i += 3) sum += luminance(rgb.subarray(i, i + 3));
  return sum / (rgb.length / 3);
};
/** The largest step of a color between two pictures. */
const difference = (a: Buffer, b: Buffer) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);

test.describe('the status', () => {
  const full = status({
    ...weather(63),
    server: { load1: 1, cpu_pct: 40, mem_pct: 30, uptime_s: 100, cpu_history: [] },
    projects: { linkhop: 'down', tidalwave: 'up' },
    cluster: cluster(),
  });
  const known = {
    load: 0.4,
    sky: { ...CLEAR, clouds: 1, rain: 2 },
    racks: [{ name: 'node-a' }, { name: 'node-b' }, { name: 'node-c' }],
    houses: { linkhop: 'dark', tidalwave: 'lit', 'luna-plugins': 'faint' },
  };

  test('is in the picture when it comes before the scene', async ({ page }) => {
    await prepare(page);
    await mockStatus(page, full);
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.documentElement.dataset.scene !== 'on') return;
        const { weather } = document.querySelector<HTMLElement>('[data-wallpaper]')!.dataset;
        Object.assign(window, { first: { weather, values: window.__scene!.values } });
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-scene'] });
    });
    await open(page);
    const first = await page.evaluate(() => (window as unknown as { first: unknown }).first);
    expect(first).toMatchObject({ weather: 'rain', values: known });
  });

  test('gets into the picture when it comes after the scene', async ({ page }) => {
    await prepare(page);
    let answer = () => {};
    const ready = new Promise<void>((done) => (answer = done));
    await page.route('**/api/status', async (route) => {
      await ready;
      await route.fulfill({ json: full });
    });
    await open(page);
    expect(await values(page)).toMatchObject({ load: 0.15, sky: CLEAR, houses: { linkhop: 'lit' } });
    answer();
    await expect.poll(() => values(page)).toMatchObject(known);
  });

  test('without an API the clock gives the light, and the racks have no names', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !m.location().url.includes('/api/') && errors.push(m.text()));
    await prepare(page);
    await page.route('**/api/**', (route) => route.abort());
    await open(page);
    const blank = { name: null, share: null, ready: true };
    expect(await values(page)).toMatchObject({ light: { stars: 0 }, sky: CLEAR, load: 0.15, racks: [blank, blank, blank] });
    await setTime(page, NIGHT);
    expect(await values(page)).toMatchObject({ light: { stars: 1, sun: null } });
    await visit(page, 5);
    await expect(page.locator('[data-label^="node:"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('has no debug values without the address asking for them', async ({ page }) => {
    await open(page, '/');
    expect(await page.evaluate(() => '__scene' in window)).toBe(false);
  });
});

test.describe('the preview of the terminal', () => {
  test('changes the picture while the terminal stays open, and goes back', async ({ page }) => {
    await prepare(page);
    await mockStatus(page, status(weather(63)));
    await open(page);
    await expect.poll(() => values(page)).toMatchObject({ sky: { rain: 2 }, ground: false });
    await showTerminal(page);
    await run(page, 'weather --preview snow');
    await expect.poll(() => values(page)).toMatchObject({ sky: { rain: 0, snow: 2 }, ground: true, light: { sun: null } });
    await expect(page.locator('.term input')).toBeFocused();
    await update(page, status(weather(45)), 1);
    expect(await values(page)).toMatchObject({ sky: { snow: 2, fog: false } });
    await run(page, 'weather --preview off');
    await expect.poll(() => values(page)).toMatchObject({ sky: { snow: 0, fog: true }, ground: false });
    await expect(page.locator('.term input')).toBeFocused();
  });

  test('counts for a scene that comes later', async ({ page }) => {
    await prepare(page);
    await page.addInitScript((scene) => {
      addEventListener('load', () => dispatchEvent(new CustomEvent('paulwtf:wallpaper-preview', { detail: { scene } })));
    }, PREVIEW_PRESETS.fog);
    await open(page);
    expect(await values(page)).toMatchObject({ sky: { fog: true } });
  });

  test('blends over, except under reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 600 });
    await mockStatus(page, status(weather(0)));
    await openPaced(page);
    const preview = (name: string) =>
      page.evaluate((scene) => {
        dispatchEvent(new CustomEvent('paulwtf:wallpaper-preview', { detail: { scene } }));
      }, PREVIEW_PRESETS[name]);
    /** The green of the sky in the corner that has no text. */
    const sky = (gaps: number[]) =>
      page.evaluate((list) => {
        list.forEach(window.frame);
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
        const gl = canvas.getContext('webgl2')!;
        const pixel = new Uint8Array(4);
        gl.readPixels(canvas.width - 8, canvas.height - 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return pixel[1];
      }, gaps);
    const day = await sky([16]);
    await preview('night');
    const soon = await sky([16, 16]);
    expect(Math.abs(soon - day)).toBeLessThan(6);
    const halfway = await sky(Array(20).fill(50));
    const late = await sky(Array(160).fill(50));
    expect(halfway).toBeLessThan(day - 8);
    expect(halfway).toBeGreaterThan(late + 8);
    expect(late).toBeLessThan(40);

    await prepare(page);
    await openPaced(page);
    await preview('night');
    expect(await sky([16])).toBe(late);
  });
});

test.describe('the cluster', () => {
  const tags = (page: Page) => page.locator('[data-label^="node:"]');
  const racks = (names: string[], over: Record<number, Record<string, unknown>> = {}) =>
    status({ cluster: cluster({ nodes: names.map((name, i) => node(name, over[i])) }) });
  const names = (count: number) => Array.from({ length: count }, (_, i) => `node-${'abcdefgh'[i]}`);

  /** The racks beside the window. */
  const ROOM = { x: 830, y: 420, width: 560, height: 300 };
  const red = (rgb: Buffer) => {
    let count = 0;
    for (let i = 0; i < rgb.length; i += 3) if (rgb[i] > 150 && rgb[i] > rgb[i + 1] * 1.5) count++;
    return count;
  };

  for (const count of [1, 4, 8]) {
    test(`builds ${count} racks with their names, also without a known size`, async ({ page }) => {
      await prepare(page);
      const over = { 0: { storage_total: null }, 1: { storage_total: 0 }, 2: { storage_used: null } };
      await mockStatus(page, racks(names(count), over));
      await open(page);
      await visit(page, 5);
      await expect(tags(page)).toHaveCount(count);
      const texts = await tags(page).allTextContents();
      expect(texts.map((text) => text.split(' ')[0])).toEqual(names(count));
      expect(texts.join(' ')).not.toMatch(/NaN|Infinity|undefined|null/);
      expect(texts.slice(0, 3)).toEqual(names(count).slice(0, 3));
      if (count > 3) expect(texts[3]).toMatch(/^node-d 29\s?%$/);

      await expect(page.locator('[data-label^="node:"].is-shown')).toHaveCount(count);
      const boxes = await tags(page).evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
      const window_ = (await page.locator('#homelab [data-win]').boundingBox())!;
      const above = await page.evaluate(() =>
        window.__scene!.labels.flatMap(({ id, x }) => (id.startsWith('node:') ? [x] : []))
      );
      boxes.forEach((box, i) => {
        expect(box.left).toBeGreaterThan(window_.x + window_.width);
        expect(box.right).toBeLessThan(DESKTOP.width);
        if (i) expect(box.left + box.width / 2).toBeGreaterThan(boxes[i - 1].left + boxes[i - 1].width / 2);
        if (count < 8) expect(Math.abs(box.left + box.width / 2 - 10 - above[i])).toBeLessThan(2);
      });
    });
  }

  test('a node that is not ready turns orange in Black Metal', async ({ page }) => {
    await prepare(page);
    await mockStatus(page, racks(names(3), { 1: { ready: false } }));
    await open(page);
    await visit(page, 5);
    await expect(page.locator('[data-label="node:node-b"]')).toHaveCSS('color', 'rgb(231, 138, 83)');
  });

  test('a node that is not ready turns red', async ({ page }) => {
    await store(page, 'mocha');
    await prepare(page);
    await mockStatus(page, racks(names(3)));
    await open(page);
    await visit(page, 5);
    expect(red(await pixels(page, ROOM))).toBe(0);
    await update(page, racks(names(3), { 1: { ready: false } }), 1);
    const down = page.locator('[data-label="node:node-b"]');
    await expect(down).toHaveClass(/is-down/);
    await expect(down).toHaveCSS('color', 'rgb(243, 139, 168)');
    expect(red(await pixels(page, ROOM))).toBeGreaterThan(100);
    await update(page, racks(names(3)), 2);
    await expect(down).not.toHaveClass(/is-down/);
    expect(red(await pixels(page, ROOM))).toBe(0);
  });

  test('a new list builds other racks, and leaves nothing behind and the visitor in place', async ({ page }) => {
    await prepare(page);
    const [few, many] = [racks(names(3)), racks(['node-x', 'node-y', 'node-z', 'node-b', 'node-c'], { 1: { ready: false } })];
    await mockStatus(page, few);
    await open(page);
    await visit(page, 5);
    const link = page.locator('#top-nav [data-section="homelab"]');
    await link.focus();
    const state = () =>
      page.evaluate(() => {
        const { position, info } = window.__scene!;
        return { position, ...info.memory, top: document.querySelector('#view')!.scrollTop };
      });
    const before = await state();
    const place = await spot(page, 'terminal');
    for (let i = 1; i <= 5; i++) {
      await update(page, i % 2 ? many : few, 2 * i);
      await expect(tags(page)).toHaveCount(i % 2 ? 5 : 3);
      await expect(page.locator('[data-label^="node:"].is-shown')).toHaveCount(i % 2 ? 5 : 3);
      expect(await spot(page, 'terminal')).toEqual(place);
      await expect(link).toBeFocused();
    }
    await update(page, few, 12);
    expect(await state()).toEqual(before);
  });

  test('another name of the same length finds its rack, and one that comes twice leaves no label behind', async ({ page }) => {
    await prepare(page);
    await mockStatus(page, racks(names(3)));
    await open(page);
    await visit(page, 5);
    const at = (name: string) => page.locator(`[data-label="node:${name}"]`).boundingBox();
    const before = await at('node-b');
    await update(page, racks(['node-a', 'node-x', 'node-c']), 1);
    await expect(page.locator('[data-label="node:node-x"]')).toHaveClass(/is-shown/);
    expect(await at('node-x')).toEqual(before);

    await update(page, racks(['node-a', 'node-b', 'node-b']), 2);
    await expect(tags(page)).toHaveText([/^node-a/, /^node-b/]);
    await update(page, racks(['node-a', 'node-c']), 3);
    await expect(tags(page)).toHaveText([/^node-a/, /^node-c/]);
  });
});

test.describe('time', () => {
  const setVisibility = (state: string) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  test('a tab that comes back in the evening has the light of the evening in its first frame', async ({ page }) => {
    await store(page, 'mocha');
    await mockStatus(page, status(weather(0)));
    await openPaced(page);
    /** The upper right corner, in the first frame after the tab is shown. */
    const first = async () => {
      await page.evaluate(setVisibility, 'visible');
      return page.evaluate(() => {
        window.frame(16);
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
        const gl = canvas.getContext('webgl2')!;
        const pixel = new Uint8Array(4);
        gl.readPixels(canvas.width - 8, canvas.height - 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return [...pixel.subarray(0, 3)];
      });
    };
    await page.evaluate(setVisibility, 'hidden');
    const noon = await first();
    expect(noon[2]).toBeGreaterThan(110);
    await page.evaluate(setVisibility, 'hidden');
    await page.clock.setFixedTime(NIGHT);
    const night = await first();
    expect(night.every((v) => v < 45), `${night}`).toBe(true);
    expect(await values(page)).toMatchObject({ light: { stars: 1 } });
  });

  test('what moves goes on where it stopped, and never more than 50 ms at once', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 600 });
    await mockStatus(page, status(weather(65)));
    const draw = (gap: number, against: string | null, as: string) =>
      page.evaluate(([time, other, name]) => {
        window.frame(time);
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
        const gl = canvas.getContext('webgl2')!;
        const now = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, now);
        const pictures = ((window as unknown as { pictures?: Record<string, Uint8Array> }).pictures ??= {});
        pictures[name] = now;
        if (!other) return 0;
        const before = pictures[other];
        let changed = 0;
        for (let i = 0; i < now.length; i++) if (Math.abs(now[i] - before[i]) > 1) changed++;
        return changed;
      }, [gap, against, as] as const);

    await openPaced(page);
    await draw(16, null, 'before');
    await page.evaluate(setVisibility, 'hidden');
    await page.evaluate(setVisibility, 'visible');
    expect(await draw(3_600_000, 'before', 'back'), 'after an hour in the background').toBe(0);
    expect(await draw(50, 'back', 'next'), 'rain that falls').toBeGreaterThan(500);
    const steps = await Promise.all([50, 9000].map(async (gap) => {
      const other = await page.context().newPage();
      await other.setViewportSize({ width: 480, height: 600 });
      await other.clock.setFixedTime(NOON);
      await mockStatus(other, status(weather(65)));
      await openPaced(other);
      const picture = await other.evaluate((time) => {
        window.frame(time);
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
        return canvas.toDataURL();
      }, gap);
      await other.close();
      return picture;
    }));
    expect(steps[0] === steps[1], 'a frame that took nine seconds').toBe(true);
  });
});

/** Counts frames until there was none for a while. */
async function drawn(page: Page): Promise<number> {
  let last = -1;
  await expect
    .poll(async () => {
      const before = last;
      last = await frames(page);
      return last === before;
    }, { intervals: [400] })
    .toBe(true);
  return last;
}

test.describe('without a GPU', () => {
  test.use({ accelerated: false });

  /** Without the page in front of it. */
  const scenery = async (page: Page) => {
    const style = '#top-nav, main, .zen-frame, [data-labels-layer] { visibility: hidden !important; }';
    return sharp(await page.screenshot({ style })).removeAlpha().raw().toBuffer();
  };

  test('the scene is a picture that stands still until something changes', async ({ page }) => {
    await mockStatus(page, status(weather(0)));
    await open(page);
    await expect(page.locator('[data-scene-canvas]')).toHaveCSS('opacity', '1');
    let before = await drawn(page);
    let picture = await scenery(page);
    await page.mouse.move(900, 300);
    await page.mouse.move(1200, 500);
    await page.waitForTimeout(700);
    expect(await frames(page)).toBe(before);
    expect(difference(picture, await scenery(page))).toBe(0);

    const changes: [string, () => Promise<unknown>][] = [
      ['another place', async () => {
        await page.keyboard.press('2');
        await expectPlace(page, 2);
      }],
      ['another project', () => page.locator('[data-next-house]').click()],
      ['rain', () => update(page, status(weather(63)), 2)],
      ['another flavor', async () => {
        await page.locator('#theme-toggle').click();
        await page.locator('#theme-menu').getByText('latte').click();
      }],
      ['the evening', () => setTime(page, NIGHT)],
    ];
    for (const [what, change] of changes) {
      await change();
      await expect.poll(() => frames(page), { message: what }).toBeGreaterThan(before);
      const after = await drawn(page);
      expect(after - before, `frames for ${what}`).toBeLessThanOrEqual(8);
      const next = await scenery(page);
      expect(difference(picture, next), what).toBeGreaterThan(20);
      await page.waitForTimeout(500);
      expect(await frames(page), `after ${what}`).toBe(after);
      [before, picture] = [after, next];
    }
  });

  test('the page still scrolls smoothly, and the camera cuts', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const [tops, positions] = [new Set<number>(), new Set<number>()];
      Object.assign(window, {
        seen: () => {
          const seen = { tops: tops.size, positions: [...positions] };
          tops.clear();
          positions.clear();
          return seen;
        },
      });
      const look = () => {
        tops.add(document.querySelector('#view')!.scrollTop);
        positions.add(window.__scene!.position);
        requestAnimationFrame(look);
      };
      look();
    });
    const seen = () => page.evaluate(() => (window as unknown as { seen(): { tops: number; positions: number[] } }).seen());
    let before = await drawn(page);
    for (const [key, place, positions] of [
      ['1', 1, [0, 1]],
      ['Home', 0, [1, 0]],
      ['1', 1, [0, 1]],
      ['3', 3, [1, 2, 3]],
    ] as const) {
      await seen();
      await page.keyboard.press(key);
      await expectPlace(page, place);
      const after = await drawn(page);
      const { tops, positions: all } = await seen();
      expect(all).toEqual(positions);
      expect(tops).toBeGreaterThan(6);
      expect(after - before, `frames to place ${place}`).toBeLessThanOrEqual(3);
      before = after;
    }
  });

  test('a browser that refuses the first probe gets it too', async ({ page }) => {
    await page.addInitScript(() => {
      const canvas = HTMLCanvasElement.prototype;
      const { getContext } = canvas;
      canvas.getContext = function (this: HTMLCanvasElement, type: string, options?: WebGLContextAttributes) {
        return options?.failIfMajorPerformanceCaveat ? null : Reflect.apply(getContext, this, [type, options]);
      } as typeof getContext;
      const gl = WebGL2RenderingContext.prototype;
      const { getParameter } = gl;
      gl.getParameter = function (name) {
        return name === 0x9246 ? 'a GPU' : getParameter.call(this, name);
      };
    });
    await open(page);
    const still = await drawn(page);
    await page.waitForTimeout(700);
    expect(await frames(page)).toBe(still);
  });

  test('a renderer that tells its name is not asked again', async ({ page }) => {
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const { getParameter, getExtension } = gl;
      gl.getParameter = function (name) {
        return name === gl.RENDERER ? 'Apple Software Renderer' : getParameter.call(this, name);
      };
      const asked: string[] = [];
      Object.assign(window, { asked });
      gl.getExtension = function (this: WebGL2RenderingContext, name: string) {
        asked.push(name);
        return Reflect.apply(getExtension, this, [name]);
      } as typeof getExtension;
    });
    await open(page);
    await drawn(page);
    expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).not.toContain('WEBGL_debug_renderer_info');
  });

  test('labels stand at their houses', async ({ page }) => {
    await open(page);
    await page.keyboard.press('2');
    await expectPlace(page, 2);
    const label = page.locator('[data-label="project:linkhop"]');
    await label.click();
    await drawn(page);
    await expect(label).toHaveCSS('opacity', '1');
    const { x } = await spot(page, 'project:linkhop');
    const box = (await label.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - 10 - x)).toBeLessThan(80);
  });
});

test('follows the setting for reduced motion while it is open', async ({ page }) => {
  await open(page);
  const moves = async () => {
    const before = await frames(page);
    await expect.poll(() => frames(page)).toBeGreaterThan(before + 5);
  };
  await moves();
  await prepare(page);
  await drawn(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await moves();
});

declare global {
  interface Window {
    sky: number;
  }
}

test('no flash stays in the picture when reduced motion is turned on during it', async ({ page }) => {
  // A flash comes after 40 to 100 frames, however long the CPU needs for them.
  test.setTimeout(330_000);
  await page.clock.setFixedTime(NIGHT);
  await page.addInitScript(() => {
    Math.random = () => 0;
    // The blue of the sky in the upper left corner after each frame. The canvas is empty once the browser has shown it.
    const real = window.requestAnimationFrame;
    const pixel = new Uint8Array(4);
    let last = 0;
    window.sky = 0;
    window.requestAnimationFrame = (cb) =>
      real((now) => {
        cb(now);
        const frame = window.__scene?.info.render.frame ?? 0;
        if (frame === last) return;
        last = frame;
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
        const gl = canvas.getContext('webgl2')!;
        gl.readPixels(8, canvas.height - 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        window.sky = pixel[2];
      });
  });
  await page.setViewportSize({ width: 480, height: 400 });
  await mockStatus(page, status(weather(99)));
  await open(page);
  await expect.poll(() => values(page)).toMatchObject({ sky: { storm: true } });
  const sky = () => page.evaluate(() => window.sky);
  await prepare(page);
  await drawn(page);
  const dark = await sky();
  // The clouds that pass alone change it by up to 12, a flash by almost 40.
  for (let i = 0; i < 5; i++) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(sky, { message: 'a flash', intervals: [20], timeout: 60_000 }).toBeGreaterThan(dark + 20);
    await prepare(page);
    await expect.poll(sky, { message: `switch ${i}` }).toBeLessThan(dark + 10);
  }
});

test.describe('the flavor', () => {
  const SKY = { x: 1000, y: 60, width: 420, height: 160 };
  const VILLAGE = { x: 440, y: 740, width: 420, height: 140 };
  const RACKS = { x: 830, y: 420, width: 560, height: 300 };

  test.beforeEach(async ({ page }) => {
    await prepare(page);
    await mockStatus(page, status(weather(0)));
  });

  async function choose(page: Page, flavor: Flavor) {
    await showLauncher(page, `theme ${flavor}`);
    await page.keyboard.press('Enter');
    await expect(launcher(page)).toBeHidden();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('paulwtf:theme'))).toBe(flavor);
    await page.keyboard.press('Escape');
    await expect(page.locator('.term input')).toBeHidden();
    await settle(page);
  }

  /** What the page does for a new flavor, without the terminal and its frames. */
  const set = (page: Page, flavor: Flavor) =>
    page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
      localStorage.setItem('paulwtf:theme', name);
      dispatchEvent(new Event('paulwtf:theme'));
    }, flavor);

  const looks = async (page: Page) => {
    await visit(page, 0);
    const [sky, village] = [await pixels(page, SKY), await pixels(page, VILLAGE)];
    await visit(page, 3);
    const { x, y } = await spot(page, 'terminal');
    const monitor = await pixels(page, { x: x - 40, y: y + 10, width: 120, height: 60 });
    await visit(page, 5);
    return { sky, village, monitor, racks: await pixels(page, RACKS) };
  };

  /** The median of the distance between the channels: 0 is grey. */
  const color = (rgb: Buffer) => {
    const all = Array.from({ length: rgb.length / 3 }, (_, i) => {
      const pixel = rgb.subarray(3 * i, 3 * i + 3);
      return Math.max(...pixel) - Math.min(...pixel);
    });
    return all.sort((a, b) => a - b)[all.length >> 1];
  };

  test('another Catppuccin flavor changes the accents and not the sky', async ({ page }) => {
    await store(page, 'mocha');
    await open(page);
    const mocha = await looks(page);
    await choose(page, 'latte');
    const latte = await looks(page);
    expect(difference(mocha.sky, latte.sky)).toBe(0);
    for (const part of ['village', 'monitor', 'racks'] as const) {
      expect(difference(mocha[part], latte[part]), part).toBeGreaterThan(40);
    }
  });

  test('Black Metal and Mocha switch back and forth', async ({ page }) => {
    await open(page);
    const before = await looks(page);
    const programs = () => page.evaluate(() => window.__scene!.info.programs!.length);
    const ready = await programs();
    await choose(page, 'mocha');
    const mocha = await looks(page);
    await choose(page, 'black-metal');
    const after = await looks(page);
    expect(await programs()).toBe(ready);
    expect(difference(before.sky, mocha.sky)).toBeGreaterThan(0);
    for (const part of ['village', 'racks'] as const) {
      expect(difference(before[part], mocha[part]), part).toBeGreaterThan(40);
    }
    for (const part of ['sky', 'village', 'racks'] as const) {
      expect(difference(before[part], after[part]), part).toBe(0);
    }
  });

  test('a switch on the lock screen shows after unlocking', async ({ page }) => {
    await open(page);
    expect(color(await pixels(page, SKY))).toBeLessThanOrEqual(4);
    await lockScreen(page);
    await set(page, 'mocha');
    await page.keyboard.press('x');
    await expect(lock(page)).toBeHidden();
    await expect.poll(async () => color(await pixels(page, SKY))).toBeGreaterThan(10);
  });

  test('a switch shows at once under reduced motion', async ({ page }) => {
    await open(page);
    expect(color(await pixels(page, SKY))).toBeLessThanOrEqual(4);
    await set(page, 'mocha');
    await settle(page);
    const switched = await pixels(page, SKY);
    await open(page);
    await settle(page);
    const reloaded = await pixels(page, SKY);
    expect(color(reloaded)).toBeGreaterThan(10);
    expect(difference(switched, reloaded)).toBe(0);
  });

  test('sky and snow are grey in Black Metal', async ({ page }) => {
    /** At night the windows light the snow in the village, so there it is measured beside it. */
    const OPEN_SNOW = { x: 180, y: 760, width: 140, height: 60 };
    await mockStatus(page, status(weather(0, { snow_cm: 12 })));
    const look = async (time: string) => {
      await page.clock.setFixedTime(time);
      await open(page);
      await expect.poll(() => values(page)).toMatchObject({ ground: true });
      await settle(page);
      const snow = await pixels(page, time === NOON ? VILLAGE : OPEN_SNOW);
      return { sky: color(await pixels(page, SKY)), snow: color(snow) };
    };
    for (const time of [NOON, NIGHT]) {
      const { sky, snow } = await look(time);
      expect.soft(sky, `sky, ${time}`).toBeLessThanOrEqual(4);
      expect.soft(snow, `snow, ${time}`).toBeLessThanOrEqual(4);
    }
    await store(page, 'mocha');
    expect((await look(NOON)).sky, 'sky in Mocha').toBeGreaterThan(10);
    expect((await look(NIGHT)).snow, 'snow in Mocha').toBeGreaterThan(10);
  });

  test('the light around the moon has no rings on the black sky', async ({ page }) => {
    await page.clock.setFixedTime(NIGHT);
    await open(page);
    await settle(page);
    const GLOW = { x: 720, y: 240, width: 80, height: 70 };
    const rgb = await pixels(page, GLOW);
    // Between two tones a dithered fall mixes both, and a ring changes from one to the other.
    let alone = 0;
    for (let y = 0; y < GLOW.height; y++) {
      for (let x = 1; x < GLOW.width - 1; x++) {
        const [left, here, right] = [-1, 0, 1].map((to) => rgb[3 * (y * GLOW.width + x + to) + 1]);
        if (here !== left && here !== right) alone++;
      }
    }
    expect(alone / (GLOW.width * GLOW.height)).toBeGreaterThan(0.08);
  });

  test('the whole campfire burns orange in Black Metal, and has its pale flames back in Mocha', async ({ page }) => {
    await open(page);
    await visit(page, 4);
    const { x, y } = await spot(page, 'pane:pax');
    const fire = async () => {
      const rgb = await pixels(page, { x: Math.round(x) - 15, y: Math.round(y) - 20, width: 55, height: 90 });
      const seen = { orange: 0, pale: 0, yellow: 0 };
      for (let i = 0; i < rgb.length; i += 3) {
        const [r, g, b] = rgb.subarray(i, i + 3);
        if (r <= 180) continue;
        seen[b < 0.6 * r ? 'orange' : 'pale']++;
        if (g > 0.9 * r) seen.yellow++;
      }
      return seen;
    };
    const before = await fire();
    expect(before.orange).toBeGreaterThan(1000);
    expect(before.pale).toBeLessThan(100);
    await set(page, 'mocha');
    await settle(page);
    const mocha = await fire();
    expect(mocha.pale).toBeGreaterThan(500);
    expect(mocha.yellow).toBeGreaterThan(180);
    await set(page, 'black-metal');
    await settle(page);
    expect(await fire()).toEqual(before);
  });
});

test.describe('weather', () => {
  test.beforeEach(async ({ page }) => prepare(page));

  test('under reduced motion there is snow on the ground, and nothing falls or flashes', async ({ page }) => {
    const LAND = { x: 200, y: 560, width: 700, height: 200 };
    await mockStatus(page, status(weather(3)));
    await open(page);
    const bare = brightness(await pixels(page, LAND));
    await update(page, status(weather(3, { snow_cm: 12 })), 1);
    expect(brightness(await pixels(page, LAND))).toBeGreaterThan(bare * 2);

    for (const [minute, code] of [[2, 96], [3, 75]]) {
      await update(page, status(weather(code)), minute);
      await expect.poll(() => values(page)).toMatchObject({ sky: { clouds: 1 } });
      const still = await frames(page);
      const picture = await pixels(page, LAND);
      await page.waitForTimeout(700);
      expect(await frames(page)).toBe(still);
      expect(difference(picture, await pixels(page, LAND))).toBe(0);
    }
  });

  test('snow on the ground stays dark at night', async ({ page }) => {
    const LAND = { x: 200, y: 560, width: 700, height: 200 };
    await page.clock.setFixedTime(NIGHT);
    await mockStatus(page, status(weather(73, { snow_cm: 12 })));
    await open(page);
    await expect.poll(() => values(page)).toMatchObject({ ground: true });
    await settle(page);
    expect(brightness(await pixels(page, LAND))).toBeLessThan(0.12);
  });

  const area = (left: number, top: number, right: number, bottom: number): Clip => ({
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  });
  /** Beside or above the window: the air at the places above the ground, and the earth at all of them. */
  const VIEWS = [
    {
      viewport: DESKTOP,
      air: area(620, 60, 1420, 560),
      earth: {
        1: area(700, 800, 900, 880),
        2: area(700, 840, 1000, 880),
        3: area(700, 800, 1300, 880),
        4: area(700, 800, 1300, 880),
        5: area(600, 60, 1400, 860),
        6: area(20, 60, 1410, 460),
      },
      workshop: area(730, 370, 1330, 630),
    },
    {
      viewport: { width: 390, height: 844 },
      air: area(15, 50, 375, 300),
      earth: {
        1: area(20, 360, 200, 385),
        2: area(20, 325, 370, 385),
        3: area(20, 350, 370, 385),
        4: area(20, 330, 370, 385),
        5: area(20, 60, 370, 385),
        6: area(20, 60, 370, 385),
      },
      workshop: area(50, 180, 340, 300),
    },
  ];
  const prepareFall = (page: Page) =>
    page.addInitScript(() => {
      const draw = WebGL2RenderingContext.prototype.drawElementsInstanced;
      WebGL2RenderingContext.prototype.drawElementsInstanced = function (mode, count, ...rest) {
        // Drops and flakes are quads, and nothing else with instances is.
        if (!('dry' in window) || count !== 6) draw.call(this, mode, count, ...rest);
      };
    });
  /** The same picture with what falls and without it, in the same light. */
  const wetAndDry = async (page: Page, clip: Clip, weather: 'rain' | 'snow', intensity: number) => {
    const picture = async (dry: boolean) => {
      await page.evaluate(([scene, without]) => {
        if (without) Object.assign(window, { dry: true });
        else delete (window as { dry?: true }).dry;
        dispatchEvent(new CustomEvent('paulwtf:wallpaper-preview', { detail: { scene } }));
      }, [{ ...PREVIEW_PRESETS.rain, weather, intensity }, dry] as const);
      await settle(page);
      return pixels(page, clip);
    };
    return [await picture(false), await picture(true)] as const;
  };

  for (const { viewport, air, earth, workshop } of VIEWS) {
    test(`falls at every place above the ground and only there, at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(viewport);
      await mockStatus(page, status(weather(3)));
      await prepareFall(page);
      await open(page);
      /** How many of a thousand pixels in an area are changed by what falls. */
      const fall = async (weather: 'rain' | 'snow', intensity: number) => {
        const [wet, dry] = await wetAndDry(page, area(0, 0, viewport.width, viewport.height), weather, intensity);
        return ({ x, y, width, height }: Clip) => {
          let changed = 0;
          for (let row = y; row < y + height; row++) {
            for (let i = 3 * (row * viewport.width + x) + 1, end = i + 3 * width; i < end; i += 3) {
              if (Math.abs(wet[i] - dry[i]) > 8) changed++;
            }
          }
          return Math.round((changed / width / height) * 1e5) / 100;
        };
      };

      const programs = () => page.evaluate(() => window.__scene!.info.programs!.length);
      const calls: number[] = [];
      for (const place of [0, 1, 2, 3, 4, 5, 6] as const) {
        await visit(page, place);
        const ready = await programs();
        for (const kind of ['rain', 'snow'] as const) {
          const heavy = await fall(kind, 3);
          calls.push(await page.evaluate(() => window.__scene!.info.render.calls));
          if (!place) continue;
          expect.soft(heavy(earth[place]), `${kind} on the earth at ${place}`).toBe(0);
          if (place > 4) continue;
          if (place === 3) expect.soft(heavy(workshop), `${kind} in the workshop`).toBe(0);
          const [light, normal, most] = [(await fall(kind, 1))(air), (await fall(kind, 2))(air), heavy(air)];
          const name = `${kind} at ${place}: ${light}, ${normal}, ${most}`;
          test.info().annotations.push({ type: 'changed per mille', description: name });
          expect.soft(light, name).toBeGreaterThan(0.6);
          expect.soft(normal, name).toBeGreaterThan(light * 1.25);
          expect.soft(most, name).toBeGreaterThan(normal * 1.1);
          expect.soft(most, name).toBeGreaterThan(kind === 'rain' ? 12 : 2.5);
        }
        expect.soft(await programs(), `shaders after a change of the weather at ${place}`).toBe(ready);
      }
      test.info().annotations.push({ type: 'draw calls in rain and snow', description: calls.join(', ') });
      expect(Math.max(...calls)).toBeLessThan(150);
    });
  }

  const inFront: Zone = { ...BARN, z: [BARN.z[1], BARN.z[1] + 10] };
  for (const [where, zone, falls] of [['inside the barn', BARN, false], ['in front of the barn', inFront, true]] as const) {
    test(`${falls ? 'rain and snow fall' : 'nothing falls'} ${where}`, async ({ page }) => {
      await mockStatus(page, status(weather(3)));
      await prepareFall(page);
      const outside = Object.entries(zone)
        .map(([axis, [from, to]]) => `place.${axis} < ${from.toFixed(3)} || place.${axis} > ${to.toFixed(3)}`)
        .join(' || ');
      // Draws only what is in the zone, and in front of the walls, so that all of it shows and nothing else does.
      await page.addInitScript((outside) => {
        const { shaderSource } = WebGL2RenderingContext.prototype;
        const end = 'gl_Position = projectionMatrix * view;';
        WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
          const isFall = source.includes('attribute vec4 spot;') && source.includes(end);
          if (isFall) document.documentElement.dataset.narrowed = '';
          shaderSource.call(this, shader, isFall ? source.replace(end, `${end} gl_Position.z = -gl_Position.w; if (${outside}) gl_Position = vec4(2.);`) : source);
        };
      }, outside);
      await open(page);
      await expect(page.locator('html')).toHaveAttribute('data-narrowed', '');
      await visit(page, 4);
      for (const kind of ['rain', 'snow'] as const) {
        const change = difference(...(await wetAndDry(page, area(620, 60, 1420, 880), kind, 3)));
        if (falls) expect(change, kind).toBeGreaterThan(8);
        else expect(change, kind).toBe(0);
      }
    });
  }
});

test.describe('text on the picture', () => {
  const TEXTS = ['h1', 'h1 em', '.tagline', '[data-weather-line]'];
  const hour = (h: number) => `2026-12-15T${String(h).padStart(2, '0')}:00:00Z`;
  const readable = async (page: Page, when: string) => {
    for (const selector of TEXTS) {
      const text = page.locator(`#start ${selector}`);
      if (!(await text.isVisible())) continue;
      expect.soft(await contrast(page, text), `${selector}, ${when}`).toBeGreaterThanOrEqual(4.5);
    }
  };

  for (const [sky, code] of [['a clear', 0], ['an overcast', 3]] as const) {
    test(`is readable at every full hour under ${sky} sky`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 960, height: 640 });
      await prepare(page);
      await mockStatus(page, status(weather(code)));
      await open(page);
      await page.evaluate(() => document.fonts.ready);
      for (let h = 0; h < 24; h++) {
        await setTime(page, hour(h));
        await readable(page, `${h} UTC`);
      }
    });
  }

  for (const viewport of [DESKTOP, { width: 390, height: 844 }]) {
    test(`is readable in every weather at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(viewport);
      await prepare(page);
      for (const code of [45, 65, 75]) {
        await mockStatus(page, status(weather(code, { snow_cm: 12 })));
        await open(page);
        await page.evaluate(() => document.fonts.ready);
        for (const h of [23, 7, 11]) {
          await setTime(page, hour(h));
          await readable(page, `code ${code}, ${h} UTC`);
        }
      }
      await visit(page, 6);
      expect(await contrast(page, page.locator('#contact .mail span')), 'mail').toBeGreaterThanOrEqual(4.5);
    });
  }

  test('its shade has no visible end on snow, in fog and under clouds', async ({ page }) => {
    const BELOW = { x: 12, y: 425, width: 400, height: 155 };
    await prepare(page);
    await mockStatus(page, status(weather(3)));
    await open(page);
    for (const [minute, name, body] of [
      [0, 'clouds', null],
      [1, 'fog', weather(45)],
      [2, 'snow', weather(3, { snow_cm: 12 })],
    ] as const) {
      if (body) await update(page, status(body), minute);
      const rgb = await pixels(page, BELOW);
      const rows = Array.from({ length: BELOW.height }, (_, y) => {
        let sum = 0;
        for (let x = 0; x < BELOW.width; x++) sum += rgb[3 * (y * BELOW.width + x) + 1];
        return sum / BELOW.width;
      });
      const steepest = Math.max(...rows.slice(24).map((v, y) => v - rows[y]));
      expect.soft(steepest, name).toBeLessThan(20);
    }
  });

  test('is readable in the light of a flash at night', async ({ page }) => {
    await page.clock.setFixedTime(NIGHT);
    // The flash then comes early, and on the side of the text.
    await page.addInitScript(() => (Math.random = () => 0));
    await page.setViewportSize({ width: 960, height: 640 });
    await mockStatus(page, status(weather(99)));
    await openPaced(page);
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => values(page)).toMatchObject({ sky: { storm: true } });
    const flash = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
      const gl = canvas.getContext('webgl2')!;
      const pixel = new Uint8Array(4);
      const next = (gap: number) => {
        window.frame(gap);
        gl.readPixels(8, canvas.height - 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return pixel[2];
      };
      for (let i = 0; i < 35; i++) window.frame(50);
      const before = next(16);
      let most = before;
      for (let i = 0; i < 40; i++) {
        const now = next(16);
        if (now < most && most > before + 3) break;
        most = Math.max(most, now);
      }
      return most - before;
    });
    expect(flash).toBeGreaterThan(3);
    await readable(page, 'flash');
  });
});
