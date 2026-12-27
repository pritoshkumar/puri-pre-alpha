// Which cells of a uniform grid does a polygon touch, and which cell reference points does it contain?
// Shared by the broad phase (solids) and the walkable partition (surfaces).

/** Position of a cell's reference point as a fraction of the cell. Deliberately never on a round coordinate. */
export const REF_U = 0.4142135623;
export const REF_V = 0.3819660113;

const PAD = 1e-6; // edges on a cell border are listed on both sides
const NONE = [];

export class GridCover {
  /** Grid of nx * nz square cells with its corner at (x0, z0). */
  constructor(x0, z0, cell, nx, nz) {
    this.x0 = x0;
    this.z0 = z0;
    this.cell = cell;
    this.nx = nx;
    this.nz = nz;
    /** @type {Array<number[] | undefined>} edges per cell for the polygon being processed */
    this.touching = new Array(nx * nz);
  }

  /**
   * @param {ArrayLike<number>} ax edge e runs from (ax[e], az[e]) to (bx[e], bz[e]); together the edges from..to-1 form
   * @param {ArrayLike<number>} az one or more closed rings (even-odd rule, so holes need no special treatment)
   * @param {ArrayLike<number>} bx
   * @param {ArrayLike<number>} bz
   * @param {(cell: number, inside: 0 | 1, edges: number[]) => void} emit called for each cell the polygon touches or covers
   */
  run(ax, az, bx, bz, from, to, emit) {
    const { x0, z0, cell, nx, nz, touching } = this;
    const column = (x) => Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / cell)));
    const row = (z) => Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / cell)));
    const touched = [];
    let i0 = nx;
    let i1 = -1;
    let j0 = nz;
    let j1 = -1;
    /** @type {Map<number, number[]>} x of every edge crossing of the reference line of a row */
    const crossings = new Map();

    for (let e = from; e < to; e++) {
      const dx = bx[e] - ax[e];
      const dz = bz[e] - az[e];
      const lowZ = Math.min(az[e], bz[e]);
      const highZ = Math.max(az[e], bz[e]);
      const ja = row(lowZ - PAD);
      const jb = row(highZ + PAD);
      for (let j = ja; j <= jb; j++) {
        // The stretch of the edge inside this row bounds the columns it can touch.
        let xa = ax[e];
        let xb = bx[e];
        if (dz !== 0) {
          const ta = (z0 + j * cell - PAD - az[e]) / dz;
          const tb = (z0 + (j + 1) * cell + PAD - az[e]) / dz;
          xa = ax[e] + dx * Math.min(1, Math.max(0, ta));
          xb = ax[e] + dx * Math.min(1, Math.max(0, tb));
        }
        const ia = column(Math.min(xa, xb) - PAD);
        const ib = column(Math.max(xa, xb) + PAD);
        for (let i = ia; i <= ib; i++) {
          const c = j * nx + i;
          if (touching[c] === undefined) {
            touching[c] = [e];
            touched.push(c);
          } else touching[c].push(e);
        }
        if (ia < i0) i0 = ia;
        if (ib > i1) i1 = ib;

        const zr = z0 + (j + REF_V) * cell;
        if (az[e] > zr !== bz[e] > zr) {
          const x = ax[e] + ((zr - az[e]) * dx) / dz;
          const list = crossings.get(j);
          if (list) list.push(x);
          else crossings.set(j, [x]);
        }
      }
      if (ja < j0) j0 = ja;
      if (jb > j1) j1 = jb;
    }

    for (let j = j0; j <= j1; j++) {
      const xs = crossings.get(j) ?? NONE;
      if (xs.length > 1) xs.sort((a, b) => a - b);
      let k = 0;
      for (let i = i0; i <= i1; i++) {
        const xr = x0 + (i + REF_U) * cell;
        while (k < xs.length && xs[k] <= xr) k++;
        const inside = (xs.length - k) & 1;
        const edges = touching[j * nx + i];
        if (inside || edges) emit(j * nx + i, inside, edges ?? NONE);
      }
    }
    for (const c of touched) touching[c] = undefined;
  }
}
