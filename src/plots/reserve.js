// The room that belongs to the streets: carriageway, sidewalk and a verge on which people pass, bicycles stand and drains run.
// Front walls of plots stand on its edge. One index for the whole town, so every tile gets the same answer for a place.

import { hash32 } from '../shared/rng.js';
import { isGrandRoad } from '../street/lines.js';
import { FRONTAGE, FRONTAGE_STEP } from './frontage.js';
import { RULES } from './rules.js';

const CELL = 25;
const LEVEL = Object.freeze([0, 0]);
const key = (i, j) => (i + 2048) * 4096 + j + 2048;

/** Width of the free verge beside a street, the same along the whole of its way. */
export function vergeOf(seg) {
  const [lo, hi] = RULES.verge[seg.cls] ?? RULES.verge.residential;
  return lo + ((hi - lo) * (hash32('verge', seg.way ?? seg.id) % 1000)) / 1000;
}

/**
 * @typedef {object} Piece straight piece of a street or walking line
 * @property {number} ax @property {number} az @property {number} ux @property {number} uz @property {number} len
 * @property {[number, number]} off reserve to the left and to the right of the line at its start
 * @property {[number, number]} grow what it gains per metre
 * @property {boolean} grand part of Grand Road: its reserve reaches to the line on which the houses stand
 * @property {any} seg street, or null for a walking line of its own
 * @property {number} s0 length along the mapped way up to the start
 * @property {number} way number of the way among all ways
 * @property {number} l @property {number} r @property {number} lg @property {number} rg `off` and `grow` once more, for speed
 */

const known = new WeakMap();

export class Reserve {
  constructor(roads, graph) {
    /** Pieces by place. Grand Road apart, because its reserve is so wide; `wide`: metres the widest one reaches to one side. */
    this.index = [false, true].map((grand) => ({ grand, wide: 0, /** @type {Map<number, Piece[]>} */ cells: new Map() }));
    /** Pieces of every mapped way in their order. @type {Piece[][]} */
    this.ways = [];
    const ways = new Map();
    for (const seg of roads.segments) {
      const verge = vergeOf(seg);
      let run = ways.get(seg.way);
      if (!run) ways.set(seg.way, (run = { index: ways.size, s: 0 }));
      const { l = 0, r = 0 } = seg.sidewalk ?? {};
      if (isGrandRoad(seg)) run.s = this.#addGrand(seg, run.s, run.index);
      else run.s = this.#add(seg.line, [seg.width / 2 + l + verge, seg.width / 2 + r + verge], seg, run.s, run.index);
    }
    for (const e of graph.edges) if (e.line) this.#add(e.line, [RULES.walk, RULES.walk], null, 0, -1);
  }

  /** @returns {Reserve} kept with the streets */
  static of({ roads, graph }) {
    let reserve = known.get(roads);
    if (!reserve) known.set(roads, (reserve = new Reserve(roads, graph)));
    return reserve;
  }

  /** Grand Road: free up to the first row of houses on its outer sides, and everything between its two carriageways. */
  #addGrand(seg, s0, way) {
    const half = seg.width / 2;
    const sides = [0, 1].map((side) => FRONTAGE[`${seg.way}/${side}`] ?? null);
    const at = (s) => sides.map((row, side) => {
      if (!row) return half + (seg.oneway || side === 0 ? RULES.median : RULES.forecourt);
      const i = Math.min(row.length - 1.001, Math.max(0, s / FRONTAGE_STEP));
      const k = Math.floor(i);
      return half + row[k] + (row[k + 1] - row[k]) * (i - k);
    });
    for (let i = 1; i < seg.line.length; i++) {
      const [a, b] = [seg.line[i - 1], seg.line[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Divided where the table has its values.
      const cuts = [0];
      for (let s = (Math.floor(s0 / FRONTAGE_STEP) + 1) * FRONTAGE_STEP; s < s0 + len - 0.5; s += FRONTAGE_STEP) if (s > s0 + 0.5) cuts.push(s - s0);
      cuts.push(len);
      for (let k = 1; k < cuts.length; k++) {
        const [p, q] = [cuts[k - 1], cuts[k]];
        const [from, to] = [at(s0 + p), at(s0 + q)];
        const on = (s) => [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len];
        this.#add([on(p), on(q)], from, seg, s0 + p, way, [(to[0] - from[0]) / (q - p), (to[1] - from[1]) / (q - p)]);
      }
      s0 += len;
    }
    return s0;
  }

  #add(line, off, seg, s0, way, grow = LEVEL) {
    for (let i = 1; i < line.length; i++) {
      const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const grand = grow !== LEVEL;
      const piece = { ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, len, off, grow, seg, s0, way, grand, l: off[0], r: off[1], lg: grow[0], rg: grow[1] };
      s0 += len;
      if (way >= 0) (this.ways[way] ??= []).push(piece);
      const index = this.index[grand ? 1 : 0];
      index.wide = Math.max(index.wide, ...off, off[0] + grow[0] * len, off[1] + grow[1] * len);
      for (let c = Math.floor(Math.min(ax, bx) / CELL); c <= Math.floor(Math.max(ax, bx) / CELL); c++) {
        for (let d = Math.floor(Math.min(az, bz) / CELL); d <= Math.floor(Math.max(az, bz) / CELL); d++) {
          const list = index.cells.get(key(c, d));
          if (list) list.push(piece);
          else index.cells.set(key(c, d), [piece]);
        }
      }
    }
    return s0;
  }

