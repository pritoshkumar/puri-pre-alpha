// The forecourt of the railway station: a stand with marked bays for auto and battery rickshaws, its boards, a shed and benches
// for those who wait with their luggage, a row of tea stalls, seats around trees, bollards before the entrance.
//
// All of it is MODELLED. The building is being rebuilt, and no source says what its forecourt looks like meanwhile; this is what
// stands in front of most Indian stations. The vehicles in the bays belong to src/traffic: see STAND in station_plan.js.

import { Rng } from '../shared/rng.js';
import { chainsOf } from './chains.js';
import { SCENES, strew } from './clutter.js';
import { LAMP } from './poles.js';
import { shape } from './placing.js';
import { disc, putUp, rect, thing, together } from './scenes.js';
import { tileKeyAt } from './site.js';
import { KINDS } from './stalls.js';
import { BOARDS, CHAIN, KERB, SEAT, shedOf } from './station_models.js';
import { BAY, ORIGIN, ROWS, STAND, TO_BUILDING, TO_ENTRY, TO_TOWN, U, YAW, world } from './station_plan.js';
import { POST } from './vehicle_limits.js';

const endOf = (row) => row.u + row.n * BAY.wide;
const strip4 = (u0, v0, u1, v1) => [world(u0, v0), world(u1, v0), world(u1, v1), world(u0, v1)];
/** Concrete below the stand, and pavers before the entrance. @type {import('./paving.js').Paved[]} */
export const PAVED = [
  {
    id: 'stand', material: 'concrete_road', tone: 0.8, angle: -Math.atan2(U[1], U[0]),
    ring: [[20.6, 10.8], [62, 10.8], [62, 24.3], [28, 24.3], [18.6, 21.4], [12.9, 17.6], [14.6, 14]].map((p) => world(...p)),
    lines: ROWS.flatMap(({ u, v, n }) => Array.from({ length: n + 1 }, (_, i) => strip4(u + i * BAY.wide - 0.05, v - BAY.long / 2, u + i * BAY.wide + 0.05, v + BAY.long / 2))),
    oil: STAND.bays.map(({ x, z }) => [x, z]),
  },
  { id: 'entrance', material: 'paver', tone: 0.9, angle: -Math.atan2(U[1], U[0]), ring: strip4(-13, -8.9, 13, -1.95) },
];

// --- What stands there ------------------------------------------------------------------------------------------

const luggage = (x, z, turn = 0) => thing('street_luggage', x, z, turn);
/** A bench and beside it what its people travel with. */
const waiting = () => together(thing('street_bench', -0.72, 0), luggage(0.75, 0.02, -0.05));
const single = (model, o, ground, solids) => ({ ground, items: [], solids, single: [[model, 0, 0, 0, o]] });

function boardOf(model, tag, o) {
  const { width, bottom, height } = BOARDS[model];
  const posts = [-1, 1].map((s) => disc(tag, (s * width * 0.72) / 2, 0, 0.045, bottom));
  return single(model, o, { z: 0, halfX: width / 2 + 0.05, halfZ: 0.1 }, [...posts, { ...rect(tag, 0, 0.05, width / 2 + 0.045, 0.07, bottom + height + 0.05), from: bottom - 0.05 }]);
}

/** Raised end of a row with bollards at its corners, and a board or a lamp on it. */
function island(on) {
  const [halfX, halfZ] = [0.6, BAY.long / 2];
  const kerb = rect('prop:kerb', 0, 0, halfX, halfZ, KERB);
  const posts = [-1, 1].map((s) => [0, s * (halfZ - 0.25)]);
  const scene = { ground: { z: 0, halfX, halfZ }, items: posts.map(([x, z]) => ['street_post', x, z, 0]), solids: [kerb, ...posts.map(([x, z]) => disc('prop:bollard', x, z, POST.r, POST.height))], single: [['kerb', 0, 0, 0, { halfX, halfZ }]] };
  if (on === 'lamp') return { ...scene, items: [...scene.items, ['street_lamp', 0, 0, Math.PI]], solids: [...scene.solids, disc('prop:lamp', 0, 0, LAMP.r, LAMP.height)] };
  const sign = boardOf('stand', 'prop:board', on);
  return { ...scene, solids: [...scene.solids, ...sign.solids.map((q) => ({ ...q, x: -q.z, z: q.x, turn: TO_ENTRY }))], single: [...scene.single, ['stand', 0, 0, TO_ENTRY, on]] };
}

