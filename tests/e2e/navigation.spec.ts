import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import ts from 'typescript';
import { PLACES } from '../../src/data/places';
import type { Navigator as Places } from '../../src/scripts/site/navigator';
import {
  expectPlace,
  mockStatus,
  openTerminal,
  pane,
  prepare,
  project,
  restingPlace,
  showLauncher,
  status,
  tab,
  textWindow,
  week,
} from './term';

test.use({ viewport: { width: 1440, height: 900 } });

const LAST = PLACES.length - 1;
const barLink = (page: Page, place: number) => page.locator(`#top-nav a[data-section="${PLACES[place]}"]`);
const win = (page: Page, place: number) => page.locator(`#${PLACES[place]} [data-win]`);
const hash = (page: Page) => page.evaluate(() => location.hash);
const scrollTop = (page: Page) => page.locator('#view').evaluate((e) => e.scrollTop);

const rest = (page: Page, place: number) =>
  win(page, place).evaluate((e) => Math.round(e.scrollHeight - e.clientHeight - e.scrollTop));

/** The window at this place has come to rest. */
const expectStill = (page: Page, place: number) =>
  win(page, place).evaluate(
    (box) =>
      new Promise<void>((resolve) => {
        let last = NaN;
        let still = 0;
        const look = () => {
          still = box.scrollTop === last ? still + 1 : 0;
          last = box.scrollTop;
          if (still < 5) requestAnimationFrame(look);
          else resolve();
        };
        look();
      })
  );

async function startAt(page: Page, place: number, path = '/') {
  await page.goto(path);
  await page.keyboard.press('Home');
  if (place) await page.keyboard.press(String(place));
  await expectPlace(page, place);
}

/** One notch, once the last one is `after` ms old. The page counts, so a slow machine cannot shorten the pause. */
async function notch(page: Page, delta: number, after = 710) {
  await page.waitForFunction((ms) => {
    const w = window as unknown as { lastWheel?: number };
    if (w.lastWheel === undefined) {
      w.lastWheel = -Infinity;
      addEventListener('wheel', (e) => (w.lastWheel = e.timeStamp), { capture: true, passive: true });
    }
    return performance.now() - w.lastWheel > ms;
  }, after);
  await page.mouse.wheel(0, delta);
}

test.describe('a menu of the bar', () => {
  const MENUS = {
    'the theme menu': { opener: '#theme-toggle', box: '#theme-menu' },
    'the weather': { opener: '[data-live="weather"]', box: '[data-live-popout]' },
  };
  const MOVES: Record<string, { move(page: Page): Promise<void>; to: number }> = {
    'an arrow key': { move: (page) => page.keyboard.press('ArrowDown'), to: 3 },
    'a number': { move: (page) => page.keyboard.press('5'), to: 5 },
    End: { move: (page) => page.keyboard.press('End'), to: LAST },
    'the wheel': { move: (page) => notch(page, 100), to: 3 },
  };

  for (const [name, { opener, box }] of Object.entries(MENUS)) {
    for (const [how, { move, to }] of Object.entries(MOVES)) {
      test(`${name} closes when ${how} leads to another place`, async ({ page }) => {
        await mockStatus(page);
        await startAt(page, 2);
        await page.mouse.move(1200, 500);
        // Not with the mouse, which has to stay over the page.
        await page.locator(opener).press('Enter');
        await expect(page.locator(box)).toBeVisible();
        await move(page);
        await expectPlace(page, to);
        await expect(page.locator(box)).toBeHidden();
        await expect(page.locator(opener)).toHaveAttribute('aria-expanded', 'false');
      });
    }

    test(`${name} stays when it opens on the way to a place`, async ({ page }) => {
      await mockStatus(page);
      await startAt(page, 2);
      await expect(page.locator(opener)).toBeVisible();
      await page.evaluate((selector) => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true, cancelable: true }));
        document.querySelector<HTMLElement>(selector)!.click();
      }, opener);
      await expectPlace(page, 5);
      await expect(page.locator(box)).toBeVisible();
    });

    test(`${name} stays when nothing moves, and gives the focus back when it closes`, async ({ page }) => {
      await mockStatus(page);
      await startAt(page, 0);
      await page.locator(opener).press('Enter');
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(200);
      await expect(page.locator(box)).toBeVisible();
      await page.locator(box).evaluate((e) => {
        const item = e.querySelector<HTMLElement>('button') ?? e;
        item.tabIndex = -1;
        item.focus();
      });
      await page.keyboard.press('ArrowDown');
      await expectPlace(page, 1);
      await expect(page.locator(box)).toBeHidden();
      await expect(page.locator(opener)).toBeFocused();
    });
  }

  test('closes when a low window scrolls freely to another place', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 420 });
    await page.goto('/');
    await page.locator('#theme-toggle').press('Enter');
    await expect(page.locator('#theme-menu')).toBeVisible();
    await page.mouse.move(1200, 300);
    await page.mouse.wheel(0, 500);
    await expect(page.locator('#top-nav [aria-current]')).toHaveCount(1);
    await expect(page.locator('#theme-menu')).toBeHidden();
  });
});

