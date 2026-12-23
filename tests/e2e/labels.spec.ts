import { test, expect } from '@playwright/test';
import { layoutLabels, ROW } from '../../src/scripts/site/labels';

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
});
