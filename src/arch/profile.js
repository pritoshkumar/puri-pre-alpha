import { holdCoastalVolume, isCoastalUnknownLowRoof, UNKNOWN_COASTAL_ROOF_HEIGHT, UNKNOWN_COASTAL_ROOF_NOTE } from './coastal_hold.js';
// What kind of building stands on a footprint. Mapped values always win; everything else is an assumption drawn from the
// building's surroundings, repeatable because it is seeded by the street and by the building's id.
//
// Most footprints of the town carry no attributes at all. Their style therefore follows from the class of the street in
// front, the size and shape of the plot, the distance to its neighbours, to the temple, the sea and Bada Danda. The
// citable facts behind the numbers are in docs/references/architecture.md; the numbers themselves are modelled.

import { centroid } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { rgb, shade } from './pen.js';
import { PATTERNS } from './joinery.js';
import { oddOf } from './odd.js';
import { mappedCap } from './mapped_height.js';
import { SLOT, depthBehind, planOf } from './plan.js';
import { coatOf, distinct, placeOf, rhythmOf } from './rhythm.js';
import { quarterOf } from './town.js';
import { dealOf, firmOf } from './words.js';
import { plotsOf } from './row.js';
import { aged, finishes, soften } from './skin.js';
import { MAIN_STREETS, NOWHERE, wayOf } from './town.js';

export const STYLES = Object.freeze(['sahi_house', 'matha', 'lodge', 'rcc_house', 'shop_house', 'hotel', 'civic', 'shed', 'shrine']);

/** Special Heritage Zone limit reported for the Puri-Konark regulations; applied to modelled heights near the temple. */
const HERITAGE_LIMIT = 15;
const HERITAGE_RADIUS = 1000;

/** Storeys are never drawn lower than this, whatever a mapped height says. */
const MIN_STOREY = 2.4;

// Wall tints. They multiply a plaster texture that is itself a warm off-white.
//
// How often each kind of paint comes follows from counts on licensed photographs of Puri, made by the project's critic (docs/references/
// architecture.md): cream and ivory on more than half of the walls, yellow ochre on every sixth, white on every tenth, pale green
// and blue on some, pink on hardly any. The shades themselves are modelled.
const PAINTS = {
  cream: [[0xfff9ea, 3], [0xfcefd4, 3], [0xf8e6c2, 2.6], [0xf1e2c6, 2], [0xfdf0c8, 1.4], [0xeddcb8, 1.4]],
  ochre: [[0xe8bc84, 2.4], [0xeac898, 2.2], [0xddab72, 1.2], [0xf0d2a0, 1.6]],
  white: [[0xffffff, 2], [0xf2f1ea, 1.2]],
  cool: [[0xdae3d0, 1.5], [0xc6d4ba, 0.7], [0xcfdee4, 1.6], [0xb3cad6, 0.7]],
  pink: [[0xf2d3c2, 2], [0xe2b4a2, 1]],
};
/** Houses along one stretch of street share four hues: two creams and one of each of these. */
const THIRD = [['ochre', 60], ['white', 22], ['cream', 18]];
const FOURTH = [['cool', 40], ['white', 18], ['pink', 20], ['ochre', 12], ['cream', 10]];
/** Those who did not care for them. */
const LONER = [['cream', 56], ['ochre', 18], ['white', 10], ['cool', 11], ['pink', 5]];
/**
 * Bada Danda has had one coat since July 2026: light peach with white borders on nearly 300 buildings, says a press release;
 * ivory or pale pink, said the plan. A pale warm colour is well supported, the shade is not: this one, more yellow than pink, is
 * modelled after the reports. Which fronts were left out, one in five, is assumed as well.
 */
const GRAND_WALL = [247, 218, 200];
/** Share of fronts that kept what they had, by style, and what that is. */
const GRAND_OWN = {
  matha: [0.55, [['own', 5], ['stone', 4]]], civic: [0.36, [['own', 1]]], hotel: [0.3, [['tiles', 2], ['own', 2]]],
  lodge: [0.16, [['stone', 2], ['own', 5]]], shop_house: [0.15, [['brick', 3], ['tiles', 3], ['own', 7]]],
  rcc_house: [0.2, [['brick', 1], ['own', 3]]], sahi_house: [0.15, [['own', 1]]],
};
/** How the new paint ends at the corner to a side wall, which it was not meant for: with a torn edge, at the corner, or not at all. */
const GRAND_TURN = [['all', 5], ['edge', 45], ['corner', 50]];
/** Words for a large sign. Hotels and lodges are let to guests and to nobody else. */
function firmFor(style, deal, main) {
  const card = main ? firmOf(deal, main.L) : null;
  return (style === 'hotel' || style === 'lodge') && card?.trade !== 'lodging' ? null : card;
}

/** Second wall colours: of frames, columns, painted panels. */
const ACCENTS = [[0xb5533c, 1.4], [0x3f7f9f, 1.2], [0x4f8f66, 1.1], [0x8a3f52, 0.9], [0xe08f45, 1.3], [0x8f8d86, 0.9], [0xf0c65a, 1], [0x8a72a8, 0.5], [0xffffff, 1.6], [0x9f6a45, 0.9]];
const WHITE = 0xffffff;
const CEMENT = 0xc9c5b8;

const TRIMS = [[WHITE, 3], [0x9a4a3a, 1.6], [0x8f6242, 0.8], [0x4f8a66, 0.9], [0x4c83b4, 1], [0xe0a552, 0.8], [0x7f7d76, 0.8]];
const JOINERY = [[0x2f6e50, 2], [0x2d6da6, 2], [0x2f9297, 1.1], [0x74462c, 2.4], [0x83332c, 1.4], [0xf4f0e6, 0.8], [0x8b8f90, 0.7]];
const GRILLES = [[0x3b3d40, 2], [0xf2f2ee, 1.6], [0x35674c, 0.9], [0x7c3730, 1], [0x9aa0a4, 1.2], [0x2f5f8e, 0.7]];
const SHUTTERS = [[0x5e88a8, 2], [0x2f73a4, 1.6], [0x3f8262, 1.2], [0x94423a, 1.4], [0xffffff, 1.6], [0xd9bd62, 0.5], [0x767c80, 1]];
const BASES = [[0x9b5547, 2], [0x8d8a80, 2.4], [0x6d7a86, 0.8], [0x5f4a40, 0.7], [0x7d9a8b, 0.5]];

