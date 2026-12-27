// Shape tools for vehicles and their crews, on top of the shared MeshBuilder: parametric sheets, lofts, rounded boxes,
// bent pipes and wheels.
//
// Vehicle frame: origin on the ground under the middle of the body, +z ahead, y up, +x to the driver's LEFT.

import { MeshBuilder, add, cross, dot, multiply, normalize, rotationX, rotationZ, scale, sub, translation } from '../shared/mesh_builder.js';
import { triangulate } from '../shared/triangulate.js';

/** @typedef {[number, number, number]} V3 */

export const PI = Math.PI;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const smooth = (t) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
/** n + 1 evenly spaced values from a to b. */
export const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

const MIRROR = Object.freeze([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);

/** Build something on the left side (+x) and its mirror image on the right. */
export function both(mb, fn) {
  fn(mb, 1);
  mb.within(MIRROR, () => fn(mb, -1));
}

/** Smooth curve through [x, y] points that never overshoots them (Fritsch-Carlson); constant beyond the ends. */
export function profile(points) {
  const p = points[0][0] <= points[points.length - 1][0] ? points : points.slice().reverse();
  const n = p.length;
  const d = [];
  for (let i = 0; i + 1 < n; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  const m = p.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0];
    const t = (x - p[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/**
 * Smooth curve through points of any dimension, by distance along it; it never overshoots them.
 * @returns {((t: number) => number[]) & {total: number, marks: number[]}} total: whole distance; marks: distance at every given point
 */
export function track(points) {
  const marks = [0];
  for (let i = 1; i < points.length; i++) marks.push(marks[i - 1] + Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])));
  const parts = points[0].map((_, k) => profile(points.map((p, i) => [marks[i], p[k]])));
  return Object.assign((t) => parts.map((f) => f(t)), { total: marks[marks.length - 1], marks });
}

/** Points along a smooth curve through the given ones (Catmull-Rom), `n` pieces per span. */
export function bend(points, n = 4) {
  if (n <= 1 || points.length < 3) return points;
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const b = points[i];
    const c = points[i + 1];
    const a = points[i - 1] ?? sub(scale(b, 2), c);
    const d = points[i + 2] ?? sub(scale(c, 2), b);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// --- outlines in a parameter plane -------------------------------------------------------------------------------------

/** Closed polygon with rounded corners. `radii`: one for all corners or one each; `seg` pieces per corner. */
export function rounded(points, radii, seg = 3) {
  const n = points.length;
  const out = [];
  points.forEach((p, i) => {
    const r = Array.isArray(radii) ? radii[i] : radii;
    if (!r) return out.push(p);
    const toward = (q) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = Math.min(r, l * 0.5) / l;
      return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
    };
    const a = toward(points[(i + n - 1) % n]);
    const b = toward(points[(i + 1) % n]);
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const f = (c) => (1 - t) ** 2 * a[c] + 2 * t * (1 - t) * p[c] + t * t * b[c];
      out.push([f(0), f(1)]);
    }
  });
  return out.filter((p, i) => Math.hypot(p[0] - out[(i + out.length - 1) % out.length][0], p[1] - out[(i + out.length - 1) % out.length][1]) > 1e-6);
}

