// Where animals belong: a list of sites along the streets that is the same every day, and the search for places to rest near them.
//
// MODELLED: nobody has counted the cattle and dogs of single streets. One group of one to four head of cattle on about 200 m of wide street and on about
// 40 m of Grand Road, where cattle lying about are part of the picture; one dog on about 65 m of lane or beach. For the whole town that is less than was
// reported: 500 stray cattle on Grand Road every day in 2015, 7,000 dogs in 2012 (docs/references/animals.md). They rest at walls and beside stalls,
// and now and then cattle lie on a broad road, at its edge or in the middle between those who drive up and those who drive down. Crows are everywhere, some of
// them on about every 70 m of way; a flock of pigeons on about 600 m of wide street, and one before the great temple.

import { Rng } from '../shared/rng.js';
import { BESIDE, WHEELS, WIDE } from './ground.js';
import { boxOf } from './outlines.js';

/** Metres of way for one group on an ordinary day. A group of dogs is 1.34 of them on average. */
const CATTLE_EVERY = 200;
/** ... and so many times as many groups on streets that are more than VAST metres wide from kerb to kerb: that is Grand Road with both carriageways. */
const MORE_THERE = 5;
const VAST = 25;
const DOGS_EVERY = 87;
/** On wide streets there are fewer dogs, and lines over the beach form a net of which each metre counts for less. */
const DOGS_WIDE = 130;
const NET = 0.57;
const CROWS_EVERY = 70;
const PIGEONS_EVERY = 600;
/** Places are not found everywhere: so many sites are tried for one group. */
const TRIED = { cattle: 1.6, dogs: 1.2, crows: 1.2, pigeons: 1.6 };
/** Metres: on carriageways as broad as this cattle lie on the road itself. */
export const BROAD = 11;
/** Metres from the middle between two directions within which cattle lie there, where the two are far enough apart. */
const MIDDLE = 1;
/** Highest density that `Herd.density` can ask for. */
export const MOST = 2.5;

/** Metres from an outline to a walking line at least. */
const OFF = Object.freeze({ cattle: 1.35, dogs: 1.1, crows: 1, pigeons: 1.3 });

/** Beside these an animal looks for something to eat. */
const FOOD = /^(prop:(stall|cart|bins|crates|packed|mat|sacks)$|goods)/;
/** Somebody sells there, so nobody lies along its front. */
const SHOP = /^(prop:(stall|cart|cabin|barrow|umbrella|mat|crates|sacks|bench|bicycle)|goods|awning|bench)/;

const CATTLE_BOX = Object.freeze({ cow: boxOf('cow', 'cow_lying'), bull: boxOf('bull', 'bull_lying'), calf: boxOf('calf', 'calf_lying') });
const DOG_BOX = Object.freeze({
  dog_curled: boxOf('dog', 'dog_curled'), dog_side: boxOf('dog', 'dog_side'), dog_lying: boxOf('dog', 'dog_lying'), dog_sitting: boxOf('dog', 'dog_sitting'), dog: boxOf('dog'), puppy: boxOf('puppy'),
});
/**
 * Room that an animal needs to stand and to rest on one spot; `rest`: what it takes up of that while it rests.
 * @param {string} kind @param {string | null} posture figure it rests as @param {number} scale
 */
export function roomFor(kind, posture, scale) {
  const figure = posture ?? kind;
  const sized = (b) => ({ x0: b.x0 * scale, x1: b.x1 * scale, z0: b.z0 * scale, z1: b.z1 * scale });
  return { ...sized(CATTLE_BOX[kind] ?? DOG_BOX[figure]), rest: figure === 'dog' || figure === 'puppy' ? null : sized(boxOf(figure)) };
}

/**
 * @typedef {object} Site
 * @property {string} key @property {'cattle' | 'dogs' | 'crows' | 'pigeons'} kind
 * @property {number} edge index in nav.edges @property {number} along metres
 * @property {number} x @property {number} z the point of the way
 * @property {number} rank 0..1: it is in use while `density / MOST` is above that
 * @property {boolean} beach
 * @property {boolean} off off the carriageway in any case: only the first set of sites has cattle lying on the road
 *
 * @typedef {object} Bed a place to rest
 * @property {number} x @property {number} y @property {number} z @property {number} yaw
 * @property {'wall' | 'food' | 'road' | 'middle' | 'open' | 'aside'} style beside what: `road` is the edge of a broad road, `middle` the middle between its
 *   two directions, `aside` anywhere at the side of the street
 */

