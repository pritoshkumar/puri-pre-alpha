// The way to a destination the player has picked on the map: over the mapped walkable network, turn by turn. It only points
// the way. Nothing here moves anybody.
//
// It never leads through the walled temple. Entry to the real one is restricted, so the ways of the court are closed for every
// route, however long the way round is. Whoever is inside is led out by the nearest gate first.

import { pointAt } from '../core/nav.js';
import { pointInRing } from '../shared/polygon.js';

/** Metres beside the route from which on, after a while, a new one is looked for. */
const LOST = 25;
const LOST_FOR = 4; // seconds
const ARRIVED = 6; // metres
const AHEAD = 9; // metres along the route at which the arrow points
const REACH = 150; // metres from the walkable network at which a place still counts as reachable
const STEP = 0.5; // metres between the points of an edge that are looked at
const AT_THE_GATE = 'The guide ends at the gate. Entry to the real temple is restricted.';

/** Two routes, the second starting where the first ends, as one. */
function joined(a, b) {
  return {
    line: [...a.line, ...b.line.slice(1)],
    cum: Float64Array.from([...a.cum, ...Array.from(b.cum.subarray(1), (s) => s + a.length)]),
    edges: [...a.edges, ...b.edges.map((e) => ({ ...e, at: e.at + a.length }))],
    length: a.length + b.length,
    from: a.from,
    to: b.to,
  };
}

export class Guide {
  /**
   * @param {import('../core/nav.js').NavGraph} nav
   * @param {{wall?: Array<[number, number]> | null, gates?: Array<{x: number, z: number}>}} [precinct] the outer temple wall, and a
   *   place in front of each of its gates
   */
  constructor(nav, { wall = null, gates = [] } = {}) {
    this.nav = nav;
    this.wall = wall;
    const at = { x: 0, z: 0, dx: 1, dz: 0 };
    /** Edges that touch the inside of the wall. @type {Set<number>} */
    this.inner = new Set();
    if (wall) nav.edges.forEach((e, index) => {
      for (let s = 0; s < e.length + STEP; s += STEP) {
        pointAt(e.line, e.cum, Math.min(s, e.length), at);
        if (pointInRing(at.x, at.z, wall)) return void this.inner.add(index);
      }
    });
    this.closed = wall ? (_, index) => this.inner.has(index) : null;
    /** Where the open network comes closest to each gate. */
    this.exits = gates.map(({ x, z }) => nav.nearest(x, z, { maxDist: REACH, closed: this.closed })).filter(Boolean);
    this.clear();
  }

  isInside({ x, z }) {
    return this.wall !== null && pointInRing(x, z, this.wall);
  }

  /** From inside to the place in front of the nearest gate, the only stretch that is ever shown there. */
  #out(from) {
    let best = null;
    for (const exit of this.exits) {
      const found = this.nav.findRoute([from.x, from.z], exit, { maxSnap: REACH });
      if (found.ok && (!best || found.route.length < best.length)) best = found.route;
    }
    return best;
  }

  /**
   * The way between two places, without setting out on it.
   * @param {{x: number, z: number}} from @param {{x: number, z: number}} to
   * @returns {{ok: true, route: import('../core/nav.js').Route, note: string | null} | {ok: false, message: string}}
   */
  way(from, to) {
    let goal = [to.x, to.z];
    let note = null;
    if (this.isInside(to)) {
      const away = (e) => Math.hypot(e.x - to.x, e.z - to.z);
      goal = this.exits.reduce((a, b) => (away(b) < away(a) ? b : a));
      note = AT_THE_GATE;
    }
    const first = this.isInside(from) ? this.#out(from) : null;
    const { ok, route, message } = this.nav.findRoute(first ? first.to : [from.x, from.z], goal, { maxSnap: REACH, closed: this.closed });
    if (!ok) return { ok, message };
    return { ok, route: first ? joined(first, route) : route, note };
  }

  clear() {
    /** @type {{x: number, z: number, name: string | null} | null} */
    this.target = null;
    /** @type {import('../core/nav.js').Route | null} */
    this.route = null;
    this.steps = [];
    /** Why there is no route, in words. @type {string | null} */
    this.problem = null;
    /** What the player should know about the end of the way. @type {string | null} */
    this.note = null;
    this.along = 0;
    this.remaining = 0;
    /** The next thing to do. @type {{text: string, in: number} | null} */
    this.next = null;
    /** Where the route goes on, seen from the player: radians clockwise from north. @type {number | null} */
    this.heading = null;
    this.arrived = false;
    this.lost = 0;
  }

  /**
   * @param {{x: number, z: number}} from @param {{x: number, z: number, name?: string | null}} to
   * @returns {boolean} whether there is a way
   */
  set(from, to) {
    this.clear();
    this.target = { x: to.x, z: to.z, name: to.name ?? null };
    const found = this.way(from, to);
    if (!found.ok) {
      this.problem = found.message;
      return false;
    }
    this.note = found.note;
    this.route = found.route;
    this.steps = this.nav.instructions(found.route);
    this.update(from.x, from.z, 0);
    return true;
  }

  /** @param {number} x where the player is @param {number} z @param {number} dt */
  update(x, z, dt) {
    const { route, nav } = this;
    if (!route || this.arrived) return;
    const at = nav.progress(route, x, z, dt === 0 ? null : this.along, 60);
    this.lost = at.offset > LOST ? this.lost + dt : 0;
    if (this.lost > LOST_FOR) {
      // Somebody who takes another way is not wrong: the guide follows, not the other way round.
      this.set({ x, z }, this.target);
      return;
    }
    this.along = at.along;
    this.remaining = at.remaining + at.offset;
    if (this.remaining < ARRIVED) {
      this.arrived = true;
      this.next = null;
      return;
    }
    const step = this.steps.find((s) => s.type !== 'depart' && s.at > this.along + 1);
    this.next = step ? { text: step.text, in: step.at - this.along } : null;
    const ahead = pointAt(route.line, route.cum, Math.min(route.length, this.along + AHEAD), { x: 0, z: 0, dx: 1, dz: 0 });
    this.heading = Math.atan2(ahead.x - x, z - ahead.z);
  }
}
