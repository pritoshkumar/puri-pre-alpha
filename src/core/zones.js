// Ground on which special rules hold: data/world/zones.json, docs/ARCHITECTURE.md section 5.
//
// The rule that matters here is walkOnly: such a zone is for people on foot, and inside it nobody moves faster than
// WORLD.player.walkSpeed unless the zone is named in `mayRun`. The limit itself is enforced by Walker (see pace_keeper.js); this
// file answers where it holds. A permission to run lifts the limit and nothing else: no vehicle, no climbing. What `noVehicles`
// means is the business of the mobility and traffic modules.

import { bounds, pointInPolygon, withWinding } from '../shared/polygon.js';
import { WORLD } from '../shared/world_config.js';

/** Metres by which a border piece is extended at both ends, so that nobody slips through where two of them meet. */
const SEAM = 1e-6;
const NONE = Object.freeze([]);

/**
 * @typedef {object} Zone
 * @property {string} id
 * @property {boolean} walkOnly
 * @property {unknown} noVehicles
 * @property {Array<Array<Array<[number, number]>>>} polygons each [outer, ...holes]
 */

/** Where a way first enters a zone that holds the pace down. */
export class BorderHit {
  constructor() {
    /** @type {Zone | null} */
    this.zone = null;
    /** Unit normal of the border, pointing out of the zone. */
    this.nx = 0;
    this.nz = 0;
  }
}

class Region {
  /** @param {Zone} zone */
  constructor(zone) {
    this.zone = zone;
    this.polygons = zone.polygons;
    this.box = bounds(zone.polygons.flatMap((rings) => rings[0]));
  }

  contains(x, z) {
    const { minX, minZ, maxX, maxZ } = this.box;
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    for (const rings of this.polygons) if (pointInPolygon(x, z, rings)) return true;
    return false;
  }
}

export class Zones {
  /**
   * @param {Zone[]} list content of zones.json
   * @param {{mayRun?: readonly string[]}} [options] mayRun: ids of walk-only zones in which one may run all the same; none unless named
   */
  constructor(list, { mayRun = [] } = {}) {
    for (const zone of list) {
      const ok =
        zone.polygons?.length > 0 &&
        zone.polygons.every((rings) => rings.length > 0 && rings.every((r) => r.length >= 3 && r.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z))));
      // A rule without ground would silently not apply.
      if (!ok) throw new Error(`Zones: zone "${zone.id}" has no usable rings`);
    }
    this.list = list;
    /** Speed limit of these zones in m/s. */
    this.walkSpeed = WORLD.player.walkSpeed;
    this.regions = list.map((zone) => new Region(zone));
    this.walkOnly = this.regions.filter((r) => r.zone.walkOnly === true);
    /** Those of them that hold the pace down. */
    this.slow = this.walkOnly.filter((r) => !mayRun.includes(r.zone.id));
    // Border pieces of the zones that hold the pace down as ax, az, ux, uz, length, wound so that the zone lies to the inside.
    this.borders = this.slow.map(({ polygons }) => {
      const out = [];
      for (const rings of polygons) {
        rings.forEach((ring, k) => {
          const pts = withWinding(ring, k === 0);
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const dx = pts[i][0] - pts[j][0];
            const dz = pts[i][1] - pts[j][1];
            const len = Math.sqrt(dx * dx + dz * dz);
            if (len > 0) out.push(pts[j][0], pts[j][1], dx / len, dz / len, len);
          }
        });
      }
      return Float64Array.from(out);
    });
  }

  /** All zones at a point. @returns {readonly Zone[]} */
  at(x, z) {
    const found = this.regions.filter((r) => r.contains(x, z));
    return found.length ? found.map((r) => r.zone) : NONE;
  }

  /** The walk-only zone at a point, or null: whether one may run there or not. */
  walkOnlyAt(x, z) {
    for (const region of this.walkOnly) if (region.contains(x, z)) return region.zone;
    return null;
  }

  /** The zone at a point that holds the pace down to a walk, or null. */
  slowAt(x, z) {
    for (const region of this.slow) if (region.contains(x, z)) return region.zone;
    return null;
  }

  /** Highest speed on foot at a point in m/s; Infinity where no zone limits it. */
  paceLimitAt(x, z) {
    return this.slowAt(x, z) === null ? Infinity : this.walkSpeed;
  }

  /**
   * Distance from (x, z), which lies outside all zones that hold the pace down, to where the unit direction (dx, dz) first enters one;
   * Infinity if that is more than maxDist away. A way along a border does not enter.
   * @param {BorderHit} [out] receives the zone and the normal of its border there
   */
  borderAhead(x, z, dx, dz, maxDist, out = new BorderHit()) {
    let best = Infinity;
    const x1 = x + dx * maxDist;
    const z1 = z + dz * maxDist;
    for (let r = 0; r < this.slow.length; r++) {
      const { box, zone } = this.slow[r];
      if (Math.max(x, x1) < box.minX || Math.min(x, x1) > box.maxX || Math.max(z, z1) < box.minZ || Math.min(z, z1) > box.maxZ) continue;
      const border = this.borders[r];
      for (let e = 0; e < border.length; e += 5) {
        const ux = border[e + 2];
        const uz = border[e + 3];
        const closing = dz * ux - dx * uz;
        if (closing <= 1e-12) continue;
        const qx = x - border[e];
        const qz = z - border[e + 1];
        const t = (qx * uz - qz * ux) / closing;
        if (t < 0 || t > maxDist || t >= best) continue;
        const along = (qx + dx * t) * ux + (qz + dz * t) * uz;
        if (along < -SEAM || along > border[e + 4] + SEAM) continue;
        best = t;
        out.zone = zone;
        out.nx = uz;
        out.nz = -ux;
      }
    }
    return best;
  }
}
