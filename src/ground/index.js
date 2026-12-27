// The ground of one tile: carriageways, lanes, sidewalks, plazas, kerbs, drains, markings, dust, earth and tanks, built from
// the walkable partition in data/world/tiles and the streets in data/world/roads.json.
//
//   buildGround(tile, ctx) -> {parts, colliders, instances: [], labels: []}
//
//   ctx.lod       0 | 1 | 2
//   ctx.terrain   {heightAt(x, z)}
//   ctx.roads     data/world/roads.json as loaded, optional. Without it there are no joints, drains, repairs or markings,
//                 because a surface polygon alone does not know its street.
//   ctx.corridor  corridorOf(landmarks), optional. Without it the corridor round the temple is one plain pavement.
//   ctx.skip      surface kinds or materials that somebody else draws, e.g. ['beach', 'water_sea'] with the coast module
//   ctx.furniture instances of the street furniture [{proto, x, z}], optional: the ground is wet at its tea stalls and taps,
//                 and litter lies around stalls. Without it there are wet places where stalls would stand.
//   ctx.landmarks data/world/landmarks.json, optional: water inside a landmark of the kind `tank` has stone steps, all other a
//                 natural bank.
//
// Who draws what. partition.js prepares the surfaces of the tile, streets.js the streets, outline.js the edges. Tarmac is in
// asphalt.js, other roadways and sidewalks in roadway.js, plazas, the corridor and railway platforms in paving.js, lawns in lawns.js, tanks and
// ponds in water.js, railway tracks in rails.js. What lies between a street and its houses is divided into lots (fronts.js) with
// a finish each (pavings.js), which dressing.js puts together with the traces of use (usage.js), water (wet.js) and what lies
// about (strew.js); open ground behind the lots is yards (yards.js). The coast module draws the sand of the beach, strand.js what
// is left on it.
//
// Heights. A surface is drawn at terrain + WORLD.lift[kind], exactly where the collision world has it. Details are cut out of
// their surface, never laid on it, with these exceptions:
//   * ramps at crossings, ledges before houses, heaps of sand or rubble, and rails rise above it and bring colliders of the same
//     shape; sleepers look 3 cm out of the ballast
//   * soil at the foot of walls is a thin wedge that rises at most CREST (edges.js) and crosses the ground at an angle
//   * slabs over drains that have tipped or broken lie up to 1.5 cm higher at one end (drains.js); the collision world does not
//     know
//   * loose sand, leaves, cracks and oil are cut-out cards 2.5 to 7 mm above it (cards.js, material `grit`), on the beach up
//     to 2 cm, more in hollows, because the triangles of the coast module are large; chipped paint lies 3 mm off a kerb
//   * tufts of grass stand up to 35 cm high, rushes at ponds up to 55 (weeds.js, material `frond`); they are not ground, and
//     nobody stands on them
// The last four exist at level 0 only. Colliders are the same at every level. Camber, settled slabs and unevenness exist only
// in normals and textures. On sloping ground a surface is cut into facets of 5 m, close by of 1.25 m where the ground bends
// (relief.js), so that it stays within 2 cm of the terrain; level parts are never cut.
//
// Everything beyond the outline, kind and material of a surface is MODELLED.

import { WORLD } from '../shared/world_config.js';
import { drawLot } from './dressing.js';
import { buildKerbs, buildTrims } from './edges.js';
import { Fronts } from './fronts.js';
import { drawHeap, findHeaps, heapColliders } from './heaps.js';
import { drawLawn } from './lawns.js';
import { Outline } from './outline.js';
import { hash, preparePartition } from './partition.js';
import { buildPlatform, buildPlaza } from './paving.js';
import { findPlinths, Plinths } from './plinths.js';
import { layTracks, trackColliders } from './rails.js';
import { buildRamp, findRamps, rampCollider } from './ramps.js';
import { insideLoop } from './regions.js';
import { Relief } from './relief.js';
import { buildRoadway, buildSidewalk, verge } from './roadway.js';
import { planar, Sheets } from './sheets.js';
import { strand } from './strand.js';
import { streetIndex } from './streets.js';
import { dropped } from './strew.js';
import { buildWater, isTank } from './water.js';
import { wetPlaces } from './wet.js';
import { drawYard, onPath } from './yards.js';

export { corridorOf } from './paving.js';

/**
 * Triangles of a tile at level 0. Loose things fill it up to `goal`; a tile that is full already still gets `least`, below
 * `limit`. Up to the share `first` of them goes to what lies on the roads, in their gutters and around stalls, and what is left
 * in the end to open yards.
 */
