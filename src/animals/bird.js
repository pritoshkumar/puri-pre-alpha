// House crow and rock pigeon: sizes, shapes and colours, each as two figures, one that stands with folded wings and one that flies.
//
// They are small and simple: a body lofted in one piece from the rump to the forehead, with bill, wings, tail, legs and eyes laid on. Sizes follow published
// measurements (wing, tail, bill, tarsus, length, span), see docs/references/animals.md, sections 6 and 7; the shape between them is modelled.
//
// Both figures of a bird have their middle at the same height above the same point between the feet, so that one can take the place of the other.

import { SkinnedMeshBuilder } from '../people/skinned_mesh.js';
import { Rng } from '../shared/rng.js';
import { BONE, BirdRig } from './bird_rig.js';
import { tone } from './coats.js';

const FEATHERS = 'hair';
const HORN = 'goods';
const DEG = Math.PI / 180;

/** Colours of a crow and of a pigeon by letter: slot of the palette, brightness. In both, slot 5 is for legs and 7 is white. */
const INK = {
  crow: { K: [0, 1], k: [0, 0.8], G: [1, 1], g: [1, 0.84], d: [2, 1], D: [2, 0.8], W: [3, 1], w: [3, 0.86] },
  pigeon: { H: [0, 1], h: [0, 0.88], E: [2, 1], P: [3, 1], M: [1, 1], m: [1, 0.88], n: [1, 0.76], B: [4, 1], R: [6, 1], r: [6, 0.84] },
};

/**
 * Rows of a body from the rump to the forehead: z and y of the middle, half width, how far it reaches up and down from there, degrees by which it rises
 * towards the head, colours from the back round to the belly, and the joints it hangs on.
 * Wings, standing: z; then y and x of the upper edge, of the bulge and of the lower edge; colours. Flying: x, z of the front edge, z of the rear edge, y.
 */
