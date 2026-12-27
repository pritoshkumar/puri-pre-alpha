// The town map (src/world/openness.js) around the eye as one texture that wraps around: walking on only replaces the tiles
// that fall behind. Unknown tiles count as open ground.

import { CELL, CELLS, LEVELS } from '../world/openness.js';
import { WORLD } from '../shared/world_config.js';
import { UNITS, createTexture } from './gl.js';

/** Tiles per side. */
export const WINDOW = 6;
const SIZE = WINDOW * WORLD.tileSize;
/** Nothing beyond this distance is certain to be in the window. */
const END = ((WINDOW - 1) / 2) * WORLD.tileSize;

const wrap = (i, n) => ((i % n) + n) % n;

export class TownMap {
  /** @param {WebGL2RenderingContext | null} gl null: only the numbers, for tests */
  constructor(gl) {
    this.gl = gl;
    this.size = WINDOW * CELLS;
    /** @type {Map<string, Uint8Array>} every known tile */
    this.tiles = new Map();
    /** What each place of the window holds. @type {string[]} */
    this.held = new Array(WINDOW * WINDOW).fill('');
    this.blank = new Uint8Array(CELLS * CELLS * 4).map((_, i) => (i % 4 === 3 ? 0 : 255));
    if (gl) {
      this.texture = createTexture(gl, { format: gl.RGBA8, width: this.size, height: this.size, wrap: gl.REPEAT });
      this.held.forEach((_, i) => this.#fill(i, this.blank));
    }
  }

  #fill(place, data) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNITS.u_townMap);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (place % WINDOW) * CELLS, Math.floor(place / WINDOW) * CELLS, CELLS, CELLS, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  set(key, data) {
    this.tiles.set(key, data);
  }

  forget(key) {
    this.tiles.delete(key);
  }

  /** Bring the window up to date for an eye at (x, z). At most a few tiles change per call when walking. */
  update(x, z) {
    const first = [x, z].map((v) => Math.floor(v / WORLD.tileSize - (WINDOW - 1) / 2));
    for (let j = 0; j < WINDOW; j++) for (let i = 0; i < WINDOW; i++) {
      const [ix, iz] = [first[0] + i, first[1] + j];
      const key = `${ix}_${iz}`;
      const place = wrap(iz, WINDOW) * WINDOW + wrap(ix, WINDOW);
      const holds = this.tiles.has(key) ? key : `${key} blank`;
      if (this.held[place] === holds) continue;
      this.held[place] = holds;
      if (this.gl) this.#fill(place, this.tiles.get(key) ?? this.blank);
    }
  }

  /** Values of the frame block field u_town. */
  uniform(x, z) {
    return [wrap(x, SIZE), wrap(z, SIZE), 1 / SIZE, END];
  }

  /** Share of the sky that is open at a place, averaged over 3 x 3 cells; 1 where nothing is known. */
  openAt(x, z, y = LEVELS[0]) {
    const level = y > 8 ? 2 : y > 3.2 ? 1 : 0;
    let sum = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const [cx, cz] = [Math.floor(x / CELL) + dx, Math.floor(z / CELL) + dz];
      const tile = this.tiles.get(`${Math.floor(cx / CELLS)}_${Math.floor(cz / CELLS)}`);
      sum += tile ? tile[(wrap(cz, CELLS) * CELLS + wrap(cx, CELLS)) * 4 + level] / 255 : 1;
    }
    return sum / 9;
  }
}
