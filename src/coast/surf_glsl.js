// Surf.at() in the language of the GPU, term for term: surf.js is the reference, tests/coast/surf_glsl.test.mjs compares the two.
// Vertices ask for the height of the water, pixels for its foam. Needs the uniform block of the renderer only for the time.

import { SEA, SHORE } from './params.js';
import { DX, SHARPEST } from './surf.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/** @param {import('./surf.js').Surf} surf */
export function surfGlsl(surf) {
  const count = surf.height.length;
  return `
uniform sampler2D u_surf; // Surf.image()
const float TAU = 6.283185307179586;

float lattice(int i, int j, uint seed) {
  uint h = uint(i) * 0x27d4eb2du ^ uint(j) * 0x165667b1u ^ seed;
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  return float(h ^ (h >> 16u)) / 4294967295.0;
}
float noise2(float x, float y, uint seed) {
  vec2 cell = floor(vec2(x, y));
  vec2 t = vec2(x, y) - cell;
  t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  int i = int(cell.x);
  int j = int(cell.y);
  float a = lattice(i, j, seed);
  float b = lattice(i + 1, j, seed);
  float c = lattice(i, j + 1, seed);
  float d = lattice(i + 1, j + 1, seed);
  return a + (b - a) * t.x + (c - a) * t.y + (a - b - c + d) * t.x * t.y;
}

// Wave height, delay, depth of still water, sharpness of the crests at a distance offshore.
vec4 surfTable(float off) {
  float u = clamp(off / ${f(DX)}, 0.0, ${f(count - 1.001)});
  int i = int(u);
  vec4 here = mix(texelFetch(u_surf, ivec2(i, 0), 0), texelFetch(u_surf, ivec2(i + 1, 0), 0), u - float(i));
  if (off < 0.0) here.z = ${f(surf.level - SEA.level - SHORE.highWater)} - ${f(SHORE.bermHeight - SHORE.highWater)} * (1.0 - exp(off * ${f(SHORE.foreshoreSlope / (SHORE.bermHeight - SHORE.highWater))}));
  return here;
}
// Crests are neither straight nor exactly parallel to the beach. In periods.
float crestShift(float along) {
  return along / 900.0 + 0.45 * noise2(along / 55.0, 0.0, ${surf.seed + 1}u);
}
float swash(float along, float t, float shift) {
  float cycles = t / ${f(surf.period)} + ${f(surf.delay[Math.round(surf.waterlineAt / DX)])} + shift;
  float p = cycles - floor(cycles);
  float run = p < 0.32 ? sin(p / 0.32 * (0.25 * TAU)) : pow(max(cos((p - 0.32) / 0.68 * (0.25 * TAU)), 0.0), 1.4);
  float size = 0.6 + 0.4 * noise2(along / 35.0, t / ${f(surf.period * 2.7)}, ${surf.seed + 3}u);
  return ${f(SEA.swashLow)} + ${f(SEA.swashHigh - SEA.swashLow)} * run * size;
}
// Height of the water at a distance offshore and a place along the shore.
float seaHeight(float off, float along, float t, float shift) {
  vec4 at = surfTable(off);
  float cycles = t / ${f(surf.period)} + at.y + shift;
  float theta = (cycles - floor(cycles)) * TAU;
  float crest = 0.5 + 0.5 * cos(theta + 0.45 * at.w * cos(theta));
  float power = 1.0 + at.w * ${f(SHARPEST - 1)};
  float height = at.x * (0.72 + 0.4 * noise2(cycles * 0.8, along / 70.0, ${surf.seed}u));
  float mean = texelFetch(u_surf, ivec2(int(floor(at.w * 30.0 + 0.5)), 1), 0).x;
  float wave = height * (pow(max(crest, 0.0), power) - mean);
  float sheet = 1.0 - smoothstep(0.05, 0.6, at.z);
  return ${f(surf.level)} + (1.0 - sheet) * wave + sheet * swash(along, t, shift);
}
// Foam cover 0..1 (x) and depth of the water (y). y: its height at the pixel.
vec2 foamAt(float off, float along, float t, float shift, float y) {
  vec4 at = surfTable(off);
  float deep = y - (${f(surf.level)} - at.z);
  if (off > ${f(surf.breakAt + 2)}) return vec2(0.0, deep);
  float cycles = t / ${f(surf.period)} + at.y + shift;
  float since = cycles - floor(cycles);
  float breaking = 1.0 - smoothstep(${f(surf.breakAt - 4)}, ${f(surf.breakAt + 2)}, off);
  float lace = noise2(off / 1.7, along / 2.3 + cycles, ${surf.seed + 7}u);
  float trail = exp(-3.2 * since) * (0.55 + 0.9 * lace) + 0.35 * smoothstep(0.6, 0.9, lace);
  float film = at.z < 0.6 ? 1.0 - smoothstep(0.02, 0.09, deep) : 0.0;
  return vec2(clamp(max(breaking * trail, film * (0.6 + 0.4 * lace)), 0.0, 1.0), deep);
}
`;
}
