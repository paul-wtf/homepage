import { test, expect, type Locator, type Page } from '@playwright/test';
import * as theme from '../../src/scripts/theme';
import {
  expectPlace,
  mockStatus,
  openTerminal,
  prepare,
  project,
  run,
  selected,
  showLauncher,
  showTerminal,
  status,
  tab,
  textWindow,
  week,
} from './term';

test.use({ viewport: { width: 1400, height: 900 } });

const term = (page: Page) => page.locator('.term');
const html = (page: Page) => page.locator('html');
const token = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('paulwtf:theme'));

test.describe('theme', () => {
  test.beforeEach(async ({ page }) => {
    await prepare(page);
  });

  test('black-metal is the default and theme alone prints it', async ({ page }) => {
    await openTerminal(page);
    await expect(html(page)).not.toHaveAttribute('data-theme');
    expect(await token(page, '--base')).toBe('#121212');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');
    await run(page, 'theme');
    await expect(term(page).locator('.term-row').last()).toHaveText('black-metal');
  });

  test('only black-metal takes the color out of the landscape', () => {
    expect(theme.FLAVORS.map(theme.gradeOf)).toEqual([1, 0, 0, 0, 0]);
  });

  test('a stored mocha stays mocha', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('paulwtf:theme', 'mocha'));
    for (const path of ['/', '/nope']) {
      await page.goto(path);
      await expect(html(page)).toHaveAttribute('data-theme', 'mocha');
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 17, 27)');
      expect(await token(page, '--base')).toBe('#1e1e2e');
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#181825');
    }
  });

  test('black-metal has a ring where the others have a shadow', async ({ page }) => {
    await openTerminal(page);
    await expect(page.locator('[data-terminal]')).toHaveCSS('box-shadow', /rgb\(34, 34, 34\) 0px 0px 0px 1px$/);
  });

  test('the dark Catppuccin flavors keep their shadow and hills', async ({ page }) => {
    await openTerminal(page);
    for (const flavor of ['frappe', 'macchiato', 'mocha']) {
      await run(page, `theme ${flavor}`);
      // Computed, because the build rewrites the colors inside a custom property.
      await expect(page.locator('[data-terminal]'), flavor).toHaveCSS('box-shadow', /rgba\(0, 0, 0, 0\.55\) 0px 10px 30px -12px$/);
    }
    const hills = await Promise.all([1, 2, 3, 4].map((i) => token(page, `--hill-${i}`)));
    expect(hills).toEqual(['#1c2030', '#181d29', '#131622', '#0d0d15']);
  });

  test('links show hover without relying on color', async ({ page }) => {
    await mockStatus(page, status({ week: week() }));
    await page.goto('/');
    const underlines = async (link: Locator) => {
      await link.hover();
      await expect.soft(link).toHaveCSS('text-decoration-line', 'underline');
    };
    const thickens = async (link: Locator) => {
      await link.hover();
      await expect.soft(link).toHaveCSS('text-decoration-thickness', '2px');
    };

    await underlines(page.locator('#top-nav .brand'));

    await page.keyboard.press('2');
    await expectPlace(page, 2);
    await thickens(project(page, 'linkhop').locator('a.repo'));

    await page.keyboard.press('3');
    await expectPlace(page, 3);
    await tab(page, 'tools').click();
    const changelog = page.locator('#setup .text-link');
    await thickens(changelog);
    await changelog.click();
    await underlines(textWindow(page).locator('.release .tag').first());
    await page.keyboard.press('Escape');

    await page.keyboard.press('4');
    await expectPlace(page, 4);
    await tab(page, 'musik').click();
    await underlines(page.locator('[data-week-tracks] a').first());

    await page.keyboard.press('6');
    await expectPlace(page, 6);
    const mail = page.locator('#contact .mail');
    await mail.click();
    await expect(mail).toHaveAttribute('href', /^mailto:/);
    await underlines(mail);

    await showTerminal(page);
    await run(page, 'cat kontakt');
    await thickens(term(page).locator('a.term-link').first());
  });

  test('mocha keeps showing hover by color alone', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('paulwtf:theme', 'mocha'));
    await page.goto('/');
    const brand = page.locator('#top-nav .brand');
    await brand.hover();
    await expect(brand).toHaveCSS('color', 'rgb(148, 226, 213)');
    await expect(brand).toHaveCSS('text-decoration-line', 'none');
    await page.keyboard.press('2');
    await expectPlace(page, 2);
    const repo = project(page, 'linkhop').locator('a.repo');
    await repo.hover();
    await expect(repo).toHaveCSS('color', 'rgb(205, 214, 244)');
    await expect(repo).toHaveCSS('text-decoration-thickness', 'auto');
  });

  for (const [flavor, teal, red] of [
    ['latte', 'rgb(23, 146, 153)', 'rgb(210, 15, 57)'],
    ['frappe', 'rgb(129, 200, 190)', 'rgb(231, 130, 132)'],
    ['macchiato', 'rgb(139, 213, 202)', 'rgb(237, 135, 150)'],
    ['mocha', 'rgb(148, 226, 213)', 'rgb(243, 139, 168)'],
  ]) {
    test(`${flavor} keeps its light, its links and its dot`, async ({ page }) => {
      await page.addInitScript((f) => localStorage.setItem('paulwtf:theme', f), flavor);
      await page.goto('/');
      // Computed, because the build rewrites the colors inside a custom property.
      const computed = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'));
        return Object.fromEntries(
          [
            ['--live', 'color'],
            ['--link-line', 'text-decoration-line'],
            ['--link-weight', 'text-decoration-thickness'],
            ['--scene-ink', 'color'],
            ['--scene-ink-accent', 'color'],
            ['--scene-live', 'color'],
            ['--scene-ground', 'color'],
            ['--scene-shadow', 'color'],
            ['--down-fill', 'background-color'],
            ['--down-ring', 'box-shadow'],
          ].map(([token, property]) => {
            probe.style.cssText = `${property}: var(${token})`;
            return [token, getComputedStyle(probe).getPropertyValue(property)];
          })
        );
      });
      expect(computed).toEqual({
        '--live': teal,
        '--link-line': 'none',
        '--link-weight': 'auto',
        '--scene-ink': 'rgb(238, 242, 255)',
        '--scene-ink-accent': 'rgb(148, 226, 213)',
        '--scene-live': 'rgb(148, 226, 213)',
        '--scene-ground': 'rgb(17, 17, 27)',
        '--scene-shadow': 'rgba(10, 22, 32, 0.85)',
        '--down-fill': red,
        '--down-ring': 'none',
      });
    });
  }

  test('theme latte restyles the whole page and is stored', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'theme latte');
    await expect(html(page)).toHaveAttribute('data-theme', 'latte');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(220, 224, 232)');
    await expect(page.locator('[data-terminal]')).toHaveCSS('background-color', 'rgb(239, 241, 245)');
    await expect(page.locator('#top-nav')).toHaveCSS('background-color', 'rgb(230, 233, 239)');
    await expect(term(page).locator('.term-row').last()).toHaveCSS('color', 'rgb(64, 160, 43)');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#e6e9ef');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
    await expect(page.locator('[data-wallpaper] .hill-1')).not.toHaveCSS('fill', 'rgb(26, 26, 26)');
    expect(await stored(page)).toBe('latte');
    await run(page, 'theme');
    await expect(term(page).locator('.term-row').last()).toHaveText('latte');
  });

  test('frappe and macchiato carry their palettes', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'theme frappe');
    expect([await token(page, '--base'), await token(page, '--teal'), await token(page, '--text')]).toEqual([
      '#303446',
      '#81c8be',
      '#c6d0f5',
    ]);
    await run(page, 'theme macchiato');
    expect([await token(page, '--base'), await token(page, '--teal'), await token(page, '--text')]).toEqual([
      '#24273a',
      '#8bd5ca',
      '#cad3f5',
    ]);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  });

  test('the flavour survives a reload, on the scroll page and on the 404 page', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'theme macchiato');
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-theme', 'macchiato');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(24, 25, 38)');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1e2030');
    await page.goto('/nope');
    await expect(html(page)).toHaveAttribute('data-theme', 'macchiato');
    await expect(page.locator('main .window')).toHaveCSS('background-color', 'rgb(36, 39, 58)');
  });

  test('going back to black-metal removes the attribute', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'theme latte');
    await expect(html(page)).toHaveAttribute('data-theme', 'latte');
    await run(page, 'theme black-metal');
    await expect(html(page)).not.toHaveAttribute('data-theme');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', /^#000(000)?$/);
    expect(await stored(page)).toBe('black-metal');
    await page.reload();
    await expect(html(page)).not.toHaveAttribute('data-theme');
  });

  test('an unknown flavour is an error and changes nothing', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'theme neon');
    await expect(term(page).locator('.term-row.is-err').last()).toHaveText(
      'theme: neon: unbekannter Flavor (black-metal, latte, frappe, macchiato, mocha)'
    );
    await expect(html(page)).not.toHaveAttribute('data-theme');
    expect(await stored(page)).toBeNull();
  });

  test('a stored value that is no flavour is ignored', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('paulwtf:theme', '"><script>'));
    await openTerminal(page);
    await expect(html(page)).not.toHaveAttribute('data-theme');
    await run(page, 'theme');
    await expect(term(page).locator('.term-row').last()).toHaveText('black-metal');
  });

  test('works when localStorage throws', async ({ page }) => {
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
    await run(page, 'theme frappe');
    await expect(html(page)).toHaveAttribute('data-theme', 'frappe');
    expect(errors).toEqual([]);
  });

  test('help and tab know the command', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'help');
    await expect(term(page)).toContainText('theme <flavor>');
    await expect(term(page)).toContainText('Farbschema wechseln');
    await page.keyboard.type('theme la');
    await page.keyboard.press('Tab');
    await expect(page.locator('.term input')).toHaveValue('theme latte ');
  });

  test('nav theme switcher changes flavor in scroll mode and on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const toggle = page.locator('#theme-toggle');
    const menu = page.locator('#theme-menu');
    await expect(toggle).toBeVisible();
    await expect(menu).toBeHidden();
    await toggle.click();
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-flavor="black-metal"]')).toHaveAttribute('aria-checked', 'true');
    await menu.locator('[data-flavor="mocha"]').click();
    await expect(menu).toBeHidden();
    await expect(html(page)).toHaveAttribute('data-theme', 'mocha');
    expect(await stored(page)).toBe('mocha');
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-theme', 'mocha');
  });

  test('launcher switches flavor directly without opening a terminal', async ({ page }) => {
    await page.goto('/');
    await showLauncher(page, 'frappe');
    await expect(selected(page)).toContainText('theme frappe');
    await page.keyboard.press('Enter');
    await expect(html(page)).toHaveAttribute('data-theme', 'frappe');
    await expect(page.locator('.term')).toHaveCount(0);
  });
});
