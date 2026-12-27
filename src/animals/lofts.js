// Pieces of an animal that are lofted by themselves, because they are thin, hard or of another material: ears, eyes, horns,
// cloven hooves, tail, and what is painted onto the hide: nostrils, the line of the mouth.

import { clamp, lerp, openCurve, vadd, vcross, vdot, vmad, vnorm, vscale } from '../people/mathx.js';

/** @typedef {import('../people/skinned_mesh.js').SkinnedMeshBuilder} Builder */

/** From p along a direction to where the surface of a form is; p itself when there is none within `reach`. */
export function onto(form, p, direction, reach = 0.1) {
  const d = vnorm(direction);
  let [lo, hi] = [-reach, reach];
  const at = (t) => form.distance(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
  if (at(lo) > 0 || at(hi) < 0) {
    lo = 0;
    if (at(lo) > 0) return p;
  }
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid) < 0) lo = mid;
    else hi = mid;
  }
  return vmad(p, d, lo);
}

/**
 * A leaf-shaped ear: the hairy outside and the bare inside, rolled into a tube at the root.
 * @param {Builder} mb
 * @param {object} o
 * @param {number[]} o.root      @param {number[]} o.along direction from root to tip
 * @param {number[]} o.open      where the opening faces
 * @param {number} o.length
 * @param {Array<[number, number]>} o.width half breadth by share of the length
 * @param {Array<[number, number]>} o.roll  half the angle by which it is rolled, radians, by share of the length
 * @param {number} o.droop       metres by which the tip hangs below the line
 * @param {[number, number, number]} o.outer material key, slot, brightness  @param {[string, number, number | number[]]} o.inner the same
 */
export function addEar(mb, { root, along, open, length, width, roll, droop, outer, inner, hold, tip = 1 }, lod) {
  const a = vnorm(along);
  const front = vnorm(vmad(open, a, -vdot(open, a)));
  const across = vcross(a, front);
  const rows = [[0, 0.1, 0.24, 0.42, 0.6, 0.78, 0.92, 1], [0, 0.3, 0.65, 1], [0.05, 0.5, 1], [0.05, 1]][lod];
  const columns = [6, 2, 1, 1][lod];
  const [half, curl] = [openCurve(width), openCurve(roll)];
  const point = (t, c, lift) => {
    const w = Math.max(half(t), 0.0012);
    const f = curl(t);
    const r = w / f;
    const base = vadd(vmad(root, a, t * length), [0, -droop * t * t, 0]);
    const e = c * f;
    return vmad(vmad(base, across, Math.sin(e) * (r - lift)), front, (1 - Math.cos(e)) * r + Math.cos(e) * lift);
  };
  const grid = (lift, [material, slot, shade], outside) => {
    const g = rows.map((t) => Array.from({ length: columns + 1 }, (_, k) => {
      const c = (k / columns) * 2 - 1;
      // The two sides meet at the edge.
      return point(t, c, lift * (1 - c ** 4) * (1 - t ** 6));
    }));
    mb.grid(g, { material, slot, weights: hold, shade: typeof shade === 'function' ? (i, k) => shade(rows[i], (k / columns) * 2 - 1) : shade, ao: lift > 0 ? (i) => lerp(0.55, 1, Math.min(1, rows[i] * 2.5)) : 0.95, outside, cavity: 0.4 });
  };
  grid(0, outer, () => vscale(front, -1));
  if (lod < 2) grid(lod ? 0.003 : 0.0035, inner, () => front);
  return tip;
}

/**
 * A horn along a curve, with rings near the root.
 * @param {number[][]} path points from root to tip @param {number} radius at the root
 */
export function addHorn(mb, { path, radius, material, slot, hold, rings = 3 }, lod) {
  const count = [9, 4, 1, 1][lod];
  const columns = [8, 5, 3, 3][lod];
  if (lod === 3) return;
  const curve = [0, 1, 2].map((d) => openCurve(path.map((p, i) => [i / (path.length - 1), p[d]])));
  const at = (t) => curve.map((c) => c(t));
  const grid = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const c = at(t);
    const along = vnorm([0, 1, 2].map((d) => curve[d](Math.min(1, t + 0.01)) - curve[d](Math.max(0, t - 0.01))));
    const x = vnorm(vcross(along, [0.2, 0.1, 1]));
    const y = vcross(along, x);
    const ripple = lod === 0 && t < 0.5 ? 1 + 0.055 * Math.cos(i * Math.PI) * (1 - t * 2) : 1;
    const r = radius * (1 - t ** 1.7 * 0.86) * ripple;
    grid.push(Array.from({ length: columns }, (_, k) => {
      const e = (2 * Math.PI * k) / columns;
      return i === count ? c : vmad(vmad(c, x, Math.cos(e) * r), y, Math.sin(e) * r);
    }));
  }
  mb.grid(grid, {
    material, slot, weights: hold, closed: true,
    shade: (i) => (lod === 0 && i % 2 === 0 && i < count / 2 ? 0.72 : 0.9) * lerp(1.12, 0.62, (i / count) ** 1.6), ao: (i) => (i === 0 ? 0.6 : 1), cavity: 0.5,
  });
}

