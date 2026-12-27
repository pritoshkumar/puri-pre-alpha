// Looks around for a walker without moving it: which steps are possible from a place, how to get round what is in the way,
// whether one gets anywhere from a place, and which place is the nearest good one for somebody who cannot stay where they are.
//
// A good place has room for a body and is connected: from there one can walk to the street network and on it to street
// level or, when no network is given, at least a fair way off along the street, and back again: up and down a step at a time.
// A courtyard without an exit, a gap between two houses or a roof is not a good place, nor is a yard that one can only climb out
// of; a raised temple court with steps at its gates is one.

import { WORLD } from '../shared/world_config.js';
import { CLIMBABLE, REACH, heightOver } from './climber.js';
import { GroundProbe } from './collision_world.js';
import { NearField } from './near_field.js';

/** Spacing of the places that are looked at, in metres. Less than the body radius, so that no door is missed. */
const GRID = 0.25;
/** Distance from the line of a street at which one has reached it. More than half a grid diagonal. */
const ON_STREET = 0.3;
/** The way to the street is looked for up to this far, across fields and along the beach. */
const FIELD = 400;
/** Without a street network, a place this far away counts as "somewhere else". */
const AWAY = 12;
/** Open ground is taken in squares of so many places on a side, all at once. */
const SQUARE = 4;
/** What a search knows about such a square. */
const NOT_OPEN = 0;
const OPEN = 1;
const DEALT_WITH = 2;
const DEALT_WITH_BEFORE = 3;
/**
 * Places looked at one by one, and squares of open ground, before a search gives up: together some 50,000 square metres. All
 * searches for one answer share them, but each gets at least FEW of either.
 */
const BUDGET = 60000;
const SQUARES = 50000;
const FEW = 4000;
/** Once some ground is known, so much more is looked at before the long walk straight to the street is tried again. */
const NEARBY = 40;
/** A raised floor is only looked at if it is at most this much above or below the street network around it. Roofs are not. */
const RAISED = 2;
const EPS_Y = 1e-6;

/**
 * Spacing of the places on a way round something. An opening of the body's width plus this much is found at any angle.
 * One step costs 5, a diagonal one 7.
 */
const FINE = 0.1;
/** Strides shorter than this are not taken apart. The internal steps of a walker measure 0.028 m. */
const SHORT = 0.03;
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const NEIGHBOURS = [[1, 0, 5], [0, 1, 5], [-1, 0, 5], [0, -1, 5], [1, 1, 7], [-1, 1, 7], [-1, -1, 7], [1, -1, 7]];

/** Tells the floors of a building apart. */
const cellKey = (i, j, y) => ((i + 4096) * 8192 + j + 4096) * 64 + (Math.round(y * 2) & 63);
/** Has somebody at height y been at a place beside them already? There is only one floor there that they can step on. */
const hasBeen = (seen, i, j, y) => seen.has(cellKey(i, j, y)) || seen.has(cellKey(i, j, y - 0.5)) || seen.has(cellKey(i, j, y + 0.5));
const squareKey = (si, sj) => si * 8192 + sj;
/** Added to the key of a place for somebody who has climbed and is not down again: less is open to them, see NearField.restrict(). */
const RAISED_KEY = 2 ** 32;

/**
 * @typedef {object} Place
 * @property {number} x
 * @property {number} y  feet
 * @property {number} z
 * @property {number} dist      metres from the place that was asked for
 * @property {null | 'blocked' | 'enclosed'} reason why it is not the place that was asked for, null if it is
 * @property {boolean} sameSide false if the only good places were on the other side of a walk-only border
 */

/**
 * Ground of which one place is as good as the other, because one can walk from each to each.
 * @typedef {object} Ground
 * @property {'open' | 'closed' | 'unknown' | 'lost'} way does it lead to the street? unknown: perhaps, over ground that is not
 *   loaded; lost: there is a lot of it and no street, and the search gave up before it had seen all of it
 * @property {Ground | null} leaps the answer if climbing and jumping down count as well, null as long as nobody has asked
 */

const newGround = (way) => ({ way, leaps: null });
const OUT = newGround('open');