/** Closed counter-clockwise outline moved outwards by d (inwards when negative), mitred. */
export function offsetLoop(loop, d) {
  const n = loop.length;
  const side = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  return loop.map((p, i) => {
    const a = side(loop[(i + n - 1) % n], p);
    const b = side(p, loop[(i + 1) % n]);
    const k = d / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

/** The same path with further points where it crosses grid lines: the corners that Sheet.trim() gives an edge along it. */
export function gridded(path, us, vs, closed = true) {
  const out = [];
  path.forEach((p, i) => {
    out.push(p);
    if (!closed && i === path.length - 1) return;
    const q = path[(i + 1) % path.length];
    const cuts = [us, vs].flatMap((lines, k) => lines.filter((at) => (p[k] - at) * (q[k] - at) < 0).map((at) => (at - p[k]) / (q[k] - p[k])));
    for (const t of cuts.sort((a, b) => a - b)) out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
  });
  return out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1e-5);
}

/** Points on a circle in the parameter plane; angles counter-clockwise from +u. */
export const arc = (u, v, r, a0, a1, n) => steps(a0, a1, n).map((a) => [u + r * Math.cos(a), v + r * Math.sin(a)]);

/** Counter-clockwise outline of a belt round two circles [u, v, r]; `n` pieces per arc. */
export function beltAround([u1, v1, r1], [u2, v2, r2], n = 6) {
  const d = Math.hypot(u2 - u1, v2 - v1);
  const w = Math.atan2(v2 - v1, u2 - u1);
  const b = Math.acos(clamp((r1 - r2) / d, -1, 1));
  return [...arc(u2, v2, r2, w - b, w + b, n), ...arc(u1, v1, r1, w + b, w + 2 * PI - b, n)];
}

const areaOf = (loop) => loop.reduce((s, p, i) => {
  const q = loop[(i + 1) % loop.length];
  return s + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;

/** Cut a convex polygon along coordinate `k` = `at`. @returns {[any[], any[]]} the parts below and above */
function cut(poly, k, at) {
  const lo = [];
  const hi = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (a[k] <= at) lo.push(a);
    if (a[k] >= at) hi.push(a);
    if ((a[k] < at && b[k] > at) || (a[k] > at && b[k] < at)) {
      const t = (at - a[k]) / (b[k] - a[k]);
      const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      p[k] = at;
      lo.push(p);
      hi.push(p);
    }
  }
  return [lo, hi];
}

/** One number for a place in the parameter plane, to a thousandth of a millimetre; good for values up to 8. */
const keyOf = (p) => Math.round(p[0] * 1e6) * 16777216 + Math.round(p[1] * 1e6);

/** Join convex pieces that touch along whole edges: closed loops without needless corners. */
function joined(pieces) {
  const at = new Map();
  const next = new Map(); // from key -> list of to keys
  for (const poly of pieces) {
    const keys = poly.map((p) => {
      const k = keyOf(p);
      if (!at.has(k)) at.set(k, p);
      return k;
    });
    keys.forEach((a, i) => {
      const b = keys[(i + 1) % keys.length];
      if (a === b) return;
      const back = next.get(b);
      const hit = back ? back.indexOf(a) : -1;
      if (hit >= 0) back.splice(hit, 1);
      else if (next.has(a)) next.get(a).push(b);
      else next.set(a, [b]);
    });
  }
  const loops = [];
  for (const start of next.keys()) {
    while (next.get(start).length) {
      const loop = [];
      let k = start;
      do {
        loop.push(at.get(k));
        const list = next.get(k);
        if (!list || !list.length) return pieces; // does not close: keep the pieces
        k = list.pop();
      } while (k !== start && loop.length < 4000);
      const slim = loop.filter((p, i) => {
        const a = loop[(i + loop.length - 1) % loop.length];
        const b = loop[(i + 1) % loop.length];
        return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-9;
      });
      if (slim.length >= 3) loops.push(slim);
    }
  }
  return loops;
}

/** Split an outline with holes along grid lines. @returns {Array<[number, number][]>} triangles in the parameter plane, positive area */
function gridTriangles(rings, us, vs) {
  const { points, indices, areaError } = triangulate(rings);
  if (areaError > 1e-3) throw new Error('trim: the outline crosses itself');
  const cells = new Map();
  const cellOf = (lines, x) => {
    let i = 0;
    while (i < lines.length && x > lines[i]) i++;
    return i;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]];
    let pieces = [triangle];
    [us, vs].forEach((lines, k) => {
      const lo = Math.min(triangle[0][k], triangle[1][k], triangle[2][k]);
      const hi = Math.max(triangle[0][k], triangle[1][k], triangle[2][k]);
      for (const at of lines) {
        if (at <= lo || at >= hi) continue;
        const next = [];
        for (const piece of pieces) for (const p of cut(piece, k, at)) if (p.length >= 3 && Math.abs(areaOf(p)) > 1e-10) next.push(p);
        pieces = next;
      }
    });
    for (const p of pieces) {
      let [u, v] = [0, 0];
      for (const q of p) {
        u += q[0];
        v += q[1];
      }
      const key = cellOf(us, u / p.length) * 1000 + cellOf(vs, v / p.length);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(p);
    }
  }
  const out = [];
  for (const pieces of cells.values()) {
    if (pieces.length === 1 && pieces[0].length === 3) {
      out.push(areaOf(pieces[0]) > 0 ? pieces[0] : pieces[0].slice().reverse());
      continue;
    }
    const loops = joined(pieces);
    const outer = loops.filter((l) => areaOf(l) > 0);
    const holes = loops.filter((l) => areaOf(l) < 0);
    for (const loop of outer) {
      const inside = holes.length && outer.length === 1 ? holes : [];
      const t = triangulate([loop, ...inside]);
      for (let i = 0; i < t.indices.length; i += 3) out.push([t.points[t.indices[i]], t.points[t.indices[i + 1]], t.points[t.indices[i + 2]]]);
    }
  }
  return out;
}

// --- grids -----------------------------------------------------------------------------------------------------------

const channel = (c, s) => (c >> s) & 255;

/**
 * Emit a grid of points P[i][j] with normals N[i][j]. Front side: dP/di x dP/dj, or the opposite when `flip`.
 * @param {{color?: number, ao?: number | ((i: number, j: number, p: V3) => number), tint?: (i: number, j: number, p: V3) => number,
 *   flip?: boolean, lift?: number}} [opts] tint: colour per vertex; lift: metres along the normal
 */
export function emitGrid(mb, material, P, N, { color = 0xffffff, ao = 1, tint = null, flip = false, lift = 0 } = {}) {
  const rows = P.length;
  const cols = P[0].length;
  const positions = [];
  const normals = [];
  const uvs = [];
  const tints = [];
  const indices = [];
  const us = Array.from({ length: rows }, () => new Array(cols).fill(0));
  const vs = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const p = P[i][j];
      const n = N[i][j];
      if (i > 0) us[i][j] = us[i - 1][j] + Math.hypot(...sub(p, P[i - 1][j]));
      if (j > 0) vs[i][j] = vs[i][j - 1] + Math.hypot(...sub(p, P[i][j - 1]));
      positions.push(p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift);
      normals.push(...n);
      uvs.push(us[i][j], vs[i][j]);
      const c = tint ? tint(i, j, p) : 0xffffff;
      const a = typeof ao === 'function' ? ao(i, j, p) : ao;
      tints.push(channel(c, 16), channel(c, 8), channel(c, 0), Math.round(255 * clamp(a, 0, 1)));
    }
  }
  const at = (k) => [positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]];
  const tri = (a, b, c) => {
    const pa = at(a);
    if (Math.hypot(...cross(sub(at(b), pa), sub(at(c), pa))) < 2e-9) return;
    if (flip) indices.push(a, c, b);
    else indices.push(a, b, c);
  };
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j + 1 < cols; j++) {
      const a = i * cols + j;
      const b = a + cols;
      const c = b + 1;
      const d = a + 1;
      if (Math.hypot(...sub(at(a), at(c))) <= Math.hypot(...sub(at(b), at(d)))) {
        tri(a, b, c);
        tri(a, c, d);
      } else {
        tri(a, b, d);
        tri(b, c, d);
      }
    }
  }
  if (indices.length) mb.emit(material, { positions, normals, uvs, tints, indices }, { color });
  return mb;
}

/**
 * Close the gap between the two sides of a sheet all along its edge.
 * @param {V3[]} front @param {V3[]} back the same vertices on both sides
 * @param {number[]} indices triangles, counter-clockwise from the front
 */
function hem(mb, material, front, back, indices, opts, wanted = null) {
  const key = (a, b) => a * 65536 + b;
  const edges = new Set();
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const [a, b] = [indices[i + k], indices[i + ((k + 1) % 3)]];
    if (!edges.delete(key(b, a))) edges.add(key(a, b));
  }
  for (const e of edges) {
    const [a, b] = [Math.floor(e / 65536), e % 65536];
    if (wanted && !(wanted[a] && wanted[b])) continue;
    if (Math.hypot(...sub(front[a], front[b])) > 1e-5) mb.face(material, [front[a], back[a], back[b], front[b]], opts);
  }
}

/** Whether a point of the parameter plane lies on the edge of a ring. */
const onRing = (ring, p) => ring.some((a, i) => {
  const b = ring[(i + 1) % ring.length];
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const l = x * x + y * y || 1;
  const t = ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l;
  return t > -1e-5 && t < 1 + 1e-5 && Math.abs((p[0] - a[0]) * y - (p[1] - a[1]) * x) < 2e-6 * Math.sqrt(l);
});