test.describe('one gesture, one place', () => {
  test('the wheel leads through all places and back', async ({ page }) => {
    await page.goto('/');
    await page.mouse.move(1200, 400);
    for (let place = 1; place <= LAST; place++) {
      await notch(page, 100);
      await expectPlace(page, place);
    }
    await notch(page, 100);
    await expectPlace(page, LAST);
    for (let place = LAST - 1; place >= 0; place--) {
      await notch(page, -100);
      await expectPlace(page, place);
    }
  });

  test('five quick notches lead one place on, over a window too', async ({ page }) => {
    await startAt(page, 2);
    await page.mouse.move(300, 300);
    await page.evaluate(() => {
      const target = document.elementFromPoint(300, 300)!;
      for (let i = 0; i < 5; i++) {
        target.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
      }
    });
    await expectPlace(page, 3);
  });

  test('a touchpad swipe stays one place when the page is busy while it fades', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      const w = window as unknown as { got: number };
      w.got = 0;
      addEventListener('wheel', () => w.got++, { capture: true, passive: true });
      const block = () => {
        const end = performance.now() + 90;
        while (performance.now() < end);
      };
      addEventListener('wheel', () => [760, 950].forEach((ms) => setTimeout(block, ms)), { once: true });
    });
    const client = await page.context().newCDPSession(page);
    // As from a touchpad, each event has its own time and the way since the last one, however late it is sent.
    const FADE_MS = 1250;
    const way = (ms: number) => 3900 * (1 - (1 - Math.min(1, ms / FADE_MS)) ** 3);
    const sent: Promise<unknown>[] = [];
    const began = performance.now();
    for (let ms = 0; ms < FADE_MS; ) {
      await new Promise((done) => setTimeout(done, 16));
      const now = performance.now() - began;
      const deltaY = way(now) - way(ms);
      const timestamp = (performance.timeOrigin + began + now) / 1000;
      sent.push(client.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 1200, y: 400, deltaX: 0, deltaY, timestamp }));
      ms = now;
    }
    await Promise.all(sent);
    const got = await page.evaluate(() => (window as unknown as { got: number }).got);
    expect(got, 'the browser merged some events').toBeLessThan(sent.length);
    await expectPlace(page, 1);
  });

  test('the wheel works above the bar and the frame, zooming and sideways turns stay with the browser', async ({ page }) => {
    await page.goto('/');
    await page.mouse.move(700, 20);
    await notch(page, 100);
    await expectPlace(page, 1);
    await page.mouse.move(1437, 500);
    await notch(page, 100);
    await expectPlace(page, 2);
    const left = await page.evaluate(() =>
      [{ deltaY: 100, ctrlKey: true }, { deltaX: 100 }, { deltaX: 100, deltaY: 30 }].map((init) =>
        document.querySelector('#view')!.dispatchEvent(new WheelEvent('wheel', { ...init, bubbles: true, cancelable: true }))
      )
    );
    expect(left).toEqual([true, true, true]);
    await expectPlace(page, 2);
  });

  for (const [next, previous] of [['ArrowDown', 'ArrowUp'], ['PageDown', 'PageUp']]) {
    test(`${next} and ${previous} go one place on and back`, async ({ page }) => {
      await page.goto('/');
      await page.keyboard.press(previous);
      await expectPlace(page, 0);
      for (let place = 1; place <= LAST; place++) {
        await page.keyboard.press(next);
        await expectPlace(page, place);
      }
      await page.keyboard.press(next);
      await expectPlace(page, LAST);
      await page.keyboard.press(previous);
      await expectPlace(page, LAST - 1);
    });
  }

  test('Home, End and the numbers go straight there', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('End');
    await expectPlace(page, LAST);
    await page.keyboard.press('Home');
    await expectPlace(page, 0);
    for (const place of [3, 1, 6, 2, 5, 4]) {
      await page.keyboard.press(String(place));
      await expectPlace(page, place);
    }
  });

  test('the bar and the brand go straight there', async ({ page }) => {
    await page.goto('/');
    for (const place of [4, 2, 6, 1, 5, 3]) {
      await barLink(page, place).click();
      await expectPlace(page, place);
      expect(await hash(page)).toBe(`#${PLACES[place]}`);
    }
    await page.locator('#top-nav .brand').click();
    await expectPlace(page, 0);
  });

  test('quick presses and clicks count from the target', async ({ page }) => {
    await page.goto('/');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    await expectPlace(page, 3);
    await page.evaluate(() => {
      for (const key of ['ArrowDown', 'ArrowUp']) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      }
    });
    await expectPlace(page, 3);
    await barLink(page, 6).click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expectPlace(page, 4);
    await page.keyboard.press('End');
    await page.keyboard.press('1');
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 2);
  });

  test('a held key goes one place on', async ({ page }) => {
    await page.goto('/');
    for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowDown');
    await page.keyboard.up('ArrowDown');
    await expectPlace(page, 1);
  });

  for (const key of ['End', '6']) {
    test(`holding ${key} takes no longer than pressing it`, async ({ page }) => {
      // Tried again when it takes too long, because a busy machine can stall once.
      await expect(async () => {
        await page.goto('about:blank');
        await page.goto('/');
        await expectPlace(page, 0);
        const took = await page.evaluate(
          (name) =>
            new Promise<number>((resolve) => {
              const view = document.querySelector('#view')!;
              const press = (repeat: boolean) => document.dispatchEvent(new KeyboardEvent('keydown', { key: name, repeat, cancelable: true }));
              const began = performance.now();
              press(false);
              const held = setInterval(() => {
                press(true);
                if (view.scrollTop < view.scrollHeight - view.clientHeight - 1) return;
                clearInterval(held);
                resolve(performance.now() - began);
              }, 33);
            }),
          key
        );
        expect(took).toBeLessThan(1200);
      }).toPass({ intervals: [0, 0], timeout: 25_000 });
      await expectPlace(page, LAST);
    });
  }

  test('keys rest while typing, with a modifier and under a text window', async ({ page }) => {
    await startAt(page, 2);
    for (const key of ['Control+End', 'Alt+ArrowDown', 'Meta+ArrowDown', 'Shift+ArrowDown', 'Control+1']) {
      await page.keyboard.press(key);
    }
    await page.keyboard.press('?');
    await expect(textWindow(page)).toBeVisible();
    for (const key of ['ArrowDown', 'PageDown', 'End', '5']) await page.keyboard.press(key);
    await page.keyboard.press('Escape');
    await expect(textWindow(page)).toBeHidden();
    await showLauncher(page, '5');
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    await page.keyboard.press('t');
    await expect(page.locator('.term input')).toBeFocused();
    for (const key of ['ArrowDown', 'PageDown', 'Home', '4']) await page.keyboard.press(key);
    await expect(page.locator('.term input')).toHaveValue('4');
    await expectPlace(page, 2);
  });

  test('with the terminal open the wheel over the page and the bar still move', async ({ page }) => {
    await openTerminal(page);
    await page.mouse.move(300, 300);
    await notch(page, 100);
    await expectPlace(page, 1);
    await barLink(page, 5).click();
    await expectPlace(page, 5);
    await expect(page.locator('[data-terminal]')).toBeVisible();
    await page.mouse.move(1200, 750);
    await notch(page, 100);
    await notch(page, 100);
    await expectPlace(page, 5);
  });
});

