// What walls, fences and gates look like: choices by the house they belong to and by the part of the town.
// Shares, colours and heights are ASSUMED; docs/references/plots.md says what they lean on.

import { Rng } from '../shared/rng.js';

/** Washes and paints on walls, faded by some monsoons: [tint, weight]. */
const LIME = [[0xfaf6ea, 4], [0xf3ecd8, 3], [0xe9e6dc, 2], [0xf5e6c0, 2]];
const PAINT = [[0xf6dca6, 4], [0xf3c3a2, 3], [0xecaea6, 2], [0xafd6c4, 2.4], [0xa7cbdc, 2], [0xcfdfa6, 1.4], [0xead090, 1.6], [0xdaa186, 1.2], [0x9accbd, 1.6], [0xd9c8e2, 0.5]];
const CEMENT = [[0xb4b0a6, 3], [0xa5a299, 2], [0xc2bcae, 2]];
/** Bricks in the open lose their red within some years, as on the houses (src/arch/skin.js); laterite turns brown and grey. */
const BRICK = [[0xbce2e6, 3], [0xc9e6e2, 2], [0xb2d4d8, 2], [0xa2bcc0, 1.2], [0xe2e8e2, 1]];
const LATERITE = [[0xd2f0f6, 3], [0xc0dde4, 2], [0xdcf0ec, 1.6], [0xaac0c6, 1.2]];
/** Cement on top of bare masonry. */
const CAP = [[0xe6e0d4, 3], [0xd2ccc0, 2], [0xbeb8ae, 1.4]];
const TRIM = [[0x9c4636, 4], [0xf7f3e8, 3], [0x7a5a44, 1], [0x4f8a78, 1], [0xc9a04a, 1]];
/** Painted band at the foot of washed walls, as houses have it: it hides what the rain splashes up. */
const BAND = [[0x9c4636, 5], [0xb7794a, 2], [0x64879f, 1.4], [0x64907a, 1.6], [0x938d82, 2.4], [0xc99a45, 1]];
export const STEEL = [[0x3f6f9a, 3], [0x3c7a5c, 3], [0x7c3a30, 3], [0x4a4a4e, 3], [0xb9bcbc, 1.4], [0x2f8f8a, 1.4], [0xc9b27a, 0.8], [0x23486e, 1]];

/** Skins: material, tints, usual thickness (half) and whether it is roughly built. */
const SKIN = Object.freeze({
  lime: { material: 'plaster_stained', tints: LIME, half: 0.1, rough: false },
  paint: { material: 'plaster_stained', tints: PAINT, half: 0.09, rough: false },
  cement: { material: 'plaster_stained', tints: CEMENT, half: 0.09, rough: false },
  brick: { material: 'brick', tints: BRICK, half: 0.065, rough: true },
  laterite: { material: 'laterite', tints: LATERITE, half: 0.12, rough: true },
  slabs: { material: 'concrete', tints: [[0xffffff, 2], [0xe6e0d4, 2], [0xcfcabf, 1]], half: 0.035, rough: true },
});

/** How the front of a yard is closed: [closure, weight] by style of the house. */
const YARD = Object.freeze({
  sahi_house: [['wall', 44], ['grille', 8], ['bamboo', 13], ['leaf', 8], ['hedge', 9], ['open', 18]],
  rcc_house: [['wall', 46], ['grille', 36], ['bamboo', 3], ['hedge', 5], ['open', 10]],
  lodge: [['wall', 38], ['grille', 36], ['hedge', 6], ['open', 20]],
  hotel: [['wall', 36], ['grille', 38], ['hedge', 8], ['open', 18]],
  matha: [['wall', 86], ['open', 14]],
  civic: [['wall', 52], ['grille', 36], ['open', 12]],
  shed: [['wall', 26], ['bamboo', 22], ['wire', 14], ['sheet', 10], ['open', 28]],
  shop_house: [['wall', 24], ['grille', 16], ['open', 60]],
  shrine: [['wall', 40], ['grille', 25], ['open', 35]],
});
/** Gaps beside houses that stand on the front line, by the width of the gap. */
const GAP = Object.freeze({
  slit: [['wall', 78], ['open', 22]],
  narrow: [['wall', 40], ['gate', 34], ['sheet', 6], ['open', 20]],
  middle: [['gate', 38], ['wall', 30], ['sheet', 7], ['bamboo', 6], ['open', 19]],
  wide: [['wall', 52], ['grille', 14], ['bamboo', 8], ['leaf', 4], ['wire', 3], ['hedge', 4], ['open', 15]],
});
/** Vacant plots inside the town, and at its edge, where much land has no border at all. */
const VACANT = [['wall', 40], ['wire', 13], ['bamboo', 9], ['leaf', 3], ['sheet', 7], ['stub', 6], ['hedge', 4], ['open', 18]];
const FALLOW = [['wall', 12], ['wire', 9], ['bamboo', 7], ['hedge', 12], ['stub', 4], ['open', 56]];
/**
 * Grand Road: what closes the gaps between its houses, by width, and the long gaps, which are walled gardens. Since July 2026
 * its fronts are painted peach with white bands, as newspapers report.
 */
