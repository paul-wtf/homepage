import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { PANES, PLACES } from '../../src/data/places';
import { projects } from '../../src/data/projects';
import { FLAVORS } from '../../src/scripts/theme';
import { PREVIEW_PRESETS, WALLPAPER_PREVIEW_EVENT } from '../../src/scripts/wallpaper/scene';
import {
  cluster,
  expectAt,
  house,
  mockStatus,
  node,
  openTerminal,
  options,
  pane,
  prepare,
  project,
  run,
  selected,
  showLauncher,
  status,
  tab,
  textWindow,
  week,
} from './term';

test.use({ viewport: { width: 1440, height: 900 } });

const NAMES = projects.map((p) => p.name);
const MAIL = 'paul.reitmayer@paul.wtf';

const barLink = (page: Page, id: string) => page.locator(`#top-nav a[data-section="${id}"]`);
const next = (page: Page) => page.getByRole('button', { name: /^(nächstes Haus|next house)$/ });

test.beforeEach(async ({ page }) => prepare(page));

test.describe('places', () => {
  test('the seven places come in order', async ({ page }) => {
    await page.goto('/');
    const found = await page.$$eval('main > section[data-place]', (els) =>
      els.map((e) => [e.id, (e as HTMLElement).dataset.place])
    );
    expect(found).toEqual(PLACES.map((id, i) => [id, String(i)]));
    await expect(page.locator('[data-win]')).toHaveCount(5);
    await expect(page.locator(':is(#start, #contact) [data-win]')).toHaveCount(0);
    await expect(page.locator('main h1')).toHaveCount(1);
  });

  for (const { path, names } of [
    { path: '/', names: ['über mich', 'projekte', 'setup', 'sidefacts', 'homelab', 'kontakt'] },
    { path: '/en', names: ['about', 'projects', 'setup', 'sidefacts', 'homelab', 'contact'] },
  ]) {
    test(`the bar of ${path} numbers and names them`, async ({ page }) => {
      await page.goto(path);
      const links = page.locator('#top-nav a[data-section]');
      await expect(links.locator('.num')).toHaveText(['1', '2', '3', '4', '5', '6']);
      await expect(links.locator('.label')).toHaveText(names);
      for (const id of PLACES.slice(1)) {
        await barLink(page, id).click();
        await expectAt(page, `#${id}`);
        await expect(page.locator('#top-nav [aria-current]')).toHaveCount(1);
        await expect(barLink(page, id)).toHaveAttribute('aria-current', 'true');
      }
      await page.locator('#top-nav .brand').click();
      await expectAt(page, '#start');
      await expect(page.locator('#top-nav [aria-current]')).toHaveCount(0);
    });
  }

  test('the window of the current place carries the focus border', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.window.is-focus')).toHaveCount(0);
    await barLink(page, 'setup').click();
    await expect(page.locator('#setup .window.is-focus')).toHaveCount(1);
    await expect(page.locator('.window.is-focus')).toHaveCount(1);
    await expect(page.locator('#setup .window')).toHaveCSS('box-shadow', /^rgb\(148, 226, 213\) 0px 0px 0px 2px/);
    await expect(page.locator('#setup .window')).toHaveCSS('transition-duration', '0s');
    await page.locator('#top-nav .brand').click();
    await expect(page.locator('.window.is-focus')).toHaveCount(0);
  });

  test('each window starts with its path', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-win] > :first-child .path')).toHaveText(['~/über-mich', '~/projekte', '~/setup', '~/sidefacts', '~/homelab']);
    await page.goto('/en');
    await expect(page.locator('[data-win] > :first-child .path')).toHaveText(['~/about', '~/projects', '~/setup', '~/sidefacts', '~/homelab']);
  });
});

