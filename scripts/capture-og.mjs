// Takes the pictures for social media from dist/, so build the site first:
//
//   BROWSER_BIN=$(which brave) node scripts/capture-og.mjs
//
// Time, weather and chance are fixed and the CPU draws, so the same build gives the same picture.

import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { writePreview } from './lib/write-preview.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const ORIGIN = 'http://localhost';
const NOW = new Date('2026-12-20T21:40:00+01:00');
const STATUS = {
  weather: { temp_c: 2, code: 0, is_day: false, wind_kmh: 5, snow_cm: 0 },
  generated_at: NOW.toISOString(),
};
const TRIES = 40;
/** Color values that name and tagline each change at least. Drawn, they change more than 50,000. */
const MIN_DRAWN = 10_000;
const FONT_HINT = 'check the font configuration of the system (FONTCONFIG_FILE)';

const PICTURES = [
  { page: 'index.html', file: 'og-image.png' },
  { page: 'en/index.html', file: 'og-image-en.png' },
];

// A chat shows the picture about 300 px wide.
const LARGER = `<style>
  #start .hello { padding-top: 0; }
  #start h1 { font-size: 76px; }
  #start .tagline { max-width: 35ch; font-size: 26px; line-height: 1.35; text-wrap: balance; }
  #start [data-weather-line] { display: none; }
</style>`;

async function answer(route, html) {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
  if (pathname === '/api/status') return route.fulfill({ json: STATUS });
  const path = join(dist, pathname);
  return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
}

async function settled(page) {
  let last = await page.screenshot();
  for (let i = 0; i < TRIES; i++) {
    await page.waitForTimeout(250);
    const next = await page.screenshot();
    if (next.equals(last)) return next;
    last = next;
  }
  throw new Error('the picture does not come to rest');
}

const pixels = async (page) => sharp(await page.screenshot()).removeAlpha().raw().toBuffer();

/** Without a font configuration of the system Chromium loads no web font either, and draws no text at all. */
async function checkText(page) {
  const loaded = await page.evaluate(async (font) => {
    const faces = await document.fonts.load(font).catch(() => []);
    return faces.length > 0;
  }, '700 76px "JetBrains Mono Variable"');
  if (!loaded) throw new Error(`JetBrains Mono has not loaded, ${FONT_HINT}`);

  const shown = await pixels(page);
  for (const selector of ['#start h1', '#start .tagline']) {
    const text = page.locator(selector);
    await text.evaluate((el) => void (el.style.visibility = 'hidden'));
    const hidden = await pixels(page);
    await text.evaluate((el) => void (el.style.visibility = ''));
    const drawn = shown.reduce((n, value, i) => n + (Math.abs(value - hidden[i]) > 40), 0);
    if (drawn < MIN_DRAWN) throw new Error(`${selector} is not drawn, ${FONT_HINT}`);
  }
}

if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/ is missing, build the site first');

const browser = await chromium.launch({
  executablePath: process.env.BROWSER_BIN || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const context = await browser.newContext({
    viewport: { width: 800, height: 420 },
    deviceScaleFactor: 1.5,
    reducedMotion: 'reduce',
    timezoneId: 'Europe/Berlin',
  });
  await context.clock.setFixedTime(NOW);
  await context.addInitScript(() => {
    Math.random = () => 0.5;
  });

  for (const { page: source, file } of PICTURES) {
    const html = (await readFile(join(dist, source), 'utf8')).replace('</head>', `${LARGER}</head>`);
    const page = await context.newPage();
    await page.route(`${ORIGIN}/**`, (route) => answer(route, html));
    await page.goto(ORIGIN);
    await page.waitForSelector('html[data-scene="on"]', { timeout: 60_000 });
    const out = join(root, 'public', file);
    const picture = await settled(page);
    await checkText(page);
    console.log((await writePreview(picture, out)) ? 'Wrote' : 'Unchanged', out);
    await page.close();
  }
} finally {
  await browser.close();
}
