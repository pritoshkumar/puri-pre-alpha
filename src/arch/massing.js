// The solid shape of a building: floor levels on the real ground, what is hollowed out of the street front at eye level, a
// set-back top storey, roof boxes. It does not depend on the level of detail, so the colliders taken from it are the same
// at every distance and the three levels of detail draw the same silhouette.

import { cylinder, prism, ramp } from '../shared/colliders.js';
import { Rng } from '../shared/rng.js';
import { place } from './pen.js';
import { cutBody, depthBehind, fits, notched, openSpan, roomOutside } from './plan.js';
import { LEAST_ROOM, furnish, seatOf, shopColliders } from './shops.js';
import { shrineOf } from './shrine.js';
import { hoardingOf } from './signs.js';
import { blocksOf } from './stairs.js';
import { dealShops, spanOf } from './words.js';

/** Clear height every opening that sticks out over the street keeps above the ground. */
export const HEADROOM = 2.15;
/** Walls start this far below the lowest ground. */
const FOOTING = 0.5;
const RISE = 0.178;
const TREAD = 0.29;

/**
 * @typedef {object} Flight   steps in the frame of the main wall, from z1 (street) to z0 (floor level)
 * @property {number} x0 @property {number} x1 @property {number} z0 @property {number} z1
 * @property {number} n risers  @property {number} rise @property {number} tread @property {number} foot ground at the lowest riser
 */

/**
 * @typedef {object} Front  what the ground floor shows towards the street
 * @property {'verandah' | 'shops' | 'plain' | 'lobby' | 'closed'} kind
 * @property {{x0: number, x1: number, depth: number, head: number} | null} notch  space hollowed out above the floor
 * @property {'open' | 'low' | 'grille'} closure  how the front of the notch is closed
 * @property {number[]} posts  centre lines of the posts of a verandah; `half` is half their width
 * @property {number} half
 * @property {Array<[number, number]>} bays  clear widths between posts
 * @property {number} entry  the bay with the steps
 * @property {Flight | null} steps
 * @property {{x0: number, x1: number, z: number, sill: number} | null} door  the entrance of a plain front
 * @property {Array<{x0: number, x1: number, kind: 'open' | 'half' | 'shut' | 'stair', trade: string, drop?: number, say?: string | null, seat?: import('./shops.js').Seat | null, lamp?: boolean, awning?: import('./shops.js').Awning | null, blind?: {h: number, c: number} | null, props?: import('./shops.js').Prop[]}>} shops
 *   `say`: words for its board; `lamp`: it is lit; `blind`: a cloth that hangs down in the opening against the sun
 *   `half`: the shutter hangs down to `drop` metres above the floor
 * @property {import('./shops.js').Apron | null} apron  the shops' own platform on the street
 */

/**
 * @typedef {object} Mass
 * @property {number} base   where walls start, below the lowest ground
 * @property {number[]} y    floor levels; the last entry is the top of the walls (roof slab or eaves)
 * @property {number} top
 * @property {number} crown  top of the parapet
 * @property {number[]} low  lowest and highest ground along each wall
 * @property {number[]} high
 * @property {Front} front
 * @property {{from: number, depth: number, ring: Array<[number, number]>, walls: number[], cover: 'terrace' | 'tile'} | null} step
 *   upper storeys from `from` on stand `depth` metres behind the main wall
 * @property {Array<{kind: 'stair' | 'tank' | 'stand' | 'shed' | 'hoarding', x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, over?: number, tin?: boolean, m?: string, colour?: number}>} boxes
 *   on the roof, in the frame of the main wall
 * @property {RoofThing[]} things  in the same frame
 * @property {ReturnType<typeof sideFlight>} flight  steps to the first floor along a side wall
 * @property {ReturnType<typeof shrineOf> | null} shrine
 */

const CLOSED = Object.freeze({ kind: 'closed', notch: null, closure: 'open', posts: [], half: 0, bays: [], entry: 0, steps: null, door: null, shops: [], apron: null });

/** Range of verandah depths by style; assumptions. */
const DEPTHS = { sahi_house: [1.15, 1.75], matha: [1.8, 2.6], lodge: [1.5, 2.1], civic: [1.7, 2.4] };
const BAYS = { sahi_house: [1.9, 2.5], matha: [2.2, 2.7], lodge: [2.1, 2.7], civic: [2.6, 3.2] };

/** Corners of the ground in front of wall w from x0 to x1, from its outline to z1. */
const forecourt = (w, x0, x1, z1) => [[x0, w.inset], [x1, w.inset], [x1, z1], [x0, z1]].map(([x, z]) => place(w.f, x, z));

