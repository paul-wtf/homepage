import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { writePreview } from './lib/write-preview.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const assets = resolve(__dirname, '..', 'src', 'assets');

// Each target is captured into `<name>-preview.webp`, which src/data/previews.ts
// picks up automatically for the project of that name. Only live apps whose
// landing page IS a good preview belong here — tidalwave's public page is a
// login gate, so its dashboard preview is made by capture-tidalwave-demo.
const targets = [
  { name: 'linkhop', url: 'https://linkhop.paul.wtf' }
];

// On NixOS the bundled Chromium won't run (dynamic linking). Point BROWSER_BIN
// at any Chromium-family binary instead, e.g. `BROWSER_BIN=$(which brave)`.
const executablePath = process.env.BROWSER_BIN || undefined;

let browser;
try {
  browser = await chromium.launch({ executablePath });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    locale: 'de-DE'
  });

  for (const { name, url } of targets) {
    const out = resolve(assets, `${name}-preview.webp`);
    const page = await context.newPage();
    try {
      const res = await page.goto(url, { waitUntil: 'networkidle' });
      if (!res?.ok()) throw new Error(`${url} answered ${res?.status() ?? 'nothing'}`);
      await page.waitForTimeout(800);
      const png = await page.screenshot({ type: 'png', fullPage: false });
      console.log((await writePreview(png, out)) ? 'Wrote' : 'Unchanged', out);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
}
