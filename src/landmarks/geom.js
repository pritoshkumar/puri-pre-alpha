// Geometry helpers for the landmark models: outlines, lofted masonry and local frames.
//
// Outlines are rings of [x, z] with positive winding (src/shared/polygon.js). In a local frame +z is the front of the
// model, +x the right-hand side for someone who stands in front and looks at it, y up.

import { signedArea, withWinding } from '../shared/polygon.js';
import { grain, soiled } from './wear.js';

/** @typedef {[number, number]} P2 */

export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
export const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const range = (n, fn = (i) => i) => Array.from({ length: n }, (_, i) => fn(i));

/** Local frame standing at (x, z), local +z pointing along (fx, fz). */
export class Frame {
  constructor(x, z, fx, fz) {
    const l = Math.hypot(fx, fz) || 1;
    this.x = x;
    this.z = z;
    this.s = fx / l;
    this.c = fz / l;
    this.yaw = Math.atan2(fx, fz);
  }

  /** Local [x, z] to world [x, z]. */
  out([lx, lz]) {
    return [this.x + this.c * lx + this.s * lz, this.z - this.s * lx + this.c * lz];
  }

  /** World [x, z] to local [x, z]. */
  in([wx, wz]) {
    const dx = wx - this.x;
    const dz = wz - this.z;
    return [this.c * dx - this.s * dz, this.s * dx + this.c * dz];
  }

  ring(points) {
    return points.map((p) => this.out(p));
  }

  /** Transform for MeshBuilder.within, base at height y. */
  matrix(y = 0) {
    return [this.c, 0, this.s, this.x, 0, 1, 0, y, -this.s, 0, this.c, this.z];
  }

  /** The frame at the local point (lx, lz), turned by a (positive turns +z towards +x). */
  at(lx, lz, a = 0) {
    const [x, z] = this.out([lx, lz]);
    return new Frame(x, z, Math.sin(this.yaw + a), Math.cos(this.yaw + a));
  }
}

/** Direction of an outline with mostly right-angled corners, turned by quarter turns to come closest to (wx, wz). */
export function axisTowards(ring, [wx, wz]) {
  let c = 0;
  let s = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const a = 4 * Math.atan2(q[1] - p[1], q[0] - p[0]);
    c += dist(p, q) * Math.cos(a);
    s += dist(p, q) * Math.sin(a);
  });
  const a = Math.atan2(s, c) / 4;
  return range(4, (k) => [Math.cos(a + (k * Math.PI) / 2), Math.sin(a + (k * Math.PI) / 2)]).reduce((best, d) =>
    d[0] * wx + d[1] * wz > best[0] * wx + best[1] * wz ? d : best,
  );
}

export const rect = (halfX, halfZ, cx = 0, cz = 0) => [
  [cx - halfX, cz - halfZ],
  [cx + halfX, cz - halfZ],
  [cx + halfX, cz + halfZ],
  [cx - halfX, cz + halfZ],
];
export const scaleRing = (ring, sx, sz = sx, cx = 0, cz = 0) => ring.map(([x, z]) => [cx + (x - cx) * sx, cz + (z - cz) * sz]);
export const isRing = (ring) => Array.isArray(ring) && ring.length >= 3 && Math.abs(signedArea(ring)) > 0.01;

/** Frame in the middle of the edge of an outline that faces (wx, wz) most, front outwards. half: half the length of the edge. */
export function faceOf(ring, [wx, wz]) {
  const edges = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const l = dist(p, q) || 1;
    return { p, q, l, toward: ((q[1] - p[1]) * wx - (q[0] - p[0]) * wz) / l };
  });
  const { p, q, l } = edges.reduce((a, b) => (b.toward * Math.min(1, b.l / 3) > a.toward * Math.min(1, a.l / 3) ? b : a));
  return Object.assign(new Frame((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, q[1] - p[1], p[0] - q[0]), { half: l / 2 });
}

/** Regular polygon; the first corner points along +z when turn is 0. */
export function polygonRing(sides, radius, turn = 0) {
  return withWinding(range(sides, (k) => {
    const a = turn + (k / sides) * Math.PI * 2;
    return [Math.sin(a) * radius, Math.cos(a) * radius];
  }));
}

