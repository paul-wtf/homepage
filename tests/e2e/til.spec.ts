import { test, expect, type Page } from '@playwright/test';
import { openTerminal, prepare, run, selected, showLauncher, textWindow } from './term';

test.use({ viewport: { width: 1400, height: 900 } });

async function openTil(page: Page, path: string, query: string) {
  await page.goto(path);
  await showLauncher(page, query);
  await expect(selected(page)).toContainText('~/til');
  await page.keyboard.press('Enter');
  await expect(textWindow(page)).toBeVisible();
}

test.describe('TIL window', () => {
  test.beforeEach(async ({ page }) => prepare(page));

  test('opens from the launcher, newest first', async ({ page }) => {
    await openTil(page, '/', 'heute gelernt');
    const w = textWindow(page);
    await expect(w).toHaveAttribute('aria-label', 'Heute gelernt');
    await expect(w.locator('.path')).toHaveText('~/til');
    await expect(w.locator('h3')).toHaveText('Heute gelernt');
    const items = w.locator('.til > li');
    await expect(items.locator('time')).toHaveText(['11.11.2026', '03.11.2026', '01.10.2026']);
    await expect(items.nth(0).locator('p')).toHaveText('Fixture-Eintrag auf Deutsch mit fett und einem Link.');
    await expect(items.nth(0).locator('p strong')).toHaveText('fett');
    await expect(items.nth(0).locator('p a')).toHaveAttribute('href', 'https://example.org/de');
    await expect(items.nth(0).locator('a.source')).toHaveText('example.org ↗');
    await expect(items.nth(0).locator('a.source')).toHaveAttribute('href', 'https://www.example.org/source');
    await expect(items.nth(1).locator('p')).toHaveText('Fixture entry in English only, with inline code.');
    await expect(items.nth(1).locator('p code')).toHaveText('inline code');
    await expect(items.nth(1).locator('a.source')).toHaveCount(0);
    await expect(items.nth(2).locator('p')).toHaveText('Fixture entry with <b>markup</b> that stays text.');
    await expect(items.nth(2).locator('p b')).toHaveCount(0);
  });

  test('the terminal prints it with til', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'til');
    const rows = page.locator('.term .term-row');
    await expect(rows.filter({ hasText: /^11\.11\.2026 {2}Fixture-Eintrag auf Deutsch mit fett und einem Link\.$/ })).toHaveCount(1);
    await expect(rows.filter({ hasText: /^ {12}https:\/\/www\.example\.org\/source$/ })).toHaveCount(1);
    await expect(rows.filter({ hasText: /^03\.11\.2026 {2}Fixture entry in English only, with inline code\.$/ })).toHaveCount(1);
  });

  test('english', async ({ page }) => {
    await openTil(page, '/en', 'today i learned');
    const w = textWindow(page);
    await expect(w).toHaveAttribute('aria-label', 'Today I learned');
    await expect(w.locator('.path')).toHaveText('~/til');
    await expect(w.locator('.til > li time')).toHaveText(['2026-11-11', '2026-11-03', '2026-10-01']);
    await expect(w.locator('.til > li').nth(0).locator('p')).toHaveText('Fixture entry in English with bold and a link.');
  });

  test('til.xml serves an RSS feed and scroll mode shows TIL entries', async ({ page, request }) => {
    const res = await request.get('/til.xml');
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('Fixture-Eintrag auf Deutsch');

    await page.goto('/');
    await expect(page.locator('#til .til-list > li')).toHaveCount(3);
    await expect(page.locator('head link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute(
      'href',
      '/til.xml'
    );
  });
});
