// What people carry, or have in front of or beside them, as figures of their own: a telephone, a glass of tea, a newspaper, a
// bag, flowers for the temple, a suitcase on wheels, luggage on the ground, goods on a mat. So anybody can carry anything
// without a mesh for every pair.
//
// A thing is drawn exactly like a person: its name is in CHARACTERS, it has levels of detail and a palette, and the crowd
// lists it behind the people with a place and rows of the clip table. What is held in a hand shares place and rows with
// whoever holds it, and is modelled for one skeleton; what stands on the ground has rows of its own (ClipLibrary.things).
//
// MODELLED, everyday things without lettering.

import { Rng } from '../shared/rng.js';
import { MeshBuilder } from '../shared/mesh_builder.js';
import { bearingOf } from './clips.js';
import { Form } from './form.js';
import { HANGING } from './hanging.js';
import { matInvertRigid, transformDir, transformPoint } from './mathx.js';
import { OFFERINGS, offering } from './offering.js';
import { fromPalms } from './resting.js';
import { JOINT } from './skeleton.js';
import { addBroom, addCup, addPaper, addPhone, addTrolley } from './props.js';
import { tube } from './head.js';
import { simplify } from './simplify.js';
import { MATERIAL, REGION, SLOT, SkinnedMeshBuilder } from './skinned_mesh.js';
import { TROLLEY } from './trolley.js';
import { WARES, prototypes } from './wares.js';

const BAGS = [0x2f3d57, 0x6e2f35, 0x3b3a3d, 0x4b6a58, 0x7a5a3c, 0x8a8f95];
const CASES = [0x27364f, 0x7a2b33, 0x2c2c30, 0x56707c, 0x4a4f8a, 0x8f939a];

/** Rigid goods with skin data: all of it hangs on one joint. */
function skinned(parts, joint = 0) {
  return parts.map((part) => {
    const n = part.positions.length / 3;
    const skinWeights = new Uint8Array(n * 4);
    const skinIndices = new Uint8Array(n * 4);
    for (let v = 0; v < n; v++) {
      skinIndices[v * 4] = joint;
      skinWeights[v * 4] = 255;
    }
    return { ...part, skinIndices, skinWeights, slots: new Uint8Array(n).fill(SLOT.FIXED) };
  });
}

/** Something that stands upright on both palms, from its own frame into that of the bind pose: held as the clips hold it. */
function onPalms(parts, rig) {
  const place = new Float64Array(12);
  matInvertRigid(fromPalms(rig, bearingOf(rig, 'offering')), 0, place, 0);
  return parts.map((part) => {
    const [positions, normals] = [part.positions.slice(), part.normals.slice()];
    for (let v = 0; v < positions.length; v += 3) {
      positions.set(transformPoint(place, 0, positions.subarray(v, v + 3)), v);
      normals.set(transformDir(place, 0, normals.subarray(v, v + 3)), v);
    }
    return { ...part, positions, normals };
  });
}

/** Bags beside people who wait: a travelling bag, a sack or a suitcase that stands, a bundle. */
function luggage(mb, variant, lod) {
  const weights = [[0, 1]];
  const bag = (x, z, yaw, [w, h, d], o, power = 0.45) => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const steps = lod === 0 ? [-1, -0.96, -0.7, 0, 0.6, 0.95, 1] : lod === 1 ? [-1, -0.8, 0.75, 1] : [-1, 1];
    const columns = [12, 8, 4, 4][lod];
    const rows = steps.map((v) => Array.from({ length: columns }, (_, k) => {
      const shrink = lod > 1 ? 0.94 : (1 - Math.abs(v) ** 5) ** 0.4 * (1 - 0.07 * (v + 1));
      const a = (2 * Math.PI * (k + 0.5)) / columns;
      const [px, pz] = [Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** power * w * 0.5 * shrink, Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** power * d * 0.5 * shrink];
      return [x + px * c + pz * s, ((v + 1) * h) / 2, z - px * s + pz * c];
    }));
    if (lod > 1) rows.push(rows.at(-1).map(() => [x, h, z]));
    mb.grid(rows, { closed: true, weights, outside: (p) => [p[0] - x, p[1] - h / 2, p[2] - z], ...o });
  };
  const cloth = { material: MATERIAL.cloth };
  if (variant === 0) {
    bag(0.02, 0, 0.15, [0.52, 0.29, 0.26], { ...cloth, slot: SLOT.UPPER });
    bag(0.46, -0.05, -0.5, [0.34, 0.36, 0.2], { ...cloth, slot: SLOT.DRAPE }, 0.6);
    if (lod === 0) for (const z of [-0.05, 0.05]) handle(mb, [[-0.1, 0.27, z], [-0.08, 0.35, z * 0.6], [0.1, 0.36, z * 0.6], [0.13, 0.27, z]], weights);
  } else {
    bag(0, 0, 0.1, [0.4, 0.58, 0.23], { material: MATERIAL.leather, slot: SLOT.LOWER }, 0.3);
    bag(0.4, 0.06, 0.7, [0.33, 0.27, 0.3], { ...cloth, slot: SLOT.ACCENT }, 0.75);
    if (lod === 0) handle(mb, [[-0.08, 0.57, 0], [-0.07, 0.61, 0], [0.07, 0.61, 0.005], [0.08, 0.57, 0.01]], weights);
  }
}

