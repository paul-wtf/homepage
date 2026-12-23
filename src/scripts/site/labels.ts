import type { PlaceId } from '../../data/places';
import type { Box, Label } from '../scene/index';
import type { Rack } from '../scene/mapping';
import { GAP, HEIGHT, layoutLabels, lineTo, ROW } from './label-layout';

/** With less height above a window that takes the whole width, the labels would hide their houses. */
const MIN_ROWS = 5;
/** The distance of the camera to a place up to which its labels show. */
const NEAR = 0.3;
/** A layout takes too long for every frame. It waits until the camera rests for REST milliseconds. */
const REST = 100;
/** On a longer way of more than FAR pixels there is one every PAUSE milliseconds. */
const FAR = 40;
const PAUSE = 250;
const GLIDE = 12;

export interface Labels {
  /** The place of the page. Its labels can be reached at once, also while the camera is on its way. */
  at(place: number): void;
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
  /** Labels do not glide either then. */
  isStill(): boolean;
  onPick(project: string): void;
  /** The part of the picture for the houses, below their labels and beside the window. */
  onRoom(room: Box | null): void;
}

interface Tag {
  el: HTMLElement;
  w: number;
  line: HTMLElement | null;
  /** From where the label wants to be to the spot it got, and how far it is on its way there. */
  goal: Offset | null;
  from: Offset;
}

interface Offset {
  x: number;
  y: number;
}

const root = () => document.documentElement;

/**
 * The names in front of the picture. From its first frame on they replace the project buttons in the window, while there
 * is room for them.
 */