const CROW = {
  high: 0.125,
  standing: {
    places: { body: [0, 0.1, -0.005], neck: [0, 0.16, 0.042], head: [0, 0.212, 0.073], tail: [0, 0.097, -0.084], fan: [0.008, 0.095, -0.09], arm: [0.034, 0.152, 0.034], hand: [0.03, 0.12, -0.06], thigh: [0.024, 0.09, 0.006], shank: [0.024, 0.044, -0.017], foot: [0.024, 0.006, 0.004] },
    rows: [
      [-0.098, 0.09, 0.013, 0.007, 0.008, 24, 'Kkddd', 'tail'],
      [-0.077, 0.099, 0.025, 0.018, 0.022, 26, 'KKddd', 'rump'],
      [-0.047, 0.113, 0.039, 0.031, 0.035, 27, 'KKddD', 'body'],
      [-0.013, 0.129, 0.0455, 0.04, 0.043, 30, 'KKddD', 'body'],
      [0.021, 0.147, 0.044, 0.039, 0.044, 35, 'KKGgg', 'body'],
      [0.049, 0.169, 0.0375, 0.0355, 0.0375, 48, 'GGGGg', 'low'],
      [0.063, 0.191, 0.031, 0.0305, 0.031, 58, 'GGGGK', 'neck'],
      [0.073, 0.2125, 0.027, 0.028, 0.0265, 42, 'GGGKK', 'high'],
      [0.087, 0.2265, 0.0245, 0.0245, 0.023, 10, 'KKKKK', 'head'],
      [0.104, 0.2245, 0.0175, 0.0185, 0.0175, -4, 'KKKKK', 'head'],
      [0.1125, 0.2215, 0.0088, 0.0112, 0.009, -8, 'KKKKK', 'head'],
    ],
    bill: [[0.108, 0.2215, 0.0082, 0.0118, 0.0084], [0.133, 0.2185, 0.006, 0.0094, 0.0058], [0.154, 0.2085, 0.0006, 0.001, 0.001]],
    eye: [0.0915, 0.231, 0.0238, 0.0034],
    wing: [
      [0.052, 0.171, 0.03, 0.152, 0.0405, 0.132, 0.0365, 'WWW'],
      [0.024, 0.183, 0.017, 0.15, 0.05, 0.111, 0.0415, 'WWW'],
      [-0.022, 0.17, 0, 0.13, 0.0505, 0.093, 0.0385, 'WWw'],
      [-0.072, 0.134, 0, 0.104, 0.039, 0.079, 0.0265, 'WWw'],
      [-0.128, 0.095, 0, 0.081, 0.025, 0.066, 0.018, 'WWw'],
      [-0.194, 0.061, 0, 0.056, 0.0125, 0.051, 0.011, 'WWw'],
    ],
    tail: { z: [-0.084, -0.16, -0.238], y: [0.103, 0.07, 0.038], half: [0.017, 0.022, 0.026], thick: 0.007, ink: 'W', band: null },
    leg: { rows: [[0.103, 0.0165, 0.02], [0.044, 0.0044, 0.0048], [0.005, 0.0034, 0.0034]], ink: 'd', toe: 0.036, back: 0.024 },
  },
  flying: {
    places: { body: [0, 0.125, 0.005], neck: [0, 0.128, 0.055], head: [0, 0.128, 0.096], tail: [0, 0.128, -0.088], fan: [0.01, 0.128, -0.094], arm: [0.03, 0.142, 0.045], hand: [0.165, 0.144, 0.05], thigh: [0.02, 0.107, -0.044], shank: [0.018, 0.106, -0.062], foot: [0.014, 0.115, -0.104] },
    rows: [
      [-0.1, 0.127, 0.015, 0.0075, 0.008, 0, 'KkddD', 'tail'],
      [-0.072, 0.126, 0.028, 0.018, 0.022, 0, 'KKddD', 'rump'],
      [-0.036, 0.125, 0.04, 0.028, 0.036, 0, 'KKddD', 'body'],
      [0.004, 0.125, 0.045, 0.034, 0.043, 0, 'KKddD', 'body'],
      [0.042, 0.126, 0.041, 0.033, 0.039, 0, 'KKGgg', 'body'],
      [0.077, 0.1275, 0.0295, 0.0275, 0.0285, 0, 'GGGGK', 'neck'],
      [0.106, 0.128, 0.024, 0.0235, 0.0225, 0, 'KKKKK', 'head'],
      [0.124, 0.127, 0.0088, 0.0112, 0.009, 0, 'KKKKK', 'head'],
    ],
    bill: [[0.12, 0.127, 0.0082, 0.0118, 0.0084], [0.146, 0.1255, 0.006, 0.0094, 0.0058], [0.166, 0.118, 0.0006, 0.001, 0.001]],
    eye: [0.1075, 0.1325, 0.0235, 0.0034],
    wing: [[0.026, 0.07, -0.078, 0.142], [0.085, 0.084, -0.088, 0.146], [0.165, 0.1, -0.082, 0.146], [0.236, 0.092, -0.068, 0.144]],
    fingers: [[0.335, 0.08], [0.384, 0.05], [0.4, 0.012], [0.388, -0.03], [0.352, -0.064]],
    tail: { z: [-0.092, -0.16, -0.244], y: [0.13, 0.13, 0.13], half: [0.014, 0.025, 0.037], thick: 0.004, ink: 'W', band: null },
    leg: { rows: [[0.112, 0.013, 0.014], [0.106, 0.0045, 0.0045], [0.115, 0.0034, 0.0034]], ink: 'd', toe: 0.036, back: 0.024 },
  },
};