/** Vertex normals of a grid of points, averaged over the neighbouring cells. */
export function gridNormals(P, { closeRows = false, closeCols = false, flip = false } = {}) {
  const rows = P.length;
  const cols = P[0].length;
  const N = Array.from({ length: rows }, () => Array.from({ length: cols }, () => [0, 0, 0]));
  const put = (i, j, n) => {
    const t = N[i][j];
    t[0] += n[0];
    t[1] += n[1];
    t[2] += n[2];
  };
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j + 1 < cols; j++) {
      const n = cross(sub(P[i + 1][j + 1], P[i][j]), sub(P[i][j + 1], P[i + 1][j]));
      put(i, j, n);
      put(i + 1, j, n);
      put(i, j + 1, n);
      put(i + 1, j + 1, n);
    }
  }
  if (closeCols) {
    for (let i = 0; i < rows; i++) {
      const n = add(N[i][0], N[i][cols - 1]);
      N[i][0] = n;
      N[i][cols - 1] = n;
    }
  }
  if (closeRows) {
    for (let j = 0; j < cols; j++) {
      const n = add(N[0][j], N[rows - 1][j]);
      N[0][j] = n;
      N[rows - 1][j] = n;
    }
  }
  return N.map((row) => row.map((n) => normalize(flip ? scale(n, -1) : n)));
}

/** A curved surface given by a function of two parameters. Its front side is dP/du x dP/dv, or the opposite with `flip`. */
export class Sheet {
  /**
   * @param {(u: number, v: number) => V3} at
   * @param {{flip?: boolean, du?: number, dv?: number, domain?: [number, number, number, number]}} [opts]
   *   du, dv: distance over which the slope is taken; domain: [u0, u1, v0, v1]
   */
  constructor(at, { flip = false, du = 1e-3, dv = 1e-3, domain = [0, 1, 0, 1] } = {}) {
    this.at = at;
    this.flip = flip;
    this.du = du;
    this.dv = dv;
    this.domain = domain;
  }

  normal(u, v) {
    const [u0, u1, v0, v1] = this.domain;
    for (let k = 1; k <= 64; k *= 4) {
      const { du, dv } = this;
      const a = this.at(clamp(u - du * k, u0, u1), v);
      const b = this.at(clamp(u + du * k, u0, u1), v);
      const c = this.at(u, clamp(v - dv * k, v0, v1));
      const d = this.at(u, clamp(v + dv * k, v0, v1));
      const n = cross(sub(b, a), sub(d, c));
      if (Math.hypot(...n) > 1e-14) return normalize(this.flip ? scale(n, -1) : n);
      // At a point where the surface closes, look from a little further inside.
      u = clamp(u, u0 + du * k * 2, u1 - du * k * 2);
      v = clamp(v, v0 + dv * k * 2, v1 - dv * k * 2);
    }
    return [0, 1, 0];
  }

  point(u, v, lift = 0) {
    const p = this.at(u, v);
    return lift === 0 ? p : add(p, scale(this.normal(u, v), lift));
  }

  /**
   * Draw the part spanned by two lists of parameter values, rising or falling.
   * @param {object} [opts] as for emitGrid; ao and tint get (u, v, p). `back`: {material, color, ao, depth} also draws the
   *   inside, `depth` metres behind the front, and closes the edge between them unless `hem` is false (otherwise the tint of
   *   that edge, in `hemMaterial`).
   */
  grid(mb, material, us, vs, { ao = 1, tint = null, back = null, ...rest } = {}) {
    const P = us.map((u) => vs.map((v) => this.at(u, v)));
    const N = us.map((u) => vs.map((v) => this.normal(u, v)));
    const wrap = (f) => (typeof f === 'function' ? (i, j, p) => f(us[i], vs[j], p) : f);
    const falls = (list) => list[list.length - 1] < list[0];
    const flip = this.flip !== (falls(us) !== falls(vs));
    emitGrid(mb, material, P, N, { ...rest, ao: wrap(ao), tint: tint && wrap(tint), flip });
    if (back) {
      const M = N.map((row) => row.map((n) => scale(n, -1)));
      const depth = (back.depth ?? 0.004) - (rest.lift ?? 0);
      emitGrid(mb, back.material ?? material, P, M, { color: back.color ?? rest.color, ao: wrap(back.ao ?? 0.6), flip: !flip, lift: depth });
      if (back.hem !== false) {
        const cols = vs.length;
        const front = P.flatMap((row, i) => row.map((p, j) => add(p, scale(N[i][j], rest.lift ?? 0))));
        const behind = P.flatMap((row, i) => row.map((p, j) => add(p, scale(N[i][j], -depth))));
        // Only the four sides: a sheet that closes on itself has none there.
        const same = (a, b) => Math.hypot(...sub(front[a], front[b])) < 1e-6;
        const side = (list) => {
          for (let k = 0; k + 1 < list.length; k++) {
            const [a, b] = flip ? [list[k + 1], list[k]] : [list[k], list[k + 1]];
            if (!same(a, b)) mb.face(back.hemMaterial ?? material, [front[a], behind[a], behind[b], front[b]], { color: back.hem ?? rest.color, ao: 0.8 });
          }
        };
        const at = (i, j) => i * cols + j;
        const [I, J] = [us.length - 1, cols - 1];
        const row = (j) => us.map((_, i) => at(i, j));
        const col = (i) => vs.map((_, j) => at(i, j));
        if (!vs.every((_, j) => same(at(0, j), at(I, j)))) {
          side(col(0).reverse());
          side(col(I));
        }
        if (!us.every((_, i) => same(at(i, 0), at(i, J)))) {
          side(row(0));
          side(row(J).reverse());
        }
      }
    }
    return mb;
  }

  /** Quadrilateral patch: (u, v) corners counter-clockwise as seen in the parameter plane, na x nb cells. */
  patch(mb, material, [a, b, c, d], na, nb, opts = {}) {
    const uv = (s, t) => [lerp(lerp(a[0], b[0], s), lerp(d[0], c[0], s), t), lerp(lerp(a[1], b[1], s), lerp(d[1], c[1], s), t)];
    const { ao = 1, tint = null, ...rest } = opts;
    const S = steps(0, 1, na);
    const T = steps(0, 1, nb);
    const at = S.map((s) => T.map((t) => uv(s, t)));
    const P = at.map((row) => row.map(([u, v]) => this.at(u, v)));
    const N = at.map((row) => row.map(([u, v]) => this.normal(u, v)));
    const wrap = (f) => (typeof f === 'function' ? (i, j, p) => f(...at[i][j], p) : f);
    return emitGrid(mb, material, P, N, { ...rest, ao: wrap(ao), tint: tint && wrap(tint), flip: this.flip });
  }

