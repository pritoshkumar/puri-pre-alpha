// The town beach on both sides of Swargadwar: plastic chairs for rent in rows that look at the sea, umbrellas, carts and stalls
// with tea, coconuts, snacks and shells. That there are such stalls, chairs and umbrellas is reported, the last two only in
// summaries of search results (docs/references/street.md); where they stand is MODELLED. None near the cremation ground, and
// none on the managed stretch in the east. Beyond that lie fishing boats: second half of this file.

import { closestOnLine } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { WORLD } from '../shared/world_config.js';
import { BOATS, BOAT_TINTS } from './boat_models.js';
import { chainsOf } from './chains.js';
import { SCENES, strew } from './clutter.js';
import { box, gap } from './placing.js';
import { disc, labelAll, putUp, rect } from './scenes.js';
import { KINDS } from './stalls.js';
import { UMBRELLA } from './stall_models.js';

const STREET = 'Marine Drive Road';
const PITCH = 19; // m along the beach from one group to the next
const [NEAR, FAR] = [330, 900]; // m from Swargadwar: a group at every place, and none any more
const QUIET = 70; // m around the cremation ground
/** 1.65 m above mean sea level. The waves run up to 0.5 m, the highest water of spring tides to 1.2 m (src/coast/params.js). */
const DRY = WORLD.seaLevel + 1.65;
/** On sand things stand on uneven ground and sink in a little. */
const SAND = Object.freeze({ on: new Set(['beach']), apart: 0.75, slope: 0.13 });

const SELLERS = [[['cart', 'coconuts'], 4], [['cart', 'snacks'], 4], [['cart', 'peanuts'], 3], [['tea', ''], 4], [['table', 'shells'], 3], [['table', 'toys'], 2], [['cart', 'fruit'], 1]];
/** Those who rent out chairs have all of them in one colour. */
const CHAIRS = [0xb5342f, 0xb5342f, 0x2f66b0, 0x2f66b0, 0x3f8a55, 0xd9a233, 0xe6e2d8];
const UMBRELLAS = [0x2f66b0, 0xc04a38, 0x3f8052, 0xdfae3a, 0xe07b32];

/** Chairs side by side, with or without an umbrella between them. A body does not fit between two of them. */
function row(rng, n, tint, shaded) {
  const [pitch, pole] = [0.64, shaded ? 0.42 : 0];
  const half = (n * pitch + pole) / 2;
  const items = Array.from({ length: n }, (_, i) => ['street_chair', -half + (i + 0.5) * pitch + (i >= n >> 1 ? pole : 0), rng.range(-0.05, 0.05), rng.range(-0.12, 0.12), tint]);
  const solids = [rect('prop:chairs', 0, 0, half, 0.37, 0.8)];
  if (shaded) {
    const x = -half + (n >> 1) * pitch + pole / 2;
    items.push(['street_umbrella', x, 0, 0, rng.pick(UMBRELLAS)]);
    solids.push(disc('prop:umbrella', x, 0, 0.03, UMBRELLA.top, 0.8));
  }
  return { ground: { z: 0, halfX: half, halfZ: 0.37 }, items, solids };
}

/** Where the sand beside the road is dry: metres from the middle of the road, or null where it is too narrow. */
function drySand(level, chain, s, side) {
  let [from, to] = [0, 0];
  for (let off = chain.part(s).seg.width / 2 + 3; off < 90; off++) {
    const { x, z } = chain.beside(s, side, off);
    if (level(x, z) >= DRY) {
      from ||= off;
      to = off;
    } else if (from) break;
  }
  return to - from < 14 ? null : [from, to];
}

/** @param {import('./scenes.js').Placed} out */
export function putBeach(out, plot, roads, landmarks) {
  const ground = landmarks.find((l) => l.kind === 'cremation_ground');
  if (!ground || !plot.tile.surfaces.some((s) => s.kind === 'beach')) return;
  const { site, common } = plot;
  const ring = ground.rings?.[0];
  const near = (x, z, by) => x > site.x0 - by && x < site.x1 + by && z > site.z0 - by && z < site.z1 + by;
  for (const chain of chainsOf(roads)) {
    const [{ name, id }] = chain.segments;
    if (name?.en !== STREET) continue;
    for (const side of [0, 1]) for (let i = 0; (i + 0.5) * PITCH < chain.length; i++) {
      const rng = new Rng('beach', id, side, i);
      const s = (i + 0.5) * PITCH + rng.range(-3, 3);
      const at = chain.beside(s, side, 30);
      const far = Math.hypot(at.x - ground.x, at.z - ground.z);
      if (!near(at.x, at.z, 60) || !rng.chance((FAR - far) / (FAR - NEAR)) || (ring && closestOnLine(at.x, at.z, ring, true).dist < QUIET)) continue;
      const dry = drySand(out.level, chain, s, side);
      if (dry) group(out, plot, common, chain, s, side, dry, rng);
    }
  }
}

