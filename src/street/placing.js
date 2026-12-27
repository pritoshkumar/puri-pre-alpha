// May something stand here? One set of rules for everything this folder puts into the streets.
//
// Common knows the whole town: carriageways, walking lines, closed ground, landmarks, the limit of the modelled area. Its
// answers are the same in every tile. Plot adds what only the tile itself knows: its surfaces, its houses with their steps, and
// what has been put there already.

import { courtObstacles } from '../landmarks/index.js';
import { boxRing } from '../shared/colliders.js';
import { bounds, closestOnLine, closestOnSegment, pointInRing } from '../shared/polygon.js';
import { FESTIVAL_ZONE } from '../traffic/sim/zones.js';
import { MAIN } from './density.js';
import { houseOf } from './houses.js';
import { Pieces, Region, carriageways, isGrandRoad, segmentDistance, square, walkingLines } from './lines.js';
import { plazaPoints } from './plaza_plan.js';
import { Spill } from './spill.js';

/** Metres from the outline of a thing. */
export const RULES = Object.freeze({
  gate: 1.3, // to the leaves of a gate
  road: 0.32, // to the edge of a carriageway
  walk: 1.22, // to a walking line
  house: 0.42, // to a house and its steps
  leaning: 0.01, // to the mapped outline of a house at whose wall something stands with its back
  slit: [0.048, 0.625], // between solids: a gap is closed or wide enough to walk through, so that nobody gets caught in it
  passage: 1.2, // left for walking on one side at least
  limit: 2.6, // to the outline of the modelled area, where its fences stand
  border: 2.2, // to the border of the tile: steps of houses beyond it are not known
  apart: 0.5, // between two things
});

/**
 * @typedef {{x: number, z: number, r: number, ring: Array<[number, number]> | null}} Outline ring: null for something round
 */
export const round = (x, z, r) => ({ x, z, r, ring: null });
export const box = (x, z, halfX, halfZ, yaw = 0) => ({ x, z, r: Math.hypot(halfX, halfZ), ring: boxRing(x, z, halfX, halfZ, yaw) });
export const shape = (ring) => {
  const b = bounds(ring);
  const [x, z] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  return { x, z, r: Math.max(...ring.map((p) => Math.hypot(p[0] - x, p[1] - z))), ring };
};

