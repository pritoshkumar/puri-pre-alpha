// Loose things beside stalls and along the edges of streets: crates, sacks, bicycles, carts that are not in use, building
// material, barricades that were pushed aside, benches, bins, taps, rubbish, and what people keep in front of their houses. All
// MODELLED; how much of it there is: density.js.
//
// The places are wished for along the streets, like those of the stalls. On Grand Road they fill the strip between the running
// lanes and the houses; in ordinary streets they stand at houses and walls, out of the way and not in front of doors. Whatever
// consists of several pieces is put together anew each time (wares.js), so that no two groups are alike.

import { Rng, hash32 } from '../shared/rng.js';
import { BARROW, CART, COVERED } from './cart_models.js';
import { chainsOf } from './chains.js';
import { CLUTTER } from './clutter_models.js';
import { areaOf, pitch } from './density.js';
import { LAUNDRY } from './home_models.js';
import { isGrandRoad } from './lines.js';
import { BANNER, HOARDING } from './roadside_models.js';
import { DEEP, atWall, disc, facesGate, facing, outerSides, putUp, rect, roomBeside, thing, together } from './scenes.js';
import { tileKeyAt } from './site.js';
import { group as parkedGroup } from './parked.js';
import { BARRIER } from './rubbish.js';
import { BARRICADE } from './steel.js';
import { PIECE } from './vehicle_limits.js';
import { inLine, onGround } from './wares.js';

const SHEETS = [0x4a72a0, 0x5f83a8, 0x3c4044, 0xc9c4b4, 0x8d9092, 0x54789a, 0x8a6f4e, 0x6d8a80];
const CHAIRS = [0xb5342f, 0x2f66b0, 0xe6e2d8, 0x3f8a55, 0xe6e2d8, 0x8c5a35];
const BICYCLES = [0xffffff, 0xffffff, 0xf2c8c0, 0xc0d4f0, 0xcfe8c8];
const CARTS = [0x3f7d86, 0x2f7a5a, 0xb9862c, 0xb4452f, 0x8b6d3f, 0x3d6fa8, 0xa9a48c];
const CLOTHS = [0xd98a2c, 0xc23b2e, 0xe8dfc8, 0x2f7a5a, 0x2f66b0];

/** Some of the kinds of onGround() side by side, as one solid. @param {string} tag @param {Array<(rng: Rng) => string[]>} makes */
const group = (tag, choose) => (rng) => {
  const { halfX, halfZ, height, items, single } = inLine(choose(rng).map((kind) => onGround(kind, rng)), rng);
  return { ground: { z: 0, halfX, halfZ }, items, single, solids: [rect(`prop:${tag}`, 0, 0, halfX, halfZ, height)] };
};
/** What lies on a cart that is pulled: without a load it would look like a table left in the way. */
function load(rng) {
  const kind = rng.pick(['sacks', 'sacks', 'cartons', 'greens', 'crates']);
  const free = rng.int(0, 5); // now and then one of the three places
  const parts = [-0.76, 0.02, 0.78].filter((_, i) => i !== free).flatMap((z) => {
    const one = onGround(kind, rng);
    const wide = one.w < 0.3 ? [-0.3, 0.3] : [rng.range(-0.12, 0.12)];
    return wide.map((x, i) => ({ ...(i ? onGround(kind, rng) : one), x, z }));
  });
  return { height: BARROW.height + Math.max(...parts.map((p) => p.h)), items: parts.flatMap(({ x, z, items }) => items.map(([name, a, b, turn, tint, up = 0, size = 1]) => [name, x + a, z + b, turn, tint, up + BARROW.height, size])) };
}
const some = (rng, list, least, most) => Array.from({ length: rng.int(least, most) }, () => rng.pick(list));