/** Both carriageways of Grand Road together are one street. */
const carriageways = (seg) => (seg.street === 'grand-road' && seg.oneway ? 2 : 1);
const spanOf = (seg) => seg.width * carriageways(seg);

export class Sites {
  /** @param {{nav: import('../core/nav.js').NavGraph, ground: import('./ground.js').Ground, seed: string | number}} o */
  constructor({ nav, ground, seed }) {
    Object.assign(this, { nav, ground, seed });
    /** @type {Map<number, Site[]>} */
    this.known = new Map();
    /** @type {Map<number, Site[]>} the same for birds */
    this.flown = new Map();
    this.at = { x: 0, z: 0, dx: 0, dz: 1 };
  }

  /** Sites on a stretch of way. @param {number} edge @returns {Site[]} */
  on(edge) {
    let list = this.known.get(edge);
    if (!list) {
      list = [...this.#along(edge, 'cattle'), ...this.#along(edge, 'dogs')];
      const { seg } = this.nav.edges[edge];
      if (seg && spanOf(seg) > VAST) list.push(...this.#along(edge, 'cattle', 'more', 1 / (MORE_THERE - 1)));
      this.known.set(edge, list);
    }
    return list;
  }

  /** Sites of birds on a stretch of way. @param {number} edge @returns {Site[]} */
  birds(edge) {
    let list = this.flown.get(edge);
    if (!list) {
      list = [...this.#along(edge, 'crows'), ...this.#along(edge, 'pigeons')];
      const court = this.#court();
      if (court?.edge === edge) list.push(court);
      this.flown.set(edge, list);
    }
    return list;
  }

  /** Before the great gate, where the street begins, there are pigeons on every day. */
  #court() {
    if (this.before === undefined) {
      const gate = this.ground.gates.find((g) => g.great);
      const at = gate && this.nav.nearest(gate.x, gate.z, { maxDist: 90, accept: (e) => e.seg?.street === 'grand-road' });
      this.before = at ? { key: 'pigeons/before the gate', kind: 'pigeons', edge: at.edge, along: at.along, x: at.x, z: at.z, rank: 0, beach: false, off: false } : null;
    }
    return this.before;
  }

  /** Metres of this way for one site that is tried at the highest density; Infinity: none. */
  #every(e, kind) {
    const { seg } = e;
    const beach = e.kind === 'area' && /beach/.test(e.id);
    const wide = seg ? seg.width >= WIDE || seg.street === 'grand-road' : false;
    const share = 1 / (MOST * TRIED[kind]);
    if (kind === 'cattle') {
      if (!wide || !seg.motor) return Infinity;
      return CATTLE_EVERY * share * carriageways(seg);
    }
    if (kind === 'pigeons') return wide && seg.motor && !seg.bridge ? PIGEONS_EVERY * share * carriageways(seg) : Infinity;
    if (kind === 'crows' && (seg || beach)) return seg?.bridge ? Infinity : CROWS_EVERY * share;
    if (beach) return (DOGS_EVERY * share) / NET;
    if (!seg || seg.steps || seg.bridge) return Infinity;
    return (wide ? DOGS_WIDE : DOGS_EVERY) * share;
  }

  /** @param {number} edge @param {Site['kind']} kind @param {string} [set] a second set of sites does not move the first @param {number} [apart] */
  #along(edge, kind, set = '', apart = 1) {
    const e = this.nav.edges[edge];
    const every = this.#every(e, kind) * apart;
    if (every === Infinity) return [];
    const rng = new Rng(this.seed, 'site', kind, `${e.id}${set}`);
    const out = [];
    for (let s = rng.float() * every, k = 0; s < e.length; s += every, k++) {
      const { x, z } = this.nav.pointOnEdge(edge, s, this.at);
      out.push({ key: `${kind}/${e.id}/${set}${k}`, kind, edge, along: s, x, z, rank: rng.float(), beach: e.kind === 'area', off: set !== '' });
    }
    return out;
  }

