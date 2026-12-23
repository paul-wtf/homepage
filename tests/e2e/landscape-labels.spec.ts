import { test, expect, type Page } from '@playwright/test';
import { projects } from '../../src/data/projects';
import { ui } from '../../src/data/ui';
import type { Spot } from '../../src/scripts/scene/kit';
import { expectPlace, house, mockStatus, prepare, project } from './term';

const DESKTOP = { width: 1440, height: 900 };
const NAMES = projects.map(({ name }) => name);

const labels = (page: Page) => page.locator('[data-labels-layer] button');
const label = (page: Page, name: string) => page.locator(`[data-label="project:${name}"]`);
const plain = (page: Page) => page.locator('.houses');

test.use({ viewport: DESKTOP });
test.beforeEach(async ({ page }) => {
  await mockStatus(page);
  await prepare(page);
});

async function openVillage(page: Page, path = '/?debug') {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
  await page.keyboard.press('2');
  await expectPlace(page, 2);
}

/** Where a house or the monitor is in the window, once the camera rests. */
async function spot(page: Page, id: Spot) {
  const read = () =>
    page.evaluate((name) => {
      const { left, top } = document.querySelector('[data-scene-canvas]')!.getBoundingClientRect();
      const { x, y } = window.__scene!.spot(name)!;
      return { x: x + left, y: y + top };
    }, id);
  let last = await read();
  await expect
    .poll(async () => {
      const before = last;
      last = await read();
      return Math.hypot(last.x - before.x, last.y - before.y);
    }, { intervals: [150] })
    .toBeLessThan(0.5);
  return last;
}

async function expectShown(page: Page, name: string) {
  await expect(project(page, name).locator('h3')).toBeVisible();
  await expect(page.locator('[data-labels-layer] [aria-pressed="true"]')).toHaveText([name]);
}

const loseContext = (page: Page) =>
  page
    .locator('[data-scene-canvas]')
    .evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());

test('a label picks its project', async ({ page }) => {
  await openVillage(page);
  await expect(plain(page)).toBeHidden();
  await expectShown(page, NAMES[0]);
  for (const name of ['studyrun', 'System-Setup', NAMES[0]]) {
    await label(page, name).click();
    await expectShown(page, name);
    await expect(label(page, name)).toBeFocused();
  }
});

test('a house picks its project', async ({ page }) => {
  await openVillage(page);
  // The camera turns with each of them, and the next one has to stay beside the window.
  for (const name of ['tidalwave', 'streamcontroller-tidal', 'linkhop', 'studyrun']) {
    const { x, y } = await spot(page, `project:${name}`);
    await page.mouse.click(x, y);
    await expectShown(page, name);
  }
});

test('the camera leans towards the project, also when it was shown already', async ({ page }) => {
  await openVillage(page);
  const [first, second] = NAMES;
  const far = await spot(page, `project:${second}`);
  await label(page, first).click();
  await expect.poll(async () => (await spot(page, `project:${second}`)).x - far.x).toBeGreaterThan(20);
  const near = await spot(page, `project:${second}`);
  await page.locator('[data-next-house]').click();
  await expectShown(page, second);
  await expect.poll(async () => near.x - (await spot(page, `project:${second}`)).x).toBeGreaterThan(20);
});

test('text and gestures pick nothing', async ({ page }) => {
  await openVillage(page);
  const { x, y } = await spot(page, 'project:studyrun');
  const text = (await project(page, NAMES[0]).locator('p').boundingBox())!;

  await page.mouse.click(text.x + 40, text.y + 10);
  await page.mouse.dblclick(text.x + 40, text.y + 10);
  await expectShown(page, NAMES[0]);

  await page.mouse.move(text.x + 40, text.y + 10);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.up();
  await expectShown(page, NAMES[0]);

  await page.mouse.move(x, y + 60);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.up();
  await expectShown(page, NAMES[0]);

  // Text is still selected here, the click takes that away and picks too.
  expect(await page.evaluate(() => getSelection()!.isCollapsed)).toBe(false);
  await page.mouse.click(x, y);
  await expectShown(page, 'studyrun');
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a tap on a house or a label picks its project', async ({ page }) => {
    await openVillage(page);
    const { x, y } = await spot(page, 'project:studyrun');
    await page.touchscreen.tap(x, y);
    await expectShown(page, 'studyrun');
    await label(page, 'tidalwave').tap();
    await expectShown(page, 'tidalwave');
    await expectPlace(page, 2);
  });
});

test('the pointer shows what can be clicked', async ({ page }) => {
  await openVillage(page);
  const cursor = () => page.evaluate(() => getComputedStyle(document.querySelector('#projects')!).cursor);
  const { x, y } = await spot(page, 'project:studyrun');
  await page.mouse.move(x, y);
  await expect.poll(cursor).toBe('pointer');
  await page.mouse.move(1300, 120);
  await expect.poll(cursor).not.toBe('pointer');
});

