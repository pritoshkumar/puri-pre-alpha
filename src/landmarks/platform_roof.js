// Roofs over the platforms of Puri station: one row of lattice posts, steel trusses reaching out to both sides, corrugated sheets with
// the ridge over the posts. After photographs of 2015 and 2019 (docs/references/landmarks.md); what one sees of them is mostly the underside.
//
// Local frame: y = 0 is the platform, z runs along the row of posts, x across it. Close by a roof has its purlins, lattice girders, webs, tube
// lamps and fans; farther away only what still shows: sheets, posts, ties.

import { cross, normalize, sub } from '../shared/mesh_builder.js';
import { lerp, range } from './geom.js';
import { dimmed, tintFor } from './ornament.js';
import { grain } from './wear.js';

const STEEL = 'metal_painted';
const SHEET = 'metal_sheet';
const X = [1, 0, 0];
const Z = [0, 0, 1];

const TONE = Object.freeze({
  steel: tintFor(STEEL, 0x8f8d82),
  web: tintFor(STEEL, 0x7d7b71),
  under: tintFor(SHEET, 0x86827a),
  post: tintFor(STEEL, 0x33564a), // green as far as a hand reaches with a brush
  lamp: 0xffffff,
  fan: tintFor(STEEL, 0xc9c6ba),
  gutter: tintFor(STEEL, 0x6c7073),
  seat: tintFor('stone_chlorite', 0x26332d),
  foot: tintFor('concrete', 0x8f897e),
});
/** Sheets with a coat of blue, faded. */
export const BLUE = tintFor(SHEET, 0x4a86b4);

const PURLINS = [0.1, 0.36, 0.62, 0.88]; // shares of the half width
const GIRDER = 0.5; // where the lattice girders run, share of the half width
const PANEL = 2.25; // m, from one node at the bottom of a girder to the next

/** What a post stands on: a seat of polished stone all round it, or a plain block. Halves across and along, heights. */
export const FOOT = Object.freeze({
  seat: Object.freeze([Object.freeze([1.0, 0.65, 0, 0.5]), Object.freeze([0.42, 0.3, 0.5, 1.1])]),
  plain: Object.freeze([Object.freeze([0.36, 0.36, 0, 0.35])]),
});
export const SHAFT = Object.freeze([0.26, 0.16]);

/** Straight piece of steel; p, q: middle of its upper edge at both ends. side: level unit vector across it. faces: any of l r (sides) b t. */
export function beam(mb, p, q, wide, deep, side, { faces = 'lrb', material = STEEL, ...look }) {
  const d = normalize(sub(q, p));
  let s = side;
  let up = cross(d, s);
  if (up[1] < 0) [s, up] = [s.map((v) => -v), up.map((v) => -v)];
  const at = (e, i, j) => e.map((v, k) => v + (s[k] * i * wide) / 2 - up[k] * j * deep);
  if (faces.includes('r')) mb.face(material, [at(q, 1, 1), at(p, 1, 1), at(p, 1, 0), at(q, 1, 0)], look);
  if (faces.includes('l')) mb.face(material, [at(p, -1, 1), at(q, -1, 1), at(q, -1, 0), at(p, -1, 0)], look);
  if (faces.includes('b')) mb.face(material, [at(p, -1, 1), at(p, 1, 1), at(q, 1, 1), at(q, -1, 1)], look);
  if (faces.includes('t')) mb.face(material, [at(p, 1, 0), at(p, -1, 0), at(q, -1, 0), at(q, 1, 0)], look);
}

/** Flat bar seen from both sides; normal: the direction it faces. */
export function strip(mb, p, q, wide, normal, look) {
  const u = normalize(cross(normal, sub(q, p)));
  const at = (e, j) => e.map((v, k) => v + (u[k] * j * wide) / 2);
  const corners = [at(p, -1), at(q, -1), at(q, 1), at(p, 1)];
  mb.face(STEEL, corners, look);
  mb.face(STEEL, corners.reverse(), look);
}