  /** The piece of a way on which a length along it lies, the last one beyond its end. */
  along(way, s) {
    const pieces = this.ways[way];
    return pieces.find((p) => s < p.s0 + p.len) ?? pieces[pieces.length - 1];
  }

  /** All pieces that come within `reach` of a place. */
  within(x, z, reach) {
    const out = [];
    for (const { cells, wide } of this.index) {
      const far = reach + wide;
      for (let c = Math.floor((x - far) / CELL); c <= Math.floor((x + far) / CELL); c++) {
        for (let d = Math.floor((z - far) / CELL); d <= Math.floor((z + far) / CELL); d++) {
          const list = cells.get(key(c, d));
          if (list) for (const p of list) if (distance(p, x, z) < reach && !out.includes(p)) out.push(p);
        }
      }
    }
    return out;
  }

  /** Pieces that could be the nearest one for some place within `size` of (x, z), as far as `reach` from it. */
  around(x, z, size, reach) {
    return nearby(this.within(x, z, reach + size), x, z, size, reach);
  }

  /** Distance of a place from the reserve, negative inside it, and the piece it was measured from. */
  at(x, z, reach = 14) {
    let r = Infinity;
    let piece = null;
    for (const { cells, wide } of this.index) {
      const far = reach + wide;
      for (let c = Math.floor((x - far) / CELL); c <= Math.floor((x + far) / CELL); c++) {
        for (let d = Math.floor((z - far) / CELL); d <= Math.floor((z + far) / CELL); d++) {
          const list = cells.get(key(c, d));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const e = distance(list[i], x, z);
            if (e < r && e < reach) {
              r = e;
              piece = list[i];
            }
          }
        }
      }
    }
    return { r, piece };
  }
}

/** Distance from a place to the edge of the reserve of one piece. */
export function distance(p, x, z) {
  const dx = x - p.ax;
  const dz = z - p.az;
  const t = dx * p.ux + dz * p.uz;
  const side = dx * p.uz - dz * p.ux; // positive to the left of the direction of travel, north being up
  const left = side > 0;
  if (t < 0) return Math.sqrt(t * t + side * side) - (left ? p.l : p.r);
  if (t > p.len) return Math.sqrt((t - p.len) * (t - p.len) + side * side) - (left ? p.l + p.lg * p.len : p.r + p.rg * p.len);
  return Math.abs(side) - (left ? p.l + p.lg * t : p.r + p.rg * t);
}

/** Those of some pieces that could be the nearest one for a place within `size` of (x, z), as far as `reach` from it. */
export function nearby(pieces, x, z, size, reach) {
  let best = reach + size;
  let grand = false;
  const far = pieces.map((p) => {
    const r = distance(p, x, z);
    if (r < best) best = r;
    grand ||= p.grand;
    return r;
  });
  // The two sides of a line may have reserves of different width, which is where the last metres come from.
  const most = best + 2 * size + (grand ? 22 : 3.7);
  return pieces.filter((_, i) => far[i] <= most);
}

/** @param {Piece[]} pieces @returns {{r: number, piece: Piece | null}} */
export function nearest(pieces, x, z) {
  let r = Infinity;
  let piece = null;
  for (const p of pieces) {
    const d = distance(p, x, z);
    if (d < r) [r, piece] = [d, p];
  }
  return { r, piece };
}
