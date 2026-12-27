// Would an animal close a passage? That is asked before one lies down or stands anywhere for a while: whoever could get from one side of it to the other
// before must be able to do so afterwards.
//
// The ground around the animal is looked at point by point. How far a point is from everything solid is exact, worked out from the outlines of the solids;
// from that follows where the middle of a body of some width can be, without the animal and with it.

import { CYLINDER, DRAPED } from '../core/solid_block.js';
import { WORLD } from '../shared/world_config.js';
import { gapTo } from './outlines.js';

/** Metres between two of the points, and how many there are along each side of the largest window. */
const STEP = 0.12;
const SPOTS = 56;
/** Metres by which walls count as further away and the animal as nearer than they are: so a passage that is just wide enough shows between the points, and
 * what the animal leaves of it is wide enough. */
const SLACK = STEP / 2;
/** Metres of ground beyond the animal and the widest body beside it that are looked at. */
const BEYOND = 0.75;
/** Square metres: smaller parts of the ground that lead nowhere are slivers between two solids, in which one could stand and nothing else. */
const SLIVER = 0.05;
/** Solid things are walls if they are higher than a step and begin below the head: metres above the ground. */
const KNEE = 0.35;
const HEAD = 1.7;
/** Nobody wades deeper than this. */
const SHINS = 0.35;
/** The ground itself is asked for at every so many points: it changes little by little. */
const COARSE = 4;

/** What one question needs until it is answered. Others are asked in between, so each has a sheet of its own. */
class Sheet {
  constructor() {
    const n = SPOTS * SPOTS;
    /** Metres to the nearest wall, and to the animal. */
    this.room = new Float32Array(n);
    this.gap = new Float32Array(n);
    /** 0: no room; 1: room; 2: room only without the animal. */
    this.cells = new Uint8Array(n);
    this.marks = new Int32Array(n);
    this.stack = new Int32Array(n);
    /** Outlines, 4 numbers for each edge; and for each solid the end of its edges and its bounds. */
    this.edges = [];
    this.solids = [];
  }
}

export class Passages {
  /** @param {any} world CollisionWorld, or null: open ground */
  constructor(world) {
    this.world = world;
    /** @type {Sheet[]} */
    this.sheets = [];
    this.probe = undefined;
  }

  /**
   * Would an animal at a place part ground that hangs together?
   * @param {number[]} radii half the widths of the bodies for which that is asked
   * @param {import('./outlines.js').Box & {rest?: import('./outlines.js').Box | null}} box all the room that the animal needs, and what it takes up while it
   *   rests @param {number} x @param {number} z @param {number} yaw @param {number} y height of the ground there
   * @param {Array<{box: import('./outlines.js').Box, x: number, z: number, yaw: number}> | null} [others] animals that are there or will be: like walls
   * @returns {Generator<undefined, boolean, void>}
   */
  *closed(radii, box, x, z, yaw, y, others = null) {
    const sheet = this.sheets.pop() ?? new Sheet();
    const { room, gap } = sheet;
    const most = Math.max(...radii) + SLACK;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const [mx, mz] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
    const [w, l] = [(box.x1 - box.x0) / 2, (box.z1 - box.z0) / 2];
    const side = (extent) => Math.min(SPOTS, Math.ceil((2 * (extent + most + BEYOND)) / STEP) + 1);
    const nx = side(Math.abs(c) * w + Math.abs(s) * l);
    const nz = side(Math.abs(s) * w + Math.abs(c) * l);
    const x0 = x + c * mx + s * mz - ((nx - 1) * STEP) / 2;
    const z0 = z - s * mx + c * mz - ((nz - 1) * STEP) / 2;
    room.fill(most, 0, nx * nz);
    yield* this.#walls(sheet, x0, z0, nx, nz, most, y);
    yield* this.#ground(sheet, x0, z0, nx, nz, y);
    if (others) {
      for (const o of others) {
        if (Math.abs(o.x - x) + Math.abs(o.z - z) > 9) continue;
        for (let j = 0, p = 0; j < nz; j++) for (let i = 0; i < nx; i++, p++) room[p] = Math.min(room[p], gapTo(o.box, o.x, o.z, o.yaw, x0 + i * STEP, z0 + j * STEP));
        yield;
      }
    }
    let closes = false;
    // While it lies there it takes up less than while it gets up; places behind it show then that would be shut off.
    for (const own of box.rest ? [box, box.rest] : [box]) {
      for (let j = 0, p = 0; j < nz; j++) for (let i = 0; i < nx; i++, p++) gap[p] = gapTo(own, x, z, yaw, x0 + i * STEP, z0 + j * STEP);
      for (const radius of radii) {
        yield;
        // What the animal leaves has to be wide enough. And once more with a little less room beside it, for small places.
        closes ||= this.#parted(sheet, nx, nz, radius - SLACK, radius + SLACK) || this.#parted(sheet, nx, nz, radius - SLACK, radius - SLACK);
      }
      if (closes) break;
    }
    this.sheets.push(sheet);
    return closes;
  }