/** Things as they lie about. @type {Record<string, (rng: Rng) => import('./scenes.js').Scene>} */
export const SCENES = {
  crates: group('crates', (rng) => some(rng, ['crates', 'crates', 'cartons'], 1, 2)),
  boxes: group('boxes', (rng) => some(rng, ['boxes', 'greens', 'cartons'], 1, 2)),
  sacks: group('sacks', (rng) => some(rng, ['sacks', 'sacks', 'grain'], 1, 2)),
  drums: group('drums', (rng) => [...some(rng, ['drum'], 1, 2), ...some(rng, ['buckets', 'canisters', 'tins', 'stools'], 0, 2)]),
  store: group('store', (rng) => ['sacks', ...some(rng, ['cartons', 'crates', 'boxes', 'tins', 'grain'], 1, 2)]),
  packed: (rng) => together(thing('street_packed', 0, 0, rng.chance(0.5) ? Math.PI : 0, rng.pick(SHEETS))),
  coconuts: group('nuts', () => ['nuts']),
  bamboo: () => together(thing('street_bamboo', 0, 0)),
  /** A barricade of bamboo poles, standing or pushed over. */
  barrier(rng) {
    const { x, z, height, lying } = BARRIER;
    const down = rng.chance(0.4);
    const seed = rng.int(0, 0xffffff);
    const single = [['bamboo', 0, 0, 0, { down, seed }]];
    return down ? { ground: { z: 0, halfX: x + 0.1, halfZ: lying }, items: [], single, solids: [] } : { ground: { z: 0, halfX: x + 0.1, halfZ: z }, items: [], single, solids: [rect('prop:bamboo_barricade', 0, 0, x + 0.02, 0.2, height)] };
  },
  /** Low enough to walk over: nobody is stopped by it. */
  rubbish(rng) {
    const [w, d] = [rng.range(0.5, 1), rng.range(0.4, 0.65)];
    return { ground: { z: 0, halfX: w, halfZ: d }, items: [], single: [['rubbish', 0, 0, 0, { w, d, seed: rng.int(0, 0xffffff) }]], solids: [] };
  },
  /** Slabs over a drain, some tilted and broken. */
  slabs(rng) {
    const n = rng.int(4, 8);
    return { ground: { z: 0, halfX: n * 0.24, halfZ: 0.32 }, items: [], single: [['slabs', 0, 0, 0, { n, seed: rng.int(0, 0xffffff) }]], solids: [] };
  },
  bricks: () => together(thing('street_bricks', 0, 0)),
  building: (rng) => together(thing('street_sand', 0.84, 0), thing('street_bricks', -1.2, rng.range(-0.3, 0.3), rng.range(-0.1, 0.1))),
  /** Parked at a wall. */
  bicycle: (rng) => together(thing('street_bicycle', 0, 0, Math.PI / 2 + (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.06, 0.06), rng.pick(BICYCLES))),
  /** A motorcycle or scooter along the wall. */
  scooter: (rng) => parkedGroup(1, 1.02, rng),
  /** Side by side, front wheels to the wall, as one solid. */
  bicycles(rng) {
    const n = rng.int(3, 6);
    const slant = rng.range(-0.25, 0.25);
    const [c, s] = [Math.cos(slant), Math.sin(slant)];
    const [w, l] = CLUTTER.street_bicycle;
    const pitch = (2 * w) / c;
    const [x, z, lean] = [(n * pitch) / 2 - 0.03, l * c, l * s];
    return {
      ground: { z: 0, halfX: x + Math.abs(lean), halfZ: z },
      items: Array.from({ length: n }, (_, i) => ['street_bicycle', (i - (n - 1) / 2) * pitch, rng.range(-0.03, 0.03), Math.PI + slant + rng.range(-0.03, 0.03), rng.pick(BICYCLES)]),
      solids: [{ tag: 'prop:bicycle', x: 0, z: 0, ring: [[-x - lean, -z], [x - lean, -z], [x + lean, z], [-x + lean, z]], height: CLUTTER.street_bicycle[2] }],
    };
  },
  /** Carts that are pulled, with their loads, their shafts to the street. */
  barrows(rng) {
    const n = rng.chance(0.25) ? 2 : 1;
    const loads = Array.from({ length: n }, () => load(rng));
    const depth = BARROW.z + BARROW.handle * 0.62;
    const [mid, halfZ] = [(depth - BARROW.z) / 2, (depth + BARROW.z) / 2];
    const w = BARROW.x + 0.1;
    const side = (n - 1) * (w + 0.005); // from the middle of the row to that of the last
    const at = (i) => (2 * i - n + 1) * (w + 0.005);
    return {
      ground: { z: mid, halfX: side + w, halfZ },
      items: loads.flatMap(({ items }, i) => [['street_barrow', at(i), 0, 0, rng.pick(CARTS)], ...items.map(([name, a, ...rest]) => [name, a + at(i), ...rest])]),
      solids: [rect('prop:barrow', 0, 0, side + w, BARROW.z, Math.max(...loads.map((l) => l.height))), rect('prop:barrow', 0, BARROW.z + 0.33, side + 0.52, 0.33, BARROW.height)],
    };
  },
  /** Push-carts with their goods under tarpaulins. */
  carts(rng) {
    const n = rng.int(1, 3);
    const at = (i) => (i - (n - 1) / 2) * 1.32;
    return {
      ground: { z: 0, halfX: (n - 1) * 0.66 + CART.z + 0.05, halfZ: CART.x + 0.15 },
      items: Array.from({ length: n }, (_, i) => ['street_cart_covered', at(i), -0.115, Math.PI / 2, rng.pick(COVERED.tints)]),
      solids: [rect('prop:parked_cart', 0, 0, (n - 1) * 0.66 + CART.z + 0.04, CART.x + 0.145, COVERED.height)],
    };
  },
  /** Steel barricades that nobody needs today, one behind the other. */
  barricades(rng) {
    const n = rng.int(2, 5);
    const at = (i) => (i - (n - 1) / 2) * 0.34;
    const halfZ = ((n - 1) * 0.34) / 2 + BARRICADE.foot;
    return {
      ground: { z: 0, halfX: PIECE / 2 + 0.12, halfZ },
      items: Array.from({ length: n }, (_, i) => ['street_barricade', (i % 2 ? 0.09 : -0.03) + rng.range(-0.02, 0.02), at(i), 0]),
      solids: [rect('prop:barricades', 0.03, 0, PIECE / 2 + 0.08, halfZ - 0.1, BARRICADE.height)], // the ends of the feet are flat on the ground
    };
  },
  bench: () => together(thing('street_bench', 0, 0)),
  benches(rng) {
    const benches = [-0.835, 0.835].map((x) => thing('street_bench', x, 0, rng.range(-0.02, 0.02)));
    if (rng.chance(0.5)) return together(...benches);
    return together(...benches, thing('street_chair', 2, 0.02, 0.1, rng.pick(CHAIRS)));
  },
  chairs(rng) {
    const tint = rng.pick(CHAIRS);
    const n = rng.int(2, 4);
    const [halfX, halfZ] = [n * 0.31, 0.34];
    return {
      ground: { z: 0, halfX, halfZ },
      items: Array.from({ length: n }, (_, i) => ['street_chair', (i - (n - 1) / 2) * 0.62, rng.range(-0.06, 0.06), rng.range(-0.12, 0.12), tint]),
      solids: [rect('prop:chair', 0, 0, halfX, halfZ, CLUTTER.street_chair[2])],
    };
  },
  chair: (rng) => together(thing('street_chair', 0, 0, rng.range(-0.2, 0.2), rng.pick(CHAIRS))),
  bins: () => together(thing('street_bins', 0, 0)),
  tap: () => together(thing('street_tap', 0, 0)),
  pump: () => together(thing('street_hand_pump', 0, 0)),
  tulsi: () => together(thing('street_tulsi', 0, 0)),
  pots: (rng) => together(thing('street_pots', 0, 0, rng.chance(0.5) ? Math.PI : 0, rng.pick([0xffffff, 0xf0e8d8, 0xe4e8dc, 0xe8dcd4]))),
  household: group('household', (rng) => some(rng, ['buckets', 'canisters', 'brass', 'pots', 'stools', 'tins', 'drum', 'brooms'], 2, 4)),
  stack: (rng) => together(thing('street_chair_stack', 0, 0, 0, rng.pick(CHAIRS))),
  cot: () => together(thing('street_cot', 0, 0)),
  laundry() {
    const { post, r, height } = LAUNDRY;
    return { ground: { z: 0, halfX: post + r + 0.005, halfZ: 0.1 }, items: [['street_laundry', 0, 0, 0]], solids: [-1, 1].map((s) => disc('prop:post', s * post, 0, r + 0.005, height)) };
  },
  milestone: () => together(thing('street_milestone', 0, 0)),
  hoarding(rng) {
    const { post, r, top } = HOARDING;
    return { ground: { z: 0, halfX: post + r, halfZ: r }, items: [[rng.chance(0.55) ? 'street_hoarding' : 'street_hoarding_shore', 0, 0, 0]], solids: [-1, 1].map((s) => disc('prop:hoarding', s * post, 0, r, top)) };
  },
  banner(rng) {
    const { post, r, top } = BANNER;
    return { ground: { z: 0, halfX: post + r + 0.005, halfZ: 0.06 }, items: [['street_banner', 0, 0, 0, rng.pick(CLOTHS)]], solids: [-1, 1].map((s) => disc('prop:post', s * post, 0, r + 0.005, top)) };
  },
};

