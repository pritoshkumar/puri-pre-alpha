// The ground between a street and its houses: whose it is, how it is divided, and what has been done with it.
//
// OSM maps carriageways and houses and nothing in between, and the pipeline fills the gap with `earth`. In the town that gap is
// hardly ever bare: every household has cemented, paved or patched its own few metres. So every street claims a strip on both
// sides, more important streets first, and the strip is divided into lots with one finish each. On Grand Road the strip reaches
// to the first row of houses, and in a gap to the line of that row, where src/plots puts a wall; behind it lies the soil of a
// yard. A deep lot has rows: a public shoulder that runs on past several houses, what each of them has made of its own part, and
// a walk along the doors. All of it is MODELLED; only the streets and the walls of the houses are data.
//
// Lots are counted along the OSM way, so both sides of a tile border agree on them. What a tile alone knows (its walls) decides
// only about lots that lie wholly inside it; for the others the clearances in roads.json have to do.

import { FRONTAGE, FRONTAGE_STEP } from '../plots/frontage.js';
import { hash, TAG } from './partition.js';
import { shoulderRows } from './pilot.js';
import { regionBox, split } from './regions.js';
import { extent, slices } from './streets.js';

/** Deepest strip beyond the edge of a street in metres, by what kind of street it is. */
const DEPTH = { grand: 46, major: 11, lane: 7.4, path: 1.4 };
const ROW = 10; // m: houses so far behind the line of the first row on Grand Road keep the ground before them open, as in src/plots
const SILL = 0.4; // m that paving goes on behind that line, below the wall that stands on it
const GAP = 2; // m: narrower gaps between houses are paved
/** Mean length of a lot along the street. */
const LOT = { grand: 13, major: 9, lane: 6.2, path: 9 };
const PATHS = new Set(['footway', 'path', 'track', 'steps', 'pedestrian']);
const END = 3; // m that a strip goes on past the end of its street, for the corners at junctions
const MIDDLE = 3; // m beside each carriageway of a divided road that belong to it; whatever else lies between them comes last
const CELL = 25; // m: grid on which walls are looked up
const FACING = 0.35; // cosine between a wall and the street from which on it counts as a front
const STRIDE = 1048576; // lots and metres along one side of a way

/**
 * What householders and road workers leave behind: [finish, share]. See pavings.js for the finishes.
 * `front`: a house stands behind the lot. `gap`: none does. `shoulder`: beside a street outside the town.
 */
const FINISHES = {
  grand: {
    front: [['cement', 0.36], ['asphalt', 0.27], ['blocks', 0.17], ['flags', 0.07], ['broken', 0.13]],
    gap: [['cement', 0.32], ['asphalt', 0.34], ['blocks', 0.1], ['broken', 0.24]],
  },
  major: {
    front: [['cement', 0.34], ['asphalt', 0.12], ['blocks', 0.16], ['flags', 0.05], ['brick', 0.08], ['broken', 0.13], ['packed', 0.12]],
    gap: [['cement', 0.2], ['asphalt', 0.18], ['broken', 0.24], ['packed', 0.38]],
  },
  lane: {
    front: [['cement', 0.42], ['brick', 0.16], ['flags', 0.09], ['blocks', 0.07], ['broken', 0.16], ['packed', 0.1]],
    gap: [['cement', 0.21], ['brick', 0.13], ['broken', 0.24], ['packed', 0.42]],
  },
  path: { front: [['packed', 0.6], ['brick', 0.2], ['cement', 0.2]], gap: [['packed', 1]] },
};
const SHOULDER = [['packed', 0.86], ['broken', 0.05], ['cement', 0.09]];
/** The rows of Grand Road before and behind what the householder has laid. */
const VERGE = [['asphalt', 0.42], ['cement', 0.27], ['broken', 0.13], ['blocks', 0.18]];
const DOORS = [['cement', 0.42], ['flags', 0.24], ['blocks', 0.22], ['broken', 0.12]];
const TOGETHER = 4; // lots before which the shoulder of Grand Road is the same