  /**
   * The part inside an outline with holes, all in (u, v), cut along the grid lines `us` and `vs` so that it follows the curve.
   * @param {Array<Array<[number, number]>>} rings [outline, ...holes]
   * @param {object} [opts] as for grid(); `back.holes`: close the edge between front and back only in the holes; `skirt`: depth
   *   of a band round the whole outline that closes the gap below a lifted piece
   */
  trim(mb, material, rings, us, vs, { color = 0xffffff, ao = 1, tint = null, lift = 0, back = null, skirt = 0 } = {}) {
    const triangles = gridTriangles(rings, us, vs);
    const [cu, cv] = [0, 1].map((k) => rings[0].reduce((s, p) => s + p[k], 0) / rings[0].length);
    const h = 0.01;
    const lu = Math.hypot(...sub(this.at(cu + h, cv), this.at(cu - h, cv))) / (2 * h) || 1;
    const lv = Math.hypot(...sub(this.at(cu, cv + h), this.at(cu, cv - h))) / (2 * h) || 1;
    const index = new Map();
    const vertices = [];
    const indices = [];
    for (const t of triangles) {
      const k = t.map((p) => {
        const key = keyOf(p);
        if (!index.has(key)) {
          index.set(key, vertices.length);
          vertices.push({ uv: p, p: this.at(...p), n: this.normal(...p) });
        }
        return index.get(key);
      });
      const [a, b, c] = k.map((i) => vertices[i].p);
      if (Math.hypot(...cross(sub(b, a), sub(c, a))) < 2e-9) continue;
      indices.push(...k);
    }
    const side = (key, tone, shade, colour, depth, inward) => {
      const positions = [];
      const normals = [];
      const uvs = [];
      const tints = [];
      for (const { uv, p, n } of vertices) {
        positions.push(p[0] + n[0] * depth, p[1] + n[1] * depth, p[2] + n[2] * depth);
        normals.push(...(inward ? scale(n, -1) : n));
        uvs.push(uv[0] * lu, uv[1] * lv);
        const c = tone ? tone(...uv, p) : 0xffffff;
        const a = typeof shade === 'function' ? shade(...uv, p) : shade;
        tints.push(channel(c, 16), channel(c, 8), channel(c, 0), Math.round(255 * clamp(a, 0, 1)));
      }
      const turn = this.flip !== inward;
      const list = [];
      for (let i = 0; i < indices.length; i += 3) list.push(indices[i], indices[i + (turn ? 2 : 1)], indices[i + (turn ? 1 : 2)]);
      mb.emit(key, { positions, normals, uvs, tints, indices: list }, { color: colour });
    };
    const band = (key, depth, opts, wanted) => {
      const turned = this.flip ? indices.map((_, i) => indices[i - (i % 3) + [0, 2, 1][i % 3]]) : indices;
      const shift = (d) => vertices.map(({ p, n }) => add(p, scale(n, d)));
      hem(mb, key, shift(lift), shift(depth), turned, opts, wanted);
    };
    side(material, tint, ao, color, lift, false);
    if (skirt) band(material, lift - skirt, { color, ao: typeof ao === 'number' ? ao : 1 }, null);
    if (back) {
      const depth = lift - (back.depth ?? 0.004);
      side(back.material ?? material, back.tint ?? null, back.ao ?? 0.6, back.color ?? color, depth, true);
      const wanted = back.holes ? vertices.map(({ uv }) => rings.some((ring, k) => k > 0 && onRing(ring, uv))) : null;
      if (back.hem !== false) band(back.hemMaterial ?? material, depth, { color: back.hem ?? color, ao: 0.8 }, wanted);
    }
    return mb;
  }

  /**
   * Raised bead along (u, v) points: window rubbers, hems, trim. `width` in units of the parameter plane.
   * `whole`: closed section that shows on both sides of the sheet, otherwise only the upper half of it. `turn`: length after
   * which `u` repeats, for a closed path that runs round a body.
   */
  bead(mb, material, path, width, height, { closed = true, seg = 2, whole = false, lift = 0, color, ao = 1, turn = 0 } = {}) {
    const n = path.length;
    const sideOf = (i) => {
      const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
      const b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const du = b[0] - a[0] - (turn ? turn * Math.round((b[0] - a[0]) / turn) : 0);
      const l = Math.hypot(du, b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, du / l];
    };
    // An open bead closes at its ends: the section shrinks to a point there.
    const list = closed ? [...path.keys(), 0].map((i) => [i, 1]) : [[0, 0], ...[...path.keys()].map((i) => [i, 1]), [n - 1, 0]];
    const P = steps(0, whole ? 2 * PI : PI, whole ? seg * 2 : seg).map((w) => list.map(([i, k]) => {
      const s = sideOf(i);
      const d = (-Math.cos(w) * width * k) / 2;
      return this.point(path[i][0] + s[0] * d, path[i][1] + s[1] * d, lift + Math.sin(w) * height * k);
    }));
    const flip = !this.flip;
    return emitGrid(mb, material, P, gridNormals(P, { closeCols: closed, closeRows: whole, flip }), { color, ao, flip });
  }

  /** Placement on the surface: local z along the normal, local x along growing u. For lamps, handles, labels. */
  place(u, v, lift = 0) {
    const n = this.normal(u, v);
    const h = this.du * 4;
    const t = sub(this.at(u + h, v), this.at(u - h, v));
    return basis(this.point(u, v, lift), n, cross(n, t));
  }

  /** A thin flat band along (u, v) points on the surface, e.g. a door gap or a trim strip. */
  line(mb, material, uvs, width, { lift = 0.002, ...opts } = {}) {
    const points = uvs.map(([u, v]) => this.point(u, v, lift));
    const normals = uvs.map(([u, v]) => this.normal(u, v));
    return ribbon(mb, material, points, normals, width, opts);
  }
}

/**
 * Body of rounded cross-sections along z: tanks, seats, cowls.
 * @param {Array<[number, number, number, number, number, number?]>} stations [z, half width, height above and depth below the
 *   widest line, height of that line, squareness (2: ellipse)]
 * @returns {Sheet} parameters: angle round the section (0 left, a quarter turn on top), z
 */
export function hull(stations) {
  const of = (k, other = 0) => profile(stations.map((s) => [s[0], s[k] ?? other]));
  const [half, up, down, middle, power] = [of(1), of(2), of(3), of(4), of(5, 2.4)];
  const zs = stations.map((s) => s[0]);
  const sheet = new Sheet((w, z) => {
    const f = 2 / power(z);
    const [c, s] = [Math.cos(w), Math.sin(w)];
    return [half(z) * Math.sign(c) * Math.abs(c) ** f, middle(z) + (s > 0 ? up(z) : down(z)) * Math.sign(s) * Math.abs(s) ** f, z];
  }, { domain: [-10, 10, Math.min(...zs), Math.max(...zs)] });
  /** Angle at which the left side has the height y. */
  sheet.angle = (y, z) => {
    const d = y - middle(z);
    const k = clamp(Math.abs(d) / (d > 0 ? up(z) : down(z)), 0, 1);
    return Math.sign(d) * Math.asin(k ** (power(z) / 2));
  };
  return sheet;
}