/** What stands beside a stall, by what is sold there. */
const BESIDE = {
  fruit: ['crates', 'boxes', 'boxes', 'sacks'], puja: ['boxes', 'coconuts'], vegetables: ['sacks', 'boxes', 'crates'], greens: ['sacks', 'boxes'], bananas: ['boxes', 'sacks'], flowers: ['boxes', 'drums', 'crates'],
  sweets: ['boxes', 'drums'], coconuts: ['coconuts', 'coconuts', 'sacks'], snacks: ['drums', 'crates', 'sacks'], peanuts: ['sacks'], cloth: ['packed', 'boxes'],
  tea: ['crates', 'drums', 'chairs', 'sacks'], cabin: ['crates', 'crates', 'chair', 'sacks', 'drums'], repair: ['bicycle', 'drums'], cane: ['sacks', 'crates'], other: ['boxes', 'crates', 'chair', 'packed'],
};

/** Up to two loose things close beside a stall, on the side of the seller. @param {any} [rules] see Plot.conflict */
export function strew(out, plot, kind, goods, stall, at, rng, rules = { zone: true }) {
  const list = BESIDE[goods] ?? BESIDE[kind] ?? BESIDE.other;
  const { ground } = stall;
  const n = rng.weighted([[0, 3], [1, 5], [2, 3]]);
  let side = rng.chance(0.5) ? 1 : -1;
  for (let i = 0; i < n; i++, side = -side) {
    const scene = SCENES[rng.pick(list)](rng);
    const a = side * (ground.halfX * at.size + scene.ground.halfX + rng.range(0.1, 0.25));
    const b = (ground.z - ground.halfZ) * at.size + scene.ground.halfZ + rng.range(0.1, 0.9);
    const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)];
    putUp(out, plot, scene, { x: at.x + a * c + b * s, z: at.z - a * s + b * c, yaw: at.yaw + rng.range(-0.15, 0.15) }, { wall: 0.022, ...rules, apart: 0.01 });
  }
}

