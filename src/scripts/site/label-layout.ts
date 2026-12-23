import type { Box } from '../scene/index';

interface Wish {
  id: string;
  /** The middle of the label. */
  x: number;
  /** Its lower edge. */
  y: number;
  w: number;
  /** What it names. Labels keep off the houses of the others. */
  house?: Box;
}

interface Free {
  left: number;
  right: number;
  top?: number;
  bottom?: number;
  /** Something in the free area that no label may cover. */
  window?: Box;
}

interface Point {
  x: number;
  y: number;
}
interface Line {
  from: Point;
  to: Point;
}

export interface Placed {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  /** To the roof, where the label does not stand right above its house. */
  line?: Line;
}

interface Taken {
  x: number;
  y: number;
  w: number;
  box: Box;
  line?: Line;
  cost: number;
}

/** As in the style sheet. */
export const HEIGHT = 26;
export const GAP = 6;
export const ROW = HEIGHT + GAP;
/** How far from its spot a label still counts as standing there. */
const CLOSE = 10;

/** In pixels of detour that would be as bad. */
const COST = { hidden: 1e5, notAbove: 3000, otherHouse: 2000, lineOverLabel: 1500, linesCross: 1500, lineOverHouse: 20, line: 12 };
const ROUNDS = 5;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const overlap = (a: Box, b: Box, gap = 0) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

const distance = (a: Box, b: Box) =>
  Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));

const side = ({ from, to }: Line, { x, y }: Point) => Math.sign((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x));

const cross = (a: Line, b: Line) => side(a, b.from) * side(a, b.to) < 0 && side(b, a.from) * side(b, a.to) < 0;

function passes({ from, to }: Line, box: Box): boolean {
  let start = 0;
  let end = 1;
  for (const [at, way, low, high] of [
    [from.x, to.x - from.x, box.left, box.right],
    [from.y, to.y - from.y, box.top, box.bottom],
  ]) {
    if (!way) {
      if (at <= low || at >= high) return false;
      continue;
    }
    const [a, b] = [(low - at) / way, (high - at) / way];
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
  }
  return start < end;
}

/** From the lower edge of a label to a roof. `x` and `y` are those of the label. */
export function lineTo(roof: Point, x: number, y: number, w: number): Line {
  const reach = Math.max(0, w / 2 - CLOSE);
  return { from: { x: clamp(roof.x, x - reach, x + reach), y }, to: { x: roof.x, y: roof.y + 2 } };
}

