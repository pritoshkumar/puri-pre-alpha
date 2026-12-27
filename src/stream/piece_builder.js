// Builds one piece named by its id, ready to be posted to the page. Runs inside every page worker, and in tests.
//
//   <ix>_<iz>/<q0..q3|ground|far>/<lod>   geometry of a tile
//   <ix>_<iz>/solid                       colliders and walkable surfaces of a tile
//   <ix>_<iz>/town                        open sky and long shadows, see openness.js
//   @<landmark>/mark/<lod>                geometry of a landmark
//   @<landmark>/solid                     its colliders
//   ~sea                                  the still sea from the breakers to the horizon
//   %<name>                               a repeated thing, such as a lamp or a palm, in all its levels of detail
//   &<name>                               a character, to be posed by its skeleton, in all its levels of detail
//   &clips                                the poses of all movements, see src/people/clips.js
//   &animals:<name>, &animals:clips       the same for the animals, see src/animals/index.js
//   =<material>:<size>                    the images of a material
//   #signs                                the sheet with all lettering
//   ?<request>                            a ride, see src/sim/ride_plans.js

import { packSolids } from '../core/pack_solids.js';
import { START_TIME, sunPosition } from '../render/sun.js';
import { WORLD } from '../shared/world_config.js';
import { TileContent } from '../world/tile_content.js';
import { MARGIN, townTile } from '../world/openness.js';
import { packParts, transferables } from './pack.js';

const DEFAULT_SUN = sunPosition(START_TIME, WORLD.origin).dir;

const plain = (result) => ({ result: { ...result, problems: [] }, transfer: [] });

export class PieceBuilder {
  /**
   * @param {import('../world/world_data.js').WorldData} world
   * @param {Record<string, any>} modules
   * @param {object} [o]
   * @param {[number, number, number]} [o.sunDir] for the long shadows of the town map
   * @param {ArrayBuffer | null} [o.font] for the lettering; without it signs stay blank
   * @param {((path: string) => Promise<ArrayBuffer>) | null} [o.pilot] reads the maps of the surface pilot; without it there is none
   * @param {boolean} [o.noPumps] without the modelled hand pumps, see src/shared/modelled_pumps.js
   */
  constructor(world, modules, { sunDir = DEFAULT_SUN, font = null, pilot = null, coconut = false,banyan=false,pump=false,noPumps=false } = {}) {
    this.world = world;
    this.modules = modules;
    this.sunDir = sunDir;
    this.font = font;
    this.pilot = pilot;
    this.coconut=Boolean(coconut);this.banyan=Boolean(banyan);this.noPumps=Boolean(noPumps);this.pump=Boolean(pump)&&!this.noPumps;
    /** @type {Promise<TileContent> | null} */
    this.content = null;
    this.heights = new Map();
  }

