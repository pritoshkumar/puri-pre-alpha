// Street vendors: tables under cloth roofs, push-carts, goods on a mat, in baskets or on a sheet, tea stalls with a bench, small
// cabins.
//
// Everything here is MODELLED: no source says where who sells what, and no name or brand is shown. What is reported
// (docs/references/street.md): 1,208 vendors were counted on Grand Road, 627 of them had moved to a vending zone near Shree Setu
// by March 2026, and the move was not finished in October. How many stand here: density.js. Before the houses of Grand Road there
// are single vendors only, rows of stalls just where no houses are mapped. None stand near the cremation ground.
//
// The places are wished for once for the whole town, along streets; the tile puts something there if there is room for it.
// src/people recognises where somebody sells and buys by the solids named prop:stall, prop:cart, prop:cabin, prop:mat and
// prop:bench. What is shut or packed up has other names.

import { closestOnLine } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { CART, COVERED } from './cart_models.js';
import { chainsOf } from './chains.js';
import { putHoarding, strew } from './clutter.js';
import { CLUTTER } from './clutter_models.js';
import { areaOf, density, pitch } from './density.js';
import { isGrandRoad } from './lines.js';
import { MAT, SEAT } from './mat_models.js';
import { PRESS, REPAIR } from './roadside_models.js';
import { disc, facesGate, facing, mast, outerSides, parasol, putUp, rect, roomBeside, thing } from './scenes.js';
import { tileKeyAt } from './site.js';
import { CABIN, PLANK, ROOF, TEA, TENT } from './stall_models.js';
import { FADED } from './tarps.js';
import { layOut, onSheet, snackCart, tableWith, trays } from './wares.js';

const PAINTS = [0x74a7b4, 0x86b392, 0xc0c9a4, 0xcfa474, 0xa4bacd, 0xd1c196, 0xb58d82];
const CLOTHS = [0x8d8468, 0x7c5560, 0x4f6f86, 0x9a5a44, 0x6f7f58, 0xb9a57c, 0x74583f, 0xb8b0a0];
const CART_PAINTS = [0x3f7d86, 0x2f7a5a, 0xb9862c, 0xb4452f, 0x8b6d3f, 0x3d6fa8, 0xa9a48c, 0x6f6a5c];

const POSTS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => disc('prop:stall_post', sx * ROOF.x, sz * ROOF.z, 0.035, sz > 0 ? ROOF.front : ROOF.back));
const TENT_POSTS = [-1, 1].flatMap((sx) => [[-1, TENT.eaves], [0, TENT.ridge], [1, TENT.eaves]].map(([sz, h]) => disc('prop:stall_post', sx * TENT.x, sz * TENT.z, 0.035, h)));
/** Roof on posts, with the higher side in front or behind. */
function shelter(rng) {
  const turn = rng.chance(0.4) ? Math.PI : 0;
  const kind = rng.weighted([['tarp_slack', 9], ['sheet_roof', 3], ['tent', 4]]);
  if (kind === 'tent') return { items: [['street_tent', 0, 0, turn, rng.weighted(FADED)]], solids: TENT_POSTS, hook: [TENT.x, TENT.eaves + 0.05, TENT.z + 0.18] };
  const tint = kind === 'sheet_roof' ? rng.pick([0xc9c3ba, 0xb7a594, 0xa9b2b4]) : rng.weighted(FADED);
  return { items: [[`street_${kind}`, 0, 0, turn, tint]], solids: turn ? POSTS.map((p) => ({ ...p, z: -p.z })) : POSTS, hook: [ROOF.x, (turn ? ROOF.back : ROOF.front) + 0.05, ROOF.z + 0.16] };
}
const moved = (items, z) => items.map(([name, a, b, ...rest]) => [name, a, b + z, ...rest]);

/**
 * What a stall is made of, with its middle at the origin and its customers on the side of +z. `hook`: where a string can be tied
 * to its front, on the right; the same on the left. `shade`: is there a parasol, if it has room for one?
 * @type {Record<string, (goods: string, rng: Rng, shade?: boolean) => import('./scenes.js').Scene & {hook?: [number, number, number]}>}
 */
