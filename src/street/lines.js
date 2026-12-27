// Streets, walking lines and areas of the whole town on a grid, to ask how far something is from them or whether it is inside.

import { pointInPolygon } from '../shared/polygon.js';

const CELL = 12;
const cellKey = (i, j) => (i + 4096) * 8192 + j + 4096;

/** Straight pieces of many lines, found by place. */
export class Pieces {
  constructor() {
    /** @type {Map<number, any[]>} */
    this.cells = new Map();
  }

  /** @param {Array<[number, number]>} line @param {number} half room the line takes to either side @param {any} owner */
  add(line, half, owner) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      const piece = { a, b, half, owner };
      const [x0, x1] = [Math.min(a[0], b[0]) - half, Math.max(a[0], b[0]) + half];
      const [z0, z1] = [Math.min(a[1], b[1]) - half, Math.max(a[1], b[1]) + half];
      for (let c = Math.floor(x0 / CELL); c <= Math.floor(x1 / CELL); c++) {
        for (let d = Math.floor(z0 / CELL); d <= Math.floor(z1 / CELL); d++) {
          const key = cellKey(c, d);
          const list = this.cells.get(key);
          if (list) list.push(piece);
          else this.cells.set(key, [piece]);
        }
      }
    }
  }

  /** Every piece whose room may come within `reach` of the point. */
  near(x, z, reach) {
    const found = new Set();
    for (let c = Math.floor((x - reach) / CELL); c <= Math.floor((x + reach) / CELL); c++) {
      for (let d = Math.floor((z - reach) / CELL); d <= Math.floor((z + reach) / CELL); d++) {
        for (const p of this.cells.get(cellKey(c, d)) ?? []) found.add(p);
      }
    }
    return found;
  }

  /** Distance from a point to the edge of the nearest line, negative inside its room, at most `reach`. */
  distance(x, z, reach) {
    let best = reach;
    const [d0, d1] = [Math.floor((z - reach) / CELL), Math.floor((z + reach) / CELL)];
    for (let c = Math.floor((x - reach) / CELL), c1 = Math.floor((x + reach) / CELL); c <= c1; c++) {
      for (let d = d0; d <= d1; d++) {
        const list = this.cells.get(cellKey(c, d));
        if (!list) continue;
        for (const { a, b, half } of list) {
          const [ux, uz] = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)));
          const [ex, ez] = [a[0] + ux * t - x, a[1] + uz * t - z];
          const far = best + half;
          if (far > 0 && ex * ex + ez * ez < far * far) best = Math.sqrt(ex * ex + ez * ez) - half;
        }
      }
    }
    return best;
  }

  /** The piece whose room a point is in, or the one closest to it if it is not farther away than a hand. */
  nearest(x, z) {
    let [best, piece] = [Infinity, null];
    for (const p of this.near(x, z, 0.1)) {
      const d = Math.sqrt(square(x, z, p.a, p.b)) - p.half;
      if (d < best) [best, piece] = [d, p];
    }
    return piece;
  }

  /** The same for the outline of something with corners. */
  clearOf(ring, reach) {
    let [x, z, size, best] = [0, 0, 0, reach];
    for (const p of ring) { x += p[0] / ring.length; z += p[1] / ring.length; }
    for (const p of ring) size = Math.max(size, Math.hypot(p[0] - x, p[1] - z));
    const far = reach + size;
    const [d0, d1] = [Math.floor((z - far) / CELL), Math.floor((z + far) / CELL)];
    for (let c = Math.floor((x - far) / CELL), c1 = Math.floor((x + far) / CELL); c <= c1; c++) {
      for (let d = d0; d <= d1; d++) {
        const list = this.cells.get(cellKey(c, d));
        if (!list) continue;
        for (const { a, b, half } of list) {
          const near = best + size + half;
          if (near <= 0 || square(x, z, a, b) >= near * near) continue;
          for (let i = 0; i < ring.length; i++) best = Math.min(best, segmentDistance(ring[i], ring[(i + 1) % ring.length], a, b) - half);
        }
      }
    }
    return best;
  }
}

/** Areas with long outlines. A cell through which no outline runs is looked at only if no such cell beside it is known. */
export class Region {
  /** @param {Array<Array<Array<[number, number]>>>} polygons each [outer, ...holes] */
  constructor(polygons) {
    this.polygons = polygons;
    this.outline = new Pieces();
    for (const rings of polygons) for (const ring of rings) this.outline.add([...ring, ring[0]], 0, null);
    /** @type {Map<number, boolean>} */
    this.known = new Map();
  }

  has(x, z) {
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const key = cellKey(i, j);
    if (this.outline.cells.has(key)) return this.#look(x, z);
    const { known } = this;
    let inside = known.get(key);
    if (inside === undefined) {
      inside = known.get(cellKey(i - 1, j)) ?? known.get(cellKey(i + 1, j)) ?? known.get(cellKey(i, j - 1)) ?? known.get(cellKey(i, j + 1)) ?? this.#look(x, z);
      known.set(key, inside);
    }
    return inside;
  }

  /** Is a point inside or closer than `reach` to the area? */
  near(x, z, reach) {
    return this.has(x, z) || this.outline.distance(x, z, reach) < reach;
  }

  /** Does a straight piece touch the area anywhere? */
  crosses(a, b) {
    if (this.has(...a)) return true;
    const half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
    for (const p of this.outline.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, half)) if (segmentDistance(a, b, p.a, p.b) < 0.02) return true;
    return false;
  }

  #look(x, z) {
    return this.polygons.some((rings) => pointInPolygon(x, z, rings));
  }
}

/** Square of the distance from a point to a straight piece. */
export function square(x, z, a, b) {
  const [ux, uz] = [b[0] - a[0], b[1] - a[1]];
  const l = ux * ux + uz * uz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / l)) : 0;
  const [ex, ez] = [a[0] + ux * t - x, a[1] + uz * t - z];
  return ex * ex + ez * ez;
}

const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
/** Distance between two straight pieces, 0 where they cross. */
export function segmentDistance(a, b, c, d) {
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.sqrt(Math.min(square(a[0], a[1], c, d), square(b[0], b[1], c, d), square(c[0], c[1], a, b), square(d[0], d[1], a, b)));
}

/** Is this piece of a street part of Grand Road (Bada Danda)? Pieces without a name are marked in roads.json. */
export const isGrandRoad = (seg) => seg.street === 'grand-road' || seg.name?.en === 'Grand Road';
/** The side of Grand Road on which something stands that looks towards the street: 1 for the south-eastern one, 0 for the other. */
export const sideOf = (yaw) => (Math.sin(yaw) + Math.cos(yaw) > 0 ? 0 : 1);

const walks = new WeakMap();
/** Walking lines of graph.json. @returns {Pieces} */
export function walkingLines(graph, roads) {
  let pieces = walks.get(graph);
  if (!pieces) {
    walks.set(graph, (pieces = new Pieces()));
    const lines = new Map(roads.segments.map((s) => [s.id, s.line]));
    for (const e of graph.edges) pieces.add(e.line ?? lines.get(e.seg) ?? [], 0, e.id);
  }
  return pieces;
}

const ways = new WeakMap();
/** Carriageways of streets on which vehicles drive, half as wide as the street to either side of its line. @returns {Pieces} */
export function carriageways(roads) {
  let pieces = ways.get(roads);
  if (!pieces) {
    ways.set(roads, (pieces = new Pieces()));
    for (const s of roads.segments) if (s.motor && !s.steps) pieces.add(s.line, s.width / 2, s.id);
  }
  return pieces;
}
