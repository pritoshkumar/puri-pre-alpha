// Reads data/world/ (docs/ARCHITECTURE.md section 5). The reader is passed in, so the page, its workers and the headless
// tester load exactly the same files through exactly the same code.

import { createCoast } from '../coast/index.js';
import { Terrain, flatTerrain } from '../core/terrain.js';
import { WORLD } from '../shared/world_config.js';

/** @typedef {(path: string) => Promise<ArrayBuffer>} Reader path relative to data/world/ */

export class WorldData {
  /** @param {Reader} read */
  constructor(read) {
    this.read = read;
    /** @type {any} */
    this.index = null;
    /** @type {Map<string, any>} */
    this.entries = new Map();
    this.cache = new Map();
    /** Height of the ground, the same for everybody: walker, colliders, houses, streets, beach. */
    this.terrain = flatTerrain(0);
    /** Beach, sea and plants. @type {ReturnType<typeof createCoast> | null} */
    this.coast = null;
    /** What the loaded world lacks, in words for the player. */
    this.notes = [];
  }

  static async open(read) {
    const world = new WorldData(read);
    world.index = await world.json('index.json');
    const { schema, origin, tileSize, tiles } = world.index;
    if (schema !== WORLD.schema) throw new Error(`data/world has schema "${schema}", this program needs "${WORLD.schema}". Rebuild the world data.`);
    if (tileSize !== WORLD.tileSize || origin?.lat !== WORLD.origin.lat || origin?.lon !== WORLD.origin.lon) {
      throw new Error('data/world was built for a different origin or tile size. Rebuild the world data.');
    }
    world.entries = new Map(tiles.map((t) => [t.key, t]));
    const meta = null; // This frozen world has no elevation layer.
    if (meta) world.terrain = new Terrain(meta, new Float32Array(await read('terrain.f32')));
    else world.notes.push('No elevation data: the ground is flat.');
    const coast = await world.optional('coast.json');
    if (coast) {
      world.coast = createCoast(coast, world.terrain);
      world.terrain = world.coast.terrain;
    } else world.notes.push('No coastline: beach and sea are flat.');
    return world;
  }

  async json(path) {
    return JSON.parse(new TextDecoder().decode(await this.read(path)));
  }

  /** Parsed file, or null when it does not exist. Any other failure is an error. */
  async optional(path) {
    try {
      return await this.json(path);
    } catch (error) {
      if (error.code === 'ENOENT' || error.status === 404) return null;
      throw error;
    }
  }

  /** Parsed file, kept. */
  once(path) {
    let entry = this.cache.get(path);
    if (!entry) this.cache.set(path, (entry = this.json(path)));
    return entry;
  }

  roads() {
    return this.once('roads.json');
  }

  landmarks() {
    return this.once('landmarks.json');
  }

  /** One tile. The most recent ones are kept, because a tile is asked for once per level of detail. */
  async tile(key, keep = 24) {
    if (!this.entries.has(key)) throw new Error(`There is no tile ${key} in data/world`);
    this.recent ??= new Map();
    let entry = this.recent.get(key);
    if (entry) this.recent.delete(key);
    else entry = this.json(`tiles/${key}.json`);
    this.recent.set(key, entry);
    if (this.recent.size > keep) this.recent.delete(this.recent.keys().next().value);
    return entry;
  }
}

/** Reader for a page or worker. */
export function httpReader(base) {
  return async (path) => {
    const response = await fetch(new URL(path, base));
    if (!response.ok) throw Object.assign(new Error(`${path}: HTTP ${response.status}`), { status: response.status });
    return response.arrayBuffer();
  };
}