/** Height of the edge of a flat roof above the terrace, by type (metres). */
const PARAPET = { plain: 0.9, rail: 0.95, pierced: 0.85, baluster: 0.9, merlon: 0.95, zigzag: 0.85, crest: 0.8, bare: 0.3, slab: 0.12 };

/**
 * The map only looks 25 m ahead for the street of a wall. Bada Danda is wider than that, so walls that look onto it with
 * nothing in front of them count as fronts too.
 */
function faceGrandRoad(plan, town) {
  for (const w of plan.walls) {
    if (!town.grandRoad || w.L < 1.2 || !(w.kind === 'open' || w.kind === 'front')) continue;
    if (w.kind === 'front' && town.street(w.seg)?.grand) continue;
    const road = town.grandRoad(w.f.ox + (w.f.ux * w.L) / 2, w.f.oz + (w.f.uz * w.L) / 2);
    if (!road || road.dx * w.f.nx + road.dz * w.f.nz < 0.7) continue;
    // The free distance is only known up to 10 m.
    if (w.clear < Math.min(9.9, road.dist - 6)) continue;
    w.kind = 'front';
    w.seg = road.seg;
    w.dist = road.dist;
  }
}

/** Metres by which a more important street may be farther away and still get the entrance. */
const PULL = { trunk: 9, primary: 9, secondary: 8, tertiary: 6, unclassified: 2, residential: 1.5, living_street: 1 };

/**
 * The wall with the entrance: towards Bada Danda, else the nearest street that matters, else where there is most room.
 * @returns {import('./plan.js').Wall | null} null when every wall is closed in
 */
export function mainWall(plan, town = NOWHERE) {
  let best = null;
  let score = Infinity;
  for (const w of plan.walls) {
    if (w.kind !== 'front') continue;
    const street = town.street(w.seg);
    const pull = street?.grand ? 100 : (PULL[street?.cls ?? w.cls] ?? 0);
    const s = w.dist - pull + (w.L < 2.2 ? 5 : 0) + (w.clear < 1.2 ? 3 : 0) + w.i * 1e-3;
    if (s < score) [best, score] = [w, s];
  }
  if (best) return best;
  for (const w of plan.walls) {
    if (w.kind !== 'open') continue;
    const s = -Math.min(w.clear, 8) + (w.L < 2 ? 6 : 0) + (w.L > 10 ? 1.5 : 0) + w.i * 1e-3;
    if (s < score) [best, score] = [w, s];
  }
  return best;
}

/** Style of an unattributed building. All weights are assumptions. */
function guessStyle(rng, { area, plan, zone, grand, trades, free, traditional, seaside }) {
  if (area < 8 || plan.short < 1.9) return 'shed';
  if (zone === 'old_town' && free && !trades && area < 24 && plan.short > 2.3 && plan.long < plan.short * 1.5 && rng.chance(0.06)) return 'shrine';
  const beach = zone === 'beach';
  const old = zone === 'old_town';
  const pick = (entries) => rng.weighted(entries.filter(([, w]) => w > 0));
  if (grand) {
    if (area < 35) return pick([['shop_house', 5], ['lodge', 0.6], ['shed', 0.3]]);
    if (area < 140) return pick([['shop_house', 4], ['lodge', 3.2], ['rcc_house', 0.4]]);
    if (area < 350) return pick([['shop_house', 2.8], ['lodge', 3.8], ['matha', 0.6], ['hotel', 0.8]]);
    return pick([['lodge', 3.2], ['matha', 1.3], ['hotel', 1], ['shop_house', 1.8], ['civic', 0.7]]);
  }
  if (trades) {
    if (area < 22) return pick([['shop_house', 4], ['shed', 2]]);
    if (area < 140) return pick([['shop_house', 6], ['lodge', old ? 1.3 : 0.4], ['rcc_house', 0.8]]);
    if (area < 350) return pick([['shop_house', 4.5], ['lodge', old ? 1.6 : 0.6], ['hotel', beach ? 3 : 0.7], ['rcc_house', 0.7]]);
    return pick([['hotel', beach ? 5 : 1.5], ['shop_house', 3], ['civic', 1.2], ['lodge', 0.8], ['matha', old ? 0.6 : 0]]);
  }
  if (seaside) return pick([['hotel', 9], ['lodge', 0.7], ['rcc_house', 0.6]]);
  if (beach) {
    if (area < 45) return pick([['shed', 1], ['sahi_house', 2], ['rcc_house', 2.8]]);
    if (area < 170) return pick([['rcc_house', 4.6], ['hotel', 0.8], ['sahi_house', 0.6], ['lodge', 0.3]]);
    if (area < 450) return pick([['hotel', 3.2], ['rcc_house', 2], ['civic', 0.2]]);
    return pick([['hotel', 5], ['civic', 0.8]]);
  }
  if (old) {
    if (area < 20) return pick([['sahi_house', 2], ['shed', 0.9], ['rcc_house', 1.5]]);
    if (area < 140) return pick([['sahi_house', Math.max(0.6, 2.8 + traditional * 7)], ['rcc_house', 3.6], ['lodge', 0.15]]);
    if (area < 350) return pick([['rcc_house', 2.8], ['sahi_house', 1], ['lodge', 0.8], ['matha', 0.3]]);
    return pick([['matha', 0.9], ['lodge', 1.4], ['rcc_house', 1.5], ['civic', 1]]);
  }
  if (area < 20) return pick([['shed', 1.4], ['rcc_house', 1.8], ['sahi_house', 0.9]]);
  if (area < 140) return pick([['rcc_house', 6], ['sahi_house', Math.max(0.3, 0.9 + traditional * 3)]]);
  if (area < 350) return pick([['rcc_house', 5], ['hotel', 0.3], ['civic', 0.3]]);
  return pick([['civic', 1.6], ['rcc_house', 1.6], ['hotel', 0.5], ['shed', 0.8]]);
}