/**
 * The two claws of a cloven hoof, pointing towards +z, in the frame of a foot that stands at x, z.
 * @param {{x: number, z: number, side: number, top: number, wide: number, long: number, hold: any, material: string, slot: number}} o
 *   top: height of the coronet; wide: half width of the whole foot; long: from heel to toe
 */
export function addHoof(mb, { x, z, top, wide, long, hold, material, slot, lean = 0.02 }, lod) {
  if (lod > 2) return;
  const claws = lod === 0 ? [1, -1] : [0];
  const columns = [9, 6, 3][lod];
  const rows = lod === 0 ? [[top * 1.06, 0.5, 0.42], [top * 0.86, 1.0, 0.77], [0.0015, 1.04, 1]] : [[top, 0.92, 0.72], [0.0015, 1.03, 1]];
  for (const c of claws) {
    const half = c ? wide * 0.485 : wide;
    const cx = x + c * wide * 0.52;
    const g = rows.map(([y, w, l]) => Array.from({ length: columns }, (_, k) => {
      const e = (2 * Math.PI * (k + 0.5)) / columns;
      // Round at the heel, pointed at the toe, flat towards the other claw; the wall slopes forwards.
      const [sx, sz] = [Math.sin(e), Math.cos(e)];
      const pointed = sz > 0 ? (1 - 0.42 * sz ** 1.5) : 1;
      const inner = c && sx * c < 0 ? 0.8 : 1;
      const heel = z - long * 0.4 + (top - y) * 0.1;
      const depth = long * l;
      return [cx + sx * half * w * pointed * inner - c * half * 0.1 * Math.max(0, sz), y, heel + (depth * (sz + 1)) / 2 + lean * (1 - y / top) * 0.4];
    }));
    mb.grid(g, { material, slot, weights: hold, closed: true, shade: (i, k) => (i === 0 ? 1.15 : lerp(1, 0.78, i / (rows.length - 1))) * (0.96 + 0.05 * Math.sin(k * 2.7)), ao: (i) => (c && i < rows.length ? 0.85 : 0.95), cavity: 0.5, outside: (p) => [p[0] - cx, 0, p[2] - z] });
    if (lod === 0) {
      const sole = g[g.length - 1];
      const mid = [0, 1, 2].map((d) => sole.reduce((s, p) => s + p[d], 0) / columns);
      mb.grid([sole, sole.map(() => [mid[0], 0.004, mid[2]])], { material, slot, weights: hold, closed: true, shade: 0.6, ao: 0.6, outside: () => [0, -1, 0] });
    }
  }
}

/**
 * An eye: lids like a rim of dark skin round a wet ball that is nearly all dark.
 * @param {object} o
 * @param {(a: number, r: number, lift: number) => number[]} o.at place on the head: angle round the eye (0 towards the nose), distance from its middle in
 *   metres on the skin, and height above it
 */