const PIGEON = {
  high: 0.112,
  standing: {
    places: { body: [0, 0.086, 0], neck: [0, 0.146, 0.044], head: [0, 0.201, 0.062], tail: [0, 0.086, -0.068], fan: [0.008, 0.084, -0.074], arm: [0.038, 0.136, 0.03], hand: [0.03, 0.11, -0.05], thigh: [0.024, 0.074, 0.006], shank: [0.024, 0.031, -0.011], foot: [0.024, 0.005, 0.005] },
    rows: [
      [-0.086, 0.079, 0.015, 0.007, 0.009, 20, 'mmmmm', 'tail'],
      [-0.064, 0.086, 0.029, 0.021, 0.022, 22, 'Rrmmm', 'rump'],
      [-0.034, 0.099, 0.045, 0.036, 0.036, 26, 'RMmmm', 'body'],
      [0.002, 0.115, 0.053, 0.044, 0.047, 31, 'MMMmm', 'body'],
      [0.033, 0.133, 0.0505, 0.041, 0.049, 40, 'MMhhh', 'body'],
      [0.051, 0.156, 0.0385, 0.032, 0.0375, 60, 'hPPPP', 'low'],
      [0.0585, 0.19, 0.0215, 0.0205, 0.0215, 68, 'EEEEP', 'neck'],
      [0.069, 0.2145, 0.0162, 0.0165, 0.0155, 18, 'HHHHH', 'head'],
      [0.0815, 0.215, 0.0122, 0.0125, 0.0122, -4, 'HHHHH', 'head'],
      [0.0895, 0.2125, 0.0055, 0.0055, 0.006, -8, 'HHHHH', 'head'],
    ],
    bill: [[0.0865, 0.2125, 0.0046, 0.0052, 0.0044], [0.0975, 0.2115, 0.0028, 0.0034, 0.0026], [0.1085, 0.207, 0.0005, 0.0008, 0.0008]],
    eye: [0.0735, 0.2175, 0.0163, 0.0034],
    wing: [
      [0.054, 0.143, 0.036, 0.133, 0.0445, 0.124, 0.04, 'MMm'],
      [0.03, 0.168, 0.024, 0.13, 0.055, 0.093, 0.045, 'MMm'],
      [-0.014, 0.157, 0, 0.113, 0.0575, 0.0755, 0.0425, 'MMm'],
      [-0.034, 0.144, 0, 0.104, 0.054, 0.072, 0.038, 'MMm'],
      [-0.034, 0.144, 0, 0.104, 0.054, 0.072, 0.038, 'BBB'],
      [-0.048, 0.1345, 0, 0.098, 0.0505, 0.07, 0.0345, 'BBB'],
      [-0.048, 0.1345, 0, 0.098, 0.0505, 0.07, 0.0345, 'MMM'],
      [-0.067, 0.12, 0, 0.0895, 0.045, 0.067, 0.0295, 'MMM'],
      [-0.067, 0.12, 0, 0.0895, 0.045, 0.067, 0.0295, 'BBB'],
      [-0.085, 0.106, 0, 0.082, 0.039, 0.064, 0.025, 'BBB'],
      [-0.085, 0.106, 0, 0.082, 0.039, 0.064, 0.025, 'MnB'],
      [-0.157, 0.059, 0, 0.055, 0.0125, 0.0515, 0.011, 'BBB'],
    ],
    tail: { z: [-0.07, -0.148, -0.18], y: [0.09, 0.057, 0.0455], half: [0.02, 0.026, 0.0275], thick: 0.007, ink: 'm', band: 'B' },
    leg: { rows: [[0.084, 0.018, 0.022], [0.031, 0.004, 0.0045], [0.0045, 0.003, 0.003]], ink: 'm', toe: 0.029, back: 0.014 },
  },
  flying: {
    places: { body: [0, 0.112, 0.008], neck: [0, 0.115, 0.058], head: [0, 0.117, 0.094], tail: [0, 0.114, -0.076], fan: [0.01, 0.114, -0.082], arm: [0.032, 0.13, 0.04], hand: [0.142, 0.132, 0.045], thigh: [0.018, 0.094, -0.038], shank: [0.017, 0.092, -0.053], foot: [0.013, 0.1, -0.084] },
    rows: [
      [-0.09, 0.113, 0.015, 0.0075, 0.008, 0, 'mmmmm', 'tail'],
      [-0.062, 0.112, 0.03, 0.019, 0.022, 0, 'Rrmmm', 'rump'],
      [-0.028, 0.112, 0.044, 0.03, 0.036, 0, 'RMmmm', 'body'],
      [0.01, 0.112, 0.0505, 0.036, 0.045, 0, 'MMmmm', 'body'],
      [0.045, 0.114, 0.0445, 0.034, 0.042, 0, 'MMhhh', 'body'],
      [0.079, 0.1165, 0.0255, 0.0225, 0.0255, 0, 'EEEPP', 'neck'],
      [0.106, 0.118, 0.0165, 0.0168, 0.016, 0, 'HHHHH', 'head'],
      [0.123, 0.117, 0.0055, 0.0055, 0.006, 0, 'HHHHH', 'head'],
    ],
    bill: [[0.12, 0.117, 0.0046, 0.0052, 0.0044], [0.131, 0.116, 0.0028, 0.0034, 0.0026], [0.142, 0.112, 0.0005, 0.0008, 0.0008]],
    eye: [0.1115, 0.1215, 0.0158, 0.0034],
    wing: [[0.028, 0.06, -0.056, 0.13], [0.08, 0.071, -0.06, 0.134], [0.145, 0.088, -0.05, 0.134], [0.225, 0.068, -0.043, 0.132], [0.288, 0.03, -0.043, 0.13], [0.328, -0.018, -0.036, 0.128]],
    fingers: null,
    tail: { z: [-0.082, -0.152, -0.186], y: [0.116, 0.116, 0.116], half: [0.014, 0.027, 0.032], thick: 0.004, ink: 'm', band: 'B' },
    leg: { rows: [[0.096, 0.012, 0.013], [0.092, 0.004, 0.004], [0.1, 0.003, 0.003]], ink: 'm', toe: 0.029, back: 0.014 },
  },
};
const BIRDS = { crow: CROW, pigeon: PIGEON };