function group(out, plot, common, chain, s, side, [from, to], rng) {
  const spot = (u, off) => chain.beside(Math.max(0, Math.min(chain.length, s + u)), side, off);
  // Rows look at the sea, the first close to the wet sand.
  const [tint, turn] = [rng.pick(CHAIRS), rng.range(-0.09, 0.09)];
  let name = 'Plastic chairs for rent'; // said once for each group
  for (let k = 0, n = rng.int(2, 4); k < n; k++) {
    const { x, z, yaw } = spot(rng.range(-0.9, 0.9), to - 1.2 - k * 1.75);
    const chairs = row(rng, rng.int(3, 6), tint, rng.chance(0.55));
    if (putUp(out, plot, { ...chairs, name }, { x, z, yaw: yaw + Math.PI + turn }, SAND)) name = undefined;
  }
  // Who sells something looks at the way along the beach.
  for (const u of rng.chance(0.6) ? [-5.2, 4.6] : [rng.range(-6, 6)]) {
    const [kind, goods] = rng.weighted(SELLERS);
    const stall = KINDS[kind](goods, rng);
    const wanted = from + rng.range(3, 0.5 * (to - from));
    for (const step of [0, 1.5, -1.5, 3, 4.5, 6]) {
      const { x, z, yaw } = spot(u, wanted + step);
      const way = (k) => common.walks.distance(x + k * 3 * Math.sin(yaw), z + k * 3 * Math.cos(yaw), 40);
      const at = { x, z, yaw: yaw + (way(1) <= way(-1) ? 0 : Math.PI) + rng.range(-0.12, 0.12), size: 1 };
      const there = wanted + step > to - 3 ? null : putUp(out, plot, stall, at, SAND);
      if (!there) continue;
      strew(out, plot, kind, goods, stall, there, rng, SAND);
      break;
    }
  }
  if (rng.chance(0.5)) {
    const { x, z, yaw } = spot(rng.range(8, 9), from + 4);
    putUp(out, plot, SCENES.bins(rng), { x, z, yaw }, SAND);
  }
}

// --- Fishing boats ----------------------------------------------------------------------------------------------
//
// That boats with colourful hulls are pulled up on the beach of Puri is documented (docs/references/street.md). On which stretch
// they lie is said by no source that could be used here: the quiet sand in the east, their number and how they lie are MODELLED.

const EAST = 2050; // m, from there to the end of the modelled area: well beyond the managed stretch
const TO_SEA = 0.3; // yaw of somebody who looks at the sea there: the shore runs straight
const FLEET = 15; // boats in a tile at most; the sand in the east lies in three of them
const APART = 12; // m from one group to the next, so that one can always walk past
const ON_SAND = Object.freeze({ on: SAND.on, apart: 0.4, slope: 0.16 });
const FLEETS = [['street_boat', 6], ['street_boat_motor', 5], ['street_boat_small', 2]];
const GEAR = [['street_nets', 4], ['street_nets_covered', 2], ['street_fish_box', 3], ['street_oars', 3], ['street_anchor', 2]];

const lying = (name, tint) => {
  const { halfX, halfZ, solids } = BOATS[name];
  return { ground: { z: 0, halfX, halfZ }, items: [[name, 0, 0, 0, tint]], solids };
};
/** Half the width of a hull. */
const beam = ({ solids }) => Math.max(...solids.flatMap((q) => q.ring?.map(([x]) => Math.abs(x)) ?? q.halfX));
/** From a place on the sand: `u` metres along the shore, `v` towards the sea. */
const beside = ({ x, z, yaw }, u, v, turn) => ({ x: x + u * Math.cos(yaw) + v * Math.sin(yaw), z: z - u * Math.sin(yaw) + v * Math.cos(yaw), yaw: yaw + turn });

