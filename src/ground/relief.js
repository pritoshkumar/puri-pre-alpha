// Height of the ground as the mesh sees it: the terrain sampled at the nodes of one world-wide grid, flat triangles between
// them. Every surface is cut along these triangles before it is drawn, so neighbouring surfaces, details cut into them and
// neighbouring tiles all lie on the same facets and no cracks can open between them. Level ground needs no cuts at all.
//
// Close by, cells in which the ground bends are divided once more, so that what is drawn stays within two centimetres of what
// is walked on. Which cells these are depends on the terrain alone; where one meets an undivided cell, its border keeps to the
// straight edge of that one.

import { farSeam } from './far_seam.js';
import { regionBox, split } from './regions.js';

/** Grid spacing in metres per level of detail. */
const STEP = [5, 10, 25];
const PARTS = [4, 1, 1]; // into how many a bent cell is divided along each side, even or 1
const LEVEL = 2e-3; // m: ground that varies less than this inside a tile is treated as level
const EVEN = 1e-4; // m: the same for one cell of the grid
// Mid level only: listed 10 m world cells in which one facet leaves way/746288616 (Marine Drive, tiles -1_6 and 0_6) more than
// 6 cm off the walked ground, with the neighbours whose straight side would still drag it there. Divided by the rule of the near
// level; everywhere outside them, and on every side shared with an unlisted cell, the mid facet stays as it was.
// Derived from the terrain and the mapped carriageway (P44); tied to the coast data and SHORE parameters.
const MID_PARTS = 4;
const MID_CELLS = new Set([
  '-16_139', '-15_139', '-14_139', '-13_138', '-13_139', '-12_138', '-11_138', '-10_137',
  '-10_138', '-9_137', '-9_138', '-8_137', '-7_137', '-6_137', '-5_136', '-4_136',
  '-3_136', '-2_135', '-1_135', '0_135', '1_134', '2_134', '3_133', '4_133',
  '5_132', '6_132', '7_131', '8_131',
  // P85, cells measured by P79: the same road in tiles -1_7, -2_7, -3_7.
  '-53_150', '-50_149', '-47_148', '-44_147', '-43_147', '-41_146', '-40_146', '-37_145',
  '-36_145', '-34_144', '-33_144', '-32_144', '-30_143', '-29_143', '-28_143', '-26_142',
  '-25_141', '-25_142', '-24_142', '-23_141', '-22_141', '-21_141', '-20_140', '-19_140',
  '-18_140', '-17_140',
]);
const AROUND = [[-1e-3, -1e-3], [1e-3, 1e-3], [-1e-3, 1e-3], [1e-3, -1e-3]];
const BENT = 0.01; // m between the terrain and the facets of a cell from which on it is divided