/** Sticker or stripe on both sides of a hull: outline as [z, y], cut along the lines the hull is drawn with. */
export function decal(mb, material, sheet, outline, around, zs, opts = {}) {
  const left = outline.map(([z, y]) => [sheet.angle(y, z), z]);
  const us = steps(0, 2 * PI, around).flatMap((w) => [w, w - 2 * PI]);
  for (const side of [left, left.map(([w, z]) => [PI - w, z])]) {
    const ccw = areaOf(side) > 0 ? side : side.slice().reverse();
    sheet.trim(mb, material, [ccw], us, zs, { lift: 0.003, ...opts });
  }
  return mb;
}

/** Draw a hull all round with flat ends. */
export function drawHull(mb, material, sheet, around, zs, { caps = 'both', ...opts } = {}) {
  sheet.grid(mb, material, steps(0, 2 * PI, around), zs, opts);
  const end = (z, out) => {
    const ring = steps(0, 2 * PI, around).slice(0, -1).map((w) => sheet.at(w, z));
    mb.face(material, out > 0 ? ring : ring.reverse(), { color: opts.color, ao: typeof opts.ao === 'number' ? opts.ao : 1 });
  };
  const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
  if (caps === 'both' || caps === 'front') end(hi, 1);
  if (caps === 'both' || caps === 'back') end(lo, -1);
  return mb;
}

/** Placement with local z along `ahead` and local y as close to `up` as possible. */
export function basis(origin, ahead, up = [0, 1, 0]) {
  const z = normalize(ahead);
  let x = cross(up, z);
  if (Math.hypot(...x) < 1e-6) x = cross([0, 0, 1], z);
  x = normalize(x);
  const y = cross(z, x);
  return [x[0], y[0], z[0], origin[0], x[1], y[1], z[1], origin[1], x[2], y[2], z[2], origin[2]];
}

/** Flat band of the given width along 3D points, lying in the surface with the given normals. */
export function ribbon(mb, material, points, normals, width, opts = {}) {
  const P = [];
  const N = [];
  points.forEach((p, i) => {
    const t = normalize(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]));
    const side = normalize(cross(normals[i], t));
    P.push([add(p, scale(side, -width / 2)), add(p, scale(side, width / 2))]);
    N.push([normals[i], normals[i]]);
  });
  return emitGrid(mb, material, P, N, opts);
}

// --- solids ----------------------------------------------------------------------------------------------------------

const centroid = (ring) => scale(ring.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / ring.length);

/**
 * Skin over closed rings of equal length (first point not repeated). The outside is found automatically.
 * @param {{caps?: 'none' | 'start' | 'end' | 'both', color?: number, ao?: any, tint?: any}} [opts]
 */
export function loft(mb, material, rings, { caps = 'none', ...opts } = {}) {
  const P = rings.map((r) => [...r, r[0]]);
  let N = gridNormals(P, { closeCols: true });
  let outward = 0;
  rings.forEach((r, i) => {
    const c = centroid(r);
    r.forEach((p, j) => (outward += dot(N[i][j], sub(p, c))));
  });
  const flip = outward < 0;
  if (flip) N = N.map((row) => row.map((n) => scale(n, -1)));
  emitGrid(mb, material, P, N, { ...opts, flip });
  const cap = (ring, next) => {
    const out = sub(centroid(ring), centroid(next));
    const n = cross(sub(ring[1], ring[0]), sub(ring[2], ring[0]));
    const corners = dot(n, out) >= 0 ? ring : ring.slice().reverse();
    const ao = typeof opts.ao === 'number' ? opts.ao : 1;
    mb.face(material, corners, { color: opts.color, ao });
  };
  if (caps === 'start' || caps === 'both') cap(rings[0], rings[1]);
  if (caps === 'end' || caps === 'both') cap(rings[rings.length - 1], rings[rings.length - 2]);
  return mb;
}

/** Points of an ellipse-like ring around `c`, spanned by vectors a and b; power 2 is an ellipse, more is boxier. */
export function ringAround(c, a, b, n, power = 2) {
  return Array.from({ length: n }, (_, k) => {
    const w = (k / n) * 2 * PI;
    const cs = Math.cos(w);
    const sn = Math.sin(w);
    const f = (v) => Math.sign(v) * Math.abs(v) ** (2 / power);
    return add(c, add(scale(a, f(cs)), scale(b, f(sn))));
  });
}

/**
 * Box with rounded edges and corners.
 * @param {{seg?: number, color?: number, ao?: number, aoBottom?: number, warp?: (p: V3) => V3}} [opts]
 *   seg: facets per rounding; warp: moves the finished points (small deformations only)
 */
export function roundedBox(mb, material, x0, y0, z0, x1, y1, z1, r, { seg = 1, color = 0xffffff, ao = 1, aoBottom = ao, warp = null } = {}) {
  const q = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2);
  const cx = [x1 - q, x0 + q];
  const cz = [z1 - q, z0 + q];
  const corners = [[cx[0], cz[0], 0], [cx[0], cz[1], 1], [cx[1], cz[1], 2], [cx[1], cz[0], 3]];
  const ring = [];
  for (const [x, z, k] of corners) for (let i = 0; i <= seg; i++) ring.push([x, z, (1 - k) * (PI / 2) - (i / seg) * (PI / 2)]);
  ring.push(ring[0]);
  const levels = [];
  for (let i = 0; i <= seg; i++) levels.push([y0 + q, -PI / 2 + (i / seg) * (PI / 2)]);
  for (let i = 0; i <= seg; i++) levels.push([y1 - q, (i / seg) * (PI / 2)]);
  const P = [];
  const N = [];
  for (const [y, phi] of levels) {
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const n = ring.map(([, , w]) => [c * Math.cos(w), s, c * Math.sin(w)]);
    N.push(n);
    P.push(ring.map(([x, z], j) => [x + q * n[j][0], y + q * n[j][1], z + q * n[j][2]]).map((p) => (warp ? warp(p) : p)));
  }
  const shade = aoBottom === ao ? ao : (i) => (i <= seg ? aoBottom : ao);
  const n0 = cross(sub(P[seg + 1][0], P[seg][0]), sub(P[seg][seg + 1], P[seg][0]));
  const flip = dot(n0, N[seg][0]) < 0;
  emitGrid(mb, material, P, N, { color, ao: shade, flip });
  const top = corners.map((_, k) => P[P.length - 1][k * (seg + 1)]);
  const bottom = corners.map((_, k) => P[0][k * (seg + 1)]);
  const up = cross(sub(top[1], top[0]), sub(top[3], top[0]))[1] > 0;
  mb.face(material, up ? top : top.slice().reverse(), { color, ao });
  mb.face(material, up ? bottom.slice().reverse() : bottom, { color, ao: aoBottom });
  return mb;
}