  /**
   * Somewhere near a site that could be a place to rest. Only geometry: whether there is room is another question, see Ground.room().
   * @param {Site} site @param {Rng} rng
   * @param {object} o
   * @param {any} o.box room that is needed, see roomFor() @param {Bed['style']} o.style where to look
   * @param {number} o.reach metres along the way, before and behind
   * @param {{x: number, z: number, near: number, far: number, stay?: boolean, yaw?: number, box?: any} | null} [o.by] only this far from a point;
   *   `stay`: on its side of the street; with `box` and `yaw` it is an animal that lies there already, and this one belongs to it
   * @param {number} [o.side] 1 or -1: left or right of the way
   * @returns {Bed | null}
   */
  spot(site, rng, { box, style, reach, by = null, side = 0 }) {
    const { ground, at } = this;
    const e = this.nav.edges[site.edge];
    const from = by ? this.nav.nearest(by.x, by.z, { maxDist: 30, accept: (q) => q === e })?.along ?? site.along : site.along;
    if (by?.stay) {
      const q = this.nav.pointOnEdge(site.edge, from, at);
      side = (by.x - q.x) * q.dz - (by.z - q.z) * q.dx > 0 ? 1 : -1;
    }
    const s = from + rng.range(-1, 1) * reach;
    if (s < 1 || s > e.length - 1) return null;
    const { x, z, dx, dz } = this.nav.pointOnEdge(site.edge, s, at);
    const y = ground.body.standAt(x, z, ground.level(x, z));
    if (!Number.isFinite(y)) return null;
    side ||= rng.chance(0.5) ? 1 : -1;
    // One of two carriageways has its kerb on the left, because traffic keeps to the left, and the other one on its right.
    if (e.seg?.oneway && (style === 'road' || style === 'middle')) side = style === 'road' ? 1 : -1;
    // To the side of the way: left of (dx, dz) is (dz, -dx).
    const [ox, oz] = [dz * side, -dx * side];
    const line = OFF[site.kind];
    const friend = by?.box !== undefined;
    const it = friend ? this.#nextTo(rng, box, by, style === 'road' || style === 'middle')
      : style === 'wall' ? this.#atWall(rng, box, x, y, z, ox, oz, line)
      : style === 'food' ? this.#atFood(rng, box, x, y, z, ox, oz)
      : style === 'road' ? this.#atKerb(rng, box, x, z, ox, oz, dx, dz, e)
      : style === 'middle' ? this.#inTheMiddle(rng, box, x, z, dx, dz, e)
      : style === 'aside' ? this.#aside(rng, box, x, z, ox, oz, dx, dz, e)
      : this.#inTheOpen(rng, x, z, ox, oz, line);
    if (!it) return null;
    if (by) { const d = Math.hypot(it.x - by.x, it.z - by.z); if (d < by.near || d > by.far) return null; }
    // Nobody is put behind a wall.
    if ((style !== 'wall' || friend) && !ground.open(friend ? by.x : x, friend ? by.z : z, y, it.x, it.z)) return null;
    return { x: it.x, y, z: it.z, yaw: it.yaw, style };
  }

