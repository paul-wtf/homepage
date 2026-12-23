import type { PaneId, PlaceId } from '../../data/places';
import { latest, subscribe } from '../live/status';

export const isListed = (pane: PaneId): boolean => pane !== 'music' || !!latest()?.week;

export interface Panes {
  show(place: PlaceId, pane: string): boolean;
  selectProject(name: string, opts?: { focus?: boolean }): boolean;
  nextProject(): void;
  /** The place the visitor is at now. */
  visit(place: PlaceId): void;
  readonly project: string;
  readonly sidefact: string;
  /** False until a visitor picks one. */
  readonly projectChosen: boolean;
  /** Also when the one that is shown already is picked again. */
  onChange(cb: (state: { place: PlaceId; pane: string }) => void): void;
}

interface Item {
  name: string;
  panel: HTMLElement;
  control: HTMLButtonElement;
}

interface Group {
  place: PlaceId;
  items: Item[];
  active: Item;
}

export function createPanes(root: ParentNode): Panes {
  const listeners: ((state: { place: PlaceId; pane: string }) => void)[] = [];
  const groups = new Map<PlaceId, Group>();
  let chosen = false;
  let musicWanted = false;

  for (const box of root.querySelectorAll<HTMLElement>('.panes')) {
    const section = box.closest<HTMLElement>('[data-place]')!;
    const items = [...box.children].map((el) => {
      const panel = el as HTMLElement;
      const { pane, projectPane } = panel.dataset;
      const selector = pane ? `[aria-controls="${pane}"]` : `[data-house="${CSS.escape(projectPane!)}"]`;
      return { name: (pane ?? projectPane)!, panel, control: section.querySelector<HTMLButtonElement>(selector)! };
    });
    const group: Group = { place: section.id as PlaceId, items, active: items[0] };
    groups.set(group.place, group);
    for (const item of items) {
      item.control.addEventListener('click', () => pick(group, item));
      item.panel.addEventListener('beforematch', () => pick(group, item));
    }
    render(group);
    box.dataset.ready = '';
  }

  const projects = groups.get('projects')!;
  const music = groups.get('sidefacts')!.items.find((i) => i.name === 'music')!;

  function render({ items, active }: Group): void {
    for (const item of items) {
      const on = item === active;
      if (on) item.panel.removeAttribute('hidden');
      else item.panel.setAttribute('hidden', item.control.hidden ? '' : 'until-found');
      if (item.control.role === 'tab') {
        item.control.setAttribute('aria-selected', String(on));
        item.control.tabIndex = on ? 0 : -1;
      } else {
        item.control.setAttribute('aria-pressed', String(on));
      }
    }
  }

  function activate(group: Group, item: Item): void {
    if (group.active === item) return;
    group.active = item;
    render(group);
    centre(item.control);
    announce(group);
  }

  /** On a touch screen the controls stand in one line that scrolls. `scrollIntoView` would move the page too. */
  function centre({ parentElement: line, offsetLeft, offsetWidth }: HTMLElement): void {
    line!.scrollTo({ left: offsetLeft - (line!.clientWidth - offsetWidth) / 2, behavior: 'instant' });
  }

  function announce({ place, active }: Group): void {
    for (const cb of listeners) cb({ place, pane: active.name });
  }

  function pick(group: Group, item: Item): void {
    if (group === projects) chosen = true;
    if (group.place === 'sidefacts') musicWanted = false;
    if (group.active === item) announce(group);
    else activate(group, item);
    item.panel.closest('[data-win]')?.scrollTo({ top: 0, behavior: 'instant' });
  }

  function step(group: Group, direction: 1 | -1): Item {
    const usable = group.items.filter((i) => !i.control.hidden);
    return usable[(usable.indexOf(group.active) + direction + usable.length) % usable.length];
  }

  function onTabKey(group: Group, e: KeyboardEvent): void {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const usable = group.items.filter((i) => !i.control.hidden);
    const targets: Record<string, () => Item> = {
      ArrowRight: () => step(group, 1),
      ArrowLeft: () => step(group, -1),
      Home: () => usable[0],
      End: () => usable[usable.length - 1],
    };
    const target = targets[e.key]?.();
    if (!target) return;
    e.preventDefault();
    pick(group, target);
    target.control.focus({ preventScroll: true });
  }

  function find(place: PlaceId, name: string): [Group, Item] | null {
    const group = groups.get(place);
    const item = group?.items.find((i) => i.name === name && !i.control.hidden);
    return group && item ? [group, item] : null;
  }

  function followWeek(): void {
    const group = groups.get('sidefacts')!;
    const gone = !isListed('music');
    if (music.control.hidden === gone) return;
    const focused = music.control === document.activeElement || music.panel.contains(document.activeElement);
    music.control.hidden = gone;
    if (musicWanted) return pick(group, music);
    if (group.active !== music) return render(group);
    const [first] = group.items;
    activate(group, first);
    if (focused) first.control.focus({ preventScroll: true });
  }

  for (const group of groups.values()) {
    if (group === projects) continue;
    for (const { control } of group.items) control.addEventListener('keydown', (e) => onTabKey(group, e));
  }
  root.querySelector('[data-next-house]')?.addEventListener('click', () => nextProject());
  subscribe(followWeek);
  followWeek();

  function nextProject(): void {
    pick(projects, step(projects, 1));
  }

  return {
    show(place, pane) {
      const found = find(place, pane);
      if (found) pick(...found);
      else if (pane === music.name) musicWanted = true;
      return !!found;
    },
    selectProject(name, { focus = false } = {}) {
      const found = find('projects', name);
      if (!found) return false;
      pick(...found);
      if (focus) found[1].panel.focus({ preventScroll: true });
      return true;
    },
    nextProject,
    visit(place) {
      if (place !== 'sidefacts') musicWanted = false;
    },
    get project() {
      return projects.active.name;
    },
    get sidefact() {
      return groups.get('sidefacts')!.active.name;
    },
    get projectChosen() {
      return chosen;
    },
    onChange: (cb) => void listeners.push(cb),
  };
}
