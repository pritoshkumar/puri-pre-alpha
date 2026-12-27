// Motorcycles and scooters that shopkeepers and customers have left along Grand Road where src/traffic parks hardly any: in uneven
// groups, no two at the same angle, some two deep, some under a cover or with a sack on the seat. All MODELLED. None stands on ground
// that is closed to vehicles.

import { convexHull } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { SPECS } from '../traffic/specs.js';
import { chainsOf } from './chains.js';
import { areaOf, density } from './density.js';
import { isGrandRoad, sideOf } from './lines.js';
import { RULES, box, gap } from './placing.js';
import { facing, outerSides, putUp } from './scenes.js';
import { tileKeyAt } from './site.js';

/**
 * How many two-wheelers src/traffic would like to park along Grand Road, for every 12.5 m from the Lion Gate: on the north-western side
 * and on the south-eastern one, in base 36. It plans around houses, walls and stalls (data/world/walls.json), but not around what is
 * put here; to make its plan again here would take each worker a third of a second. tests/street/parked.test.mjs compares both.
 */
export const PLANNED = [
  '00000000000000010000000002003003600000000000000007000002000000004008202c04043840030200000453200304435400000' +
    '00022034000600127002100005200020220030100043003000300032000020000000050000053000006757240092000000000000000',
  '00000700000000000000000000000000000000002000340070000340631700000000000052045002400000090000000300062000120' +
    '003000020000040000400000000000050313000000000140000200001330050022900043000000006206a6800000000000039a47560',
];
export const BIN = 12.5;
const ROOM = 0.88; // share of them that find a place between everything else
/** Shares of the numbers in density.js: where src/traffic has fewer there are some of these, too. Near the temple hardly any of its own find room. */
const FILL = { temple: 0.72, grand: 0.42 };
/** Of src/traffic, per 100 m around a place. */
const parkedAt = (side, toGate) => (ROOM * 100 * parseInt(PLANNED[side][Math.floor(toGate / BIN)] ?? '0', 36)) / BIN;

const THROW = 16; // of the dice, as in shopfronts.js
const HALF = { x: 0.37, z: 0.98 }; // of a parked one, seen from above,
const SHIFT = 0.08; // which leans over to its left
/** What sticks out of one: its wheels, handlebars and footrests. */
const TIPS = [[0.12, 1], [-0.08, 1], [-0.33, 0.62], [-0.33, -0.5], [-0.1, -1], [0.2, -1], [0.44, -0.5], [0.5, 0.45]];
const JUTE = [0xb59a6a, 0xa88c5c, 0xc2a877, 0xd8d3c4];
const COVERS = [0x8d9092, 0x4c5a6c, 0x33363a, 0x5f6f80, 0xa9adb0, 0x7a7f6e];
const HEIGHT = 1.13;
const BEFORE = { house: 2.4, wall: 0.4 }; // m that stay free there
const FAR = 9; // m from the carriageway, at most

/** Across the kerb, at an angle to the line straight across it. */
const depthAt = (angle) => 2 * (HALF.z * Math.cos(angle) + HALF.x * Math.sin(Math.abs(angle))) + 0.04;

