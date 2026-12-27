// Low and small things of a quarter: panels of fences, leaves of gates, plants below the trees, lamps, and what stands in yards.
//
// They are built straight into the quarter in which they stand, which has a budget of triangles. Every thing first gets its
// plain shape; what is left of the budget then goes into detailed shapes, from the streets inwards.

import { multiply, placement, scaling } from '../shared/mesh_builder.js';
import { fixtures } from './fixtures.js';
import { panels } from './panels.js';
import { shrubs } from './shrubs.js';

/**
 * @typedef {object} Thing
 * @property {string} name of the shape @property {number} x @property {number} y @property {number} z @property {number} yaw
 * @property {number} [scale] @property {number} [stretch] along its own x axis only @property {number} [tint]
 * @property {number} high height of its top above the ground @property {number} street metres to the nearest street
 * @property {boolean} [solid] one cannot walk through it, so it must be there to be seen
 */

/** @type {Record<string, (detail: 0 | 1) => import('../shared/mesh_builder.js').MeshPart[]>} */
export const shapes = Object.freeze({ ...panels, ...shrubs, ...fixtures });

const made = new Map();
/** A shape in one of its two details: made once, kept, never changed. */
export function shapeOf(name, detail) {
  const key = `${name}/${detail}`;
  let shape = made.get(key);
  if (!shape) {
    const parts = shapes[name](detail);
    shape = { parts, triangles: parts.reduce((n, p) => n + p.indices.length / 3, 0) };
    made.set(key, shape);
  }
  return shape;
}

export const trianglesOf = (mb) => [...mb.buckets.values()].reduce((n, b) => n + b.indexCount / 3, 0);

/**
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {Thing[]} things
 * @param {number} budget triangles of everything in this mesh @param {number} fine metres from a street up to which shapes are detailed
 */
export function settle(mb, things, budget, fine, omit = () => false) {
  let left = budget - trianglesOf(mb);
  const list = things.map((t) => ({ t, shape: shapeOf(t.name, 1) }));
  list.sort((a, b) => Number(b.t.solid === true) - Number(a.t.solid === true) || a.t.street - b.t.street || a.t.x - b.t.x || a.t.z - b.t.z);
  const there = list.filter(({ t, shape }) => {
    if (shape.triangles > left && !t.solid) return false;
    left -= shape.triangles;
    return true;
  });
  for (const one of there.filter(({ t }) => t.street < fine).sort((a, b) => a.t.street - b.t.street || a.t.x - b.t.x || a.t.z - b.t.z)) {
    const rich = shapeOf(one.t.name, 0);
    const more = rich.triangles - one.shape.triangles;
    if (more > left) continue;
    left -= more;
    one.shape = rich;
  }
  for (const { t, shape } of there) {
    if (omit(t)) continue; // retain the original budget/selection, omit only a held QA visual
    const at = placement(t.x, t.y, t.z, t.yaw, t.scale ?? 1);
    mb.append(shape.parts, t.stretch ? multiply(at, scaling(t.stretch, 1, 1)) : at, { color: t.tint ?? 0xffffff });
  }
}