test.describe('projects', () => {
  test('every project has a pane, one is visible', async ({ page }) => {
    await page.goto('/');
    const panes = page.locator('#projects [data-project-pane]');
    expect(await panes.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.projectPane))).toEqual(NAMES);
    await expect(project(page, NAMES[0])).toBeVisible();
    for (const name of NAMES.slice(1)) {
      await expect(project(page, name)).toHaveAttribute('hidden', 'until-found');
      await expect(project(page, name).locator('h3')).toBeHidden();
    }
  });

  for (const path of ['/', '/en']) {
    test(`the next button of ${path} goes round and keeps the focus`, async ({ page }) => {
      await page.goto(path);
      await next(page).focus();
      for (const name of [...NAMES.slice(1), NAMES[0]]) {
        await page.keyboard.press('Enter');
        await expect(project(page, name).locator('h3')).toBeVisible();
        await expect(page.locator('#projects [data-project-pane]:not([hidden])')).toHaveCount(1);
        await expect(next(page)).toBeFocused();
      }
    });
  }

  test('the project buttons are visible and pick a project', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#projects [data-house]')).toHaveText(NAMES);
    for (const name of [...NAMES].reverse()) {
      await expect(house(page, name)).toBeVisible();
      await house(page, name).click();
      await expect(project(page, name).locator('h3')).toHaveText(name);
      await expect(page.locator('[data-house][aria-pressed="true"]')).toHaveText([name]);
      await expect(house(page, name)).toBeFocused();
    }
  });

  test('a project says where it lives', async ({ page }) => {
    await page.goto('/');
    for (const { name, repoUrl, liveUrl, stack } of projects) {
      await house(page, name).click();
      const shown = project(page, name);
      await expect(shown.locator(`a.repo[href="${repoUrl}"]`)).toHaveText(repoUrl.replace('https://', ''));
      await expect(shown.locator('a.btn')).toHaveCount(liveUrl ? 1 : 0);
      if (liveUrl) await expect(shown.locator(`a.btn[href="${liveUrl}"]`)).toHaveText(liveUrl.replace('https://', ''));
      await expect(shown.locator('.live')).toHaveCount(liveUrl ? 1 : 0);
      await expect(shown.locator('.stack li')).toHaveText(stack);
      for (const link of await shown.locator('a').all()) {
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener/);
      }
    }
  });
});

