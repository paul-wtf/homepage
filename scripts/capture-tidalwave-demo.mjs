// Regenerates src/assets/tidalwave-preview.webp — the dashboard shot in the
// window of the project.
//
// tidalwave's public page (tidalwave.paul.wtf) is a "Connect with Last.fm" gate,
// so a live capture would only show the login. Instead we run the tidalwave
// frontend locally and mock its stats API (exactly how the app is exercised
// "without a backend"), which renders a fully populated dashboard with the
// representative sample data below. The album covers come from the Cover Art
// Archive, so the script needs network access.
//
// Prerequisites:
//   1. tidalwave frontend checked out and its dev server running, e.g.:
//        cd ../tidalwave/frontend && pnpm install && pnpm dev --port 4319
//   2. A Chromium-family browser for Playwright. On NixOS the bundled Chromium
//      won't run — point BROWSER_BIN at one, e.g. `BROWSER_BIN=$(which brave)`.
//
//   TW_URL=http://localhost:4319 BROWSER_BIN=$(which brave) \
//     node scripts/capture-tidalwave-demo.mjs
//
// The sample data mirrors tidalwave's stats API shape; if that API changes,
// update the fixtures here.

import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { writePreview } from './lib/write-preview.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const out = resolve(__dirname, '..', 'src', 'assets', 'tidalwave-preview.webp');

const APP_URL = process.env.TW_URL || 'http://localhost:4319';
const BRAVE = process.env.BROWSER_BIN;

const json = (body) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body)
});

// ---- representative sample data (synthwave taste, matches backend fixtures) ----
const DAY = 86_400_000;
// A fixed clock keeps the shot identical from run to run, so the refresh
// workflow only sees a change when tidalwave itself changed.
const NOW = new Date('2026-06-12T19:42:00Z');
const now = NOW.getTime();

const HISTORY_DAYS = 540;
const RANGE_DAYS = 30;
const days = Array.from({ length: HISTORY_DAYS }, (_, i) => {
  const back = HISTORY_DAYS - 1 - i;
  const date = new Date(now - back * DAY);
  const weekend = [9, 0, 2, 0, 5, 20, 15][date.getUTCDay()];
  // The range on screen peaks a week before its end, right of the headline.
  const waves =
    (14 * Math.cos((back - 7) / 6)) / (1 + back / 50) + 6 * Math.cos(back / 38) + 5 * Math.sin(back / 13);
  const listens = Math.round(23 + waves + weekend + ((i * i * 7 + i * 13) % 19) / 2);
  return {
    period: `${date.toISOString().slice(0, 10)}T00:00:00`,
    listens,
    artists: Math.max(6, Math.round(listens * 0.45)),
    albums: Math.max(5, Math.round(listens * 0.35)),
    seconds: listens * 218
  };
});

const metrics = (query) => {
  const start = query.get('start') ?? '';
  const end = query.get('end') ?? '9999';
  return days.filter(({ period }) => period >= start && period < end);
};
const history = days.map(({ period, listens }) => ({ period, count: listens }));

const total = (range, key) => range.reduce((sum, day) => sum + day[key], 0);
const totals = (range) => ({
  total_listens: total(range, 'listens'),
  total_seconds: total(range, 'seconds')
});
const range = days.slice(-RANGE_DAYS);
const summary = {
  ...totals(range),
  distinct_artists: 214,
  distinct_tracks: 689,
  distinct_albums: 176,
  previous: {
    ...totals(days.slice(-2 * RANGE_DAYS, -RANGE_DAYS)),
    distinct_artists: 198,
    distinct_tracks: 640,
    distinct_albums: 181
  }
};

const topArtists = [
  { artist: 'The Midnight', count: 96 },
  { artist: 'Kavinsky', count: 84 },
  { artist: 'Daft Punk', count: 79 },
  { artist: 'GUNSHIP', count: 63 },
  { artist: 'FM-84', count: 58 }
];

const topTracks = [
  { track: 'Nightcall', artist: 'Kavinsky', count: 41 },
  { track: 'Sunset', artist: 'The Midnight', count: 37 },
  { track: 'Dark All Day', artist: 'GUNSHIP', count: 33 },
  { track: 'Digital Love', artist: 'Daft Punk', count: 29 },
  { track: 'Running in the Night', artist: 'FM-84', count: 27 }
];

// Each cover names one image of one release, because the front cover of a
// release group can change.
const COVERS = 'https://coverartarchive.org/release';
const albums = [
  ['Endless Summer', 'The Midnight', 74, 'f202859b-c74f-413e-a4a3-1f561aaabaca/18714700950'],
  ['OutRun', 'Kavinsky', 61, '7c5375b6-5db5-43d0-9f1b-bd500d3d31db/19288507492'],
  ['Discovery', 'Daft Punk', 58, '6cd30d99-4923-4d5e-8e51-9d87506976f1/43702618964'],
  ['Dark All Day', 'GUNSHIP', 49, '2079e2df-fe69-4164-90df-2aea8d3dc697/21621465826'],
  ['Atlas', 'FM-84', 44, '2438e5ea-efa3-4bfc-a373-831544865271/33469841277'],
  ['The Uncanny Valley', 'Perturbator', 38, 'e0115d4f-dd83-4510-903a-872918ff5125/13491414130'],
  ['Galactic Melt', 'Com Truise', 33, '4d93a132-0df5-4ee7-a48f-001f96090881/834659920'],
  ['Trilogy', 'Carpenter Brut', 29, '89b30dd0-3f36-45a4-a7e0-3c9fad329559/42798080566'],
  ['Nocturnal', 'The Midnight', 24, '137b3e58-2d10-4f11-84dc-525753a9c48a/23900188054'],
  ['GUNSHIP', 'GUNSHIP', 20, '53350d1e-9284-4614-9cda-7d9b0934e4b8/35161054377']
].map(([album, artist, count, image]) => ({
  album, artist, count, image_url: `${COVERS}/${image}-1200.jpg`
}));
// Like the API, which shows an artist with the cover of their top album.
const withCover = (row) => ({
  ...row,
  image_url: albums.find((a) => a.artist === row.artist)?.image_url
});

