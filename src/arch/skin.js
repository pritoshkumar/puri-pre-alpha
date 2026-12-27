// What the walls of a house are finished with, storey by storey: paint that has aged, grey cement that was never painted,
// bare brick. Fronts are painted, sides often are not, and many a storey that was added later still waits for its plaster.
// Along Bada Danda the fronts share one coat of light peach (see profile.js), which ends somewhere round the corner. All
// three levels of detail ask here, so a house keeps its colours when it changes level. Everything is modelled.

import { Rng } from '../shared/rng.js';
import { mix, rgb, shade, times } from './pen.js';

const WHITE = 0xffffff;
/** Tints. Cement and brick have textures of their own; the brick one is fresh from the kiln and gets the dust of the town. */
const CEMENTS = [0xfdf6ea, 0xf1ebdf, 0xe4decf, 0xfaf0da];
export const BRICK = 0xbce2e6;
const BRICKS = [BRICK, 0xb2d4d8, 0xc9e6e2];
const GRIME = 0x9d9381;
/** From this wear on plaster shows it all over: damp at the foot of every storey, black streaks at its head, paint in flakes. */
const STAINED = 0.66;

/**
 * Strong greens and reds lose a third of their saturation: lime wash and enamel do not glow, and the daylight is bright.
 * @param {number} c 0xRRGGBB
 */
export function soften(c) {
  const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (hi - lo < hi * 0.22) return c;
  const green = hi === g && g - b > (g - r) * 0.2;
  const red = hi === r && g - b < (r - lo) * 0.42 && b - g < (r - lo) * 0.42;
  if (!green && !red) return c;
  const grey = r * 0.3 + g * 0.59 + b * 0.11;
  return rgb(r + (grey - r) / 3, g + (grey - g) / 3, b + (grey - b) / 3);
}

/** Paint after some monsoons: thinner, darker, greyer. */
export const aged = (c, wear) => mix(shade(c, 1 - 0.13 * wear), GRIME, 0.03 + 0.26 * wear * wear);

/** How the sides that no customer sees are finished. */
const SIDES = {
  rcc_house: [['paint', 46], ['cement', 27], ['brick', 11], ['later', 16]],
  shop_house: [['paint', 42], ['cement', 30], ['brick', 12], ['later', 16]],
  hotel: [['paint', 70], ['cement', 24], ['later', 6]],
  lodge: [['paint', 66], ['cement', 30], ['later', 4]],
  sahi_house: [['paint', 76], ['cement', 24]],
};

/**
 * @typedef {object} Skin
 * @property {'paint' | 'cement' | 'brick' | 'tiles' | 'stone' | 'body'} kind  body: a house of sheet, wood or stone all over
 * @property {string} m  material. `plaster_stained` has a damp foot and a sooty head and must be fitted to the storey
 * @property {number} c  its tint
 * @property {string} smooth  material of reveals, frames and edges @property {number} edge  its tint
 * @property {number} flat  tint that makes plain plaster look like this wall, for whatever is mixed with its colour
 */

/**
 * @param {object} o
 * @param {number} o.seed @param {string} o.style @param {number} o.levels
 * @param {number} o.wear    of the house, 0 to 1 @param {number} o.fresh  of its youngest coat
 * @param {string} o.body    material of the whole house; everything below is for `plaster`
 * @param {string | null} o.scheme  what a front on Bada Danda wears, null elsewhere, see profile.js
 * @param {boolean[]} o.painted  walls that wear the common coat of Bada Danda
 * @param {boolean} o.keep   the colour is mapped: every wall that can be seen has it
 * @param {boolean} o.bare   a house of grey cement that was never painted
 * @param {boolean} o.site   the top storey is still being built
 * @param {{front: number, wall: number, tiles: number}} o.palette
 */
export function finishes({ seed, style, levels, wear, fresh, body, scheme, painted, keep, bare, site, palette }) {
  const rng = new Rng(seed, 'finish');
  const plastered = body === 'plaster';
  const sides = plastered && !keep && SIDES[style] ? rng.weighted(SIDES[style]) : 'paint';
  /** Sides are painted once, the front more often. */
  const old = mix(palette.wall, 0xc4beb0, rng.range(0.08, 0.34));
  const cement = rng.pick(CEMENTS);
  const brick = rng.pick(BRICKS);
  const raw = rng.chance(0.6) ? 'brick' : 'cement';
  const from = levels > 1 ? rng.int(1, levels - 1) : 1;
  /** The top storey is so new that even its front has no paint yet. */
  const unfinished = plastered && !keep && scheme === null && levels > 1 && ['rcc_house', 'shop_house'].includes(style) && rng.chance(0.1);
  // Against a neighbour or in a gap nobody has ever painted anything; old houses were plastered all round.
  const hidden = !plastered ? 'body' : ['sahi_house', 'matha', 'civic', 'lodge'].includes(style) ? rng.pick(['cement', 'paint']) : rng.weighted([['cement', 5], ['brick', 4], ['paint', 1]]);
  const solid = body === 'brick' ? { smooth: 'plaster', edge: 0xa88a74, flat: 0xa88a74 } : { smooth: body, edge: palette.wall, flat: palette.wall };
  const flatCement = times(cement, 0xbcbbbb);
  const plain = {
    body: { kind: 'body', m: body, c: palette.wall, ...solid },
    cement: { kind: 'cement', m: 'concrete', c: cement, smooth: 'concrete', edge: cement, flat: flatCement },
    brick: { kind: 'brick', m: 'brick', c: brick, smooth: 'plaster', edge: 0xa88a74, flat: 0xa88a74 },
    stone: { kind: 'stone', m: 'stone_khondalite', c: WHITE, smooth: 'stone_khondalite', edge: WHITE, flat: 0xc6af93 },
    tiles: { kind: 'tiles', m: 'tile_wall', c: palette.tiles, smooth: 'plaster', edge: palette.tiles, flat: palette.tiles },
  };
  const paints = new Map();
  const paint = (c, age = wear) => {
    if (!paints.has(c)) paints.set(c, { kind: 'paint', m: age > STAINED ? 'plaster_stained' : 'plaster', c, smooth: 'plaster', edge: c, flat: c });
    return paints.get(c);
  };
  /** Stair heads were built last and cheapest. */
  const stair = !plastered ? plain.body : [paint(shade(old, 0.92)), paint(shade(old, 0.92)), plain.cement, plain.cement, plain.brick][rng.int(0, 4)];
  /**
   * @param {{i: number, main: boolean, seen: boolean, partly: boolean, kind: string}} s a wall @param {number} k its storey
   * @returns {Skin}
   */
  const skinOf = (s, k) => {
    if (!plastered) return !s.seen && body === 'brick' ? plain.brick : plain.body;
    if (site && k === levels - 1) return plain.brick;
    if (!s.seen && !s.partly) return hidden === 'paint' ? paint(shade(old, 0.94)) : plain[hidden];
    if (s.i < 0 ? scheme === 'scheme' : painted[s.i]) return paint(palette.front, fresh);
    if (bare) return plain.cement;
    if (unfinished && k === levels - 1) return plain[raw];
    if (s.i < 0 || s.main || s.kind === 'front') return plain[scheme] ?? paint(palette.wall);
    if (sides === 'paint') return paint(old);
    if (sides === 'later') return k >= from ? plain[raw] : paint(old);
    return plain[sides];
  };
  return Object.assign(skinOf, { stair });
}
