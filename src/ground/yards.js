// Open ground: behind the lots of a street, between the houses, and everywhere outside the town. Soil that changes its tone
// from place to place, paths trodden into it, weeds where nobody walks, leaves under the walls. All of it is MODELLED; the
// data only says that nothing is mapped there.

import { WORLD } from '../shared/world_config.js';
import { buildTrims } from './edges.js';
import { Outline } from './outline.js';
import { drift, soilTone } from './partition.js';
import { planar } from './sheets.js';
import { slices } from './streets.js';
import { drifts, litter, scraps } from './strew.js';
import { sprouts, weeds } from './weeds.js';
import { mud, soaked, wetSpots } from './wet.js';

const CELL = WORLD.tileSize / 12; // m: soil is cut on this grid, so that its tone can change inside a large yard
const WAY = 0.6; // m: half the width of a path
const PALE = 1.13; // how much brighter the middle of a path is
const SOIL = { r: 0.88, g: 0.88, b: 0.88, field: soilTone };
const WIND = { ux: 0.77, uz: -0.64 }; // from the sea, which lies in the south; drifts lie along it
const uv = planar();

/**
 * Trodden paths follow the contour lines of a slowly varying field: so they wind, never end in the open, and neighbouring
 * cells and tiles agree on them without knowing each other. Inside a cell a path is straight.
 * @returns {[number, number, number] | null} signed distance from its middle as a form, null where a cell has none
 */
function pathIn(i, j) {
  const f = (p, q) => drift(p * CELL, q * CELL, 41, 160) - 0.5;
  const v = [f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1)];
  const corner = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
  const ends = [];
  for (let k = 0; k < 4; k++) {
    const m = (k + 1) % 4;
    if (v[k] >= 0 === v[m] >= 0) continue;
    const t = Math.min(0.92, Math.max(0.08, v[k] / (v[k] - v[m])));
    ends.push([(corner[k][0] + (corner[m][0] - corner[k][0]) * t) * CELL, (corner[k][1] + (corner[m][1] - corner[k][1]) * t) * CELL]);
  }
  if (ends.length !== 2) return null;
  const [[ax, az], [bx, bz]] = ends;
  const l = Math.hypot(bx - ax, bz - az);
  const [nx, nz] = [-(bz - az) / l, (bx - ax) / l];
  return [nx, nz, -(nx * ax + nz * az)];
}

const last = { i: NaN, j: NaN, path: null };

/** Is a point on or right beside a path? */
export const onPath = (x, z) => {
  const i = Math.floor(x / CELL);
  const j = Math.floor(z / CELL);
  if (last.i !== i || last.j !== j) Object.assign(last, { i, j, path: pathIn(i, j) });
  const p = last.path;
  return p !== null && Math.abs(p[0] * x + p[1] * z + p[2]) < WAY + 0.15;
};

/**
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} loops
 */
export function drawYard(env, loops) {
  const { sheets, lift, lod } = env;
  if (lod > 0) {
    sheets.region('earth', loops, lift, uv, SOIL);
    return;
  }
  const spots = wetSpots(env, loops, null);
  const ground = soaked(sheets, spots);
  grid(loops, (part, i, j) => {
    soil(ground, lift, part, pathIn(i, j));
    sprouts(env, part, i, j, CELL, onPath);
  });
  mud(env, loops, spots);
  const outlines = loops.map((l) => new Outline(l, null));
  buildTrims(sheets, { kind: 'earth', mat: 'earth', lift, paved: false }, outlines);
  weeds(env, loops, outlines, onPath);
  litter(env, loops, outlines, 42, 'yard');
  scraps(env, loops, 16);
  drifts(env, loops, WIND, 170, 0.45);
}

function soil(sheets, lift, part, path) {
  if (!path) {
    sheets.region('earth', part, lift, uv, SOIL);
    return;
  }
  const look = { ...SOIL, across: path, nodes: [-WAY, 1, 0, 0, PALE, 0, WAY, 1, 0] };
  for (const strip of slices(part, path, [-WAY, 0, WAY])) if (strip.length) sheets.region('earth', strip, lift, uv, look);
}

function grid(loops, draw) {
  bands(loops, [1, 0, 0], (column, i) => bands(column, [0, 1, 0], (part, j) => draw(part, i, j)));
}

function bands(loops, form, draw) {
  let [lo, hi] = [Infinity, -Infinity];
  for (const loop of loops) {
    for (let i = form[0] ? 0 : 1; i < loop.length; i += 3) {
      if (loop[i] < lo) lo = loop[i];
      if (loop[i] > hi) hi = loop[i];
    }
  }
  const first = Math.floor(lo / CELL + 1e-6);
  const cuts = [];
  for (let k = first + 1; k * CELL < hi - 1e-3; k++) cuts.push(k * CELL);
  slices(loops, form, cuts).forEach((part, k) => {
    if (part.length) draw(part, first + k);
  });
}
