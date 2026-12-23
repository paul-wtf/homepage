import { expect, type Page } from '@playwright/test';
import { PLACES } from '../../src/data/places';

const MOST = 120;

/** Presses Tab from the top of the page until the focus leaves it, and gives the names of all stops by their place. */
export async function walk(page: Page): Promise<{ at: string; what: string }[]> {
  const stops: { at: string; what: string }[] = [];
  let left = false;
  while (!left && stops.length < MOST) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(async (places) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const el = document.activeElement as HTMLElement;
      if (el === document.body) return null;
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      const ring = css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) >= 2;
      const floating = el.closest<HTMLElement>('[data-belongs-to]');
      const place = floating ? places[Number(floating.dataset.belongsTo)] : el.closest('[data-place]')?.id;
      return {
        at: place ?? (el.closest('#top-nav') ? 'bar' : el.id),
        what: el.id || el.dataset.label || el.dataset.house || el.textContent!.trim().replace(/\s+/g, ' ').slice(0, 30) || el.tagName,
        seen: ring || css.boxShadow.includes('0px 0px 0px 2px'),
        inView: right > 0 && left < innerWidth && bottom > 44 * Number(!el.closest('#top-nav')) && top < innerHeight && width * height > 0,
      };
    }, PLACES);
    if (stop) {
      expect.soft(stop, `${stop.at}: ${stop.what}`).toMatchObject({ seen: true, inView: true });
      stops.push(stop);
    } else {
      left = true;
    }
  }
  expect(left, `still on the page after ${MOST} stops, at ${stops.at(-1)?.at}: ${stops.at(-1)?.what}`).toBe(true);

  const order = stops.map(({ at }) => at).filter((at, i, all) => at !== all[i - 1]);
  expect(order[0]).toBe('bar');
  expect(order.slice(1)).not.toContain('bar');
  expect(order.filter((at) => (PLACES as readonly string[]).includes(at))).toEqual(
    PLACES.filter((place) => stops.some(({ at }) => at === place))
  );
  for (const place of ['about', 'projects', 'setup', 'sidefacts', 'contact']) expect(order).toContain(place);
  const inContact = stops.filter(({ at }) => at === 'contact').length;
  await expect(page.locator('#contact :is(a[href], button)').locator('visible=true')).toHaveCount(inContact);
  return stops;
}
