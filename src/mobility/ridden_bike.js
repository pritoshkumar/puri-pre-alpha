// A bicycle, scooter or motorcycle under the player's own control: throttle, brakes, steering, lean.
//
// Kinematic single-track model: the rear wheel follows the frame, the front wheel is steered, yaw rate = v tan(steer) / L.
// How far the bars turn is limited by the sideways acceleration the mode allows, so turning circles grow with speed.
// Riders are never stopped silently: every stop comes with a notice naming its cause.

import { clamp, forwardOf, toWorld, wrap } from './frame.js';
import { SURFACE_FACTOR, streetCap } from './modes.js';
import { WHEEL_STEP } from './world_port.js';

const MAX_MOVE = 0.1; // metres per substep: well below the body radius, so no wall is skipped
const PADDLE = 0.7; // m/s, feet on the ground
const EARTH_SPEED = 2.8;
const STOP_MARGIN = 0.6; // metres kept to a boundary
const LEANING = 5; // per second
const LEAN_RATE = 0.9; // radians per second: the head of a rider moves sideways at walking pace at most

export class RiddenBike {
  /**
   * @param {import('./modes.js').VehicleMode} mode
   * @param {{x: number, y: number, z: number, yaw: number}} pose centre of the vehicle
   */
  constructor(mode, pose) {
    this.mode = mode;
    this.x = pose.x;
    this.y = pose.y;
    this.z = pose.z;
    this.yaw = pose.yaw;
    /** metres per second, negative while paddling backwards */
    this.speed = 0;
    /** steering angle in radians, positive to the RIGHT */
    this.steer = 0;
    /** lean in radians, positive to the right */
    this.lean = 0;
    this.limit = mode.max;
    /** @type {string | null} street segment under the bike */
    this.seg = null;
  }

  /** Distance needed to stop from the present speed with comfortable braking. */
  get stopping() {
    return this.speed ** 2 / (2 * this.mode.brake);
  }

  /**
   * @param {number} dt seconds
   * @param {{throttle?: number, brake?: number, steer?: number, sprint?: boolean, back?: boolean}} input
   *   throttle, brake 0..1; steer -1 (left) .. 1 (right); back: push backwards with the feet
   * @param {{world: import('./world_port.js').WorldPort, policy: import('./access.js').AccessPolicy}} env
   * @returns {Array<{kind: string, [key: string]: any}>} notices
   */
  step(dt, { throttle = 0, brake = 0, steer = 0, sprint = false, back = false }, { world, policy }) {
    const notices = [];
    const { mode } = this;
    for (let left = Math.min(dt, 0.25); left > 1e-9; ) {
      const h = Math.min(left, 1 / 60);
      left -= h;
      const here = policy.spot(this.x, this.z, mode, world.surfaceAt(this.x, this.z));
      this.seg = here.seg?.id ?? this.seg;
      const factor = here.seg ? 1 : (SURFACE_FACTOR[world.surfaceAt(this.x, this.z)?.kind] ?? 1);
      // `max` is for pedalling hard; a motor has cruise = max.
      let limit = Math.min(sprint ? mode.max : mode.cruise, here.seg ? streetCap(here.seg, mode) : mode.max * factor);
      if (world.surfaceAt(this.x, this.z)?.kind === 'earth') limit = Math.min(limit, EARTH_SPEED);

      // Steering: the bars move at a finite rate towards what this speed allows.
      const { wheelbase, maxSteer, steerRate, coast } = mode.handling;
      const v2 = this.speed ** 2;
      const lock = v2 > 0.01 ? Math.min(maxSteer, Math.atan((wheelbase * mode.lateral) / v2)) : maxSteer;
      const wanted = clamp(steer, -1, 1) * lock;
      this.steer = clamp(this.steer + clamp(wanted - this.steer, -steerRate * h, steerRate * h), -lock, lock);

      // The rider brakes in time for ground that is closed to this vehicle. Already on such ground (a street that has just
      // been closed): only paddling is left, or getting off.
      const ahead = here.ok ? this.#look(world, policy) : null;
      if (!here.ok) limit = PADDLE;
      else if (ahead) limit = Math.min(limit, Math.sqrt(2 * mode.brake * Math.max(0, ahead.dist - STOP_MARGIN)));
      this.limit = limit;

      if (back && this.speed <= 0.05) this.speed = -PADDLE;
      else {
        if (this.speed < 0) this.speed = 0;
        if (brake > 0) this.speed = Math.max(0, this.speed - clamp(brake, 0, 1) * mode.brake * h);
        else if (throttle > 0 && this.speed <= limit) this.speed = Math.min(limit, this.speed + clamp(throttle, 0, 1) * mode.accel * h);
        else this.speed = Math.max(0, this.speed - coast * h);
        if (this.speed > limit) this.speed = Math.max(limit, this.speed - mode.brake * h);
        if (ahead && ahead.dist <= STOP_MARGIN + 0.005 && throttle > 0) {
          this.speed = 0;
          notices.push({ kind: 'boundary', reason: ahead.reason, zone: ahead.zone?.id ?? null, text: ahead.zone?.notice ?? null });
        }
      }
      if (this.speed !== 0) this.#advance(h, world, policy, here.ok, notices);
      // The rider needs a moment to lean over, much longer than to turn the bars; the eyes go along.
      const lean = Math.atan((this.speed ** 2 * Math.tan(this.steer)) / (wheelbase * 9.81));
      this.lean += clamp((lean - this.lean) * (1 - Math.exp(-h * LEANING)), -h * LEAN_RATE, h * LEAN_RATE);
    }
    return notices;
  }

