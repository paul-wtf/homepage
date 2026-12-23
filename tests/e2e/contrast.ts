import { expect, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';

const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
export const luminance = ([r, g, b]: Iterable<number>) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Contrast of the text to the pixels in and next to its letters. */
export async function contrast(page: Page, text: Locator): Promise<number> {
  const { clip, color } = await text.evaluate((e) => {
    const range = document.createRange();
    range.selectNodeContents(e.firstChild!);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { clip: { x, y, width, height }, color: getComputedStyle(e).color.match(/[\d.]+/g)!.map(Number) };
  });
  const shot = async (fill: string) => {
    await text.evaluate((e: HTMLElement, value) => e.style.setProperty('-webkit-text-fill-color', value), fill);
    const png = await page.screenshot({ clip });
    return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  };
  const { data: bare, info } = await shot('transparent');
  const { data: marked } = await shot('#f0f');
  await text.evaluate((e: HTMLElement) => e.style.removeProperty('-webkit-text-fill-color'));

  const { width, height, channels } = info;
  const near = new Set<number>();
  for (let i = 0; i < width * height; i++) {
    const at = i * channels;
    if (Math.abs(bare[at] - marked[at]) + Math.abs(bare[at + 1] - marked[at + 1]) < 60) continue;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = (i % width) + dx;
        const y = Math.floor(i / width) + dy;
        if (x >= 0 && x < width && y >= 0 && y < height) near.add(y * width + x);
      }
    }
  }
  expect(near.size, 'letters found').toBeGreaterThan(200);
  const fg = luminance(color);
  const ratios = [...near].map((i) => {
    const bg = luminance(bare.subarray(i * channels, i * channels + 3));
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  // Stars are specks and not the background.
  return ratios.sort((a, b) => a - b)[Math.floor(ratios.length / 100)];
}