/** Steps up to `floor` at x0..x1, outside the outline when there is room and nobody walks there, else cut into the building. */
function flight(plan, p, w, ground, x0, x1, floor, inside, street) {
  const mid = (x0 + x1) / 2;
  const at = (z) => {
    const [x, y] = place(w.f, mid, z);
    return ground(x, y);
  };
  const near = at(w.inset);
  let h = floor - near;
  if (h < 0.05) return null;
  let outside = street > 0.6 ? Math.min(street, roomOutside(plan, w, x0, x1) - 0.3) : 0;
  let n = Math.max(1, Math.ceil(h / RISE - 0.05));
  let run = (n - 1) * TREAD;
  if (run > 0 && run <= outside && p.onWay(forecourt(w, x0, x1, w.inset + run + 2 * TREAD))) outside = 0;
  let out = run > 0 && run <= outside;
  if (out) {
    h = floor - at(w.inset + run);
    if (h < 0.05) return null;
    n = Math.max(1, Math.ceil(h / RISE - 0.05));
    run = (n - 1) * TREAD;
    out = run <= outside + 0.3;
  }
  let tread = TREAD;
  if (!out && run > inside + w.inset) {
    tread = (inside + w.inset) / (n - 1);
    if (tread < 0.235) {
      // Too shallow for a proper flight: one or two high slabs, as in front of many old doors.
      n = Math.ceil(h / 0.31);
      tread = n > 1 ? Math.min(0.32, (inside + w.inset) / (n - 1)) : TREAD;
      if (n > 1 && tread < 0.2) return null;
    }
    run = (n - 1) * tread;
  }
  const z1 = out ? w.inset + run : w.inset;
  return { x0, x1, z0: z1 - run, z1, n, rise: h / n, tread, foot: floor - h };
}

/** Nobody builds a verandah towards a wall at arm's length, and in a gap that narrow one could hardly get past its steps (metres). */
const NARROW = 1.4;

