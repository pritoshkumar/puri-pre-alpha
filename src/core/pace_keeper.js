// Keeps a walker at walking pace inside walk-only zones without a permission to run (Zones.slowAt), and has it slow down before the border instead of behind it.
//
// Outside, a walker who is heading in may move no faster than
//     walk + (distance to the border along its way - MARGIN) / BRAKE_TIME
// which takes a runner down to a walk over the last 2.7 m, in about a second and without a jerk. Within a step the law is
// solved exactly, so the frame rate does not matter. Running along or away from the border is not affected at all.
//
// Someone who runs close along the border and suddenly turns in could only keep to this law by stopping dead. Instead the
// walker slows down at BRAKE_LIMIT and takes the turn wider, beside the border, until it is slow enough to cross. Only
// where the border turns up straight ahead, behind a corner, does it slow down harder: as hard as the distance requires.
//
// Guaranteed for every single step: one that starts or ends inside a zone is no longer than a walking step.

import { BorderHit } from './zones.js';

/** Metres before the border where walking pace is reached. More than a walker covers in one internal step. */
const MARGIN = 0.1;
/** Seconds. */
const BRAKE_TIME = 1;
/** Hardest slowing down in m/s2, for those who turn in at the last moment. The way in itself takes 4 at most. */
const BRAKE_LIMIT = 8;
/** How fast the way is turned aside for that, in radians per second. More than the legs manage in the other direction. */
const TURN_LIMIT = 8;
/** Sine of the angle to the border from which on it is no longer turned aside. */
const STEEP = 0.7;
/** Rounding: a pace this much above walking still is walking. */
const SLACK = 1 + 1e-9;

export class PaceKeeper {
  /** @param {import('./zones.js').Zones} zones */
  constructor(zones) {
    this.zones = zones;
    this.walk = zones.walkSpeed;
    /** The zone whose limit held in the last step: the one the walker is in, or the one it is slowing down for. */
    this.zone = null;
    this.border = new BorderHit();
    this.length = 0;
    this.speed = 0;
  }

  /** Speed limit at (x, z). Has to be asked at the start of every step, before restrain(). */
  limitAt(x, z) {
    this.zone = this.zones.slowAt(x, z);
    return this.zone === null ? Infinity : this.walk;
  }

  /**
   * Limit a step before it is taken.
   * @param {{position: {x: number, z: number}, moveX: number, moveZ: number, vx: number, vz: number}} body wants to move by
   *   (moveX, moveZ) and to have the velocity (vx, vz) afterwards; both are reduced where necessary
   * @param {number} h       duration of the step in seconds
   * @param {number} before  speed at its start
   */
  restrain(body, h, before) {
    const { zones, walk, border } = this;
    const { x, z } = body.position;
    if (this.zone !== null) {
      scale(body, walk * h, walk);
      return;
    }
    let turn = TURN_LIMIT * h;
    for (let round = 1; ; round++) {
      const length = Math.sqrt(body.moveX * body.moveX + body.moveZ * body.moveZ);
      const speed = Math.max(length / h, Math.sqrt(body.vx * body.vx + body.vz * body.vz));
      if (length === 0 || speed <= walk * SLACK) return;
      const dx = body.moveX / length;
      const dz = body.moveZ / length;
      const dist = zones.borderAhead(x, z, dx, dz, MARGIN + (speed - walk) * BRAKE_TIME + length, border);
      if (dist === Infinity) return;
      this.#approach(dist - MARGIN, length / h, h);
      if (this.length >= length && this.speed >= speed) return; // the border is still far enough away
      this.zone = border.zone;
      const current = Math.min(before, speed);
      const left = dist - MARGIN;
      if (this.speed >= current - BRAKE_LIMIT * h) {
        scale(body, this.length, this.speed);
        return;
      }
      // Faster than that already. To be at a walk in time takes this much braking times distance:
      const work = (current * current - walk * walk) / 2;
      if (work > left * BRAKE_LIMIT) {
        const into = -(dx * border.nx + dz * border.nz);
        if (into < STEEP && turn > 0 && round < 4) {
          // Head for the border only as steeply as leaves enough room for slowing down.
          const angle = Math.asin(into);
          const target = Math.max(angle - turn, Math.asin(Math.min(into, (0.999 * dist * into) / (MARGIN + work / BRAKE_LIMIT))));
          steer(body, 'moveX', 'moveZ', border, target);
          steer(body, 'vx', 'vz', border, target);
          turn = target > angle - turn ? turn - angle + target : 0;
          continue; // turning away from one piece of the border can mean heading for another one: look again
        }
        if (left <= 0) {
          scale(body, this.length, this.speed);
          return;
        }
      }
      const v = Math.max(this.speed, current - Math.max(BRAKE_LIMIT, work / left) * h);
      scale(body, ((current + v) / 2) * h, v);
      return;
    }
  }

