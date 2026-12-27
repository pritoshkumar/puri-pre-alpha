// What makes clothes look like cloth from a few metres away: creases, and patterns that are woven in or printed on.
//
// Both come out of one stack of tileable images (makeCloth), drawn from numbers here, not taken from anywhere:
//   layer 0       creases: slope along +u and +v (128 = none), how open the hollow is, unused
//   layers 1...   two patterns each, in red/green and blue/alpha: share of the second colour, share of the shade
// The texture coordinates of clothes are in metres with v along the warp, so creases mostly run down the body.
//
// Which garment is patterned how is chosen from the seed of the person (weaveOf). All of it is modelled: usual kinds of cloth,
// no brand, no particular design. The choice travels as one number per colour of the person, in the alpha of that colour in
// the texture of poses, see packWeave().

import { blur, clamp01, fbm, noise, smooth, warp } from '../materials/fields.js';
import { SLOT } from '../people/skinned_mesh.js';
import { Rng } from '../shared/rng.js';

const TAU = Math.PI * 2;

/** Metres that the layer of creases covers, across and along the warp. */
export const FOLD_TILE = Object.freeze([0.9, 1.8]);
/** Slope that 127.5 steps away from the middle stand for. */
const FOLD_SLOPE = 1.3;

// --- patterns ----------------------------------------------------------------------------------------------------------
// Each is a function of a place in its tile (0..1 both ways) that returns [second colour, shade], each 0..1.

const wrap = (x) => x - Math.floor(x);
/** Distance to the nearest line of a set of n per tile, in line spacings: 0 on the line, 0.5 half way. */
const fromLine = (x, n, at = 0.5) => Math.abs(wrap(x * n - at + 0.5) - 0.5);
/** A line `share` of its spacing wide, with soft edges. */
const line = (x, n, share, at = 0.5, soft = 0.05) => 1 - smooth(share / 2 - soft / 2, share / 2 + soft / 2, fromLine(x, n, at));
/** Everything between two places of the tile. */
const band = (x, from, to, soft = 0.012) => smooth(from - soft, from + soft, x) * (1 - smooth(to - soft, to + soft, x));

/** Places a motif in half-drop repeat: calls fn(x, y) with the offset from the nearest motif, in tiles. */
function halfDrop(u, v, columns, rows, fn) {
  const c = u * columns;
  const i = Math.floor(c);
  const r = v * rows + (i & 1) * 0.5;
  return fn((c - i - 0.5) / columns, (r - Math.floor(r) - 0.5) / rows, i, Math.floor(r) % rows);
}

/** Flower seen from above: 1 inside. `r` radius, `petals` how many, `cut` how deep between them. */
const flower = (x, y, r, petals, cut = 0.35, turn = 0) => {
  const d = Math.hypot(x, y);
  const rim = r * (1 - cut * (0.5 + 0.5 * Math.cos(petals * Math.atan2(y, x) + turn)));
  return 1 - smooth(rim * 0.9, rim * 1.06, d);
};
/** Pointed leaf from (0, 0) along `angle`. */
const leaf = (x, y, angle, length, width) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const t = (x * c + y * s) / length;
  if (t <= 0 || t >= 1) return 0;
  const half = width * Math.sin(Math.PI * t ** 0.8);
  return 1 - smooth(half * 0.8, half * 1.1 + 1e-6, Math.abs(y * c - x * s));
};

