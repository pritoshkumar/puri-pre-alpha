// Where windows, doors, balconies and recessed galleries go, and what else the bare stretches of wall carry. Computed once
// per building and drawn in full at LOD 0 and as plain shapes at LOD 1, so both show the same facade.

import { Rng } from '../shared/rng.js';
import { wallFrame } from './pen.js';
import { fits, mitre, openSpan, roomInside, roomOutside } from './plan.js';
import { dressOf, isFree, takenOn } from './dress.js';
import { DROP } from './elements.js';
import { HEADROOM } from './massing.js';
import { closeOne, siteFloor } from './odd.js';
import { hangSigns } from './signs.js';
import { pickTrade } from './trades.js';
import { cardOf } from './words.js';

/**
 * A vertical stretch of wall that rises over storeys k0 .. k1 - 1.
 * @typedef {object} Strip
 * @property {import('./pen.js').Frame} f @property {number} L
 * @property {'front' | 'open' | 'slot' | 'party'} kind
 * @property {boolean} seen   can have openings and mouldings
 * @property {boolean} main   carries the street front (for upper storeys: the wall above or behind it)
 * @property {number} i       wall of the plan, -1 for the wall behind a terrace
 * @property {number} back    how far the strip stands behind the main wall
 * @property {number} k0 @property {number} k1
 * @property {number} y0 @property {number} y1 walls without the parapet
 * @property {[number, number] | null} rail stretch with a parapet on top
 * @property {number} mLeft @property {number} mRight  mitre factors at both ends, for mouldings
 * @property {boolean} sharp  does it end in a corner of less than some fifty degrees?
 * @property {boolean} cLeft @property {boolean} cRight does the neighbouring wall carry on the mouldings?
 * @property {Strip} left @property {Strip} right  neighbours at x = 0 and x = L
 * @property {number} inset @property {number} e0 @property {number} e1  mapped outline in front of the wall
 * @property {Array<[number, number, number]>} free  stretches from x to x that nothing stands in front of, and metres of open ground there
 * @property {boolean} partly  closed in on the whole, but with such a stretch: it can have openings there and nothing else
 * @property {{x0: number, x1: number, dir: 1 | -1, top: number} | null} flight  steps along this wall
 * @property {number} [wet]  where bathrooms stand one above the other
 * @property {Opening[]} openings @property {Zone[]} zones @property {Balcony[]} balconies @property {Shade[]} shades
 * @property {Rib[]} ribs @property {import('./dress.js').Mark[]} marks
 * @property {Array<{x: number, y: number, k: number, seed: number}>} units  outdoor machines of air conditioners: middle and lower edge
 * @property {Array<{x0: number, x1: number, y: number, z: number, k: number, seed: number, rail?: boolean, long?: number}>} lines  with washing;
 *   `rail`: it hangs over the railing of a balcony; `long`: whole saris, and how far down they may reach
 * @property {import('./signs.js').Board[]} signs  boards that belong to no shop
 * @property {boolean} [mended]  has patches of new plaster
 *
 * @typedef {{type: string, x0: number, x1: number, y0: number, y1: number, k: number, dim?: number, window?: string, open?: boolean, half?: -1 | 0 | 1,
 *   side?: -1 | 1, leaves?: boolean, flush?: boolean, louvred?: boolean, transom?: boolean, depth?: number, curtain?: number, fill?: 'hole' | 'brick' | 'cement', tarp?: import('./odd.js').Tarp, props?: number[]}} Opening
 *   doors have `open`: 'curtain' | 'stairs' when one looks in through them
 *   `window`: kind of a window that is unlike the others of the house; `half`: only the leaf on this side stands open; `side`: of the
 *   curtain or of the casement that is ajar; `leaves`: open leaves lie folded back on the wall; `flush`: nothing may stand out from the wall
 *   `fill`: a window without a frame, open or walled up, see odd.js; `props`: where poles stand in it
 * @typedef {{type: 'loggia' | 'arcade' | 'verandah', x0: number, x1: number, y0: number, y1: number, depth: number, k: number, posts: number[],
 *   half: number, bays: Array<[number, number]>, back: Opening[]}} Zone
 * @typedef {{x0: number, x1: number, y: number, depth: number, k: number}} Balcony
 * @typedef {{x0: number, x1: number, y: number, depth: number, k: number, hood?: boolean, porch?: boolean}} Shade
 * @typedef {{kind: 'column' | 'fin' | 'band' | 'panel', x0: number, x1: number, y0: number, y1: number, d: number}} Rib
 *   what shows of the frame of a building; d: how far it stands out
 */