const GRAND = Object.freeze({ slit: [['wall', 1]], narrow: [['wall', 62], ['gate', 12], ['open', 26]], middle: [['gate', 58], ['wall', 24], ['open', 18]], wide: [['gate', 88], ['open', 12]], garden: [['gate', 1]] });
/** The tone of the common coat of the houses there (src/arch/profile.js), on stained plaster. */
const PEACH = [[0xffe9e0, 4], [0xffe4d6, 3], [0xfdeee4, 2], [0xf8dccb, 1.2]];
const WHITE = 0xf6f3ea;

/** Skins of walls by whose wall it is and where. */
function skinOf(rng, owner, zone) {
  const old = zone === 'old_town' || zone === 'grand_road';
  if (owner === 'vacant') return rng.weighted([['brick', 46], ['laterite', old ? 16 : 10], ['cement', 18], ['slabs', 16], ['lime', 8]]);
  if (owner === 'side') return rng.weighted([['brick', 34], ['laterite', old ? 18 : 9], ['cement', 26], ['lime', 16], ['slabs', 8], ['paint', 4]]);
  if (owner === 'matha') return rng.weighted([['lime', 50], ['laterite', 22], ['paint', 20], ['brick', 8]]);
  if (owner === 'hotel' || owner === 'lodge' || owner === 'civic') return rng.weighted([['paint', 52], ['lime', 30], ['cement', 18]]);
  if (owner === 'rcc_house') return rng.weighted([['paint', 38], ['lime', 22], ['cement', 24], ['brick', 13], ['laterite', 3]]);
  return rng.weighted([['lime', 34], ['paint', 20], ['brick', 18], ['laterite', old ? 16 : 8], ['cement', 16]]);
}

/** Foundations of a wall that was never built: three or four courses of brick, low enough to step over from either side. */
const STUB = [0.21, 0.33];

const shade = (tint, k) => ((Math.min(255, Math.round((tint >> 16) * k)) << 16) | (Math.min(255, Math.round(((tint >> 8) & 255) * k)) << 8) | Math.min(255, Math.round((tint & 255) * k)));

const bandOf = (rng, h, share) => (rng.chance(share) ? { h: Math.min(h * 0.55, rng.weighted([[0.3, 4], [0.55, 2], [0.9, 2]]) * rng.range(0.88, 1.12)), color: rng.weighted(BAND) } : null);

/**
 * @typedef {object} WallStyle
 * @property {string} skin @property {string} material @property {number} color @property {number} half thickness / 2
 * @property {number} h @property {'flat' | 'round' | 'bricks' | 'none'} coping @property {number} trim colour of coping and posts
 * @property {number} pitch metres between piers, 0 without them
 * @property {number} worn 0..1: how much plaster is missing, how much of the top has fallen
 * @property {{h: number, color: number} | null} band painted at its foot
 */

/** A masonry wall. @param {Rng} rng @param {string} owner style of the house, 'vacant' or 'side' @param {[number, number]} [height] */
export function wallStyle(rng, owner, zone, height) {
  const skin = skinOf(rng, owner, zone);
  const { material, tints, half, rough } = SKIN[skin];
  const [lo, hi] = height ?? (owner === 'matha' ? [1.75, 2.35] : owner === 'vacant' ? [1.05, 1.75] : owner === 'side' ? [1.15, 1.75] : rng.weighted([[[1.3, 1.5], 40], [[1.5, 1.75], 34], [[1.75, 2.1], 26]]));
  const h = Math.round(rng.range(lo, hi) / 0.076) * 0.076; // whole courses of brick
  const color = shade(rng.weighted(tints), rng.range(0.9, 1));
  const plain = rough || skin === 'cement';
  return {
    band: plain || h < 1.1 ? null : bandOf(rng.fork('band'), h, owner === 'side' || owner === 'vacant' ? 0.12 : 0.42),
    skin, material, color, half: skin === 'brick' && h > 1.7 ? 0.11 : half, h,
    coping: skin === 'slabs' ? 'none' : rng.weighted(rough ? [['none', 5], ['bricks', 3], ['flat', 2]] : [['flat', 6], ['round', 2], ['bricks', 0.6], ['none', owner === 'side' ? 3 : 0.8]]),
    trim: rough ? rng.weighted(CAP) : plain ? shade(color, 0.92) : rng.chance(0.45) ? rng.weighted(TRIM) : shade(color, 0.96),
    pitch: skin === 'slabs' ? rng.range(1.9, 2.2) : skin === 'laterite' ? 0 : half < 0.07 ? rng.range(2.6, 3.3) : rng.chance(0.45) ? rng.range(2.6, 3.6) : 0,
    worn: Math.min(1, Math.max(0, rng.gaussian(owner === 'vacant' ? 0.55 : owner === 'side' ? 0.45 : 0.28, 0.25))),
  };
}

