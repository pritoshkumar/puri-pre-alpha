// The lace that foam leaves on the water, as an image that repeats: thin rims around holes of a third of a metre to a metre, torn by
// finer noise. Its values are spread evenly from 0 to 255, so the part of the image above 1 - c covers the share c of the water:
// foam that dissolves needs only one number. MODELLED.

import { cells, fbm, warp } from '../materials/fields.js';

/** Metres per repeat: that of the material water_sea. */
const ACROSS = 8;
/** Holes per side, width of the rims in metres, weight. */
const HOLES = [[9, 0.1, 1], [24, 0.045, 0.75]];
/** How far the rims stray from straight lines, in metres. */
const STRAY = 0.3;

/** @param {number} size pixels per side @returns {Uint8Array} one value per pixel, row by row */
export function makeFroth(size) {
  const wx = fbm(size, 10, 10, 4, 'froth/x', 0.6);
  const wy = fbm(size, 10, 10, 4, 'froth/y', 0.6);
  const field = fbm(size, 14, 14, 5, 'froth/torn', 0.62).map((v) => 0.4 * v);
  for (const [holes, width, weight] of HOLES) {
    const edge = warp(cells(size, holes, holes, ACROSS, ACROSS, `froth/${holes}`, 0.95).edge, size, wx, wy, (STRAY * size) / ACROSS);
    for (let i = 0; i < field.length; i++) field[i] += weight * Math.exp(-((edge[i] / width) ** 2));
  }
  return spread(field);
}

/** Replace every value by its rank, 0 to 255: each value then occurs equally often. */
function spread(field) {
  const BINS = 8192;
  let [lo, hi] = [Infinity, -Infinity];
  for (const v of field) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const bin = (v) => Math.min(BINS - 1, Math.floor(((v - lo) / (hi - lo)) * BINS));
  const upTo = new Float64Array(BINS);
  for (const v of field) upTo[bin(v)]++;
  for (let i = 1; i < BINS; i++) upTo[i] += upTo[i - 1];
  return Uint8Array.from(field, (v) => Math.min(255, Math.floor((upTo[bin(v)] / field.length) * 256)));
}