function handle(mb, points, weights) {
  const half = 0.012;
  mb.grid([points.map(([x, y, z]) => [x, y, z - half]), points.map(([x, y, z]) => [x, y + 0.004, z]), points.map(([x, y, z]) => [x, y, z + half])], {
    material: MATERIAL.cloth, slot: SLOT.FIXED, weights, shade: [0.08, 0.08, 0.09], outside: () => [0, 1, 0],
  });
}

const STILL = [[0, 1]];
/** Plastic chair without arms, as high as the clips need it (poses.js, SEAT). Whoever sits on it looks along +z. */
function chair(mb, lod) {
  const o = { material: MATERIAL.leather, slot: SLOT.DRAPE, weights: STILL };
  const [height, back] = [0.41, 0];
  const columns = [16, 8, 4, 4][lod];
  const ring = (y, size, tilt = 0.03) => Array.from({ length: columns }, (_, k) => {
    const a = (2 * Math.PI * (k + 0.5)) / columns;
    const round = (v) => Math.sign(v) * Math.abs(v) ** 0.45;
    const [x, z] = [round(Math.sin(a)) * 0.205 * size, round(Math.cos(a)) * 0.2 * size];
    return [x, height + y + tilt * z, back + z];
  });
  const slab = [[-0.03, 0.97], [-0.022, 1], [-0.004, 1], [0, 0.97], [-0.008, 0.6], [-0.01, 0.01]];
  const rows = (lod === 0 ? slab : lod === 1 ? [slab[1], slab[3], slab[5]] : [slab[1], slab[3], slab[5]]).map(([y, size]) => ring(y, size));
  mb.grid(rows, { ...o, closed: true, outside: (p) => [p[0], (p[1] - height) * 20 + 0.1, p[2] - back] });
  const sides = [5, 4, 3, 3][lod];
  for (const x of [1, -1]) {
    tube(mb, [[x * 0.185, height - 0.02, back + 0.18], [x * 0.215, 0, back + 0.215]], [[0.021, 0.013], [0.015, 0.011]], { ...o, sides, shade: 0.94 });
    tube(mb, [[x * 0.18, height - 0.02, back - 0.175], [x * 0.21, 0, back - 0.245]], [[0.021, 0.013], [0.015, 0.011]], { ...o, sides, shade: 0.94 });
  }
  // The back leans away from the sitter and is hollow.
  const panel = (x, t) => [x * (0.19 + 0.012 * t), height + 0.01 + 0.4 * t, back - 0.185 - 0.085 * t + 0.03 * x * x];
  if (lod > 1) {
    mb.grid([0.35, 1].map((t) => [-1, 1].map((x) => panel(x, t))), { ...o, outside: () => [0, 0.2, 1] });
    return;
  }
  const rail = (t, points) => points.map((x) => panel(x, t));
  tube(mb, rail(0.88, lod ? [-1, 0, 1] : [-1, -0.55, 0, 0.55, 1]), lod ? [[0.012, 0.045], [0.012, 0.055], [0.012, 0.045]] : [[0.011, 0.04], [0.011, 0.05], [0.011, 0.054], [0.011, 0.05], [0.011, 0.04]], { ...o, sides: lod ? 4 : 6, capped: true });
  for (const x of lod ? [-0.95, 0.95] : [-0.95, -0.32, 0.32, 0.95]) tube(mb, [0, 0.45, 0.86].map((t) => panel(x, t)), Math.abs(x) > 0.5 ? 0.014 : [[0.02, 0.006], [0.02, 0.006], [0.02, 0.006]], { ...o, sides: 4, shade: 0.97 });
}

