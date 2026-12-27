// What makes a few houses in a hundred stand out in their street, even from across a square: an upper floor that is still
// being built, a window walled up or hung with a tarpaulin, new plaster over a crack, the rest of an advertisement, a stair
// head under a roof of tin, long cloths drying over the parapet. One such thing to a house, made of what other houses have
// anyway; it takes the place of a window or a stretch of wall more often than it adds to them. Everything here is modelled.

import { F, L, R, T, average, shade } from './pen.js';
import { BRICK } from './skin.js';
import { reveal } from './wall.js';

const WHITE = 0xffffff;
const CEMENT = 0xf4efe3;
/** Plastic sheets are blue in most of India, now and then black or orange; dust and sun have been at them. */
const TARPS = [[0x3f6da8, 6], [0x4a7fb4, 4], [0x41464c, 1.6], [0xc07a3a, 1.2]];
/** Of the houses that may have something: how many do. */
const SHARE = 0.066;

/**
 * @param {import('../shared/rng.js').Rng} rng of its own
 * @param {{style: string, levels: number, area: number, look: any, scheme: boolean, mapped: boolean}} house `scheme`: it was painted
 *   five months ago with all of Bada Danda; `mapped`: its height or colour is
 * @returns {null | 'site' | 'walled' | 'sheet' | 'patch' | 'advert' | 'tower' | 'cloths'}
 */
export function oddOf(rng, { style, levels, area, look, scheme, mapped }) {
  const concrete = style === 'rcc_house' || style === 'shop_house';
  if (!rng.chance(SHARE) || !(concrete || style === 'sahi_house' || style === 'lodge')) return null;
  const upstairs = levels > 1;
  const list = [
    ['site', concrete && upstairs && !scheme && !mapped ? 5 : 0],
    ['walled', scheme || (!upstairs && look.ground === 'shops') ? 0 : 2.4],
    ['sheet', upstairs && !scheme ? 2.6 : 0],
    ['patch', scheme || mapped ? 0 : 1.6],
    ['advert', !scheme && concrete && look.parapet === 'plain' ? 2.6 : 0],
    ['tower', concrete && !mapped && area > 45 ? 1.8 : 0],
    ['cloths', concrete ? 2 : 0],
  ].filter(([, v]) => v > 0);
  return list.length ? rng.weighted(list) : null;
}

/** Middles of the columns in a wall of brick, as its frame shows them. */
export function columnsOf(length, seed) {
  const n = Math.max(1, Math.round(length / (2.9 + (seed % 10) * 0.09)));
  return Array.from({ length: n + 1 }, (_, i) => Math.max(0.13, Math.min(length - 0.13, (length * i) / n)));
}

/** @typedef {{x0: number, x1: number, y0: number, y1: number, c: number}} Tarp */
const hole = (x0, x1, y0, y1, k, more) => ({ type: 'window', x0, x1, y0, y1, k, fill: 'hole', depth: 0.22, fan: 0, head: null, quiet: true, open: true, half: 0, side: 1, leaves: false, curtain: 0, ...more });

/**
 * One wall of a storey that is still being built. The columns and the beam stand; of the bays between them some are bricked up
 * around the hole for a window, some to the height of a table, some not at all.
 * @param {import('./layout.js').Strip} s @param {number} k @param {number} from its floor @param {number} H @param {number} deep room behind the wall
 */
export function siteFloor(s, k, from, H, seed, rng, deep) {
  const cols = columnsOf(s.L, seed);
  const top = from + H - 0.32;
  let last = '';
  for (let i = 0; i + 1 < cols.length; i++) {
    const [a, b] = [cols[i] + 0.15, cols[i + 1] - 0.15];
    if (b - a < 0.8) continue;
    const kind = rng.weighted([['open', 3], ['low', 3], ['window', 4], ['wall', 0.8]].filter(([q]) => q !== last));
    last = kind;
    if (kind === 'wall') continue;
    if (kind === 'window') {
      const w = Math.min(b - a - 0.3, rng.range(1, 1.5));
      const x = (a + b - w) / 2 + rng.range(-0.15, 0.15);
      s.openings.push(hole(x, x + w, from + 0.88, from + Math.min(2.12, H - 0.42), k));
      continue;
    }
    const y0 = from + (kind === 'open' ? 0.03 : rng.range(0.45, 1.05));
    const o = hole(a, b, y0, top, k, { depth: Math.max(0.22, Math.min(0.9, deep * 0.4)), props: rng.chance(0.7) ? [a + (b - a) * rng.range(0.2, 0.4), a + (b - a) * rng.range(0.6, 0.85)] : [] });
    if (rng.chance(0.3)) {
      // Against the rain, for those who sleep on the site.
      const w = (b - a) * rng.range(0.4, 0.75);
      const x = rng.chance(0.5) ? a : b - w;
      o.tarp = { x0: x, x1: x + w, y0: y0 + (top - y0) * rng.range(0.05, 0.35), y1: top + 0.06, c: rng.weighted(TARPS) };
    }
    s.openings.push(o);
  }
}