/** Compose the ground floor of the main wall. */
function compose(plan, p, y, ground, high) {
  const w = p.main;
  if (!w || !plan.sound || p.style === 'shrine') return CLOSED;
  const rng = new Rng(p.seed, 'front');
  const floor = y[0];
  const H = y[1] - floor;
  const behind = depthBehind(plan, w);
  // A street edge within reach leaves no room for steps in front of the house; behind the houses there are only yards.
  const street = w.kind === 'front' ? Math.min(w.dist - 3.4, w.clear - 2.2, 1.6) : Math.min(w.clear - 1.4, 1.2);
  let kind = p.look.ground === 'verandah' && w.clear < NARROW ? 'plain' : p.look.ground;

  if (kind === 'verandah' && H >= 2.4) {
    const [lo, hi] = DEPTHS[p.style] ?? [1.1, 1.6];
    const depth = Math.min(rng.range(lo, hi), behind * 0.36);
    const span = depth >= 0.95 ? openSpan(plan, w, depth + 0.4) : null;
    const pier = rng.range(0.13, 0.24);
    if (span && span[1] - span[0] - 2 * pier >= 2) {
      let x0 = span[0] + pier;
      let x1 = span[1] - pier;
      const [near, far] = BAYS[p.style] ?? [2.6, 3.3];
      const pitch = rng.range(near, far);
      if (x1 - x0 > 9 && rng.chance(0.45)) {
        // A wide front has its verandah in the middle.
        const part = Math.max(5.5, (x1 - x0) * rng.range(0.45, 0.75));
        const mid = (x0 + x1) / 2 + rng.range(-0.1, 0.1) * (x1 - x0 - part);
        x0 = mid - part / 2;
        x1 = mid + part / 2;
      }
      const count = Math.max(1, Math.round((x1 - x0) / pitch));
      const arched = p.look.arch !== null && H > 3;
      const thick = arched ? rng.range(0.15, 0.2) : rng.range(0.1, 0.15);
      const half = arched ? thick : { timber: 0.055, round: 0.11, fat: thick + 0.07 }[p.look.post] ?? thick;
      const posts = [];
      const bays = [];
      let from = x0;
      for (let i = 1; i <= count; i++) {
        const at = x0 + ((x1 - x0) * i) / count;
        bays.push([from, i === count ? x1 : at - half]);
        if (i < count) posts.push(at);
        from = at + half;
      }
      const closure = p.style === 'sahi_house' ? 'open' : p.style === 'rcc_house' ? rng.weighted([['open', 34], ['low', 32], ['grille', 34]]) : rng.weighted([['open', 7], ['low', 3]]);
      const entry = count > 2 && rng.chance(0.6) ? count >> 1 : rng.int(0, count - 1);
      const [b0, b1] = bays[entry];
      const width = Math.min(b1 - b0 - 0.1, closure === 'open' ? rng.range(1, 1.5) : 1.1);
      const mid = (b0 + b1) / 2;
      const steps = flight(plan, p, w, ground, mid - width / 2, mid + width / 2, floor, depth - 0.45, street);
      const head = floor + H - (p.roof === 'terrace' || y.length > 2 ? 0.32 : 0.16);
      if (steps && head - floor > 2.05) {
        return { ...CLOSED, kind: 'verandah', notch: { x0, x1, depth, head }, closure, posts, half, bays, entry, steps };
      }
    }
    kind = 'plain';
  }

  if (kind === 'shops') {
    // Deep enough for somebody between the counter and the shelves, unless that would cost the front a shop.
    const most = Math.max(behind * 0.42, Math.min(behind - 0.9, 1.8));
    const tries = [rng.range(1.72, 2.1), 1.45, 1.1].map((d) => Math.min(d, most)).map((d) => ({ depth: d, span: openSpan(plan, w, Math.max(0.5, d) + 0.25) }));
    const wide = ({ span: q }) => (q ? q[1] - q[0] : 0);
    const { depth, span } = tries.find((q) => wide(q) >= 0.93 * wide(tries[2]));
    const pier = rng.range(0.18, 0.28);
    if (span && span[1] - span[0] > 1.5 && H > 2.35) {
      let x0 = span[0] + pier;
      let x1 = span[1] - pier;
      const shops = [];
      const stair = x1 - x0 > 4.4 && p.levels > 1 && rng.chance(0.84) ? (rng.chance(0.5) ? -1 : 1) : 0;
      if (stair < 0) {
        shops.push({ x0, x1: x0 + 0.95, kind: 'stair', trade: '' });
        x0 += 0.95 + pier;
      } else if (stair > 0) {
        shops.push({ x0: x1 - 0.95, x1, kind: 'stair', trade: '' });
        x1 -= 0.95 + pier;
      }
      const count = Math.max(1, Math.round((x1 - x0) / rng.range(2.5, 3.3)));
      const width = (x1 - x0 - (count - 1) * pier) / count;
      const head = floor + Math.min(H - 0.55, 2.75);
      // Next door sells something else, in this house or in the next, and no board says what another one near it does.
      const cards = dealShops(rng, p.deal, Array.from({ length: count }, (_, i) => {
        const from = x0 + i * (width + pier);
        return spanOf(p.deal, w.L, i ? from - pier / 2 : 0, i < count - 1 ? from + width + pier / 2 : w.L);
      }));
      for (let i = 0; i < count; i++) {
        const from = x0 + i * (width + pier);
        let kind = depth > 0.9 && width > 1.3 ? rng.weighted([['open', p.grand ? 74 : 68], ['half', 9], ['shut', p.grand ? 17 : 23]]) : 'shut';
        if (kind === 'open' && width >= 1.4 && depth < LEAST_ROOM) kind = 'half';
        shops.push({ x0: from, x1: from + width, kind, ...cards[i], drop: rng.range(1, 1.85), seat: kind === 'open' && width >= 1.4 ? seatOf(p, i, from, width, depth) : null, lamp: kind === 'open' && new Rng(p.seed, 'lamp', i).chance(1 / 6) });
      }
      shops.sort((a, b) => a.x0 - b.x0);
      const apron = furnish(plan, p, w, ground, shops, floor, head);
      return { ...CLOSED, kind: 'shops', notch: { x0: shops[0].x0, x1: shops[shops.length - 1].x1, depth, head }, shops, apron };
    }
    kind = 'plain';
  }

  if (kind === 'lobby') {
    const width = Math.max(2.2, Math.min(4.6, w.L * 0.34));
    const depth = Math.min(rng.range(1, 1.6), behind * 0.25);
    const span = openSpan(plan, w, depth + 0.4);
    if (span && span[1] - span[0] > width + 0.8 && depth > 0.6) {
      const mid = Math.max(span[0] + width / 2 + 0.4, Math.min(span[1] - width / 2 - 0.4, w.L * (w.L > 11 ? rng.pick([0.5, 0.5, 0.28, 0.72]) : 0.5)));
      const steps = flight(plan, p, w, ground, mid - width / 2, mid + width / 2, floor, depth - 0.35, street);
      if (steps) {
        const notch = { x0: mid - width / 2, x1: mid + width / 2, depth, head: floor + Math.min(H - 0.35, 2.9) };
        return { ...CLOSED, kind: 'lobby', notch, bays: [[notch.x0, notch.x1]], steps };
      }
    }
    kind = 'plain';
  }

  // One door in the wall.
  const wide = { sahi_house: 1, matha: 1.55, lodge: 1.35, civic: 1.4, hotel: 1.8, shed: 0.85 }[p.style] ?? rng.range(0.95, 1.2);
  const width = Math.min(wide, w.L - 0.7);
  if (width < 0.55 || H < 1.95) return CLOSED;
  const span = openSpan(plan, w, 1.5) ?? openSpan(plan, w, 0.35);
  const lo = (span?.[0] ?? 0) + 0.3 + width / 2;
  const hi = (span?.[1] ?? w.L) - 0.3 - width / 2;
  if (hi < lo) return CLOSED;
  const symmetric = p.style === 'matha' || p.style === 'lodge' || p.style === 'civic';
  const mid = lo + (hi - lo) * (symmetric ? 0.5 : rng.pick([0, 0.06, 0.32, 0.5, 0.68, 0.94, 1]));
  const x0 = mid - width / 2;
  const x1 = mid + width / 2;
  const [gx, gz] = place(w.f, mid, w.inset);
  const step = floor - ground(gx, gz);
  const deep = Math.min(1.25, behind * 0.3);
  const steps = step > 0.24 ? flight(plan, p, w, ground, x0 - 0.1, x1 + 0.1, floor, deep - 0.3, street) : null;
  const cutIn = steps && steps.z0 < 0;
  if (cutIn && !(openSpan(plan, w, 0.35 - steps.z0) && fits(plan, w, x0 - 0.25, x1 + 0.25, steps.z0 - 0.35, -0.02))) {
    // No room for steps on either side of the wall: the threshold comes down to the street and the steps are inside.
    return { ...CLOSED, kind: 'plain', door: { x0, x1, z: -0.14, sill: Math.min(floor, high[w.i] + 0.17) } };
  }
  if (!cutIn) return { ...CLOSED, kind: 'plain', steps, door: { x0, x1, z: -0.16, sill: steps || step <= 0.24 ? floor : Math.min(floor, high[w.i] + 0.17) } };
  const depth = 0.3 - steps.z0;
  const notch = { x0: x0 - 0.1, x1: x1 + 0.1, depth, head: floor + Math.min(H - 0.3, 2.35) };
  return { ...CLOSED, kind: 'plain', notch, steps, bays: [[notch.x0, notch.x1]], door: { x0, x1, z: -depth, sill: floor } };
}

