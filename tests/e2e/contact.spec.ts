import { test, expect } from '@playwright/test';

test('email address is not in the served HTML', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).not.toContain('paul.reitmayer@paul.wtf');
  expect(html).not.toMatch(/paul\.reitmayer\s*(@|&#64;|&commat;)/);
});

test('scroll page text unchanged', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#about')).toContainText('Erdgasspeicher von Uniper Energy Storage');
  await expect(page.locator('#contact')).toContainText('paul-wtf');
  await expect(page.locator('#contact .tile.email [data-email-text]')).toHaveText('paul.reitmayer@paul.wtf');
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

test('an email button inserted later reveals the address', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'late-mail';
    b.dataset.emailUser = 'late';
    b.dataset.emailDomain = 'example.org';
    b.innerHTML = '<span data-email-text>(Email anzeigen)</span>';
    document.body.appendChild(b);
    window.addEventListener('beforeunload', (e) => e.preventDefault());
  });
  await page.locator('#late-mail').dispatchEvent('click');
  await expect(page.locator('#late-mail [data-email-text]')).toHaveText('late@example.org');
});