/** Close one window of a front with bricks or cement, or hang a sheet of plastic before it. @returns {boolean} there was one that could be */
export function closeOne(strips, kind, rng) {
  const list = strips.filter((s) => s.main).flatMap((s) => s.openings.filter((o) => o.type === 'window' && !o.fill && (o.k > 0 || (kind === 'walled' && !o.flush)) && o.x0 > 0.2 && o.x1 < s.L - 0.2).map((o) => [s, o]));
  if (list.length === 0) return false;
  // Two on a long front.
  for (let n = list.length > 5 ? 2 : 1; n > 0; n--) {
    const [, o] = list.splice(rng.int(0, list.length - 1), 1)[0];
    Object.assign(o, { open: false, half: 0, leaves: false, curtain: 0, fan: 0, head: null });
    if (kind === 'walled') Object.assign(o, { fill: rng.chance(0.75) ? 'brick' : 'cement', depth: 0.06 });
    else {
      const [l, r] = [rng.range(0.1, 0.28), rng.range(0.1, 0.28)];
      Object.assign(o, { fill: 'hole', tarp: { x0: o.x0 - l, x1: o.x1 + r, y0: o.y0 - rng.range(0.08, 0.4), y1: o.y1 + rng.range(0.03, 0.06), c: rng.weighted(TARPS) } });
    }
  }
  return true;
}

/** Material and tint of what fills an opening, as one flat field, and the same as a tint of plaster. */
export const fillOf = (o) => (o.fill === 'brick' ? ['brick', BRICK, 0xa9745f] : o.fill === 'cement' ? ['concrete', CEMENT, 0xbdbab0] : ['interior_dark', WHITE, 0x2a2724]);

/** The opening as one tint, with what hangs before it. */
export function toneOf(o) {
  const c = fillOf(o)[2];
  if (!o.tarp) return c;
  const { x0, x1, y0, y1 } = o.tarp;
  const share = ((Math.min(x1, o.x1) - Math.max(x0, o.x0)) * (Math.min(y1, o.y1) - Math.max(y0, o.y0))) / ((o.x1 - o.x0) * (o.y1 - o.y0));
  return average(c, o.tarp.c, Math.max(0, Math.min(1, share)));
}

/** Such an opening close by. @param {{plaster: string, wall: number}} j material and tint of its reveal */
export function drawFilled(pen, o, j, detail) {
  const { x0, x1, y0, y1, fill, depth } = o;
  const [m, c] = fillOf(o);
  const raw = fill === 'hole';
  reveal(pen, raw ? 'concrete' : j.plaster, o, depth, raw ? CEMENT : j.wall, 'lrtb');
  pen.front(m, x0, x1, y0, y1, -depth, c, raw ? 0.9 : 0.86, raw ? 0.7 : 0.72);
  if (raw && detail < 3 && !o.tarp && !o.props) pen.box('concrete', x0 - 0.15, x1 + 0.15, y1, y1 + 0.12, 0, 0.012, CEMENT, F, 0.95);
  // Bamboo holds the forms until the slab has set.
  if (detail < 3) for (const x of o.props ?? []) pen.rod('wood', x, y0, -0.3 * depth - 0.05, x + 0.05, y1, -0.3 * depth - 0.05, 0.035, 3, 0xf0dcb0, 0.8);
  if (o.tarp) tarp(pen, o.tarp, detail);
}

/** A sheet of plastic with a few folds, on a batten. */
function tarp(pen, { x0, x1, y0, y1, c }, detail) {
  const n = detail < 3 ? 3 : 1;
  const w = (x1 - x0) / n;
  const out = (i) => (i % 2 ? 0.1 : 0.035);
  const low = (i) => y0 + [0, 0.05, -0.03, 0.04][i % 4];
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + w * i, x0 + w * (i + 1)];
    pen.face('fabric', [a, low(i), out(i), b, low(i + 1), out(i + 1), b, y1, 0.03, a, y1, 0.03], shade(c, i % 2 ? 0.88 : 1), [0.85, 0.95, 0.95, 0.95]);
  }
  if (detail < 2) pen.box('wood', x0 - 0.06, x1 + 0.06, y1 - 0.03, y1 + 0.02, 0.005, 0.05, WHITE, F | L | R | T, 0.9);
}

/** The same from afar, at depth z. */
export function flatFill(pen, o, z, ao) {
  const [m, c] = fillOf(o);
  pen.front(m, o.x0, o.x1, o.y0, o.y1, z, c, ao);
  if (o.tarp) pen.front('plaster', o.tarp.x0, o.tarp.x1, o.tarp.y0, o.tarp.y1, z + 0.02, o.tarp.c, 0.95);
}
