import { test, expect, type Page } from '@playwright/test';
import { PLACES } from '../../src/data/places';
import { ui } from '../../src/data/ui';
import { cluster, expectPlace, launcher, mockStatus, prepare, showLauncher, showTerminal, status, textWindow, week } from './term';

const escaped = (text: string) => text.replace(/[()]/g, '\\$&');
const full = () => status({ week: week(), cluster: cluster() });

async function open(page: Page, path = '/') {
  await prepare(page);
  await mockStatus(page, full());
  await page.goto(path);
  await expect(page.locator('[data-week-tracks] li')).not.toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

async function visit(page: Page, place: number) {
  await page.keyboard.press(place ? String(place) : 'Home');
  await expectPlace(page, place);
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  /** How far up and down from its middle a finger still hits each control, and what gets the rest. */
  const heights = (page: Page, controls: string) =>
    page.locator(controls).evaluateAll((els) =>
      els
        .filter((el) => el.checkVisibility() && el.getBoundingClientRect().right <= innerWidth)
        .map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          const middle = y + height / 2;
          const hits = (to: number) => el.contains(document.elementFromPoint(x + width / 2, to));
          let [up, down] = [0, 0];
          while (hits(middle - up - 0.5)) up += 0.5;
          while (hits(middle + down + 0.5)) down += 0.5;
          return { name: el.textContent!.trim() || el.id, high: up + down };
        })
    );

  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [844, 390]]) {
    test(`the controls of bar and windows are 44px high at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      const bar = await heights(page, '#top-nav :is(a, button)');
      expect(bar.length).toBeGreaterThanOrEqual(10);
      for (const { name, high } of bar) expect.soft(high, name).toBeGreaterThanOrEqual(43);

      for (const place of [2, 3, 4]) {
        await visit(page, place);
        const tabs = await heights(page, `#${PLACES[place]} :is(.tabs button, .houses button, .next)`);
        expect(tabs.length).toBeGreaterThanOrEqual(2);
        for (const { name, high } of tabs) expect.soft(high, name).toBeGreaterThanOrEqual(43);
      }

      await page.locator('#theme-toggle').tap();
      for (const { name, high } of await heights(page, '#theme-menu button')) {
        expect.soft(high, name).toBeGreaterThanOrEqual(43);
      }
      await page.keyboard.press('Escape');
      await showTerminal(page);
      const [close] = await heights(page, '[data-terminal-close]');
      expect(close.high).toBeGreaterThanOrEqual(43);
    });
  }

  test('the houses stand in one line, and the one that is shown is in view', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await visit(page, 2);
    const houses = page.locator('#projects .houses');
    expect((await houses.boundingBox())!.height).toBeLessThan(50);
    const count = await houses.locator('button').count();
    for (let i = 0; i < count; i++) {
      const shown = (await houses.locator('[aria-pressed="true"]').boundingBox())!;
      expect(shown.x).toBeGreaterThanOrEqual(10);
      expect(shown.x + shown.width).toBeLessThanOrEqual(380);
      await page.locator('[data-next-house]').tap();
    }
    await expectPlace(page, 2);
  });
});

