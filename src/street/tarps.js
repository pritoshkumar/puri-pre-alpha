// Tarpaulins on poles before shops, what hangs from their edges, and the racks from which things hang. Every one is drawn by
// itself into its tile, so that no two are alike. All MODELLED; plain faded cloth without stripes or lettering.
//
// Frame of a front: x along the wall from its left end, seen from the street, y up from the ground, z out of the wall. The shade
// below a cloth comes from src/render/cover.js, so cloth has no dark tint of its own.

import { Rng } from '../shared/rng.js';
import { GOODS, METAL, THING, sheet } from './goods.js';

const CLOTH = 'fabric';
const WOOD = 'wood';
/** Faded blue, black, grey, dirty white, beige. */
export const FADED = Object.freeze([[0x5f83a8, 4], [0x7f9db8, 3], [0x3c4044, 3], [0x8d9092, 3], [0xc9c4b4, 3], [0xb7aa88, 3], [0x6d8a80, 1]]);
/** Radius of a pole's solid: one gets around it on every side. */
export const POLE = 0.055;
export const HEAD = 1.88; // m that stay free below what hangs over a way,
const OVER = 1.7; // and over goods
const HALVES = 0.95; // m: a pole that leans is made of two solids, one above the other

/**
 * @typedef {object} Tarp
 * @property {number} x0 @property {number} x1 @property {number} z0 where it begins @property {number} z1 its front edge
 * @property {[number, number, number, number]} y height of its corners: at the wall on the left and right, in front on the left and right
 * @property {number} sag m in the middle @property {number} color @property {number | null} patch a second sheet over a part of it
 * @property {{y: number, x: [number, number]} | null} tied where on the wall ropes hold its back, if it begins before an awning
 * @property {[Pole, Pole]} poles at the ends of its front edge
 * @property {{kind: string, drop: number, rise: number, lanes: Array<[number, number]>} | null} hung from the front edge; in the lanes people
 *   walk below; rise: height of the pavement there
 * @property {number} seed
 */

/** @typedef {{foot: V3, top: V3, bamboo: boolean}} Pole */

/** Where the cloth is: u along the front, v from the wall to the front edge. */
function clothOf({ x0, x1, z0, z1, y, sag, seed }) {
  const wave = (seed % 97) / 15;
  return (u, v) => {
    const across = 4 * u * (1 - u);
    const hang = sag * across * (0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, v * 1.12)));
    const flap = 0.018 * Math.sin(9 * u + wave) * Math.sin(5 * v + 2 * wave);
    return [
      x0 + (x1 - x0) * u + 0.05 * Math.sin(3 * v + wave) * (u < 0.5 ? 1 : -1),
      (y[0] * (1 - u) + y[1] * u) * (1 - v) + (y[2] * (1 - u) + y[3] * u) * v - hang + flap,
      z0 + (z1 - z0) * v - 0.07 * across * v,
    ];
  };
}

/** @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {0 | 1} lod @param {Tarp} t */
function drawTarp(mb, lod, t) {
  const at = clothOf(t);
  const [nu, nv] = lod === 0 ? [7, 5] : [3, 2];
  sheet(mb, at, nu, nv, t.color);
  // A second sheet, laid over a corner where the first one had torn.
  if (t.patch !== null && lod === 0) {
    const [a, b] = t.seed % 2 ? [0.45, 1] : [0, 0.6];
    sheet(mb, (u, v) => { const p = at(a + (b - a) * u, 0.25 + 0.75 * v); return [p[0], p[1] + 0.022, p[2]]; }, 4, 3, t.patch);
  }
  // The edge in front hangs down over the pole across it, longer here and there.
  const n = lod === 0 ? 9 : 3;
  const drop = (i) => 0.05 + 0.04 * ((t.seed >> (i % 9)) & 3);
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i / n, 1), at((i + 1) / n, 1)];
    mb.quad(CLOTH, [p[0], p[1] - drop(i), p[2] + 0.02], [q[0], q[1] - drop(i + 1), q[2] + 0.02], q, p, { color: t.color, ao: 0.93 });
  }
  // Bamboo across the front, from pole to pole, just below the cloth; ropes hold the corners.
  const rail = railOf(t);
  mb.tube(WOOD, lod === 0 ? [rail(-0.02), rail(0.5), rail(1.02)] : [rail(0), rail(1)], 0.021, lod === 0 ? 5 : 3, { caps: lod === 0 });
  if (lod === 0) {
    for (const [u, k] of [[0, 0], [1, 1]]) {
      const [corner, { top }, wall] = [at(u, 1), t.poles[k], at(u, 0)];
      if (t.tied) mb.cable([wall, [t.tied.x[k], t.tied.y, 0.03]], 0.005, { color: 0xb8a67c });
      mb.cable([corner, [(corner[0] + top[0]) / 2, (corner[1] + top[1]) / 2 - 0.03, (corner[2] + top[2]) / 2], [top[0], top[1] - 0.06, top[2]]], 0.004, { color: 0xb8a67c });
    }
  }
  if (!t.hung) return;
  const { kind, drop: long, rise, lanes } = t.hung;
  const free = (u) => { const [x] = rail(u); return !lanes.some(([a, b]) => x > a && x < b); };
  hangFrom(mb, { kind, drop: long, low: free, at: rail, length: Math.abs(rail(1)[0] - rail(0)[0]), rise }, lod, new Rng('tarp', t.seed));
}

