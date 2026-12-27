// What keeps neighbours apart. Nobody hands a house its neighbours, so each one takes a number from its place along the
// street: 32 places of two metres on either side share out 64 numbers before they begin again. Any two fronts within 60 m of
// the same street therefore have different numbers, and the three digits of the number choose different windows, a different
// grouping of them and different shades. What neighbours have in common (paint, storey heights, how busy the street is) is
// drawn per stretch of street in profile.js. All of it is modelled.

import { Rng, hash32 } from '../shared/rng.js';

const PLACE = 2; // metres of street per number
const PLACES = 32;
/** Odd, so that every number comes up once; chosen so that next-door numbers differ in all three digits. */
const STRIDE = 37;
const SHIFT = 7;
/** Metres of street that share a coat of paint before the next draws another of the common hues. */
const COAT = 5;
/** Houses this much farther from the street stand in a second row, behind others that have the same place and thus the same number. */
const ROW = 12;
/** There, the hue changes with every few metres of depth, and is never that of the house in front. */
const DEEPER = 3;

const mod = (v, n) => ((v % n) + n) % n;

/**
 * Place of a front along its street.
 * @param {import('./town.js').Town} town
 * @param {import('./plan.js').Wall | null} main
 * @returns {{street: string, s: number, run: number, side: 0 | 1, row: number, digits: [number, number, number]}} `row`: 0 for
 *   houses that stand in line with their street; others have the same place as some house beside or in front of them; `run`: how
 *   much `s` grows with a metre along the wall
 */
export function placeOf(town, main, x, z) {
  if (main) {
    x = main.f.ox + (main.f.ux * main.L) / 2;
    z = main.f.oz + (main.f.uz * main.L) / 2;
  }
  const at = main?.seg ? (town.along?.(main.seg, x, z) ?? null) : null;
  // Without a street: rows of a grid stand in for it.
  const lane = Math.round(z / 12);
  const { street, s, side } = at ?? { street: `row${lane}`, s: x + lane * 17, side: mod(lane, 2) ? 1 : -1 };
  const run = !main ? 1 : at ? (main.f.ux * at.dx + main.f.uz * at.dz) / (Math.hypot(at.dx, at.dz) || 1) : main.f.ux;
  const dist = Number.isFinite(main?.dist) ? main.dist : 0;
  // Bada Danda is so wide that its first row stands as far from the middle as elsewhere the second.
  const deep = town.street(main?.seg ?? null)?.grand ? Math.floor(dist / ROW) : dist < ROW ? 0 : 1 + (Math.floor((dist - ROW) / DEEPER) % 3);
  const row = deep + (at ? outOfLine(main.f, at) : 0);
  const k = mod(Math.floor(s / PLACE), PLACES);
  const number = side > 0 ? k : PLACES + mod(k + SHIFT, PLACES);
  const n = (number * STRIDE + hash32('place', street)) & 63;
  return { street, s, run, side: side > 0 ? 1 : 0, row, digits: [n & 3, (n >> 2) & 3, (n >> 4) & 3] };
}

/** By how many steps of forty degrees a front is turned out of line with its street: round a bend several houses share a place. */
function outOfLine(f, { dx, dz }) {
  const turn = Math.atan2(f.ux * dz - f.uz * dx, f.ux * dx + f.uz * dz);
  return Math.round((turn > Math.PI / 2 ? turn - Math.PI : turn <= -Math.PI / 2 ? turn + Math.PI : turn) / 0.7);
}

/** Which of the four common hues a front wears: each comes once in four coats, and never twice in a row. */
export function coatOf({ street, s, side, row }) {
  // By whole places, so that houses with the same number draw from the same coats.
  const j = Math.floor((Math.floor(s / PLACE) * PLACE) / COAT);
  const order = (group) => {
    const rng = new Rng('coat', street, side, group);
    const left = [0, 1, 2, 3];
    return Array.from({ length: 4 }, () => left.splice(rng.int(0, left.length - 1), 1)[0]);
  };
  const group = Math.floor(j / 4);
  const now = order(group);
  if (now[0] === order(group - 1)[3]) [now[0], now[1]] = [now[1], now[0]];
  return now[mod(j + row, 4)];
}

