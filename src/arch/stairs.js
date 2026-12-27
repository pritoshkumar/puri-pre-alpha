// Steps to the first floor out in the open, along a side wall: masonry, a railing, and a gate that is always shut. The solids and the
// drawings come from the same lines, so that where somebody is stopped there is a gate or a railing to see, at every level of detail.

import { Rng } from '../shared/rng.js';
import { B, D, F, L, R, T, mix, sideFrame } from './pen.js';

const WHITE = 0xffffff;
const RUST = 0x7d5238;
const IRON = 'metal_painted';
/** Handrail above the steps and the landing (metres). */
const RAIL = 0.85;
/** Beside the gate the handrail runs level, so high above the ground, until the steps have caught up with it. */
const LEVEL = 1.46;
/** The leaf of the gate ends here, its posts a little higher. */
const LEAF = 1.42;
/** Nobody beside the steps reaches higher than this, not even from a plinth: above it one solid does for many steps. */
const REACH = 2.4;
/** Length of the solids that follow the handrail: longer than a body is wide from its middle, so that each is a small step to the next. */
const PIECE = 0.3;
/** The gate stands this far in front of the first step. */
const PROUD = 0.012;

/**
 * @typedef {{x0: number, x1: number, dir: 1 | -1, width: number, run: number, n: number, rise: number, tread: number, foot: number, top: number}} Flight
 *   in the frame of its wall, from `foot` to `top`; it climbs towards larger x with dir 1. `run`: length of the steps, the landing follows
 */

/** Height of the handrail t metres from the first step. @param {Flight} q */
export const railAt = (q, t) => Math.max(q.foot + LEVEL, q.foot + q.rise + ((q.top - q.foot - q.rise) * Math.min(1, t / q.run)) + RAIL);

/** Where the handrail begins to climb. @param {Flight} q */
const bendOf = (q) => ((LEVEL - RAIL - q.rise) * q.run) / (q.top - q.foot - q.rise);

/**
 * What stops a body: the gate with the level railing beside it, the steps piece by piece up to their railing, the landing.
 * @param {Flight} q @returns {Array<[number, number, number]>} from, to (metres from the first step) and top
 */
export function blocksOf(q) {
  let t = bendOf(q);
  const out = [[0, t, q.foot + LEVEL + 0.05]];
  while (t < q.run - 0.01 && railAt(q, t) < q.foot + REACH) {
    const to = Math.min(q.run, t + PIECE);
    out.push([t, to, railAt(q, (t + to) / 2)]);
    t = to;
  }
  if (t < q.run - 0.01) out.push([t, q.run, railAt(q, t)]);
  out.push([q.run, q.x1 - q.x0, q.top + RAIL]);
  return out;
}

/** How the gate of a house is made: of sheet, of sheet and bars, or of bars; its paint; a bolt or a chain. Assumptions. */
export function gateOf(p) {
  const rng = new Rng(p.seed, 'gate');
  const paint = rng.weighted([[p.palette.grille, 3], [p.palette.door, 3], [p.palette.shutters[0], 2], [0x7a3b2c, 1.5], [0x3f6f5c, 1.5], [0x43698c, 1.2]]);
  return { kind: rng.weighted([['sheet', 4], ['half', 4], ['bars', 3]]), c: mix(paint, 0x8d8478, 0.12 + 0.25 * p.condition), old: p.condition, chain: rng.chance(0.45) };
}

/**
 * The gate in a frame of its own: x across the steps from 0 to w, z towards whoever stands before it.
 * @param {number} lock  side with the lock, that of the open ground: 1 for w, -1 for 0
 */
