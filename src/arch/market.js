// Fruit, vegetables and sweets as they lie before a customer: heaps of uneven pieces with single ones on top, long things side
// by side, heads in their leaves, bundles tied at the stalks, hands of bananas on a stem, trays of cut sweets. Everything lies
// on a Place, a small slanting plane, so that the same forms serve for a basket that leans towards the street, an open sack
// and a tray. A piece has only the half that a customer can see. Which kinds there are is ASSUMED unless
// docs/references/architecture.md names a source; nothing here has a name or a price that can be read.

import { F, L, R, T, mix, shade } from './pen.js';

/** @typedef {{x: number, y: number, z: number, sin: number, cos: number, ao: number}} Place  u to the right, v up the slope, n out of it */
/** @typedef {{foot: number[][], ru: number, rv: number, base: number}} Bed  outline, half sizes and height of what holds the goods */

const WHITE = 0xffffff;
const TAU = Math.PI * 2;
/** One piece on the texture `goods` and one tile on `tile_wall`, in metres: goods of other sizes scale the texture by them. */
const CELL = 0.0727;
const TILE = [0.3, 0.2];
/** Tilt at which a thing turns its face to somebody who stands before the shop and looks down on it. */
const FACING = 1.08;

/** @returns {Place} `tilt` 0 lies flat, a quarter turn stands upright; `ao`: light that reaches the place */
export const place = (x, y, z, tilt = 0, ao = 1) => ({ x, y, z, sin: Math.sin(tilt), cos: Math.cos(tilt), ao });
/** A point of a place in the coordinates of the frame. */
const at = (s, u, v, n) => [s.x + u, s.y + v * s.sin + n * s.cos, s.z - v * s.cos + n * s.sin];
/** Place at a point of another one, with a tilt of its own. */
const turned = (s, u, v, n, tilt = FACING) => place(...at(s, u, v, n), tilt, s.ao);

/** Vertex of a place; its normal is given in the same axes, at any length. */
function put(pen, l, s, u, v, n, du, dv, dn, tu, tv, c, ao) {
  const k = 1 / Math.hypot(du, dv, dn);
  return pen.vertex(l, s.x + u, s.y + v * s.sin + n * s.cos, s.z - v * s.cos + n * s.sin, du * k, (dv * s.sin + dn * s.cos) * k, (dn * s.sin - dv * s.cos) * k, tu, tv, c, ao * s.ao);
}

/** Flat polygon on a place; `p`: [u, v, n] for every corner, counter-clockwise from its front. */
const flat = (pen, m, s, p, c, ao = 1) => pen.face(m, p.flatMap(([u, v, n]) => at(s, u, v, n)), c, typeof ao === 'number' ? ao * s.ao : ao.map((k) => k * s.ao));

/** Outlines for a bed, counter-clockwise from the lower left. */
export const oval = (ru, rv, sides) => Array.from({ length: sides }, (_, i) => [Math.sin((TAU * (i - 0.5)) / sides) * ru, -Math.cos((TAU * (i - 0.5)) / sides) * rv]);
export const square = (ru, rv) => [[-ru, -rv], [0, -rv], [ru, -rv], [ru, 0], [ru, rv], [0, rv], [-ru, rv], [-ru, 0]];

// --- bodies ----------------------------------------------------------------------------------------------------------

/** Loose heap over a bed. `size` is that of one piece across and along, `turn` the direction in which long pieces lie. */
function heap(pen, s, { foot, base }, h, size, turn, c, rng, detail) {
  const l = pen.layer('goods');
  const n = foot.length;
  l.room(2 * n + 1, 9 * n);
  const [cu, cv] = [Math.cos(turn), Math.sin(turn)];
  const [ku, kv] = [CELL / size[0], CELL / size[1]];
  const [su, sv] = [rng.float(), rng.float()];
  const add = (u, v, up, du, dv, ao) => put(pen, l, s, u, v, up, du, dv, 1, (v * cu - u * cv) * ku + su, (u * cu + v * cv) * kv + sv, c, ao);
  let before = -1;
  for (const [k, lift, out, ao] of detail === 0 ? [[1, 0, 1.1, 0.6], [0.6, 0.8, 0.4, 0.92]] : [[1, 0, 0.8, 0.66]]) {
    let first = 0;
    for (let i = 0; i < n; i++) {
      const q = k === 1 ? 1 : k * rng.range(0.82, 1.18);
      const [u, v] = foot[i];
      const d = Math.hypot(u, v) || 1;
      const id = add(u * q, v * q, base + h * lift * (k === 1 ? 1 : rng.range(0.84, 1.14)), (u / d) * out, (v / d) * out, ao);
      if (i === 0) first = id;
    }
    if (before >= 0) for (let i = 0, j = n - 1; i < n; j = i++) {
      pen.triangle(l, before + j, before + i, first + i);
      pen.triangle(l, before + j, first + i, first + j);
    }
    before = first;
  }
  const top = add(0, 0, base + h, 0, 0, 1);
  for (let i = 0, j = n - 1; i < n; j = i++) pen.triangle(l, before + j, before + i, top);
}

/** Height of that heap at the part `f` of the way from its middle to its rim. */
const heightOf = (h, f) => h * (f < 0.6 ? 1 - f / 3 : 2 * (1 - f));

/**
 * Round thing with its middle at (u, v, n): a fan with a raised middle, which passes for a ball as long as it is seen from its
 * front. `rim`: one colour or two in turns, for ribs and leaves; `size`: of the pieces, if it is made of `goods`.
 */
function ball(pen, s, u, v, n, r, top, rim, { sides = 7, tilt = FACING, high = 0.9, size = 0 } = {}) {
  const f = turned(s, u, v, n, tilt);
  const l = pen.layer(size ? 'goods' : 'plastic');
  l.room(sides + 1, sides * 3);
  const k = size ? CELL / size : 1;
  const middle = put(pen, l, f, 0, 0, r * high, 0, 0, 1, u * k, v * k, top, 1);
  for (let i = 0; i < sides; i++) {
    const a = (TAU * (i + 0.5)) / sides;
    const [cu, cv] = [Math.cos(a), Math.sin(a)];
    put(pen, l, f, cu * r, cv * r, 0, cu, cv, 0.35, (u + cu * r * 1.3) * k, (v + cv * r * 1.3) * k, typeof rim === 'number' ? rim : rim[i % rim.length], 0.7 + 0.12 * cv);
    pen.triangle(l, middle, middle + 1 + i, middle + 1 + ((i + 1) % sides));
  }
}