/** One of the poles below the cloths. @param {0 | 1} lod @param {Pole} pole */
function drawPole(mb, lod, { foot, top, bamboo }) {
  const n = lod === 0 ? 6 : 3;
  if (bamboo) mb.tube(WOOD, [foot, top], [0.033, 0.026], n, { caps: lod === 0 });
  else mb.tube(METAL, [foot, top], 0.024, n, { color: 0x8a8f90, caps: lod === 0 });
}

/** Points on the pole across the front edge, u from left to right. @param {Tarp} t */
function railOf(t) {
  const [a, b] = t.poles.map((p) => p.top);
  const [ya, yb] = [t.y[2] - 0.05, t.y[3] - 0.05];
  return (u) => [a[0] + (b[0] - a[0]) * u, ya + (yb - ya) * u - 0.05 * 4 * u * (1 - u) * (u > 0 && u < 1 ? 1 : 0), Math.min(a[2], b[2]) - 0.03];
}

const BRIGHT = [0xb5342f, 0xd98b2b, 0xe4d6b0, 0x2e6d8f, 0x3d7a4c, 0xc24a6c, 0x6b2f45, 0xe2b73c, 0xdfe3e2, 0x4a5a7a];
const PACKETS = [0xc9392e, 0xe0a92e, 0x2f7f4b, 0x2e6fb0, 0xd86a2c, 0xe6dcc6, 0x8c3f6a, 0xb9bec0];
const FLOWERS = [0xe07f1c, 0xe8b42e, 0xf0ead6, 0xe07f1c, 0xb23a48];

/**
 * How one piece of each kind is drawn: hanging from (x, y, z), `drop` long, or always `long` where that is given. Side by side
 * they are `wide` apart at least.
 * @type {Record<string, {wide: number, long?: number, draw: (mb: any, x: number, y: number, z: number, drop: number, rng: Rng, lod: number) => void}>}
 */