/** Groups of boats side by side with their bows to the sea, those nearest to the water first. @param {import('./scenes.js').Placed} out */
export function putBoats(out, plot) {
  const { site, common, tile } = plot;
  if (site.x1 <= EAST || !tile.surfaces.some((s) => s.kind === 'beach')) return;
  const rng = new Rng('boats', site.key);
  const edge = APART / 2; // the tile beside this one keeps as much
  const spots = [];
  for (let x = Math.max(EAST, site.x0) + edge; x < site.x1 - edge; x += 3) for (let z = site.z0 + edge; z < site.z1 - edge; z += 3) {
    if (!common.area.has(x, z) || site.at(x, z)?.kind !== 'beach' || out.level(x, z) < DRY || common.walks.distance(x, z, 2) < 2) continue;
    spots.push({ x, z, yaw: TO_SEA + rng.range(-0.08, 0.08), inland: rng.range(0, 8) - x * Math.sin(TO_SEA) - z * Math.cos(TO_SEA), group: null });
  }
  spots.sort((a, b) => a.inland - b.inland);
  /** Is the sand free and dry under a boat? */
  const free = (o) => {
    const heights = [[o.x, o.z], ...o.ring].map((p) => out.level(...p));
    const low = Math.min(...heights);
    return low > DRY && Math.max(...heights) - low < ON_SAND.slope && !plot.conflict(o, { ...ON_SAND, border: edge });
  };
  /** The next boat on a side of a place: the side of the last hull there is `far` metres away. */
  const next = (spot, far, side) => {
    const name = rng.weighted(FLEETS);
    const scene = lying(name, rng.pick(BOAT_TINTS[name]));
    const u = far && side * (far + (rng.chance(0.2) ? rng.range(2.9, 3.4) : rng.range(0.9, 1.9)) + beam(scene));
    const at = beside(spot, u, far && rng.range(-0.7, 0.7), rng.range(-0.05, 0.05));
    return { scene, far: Math.abs(u) + beam(scene), u, at, o: box(at.x, at.z, scene.ground.halfX, scene.ground.halfZ, at.yaw) };
  };
  /** The boats that find room around a place. */
  const around = (spot) => {
    const group = [next(spot, 0, 1)];
    if (!free(group[0].o)) return [];
    for (const side of [1, -1]) for (let { far } = group[0]; group.length < 7;) {
      const boat = next(spot, far, side);
      if (!free(boat.o)) break;
      group.push(boat);
      ({ far } = boat);
    }
    return group;
  };
  const others = []; // outlines of the boats that lie there already
  const apart = ({ o }) => others.every((m) => gap(o, m, APART) >= APART);
  for (let n = rng.int(3, 7); n >= 3 && others.length + n <= FLEET;) {
    const spot = spots.find((p) => (p.group ??= around(p)).length >= n && p.group.slice(0, n).every(apart));
    if (!spot) {
      n--;
      continue;
    }
    const group = spot.group.slice(0, n);
    for (const { scene, at, o } of group) {
      const there = putUp(out, plot, scene, at, ON_SAND);
      if (!there) continue;
      others.push(o);
      labelAll(out, { text: { en: 'Fishing boat (place assumed)' }, kind: 'stall', src: 'modelled' }, scene, there);
    }
    for (const boat of group) if (rng.chance(0.75)) putGear(out, plot, spot, boat, rng);
    n = Math.min(rng.int(3, 7), FLEET - others.length);
  }
}

/** A net, a box, oars or an anchor beside a boat or behind it, where there is room. */
function putGear(out, plot, spot, { u, scene }, rng) {
  const gear = lying(rng.weighted(GEAR));
  const [half, long] = [gear.ground.halfX, gear.ground.halfZ];
  const flat = gear.solids.length < 2 && gear.solids[0]?.tag !== 'prop:fish_box'; // is not kept off a hull by a solid of its own
  for (let k = 0; k < 4; k++) {
    const side = rng.chance(0.5) ? 1 : -1;
    const [a, b] = rng.chance(0.5) ? [side * (beam(scene) + half + 0.25), rng.range(-0.5, 0.2) * scene.ground.halfZ] : [side * rng.range(0, 1.3), -scene.ground.halfZ - long - rng.range(0.3, 1.6)];
    if (putUp(out, plot, gear, beside(spot, u + a, b, rng.range(-0.25, 0.25)), { ...ON_SAND, apart: flat ? 0.01 : 0 })) return;
  }
}