  async #open() {
    const { world, modules, font } = this;
    const [roads, landmarks, graph, areas, shore, coverage, zones] = await Promise.all([world.roads(), world.landmarks(), ...['graph.json', 'areas.json', 'coast.json', 'coverage.json', 'zones.json'].map((n) => world.optional(n))]);
    let signs = null;
    if (font) {
      const [{ TownSigns }, { Font }, { Shaper }] = await Promise.all([import('../signage/town_atlas.js'), import('../signage/sfnt.js'), import('../signage/odia.js')]);
      signs = new TownSigns(new Shaper(new Font(new Uint8Array(font))));
    }
    return new TileContent({ modules, roads, terrain: world.terrain, landmarks, coast: world.coast, graph, coverage, zones, areas, coastline: shore?.coastline, signs, pilot: Boolean(this.pilot), coconut: this.coconut,banyan:this.banyan,pump:this.pump,noPumps:this.noPumps });
  }

  /** A tile and the up to eight around it. */
  async #around(ix, iz) {
    const out = new Map();
    const keys = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => `${ix + dx}_${iz + dz}`)).filter((key) => this.world.entries.has(key));
    for (const tile of await Promise.all(keys.map((key) => this.world.tile(key)))) out.set(tile.key, tile);
    return out;
  }

  /** Footprints and heights of the houses in a tile and near it. */
  #solids(ix, iz, around, town) {
    const size = WORLD.tileSize;
    const [x0, z0, x1, z1] = [ix * size - MARGIN, iz * size - MARGIN, (ix + 1) * size + MARGIN, (iz + 1) * size + MARGIN];
    const out = [];
    for (const tile of around.values()) for (const b of tile.buildings) {
      if (b.landmark || !b.rings[0].some(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)) continue;
      let height = this.heights.get(b.id);
      if (height === undefined) {
        // Without a generator for houses nothing is drawn there, so nothing takes the sky away either.
        height = this.modules.profileOf(b, town).height?.value ?? 0;
        this.heights.set(b.id, height);
      }
      out.push({ rings: b.rings, height });
    }
    return out;
  }

  async #animal(name) {
    const { AnimalClips, TRIANGLES, buildAnimal } = await import('../animals/index.js');
    if (name === 'clips') {
      const library = new AnimalClips();
      library.prepare();
      return { result: { data: library.data, problems: [] }, transfer: [library.data.buffer] };
    }
    const lods = TRIANGLES[name].map((_, lod) => packParts(buildAnimal(name, { lod }), [0, 0, 0], { posed: true }));
    return { result: { lods, problems: [] }, transfer: lods.flatMap(transferables) };
  }

  /** Things that do not belong to one tile or landmark. */
  async #special(id) {
    const name = id.slice(1);
    switch (id[0]) {
      case '%': {
        const known = this.modules.prototypes?.[name];
        if (!known) throw new Error(`nothing is known under the name "${name}"`);
        const lods = [0, 1, 2].map((lod) => packParts(known.make(lod), [0, 0, 0], { painted: known.painted }));
        return { result: { lods, sway: known.sway, problems: [] }, transfer: lods.flatMap(transferables) };
      }
      case '&': {
        if (name.startsWith('animals:')) return this.#animal(name.slice('animals:'.length));
        if (name === 'clips') {
          const { ClipLibrary } = await import('../people/clips.js');
          const library = new ClipLibrary();
          library.prepare();
          return { result: { data: library.data, problems: [] }, transfer: [library.data.buffer] };
        }
        const { TRIANGLES, buildCharacter } = await import('../people/cast.js');
        const lods = TRIANGLES.map((_, lod) => packParts(buildCharacter(name, { lod }), [0, 0, 0], { posed: true }));
        return { result: { lods, problems: [] }, transfer: lods.flatMap(transferables) };
      }
      case '=': {
        const [key, pixels] = name.split(':');
        if (key === 'cloth') {
          const { makeCloth } = await import('../render/cloth.js');
          const data = makeCloth(Number(pixels));
          return { result: { data }, transfer: [data.buffer] };
        }
        const { PILOT_SLOTS, makeMaps } = await import('../render/textures.js');
        if (PILOT_SLOTS.has(key)) {
          if (!this.pilot) throw new Error('the surface pilot is switched off');
          const { pilotMaps } = await import('../materials/pilot.js');
          const maps = await pilotMaps(key, Number(pixels), this.pilot, makeMaps);
          return { result: maps, transfer: [maps.color.buffer, maps.relief.buffer] };
        }
        const maps = makeMaps(key, Number(pixels));
        return { result: maps, transfer: [maps.color.buffer, maps.relief.buffer] };
      }
      case '#': {
        const { signs } = await this.content;
        if (!signs) throw new Error('there is no font for the signs');
        const data = signs.draw();
        return { result: { width: signs.plan.width, height: signs.plan.height, data }, transfer: [data.buffer] };
      }
      case '~': {
        if (!this.world.coast) return plain({ packed: packParts([], [0, 0, 0]) });
        const packed = packParts(this.world.coast.buildFarSea().parts, [0, 0, 0]);
        return { result: { packed, problems: [] }, transfer: transferables(packed) };
      }
      case '?': {
        const { answerTo, createPlanner } = await import('../sim/ride_plans.js');
        this.planner ??= createPlanner(await this.world.roads(), await this.world.once('zones.json')).planner;
        return plain({ plan: answerTo(this.planner, JSON.parse(name)) });
      }
      default:
        return null;
    }
  }

  /** @returns {Promise<{result: any, transfer: ArrayBuffer[]}>} */
  async build(id) {
    this.content ??= this.#open();
    const special = await this.#special(id);
    if (special) return special;
    const content = await this.content;
    const known = content.problems.length;
    const [owner, piece, level] = id.split('/');
    const lod = Number(level ?? 2);
    const size = WORLD.tileSize;
    let built;
    let origin;
    if (owner.startsWith('@')) {
      const mark = (await this.world.landmarks()).find((l) => l.id === owner.slice(1));
      if (!mark) throw new Error(`There is no landmark "${owner.slice(1)}"`);
      origin = [Math.round(mark.x), 0, Math.round(mark.z)];
      built = content.landmark(mark, piece === 'solid' ? 2 : lod);
      if (piece === 'solid') built = { colliders: built.colliders, surfaces: [], basis: built.basis };
    } else {
      const [ix, iz] = owner.split('_').map(Number);
      const tile = await this.world.tile(owner);
      if (piece === 'town') {
        const town = townTile(ix, iz, this.#solids(ix, iz, await this.#around(ix, iz), content.town), this.sunDir);
        return { result: { town, problems: [] }, transfer: [town.buffer] };
      }
      origin = [(ix + 0.5) * size, 0, (iz + 0.5) * size];
      built = content.build(tile, piece, lod, content.hasPlots || content.hasPlants(tile) ? await this.#around(ix, iz) : undefined);
    }
    const problems = content.problems.slice(known);
    if (piece === 'solid') {
      const solids = packSolids(built.colliders, built.surfaces);
      return { result: { solids, basis: built.basis, problems: [...problems, ...solids.problems.map((p) => `${owner}: ${p}`)] }, transfer: [solids.buffer] };
    }
    if (this.pilot && owner === '3_3' && piece === 'ground') {
      built.instances = built.instances.map(i => i.proto === 'street_pots' &&
        Math.abs(i.x - 706.6216825020035) < 1e-7 && Math.abs(i.z - 626.6582532692803) < 1e-7
        ? {...i, proto:'street_pots_scene_trial', tint:0xffffff} : i);
    }
    const packed = packParts(built.parts, origin);
    // Kerbs and steps are too low for a shadow that could be seen from far away. What stands on the ground are instances.
    return { result: { packed, low: piece === 'ground', instances: built.instances, labels: built.labels, basis: built.basis, problems }, transfer: transferables(packed) };
  }
}
