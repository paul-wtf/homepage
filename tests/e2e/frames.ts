import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    /** Draws one frame, `gap` milliseconds after the one before. */
    frame(gap: number): void;
  }
}

/** Opens the page with the scene. Frames come when the test says so. */
export async function openPaced(page: Page, path = '/?debug') {
  await page.addInitScript(() => {
    let queue = new Map<number, FrameRequestCallback>();
    let now = 1000;
    let id = 0;
    window.requestAnimationFrame = (cb) => {
      queue.set(++id, cb);
      return id;
    };
    window.cancelAnimationFrame = (old) => void queue.delete(old);
    window.frame = (gap) => {
      const due = queue;
      queue = new Map();
      now += gap;
      for (const cb of due.values()) cb(now);
    };
  });
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'loading', { timeout: 20_000 });
  // Not waitForFunction, which waits for the frames replaced above.
  await expect.poll(() => page.evaluate(() => !!window.__scene), { timeout: 20_000 }).toBe(true);
  await page.evaluate(() => [16, 16].forEach(window.frame));
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'on');
}
