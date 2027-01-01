import { test, expect } from '@playwright/test';
import { CustomToneMapping, NoToneMapping, ShaderChunk, type ToneMapping } from 'three';
import { installGrade } from '../../src/scripts/scene/grade';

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