test.describe('tabs', () => {
  test('follow the ARIA pattern', async ({ page }) => {
    await page.goto('/');
    for (const place of ['setup', 'sidefacts'] as const) {
      const list = page.locator(`#${place}`).getByRole('tablist');
      await expect(list).toHaveAttribute('aria-label', /\S/);
      const tabs = list.getByRole('tab');
      const names = PANES[place].filter((name) => name !== 'music');
      await expect(tabs).toHaveCount(names.length);

      const expectActive = async (index: number) => {
        for (const [i, name] of names.entries()) {
          await expect(tabs.nth(i)).toHaveAttribute('aria-selected', String(i === index));
          await expect(tabs.nth(i)).toHaveAttribute('tabindex', i === index ? '0' : '-1');
          const id = (await tabs.nth(i).getAttribute('aria-controls'))!;
          const panel = page.locator(`[id="${id}"]`);
          await expect(panel).toHaveAttribute('data-pane', name);
          await expect(panel).toHaveAttribute('role', 'tabpanel');
          await expect(panel).toHaveAttribute('aria-labelledby', (await tabs.nth(i).getAttribute('id'))!);
          if (i === index) await expect(panel).not.toHaveAttribute('hidden');
          else await expect(panel).toHaveAttribute('hidden', 'until-found');
        }
      };
      await expectActive(0);
      await tabs.first().focus();
      await page.keyboard.press('ArrowRight');
      await expect(tabs.nth(1)).toBeFocused();
      await expectActive(1);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await expect(tabs.last()).toBeFocused();
      await expectActive(names.length - 1);
      await page.keyboard.press('ArrowRight');
      await expectActive(0);
      await page.keyboard.press('End');
      await expectActive(names.length - 1);
      await page.keyboard.press('Home');
      await expectActive(0);
      await tabs.last().click();
      await expectActive(names.length - 1);
    }
  });

  test('carry the names of both languages', async ({ page }) => {
    await mockStatus(page, status({ week: week() }));
    for (const [path, names] of [
      ['/', ['hardware', 'tools', 'auto', 'pax', 'katzen', 'musik']],
      ['/en', ['hardware', 'tools', 'car', 'pax', 'cats', 'music']],
    ] as const) {
      await page.goto(path);
      await expect(page.locator('main [role="tab"]:visible')).toHaveText([...names]);
    }
  });

  for (const [width, height] of [[1440, 900], [390, 844]]) {
    test(`stay under the pointer when the pane changes its height at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      for (const [place, controls] of [
        ['setup', '[role="tab"]:visible'],
        ['sidefacts', '[role="tab"]:visible'],
        ['projects', '[data-house]'],
      ]) {
        await page.locator(`#${place}`).evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
        const first = page.locator(`#${place} ${controls}`).first();
        const before = (await first.boundingBox())!.y;
        for (const control of await page.locator(`#${place} ${controls}`).all()) {
          await control.click();
          expect((await first.boundingBox())!.y, `${place}: ${await control.textContent()}`).toBeCloseTo(before, 0);
        }
      }
    });
  }

  for (const [width, height] of [[1440, 900], [390, 844], [320, 640]]) {
    test(`the next button clicks through all projects without moving at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await page.locator('#projects').evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
      const button = (await next(page).boundingBox())!;
      const path = (await page.locator('#projects .path').boundingBox())!;
      const win = (await page.locator('#projects [data-win]').boundingBox())!;
      expect(Math.abs(button.y + button.height / 2 - path.y - path.height / 2)).toBeLessThan(2);
      expect(button.x).toBeGreaterThanOrEqual(path.x + path.width);
      expect(win.x + win.width - button.x - button.width).toBeLessThan(24);
      expect(win.x + win.width - button.x - button.width).toBeGreaterThan(10);
      for (const name of [...NAMES.slice(1), NAMES[0]]) {
        await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
        await expect(project(page, name).locator('h3')).toBeVisible();
        expect(await next(page).boundingBox()).toEqual(button);
      }
    });
  }

  test('a match of the page search selects its pane', async ({ page }) => {
    await page.goto('/');
    await expect(pane(page, 'cats')).toHaveAttribute('hidden', 'until-found');
    await pane(page, 'cats').dispatchEvent('beforematch');
    await expect(tab(page, 'katzen')).toHaveAttribute('aria-selected', 'true');
    await expect(pane(page, 'cats')).toContainText('Eine kleine Kuschelprinzessin.');
    await expect(pane(page, 'car')).toHaveAttribute('hidden', 'until-found');

    await project(page, 'studyrun').dispatchEvent('beforematch');
    await expect(house(page, 'studyrun')).toHaveAttribute('aria-pressed', 'true');
    await expect(project(page, 'studyrun').locator('h3')).toBeVisible();
  });

  test('music comes and goes with the week', async ({ page }) => {
    await page.clock.install();
    let body = status();
    await mockStatus(page);
    await page.route('**/api/status', (route) => route.fulfill({ json: body }));
    await page.goto('/');
    await expect(page.locator('[data-live="server"]')).toBeVisible();
    await expect(tab(page, 'musik')).toHaveCount(0);
    await tab(page, 'auto').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tab(page, 'katzen')).toBeFocused();

    body = status({ week: week() });
    await page.clock.runFor(30_000);
    await expect(tab(page, 'musik')).toBeVisible();
    await expect(tab(page, 'katzen')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(pane(page, 'music')).toContainText('312 Scrobbles');

    body = status({ week: null });
    await page.clock.runFor(30_000);
    await expect(tab(page, 'musik')).toHaveCount(0);
    await expect(tab(page, 'auto')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'auto')).toBeFocused();
    await expect(pane(page, 'car')).toContainText('BMW i4 eDrive35');
    await expect(pane(page, 'music')).toBeHidden();
  });
});

test('music that arrives late does not switch the pane once the visitor has moved on', async ({ page }) => {
  let arrive = () => {};
  const late = new Promise<void>((resolve) => (arrive = resolve));
  await page.route('**/api/status', async (route) => {
    await late;
    await route.fulfill({ json: status({ week: week() }) });
  });
  await page.goto('/#music');
  await expectAt(page, '#sidefacts');
  await page.keyboard.press('1');
  await expectAt(page, '#about');
  await page.keyboard.press('4');
  await expectAt(page, '#sidefacts');
  arrive();
  await expect(tab(page, 'musik')).toBeVisible();
  await expect(tab(page, 'auto')).toHaveAttribute('aria-selected', 'true');
});

test.describe('homelab', () => {
  const live = (page: Page) => page.locator('#homelab :is([data-cluster], [data-server])');

  test('the static text stands alone without data', async ({ page }) => {
    await page.route('**/api/status', (route) => route.abort());
    await page.goto('/');
    await expect(page.locator('#homelab')).toContainText('Hosted bei TubeHosting');
    await expect(page.locator('#homelab .server-lines li')).toHaveCount(5);
    await expect(page.locator('#homelab')).toContainText('4× 16 TB HDD (RAID 10, Bulk-Storage)');
    await expect(live(page)).toHaveCount(2);
    for (const part of await live(page).all()) await expect(part).toBeHidden();
  });

  test('cluster and server load join it with data, each on its own', async ({ page }) => {
    await page.clock.install();
    let body = status({ cluster: cluster() });
    await page.route('**/api/status', (route) => route.fulfill({ json: body }));
    await page.goto('/');
    const server = page.locator('#homelab [data-server]');
    await expect(server.locator('dt')).toHaveText(['load', 'cpu', 'speicher', 'uptime']);
    await expect(server.locator('dd')).toHaveText(['0.42', '7.5%', '38.1%', '158 Tage']);
    await expect(server.locator('svg.spark polyline')).toHaveCount(1);
    await expect(page.locator('#homelab [data-cluster]')).toContainText('node-c');
    await expect(page.locator('#homelab')).toContainText('Hosted bei TubeHosting');

    body = status({ server: { ...status().server, cpu_history: [] } });
    await page.clock.runFor(30_000);
    await expect(page.locator('#homelab [data-cluster]')).toBeHidden();
    await expect(server).toBeVisible();
    await expect(server.locator('svg.spark')).toHaveCount(0);

    body = status({ server: null });
    await page.clock.runFor(30_000);
    await expect(server).toBeHidden();
    await expect(page.locator('#homelab')).toContainText('Hosted bei TubeHosting');
  });
});

test.describe('texts', () => {
  test('about links to TIL and the text window to the feed', async ({ page }) => {
    await page.goto('/');
    const link = page.locator('#about a[href="#til"]');
    await link.click();
    await expect(textWindow(page)).toHaveAttribute('aria-label', 'Heute gelernt');
    await expect(textWindow(page).locator('.til > li')).toHaveCount(3);
    await expect(textWindow(page).locator('a[href="/til.xml"]')).toHaveText('RSS');
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
  });

  test('#til opens the window on load', async ({ page }) => {
    await page.goto('/#til');
    await expect(textWindow(page)).toHaveAttribute('aria-label', 'Heute gelernt');
  });

  test('without entries there is neither a TIL link nor a TIL text', async ({}, testInfo) => {
    test.setTimeout(120_000);
    const out = testInfo.outputPath('site');
    execFileSync('node_modules/.bin/astro', ['build', '--outDir', out], {
      env: {
        ...process.env,
        TIL_FILE: 'tests/fixtures/til-empty.json',
        PROJECT_META_FILE: 'tests/fixtures/project-meta.json',
        CHANGELOG_FILE: 'tests/fixtures/changelog.json',
      },
    });
    const html = readFileSync(`${out}/index.html`, 'utf8');
    rmSync(out, { recursive: true });
    expect(html).toContain('data-text="changelog"');
    expect(html).not.toMatch(/#til\b|data-text="til"|id="til"/);
  });

  test('the tools pane links to the changelog', async ({ page }) => {
    await page.goto('/');
    await tab(page, 'tools').click();
    await pane(page, 'tools').locator('a[href="#changelog"]').click();
    await expect(textWindow(page)).toHaveAttribute('aria-label', 'Changelog');
    await expect(textWindow(page).locator('.release')).toHaveCount(3);
  });

  test('a click for a new tab or window stays with the browser', async ({ page, context }) => {
    await page.goto('/');
    await tab(page, 'tools').click();
    for (const [href, label] of [['#til', 'Heute gelernt'], ['#changelog', 'Changelog']]) {
      const link = page.locator(`main a[href="${href}"]`);
      for (const how of [{ modifiers: ['ControlOrMeta'] }, { modifiers: ['Shift'] }, { button: 'middle' }] as const) {
        const opened = context.waitForEvent('page');
        await link.click(how as Parameters<Locator['click']>[0]);
        const other = await opened;
        await expect(textWindow(other)).toHaveAttribute('aria-label', label);
        await other.close();
        await expect(textWindow(page)).toBeHidden();
      }
    }
  });

  test('the texts after the contact place do not show up in the page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#til, #changelog, #keys')).toHaveCount(3);
    for (const text of await page.locator('#til, #changelog, #keys').all()) await expect(text).toBeHidden();
    await page.locator('#view').evaluate((e) => e.scrollTo(0, e.scrollHeight));
    await expectAt(page, '#contact');
  });
});

test.describe('contact', () => {
  test('puts the address together once the place is reached', async ({ page, request }) => {
    expect(await (await request.get('/')).text()).not.toContain(MAIL);
    await page.goto('/');
    await expect(page.locator('#top-nav .clock')).toHaveText(/^\d\d:\d\d$/);
    expect(await page.content()).not.toContain(MAIL);
    const mail = page.locator('#contact [data-email-text]');
    await expect(mail).toHaveText('(Email anzeigen)');
    await barLink(page, 'contact').click();
    await expect(mail).toHaveText(MAIL);
    await expect(page.locator('#contact .mail')).toHaveAttribute('href', `mailto:${MAIL}`);
  });

  test('has the address at once when the page loads there', async ({ page }) => {
    await page.goto('/#contact');
    await expect(page.locator('#contact [data-email-text]')).toHaveText(MAIL);
  });

  test('Tab reaches the address before the cards', async ({ page }) => {
    await page.goto('/');
    await page.locator('#homelab').evaluate((e) => {
      e.tabIndex = -1;
      e.focus({ preventScroll: true });
    });
    await page.keyboard.press('Tab');
    await expect(page.locator('#contact .mail')).toBeFocused();
    await expect(page.locator('#contact .mail')).toHaveAttribute('href', `mailto:${MAIL}`);
  });

  test('shows all contacts, the address the largest', async ({ page }) => {
    await page.goto('/#contact');
    const shown = (part: string) => page.locator(`#contact .${part}`).filter({ visible: true });
    await expect(shown('label')).toHaveText(['GitHub', 'Discord', 'YouTube', 'GPG']);
    await expect(shown('value')).toHaveText([
      'paul-wtf',
      'paul.wtf',
      '@spotifynutzer',
      '01E8 E083 5EEF 6EB9 294C C853 A866 63FE 8C6B 0713',
    ]);
    const size = await page.locator('#contact .mail').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(size).toBeGreaterThan(60);
  });

  test('the address fits from 320 to 1920px', async ({ page }) => {
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/#contact');
      await expect(page.locator('#contact [data-email-text]')).toHaveText(MAIL);
      const box = (await page.locator('#contact .mail').boundingBox())!;
      expect(box.x + box.width, `address at ${width}px`).toBeLessThanOrEqual(width - 10);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `page at ${width}px`).toBeLessThanOrEqual(width);
    }
  });
});