test.describe('a window with more to show', () => {
  test.use({ viewport: { width: 1000, height: 600 } });

  for (const [width, height] of [[1000, 600], [390, 844], [360, 640]]) {
    test(`scrolls to its end under the wheel before the page moves on at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await startAt(page, 3);
      const box = (await win(page, 3).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      let before = await rest(page, 3);
      expect(before).toBeGreaterThan(40);
      while (before > 2) {
        await notch(page, 30, 300);
        await expect.poll(() => rest(page, 3)).toBeLessThan(before);
        await expectPlace(page, 3);
        before = await rest(page, 3);
      }
      await notch(page, 30, 300);
      await expectPlace(page, 4);

      await page.keyboard.press('3');
      await expectPlace(page, 3);
      await notch(page, -30, 300);
      await expect.poll(() => rest(page, 3)).toBeGreaterThan(0);
      await expectPlace(page, 3);
    });

    test(`scrolls with the keys while it holds the focus at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await startAt(page, 3);
      await tab(page, 'hardware').focus();
      await expect.poll(() => rest(page, 3)).toBeGreaterThan(40);
      for (let before = await rest(page, 3); before > 2; before = await rest(page, 3)) {
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => rest(page, 3)).toBe(Math.max(0, before - 40));
        await expectPlace(page, 3);
      }
      await page.keyboard.press('ArrowDown');
      await expectPlace(page, 4);
      await page.keyboard.press('ArrowUp');
      await expectPlace(page, 3);
      const top = () => win(page, 3).evaluate((e) => Math.round(e.scrollTop));
      const pageHeight = await win(page, 3).evaluate((e) => e.clientHeight * 0.875);
      for (let before = await top(); before > 0; before = await top()) {
        await page.keyboard.press('PageUp');
        await expect.poll(top).toBe(Math.max(0, Math.round(before - pageHeight)));
        await expectPlace(page, 3);
      }
      await page.keyboard.press('PageUp');
      await expectPlace(page, 2);
    });
  }

  test('counts every key pressed while it still scrolls', async ({ page }) => {
    await startAt(page, 3);
    await tab(page, 'hardware').focus();
    for (let left = await rest(page, 3); left > 2; left -= 40) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 4);
    expect(await rest(page, 3)).toBe(0);

    await page.keyboard.press('3');
    await expectPlace(page, 3);
    await page.keyboard.press('PageUp');
    await page.keyboard.press('PageUp');
    await expectPlace(page, 2);
    expect(await win(page, 3).evaluate((e) => e.scrollTop)).toBe(0);
  });

  test('takes a key in the moment the scroll before it arrives', async ({ page }) => {
    await startAt(page, 3);
    await tab(page, 'hardware').focus();
    // Chromium drops most keys that come a frame after the last step of its own smooth scroll.
    const frameAfterArrival = () =>
      win(page, 3).evaluate(
        (e) =>
          new Promise<void>((resolve) => {
            const look = () => void requestAnimationFrame(e.scrollTop === 40 ? () => resolve() : look);
            look();
          })
      );
    for (let i = 0; i < 3; i++) {
      for (const [key, end] of [['ArrowDown', 80], ['ArrowUp', 0]] as const) {
        await page.keyboard.press(key);
        await frameAfterArrival();
        await page.keyboard.press(key);
        await expect.poll(() => win(page, 3).evaluate((e) => e.scrollTop)).toBe(end);
      }
    }
    await expectPlace(page, 3);
  });

  test('Home and End scroll it before they lead to the first and last place', async ({ page }) => {
    await startAt(page, 3);
    await page.locator('#hardware h3').first().click();
    await page.keyboard.press('End');
    await expect.poll(() => rest(page, 3)).toBe(0);
    await expectPlace(page, 3);
    await page.keyboard.press('Home');
    await expect.poll(() => win(page, 3).evaluate((e) => e.scrollTop)).toBe(0);
    await expectPlace(page, 3);
    await page.keyboard.press('End');
    await page.keyboard.press('End');
    await expectPlace(page, LAST);
  });

  test('a scroll by something else ends the one of a key', async ({ page }) => {
    await startAt(page, 3);
    await tab(page, 'hardware').focus();
    const later = await win(page, 3).evaluateHandle((e) => ({
      top: new Promise<number>((resolve) => {
        const back = () => {
          e.scrollTo({ top: 0, behavior: 'instant' });
          const look = (frames: number) =>
            void requestAnimationFrame(() => (frames ? look(frames - 1) : resolve(e.scrollTop)));
          look(30);
        };
        e.addEventListener('scroll', back, { once: true });
      }),
    }));
    await page.keyboard.press('PageDown');
    expect(await later.evaluate(({ top }) => top)).toBe(0);
  });

  test('scrolls with the keys after a click on its text, a click beside it moves on', async ({ page }) => {
    await startAt(page, 3);
    await page.locator('#hardware h3').first().click();
    const before = await rest(page, 3);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => rest(page, 3)).toBeLessThan(before);
    await expectPlace(page, 3);
    await page.mouse.click(900, 300);
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 4);
  });

  test('a held key stops at the end of the window', async ({ page }) => {
    await startAt(page, 3);
    await tab(page, 'hardware').focus();
    await expect(async () => {
      await page.keyboard.down('ArrowDown');
      expect(await rest(page, 3)).toBeLessThanOrEqual(1);
    }).toPass();
    for (let i = 0; i < 5; i++) await page.keyboard.down('ArrowDown');
    await expectPlace(page, 3);
    await page.keyboard.up('ArrowDown');
  });

  test('without the focus the keys move on at once', async ({ page }) => {
    await startAt(page, 3);
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 4);
  });

  test('starts at its top with every pane', async ({ page }) => {
    await startAt(page, 3);
    await win(page, 3).evaluate((e) => e.scrollTo(0, e.scrollHeight));
    await expect.poll(() => win(page, 3).evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
    await page.evaluate(() => (location.hash = '#tools'));
    await expect(pane(page, 'tools')).toBeVisible();
    await expect.poll(() => win(page, 3).evaluate((e) => e.scrollTop)).toBe(0);
  });
});

