import { test, expect } from '@playwright/test';
import { CustomToneMapping, Mesh, MeshBasicMaterial, NoToneMapping, ShaderChunk, type ToneMapping } from 'three';
import { installGrade } from '../../src/scripts/scene/grade';
import { createKit } from '../../src/scripts/scene/kit';
import { buildYard } from '../../src/scripts/scene/yard';

const original = ShaderChunk.tonemapping_pars_fragment;
const fresh = (): { toneMapping: ToneMapping; toneMappingExposure: number } => ({
  toneMapping: NoToneMapping,
  toneMappingExposure: 1,
});
const count = (text: string) => ShaderChunk.tonemapping_pars_fragment.split(text).length - 1;

test.beforeEach(() => void (ShaderChunk.tonemapping_pars_fragment = original));
test.afterAll(() => void (ShaderChunk.tonemapping_pars_fragment = original));

test('puts the grading into the custom tone mapping once, and starts without it', () => {
  for (const renderer of [fresh(), fresh()]) {
    installGrade(renderer);
    expect(renderer).toEqual({ toneMapping: CustomToneMapping, toneMappingExposure: 0 });
    expect(count('vec3 CustomToneMapping(')).toBe(1);
    expect(count('return mix(color, graded, toneMappingExposure);')).toBe(1);
  }
});

test('refuses a three.js that words the function differently', () => {
  ShaderChunk.tonemapping_pars_fragment = original.replace('vec3 CustomToneMapping( vec3 color )', 'vec3 CustomToneMapping(vec3 c)');
  expect(ShaderChunk.tonemapping_pars_fragment).not.toBe(original);
  expect(() => installGrade(fresh())).toThrow(/CustomToneMapping/);
});

test.describe('the yard', () => {
  /** Enough of a canvas for the kit, which draws its textures on one. */
  const canvas = () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }) });

  test.beforeAll(() => void Object.assign(globalThis, { document: { createElement: canvas } }));
  test.afterAll(() => void Reflect.deleteProperty(globalThis, 'document'));

  // In the picture the rear lights are only a few pixels wide.
  test('gives the rear lights and the pale flames another color, and their own back', () => {
    const kit = createKit(false);
    const { group } = buildYard(kit);
    const colors = () => {
      const all: string[] = [];
      group.traverse((object) => {
        if (object instanceof Mesh && object.material instanceof MeshBasicMaterial) all.push(object.material.color.getHexString());
      });
      return all;
    };
    const paint = (ember: string | null) =>
      kit.paint({ teal: '#fff', yellow: '#fff', red: '#fff', green: '#fff', sky: '#fff', palette: [], ember });

    const own = colors();
    paint('#e78a53');
    const changed = colors().flatMap((color, i) => (color === own[i] ? [] : [[own[i], color]]));
    expect(changed).toEqual([
      ['f38ba8', 'e78a53'],
      ['f9e2af', 'e78a53'],
      ['f38ba8', 'e78a53'],
    ]);
    paint(null);
    expect(colors()).toEqual(own);
  });
});
