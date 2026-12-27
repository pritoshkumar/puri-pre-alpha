// The outline of a surface, and where its edges lie when stones are set along them.

import { CUT, loopArea } from './regions.js';

/** Edges of one loop with their directions, and the geometry of its corners. */
export class Outline {
  constructor(loop, beyond) {
    this.loop = loop;
    this.beyond = beyond;
    const n = loop.length / 3;
    this.count = n;
    this.ux = new Float64Array(n);
    this.uz = new Float64Array(n);
    this.len = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const dx = loop[j * 3] - loop[i * 3];
      const dz = loop[j * 3 + 1] - loop[i * 3 + 1];
      const l = Math.hypot(dx, dz) || 1e-9;
      this.ux[i] = dx / l;
      this.uz[i] = dz / l;
      this.len[i] = l;
    }
  }

  tag(i) {
    return this.loop[i * 3 + 2];
  }

  x(i) {
    return this.loop[(i % this.count) * 3];
  }

  z(i) {
    return this.loop[(i % this.count) * 3 + 1];
  }

  has(tag) {
    for (let i = 2; i < this.loop.length; i += 3) if (this.loop[i] === tag) return true;
    return false;
  }

  /**
   * Inward displacement of the vertex between edges e and e + 1 when they move inwards by d and f:
   * the crossing of the two moved lines. `own` tells which of the two edges asks: where they are nearly in line and move by
   * different widths there is no crossing but a step, square to both.
   */
  corner(e, d, f, own, out) {
    const g = (e + 1) % this.count;
    const [nx, nz] = [-this.uz[e], this.ux[e]];
    const [mx, mz] = [-this.uz[g], this.ux[g]];
    const det = nx * mz - nz * mx;
    const dot = nx * mx + nz * mz;
    if (d === f && dot > 0) { // the same crossing, also where the edges are nearly in line
      out[0] = ((nx + mx) * d) / (1 + dot);
      out[1] = ((nz + mz) * d) / (1 + dot);
    } else if (Math.abs(det) > 0.12) {
      out[0] = (d * mz - f * nz) / det;
      out[1] = (nx * f - mx * d) / det;
      const l = Math.hypot(out[0], out[1]);
      const most = 2.5 * Math.max(d, f);
      if (l > most) {
        out[0] *= most / l;
        out[1] *= most / l;
      }
    } else if (dot > 0) {
      const share = (own === 0 ? d : f) / Math.hypot(nx + mx, nz + mz);
      out[0] = (nx + mx) * share;
      out[1] = (nz + mz) * share;
    } else {
      out[0] = own === 0 ? nx * d : mx * f;
      out[1] = own === 0 ? nz * d : mz * f;
    }
    return out;
  }
}

/**
 * Where an edge lies after every edge of its outline has moved inwards. One that is shorter than the corner it stands in is
 * `gone`: both ends are the point at which its neighbours meet.
 * @typedef {{from: number[], to: number[], gone: boolean}} Line
 */

const c0 = [0, 0];
const c1 = [0, 0];

/**
 * @param {Outline} o
 * @param {number[]} w width per edge
 * @param {Set<number>} [bad] gets the edges at which there is no room
 * @returns {Line[] | null} null when there is no room
 */
export function moveIn(o, w, bad = new Set()) {
  const n = o.count;
  const lines = Array.from({ length: n }, (_, i) => {
    const before = (i + n - 1) % n;
    o.corner(before, w[before], w[i], 1, c0);
    o.corner(i, w[i], w[(i + 1) % n], 0, c1);
    return { from: [o.x(i) + c0[0], o.z(i) + c0[1]], to: [o.x(i + 1) + c1[0], o.z(i + 1) + c1[1]], gone: false };
  });
  const turned = ({ from, to, gone }, i) => !gone && (to[0] - from[0]) * o.ux[i] + (to[1] - from[1]) * o.uz[i] < 1e-3;
  for (let left = n, i = lines.findIndex(turned); i >= 0; i = lines.findIndex(turned)) {
    lines[i].gone = true;
    let [a, b] = [i, i];
    do a = (a + n - 1) % n; while (lines[a].gone && a !== i);
    do b = (b + 1) % n; while (lines[b].gone && b !== i);
    const at = --left < 3 ? null : meet(o, w, a, b, lines);
    if (!at || Math.hypot(at[0] - o.x(i), at[1] - o.z(i)) > 4 * Math.max(w[a], w[b]) + o.len[i]) {
      for (let k = a; bad.add(k), k !== b; k = (k + 1) % n);
      return null;
    }
    lines[a].to = at;
    lines[b].from = at;
    for (let k = (a + 1) % n; k !== b; k = (k + 1) % n) lines[k].from = lines[k].to = at;
  }
  return lines;
}

