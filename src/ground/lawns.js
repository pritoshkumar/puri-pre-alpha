// Lawns: the green beds of the corridor round the temple and a few parks. While standing one sees of a lawn mostly its colour,
// so that changes from place to place, from green to straw; where people sit and cut corners the soil shows; along kerbs and
// paths stand the tufts that no mower reaches. All of it is MODELLED; the data only says where there is grass.

import { rim } from './cards.js';
import { drift, hash, soilTone } from './partition.js';
import { blob, carve, clearance, regionBox } from './regions.js';
import { planar } from './sheets.js';
import { extent, slices } from './streets.js';
import { litter } from './strew.js';
import { fringe } from './weeds.js';

const CELL = 5; // m: a lawn is cut on this grid, so that its colour can change inside
const FAR = { r: 0.8, g: 0.76, b: 0.83 }; // the mean of lawnTone()
const NEAR = { r: 1, g: 1, b: 1, field: lawnTone };
const SOIL = { r: 0.94, g: 0.92, b: 0.88, field: soilTone };
const EDGE = 0.45; // m: how far the soil of a bare spot thins out between the blades around it

const dryness = (x, z) => 0.6 * drift(x, z, 13, 170) + 0.4 * drift(x, z, 5.3, 171);

/** Watered grass is dark and green, the rest of it straw. */
function lawnTone(x, z, out) {
  const dry = Math.min(1, Math.max(0, 1.8 * dryness(x, z) - 0.35));
  const k = 0.93 + 0.14 * drift(x, z, 7.7, 172);
  out[0] = k * (0.7 + 0.18 * dry);
  out[1] = k * (0.74 + 0.05 * dry);
  out[2] = k * (0.74 + 0.2 * dry);
}

/**
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} loops
 * @param {number} angle direction of its blades, so that the picture does not run along the street
 * @param {import('./outline.js').Outline[]} outlines
 */
export function drawLawn(env, loops, angle, outlines) {
  const { sheets, lift, lod } = env;
  const uv = planar(angle);
  if (lod > 0) {
    sheets.region('grass', loops, lift, uv, FAR);
    return;
  }
  grid(loops, [1, 0, 0], (column) => grid(column, [0, 1, 0], (cell) => {
    for (const part of bare(env, cell)) sheets.region('grass', part, lift, uv, NEAR);
  }));
  fringe(env, outlines);
  litter(env, loops, outlines, 30, 'yard');
}

/** Perhaps a bare spot in a cell of the grid, more often where the grass is dry. @returns {number[][][]} the grass around it */
function bare({ sheets, lift }, cell) {
  const { minX, minZ, maxX, maxZ } = regionBox(cell);
  const [i, j] = [Math.floor((minX + maxX) / 2 / CELL), Math.floor((minZ + maxZ) / 2 / CELL)];
  const pick = (salt) => hash(i, j, 280 + salt);
  const [x, z] = [minX + (maxX - minX) * (0.25 + 0.5 * pick(0)), minZ + (maxZ - minZ) * (0.25 + 0.5 * pick(1))];
  if (pick(2) > 0.12 + 1.3 * dryness(x, z) ** 1.5) return [cell];
  const size = Math.min(0.35 + 1.5 * pick(3) ** 2, (clearance(cell, x, z) - 0.05) / 1.1);
  if (size < 0.3) return [cell];
  const ring = blob(x, z, size, size * (0.5 + 0.4 * pick(4)), Math.PI * pick(5), (k) => pick(6 + k), 8);
  const rest = [];
  const soil = carve(cell, ring, rest);
  if (soil.length) sheets.region('earth', soil, lift, planar(), SOIL);
  rim(sheets, lift, 'sand', ring, x, z, () => Math.min(EDGE, size * 0.7));
  return rest;
}

function grid(loops, form, draw) {
  const [lo, hi] = extent(loops, form);
  const cuts = [];
  for (let k = Math.floor(lo / CELL + 1e-6) + 1; k * CELL < hi - 1e-3; k++) cuts.push(k * CELL);
  for (const part of slices(loops, form, cuts)) if (part.length) draw(part);
}
