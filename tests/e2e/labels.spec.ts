import { test, expect } from '@playwright/test';
import { layoutLabels, ROW } from '../../src/scripts/site/label-layout';

type Input = Parameters<typeof layoutLabels>[0];
type Free = Parameters<typeof layoutLabels>[1];

const label = (id: string, x: number, y: number, w = 100) => ({ id, x, y, w });

function expectTidy(labels: Input, free: Free): void {
  const placed = layoutLabels(labels, free);
  expect(placed.map(({ id }) => id)).toEqual(labels.map(({ id }) => id));
  placed.forEach((a, i) => {
    const { w } = labels[i];
    expect(a.visible, a.id).toBe(true);
    expect(a.x - w / 2, a.id).toBeGreaterThanOrEqual(free.left);
    expect(a.x + w / 2, a.id).toBeLessThanOrEqual(free.right);
    if (free.top !== undefined) expect(a.y - ROW, a.id).toBeGreaterThanOrEqual(free.top - 6);
    if (free.bottom !== undefined) expect(a.y, a.id).toBeLessThanOrEqual(free.bottom);
    for (const [j, b] of placed.entries()) {
      if (j <= i) continue;
      const apart = Math.abs(a.x - b.x) >= (w + labels[j].w) / 2 || Math.abs(a.y - b.y) >= ROW;
      expect(apart, `${a.id} and ${b.id}`).toBe(true);
    }
  });
}

test.describe('layoutLabels', () => {
  const FREE = { left: 500, right: 1400 };

  test('leaves labels with room around them where they are', () => {
    const labels = [label('a', 600, 300), label('b', 900, 310), label('c', 1200, 500)];
    expect(layoutLabels(labels, FREE)).toEqual(labels.map(({ id, x, y }) => ({ id, x, y, visible: true })));
  });

  test('pushes a label back into the free area', () => {
    const [left, right] = layoutLabels([label('a', 200, 300), label('b', 1390, 300)], FREE);
    expect(left).toEqual({ id: 'a', x: 550, y: 300, visible: true });
    expect(right).toEqual({ id: 'b', x: 1350, y: 300, visible: true });
  });

  test('moves the later one of two labels up', () => {
    const [front, back] = layoutLabels([label('front', 700, 300), label('back', 720, 290)], FREE);
    expect(front).toEqual({ id: 'front', x: 700, y: 300, visible: true });
    expect(back).toEqual({ id: 'back', x: 720, y: 300 - ROW, visible: true });
  });

  test('does not put a label below that of a house in front of it', () => {
    const [front, back] = layoutLabels([label('front', 700, 300), label('back', 740, 300 + ROW + 2)], FREE);
    expect(front).toEqual({ id: 'front', x: 700, y: 300, visible: true });
    expect(back).toEqual({ id: 'back', x: 740, y: 300 - ROW, visible: true });
  });

  test('keeps labels apart and inside, also when all want the same spot', () => {
    expectTidy(Array.from({ length: 12 }, (_, i) => label(`l${i}`, 900, 400)), FREE);
    expectTidy(Array.from({ length: 12 }, (_, i) => label(`l${i}`, 480 + i * 9, 400 - i * 7, 60 + i * 10)), FREE);
  });

  test('finds room for seven labels in the upper part of a small phone', () => {
    const free = { left: 6, right: 294, top: 6, bottom: 216 };
    const widths = [62, 76, 69, 92, 100, 100, 96];
    expectTidy(widths.map((w, i) => label(`l${i}`, 150, 120, w)), free);
    expectTidy(widths.map((w, i) => label(`l${i}`, 40 * i, 300 - i * 60, w)), free);
  });

  test('hides what does not fit', () => {
    const free = { left: 0, right: 110, top: 0, bottom: 2 * ROW };
    const shown = layoutLabels([1, 2, 3, 4].map((n) => label(`l${n}`, 50, 60)), free).filter(({ visible }) => visible);
    expect(shown).toHaveLength(2);
    const [wide] = layoutLabels([label('wide', 50, 60, 140)], free);
    expect(wide.visible).toBe(false);
  });

  test.describe('with houses', () => {
    const free = { left: 0, right: 1000, top: 0, bottom: 600 };
    const named = (id: string, x: number, roof: number, w = 100, size = 60) => ({
      ...label(id, x, roof - 6, w),
      house: { left: x - size / 2, right: x + size / 2, top: roof, bottom: roof + size },
    });
    const spotOf = (labels: Input, id: string, at: Free = free) => layoutLabels(labels, at).find((spot) => spot.id === id)!;

    test('needs no line right above the own house', () => {
      const placed = layoutLabels([named('a', 200, 300), named('b', 500, 320)], free);
      expect(placed.map(({ x, y, line }) => ({ x, y, line }))).toEqual([
        { x: 200, y: 294, line: undefined },
        { x: 500, y: 314, line: undefined },
      ]);
    });

    test('draws a line to the own roof when labels had to move away', () => {
      const placed = layoutLabels([named('a', 200, 300, 160), named('b', 240, 300, 160)], free);
      for (const [i, { y, line }] of placed.entries()) {
        expect(line!.from.y).toBe(y);
        expect(line!.to).toEqual({ x: [200, 240][i], y: 302 });
      }
    });

    test('keeps off the houses of the others', () => {
      const small = named('behind', 230, 330, 100, 30);
      const front = named('front', 200, 280, 60, 100);
      const { x, y } = spotOf([front, small], 'behind');
      const over = x - 50 < front.house.right && x + 50 > front.house.left && y - 26 < front.house.bottom && y > front.house.top;
      expect(over).toBe(false);
    });

    test('goes around the window and not around its whole column', () => {
      const window = { left: 0, right: 400, top: 0, bottom: 200 };
      expect(spotOf([named('below', 200, 300)], 'below', { ...free, window })).toMatchObject({ x: 200, y: 294 });
      const { x, y, line } = spotOf([named('close', 380, 210)], 'close', { ...free, window });
      expect(x - 50 >= window.right || y - 26 >= window.bottom).toBe(true);
      expect(line).toBeDefined();
    });
  });
});
