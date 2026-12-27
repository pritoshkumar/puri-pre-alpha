// What stands and hangs in front of shops, and the seat behind their counter: a platform of the shop's own, crates, sacks and a
// bench on it, awnings on poles or brackets. Decided here once for all levels of detail, because poles and crates are solid.
// All of it is modelled. It keeps clear of the carriageway, of the strip where people walk and where vehicles park.

import { cylinder, prism } from '../shared/colliders.js';
import { Rng } from '../shared/rng.js';
import { place } from './pen.js';
import { roomOutside } from './plan.js';
import { TRADES } from './trades.js';

/** Nothing over the street hangs lower than this. */
export const UNDER = 2.12;
/** A platform is at most this deep, and leaves this much of the way beside the carriageway. */
const APRON = 0.8;
const WALK = 1.15;
/** What the hem of an awning takes off its height at the front edge. */
export const HEM = 0.1;

/** Awnings are plain sheets of tarpaulin and canvas that the sun has bleached: blue, green, grey, dirty white, beige, black. */
const CLOTHS = [
  [{ c: 0x44719f, kind: 'tarp' }, 5], [{ c: 0x6b8fb0, kind: 'tarp' }, 3], [{ c: 0x4a7560, kind: 'tarp' }, 3], [{ c: 0x8b8e90, kind: 'tarp' }, 3], [{ c: 0x2d2e30, kind: 'tarp' }, 3], [{ c: 0xcbc6b6, kind: 'tarp' }, 2.5],
  [{ c: 0xc6bfab, kind: 'cloth' }, 3], [{ c: 0xb09e79, kind: 'cloth' }, 3], [{ c: 0x7c8b79, kind: 'cloth' }, 1.5], [{ c: 0x98968e, kind: 'cloth' }, 2],
];
const SHEETS = [[0xffffff, 3], [0x8fb4cf, 1.4], [0xa9684f, 1.2], [0x7f9f86, 0.7]];
/** None reaches out further than this from the wall. */
const REACH = 1.6;

/** Width, depth and height of what stands in front of a shop (metres). */
const SIZES = {
  sacks: [0.95, 0.48, 0.5], crates: [0.62, 0.42, 0.56], cooler: [0.64, 0.6, 1.72], stove: [0.75, 0.55, 0.84], piles: [0.95, 0.5, 0.74], baskets: [0.9, 0.46, 0.34], bench: [1.25, 0.32, 0.45],
  stools: [0.85, 0.34, 0.44], flowers: [1, 0.5, 0.4], rolls: [0.5, 0.4, 1.25], umbrella: [0.34, 0.34, 0.9], pots: [0.95, 0.5, 0.5], rack: [0.85, 0.36, 1.45], fruit: [1.15, 0.55, 0.7],
  vegetables: [1.25, 0.58, 0.55], tins: [0.75, 0.36, 0.62], pipes: [0.4, 0.4, 1.5], shoes: [0.95, 0.5, 0.95], board: [0.55, 0.4, 0.95], chairs: [1, 0.5, 0.45], tyres: [0.68, 0.45, 0.68], scale: [0.36, 0.34, 1.15],
};

/**
 * @typedef {{x0: number, x1: number, z0: number, z1: number, y: number, h: number, kind: string, trade: string, seed: number}} Prop
 *   stands on the platform; z from the wall outwards
 * @typedef {{x0: number, x1: number, y: number, depth: number, fall: number, kind: 'tarp' | 'cloth' | 'sheet', c: number, poles: boolean, foot: number, sag: number, tilt: number}} Awning
 *   `y` at the wall, `fall` down to the middle of its front edge, whose right end hangs `tilt` higher than the left one; `foot`: ground
 *   at the poles
 * @typedef {{x0: number, x1: number, z1: number, y0: number, y1: number, m: string}} Apron
 * @typedef {{x0: number, x1: number, z0: number, z1: number, h: number, kind: 'board' | 'chest' | 'plank' | 'stool'}} Seat  behind the
 *   counter, in the frame of the wall; a board is to stand on
 */

/**
 * Metres of free ground in front of a stretch of wall.
 * @returns {{platform: number, poles: number, brackets: number}} how far a platform, poles and things on brackets may reach
 *   out from the mapped outline
 */
function room(plan, p, w, x0, x1) {
  const own = roomOutside(plan, w, x0, x1) - 0.35;
  let gap = Infinity;
  let motor = true;
  for (const x of [x0, (x0 + x1) / 2, x1]) {
    const at = p.toKerb(...place(w.f, x, w.inset));
    if (at && at.gap < gap) [gap, motor] = [at.gap, at.motor];
  }
  // Nothing known about the street: the middle of it is known, and streets are seldom wider than eight metres.
  if (gap === Infinity) gap = Number.isFinite(w.dist) ? Math.min(14, w.dist) - 4 : w.clear - 5;
  const across = w.clear >= 9.9 ? Infinity : w.clear;
  return {
    platform: w.kind === 'front' ? Math.min(APRON, gap - WALK, across - 2.8, own) : 0,
    // People keep to a strip beside the kerb, and two-wheelers stand at right angles to it.
    poles: motor ? Math.min(2.5, gap - Math.max(2.3, Math.min(6, 0.35 * gap) + 0.35), across - 3.2, own) : 0,
    brackets: Math.min(REACH, gap + 0.9, across / 2 - 0.35, own),
  };
}