/**
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {0 | 1 | 2} lod
 * @param {{from: number, to: number, posts: readonly number[], half: (z: number) => number, eave: number, ridge: number, low: number,
 *   foot: 'seat' | 'plain', cover: number, seed: number}} o half: of the roof; low: the ties at the posts; cover: colour of the sheets on top
 */
export function shed(mb, lod, o) {
  const { from, to, posts, half, eave, ridge, low } = o;
  const top = (z, share, below = 0) => [share * half(z), lerp(ridge, eave, Math.abs(share)) - below, z];
  sheets(mb, lod, o);
  for (const z of posts) {
    post(mb, z, lod, o);
    if (lod < 2) for (const s of [1, -1]) {
      beam(mb, [0, low + 0.1, z], [s * 0.95 * half(z), eave - 0.16, z], 0.08, 0.1, Z, { color: TONE.steel, ao: 0.62 });
      if (lod) continue;
      // Truss: rafter, two uprights, two diagonals.
      beam(mb, top(z, 0, 0.13), top(z, s, 0.13), 0.07, 0.1, Z, { color: TONE.steel, ao: 0.5 });
      const tie = (share) => [s * share * half(z), lerp(low + 0.05, eave - 0.2, share / 0.95), z];
      for (const [a, b] of [[0, 0.3], [0.3, 0.62]]) {
        strip(mb, tie(b), top(z, s * b, 0.2), 0.06, Z, { color: TONE.web, ao: 0.5 });
        strip(mb, tie(a), top(z, s * b, 0.2), 0.06, Z, { color: TONE.web, ao: 0.5 });
      }
    }
  }
  const [a, b] = [from + 0.05, to - 0.05];
  if (lod === 2) {
    // The girders under the two slopes, as one plank each.
    for (const s of [1, -1]) beam(mb, [s * GIRDER * half(a), lerp(ridge, eave, GIRDER) - 0.05, a], [s * GIRDER * half(b), lerp(ridge, eave, GIRDER) - 0.05, b], 0.1, lerp(ridge, eave, GIRDER) - low - 0.05, X, { faces: 'lr', color: TONE.steel, ao: 0.5 });
    return;
  }
  for (const s of [1, -1]) {
    // Gutter, and a girder along the platform under either slope.
    beam(mb, [s * (half(a) + 0.05), eave + 0.02, a], [s * (half(b) + 0.05), eave + 0.02, b], 0.13, 0.12, X, { faces: lod ? 'lr' : 'lrb', color: TONE.gutter, ao: 0.85 });
    const y = [low + 0.14, lerp(ridge, eave, GIRDER) - 0.2];
    const line = (z, h) => [s * GIRDER * half(z), h, z];
    if (lod === 0) beam(mb, line(a, y[1]), line(b, y[1]), 0.06, 0.07, X, { color: TONE.steel, ao: 0.5 });
    beam(mb, line(a, y[0]), line(b, y[0]), 0.06, lod ? 0.12 : 0.07, X, { color: TONE.steel, ao: 0.6 });
    if (lod) continue;
    for (const share of PURLINS) beam(mb, top(a, s * share, 0.02), top(b, s * share, 0.02), 0.06, 0.09, X, { color: TONE.steel, ao: 0.5 });
    const nodes = [a, ...posts, b];
    nodes.slice(1).forEach((end, k) => {
      const n = 2 * Math.max(1, Math.round((end - nodes[k]) / PANEL));
      for (let i = 0; i < n; i++) strip(mb, line(lerp(nodes[k], end, i / n), y[i % 2] - 0.03), line(lerp(nodes[k], end, (i + 1) / n), y[1 - (i % 2)] - 0.03), 0.05, X, { color: TONE.web, ao: 0.5 });
    });
  }
  if (lod) return;
  for (const z of [a, b]) for (const e of [1, -1]) beam(mb, top(z, 0, 0.02), top(z, e, 0.02), 0.07, 0.16, Z, { color: TONE.steel, ao: 0.7 });
  posts.slice(0, -1).forEach((z, i) => {
    const middle = (z + posts[i + 1]) / 2;
    const s = i % 2 ? 1 : -1;
    for (const e of [1, -1]) beam(mb, top(middle, 0, 0.13), top(middle, e, 0.13), 0.06, 0.09, Z, { color: TONE.steel, ao: 0.5 });
    // Tube lamps in a row under one girder; a fan on the other side.
    for (const dz of [-3.1, 0, 3.1]) {
      const x = s * GIRDER * half(middle + dz);
      beam(mb, [x, low + 0.05, middle + dz - 0.61], [x, low + 0.05, middle + dz + 0.61], 0.075, 0.055, X, { color: TONE.lamp, ao: 0.9 });
    }
    if (grain(o.seed, i) > 0.45) fan(mb, -s * 0.27 * half(middle), low + 0.05, lerp(ridge, eave, 0.27) - 0.1, middle, grain(o.seed + 1, i));
  });
}

