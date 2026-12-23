import { test, expect, type Page } from '@playwright/test';
import {
  expectAt,
  launcher,
  mockStatus,
  openTerminal,
  prepare,
  run,
  selected,
  showLauncher,
  showTerminal,
  textWindow,
} from './term';

test.use({ viewport: { width: 1440, height: 900 } });

const dock = (page: Page) => page.locator('[data-terminal]');
const input = (page: Page) => page.locator('.term input');
const field = (page: Page) => launcher(page).locator('input');
const scrolled = (page: Page) => page.locator('#view').evaluate((e) => e.scrollTop);

const focusWithin = (page: Page, selector: string) =>
  page.evaluate((s) => !!document.activeElement?.closest(s), selector);

test.beforeEach(async ({ page }) => prepare(page));

test.describe('terminal dock', () => {
  test('T opens it at the lower right, Esc closes it and gives the focus back', async ({ page }) => {
    await page.goto('/');
    await expect(dock(page)).toBeHidden();
    const brand = page.locator('#top-nav .brand');
    await brand.focus();
    await showTerminal(page);
    await expect(page.getByRole('region', { name: 'Terminal' })).toBeVisible();

    const box = (await dock(page).boundingBox())!;
    expect(box.x).toBeGreaterThan(1440 / 2);
    expect(box.y).toBeGreaterThan(900 / 3);
    expect(box.x + box.width).toBeGreaterThan(1440 - 60);
    expect(box.x + box.width).toBeLessThan(1440 - 10);
    expect(box.y + box.height).toBeGreaterThan(900 - 60);
    expect(box.y + box.height).toBeLessThan(900 - 10);

    await page.keyboard.press('Escape');
    await expect(dock(page)).toBeHidden();
    await expect(brand).toBeFocused();
  });

  test('keeps output and history until the page is reloaded', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'whoami');
    await page.keyboard.press('Escape');
    await expect(dock(page)).toBeHidden();

    await showTerminal(page);
    await expect(page.locator('.term')).toHaveCount(1);
    await expect(dock(page)).toContainText('paul@paul.wtf ~> whoami');
    await expect(dock(page)).toContainText('Elektrotechniker am Erdgasspeicher Bierwang');
    await page.keyboard.press('ArrowUp');
    await expect(input(page)).toHaveValue('whoami');

    await page.reload();
    await showTerminal(page);
    await expect(page.locator('.term-row')).toHaveCount(1);
  });

  test('T outside of the prompt closes it, exit does too', async ({ page }) => {
    await openTerminal(page);
    await page.locator('#top-nav .brand').focus();
    await page.keyboard.press('Shift+T');
    await expect(dock(page)).toBeHidden();
    await expect(page.locator('#top-nav .brand')).toBeFocused();
    await showTerminal(page);
    await run(page, 'exit');
    await expect(dock(page)).toBeHidden();
  });

  test('Esc closes it from anywhere and leaves a focus elsewhere alone', async ({ page }) => {
    await openTerminal(page);
    const link = page.locator('#top-nav a[data-section="about"]');
    await link.focus();
    await page.keyboard.press('Escape');
    await expect(dock(page)).toBeHidden();
    await expect(link).toBeFocused();
  });

  test('a click beside it and scrolling leave it open, its button closes it', async ({ page }) => {
    await openTerminal(page);
    await page.mouse.click(200, 700);
    await expect(dock(page)).toBeVisible();
    await page.mouse.wheel(0, 400);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
    await page.locator('#top-nav a[data-section="sidefacts"]').click();
    await expectAt(page, '#sidefacts');
    await expect(dock(page)).toBeVisible();
    await page.getByRole('button', { name: 'Terminal schließen' }).click();
    await expect(dock(page)).toBeHidden();
  });

  test('takes the lower half of a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page);
    const box = (await dock(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(10);
    expect(box.x + box.width).toBeLessThanOrEqual(380);
    expect(box.width).toBeGreaterThan(340);
    expect(box.y).toBeGreaterThanOrEqual(844 / 2 - 24);
    expect(box.y).toBeLessThan(844 / 2 + 24);
    expect(box.y + box.height).toBeLessThanOrEqual(834);
    await run(page, 'help');
    await expect(input(page)).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test.describe('with an on-screen keyboard on top of the page', () => {
  /** The part of the page that is in view. A browser on iOS changes nothing else when the keyboard opens. */
  const see = (page: Page, top: number, height: number, scale = 1) =>
    page.evaluate((part) => {
      Object.assign(window.visualViewport!, part);
      window.visualViewport!.dispatchEvent(new Event('resize'));
    }, { offsetTop: top, height, scale });

  for (const [width, height, keyboard] of [[390, 844, 336], [320, 568, 253], [844, 390, 220]]) {
    test.describe(`at ${width}x${height}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(({ width, height }) => {
          const seen = Object.assign(new EventTarget(), { width, height, offsetTop: 0, offsetLeft: 0, scale: 1 });
          Object.defineProperty(window, 'visualViewport', { value: seen });
        }, { width, height });
        await page.goto('/');
      });

      for (const top of [0, 40]) {
        test(`prompt and output stay above it, ${top}px down`, async ({ page }) => {
          await showTerminal(page);
          const before = (await dock(page).boundingBox())!;
          await run(page, 'help');
          const bottom = top + height - keyboard;
          await see(page, top, height - keyboard);
          const box = async () => (await dock(page).boundingBox())!;
          await expect.poll(async () => (await box()).y + (await box()).height).toBeLessThanOrEqual(bottom);
          expect((await box()).y).toBeGreaterThanOrEqual(top);
          expect((await box()).height).toBeGreaterThan(90);
          await expect
            .poll(async () => {
              const line = (await input(page).boundingBox())!;
              return line.y >= (await box()).y && line.y + line.height <= bottom;
            })
            .toBe(true);
          await see(page, 0, height);
          await expect.poll(box).toEqual(before);
        });
      }

      test('field and selected entry of the launcher stay above it', async ({ page }) => {
        await showLauncher(page);
        const before = await page.locator('.launcher-box').boundingBox();
        await see(page, 0, height - keyboard);
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowDown');
        for (const part of [field(page), selected(page), page.locator('.launcher-box')]) {
          const box = (await part.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.height).toBeGreaterThan(20);
          expect(box.y + box.height).toBeLessThanOrEqual(height - keyboard);
        }
        await see(page, 0, height);
        await expect.poll(() => page.locator('.launcher-box').boundingBox()).toEqual(before);
      });

      test('an enlarged page moves nothing', async ({ page }) => {
        await showTerminal(page);
        const before = await dock(page).boundingBox();
        await see(page, 100, height / 2, 2);
        expect(await dock(page).boundingBox()).toEqual(before);
      });
    });
  }
});

test.describe('overlay stack', () => {
  test('the slash key and the bar button open the launcher', async ({ page }) => {
    await page.goto('/');
    await showLauncher(page);
    await expect(field(page)).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();

    const button = page.locator('#search-open');
    await expect(button).toContainText('Suchen');
    await expect(button.locator('kbd')).toHaveText('/');
    await button.click();
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('the launcher opens above the terminal, Esc closes one after the other', async ({ page }) => {
    await openTerminal(page);
    await page.locator('#search-open').click();
    await expect(field(page)).toBeFocused();
    await expect(dock(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(dock(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dock(page)).toBeHidden();
  });

  test('a held Esc closes only one overlay', async ({ page }) => {
    await openTerminal(page);
    await page.locator('#search-open').click();
    await page.keyboard.down('Escape');
    await page.keyboard.down('Escape');
    await page.keyboard.up('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(dock(page)).toBeVisible();
  });

  test('a photo opens above the terminal and hands the focus back to the prompt', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'cat eddy');
    const photo = page.getByRole('dialog', { name: 'Eddy' });
    await expect(photo).toBeVisible();
    await expect(dock(page)).toBeVisible();
    await expect(photo.locator('img')).toBeVisible();
    const onTop = await photo.locator('img').evaluate((img) => {
      const r = img.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === img;
    });
    expect(onTop).toBe(true);
    await page.keyboard.press('Escape');
    await expect(photo).toBeHidden();
    await expect(dock(page)).toBeVisible();
    await expect(input(page)).toBeFocused();
  });

  test('opening the launcher closes the text window', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'cat eddy');
    await expect(textWindow(page)).toBeVisible();
    await page.locator('#search-open').evaluate((b: HTMLElement) => b.click());
    await expect(launcher(page)).toBeVisible();
    await expect(textWindow(page)).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(textWindow(page)).toBeHidden();
    await expect(input(page)).toBeFocused();
  });

  test('? lists the keys', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('?');
    const keys = page.getByRole('dialog', { name: 'Tastenkürzel' });
    await expect(keys).toBeVisible();
    await expect(keys.locator('.path')).toHaveText('~/keybinds');
    await expect(keys.locator('h3')).toHaveText('Tastenkürzel');
    await expect(keys.locator('.keys .row')).toHaveText([
      /^\s*↓\s*↑\s*nächster und voriger Ort\s*$/,
      /^\s*Bild↓\s*Bild↑\s*nächster und voriger Ort\s*$/,
      /^\s*Leertaste\s*in einem Fenster eine Seite weiter\s*$/,
      /^\s*1\s*bis\s*6\s*direkt zu diesem Ort\s*$/,
      /^\s*Pos1\s*Ende\s*Start, Kontakt\s*$/,
      /^\s*\/\s*Launcher öffnen\s*$/,
      /^\s*T\s*Terminal öffnen und schließen\s*$/,
      /^\s*\?\s*diese Übersicht\s*$/,
      /^\s*Esc\s*schließen, was oben liegt\s*$/,
    ]);
  });

  test('every text starts with its path and carries no ids', async ({ page }) => {
    await page.goto('/');
    const texts = await page.$$eval(':is(section, template)[data-text]', (els) =>
      els.map((e) => {
        const { dataset } = e as HTMLElement;
        const content = e instanceof HTMLTemplateElement ? e.content : e;
        const first = content.firstElementChild;
        return {
          text: `${dataset.text} ${dataset.label} ${dataset.path}`,
          startsWithPath: first?.className === 'path' && first.textContent === dataset.path,
          bad: content.querySelectorAll('[id], .window').length,
        };
      })
    );
    expect(texts.map((t) => t.text)).toEqual([
      'til Heute gelernt ~/til',
      'changelog Changelog ~/tools/changelog',
      'keys Tastenkürzel ~/keybinds',
      'cat:eddy Eddy ~/sidefacts/katzen/eddy',
      'cat:lily Lily ~/sidefacts/katzen/lily',
      'cat:lucky Lucky ~/sidefacts/katzen/lucky',
      'cat:jessy Jessy ~/sidefacts/katzen/jessy',
    ]);
    for (const t of texts) expect(t).toMatchObject({ startsWithPath: true, bad: 0 });
  });

  test('a click beside the launcher or the text window closes it, a click inside does not', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('?');
    await textWindow(page).locator('h3').click();
    await expect(textWindow(page)).toBeVisible();
    await page.mouse.click(60, 450);
    await expect(textWindow(page)).toBeHidden();

    await showLauncher(page);
    await field(page).click();
    await expect(launcher(page)).toBeVisible();
    await page.mouse.click(60, 450);
    await expect(launcher(page)).toBeHidden();
  });

  test('a selection dragged out of the text window does not close it', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('?');
    const title = (await textWindow(page).locator('h3').boundingBox())!;
    await page.mouse.move(title.x + 20, title.y + 5);
    await page.mouse.down();
    await page.mouse.move(60, 450);
    await page.mouse.up();
    await expect(textWindow(page)).toBeVisible();
  });

  test('focus stays inside the launcher and the text window', async ({ page }) => {
    await page.goto('/');
    await showLauncher(page, 'changelog');
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      await expect(field(page)).toBeFocused();
    }
    await page.keyboard.press('Escape');

    await showLauncher(page, 'changelog');
    await page.keyboard.press('Enter');
    await expect(textWindow(page)).toBeVisible();
    expect(await focusWithin(page, '[data-text-window]')).toBe(true);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await focusWithin(page, 'main, #top-nav, [data-terminal]'), `after ${i + 1} tabs`).toBe(false);
    }
    await page.locator('#top-nav .brand').evaluate((e: HTMLElement) => e.focus());
    expect(await focusWithin(page, '#top-nav')).toBe(false);
  });

  test('Esc closes the launcher before a popout it covers', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    await page.locator('[data-live="weather"]').click();
    const popout = page.locator('[data-live-popout]');
    await expect(popout).toBeVisible();
    await showLauncher(page);
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(popout).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(popout).toBeHidden();
  });

  test('Esc closes the theme menu before the terminal', async ({ page }) => {
    await openTerminal(page);
    await page.locator('#theme-toggle').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#theme-menu')).toBeHidden();
    await expect(dock(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dock(page)).toBeHidden();
  });
});

test.describe('keys', () => {
  test('rest while typing, with a modifier and under an open overlay', async ({ page }) => {
    await openTerminal(page);
    await page.keyboard.type('t/?');
    await expect(input(page)).toHaveValue('t/?');
    await expect(dock(page)).toBeVisible();
    await expect(launcher(page)).toBeHidden();
    await expect(textWindow(page)).toBeHidden();
    await page.keyboard.press('Escape');

    for (const modifier of ['Control', 'Alt', 'Meta']) {
      for (const key of ['t', '/', '?']) await page.keyboard.press(`${modifier}+${key}`);
    }
    await expect(dock(page)).toBeHidden();
    await expect(launcher(page)).toBeHidden();
    await expect(textWindow(page)).toBeHidden();

    await page.keyboard.press('?');
    await expect(textWindow(page)).toBeVisible();
    await page.keyboard.press('t');
    await page.keyboard.press('/');
    await expect(dock(page)).toBeHidden();
    await expect(launcher(page)).toBeHidden();
    await expect(textWindow(page)).toBeVisible();
  });

  test('desktop mode is gone, a stored one from an earlier visit has no effect', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('paulwtf:mode', 'desktop');
      sessionStorage.setItem('paulwtf:ws', '4');
    });
    await page.goto('/');
    for (const id of ['desktop-toggle', 'desktop-reset', 'desktop-keybinds']) {
      await expect(page.locator(`#${id}`)).toHaveCount(0);
    }
    const before = await page.locator('html').getAttribute('class');
    for (const key of ['d', 's', 'q', 'f', 'h', 'Shift+Enter']) await page.keyboard.press(key);
    await page.waitForTimeout(200);
    expect(await page.locator('html').getAttribute('class')).toBe(before);
    expect(await scrolled(page)).toBe(0);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main')).not.toHaveAttribute('inert');
    expect(errors).toEqual([]);
  });

  test('the overlays work when localStorage throws', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const fail = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
      Storage.prototype.getItem = fail;
      Storage.prototype.setItem = fail;
    });
    await openTerminal(page);
    await page.keyboard.press('Escape');
    await showLauncher(page);
    expect(errors).toEqual([]);
  });
});

