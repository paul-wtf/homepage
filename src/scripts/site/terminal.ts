import { about } from '../../data/about';
import { contacts, emailParts } from '../../data/contact';
import { laptop, server as hardwareServer, workstation } from '../../data/hardware';
import { PANES, PLACES } from '../../data/places';
import { projects } from '../../data/projects';
import { cats, pax, paxAge } from '../../data/sidefacts';
import { nixLogo, tools } from '../../data/tools';
import { ui } from '../../data/ui';
import { lang } from '../lang';
import type { Status } from '../live/status';
import { bytes, share, stats, storage, temps, uptime } from '../live/cluster';
import { FLAVORS, currentFlavor, isFlavor, setFlavor } from '../theme';
import { parseMoonPhase, PREVIEW_PRESETS, PREVIEW_SCENES, setWallpaperPreview } from '../wallpaper/scene';
import { isListed } from './panes';

export type TermOutput = { text: string; tone?: 'err' | 'ok' }[];

export interface TerminalContext {
  go(target: string): boolean;
  close(): void;
  clear(): void;
  live(): Status | null;
  open(url: string): void;
  photo(cat: string): void;
  lock(): void;
}

const t = ui[lang].terminal;
const paths = ui[lang].paths;
const me = about[lang];
const fox = pax[lang];

const HOST = 'paul@paul.wtf';
const PROMPT = `${HOST} ~>`;
const PLACE_NAMES = PLACES.map((id) => ui[lang].places[id].replaceAll(' ', '-'));
const FILES = [paths.about, paths.contact, paths.projects, 'hardware', 'tools', 'pax', 'pubkey'];
const SITE = 'https://paul.wtf';
const CAT_DIR = ui[lang].panes.cats;
const CAT_NAMES = cats.map((c) => c.name.toLowerCase());
const LINKHOP = 'https://linkhop.paul.wtf/api/v1/convert';
const LINKHOP_SEARCH = 'https://linkhop.paul.wtf/api/v1/search';
const LINKHOP_WEB = 'https://linkhop.paul.wtf/';
const LINKHOP_TIMEOUT = 10_000;
const URL_PATTERN = /https?:\/\/[^\s<>]+/g;
const TRAILING_PUNCT = /[.,;:!?)}\]]+$/;
const SERVICES: Record<string, string> = {
  spotify: 'Spotify',
  deezer: 'Deezer',
  tidal: 'Tidal',
  youtube_music: 'YouTube Music',
  apple_music: 'Apple Music',
};
const BAR_WIDTH = 24;
const SPARK = '▁▂▃▄▅▆▇█';

const lines = (...texts: string[]): TermOutput => texts.map((text) => ({ text }));
const err = (text: string): TermOutput => [{ text, tone: 'err' }];

const COMMANDS: [string, string][] = [
  ['help', t.commands.help],
  ['whoami', t.commands.whoami],
  ['ls', t.commands.ls],
  [`cat <${t.args.file}>`, t.commands.cat],
  ['fastfetch', t.commands.fastfetch],
  [`open <${t.args.project}>`, t.commands.open],
  ['man paul', t.commands.man],
  [`go <${t.args.place}>`, t.commands.go],
  ['nowplaying', t.commands.nowplaying],
  ['week', t.commands.week],
  ['uptime', t.commands.uptime],
  ['htop', t.commands.htop],
  ['homelab', t.commands.homelab],
  ['changelog', t.commands.changelog],
  ['til', t.commands.til],
  ['weather', t.commands.weather],
  ['linkhop <url>', t.commands.linkhop],
  ['theme <flavor>', t.commands.theme],
  ['lock', t.commands.lock],
  ['clear', t.commands.clear],
  ['exit', t.commands.exit]
];

const COMMAND_NAMES = [...COMMANDS.map(([c]) => c.split(' ')[0]), 'neofetch', 'music'];
const UNLISTED = ['ws'];
const SESSION_ONLY = ['clear', 'exit'];