const BUDGET = { goal: 29500, least: 7000, limit: 43500, first: 0.75 };
const CROWDED = 75; // houses in a tile from which on its ragged strips become coarser...
const WIDE = 1.2; // ...and by how much at least on Grand Road, where they are long
const UNDERLAY = 0.12; // m: a second floor below the ground, seen only through hairline cracks between surfaces
const CELL = 50; // m: the pipeline cuts large areas on this grid
const PAINTED = new Set(['trunk', 'primary', 'secondary']); // streets whose kerbs may be painted in black and white
const FRONTED = new Set(['asphalt', 'concrete_road']); // roadways whose outer parts belong to the houses, see frontage() in roadway.js
const LOOSE = new Set(['earth', 'grass', 'sand_dry', 'sand_wet', 'rail_ballast']);
const PLAIN = { r: 1, g: 1, b: 1 };

/**
 * @param {{key: string, surfaces: object[]}} tile
 * @param {{lod: 0 | 1 | 2, terrain: {heightAt(x: number, z: number): number | null}, roads?: {segments: object[], tracks?: object[]},
 *   corridor?: import('./paving.js').Corridor | null, skip?: string[], furniture?: Array<{proto: string, x: number, z: number}> | null,
 *   landmarks?: Array<{kind: string, rings?: number[][][]}>, pilot?: boolean}} ctx pilot: with the earth shoulder of pilot.js
 */
export function buildGround(tile, { lod, terrain, roads, corridor = null, skip = [], furniture = null, landmarks = [], pilot = false }) {
  const T = WORLD.tileSize;
  const [ix, iz] = tile.key.split('_').map(Number);
  const rect = { minX: ix * T, minZ: iz * T, maxX: (ix + 1) * T, maxZ: (iz + 1) * T };
  const relief = new Relief(terrain, rect, lod);
  const streets = streetIndex(roads);
  const wide = tile.surfaces.some(({ seg }) => streets.get(seg)?.grand);
  const sheets = new Sheets(relief, Math.min(1.8, Math.max(wide ? WIDE : 1, (tile.buildings?.length ?? 0) / CROWDED)));
  const grounds = preparePartition(tile.surfaces, rect);
  const outlines = new Map(grounds.map((g) => [g, g.loops.map((loop, i) => new Outline(loop, g.beyond[i]))]));

  const skipped = (g) => skip.includes(g.kind) || skip.includes(g.mat);
  const fronts = new Fronts(streets, rect, outlines, lod === 2 ? 4 : 1, pilot);
  const fronting = (g) => g.kind === 'earth' || (g.kind === 'roadway' && FRONTED.has(g.mat) && streets.has(g.surface.seg));
  const plinths = new Plinths(findPlinths(tile.buildings, streets, rect, terrain), grounds.filter((g) => !skipped(g) && fronting(g)));
  const heaps = findHeaps(grounds.filter((g) => g.kind === 'earth' && !skipped(g)), fronts, terrain, onPath);
  const later = [];
  const wet = furniture && wetPlaces(furniture);

  for (const g of grounds) {
    const env = { sheets, lift: g.lift, lod, later, wet };
    // Where the coast module draws the sea, it lets the damp sand below the mapped coastline show.
    if (lod === 0 && (g.kind === 'beach' || (g.mat === 'water_sea' && skipped(g)))) strand(env, g.loops, terrain);
    if (skipped(g)) continue;
    const edges = outlines.get(g);
    const street = g.surface.seg ? streets.get(g.surface.seg) : undefined;
    const rest = buildKerbs(sheets, g, edges, lod, (them) => paintOf(g, them, streets), later);
    if (g.kind === 'roadway') buildRoadway(env, g, street, fronts, plinths);
    else if (g.kind === 'sidewalk') buildSidewalk(sheets, g, rest, street, lod);
    else if (g.kind === 'plaza') buildPlaza(env, g, rest, corridor, fronts);
    else if (g.kind === 'platform') buildPlatform(env, g, rest);
    else if (g.kind === 'water' && g.mat !== 'water_sea') buildWater(env, g, edges, isTank(edges, landmarks));
    else if (g.kind === 'water') sheets.level(g.mat, g.loops, g.surface.level ?? 0, planar(), PLAIN);
    else if (g.kind === 'earth') {
      const yards = plinths.cut(env, rest).flatMap((open) => fronts.claim(open, (lot, loops, leg) => drawLot(env, lot, loops, leg, fronts)));
      for (const yard of yards) drawYard(env, yard);
    } else if (g.kind === 'grass' && g.mat === 'grass') drawLawn(env, g.loops, g.surface.angle ?? 0.4, edges);
    else if (rest.length) sheets.region(g.mat, rest, g.lift, planar(g.surface.angle ?? 0), PLAIN);
    if (lod > 0 || g.kind === 'earth') continue;
    const width = g.kind === 'roadway' && street ? verge(street, fronts) : undefined;
    buildTrims(sheets, { kind: g.kind, mat: g.mat, lift: g.lift, paved: !LOOSE.has(g.mat) }, edges, width);
  }

  if (lod === 0 && furniture) dropped(sheets, later, grounds.filter((g) => !skipped(g) && g.kind !== 'water'), furniture);

  const colliders = [...plinths.colliders, ...heaps.flatMap(heapColliders)];
  if (roads?.tracks && grounds.some((g) => g.kind === 'rail')) {
    colliders.push(...trackColliders(roads.tracks, grounds, rect, terrain));
    layTracks(sheets, roads.tracks, grounds, rect, lod);
  }
  for (const heap of heaps) drawHeap(sheets, heap, lod);
  for (const r of findRamps(grounds, outlines)) {
    colliders.push(rampCollider(r, terrain));
    if (lod < 2) buildRamp(sheets, r);
  }
  if (lod < 2) underlay(sheets, grounds, rect, skipped);
  if (later.length) strew(later, Math.max(BUDGET.goal - sheets.triangles, Math.min(BUDGET.least, BUDGET.limit - sheets.triangles)));
  return { parts: sheets.build(), colliders, instances: [], labels: [] };
}