/** Stair head, water tanks on their stands, now and then a shed of corrugated sheet or a hoarding: what the sky line is made of. */
function roofBoxes(plan, p, mass) {
  const w = p.main;
  if (!w) return [];
  const rng = new Rng(p.seed, 'roof');
  const near = mass.step && mass.step.from < p.levels ? mass.step.depth : 0;
  const behind = depthBehind(plan, w);
  const hoarding = hoardingOf(p, mass.top, near, (x0, x1, z0, z1) => fits(plan, w, x0, x1, z0, z1));
  const boxes = hoarding ? [hoarding] : [];
  const y = mass.top;
  const free = (x0, x1, z0, z1) => z1 <= -near - 0.12 && fits(plan, w, x0, x1, z0, z1) && !boxes.some((b) => b.kind !== 'tank' && x0 < b.x1 + 0.35 && x1 > b.x0 - 0.35 && z0 < b.z1 + 0.35 && z1 > b.z0 - 0.35);
  const search = (wx, wz, spots) => {
    for (const [sx, sz] of spots) {
      const x0 = 0.14 + (w.L - 0.28 - wx) * sx;
      const z1 = -near - 0.14 - (behind - near - 0.28 - wz) * sz;
      if (free(x0, x0 + wx, z1 - wz, z1)) return [x0, x0 + wx, z1 - wz, z1];
    }
    return null;
  };
  const flip = rng.chance(0.5) ? 0 : 1;
  if (p.stairHead) {
    const tin = p.odd === 'tower';
    const spot = search(rng.range(2, 2.6), rng.range(2.4, 3.1), [...(tin ? [[flip, 0.03], [1 - flip, 0.03], [0.5, 0.05]] : []), [flip, rng.pick([0.1, 0.4, 0.55])], [1 - flip, 0.7], [flip, 1], [flip, 0.3], [0.5, 0.9], [0.5, 0.5]])
      ?? search(1.7, 2.1, [[flip, 0.5], [1 - flip, 0.5], [0.5, 0.5], [flip, 0], [1 - flip, 1]]);
    if (spot) {
      const [x0, x1, z0, z1] = spot;
      // Its slab stays on the plot, whatever the neighbours do.
      const over = [0.2, 0.12, 0.05].find((o) => fits(plan, w, x0 - o, x1 + o, z0 - o, z1 + o)) ?? 0;
      const high = rng.range(2.25, 2.6);
      boxes.push({ kind: 'stair', x0, x1, z0, z1, y0: y, y1: y + high + (tin ? 0.7 : 0), over, tin });
    }
  }
  // Tanks need height for the pressure and stand where people see them: close to an edge, on brick, or on the stair head.
  const stair = boxes.find((b) => b.kind === 'stair');
  let left = p.tanks;
  const colour = rng.weighted([[0, 6], [1, 3], [2, 1]]);
  const tank = (x, z, r, y0, h) => boxes.push({ kind: 'tank', x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0, y1: y0 + h, colour: rng.chance(0.75) ? colour : rng.int(0, 2) });
  for (let guard = 0; left > 0 && guard < 3; guard++) {
    const r = rng.range(0.44, 0.62);
    const h = rng.range(1.15, 1.6);
    if (stair && !stair.tin && guard === 0 && rng.chance(0.42)) {
      tank(stair.x0 + r + 0.12 + rng.float() * Math.max(0, stair.x1 - stair.x0 - 2 * r - 0.24), stair.z0 + r + 0.12 + rng.float() * Math.max(0, stair.z1 - stair.z0 - 2 * r - 0.24), r, stair.y1 + 0.08, h);
      left--;
      continue;
    }
    let n = Math.min(left, rng.int(1, 3));
    let spot = null;
    for (; n > 0 && !spot; n--) spot = search((2 * r + 0.08) * n + 0.16, 2 * r + 0.2, [[1 - flip, 0.04], [flip, 0.04], [rng.float(), 0], [1 - flip, 0.4], [flip, 0.75], [1 - flip, 0.95], [0.6, 0.5], [flip, 1]]);
    if (!spot) break;
    n++;
    left -= n;
    const stand = rng.chance(0.8) ? rng.range(0.45, 1.25) : 0.12;
    boxes.push({ kind: 'stand', x0: spot[0], x1: spot[1], z0: spot[2], z1: spot[3], y0: y, y1: y + stand, m: rng.chance(0.72) ? 'brick' : 'concrete' });
    for (let i = 0; i < n; i++) tank(spot[0] + 0.08 + ((spot[1] - spot[0] - 0.16) * (i + 0.5)) / n, (spot[2] + spot[3]) / 2, r, y + stand, h);
  }
  if (p.roofShed) {
    const spot = search(rng.range(2.4, 4), rng.range(2, 2.9), [[1 - flip, 0.12], [1 - flip, 0.6], [flip, 0.1], [0.5, 0.3], [1 - flip, 1], [flip, 1]]);
    if (spot) boxes.push({ kind: 'shed', x0: spot[0], x1: spot[1], z0: spot[2], z1: spot[3], y0: y, y1: y + rng.range(2, 2.4) });
  }
  return boxes;
}