/** All-over design: flowers, leaves and stems strewn over the tile, the same way each time. */
function strewn() {
  const rng = new Rng('cloth/jaal');
  const items = [];
  for (let tries = 0; items.length < 26 && tries < 900; tries++) {
    const r = items.length < 9 ? rng.range(0.062, 0.082) : rng.range(0.024, 0.04);
    const [x, y] = [rng.float(), rng.float()];
    const free = items.every((o) => Math.hypot(wrap(x - o.x + 0.5) - 0.5, wrap(y - o.y + 0.5) - 0.5) > (r + o.r) * 1.18);
    if (free) items.push({ x, y, r, petals: rng.pick([5, 6, 8]), turn: rng.range(0, TAU), leaves: Array.from({ length: r > 0.05 ? 4 : 2 }, () => rng.range(0, TAU)) });
  }
  return (u, v) => {
    let second = 0;
    let shade = 0;
    for (const { x, y, r, petals, turn, leaves } of items) {
      const dx = wrap(u - x + 0.5) - 0.5;
      const dy = wrap(v - y + 0.5) - 0.5;
      if (Math.abs(dx) > r * 2.1 || Math.abs(dy) > r * 2.1) continue;
      second = Math.max(second, flower(dx, dy, r, petals, 0.42, turn) - 0.9 * flower(dx, dy, r * 0.3, 6, 0.1));
      shade = Math.max(shade, flower(dx, dy, r * 0.3, 6, 0.1));
      for (const a of leaves) shade = Math.max(shade, leaf(dx - Math.cos(a) * r * 0.85, dy - Math.sin(a) * r * 0.85, a + 0.35, r * 1.15, r * 0.24));
    }
    return [second, shade * (1 - second)];
  };
}

/** Threads dyed before weaving: the edges of the figures run out along the warp. */
function feathered(size) {
  const slip = noise(size, 64, 2, 'cloth/ikat');
  return (u, v, i) => {
    const w = v + 0.016 * slip[i];
    // Stepped lozenges in columns, a zigzag between them.
    const c = u * 4;
    const x = Math.abs(wrap(c) - 0.5) * 2;
    const y = Math.abs(wrap(w * 3 + (Math.floor(c) & 1) * 0.5) - 0.5) * 2;
    const steps = Math.round(x * 6) / 6 + y;
    const outer = band(steps, 0.42, 0.72, 0.05);
    const inner = 1 - smooth(0.16, 0.26, steps);
    const between = 0.75 * band(wrap(steps * 1.0 + 0.02), 0.9, 1.02, 0.03);
    return [Math.max(outer, inner), Math.max(between, band(steps, 0.26, 0.4, 0.05))];
  };
}

/**
 * Kinds of cloth: metres that one tile covers, and the design. The order is the number under which the shader knows them.
 * @type {Record<string, {tile: [number, number], draw: (size: number) => (u: number, v: number, i: number) => [number, number]}>}
 */
const DESIGNS = {
  pinstripe: { tile: [0.128, 0.128], draw: () => (u) => [0.85 * line(u, 14, 0.17), 0] },
  stripes: { tile: [0.105, 0.105], draw: () => (u) => [band(u, 0.08, 0.31), Math.max(band(u, 0.42, 0.46), band(u, 0.86, 0.9))] },
  hoops: { tile: [0.21, 0.21], draw: () => (u, v) => [band(v, 0.12, 0.38, 0.004), band(v, 0.62, 0.68, 0.004)] },
  gingham: { tile: [0.072, 0.072], draw: () => (u, v) => [0.5 * line(u, 6, 0.5) + 0.5 * line(v, 6, 0.5), 0] },
  plaid: {
    tile: [0.13, 0.13],
    draw: () => (u, v) => [
      0.5 * (band(u, 0.1, 0.42) + band(v, 0.1, 0.42)),
      0.75 * Math.max(line(u, 1, 0.035, 0.7, 0.012), line(v, 1, 0.035, 0.7, 0.012), line(u, 1, 0.02, 0.26, 0.01), line(v, 1, 0.02, 0.26, 0.01)),
    ],
  },
  window: { tile: [0.108, 0.108], draw: () => (u, v) => [0.85 * Math.max(line(u, 4, 0.085), line(v, 4, 0.085)), 0] },
  dots: { tile: [0.1, 0.1], draw: () => (u, v) => [halfDrop(u, v, 4, 4, (x, y) => 1 - smooth(0.037, 0.045, Math.hypot(x, y))), 0] },
  buti: {
    tile: [0.15, 0.15],
    draw: () => (u, v) => halfDrop(u, v, 2, 2, (x, y) => [
      Math.max(flower(x, y + 0.045, 0.072, 5, 0.4), leaf(x, y - 0.015, 2.5, 0.09, 0.02), leaf(x, y - 0.015, 0.64, 0.09, 0.02)),
      Math.max(flower(x, y + 0.045, 0.024, 6, 0.1), band(x, -0.006, 0.006, 0.004) * band(y, 0.01, 0.12, 0.006)),
    ]),
  },
  jaal: { tile: [0.27, 0.27], draw: strewn },
  ikat: { tile: [0.17, 0.2], draw: feathered },
  block: {
    tile: [0.11, 0.11],
    draw: () => (u, v) => {
      const row = Math.floor(v * 4) % 4;
      const y = wrap(v * 4) - 0.5;
      const lines = Math.max(line(v, 4, 0.06, 0.02, 0.03), 0);
      if (row === 0 || row === 2) return [Math.max(flower((wrap(u * 5) - 0.5) / 5, y / 4, 0.082, 8, 0.45), lines), 0];
      if (row === 1) return [Math.max(1 - smooth(0.1, 0.15, Math.abs(y - (Math.abs(wrap(u * 8) - 0.5) - 0.25) * 1.3)), lines), 0];
      return [Math.max(1 - smooth(0.16, 0.2, Math.hypot(wrap(u * 10) - 0.5, y * 2.5)), lines), 0];
    },
  },
  denim: {
    tile: [0.128, 0.128],
    draw: (size) => {
      const slub = noise(size, 90, 5, 'cloth/denim');
      const worn = fbm(size, 3, 3, 3, 'cloth/worn', 0.5);
      return (u, v, i) => [clamp01(0.16 + 0.24 * line(u + v, 110, 0.5, 0.5, 0.4) + 0.2 * slub[i] + 0.16 * worn[i]), 0];
    },
  },
};

