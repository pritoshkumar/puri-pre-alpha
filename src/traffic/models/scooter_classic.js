// Geared scooter of the older kind: upright leg shield of sheet metal, round lamp on the handlebar, bulging side covers, two
// saddles, a carrier with a bundle. Fork, front mudguard, bars and wheels come from scooter.js.

import { translation } from '../../shared/mesh_builder.js';
import { PI, Sheet, basis, beltAround, both, drawHull, hull, lerp, pipe, pressed, profile, roundedBox, smooth, steps, turnedZ } from '../form.js';
import { SPECS } from '../specs.js';
import { sack } from './cargo.js';
import { INK, dusted, gauge, headlamp, lens, plate, shade, worn } from './kit.js';

const { axleRear: REAR, wheelRear: RR } = SPECS.scooter;
const BLACK = 0x1f2023;
const LEATHER = 0x5a3524;
const ALLOY = 0x9da0a0;
const FLOOR = 0.288;

/** Leg shield, nearly a rectangle: `u` from the right edge (-1) to the left (1), `y` the height. Its edges bend back towards the rider. */
const half = profile([[0.25, 0.192], [0.32, 0.216], [0.45, 0.233], [0.66, 0.235], [0.725, 0.226], [0.765, 0.205], [0.788, 0.176], [0.8, 0.135]]);
const front = profile([[0.25, 0.342], [0.36, 0.36], [0.5, 0.412], [0.62, 0.45], [0.74, 0.46], [0.8, 0.44]]);
const shield = new Sheet((u, y) => [half(y) * u, y, front(y) - 0.06 * Math.abs(u) ** 2.4 * smooth((y - 0.24) / 0.1)], { domain: [-1, 1, 0.24, 0.81] });
const LEAN = 0.26; // of the glove box, forwards by height, like the shield
/** Cover of the steering column on the front of the shield. */
const nose = new Sheet((u, y) => [0.062 * Math.sin((u * PI) / 2), y, lerp(front(y) - 0.004, profile([[0.53, 0.585], [0.62, 0.572], [0.72, 0.53], [0.8, 0.484]])(y), Math.max(0, Math.cos((u * PI) / 2)) ** 0.8)], { domain: [-1, 1, 0.5, 0.82] });

const body = hull([[-0.05, 0.1, 0.15, 0.22, 0.5, 4], [-0.1, 0.125, 0.16, 0.23, 0.5, 3.6], [-0.35, 0.13, 0.155, 0.2, 0.505, 3.4], [-0.6, 0.125, 0.125, 0.14, 0.53, 3], [-0.76, 0.1, 0.09, 0.1, 0.555, 2.8], [-0.86, 0.066, 0.052, 0.06, 0.572, 2.6]]);
const LOW = 0.95;
/** Side cover: `w` round it, `q` from the middle (0) to the edge (1). */
const cover = new Sheet((w, q) => {
  const [c, s] = [Math.cos(w), Math.sin(w)];
  const k = (v) => Math.sign(v) * Math.abs(v) ** 0.88;
  return [0.112 + 0.12 * Math.max(0, 1 - q * q) ** 0.6, 0.435 + (s > 0 ? 0.175 : 0.152) * k(s) * q + 0.03 * c * q * (c < 0 ? -1 : -0.6), -0.46 + (c > 0 ? 0.32 : 0.42) * k(c) * q];
}, { domain: [-10, 10, 0, 1] });
const saddle = hull([[-0.335, 0.105, 0.03, 0.045, 0.74, 3], [-0.305, 0.145, 0.04, 0.06, 0.733, 3], [-0.19, 0.152, 0.036, 0.055, 0.729, 3], [-0.09, 0.115, 0.036, 0.045, 0.733, 2.8], [-0.02, 0.065, 0.03, 0.034, 0.742, 2.6], [0.005, 0.038, 0.016, 0.02, 0.747, 2.4]]);
const pillion = hull([[-0.665, 0.1, 0.03, 0.04, 0.752, 3], [-0.635, 0.138, 0.04, 0.055, 0.748, 3], [-0.5, 0.146, 0.04, 0.055, 0.75, 3.2], [-0.385, 0.125, 0.04, 0.05, 0.752, 3], [-0.35, 0.09, 0.026, 0.034, 0.754, 2.8]]);