/** Crossing of the moved lines of edges a and b. */
function meet(o, w, a, b, lines) {
  const [ax, az, bx, bz] = [-o.uz[a], o.ux[a], -o.uz[b], o.ux[b]];
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 0.02) return ax * bx + az * bz > 0 ? [0, 1].map((k) => (lines[a].to[k] + lines[b].from[k]) / 2) : null;
  const [p, q] = [ax * o.x(a) + az * o.z(a) + w[a], bx * o.x(b) + bz * o.z(b) + w[b]];
  return [(p * bz - q * az) / det, (q * ax - p * bx) / det];
}

/**
 * The loops of the moved lines. Between them and the outlines lie exactly the quads between the edges and their lines, so
 * nothing is lost or covered twice.
 * @param {Outline[]} outlines
 * @param {Line[][]} moved
 * @param {number[][]} widths
 * @param {Array<Set<number>>} bad gets the edges whose lines cross others or have changed sides
 * @returns {number[][] | null} null when lines cross
 */
function loopsOf(outlines, moved, widths, bad) {
  const loops = [];
  const source = []; // [outline, edge] of every edge in loops
  for (const [k, o] of outlines.entries()) {
    const w = widths[k];
    const loop = [];
    const put = ([x, z], tag, i) => {
      loop.push(x, z, tag);
      source.push([k, i]);
    };
    for (let i = 0; i < o.count; i++) {
      const { from: p, to: q, gone } = moved[k][i];
      if (gone) continue;
      const n = loop.length;
      const tag = w[i] > 0 ? CUT : o.tag(i);
      if (n === 0 || Math.abs(loop[n - 3] - p[0]) > 1e-6 || Math.abs(loop[n - 2] - p[1]) > 1e-6) put(p, tag, i);
      else {
        loop[n - 1] = tag;
        source[source.length - 1] = [k, i];
      }
      const { from: r } = moved[k][(i + 1) % o.count];
      if (Math.abs(r[0] - q[0]) > 1e-6 || Math.abs(r[1] - q[1]) > 1e-6) put(q, CUT, i);
    }
    const n = loop.length;
    if (n >= 6 && Math.abs(loop[0] - loop[n - 3]) < 1e-6 && Math.abs(loop[1] - loop[n - 2]) < 1e-6) {
      loop.length = n - 3;
      source.pop();
    }
    loops.push(loop);
  }
  const pairs = crossings(loops);
  for (const [e, f, x, z] of pairs) {
    const [[k, i], [l, j]] = [source[e], source[f]];
    bad[k].add(i);
    bad[l].add(j);
    if (k !== l) continue;
    // Beyond the crossing, in a pointed end, the lines have changed sides: there the loop runs the wrong way round.
    const n = loops[k].length / 3;
    const first = source.findIndex(([m]) => m === k);
    for (const [from, to] of [[e, f], [f, e]]) {
      const tip = [x, z, 0];
      const edges = [];
      for (let q = from; q !== to;) {
        q = first + ((q - first + 1) % n);
        tip.push(loops[k][(q - first) * 3], loops[k][(q - first) * 3 + 1], 0);
        if (q !== to) edges.push(q);
      }
      if (loopArea(tip) * loopArea(outlines[k].loop) < 0) for (const q of edges) bad[k].add(source[q][1]);
    }
  }
  return pairs.length ? null : loops;
}