/**
 * @typedef {object} Lot one owner's piece of a strip
 * @property {import('./streets.js').Street} street
 * @property {-1 | 1} side
 * @property {number} k       its number on that side
 * @property {string} type    of the street, see DEPTH
 * @property {number} s0      from and to, along the way
 * @property {number} s1
 * @property {string} finish  see pavings.js
 * @property {boolean} built  a house stands behind it
 * @property {number | null} front t of the nearest wall behind it
 * @property {number} near    t at which it begins: the edge of the street, or another row of the same lot
 * @property {number} deep    t at which it ends, where it is deepest
 * @property {number} lean    what its far border gains in t per metre along the way
 * @property {Border[]} gaps  stretches where no house stands and the lot ends at the line of the first row
 * @property {Lot[] | null} rows what it is divided into, from the street to the houses; near, deep, finish and pick of each are its own
 * @property {Lot} [whole]    the lot of which it is a row
 * @property {boolean} [drain] a covered drain runs along its near edge
 * @property {(salt: number) => number} pick 0..1, fixed for the lot
 */

/** @typedef {Pick<Lot, 'side' | 's0' | 's1' | 'deep' | 'lean'>} Border */

export class Fronts {
  /**
   * @param {Map<string, import('./streets.js').Street>} streets
   * @param {{minX: number, minZ: number, maxX: number, maxZ: number}} rect the tile
   * @param {Map<import('./partition.js').Ground, import('./edges.js').Outline[]>} outlines
   * @param {number} [group] from far away so many lots look like the first of them
   * @param {boolean} [pilot] with the earth shoulder of pilot.js
   */
  constructor(streets, rect, outlines, group = 1, pilot = false) {
    this.rect = rect;
    this.group = group;
    this.pilot = pilot;
    this.zones = [];
    for (const street of streets.values()) {
      if (street.level) this.#zonesOf(street);
    }
    this.zones.sort((a, b) => a.street.rank - b.street.rank || a.late - b.late || a.street.way - b.street.way || a.from - b.from);
    /** Nearest wall that faces a street, per metre of its length. */
    this.walls = new Map();
    this.lots = new Map();
    if (this.zones.length) this.#look(outlines);
  }