/** Some of them side by side, at most `room` deep. @returns {import('./scenes.js').Scene} */
export function group(n, room, rng) {
  let least = 0;
  while (depthAt(least) > room && least < 1.45) least += 0.05;
  if (least > 1) n = Math.min(n, 2); // one behind the other
  const side = rng.chance(0.5) ? 1 : -1;
  const base = Math.min(1.45, least + rng.range(0, 0.35));
  const noseIn = rng.chance(0.75);
  const items = [];
  const all = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const angle = side * Math.max(least, Math.min(1.5, base + rng.range(-0.26, 0.26)));
    const turn = angle + (noseIn !== rng.chance(0.12) ? Math.PI : 0);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const z = rng.range(-1, 1) * Math.max(0, Math.min(0.14, (room - depthAt(angle)) / 2));
    const outline = (u) => box(u + SHIFT * c, z - SHIFT * s, HALF.x, HALF.z, turn);
    if (i) for (x += 0.5; gap(outline(x), all.at(-1).o, 0.1) < 0.02;) x += 0.03;
    if (i && rng.chance(0.3)) x += rng.range(0, 0.05);
    const mid = x;
    const at = (a, b) => [mid + a * c + b * s, z - a * s + b * c];
    all.push({ o: outline(x), at });
    const [proto, tint] = rng.weighted([[['street_motorcycle', rng.weighted(SPECS.motorcycle.tints)], 40], [['street_motorcycle_old', rng.weighted(SPECS.motorcycle.tints)], 22], [['street_scooter', rng.weighted(SPECS.scooter.tints)], 30], [['street_motorcycle_cover', rng.pick(COVERS)], 8]]);
    items.push([proto, x, z, turn, tint]);
    if (proto !== 'street_motorcycle_cover' && rng.chance(0.09)) items.push(['street_sack', ...at(0.12, -0.45), turn, rng.pick(JUTE), 0.79, 0.72]);
  }
  // One outline around all of them, from the wheels and handlebars of the outer ones.
  const ring = convexHull(all.flatMap(({ at }) => TIPS.map(([a, b]) => at(a, b))));
  const [xs, zs] = [0, 1].map((k) => [Math.min(...ring.map((p) => p[k])), Math.max(...ring.map((p) => p[k]))]);
  const [mx, mz] = [(xs[0] + xs[1]) / 2, (zs[0] + zs[1]) / 2];
  return {
    ground: { z: 0, halfX: (xs[1] - xs[0]) / 2, halfZ: (zs[1] - zs[0]) / 2 }, items: items.map(([p, a, b, ...rest]) => [p, a - mx, b - mz, ...rest]),
    solids: [{ tag: 'prop:motorcycle', x: 0, z: 0, ring: ring.map(([a, b]) => [a - mx, b - mz]), height: HEIGHT }],
  };
}

const plans = new WeakMap();

function wishes(roads, landmarks) {
  let plan = plans.get(roads);
  if (plan) return plan;
  plans.set(roads, (plan = new Map()));
  const gate = landmarks.find((l) => l.id === 'lion-gate');
  if (!gate) return plan;
  for (const chain of chainsOf(roads)) {
    const [first] = chain.segments;
    if (!isGrandRoad(first)) continue;
    for (const side of outerSides(first)) {
      const rng = new Rng('wheels', first.id, side, THROW);
      for (let [s, k] = [rng.range(2, 8), 0]; s < chain.length - 2;) {
        const { x, z, yaw } = chain.beside(s, side, chain.part(s).seg.width / 2 + 2);
        const toGate = Math.hypot(x - gate.x, z - gate.z);
        const area = areaOf(first, toGate);
        const lack = FILL[area] * density('twoWheelers', area) - parkedAt(sideOf(yaw), toGate);
        if (lack < 1) {
          s += 6;
          continue;
        }
        const n = rng.weighted([[1, 2], [2, 4], [3, 5], [4, 4], [5, 3], [7, 1]]);
        const id = `${first.id}/${side}/${k++}/${THROW}`;
        const key = tileKeyAt(x, z);
        const wish = { id, chain, s, side, n };
        if (plan.has(key)) plan.get(key).push(wish);
        else plan.set(key, [wish]);
        s += Math.max(n * 0.9 + 1.4, ((100 * n) / lack) * rng.range(0.6, 1.4));
      }
    }
  }
  return plan;
}

/** @param {import('./scenes.js').Placed} out @param {import('./placing.js').Plot} plot @param {any} roads @param {any[]} landmarks */
export function putWheels(out, plot, roads, landmarks) {
  for (const { id, chain, s, side, n } of wishes(roads, landmarks).get(plot.tile.key) ?? []) {
    const rng = new Rng('group', id);
    /** @returns {number} m from the kerb to the far side of the group, 0 if there is no place for it */
    const put = (many, from) => {
      for (const [k, by] of [[many, 0], [many, 2.5], [many, -2.5], [Math.min(many, 2), 1], [1, -1]]) {
        const u = s + by;
        if (u < 2 || u > chain.length - 2) continue;
        const { d, house } = facing(plot, chain, u, side, FAR);
        const room = d - (house ? BEFORE.house : BEFORE.wall) - from;
        if (room < 0.9) continue;
        const scene = group(k, room, rng);
        const deep = 2 * scene.ground.halfZ;
        const off = from + rng.float() * Math.min(1.2, Math.max(0, room - deep));
        const at = chain.beside(u, side, chain.part(u).seg.width / 2 + 0.1 + off + scene.ground.halfZ);
        if (putUp(out, plot, scene, at, { apart: 0.05 })) return off + deep;
      }
      return 0;
    };
    const behind = put(n, RULES.road - 0.06);
    if (behind && rng.chance(0.3)) put(Math.max(1, n + rng.int(-2, 1)), behind + 0.06);
  }
}
