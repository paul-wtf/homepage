import { test, expect, type Page } from '@playwright/test';
import { expectAt, launcher, mockStatus, options, prepare, selected, showLauncher, textWindow } from './term';
import { rank, score } from '../../src/scripts/site/fuzzy';

test.use({ viewport: { width: 1400, height: 900 } });

const field = (page: Page) => page.locator('[data-launcher] input');

async function open(page: Page) {
  await page.goto('/');
  await showLauncher(page);
}

test.describe('fuzzy search', () => {
  test('matches letters in order, whatever the case', () => {
    expect(score('lnkhp', 'linkhop')).not.toBeNull();
    expect(score('LINK', 'linkhop')).not.toBeNull();
    expect(score('hopl', 'linkhop')).toBeNull();
    expect(score('', 'linkhop')).toBe(0);
  });

  test('ignores diacritics and needs every word', () => {
    expect(score('uber', 'über mich')).not.toBeNull();
    expect(score('mich über', 'über mich')).not.toBeNull();
    expect(score('über dich', 'über mich')).toBeNull();
  });

  test('letters far apart do not count as a match', () => {
    expect(score('tid', 'uptime Laufzeit des Servers')).toBeNull();
    expect(score('tid', 'Katzen ~/sidefacts/katzen')).toBeNull();
    expect(score('acb', 'a nothing here acxb')).not.toBeNull();
    expect(score('prj', '2 projekte')).not.toBeNull();
  });

  test('ranks a prefix above a scattered match and keeps the order of ties', () => {
    const items = ['streamcontroller-tidal', 'tidalwave', 'fastfetch', 'tools'];
    expect(rank('ti', items, (s) => s)[0]).toBe('tidalwave');
    expect(rank('cat', ['Cats ~/sidefacts/cats', 'cat <file> print a file'], (s) => s)[0]).toBe('cat <file> print a file');
    expect(rank('', items, (s) => s)).toEqual(items);
    expect(rank('xyz', items, (s) => s)).toEqual([]);
  });
});

