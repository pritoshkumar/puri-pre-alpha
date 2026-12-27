// Where a street enters ground that is closed to vehicles (zones.json), something shows why they stop: a row of steel
// barricades, or posts in a narrow lane, just inside the border, with the round sign for "no vehicles". People get through:
// every walking line keeps its 0.75 m on either side, and between the pieces there are 1.3 m.
//
// The festival rule for the whole of Grand Road holds only during the festival and closes nothing here. MODELLED.

import { boxRing, cylinder, prism } from '../shared/colliders.js';
import { closestOnSegment, lineLength, pointAlong } from '../shared/polygon.js';
import { usable } from '../traffic/sim/network.js';
import { FESTIVAL_ZONE, NoGo } from '../traffic/sim/zones.js';
import { walkingLines } from './lines.js';
import { box } from './placing.js';
import { tileKeyAt } from './site.js';
import { BARRICADE } from './steel.js';

export const VEHICLES_TEXT = 'No vehicles beyond this point';
export const POST = Object.freeze({ r: 0.075, height: 0.95 });
export const SIGN_POST = Object.freeze({ r: 0.04, height: 2.95 });
/** Length of a barricade in a row, and the gap between two pieces. */
export const PIECE = 1.8;
const GAP = 1.3;
const FREE = 0.77; // m from a walking line to the outline of anything solid
const INSIDE = BARRICADE.foot + 0.1; // m from the border of the zone to the middle of a piece
const WIDE = 12; // m: on Grand Road the open ground beside the carriageway belongs to the street,
const FACADES = 14; // and the row goes on over it, at most this many metres, up to the houses
const STEP = 0.1;
const CAR = 1.7; // m
const DEEPER = 9; // m behind the row
const AHEAD = 14; // m beyond the end of a street

/** Places where a street goes from open ground into a zone, or ends in front of one: {x, z, dx, dz} with the direction into it. */
function entries(segments, zone) {
  const out = [];
  const ends = new Map();
  for (const seg of segments) {
    const length = lineLength(seg.line);
    const middle = pointAlong(seg.line, length / 2);
    if (!zone.near(middle.x, middle.z, length / 2 + 1)) continue;
    const inside = (u) => {
      const p = pointAlong(seg.line, u);
      return zone.at(p.x, p.z) !== null;
    };
    const from = Math.min(0.3, length / 3);
    let was = inside(from);
    for (let u = from + STEP; u < length - from + STEP; u += STEP) {
      const v = Math.min(u, length - from);
      const now = inside(v);
      if (now !== was) {
        const p = pointAlong(seg.line, v);
        const k = now ? 1 : -1;
        out.push({ x: p.x, z: p.z, dx: p.dx * k, dz: p.dz * k, seg });
      }
      was = now;
    }
    for (const [node, u, k] of [[seg.n0, from, 1], [seg.n1, length - from, -1]]) {
      const p = pointAlong(seg.line, u);
      const arms = ends.get(node) ?? [];
      arms.push({ x: p.x, z: p.z, dx: p.dx * k, dz: p.dz * k, seg, inside: inside(u) });
      ends.set(node, arms);
    }
  }
  for (const arms of ends.values()) {
    for (const { inside, ...arm } of arms) {
      const ahead = (dx, dz) => arms.some((a) => a.seg !== arm.seg && a.dx * dx + a.dz * dz > 0.7);
      if (inside) {
        // The border can lie on a node, between two streets.
        if (arms.some((a) => !a.inside && a.dx * arm.dx + a.dz * arm.dz < 0.5)) out.push(arm);
      } else if (!ahead(-arm.dx, -arm.dz)) {
        // The street ends here, and closed ground may lie straight ahead.
        const d = range(0, AHEAD, STEP).find((v) => zone.at(arm.x - arm.dx * v, arm.z - arm.dz * v) !== null);
        if (d !== undefined) out.push({ x: arm.x - arm.dx * d, z: arm.z - arm.dz * d, dx: -arm.dx, dz: -arm.dz, seg: arm.seg });
      }
    }
  }
  return out;
}

