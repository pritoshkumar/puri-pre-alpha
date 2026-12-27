// What stands in the streets is known from data/world/walls.json, worked out once for the whole town. The solids themselves come with the
// tiles of the collision world when the player gets near, and houses may have changed since that file was made. Whatever a tile brings that
// reaches into the room of a street without being in the file becomes a thing that lies there: vehicles see it, go round it, and share what
// is left (narrows.js). Those that do not fit there take another street.

import { CYLINDER, DRAPED, WATER } from '../../core/solid_block.js';

const { PI, abs, ceil, cos, floor, hypot, max, min, round, sin } = Math;

const AROUND = 160; // m around the player: tiles are loaded up to a little less than that
const LOW = 0.25; // m above the ground: what is lower does not count,
const HIGH = 2; // nor what hangs higher
const INTO = 0.1; // m by which it reaches into the room of a street
const PIECE = 0.3; // m: outlines are looked at in steps of this length
const STRETCH = 24; // m of a street that are looked at together
const LOOKS = 500; // places on outlines that are looked at in one step
const LONG = 6; // m of a street in which everything on one side is one thing
const MOST = 40; // of them at a time

export class Unforeseen {
  /**
   * @param {import('./simulation.js').Simulation} sim
   * @param {import('../../core/collision_world.js').CollisionWorld} world
   * @param {(name: string, pose: {x: number, z: number, yaw: number, length: number, width: number} | null) => void} put see Traffic.setObstacle()
   */
  constructor(sim, world, put) {
    Object.assign(this, { sim, world, put });
    this.version = 0; // of the collision world, when the streets to look at were listed
    /** Stretches of streets, the nearest last; of the two lanes of a street one. @type {Array<{lane: any, k: number, far: number}>} */
    this.queue = [];
    /** Those that have been looked at: with which version of their tiles, and the things found there. @type {Map<any, Array<{version: number, things: string[]} | undefined>>} */
    this.streets = new Map();
    this.count = 0; // things there are now
    // The stretch that is being looked at: samples i0 to i1 of a lane, and how wide it is at most.
    this.lane = null;
    this.k = this.i0 = this.i1 = this.known = 0;
    this.wide = -0;
    this.solids = []; // those near it: block, number,
    this.next = 0; // and which of them comes next
    this.looks = 0;
    this.parts = new Map(); // what has been found there so far: place along the lane and across it, from and to
  }

  /** Go on looking at the stretches near the player, if any tile has come or gone. */
  step() {
    const { sim, world, streets, queue } = this;
    if (world.version !== this.version) {
      this.version = world.version;
      const { x, z } = sim.player;
      const lanes = sim.lanesAround(x, z, AROUND).filter((l) => l.dir > 0 || l.opposite === null);
      queue.length = 0;
      for (const lane of lanes) {
        for (let k = 0, i = 0; i < lane.n; k++, i += ceil(STRETCH / lane.step)) {
          const far = hypot(lane.x[i] - x, lane.z[i] - z);
          if (far < AROUND + STRETCH) queue.push({ lane, k, far });
        }
      }
      queue.sort((a, b) => b.far - a.far);
      const near = new Set(lanes);
      for (const [lane, all] of streets) {
        if (near.has(lane)) continue;
        for (const known of all) this.#forget(known);
        streets.delete(lane);
        if (lane === this.lane) this.lane = null;
      }
    }
    this.looks = 0;
    while (this.lane === null && queue.length > 0 && this.looks++ < 8) this.#begin(queue.pop());
    if (this.lane === null) return;
    while (this.next < this.solids.length && this.looks < LOOKS) {
      this.#outline(this.solids[this.next], this.solids[this.next + 1]);
      this.next += 2;
    }
    if (this.next >= this.solids.length) this.#end();
  }

  /** All that there is to look at, at once: while the page is loading. */
  finish() {
    do this.step();
    while (this.lane !== null || this.queue.length > 0);
  }