/** Round lamp, small casing across the bars and an oval dial; turns with the wheel. */
export function classicHead(mb, lod) {
  const near = lod === 0;
  const casing = hull([[0.25, 0.05, 0.03, 0.05, 0.965, 2.4], [0.29, 0.1, 0.045, 0.075, 0.962, 2.5], [0.36, 0.115, 0.05, 0.09, 0.957, 2.4], [0.42, 0.102, 0.066, 0.088, 0.951, 2.2], [0.464, 0.0866, 0.0866, 0.0866, 0.952, 2]]);
  casing.grid(mb, 'car_paint', steps(0, 2 * PI, near ? 14 : 7), near ? [0.25, 0.265, 0.29, 0.325, 0.36, 0.4, 0.464] : [0.25, 0.3, 0.4, 0.464]);
  mb.face('car_paint', steps(0, 2 * PI, near ? 14 : 7).slice(0, -1).map((w) => casing.at(w, 0.25)).reverse(), {});
  headlamp(mb, translation(0, 0.952, 0.462), { r: near ? 0.081 : 0.0866, back: 0 }, lod);
  both(mb, () => mb.tube('car_paint', [[0.07, 0.966, 0.33], [0.15, 0.976, 0.318], [0.205, 0.984, 0.31]], [0.034, 0.025, 0.018], near ? 8 : 4, { caps: true }));
  if (!near) return;
  mb.within(basis([0, 1.0, 0.315], [0, 0.86, -0.51]), () => mb.within([1.35, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => gauge(mb, translation(0, 0, 0.004), 0.034, { turn: -0.3, marks: 9, ring: 0xd6d9db })));
}

export function classicShield(mb, lod) {
  const near = lod === 0;
  const us = near ? [-1, -0.88, -0.68, -0.36, 0, 0.36, 0.68, 0.88, 1] : [-1, -0.7, 0, 0.7, 1];
  const ys = near ? [0.255, 0.31, 0.4, 0.5, 0.6, 0.68, 0.73, 0.765, 0.788, 0.8] : [0.255, 0.4, 0.66, 0.76, 0.8];
  const paint = worn({ high: 0.6, low: 0.25, most: 0.26 });
  shield.grid(mb, 'car_paint', us, ys, { tint: paint, back: { depth: 0.004, ao: 0.75, color: 0xf0f0f0 } });
  nose.grid(mb, 'car_paint', near ? [-1, -0.75, -0.45, 0, 0.45, 0.75, 1] : [-1, -0.5, 0.5, 1], near ? [0.53, 0.6, 0.68, 0.75, 0.805] : [0.53, 0.66, 0.805]);
  const ends = near ? [-1, -0.75, -0.45, 0, 0.45, 0.75, 1] : [-1, -0.5, 0.5, 1];
  mb.face('metal_painted', ends.map((u) => nose.at(u, 0.53)).reverse(), { color: BLACK, ao: 0.5 });
  mb.face('car_paint', ends.map((u) => nose.at(u, 0.805)), { ao: 0.8 });

  // Floor of sheet metal with a tunnel and rubber strips, joined to the foot of the shield.
  mb.box('car_paint', -0.205, FLOOR - 0.034, -0.12, 0.205, FLOOR - 0.006, near ? 0.345 : 0.33, { color: 0xe8e8e8, ao: 0.85 });
  mb.box('car_paint', -0.04, FLOOR - 0.01, -0.1, 0.04, FLOOR + 0.03, 0.335, { faces: 'xXy', color: 0xf0f0f0, ao: 0.8 });
  for (const x of near ? [-0.175, -0.125, -0.075, 0.075, 0.125, 0.175] : [-0.12, 0.12]) {
    const w = near ? 0.014 : 0.07;
    mb.box('rubber', x - w, FLOOR - 0.006, -0.09, x + w, FLOOR, 0.32, { color: 0xe6e0d4, faces: 'xXyzZ', ao: 0.8 });
  }
  mb.box('interior_dark', -0.12, 0.2, -0.14, 0.12, FLOOR - 0.034, 0.3, { ao: 0.35 });
  if (!near) return;
  // Rolled bright edge round the sides and the top; glove box that leans against the back, with its catch; horn grille, plate, lamps.
  const edge = [...[0.262, 0.32, 0.45, 0.6, 0.7, 0.74, 0.768, 0.789, 0.8].map((y) => shield.at(1, y)), shield.at(0.5, 0.8), shield.at(0, 0.8)];
  both(mb, () => pipe(mb, 'metal_bare', edge, 0.007, { segs: 5, color: 0xd2d5d6, caps: true }));
  mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, LEAN, 1, -LEAN * 0.45], () => {
    roundedBox(mb, 'car_paint', -0.15, 0.45, 0.28, 0.15, 0.69, 0.362, 0.026, { color: 0xf2f2f2, ao: 0.85 });
    mb.box('metal_bare', -0.012, 0.645, 0.27, 0.012, 0.658, 0.283, { color: 0xd2d5d6, faces: 'xXyYZ' });
  });
  for (let i = 0; i < 4; i++) nose.bead(mb, 'metal_bare', [-0.42, 0, 0.42].map((u) => [u, 0.622 + i * 0.018]), 0.008, 0.004, { closed: false, color: 0xc9cbcc });
  plate(mb, nose.place(0, 0.566, 0.012), 0.2, 0.045, INK.plateWhite, 0);
  both(mb, () => lens(mb, shield.place(0.76, 0.455, 0.0125), 0.03, 0.024, 0.014, INK.amber, 0, { closed: true }));
}