/** Walls of the building as strips: up to the set-back storeys, and those storeys on their own outline. */
export function stripsOf(plan, p, mass) {
  const strips = [];
  const { step, y } = mass;
  const group = (ring, source, k0, k1, y0, y1, back) => {
    const n = ring.length;
    const first = strips.length;
    for (let i = 0; i < n; i++) {
      const wall = source[i] < 0 ? null : plan.walls[source[i]];
      const f = wall && k0 === 0 ? wall.f : wallFrame(ring[i], ring[(i + 1) % n]);
      const L = Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1]);
      const cut = source[i] < 0;
      const kind = cut ? p.main.kind : wall.kind;
      const seen = plan.sound && (kind === 'front' || kind === 'open');
      const free = [];
      if (wall && plan.sound) {
        for (const { a, b, clear } of wall.open) {
          const [p0, p1] = [a, b].map((v) => (v[0] - f.ox) * f.ux + (v[1] - f.oz) * f.uz);
          const [x0, x1] = [Math.max(0, Math.min(p0, p1)), Math.min(L, Math.max(p0, p1))];
          if (x1 - x0 > 1.3) free.push([x0, x1, clear]);
        }
      }
      strips.push({
        free, partly: !seen && free.length > 0, flight: mass.flight && wall && k0 === 0 && mass.flight.wall === wall.i ? mass.flight : null,
        f, L, kind, seen, main: cut || (wall === p.main && k0 === 0), i: source[i], back: cut ? back : 0,
        clear: cut ? p.main.clear + back : wall.clear, dist: cut ? p.main.dist + back : wall.dist,
        k0, k1, y0, y1, rail: p.parapet > 0 ? [0, L] : null, mLeft: 0, mRight: 0, cLeft: false, cRight: false,
        inset: cut ? 0 : wall.inset, e0: cut || k0 > 0 ? 0 : wall.e0, e1: cut || k0 > 0 ? L : wall.e1,
        openings: [], zones: [], balconies: [], shades: [], ribs: [], marks: [], units: [], lines: [], signs: [],
      });
    }
    for (let i = 0; i < n; i++) {
      const s = strips[first + i];
      const left = strips[first + ((i + 1) % n)];
      const right = strips[first + ((i + n - 1) % n)];
      s.left = left;
      s.right = right;
      s.cLeft = s.seen && left.seen;
      s.cRight = s.seen && right.seen;
      const [ml, mr] = [mitre(ring, (i + 1) % n), mitre(ring, i)];
      s.mLeft = s.cLeft ? ml : 0;
      s.mRight = s.cRight ? mr : 0;
      s.sharp = Math.max(ml, mr) > SHARP;
    }
  };
  const all = plan.walls.map((w) => w.i);
  group(plan.body, all, 0, step ? step.from : p.levels, mass.base, step ? y[step.from] : mass.top, 0);
  if (step) {
    group(step.ring, step.walls, step.from, p.levels, y[step.from], mass.top, step.depth);
    const { lz } = p.main;
    const n = plan.body.length;
    for (let i = 0; i < n; i++) {
      const s = strips[i];
      if (step.cover !== 'terrace' || !s.rail) {
        s.rail = null;
        continue;
      }
      // Only the terrace in front of the upper storeys has a parapet; behind it the wall goes on.
      const right = lz[i] + step.depth;
      const left = lz[(i + 1) % n] + step.depth;
      if (left <= 0 && right <= 0) s.rail = null;
      else if (left < 0) s.rail = [(s.L * -left) / (right - left), s.L];
      else if (right < 0) s.rail = [0, (s.L * left) / (left - right)];
    }
  }
  return strips;
}

/** tan(turn / 2) at corners of less than some fifty degrees. */
const SHARP = 2.1;

/** Metres of building behind x0..x1 of a wall. */
function behind(plan, s, x0, x1) {
  const wall = plan.walls[s.i];
  const at = (s.f.ox - wall.f.ox) * wall.f.ux + (s.f.oz - wall.f.oz) * wall.f.uz;
  return roomInside(plan, wall, x0 + at, x1 + at);
}

/** Height of window sills and window heads above the floor, and how deep the windows sit in the wall. Assumptions. */
const SILL = { sahi_house: 0.8, matha: 0.62, lodge: 0.62, hotel: 0.72 };
const HEAD = { sahi_house: 1.95, matha: 2.3, lodge: 2.3 };
const CURTAINS = [0xe8d9b8, 0xb8574c, 0x7f9ec2, 0xd8b25c, 0xe6e2da, 0x8fae86, 0xc98a9a, 0x5f7f9a];
/** What a window is replaced with when its frame has rotted, by what the others are. */
const LATER = { grille: ['sliding', 'leaves'], sliding: ['grille', 'leaves'], leaves: ['grille', 'sliding'], bars: ['leaves', 'grille'] };
const DEEP = { sahi_house: 0.2, matha: 0.3, lodge: 0.27, civic: 0.22, hotel: 0.2, shed: 0.08 };
/** Fixed light above a window. */
export const FAN = 0.36;
/** Frame of a building as it shows on its front: columns, bands, fins between the windows, a painted panel. */
const BONES = {
  sahi_house: [['none', 5], ['bands', 2]], matha: [['none', 2], ['columns', 3]], lodge: [['none', 2], ['columns', 3], ['bands', 1]],
  hotel: [['none', 2], ['columns', 1.4], ['fins', 3], ['panel', 2], ['bands', 1]], civic: [['columns', 3], ['bands', 2], ['fins', 1.5], ['none', 1]],
  shop_house: [['none', 2.4], ['columns', 2.4], ['bands', 2], ['fins', 1.4], ['panel', 2]], rcc_house: [['none', 2.6], ['columns', 2.4], ['bands', 2], ['fins', 1], ['panel', 2.2]],
};

/** Centres of equal bays between the ends of a wall. */
function baysOf(x0, x1, module) {
  const n = Math.max(1, Math.floor((x1 - x0) / module + 0.35));
  const pitch = (x1 - x0) / n;
  return { pitch, at: Array.from({ length: n }, (_, i) => x0 + (i + 0.5) * pitch) };
}

/**
 * Fill the strips with openings, and what is left of them with the marks of use and weather.
 * @param {boolean} [dressed] false: without those marks, for views from afar
 * @returns {Strip[]}
 */
export function layoutOf(plan, p, mass, dressed = true) {
  const strips = stripsOf(plan, p, mass);
  if (!plan.sound || p.style === 'shrine') return strips;
  fill(strips, plan, p, mass);
  const card = hangSigns(strips, p, mass);
  // Words for an advertisement painted on a wall: those of a sign that was not hung, or of a shop that is not there.
  if (dressed) dressOf(strips, plan, p, mass, card ?? (mass.front.kind === 'shops' || !p.main ? null : cardOf(p.deal, p.main.L)));
  return strips;
}

/** Metres of open ground in front of x0..x1 of a wall. */
export function clearAt(s, x0, x1) {
  let best = s.seen ? s.clear : 0;
  for (const [a, b, clear] of s.free) if (a <= x0 && b >= x1 && clear > best) best = clear;
  return best;
}

