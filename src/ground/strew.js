// What lies about on the ground and what has happened to it: leaves, straw and scraps, most of them where walls and kerbs stop
// them, in the gutter beside a road and around stalls, and single small bits on the open road; low drifts of sand; cracks;
// drips of oil. Only level 0, only cards (cards.js). All MODELLED.
//
// None of it has to be there: it waits in `later` until the ground is finished, and a tile that has nearly used up its
// triangles gets less of it.

import { meander, strip, thing, THINGS, trace } from './cards.js';
import { hash, TAG } from './partition.js';
import { insideLoop, regionArea, regionBox } from './regions.js';
import { extent } from './streets.js';

/** What lies about: [thing, share]. A `bit` is one small thing: a leaf, a cup trodden flat, a pouch, a crumpled piece of paper. */
const LITTER = {
  street: [['leaves', 0.29], ['bit', 0.24], ['chips', 0.12], ['straw', 0.1], ['wrapper', 0.09], ['paper', 0.08], ['bag', 0.03], ['petals', 0.02], ['plate', 0.02], ['husk', 0.01]],
  yard: [['leaves', 0.6], ['straw', 0.17], ['chips', 0.1], ['bit', 0.07], ['wrapper', 0.03], ['husk', 0.02], ['dung', 0.01]],
  open: [['leaves', 0.42], ['straw', 0.3], ['chips', 0.24], ['wrapper', 0.02], ['husk', 0.02]],
  road: [['bit', 0.54], ['leaves', 0.14], ['paper', 0.08], ['wrapper', 0.07], ['straw', 0.07], ['bag', 0.04], ['chips', 0.03], ['petals', 0.02], ['dung', 0.01]],
  stall: [['bit', 0.36], ['paper', 0.15], ['wrapper', 0.14], ['leaves', 0.12], ['plate', 0.08], ['bag', 0.06], ['straw', 0.06], ['husk', 0.03]],
};
/** Garlands are carried to the temple; on the ways to it this share of what lies about is their petals. */
const TEMPLE = { x: 8.7, z: 25.7, near: 160, far: 340, share: 0.17 }; // m, see data/world/landmarks.json
/** How many things lie around some of the street furniture (src/street), within REACH of its middle. */
const DROPPED = { street_bins: 9, street_tea_stall: 8, street_cart: 6, street_cane_press: 6, street_table: 5, street_cabin: 5, street_mat: 4, street_sheet_roof: 4, street_tent: 4 };
const REACH = [0.5, 2.3]; // m
const OPEN = { s: [1, 0, 0], t: [0, 1, 0] }; // frame of ground that belongs to no street
const MOST = 700; // things on one region

/** A lot may come in several parts, and each has its own things lying about. */
const seedOf = (loops) => Math.round(loops[0][0] * 8) + Math.round(loops[0][1] * 8) * 65536;

/**
 * Strew things over a region.
 * @param {object} how
 * @param {number} how.mean how many on average
 * @param {number} how.seed
 * @param {{s: number[], t: number[]}} [how.leg] frame in which places are chosen: that of the street the region lies along
 * @param {import('./edges.js').Outline[] | null} [how.lees] six in ten lie along the walls and kerbs of these outlines
 * @param {(q: (salt: number) => number) => number[]} [how.at] [s, t] of one, if not just anywhere
 * @param {number} [how.each] triangles for one
 * @param {0 | 1 | 2} [how.turn] see Env in dressing.js
 * @param {(x: number, z: number, q: (salt: number) => number, inside: (x: number, z: number) => boolean) => void} put
 */
function scatter(later, loops, { mean, seed, leg = OPEN, lees = null, at = null, each = 2, turn = 1 }, put) {
  const count = Math.min(MOST, Math.floor(mean + hash(seed, 0, 180)));
  if (count < 1) return;
  later.push({
    turn,
    cost: count * each,
    draw(share) {
      const { s, t } = leg;
      const [s0, s1] = extent(loops, s);
      const [t0, t1] = extent(loops, t);
      const inside = (x, z) => loops.reduce((odd, l) => (insideLoop(x, z, l) ? !odd : odd), false);
      const stops = lees?.flatMap((o) => Array.from({ length: o.count }, (_, i) => ({ o, i })).filter(({ i }) => (o.tag(i) === TAG.WALL || o.tag(i) === TAG.UP) && o.len[i] > 0.5)) ?? [];
      for (let n = 1; n <= count * share; n++) {
        const q = (salt) => hash(seed, n, salt);
        let x;
        let z;
        if (stops.length && q(183) < 0.6) {
          const { o, i } = stops[Math.floor(q(184) * stops.length)];
          const [d, w] = [o.len[i] * q(181), 0.12 + 0.5 * q(182) ** 2];
          [x, z] = [o.x(i) + o.ux[i] * d - o.uz[i] * w, o.z(i) + o.uz[i] * d + o.ux[i] * w];
        } else {
          const [a, b] = at ? at(q) : [s0 + (s1 - s0) * q(181), t0 + (t1 - t0) * q(182)];
          [x, z] = [s[0] * (a - s[2]) + t[0] * (b - t[2]), s[1] * (a - s[2]) + t[1] * (b - t[2])];
        }
        if (inside(x, z)) put(x, z, q, inside);
      }
    },
  });
}