/** Style of a building whose use is mapped. */
function styleOfUse(use, rng, { area, tags, name, trades, zone, traditional }) {
  switch (use) {
    case 'religious': {
      // Only Hindu places get temple or matha forms; every other house of worship stays a plain hall.
      const other = tags.religion && tags.religion !== 'hindu';
      if (other || ['mosque', 'church', 'chapel', 'cathedral', 'gurudwara', 'synagogue'].includes(tags.building)) return 'civic';
      return area < 60 && !/\b(math|matha|mutt|monastery)\b/i.test(`${name} ${tags.amenity}`) ? 'shrine' : 'matha';
    }
    case 'hotel':
      return area < 220 && rng.chance(zone === 'beach' ? 0.15 : 0.4) ? 'lodge' : 'hotel';
    case 'commercial':
    case 'mixed':
      return area < 9 ? 'shed' : 'shop_house';
    case 'residential':
      return area < 160 && rng.chance((zone === 'old_town' ? 0.45 : 0.15) + traditional * 0.6) ? 'sahi_house' : trades && use !== 'residential' ? 'shop_house' : 'rcc_house';
    case 'civic':
    case 'school':
    case 'hospital':
    case 'transport':
      return area < 9 ? 'shed' : 'civic';
    case 'industrial':
    case 'shed':
      return 'shed';
    default:
      return null;
  }
}

/**
 * The first rows behind the beach are hotels of three to five storeys, as on the photograph that the critic compared. The shore
 * line lies some 55 m from the beach road, so this is about 120 m from the sand; `area`: square metres of ground from which on.
 */
const SEA_FRONT = { reach: 175, area: 120 };

const LEVELS = {
  sahi_house: [[1, 78], [2, 22]],
  matha: [[1, 34], [2, 60], [3, 6]],
  lodge: [[2, 62], [3, 38]],
  civic: [[1, 28], [2, 46], [3, 26]],
  shed: [[1, 1]],
  shrine: [[1, 1]],
};

function guessLevels(rng, style, { area, plan, zone, grand, busy, lift, seaside }) {
  let table = LEVELS[style];
  const high = seaside && ['hotel', 'lodge', 'rcc_house', 'shop_house'].includes(style);
  if (high) table = area < 170 ? [[3, 58], [4, 34], [5, 8]] : [[3, 32], [4, 42], [5, 26]];
  else if (style === 'hotel') table = area < 150 ? [[2, 30], [3, 50], [4, 20]] : area < 500 ? [[3, 35], [4, 45], [5, 20]] : [[4, 45], [5, 40], [6, 15]];
  else if (!table && grand) table = area < 40 ? [[1, 8], [2, 70], [3, 22]] : [[2, 34], [3, 48], [4, 18]];
  else if (!table && busy) table = area < 40 ? [[1, 40], [2, 50], [3, 10]] : [[1, 16], [2, 42], [3, 30], [4, 12]];
  else if (!table) table = area < 30 ? [[1, 74], [2, 26]] : area < 75 ? [[1, 38], [2, 46], [3, 16]] : [[1, 24], [2, 45], [3, 26], [4, 5]];
  // Neighbours on one street lean the same way.
  const biased = rng.float() + lift * 0.6;
  let total = 0;
  for (const [, w] of table) total += w;
  let r = Math.max(0, Math.min(0.999, biased)) * total;
  let levels = table[table.length - 1][0];
  for (const [n, w] of table) {
    r -= w;
    if (r < 0) {
      levels = n;
      break;
    }
  }
  // Nobody builds a tower on a hut-sized plot.
  const slender = Math.max(1, Math.floor((plan.short * 2.6 + 1) / 3));
  if (!high && (zone !== 'beach' || style !== 'hotel')) levels = Math.min(levels, Math.max(slender, 1));
  return levels;
}

