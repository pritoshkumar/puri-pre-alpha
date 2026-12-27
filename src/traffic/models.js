// All vehicle models by name. rigs[name](lod, look) -> Rig (body and moving nodes, see form.js); rigs[name].looks = how many
// different ones there are; rigs[name].pick(number) = which of them a vehicle has whose `look` in the simulation is this number:
// not all are equally frequent. prototypes[name](lod, look) -> MeshPart[], the same at rest, base at y = 0, facing +z;
// crewRigs[name](lod, seat, look) -> Rig of a seated figure in vehicle coordinates.

import { mergeRig } from './form.js';
import * as autoRickshaw from './models/auto_rickshaw.js';
import * as batteryRickshaw from './models/battery_rickshaw.js';
import * as bicycle from './models/bicycle.js';
import * as cycleRickshaw from './models/cycle_rickshaw.js';
import * as goodsCarrier from './models/goods_carrier.js';
import * as handCart from './models/hand_cart.js';
import * as hatchback from './models/hatchback.js';
import * as jeep from './models/jeep.js';
import { Surround, light } from './models/light.js';
import * as minibus from './models/minibus.js';
import * as motorcycle from './models/motorcycle.js';
import { build as roadster } from './models/roadster_v3.js';
import * as saloon from './models/saloon.js';
import * as scooter from './models/scooter.js';
import { VEHICLE_TYPES } from './specs.js';

/**
 * SHARES: how many of sixty vehicles have each look; without it all are equally frequent.
 * @type {Record<string, {build: (lod: number, look: number) => import('./form.js').Rig, LOOKS?: number, SHARES?: number[]}>}
 */
const MODELS = {
  auto_rickshaw: autoRickshaw,
  motorcycle,
  scooter,
  battery_rickshaw: batteryRickshaw,
  cycle_rickshaw: cycleRickshaw,
  bicycle,
  hand_cart: handCart,
  goods_carrier: goodsCarrier,
  hatchback,
  saloon,
  jeep,
  minibus,
};

const kept = new Map();
const once = (key, make) => {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key);
};

/** What stands in the light of the look that was built last; the levels of one look are asked for one after the other. */
let around = { key: '', surround: null };
const lit = (type, lod, look) => {
  const shape = once(`${type} ${look} shape`, () => MODELS[type].build(1, look));
  const key = `${type} ${look}`;
  if (around.key !== key) around = { key, surround: new Surround(mergeRig(shape).build()) };
  return light(lod === 1 ? shape : MODELS[type].build(lod, look), around.surround);
};

/**
 * Sixty places for the looks of a type by their shares, evenly mixed and never two of a kind side by side if that can be
 * avoided: neighbours at the kerb have numbers that follow each other (sim/roadside.js). The first place is look 0.
 */
function places(shares) {
  const left = shares.slice();
  const out = [];
  for (let i = 0; i < 60; i++) {
    // Whoever is furthest behind his share.
    const due = (k) => (shares[k] * (i + 1)) / 60 - (shares[k] - left[k]);
    const open = [...left.keys()].filter((k) => left[k] > 0);
    const other = open.filter((k) => k !== out[i - 1]);
    const next = (other.length ? other : open).reduce((a, k) => (due(k) > due(a) + 1e-9 ? k : a));
    out.push(next);
    left[next]--;
  }
  // Whoever still stands beside his like, also across the end, moves to where he fits.
  for (let i = 1; i < 60; i++) {
    if (out[i] !== out[i - 1] && out[i] !== out[(i + 1) % 60]) continue;
    const [k] = out.splice(i, 1);
    let j = 1;
    while (j < 59 && (out[j - 1] === k || out[j] === k)) j++;
    out.splice(j, 0, k);
  }
  return Object.freeze(out);
}

/** Types whose model is finished; a renderer should skip the others. */
export const MODELLED = Object.freeze(VEHICLE_TYPES.filter((t) => MODELS[t]));

/**
 * @template T @param {(type: string, lod: number, look: number) => T} make
 * @returns {Record<string, ((lod?: number, look?: number) => T) & {looks: number, pick: (number: number) => number}>}
 */
const table = (make) => Object.freeze(Object.fromEntries(MODELLED.map((type) => {
  const looks = MODELS[type].LOOKS ?? 1;
  const at = places(MODELS[type].SHARES ?? Array.from({ length: looks }, (_, k) => Math.floor((60 * (k + 1)) / looks) - Math.floor((60 * k) / looks)));
  return [type, Object.freeze(Object.assign((lod = 0, look = 0) => make(type, lod, look % looks), { looks, pick: (number) => at[number % 60] }))];
})));

export const rigs = table((type, lod, look) => once(`${type} ${lod} ${look}`, () => lit(type, lod, look)));

/**
 * Bicycle pilot (src/shared/pilot.js): models for the player's own two-wheelers instead of those of the same type in the traffic.
 * Another near level; the further levels are the ones there are. Its shade is that of the old shape, so they fit together.
 */
export const pilotRigs = Object.freeze({
  bicycle: (lod = 0) => (lod ? rigs.bicycle(lod) : once('bicycle pilot', () => light(roadster(), new Surround(mergeRig(rigs.bicycle(1)).build())))),
});

export const prototypes = table((type, lod, look) => once(`${type} ${lod} ${look} merged`, () => mergeRig(rigs[type](lod, look)).build()));

/** @type {Record<string, (lod: number, seat: number, look?: number) => import('./form.js').Rig>} */
export const crewRigs = Object.freeze({});
