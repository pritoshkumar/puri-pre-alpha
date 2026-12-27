// Legal routes for passenger rides over the mapped street network. The planner only decides WHERE a vehicle may go and
// how fast; native traffic drives it there (see ride_host.js).
//
// Rules: connections come from shared graph nodes only; one-way streets are respected; vehicles keep left and leave from,
// and stop at, the left kerb; no U-turns; nothing of the vehicle body may enter a restricted zone. When a destination
// cannot be reached, the ride ends at the nearest legal stop and the plan says how far that is.

import { closestOnLine } from './native.js';
import { clamp, forwardOf, leftOf } from './frame.js';
import { streetCap } from './modes.js';
import { Path, SpeedProfile, curve, offsetLeft } from './path.js';

/** MODELLED distances in metres. */
const JUNCTION_CLEAR = 6; // no stopping closer to the edge of a crossing street
const TURN_ROOM = 2; // lanes end this far before the crossing street, and begin this far behind it
const MERGE = 8; // from the kerb into the lane
const TAPER = 15; // from the lane to the kerb
const MIN_RIDE = 12;
const YIELD_SPEED = 3; // m/s when entering a junction
const SIDE_GAP = 0.3; // between vehicle and wall
const STEP_OUT = 0.75; // room to get out at the kerb

const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

class Heap {
  constructor() {
    this.items = [];
  }
  push(key, item) {
    const a = this.items;
    let i = a.push({ key, item }) - 1;
    for (; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p].key <= a[i].key) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        let m = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < a.length && a[c].key < a[m].key) m = c;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Metres left of the centre line at which a vehicle travels and at which it stops; null when it does not fit. */
export function lanePosition(seg, dir, mode) {
  const half = mode.body.width / 2;
  const w = seg.width;
  const room = seg.clear?.length ? Math.min(...seg.clear.map(([l, r]) => (dir > 0 ? l : r))) : 30;
  if (room < half + SIDE_GAP || w < mode.minWidth) return null;
  const edge = w / 2 - half - 0.25;
  const usual = seg.oneway || w > 7 ? w / 2 - Math.max(1.75, half + 0.5) : w / 4;
  const lane = clamp(Math.min(usual, edge, room - half - SIDE_GAP), 0, 60);
  const kerb = Math.max(lane, Math.min(edge, room - half - STEP_OUT));
  return { lane, kerb };
}

export class RoutePlanner {
  /** @param {{segments: object[], policy: import('./access.js').AccessPolicy}} input RoadSegment[] as in roads.json */
  constructor({ segments, policy }) {
    this.segments = segments;
    this.policy = policy;
    this.cache = new Map();
  }