export const KINDS = {
  table(goods, rng) {
    const roof = rng.chance(0.74) ? shelter(rng) : null;
    const { w, d, h, items } = tableWith(goods, 2, rng);
    const top = rect('prop:stall', 0, 0.48, w, d, h);
    return {
      name: `${NAMES[goods]} stall`, ground: { z: 0, halfX: 1.33, halfZ: 1.03 }, hook: roof?.hook,
      items: [...moved(items, 0.48), ...(roof?.items ?? [parasol(rng, -0.62, -0.32)])], solids: [top, ...(roof?.solids ?? mast(-0.62, -0.32))],
    };
  },
  cart(goods, rng, shade = rng.chance(0.55)) {
    const { x, z, height } = CART;
    if (goods === 'sheet') return { name: 'Push-cart', ground: { z: 0.33, halfX: 1.13, halfZ: 0.61 }, items: [['street_cart_covered', 0.115, 0.33, 0, rng.pick(COVERED.tints)]], solids: [rect('prop:parked_cart', 0, 0.33, x + 0.145, z + 0.04, COVERED.height)] };
    const load = goods === 'snacks' ? snackCart({ halfX: x - 0.05, up: height }, rng) : layOut(goods, { halfX: x - 0.05, halfZ: z - 0.06, up: height }, rng, 0.96);
    const items = [['street_cart', 0.115, 0.33, 0, rng.pick(CART_PAINTS)], ...load.items.map(([name, a, b, ...rest]) => [name, a + 0.115, b + 0.33, ...rest])];
    const solids = [rect('prop:cart', 0, 0.33, x + 0.145, z + 0.04, load.top)];
    if (shade) {
      items.push(parasol(rng, -0.6, -0.52));
      solids.push(...mast(-0.6, -0.52));
    }
    return { name: `${NAMES[goods]} cart`, ground: { z: 0.1, halfX: 1.13, halfZ: 0.85 }, items, solids };
  },
  tea(_, rng) {
    const roof = shelter(rng);
    return {
      name: 'Tea stall', ground: { z: 0.335, halfX: 1.33, halfZ: 1.375 }, hook: roof.hook,
      items: [['street_tea_stall', 0, 0.3, 0], ...roof.items],
      solids: [rect('prop:stall', -0.21, 0.3, 0.865, 0.43, 1.3), rect('prop:drum', TEA.drum, 0.345, 0.205, 0.37, 0.73), ...roof.solids, rect('prop:bench', TEA.bench.x, 0.3 + TEA.bench.z, PLANK.x + 0.01, PLANK.z + 0.01, PLANK.height)],
    };
  },
  cabin(goods, rng) {
    const tint = rng.pick(PAINTS);
    const { x, z, counter, top } = CABIN;
    const hook = [x + 0.15, top - 0.02, z + 0.22];
    if (goods === 'shut') return { name: 'Closed cabin', hook, ground: { z: 0, halfX: x + 0.02, halfZ: z + 0.03 }, items: [['street_cabin_shut', 0, 0, 0, tint]], solids: [rect('prop:shut_cabin', 0, 0.02, x + 0.01, z + 0.03, top)] };
    return {
      name: 'Cabin with small goods', ground: { z: counter / 2, halfX: x + 0.02, halfZ: z + counter / 2 + 0.02 },
      items: [['street_cabin', 0, 0, 0, tint]], solids: [rect('prop:cabin', 0, counter / 2, x + 0.01, z + counter / 2 + 0.01, top)],
    };
  },
  /** Goods packed up under a sheet, below a roof. */
  packed(_, rng) {
    const roof = shelter(rng);
    const [halfX, halfZ, height] = CLUTTER.street_packed;
    return { name: 'Stall, packed up', ground: { z: 0, halfX: 1.33, halfZ: 1.03 }, hook: roof.hook, items: [...roof.items, ['street_packed', 0, 0, rng.chance(0.5) ? Math.PI : 0, rng.weighted(FADED)]], solids: [...roof.solids, rect('prop:packed', 0, 0, halfX, halfZ, height)] };
  },
  /** A roof with a bench below it, where people wait. */
  shade(_, rng) {
    const roof = shelter(rng);
    const bench = thing('street_bench', 0, -0.3);
    return { name: 'Bench in the shade', ground: { z: 0, halfX: 1.33, halfZ: 1.03 }, hook: roof.hook, items: [...roof.items, ...bench.items], solids: [...roof.solids, ...bench.solids] };
  },
  /** Sugar-cane press under a roof. */
  cane(_, rng) {
    const roof = shelter(rng);
    return { name: 'Sugar-cane press', ground: { z: 0, halfX: 1.33, halfZ: 1.03 }, hook: roof.hook, items: [...roof.items, ['street_cane_press', 0, 0.3, 0]], solids: [...roof.solids, rect('prop:cart', 0, 0.3, PRESS.x, PRESS.z, PRESS.height)] };
  },
  repair(_, rng) {
    const roof = shelter(rng);
    return { name: 'Bicycle repairs', ground: { z: 0, halfX: 1.33, halfZ: 1.03 }, hook: roof.hook, items: [...roof.items, ['street_repair', 0, 0.2, 0]], solids: [...roof.solids, rect('prop:repair', 0, 0.2 + (REPAIR.front + REPAIR.back) / 2, REPAIR.x, (REPAIR.front - REPAIR.back) / 2, REPAIR.height)] };
  },
  /** Goods on a low platform, the seller sits on the ground behind it. */
  mat(goods, rng, shade = rng.chance(0.4)) {
    const { x, z, top } = MAT;
    const on = layOut(goods, { halfX: x - 0.02, halfZ: z - 0.01, up: top }, rng, 0.97);
    return onGround(NAMES_ON_MATS[goods] ?? `${NAMES[goods]} seller`, x, z, on.top, [['street_mat', 0, 0, 0, rng.pick(CLOTHS)], ...on.items], shade, rng);
  },
  /** Trays and open sacks on crates and boxes. */
  baskets(goods, rng, shade = rng.chance(0.3)) {
    const { w, d, h, items } = trays(goods, rng);
    return onGround(`${NAMES[goods]} seller`, w, d, h, items, shade, rng);
  },
  /** Goods on a cloth 2 m deep and 3 m wide, on whose back half the seller sits. */
  sheet(goods, rng, shade = rng.chance(0.4)) {
    const side = rng.chance(0.5) ? 1 : -1;
    const { w, d, h, items, single, solids } = onSheet(goods, side, rng);
    const [x, z] = [-side * (w - 0.1), -0.62];
    return {
      name: `${NAMES[goods]} seller`, ground: { z: -0.6, halfX: w + 0.14, halfZ: 1.02 }, items: shade ? [...items, parasol(rng, x, z)] : items, single,
      solids: [rect('prop:mat', 0, 0, w, d, h), ...solids, ...(shade ? mast(x, z) : [])],
    };
  },
};
const NAMES = {
  bananas: 'Banana', greens: 'Vegetable', peanuts: 'Peanut', fruit: 'Fruit', vegetables: 'Vegetable', flowers: 'Flower', puja: 'Incense and lamp', sweets: 'Sweets', shells: 'Shell', bangles: 'Bangle',
  toys: 'Toy', cloth: 'Cloth', crafts: 'Craft', coconuts: 'Coconut', snacks: 'Snack', shoes: 'Shoe', brass: 'Pot',
};
const NAMES_ON_MATS = { flowers: 'Flowers for the temple', puja: 'Clay lamps and incense' };

