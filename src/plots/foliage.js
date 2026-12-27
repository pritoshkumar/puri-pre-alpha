// Twigs, crowns and stems: the parts of which all plants of this folder are made.
//
// Leaves are cards with an endless twig on them, see recipes_nature.js: the twig runs along +v at a fixed u. The middle strip
// of a twig is solid, so single leaves modelled as geometry stay within it. Cards face away from the middle of the crown and
// carry normals that point outwards, so that sun and shade follow the shape of the crown and not every single leaf.

import { matched } from './far.js';

/** Where the twigs lie on the textures: u of the twig, how far leaves reach to its sides, width of the solid strip; metres. */
export const TWIGS = Object.freeze({
  broad: Object.freeze({ material: 'leaf', u: 0, half: 0.5, solid: 0.02 }),
  fine: Object.freeze({ material: 'leaf', u: 1, half: 0.48, solid: 0.01 }),
  palm: Object.freeze({ material: 'frond', u: 0, half: 0.66, solid: 0.013 }),
  needles: Object.freeze({ material: 'frond', u: 1, half: 0.33, solid: 0.008 }),
});

export const GOLDEN = 2.399963;

/**
 * How much of the light of the sky reaches a leaf that would get the share `open` of it if leaves were boards. They let light through and
 * throw it to each other, so that even deep inside a crown it is not dark.
 */
export const airy = (open) => 0.5 + 0.5 * Math.min(1, open);
const TAU = Math.PI * 2;

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A colour made lighter or darker, and warmer (towards yellow) by some per cent. */
export function shade(color, light, warm = 0) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (c(((color >> 16) & 255) * light * (1 + warm)) << 16) | (c(((color >> 8) & 255) * light) << 8) | c((color & 255) * light * (1 - warm));
}

/**
 * A twig with its leaves: a strip along `points`, folded at the twig.
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb
 * @param {typeof TWIGS.broad} twig
 * @param {Array<[number, number, number]>} points from its foot to its tip
 * @param {number[]} widths metres to either side at every point; 0 only at the ends
 * @param {[number, number, number]} side direction across; the front looks along (direction x side)
 * @param {{color?: number, ao?: number, fold?: number, out?: [number, number, number], bend?: number, size?: number, v?: number}} o
 *   fold: how far the edges hang below the twig per metre of width, against the front; out, bend: direction to which the normals
 *   are turned, and how much; size: leaves are this many times as large as on the texture; v: place on the endless twig
 */
export function spray(mb, twig, points, widths, side, { color = 0xffffff, ao = 1, fold = 0.25, out = null, bend = 0.6, size = 1, v = 0 } = {}) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const n = points.length;
  let along = v;
  const row = [];
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const dir = unit(add(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)], -1));
    const front = unit(cross(dir, side));
    if (i > 0) along += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1], p[2] - points[i - 1][2]) / size;
    const w = widths[i];
    const first = positions.length / 3;
    row.push([first, w > 0]);
    for (const k of w > 0 ? [-1, 0, 1] : [0]) {
      const q = add(add(p, side, k * w), front, -Math.abs(k) * w * fold);
      positions.push(q[0], q[1], q[2]);
      // Each half of the fold looks a little to its own side.
      let m = unit(add(front, side, k * fold));
      if (out) {
        const t = add(m, out, bend / (1 - Math.min(0.95, bend)));
        // Never past the plane of the card: the front would be lit from behind.
        const s = t[0] * m[0] + t[1] * m[1] + t[2] * m[2];
        if (s > 0.15 * Math.hypot(t[0], t[1], t[2])) m = unit(t);
        else m = unit(add(m, unit(t), 0.6));
      }
      normals.push(m[0], m[1], m[2]);
      uvs.push(twig.u + (k * w) / size, along);
    }
    if (i === 0) continue;
    const [a, wide] = row[i - 1];
    const [b, broad] = row[i];
    if (wide && broad) indices.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    else if (wide) indices.push(a, a + 1, b, a + 1, a + 2, b);
    else if (broad) indices.push(a, b + 1, b, a, b + 2, b + 1);
  }
  // (direction x side) is the front: turn the triangles that way.
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  mb.emit(twig.material, { positions, normals, uvs, indices }, { color, ao });
}