/**
 * Upper half of a long body that lies on a place: its axis starts at (u, v, n) and runs in the direction q. `stations`:
 * [distance, radius, colour, sideways]; radius 0 is a point. `size` of a piece across and along, if it is made of `goods`.
 */
function body(pen, s, u, v, n, q, stations, strips = 2, size = null, m = size ? 'goods' : 'plastic') {
  const l = pen.layer(m);
  const [cq, sq] = [Math.cos(q), Math.sin(q)];
  const [gu, gv] = size ? [CELL / size[0], CELL / size[1]] : [1, 1];
  const wide = Math.max(...stations.map((p) => p[1])) * gu;
  l.room(stations.length * (strips + 1), stations.length * strips * 6);
  let [last, many] = [-1, 0];
  stations.forEach(([e, r, c, off = 0], j) => {
    const count = r > 0 ? strips + 1 : 1;
    const along = r > 0 ? 0 : j === 0 ? -1 : 1;
    let first = 0;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? Math.PI / 2 : (Math.PI * i) / strips;
      const [side, up] = [-Math.cos(t), Math.sin(t)];
      const w = off + side * r;
      const id = put(pen, l, s, u + cq * e - sq * w, v + sq * e + cq * w, n + up * r, cq * along - sq * side, sq * along + cq * side, up + 0.12, t * wide, e * gv, c, 0.6 + 0.4 * up);
      if (i === 0) first = id;
    }
    if (last >= 0) for (let i = 0; i < strips; i++) {
      if (many === 1) pen.triangle(l, last, first + i, first + i + 1);
      else if (count === 1) pen.triangle(l, last + i, first, last + i + 1);
      else {
        pen.triangle(l, last + i, first + i, first + i + 1);
        pen.triangle(l, last + i, first + i + 1, last + i + 1);
      }
    }
    [last, many] = [first, count];
  });
}

/** Crooked thing like a banana, seen from its outer side: a strip along four points, `w` wide in the direction `a`. */
function finger(pen, p, w, a, o, c, tip, ao) {
  const l = pen.layer('plastic');
  l.room(6, 12);
  const add = (q, side, colour, k) =>
    pen.vertex(l, q[0] + a[0] * side * w, q[1] + a[1] * side * w, q[2] + a[2] * side * w, ...unit(o[0] + a[0] * side * 2.4, o[1] + a[1] * side * 2.4, o[2] + a[2] * side * 2.4), side * w, k * 0.1, colour, ao);
  const k = add(p[0], 0, shade(c, 0.8), 0);
  for (const j of [1, 2]) for (const side of [-0.5, 0.5]) add(p[j], side, c, j);
  add(p[3], 0, tip, 3);
  for (const [i, j, q] of [[0, 2, 1], [1, 2, 4], [1, 4, 3], [3, 4, 5]]) pen.triangle(l, k + i, k + j, k + q);
}

const unit = (x, y, z) => {
  const k = 1 / Math.hypot(x, y, z);
  return [x * k, y * k, z * k];
};

/** Cut fruit: rind, flesh and middle, seen on the cut. */
function halved(pen, s, u, v, n, r, colours, tilt = FACING) {
  const f = turned(s, u, v, n, tilt);
  colours.forEach(([part, c], i) => flat(pen, 'plastic', f, oval(r * part, r * part, 9 - i).map(([a, b]) => [a, b, 0.002 * i]), c, 0.98));
}

/** Leaves standing round a head, open towards the customer; without a number of leaves one wavy rim of broad ones. */
function collar(pen, s, u, v, n, r, count, long, half, c, rng) {
  const f = turned(s, u, v, n, 0.95);
  if (!count) return flat(pen, 'plastic', f, oval(r * long, r * long, 8).map(([a, b]) => [a, b, 0].map((q) => q * rng.range(0.86, 1.1))), shade(c, rng.range(0.85, 1.1)), 0.8);
  const l = pen.layer('plastic');
  l.room(count * 3, count * 3);
  const from = rng.range(0, 1);
  for (let i = 0; i < count; i++) {
    const a = (TAU * (i + from)) / count;
    const far = r * long * rng.range(0.88, 1.12);
    const green = shade(c, rng.range(0.8, 1.15));
    let k = 0;
    for (const [w, d, up, light] of [[-half, r * 0.72, -0.02, 0.7], [0, far, r * 0.42, 1.12], [half, r * 0.72, -0.02, 0.7]]) {
      const [cu, cv] = [Math.cos(a + w), Math.sin(a + w)];
      const id = put(pen, l, f, cu * d, cv * d, up, -cu * 0.5, -cv * 0.5, 1, cu * d, cv * d, shade(green, light), light > 1 ? 1 : 0.6);
      if (w < 0) k = id;
    }
    pen.triangle(l, k, k + 1, k + 2);
  }
}

/** Leaves tied at their stalks: the cut ends lie at (u, v), the leaves open in the direction q. */
function tuft(pen, s, u, v, n, q, long, c, stalk, rng) {
  const [cq, sq] = [Math.cos(q), Math.sin(q)];
  const across = (e, w, up) => [u + cq * e - sq * w, v + sq * e + cq * w, n + up];
  // Stalks, thinner at the string.
  flat(pen, 'goods', s, [across(0, 0.03, 0.01), across(0, -0.03, 0.01), across(long * 0.26, -0.017, 0.03), across(long * 0.26, 0.017, 0.03)], stalk, [0.8, 0.8, 1, 1]);
  flat(pen, 'fabric', s, [across(long * 0.19, 0.021, 0.028), across(long * 0.19, -0.021, 0.028), across(long * 0.24, -0.02, 0.032), across(long * 0.24, 0.02, 0.032)], 0xb09a68);
  const l = pen.layer('leaf');
  l.room(8, 18);
  // The middle of the twig on the texture is full of leaves; the zigzag of the rim gives the bundle its tips.
  const k = 0.13 / (long * 0.7);
  const from = rng.range(0, 2);
  const add = (along, side, up, light, ao) =>
    put(pen, l, s, u + cq * along - sq * side, v + sq * along + cq * side, n + up, cq * 0.3 - sq * side * 3, sq * 0.3 + cq * side * 3, 1, side * k - pen.uShift, from + along * 1.4, shade(c, light), ao);
  const middle = add(long * 0.22, 0, 0.036, 0.7, 0.7);
  for (let i = 0; i < 7; i++) {
    const w = (i / 6 - 0.5) * 2.9;
    const far = long * (i % 2 ? 0.8 : 0.58) * rng.range(0.9, 1.1);
    add(long * 0.22 + Math.cos(w) * far, Math.sin(w) * far * 0.9, 0.04 + 0.03 * Math.cos(w * 2), i % 2 ? 1.12 : 0.85, i % 2 ? 1 : 0.8);
    if (i > 0) pen.triangle(l, middle, middle + i, middle + i + 1);
  }
}