  /** Metres from every point to the nearest wall. */
  *#walls({ room, edges, solids }, x0, z0, nx, nz, most, y) {
    const { world } = this;
    if (!world?.collect) return;
    edges.length = solids.length = 0;
    world.collect(x0 - most, z0 - most, x0 + (nx - 1) * STEP + most, z0 + (nz - 1) * STEP + most, {
      add: (block, i) => {
        if (block.y0[i] > y + HEAD || block.y1[i] < y + KNEE || (block.type[i] === DRAPED && block.a[i] < KNEE)) return;
        if (block.type[i] === CYLINDER) edges.push(block.a[i], block.b[i], block.c[i], 0);
        else for (let e = block.e0[i]; e < block.e1[i]; e++) edges.push(block.ax[e], block.az[e], block.bx[e], block.bz[e]);
        solids.push(edges.length, block.type[i] === CYLINDER ? 1 : 0, block.box[i * 4], block.box[i * 4 + 1], block.box[i * 4 + 2], block.box[i * 4 + 3]);
      },
    });
    yield;
    let work = 0;
    for (let q = 0, from = 0; q < solids.length; from = solids[q], q += 6) {
      const to = solids[q];
      const round = solids[q + 1] === 1;
      const i0 = Math.max(0, Math.ceil((solids[q + 2] - most - x0) / STEP));
      const j0 = Math.max(0, Math.ceil((solids[q + 3] - most - z0) / STEP));
      const i1 = Math.min(nx - 1, Math.floor((solids[q + 4] + most - x0) / STEP));
      const j1 = Math.min(nz - 1, Math.floor((solids[q + 5] + most - z0) / STEP));
      for (let j = j0; j <= j1; j++) {
        const pz = z0 + j * STEP;
        for (let i = i0; i <= i1; i++) {
          const p = j * nx + i;
          if (room[p] === 0) continue;
          const px = x0 + i * STEP;
          if (round) {
            room[p] = Math.min(room[p], Math.max(0, Math.hypot(px - edges[from], pz - edges[from + 1]) - edges[from + 2]));
            continue;
          }
          let least = room[p] * room[p];
          let inside = false;
          for (let e = from; e < to; e += 4) {
            const [ax, az, bx, bz] = [edges[e], edges[e + 1], edges[e + 2], edges[e + 3]];
            const [dx, dz] = [bx - ax, bz - az];
            if (az > pz !== bz > pz && px < ax + (dx * (pz - az)) / dz) inside = !inside;
            const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
            const [u, v] = [px - ax - dx * t, pz - az - dz * t];
            least = Math.min(least, u * u + v * v);
          }
          room[p] = inside ? 0 : Math.sqrt(least);
        }
        work += (i1 - i0 + 1) * (to - from);
        if (work > 24000) { work = 0; yield; }
      }
    }
    yield;
  }

  /** Where the ground is much higher or lower, or deep under water, there is no way either. */
  *#ground({ room }, x0, z0, nx, nz, y) {
    const { world } = this;
    if (!world?.baseAt) return;
    for (let j = 0; j < nz; j += COARSE) {
      for (let i = 0; i < nx; i += COARSE) {
        const base = (this.probe = world.baseAt(x0 + (i + 1.5) * STEP, z0 + (j + 1.5) * STEP, this.probe));
        const water = base.surface?.kind === 'water' && !(base.surface.level === WORLD.seaLevel && base.y > base.surface.level - SHINS);
        if (base.missing === null && !water && Math.abs(base.y - y) < KNEE) continue;
        for (let v = j; v < Math.min(nz, j + COARSE); v++) room.fill(0, v * nx + i, v * nx + Math.min(nx, i + COARSE));
      }
    }
    yield;
  }

  /** Does ground that hangs together without the animal fall into parts with it? For a body that has to keep so far from walls and from the animal. */
  #parted({ room, gap, cells, marks, stack }, nx, nz, wall, beside) {
    const n = nx * nz;
    for (let p = 0; p < n; p++) cells[p] = room[p] < wall ? 0 : gap[p] < beside ? 2 : 1;
    marks.fill(0, 0, n);
    let size = 0;
    let leads = false; // out of the window
    const paint = (from, colour, without) => {
      let top = 0;
      size = 0;
      leads = false;
      stack[top++] = from;
      marks[from] = colour;
      while (top > 0) {
        const p = stack[--top];
        const i = p % nx;
        const j = (p - i) / nx;
        size++;
        if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) leads = true;
        for (let v = Math.max(0, j - 1); v <= Math.min(nz - 1, j + 1); v++) {
          for (let u = Math.max(0, i - 1); u <= Math.min(nx - 1, i + 1); u++) {
            const q = v * nx + u;
            if (marks[q] === colour || cells[q] === 0 || (!without && cells[q] === 2)) continue;
            marks[q] = colour;
            stack[top++] = q;
          }
        }
      }
    };
    // The parts that there are with the animal; then which of them hang together without it.
    const parts = [];
    for (let p = 0, k = 0; p < n; p++) {
      if (cells[p] !== 1 || marks[p] !== 0) continue;
      paint(p, ++k, false);
      if (leads || size * STEP * STEP > SLIVER) parts.push(p);
    }
    for (let k = 0; k < parts.length; k++) {
      paint(parts[k], -1 - k, true);
      for (let j = k + 1; j < parts.length; j++) if (marks[parts[j]] === -1 - k) return true;
    }
    return false;
  }
}