  /** One direction of a segment as this mode would drive it, or null when it may not. */
  #lane(seg, dir, mode) {
    const key = `${mode.id} ${dir} ${seg.id}`;
    if (this.cache.has(key)) return this.cache.get(key);
    let lane = null;
    if (this.policy.segment(seg, mode).ok && this.policy.direction(seg, dir).ok) {
      const pos = lanePosition(seg, dir, mode);
      const line = pos && offsetLeft(dir > 0 ? seg.line : seg.line.slice().reverse(), pos.lane);
      if (line && Math.hypot(line.at(-1)[0] - line[0][0], line.at(-1)[1] - line[0][1]) + line.length > 2.1) {
        const path = new Path(line);
        const blocked = [];
        const close = this.policy.nearZone(path.points, mode.body.length);
        for (let s = 0; close; s = Math.min(path.length, s + 1)) {
          if (this.policy.zoneUnder(path.at(s), mode)) blocked.push(s);
          if (s === path.length) break;
        }
        const [begin, end] = dir > 0 ? [seg.n0, seg.n1] : [seg.n1, seg.n0];
        const trim = (node) => Math.min(0.45 * path.length, this.policy.crossing(node, seg) + TURN_ROOM);
        const clear = this.policy.isJunction(end) ? this.policy.crossing(end, seg) + JUNCTION_CLEAR : 0.5;
        lane = {
          key, seg, dir, path, blocked, end,
          length: path.length,
          shift: pos.kerb - pos.lane,
          speed: Math.min(mode.cruise, streetCap(seg, mode)),
          trim0: trim(begin),
          trim1: trim(end),
          // How far along the lane one may stop.
          last: path.length - clear - mode.body.length / 2,
        };
      }
    }
    this.cache.set(key, lane);
    return lane;
  }

  /** Distance along the lane at which the first restricted ground after s begins. */
  #barrier(lane, s) {
    return lane.blocked.find((b) => b >= s) ?? Infinity;
  }

  /** The lane a vehicle standing or driving at this pose is on: right direction, right side, usable. */
  laneAt(pose, mode) {
    const [fx, fz] = forwardOf(pose.yaw);
    let best = null;
    for (const seg of this.segments) {
      const near = closestOnLine(pose.x, pose.z, seg.line);
      if (near.dist > seg.width / 2 + 1 || (best && near.dist >= best.dist)) continue;
      const a = seg.line[near.index];
      const b = seg.line[near.index + 1];
      const along = ((b[0] - a[0]) * fx + (b[1] - a[1]) * fz) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
      if (Math.abs(along) < 0.7) continue;
      const lane = this.#lane(seg, along > 0 ? 1 : -1, mode);
      if (lane) best = { lane, dist: near.dist, s: closestOnLine(pose.x, pose.z, lane.path.points).along };
    }
    return best;
  }

  #kerbPose(lane, s) {
    const p = lane.path.at(s);
    const [lx, lz] = leftOf(p.yaw);
    return { x: p.x + lx * lane.shift, z: p.z + lz * lane.shift, yaw: p.yaw };
  }

  /** Legal stop nearest to `wish` within [from, to], or null. */
  #stop(lane, wish, from, to, mode) {
    if (to < from || lane.seg.bridge) return null;
    const w = clamp(wish, from, to);
    for (let d = 0; d <= 40; d++) {
      for (const s of d === 0 ? [w] : [w - d, w + d]) {
        if (s < from || s > to) continue;
        const pose = this.#kerbPose(lane, s);
        if (!this.policy.zoneUnder(pose, mode)) return { s, pose };
      }
    }
    return null;
  }

  /**
   * @param {object} request
   * @param {import('./modes.js').VehicleMode} request.mode
   * @param {{x: number, z: number, yaw: number, exit?: {x: number, z: number, yaw: number}}} request.from where the vehicle is
   *   now; exit: where it joins the street, when it waits in a bay of a stand and finds the way out of there by itself
   * @param {number} [request.speed] and how fast it is moving
   * @param {{x: number, z: number}} [request.to] destination
   * @param {number} [request.stopAfter] instead of `to`: first legal stop at least this many metres ahead
   * @param {number} [request.maxGap] longest acceptable straight distance between the last stop and the destination
   */
  plan({ mode, from, speed = 0, to = null, stopAfter = null, maxGap = 500 }) {
    if (!this.policy.ready) return fail('restriction-data-missing', { missing: this.policy.missing });
    const here = this.policy.zoneUnder(from, mode);
    if (here) return fail('start-in-restricted-zone', { zone: here.id });
    from = from.exit ?? from;
    const start = this.laneAt(from, mode);
    if (!start) return fail('not-on-a-usable-street');

    // Cheapest way to the start of every lane; cost in seconds.
    const cost = new Map();
    const via = new Map();
    const heap = new Heap();
    const first = Math.max(stopAfter ?? MIN_RIDE, MIN_RIDE);
    let best = null;
    const wishOf = (lane) => (to ? closestOnLine(to.x, to.z, lane.path.points).along : 0);
    const gapOf = (stop) => Math.hypot(stop.pose.x - to.x, stop.pose.z - to.z);
    const consider = (lane, previous, metres, s0, lo) => {
      const hi = Math.min(lane.last, this.#barrier(lane, s0) - mode.body.length / 2 - 1);
      const from0 = stopAfter === null ? lo : Math.max(lo, s0 + stopAfter - metres);
      const stop = this.#stop(lane, stopAfter === null ? wishOf(lane) : from0, from0, hi, mode);
      // A slightly longer walk is accepted when it saves a long detour (e.g. to the other side of the road).
      if (!stop) return;
      const ridden = metres + stop.s - s0;
      const score = to ? gapOf(stop) + 0.02 * ridden : ridden;
      if (!best || score < best.score) best = { lane, previous, stop, score };
    };

    const leave = (lane, s0, base, metres) => {
      if (this.#barrier(lane, s0) !== Infinity) return;
      const time = base + (lane.length - s0) / lane.speed;
      const total = metres + lane.length - s0;
      for (const seg of new Set(this.policy.at.get(lane.end) ?? [])) {
        for (const dir of [1, -1]) {
          if ((dir > 0 ? seg.n0 : seg.n1) !== lane.end) continue;
          const next = this.#lane(seg, dir, mode);
          if (!next || next.blocked[0] < next.trim0 + 1) continue;
          const turn = Math.cos(next.path.yaws[0] - lane.path.yaws.at(-1));
          if (turn < -0.94) continue; // hairpins, and with them every U-turn
          if (time >= (cost.get(next.key) ?? Infinity)) continue;
          cost.set(next.key, time);
          via.set(next.key, lane);
          heap.push(time, { lane: next, metres: total });
        }
      }
    };

    consider(start.lane, null, 0, start.s, start.s + first);
    leave(start.lane, start.s, 0, 0);
    while (heap.items.length) {
      const { key, item } = heap.pop();
      if (key > cost.get(item.lane.key)) continue;
      if (stopAfter !== null && best && item.metres > best.score) continue;
      consider(item.lane, via.get(item.lane.key), item.metres, 0, item.lane.trim0 + 6);
      leave(item.lane, 0, key, item.metres);
    }
    if (!best) return fail(this.#barrier(start.lane, start.s) < Infinity ? 'blocked-by-restricted-zone' : 'no-legal-stop');
    const gap = to ? gapOf(best.stop) : 0;
    if (gap > maxGap) return fail('no-legal-stop-near-destination', { gap });

    // `via` may loop back onto the start lane only through a real circuit, so walking it terminates at `previous` = start.
    const lanes = [best.lane];
    if (best.previous) {
      for (let lane = best.previous; ; lane = via.get(lane.key)) {
        lanes.unshift(lane);
        if (lane === start.lane || !via.has(lane.key)) break;
      }
    }
    return this.#assemble({ mode, from, speed, lanes, s0: start.s, stop: best.stop, to, gap });
  }

  #assemble({ mode, from, speed, lanes, s0, stop, to, gap }) {
    const points = [[from.x, from.z]];
    const marks = []; // {at: index into points, seg, junction}
    const merge = Math.max(MERGE, speed * 1.5);
    let pose = { ...from };
    const curveTo = (target) => {
      points.push(...curve(pose, target));
      pose = target;
    };
    const follow = (lane, a, b) => {
      if (b - a < 0.05) return;
      points.push(...lane.path.slice(a, b).slice(1));
      pose = lane.path.at(b);
    };
    lanes.forEach((lane, k) => {
      const isLast = k === lanes.length - 1;
      marks.push({ point: points.length - 1, seg: lane.seg, dir: lane.dir });
      const end = isLast ? stop.s : lane.length - lane.trim1;
      let s = k === 0 ? s0 : lane.trim0;
      if (k > 0) curveTo(lane.path.at(s));
      if (k === 0) {
        if (isLast && end - s <= merge + TAPER) {
          curveTo(stop.pose);
          return;
        }
        if (end - s < 2) return; // so close to the junction that the turn starts right here
        s = Math.min(end, s + merge);
        curveTo(lane.path.at(s));
      }
      if (!isLast) follow(lane, s, end);
      else {
        const taper = Math.min(TAPER, end - s);
        follow(lane, s, end - taper);
        curveTo(stop.pose);
      }
    });

    const path = new Path(points);
    // Curves cut corners: check the finished path, not just its parts.
    for (let s = 0; ; s = Math.min(path.length, s + 1)) {
      const zone = this.policy.zoneUnder(path.at(s), mode);
      if (zone) return fail('path-touches-restricted-zone', { zone: zone.id });
      if (s === path.length) break;
    }
    // Path drops repeated points, so find the marks by distance along the raw points.
    const raw = [0];
    for (let i = 1; i < points.length; i++) raw.push(raw[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const legs = marks.map(({ point, seg, dir }, k) => ({
      seg: seg.id, dir, s0: raw[point], s1: k + 1 < marks.length ? raw[marks[k + 1].point] : path.length,
      cap: Math.min(mode.cruise, streetCap(seg, mode)),
    }));
    const yields = legs.slice(1).flatMap((leg, k) => {
      const node = lanes[k].end;
      return this.policy.isJunction(node) ? [{ s: leg.s0, node }] : [];
    });
    const capAt = (s) => {
      const leg = legs.find((l) => s < l.s1) ?? legs.at(-1);
      return yields.some((y) => Math.abs(s - y.s) < 3) ? Math.min(YIELD_SPEED, leg.cap) : leg.cap;
    };
    return {
      ok: true, reason: null, mode: mode.id, path, legs, yields,
      speed: new SpeedProfile(path, capAt, mode, speed),
      length: path.length,
      end: stop.pose,
      destination: to ? { x: to.x, z: to.z } : null,
      gap, // straight metres left between the stop and the destination; the walk is up to the player
    };
  }
}
