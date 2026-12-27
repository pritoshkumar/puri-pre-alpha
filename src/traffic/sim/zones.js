// Ground on which no vehicle may be, from data/world/zones.json (docs/ARCHITECTURE.md section 5).
//
// A missing restriction must never turn into an open road: without zones, or without one of the standing zones of Puri,
// bindZones() says so and traffic does not start.

import { pointInPolygon } from '../../shared/polygon.js';

/** Zones that always apply in Puri. */
export const STANDING_ZONES = Object.freeze(['temple-precinct', 'parikrama-walks', 'parikrama-service-lanes', 'grand-road-temple-end']);
export const FESTIVAL_ZONE = 'grand-road-festival';

/**
 * @param {Array<{id: string, noVehicles?: any, polygons: Array<Array<Array<[number, number]>>>}> | null | undefined} zones
 * @param {{festival?: boolean, required?: readonly string[]}} [options]
 * @returns {{ok: boolean, reason: string | null, nogo: NoGo | null}}
 */
export function bindZones(zones, { festival = false, required = STANDING_ZONES } = {}) {
  const no = (reason) => ({ ok: false, reason, nogo: null });
  if (!Array.isArray(zones)) return no('restriction-data-missing: no zones given, so vehicles cannot know where they must not go');
  const wanted = festival ? [...required, FESTIVAL_ZONE] : required;
  const missing = wanted.filter((id) => !zones.some((z) => z.id === id));
  if (missing.length) return no(`restriction-data-missing: ${missing.join(', ')}`);
  const applying = zones.filter((z) => (z.id === FESTIVAL_ZONE ? festival : Boolean(z.noVehicles)));
  const unusable = applying.filter((z) => !(z.polygons?.length > 0) || !z.polygons.every((rings) => rings.length > 0 && rings.every((r) => r.length >= 3)));
  if (unusable.length) return no(`restriction-data-missing: no ground given for ${unusable.map((z) => z.id).join(', ')}`);
  return { ok: true, reason: null, nogo: new NoGo(applying) };
}

/** The union of the zones that keep vehicles out. */
export class NoGo {
  constructor(zones) {
    this.areas = zones.flatMap((zone) =>
      zone.polygons.map((rings) => {
        const xs = rings[0].map((p) => p[0]);
        const zs = rings[0].map((p) => p[1]);
        const edges = [];
        for (const ring of rings) ring.forEach((p, i) => edges.push(p[0], p[1], ...ring[(i + 1) % ring.length]));
        return { id: zone.id, rings, edges: Float64Array.from(edges), x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
      }),
    );
  }

  /** Could anything within `margin` of the point be inside? */
  near(x, z, margin) {
    for (const a of this.areas) if (x > a.x0 - margin && x < a.x1 + margin && z > a.z0 - margin && z < a.z1 + margin) return true;
    return false;
  }

  /** @returns {string | null} id of the zone at a point */
  at(x, z) {
    for (const a of this.areas) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && pointInPolygon(x, z, a.rings)) return a.id;
    return null;
  }

  /** Free distance from a point in direction (dx, dz), a unit vector, up to `max`. */
  distance(x, z, dx, dz, max) {
    let best = max;
    for (const a of this.areas) {
      if (x < a.x0 - max || x > a.x1 + max || z < a.z0 - max || z > a.z1 + max) continue;
      const e = a.edges;
      for (let i = 0; i < e.length; i += 4) {
        const ex = e[i + 2] - e[i];
        const ez = e[i + 3] - e[i + 1];
        const det = ex * dz - ez * dx;
        if (Math.abs(det) < 1e-12) continue;
        const wx = e[i] - x;
        const wz = e[i + 1] - z;
        const t = (ex * wz - ez * wx) / det;
        const u = (dx * wz - dz * wx) / det;
        if (t >= 0 && t < best && u >= -1e-9 && u <= 1 + 1e-9) best = t;
      }
    }
    return best;
  }

  /**
   * Does a rectangle (centre, heading as sine and cosine of the yaw, half length and half width) touch the ground of a zone?
   * @returns {string | null} id of the zone
   */
  touches(x, z, sin, cos, halfLength, halfWidth) {
    const reach = Math.hypot(halfLength, halfWidth);
    for (const a of this.areas) {
      if (x < a.x0 - reach || x > a.x1 + reach || z < a.z0 - reach || z > a.z1 + reach) continue;
      const e = a.edges;
      for (let i = 0; i < e.length; i += 4) {
        // The edge in the frame of the rectangle: l to the left, f ahead.
        const ax = e[i] - x;
        const az = e[i + 1] - z;
        const bx = e[i + 2] - x;
        const bz = e[i + 3] - z;
        const l0 = ax * cos - az * sin;
        const f0 = ax * sin + az * cos;
        const dl = bx * cos - bz * sin - l0;
        const df = bx * sin + bz * cos - f0;
        // Clip against the four sides.
        let t0 = 0;
        let t1 = 1;
        let hit = true;
        for (let k = 0; k < 4 && hit; k++) {
          const p = k === 0 ? -dl : k === 1 ? dl : k === 2 ? -df : df;
          const q = k === 0 ? l0 + halfWidth : k === 1 ? halfWidth - l0 : k === 2 ? f0 + halfLength : halfLength - f0;
          if (Math.abs(p) < 1e-12) hit = q >= 0;
          else {
            const t = q / p;
            if (p < 0) t0 = Math.max(t0, t);
            else t1 = Math.min(t1, t);
            hit = t0 <= t1;
          }
        }
        if (hit) return a.id;
      }
      if (pointInPolygon(x, z, a.rings)) return a.id;
    }
    return null;
  }
}
