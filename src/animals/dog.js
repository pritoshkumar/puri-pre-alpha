// Street dogs of the Indian pariah type, and a puppy.
//
// Built to the breed standard of the INDog Project (docs/references/animals.md, "Dogs"): height at the withers, body as long as high or a
// little longer, wedge-shaped head with a muzzle about as long as the skull, pricked ears with a broad base, almond eyes, a curled tail,
// hind legs with little angulation. The standard gives no other lengths; those are modelled.

import { lerp, smoothstep, vadd, vmad, vnorm, vscale } from '../people/mathx.js';
import { Rng } from '../shared/rng.js';
import { Clay } from './clay.js';
import { blot, spot, tone } from './coats.js';
import { Fit, fitted } from './fit.js';
import { addEar, addEye, addStain, addTail, onto } from './lofts.js';
import { JOINT, Rig } from './rig.js';
import { legOf } from './rings.js';
import { Skull } from './skull.js';

export const PART = Object.freeze({ TRUNK: 0, NECK: 1, HEAD: 2, FRONT_L: 3, FRONT_R: 4, HIND_L: 5, HIND_R: 6, JAW: 9 });
const SLOT = Object.freeze({ COAT: 0, PATCH: 1, SOCKS: 2, NOSE: 3, DARK: 4, CLAW: 5, BARE: 6, FIXED: 7 });
const LABEL = Object.freeze({ COAT: 0, NOSE: 1, SOCKS: 2, PATCH: 3 });

/** Height at the withers of the modelled dog, metres: between the means of males (51 to 64 cm) and females (46 to 58 cm). */
export const DOG_HEIGHT = 0.53;

const both = (fn) => [1, -1].forEach(fn);
/** Legs below elbow and stifle are a little stronger than drawn at first. */
const sturdy = (y) => 1 + 0.15 * smoothstep(0.33, 0.24, y) * smoothstep(0.02, 0.06, y);

/** Dog and puppy. The puppy, of about ten weeks and a quarter of a metre high, is modelled: short legs, thick paws, a large head with a short muzzle. */
const SHAPES = {
  dog: { fit: new Fit({ girdle: 0.3 }), size: 1, ear: 1, eye: 1, tail: 1, cell: 0.0088, budget: [3000, 900, 220, 70] },
  puppy: { fit: new Fit({ girdle: 0.3, leg: 0.46, thick: 0.6, trunk: [0.6, 0.53, 0.47], head: [0.74, 0.6, 0.7] }), size: 0.47, ear: 0.6, eye: 0.8, tail: 0.45, cell: 0.0052, budget: [2200, 700, 200, 70] },
};