/** Tub with water and a cloth in it, for washing on the ground. */
function basin(mb, lod) {
  const columns = [18, 10, 6, 5][lod];
  const all = [[0.14, 0], [0.152, 0.012], [0.19, 0.115], [0.206, 0.126], [0.208, 0.133], [0.198, 0.134], [0.176, 0.084]];
  const list = lod === 0 ? all : lod === 1 ? [all[0], all[2], all[4], all[6]] : [all[0], all[4]];
  const ring = ([r, y]) => Array.from({ length: columns }, (_, k) => [r * Math.sin((2 * Math.PI * k) / columns), y, r * Math.cos((2 * Math.PI * k) / columns)]);
  const inner = list.length;
  mb.grid(list.map(ring), { closed: true, material: MATERIAL.leather, slot: SLOT.DRAPE, weights: STILL, outside: (p, r) => (lod < 2 && r >= inner - 2 ? [-p[0], 0.4, -p[2]] : [p[0], 0, p[2]]), shade: (r) => (lod < 2 && r === inner - 1 ? 0.7 : 1) });
  const level = lod > 1 ? 0.125 : 0.09;
  const at = lod > 1 ? 0.2 : 0.178;
  mb.grid([[at, level], [0.002, level]].map(ring), { closed: true, material: MATERIAL.solid, slot: SLOT.FIXED, weights: STILL, shade: [0.3, 0.33, 0.33], outside: () => [0, 1, 0] });
  if (lod > 1) return;
  // The cloth: a wet heap that stands out of the water.
  const heap = [[1, 0], [0.86, 0.6], [0.45, 0.95], [0.01, 1]];
  const n = lod ? 6 : 10;
  mb.grid(heap.map(([r, h]) => Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n;
    const w = r * (1 + 0.16 * Math.sin(3 * a + 5 * h) + 0.09 * Math.sin(5 * a));
    return [0.03 + 0.105 * w * Math.sin(a), level - 0.012 + 0.052 * h, -0.02 + 0.075 * w * Math.cos(a)];
  })), { closed: true, material: MATERIAL.cloth, slot: SLOT.UPPER, weights: STILL, shade: (r, k) => (k % 3 ? 0.8 : 0.6), outside: (p) => [p[0] - 0.03, 0.08, p[2] + 0.02] });
}

const RIGS_OF = { phone: ['man', 'woman'], cup: ['man', 'woman', 'elder_man'], paper: ['man', 'elder_man'], broom: ['man', 'woman'] };
const HELD = { phone: [addPhone, 'telephone'], cup: [addCup, 'glass of tea'], paper: [addPaper, 'newspaper'], broom: [addBroom, 'broom'] };
const CHAIRS = [0xd8d6cf, 0x2f5f96, 0x7c2a28, 0x35664a, 0xb79a72, 0x45474c];
const TUBS = [0x9a9fa3, 0x34608a, 0x8a3a34, 0x3f6e52, 0xb9bcbd];
const WASHING = [0xd9d5c8, 0x6a2f3b, 0x2f4668, 0x4d5b52, 0x8d8577];

