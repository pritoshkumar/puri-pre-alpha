// Conforming refinement of flat polygons. Whether an edge is halved depends on that edge alone (its end points), so the
// polygons on both sides of it, and the tiles on both sides of a tile border, always split it at the same point: no cracks
// and no T-junctions, without any communication between neighbours.

import { triangulate } from './shared.js';

const MAX_PASSES = 12;

/** Hash table from undirected edges (vertex index pairs) to one integer each; several times faster than a Map here. */
export class EdgeTable {
  constructor(capacity = 4096) {
    this.size = 0;
    this.#allocate(capacity);
  }

  #allocate(capacity) {
    this.mask = capacity - 1;
    this.lo = new Int32Array(capacity).fill(-1);
    this.hi = new Int32Array(capacity);
    this.value = new Int32Array(capacity);
  }

  /** Slot of the edge; a new edge gets `initial` as its value. Slots are only valid until the next call. */
  slot(i, j, initial) {
    if (this.size * 2 > this.mask) {
      const { lo, hi, value } = this;
      this.size = 0;
      this.#allocate(lo.length * 2);
      for (let k = 0; k < lo.length; k++) if (lo[k] >= 0) this.slot(lo[k], hi[k], value[k]);
    }
    const [a, b] = i < j ? [i, j] : [j, i];
    let k = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 0;
    k = (k ^ (k >>> 15)) & this.mask;
    while (this.lo[k] !== -1) {
      if (this.lo[k] === a && this.hi[k] === b) return k;
      k = (k + 1) & this.mask;
    }
    this.lo[k] = a;
    this.hi[k] = b;
    this.value[k] = initial;
    this.size++;
    return k;
  }
}

/**
 * @param {Array<Array<Array<[number, number]>>>} polygons each [outer, ...holes]; shared borders must share their vertices
 * @param {(x: number, z: number, onBorder: boolean) => number} target longest allowed edge around a point, in metres
 * @param {{tileSize: number, finest: number, coarsest: number, keep?: (a: number[], b: number[], c: number[]) => boolean}} opts
 *   finest and coarsest bound target(); they only save work. The point arrays handed to keep() are the same objects on
 *   every call, so callers may remember things on them.
 * @returns {{points: Array<[number, number]>, triangles: number[], areaError: number}} triangles have positive (x, z) area
 */
export function refine(polygons, target, { tileSize, finest, coarsest, keep = () => true }) {
  const points = [];
  const index = new Map();
  const vertex = (p) => {
    const key = `${p[0]},${p[1]}`;
    let i = index.get(key);
    if (i === undefined) index.set(key, (i = points.push(p) - 1));
    return i;
  };
  let triangles = [];
  let areaError = 0;
  for (const rings of polygons) {
    const flat = triangulate(rings);
    areaError = Math.max(areaError, flat.areaError);
    const ids = flat.points.map(vertex);
    for (let i = 0; i < flat.indices.length; i += 3) {
      const t = [ids[flat.indices[i]], ids[flat.indices[i + 1]], ids[flat.indices[i + 2]]];
      if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) triangles.push(...t);
    }
  }
  const onLine = (p, q, k) => p[k] === q[k] && Math.abs(p[k] / tileSize - Math.round(p[k] / tileSize)) < 1e-9;
  const isBorder = (p, q) => onLine(p, q, 0) || onLine(p, q, 1);

  const UNDECIDED = -2;
  const decided = new EdgeTable(); // edge -> midpoint vertex, or -1 when it stays whole
  const middle = (i, j) => {
    const slot = decided.slot(i, j, UNDECIDED);
    let m = decided.value[slot];
    if (m !== UNDECIDED) return m;
    const [p, q] = [points[i], points[j]];
    const c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const length = Math.hypot(p[0] - q[0], p[1] - q[1]);
    m = length > finest && (length > coarsest || length > target(c[0], c[1], isBorder(p, q))) ? points.push(c) - 1 : -1;
    decided.value[slot] = m;
    return m;
  };
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const out = [];
    let split = false;
    for (let i = 0; i < triangles.length; i += 3) {
      let [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
      if (!keep(points[a], points[b], points[c])) continue;
      let [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      const count = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (count === 0) {
        out.push(a, b, c);
        continue;
      }
      split = true;
      if (count === 3) {
        out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
        continue;
      }
      // Rotate so that the split edges are ab, or ab and bc.
      while (!(ab >= 0 && (count === 1 || bc >= 0))) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      if (count === 1) out.push(a, ab, c, ab, b, c);
      else out.push(ab, b, bc, a, ab, bc, a, bc, c);
    }
    triangles = out;
    if (!split) return { points, triangles, areaError };
  }
  throw new Error('refine: the target length asks for more than 12 halvings');
}
