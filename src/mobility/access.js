// Who may use which ground. Works on RoadSegments (docs/ARCHITECTURE.md section 5) and bound restriction zones.
// Whatever is unknown is refused, with a reason that says so.

import { closestOnLine, pointInPolygon } from './native.js';
import { forwardOf, toWorld } from './frame.js';

const OK = Object.freeze({ ok: true, reason: null, zone: null });
const no = (reason, zone = null) => ({ ok: false, reason, zone });

const CYCLABLE = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'road', 'residential', 'living_street', 'service', 'track', 'cycleway']);

/** Least free width over the whole segment: the mapped or modelled street, or less where walls stand closer. */
export function freeWidth(seg) {
  if (!seg.clear?.length) return seg.width;
  return Math.min(seg.width, ...seg.clear.map(([l, r]) => l + r));
}

export class AccessPolicy {
  /**
   * @param {object} input
   * @param {object[]} input.segments RoadSegment[]
   * @param {import('./restrictions.js').Zone[]} input.zones
   * @param {string[]} [input.missing] restrictions without ground, from bindRestrictions()
   */
  constructor({ segments, zones, missing = [] }) {
    /** @type {Map<string, any>} */
    this.segments = new Map(segments.map((s) => [s.id, s]));
    this.missing = missing;
    /** segments per graph node, a loop listed twice. @type {Map<number, any[]>} */
    this.at = new Map();
    for (const seg of segments) for (const n of [seg.n0, seg.n1]) this.at.set(n, [...(this.at.get(n) ?? []), seg]);
    this.zones = zones.map((z) => {
      const points = z.polygons.flatMap((rings) => rings[0]);
      const xs = points.map((p) => p[0]);
      const zs = points.map((p) => p[1]);
      return { ...z, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
    });
  }

  /** False while a restriction that applies has no ground. Vehicle modes must not start then. */
  get ready() {
    return this.missing.length === 0;
  }

  isJunction(node) {
    return (this.at.get(node)?.length ?? 0) >= 3;
  }

  /** Half the width of the widest other street at a node: how far a crossing reaches along `seg` from its centre. */
  crossing(node, seg) {
    return Math.max(0, ...(this.at.get(node) ?? []).filter((s) => s !== seg).map((s) => s.width / 2));
  }

  /** The zone that keeps this class out at a point, or null. */
  zoneAt(x, z, cls) {
    if (cls === 'foot') return null;
    for (const zone of this.zones) {
      if (zone.blocks !== 'all' && !zone.blocks.includes(cls)) continue;
      const [x0, z0, x1, z1] = zone.box;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (zone.polygons.some((rings) => pointInPolygon(x, z, rings))) return zone;
    }
    return null;
  }

  /** The walk-only zone somebody on foot is standing in, or null. */
  walkOnlyAt(x, z) {
    return this.zones.find((zone) => zone.walkOnly && zone.polygons.some((rings) => pointInPolygon(x, z, rings))) ?? null;
  }

  /** Could anything within `margin` of these points be in a zone? Cheap test before looking closely. */
  nearZone(points, margin) {
    return this.zones.some(({ box: [x0, z0, x1, z1] }) => {
      const xs = points.map((p) => p[0]);
      const zs = points.map((p) => p[1]);
      return Math.min(...xs) - margin <= x1 && Math.max(...xs) + margin >= x0 && Math.min(...zs) - margin <= z1 && Math.max(...zs) + margin >= z0;
    });
  }

  /** The zone touched by a vehicle body (corners, side centres, centre), or null. */
  zoneUnder(pose, mode) {
    const w = mode.body.width / 2;
    const l = mode.body.length / 2;
    for (const [left, ahead] of [[0, 0], [w, l], [-w, l], [w, -l], [-w, -l], [w, 0], [-w, 0], [0, l], [0, -l]]) {
      const zone = this.zoneAt(...toWorld(pose, left, ahead), mode.cls);
      if (zone) return zone;
    }
    return null;
  }

  /** May this mode use the segment at all, regardless of zones and direction? */
  segment(seg, mode) {
    if (!this.ready) return no('restriction-data-missing');
    if (seg.steps || seg.cls === 'steps') return no('steps');
    if (seg.tunnel && !seg.covered) return no('tunnel');
    if (mode.motor || mode.cls === 'cycle_rickshaw') {
      if (seg.cls === 'pedestrian' || !seg.motor) return no('no-vehicles');
    } else if (seg.cycle === false) return no('no-cycles');
    else if (seg.cycle !== true) {
      // roads.json has no cycle field yet. `motor: false` on an ordinary street may come from motor_vehicle=no (cycles
      // allowed) or from access=private (nobody allowed); the difference is lost, so the answer is no.
      if (!CYCLABLE.has(seg.cls)) return no('no-cycles');
      if (!seg.motor && seg.cls !== 'cycleway') return no('cycle-access-unknown');
    }
    if (seg.cls === 'motorway') return no('motorway');
    if (freeWidth(seg) < mode.minWidth) return no('too-narrow');
    return OK;
  }

  /** Travel against a one-way street is never allowed. dir: +1 along seg.line, -1 against it. */
  direction(seg, dir) {
    return seg.oneway && seg.oneway !== dir ? no('one-way') : OK;
  }

  /**
   * May a rider be on this spot? `surface` is what CollisionWorld.surfaceAt() says, null for bare terrain.
   * @returns {{ok: boolean, reason: string | null, zone: object | null, seg?: object | null}}
   */
  spot(x, z, mode, surface) {
    if (!this.ready) return no('restriction-data-missing');
    const zone = this.zoneAt(x, z, mode.cls);
    if (zone) return no('restricted-zone', zone);
    if (surface === null || surface.kind !== 'roadway') return surface?.kind === 'earth' ? { ...OK, seg: null } : no('not-a-roadway');
    const seg = surface.seg === null ? null : (this.segments.get(surface.seg) ?? null);
    if (seg === null) return { ...OK, seg: null }; // junction surface: belongs to no single street
    const access = this.segment(seg, mode);
    return access.ok ? { ...OK, seg } : access;
  }

  /**
   * Traffic keeps left. Where is a rider in relation to the middle of a street?
   * @returns {{side: 'left' | 'right' | 'middle', offset: number, dir: 1 | -1, against: boolean}} offset: metres left of the
   *   centre line, seen in the rider's direction; against: the wrong way along a one-way street
   */
  keepLeft(seg, { x, z, yaw }) {
    const near = closestOnLine(x, z, seg.line);
    const a = seg.line[near.index];
    const b = seg.line[near.index + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let ux = (b[0] - a[0]) / len;
    let uz = (b[1] - a[1]) / len;
    const [fx, fz] = forwardOf(yaw);
    const dir = fx * ux + fz * uz >= 0 ? 1 : -1;
    ux *= dir;
    uz *= dir;
    const offset = (x - near.x) * uz - (z - near.z) * ux;
    const side = seg.oneway ? 'left' : offset > 0.15 ? 'left' : offset < -0.15 ? 'right' : 'middle';
    return { side, offset, dir, against: !this.direction(seg, dir).ok };
  }
}