export class Relief {
  /**
   * @param {{heightAt(x: number, z: number): number | null}} terrain
   * @param {{minX: number, minZ: number, maxX: number, maxZ: number}} rect
   */
  constructor(terrain, rect, lod) {
    const step = STEP[lod];
    this.step = step;
    this.i0 = Math.floor(rect.minX / step) - 1;
    this.j0 = Math.floor(rect.minZ / step) - 1;
    this.cols = Math.ceil(rect.maxX / step) + 2 - this.i0;
    this.rows = Math.ceil(rect.maxZ / step) + 2 - this.j0;
    const { cols, rows } = this;
    const h = new Float64Array(cols * rows);
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const y = terrain.heightAt((this.i0 + i) * step, (this.j0 + j) * step) ?? 0;
        h[j * cols + i] = y;
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    }
    this.flat = hi - lo < LEVEL;
    this.y = lo;
    if (this.flat) return;
    this.#survey(h);
    this.#divide(h, terrain, PARTS[lod]);
    this.seam = lod === 2 ? farSeam(terrain, rect, facet) : lod === 1 ? this.#midSeam(h, terrain) : null;
  }

  /** Which cells slope? At the coast it is the beach, not the streets behind it. */
  #survey(h) {
    const { cols, rows } = this;
    this.sloping = new Int32Array(cols * rows); // number of sloping cells to the north-west of each node
    for (let j = 1; j < rows; j++) {
      for (let i = 1; i < cols; i++) {
        const k = j * cols + i;
        const [a, b, c, d] = [h[k], h[k - 1], h[k - cols], h[k - cols - 1]];
        const slopes = Math.max(a, b, c, d) - Math.min(a, b, c, d) > EVEN ? 1 : 0;
        this.sloping[k] = slopes + this.sloping[k - 1] + this.sloping[k - cols] - this.sloping[k - cols - 1];
      }
    }
  }

  /**
   * The listed mid cells of this grid, divided, beside the undivided grid that stays in charge of everything else. Same shape as
   * farSeam(): null without a listed cell.
   */
  #midSeam(h, terrain) {
    const { cols, rows, step, i0, j0 } = this;
    const listed = (i, j) => MID_CELLS.has(`${i0 + i}_${j0 + j}`);
    let any = false;
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < cols; i++) any ||= listed(i, j);
    if (!any) return null;
    const keep = () => ({ parts: this.parts, fine: this.fine, wide: this.wide, high: this.high, bent: this.bent, h: this.h, gx: this.gx, gz: this.gz });
    const coarse = keep();
    this.#divide(h, terrain, MID_PARTS, listed);
    const divided = { ...keep(), i0, j0 };
    Object.assign(this, coarse);

    /** Is the point in a listed cell? With `whole`, false also on a side or corner shared with an unlisted one. */
    const within = (x, z, whole = true) => {
      let some = false;
      for (const i of [Math.floor(x / step + 1e-6), Math.floor(x / step - 1e-6)]) {
        for (const j of [Math.floor(z / step + 1e-6), Math.floor(z / step - 1e-6)]) {
          if (MID_CELLS.has(`${i}_${j}`)) some = true;
          else if (whole) return false;
        }
      }
      return some;
    };
    const read = (field, x, z) => this.interpolate.call(divided, field, x, z);
    return {
      fine: divided.fine,
      has: (x, z) => within(x, z, false),
      at: (x, z) => (within(x, z) ? read(divided.h, x, z) : null),
      slope(x, z, out) {
        if (!within(x, z)) return null;
        out[0] = read(divided.gx, x, z);
        out[1] = read(divided.gz, x, z);
        return out;
      },
    };
  }

  /**
   * The grid with the bent cells divided. Its nodes in all others lie on the facets of these.
   * @param {(i: number, j: number) => boolean} [chosen] divide these cells instead of testing which ones bend
   */
  #divide(h, terrain, parts, chosen) {
    const { cols, rows, step } = this;
    this.parts = parts;
    this.fine = step / parts;
    this.wide = (cols - 1) * parts + 1;
    this.high = (rows - 1) * parts + 1;
    const { wide, high, fine } = this;
    this.bent = new Uint8Array(cols * rows);
    if (parts === 1) this.h = h;
    else {
      this.h = new Float64Array(wide * high);
      const [x0, z0, middle] = [this.i0 * step, this.j0 * step, parts / 2];
      const real = (p, q) => terrain.heightAt(x0 + p * fine, z0 + q * fine) ?? 0;
      const node = (i, j) => h[j * cols + i];
      const CHECKS = [[1, 1], [1, 0], [0, 1], [1, 2], [2, 1]]; // the middle of a cell and of its sides
      for (let j = 0; j + 1 < rows; j++) {
        for (let i = 0; i + 1 < cols; i++) {
          const off = ([u, v]) => Math.abs(real(i * parts + u * middle, j * parts + v * middle) - facet(h, cols, i, j, u / 2, v / 2));
          if (chosen ? chosen(i, j) : this.#slopes(i, j) && CHECKS.some((at) => off(at) > BENT)) this.bent[j * cols + i] = 1;
        }
      }
      const isBent = (i, j) => i >= 0 && j >= 0 && this.bent[j * cols + i] === 1;
      for (let q = 0, at = 0; q < high; q++) {
        for (let p = 0; p < wide; p++, at++) {
          const [i, j] = [Math.floor(p / parts), Math.floor(q / parts)];
          const [u, v] = [p - i * parts, q - j * parts];
          if (u === 0 && v === 0) this.h[at] = node(i, j);
          else if (isBent(i, j) && (u > 0 || isBent(i - 1, j)) && (v > 0 || isBent(i, j - 1))) this.h[at] = real(p, q);
          else this.h[at] = facet(h, cols, i, j, u / parts, v / parts);
        }
      }
    }
    this.gx = new Float64Array(wide * high);
    this.gz = new Float64Array(wide * high);
    for (let j = 0; j < high; j++) {
      for (let i = 0; i < wide; i++) {
        const [a, b] = [Math.max(0, i - parts), Math.min(wide - 1, i + parts)];
        const [c, d] = [Math.max(0, j - parts), Math.min(high - 1, j + parts)];
        this.gx[j * wide + i] = (this.h[j * wide + b] - this.h[j * wide + a]) / ((b - a) * fine);
        this.gz[j * wide + i] = (this.h[d * wide + i] - this.h[c * wide + i]) / ((d - c) * fine);
      }
    }
  }

  #slopes(i, j) {
    const { cols, sloping } = this;
    const k = j * cols + i;
    return sloping[k + cols + 1] - sloping[k + cols] - sloping[k + 1] + sloping[k] > 0;
  }

  /** Is all the ground in a rectangle at one height? */
  isLevel(minX, minZ, maxX, maxZ) {
    if (this.flat) return true;
    const { cols, rows, step } = this;
    // What lies on a line of the grid belongs to the cells on both sides of it.
    const node = (v, first, last, round) => Math.min(last, Math.max(0, round(v / step) - first));
    const [i0, i1] = [node(minX - 1e-3, this.i0, cols - 1, Math.floor), node(maxX + 1e-3, this.i0, cols - 1, Math.ceil)];
    const [j0, j1] = [node(minZ - 1e-3, this.j0, rows - 1, Math.floor), node(maxZ + 1e-3, this.j0, rows - 1, Math.ceil)];
    const at = (i, j) => this.sloping[j * cols + i];
    return at(i1, j1) - at(i0, j1) - at(i1, j0) + at(i0, j0) === 0;
  }

  /** The lowest point of a rectangle whose sides are lines of the grid. */
  lowest(minX, minZ, maxX, maxZ) {
    if (this.flat) return this.y;
    const { fine, wide, high, parts } = this;
    const node = (v, first, last) => Math.min(last, Math.max(0, Math.round(v / fine) - first * parts));
    let low = Infinity;
    for (let j = node(minZ, this.j0, high - 1); j <= node(maxZ, this.j0, high - 1); j++) {
      for (let i = node(minX, this.i0, wide - 1); i <= node(maxX, this.i0, wide - 1); i++) low = Math.min(low, this.h[j * wide + i]);
    }
    return low;
  }

  at(x, z) {
    if (this.flat) return this.y;
    return this.seam?.at(x, z) ?? this.interpolate(this.h, x, z);
  }

  /** Slopes [dy/dx, dy/dz], smooth across facets, for shading. */
  slope(x, z, out) {
    if (this.seam?.slope(x, z, out)) return out;
    out[0] = this.flat ? 0 : this.interpolate(this.gx, x, z);
    out[1] = this.flat ? 0 : this.interpolate(this.gz, x, z);
    return out;
  }

  interpolate(field, x, z) {
    const { wide, high, fine, parts } = this;
    const u = Math.min(wide - 1.000001, Math.max(0, x / fine - this.i0 * parts));
    const v = Math.min(high - 1.000001, Math.max(0, z / fine - this.j0 * parts));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    return facet(field, wide, i, j, u - i, v - j);
  }

  /** Call `fn` with the parts of a region that lie on one facet each. */
  facets(loops, fn) {
    const box = this.flat ? null : regionBox(loops);
    if (!box || this.isLevel(box.minX, box.minZ, box.maxX, box.maxZ)) {
      fn(loops);
      return;
    }
    const { step, fine, parts } = this;
    const { seam } = this;
    if (seam) {
      triangles(loops, step, (part) => {
        const { minX, maxX, minZ, maxZ } = regionBox(part, box);
        if (seam.has((minX + maxX) / 2, (minZ + maxZ) / 2)) triangles(part, seam.fine, fn);
        else fn(part);
      });
      return;
    }
    triangles(loops, step, parts === 1 ? fn : (part) => {
      const { minX, maxX, minZ, maxZ } = regionBox(part, box);
      if (this.#bentAt((minX + maxX) / 2, (minZ + maxZ) / 2)) triangles(part, fine, fn);
      else fn(part);
    });
  }

  #bentAt(x, z) {
    const { cols, rows, step } = this;
    const [i, j] = [Math.floor(x / step) - this.i0, Math.floor(z / step) - this.j0];
    return i >= 0 && j >= 0 && i < cols && j < rows && this.bent[j * cols + i] === 1;
  }

  /** Parameters 0..1 at which a line crosses the facets; on level ground just its ends. */
  stops(ax, az, bx, bz) {
    const out = [0, 1];
    const [x0, x1, z0, z1] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)];
    if (this.isLevel(x0, z0, x1, z1)) return out;
    const { step, fine } = this;
    for (const [p, q] of [[ax, bx], [az, bz], [ax - az, bx - bz]]) {
      const [lo, hi] = [Math.min(p, q), Math.max(p, q)];
      for (let k = Math.floor(lo / fine) + 1; k * fine < hi; k++) {
        const t = (k * fine - p) / (q - p);
        const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        const whole = Math.abs((k * fine) / step - Math.round((k * fine) / step)) < 1e-6;
        // Lines of the finer grid count only where there is one, on either side of the crossing.
        if (whole || AROUND.some(([u, v]) => this.#bentAt(x + u, z + v))) out.push(t);
      }
    }
    if (this.seam) {
      const d = this.seam.fine;
      for (const [p, q] of [[ax, bx], [az, bz], [ax - az, bx - bz]]) {
        const [lo, hi] = [Math.min(p, q), Math.max(p, q)];
        for (let k = Math.floor(lo / d) + 1; k * d < hi; k++) {
          const t = (k * d - p) / (q - p);
          if (this.seam.has(ax + (bx - ax) * t, az + (bz - az) * t)) out.push(t);
        }
      }
    }
    return out.sort((a, b) => a - b).filter((t, i, all) => i === 0 || t - all[i - 1] > 1e-4);
  }
}