for (const [width, height] of [[320, 568], [360, 640], [390, 844], [844, 390], [768, 1024], [960, 640]]) {
  for (const path of ['/', '/en']) {
    test(`name, tagline and weather of ${path} do not run into each other at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, path);
      const boxes = await page.locator('#start :is(h1, .tagline, [data-weather-line])').evaluateAll((els) =>
        els.map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const { left, right, top, bottom } = range.getBoundingClientRect();
          return { left, right, top, bottom };
        })
      );
      expect(boxes).toHaveLength(3);
      for (const [i, { left, right, top, bottom }] of boxes.entries()) {
        expect(left).toBeGreaterThanOrEqual(10);
        expect(right).toBeLessThanOrEqual(width - 10);
        expect(top).toBeGreaterThanOrEqual(i ? boxes[i - 1].bottom - 1 : 44);
        expect(bottom).toBeLessThanOrEqual(height - 10);
      }
    });
  }
}

test.describe('with text of twice the size', () => {
  for (const [width, height] of [[320, 568], [390, 844], [1024, 768], [1440, 900]]) {
    test(`everything can be read and reached at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
      await open(page);
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize))).toBe(31);

      const bar = (await page.locator('#top-nav').boundingBox())!;
      for (const control of await page.locator('#top-nav :is(a, button)').locator('visible=true').all()) {
        const box = (await control.boundingBox())!;
        expect.soft(box.x, await control.innerText()).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width, await control.innerText()).toBeLessThanOrEqual(width);
        expect.soft(box.y + box.height, await control.innerText()).toBeLessThanOrEqual(bar.height);
      }

      for (const place of PLACES.keys()) {
        await visit(page, place);
        const { cut, below } = await page.locator(`#${PLACES[place]}`).evaluate((section: HTMLElement) => {
          const view = document.querySelector('#view')!;
          const next = document.querySelector(`[data-place="${Number(section.dataset.place) + 1}"]`);
          const last = next?.getBoundingClientRect().top ?? Infinity;
          const texts = [...section.querySelectorAll<HTMLElement>('*')].filter(
            (el) =>
              el.checkVisibility() &&
              !el.closest('.sr-only') &&
              [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
          );
          const inside = (el: HTMLElement) => {
            const { left, right } = el.getBoundingClientRect();
            const box = (el.closest('.window') ?? view).getBoundingClientRect();
            return left >= box.left && right <= box.right + 0.5;
          };
          return {
            cut: texts.filter((el) => !inside(el)).map((el) => el.textContent),
            below: texts.filter((el) => el.getBoundingClientRect().bottom > last + 0.5 && !el.closest('[data-win]')).map((el) => el.textContent),
          };
        });
        expect.soft(cut, `cut off at ${PLACES[place]}`).toEqual([]);
        expect.soft(below, `on the next place at ${PLACES[place]}`).toEqual([]);
      }
    });
  }
});

test.describe('for a screen reader', () => {
  for (const [path, lang] of [['/', 'de'], ['/en', 'en']] as const) {
    test(`landmarks, headings and names of ${path}`, async ({ page }) => {
      await open(page, path);
      await expect(page.getByRole('navigation', { name: ui[lang].nav.label })).toHaveCount(1);
      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(page.locator('[data-scene-canvas]')).toHaveAttribute('aria-hidden', 'true');

      const levels = await page.getByRole('heading').evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
      expect(levels.filter((level) => level === 1)).toHaveLength(1);
      expect(levels[0]).toBe(1);
      for (const [i, level] of levels.entries()) expect(level - (levels[i - 1] ?? 1)).toBeLessThanOrEqual(1);

      const cdp = await page.context().newCDPSession(page);
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      const needName = ['button', 'link', 'tab', 'tablist', 'tabpanel', 'group', 'image', 'heading', 'navigation', 'region'];
      const nameless = nodes.filter((n) => !n.ignored && needName.includes(n.role?.value) && !n.name?.value);
      expect(nameless.map((n) => n.role!.value)).toEqual([]);
    });
  }

  test('says which place a key or a swipe leads to, and nothing on load', async ({ page }) => {
    await prepare(page);
    await page.goto('/#setup');
    await expectPlace(page, 3);
    const said = page.locator('[data-place-status]');
    await expect(said).toHaveRole('status');
    await expect(said).toBeEmpty();
    await page.keyboard.press('ArrowDown');
    await expect(said).toHaveText(ui.de.sections.sidefacts);
    await page.keyboard.press('Home');
    await expect(said).toHaveText('Paul Reitmayer');
    await page.locator('#view').evaluate((view) => view.scrollTo(0, view.clientHeight));
    await expect(said).toHaveText(ui.de.sections.about);
  });
});