/**
 * Small things on a roof, seen above the parapet at LOD 0 and 1.
 * @typedef {{kind: 'dish' | 'line' | 'antenna' | 'stub', x: number, z: number, y: number, h: number, x1?: number, long?: boolean, seed: number}} RoofThing
 *   line: washing from x to x1, `long`: whole saris; stub: a column that waits for the next storey, with its bars
 * @returns {RoofThing[]}
 */
function roofThings(plan, p, mass) {
  const w = p.main;
  if (!w || p.roof !== 'terrace' || p.style === 'shed' || p.style === 'shrine') return [];
  const rng = new Rng(p.seed, 'things');
  const near = mass.step && mass.step.from < p.levels ? mass.step.depth : 0;
  const things = [];
  const y = mass.top;
  const open = (x0, x1, z0, z1) => fits(plan, w, x0, x1, z0, z1) && !mass.boxes.some((b) => b.x0 < x1 + 0.05 && b.x1 > x0 - 0.05 && b.z0 < z1 + 0.05 && b.z1 > z0 - 0.05);
  const add = (kind, x, z, h, more) => things.push({ kind, x, z, y, h, seed: rng.int(0, 0xffffff), ...more });
  const plain = p.look.parapet === 'plain' || p.look.parapet === 'bare';
  if (plain && p.stubs) {
    // Columns of the next storey: at both front corners, and in between on wide fronts.
    const n = Math.max(1, Math.round(w.L / 3.6));
    for (let i = 0; i <= n; i++) {
      const x = Math.min(w.L - 0.18, Math.max(0.18, (w.L * i) / n));
      if (open(x - 0.12, x + 0.12, -near - 0.32, -near - 0.06)) add('stub', x, -near - 0.18, p.parapet + 0.18 + (p.seed % 5) * 0.07);
    }
  }
  if (p.dish) {
    const spots = [0.5, w.L - 0.5];
    if (p.seed & 8) spots.reverse();
    const x = spots.find((v) => open(v - 0.3, v + 0.3, -near - 0.85, -near - 0.2));
    if (x !== undefined) add('dish', x, -near - 0.5, p.parapet + 0.4);
  }
  if (p.washing && w.L > 2.6) {
    const long = p.odd === 'cloths';
    const wide = Math.min(w.L - 0.8, rng.range(2, 5) + (long ? 2.5 : 0));
    const x = 0.4 + (w.L - 0.8 - wide) * rng.float();
    const z = [...(long ? [-0.5] : []), -0.75, -1.4, -2.6].map((v) => v - near).find((v) => open(x, x + wide, v - 0.15, v + 0.15));
    if (z !== undefined) add('line', x, z, Math.max(1.65, p.parapet + rng.range(0.75, 1)) + (long ? 0.35 : 0), { x1: x + wide, long });
  }
  if (p.antenna) {
    const x = rng.range(0.4, Math.max(0.41, w.L - 0.4));
    const z = [-1.1, -2, -3.4].map((v) => v - near).find((v) => open(x - 0.1, x + 0.1, v - 0.1, v + 0.1));
    if (z !== undefined) add('antenna', x, z, p.parapet + rng.range(1.9, 3));
  }
  return things;
}