  #zonesOf(street) {
    const { rect } = this;
    const { legs, half, start, inner } = street;
    const type = typeOf(street);
    const reach = half + DEPTH[type];
    const last = legs.length - 1;
    const wide = reach + END;
    const { box } = street;
    if (box.maxX < rect.minX - wide || box.minX > rect.maxX + wide || box.maxZ < rect.minZ - wide || box.minZ > rect.maxZ + wide) return;
    legs.forEach((leg, i) => {
      const { ox, oz, ux, uz, len } = leg;
      const [ex, ez] = [ox + ux * len, oz + uz * len];
      if (Math.max(ox, ex) < rect.minX - wide || Math.min(ox, ex) > rect.maxX + wide || Math.max(oz, ez) < rect.minZ - wide || Math.min(oz, ez) > rect.maxZ + wide) return;
      const from = start + leg.s0;
      const ends = [
        i > 0 ? bisector(legs[i - 1], leg, 1) : [leg.s[0], leg.s[1], leg.s[2] - from + END],
        i < last ? bisector(leg, legs[i + 1], -1) : [-leg.s[0], -leg.s[1], -leg.s[2] + from + len + END],
      ];
      const box = { minX: Math.min(ox, ex) - wide, maxX: Math.max(ox, ex) + wide, minZ: Math.min(oz, ez) - wide, maxZ: Math.max(oz, ez) + wide };
      /** From t = -left to t = right. */
      const strip = (left, right, late) => {
        const sides = [[leg.t[0], leg.t[1], leg.t[2] + left], [-leg.t[0], -leg.t[1], -leg.t[2] + right]];
        this.zones.push({ street, leg, type, reach, from, to: from + len, box, late, limits: [...ends, ...sides] });
      };
      strip(inner < 0 ? half + MIDDLE : reach, inner > 0 ? half + MIDDLE : reach, 0);
      // Beyond the other carriageway the ground is not its own.
      const between = Math.min(reach, street.apart);
      if (inner) strip(inner < 0 ? between : -half, inner > 0 ? between : -half, 1);
    });
  }

  /** Find for every metre of every street the first wall on both sides. */
  #look(outlines) {
    const { rect, walls } = this;
    const n = Math.ceil((rect.maxX - rect.minX) / CELL);
    const cells = Array.from({ length: n * n }, () => []);
    const at = (v, from) => Math.min(n - 1, Math.max(0, Math.floor((v - from) / CELL)));
    const edges = [];
    for (const list of outlines.values()) {
      for (const o of list) {
        for (let i = 0; i < o.count; i++) {
          if (o.tag(i) !== TAG.WALL || o.len[i] < 0.4) continue;
          const e = { ax: o.x(i), az: o.z(i), bx: o.x(i + 1), bz: o.z(i + 1), nx: o.uz[i], nz: -o.ux[i], seen: null };
          edges.push(e);
          for (let p = at(Math.min(e.ax, e.bx), rect.minX); p <= at(Math.max(e.ax, e.bx), rect.minX); p++) {
            for (let q = at(Math.min(e.az, e.bz), rect.minZ); q <= at(Math.max(e.az, e.bz), rect.minZ); q++) cells[q * n + p].push(e);
          }
        }
      }
    }
    if (edges.length === 0) return;
    for (const zone of this.zones) {
      if (zone.late) continue; // the same leg again
      const { street, leg, reach, from, to, box } = zone;
      const [sa, sb, sc] = leg.s;
      const [ta, tb, tc] = leg.t;
      for (let p = at(box.minX, rect.minX); p <= at(box.maxX, rect.minX); p++) {
        for (let q = at(box.minZ, rect.minZ); q <= at(box.maxZ, rect.minZ); q++) {
          for (const e of cells[q * n + p]) {
            if (e.seen === zone) continue;
            e.seen = zone;
            let [t0, t1] = [ta * e.ax + tb * e.az + tc, ta * e.bx + tb * e.bz + tc];
            const side = t0 + t1 < 0 ? -1 : 1;
            if ((e.nx * ta + e.nz * tb) * side < FACING || Math.min(t0 * side, t1 * side) > reach) continue;
            let [s0, s1] = [sa * e.ax + sb * e.az + sc, sa * e.bx + sb * e.bz + sc];
            if (s0 > s1) [s0, s1, t0, t1] = [s1, s0, t1, t0];
            if (s1 < from || s0 > to) continue;
            const base = keyOf(street, side);
            for (let m = Math.round(Math.max(s0, from)); m + 0.5 <= Math.min(s1, to); m++) {
              const t = (t0 + ((t1 - t0) * (m + 0.5 - s0)) / (s1 - s0)) * side;
              const known = walls.get(base + m);
              if (known === undefined || t < known) walls.set(base + m, t);
            }
          }
        }
      }
    }
  }

  /** The lot number k on one side of a street. */
  #lot(zone, side, k) {
    const { street, type } = zone;
    const key = keyOf(street, side) + k + STRIDE / 2;
    let lot = this.lots.get(key);
    if (lot) return lot;
    const [s0, s1] = [bound(street, type, side, k), bound(street, type, side, k + 1)];
    const pick = (salt) => hash(street.way * 2 + (side > 0 ? 1 : 0), k, salt);
    const { half } = street;
    const most = half + DEPTH[type];
    const line = type === 'grand' ? lineOf(street, side, s0, s1) : null;
    const near = line ? Math.max(...line) + ROW : half + (type === 'grand' ? DEPTH.grand : type === 'major' ? 9 : 6.6);
    let deepest = 0;
    let front = Infinity;
    let count = 0;
    const open = []; // metres without a house
    if (this.#holds(street, side, s0, s1, line ? near + SILL : near)) {
      const base = keyOf(street, side);
      for (let m = Math.floor(s0); m < s1; m++) {
        const t = this.walls.get(base + m);
        if (t === undefined || t > (line ? near : most)) {
          open.push(m);
          continue;
        }
        if (t <= near) count++;
        deepest = Math.max(deepest, t);
        front = Math.min(front, t);
      }
    } else {
      front = street.clearAt((s0 + s1) / 2, side);
      if (front < near) count = s1 - s0;
      if (line && front < near) deepest = front;
    }
    const built = count > Math.min(1.5, (s1 - s0) * 0.25);
    // As far as the walls behind the lot, and a little past them into the gaps between the houses.
    const free = type === 'grand' ? 17 + 7 * pick(65) : type === 'path' ? 0.7 + 0.7 * pick(65) : (type === 'major' ? 4 : 2.8) + 2.8 * pick(65);
    const reach = built ? deepest + (line ? SILL : 0.7) : 0;
    const deep = Math.min(most, Math.max(reach, line ? Math.max(...line) + SILL : half + free));
    // In a gap the far border runs along the line of the houses, if the lot stands for no others.
    const slope = line && this.group === 1 ? (line[1] - line[0]) / (s1 - s0) : 0;
    const lean = line && reach < Math.min(...line) + SILL ? slope : 0;
    const gaps = [];
    if (line && this.group === 1 && deep > Math.max(...line) + SILL + 0.5) {
      for (let i = 0, from = 0; i < open.length; i++) {
        if (open[i + 1] === open[i] + 1) continue;
        const [a, b] = [open[from], open[i] + 1];
        from = i + 1;
        if (b - a >= GAP) gaps.push({ side, s0: a, s1: b, deep: line[0] + slope * ((slope > 0 ? b : a) - s0) + SILL, lean: slope });
      }
    }
    const lists = FINISHES[type];
    const list = built ? lists.front : inTown(street) || type === 'grand' ? lists.gap : SHOULDER;
    lot = { street, side, k, s0, s1, built, front: built ? front : null, near: half, deep, lean, gaps, rows: null, type, finish: choose(list, pick(66)), pick };
    if (type === 'grand' && this.group === 1) lot.rows = rowsOf(lot);
    if (this.pilot && this.group === 1) lot.rows ??= shoulderRows(lot, (s) => street.clearAt(s, side));
    this.lots.set(key, lot);
    return lot;
  }

  /** The next lot (d = 1) or the one before (d = -1) on the same side. */
  beside({ street, type, side, k }, d) {
    return this.#lot({ street, type }, side, k + d);
  }

  /** The lot at s. */
  #at(street, side, s) {
    const type = typeOf(street);
    let k = Math.floor(s / LOT[type]) + 1;
    while (bound(street, type, side, k) > s) k--;
    return this.#lot({ street, type }, side, k);
  }

  /** Do the lots beside any street reach to within `margin` of a point? */
  claims(x, z, margin) {
    return this.zones.some(({ box, limits, leg, street }) => {
      if (x < box.minX - margin || x > box.maxX + margin || z < box.minZ - margin || z > box.maxZ + margin) return false;
      if (limits.some(([a, b, c]) => a * x + b * z + c < -margin)) return false;
      const [s, t] = [leg.s, leg.t].map(([a, b, c]) => a * x + b * z + c);
      return [s - margin, s, s + margin].some((at) => Math.abs(t) < this.#at(street, t < 0 ? -1 : 1, at).deep + margin);
    });
  }

  /** The lot, or the first row of it, beside a street next to a point on its edge; null where the street has no strip. */
  lotAt(street, x, z) {
    if (!street.level) return null;
    for (const leg of street.legs) {
      const d = (x - leg.ox) * leg.ux + (z - leg.oz) * leg.uz;
      const t = leg.t[0] * x + leg.t[1] * z + leg.t[2];
      if (d < -1 || d > leg.len + 1 || Math.abs(t) > street.half + 3) continue;
      const lot = this.#at(street, t < 0 ? -1 : 1, street.start + leg.s0 + d);
      return lot.rows?.[0] ?? lot;
    }
    return null;
  }

  /** How bare the ground beside a street is at s: 1 next to trodden soil, 0 next to anything paved, in between where they meet. */
  softness(street, side, s) {
    const lot = this.#at(street, side, s);
    if (lot.finish !== 'packed') return 0;
    const soil = (d) => this.beside(lot, d).finish === 'packed';
    return Math.min(1, soil(-1) ? 1 : (s - lot.s0) / 1.2, soil(1) ? 1 : (lot.s1 - s) / 1.2);
  }

  /** Does this tile know everything that stands behind a lot? */
  #holds(street, side, s0, s1, deep) {
    const { rect } = this;
    for (const s of [s0, s1]) {
      const leg = street.legAt(s);
      const d = s - street.start - leg.s0;
      for (const t of [street.half * side, deep * side]) {
        const [x, z] = [leg.ox + leg.ux * d - leg.uz * t, leg.oz + leg.uz * d + leg.ux * t];
        if (x < rect.minX || x > rect.maxX || z < rect.minZ || z > rect.maxZ) return false;
      }
    }
    return true;
  }

  /**
   * Divide ground that lies beside one leg of a street into its lots.
   * @param {object} zone  {street, leg, type}
   * @param {(lot: Lot, loops: number[][], leg: object) => void} draw
   * @param {number[][][] | null} beyond receives what lies deeper than the lots; null when everything belongs to them
   */
  divide(zone, side, loops, draw, beyond) {
    const { street, leg, type } = zone;
    const { group } = this;
    const [lo, hi] = extent(loops, leg.s);
    const lot = LOT[type] * group;
    const first = Math.floor(lo / lot) - 1;
    const cuts = [];
    for (let k = first + 1; (k - 0.3) * lot < hi; k++) cuts.push(bound(street, type, side, k * group));
    slices(loops, leg.s, cuts).forEach((part, i) => {
      if (part.length === 0) return;
      const own = this.#lot(zone, side, (first + i) * group);
      const [a, b, c] = leg.t;
      const upTo = (region, border) => {
        const [outside, inside] = split(region, ...farBorder(border, leg));
        if (outside.length) beyond.push(outside);
        return inside;
      };
      let regions = [part];
      if (beyond) {
        regions = [upTo(part, own)];
        for (const gap of own.gaps) {
          const [before, middle, after] = slices(regions.pop(), leg.s, [gap.s0, gap.s1]);
          regions.push(before, upTo(middle, gap), after);
        }
      }
      for (let rest of regions) {
        for (const row of own.rows ?? [own]) {
          if (rest.length === 0) break;
          const [outside, inside] = row.deep === own.deep ? [[], rest] : split(rest, a * side, b * side, c * side - row.deep);
          if (inside.length) draw(row, inside, leg);
          rest = outside;
        }
      }
    });
  }

  /**
   * Hand out the strips of a region of open ground.
   * @param {number[][]} loops
   * @param {(lot: Lot, loops: number[][], leg: object) => void} draw
   * @param {(zone: object) => boolean} [which] only these streets may claim something
   * @returns {number[][][]} what belongs to no street
   */
  claim(loops, draw, which = () => true) {
    const box = regionBox(loops);
    let open = [{ region: loops, box }];
    for (const zone of this.zones) {
      if (apart(zone.box, box) || !which(zone)) continue;
      const next = [];
      let missed = 0;
      for (const piece of open) {
        if (apart(zone.box, piece.box)) {
          open[missed++] = piece;
          continue;
        }
        let rest = piece.region;
        for (const [a, b, c] of zone.limits) {
          const [inside, outside] = split(rest, a, b, c);
          if (outside.length) next.push(outside);
          rest = inside;
          if (rest.length === 0) break;
        }
        if (rest.length === 0) continue;
        const [right, left] = split(rest, ...zone.leg.t);
        if (left.length) this.divide(zone, -1, left, draw, next);
        if (right.length) this.divide(zone, 1, right, draw, next);
      }
      open.length = missed;
      for (const region of next) open.push({ region, box: regionBox(region) });
      if (open.length === 0) break;
    }
    return open.map(({ region }) => region);
  }
}