test.describe('weather line', () => {
  const line = (page: Page) => page.locator('#start [data-weather-line]');

  test('stands on the start of a phone, only with weather', async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 390, height: 844 });
    let body = status();
    await page.route('**/api/status', (route) => route.fulfill({ json: body }));
    await page.goto('/');
    await expect(line(page)).toHaveText('4°, bewölkt, zuhause');
    await expect(line(page)).toBeInViewport();
    expect(await line(page).evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(40);
    body = status({ weather: null });
    await page.clock.runFor(30_000);
    await expect(line(page)).toBeHidden();
  });

  test('is english on the english page, and gone where the bar has the weather', async ({ page }) => {
    await mockStatus(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/en');
    await expect(line(page)).toHaveText('4°, overcast, at home');
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator('[data-live="weather"]')).toBeVisible();
    await expect(line(page)).toBeHidden();
  });
});

test.describe('launcher and terminal know the panes', () => {
  test('panes, the portrait and the week are found', async ({ page }) => {
    await mockStatus(page, status({ week: week() }));
    await page.goto('/');
    await expect(page.locator('[data-live="server"]')).toBeVisible();
    for (const [query, entry, place, shown] of [
      ['workstation', '~/setup/hardware', 'setup', 'hardware'],
      ['tools', '~/setup/tools', 'setup', 'tools'],
      ['bmw', '~/sidefacts/auto', 'sidefacts', 'car'],
      ['pax', '~/sidefacts/pax', 'sidefacts', 'pax'],
      ['katzen', '~/sidefacts/katzen', 'sidefacts', 'cats'],
      ['musik', '~/sidefacts/musik', 'sidefacts', 'music'],
    ]) {
      await showLauncher(page, query);
      await expect(selected(page)).toContainText(entry);
      await page.keyboard.press('Enter');
      await expectAt(page, `#${place}`);
      await expect(pane(page, shown)).not.toHaveAttribute('hidden');
    }
    await showLauncher(page, 'portrat');
    await expect(selected(page)).toContainText('~/über-mich/portrait');
    await page.keyboard.press('Enter');
    await expectAt(page, '#about');
  });

  test('the music pane is listed only with a week, homelab always', async ({ page }) => {
    await page.goto('/');
    await showLauncher(page);
    await expect(options(page).filter({ hasText: '~/sidefacts/musik' })).toHaveCount(0);
    await expect(options(page).filter({ hasText: '5 homelab' })).toHaveCount(1);
  });

  test('a project entry selects the project and moves the focus to it', async ({ page }) => {
    await page.goto('/');
    await showLauncher(page, 'studyrun');
    await page.keyboard.press('Enter');
    await expectAt(page, '#projects');
    await expect(project(page, 'studyrun')).toBeFocused();
  });

  test('a project picked by keyboard shows the focus ring', async ({ page }) => {
    await page.goto('/');
    await showLauncher(page, 'studyrun');
    await page.keyboard.press('Enter');
    await expect(project(page, 'studyrun')).toBeFocused();
    await expect(project(page, 'studyrun')).toHaveCSS('outline-style', 'solid');
  });

  test('a mouse click on a house or its project draws no focus ring', async ({ page }) => {
    await page.goto('/#projects');
    await house(page, 'studyrun').click();
    await expect(project(page, 'studyrun')).toBeVisible();
    await expect(project(page, 'studyrun')).toHaveCSS('outline-style', 'none');
    await project(page, 'studyrun').locator('p').click();
    await expect(project(page, 'studyrun')).toBeFocused();
    await expect(project(page, 'studyrun')).toHaveCSS('outline-style', 'none');
  });

  test('go takes pane names of both languages and selects projects', async ({ page }) => {
    await mockStatus(page, status({ week: week() }));
    for (const path of ['/', '/en']) {
      await openTerminal(page, path);
      await expect(page.locator('[data-live="server"]')).toBeVisible();
      for (const [target, place, shown] of [
        ['tools', 'setup', 'tools'],
        ['hardware', 'setup', 'hardware'],
        ['auto', 'sidefacts', 'car'],
        ['katzen', 'sidefacts', 'cats'],
        ['car', 'sidefacts', 'car'],
        ['cats', 'sidefacts', 'cats'],
        ['pax', 'sidefacts', 'pax'],
        ['musik', 'sidefacts', 'music'],
        ['pax', 'sidefacts', 'pax'],
        ['music', 'sidefacts', 'music'],
      ]) {
        await run(page, `go ${target}`);
        await expect(page.locator('.term-row').last()).toHaveText(`→ ${target}`);
        await expectAt(page, `#${place}`);
        await expect(pane(page, shown)).not.toHaveAttribute('hidden');
      }
      await run(page, 'go projects/luna-plugins');
      await expectAt(page, '#projects');
      await expect(project(page, 'luna-plugins').locator('h3')).toBeVisible();
      await expect(page.locator('.term input')).toBeFocused();
    }
  });

  test('go music is an error without a week, Tab completes panes', async ({ page }) => {
    await openTerminal(page);
    await run(page, 'go musik');
    await expect(page.locator('.term-row.is-err').last()).toHaveText('go: musik: Ort nicht gefunden');
    await page.keyboard.type('go hard');
    await page.keyboard.press('Tab');
    await expect(page.locator('.term input')).toHaveValue('go hardware ');
  });
});