/** How far all of b lies beyond one of the sides of a four-cornered outline a: a lower bound of the distance between them. */
function beyond({ x, z, ring: a }, b) {
  let most = -Infinity;
  for (let i = 0; i < 4; i++) {
    const [p, q] = [a[i], a[(i + 1) & 3]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    let [nx, nz] = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
    if ((x - p[0]) * nx + (z - p[1]) * nz > 0) [nx, nz] = [-nx, -nz];
    let least = Infinity;
    for (const [bx, bz] of b.ring) least = Math.min(least, (bx - p[0]) * nx + (bz - p[1]) * nz);
    most = Math.max(most, least);
  }
  return most;
}

/** Free distance between two outlines, 0 where they overlap; exact up to `reach`. */
export function gap(a, b, reach = Infinity) {
  const between = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;
  if (between >= reach || (!a.ring && !b.ring)) return Math.max(0, between);
  if (!a.ring) return gap(b, a, reach);
  if (!b.ring) return pointInRing(b.x, b.z, a.ring) ? 0 : Math.max(0, closestOnLine(b.x, b.z, a.ring, true).dist - b.r);
  // Boxes, as most things are, mostly lie clearly apart.
  if (a.ring.length === 4 && b.ring.length === 4) {
    const apart = Math.max(beyond(a, b), beyond(b, a));
    if (apart >= reach) return apart;
  }
  if (pointInRing(b.ring[0][0], b.ring[0][1], a.ring) || pointInRing(a.ring[0][0], a.ring[0][1], b.ring)) return 0;
  let best = Infinity;
  for (let i = 0; i < a.ring.length; i++) {
    const [p, q] = [a.ring[i], a.ring[(i + 1) % a.ring.length]];
    // Sides that are farther from all of b than what is known already.
    const near = best + b.r;
    if (square(b.x, b.z, p, q) >= near * near) continue;
    for (let j = 0; j < b.ring.length; j++) best = Math.min(best, segmentDistance(p, q, b.ring[j], b.ring[(j + 1) % b.ring.length]));
  }
  return best;
}

/** Unit vector across the gap between two outlines, from a to b. */
function across(a, b) {
  let best = { dist: Infinity, x: 1, z: 0 };
  const look = (x, z, ring, way) => {
    const c = closestOnLine(x, z, ring, true);
    if (c.dist < best.dist) best = { dist: c.dist, x: way * (c.x - x), z: way * (c.z - z) };
  };
  if (!a.ring && !b.ring) best = { dist: 0, x: b.x - a.x, z: b.z - a.z };
  else if (!a.ring) look(a.x, a.z, b.ring, 1);
  else if (!b.ring) look(b.x, b.z, a.ring, -1);
  else {
    for (const [x, z] of a.ring) look(x, z, b.ring, 1);
    for (const [x, z] of b.ring) look(x, z, a.ring, -1);
  }
  const l = Math.hypot(best.x, best.z) || 1;
  return { x: best.x / l, z: best.z / l };
}

const THIN = 0.06; // m, radius of posts around which one gets on every side
const APART = 0.012; // m between solids at least
/** Does something keep a body out? What is low is stepped over. @param {number} foot height of the ground */
export const stops = (o, y0, y1, foot = 0) => (o.ring || o.r >= THIN) && y1 > foot + 0.355 && y0 < foot + 1.7;

/** Where the way from a point in a direction meets an outline first, in metres; Infinity if it passes by. */
function meets(o, x, z, dx, dz) {
  if (!o.ring) {
    const [t, off] = [(o.x - x) * dx + (o.z - z) * dz, (o.x - x) * dz - (o.z - z) * dx];
    return t > 0 && Math.abs(off) < o.r ? Math.max(0, t - Math.sqrt(o.r ** 2 - off ** 2)) : Infinity;
  }
  const { ring } = o;
  const off = (r) => (r[0] - x) * dz - (r[1] - z) * dx; // how far off the way a corner lies
  let best = Infinity;
  for (let i = 0, a = ring[ring.length - 1], p = off(a); i < ring.length; i++) {
    const b = ring[i];
    const q = off(b);
    if (p !== q && p > 0 !== q > 0) {
      const k = p / (p - q);
      const t = (a[0] + (b[0] - a[0]) * k - x) * dx + (a[1] + (b[1] - a[1]) * k - z) * dz;
      if (t >= 0 && t < best) best = t;
    }
    [a, p] = [b, q];
  }
  return best;
}

/** Many outlines by squares of the ground, for questions about a few of them. */
class Around {
  constructor(outlines = [], size = 6) {
    this.size = size;
    this.cells = new Map();
    for (const o of outlines) this.add(o);
  }

  add(o) {
    const b = o.ring ? bounds(o.ring) : { minX: o.x - o.r, minZ: o.z - o.r, maxX: o.x + o.r, maxZ: o.z + o.r };
    this.#cells(b.minX, b.minZ, b.maxX, b.maxZ, (key) => {
      if (this.cells.has(key)) this.cells.get(key).push(o);
      else this.cells.set(key, [o]);
    });
  }

  #cells(x0, z0, x1, z1, use) {
    const { size } = this;
    for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) use(i * 100003 + j);
  }

  /** Those that may touch a rectangle, some of them more than once. */
  each(x0, z0, x1, z1, use) {
    this.#cells(x0, z0, x1, z1, (key) => this.cells.get(key)?.forEach(use));
  }

  /** Is there one that meets a test among those that may be within `reach` of an outline? */
  some(o, reach, test) {
    const { size, cells } = this;
    const m = o.r + reach;
    const asked = new Set();
    for (let i = Math.floor((o.x - m) / size), i1 = Math.floor((o.x + m) / size); i <= i1; i++) {
      for (let j = Math.floor((o.z - m) / size), j1 = Math.floor((o.z + m) / size); j <= j1; j++) {
        for (const q of cells.get(i * 100003 + j) ?? []) {
          if (asked.has(q)) continue;
          asked.add(q);
          if (test(q)) return true;
        }
      }
    }
    return false;
  }
}