/** What people walk in at, along the main wall, as stretches in its frame. */
function entrances({ kind, shops, steps, door, notch, bays, entry }) {
  if (kind === 'shops') return shops;
  const at = kind === 'verandah' ? (steps ?? { x0: bays[entry][0], x1: bays[entry][1] }) : (notch ?? steps ?? door);
  return at ? [{ x0: at.x0, x1: at.x1, kind: 'stair', trade: '' }] : [];
}

/**
 * A row of houses as one body, for those who ask for its walls and doors: the lowest wall and the highest parapet along the
 * street, and every entrance.
 * @returns {Mass & {row: Array<{building: any, plan: any, p: any, mass: Mass}>}}
 */
function rowOf(p, terrain) {
  const row = p.row.map((q) => ({ ...q, mass: massOf(q.building, q.plan, q.p, terrain) }));
  const { f, L } = p.main;
  const along = (x, z) => (x - f.ox) * f.ux + (z - f.oz) * f.uz;
  const out = (x, z) => Math.abs((x - f.ox) * f.nx + (z - f.oz) * f.nz);
  const shops = [];
  let front = row.filter(({ p: { main: w } }) => w && out(w.f.ox, w.f.oz) < 0.3 && out(w.f.ox + w.f.ux * w.L, w.f.oz + w.f.uz * w.L) < 0.3 && w.f.nx * f.nx + w.f.nz * f.nz > 0.9);
  if (front.length === 0) front = row;
  for (const { p: { main: w }, mass } of front) {
    if (!w) continue;
    const x0 = along(w.f.ox, w.f.oz);
    for (const q of entrances(mass.front)) if (x0 + q.x0 > -0.5 && x0 + q.x1 < L + 0.5) shops.push({ ...q, x0: x0 + q.x0, x1: x0 + q.x1 });
  }
  const wall = Math.min(...front.map(({ mass: m }) => (m.step ? m.y[m.step.from] : m.top)));
  const flat = front.every(({ p: q, mass: m }) => q.roof === 'terrace' && m.step?.cover !== 'tile');
  const first = front[0].mass;
  return {
    ...first, row, y: [Math.min(...front.map(({ mass: m }) => m.y[0])), wall], top: wall, crown: Math.max(...row.map(({ mass: m }) => m.crown)),
    front: { ...CLOSED, kind: 'shops', shops }, step: flat ? null : { from: 1, depth: 0, ring: [], walls: [], cover: 'tile' }, boxes: [], things: [], flight: null, shrine: null,
  };
}

const FLIGHT = { rise: 0.187, tread: 0.255, landing: 1.05, width: 0.92 };

/**
 * Now and then the upper floor has a way in of its own: a flight of masonry steps along a side wall, closed by a small gate.
 * It stands on the open ground beside the house, never on a street or path.
 * @returns {{wall: number, x0: number, x1: number, dir: 1 | -1, width: number, run: number, n: number, rise: number, tread: number, foot: number, top: number} | null}
 *   in the frame of that wall; it climbs towards larger x with dir 1
 */
