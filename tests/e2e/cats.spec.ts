import { test, expect, type Page } from '@playwright/test';
import { openTerminal, prepare, run, showTerminal, textWindow } from './term';

test.use({ viewport: { width: 1400, height: 900 } });

const term = (page: Page) => page.locator('.term');
const input = (page: Page) => page.locator('.term input');

test.describe('cat <katze>', () => {
  test.beforeEach(async ({ page }) => {
    await prepare(page);
  });

  test('ls lists the cats in katzen/', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'ls');
    await expect(term(page).locator('.term-row').last()).toContainText('katzen/');
    await run(page, 'ls katzen');
    await expect(term(page).locator('.term-row').last()).toHaveText('eddy  lily  lucky  jessy');
    await run(page, 'ls keller');
    await expect(term(page).locator('.term-row.is-err').last()).toHaveText(
      "ls: cannot access 'keller': No such file or directory"
    );
  });

  test('cat eddy prints his line and opens his photo', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'cat eddy');
    await expect(term(page)).toContainText('Eddy: Liebenswert, aber stur. Bekommt immer was er will.');
    const win = textWindow(page);
    await expect(win).toBeVisible();
    await expect(win).toHaveAttribute('aria-label', 'Eddy');
    await expect(win.locator('.path')).toHaveText('~/sidefacts/katzen/eddy');
    const img = win.locator('img');
    await expect(img).toHaveAttribute('alt', 'Katze Eddy');
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(win).toBeHidden();
    await expect(input(page)).toBeFocused();
  });

  test('the whole photo fits on the screen', async ({ page }) => {
    for (const [width, height] of [
      [1400, 900],
      [1400, 500],
      [390, 844],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height });
      await openTerminal(page);
      for (const name of ['eddy', 'jessy']) {
        await run(page, `cat ${name}`);
        const img = textWindow(page).locator('img');
        await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
        const box = (await textWindow(page).locator('.overlay-window').boundingBox())!;
        expect(box.x, `${name} at ${width}x${height}`).toBeGreaterThanOrEqual(10);
        expect(box.x + box.width).toBeLessThanOrEqual(width - 10);
        const { scroll, client } = await textWindow(page)
          .locator('.overlay-window')
          .evaluate((e) => ({ scroll: e.scrollHeight, client: e.clientHeight }));
        expect(scroll, `${name} at ${width}x${height}`).toBeLessThanOrEqual(client);
        const ratio = await img.evaluate((i: HTMLImageElement) => i.width / i.height / (i.naturalWidth / i.naturalHeight));
        expect(ratio).toBeCloseTo(1, 1);
        await page.keyboard.press('Escape');
      }
    }
  });

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    test(`the photo window has its final size before the photo has loaded at ${width}x${height}`, async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/_astro\/eddy\./, async (route) => {
        await held;
        await route.continue();
      });
      await page.setViewportSize({ width, height });
      await openTerminal(page);
      await run(page, 'cat eddy');
      const win = textWindow(page).locator('.overlay-window');
      const img = win.locator('img');
      const loaded = () => img.evaluate((i: HTMLImageElement) => i.naturalWidth > 0);
      await expect(win).toBeVisible();
      expect(await loaded()).toBe(false);
      const early = (await win.boundingBox())!;
      expect((await img.boundingBox())!.width).toBeGreaterThan(Math.min(width / 2, 600));
      release();
      await expect.poll(loaded).toBe(true);
      expect(await win.boundingBox()).toEqual(early);
    });
  }

  test('path, upper case and a second call', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'cat katzen/lily');
    await expect(term(page)).toContainText('Lily: Eine kleine Kuschelprinzessin.');
    await expect(page.getByRole('dialog', { name: 'Lily' })).toBeVisible();
    await page.keyboard.press('Escape');
    await run(page, 'cat Jessy');
    await expect(term(page)).toContainText('Jessy: Schläft mehr als sie wach ist.');
    await expect(page.getByRole('dialog', { name: 'Jessy' })).toBeVisible();
    await expect(textWindow(page).locator('img')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await run(page, 'cat lily');
    await expect(page.getByRole('dialog', { name: 'Lily' })).toBeVisible();
    await page.keyboard.press('Escape');
    await run(page, 'cat katzen');
    await expect(term(page).locator('.term-row.is-err').last()).toHaveText('cat: katzen: Is a directory');
  });

  test('tab completes cats', async ({ page }) => {
    await openTerminal(page);
    await page.keyboard.type('cat e');
    await page.keyboard.press('Tab');
    await expect(input(page)).toHaveValue('cat eddy ');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('cat ka');
    await page.keyboard.press('Tab');
    await expect(input(page)).toHaveValue('cat katzen/');
    await page.keyboard.type('je');
    await page.keyboard.press('Tab');
    await expect(input(page)).toHaveValue('cat katzen/jessy ');
  });

  test('every cat photo is on the scroll page too', async ({ page }) => {
    await page.goto('/');
    for (const name of ['Eddy', 'Lily', 'Lucky', 'Jessy']) {
      await expect(page.locator(`#sidefacts img[alt="Katze ${name}"]`)).toHaveCount(1);
      await expect(page.locator(`template[data-text="cat:${name.toLowerCase()}"]`)).toHaveCount(1);
    }
  });

  test('the prompt works again after a photo was closed with a click', async ({ page }) => {
    await page.goto('/');
    await showTerminal(page);
    await run(page, 'cat lucky');
    await expect(textWindow(page)).toBeVisible();
    await page.mouse.click(60, 450);
    await expect(textWindow(page)).toBeHidden();
    await run(page, 'whoami');
    await expect(term(page)).toContainText('paul@paul.wtf ~> whoami');

    await run(page, 'cat lucky');
    await textWindow(page).locator('img').click();
    await page.keyboard.press('Escape');
    await expect(textWindow(page)).toBeHidden();
    await run(page, 'uptime');
    await expect(term(page)).toContainText('paul@paul.wtf ~> uptime');
  });
});
