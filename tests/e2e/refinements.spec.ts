import { test, expect } from '@playwright/test';
import { tab } from './term';

test('two-line name', async ({ page }) => {
  await page.goto('/');
  const em = page.locator('#start h1 em');
  expect(await em.evaluate((e) => getComputedStyle(e).display)).toBe('block');
});

test('labels are not teal', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('paulwtf:theme', 'mocha'));
  await page.goto('/');
  const teal = 'rgb(148, 226, 213)';
  for (const sel of ['.win .path', '#tools dt', '#hardware .cat-label']) {
    expect(await page.locator(sel).first().evaluate((e) => getComputedStyle(e).color)).not.toBe(teal);
  }
});

test('fastfetch shows the NixOS logo', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'tools').click();
  await expect(page.locator('#tools pre.logo')).toBeVisible();
});