  /**
   * The step would end at (x, z). If a wall has turned a runner into a zone there, shorten the step.
   * @returns {boolean} whether the move has changed
   */
  overruns(body, x, z, h) {
    const { walk } = this;
    const mx = x - body.position.x;
    const mz = z - body.position.z;
    const far = mx * mx + mz * mz > (walk * h * SLACK) ** 2;
    if (!far && body.vx * body.vx + body.vz * body.vz <= (walk * SLACK) ** 2) return false;
    const zone = this.zones.slowAt(x, z);
    if (zone === null) return false;
    this.zone = zone;
    scale(body, walk * h, walk);
    return far;
  }

  /**
   * The step that has just been taken led from inside a zone to (x, z). How many of its h seconds were spent outside?
   * Whoever leaves at a run speeds up from the border on, not from the next step on.
   */
  timeOutside(body, x, z, h) {
    const mx = body.position.x - x;
    const mz = body.position.z - z;
    const length = Math.sqrt(mx * mx + mz * mz);
    if (length === 0 || this.zones.slowAt(x, z) !== null) return 0;
    const dist = this.zones.borderAhead(x, z, mx / length, mz / length, length, this.border);
    return dist === Infinity ? 0 : (h * dist) / length;
  }

  /**
   * The limit falls to walking pace e metres ahead. Sets how far someone moving at speed s can get in h seconds (Infinity
   * when nothing holds them back yet) and the highest speed after that.
   */
  #approach(e, s, h) {
    const { walk } = this;
    const reserve = walk * BRAKE_TIME;
    const braking = s * BRAKE_TIME - reserve; // slowing down starts this far away
    let gone = 0;
    if (e > braking) {
      const free = (e - braking) / s;
      if (free >= h) {
        this.length = Infinity;
        this.speed = walk + (e - s * h) / BRAKE_TIME;
        return;
      }
      gone = e - braking;
      h -= free;
      e = braking;
    }
    // From here on the speed is the limit itself: de/dt = -(walk + e / BRAKE_TIME) until e = 0, then walking.
    const left = e > 0 ? (e + reserve) * Math.exp(-h / BRAKE_TIME) - reserve : -1;
    if (left >= 0) {
      this.length = gone + e - left;
      this.speed = walk + left / BRAKE_TIME;
    } else {
      const slowing = e > 0 ? BRAKE_TIME * Math.log(1 + e / reserve) : 0;
      this.length = gone + Math.max(0, e) + walk * (h - slowing);
      this.speed = walk;
    }
  }
}

/** Turn a vector aside, without changing its length, so that it leads into the border at no more than the given angle. */
function steer(body, x, z, { nx, nz }, angle) {
  const size = Math.sqrt(body[x] * body[x] + body[z] * body[z]);
  const into = Math.sin(angle) * size;
  if (-(body[x] * nx + body[z] * nz) <= into) return;
  const along = Math.cos(angle) * (body[z] * nx - body[x] * nz < 0 ? -size : size);
  body[x] = -nz * along - nx * into;
  body[z] = nx * along - nz * into;
}

/** Shorten the move to at most `length` and the velocity to at most `speed`, both in their own direction. */
function scale(body, length, speed) {
  const l = Math.sqrt(body.moveX * body.moveX + body.moveZ * body.moveZ);
  if (l > length) {
    body.moveX *= length / l;
    body.moveZ *= length / l;
  }
  const v = Math.sqrt(body.vx * body.vx + body.vz * body.vz);
  if (v > speed) {
    body.vx *= speed / v;
    body.vz *= speed / v;
  }
}