test.describe('keys in a window of 400px with much more to show', () => {
  test.use({ viewport: { width: 1000, height: 600 } });

  /** Where the window stands once it has stopped moving. */
  const settled = (page: Page) =>
    win(page, 3).evaluate(
      (e) =>
        new Promise<number>((resolve) => {
          const look = (last: number, still: number) => {
            if (still > 15) return resolve(Math.round(last));
            requestAnimationFrame(() => look(e.scrollTop, e.scrollTop === last ? still + 1 : 0));
          };
          look(e.scrollTop, 0);
        })
    );

  async function startInTallWindow(page: Page) {
    await startAt(page, 3);
    await page.addStyleTag({
      content: '#setup .win { height: 400px; max-height: none } #setup .panes > * { min-height: 3000px }',
    });
    await page.locator('#hardware h3').first().click();
    await page.evaluate(() => {
      const w = window as unknown as { lastKey: number };
      addEventListener('keydown', (e) => (w.lastKey = e.timeStamp), { capture: true });
    });
  }

  /** The page counts, so a slow machine can only make the pause longer. */
  async function pressAfter(page: Page, ms: number, key: string) {
    await page.waitForFunction(
      (ms) => performance.now() - (window as unknown as { lastKey: number }).lastKey > ms,
      ms
    );
    await page.keyboard.press(key);
  }

  const PAIRS = [
    ['Space', 20, 'ArrowDown', 390],
    ['Space', 50, 'ArrowDown', 390],
    ['Space', 130, 'ArrowDown', 390],
    ['Space', 40, 'PageDown', 700],
    ['ArrowDown', 10, 'Space', 390],
  ] as const;
  for (const [first, ms, second, end] of PAIRS) {
    test(`${second} ${ms} ms after ${first} adds its way`, async ({ page }) => {
      await startInTallWindow(page);
      await page.keyboard.press(first);
      await pressAfter(page, ms, second);
      expect(await settled(page)).toBe(end);
    });
  }

  for (const [first, ms, second, end] of PAIRS.slice(0, 4)) {
    test(`${second} ${ms} ms into a smooth scroll of the browser adds its way`, async ({ page }) => {
      await startInTallWindow(page);
      // Without the site the browser scrolls for Space, as smoothly as for the wheel of a mouse.
      await page.evaluate(() =>
        addEventListener('keydown', (e) => e.key === ' ' && e.stopImmediatePropagation(), { capture: true })
      );
      await page.keyboard.press(first);
      await pressAfter(page, ms, second);
      expect(await settled(page)).toBe(end);
    });
  }

  test('a key in the middle of a turning wheel moves the window further', async ({ page }) => {
    await startInTallWindow(page);
    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, 5);
      if (i === 10) await page.keyboard.press('ArrowDown');
    }
    const top = await settled(page);
    expect(top).toBeGreaterThanOrEqual(110);
    expect(top).toBeLessThanOrEqual(140);
  });

  test('Space and Shift+Space turn its pages, then lead to the next and previous place', async ({ page }) => {
    await startInTallWindow(page);
    await page.keyboard.press('Space');
    expect(await settled(page)).toBe(350);
    await page.keyboard.press('Shift+Space');
    expect(await settled(page)).toBe(0);
    await page.keyboard.press('Shift+Space');
    await expectPlace(page, 2);
    await page.keyboard.press('3');
    await expectPlace(page, 3);
    await page.keyboard.press('End');
    await page.keyboard.press('Space');
    await expectPlace(page, 4);
  });

  test('Space presses a focused button and scrolls from a focused link', async ({ page }) => {
    await startInTallWindow(page);
    await tab(page, 'tools').focus();
    await page.keyboard.press('Space');
    await expect(tab(page, 'tools')).toHaveAttribute('aria-selected', 'true');
    expect(await settled(page)).toBe(0);
    await pane(page, 'tools').locator('a').last().evaluate((e) => e.focus({ preventScroll: true }));
    await page.keyboard.press('Space');
    expect(await settled(page)).toBe(350);
    await expectPlace(page, 3);
  });

  test('with reduced motion a key moves it at once', async ({ page }) => {
    await prepare(page);
    await startInTallWindow(page);
    await page.keyboard.press('ArrowDown');
    expect(await win(page, 3).evaluate((e) => e.scrollTop)).toBe(40);
  });

  test('a key right after a jump counts from there', async ({ page }) => {
    await startInTallWindow(page);
    await win(page, 3).evaluate((e) => {
      const jump = () => {
        e.scrollTo({ top: 0, behavior: 'instant' });
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      };
      e.addEventListener('scroll', jump, { once: true });
    });
    await page.keyboard.press('End');
    await expect.poll(() => settled(page)).toBe(40);
    await expectPlace(page, 3);
  });

  for (const [name, what] of [['tools', 'another pane'], ['hardware', 'the same pane, picked again,']] as const) {
    test(`${what} does not go on with the scroll of a key before`, async ({ page }) => {
      await startInTallWindow(page);
      await page.evaluate((id) => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }));
        document.querySelector<HTMLElement>(`#tab-${id}`)!.click();
      }, name);
      await expect(pane(page, name)).toBeVisible();
      expect(await settled(page)).toBe(0);
    });
  }

  /** Keys and jumps of the window in a single task, before a frame can move it. Jumps count from the end if negative. */
  const inOneTask = (page: Page, steps: (string | number)[]) =>
    win(page, 3).evaluate((box, all) => {
      const end = box.scrollHeight - box.clientHeight;
      for (const step of all) {
        if (typeof step === 'string') document.dispatchEvent(new KeyboardEvent('keydown', { key: step }));
        else box.scrollTo({ top: Object.is(step, -0) || step < 0 ? end + step : step, behavior: 'instant' });
      }
    }, steps);

  test('Home and End reach the end from wherever something else scrolls it to', async ({ page }) => {
    await startInTallWindow(page);
    await inOneTask(page, [1000, 'End', 500]);
    await settled(page);
    expect(await rest(page, 3)).toBe(0);
    await inOneTask(page, [500, 'Home', 1000]);
    expect(await settled(page)).toBe(0);
    await expectPlace(page, 3);
  });

  test('the part of a key beyond the end does not count against the next one', async ({ page }) => {
    await startInTallWindow(page);
    await inOneTask(page, [-20, 'PageDown', -0, 'ArrowUp', 1000]);
    expect(await settled(page)).toBe(960);
  });
});

const ANCHORS: [string, number, string?][] = [
  ['#top', 0],
  ['#about', 1],
  ['#projects', 2],
  ['#projects/tidalwave', 2, 'tidalwave'],
  ['#projects/nope', 2],
  ['#setup', 3],
  ['#tools', 3, 'tools'],
  ['#hardware', 3, 'hardware'],
  ['#sidefacts', 4],
  ['#car', 4, 'car'],
  ['#pax', 4, 'pax'],
  ['#cats', 4, 'cats'],
  ['#music', 4, 'music'],
  ['#homelab', 5],
  ['#contact', 6],
];

