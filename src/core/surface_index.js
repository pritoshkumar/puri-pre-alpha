// Point location in a tile's walkable partition: which surface polygon contains (x, z)?
//
// Each grid cell stores, per polygon, whether the cell's reference point is inside it and which of its edges pass
// through the cell. A query walks from (x, z) to the reference point along an L-shaped path that stays inside the
// cell and flips the answer at every edge it crosses. That is the exact even-odd answer, but its cost depends on the
// detail nearby, not on the size of the polygon (one roadway polygon can have thousands of vertices).
// The cells are filled in by pack_solids.js.

import { REF_U, REF_V } from './grid_cover.js';

// Coordinates are rounded to 0.01 m, so neighbouring polygons that do not share every vertex leave slivers.
const GAP = 0.03;

export class SurfaceIndex {
  /**
   * @param {object} packed `surfaces` of packSolids(). It is only read, so several worlds can use the same one.
   * @param {import('./pack_solids.js').Words} words holds what is known about the surfaces
   */
  constructor(packed, words) {
    this.count = packed.info.length;
    this.empty = packed.empty;
    this.minX = packed.minX;
    this.minZ = packed.minZ;
    this.maxX = packed.maxX;
    this.maxZ = packed.maxZ;
    this.cell = packed.cell;
    this.x0 = packed.x0;
    this.z0 = packed.z0;
    this.nx = packed.nx;
    this.nz = packed.nz;
    this.ax = packed.ax;
    this.az = packed.az;
    this.bx = packed.bx;
    this.bz = packed.bz;
    // Groups start[c] .. start[c + 1] - 1 belong to cell c: a polygon, whether it contains the reference point of the cell,
    // and its edges in the cell.
    this.start = packed.start;
    this.surface = packed.surface;
    this.inside = packed.inside;
    this.edgeStart = packed.edgeStart;
    this.edges = packed.edges;

    this.info = packed.info;
    this.words = words;
    /** @type {Map<number, import('./collision_world.js').SurfaceInfo>} those that have been asked for */
    this.known = new Map();
  }

  /** What is known about surface i. Surfaces that do not differ share one object. */
  infoAt(i) {
    const word = this.info[i];
    let info = this.known.get(word);
    if (info === undefined) this.known.set(word, (info = JSON.parse(this.words.at(word))));
    return info;
  }

  /** Index of the surface containing the point, or -1. */
  find(x, z) {
    if (this.empty || !(x >= this.minX && x <= this.maxX && z >= this.minZ && z <= this.maxZ)) return -1;
    const { cell, ax, az, bx, bz, edges, edgeStart, surface, inside } = this;
    const i = Math.floor((x - this.x0) / cell);
    const j = Math.floor((z - this.z0) / cell);
    const c = j * this.nx + i;
    const g0 = this.start[c];
    const g1 = this.start[c + 1];
    if (g1 - g0 === 1 && edgeStart[g0] === edgeStart[g1]) return surface[g0];
    const xr = this.x0 + (i + REF_U) * cell;
    const zr = this.z0 + (j + REF_V) * cell;
    for (let g = g0; g < g1; g++) {
      let odd = inside[g] === 1;
      for (let k = edgeStart[g], end = edgeStart[g + 1]; k < end; k++) {
        const e = edges[k];
        const dx = bx[e] - ax[e];
        const dz = bz[e] - az[e];
        // Along z = const from x to xr (az <= bz by construction) ...
        if (az[e] <= z && z < bz[e]) {
          const xi = ax[e] + ((z - az[e]) * dx) / dz;
          if (xi > x !== xi > xr) odd = !odd;
        }
        // ... then along x = xr from z to zr.
        if (ax[e] > xr !== bx[e] > xr) {
          const zi = az[e] + ((xr - ax[e]) * dz) / dx;
          if (zi > z !== zi > zr) odd = !odd;
        }
      }
      if (odd) return surface[g];
    }
    return this.#acrossGap(g0, g1, x, z);
  }

  /** The nearest polygon of the cell when the point lies in a rounding sliver between polygons, else -1. */
  #acrossGap(g0, g1, x, z) {
    const { ax, az, bx, bz, edges, edgeStart, surface } = this;
    let best = GAP * GAP;
    let found = -1;
    for (let g = g0; g < g1; g++) {
      for (let k = edgeStart[g], end = edgeStart[g + 1]; k < end; k++) {
        const e = edges[k];
        const dx = bx[e] - ax[e];
        const dz = bz[e] - az[e];
        const t = Math.min(1, Math.max(0, ((x - ax[e]) * dx + (z - az[e]) * dz) / (dx * dx + dz * dz)));
        const ex = x - ax[e] - dx * t;
        const ez = z - az[e] - dz * t;
        const d2 = ex * ex + ez * ez;
        if (d2 < best) {
          best = d2;
          found = surface[g];
        }
      }
    }
    return found;
  }
}