/** Facade vocabulary of a style. Every entry is a choice between forms known from the town, not a record of a building. */
function chooseLook(style, rng, { grand, trades, levels, main, plan, worn }) {
  const pick = (...entries) => rng.weighted(entries);
  const wide = main ? main.L : 0;
  const room = main ? main.clear : 0;
  switch (style) {
    case 'sahi_house':
      return {
        ground: pick(['verandah', 9], ['plain', 1]), upper: pick(['windows', 5], ['loggia', 3], ['balcony', 1.5]),
        window: pick(['bars', 5], ['leaves', 4]), door: 'plank', shades: pick(['none', 5], ['each', 3]),
        parapet: pick(['plain', 6], ['pierced', 1.5], ['merlon', 1], ['slab', 2]), rail: 'wood',
        post: pick(['timber', 3.5], ['square', 4.5], ['round', 2]), arch: null, cornice: rng.chance(0.25), module: 2.2, mural: rng.chance(0.4),
      };
    case 'matha':
      return {
        ground: wide > 4 ? pick(['verandah', 8], ['plain', 2]) : 'plain', upper: pick(['windows', 6], ['arcade', 4]),
        window: 'leaves', door: 'plank', shades: pick(['none', 3], ['each', 1]),
        parapet: pick(['merlon', 4.5], ['pierced', 2.5], ['crest', 2], ['plain', 1]), rail: 'baluster',
        post: 'square', arch: pick(['cusped', 5.5], ['round', 3], ['segment', 1.5]), cornice: true, module: 2.5, mural: rng.chance(0.5),
      };
    case 'lodge':
      return {
        ground: trades ? pick(['shops', 8], ['verandah', 2]) : pick(['verandah', 7], ['plain', 3]), upper: pick(['arcade', 4], ['windows', 4], ['loggia', 1.6]),
        window: 'leaves', door: 'panel', shades: pick(['none', 3], ['each', 2]),
        parapet: pick(['pierced', 3], ['baluster', 2.5], ['merlon', 1.8], ['crest', 1.6], ['zigzag', 1]), rail: pick(['baluster', 4], ['steel', 3], ['wood', 1]),
        post: pick(['square', 6], ['round', 4]), arch: pick(['round', 5], ['cusped', 3], ['segment', 2]), cornice: true, module: 2.2, mural: false,
      };
    case 'shop_house':
      return {
        ground: trades || grand ? 'shops' : 'plain', upper: pick(['windows', 4], ['balcony', room > 3 ? 3.6 : 0.8], ['loggia', 1.4], ['ribbon', 1.6]),
        window: pick(['grille', 6], ['sliding', 3.4], ['leaves', 1]), door: 'panel', shades: pick(['each', 4], ['band', 4], ['frame', 1.6]),
        parapet: pick(['plain', 4.6], ['rail', 1.2], ['pierced', 1.2], ['zigzag', grand ? 1.2 : 0.5], ['slab', 1], ['bare', grand ? 0 : 1], ['baluster', 0.7]),
        rail: pick(['steel', 3.6], ['wall', 3.4], ['pipes', 1.8], ['baluster', 1], ['cage', grand ? 0.2 : 1]),
        post: 'square', arch: null, cornice: rng.chance(0.3), module: 2.7, mural: false,
      };
    case 'hotel':
      return {
        ground: trades && rng.chance(0.35) ? 'shops' : 'lobby', upper: pick(['balcony', 5], ['loggia', 2.4], ['windows', 1.6], ['ribbon', 1.6]),
        window: 'sliding', door: 'glass', shades: pick(['band', 4], ['each', 2], ['frame', 3]),
        parapet: pick(['plain', 6], ['rail', 3], ['slab', 1]), rail: pick(['steel', 3], ['pipes', 3], ['wall', 2.4], ['baluster', 0.8]),
        post: 'square', arch: null, cornice: false, module: 3.4, mural: false,
      };
    case 'civic':
      return {
        ground: wide > 7 ? pick(['verandah', 6], ['plain', 4]) : 'plain', upper: levels > 1 ? pick(['loggia', 5], ['ribbon', 3], ['windows', 3]) : 'windows',
        window: 'grille', door: 'panel', shades: pick(['band', 5], ['each', 3]), parapet: pick(['plain', 7], ['slab', 2.4]), rail: 'wall',
        post: 'square', arch: null, cornice: false, module: 3.1, mural: false,
      };
    case 'shed':
    case 'shrine':
      return {
        ground: trades ? 'shops' : 'plain', upper: 'windows', window: 'bars', door: 'plank', shades: 'none', parapet: 'slab', rail: 'wood', post: 'timber',
        arch: null, cornice: false, module: 2.6, mural: false,
      };
    default:
      return {
        ground: wide > 3 && plan.area > 34 ? pick(['verandah', 6.4], ['plain', 3.6]) : 'plain',
        upper: pick(['balcony', room > 3 ? 4.8 : 1.4], ['loggia', 2.6], ['windows', 2.6]),
        window: pick(['grille', 7], ['sliding', 2.4], ['leaves', 0.8]), door: pick(['panel', 7], ['flush', 3]), shades: pick(['each', 5.5], ['band', 2.6], ['frame', 1.8]),
        parapet: pick(['plain', 3.4], ['rail', 2], ['pierced', 1.6], ['baluster', 0.8], ['slab', 1.4], ['bare', worn ? 2 : 0.8]),
        rail: pick(['steel', 4], ['wall', 2.6], ['pipes', 1.5], ['baluster', 1.1], ['cage', 1.4]),
        post: 'square', arch: null, cornice: rng.chance(0.15), module: 2.6, mural: rng.chance(0.05),
      };
  }
}

/** '#rgb', '#rrggbb' or one of the plain colour names that occur in building:colour. */
function parseColour(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex) return Number.parseInt(hex.length === 3 ? [...hex].map((ch) => ch + ch).join('') : hex, 16);
  const named = { white: 0xffffff, cream: 0xfff4d6, beige: 0xf0e2c0, yellow: 0xf6d968, orange: 0xf0a050, pink: 0xf4bcb6, red: 0xb8483c, maroon: 0x8a3a30, brown: 0x8a6244, green: 0x8fc07c, blue: 0x7fb2dc, grey: 0xb4b2ac, gray: 0xb4b2ac, black: 0x3a3a3a };
  return named[text] ?? null;
}

/** A mapped colour is the visible colour; the tint has to undo the off-white of the plaster it multiplies. */
const PLASTER = 0xe9e2d2;
const asTint = (c) => {
  const f = (s) => Math.min(255, Math.round((((c >> s) & 255) * 255) / ((PLASTER >> s) & 255)));
  return (f(16) << 16) | (f(8) << 8) | f(0);
};

/**
 * Everything the generator needs to know about a building, as plain values, plus `src`: the source class of each value
 * that is not simply modelled. A long outline has a `row` of houses, each with its building, plan and description.
 */
