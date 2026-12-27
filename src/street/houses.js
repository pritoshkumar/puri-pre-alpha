// What this folder needs to know about ordinary houses: what is solid, how high the walls of the street front are, where they end.
// The only file here that looks behind src/arch/index.js: building a whole house just to ask for its walls costs three times as much.

import { collidersOf, massOf } from '../arch/massing.js';
import { planOf } from '../arch/plan.js';
import { describe } from '../arch/profile.js';
import { NOWHERE } from '../arch/town.js';
import { prism } from '../shared/colliders.js';

const PITCHED = new Set(['tile', 'thatch', 'sheet']);
const known = new WeakMap();

/**
 * @typedef {object} House
 * @property {any[]} solids colliders of the house, its verandah and its steps
 * @property {any} front frame of the street front: origin (ox, oz) at its left end, (ux, uz) along it, (nx, nz) towards the street;
 *   null when no wall faces a street
 * @property {number} length of the front
 * @property {number} inset the mapped outline runs this far in front of the wall
 * @property {number} wall top of the walls of the front, without the parapet
 * @property {number} crown top of its parapet
 * @property {boolean} flat can something stand on the edge of the roof?
 * @property {string} style of the house, see src/arch/profile.js
 * @property {any} ground what the ground floor shows towards the street, see Front in src/arch/massing.js
 * @property {number[]} floors heights of the floors, the last entry is the top of the walls
 * @property {Array<{id: string, front: any, ground: any, inset: number, length: number}>} fronts the same street front house by
 *   house: a long outline is a row of several, see rowOf() in src/arch/massing.js
 */

/** @param {any} building @param {{terrain: any, town?: any}} ctx as buildBuilding() gets it @returns {House} */
export function houseOf(building, ctx) {
  let house = known.get(building);
  if (!house) known.set(building, (house = look(building, ctx)));
  return house;
}

function look(building, { terrain, town }) {
  let plan, p, mass;
  try {
    plan = planOf(building);
    p = describe(building, plan, town ?? NOWHERE);
    mass = massOf(building, plan, p, terrain);
  } catch {
    // src/world shows such a house as a plain block, and reports it.
    return { solids: [prism(building.rings[0], 0, 6, `building:${building.id}`)], front: null, length: 0, inset: 0, wall: 6, crown: 6, flat: false, style: '', ground: null, floors: [0, 6], fronts: [] };
  }
  const { step, y, top, crown } = mass;
  return {
    solids: collidersOf(building, plan, p, mass),
    ...frontOf({ plan, p, mass }),
    wall: step ? y[step.from] : top,
    crown: step ? y[step.from] + (step.cover === 'terrace' ? p.parapet : 0) : crown + (p.parapet - p.cap),
    flat: !PITCHED.has(p.roof) && step?.cover !== 'tile',
    style: p.style,
    floors: y,
    fronts: (mass.row ?? [{ building, plan, p, mass }]).map((q, i) => ({ id: `${building.id}/${i}`, ...frontOf(q) })).filter((q) => q.front),
  };
}

function frontOf({ plan, p: { main: w }, mass }) {
  return { front: w && w.kind === 'front' && plan.sound && !mass.shrine ? w.f : null, length: w?.L ?? 0, inset: w?.inset ?? 0, ground: mass.front };
}