/** Where rows of a body hang. */
const HOLD = {
  tail: [['tail', 0.8], ['body', 0.2]], rump: [['body', 0.8], ['tail', 0.2]], body: [['body', 1]],
  low: [['body', 0.45], ['neck', 0.55]], neck: [['neck', 1]], high: [['neck', 0.4], ['head', 0.6]], head: [['head', 1]],
};
const on = (list) => list.map(([name, w]) => [BONE[name], w]);
const HOLDS = Object.fromEntries(Object.entries(HOLD).map(([name, list]) => [name, on(list)]));

/** @param {'crow' | 'pigeon'} kind @param {boolean} flying */
export function bird(kind, flying) {
  const shape = BIRDS[kind][flying ? 'flying' : 'standing'];
  return { kind, flying, shape, high: BIRDS[kind].high, rig: new BirdRig(shape.places) };
}

/** Triangles at most, by level of detail. */
export const BIRD_TRIANGLES = Object.freeze([250, 120, 48, 16]);

/** What is left at each level: rows of the body, as shares of all of them, points round it, stations of a wing. */
const LEVELS = {
  standing: [
    { rows: null, round: 8, wing: null },
    { rows: [0, 0.2, 0.4, 0.6, 0.8, 1], round: 6, wing: 3 },
    { rows: [0, 0.3, 0.5, 0.8], round: 4, wing: 0 },
  ],
  flying: [
    { rows: null, round: 8, wing: null },
    { rows: [0, 0.3, 0.6, 0.85, 1], round: 6, wing: 4 },
    { rows: [0, 0.43, 0.8], round: 4, wing: 3 },
  ],
};

/** @param {ReturnType<typeof bird>} it @returns {import('../people/skinned_mesh.js').SkinnedPart[][]} levels of detail, finest first */
export function birdFigure(it) {
  return [0, 1, 2, 3].map((lod) => {
    const mb = new SkinnedMeshBuilder();
    if (lod === 3) speck(mb, it);
    else {
      const { shape, kind, flying } = it;
      const level = LEVELS[flying ? 'flying' : 'standing'][lod];
      const ink = INK[kind];
      trunk(mb, it, ink, level, lod);
      tail(mb, shape, ink, lod, flying);
      legs(mb, shape, ink, lod, flying);
      if (flying) spread(mb, shape, ink, kind, lod);
      else if (level.wing !== 0) folded(mb, shape, ink, level.wing);
      if (lod === 0) eyes(mb, shape, kind);
    }
    return mb.build();
  });
}

