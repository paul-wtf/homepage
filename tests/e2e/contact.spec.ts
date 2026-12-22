import { test, expect, type Locator, type Page } from '@playwright/test';

test('email address is not in the served HTML', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).not.toContain('paul.reitmayer@paul.wtf');
  expect(html).not.toMatch(/paul\.reitmayer\s*(@|&#64;|&commat;)/);
});

test('about and contact text', async ({ page }) => {
  await page.goto('/#contact');
  await expect(page.locator('#about')).toContainText('Erdgasspeicher von Uniper Energy Storage');
  await expect(page.locator('#contact')).toContainText('paul-wtf');
  await expect(page.locator('#contact [data-email-text]')).toHaveText('paul.reitmayer@paul.wtf');
});

test('discord tile copies and shows Kopiert!', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  const tile = page.locator('#contact [data-discord]');
  await tile.click();
  await expect(tile.locator('[data-discord-text]')).toHaveText('Kopiert!');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('paul.wtf');
  await expect(tile.locator('[data-discord-text]')).toHaveText('paul.wtf');
});

test('a discord button inserted later still copies', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.evaluate(() => {
    const clone = document.querySelector('#contact [data-discord]')!.cloneNode(true) as HTMLElement;
    clone.id = 'late-discord';
    clone.dataset.discord = 'late.user';
    document.body.appendChild(clone);
  });
  await page.evaluate(() => navigator.clipboard.writeText('before'));
  await page.locator('#late-discord').dispatchEvent('click');
  await expect(page.locator('#late-discord [data-discord-text]')).toHaveText('Kopiert!');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('late.user');
});

test.describe('the mail link before the place is reached', () => {
  const ways: Record<string, (mail: Locator, page: Page) => Promise<void>> = {
    'a click': (mail) => mail.click(),
    'a click that does not focus': (mail) => mail.evaluate((e: HTMLElement) => e.click()),
    Enter: async (mail, page) => {
      await mail.evaluate((e) => e.focus({ preventScroll: true }));
      await page.keyboard.press('Enter');
    },
  };

  // Low enough to scroll without snapping, the only way to rest above the contact place.
  for (const [width, height] of [[390, 540], [320, 540], [700, 400]]) {
    for (const [name, use] of Object.entries(ways)) {
      test(`${name} reveals the address and follows it at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const opened: string[] = [];
        const client = await page.context().newCDPSession(page);
        await client.send('Page.enable');
        client.on('Page.frameRequestedNavigation', (e) => opened.push(e.url));
        await page.goto('/');
        await page.evaluate(() => {
          document.querySelector('#contact .mail')!.scrollIntoView({ block: 'end' });
          document.querySelector('#view')!.scrollBy(0, 4);
        });
        const mail = page.locator('#contact .mail');
        await expect(page.locator('#top-nav [data-section="homelab"]')).toHaveAttribute('aria-current', 'true');
        await expect(mail).toBeInViewport({ ratio: 1 });
        await expect(mail).toHaveText('(Email anzeigen)');
        await expect(mail).not.toHaveAttribute('href');

        await use(mail, page);
        await expect(mail).toHaveText('paul.reitmayer@paul.wtf');
        await expect(mail).toHaveAttribute('href', 'mailto:paul.reitmayer@paul.wtf');
        await expect.poll(() => opened).toEqual(['mailto:paul.reitmayer@paul.wtf']);
      });
    }
  }
});