/** Height inside cell (i, j) of a grid at 0..1 of its sides: linear on its two triangles, whose common side runs along x - z = const. */
function facet(field, cols, i, j, fu, fv) {
  const k = j * cols + i;
  const a = field[k];
  if (fu >= fv) {
    if (fu === 0) return a;
    const b = field[k + 1];
    return fv === 0 ? a + fu * (b - a) : a + fu * (b - a) + fv * (field[k + cols + 1] - b);
  }
  const c = field[k + cols];
  return fu === 0 ? a + fv * (c - a) : a + fv * (c - a) + fu * (field[k + cols + 1] - c);
}

/** Cut a region along the facets of a grid. */
function triangles(loops, step, fn) {
  const R = Math.SQRT1_2;
  comb(loops, 1, 0, step, (a) => comb(a, 0, 1, step, (b) => comb(b, R, -R, step * R, fn)));
}

/** Cut a region along all lines a*x + b*z = k * step that cross it. */
function comb(loops, a, b, step, fn) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i += 3) {
      const d = a * loop[i] + b * loop[i + 1];
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
  }
  let rest = loops;
  for (let k = Math.floor(lo / step + 1e-6) + 1; k * step < hi - 1e-4 && rest.length; k++) {
    const [above, below] = split(rest, a, b, -k * step);
    if (below.length) fn(below);
    rest = above;
  }
  if (rest.length) fn(rest);
}