export const PATTERNS = Object.freeze(['plain', ...Object.keys(DESIGNS)]);
/** Layers of the stack: the creases, and two patterns each. */
export const CLOTH_LAYERS = 1 + Math.ceil((PATTERNS.length - 1) / 2);
if (PATTERNS.length > 16) throw new Error('cloth: a pattern has four bits');

// --- creases -----------------------------------------------------------------------------------------------------------

/**
 * Heights in metres over FOLD_TILE. Cloth that hangs: broad soft waves down the warp that wander sideways, narrower ones on
 * them, crumpled places here and there, and some single folds that begin and run out.
 */
export function creaseHeights(size) {
  const [across, along] = FOLD_TILE;
  const [px, py] = [across / size, along / size];
  const aside = fbm(size, 2, 3, 2, 'cloth/aside', 0.5);
  const none = new Float32Array(size * size);
  const waves = (cu, cv, seed, metres) => warp(noise(size, cu, cv, `cloth/${seed}`), size, aside, none, metres / px);
  const broad = waves(8, 3, 'broad', 0.1);
  const narrow = waves(17, 6, 'narrow', 0.08);
  const crumpled = waves(30, 20, 'crumpled', 0.05);
  const where = fbm(size, 4, 5, 2, 'cloth/where', 0.5);
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) {
    // Round on the outside, tight where the cloth turns in.
    const valley = 1 - Math.sqrt(narrow[i] * narrow[i] + 0.02);
    out[i] = 0.0115 * broad[i] + 0.006 * valley + 0.0026 * smooth(0.05, 0.6, where[i]) * crumpled[i];
  }
  const rng = new Rng('cloth/creases');
  for (let k = 0; k < 26; k++) {
    const [x0, y0] = [rng.range(0, across), rng.range(0, along)];
    const [half, length, height] = [rng.range(0.011, 0.026), rng.range(0.25, 0.8), rng.range(0.003, 0.0085)];
    const [slant, bend, flare, skew] = [rng.range(-0.3, 0.3), rng.range(-0.04, 0.04), rng.range(-0.6, 0.6), rng.range(-0.5, 0.5)];
    const steps = Math.ceil(length / py);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const rise = Math.sin(Math.PI * t) ** 1.2;
      const w = half * (1 + flare * (2 * t - 1));
      const middle = x0 + slant * (t - 0.5) * length + bend * Math.sin(Math.PI * t);
      const row = ((Math.floor(y0 / py + s) % size) + size) % size;
      const from = Math.floor((middle - w) / px);
      for (let c = from; c <= from + Math.ceil((2 * w) / px) + 1; c++) {
        const d = ((c + 0.5) * px - middle) / w;
        if (Math.abs(d) < 1) out[row * size + (((c % size) + size) % size)] += height * rise * (1 - d * d) ** 2 * (1 + skew * d);
      }
    }
  }
  return blur(out, size, size / 256, 2);
}