/**
 * What stands by itself, with `house` and `wall` where it depends on what is behind it. `depth`: how far from the edge of the
 * carriageway (0) towards the houses or walls (1).
 */
const MIX = {
  /** Along Grand Road: at the kerb or near the houses, not in the middle of the pavement, where people walk. No carts without a seller. */
  road: { depth: (rng) => (rng.chance(0.5) ? rng.range(0, 0.06) : rng.range(0.88, 1)), any: [['bicycles', 7], ['barricades', 3], ['packed', 3], ['store', 5], ['benches', 3], ['bench', 1], ['bins', 1], ['building', 1], ['bamboo', 1], ['coconuts', 3], ['drums', 1], ['chairs', 2], ['bicycle', 3], ['banner', 1]] },
  /** Behind that, at walls that stand farther back. */
  back: { any: [['bicycles', 4], ['barrows', 4], ['carts', 4], ['building', 3], ['bricks', 2], ['bamboo', 3], ['store', 3], ['packed', 4], ['benches', 2], ['drums', 2], ['barricades', 2], ['chairs', 1], ['coconuts', 1]] },
  /** At the outer edge of the forecourt of the Lion Gate. */
  court: { depth: (rng) => rng.range(0, 0.12), any: [['barricades', 4], ['bins', 3], ['benches', 3], ['bench', 3], ['chairs', 1]] },
  /** On the open ground before the railway station. */
  station: { depth: (rng) => (rng.chance(0.5) ? rng.range(0, 0.25) : rng.float()), any: [['benches', 4], ['bench', 2], ['bicycles', 5], ['carts', 3], ['barrows', 3], ['store', 2], ['packed', 2], ['bins', 2], ['chairs', 2], ['crates', 1], ['barricades', 1]] },
  main: {
    house: [['bicycle', 5], ['bicycles', 2], ['crates', 3], ['sacks', 3], ['boxes', 2], ['store', 2], ['drums', 2], ['chair', 1], ['stack', 2], ['bench', 2], ['bins', 2], ['pots', 2], ['household', 1], ['packed', 1]],
    wall: [['bicycle', 3], ['bicycles', 2], ['carts', 3], ['barrows', 2], ['bricks', 2], ['building', 2], ['bamboo', 2], ['bench', 2], ['bins', 2], ['packed', 2], ['drums', 1], ['milestone', 1]],
  },
  lane: {
    house: [['bicycle', 7], ['pots', 6], ['household', 4], ['tulsi', 3], ['stack', 2], ['chair', 1], ['drums', 2], ['crates', 2], ['sacks', 2], ['laundry', 2], ['boxes', 1], ['chairs', 1], ['bench', 1], ['bricks', 1], ['cot', 1], ['scooter', 2.2]],
    wall: [['laundry', 4], ['bicycle', 4], ['bricks', 3], ['building', 2], ['bamboo', 3], ['drums', 2], ['cot', 2], ['pots', 2], ['barrows', 2], ['carts', 1], ['bins', 2], ['packed', 1], ['household', 1], ['pump', 1], ['tap', 1], ['store', 1], ['scooter', 2]],
  },
};
/** What lies about besides, each by its own density: along the kerb (0) or towards the houses (1). */
const LIES = {
  rubbish: { depth: (rng) => (rng.chance(0.5) ? rng.range(0, 0.15) : rng.range(0.7, 1)), any: [['rubbish', 1]] },
  slabs: { depth: (rng) => rng.range(0, 0.05), any: [['slabs', 1]] },
  bamboo: { depth: (rng) => (rng.chance(0.5) ? 0 : 1), any: [['barrier', 1]] },
  heaps: { depth: (rng) => rng.range(0.6, 1), any: [['building', 3], ['bricks', 3]] },
};
Object.assign(MIX, LIES);
const OF_CLASS = { trunk: 'main', primary: 'main', secondary: 'main', tertiary: 'main', unclassified: 'lane', residential: 'lane', living_street: 'lane' };
/** What still fits where there is little room. */
const SLIM = [['pots', 3], ['bicycle', 3], ['household', 2], ['stack', 1], ['laundry', 1]];
/** What stands with its back at the wall of a house if it stands before one, but never before a door or a shop. */
const LEANING = new Set(['bicycle', 'crates', 'sacks', 'boxes', 'drums', 'pots', 'household', 'stack']);
const AT_WALL = 0.06; // m from its outline, half of that from its solid
const STATION = 170; // m around the station
const DRAINED = 8; // m: along streets up to this wide src/ground draws the covers of drains itself