/** Direction into the zone, square to its border at a place on it. */
function borderNormal(zone, { x, z }) {
  let best = null;
  for (const { edges: e } of zone.areas) {
    for (let i = 0; i < e.length; i += 4) {
      const [a, b] = [[e[i], e[i + 1]], [e[i + 2], e[i + 3]]];
      const { dist } = closestOnSegment(x, z, a, b);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 0.5 && (!best || dist < best.dist)) best = { dist, n: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] };
    }
  }
  const [nx, nz] = best.n;
  return zone.at(x + nx, z + nz) !== null ? [nx, nz] : [-nx, -nz];
}

const plans = new WeakMap();

/**
 * All rows of the town, planned from data that every tile has.
 * @returns {Map<string, Array<{kind: 'barricade' | 'sign' | 'post' | 'sign_post', x: number, z: number, yaw: number, w: number,
 *   inner: [number, number]}>>} by tile; inner: place for a post at the end that is nearest to the middle of the street
 */
export function vehicleLimitPlan(zones, roads, graph) {
  let plan = plans.get(zones);
  if (!plan) plans.set(zones, (plan = makePlan(zones, roads, graph)));
  return plan;
}

function makePlan(zones, roads, graph) {
  const zone = new NoGo(zones.filter((z) => z.noVehicles && z.id !== FESTIVAL_ZONE && z.polygons.length));
  const lines = walkingLines(graph, roads);
  const rows = entries(roads.segments.filter((s) => s.inside && usable(s)), zone);
  const plan = new Map();
  const placed = [];
  rows.forEach((row, index) => {
    const { seg } = row;
    /** Places by metres to the left and ahead of the border, looking along a direction. */
    const looking = (dx, dz) => {
      const line = (o, d) => [row.x + dx * d + dz * o, row.z + dz * d - dx * o];
      return { yaw: Math.atan2(-dx, -dz), line, within: (o, d) => [-1, -0.5, 0, 0.5, 1].every((k) => zone.at(...line(o, d + k * INSIDE)) !== null) };
    };
    const street = looking(row.dx, row.dz);
    let across = street;
    let half = seg.width / 2;
    // Far enough inside for the whole width of the carriageway.
    const depth = () => range(INSIDE, 9, STEP).find((d) => range(-seg.width / 2, seg.width / 2, 0.5).every((o) => across.within(o, d))) ?? null;
    let e = depth();
    if (e === null) {
      // The street comes in at a slant: the row follows the border instead.
      const [nx, nz] = borderNormal(zone, row);
      half = Math.min(6, half / Math.max(0.2, Math.abs(nx * row.dx + nz * row.dz)));
      across = looking(nx, nz);
      e = depth();
      if (e === null) return;
    }
    // Another street with a row of its own takes over halfway.
    const own = (x, z) => rows.every((r) => r === row || Math.hypot(r.x - row.x, r.z - row.z) < 0.5 || Math.hypot(x - row.x, z - row.z) <= Math.hypot(x - r.x, z - r.z));
    const free = ({ line, within, yaw }, o, w, d) => {
      const [x, z] = line(o, d);
      if (lines.distance(x, z, FREE + 0.1) < FREE + POST.r || !within(o - w / 2, d) || !within(o + w / 2, d) || !own(x, z)) return false;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < (p.w + w) / 2 + GAP - 0.01)) return false;
      return w < PIECE || lines.clearOf(boxRing(x, z, w / 2, 0.05, yaw), FREE + 0.05) >= FREE;
    };
    const put = ({ line, yaw }, o, w, d, sign) => {
      const [x, z] = line(o, d);
      const kind = w === PIECE ? (sign ? 'sign' : 'barricade') : sign ? 'sign_post' : 'post';
      const item = { kind, x, z, yaw, row: index, seg: seg.id, w, inner: line(o - Math.sign(o) * (w / 2 - POST.r), d) };
      placed.push(item);
      const key = tileKeyAt(x, z);
      if (plan.has(key)) plan.get(key).push(item);
      else plan.set(key, [item]);
    };
    // From the middle of the street outwards, so that the narrowest free ways are those that people use.
    const side = seg.width >= WIDE ? FACADES : 0.9;
    for (const k of [1, -1]) {
      const reach = half + Math.max(k > 0 ? seg.sidewalk.l : seg.sidewalk.r, 0) + side;
      let first = true;
      for (let o = 0; o < reach; ) {
        const w = [PIECE, 2 * POST.r].find((width) => o + width <= reach && free(across, k * (o + width / 2), width, e));
        if (!w) {
          o += 0.05;
          continue;
        }
        put(across, k * (o + w / 2), w, e, first);
        first = false;
        o += w + GAP;
      }
    }
    // Where walking lines run side by side the gap between two pieces is wide. Posts farther in close it for a car.
    const shut = (o) => placed.some((p) => {
      const [x, z] = [p.x - row.x, p.z - row.z];
      const ahead = x * row.dx + z * row.dz;
      return ahead > 0 && ahead < e + DEEPER && Math.abs(x * row.dz - z * row.dx - o) < CAR / 2 + p.w / 2 - 0.05;
    });
    const beside = range(0.1 - CAR / 2, CAR / 2 - 0.1, 0.15).sort((p, q) => Math.abs(p) - Math.abs(q));
    for (const o of range(CAR / 2 - seg.width / 2, seg.width / 2 - CAR / 2, 0.1)) {
      if (shut(o)) continue;
      search: for (let d = INSIDE; d < e + DEEPER - 0.5; d += 0.2) {
        for (const b of beside) {
          if (!free(street, o + b, 2 * POST.r, d)) continue;
          put(street, o + b, 2 * POST.r, d, false);
          break search;
        }
      }
    }
  });
  return plan;
}

