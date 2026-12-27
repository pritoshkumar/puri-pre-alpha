// Is there room for a parked vehicle among everything that stands in the streets?
//
// Where vehicles stand is decided for the whole town at once, from the streets alone. Houses, walls, gates, stalls, poles and
// trees come later, tile by tile, with the collision world. So every place is looked at once its ground has arrived: the
// vehicle appears only if nothing solid is closer than AROUND to its outline. If something is, the place stays empty.

import { CYLINDER, DRAPED, WATER } from '../../core/solid_block.js';

const { abs, cos, max, min, sin } = Math;

/** What is known about a place. UNKNOWN: its ground, or that of a tile beside it, has not been loaded yet. */
export const [UNKNOWN, FREE, TAKEN] = [0, 1, 2];

const AROUND = 0.15; // m that have to be free around a vehicle
const KERB = 0.25; // m: what is lower does not count
const BESIDE = 1; // m around the outline from which something may reach over from another tile
/** Nobody parks in a pond, on rails or where only people walk. */
const NEVER = new Set(['water', 'rail', 'platform', 'sidewalk', 'median']);

export class Footing {
  /** @param {import('../../core/collision_world.js').CollisionWorld} world */
  constructor(world) {
    this.world = world;
    this.probe = { missing: null, y: 0, terrain: 0, surface: null };
    this.x = this.z = this.sn = this.cs = this.hl = this.hw = this.low = this.high = -0;
    this.hit = false;
  }

  /** @param {{x: number, z: number, yaw: number}} place @param {{length: number, width: number, height: number}} size */
  look({ x, z, yaw }, { length, width, height }) {
    const { world, probe } = this;
    const [sn, cs] = [sin(yaw), cos(yaw)];
    const hl = length / 2 + AROUND;
    const hw = width / 2 + AROUND;
    const rx = abs(sn) * hl + abs(cs) * hw;
    const rz = abs(cs) * hl + abs(sn) * hw;
    for (const [i, k] of CORNERS) if (world.baseAt(x + i * (rx + BESIDE), z + k * (rz + BESIDE), probe).missing === 'tile-not-loaded') return UNKNOWN;
    if (world.baseAt(x, z, probe).missing !== null) return probe.missing === 'tile-not-loaded' ? UNKNOWN : TAKEN;
    if (probe.surface.raised || NEVER.has(probe.surface.kind)) return TAKEN;
    Object.assign(this, { x, z, sn, cs, hl, hw, low: probe.y + KERB, high: probe.y + height + AROUND, hit: false });
    world.collect(x - rx, z - rz, x + rx, z + rz, this);
    return this.hit ? TAKEN : FREE;
  }

  /** Has a tile under this place come or gone since the world had this version? */
  changed({ x, z }, version) {
    return this.world.lastChange(x - 4, z - 4, x + 4, z + 4) > version;
  }

  /** What CollisionWorld.collect() finds: solid i of a block. */
  add(solids, i) {
    if (this.hit) return;
    const type = solids.type[i];
    if (type !== WATER && ((type !== DRAPED && solids.y1[i] < this.low) || solids.y0[i] > this.high)) return;
    this.hit = this.#touches(solids, i);
  }

  #touches(solids, i) {
    const { x, z, sn, cs, hl, hw } = this;
    if (solids.type[i] === CYLINDER) {
      // Round: its middle seen from the vehicle, and the distance to the box.
      const dx = solids.a[i] - x;
      const dz = solids.b[i] - z;
      const f = max(0, abs(dx * sn + dz * cs) - hl);
      const l = max(0, abs(dx * cs - dz * sn) - hw);
      return f * f + l * l < solids.c[i] ** 2;
    }
    for (let e = solids.e0[i], end = solids.e1[i]; e < end; e++) {
      const ax = solids.ax[e] - x;
      const az = solids.az[e] - z;
      const bx = solids.bx[e] - x;
      const bz = solids.bz[e] - z;
      if (crosses(ax * sn + az * cs, ax * cs - az * sn, bx * sn + bz * cs, bx * cs - bz * sn, hl, hw)) return true;
    }
    return solids.contains(i, x, z);
  }
}

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** Does the straight piece from (f0, l0) to (f1, l1) come into the box of half length hl and half width hw around the origin? */
function crosses(f0, l0, f1, l1, hl, hw) {
  let from = 0;
  let to = 1;
  for (const [p, d, h] of [[f0, f1 - f0, hl], [l0, l1 - l0, hw]]) {
    if (abs(d) < 1e-12) {
      if (abs(p) > h) return false;
      continue;
    }
    const a = (-h - p) / d;
    const b = (h - p) / d;
    from = max(from, min(a, b));
    to = min(to, max(a, b));
    if (from > to) return false;
  }
  return true;
}