export interface Launchable {
  usage: string;
  description: string;
  line: string;
  complete: boolean;
}

export const launchable: Launchable[] = COMMANDS.filter(([usage]) => !SESSION_ONLY.includes(usage)).map(
  ([usage, description]) => {
    const complete = !usage.includes('<');
    return { usage, description, line: complete ? usage : `${usage.split(' ')[0]} `, complete };
  }
);

export const isCommand = (name: string): boolean => [...COMMAND_NAMES, ...UNLISTED].includes(name);

const paneNames = (): string[] =>
  Object.values(PANES)
    .flat()
    .filter(isListed)
    .map((id) => ui[lang].panes[id]);

const ARGUMENTS: Record<string, () => string[]> = {
  cat: () => [...FILES, ...CAT_NAMES, ...CAT_NAMES.map((n) => `${CAT_DIR}/${n}`)],
  ls: () => [`${CAT_DIR}/`],
  go: () => [...PLACE_NAMES, ...paneNames(), ...projects.map((p) => `${paths.projects}/${p.name}`)],
  open: () => projects.map((p) => p.name),
  man: () => ['paul'],
  theme: () => [...FLAVORS],
  weather: () => ['--preview'],
};

function email(): string {
  return `${emailParts.user}@${emailParts.domain}`;
}

function ls(dir: string | undefined): TermOutput {
  const name = dir?.replace(/^(\.\/|~\/)/, '').replace(/\/$/, '');
  if (!name) return lines([...FILES, `${CAT_DIR}/`].join('  '));
  if (name === CAT_DIR) return lines(CAT_NAMES.join('  '));
  if (FILES.includes(name)) return lines(name);
  return err(`ls: cannot access '${dir}': No such file or directory`);
}

function cat(file: string | undefined, ctx: TerminalContext): TermOutput {
  if (!file) return err(t.missingFile);
  const name = file.replace(/^(\.\/|~\/)/, '').replace(/\/$/, '');
  if (name === CAT_DIR) return err(`cat: ${file}: Is a directory`);
  const pet = name.toLowerCase().replace(`${CAT_DIR}/`, '');
  const found = cats.find((c) => c.name.toLowerCase() === pet);
  if (found) {
    ctx.photo(pet);
    return lines(`${found.name}: ${found.personality[lang]}`);
  }
  if (name === paths.about) {
    return [...lines(me.name, me.tagline, ''), ...me.paragraphs.flatMap((p) => lines(p, ''))].slice(0, -1);
  }
  if (name === paths.contact) {
    const width = Math.max(...contacts.map((c) => c.label.length));
    return lines(
      ...contacts.map((c) => {
        const value = c.kind === 'email' ? email() : (c.value ?? '');
        return `${c.label.padEnd(width)}  ${value}${c.href ? `  ${new URL(c.href, SITE).href}` : ''}`;
      })
    );
  }
  if (name === paths.projects) {
    return projects.flatMap((p, i) => [
      ...(i ? lines('') : []),
      ...lines(
        p.name,
        p.description[lang],
        `Stack: ${p.stack.join(', ')}`,
        p.repoUrl,
        ...(p.liveUrl ? [p.liveUrl] : [])
      )
    ]);
  }
  if (name === 'hardware') {
    const srv = hardwareServer[lang];
    return lines(
      'Workstation',
      ...workstation.flatMap((c) => [`  ${c.label}:`, ...c.items.map((item) => `    ${item}`)]),
      '',
      'Laptop',
      `  ${laptop}`,
      '',
      `Server (${srv.hostingNote})`,
      ...srv.lines.map((line) => `  ${line}`)
    );
  }
  if (name === 'tools') {
    const width = Math.max(...tools.map((item) => item.label.length));
    return lines(...tools.map((item) => `${item.label.padEnd(width)}  ${item.value}`));
  }
  if (name === 'pax') {
    return lines(
      `${fox.species}, ${fox.pronouns}, ${paxAge}`,
      fox.description,
      '',
      `${t.likes}: ${fox.likes.join('; ')}`,
      `${t.dislikes}: ${fox.dislikes.join('; ')}`
    );
  }
  if (name === 'pubkey') {
    const key = contacts.find((c) => c.kind === 'gpg');
    if (!key?.href) return err('cat: pubkey: No such file or directory');
    const width = Math.max('Fingerprint'.length, t.key.length) + 2;
    return lines(
      `${'Fingerprint'.padEnd(width)}${key.value ?? ''}`,
      `${t.key.padEnd(width)}${new URL(key.href, SITE).href}`
    );
  }
  return err(`cat: ${file}: No such file or directory`);
}