/** The whole stack, layer after layer. Takes some tenths of a second: call it in a worker. @param {number} size pixels per side */
export function makeCloth(size) {
  const data = new Uint8Array(size * size * 4 * CLOTH_LAYERS);
  const heights = creaseHeights(size);
  const around = blur(heights, size, Math.round(size * 0.03));
  const [px, py] = [FOLD_TILE[0] / size, FOLD_TILE[1] / size];
  const byte = (slope) => Math.round(128 + 127 * Math.max(-1, Math.min(1, slope / FOLD_SLOPE)));
  for (let y = 0, i = 0; y < size; y++) {
    const up = ((y + size - 1) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++, i++) {
      const du = (heights[y * size + ((x + 1) % size)] - heights[y * size + ((x + size - 1) % size)]) / (2 * px);
      const dv = (heights[down + x] - heights[up + x]) / (2 * py);
      // The normal leans away from where the cloth rises.
      data[i * 4] = byte(-du);
      data[i * 4 + 1] = byte(-dv);
      data[i * 4 + 2] = Math.round(255 * (1 - clamp01(70 * (around[i] - heights[i])) * 0.5));
      data[i * 4 + 3] = 255;
    }
  }
  Object.values(DESIGNS).forEach(({ draw }, k) => {
    const at = draw(size);
    const base = (1 + (k >> 1)) * size * size * 4 + (k & 1) * 2;
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      const [second, shade] = at((x + 0.5) / size, (y + 0.5) / size, i);
      data[base + i * 4] = Math.round(255 * clamp01(second));
      data[base + i * 4 + 1] = Math.round(255 * clamp01(shade));
    }
  });
  return data;
}

// --- who wears what ----------------------------------------------------------------------------------------------------

/**
 * One number for a colour of a person that says what the cloth is like. It stays below 2^24, so a 32-bit float holds it exactly.
 * @param {{fold?: number, pattern?: string, size?: number, second?: number}} o fold: how creased, 0..1; size: of the pattern,
 *   1 = as designed; second: its colour, 0xRRGGBB
 */
export function packWeave({ fold = 0, pattern = 'plain', size = 1, second = 0 }) {
  const number = PATTERNS.indexOf(pattern);
  if (number < 0) throw new Error(`There is no pattern "${pattern}"`);
  const step = Math.max(0, Math.min(15, Math.round(8 + 4 * Math.log2(size))));
  const nibble = (shift) => Math.round((((second >> shift) & 255) / 255) * 15);
  return Math.round(clamp01(fold) * 15) + number * 16 + step * 256 + nibble(16) * 4096 + nibble(8) * 65536 + nibble(0) * 1048576;
}

const LIGHT = [0xf0ece0, 0xe6dcc4, 0xd8e0e6];
const DEEP = [0x26334f, 0x5a1f28, 0x23402f, 0x2a2624, 0x6b4a22];
const BRIGHT = [0xa8854c, 0xa8442f, 0x2f6b6b, 0x8a3a5a];
const luminance = (c) => 0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
/** A thread that shows on this cloth: the wanted one if it does, or else a usual one. */
const against = (rng, cloth, wanted = null) => {
  const apart = (c) => Math.abs(luminance(c) - luminance(cloth));
  if (wanted !== null && apart(wanted) > 45) return wanted;
  const usual = luminance(cloth) > 135 ? DEEP : LIGHT;
  const fits = (rng.chance(0.22) ? BRIGHT : usual).filter((c) => apart(c) > 45);
  return rng.pick(fits.length ? fits : [usual.reduce((p, c) => (apart(c) > apart(p) ? c : p))]);
};

