import { PANES, PLACES, type PlaceId } from '../../data/places';
import { projects } from '../../data/projects';

export interface Target {
  place: number;
  pane?: string;
  project?: string;
  text?: 'til' | 'changelog';
}

const at = (place: PlaceId, rest: Omit<Target, 'place'> = {}): Target => ({ place: PLACES.indexOf(place), ...rest });

const anchors = new Map<string, Target>([
  ['top', at('start')],
  ...PLACES.map((id): [string, Target] => [id, at(id)]),
  ...(['setup', 'sidefacts'] as const).flatMap((place) =>
    PANES[place].map((pane): [string, Target] => [pane, at(place, { pane })])
  ),
  ['til', at('about', { text: 'til' })],
  ['changelog', at('setup', { pane: 'tools', text: 'changelog' })],
]);

export function parseHash(hash: string): Target | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return null;
  }
  const [head, ...rest] = id.split('/');
  if (head !== 'projects' || !rest.length) return anchors.get(id) ?? null;
  const name = rest.join('/').toLowerCase();
  const project = projects.find((p) => p.name.toLowerCase() === name)?.name;
  return at('projects', project ? { project } : {});
}