// hourly listening curve (0..23), evening peak
const clock = [4, 2, 1, 0, 0, 0, 1, 3, 8, 14, 19, 22, 18, 16, 15, 17, 24, 31, 45, 58, 66, 52, 38, 21];
// weekday Mon..Sun
const weekday = Array.from({ length: 7 }, (_, i) =>
  total(range.filter(({ period }) => (new Date(`${period}Z`).getUTCDay() + 6) % 7 === i), 'listens')
);

const recentSongs = [
  ['Nightcall', 'Kavinsky', 'OutRun'],
  ['Sunset', 'The Midnight', 'Endless Summer'],
  ['Aerodynamic', 'Daft Punk', 'Discovery'],
  ['Dark All Day', 'GUNSHIP', 'Dark All Day'],
  ['Running in the Night', 'FM-84', 'Atlas'],
  ['She Move Like a Knife', 'Perturbator', 'The Uncanny Valley'],
  ['Propagation', 'Com Truise', 'Galactic Melt'],
  ['Turbo Killer', 'Carpenter Brut', 'Trilogy'],
  ['Vampires', 'The Midnight', 'Nocturnal'],
  ['Digital Love', 'Daft Punk', 'Discovery'],
  ['ProtoVision', 'Kavinsky', 'OutRun'],
  ['Tech Noir', 'GUNSHIP', 'GUNSHIP']
];
const recent = recentSongs.map(([track, artist, album], i) => ({
  track,
  artist,
  album,
  image_url: albums.find((a) => a.album === album && a.artist === artist)?.image_url,
  played_at: new Date(now - (i * 5 + 5) * 60_000).toISOString()
}));

// The archive often answers 5xx for a moment. Without its covers there is no
// shot at all, so that the workflow never proposes one with empty tiles.
async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      if (attempt === 5) throw new Error(`${url}: ${error.message}`);
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
}
const covers = new Map(
  await Promise.all(albums.map(async ({ image_url: url }) => [url, await download(url)]))
);

let browser;
try {
  browser = await chromium.launch({ executablePath: BRAVE });
  const context = await browser.newContext({
    // The page shows only the top 16:7 of the shot. At this size that still
    // includes the album covers.
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 4 / 3,
    colorScheme: 'dark'
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);

  // Mock the stats API so the frontend renders without a backend.
  const missing = { status: 404, contentType: 'application/json', body: '{"detail":"Not Found"}' };
  await page.route('**/stats/**', (r) => r.fulfill(missing));
  await page.route('**/shares*', (r) => r.fulfill(json([])));
  await page.route('**/auth/me', (r) =>
    r.fulfill(
      json({
        username: 'paul',
        is_admin: true,
        timezone: 'Europe/Berlin',
        tidal_user_id: '1',
        disconnected: false,
        last_synced_at: NOW.toISOString(),
        last_played_at: recent[0].played_at
      })
    )
  );
  await page.route('**/stats/summary*', (r) => r.fulfill(json(summary)));
  await page.route('**/stats/metrics-over-time*', (r) =>
    r.fulfill(json(metrics(new URL(r.request().url()).searchParams)))
  );
  await page.route('**/stats/history*', (r) => r.fulfill(json(history)));
  await page.route('**/stats/top-artists*', (r) => r.fulfill(json(topArtists.map(withCover))));
  await page.route('**/stats/top-tracks*', (r) => r.fulfill(json(topTracks.map(withCover))));
  await page.route('**/stats/top-albums*', (r) => r.fulfill(json(albums)));
  await page.route('**/stats/clock*', (r) => r.fulfill(json(clock)));
  await page.route('**/stats/weekday*', (r) => r.fulfill(json(weekday)));
  await page.route('**/stats/recent*', (r) => r.fulfill(json(recent)));
  await page.route(`${COVERS}/**`, (r) =>
    r.fulfill({ contentType: 'image/jpeg', body: covers.get(r.request().url()) })
  );

  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  // The app labels the busiest day only when the chart has data, so this also
  // fails when the sample data no longer fits the API.
  await page.waitForFunction(
    (count) => {
      const images = [...document.images];
      return (
        document.body.innerText.includes('busiest day') &&
        document.querySelectorAll('[data-testid=wall] img').length === count &&
        images.every((img) => img.getBoundingClientRect().top > innerHeight || img.naturalWidth > 0)
      );
    },
    albums.length,
    { timeout: 20_000 }
  );
  await page.waitForTimeout(1600); // let charts settle

  const png = await page.screenshot({ type: 'png', fullPage: false });
  console.log((await writePreview(png, out)) ? 'Wrote' : 'Unchanged', out);
} finally {
  await browser?.close();
}
