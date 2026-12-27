// Where birds sit: on the ground beside food and walls, on the tops of walls, posts and poles, and pigeons together on an open patch of ground.
//
// What is solid and what is drawn are two models of the same things, and a bird is so small that a hand's breadth between them is seen: it would float.
// So only those tops are used where both have been measured to agree (work done with the finest meshes of some streets; the offsets below are what was
// found). The edges of roofs are not among them: the solid house reaches up to the top of its parapet, but how thick that is, whether it is a rail, a row of
// balusters or missing altogether is not told by anything a program can ask here. Overhead wires are drawn and not solid, so nobody sits there either.

import { MOVING } from '../people/walls.js';
import { arriving, leaving } from './flight.js';

/** Tops on which a bird can sit, by tag: metres from the top of the solid to what is seen. */
const TOPS = { 'plot:wall': 0, 'plot:post': 0.08, 'plot:tank': 0, 'prop:power_pole': 0, 'prop:street_lamp': -0.4, 'prop:feeder_pillar': 0 };
/** A bird on the ground takes up about this much. */
const BODY = { x0: -0.1, x1: 0.1, z0: -0.2, z1: 0.2 };
/** Metres from an outline to a walking line, and from the wheels of a carriageway as for everybody, see Ground.offLines(). */
const OFF = 1;
/** Seats this high above the ground are out of reach: nobody down there makes a bird leave them. */
export const HIGH = 3;
/** Metres to keep from a gate, where people go in and out. On the forecourt of the temple itself there are pigeons. */
const GATE = 9;
const AIR = { ground: true, ignore: MOVING.ignore };
/** Metres above a seat at which looking for a free way begins; and metres of a way that are looked at with one ray. */
const OVER = 0.12;
const PIECE = 2.5;
/** Metres after the start and before the end of a way in which a flock is so low that everybody's own way counts. */
const LOW = 7;

/**
 * @typedef {object} Seat
 * @property {number} x @property {number} y @property {number} z
 * @property {boolean} ground on the ground: there a bird walks about and pecks @property {boolean} high
 * @property {number} over metres above it at which nothing solid is in the way of a bird that comes and goes
 * @property {number} wide metres to each side that are needed there
 * @property {any} [taken] the bird that sits there or is on its way
 */

export class Perches {
  /** @param {{ground: import('./ground.js').Ground, sites: import('./sites.js').Sites}} o */
  constructor({ ground, sites }) {
    Object.assign(this, { ground, sites, world: ground.world });
    this.up = [0, 1, 0];
  }

  /** May birds be here at all? Not in the precinct of the temple, in a gate, or where the dead are burnt. */
  allowed(x, z) {
    const { ground } = this;
    return !ground.zones?.walkOnlyAt(x, z) && ground.gates.every((g) => Math.hypot(x - g.x, z - g.z) > (g.quiet ? g.r : GATE));
  }

  /** Is there room for a bird on the ground, out of the way of people and wheels? @returns {number} height, or NaN */
  floor(x, z, y) {
    const { ground } = this;
    const h = ground.body.standAt(x, z, y);
    return Number.isFinite(h) && Math.abs(h - y) < 0.3 && this.allowed(x, z) && ground.offLines(BODY, x, z, 0, OFF) ? h : NaN;
  }