/**
 * @typedef {object} Lobe part of a crown: an ellipsoid whose shell is covered with leaves
 * @property {[number, number, number]} c @property {[number, number, number]} r
 */

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const direction = (rng) => {
  const y = rng.range(-1, 1);
  const a = rng.range(0, TAU);
  const s = Math.sqrt(1 - y * y);
  return [Math.cos(a) * s, y, Math.sin(a) * s];
};

/** A lobe is no egg: it bulges in some directions and is hollow in others, widely and in small. @returns {(d: number[]) => number} factor on its radius */
function uneven(rng, much) {
  const bumps = Array.from({ length: 7 }, () => ({ d: direction(rng), a: rng.range(-0.75, 1) * much, k: 3 }));
  for (let i = 0; i < 9; i++) bumps.push({ d: direction(rng), a: rng.range(-0.9, 1) * much, k: 14 });
  return (d) => bumps.reduce((s, b) => s + b.a * Math.max(0, dot(d, b.d)) ** b.k, 1);
}

/**
 * A crown has no smooth shell: its leaves sit in clumps at the ends of the branches, light above and dark below, with gaps between
 * them. Clumps lie on the shells of the lobes, none inside another lobe.
 * @param {{size: [number, number], apart: number, missing: number, floor: number}} o radii in metres; how far apart, as a share
 *   of the sum of two radii; share of the places where a branch has gone
 * @returns {Array<Lobe & {out: number[], lit: number[]}>} `out`: away from the middle of the crown; `lit`: more upwards, where light comes from
 */
export function clumps(rng, lobes, { size, apart, missing, floor }) {
  const found = [];
  const middle = lobes.reduce((s, l) => add(s, l.c, 1 / lobes.length), [0, 0, 0]);
  const tries = 90;
  lobes.forEach((lobe, m) => {
    const { c, r } = lobe;
    const turn = rng.range(0, TAU);
    for (let i = 0; i < tries; i++) {
      // Every seventh place in turn, so that large and small ones mix.
      const y = 1 - (2 * (((i * 37) % tries) + 0.5)) / tries;
      const a = turn + ((i * 37) % tries) * GOLDEN;
      const s = Math.sqrt(1 - y * y);
      const k = rng.range(0.78, 1);
      const p = [c[0] + Math.cos(a) * s * r[0] * k, c[1] + y * r[1] * k, c[2] + Math.sin(a) * s * r[2] * k];
      const q = size[0] + (size[1] - size[0]) * rng.float() ** 1.4;
      const gone = rng.chance(missing);
      if (lobes.some((o, n) => n !== m && ((p[0] - o.c[0]) / o.r[0]) ** 2 + ((p[1] - o.c[1]) / o.r[1]) ** 2 + ((p[2] - o.c[2]) / o.r[2]) ** 2 < 0.8)) continue;
      if (found.some((o) => Math.hypot(o.c[0] - p[0], (o.c[1] - p[1]) * 1.25, o.c[2] - p[2]) < apart * (o.r[0] + q))) continue;
      const flat = rng.range(0.62, 0.85);
      // Branches do not all hang equally low.
      p[1] = Math.max(p[1], floor + q * flat * rng.range(0.5, 1.6));
      const out = unit(add(p, middle, -1));
      found.push({ c: p, r: [q, q * flat, q * rng.range(0.85, 1.15)], gone, out, lit: unit(add(out, [0, 1, 0], 0.7)) });
    }
  });
  return found.filter((o) => !o.gone);
}

