// What hangs over the street and is thin: awnings, tarpaulins, parasols, roofs of sheet and straw, crowns of trees. The shadow map
// takes the sun away from what is under them; this here takes away their share of the sky. The houses themselves are not in it: for
// them there is the town map, and what is built into them comes with its own darkness.
//
// First the covers around the eye are drawn from below into a small picture that holds their height. From it a map is made that says
// for every cell how much of the sky is left at three heights above the ground, and how high the covers hang there. Both are made
// anew only now and then: when the eye has moved on, or after a while, because parts of the town come and go.

import { LAYERS } from '../stream/pack.js';
import { createTarget, createTexture } from './gl.js';

/** Metres along each side of the map, its cells, and the pixels of the picture it is made from. */
const SIDE = 96;
const CELLS = 160;
const FINE = 384;
/** What hangs lower than this above the feet hides nothing; what is higher by more than TOP does not count. Metres. */
const LOW = 1.9;
const TOP = 14;
/** Heights above the feet for which the sky is worked out. */
const LEVELS = [0.1, 1, LOW];
/** A new map after so many metres, or so many frames. */
const STEP = 3;
const FRAMES = 40;
/** The eye of somebody who stands is so high above the feet. */
const EYE = 1.6;

/** How much of the sky a thing of this material hides. All others hide none here. Leaves let some of it through. */
const THICKNESS = { fabric: 0.95, metal_sheet: 1, roof_thatch: 1, plastic: 0.9, leaf: 0.85, frond: 0.5 };

const f = (v) => v.toFixed(4);

/** Fragments of the picture: height in two bytes, how thick. */
export const COVER_FRAGMENT = `
in vec3 v_rel;
in vec3 v_normal;
in vec2 v_uv;
in vec4 v_tint;
in float v_layer;
layout(location = 0) out vec4 o_color;

float thicknessOf(int layer) {
${Object.entries(THICKNESS).map(([key, share]) => `  if (layer == ${LAYERS.get(key).layer}) return ${f(share)};`).join('\n')}
  return 0.0;
}

void main() {
  float thick = thicknessOf(int(v_layer + 0.5));
  if (thick == 0.0) discard;
  float high = floor(clamp(gl_FragCoord.z, 0.0, 1.0) * 65535.0 + 0.5);
  o_color = vec4(floor(high / 256.0), mod(high, 256.0), thick * 255.0, 255.0) / 255.0;
}
`;

/** The map: share of the sky left at the three heights, and the mean height of the covers (0: none, or as low as they can be). */
export const CANOPY_FRAGMENT = `
uniform sampler2D u_source;
in vec2 v_ndc;
layout(location = 0) out vec4 o_color;

// What level ground sees of the sky through a ring from r1 to r2 that hangs q above it.
float ringAt(float r1, float r2, float q) {
  return q * q / (r1 * r1 + q * q) - q * q / (r2 * r2 + q * q);
}

void main() {
  vec2 uv = v_ndc * 0.5 + 0.5;
  vec3 hidden = vec3(0.0);
  float weights = 0.0;
  float heights = 0.0;
  float r1 = 0.0;
  float r2 = 0.3;
  for (int i = 0; i < 9; i++) {
    float r = sqrt(0.5 * (r1 * r1 + r2 * r2));
    for (int k = 0; k < 10; k++) {
      float angle = 0.6283185 * float(k) + 2.4 * float(i);
      vec4 t = textureLod(u_source, uv + vec2(cos(angle), sin(angle)) * (r / ${f(SIDE)}), 0.0);
      if (t.b == 0.0) continue;
      float high = ${f(LOW)} + ${f(TOP)} * (t.r * 65280.0 + t.g * 255.0) / 65535.0;
      float share = 0.1 * t.b;
      vec3 covered = share * vec3(ringAt(r1, r2, high - ${f(LEVELS[0])}), ringAt(r1, r2, high - ${f(LEVELS[1])}), ringAt(r1, r2, high - ${f(LEVELS[2])} + 0.05));
      hidden += covered;
      weights += covered.y;
      heights += covered.y * high;
    }
    r1 = r2;
    r2 *= 1.56;
  }
  float mean = weights > 0.0 ? (heights / weights - ${f(LOW)}) / ${f(TOP)} : 0.0;
  o_color = vec4(clamp(vec3(1.0) - hidden, 0.0, 1.0), clamp(mean, 0.0, 1.0));
}
`;