  /** Pose after moving `d` metres with the present steering; the rear wheel is the reference. */
  #moved(d) {
    const { wheelbase } = this.mode.handling;
    const [fx, fz] = forwardOf(this.yaw);
    let rx = this.x - (fx * wheelbase) / 2;
    let rz = this.z - (fz * wheelbase) / 2;
    const turn = (-d * Math.tan(this.steer)) / wheelbase; // to the right is a falling yaw
    const mid = this.yaw + turn / 2;
    const chord = Math.abs(turn) > 1e-9 ? (2 * Math.sin(turn / 2)) / turn : 1;
    rx += Math.sin(mid) * d * chord;
    rz += Math.cos(mid) * d * chord;
    const yaw = wrap(this.yaw + turn);
    const [gx, gz] = forwardOf(yaw);
    return { x: rx + (gx * wheelbase) / 2, z: rz + (gz * wheelbase) / 2, yaw };
  }

  /** First ground ahead of the front wheel, along the present curve, on which this vehicle may not be. */
  #look(world, policy) {
    const range = this.stopping + STOP_MARGIN + Math.max(1, this.speed * 0.3);
    const at = (d) => {
      const [x, z] = toWorld(this.#moved(d), 0, this.mode.body.length / 2);
      return policy.spot(x, z, this.mode, world.surfaceAt(x, z));
    };
    for (let d = 0; d <= range; d += 0.25) {
      const spot = at(d);
      if (spot.ok) continue;
      // Find the edge itself, so that braking is smooth right up to the stop.
      let [free, closed] = [Math.max(0, d - 0.25), d];
      while (closed - free > 0.002) {
        const mid = (free + closed) / 2;
        if (at(mid).ok) free = mid;
        else closed = mid;
      }
      return { dist: free, reason: spot.reason, zone: spot.zone };
    }
    return null;
  }

  #advance(h, world, policy, legal, notices) {
    const total = this.speed * h;
    const n = Math.ceil(Math.abs(total) / MAX_MOVE);
    for (let k = 0; k < n; k++) {
      const pose = this.#moved(total / n);
      const stop = (kind, extra = {}) => {
        notices.push({ kind, speed: Math.abs(this.speed), ...extra });
        this.speed = 0;
      };
      const y = world.groundY(pose.x, pose.z);
      if (y === null) return stop('ground-not-loaded');
      if (Math.abs(y - this.y) > WHEEL_STEP) return stop('kerb');
      if (legal) {
        // The whole body stays off closed ground, not just the front wheel (e.g. when steering along a boundary).
        const zone = policy.zoneUnder(pose, this.mode);
        if (zone) return stop('boundary', { reason: 'restricted-zone', zone: zone.id, text: zone.notice });
        for (const end of [1, -1]) {
          const [x, z] = toWorld(pose, 0, (end * this.mode.handling.wheelbase) / 2);
          const spot = policy.spot(x, z, this.mode, world.surfaceAt(x, z));
          if (!spot.ok) return stop('boundary', { reason: spot.reason, zone: null, text: null });
        }
      }
      const tag = world.inTheWay(this, pose, y, this.mode);
      if (tag !== null) return stop('contact', { tag });
      Object.assign(this, pose, { y });
    }
  }
}