export const PIECES = {
  packets: { wide: 0.12, draw(mb, x, y, z, drop, rng, lod) {
    const n = lod === 0 ? 3 : 1;
    const color = rng.pick(PACKETS);
    for (let i = 0; i < n; i++) mb.quad(CLOTH, ...upright(x, y - ((i + 1) * drop) / n, z, 0.042, drop / n - 0.006), { color: i % 2 ? tone(color, 0.8) : color });
  } },
  garlands: { wide: 0.1, draw(mb, x, y, z, drop, rng, lod) {
    mb.tube(GOODS, lod === 0 ? [[x, y - drop, z], [x + 0.012, y - drop * 0.5, z + 0.01], [x, y, z]] : [[x, y - drop, z], [x, y, z]], lod === 0 ? 0.022 : 0.035, 3, { color: rng.pick(FLOWERS) });
  } },
  garments: { wide: 0.22, draw(mb, x, y, z, drop, rng, lod) {
    const [w, turn, color] = [rng.range(0.17, 0.25), rng.range(-0.5, 0.5), rng.pick(BRIGHT)];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (a, d) => [x + a * c, y - 0.05 - d, z + a * s];
    mb.quad(CLOTH, at(-w * 0.92, drop), at(w * 0.92, drop), at(w, 0.02), at(-w, 0.02), { color });
    if (lod > 0) return;
    for (const k of [-1, 1]) mb.tri(CLOTH, at(k * w, 0.02), at(k * w * 1.45, drop * 0.42), at(k * w * 0.95, drop * 0.36), { color: tone(color, 0.86) });
    mb.quad(CLOTH, at(-w * 0.92, drop), at(w * 0.92, drop), at(w * 0.93, drop - 0.06), at(-w * 0.93, drop - 0.06), { color: tone(color, 0.7) });
  } },
  bags: { wide: 0.22, long: 0.4, draw(mb, x, y, z, drop, rng, lod) {
    const [color, w, h] = [rng.pick(BRIGHT), 0.13, 0.26];
    mb.quad(CLOTH, ...upright(x, y - 0.14 - h, z, w, h), { color });
    if (lod === 0) for (const k of [-1, 1]) mb.cable([[x + k * w * 0.6, y - 0.14, z], [x, y, z]], 0.006, { color: tone(color, 0.6) });
  } },
  bananas: { wide: 0.24, long: 0.62, draw(mb, x, y, z, drop, rng, lod) {
    const color = rng.pick([0xd9ae35, 0xb9b84a, 0x9aa83f]);
    mb.within([1, 0, 0, x, 0, 1, 0, y - 0.62, 0, 0, 1, z], () => mb.lathe(GOODS, lod === 0 ? [[0.05, 0], [0.15, 0.1], [0.13, 0.3], [0.03, 0.46]] : [[0.05, 0], [0.14, 0.2], [0.03, 0.46]], lod === 0 ? 6 : 4, { color }));
    mb.cable([[x, y - 0.18, z], [x, y, z]], 0.012, { color: 0x5f6b35 });
  } },
  lanterns: { wide: 0.24, long: 0.46, draw(mb, x, y, z, drop, rng, lod) {
    const [a, b] = [rng.pick([0xc22e3e, 0xe07b28, 0x2f7f4b, 0x23538c]), rng.pick([0xf0ead8, 0xe8c23c])];
    mb.within([1, 0, 0, x, 0, 1, 0, y - 0.12 - 0.34, 0, 0, 1, z], () => {
      if (lod > 0) return void mb.lathe(CLOTH, [[0.09, 0], [0.15, 0.14], [0.04, 0.34]], 5, { color: a });
      mb.lathe(CLOTH, [[0.08, 0], [0.15, 0.11]], 7, { color: b });
      mb.lathe(CLOTH, [[0.15, 0.11], [0.15, 0.18]], 7, { color: a });
      mb.lathe(CLOTH, [[0.15, 0.18], [0.03, 0.34]], 7, { color: b === 0xf0ead8 ? a : 0xf0ead8 });
    });
    mb.cable([[x, y - 0.12, z], [x, y, z]], 0.003, { color: 0x4a4038 });
  } },
  strings: { wide: 0.07, draw(mb, x, y, z, drop, rng) {
    mb.cable([[x, y - drop, z], [x, y, z]], rng.range(0.008, 0.014), { color: rng.pick([0xe9dcc4, 0x9c3f3f, 0x3f7d86, 0xd6a04a, 0xd8c3ae]) });
  } },
  ribbons: { wide: 0.08, draw(mb, x, y, z, drop, rng) {
    mb.quad(CLOTH, ...upright(x, y - drop, z, 0.02, drop), { color: rng.pick(BRIGHT) });
  } },
  sandals: { wide: 0.18, long: 0.34, draw(mb, x, y, z, drop, rng, lod) {
    const color = rng.pick([0x3a2a22, 0x6b4a30, 0x8c5a3a, 0x2f4a6b, 0xa8485a]);
    for (const k of lod === 0 ? [-1, 1] : [0]) mb.quad(CLOTH, ...upright(x + k * 0.055, y - 0.34, z + k * 0.01, lod === 0 ? 0.045 : 0.09, 0.26), { color: k > 0 ? tone(color, 0.85) : color });
    if (lod === 0) mb.cable([[x, y - 0.09, z], [x, y, z]], 0.003, { color: 0x4a4038 });
  } },
  vessels: { wide: 0.22, long: 0.38, draw(mb, x, y, z, drop, rng, lod) {
    mb.within([1, 0, 0, x, 0, 1, 0, y - 0.38, 0, 0, 1, z], () => mb.lathe(THING, [[0, 0], [0.095, 0.005], [0.13, 0.25]], lod === 0 ? 7 : 4, { color: rng.pick([0xc2423a, 0x2f69b4, 0x3f8a55, 0xd9a233, 0xaeb2b4]) }));
    mb.cable([[x - 0.12, y - 0.13, z], [x, y, z], [x + 0.12, y - 0.13, z]], 0.003, { color: 0x9a9d9f });
  } },
  tyres: { wide: 0.24, long: 0.61, draw(mb, x, y, z, drop, rng, lod) {
    const r = 0.29;
    mb.within([1, 0, 0, x, 0, 0, -1, y - 0.03 - r, 0, 1, 0, z], () => mb.lathe('rubber', [[r - 0.035, 0.018], [r - 0.035, -0.018], [r, -0.018], [r, 0.018], [r - 0.035, 0.018]], lod === 0 ? 12 : 6));
  } },
};
const upright = (x, y, z, w, h) => [[x - w, y, z + 0.008], [x + w, y, z + 0.008], [x + w, y + h, z], [x - w, y + h, z]];
const tone = (color, k) => [16, 8, 0].reduce((c, s) => c | (Math.round(((color >> s) & 255) * k) << s), 0);