/** Parallel outline at distance d (positive: outwards), corners mitred. Keeps the number of points. */
export function offsetLine(line, d, closed = true) {
  const n = line.length;
  const normal = (i) => {
    const p = line[i];
    const q = line[(i + 1) % n];
    const l = dist(p, q) || 1;
    return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
  };
  return line.map((p, i) => {
    const before = closed || i > 0 ? normal((i + n - 1) % n) : null;
    const after = closed || i < n - 1 ? normal(i) : null;
    const a = before ?? after;
    const b = after ?? before;
    const k = d / Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

/** Heights of the joints between the courses of squared stone in the materials stone_khondalite and temple_limewash, metres. */
const JOINTS = [0, 0.32, 0.58, 0.94, 1.22, 1.56, 1.8, 2.12];
const REPEAT = 2.4;
/** Height of the k-th joint; halves lie in the middle of a course. */
export const joint = (k) => {
  const i = Math.floor(k);
  const at = (n) => JOINTS[((n % 8) + 8) % 8] + REPEAT * Math.floor(n / 8);
  return i === k ? at(k) : lerp(at(i), at(i + 1), k - i);
};
/** Where the upright joints between the blocks of stone_khondalite are, course by course, in metres along a tile. edge: half a joint. */
export const STONES = Object.freeze({
  tile: 3,
  edge: 0.016,
  joints: Object.freeze([
    [0.057, 0.649, 1.306, 2.123], [0.239, 1.142, 1.759, 2.263], [0.887, 1.95, 2.868], [0.066, 0.552, 1.302, 2.173],
    [0.276, 0.94, 1.688, 2.733], [0.721, 1.323, 2.062, 2.882], [0.116, 0.924, 1.474, 2.366], [0.425, 1.063, 1.669, 2.547],
  ]),
});
/** The top course of a tile of temple_limewash: grey runs, but none of the places where the coats have come off. */
export const CLEAN = 7;
/** The ornamental bands of the material stone_carved: lower and upper edge in metres of its 1.2 m high tile. */
export const FRIEZE = Object.freeze({
  petals: Object.freeze([0, 0.18]),
  roll: Object.freeze([0.18, 0.27]),
  vine: Object.freeze([0.27, 0.53]),
  beads: Object.freeze([0.53, 0.61]),
  panels: Object.freeze([0.61, 0.98]),
  arches: Object.freeze([0.98, 1.12]),
  dentils: Object.freeze([1.12, 1.2]),
});

/**
 * @typedef {object} Level
 * @property {P2[]} ring
 * @property {number} y
 * @property {number} [ao] ambient visibility 0..1
 * @property {number} [soil] dirt at this height, 0..1; shows only when skin() is given a wear
 * @property {number | string} [course] the face above this level shows whole courses of squared stone, beginning with this one, or, in
 *   stone_carved, the ornamental band of this name (FRIEZE)
 * @property {number} [courses] how many (default 1); halves are allowed, for a course that bulges
 * @property {number} [lean] sine of the angle by which the light sees this level lean back (negative: overhanging). Where both ends of
 *   a face have one, the face is shaded round instead of flat
 */

/**
 * Masonry skin through a stack of outlines with the same number of points: walls, mouldings, stepped roofs.
 * Consecutive outlines must have parallel edges (offsets or scalings of one outline), so that every piece is flat.
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb
 * @param {Level[]} levels bottom to top
 * @param {{closed?: boolean, color?: number, ao?: number, scale?: number, wear?: import('./wear.js').Wear | null,
 *   tone?: (edge: number, level: number) => number, wander?: number, origin?: number}} [opts]
 *   scale: metres of texture per metre of wall, below 1 for larger blocks; tone: brightness of an edge at a level, for deep grooves
 *   that are too fine for the light at a distance; wander: metres by which the courses of old masonry leave the level line. Between
 *   levels with `course` on one upright outline the joint itself goes up and down, and the blocks differ in length from level to level;
 *   origin: height where the texture begins, for plaster_stained, whose damp climbs from there
 */
export function skin(mb, material, levels, { closed = true, color, ao = 1, scale = 1, wear = null, tone, wander = 0, origin = 0 } = {}) {
  const count = levels[0].ring.length;
  const edges = closed ? count : count - 1;
  const g = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
  const rgb = [];
  const strips = range(edges, (i) => {
    if (!wear) return 1;
    const j = (i + 1) % count;
    return Math.max(1, Math.ceil(Math.max(...levels.map(({ ring }) => dist(ring[i], ring[j]))) / wear.column - 0.2));
  });
  const seed = wear?.seed ?? 0;
  const inWall = (k) => levels[k]?.course !== undefined && levels[k].ring === levels[k + 1]?.ring;
  const loose = levels.map((_, k) => wander > 0 && inWall(k) && inWall(k - 1));
  const shifted = (k, column) => levels[k].y + (loose[k] ? wander * (2 * grain(seed + 41, column, k) - 1) : 0);
  let v0 = (levels[0].y - origin) * scale;
  for (let k = 0; k + 1 < levels.length; k++) {
    const lo = levels[k];
    const hi = levels[k + 1];
    const dy = hi.y - lo.y;
    const a0 = Math.round(255 * (lo.ao ?? ao));
    const a1 = Math.round(255 * (hi.ao ?? ao));
    const faces = range(edges, (i) => {
      const j = (i + 1) % count;
      const [p, q, r, s] = [lo.ring[i], lo.ring[j], hi.ring[i], hi.ring[j]];
      const [below, above] = [dist(p, q), dist(r, s)];
      const len = Math.max(below, above);
      const [from, to] = below >= above ? [p, q] : [r, s];
      const [tx, tz] = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
      return { p, q, r, s, below, above, len, tx, tz, outward: (r[0] - p[0]) * tz - (r[1] - p[1]) * tx };
    });
    // In a scaled outline the flanks of a projection move less than its front, and those that face the middle the other way.
    const most = faces.reduce((m, f) => (f.len >= 1e-4 && Math.abs(f.outward) > Math.abs(m) ? f.outward : m), 0);
    let along = 0;
    let climb = 0;
    for (let i = 0; i < edges; i++) {
      const { p, q, r, s, below, above, len, tx, tz, outward } = faces[i];
      if (len < 1e-4) continue;
      const slope = Math.hypot(dy, outward);
      if (slope > 1e-5) {
        // Texture: metres along and up the wall, or stretched so that whole courses fill the face.
        let [bottom, top, per, shift] = [v0, v0 + slope * scale, scale, 0];
        if (lo.course !== undefined) {
          [bottom, top] = FRIEZE[lo.course] ?? [joint(lo.course), joint(lo.course + (lo.courses ?? 1))];
          per = (top - bottom) / slope;
          shift = FRIEZE[lo.course] ? 0 : Math.floor(lo.course) * 1.37;
        }
        const free = wander > 0 && inWall(k);
        if (free) {
          per *= 0.9 + 0.45 * grain(seed + 43, k);
          shift += 3 * grain(seed + 47, k);
        }
        const loosen = (column) => (free ? 0.3 * per * (2 * grain(seed + 53, column, k) - 1) : 0);
        const u = (c) => shift - per * (along + (c[0] - p[0]) * tx + (c[1] - p[1]) * tz);
        // Old courses rise and fall, and their blocks are not all of one length.
        const drift = wander && lo.course === undefined ? wander * scale : 0;
        const sway = (salt, column, y) => {
          if (!drift) return 0;
          const row = Math.floor(y / 1.3);
          return drift * (2 * lerp(grain(salt, column, row), grain(salt, column, row + 1), y / 1.3 - row) - 1);
        };
        const base = g.positions.length / 3;
        const n = strips[i];
        const shade = tone ? tone(i, k) : 1;
        const round = lo.lean !== undefined && hi.lean !== undefined && dy > 1e-4; // a level ledge between two courses stays flat
        const [n0, n1] = round
          ? [lo.lean, hi.lean].map((full) => {
              const up = Math.abs(most) > 1e-6 ? (full * outward) / most : full;
              return [tz * Math.sqrt(1 - up * up), up, -tx * Math.sqrt(1 - up * up)];
            })
          : [0, 1].map(() => [(tz * dy) / slope, -outward / slope, (-tx * dy) / slope]);
        // From left to right for someone outside, that is from q to p.
        for (let c = 0; c <= n; c++) {
          const t = c / n;
          const a = c === n ? p : c ? mix(q, p, t) : q;
          const b = c === n ? r : c ? mix(s, r, t) : s;
          const column = i * 64 + c;
          g.positions.push(a[0], shifted(k, column), a[1], b[0], shifted(k + 1, column), b[1]);
          g.normals.push(...n0, ...n1);
          g.uvs.push(u(a) + 2.5 * sway(3, column, lo.y) + loosen(column), bottom + sway(4, column, lo.y), u(b) + 2.5 * sway(3, column, hi.y) + loosen(column), top + sway(4, column, hi.y));
          for (const [level, visible] of [[lo, a0], [hi, a1]]) {
            rgb.length = 0;
            if (wear) soiled(wear, column, k, level.soil ?? 0, rgb);
            else rgb.push(255, 255, 255);
            g.tints.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, visible);
          }
          if (c === n) break;
          const at = base + 2 * c;
          if (below > 1e-4) g.indices.push(at, at + 2, at + 3);
          if (above > 1e-4) g.indices.push(at, at + 3, at + 1);
        }
        climb = Math.max(climb, slope * scale);
      }
      along += len;
    }
    v0 += climb;
  }
  if (g.indices.length) mb.emit(material, g, { color });
  return mb;
}

/**
 * Entry of a profile: [outward offset or scale, height, visibility?, dirt?, first course or band?, number of courses?, lean?].
 * @typedef {[number, number, number?, number?, (number | string)?, number?, number?]} Step
 */
const level = (ring, y, [, h, ao, soil, course, courses, lean]) => ({ ring, y: y + h, ao, soil, course, courses, lean });

/** Levels for skin(): an outline with a moulding profile of outward offsets. @param {Step[]} profile */
export function moulded(line, profile, { closed = true, y = 0 } = {}) {
  const rings = new Map([[0, line]]); // equal offsets share one outline
  return profile.map((step) => {
    if (!rings.has(step[0])) rings.set(step[0], offsetLine(line, step[0], closed));
    return level(rings.get(step[0]), y, step);
  });
}

/** Levels for skin(): an outline scaled about (cx, cz) by a profile of scales. @param {Step[]} profile */
export const tapered = (ring, profile, { y = 0, cx = 0, cz = 0 } = {}) => profile.map((step) => level(scaleRing(ring, step[0], step[0], cx, cz), y, step));

/** Three sides of a pier that stands against a wall: right, front and left. Local z = 0 is the wall, +z its outside. */
export const pier = (half, depth, x = 0, z = 0) => [[x + half, z], [x + half, z + depth], [x - half, z + depth], [x - half, z]];

/**
 * Plan of a temple body: a rectangle whose faces step out towards the middle (the projections called ratha).
 * @param {number} halfX half width over the outermost, central projection
 * @param {number} halfZ
 * @param {Array<[number, number]>} steps [reach along the face as a share of the half side, depth behind the central face in
 *   metres], centre first; the last one is the corner and always reaches the end of the face
 */
export function rathaRing(halfX, halfZ, steps) {
  const corner = steps.at(-1)[1];
  const quarter = (hx, hz) =>
    steps.flatMap(([share, depth], i) =>
      i === steps.length - 1
        ? [[hx - corner, hz - depth]]
        : [[share * hx, hz - depth], [share * hx, hz - steps[i + 1][1]]],
    );
  const a = quarter(halfX, halfZ);
  const b = quarter(halfZ, halfX).map(([along, out]) => [out, along]).reverse();
  const q = [...a, ...b.slice(1)]; // both runs end in the same corner
  return withWinding([
    ...q,
    ...q.map(([x, z]) => [x, -z]).reverse(),
    ...q.map(([x, z]) => [-x, -z]),
    ...q.map(([x, z]) => [-x, z]).reverse(),
  ]);
}

/** Part of a closed ring between two distances along it (the second may lie beyond the end). */
export function arcOf(ring, s0, s1) {
  const lengths = ring.map((p, i) => dist(p, ring[(i + 1) % ring.length]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const at = (s) => {
    let left = ((s % total) + total) % total;
    for (let i = 0; i < ring.length; i++) {
      if (left <= lengths[i]) return mix(ring[i], ring[(i + 1) % ring.length], left / lengths[i]);
      left -= lengths[i];
    }
    return ring[0];
  };
  const end = s1 < s0 ? s1 + total : s1;
  const inner = [];
  for (let turn = 0; turn < 2; turn++) {
    let s = turn * total;
    ring.forEach((p, i) => {
      if (s > s0 + 0.05 && s < end - 0.05) inner.push(p);
      s += lengths[i];
    });
  }
  return [at(s0), ...inner, at(end)];
}
