import { test, expect, type Page } from '@playwright/test';
import { PANES, PLACES } from '../../src/data/places';
import { projects } from '../../src/data/projects';
import { pane, project } from './term';

test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });

const inPage = async (page: Page, selector: string) => {
  const box = await page.locator(selector).boundingBox();
  return box !== null && box.height > 0;
};

for (const { path, til, changes, cat } of [
  { path: '/', til: 'Heute gelernt', changes: 'Änderungen an paul.wtf', cat: 'Eine kleine Kuschelprinzessin.' },
  { path: '/en', til: 'Today I learned', changes: 'Changes to paul.wtf', cat: 'A little cuddle princess.' },
]) {
  test.describe(`${path} without javascript`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(path);
    });

    test('shows every place, pane and project', async ({ page }) => {
      for (const id of PLACES) expect(await inPage(page, `#${id}`), id).toBe(true);
      for (const name of [...PANES.setup, 'car', 'pax', 'cats']) await expect(pane(page, name), name).toBeVisible();
      await expect(pane(page, 'cats')).toContainText(cat);
      await expect(pane(page, 'music')).toBeHidden();
      for (const { name } of projects) {
        await expect(project(page, name).locator('h3')).toHaveText(name);
        await expect(project(page, name).locator('h3')).toBeVisible();
      }
      await expect(page.locator('#homelab')).toContainText('Ryzen 9 7950X3D');
      const tops = await page.$$eval('[data-project-pane], [data-pane]:not([hidden])', (els) =>
        els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom])
      );
      for (let i = 1; i < tops.length; i++) expect(tops[i][0]).toBeGreaterThanOrEqual(tops[i - 1][1]);
    });

    test('shows TIL and the changelog after the contact place', async ({ page }) => {
      await expect(page.locator('#til h3')).toHaveText(til);
      await expect(page.locator('#til .til > li')).toHaveCount(3);
      await expect(page.locator('#til a[href="/til.xml"]')).toBeVisible();
      await expect(page.locator('#changelog h3')).toHaveText(changes);
      await expect(page.locator('#changelog .release')).toHaveCount(3);
      for (const id of ['til', 'changelog', 'keys']) await expect(page.locator(`#${id}`)).toBeVisible();
      const contact = (await page.locator('#contact').boundingBox())!;
      expect((await page.locator('#til').boundingBox())!.y).toBeGreaterThanOrEqual(contact.y + contact.height);
    });

    test('has no tab row and no dead button', async ({ page }) => {
      for (const list of await page.locator('[role="tablist"]').all()) await expect(list).toBeHidden();
      await expect(page.locator('button:visible, [role="button"]:visible')).toHaveCount(0);
      await expect(page.locator('#contact')).toContainText('paul.wtf');
      await expect(page.locator('#contact')).toContainText('01E8 E083 5EEF');
      await expect(page.locator('#contact .mail')).toBeHidden();
    });

    test('the language switch leads to the other page', async ({ page }) => {
      const other = path === '/' ? '/en' : '/';
      await page.locator('#top-nav .langs a').click();
      await expect(page).toHaveURL(new RegExp(`4322${other}$`));
    });

    test('scrolls like any page, without a window that scrolls inside', async ({ page }) => {
      await page.mouse.move(700, 500);
      await page.mouse.wheel(0, 700);
      await expect.poll(async () => (await page.locator('#start').boundingBox())!.y).toBeLessThan(-300);
      const inner = await page.$$eval('[data-win], #til, #changelog', (els) => els.map((e) => e.scrollHeight - e.clientHeight));
      expect(Math.max(...inner)).toBeLessThanOrEqual(0);
      for (const href of ['#til', '#changelog']) {
        await page.locator(`main a[href="${href}"]`).click();
        await expect(page.locator(href)).toBeInViewport();
      }
    });
  });
}