test.describe('fit and contrast', () => {
  const full = () => {
    const artists = ['Motionless in White', 'Antenora', 'Bad Omens', 'Rain City Drive', 'Bullet For My Valentine'];
    const tracks = [
      ['The Cage', 'Antenora'],
      ["I Don't Trust Tomorrow", 'Bullet For My Valentine'],
      ['Nekronomikon', 'Antenora'],
      ['Masterpiece (feat. Someone Else)', 'Motionless in White'],
      ['Hollow Spine', 'ACCVSED'],
    ];
    return status({
      projects: { linkhop: 'up', tidalwave: 'down', studyrun: 'up' },
      cluster: cluster({ nodes_total: 5, nodes_ready: 5, nodes: ['node-a', 'node-b', 'node-c', 'node-d', 'node-e'].map((n) => node(n)) }),
      week: week({
        artists: artists.map((name, i) => ({ name, count: 45 - i, image: 'https://img.test/a.svg' })),
        tracks: tracks.map(([track, artist], i) => ({ track, artist, count: 19 - i })),
      }),
    });
  };

  for (const [path, width, height] of [['/', 1440, 900], ['/en', 1440, 900], ['/', 1920, 1080], ['/en', 1920, 1080]] as const) {
    test(`no window of ${path} scrolls inside at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mockStatus(page, full());
      await page.goto(path);
      await expect(page.locator('[data-week-tracks] li')).toHaveCount(5);
      await page.evaluate(() => document.fonts.ready);
      const area = await page.evaluate(() => {
        const css = getComputedStyle(document.documentElement);
        return { top: parseFloat(css.getPropertyValue('--viewport-top')) || 44, bottom: innerHeight - 10 };
      });
      const fits = async (id: string, what: string) => {
        await page.locator(`#${id}`).evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
        const m = await page.locator(`#${id} [data-win]`).evaluate((e) => {
          const r = e.getBoundingClientRect();
          return { scroll: e.scrollHeight, client: e.clientHeight, wide: e.scrollWidth - e.clientWidth, top: r.top, bottom: r.bottom };
        });
        expect(m.scroll, `${what} scrolls inside`).toBeLessThanOrEqual(m.client);
        expect(m.wide, `${what} is too wide`).toBeLessThanOrEqual(0);
        expect(m.top, `${what} runs into the bar`).toBeGreaterThanOrEqual(area.top + 12);
        expect(m.bottom, `${what} runs into the frame`).toBeLessThanOrEqual(area.bottom - 12);
      };
      await fits('about', 'about');
      await fits('homelab', 'homelab');
      for (const place of ['setup', 'sidefacts'] as const) {
        for (const name of PANES[place]) {
          await page.locator(`#${place} [role="tab"][aria-controls="${name}"]`).click();
          await expect(pane(page, name)).not.toHaveAttribute('hidden');
          await fits(place, name);
        }
      }
      for (const name of NAMES) {
        await house(page, name).click();
        await expect(project(page, name)).not.toHaveAttribute('hidden');
        await fits('projects', name);
      }
    });
  }

  test('nothing runs out of its window from 320px on', async ({ page }) => {
    await mockStatus(page, full());
    await page.goto('/');
    await expect(page.locator('[data-week-tracks] li')).toHaveCount(5);
    for (const width of [320, 390, 768, 861, 1080]) {
      await page.setViewportSize({ width, height: 800 });
      const escaped = async (id: string) =>
        page.locator(`#${id} [data-win]`).evaluate((win) => {
          const { right } = win.getBoundingClientRect();
          return [...win.querySelectorAll('*')]
            .filter((e) => e.getBoundingClientRect().right > right)
            .map((e) => e.className || e.tagName);
        });
      // Polled, because Chrome 149 gives the old positions in closed panes at the first look after a resize.
      const stays = (id: string, name: string) => expect.poll(() => escaped(id), { message: `${name} at ${width}` }).toEqual([]);
      for (const id of ['about', 'projects', 'homelab']) await stays(id, id);
      for (const place of ['setup', 'sidefacts'] as const) {
        for (const name of PANES[place]) {
          await page.locator(`#${place} [role="tab"][aria-controls="${name}"]`).click();
          await stays(place, name);
        }
      }
    }
  });

  const linear = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]: number[]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

  async function worstContrast(page: Page, text: Locator): Promise<number> {
    const box = (await text.boundingBox())!;
    const color = await text.evaluate((e: HTMLElement) => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.fillStyle = getComputedStyle(e).color;
      ctx.fillRect(0, 0, 1, 1);
      e.style.setProperty('-webkit-text-fill-color', 'transparent');
      return [...ctx.getImageData(0, 0, 1, 1).data];
    });
    const shot = await page.screenshot({ clip: box });
    await text.evaluate((e: HTMLElement) => e.style.removeProperty('-webkit-text-fill-color'));
    const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const fg = luminance(color);
    const ratios: number[] = [];
    for (let i = 0; i < data.length; i += info.channels) {
      const bg = luminance([data[i], data[i + 1], data[i + 2]]);
      ratios.push((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05));
    }
    // Stars and snowflakes are specks in the text colour, not the background.
    return ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 100)];
  }

  for (const [width, height] of [[1440, 900], [390, 844]]) {
    test(`text on the picture is readable in every flavor and preview scene at ${width}x${height}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height });
      await mockStatus(page);
      await page.goto('/#contact');
      await expect(page.locator('#contact [data-email-text]')).toHaveText(MAIL);
      for (const flavor of FLAVORS) {
        await page.evaluate((f) => (document.documentElement.dataset.theme = f), flavor);
        for (const name of Object.keys(PREVIEW_PRESETS)) {
          await page.evaluate(
            ([event, scene]) => dispatchEvent(new CustomEvent(event as string, { detail: { scene } })),
            [WALLPAPER_PREVIEW_EVENT, PREVIEW_PRESETS[name]] as const
          );
          for (const selector of ['#start h1', '#start h1 em', '#start .tagline', '#start [data-weather-line]', '#contact .mail']) {
            const text = page.locator(selector);
            if (selector.includes('weather') && width > 960) continue;
            await expect(text).toHaveCount(1);
            await text.evaluate((e) => e.closest('section')!.scrollIntoView({ behavior: 'instant' }));
            expect(await worstContrast(page, text), `${selector}, ${flavor}, ${name}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    });
  }
});