/** Corners of a piece of ground in front of a wall. */
const around = (w, x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => place(w.f, x, z));

/** An old cloth, a net or some sacking in the upper part of an opening: how far it hangs down, and its colour. */
const blindOf = (rng) => ({ h: rng.range(0.6, 0.85), c: rng.pick([0x3b4a3e, 0x3f5063, 0x6b5f4c, 0x4a4a48, 0x7a7262]) });

/** The sun shines into rooms on this side at some time between morning and evening; hardly a shop there goes without an awning. */
const inSun = (f) => f.nx * 0.5 + f.nz * 0.87 > 0.25;

function awningOf(plan, p, w, ground, rng, x0, x1, y, free, eager) {
  // On Grand Road the street has stalls with roofs of their own on poles: there the awnings of the houses hang from the wall.
  const long = free.poles >= 1 && rng.chance(0.74) && !p.grand;
  const most = long ? free.poles : free.brackets;
  const sunny = inSun(w.f);
  if (most < 0.7 || !rng.chance(sunny ? 1 - (1 - eager) * 0.2 : eager)) return null;
  const depth = Math.min(most, rng.range(long || sunny ? 1.2 : 0.9, REACH));
  // No pole where people walk.
  if (long && [x0 + 0.05, x1 - 0.05].some((x) => p.onWay(around(w, x - 0.05, x + 0.05, w.inset + depth - 0.1, w.inset + depth)))) return null;
  const at = (x) => ground(...place(w.f, x, w.inset + depth));
  const foot = Math.min(at(x0), at(x1));
  const high = Math.max(at(x0), at((x0 + x1) / 2), at(x1));
  const sheet = rng.chance(long ? 0.2 : 0.3);
  let [sag, tilt] = sheet ? [0, 0] : [rng.range(0.04, 0.13) * Math.min(1.5, x1 - x0), rng.range(-0.17, 0.17)];
  const room = y - high - UNDER - HEM - 0.03;
  if (room < 0.14) return null;
  // What hangs over people's heads stays as high as it has to.
  const spare = Math.min(1, (room - 0.12) / (sag + Math.abs(tilt) / 2 + 1e-6));
  [sag, tilt] = [sag * spare, tilt * spare];
  const { c, kind } = sheet ? { c: rng.weighted(SHEETS), kind: 'sheet' } : rng.weighted(CLOTHS);
  return { x0, x1, y, depth, fall: Math.min(room - sag - Math.abs(tilt) / 2, depth * (sunny ? rng.range(0.32, 0.5) : rng.range(0.2, 0.4))), kind, c, poles: long, foot, sag, tilt };
}

/**
 * Equip the shops of the street front.
 * @param {Array<object>} shops from massing.js; gets `awning` and `props`
 * @returns {Apron | null} the platform in front of all of them
 */
export function furnish(plan, p, w, ground, shops, floor, head) {
  const rng = new Rng(p.seed, 'shops');
  const real = shops.filter((q) => q.kind !== 'stair');
  if (real.length === 0) return null;
  const first = Math.max(0.02, real[0].x0 - 0.1);
  const last = Math.min(w.L - 0.02, real[real.length - 1].x1 + 0.1);
  const free = room(plan, p, w, first, last);
  let apron = null;
  if (free.platform >= 0.38 && rng.chance(0.86)) {
    const z1 = w.inset + Math.min(free.platform, rng.range(0.5, 0.86));
    const levels = [first, (first + last) / 2, last].map((x) => ground(...place(w.f, x, z1)));
    const low = Math.min(...levels);
    // One step up from the street, never flush with it.
    if (floor - low < 0.52 && floor - Math.max(...levels) > 0.05 && !p.onWay(around(w, first, last, w.inset, z1))) apron = { x0: first, x1: last, z1, y0: low - 0.4, y1: floor, m: rng.weighted([['concrete', 4], ['stone_paving', 2], ['stone_khondalite', 1.4]]) };
  }
  // One maker of awnings often serves the whole row.
  const common = rng.weighted(CLOTHS);
  for (const shop of real) {
    const open = shop.kind !== 'shut';
    shop.awning = awningOf(plan, p, w, ground, rng, Math.max(0.03, shop.x0 - 0.1), Math.min(w.L - 0.03, shop.x1 + 0.1), head + rng.range(0.03, 0.08), room(plan, p, w, shop.x0, shop.x1), open ? (p.grand ? 0.66 : 0.72) : 0.3);
    if (shop.awning && shop.awning.kind !== 'sheet' && rng.chance(0.3)) Object.assign(shop.awning, common);
    shop.props = apron && open ? propsOf(rng, shop, apron, w.inset, real.length) : [];
    // Without an awning a cloth hangs in the opening itself.
    shop.blind = open && shop.kind === 'open' && !shop.awning && inSun(w.f) ? blindOf(new Rng(p.seed, 'blind', real.indexOf(shop))) : null;
  }
  return apron;
}

