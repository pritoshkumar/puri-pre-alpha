// Where shops may stand with their goods on the roadway: the outer strip of Grand Road at the end that is closed to vehicles all
// year. An ASSUMPTION that rests on another one: that the road is closed there on ordinary days is modelled as well (zones.json).
// Only for what belongs to the shops behind it, never for stalls of their own. The carriageway below stays as it is on the map.

import { bounds } from '../shared/polygon.js';
import { Pieces, Region, isGrandRoad } from './lines.js';

export const SPILL = Object.freeze({
  zone: 'grand-road-temple-end', // this one only: other ground without vehicles, like the walks around the temple, stays free
  deep: 2.2, // m from the edge of the carriageway
  free: 9, // m of it that stay free in one piece, with goods on both sides
  mouth: 1, // m to every other street and path
  turn: 12, // m to where Grand Road opens to vehicles: they stop and turn there
  stop: 5, // m to where a side street does: rides begin and end there
  plaza: 25, // m to the barricades before the Lion Gate
});

/** Where a line crosses the outline of an area. */
function* borders(line, area) {
  let was = null;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let k = 0; k <= n; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      const now = area.has(...p);
      if (was !== null && now !== was) yield p;
      was = now;
    }
  }
}

export class Spill {
  /** @param {{roads: any, zones: any[], plaza?: Array<[number, number]>}} town plaza: points of the barricades before the Lion Gate */
  constructor({ roads, zones, plaza = [] }) {
    const polygons = zones.find((z) => z.id === SPILL.zone)?.polygons ?? [];
    this.area = new Region(polygons);
    this.road = new Pieces();
    this.others = new Pieces();
    /** @type {Array<{x: number, z: number, r: number}>} */
    this.keepOff = plaza.map(([x, z]) => ({ x, z, r: SPILL.plaza }));
    if (!polygons.length) return;
    const b = (this.box = bounds(polygons.flatMap((rings) => rings[0])));
    for (const s of roads.segments) {
      const l = bounds(s.line);
      if (l.minX > b.maxX + 20 || l.maxX < b.minX - 20 || l.minZ > b.maxZ + 20 || l.maxZ < b.minZ - 20) continue;
      const wide = isGrandRoad(s) && s.width - 2 * SPILL.deep >= SPILL.free;
      (wide ? this.road : this.others).add(s.line, s.width / 2, s.id);
      if (s.motor && !s.steps) for (const [x, z] of borders(s.line, this.area)) this.keepOff.push({ x, z, r: wide ? SPILL.turn : SPILL.stop });
    }
  }

  /** May goods of a shop stand on all of this ground, although a carriageway is below it? @param {import('./placing.js').Outline} o */
  holds(o) {
    const b = this.box;
    if (!b || o.x < b.minX || o.x > b.maxX || o.z < b.minZ || o.z > b.maxZ) return false;
    const ring = o.ring ?? [[o.x - o.r, o.z - o.r], [o.x + o.r, o.z - o.r], [o.x + o.r, o.z + o.r], [o.x - o.r, o.z + o.r]];
    return ring.every(([x, z]) => this.area.has(x, z)) && this.road.clearOf(ring, 1) >= -SPILL.deep
      && this.others.clearOf(ring, SPILL.mouth) >= SPILL.mouth && !this.keepOff.some((k) => Math.hypot(k.x - o.x, k.z - o.z) < k.r + o.r);
  }
}
