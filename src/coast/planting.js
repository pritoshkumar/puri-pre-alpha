// Where plants stand. Three sources, kept apart in every record:
//   osm        a tree mapped as a point: its position is OBSERVED, its shape is modelled
//   woodland   a tree somewhere inside a mapped wood: the wood is OBSERVED, the single tree is modelled
//   modelled   open ground and dune plants without any mapped evidence: OFF unless the caller asks for them
//
// The result for a tile does not depend on which tiles are loaded or in which order: candidates sit on a world-wide
// lattice, each is judged by its surroundings alone, and of two that are too close the one with the higher number wins.

import { closestOnSegment, cylinder, pointInPolygon, Rng, tileKey, WORLD } from './shared.js';
import { PLANTING as P } from './params.js';
import { noise2 } from './noise.js';
import { VARIANTS, drawnAs } from '../shared/tree_models.js';
import { SPECIES } from './trees.js';

const TREE_STEP = 4;
const DUNE_STEP = 1.8;
const CELL = 8;
const VIEW = 32; // m around a point within which obstacles are known

const WOODS = new Set(['natural=wood', 'landuse=forest']);
/** Ground that must stay free of invented plants, whatever its surface: burning ground, shrines, tanks, the corridor. */
const CLOSED = new Set(['landuse=cemetery', 'amenity=place_of_worship', 'amenity=grave_yard', 'amenity=crematorium', 'natural=water', 'corridor', 'leisure=pitch', 'landuse=railway', 'leisure=swimming_pool']);

/** Mix in the shelterbelts around Puri: reports name casuarina and cashew [FANI-DTE]. Shares are modelled. */
const WOOD_MIX = [['casuarina', 0.72], ['cashew', 0.24], ['broadleaf', 0.04]];
const TOWN_MIX = [['coconut', 0.55], ['broadleaf', 0.3], ['casuarina', 0.15]];

const CLASS_OF = { roadway: 'motor', rail: 'motor', sidewalk: 'foot', plaza: 'foot', platform: 'foot', median: 'motor', water: 'water' };

/** Edges near a place, by class. Built per tile from the tile and its eight neighbours. */
class Surroundings {
  constructor(tiles, { graph, roads, areas }) {
    this.cells = new Map();
    this.buildings = tiles.flatMap((t) => t.buildings);
    this.surfaces = new Map();
    for (const tile of tiles) {
      for (const s of tile.surfaces) {
        const cls = CLASS_OF[s.kind];
        if (cls) for (const ring of s.rings) this.#line(cls, ring, true);
        this.#area(s);
      }
      for (const b of tile.buildings) for (const ring of b.rings) this.#line('building', ring, true);
      for (const b of tile.barriers) this.#line('barrier', b.line, b.closed);
      for (const p of tile.points) this.#line(p.kind === 'tree' ? 'tree' : 'prop', [[p.x, p.z], [p.x, p.z]], false);
    }
    // Walking lines across open ground (beach access, paths) are no surfaces of their own but must stay passable.
    const box = tiles.flatMap((t) => { const [ix, iz] = t.key.split('_').map(Number); return [[ix, iz]]; });
    const T = WORLD.tileSize;
    const near = (line) => line.some(([x, z]) => box.some(([ix, iz]) => x > ix * T - VIEW && x < (ix + 1) * T + VIEW && z > iz * T - VIEW && z < (iz + 1) * T + VIEW));
    const segments = new Map((roads?.segments ?? []).map((r) => [r.id, r]));
    for (const e of graph?.edges ?? []) {
      const line = e.line ?? segments.get(e.seg)?.line ?? [graph.nodes[e.a], graph.nodes[e.b]];
      if (near(line)) this.#line('foot', line, false);
    }
    for (const r of segments.values()) if (near(r.line)) this.#line(r.motor ? 'motor' : 'foot', r.line, false);
    this.woods = (areas?.areas ?? []).filter((a) => WOODS.has(a.kind));
    this.closed = (areas?.areas ?? []).filter((a) => CLOSED.has(a.kind));
  }

