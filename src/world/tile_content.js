// What stands in a tile. The one place where world data and content generators meet: page workers build their meshes and
// colliders here, and so does the headless traversal tester, so both walk through the same town.
//
// A tile of 200 m is built in pieces, because houses need detail only close by:
//   'q0'..'q3'   houses, walls and yards of one quarter (100 m), LOD 0 or 1
//   'ground'     street surfaces, kerbs, markings, beach, sea, plants of the coast and street furniture of the whole tile, LOD 0 or 1
//   'far'        everything together at LOD 2, without furniture
//   'solid'      no geometry, only colliders and the walkable partition

import { prism } from '../shared/colliders.js';
import { MeshBuilder } from '../shared/mesh_builder.js';
import { centroid } from '../shared/polygon.js';
import { WORLD } from '../shared/world_config.js';
import { heldGroundFill } from '../ground/coastal_hold_fill.js';
import { coconutCanaryInstances } from '../plots/coconut_canary_instances.js';
import {pumpCanaryInstances} from '../street/pump_canary_site.js';

export const QUARTERS = 4;

/** Surfaces that the coast module draws. */
const COASTAL = ['beach', 'water_sea'];
/** So many metres from the edge of a tile there are no modelled trees of the coast: walls of the next tile may stand there. */
const EDGE = 0.8;

/** Quarter 0..3 of a point in the tile it belongs to; points beyond the edge belong to the nearest quarter. */
export function quarterOf(tileX, tileZ, x, z, size = WORLD.tileSize) {
  return (x >= (tileX + 0.5) * size ? 1 : 0) + (z >= (tileZ + 0.5) * size ? 2 : 0);
}

const middle = (line) => line[Math.floor(line.length / 2)];
const nothing = () => ({ parts: [], colliders: [], instances: [], labels: [] });

/** " (file.js:12)", for whoever has to find the cause. */
const placeOf = (error) => {
  const [, place] = /([\w-]+\.js:\d+):\d+/.exec(error.stack ?? '') ?? [];
  return place ? ` (${place})` : '';
};

export class TileContent {
  /**
   * @param {object} input
   * @param {Record<string, any>} input.modules from modules.js
   * @param {{segments: object[]}} input.roads
   * @param {{heightAt(x: number, z: number): number | null}} input.terrain
   * @param {object[]} [input.landmarks] all entries of landmarks.json: neighbours such as wall and gates must fit together
   * @param {any} [input.coast] beach, sea and plants, see WorldData
   * @param {object} [input.graph] walking lines that plants and street furniture must keep free
   * @param {object} [input.coverage] where the modelled area ends: its limits are made visible
   * @param {object[]} [input.zones] ground closed to vehicles: its ends are made visible
   * @param {object} [input.areas] woods and other mapped areas
   * @param {Array<Array<[number, number]>>} [input.coastline]
   * @param {import('../signage/town_atlas.js').TownSigns | null} [input.signs] without it boards stay blank
   * @param {boolean} [input.pilot] with the surface pilot, see src/shared/pilot.js
   * @param {boolean} [input.noPumps] without the modelled hand pumps, see src/shared/modelled_pumps.js
   */
  constructor({ modules, roads, terrain, landmarks = [], coast = null, graph = null, coverage = null, zones = null, areas = null, coastline = [], signs = null, pilot = false, coconut = false,banyan=false,pump=false,noPumps=false }) {
    Object.assign(this, { modules, roads, terrain, landmarks, coast, graph, coverage, zones, areas, signs, pilot, coconut,banyan,pump:pump&&!noPumps,noPumps });
    this.corridor = modules.corridorOf?.(landmarks) ?? null;
    /** What houses need to know about their surroundings. */
    this.town = modules.createTown?.({ segments: roads.segments, coastline, landmarks, graph }) ?? undefined;
    /** Items that could not be built, one line each. Never empty silently: the page shows the count, the tester fails. */
    this.problems = [];
  }