/** @type {Record<string, {label: string, make: (lod: number) => any[], colour: (rng: Rng) => number[]}>} */
const LIST = {};
const white = () => new Array(8).fill(0xffffff);
/** @param {number} [most] triangles, if it is to be simplified */
const build = (fn, most = Infinity) => {
  const mb = new SkinnedMeshBuilder();
  mb.inRegion(REGION.PROP, () => fn(mb));
  const parts = mb.build();
  return (most === Infinity ? parts : simplify(parts, most)).map(({ regions, charts, turns, ...part }) => part);
};
for (const [what, rigs] of Object.entries(RIGS_OF)) {
  const [add, label] = HELD[what];
  for (const rig of rigs) LIST[`thing_${what}_${rig}`] = { label, make: (lod) => build((mb) => add(mb, new Form(rig), lod)), colour: white };
}
for (const [what, { add, label, rigs, colours }] of Object.entries(HANGING)) {
  for (const rig of rigs) {
    LIST[`thing_${what}_${rig}`] = {
      label, make: (lod) => build((mb) => add(mb, new Form(rig)), [Infinity, 110, 32, 12][lod]),
      colour: (rng) => { const p = white(); p[SLOT.DRAPE] = rng.pick(colours); return p; },
    };
  }
}
LIST.thing_trolley = {
  label: 'suitcase on wheels',
  make: (lod) => build((mb) => addTrolley(mb, [[JOINT.pelvis, 1]], TROLLEY.height, lod)),
  colour: (rng) => { const p = white(); p[SLOT.DRAPE] = rng.pick(CASES); return p; },
};
const PRAYS = ['man', 'woman', 'elder_woman'];
for (const kind of OFFERINGS) for (const rig of PRAYS) LIST[`thing_${kind}_${rig}`] = { label: `${kind} with flowers`, make: (lod) => skinned(onPalms(offering(kind, lod), rig), JOINT.hand_r), colour: white };
/** Pot of steel for water. */
LIST.thing_pot = {
  label: 'water pot', colour: white,
  make: (lod) => {
    const mb = new MeshBuilder();
    const all = [[0, 0], [0.075, 0], [0.13, 0.07], [0.135, 0.12], [0.1, 0.18], [0.058, 0.205], [0.06, 0.225], [0.09, 0.245], [0.052, 0.236], [0, 0.2]];
    mb.lathe('goods', lod ? all.filter((_, i) => i % 3 === 0) : all, [14, 8, 5, 5][lod], { color: 0xb4b8bc, smooth: true });
    return skinned(mb.build());
  },
};
LIST.thing_chair = {
  label: 'plastic chair', make: (lod) => build((mb) => chair(mb, lod)),
  colour: (rng) => { const p = white(); p[SLOT.DRAPE] = rng.pick(CHAIRS); return p; },
};
LIST.thing_basin = {
  label: 'tub with washing', make: (lod) => build((mb) => basin(mb, lod)),
  colour: (rng) => { const p = white(); p[SLOT.DRAPE] = rng.pick(TUBS); p[SLOT.UPPER] = rng.pick(WASHING); return p; },
};
for (const kind of WARES) for (const v of [0, 1]) LIST[`thing_${kind}_${v}`] = { label: `${kind} on a mat`, make: (lod) => skinned(prototypes[`wares_${kind}_${v}`](Math.min(2, lod))), colour: white };
for (const v of [0, 1]) {
  LIST[`thing_luggage_${v}`] = {
    label: 'luggage', make: (lod) => build((mb) => luggage(mb, v, lod)),
    colour: (rng) => { const p = white(); for (const slot of [SLOT.UPPER, SLOT.DRAPE, SLOT.ACCENT]) p[slot] = rng.pick(BAGS); p[SLOT.LOWER] = rng.pick(CASES); return p; },
  };
}

/** Names of all things, in the order in which they stand in CHARACTERS. */
export const THINGS = Object.freeze(Object.keys(LIST));
export const thingLabel = (name) => LIST[name].label;
export const buildThing = (name, lod) => LIST[name].make(lod);
export const thingColours = (name, seed) => LIST[name].colour(new Rng('people/thing', name, seed));

const sizes = new Map();
const sizeOf = (rig) => sizes.get(rig) ?? sizes.set(rig, new Form(rig).k).get(rig);

/** Metres from the ground to the origin of its frame (resting.js) when a thing is put down; undefined: it has to be held. */
export function standsAt(name) {
  const [, what, rig] = /^thing_([a-z]+)_(\w+)$/.exec(name) ?? [];
  return OFFERINGS.includes(what) ? 0 : HANGING[what]?.low?.(sizeOf(rig));
}

/** What a manner of holding the arms is about, for a skeleton: the name of the thing, or null. @param {number} [look] seed of the person */
export function heldIn(manner, rig, look = 0) {
  if (manner === 'case') return 'thing_trolley';
  if (manner === 'offering') return PRAYS.includes(rig) ? `thing_${OFFERINGS[look % OFFERINGS.length]}_${rig}` : null;
  if (manner === 'bag') {
    const all = Object.keys(HANGING).filter((what) => HANGING[what].rigs.includes(rig));
    return all.length ? `thing_${all[(look >> 3) % all.length]}_${rig}` : null;
  }
  return RIGS_OF[manner]?.includes(rig) ? `thing_${manner}_${rig}` : null;
}