export function createLabels({ view, projects, title, locale, isStill, onPick, onRoom }: Options): Labels {
  const place = (id: PlaceId) => {
    const section = view.querySelector<HTMLElement>(`#${id}`)!;
    return {
      section,
      position: Number(section.dataset.place),
      window: section.querySelector<HTMLElement>('[data-win]')!,
      /** Where the window stands in the picture, null when it leaves too little room for labels. */
      covered: null as Box | null,
    };
  };
  const areas = { project: place('projects'), node: place('homelab') };
  type Kind = keyof typeof areas;

  const tags = new Map<string, Tag>();
  let live = false;
  let last: Label[] = [];
  /** x and y of the labels at the last layout and in the last frame. */
  const laid: number[] = [];
  const drawn: number[] = [];
  let laidAt = 0;
  let drawnAt = 0;
  let movedAt = 0;
  let gliding = false;
  let camera = 0;
  let here = -1;
  let known = '';

  const layer = document.createElement('div');
  layer.className = 'scene-labels';
  layer.dataset.labelsLayer = '';
  layer.dataset.belongsTo = String(areas.project.position);
  const group = document.createElement('div');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', title);
  layer.append(group);

  function add(id: string, el: HTMLElement, parent: HTMLElement, line: HTMLElement | null = null): void {
    el.classList.add('scene-label');
    el.dataset.label = id;
    parent.append(el);
    tags.set(id, { el, w: 0, line, goal: null, from: { x: 0, y: 0 } });
    sizes.observe(el);
  }

  function measure(): void {
    for (const area of Object.values(areas)) {
      const outer = area.section.getBoundingClientRect();
      const { left, right, top, bottom } = area.window.getBoundingClientRect();
      const box = { left: left - outer.left, right: right - outer.left, top: top - outer.top, bottom: bottom - outer.top };
      const wide = right - left > outer.width / 2;
      area.covered = wide && box.top < MIN_ROWS * ROW + GAP ? null : box;
    }
    for (const tag of tags.values()) tag.w = tag.el.offsetWidth;
    onRoom(roomForHouses());
    if (live) swap();
  }

  /** Between labels and plain buttons, and the focus goes along. */
  function swap(): void {
    const { covered } = areas.project;
    const label = covered && focusedPlain();
    const plain = covered ? null : focusedProject();
    root().toggleAttribute('data-labels', !!covered);
    update();
    if (label) tags.get(`project:${label}`)?.el.focus({ preventScroll: true });
    if (plain) focusPlain(plain);
  }

  function roomForHouses(): Box | null {
    const { covered } = areas.project;
    if (!covered) return null;
    const { clientWidth, clientHeight } = view;
    const wide = covered.right - covered.left > clientWidth / 2;
    const left = wide ? GAP : covered.right + GAP;
    const right = clientWidth - GAP;
    const bottom = (wide ? covered.top : clientHeight) - GAP;
    const names = projects.reduce((sum, name) => sum + tags.get(`project:${name}`)!.w + GAP, 0);
    const rows = Math.ceil(names / (right - left)) + 2;
    return { left, right, top: Math.min(rows * ROW + GAP, bottom * 0.7), bottom };
  }

  const focusedProject = () => {
    const el = document.activeElement;
    return group.contains(el) ? el!.textContent : null;
  };
  const focusedPlain = () => document.activeElement?.closest<HTMLElement>('[data-house]')?.dataset.house;
  const focusPlain = (project: string) =>
    areas.project.section
      .querySelector<HTMLElement>(`[data-house="${CSS.escape(project)}"]`)
      ?.focus({ preventScroll: true });

  const isNear = (position: number) => Math.abs(position - here) <= NEAR;

  /** How far one of the labels is at most from where it was. */
  function shift(from: number[]): number {
    if (from.length !== last.length * 2) return Infinity;
    let most = 0;
    for (let i = 0; i < last.length; i++) {
      most = Math.max(most, Math.abs(last[i].x - from[2 * i]), Math.abs(last[i].y - from[2 * i + 1]));
    }
    return most;
  }

  function keep(to: number[]): void {
    to.length = last.length * 2;
    for (let i = 0; i < last.length; i++) {
      to[2 * i] = last[i].x;
      to[2 * i + 1] = last[i].y;
    }
  }

  function update(): void {
    if (!live) return;
    keep(laid);
    laidAt = performance.now();
    layer.classList.toggle('is-near', isNear(camera));
    for (const kind of Object.keys(areas) as Kind[]) {
      const { covered, position } = areas[kind];
      const reachable = !!covered && here === position;
      const near = reachable && isNear(camera);
      const wishes = last.flatMap(({ id, x, y, ahead, box }) => {
        const tag = tags.get(id);
        return near && ahead && tag && id.startsWith(`${kind}:`) ? [{ id, x, y, w: tag.w, house: box ?? undefined }] : [];
      });
      const free = {
        left: GAP,
        right: view.clientWidth - GAP,
        top: GAP,
        bottom: view.clientHeight - GAP,
        window: covered ?? undefined,
      };
      const spots = new Map(layoutLabels(wishes, free).map((spot, i) => [spot.id, { ...spot, wish: wishes[i] }]));
      for (const [id, tag] of tags) {
        if (!id.startsWith(`${kind}:`)) continue;
        const spot = spots.get(id);
        const before = tag.goal;
        tag.goal = spot ? { x: spot.x - spot.wish.x, y: spot.y - spot.wish.y } : null;
        if (tag.goal && (!before || isStill())) tag.from = { ...tag.goal };
        // Shift+Tab comes to them from the place after.
        tag.el.classList.toggle('is-reachable', reachable || (!!covered && here === position + 1));
        tag.el.classList.toggle('is-shown', !!spot?.visible);
        tag.line?.classList.toggle('is-shown', !!spot?.visible && !!spot.line);
      }
    }
    draw(0);
  }

  /** Each label keeps its distance to what it names, and glides when that changes. */
  function draw(dt: number): void {
    gliding = false;
    for (const { id, x, y, box } of last) {
      const tag = tags.get(id);
      if (!tag?.goal) continue;
      const { el, w, line, goal, from } = tag;
      const step = Math.hypot(goal.x - from.x, goal.y - from.y) < 0.5 ? 1 : 1 - Math.exp(-dt * GLIDE);
      from.x += (goal.x - from.x) * step;
      from.y += (goal.y - from.y) * step;
      gliding ||= step < 1;
      const [atX, atY] = [x + from.x, Math.round(y + from.y)];
      el.style.transform = `translate(${Math.round(atX - w / 2)}px, ${atY - HEIGHT}px)`;
      if (!line || !box) continue;
      const { from: start, to: end } = lineTo({ x, y: box.top }, atX, atY, w);
      const [dx, dy] = [end.x - start.x, end.y - start.y];
      line.style.height = `${Math.hypot(dx, dy)}px`;
      line.style.transform = `translate(${start.x}px, ${start.y}px) rotate(${Math.atan2(-dx, dy)}rad)`;
    }
  }

  const sizes = new ResizeObserver(measure);
  for (const el of [view, areas.project.window, areas.node.window]) sizes.observe(el);

  for (const project of projects) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = project;
    button.addEventListener('click', () => onPick(project));
    const line = document.createElement('span');
    line.className = 'scene-label-line';
    line.dataset.line = `project:${project}`;
    group.before(line);
    add(`project:${project}`, button, group, line);
  }
  // After the window of the projects, so that Tab comes to them from there.
  areas.project.section.after(layer);
  measure();

  return {
    at(place) {
      here = place;
      update();
    },
    follow(labels, position) {
      const now = performance.now();
      const dt = (now - drawnAt) / 1000;
      drawnAt = now;
      const changed = labels !== last || isNear(position) !== isNear(camera);
      last = labels;
      camera = position;
      const moved = shift(drawn) > 0.05;
      if (moved) movedAt = now;
      keep(drawn);
      if (!live) {
        live = true;
        return swap();
      }
      if (changed) return update();
      if (!isNear(position)) return;
      const off = shift(laid);
      const settled = isStill() || now - movedAt > REST;
      if (off > 0.5 && (settled || (off > FAR && now - laidAt > PAUSE))) update();
      if (moved || gliding) draw(dt);
    },
    select(project) {
      for (const button of group.children) button.setAttribute('aria-pressed', String(button.textContent === project));
    },
    nodes(racks) {
      const shown = racks.flatMap(({ name, share, ready }) =>
        name ? [{ name, ready, used: share?.toLocaleString(locale, { style: 'percent' }) }] : []
      );
      const now = JSON.stringify(shown);
      if (now === known) return;
      known = now;
      for (const [id, { el }] of tags) {
        if (!id.startsWith('node:')) continue;
        sizes.unobserve(el);
        el.remove();
        tags.delete(id);
      }
      for (const { name, ready, used } of shown) {
        if (tags.has(`node:${name}`)) continue;
        const el = document.createElement('span');
        el.textContent = name;
        // The window lists the nodes too.
        el.setAttribute('aria-hidden', 'true');
        el.classList.toggle('is-down', !ready);
        if (used) {
          const share = document.createElement('em');
          share.textContent = used;
          el.append(' ', share);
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
}