/** The same path with a short bevel at every sharp corner, where a tube would pinch or twist. */
function eased(points, r) {
  return points.flatMap((p, i) => {
    if (i === 0 || i === points.length - 1) return [p];
    const [a, b] = [sub(points[i - 1], p), sub(points[i + 1], p)];
    const [l, m] = [Math.hypot(...a), Math.hypot(...b)];
    if (dot(a, b) < -0.75 * l * m) return [p];
    return [add(p, scale(a, Math.min(2 * r, l * 0.45) / l)), add(p, scale(b, Math.min(2 * r, m * 0.45) / m))];
  });
}

/** Bent round bar; `curve`: pieces per span of a smooth curve through the points, 0 for straight pieces. Thin bars get fewer sides. */
export function pipe(mb, material, points, r, { segs = 6, curve = 0, ...opts } = {}) {
  const path = curve ? bend(points, curve) : segs > 3 && !Array.isArray(r) ? eased(points, r) : points;
  const thick = Array.isArray(r) ? Math.max(...r) : r;
  return mb.tube(material, path, r, Math.min(segs, thick < 0.0075 ? 4 : thick < 0.0126 ? 5 : segs), opts);
}

/** Turned part along +x around (y, z): profile of [radius, x], outside to the right when x grows. */
export function turnedX(mb, material, [x, y, z], prof, segs, opts = {}) {
  return mb.within(multiply(translation(x, y, z), rotationZ(-PI / 2)), () => mb.lathe(material, prof, segs, opts));
}

/** Turned part along +z around (x, y): profile of [radius, z]. */
export function turnedZ(mb, material, [x, y, z], prof, segs, opts = {}) {
  return mb.within(multiply(translation(x, y, z), rotationX(PI / 2)), () => mb.lathe(material, prof, segs, opts));
}

/** Turned part along any direction. */
export function turned(mb, material, origin, axis, prof, segs, opts = {}) {
  const y = normalize(axis);
  const x = normalize(Math.abs(y[1]) < 0.9 ? cross(y, [0, 1, 0]) : cross(y, [0, 0, 1]));
  const z = cross(x, y);
  const m = [x[0], y[0], z[0], origin[0], x[1], y[1], z[1], origin[1], x[2], y[2], z[2], origin[2]];
  return mb.within(m, () => mb.lathe(material, prof, segs, opts));
}

export function ellipsoid(mb, material, c, [rx, ry, rz], segs, bands, { from = -PI / 2, to = PI / 2, ...opts } = {}) {
  const prof = steps(from, to, bands).map((a) => [Math.max(0, Math.cos(a)), Math.sin(a)]);
  return mb.within([rx, 0, 0, c[0], 0, ry, 0, c[1], 0, 0, rz, c[2]], () => mb.lathe(material, prof, segs, { smooth: true, ...opts }));
}

const SIDEWAYS = Object.freeze([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0]); // local (x, y, z) = (z, x, y) of the vehicle

/** Side profile, a counter-clockwise ring of [z, y], extruded from x0 to x1. */
export function extrudeX(mb, material, ring, x0, x1, opts = {}) {
  return mb.within(SIDEWAYS, () => mb.prism(material, ring, x0, x1, { caps: 'both', ...opts }));
}

/** Pressed cover: a counter-clockwise side outline [z, y] raised from x0 to x1 with a soft shoulder; open at x0. */
export function pressed(mb, material, ring, x0, x1, bevel, opts = {}) {
  const at = (loop, x) => loop.map(([z, y]) => [x, y, z]);
  const inner = offsetLoop(ring, -bevel);
  const out = Math.sign(x1 - x0);
  const shoulder = x1 - out * Math.min(bevel * 0.7, Math.abs(x1 - x0) * 0.8);
  loft(mb, material, [at(ring, x0), at(ring, shoulder), at(inner, x1)], opts);
  return mb.within(SIDEWAYS, () => mb.cap(material, [inner], x1, { up: out > 0, color: opts.color, ao: typeof opts.ao === 'number' ? opts.ao : 1 }));
}

/**
 * Curved mudguard over a wheel, both sides visible.
 * @param {V3} c wheel centre
 * @param {number} a0 @param {number} a1 angles from straight ahead (0) over the top (90 degrees) to the back (180)
 * @param {{width: number, crown?: number, drop?: number, segs?: number, across?: number, color?: number}} opts
 *   crown: height of the middle over the edges; drop: extra turn-down at the edges; hem: false leaves out the edge between the two sides, for further off
 */
export function mudguard(mb, material, c, r, a0, a1, { width, crown = 0.012, drop = 0.012, segs = 12, across = 4, color, inside = 0x3a3a3a, ao = 1, hem }) {
  const sheet = new Sheet(
    (u, v) => {
      const a = lerp(a0, a1, u);
      const k = 2 * v - 1;
      const rr = r + crown * (1 - k * k) - drop * Math.max(0, Math.abs(k) - 0.72) * 3.5;
      return [c[0] + (k * width) / 2, c[1] + rr * Math.sin(a), c[2] + rr * Math.cos(a)];
    },
    { flip: a1 > a0 },
  );
  return sheet.grid(mb, material, steps(0, 1, segs), steps(0, 1, across), { color, ao, back: { material: material === 'plastic' ? material : 'metal_painted', color: inside, depth: hem === false ? 0.001 : 0.003, ao: 0.45, hem } });
}

// --- wheels ----------------------------------------------------------------------------------------------------------

const TYRE = 0xffffff;

/** Tyre cross-section as [radius, x], from the inner bead over the tread to the outer bead. */
function tyreSection(r, w, rim, detail, plain = false) {
  const h = r - rim;
  if (detail >= 2) {
    const half = [[rim, 0.4 * w], [rim + 0.55 * h, 0.5 * w], [r - 0.08 * h, 0.4 * w], [r, 0.18 * w]].filter((_, i) => (r - rim > 0.08 && !plain) || i !== 2);
    return [...half.map(([a, b]) => [a, -b]), ...half.slice().reverse()];
  }
  return [[rim, -0.42 * w], [r, -0.36 * w], [r, 0.36 * w], [rim, 0.42 * w]];
}