function fastfetch(): TermOutput {
  const info = [
    HOST,
    '─'.repeat(HOST.length),
    ...tools.map((t) => `${t.label.padEnd(9)} ${t.value}`)
  ];
  const width = Math.max(...nixLogo.map((l) => l.length)) + 3;
  const rows = Math.max(info.length, nixLogo.length);
  return lines(
    ...Array.from({ length: rows }, (_, i) => `${(nixLogo[i] ?? '').padEnd(width)}${info[i] ?? ''}`)
  );
}

function duration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? t.daysHours(d, h) : h > 0 ? t.hoursMinutes(h, m) : t.minutes(m);
}

function live(cmd: string, status: Status | null): TermOutput {
  const unavailable = lines(`${cmd}: ${t.unavailable}`);
  if (cmd === 'nowplaying') {
    const m = status?.music;
    if (!m) return unavailable;
    return lines(`${m.state === 'playing' ? t.playing : t.recent}: ${m.artist} – ${m.track}`);
  }
  if (cmd === 'uptime') {
    const s = status?.server;
    return s ? lines(`up ${duration(s.uptime_s)}`) : unavailable;
  }
  const w = status?.weather;
  return w ? lines(`${w.temp_c.toFixed(1)} °C, ${t.wind} ${Math.round(w.wind_kmh)} km/h`) : unavailable;
}

function openProject(name: string | undefined, ctx: TerminalContext): TermOutput {
  if (!name) return [...err(t.missingProject), ...lines(projects.map((p) => p.name).join('  '))];
  const project = projects.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (!project) return err(t.noProject(name));
  const url = project.liveUrl ?? project.repoUrl;
  ctx.open(url);
  return [{ text: t.opening(url), tone: 'ok' }];
}

function go(cmd: string, target: string, ctx: TerminalContext): TermOutput {
  if (!target) return [...err(t.missingPlace(cmd)), ...lines(PLACE_NAMES.join('  '))];
  return ctx.go(target) ? [{ text: `→ ${target}`, tone: 'ok' }] : err(t.noPlace(cmd, target));
}

function man(topic: string | undefined): TermOutput {
  if (!topic) return err('What manual page do you want?');
  if (topic !== 'paul') return err(`No manual entry for ${topic}`);
  const github = contacts.find((c) => c.kind === 'github')?.href;
  const indent = (text: string) => `    ${text}`;
  return lines(
    'PAUL(1)                    paul.wtf                    PAUL(1)',
    '',
    'NAME',
    indent(`paul - ${me.tagline}`),
    '',
    'SYNOPSIS',
    indent(`paul [cat ${paths.about}] [cat ${paths.projects}] [open <${t.args.project}>] [cat ${paths.contact}]`),
    '',
    t.manDescription,
    indent(me.paragraphs[0]),
    '',
    t.manEnvironment,
    ...tools.map((t) => indent(`${t.label.toUpperCase().replace(/\W+/g, '_')}=${t.value}`)),
    '',
    t.manFiles,
    indent([...FILES, `${CAT_DIR}/`].map((f) => `~/${f}`).join('  ')),
    '',
    t.manSeeAlso,
    indent(['help(1)', 'fastfetch(1)', 'htop(1)', ...(github ? [github] : [])].join(', ')),
    '',
    'BUGS',
    indent(t.manBugs(`cat ${paths.contact}`))
  );
}

