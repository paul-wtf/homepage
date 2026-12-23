import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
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
let allowed: string | null = POLICY;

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
        ...(allowed && { 'Content-Security-Policy': allowed }),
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
test.beforeEach(() => {
  asked = [];
  allowed = POLICY;
});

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

test('switches the language inside the folder and back, at the same place', async ({ page }) => {
  const found = strays(page);
  await open(page);
  const frame = bundle(page);
  await frame.locator('#top-nav [data-section="setup"]').click();
  await expect(frame.locator('#top-nav [aria-current]')).toHaveAttribute('data-section', 'setup');
  for (const lang of ['en', 'de']) {
    await frame.locator(`.langs [data-lang="${lang}"]`).click();
    await expect(frame.locator('html')).toHaveAttribute('lang', lang);
    await expect(frame.locator('#top-nav [aria-current]')).toHaveAttribute('data-section', 'setup');
    await expect(frame.locator('html')).toHaveAttribute('data-scene', 'on', { timeout: 20_000 });
    await expect(frame.locator('[data-live="weather"]')).toContainText('-3°');
  }
  expect(found).toEqual([]);
});

for (const policy of [POLICY, null]) {
  test(`linkhop says that it cannot be reached, ${policy ? 'with' : 'without'} a policy of the host`, async ({ page }) => {
    allowed = policy;
    await page.route('https://**', (route) => route.abort());
    const found = strays(page);
    await open(page);
    const frame = bundle(page);
    await frame.locator('#top-nav .brand').click();
    await page.keyboard.press('t');
    await expect(frame.locator('.term input')).toBeFocused();
    await page.keyboard.type('linkhop https://tidal.com/track/1');
    await page.keyboard.press('Enter');
    await expect(frame.locator('.term-row.is-err')).toHaveText('linkhop: nicht erreichbar');
    expect(found).toEqual([]);
  });
}

test('answers no address but its own, and still fetches its files', async ({ page }) => {
  allowed = null;
  await page.route('https://**', (route) => route.abort());
  const found = strays(page);
  await open(page);
  const answers = await bundle(page).locator('html').evaluate(() => {
    const file = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!.href;
    return Promise.all(
      [file, 'api/status', 'api/other', '/api/status', 'https://paul.wtf/'].map((url) =>
        fetch(url).then((res) => res.status, (e: Error) => e.name)
      )
    );
  });
  expect(answers).toEqual([200, 200, 'TypeError', 'TypeError', 'TypeError']);
  expect(found).toEqual([]);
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

test('uses no path that the host keeps for itself', async () => {
  const paths = await readdir(join(dir, 'bundle'), { recursive: true });
  expect(paths.filter((path) => /(^|\/)[_.]/.test(path))).toEqual([]);
  for (const path of paths.filter((p) => /\.(html|css|js)$/.test(p))) {
    expect(await readFile(join(dir, 'bundle', path), 'utf8'), path).not.toContain('_astro/');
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

test('names the path it cannot use, without a stack trace', async () => {
  const file = join(dir, 'broken.json');
  await writeFile(file, '{');
  const missing = join(dir, 'missing.json');
  const other = join(dir, 'other');
  for (const [path, out, status] of [
    [file, other, file],
    [missing, other, missing],
    [file, file, FIXTURE],
  ]) {
    const { stderr } = await make(out, status).catch((e: { stderr: string }) => e);
    expect(stderr).toContain(path);
    expect(stderr.trim().split('\n')).toHaveLength(1);
  }
});

for (const { name, file, content, message } of [
  { name: 'the preload helper has changed', file: 'page.js', content: 'const __vite__mapDeps = 0;', message: 'preload helper of Vite' },
  { name: 'the build has a folder it does not know', file: 'fonts/a.woff2', content: '', message: '_astro/fonts is a folder' },
]) {
  test(`leaves nothing behind when ${name}`, async () => {
    const site = join(dir, dirname(file), 'site');
    await mkdir(join(site, 'dist/_astro', dirname(file)), { recursive: true });
    await mkdir(join(site, 'dist/en'));
    await mkdir(join(site, 'scripts'));
    await copyFile('scripts/preview-bundle.mjs', join(site, 'scripts/preview-bundle.mjs'));
    for (const page of ['index.html', 'en/index.html', 'favicon.svg']) await writeFile(join(site, 'dist', page), '');
    await writeFile(join(site, 'dist/_astro', file), content);
    const out = join(site, 'bundle');
    const script = join(site, 'scripts/preview-bundle.mjs');
    const { stderr } = await run('node', [script, '--status', FIXTURE, '--out', out]).catch((e: { stderr: string }) => e);
    expect(stderr).toContain(message);
    expect(stderr.trim().split('\n')).toHaveLength(1);
    expect(existsSync(out)).toBe(false);
  });
}