const SHIRT = [['plain', 3.6], ['pinstripe', 1.6], ['stripes', 0.8], ['gingham', 0.9], ['plaid', 1.7], ['window', 1.5]];
const TEE = [['plain', 5], ['hoops', 1.6]];
const KURTA = [['plain', 4], ['pinstripe', 1.6], ['buti', 0.5]];
const SARI = [['plain', 1.5], ['buti', 2.4], ['jaal', 1.9], ['ikat', 2.2], ['dots', 1], ['plaid', 0.6], ['stripes', 0.5]];
const PALE_SARI = [['plain', 3.4], ['buti', 0.8], ['dots', 0.7], ['window', 0.4]];
const SUIT = [['plain', 1.8], ['block', 1.9], ['buti', 1.8], ['jaal', 1.6], ['dots', 1.1], ['ikat', 0.6]];
const FROCK = [['plain', 0.8], ['dots', 1.8], ['jaal', 1.8], ['gingham', 1.2]];
const LUNGI = [['plaid', 3], ['gingham', 1.6], ['window', 0.8], ['plain', 0.8]];
const JEANS = new Set([0x35445c, 0x2a3446, 0x51647e]);

const { UPPER, LOWER, ACCENT, DRAPE } = SLOT;
/** Kind of upper garment by character; whatever is not listed has none that would crease (things that stand about). */
const UPPERS = {
  man_shirt: SHIRT, man_rolled: SHIRT, man_lungi: SHIRT, rickshaw_man: SHIRT, elder_shirt: SHIRT, small_boy: SHIRT, driver_man: [['plain', 1]], guard: [['plain', 1]],
  man_tee: TEE, man_polo: TEE, man_cap: TEE, boy: TEE, man_kurta: KURTA, elder_dhoti: KURTA,
  woman_sari: null, woman_sari_bag: null, woman_sari_veil: null, elder_sari: null, carrier_sari: null,
  woman_kameez: SUIT, woman_kurti: SUIT, girl: FROCK, small_girl: FROCK,
};
const GAMUCHA = new Set(['man_lungi', 'man_kurta', 'rickshaw_man', 'driver_man', 'elder_dhoti']);

/**
 * What the clothes of a person are made of, as one number per colour: see packWeave().
 * @param {string} name character @param {number} look seed of the person @param {ArrayLike<number>} palette colours by slot
 * @returns {number[]}
 */
export function weaveOf(name, look, palette) {
  const out = new Array(palette.length).fill(0);
  if (!(name in UPPERS)) return out;
  const rng = new Rng('cloth', name, look);
  // The thread one would like if it shows on the cloth, or else cream on dark and maroon on light: bright yellow is rare in the street.
  const thread = (cloth, wanted) => (Math.abs(luminance(wanted) - luminance(cloth)) > 45 ? wanted : luminance(cloth) > 135 ? 0x5a1f28 : 0xcdc3ac);
  const wear = (slot, fold, list, { size = rng.range(0.85, 1.25), second = null } = {}) => {
    const pattern = list ? rng.weighted(list) : 'plain';
    out[slot] = packWeave({ fold, pattern, size, second: against(rng, palette[slot], second) });
  };
  if (/sari/.test(name)) {
    const old = name === 'elder_sari';
    wear(LOWER, 0.75, old ? PALE_SARI : SARI, { second: thread(palette[LOWER], palette[ACCENT]) });
    // The end piece of a sari carries bands across.
    wear(DRAPE, 0.75, old ? PALE_SARI : [['hoops', 1.3], ['ikat', 1.2], ['stripes', 0.4], ['plain', 0.8]], { second: thread(palette[DRAPE], palette[LOWER]) });
    wear(UPPER, 0.4, null);
    wear(ACCENT, 0.35, null);
    return out;
  }
  const [upper, list] = [UPPERS[name], palette[LOWER]];
  const tee = upper === TEE;
  const wanted = upper === SUIT || upper === FROCK ? palette[ACCENT] : rng.pick([0xd8d4c8, 0x26334f, 0x5a1f28, 0x2a2624, 0x4a5a68]);
  wear(UPPER, tee ? 0.6 : 0.85, upper, { second: thread(palette[UPPER], wanted) });
  if (name === 'man_lungi') wear(LOWER, 0.9, LUNGI, { size: rng.range(1, 1.5), second: thread(palette[LOWER], 0xcdc3ac) });
  else if (JEANS.has(list)) out[LOWER] = packWeave({ fold: 0.6, pattern: 'denim', second: 0x7e8a9b });
  else wear(LOWER, upper === KURTA ? 1 : 0.7, null);
  if (GAMUCHA.has(name)) wear(DRAPE, 0.7, [['gingham', 2.4], ['window', 1], ['plain', 0.8]], { size: rng.range(1.3, 1.8), second: palette[ACCENT] });
  else wear(DRAPE, 0.45, upper === SUIT ? [['plain', 2], ['dots', 1], ['ikat', 0.7]] : null);
  wear(ACCENT, 0.35, null);
  return out;
}

