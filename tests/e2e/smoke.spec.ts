import { test, expect } from '@playwright/test';

test('home renders name and six places in the bar', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('Reitmayer');
  await expect(page.locator('#start .tagline')).toHaveText('Elektrotechniker am Erdgasspeicher Bierwang. Software-Engineering als Hobby.');
  await expect(page.locator('#top-nav a[data-section]')).toHaveCount(6);
});