  #line(cls, line, closed) {
    const n = closed ? line.length : line.length - 1;
    for (let i = 0; i < n; i++) {
      const a = line[i];
      const b = line[(i + 1) % line.length];
      const edge = { cls, a, b };
      // Every cell the segment passes, by sampling at half a cell: near() looks one cell further than it needs to.
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)));
      let last = null;
      for (let k = 0; k <= steps; k++) {
        const key = `${Math.floor((a[0] + ((b[0] - a[0]) * k) / steps) / CELL)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / steps) / CELL)}`;
        if (key === last) continue;
        last = key;
        const list = this.cells.get(key);
        if (list) list.push(edge);
        else this.cells.set(key, [edge]);
      }
    }
  }

  #area(s) {
    let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of s.rings[0]) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const C = 50;
    for (let i = Math.floor(x0 / C); i * C <= x1; i++) for (let j = Math.floor(z0 / C); j * C <= z1; j++) {
      const key = `${i},${j}`;
      if (!this.surfaces.has(key)) this.surfaces.set(key, []);
      this.surfaces.get(key).push(s);
    }
  }

  surfaceAt(x, z) {
    return this.surfaces.get(`${Math.floor(x / 50)},${Math.floor(z / 50)}`)?.find((s) => pointInPolygon(x, z, s.rings)) ?? null;
  }

  /** Distance to the nearest edge of every class, up to `reach` metres (Infinity beyond); 0 inside a building. */
  near(x, z, reach) {
    const out = { building: Infinity, motor: Infinity, foot: Infinity, barrier: Infinity, water: Infinity, prop: Infinity, tree: Infinity };
    const r = Math.ceil(reach / CELL) + 1;
    const [ci, cj] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const list = this.cells.get(`${i},${j}`);
      if (!list) continue;
      for (const e of list) {
        const d = closestOnSegment(x, z, e.a, e.b).dist;
        if (d <= reach && d < out[e.cls]) out[e.cls] = d;
      }
    }
    // Far from every wall can also mean the middle of a hall.
    if (this.buildings.some((b) => pointInPolygon(x, z, b.rings))) out.building = 0;
    return out;
  }
}

/** Why a tree of this species and size cannot stand here, or null when it can. */
export function treeConflict(species, scale, d) {
  const { crown, crownBase, trunk } = SPECIES[species];
  const [R, base, r] = [crown * scale, crownBase * scale, trunk * scale];
  if (d.building < R) return 'crown-in-building';
  if (d.motor < P.trunkToRoad + r) return 'trunk-on-road';
  if (d.motor < R && base < P.motorHeadroom) return 'low-crown-over-road';
  if (d.foot < P.trunkToFoot + r) return 'trunk-on-walkway';
  if (d.foot < R && base < P.footHeadroom) return 'low-crown-over-walkway';
  if (d.barrier < P.trunkToBarrier + r) return 'trunk-in-barrier';
  if (d.water < P.trunkToWater + r) return 'trunk-in-water';
  if (d.prop < 1.2 + r) return 'trunk-on-prop';
  if (d.tree < P.spacing) return 'on-mapped-tree';
  return null;
}

const boxes = new WeakMap();
const boxOf = (area) => {
  let box = boxes.get(area);
  if (!box) {
    const xs = area.rings[0].map((p) => p[0]);
    const zs = area.rings[0].map((p) => p[1]);
    boxes.set(area, (box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]));
  }
  return box;
};

/** Can plantTile() find a place for anything here? Rough, but never wrong when it says no. */
export function hasPlants(tile, areas, frame) {
  if (tile.points.some((p) => p.kind === 'tree')) return true;
  const T = WORLD.tileSize;
  const [ix, iz] = tile.key.split('_').map(Number);
  const [x0, z0, x1, z1] = [ix * T, iz * T, (ix + 1) * T, (iz + 1) * T];
  const { s } = frame.at((x0 + x1) / 2, (z0 + z1) / 2, {});
  const half = T * Math.SQRT1_2;
  if (s > -half && s < P.infillBand + half) return true;
  return (areas?.areas ?? []).some((a) => WOODS.has(a.kind) && ((b) => b[0] < x1 && b[2] > x0 && b[1] < z1 && b[3] > z0)(boxOf(a)));
}