/** Four different picks from a weighted list. */
export function distinct(rng, entries, count) {
  const left = entries.slice();
  const out = [];
  while (out.length < count && left.length) {
    const pick = rng.weighted(left.map((e) => [e, e[1]]));
    out.push(pick[0]);
    left.splice(left.indexOf(pick), 1);
  }
  return out;
}

/**
 * Windows by group of styles, picked by the first digit. `wide`: metres; `fan`: a small light above; `head`: arched top.
 * @type {Record<string, Array<{window: string, wide: number, fan?: boolean, head?: string, deep?: number, tall?: number}>>}
 */
const WINDOWS = {
  plain: [
    { window: 'grille', wide: 1.4 },
    { window: 'leaves', wide: 1, fan: true },
    { window: 'sliding', wide: 1.75 },
    { window: 'grille', wide: 0.92, fan: true },
  ],
  sahi: [
    { window: 'bars', wide: 0.8 },
    { window: 'leaves', wide: 1.05 },
    { window: 'bars', wide: 1.25, fan: true },
    { window: 'leaves', wide: 0.72, fan: true },
  ],
  old: [
    { window: 'leaves', wide: 1, head: 'round' },
    { window: 'bars', wide: 1.2, fan: true },
    { window: 'leaves', wide: 0.86, head: 'cusped' },
    { window: 'leaves', wide: 1.3 },
  ],
  hotel: [
    { window: 'sliding', wide: 1.55 },
    { window: 'grille', wide: 1.3, fan: true },
    { window: 'sliding', wide: 2.3 },
    { window: 'sliding', wide: 1.2, tall: 0.5 },
  ],
  civic: [
    { window: 'grille', wide: 1.25, fan: true },
    { window: 'sliding', wide: 1.8 },
    { window: 'leaves', wide: 1.05, fan: true },
    { window: 'grille', wide: 2 },
  ],
};
const GROUP = { sahi_house: 'sahi', matha: 'old', lodge: 'old', hotel: 'hotel', civic: 'civic' };
/** By the third digit: what keeps sun and rain off the windows, and what a railing is made of. */
const SHADES = {
  plain: ['each', 'frame', 'band', 'hood'], sahi: ['none', 'each', 'hood', 'border'], old: ['border', 'hood', 'each', 'none'],
  hotel: ['band', 'frame', 'each', 'none'], civic: ['band', 'each', 'frame', 'border'],
};
const RAILS = {
  plain: ['steel', 'wall', 'pipes', 'baluster'], sahi: ['wood', 'steel', 'wall', 'baluster'], old: ['baluster', 'steel', 'wood', 'wall'],
  hotel: ['steel', 'wall', 'pipes', 'baluster'], civic: ['wall', 'pipes', 'steel', 'baluster'],
};
const POSTS = { plain: ['square', 'round', 'square', 'fat'], sahi: ['timber', 'square', 'round', 'timber'], old: ['square', 'round', 'square', 'fat'], hotel: ['square', 'fat', 'square', 'round'], civic: ['square', 'square', 'round', 'fat'] };

/** Windows, grouping, shades, railings and posts of a front, by its number. */
export function rhythmOf(style, [a, b, c]) {
  const group = GROUP[style] ?? 'plain';
  return {
    fan: false, head: null, tall: 0, ...WINDOWS[group][a],
    /** 0 even, 1 in pairs, 2 wide and narrow in turn, 3 with weight in the middle */
    group: b,
    shades: SHADES[group][c],
    rail: RAILS[group][c],
    post: POSTS[group][(a + b) & 3],
  };
}