/**
 * Goods that hang side by side from a line. Where people walk below them (`low` is false there) they are shorter.
 * @param {{kind: string, drop: number, low: (u: number) => boolean, at: (u: number) => number[], length: number, least?: number, rise?: number}} line
 *   least: height above the ground that they keep elsewhere, rise: height of that ground
 */
function hangFrom(mb, { kind, drop, low, at, length, least = OVER, rise = 0 }, lod, rng) {
  const { wide, draw } = PIECES[kind];
  const n = piecesOn(kind, length);
  const every = lod === 0 ? 1 : Math.max(1, Math.round(0.22 / wide));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5 + rng.range(-0.25, 0.25)) / n;
    const [k, seed] = [rng.range(0.78, 1.08), rng.int(0, 0xffff)];
    if (i % every) continue;
    const [x, y, z] = at(u);
    const lowest = rise + (low(u) ? least : HEAD);
    if (y - longest(kind) < lowest) continue;
    draw(mb, x, y, z + (i % 2 ? 0.05 : -0.05) * Math.min(1, wide * 5), Math.min(drop * k, y - lowest), new Rng('piece', seed), lod);
  }
}
/** How many pieces hang on a line so many metres long: as close as their width allows, more than HUNG to a metre of all kinds. */
export const piecesOn = (kind, length) => Math.max(1, Math.ceil(length / PIECES[kind].wide));

/** Frame of two posts with a bar between them, from which things hang; x along it. @param {{half: number, height: number, kind: string, drop: number, seed: number}} o */
function drawRack(mb, lod, { half, height, kind, drop, seed }) {
  const n = lod === 0 ? 5 : 3;
  const steel = { color: 0x7d8386, caps: lod === 0 };
  for (const s of [-1, 1]) {
    mb.tube(METAL, [[s * half, 0, 0], [s * half, height, 0]], 0.016, n, steel);
    if (lod === 0) mb.tube(METAL, [[s * half, 0.02, -0.22], [s * half, 0.02, 0.22]], 0.016, n, steel);
  }
  mb.tube(METAL, [[-half - 0.03, height, 0], [half + 0.03, height, 0]], 0.016, n, steel);
  hangFrom(mb, { kind, drop, low: () => true, least: 0, at: (u) => [(u * 2 - 1) * (half - 0.28), height - 0.02, 0], length: 2 * half - 0.2 }, lod, new Rng('rack', seed));
}

/** Solids of a pole, from its foot upwards, in the frame of its front. */
export function solidsOfPole({ foot, top }) {
  const at = (y) => { const k = (y - foot[1]) / (top[1] - foot[1]); return [foot[0] + (top[0] - foot[0]) * k, foot[2] + (top[2] - foot[2]) * k]; };
  return [[-0.1, HALVES, HALVES / 2], [HALVES, top[1] - foot[1], 1.35]].map(([y0, y1, mid]) => ({ at: at(foot[1] + mid), y0: foot[1] + y0, y1: foot[1] + y1 }));
}

/** A cloth or plastic sheet spread on the ground, 2w wide and 2d deep. @param {{w: number, d: number, color: number, seed: number}} o */
function drawSpread(mb, lod, { w, d, color, seed }) {
  const rng = new Rng('spread', seed);
  const [nu, nv] = lod === 0 ? [5, 3] : [1, 1];
  const points = Array.from({ length: (nu + 1) * (nv + 1) }, (_, k) => {
    const [i, j] = [k % (nu + 1), Math.floor(k / (nu + 1))];
    const slack = lod === 0 ? 0.03 : 0;
    return [((2 * i) / nu - 1) * w + rng.range(-slack, slack), 0.004 + (lod === 0 ? rng.range(0, 0.011) : 0.004), (1 - (2 * j) / nv) * d + rng.range(-slack, slack)];
  });
  const at = (i, j) => points[j * (nu + 1) + i];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) mb.quad(CLOTH, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), { color: (i + j) % 2 ? tone(color, 0.95) : color });
}

export const TARP_MODELS = Object.freeze({ sheet: { draw: drawSpread }, tarp: { draw: drawTarp }, pole: { draw: drawPole }, rack: { draw: drawRack } });
export const isHung = (kind) => Object.hasOwn(PIECES, kind);
/** The least length of a piece. */
export const longest = (kind) => PIECES[kind].long ?? 0.25;