/** Goods and seats on the platform, at the sides of the opening; the middle stays free for customers. */
function propsOf(rng, shop, apron, inset, neighbours) {
  const out = [];
  const width = shop.x1 - shop.x0;
  const deep = apron.z1 - inset;
  const { out: kinds } = TRADES[shop.trade].show;
  // At least 85 cm in front of the counter.
  let left = shop.x0 - 0.02;
  let right = shop.x1 + 0.02;
  const want = Math.min(kinds.length + 1, neighbours > 3 ? 1 : width > 2.5 ? 3 : 2);
  const flip = rng.chance(0.5);
  for (let i = 0; i < want; i++) {
    const kind = kinds[i % kinds.length];
    if (i > 0 && !rng.chance(0.75)) continue;
    const [w, d, h] = SIZES[kind];
    const spare = right - left - 0.85;
    if (spare < 0.32) break;
    const wide = Math.min(w, spare);
    if (wide < w * 0.62) continue;
    const z1 = apron.z1 - 0.03;
    const z0 = Math.max(inset + 0.01, z1 - Math.min(d, deep - 0.02));
    if (z1 - z0 < d * 0.6) continue;
    const atLeft = flip === (i % 2 === 0);
    const x0 = atLeft ? left : right - wide;
    if (atLeft) left += wide + 0.05;
    else right -= wide + 0.05;
    out.push({ kind, trade: shop.trade, x0, x1: x0 + wide, z0, z1, y: apron.y1, h, seed: rng.int(0, 0xffffff) });
  }
  return out;
}

/** A shop this deep has room for a counter, for somebody behind it and for narrow shelves. Others are never open. */
export const LEAST_ROOM = 1.45;
/** Where the counter ends, and how deep the shelves at the back are at most (metres). */
export const COUNTER = 0.62;
export const shelvesOf = (depth) => Math.max(0.07, Math.min(0.26, depth - 1.42));

/**
 * The place of whoever sells there, 0.5 to 0.8 m behind the counter: a low seat, or in four of ten shops a board to stand on. The
 * shop is closed by its counter, so nobody else gets there, and nothing hangs or stands above it up to 1.8 m.
 * @returns {Seat}
 */
export function seatOf(p, i, from, width, depth) {
  const rng = new Rng(p.seed, 'seat', i);
  const kind = rng.weighted([['board', 40], ['chest', 24], ['plank', 24], ['stool', 12]]);
  const [w, d] = [rng.range(0.56, 0.64), rng.range(0.46, 0.5)];
  const x = from + width / 2 + rng.range(-0.18, 0.18) * Math.max(0, width - 1.3);
  const far = Math.min(0.8, depth - shelvesOf(depth) - 0.04 - d / 2 - COUNTER);
  const z = -COUNTER - rng.range(0.5, Math.max(0.5, far));
  return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h: kind === 'board' ? 0.03 : rng.range(0.26, 0.44), kind };
}

/** Platform, things on it, poles of awnings and the seats of the sellers, as solids. `seats`: how many of these the building has. */
export function shopColliders(id, w, front, base, floor, seats) {
  const out = [];
  const at = (x, z) => place(w.f, x, z);
  const box = (x0, x1, z0, z1, y0, y1, tag) => out.push(prism([at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)], y0, y1, `${tag}:${id}`));
  const { apron } = front;
  if (apron) box(apron.x0, apron.x1, w.inset, apron.z1, Math.min(base, apron.y0), apron.y1, 'steps');
  const yaw = Math.round((Math.atan2(w.f.nx, w.f.nz) * 180) / Math.PI + 360) % 360;
  for (const shop of front.shops) {
    if (shop.seat) out.push(prism([at(shop.seat.x0, shop.seat.z0), at(shop.seat.x1, shop.seat.z0), at(shop.seat.x1, shop.seat.z1), at(shop.seat.x0, shop.seat.z1)], floor, floor + shop.seat.h, `seller:${id}#${seats.count++}@${yaw}`));
    for (const q of shop.props ?? []) box(q.x0 + 0.02, q.x1 - 0.02, q.z0, q.z1, q.y, q.y + q.h, q.kind === 'bench' ? 'bench' : 'goods');
    if (shop.awning?.poles) {
      const { x0, x1, y, depth, fall, foot, tilt } = shop.awning;
      for (const x of [x0 + 0.05, x1 - 0.05]) out.push(cylinder(...at(x, w.inset + depth - 0.05), 0.03, foot - 0.3, y - fall + (x < (x0 + x1) / 2 ? -tilt : tilt) / 2, `awning:${id}`));
    }
  }
  return out;
}

