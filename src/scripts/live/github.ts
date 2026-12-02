import { ui } from '../../data/ui';
import { lang } from '../lang';

interface RepoMetaPayload {
  release?: string;
  lastCommit?: string;
}

type ChangeType = 'feat' | 'fix' | 'perf';

interface ChangePayload {
  type: ChangeType;
  scope: string | null;
  subject: string;
}

interface ReleasePayload {
  tag: string;
  base: string | null;
  date: string | null;
  changes: ChangePayload[];
}

interface GitHubPayload {
  repos: Record<string, RepoMetaPayload> | null;
  changelog: ReleasePayload[] | null;
}

const ENDPOINT = '/api/github';
const REPO = 'paul-wtf/homepage';
const TIMEOUT = 10_000;
const TYPES: ChangeType[] = ['feat', 'perf', 'fix'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStr = (v: unknown): v is string => typeof v === 'string';

const dateParts = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Berlin',
});

function formatDate(iso: string): string {
  const p = Object.fromEntries(dateParts.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return lang === 'de' ? `${p.day}.${p.month}.${p.year}` : `${p.year}-${p.month}-${p.day}`;
}

function compareUrl(r: ReleasePayload): string {
  return r.base
    ? `https://github.com/${REPO}/compare/${encodeURIComponent(r.base)}...${encodeURIComponent(r.tag)}`
    : `https://github.com/${REPO}/releases/tag/${encodeURIComponent(r.tag)}`;
}

function parseRepos(v: unknown): Record<string, RepoMetaPayload> | null {
  if (!isObj(v)) return null;
  const out: Record<string, RepoMetaPayload> = {};
  for (const [name, raw] of Object.entries(v)) {
    if (!isObj(raw)) continue;
    const meta: RepoMetaPayload = {};
    if (isStr(raw.release) && raw.release) meta.release = raw.release;
    const commit = isStr(raw.last_commit) ? raw.last_commit : isStr(raw.lastCommit) ? raw.lastCommit : null;
    if (commit && !Number.isNaN(Date.parse(commit))) meta.lastCommit = commit;
    if (meta.release || meta.lastCommit) out[name] = meta;
  }
  return Object.keys(out).length ? out : null;
}

function parseChangelog(v: unknown): ReleasePayload[] | null {
  if (!Array.isArray(v)) return null;
  const releases: ReleasePayload[] = [];
  for (const r of v) {
    if (!isObj(r) || !isStr(r.tag) || !r.tag) continue;
    const changes: ChangePayload[] = [];
    if (Array.isArray(r.changes)) {
      for (const c of r.changes) {
        if (!isObj(c) || !TYPES.includes(c.type as ChangeType) || !isStr(c.subject) || !c.subject) continue;
        changes.push({
          type: c.type as ChangeType,
          scope: isStr(c.scope) && c.scope ? c.scope : null,
          subject: c.subject,
        });
      }
    }
    const date = isStr(r.date) && !Number.isNaN(Date.parse(r.date)) ? r.date : null;
    releases.push({
      tag: r.tag,
      base: isStr(r.base) && r.base ? r.base : null,
      date,
      changes,
    });
  }
  return releases.length ? releases : null;
}

function renderMeta(el: HTMLElement, meta: RepoMetaPayload): void {
  el.replaceChildren();
  if (meta.release) el.append(meta.release);
  if (meta.release && meta.lastCommit) el.append(' · ');
  if (meta.lastCommit) {
    el.append(`${ui[lang].projects.lastCommit} `);
    const time = document.createElement('time');
    time.dateTime = meta.lastCommit;
    time.textContent = formatDate(meta.lastCommit);
    el.append(time);
  }
}

function applyRepos(repos: Record<string, RepoMetaPayload>): void {
  const roots: ParentNode[] = [document];
  for (const tpl of document.querySelectorAll<HTMLTemplateElement>('template[data-window]')) {
    roots.push(tpl.content);
  }
  for (const root of roots) {
    for (const host of root.querySelectorAll<HTMLElement>('[data-repo-meta]')) {
      const name = host.dataset.repoMeta;
      if (!name) continue;
      const meta = repos[name];
      if (!meta) continue;
      let target = host.querySelector<HTMLElement>('.meta');
      if (!target) {
        target = document.createElement('span');
        target.className = 'meta';
        const links = host.matches('.links') ? host : host.querySelector<HTMLElement>('.links') ?? host;
        links.append(target);
      }
      renderMeta(target, meta);
    }
  }
}

function renderReleaseItem(r: ReleasePayload): HTMLLIElement {
  const t = ui[lang].changelog;
  const li = document.createElement('li');
  li.className = 'release';

  const head = document.createElement('div');
  head.className = 'release-head';
  const a = document.createElement('a');
  a.className = 'tag';
  a.href = compareUrl(r);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.setAttribute('aria-label', t.compare(r.tag));
  a.textContent = r.tag;
  head.append(a);
  if (r.date) {
    const time = document.createElement('time');
    time.dateTime = r.date;
    time.textContent = formatDate(r.date);
    head.append(time);
  }
  li.append(head);

  if (r.changes.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'plain changes';
    for (const c of r.changes) {
      const item = document.createElement('li');
      item.dataset.type = c.type;
      const kind = document.createElement('span');
      kind.className = 'kind';
      kind.textContent = t.kinds[c.type];
      const text = document.createElement('span');
      text.className = 'text';
      if (c.scope) {
        const scope = document.createElement('span');
        scope.className = 'scope';
        scope.textContent = c.scope;
        text.append(scope);
      }
      const subject = document.createElement('span');
      subject.className = 'subject';
      subject.textContent = c.subject;
      text.append(subject);
      item.append(kind, text);
      ul.append(item);
    }
    li.append(ul);
  } else {
    const p = document.createElement('p');
    p.className = 'maintenance';
    p.textContent = t.maintenance;
    li.append(p);
  }

  return li;
}

function applyChangelog(releases: ReleasePayload[]): void {
  const lists: Element[] = [...document.querySelectorAll('.wm-window .changelog .releases')];
  const tpl = document.querySelector<HTMLTemplateElement>('template[data-changelog]');
  const tplList = tpl?.content.querySelector('.releases');
  if (tplList) lists.push(tplList);
  for (const list of lists) {
    list.replaceChildren(...releases.map(renderReleaseItem));
  }
}

let started = false;

export function hydrateGitHub(): void {
  if (started) return;
  started = true;
  const ctrl = new AbortController();
  const abort = setTimeout(() => ctrl.abort(), TIMEOUT);
  void fetch(ENDPOINT, { signal: ctrl.signal })
    .then(async (res) => {
      if (!res.ok) return;
      const raw: unknown = await res.json();
      if (!isObj(raw)) return;
      const data: GitHubPayload = {
        repos: parseRepos(raw.repos),
        changelog: parseChangelog(raw.changelog),
      };
      if (data.repos) applyRepos(data.repos);
      if (data.changelog) applyChangelog(data.changelog);
    })
    .catch(() => {})
    .finally(() => clearTimeout(abort));
}

hydrateGitHub();
