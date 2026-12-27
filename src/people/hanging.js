// What hangs from somebody's right fist: a cloth bag, a thin plastic bag, a tiffin carrier, a folded umbrella, a small basket of
// palm leaf on strings. Modelled in the frame of the closed fist, in which y is up, z forward and x to the left while the arm
// hangs; skinned to the hand. MODELLED, everyday things without lettering.

import { lerp, vadd, vnorm, vscale, vsub } from './mathx.js';
import { tube } from './head.js';
import { addCarriedBag, gripPoint } from './props.js';
import { JOINT } from './skeleton.js';
import { MATERIAL, SLOT } from './skinned_mesh.js';

const TAU = 2 * Math.PI;
const WEIGHTS = [[JOINT.hand_r, 1]];

/** From the frame of the fist into bind space. */
const inFist = (form) => {
  const g = gripPoint(form.body, 'r');
  return (p) => form.place('hand_r', vadd(g, p));
};

/** Body of revolution, a little flattened if wanted: profile of [half length along z, half breadth along x, y]. */
function vessel(mb, at, profile, columns, o, power = 1) {
  const curve = (v) => Math.sign(v) * Math.abs(v) ** power;
  const middle = at([0, (profile[0][2] + profile.at(-1)[2]) / 2, 0]);
  mb.grid(profile.map(([a, b, y]) => Array.from({ length: columns }, (_, i) => {
    const t = (TAU * (i + 0.5)) / columns;
    return at([curve(Math.sin(t)) * b, y, curve(Math.cos(t)) * a]);
  })), { closed: true, weights: WEIGHTS, outside: (p) => vsub(p, middle), ...o });
}

function plastic(mb, form) {
  const at = inFist(form);
  const { k } = form;
  const o = { material: MATERIAL.leather, slot: SLOT.DRAPE };
  const profile = [[0.002, 0.002, -0.134], [0.068, 0.01, -0.125], [0.092, 0.028, -0.155], [0.104, 0.052, -0.215], [0.101, 0.06, -0.29], [0.086, 0.05, -0.342], [0.05, 0.028, -0.358], [0.002, 0.002, -0.36]].map((r) => r.map((v) => v * k));
  vessel(mb, at, profile, 10, { ...o, shade: (r, c) => (c % 3 === 0 ? 0.86 : 1), ao: (r) => (r > 4 ? 0.75 : r === 0 ? 0.5 : 1) }, 0.75);
  for (const s of [1, -1]) {
    const loop = [[s * 0.008, -0.13, -0.062], [s * 0.004, -0.05, -0.026], [0, 0.002, -0.008], [0, 0.002, 0.008], [s * 0.004, -0.05, 0.026], [s * 0.008, -0.13, 0.062]];
    tube(mb, loop.map(([x, y, z]) => at([x * k, y * k, z * k])), loop.map((_, i) => (i === 2 || i === 3 ? [0.004, 0.004] : [0.002, 0.011])), { ...o, weights: WEIGHTS, sides: 4, shade: 0.9 });
  }
}

/** Round steel boxes on top of each other in a frame with a handle. */
function tiffin(mb, form) {
  const at = inFist(form);
  const o = { material: MATERIAL.metal, slot: SLOT.FIXED };
  const steel = [0.8, 0.81, 0.82];
  const r = 0.054;
  const profile = [[0.002, -0.058], [0.03, -0.062], [r, -0.078]];
  for (let i = 0; i < 3; i++) {
    const y = -0.08 - i * 0.063;
    profile.push([r + 0.003, y], [r + 0.003, y - 0.008], [r, y - 0.011], [r, y - 0.06]);
  }
  profile.push([0.002, -0.27]);
  vessel(mb, at, profile.map(([a, y]) => [a, a, y]), 12, { ...o, shade: (row) => (row > 2 && (row - 3) % 4 === 3 ? steel.map((v) => v * 0.62) : steel) });
  for (const s of [1, -1]) tube(mb, [[0, -0.268, s * 0.06], [0, -0.05, s * 0.061], [0, -0.006, s * 0.046]].map(at), [[0.007, 0.0022], [0.007, 0.0022], [0.006, 0.003]], { ...o, weights: WEIGHTS, sides: 4, shade: steel });
  tube(mb, [[0, 0, -0.048], [0, 0.003, 0], [0, 0, 0.048]].map(at), 0.0055, { ...o, weights: WEIGHTS, sides: 5, shade: steel });
}