  /**
   * Look for a place to rest near a site.
   * @param {Site} site @param {Rng} rng
   * @param {object} o
   * @param {any} o.box room that is needed @param {number} o.size @param {Bed['style']} o.style where to look first
   * @param {Array<{box: any, x: number, z: number, yaw: number}>} o.others animals there
   * @param {any} [o.friend] settle beside this one
   * @returns {Generator<undefined, Bed | null, void>}
   */
  *bed(site, rng, { box, size, style, others, friend = null }) {
    const tries = 16;
    const reach = site.kind === 'cattle' ? 22 : 20;
    const side = rng.chance(0.5) ? 1 : -1;
    for (let k = 0; k < tries; k++) {
      // Nothing like that here: something else then. Whole rows of houses are shops, and nobody lies before those.
      const way = k <= tries * 0.6 || site.beach ? style : style === 'wall' ? 'food' : 'wall';
      // Nearer places first, on either side of the street.
      const spot = this.spot(site, rng, { box, style: way, reach: friend ? 3 : reach * Math.min(1, (k + 3) / tries), by: friend, side: k % 2 ? -side : side });
      yield;
      if (!spot) continue;
      // Head to one side, or to the other if it could not get away from there.
      for (const yaw of [spot.yaw, spot.yaw + Math.PI]) {
        const y = yield* this.ground.room(box, spot.x, spot.z, yaw, spot.y, this.rules(site, size, spot.style, others));
        if (Number.isFinite(y)) return { ...spot, y, yaw };
      }
    }
    return null;
  }

  /** What Ground.room() is to look at for an animal of a site. */
  rules(site, size, style, others) {
    return { kind: site.kind, size, line: OFF[site.kind], middle: style === 'middle', others };
  }

