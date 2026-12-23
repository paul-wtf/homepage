import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { test, expect, type Page } from '@playwright/test';

const run = promisify(execFile);
const FIXTURE = 'tests/fixtures/preview-status.json';
const FOLDER = '/somewhere/deep/preview/';
const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
].join('; ');
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const make = (out: string, status = FIXTURE) =>
  run('node', ['scripts/preview-bundle.mjs', '--status', status, '--out', out]);

let dir: string;
let server: Server;
let origin: string;
let asked: string[] = [];

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bundle-'));
  await make(join(dir, 'bundle'));
  server = createServer(async ({ url = '' }, res) => {
    if (url === '/') {
      res.setHeader('Content-Type', 'text/html');
      return void res.end(
        `<style>body { margin: 0 } iframe { width: 100vw; height: 100vh; border: 0 }</style>
        <iframe sandbox="allow-scripts" src="${FOLDER}index.html"></iframe>`
      );
    }
    asked.push(url);
    try {
      if (!url.startsWith(FOLDER)) throw new Error(url);
      const body = await readFile(join(dir, 'bundle', url.slice(FOLDER.length)));
      res.writeHead(200, {
        'Content-Type': TYPES[extname(url)] ?? 'application/octet-stream',
        'Content-Security-Policy': POLICY,
        'Access-Control-Allow-Origin': '*',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(async () => {
  server?.close();
  await rm(dir, { recursive: true, force: true });
});
test.beforeEach(() => void (asked = []));

const bundle = (page: Page) => page.frameLocator('iframe');

/** Requests that leave the folder, and everything the policy or the server refused. */
function strays(page: Page): string[] {
  const found: string[] = [];
  page.on('request', (r) => {
    const url = r.url();
    if (url !== `${origin}/` && !url.startsWith(origin + FOLDER) && !/^(data|blob):/.test(url)) found.push(url);
  });
  page.on('console', (m) => m.type() === 'error' && found.push(m.text()));
  page.on('pageerror', (e) => found.push(e.message));
  return found;
}

async function open(page: Page) {
  await page.goto(origin);
  await expect(bundle(page).locator('html')).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
}

test('shows the page with the status from the file, and never leaves its folder', async ({ page }) => {
  const found = strays(page);
  await open(page);
  const frame = bundle(page);
  await expect(frame.locator('[data-live="weather"]')).toContainText('-3°');
  await expect(frame.locator('[data-cluster-nodes] li').first()).toContainText('node-a');
  await expect(frame.locator('[data-repo-meta="linkhop"]')).toContainText('v7.8.9');
  expect(await frame.locator('html').evaluate(() => {
    try {
      return !!localStorage;
    } catch {
      return false;
    }
  })).toBe(false);

  for (let place = 1; place <= 6; place++) {
    await frame.locator(`#top-nav li:nth-child(${place}) a`).click();
    await expect(frame.locator('#top-nav [aria-current]')).toHaveText(new RegExp(String(place)));
  }
  await frame.locator('[data-live="music"]').click();
  await expect(frame.locator('.pop-music')).toContainText('Example Album');
  expect(found).toEqual([]);
  expect(asked.filter((url) => !url.startsWith(FOLDER))).toEqual([]);
  expect(asked.filter((url) => url.endsWith('.woff2'))).not.toEqual([]);
});

test('switches the language inside the folder and back', async ({ page }) => {
  const found = strays(page);
  await open(page);
  const frame = bundle(page);
  for (const lang of ['en', 'de']) {
    await frame.locator(`.langs [data-lang="${lang}"]`).click();
    await expect(frame.locator('html')).toHaveAttribute('lang', lang);
    await expect(frame.locator('html')).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
    await expect(frame.locator('[data-live="weather"]')).toContainText('-3°');
  }
  expect(found).toEqual([]);
});

test('linkhop says that it cannot be reached', async ({ page }) => {
  await open(page);
  const frame = bundle(page);
  await frame.locator('#top-nav .brand').click();
  await page.keyboard.press('t');
  await expect(frame.locator('.term input')).toBeFocused();
  await page.keyboard.type('linkhop https://tidal.com/track/1');
  await page.keyboard.press('Enter');
  await expect(frame.locator('.term-row.is-err')).toHaveText('linkhop: nicht erreichbar');
});

test('links to files that stay out of the bundle lead to the live site', async () => {
  for (const name of ['index.html', 'en.html']) {
    const html = await readFile(join(dir, 'bundle', name), 'utf8');
    for (const file of ['pubkey.asc', 'til.xml']) {
      const link = html.match(new RegExp(`<a [^>]*${file}[^>]*>`))?.[0];
      expect(link).toContain(`href="https://paul.wtf/${file}"`);
      expect(link).toContain('target="_blank"');
    }
    expect(html).not.toMatch(/\s(?:href|src|srcset)="\//);
  }
});

test('holds only what a private page may have', async () => {
  const files = (await readdir(join(dir, 'bundle'), { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  expect(files.length).toBeLessThanOrEqual(256);
  expect([...new Set(files.map((f) => extname(f.name)))].sort()).toEqual(Object.keys(TYPES).sort());
});

test('refuses a full folder and a file without a status', async () => {
  await expect(make(join(dir, 'bundle'))).rejects.toThrow('is not empty');
  await expect(make(join(dir, 'other'), 'package.json')).rejects.toThrow('no answer of /api/status');
});
