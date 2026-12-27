// The town as something that happens: the player on foot or on wheels, traffic, people, and the ground they share. One
// update() per frame. No DOM, no GL and no files: the page and the headless tester run exactly this.
//
// Colliders come from outside, tile by tile, into `collision` (see src/stream/stream.js).

import { CollisionWorld } from '../core/collision_world.js';
import { NavGraph } from '../core/nav.js';
import { Walker } from '../core/walker.js';
import { Zones } from '../core/zones.js';
import { MAY_RUN, Mobility, WalkerPort, WorldPort, cameraYaw } from '../mobility/index.js';
import { WORLD } from '../shared/world_config.js';
import { Traffic } from '../traffic/index.js';
import { SPECS, VEHICLE_TYPES } from '../traffic/specs.js';
import { Guide } from './guide.js';
import { RANKS } from './ranks.js';
import { STAND } from '../street/station_plan.js';
import { RideDesk, createPlanner, requestOf } from './ride_plans.js';
import { Stands } from './stands.js';
import { StreetLabels } from './street_label.js';

const HALF_PI = Math.PI / 2;
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** How far one can turn the head while sitting. */
const HEAD_TURN = 2.7;
/** Share of a vehicle's lean that the view takes part in: riders keep their heads almost level. */
const LEAN_SHARE = 0.45;
/** Below this a two-wheeler counts as standing. */
const STANDING = 0.05;
/** Seconds for which it stays true that one can get off here, or cannot. */
const LOOK_AGAIN = 0.25;

/** Used when traffic cannot run: there are no vehicles then, and every request gets an honest answer. */
const NO_HOST = Object.freeze({ vehiclesNear: () => [], state: () => null, hold: () => false, release() {}, start: () => false });

/**
 * @typedef {object} Input what the player wants during this frame
 * @property {number} [forward] -1..1, also throttle and brake on a two-wheeler
 * @property {number} [strafe]  -1..1 to the right, also the handlebar
 * @property {boolean} [run]
 * @property {boolean} [brisk]
 * @property {number} [turn]    radians to the left since the last frame
 * @property {number} [tilt]    radians upwards
 *
 * @typedef {object} Offer what the use key would do now
 * @property {'board' | 'mount' | 'stop' | 'alight' | 'dismount'} action
 * @property {string} [id]
 * @property {string} mode
 * @property {string} label
 * @property {boolean} ok
 * @property {string | null} reason why not
 * @property {number} [metres] 'too-far': from here to the place where one gets on, which is at x, z
 * @property {number} [x]
 * @property {number} [z]
 * @property {boolean} [moving] 'not-for-hire': it is on its way
 */

export class Simulation {
  /**
   * @param {object} data parsed files of data/world: roads, graph, zones, landmarks
   * @param {{heightAt(x: number, z: number): number | null}} terrain
   * @param {object} [o]
   * @param {number} [o.seed]
   * @param {number} [o.density] traffic, 1 = ordinary day
   * @param {(x: number, z: number) => boolean} [o.canSee] lets vehicles come and go out of sight
   * @param {(sim: Simulation) => any} [o.crowd] makes the pedestrians
   */
  constructor({ roads, graph, zones, landmarks, walls = null }, terrain, { seed = 1, density = 1, canSee = null, crowd = null } = {}) {
    this.terrain = terrain;
    this.landmarks = landmarks;
    this.collision = new CollisionWorld({ terrain });
    this.zones = new Zones(zones, { mayRun: MAY_RUN });
    this.nav = new NavGraph(graph, roads);
    this.labels = new StreetLabels(this.nav, roads.segments, landmarks);
    this.walker = new Walker(this.collision, { zones: this.zones });
    this.traffic = new Traffic({
      roads, graph, zones, landmarks, walls, seed, density, canSee, world: this.collision,
      groundAt: (x, z) => (terrain.heightAt(x, z) ?? 0) + WORLD.lift.roadway,
      pedestrians: () => this.crowd,
      ranks: RANKS,
      stands: [STAND],
      keepClear: landmarks.filter((l) => l.kind === 'gate').map((l) => ({ x: l.x, z: l.z, r: 15 })),
    });
    const { policy, planner } = createPlanner(roads, zones);
    this.desk = new RideDesk(planner);
    this.mobility = new Mobility({ world: new WorldPort(this.collision), walker: new WalkerPort(this.walker), host: this.traffic.host ?? NO_HOST, planner: this.desk, policy });
    const bays = STAND.bays.map(({ x, z }) => ({ x, z, r: 2 }));
    this.stands = new Stands(roads, landmarks, undefined, [...STAND.keep, ...bays], this.traffic.sim?.network.lanes);
    this.crowd = crowd?.(this) ?? null;
    /** Cattle, dogs and birds, see admit(). */
    this.herd = null;
    const gates = landmarks.filter((l) => l.passage).map(({ passage: { line: [[x, z]] } }) => ({ x, z }));
    this.guide = new Guide(this.nav, { wall: zones.find((zone) => zone.walkOnly)?.polygons[0][0] ?? null, gates });

    this.time = 0;
    /** Where the camera is. Yaw 0 looks north, positive to the left. */
    this.view = { eye: [0, 0, 0], yaw: 0, pitch: 0, roll: 0 };
    /** Turned head while sitting, relative to the vehicle. */
    this.head = 0;
    this.lastHead = 0; // seconds since the head was last moved
    this.riding = { speed: 0, limit: null };
    /** What the player should be told, newest last; the page takes them out. @type {Array<{kind: string, [key: string]: any}>} */
    this.notices = [];
    this.heard = 0; // events of mobility already passed on
    this.obstacles = new Map();
    /** Whether one can get off the two-wheeler where it stands, and when that was found out. */
    this.looked = { bike: null, at: 0, can: null };
    /** So many animals the traffic knows of. */
    this.beasts = 0;
    /** Set by the page, which has rides planned by a worker; see use(). */
    this.planElsewhere = false;
  }

