import type { PlaceId } from '../../data/places';
import type { Label } from '../scene/index';
import type { Rack } from '../scene/mapping';

interface Free {
  left: number;
  right: number;
  top?: number;
  bottom?: number;
}

/** As in the style sheet. */
const HEIGHT = 26;
const GAP = 6;
export const ROW = HEIGHT + GAP;
/** With less height above a window that takes the whole width, the labels would hide their houses. */
const MIN_ROWS = 5;
/** The distance to a place up to which its labels show. */
const NEAR = 0.3;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** `x` is the middle and `y` the lower edge of a label. The first ones get the best spots. */
export function layoutLabels(
  labels: { id: string; x: number; y: number; w: number }[],
  free: Free
): { id: string; x: number; y: number; visible: boolean }[] {
  const { left, right, top = -Infinity, bottom = Infinity } = free;
  const placed: { x: number; y: number; w: number }[] = [];
  return labels.map(({ id, x, y, w }) => {
    const [from, to] = [left + w / 2, right - w / 2];
    const home = { x: clamp(Math.round(x), from, to), y: clamp(Math.round(y), top + HEIGHT, bottom) };
    const beside = (o: { w: number }) => (o.w + w) / 2 + GAP;
    const xs = [home.x, ...placed.flatMap((o) => [o.x - beside(o), o.x + beside(o)])];
    const ys = [home.y, ...placed.flatMap((o) => [o.y - ROW, o.y + ROW])];
    let best: { x: number; y: number; cost: number } | null = null;
    for (const x of xs) {
      if (x < from || x > to) continue;
      for (const y of ys) {
        if (y < top + HEIGHT || y > bottom) continue;
        const near = placed.filter((o) => Math.abs(o.x - x) < beside(o));
        if (near.some((o) => Math.abs(o.y - y) < ROW)) continue;
        // Up is best. Sideways, or below the label of a house in front, it seems to belong to another house.
        const wrong = near.some((o) => o.y < y) ? 5 * ROW : 0;
        const cost = Math.abs(x - home.x) * 2 + Math.max(home.y - y, (y - home.y) * 2) + wrong;
        if (best && cost >= best.cost) continue;
        best = { x, y, cost };
      }
    }
    if (best) placed.push({ x: best.x, y: best.y, w });
    return { id, x: best?.x ?? home.x, y: best?.y ?? home.y, visible: !!best };
  });
}

export interface Labels {
  /** `position` is that of the camera. */
  follow(labels: Label[], position: number): void;
  select(project: string): void;
  nodes(racks: Rack[]): void;
  dispose(): void;
}

interface Options {
  view: HTMLElement;
  projects: string[];
  /** The name of the group for screen readers. */
  title: string;
  locale: string;
  onPick(project: string): void;
}

const root = () => document.documentElement;

/** The names in front of the picture. While there is room for them they replace the project buttons in the window. */
export function createLabels({ view, projects, title, locale, onPick }: Options): Labels {
  const place = (id: PlaceId) => {
    const section = view.querySelector<HTMLElement>(`#${id}`)!;
    return { section, position: Number(section.dataset.place), window: section.querySelector<HTMLElement>('[data-win]')! };
  };
  const areas = { project: { ...place('projects'), free: null as Free | null }, node: { ...place('homelab'), free: null as Free | null } };
  type Kind = keyof typeof areas;

  const tags = new Map<string, { el: HTMLElement; w: number }>();
  let last: Parameters<Labels['follow']> = [[], 0];
  let known = '';

  const layer = document.createElement('div');
  layer.className = 'labels';
  layer.dataset.labelsLayer = '';
  const group = document.createElement('div');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', title);
  layer.append(group);

  function add(id: string, el: HTMLElement, parent: HTMLElement): void {
    el.classList.add('label');
    el.dataset.label = id;
    parent.append(el);
    tags.set(id, { el, w: 0 });
    sizes.observe(el);
  }

  function measure(): void {
    for (const area of Object.values(areas)) {
      const outer = area.section.getBoundingClientRect();
      const inner = area.window.getBoundingClientRect();
      const wide = inner.width > outer.width / 2;
      const left = wide ? GAP : inner.right - outer.left + GAP;
      const bottom = (wide ? inner.top - outer.top : view.clientHeight) - GAP;
      area.free = bottom < MIN_ROWS * ROW ? null : { left, right: view.clientWidth - GAP, top: GAP, bottom };
    }
    for (const tag of tags.values()) tag.w = tag.el.offsetWidth;
    const focused = areas.project.free ? null : focusedProject();
    root().toggleAttribute('data-labels', !!areas.project.free);
    api.follow(...last);
    if (focused) focusPlain(focused);
  }

  const focusedProject = () => {
    const el = document.activeElement;
    return group.contains(el) ? el!.textContent : null;
  };
  const focusPlain = (project: string) =>
    areas.project.section
      .querySelector<HTMLElement>(`[data-house="${CSS.escape(project)}"]`)
      ?.focus({ preventScroll: true });

  const sizes = new ResizeObserver(measure);
  for (const el of [view, areas.project.window, areas.node.window]) sizes.observe(el);

  for (const project of projects) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = project;
    button.addEventListener('click', () => onPick(project));
    add(`project:${project}`, button, group);
  }
  // After the window of the projects, so that Tab comes to them from there.
  areas.project.section.after(layer);

  const api: Labels = {
    follow(labels, position) {
      last = [labels, position];
      const shown = new Set<string>();
      for (const kind of Object.keys(areas) as Kind[]) {
        const { free, position: home } = areas[kind];
        if (!free || Math.abs(position - home) > NEAR) continue;
        const here = labels.flatMap(({ id, x, y, ahead }) => {
          const tag = tags.get(id);
          return ahead && tag && id.startsWith(`${kind}:`) ? [{ id, x, y, w: tag.w }] : [];
        });
        for (const { id, x, y, visible } of layoutLabels(here, free)) {
          const { el, w } = tags.get(id)!;
          el.style.transform = `translate(${Math.round(x - w / 2)}px, ${y - HEIGHT}px)`;
          if (visible) shown.add(id);
        }
      }
      for (const [id, { el }] of tags) el.classList.toggle('is-shown', shown.has(id));
    },
    select(project) {
      for (const button of group.children) button.setAttribute('aria-pressed', String(button.textContent === project));
    },
    nodes(racks) {
      const now = JSON.stringify(racks);
      if (now === known) return;
      known = now;
      for (const [id, { el }] of tags) {
        if (!id.startsWith('node:')) continue;
        el.remove();
        tags.delete(id);
      }
      for (const { name, share, ready } of racks) {
        if (!name) continue;
        const el = document.createElement('span');
        el.textContent = name;
        // The window lists the nodes too.
        el.setAttribute('aria-hidden', 'true');
        el.classList.toggle('is-down', !ready);
        if (share !== null) {
          const used = document.createElement('em');
          used.textContent = share.toLocaleString(locale, { style: 'percent' });
          el.append(' ', used);
        }
        add(`node:${name}`, el, layer);
      }
    },
    dispose() {
      const focused = focusedProject();
      sizes.disconnect();
      layer.remove();
      root().removeAttribute('data-labels');
      if (focused) focusPlain(focused);
    },
  };
  measure();
  return api;
}