// --- what things lie in ----------------------------------------------------------------------------------------------

/** Flat basket: its wall as one seen from above sees it, from the foot up to the rim, the straw running round it. */
function basket(pen, s, foot, h, c) {
  const l = pen.layer('roof_thatch');
  const n = foot.length;
  l.room(n * 2 + 2, n * 6);
  for (let i = 0; i <= n; i++) {
    const [u, v] = foot[i % n];
    const k = put(pen, l, s, u * 1.08, v * 1.08, 0.004, u, v, 0.12, 0, i * 0.3, c, 0.6);
    put(pen, l, s, u * 0.94, v * 0.94, h + 0.014, u, v, 0.4, 0.2, i * 0.3, c, 1);
    if (i === 0) continue;
    pen.triangle(l, k - 2, k, k + 1);
    pen.triangle(l, k - 2, k + 1, k - 1);
  }
}

/** Crate or carton that leans with its goods: front, inner face of its rear wall, and the sides that nothing stands beside. */
function crate(pen, m, s, ru, rv, h, c, detail, sides) {
  flat(pen, m, s, [[-ru, -rv, 0], [ru, -rv, 0], [ru, -rv, h], [-ru, -rv, h]], c, [0.7, 0.7, 0.98, 0.98]);
  if (detail > 1) return;
  if (m === 'plastic') flat(pen, m, s, [[-ru * 0.86, -rv - 0.002, h * 0.36], [ru * 0.86, -rv - 0.002, h * 0.36], [ru * 0.86, -rv - 0.002, h * 0.56], [-ru * 0.86, -rv - 0.002, h * 0.56]], shade(c, 0.4), 0.8);
  if (sides & R) flat(pen, m, s, [[ru, -rv, 0], [ru, rv, 0], [ru, rv, h], [ru, -rv, h]], c, 0.7);
  if (sides & L) flat(pen, m, s, [[-ru, rv, 0], [-ru, -rv, 0], [-ru, -rv, h], [-ru, rv, h]], c, 0.7);
  flat(pen, m, s, [[-ru, rv, h - 0.03], [ru, rv, h - 0.03], [ru, rv, h + 0.03], [-ru, rv, h + 0.03]], shade(c, 0.85), 0.8);
}

/** What single large things lie on. Of a square bed the corners are enough. */
const litter = (pen, s, { foot, base }, m, c, ao = 0.7) => flat(pen, m, s, foot.filter((_, i) => foot[1][0] !== 0 || i % 2 === 0).map(([u, v]) => [u, v, base - 0.015]), c, ao);

// --- kinds -----------------------------------------------------------------------------------------------------------