export function classicRear(mb, lod) {
  const near = lod === 0;
  const n = near ? 10 : 6;
  const ws = steps(-LOW, PI + LOW, n);
  const paint = worn({ high: 0.62, low: 0.3, most: 0.24 });
  body.grid(mb, 'car_paint', ws, near ? [-0.05, -0.075, -0.13, -0.35, -0.55, -0.7, -0.8, -0.86] : [-0.05, -0.12, -0.6, -0.86], { tint: paint, back: near ? { material: 'interior_dark', color: 0x8a8a8a, depth: 0.005, ao: 0.35 } : null });
  mb.face('car_paint', ws.map((w) => body.at(w, -0.05)), {});
  mb.face('car_paint', ws.map((w) => body.at(w, -0.86)).reverse(), {});
  const round = steps(0, 2 * PI, near ? 18 : 9);
  both(mb, () => {
    cover.grid(mb, 'car_paint', round, near ? [0.004, 0.3, 0.55, 0.76, 0.9, 0.975, 1] : [0.004, 0.62, 0.92, 1], { tint: paint });
    mb.face('interior_dark', round.slice(0, -1).map((w) => cover.at(w, 1)), { ao: 0.4 });
    if (near) cover.bead(mb, 'rubber', round.slice(0, -1).map((w) => [w, 0.99]), 0.02, 0.006, { whole: true, turn: 2 * PI });
  });
  const leather = { color: LEATHER, ao: (_w, _z, [, y]) => lerp(0.5, 1, smooth((y - 0.67) / 0.07)) };
  drawHull(mb, 'plastic', saddle, near ? 14 : 8, near ? [-0.335, -0.315, -0.26, -0.18, -0.1, -0.05, -0.015, 0.005] : [-0.335, -0.28, -0.1, 0.005], leather);
  drawHull(mb, 'plastic', pillion, near ? 12 : 8, near ? [-0.665, -0.645, -0.59, -0.45, -0.385, -0.36, -0.35] : [-0.665, -0.62, -0.38, -0.35], leather);
  // Carrier behind the pillion with a bundle.
  const steel = { color: INK.chrome };
  pipe(mb, 'metal_bare', [[0.1, 0.7, -0.62], [0.11, 0.705, -0.88], [-0.11, 0.705, -0.88], [-0.1, 0.7, -0.62]], 0.0075, { segs: near ? 5 : 3, caps: near, ...steel });
  sack(mb, [0, 0.712, -0.785], PI / 2, [0.2, 0.13, 0.3], { seed: 9, color: 0x3f6f8a, lod, cloth: 'plastic' });
  lens(mb, basis([0, 0.585, -0.868], [0, 0.05, -1]), 0.038, 0.03, 0.03, INK.tail, lod, { rim: INK.chrome, closed: true });
  if (!near) return mb.tube('metal_painted', [[0, 0.68, -0.21], [0, 0.6, -0.21]], 0.09, 4, { color: BLACK });
  for (const x of [-0.05, 0, 0.05]) mb.tube('metal_bare', [[x, 0.703, -0.64], [x, 0.706, -0.88]], 0.005, 4, steel);
  both(mb, () => mb.tube('metal_bare', [[0.1, 0.7, -0.8], [0.06, 0.62, -0.8]], 0.006, 4, steel));
  // Saddle springs, welt, louvres and catch of the covers, amber lamps.
  for (const [x, z] of [[-0.07, -0.26], [0.07, -0.26], [0, -0.06], [-0.08, -0.58], [0.08, -0.58]]) mb.within(translation(x, 0, z), () => mb.lathe('metal_bare', [[0.018, 0.64], [0.024, 0.65], [0.018, 0.66], [0.024, 0.67], [0.018, 0.68], [0.024, 0.69], [0.018, 0.7]], 7, { color: 0x9a9c9d }));
  both(mb, () => {
    saddle.bead(mb, 'plastic', [-0.31, -0.26, -0.18, -0.1, -0.05].map((z) => [0.35, z]), 0.05, 0.004, { closed: false, color: shade(LEATHER, 0.7) });
    lens(mb, basis([0.115, 0.6, -0.8], [0.5, 0, -1]), 0.024, 0.024, 0.02, INK.amber, 0, { closed: true });
  });
  mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => {
    for (let i = 0; i < 5; i++) cover.line(mb, 'interior_dark', [[0.32 + i * 0.13, 0.42], [0.32 + i * 0.13, 0.74]], 0.011, { lift: 0.002, color: 0xb0a898 });
  });
  both(mb, () => mb.box('metal_bare', 0.13, 0.606, -0.48, 0.158, 0.618, -0.44, { color: 0xd2d5d6 }));
}