const kerbOf = (halfX) => single('kerb', { halfX, halfZ: 0.09 }, { z: 0, halfX, halfZ: 0.09 }, [rect('prop:kerb', 0, 0, halfX, 0.09, KERB)]);
function chainOf(spans) {
  const half = (spans * CHAIN.span) / 2;
  const posts = Array.from({ length: spans + 1 }, (_, i) => disc('prop:chain_post', i * CHAIN.span - half, 0, CHAIN.r, CHAIN.height));
  return single('chain', { spans }, { z: 0, halfX: half + CHAIN.r, halfZ: CHAIN.r }, [...posts, rect('prop:chain', 0, 0, half, 0.02, CHAIN.height - 0.05)]);
}
function shed(bays) {
  const { x, z, posts, post, benches, bench, ridge } = shedOf(bays);
  return {
    ground: { z: 0, halfX: x, halfZ: z }, name: 'Shed for passengers', items: [], single: [['shed', 0, 0, 0, { bays }]],
    solids: [
      ...posts.flatMap((p) => [-1, 1].map((s) => disc('prop:shed_post', p, s * post, 0.055, ridge - 0.5))),
      ...benches.flatMap((b) => [...[-1, 1].map((s) => rect('prop:bench', b, s * 0.25, bench, 0.24, 0.45)), rect('prop:bench_back', b, 0, bench, 0.05, 0.86)]),
    ],
  };
}
/** Bollards between the driveway and the entrance, people walk between them. */
const bollards = (n, pitch) => ({
  ground: { z: 0, halfX: ((n - 1) * pitch) / 2 + 0.1, halfZ: 0.1 },
  items: Array.from({ length: n }, (_, i) => ['street_post', (i - (n - 1) / 2) * pitch, 0, 0]),
  solids: Array.from({ length: n }, (_, i) => disc('prop:bollard', (i - (n - 1) / 2) * pitch, 0, POST.r, POST.height)),
});
const lamp = () => ({ ground: { z: 0, halfX: 0.2, halfZ: 0.2 }, items: [['street_lamp', 0, 0, 0]], solids: [disc('prop:lamp', 0, 0, LAMP.r, LAMP.height)] });

const [AUTOS, TOTOS] = ROWS;
/** The stand, and what is before the entrance: [u, v, turned by, what]. */
const STANDING = [
  [AUTOS.u - 0.75, AUTOS.v, 0, () => island({ vehicle: 'auto', text: 'stand:autos' })],
  [TOTOS.u - 0.75, TOTOS.v, 0, () => island({ vehicle: 'toto', text: 'stand:totos' })],
  [endOf(TOTOS) + 0.75, TOTOS.v, 0, () => island('lamp')],
  [44.8, 24.05, 0, () => kerbOf(15.2)],
  [28.8, 10.95, 0, () => chainOf(4)], [39.8, 10.95, 0, () => chainOf(4)], [51.4, 10.95, 0, () => chainOf(5)],
  [19.4, 12.2, TO_ENTRY, () => boardOf('fares', 'prop:board', { text: 'stand:fares' })],
  [0, -3.3, 0, () => bollards(13, 1.5)],
];
/** For those who wait. All of it can stand a little farther on when a tree of src/plots has taken its place, or be smaller. */
const MOVABLE = [
  [29.6, 8.1, TO_TOWN, () => shed(3), () => shed(2), () => shed(1)], [24.9, 22.2, TO_BUILDING, waiting], [16.6, 8.4, TO_TOWN, waiting], [48.2, 8.6, TO_TOWN, waiting],
  [13.4, -5.4, TO_TOWN, waiting], [-13.6, -5.4, TO_TOWN, waiting], [63.4, 23.6, TO_ENTRY, () => SCENES.bins()], [20, 8.3, TO_TOWN, () => SCENES.bins()],
  [56.6, 8.8, TO_TOWN, () => SCENES.bins()], [38.2, 8.2, TO_TOWN, () => SCENES.tap()], [54, 9.4, TO_TOWN, lamp], [20.4, 6.2, TO_TOWN, lamp],
];
/** How much farther on, along and across, the nearest first. */
const ELSEWHERE = Array.from({ length: 57 }, (_, i) => i / 2 - 14).flatMap((a) => [-1.4, -0.7, 0, 0.7, 1.4].map((b) => [a, b])).sort((p, q) => Math.hypot(p[0], 3 * p[1]) - Math.hypot(q[0], 3 * q[1]));
/** The same for the row of tea stalls: farther from the street. */
const BEHIND = [0, -0.5, -1, -1.6, -2.4].flatMap((b) => [[0, b], [0.4, b], [-0.4, b]]);

/** Tea and what goes with it, side by side along the driveway on the town side; its way number, from where to where. */
const TEA_ROW = { way: 'way/870235923', side: 0, from: 161.4, to: 199, kinds: [['cart', 'fruit'], ['tea', ''], ['cart', 'bananas'], ['cabin', 'open'], ['tea', ''], ['table', 'sweets'], ['tea', ''], ['cabin', 'shut'], ['cart', 'snacks'], ['tea', '']] };