test.describe('anchors', () => {
  test.beforeEach(async ({ page }) => mockStatus(page, status({ week: week() })));

  const expectShown = async (page: Page, place: number, name?: string) => {
    await expectPlace(page, place);
    if (name) await expect(place === 2 ? project(page, name) : pane(page, name)).not.toHaveAttribute('hidden');
  };

  for (const [anchor, place, name] of ANCHORS) {
    test(`${anchor} leads to its place on load`, async ({ page }) => {
      await page.goto(`/${anchor}`);
      await expectShown(page, place, name);
      expect(await hash(page)).toBe(anchor);
    });
  }

  test('all of them work when the address changes', async ({ page }) => {
    await page.goto('/');
    for (const [anchor, place, name] of [...ANCHORS].reverse()) {
      await page.evaluate((h) => (location.hash = h), anchor);
      await expectShown(page, place, name);
      expect(await hash(page)).toBe(anchor);
    }
  });

  test('an unknown anchor moves nothing', async ({ page }) => {
    await startAt(page, 3);
    for (const anchor of ['#nope', '#%E0%A4%A']) {
      await page.evaluate((h) => (location.hash = h), anchor);
      await expectPlace(page, 3);
    }
    await page.goto('/en#%E0%A4%A');
    await expectPlace(page, 0);
  });

  for (const [anchor, place, label] of [['#til', 1, 'Heute gelernt'], ['#changelog', 3, 'Changelog']] as const) {
    test(`${anchor} opens its text above the place that links to it`, async ({ page }) => {
      await page.goto(`/${anchor}`);
      await expect(textWindow(page)).toHaveAttribute('aria-label', label);
      await expectPlace(page, place);
      await page.keyboard.press('Escape');
      await expect(textWindow(page)).toBeHidden();
      await page.goto('/#contact');
      await page.evaluate((h) => (location.hash = h), anchor);
      await expect(textWindow(page)).toHaveAttribute('aria-label', label);
      await expectPlace(page, place);
    });
  }

  test('moving by hand leaves the address alone', async ({ page }) => {
    await page.goto('/#about');
    await expectPlace(page, 1);
    const entries = await page.evaluate(() => history.length);
    await page.mouse.move(1200, 400);
    await notch(page, 100);
    await expectPlace(page, 2);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('5');
    await expectPlace(page, 5);
    expect(await hash(page)).toBe('#about');
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test('going back leads to the anchor before', async ({ page }) => {
    await startAt(page, 2);
    await barLink(page, 1).click();
    await expectPlace(page, 1);
    await barLink(page, 5).click();
    await expectPlace(page, 5);
    await barLink(page, 5).click();
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 6);
    await page.goBack();
    expect(await hash(page)).toBe('#about');
    await expectPlace(page, 1);
    await page.goBack();
    expect(await hash(page)).toBe('');
    await expectPlace(page, 2);
    await page.goForward();
    await expectPlace(page, 1);
    await page.goForward();
    await expectPlace(page, 5);
  });

  test('a visitor who moves on while the page still loads is not pulled back', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/profilepicture/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/#about', { waitUntil: 'commit' });
    await expectPlace(page, 1);
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 2);
    release();
    await page.waitForLoadState('load');
    await expectPlace(page, 2);
  });
});

test.describe('focus and page search', () => {
  test('Tab into another place scrolls there, both ways', async ({ page }) => {
    await startAt(page, 1);
    await page.locator('#about a').last().focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#projects [data-next-house]')).toBeFocused();
    await expectPlace(page, 2);
    await page.keyboard.press('Shift+Tab');
    await expectPlace(page, 1);
    await startAt(page, 5);
    await page.locator('#contact .mail').evaluate((e) => e.focus({ preventScroll: true }));
    await expectPlace(page, 5);
    await page.keyboard.press('Shift+Tab');
    await expectPlace(page, 4);
  });

  test('after a bar link Tab goes on in its place', async ({ page }) => {
    await page.goto('/');
    await barLink(page, 3).focus();
    await page.keyboard.press('Enter');
    await expectPlace(page, 3);
    await page.keyboard.press('Tab');
    await expect(tab(page, 'hardware')).toBeFocused();
    await expectPlace(page, 3);
  });

  test('focus that returns from an overlay leaves the page where it is', async ({ page }) => {
    await startAt(page, 1);
    await page.locator('#about a').last().focus();
    await page.keyboard.press('t');
    await barLink(page, 4).click();
    await page.locator('.term input').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#about a').last()).toBeFocused();
    await expectPlace(page, 4);
  });

  test('a match of the page search in another place scrolls there', async ({ page }) => {
    await page.goto('/');
    await pane(page, 'cats').dispatchEvent('beforematch');
    await expectPlace(page, 4);
    await expect(pane(page, 'cats')).not.toHaveAttribute('hidden');
  });

  // Playwright cannot open the search of the browser. A text fragment finds and scrolls the same way.
  for (const [text, place] of [['Anlagensteuerung', 1], ['TubeHosting', 5], ['spotifynutzer', 6]] as const) {
    test(`the browser scrolls to the place that says ${text}`, async ({ page }) => {
      await page.goto(`/#:~:text=${text}`);
      await expectPlace(page, place);
    });
  }
});

test.describe('without snapping', () => {
  test.use({ viewport: { width: 1000, height: 500 } });

  test('the page scrolls freely and no window scrolls inside', async ({ page }) => {
    await page.goto('/');
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 130);
    await expect.poll(() => scrollTop(page)).toBe(130);
    expect(await restingPlace(page)).toBe(-1);
    await page.mouse.wheel(0, 90);
    await expect.poll(() => scrollTop(page)).toBe(220);
    expect(await restingPlace(page)).toBe(-1);
    const inner = await page.$$eval('[data-win]', (els) => els.map((e) => e.scrollHeight - e.clientHeight));
    expect(Math.max(...inner)).toBeLessThanOrEqual(0);
  });

  test('the arrow and page keys scroll, the others lead to a place', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => scrollTop(page)).toBe(40);
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => scrollTop(page)).toBe(0);
    await page.keyboard.press('PageDown');
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(350);
    expect(await scrollTop(page)).toBeLessThan(446);
    for (const place of [3, 5]) {
      await page.keyboard.press(String(place));
      await expectPlace(page, place);
    }
    await page.keyboard.press('End');
    await expectPlace(page, LAST);
    await page.keyboard.press('Home');
    await expectPlace(page, 0);
    await page.goto('/#tools');
    await expectPlace(page, 3);
  });

  test('the wheel ends a way that is under way', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const view = document.querySelector('#view')!;
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
          const look = () => {
            if (view.scrollTop < 100) return void requestAnimationFrame(look);
            view.dispatchEvent(new WheelEvent('wheel', { deltaY: -10, bubbles: true, cancelable: true }));
            resolve();
          };
          look();
        })
    );
    expect(await restingPlace(page)).not.toBe(LAST);
    const { top, end } = await page.locator('#view').evaluate((e) => ({ top: e.scrollTop, end: e.scrollHeight - e.clientHeight }));
    expect(top).toBeLessThan(end - 100);
  });

  test('the fading rest of a touchpad swipe does not end the way of a key', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const view = document.querySelector('#view')!;
          let delta = 60;
          const fade = setInterval(() => {
            view.dispatchEvent(new WheelEvent('wheel', { deltaY: delta, bubbles: true, cancelable: true }));
            if (delta === 48) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
            delta--;
            if (delta) return;
            clearInterval(fade);
            resolve();
          }, 16);
        })
    );
    await expectPlace(page, LAST);
  });

  test('a browser zoom that leaves too little height counts too', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startAt(page, 3);
    const align = () => page.locator('#setup').evaluate((e) => getComputedStyle(e).scrollSnapAlign);
    expect(await align()).toBe('start');
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 450, deviceScaleFactor: 2, mobile: false });
    await expect.poll(align).toBe('none');
    await expectPlace(page, 3);
  });
});