/** For the shaders with light. */
export const COVER_GLSL = `
uniform sampler2D u_canopy;

// Share of the sky that awnings, parasols and crowns of trees leave to a surface that faces n.
float underCovers(vec3 rel, vec3 n) {
  vec2 uv = (rel.xz + 0.3 * n.xz + u_cover.xy) * u_cover.z;
  vec4 t = textureLod(u_canopy, uv, 0.0);
  float y = rel.y - u_cover.w;
  float open = mix(t.r, t.g, clamp((y - ${f(LEVELS[0])}) / ${f(LEVELS[1] - LEVELS[0])}, 0.0, 1.0));
  open = mix(open, t.b, clamp((y - ${f(LEVELS[1])}) / ${f(LEVELS[2] - LEVELS[1])}, 0.0, 1.0));
  // What lies on top of them has the whole sky.
  float top = ${f(LOW)} + ${f(TOP)} * t.a;
  open = mix(open, 1.0, smoothstep(top - 0.1, top + 0.15, y + 0.15 * n.y));
  // A wall sees less of what is above it than level ground does, and what looks down is lit by the ground.
  open = mix(sqrt(open), open, max(n.y, 0.0));
  open = mix(open, 1.0, 0.5 * max(-n.y, 0.0));
  vec2 rim = abs(uv - 0.5);
  return mix(open, 1.0, smoothstep(0.42, 0.49, max(rim.x, rim.y)));
}
`;

export class Cover {
  /** @param {WebGL2RenderingContext} gl */
  constructor(gl) {
    const nearest = { min: gl.NEAREST, mag: gl.NEAREST };
    this.picture = createTexture(gl, { format: gl.RGBA8, width: FINE, height: FINE, ...nearest });
    const depth = createTexture(gl, { format: gl.DEPTH_COMPONENT32F, width: FINE, height: FINE, ...nearest });
    this.map = createTexture(gl, { format: gl.RGBA8, width: CELLS, height: CELLS });
    this.pictureTarget = createTarget(gl, { color: this.picture, depth });
    this.mapTarget = createTarget(gl, { color: this.map });
    this.pictureSize = [FINE, FINE];
    this.mapSize = [CELLS, CELLS];
    /** Middle of the map and height of the feet in the world. */
    this.x = NaN;
    this.z = NaN;
    this.floor = 0;
    this.age = 0;
  }

  /** Take the map along with the eye. @param {number[]} eye @returns {boolean} does it have to be made anew? */
  follow([x, y, z]) {
    const floor = y - EYE;
    const near = Math.hypot(x - this.x, z - this.z) < STEP && Math.abs(floor - this.floor) < 0.5;
    if (near && ++this.age < FRAMES) return false;
    // Whole cells, so that the light does not swim when the map moves on.
    const cell = SIDE / CELLS;
    this.x = Math.round(x / cell) * cell;
    this.z = Math.round(z / cell) * cell;
    this.floor = floor;
    this.age = 0;
    return true;
  }

  /** The next picture gets a new map, wherever it is taken from. */
  forget() {
    this.x = NaN;
  }

  /** Value of the frame block field u_cover. */
  uniform([x, y, z]) {
    return [x - this.x + SIDE / 2, z - this.z + SIDE / 2, 1 / SIDE, this.floor - y];
  }

  /** From positions relative to the eye to the picture; its depth grows with the height. Column by column. */
  matrix([x, y, z]) {
    const m = new Float32Array(16);
    m[0] = 2 / SIDE;
    m[9] = 2 / SIDE;
    m[6] = 2 / TOP;
    m[12] = (2 * (x - this.x)) / SIDE;
    m[13] = (2 * (z - this.z)) / SIDE;
    m[14] = (2 * (y - this.floor - LOW)) / TOP - 1;
    m[15] = 1;
    return m;
  }

  /** Planes around what the picture holds, relative to the eye. */
  planes([x, y, z]) {
    const [cx, cz, low] = [this.x - x, this.z - z, this.floor + LOW - y];
    const half = SIDE / 2;
    return Float64Array.from([1, 0, 0, half - cx, -1, 0, 0, half + cx, 0, 0, 1, half - cz, 0, 0, -1, half + cz, 0, 1, 0, -low, 0, -1, 0, low + TOP]);
  }
}