/** Corrugated sheets, seen from above and from below, piece by piece so that they weather differently. */
function sheets(mb, lod, { from, to, posts, half, eave, ridge, cover, seed }) {
  const joints = lod === 2 ? [] : posts.map((z, i) => (z + posts[i - 1]) / 2).filter((_, i) => (lod === 0 ? i > 0 : i > 0 && i % 4 === 0));
  const cuts = [from, ...joints, to];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [z0, z1] = [cuts[i], cuts[i + 1]];
    for (const s of [1, -1]) {
      const look = (tone, salt) => ({ color: dimmed(tone, lod === 2 ? 0.94 : 0.86 + 0.14 * grain(seed + salt, i, s + 1)), uvOrigin: [s * z0, 0] });
      const [p, q] = s > 0 ? [z1, z0] : [z0, z1];
      const slope = (y) => [[s * half(p), eave + y, p], [s * half(q), eave + y, q], [0, ridge + y, q], [0, ridge + y, p]];
      mb.face(SHEET, slope(0), look(cover, 3));
      mb.face(SHEET, slope(-0.02).reverse(), { ...look(TONE.under, 7), aos: [0.42, 0.42, 0.62, 0.62] });
    }
  }
}

// G380 v1. Visual proportions from Pinakpani's January 2021 night views 09 and 11.
// Model coordinates only. Keep the entire assembly inside FOOT and SHAFT.
const paint = (hex, ao) => ({ color: tintFor(STEEL, hex), ao });
const pale = paint(0xd2d0c5, 0.82);
const white = paint(0xeeeae1, 0.9);
const oxide = paint(0x82352b, 0.79);
const edge = paint(0x9a4130, 0.85);
const bolt = paint(0x78766f, 0.75);
const cream = tintFor('plaster', 0xe4d6b7);

// Convex rings ordered toward the second end. Omit buried end faces.
function sleeve(mb, start, end, look, caps = '') {
  if (caps.includes('a')) mb.face(STEEL, [...start].reverse(), look);
  if (caps.includes('b')) mb.face(STEEL, end, look);
  start.forEach((p, i) => {
    const j = (i + 1) % start.length;
    mb.face(STEEL, [p, start[j], end[j], end[i]], look);
  });
}