  /** Before, behind or beside another one, looking the same way, the opposite way or anywhere. In a row: always one behind the other. */
  #nextTo(rng, box, by, row) {
    const yaw = by.yaw + rng.weighted([[0, 6], [Math.PI, 3], [Math.PI / 2, row ? 0 : 1], [-Math.PI / 2, row ? 0 : 1]]) + rng.gaussian() * (row ? 0.05 : 0.15);
    const [s, c] = [Math.sin(by.yaw), Math.cos(by.yaw)];
    // Direction to it, seen from the one that is there: mostly along its body, so that they lie in a row at the wall.
    const ahead = row || rng.chance(0.62);
    const to = rng.chance(0.5) ? 1 : -1;
    const [dx, dz] = ahead ? [s * to, c * to] : [c * to, -s * to];
    const away = reachOf(by.box, by.yaw, dx, dz) + reachOf(box, yaw, -dx, -dz) + rng.range(0.32, by.far * 0.3);
    const aside = rng.gaussian() * (row ? 0.05 : 0.18);
    return { x: by.x + dx * away + dz * aside, z: by.z + dz * away - dx * aside, yaw };
  }

  /** Along whatever stands beside the street, a hand's breadth away from it. */
  #atWall(rng, box, x, y, z, ox, oz, line) {
    const hit = this.ground.face(x, y, z, ox, oz, 17);
    if (!hit || hit.dist < line + 0.4 || Math.hypot(hit.nx, hit.nz) < 0.9 || SHOP.test(hit.tag)) return null;
    const [nx, nz] = [hit.nx, hit.nz];
    if (nx * ox + nz * oz > -0.4) return null; // seen at a glancing angle: a corner
    // Along the wall, in one of the two directions, never quite straight.
    const small = box.z1 - box.z0 < 1.3;
    const yaw = Math.atan2(-nz, nx) + (rng.chance(0.5) ? Math.PI : 0) + rng.gaussian() * (small ? 0.3 : 0.05);
    const gap = small ? rng.range(0.05, 0.3) : rng.range(0.12, 0.5);
    const away = gap + reachOf(box, yaw, -nx, -nz);
    return { x: hit.x + nx * away, z: hit.z + nz * away, yaw };
  }

  /** Beside a stall, a cart or the bins, nose towards it or along the street. */
  #atFood(rng, box, x, y, z, ox, oz) {
    const { world } = this.ground;
    if (!world?.collect) return null;
    const found = [];
    world.collect(x - 14, z - 14, x + 14, z + 14, {
      add: (solids, i) => {
        if (!FOOD.test(solids.tagAt(i)) || found.length > 60) return;
        const [x0, z0, x1, z1] = solids.box.subarray(i * 4, i * 4 + 4);
        const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
        // On this side of the street only.
        if ((cx - x) * ox + (cz - z) * oz > 1) found.push([cx, cz, Math.hypot(x1 - x0, z1 - z0) / 2]);
      },
    });
    if (!found.length) return null;
    const [cx, cz, r] = rng.pick(found);
    // Along the street, where neither customers nor sellers stand.
    const way = rng.chance(0.5) ? 1 : -1;
    const [tx, tz] = [oz * way, -ox * way];
    const yaw = Math.atan2(-tx, -tz) + (rng.chance(0.6) ? 0 : rng.pick([-1, 1]) * Math.PI * 0.5) + rng.gaussian() * 0.15;
    const away = r * 0.85 + rng.range(0.15, 0.5) + reachOf(box, yaw, -tx, -tz);
    const aside = rng.range(-0.4, 0.4);
    return { x: cx + tx * away + ox * aside, z: cz + tz * away + oz * aside, yaw };
  }

  /** On a broad road, along it at its edge, where hardly any wheels go. Not where streets meet, because there everybody turns. */
  #atKerb(rng, box, x, z, ox, oz, dx, dz, { seg }) {
    if (!(seg?.width >= BROAD) || this.ground.meets(x, z)) return null;
    const yaw = Math.atan2(dx, dz) + (rng.chance(0.5) ? Math.PI : 0) + rng.gaussian() * 0.04;
    const to = seg.width / 2 - rng.range(0.06, 0.26) - reachOf(box, yaw, ox, oz);
    return { x: x + ox * to, z: z + oz * to, yaw };
  }

  /** In the middle between those who drive up and those who drive down, on a street with a carriageway for each, along it. */
  #inTheMiddle(rng, box, x, z, dx, dz, e) {
    const { seg } = e;
    if (!(seg?.oneway && seg.width >= BROAD)) return null;
    const other = this.nav.nearest(x, z, { maxDist: 30, accept: (q) => q !== e && q.seg?.oneway && q.seg.width >= BROAD && q.seg.street === seg.street && !this.#follows(q, e) });
    if (!other || this.ground.meets(x, z) || this.ground.meets(other.x, other.z)) return null;
    const away = Math.hypot(other.x - x, other.z - z);
    const [ox, oz] = [(other.x - x) / away, (other.z - z) / away];
    // The other one is on the right, about as far away everywhere, and each direction keeps its room.
    if (ox * dz - oz * dx > -0.9) return null;
    const yaw = Math.atan2(dx, dz) + (rng.chance(0.5) ? Math.PI : 0) + rng.gaussian() * 0.05;
    const [right, left] = [reachOf(box, yaw, ox, oz), reachOf(box, yaw, -ox, -oz)];
    // The middle of its outline is `MIDDLE` from there at most, and its sides keep off both lines.
    const play = Math.min(MIDDLE, (away - right - left) / 2 - BESIDE - 0.02);
    if (play < 0) return null;
    const to = away / 2 - rng.range(-1, 1) * play - (right - left) / 2;
    if (Math.min(seg.width / 2 + to - left, this.nav.edges[other.edge].seg.width / 2 + away - to - right) < WHEELS) return null;
    return { x: x + ox * to, z: z + oz * to, yaw };
  }

  /** At the side of the street, whatever is there: for one that was in the way. */
  #aside(rng, box, x, z, ox, oz, dx, dz, { seg }) {
    const yaw = Math.atan2(dx, dz) + (rng.chance(0.5) ? Math.PI : 0) + rng.gaussian() * 0.3;
    const to = (seg?.width ?? 3) / 2 + rng.range(-1.1, 2.6) + reachOf(box, yaw, -ox, -oz);
    return { x: x + ox * to, z: z + oz * to, yaw };
  }

  /** Does one way go on where the other ends, in the same direction? */
  #follows(q, e) {
    return q.a === e.b || q.b === e.a;
  }

  /** Anywhere on open ground. */
  #inTheOpen(rng, x, z, ox, oz, line) {
    const d = rng.range(line + 0.5, 14);
    return { x: x + ox * d, z: z + oz * d, yaw: rng.range(-Math.PI, Math.PI) };
  }
}

/** How far a rectangle reaches from its origin in a direction, when the animal looks along `yaw`. */
export function reachOf(box, yaw, dx, dz) {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const left = dx * c - dz * s;
  const ahead = dx * s + dz * c;
  return Math.max(box.x0 * left, box.x1 * left) + Math.max(box.z0 * ahead, box.z1 * ahead);
}
