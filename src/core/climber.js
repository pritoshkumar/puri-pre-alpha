// Climbing, for Walker: up onto a verandah, a plinth or a low wall that is too high for a step.
//
// Whoever keeps pushing against such a thing goes up it: straight up in front of it until the feet are within a step of its top,
// then up and over the edge. Letting go or turning away before that ends it, and one falls back; whoever is over the edge already
// comes to stand on it. The height is a fixed function of time, and everything that happens on the way happens at its exact
// moment, so the frame rate does not matter. The body never reaches into anything: what is too high to step onto stays in the way
// until the feet are high enough.
//
// Only from the ground or from something no higher than a step, and only onto things named in `tags`. And it leads nowhere else:
// until the feet are back at that height, what could not be climbed from the ground is no step either. So nobody gets from one top
// to the next, onto a roof, or over something that closes a place, and whoever has climbed in somewhere can climb out again.

/** Seconds of pushing before it begins. */
const PRESS = 0.35;
/** Highest top that can be reached, in metres above the terrain. */
export const REACH = 0.9;
/** Seconds it takes: for something hardly higher than a step, and for the highest. */
const LOW = 0.5;
const HIGH = 0.8;
/** Cosine of the angle within which one has to push straight at it, and within which one has to keep pushing. */
const SQUARELY = 0.75;
const STILL = 0.3;
/** Pace over the edge in m/s: slow enough that the middle of the body is not over it before the feet are up. */
export const CLIMB_PACE = 0.9;
/** What can be climbed, by the beginning of its tag. Everything else closes something, moves, or is somebody's stall. */
export const CLIMBABLE = Object.freeze(['building:', 'verandah:', 'steps:', 'plot:']);

const EPS_Y = 1e-6;
const TINY = 1e-9; // seconds

/** Does a tag begin with one of these? Asked at every step along a wall, so without a function object for each question. */
function isAmong(tag, beginnings) {
  for (let k = 0; k < beginnings.length; k++) if (tag.startsWith(beginnings[k])) return true;
  return false;
}

/**
 * Somebody stands at (x, y, z) in front of something and would get over it in the unit direction (dx, dz). How high are their feet
 * then? NaN if there is no room to rise, or no room for the body on top, or if anything in the way is too high or must not be climbed,
 * and wherever a walk-only zone would be reached before the climb is over.
 * If they can climb it, `near` is restricted to what they can step onto from there; undo that with near.restrict(null).
 * @param {import('./near_field.js').NearField} near
 * @param {import('./zones.js').Zones | null} zones
 * @param {number} terrain height of the terrain under the feet
 * @param {readonly string[]} tags
 */
export function heightOver(near, world, zones, x, y, z, dx, dz, terrain, tags) {
  // At CLIMB_PACE the body gets 0.3 m forward before it is up.
  for (let far = 0; zones !== null && far <= 2 * near.radius; far += near.radius) {
    if (zones.walkOnlyAt(x + dx * far, z + dz * far) !== null) return NaN;
  }
  near.restrict(tags, terrain + near.stepUp, terrain + REACH);
  const top = height(near, world, x, y, z, dx, dz, terrain, tags);
  if (top > y + near.stepUp) return top;
  near.restrict(null);
  return NaN;
}

function height(near, world, x, y, z, dx, dz, terrain, tags) {
  const { radius } = near; // as far as the body has to have room: then its middle is over the edge
  near.ensure(world, x, z, radius);
  let top = y;
  for (let things = 0; things < 5; things++) {
    if (near.obstruction(x, z, top) >= 0) return NaN;
    near.prepare(x, z, top, radius);
    if (near.sweep(x, z, dx * radius, dz * radius) > 1) return top;
    // Two low things can stand close behind one another: then the higher one counts.
    const s = near.solid;
    if (s >= near.fixed || !isAmong(near.tag[s], tags)) return NaN;
    const over = near.topUnder(s, x + dx * radius, z + dz * radius);
    if (!(over > top && over <= terrain + REACH + EPS_Y)) return NaN;
    top = over;
  }
  return NaN;
}