/** Points round a row of a body, the first on the back, then down its left side. */
function ring([z, y, w, up, down, tilt], n) {
  const [s, c] = [Math.sin(tilt * DEG), Math.cos(tilt * DEG)];
  return Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n;
    const h = Math.cos(a) * (Math.cos(a) > 0 ? up : down);
    return [Math.sin(a) * w, y + c * h, z - s * h];
  });
}
/** Letter of the colours of a row at a point round it. */
const letter = (row, k, n) => row[6][Math.round((4 * Math.min(k, n - k) * 2) / n)];

function trunk(mb, { kind, flying, shape: { rows: all, bill } }, ink, { rows: kept, round }, lod) {
  const rows = kept ? kept.map((f) => all[Math.round(f * (all.length - 1))]) : all;
  const points = rows.map((row) => ring(row, round));
  const last = bill[bill.length - 1];
  const holds = rows.map((row) => HOLDS[row[7]]);
  const coarse = lod === 2;
  if (coarse) {
    // Head and bill in one.
    points.push(points[0].map(() => [0, last[1], last[0]]));
    holds.push(HOLDS.head);
  }
  const inks = (i, k) => (i < rows.length ? ink[letter(rows[i], k, round)] : [5, 0.5]);
  // What always lies under the folded wings is left out.
  const skip = lod === 0 && !flying ? (i, k) => (i > 0 && i < 4 && (k === 1 || k === 6)) || (i === 2 && (k === 2 || k === 5)) : undefined;
  mb.grid(points, { material: FEATHERS, closed: true, weights: (i) => holds[i], slot: (i, k) => inks(i, k)[0], shade: (i, k) => inks(i, k)[1], ao: (i, k, p) => (p[1] < rows[0][1] ? 0.85 : 1), outside: away(points), skip });
  if (coarse) return;
  const beak = (lod === 0 ? bill : [bill[0], last]).map((row) => ring([...row, 0], 4));
  mb.grid(beak, { material: HORN, closed: true, weights: HOLDS.head, slot: 7, shade: (i) => HORNY[kind][Math.min(i, 1)], outside: away(beak) });
}
/** Bills: black; dark grey with a chalky white base. */
const HORNY = { crow: [[0.045, 0.045, 0.05], [0.035, 0.035, 0.038]], pigeon: [[0.62, 0.6, 0.57], [0.13, 0.12, 0.13]] };

/** Outside is away from the middle of the row, or from the row before where all points of it coincide. */
const away = (points) => (p, i) => {
  const row = points[i];
  const middle = [0, 1, 2].map((d) => row.reduce((s, q) => s + q[d], 0) / row.length);
  return p.map((v, d) => v - middle[d]);
};

/** Wings that lie on the body. Their edges are sunk in its feathers. */
function folded(mb, { wing }, ink, stations) {
  const rows = stations === null ? wing : [wing[0], wing.find((_, i) => i >= 2 && i === Math.floor(wing.length * 0.45)), wing[wing.length - 1]];
  for (const s of [1, -1]) {
    const arm = BONE[s > 0 ? 'arm_l' : 'arm_r'];
    const points = rows.map(([z, ...p]) => [0, 2, 4].map((k) => [s * p[k + 1], p[k], z]));
    const at = (i, k) => ink[rows[i][7][k]];
    // The tips move with the tail when it is flicked.
    const hold = rows.map(([z]) => { const t = Math.min(1, Math.max(0, (-0.07 - z) / 0.12)) * 0.6; return [[arm, 1 - t], [BONE.tail, t]]; });
    mb.grid(points, { material: FEATHERS, weights: (i) => hold[i], slot: (i, k) => at(i, k)[0], shade: (i, k) => at(i, k)[1], ao: (i, k) => (k === 2 ? 0.8 : 1), outside: () => [s, 0.7, 0] });
  }
}

/**
 * Spread wings, and with a crow the feathers at the tip that stand apart like fingers. Figures are drawn from both sides, so one surface is enough where a
 * wing looks the same from above and from below; that of a pigeon is pale below.
 */
