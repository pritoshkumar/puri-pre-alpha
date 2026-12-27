// Everything that takes up room on the street, seen from above: oriented boxes (vehicles) and discs (people), in typed
// arrays with a grid of linked lists for finding neighbours. Nothing here allocates while the simulation runs.

const { abs, floor, hypot, max, min } = Math;

export const EMPTY = 0;
export const VEHICLE = 1;
export const PERSON = 2;
export const PLAYER = 3;
export const OBSTACLE = 4;

const CELL = 16;

/** Room between two boxes, given by middle, sine and cosine of the yaw, half length and half width; negative when they overlap. */
export function apart(x, z, sn, cs, hl, hw, xj, zj, sj, cj, hlj, hwj) {
  const dx = xj - x;
  const dz = zj - z;
  const c = abs(sn * sj + cs * cj);
  const s = abs(sn * cj - cs * sj);
  return max(
    abs(dx * sn + dz * cs) - hl - hlj * c - hwj * s,
    abs(dx * cs - dz * sn) - hw - hlj * s - hwj * c,
    abs(dx * sj + dz * cj) - hlj - hl * c - hw * s,
    abs(dx * cj - dz * sj) - hwj - hl * s - hw * c,
  );
}

export class Bodies {
  /** @param {number} capacity @param {number} reach half the side of the square around the player that is covered */
  constructor(capacity, reach) {
    const f = () => new Float64Array(capacity);
    this.x = f();
    this.z = f();
    /** sine and cosine of the yaw */
    this.sin = f();
    this.cos = f();
    /** half length and half width; for discs both are the radius */
    this.hl = f();
    this.hw = f();
    /** velocity */
    this.vx = f();
    this.vz = f();
    this.aside = new Uint8Array(capacity); // stands still beside the carriageway, out of everybody's way
    this.berth = f(); // OBSTACLE: m that others keep beside it, if there is room
    this.kind = new Uint8Array(capacity);
    this.side = Math.ceil((2 * reach) / CELL);
    this.head = new Int32Array(this.side * this.side);
    this.next = new Int32Array(capacity);
    this.cell = new Int32Array(capacity).fill(-1); // where each of them is in the grid
    this.x0 = 0;
    this.z0 = 0;
    this.found = new Int32Array(512);
  }

  /** Empty the grid and lay it around a point. */
  begin(cx, cz) {
    this.head.fill(-1);
    this.cell.fill(-1);
    this.x0 = cx - (this.side * CELL) / 2;
    this.z0 = cz - (this.side * CELL) / 2;
  }

  /** A number may be given to somebody else while it is still in the grid: twice in it, the list would never end. */
  insert(i) {
    const { side } = this;
    if (this.cell[i] >= 0) this.#takeOut(i);
    const cx = min(side - 1, max(0, floor((this.x[i] - this.x0) / CELL)));
    const cz = min(side - 1, max(0, floor((this.z[i] - this.z0) / CELL)));
    const c = cz * side + cx;
    this.next[i] = this.head[c];
    this.head[c] = i;
    this.cell[i] = c;
  }

  #takeOut(i) {
    const c = this.cell[i];
    if (this.head[c] === i) {
      this.head[c] = this.next[i];
      return;
    }
    let j = this.head[c];
    while (this.next[j] !== i) j = this.next[j];
    this.next[j] = this.next[i];
  }

  /** Fill `found` with bodies within r of a point, if wanted without those that stand aside; returns their number. */
  gather(x, z, r, all = true) {
    const { side, head, next, found, aside } = this;
    const reach = r + 1; // bodies move a little between two builds of the grid
    const ax = min(side - 1, max(0, floor((x - reach - this.x0) / CELL)));
    const bx = min(side - 1, max(0, floor((x + reach - this.x0) / CELL)));
    const az = min(side - 1, max(0, floor((z - reach - this.z0) / CELL)));
    const bz = min(side - 1, max(0, floor((z + reach - this.z0) / CELL)));
    const r2 = r * r;
    let n = 0;
    for (let cz = az; cz <= bz; cz++) {
      for (let cx = ax; cx <= bx; cx++) {
        for (let i = head[cz * side + cx]; i >= 0; i = next[i]) {
          if (!all && aside[i] === 1) continue;
          const dx = this.x[i] - x;
          const dz = this.z[i] - z;
          if (dx * dx + dz * dz <= r2 && this.kind[i] !== EMPTY && n < found.length) found[n++] = i;
        }
      }
    }
    return n;
  }

  /**
   * Room between body j and a box; negative when they overlap. Exact for discs, for boxes the largest gap along the four
   * axes, which has the right sign.
   */
  separation(j, x, z, sin, cos, hl, hw) {
    const dx = this.x[j] - x;
    const dz = this.z[j] - z;
    const f = abs(dx * sin + dz * cos);
    const l = abs(dx * cos - dz * sin);
    if (this.kind[j] === PERSON || this.kind[j] === PLAYER) {
      if (this.hl[j] === this.hw[j]) {
        const qf = f - hl;
        const ql = l - hw;
        return (qf <= 0 && ql <= 0 ? max(qf, ql) : hypot(max(qf, 0), max(ql, 0))) - this.hl[j];
      }
    }
    const sj = this.sin[j];
    const cj = this.cos[j];
    const c = abs(sin * sj + cos * cj);
    const s = abs(sin * cj - cos * sj);
    const hlj = this.hl[j];
    const hwj = this.hw[j];
    return max(
      f - hl - hlj * c - hwj * s,
      l - hw - hlj * s - hwj * c,
      abs(dx * sj + dz * cj) - hlj - hl * c - hw * s,
      abs(dx * cj - dz * sj) - hwj - hl * s - hw * c,
    );
  }
}
