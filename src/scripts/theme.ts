export const FLAVORS = ['black-metal', 'latte', 'frappe', 'macchiato', 'mocha'] as const;
export type Flavor = (typeof FLAVORS)[number];
/** 1 for the theme that takes the color out of the landscape. */
export const gradeOf = (flavor: Flavor): 0 | 1 => (flavor === 'black-metal' ? 1 : 0);

export const THEME_EVENT = 'paulwtf:theme';
const KEY = 'paulwtf:theme';
export const DEFAULT: Flavor = 'black-metal';

export const isFlavor = (value: unknown): value is Flavor => FLAVORS.includes(value as Flavor);

export function currentFlavor(): Flavor {
  const flavor = document.documentElement.dataset.theme;
  return isFlavor(flavor) ? flavor : DEFAULT;
}

export function syncThemeColor(): void {
  const mantle = getComputedStyle(document.documentElement).getPropertyValue('--mantle').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mantle);
}

export function setFlavor(flavor: Flavor): void {
  if (flavor === DEFAULT) document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = flavor;
  try {
    localStorage.setItem(KEY, flavor);
  } catch {}
  syncThemeColor();
  window.dispatchEvent(new Event(THEME_EVENT));
}
