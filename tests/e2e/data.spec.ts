import { test, expect } from '@playwright/test';
import { parse } from '../../src/scripts/live/status';
import { showLauncher, textWindow } from './term';

test('snow depth parses to a number, or null when the API does not send it', () => {
  const snow = (extra: object) => parse({ weather: { temp_c: -2, code: 71, wind_kmh: 5, ...extra } }).weather?.snow_cm;
  expect(snow({ snow_cm: 12 })).toBe(12);
  expect(snow({})).toBeNull();
  expect(snow({ snow_cm: 'deep' })).toBeNull();
});

test('repos and the github contact live under paul-wtf', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  expect(html.includes('github.com/SpotifyNutzeer')).toBe(false);

  await page.goto('/');
  for (const repo of ['linkhop', 'tidalwave', 'studyrun', 'luna-plugins', 'streamcontroller-tidal', 'nixos']) {
    await expect(page.locator('#projects')).toContainText(`github.com/paul-wtf/${repo}`);
  }
  await expect(page.locator('#contact a[href="https://github.com/paul-wtf"]')).toContainText('paul-wtf');
});

test('projects with live urls link both live site and github repo', async ({ page }) => {
  await page.goto('/');
  for (const [name, live, repo] of [
    ['linkhop', 'https://linkhop.paul.wtf', 'https://github.com/paul-wtf/linkhop'],
    ['tidalwave', 'https://tidalwave.paul.wtf', 'https://github.com/paul-wtf/tidalwave'],
    ['studyrun', 'https://studyrun.paul.wtf', 'https://github.com/paul-wtf/studyrun'],
  ]) {
    const card = page.locator('#projects .pcard', { hasText: name }).first();
    await expect(card.locator('a.primary-link')).toHaveAttribute('href', live);
    await expect(card.locator('a.repo')).toHaveAttribute('href', repo);
  }
});

test('tools list Neovim as the editor', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#tools')).toContainText('Neovim');
  await expect(page.locator('#tools')).not.toContainText(/\bVim\b/);
});

test('the rodecaster bridge carries its current name and targets', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('#projects .pcard', { hasText: 'rodecaster-volume-bridge' });
  await expect(card).toHaveAttribute('href', 'https://github.com/paul-wtf/rodecaster-volume-bridge');
  await expect(card).toContainText('Spotify');
  await expect(card).toContainText('Tidal');
  await expect(page.locator('#projects')).not.toContainText('rodecaster-tidal-bridge');
});

test('tidalwave mentions the insights page', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('#projects .pcard', { hasText: 'tidalwave' }).first();
  for (const word of ['Insights', 'Streaks', 'Rekorde', 'Heatmap', 'Entdeckungen', 'An diesem Tag']) {
    await expect(card).toContainText(word);
  }
});

test.describe('project meta from the build', () => {
  test('release tag and last commit show on the card', async ({ page }) => {
    await page.goto('/');
    const meta = page.locator('#projects .pcard', { hasText: 'linkhop' }).first().locator('.meta');
    await expect(meta).toContainText('v9.9.9');
    await expect(meta).toContainText('letzter Commit 17.09.2026');
    await expect(meta.locator('time')).toHaveAttribute('datetime', '2026-09-17T17:20:54Z');
  });

  test('a project without a release only shows the commit date, in Berlin time', async ({ page }) => {
    await page.goto('/');
    const meta = page.locator('#projects .pcard', { hasText: 'tidalwave' }).first().locator('.meta');
    await expect(meta).toHaveText('letzter Commit 07.11.2026');
  });

  test('a project without data renders no meta element', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#projects .pcard')).toHaveCount(7);
    await expect(page.locator('#projects .pcard .meta')).toHaveCount(2);
    await expect(page.locator('#projects .pcard', { hasText: 'System-Setup' }).locator('.meta')).toHaveCount(0);
  });

  test('live /api/github refreshes repo meta and changelog', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/github', (route) =>
      route.fulfill({
        json: {
          repos: {
            linkhop: { release: 'v10.0.0', last_commit: '2026-12-01T10:00:00Z' },
            studyrun: { release: 'v0.1.0', last_commit: '2026-12-01T11:00:00Z' },
          },
          changelog: [
            {
              tag: 'v10.0.0',
              base: 'v9.3.0',
              date: '2026-12-01T12:00:00Z',
              changes: [{ type: 'feat', scope: 'api', subject: 'live github cache' }],
            },
          ],
          generated_at: '2026-12-01T12:00:00Z',
        },
      })
    );
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/');
    const linkhop = page.locator('#projects .pcard', { hasText: 'linkhop' }).first().locator('.meta');
    await expect(linkhop).toHaveText('v10.0.0 · letzter Commit 01.12.2026');
    const studyrun = page.locator('#projects .pcard', { hasText: 'studyrun' }).first().locator('.meta');
    await expect(studyrun).toHaveText('v0.1.0 · letzter Commit 01.12.2026');

    await showLauncher(page, 'changelog');
    await page.keyboard.press('Enter');
    await expect(textWindow(page).locator('.release .tag')).toHaveText(['v10.0.0']);
    await expect(textWindow(page).locator('.release .subject')).toHaveText(['live github cache']);
  });

  test('live releases reach a changelog that is already open', async ({ page }) => {
    let answer = () => {};
    const asked = new Promise<void>((done) => (answer = done));
    await page.route('**/api/github', async (route) => {
      await asked;
      await route.fulfill({
        json: {
          repos: {},
          changelog: [{ tag: 'v10.0.0', base: 'v9.3.0', date: '2026-12-01T12:00:00Z', changes: [] }],
          generated_at: '2026-12-01T12:00:00Z',
        },
      });
    });
    await page.goto('/');
    await showLauncher(page, 'changelog');
    await page.keyboard.press('Enter');
    const tags = textWindow(page).locator('.release .tag');
    await expect(tags).toHaveText(['v9.3.0', 'v9.2.1', 'v9.2.0']);
    answer();
    await expect(tags).toHaveText(['v10.0.0']);
  });
});
