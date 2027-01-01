import { CustomToneMapping, ShaderChunk, type WebGLRenderer } from 'three';

const PLACEHOLDER = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/** Strongly warm colors turn orange, all others grey. `toneMappingExposure` is the strength, from 0 to 1. */
const GRADE = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  float y = dot(color, vec3(.2126, .7152, .0722));
  float warm = smoothstep(.45, .8, (color.r - color.b) / max(color.r, .0001)) * step(color.g, color.r);
  vec3 graded = mix(vec3(y) * .7, y * vec3(1.95, .62, .22), warm);
  return mix(color, graded, toneMappingExposure);
}`;

/** Puts the grading into three's custom tone mapping. Throws if three has changed the function it replaces. */
export function installGrade(renderer: Pick<WebGLRenderer, 'toneMapping' | 'toneMappingExposure'>): void {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (!chunk.includes(GRADE)) {
    if (!chunk.includes(PLACEHOLDER)) throw new Error('three has another CustomToneMapping');
    ShaderChunk.tonemapping_pars_fragment = chunk.replace(PLACEHOLDER, GRADE);
  }
  renderer.toneMapping = CustomToneMapping;
  renderer.toneMappingExposure = 0;
}