test.describe('pinch zoom', () => {
  const panned = (page: Page) => page.evaluate(() => visualViewport!.offsetTop);

  /** Headless Chromium finds what is under the pointer only in the upper left quarter of a page at scale 2. */
  async function zoomer(page: Page) {
    const client = await page.context().newCDPSession(page);
    await page.mouse.move(300, 200);
    return async (scale: number) => {
      await client.send('Emulation.setPageScaleFactor', { pageScaleFactor: scale });
      await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBe(scale);
    };
  }

  test('the wheel pans the enlarged page and leaves the place alone, afterwards it moves on again', async ({ page }) => {
    const zoom = await zoomer(page);
    for (const place of [LAST, 2]) {
      await startAt(page, place);
      const top = await scrollTop(page);
      await zoom(2);
      await notch(page, 100);
      await expect.poll(() => panned(page)).toBeGreaterThan(40);
      const once = await panned(page);
      await notch(page, 200);
      await expect.poll(() => panned(page)).toBeGreaterThan(once);
      await notch(page, -600);
      await expect.poll(() => panned(page)).toBe(0);
      await expectPlace(page, place);
      expect(await scrollTop(page)).toBe(top);
      await zoom(1);
      await notch(page, -100);
      await expectPlace(page, place - 1);
    }
  });

  test('a window with more to show still scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 600 });
    const zoom = await zoomer(page);
    await startAt(page, 3);
    const before = await rest(page, 3);
    await zoom(2);
    await notch(page, 60);
    await expect.poll(() => rest(page, 3)).toBeLessThan(before);
    await expectPlace(page, 3);
  });

  test('without snapping the page still scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 500 });
    const zoom = await zoomer(page);
    await page.goto('/');
    await zoom(2);
    await notch(page, 100);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(20);
  });
});