/** Closed lumps in the shade behind the leaves, so that one does not look through a crown everywhere. 20 triangles each. */
export function core(mb, { c, r }, form, k, color, ao) {
  const sides = 5;
  const points = LUMP(sides).map(([x, y, z]) => {
    const f = k * form(unit([x, y, z]));
    return [c[0] + x * r[0] * f, c[1] + y * r[1] * f, c[2] + z * r[2] * f];
  });
  mb.emit(FAR_LEAVES.material, { positions: points.flat(), normals: points.flatMap((p) => unit(add(p, c, -1))), uvs: points.flatMap(planar), indices: lumpFaces(sides) }, { color: solidly(color), ao });
}

/** The tint of the opaque material that looks like leaves of `color`, and where a point lies on it. */
export const solidly = (color) => matched(color, FAR_LEAVES.leaf, FAR_LEAVES.color);
export const planar = (p) => [p[0] + p[2] * 0.7, p[1] + p[2] * 0.4];

/** Leaves in the shade inside a shrub: whole twigs upright through its middle. Nobody looks through it, and nobody sees a lump. */
export function inside(mb, twig, c, r, color) {
  const planes = 3;
  const rows = [[-1, 0.2], [-0.1, 1], [1, 0.4]]; // narrow at the foot and at the top, so that no straight edge shows
  let turn = 0;
  for (let i = 0; i < planes; i++) {
    const a = ((i + 0.2) / planes) * Math.PI;
    const [w, h] = [Math.hypot(Math.cos(a) * r[0], Math.sin(a) * r[2]), r[1]];
    const twigs = Math.max(1, Math.round((2 * w) / 0.55));
    const size = w / twigs / (0.84 * twig.half);
    const at = (x, y) => [c[0] + Math.cos(a) * w * x, c[1] + h * y, c[2] + Math.sin(a) * w * x];
    for (let n = 0; n < twigs; n++) {
      const x = (e) => ((n + e) / twigs) * 2 - 1;
      const uv = (e, y) => [twig.u + (e - 0.5) * 1.68 * twig.half, i * 0.37 + n * 0.71 + (y * h) / size];
      for (let j = 1; j < rows.length; j++) {
        const [[y0, k0], [y1, k1]] = [rows[j - 1], rows[j]];
        // Each strip looks a little to another side: they never shine all at once.
        const lean = [0.9 * Math.sin((turn += GOLDEN)), 0.5 * Math.sin(turn * 1.7), 0.9 * Math.cos(turn)];
        const normal = unit([-Math.sin(a) + lean[0], lean[1], Math.cos(a) + lean[2]]);
        const front = -Math.sin(a) * normal[0] + Math.cos(a) * normal[2] > 0.3 ? normal : [-Math.sin(a), 0, Math.cos(a)];
        const corners = [at(x(0) * k0, y0), at(x(1) * k0, y0), at(x(1) * k1, y1), at(x(0) * k1, y1)];
        const seen = unit(cross(add(corners[1], corners[0], -1), add(corners[3], corners[0], -1)));
        const s = dot(seen, front) < 0 ? -1 : 1;
        mb.emit(twig.material, { positions: corners.flat(), normals: corners.flatMap(() => front.map((q) => q * s)), uvs: [uv(0, y0), uv(1, y0), uv(1, y1), uv(0, y1)].flat(), indices: [0, 1, 2, 0, 2, 3] }, { color, aos: [y0, y0, y1, y1].map((y) => airy(0.42 + 0.14 * y)) });
      }
    }
  }
}

/** On the textures side twigs leave the endless twig in this direction: across it, along it. */
const GROWTH = Object.freeze([0.79, 0.61]);
/** From the twig to where no leaf reaches any more, on the texture. */
const RIM = 0.6;

/**
 * A spray of leaves true to scale: one triangle that begins as a point on the twig and opens along the side twigs until beyond the
 * tips of the last leaves. So it ends in single leaves and not in a cut. `run`: direction in which it grows, `side`: square to it.
 * @param {number} size of the leaves, times those on the texture @param {number} spread half its width at the rim, for size 1
 * @returns {{corners: number[][], uvs: number[]}}
 */
