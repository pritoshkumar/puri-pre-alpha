// Height field of the modelled area: bilinear interpolation of a regular grid (docs/ARCHITECTURE.md section 5).
//
// Outside the grid, or next to a sample without data (NaN), every query answers null. Nothing is extrapolated:
// the caller has to treat "no ground known here" as what it is.

/**
 * @typedef {object} TerrainMeta
 * @property {number} x0    x of column 0
 * @property {number} z0    z of row 0
 * @property {number} step  grid spacing in metres
 * @property {number} cols
 * @property {number} rows
 */

export class Terrain {
  /**
   * @param {TerrainMeta} meta
   * @param {Float32Array} heights metres above the level of the streets (y of the world), row-major by z: heights[row * cols + col]
   */
  constructor(meta, heights) {
    const { x0, z0, step, cols, rows } = meta;
    if (!Number.isFinite(x0) || !Number.isFinite(z0) || !(step > 0)) throw new Error('Terrain: bad origin or step');
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2) throw new Error('Terrain: needs 2 x 2 samples');
    if (heights.length !== cols * rows) throw new Error(`Terrain: ${heights.length} heights for ${cols} x ${rows} samples`);
    this.meta = meta;
    this.x0 = x0;
    this.z0 = z0;
    this.step = step;
    this.cols = cols;
    this.rows = rows;
    this.heights = heights;
    this.inv = 1 / step;
  }

  /** Height at a point, or null when it is not known. */
  heightAt(x, z) {
    const u = (x - this.x0) * this.inv;
    const v = (z - this.z0) * this.inv;
    const { cols, rows, heights } = this;
    if (!(u >= 0 && v >= 0 && u <= cols - 1 && v <= rows - 1)) return null;
    const i = u < cols - 1 ? Math.floor(u) : cols - 2;
    const j = v < rows - 1 ? Math.floor(v) : rows - 2;
    const fu = u - i;
    const k = j * cols + i;
    const near = heights[k] + (heights[k + 1] - heights[k]) * fu;
    const far = heights[k + cols] + (heights[k + cols + 1] - heights[k + cols]) * fu;
    const h = near + (far - near) * (v - j);
    return h === h ? h : null;
  }

  /** Slope [dh/dx, dh/dz] of the patch containing the point, or null. Pass `out` to avoid an allocation. */
  gradientAt(x, z, out = [0, 0]) {
    const u = (x - this.x0) * this.inv;
    const v = (z - this.z0) * this.inv;
    const { cols, rows, heights } = this;
    if (!(u >= 0 && v >= 0 && u <= cols - 1 && v <= rows - 1)) return null;
    const i = u < cols - 1 ? Math.floor(u) : cols - 2;
    const j = v < rows - 1 ? Math.floor(v) : rows - 2;
    const fu = u - i;
    const fv = v - j;
    const k = j * cols + i;
    const h00 = heights[k];
    const h10 = heights[k + 1];
    const h01 = heights[k + cols];
    const h11 = heights[k + cols + 1];
    const gx = ((h10 - h00) * (1 - fv) + (h11 - h01) * fv) * this.inv;
    const gz = ((h01 - h00) * (1 - fu) + (h11 - h10) * fu) * this.inv;
    if (gx !== gx || gz !== gz) return null;
    out[0] = gx;
    out[1] = gz;
    return out;
  }

  /** Unit normal [x, y, z] of the patch containing the point, or null. Pass `out` to avoid an allocation. */
  normalAt(x, z, out = [0, 1, 0]) {
    if (!this.gradientAt(x, z, scratch)) return null;
    const l = Math.sqrt(scratch[0] * scratch[0] + scratch[1] * scratch[1] + 1);
    out[0] = -scratch[0] / l;
    out[1] = 1 / l;
    out[2] = -scratch[1] / l;
    return out;
  }

  /** Distance along a ray of unit direction to the surface, or Infinity. Exact per patch (a quadratic). */
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    const { cols, rows, inv } = this;
    const u = (ox - this.x0) * inv;
    const v = (oz - this.z0) * inv;
    const du = dx * inv;
    const dv = dz * inv;
    // Part of the ray above the grid.
    let t = 0;
    let end = maxDist;
    for (const [p, d, hi] of [[u, du, cols - 1], [v, dv, rows - 1]]) {
      if (d === 0) {
        if (p < 0 || p > hi) return Infinity;
      } else {
        const a = -p / d;
        const b = (hi - p) / d;
        t = Math.max(t, Math.min(a, b));
        end = Math.min(end, Math.max(a, b));
      }
    }
    if (!(t <= end)) return Infinity;
    let i = Math.min(cols - 2, Math.max(0, Math.floor(u + du * t)));
    let j = Math.min(rows - 2, Math.max(0, Math.floor(v + dv * t)));
    for (;;) {
      const nextU = du > 0 ? (i + 1 - u) / du : du < 0 ? (i - u) / du : Infinity;
      const nextV = dv > 0 ? (j + 1 - v) / dv : dv < 0 ? (j - v) / dv : Infinity;
      const exit = Math.min(nextU, nextV, end);
      const hit = this.#patchHit(i, j, u - i, v - j, du, dv, oy, dy, t, exit);
      if (hit !== Infinity) return hit;
      if (exit >= end) return Infinity;
      if (nextU <= nextV) i += du > 0 ? 1 : -1;
      else j += dv > 0 ? 1 : -1;
      if (i < 0 || j < 0 || i > cols - 2 || j > rows - 2) return Infinity;
      t = Math.max(t, exit);
    }
  }

  /** First t in [from, to] at which oy + t * dy is no longer above patch (i, j), or Infinity. */
  #patchHit(i, j, u, v, du, dv, oy, dy, from, to) {
    const { heights, cols } = this;
    const k = j * cols + i;
    const h00 = heights[k];
    const a = heights[k + 1] - h00;
    const b = heights[k + cols] - h00;
    const c = heights[k + cols + 1] - heights[k + 1] - b;
    // Clearance above the patch as a polynomial in t.
    const c0 = oy - h00 - a * u - b * v - c * u * v;
    const c1 = dy - a * du - b * dv - c * (u * dv + v * du);
    const c2 = -c * du * dv;
    if (c0 !== c0 || c1 !== c1 || c2 !== c2) return Infinity; // no data in this patch
    if (c0 + from * (c1 + from * c2) <= 0) return from;
    let first = Infinity;
    if (Math.abs(c2) < 1e-14) {
      if (c1 < 0) first = -c0 / c1;
    } else {
      const disc = c1 * c1 - 4 * c2 * c0;
      if (disc >= 0) {
        const q = -0.5 * (c1 + (c1 < 0 ? -1 : 1) * Math.sqrt(disc));
        for (const root of [q / c2, c0 / q]) if (root >= from && root < first) first = root;
      }
    }
    return first <= to ? Math.max(first, from) : Infinity;
  }
}

const scratch = [0, 0];

/** Unlimited level ground with the same interface as Terrain, for tests and prototypes. */
export function flatTerrain(y = 0) {
  return new FlatTerrain(y);
}

class FlatTerrain {
  constructor(y) {
    this.y = y;
  }

  heightAt() {
    return this.y;
  }

  gradientAt(x, z, out = [0, 0]) {
    out[0] = 0;
    out[1] = 0;
    return out;
  }

  normalAt(x, z, out = [0, 1, 0]) {
    out[0] = 0;
    out[1] = 1;
    out[2] = 0;
    return out;
  }

  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    if (oy <= this.y) return 0;
    const t = dy < 0 ? (this.y - oy) / dy : Infinity;
    return t <= maxDist ? t : Infinity;
  }
}