function sideFlight(plan, p, mass) {
  if (!p.outsideStair || p.levels < 2 || mass.step?.from === 1) return null;
  const rng = new Rng(p.seed, 'flight');
  const order = plan.walls.filter((w) => w !== p.main && w.kind === 'open' && w.clear > 2.7 && w.inset > 0).sort((a, b) => b.L - a.L);
  for (const w of order) {
    const foot = mass.high[w.i];
    if (foot - mass.low[w.i] > 0.2) continue;
    const n = Math.ceil((mass.y[1] - foot) / FLIGHT.rise);
    const run = (n - 1) * FLIGHT.tread;
    const long = run + FLIGHT.landing;
    if (w.L < long + 0.5) continue;
    const dir = rng.chance(0.5) ? 1 : -1;
    const x0 = 0.25 + (w.L - long - 0.5) * rng.float();
    const x1 = x0 + long;
    if (roomOutside(plan, w, x0 - 0.5, x1 + 0.5) < 1.6 || p.onWay(forecourt(w, x0, x1, w.inset + FLIGHT.width))) continue;
    const blocked = [x0, x0 + long / 2, x1].some((x) => {
      const [px, pz] = place(w.f, x, w.inset + FLIGHT.width);
      const kerb = p.toKerb(px, pz);
      return kerb !== null && kerb.gap < 1.4;
    });
    if (!blocked) return { wall: w.i, x0, x1, dir, width: FLIGHT.width, run, n, rise: (mass.y[1] - foot) / n, tread: FLIGHT.tread, foot, top: mass.y[1] };
  }
  return null;
}