function theme(name: string | undefined): TermOutput {
  if (!name) return lines(currentFlavor());
  if (!isFlavor(name)) return err(t.unknownFlavor(name, FLAVORS.join(', ')));
  setFlavor(name);
  return [{ text: `Flavor: ${name}`, tone: 'ok' }];
}

function meter(label: string, pct: number): string {
  const filled = Math.max(0, Math.min(BAR_WIDTH, Math.round((pct / 100) * BAR_WIDTH)));
  return `${label.padEnd(4)} [${'|'.repeat(filled).padEnd(BAR_WIDTH)}] ${`${pct.toFixed(1)}%`.padStart(6)}`;
}

function sparkline(values: number[]): string {
  const top = Math.max(10, ...values);
  return values.map((v) => SPARK[Math.max(0, Math.min(7, Math.round((v / top) * 7)))]).join('');
}

function htop(status: Status | null): TermOutput {
  const s = status?.server;
  if (!s) return lines(`htop: ${t.unavailable}`);
  return lines(
    meter('CPU', s.cpu_pct),
    meter('Mem', s.mem_pct),
    `Load ${s.load1.toFixed(2)} · up ${duration(s.uptime_s)}`,
    ...(s.cpu_history.length > 1 ? [`${t.history}  ${sparkline(s.cpu_history)}`] : [])
  );
}

function homelab(status: Status | null): TermOutput {
  const c = status?.cluster;
  if (!c) return lines(`homelab: ${t.unavailable}`);
  const cl = ui[lang].cluster;
  const summary = stats(c);
  const kube = summary.filter(([label]) => label === cl.kubernetes);
  const counts = summary.filter(([label]) => label !== cl.kubernetes);
  const pair = ([label, value]: [string, string]) => `${label} ${value}`;
  const name = Math.max(cl.total.length, ...c.nodes.map((n) => n.name.length));
  const up = Math.max(0, ...c.nodes.map((n) => (n.uptime_s === null ? 0 : cl.up(uptime(n.uptime_s)).length)));
  const meterOf = (s: [number, number] | null) => {
    if (!s) return '';
    const filled = Math.round((share(...s) / 100) * BAR_WIDTH);
    return `[${'|'.repeat(filled).padEnd(BAR_WIDTH)}]  ${bytes(s[0])} / ${bytes(s[1])}`;
  };
  const rows = c.nodes.map((n) =>
    [n.name.padEnd(name), (n.uptime_s === null ? '' : cl.up(uptime(n.uptime_s))).padEnd(up), meterOf(storage(n.storage_used, n.storage_total))]
      .join('  ')
      .trimEnd()
  );
  const total = storage(c.storage_used, c.storage_total);
  const heat = temps(c);
  return lines(
    ...(counts.length ? [counts.map(pair).join(' · ')] : []),
    ...kube.map(pair),
    ...rows,
    ...(total ? [[cl.total.padEnd(name), ''.padEnd(up), meterOf(total)].join('  ')] : []),
    ...(heat.length ? [heat.map(pair).join(' · ')] : [])
  );
}

const text = (el: Element | null | undefined): string => el?.textContent?.trim() ?? '';

function changelog(): TermOutput {
  const releases = document.querySelectorAll('#changelog .release');
  if (!releases.length) return lines(`changelog: ${t.unavailable}`);
  const width = Math.max(...Object.values(ui[lang].changelog.kinds).map((k) => k.length));
  const out: string[] = [];
  for (const r of releases) {
    if (out.length) out.push('');
    out.push([text(r.querySelector('.tag')), text(r.querySelector('time'))].filter(Boolean).join('  '));
    const changes = [...r.querySelectorAll('.changes li')];
    if (changes.length === 0) out.push(`  ${text(r.querySelector('.maintenance'))}`);
    for (const c of changes) {
      const scope = text(c.querySelector('.scope'));
      out.push(`  ${text(c.querySelector('.kind')).padEnd(width)}  ${scope ? `${scope}: ` : ''}${text(c.querySelector('.subject'))}`);
    }
  }
  return lines(...out);
}