const range = (from, to, step) => Array.from({ length: Math.ceil((to - from) / step) + 1 }, (_, i) => Math.min(to, from + i * step));

const PROTO = { barricade: 'street_barricade', sign: 'street_barricade_sign', post: 'street_post', sign_post: 'street_no_vehicles' };

/**
 * What of the rows stands in this tile. A barricade that would come too close to a house, or to something that src/landmarks
 * has put there, becomes a post at its inner end.
 * @param {import('./placing.js').Common} common
 */
export function buildVehicleLimits(out, zones, roads, graph, common) {
  const { site, ground } = out;
  for (const item of vehicleLimitPlan(zones, roads, graph).get(site.key) ?? []) {
    let { kind, x, z, w } = item;
    const { yaw } = item;
    const free = () => site.freeAround(boxRing(x, z, w / 2, 0.05, yaw), 0.4) && !common.obstacleNear(box(x, z, w / 2, 0.05, yaw), 0.25);
    if (!free()) {
      [kind, w] = [kind === 'sign' ? 'sign_post' : 'post', 2 * POST.r];
      [x, z] = item.inner;
      if (!free()) continue;
    }
    const y = ground(x, z) + site.lift(x, z);
    out.instances.push({ proto: PROTO[kind], x, y, z, yaw, src: 'modelled' });
    if (kind === 'barricade' || kind === 'sign') out.colliders.push(prism(boxRing(x, z, w / 2, 0.05, yaw), y, y + BARRICADE.height, 'limit:vehicles'));
    else {
      const { r, height } = kind === 'post' ? POST : SIGN_POST;
      out.colliders.push(cylinder(x, z, r, y, y + height, 'limit:vehicles'));
    }
    if (kind === 'sign' || kind === 'sign_post') {
      out.labels.push({ text: { en: VEHICLES_TEXT }, x, y: y + (kind === 'sign' ? 1.6 : 2.6), z, kind: 'limit', src: 'modelled' });
    }
  }
}