function spread(mb, { wing, fingers, places }, ink, kind, lod) {
  const pigeon = kind === 'pigeon';
  const rows = lod === 0 ? wing : pigeon ? [0, 2, ...(lod === 1 ? [3] : []), 5].map((i) => wing[i]) : lod === 1 ? wing : [wing[0], wing[2], [0.38, 0.055, -0.045, 0.144]];
  const wrist = places.hand[0];
  // The bar along the rear edge of a pigeon's wing has a sharp border.
  const across = lod === 0 && pigeon ? [0, 0.34, 0.74, 0.74, 1] : lod < 2 || pigeon ? [0, 0.35, 1] : [0, 1];
  const [last, dark] = [rows.length - 1, across.length - 1];
  const top = (i, k) => (pigeon ? ink[i === last || k === dark || (k === 3 && dark === 4) ? 'B' : i === last - 1 && k > 1 ? 'n' : 'M'] : ink[k === dark ? 'w' : 'W']);
  const under = (i, k) => ink[i === last || (k > 0 && i > last / 3) ? 'n' : 'R'];
  for (const s of [1, -1]) {
    const [arm, hand] = [BONE[s > 0 ? 'arm_l' : 'arm_r'], BONE[s > 0 ? 'hand_l' : 'hand_r']];
    const hold = (x) => {
      const t = Math.min(1, Math.max(0, (x - wrist) / 0.05 + 0.5));
      const root = Math.min(1, Math.max(0, 1 - (x - 0.02) / 0.03)) * 0.5;
      return [[arm, (1 - t) * (1 - root)], [hand, t], [BONE.body, root * (1 - t)]];
    };
    /** Point of the wing: t = 0 at the front edge, 1 at the rear one. */
    const at = ([x, front, rear, y], t, arch) => [s * x, y + arch * (front - rear) * Math.sin(Math.PI * t ** 0.6) - t * 0.004, front + (rear - front) * t];
    mb.grid(rows.map((row) => across.map((t) => at(row, t, 0.07))), { material: FEATHERS, crosswise: true, weights: (i) => hold(rows[i][0]), slot: (i, k) => top(i, k)[0], shade: (i, k) => top(i, k)[1], outside: () => [0, 1, 0] });
    if (pigeon) mb.grid(rows.map((row) => [0, 1].map((t) => at(row, t, 0))), { material: FEATHERS, crosswise: true, weights: (i) => hold(rows[i][0]), slot: (i, k) => under(i, k)[0], shade: (i, k) => under(i, k)[1], ao: 0.9, outside: () => [0, -1, 0] });
    if (!fingers || lod === 2) continue;
    const [x, front, rear, y] = rows[last];
    const tips = lod === 0 ? fingers : [fingers[0], fingers[2], fingers[4]];
    const width = (front - rear) / tips.length;
    tips.forEach(([tx, tz], n) => {
      const [a, b] = [front - width * n, front - width * (n + 1)];
      // Each lies a little lower than the one before it. It keeps its width for most of its length and ends round.
      const point = (t, side) => { const half = t ? width * (0.36 - 0.12 * t) : (a - b) / 2 + 0.002; return [s * (x + (tx - x) * t), y - 0.002 - 0.001 * n, (a + b) / 2 + (tz - (a + b) / 2) * t + side * half]; };
      const lengths = lod === 0 ? [0, 0.62, 1] : [0, 1];
      mb.grid(lengths.map((t) => [point(t, 1), point(t, -1)]), { material: FEATHERS, weights: [[hand, 1]], slot: ink.W[0], shade: 0.9, outside: () => [0, 1, 0] });
    });
  }
}

/** A flat fan, a little higher in the middle, with rounded corners. */
function tail(mb, { tail: { z, y, half, thick, ink: main, band } }, ink, lod, flying) {
  const across = lod === 2 ? [-1, 1] : flying && lod === 0 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
  const rows = band && lod === 0 ? [0, 1, 1, 2] : band && lod === 1 ? [0, 1, 2] : [0, 2];
  const hold = (i, k) => {
    const t = rows[i] === 0 ? 0 : Math.abs(across[k]);
    return [[BONE.tail, 1 - t], [BONE[across[k] > 0 ? 'fan_l' : 'fan_r'], t]];
  };
  const points = rows.map((n) => across.map((t) => [t * half[n], y[n] + (n < 2 ? thick * (1 - t * t) : 0), z[n] + (n === 2 ? 0.05 * t * t * (z[0] - z[2]) : 0)]));
  const at = (i) => ink[band && (rows[i] === 2 || (lod === 0 && i === 2)) ? band : main];
  mb.grid(points, { material: FEATHERS, weights: hold, slot: (i) => at(i)[0], shade: (i) => at(i)[1], outside: () => [0, 1, 0] });
}