/** Room around landmarks that have no outline, and more room where theirs is not all that stands there. */
const ROOM = Object.freeze({ gate: 14, temple: 14, bridge: 16, pillar: 8 });
const OUTSIDE = 4; // m around an outline,
const PORCH = 7.5; // and around the station, whose porch stands before it
const TEMPLE = new Set(['temple-precinct', 'parikrama-walks', 'parikrama-service-lanes']);
/** Landmarks that are only a name for a part of the town. */
const QUARTERS = new Set(['quarter', 'palace', 'monastery', 'beach', 'corridor']);

const towns = new WeakMap();

export class Common {
  /** @param {any} ctx obstacles: outlines of what src/landmarks puts on ground that is open on the map, by default all it names */
  constructor({ roads, graph, zones, coverage, landmarks = [], obstacles = courtObstacles(landmarks) }) {
    this.ways = carriageways(roads);
    this.walks = walkingLines(graph, roads);
    this.segments = new Map(roads.segments.map((s) => [s.id, s]));
    /** Streets whose shops put goods out before them. */
    this.trade = new Pieces();
    for (const s of roads.segments) if (s.motor && !s.steps && (MAIN.has(s.cls) || isGrandRoad(s))) this.trade.add(s.line, s.width / 2, s.id);
    this.spill = new Spill({ roads, zones, plaza: plazaPoints() });
    const region = (keep) => new Region(zones.filter(keep).flatMap((z) => z.polygons));
    /** Closed to vehicles all year. */
    this.closed = region((z) => z.noVehicles && z.id !== FESTIVAL_ZONE);
    /** The temple and the corridor around it, which src/landmarks furnishes. */
    this.temple = region((z) => TEMPLE.has(z.id));
    /** Grand Road, where chariots pass. */
    this.chariots = region((z) => z.id === FESTIVAL_ZONE);
    this.area = new Region([[coverage.ring]]);
    this.landmarks = landmarks.filter((l) => !QUARTERS.has(l.kind)).flatMap((l) => {
      const rings = (l.rings ?? []).map((r) => (Array.isArray(r[0][0]) ? r[0] : r)).filter((r) => r.length > 2);
      return rings.length ? rings.map((r) => ({ id: l.id, ...shape(r), room: l.kind === 'station' ? PORCH : OUTSIDE })) : [{ id: l.id, ...round(l.x, l.z, 0.5), room: ROOM[l.kind] ?? 10 }];
    });
    this.obstacles = obstacles.map((o) => ({ id: o.id, ...shape(o.ring) }));
    this.built = bounds(this.obstacles.flatMap((o) => o.ring));
    this.marks = new Around([...this.obstacles, ...this.landmarks], 12);
  }

  /** @returns {Common} kept with the zones, which are the same object for every tile */
  static of(ctx) {
    let common = towns.get(ctx.zones);
    if (!common) towns.set(ctx.zones, (common = new Common(ctx)));
    return common;
  }

  /** The first of the obstacles of src/landmarks that is closer than `reach` to an outline, or null. */
  obstacleNear(o, reach) {
    const [m, b] = [o.r + reach, this.built];
    if (!this.obstacles.length || o.x < b.minX - m || o.x > b.maxX + m || o.z < b.minZ - m || o.z > b.maxZ + m) return null;
    return this.obstacles.find((q) => (o.x - q.x) ** 2 + (o.z - q.z) ** 2 < (m + q.r) ** 2 && gap(o, q, reach) < reach) ?? null;
  }