  #forget(known) {
    if (known === undefined) return;
    for (const name of known.things) this.put(name, null);
    this.count -= known.things.length;
  }

  #begin({ lane, k }) {
    const n = ceil(STRETCH / lane.step);
    const [i0, i1] = [k * n, min(lane.n, (k + 1) * n)];
    let [x0, z0, x1, z1, wide] = [Infinity, Infinity, -Infinity, -Infinity, 0];
    for (let i = i0; i <= i1; i++) {
      x0 = min(x0, lane.x[i]);
      z0 = min(z0, lane.z[i]);
      x1 = max(x1, lane.x[i]);
      z1 = max(z1, lane.z[i]);
      wide = max(wide, lane.roomL[i], lane.roomR[i]);
    }
    const version = this.world.lastChange(x0 - wide, z0 - wide, x1 + wide, z1 + wide);
    if (!this.streets.has(lane)) this.streets.set(lane, []);
    if (this.streets.get(lane)[k]?.version === version) return;
    Object.assign(this, { lane, k, i0, i1, wide, known: version, next: 0 });
    this.solids.length = 0;
    this.parts.clear();
    this.world.collect(x0 - wide, z0 - wide, x1 + wide, z1 + wide, this);
  }

  /** What CollisionWorld.collect() finds: solid i of a block. */
  add(block, i) {
    const type = block.type[i];
    if (type === WATER || type === DRAPED) return;
    const { box } = block;
    const [x, z] = [(box[i * 4] + box[i * 4 + 2]) / 2, (box[i * 4 + 1] + box[i * 4 + 3]) / 2];
    if (this.#from(x, z) > this.wide + hypot(box[i * 4 + 2] - box[i * 4], box[i * 4 + 3] - box[i * 4 + 1]) / 2) return;
    const ground = this.world.terrain.heightAt(x, z) ?? 0;
    if (block.y1[i] >= ground + LOW && block.y0[i] <= ground + HIGH) this.solids.push(block, i);
  }

  #outline(block, i) {
    if (block.type[i] === CYLINDER) {
      const [x, z, r] = [block.a[i], block.b[i], block.c[i]];
      for (let k = 0; k < 8; k++) this.#point(x + r * cos((k * PI) / 4), z + r * sin((k * PI) / 4));
      return;
    }
    for (let e = block.e0[i]; e < block.e1[i]; e++) {
      const [ax, az, bx, bz] = [block.ax[e], block.az[e], block.bx[e], block.bz[e]];
      const l = hypot(bx - ax, bz - az);
      if (this.#from((ax + bx) / 2, (az + bz) / 2) > this.wide + l / 2) continue;
      const n = max(1, ceil(l / PIECE));
      for (let k = 0; k < n; k++) this.#point(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
    }
  }

  #end() {
    const { lane, k, i0, i1 } = this;
    const all = this.streets.get(lane);
    this.#forget(all[k]);
    const things = [];
    for (const { s0, s1, l0, l1 } of this.parts.values()) {
      if (this.count >= MOST) break;
      const i = min(i1, max(i0, round((s0 + s1) / 2 / lane.step)));
      const [yaw, f, l] = [lane.yaw[i], (s0 + s1) / 2 - i * lane.step, (l0 + l1) / 2];
      const name = `solid:${lane.seg.id} ${k} ${things.length}`;
      this.put(name, { x: lane.x[i] + sin(yaw) * f + cos(yaw) * l, z: lane.z[i] + cos(yaw) * f - sin(yaw) * l, yaw, length: max(0.3, s1 - s0 + 0.1), width: max(0.1, l1 - l0 + 0.04) });
      things.push(name);
      this.count++;
    }
    all[k] = { version: this.known, things };
    this.lane = null;
  }

  /** Distance from the line of the lane; this.at is the nearest of its samples. */
  #from(x, z) {
    const { lane, i0, i1 } = this;
    this.looks++;
    let best = Infinity;
    let at = i0;
    for (let i = i0; ; i = min(i1, i + 5)) {
      const d = (lane.x[i] - x) ** 2 + (lane.z[i] - z) ** 2;
      if (d < best) [best, at] = [d, i];
      if (i === i1) break;
    }
    for (let i = max(i0, at - 4), end = min(i1, at + 4); i <= end; i++) {
      const d = (lane.x[i] - x) ** 2 + (lane.z[i] - z) ** 2;
      if (d < best) [best, at] = [d, i];
    }
    this.at = at;
    return Math.sqrt(best);
  }

  #point(x, z) {
    const { lane, parts } = this;
    this.#from(x, z);
    const i = this.at;
    const [sn, cs] = [sin(lane.yaw[i]), cos(lane.yaw[i])];
    const f = (x - lane.x[i]) * sn + (z - lane.z[i]) * cs;
    const l = (x - lane.x[i]) * cs - (z - lane.z[i]) * sn;
    if (abs(f) > 0.55 * lane.step || l > lane.roomL[i] - INTO || l < INTO - lane.roomR[i]) return;
    const s = i * lane.step + f;
    const key = floor(s / LONG) * 2 + (l + lane.off[i] > 0 ? 1 : 0);
    const part = parts.get(key);
    if (!part) parts.set(key, { s0: s, s1: s, l0: l, l1: l });
    else Object.assign(part, { s0: min(part.s0, s), s1: max(part.s1, s), l0: min(part.l0, l), l1: max(part.l1, l) });
  }
}