function til(): TermOutput {
  const items = [...document.querySelectorAll('#til .til > li')];
  if (!items.length) return lines(`til: ${t.unavailable}`);
  return lines(
    ...items.flatMap((li) => {
      const date = text(li.querySelector('time'));
      const link = li.querySelector<HTMLAnchorElement>('a.source')?.href;
      return [`${date}  ${text(li.querySelector('p'))}`, ...(link ? [`${' '.repeat(date.length + 2)}${link}`] : [])];
    })
  );
}

function weekOutput(status: Status | null): TermOutput {
  const w = status?.week;
  if (!w) return lines(`week: ${t.unavailable}`);
  const wt = ui[lang].week;
  const out: string[] = [`${wt.title}  ${wt.total(w.listens, Math.round(w.seconds / 3600))}`];
  if (w.artists.length) {
    out.push('', wt.artists);
    const width = Math.max(...w.artists.map((a) => a.name.length));
    for (const a of w.artists) out.push(`  ${a.name.padEnd(width)}  ${a.count}`);
  }
  if (w.tracks.length) {
    out.push('', wt.tracks);
    for (const tr of w.tracks) out.push(`  ${tr.artist} – ${tr.track} (${tr.count})`);
  }
  out.push('', w.url);
  return lines(...out);
}

function weatherCmd(args: string[], status: Status | null): TermOutput {
  if (args[0] !== '--preview') return live('weather', status);
  const sceneArg = args[1]?.toLowerCase();
  if (!sceneArg || sceneArg === 'off' || sceneArg === 'live' || sceneArg === 'reset') {
    setWallpaperPreview(null);
    return [{ text: t.previewCleared, tone: 'ok' }];
  }
  const preset = PREVIEW_PRESETS[sceneArg];
  if (!preset) return err(t.previewUnknown(args[1], PREVIEW_SCENES.join(', ')));
  let moon: number | undefined;
  const moonIdx = args.indexOf('--moon');
  if (moonIdx >= 0) {
    const raw = args[moonIdx + 1];
    const parsed = raw ? parseMoonPhase(raw) : null;
    if (parsed === null) return err(t.moonInvalid(raw ?? ''));
    moon = parsed;
  }
  setWallpaperPreview({ scene: preset, moon });
  const label = moon !== undefined ? `${sceneArg} (moon ${moon.toFixed(2)})` : sceneArg;
  return [{ text: t.previewSet(label), tone: 'ok' }];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const https = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('https://') ? v : null);