test.describe('the place stays', () => {
  for (const path of ['/', '/#about']) {
    test(`${path}: on reload and when coming back from another page`, async ({ page }) => {
      await startAt(page, 4, path);
      await page.reload();
      await expectPlace(page, 4);
      await page.goto('/en');
      await expectPlace(page, 0);
      await page.goBack();
      await expectPlace(page, 4);
    });
  }

  test('when the window changes its size', async ({ page }) => {
    await startAt(page, 4);
    for (const [width, height] of [[900, 700], [390, 844], [844, 390], [390, 844], [1000, 500], [700, 480], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([width, height]);
      await expectPlace(page, 4);
    }
  });

  test('when the page is printed, which shows all places below each other', async ({ page }) => {
    await startAt(page, 4);
    await page.emulateMedia({ media: 'print' });
    const boxes = await page.$$eval('[data-place]', (els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom])
    );
    for (const [i, [top, bottom]] of boxes.entries()) {
      expect(bottom - top, PLACES[i]).toBeGreaterThan(60);
      if (i) expect(top, PLACES[i]).toBeGreaterThanOrEqual(boxes[i - 1][1]);
    }
    const { height, inner } = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      inner: [document.querySelector('#view')!, ...document.querySelectorAll('[data-win]')].map((e) => e.scrollHeight - e.clientHeight),
    }));
    expect(height).toBeGreaterThanOrEqual(boxes[LAST][1] - boxes[0][0]);
    expect(Math.max(...inner)).toBeLessThanOrEqual(1);
    await expect(page.locator('#top-nav')).toBeHidden();
    await page.emulateMedia({ media: null });
    await expectPlace(page, 4);
    await page.pdf();
    await expectPlace(page, 4);
  });
});

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /**
   * A finger moves through all `ys` in `ms` milliseconds. The browser takes the speed from the times of the events, and
   * a slow machine sends them late, so they carry the times they should have come at.
   */
  async function drag(page: Page, x: number, ys: number[], ms: number) {
    const client = await page.context().newCDPSession(page);
    const began = Date.now();
    const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number, y?: number) => {
      await new Promise((done) => setTimeout(done, began + at - Date.now()));
      await client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x, y }],
        timestamp: (began + at) / 1000,
      });
    };
    for (const [i, y] of ys.entries()) await send(i ? 'touchMove' : 'touchStart', (ms * i) / (ys.length - 1), y);
    await send('touchEnd', ms + 4);
    await client.detach();
  }

  const line = (from: number, distance: number, steps = 10) =>
    Array.from({ length: steps + 1 }, (_, i) => from - (distance * i) / steps);

  const swipe = (page: Page, from: number, distance: number, { ms = 160, x = 200 } = {}) =>
    drag(page, x, line(from, distance), ms);

  const besideWindow = 16;

  for (const [width, height] of [[390, 844], [360, 640]]) {
    test.describe(`one swipe is one place at ${width}x${height}`, () => {
      test.use({ viewport: { width, height } });

      for (const ms of [40, 160, 400]) {
        test(`in ${ms} ms, short and long, up and down`, async ({ page }) => {
          await startAt(page, 2);
          for (const share of [0.15, 0.5, 0.88]) {
            await swipe(page, height - 12, share * height, { ms, x: besideWindow });
            await expectPlace(page, 3);
            await swipe(page, 60, -share * height, { ms, x: besideWindow });
            await expectPlace(page, 2);
          }
        });
      }

      test('on a window that shows everything', async ({ page }) => {
        await startAt(page, 5);
        expect(await rest(page, 5)).toBeLessThanOrEqual(0);
        const box = (await win(page, 5).boundingBox())!;
        for (const ms of [40, 160, 400]) {
          await swipe(page, box.y + box.height - 8, 0.45 * height, { ms });
          await expectPlace(page, 6);
          await swipe(page, 80, -0.45 * height, { ms, x: besideWindow });
          await expectPlace(page, 5);
          await swipe(page, box.y + 8, -0.45 * height, { ms });
          await expectPlace(page, 4);
          await page.keyboard.press('5');
          await expectPlace(page, 5);
        }
      });
    });
  }

  test('a second swipe counts from where the first one leads to', async ({ page }) => {
    await startAt(page, 1);
    await swipe(page, 800, 400, { ms: 80, x: besideWindow });
    await swipe(page, 800, 400, { ms: 80, x: besideWindow });
    await expectPlace(page, 3);
    await swipe(page, 800, 400, { ms: 80, x: besideWindow });
    await swipe(page, 60, -400, { ms: 80, x: besideWindow });
    await expectPlace(page, 3);
  });

  for (const direction of [1, -1]) {
    test(`a new size while the page coasts ${direction > 0 ? 'down' : 'up'} does not skip a place`, async ({ page }) => {
      for (const height of [780, 844, 700, 844]) {
        await startAt(page, 3);
        await swipe(page, direction > 0 ? 680 : 60, direction * 600, { ms: 80, x: besideWindow });
        await page.setViewportSize({ width: 390, height });
        await page.waitForTimeout(900);
        expect(await restingPlace(page), `at a height of ${height}px`).toBe(3 + direction);
      }
      await swipe(page, 780, 400, { x: besideWindow });
      await expectPlace(page, 4 + direction);
    });
  }

  test('a finger that comes back stays at the place', async ({ page }) => {
    await startAt(page, 2);
    await drag(page, besideWindow, [...line(800, 300), ...line(530, -200)], 600);
    await expectPlace(page, 2);
    await page.touchscreen.tap(besideWindow, 300);
    await page.keyboard.press('5');
    await expectPlace(page, 5);
  });

  test('a finger on a page that is on its way takes it over', async ({ page }) => {
    await startAt(page, 1);
    await page.keyboard.press('6');
    await page.touchscreen.tap(besideWindow, 300);
    await expectPlace(page, 6);
    await page.keyboard.press('1');
    await expect.poll(() => scrollTop(page), { intervals: [5] }).toBeLessThan(4000);
    await swipe(page, 700, 200, { x: besideWindow });
    await expect.poll(() => restingPlace(page)).toBeGreaterThan(1);
    const place = await restingPlace(page);
    await swipe(page, 700, 200, { x: besideWindow });
    await expectPlace(page, Math.min(LAST, place + 1));
  });

  for (const [width, height] of [[390, 600], [390, 844], [360, 640]]) {
    test(`a swipe scrolls a window with more to show, the next one after its end moves on at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await startAt(page, 3);
      expect(await rest(page, 3)).toBeGreaterThan(100);
      while ((await rest(page, 3)) > 1) {
        const before = await rest(page, 3);
        await swipe(page, 450, 300, { ms: 400 });
        await expectStill(page, 3);
        expect(await rest(page, 3)).toBeLessThan(before);
        await expectPlace(page, 3);
      }
      await swipe(page, 450, 300);
      await expectPlace(page, 4);
      await swipe(page, 60, -300, { x: besideWindow });
      await expectPlace(page, 3);
      await swipe(page, height - 80, -150, { ms: 40 });
      await expectStill(page, 3);
      expect(await rest(page, 3)).toBeGreaterThan(100);
      await expectPlace(page, 3);
    });
  }

  test('a finger pans the enlarged page and leaves the place alone', async ({ page }) => {
    await startAt(page, 2);
    const top = await scrollTop(page);
    const zoom = await page.context().newCDPSession(page);
    const setZoom = async (scale: number) => {
      await zoom.send('Emulation.setPageScaleFactor', { pageScaleFactor: scale });
      await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBeCloseTo(scale);
    };
    const panned = () => page.evaluate(() => visualViewport!.offsetTop);
    await setZoom(2);
    const before = await panned();
    await swipe(page, 380, 200, { ms: 400, x: besideWindow });
    await expect.poll(panned).toBeGreaterThan(before + 60);
    const after = await panned();
    await swipe(page, 100, -100, { ms: 400, x: besideWindow });
    await expect.poll(panned).toBeLessThan(after - 30);
    expect(await scrollTop(page)).toBe(top);
    await setZoom(1);
    await swipe(page, 780, 400, { x: besideWindow });
    await expectPlace(page, 3);
  });
});

test.describe('layout', () => {
  test('nothing runs out of the page at any place from 320 to 1920px', async ({ page }) => {
    await prepare(page);
    await mockStatus(page);
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      for (const place of PLACES.keys()) {
        await page.keyboard.press(place ? String(place) : 'Home');
        await expectPlace(page, place);
        const over = await page.evaluate(() => {
          const view = document.querySelector('#view')!;
          return [document.documentElement.scrollWidth - innerWidth, view.scrollWidth - view.clientWidth];
        });
        expect(Math.max(...over), `place ${place} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  for (const [width, height] of [[320, 568], [390, 844], [1000, 600], [1440, 900]]) {
    test(`start and contact can be read in full at ${width}x${height}`, async ({ page }) => {
      await prepare(page);
      await mockStatus(page);
      await page.setViewportSize({ width, height });
      for (const [place, parts] of [[0, '#start :is(h1, .tagline, [data-weather-line])'], [6, '#contact :is(.mail, .tile)']] as const) {
        await startAt(page, place);
        if (place === 0 && width < 960) await expect(page.locator('[data-weather-line]')).toBeVisible();
        const area = (await page.locator('#view').boundingBox())!;
        for (const part of await page.locator(parts).locator('visible=true').all()) {
          const box = (await part.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(area.y);
          expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
        }
      }
    });
  }

  for (const [width, height] of [[390, 844], [360, 640]]) {
    test(`the windows leave the upper 40 % of a place to the picture at ${width}x${height}`, async ({ page }) => {
      await prepare(page);
      await page.setViewportSize({ width, height });
      await startAt(page, 0);
      const { places, overflowing } = await page.evaluate(() => {
        const windows = [...document.querySelectorAll('[data-win]')];
        return {
          places: windows.map((win) => {
            const place = win.closest('[data-place]')!.getBoundingClientRect();
            const box = win.getBoundingClientRect();
            return { above: (box.top - place.top) / place.height, below: place.bottom - box.bottom };
          }),
          overflowing: windows.filter((win) => win.scrollHeight > win.clientHeight + 2).length,
        };
      });
      expect(places).toHaveLength(5);
      for (const { above, below } of places) {
        expect(above).toBeGreaterThanOrEqual(0.4);
        expect(below).toBeCloseTo(12, 0);
      }
      expect(overflowing).toBeGreaterThan(0);
    });
  }

  test('every place is one screen high, the container is the main landmark and shows a ring only for keyboard focus', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/');
    const heights = await page.$$eval('[data-place]', (els) => els.map((e) => e.getBoundingClientRect().height));
    const view = page.locator('main#view');
    expect(new Set(heights)).toEqual(new Set([await view.evaluate((e) => e.clientHeight)]));
    await page.mouse.click(200, 650);
    await page.keyboard.press('ArrowDown');
    await expectPlace(page, 1);
    await expect(view).toHaveCSS('outline-style', 'none');
    await view.evaluate((e) => {
      e.tabIndex = -1;
      e.focus();
    });
    await expect(view).toHaveCSS('outline-style', 'solid');
    await view.evaluate((e) => e.removeAttribute('tabindex'));
    await page.locator('.langs a').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.matches('main a'))).toBe(true);
  });
});