export function fan(twig, foot, run, side, { size, spread, v, lean = 1, half = 1 }) {
  const [a, b] = GROWTH;
  const across = add([run[0] * a, run[1] * a, run[2] * a], side, -b * lean);
  const along = add([run[0] * b, run[1] * b, run[2] * b], side, a * lean);
  const [reach, lead] = [RIM * a, RIM * b];
  const at = (k) => add(add(foot, across, reach * size), along, k * size);
  const u = twig.u + half * (0.02 + reach);
  return { corners: [foot, at(lead - spread), at(lead + spread)], uvs: [twig.u + half * 0.02, v, u, v + lead - spread, u, v + lead + spread] };
}

/**
 * Leaves on the shells of some lobes, or on the lit sides of the `clumps` that sit on them. From farther away every tuft is one
 * triangle that stands on the twig and ends in the rim of the texture, which closes a crown with few of them. Close to the eye
 * tufts are fans: `spread` instead of `length` and `width`. What would lie inside another lobe is left out.
 * @param {object} o
 * @param {import('../shared/rng.js').Rng} o.rng
 * @param {Lobe[]} o.lobes @param {number} o.count of tufts on all of them, one triangle each
 * @param {Array<Lobe & {out: number[], lit: number[]}> | null} [o.clumps] see clumps()
 * @param {typeof TWIGS.broad} o.twig @param {number} [o.length] @param {number} [o.width] to either side, at the foot
 * @param {number} [o.spread] see fan()
 * @param {number[]} o.colors @param {number} o.floor lowest height of any leaf
 * @param {number} [o.size] of the leaves, times those on the texture
 * @param {number} [o.hang] 0: tufts stand out from the crown, 1: they hang down
 * @param {number} [o.stand] 0: tufts lie on the shell, 1: they stand out from it
 * @param {number} [o.loose] how uneven the shells are, and how far single tufts reach beyond them
 * @param {number} [o.core] size of the dark lump in every lobe, 0: none
 * @param {number} [o.within] number of dark twigs inside the lobes: what one sees between the clumps, close to the eye
 */