function fill(strips, plan, p, mass) {
  const { y, front } = mass;
  const { look, style, grand } = p;
  const rng = new Rng(p.seed, 'layout');
  const bones = new Rng(p.seed, 'bones');
  const old = style === 'matha' || style === 'lodge';
  const sill = SILL[style] ?? 0.88;
  const reach = HEAD[style] ?? 2.12;
  const deep = Math.min(DEEP[style] ?? 0.17, plan.short * 0.1);
  const curtain = rng.pick(CURTAINS);
  const shadeDepth = rng.range(0.38, 0.54);
  const spread = rng.float();
  const mirror = bones.chance(0.5);
  const module = look.module * bones.range(0.88, 1.14);
  const frame = bones.weighted(BONES[style] ?? [['none', 1]]);
  /** Staircase behind openwork blocks at one end of the upper floors. */
  const stairs = p.levels > 1 && BONES[style] && style !== 'sahi_house' && look.upper !== 'ribbon' && bones.chance(old ? 0.2 : 0.42) ? bones.pick(['grid', 'cross', 'fins', 'bricks']) : null;
  /** Sides get small sunshades even where the front has something better. */
  const quietShades = !old && style !== 'shed' && bones.chance(style === 'sahi_house' ? 0.55 : 0.88);
  const baths = ['rcc_house', 'shop_house', 'hotel', 'lodge'].includes(style);
  const odd = p.odd ? new Rng(p.seed, 'odd one') : null;
  /** The storey that is still being built, if there is one. */
  const site = p.odd === 'site' ? p.levels - 1 : -1;

  const windowAt = (cx, width, k, from, H, { quiet = false, tall = look.tall, ...extra } = {}) => {
    const fan = look.fan && !quiet && H - 0.42 > reach + 0.28 ? FAN : 0;
    const y1 = from + Math.min(reach + fan + (look.head && !quiet ? 0.2 : 0), H - 0.42);
    return {
      type: 'window', x0: cx - width / 2, x1: cx + width / 2, y0: from + Math.min(Math.max(0.12, sill - tall), H * 0.4), y1, k, fan, head: quiet ? null : look.head, quiet,
      depth: quiet ? Math.min(deep, 0.12) : deep, open: false, half: 0, leaves: false, louvred: rng.chance(0.25), curtain: 0, ...extra,
    };
  };

  strips.forEach((s) => {
    if (!(s.seen || s.partly) || s.L < 0.95) return;
    const ground = s.i >= 0 ? mass.high[s.i] : -Infinity;
    const street = s.kind === 'front';
    const quiet = !s.main && !street;
    const edge = Math.min(0.42, s.L * 0.12);
    const { pitch, at } = baysOf(edge, s.L - edge, quiet ? module * 1.2 : module);
    const full = Math.min(look.wide, pitch - 0.42);
    // One bay of a side wall belongs to the bathrooms: small vents, one above the other, beside a waste pipe.
    const wet = quiet && baths && at.length > 1 && rng.chance(0.62) ? rng.int(0, at.length - 1) : -1;

    for (let k = s.k0; k < s.k1; k++) {
      const from = y[k];
      const H = y[k + 1] - from;
      if (H < 1.6) continue;
      if (k === 0 && s.main) {
        streetFloor(s, from, H, pitch, full);
        continue;
      }
      // Never a window that looks into the ground behind the house.
      if (k === 0 && from + sill < ground + 0.45) continue;
      if (k === site && !quiet) {
        siteFloor(s, k, from, H, p.seed, odd, s.i >= 0 ? behind(plan, s, 0.1, s.L - 0.1) : 2);
        continue;
      }
      if (s.main && full > 0.5) {
        upperFloor(s, k, from, H, at, pitch, full);
        continue;
      }
      if (k === 0 && street && look.ground === 'shops' && s.L > 2.4 && sideShops(s, from, H)) continue;
      if (!quiet) {
        if (full > 0.5) windows(s, k, from, H, at, pitch, full);
        continue;
      }
      const way = s.flight && k === 1 ? (s.flight.dir > 0 ? s.flight.x1 : s.flight.x0) - s.flight.dir * 0.52 : null;
      if (way !== null) s.openings.push({ type: 'door', x0: way - 0.42, x1: way + 0.42, y0: from + 0.02, y1: from + Math.min(2.05, H - 0.35), k, depth: 0.13, quiet });
      at.forEach((cx, i) => {
        const skip = rng.float();
        const narrow = rng.chance(0.14);
        const small = clearAt(s, cx - 0.7, cx + 0.7);
        if (small < 0.95 || (i !== wet && skip < (small < 1.7 ? 0.45 : small > 3 ? 0.1 : 0.2))) return;
        const vent = i === wet || narrow || full < 0.5;
        const w = vent ? Math.min(0.55, pitch - 0.35) : small < 1.7 ? Math.min(0.75, full) : Math.min(1.05, full);
        // Behind the steps and at the door they lead to there is no place for windows.
        if (s.flight && k === 0 && cx + w / 2 + 0.1 > s.flight.x0 && cx - w / 2 - 0.1 < s.flight.x1) return;
        if (way !== null && Math.abs(cx - way) < w / 2 + 0.75) return;
        if (vent) {
          if (w > 0.3) s.openings.push({ type: 'vent', x0: cx - w / 2, x1: cx + w / 2, y0: from + 1.75, y1: from + Math.min(2.2, H - 0.35), k });
        } else s.openings.push(windowAt(cx, w, k, from, H, k === site ? { quiet, fill: 'hole' } : { quiet }));
      });
    }
    // Beside spikes and notches of the outline there is wall, but no room behind it.
    const checked = s.i >= 0 && (s.sharp || !s.main);
    const room = (o) => !checked || (o.type !== 'window' && o.type !== 'vent') || behind(plan, s, o.x0, o.x1) > 0.7;
    s.openings = s.openings.filter(room);
    if (wet >= 0 && s.openings.some((o) => o.type === 'vent')) s.wet = at[wet] + (at[wet] > s.L / 2 ? -1 : 1) * 0.42;
    if (quiet && !s.partly && s.openings.length === 0 && s.L > 3.2 && s.clear > 2.4 && full > 0.5 && !s.flight) {
      // A broad wall beside open ground does not stay blank.
      const k = s.k1 - 1;
      const H = y[k + 1] - y[k];
      if (H > 1.6 && y[k] + sill > ground + 0.45) s.openings.push(...[windowAt(at[at.length >> 1], Math.min(1.05, full), k, y[k], H, { quiet })].filter(room));
    }
    if (!quiet || quietShades) shadesOf(s, quiet && (look.shades === 'none' || look.shades === 'border' || look.shades === 'frame') ? 'each' : look.shades);
    if (!quiet && site < 0) skeleton(s, at, pitch);
  });
  const lived = new Rng(p.seed, 'lived');
  for (const s of strips) if (s.seen || s.partly) {
    inhabit(s);
    if (s.L > 1.5) equip(s);
  }
  // Fronts that open onto galleries have no such window; there the plaster was mended instead.
  if ((p.odd === 'walled' || p.odd === 'sheet') && !closeOne(strips, p.odd, odd)) for (const s of strips) s.mended = s.main;

  // On a winter morning many a front door stands open: a curtain hangs in it, or one sees the stairs of a shop-house.
  const doors = new Rng(p.seed, 'doors');
  for (const s of strips) for (const o of [...s.openings, ...s.zones.flatMap((z) => z.back)]) {
    if (o.type !== 'door' || o.k > 0 || o.glazed) continue;
    o.side = doors.chance(0.5) ? 1 : -1;
    if (o.stair) {
      // Behind a lattice gate, which leaves no more than a gap that is too narrow for people.
      if (doors.chance(0.55)) Object.assign(o, { open: 'stairs', depth: front.notch.depth, ajar: doors.chance(0.4) ? doors.range(0.2, 0.38) : 0 });
    } else if (style !== 'matha' && style !== 'civic' && doors.chance(0.3)) Object.assign(o, { open: 'curtain', curtain: doors.pick(CURTAINS) });
  }

  /** Can the open leaves of a window lie on the wall beside it? `beside`: what else is there, from `lo` to `hi`. */
  function folds(o, beside, lo, hi) {
    const room = (q, side) => (q === o ? o.half !== -side : q.leaves && q.half !== -side) ? (q.x1 - q.x0) / 2 + 0.05 : 0;
    const [x0, x1] = [o.x0 - room(o, -1), o.x1 + room(o, 1)];
    if (x0 < lo + 0.03 || x1 > hi - 0.03) return false;
    return !beside.some((q) => q !== o && q.y0 < o.y1 && q.y1 > o.y0 && q.x0 - room(q, -1) < x1 && q.x1 + room(q, 1) > x0);
  }

  /** People live behind these windows: leaves stand open, half open or shut, never alike side by side, and one of a row is newer. */
  function inhabit(s) {
    const walls = [{ list: s.openings, beside: [...s.openings, ...s.zones, ...s.ribs.filter((q) => q.kind !== 'panel')], lo: 0, hi: s.L }];
    for (const z of s.zones) walls.push({ list: z.back, beside: z.back, lo: z.x0, hi: z.x1, inside: true });
    for (const { list, beside, lo, hi, inside } of walls) for (let k = s.k0; k < s.k1; k++) {
      const row = list.filter((o) => o.k === k && o.type === 'window' && !o.fill).sort((a, b) => a.x0 - b.x0);
      if (row.length > 2 && look.window in LATER && lived.chance(old ? 0.3 : 0.55)) {
        const o = lived.pick(row);
        if (!o.head) o.window = lived.pick(LATER[look.window]);
      }
      let before = -1;
      for (const o of row) {
        let state = lived.weighted([[0, 4], [1, 3.4], [2, 3]]);
        if (state === before) state = (state + lived.int(1, 2)) % 3;
        before = state;
        o.open = state > 0;
        o.side = lived.chance(0.5) ? 1 : -1;
        o.half = state === 2 ? o.side : 0;
        if (lived.chance(o.quiet ? 0.3 : 0.55)) o.curtain = lived.chance(0.5) ? curtain : lived.pick(CURTAINS);
        o.flush = !inside && k === 0 && s.k0 === 0 && s.inset < 0.05;
        const kind = o.window ?? look.window;
        o.leaves = o.open && !o.quiet && !o.flush && (kind === 'bars' || kind === 'leaves') && folds(o, beside, lo, hi);
      }
    }
  }

  /** Air conditioners below windows or on sunshades, washing on balconies and on lines below the windows. */
  function equip(s) {
    const ground = s.i >= 0 && s.k0 === 0 ? mass.high[s.i] : -Infinity;
    const street = s.main || s.kind === 'front';
    const homes = ['rcc_house', 'shop_house', 'sahi_house', 'lodge'].includes(style);
    const spots = [];
    if (style !== 'shed' && style !== 'sahi_house' && style !== 'matha') {
      for (const o of s.openings) if (o.k > 0 && o.type === 'window' && !o.fill) spots.push([(o.x0 + o.x1) / 2, o.y0 - 0.72, o.k]);
      for (const q of s.shades) if (q.k > 0 && q.depth > 0.4 && !q.hood && !q.porch) spots.push([(q.x0 + q.x1) / 2, q.y + 0.1, q.k]);
      const least = street && p.levels > 1 && lived.chance(0.6) ? 1 : 0;
      let left = Math.max(least, Math.round(spots.length * (style === 'hotel' ? 0.32 : 0.11) * lived.range(0.2, 1.6)));
      for (let guard = 0; left > 0 && spots.length && guard < 24; guard++) {
        const [x, y, k] = spots.splice(lived.int(0, spots.length - 1), 1)[0];
        if (x < 0.5 || x > s.L - 0.5 || y < mass.y[k] + 0.02 || y < ground + HEADROOM || clearAt(s, x - 0.42, x + 0.42) < 1.1 || !isFree(takenOn(s), x - 0.42, x + 0.42, y - 0.05, y + 0.57)) continue;
        s.units.push({ x, y, k, seed: lived.int(0, 0xffffff) });
        left--;
      }
    }
    if (!homes) return;
    if (p.odd === 'cloths' && s.main && s.rail && look.parapet === 'plain' && s.rail[1] - s.rail[0] > 2.4) {
      // Lengths of cotton for saris, over the parapet as far down as the windows allow.
      const x0 = s.rail[0] + odd.range(0.08, 0.3) * (s.rail[1] - s.rail[0]);
      const x1 = Math.min(s.rail[1] - 0.2, x0 + odd.range(2.2, 4.6));
      const low = Math.max(s.y1 - 0.9, ...s.openings.filter((o) => o.x0 < x1 && o.x1 > x0).map((o) => o.y1 + 0.1), ...s.shades.filter((q) => q.x0 < x1 && q.x1 > x0).map((q) => q.y + 0.2), ...s.zones.filter((q) => q.x0 < x1 && q.x1 > x0).map((q) => q.y1 + 0.05));
      s.lines.push({ x0, x1, y: s.y1 + p.cap + 0.035, z: p.coping ? 0.062 : 0.014, k: s.k1, seed: odd.int(0, 0xffffff), rail: true, long: s.y1 + p.cap - low });
    } else if (street && s.rail && look.parapet === 'plain' && p.parapet > 0.6 && !grand && s.rail[1] - s.rail[0] > 2.4 && lived.chance(0.12)) {
      const x0 = s.rail[0] + lived.range(0.1, 0.5) * (s.rail[1] - s.rail[0]);
      s.lines.push({ x0, x1: Math.min(s.rail[1] - 0.2, x0 + lived.range(1, 2.4)), y: s.y1 + p.cap + 0.035, z: p.coping ? 0.062 : 0.014, k: s.k1, seed: lived.int(0, 0xffffff), rail: true });
    }
    for (const b of s.balconies) {
      const w = b.x1 - b.x0;
      if (w < 1.6 || !lived.chance(grand ? 0.24 : 0.42)) continue;
      const x0 = b.x0 + lived.range(0.12, 0.5) * w;
      const cage = look.cage && !grand && b.k + 1 < y.length;
      s.lines.push({ x0, x1: Math.min(b.x1 - 0.1, x0 + lived.range(1, 2.2)), y: b.y + (cage ? 1.7 : 0.96), z: b.depth + 0.03, k: b.k, seed: lived.int(0, 0xffffff), rail: true });
    }
    if (!lived.chance(grand ? 0.3 : street ? 0.36 : 0.26)) return;
    const windows = s.openings.filter((o) => o.k > 0 && o.type === 'window' && !o.fill);
    for (let guard = 0; guard < 4 && windows.length; guard++) {
      const o = windows.splice(lived.int(0, windows.length - 1), 1)[0];
      const w = lived.range(1.3, 2.4);
      const x0 = Math.max(0.2, Math.min(s.L - w - 0.2, (o.x0 + o.x1 - w) / 2 + lived.range(-0.4, 0.4)));
      const y1 = o.y0 - 0.13;
      if (x0 + w > s.L - 0.15 || y1 - DROP < ground + HEADROOM || clearAt(s, x0, x0 + w) < 1.6 || !isFree(takenOn(s), x0 - 0.08, x0 + w + 0.08, y1 - DROP, y1 + 0.03)) continue;
      s.lines.push({ x0, x1: x0 + w, y: y1, z: 0.36, k: o.k, seed: lived.int(0, 0xffffff) });
      return;
    }
  }

  /** Windows of one storey in the grouping of this front. */
  function windows(s, k, from, H, at, pitch, full) {
    for (const { cx, w, tall } of arrange(at, pitch, full)) s.openings.push(windowAt(cx, w, k, from, H, tall ? { tall } : {}));
  }

  /** Centres and widths of a row of windows. */
  function arrange(at, pitch, full) {
    const n = at.length;
    const room = pitch - 0.42;
    const slack = (pitch - full) / 2;
    if (look.group === 1) {
      if (n === 1) {
        const w = Math.min(full * 0.62, (pitch - 0.72) / 2);
        if (w > 0.42) return [-1, 1].map((d) => ({ cx: at[0] + d * (w / 2 + 0.14), w }));
        return [{ cx: at[0], w: Math.max(0.45, full * 0.7) }];
      }
      const d = Math.max(0, Math.min(slack - 0.15, pitch * 0.25));
      return at.map((cx, i) => ({ cx: cx + (i % 2 ? -d : i + 1 < n ? d : 0), w: full }));
    }
    if (look.group === 2) {
      const narrow = Math.max(0.48, full * 0.6);
      if (n === 1) return [{ cx: at[0] + (mirror ? -1 : 1) * Math.max(0, (pitch - narrow) / 2 - 0.12), w: narrow }];
      return at.map((cx, i) => ({ cx, w: i % 2 === (mirror ? 0 : 1) ? narrow : Math.min(room, full * 1.12) }));
    }
    if (look.group === 3) {
      if (n === 1) return room > full * 1.2 ? [{ cx: at[0], w: Math.min(room, full * 1.6) }] : [{ cx: at[0], w: full, tall: look.tall + 0.45 }];
      if (n === 2) return at.map((cx, i) => ({ cx: cx + (i ? 1 : -1) * Math.max(0, Math.min(slack - 0.12, pitch * 0.2)), w: full * 0.9 }));
      return at.map((cx, i) => ({ cx, w: Math.abs(i - (n - 1) / 2) < 0.75 ? Math.min(room, full * 1.35) : Math.max(0.5, full * 0.75) }));
    }
    return at.map((cx) => ({ cx, w: full }));
  }

  /** Upper storey of the street front. */
  function upperFloor(s, k, from, H, at, pitch, full) {
    let bays = at;
    if (stairs && at.length > 1) {
      const cx = mirror ? at[0] : at[at.length - 1];
      const w = Math.min(pitch - 0.5, 1.15);
      s.openings.push({ type: 'jaali', x0: cx - w / 2, x1: cx + w / 2, y0: from + 0.5, y1: from + Math.min(2.35, H - 0.4), k, pattern: stairs, depth: Math.min(0.2, deep + 0.04) });
      bays = mirror ? at.slice(1) : at.slice(0, -1);
    }
    if ((look.upper === 'loggia' || look.upper === 'arcade') && gallery(s, k, from, H, bays, pitch, full)) return;
    if (look.upper === 'balcony' && balcony(s, k, from, H, bays, pitch, full)) return;
    if (look.upper === 'ribbon' && s.L > 2.6) ribbon(s, k, from, H, bays, pitch);
    else windows(s, k, from, H, bays, pitch, full);
  }

  /** Ground floor of the street front, around what the massing has hollowed out. */
  function streetFloor(s, from, H, pitch, full) {
    const { notch, door, shops, kind } = front;
    const taken = [];
    if (kind === 'verandah') {
      const zone = { type: 'verandah', x0: notch.x0, x1: notch.x1, y0: from, y1: notch.head, depth: notch.depth, k: 0, posts: front.posts, half: front.half, bays: front.bays, back: [] };
      const height = notch.head - from;
      const n = front.bays.length;
      const doorBay = n > 1 && rng.chance(0.75) ? front.entry : rng.int(0, n - 1);
      const doorWidth = old ? 1.35 : style === 'sahi_house' ? 1 : 1.05;
      front.bays.forEach((_, i) => {
        const lo = i === 0 ? notch.x0 : front.posts[i - 1];
        const hi = i === n - 1 ? notch.x1 : front.posts[i];
        const mid = (lo + hi) / 2;
        const room = hi - lo;
        if (i === doorBay) {
          const beside = n === 1 && room > 3 ? (mirror ? -1 : 1) * room * 0.2 : 0;
          const w = Math.min(doorWidth, room - 0.4);
          zone.back.push({ type: 'door', x0: mid + beside - w / 2, x1: mid + beside + w / 2, y0: from, y1: from + Math.min(old ? 2.5 : 2.05, height - 0.12), k: 0, transom: height > 2.6 });
          if (n === 1 && room > 3) {
            const ww = Math.min(full, room * 0.3);
            const c = mid - beside * 1.25;
            zone.back.push(windowAt(c, ww, 0, from, height + 0.3, { head: null, depth: 0.13 }));
          }
        } else if (room > 1.1) {
          for (const { cx, w } of arrange([mid], room, Math.min(full, room - 0.6, 1.2))) zone.back.push(windowAt(cx, Math.min(w, room - 0.5), 0, from, height + 0.3, { head: null, depth: 0.13 }));
        }
      });
      s.zones.push(zone);
      taken.push([notch.x0, notch.x1]);
    } else if (kind === 'shops') {
      for (const shop of shops) {
        s.openings.push(
          shop.kind === 'stair'
            ? { type: 'door', x0: shop.x0, x1: shop.x1, y0: from, y1: from + Math.min(2.15, H - 0.5), k: 0, stair: true, transom: true, depth: 0.2 }
            : { type: 'shop', x0: shop.x0, x1: shop.x1, y0: from, y1: notch.head, k: 0, shop, depth: shop.kind === 'shut' ? 0.16 : notch.depth },
        );
        taken.push([shop.x0, shop.x1]);
      }
    } else if (kind === 'lobby') {
      s.zones.push({ type: 'loggia', x0: notch.x0, x1: notch.x1, y0: from, y1: notch.head, depth: notch.depth, k: 0, posts: [], half: 0, bays: front.bays, lobby: true,
        back: [{ type: 'door', x0: notch.x0 + 0.25, x1: notch.x1 - 0.25, y0: from, y1: notch.head - 0.25, k: 0, glazed: true, depth: 0.06 }] });
      taken.push([notch.x0, notch.x1]);
    } else if (door) {
      const head = Math.min(H - 0.3, 2.12) + from;
      if (notch) {
        s.zones.push({ type: 'loggia', x0: notch.x0, x1: notch.x1, y0: from, y1: notch.head, depth: notch.depth, k: 0, posts: [], half: 0, bays: front.bays, niche: true,
          back: [{ type: 'door', x0: door.x0, x1: door.x1, y0: from, y1: Math.min(head, notch.head - 0.06), k: 0, depth: 0.07 }] });
        taken.push([notch.x0, notch.x1]);
      } else {
        s.openings.push({ type: 'door', x0: door.x0, x1: door.x1, y0: door.sill, y1: Math.max(door.sill + 1.7, head), k: 0, depth: -door.z, entrance: true });
        taken.push([door.x0 - 0.1, door.x1 + 0.1]);
      }
    }
    // Windows in what is left on both sides.
    if (full < 0.5 || from + sill < mass.high[s.i] + 0.3) return;
    taken.sort((a, b) => a[0] - b[0]);
    let x = 0.2;
    for (const [a, b] of [...taken, [s.L - 0.2, s.L]]) {
      const room = a - x;
      const least = Math.min(full, 0.8);
      if (room > least + 0.5) {
        const { at, pitch: part } = baysOf(x + 0.1, a - 0.1, Math.min(pitch, module));
        windows(s, 0, from, H, at, part, Math.min(full, part - 0.42));
      }
      x = b;
    }
  }

  /** Recessed gallery over some or all bays. */
  function gallery(s, k, from, H, at, pitch, full) {
    const n = at.length;
    // Grouping 2 closes a bay at one end, grouping 3 the bays at both ends.
    const [a, b] = look.group === 2 && n > 1 ? (mirror ? [1, n - 1] : [0, n - 2]) : look.group === 3 && n > 2 ? [1, n - 2] : [0, n - 1];
    const depth = Math.min(old ? 1.7 : 1.25, 1.05 + spread * 0.7);
    let x0 = at[a] - pitch / 2 + 0.02;
    let x1 = at[b] + pitch / 2 - 0.02;
    if (s.back === 0) {
      const span = openSpan(plan, p.main, depth + 0.25);
      if (!span) return false;
      x0 = Math.max(x0, span[0] + 0.16);
      x1 = Math.min(x1, span[1] - 0.16);
    } else {
      const [sx, sz] = [(s.f.ox - p.main.f.ox) * p.main.f.ux + (s.f.oz - p.main.f.oz) * p.main.f.uz, -s.back];
      if (!fits(plan, p.main, sx + x0, sx + x1, sz - depth - 0.25, sz - 0.02)) return false;
    }
    if (x1 - x0 < 1.6) return false;
    const arched = look.upper === 'arcade' && look.arch !== null;
    const width = (arched ? Math.min(pitch, 2) : pitch * 1.15) * [1, 0.72, 1.1, 1.5][look.group];
    const count = Math.max(1, Math.round((x1 - x0) / Math.max(1, width)));
    const half = arched ? (look.group === 1 ? 0.12 : 0.16) : { timber: 0.055, round: 0.1, fat: 0.19 }[look.post] ?? 0.12;
    const posts = [];
    const bays = [];
    let left = x0;
    for (let i = 1; i <= count; i++) {
      const x = x0 + ((x1 - x0) * i) / count;
      bays.push([left, i === count ? x1 : x - half]);
      if (i < count) posts.push(x);
      left = x + half;
    }
    const zone = { type: arched ? 'arcade' : 'loggia', x0, x1, y0: from + 0.02, y1: from + H - (arched ? 0.3 : 0.34), depth, k, posts, half, bays, back: [], rail: true };
    const height = zone.y1 - zone.y0;
    const doorBay = rng.int(0, count - 1);
    bays.forEach(([p0, p1], i) => {
      const mid = (p0 + p1) / 2;
      if (i === doorBay || rng.chance(0.18)) zone.back.push({ type: 'door', x0: mid - 0.48, x1: mid + 0.48, y0: from + 0.04, y1: from + Math.min(2.08, height - 0.1), k });
      else if (p1 - p0 > 1) zone.back.push(windowAt(mid, Math.min(1.1, look.wide, p1 - p0 - 0.35), k, from, height + 0.3, { head: null, depth: 0.13 }));
    });
    s.zones.push(zone);
    const rest = at.filter((_, i) => i < a || i > b);
    if (rest.length) for (const cx of rest) s.openings.push(windowAt(cx, full, k, from, H));
    return true;
  }

  /** Slabs with a railing in front of some bays; each has a door. */
  function balcony(s, k, from, H, at, pitch, full) {
    const n = at.length;
    const { group } = look;
    const room = Math.min(s.clear - 1.6, s.dist - 1.5, 1.35, roomOutside(plan, p.main, 0, p.main.L) - 0.4);
    if (room < 0.65 || from < mass.high[p.main.i] + 2.35) return false;
    const depth = Math.min(room, 0.85 + spread * 0.5);
    const left = (i) => Math.max(0.05, at[i] - pitch / 2 + 0.06);
    const right = (i) => Math.min(s.L - 0.05, at[i] + pitch / 2 - 0.06);
    // Grouping 2 changes sides from storey to storey.
    const flip = mirror !== (group === 2 && k % 2 === 0);
    const add = (x0, x1, deepness = depth) => s.balconies.push({ x0, x1, y: from, depth: deepness, k });
    const doors = new Set();
    let doorAt = null;
    if (n === 1) {
      const [a, b] = [left(0), right(0)];
      const w = Math.max(Math.min(1.3, b - a), (b - a) * [1, 0.6, 0.6, 1][group]);
      const x = w > b - a - 0.02 ? a : flip ? a : b - w;
      add(x, x + w, group === 3 ? Math.max(0.55, depth * 0.55) : depth);
      doors.add(0);
      doorAt = Math.max(x + 0.6, Math.min(x + w - 0.6, at[0]));
      const beside = flip ? b - 0.45 : a + 0.45;
      if (group !== 0 && Math.abs(beside - doorAt) > 1.15 && full > 0.6) s.openings.push(windowAt(beside, 0.62, k, from, H, { head: null }));
    } else if (group === 0 || (group === 3 && n === 2)) {
      add(left(0), right(n - 1));
      doors.add(mirror ? 0 : n - 1);
      if (group === 3) doors.add(mirror ? n - 1 : 0);
    } else if (group === 3) {
      add(left(0), right(0));
      add(left(n - 1), right(n - 1));
      doors.add(0).add(n - 1);
    } else {
      const cover = Math.max(1, Math.round(n * (0.36 + spread * 0.24)));
      const a = flip ? 0 : n - cover;
      add(left(a), right(a + cover - 1));
      doors.add(flip ? a + cover - 1 : a);
    }
    const sliding = look.window === 'sliding';
    const covered = (cx) => s.balconies.some((b) => b.k === k && b.x0 < cx - 0.4 && b.x1 > cx + 0.4);
    const rest = [];
    at.forEach((cx, i) => {
      if (doors.has(i) || (sliding && covered(cx))) {
        const w = sliding ? Math.min(1.7, pitch - 0.45) : 0.95;
        const x = doorAt ?? cx;
        s.openings.push({ type: 'door', x0: x - w / 2, x1: x + w / 2, y0: from + 0.04, y1: from + Math.min(2.1, H - 0.4), k, glazed: sliding, curtain, balcony: true, depth: Math.min(deep, 0.2) });
      } else rest.push(cx);
    });
    if (rest.length) for (const cx of rest) s.openings.push(windowAt(cx, full, k, from, H, { head: null }));
    return true;
  }

  /** Bands of glass between fins. */
  function ribbon(s, k, from, H, at, pitch) {
    at.forEach((cx, i) => {
      const w = Math.max(0.6, pitch - [0.34, 0.95, i % 2 ? 1.1 : 0.3, 0.14][look.group]);
      s.openings.push({ type: 'ribbon', x0: cx - w / 2, x1: cx + w / 2, y0: from + (look.group === 3 ? 0.55 : 0.85), y1: from + Math.min(2.45, H - 0.38), k, curtain: rng.chance(0.4) ? curtain : 0, depth: 0.18 });
    });
  }

  /** Shuttered shops round the corner, clear of what the main front has hollowed out. */
  function sideShops(s, from, H) {
    const keep = (front.notch?.depth ?? 0) + 0.45;
    const adjacentLeft = plan.walls[(s.i + 1) % plan.walls.length] === p.main;
    const adjacentRight = plan.walls[(s.i + plan.walls.length - 1) % plan.walls.length] === p.main;
    const x0 = adjacentLeft ? keep : 0.3;
    const x1 = s.L - (adjacentRight ? keep : 0.3);
    if (x1 - x0 < 1.9 || from > mass.low[s.i] + 1) return false;
    const n = Math.min(4, Math.max(1, Math.round((x1 - x0) / 3)));
    const w = (x1 - x0) / n;
    const beside = front.shops.map((q) => q.trade);
    for (let i = 0; i < n; i++) {
      const trade = bones.chance(0.7) ? pickTrade(bones, p.zone, beside) : '';
      beside.push(trade);
      s.openings.push({ type: 'shop', x0: x0 + i * w + 0.12, x1: x0 + (i + 1) * w - 0.12, y0: from, y1: from + Math.min(H - 0.55, 2.75), k: 0, depth: 0.16,
        shop: { x0: x0 + i * w + 0.12, x1: x0 + (i + 1) * w - 0.12, kind: 'shut', trade, say: null, awning: null, props: [] } });
    }
    return true;
  }

  /** What keeps sun and rain off the openings, and the shadow it throws on the wall. */
  function shadesOf(s, shades) {
    const outside = s.i < 0 || s.k0 > 0 ? Math.max(0.4, s.back - 0.6) : roomOutside(plan, plan.walls[s.i], 0, s.L) - 0.15;
    const free = s.free.length ? Math.max(...s.free.map((q) => q[2])) : 0;
    const most = Math.min((s.partly ? free : s.clear) - 0.5, outside);
    const depth = Math.min(shadeDepth, most);
    const lowest = (s.i >= 0 ? mass.high[s.i] : -Infinity) + HEADROOM;
    const under = (o) => s.balconies.some((b) => b.y > o.y1 && b.y < o.y1 + 1.1 && b.x0 < o.x1 && b.x1 > o.x0);
    if (most < 0.25) return;
    for (const o of s.openings) {
      // Whatever the windows have, the front door gets a proper slab.
      if (!o.entrance || under(o) || o.y1 + 0.08 < lowest) continue;
      s.shades.push({ x0: Math.max(0.02, o.x0 - 0.3), x1: Math.min(s.L - 0.02, o.x1 + 0.3), y: o.y1 + 0.12, depth: Math.min(most, shadeDepth + 0.35), k: 0, porch: true });
      o.dim = 0.8;
    }
    if (shades === 'none' || shades === 'border') return;
    if (shades === 'band' && !s.partly) {
      // One continuous slab over all windows of a storey.
      for (let k = s.k0; k < s.k1; k++) {
        const row = s.openings.filter((o) => o.k === k && !o.fill && (o.type === 'window' || o.type === 'ribbon') && !under(o));
        if (row.length === 0) continue;
        const y1 = Math.max(...row.map((o) => o.y1)) + 0.08;
        const x0 = Math.max(0.02, Math.min(...row.map((o) => o.x0)) - 0.22);
        const x1 = Math.min(s.L - 0.02, Math.max(...row.map((o) => o.x1)) + 0.22);
        if (y1 < lowest) continue;
        const blocked = s.zones.some((q) => q.k === k && q.x0 < x1 && q.x1 > x0) || s.openings.some((o) => o.k === k && o.y1 > y1 - 0.02 && o.x0 < x1 && o.x1 > x0) || s.shades.some((q) => Math.abs(q.y - y1) < 0.2 && q.x0 < x1 && q.x1 > x0);
        if (blocked) for (const o of row) s.shades.push({ x0: o.x0 - 0.16, x1: o.x1 + 0.16, y: y1, depth, k });
        else s.shades.push({ x0, x1, y: y1, depth, k });
        for (const o of row) o.dim = 0.82;
      }
      return;
    }
    for (const o of s.openings) {
      if (o.fill || (o.type !== 'window' && !(o.type === 'door' && o.balcony) && o.type !== 'ribbon')) continue;
      if (under(o) || o.y1 + 0.08 < lowest) continue;
      // A frame that sticks out all round would be in the way at street level; there a sunshade takes its place.
      if (shades === 'frame' && o.type === 'window' && o.y0 - 0.1 > lowest) {
        o.box = true;
        o.dim = 0.9;
      } else {
        s.shades.push({ x0: Math.max(0.02, o.x0 - 0.16), x1: Math.min(s.L - 0.02, o.x1 + 0.16), y: o.y1 + 0.08, depth, k: o.k, hood: shades === 'hood' && o.y1 - 0.3 > lowest });
        o.dim = 0.82;
      }
    }
  }

  /** Columns, bands, fins or a painted panel of the upper storeys, where the openings leave room for them. */
  function skeleton(s, at, pitch) {
    const k0 = Math.max(1, s.k0);
    if (frame === 'none' || k0 >= s.k1 || s.L < 1.8) return;
    const [y0, y1] = [y[k0], s.y1];
    const clear = (x0, x1, a, b) => !s.openings.some((o) => o.x0 - 0.1 < x1 && o.x1 + 0.1 > x0 && o.y0 < b && o.y1 > a) && !s.zones.some((q) => q.x0 < x1 && q.x1 > x0 && q.y0 < b && q.y1 > a);
    if (frame === 'columns' || frame === 'fins') {
      const fin = frame === 'fins';
      const half = fin ? 0.05 : old ? 0.14 : 0.13;
      const d = fin ? Math.min(0.3, Math.max(0.12, s.clear - 1.5)) : 0.055;
      // Older fronts have pilasters at both ends already.
      for (let i = old ? 1 : 0; i <= at.length - (old ? 1 : 0); i++) {
        const x = Math.max(half + 0.02, Math.min(s.L - half - 0.02, at[0] + (i - 0.5) * pitch));
        if (fin && s.balconies.some((b) => b.x0 < x + half && b.x1 > x - half)) continue;
        if (clear(x - half, x + half, y0, y1)) s.ribs.push({ kind: fin ? 'fin' : 'column', x0: x - half, x1: x + half, y0, y1, d });
      }
      return;
    }
    if (frame === 'bands') {
      for (let k = k0; k < s.k1; k++) {
        const row = s.openings.filter((o) => o.k === k && (o.type === 'window' || o.type === 'ribbon'));
        if (row.length === 0 || s.zones.some((q) => q.k === k)) continue;
        const [lo, hi] = [Math.min(...row.map((o) => o.y0)), Math.max(...row.map((o) => o.y1))];
        for (const [a, b] of [[lo - 0.17, lo - 0.07], [hi + 0.1, hi + 0.2]]) if (clear(0, s.L, a, b) && !s.shades.some((q) => q.y > a - 0.1 && q.y < b + 0.1)) s.ribs.push({ kind: 'band', x0: 0, x1: s.L, y0: a, y1: b, d: 0.02 });
      }
      return;
    }
    const i = mirror ? 0 : at.length - 1;
    const [x0, x1] = [Math.max(0.03, at[i] - pitch / 2 + 0.05), Math.min(s.L - 0.03, at[i] + pitch / 2 - 0.05)];
    if (at.length > 1 && !s.zones.some((q) => q.x0 < x1 && q.x1 > x0)) s.ribs.push({ kind: 'panel', x0, x1, y0: y0 + 0.02, y1, d: 0.005 });
  }
}