  #nearLandmark(o) {
    for (const l of this.landmarks) {
      const far = o.r + l.r + l.room;
      if ((o.x - l.x) ** 2 + (o.z - l.z) ** 2 < far * far && gap(o, l, l.room) < l.room) return true;
    }
    return false;
  }

  /**
   * What speaks against an outline, or null.
   * @param {Outline} o
   * @param {{road?: number, walk?: number, limit?: number, zone?: boolean, landmark?: boolean, spill?: boolean}} [rules]
   *   zone: may stand on the closed end of Grand Road, landmark: may stand beside a landmark, spill: belongs to a shop, see spill.js
   */
  conflict(o, { road = RULES.road, walk = RULES.walk, limit = RULES.limit, zone = false, landmark = false, spill = false } = {}) {
    if (this.#distance(this.ways, o, road) < road && !(spill && this.spill.holds(o))) return 'road';
    if (this.#distance(this.walks, o, walk) < walk) return 'walk';
    const shut = zone ? this.temple : this.closed;
    if ((o.ring ?? [[o.x, o.z]]).some(([x, z]) => shut.has(x, z))) return 'zone';
    if (this.area.outline.distance(o.x, o.z, limit + o.r) < limit + o.r || !this.area.has(o.x, o.z)) return 'limit';
    if (this.obstacleNear(o, RULES.apart) || (!landmark && this.#nearLandmark(o))) return 'landmark';
    return null;
  }

  #distance(pieces, o, reach) {
    if (o.ring) return pieces.clearOf(o.ring, reach);
    const d = pieces.distance(o.x, o.z, reach + o.r);
    return d < reach + o.r ? d - o.r : reach;
  }
}

/** Ground before a door or a shop that stays free: metres from the wall, and beside the opening. `shut`: a shop that is closed. */
const DOOR = Object.freeze({ depth: 2, beside: 0.1 });
function doorsOf({ front: f, ground: g }) {
  if (!f || !g) return [];
  const openings = [g.steps, g.door, g.kind === 'verandah' ? null : g.notch, ...(g.kind === 'verandah' && !g.steps && g.bays.length ? [{ x0: g.bays[g.entry][0], x1: g.bays[g.entry][1] }] : [])];
  const spans = g.kind === 'shops' ? g.shops : openings.filter(Boolean);
  const at = (x, z) => [f.ox + f.ux * x + f.nx * z, f.oz + f.uz * x + f.nz * z];
  return spans.map(({ x0, x1, kind }) => ({ ...shape([at(x0 - DOOR.beside, 0), at(x1 + DOOR.beside, 0), at(x1 + DOOR.beside, DOOR.depth), at(x0 - DOOR.beside, DOOR.depth)]), shut: kind === 'shut' }));
}

const BUMP = 0.02; // m, for what is level with a platform
/** Houses of other tiles that count: metres beyond the border. */
const BESIDE = 5;
/** Metres that steps, posts and goods of a house stand in front of its outline. */
const BEFORE = 1.7;
/** Ground on which things may stand unless they ask for something else. */
const FIRM = new Set(['earth', 'grass', 'sidewalk', 'plaza', 'roadway', 'median']);
const AXES = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);
const ROUND = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);

export class Plot {
  /**
   * @param {any} tile @param {import('./site.js').Site} site @param {Common} common
   * @param {object} ctx as buildBuilding() gets it, so that steps are where they are; around: this tile and those beside it by
   *   key. Without them houses that reach in from there are not known, and things stay farther from the border
   */
  constructor(tile, site, common, ctx) {
    Object.assign(this, { tile, site, common });
    this.ctx = ctx;
    /** Walls, gates and trunks of src/plots. */
    this.plots = new Around(ctx.plots ?? []);
    /** Ground that is taken, and what stands on it at the height of a body. */
    this.taken = new Around();
    this.solids = new Around();
    /** What scenes.js has found out about the sides of streets. @type {Map<any, any[][]>} */
    this.fronts = new Map();
    /** What has been put up of several pieces, so that it does not come twice: see putUp() in scenes.js. */
    this.sets = [];
    /** Ground in front of signs, on which nothing higher than a person's chest may stand. @type {Outline[]} */
    this.views = [];
    this.border = ctx.around ? RULES.slit[1] : RULES.border; // what stands beyond it is not known, but keeps to its side
    const near = ctx.around ? [...ctx.around.values()] : [tile];
    this.houses = near.flatMap((t) => t.buildings.filter((b) => !b.landmark).map((b) => ({ building: b, ring: b.rings[0], box: bounds(b.rings[0]), own: t.key === tile.key, solids: null })))
      .filter(({ own, box: b }) => own || (b.maxX > site.x0 - BESIDE && b.minX < site.x1 + BESIDE && b.maxZ > site.z0 - BESIDE && b.minZ < site.z1 + BESIDE));
    this.byPlace = new Around(this.houses, 12);
  }