/** How a kind fills its bed. Every one takes (pen, s, bed, kind, rng, detail). */
const FORMS = {
  /** Heap of round pieces of uneven size. */
  round(pen, s, bed, k, rng, detail) {
    const { ru, rv, base } = bed;
    const h = Math.min(ru, rv) * rng.range(0.45, 0.62);
    heap(pen, s, bed, h, k.size, rng.range(0, 3), k.c, rng, detail);
    if (detail > 0) return;
    const from = rng.range(0, TAU);
    for (let i = 0; i < 2; i++) {
      const f = rng.range(0.2, 0.7);
      const a = from + (TAU * i) / 2 + rng.range(-0.8, 0.8);
      single(pen, s, Math.cos(a) * ru * f, Math.sin(a) * rv * f, base + heightOf(h, f), k, rng);
    }
  },
  /** Long things side by side, more or less in one direction. */
  long(pen, s, bed, k, rng, detail) {
    const { ru, base } = bed;
    const turn = 1.57 + rng.range(-0.55, 0.55);
    heap(pen, s, bed, 0.06, [k.r * 1.9, k.long * 0.8], turn, shade(k.c, 0.85), rng, detail);
    if (detail > 0) return;
    for (let i = 0; i < 2; i++) {
      const across = (i - 0.5) * ru * 0.7 + rng.range(-1.5, 1.5) * k.r;
      // Across the others, so that their ends show.
      const q = turn + rng.range(0.35, 0.8) * (i ? 1 : -1);
      const r = k.r * rng.range(1, 1.2);
      const long = k.long * rng.range(0.95, 1.12);
      const c = shade(k.c, rng.range(0.85, 1.12));
      const start = -long / 2 + rng.range(-0.12, 0.12) * k.long;
      const [cq, sq] = [Math.cos(q), Math.sin(q)];
      const [a, b] = k.fat ?? [0.8, 1];
      body(pen, s, cq * start + Math.sin(turn) * across, sq * start - Math.cos(turn) * across, base + 0.055 * (1 - Math.abs(across) / (ru * 1.4)) + r * 0.5, q,
        [[0, 0, k.foot ?? c], [long * 0.15, r * a, mix(c, k.foot ?? c, 0.2)], [long * 0.8, r * b, c, long * (k.bend ?? 0.03) * (i % 2 ? 1 : -1)], [long, 0, k.tip ?? c]]);
    }
  },
  /** Pods and other thin things: a heap with stray ones across it. */
  thin(pen, s, bed, k, rng, detail) {
    const turn = rng.range(0.6, 2.5);
    heap(pen, s, bed, 0.09, k.size, turn, k.c, rng, detail);
    if (detail > 0) return;
    for (let i = 0; i < 2; i++) {
      const f = rng.range(0.1, 0.6);
      const a = 3 * i + rng.range(-0.8, 0.8);
      const long = k.size[1] * rng.range(0.9, 1.2);
      const q = turn + rng.range(-0.9, 0.9);
      body(pen, s, Math.cos(a) * bed.ru * f - (Math.cos(q) * long) / 2, Math.sin(a) * bed.rv * f - (Math.sin(q) * long) / 2, bed.base + heightOf(0.09, f) + 0.004, q, [[0, 0, shade(k.c, 0.8)], [long * 0.4, k.size[0] * 0.62, k.c], [long, 0, k.c]]);
    }
  },
  /** Cauliflowers and cabbages with their leaves. */
  heads(pen, s, bed, k, rng, detail) {
    const { ru, rv, base } = bed;
    litter(pen, s, bed, 'plastic', 0x44562f, 0.5);
    const r = Math.min(k.r, ru / 2.6, rv / 1.7);
    for (let row = detail === 0 ? 1 : 0; row >= 0; row--) for (let i = 0, count = 3 - row; i < count; i++) {
      const [u, v, big] = [(i - (count - 1) / 2) * Math.min(ru * 0.72, r * 2.05), (row ? 0.44 : -0.42) * rv, r * rng.range(0.9, 1.1)];
      if (detail === 0) collar(pen, s, u, v, base + r * 0.35, big, k.leaves, k.far, k.half, k.leaf, rng);
      ball(pen, s, u, v, base + r * 0.4, big * 0.9, k.c, k.rim, { tilt: 0.95, high: 0.7 });
    }
  },
  /** Bundles of leaves, their stalks towards the customer. */
  leaves(pen, s, bed, k, rng, detail) {
    const { ru, rv, base } = bed;
    litter(pen, s, bed, 'plastic', shade(k.c, 0.42), 0.5);
    for (let row = detail === 0 ? 1 : 0; row >= 0; row--) for (let i = 0, count = 3 - row; i < count; i++)
      tuft(pen, s, (i - (count - 1) / 2) * ru * 0.66 + rng.range(-0.015, 0.015), (row ? -0.1 : -0.98) * rv, base + 0.012 + row * 0.02, 1.57 + rng.range(-0.22, 0.22), rng.range(0.25, 0.3), shade(k.c, rng.range(0.88, 1.12)), k.stalk, rng);
  },
  /** Long pods in bundles as thick as a wrist. */
  pods(pen, s, bed, k, rng, detail) {
    litter(pen, s, bed, 'fabric', 0xa98a58, 0.6);
    for (let i = 0; i < 2; i++) {
      const [q, v, long] = [rng.range(-0.12, 0.12), (i - 0.5) * bed.rv * 0.95, bed.ru * 1.95];
      const [u, n] = [-Math.cos(q) * long * 0.5, bed.base];
      body(pen, s, u, v - Math.sin(q) * long * 0.5, n, q, [[0.03, 0.05, shade(k.c, 0.8)], [long - 0.04, 0.045, k.c]], 4, [0.013, 0.7]);
      for (const e of [0.27, 0.72]) body(pen, s, u, v - Math.sin(q) * long * 0.5, n + 0.004, q, [[long * e, 0.049, 0xc9b27a], [long * e + 0.018, 0.049, 0xc9b27a]]);
      if (detail === 0) for (let j = 0; j < 3; j++) {
        const w = (j - 1) * 0.026;
        body(pen, s, u - Math.sin(q) * w, v - Math.sin(q) * long * 0.5 + Math.cos(q) * w, n + 0.03 - Math.abs(j - 1) * 0.012, q, [[long - 0.09, 0, k.c], [long - 0.05, 0.008, k.c], [long + rng.range(0, 0.06), 0, shade(k.c, 0.8)]]);
      }
    }
  },
  /** Large long fruit side by side: papayas. */
  thick(pen, s, bed, k, rng, detail) {
    litter(pen, s, bed, 'roof_thatch', WHITE, 0.7);
    for (let i = 0; i < 3; i++) {
      const [r, long, q] = [k.r * rng.range(0.85, 1.05), Math.min(k.long * rng.range(0.85, 1.05), bed.rv * 1.75), 1.57 + rng.range(-0.25, 0.25)];
      const ripe = rng.pick(k.tones);
      body(pen, s, (i - 1) * bed.ru * 0.62 - Math.cos(q) * long * 0.5, -long * 0.5, bed.base + r * 0.3, q, [[0, 0, shade(ripe, 0.7)], [long * 0.25, r, ripe], [long * 0.7, r * 0.72, mix(ripe, k.c, 0.6)], [long, 0, k.c]], detail === 0 ? 4 : 2);
    }
  },
  /** Pineapples lie with their crowns up the slope. */
  crowned(pen, s, bed, k, rng, detail) {
    litter(pen, s, bed, 'roof_thatch', WHITE, 0.6);
    for (let i = 0; i < 3; i++) pineapple(pen, turned(s, (i - 1) * bed.ru * 0.62, -bed.rv * 0.8, bed.base + 0.02, 0.85), k, rng.range(-0.12, 0.12), rng, detail);
  },
  /** Green coconuts, one of them cut open; melons the same way. */
  large(pen, s, bed, k, rng, detail) {
    const { ru, rv, base } = bed;
    litter(pen, s, bed, 'roof_thatch', 0xd9d0c0, 0.55);
    const r = Math.min(k.r, ru / 2.4);
    for (let row = 1; row >= 0; row--) for (let i = 0, count = 3 - row; i < count; i++) {
      const [u, v] = [(i - (count - 1) / 2) * r * 1.9, (row ? 0.42 : -0.42) * rv];
      if (row === 0 && i === 1 && detail === 0) halved(pen, s, u, v, base + r * 0.75, r * 0.98, k.cut, 1);
      else ball(pen, s, u, v, base + r * 0.45, r * rng.range(0.92, 1.06), shade(k.c, rng.range(0.92, 1.1)), k.rim, { sides: 9, tilt: 0.95, high: 0.85 });
    }
  },
  /** Hands of bananas, the crown towards the wall. */
  hands(pen, s, bed, k, rng, detail) {
    litter(pen, s, bed, 'fabric', 0xb89a66, 0.65);
    for (let i = 0; i < 2; i++) hand(pen, s, (i - 0.5) * bed.ru * 1.02, bed.rv * 0.56, bed.base + 0.02, k, rng, detail);
  },
};

/** One loose piece on top of a heap, or rolled down from it. */
function single(pen, s, u, v, n, k, rng) {
  const r = (k.size[0] / 2) * rng.range(1, 1.4);
  const c = shade(k.c, rng.range(0.82, 1.08));
  ball(pen, s, u, v, n + r * 0.35, r, k.top ? mix(c, k.top, 0.7) : mix(c, WHITE, 0.12), c);
}

