import { test, expect } from '@playwright/test';
import { projects } from '../../src/data/projects';
import { rackLayout } from '../../src/scripts/scene/room';
import { PLOTS } from '../../src/scripts/scene/village';

type Point = [x: number, z: number];

const box = (x: number, z: number, width: number, depth: number, turn = 0): Point[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const [dx, dz] = [(a * width) / 2, (b * depth) / 2];
    return [x + dx * Math.cos(turn) + dz * Math.sin(turn), z - dx * Math.sin(turn) + dz * Math.cos(turn)];
  });

/** The widest gap between two convex shapes along the sides of both, negative when they overlap. */
function gap(a: Point[], b: Point[]): number {
  const sides = [a, b].flatMap((shape) =>
    shape.map(([x, z], i) => {
      const [nx, nz] = shape[(i + 1) % shape.length];
      const length = Math.hypot(nx - x, nz - z);
      return [(nz - z) / length, (x - nx) / length];
    })
  );
  return Math.max(
    ...sides.map(([dx, dz]) => {
      const [pa, pb] = [a, b].map((shape) => shape.map(([x, z]) => x * dx + z * dz));
      return Math.max(Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb));
    })
  );
}

test.describe('plots of the village', () => {
  const ROOF = { width: 6.4, depth: 5.6 };
  const houses = PLOTS.map(([x, z, scale, turn]) => box(x, z, ROOF.width * scale, ROOF.depth * scale, turn));

  test('are twelve, and the first seven are those of the prototype', () => {
    expect(PLOTS).toHaveLength(12);
    expect(PLOTS.length).toBeGreaterThanOrEqual(projects.length);
    expect(PLOTS.slice(0, 7)).toEqual([
      [-5, -9, 1.18, 0.12],
      [8, -11, 1.18, -0.16],
      [-17, -13, 1.02, 0.3],
      [-25, -7, 0.8, 0.45],
      [18, -21, 0.86, -0.35],
      [1, -23, 0.9, 0.05],
      [-13, -27, 0.95, 0.2],
    ]);
  });

  test('keep the houses apart', () => {
    houses.forEach((a, i) => {
      for (const [j, b] of houses.entries()) if (j > i) expect(gap(a, b), `${i} and ${j}`).toBeGreaterThan(0.5);
    });
  });

  test('stay clear of the plant, the workshop, the woods and the cut', () => {
    for (const [i, house] of houses.entries()) {
      expect(gap(house, box(-48, -5.2, 19, 10)), `${i} and the plant`).toBeGreaterThan(1);
      expect(gap(house, box(40, -5.5, 17.6, 10.6)), `${i} and the workshop`).toBeGreaterThan(1);
      for (const [, z] of house) {
        expect(z, `${i}`).toBeLessThan(-1);
        expect(z, `${i}`).toBeGreaterThan(-36);
      }
    }
  });
});

test.describe('rackLayout', () => {
  const WIDTH = 5.4;

  for (const count of [1, 3, 4, 8, 12]) {
    test(`${count} racks stand apart from each other in the middle of the room`, () => {
      const racks = rackLayout(count);
      expect(racks).toHaveLength(count);
      const ends = racks.map(({ x, scale }) => [x - (WIDTH * scale) / 2, x + (WIDTH * scale) / 2]);
      expect(ends[0][0]).toBeGreaterThan(-17);
      expect(ends[count - 1][1]).toBeLessThan(17);
      expect(ends[0][0] + ends[count - 1][1]).toBeCloseTo(0);
      for (let i = 1; i < count; i++) expect(ends[i][0] - ends[i - 1][1]).toBeGreaterThan(0.5);
      for (const { scale } of racks) {
        expect(scale).toBeGreaterThan(0);
        expect(scale).toBeLessThanOrEqual(1);
      }
    });
  }

  test('no racks need no room', () => expect(rackLayout(0)).toEqual([]));
});
