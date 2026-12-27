// Rides for the player. RideHost has the methods that the mobility module asks for (src/mobility/ride_host.js lists and checks
// them): vehiclesNear() lists the vehicles around a place, state() says where one is and what it does, hold() keeps it standing
// for the player, start() has it drive a planned path, or another one while it is under way, release() gives it back to the
// traffic. On top of these there is hail(), which asks a free rickshaw in passing traffic to pull over.
//
// During a ride the vehicle follows the path of the plan under its speed profile, but it stays part of the traffic: it
// waits its turn at crossings, brakes for whatever is in front, and goes round vehicles standing at the kerb, which the
// planner does not know about. That takes it sideways off the planned line for a few metres; it always returns to it.
//
// Nor does the planner know about rows of parked two-wheelers. Where a ride ends beside some, they are cleared away while
// nobody can see it; otherwise the vehicle stops as far from them as somebody needs to step out. A stop that is wanted on the
// way is refused where even that does not help: the mobility module then asks again a little further on.
//
// A vehicle in the bay of a stand is on no street. Its state then has an `exit`: the pose at which its way out joins one. The
// ride is planned from there, and the vehicle drives there first.

import { SPECS } from '../specs.js';
import { OBSTACLE, VEHICLE, apart } from './bodies.js';
import { Track, wrap } from './network.js';
import { SPEED, Stop } from './simulation.js';

const { abs, ceil, cos, floor, hypot, max, min, round, sin } = Math;

const CROSSING_ROOM = 0.8; // m on either side of the planned line inside a crossing,
const AHEAD = 0.35; // radians: a way through it that turns less than this goes straight on
const WIDEST = 6; // m that a ride may be off its line on Grand Road
const LEAVE_ROOM = 4.5; // m of free road a waiting rickshaw needs ahead to be able to set off
const WAIT_HAILED = 40; // s a hailed rickshaw waits for the player to come
const WAIT_AFTER = 45; // s it stays after a ride
// Where somebody steps out: seen from the middle of the vehicle and from its left side, as places.js of the mobility module tries it.
const DOORS = [-0.5, -0.1, -0.9, 0.3, -1.3];
const BESIDE = [0.42, 0.62, 0.82, 1.12];
const PERSON = 0.31; // m around him that have to be free
/** How far before the end of its plan and to the right of it a vehicle may stop, best first; the contract allows 1.5 m. */
const STOPS = [0, 0.5, 1].flatMap((sooner) => Array.from({ length: 15 }, (_, i) => ({ sooner, aside: i / 10 })))
  .filter(({ sooner, aside }) => hypot(sooner, aside) < 1.42).sort((a, b) => a.aside + 0.7 * a.sooner - b.aside - 0.7 * b.sooner);
const HERE = [{ sooner: 0, aside: 0 }];
const OPEN = 3.5; // m of free road ahead with which one who waits at the kerb can drive off
const AISLE_SPEED = 2.8; // m/s on the way out of a stand,
const JOIN_SPEED = 1.5; // and where it joins the street
const SHY = 0.12; // m between a ride and closed ground beside its line, where there is room for that,
const SHY_HOUSE = 0.18; // and a house: the planner does not know which of them reach into the street
const HOUSES = 2.5; // m to the side up to which it looks for a way past them in a crossing
const SHY_REACH = 3; // m before and after such a place over which it moves aside
const ROUNDED = 2.5; // m before and after a corner of the planned line over which it is rounded
const PATIENCE = 12; // s in all that a ride waits near its end to be let in at the kerb
const PULLS_IN = 18; // m before the end of a ride where it may come to the kerb

/** Types whose names are ids of passenger modes in the mobility module. */
const PASSENGER = new Set(['auto_rickshaw', 'battery_rickshaw', 'cycle_rickshaw']);

/** Evenly spaced points with the corners between them rounded: each is the middle of those up to `half` places before and after it. */
function rounded(points, half) {
  const sums = [[0, 0]];
  for (const [x, z] of points) sums.push([sums.at(-1)[0] + x, sums.at(-1)[1] + z]);
  return points.map((_, i) => {
    const m = min(half, i, points.length - 1 - i);
    return [0, 1].map((c) => (sums[i + m + 1][c] - sums[i - m][c]) / (2 * m + 1));
  });
}