function post(mb, z, lod, { ridge, low, foot }) {
  const [a, b] = SHAFT;
  const blocks = FOOT[foot];
  const base = blocks.at(-1)[3];
  // Far has no cross arms. Retain its stock proxy pending separate review.
  if (lod === 2) {
    mb.box(STEEL, -a, 0, z - b, a, low + 0.06, z + b, { faces: 'xXzZ', color: dimmed(TONE.post, 1.0), ao: 0.7 });
    return;
  }
  for (const [x, d, y0, y1] of blocks) {
    const seat = foot === 'seat' && y0 === 0;
    mb.box(seat ? 'stone_chlorite' : 'plaster', -x, y0, z - d, x, y1, z + d,
      { faces: 'xXyzZ', color: seat ? TONE.seat : cream, ao: 0.8 });
  }

  const ring = (x, d, y) => [[-x,y,z+d], [x,y,z+d], [x,y,z-d], [-x,y,z-d]];
  mb.box(STEEL, -0.25, base, z - 0.155, 0.25, base + 0.032, z + 0.155, { ...oxide, faces: 'xXyzZ' });
  sleeve(mb, ring(0.199, 0.137, base + 0.029), ring(0.158, 0.111, base + 0.32), oxide, 'b');
  for (const s of [-1, 1]) {
    // A pair of swept cheek fins beds into the sole on each side.
    for (const dz of lod ? [0] : [-0.072, 0.072]) {
      const profile = [[0.163,0.03], [0.244,0.03], [0.179,0.274], [0.163,0.274]];
      if (s < 0) profile.reverse();
      const side = (t) => profile.map(([x,y]) => [s*x, base+y, z+dz+t]);
      sleeve(mb, side(-0.012), side(0.012), edge, 'ab');
    }
    // Follow the open section around the web and both inward returns.
    const section = [[0.142,-0.1], [0.049,-0.1], [0.049,-0.078], [0.12,-0.078],
      [0.12,0.078], [0.049,0.078], [0.049,0.1], [0.142,0.1]];
    if (s < 0) section.reverse();
    const at = (y) => section.map(([x,d]) => [s*x, y, z+d]);
    sleeve(mb, at(base + 0.317), at(low - 0.244), pale);
  }
  for (const fraction of [0.32, 0.72]) {
    const y = lerp(base + 0.32, low - 0.25, fraction);
    for (const d of [-0.108, 0.108]) {
      mb.box(STEEL, -0.15, y - 0.09, z + d - 0.011, 0.15, y + 0.09, z + d + 0.011,
        { ...white, faces: 'xXyYzZ' });
    }
  }

  // Both native ties enter this solid plate. Keep the mid top at the stock cutoff.
  const outline = [[-0.15,-0.25], [0.15,-0.25], [a,-0.176], [a,0.03],
    [0.23,0.06], [-0.23,0.06], [-a,0.03], [-a,-0.176]];
  const plate = (d) => outline.map(([x,y]) => [x, low+y, z+d]);
  sleeve(mb, plate(-0.128), plate(0.128), pale, 'ab');
  if (lod) return;
  mb.box(STEEL, -0.083, low + 0.057, z - 0.064, 0.083, ridge - 0.16, z + 0.064,
    { ...pale, faces: 'xXzZy' });
  for (const s of [-1, 1]) {
    for (const [dy, xs] of [[-0.204, [-0.12,0,0.12]], [-0.12, [-0.21,-0.09,0.09,0.21]], [-0.03, [-0.09,0.09]]]) {
      for (const x of xs) {
        const hex = (r, d) => range(6, (k) => {
          const angle = s * k * Math.PI / 3;
          return [x + r*Math.cos(angle), low + dy + r*Math.sin(angle), z + s*d];
        });
        sleeve(mb, hex(0.016, 0.126), hex(0.012, 0.142), bolt, 'b');
      }
    }
  }
}

/** Ceiling fan with three blades on a rod. */
function fan(mb, x, y, y1, z, turn) {
  const look = { color: TONE.fan, ao: 0.75 };
  strip(mb, [x, y, z], [x, y1, z], 0.03, X, look);
  mb.box(STEEL, x - 0.09, y - 0.13, z - 0.09, x + 0.09, y, z + 0.09, { ...look, faces: 'xXYzZ' });
  for (const k of [0, 1, 2]) {
    const angle = (turn + k / 3) * 2 * Math.PI;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const at = (r) => [x + c * r, y - 0.08, z + s * r];
    strip(mb, at(0.12), at(0.68), 0.14, [0, 1, 0], look);
  }
}