/** The line on which a lot ends, as split() wants it: positive beyond it. @param {Border} border */
export function farBorder({ side, deep, lean, s0, s1 }, { s, t }) {
  const l = Math.hypot(1, lean);
  const start = deep - lean * (lean > 0 ? s1 : s0); // it is deepest at one of its ends
  return [t[0] * side - lean * s[0], t[1] * side - lean * s[1], t[2] * side - lean * s[2] - start].map((v) => v / l);
}

/** t of the first row of houses on Grand Road at both ends of a lot, as the pipeline has measured it; null where it has not. */
function lineOf({ way, half }, side, s0, s1) {
  const row = FRONTAGE[`${way}/${side < 0 ? 0 : 1}`];
  if (!row) return null;
  return [s0, s1].map((s) => {
    const i = Math.min(row.length - 1.001, Math.max(0, s / FRONTAGE_STEP));
    const k = Math.floor(i);
    return half + row[k] + (row[k + 1] - row[k]) * (i - k);
  });
}

const apart = (a, b) => a.minX >= b.maxX || a.maxX <= b.minX || a.minZ >= b.maxZ || a.maxZ <= b.minZ;
const keyOf = (street, side) => (street.way * 2 + (side > 0 ? 1 : 0)) * STRIDE;

export const typeOf = (street) => (street.grand ? 'grand' : street.major ? 'major' : PATHS.has(street.cls) ? 'path' : 'lane');