export function describe(building, plan, town = NOWHERE) {
  const { part } = building;
  /** Description of the institution that this is a part of. */
  const kin = part?.kin ?? null;
  const rng = part ? new Rng('arch', building.id, part.n) : new Rng('arch', building.id);
  const [x, z] = centroid(plan.ring);
  const tags = building.tags ?? {};
  const src = {};
  const area = plan.area;
  faceGrandRoad(plan, town);
  const main = mainWall(plan, town);
  const street = main ? town.street(main.seg) : null;
  const cls = street?.cls ?? main?.cls ?? null;
  const grand = Boolean(street?.grand);
  const major = MAIN_STREETS.has(cls);

  const zone = grand ? 'grand_road' : quarterOf(town, x, z);

  // What neighbours have in common. Long streets change character every couple of hundred metres.
  const near = new Rng('street', main?.seg ? wayOf(main.seg) : 'block', Math.round(x / 190), Math.round(z / 190));
  const bustle = near.float();
  const lift = near.range(-0.32, 0.32);
  const traditional = near.range(-0.25, 0.25);
  const storeyHeight = near.range(2.95, 3.2);
  const commonPlinth = near.range(0.3, 0.62);

  // Lanes come in two kinds: quiet residential ones, and mixed streets with shops below and homes above.
  const narrow = street?.width !== undefined && street?.width !== null ? street.width < 4 : false;
  const mixedShare = { old_town: 0.46, beach: 0.5, town: 0.24, grand_road: 1 }[zone] * (narrow ? 0.4 : 1);
  const onStreet = main?.kind === 'front' && main.clear > 1.5 && main.L > 1.9;
  let trades = false;
  if (onStreet && (grand || main.dist < (major ? 26 : 11))) {
    trades = rng.chance(grand ? 0.93 : major ? 0.74 : bustle < mixedShare ? 0.58 : 0.07);
  }

  // Style.
  const free = plan.walls.every((w) => w.clear > SLOT);
  const seaside = !grand && area > SEA_FRONT.area && town.toSea(x, z) < SEA_FRONT.reach;
  const facts = { area, plan, zone, grand, seaside, trades, free, traditional, tags, name: building.name?.en ?? '', main, busy: major && onStreet, lift };
  let style = building.use ? styleOfUse(building.use, rng, facts) : null;
  if (style) src.use = building.src ?? 'osm';
  else style = guessStyle(rng, facts);
  if (kin) style = kin.style;
  if (!main && ['matha', 'lodge', 'hotel', 'shop_house', 'civic'].includes(style)) style = 'rcc_house';
  if (!plan.sound || (plan.short < 1.5 && style !== 'shed')) style = 'shed';
  if (building.use && ['commercial', 'mixed'].includes(building.use) && onStreet) trades = true;

  // Storeys and heights.
  let levels = guessLevels(rng, style, facts);
  const setbackDraw = rng.float();
  let setback = false;
  if (Number.isFinite(building.levels) && building.levels >= 1) {
    levels = Math.min(40, Math.ceil(building.levels));
    setback = building.levels % 1 > 0.2;
    src.levels = building.src ?? 'osm';
  } else if (part && style !== 'shed') levels = kin || part.tall ? part.most : Math.min(part.most, Math.max(levels, part.most - 2, 1));
  const mappedHeight = Number.isFinite(building.height) && building.height > 1 ? building.height : null;
  const worn = rng.chance(0.3);
  let condition = Math.max(0.05, Math.min(1, rng.gaussian(0.5, 0.2)));
  const look = chooseLook(style, rng, { ...facts, levels, worn });
  if (grand && ['bare'].includes(look.parapet)) look.parapet = 'plain';
  if (kin) {
    look.parapet = kin.look.parapet;
    // One entrance; beside it there are shops or rooms.
    if (style === 'hotel') look.ground = part.gate ? 'lobby' : trades ? 'shops' : 'plain';
    else look.ground = kin.look.ground;
  }

  /** What makes this house stand out, if anything does. */
  let odd = kin || !main || !plan.sound ? null : oddOf(new Rng(rng.seed, 'odd'), { style, levels, area, look, scheme: grand, mapped: mappedHeight !== null || tags['building:colour'] !== undefined });
  if (odd === 'site') look.parapet = 'bare';

  let first = { sahi_house: 2.75, matha: 3.9, lodge: 3.7, hotel: 3.8, civic: 3.6, shed: 2.7, shrine: 2.4 }[style] ?? storeyHeight + 0.05;
  let upper = { sahi_house: 2.7, matha: 3.6, lodge: 3.5, hotel: 3.1, civic: 3.4 }[style] ?? storeyHeight;
  if (look.ground === 'shops' && style !== 'shed') first = Math.max(first, 3.45);
  first *= rng.range(0.97, 1.04);
  let plinth = { matha: 0.78, lodge: 0.55, civic: 0.6, hotel: 0.35, shed: 0.18, shrine: 0.32 }[style] ?? commonPlinth;
  if (style === 'sahi_house') plinth = Math.min(0.85, plinth + 0.12);
  if (look.ground === 'shops') plinth = Math.min(plinth, 0.3);
  plinth = Math.max(0.2, plinth + rng.range(-0.05, 0.05));
  if (style === 'shrine') plinth = Math.min(0.33, plinth); // One step up from the street.
  if (kin) ({ first, upper, plinth } = kin);

  // Roof.
  let roof = 'terrace';
  if (style === 'sahi_house' && !grand && area < 150 && plan.short < 9) {
    roof = levels === 1 ? rng.weighted([['tile', 46], ['sheet', 16], ['thatch', zone === 'old_town' ? 2 : 7], ['terrace', 34]]) : rng.weighted([['tile', 36], ['sheet', 10], ['terrace', 54]]);
  } else if (style === 'shed') {
    roof = rng.weighted([['sheet', 70], ['tile', 8], ['thatch', zone === 'beach' ? 14 : 4], ['terrace', zone === 'beach' ? 6 : 16]]);
    if (area > 260 || plan.short > 14) roof = rng.chance(0.7) ? 'sheet' : 'terrace';
  } else if (style === 'shrine') roof = 'shrine';
  const mappedRoof = tags['roof:shape'] ?? null;
  let hip = free && rng.chance(0.55);
  if (mappedRoof && style !== 'shrine') {
    if (mappedRoof === 'flat') roof = 'terrace';
    else if (['hipped', 'pyramidal', 'gabled', 'half-hipped', 'skillion'].includes(mappedRoof) && roof === 'terrace' && levels > 0) roof = 'tile';
    hip = ['hipped', 'pyramidal', 'half-hipped'].includes(mappedRoof);
    src.roof = building.src ?? 'osm';
  }
  if (!plan.sound) roof = 'terrace';

  let parapet = roof === 'terrace' ? PARAPET[look.parapet] : 0;
  const pitched = roof === 'tile' || roof === 'thatch' || roof === 'sheet';
  if (mappedHeight !== null) {
    // The mapped height reaches to the top of the building. A pitched roof takes its share later, in massing.
    const available = mappedHeight - plinth - parapet - (pitched ? Math.min(2, plan.short * 0.25) : 0);
    const share = first + (levels - 1) * upper;
    if (!src.levels) levels = Math.max(1, Math.min(40, Math.round((available - first) / upper) + 1));
    const scale = available / (first + (levels - 1) * upper);
    if (Math.min(first, levels > 1 ? upper : first) * scale >= MIN_STOREY) {
      first *= scale;
      upper *= scale;
      src.height = building.src ?? 'osm';
    } else if (levels === 1 && !src.levels) {
      // Lower than any storey with a door: a low structure. Keep the height, whatever it is.
      first = Math.max(0.6, mappedHeight - plinth - parapet);
      src.height = building.src ?? 'osm';
    } else {
      // Storeys and height contradict each other. The storeys were counted, the height was estimated.
      const least = MIN_STOREY / Math.min(first, upper);
      first *= least;
      upper *= least;
      src.conflict = `mapped height ${mappedHeight} m leaves less than ${MIN_STOREY} m for each of ${levels} mapped storeys (${share.toFixed(1)} m modelled)`;
    }
  } else if (!src.levels && town.toTemple(x, z) < HERITAGE_RADIUS) {
    while (levels > 1 && plinth + first + (levels - 1) * upper + parapet > HERITAGE_LIMIT) levels--;
  }
  if (odd === 'site' && levels < 2) odd = null;
  const behind = main ? depthBehind(plan, main) : 0;
  if (!setback) setback = levels >= 2 && roof === 'terrace' && behind > 7 && ['rcc_house', 'shop_house'].includes(style) && setbackDraw < 0.3;
  setback = setback && levels >= 2 && roof === 'terrace' && behind > 5 && mappedHeight === null;
  if (setback && look.parapet === 'slab') {
    look.parapet = 'plain';
    parapet = PARAPET.plain;
  }

  // Windows, shades and railings by the place along the street, so that no two fronts nearby are the same.
  const place = placeOf(town, main, x, z);
  const deal = dealOf(town, place, main, zone);
  /** shutters of upright boards instead of panels */
  look.planks = rng.fork('planks').chance({ sahi_house: 0.75, matha: 0.6, lodge: 0.5 }[style] ?? 0.42);
  const cage = look.rail === 'cage';
  Object.assign(look, rhythmOf(style, place.digits), { cage });

  // Paint. Houses along one stretch of street share a few hues, never the same one side by side.
  const paint = rng.fork('paint');
  const stretch = new Rng('hues', place.street, Math.floor(place.s / 190), zone);
  const hues = distinct(stretch, PAINTS.cream, 2);
  for (const list of [THIRD, FOURTH]) hues.push(distinct(stretch, PAINTS[stretch.weighted(list)].filter(([c]) => !hues.includes(c)), 1)[0]);
  const commonTrim = stretch.weighted(TRIMS);
  const coat = coatOf(place);
  let wall = paint.chance(0.84) ? hues[coat] : paint.weighted(PAINTS[paint.weighted(LONER)]);
  let trim = paint.chance(0.6) ? commonTrim : paint.weighted(TRIMS);
  if (style === 'matha' && !grand) {
    wall = paint.weighted([[0xfffcf2, 4], [0xfcefd4, 3], [0xf0d2a0, 2], [0xe8bc84, 1.4]]);
    trim = paint.weighted([[0x9a4a3a, 4], [WHITE, 2], [0x4f8a66, 1], [0xe0a552, 1.4]]);
  } else if (style === 'civic') {
    wall = paint.weighted([[0xfcefd4, 4], [0xf8e6c2, 2.4], [0xffffff, 1], [0xeac898, 1.4]]);
    trim = paint.weighted([[0x9a4a3a, 4], [0x8f6242, 1], [WHITE, 1.4], [0x4c83b4, 0.8]]);
  }
  if (style === 'shrine') {
    wall = paint.weighted([[0xffffff, 4], [0xffdf9e, 2], [0xffc79a, 1.4], [0xf6e6c4, 1]]);
    trim = paint.weighted([[0xb5432f, 4], [0xd98a2b, 2], [0x9a4a3a, 1]]);
  }
  const mappedColour = parseColour(tags['building:colour']);
  if (mappedColour !== null) {
    wall = asTint(mappedColour);
    src.colour = building.src ?? 'osm';
  }
  if (kin) [wall, trim] = [kin.palette.wall, kin.palette.otherTrim];
  wall = shade(wall, paint.range(0.94, 1));
  const concrete = ['rcc_house', 'shop_house'].includes(style);
  if (src.colour === undefined) wall = soften(wall);
  trim = soften(trim);
  const [kept, instead] = GRAND_OWN[style] ?? [1, [['own', 1]]];
  /** What the front on Bada Danda wears: the common coat (`scheme`), `stone`, `tiles`, `brick` or its `own` old paint. */
  let scheme = !grand || mappedColour !== null ? null : paint.chance(kept) ? paint.weighted(instead) : 'scheme';
  if (kin && grand) scheme = kin.scheme;
  const common = scheme === 'scheme';
  if (scheme !== null && !common) condition = Math.max(condition, paint.range(0.4, 0.8));
  /** Five months and one monsoon: dust, first streaks. */
  const fresh = common ? paint.range(0.13, 0.28) : condition;
  // Bare cement takes the place of one of the hues now and then, so that no two such houses stand side by side.
  const bare = src.colour === undefined && scheme === null && concrete && paint.chance(0.48) && coat === 0;
  if (bare) {
    wall = shade(CEMENT, paint.range(0.9, 1.05));
    trim = paint.chance(0.6) ? CEMENT : trim;
  }
  if (trim === wall || (trim === WHITE && wall === WHITE)) trim = 0xe0a552;
  if (src.colour === undefined && !kin) wall = aged(wall, condition);
  // Every house mixed its own bucket, a little more or less yellow, and some have gathered more dust than others.
  const front = common ? shade(rgb(GRAND_WALL[0], GRAND_WALL[1] + paint.range(-3, 4), GRAND_WALL[2] + paint.range(-8, 8)), paint.range(0.91, 1)) : wall;
  if (!kin) trim = aged(trim, condition * 0.7);
  const strong = (list) => soften(paint.weighted(list));
  const palette = {
    /** walls towards the main street */
    front,
    /** all other walls that can be seen, and what stands on the roof */
    wall,
    trim: common ? 0xfbfaf6 : trim,
    otherTrim: trim,
    accent: common ? 0xfbfaf6 : aged(strong(ACCENTS), condition * 0.7),
    base: aged(strong(BASES), condition * 0.6),
    joinery: aged(strong(JOINERY), condition * 0.6),
    door: strong(JOINERY),
    grille: strong(GRILLES),
    shutters: [aged(strong(SHUTTERS), condition * 0.8), aged(strong(SHUTTERS), condition * 0.8)],
    roof: parseColour(tags['roof:colour']) ?? paint.weighted([[WHITE, 3], [0x9fb6c4, 1], [0x5f86a6, 1], [0xb06a55, 0.8], [0x6f8f78, 0.6]]),
  };

  if (kin) for (const key of ['joinery', 'door', 'grille', 'base', 'accent']) palette[key] = kin.palette[key];

  // The common coat covers what faces Bada Danda, and on some houses the sides that can be seen from there.
  const turn = common ? paint.weighted(GRAND_TURN) : null;
  const painted = plan.walls.map((w) => {
    if (!common || !main) return false;
    if (w === main) return true;
    if (w.kind === 'front' && town.street(w.seg)?.grand) return true;
    const ahead = w.f.nx * main.f.nx + w.f.nz * main.f.nz;
    if (w.kind === 'open' && ahead > 0.85) return true;
    return turn === 'all' && ahead > -0.4 && (w.kind === 'open' || w.kind === 'front' || w.open?.length > 0);
  });
  const skin = rng.fork('skin');
  palette.tiles = skin.pick([0xf3ead8, 0xe6dccb, 0xc9a98c, 0xa9b6b8, 0xd7c3b4, 0xb7a08a]);
  let body = 'plaster';
  if (style === 'shed') body = skin.weighted([['metal_sheet', 4], ['brick', 2.4], ['plaster', 3], ['wood', 1]]);
  else if (style === 'sahi_house' && skin.chance(0.06)) body = 'laterite';
  if (body === 'brick' || body === 'laterite' || body === 'wood') palette.wall = palette.front = shade(WHITE, skin.range(0.88, 1));
  else if (body === 'metal_sheet') palette.wall = palette.front = skin.weighted([[0xffffff, 3], [0x7fa7c4, 1.6], [0x6f9f86, 1], [0xb9705c, 0.8]]);
  /** Finish of storey k of a wall, see skin.js. */
  const skinOf = finishes({ seed: kin?.seed ?? rng.seed, style, levels, wear: condition, fresh, body, scheme, painted, keep: src.colour !== undefined, bare, site: odd === 'site', palette });
  /** Is this wall in the common coat of Bada Danda? Strips without a wall on the outline belong to upper storeys that stand back. */
  const inCoat = (s) => (s.i < 0 ? common : painted[s.i]);

  /** What people have put on their flat roof. A mapped height leaves no room for more rooms up there. */
  function roofOf() {
    const above = rng.fork('terrace');
    const used = roof === 'terrace' && !['shed', 'shrine'].includes(style);
    const homes = ['rcc_house', 'shop_house', 'sahi_house', 'lodge'].includes(style);
    const more = style === 'hotel' ? above.int(1, 3) : area > 110 && above.chance(0.5) ? 1 : 0;
    const stands = mappedHeight === null;
    return {
      stairHead: (above.chance(levels === 1 ? 0.45 : 0.78) || odd === 'tower') && used && stands && area > 28 && odd !== 'site',
      tanks: above.chance(area > 24 ? 0.9 : 0.5) && used && area > 14 && !['matha'].includes(style) ? 1 + more : 0,
      roofShed: above.chance(0.16) && used && stands && homes && area > 60 && !grand,
      dish: above.chance(0.42) && used && !['matha', 'civic'].includes(style),
      washing: (above.chance(grand ? 0.2 : 0.38) || odd === 'cloths') && used && homes && odd !== 'site',
      antenna: above.chance(0.14) && used && homes,
      stubs: (above.chance(worn ? 0.6 : 0.28) || odd === 'site') && used && ['rcc_house', 'shop_house'].includes(style) && scheme !== 'scheme',
      outsideStair: above.chance(0.34) && used && !grand && ['rcc_house', 'shop_house'].includes(style),
    };
  }
  const p = {
    painted, skinOf, place, scheme, turn, odd,
    /** where trades and words are dealt out along the street, and those that a large sign of the house may have */
    deal, firm: firmFor(style, deal, main),
    /** how weathered a wall is, 0 to 1: new paint on the front does not make the sides younger */
    wear: (s) => (inCoat(s) ? fresh : condition),
    inCoat,
    /** metres to the nearest carriageway or path from a point, and whether vehicles use it */
    toKerb: town.toKerb ?? (() => null), onWay: town.onWay ?? (() => false),
    trimColour: (s) => (inCoat(s) ? palette.trim : palette.otherTrim),
    plinthSkin: style === 'sahi_house' ? skin.weighted([['stone_khondalite', 4], ['laterite', 3], ['plaster', 4]]) : style === 'matha' || style === 'lodge' ? skin.weighted([['stone_khondalite', 5], ['plaster', 3]]) : 'plaster',
    /** height of a painted dado, 0 without one */
    dado: !grand && ['sahi_house', 'rcc_house', 'civic', 'lodge'].includes(style) && skin.chance(0.45) ? skin.range(0.75, 1) : 0,
    /** floor lines picked out in the second colour */
    band: skin.chance(0.55) || common, coping: skin.chance(0.6) || common,
    pattern: skin.weighted(PATTERNS),
    /** plank doors of bare wood instead of painted ones */
    varnish: look.door === 'plank' && rng.seed % 3 === 0,
    roofColour: roof === 'sheet' ? skin.weighted([[0xffffff, 4], [0xc9b9a8, 2], [0x7fa7c4, 1.5], [0xb9705c, 1.2]]) : shade(WHITE, skin.range(0.82, 1.05)),
    x, z, zone, grand, main, cls, trades, style, levels, first, upper, plinth, look, palette, condition, worn, roof, hip, parapet, setback, src,
    seed: rng.seed, temple: town.temple ?? null,
    /** what the address on its shop boards says */
    address: grand ? 'danda' : (street?.address ?? 'puri'),
    height: mappedHeight,
    ...roofOf(),
    /** glazed tiles around the shops or the entrance of newer buildings: their colour, or null */
    clad: ['shop_house', 'hotel'].includes(style) && body !== 'brick' && !grand && skin.chance(0.24) ? palette.tiles : null,
  };
  if (kin) for (const key of ['plinthSkin', 'dado', 'band', 'coping', 'clad']) p[key] = kin[key];
  p.cap = parapet;
  const cap = mappedHeight === null ? null : mappedCap(building, p);
  if (cap !== null) {
    p.cap = cap;
    src.cap = building.src;
    delete src.conflict;
  }
  /** @type {Array<{building: any, plan: any, p: any}> | null} */
  p.row = part ? null : (plotsOf(plan.source, plan, p)?.map((b) => {
    const q = planOf(b);
    return { building: b, plan: q, p: describe(b, q, town) };
  }) ?? null);
  return p;
}