  /**
   * Seats for some crows around a site.
   * @param {import('./sites.js').Site} site @param {import('../shared/rng.js').Rng} rng
   * @param {(x: number, z: number, apart: number) => boolean} claimed do others sit so close to a point?
   * @returns {Generator<undefined, Seat[], void>}
   */
  *crows(site, rng, claimed) {
    const { ground, sites, world } = this;
    const seats = [];
    const put = (x, y, z, onGround, level, over = OVER) => {
      if (seats.every((s) => Math.hypot(s.x - x, s.z - z) > 1.2) && !claimed(x, z, 1.2)) seats.push({ x, y, z, ground: onGround, high: y - level > HIGH, over, wide: 0.05, taken: null });
    };
    // Something to eat, or open ground.
    for (let k = 0; k < 24 && seats.length < 3; k++) {
      const it = sites.spot(site, rng, { box: BODY, style: rng.chance(0.55) ? 'food' : 'open', reach: 20 });
      yield;
      if (!it) continue;
      const y = this.floor(it.x, it.z, it.y);
      if (Number.isFinite(y) && this.#exits(it.x, y + OVER, it.z) >= 3) put(it.x, y, it.z, true, y);
    }
    if (!world?.collect) return seats;
    const [near, REACH] = [[], 24];
    world.collect(site.x - REACH, site.z - REACH, site.x + REACH, site.z + REACH, {
      add: (solids, i) => {
        const tag = solids.tagAt(i);
        const lift = TOPS[tag];
        if (lift === undefined || near.length > 200) return;
        const k = i * 4;
        const [x0, z0, x1, z1] = [solids.box[k], solids.box[k + 1], solids.box[k + 2], solids.box[k + 3]];
        // Short pieces of a wall are the ends of others.
        if (tag !== 'plot:wall' || Math.hypot(x1 - x0, z1 - z0) > 1.2) near.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: solids.y1[i] + lift, over: OVER + Math.max(0, -lift) });
      },
    });
    yield;
    for (let k = 0, high = 0; k < 40 && near.length > 0 && seats.length < 9; k++) {
      const [it] = near.splice(rng.int(0, near.length - 1), 1);
      const level = ground.level(it.x, it.z);
      const isHigh = it.y - level > HIGH;
      // Poles are what crows like best, but not all of them sit there.
      if (it.y - level < 0.9 || (isHigh && high > 3)) continue;
      yield;
      // Something above it: a roof, a tree house of cables, the wall of a house.
      if (!this.#sky(it.x, it.y + it.over, it.z, 1.6) || !this.allowed(it.x, it.z)) continue;
      put(it.x, it.y, it.z, false, level, it.over);
      if (isHigh) high++;
    }
    return seats;
  }

  /**
   * An open patch of ground for a flock.
   * @param {number} many how many birds
   * @param {Array<{x: number, z: number}>} others patches that there are already
   * @param {(x: number, z: number, apart: number) => boolean} claimed do others sit so close to a point?
   * @returns {Generator<undefined, {x: number, y: number, z: number, over: number, wide: number, seats: Seat[]} | null, void>}
   */
  *patch(site, rng, many, others, claimed) {
    const { ground, sites } = this;
    for (let k = 0; k < 30; k++) {
      const it = sites.spot(site, rng, { box: BODY, style: 'open', reach: 30 });
      yield;
      if (!it || others.some((o) => Math.hypot(o.x - it.x, o.z - it.z) < 18) || !Number.isFinite(this.floor(it.x, it.z, it.y))) continue;
      const seats = [];
      const size = 0.55 * Math.sqrt(many) + 0.6;
      if (claimed(it.x, it.z, size + 1)) continue;
      for (let q = 0; q < many * 3 && seats.length < many; q++) {
        // Denser in the middle.
        const [r, a] = [size * Math.pow(rng.float(), 0.7), rng.range(0, 2 * Math.PI)];
        const [x, z] = [it.x + r * Math.cos(a), it.z + r * Math.sin(a)];
        if (seats.some((s) => Math.hypot(s.x - x, s.z - z) < 0.36)) continue;
        if (q % 6 === 5) yield;
        const y = this.floor(x, z, it.y);
        if (Number.isFinite(y) && ground.open(it.x, it.z, it.y, x, z) && this.#sky(x, y + OVER, z, 5)) seats.push({ x, y, z, ground: true, high: false, over: OVER, wide: 0.05, taken: null });
        // More wall than open ground.
        if (q === 11 && seats.length < 6) break;
      }
      if (seats.length >= Math.min(many, 10)) return { x: it.x, y: it.y, z: it.z, over: OVER, wide: Math.max(...seats.map((s) => Math.hypot(s.x - it.x, s.z - it.z))), seats };
    }
    return null;
  }

  /** In how many of eight directions can a bird fly off from here? */
  #exits(x, y, z) {
    if (!this.world?.raycast) return 8;
    let n = 0;
    for (let k = 0; k < 8; k++) if (this.world.raycast([x, y, z], [Math.sin((k * Math.PI) / 4), 0.65, Math.cos((k * Math.PI) / 4)], 7, MOVING) === null) n++;
    return n;
  }

