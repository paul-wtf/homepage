import { test, expect, type Page } from '@playwright/test';
import { expectPlace, mockStatus, pane, status, week } from './term';

test.use({ viewport: { width: 1440, height: 900 } });

const html = (page: Page) => page.locator('html');
const text = (page: Page) => page.locator('main').evaluate((e) => (e as HTMLElement).innerText);

const missing = (page: Page, name: string) =>
  page.route(`**/_astro/${name}*.js`, (route) => route.fulfill({ status: 404, body: 'not found' }));

async function expectPlainPage(page: Page) {
  await expect(html(page)).not.toHaveClass(/\bjs\b/);
  await expect(page.locator('button:visible, [role="button"]:visible, [role="tablist"]:visible')).toHaveCount(0);
  await expect(page.locator('#til')).toBeVisible();
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => (await page.locator('#start').boundingBox())!.y).toBeLessThan(-300);
}

for (const path of ['/', '/en']) {
  test(`${path} without its main module shows what it shows without JavaScript`, async ({ page, browser }) => {
    const plain = await browser.newPage({ javaScriptEnabled: false, viewport: page.viewportSize() });
    await plain.goto(path);
    const wanted = await text(plain);
    await plain.close();
    expect(wanted).toContain('Discord');

    await page.route('**/api/**', (route) => route.fulfill({ status: 503 }));
    await missing(page, 'Overlays');
    await page.goto(path);
    await expectPlainPage(page);
    expect(await text(page)).toBe(wanted);
  });
}

test('a file that the main module imports counts too', async ({ page }) => {
  await missing(page, 'cluster');
  await page.goto('/');
  await expectPlainPage(page);
});

test('the music shows too once there is a week', async ({ page }) => {
  await mockStatus(page, status({ week: week() }));
  await missing(page, 'Overlays');
  await page.goto('/');
  await expect(pane(page, 'music')).toBeVisible();
  await expect(pane(page, 'music')).toContainText('Songs für Liam');
});

for (const name of ['Nav', 'Layout']) {
  test(`without the module of ${name} the page still leads from place to place`, async ({ page }) => {
    await missing(page, name);
    await page.goto('/');
    await expect(page.locator('.panes[data-ready]')).toHaveCount(3);
    await expect(html(page)).toHaveClass(/\bjs\b/);
    await page.keyboard.press('3');
    await expectPlace(page, 3);
    await expect(pane(page, 'hardware')).toBeVisible();
    await expect(pane(page, 'tools')).toBeHidden();
    await expect(page.locator('#setup [role="tablist"]')).toBeVisible();
  });
}