/** A gate in a fence hangs on two plain poles; `half`: of their thickness, `leaf`: what goes with the fence. */
export const POLES = Object.freeze({
  wire: { half: 0.06, material: 'concrete', color: 0xd8d2c6, leaf: 'bamboo' },
  bamboo: { half: 0.05, material: 'wood', color: 0xb9a58a, leaf: 'bamboo' },
  leaf: { half: 0.05, material: 'wood', color: 0xb9a58a, leaf: 'bamboo' },
  sheet: { half: 0.05, material: 'wood', color: 0xc9b896, leaf: 'sheet' },
});

/**
 * How one owner closes the front of his ground.
 * @param {string} id @param {{owner: string, yard: boolean, width: number, zone: string, density: number}} facts
 *   width: Infinity where the end is not known; grand: the stretch looks at Grand Road; garden: it is another
 *   side of a garden that lies there
 */
export function closureOf(id, { owner, yard, width, zone, density, grand = false, garden = false }) {
  const rng = new Rng('closure', id, grand || garden ? 'grand' : '');
  const pick = rng.fork('kind');
  if (garden && !grand) {
    // The same wall goes on around the corner, but nobody has painted it there.
    const { wall, steel, leaf } = closureOf(id, { owner, yard, width, zone, density, grand: true });
    const lime = shade(rng.fork('flank').weighted(LIME), 0.95);
    return { kind: 'wall', wall: { ...wall, skin: 'lime', color: lime, trim: lime, band: null, worn: Math.min(1, wall.worn * 2 + 0.2) }, steel, leaf, panel: 'bars', rng };
  }
  if (grand) {
    const size = owner === 'vacant' ? 'garden' : width < 0.75 ? 'slit' : width < 1.7 ? 'narrow' : width < 4.8 ? 'middle' : 'wide';
    const wall = wallStyle(rng.fork('wall'), 'garden', zone, size === 'garden' || size === 'wide' ? [1.85, 2.35] : [1.75, 2.1]);
    const paint = rng.fork('paint');
    Object.assign(wall, { skin: 'paint', material: 'plaster_stained', color: shade(paint.weighted(PEACH), paint.range(0.93, 1)), trim: shade(WHITE, paint.range(0.93, 1)), coping: 'flat', half: 0.115, pitch: paint.range(2.9, 3.7), worn: wall.worn * 0.6, band: null });
    const gate = rng.fork('gate');
    return { kind: pick.weighted(GRAND[size]), wall, steel: gate.weighted(STEEL), leaf: gate.weighted([['sheet', 6], ['bars', 4], ['scroll', 3]]), panel: 'bars', rng, garden: size === 'garden' };
  }
  let list;
  if (owner === 'vacant') list = density < 6 ? FALLOW : VACANT;
  else if (yard) list = YARD[owner] ?? YARD.rcc_house;
  else list = width < 0.75 ? GAP.slit : width < 1.7 ? GAP.narrow : width < 4.8 ? GAP.middle : GAP.wide;
  let kind = pick.weighted(list);
  // Reeds and bamboo belong to the edge of the town, not to its lanes.
  if (density > 26 && (kind === 'leaf' || kind === 'bamboo' || kind === 'wire')) kind = pick.chance(0.65) ? 'wall' : 'open';
  const wall = wallStyle(rng.fork('wall'), owner, zone, kind === 'grille' ? [0.5, 0.85] : kind === 'stub' ? STUB : kind === 'gate' || (!yard && owner !== 'vacant' && width < 1.7) ? [1.55, 2.05] : undefined);
  if (kind === 'grille' && (wall.skin === 'slabs' || wall.skin === 'brick' || wall.skin === 'laterite')) Object.assign(wall, { skin: 'paint', material: 'plaster_stained', color: rng.fork('low').weighted(PAINT), half: 0.09, coping: 'flat' });
  const gate = rng.fork('gate');
  return { kind, wall, steel: gate.weighted(STEEL), leaf: gate.weighted(owner === 'vacant' ? [['bars', 3], ['sheet', 3], ['bamboo', 2]] : [['sheet', 5], ['bars', 5], ['scroll', 3], ['wood', owner === 'sahi_house' ? 2 : 0.3]]), panel: gate.weighted([['bars', 6], ['jali', owner === 'hotel' ? 2 : 3.4], ['scroll', 3]]), rng };
}

/** The border between two plots, or null where there is only a ridge of earth. */
export function innerStyle(a, b, { vacant, zone, density }) {
  const id = a < b ? `${a}|${b}` : `${b}|${a}`;
  const rng = new Rng('inner', id);
  const kind = rng.weighted(vacant === 2 ? [['wall', 18], ['stub', 8], ['wire', 8], ['bamboo', 6], [null, density < 6 ? 130 : 50]] : vacant === 1 ? [['wall', 52], ['bamboo', 10], ['leaf', 5], ['wire', 5], ['sheet', 3], ['hedge', 5], [null, 20]] : [['wall', density > 26 ? 72 : 58], ['bamboo', 6], ['leaf', 5], ['sheet', 3], ['hedge', 6], [null, 18]]);
  if (!kind) return null;
  return { kind, wall: wallStyle(rng.fork('wall'), vacant ? 'vacant' : 'side', zone, kind === 'stub' ? STUB : undefined), steel: rng.weighted(STEEL), rng };
}