/** Metres from the street to the highest edge. */
const heightOf = (p) => p.plinth + p.first + (p.levels - 1) * p.upper + p.cap;

const field = (value, src = 'modelled') => ({ value, src });

const PAINT_NOTES = {
  scheme: 'Light peach with white borders, modelled after press reports of July 2026 on this frontage. The shade is assumed.',
  own: 'Assumed: an older coat that has weathered, left out of the reported repainting.',
  stone: 'Assumed: a stone front, left out of the reported repainting.',
  tiles: 'Assumed: a tiled front, left out of the reported repainting.',
  brick: 'Assumed: brick that was never plastered, left out of the reported repainting.',
};

/**
 * The assumptions behind a building, field by field, for the interface and for audits.
 * @param {object} building docs/ARCHITECTURE.md section 5
 * @param {import('./town.js').Town} [town] createTown(); without it street classes and distances are unknown
 * @returns {Record<string, {value: any, src: string}>} src: `osm`, `overture:<dataset>`, `derived` or `modelled`
 */
export function profileOf(building, town = NOWHERE) {
  if (isCoastalUnknownLowRoof(building)) return {
    use: field(null, 'modelled'), style: field('neutral_unknown_roof'), levels: field(null), storeyHeights: field([]),
    height: field(UNKNOWN_COASTAL_ROOF_HEIGHT), plinth: field(0), roof: field('neutral_low'),
    palette: field(null), paint: field(null), condition: field(null),
    zone: field('beach', 'derived'), streetClass: field(null), shops: field(false),
    facade: field('unknown'), note: field(UNKNOWN_COASTAL_ROOF_NOTE)
  };
  // Held visual only: raw source ID/rings/use/height remain untouched in world data.
  // Zero modeled height also prevents an invisible building from leaving a fake sky/shadow volume.
  if (holdCoastalVolume(building)) return {
    use: field(null, 'modelled'), style: field('held_unverified'), levels: field(0), storeyHeights: field([]),
    height: field(0), plinth: field(0), roof: field(null), palette: field(null), paint: field(null),
    condition: field(null), zone: field('beach', 'derived'), streetClass: field('trunk', 'derived'),
    shops: field(false), facade: field('held'), note: field('Unverified aerial roofprint retained in map data. Residential volume held for visual QA; no current empty-land or fixture claim.')
  };

  const p = describe(building, planOf(building), town);
  const { src } = p;
  const storeys = Array.from({ length: p.levels }, (_, i) => Number((i === 0 ? p.first : p.upper).toFixed(2)));
  const total = p.height !== null && (src.height || src.cap) ? p.height : Math.max(...(p.row ?? [{ p }]).map((q) => heightOf(q.p)));
  return {
    use: field(building.use ?? null, src.use ?? 'modelled'),
    style: field(p.style),
    levels: field(p.levels, src.levels),
    storeyHeights: field(storeys, src.height ? 'derived' : 'modelled'),
    height: field(Number(total.toFixed(2)), src.height ?? src.cap),
    plinth: field(Number(p.plinth.toFixed(2))),
    roof: field(p.roof, src.roof),
    palette: field({ front: p.palette.front, wall: p.palette.wall, trim: p.palette.trim }, src.colour),
    paint: field(PAINT_NOTES[p.scheme] ?? 'Colours assumed.'),
    condition: field(Number(p.condition.toFixed(2))),
    zone: field(p.zone, 'derived'),
    streetClass: field(p.cls, p.cls ? 'derived' : 'modelled'),
    shops: field(p.trades),
    facade: field('generic', 'modelled'),
    ...(p.row ? { houses: field(p.row.length) } : {}),
    note: field(
      `${building.name
        ? 'Mapped name and footprint. The facade is a generic model, not a record of this building.'
        : 'Mapped footprint. The facade is a generic model.'}${p.row ? ` One mapped roof, drawn as ${p.row.length} houses wall to wall: the division is modelled.` : ''}`,
    ),
    ...(src.conflict ? { conflict: field(src.conflict, 'derived') } : {}),
  };
}