  /**
   * What speaks against an outline, or null.
   * @param {Outline} o @param {any} [rules] on: kinds of surface it may stand on, `house`, `apart`, `border`: see RULES,
   *   wall: metres to the walls of src/plots, low: hides no sign, door: may stand in front of a door, tree: middle of the one tree
   *   around which it stands, leans: its back is at the wall of a house, touch: it may stand close up to all that belongs to the
   *   house, deck: height of the platform before a shop on which it stands
   */
  conflict(o, rules = {}) {
    const { on = FIRM, house = RULES.house, apart = RULES.apart, border = this.border, wall = RULES.apart, low = false, door = false, tree = null, leans = false, touch = false, deck = -Infinity } = rules;
    const { site } = this;
    const m = border + o.r;
    if (o.x < site.x0 + m || o.x > site.x1 - m || o.z < site.z0 + m || o.z > site.z1 - m) return 'border';
    const corners = o.ring ? [[o.x, o.z], ...o.ring] : [[o.x, o.z], ...ROUND.filter((_, i) => i % 3 === 0).map(([c, s]) => [o.x + c * o.r, o.z + s * o.r])];
    for (const [x, z] of corners) {
      const s = site.at(x, z);
      if (!s) return 'house';
      if (!on.has(s.kind)) return s.kind;
    }
    // What is quickly found out comes first.
    if (this.taken.some(o, apart, (t) => gap(o, t, apart) < apart)) return 'taken';
    const clear = (t) => {
      if (tree && Math.hypot(t.x - tree.x, t.z - tree.z) < 0.1) return false;
      const least = t.tag === 'plot:gate' ? RULES.gate : wall;
      return gap(o, t, least) < least;
    };
    if (this.plots.some(o, RULES.gate, clear)) return 'plot';
    if (!low && this.views.some((v) => gap(o, v, 0.01) < 0.01)) return 'view';
    const town = this.common.conflict(o, rules);
    if (town) return town;
    if (!this.#clearOfHouses(o, house, { door, leans, touch, deck })) return 'house';
    if (!this.#leavesPassage(o)) return 'passage';
    return null;
  }

  /** @param {any} o an outline; way: nothing stands there, it is to stay free; top: height of what stands there, if it is known */
  take(o) {
    this.taken.add(o);
    return o;
  }

  /**
   * The narrowest gap between some solids and what stands around them that is neither closed nor wide enough to walk through.
   * @param {Outline[]} solids @param {any} [rules] see conflict() @returns {{d: number, x: number, z: number} | null} its width, and
   *   the direction across it; width 0: they stand in each other
   */
  slit(solids, { tree = null, deck = -Infinity } = {}) {
    const [closed, wide] = RULES.slit;
    if (!solids.length) return null;
    // What stands around all of them.
    const { x, z } = solids[0];
    const all = { x, z, r: Math.max(...solids.map((o) => Math.hypot(o.x - x, o.z - z) + o.r)) };
    const near = [];
    const look = (t) => { if ((x - t.x) ** 2 + (z - t.z) ** 2 < (all.r + t.r + wide) ** 2) near.push(t); };
    this.solids.some(all, wide, look);
    this.common.marks.some(all, wide, look);
    this.plots.some(all, wide, (t) => void (t.tag !== 'plot:kerb' && (t.ring || t.r >= THIN) && !(tree && Math.hypot(t.x - tree.x, t.z - tree.z) < 0.1) && look(t)));
    this.#housesNear(all, wide + BEFORE, (h) => { for (const s of h.solids) if (s.stops && s.top > deck + BUMP) look(s); });
    let [d, a, b] = [wide, null, null];
    for (const o of solids) for (const t of near) {
      if ((o.x - t.x) ** 2 + (o.z - t.z) ** 2 >= (o.r + t.r + d) ** 2) continue;
      const between = gap(o, t, d);
      if (between < d && (between > closed || between < APART)) [d, a, b] = [between < APART ? 0 : between, o, t];
    }
    return a && { d, ...(d > 0 ? across(a, b) : { x: 0, z: 0 }) };
  }

  /** Does one of the houses near an outline meet a test? */
  #housesNear(o, reach, test) {
    const m = o.r + reach;
    return this.byPlace.some(o, reach, (h) => {
      const { box: b } = h;
      return o.x > b.minX - m && o.x < b.maxX + m && o.z > b.minZ - m && o.z < b.maxZ + m && test(this.#known(h));
    });
  }

  /** Solids of a house and the ground before its doors, looked up when they are asked for. */
  #known(h) {
    if (!h.solids) {
      const house = houseOf(h.building, this.ctx);
      h.solids = house.solids.map((c) => {
        const o = c.ring ? shape(c.ring) : round(c.x, c.z, c.r);
        return { ...o, wall: c.tag.startsWith('building'), high: !c.tag.startsWith('steps'), stops: stops(o, c.y0, c.y1 ?? Infinity), top: c.y1 ?? Infinity };
      });
      h.doors = doorsOf(house);
    }
    return h;
  }

  /**
   * Is there nothing on a piece of ground that is known and stands up: house, wall, landmark, pole, stall?
   * @param {number} [over] m: things that are lower do not count
   */
  open(o, over = 0) {
    const { site, common } = this;
    const inside = (x, z) => x > site.x0 && x < site.x1 && z > site.z0 && z < site.z1;
    if (!o.ring.every((p) => inside(...p)) || !site.freeAround(o.ring, 0.05) || common.obstacleNear(o, 0.05)) return false;
    // A house that stands wholly inside has no wall on the outline.
    for (const h of this.houses) if (pointInRing(...h.building.rings[0][0], o.ring)) return false;
    const hides = (t) => !t.way && !(t.top < over) && gap(o, t, 0.05) < 0.05;
    return !this.taken.some(o, 0.05, hides) && !this.plots.some(o, 0.05, hides) && !common.landmarks.some(hides);
  }

  /**
   * The free way from a point in a direction, up to the first wall of a plot or the first house.
   * @returns {{d: number, house: boolean}} d = far if there is none
   */
  free(x, z, dx, dz, far) {
    let d = far;
    const [bx, bz] = [x + dx * far, z + dz * far];
    this.plots.each(Math.min(x, bx), Math.min(z, bz), Math.max(x, bx), Math.max(z, bz), (o) => { d = Math.min(d, meets(o, x, z, dx, dz)); });
    const closed = (t) => this.site.holds(x + dx * t, z + dz * t) && !this.site.at(x + dx * t, z + dz * t);
    for (let t = 0; t < d; t += 0.8) {
      if (!closed(t)) continue;
      do t -= 0.2; while (t > 0 && closed(t));
      if (t <= 0) return { d: 0, house: true };
      for (let step = 0.1; step > 0.01; step /= 2) if (!closed(t + step)) t += step;
      return { d: t, house: true };
    }
    return { d, house: false };
  }

  #clearOfHouses(o, margin, { door, leans, touch, deck }) {
    const free = o.ring
      ? this.site.freeAround(o.ring, leans || touch ? RULES.leaning : margin)
      : ROUND.every(([c, s]) => !this.#built(o.x + c * (o.r + margin), o.z + s * (o.r + margin)));
    if (!free) return false;
    // Nothing stands before a door.
    const near = (s) => {
      if (s.top < deck + BUMP) return false;
      const least = touch ? RULES.leaning : !leans ? margin : s.wall ? RULES.leaning : s.high ? RULES.slit[1] : margin;
      return gap(o, s, least) < least;
    };
    const before = (d) => (leans || !d.shut) && gap(o, d, 0.01) < 0.01;
    return !this.#housesNear(o, Math.max(margin + BEFORE, door ? 0 : DOOR.depth), (h) => h.solids.some(near) || (!door && h.doors.some(before)));
  }

  #built(x, z) {
    return this.site.holds(x, z) && this.site.at(x, z) === null;
  }

  /** Between houses on both sides somebody must still get past on one of them. */
  #leavesPassage(o) {
    for (const [dx, dz] of AXES) {
      const reach = o.ring ? Math.max(...o.ring.map((p) => Math.abs((p[0] - o.x) * dx + (p[1] - o.z) * dz))) : o.r;
      const blocked = (k) => [0.5, 0.85, RULES.passage].some((d) => this.#built(o.x + dx * k * (reach + d), o.z + dz * k * (reach + d)));
      if (blocked(1) && blocked(-1)) return false;
    }
    return true;
  }
}

/** Is a straight piece from a to b at most `reach` from an outline? For wires and the like. */
export const passes = (o, a, b, reach) => closestOnSegment(o.x, o.z, a, b).dist < reach + o.r;