/**
 * Wheel around the x axis, centred on the origin of the current transform.
 * @param {object} s
 * @param {number} s.r tyre radius @param {number} s.w tyre width @param {number} s.rim rim radius
 * @param {'spoked' | 'steel' | 'cast' | 'mag'} s.kind mag: cast wheel that one can look through @param {number} [s.spokes] wire count, or arms of a cast wheel
 * @param {number} [s.hub] hub radius @param {number} [s.hubWidth]
 * @param {number} [s.rimColor] @param {boolean} [s.oneSided] only the +x side can be seen
 * @param {number} [s.round] pieces round the tyre at level 0
 */
export function wheel(mb, s, lod) {
  const { r, w, rim, kind, hub = 0.03, hubWidth = w * 1.2, spokes = 32, rimColor = 0xc9ccce, oneSided = false, round = r > 0.27 ? 24 : 18, far = 8 } = s;
  const open = kind === 'spoked' || kind === 'mag';
  const segs = lod === 0 ? round : lod === 1 ? 10 : far;
  if (lod === 2) {
    const x = w * 0.42;
    if (open) return turnedX(mb, 'rubber', [0, 0, 0], [[rim * 0.95, 0], [r, -x], [r, x], [rim * 0.95, 0]], segs, { color: TYRE });
    // Closed: the sides have the mean colour of tyre and rim.
    turnedX(mb, 'rubber', [0, 0, 0], [[r, -x], [r, x]], segs, { color: TYRE });
    for (const s of [1, -1]) {
      const ring = arc(0, 0, r, -PI / 2, 1.5 * PI - (2 * PI) / segs, segs - 1).map(([z, y]) => [s * x, y, z]);
      mb.face('metal_painted', s > 0 ? ring.reverse() : ring, { color: s < 0 && oneSided ? 0x2c2a28 : 0x5d5953 });
    }
    return mb;
  }
  const section = tyreSection(r, w, rim, lod === 0 ? 2 : 1, oneSided);
  turnedX(mb, 'rubber', [0, 0, 0], section, segs, { smooth: lod === 0, color: TYRE });
  const bead = section[section.length - 1][1];

  if (kind === 'spoked') {
    const depth = Math.min(0.012, rim * 0.05);
    // Rim: seen from the hub side (inner face) and from the tyre side edges. It shares its edge with the bead of the tyre.
    turnedX(mb, 'metal_bare', [0, 0, 0], [[rim, bead], [rim - depth, 0.22 * w], [rim - depth, -0.22 * w], [rim, -bead]], segs, { color: rimColor });
    const hw = hubWidth / 2;
    const hubShape = lod === 0
      ? [[0, -hw], [hub * 0.45, -hw], [hub * 0.5, -hw * 0.8], [hub, -hw * 0.68], [hub * 0.6, -hw * 0.5], [hub * 0.6, hw * 0.5], [hub, hw * 0.68], [hub * 0.5, hw * 0.8], [hub * 0.45, hw], [0, hw]]
      : [[0, -hw], [hub * 0.7, -hw * 0.8], [hub * 0.7, hw * 0.8], [0, hw]];
    turnedX(mb, 'metal_bare', [0, 0, 0], hubShape, lod === 0 ? 8 : 6, { color: 0xb9bcbe });
    const count = lod === 0 ? spokes : 10;
    const thick = lod === 0 ? 0.0014 : 0.0035;
    for (let k = 0; k < count; k++) {
      const side = k % 2 ? 1 : -1;
      const base = (Math.floor(k / 2) / (count / 2)) * 2 * PI + (side > 0 ? (2 * PI) / count : 0);
      const lace = lod === 0 ? (Math.floor(k / 2) % 2 ? 1 : -1) * 1.05 : 0; // crossed lacing
      const a = base + lace;
      const p = [side * hw * 0.68, hub * 0.95 * Math.sin(a), hub * 0.95 * Math.cos(a)];
      const q = [side * w * 0.05, (rim - depth) * Math.sin(base), (rim - depth) * Math.cos(base)];
      mb.tube('metal_bare', [p, q], thick, 3, { color: 0xd4d7d9 });
    }
    return mb;
  }

  if (kind === 'mag') {
    // Cast wheel of a two-wheeler: one looks through between the arms.
    const [n, arms] = [lod === 0 ? 10 : 6, spokes];
    const lip = lod === 0 ? [[rim, -bead], [rim - 0.013, -0.3 * w], [rim - 0.013, 0.3 * w], [rim, bead]] : [[rim, -bead], [rim - 0.018, 0], [rim, bead]];
    turnedX(mb, 'metal_painted', [0, 0, 0], lip.reverse(), segs, { color: rimColor, smooth: lod === 0 });
    const hw = hubWidth / 2;
    turnedX(mb, 'metal_painted', [0, 0, 0], lod === 0 ? [[0, -hw * 0.92], [hub * 0.8, -hw * 0.9], [hub, -hw * 0.6], [hub, hw * 0.6], [hub * 0.8, hw * 0.9], [0, hw * 0.92]] : [[0, -hw], [hub, -hw * 0.6], [hub, hw * 0.6], [0, hw]], n, { color: rimColor });
    if (lod === 0) turnedX(mb, 'metal_bare', [0, 0, 0], [[0, -hw * 1.1], [0.011, -hw * 1.1], [0.011, hw * 1.1], [0, hw * 1.1]], 6, { color: 0xb9bcbe });
    for (let k = 0; k < arms; k++) {
      const a = (k / arms) * 2 * PI;
      const across = [0, Math.cos(a), -Math.sin(a)];
      const ring = (q, half, x) => [[x, half], [x, -half], [-x, -half], [-x, half]].map(([u, t]) => add([u, Math.sin(a) * q, Math.cos(a) * q], scale(across, t)));
      loft(mb, 'metal_painted', [ring(hub * 0.8, rim * 0.085, hw * 0.5), ring(rim - 0.012, rim * 0.05, 0.22 * w)], { color: rimColor });
    }
    return mb;
  }

  const face = 0.36 * w; // how far out the rim edge sits
  const tint = rimColor;
  const mat = kind === 'steel' ? 'metal_painted' : 'metal_bare';
  if (lod === 1) {
    // The disc starts at the bead of the tyre, so that no gap shows between them.
    turnedX(mb, mat, [0, 0, 0], [[rim, 0.42 * w], [rim * 0.55, face * 0.55], [0, face * 0.75]], segs, { color: tint, ao: 0.85 });
    turnedX(mb, mat, [0, 0, 0], oneSided ? [[0, -face * 0.6], [rim, -0.42 * w]] : [[0, -face * 0.75], [rim * 0.55, -face * 0.55], [rim, -0.42 * w]], oneSided ? 6 : segs, { color: oneSided ? 0x5a5048 : tint, ao: oneSided ? 0.5 : 0.85 });
    return mb;
  }
  const draw = () => {
    if (kind === 'steel') {
      // Pressed steel disc: lip, well, dished centre with a ring of holes, hub cap.
      turnedX(mb, mat, [0, 0, 0], [[rim + 0.002, 0.398 * w], [rim - 0.01, face + 0.004], [rim * 0.8, face * 0.32], [rim * 0.6, face * 0.64], [rim * 0.34, face * 0.6]], segs, { color: tint, smooth: true, aosAlong: [1, 1, 0.55, 0.95, 0.8] });
      turnedX(mb, 'metal_bare', [0, 0, 0], [[rim * 0.36, face * 0.55], [rim * 0.27, face * 0.8], [0, face * 0.88]], 10, { smooth: true, color: 0xd8dadc });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * 2 * PI;
        const rr = rim * 0.71;
        const c = [face * 0.47, rr * Math.sin(a), rr * Math.cos(a)];
        turned(mb, 'interior_dark', c, [1, -0.6 * Math.sin(a), -0.6 * Math.cos(a)], [[rim * 0.09, 0], [0, 0.0015]], 6, { color: 0x555555 });
      }
      return;
    }
    // Cast wheel: rim barrel, arms, hub.
    turnedX(mb, mat, [0, 0, 0], [[rim + 0.002, 0.398 * w], [rim - 0.012, face + 0.003], [rim - 0.022, face * 0.5], [rim - 0.03, -face * 0.2]], segs, { color: tint, smooth: true, aosAlong: [1, 1, 0.7, 0.35] });
    turnedX(mb, 'interior_dark', [0, 0, 0], [[rim - 0.026, -face * 0.12], [0, -face * 0.08]], segs, { color: 0x666666, ao: 0.4 });
    const inner = Math.max(hub, rim * 0.24);
    for (let k = 0; k < spokes; k++) {
      const a = (k / spokes) * 2 * PI;
      const across = [0, Math.cos(a), -Math.sin(a)];
      const ring = (q, hw, x1, x0) => [[x1, hw], [x1, -hw], [x0, -hw], [x0, hw]].map(([x, t]) => add([x, Math.sin(a) * q, Math.cos(a) * q], scale(across, t)));
      loft(mb, mat, [ring(inner * 0.7, inner * 0.42, face * 0.72, face * 0.2), ring((rim + inner) / 2, inner * 0.3, face * 0.66, face * 0.2), ring(rim - 0.018, inner * 0.46, face * 0.8, face * 0.2)], { color: tint, ao: 0.95 });
    }
    turnedX(mb, mat, [0, 0, 0], [[inner, face * 0.3], [inner * 0.95, face * 0.72], [inner * 0.5, face * 0.86], [0, face * 0.86]], 14, { color: tint, smooth: true });
  };
  if (oneSided) {
    draw();
    turnedX(mb, 'metal_painted', [0, 0, 0], [[0, -face * 0.5], [rim + 0.012, -face]], segs, { color: 0x5a5048, ao: 0.5 });
  } else both(mb, draw);
  return mb;
}