  /** On foot, or how else the player gets about. */
  get state() {
    return this.mobility.state;
  }

  /** Feet or seat of the player. */
  get position() {
    return this.mobility.state === 'foot' ? this.walker.position : this.mobility.pose;
  }

  /**
   * Let animals in. Not before they can be drawn: nobody should walk into something that is not to be seen.
   * @param {(sim: Simulation) => any} make see src/sim/herd.js
   */
  admit(make) {
    this.herd = make(this);
    const { x, y, z } = this.position;
    this.herd.settle({ x, y, z, lookX: -Math.sin(this.view.yaw), lookZ: -Math.cos(this.view.yaw), speed: 0, state: this.state }, 8);
  }

  /** Everything that people have to get round, for the crowd: vehicles and animals. See eachVehicle(). */
  eachObstacle(put) {
    this.eachVehicle(put);
    this.herd?.eachObstacle(put);
  }

  /**
   * Everything on wheels.
   * @param {(x: number, z: number, yaw: number, length: number, width: number, speed: number, parked: number, blockedBy: string | null) => void} put
   *   parked: 1 for what stands by the road, 0 for what drives or waits to drive on, a rickshaw that has just been hired included;
   *   blockedBy: what keeps it from driving on: 'obstacle' (an animal, or a bicycle somebody has left), 'people', 'player',
   *   'junction', 'vehicle:<id>', 'closed ground'
   */
  eachVehicle(put) {
    const { traffic, mobility } = this;
    const hired = mobility.vehicle?.id ?? null;
    for (let i = 0; i < traffic.capacity; i++) {
      if (!traffic.active[i]) continue;
      const { length, width } = SPECS[VEHICLE_TYPES[traffic.type[i]]];
      put(traffic.x[i], traffic.z[i], traffic.yaw[i], length, width, traffic.speed[i], traffic.shown[i]?.id === hired ? 0 : traffic.parked[i], traffic.shown[i]?.blockedBy ?? null);
    }
    for (const parked of mobility.bikes.values()) {
      const b = mobility.bikeId === parked.id && mobility.bike ? mobility.bike : parked;
      put(b.x, b.z, b.yaw, parked.mode.body.length, parked.mode.body.width, b.speed ?? 0, b === parked ? 1 : 0, null);
    }
  }

  /** How busy the town is, 1 = as on an ordinary day. Takes effect little by little: nobody vanishes in front of the player. */
  setDensity({ traffic, people }) {
    if (this.traffic.sim) this.traffic.sim.density = traffic;
    if (this.crowd) this.crowd.density = people;
    if (this.herd) this.herd.density = people;
  }

  /** Let time pass around the player before anybody looks, so that the streets are neither empty nor all setting off at once. */
  settle(seconds = 20) {
    const { x, y, z } = this.position;
    const player = { x, y, z, lookX: -Math.sin(this.view.yaw), lookZ: -Math.cos(this.view.yaw) };
    this.traffic.settle(player, seconds);
    this.crowd?.settle({ ...player, speed: 0, state: this.mobility.state }, Math.min(seconds, 8));
    this.herd?.settle({ ...player, state: this.mobility.state }, 8);
  }

  // --- time ---------------------------------------------------------------------------------------------------------------