export function foliage(mb, { rng, lobes, clumps: seats = null, count, twig, length = 0, width = 0, spread = 0, colors, floor, size = 1, hang = 0.4, stand = 0.6, loose = 0.2, core: inner = 0.76, within = 0 }) {
  const shells = seats ?? lobes;
  const area = shells.map(({ r }) => ((r[0] * r[1]) ** 1.6 + (r[0] * r[2]) ** 1.6 + (r[1] * r[2]) ** 1.6) ** (1 / 1.6));
  const total = area.reduce((s, a) => s + a, 0);
  const middle = shells.reduce((s, l, i) => add(s, l.c, area[i] / total), [0, 0, 0]);
  const top = Math.max(...shells.map((l) => l.c[1] + l.r[1]));
  const bottom = Math.min(...shells.map((l) => l.c[1] - l.r[1]));
  const inside = (p, { c, r }) => ((p[0] - c[0]) / r[0]) ** 2 + ((p[1] - c[1]) / r[1]) ** 2 + ((p[2] - c[2]) / r[2]) ** 2;
  // Close to the eye they are the dark between the leaves, from farther away leaves in the shade.
  if (inner > 0) for (const lobe of lobes) core(mb, lobe, uneven(rng, loose), inner, ...(spread > 0 ? [shade(colors[0], 0.7), airy(0.34)] : [shade(colors[0], 0.8), airy(0.42)]));
  if (within > 0) {
    const sizes = lobes.map(({ r }) => (r[0] * r[1] + r[0] * r[2] + r[1] * r[2]) ** 0.9);
    const all = sizes.reduce((a, b) => a + b, 0);
    lobes.forEach((lobe, m) => {
      const { c, r } = lobe;
      const n = Math.round((1.35 * within * sizes[m]) / all);
      const turn = rng.range(0, TAU);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n;
        const s = Math.sqrt(1 - y * y);
        const d = [Math.cos(turn + i * GOLDEN) * s, y, Math.sin(turn + i * GOLDEN) * s];
        const k = rng.range(0.6, 0.82);
        const p = [c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k, c[2] + d[2] * r[2] * k];
        if (lobes.some((o, q) => q !== m && inside(p, o) < 0.4)) continue;
        const e = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
        const g = cross(d, e);
        const b = rng.range(0, TAU);
        const run = unit([0, 1, 2].map((j) => e[j] * Math.cos(b) + g[j] * Math.sin(b) + d[j] * rng.range(-0.3, 0.3)));
        const side = unit(cross(run, d));
        const l = rng.range(0.8, 1.15);
        const w = rng.range(0.42, 0.6);
        const half = rng.chance(0.5) ? 1 : -1;
        const v = rng.range(0, 2);
        const corners = [add(add(p, run, -l * 0.5), side, w), add(p, run, l * 0.5), add(add(p, run, -l * 0.5), side, -w)];
        for (const q of corners) q[1] = Math.max(q[1], floor);
        const uvs = [twig.u + half * 0.05, v - w, twig.u + half * twig.half * 1.1, v, twig.u + half * 0.05, v + w];
        const dark = airy(0.22 + 0.22 * Math.max(0, (p[1] - bottom) / (top - bottom)));
        mb.emit(twig.material, { positions: corners.flat(), normals: corners.flatMap(() => d), uvs, indices: [0, 1, 2] }, { color: shade(colors[i % colors.length], 0.82), ao: dark });
      }
    });
  }
  const spots = [];
  shells.forEach((shell, m) => {
    const { c, r, out: away = null, lit = null } = shell;
    const form = uneven(rng, loose);
    // Many of them would lie inside others, and close to the eye many on the upper side are left out.
    const n = Math.max(3, Math.round(((spread > 0 ? 2.5 : lit ? 2.4 : 1.6) * count * area[m]) / total));
    const turn = rng.range(0, TAU);
    // Light follows the crown as a whole more than the lobe, or one sees balls.
    const centre = mix(c, middle, lit ? 0.4 : 0.6);
    const tone = lit ? rng.range(0.88, 1.08) : rng.range(0.95, 1.05);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const a = turn + i * GOLDEN;
      const s = Math.sqrt(1 - y * y);
      const d = [Math.cos(a) * s, y, Math.sin(a) * s];
      // Most tufts lie in the shell, some reach out of it and break the outline.
      const wild = rng.float() < 0.24;
      const k = wild ? 1 + loose * rng.range(0.2, spread > 0 ? 0.65 : 1.1) : 1 - 0.2 * rng.float();
      // The side towards the middle of the crown is not seen. Whoever walks below sees the lower sides.
      if (away && dot(d, away) < -0.25) continue;
      const f = k * form(d);
      const p = [c[0] + d[0] * r[0] * f, c[1] + d[1] * r[1] * f, c[2] + d[2] * r[2] * f];
      if (shells.some((o, q) => q !== m && inside(p, o) < 0.72) || (lit && lobes.some((o) => inside(p, o) < 0.42))) continue;
      // Nobody comes close to the upper side of a crown: fewer and larger tufts there, for more of them where one looks.
      const above = spread > 0 && y > 0.45 && p[1] > 3.2 && p[1] > bottom + 0.55 * (top - bottom);
      if (above && i % 2) continue;
      // The lower side of a clump lies in its own shade.
      const shaded = lit ? 0.5 + 0.5 * Math.min(1, Math.max(0, (dot(d, lit) + 0.25) / 0.95)) : 1;
      spots.push({ p, d, r, k, wild, centre, tone, shaded, much: above ? 1.35 : wild ? 0.8 : 1 });
    }
  });
  const every = Math.max(1, spots.length / count);
  for (let i = 0; i < Math.min(count, spots.length); i++) {
    const { p, d, r, k, wild, centre, tone, shaded, much } = spots[Math.floor(i * every)];
    const out = unit([d[0] / r[0], d[1] / r[1], d[2] / r[2]]);
    // Along the shell in some direction, lifted off it, and drawn down by its weight; the face looks outwards, more or less.
    const b = rng.range(0, TAU);
    const e = unit(cross(out, Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const g = cross(out, e);
    const lift = stand * rng.range(0.1, 1) + (wild ? 0.5 : 0);
    let run = [0, 1, 2].map((j) => e[j] * Math.cos(b) + g[j] * Math.sin(b) + out[j] * lift);
    run = unit([run[0], run[1] - hang * rng.range(0.6, 1.5), run[2]]);
    const uneasy = spread > 0 ? 0.36 : seats ? 0.28 : 0.5;
    const about = unit(out.map((v) => v + rng.range(-uneasy, uneasy)));
    let side = cross(run, about);
    if (Math.hypot(side[0], side[1], side[2]) < 0.2) continue;
    side = unit(side);
    // Show the front to the outside, or upwards where the tuft stands on edge.
    const front = cross(run, side);
    if (dot(front, out) + 0.3 * front[1] < 0) side = side.map((v) => -v);
    const height = (p[1] - bottom) / (top - bottom);
    const light = (0.56 + 0.4 * height) * (wild ? 1.04 : 0.62 + 0.38 * k) * shaded;
    const half = rng.chance(0.5) ? 1 : -1;
    const v = rng.range(0, 2);
    let [corners, uvs, aos] = [[], [], []];
    if (spread > 0) {
      const s = size * much * rng.range(0.85, 1.15);
      ({ corners, uvs } = fan(twig, add(p, run, -RIM * s * 0.6), run, side, { size: s, spread: spread * rng.range(0.8, 1.15), v, half, lean: rng.chance(0.5) ? 1 : -1 }));
      // The whole tuft is lifted, so that its leaves keep their shape.
      const low = Math.min(...corners.map((q) => q[1]));
      if (low < floor) corners = corners.map((q) => [q[0], q[1] + floor - low, q[2]]);
      aos = [airy(light * 0.62), airy(light * 1.02), airy(light * 1.02)];
    } else {
      const l = length * rng.range(0.75, 1.25);
      const w = width * rng.range(0.78, 1.2);
      const foot = add(p, run, -l * 0.45);
      const tip = add(p, run, l * 0.55);
      foot[1] = Math.max(foot[1], floor + Math.abs(side[1]) * w);
      tip[1] = Math.max(tip[1], floor);
      if (Math.hypot(tip[0] - foot[0], tip[1] - foot[1], tip[2] - foot[2]) < l * 0.35) continue;
      corners = [add(foot, side, -w), tip, add(foot, side, w)];
      uvs = [twig.u + half * 0.07, v - w / size, twig.u + half * Math.min(twig.half * 1.12, 0.07 + l / size), v, twig.u + half * 0.07, v + w / size];
      aos = [airy(light * 0.7), airy(light * 1.04), airy(light * 0.7)];
    }
    // Leaves that were bent up to the lowest height may have turned their back.
    let face = unit(cross(add(corners[1], corners[0], -1), add(corners[2], corners[0], -1)));
    const turned = dot(face, out) + 0.3 * face[1] < 0;
    if (turned) face = face.map((q) => -q);
    const normals = corners.map((q) => {
      const lit = unit(add(unit(add(q, centre, -1)), about, 0.5));
      const seen = dot(lit, face);
      return seen > 0.12 ? lit : unit(add(lit, face, 0.24 - seen));
    });
    mb.emit(twig.material, {
      positions: corners.flat(),
      normals: normals.flat(),
      uvs,
      indices: turned ? [0, 2, 1] : [0, 1, 2],
    }, { color: shade(rng.pick(colors), tone * (spread > 0 || seats ? rng.range(0.94, 1.07) : rng.range(0.9, 1.1)), rng.range(-0.02, 0.04)), aos });
  }
}

/**
 * Mean colours of the textures of leaves, and of the opaque material that stands for them far away. Copied from
 * src/materials/index.js, whose recipes nobody needs who only builds geometry; a test tells when they have drifted apart.
 */
export const FAR_LEAVES = Object.freeze({ material: 'grass', color: 0x838753, leaf: 0xc8ccbe, frond: 0xc9cebc });

/** Two rings of points, turned against each other, between a lowest and a highest one. */
const LUMP = (sides) => [[0, -0.92, 0, 0.5], ...Array.from({ length: sides }, (_, i) => {
  const a = (i / sides) * TAU;
  return [Math.cos(a) * 0.93, -0.4, Math.sin(a) * 0.93, 0.66];
}), ...Array.from({ length: sides }, (_, i) => {
  const a = ((i + 0.5) / sides) * TAU;
  return [Math.cos(a) * 0.86, 0.42, Math.sin(a) * 0.86, 0.94];
}), [0, 1, 0, 1]];

const lumpFaces = (sides) => {
  const indices = [];
  const top = 2 * sides + 1;
  for (let i = 0; i < sides; i++) {
    const [a, b] = [1 + i, 1 + ((i + 1) % sides)];
    const [p, q] = [a + sides, b + sides];
    indices.push(0, a, b, a, p, b, b, p, q, p, top, q);
  }
  return indices;
};

/** Crowns seen from far away: closed lumps of an opaque material, 4 * sides triangles each, no two outlines alike. */
export function lumps(mb, { rng, lobes, sides = 4, color, rough = 0.14 }) {
  const tint = solidly(color);
  const middle = lobes.reduce((s, l) => add(s, l.c, 1 / lobes.length), [0, 0, 0]);
  for (const { c, r } of lobes) {
    const turn = rng.range(0, TAU);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const centre = mix(c, middle, 0.3);
    const points = LUMP(sides).map(([x, y, z]) => {
      const k = 1 + rng.range(-rough, rough);
      return [c[0] + (x * cos - z * sin) * r[0] * k, c[1] + y * r[1] * k, c[2] + (x * sin + z * cos) * r[2] * k];
    });
    mb.emit(FAR_LEAVES.material, {
      positions: points.flat(), normals: points.flatMap((p) => unit(add(p, centre, -1))), uvs: points.flatMap(planar), indices: lumpFaces(sides),
    }, { color: tint, aos: LUMP(sides).map((p) => airy(p[3])) });
  }
}

/** An icosahedron whose faces are cut into four: 42 directions, 80 triangles. */
const BALL = (() => {
  const g = (1 + Math.sqrt(5)) / 2;
  const points = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const between = new Map();
  const half = (a, b) => {
    const key = a < b ? a * 64 + b : b * 64 + a;
    if (!between.has(key)) between.set(key, points.push(unit(add(points[a], points[b]))) - 1);
    return between.get(key);
  };
  const indices = faces.flatMap(([a, b, c]) => {
    const [p, q, r] = [half(a, b), half(b, c), half(c, a)];
    return [a, p, r, p, b, q, r, q, c, p, q, r];
  });
  return { points, indices };
})();

/**
 * A crown seen from far away: one closed skin over all its lobes and clumps, of an opaque material and so uneven that no ball is
 * left of it. 80 triangles.
 */
export function hull(mb, { rng, lobes, clumps: seats, color, floor }) {
  const all = [...lobes, ...seats];
  const lo = [0, 1, 2].map((i) => Math.min(...lobes.map(({ c, r }) => c[i] - r[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...lobes.map(({ c, r }) => c[i] + r[i])));
  const centre = lo.map((v, i) => (v + hi[i]) / 2);
  const turn = rng.range(0, TAU);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  // The twelve corners of the first ball are clumps that stand out, between them it is hollow and dark.
  const points = BALL.points.map(([x, y, z], k) => {
    const d = [x * cos - z * sin, y, x * sin + z * cos];
    // How far one gets from the middle until the last leaves are behind.
    let far = 0.25 * Math.min(hi[0] - lo[0], hi[1] - lo[1]);
    for (const { c, r } of all) {
      const [o, e] = [[0, 1, 2].map((i) => (centre[i] - c[i]) / r[i]), [0, 1, 2].map((i) => d[i] / r[i])];
      const [a, b, q] = [dot(e, e), dot(o, e), dot(o, o) - 1];
      if (b * b > a * q) far = Math.max(far, (-b + Math.sqrt(b * b - a * q)) / a);
    }
    const p = add(centre, d, far * (k < 12 ? rng.range(0.94, 1.09) : rng.range(0.78, 0.95)));
    return [p[0], Math.max(p[1], floor), p[2]];
  });
  for (let i = 0; i < BALL.indices.length; i += 3) {
    const corners = BALL.indices.slice(i, i + 3).map((k) => points[k]);
    const height = ((corners[0][1] + corners[1][1] + corners[2][1]) / 3 - lo[1]) / (hi[1] - lo[1]);
    const face = unit(cross(add(corners[1], corners[0], -1), add(corners[2], corners[0], -1)));
    mb.emit(FAR_LEAVES.material, {
      positions: corners.flat(), normals: corners.flatMap((p) => unit(add(add(unit(add(p, centre, -1)), face, 0.6), [0, 1, 0], 0.25))), uvs: corners.flatMap(planar), indices: [0, 1, 2],
    }, { color: solidly(shade(color, (i % 12 === 9 ? rng.range(0.62, 0.8) : rng.range(0.78, 1.08)) * (0.84 + 0.22 * height), rng.range(-0.04, 0.04))), aos: corners.map(() => airy((0.5 + 0.4 * height) * rng.range(0.85, 1.1))) });
  }
}

/** A leaf or frond seen from far away: a blade from foot to tip, widest at its knee, of the opaque material and seen from both sides. */
export function blade(mb, foot, knee, tip, side, width, color, ao) {
  const tint = matched(color, FAR_LEAVES.frond, FAR_LEAVES.color);
  const [l, r] = [add(knee, side, -width), add(knee, side, width)];
  // From afar one sees the light on the crown, not on every blade.
  const flat = unit([tip[0] - foot[0], 0, tip[2] - foot[2]]);
  const lit = unit(add([0, 1, 0], flat, 0.6));
  for (const [a, b, c] of [[foot, r, l], [l, r, tip]]) for (const corners of [[a, b, c], [a, c, b]]) {
    const face = unit(cross(add(corners[1], corners[0], -1), add(corners[2], corners[0], -1)));
    const seen = dot(lit, face);
    const normal = seen > 0.12 ? lit : unit(add(lit, face, 0.24 - seen));
    mb.emit(FAR_LEAVES.material, { positions: corners.flat(), normals: corners.flatMap(() => normal), uvs: corners.flatMap(planar), indices: [0, 1, 2] }, { color: tint, ao });
  }
}

/** A trunk or a branch: rounded, thinning out. `points` from its foot. */
export function stem(mb, points, r0, r1, sides, color, { foot = 0, power = 1 } = {}) {
  const n = points.length - 1;
  const radius = points.map((_, i) => r0 + (r1 - r0) * (i / n) ** power + (i === 0 ? foot : 0));
  mb.tube('bark', points, radius, sides, { color, ao: 0.92 });
}

/** A curved line from a to b that leaves a in the direction `start`. */
export function arc(a, start, b, pieces, sag = 0) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = add(a, start, l * 0.5);
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const t = i / pieces;
    const p = mix(mix(a, m, t), mix(m, b, t), t);
    return [p[0], p[1] - sag * l * Math.sin(Math.PI * t), p[2]];
  });
}

/** A flat leaf of one piece as geometry, coloured from the solid strip of a twig: `ring` lies in the plane of `along` and `across`. */
export function leafShape(mb, twig, foot, along, across, outline, { color, ao = 1, veins = 1 }) {
  const reach = Math.max(...outline.map(([x]) => Math.abs(x))) || 1;
  const corners = outline.map(([x, y]) => add(add(foot, across, x), along, y));
  mb.face(twig.material, corners, { color, ao, uv: outline.map(([x, y]) => [twig.u + (x / reach) * twig.solid * 0.9, y * veins]) });
}