async function resolveNowPlayingUrl(artist: string, track: string, existingUrl: string | null): Promise<string | null> {
  if (existingUrl && !existingUrl.includes('last.fm')) return existingUrl;
  try {
    const res = await fetch(`${LINKHOP_SEARCH}?q=${encodeURIComponent(`${artist} ${track}`)}`, {
      signal: AbortSignal.timeout(LINKHOP_TIMEOUT),
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!isObj(data) || !Array.isArray(data.results)) return null;
    for (const item of data.results) {
      if (isObj(item)) {
        const hit = https(item.url);
        if (hit) return hit;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function linkhop(url: string | undefined, status: Status | null): Promise<TermOutput> {
  let targetUrl = url;
  if (!targetUrl) {
    const m = status?.music;
    if (!m) return err(t.linkhop.missing);
    const resolved = await resolveNowPlayingUrl(m.artist, m.track, m.url);
    if (!resolved) {
      return lines(`${m.track} · ${m.artist}`, `${LINKHOP_WEB}?q=${encodeURIComponent(`${m.artist} ${m.track}`)}`);
    }
    targetUrl = resolved;
  }
  let res: Response;
  try {
    res = await fetch(`${LINKHOP}?url=${encodeURIComponent(targetUrl)}`, {
      signal: AbortSignal.timeout(LINKHOP_TIMEOUT),
    });
  } catch {
    return err(t.linkhop.unreachable);
  }
  if (res.status === 400 || res.status === 422) return err(t.linkhop.unrecognized);
  if (res.status === 404) return err(t.linkhop.nothing);
  if (res.status === 429) return err(t.linkhop.tooMany);
  if (!res.ok) return err(t.linkhop.error(res.status));
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!isObj(data) || !isObj(data.source) || !isObj(data.targets)) return err(t.linkhop.unexpected);

  const { source, targets } = data;
  const rows: [string, string | null][] = [];
  if (typeof source.service === 'string') rows.push([source.service, https(source.url)]);
  for (const [service, target] of Object.entries(targets)) {
    rows.push([service, isObj(target) && target.status === 'ok' ? https(target.url) : null]);
  }
  const label = (service: string) => SERVICES[service] ?? service;
  const width = Math.max(...rows.map(([service]) => label(service).length));
  const artists = Array.isArray(source.artists) ? source.artists.filter((a) => typeof a === 'string') : [];
  const title = typeof source.title === 'string' ? [source.title, artists.join(', ')].filter(Boolean).join(' · ') : '';
  return lines(
    ...(title ? [title] : []),
    ...rows.map(([service, link]) => `${label(service).padEnd(width)}  ${link ?? t.linkhop.notFound}`)
  );
}

export function complete(line: string): { line: string; options: string[] } {
  const words = line.replace(/^\s+/, '').split(/\s+/);
  const last = words[words.length - 1].toLowerCase();
  const pool =
    words.length === 1
      ? COMMAND_NAMES
      : words.length === 2
        ? (ARGUMENTS[words[0]]?.() ?? [])
        : words.length === 3 && words[0] === 'weather' && words[1] === '--preview'
          ? [...PREVIEW_SCENES]
          : [];
  const hits = pool.filter((c) => c.toLowerCase().startsWith(last)).sort((a, b) => a.localeCompare(b, lang));
  if (hits.length === 0) return { line, options: [] };
  const head = words.slice(0, -1);
  if (hits.length === 1) return { line: `${[...head, hits[0]].join(' ')} `, options: [] };
  let shared = hits[0];
  for (const hit of hits) {
    while (!hit.toLowerCase().startsWith(shared.toLowerCase())) shared = shared.slice(0, -1);
  }
  if (shared.length > last.length) return { line: [...head, shared].join(' '), options: [] };
  return { line, options: hits };
}

export function run(line: string, ctx: TerminalContext): TermOutput | Promise<TermOutput> {
  const [cmd, ...args] = line.trim().split(/\s+/);
  if (!cmd) return [];
  switch (cmd) {
    case 'help': {
      const width = Math.max(...COMMANDS.map(([c]) => c.length));
      return lines(
        ...COMMANDS.map(([c, d]) => `${c.padEnd(width)}  ${d}`),
        '',
        t.helpTab,
        t.helpClose,
        t.helpKeys
      );
    }
    case 'whoami':
      return lines(me.name, me.tagline);
    case 'ls':
      return ls(args[0]);
    case 'cat':
      return cat(args[0], ctx);
    case 'fastfetch':
    case 'neofetch':
      return fastfetch();
    case 'go':
    case 'ws':
      return go(cmd, args.join(' '), ctx);
    case 'open':
      return openProject(args[0], ctx);
    case 'man':
      return man(args[0]);
    case 'nowplaying':
    case 'uptime':
      return live(cmd, ctx.live());
    case 'weather':
      return weatherCmd(args, ctx.live());
    case 'week':
    case 'music':
      return weekOutput(ctx.live());
    case 'htop':
      return htop(ctx.live());
    case 'homelab':
      return homelab(ctx.live());
    case 'changelog':
      return changelog();
    case 'til':
      return til();
    case 'linkhop':
      return linkhop(args[0], ctx.live());
    case 'theme':
      return theme(args[0]);
    case 'lock':
      ctx.lock();
      return [];
    case 'clear':
      ctx.clear();
      return [];
    case 'exit':
      ctx.close();
      return [];
    case 'sudo':
      return err('paul is not in the sudoers file. This incident will be reported.');
    default:
      return err(`fish: Unknown command: ${cmd}`);
  }
}

export interface Terminal {
  el: HTMLElement;
  exec(line: string): void;
  fill(text: string): void;
  focus(): void;
}

export function createTerminal(ctx: Omit<TerminalContext, 'clear'>): Terminal {
  const root = document.createElement('div');
  root.className = 'term';

  const out = document.createElement('div');
  out.className = 'term-out';
  out.setAttribute('role', 'log');

  const row = document.createElement('div');
  row.className = 'term-line';
  const prompt = document.createElement('span');
  prompt.className = 'term-prompt';
  prompt.textContent = PROMPT;
  const input = document.createElement('input');
  input.type = 'text';
  input.setAttribute('aria-label', t.inputLabel);
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  row.append(prompt, input);
  root.append(out, row);

  const history: string[] = [];
  let cursor = 0;

  const appendLinkedText = (el: HTMLElement, text: string) => {
    let last = 0;
    for (const m of text.matchAll(URL_PATTERN)) {
      const start = m.index ?? 0;
      const raw = m[0];
      const href = raw.replace(TRAILING_PUNCT, '');
      if (!href) continue;
      if (start > last) el.append(text.slice(last, start));
      const a = document.createElement('a');
      a.className = 'term-link';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = href;
      el.append(a);
      const trail = raw.slice(href.length);
      if (trail) el.append(trail);
      last = start + raw.length;
    }
    if (last === 0) el.textContent = text;
    else if (last < text.length) el.append(text.slice(last));
  };

  const print = (text: string, tone?: string) => {
    const el = document.createElement('div');
    el.className = tone ? `term-row is-${tone}` : 'term-row';
    appendLinkedText(el, text);
    out.append(el);
    return el;
  };
  const show = (rows: TermOutput) => {
    for (const o of rows) print(o.text, o.tone);
    toBottom();
  };
  const toBottom = () => {
    root.scrollTop = root.scrollHeight;
  };

  const full: TerminalContext = {
    ...ctx,
    clear: () => out.replaceChildren()
  };

  print(t.welcome);

  const exec = (line: string) => {
    const echo = document.createElement('div');
    echo.className = 'term-row';
    const p = document.createElement('span');
    p.className = 'term-prompt';
    p.textContent = PROMPT;
    echo.append(p, ` ${line}`);
    out.append(echo);
    if (line.trim()) {
      history.push(line);
      cursor = history.length;
    }
    const result = run(line, full);
    if (result instanceof Promise) {
      const pending = print('…');
      toBottom();
      void result.then((rows) => {
        pending.remove();
        show(rows);
      });
    } else {
      show(result);
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      full.clear();
    } else if (e.key === 'Enter') {
      if (e.isComposing) return;
      e.preventDefault();
      const line = input.value;
      input.value = '';
      exec(line);
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const done = complete(input.value);
      input.value = done.line;
      if (done.options.length) {
        print(done.options.join('  '));
        toBottom();
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      cursor = Math.min(history.length, Math.max(0, cursor + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = history[cursor] ?? '';
    }
  });

  // A closing dialog hands back the focus, but the caret stays where the last click was, and typing goes nowhere.
  input.addEventListener('focus', () => input.setSelectionRange(input.selectionStart, input.selectionEnd));

  // An on-screen keyboard makes the terminal lower, and the prompt is at its end.
  new ResizeObserver(() => {
    if (document.activeElement === input) toBottom();
  }).observe(root);

  root.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest('a')) return;
    if (!getSelection()?.toString()) input.focus();
  });

  return {
    el: root,
    exec,
    fill(text) {
      input.value = text;
      input.focus({ preventScroll: true });
    },
    focus() {
      input.focus({ preventScroll: true });
      toBottom();
    },
  };
}