  /** @param {number} dt seconds @param {Input} [input] */
  update(dt, input = {}) {
    const { mobility, walker, traffic, crowd } = this;
    this.time += dt;
    this.#look(dt, input);

    const [lookX, lookZ] = [-Math.sin(this.view.yaw), -Math.cos(this.view.yaw)];
    const { x, z } = this.position;
    const body = mobility.state === 'driving' ? { length: mobility.mode.body.length, width: mobility.mode.body.width, yaw: mobility.bike.yaw } : null;
    traffic.update(dt, { x, z, lookX, lookZ, body });
    const player = { x, z, y: this.position.y, lookX, lookZ, speed: walker.speed, state: mobility.state, wantX: 0, wantZ: 0 };
    if (mobility.state === 'foot') {
      // Whoever is held up does not move: that he wants to get on, and where to, others see only from this.
      const { forward = 0, strafe = 0 } = input;
      player.wantX = lookX * forward - lookZ * strafe;
      player.wantZ = lookZ * forward + lookX * strafe;
    }
    crowd?.update(dt, player);
    this.herd?.update(dt, player);

    this.riding = mobility.update(dt, this.#intent(input));
    if (mobility.state === 'foot') this.stands.update(x, z, mobility);
    this.#tellTraffic();
    this.#passOn();
    this.#aim();
    this.guide.update(this.position.x, this.position.z, dt);
  }

  /** Turn the eyes: on foot the whole body turns, on a seat only the head. */
  #look(dt, { turn = 0, tilt = 0 }) {
    const { walker, mobility } = this;
    walker.pitch = clamp(walker.pitch + tilt, -HALF_PI + 0.02, HALF_PI - 0.02);
    if (mobility.state === 'foot') {
      walker.yaw = wrap(walker.yaw + turn);
      return;
    }
    this.head = clamp(this.head + turn, -HEAD_TURN, HEAD_TURN);
    this.lastHead = turn || tilt ? 0 : this.lastHead + dt;
    // Riders look where they are going again after a while.
    if (mobility.state === 'driving' && this.lastHead > 1.2 && mobility.bike.speed > 1) this.head *= Math.exp(-dt / 0.6);
  }

