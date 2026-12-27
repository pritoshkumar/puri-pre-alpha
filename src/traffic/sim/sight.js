// Can the player see a place? Decides where vehicles may come into being and vanish.
//
// The renderer can answer this better and may pass `canSee`. Without it, the streets with the free space beside them
// (RoadSegment.clear) are taken as the open ground of the town: two places see each other when the straight line between
// them stays on it. That errs towards "visible" along streets, which is the safe side.

import { along, cumulative } from './network.js';

const CELL = 4;
const FAR = 330; // m; beyond, a vehicle is less than half a degree high

export class Sight {
  /** @param {object[]} segments RoadSegments @param {((x: number, z: number) => boolean) | null} canSee */
  constructor(segments, canSee = null) {
    this.canSee = canSee;
    if (canSee) return;
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of segments) {
      for (const [x, z] of s.line) {
        x0 = Math.min(x0, x);
        z0 = Math.min(z0, z);
        x1 = Math.max(x1, x);
        z1 = Math.max(z1, z);
      }
    }
    if (!(x1 >= x0)) [x0, z0, x1, z1] = [0, 0, 0, 0];
    this.x0 = x0 - 34;
    this.z0 = z0 - 34;
    this.cols = Math.ceil((x1 - x0 + 68) / CELL) + 1;
    this.rows = Math.ceil((z1 - z0 + 68) / CELL) + 1;
    this.open = new Uint8Array(this.cols * this.rows);
    for (const s of segments) {
      const { line } = s;
      const cum = cumulative(line);
      const clear = s.clear?.length === line.length ? s.clear : null;
      const [left, right] = [0, 1].map((k) => (clear ? clear.map((c) => c[k] ?? 30) : cum.map(() => 30)));
      for (let i = 0; i + 1 < line.length; i++) {
        const len = cum[i + 1] - cum[i];
        if (len < 1e-6) continue;
        const [ux, uz] = [(line[i + 1][0] - line[i][0]) / len, (line[i + 1][1] - line[i][1]) / len];
        for (let d = 0; ; d = Math.min(len, d + CELL * 0.7)) {
          const [l, r] = [along(cum, left, cum[i] + d), along(cum, right, cum[i] + d)];
          for (let o = -r; ; o = Math.min(l, o + CELL * 0.7)) {
            this.#mark(line[i][0] + ux * d + uz * o, line[i][1] + uz * d - ux * o);
            if (o >= l) break;
          }
          if (d >= len) break;
        }
      }
    }
  }

  #mark(x, z) {
    const c = Math.floor((x - this.x0) / CELL);
    const r = Math.floor((z - this.z0) / CELL);
    if (c >= 0 && r >= 0 && c < this.cols && r < this.rows) this.open[r * this.cols + c] = 1;
  }

  #isOpen(x, z) {
    const c = Math.floor((x - this.x0) / CELL);
    const r = Math.floor((z - this.z0) / CELL);
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows && this.open[r * this.cols + c] === 1;
  }

  /**
   * @param {{x: number, z: number, lookX?: number, lookZ?: number}} player lookX, lookZ: direction of view, if known
   * @returns {boolean} whether something at (x, z) could be in view
   */
  visible(player, x, z) {
    if (this.canSee) return this.canSee(x, z);
    const dx = x - player.x;
    const dz = z - player.z;
    const d = Math.hypot(dx, dz);
    if (d > FAR) return false;
    if (d < 1) return true;
    const { lookX, lookZ } = player;
    if (d > 45 && Number.isFinite(lookX) && Number.isFinite(lookZ)) {
      const l = Math.hypot(lookX, lookZ);
      // Wider than any field of view in use, so that turning the head does not catch a newcomer.
      if (l > 1e-6 && (dx * lookX + dz * lookZ) / (d * l) < 0.17) return false;
    }
    const n = Math.ceil(d / 3);
    let entered = false; // the player may stand on open ground away from any street: a beach, a square
    for (let i = 0; i <= n; i++) {
      const open = this.#isOpen(player.x + (dx * i) / n, player.z + (dz * i) / n);
      if (open) entered = true;
      else if (entered) return false;
    }
    return true;
  }
}