/** The best spot for a label among those that have theirs. */
function findSpot({ x: wishX, y: wishY, w, house }: Wish, taken: Taken[], free: Free, houses: Box[]): Taken | null {
  const { left, right, top = -Infinity, bottom = Infinity, window } = free;
  const [from, to] = [left + w / 2, right - w / 2];
  const home = { x: clamp(Math.round(wishX), from, to), y: clamp(Math.round(wishY), top + HEIGHT, bottom) };
  // From anywhere above its house a label can drop a line straight down.
  const reach = house ? Math.max(0, w / 2 - CLOSE) : 0;
  const others = house ? houses.filter((other) => other !== house) : [];
  const beside = (o: { w: number }) => (o.w + w) / 2 + GAP;

  function lineFrom(x: number, y: number, box: Box): Line | undefined {
    if (!house) return undefined;
    const above = Math.abs(x - wishX) <= reach && Math.abs(y - wishY) <= CLOSE;
    const own = distance(box, house);
    if (above && others.every((other) => distance(box, other) > own)) return undefined;
    return lineTo({ x: wishX, y: house.top }, x, y, w);
  }

  const xs = [home.x, home.x - reach, home.x + reach];
  const ys = [home.y];
  for (const o of taken) {
    xs.push(o.x - beside(o), o.x + beside(o));
    ys.push(o.y - ROW, o.y + ROW);
    if (o.line) xs.push(o.line.to.x - GAP - w / 2, o.line.to.x + GAP + w / 2);
  }
  for (const other of others) {
    xs.push(other.left - GAP - w / 2, other.right + GAP + w / 2);
    ys.push(other.top - GAP);
  }
  if (window) {
    xs.push(window.right + GAP + w / 2);
    ys.push(window.top - GAP);
  }

  // The cheapest first, so that the search can stop early.
  const across = [...new Set(xs)]
    .filter((x) => x >= from && x <= to)
    .map((x) => {
      const aside = Math.abs(x - home.x);
      return { x, detour: Math.min(aside, reach) * 0.3 + Math.max(0, aside - reach) * 2 };
    })
    .sort((a, b) => a.detour - b.detour);
  const along = [...new Set(ys)]
    .filter((y) => y >= top + HEIGHT && y <= bottom)
    .map((y) => ({ y, detour: Math.max(home.y - y, (y - home.y) * 2) }))
    .sort((a, b) => a.detour - b.detour);

  let best: Taken | null = null;
  for (const { x, detour } of across) {
    for (const { y, detour: up } of along) {
      let cost = detour + up;
      if (best && cost >= best.cost) break;
      const box = { left: x - w / 2, right: x + w / 2, top: y - HEIGHT, bottom: y };
      if (window && overlap(box, window, GAP - 1)) continue;
      const near = taken.filter((o) => Math.abs(o.x - x) < beside(o));
      if (near.some((o) => Math.abs(o.y - y) < ROW)) continue;
      // Below the label of a house in front it seems to belong to that one.
      if (!house && near.some((o) => o.y < y)) cost += 5 * ROW;
      if (house && y > house.top) cost += COST.notAbove;
      const line = lineFrom(x, y, box);
      if (line) cost += COST.line;
      for (const other of others) {
        if (overlap(box, other)) cost += COST.otherHouse;
        if (line && passes(line, other)) cost += COST.lineOverHouse;
      }
      for (const o of taken) {
        if (line && passes(line, o.box)) cost += COST.lineOverLabel;
        if (o.line && passes(o.line, box)) cost += COST.lineOverLabel;
        if (o.line && line && cross(o.line, line)) cost += COST.linesCross;
      }
      if (best && cost >= best.cost) continue;
      best = { x, y, w, box, line, cost };
    }
  }
  return best;
}

/** One after the other. Those with houses then move again, now that they know the spots of the others. */
function layoutIn(order: Wish[], free: Free, houses: Box[]) {
  const spots = new Map<string, Taken>();
  let sum = 0;
  for (let round = 0; round < (houses.length ? ROUNDS : 1); round++) {
    const before = sum;
    sum = 0;
    for (const wish of order) {
      spots.delete(wish.id);
      const spot = findSpot(wish, [...spots.values()], free, houses);
      if (spot) spots.set(wish.id, spot);
      sum += spot?.cost ?? COST.hidden;
    }
    if (round > 1 && sum === before) break;
  }
  return { spots, sum };
}

/** Without houses the first labels get the best spots. */
export function layoutLabels(labels: Wish[], free: Free): Placed[] {
  const houses = labels.flatMap(({ house }) => house ?? []);
  let best = layoutIn(labels, free, houses);
  const attempt = (order: Wish[]) => {
    const next = layoutIn(order, free, houses);
    if (next.sum < best.sum) best = next;
  };
  if (houses.length) {
    const across = [...labels].sort((a, b) => a.x - b.x);
    for (const order of [[...labels].reverse(), across, [...across].reverse()]) attempt(order);
    for (const first of labels) {
      if (best.sum < COST.linesCross) break;
      attempt([first, ...labels.filter((label) => label !== first)]);
    }
  }
  const { spots } = best;
  return labels.map(({ id, x, y, w }) => {
    const spot = spots.get(id);
    if (spot) return { id, x: spot.x, y: spot.y, visible: true, line: spot.line };
    const { left, right, top = -Infinity, bottom = Infinity } = free;
    return { id, x: clamp(x, left + w / 2, right - w / 2), y: clamp(y, top + HEIGHT, bottom), visible: false };
  });
}
