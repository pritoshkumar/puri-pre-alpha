// What of houses, verandahs, steps, walls and barriers stands in the streets: the outlines of walls.json on a grid, and what vehicles ask
// about them. The mapped widths of the streets are modelled, those of the houses are not, so in many a lane a house reaches into the
// carriageway. Where vehicles drive is decided for the whole town at once, long before the solids of a tile arrive in the collision world.

const { abs, ceil, floor, hypot, max, min } = Math;

const CELL = 6; // m
const BEYOND = 0.1; // m beside the carriageway where outlines are still known, see REACH in tests/traffic/walls.mjs

export class Walls {
  /**
   * @param {Record<string, number[][]>} data per street its outlines, see tests/traffic/walls.mjs
   * @param {(id: string) => boolean} [here] is there a street of this name?
   */
  constructor(data, here = () => true) {
    const lines = Object.entries(data).filter(([id]) => here(id)).flatMap(([, list]) => list);
    const n = lines.reduce((sum, l) => sum + l.length / 2 - 1, 0);
    /** Edges from a to b, with what is solid on their right (x to the right, z down). */
    this.ax = new Float64Array(n);
    this.az = new Float64Array(n);
    this.bx = new Float64Array(n);
    this.bz = new Float64Array(n);
    let e = 0;
    let [x0, z0, x1, z1] = [0, 0, 0, 0];
    for (const line of lines) {
      let [x, z] = [line[0] / 100, line[1] / 100];
      if (e === 0) [x0, z0, x1, z1] = [x, z, x, z];
      for (let i = 2; i < line.length; i += 2, e++) {
        this.ax[e] = x;
        this.az[e] = z;
        this.bx[e] = x += line[i] / 100;
        this.bz[e] = z += line[i + 1] / 100;
        x0 = min(x0, x, this.ax[e]);
        z0 = min(z0, z, this.az[e]);
        x1 = max(x1, x, this.ax[e]);
        z1 = max(z1, z, this.az[e]);
      }
    }
    this.count = n;
    this.x0 = x0;
    this.z0 = z0;
    this.cols = floor((x1 - x0) / CELL) + 1;
    this.rows = floor((z1 - z0) / CELL) + 1;
    /** Edges of cell c: list[first[c]] .. list[first[c + 1] - 1]. */
    this.first = new Int32Array(this.cols * this.rows + 1);
    const each = (visit) => {
      for (let i = 0; i < n; i++) {
        const [c0, c1] = [floor((min(this.ax[i], this.bx[i]) - x0) / CELL), floor((max(this.ax[i], this.bx[i]) - x0) / CELL)];
        const [r0, r1] = [floor((min(this.az[i], this.bz[i]) - z0) / CELL), floor((max(this.az[i], this.bz[i]) - z0) / CELL)];
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) visit(r * this.cols + c, i);
      }
    };
    each((c) => this.first[c + 1]++);
    for (let c = 0; c < this.cols * this.rows; c++) this.first[c + 1] += this.first[c];
    const at = this.first.slice();
    this.list = new Int32Array(this.first[this.cols * this.rows]);
    each((c, i) => (this.list[at[c]++] = i));
    /** What across() found: free from right to left. */
    this.right = -0;
    this.left = -0;
    this.from = new Float64Array(64);
    this.to = new Float64Array(64);
    this.hits = new Float64Array(32); // places where the line across meets an outline
    this.into = new Uint8Array(32); // whether that leads into something solid
  }

  /** Could anything be that close to a point? */
  near(x, z, reach) {
    const { cols, rows, first } = this;
    const c0 = max(0, floor((x - reach - this.x0) / CELL));
    const c1 = min(cols - 1, floor((x + reach - this.x0) / CELL));
    const r1 = min(rows - 1, floor((z + reach - this.z0) / CELL));
    for (let r = max(0, floor((z - reach - this.z0) / CELL)); r <= r1; r++) if (c0 <= c1 && first[r * cols + c1 + 1] > first[r * cols + c0]) return true;
    return false;
  }

  /**
   * How much of a strip across the way is free? The strip lies across the direction (sn, cs) at a point, `ahead` metres to the front and to
   * the back, from `right` (negative) to `left` of it; that has to be on carriageways, for only there all outlines are known. this.left and
   * this.right say how far the way is free from the point, positive to the left. If the point itself is inside something, or there is less
   * than `least` around it, they are those of the nearest place with that much, or else of the widest.
   * @returns {boolean} is anything there at all?
   */
  across(x, z, sn, cs, ahead, left, right, least = 0) {
    const { cols, rows, first, list, ax, az, bx, bz, from, to, hits, into } = this;
    this.left = left;
    this.right = right;
    const far = hypot(ahead, max(left, -right));
    const c0 = max(0, floor((x - far - this.x0) / CELL));
    const c1 = min(cols - 1, floor((x + far - this.x0) / CELL));
    const r1 = min(rows - 1, floor((z + far - this.z0) / CELL));
    let n = 0;
    let m = 0;
    for (let r = max(0, floor((z - far - this.z0) / CELL)); r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        for (let q = first[r * cols + c]; q < first[r * cols + c + 1]; q++) {
          const e = list[q];
          let fa = (ax[e] - x) * sn + (az[e] - z) * cs;
          let fb = (bx[e] - x) * sn + (bz[e] - z) * cs;
          if ((fa > ahead && fb > ahead) || (fa < -ahead && fb < -ahead)) continue;
          let la = (ax[e] - x) * cs - (az[e] - z) * sn;
          let lb = (bx[e] - x) * cs - (bz[e] - z) * sn;
          if (fa > 0 !== fb > 0 && m < hits.length) {
            const l = la + ((lb - la) * fa) / (fa - fb);
            // The solid is on the right of a -> b: to the left one comes out of it if the edge leads forward, else into it.
            if (l < left + BEYOND && l > right - BEYOND) {
              hits[m] = l;
              into[m++] = fb > fa ? 0 : 1;
            }
          }
          const [ka, kb, d] = [fa, fb, lb - la];
          if (fa > ahead) la += (d * (fa - ahead)) / (ka - kb);
          else if (fa < -ahead) la += (d * (fa + ahead)) / (ka - kb);
          if (fb > ahead) lb -= (d * (kb - ahead)) / (kb - ka);
          else if (fb < -ahead) lb -= (d * (kb + ahead)) / (kb - ka);
          const [lo, hi] = [min(la, lb), max(la, lb)];
          if (lo > left || hi < right || n >= from.length) continue;
          from[n] = lo;
          to[n++] = hi;
        }
      }
    }
    if (n === 0 && m === 0) return false;
    // Between the outlines: solid from where one is entered to where one is left, or as far as this looks.
    for (let i = 1; i < m; i++) for (let j = i; j > 0 && hits[j - 1] > hits[j]; j--) {
      [hits[j], hits[j - 1]] = [hits[j - 1], hits[j]];
      [into[j], into[j - 1]] = [into[j - 1], into[j]];
    }
    for (let i = 0; i < m && n < from.length; i++) {
      if (into[i]) {
        from[n] = hits[i];
        to[n++] = i + 1 < m ? hits[i + 1] : Infinity;
      } else if (i === 0 || !into[i - 1]) {
        from[n] = i === 0 ? -Infinity : hits[i - 1];
        to[n++] = hits[i];
      }
    }
    for (let i = 1; i < n; i++) for (let j = i; j > 0 && from[j - 1] > from[j]; j--) {
      [from[j], from[j - 1]] = [from[j - 1], from[j]];
      [to[j], to[j - 1]] = [to[j - 1], to[j]];
    }
    // The gap around the point, or the nearest one that is wide enough, or else the widest.
    let edge = right;
    let best = Infinity;
    let widest = -1;
    for (let i = 0; i <= n; i++) {
      const end = i < n ? min(left, from[i]) : left;
      if (end > edge) {
        const width = end - edge;
        const off = edge > 0 ? edge : end < 0 ? -end : 0;
        if (width >= least ? off < best : best === Infinity && width > widest) {
          if (width >= least) best = off;
          widest = width;
          this.right = edge;
          this.left = end;
        }
      }
      if (i < n) edge = max(edge, to[i]);
    }
    if (widest < 0) this.left = this.right = 0;
    return true;
  }

  /** How far do outlines reach into a rectangle (centre, sine and cosine of the yaw, half length and half width)? 0: not at all. */
  depth(x, z, sn, cs, hl, hw) {
    const { cols, rows, first, list, ax, az, bx, bz } = this;
    const rx = abs(sn) * hl + abs(cs) * hw;
    const rz = abs(cs) * hl + abs(sn) * hw;
    const c0 = max(0, floor((x - rx - this.x0) / CELL));
    const c1 = min(cols - 1, floor((x + rx - this.x0) / CELL));
    const r1 = min(rows - 1, floor((z + rz - this.z0) / CELL));
    let deepest = 0;
    for (let r = max(0, floor((z - rz - this.z0) / CELL)); r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        for (let q = first[r * cols + c]; q < first[r * cols + c + 1]; q++) {
          const e = list[q];
          const fa = (ax[e] - x) * sn + (az[e] - z) * cs;
          const fb = (bx[e] - x) * sn + (bz[e] - z) * cs;
          if ((fa >= hl && fb >= hl) || (fa <= -hl && fb <= -hl)) continue;
          const la = (ax[e] - x) * cs - (az[e] - z) * sn;
          const lb = (bx[e] - x) * cs - (bz[e] - z) * sn;
          if ((la >= hw && lb >= hw) || (la <= -hw && lb <= -hw)) continue;
          const df = fb - fa;
          const dl = lb - la;
          let t0 = 0;
          let t1 = 1;
          if (df !== 0) {
            const p = (-hl - fa) / df;
            const w = (hl - fa) / df;
            t0 = max(t0, min(p, w));
            t1 = min(t1, max(p, w));
          }
          if (dl !== 0) {
            const p = (-hw - la) / dl;
            const w = (hw - la) / dl;
            t0 = max(t0, min(p, w));
            t1 = min(t1, max(p, w));
          }
          if (t0 >= t1) continue;
          // Deepest at an end, in the middle, or where it crosses an axis of the rectangle.
          const at = (t) => (t > t0 && t < t1 ? min(hl - abs(fa + df * t), hw - abs(la + dl * t)) : 0);
          deepest = max(deepest, min(hl - abs(fa + df * t0), hw - abs(la + dl * t0)), min(hl - abs(fa + df * t1), hw - abs(la + dl * t1)), at((t0 + t1) / 2), df !== 0 ? at(-fa / df) : 0, dl !== 0 ? at(-la / dl) : 0);
        }
      }
    }
    return deepest;
  }

  /** How many cells there are, for tests. */
  get cells() {
    return ceil(this.first.length - 1);
  }
}
