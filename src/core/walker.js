// First-person walker: an upright cylinder of WORLD.player dimensions whose feet are at `position`.
//
// The caller owns yaw and pitch and calls step(dt, input). Yaw follows the Three.js camera convention (rotation order
// YXZ): yaw 0 looks north (-z), positive yaw turns left. `eye` is where the camera goes.
//
// Frame rate: velocity and position between contacts are the exact solution of the motion, so cutting the same second
// into more or fewer frames gives the same path. Long frames are split so that kerbs, stairs and edges are met one by one.
//
// Nothing stops the walker without saying so: every step returns contacts, each with the tag of what was in the way, and
// `zone` and `paceLimited` tell when a walk-only zone holds the pace down. Zones that may be run in, see zones.js, never do.
//
// What is too high for a step but no higher than a verandah or a low wall is climbed by pushing on against it, see climber.js;
// `climbing` tells how far that is.
//
// step() only ever walks, climbs, falls, or is pushed out of something it touches. Putting the walker somewhere else takes one of
// three calls that no movement input can reach: spawn(), restore() of a saved state, and recover() for somebody who is stuck.
// In all three the walker ends up on foot and at rest, and a walk-only zone holds from the first step on.

import { WORLD } from '../shared/world_config.js';
import { CLIMBABLE, CLIMB_PACE, Climber } from './climber.js';
import { GroundProbe } from './collision_world.js';
import { NearField } from './near_field.js';
import { PaceKeeper } from './pace_keeper.js';
import { Scout } from './scout.js';
import { CYLINDER, DRAPED, PRISM } from './solid_block.js';

/** Longest internal step, in seconds and in metres of travel. */
const SUB_DT = 0.02;
const SUB_DIST = 0.1;
/** Longer frames than this are cut short: after a long hitch nobody should find they walked on blindly. */
const MAX_DT = 1;

/**
 * Time constants in seconds, for walking and for running; paces in between are in between. Walking starts and stops
 * almost at once. A run has to be built up, turns wider, and takes about a metre to come to a halt.
 */
const SPEED_UP = [0.18, 0.24];
const SLOW_DOWN = [0.12, 0.3];
/** Seconds it takes to get over a run: slowing down from one starts softly, whatever keys are released first. */
const WIND_DOWN = 0.3;
const REST_SPEED = 0.004;
const TERMINAL_SPEED = 50;

/** Share of the walking speed left when wading at maxWadeDepth. */
const DEEPEST_WADE_SPEED = 0.35;

/** Eye bob, walking and running: half the vertical travel in metres. */
const BOB = [0.011, 0.026];
/** Length of one step of the legs in metres: 0.73 at walking speed, 1.25 at a run. */
const stepLength = (speed) => 0.45 + 0.2 * speed;

const EPS_Y = 1e-6;
const IDLE = Object.freeze({ forward: 0, strafe: 0 });
const PACES = Object.freeze({ __proto__: null, walk: 'walkSpeed', brisk: 'briskSpeed', run: 'runSpeed' });

// Reasons for not accepting a new position.
const FINE = 0;
const MISSING = 1;
const HEADROOM = 2;
const SLOPE = 3;
const TOO_DEEP = 4;

const between = ([a, b], share) => a + (b - a) * share;

/** Farther out than any world made here; keeps absurd saved numbers away from the tile arithmetic. */
const FARTHEST = 1e6;
const usable = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= FARTHEST;

/** Yaw that looks along the horizontal direction (dx, dz). */
export const yawTowards = (dx, dz) => Math.atan2(-dx, -dz);