/** Draw as much of what lies about as `free` triangles allow. */
function strew(later, free) {
  for (const turn of [0, 1, 2]) {
    const things = later.filter((e) => (e.turn ?? 1) === turn);
    const wanted = things.reduce((sum, { cost }) => sum + cost, 1);
    const share = Math.min(1, ((turn === 0 ? BUDGET.first : 1) * free) / wanted);
    if (share <= 0) return;
    for (const { draw } of things) draw(share);
    free -= share * wanted;
  }
}

/** Black and white kerb stones: on Grand Road, as photographs show it, and on some other main roads. */
function paintOf(ground, them, streets) {
  const street = streets.get(ground.surface.seg) ?? streets.get(them.surface.seg);
  if (ground.kind === 'median' || street?.grand) return 'striped';
  return street && PAINTED.has(street.cls) && hash(street.way, 0, 111) < 0.4 ? 'striped' : 'plain';
}

/**
 * A plain floor under everything that is drawn here. Where there is water it lies below the bottom of the banks. On sloping
 * ground it goes down in steps as large as the cells of the relief, each below the lowest point above it.
 */
function underlay(sheets, grounds, rect, skipped) {
  const { relief } = sheets;
  const mine = grounds.filter((g) => !skipped(g));
  const inside = (x, z, g) => g.loops.reduce((odd, loop) => (insideLoop(x, z, loop) ? !odd : odd), false);
  const spots = [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]];
  const covers = (x, z, size) => mine.length === grounds.length || spots.some(([u, v]) => mine.some((g) => inside(x + u * size, z + v * size, g)));
  const wet = new Set();
  for (const g of grounds) {
    if (g.kind !== 'water' || (g.surface.pool === true && ['way/1364539665','way/1364539648','way/1364539652'].includes(g.surface.sourceArea))) continue; // shallow visual rim above original underlay; no whole-cell cut
    for (const loop of g.loops) {
      let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < loop.length; i += 3) {
        [x0, x1] = [Math.min(x0, loop[i]), Math.max(x1, loop[i])];
        [z0, z1] = [Math.min(z0, loop[i + 1]), Math.max(z1, loop[i + 1])];
      }
      for (let i = Math.floor((x0 + 0.02 - rect.minX) / CELL); i <= Math.floor((x1 - 0.02 - rect.minX) / CELL); i++) {
        for (let j = Math.floor((z0 + 0.02 - rect.minZ) / CELL); j <= Math.floor((z1 - 0.02 - rect.minZ) / CELL); j++) wet.add(`${i}/${j}`);
      }
    }
  }
  const dark = { r: 0.7, g: 0.7, b: 0.7 };
  for (let i = 0; rect.minX + i * CELL < rect.maxX; i++) {
    for (let j = 0; rect.minZ + j * CELL < rect.maxZ; j++) {
      const [x, z] = [rect.minX + i * CELL, rect.minZ + j * CELL];
      const y = wet.has(`${i}/${j}`) ? -2.2 : -UNDERLAY;
      const slab = (u, v, size) => {
        const square = [u, v, 0, u + size, v, 0, u + size, v + size, 0, u, v + size, 0];
        sheets.level('earth', [square], relief.lowest(u, v, u + size, v + size) + y, planar(), dark);
      };
      if (relief.isLevel(x + 0.01, z + 0.01, x + CELL - 0.01, z + CELL - 0.01)) {
        slab(x, z, CELL);
        continue;
      }
      for (let u = x; u < x + CELL; u += relief.step) {
        for (let v = z; v < z + CELL; v += relief.step) if (covers(u, v, relief.step)) slab(u, v, relief.step);
      }
    }
  }
}