test.describe('go', () => {
  test('reaches a place by number, id, localized name and project', async ({ page }) => {
    await openTerminal(page);
    for (const [line, section] of [
      ['go projects', '#projects'],
      ['go kontakt', '#contact'],
      ['go projekte', '#projects'],
      ['go über mich', '#about'],
      ['ws 2', '#projects'],
      ['go über-mich', '#about'],
      ['go 3', '#setup'],
      ['go setup', '#setup'],
      ['go sidefacts', '#sidefacts'],
      ['go projects/linkhop', '#projects'],
      ['go start', '#start'],
      ['go projekte/System-Setup', '#projects'],
      ['go 0', '#start'],
    ]) {
      await run(page, line);
      await expect(page.locator('.term-row').last()).toHaveClass(/is-ok/);
      await expectAt(page, section);
      await expect(input(page)).toBeFocused();
    }
    await expect(page.locator('.term-row.is-err')).toHaveCount(0);
  });

  test('homelab is reached with and without data', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    await expect(page.locator('[data-live="server"]')).toBeVisible();
    await showTerminal(page);
    await run(page, 'go homelab');
    await expectAt(page, '#homelab');
    await expect(page.locator('#homelab [data-server]')).toBeVisible();

    await page.unroute('**/api/status');
    await page.route('**/api/status', (route) => route.abort());
    await openTerminal(page);
    await run(page, 'go 5');
    await expectAt(page, '#homelab');
  });

  test('unknown and missing places are errors', async ({ page }) => {
    await openTerminal(page);
    const error = page.locator('.term-row.is-err').last();
    for (const target of ['nowhere', '7', '-1', '1.5', 'projects/nowhere', 'about/linkhop']) {
      await run(page, `go ${target}`);
      await expect(error).toHaveText(`go: ${target}: Ort nicht gefunden`);
    }
    await run(page, 'ws 9');
    await expect(error).toHaveText('ws: 9: Ort nicht gefunden');
    await run(page, 'go');
    await expect(error).toHaveText('go: Ort fehlt');
    await expect(page.locator('.term-row').last()).toHaveText(
      'start  über-mich  projekte  setup  sidefacts  homelab  kontakt'
    );
    expect(await scrolled(page)).toBe(0);
  });

  test('help lists go and neither ws nor the commands that went away', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'help');
    const rows = page.locator('.term-row');
    await expect(rows.filter({ hasText: /^go <ort> +an einen Ort springen/ })).toHaveCount(1);
    await expect(rows.filter({ hasText: /^(ws|overview|reset)\b/ })).toHaveCount(0);
    await expect(dock(page)).not.toContainText(/scratchpad|workspace|desktop/i);
    for (const cmd of ['overview', 'reset']) {
      await run(page, cmd);
      await expect(rows.last()).toHaveText(`fish: Unknown command: ${cmd}`);
    }
  });

  test('Tab completes places and projects', async ({ page }) => {
    await openTerminal(page);
    await page.keyboard.type('go üb');
    await page.keyboard.press('Tab');
    await expect(input(page)).toHaveValue('go über-mich ');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('go projekte/tid');
    await page.keyboard.press('Tab');
    await expect(input(page)).toHaveValue('go projekte/tidalwave ');
  });
});

test.describe('lock', () => {
  test('the command locks, five idle minutes do not', async ({ page }) => {
    await page.clock.install();
    await openTerminal(page);
    await page.clock.runFor(10 * 60_000);
    await expect(page.locator('[data-lock]')).toBeHidden();
    await run(page, 'lock');
    await expect(page.locator('[data-lock]')).toBeVisible();
    await expect(dock(page)).toBeHidden();
    await page.keyboard.press('t');
    await expect(page.locator('[data-lock]')).toBeHidden();
    await expect(dock(page)).toBeVisible();
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveValue('');
  });

  test('the first key only unlocks, whatever it does otherwise', async ({ page }) => {
    await page.goto('/');
    for (const key of ['Escape', '/', '?']) {
      await showLauncher(page, 'sperren');
      await expect(selected(page)).toContainText('sperren');
      await page.keyboard.press('Enter');
      await expect(page.locator('[data-lock]')).toBeVisible();
      await page.keyboard.press(key);
      await expect(page.locator('[data-lock]')).toBeHidden();
      await expect(launcher(page)).toBeHidden();
      await expect(textWindow(page)).toBeHidden();
    }
  });
});