/**
 * The planned path as a track with the room beside it, the lane under it, and its crossings.
 * @param {import('./stand.js').Way | null} way what comes before the path @param {number} hw half the width of the vehicle
 */
function trackOf(network, plan, way, hw) {
  const n = max(1, round(plan.path.length / 0.5));
  const dense = rounded(Array.from({ length: n + 1 }, (_, i) => {
    const p = plan.path.at((plan.path.length * i) / n);
    return [p.x, p.z];
  }), round((ROUNDED * n) / plan.path.length));
  const start = way ? way.line.length - 1 : 0; // the first of these points
  if (way) dense.unshift(...way.line.slice(0, -1));
  const [track] = Track.sample('plan', dense, 0.5);
  // The rounded line is a little shorter: how far each point is along this one, and along the plan, negative before that begins.
  const here = [0];
  for (let i = 1; i < dense.length; i++) here.push(here[i - 1] + hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const there = here.map((d, i) => (i < start ? d - here[start] : (plan.path.length * (i - start)) / n));
  track.planned = new Float64Array(track.n + 1);
  for (let i = 0, j = 0; i <= track.n; i++) {
    while (j + 2 < here.length && here[j + 1] < i * track.step) j++;
    track.planned[i] = there[j] + ((there[j + 1] - there[j]) * (i * track.step - here[j])) / max(1e-9, here[j + 1] - here[j]);
  }
  track.off = new Float64Array(track.n + 1).fill(CROSSING_ROOM);
  track.roomL.fill(CROSSING_ROOM);
  track.roomR.fill(CROSSING_ROOM);
  track.laneAt = new Array(track.n + 1).fill(null);
  track.laneS = new Float64Array(track.n + 1);
  track.laneE = new Float64Array(track.n + 1);
  track.gates = [];
  const straight = new Map(); // see widen()
  let left = -1; // last sample on the street before, and its place there
  let outside = true; // it has not come onto the carriageway yet: until then the line itself is always free to use
  const at = (s) => {
    const f = min(n, max(0, (s * n) / plan.path.length));
    const j = start + min(n - 1, floor(f));
    return (here[j] + (here[j + 1] - here[j]) * (f - floor(min(n - 1, f)))) / track.step;
  };
  plan.legs.forEach((leg, k) => {
    const lane = network.bySegment.get(leg.seg)?.[leg.dir > 0 ? 0 : 1];
    const i0 = max(0, ceil(at(leg.s0)));
    const i1 = min(track.n, k + 1 === plan.legs.length ? track.n : floor(at(leg.s1)));
    let first = -1;
    if (lane) {
      let j = 0;
      let best = Infinity;
      for (let q = 0; q <= lane.n; q++) {
        const d = hypot(lane.x[q] - track.x[i0], lane.z[q] - track.z[i0]);
        if (d < best) {
          best = d;
          j = q;
        }
      }
      for (let i = i0; i <= i1; i++) {
        const far = (q) => hypot(lane.x[q] - track.x[i], lane.z[q] - track.z[i]);
        while (j < lane.n && far(j + 1) <= far(j)) j++;
        const dx = track.x[i] - lane.x[j];
        const dz = track.z[i] - lane.z[j];
        const f = dx * sin(lane.yaw[j]) + dz * cos(lane.yaw[j]);
        const l = dx * cos(lane.yaw[j]) - dz * sin(lane.yaw[j]);
        if ((j === 0 && f < -0.3) || (j === lane.n && f > 0.6)) continue; // in the crossing
        if (first < 0) first = i;
        track.laneAt[i] = lane;
        track.laneS[i] = j * lane.step + f;
        track.laneE[i] = l;
        track.roomL[i] = lane.roomL[j] - l;
        track.roomR[i] = lane.roomR[j] + l;
        track.off[i] = lane.oneway ? track.roomR[i] : lane.off[j] + l;
        if (lane.grand) for (const room of [track.roomL, track.roomR, track.off]) room[i] = min(room[i], WIDEST + hw);
        outside &&= track.roomL[i] < hw + 0.1 || track.roomR[i] < hw + 0.12;
        if (outside) {
          track.roomL[i] = max(track.roomL[i], hw + 0.1);
          track.roomR[i] = max(track.roomR[i], hw + 0.12);
          track.off[i] = max(track.off[i], hw + 0.06);
        }
      }
    }
    const last = left; // of the street before
    left = i1;
    while (left > i0 && track.laneAt[left] !== lane) left--;
    if (k === 0) return;
    const old = network.bySegment.get(plan.legs[k - 1].seg)?.[plan.legs[k - 1].dir > 0 ? 0 : 1] ?? null;
    // Every crossing where the others wait for each other, whether or not the plan asks to give way there.
    const mark = plan.yields.find((y) => abs(y.s - leg.s0) < 1e-6);
    const node = old?.node.controlled ? old.node : mark && network.nodes.get(mark.node);
    if (!node) return;
    const a = min(track.n - 1, i0);
    const b = min(track.n, max(a + 1, first < 0 ? a + ceil(8 / track.step) : first));
    const turn = new Track('turn', b - a, track.step);
    Object.assign(turn, {
      node, from: old, to: lane ?? null, x: track.x.subarray(a, b + 1), z: track.z.subarray(a, b + 1), yaw: track.yaw.subarray(a, b + 1), rank: old?.rank ?? 1,
      bend: wrap(track.yaw[b] - track.yaw[a]), brief: true,
    });
    for (let i = a; i <= b; i++) turn.kMax = max(turn.kMax, abs(track.k[i]));
    // The line where one waits is the one of the street, wherever the plan lets the turn begin.
    const known = old && last >= 0 && track.laneAt[last] === old;
    const line = known ? last * track.step + old.length - old.pull - track.laneS[last] : a * track.step - (old?.pull ?? 0);
    track.gates.push({ turn, s0: a * track.step, s1: b * track.step, pull: max(0, a * track.step - line) });
    if (known && old.grand && lane?.grand && first >= 0 && abs(turn.bend) < AHEAD) straight.set(turn, [last, b]);
  });
  widen(track, straight, hw);
  // The room of a street leaves out the places of those who park there. At its end a ride drives up to the kerb between them.
  for (let i = max(0, track.n - round(PULLS_IN / track.step)); i <= track.n; i++) track.roomL[i] = max(track.roomL[i], hw + 0.2);
  return track;
}

/**
 * Straight on along Grand Road a ride may pass a crossing wherever it is across the street, as everybody does; the way it asks
 * for is moved there, see Crossings. `straight`: such turns with the last sample before and the first one after the crossing.
 */
function widen(track, straight, hw) {
  const { gates, roomL, roomR, off } = track;
  for (let g = 0; g < gates.length; ) {
    let end = g + 1;
    while (end < gates.length && gates[end].turn.node.hub === gates[g].turn.node.hub) end++;
    const same = gates.slice(g, end).map(({ turn }) => ({ turn, ends: straight.get(turn) }));
    g = end;
    if (!same.every(({ ends }) => ends)) continue;
    const [i0, i1] = [same[0].ends[0], same.at(-1).ends[1]];
    let [l, r] = [Infinity, Infinity];
    for (const { ends } of same) for (const i of ends) [l, r] = [min(l, roomL[i]), min(r, off[i])];
    const [lo, hi] = [hw + 0.12 - r, l - hw - 0.1];
    if (lo > 0 || hi < 0) continue;
    for (let i = i0 + 1; i < i1; i++) {
      if (track.laneAt[i] !== null) continue;
      roomL[i] = l;
      roomR[i] = off[i] = r;
    }
    for (const { turn, ends } of same) turn.wide = { lo, hi, from: ends[0] + 1, to: ends[1] - 1, room: CROSSING_ROOM };
  }
}

/**
 * The plan may lead past closed ground by a hair, for the planner only asks whether the body stays out of it, and through the corner of a
 * house. A driver keeps a little away: track.shy is how far to the left of the line he goes for that, or to the right if negative.
 */
function keepAway(track, nogo, walls, hw) {
  const { n, x, z, yaw, step, roomL, roomR } = track;
  track.shy = new Float64Array(n + 1);
  track.walled = walls !== null;
  const need = hw + (walls === null ? SHY : SHY_HOUSE);
  let [left, right] = [null, null]; // free on either side at each sample
  for (let i = 0; i <= n; i++) {
    const closed = nogo.near(x[i], z[i], need);
    const built = walls !== null && walls.near(x[i], z[i], need + 0.5);
    if (!closed && !built) continue;
    left ??= new Float64Array(n + 1).fill(need);
    right ??= new Float64Array(n + 1).fill(need);
    const [sn, cs] = [sin(yaw[i]), cos(yaw[i])];
    if (closed) {
      left[i] = min(need, nogo.distance(x[i], z[i], cs, -sn, need) + need - hw - SHY);
      right[i] = min(need, nogo.distance(x[i], z[i], -cs, sn, need) + need - hw - SHY);
    }
    const lane = track.laneAt[i];
    // On a street, up to the edges of the carriageway.
    const edge = lane && lane.edge[min(lane.n, max(0, round(track.laneS[i] / lane.step)))] - track.laneE[i];
    if (built && walls.across(x[i], z[i], sn, cs, step / 2 + 0.3, lane ? edge : HOUSES, lane ? edge - lane.seg.width : -HOUSES, 2 * need)) {
      left[i] = min(left[i], walls.left);
      right[i] = min(right[i], -walls.right);
      if (lane === null) {
        // In a crossing, where no lane knows how much room there is.
        const aside = left[i] < need ? left[i] - need : right[i] < need ? need - right[i] : 0;
        roomL[i] = min(max(roomL[i], hw + 0.2 + aside), walls.left - 0.1);
        roomR[i] = min(max(roomR[i], hw + 0.2 - aside), -walls.right - 0.1);
        track.off[i] = roomR[i];
      }
    }
  }
  if (left === null) return;
  const w = ceil(SHY_REACH / track.step);
  for (let i = 0; i <= n; i++) {
    let [l, r] = [need, need];
    for (let j = max(0, i - w); j <= min(n, i + w); j++) {
      l = min(l, left[j]);
      r = min(r, right[j]);
    }
    track.shy[i] = l < need && r < need ? (l - r) / 2 : l < need ? l - need : need - r;
  }
}

/** How fast to go: gently out of the stand, then as the plan says, but without standing still where the two meet. */
const paceOf = (plan, way, track) => ({
  at(s) {
    const f = min(track.n, max(0, s / track.step));
    const i = min(track.n - 1, floor(f));
    const d = track.planned[i] + (track.planned[i + 1] - track.planned[i]) * (f - i);
    if (way === null) return plan.speed.at(d);
    if (d < 0) return min(d > -3 ? JOIN_SPEED : AISLE_SPEED, track.fast[round(f)]);
    return max(plan.speed.at(d), min(JOIN_SPEED, plan.speed.at(d + 2)));
  },
});

export class RideHost {
  /**
   * @param {import('./simulation.js').Simulation} sim
   * @param {(v: any) => {x: number, y: number, z: number, yaw: number}} poseOf what is shown at the moment
   */
  constructor(sim, poseOf) {
    this.sim = sim;
    this.poseOf = poseOf;
  }

  #describe(v) {
    const { x, y, z, yaw } = this.poseOf(v);
    const moving = v.mode === 'drive' || v.mode === 'ride';
    const phase = v.mode === 'held' || v.mode === 'arrived' ? v.mode : !moving ? 'idle' : v.v < 0.05 && v.blockedBy ? 'blocked' : 'driving';
    return {
      id: v.id, mode: v.type, x, y, z, yaw, speed: moving ? v.q[SPEED] : 0, phase, blockedBy: phase === 'blocked' ? v.blockedBy : null,
      forHire: v.mode === 'stand' && v.hire && v.crew === 1 && (v.served || this.sim.roomAhead(v, LEAVE_ROOM + 1) >= LEAVE_ROOM),
      width: v.spec.width, length: v.spec.length, exit: v.way && { ...v.way.end },
    };
  }

  /** Everybody who drives or waits for passengers. Parked vehicles are solid and otherwise none of a rider's business. */
  vehiclesNear(x, z, radius) {
    const out = [];
    for (const v of this.sim.byId.values()) if (v.mode !== 'parked' && hypot(v.x - x, v.z - z) <= radius) out.push(this.#describe(v));
    return out;
  }

  state(id) {
    const v = this.sim.byId.get(id);
    return v ? this.#describe(v) : null;
  }

  hold(id) {
    const v = this.sim.byId.get(id);
    if (!v || v.v > 0.05) return false;
    const waiting = v.mode === 'stand' && v.hire && v.crew === 1;
    if (!waiting && !v.ridden) return false;
    this.sim.wake(v);
    this.sim.crossings.drop(v);
    Object.assign(v, { mode: 'held', hire: false, v: 0, ride: null, stop: null, until: Infinity, ridden: true, blockedBy: null, blocker: null, stuck: 0 });
    if (v.track?.kind === 'plan') v.track = null;
    v.route.length = 0;
    return true;
  }

  release(id) {
    const v = this.sim.byId.get(id);
    if (!v || !v.ridden) return;
    this.sim.crossings.drop(v);
    Object.assign(v, { mode: 'stand', hire: true, served: true, v: 0, ride: null, ridden: false, until: this.sim.time + WAIT_AFTER, blockedBy: null, blocker: null });
    if (v.way) v.until = Infinity; // it never left its bay
    if (v.way || v.track?.kind === 'lane') return;
    // Back into ordinary traffic, if its street belongs to it; otherwise it waits here until it can disappear unseen.
    const place = this.sim.network.locate(v.x, v.z, v.yaw);
    v.track = place && place.lane.allow & v.bit ? place.lane : null;
    v.s = place?.s ?? 0;
    v.e = place?.e ?? 0;
    v.et = v.e;
    v.slope = 0;
  }

  start(id, plan) {
    const v = this.sim.byId.get(id);
    if (!v || !v.ridden || !plan?.path || !(plan.path.length > 0.3)) return false;
    const { way } = v;
    const at = plan.path.at(0);
    const here = way ? way.end : this.poseOf(v);
    if (hypot(at.x - here.x, at.z - here.z) > 0.3) return false;
    const under = v.mode === 'ride';
    if (!under) {
      for (const spot of v.gap ?? []) spot.away = false;
      v.gap = [];
      this.#makeRoom(v, plan.end);
    }
    const stop = this.#stop(v, plan.end);
    if (stop === null && under) return false;
    const track = trackOf(this.sim.network, plan, way, v.kind.hw);
    keepAway(track, this.sim.nogo, this.sim.walls, v.spec.width / 2);
    this.sim.narrows.follow(track);
    // The simulation is up to one step ahead of what is shown, so find the vehicle on the new line.
    let i = 0;
    while (i < track.n && hypot(track.x[i + 1] - v.x, track.z[i + 1] - v.z) < hypot(track.x[i] - v.x, track.z[i] - v.z)) i++;
    const yaw = track.yaw[i];
    const dx = v.x - track.x[i];
    const dz = v.z - track.z[i];
    this.sim.crossings.drop(v);
    const { hw } = v;
    this.sim.wake(v);
    Object.assign(v, {
      mode: 'ride', ride: { plan, speed: paceOf(plan, way, track), aside: 0, sooner: 0, ...stop, look: 0, coming: () => this.#coming(v), here: () => this.#stop(v, this.poseOf(v), HERE) !== null, wish: 0, patience: PATIENCE, held: 0, tried: 0 },
      track, route: [], stop: null, hw, hire: false, stuck: 0, way: null,
      s: max(0, min(track.length, i * track.step + dx * sin(yaw) + dz * cos(yaw))),
      e: dx * cos(yaw) - dz * sin(yaw),
      slope: Math.tan(max(-0.4, min(0.4, wrap(v.yaw - yaw)))),
    });
    v.et = v.e;
    return true;
  }

  /** Does something with this outline stand where a vehicle is going to stop at the end of its plan, or where somebody will step out? */
  #inTheWay(v, end, ...outline) {
    const [sn, cs] = [sin(end.yaw), cos(end.yaw)];
    const wide = 0.8; // m on the left
    return apart(end.x + (cs * wide) / 2, end.z - (sn * wide) / 2, sn, cs, v.hl + 0.3, v.hw + wide / 2 + 0.1, ...outline) <= 0;
  }

  /** Have the places at the kerb kept empty where a vehicle is going to stop and somebody will step out. */
  #makeRoom(v, end) {
    for (const spot of this.sim.spotsNear(end.x, end.z, 8)) {
      const { length, width } = SPECS[spot.type];
      if (spot.away || !this.#inTheWay(v, end, spot.x, spot.z, sin(spot.yaw), cos(spot.yaw), length / 2, width / 2)) continue;
      if (this.sim.keepEmpty(spot)) v.gap.push(spot);
    }
  }

  /** On the last part of a ride: whoever waits for passengers where it is going to stop drives on, and what stands there now counts. */
  #coming(v) {
    const { sim } = this;
    const { end } = v.ride.plan;
    this.#makeRoom(v, end);
    for (const u of sim.waitingNear(end.x, end.z, 8)) if (u !== v && this.#inTheWay(v, end, u.x, u.z, sin(u.yaw), cos(u.yaw), u.hl, u.hw)) this.#sendOff(u);
    Object.assign(v.ride, this.#stop(v, end));
  }

  /** Have somebody who waits at the kerb drive on, and those in front of him if he cannot get out. */
  #sendOff(u, more = 2) {
    const { sim } = this;
    if (more > 0 && sim.roomAhead(u, OPEN + 1) < OPEN) {
      const [sn, cs] = [sin(u.yaw), cos(u.yaw)];
      for (const w of sim.waitingNear(u.x + sn * 4, u.z + cs * 4, 4)) if (w !== u && (w.x - u.x) * sn + (w.z - u.z) * cs > 0) this.#sendOff(w, more - 1);
    }
    sim.sendOff(u);
  }

  /**
   * Where a vehicle has to stop at the end of its plan for somebody to step out on its left, given what stands there: so many metres
   * to the right of the end, and so many sooner. Null if that cannot be done.
   */
  #stop(v, end, stops = STOPS) {
    const { bodies: b, walls } = this.sim;
    const [sn, cs] = [sin(end.yaw), cos(end.yaw)];
    const near = [];
    for (let q = 0, n = b.gather(end.x, end.z, 8); q < n; q++) {
      const j = b.found[q];
      if (j !== v.slot && (b.kind[j] === VEHICLE || b.kind[j] === OBSTACLE) && b.vx[j] === 0 && b.vz[j] === 0) near.push([b.x[j], b.z[j], b.sin[j], b.cos[j], b.hl[j], b.hw[j]]);
    }
    const free = (f, l, hl, hw) => {
      const [x, z] = [end.x + sn * f + cs * l, end.z + cs * f - sn * l];
      return near.every((u) => apart(x, z, sn, cs, hl, hw, ...u) > 0) && !(walls?.depth(x, z, sn, cs, hl, hw) > 0);
    };
    for (const stop of stops) {
      const { sooner, aside } = stop;
      if (!free(-sooner, -aside, v.hl + 0.1, v.spec.width / 2 + 0.05)) continue;
      for (const out of BESIDE) for (const f of DOORS) if (free(f - sooner, v.spec.width / 2 + out - aside, PERSON, PERSON)) return stop;
    }
    return null;
  }

  /**
   * Not part of the contract yet: ask a free rickshaw on its way past to stop at the kerb beside (x, z). Once it stands it is
   * `forHire` like any other, and it drives on when nobody gets in.
   * @param {number} x @param {number} z
   * @param {{mode?: string | null, radius?: number}} [options]
   * @returns {string | null} id of the vehicle that will stop
   */
  hail(x, z, { mode = null, radius = 60 } = {}) {
    let best = null;
    let bestDist = radius;
    for (const v of this.sim.live) {
      if (v.mode !== 'drive' || v.crew !== 1 || !PASSENGER.has(v.type) || (mode && v.type !== mode) || v.track.kind !== 'lane') continue;
      const lane = v.track;
      let near = Infinity;
      let at = 0;
      for (let i = 0; i <= lane.n; i++) {
        const d = hypot(lane.x[i] - x, lane.z[i] - z);
        if (d < near) {
          near = d;
          at = i * lane.step;
        }
      }
      if (near > 8 || at < v.s) continue;
      const soonest = v.s + (v.v * v.v) / 2.2 + 4;
      for (let s = max(at, soonest); s < max(at, soonest) + 12; s += 2) {
        if (s - v.s > bestDist || !this.sim.kerbFree(v, lane, s)) continue;
        best = { v, s };
        bestDist = s - v.s;
        break;
      }
    }
    if (!best) return null;
    best.v.stop = new Stop(best.v.track, best.s, WAIT_HAILED, true);
    return best.v.id;
  }
}
