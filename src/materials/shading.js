// How a renderer should use the texture sets: hiding repetition, dust, wetness. Plain formulas in JavaScript (used by the CPU
// contact sheets and testable in Node) and the same formulas as GLSL text for a fragment shader. No Three.js here.
//
// All of it works in UV space, because every UV in this project is in metres. Inputs besides the texture set:
//   macro map  one shared 256 x 256 RGBA8 image from generateMacro(); four independent, tileable, slowly varying noises
//   ao         ambient visibility baked into the vertex tint (alpha); low near walls, kerbs and corners, where dust settles
//   up         world-space normal.y, clamped to 0..1

import { clamp01, fbm, smooth } from './fields.js';

/** Road dust of the coast: fine, slightly reddish sand, as dark as the trodden soil it comes from. Linear RGB. */
export const DUST = Object.freeze([0.235, 0.184, 0.134]);

/** Metres covered by one repeat of the macro map in its three uses. Not multiples of any texture repeat. */
const WIDE = 53;
const NEAR = 11.7;
const STAINS = 17.3;
/** The map is turned for the stains, so that their repeats never line up with the paving or with the other two uses. */
const [COS, SIN] = [0.8, 0.6];

/** @returns {Uint8Array} RGBA, size x size, tileable */
export function generateMacro(size = 256) {
  const fields = ['r', 'g', 'b', 'a'].map((c, k) => fbm(size, 4 + k, 4 + k, 5, `macro/${c}`, 0.55));
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = 255 * clamp01(0.5 + 0.62 * fields[k][i]) + 0.5;
  return out;
}

/** A reader for the macro map: bilinear, wrapping, as the texture unit does it. @returns {(u: number, v: number) => number[]} */
export function macroReader(map, size) {
  return (u, v) => {
    const x = (u - Math.floor(u)) * size - 0.5;
    const y = (v - Math.floor(v)) * size - 0.5;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - i, y - j];
    const at = (p, q, k) => map[(((q + size) % size) * size + ((p + size) % size)) * 4 + k];
    return [0, 1, 2, 3].map((k) => ((at(i, j, k) * (1 - fx) + at(i + 1, j, k) * fx) * (1 - fy) + (at(i, j + 1, k) * (1 - fx) + at(i + 1, j + 1, k) * fx) * fy) / 255);
  };
}

/**
 * Large-scale variation of a base colour (linear RGB, modified in place): tone and hue over tens of metres, dust, and on
 * level ground stains of half a metre to three metres: damp, oil, dirt with a darker rim where a puddle has dried, and
 * paler places where the surface is scuffed. No texture can hold these, they would come back with every repeat.
 * @param {number[]} c albedo after texture and tint
 * @param {number} u metres
 * @param {number} v
 * @param {(u: number, v: number) => number[]} read the macro map, see macroReader()
 * @param {{macro: {strength: number, warm: number}, dust: number}} def entry of MATERIALS
 */
export function applyMacro(c, u, v, read, def, ao = 1, up = 1) {
  const wide = read(u / WIDE, v / WIDE);
  const near = read(v / NEAR, u / NEAR);
  const spots = read((COS * u + SIN * v) / STAINS, (COS * v - SIN * u) / STAINS);
  const blot = smooth(0.57, 0.7, spots[3]);
  const rim = smooth(0.54, 0.57, spots[3]) * (1 - smooth(0.57, 0.61, spots[3]));
  const scuffed = 1 - smooth(0.3, 0.46, spots[2]);
  const stain = up * (1.3 * scuffed - smooth(0.2, 0.65, wide[3]) * (2.8 * blot + 1.2 * rim));
  const tone = 1 + def.macro.strength * (2 * (wide[0] - 0.5) + 1.4 * (near[1] - 0.5) + stain);
  const warm = def.macro.warm * 2 * (wide[2] - 0.5);
  c[0] *= tone * (1 + warm);
  c[1] *= tone;
  c[2] *= tone * (1 - warm);
  const settled = def.dust * up * smooth(0.6, 1.15, near[3] * 0.6 + wide[1] * 0.4 + 1.35 * (1 - ao));
  for (let k = 0; k < 3; k++) c[k] += (DUST[k] - c[k]) * settled;
  return c;
}