/** Feathered above, scaly below, three toes in front and one behind. Rows: y, half width, half depth; their middle lies on the bones. */
function legs(mb, { leg, places }, ink, lod, flying) {
  if (flying && lod > 0) return;
  const { rows, toe, back } = leg;
  const trousers = ink[leg.ink];
  const { thigh, shank, foot } = places;
  for (const s of [1, -1]) {
    const [T, S, F] = ['thigh', 'shank', 'foot'].map((n) => BONE[`${n}_${s > 0 ? 'l' : 'r'}`]);
    const x = s * foot[0];
    if (flying) {
      // Drawn up under the tail.
      const points = rows.map(([y, w, d], i) => [0, 1, 2].map((k) => { const a = (2 * Math.PI * k) / 3; return [x + Math.sin(a) * w, y + Math.cos(a) * d, [thigh, shank, foot][i][2]]; }));
      mb.grid(points.slice(1), { material: HORN, closed: true, weights: (i) => [[[S, F][i], 1]], slot: 5 });
      mb.grid([[[x + 0.009, foot[1], foot[2]], [x - 0.009, foot[1], foot[2]]], [[x + 0.004, foot[1] + 0.002, foot[2] - toe], [x - 0.004, foot[1] + 0.002, foot[2] - toe]]], { material: HORN, weights: [[F, 1]], slot: 5, shade: 0.9, outside: () => [0, -1, 0] });
      continue;
    }
    const middle = [thigh, shank, foot];
    const holds = [[[BONE.body, 0.5], [T, 0.5]], [[T, 0.5], [S, 0.5]], [[S, 0.6], [F, 0.4]]];
    const rowsOf = (list, n) => list.map((i) => Array.from({ length: n }, (_, k) => { const a = (2 * Math.PI * k) / n + Math.PI / 3; return [x + Math.sin(a) * rows[i][1], rows[i][0], middle[i][2] + Math.cos(a) * rows[i][2]]; }));
    if (lod === 0) {
      mb.grid(rowsOf([0, 1], 3), { material: FEATHERS, closed: true, weights: (i) => holds[i], slot: trousers[0], shade: trousers[1] * 0.9 });
      mb.grid(rowsOf([1, 2], 3), { material: HORN, closed: true, weights: (i) => holds[i + 1], slot: 5 });
      // Toes: two sides of a roof each.
      const feet = [[0, toe], [32, toe * 0.8], [-32, toe * 0.8], ...(back > 0.02 ? [[180, back]] : [])];
      for (const [turn, long] of feet) {
        const [sn, cs] = [Math.sin(turn * DEG), Math.cos(turn * DEG)];
        const at = (ahead, side, y) => [x + sn * ahead + cs * side, y, foot[2] + cs * ahead - sn * side];
        mb.grid([[at(0, 0.0032, 0.0002), at(0, 0, 0.0062), at(0, -0.0032, 0.0002)], [at(long, 0, 0.0005), at(long, 0, 0.0005), at(long, 0, 0.0005)]], { material: HORN, weights: [[F, 1]], slot: 5, shade: 0.88, outside: () => [0, 1, 0] });
      }
    } else {
      const kept = lod === 1 ? [0, 1, 2] : [0, 2];
      mb.grid(rowsOf(kept, 3), { material: HORN, closed: true, weights: (i) => holds[kept[i]], slot: (i) => (i ? 5 : trousers[0]), shade: (i) => (i ? 1 : trousers[1] * 0.9) });
    }
  }
}