test.describe('launcher', () => {
  test.beforeEach(async ({ page }) => {
    await prepare(page);
    await mockStatus(page);
  });

  test('opens centred with the rofi measures', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('dialog', { name: 'Launcher' })).toBeVisible();
    const box = page.locator('[data-launcher] .launcher-box');
    const r = await box.evaluate((e) => {
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    });
    expect(r.w).toBe(600);
    expect(r.x + r.w / 2).toBeCloseTo(700, 0);
    expect(r.y + r.h / 2).toBeCloseTo(450, 0);
    await expect(box).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(box).toHaveCSS('border-radius', '20px');
    await expect(box).toHaveCSS('border-top-width', '0px');
    await expect(selected(page)).toHaveCount(1);
    await expect(selected(page)).toHaveCSS('background-color', 'rgb(193, 193, 193)');
    await expect(selected(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
    await expect(launcher(page)).toHaveCSS('animation-name', 'none');
  });

  test('lists places, projects, windows, contacts, themes, commands and the lock', async ({ page }) => {
    await open(page);
    for (const text of [
      '0 startort',
      '1 über michort',
      '5 homelabort',
      '6 kontaktort',
      'linkhop~/projekte/linkhopprojekt',
      'studyrun~/projekte/studyrunprojekt',
      'Heute gelernt~/tilfenster',
      'Changelog~/tools/changelogfenster',
      'Eddy~/sidefacts/katzen/eddyfenster',
      'Tastenkürzel~/keybindsfenster',
      'GitHub~/kontakt/githubkontakt',
      'theme black-metalBathorytheme',
      'theme latteCatppuccintheme',
      'sperrenaktion',
    ]) {
      await expect(options(page).filter({ hasText: text })).toHaveCount(1);
    }
    await expect(options(page).filter({ hasText: /^fastfetch/ })).toHaveCount(1);
    await expect(options(page).filter({ hasText: /^(exit|clear|ws|overview|reset)\b/ })).toHaveCount(0);
    await expect(options(page).filter({ hasText: /workspace|desktop/i })).toHaveCount(0);
  });

  test('a fuzzy query finds a project, Enter goes to the projects', async ({ page }) => {
    await open(page);
    await page.keyboard.type('lnkhp');
    await expect(selected(page)).toContainText('linkhop');
    await expect(selected(page)).toContainText('~/projekte/linkhop');
    await page.keyboard.press('Enter');
    await expect(launcher(page)).toBeHidden();
    await expectAt(page, '#projects');
  });

  test('a place entry goes there', async ({ page }) => {
    await open(page);
    await page.keyboard.type('4 side');
    await expect(selected(page)).toContainText('4 sidefacts');
    await page.keyboard.press('Enter');
    await expectAt(page, '#sidefacts');
    await expect(page.locator('#top-nav a[data-section="sidefacts"]')).toHaveAttribute('aria-current', 'true');
  });

  test('a contact entry goes to its tile and focuses it', async ({ page }) => {
    await open(page);
    await page.keyboard.type('youtube');
    await page.keyboard.press('Enter');
    await expect(launcher(page)).toBeHidden();
    const tile = page.locator('#contact a.tile[href*="youtube"]');
    await expect(tile).toBeFocused();
    await expect(tile).toBeInViewport();
  });

  test('a cat opens its photo', async ({ page }) => {
    await open(page);
    await page.keyboard.type('eddy');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Eddy' })).toBeVisible();
    await expect(textWindow(page).locator('img')).toHaveAttribute('alt', 'Katze Eddy');
  });

  test('a command without arguments runs in the terminal', async ({ page }) => {
    await open(page);
    await page.keyboard.type('whoami');
    await expect(selected(page)).toContainText('whoami');
    await page.keyboard.press('Enter');
    await expect(page.locator('.term')).toHaveCount(1);
    await expect(page.locator('.term')).toContainText('paul@paul.wtf ~> whoami');
    await expect(page.locator('.term')).toContainText('Paul Reitmayer');
    await expect(page.locator('.term input')).toBeFocused();

    await page.keyboard.press('Escape');
    await showLauncher(page, 'uptime');
    await page.keyboard.press('Enter');
    await expect(page.locator('.term')).toHaveCount(1);
    await expect(page.locator('.term')).toContainText('up 158 Tage');
  });

  test('a command with an argument waits in the prompt, a typed line runs', async ({ page }) => {
    await open(page);
    await page.keyboard.type('cat');
    await expect(selected(page)).toContainText('cat <datei>');
    await page.keyboard.press('Enter');
    await expect(page.locator('.term input')).toHaveValue('cat ');
    await expect(page.locator('.term input')).toBeFocused();
    await expect(page.locator('.term .term-row.is-err')).toHaveCount(0);

    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await showLauncher(page, 'cat pax');
    await expect(selected(page)).toContainText('cat pax');
    await page.keyboard.press('Enter');
    await expect(page.locator('.term')).toContainText('Polarfuchs');
  });

  test('a typed go line reaches a place', async ({ page }) => {
    await open(page);
    await page.keyboard.type('go kontakt');
    await expect(selected(page)).toHaveText('go kontaktbefehl');
    await page.keyboard.press('Enter');
    await expectAt(page, '#contact');
  });

  test('the action locks the screen', async ({ page }) => {
    await open(page);
    await page.keyboard.type('sperren');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveClass(/is-locked/);
    await expect(launcher(page)).toBeHidden();
    await page.keyboard.press('a');
    await expect(page.locator('html')).not.toHaveClass(/is-locked/);
  });

  test('arrows and Tab move the selection, a click picks an entry', async ({ page }) => {
    await open(page);
    await expect(selected(page)).toContainText('0 start');
    await page.keyboard.press('ArrowDown');
    await expect(selected(page)).toContainText('1 über mich');
    await page.keyboard.press('Tab');
    await expect(selected(page)).toContainText('2 projekte');
    await page.keyboard.press('ArrowUp');
    await expect(selected(page)).toContainText('1 über mich');
    const id = await selected(page).getAttribute('id');
    await expect(field(page)).toHaveAttribute('aria-activedescendant', id!);
    await expect(field(page)).toBeFocused();

    await options(page).filter({ hasText: '4 sidefacts' }).click();
    await expect(launcher(page)).toBeHidden();
    await expectAt(page, '#sidefacts');
  });

  test('Enter without a match does nothing, a reopened launcher starts empty', async ({ page }) => {
    await open(page);
    await page.keyboard.type('zzzz');
    await expect(options(page)).toHaveCount(0);
    await expect(page.locator('[data-launcher] .launcher-empty')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(launcher(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await showLauncher(page);
    await expect(field(page)).toHaveValue('');
    await expect(options(page).first()).toBeVisible();
  });

  test('fits a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    const box = (await page.locator('.launcher-box').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(10);
    expect(box.x + box.width).toBeLessThanOrEqual(310);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(568);
  });
});