test.describe('navigator', () => {
  type Probe = { nav: Places; places: number[]; positions: number[]; times: number[] };
  type Win = Window & { probe: Probe };

  const source = ['gesture', 'swipe', 'navigator']
    .map((name) => readFileSync(`src/scripts/site/${name}.ts`, 'utf8').replace(/^import .*;$/gm, ''))
    .join('\n');
  const script = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  async function start(page: Page) {
    await page.goto('/');
    await page.addScriptTag({
      type: 'module',
      content: `${script}
        const nav = createNavigator(document.querySelector('#view'));
        window.probe = { nav, places: [], positions: [], times: [] };
        nav.onChange((place) => window.probe.places.push(place));
        nav.onScroll((position) => {
          window.probe.positions.push(position);
          window.probe.times.push(performance.now());
        });`,
    });
    await page.waitForFunction(() => !!(window as unknown as Win).probe);
  }

  const probe = (page: Page) =>
    page.evaluate(() => {
      const { nav, places, positions, times } = (window as unknown as Win).probe;
      return { current: nav.current, places, positions, times };
    });
  const go = (page: Page, place: number, instant = false) =>
    page.evaluate(([p, i]) => (window as unknown as Win).probe.nav.go(p, { instant: i }), [place, instant] as [number, boolean]);
  const at = async (page: Page) => (await probe(page)).positions.at(-1);

  test('go reports the place it leads to and its position', async ({ page }) => {
    await start(page);
    expect((await probe(page)).current).toBe(0);
    for (const place of [2, 4, 1, 3, 6, 0]) {
      await go(page, place, true);
      await expect.poll(() => at(page)).toBe(place);
      expect((await probe(page)).current).toBe(place);
    }
    expect((await probe(page)).places).toEqual([2, 4, 1, 3, 6, 0]);
  });

  test('step goes one place on and stops at the ends', async ({ page }) => {
    await start(page);
    const step = (direction: 1 | -1) => page.evaluate((d) => (window as unknown as Win).probe.nav.step(d), direction);
    await step(-1);
    await expectPlace(page, 0);
    for (const place of [1, 2, 3, 4, 5, 6, 6]) {
      await step(1);
      await expectPlace(page, place);
      expect((await probe(page)).current).toBe(place);
    }
    await step(-1);
    await expectPlace(page, 5);
  });

  test('a way over all places passes them in order and takes no longer than about 700 ms', async ({ page }) => {
    await start(page);
    await go(page, LAST);
    await expectPlace(page, LAST);
    const { places, positions, times } = await probe(page);
    expect(positions.length).toBeGreaterThan(5);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.at(-1)).toBe(LAST);
    expect(places).toEqual([LAST]);
    expect(times.at(-1)! - times[0]).toBeLessThan(850);
  });

  test('with reduced motion it jumps', async ({ page }) => {
    await prepare(page);
    await start(page);
    await go(page, LAST);
    await expect.poll(() => at(page)).toBe(LAST);
    expect((await probe(page)).positions).toEqual([LAST]);
  });

  test('scrolling by hand reports positions between two places', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 500 });
    await start(page);
    await page.evaluate(() => {
      const view = document.querySelector('#view')!;
      const top = (s: string) => document.querySelector<HTMLElement>(s)!.getBoundingClientRect().top - view.getBoundingClientRect().top;
      view.scrollTo(0, top('#projects') + (top('#setup') - top('#projects')) / 4);
    });
    await expect.poll(() => at(page)).toBeCloseTo(2.25, 2);
    expect((await probe(page)).current).toBe(2);
    expect((await probe(page)).places).toEqual([2]);
  });
});

for (const { path, bar, brand, keys, help } of [
  {
    path: '/',
    bar: 'Taste 1',
    brand: 'Taste Pos1',
    keys: [
      /↓\s*↑\s*nächster und voriger Ort$/,
      /Bild↓\s*Bild↑\s*nächster und voriger Ort$/,
      /Leertaste\s*in einem Fenster eine Seite weiter$/,
      /1\s*bis\s*6\s*direkt zu diesem Ort$/,
      /Pos1\s*Ende\s*Start, Kontakt$/,
    ],
    help: 'Außerhalb des Terminals führen ↓ und ↑ zum nächsten und vorigen Ort, 1 bis 6 direkt zu einem Ort. ? zeigt alle Tasten.',
  },
  {
    path: '/en',
    bar: 'Key 1',
    brand: 'Key Home',
    keys: [
      /↓\s*↑\s*next and previous place$/,
      /PgDn\s*PgUp\s*next and previous place$/,
      /Space\s*one page down in a window$/,
      /1\s*to\s*6\s*straight to that place$/,
      /Home\s*End\s*start, contact$/,
    ],
    help: 'Outside the terminal ↓ and ↑ lead to the next and previous place, 1 to 6 straight to one. ? shows all keys.',
  },
]) {
  test(`the bar, the list of keys and help of ${path} name the keys`, async ({ page }) => {
    await page.goto(path);
    await expect(barLink(page, 1)).toHaveAttribute('title', bar);
    await expect(barLink(page, 1)).toHaveAttribute('aria-keyshortcuts', '1');
    await expect(page.locator('#top-nav .brand')).toHaveAttribute('title', brand);
    await page.keyboard.press('?');
    const rows = textWindow(page).locator('.keys .row');
    await expect(rows).toHaveCount(9);
    const texts = (await rows.allInnerTexts()).map((text) => text.trim());
    for (const [i, row] of keys.entries()) expect(texts[i]).toMatch(row);
    await page.keyboard.press('Escape');
    await page.keyboard.press('t');
    await page.keyboard.type('help');
    await page.keyboard.press('Enter');
    await expect(page.locator('.term')).toContainText(help);
  });
}