/** A dark lozenge each, with colour above and below the pupil of a pigeon. */
function eyes(mb, { eye: [z, y, x, r] }, kind) {
  for (const s of [1, -1]) {
    const at = (up, ahead) => [s * (x + 0.0004), y + up * r, z + ahead * r];
    const iris = kind === 'pigeon' ? [0.75, 0.24, 0.05] : [0.06, 0.045, 0.04];
    mb.grid([[at(1, 0), at(0, 1)], [at(0, -1), at(-1, 0)]], { material: HORN, weights: HOLDS.head, slot: 7, shade: (i, k) => (i === k ? iris : [0.015, 0.012, 0.012]), split: () => false, cavity: 0, outside: () => [s, 0, 0] });
  }
}

/** A bird a hundred metres away. */
function speck(mb, { shape, kind, flying }) {
  const { rows, bill, tail: fan, wing, fingers } = shape;
  const ink = INK[kind];
  const [end, tip] = [[0, fan.y[2], fan.z[2]], [0, bill[2][1], bill[2][0]]];
  const kept = flying ? [rows[3]] : [rows[3], rows[rows.length - 4]];
  const points = [[end, end, end, end], ...kept.map((row) => ring(row, 4)), [tip, tip, tip, tip]];
  const slot = (i, k) => ink[letter(kept[Math.min(kept.length, Math.max(1, i)) - 1], k, 4)];
  mb.grid(points, { material: FEATHERS, closed: true, weights: (i) => (i === points.length - 1 ? HOLDS.head : i === 0 ? HOLDS.tail : HOLDS[kept[i - 1][7]]), slot: (i, k) => slot(i, k)[0], shade: (i, k) => slot(i, k)[1], outside: away(points) });
  if (!flying) return;
  const [root, out] = [wing[1], fingers ? [0.37, 0.05, -0.04, 0.144] : [0.3, 0.02, -0.04, 0.13]];
  const c = ink[kind === 'pigeon' ? 'M' : 'W'];
  for (const s of [1, -1]) {
    const hold = [[[BONE[s > 0 ? 'arm_l' : 'arm_r'], 1]], [[BONE[s > 0 ? 'hand_l' : 'hand_r'], 1]]];
    mb.grid([root, out].map(([x, front, rear, y], i) => [[i ? s * x : s * 0.02, y, front], [i ? s * x : s * 0.02, y, rear]]), { material: FEATHERS, weights: (i) => hold[i], slot: c[0], shade: c[1], outside: () => [0, 1, 0] });
  }
}

/** Plumages of pigeons that live in towns: name, share, head, back, bars, rump. */
const PIGEONS = [
  ['blue bar', 46, 0x4f5966, 0x9ba4ad, 0x2a2b31, 0xc9ced2],
  ['chequered', 30, 0x4a535f, 0x6d757f, 0x2a2b31, 0xa9afb5],
  ['dark', 13, 0x34373e, 0x43474f, 0x222328, 0x55595f],
  ['red', 6, 0x8a6354, 0xb99a86, 0x7a4a3a, 0xd8cdc2],
  ['pied', 5, 0xcfd0d0, 0xb9bec3, 0x55585f, 0xe2e4e5],
];

/** @returns {number[]} eight colours 0xRRGGBB, by slot */
export function birdPalette(kind, look) {
  const rng = new Rng('animals/bird', kind, look);
  const f = rng.range(0.93, 1.07);
  if (kind === 'crow') {
    const collar = rng.pick([0x6e6964, 0x77716b, 0x625e5b, 0x817a72]);
    return [tone(0x17181d, f), tone(collar, f), tone(0x34333a, f), tone(0x191b22, rng.range(0.9, 1.15)), 0x111114, 0x1d1c1e, 0x34333a, 0xffffff];
  }
  const [, , head, back, bars, rump] = rng.weighted(PIGEONS.map((p) => [p, p[1]]));
  return [tone(head, f), tone(back, f), tone(0x3f5a51, rng.range(0.85, 1.1)), tone(0x584b5c, rng.range(0.9, 1.1)), tone(bars, f), rng.pick([0xa8474a, 0x9c4038, 0xb25a5a]), tone(rump, f), 0xffffff];
}