/** Whoever sits on the ground behind his goods. @returns {import('./scenes.js').Scene} */
function onGround(name, w, d, h, items, shade, rng) {
  const side = rng.chance(0.5) ? 1 : -1;
  return {
    name, ground: { z: (d - SEAT) / 2, halfX: w + 0.05, halfZ: (d + SEAT) / 2 }, items: shade ? [...items, parasol(rng, side * 0.56, -0.73)] : items,
    solids: [rect('prop:mat', 0, 0, w, d, h), ...(shade ? mast(side * 0.56, -0.73) : [])],
  };
}

const of = (kind, table) => Object.entries(table).map(([goods, weight]) => [[kind, goods], weight]);
const CHAI = ['tea', ''];
const OPEN = ['cabin', 'open'];
const SHUT = ['cabin', 'shut'];
/** What is sold where. */
const MIX = {
  /** Side by side at the edge of Grand Road, where no houses are mapped. */
  row: [[OPEN, 5], [SHUT, 5], [CHAI, 4], [['packed', ''], 3], [['cane', ''], 2], [['repair', ''], 2], [['shade', ''], 1], ...of('cart', { fruit: 2, coconuts: 2, snacks: 2 }), ...of('table', { fruit: 2, vegetables: 2, cloth: 3, bangles: 2, toys: 2, crafts: 1, sweets: 1 })],
  sea: [[CHAI, 4], [OPEN, 3], [SHUT, 3], ...of('table', { shells: 5, crafts: 3, toys: 3, cloth: 3, bangles: 2, sweets: 1 }), ...of('cart', { snacks: 4, peanuts: 3, coconuts: 4, fruit: 1 }), ...of('sheet', { shells: 2, toys: 1 })],
  station: [[CHAI, 5], [['shade', ''], 3], [OPEN, 4], [SHUT, 2], ...of('cart', { fruit: 2, bananas: 1, peanuts: 2, snacks: 4, coconuts: 2 }), ...of('table', { sweets: 2, toys: 1, crafts: 1 }), ...of('baskets', { fruit: 1, peanuts: 1 })],
  street: [[OPEN, 5], [SHUT, 4], [CHAI, 4], [['repair', ''], 1], ...of('table', { vegetables: 1, flowers: 1 }), ...of('cart', { greens: 3, fruit: 2, bananas: 2, snacks: 2, peanuts: 1, coconuts: 1, sheet: 2 }), ...of('baskets', { vegetables: 3, fruit: 1 })],
};
/** What vendors by themselves sell from. */
const ALONE = {
  /** Beside the forecourt of the Lion Gate, on the side of the temple. */
  court: of('mat', { flowers: 5, puja: 4 }),
  temple: [...of('mat', { flowers: 4, puja: 3 }), ...of('baskets', { flowers: 2, fruit: 1, coconuts: 1 }), ...of('cart', { coconuts: 3, snacks: 2, peanuts: 2, bananas: 2, fruit: 1 })],
  road: [...of('cart', { coconuts: 3, fruit: 3, bananas: 2, greens: 2, peanuts: 2, snacks: 3 }), ...of('baskets', { fruit: 3, vegetables: 3, peanuts: 1, bananas: 1 }), ...of('mat', { flowers: 2, puja: 1, bangles: 1, toys: 1 })],
};
const SPREAD = of('sheet', { cloth: 4, toys: 3, bangles: 2, shoes: 3, brass: 2, crafts: 2, shells: 1 });