  /** Is there nothing above a point? */
  #sky(x, y, z, far) {
    return !this.world?.raycast || this.world.raycast([x, y, z], this.up, far, MOVING) === null;
  }

  /** Height of the highest house around a point; a flock goes round above them, not between them. */
  roofs(x, z, reach) {
    let high = -Infinity;
    this.world?.collect?.(x - reach, z - reach, x + reach, z + reach, { add: (solids, i) => { if (solids.y1[i] > high && solids.tagAt(i).startsWith('building')) high = solids.y1[i]; } });
    return high;
  }

  /**
   * Is a way through the air free, and is it nowhere over the temple? Looked at along its middle and along both sides of it.
   * @param {import('./flight.js').Flight} flight
   * @param {object} o
   * @param {number} o.wide metres that are needed to each side @param {number} [o.deep] and above and below: more than one bird
   * @param {{over: number, wide: number, seats?: Seat[]}} [o.start] @param {{over: number, wide: number, seats?: Seat[]}} o.end what is needed where it begins
   *   and ends, see Seat; for a flock also the places on the ground
   * @param {number} [o.after] @param {number} [o.until] look only at the way between these metres
   * @returns {Generator<undefined, boolean, void>}
   */
  *free(flight, { wide, deep = 0, start = null, end, after = 0, until = Infinity }) {
    const { ground, world } = this;
    const { zones } = ground;
    const { length } = flight;
    const flock = deep > 0;
    const [a, b] = [{}, {}];
    for (let s = after, n = 0; s < Math.min(length, until); s += PIECE, n++) {
      const to = Math.min(s + PIECE, length);
      Object.assign(a, flight.point(s));
      Object.assign(b, flight.point(to));
      if (!ground.knows(b.x, b.z, 3)) return false;
      const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
      const l = Math.hypot(dx, dy, dz);
      const [lx, lz] = [Math.cos(a.yaw), -Math.sin(a.yaw)]; // to its left
      const [first, last] = [s === 0, to === length];
      const [near, rest] = [s, length - to];
      // Where everybody of a flock has a place of his own on the ground it goes by those places.
      const patch = !flock ? null : near < LOW && start ? start : rest < LOW ? end : null;
      if (patch) {
        for (let k = 0; k < patch.seats.length; k++) {
          const seat = patch.seats[k];
          const lift = (first && start) || last ? OVER : -0.1;
          if (l > 0.05 && world?.raycast && world.raycast([a.x + seat.x - patch.x, a.y + (last ? 0.3 : lift), a.z + seat.z - patch.z], [dx, dy + (last ? OVER - 0.3 : first ? 0.2 : 0), dz], l, AIR) !== null) return false;
          if (k % 8 === 7) yield;
        }
        if (zones?.walkOnlyAt(b.x, b.z)) return false;
        continue;
      }
      const room = Math.min(wide, (start?.wide ?? wide) + 0.2 * near, end.wide + 0.2 * rest);
      // Nobody goes up or down before he is some way off.
      const low = 0.15 + deep * (1 - leaving(to)) * (1 - arriving(length - s));
      for (const side of [0, 1, -1]) {
        const [x, z] = [a.x + lx * side * room, a.z + lz * side * room];
        if (zones?.walkOnlyAt(x + lx * side, z + lz * side)) return false;
        if (!world?.raycast || l < 0.05) continue;
        // It comes up from its seat, and down on it from above.
        let [y, up] = [a.y - low, 0];
        if (first && start) y = a.y + start.over;
        else if (last) [y, up] = [a.y + 0.3, end.over - 0.3];
        if (world.raycast([x, y, z], [dx, dy + up, dz], l, AIR) !== null) return false;
      }
      if (n % 5 === 4) yield;
    }
    return true;
  }
}
