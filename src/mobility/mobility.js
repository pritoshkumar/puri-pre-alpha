// How the player gets about: walking and running (by the native Walker), riding as a passenger (driven by native traffic)
// and riding a two-wheeler (steered by the player). One state at a time, and the player's position is continuous
// through every change: getting on and off is a short move over free ground, never a jump.
//
//   foot -> boarding -> seated -> riding -> seated -> alighting -> foot
//   foot -> mounting -> driving -> dismounting -> foot
//   seated / riding -> stranded -> alighting -> foot      when the vehicle vanishes under the player

import { WORLD } from './native.js';
import { clamp, mixAngle, toWorld } from './frame.js';
import { FOOT, MODES } from './modes.js';
import { boardingPoint, checkParking, findExit } from './places.js';
import { checkHost } from './ride_host.js';
import { RiddenBike } from './ridden_bike.js';

/** MODELLED. */
const STEP_SPEED = 1.1; // m/s, fastest moment of getting on or off
const SHORTEST_STEP = 0.8; // s
const STANDING = 0.05; // m/s
const DELAY_NOTICE = 20; // s without moving during a ride
const HELD_UP = 3; // s without moving after which one may get out where the vehicle stands
const RETRY = 0.5; // s
const LOOK_ROUND = 60; // m, how far off a vehicle may stand to be told of, see waiting()
const NOTICE_GAP = 2; // s between two equal notices
const JUMP_SLACK = 0.05; // m, tolerance of the continuity check

const ok = (extra = {}) => ({ ok: true, reason: null, ...extra });
const no = (reason, extra = {}) => ({ ok: false, reason, ...extra });
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const tagOf = (id) => `vehicle:${id}`;

/**
 * @typedef {object} WalkerLike what WalkerPort in walker_port.js offers for the native Walker; yaw as for vehicles
 * @property {() => {x: number, y: number, z: number, yaw: number, speed?: number}} pose feet
 * @property {(dt: number, input: {forward: number, strafe: number, pace: string}) => any} step
 * @property {(pose: {x: number, y: number, z: number, yaw: number}) => void} place put the walker down where getting off ended
 */

export class Mobility {
  /**
   * @param {object} parts
   * @param {import('./world_port.js').WorldPort} parts.world
   * @param {WalkerLike} parts.walker
   * @param {import('./ride_host.js').RideHost} parts.host
   * @param {import('./route_planner.js').RoutePlanner} parts.planner
   * @param {import('./access.js').AccessPolicy} parts.policy
   */
  constructor({ world, walker, host, planner, policy }) {
    const problems = checkHost(host);
    if (problems.length) throw new Error(problems.join('; '));
    Object.assign(this, { world, walker, host, planner, policy });
    /** @type {'foot' | 'boarding' | 'seated' | 'riding' | 'alighting' | 'mounting' | 'driving' | 'dismounting' | 'stranded'} */
    this.state = 'foot';
    /** @type {any} the mode in use, null on foot */
    this.mode = null;
    this.time = 0;
    /** Two-wheelers the player can use. @type {Map<string, {id: string, mode: any, x: number, y: number, z: number, yaw: number}>} */
    this.bikes = new Map();
    this.bike = null;
    this.bikeId = null;
    this.vehicle = null; // last known HostVehicle
    this.plan = null;
    this.move = null; // getting on or off
    this.stopWanted = false;
    this.retryAt = 0;
    this.ride = null;
    /** @type {Array<{t: number, kind: string, [key: string]: any}>} */
    this.events = [];
    this.lastNotice = new Map();
    this.pose = { ...walker.pose() };
  }

  // --- reporting --------------------------------------------------------------------------------------------------