/** Offsets for detile(): the noise that chooses them at a place. */
export const detileNoise = (u, v, read) => read((2 * u) / WIDE, (2 * v) / WIDE)[0];

/**
 * Two texture lookups with random offsets, chosen by slowly varying noise, hide the repetition of irregular materials
 * (def.detile). Laid patterns (bricks, pavers) must not use it: it would tear their joints.
 * @returns {{a: [number, number], b: [number, number], t: number}} offsets in repeats, and the blend between them
 */
export function detile(noise) {
  const l = noise * 9;
  const i = Math.floor(l);
  const offset = (k) => [Math.sin(3.1 * k + 0.7) * 0.5, Math.sin(7.3 * k + 1.9) * 0.5];
  return { a: offset(i), b: offset(i + 1), t: smooth(0.25, 0.75, l - i) };
}

/** Porous materials darken and turn glossy when wet. `amount` 0..1. Modifies c, returns the roughness. */
export function applyWet(c, roughness, amount, def) {
  const k = 1 - amount * def.wet.darken;
  for (let j = 0; j < 3; j++) c[j] *= k;
  return roughness + (def.wet.roughness - roughness) * amount;
}

/**
 * The same as GLSL. Expects `uniform sampler2D uMacroMap;` and passes derivatives explicitly, so it needs GLSL ES 3.00.
 * detileSample() replaces texture() for materials with detile > 0; use the same offsets for all three maps.
 */
export const GLSL = /* glsl */ `
const vec3 GROUND_DUST = vec3(${DUST.map((v) => v.toFixed(3)).join(', ')});

vec3 macroTone(vec3 c, vec2 uv, float strength, float warm, float dust, float ao, float up) {
  vec4 wide = texture(uMacroMap, uv / ${WIDE.toFixed(1)});
  vec4 near = texture(uMacroMap, uv.yx / ${NEAR.toFixed(1)});
  vec4 spots = texture(uMacroMap, vec2(${COS.toFixed(1)} * uv.x + ${SIN.toFixed(1)} * uv.y, ${COS.toFixed(1)} * uv.y - ${SIN.toFixed(1)} * uv.x) / ${STAINS.toFixed(1)});
  float blot = smoothstep(0.57, 0.7, spots.a);
  float rim = smoothstep(0.54, 0.57, spots.a) * (1.0 - smoothstep(0.57, 0.61, spots.a));
  float scuffed = 1.0 - smoothstep(0.3, 0.46, spots.b);
  float stain = up * (1.3 * scuffed - smoothstep(0.2, 0.65, wide.a) * (2.8 * blot + 1.2 * rim));
  float tone = 1.0 + strength * (2.0 * (wide.r - 0.5) + 1.4 * (near.g - 0.5) + stain);
  float w = warm * 2.0 * (wide.b - 0.5);
  c *= tone * vec3(1.0 + w, 1.0, 1.0 - w);
  float settled = dust * up * smoothstep(0.6, 1.15, near.a * 0.6 + wide.g * 0.4 + 1.35 * (1.0 - ao));
  return mix(c, GROUND_DUST, settled);
}

// xy, zw: the two offsets in repeats; the blend weight is written to t. uv in metres.
vec4 detileOffsets(vec2 uv, out float t) {
  float l = texture(uMacroMap, uv / ${(WIDE / 2).toFixed(1)}).r * 9.0;
  float i = floor(l);
  t = smoothstep(0.25, 0.75, l - i);
  return vec4(sin(3.1 * i + 0.7), sin(7.3 * i + 1.9), sin(3.1 * i + 3.8), sin(7.3 * i + 9.2)) * 0.5;
}

vec4 detileSample(sampler2D map, vec2 st, vec4 offsets, float t) {
  vec2 dx = dFdx(st), dy = dFdy(st);
  return mix(textureGrad(map, st + offsets.xy, dx, dy), textureGrad(map, st + offsets.zw, dx, dy), t);
}
`;