const plans = new WeakMap();

/** @returns {Map<string, Array<{id: string, chain: import('./chains.js').Chain, s: number, side: 0 | 1, mix: string}>>} by tile */
function clutterWishes(roads, landmarks) {
  let plan = plans.get(roads);
  if (plan) return plan;
  plans.set(roads, (plan = new Map()));
  const [gate, station] = ['lion-gate', 'puri-station'].map((id) => landmarks.find((l) => l.id === id));
  /** What a side of a street is like at a place, or null if nothing stands there. @returns {{mix: string, area: any} | null} */
  const placeAt = (chain, s, side) => {
    const { seg } = chain.part(s);
    const { x, z } = chain.beside(s, side, seg.width / 2 + 3);
    const area = areaOf(seg, gate ? Math.hypot(gate.x - x, gate.z - z) : Infinity);
    if (facesGate(chain, s, side, gate)) return { mix: 'court', area: 'court' };
    if (isGrandRoad(seg)) return { mix: 'road', area };
    if (station && Math.hypot(station.x - x, station.z - z) < STATION) return { mix: 'station', area: 'station' };
    return OF_CLASS[seg.cls] ? { mix: OF_CLASS[seg.cls], area } : null;
  };
  /** @param {string} what a row of density.js @param {(place: {mix: string, area: any}) => string | null} mixOf */
  const along = (chain, side, what, mixOf) => {
    const [{ id: first }] = chain.segments;
    const rng = new Rng('clutter', first, side, what);
    let [s, k] = [rng.range(1.5, 7), 0];
    while (s < chain.length - 1.5) {
      const place = placeAt(chain, s, side);
      const mix = place && mixOf(place);
      const each = mix ? pitch(what, place.area) : Infinity;
      if (each === Infinity) {
        s += 12;
        continue;
      }
      const { x, z } = chain.beside(s, side, chain.part(s).seg.width / 2 + 2);
      const key = tileKeyAt(x, z);
      const id = `${first}/${side}/${what}/${k++}`;
      const wish = { id, order: hash32(id), chain, s, side, mix };
      if (plan.has(key)) plan.get(key).push(wish);
      else plan.set(key, [wish]);
      s += each * rng.range(0.6, 1.4);
    }
  };
  for (const chain of chainsOf(roads)) {
    const [first] = chain.segments;
    for (const side of outerSides(first)) {
      along(chain, side, 'loose', (p) => p.mix);
      if (isGrandRoad(first)) along(chain, side, 'behind', (p) => (p.mix === 'court' ? null : 'back'));
      for (const what of Object.keys(LIES)) if (what !== 'slabs' || first.width > DRAINED) along(chain, side, what, () => what);
    }
  }
  // Should a tile have too many things, some are missing everywhere instead of all of them in one corner.
  for (const list of plan.values()) list.sort((a, b) => a.order - b.order);
  return plan;
}