for (const [width, height] of [[390, 844], [1440, 900], [1000, 500]]) {
  test(`Tab goes through bar and places and shows where it is at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await open(page);
    const stops: { at: string; what: string }[] = [];
    for (let i = 0; i < 90; i++) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const el = document.activeElement as HTMLElement;
        if (el === document.body) return null;
        const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        const ring = css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) >= 2;
        return {
          at: el.closest('[data-place]')?.id ?? (el.closest('#top-nav') ? 'bar' : el.id),
          what: el.id || el.dataset.house || el.textContent!.trim().replace(/\s+/g, ' ').slice(0, 30) || el.tagName,
          seen: ring || css.boxShadow.includes('0px 0px 0px 2px'),
          inView: right > 0 && left < innerWidth && bottom > 44 * Number(!el.closest('#top-nav')) && top < innerHeight && width * height > 0,
        };
      });
      if (!stop) break;
      expect.soft(stop, `${stop.at}: ${stop.what}`).toMatchObject({ seen: true, inView: true });
      stops.push(stop);
    }
    const order = stops.map(({ at }) => at).filter((at, i, all) => at !== all[i - 1]);
    expect(order).toEqual(['bar', ...order.filter((at) => at !== 'bar')]);
    expect(order.filter((at) => (PLACES as readonly string[]).includes(at))).toEqual(
      PLACES.filter((place) => stops.some(({ at }) => at === place))
    );
    for (const place of ['about', 'projects', 'setup', 'sidefacts', 'contact']) expect(order).toContain(place);
  });
}

test('Tab stays inside launcher and text window and leaves the terminal', async ({ page }) => {
  await open(page);
  await showLauncher(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(launcher(page).locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await page.keyboard.press('?');
  await expect(textWindow(page)).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement!.closest('main, #top-nav'))).toBe(false);
  }
  await page.keyboard.press('Escape');

  await showTerminal(page);
  const inTerminal = () => page.evaluate(() => !!document.activeElement!.closest('[data-terminal]'));
  for (let i = 0; i < 4 && (await inTerminal()); i++) await page.keyboard.press('Shift+Tab');
  expect(await inTerminal()).toBe(false);
});

for (const theme of ['mocha', 'latte']) {
  test(`contact cards and launcher have an edge in ${theme}, and the cards a ring under the pointer`, async ({ page }) => {
    await page.addInitScript((name) => localStorage.setItem('paulwtf:theme', name), theme);
    await open(page);
    expect(await page.evaluate(() => document.documentElement.dataset.theme ?? 'mocha')).toBe(theme);
    await visit(page, 6);
    const [edge, ring] = await page.evaluate(() =>
      ['--surface1', '--teal'].map((token) => {
        const probe = document.body.appendChild(document.createElement('i'));
        probe.style.color = `var(${token})`;
        return getComputedStyle(probe).color;
      })
    );
    const cards = page.locator('#contact .cards .window');
    expect(await cards.count()).toBeGreaterThanOrEqual(4);
    for (const card of await cards.all()) await expect(card).toHaveCSS('box-shadow', new RegExp(`^${escaped(edge)} 0px 0px 0px 1px`));
    await cards.first().hover();
    await expect(cards.first()).toHaveCSS('box-shadow', new RegExp(`^${escaped(ring)} 0px 0px 0px 2px`));
    await showLauncher(page);
    await expect(page.locator('.launcher-box')).toHaveCSS('box-shadow', new RegExp(`^${escaped(edge)} 0px 0px 0px 1px`));
  });
}

test.describe('in forced colors', () => {
  test.use({ viewport: { width: 1200, height: 800 } });

  test('what is chosen and where a window ends can be seen', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await mockStatus(page, full());
    await page.goto('/');
    for (const [place, controls] of [
      [2, '#projects :is(.houses button, .next)'],
      [4, '#sidefacts [role="tab"]'],
    ] as const) {
      await visit(page, place);
      for (const control of await page.locator(controls).all()) await expect(control).toHaveCSS('outline', /^1px solid/);
    }
    const color = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const [chosen, other] of [
      ['#top-nav [aria-current="true"]', '#top-nav [data-section="about"]'],
      ['#sidefacts [aria-selected="true"]', '#sidefacts [aria-selected="false"]'],
    ]) {
      expect(await color(chosen)).not.toBe(await color(other));
    }
    await expect(page.locator('#sidefacts [data-win]')).toHaveCSS('outline-style', 'solid');
    expect(await color('#sidefacts [data-win]')).toBe(await color('#top-nav'));
    await showLauncher(page);
    await expect(page.locator('.launcher-box')).toHaveCSS('outline-style', 'solid');
    expect(await color('[role="option"][aria-selected="true"]')).not.toBe(await color('[role="option"][aria-selected="false"]'));
    await page.keyboard.press('Escape');
    await showTerminal(page);
    await expect(page.locator('[data-terminal]')).toHaveCSS('outline-style', 'solid');
    expect(await color('.cluster .dot')).not.toBe(await color('#homelab [data-win]'));
  });
});