const plans = new WeakMap();

/** Everything with its place in the world, by tile. */
function planned(roads) {
  let plan = plans.get(roads);
  if (plan) return plan;
  plans.set(roads, (plan = new Map()));
  const add = (one) => {
    const key = tileKeyAt(one.at.x, one.at.z);
    if (plan.has(key)) plan.get(key).push(one);
    else plan.set(key, [one]);
  };
  [...STANDING, ...MOVABLE].forEach(([u, v, turn, ...makes], i) => {
    const [x, z] = world(u, v);
    add({ scenes: makes.map((make) => make(new Rng('station', i))), at: { x, z, yaw: YAW + turn }, rules: { apart: 0.02 }, moves: i < STANDING.length ? null : ELSEWHERE });
  });
  const { way, side, from, to, kinds } = TEA_ROW;
  const chain = chainsOf(roads).find((c) => c.segments[0].id.startsWith(`${way}#`));
  let s = from;
  for (const [i, [kind, goods]] of (chain ? kinds : []).entries()) {
    const rng = new Rng('tea row', i);
    const scene = KINDS[kind](goods, rng);
    const { halfX, halfZ, z } = scene.ground;
    s += halfX;
    if (s + halfX > to) break;
    const spot = chain.beside(s, side, chain.part(s).seg.width / 2 + 0.55 + halfZ + z + rng.range(0, 0.25));
    add({ scenes: [scene], at: { x: spot.x, z: spot.z, yaw: spot.yaw + rng.range(-0.04, 0.04) }, rules: { apart: 0.05 }, moves: BEHIND, stall: { kind, goods, rng } });
    s += halfX + rng.range(0.15, 0.6);
  }
  return plan;
}

/** @param {import('./scenes.js').Placed & {single: any[], paved: any[]}} out */
export function putStation(out, plot, roads, landmarks) {
  if (!landmarks.some((l) => l.id === 'puri-station')) return;
  const { site } = plot;
  for (const p of PAVED) if (p.ring.some(([x, z]) => site.holds(x, z))) out.paved.push(p);
  const home = site.key === tileKeyAt(...ORIGIN);
  if (home) seats(out, plot);
  const list = planned(roads).get(site.key) ?? [];
  for (const { scenes, at, rules, moves } of list) if (!moves) putUp(out, plot, scenes[0], at, { landmark: true, ...rules });
  // Bays and the way in are taken, though nothing solid stands there.
  if (home) for (const ring of [...ROWS.map(({ u, v, n }) => strip4(u, v - BAY.long / 2, u + n * BAY.wide, v + BAY.long / 2)), strip4(13, 14.9, 66, 20.1)]) plot.take(shape(ring));
  const stalls = [];
  for (const { scenes, at: { x, z, yaw }, rules, moves, stall } of list) if (moves) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    search: for (const scene of scenes) for (const [a, b] of moves) {
      const there = putUp(out, plot, scene, { x: x + a * c + b * s, z: z - a * s + b * c, yaw, size: 1 }, { landmark: true, ...rules });
      if (!there) continue;
      if (stall) stalls.push([scene, stall, there]);
      break search;
    }
  }
  // The plan stays, and the tile is built again whenever its data have been read anew: that must not go on drawing from the same stream.
  for (const [scene, { kind, goods, rng }, at] of stalls) strew(out, plot, kind, goods, scene, at, rng.copy());
}

const SEATS = 2;
/** Seats of masonry around the trees nearest to the stand that have a kerb and no bench. */
function seats(out, plot) {
  const plots = plot.ctx.plots ?? [];
  const [cx, cz] = world(53, 12);
  const kerbs = plots.filter((p) => p.tag === 'plot:kerb' && !p.ring && Math.hypot(p.x - cx, p.z - cz) < 24).sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
  let n = 0;
  for (const { x, z, r } of kerbs) {
    if (n === SEATS) return;
    if (putUp(out, plot, seatAround(r + 0.03), { x, z, yaw: YAW }, { landmark: true, apart: 0.02, tree: { x, z } })) n++;
  }
}

function seatAround(r) {
  const { height, wide } = SEAT;
  const [n, a, b] = [8, r, r + wide];
  const at = (k, d) => [Math.cos((k / n) * 2 * Math.PI) * d, Math.sin((k / n) * 2 * Math.PI) * d];
  const out = b / Math.cos(Math.PI / n);
  return {
    ground: { z: 0, halfX: b, halfZ: b }, items: [], single: [['seat', 0, 0, 0, { r }]],
    solids: Array.from({ length: n }, (_, k) => ({ tag: 'prop:bench', x: 0, z: 0, ring: [at(k, a), at(k, out), at(k + 1, out), at(k + 1, a)], height })),
  };
}
