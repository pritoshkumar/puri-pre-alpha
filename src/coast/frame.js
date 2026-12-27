// Coordinates relative to the mapped shoreline: s = metres from the coastline, positive on land, negative at sea;
// along = metres along the line. Beach width is measured on the mapped beach polygons, never assumed.

import { closestOnSegment, pointInPolygon } from './shared.js';
import { SHORE } from './params.js';

const CELL = 64;
const REACH = CELL * Math.SQRT2; // a segment can only be nearest somewhere in a cell if it is this much farther than the best
const STEP = 5; // m between width samples
const WIDEST = 250;

export class ShoreFrame {
  /** @param {{coastline: Array<Array<[number, number]>>, beach: Array<Array<Array<[number, number]>>>}} coast data/world/coast.json */
  constructor(coast) {
    this.lines = coast.coastline.filter((line) => line.length > 1);
    if (!this.lines.length) throw new Error('ShoreFrame: no coastline');
    this.beach = coast.beach ?? [];
    /** @type {Array<{a: number[], b: number[], nx: number, nz: number, line: number, along: number, length: number}>} */
    this.segments = [];
    this.lengths = [];
    this.lines.forEach((line, index) => {
      let along = 0;
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length < 1e-9) continue;
        // OSM keeps land on the left of the direction of travel. With z pointing south that is (dz, -dx).
        this.segments.push({ a, b, nx: (b[1] - a[1]) / length, nz: -(b[0] - a[0]) / length, line: index, along, length });
        along += length;
      }
      this.lengths.push(along);
    });
    this.cells = new Map();
    this.widths = this.lines.map((_, index) => this.#measure(index));
  }

  #candidates(x, z) {
    const i = Math.floor(x / CELL);
    const j = Math.floor(z / CELL);
    const key = i * 1e6 + j;
    let list = this.cells.get(key);
    if (list) return list;
    const cx = (i + 0.5) * CELL;
    const cz = (j + 0.5) * CELL;
    const dist = this.segments.map((q) => closestOnSegment(cx, cz, q.a, q.b).dist);
    const best = Math.min(...dist);
    list = this.segments.filter((_, k) => dist[k] <= best + REACH);
    this.cells.set(key, list);
    return list;
  }

  /** Fills and returns `out`: {s, along, line, nx, nz}; (nx, nz) is the horizontal unit vector pointing inland. */
  at(x, z, out = {}) {
    let best = Infinity;
    let hit = null;
    let hitT = 0;
    let nx = 0;
    let nz = 0;
    for (const q of this.#candidates(x, z)) {
      const { a, b, length } = q;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (length * length)));
      const ex = x - a[0] - t * dx;
      const ez = z - a[1] - t * dz;
      const d = Math.sqrt(ex * ex + ez * ez);
      if (d < best - 1e-7) {
        best = d;
        hit = q;
        hitT = t;
        nx = q.nx;
        nz = q.nz;
      } else if (d <= best + 1e-7) {
        // Nearest point is a corner shared by two segments: only the sum of their normals gives the right side.
        nx += q.nx;
        nz += q.nz;
      }
    }
    if (!hit) throw new RangeError(`Not a place: ${x}, ${z}`);
    const px = x - hit.a[0] - hitT * (hit.b[0] - hit.a[0]);
    const pz = z - hit.a[1] - hitT * (hit.b[1] - hit.a[1]);
    const land = px * nx + pz * nz >= 0;
    out.s = land ? best : -best;
    out.along = hit.along + hitT * hit.length;
    out.line = hit.line;
    const l = best > 1e-6 ? (land ? best : -best) : 0;
    out.nx = l ? px / l : hit.nx;
    out.nz = l ? pz / l : hit.nz;
    return out;
  }

  onBeach(x, z) {
    return this.beach.some((rings) => pointInPolygon(x, z, rings));
  }

  /**
   * Usable beach width every STEP metres. The raw width is where the mapped beach ends when walking straight inland. It is
   * then replaced by the mean of running minima, which can never exceed the raw width at the same place: the beach profile
   * therefore always ends before the ground that belongs to streets and buildings.
   */
  #measure(line) {
    const segments = this.segments.filter((q) => q.line === line);
    const count = Math.max(2, Math.ceil(this.lengths[line] / STEP) + 1);
    const raw = new Float64Array(count);
    let k = 0;
    for (let i = 0; i < count; i++) {
      const along = Math.min(i * STEP, this.lengths[line]);
      while (k < segments.length - 1 && along > segments[k].along + segments[k].length) k++;
      const q = segments[k];
      const t = (along - q.along) / q.length;
      const x = q.a[0] + t * (q.b[0] - q.a[0]);
      const z = q.a[1] + t * (q.b[1] - q.a[1]);
      for (let d = 1, last = 0; d <= WIDEST && d - last <= SHORE.bridge; d++) {
        if (this.onBeach(x + q.nx * d, z + q.nz * d)) raw[i] = last = d;
      }
    }
    const R = 3;
    const window = (data, i, pick) => pick(...data.slice(Math.max(0, i - R), i + R + 1));
    const low = raw.map((_, i) => window(raw, i, Math.min));
    const mean = (...v) => v.reduce((sum, w) => sum + w, 0) / v.length;
    return { raw, usable: low.map((_, i) => window(low, i, mean)) };
  }

  width(line, along, kind = 'usable') {
    const samples = this.widths[line][kind];
    const u = Math.max(0, Math.min(samples.length - 1, along / STEP));
    const i = Math.min(samples.length - 2, Math.floor(u));
    return samples[i] + (samples[i + 1] - samples[i]) * (u - i);
  }
}