/** Places that draw vendors, up to `reach` metres away. */
const PLACES = [
  { at: 'lion-gate', reach: 330, mix: 'temple' },
  { at: 'gundicha-gate', reach: 170, mix: 'temple' },
  { at: 'swargadwar', reach: 390, area: 'sea', mix: 'sea', cls: ['trunk'] },
  { at: 'puri-station', reach: 220, area: 'station', mix: 'station', cls: ['trunk', 'secondary', 'tertiary', 'unclassified', 'service'] },
];
const QUIET = 70; // m around the cremation ground
const LANES = new Set(['unclassified', 'residential']);
/** Metres from Grand Road to the first house: with more there is room for a row of stalls, with less it has shops. */
const ROW = 13;
const BEFORE = 4; // m between a row and the houses behind it
/** Metres from a house to a vendor by himself. */
const FROM_HOUSE = [3, 8];
const TURN = Math.PI / 6;

/** What the side of a street is like around a place on it. @returns {{area: any, mix: string}} */
function customers(chain, s, side, places, gate) {
  const { seg } = chain.part(s);
  const { x, z } = chain.beside(s, side, seg.width / 2 + 3);
  const road = isGrandRoad(seg);
  const area = areaOf(seg, gate ? Math.hypot(gate.x - x, gate.z - z) : Infinity);
  if (facesGate(chain, s, side, gate)) return { area: 'court', mix: 'court' };
  for (const p of places) if ((!p.cls || p.cls.includes(seg.cls)) && (p.mix !== 'temple' || road) && Math.hypot(p.x - x, p.z - z) < p.reach) return { area: p.area ?? area, mix: p.mix };
  if (road) return { area, mix: 'road' };
  if (seg.name?.en === 'Marine Drive Road') return { area: 'shore', mix: 'sea' };
  return { area: area === 'trade' || LANES.has(seg.cls) ? area : null, mix: 'street' };
}