// --- rigs ------------------------------------------------------------------------------------------------------------

/**
 * @typedef {object} RigNode a part that moves relative to its parent
 * @property {string} name
 * @property {number} parent index into nodes, -1 for the body
 * @property {V3} pivot  turning point in the frame of the parent (its own pivot, or the vehicle origin for the body)
 * @property {V3} axis   unit axis in the frame of the parent
 * @property {string} drive  which quantity turns it: 'steer', 'front', 'rear' or 'crank'
 * @property {number} ratio  angle = ratio * quantity
 * @property {(state: Record<string, number>) => number[]} [solve] replaces axis and ratio for parts that follow a linkage
 * @property {import('../shared/mesh_builder.js').MeshPart[]} parts modelled around the pivot
 *
 * @typedef {{name: string, lod: number, body: import('../shared/mesh_builder.js').MeshPart[], nodes: RigNode[]}} Rig
 */

/** Collects the still body and the moving parts of one vehicle. Geometry is always given in vehicle coordinates. */
export class RigBuilder {
  constructor(name, lod) {
    this.name = name;
    this.lod = lod;
    this.body = new MeshBuilder();
    this.nodes = [];
  }

  /**
   * @param {string} name
   * @param {{pivot: V3, axis?: V3, drive?: string, ratio?: number, parent?: string | null, solve?: (state: any) => number[]}} def
   *   pivot in VEHICLE coordinates
   * @returns {MeshBuilder} accepts vehicle coordinates
   */
  node(name, { pivot, axis = [1, 0, 0], drive = '', ratio = 1, parent = null, solve }) {
    if (this.lod === 2) return this.body; // nothing moves visibly at this distance
    const p = parent === null ? -1 : this.nodes.findIndex((n) => n.name === parent);
    if (parent !== null && p < 0) throw new Error(`unknown parent ${parent}`);
    const mb = new MeshBuilder();
    mb.push(translation(-pivot[0], -pivot[1], -pivot[2]));
    this.nodes.push({ name, parent: p, world: pivot, axis: normalize(axis), drive, ratio, solve, mb });
    return mb;
  }

  /** @returns {Rig} */
  build() {
    const nodes = this.nodes.map(({ name, parent, world, axis, drive, ratio, solve, mb }) => {
      mb.pop();
      const base = parent < 0 ? [0, 0, 0] : this.nodes[parent].world;
      return { name, parent, pivot: sub(world, base), axis, drive, ratio, ...(solve && { solve }), parts: mb.build() };
    });
    return { name: this.name, lod: this.lod, body: this.body.build(), nodes };
  }
}

/** Rotation by `angle` about a unit axis through the origin, as a row-major 3x4 matrix. */
export function rotationAbout([x, y, z], angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0];
}

/**
 * Matrices of all nodes in the vehicle frame.
 * @param {Rig} rig
 * @param {Record<string, number>} state radians by drive name; missing ones count as 0
 * @returns {number[][]} row-major 3x4, one per node
 */
export function poseRig(rig, state = {}) {
  const out = [];
  for (const n of rig.nodes) {
    const local = multiply(translation(...n.pivot), n.solve ? n.solve(state) : rotationAbout(n.axis, n.ratio * (state[n.drive] ?? 0)));
    out.push(n.parent < 0 ? local : multiply(out[n.parent], local));
  }
  return out;
}

/** The whole rig as one set of parts, posed. */
export function mergeRig(rig, state = {}, into = new MeshBuilder()) {
  into.append(rig.body);
  poseRig(rig, state).forEach((m, i) => into.append(rig.nodes[i].parts, m));
  return into;
}