/** @returns {Mass} with `row` for a long outline, see rowOf() */
export function massOf(building, plan, p, terrain) {
  if (p.row) return rowOf(p, terrain);
  const ground = (x, z) => {
    const h = terrain?.heightAt(x, z);
    return Number.isFinite(h) ? h : 0;
  };
  // Ground along every wall. Long walls are sampled in between, so that nothing floats over a dip.
  const n = plan.ring.length;
  const low = new Array(n);
  const high = new Array(n);
  let lowest = Infinity;
  let highest = -Infinity;
  const corner = plan.ring.map(([x, z]) => ground(x, z));
  for (let i = 0; i < n; i++) {
    const a = plan.ring[i];
    const b = plan.ring[(i + 1) % n];
    let lo = Math.min(corner[i], corner[(i + 1) % n]);
    let hi = Math.max(corner[i], corner[(i + 1) % n]);
    const pieces = Math.min(12, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
    for (let k = 1; k <= pieces; k++) {
      const t = k / (pieces + 1);
      const g = ground(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      if (g < lo) lo = g;
      if (g > hi) hi = g;
    }
    low[i] = lo;
    high[i] = hi;
    if (lo < lowest) lowest = lo;
    if (hi > highest) highest = hi;
  }
  const floor = (p.main ? high[p.main.i] : highest) + p.plinth;
  const y = [floor];
  for (let k = 0; k < p.levels; k++) y.push(y[k] + (k === 0 ? p.first : p.upper));
  if (p.height !== null && p.src.height) {
    // A mapped height counts from the ground in front of the house to the highest edge.
    const top = floor - p.plinth + p.height - p.parapet;
    if (p.roof === 'terrace' && top > y[p.levels - 1] + 0.3) y[p.levels] = top;
  }
  const shrine = p.style === 'shrine' ? shrineOf(plan, p) : null;
  if (shrine) y[1] = floor + shrine.wall;
  const top = y[p.levels];
  const base = lowest - FOOTING;
  const front = compose(plan, p, y, ground, high);

  const crown = shrine ? top + shrine.spire + shrine.finial : top + p.cap;
  const mass = { base, y, top, crown, low, high, front, step: null, boxes: [], things: [], flight: null, shrine };
  if (p.main && plan.sound) {
    const rng = new Rng(p.seed, 'step');
    if (p.style === 'sahi_house' && front.kind === 'verandah' && p.levels > 1 && front.notch.x1 - front.notch.x0 > p.main.L * 0.7 && rng.chance(0.6)) {
      // The pinda has its own low roof and the upper storey stands behind it.
      const cut = cutBody(plan, p.main, front.notch.depth, true);
      if (cut) mass.step = { from: 1, depth: front.notch.depth, ring: cut.ring, walls: cut.walls, cover: 'tile' };
    } else if (p.setback) {
      const depth = Math.min(rng.range(2.2, 4.2), depthBehind(plan, p.main) * 0.5);
      const cut = cutBody(plan, p.main, depth, true);
      if (cut) mass.step = { from: p.levels - 1, depth, ring: cut.ring, walls: cut.walls, cover: 'terrace' };
    }
  }
  if (plan.sound && p.roof === 'terrace') {
    mass.boxes = roofBoxes(plan, p, mass);
    mass.things = roofThings(plan, p, mass);
  }
  if (plan.sound) mass.flight = sideFlight(plan, p, mass);
  return mass;
}

/** Everything a person can bump into, step onto or walk up. */
export function collidersOf(building, plan, p, mass, seats = { count: 0 }) {
  if (mass.row) return mass.row.flatMap((q) => collidersOf(q.building, q.plan, q.p, q.mass, seats));
  const { front, base, y } = mass;
  const out = [];
  const body = `building:${building.id}`;
  const w = p.main;
  const at = (x, z) => place(w.f, x, z);
  const box = (x0, x1, z0, z1, y0, y1, tag) => out.push(prism([at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)], y0, y1, tag));
  const { notch, steps } = front;
  const enter = notch !== null && front.kind !== 'shops' && front.closure !== 'grille';
  if (mass.shrine) {
    out.push(prism(plan.ring, base, y[0], body));
    out.push(prism(mass.shrine.cell, y[0], mass.crown, body));
    return out;
  }
  const upTo = mass.step ? y[mass.step.from] + (mass.step.cover === 'terrace' ? p.cap : 0) : mass.crown;

  if (enter) {
    // Floor of the verandah or doorway, with the steps cut out where they are inside the outline.
    const cut = steps && steps.z0 < w.inset - 1e-6 ? [{ x0: steps.x0, x1: steps.x1, depth: -steps.z0 }] : [];
    out.push(prism(notched(plan, w, cut), base, y[0], front.kind === 'verandah' ? `verandah:${building.id}` : body));
    out.push(prism(notched(plan, w, [notch]), y[0], notch.head, body));
    out.push(prism(plan.ring, notch.head, upTo, body));
    for (const x of front.posts) {
      const z = -front.half - 0.02;
      if (p.look.post === 'round' && p.look.arch === null) {
        const [px, pz] = at(x, z);
        out.push(cylinder(px, pz, front.half, y[0], notch.head, body));
      } else box(x - front.half, x + front.half, z - front.half, z + front.half, y[0], notch.head, body);
    }
    if (front.closure === 'low') {
      front.bays.forEach(([x0, x1], i) => {
        const gaps = i === front.entry && steps ? [[x0, steps.x0], [steps.x1, x1]] : [[x0, x1]];
        for (const [a, b] of gaps) if (b - a > 0.04) box(a, b, -0.16, -0.02, y[0], y[0] + 0.85, body);
      });
    }
  } else out.push(prism(plan.ring, base, upTo, body));
  if (mass.step) out.push(prism(mass.step.ring, upTo, Math.max(mass.crown, upTo + 0.1), body));
  if (front.kind === 'shops') out.push(...shopColliders(building.id, w, front, base, y[0], seats));
  if (mass.flight) {
    // Its gate is shut, so nobody gets onto the steps: they are solid up to the railing.
    const q = mass.flight;
    const wall = plan.walls[q.wall];
    const from = (t) => (q.dir > 0 ? q.x0 + t : q.x1 - t);
    for (const [t0, t1, high] of blocksOf(q)) {
      const [a, b] = [Math.min(from(t0), from(t1)), Math.max(from(t0), from(t1))];
      out.push(prism([place(wall.f, a, wall.inset), place(wall.f, b, wall.inset), place(wall.f, b, wall.inset + q.width), place(wall.f, a, wall.inset + q.width)], base, high, `${body}#stair`));
    }
  }

  if (steps && steps.n > 1) {
    const slope = steps.rise / steps.tread;
    const tag = `steps:${building.id}`;
    if (slope < 0.92) {
      // Halfway between the nosings and the inner edges of the treads: never more than half a riser off.
      const ring = [at(steps.x0, steps.z0), at(steps.x1, steps.z0), at(steps.x1, steps.z1), at(steps.x0, steps.z1)];
      const mid = (steps.x0 + steps.x1) / 2;
      const top = steps.foot + steps.rise * steps.n;
      out.push(ramp(ring, base, at(mid, steps.z1), steps.foot + steps.rise / 2, at(mid, steps.z0), top - steps.rise / 2, tag));
    } else {
      for (let k = 1; k < steps.n; k++) box(steps.x0, steps.x1, steps.z0, steps.z1 - (k - 1) * steps.tread, base, steps.foot + steps.rise * k, tag);
    }
  } else if (steps && steps.z0 < w.inset - 1e-6) box(steps.x0, steps.x1, steps.z0, w.inset, base, y[0], body);
  return out;
}