/** Pineapple that stands or leans: body of scales, stiff leaves above. */
function pineapple(pen, s, k, q, rng, detail) {
  const [r, h] = [k.r * rng.range(0.9, 1.08), k.long * rng.range(0.9, 1.08)];
  const c = shade(k.c, rng.range(0.85, 1.1));
  body(pen, s, 0, 0, 0, 1.57 + q, [[0, r * 0.78, mix(c, 0xe8b040, 0.6)], [h * 0.4, r, c], [h, r * 0.66, mix(c, 0x6f8a45, 0.5)]], detail === 0 ? 3 : 2, [0.03, 0.03]);
  const [u, v] = [Math.sin(-q) * h, Math.cos(q) * h];
  for (let i = 0; i < 5; i++) {
    const a = 1.57 + q + (i - 2) * 0.42;
    const far = 0.15 - 0.022 * Math.abs(i - 2);
    flat(pen, 'plastic', s, [[u - Math.sin(a) * 0.022, v + Math.cos(a) * 0.022 - 0.02, 0.02 + 0.006 * i], [u + Math.sin(a) * 0.022, v - Math.cos(a) * 0.022 - 0.02, 0.02 + 0.006 * i], [u + Math.cos(a) * far, v + Math.sin(a) * far, 0.05 + 0.03 * (i % 2)]], i % 2 ? 0x8fa573 : 0x6a8758, 0.95);
  }
}

/** Hand of bananas on a slope: it hangs from its crown at (u, v). */
function hand(pen, s, u, v, n, k, rng, detail) {
  const count = detail === 0 ? 6 : 4;
  const long = k.long * rng.range(0.92, 1.1);
  const c = shade(rng.pick(k.tones), rng.range(0.94, 1.06));
  const o = [0, s.cos, s.sin];
  for (let i = 0; i < count; i++) {
    // Side by side at the crown, then apart, their ends bent back towards the middle.
    const t = i / (count - 1) - 0.5;
    const [q, bend] = [-1.57 + t * 1.25, t * 0.34];
    const [cq, sq] = [Math.cos(q), Math.sin(q)];
    const p = [[0, 0, 0.012], [0.32, bend * 0.55, 0.045], [0.78, bend * 0.4, 0.04], [1, -bend * 0.5, 0.012]].map(([e, w, up]) => at(s, u + t * 0.09 + (cq * e + sq * w) * long, v + (sq * e - cq * w) * long, n + up + 0.005 * (i % 2)));
    finger(pen, p, k.r * 2.4, [sq, -cq * s.sin, cq * s.cos], o, i % 2 ? shade(c, 0.88) : c, 0x6a5a2a, 0.95);
  }
  flat(pen, 'plastic', s, [[u - 0.05, v - 0.03, n + 0.034], [u + 0.05, v - 0.03, n + 0.034], [u + 0.03, v + 0.025, n + 0.02], [u - 0.03, v + 0.025, n + 0.02]], shade(c, 0.62), 0.9);
}

/**
 * Bunch of bananas as cut from the plant: hands one above the other round a stem that hangs from (x, y, z), every finger
 * bent upwards. The fingers are pieces of the texture drawn out in length; the uneven rim of every hand is their tips.
 */
export function bunch(pen, x, y, z, long, green, rng, detail) {
  const c = green ? 0x8fae48 : 0xf0c93c;
  pen.rod('plastic', x, y - long, z, x, y, z, 0.022, 3, 0x9aa35a, 0.8, 0.018);
  const l = pen.layer('goods');
  const columns = detail === 0 ? 6 : 4;
  const hands = Math.max(2, Math.round((long - 0.1) / 0.15));
  for (let h = hands - 1; h >= 0; h--) {
    const [y0, k] = [y - 0.25 - h * 0.145, 1.06 - (h / hands) * 0.22];
    const from = rng.float();
    l.room((columns + 1) * 3, columns * 12);
    let first = 0;
    for (let i = 0; i <= columns; i++) {
      const a = (i / columns - 0.5) * 3.5;
      const [sa, ca] = [Math.sin(a), Math.cos(a)];
      [[0.045, 0, -0.9, 0.55], [0.122, 0.055, -0.15, 0.85], [0.116, 0.162 + 0.02 * (i % 2 ? 1 : -1) + rng.range(-0.008, 0.008), 0.25, 1]].forEach(([d, up, slope, ao], j) => {
        const id = pen.vertex(l, x + sa * d * k, y0 + up * k, z + ca * d * k, ...unit(sa, slope, ca), a * 0.12 * (CELL / 0.036) + from, (j === 0 ? 0 : up + 0.07) * (CELL / 0.17) + from, j === 2 ? mix(c, 0x8a7a34, 0.22) : c, ao);
        if (i === 0 && j === 0) first = id;
      });
    }
    for (let i = 0; i < columns; i++) for (const j of [0, 1]) {
      const p = first + i * 3 + j;
      pen.triangle(l, p, p + 3, p + 4);
      pen.triangle(l, p, p + 4, p + 1);
    }
  }
}