/** What the searches for one answer have found out so far about ground that does not lead to the street. */
class Known {
  /**
   * @param {number} rings  how far from the middle of the grid places are asked for
   * @param {Known | null} steps null if only steps count that lead both ways; else what is known about getting about like that
   */
  constructor(rings, steps) {
    this.rings = rings;
    this.steps = steps;
    /** @type {Map<number, Ground>} by place, and by square of open ground */
    this.grounds = new Map();
    this.wide = 2 * rings + 1;
    this.open = null; // for each place that is asked for: 1 if it lies on open ground that is closed or lost
    this.goal = null; // the street that was nearest when somebody last looked, as a place of the grid
    /** @type {Map<number, {low: number, high: number} | null>} squares: heights if it is open ground, else null */
    this.levels = steps === null ? new Map() : steps.levels;
  }

  get(key) {
    return this.steps?.grounds.get(key)?.leaps ?? this.grounds.get(key);
  }

  /** What is known about a place, or about the open ground to which it belongs. */
  at(i, j, y) {
    return this.get(cellKey(i, j, y)) ?? this.get(-1 - squareKey(Math.floor(i / SQUARE), Math.floor(j / SQUARE)));
  }

  /** Does the place lie on open ground that is known to be closed or lost? Told without a look at its height. */
  rulesOut(i, j) {
    return this.open !== null && this.open[(j + this.rings) * this.wide + i + this.rings] === 1;
  }

  /** The search from (i, j) at height y has seen these places and squares. */
  add(i, j, y, seen, squares, ground) {
    if (this.steps !== null) {
      const same = this.steps.at(i, j, y);
      if (same !== undefined) same.leaps = ground;
    }
    for (const place of seen) if (!this.grounds.has(place)) this.grounds.set(place, ground);
    const { rings, wide } = this;
    for (const [square, state] of squares) {
      if (state !== DEALT_WITH) continue;
      this.grounds.set(-1 - square, ground);
      if (ground.way === 'unknown') continue;
      this.open ??= new Uint8Array(wide * wide);
      const sj = ((square + 4096) & 8191) - 4096;
      const si = (square - sj) / 8192;
      for (let a = Math.max(-rings, si * SQUARE); a < Math.min(rings + 1, (si + 1) * SQUARE); a++) {
        for (let b = Math.max(-rings, sj * SQUARE); b < Math.min(rings + 1, (sj + 1) * SQUARE); b++) this.open[(b + rings) * wide + a + rings] = 1;
      }
    }
  }
}

export class Scout {
  /**
   * @param {import('./collision_world.js').CollisionWorld} world
   * @param {typeof WORLD.player} [body]
   * @param {number} [drop] how far down one may step: by default a platform edge or a terrace, but not off a roof
   * @param {readonly string[]} [climbable] what a Walker can climb, see climber.js
   */
  constructor(world, body = WORLD.player, drop = 1.2, climbable = CLIMBABLE) {
    this.world = world;
    this.body = body;
    this.drop = drop;
    this.climbable = climbable;
    this.maxSlope = Math.tan((body.maxSlopeDeg * Math.PI) / 180) * (1 + 1e-9);
    this.field = new NearField(body);
    this.probe = new GroundProbe();
    /** The tile that would be needed to know more, when the last search met ground that is not loaded. */
    this.unloaded = null;
    this.seen = new Set();
    this.squares = new Map();
    this.budget = BUDGET;
    this.squareBudget = SQUARES;
    this.bothWays = false; // only steps that are possible the other way too
    this.feet = 0;
    this.top = { x: 0, y: 0, z: 0 };
    this.certain = false; // the last stride would not come out differently in smaller steps
  }

  /** Feet height after a step of (dx, dz) from (x, y, z), by the rules of Walker; NaN when it is not possible. */
  step(x, y, z, dx, dz) {
    const feet = this.#stride(x, y, z, dx, dz);
    if (this.certain || dx * dx + dz * dz < SHORT * SHORT) return feet;
    // There can be two steps within one stride, or a dip between two of them. Take them one by one, as the walker does.
    const half = this.step(x, y, z, dx / 2, dz / 2);
    return Number.isNaN(half) ? NaN : this.step(x + dx / 2, half, z + dz / 2, dx / 2, dz / 2);
  }