function drawGate(pen, w, foot, rise, { kind, c, old, chain }, lock, detail) {
  const y0 = foot + rise + 0.035;
  const y1 = foot + LEAF;
  const low = mix(c, RUST, 0.15 + old * 0.4);
  if (detail > 3) {
    pen.front(IRON, 0, w, y0, y1, 0, low, 0.85, 0.95, c);
    pen.back(IRON, 0, w, y0, y1, -0.035, c, 0.8);
    return;
  }
  const near = detail < 2;
  for (const [a, b] of [[0, 0.05], [w - 0.05, w]]) pen.box(IRON, a, b, foot + rise, foot + LEVEL + 0.05, -0.05, 0, c, near ? F | B | L | R | T : F | B | L | R, 0.92);
  const [a, b] = [0.06, w - 0.06];
  const bar = 0.04;
  for (const x of [a, b - bar]) pen.box(IRON, x, x + bar, y0, y1, -0.036, -0.004, c, F | B, 0.95);
  const sheet = kind === 'sheet' ? y1 - bar : kind === 'half' ? y0 + (y1 - y0) * 0.56 : y0;
  for (const y of [y0, y1 - bar, kind === 'sheet' ? y0 + (y1 - y0) * 0.5 : Math.max(sheet, y0 + (y1 - y0) * 0.45)]) pen.box(IRON, a + bar, b - bar, y, y + bar, -0.036, -0.004, c, near ? F | B | T | D : F | B, 0.95);
  if (kind !== 'bars') {
    pen.front(IRON, a + bar, b - bar, y0, sheet, -0.018, low, 0.85, 0.95, c);
    pen.back(IRON, a + bar, b - bar, y0, sheet, -0.022, c, 0.8);
  }
  if (kind !== 'sheet') {
    const n = Math.max(4, Math.round((b - a - 2 * bar) / (near ? 0.095 : 0.15)));
    for (let i = 1; i < n; i++) {
      const x = a + bar + ((b - a - 2 * bar) * i) / n;
      pen.box(IRON, x - 0.012, x + 0.012, sheet, y1 - bar, -0.027, -0.013, c, detail < 1 ? F | B | L | R : F | B, 0.95);
    }
  }
  if (detail > 2) return;
  // Shut with a padlock: on the hasp of a bolt, or on a chain round the post.
  const at = lock > 0 ? w - 0.08 : 0.08;
  const y = y0 + (y1 - y0) * 0.58;
  if (chain) {
    for (const [d, sag] of [[0, 0.05], [0.035, 0.09]]) {
      pen.wire([at - lock * 0.07, y + d, 0.004, at - lock * 0.02, y - sag, 0.014, at + lock * 0.04, y - sag * 0.8, 0.014, at + lock * 0.085, y + d, 0.004], 0.007, 0x9a9890, 0.95);
    }
  } else pen.box('metal_bare', at - 0.075, at + 0.075, y - 0.016, y + 0.016, 0, 0.012, 0x8f8c86, F | T | D, 0.95);
  pen.box('metal_bare', at - 0.026, at + 0.026, y - 0.105, y - 0.045, 0.004, 0.03, 0xd0ab62, F | L | R | D, 0.95);
}

/** Draw something in the plane of the gate: `draw(w, lock)` in a frame that looks away from the steps. */
function facing(pen, q, w, draw) {
  const f = pen.f;
  pen.frame(q.dir > 0 ? sideFrame(f, q.x0 - PROUD, 0, -1) : sideFrame(f, q.x1 + PROUD, w, 1));
  draw(q.dir > 0 ? 1 : -1);
  pen.frame(f);
}

/**
 * The whole thing from close by, in the frame of its wall.
 * @param {Flight} q @param {{inset: number, base: number, side: number, door: number, gate: ReturnType<typeof gateOf>}} o  `base`: where the
 *   masonry goes into the ground; `side`: its paint; `door`: that of the store below the landing
 */