/** Compass bearing in degrees (0 north, 90 east) of a yaw. */
export function bearingOf(yaw) {
  const deg = (-yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/**
 * @typedef {object} SavedWalker plain JSON
 * @property {number} x
 * @property {number} y  feet
 * @property {number} z
 * @property {number} yaw
 * @property {number} pitch
 * @property {'walk' | 'brisk' | 'run' | number} pace the pace last asked for; always 'walk' inside a zone that holds the pace down
 */

/**
 * @typedef {object} Placement result of restore() and recover()
 * @property {boolean} ok       false: nothing has changed, see `reason`
 * @property {boolean} moved    the walker is not at the saved (or its former) place, because of `reason`
 * @property {null | 'blocked' | 'enclosed' | 'bad-state' | 'tile-not-loaded' | 'outside-terrain' | 'no-free-place'} reason
 *   blocked: something stands there now; enclosed: no way leads from there to the street, or, after recover(), none that one
 *   can walk both ways, though it may be possible to climb out; the others explain a failure
 * @property {number} dist      metres between the two places
 * @property {'walk' | 'brisk' | 'run' | number} pace what a run key or toggle should be set to now
 * @property {string} [tile]    the tile to load first, for 'tile-not-loaded'
 */

/**
 * @typedef {object} Contact something that stopped or deflected the walker during the last step
 * @property {string} tag   the collider's tag; 'terrain' for steep ground; 'missing:<reason>' where no ground is loaded
 * @property {'wall' | 'overhead' | 'headroom' | 'slope' | 'water' | 'missing' | 'embedded'} kind
 *   wall: stands in the way; overhead: hangs at head height; headroom: too low to step up here; embedded: the walker is
 *   or was inside this solid, see `embedded` and `recovered`
 * @property {number} x     point of contact
 * @property {number} z
 * @property {number} nx    horizontal unit normal pointing at the walker, 0 0 when there is none
 * @property {number} nz
 */

export class Walker {
  /**
   * @param {import('./collision_world.js').CollisionWorld} world
   * @param {object} [opts]
   * @param {number} [opts.x]
   * @param {number} [opts.z]
   * @param {number | null} [opts.y]           feet height; default: on the ground as soon as it is known
   * @param {number} [opts.yaw]
   * @param {number} [opts.pitch]
   * @param {import('./zones.js').Zones | null} [opts.zones] walk-only zones hold for this walker, whatever pace is asked for
   * @param {number | boolean} [opts.bob]      strength of the walk bob, 0 or false switches it off entirely
   * @param {number} [opts.stepSmoothing]      seconds in which the eye follows a kerb or stair, 0 for none
   * @param {readonly string[]} [opts.climbable] beginnings of the tags of what can be climbed; an empty list for nothing
   * @param {Partial<typeof WORLD.player>} [opts.body] deviations from WORLD.player
   */
  constructor(world, { x = 0, z = 0, y = null, yaw = 0, pitch = 0, zones = null, bob = 1, stepSmoothing = 0.09, climbable = CLIMBABLE, body = {} } = {}) {
    this.world = world;
    this.body = { ...WORLD.player, ...body };
    this.position = { x: 0, y: 0, z: 0 };
    this.eye = { x: 0, y: 0, z: 0 };
    this.yaw = yaw;
    this.pitch = pitch;
    this.bob = bob;
    this.stepSmoothing = stepSmoothing;

    /** Metres walked, and ground speed over the last step. */
    this.distance = 0;
    this.speed = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.grounded = false;
    /** What the walker stands on; kind and tag as in CollisionWorld.groundAt. */
    this.ground = { y: 0, kind: 'ground', tag: 'terrain', seg: null };
    this.wadeDepth = 0;
    /**
     * The zone that holds the pace down, which the walker is in or is slowing down for, else null.
     * @type {import('./zones.js').Zone | null}
     */
    this.zone = null;
    /** True while that zone makes the walker slower than was asked for. */
    this.paceLimited = false;
    /** Set while the walker is held because the ground ahead of it or under it is not loaded. */
    this.missing = null;
    /**
     * Set for one step after the walker had to be moved out of a solid: {tag, from, to, dist}. By at most the body radius,
     * except when a spawn place turned out to be blocked.
     */
    this.recovered = null;
    /** Tag of the solid in which the walker is stuck, else null. It can still walk out if there is a way; if not: recover(). */
    this.embedded = null;
    /** The pace last asked for. */
    this.pace = 'walk';
    /** @type {Contact[]} contacts of the last step. The objects are reused by the next one. */
    this.contacts = [];
    /** For testers: called with (walker, seconds, metres) after every internal step. */
    this.trace = null;

    this.zones = zones;
    this.keeper = zones === null ? null : new PaceKeeper(zones);
    this.climber = new Climber(this.body, climbable, zones);
    this.near = new NearField(this.body);
    this.base = new GroundProbe();
    this.maxSlope = Math.tan((this.body.maxSlopeDeg * Math.PI) / 180) * (1 + 1e-9);
    this.slope = [0, 0];
    /** @type {Contact[]} */
    this.pool = [];
    this.feet = 0;
    this.refusal = FINE;
    this.refusedBy = -1;
    this.moveX = 0;
    this.moveZ = 0;
    this.terrain = 0;
    this.onMover = false;
    this.arriving = false; // spawned, but the ground there is not loaded yet
    this.mayClimb = true;
    this.effort = 0; // 0 walking, 1 running
    this.stepOffset = 0;
    this.stride = 0;
    this.sway = 0;
    this.decayKey = NaN;
    this.decayTau = NaN;
    this.decay = 0;
    this.spawn(x, z, { y, yaw, pitch });
  }

  /**
   * Put the walker down at (x, z), on the ground or with the feet at y, and at rest. Meant for places known to be free
   * (CollisionWorld.standAt); from a blocked one the walker is moved to the nearest good place, see `recovered`.
   */
  spawn(x, z, { y = null, yaw = this.yaw, pitch = this.pitch } = {}) {
    this.position.x = x;
    this.position.y = y ?? 0;
    this.position.z = z;
    this.yaw = yaw;
    this.pitch = pitch;
    this.placed = y !== null;
    this.arriving = true;
    this.vx = this.vy = this.vz = 0;
    this.speed = 0;
    this.effort = 0;
    this.grounded = false;
    this.wadeDepth = 0;
    this.stepOffset = 0;
    this.paceLimited = false;
    this.contacts.length = 0;
    this.recovered = null;
    if (this.climber.raised) this.climber.land(this.near);
    this.#settle();
    this.#remember();
    this.#updateEye(0);
  }

  /** Freeze ordinary grounded foot momentum at the full-city map boundary. No teleport or change to vertical physics. */
  stopForMap() {
    if (!this.grounded || this.onMover || this.climber.raised || this.climber.share !== null || this.missing !== null || this.embedded !== null) return false;
    this.vx = this.vz = this.speed = this.effort = 0;
    this.climber.stop();
    return true;
  }

  /** Everything restore() needs, as plain JSON. @returns {SavedWalker} */
  save() {
    const { x, y, z } = this.position;
    const slow = this.zones !== null && this.zones.slowAt(x, z) !== null;
    return { x, y, z, yaw: this.yaw, pitch: this.pitch, pace: slow ? 'walk' : this.pace };
  }

  /**
   * Go back to a saved state: on foot and at rest, whatever else the state says about speed, sprinting or vehicles. If the
   * place is blocked now or there is no way out of it, not even by climbing, the nearest good place is taken, preferably on
   * the same side of a walk-only border. On very large grounds, where the search for a way out gives up, they stay where they
   * were. Load the tiles around the place first. x and z are needed, everything else is optional: a missing height, or one that
   * no longer fits, is that of the floor at the place. A state that cannot be used changes nothing.
   * @param {unknown} state
   * @param {{nav?: import('./nav.js').NavGraph | null}} [options] nav: a good place is one that is connected to this network
   * @returns {Placement}
   */
  restore(state, { nav = null } = {}) {
    return this.#goTo(state, nav, false, false);
  }

  /**
   * For somebody who is stuck: to the nearest good place, as restore() does. Does nothing when the walker already is at a
   * good place, so it cannot be used to get about. A yard that one can only climb out of is not a good place here, nor is one
   * from which no way to the street has been found: if there is no other within 150 m, the answer is 'no-free-place'.
   * @param {{nav?: import('./nav.js').NavGraph | null}} [options]
   * @returns {Placement}
   */
  recover({ nav = null } = {}) {
    return this.#goTo(this.save(), nav, true, this.embedded === null && this.missing === null && this.grounded);
  }

  /**
   * @param {boolean} stuck  whether somebody asks for help, or comes back to where they have been
   * @param {boolean} standing the walker already stands there, so if it is a good place there is nothing to do
   */
  #goTo(state, nav, stuck, standing) {
    const { x, y, z, yaw, pitch, pace } = Object(state);
    const failed = (reason, extra) => ({ ok: false, moved: false, reason, dist: 0, pace: this.pace, ...extra });
    if (!usable(x) || !usable(z)) return failed('bad-state');
    const missing = this.world.missingAt(x, z);
    if (missing !== null) return failed(missing.reason, { tile: missing.tile });
    const scout = this.#scout();
    const place = scout.nearestPlace(x, usable(y) ? y : null, z, { zones: this.zones, nav, stay: !stuck });
    if (place === null) return scout.unloaded === null ? failed('no-free-place') : failed('tile-not-loaded', { tile: scout.unloaded });
    if (standing && place.reason === null) return { ok: true, moved: false, reason: null, dist: 0, pace: this.pace };
    this.spawn(place.x, place.z, {
      y: place.y,
      yaw: usable(yaw) ? yaw % (2 * Math.PI) : 0,
      pitch: usable(pitch) ? Math.min(Math.PI / 2, Math.max(-Math.PI / 2, pitch)) : 0,
    });
    const known = Object.hasOwn(PACES, pace) || (usable(pace) && pace >= 0);
    this.pace = this.zone !== null || !known ? 'walk' : pace;
    const moved = place.reason !== null; // if only the level of the floor has changed, it still is the same place
    return { ok: true, moved, reason: place.reason, dist: moved ? Math.hypot(place.dist, usable(y) ? place.y - y : 0) : 0, pace: this.pace };
  }

  #scout() {
    return new Scout(this.world, this.body, undefined, this.climber.tags);
  }

  /** Compass bearing of the view in degrees. */
  get bearing() {
    return bearingOf(this.yaw);
  }

  /** How much of a climb is done, 0..1; null when not climbing. The feet are in the air then, and `grounded` is false. */
  get climbing() {
    return this.climber.share;
  }

  /** What the legs are doing. @returns {'stand' | 'walk' | 'run'} */
  get gait() {
    if (this.speed < 0.1) return 'stand';
    return this.speed > (this.body.walkSpeed + this.body.runSpeed) / 2 ? 'run' : 'walk';
  }

  /**
   * Advance by dt seconds.
   * @param {number} dt
   * @param {{forward?: number, strafe?: number, pace?: 'walk' | 'brisk' | 'run' | number, climb?: boolean}} [input] forward
   *   and strafe (positive = right) in -1..1; pace is a name or a speed in m/s, at most runSpeed; climb: false for
   *   somebody who is to stay on the ground, whatever they push against
   * @returns {Contact[]} what was in the way; same array as `contacts`, valid until the next step
   */
  step(dt, input = IDLE) {
    const p = this.position;
    const { world } = this;
    this.contacts.length = 0;
    this.recovered = null;
    if (!(dt > 0)) return this.contacts;
    if (dt > MAX_DT) dt = MAX_DT;
    if (p.x !== this.lastX || p.y !== this.lastY || p.z !== this.lastZ || this.missing !== null || !this.near.isCurrent(world)) this.#settle();
    else if (world.movers.version !== this.moversVersion || this.embedded !== null) this.#dodge();

    const forward = input.forward ?? 0;
    const strafe = input.strafe ?? 0;
    const amount = Math.sqrt(forward * forward + strafe * strafe);
    this.pace = input.pace ?? 'walk';
    this.mayClimb = input.climb !== false;
    const wanted = this.#speedOf(this.pace) * Math.min(1, amount);
    let dx = 0;
    let dz = 0;
    if (amount > 0) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      dx = (cos * strafe - sin * forward) / amount;
      dz = (-sin * strafe - cos * forward) / amount;
    }
    // One such number would stay in the position for good.
    if (!(amount >= 0) || dx !== dx || dz !== dz) throw new Error(`Walker: forward ${forward}, strafe ${strafe} or yaw ${this.yaw} is not a number`);

    const before = this.distance;
    const current = Math.sqrt(this.vx * this.vx + this.vz * this.vz);
    if (wanted === 0 && current < REST_SPEED) this.vx = this.vz = 0;
    this.paceLimited = false;
    if (wanted === 0 && this.vx === 0 && this.vz === 0 && this.grounded && !this.onMover) {
      this.effort = 0;
      this.climber.stop();
      this.#easeStep(dt);
    } else {
      const parts = Math.max(1, Math.ceil(dt * Math.max(1 / SUB_DT, Math.max(current, wanted) / SUB_DIST) - 1e-9));
      for (let i = 0; i < parts; i++) this.#move(dt / parts, dx, dz, wanted);
    }
    this.speed = (this.distance - before) / dt;
    this.#updateEye(dt);
    this.#remember();
    return this.contacts;
  }

  #speedOf(pace) {
    if (typeof pace === 'number' && pace >= 0) return Math.min(this.body.runSpeed, pace);
    const name = PACES[pace];
    if (name === undefined) throw new Error(`Walker: unknown pace "${pace}"`);
    return this.body[name];
  }

  #remember() {
    this.lastX = this.position.x;
    this.lastY = this.position.y;
    this.lastZ = this.position.z;
    this.moversVersion = this.world.movers.version;
  }

  #decay(h, tau) {
    if (h !== this.decayKey || tau !== this.decayTau) {
      this.decayKey = h;
      this.decayTau = tau;
      this.decay = Math.exp(-h / tau);
    }
    return this.decay;
  }

  /** One internal step of h seconds, going for `wanted` m/s in the unit direction (dx, dz). */
  #move(h, dx, dz, wanted) {
    const p = this.position;
    const { near, base, body, keeper, climber } = this;
    if (climber.due < h - 1e-9) {
      // A climb begins, gets to the edge or ends within this step: up to that moment, and on from there.
      const first = climber.due;
      this.#move(first, dx, dz, wanted);
      this.#move(h - first, dx, dz, wanted);
      return;
    }
    let climbing = climber.share !== null;
    if (climbing) {
      if (wanted > 0 && climber.heldBy(dx, dz)) ({ dx, dz } = climber);
      else if (this.feet <= p.y + EPS_Y) {
        climber.stop(); // let go before the body was over the edge
        climbing = false;
      }
      if (climbing) wanted = Math.min(wanted, CLIMB_PACE);
    }
    const before = Math.sqrt(this.vx * this.vx + this.vz * this.vz);
    const limit = keeper === null ? Infinity : keeper.limitAt(p.x, p.z);
    this.moveX = this.vx * h;
    this.moveZ = this.vz * h;
    if (this.grounded || climbing) this.#push(h, dx, dz, Math.min(wanted, limit));
    if (keeper !== null) keeper.restrain(this, h, before);

    const reach = Math.sqrt(this.moveX * this.moveX + this.moveZ * this.moveZ);
    near.ensure(this.world, p.x, p.z, reach);
    let forced = false;
    for (let attempt = 0; ; attempt++) {
      this.#slide(reach);
      if (keeper !== null && keeper.overruns(this, near.x, near.z, h)) this.#slide(reach);
      if (this.#judge(near.x, near.z)) break;
      const step = near.on;
      if (attempt < 3 && this.#deflect(near.x, near.z)) {
        if (this.refusal === HEADROOM) {
          // There is no room on top of that step, so for this move it is a wall.
          near.forced[step] = 1;
          forced = true;
        }
        continue;
      }
      near.prepare(p.x, p.z, p.y, reach, climbing ? climber.top : p.y);
      near.slide(p.x, p.z, 0, 0);
      this.vx = this.vz = 0;
      this.#judge(p.x, p.z);
      break;
    }
    if (forced) near.release();
    if (keeper !== null) {
      this.zone = keeper.zone;
      this.paceLimited = keeper.zone !== null && wanted > keeper.walk;
    }
    if (base.missing !== null) {
      this.vy = 0; // nothing known under the feet: wait, do not fall
      climber.stop();
      return;
    }

    this.vx = near.vx;
    this.vz = near.vz;
    // Running into a corner ends there: legs do not let the rest of the run carry them out again along the other wall.
    if (near.held > 1 && this.vx * dx + this.vz * dz < 0) this.vx = this.vz = 0;
    for (let k = 0; k < near.hits; k++) {
      const s = near.hitSolid[k];
      if (climbing && near.y1[s] <= climber.top + EPS_Y) continue; // not in the way: it is being climbed
      this.#report(near.y0[s] > p.y + body.stepUp ? 'overhead' : 'wall', near.tag[s], near.hitX[k], near.hitZ[k], near.hitNx[k], near.hitNz[k]);
    }
    if (limit < wanted && this.grounded) {
      const outside = keeper.timeOutside(this, near.x, near.z, h);
      if (outside > 0) this.#push(outside, dx, dz, wanted);
    }

    const mx = near.x - p.x;
    const mz = near.z - p.z;
    const moved = Math.sqrt(mx * mx + mz * mz);
    const from = p.y;
    if (climbing) {
      p.y = climber.rise(h);
      this.vy = climber.speed;
      if (climber.share === null) {
        // Up. If something has kept the body from getting over the edge, there is nothing under the feet.
        this.grounded = this.feet >= p.y - body.stepUp - EPS_Y;
        this.vy = 0;
      }
    } else if (this.grounded && this.feet >= from - body.stepUp - EPS_Y) {
      p.y = this.feet;
      // A jump in height that no walkable slope explains is a kerb or a stair: let the eye follow smoothly.
      const rise = p.y - from;
      if (rise > moved * 1.05 + 0.02 || rise < -moved * 1.05 - 0.02) this.stepOffset -= rise;
    } else {
      const vy = this.grounded ? 0 : this.vy;
      const y = from + vy * h - 0.5 * body.gravity * h * h;
      this.vy = Math.max(-TERMINAL_SPEED, vy - body.gravity * h);
      this.grounded = y <= this.feet;
      p.y = this.grounded ? this.feet : y;
      if (this.grounded) this.vy = 0;
    }
    this.#easeStep(h);
    p.x = near.x;
    p.z = near.z;
    this.terrain = base.terrain;
    this.distance += moved;
    this.stride += moved / stepLength(moved / h);
    this.#noteGround();
    if (climber.raised && !climbing && this.grounded && p.y <= this.terrain + body.stepUp + EPS_Y) climber.land(near);
    if (near.hits > 0 && wanted > 0 && this.mayClimb && !climbing) climber.lean(this, h, dx, dz);
    else if (climber.pressed > 0) climber.stop();
    if (this.trace !== null) this.trace(this, h, moved);
  }

  /** The legs at work: velocity after h seconds, and the way until then, when going for `wanted` m/s in direction (dx, dz). */
  #push(h, dx, dz, wanted) {
    const { body } = this;
    const share = Math.min(1, Math.max(0, (wanted - body.walkSpeed) / (body.runSpeed - body.walkSpeed)));
    let effort = share;
    if (this.effort > share + 1e-3) {
      const over = this.effort - share;
      effort = share + over * Math.exp((-0.5 * h) / WIND_DOWN); // half way through the step
      this.effort = share + over * Math.exp(-h / WIND_DOWN);
    } else this.effort = share;
    const tau = between(wanted > 0 ? SPEED_UP : SLOW_DOWN, effort);

    if (this.wadeDepth > 0) wanted *= 1 - (1 - DEEPEST_WADE_SPEED) * Math.min(1, this.wadeDepth / body.maxWadeDepth);
    const tx = dx * wanted;
    const tz = dz * wanted;
    // dv/dt = (target - v) / tau, solved exactly. Linear, so sliding along a wall obeys the same law.
    const keep = this.#decay(h, tau);
    const ex = this.vx - tx;
    const ez = this.vz - tz;
    this.moveX = tx * h + ex * tau * (1 - keep);
    this.moveZ = tz * h + ez * tau * (1 - keep);
    this.vx = tx + ex * keep;
    this.vz = tz + ez * keep;
  }

  /**
   * The way the body takes, sliding along what it meets. If it has reached a higher footing by then, it goes on from that:
   * on the corner of a stair two steps can be millimetres apart, and beside a ramp the part one can step onto and the part
   * that is too high.
   */
  #slide(reach) {
    const { near, base, position: p } = this;
    const { stepUp } = this.body;
    let { y } = p;
    let dx = this.moveX;
    let dz = this.moveZ;
    near.prepare(p.x, p.z, y, reach, this.climber.share === null ? y : this.climber.top);
    near.slide(p.x, p.z, dx, dz, this.vx, this.vz);
    while (near.hits > 0 && this.grounded) {
      const s = near.hitSolid[0];
      // A house is a wall from any step.
      if (near.y1[s] > y + 2 * stepUp + EPS_Y && (near.type[s] === PRISM || near.type[s] === CYLINDER)) return;
      const { firstX: x, firstZ: z, firstT: t } = near;
      this.world.baseAt(x, z, base);
      if (base.missing !== null) return;
      const feet = near.support(x, z, base.y);
      if (feet <= y + EPS_Y || near.ceiling(x, z, feet) >= 0) return;
      y = feet;
      dx *= 1 - t;
      dz *= 1 - t;
      near.prepare(x, z, y, reach);
      near.slide(x, z, dx, dz, this.vx, this.vz);
    }
  }

  /** Can the walker be at (x, z)? Finds the height of its feet there. */
  #judge(x, z) {
    const { near, base, body, position: p } = this;
    this.refusal = FINE;
    near.on = -1;
    this.world.baseAt(x, z, base);
    if (base.missing !== null) {
      this.refusal = MISSING;
      return false;
    }
    const feet = near.support(x, z, base.y);
    this.feet = feet;
    if (feet > p.y + EPS_Y) {
      const s = near.ceiling(x, z, feet);
      if (s >= 0) {
        this.refusal = HEADROOM;
        this.refusedBy = s;
        return false;
      }
    }
    if (near.on < 0 && this.grounded && base.terrain > this.terrain + EPS_Y) {
      // Uphill. The steepness of the ground counts, not that of the way: nobody gets up a bank by going at a slant.
      const slope = this.world.terrain.gradientAt(x, z, this.slope);
      if (slope !== null && slope[0] * slope[0] + slope[1] * slope[1] > this.maxSlope * this.maxSlope) {
        this.refusal = SLOPE;
        return false;
      }
    }
    const { surface } = base;
    if (surface.kind === 'water') {
      const depth = surface.level === null ? (near.on < 0 ? Infinity : 0) : surface.level - feet;
      if (depth > body.maxWadeDepth && depth > this.wadeDepth + EPS_Y && (x !== p.x || z !== p.z)) {
        this.refusal = TOO_DEEP;
        return false;
      }
    }
    return true;
  }

  /** The move to (x, z) was refused. Report why, and change the move so that it slides past if that makes sense. */
  #deflect(x, z) {
    const { near, base, position: p } = this;
    if (this.refusal === MISSING) {
      this.missing = this.world.missingAt(x, z);
      this.#report('missing', `missing:${base.missing}`, x, z, 0, 0);
      return false;
    }
    if (this.refusal === HEADROOM) {
      this.#report('headroom', near.tag[this.refusedBy], x, z, 0, 0);
      const step = near.on;
      const plain = step >= 0 && (near.type[step] === PRISM || near.type[step] === CYLINDER);
      return plain && near.forced[step] === 0 && !near.overlaps(step, p.x, p.z);
    }
    // Steep ground pushes downhill, deep water back towards the shallows (uphill).
    const slope = this.world.terrain.gradientAt(x, z, this.slope);
    const steepness = slope ? Math.sqrt(slope[0] * slope[0] + slope[1] * slope[1]) : 0;
    const way = this.refusal === SLOPE ? -1 : 1;
    const nx = steepness > 0 ? (way * slope[0]) / steepness : 0;
    const nz = steepness > 0 ? (way * slope[1]) / steepness : 0;
    if (this.refusal === SLOPE) this.#report('slope', 'terrain', x, z, nx, nz);
    else this.#report('water', base.surface.tag, x, z, nx, nz);
    const into = this.moveX * nx + this.moveZ * nz;
    if (!(into < 0) || (this.refusal === TOO_DEEP && base.surface.bed !== null)) return false;
    // The contour curves: aim very slightly off it, so that following it does not end in another refusal.
    const off = -0.05 * into;
    this.moveX += (off - into) * nx;
    this.moveZ += (off - into) * nz;
    const speed = this.vx * nx + this.vz * nz;
    if (speed < 0) {
      this.vx -= speed * nx;
      this.vz -= speed * nz;
    }
    return true;
  }

  #noteGround() {
    const { ground, near, base } = this;
    const { surface } = base;
    ground.y = this.feet;
    ground.seg = null;
    this.onMover = near.on >= near.fixed;
    if (near.on >= 0) {
      ground.tag = near.tag[near.on];
      ground.kind = near.type[near.on] === DRAPED ? ground.tag.slice('surface:'.length) : 'solid';
    } else {
      ground.tag = surface.tag;
      ground.kind = surface.kind;
      ground.seg = surface.seg;
    }
    this.wadeDepth = surface.level === null ? 0 : Math.max(0, surface.level - this.position.y);
  }

  #report(kind, tag, x, z, nx, nz) {
    const { contacts, pool } = this;
    for (const c of contacts) {
      if (c.tag === tag && c.kind === kind) {
        c.x = x;
        c.z = z;
        c.nx = nx;
        c.nz = nz;
        return;
      }
    }
    const c = (pool[contacts.length] ??= { tag: '', kind: 'wall', x: 0, z: 0, nx: 0, nz: 0 });
    c.tag = tag;
    c.kind = kind;
    c.x = x;
    c.z = z;
    c.nx = nx;
    c.nz = nz;
    contacts.push(c);
  }

  /** The walker has been put here, or the world around it has changed: find its footing, and free it if possible. */
  #settle() {
    const p = this.position;
    const { near, base, world, keeper } = this;
    near.version = -1;
    this.climber.stop();
    this.embedded = null;
    if (keeper !== null) {
      keeper.limitAt(p.x, p.z);
      this.zone = keeper.zone;
    }
    world.baseAt(p.x, p.z, base);
    if (base.missing !== null) {
      this.missing = world.missingAt(p.x, p.z);
      this.#report('missing', `missing:${base.missing}`, p.x, p.z, 0, 0);
      return;
    }
    this.missing = null;
    const { arriving } = this;
    this.arriving = false;
    this.terrain = base.terrain;
    near.ensure(world, p.x, p.z, 0.5);
    if (!this.placed || p.y < base.y) p.y = base.y;
    const stuckIn = near.obstruction(p.x, p.z, p.y);
    if (stuckIn >= 0) this.#free(stuckIn, arriving);
    this.feet = near.rest(p.x, p.z, p.y, base.y);
    if (!this.placed) {
      p.y = this.feet;
      this.placed = true;
      this.grounded = true;
    }
    if (p.y <= this.feet + EPS_Y) {
      p.y = this.feet;
      this.grounded = true;
      this.vy = 0;
    } else if (this.grounded && p.y > this.feet + this.body.stepUp) this.grounded = false; // the floor is gone
    this.#noteGround();
  }

  /** Movers have new poses, or the walker is still stuck in something. */
  #dodge() {
    const p = this.position;
    const { near, world } = this;
    near.ensure(world, p.x, p.z, this.body.radius);
    const solid = near.obstruction(p.x, p.z, p.y);
    if (solid < 0) this.embedded = null;
    else if (this.#free(solid, false)) this.#settle();
  }

  /**
   * Inside a solid: push the body out if it merely overlaps the solid, never through a wall. Where that is not possible,
   * someone who is just arriving is taken to the nearest good place; everyone else stays, is told so by the contacts, and
   * can walk out or ask to recover().
   * @returns {boolean} whether the walker is free now
   */
  #free(solid, arriving) {
    const p = this.position;
    const { near, world } = this;
    this.climber.stop();
    const tag = near.tag[solid];
    const moving = solid >= near.fixed;
    const from = { x: p.x, y: p.y, z: p.z };
    this.embedded = tag;
    this.#report('embedded', tag, p.x, p.z, 0, 0);
    if (near.pushOut(p.x, p.z, p.y) && near.obstruction(near.x, near.z, p.y) < 0) {
      p.x = near.x;
      p.z = near.z;
    } else {
      const place = arriving ? this.#scout().nearestPlace(p.x, p.y, p.z, { zones: this.zones }) : null;
      if (place === null) return false;
      p.x = place.x;
      p.y = place.y;
      p.z = place.z;
    }
    this.embedded = null;
    if (!moving) this.vx = this.vz = 0;
    near.version = -1;
    near.ensure(world, p.x, p.z, 0.5);
    world.baseAt(p.x, p.z, this.base);
    this.terrain = this.base.terrain;
    if (p.y < this.base.y) p.y = this.base.y;
    this.recovered = { tag, from, to: { x: p.x, y: p.y, z: p.z }, dist: Math.hypot(p.x - from.x, p.z - from.z) };
    return true;
  }

  /** The eye catches up with a kerb or stair. */
  #easeStep(dt) {
    if (this.stepOffset === 0) return;
    this.stepOffset *= this.stepSmoothing > 0 ? Math.exp(-dt / this.stepSmoothing) : 0;
    if (Math.abs(this.stepOffset) < 1e-4) this.stepOffset = 0;
  }

  #updateEye(dt) {
    const p = this.position;
    let bob = 0;
    if (this.bob) {
      const { walkSpeed, briskSpeed, runSpeed } = this.body;
      const run = Math.min(1, Math.max(0, (this.speed - briskSpeed) / (runSpeed - briskSpeed)));
      const target = this.grounded ? between(BOB, run) * Math.min(1, this.speed / walkSpeed) : 0;
      this.sway += (target - this.sway) * (1 - Math.exp(-dt / 0.25));
      bob = -Number(this.bob) * this.sway * (1 - Math.cos(2 * Math.PI * this.stride));
    }
    this.eye.x = p.x;
    this.eye.y = p.y + this.body.eyeHeight + this.stepOffset + bob;
    this.eye.z = p.z;
  }
}