  #stride(x, y, z, dx, dz) {
    const { world, field, probe } = this;
    const { stepUp } = this.body;
    this.certain = false;
    const reach = Math.sqrt(dx * dx + dz * dz);
    field.ensure(world, x, z, reach);
    world.baseAt(x, z, probe);
    const { terrain, y: ground } = probe;
    const [level, startX, startZ] = [y, x, z];
    for (;;) {
      field.prepare(x, z, y, reach);
      const t = field.sweep(x, z, dx, dz);
      if (t > 1) break;
      this.certain = field.y1[field.solid] > y + 4 * stepUp; // no stair is that steep
      // Like Walker: from a higher footing that has been reached by then, it may go on.
      x += dx * t;
      z += dz * t;
      if (this.certain || !this.#look(x, z)) return NaN;
      const feet = field.support(x, z, probe.y);
      if (feet <= y + EPS_Y || field.ceiling(x, z, feet) >= 0) return NaN;
      y = feet;
      dx *= 1 - t;
      dz *= 1 - t;
    }
    if (!this.#look(x + dx, z + dz)) {
      this.certain = true;
      return NaN;
    }
    const feet = field.support(x + dx, z + dz, probe.y);
    if (field.on < 0 && probe.terrain > terrain + EPS_Y && this.#steep(x + dx, z + dz)) return NaN;
    if (this.bothWays && level <= ground + EPS_Y && terrain > probe.terrain + EPS_Y && this.#steep(startX, startZ)) return NaN;
    if (feet < y - this.drop - EPS_Y) {
      this.certain = feet < y - this.drop - 4 * stepUp;
      return NaN;
    }
    if (feet > y + EPS_Y && field.ceiling(x + dx, z + dz, feet) >= 0) return NaN;
    if (this.#tooDeep(feet)) return NaN;
    // The same level all the way, or one that can be climbed even after a dip down to the street, without a low beam above
    // the place from which one steps up.
    if (y === level && Math.abs(feet - level) < EPS_Y) this.certain = true;
    else this.certain = feet <= Math.min(ground, probe.y) + stepUp + EPS_Y && (feet <= level || field.ceiling(x, z, feet) < 0);
    return feet;
  }

  /** Feet height at which someone coming from height y stands at (x, z); NaN when there is no room or no known ground. */
  stand(x, z, y) {
    const { world, field, probe } = this;
    if (!this.#look(x, z)) return NaN;
    field.ensure(world, x, z, GRID);
    const feet = field.rest(x, z, Math.max(y, probe.y), probe.y);
    return this.#tooDeep(feet) || field.obstruction(x, z, feet) >= 0 ? NaN : feet;
  }

  #look(x, z) {
    this.world.baseAt(x, z, this.probe);
    if (this.probe.missing === null) return true;
    this.unloaded = this.world.missingAt(x, z).tile;
    return false;
  }

  #steep(x, z) {
    const slope = this.world.terrain.gradientAt(x, z);
    return slope !== null && Math.hypot(slope[0], slope[1]) > this.maxSlope;
  }

  #tooDeep(feet) {
    const { level } = this.probe.surface;
    return level !== null && level - feet > this.body.maxWadeDepth;
  }

  /** Can one walk straight from (x, y, z) to (x1, z1)? If so, `feet` is the height at the end. */
  straight(x, y, z, x1, z1) {
    const length = Math.hypot(x1 - x, z1 - z);
    const count = Math.ceil(length / 0.2);
    const dx = (x1 - x) / (count || 1);
    const dz = (z1 - z) / (count || 1);
    for (let k = 0; k < count; k++) {
      y = this.step(x, y, z, dx, dz);
      if (Number.isNaN(y)) return false;
      x += dx;
      z += dz;
    }
    this.feet = y;
    return true;
  }

  /**
   * The shortest way on foot from (x, y, z) to a place that suits, or else to the one that suits best.
   * @param {(x: number, z: number) => number} misfit how badly a place suits as the end, in metres: 0 is good enough,
   *   Infinity cannot be the end, NaN is out of bounds
   * @returns {{way: Array<[number, number]>, length: number, misfit: number} | null} places FINE apart, the first is (x, z)
   */
  wayTo(x, y, z, misfit, budget = 25000) {
    const known = new Map([[cellKey(0, 0, y), 0]]);
    const ci = [0];
    const cj = [0];
    const feet = [y];
    const cost = [0];
    const from = [-1];
    const off = [misfit(x, z)];
    // Places by cost. No step costs more than 7, so eight lists in turn are enough.
    const waiting = Array.from({ length: 8 }, () => []);
    waiting[0].push(0);
    let best = -1;
    let bestScore = Infinity;
    for (let d = 0, left = 1; left > 0 && bestScore > 0 && ci.length < budget; d++) {
      const list = waiting[d & 7];
      const metres = (d * FINE) / 5;
      while (list.length > 0) {
        const c = list.pop();
        left--;
        if (cost[c] !== d) continue; // a shorter way there turned up
        const score = off[c] === 0 ? 0 : off[c] + metres / 50;
        if (score < bestScore) {
          best = c;
          bestScore = score;
          if (score === 0) break;
        }
        const px = x + ci[c] * FINE;
        const pz = z + cj[c] * FINE;
        for (const [di, dj, price] of NEIGHBOURS) {
          const nx = px + di * FINE;
          const nz = pz + dj * FINE;
          const height = this.step(px, feet[c], pz, di * FINE, dj * FINE);
          if (Number.isNaN(height)) continue;
          const key = cellKey(ci[c] + di, cj[c] + dj, height);
          let n = known.get(key);
          if (n === undefined) {
            const suits = misfit(nx, nz);
            if (Number.isNaN(suits)) continue;
            n = ci.length;
            known.set(key, n);
            ci.push(ci[c] + di);
            cj.push(cj[c] + dj);
            off.push(suits);
            cost.push(Infinity);
            from.push(-1);
            feet.push(height);
          }
          if (d + price >= cost[n]) continue;
          cost[n] = d + price;
          from[n] = c;
          feet[n] = height;
          waiting[(d + price) & 7].push(n);
          left++;
        }
      }
    }
    if (best < 0) return null;
    const way = [];
    for (let c = best; c >= 0; c = from[c]) way.push([x + ci[c] * FINE, z + cj[c] * FINE]);
    return { way: way.reverse(), length: (cost[best] * FINE) / 5, misfit: off[best] };
  }

  /**
   * The nearest good place around (x, y, z), or null if there is none within maxDist. Preferably on the same side of a
   * walk-only border, however much nearer the other side is. Load the tiles around the place first. Up to 8 m away it is
   * the nearest one on a grid of 0.25 m, farther away there may be one that is a few per cent nearer.
   *
   * Tried at every place: the height y, the street, and the lowest floor above it if that is about as high as the network
   * there. So a raised court is found, but nobody is put on top of a stall or on a roof.
   * @param {number | null} y feet, null if unknown
   * @param {{zones?: import('./zones.js').Zones | null, nav?: import('./nav.js').NavGraph | null, maxDist?: number, climb?: boolean, stay?: boolean}} [options]
   *   climb: if there is no such place, take one from which one gets to the street by climbing or by jumping down
   *   stay: for somebody who has been there before: (x, y, z) itself is good enough unless one certainly cannot leave it, not
   *   even by climbing or by jumping down. Anywhere else a place about which the search gave up is never taken
   * @returns {Place | null}
   */
  nearestPlace(x, y, z, { zones = null, nav = null, maxDist = 150, climb = true, stay = false } = {}) {
    this.unloaded = null;
    this.budget = BUDGET;
    this.squareBudget = SQUARES;
    const steps = new Known(Math.floor(maxDist / GRID), null);
    const leaps = new Known(steps.rings, steps);
    const search = (known, within, trusting) => this.#nearest(x, y, z, zones, nav, known, within, trusting);
    return (stay ? (search(steps, 0, true) ?? search(leaps, 0, true)) : null)
      ?? search(steps, maxDist, false)
      ?? (climb ? search(leaps, maxDist, false) : null);
  }

  /** known: tells also how one may get about. trusting: a place about which the search gave up counts as well. */
  #nearest(x, y, z, zones, nav, known, maxDist, trusting) {
    const side = zones === null ? null : zones.walkOnlyAt(x, z);
    const leaps = known.steps !== null;
    let reason = null;
    // Inside a walk-only zone only places count that are known to be on the public way.
    const good = ({ way }, zone) => way === 'open' || (zone === null && (way === 'unknown' || (way === 'lost' && trusting)));
    const street = nav === null || maxDist === 0 ? null : this.#street(x, z, nav, zones, maxDist);
    for (const sameSide of zones === null ? [true] : [true, false]) {
      let best = null;
      let found = null; // the same place on the grid
      // The street itself is a good place. Is there a nearer one?
      if (street !== null && (zones === null || (zones.walkOnlyAt(street.x, street.z) === side) === sameSide)) best = { ...street, reason: null, sameSide };
      const look = (i, j) => {
        if (known.rulesOut(i, j)) return;
        const dist = Math.hypot(i, j) * GRID;
        if (dist > maxDist || (best !== null && dist >= best.dist)) return;
        const px = x + i * GRID;
        const pz = z + j * GRID;
        const zone = zones === null ? null : zones.walkOnlyAt(px, pz);
        if ((zone === side) !== sameSide) return;
        const level = this.#look(px, pz) ? this.probe.y : NaN;
        // Nobody is put up on something from which they would have to jump down.
        for (let attempt = 0; attempt < (leaps ? 2 : 3); attempt++) {
          if (attempt === 0 && (y === null || Math.abs(y - level) < 1e-3)) continue;
          const from = attempt === 0 ? y : attempt === 1 ? level : this.#raisedFloor(px, pz, level, nav, zones);
          if (Number.isNaN(from)) continue;
          const before = known.at(i, j, from);
          if (before !== undefined && !good(before, zone)) {
            if (attempt < 2) reason ??= 'enclosed';
            continue;
          }
          const feet = this.stand(px, pz, from);
          if (Number.isNaN(feet)) continue;
          const ground = this.#by(leaps, () => this.#wayOut(x, z, i, j, feet, nav, zones, known, found));
          if (good(ground, zone)) {
            best = { x: px, y: feet, z: pz, dist, reason, sameSide };
            found = { i, j, key: cellKey(i, j, feet) };
            return;
          }
          known.add(i, j, feet, this.seen, this.squares, ground);
          if (attempt < 2) reason ??= 'enclosed';
        }
        reason ??= 'blocked';
      };
      // Square rings: everything in ring r is at least r cells away. Farther out only every second place, fourth, eighth. One side
      // after the other, because the next question is cheaper close to the last one.
      for (let r = 0, skip = 1; r * GRID <= maxDist && (best === null || best.dist > r * GRID); r += skip) {
        skip = r < 32 ? 1 : r < 128 ? 2 : r < 256 ? 4 : 8;
        if (r === 0) look(0, 0);
        for (const [di, dj] of SIDES) for (let k = -r; k < r; k += skip) look(di * r - dj * k, dj * r + di * k);
      }
      if (best !== null) {
        if (found === null) best.reason = reason; // the street
        return best;
      }
    }
    return null;
  }

