import { test, expect, type Page } from '@playwright/test';
import { PANES } from '../../src/data/places';
import { projects } from '../../src/data/projects';
import { expectPlace, mockStatus, pane, project, status, tab, week } from './term';

test.use({ viewport: { width: 1440, height: 900 } });

async function open(page: Page, body: unknown = status({ week: week() })) {
  await mockStatus(page, body);
  await page.goto('/');
  await expect(page.locator('[data-live="server"]')).toBeVisible();
  await page.keyboard.press('3');
  await expectPlace(page, 3);
}

/** What a browser does before it prints. */
async function toPaper(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
}

const inside = (page: Page) =>
  page.$$eval('[data-pane], [data-project-pane]', (els) =>
    els.filter((e) => e.firstElementChild?.checkVisibility()).map((e) => {
      const { top, bottom } = e.getBoundingClientRect();
      return { name: (e as HTMLElement).dataset.pane ?? (e as HTMLElement).dataset.projectPane!, top, bottom };
    })
  );

test('paper shows every pane and project below each other, and the screen the chosen ones after it', async ({ page }) => {
  await open(page);
  await toPaper(page);
  const panes = await inside(page);
  expect(panes.map(({ name }) => name)).toEqual([...projects.map(({ name }) => name), ...PANES.setup, ...PANES.sidefacts]);
  for (const [i, { name, top, bottom }] of panes.entries()) {
    expect(bottom - top, name).toBeGreaterThan(60);
    if (i) expect(top, name).toBeGreaterThanOrEqual(panes[i - 1].bottom);
  }
  await page.emulateMedia({ media: null });
  expect((await inside(page)).map(({ name }) => name)).toEqual([projects[0].name, 'hardware', 'car']);
  await expect(tab(page, 'tools')).toBeVisible();
});

test('without a week there is no empty music pane on paper', async ({ page }) => {
  await open(page, status());
  await toPaper(page);
  await expect(pane(page, 'cats').locator('h3').first()).toBeVisible();
  await expect(pane(page, 'music')).toBeHidden();
});

test('no control that does nothing on paper', async ({ page }) => {
  await open(page);
  await page.locator('[data-live="weather"]').click();
  await toPaper(page);
  await expect(page.locator('.tabs, .houses, .next').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('button:visible')).toHaveCount(1);
  await expect(page.locator('button:visible')).toContainText('Discord');
  await expect(page.locator('#contact .mail')).toContainText('@');
});

test('the notes and the changelog follow the contacts, also when one of them is open', async ({ page }) => {
  await open(page);
  await page.goto('/#til');
  await expect(page.locator('[data-text-window]')).toBeVisible();
  await toPaper(page);
  await expect(page.locator('[data-text-window]')).toBeHidden();
  await expect(page.locator('#keys')).toBeHidden();
  const contact = (await page.locator('#contact').boundingBox())!;
  const til = (await page.locator('#til').boundingBox())!;
  const changelog = (await page.locator('#changelog').boundingBox())!;
  expect(til.y).toBeGreaterThanOrEqual(contact.y + contact.height);
  expect(changelog.y).toBeGreaterThanOrEqual(til.y + til.height);
  await expect(page.locator('#til .til > li')).toHaveCount(3);
  await expect(page.locator('#changelog .release').last()).toBeVisible();
  await expect(project(page, projects[0].name)).toBeVisible();
});