export class Climber {
  /**
   * @param {{stepUp: number}} body
   * @param {readonly string[]} tags
   * @param {import('./zones.js').Zones | null} zones nobody climbs inside a walk-only one
   */
  constructor({ stepUp }, tags, zones) {
    this.stepUp = stepUp;
    this.tags = tags;
    this.zones = zones;
    /** How much of the climb is done, 0..1; null while not climbing. @type {number | null} */
    this.share = null;
    /** From the beginning of a climb until the feet are back on the ground, or no more than a step above it. */
    this.raised = false;
    /** Seconds until the next thing happens. The walker ends an internal step there. Infinity nearly always. */
    this.due = Infinity;
    /** Seconds of pushing so far. */
    this.pressed = 0;
    // The climb: its direction, the height of the feet at both ends, seconds since the beginning, until one can step onto it, in all.
    this.dx = 0;
    this.dz = 0;
    this.from = 0;
    this.top = 0;
    this.time = 0;
    this.edge = 0;
    this.duration = 0;
    this.speed = 0; // upwards
  }

  /** Forget the climb, or the pushing so far. */
  stop() {
    this.share = null;
    this.pressed = 0;
    this.due = Infinity;
  }

  /** Back on the ground, or put down somewhere else. */
  land(near) {
    this.raised = false;
    near.restrict(null);
  }

  /**
   * The walker has pushed in the unit direction (dx, dz) for h seconds and ended against something. If that has been going on for
   * long enough and can be climbed, the climb begins.
   * @param {import('./walker.js').Walker} walker
   */
  lean(walker, h, dx, dz) {
    const { near, terrain, grounded, position: p } = walker;
    const most = terrain + REACH + EPS_Y;
    let begins = this.pressed + (this.pressed > 0 ? h : h * (1 - near.firstT)) >= PRESS - TINY;
    let against = false;
    if (grounded && p.y <= terrain + this.stepUp + EPS_Y) {
      for (let k = 0; k < near.hits; k++) {
        const s = near.hitSolid[k];
        const nx = -near.hitNx[k];
        const nz = -near.hitNz[k];
        if (s >= near.fixed || near.y1[s] > most || dx * nx + dz * nz < SQUARELY || !isAmong(near.tag[s], this.tags)) continue;
        against = true;
        if (!begins) break;
        if (this.#begin(walker, nx, nz)) return;
        begins = false; // looking around has changed what `near` knows about the contacts
        break;
      }
    }
    if (!against) {
      if (this.pressed > 0) this.stop();
      return;
    }
    this.pressed = this.pressed > 0 ? this.pressed + h : h * (1 - near.firstT);
    if (this.pressed >= PRESS - TINY) this.pressed = 0; // it cannot be climbed here: try again after a while
    this.due = PRESS - this.pressed;
  }

  #begin(walker, dx, dz) {
    const { near, world, terrain, position: { x, y, z } } = walker;
    const top = heightOver(near, world, this.zones, x, y, z, dx, dz, terrain, this.tags);
    if (Number.isNaN(top)) return false;
    const height = top - y;
    this.raised = true;
    this.dx = dx;
    this.dz = dz;
    this.from = y;
    this.top = top;
    this.duration = LOW + ((HIGH - LOW) * (height - this.stepUp)) / (REACH - this.stepUp);
    // The feet are within a step of the top when this share of the height is done; see rise().
    const share = (height - this.stepUp) / height;
    this.edge = this.duration * (0.5 - Math.sin(Math.asin(1 - 2 * share) / 3));
    this.time = 0;
    this.pressed = 0;
    this.share = 0;
    this.due = this.edge > TINY ? this.edge : this.duration;
    walker.grounded = false;
    walker.vy = 0;
    return true;
  }

  /** Is this input still a push at what is being climbed? */
  heldBy(dx, dz) {
    return dx * this.dx + dz * this.dz >= STILL;
  }

  /** The climb goes on for h seconds. Returns the height of the feet then; at the top `share` is null again. */
  rise(h) {
    this.time += h;
    const left = this.duration - this.time;
    if (left <= TINY) {
      this.stop();
      return this.top;
    }
    const u = this.time / this.duration;
    const height = this.top - this.from;
    this.share = u;
    this.due = this.time < this.edge - TINY ? this.edge - this.time : left;
    this.speed = (height * 6 * u * (1 - u)) / this.duration;
    return this.from + height * u * u * (3 - 2 * u); // slow, fast, slow
  }
}