/**
 * How stalls stand together: how many, metres to the next ones, and where between the kerb (0) and the houses or walls (1).
 * @type {Record<'row' | 'any', (rng: Rng, pitch: number) => {n: number, gap: number, depth: number}>}
 */
const GROUPS = {
  row(rng, each) {
    const n = rng.int(3, 7);
    return { n, gap: Math.max(8, n * (each * rng.range(0.7, 1.3) - 3)), depth: rng.range(0.45, 1) };
  },
  any(rng, each) {
    const n = each < 60 ? rng.weighted([[1, 3], [2, 4], [3, 3]]) : rng.weighted([[1, 4], [2, 1]]);
    return { n, gap: Math.max(2, n * (each * rng.range(0.6, 1.4) - 3)), depth: 0 };
  },
};
/** Of what stands along Grand Road; vendors by themselves are wished for more often than the table says, and the tile stops when it has enough. */
const HOWS = { row: 'stalls', alone: 'vendors', sheet: 'sheets' };
const SPARE = 0.55;

const plans = new WeakMap();

/**
 * @typedef {{id: string, chain: import('./chains.js').Chain, s: number, side: 0 | 1, area: string, mix: string, depth: number, group: string,
 *   how: 'row' | 'any' | 'alone' | 'sheet', board?: boolean}} Wish board: a hoarding instead of a stall
 * @returns {Map<string, Wish[]>} by tile
 */
function stallWishes(roads, landmarks) {
  let plan = plans.get(roads);
  if (plan) return plan;
  plans.set(roads, (plan = new Map()));
  const marks = new Map(landmarks.map((l) => [l.id, l]));
  const gate = marks.get('lion-gate');
  const places = PLACES.filter((b) => marks.has(b.at)).map((b) => ({ ...b, x: marks.get(b.at).x, z: marks.get(b.at).z }));
  const quiet = landmarks.filter((l) => l.kind === 'cremation_ground').map((l) => ({ x: l.x, z: l.z, ring: l.rings?.[0] ?? null }));
  const hushed = (x, z) => quiet.some((q) => (q.ring ? closestOnLine(x, z, q.ring, true).dist : Math.hypot(q.x - x, q.z - z)) < QUIET);
  const wish = (w) => {
    const { x, z } = w.chain.beside(w.s, w.side, w.chain.part(w.s).seg.width / 2 + 3);
    if (hushed(x, z)) return;
    const key = tileKeyAt(x, z);
    if (plan.has(key)) plan.get(key).push(w);
    else plan.set(key, [w]);
  };
  for (const chain of chainsOf(roads)) {
    const [first] = chain.segments;
    // On Grand Road there are wishes of all kinds everywhere. Which of them count depends on the houses, which the tile knows.
    for (const side of outerSides(first)) for (const how of isGrandRoad(first) ? ['row', 'alone', 'sheet'] : ['any']) {
      const rng = new Rng('stalls', first.id, side, how);
      for (let s = 4 + rng.range(0, 12), g = 0; s < chain.length - 4; g++) {
        const { area, mix } = customers(chain, s, side, places, gate);
        const each = area ? pitch(HOWS[how] ?? 'vendors', area) : Infinity;
        const id = `${first.id}/${side}/${how}/${g}`;
        if (how === 'alone' || how === 'sheet') {
          if (each < Infinity) wish({ id, chain, s, side, area, mix, depth: 0, group: id, how });
          s += each < Infinity ? each * SPARE * rng.range(0.6, 1.4) : 10;
          continue;
        }
        if (each === Infinity) {
          s += 10;
          continue;
        }
        const { n, gap, depth } = GROUPS[how](rng, each);
        // Where a street is not busy the first may also stand anywhere along it.
        const wanted = g > 0 || gap < 60 || rng.chance(chain.length / gap);
        for (let i = 0; i < n && s < chain.length - 4; i++, s += 3) if (wanted) wish({ id: `${id}/${i}`, chain, s, side, area, mix: how === 'row' ? 'row' : mix, depth, group: id, how });
        if (how === 'row' && gap > 13 && s + gap / 2 < chain.length - 4 && rng.chance(0.45)) wish({ id: `${id}/board`, chain, s: s + gap / 2, side, area, mix, depth: 1, group: id, how, board: true });
        s += gap;
      }
    }
  }
  return plan;
}