function umbrella(mb, form) {
  const at = inFist(form);
  // A little forward: the wrist gives way to its weight.
  const down = vnorm([0, -1, 0.14]);
  const along = (d) => at(vscale(down, d));
  tube(mb, [-0.05, -0.03, 0.045].map(along), [0.011, 0.0125, 0.0105], { material: MATERIAL.wood, slot: SLOT.FIXED, weights: WEIGHTS, sides: 6, capped: true, shade: [0.42, 0.28, 0.17] });
  const cloth = [[0.05, 0.012], [0.075, 0.02], [0.2, 0.024], [0.36, 0.021], [0.47, 0.012]];
  tube(mb, cloth.map(([d]) => along(d)), cloth.map(([, r]) => r), { material: MATERIAL.cloth, slot: SLOT.DRAPE, weights: WEIGHTS, sides: 8, capped: true, shade: 1 });
  tube(mb, [0.465, 0.54].map(along), [0.0045, 0.0035], { material: MATERIAL.solid, slot: SLOT.FIXED, weights: WEIGHTS, sides: 5, capped: true, shade: [0.35, 0.36, 0.38] });
}

/** Food from the temple kitchen or a sweet shop, taken home in a covered basket of palm leaf. */
function parcel(mb, form) {
  const at = inFist(form);
  const o = { material: MATERIAL.solid, slot: SLOT.FIXED };
  const leaf = [0.56, 0.43, 0.22];
  const [r, top, base] = [0.073, -0.165, -0.262];
  const profile = [[0.002, top + 0.014], [r * 0.7, top + 0.01], [r * 1.05, top], [r * 1.05, top - 0.012], [r, top - 0.014], [r * 0.97, (top + base) / 2], [r * 0.82, base], [0.002, base]];
  vessel(mb, at, profile.map(([a, y]) => [a, a, y]), 12, { ...o, shade: (row, c) => leaf.map((v) => v * (row === 3 ? 0.6 : c % 2 ? 1 : 0.84)), ao: (row) => (row > 5 ? 0.7 : 1) });
  for (let i = 0; i < 4; i++) {
    const a = (TAU * (i + 0.5)) / 4;
    const [x, z] = [r * 1.06 * Math.sin(a), r * 1.06 * Math.cos(a)];
    tube(mb, [[x, top - 0.004, z], [lerp(x, 0, 0.55), -0.07, lerp(z, 0, 0.55)], [0, 0, z * 0.12]].map(at), 0.0016, { ...o, weights: WEIGHTS, sides: 3, shade: [0.5, 0.4, 0.26] });
  }
}

const tote = (mb, form) => addCarriedBag(mb, form, 'r', { slot: SLOT.DRAPE, size: 1.04 });

/**
 * low: metres from the fist to the ground when it is put down, for somebody of size k; what has none cannot stand.
 * @type {Record<string, {add: (mb: any, form: any) => void, label: string, rigs: string[], colours: number[], low?: (k: number) => number}>}
 */
export const HANGING = {
  tote: { low: (k) => 0.437 * k, add: tote, label: 'cloth bag', rigs: ['man', 'woman', 'elder_man'], colours: [0xc2a878, 0x8a3b2f, 0x39506b, 0x4d6b4a, 0xb48f4a, 0x9a8f7c, 0xa0522d] },
  plastic: { low: (k) => 0.36 * k, add: plastic, label: 'plastic bag', rigs: ['man', 'woman'], colours: [0xe9e9e6, 0xcfdfe8, 0xe6bfca, 0xd2e0b6, 0x34353a, 0xe6d57e] },
  tiffin: { low: () => 0.27, add: tiffin, label: 'tiffin carrier', rigs: ['man', 'woman'], colours: [0xffffff] },
  umbrella: { add: umbrella, label: 'folded umbrella', rigs: ['man', 'elder_man'], colours: [0x1d1e22, 0x22304a, 0x5a2030, 0x3a3a3e] },
  parcel: { low: () => 0.262, add: parcel, label: 'covered basket of palm leaf', rigs: ['man', 'woman'], colours: [0xffffff] },
};