/** Leaves and scraps. @param {'street' | 'yard'} kind */
export function litter({ sheets, lift, later }, loops, outlines, perThing, kind, leg) {
  scatter(later, loops, { mean: regionArea(loops) / perThing, seed: seedOf(loops), leg, lees: outlines }, (x, z, q) => drop(sheets, lift, x, z, LITTER[kind], q));
}

/** Leaves, straw and pebbles in the open, away from walls. */
export function scraps({ sheets, lift, later }, loops, perThing) {
  scatter(later, loops, { mean: regionArea(loops) / perThing, seed: seedOf(loops) + 13, turn: 2 }, (x, z, q) => drop(sheets, lift, x, z, LITTER.open, q));
}

/** Single small things on the open road, where wheels and wind do not let anything lie for long. */
export function bits({ sheets, lift, later }, loops, perThing, leg) {
  scatter(later, loops, { mean: regionArea(loops) / perThing, seed: seedOf(loops) + 17, leg, turn: 0 }, (x, z, q) => drop(sheets, lift, x, z, LITTER.road, q));
}

/**
 * What customers have dropped around stalls, carts and bins.
 * @param {import('./partition.js').Ground[]} grounds on which it may lie
 * @param {Array<{proto: string, x: number, z: number}>} furniture
 */
export function dropped(sheets, later, grounds, furniture) {
  const boxes = grounds.map(({ loops }) => regionBox(loops, {}));
  const places = [];
  for (const { proto, x, z } of furniture) {
    const many = DROPPED[proto] ?? DROPPED[proto.split('_').slice(0, 2).join('_')];
    if (!many) continue;
    const near = grounds.filter((_, i) => boxes[i].minX < x + REACH[1] && boxes[i].maxX > x - REACH[1] && boxes[i].minZ < z + REACH[1] && boxes[i].maxZ > z - REACH[1]);
    for (let n = 0; n < many; n++) {
      const q = (salt) => hash(Math.round(x * 100) + n * 7919, Math.round(z * 100), salt);
      const [a, d] = [Math.PI * 2 * q(181), REACH[0] + (REACH[1] - REACH[0]) * q(182)];
      const [px, pz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
      const on = near.find(({ loops }) => loops.reduce((odd, l) => (insideLoop(px, pz, l) ? !odd : odd), false));
      if (on) places.push(() => drop(sheets, on.lift, px, pz, LITTER.stall, q));
    }
  }
  later.push({ turn: 0, cost: places.length * 2, draw: (share) => places.forEach((put, i) => hash(i, 0, 183) < share && put()) });
}

/** The same along the edge t = `edge` of a road, where feet and wheels have pushed it; `way` 1: where t is larger. */
export function gutter({ sheets, lift, later }, loops, leg, edge, way, perThing) {
  const [lo, hi] = extent(loops, leg.s);
  const at = (q) => [lo + (hi - lo) * q(181), edge + way * (0.05 + 0.5 * q(182) ** 2)];
  scatter(later, loops, { mean: (hi - lo) / perThing, seed: seedOf(loops) + 11, leg, at, turn: 0 }, (x, z, q) => drop(sheets, lift, x, z, LITTER.street, q));
}

/** Cracks. @param {number} sealed share of them that somebody has filled with bitumen */
export function crackle({ sheets, lift, later }, loops, perCrack, sealed, leg) {
  scatter(later, loops, { mean: regionArea(loops) / perCrack, seed: seedOf(loops) + 5, leg, each: 8 }, (x, z, q, inside) => crack(sheets, lift, x, z, q, inside, sealed));
}

/**
 * Drips of oil on a strip along a road where vehicles stand.
 * @param {[number, number]} strip t from and to
 * @param {number} perDrip metres of the road
 * @param {(x: number, z: number, t: number) => boolean} stands
 */
export function oil({ sheets, lift, later }, loops, leg, [t0, t1], perDrip, stands) {
  const [lo, hi] = extent(loops, leg.s);
  const at = (q) => [lo + (hi - lo) * q(181), t0 + (t1 - t0) * q(182)];
  scatter(later, loops, { mean: (hi - lo) / perDrip, seed: seedOf(loops) + 7, leg, at, turn: 0 }, (x, z, q) => {
    if (stands(x, z, leg.t[0] * x + leg.t[1] * z + leg.t[2])) one(sheets, lift, x, z, THINGS.oil, q, 0.8 + 3 * q(188) ** 3, 0.75 + 0.25 * q(189)); // from a drip to a puddle that has dried
  });
}

/**
 * Sand or gravel that wind, water and feet have swept into long, thin heaps no higher than a grain or two.
 * @param {{ux: number, uz: number, s?: number[], t?: number[]}} way most of them lie along it
 * @param {number} perDrift m2
 */
export function drifts({ sheets, lift, later }, loops, way, perDrift, gravel = 0.15) {
  const how = { mean: regionArea(loops) / perDrift, seed: seedOf(loops) + 3, leg: way.s ? way : OPEN, each: 8 };
  scatter(later, loops, how, (x, z, q, inside) => {
    const a = (q(200) - 0.5) * 0.9;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [ux, uz] = [way.ux * c - way.uz * s, way.uz * c + way.ux * s];
    const half = 0.5 + 1.3 * q(201) ** 2;
    if (![-1, 1].every((k) => inside(x + ux * half * k, z + uz * half * k) && inside(x - uz * 0.3 * k, z + ux * 0.3 * k))) return;
    const u = q(202) * 2;
    // Two strips back to back, both closed along the ridge and narrow at their ends.
    for (const hand of [1, -1]) {
      const points = [-1, 0, 1].map((k) => ({
        x: x + ux * half * k, z: z + uz * half * k, dx: -uz * hand, dz: ux * hand, reach: k === 0 ? 0.18 + 0.3 * q(203 + hand) : 0.05, u: u + half * k * hand, ao: 1,
      }));
      strip(sheets, lift, q(206) < gravel ? 'gravel' : 'sand', hand > 0 ? points : points.reverse());
    }
  });
}

/** Let one of several things fall. @param {Array<[string, number]>} shares */
function drop(sheets, lift, x, z, shares, q) {
  const { near, far, share } = TEMPLE;
  if (q(179) < share * Math.min(1, (far - Math.hypot(x - TEMPLE.x, z - TEMPLE.z)) / (far - near))) shares = [['petals', 1]];
  let rest = q(185);
  for (const [what, share] of shares) {
    rest -= share;
    if (rest >= 0) continue;
    one(sheets, lift, x, z, THINGS[what], q, 1, 0.8 + 0.2 * q(188));
    return;
  }
}

const one = (sheets, lift, x, z, all, q, size, tone) => thing(sheets, lift, x, z, all[Math.floor(q(186) * all.length)], q(187) * Math.PI * 2, size, tone);

/** A crack of one to four metres through (x, z), as long as it stays inside: it wanders, and every second one forks. */
function crack(sheets, lift, x, z, q, inside, sealed) {
  const what = q(190) < sealed ? 'seam' : 'crack';
  const look = { tone: 0.75 + 0.25 * q(197), wide: 0.8 + 0.5 * q(198), taper: 0.35 };
  const a = Math.PI * 2 * q(191);
  const half = 0.5 + 1.3 * q(192) ** 2;
  const to = (from, way, length) => [from[0] + Math.cos(way) * length, from[1] + Math.sin(way) * length];
  const points = meander(to([x, z], a, -half), to([x, z], a, half), 3, 0.28 * half, q);
  if (!points.every((p) => inside(...p))) return;
  trace(sheets, lift, what, points, q(194), look);
  if (q(195) < 0.5) return;
  const from = points[1 + Math.floor(2 * q(196))];
  const end = to(from, a + (q(193) < 0.5 ? 1 : -1) * (0.5 + 0.7 * q(199)), half * (0.5 + 0.5 * q(189)));
  if (inside(...end)) trace(sheets, lift, 'crack', meander(from, end, 2, 0.12 * half, (salt) => q(salt + 20)), q(188), look);
}