/** Room beside the carriageway that is not for stalls: pavement, and a step beside the vehicles. */
function verge(seg, side) {
  const walk = seg.sidewalk?.[side === 0 ? 'l' : 'r'] ?? 0;
  return walk > 0 ? walk + 0.25 : seg.cls === 'trunk' && !isGrandRoad(seg) ? 0.9 : 0.5;
}

/**
 * Put up the stalls of a tile, and loose things beside them.
 * @param {import('./scenes.js').Placed & {strings: any[]}} out strings: of small flags from stall to stall, {a, b} with their ends
 */
export function putStalls(out, plot, roads, landmarks) {
  const seen = new Map();
  /** Neighbours sell different things. */
  const choose = (rng, list) => {
    const what = rng.weighted(list.map(([w, weight]) => [w, weight / (1 + 2 * (seen.get(w.join()) ?? 0))]));
    return what;
  };
  const sold = (what) => seen.set(what.join(), (seen.get(what.join()) ?? 0) + 1);
  /** Where the last stall of a group ends along its street, and where a string could be tied to it. */
  const ends = new Map();
  /** Of the vendors by themselves on one side of a street: from where they are counted, and how many there are. */
  const counts = new Map();
  for (const wish of stallWishes(roads, landmarks).get(plot.site.key) ?? []) {
    const rng = new Rng('stall', wish.id);
    if (wish.how === 'alone' || wish.how === 'sheet') {
      const key = `${wish.chain.segments[0].id}/${wish.side}/${wish.how}`;
      if (!counts.has(key)) counts.set(key, { from: wish.s, n: 0 });
      const count = counts.get(key);
      if (count.n > (density(HOWS[wish.how], wish.area) * (wish.s - count.from)) / 100 + 0.3) continue;
      const what = choose(rng, wish.how === 'sheet' ? SPREAD : ALONE[wish.mix]);
      if (!standAlone(out, plot, wish, KINDS[what[0]](what[1], rng, rng.chance(shaded(wish.area))), rng)) continue;
      count.n++;
      sold(what);
      continue;
    }
    const row = wish.how === 'row';
    if (row) {
      const { d, house } = facing(plot, wish.chain, wish.s, wish.side, 24);
      if (house && d < ROW) continue;
    }
    if (wish.board) {
      standBoard(out, plot, wish, rng);
      continue;
    }
    let what = choose(rng, MIX[wish.mix] ?? ALONE[wish.mix]);
    let stall = KINDS[what[0]](what[1], rng);
    const last = ends.get(wish.group);
    let at = stand(out, plot, wish, stall, last, rng);
    if (!at && what[0] !== 'cabin') {
      // If there is no room for that, there may be for a cabin.
      what = SHUT;
      stall = KINDS.cabin('shut', rng);
      at = stand(out, plot, wish, stall, last, rng);
    }
    if (!at) continue;
    sold(what);
    // Which of its corners is farther along the street depends on the side it stands on.
    const farther = wish.side === 0 ? 1 : -1;
    if (row && last?.hook && stall.hook && at.s - last.s < 2.5 && rng.chance(0.35)) out.strings.push({ a: last.hook, b: tied(at, stall.hook, farther, out.level) });
    ends.set(wish.group, { s: at.s + stall.ground.halfX * at.size, hook: stall.hook ? tied(at, stall.hook, -farther, out.level) : null });
    if (!row || rng.chance(0.4)) strew(out, plot, ...what, stall, at, rng);
  }
}