/**
 * Where edges of these loops cross.
 * @returns {number[][]} [edge, edge, x, z], edges counted through all loops
 */
function crossings(loops) {
  const e = [];
  for (const l of loops) {
    for (let i = 0; i < l.length; i += 3) {
      const j = (i + 3) % l.length;
      e.push([l[i], l[i + 1], l[j], l[j + 1], Math.min(l[i], l[j]), Math.max(l[i], l[j]), Math.min(l[i + 1], l[j + 1]), Math.max(l[i + 1], l[j + 1]), e.length]);
    }
  }
  e.sort((p, q) => p[4] - q[4]);
  const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const pairs = [];
  for (let i = 0; i < e.length; i++) {
    const p = e[i];
    for (let j = i + 1; j < e.length && e[j][4] < p[5]; j++) {
      const q = e[j];
      if (q[6] >= p[7] || q[7] <= p[6]) continue;
      const [a, b] = [side(p[0], p[1], p[2], p[3], q[0], q[1]), side(p[0], p[1], p[2], p[3], q[2], q[3])];
      if (a * b < -1e-12 && side(q[0], q[1], q[2], q[3], p[0], p[1]) * side(q[0], q[1], q[2], q[3], p[2], p[3]) < -1e-12) {
        const t = a / (a - b);
        pairs.push([p[8], q[8], q[0] + (q[2] - q[0]) * t, q[1] + (q[3] - q[1]) * t]);
      }
    }
  }
  return pairs;
}

const PIECE = 2.5; // m: an edge along which there is no room is divided until its parts are this short...
const LEAST = 0.03; // m: ...and stones along such a part become narrower, down to this width
const TRIES = 16;

/**
 * Stones along the edges of a surface, as wide as asked for wherever there is room for them.
 * @param {Outline[]} outlines
 * @param {(o: Outline, i: number) => number} widthOf
 * @returns {{outlines: Outline[], widths: number[][], moved: Line[][], inner: number[][]} | null} the outlines with the edges
 *   that had to be divided, the width of the stones on every edge, their inner sides, and the loops inside them
 */
export function insetOf(outlines, widthOf) {
  let widths = outlines.map((o) => Array.from({ length: o.count }, (_, i) => widthOf(o, i)));
  for (let k = 0; k < TRIES; k++) {
    const bad = outlines.map(() => new Set());
    const moved = outlines.map((o, l) => moveIn(o, widths[l], bad[l]));
    const inner = moved.includes(null) ? null : loopsOf(outlines, moved, widths, bad);
    if (inner) return { outlines, widths, moved, inner };
    const next = outlines.map((o, l) => giveWay(o, widths[l], bad[l]));
    if (next.every((n) => n === null)) return null;
    widths = next.map((n, l) => n?.w ?? widths[l]);
    outlines = next.map((n, l) => n?.o ?? outlines[l]);
  }
  return null;
}

/** An outline with less stone at these edges, or null when there is none. */
function giveWay(o, w, bad) {
  const n = o.count;
  // The end of a line depends on the stones beside it.
  const near = new Set([...bad].flatMap((i) => (w[i] > 0 ? [i] : [(i + n - 1) % n, i, (i + 1) % n])).filter((i) => w[i] > 0));
  if (near.size === 0) return null;
  const [loop, beyond, widths] = [[], [], []];
  for (let i = 0; i < n; i++) {
    const parts = near.has(i) ? Math.min(4, Math.ceil(o.len[i] / PIECE)) : 1;
    const width = near.has(i) && parts === 1 ? (w[i] / 2 < LEAST ? 0 : w[i] / 2) : w[i];
    for (let k = 0; k < parts; k++) {
      loop.push(o.x(i) + (o.ux[i] * o.len[i] * k) / parts, o.z(i) + (o.uz[i] * o.len[i] * k) / parts, o.tag(i));
      beyond.push(o.beyond[i]);
      widths.push(width);
    }
  }
  return { o: new Outline(loop, beyond), w: widths };
}