  #intent({ forward = 0, strafe = 0, run = false, brisk = false }) {
    if (this.mobility.state !== 'driving') return { forward, strafe, pace: run ? 'run' : brisk ? 'brisk' : 'walk' };
    const { speed } = this.mobility.bike;
    return { throttle: Math.max(0, forward), brake: speed > STANDING ? Math.max(0, -forward) : 0, back: forward < 0 && speed <= STANDING, steer: strafe, sprint: run };
  }

  #aim() {
    const { view, walker, mobility, riding } = this;
    if (mobility.state === 'foot') {
      if (this.head !== 0) {
        walker.yaw = wrap(walker.yaw + this.head); // getting off does not turn the eyes
        this.head = 0;
      }
      view.eye = [walker.eye.x, walker.eye.y, walker.eye.z];
      view.yaw = walker.yaw;
      view.roll = 0;
    } else {
      const { x, y, z, yaw } = mobility.pose;
      view.eye = [x, y + riding.eye, z];
      view.yaw = wrap(cameraYaw(yaw) + this.head);
      view.roll = riding.lean * LEAN_SHARE * Math.cos(this.head);
    }
    view.pitch = walker.pitch;
  }

  /** Two-wheelers standing about are in the way of traffic too, and so are animals. */
  #tellTraffic() {
    for (const b of this.mobility.bikes.values()) {
      const parked = b.id !== this.mobility.bikeId;
      const key = parked ? `${b.x} ${b.z} ${b.yaw}` : '';
      if (this.obstacles.get(b.id) === key) continue;
      this.obstacles.set(b.id, key);
      this.traffic.setObstacle(`own:${b.id}`, parked ? { x: b.x, z: b.z, yaw: b.yaw, length: b.mode.body.length, width: b.mode.body.width } : null);
    }
    let n = 0;
    this.herd?.eachObstacle((x, z, yaw, length, width) => this.traffic.setObstacle(`animal:${n++}`, { x, z, yaw, length, width }));
    for (let i = n; i < this.beasts; i++) this.traffic.setObstacle(`animal:${i}`, null);
    this.beasts = n;
  }

  #passOn() {
    const { events } = this.mobility;
    if (events.length < this.heard) this.heard = 0; // mobility shortened its list
    for (; this.heard < events.length; this.heard++) this.notices.push(events[this.heard]);
    if (this.notices.length > 100) this.notices.splice(0, 50);
  }

  // --- what the player can do ---------------------------------------------------------------------------------------------

  /** @returns {Offer | null} */
  offer() {
    const { mobility } = this;
    switch (mobility.state) {
      case 'foot': {
        const options = mobility.options();
        const rank = (o) => (o.ok ? 0 : o.reason === 'too-far' ? 2 : 1);
        return options.sort((a, b) => rank(a) - rank(b))[0] ?? null;
      }
      case 'riding':
        if (mobility.heldUp) return { action: 'alight', mode: mobility.mode.id, label: mobility.mode.label, ok: true, reason: null };
        return { action: 'stop', mode: mobility.mode.id, label: mobility.mode.label, ok: !mobility.stopWanted, reason: mobility.stopWanted ? 'stopping' : null };
      case 'seated':
        return { action: 'alight', mode: mobility.mode.id, label: mobility.mode.label, ok: true, reason: null };
      case 'driving': {
        // The search for a place beside the vehicle is made anew a few times a second, not for every picture.
        const { bike, time } = mobility;
        const { looked } = this;
        if (Math.abs(bike.speed) > STANDING || looked.bike !== bike || time < looked.at || time > looked.at + LOOK_AGAIN) {
          Object.assign(looked, { bike, at: time, can: mobility.canDismount() });
        }
        const { ok, reason } = looked.can;
        return { action: 'dismount', mode: mobility.mode.id, label: mobility.mode.label, ok, reason };
      }
      default:
        return null;
    }
  }

  /**
   * Do it. Boarding needs a destination: that of the guide unless one is given.
   * @param {Offer} offer @param {{x: number, z: number} | null} [to]
   * @returns {{ok: boolean, reason: string | null, plan?: object, request?: object}} reason 'plan-first': have `request` planned, hand the
   *   answer to desk.prepare(request, plan), and ask again. Only when `planElsewhere` is set.
   */
  use(offer, to = this.guide.target) {
    const { mobility } = this;
    if (offer.action === 'board') {
      if (!to) return { ok: false, reason: 'no-destination' };
      const v = mobility.host.state(offer.id);
      if (v && this.planElsewhere) {
        const request = requestOf({ mode: v.mode, from: v, to });
        if (!this.desk.has(request)) return { ok: false, reason: 'plan-first', request };
      }
      return mobility.board(offer.id, to);
    }
    if (offer.action === 'mount') return mobility.mount(offer.id);
    if (offer.action === 'stop') return mobility.requestStop();
    if (offer.action === 'dismount') return mobility.dismount();
    const off = mobility.alight();
    // Nowhere to get off here: go on to the next stop instead of keeping the player in the seat for good.
    if (!off.ok && mobility.state === 'seated' && off.reason !== 'vehicle-moving' && off.reason !== 'vehicle-approaching') {
      const on = mobility.goOn();
      if (on.ok) return { ok: false, reason: 'next-stop' };
    }
    return off;
  }

  // --- being somewhere ----------------------------------------------------------------------------------------------------

  /** Plain JSON. During a ride: the place beside the vehicle, on foot. */
  save() {
    const saved = this.walker.save();
    if (this.mobility.state !== 'foot') {
      const { x, z } = this.mobility.pose;
      Object.assign(saved, { x, z, y: this.terrain.heightAt(x, z) ?? saved.y, yaw: this.view.yaw, pace: 'walk' });
    }
    return { version: 1, walker: saved, bikes: [...this.mobility.bikes.values()].map((b) => ({ id: b.id, x: b.x, y: b.y, z: b.z, yaw: b.yaw })) };
  }

  /**
   * Begin somewhere, or go back to a saved state: always on foot, at rest and at a walk, at a free place that is connected to
   * the street network. The ground there must be loaded.
   * @param {{walker: object, bikes?: object[]}} state @returns {import('../core/walker.js').Placement}
   */
  restore(state) {
    this.mobility.reset();
    this.head = 0;
    const placed = this.walker.restore({ ...Object(state?.walker), pace: 'walk' }, { nav: this.nav });
    if (placed.ok) {
      this.mobility.pose = { ...this.mobility.walker.pose() };
      this.#aim();
      if (this.guide.target) this.guide.set(this.position, this.guide.target);
    }
    return placed;
  }

  /**
   * For somebody who is stuck: on foot to the nearest place from which one gets back to the streets, out of a vehicle to the
   * nearest free place beside it.
   */
  recover() {
    if (this.mobility.state === 'foot') return this.walker.recover({ nav: this.nav });
    const { x, z } = this.position;
    const { ok, reason = null } = this.restore(this.save());
    return { ok, reason, moved: ok, dist: Math.hypot(this.position.x - x, this.position.z - z) };
  }

  /** Vehicles that wait farther off, the nearest first, when there is none within reach. Where they are, no more: see Mobility.waiting(). */
  rides() {
    return this.mobility.waiting();
  }

  /**
   * Street, zone and landmark at the player's place, for the interface. `street` never carries a made-up name: where the map has
   * none it says so, and `near` tells the nearest thing with a mapped name, see street_label.js.
   */
  whereabouts() {
    const { x, z } = this.position;
    const snap = this.nav.nearest(x, z, { maxDist: 30 });
    return {
      ...this.labels.at(x, z),
      kind: snap ? this.nav.edges[snap.edge].kind : null,
      onFootOnly: this.zones.walkOnlyAt(x, z) !== null,
      closed: this.mobility.policy.zoneAt(x, z, 'auto_rickshaw') !== null, // to vehicles
    };
  }
}