/** Share of the vendors by themselves that have a parasol, so that there are as many as density.js says. */
const shaded = (area) => Math.min(0.95, density('parasols', area) / Math.max(0.1, density('vendors', area) + density('sheets', area))) || 0.4;

/** A corner of a stall in the world. */
function tied({ x, z, yaw, size }, [a, up, b], k, level) {
  const [c, s] = [Math.cos(yaw) * size, Math.sin(yaw) * size];
  return [x + k * a * c + b * s, level(x, z) + up * size, z - k * a * s + b * c];
}

/** Somebody by himself, some metres before the houses, or near the kerb where there are none. @returns {boolean} */
function standAlone(out, plot, { chain, s: wanted, side }, stall, rng) {
  const { halfX, halfZ, z: mid } = stall.ground;
  const turn = rng.range(-TURN, TURN);
  const [c, w] = [Math.cos(turn), Math.abs(Math.sin(turn)) * halfX];
  const [front, back] = [(halfZ + mid) * c + w, (halfZ - mid) * c + w];
  for (const ds of [0, 1.7, -1.7, 3.4, -3.4, 5.2, -5.2]) {
    const s = wanted + ds;
    if (s < 3 || s > chain.length - 3) continue;
    const { seg } = chain.part(s);
    const { d, house } = facing(plot, chain, s, side, 24);
    const [from, to] = house ? [d - FROM_HOUSE[1], d - FROM_HOUSE[0]] : [0, Math.min(7, d - 0.6)];
    const [least, most] = [Math.max(verge(seg, side), from) + front, to - back];
    if (most < least) continue;
    for (const share of [rng.float(), 0, 1]) {
      const spot = chain.beside(s, side, seg.width / 2 + 0.1 + least + (most - least) * share);
      if (putUp(out, plot, stall, { x: spot.x, z: spot.z, yaw: spot.yaw + turn }, { zone: true, apart: 0.1 })) return true;
    }
  }
  return false;
}

/** @returns {(import('./scenes.js').At & {s: number}) | null} where it stands; s: along the street */
function stand(out, plot, { chain, s: wanted, side, depth, how }, stall, last, rng) {
  const row = how === 'row';
  const size = rng.range(0.99, 1.1);
  const [halfX, front, back] = [stall.ground.halfX, stall.ground.halfZ + stall.ground.z, stall.ground.halfZ - stall.ground.z].map((v) => v * size);
  const turn = rng.range(-1, 1) * (row ? 0.035 : stall.solids.length > 1 ? 0.07 : 0.14);
  // The next one of a row stands close beside the last.
  const from = last ? last.s + halfX + (row ? rng.range(0.12, 0.45) : rng.range(0.3, 1.2)) : wanted;
  for (const ds of last || row ? [0, 0.6, 1.4, 2.8] : [0, 1.6, -1.6, 3.2, -3.2]) {
    const s = from + ds;
    if (s < 3 || s > chain.length - 3) continue;
    const { seg } = chain.part(s);
    const least = seg.width / 2 + verge(seg, side) + front;
    const most = roomBeside(plot, chain, s, side, halfX, row ? BEFORE : 1.35) - back;
    if (most < least) continue;
    const first = least + (row ? (most - least) * depth : Math.min(most - least, rng.range(0, 0.3)));
    for (const step of [0, 0.8, -0.8, 1.6]) {
      if (first + step < least || first + step > most) continue;
      const spot = chain.beside(s, side, first + step);
      const at = putUp(out, plot, stall, { x: spot.x, z: spot.z, yaw: spot.yaw + turn, size, s }, { zone: true, apart: 0.1 });
      if (at) return at;
    }
  }
  return null;
}

/** A hoarding at the wall behind the gap between two rows. */
function standBoard(out, plot, { chain, s, side }, rng) {
  const edge = chain.part(s).seg.width / 2;
  const room = roomBeside(plot, chain, s, side, 2, 3, { wall: 0.12, deep: 20 });
  if (room < edge + 5) return;
  const { x, z, yaw } = chain.beside(s, side, room - 0.1);
  putHoarding(out, plot, { x, z, yaw }, rng);
}