/** Everything of a dog in the bind pose. Places and sizes are those of the grown dog; `fitted` turns them into those of a puppy. */
export function dog(kind = 'dog') {
  const shape = SHAPES[kind];
  const { fit } = shape;
  const J = JOINT;
  const skull = new Skull(fit.at([0, 0.652, 0.328]), (18 * Math.PI) / 180, fit.head);
  const clay = fitted(new Clay(), fit, skull, { heads: [PART.HEAD, PART.JAW], legs: [PART.FRONT_L, PART.FRONT_R, PART.HIND_L, PART.HIND_R], joint: J.head });
  const rig = new Rig(fit.places({
    pelvis: [0, 0.468, -0.185], loin: [0, 0.468, -0.07], chest: [0, 0.455, 0.04], neck_low: [0, 0.465, 0.205], neck: [0, 0.537, 0.266], head: [0, 0.615, 0.322],
    jaw: skull.at(0.045, 0, -0.045), ear: skull.at(0.028, 0.03, -0.012),
    tail_1: [0, 0.495, -0.255], tail_2: [0, 0.548, -0.3], tail_3: [0, 0.608, -0.3], tail_4: [0, 0.65, -0.262], tail_5: [0, 0.652, -0.21],
    scapula: [0.042, 0.49, 0.16], humerus: [0.058, 0.375, 0.25], radius: [0.063, 0.295, 0.137], cannon: [0.056, 0.115, 0.15], foot: [0.055, 0.045, 0.158],
    femur: [0.045, 0.455, -0.195], tibia: [0.06, 0.325, -0.118], shank: [0.052, 0.158, -0.248], toe: [0.052, 0.043, -0.233],
    dewlap: [0, 0.4, 0.26], belly: [0, 0.4, -0.04], hump: [0, 0.5, 0.13], lids: skull.at(0.098, 0, -0.012), udder: [0, 0.39, -0.14],
  }, ['jaw', 'ear', 'lids']));

  // --- trunk: deep chest, tucked-up belly
  const spine = (z) => {
    const a = smoothstep(-0.16, -0.03, z);
    const b = smoothstep(-0.03, 0.08, z);
    return [[J.pelvis, 1 - a], [J.loin, a * (1 - b)], [J.chest, b]];
  };
  clay.loft([
    [-0.277, 0.49, 0.43, 0.024, 0.462, 2, 2], [-0.25, 0.506, 0.405, 0.043, 0.458, 2, 2], [-0.2, 0.522, 0.38, 0.055, 0.455, 2.1, 2], [-0.14, 0.525, 0.366, 0.052, 0.45, 2.1, 2],
    [-0.08, 0.523, 0.353, 0.053, 0.445, 2.1, 2], [-0.02, 0.517, 0.332, 0.062, 0.43, 2.1, 2], [0.05, 0.511, 0.305, 0.072, 0.415, 2.1, 2.1], [0.11, 0.515, 0.286, 0.076, 0.405, 2, 2.1],
    [0.17, 0.523, 0.284, 0.07, 0.405, 1.9, 2.1], [0.22, 0.512, 0.302, 0.057, 0.405, 1.9, 2], [0.26, 0.478, 0.33, 0.042, 0.4, 2, 2], [0.283, 0.44, 0.356, 0.024, 0.396, 2, 2],
  ].map(([z, top, bottom, w, mid, n, m]) => ({ at: [0, mid, z], w, up: top - mid, down: mid - bottom, n, m, hold: spine(z) })),
  { up: [0, 1, 0], soft: 0.01, step: 0.024, cap: [0.014, 0.014], part: PART.TRUNK });

  // --- neck
  const nape = (t) => {
    const a = smoothstep(0.05, 0.35, t);
    const b = smoothstep(0.35, 0.7, t);
    const c = smoothstep(0.8, 1, t);
    return [[J.chest, 1 - a], [J.neck_low, a * (1 - b)], [J.neck, a * b * (1 - c)], [J.head, c]];
  };
  clay.loft([
    [0, 0.425, 0.185, 0.063, 0.087, 0.092], [0.25, 0.482, 0.23, 0.0605, 0.075, 0.081], [0.52, 0.537, 0.269, 0.055, 0.065, 0.07], [0.78, 0.587, 0.301, 0.05, 0.056, 0.059], [1, 0.623, 0.326, 0.044, 0.04, 0.045],
  ].map(([t, y, z, w, up, down]) => ({ at: [0, y, z], w, up, down, hold: nape(t) })), { up: [0, 0.52, -0.85], soft: 0.01, step: 0.022, cap: [0.015, 0.015], part: PART.NECK });

  // --- head
  const h = [[J.head, 1]];
  clay.loft([
    // s, line of brow and muzzle, depth, half width
    [-0.013, -0.018, 0.034, 0.022, 2], [0.012, -0.004, 0.06, 0.041, 2.1], [0.04, 0.002, 0.075, 0.0515, 2.2], [0.07, 0.002, 0.078, 0.0515, 2.3], [0.092, -0.003, 0.071, 0.0445, 2.2], [0.11, -0.0125, 0.06, 0.0355, 2.1],
    [0.134, -0.0155, 0.052, 0.0295, 2.1], [0.16, -0.0175, 0.0465, 0.0262, 2.1], [0.182, -0.0195, 0.0415, 0.0238, 2.1], [0.1945, -0.026, 0.027, 0.0165, 2],
  ].map(([s, front, depth, w, n]) => ({ at: skull.at(s, 0, front - depth * 0.45), w, up: depth * 0.45, down: depth * 0.55, n, hold: h })), { up: skull.up, soft: 0.005, step: 0.011, cap: [0.008, 0.005], part: PART.HEAD });
  const jaw = (s) => { const a = smoothstep(0.03, 0.08, s); return [[J.head, 1 - a], [J.jaw, a]]; };
  clay.loft([
    [0.045, -0.064, 0.024, 0.019, 0.0145], [0.08, -0.0685, 0.0225, 0.0145, 0.0125], [0.115, -0.066, 0.0195, 0.0115, 0.011], [0.152, -0.0645, 0.0165, 0.0095, 0.0095], [0.18, -0.062, 0.0135, 0.0075, 0.008],
  ].map(([s, d, w, up, down]) => ({ at: skull.at(s, 0, d), w, up, down, hold: jaw(s) })), { up: skull.up, soft: 0.004, step: 0.014, cap: [0.008, 0.006], part: PART.JAW });
  const axes = [[1, 0, 0], skull.up, skull.along];
  clay.ball({ at: skull.at(0.19, 0, -0.0275), r: [0.0145, 0.0115, 0.0105], axes, hold: h, soft: 0.002, part: PART.HEAD }); // nose
  both((s) => {
    clay.ball({ at: skull.at(0.055, s * 0.031, -0.042), r: [0.019, 0.031, 0.037], axes, hold: [[J.head, 0.7], [J.jaw, 0.3]], soft: 0.006, part: PART.HEAD }); // cheek
    clay.ball({ at: skull.at(0.089, s * 0.0245, -0.006), r: [0.013, 0.0085, 0.015], axes, hold: h, soft: 0.005, part: PART.HEAD }); // brow
    clay.ball({ at: skull.at(0.1, s * 0.031, -0.027), r: [0.0095, 0.009, 0.024], axes, hold: h, soft: 0.005, part: PART.HEAD }); // cheek bone
    clay.ball({ at: skull.at(0.163, s * 0.016, -0.0455), r: [0.0125, 0.017, 0.026], axes, hold: h, soft: 0.004, part: PART.HEAD }); // lip
    clay.ball({ at: skull.at(0.03, s * 0.036, -0.007), r: [0.019, 0.017, 0.022], axes, hold: h, soft: 0.006, part: PART.HEAD }); // root of the ear
    clay.dent({ at: skull.at(0.1, s * 0.0375, -0.013), r: [0.013, 0.009, 0.013], axes, hold: h, depth: 0.006 }); // eye socket
    clay.dent({ at: skull.at(0.1975, s * 0.0075, -0.027), r: [0.0052, 0.0048, 0.007], axes, hold: h, depth: 0.004 }); // nostril
  });

  // --- forelegs
  both((s) => {
    const n = s > 0 ? 'l' : 'r';
    const [scapula, humerus, radius, cannon, foot, elbow, knee] = ['scapula', 'humerus', 'radius', 'cannon', 'foot', 'elbow', 'knee'].map((b) => J[`${b}_${n}`]);
    const part = s > 0 ? PART.FRONT_L : PART.FRONT_R;
    const blade = vnorm([s * 0.12, -0.8, 0.55]);
    const out = vnorm([1, s * 0.15, 0]);
    const cross = [blade[1] * out[2] - blade[2] * out[1], blade[2] * out[0] - blade[0] * out[2], blade[0] * out[1] - blade[1] * out[0]];
    clay.ball({ at: [s * 0.05, 0.445, 0.195], r: [0.02, 0.085, 0.043], axes: [out, blade, cross], hold: [[scapula, 0.7], [J.chest, 0.3]], soft: 0.008 });
    clay.ball({ at: [s * 0.057, 0.375, 0.243], r: [0.02, 0.032, 0.027], hold: [[scapula, 0.5], [humerus, 0.5]], soft: 0.008 });
    clay.ball({ at: [s * 0.061, 0.36, 0.155], r: [0.02, 0.052, 0.043], hold: [[humerus, 0.75], [scapula, 0.25]], soft: 0.009 }); // triceps
    clay.ball({ at: [s * 0.0635, 0.311, 0.111], r: [0.0095, 0.015, 0.011], hold: [[elbow, 1]], soft: 0.006 }); // point of the elbow
    clay.loft([
      [0.37, 0.06, 0.185, 0.024, 0.032, 0.032, [[humerus, 1]]], [0.325, 0.063, 0.152, 0.0235, 0.03, 0.031, [[humerus, 0.7], [elbow, 0.3]]], [0.29, 0.063, 0.138, 0.0205, 0.025, 0.027, [[elbow, 1]]],
      [0.25, 0.061, 0.139, 0.0165, 0.02, 0.0205, [[radius, 0.9], [elbow, 0.1]]], [0.2, 0.0585, 0.143, 0.0135, 0.0155, 0.016, [[radius, 1]]], [0.15, 0.057, 0.147, 0.0117, 0.0128, 0.0138, [[radius, 0.8], [knee, 0.2]]],
      [0.115, 0.056, 0.15, 0.0137, 0.014, 0.0152, [[knee, 1]]], [0.083, 0.055, 0.1515, 0.012, 0.0118, 0.0135, [[cannon, 1]]], [0.05, 0.055, 0.158, 0.0145, 0.0135, 0.0145, [[cannon, 0.4], [foot, 0.6]]],
      [0.028, 0.055, 0.168, 0.0165, 0.0165, 0.0195, [[foot, 1]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w: w * sturdy(y), up: front * sturdy(y), down: back * sturdy(y), hold })), { up: [0, 0, 1], soft: 0.006, step: 0.014, cap: [0.014, 0.014], part });
    // Four toes and the pad under them.
    clay.ball({ at: [s * 0.055, 0.014, 0.166], r: [0.018, 0.0135, 0.022], hold: [[foot, 1]], soft: 0.004, part });
    for (const [dx, dz] of [[-0.0062, 0.1905], [0.0062, 0.1905], [-0.0172, 0.1815], [0.0172, 0.1815]]) clay.ball({ at: [s * 0.055 + dx, 0.0125, dz], r: [0.0074, 0.0115, 0.0165], hold: [[foot, 1]], soft: 0.0022, part });
  });

  // --- hind legs
  both((s) => {
    const n = s > 0 ? 'l' : 'r';
    const [femur, tibia, shank, toe, stifle, hock] = ['femur', 'tibia', 'shank', 'toe', 'stifle', 'hock'].map((b) => J[`${b}_${n}`]);
    const part = s > 0 ? PART.HIND_L : PART.HIND_R;
    clay.ball({ at: [s * 0.0475, 0.43, -0.19], r: [0.029, 0.082, 0.07], hold: [[J.pelvis, 0.4], [femur, 0.6]], soft: 0.01 }); // thigh
    clay.ball({ at: [s * 0.045, 0.503, -0.145], r: [0.016, 0.014, 0.024], hold: [[J.pelvis, 1]], soft: 0.009 }); // hip bone
    clay.ball({ at: [s * 0.028, 0.462, -0.262], r: [0.015, 0.018, 0.017], hold: [[J.pelvis, 1]], soft: 0.008 }); // pin bone
    clay.loft([
      [0.47, 0.05, -0.15, 0.02, 0.025, 0.035, [[J.pelvis, 0.7], [femur, 0.3]]], [0.4, 0.056, -0.128, 0.0225, 0.028, 0.035, [[femur, 1]]], [0.335, 0.059, -0.122, 0.0205, 0.024, 0.032, [[stifle, 1]]], [0.29, 0.058, -0.15, 0.0165, 0.019, 0.028, [[tibia, 1]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.01, step: 0.02, cap: [0.014, 0.014], part: PART.TRUNK });
    clay.loft([
      [0.45, 0.042, -0.245, 0.02, 0.03, 0.02, [[J.pelvis, 0.6], [femur, 0.4]]], [0.39, 0.0505, -0.24, 0.022, 0.034, 0.021, [[femur, 1]]], [0.32, 0.054, -0.225, 0.0165, 0.034, 0.017, [[femur, 0.4], [stifle, 0.6]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.01, step: 0.02, cap: [0.014, 0.014], part: PART.TRUNK });
    clay.loft([[-0.14, 0.05, 0.372, 0.009, 0.03, 0.02, femur], [-0.085, 0.051, 0.378, 0.008, 0.03, 0.014, femur], [-0.03, 0.045, 0.372, 0.008, 0.03, 0.012, J.loin]].map(([z, x, y, w, above, below, j]) => (
      { at: [s * x, y, z], w, up: above, down: below, hold: [[j, 0.6], [J.loin, 0.4]] })), { up: [0, 1, 0], soft: 0.011, step: 0.02, cap: [0.014, 0.02], part: PART.TRUNK }); // fold of the flank
    clay.loft([
      [0.345, 0.0595, -0.128, 0.021, 0.024, 0.045, [[stifle, 0.7], [femur, 0.3]]], [0.31, 0.0592, -0.145, 0.0195, 0.0235, 0.042, [[stifle, 0.8], [tibia, 0.2]]], [0.27, 0.0575, -0.172, 0.0165, 0.02, 0.034, [[tibia, 1]]],
      [0.225, 0.055, -0.204, 0.0125, 0.0152, 0.0225, [[tibia, 1]]], [0.185, 0.053, -0.232, 0.0108, 0.0128, 0.016, [[tibia, 0.7], [hock, 0.3]]], [0.156, 0.052, -0.248, 0.0125, 0.0142, 0.0165, [[hock, 1]]],
      [0.125, 0.052, -0.25, 0.0108, 0.0118, 0.0142, [[shank, 0.85], [hock, 0.15]]], [0.08, 0.052, -0.244, 0.0104, 0.0112, 0.0125, [[shank, 1]]], [0.047, 0.052, -0.232, 0.0135, 0.0128, 0.0135, [[shank, 0.4], [toe, 0.6]]],
      [0.027, 0.052, -0.222, 0.0155, 0.0155, 0.0185, [[toe, 1]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w: w * sturdy(y), up: front * sturdy(y), down: back * sturdy(y), hold })), { up: [0, 0.35, 1], soft: 0.006, step: 0.014, cap: [0.014, 0.014], part });
    clay.loft([
      [0.3, 0.056, -0.215, 0.0105, 0.03, 0.011, [[tibia, 0.6], [stifle, 0.4]]], [0.24, 0.0535, -0.247, 0.0078, 0.036, 0.0065, [[tibia, 1]]], [0.195, 0.052, -0.27, 0.0068, 0.026, 0.006, [[hock, 1]]], [0.168, 0.052, -0.271, 0.0075, 0.011, 0.0058, [[hock, 0.7], [shank, 0.3]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.005, step: 0.014, cap: [0.012, 0.006], part }); // Achilles tendon and heel bone
    clay.ball({ at: [s * 0.052, 0.0135, -0.224], r: [0.0165, 0.013, 0.021], hold: [[toe, 1]], soft: 0.004, part });
    for (const [dx, dz] of [[-0.0058, -0.2], [0.0058, -0.2], [-0.0162, -0.2085], [0.0162, -0.2085]]) clay.ball({ at: [s * 0.052 + dx, 0.012, dz], r: [0.007, 0.011, 0.016], hold: [[toe, 1]], soft: 0.0022, part });
  });
  clay.ball({ at: [0, 0.492, -0.245], r: [0.016, 0.016, 0.026], hold: [[J.pelvis, 1]], soft: 0.008 }); // root of the tail
  both((s) => {
    clay.dent({ at: [s * 0.062, 0.455, -0.08], r: [0.045, 0.055, 0.055], hold: [[J.loin, 1]], depth: 0.006 }); // flank
    clay.dent({ at: [s * 0.08, 0.41, 0.085], r: [0.03, 0.09, 0.035], hold: [[J.chest, 1]], depth: 0.004 }); // behind the shoulder
  });
  return finish({ kind, rig, clay: clay.clay, skull, shape });
}

/** The tail of the grown dog, curled over the back. */
const TAIL = [[0, 0.488, -0.242], [0, 0.515, -0.281], [0, 0.565, -0.305], [0.003, 0.618, -0.297], [0.009, 0.652, -0.262], [0.017, 0.655, -0.213], [0.024, 0.632, -0.178], [0.028, 0.602, -0.168]];

function finish({ kind, rig, clay, skull, shape }) {
  const { fit } = shape;
  const J = JOINT;
  const head = [[J.head, 1]];
  const form = clay.pose();
  const legs = [[PART.FRONT_L, 0.056, 0.148], [PART.FRONT_R, -0.056, 0.148], [PART.HIND_L, 0.052, -0.24], [PART.HIND_R, -0.052, -0.24]];
  const flecks = (p) => 0.017 * blot(p, 0.052, 11) + 0.004 * blot(p, 0.026, 12);
  const zones = [
    { label: LABEL.SOCKS, inside: (place) => {
      const p = fit.back(place);
      const [x, y, z] = p;
      // White feet, chest and throat; the hind feet a little higher than the fore ones.
      const feet = (z > -0.05 ? 0.1 : 0.13) - y + 0.5 * flecks(p);
      const chest = 0.052 - Math.hypot(x * 1.15, (y - 0.37) * 0.62, (z - 0.275) * 0.75) + 0.5 * flecks(p);
      return Math.max(feet, z > 0.15 ? chest : -1);
    } },
    { label: LABEL.PATCH, inside: (place) => {
      const p = fit.back(place);
      const [x, y, z] = p;
      if (y < 0.27 && z < 0.3) return -0.1;
      const big = 0.105 - Math.hypot((x - 0.02) * 0.8, (y - 0.5) * 0.85, z + 0.17);
      const side = 0.085 - Math.hypot((x + 0.06) * 0.9, (y - 0.46) * 0.8, z - 0.05);
      const [s, hx, d] = skull.of(place);
      const mask = z > 0.3 && y > 0.6 ? 0.075 - Math.hypot((Math.abs(hx) - 0.045) * 1.1, (d + 0.02) * 0.7, s - 0.05) : -1;
      return Math.max(big, side, mask) + flecks(p);
    } },
    { label: LABEL.NOSE, inside: (p) => { const [s, x, d] = skull.of(p); return s < 0.12 ? -0.05 : 0.0158 - Math.hypot(s - 0.196, x * 0.88, (d + 0.0275) * 1.1); } },
  ];
  const looks = [{ material: 'hair', slot: SLOT.COAT }, { material: 'skin', slot: SLOT.NOSE }, { material: 'hair', slot: SLOT.SOCKS }, { material: 'hair', slot: SLOT.PATCH }];

  const shade = (place, n, part, label) => {
    if (label === LABEL.NOSE) return [0.85, 0.85, 0.85];
    const p = fit.back(place);
    let k = 0.9 + 0.05 * blot(p, 0.09, 1) + 0.035 * blot(p, 0.03, 2);
    // Darker along the back, paler below and inside the legs.
    k -= 0.12 * smoothstep(0.44, 0.53, p[1]) * (part === PART.TRUNK || part === PART.NECK ? 1 : 0);
    if (n[1] < -0.2) k += 0.06;
    const soil = smoothstep(0.24, 0.02, p[1]) * (0.6 + 0.4 * blot(p, 0.05, 4));
    let [r, g, b] = [k * (1 - 0.1 * soil), k * (1 - 0.16 * soil), k * (1 - 0.26 * soil)];
    if (part === PART.HEAD || part === PART.JAW) {
      const [s, x, d] = skull.of(place);
      const eye = spot([s, Math.abs(x), d], [0.1, 0.031, -0.0125], [0.02, 0.016, 0.015]);
      const muzzle = 0.3 * smoothstep(0.12, 0.18, s);
      const f = (1 - 0.5 * eye) * (1 - muzzle);
      [r, g, b] = [r * f, g * f, b * f];
    }
    return [r, g, b];
  };

  const TAU = 2 * Math.PI;
  const strands = (place, part) => {
    const [x, y, z] = fit.back(place);
    const fine = 8; // strands of the hair material are a tenth of a millimetre to a millimetre and a half wide then
    if (part === PART.HEAD || part === PART.JAW) {
      const [s, hx, d] = skull.of(place);
      return [Math.atan2(hx, d + 0.03) * 0.03 * fine, s * fine, TAU * 0.03 * fine];
    }
    if (part === PART.NECK) {
      const [along, up] = [y * 0.85 + z * 0.52, y * 0.52 - z * 0.85];
      return [Math.atan2(x, up - 0.05) * 0.05 * fine, -along * fine, TAU * 0.05 * fine];
    }
    const leg = legs.find(([l]) => l === part);
    if (leg) {
      const [, lx, lz] = leg;
      const cz = lz > 0 ? lz : lerp(lz, -0.14, smoothstep(0.16, 0.32, y));
      return [Math.atan2(x - lx, z - cz) * 0.018 * fine, -y * fine, TAU * 0.018 * fine];
    }
    return [Math.atan2(x, y - 0.41) * 0.08 * fine, -z * fine, TAU * 0.08 * fine];
  };

  const pieces = (mb, lod) => {
    both((s) => {
      const n = s > 0 ? 'l' : 'r';
      addEar(mb, {
        root: skull.at(0.028, s * 0.039, -0.009), along: [s * 0.5, 0.86, 0.02], open: [s * 0.5, 0.0, 0.85], length: 0.092 * shape.ear, droop: 0.003,
        width: [[0, 0.031], [0.2, 0.0315], [0.45, 0.026], [0.7, 0.017], [0.9, 0.0075], [1, 0.0014]].map(([t, w]) => [t, w * shape.ear]), roll: [[0, 1.35], [0.25, 1.05], [0.6, 0.8], [1, 0.6]],
        outer: ['hair', SLOT.PATCH, (t) => 0.86 - 0.16 * t], inner: ['skin', SLOT.BARE, (t, c) => (0.7 + 0.25 * t) * (1 - 0.25 * (1 - c * c))], hold: [[J[`ear_${n}`], 1]],
      }, lod);
      const out = vnorm(vadd(vadd([s * 0.8, 0, 0], vscale(skull.up, 0.28)), vscale(skull.along, 0.52)));
      const middle = skull.at(0.1005, s * 0.0325, -0.013);
      const eyeAt = (px, py, lift) => vmad(onto(form, vmad(vmad(middle, vnorm(vadd(skull.along, [-s * 0.55, 0, 0])), px), skull.up, py), out, 0.02), out, lift);
      addEye(mb, { at: eyeAt, long: 0.0088 * shape.eye, high: 0.0062 * shape.eye, slant: -0.3, bulge: 0.0032 * shape.eye, hold: head, skin: ['skin', SLOT.NOSE, 0.9], ball: ['goods', SLOT.FIXED], iris: [0.13, 0.07, 0.035], thick: 0.45 }, lod);
      if (lod === 0) {
        // Line of the lips.
        const side = [s, 0, 0];
        const lips = [[0.187, -0.0475], [0.168, -0.0535], [0.145, -0.0565], [0.122, -0.055], [0.105, -0.05]];
        addStain(mb, [0.0013, -0.0013].map((w) => lips.map(([a, d], i) => vmad(onto(form, skull.at(a, s * 0.018, d - 0.003 + w * (1 - i / 5)), side, 0.03), side, 0.0012))), { material: 'skin', slot: SLOT.FIXED, shade: [0.06, 0.05, 0.045], hold: head, outside: () => side });
      }
    });
    const top = fit.at(TAIL[0]);
    addTail(mb, {
      path: TAIL.map((p) => p.map((v, d) => top[d] + (v - TAIL[0][d]) * fit.trunk[d])),
      sizes: [[0, 0.021, 0.022], [0.12, 0.0175, 0.019], [0.4, 0.0175, 0.021], [0.7, 0.017, 0.021], [0.9, 0.0115, 0.0145], [1, 0.0012, 0.0012]].map(([t, w, d]) => [t, w * shape.tail, d * shape.tail]),
      tuft: 0.82, hold: (t) => tailHold(t),
      hair: ['hair', SLOT.PATCH, (t) => 0.84 - 0.08 * t], brush: ['hair', SLOT.SOCKS, () => 0.9],
    }, lod);
  };
  const fitLeg = ([x, y, z, r]) => [...fit.at([x, y, z]), r];
  const coarse = [
    { columns: 4, ends: true, stations: [
      { at: fit.at([0, 0.455, -0.2]) }, { at: fit.at([0, 0.41, 0.14]) },
      { at: fit.at([0, 0.545, 0.272]), along: [0, 0.7, 0.7], up: [0, 0.7, -0.7] }, { at: skull.at(0.045, 0, -0.035), along: skull.along, up: skull.up }, { at: skull.at(0.185, 0, -0.035), along: skull.along, up: skull.up },
    ] },
    ...[1, -1].flatMap((s) => [
      legOf(s, [[0.057, 0.41, 0.17, 0.04 * fit.trunk[2]], [0.055, 0, 0.168, 0.018 * fit.thick]].map(fitLeg)),
      legOf(s, [[0.05, 0.42, -0.19, 0.062 * fit.trunk[2]], [0.052, 0, -0.232, 0.018 * fit.thick]].map(fitLeg)),
    ]),
  ];
  return {
    kind, rig, clay, skull, zones, looks, shade, strands, pieces, coarse, fit, size: shape.size, cell: shape.cell, budget: shape.budget,
    lens: { joint: 'head', at: skull.at(0.1, 0, -0.03), strength: 1.6, inner: 0.12 * fit.head[1], outer: 0.34 * fit.head[1] },
    weights: { [PART.TRUNK]: 1, [PART.NECK]: 1.5, [PART.HEAD]: 12, [PART.JAW]: 9, [PART.FRONT_L]: 7, [PART.FRONT_R]: 7, [PART.HIND_L]: 6, [PART.HIND_R]: 6 },
  };
}

function tailHold(t) {
  const at = t * 5;
  const k = Math.min(4, Math.floor(at));
  const f = smoothstep(0.5, 1, at - k);
  const joint = (i) => JOINT[`tail_${Math.max(1, Math.min(5, i))}`];
  if (t < 0.02) return [[JOINT.pelvis, 1]];
  return [[joint(k + 1), 1 - f], [joint(k + 2), f]];
}

/** Coats: name, share, coat, patches (0: like the coat), white feet and chest (0: like the coat). */
const COATS = [
  ['fawn', 34, 0x957a5c, 0, 0],
  ['fawn with white', 18, 0x8f7455, 0, 0xc6beb1],
  ['white with brown', 13, 0xc4bcae, 0x745239, 0xc4bcae],
  ['white with black', 7, 0xc1b9ac, 0x2d2927, 0xc1b9ac],
  ['brown', 10, 0x664936, 0, 0],
  ['black', 6, 0x2b2725, 0, 0],
  ['black with white', 7, 0x2e2927, 0, 0xc0b8ab],
  ['cream', 5, 0xb5a288, 0, 0],
];

/** @param {string} kind @param {number} look @returns {number[]} eight colours 0xRRGGBB */
export function dogPalette(kind, look) {
  const rng = new Rng('animals/dog', kind, look);
  const [, , base, patch, socks] = rng.weighted(COATS.map((c) => [c, c[1]]));
  const f = rng.range(0.88, 1.08);
  const coat = tone(base, f);
  return [coat, patch ? tone(patch, f) : coat, socks ? tone(socks, rng.range(0.9, 1)) : tone(coat, 0.97), 0x2b2624, 0x2b2624, 0x3a332d, 0x9d7a6c, 0xffffff];
}