/** Sold by weight and by the piece. Sizes in metres: across and along. */
const KINDS = {
  vegetables: [
    { form: 'round', c: 0xcfa974, size: [0.052, 0.066], sacked: true }, // potatoes
    { form: 'round', c: 0xb4566a, size: [0.056, 0.056], top: 0xd9a0a0, sacked: true }, // onions
    { form: 'round', c: 0xd2382b, size: [0.058, 0.058], top: 0xe2705a }, // tomatoes
    { form: 'heads', c: 0xfaf3de, rim: [0xd6c594, 0xfbf5e4, 0xe3d4a8], r: 0.1, leaves: 5, far: 1.32, half: 0.62, leaf: 0x8fb058 }, // cauliflowers
    { form: 'long', c: 0x4d2a5e, foot: 0x6f9a4a, r: 0.027, long: 0.19, fat: [0.62, 1.05], bend: 0.05 }, // brinjals
    { form: 'leaves', c: 0x6f9f48, stalk: 0xb9cc86 }, // spinach and the like
    { form: 'long', c: 0x5f8a3c, tip: 0xb9cc8a, r: 0.024, long: 0.2 }, // cucumbers
    { form: 'heads', c: 0xd3e0a6, rim: [0xa9c478, 0x8fae5f], r: 0.105, far: 1.2, leaf: 0x7f9f55 }, // cabbages
    { form: 'thin', c: 0x5f8f3c, size: [0.015, 0.095] }, // okra and green chillies
    { form: 'long', c: 0x6f933f, foot: 0x8fae5a, r: 0.026, long: 0.3, fat: [0.6, 1] }, // ridge gourds
    { form: 'pods', c: 0x7f9a55 }, // drumstick pods
    { form: 'long', c: 0xe27a2c, foot: 0x7f9a4a, tip: 0xc9803a, r: 0.018, long: 0.17, fat: [1.1, 0.62] }, // carrots
    { form: 'leaves', c: 0xa04a58, stalk: 0xc9808a }, // red leaves
  ],
  fruit: [
    { form: 'round', c: 0xf0861c, size: [0.07, 0.07], top: 0xf7a548 }, // oranges
    { form: 'hands', c: 0xe9c63a, tones: [0xf2cc3c, 0xf2cc3c, 0xc3c24a], r: 0.02, long: 0.26 }, // bananas
    { form: 'round', c: 0xb8302c, size: [0.072, 0.072], top: 0xe0a04a }, // apples
    { form: 'thick', c: 0x7f9a45, tones: [0xe8a23a, 0xd9b23c, 0x9fae48], r: 0.07, long: 0.31 }, // papayas
    { form: 'large', c: 0x8fb04c, rim: [0x5f8436, 0x6f943e, 0x577a32], r: 0.1, cut: [[1, 0x8a9a4c], [0.74, 0xf8f5ea], [0.5, 0x9aa39c]] }, // green coconuts
    { form: 'crowned', c: 0xcf9a45, r: 0.06, long: 0.19 }, // pineapples
    { form: 'round', c: 0xb5c865, size: [0.062, 0.066], top: 0xd3dc92 }, // guavas
    { form: 'round', c: 0xc3cc44, size: [0.066, 0.066], top: 0xdfe07a }, // sweet limes
    { form: 'large', c: 0x4f7a3a, rim: [0x2f5230, 0x7f9f58, 0x2f5230], r: 0.115, cut: [[1, 0x4f7a3a], [0.9, 0xf0e2c8], [0.82, 0xd63f3a]] }, // melons
    { form: 'round', c: 0x9a2f3c, size: [0.068, 0.068], top: 0xc9604f }, // pomegranates
  ],
};
/** What comes in sacks, and what stands about in crates. */
export const SACKED = KINDS.vegetables.filter((k) => k.sacked);
export const LOOSE = KINDS.fruit.filter((k) => k.form === 'round');
const PLASTIC = [0x2f6fb0, 0xc24a3e, 0x3f8a45, 0xe0b23c, 0x8f9699];

/** The kinds of a shop in the order in which they lie there: every one once before the first comes again. */
function assortment(trade, n, rng) {
  const all = [...KINDS[trade]];
  for (let i = all.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [all[i], all[j]] = [all[j], all[i]];
  }
  return Array.from({ length: n }, (_, i) => all[i % all.length]);
}

/** One kind in a basket, a crate, on jute or on a steel plate. `s` is the middle of its foot, ru and rv are its half sizes. */
function display(pen, s, k, holder, ru, rv, rng, detail, sides = L | R) {
  const crated = typeof holder !== 'string';
  const base = crated ? 0.085 : { basket: 0.065, jute: 0.012, plate: 0.02 }[holder];
  const foot = crated ? square(ru, rv) : oval(ru, rv, detail === 0 ? 8 : 6);
  if (crated) crate(pen, holder.m, s, ru, rv, base, holder.c, detail, sides);
  else if (holder === 'basket') basket(pen, s, foot, base, shade(0xfff0d8, rng.range(0.82, 1)));
  else if (holder === 'plate') flat(pen, 'metal_bare', s, foot.map(([u, v]) => [u * 1.1, v * 1.1, base - 0.006]), WHITE, 0.9);
  else if (detail === 0) flat(pen, 'fabric', s, [[-ru * 1.06, -rv * 0.98, 0.006], [ru * 1.02, -rv * 1.05, 0.006], [ru * 1.08, rv, 0.006], [-ru, rv * 1.04, 0.006]], 0xb89a66, 0.8);
  const inside = 0.96;
  FORMS[k.form](pen, s, { foot: foot.map(([u, v]) => [u * inside, v * inside]), ru: ru * (crated ? 1 : 0.92), rv: rv * (crated ? 1 : 0.92), base }, k, rng, detail);
}

/** Card with a price, scrawled so that nobody can read it, stuck into the goods. */
function slip(pen, x, y, z, rng) {
  const [w, h, lean, turn] = [rng.range(0.045, 0.06), rng.range(0.07, 0.09), 0.02, rng.range(-0.014, 0.014)];
  const c = rng.pick([0xf6f3e6, 0xf6f3e6, 0xf2d86a]);
  pen.face('plastic', [x - w, y - turn, z, x + w, y + turn, z, x + w - turn, y + h + turn, z - lean, x - w - turn, y + h - turn, z - lean], c, 0.98);
  const ink = rng.pick([0x2c3f7a, 0x2a2a2c, 0xa8322c]);
  const [a, b, up, zf] = [x - w * 0.65, x + w * rng.range(0.2, 0.65), y + h * 0.5, z - lean * 0.5 + 0.002];
  pen.face('plastic', [a, up, zf, b, up + 0.008, zf, b, up + 0.017, zf, a, up + 0.006, zf], ink, 0.9);
}

const holders = (rng) => {
  const first = rng.pick(['basket', 'basket', 'crate']);
  const c = rng.pick(PLASTIC);
  return () => (rng.chance(0.7) ? first : rng.pick(['basket', 'jute', 'crate'])) === 'crate' ? { m: 'plastic', c: rng.chance(0.6) ? c : rng.pick(PLASTIC) } : first === 'crate' ? 'jute' : 'basket';
};