export function drawStairs(pen, q, { inset, base, side, door, gate }, detail) {
  const z1 = inset + q.width;
  const high = q.top - q.foot;
  const end = q.x1 - q.x0;
  /** x at t metres from the foot of the steps. */
  const at = (t) => (q.dir > 0 ? q.x0 + t : q.x1 - t);
  const span = (t0, t1) => (q.dir > 0 ? [at(t0), at(t1)] : [at(t1), at(t0)]);
  const n = detail < 3 ? q.n - 1 : 5;
  const [rise, tread] = [high / (n + 1), q.run / n];
  const riser = (t, y0, y1) => (q.dir > 0 ? pen.left('concrete', at(t), 0, z1, y0, y1, WHITE, 0.62, 0.85) : pen.right('concrete', at(t), 0, z1, y0, y1, WHITE, 0.62, 0.85));
  for (let i = 0; i < n; i++) {
    const y = q.foot + rise * (i + 1);
    const [a, b] = span(tread * i, tread * (i + 1));
    pen.top('concrete', a, b, 0, z1, y, WHITE, 0.7, 0.95);
    riser(tread * i, i > 0 ? y - rise : base, y);
    pen.front('plaster', a, b, base, y, z1, side, 0.7, 0.95);
  }
  const [a, b] = span(q.run, end);
  riser(q.run, q.top - rise, q.top);
  pen.top('concrete', a, b, 0, z1, q.top, WHITE, 0.7, 0.95);
  pen.front('plaster', a, b, base, q.top, z1, side, 0.7, 0.95);
  if (q.dir > 0) pen.right('plaster', b, 0, z1, base, q.top, side, 0.6, 0.9);
  else pen.left('plaster', a, 0, z1, base, q.top, side, 0.6, 0.9);
  // Store below the landing.
  if (detail < 3) pen.box('wood_painted', (a + b) / 2 - 0.34, (a + b) / 2 + 0.34, q.foot, q.foot + 1.7, z1, z1 + 0.012, door, F, 0.85);

  const zr = z1 - 0.05;
  const { c } = gate;
  const bend = bendOf(q);
  const line = (points, r, down = 0) => {
    for (let i = 1; i < points.length; i++) pen.rod(IRON, at(points[i - 1]), railAt(q, points[i - 1]) - down, zr, at(points[i]), railAt(q, points[i]) - down, zr, r, 3, c, 0.95);
  };
  const last = end - 0.05;
  line([0.03, bend, q.run, last], 0.022);
  pen.rod(IRON, at(last), railAt(q, last), zr, at(last), railAt(q, last), 0.05, 0.022, 3, c, 0.95);
  /** Top of the masonry at t. */
  const step = (t) => (t >= q.run ? q.top : q.foot + rise * (Math.floor(t / tread) + 1));
  const apart = detail < 2 ? q.tread * 1.5 : 0.48;
  for (let t = bend; t <= last + 0.01; t += apart) pen.rod(IRON, at(t), step(t) - 0.02, zr, at(t), railAt(q, t), zr, detail < 2 ? 0.012 : 0.016, 3, c, 0.95);
  if (detail < 2) line([bend, q.run, last], 0.011, 0.42);
  // What the level railing closes: a sheet like that of the gate, or bars.
  if (gate.kind === 'bars' && detail < 4) for (let t = 0.12; t < bend - 0.04; t += 0.11) pen.rod(IRON, at(t), step(t) - 0.02, zr, at(t), railAt(q, t), zr, 0.012, 3, c, 0.95);
  else {
    const [low, up] = [[q.foot + q.rise + 0.03, step(bend - 0.01) + 0.03], railAt(q, 0) - 0.03];
    const p = [at(0.02), low[0], zr, at(bend), low[1], zr, at(bend), up, zr, at(0.02), up, zr];
    const turned = [9, 10, 11, 6, 7, 8, 3, 4, 5, 0, 1, 2].map((i) => p[i]);
    pen.face(IRON, q.dir > 0 ? p : turned, c, 0.92);
    pen.face(IRON, q.dir > 0 ? turned : p, c, 0.8);
  }
  facing(pen, q, zr + 0.03, (lock) => drawGate(pen, zr + 0.03, q.foot, q.rise, gate, lock, detail));
}

/**
 * The same from across a square: the slope, its side, the line of the railing, and the gate as a coloured face.
 * @param {Flight} q @param {{inset: number, side: number, gate: ReturnType<typeof gateOf>}} o @param {boolean} fine
 */
export function drawStairsFlat(pen, q, { inset, side, gate }, fine) {
  const z = inset + q.width;
  const at = (t) => (q.dir > 0 ? q.x0 + t : q.x1 - t);
  const [x0, xm, x1] = [at(0), at(q.run), at(q.x1 - q.x0)];
  const base = q.foot - 0.3;
  const y0 = q.foot + q.rise * 0.5;
  pen.face('plaster', q.dir > 0 ? [x0, base, z, x1, base, z, x1, q.top, z, xm, q.top, z, x0, y0, z] : [x1, base, z, x0, base, z, x0, y0, z, xm, q.top, z, x1, q.top, z], side, 0.9);
  pen.face('concrete', q.dir > 0 ? [x0, y0, z, xm, q.top, z, xm, q.top, 0, x0, y0, 0] : [xm, q.top, z, x0, y0, z, x0, y0, 0, xm, q.top, 0], WHITE, 0.85);
  if (fine) pen.top('concrete', Math.min(xm, x1), Math.max(xm, x1), 0, z, q.top, WHITE, 0.85);
  if (q.dir > 0) pen.right('plaster', x1, 0, z, base, q.top, side, 0.75);
  else pen.left('plaster', x1, 0, z, base, q.top, side, 0.75);
  const bend = bendOf(q);
  pen.wire([x0, railAt(q, 0), z, at(bend), railAt(q, bend), z, xm, railAt(q, q.run), z, x1, railAt(q, q.run), z], 0.03, gate.c, 0.95);
  // The level railing beside the gate and the gate itself, from both sides.
  const [a, b] = [Math.min(x0, at(bend)), Math.max(x0, at(bend))];
  pen.front(IRON, a, b, y0, railAt(q, 0), z - 0.05, gate.c, 0.85, 0.95);
  facing(pen, q, z - 0.02, () => {
    pen.front(IRON, 0, z - 0.02, y0, q.foot + LEAF, 0, mix(gate.c, RUST, 0.1 + gate.old * 0.25), 0.85, 0.95);
    if (fine) pen.back(IRON, 0, z - 0.02, y0, q.foot + LEAF, -0.03, gate.c, 0.8);
  });
}