  /** The nearest point of the network, if one can stand there and gets down to the street. */
  #street(x, z, nav, zones, maxDist) {
    const street = nav.nearest(x, z, { component: 0, maxDist });
    if (street === null || !this.#look(street.x, street.z)) return null;
    const ground = this.probe.y;
    for (const from of [ground, this.#raisedFloor(street.x, street.z, ground, nav, zones)]) {
      const y = Number.isNaN(from) ? NaN : this.stand(street.x, street.z, from);
      if (!Number.isNaN(y) && this.#by(false, () => this.#leadsDown(nav, street, y))) return { x: street.x, y, z: street.z, dist: street.dist };
    }
    return null;
  }

  /** Vehicles and people in the way do not matter in f: they move on. Without leaps only steps count that lead both ways. */
  #by(leaps, f) {
    const { field, drop } = this;
    field.heedMovers = false;
    if (!leaps) this.drop = this.body.stepUp;
    this.bothWays = !leaps;
    try {
      return f();
    } finally {
      field.heedMovers = true;
      field.restrict(null);
      this.drop = drop;
      this.bothWays = false;
    }
  }

  /** Height of the lowest floor at a place, NaN if it is the street or something else than a floor of the public way. */
  #raisedFloor(x, z, ground, nav, zones) {
    const { world } = this;
    const floor = world.lowestAt(x, z)?.y ?? NaN;
    if (!(floor > ground + EPS_Y)) return NaN;
    const street = nav === null ? null : nav.nearest(x, z, { component: 0, maxDist: 60 });
    // The street behind the wall says nothing about the level on this side.
    if (street !== null && zones !== null && zones.walkOnlyAt(street.x, street.z) !== zones.walkOnlyAt(x, z)) return floor;
    const level = street === null ? ground : (world.lowestAt(street.x, street.z)?.y ?? ground);
    return Math.abs(floor - level) <= RAISED ? floor : NaN;
  }