/** Stand of a greengrocer: two rows of baskets and crates on steps, leaning towards the street. */
export function market(pen, trade, x0, x1, y, z0, z1, rng, detail) {
  const w = x1 - x0;
  const n = Math.max(2, Math.round(w / 0.68));
  const pitch = w / n;
  const paint = rng.pick([['wood', WHITE], ['wood', 0xd9c9b0], ['fabric', 0x3f6f8f], ['fabric', 0x5f7f4f], ['wood_painted', 0x6f8f9f]]);
  pen.box(paint[0], x0, x1, y, y + 0.26, z0, z1, paint[1], F | T, 0.72);
  pen.box(paint[0], x0, x1, y + 0.26, y + 0.6, z0, z1 - 0.27, paint[1], F | T, 0.6);
  const holder = holders(rng);
  const kinds = assortment(trade, 2 * n, rng);
  for (let r = 1; r >= 0; r--) for (let i = 0; i < n; i++) {
    const [rv, ru] = [rng.range(0.185, 0.2), Math.min(0.35, pitch * rng.range(0.455, 0.485))];
    const s = place(x0 + pitch * (i + 0.5), y + 0.375 + r * 0.35, z1 - 0.2 - r * 0.13, 0.55);
    display(pen, s, kinds[r * n + i], holder(), ru, rv, rng, detail, (i === 0 ? L : 0) | (i === n - 1 ? R : 0));
    if (detail === 0 && rng.chance(0.45)) slip(pen, s.x + rng.range(-0.3, 0.3) * ru, s.y + 0.13 + rng.range(0, 0.04), s.z + 0.02, rng);
  }
  if (detail > 0) return;
  // One or two that have rolled down.
  const loose = kinds.find((k) => k.form === 'round');
  if (loose) for (let i = 0; i < 2; i++) single(pen, place(x0 + pitch * rng.int(1, n - 1) + rng.range(-0.04, 0.04), y + 0.26, z1 - 0.045), 0, 0, 0.016, loose, rng);
}

/** Fruit on the counter of a juice stall, at height y between x0 and x1. */
export function fruitBar(pen, x0, x1, y, z, rng, detail) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.76));
  const pitch = (x1 - x0) / n;
  const kinds = assortment('fruit', n, rng);
  for (let i = 0; i < n; i++) display(pen, place(x0 + pitch * (i + 0.5), y + 0.045, z, 0.25), kinds[i], 'plate', Math.min(0.28, pitch * 0.45), 0.17, rng, detail);
}

/** Large baskets on the platform in front of the shop, inside the box of the prop. */
export function outside(pen, trade, { x0, x1, z0, z1, y, h }, rng, detail) {
  const w = x1 - x0;
  const d = z1 - z0;
  const n = Math.max(1, Math.round(w / 0.62));
  const kinds = assortment(trade, n, rng);
  const holder = holders(rng);
  pen.box('wood', x0 + 0.02, x1 - 0.02, y, y + 0.15, z0 + 0.02, z1 - 0.04, WHITE, F | L | R | T, 0.8);
  for (let i = 0; i < n; i++) {
    const s = place(x0 + (w * (i + 0.5)) / n, y + 0.15 + (d / 2) * 0.34, (z0 + z1) / 2, 0.35);
    display(pen, s, kinds[i], holder(), Math.min(0.3, (w / n) * 0.48), d * 0.49, rng, detail);
    if (detail === 0 && rng.chance(0.5)) slip(pen, s.x + rng.range(-0.08, 0.08), Math.min(s.y + 0.14, y + h - 0.09), s.z + 0.03, rng);
  }
}

/** What is in an open sack or an upright crate: one of the kinds, or a grain with nothing but a colour and a size. */
export function filled(pen, s, foot, k, rng, detail) {
  const [ru, rv] = [Math.max(...foot.map((p) => p[0])), Math.max(...foot.map((p) => p[1]))];
  if (k.form) FORMS[k.form](pen, s, { foot, ru, rv, base: 0 }, k, rng, detail);
  else heap(pen, s, { foot, base: 0 }, 0.07, k.size, 0, k.c, rng, 1);
}

// --- sweets ----------------------------------------------------------------------------------------------------------

/** Block of sweets cut into pieces of `size`: top and front, with the joints of wall tiles made small. `turn`: of the cuts. */
function slab(pen, s, u0, u1, v0, v1, n0, n1, turn, size, c) {
  const [cu, cv] = [Math.cos(turn), Math.sin(turn)];
  const [ku, kv] = [TILE[0] / size, TILE[1] / size];
  quad(pen, 'tile_wall', s, [[u0, v0, n1], [u1, v0, n1], [u1, v1, n1], [u0, v1, n1]], [0, 0, 1], ([u, v]) => [(u * cu - v * cv) * ku, (u * cv + v * cu) * kv], c, 1, 1);
  quad(pen, 'tile_wall', s, [[u0, v0, n0], [u1, v0, n0], [u1, v0, n1], [u0, v0, n1]], [0, -1, 0], ([u, , n]) => [u * ku * (cu + cv) * 0.8, (n - n0) * (TILE[1] / (n1 - n0))], c, 0.7, 0.92);
}

/** Four corners with a texture of any size on them; light `lo` along the first edge, `hi` along the other one. */
function quad(pen, m, s, p, normal, uv, c, lo, hi) {
  const l = pen.layer(m);
  l.room(4, 6);
  const k = l.v;
  p.forEach((q, i) => put(pen, l, s, ...q, ...normal, ...uv(q), c, i < 2 ? lo : hi));
  pen.triangle(l, k, k + 1, k + 2);
  pen.triangle(l, k, k + 2, k + 3);
}

/** Sweets by their shape: cut from a sheet, rolled to balls, pressed flat, or long. */
const SWEETS = [
  { cut: true, tones: [0xfaf5e6, 0xe9cda0, 0xf2b560, 0x9c6c46] },
  { cut: true, tones: [0xfaf5e6, 0xe9cda0, 0xc6d096, 0xf2b560, 0xf3e3b0, 0x9c6c46] },
  { tones: [0xf0a236, 0x8a4a26, 0xfbf7ec, 0xedc552], size: [0.042, 0.042], high: 0.62 },
  { cut: true, tones: [0xf6efdc, 0xf0cf6a, 0xe8a9a0, 0xb8622a] },
  { tones: [0xe6c48c, 0xd9a65c, 0xf6e9c8], size: [0.05, 0.05], high: 0.3 },
  { tones: [0xe2963a, 0xf6ead0, 0xd98a2b], size: [0.03, 0.075], high: 0.42 },
];