/** Loose things of a tile. */
export function putClutter(out, plot, roads, landmarks) {
  for (const wish of clutterWishes(roads, landmarks).get(plot.site.key) ?? []) {
    const rng = new Rng('thing', wish.id);
    const { any, house, wall } = MIX[wish.mix];
    const list = any ?? (facing(plot, wish.chain, wish.s, wish.side, 12).house ? house : wall);
    const kind = rng.weighted(list);
    const [i, c] = [out.instances.length, out.colliders.length];
    if (putThing(out, plot, wish, kind, rng)) {
      // Whose solids they are is known here and nowhere else, see src/shared/modelled_pumps.js.
      if (kind === 'pump') (out.pumps ??= []).push({ instances: out.instances.slice(i), colliders: out.colliders.slice(c) });
    } else if (!any) putThing(out, plot, wish, rng.weighted(SLIM), rng);
  }
}

/** @returns {boolean} whether there was room for it */
function putThing(out, plot, { chain, s: wanted, side, mix }, kind, rng) {
  const scene = SCENES[kind](rng);
  const { ground } = scene;
  const { depth } = MIX[mix];
  const back = mix === 'back';
  const rules = { zone: kind !== 'scooter', wall: 0.022, apart: 0.01 };
  if (LEANING.has(kind) && !depth && !back) {
    for (const ds of [0, 1, -1, 2, -2]) {
      const at = atWall(plot, chain, wanted + ds, side, ground, AT_WALL);
      if (at && putUp(out, plot, scene, at, { ...rules, leans: true })) return true;
    }
  }
  const [share, turn] = [depth?.(rng) ?? 1, depth ? rng.range(-0.2, 0.2) : 0];
  for (const ds of depth || back ? [0, 1.1, -1.1] : [0, 1, -1, 2, -2]) {
    const s = wanted + ds;
    if (s < 1 || s > chain.length - 1) continue;
    const edge = chain.part(s).seg.width / 2;
    const least = edge + (back ? 9 : depth ? 0.45 : 0.34) + ground.halfZ + ground.z;
    // At walls, but not so close to houses.
    const room = roomBeside(plot, chain, s, side, ground.halfX, back ? 2 : 0.45, { wall: 0.1, deep: back ? 24 : undefined });
    const most = room - (ground.halfZ - ground.z);
    if (most < least) continue;
    // Where no house or wall is near, what would stand there comes to the kerb: nothing is left in the middle of an open place.
    const open = depth && share > 0.5 && room > edge + DEEP;
    const first = least + (most - least) * (open ? 1 - share : share);
    for (const step of depth ? [0, 0.9, -0.9] : [0, -0.15]) {
      const offset = first + step;
      if (offset < least || offset > most) continue;
      const spot = chain.beside(s, side, offset);
      if (putUp(out, plot, scene, { x: spot.x, z: spot.z, yaw: spot.yaw + turn }, rules)) return true;
    }
  }
  return false;
}

/** Boards behind the stalls where no houses stand. */
export function putHoarding(out, plot, spot, rng) {
  return putUp(out, plot, SCENES.hoarding(rng), spot, { zone: false, wall: 0.022 });
}
