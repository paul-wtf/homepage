// Copies dist/ into a folder that works below any path and without an API:
//
//   node scripts/preview-bundle.mjs --status status.json --out <new folder>
//
// status.json is an answer of /api/status. An answer of /api/github can stand
// in it under the key "github"; without one the page keeps what the build knew.

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
/** In place of _astro: some hosts keep names with an underscore in front for themselves. */
const ASSETS = 'assets';
const SITE = 'https://paul.wtf';
const PAGES = [
  { path: '/', source: 'index.html', file: 'index.html' },
  { path: '/en', source: 'en/index.html', file: 'en.html' },
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function readStatus(file) {
  let answer;
  try {
    // The covers lie on other hosts, which the preview must not ask.
    answer = JSON.parse(await readFile(file, 'utf8'), (key, value) => (key === 'image' ? null : value));
  } catch (e) {
    fail(e instanceof SyntaxError ? `${file} is no JSON` : `cannot read ${file} (${e.code})`);
  }
  if (!answer?.generated_at) fail(`${file} is no answer of /api/status`);
  const { github = {}, ...status } = answer;
  return { 'api/status': status, 'api/github': github };
}

/** Runs before the scripts of the page, which are modules and wait for the document. */
function answering(answers) {
  const data = JSON.stringify(answers).replaceAll('<', '\\u003c');
  return `<script>{
  const answers = ${data};
  const { fetch } = window;
  window.fetch = async (url, init) => {
    if (Object.hasOwn(answers, url)) return Response.json(answers[url]);
    const { href } = new URL(url, document.baseURI);
    if (href.startsWith(new URL('${ASSETS}/', document.baseURI).href)) return fetch(url, init);
    throw new TypeError('the preview does not ask ' + href);
  };
}</script>`;
}

function fromPage(path) {
  const page = PAGES.find((p) => p.path === path);
  if (page) return page.file;
  return path.startsWith('/_astro/') ? path.replace('/_astro', ASSETS) : SITE + path;
}

function toPage(html, icon, script) {
  return html
    .replace('href="/favicon.svg?v=2"', `href="data:image/svg+xml,${encodeURIComponent(icon)}"`)
    .replace(/(?<=\ssrcset=")[^"]+/g, (set) => set.replaceAll('/_astro/', `${ASSETS}/`))
    .replace(/(?<=\s(?:href|src)=")\/[^"]*/g, fromPage)
    // The live site refuses to be shown in the frame of a preview.
    .replace(/<a (?=[^>]*href="https:)(?![^>]*target=)/g, '<a target="_blank" rel="noopener" ')
    .replace('</head>', () => `${script}</head>`);
}

const toStyle = (css) => css.replaceAll('url(/_astro/', 'url(');

function toScript(js, name) {
  // The helper of Vite puts the base in front of what it preloads, and resolves that from the script.
  const helper = /function\((\w+)\)\{return([`'"])\/\2\+\1\}/;
  if (js.includes('__vite__mapDeps') && !helper.test(js)) fail(`${name}: the preload helper of Vite has changed`);
  return js
    .replace(helper, 'function($1){return$2../$2+$1}')
    .replace(/(?<=[`'"])_astro\//g, `${ASSETS}/`)
    .replace(/([`'"])\/([\w./-]+)\1/g, (found, quote, path) => {
      if (path.startsWith('api/')) return quote + path + quote;
      return existsSync(join(dist, path)) ? `${quote}${SITE}/${path}${quote}` : found;
    });
}

const { values } = parseArgs({ options: { status: { type: 'string' }, out: { type: 'string' } } });
if (!values.status || !values.out) fail('usage: node scripts/preview-bundle.mjs --status <file.json> --out <dir>');
if (!existsSync(join(dist, 'index.html'))) fail('dist/ is missing, build the site first');

const out = resolve(values.out);
const script = answering(await readStatus(values.status));
try {
  if ((await readdir(out)).length) fail(`${out} is not empty`);
} catch (e) {
  if (e.code !== 'ENOENT') fail(`cannot write to ${out} (${e.code})`);
}

const files = new Map();
const icon = await readFile(join(dist, 'favicon.svg'), 'utf8');
for (const { source, file } of PAGES) {
  files.set(file, toPage(await readFile(join(dist, source), 'utf8'), icon, script));
}
for (const entry of await readdir(join(dist, '_astro'), { withFileTypes: true })) {
  const { name } = entry;
  if (entry.isDirectory()) fail(`dist/_astro/${name} is a folder, and the bundle can only hold the files next to it`);
  const convert = name.endsWith('.css') ? toStyle : name.endsWith('.js') ? toScript : null;
  const content = await readFile(join(dist, '_astro', name));
  files.set(join(ASSETS, name), convert ? convert(content.toString(), name) : content);
}

try {
  await mkdir(join(out, ASSETS), { recursive: true });
  for (const [name, content] of files) await writeFile(join(out, name), content);
} catch (e) {
  fail(`cannot write to ${out} (${e.code})`);
}
console.log(`Wrote ${files.size} files to ${out}`);