/** Engine on the right, swinging arm, flat silencer. */
export function classicDrive(mb, lod) {
  const near = lod === 0;
  mb.box('metal_painted', -0.09, 0.17, -0.44, 0.06, 0.4, -0.16, { color: 0x56585a, ao: 0.5 });
  const drum = beltAround([-0.3, 0.25, 0.07], [REAR, RR, 0.075], near ? 6 : 3);
  mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => {
    pressed(mb, 'metal_painted', drum, 0.05, 0.1, 0.014, { color: ALLOY, tint: near ? dusted(0xffffff, { high: 0.4, low: 0.12, most: 0.35 }) : null, ao: 0.85 });
    mb.face('metal_painted', drum.map(([z, y]) => [0.05, y, z]), { color: 0x3c3a37, ao: 0.5 });
  });
  mb.tube('metal_painted', [[-0.02, 0.19, -0.18], [-0.03, 0.155, -0.24], [-0.05, 0.15, -0.5], [-0.09, 0.16, -0.56]], [0.018, 0.045, 0.045, 0.03], near ? 8 : 4, { color: 0x3a3532, caps: true });
  mb.tube('metal_bare', [[-0.09, 0.16, -0.56], [-0.125, 0.17, -0.7], [-0.13, 0.175, -0.8]], 0.0125, near ? 6 : 3, { color: 0x8f7d6b, caps: true });
  if (!near) return;
  pipe(mb, 'metal_painted', [[-0.1, 0.22, -0.32], [-0.135, 0.225, -0.31], [-0.14, 0.245, -0.16]], 0.0085, { segs: 5, color: 0xb4b7b9 });
  mb.tube('rubber', [[-0.135, 0.247, -0.16], [-0.185, 0.25, -0.158]], 0.0105, 6, { caps: true });
}

/** The whole at a distance; fork, bars and wheels are in scooter.js. */
export function classicFar(mb) {
  shield.grid(mb, 'car_paint', [-1, 0, 1], [0.255, 0.72, 0.8], { back: { depth: 0.02, ao: 0.75, color: 0xf0f0f0 } });
  mb.box('car_paint', -0.05, 0.53, 0.42, 0.05, 0.8, 0.54, { faces: 'xXyYz' });
  mb.box('car_paint', -0.205, 0.22, -0.12, 0.205, FLOOR, 0.345, { faces: 'xXYzZ', color: 0xe0e0e0 });
  mb.box('rubber', -0.205, FLOOR - 0.01, -0.12, 0.205, FLOOR, 0.345, { faces: 'y', color: 0xe6e0d4 });
  body.grid(mb, 'car_paint', [-LOW, 0.7, PI - 0.7, PI + LOW], [-0.05, -0.6, -0.86], {});
  for (const z of [-0.05, -0.86]) {
    const ring = [-LOW, 0.7, PI - 0.7, PI + LOW].map((w) => body.at(w, z));
    mb.face('car_paint', z > -0.5 ? ring : ring.reverse(), {});
  }
  both(mb, () => {
    cover.grid(mb, 'car_paint', steps(0, 2 * PI, 6), [0.004, 0.8, 1], {});
    mb.face('interior_dark', steps(0, 2 * PI, 6).slice(0, -1).map((w) => cover.at(w, 1)), { ao: 0.5 });
  });
  mb.box('plastic', -0.14, 0.69, -0.33, 0.14, 0.768, 0, { color: LEATHER });
  mb.box('plastic', -0.135, 0.705, -0.66, 0.135, 0.79, -0.355, { color: LEATHER });
  mb.box('plastic', -0.14, 0.712, -0.88, 0.14, 0.84, -0.69, { color: 0x3f6f8a });
  mb.box('plastic', -0.035, 0.56, -0.895, 0.035, 0.61, -0.86, { color: INK.tail, faces: 'xXyYZ' });
  mb.box('metal_painted', -0.1, 0.13, -0.7, -0.03, 0.34, -0.14, { color: 0x56585a });
}

/** Lamp and casing from far away: a painted wedge with a bright round face. */
export function classicHeadFar(mb) {
  turnedZ(mb, 'car_paint', [0, 0.95, 0.46], [[0.05, -0.2], [0.09, 0]], 6, {});
  turnedZ(mb, 'metal_bare', [0, 0.95, 0.46], [[0.09, 0], [0, 0.025]], 6, { color: 0xe6ebee });
  mb.face('car_paint', steps(-PI, PI, 6).slice(0, -1).map((a) => [0.05 * Math.cos(a), 0.95 + 0.05 * Math.sin(a), 0.26]).reverse(), {});
}
