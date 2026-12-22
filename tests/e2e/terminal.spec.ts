import { test, expect } from '@playwright/test';
import { openTerminal, prepare, run } from './term';

test.use({ viewport: { width: 1400, height: 900 } });

test.describe('terminal', () => {
  test.beforeEach(async ({ page }) => prepare(page));

  test('help lists commands', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'help');
    await expect(page.locator('.term')).toContainText('whoami');
    await expect(page.locator('.term')).toContainText('fastfetch');
  });

  test('cat kontakt prints contacts', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'cat kontakt');
    await expect(page.locator('.term')).toContainText('paul-wtf');
    await expect(page.locator('.term')).toContainText('paul.wtf');
  });

  test('unknown command', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'foo');
    await expect(page.locator('.term')).toContainText('fish: Unknown command: foo');
  });

  test('sudo', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'sudo rm -rf /');
    await expect(page.locator('.term')).toContainText(
      'paul is not in the sudoers file. This incident will be reported.'
    );
  });

  test('html input stays text', async ({ page }) => {
    await openTerminal(page);
    await run(page, '<img src=x onerror=window.pwned=1>');
    await expect(page.locator('.term')).toContainText('fish: Unknown command: <img');
    await expect(page.locator('.term img')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
  });

  test('live commands say so when no data is available', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'weather');
    await expect(page.locator('.term')).toContainText('nicht verfügbar');
  });

  test('fastfetch prints the tools data', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'fastfetch');
    await expect(page.locator('.term')).toContainText('Hyprland');
    await expect(page.locator('.term')).toContainText('paul@paul.wtf');
  });
});