  /**
   * Build something, if need be coarser than asked for. Colliders always come from level 2: what cannot be built there is
   * neither seen nor solid, and nothing is ever solid without being seen.
   * @param {string} id @param {number} lod @param {(lod: number) => any} build
   * @param {(error: Error) => any} otherwise when no level can be built
   */
  #attempt(id, lod, build, otherwise = () => null) {
    let first = null;
    for (let level = lod; level <= 2; level++) {
      try {
        return build(level);
      } catch (error) {
        if (!first) this.problems.push(`${id}: ${error.message}${placeOf(error)}`);
        first ??= error;
      }
    }
    return otherwise(first);
  }

  /** The mapped outline as a plain block, for a house that its generator cannot build. */
  #block(b, solid) {
    let height = 6;
    try {
      height = this.modules.profileOf(b, this.town).height?.value ?? height;
    } catch { /* already on the list of problems */ }
    const [ring] = b.rings;
    if (solid) return { ...nothing(), colliders: [prism(ring, 0, height, `building:${b.id}`)] };
    const mb = new MeshBuilder();
    mb.prism('plaster', ring, 0, height);
    return { ...nothing(), parts: mb.build() };
  }

  hasPlants(tile) {
    return this.coast?.hasPlants(tile, this.areas) ?? false;
  }

  /** Plots are only planned where everything is known that they have to keep clear of. */
  get hasPlots() {
    return Boolean(this.graph && this.coverage && this.zones);
  }

  /**
   * @param {any} tile parsed tiles/<key>.json
   * @param {'q0' | 'q1' | 'q2' | 'q3' | 'ground' | 'far' | 'solid'} piece
   * @param {0 | 1 | 2} lod
   * @param {Map<string, any>} [around] this tile and its neighbours by key: plots and plants reach across the edges of tiles
   */
  build(tile, piece, lod, around = new Map([[tile.key, tile]])) {
    const { modules, terrain, roads, landmarks, town, coast, corridor, coverage, zones, graph, areas, hasPlots } = this;
    const [ix, iz] = tile.key.split('_').map(Number);
    const quarter = /^q[0-3]$/.test(piece) ? Number(piece[1]) : null;
    if (quarter === null && !['ground', 'far', 'solid'].includes(piece)) throw new Error(`Unknown piece "${piece}"`);
    const solid = piece === 'solid';
    const ctx = { lod: solid ? 2 : lod, terrain, roads, landmarks, town, pilot:Boolean(this.pilot), signs: this.signs?.forShop, faces: this.signs?.faces ?? {}, noPumps: this.noPumps };
    const out = nothing();
    const take = (built) => {
      if (!built) return;
      if (solid) {
        for (const c of built.colliders) out.colliders.push(c);
        return;
      }
      out.parts.push(built.parts);
      for (const i of built.instances ?? []) out.instances.push(i);
      for (const l of built.labels ?? []) out.labels.push(l);
    };
    const mine = ([x, z]) => quarter === null || quarterOf(ix, iz, x, z) === quarter;
    const world = { terrain, roads, graph, zones, coverage, landmarks, areas, town, around,noPumps:this.noPumps,banyan:Boolean(this.banyan&&modules.prototypes?.['plot/banyan_v2_canary']) };

    if (piece !== 'ground') {
      // Landmarks bring their own buildings and walls.
      for (const b of tile.buildings) if (!b.landmark && mine(centroid(b.rings[0]))) take(this.#attempt(b.id, ctx.lod, (l) => modules.buildBuilding(b, { ...ctx, lod: l }), () => this.#block(b, solid)));
      for (const b of tile.barriers) if (!b.landmark && !b.open && mine(middle(b.line))) take(this.#attempt(b.id, ctx.lod, (l) => modules.buildBarrier(b, { ...ctx, lod: l })));
      if (hasPlots) take(this.#attempt(`plots ${tile.key}`, ctx.lod, (l) => modules.buildPlots(tile, { ...world, lod: l, quarter })));
    }
    if (quarter === null) {
      // Nobody can stand on ground that cannot be seen: then the piece fails, and the page deals with it.
      const fails = (error) => { throw error; };
      if (coast && !solid) {
        take(this.#attempt(`beach ${tile.key}`, lod, (l) => coast.buildGround(tile, l), fails));
        take(this.#attempt(`sea ${tile.key}`, lod, (l) => ({ ...nothing(), parts: [coast.buildSea(tile, l)].filter(Boolean) }), fails));
      }
      let trunks = [];
      if (coast && this.hasPlants(tile)) {
        const plants = this.#attempt(`plants ${tile.key}`, 2, () => this.#plants(tile, piece, world));
        take(plants);
        trunks = (plants?.colliders ?? []).map(({ x, z, r, tag }) => ({ x, z, r, ring: null, tag }));
      }
      let furniture = null;
      if (piece !== 'far') {
        // Lamps, poles and stalls keep clear of walls and trunks. Walls that cannot be planned are not there to be kept clear of.
        const walls = hasPlots ? this.#attempt(`plots ${tile.key}`, 2, () => modules.plotsOf(tile, world).outlines, () => []) : [];
        const plots = [...walls, ...trunks];
        const furnished = this.#attempt(`furniture ${tile.key}`, ctx.lod, (l) => modules.furnish(tile, roads, { ...ctx, lod: l, coverage, zones, graph, plots, around }));
        take(furnished);
        furniture = furnished?.groundFurniture ?? furnished?.instances ?? null;
      }
      // Last, because the ground is wet where tea is sold and at taps.
      take(this.#attempt(`ground ${tile.key}`, ctx.lod, (l) => modules.buildGround(tile, { ...ctx, lod: l, corridor, furniture, skip: coast ? COASTAL : [], pilot: this.pilot }), fails));
      if (!solid) take(heldGroundFill(tile, around, terrain, lod));
    }
    if (solid) return { colliders: out.colliders, surfaces: tile.surfaces };
    return { ...out, instances: pumpCanaryInstances(tile,roads,around,coconutCanaryInstances(tile,roads,out.instances,this.coconut,Boolean(modules.prototypes?.['plot/coconut_canary_0']&&modules.prototypes?.['plot/coconut_canary_1'])),this.pump,Boolean(modules.prototypes?.street_hand_pump_canary)), parts: out.parts.flat() };
  }

  #plants(tile, piece, world) {
    const { graph, roads, areas, coast, modules } = this;
    const { tileSize: size } = WORLD;
    const [ix, iz] = tile.key.split('_').map(Number);
    let free = null;
    if (this.hasPlots) {
      const plan = modules.plotsOf(tile, world);
      // Walls of the next tile are not known here: nothing at the very edge.
      free = (x, z, r) => Math.min(x - ix * size, (ix + 1) * size - x, z - iz * size, (iz + 1) * size - z) > r + EDGE && modules.roomFor(plan, x, z, r);
    }
    const { instances, colliders, records } = coast.plantTile(tile.key, { tile: (key) => world.around.get(key) ?? null, graph, roads, areas, free }, { modelled: true });
    // From afar grass and creepers cannot be seen.
    return { parts: [], colliders, labels: [], instances: piece === 'far' ? instances.filter((_, i) => coast.isTree(records[i].species)) : instances };
  }

  /** @param {any} landmark entry of landmarks.json @param {0 | 1 | 2} lod */
  landmark(landmark, lod) {
    const { modules, terrain, landmarks, roads, signs } = this;
    // A temple wall that is not there would open what is closed: no substitute, the piece fails.
    const built = this.#attempt(landmark.id, lod, (l) => modules.buildLandmark(landmark, { lod: l, terrain, landmarks, roads, faces: signs?.faces ?? {}, pilot: this.pilot }), (error) => { throw error; });
    if (signs && lod < 2 && built.labels.some((l) => l.kind === 'notice')) {
      const mb = new MeshBuilder();
      signs.letterNotices(mb, built.labels);
      return { ...built, parts: [...built.parts, ...mb.build()] };
    }
    return built;
  }
}
