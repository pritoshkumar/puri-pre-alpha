// What rain and street leave on walls: a dark, muddy foot up to the knee, and thin dark streaks where water runs down. The texture
// sets of src/materials do not know where a wall stands, so this is worked out here from the place in the world.
//
// MODELLED: one formula for the whole town, made to look like a coast with a long monsoon. No wall of Puri was examined for it.

import { DUST } from '../materials/shading.js';

/** How much of it a material takes, 0..1. What is not listed stays as clean as its texture is. */
export const GRIME = Object.freeze({
  plaster: 1, plaster_stained: 1, concrete: 0.9, temple_limewash: 0.7, laterite: 0.7, brick: 0.7, stone_khondalite: 0.55, stone_carved: 0.45, tile_wall: 0.3,
  shutter: 0.75, metal_sheet: 0.7, wood_painted: 0.6, wood: 0.5, metal_painted: 0.5, kerb: 0.5, bark: 0.35, plastic: 0.4, car_paint: 0.8, rubber: 0.5,
});

/** Metres that one repeat of the macro map covers: [along the wall, up the wall]. */
const BANDS = [19.3, 37];
const SPOTS = [2.9, 2.9];
const RUNS = [2.1, 26];
const scale = ([u, v]) => `vec2(${(1 / u).toFixed(6)}, ${(1 / v).toFixed(6)})`;

/** Expects uMacroMap of src/materials/shading.js. */
export const WEATHER_GLSL = `
const vec3 SPLASHED = vec3(${DUST.map((v) => (v * 0.55).toFixed(4)).join(', ')}); // the dust of the street, damp

// at: place in the world, y = 0 is the level of the streets; n: true normal; grime: how much the material takes; open: sky it sees.
// Gives back how much of the surface the dirt covers.
float weather(inout vec3 c, inout float rough, vec3 at, vec2 uv, vec3 n, float grime, float open) {
#ifdef REPEATED
  vec2 q = uv; // what moves takes its dirt along
#else
  vec2 q = vec2(abs(n.x) > abs(n.z) ? at.z : at.x, at.y);
#endif
  vec2 qx = dFdx(q);
  vec2 qy = dFdy(q);
  float wall = grime * (1.0 - smoothstep(0.25, 0.65, abs(n.y)));
  if (wall < 0.01) return 0.0;
  const vec2 A = ${scale(BANDS)};
  const vec2 B = ${scale(SPOTS)};
  vec4 band = textureGrad(uMacroMap, q * A, qx * A, qy * A);
  vec4 spots = textureGrad(uMacroMap, q * B, qx * B, qy * B);
  // Mud thins out upwards and ends in a ragged edge between ankle and hip; houses stand on a plinth of about 0.4 m.
  float high = max(0.15, 0.68 + 1.1 * (band.g - 0.5) + 0.8 * (spots.r - 0.5));
  float mud = (1.0 - smoothstep(0.0, high, at.y)) * smoothstep(-1.2, -0.6, at.y);
  mud *= clamp(0.45 + 1.1 * spots.g, 0.0, 1.0);
#ifndef REPEATED
  const vec2 R = ${scale(RUNS)};
  vec4 runs = textureGrad(uMacroMap, q * R, qx * R, qy * R);
  // Streaks come in groups, with clean wall between them. Water drips from ledges, sills and the ends of parapets, and there the
  // wall is in the shade of what is above it; out in the open middle of a wall hardly any is to be seen. No rain gets to the back of
  // a gallery or a veranda, which sees still less of the sky.
  float wet = smoothstep(0.5, 0.78, runs.b) * smoothstep(0.42, 0.66, band.r) + 0.5 * smoothstep(0.55, 0.8, runs.a) * smoothstep(0.35, 0.6, band.a);
  c *= vec3(1.0) - vec3(0.42, 0.4, 0.405) * min(1.0, wall * wet * smoothstep(0.42, 0.62, open) * (0.12 + 2.2 * (1.0 - open)));
  // The foot stays damp and dark for months.
  float foot = 1.0 - smoothstep(0.3, 0.95, at.y + 0.7 * (band.g - 0.5) + 0.5 * (spots.r - 0.5));
  c *= vec3(1.0) - vec3(0.36, 0.35, 0.38) * wall * foot * (0.55 + 0.9 * spots.g);
#endif
  c = mix(c, SPLASHED * (0.75 + 0.5 * spots.b) + 0.3 * c, 0.8 * wall * mud);
  rough = mix(rough, 0.95, 0.7 * wall * mud);
  return wall * mud;
}
`;
