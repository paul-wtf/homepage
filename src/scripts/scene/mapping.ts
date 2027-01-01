import type { Cluster, ProjectState, Status } from '../live/status';
import { moonPhase } from '../wallpaper/moon';
import { berlinMinutes, sceneFor, type Scene, type WallpaperPreview } from '../wallpaper/scene';
import { KEYFRAME_SUN, lightAt, sunTimes, type Light } from './daylight';

export interface Rack {
  name: string | null;
  share: number | null;
  ready: boolean;
}

export interface SceneValues {
  light: Light;
  /** 1 draws the landscape grey. */
  grade: 0 | 1;
  moon: number;
  sky: { clouds: 0 | 1; fog: boolean; rain: Scene['intensity']; snow: Scene['intensity']; storm: boolean };
  /** Snow on the ground. */
  ground: boolean;
  /** 0 to 1. */
  load: number;
  racks: Rack[];
  houses: Record<string, 'lit' | 'dark' | 'faint'>;
}

const PREVIEW_MINUTES = { day: 12 * 60, golden: 16 * 60, twilight: 17 * 60 + 36, night: 0 };
const IDLE_LOAD = 0.15;
const BLANK_RACKS = 3;

const clamp = (n: number) => Math.min(1, Math.max(0, n));

function racks(cluster: Cluster | null): Rack[] {
  if (!cluster?.nodes.length) {
    return Array.from({ length: BLANK_RACKS }, () => ({ name: null, share: null, ready: true }));
  }
  return cluster.nodes.map(({ name, ready, storage_used: used, storage_total: total }) => ({
    name,
    share: used !== null && total ? clamp(used / total) : null,
    ready: ready !== false,
  }));
}

function house(live: boolean, state: ProjectState | undefined): SceneValues['houses'][string] {
  if (!live) return 'faint';
  return state === 'down' ? 'dark' : 'lit';
}

export function sceneValues(
  status: Status | null,
  projects: { name: string; live: boolean }[],
  now: Date,
  preview: WallpaperPreview | null,
  grade: 0 | 1 = 0
): SceneValues {
  const weather = status?.weather ?? null;
  const scene = preview ? preview.scene : sceneFor(weather);
  const light = preview
    ? lightAt(PREVIEW_MINUTES[preview.scene.light ?? preview.scene.sky], KEYFRAME_SUN, grade)
    : lightAt(berlinMinutes(now), sunTimes(weather, now), grade);
  const depth = preview ? null : (weather?.snow_cm ?? null);
  const cpu = status?.server?.cpu_pct;
  return {
    light: scene?.dim ? { ...light, stars: 0 } : light,
    grade,
    moon: preview?.moon ?? moonPhase(now),
    sky: {
      clouds: scene?.dim ? 1 : 0,
      fog: scene?.weather === 'fog',
      rain: scene?.weather === 'rain' ? scene.intensity : 0,
      snow: scene?.weather === 'snow' ? scene.intensity : 0,
      storm: scene?.storm ?? false,
    },
    ground: depth === null ? scene?.weather === 'snow' : depth >= 1,
    load: cpu === undefined ? IDLE_LOAD : clamp(cpu / 100),
    racks: racks(status?.cluster ?? null),
    houses: Object.fromEntries(projects.map(({ name, live }) => [name, house(live, status?.projects?.[name])])),
  };
}