// --- shader ------------------------------------------------------------------------------------------------------------

const f = (v) => v.toFixed(4);
const table = Object.values(DESIGNS).map(({ tile }, k) => `  if (pattern == ${k + 1}) return vec2(${f(1 / tile[0])}, ${f(1 / tile[1])});`).join('\n');

/** Vertex shader: takes the number apart. `texel` is a colour of the person, `v_weave` and `v_thread` go to the fragments. */
export const CLOTH_VERTEX = `
flat out vec4 v_weave;  // how creased, number of the pattern, its repeats per metre along u and v
flat out vec4 v_thread; // second colour; where in the layer of creases this garment begins

vec2 repeatsOf(int pattern) {
${table}
  return vec2(1.0);
}
void readWeave(float number) {
  int code = int(number + 0.5);
  int pattern = (code >> 4) & 15;
  float size = exp2((float((code >> 8) & 15) - 8.0) * 0.25);
  v_weave = vec4(float(code & 15) / 15.0, float(pattern), repeatsOf(pattern) / size);
  v_thread = vec4(pow(vec3(float((code >> 12) & 15), float((code >> 16) & 15), float((code >> 20) & 15)) / 15.0, vec3(2.2)), fract(number * 0.0137));
}
`;

export const CLOTH_FRAGMENT = `
uniform sampler2DArray u_cloth;
flat in vec4 v_weave;
flat in vec4 v_thread;

// Creases: slopes to add along u and v, and how open their hollows are (z).
vec3 creases(vec2 uv, vec2 dx, vec2 dy) {
  const vec2 REPEATS = vec2(${f(1 / FOLD_TILE[0])}, ${f(1 / FOLD_TILE[1])});
  vec2 st = uv * REPEATS + vec2(v_thread.w, fract(v_thread.w * 7.0));
  vec4 c = textureGrad(u_cloth, vec3(st, 0.0), dx * REPEATS, dy * REPEATS);
  return vec3((c.xy * 255.0 - 128.0) / 127.0 * ${f(FOLD_SLOPE)} * v_weave.x, mix(1.0, c.z, v_weave.x));
}
// The colour of the cloth with its pattern.
vec3 patterned(vec3 cloth, vec2 uv, vec2 dx, vec2 dy) {
  float number = floor(v_weave.y + 0.5) - 1.0;
  vec4 c = textureGrad(u_cloth, vec3(uv * v_weave.zw, 1.0 + floor(number * 0.5)), dx * v_weave.zw, dy * v_weave.zw);
  vec2 share = mod(number, 2.0) < 0.5 ? c.rg : c.ba;
  float light = dot(cloth, vec3(0.2126, 0.7152, 0.0722));
  vec3 shade = light > 0.09 ? cloth * 0.4 : cloth * 2.2 + 0.02;
  return mix(mix(cloth, shade, 0.85 * share.y), v_thread.rgb, 0.9 * share.x);
}
`;