  /**
   * Does one get anywhere from the grid point (i, j) around (x0, z0), and back? To be called through #by(). Afterwards `seen` and
   * `squares` hold the places that one gets to.
   * @param {Known} known where nobody needs to look around again. If climbing and jumping down count, it need not be possible to
   *   get back
   * @param {{i: number, j: number, key: number} | null} found a good place: whoever gets there is out
   * @returns {Ground}
   */
  #wayOut(x0, z0, i, j, y, nav, zones, known, found) {
    const seen = (this.seen = new Set());
    const squares = (this.squares = new Map());
    const { field, probe, body: { stepUp } } = this;
    const x = x0 + i * GRID;
    const z = z0 + j * GRID;
    const leaps = known.steps !== null;
    const before = known.at(i, j, y);
    if (before !== undefined) return before;
    // Usually the street is in plain view.
    let tried = false;
    const inPlainView = () => {
      tried = true;
      if (nav !== null) {
        const street = nav.nearest(x, z, { component: 0, maxDist: FIELD });
        known.goal = street === null ? null : { i: (street.x - x0) / GRID, j: (street.z - z0) / GRID };
        return street !== null && this.straight(x, y, z, street.x, street.z) && this.#leadsDown(nav, street, this.feet);
      }
      for (let k = 0; k < 8; k++) {
        const ax = x + AWAY * Math.cos((k * Math.PI) / 4);
        const az = z + AWAY * Math.sin((k * Math.PI) / 4);
        if (this.straight(x, y, z, ax, az) && this.#low(ax, az, this.feet)) return true;
      }
      return false;
    };
    if (known.grounds.size === 0 && inPlainView()) return OUT;
    // Else look into every corner, those nearest to a good place or to a street first, or the farthest from here.
    const waiting = new Map(); // places by distance from the goal, in whole steps of the grid
    let left = 0; // so many of them
    let low = Infinity; // none is nearer
    let answer = 'closed';
    let there = false; // at the good place that is known already
    let met = null; // ground that has been seen before, if that settles the matter
    const isKnown = (key) => {
      const before = known.get(key);
      if (before === undefined) return false;
      if (before.way === 'unknown') answer = 'unknown';
      if (!leaps || before.way === 'lost') met = before;
      return true;
    };
    const add = (ci, cj, cy, raised) => {
      if (raised && cy <= probe.terrain + stepUp + EPS_Y) raised = false; // down again
      const key = cellKey(ci, cj, cy) + (raised ? RAISED_KEY : 0);
      if (seen.has(key)) return;
      seen.add(key);
      if (found !== null && key === found.key) there = true;
      if (isKnown(key)) return;
      const goal = found ?? known.goal;
      const far = goal === null ? Math.max(0, AWAY / GRID - Math.hypot(ci - i, cj - j)) : Math.hypot(ci - goal.i, cj - goal.j);
      const ring = Math.floor(far);
      let list = waiting.get(ring);
      if (list === undefined) waiting.set(ring, (list = []));
      list.push(ci, cj, cy, raised);
      left++;
      low = Math.min(low, ring);
    };
    const useless = new Set(); // stretches of the network that do not lead down
    // What is known about the square (si, sj), to which one comes at the given height? Open are only squares at that level.
    const squareAt = (si, sj, level) => {
      const square = squareKey(si, sj);
      let state = squares.get(square);
      if (state !== undefined) return state;
      if (isKnown(-1 - square)) state = DEALT_WITH_BEFORE;
      else {
        let heights = known.levels.get(square);
        if (heights === undefined) known.levels.set(square, (heights = this.#open(x0, z0, si, sj, nav)));
        state = heights !== null && heights.high - level <= stepUp / 2 && level - heights.low <= stepUp / 2 ? OPEN : NOT_OPEN;
      }
      squares.set(square, state);
      return state;
    };
    let looked = 0;
    let open = 0;
    const most = Math.max(FEW, this.budget);
    const mostOpen = Math.max(FEW, this.squareBudget);
    add(i, j, y, false);
    while (!there) {
      if (met !== null) return met; // by steps all of this is the same ground, and with leaps one is no less lost
      if (!tried && (left === 0 || looked + open >= NEARBY) && inPlainView()) return OUT;
      if (left === 0) return newGround(answer);
      if (looked > most || open > mostOpen) return newGround('lost');
      while (!(waiting.get(low)?.length > 0)) low++;
      const list = waiting.get(low);
      left--;
      const raised = list.pop();
      const cy = list.pop();
      const cj = list.pop();
      const ci = list.pop();
      const cx = x0 + ci * GRID;
      const cz = z0 + cj * GRID;
      const hold = () => {
        if (raised && this.#look(cx, cz)) field.restrict(this.climbable, probe.terrain + stepUp, probe.terrain + REACH);
        else field.restrict(null);
      };
      if (leaps) hold();
      if (nav !== null && !raised) {
        const [si, sj] = [Math.floor(ci / SQUARE), Math.floor(cj / SQUARE)];
        const state = squareAt(si, sj, cy);
        if (state >= DEALT_WITH) continue;
        if (state === OPEN) {
          // All of the square belongs to it. What lies beside it is looked at from its border, unless that is open ground too.
          squares.set(squareKey(si, sj), DEALT_WITH);
          open++;
          this.squareBudget--;
          if (found !== null && Math.floor(found.i / SQUARE) === si && Math.floor(found.j / SQUARE) === sj) there = true;
          for (const [di, dj] of SIDES) {
            const beside = squareAt(si + di, sj + dj, cy);
            if (beside >= DEALT_WITH) continue;
            for (let k = 0; k < SQUARE; k++) {
              const a = si * SQUARE + (di === 0 ? k : di > 0 ? SQUARE - 1 : 0);
              const b = sj * SQUARE + (dj === 0 ? k : dj > 0 ? SQUARE - 1 : 0);
              if (beside === OPEN) {
                // Nothing is in the way there either, and one place leads to all the others.
                this.#look(x0 + (a + di) * GRID, z0 + (b + dj) * GRID);
                add(a + di, b + dj, probe.y, false);
                break;
              }
              if (!leaps && hasBeen(seen, a + di, b + dj, cy)) continue;
              this.#look(x0 + a * GRID, z0 + b * GRID);
              const feet = this.step(x0 + a * GRID, probe.y, z0 + b * GRID, di * GRID, dj * GRID);
              if (!Number.isNaN(feet)) add(a + di, b + dj, feet, false);
              else if (probe.missing !== null) answer = 'unknown';
            }
          }
          continue;
        }
      }
      looked++;
      this.budget--;
      if (nav === null) {
        if (Math.hypot(cx - x, cz - z) >= AWAY && this.#low(cx, cz, cy)) return OUT;
      } else {
        const street = nav.nearest(cx, cz, { component: 0, maxDist: ON_STREET });
        const stretch = street === null ? '' : `${street.edge} ${Math.floor(street.along / 5)}`;
        if (street !== null && !useless.has(stretch)) {
          if (this.#leadsDown(nav, street, cy)) return OUT;
          useless.add(stretch);
        }
      }
      for (const [di, dj] of SIDES) {
        if (!leaps && hasBeen(seen, ci + di, cj + dj, cy)) continue;
        const feet = this.step(cx, cy, cz, di * GRID, dj * GRID);
        if (!Number.isNaN(feet)) add(ci + di, cj + dj, feet, raised);
        else if (probe.missing !== null) answer = 'unknown';
        else if (leaps && this.#climb(cx, cy, cz, di * GRID, dj * GRID, zones)) {
          // On top, from where the grid is met again.
          const { x: tx, y: ty, z: tz } = this.top;
          const [gi, gj] = [Math.round((tx - x0) / GRID), Math.round((tz - z0) / GRID)];
          if (this.straight(tx, ty, tz, x0 + gi * GRID, z0 + gj * GRID)) add(gi, gj, this.feet, true);
          hold();
        }
      }
    }
    return OUT;
  }

  /**
   * Is a square of the grid open ground: not under deep water, with nothing on it or close to it and no street within reach?
   * Then one can walk all over it, if it is nearly level, and to the open squares beside it.
   * @returns {{low: number, high: number} | null} its lowest and its highest place, null if it is not open
   */
  #open(x0, z0, si, sj, nav) {
    const { world, field, probe } = this;
    const [x, z] = [x0 + si * SQUARE * GRID, z0 + sj * SQUARE * GRID];
    const half = ((SQUARE - 1) * GRID) / 2;
    // To its corners, one radius for the body, and one for bridged openings, whose ends can be that far away.
    const reach = half * Math.SQRT2 + 2 * this.body.radius;
    field.ensure(world, x + half, z + half, reach);
    if (!field.isEmpty(x + half, z + half, reach)) return null;
    let [low, high] = [Infinity, -Infinity];
    for (let a = 0; a < SQUARE; a++) for (let b = 0; b < SQUARE; b++) {
      if (!this.#look(x + a * GRID, z + b * GRID) || this.#tooDeep(probe.y)) return null;
      low = Math.min(low, probe.y);
      high = Math.max(high, probe.y);
    }
    return nav.nearest(x + half, z + half, { component: 0, maxDist: half * Math.SQRT2 + ON_STREET }) === null ? { low, high } : null;
  }

  /**
   * Something is in the way of a step of (dx, dz) from (x, y, z). Can a Walker climb it? If so, `top` is where it stands then, and
   * `field` is restricted to where it can go from there.
   */
  #climb(x, y, z, dx, dz, zones) {
    const { world, field, probe, body: { radius, stepUp } } = this;
    field.ensure(world, x, z, GRID);
    field.prepare(x, z, y, GRID);
    const t = field.sweep(x, z, dx, dz);
    if (t > 1) return false;
    const [nx, nz] = [-field.nx, -field.nz];
    x += dx * t;
    z += dz * t;
    if (!this.#look(x, z) || y > probe.terrain + stepUp + EPS_Y) return false;
    const top = heightOver(field, world, zones, x, y, z, nx, nz, probe.terrain, this.climbable);
    this.top = { x: x + nx * radius, y: top, z: z + nz * radius };
    return !Number.isNaN(top);
  }

  /** Is somebody with their feet at this height on the street, or a single step above it? */
  #low(x, z, feet) {
    return this.#look(x, z) && feet - this.probe.y <= this.body.stepUp + EPS_Y;
  }

  /**
   * Somebody has reached a place on the network at height y. Are they on the street? If not, does the network lead down to
   * it from here, as it does from a raised court? A roof above a street or a gate does not count.
   */
  #leadsDown(nav, { edge, along, x, z }, y) {
    if (this.#low(x, z, y)) return true;
    const at = { x, z, dx: 0, dz: 0 };
    let budget = 5000; // steps of 0.2 m
    // Feet height at the end of the walk, NaN if something is in the way, -Infinity as soon as it has come down.
    const walk = (e, from, to, feet) => {
      const count = Math.max(1, Math.ceil(Math.abs(to - from) / 0.2));
      let { x: px, z: pz } = nav.pointOnEdge(e, from, at);
      for (let k = 1; k <= count; k++) {
        if (budget-- <= 0) return NaN;
        nav.pointOnEdge(e, from + ((to - from) * k) / count, at);
        feet = this.step(px, feet, pz, at.x - px, at.z - pz);
        if (Number.isNaN(feet)) return NaN;
        px = at.x;
        pz = at.z;
        if (this.#low(px, pz, feet)) return -Infinity;
      }
      return feet;
    };
    const queue = []; // nodes reached, and the height there
    const go = (e, from, to, feet) => {
      const end = walk(e, from, to, feet);
      if (end === -Infinity) return true;
      if (!Number.isNaN(end)) queue.push(to === 0 ? nav.edges[e].a : nav.edges[e].b, end);
      return false;
    };
    if (go(edge, along, 0, y) || go(edge, along, nav.edges[edge].length, y)) return true;
    const reached = new Set();
    for (let q = 0; q < queue.length; q += 2) {
      const node = queue[q];
      if (reached.has(node)) continue;
      reached.add(node);
      for (const e of nav.edgesAt(node)) {
        const { a, length } = nav.edges[e];
        if (node === a ? go(e, 0, length, queue[q + 1]) : go(e, length, 0, queue[q + 1])) return true;
      }
    }
    return false;
  }
}
