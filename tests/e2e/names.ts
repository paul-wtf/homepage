import { expect, type Page } from '@playwright/test';
import { contacts } from '../../src/data/contact';
import { PLACES } from '../../src/data/places';
import { ui } from '../../src/data/ui';

type Lang = keyof typeof ui;

/** On a narrow screen only screen readers get the names. */
export async function expectBarNames(page: Page, lang: Lang, width: 'wide' | 'narrow') {
  for (const id of PLACES.slice(1)) {
    const name = ui[lang].places[id];
    const link = page.locator('#top-nav').getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', `#${id}`);
    if (width === 'wide') await expect(link.getByText(name, { exact: true })).toBeVisible();
  }
}

export async function expectSearchName(page: Page, lang: Lang, width: 'wide' | 'narrow') {
  const name = ui[lang].launcher.search;
  const button = page.locator('#top-nav').getByRole('button', { name, exact: true });
  await expect(button).toBeVisible();
  if (width === 'wide') await expect(button.getByText(name, { exact: true })).toBeVisible();
}

export async function expectContactNames(page: Page) {
  const contact = page.locator('#contact');
  for (const { kind, label } of contacts) {
    if (kind === 'email') continue;
    const name = contact.getByText(label, { exact: true }).filter({ visible: true });
    await expect(name, label).toHaveCount(1);
    await expect(name).toHaveCSS('position', 'static');
    if (kind !== 'discord') await expect(contact.getByRole('link', { name: new RegExp(`^${label}`) })).toBeVisible();
  }
}