/** Do houses stand along this street at all? */
function inTown(street) {
  if (street.town === undefined) {
    const near = street.half + 10;
    let count = 0;
    for (const { d } of street.clear) count += (d[0] < near ? 1 : 0) + (d[1] < near ? 1 : 0);
    street.town = count >= street.clear.length * 0.4;
  }
  return street.town;
}

/** Rows of a lot on Grand Road, where there is room for more than one. */
function rowsOf(lot) {
  const { street, side, k, front, deep, pick } = lot;
  const own = street.way * 2 + (side > 0 ? 1 : 0);
  const rows = [];
  let near = street.half;
  let drain = false;
  // The shoulder is as wide all along the way, as somebody has laid it out; where a house stands too close there is none.
  const wide = 2.6 + 2.4 * hash(own, 0, 74);
  if ((front ?? deep) - near > wide + 3) {
    const first = Math.floor(k / TOGETHER) * TOGETHER;
    const shared = (salt) => hash(own, first, salt + 4000);
    const [s0, s1] = [first, first + TOGETHER].map((k) => bound(street, 'grand', side, k));
    rows.push({ ...lot, whole: lot, k: first, s0, s1, near, deep: near + wide, finish: choose(VERGE, shared(66)), pick: shared });
    near += wide;
    drain = side !== street.inner && hash(own, 0, 75) < 0.6;
  }
  const walk = front === null ? 0 : front - 1.7 - 1.5 * pick(67);
  const split = walk > near + 2.5;
  rows.push({ ...lot, whole: lot, near, deep: split ? walk : deep, drain });
  if (split) rows.push({ ...lot, whole: lot, near: walk, finish: choose(DOORS, pick(68)), pick: (salt) => pick(salt + 8000) });
  return rows;
}

const bound = (street, type, side, k) => (k + (hash(street.way, k, 72 + side) - 0.5) * 0.5) * LOT[type];

function choose(list, k) {
  let rest = k;
  for (const [finish, share] of list) {
    rest -= share;
    if (rest < 0) return finish;
  }
  return list[0][0];
}

/** Half plane on one side of the line that halves the corner between two legs; `way` 1: the second leg's side. */
function bisector(p, q, way) {
  let [a, b] = [p.ux + q.ux, p.uz + q.uz];
  const l = Math.hypot(a, b);
  if (l < 0.3) [a, b] = way > 0 ? [q.ux, q.uz] : [p.ux, p.uz];
  else [a, b] = [a / l, b / l];
  return [a * way, b * way, -(a * q.ox + b * q.oz) * way];
}
