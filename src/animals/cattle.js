// The small zebu cattle of coastal Odisha: cow, bull and calf.
//
// Built to the measurements of Binjharpuri cattle in their home tract (docs/references/animals.md, table "Cattle"): height at the
// withers, body length from shoulder to pin bone, girth of chest and paunch, head, horn, ear and tail. Everything between those
// lengths is modelled: where the joints are, how deep the muscles lie, what shows under the skin of a lean animal.

import { lerp, smoothstep, vadd, vmad, vnorm, vscale } from '../people/mathx.js';
import { Rng } from '../shared/rng.js';
import { Clay } from './clay.js';
import { blot, spot, tone } from './coats.js';
import { Fit, fitted } from './fit.js';
import { addEar, addEye, addHoof, addHorn, addStain, addTail, onto } from './lofts.js';
import { JOINT, Rig } from './rig.js';
import { legOf } from './rings.js';
import { Skull } from './skull.js';

/** Parts of the body, for texture coordinates, colours and the share of triangles they get. */
export const PART = Object.freeze({ TRUNK: 0, NECK: 1, HEAD: 2, FRONT_L: 3, FRONT_R: 4, HIND_L: 5, HIND_R: 6, DEWLAP: 7, UDDER: 8, JAW: 9 });

/** Published means, metres. */
export const MEASURES = Object.freeze({
  cow: Object.freeze({ height: 1.073, length: 1.151, chest: 1.362, paunch: 1.463, tail: 0.979, head: 0.401, horn: 0.127, ear: 0.191 }),
  bull: Object.freeze({ height: 1.214, length: 1.263, chest: 1.442, paunch: 1.432, tail: 0.957, head: 0.447, horn: 0.212, ear: 0.205 }),
  calf: Object.freeze({ height: 0.747, length: 0.675, chest: 0.762, paunch: 0.771, tail: 0.459, head: 0.252, horn: 0, ear: 0.134 }),
});

/** How much larger or smaller a kind is than the cow in one of the measures. */
const share = (kind, measure) => MEASURES[kind][measure] / MEASURES.cow[measure];
/** Withers and elbow of the modelled cow. */
const [WITHERS, ELBOW] = [1.04, 0.55];
/** Trunk from girth and length, legs from what is then missing to the height at the withers. */
function fitOf(kind, { depth, width, thick, head }) {
  const trunk = [share(kind, 'paunch') * width, share(kind, 'chest') * depth, share(kind, 'length')];
  return new Fit({ girdle: ELBOW, leg: (WITHERS * share(kind, 'height') - (WITHERS - ELBOW) * trunk[1]) / ELBOW, thick, trunk, head: [head[0], share(kind, 'head'), head[1]] });
}
/**
 * Fit, and what is not only larger or smaller. depth, width: of the trunk, beyond what the girths say; head: width and depth; hump: radii; fold: depth of
 * the dewlap; bones: how far hips and hollows show.
 */
const SHAPES = {
  cow: { fit: new Fit({ girdle: ELBOW }), size: 1, hump: [0.05, 0.085, 0.11], fold: 1, bones: 1, horn: 1, eye: 1, cell: 0.0145, budget: [4500, 1400, 300, 90] },
  bull: { fit: fitOf('bull', { depth: 1.015, width: 1.09, thick: 1.17, head: [1.13, 1.12] }), size: 1.12, hump: [0.066, 0.12, 0.13], fold: 1.35, bones: 0.55, horn: share('bull', 'horn'), eye: 1.04, cell: 0.0158, budget: [4500, 1400, 300, 90] },
  calf: { fit: fitOf('calf', { depth: 1.01, width: 1.01, thick: 0.68, head: [0.72, 0.7] }), size: 0.74, hump: [0.045, 0.05, 0.08], fold: 0.45, bones: 0.45, horn: 0, eye: 0.82, cell: 0.0098, budget: [3600, 1200, 280, 90] },
};

const both = (fn) => [1, -1].forEach(fn);