const inside = (areas, x, z) => areas.find((a) => pointInPolygon(x, z, a.rings));

/**
 * @param {string} key tile
 * @param {{tile(key: string): object | null, graph?: object, roads?: object, areas?: object, free?: (x: number, z: number, r: number) => boolean}} world
 *   parsed data/world files; free: is there room for a trunk between what else is modelled here, such as walls between plots? It is
 *   not asked about mapped trees
 * @param {{terrain: import('./terrain.js').CoastTerrain, modelled?: boolean}} ctx `modelled: true` adds plants without mapped evidence
 * @returns {{instances: object[], colliders: object[], records: object[], rejected: Record<string, number>}}
 *   records[i] = {id, species, src, evidence} describes instances[i]
 */
export function plantTile(key, world, { terrain, modelled = false }) {
  const result = { instances: [], colliders: [], records: [], rejected: {} };
  const tile = world.tile(key);
  if (!tile) return result;
  const [ix, iz] = key.split('_').map(Number);
  const T = WORLD.tileSize;
  const tiles = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const t = world.tile(tileKey(ix + i, iz + j));
    if (t) tiles.push(t);
  }
  const around = new Surroundings(tiles, world);
  const { frame } = terrain;
  const reject = (why) => { result.rejected[why] = (result.rejected[why] ?? 0) + 1; };

  const place = (plant) => {
    const { x, z, kind, scale, yaw, variant, src, evidence, id } = plant;
    const y = terrain.heightAt(x, z);
    if (y === null) return reject('ground-unknown');
    result.instances.push({ ...drawnAs(kind, variant, scale), x, y, z, yaw });
    result.records.push({ id, species: kind, src, evidence });
    const spec = SPECIES[kind];
    // The trunk is solid up to where the crown starts; leaves can be walked into, and vines and grass stepped over.
    if (spec) result.colliders.push(cylinder(x, z, spec.trunk * scale, y - 0.2, y + spec.crownBase * scale, 'prop:tree'));
  };

  // 1. Mapped trees.
  for (const p of tile.points) {
    if (p.kind !== 'tree') continue;
    const rng = new Rng(p.id);
    const text = `${p.tags?.species ?? ''} ${p.tags?.genus ?? ''}`.toLowerCase();
    const named = Object.entries({ cocos: 'coconut', casuarina: 'casuarina', anacardium: 'cashew' }).find(([word]) => text.includes(word))?.[1];
    const kind = named ?? 'broadleaf';
    const [lo, hi] = SPECIES[kind].scale;
    const d = around.near(p.x, p.z, 6);
    d.tree = Infinity;
    const surface = around.surfaceAt(p.x, p.z);
    if (surface?.kind === 'roadway' || surface?.kind === 'water') { reject('mapped-tree-on-road-or-water'); continue; }
    // The mapped position is kept; only the modelled size gives way.
    let scale = rng.range(lo, hi);
    while (scale > 0.45 && d.building < SPECIES[kind].crown * scale) scale *= 0.9;
    place({ id: p.id, x: p.x, z: p.z, kind, scale, yaw: rng.range(0, Math.PI * 2), variant: rng.int(0, VARIANTS - 1), src: 'osm', evidence: `position osm; ${named ? 'species osm' : 'species unknown, generic broadleaf'}; size modelled` });
  }

  const wooded = around.woods.length > 0;
  if (!wooded && !modelled) return result;

  // 2. and 3. Trees on the lattice.
  const memo = new Map();
  const tree = (i, j) => {
    const k = i * 1e6 + j;
    if (memo.has(k)) return memo.get(k);
    let found = null;
    const rng = new Rng('coast-tree', i, j);
    const x = (i + rng.range(0.1, 0.9)) * TREE_STEP;
    const z = (j + rng.range(0.1, 0.9)) * TREE_STEP;
    const [roll, rank, size, yaw] = [rng.float(), rng.float(), rng.float(), rng.range(0, Math.PI * 2)];
    const variant = rng.int(0, VARIANTS - 1);
    const wood = wooded ? inside(around.woods, x, z) : null;
    const share = wood ? P.forestShare * (0.45 + 1.1 * noise2(x / 38, z / 38, 31)) : modelled ? P.infillShare : 0;
    if (roll < share && !inside(around.closed, x, z)) {
      const surface = around.surfaceAt(x, z);
      const { s } = frame.at(x, z);
      const soil = surface && (surface.kind === 'earth' || surface.kind === 'grass');
      if (soil && s > 0 && (wood || s < P.infillBand)) {
        const kind = rng.weighted(wood ? WOOD_MIX : TOWN_MIX);
        const [lo, hi] = SPECIES[kind].scale;
        const scale = lo + (hi - lo) * size;
        const why = treeConflict(kind, scale, around.near(x, z, 6));
        if (why) {
          if (tileOfPoint(x, z) === key) reject(why);
        } else found = { id: `tree/${i}_${j}`, x, z, kind, scale, yaw, variant, rank, src: wood ? 'woodland' : 'modelled', evidence: wood ? `inside mapped wood ${wood.id}; tree modelled` : 'no mapped evidence; modelled' };
      }
    }
    memo.set(k, found);
    return found;
  };
  const beaten = (c, i, j) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const o = (a || b) && tree(i + a, j + b);
      if (o && Math.hypot(o.x - c.x, o.z - c.z) < P.spacing && o.rank > c.rank) return true;
    }
    return false;
  };
  const lattice = (step, visit) => {
    for (let i = Math.floor((ix * T) / step); i * step < (ix + 1) * T; i++) for (let j = Math.floor((iz * T) / step); j * step < (iz + 1) * T; j++) visit(i, j);
  };
  lattice(TREE_STEP, (i, j) => {
    const c = tree(i, j);
    if (!c || tileOfPoint(c.x, c.z) !== key) return;
    if (beaten(c, i, j)) reject('too-close-to-another');
    else if (world.free && !world.free(c.x, c.z, SPECIES[c.kind].trunk * c.scale)) reject('beside-a-modelled-wall');
    else place(c);
  });

  // 4. Dune plants: only the landward part of a mapped beach, away from everything people use.
  if (modelled && tile.surfaces.some((s) => s.kind === 'beach')) {
    lattice(DUNE_STEP, (i, j) => {
      const rng = new Rng('coast-dune', i, j);
      const x = (i + rng.float()) * DUNE_STEP;
      const z = (j + rng.float()) * DUNE_STEP;
      if (tileOfPoint(x, z) !== key) return;
      const { s, along, line } = frame.at(x, z);
      const width = frame.width(line, along, 'raw');
      if (s < Math.max(16, 0.5 * width) || s > width) return;
      const patch = noise2(x / 11, z / 11, 41);
      if (rng.float() > (patch - 0.5) * 1.9) return;
      const surface = around.surfaceAt(x, z);
      if (!surface || surface.kind !== 'beach' || inside(around.closed, x, z)) return;
      const d = around.near(x, z, P.duneRoadGap);
      if (Math.min(d.building, d.motor, d.foot, d.barrier) < P.duneRoadGap) return reject('dune-near-people');
      const kind = noise2(x / 17, z / 17, 43) > 0.48 ? 'vine' : 'spinifex';
      place({ id: `dune/${i}_${j}`, x, z, kind, scale: rng.range(0.75, 1.2), yaw: rng.range(0, Math.PI * 2), variant: rng.int(0, VARIANTS - 1), src: 'modelled', evidence: 'no mapped evidence; modelled' });
    });
  }
  return result;
}

const tileOfPoint = (x, z) => tileKey(Math.floor(x / WORLD.tileSize), Math.floor(z / WORLD.tileSize));