/** Tray of sweets that leans a little towards the customer. */
export function sweetTray(pen, x0, x1, y, z0, z1, h, ao, rng, detail) {
  const [ru, rv] = [(x1 - x0) / 2, (z1 - z0) / 2];
  const s = place((x0 + x1) / 2, y + rv * 0.24 + 0.012, (z0 + z1) / 2, 0.24, ao);
  const k = rng.pick(SWEETS);
  const c = shade(rng.pick(k.tones), rng.range(0.94, 1.04));
  flat(pen, 'metal_bare', s, [[-ru, -rv - 0.004, -0.012], [ru, -rv - 0.004, -0.012], [ru, -rv - 0.004, 0.016], [-ru, -rv - 0.004, 0.016]], WHITE, 0.95);
  const [a, b] = [ru * 0.95, rv * 0.94];
  if (k.cut) {
    const thick = Math.min(0.045, h * 0.2);
    const [turn, size] = [rng.pick([0, 0.785, 0.785]), rng.range(0.036, 0.05)];
    slab(pen, s, -a, a, -b, b, 0, thick, turn, size, c);
    if (detail < 2) slab(pen, s, -a * rng.range(0.7, 1), a * rng.range(0.1, 0.9), -b * rng.range(0.3, 0.7), b, thick, thick * 2, turn, size, shade(c, 0.97));
    return;
  }
  const high = Math.min(h * 0.6, b * k.high);
  heap(pen, s, { foot: square(a, b), base: 0 }, high, k.size, 1.57, c, rng, 1);
  if (detail === 0 && k.size[0] === k.size[1]) ball(pen, s, rng.range(-0.3, 0.3) * a, rng.range(-0.3, 0.1) * b, high * 0.75 + k.size[0] * 0.2, k.size[0] * 0.5, mix(c, WHITE, 0.15), c, { sides: 6 });
}

/** Finger-long bar lying on a place in the direction q: its top and the two sides that look towards the customer. */
function bar(pen, s, u, v, n, q, long, wide, high, c) {
  const [cq, sq] = [Math.cos(q), Math.sin(q)];
  const p = (a, b, up) => [u + cq * a * long - sq * b * wide, v + sq * a * long + cq * b * wide, n + up * high];
  const e = q < 0 ? 0.5 : -0.5;
  flat(pen, 'plastic', s, [p(-0.5, -0.5, 1), p(0.5, -0.5, 1), p(0.5, 0.5, 1), p(-0.5, 0.5, 1)], c);
  flat(pen, 'plastic', s, [p(-0.5, -0.5, 0), p(0.5, -0.5, 0), p(0.5, -0.5, 1), p(-0.5, -0.5, 1)], shade(c, 0.8), 0.8);
  flat(pen, 'plastic', s, [p(e, -e, 0), p(e, e, 0), p(e, e, 1), p(e, -e, 1)], shade(c, 0.68), 0.8);
}

/** Pile of khaja, bars of golden pastry as long as a finger: layers with the joints of narrow boards, some loose ones on top. */
export function khajaPile(pen, x0, x1, y, z0, z1, h, sides, rng, detail) {
  const s = place((x0 + x1) / 2, y, (z0 + z1) / 2);
  const c = shade(0xd49c58, rng.range(0.92, 1.05));
  const n = detail === 0 ? 5 : 3;
  const up = h / n;
  let [ru, rv, mid] = [(x1 - x0) / 2, (z1 - z0) / 2, 0];
  for (let i = 0; i < n; i++) {
    // Ends and long sides in turns, ends on top; one board of the texture is one bar.
    const k = 0.15 / ((n - i) % 2 ? 0.047 : 0.1);
    const tone = shade(c, rng.range(0.88, 1.04));
    const [a, b, v, lo, hi] = [mid - ru, mid + ru, -rv, i * up, (i + 1) * up];
    quad(pen, 'wood_painted', s, [[a, v, hi], [b, v, hi], [b, rv, hi], [a, rv, hi]], [0, 0, 1], (q) => [q[0] * k, q[1] * k], tone, 1, 0.9);
    quad(pen, 'wood_painted', s, [[a, v, lo], [b, v, lo], [b, v, hi], [a, v, hi]], [0, -1, 0], (q) => [q[0] * k, q[2] * k + i * 0.7], shade(tone, 0.92), 0.5, 0.95);
    if (sides & R) quad(pen, 'wood_painted', s, [[b, v, lo], [b, rv, lo], [b, rv, hi], [b, v, hi]], [1, 0, 0], (q) => [q[1] * k, q[2] * k], shade(tone, 0.9), 0.5, 0.95);
    if (sides & L) quad(pen, 'wood_painted', s, [[a, rv, lo], [a, v, lo], [a, v, hi], [a, rv, hi]], [-1, 0, 0], (q) => [q[1] * k, q[2] * k], shade(tone, 0.9), 0.5, 0.95);
    [ru, rv, mid] = [ru * rng.range(0.82, 0.93), rv * rng.range(0.84, 0.94), mid + rng.range(-0.02, 0.02)];
  }
  if (detail > 0) return;
  for (let i = 0; i < 4; i++) bar(pen, s, mid + (i - 1.5) * ru * 0.42, rng.range(-0.5, 0.4) * rv, h, rng.range(-1, 1), 0.1, 0.047, 0.032, shade(c, rng.range(0.84, 1.04)));
}

/** Wide pan of balls in syrup. */
export function syrupPan(pen, x, y, z, r, rng, detail) {
  const sides = detail === 0 ? 9 : 6;
  pen.round('metal_bare', x, z, [r * 0.8, y, r, y + 0.1], sides, WHITE, 0.92, { aoLow: 0.6 });
  heap(pen, place(x, y + 0.085, z), { foot: oval(r * 0.98, r * 0.98, sides), base: 0 }, 0.02, [0.05, 0.05], 0, rng.pick([0xfbf6e8, 0xfbf6e8, 0xa85c30]), rng, 1);
}

/** Beam scales on a string: two pans, the empty one a little higher. */
export function scales(pen, x, top, y, z, rng) {
  const [tip, r, half] = [rng.range(-0.02, 0.02), 0.115, 0.19];
  const cord = 0x4a3f34;
  pen.wire([x, y, z, x, top, z], 0.004, cord, 0.9);
  pen.rod('metal_bare', x - half, y - tip, z, x + half, y + tip, z, 0.009, 3, WHITE, 0.9);
  pen.face('metal_bare', [x - 0.012, y, z + 0.01, x + 0.012, y, z + 0.01, x, y + 0.1, z + 0.01], WHITE, 0.95);
  for (const side of [-1, 1]) {
    const px = x + side * half;
    const [from, at0] = [y + side * tip, y + side * tip - 0.34];
    pen.round('metal_bare', px, z, [r * 0.4, at0 - 0.03, r, at0, 0, at0 - 0.012], 8, WHITE, 0.95);
    for (const a of [0.4, 2.7, 4.71]) pen.wire([px + Math.cos(a) * r, at0, z + Math.sin(a) * r, px, from, z], 0.003, cord, 0.9);
  }
}