test('labels are buttons that Tab reaches after the window', async ({ page }) => {
  await openVillage(page);
  const group = page.getByRole('group', { name: ui.de.projects.choose });
  await expect(group).toHaveCount(1);
  await expect(group.getByRole('button')).toHaveCount(NAMES.length);
  await expect(group.getByRole('button', { pressed: true })).toHaveText([NAMES[0]]);

  await page.locator('[data-next-house]').focus();
  const reached: string[] = [];
  for (let i = 0; i < 12 + NAMES.length; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.label);
    if (id) reached.push(id.replace('project:', ''));
    else if (reached.length) break;
  }
  expect([...reached].sort()).toEqual([...NAMES].sort());

  await page.keyboard.press('2');
  await expectPlace(page, 2);
  await label(page, 'linkhop').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  const name = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.label!.replace('project:', ''));
  await expectShown(page, name);
  await expectPlace(page, 2);
});

test('labels are there at the village only', async ({ page }) => {
  await openVillage(page);
  await expect(labels(page).filter({ visible: true })).toHaveCount(NAMES.length);
  for (const key of ['1', '3', '4', '5', '6', 'Home']) {
    await page.keyboard.press(key);
    await expect(labels(page).filter({ visible: true })).toHaveCount(0);
  }
});

test('the wheel over a label leads on', async ({ page }) => {
  await openVillage(page);
  const box = (await label(page, 'linkhop').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 120);
  await expectPlace(page, 3);
});

for (const [width, height] of [[1920, 1080], [1440, 900], [1000, 700], [390, 844], [360, 640], [320, 568]]) {
  test(`all labels fit beside the window at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openVillage(page);
    for (const chosen of [null, ...NAMES]) {
      if (chosen) await label(page, chosen).click();
      if (chosen) await expectShown(page, chosen);
      await spot(page, 'project:linkhop');
      await expect(labels(page).filter({ visible: true })).toHaveCount(NAMES.length);
      const [canvas, win, ...boxes] = await page.evaluate(() =>
        ['[data-scene-canvas]', '#projects [data-win]', '[data-labels-layer] button'].flatMap((selector) =>
          [...document.querySelectorAll(selector)].map((e) => {
            const { left, right, top, bottom } = e.getBoundingClientRect();
            return { left, right, top, bottom, name: e.textContent };
          })
        )
      );
      for (const [i, a] of boxes.entries()) {
        const at = `${a.name}, ${chosen} chosen`;
        expect(a.left, at).toBeGreaterThanOrEqual(canvas.left);
        expect(a.right, at).toBeLessThanOrEqual(canvas.right);
        expect(a.top, at).toBeGreaterThanOrEqual(canvas.top);
        expect(a.bottom, at).toBeLessThanOrEqual(canvas.bottom);
        expect(a.bottom - a.top, at).toBeGreaterThanOrEqual(24);
        for (const b of [win, ...boxes.slice(i + 1)]) {
          const apart = Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
          expect(apart, `${at}, ${b === win ? 'window' : b.name}`).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });
}

test('where the window fills the picture the plain buttons stay', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openVillage(page);
  await expect(plain(page)).toBeVisible();
  await expect(labels(page).filter({ visible: true })).toHaveCount(0);
  await house(page, 'studyrun').click();
  await expect(project(page, 'studyrun').locator('h3')).toBeVisible();
});

test('a focused label hands over to the plain button when the scene goes', async ({ page }) => {
  await openVillage(page);
  await label(page, 'studyrun').focus();
  await loseContext(page);
  await expect(labels(page)).toHaveCount(0);
  await expect(plain(page)).toBeVisible();
  await expect(house(page, 'studyrun')).toBeFocused();
  await house(page, 'studyrun').press('Enter');
  await expect(project(page, 'studyrun').locator('h3')).toBeVisible();
});

test('a focused label hands over when a new size leaves no room for it', async ({ page }) => {
  await openVillage(page);
  await label(page, 'studyrun').focus();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(house(page, 'studyrun')).toBeFocused();
});

test('labels have a background of their own that keeps them readable', async ({ page }) => {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map(linear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  await openVillage(page);
  for (const flavor of ['latte', 'frappe', 'macchiato', 'mocha']) {
    await page.evaluate((f) => (document.documentElement.dataset.theme = f), flavor);
    for (const name of NAMES.slice(0, 2)) {
      await label(page, name).hover();
      for (const over of [true, false]) {
        if (!over) await page.mouse.move(0, 0);
        const colors = () =>
          label(page, name).evaluate((e) => {
            const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
            const { color, backgroundColor } = getComputedStyle(e);
            return [color, backgroundColor].map((c) => {
              g.clearRect(0, 0, 1, 1);
              g.fillStyle = c;
              g.fillRect(0, 0, 1, 1);
              return [...g.getImageData(0, 0, 1, 1).data].map((v) => v / 255);
            });
          });
        await expect
          .poll(async () => {
            const [[...ink], [...back]] = await colors();
            expect(back[3]).toBe(1);
            const [a, b] = [ink, back].map((c) => luminance(c.slice(0, 3)));
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          }, { message: `${name}, ${flavor}, ${over ? 'under the pointer' : 'at rest'}` })
          .toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});
