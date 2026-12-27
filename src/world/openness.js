// The town map: for every cell of 2 m, how much of the sky the houses leave open at three heights, and up to which height
// their shadow reaches. It makes lanes between tall houses darker than squares, and gives far houses shadows that the
// shadow map does not reach. Computed from footprints and the same heights the houses are built with.

import { WORLD } from '../shared/world_config.js';

export const CELL = 2; // metres
export const CELLS = WORLD.tileSize / CELL; // per side of a tile
/** Heights above ground of the first three channels; the shaders use the same numbers. */
export const LEVELS = Object.freeze([1.5, 5, 11]);
/** The fourth channel stores metres / SHADOW_TOP. */
export const SHADOW_TOP = 64;

/** Houses this far outside the tile still matter: a tower of 65 m throws such a shadow when the sun stands at 25 degrees. */
export const MARGIN = 140; // metres
const DIRECTIONS = 12;
const REACHES = [2, 4, 6, 8, 10, 13, 17, 22, 28, 36, 46, 60];

/** Height of the houses at every cell centre: the tile and its margin, row by row along z. */
export function heightGrid(ix, iz, solids) {
  const rim = MARGIN / CELL;
  const n = CELLS + 2 * rim;
  const x0 = ix * WORLD.tileSize - MARGIN;
  const z0 = iz * WORLD.tileSize - MARGIN;
  const grid = new Float32Array(n * n);
  const crossings = [];
  for (const { rings, height } of solids) {
    let [top, bottom] = [Infinity, -Infinity];
    for (const [, z] of rings[0]) {
      if (z < top) top = z;
      if (z > bottom) bottom = z;
    }
    const from = Math.max(0, Math.ceil((top - z0) / CELL - 0.5));
    const to = Math.min(n - 1, Math.floor((bottom - z0) / CELL - 0.5));
    for (let row = from; row <= to; row++) {
      const z = z0 + (row + 0.5) * CELL;
      crossings.length = 0;
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [ax, az] = ring[j];
          const [bx, bz] = ring[i];
          if (az > z !== bz > z) crossings.push(ax + ((z - az) / (bz - az)) * (bx - ax));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const a = Math.max(0, Math.ceil((crossings[k] - x0) / CELL - 0.5));
        const b = Math.min(n - 1, Math.floor((crossings[k + 1] - x0) / CELL - 0.5));
        for (let c = a; c <= b; c++) if (grid[row * n + c] < height) grid[row * n + c] = height;
      }
    }
  }
  return { grid, n, rim };
}

/**
 * @param {number} ix @param {number} iz tile
 * @param {Array<{rings: number[][][], height: number}>} solids houses in the tile and within MARGIN of it
 * @param {[number, number, number]} sunDir towards the sun
 * @returns {Uint8Array} CELLS x CELLS x 4, row by row along z
 */
export function townTile(ix, iz, solids, sunDir) {
  const { grid, n, rim } = heightGrid(ix, iz, solids);
  const out = new Uint8Array(CELLS * CELLS * 4);
  const open = LEVELS.map(() => new Float32Array(CELLS * CELLS));

  // For each direction the steepest roof edge decides from which angle on the sky is free. On level ground that leaves
  // cos^2(angle) of the light of this slice of sky.
  const steps = [];
  for (let d = 0; d < DIRECTIONS; d++) {
    const a = ((d + 0.5) / DIRECTIONS) * 2 * Math.PI;
    steps.push(REACHES.map((r) => ({ at: Math.round((Math.sin(a) * r) / CELL) * n + Math.round((Math.cos(a) * r) / CELL), r })));
  }
  for (let row = 0; row < CELLS; row++) {
    for (let col = 0; col < CELLS; col++) {
      const here = (row + rim) * n + col + rim;
      const cell = row * CELLS + col;
      const roof = grid[here];
      LEVELS.forEach((level, l) => {
        if (roof > level) {
          open[l][cell] = -1; // inside a house
          return;
        }
        let sum = 0;
        for (const way of steps) {
          let slope = 0;
          for (const { at, r } of way) {
            const s = (grid[here + at] - level) / r;
            if (s > slope) slope = s;
          }
          sum += 1 / (1 + slope * slope);
        }
        open[l][cell] = sum / DIRECTIONS;
      });
    }
  }

  // Cells inside houses take over the value from outside their walls, so that filtering does not darken the facades.
  for (const values of open) {
    for (let pass = 0; pass < 2; pass++) {
      const before = values.slice();
      for (let row = 0; row < CELLS; row++) for (let col = 0; col < CELLS; col++) {
        if (before[row * CELLS + col] >= 0) continue;
        let sum = 0;
        let count = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const [r, c] = [row + dr, col + dc];
          if (r < 0 || c < 0 || r >= CELLS || c >= CELLS) continue;
          const v = before[r * CELLS + c];
          if (v < 0) continue;
          sum += v;
          count++;
        }
        if (count) values[row * CELLS + col] = sum / count;
      }
    }
  }

  const flat = Math.hypot(sunDir[0], sunDir[2]);
  const climb = sunDir[1] / Math.max(flat, 1e-6);
  const shade = [];
  if (sunDir[1] > 0.02) {
    for (let r = CELL; r <= MARGIN - CELL; r += CELL) {
      if (r * climb > 80) break;
      shade.push({ at: Math.round(((sunDir[2] / flat) * r) / CELL) * n + Math.round(((sunDir[0] / flat) * r) / CELL), drop: r * climb });
    }
  }
  for (let row = 0; row < CELLS; row++) {
    for (let col = 0; col < CELLS; col++) {
      const here = (row + rim) * n + col + rim;
      const cell = row * CELLS + col;
      let top = 0;
      for (const { at, drop } of shade) {
        const h = grid[here + at] - drop;
        if (h > top) top = h;
      }
      // Lanes narrower than a cell can vanish between their houses; they still get a little light.
      for (let l = 0; l < 3; l++) out[cell * 4 + l] = Math.round(255 * Math.max(0.08, open[l][cell]));
      out[cell * 4 + 3] = Math.round(255 * Math.min(1, top / SHADOW_TOP));
    }
  }
  return out;
}
