import { readdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { NARROW } from '../../src/data/breakpoint';

test('the styles use the breakpoint that the camera and the pictures use', () => {
  const styles = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => /\.(astro|css)$/.test(name));
  const uses = styles.flatMap((name) => {
    const count = readFileSync(`src/${name}`, 'utf8').split(`@media ${NARROW}`).length - 1;
    return count ? [[name, count]] : [];
  });
  expect(Object.fromEntries(uses)).toEqual({
    'components/HomePage.astro': 1,
    'components/places/Place.astro': 1,
    'components/places/Start.astro': 1,
    'components/places/Window.astro': 2,
  });
});