  #event(kind, extra = {}) {
    this.events.push({ t: this.time, kind, ...extra });
    if (this.events.length > 500) this.events.splice(0, 250);
  }

  #notice(notice) {
    const key = `${notice.kind} ${notice.reason ?? ''} ${notice.zone ?? ''} ${notice.tag ?? ''}`;
    if (this.time - (this.lastNotice.get(key) ?? -Infinity) < NOTICE_GAP) return;
    this.lastNotice.set(key, this.time);
    this.#event(notice.kind, { ...notice });
  }

  /**
   * What camera and HUD need. `pose` is at the feet; the eye is `eye` above it. pose.yaw is a vehicle yaw: pass it through
   * cameraYaw() for the camera. On foot use the native walker.eye, which has the bob and the kerb smoothing.
   */
  view() {
    const { state, mode, pose, vehicle, plan, bike, move } = this;
    const driving = state === 'driving';
    const standing = WORLD.player.eyeHeight;
    // Sitting down and getting up take as long as getting on and off.
    let eye = mode ? mode.seat.eye : standing;
    if (move && mode) {
      const k = move.t * move.t * (3 - 2 * move.t);
      const seated = state === 'boarding' || state === 'mounting' ? k : 1 - k;
      eye = standing + (mode.seat.eye - standing) * seated;
    }
    return {
      state,
      mode: mode?.id ?? 'foot',
      label: mode?.label ?? FOOT.label,
      pose: { ...pose },
      eye,
      lean: driving ? bike.lean : 0,
      steer: driving ? bike.steer : 0,
      speed: driving ? Math.abs(bike.speed) : state === 'riding' ? vehicle.speed : 0,
      limit: driving ? bike.limit : null,
      ride: this.ride && { ...this.ride, gap: plan?.gap ?? null, length: plan?.length ?? null, end: plan?.end ?? null },
    };
  }

  // --- player vehicles --------------------------------------------------------------------------------------------

  /** Offer a two-wheeler at a legal parking place. The place is checked, not assumed. */
  addBike(id, modeId, pose) {
    const mode = MODES[modeId];
    if (!mode || mode.role !== 'rider') return no('not-a-rider-mode');
    if (this.bikes.has(id)) return no('id-in-use');
    const y = this.world.groundY(pose.x, pose.z);
    if (y === null) return no('ground-not-loaded');
    const place = { x: pose.x, y, z: pose.z, yaw: pose.yaw };
    const parking = checkParking({ world: this.world, policy: this.policy, pose: place, mode });
    if (!parking.ok) return parking;
    this.bikes.set(id, { id, mode, ...place });
    this.world.park(id, place, mode);
    return ok();
  }

  // --- what can be done now ---------------------------------------------------------------------------------------

  /** Everything within reach, usable or not, with the reason when not. For prompts. */
  options(radius = 4) {
    if (this.state !== 'foot') return [];
    const me = this.walker.pose();
    const list = [];
    for (const v of this.host.vehiclesNear(me.x, me.z, radius)) {
      const mode = MODES[v.mode];
      if (mode?.role === 'passenger') list.push({ action: 'board', id: v.id, mode: v.mode, label: mode.label, ...this.#canBoard(v, mode, me) });
    }
    for (const b of this.bikes.values()) {
      if (distance(b, me) <= radius) list.push({ action: 'mount', id: b.id, mode: b.mode.id, label: b.mode.label, ...this.#canMount(b, me) });
    }
    return list;
  }

  /**
   * Vehicles farther off that could be used once one has walked up to them: rickshaws that wait for a passenger, and two-wheelers
   * that may be borrowed. The nearest first. It only tells where they stand: whether one may get in is asked again by board() and
   * mount(), and `ok` here is never true.
   * @returns {Array<{action: 'board' | 'mount', id: string, mode: string, label: string, ok: false, reason: 'too-far', x: number, z: number, metres: number}>}
   *   x, z: where one gets in; metres: from here to there
   */
  waiting(radius = LOOK_ROUND) {
    if (this.state !== 'foot' || !this.policy.ready) return [];
    const me = this.walker.pose();
    if (this.policy.walkOnlyAt(me.x, me.z)) return [];
    const list = [];
    const add = (action, id, mode, pose) => {
      if (!mode?.available || this.policy.zoneUnder(pose, mode)) return;
      const { x, z } = boardingPoint(pose, mode);
      list.push({ action, id, mode: mode.id, label: mode.label, ...no('too-far'), x, z, metres: Math.hypot(x - me.x, z - me.z) });
    };
    for (const v of this.host.vehiclesNear(me.x, me.z, radius)) if (v.forHire && v.speed <= STANDING && MODES[v.mode]?.role === 'passenger') add('board', v.id, MODES[v.mode], v);
    for (const b of this.bikes.values()) if (distance(b, me) <= radius) add('mount', b.id, b.mode, b);
    return list.sort((a, b) => a.metres - b.metres || (a.id < b.id ? -1 : 1));
  }

  /** Close enough on the near side, and nothing in between. */
  #reach(pose, mode, id, me) {
    const at = boardingPoint(pose, mode);
    const { x, z } = at;
    const away = Math.hypot(x - me.x, z - me.z);
    if (away > mode.reach) return no('too-far', { x, z, metres: away });
    if (Math.abs(pose.y - me.y) > WORLD.player.stepUp) return no('height');
    const [sx, sz] = toWorld(pose, 0, mode.seat.ahead);
    if (!this.world.clearWay(me, { x: sx, y: pose.y, z: sz }, tagOf(id))) return no('way-blocked');
    return ok();
  }

  #canBoard(v, mode, me) {
    if (!mode.available) return no('mode-unavailable', { text: mode.unavailableBecause });
    if (!this.policy.ready) return no('restriction-data-missing');
    if (this.policy.walkOnlyAt(me.x, me.z)) return no('walk-only-zone');
    if (!v.forHire) return no('not-for-hire', { moving: v.speed > STANDING });
    if (v.speed > STANDING) return no('vehicle-moving');
    return this.#reach(v, mode, v.id, me);
  }

  #canMount(b, me) {
    if (!b.mode.available) return no('mode-unavailable', { text: b.mode.unavailableBecause });
    if (!this.policy.ready) return no('restriction-data-missing');
    if (this.policy.walkOnlyAt(me.x, me.z)) return no('walk-only-zone');
    return this.#reach(b, b.mode, b.id, me);
  }

  /**
   * Back to being on foot at once, whatever was going on. Only for loading a saved state, a restart or a rescue; the caller
   * then puts the walker down with walker.restore(). A vehicle of traffic goes back to traffic, the player's own
   * two-wheeler to the last place where it was parked.
   */
  reset() {
    if (this.vehicle && this.host.state(this.vehicle.id) !== null) this.host.release(this.vehicle.id);
    if (this.bikeId !== null) this.world.park(this.bikeId, this.bikes.get(this.bikeId), this.bikes.get(this.bikeId).mode);
    Object.assign(this, { state: 'foot', mode: null, vehicle: null, plan: null, move: null, bike: null, bikeId: null, ride: null, stopWanted: false });
    Object.assign(this.pose, this.walker.pose());
    this.#event('reset');
  }

  // --- passenger rides --------------------------------------------------------------------------------------------

  /** @param {string} id @param {{x: number, z: number}} to destination; the ride ends at the nearest legal stop */
  board(id, to) {
    if (this.state !== 'foot') return no('not-on-foot');
    const v = this.host.state(id);
    if (!v) return no('no-such-vehicle');
    const mode = MODES[v.mode];
    if (mode?.role !== 'passenger') return no('not-a-passenger-vehicle');
    const me = this.walker.pose();
    const can = this.#canBoard(v, mode, me);
    if (!can.ok) return can;
    const plan = this.planner.plan({ mode, from: v, to });
    if (!plan.ok) return plan;
    if (!this.host.hold(id)) return no('not-for-hire');
    this.mode = mode;
    this.vehicle = this.host.state(id);
    this.plan = plan;
    this.state = 'boarding';
    this.ride = { along: 0, travelled: 0, continuous: true, delayed: 0, still: 0, leaving: false, arrived: false };
    this.stopWanted = false;
    this.move = this.#step(me, this.#seatPose(this.vehicle, mode));
    this.#event('boarding', { id, mode: mode.id, length: plan.length, gap: plan.gap });
    return ok({ plan });
  }

  /** The vehicle stands in traffic. Whoever sits in it may get out there and then, see alight(). */
  get heldUp() {
    return this.state === 'riding' && this.ride.still >= HELD_UP;
  }

  /** Ask the driver to stop at the next legal place; when nothing moves, that is here. */
  requestStop() {
    if (this.state !== 'riding') return no('not-riding');
    this.stopWanted = true;
    this.ride.leaving = true;
    this.retryAt = this.time;
    this.#event('stop-requested');
    return ok();
  }

  /** Go on from a stop: to a destination, or, without one, just to the next place where one can get off. */
  goOn(to = null) {
    if (this.state !== 'seated') return no('not-seated');
    const plan = this.planner.plan({ mode: this.mode, from: this.vehicle, to, stopAfter: to ? null : 12 });
    if (!plan.ok) return plan;
    return this.#depart(plan) ? ok({ plan }) : no('vehicle-refused');
  }

  #depart(plan) {
    if (!this.host.start(this.vehicle.id, plan)) return false;
    this.plan = plan;
    this.state = 'riding';
    Object.assign(this.ride, { arrived: false, delayed: 0, still: 0, leaving: false });
    this.#event('departed', { length: plan.length, gap: plan.gap });
    return true;
  }

  /** Get off a standing vehicle. Refused, with the reason, while no safe place is beside it. */
  alight() {
    if (this.state !== 'seated' && this.state !== 'riding') return no('not-in-a-vehicle');
    const v = this.vehicle;
    if (v.speed > STANDING) return no('vehicle-moving');
    const exit = this.#exit(v, this.mode, v.id);
    if (!exit.ok) {
      this.#notice({ kind: 'no-safe-exit', reason: exit.reason });
      return exit;
    }
    // From here on the vehicle must stand still; a ride that was only held up is over.
    if (!this.host.hold(v.id)) return no('vehicle-refused');
    this.state = 'alighting';
    this.move = this.#step(this.pose, { ...exit, yaw: this.pose.yaw });
    this.#event('alighting', { id: v.id, side: exit.side });
    return ok({ exit });
  }

  #exit(pose, mode, id) {
    const traffic = this.host.vehiclesNear(pose.x, pose.z, 60).filter((v) => v.id !== id).map((v) => ({ ...v, width: MODES[v.mode]?.body.width }));
    return findExit({ world: this.world, pose, mode, ownTag: tagOf(id), traffic });
  }

  // --- two-wheelers -----------------------------------------------------------------------------------------------

  mount(id) {
    if (this.state !== 'foot') return no('not-on-foot');
    const b = this.bikes.get(id);
    if (!b) return no('no-such-vehicle');
    const me = this.walker.pose();
    const can = this.#canMount(b, me);
    if (!can.ok) return can;
    this.mode = b.mode;
    this.bikeId = id;
    this.state = 'mounting';
    this.move = this.#step(me, this.#seatPose(b, b.mode));
    this.world.unpark(id);
    this.#event('mounting', { id, mode: b.mode.id });
    return ok();
  }

  /**
   * Could one park and get off here and now?
   * @returns {{ok: boolean, reason: string | null, kind?: string, pose?: object, exit?: object}} kind: of the notice, when not
   */
  canDismount() {
    if (this.state !== 'driving') return no('not-riding');
    const { bike, mode, world, policy } = this;
    if (Math.abs(bike.speed) > STANDING) return no('vehicle-moving');
    const pose = { x: bike.x, y: bike.y, z: bike.z, yaw: bike.yaw };
    const parking = checkParking({ world, policy, pose, mode, ridden: true });
    if (!parking.ok) return { ...parking, kind: 'cannot-park' };
    const exit = this.#exit(pose, mode, this.bikeId);
    return exit.ok ? ok({ pose, exit }) : { ...exit, kind: 'no-safe-exit' };
  }

  /** Park and get off. Refused, with the reason, while moving or where the vehicle may not be left. */
  dismount() {
    const can = this.canDismount();
    if (!can.ok) {
      if (can.kind) this.#notice({ kind: can.kind, reason: can.reason });
      return can;
    }
    const { bike } = this;
    const { pose, exit } = can;
    Object.assign(this.bikes.get(this.bikeId), pose);
    bike.speed = 0;
    this.state = 'dismounting';
    this.move = this.#step(this.pose, { ...exit, yaw: this.pose.yaw });
    this.#event('dismounting', { id: this.bikeId, side: exit.side });
    return ok({ exit });
  }

  // --- time -------------------------------------------------------------------------------------------------------

  #seatPose(v, mode) {
    const [x, z] = toWorld(v, mode.seat.left, mode.seat.ahead);
    return { x, y: v.y + mode.seat.up, z, yaw: v.yaw };
  }

  #step(from, to) {
    const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    // Ease in and out peaks at 1.5 times the mean speed.
    return { from: { x: from.x, y: from.y, z: from.z, yaw: from.yaw }, to: { x: to.x, y: to.y, z: to.z, yaw: to.yaw }, t: 0, time: Math.max(SHORTEST_STEP, (1.5 * d) / STEP_SPEED), back: false };
  }

  /** Advance getting on or off. @returns {'under-way' | 'done' | 'undone'} */
  #advance(dt) {
    const m = this.move;
    m.t = clamp(m.t + (m.back ? -dt : dt) / m.time, 0, 1);
    const k = m.t * m.t * (3 - 2 * m.t);
    for (const c of ['x', 'y', 'z']) this.pose[c] = m.from[c] + (m.to[c] - m.from[c]) * k;
    this.pose.yaw = mixAngle(m.from.yaw, m.to.yaw, k);
    return m.back && m.t === 0 ? 'undone' : !m.back && m.t === 1 ? 'done' : 'under-way';
  }

  #onFoot() {
    if (this.bikeId !== null) this.world.park(this.bikeId, this.bikes.get(this.bikeId), this.mode);
    this.walker.place({ ...this.pose });
    Object.assign(this, { state: 'foot', mode: null, vehicle: null, plan: null, move: null, bike: null, bikeId: null, ride: null, stopWanted: false });
    this.#event('on-foot', { x: this.pose.x, z: this.pose.z });
  }

  /**
   * @param {number} dt seconds
   * @param {object} [input] on foot {forward, strafe, pace}; on a two-wheeler see RiddenBike.step()
   */
  update(dt, input = {}) {
    this.time += dt;
    this[`_${this.state}`](dt, input);
    return this.view();
  }

  _foot(dt, { forward = 0, strafe = 0, pace = 'walk' }) {
    this.walker.step(dt, { forward, strafe, pace });
    Object.assign(this.pose, this.walker.pose());
  }

  _boarding(dt) {
    const { move } = this;
    const v = this.host.state(this.vehicle.id);
    const moved = v === null || distance(v, this.vehicle) > 0.05;
    if (moved && !move.back) {
      move.back = true; // step back to where we came from, which was free ground a moment ago
      this.#event('boarding-aborted', { reason: v === null ? 'vehicle-lost' : 'vehicle-moved' });
    }
    const progress = this.#advance(dt);
    if (progress === 'undone') {
      if (v !== null) this.host.release(v.id);
      this.#onFoot();
    } else if (progress === 'done') {
      this.vehicle = v;
      this.move = null; // sitting: view() takes the eyes from the seat now
      if (!this.#depart(this.plan)) {
        this.state = 'seated';
        this.#event('ride-refused');
      }
    }
  }

  /** Follow the vehicle and check that it really travels. @returns {boolean} false when it is gone */
  #follow(dt) {
    const v = this.host.state(this.vehicle.id);
    if (v === null) {
      this.state = 'stranded';
      this.retryAt = this.time;
      this.#event('vehicle-lost');
      return false;
    }
    const d = distance(v, this.vehicle);
    const possible = Math.max(v.speed, this.vehicle.speed, 0.5) * dt * 1.2 + JUMP_SLACK;
    this.ride.travelled += d;
    if (d > possible) {
      // A ride that jumps is not a ride. Never hidden: testers and HUD can see it, and it does not count as travelled.
      this.ride.continuous = false;
      this.#event('ride-jumped', { metres: d, possible });
    }
    this.vehicle = v;
    Object.assign(this.pose, this.#seatPose(v, this.mode));
    return true;
  }

  _seated(dt) {
    this.#follow(dt);
  }

  _riding(dt) {
    if (!this.#follow(dt)) return;
    const { vehicle: v, ride, plan } = this;
    if (v.phase === 'arrived') {
      const off = distance(v, plan.end);
      ride.arrived = off < 1.5;
      this.state = 'seated';
      this.stopWanted = false;
      this.#event(ride.arrived ? 'arrived' : 'stopped-short', { off, gap: plan.gap, travelled: ride.travelled });
      return;
    }
    const zone = this.policy.zoneUnder(v, this.mode);
    if (zone) this.#notice({ kind: 'host-in-restricted-zone', reason: 'restricted-zone', zone: zone.id });
    const stands = v.speed < STANDING;
    ride.still = stands ? ride.still + dt : 0;
    if (ride.leaving && this.heldUp && this.host.hold(v.id)) {
      this.state = 'seated';
      this.stopWanted = false;
      this.#event('stopped-short', { off: distance(v, plan.end), gap: plan.gap, travelled: ride.travelled, blockedBy: v.blockedBy ?? null });
      return;
    }
    ride.delayed = stands ? ride.delayed + dt : 0;
    if (ride.delayed > DELAY_NOTICE) {
      ride.delayed = 0;
      this.#event('ride-delayed', { blockedBy: v.blockedBy ?? null });
    }
    if (this.stopWanted && this.time >= this.retryAt) {
      this.retryAt = this.time + RETRY;
      const after = v.speed ** 2 / (2 * this.mode.brake) + 8;
      const next = this.planner.plan({ mode: this.mode, from: v, speed: v.speed, stopAfter: after });
      // In a bend across a junction there may be no lane to plan from; ask again shortly.
      if (next.ok && this.host.start(v.id, next)) {
        this.plan = next;
        this.stopWanted = false;
        this.#event('stopping', { metres: next.length });
      }
    }
  }

  _alighting(dt) {
    const progress = this.#advance(dt);
    if (progress !== 'done') return;
    if (this.vehicle && this.host.state(this.vehicle.id) !== null) this.host.release(this.vehicle.id);
    this.#onFoot();
  }

  _mounting(dt) {
    if (this.#advance(dt) !== 'done') return;
    this.move = null;
    this.bike = new RiddenBike(this.mode, this.bikes.get(this.bikeId));
    this.state = 'driving';
    this.#event('riding-off', { id: this.bikeId });
  }

  _driving(dt, input) {
    const { bike } = this;
    for (const notice of bike.step(dt, input, this)) this.#notice(notice);
    Object.assign(this.pose, this.#seatPose(bike, this.mode));
    const surface = this.world.surfaceAt(bike.x, bike.z);
    const seg = surface?.seg ? this.policy.segments.get(surface.seg) : null;
    if (seg && bike.speed > 1.5) {
      const keep = this.policy.keepLeft(seg, bike);
      if (keep.against) this.#notice({ kind: 'against-one-way', reason: seg.id });
      else if (keep.side === 'right' && seg.width >= 4) this.#notice({ kind: 'keep-left', reason: seg.id });
    }
  }

  _dismounting(dt) {
    if (this.#advance(dt) === 'done') this.#onFoot();
  }

  /** The vehicle is gone: find free ground beside the seat and step down. Stay put, and say so, until there is some. */
  _stranded() {
    if (this.time < this.retryAt) return;
    this.retryAt = this.time + RETRY;
    const y = this.world.groundY(this.pose.x, this.pose.z);
    if (y === null) {
      this.#notice({ kind: 'stranded', reason: 'ground-not-loaded' });
      return;
    }
    const spot = this.world.nearestRoom(this.pose.x, this.pose.z, y, 3);
    if (!spot) {
      this.#notice({ kind: 'stranded', reason: 'no-room' });
      return;
    }
    this.vehicle = null;
    this.state = 'alighting';
    this.move = this.#step(this.pose, { x: spot.x, y: spot.y, z: spot.z, yaw: this.pose.yaw });
    this.#event('recovering', { metres: spot.dist });
  }
}