/** All of a cow, a bull or a calf in the bind pose. Places and sizes are those of the cow; `fitted` turns them into those of the others. */
export function cattle(kind = 'cow') {
  const shape = SHAPES[kind];
  const { fit } = shape;
  const J = JOINT;
  const skull = new Skull(fit.at([0, 1.165, 0.83]), (43 * Math.PI) / 180, fit.head);
  const clay = fitted(new Clay(), fit, skull, { heads: [PART.HEAD, PART.JAW], legs: [PART.FRONT_L, PART.FRONT_R, PART.HIND_L, PART.HIND_R], joint: J.head });

  // --- joints
  const rig = new Rig(fit.places({
    pelvis: [0, 0.93, -0.42], loin: [0, 0.96, -0.16], chest: [0, 0.94, 0.08], neck_low: [0, 0.9, 0.45], neck: [0, 1.0, 0.63], head: [0, 1.095, 0.795],
    jaw: skull.at(0.075, 0, -0.07), ear: skull.at(0.035, 0.07, -0.045),
    tail_1: [0, 1.0, -0.595], tail_2: [0, 0.87, -0.665], tail_3: [0, 0.69, -0.675], tail_4: [0, 0.5, -0.675], tail_5: [0, 0.33, -0.675],
    scapula: [0.095, 0.93, 0.28], humerus: [0.145, 0.71, 0.445], radius: [0.138, 0.62, 0.285], cannon: [0.121, 0.335, 0.308], foot: [0.117, 0.115, 0.3],
    femur: [0.1, 0.87, -0.465], tibia: [0.158, 0.615, -0.29], shank: [0.115, 0.42, -0.555], toe: [0.112, 0.118, -0.548],
    dewlap: [0, 0.74, 0.55], belly: [0, 0.72, -0.05], hump: [0, 1.0, 0.33], lids: skull.at(0.145, 0, -0.03), udder: [0, 0.6, -0.36],
  }, ['jaw', 'ear', 'lids']));

  // --- trunk: from the buttocks to the brisket
  const spine = (z) => {
    const a = smoothstep(-0.34, -0.06, z);
    const b = smoothstep(-0.06, 0.16, z);
    return [[J.pelvis, 1 - a], [J.loin, a * (1 - b)], [J.chest, b]];
  };
  clay.loft([
    // z, top, bottom, half width, height of the widest place, squareness above and below
    [-0.645, 0.95, 0.8, 0.055, 0.89, 2, 2],
    [-0.61, 0.985, 0.74, 0.092, 0.88, 2.1, 2],
    [-0.54, 1.025, 0.69, 0.128, 0.875, 2.3, 2],
    [-0.44, 1.05, 0.625, 0.158, 0.86, 2.6, 2],
    [-0.31, 1.05, 0.575, 0.18, 0.82, 2.9, 2.1],
    [-0.18, 1.032, 0.525, 0.199, 0.76, 2.6, 2.15],
    [-0.06, 1.022, 0.503, 0.21, 0.74, 2.3, 2.15],
    [0.07, 1.02, 0.505, 0.204, 0.74, 2.1, 2.15],
    [0.19, 1.032, 0.525, 0.18, 0.75, 2, 2.1],
    [0.3, 1.045, 0.538, 0.155, 0.76, 2, 2.1],
    [0.4, 1.03, 0.548, 0.13, 0.765, 2, 2],
    [0.48, 0.97, 0.575, 0.1, 0.77, 2, 2],
    [0.53, 0.88, 0.645, 0.06, 0.77, 2, 2],
  ].map(([z, top, bottom, w, mid, n, m]) => ({ at: [0, mid, z], w, up: top - mid, down: mid - bottom, n, m, hold: spine(z) })),
  { up: [0, 1, 0], soft: 0.02, step: 0.045, cap: [0.03, 0.03], part: PART.TRUNK });

  // --- neck
  const nape = (t) => {
    const a = smoothstep(0, 0.28, t);
    const b = smoothstep(0.3, 0.68, t);
    const c = smoothstep(0.78, 1, t);
    return [[J.chest, 1 - a], [J.neck_low, a * (1 - b)], [J.neck, a * b * (1 - c)], [J.head, c]];
  };
  clay.loft([
    [0, 0.83, 0.35, 0.108, 0.19, 0.2],
    [0.2, 0.875, 0.45, 0.09, 0.17, 0.17],
    [0.42, 0.945, 0.56, 0.07, 0.135, 0.125],
    [0.64, 1.01, 0.66, 0.058, 0.107, 0.1],
    [0.84, 1.06, 0.745, 0.054, 0.092, 0.086],
    [1, 1.092, 0.81, 0.053, 0.075, 0.075],
  ].map(([t, y, z, w, up, down]) => ({ at: [0, y, z], w, up, down, hold: nape(t) })), { up: [0, 0.87, -0.5], soft: 0.018, step: 0.04, cap: [0.03, 0.03], part: PART.NECK });

  // --- dewlap: a fold of skin from the throat to between the forelegs
  clay.loft([
    [0.955, 0.8, 0.013, 0.04, 0.03], [0.845, 0.725, 0.014, 0.07, 0.05], [0.72, 0.64, 0.016, 0.08, 0.062], [0.615, 0.545, 0.019, 0.08, 0.06], [0.565, 0.42, 0.024, 0.07, 0.045], [0.565, 0.28, 0.03, 0.05, 0.03],
  ].map(([y, z, w, up, down], i) => ({ at: [0.004 * Math.sin(i * 2.2), y, z], w, up, down: down * shape.fold, n: 1.8, hold: [[J.dewlap, i === 0 ? 0.3 : i < 4 ? 0.8 : 0.2], [i < 2 ? J.neck : J.chest, i === 0 ? 0.7 : i < 4 ? 0.2 : 0.8]] })),
  { up: [0, 0.8, -0.6], soft: 0.016, step: 0.04, cap: [0.02, 0.02], part: PART.DEWLAP });

  // --- head: the face, and under it the lower jaw, which moves
  const h = [[J.head, 1]];
  clay.loft([
    // s, line of the forehead, depth, half width, squareness of the front
    [-0.012, -0.012, 0.06, 0.034, 2],
    [0.02, -0.004, 0.09, 0.058, 2.2],
    [0.07, 0, 0.104, 0.067, 2.6],
    [0.13, 0, 0.108, 0.068, 2.7],
    [0.19, -0.002, 0.1, 0.059, 2.6],
    [0.25, -0.004, 0.086, 0.048, 2.4],
    [0.31, -0.006, 0.073, 0.0425, 2.3],
    [0.36, -0.009, 0.065, 0.044, 2.3],
    [0.388, -0.016, 0.053, 0.042, 2.2],
    [0.401, -0.026, 0.036, 0.03, 2],
  ].map(([s, front, depth, w, n]) => ({ at: skull.at(s, 0, front - depth * 0.45), w, up: depth * 0.45, down: depth * 0.55, n, m: 2.1, hold: h })),
  { up: skull.up, soft: 0.009, step: 0.02, cap: [0.012, 0.01], part: PART.HEAD });
  const jaw = (s) => { const a = smoothstep(0.03, 0.12, s); return [[J.head, 1 - a], [J.jaw, a]]; };
  clay.loft([
    [0.055, -0.095, 0.034, 0.04, 0.035], [0.1, -0.12, 0.04, 0.045, 0.036], [0.155, -0.12, 0.038, 0.045, 0.035], [0.22, -0.1, 0.031, 0.035, 0.028],
    [0.28, -0.083, 0.026, 0.028, 0.022], [0.34, -0.073, 0.027, 0.02, 0.018], [0.38, -0.068, 0.028, 0.016, 0.017],
  ].map(([s, d, w, up, down]) => ({ at: skull.at(s, 0, d), w, up, down, hold: jaw(s) })), { up: skull.up, soft: 0.008, step: 0.025, cap: [0.012, 0.01], part: PART.JAW });
  const axes = [[1, 0, 0], skull.up, skull.along];
  clay.ball({ at: skull.at(0.37, 0, -0.037), r: [0.047, 0.029, 0.027], axes, hold: h, soft: 0.008, part: PART.HEAD }); // muzzle
  clay.ball({ at: skull.at(0.012, 0, -0.018), r: [0.042, 0.03, 0.03], axes, hold: h, soft: 0.014, part: PART.HEAD }); // poll
  both((s) => {
    clay.ball({ at: skull.at(0.145, s * 0.054, -0.03), r: [0.026, 0.03, 0.036], axes, hold: h, soft: 0.008, part: PART.HEAD }); // rim of the eye
    clay.ball({ at: skull.at(0.12, s * 0.055, -0.012), r: [0.016, 0.012, 0.032], axes, hold: h, soft: 0.008, part: PART.HEAD }); // brow
    clay.ball({ at: skull.at(0.12, s * 0.034, -0.1), r: [0.022, 0.05, 0.055], axes, hold: [[J.head, 0.6], [J.jaw, 0.4]], soft: 0.01, part: PART.HEAD }); // cheek
    clay.ball({ at: skull.at(0.21, s * 0.045, -0.05), r: [0.009, 0.009, 0.05], axes, hold: h, soft: 0.008, part: PART.HEAD }); // cheek bone
    clay.ball({ at: skull.at(0.037, s * 0.062, -0.047), r: [0.024, 0.024, 0.024], hold: h, soft: 0.012, part: PART.HEAD }); // root of the ear
    clay.ball({ at: skull.at(0.004, s * 0.042, -0.022), r: [0.022, 0.022, 0.022], hold: h, soft: 0.01, part: PART.HEAD }); // root of the horn
    clay.ball({ at: skull.at(0.378, s * 0.033, -0.022), r: [0.014, 0.014, 0.02], axes, hold: h, soft: 0.006, part: PART.HEAD }); // wing of the nose
    clay.dent({ at: skull.at(0.392, s * 0.031, -0.02), r: [0.017, 0.013, 0.02], axes, hold: h, depth: 0.006 }); // nostril
    clay.dent({ at: skull.at(0.148, s * 0.082, -0.031), r: [0.024, 0.017, 0.022], axes, hold: h, depth: 0.012 }); // eye socket
    clay.dent({ at: skull.at(0.29, s * 0.045, -0.055), r: [0.025, 0.03, 0.06], axes, hold: h, depth: 0.004 });
  });

  // --- shoulder and foreleg
  both((s) => {
    const n = s > 0 ? 'l' : 'r';
    const [scapula, humerus, radius, cannon, foot, elbow, knee] = ['scapula', 'humerus', 'radius', 'cannon', 'foot', 'elbow', 'knee'].map((b) => J[`${b}_${n}`]);
    const part = s > 0 ? PART.FRONT_L : PART.FRONT_R;
    const blade = vnorm([s * 0.2, -0.8, 0.5]);
    const out = vnorm([1, s * 0.25, 0]);
    const cross = [blade[1] * out[2] - blade[2] * out[1], blade[2] * out[0] - blade[0] * out[2], blade[0] * out[1] - blade[1] * out[0]];
    clay.ball({ at: [s * 0.112, 0.865, 0.335], r: [0.04, 0.17, 0.085], axes: [out, blade, cross], hold: [[scapula, 0.7], [J.chest, 0.3]], soft: 0.018 });
    clay.ball({ at: [s * 0.139, 0.715, 0.435], r: [0.042, 0.066, 0.055], hold: [[scapula, 0.5], [humerus, 0.5]], soft: 0.018 });
    clay.ball({ at: [s * 0.142, 0.735, 0.29], r: [0.045, 0.105, 0.085], hold: [[humerus, 0.75], [scapula, 0.25]], soft: 0.02 }); // triceps
    clay.ball({ at: [s * 0.14, 0.652, 0.232], r: [0.02, 0.03, 0.022], hold: [[elbow, 1]], soft: 0.016 }); // point of the elbow
    clay.loft([
      // height, x, z, half width, front, back, joints
      [0.74, 0.135, 0.345, 0.045, 0.06, 0.06, [[humerus, 1]]],
      [0.66, 0.14, 0.31, 0.046, 0.06, 0.058, [[humerus, 0.8], [elbow, 0.2]]],
      [0.61, 0.139, 0.292, 0.045, 0.06, 0.062, [[elbow, 1]]],
      [0.545, 0.135, 0.293, 0.038, 0.051, 0.05, [[radius, 0.9], [elbow, 0.1]]],
      [0.46, 0.129, 0.299, 0.03, 0.037, 0.037, [[radius, 1]]],
      [0.39, 0.124, 0.304, 0.0255, 0.0275, 0.03, [[radius, 0.75], [knee, 0.25]]],
      [0.345, 0.121, 0.308, 0.03, 0.03, 0.031, [[knee, 1]]],
      [0.31, 0.12, 0.307, 0.028, 0.027, 0.03, [[knee, 0.8], [cannon, 0.2]]],
      [0.27, 0.119, 0.304, 0.0215, 0.02, 0.026, [[cannon, 0.9], [knee, 0.1]]],
      [0.2, 0.118, 0.301, 0.0195, 0.018, 0.0245, [[cannon, 1]]],
      [0.15, 0.1175, 0.3, 0.021, 0.019, 0.025, [[cannon, 0.85], [foot, 0.15]]],
      [0.115, 0.117, 0.301, 0.027, 0.025, 0.029, [[cannon, 0.45], [foot, 0.55]]],
      [0.082, 0.117, 0.312, 0.025, 0.023, 0.025, [[foot, 1]]],
      [0.058, 0.117, 0.324, 0.029, 0.028, 0.026, [[foot, 1]]],
      [0.04, 0.117, 0.33, 0.029, 0.028, 0.026, [[foot, 1]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.012, step: 0.025, cap: [0.03, 0.006], part });
  });

  // Dewclaws behind the fetlocks.
  both((s) => {
    const n = s > 0 ? 'l' : 'r';
    for (const c of [1, -1]) {
      clay.ball({ at: [s * 0.117 + c * 0.013, 0.095, 0.277], r: [0.009, 0.012, 0.009], hold: [[J[`foot_${n}`], 1]], soft: 0.004, part: s > 0 ? PART.FRONT_L : PART.FRONT_R });
      clay.ball({ at: [s * 0.112 + c * 0.013, 0.097, -0.569], r: [0.009, 0.012, 0.009], hold: [[J[`toe_${n}`], 1]], soft: 0.004, part: s > 0 ? PART.HIND_L : PART.HIND_R });
    }
  });

  // --- rump and hind leg
  both((s) => {
    const n = s > 0 ? 'l' : 'r';
    const [femur, tibia, shank, toe, stifle, hock] = ['femur', 'tibia', 'shank', 'toe', 'stifle', 'hock'].map((b) => J[`${b}_${n}`]);
    const part = s > 0 ? PART.HIND_L : PART.HIND_R;
    const pelvis = [[J.pelvis, 1]];
    clay.ball({ at: [s * (0.143 + 0.007 * shape.bones), 0.978 + 0.007 * shape.bones, -0.305], r: [0.04, 0.036, 0.05], hold: pelvis, soft: 0.024 }); // hook bone
    clay.ball({ at: [s * 0.086, 0.9, -0.612], r: [0.036, 0.042, 0.04], hold: pelvis, soft: 0.022 }); // pin bone
    clay.ball({ at: [s * 0.118, 0.845, -0.45], r: [0.062, 0.15, 0.145], hold: [[J.pelvis, 0.45], [femur, 0.55]], soft: 0.022 }); // thigh
    clay.loft([
      [0.945, 0.15, -0.325, 0.038, 0.035, 0.05, [[J.pelvis, 0.9], [femur, 0.1]]], [0.82, 0.155, -0.31, 0.045, 0.055, 0.07, [[J.pelvis, 0.4], [femur, 0.6]]],
      [0.7, 0.158, -0.295, 0.046, 0.054, 0.07, [[femur, 1]]], [0.62, 0.155, -0.305, 0.043, 0.05, 0.065, [[stifle, 1]]], [0.55, 0.146, -0.36, 0.034, 0.035, 0.055, [[tibia, 1]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.022, step: 0.04, cap: [0.03, 0.03], part: PART.TRUNK });
    clay.loft([
      [0.885, 0.09, -0.59, 0.045, 0.06, 0.042, [[J.pelvis, 0.85], [femur, 0.15]]], [0.78, 0.112, -0.56, 0.05, 0.07, 0.052, [[J.pelvis, 0.35], [femur, 0.65]]],
      [0.68, 0.125, -0.53, 0.043, 0.07, 0.045, [[femur, 0.8], [stifle, 0.2]]], [0.59, 0.13, -0.505, 0.028, 0.06, 0.033, [[stifle, 0.4], [tibia, 0.6]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.022, step: 0.04, cap: [0.03, 0.03], part: PART.TRUNK });
    clay.loft([[-0.32, 0.145, 0.66, 0.02, 0.07, 0.045, femur], [-0.2, 0.146, 0.635, 0.02, 0.07, 0.045, femur], [-0.08, 0.13, 0.61, 0.018, 0.06, 0.035, J.loin]].map(([z, x, y, w, above, below, j]) => (
      { at: [s * x, y, z], w, up: above, down: below, hold: [[j, 0.6], [J.loin, 0.4]] })), { up: [0, 1, 0], soft: 0.024, step: 0.04, cap: [0.03, 0.04], part: PART.TRUNK }); // fold of the flank
    clay.loft([
      [0.66, 0.15, -0.32, 0.042, 0.048, 0.08, [[stifle, 0.6], [femur, 0.4]]],
      [0.6, 0.149, -0.335, 0.041, 0.05, 0.085, [[stifle, 1]]],
      [0.545, 0.142, -0.39, 0.036, 0.046, 0.075, [[tibia, 0.9], [stifle, 0.1]]],
      [0.49, 0.132, -0.455, 0.0285, 0.036, 0.055, [[tibia, 1]]],
      [0.45, 0.122, -0.512, 0.0245, 0.031, 0.038, [[tibia, 0.75], [hock, 0.25]]],
      [0.415, 0.115, -0.55, 0.029, 0.034, 0.038, [[hock, 1]]],
      [0.37, 0.114, -0.56, 0.026, 0.03, 0.035, [[hock, 0.6], [shank, 0.4]]],
      [0.32, 0.113, -0.559, 0.0205, 0.024, 0.029, [[shank, 1]]],
      [0.22, 0.112, -0.553, 0.019, 0.02, 0.0245, [[shank, 1]]],
      [0.155, 0.112, -0.55, 0.021, 0.02, 0.025, [[shank, 0.85], [toe, 0.15]]],
      [0.118, 0.112, -0.547, 0.0265, 0.025, 0.029, [[shank, 0.45], [toe, 0.55]]],
      [0.083, 0.112, -0.534, 0.0245, 0.023, 0.025, [[toe, 1]]],
      [0.058, 0.112, -0.522, 0.0285, 0.028, 0.026, [[toe, 1]]],
      [0.04, 0.112, -0.516, 0.0285, 0.028, 0.026, [[toe, 1]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0.35, 1], soft: 0.012, step: 0.025, cap: [0.03, 0.006], part });
    clay.loft([
      [0.68, 0.132, -0.49, 0.034, 0.09, 0.05, [[femur, 0.5], [stifle, 0.5]]], [0.59, 0.13, -0.515, 0.027, 0.085, 0.035, [[tibia, 0.6], [stifle, 0.4]]], [0.52, 0.122, -0.555, 0.0165, 0.07, 0.018, [[tibia, 1]]],
      [0.46, 0.115, -0.594, 0.0145, 0.03, 0.014, [[hock, 1]]], [0.425, 0.114, -0.598, 0.017, 0.022, 0.012, [[hock, 0.7], [shank, 0.3]]],
    ].map(([y, x, z, w, front, back, hold]) => ({ at: [s * x, y, z], w, up: front, down: back, hold })), { up: [0, 0, 1], soft: 0.012, step: 0.03, cap: [0.03, 0.012], part }); // Achilles tendon and heel bone
  });
  clay.ball({ at: [0, 1.028, -0.42], r: [0.045, 0.034, 0.15], hold: [[J.pelvis, 1]], soft: 0.02 }); // sacrum
  clay.ball({ at: [0, 0.99, -0.585], r: [0.034, 0.032, 0.055], hold: [[J.pelvis, 1]], soft: 0.016 }); // root of the tail

  // --- hump, and what tells cow from bull
  clay.ball({ at: [0, 1.02 + (shape.hump[1] - 0.085) * 0.75, 0.335 - (shape.hump[2] - 0.11) * 0.6], r: shape.hump, hold: [[J.hump, 0.7], [J.chest, 0.3]], soft: 0.022 });
  if (kind === 'cow') clay.ball({ at: [0, 0.572, -0.35], r: [0.085, 0.062, 0.1], hold: [[J.udder, 0.7], [J.pelvis, 0.3]], soft: 0.022, part: PART.UDDER });
  if (kind === 'bull') {
    // Neck and shoulders of a grown male.
    clay.ball({ at: [0, 1.0, 0.56], r: [0.062, 0.075, 0.17], axes: [[1, 0, 0], vnorm([0, 0.87, -0.5]), vnorm([0, 0.5, 0.87])], hold: [[J.neck_low, 0.7], [J.chest, 0.3]], soft: 0.03, part: PART.NECK });
    both((s) => clay.ball({ at: [s * 0.06, 0.9, 0.5], r: [0.05, 0.12, 0.13], hold: [[J.neck_low, 0.6], [J.chest, 0.4]], soft: 0.03, part: PART.NECK }));
    // Fold of skin at the navel, and the testicles.
    clay.loft([[-0.27, 0.53, 0.012], [-0.17, 0.5, 0.034], [-0.08, 0.485, 0.05], [0.01, 0.5, 0.03]].map(([z, y, down]) => ({ at: [0, y, z], w: 0.016, up: 0.03, down, hold: [[J.belly, 0.6], [J.loin, 0.4]] })),
      { up: [0, 1, 0], soft: 0.02, step: 0.04, cap: [0.02, 0.02], part: PART.TRUNK });
    clay.ball({ at: [0, 0.6, -0.475], r: [0.045, 0.075, 0.04], hold: [[J.udder, 0.7], [J.pelvis, 0.3]], soft: 0.018, part: PART.UDDER });
  }

  // --- what shows of a lean animal
  both((s) => {
    clay.dent({ at: [s * 0.2, 0.93, -0.165], r: [0.13, 0.11, 0.125], hold: [[J.loin, 0.6], [J.pelvis, 0.4]], depth: 0.024 * shape.bones }); // hollow of the flank
    clay.dent({ at: [s * 0.2, 0.79, 0.165], r: [0.09, 0.2, 0.085], hold: [[J.chest, 1]], depth: 0.012 }); // behind the shoulder
    clay.dent({ at: [s * 0.13, 1.0, -0.46], r: [0.09, 0.09, 0.13], hold: [[J.pelvis, 1]], depth: 0.012 * shape.bones }); // between hook and pin
  });
  return finish({ kind, rig, clay: clay.clay, skull, shape });
}

/** Colours of a palette. FIXED is white, as for people. */
const SLOT = Object.freeze({ COAT: 0, PATCH: 1, POINTS: 2, MUZZLE: 3, HORN: 4, HOOF: 5, BARE: 6, FIXED: 7 });
const LABEL = Object.freeze({ COAT: 0, MUZZLE: 1, PATCH: 2, BARE: 3 });

/** Horns from the root, to the left side, metres. */
const HORN = {
  cow: [[0, 0, 0], [0.036, 0.012, -0.004], [0.06, 0.038, -0.002], [0.066, 0.072, 0.007], [0.056, 0.1, 0.016]],
  bull: [[0, 0, 0], [0.055, 0.014, -0.004], [0.095, 0.05, 0.004], [0.105, 0.108, 0.018], [0.085, 0.162, 0.034]],
};
/** The tail of the cow: height and z. */
const TAIL = [[0.985, -0.575], [0.968, -0.645], [0.86, -0.672], [0.7, -0.676], [0.55, -0.676], [0.4, -0.676], [0.26, -0.676], [0.13, -0.672]];

/** Everything about the beast that is not its shape: colours, texture coordinates, pieces lofted by themselves. */
function finish({ kind, rig, clay, skull, shape }) {
  const { fit } = shape;
  const J = JOINT;
  const head = [[J.head, 1]];
  const male = kind === 'bull';
  const form = clay.pose();
  const legs = [[PART.FRONT_L, 0.12, 0.3], [PART.FRONT_R, -0.12, 0.3], [PART.HIND_L, 0.115, -0.55], [PART.HIND_R, -0.115, -0.55]];
  const zones = [
    { label: LABEL.PATCH, inside: (place) => {
      const p = fit.back(place);
      const [x, y, z] = p;
      if (y < 0.5) return -0.1;
      // Big blotches: neck and shoulder of the left side, back and right flank, rump, one side of the face.
      const fray = 0.04 * blot(p, 0.13, 21) + 0.014 * blot(p, 0.05, 22);
      const shoulder = 0.24 - Math.hypot((x - 0.12) * 0.75, (y - 0.93) * 0.8, z - 0.42);
      const back = 0.27 - Math.hypot((x + 0.13) * 0.8, y - 0.93, (z + 0.12) * 0.85);
      const rump = 0.17 - Math.hypot((x - 0.1) * 0.8, y - 0.9, z + 0.52);
      const [s, hx, d] = skull.of(place);
      const face = z > 0.72 && s > -0.05 ? 0.105 - Math.hypot((hx - 0.06) * 0.9, (d + 0.05) * 0.7, (s - 0.12) * 0.75) : -1;
      return Math.max(shoulder, back, rump, face) + fray;
    } },
    { label: LABEL.MUZZLE, inside: (p) => { const [s, x, d] = skull.of(p); return s < 0.3 || p[2] < skull.at(0.2, 0, 0)[2] ? -0.05 : s - 0.357 - 0.4 * Math.max(0, Math.abs(x) - 0.02) - (d < -0.062 ? 0.012 : 0) + 0.004 * blot(p, 0.02, 3); } },
    { label: LABEL.BARE, inside: (place) => bare(fit.back(place)) },
  ];
  const bare = (p) => (kind !== 'cow' ? -0.05 : (Math.abs(p[2] + 0.35) > 0.2 || p[1] > 0.7 ? -0.05 : 0.075 - Math.hypot(p[0] * 0.85, (p[1] - 0.55) * 0.9, (p[2] + 0.36) * 0.75)));
  const looks = [{ material: 'hair', slot: SLOT.COAT }, { material: 'skin', slot: SLOT.MUZZLE }, { material: 'hair', slot: SLOT.PATCH }, { material: 'skin', slot: SLOT.BARE }];

  const shade = (place, n, part, label) => {
    const p = fit.back(place);
    if (label === LABEL.MUZZLE) return new Array(3).fill(0.82 + 0.12 * blot(p, 0.015, 5));
    if (label === LABEL.BARE) return [0.9, 0.86, 0.84].map((v) => v + 0.05 * blot(p, 0.03, 6));
    const [x, y, z] = p;
    let k = 0.93 + 0.05 * blot(p, 0.17, 1) + 0.035 * blot(p, 0.06, 2);
    // Greyer over neck, hump and shoulders and on the thighs, paler on belly and inner sides.
    const cape = spot(p, [0, 1.0, 0.5], [0.4, 0.34, 0.36]);
    k -= (male ? 0.62 : 0.15) * cape + 0.08 * spot([Math.abs(x), y, z], [0.2, 0.75, -0.45], [0.2, 0.3, 0.3]);
    if (n[1] < -0.3) k += 0.05;
    // Hollows and folds hold dust; legs, belly and the thighs on which the beast lies are soiled.
    const lain = 0.55 * spot([Math.abs(x), y, z], [0.18, 0.66, -0.5], [0.14, 0.2, 0.2]) * (0.5 + 0.8 * blot(p, 0.07, 7));
    const soil = Math.min(1, smoothstep(0.66, 0.1, y) * (0.6 + 0.5 * blot(p, 0.09, 4)) + Math.max(0, lain));
    // Worn hair over the knees and hocks.
    const worn = legs.reduce((s, [, lx, lz]) => s + spot(p, [lx, lz > 0 ? 0.335 : 0.44, lz > 0 ? 0.335 : -0.6], [0.06, 0.055, 0.05]), 0);
    k -= 0.35 * Math.min(1, worn);
    let [r, g, b] = [k * (1 - 0.16 * soil), k * (1 - 0.23 * soil), k * (1 - 0.35 * soil)];
    if (part === PART.HEAD || part === PART.JAW) {
      const [s, x, d] = skull.of(place);
      // Dark round the eyes, pale behind the muzzle.
      const eye = spot([s, Math.abs(x), d], [0.148, 0.074, -0.031], [0.05, 0.04, 0.034]);
      const pale = smoothstep(0.29, 0.335, s);
      const dusk = 0.1 * smoothstep(0.03, 0.1, s) * (1 - pale) * smoothstep(-0.05, -0.01, d);
      const f = (1 - 0.55 * eye) * (1 - dusk) * (1 + 0.1 * pale);
      [r, g, b] = [r * f, g * f, b * f * (1 - 0.05 * eye)];
    }
    return [r, g, b];
  };

  const TAU = 2 * Math.PI;
  const strands = (place, part) => {
    const [x, y, z] = fit.back(place);
    const fine = 6; // the coat is short: strands closer together than on a head of hair
    if (part === PART.HEAD || part === PART.JAW) {
      const [s, hx, d] = skull.of(place);
      return [Math.atan2(hx, d + 0.055) * 0.06 * fine, s * fine, TAU * 0.06 * fine];
    }
    if (part === PART.NECK || part === PART.DEWLAP) {
      const [along, up] = [y * 0.5 + z * 0.866, y * 0.866 - z * 0.5];
      return [Math.atan2(x, up - 0.53) * 0.12 * fine, -along * fine, TAU * 0.12 * fine];
    }
    const leg = legs.find(([l]) => l === part);
    if (leg) {
      const [, lx, lz] = leg;
      const cz = lz > 0 ? lz : lerp(lz, -0.36, smoothstep(0.42, 0.6, y));
      return [Math.atan2(x - lx, z - cz) * 0.036 * fine, -y * fine, TAU * 0.036 * fine];
    }
    return [Math.atan2(x, y - 0.78) * 0.22 * fine, -z * fine, TAU * 0.22 * fine];
  };

  const ear = share(kind, 'ear');
  const pieces = (mb, lod) => {
    both((s) => {
      const n = s > 0 ? 'l' : 'r';
      addEar(mb, {
        root: skull.at(0.042, s * 0.074, -0.05), along: [s * 0.93, -0.22, -0.24], open: [s * 0.12, -0.3, 0.95], length: MEASURES[kind].ear, droop: 0.035 * ear,
        width: [[0, 0.02], [0.14, 0.027], [0.35, 0.041], [0.55, 0.043], [0.75, 0.033], [0.9, 0.018], [1, 0.002]].map(([t, w]) => [t, w * ear]),
        roll: [[0, 2.5], [0.15, 1.7], [0.4, 1.05], [0.75, 0.7], [1, 0.5]],
        outer: ['hair', SLOT.COAT, (t) => 0.86 - 0.12 * t], inner: ['skin', SLOT.BARE, (t, c) => (0.78 + 0.22 * t) * (1 - 0.18 * (1 - c * c))], hold: [[J[`ear_${n}`], 1]],
      }, lod);
      const root = skull.at(0.0, s * 0.04, -0.022);
      if (shape.horn) addHorn(mb, { path: HORN[kind].map(([x, y, z]) => vadd(root, [s * x, y, z])), radius: kind === 'bull' ? 0.0245 : 0.0175, material: 'goods', slot: SLOT.HORN, hold: head }, lod);
      // Eyes look sideways and a little forwards.
      const out = vnorm(vadd(vadd([s * 0.93, 0, 0], vscale(skull.up, 0.3)), vscale(skull.along, 0.14)));
      const middle = skull.at(0.147, s * 0.07, -0.031);
      const eyeAt = (px, py, lift) => vmad(onto(form, vmad(vmad(middle, skull.along, px), skull.up, py), out, 0.04), out, lift);
      addEye(mb, { at: eyeAt, long: 0.0185 * shape.eye, high: 0.0125 * shape.eye, slant: -0.25, bulge: 0.0085 * shape.eye, hold: head, skin: ['skin', SLOT.MUZZLE, 0.95], ball: ['goods', SLOT.FIXED], iris: [0.075, 0.045, 0.03] }, lod);
      if (lod === 0) {
        const side = vnorm([s, 0, 0.0]);
        const lay = (q, lift = 0.0022) => vmad(onto(form, q, side, 0.05), side, lift);
        // Nostril: a dark comma.
        const comma = [[0.383, -0.012], [0.391, -0.02], [0.386, -0.031], [0.374, -0.034], [0.37, -0.026], [0.375, -0.017]];
        const lookOut = vnorm(vadd([s * 0.75, 0, 0], skull.along));
        const drawn = comma.map(([a, d]) => vmad(onto(form, skull.at(a, s * 0.028, d), lookOut, 0.03), lookOut, 0.0045));
        const mid = [0, 1, 2].map((d) => drawn.reduce((t, q) => t + q[d], 0) / drawn.length);
        addStain(mb, [drawn, drawn.map(() => mid)], { material: 'skin', slot: SLOT.FIXED, shade: [0.035, 0.028, 0.026], hold: head, outside: () => lookOut });
        // Line of the mouth.
        const mouth = [[0.4, -0.058], [0.375, -0.062], [0.345, -0.0645], [0.315, -0.066], [0.285, -0.065]];
        addStain(mb, [0.0022, -0.0022].map((w) => mouth.map(([a, d], i) => lay(skull.at(a, s * 0.03, d + w * (1 - i / 5))))), { material: 'skin', slot: SLOT.FIXED, shade: [0.07, 0.055, 0.05], hold: head, outside: () => side });
      }
      for (const [bone, x, z, joint] of [['foot', 0.117, 0.335, 0.3], ['toe', 0.112, -0.512, -0.548]]) {
        const [hx, , hz] = fit.at([s * x, 0, joint]);
        addHoof(mb, { x: hx, z: hz + (z - joint) * fit.thick, side: s, top: 0.06 * fit.leg, wide: 0.036 * fit.thick, long: 0.092 * fit.thick, hold: [[J[`${bone}_${n}`], 1]], material: 'goods', slot: SLOT.HOOF }, lod);
      }
      if (lod === 0 && kind === 'cow') for (const z of [-0.4, -0.315]) teat(mb, form, [s * 0.036, 0.53, z], [[J.udder, 1]]);
    });
    // Everything that hangs down is drawn from the root of the tail: its length is measured, not where it ends above the ground.
    const top = fit.at([0, 0.985, -0.575]);
    const hang = share(kind, 'tail');
    addTail(mb, {
      path: TAIL.map(([y, z]) => [0, top[1] + (y - 0.985) * hang, top[2] + (z + 0.575) * Math.min(1, hang * 1.2)]),
      sizes: [[0, 0.03, 0.026], [0.1, 0.021, 0.019], [0.3, 0.014, 0.013], [0.62, 0.0095, 0.009], [0.7, 0.013, 0.013], [0.82, 0.028, 0.026], [0.93, 0.022, 0.02], [1, 0.004, 0.004]].map(([t, w, d]) => [t, w * fit.thick, d * fit.thick]),
      tuft: 0.64, hold: tailHold,
      hair: ['hair', SLOT.COAT, (t) => 0.86 - 0.08 * t], brush: ['hair', SLOT.POINTS, (t, k) => 0.85 + 0.15 * Math.sin(k * 2.9 + t * 7)],
    }, lod);
  };
  const fitLeg = ([x, y, z, r]) => [...fit.at([x, y, z]), r];
  const coarse = [
    { columns: 4, ends: true, stations: [
      { at: [0, 0.86, -0.6] }, { at: [0, 0.79, -0.32] }, { at: [0, 0.8, 0.33] }, { at: [0, 0.96, 0.6], along: [0, 0.45, 0.9], size: [0.13, 0.062, 0.2, 0.062].map((v, i) => v * fit.trunk[i % 2 ? 0 : 1]) },
      { at: null, along: [0, 0.1, 1], up: [0, 1, 0], size: [0.075, 0.068, 0.105, 0.068].map((v, i) => v * fit.head[i % 2 ? 0 : 2]) }, { at: null, along: skull.along, up: skull.up, size: [0.03, 0.045, 0.04, 0.045].map((v, i) => v * fit.head[i % 2 ? 0 : 2]) },
    ].map((q, i) => ({ ...q, at: q.at ? fit.at(q.at) : i === 4 ? skull.at(0.055, 0, -0.05) : skull.at(0.385, 0, -0.04) })) },
    ...[1, -1].flatMap((s) => [
      legOf(s, [[0.13, 0.78, 0.31, 0.075 * fit.trunk[2]], [0.117, 0, 0.325, 0.036 * fit.thick]].map(fitLeg)),
      legOf(s, [[0.125, 0.78, -0.42, 0.13 * fit.trunk[2]], [0.1145, 0.42, -0.565, 0.04 * fit.thick], [0.112, 0, -0.52, 0.036 * fit.thick]].map(fitLeg)),
    ]),
  ];
  return {
    kind, rig, clay, skull, zones, looks, shade, strands, pieces, coarse, fit, size: shape.size, bow: kind === 'calf' ? 1 : 0, cell: shape.cell, budget: shape.budget,
    lens: { joint: 'head', at: skull.at(0.2, 0, -0.05), strength: 1.7, inner: 0.24 * fit.head[1], outer: 0.75 * fit.head[1] },
    weights: { [PART.TRUNK]: 1, [PART.NECK]: 1.5, [PART.HEAD]: 14, [PART.JAW]: 9, [PART.DEWLAP]: 2, [PART.UDDER]: 1.5, [PART.FRONT_L]: 7, [PART.FRONT_R]: 7, [PART.HIND_L]: 6, [PART.HIND_R]: 6 },
  };
}

/** Joints of the tail at a share of its length. */
function tailHold(t) {
  const at = 0.04 + t * 5;
  const k = Math.min(4, Math.floor(at));
  const f = smoothstep(0.5, 1, at - k);
  const joint = (i) => JOINT[`tail_${Math.max(1, Math.min(5, i))}`];
  if (t < 0.02) return [[JOINT.pelvis, 1]];
  return [[joint(k + 1), 1 - f], [joint(k + 2), f]];
}

function teat(mb, form, at, hold) {
  const top = onto(form, at, [0, -1, 0], 0.08);
  const ring = (y, r) => Array.from({ length: 5 }, (_, k) => [top[0] + Math.sin((k * 2 * Math.PI) / 5) * r, y, top[2] + Math.cos((k * 2 * Math.PI) / 5) * r]);
  mb.grid([ring(top[1] + 0.012, 0.013), ring(top[1] - 0.022, 0.0095), ring(top[1] - 0.034, 0.003)], { material: 'skin', slot: SLOT.BARE, weights: hold, closed: true, shade: (i) => 0.85 - 0.12 * i, ao: 0.7 });
}

/** Coats: name, shares among cows, bulls and calves, base colour, colour of tail tuft and brows; patches, where there are any. Shares modelled. */
const COATS = [
  ['white', { cow: 40, bull: 46, calf: 14 }, 0xc5beb2, 0x57514b],
  ['grey', { cow: 14, bull: 26, calf: 20 }, 0x99948d, 0x3b3734],
  ['fawn', { cow: 11, bull: 6, calf: 34 }, 0x947b61, 0x4a382c],
  ['red-brown', { cow: 13, bull: 9, calf: 18 }, 0x674737, 0x3a2820],
  ['dark brown', { cow: 6, bull: 5, calf: 5 }, 0x48362b, 0x221c19],
  ['black', { cow: 5, bull: 6, calf: 3 }, 0x302b28, 0x1c1a19],
  ['white with brown', { cow: 5, bull: 1, calf: 4 }, 0xc5beb2, 0x4a382c, 0x674737],
  ['white with black', { cow: 4, bull: 1, calf: 1 }, 0xc1bab0, 0x2a2624, 0x2f2a28],
  ['brown with white', { cow: 2, bull: 0, calf: 1 }, 0x674737, 0xb9b1a5, 0xc1b9ac],
];

/** @param {string} kind @param {number} look @returns {number[]} eight colours 0xRRGGBB */
export function cattlePalette(kind, look) {
  const rng = new Rng('animals/cattle', kind, look);
  const [name, , base, points, patch] = rng.weighted(COATS.map((c) => [c, c[1][kind]]));
  const f = rng.range(0.92, 1.06);
  const pink = name.startsWith('white') ? 0xc09a88 : 0x9c7d6f;
  return [tone(base, f), tone(patch ?? base, f), tone(points, rng.range(0.85, 1.15)), 0x4a4442, tone(0x6b6152, rng.range(0.7, 1.1)), 0x4a4239, pink, 0xffffff];
}