export function addEye(mb, { at, long, high, hold, skin, ball, iris, bulge, slant = 0 }, lod) {
  if (lod > 1) return;
  const columns = lod ? 6 : 12;
  /** Almond: `f` = 1 on the edge of the lids. */
  const almond = (k, f) => {
    const e = (2 * Math.PI * k) / columns;
    const [c, s] = [Math.cos(e), Math.sin(e)];
    const [px, py] = [c * long * f, s * high * f * (1 - 0.34 * c * c) * (s > 0 ? 1.1 : 0.88)];
    return [px * Math.cos(slant) - py * Math.sin(slant), px * Math.sin(slant) + py * Math.cos(slant)];
  };
  const ring = (f, lift) => Array.from({ length: columns }, (_, k) => {
    const [px, py] = almond(k, f);
    return at(px, py, typeof lift === 'function' ? lift(k) : lift);
  });
  const out = at(0, 0, 0.05).map((v, d) => v - at(0, 0, 0)[d]);
  const common = { weights: hold, closed: true, outside: () => out, cavity: 0 };
  if (lod) {
    mb.grid([ring(1.15, bulge * 0.35), ring(0, bulge * 1.3)], { ...common, material: ball[0], slot: ball[1], shade: [0.05, 0.036, 0.03], ao: 0.9 });
    return;
  }
  const upper = (k) => (k > 0 && k < columns / 2 ? 1 : 0);
  mb.grid([ring(1.5, -0.001), ring(1.2, (k) => (upper(k) ? 0.0042 : 0.0028)), ring(1.0, (k) => (upper(k) ? 0.005 : 0.0025))], {
    ...common, material: skin[0], slot: skin[1], shade: (i, k) => [skin[2], skin[2] * 0.8, skin[2] * 0.35][i] * (upper(k) ? 0.85 : 1), ao: (i) => [0.95, 0.9, 0.7][i],
  });
  const dome = (f) => bulge * Math.sqrt(Math.max(0, 1 - f * f * 0.9));
  mb.grid([ring(1.02, dome(1) + 0.0004), ring(0.62, dome(0.62)), ring(0.3, dome(0.3)), ring(0, dome(0))], {
    ...common, material: ball[0], slot: ball[1], shade: (i, k) => (i === 0 ? [0.05, 0.04, 0.036] : i === 1 ? iris.map((v) => v * (upper(k) ? 0.55 : 1)) : [0.012, 0.011, 0.012]), ao: 0.92,
  });
  // The sky in the wet eye.
  const g = [[-0.02, 0.3], [0.2, 0.36], [0.24, 0.62], [0.0, 0.58]].map(([px, py]) => at(px * long, py * high, dome(0.5) + 0.0007));
  mb.grid([[g[0], g[1]], [g[3], g[2]]], { ...common, closed: false, material: ball[0], slot: ball[1], shade: [0.6, 0.64, 0.7], ao: 1 });
}

/**
 * The tail, with a tuft of long hair.
 * @param {number[][]} path @param {Array<[number, number, number]>} sizes [share of the length, half width, half depth]
 * @param {number} tuft share of the length at which the tuft begins
 */
export function addTail(mb, { path, sizes, hold, tuft, hair, brush }, lod) {
  const columns = [7, 4, 3, 2][lod];
  const count = [15, 7, 3, 2][lod];
  const curve = [0, 1, 2].map((d) => openCurve(path.map((p, i) => [i / (path.length - 1), p[d]])));
  const [wide, deep] = [openCurve(sizes.map(([t, w]) => [t, w])), openCurve(sizes.map(([t, , d]) => [t, d]))];
  const ringAt = (t, wild) => {
    const c = curve.map((f) => f(t));
    const along = vnorm(curve.map((f) => f(Math.min(1, t + 0.02)) - f(Math.max(0, t - 0.02))));
    const x = vnorm(vmad([1, 0, 0], along, -along[0]));
    const y = vcross(along, x);
    return Array.from({ length: columns }, (_, k) => {
      const e = (2 * Math.PI * k) / columns;
      const loose = wild ? 1 + 0.16 * Math.sin(k * 2.4 + t * 9) : 1;
      return vadd(vmad(vmad(c, x, Math.cos(e) * wide(t) * loose), y, Math.sin(e) * deep(t) * loose), [0, wild ? 0.02 * Math.sin(k * 3.7) * clamp((t - tuft) * 2, 0, 1) : 0, 0]);
    });
  };
  const times = Array.from({ length: count + 1 }, (_, i) => i / count);
  const split = Math.max(1, Math.round(tuft * count));
  times[split] = tuft;
  for (let i = split + 1; i < count; i++) times[i] = lerp(tuft, 1, (i - split) / (count - split));
  const closed = columns > 2;
  const paint = (from, to, wild, [material, slot, shade]) => {
    if (to <= from) return;
    const at = times.slice(from, to + 1);
    mb.grid(at.map((t) => ringAt(t, wild && t > tuft)), { material, slot, weights: (i) => hold(at[i]), closed, shade: (i, k) => shade(at[i], k), ao: (i) => (at[i] < 0.12 ? 0.7 : 0.9), cavity: 0.4 });
  };
  paint(0, split, false, hair);
  paint(split, count, true, brush);
}

/** A thin dark line or patch that lies on the hide. */
export function addStain(mb, rows, { material, slot, shade, hold, outside }) {
  mb.grid(rows, { material, slot, weights: hold, shade, ao: 0.8, outside, cavity: 0 });
}
