// The classic single: teardrop tank, sprung saddle and pillion pad, oval tool boxes, upright engine with broad fins, long
// bright silencer, valanced mudguards. Fork, bars, frame and footwork come from motorcycle.js.

import { translation } from '../../shared/mesh_builder.js';
import { PI, basis, beltAround, both, decal, drawHull, extrudeX, hull, lerp, mudguard, pipe, pressed, rounded, roundedBox, smooth, steps, turned, turnedX, turnedZ } from '../form.js';
import { SPECS } from '../specs.js';
import { INK, lens, plate, shade, strap, worn } from './kit.js';

const { axleRear: REAR, wheelRear: R } = SPECS.motorcycle;
const DEG = PI / 180;
const ALLOY = 0xa4a6a4;
const LEATHER = 0x4e3426;
const GOLD = 0xb8923e;

const tank = hull([[-0.1, 0.05, 0.025, 0.05, 0.77, 2.3], [-0.04, 0.085, 0.05, 0.085, 0.775, 2.3], [0.06, 0.118, 0.082, 0.11, 0.782, 2.3], [0.17, 0.142, 0.104, 0.124, 0.79, 2.3], [0.27, 0.14, 0.1, 0.118, 0.797, 2.3], [0.345, 0.112, 0.078, 0.095, 0.803, 2.2], [0.385, 0.07, 0.045, 0.06, 0.805, 2.1], [0.4, 0.035, 0.02, 0.03, 0.805, 2]]);
const saddle = hull([[-0.305, 0.1, 0.03, 0.045, 0.765, 3], [-0.275, 0.142, 0.042, 0.06, 0.756, 3], [-0.16, 0.152, 0.035, 0.058, 0.752, 3], [-0.05, 0.12, 0.036, 0.05, 0.755, 2.8], [0.03, 0.07, 0.034, 0.036, 0.763, 2.6], [0.06, 0.04, 0.018, 0.02, 0.768, 2.4]]);
const pad = hull([[-0.665, 0.09, 0.018, 0.025, 0.798, 3], [-0.635, 0.122, 0.032, 0.044, 0.79, 3.4], [-0.45, 0.135, 0.036, 0.05, 0.784, 3.6], [-0.345, 0.12, 0.034, 0.044, 0.782, 3.4], [-0.318, 0.09, 0.02, 0.028, 0.78, 3]]);

export function classicBody(mb, lod) {
  const near = lod === 0;
  const around = near ? 14 : 8;
  const zs = near ? [-0.1, -0.05, 0.02, 0.1, 0.18, 0.26, 0.32, 0.365, 0.39, 0.4] : [-0.1, 0.02, 0.18, 0.32, 0.4];
  drawHull(mb, 'car_paint', tank, around, zs, { caps: 'front', tint: near ? worn({ high: 0.85, low: 0.6, most: 0.1 }) : null, ao: (_w, _z, [, y]) => lerp(0.62, 1, smooth((y - 0.68) / 0.08)) });
  if (near) {
    decal(mb, 'plastic', tank, [[0.35, 0.832], [0.22, 0.853], [0.08, 0.832], [-0.05, 0.79], [0.08, 0.821], [0.22, 0.842], [0.35, 0.822]], around, zs, { color: GOLD, skirt: 0.0035 });
    decal(mb, 'plastic', tank, rounded([[0.13, 0.735], [0.15, 0.8], [0.02, 0.8], [-0.03, 0.735]], 0.025, 2), around, zs, { color: 0x1d1d1f, skirt: 0.0035 });
    turned(mb, 'metal_bare', tank.at(PI / 2, 0.2), [0, 1, -0.03], [[0.03, -0.004], [0.031, 0.008], [0.022, 0.013], [0, 0.014]], 12, { smooth: true, color: INK.chrome });
  }
  const leather = (o) => ({ color: LEATHER, ao: (_w, _z, [, y]) => lerp(0.5, 1, smooth((y - 0.69) / 0.08)), ...o });
  drawHull(mb, 'plastic', saddle, near ? 14 : 8, near ? [-0.305, -0.285, -0.24, -0.16, -0.08, -0.01, 0.035, 0.06] : [-0.305, -0.26, -0.1, 0.06], leather());
  drawHull(mb, 'plastic', pad, near ? 12 : 8, near ? [-0.665, -0.645, -0.6, -0.45, -0.36, -0.33, -0.318] : [-0.665, -0.62, -0.35, -0.318], leather());
  if (near) {
    both(mb, () => {
      saddle.bead(mb, 'plastic', [-0.285, -0.24, -0.16, -0.08, -0.01].map((z) => [0.35, z]), 0.05, 0.004, { closed: false, color: shade(LEATHER, 0.7) });
      // Coil springs under the saddle.
      for (let i = 0; i < 4; i++) turned(mb, 'metal_bare', [0.09, 0.64 + i * 0.016, -0.25], [0, 1, 0], [[0.022, 0], [0.027, 0.005], [0.022, 0.01]], 7, { color: 0x9a9c9d });
      mb.tube('metal_painted', [[0.09, 0.625, -0.25], [0.09, 0.715, -0.25]], 0.009, 5, { color: 0x1e1f21 });
    });
  }
  // Oval boxes for tools and battery.
  const oval = (k, n = near ? 14 : 8) => steps(0, 2 * PI, n).slice(0, -1).map((a) => [-0.2 + 0.14 * k * Math.cos(a), 0.572 + 0.096 * k * Math.sin(a)]);
  both(mb, () => {
    pressed(mb, 'car_paint', oval(1), 0.07, 0.13, 0.014, { color: 0xf4f4f4 });
    if (!near) return;
    mb.face('plastic', oval(0.8).map(([z, y]) => [0.1322, y, z]).reverse(), { color: GOLD });
    mb.face('car_paint', oval(0.75).map(([z, y]) => [0.1344, y, z]).reverse(), {});
  });
  mb.box('interior_dark', -0.07, 0.474, -0.342, 0.07, 0.69, -0.058, { faces: 'xXyYzZ', ao: 0.5 });
}

export function classicRear(mb, lod) {
  const near = lod === 0;
  mudguard(mb, 'car_paint', [0, R, REAR], 0.35, 40 * DEG, 192 * DEG, { width: 0.142, crown: 0.022, drop: 0.026, segs: near ? 11 : 5, across: near ? 3 : 2, inside: 0x3a342c, hem: near ? undefined : false });
  const lampAt = basis([0, 0.592, -0.958], [0, 0.12, -1]);
  plate(mb, basis([0, 0.47, -0.99], [0, 0.18, -1]), 0.2, 0.1, INK.plateWhite, lod);
  if (!near) {
    mb.box('plastic', -0.035, 0.555, -0.985, 0.035, 0.625, -0.93, { color: INK.tail });
    pipe(mb, 'metal_bare', [[0.13, 0.7, -0.4], [0.135, 0.79, -0.7], [-0.135, 0.79, -0.7], [-0.13, 0.7, -0.4]], 0.0095, { segs: 3, color: INK.chrome });
    mb.box('plastic', -0.29, 0.44, -0.86, -0.17, 0.7, -0.56, { color: 0x5d5f45 });
    return;
  }
  lens(mb, lampAt, 0.036, 0.036, 0.03, INK.tail, 0, { closed: true });
  mb.within(lampAt, () => mb.box('metal_painted', -0.03, -0.03, -0.06, 0.03, 0.03, 0, { color: 0x1e1f21, faces: 'xXyYZ' }));
  strap(mb, 'metal_painted', [0, 0.54, -0.955], [0, 0.46, -0.98], 0.06, 0.004, { color: 0x1e1f21 });
  both(mb, () => {
    // Stays of the mudguard, indicators.
    mb.tube('metal_bare', [[0.078, R + 0.01, REAR], [0.082, 0.62, -0.79]], 0.006, 4, { color: INK.chrome });
    mb.tube('metal_bare', [[0.078, R + 0.01, REAR], [0.082, 0.43, -0.955]], 0.006, 4, { color: INK.chrome });
    mb.tube('metal_painted', [[0.05, 0.652, -0.87], [0.12, 0.645, -0.875]], 0.007, 5, { color: 0x1e1f21 });
    mb.within(basis([0.135, 0.645, -0.885], [0, 0, -1]), () => {
      turnedZ(mb, 'plastic', [0, 0, 0], [[0, -0.022], [0.022, -0.018], [0.031, 0]], 8, { smooth: true, color: INK.black });
      turnedZ(mb, 'plastic', [0, 0, 0], [[0.031, 0], [0.024, 0.014], [0, 0.02]], 8, { smooth: true, color: INK.amber });
    });
  });
  pipe(mb, 'metal_bare', [[0.12, 0.7, -0.38], [0.142, 0.735, -0.5], [0.142, 0.8, -0.66], [0.11, 0.862, -0.712], [-0.11, 0.862, -0.712], [-0.142, 0.8, -0.66], [-0.142, 0.735, -0.5], [-0.12, 0.7, -0.38]], 0.0095, { segs: 6, color: INK.chrome, caps: true });
  // Canvas bag on the right.
  roundedBox(mb, 'plastic', -0.29, 0.44, -0.86, -0.17, 0.69, -0.56, 0.03, { color: 0x5d5f45, aoBottom: 0.6 });
  roundedBox(mb, 'plastic', -0.298, 0.57, -0.865, -0.165, 0.705, -0.555, 0.022, { color: 0x666849 });
  for (const z of [-0.79, -0.63]) {
    mb.box('plastic', -0.302, 0.5, z - 0.012, -0.296, 0.69, z + 0.012, { color: 0x3f2a1c, faces: 'XyYzZ' });
    mb.box('metal_bare', -0.305, 0.545, z - 0.016, -0.302, 0.575, z + 0.016, { color: 0xb9a56a, faces: 'XyYzZ' });
  }
}

export function classicEngine(mb, lod) {
  const near = lod === 0;
  const alloy = { color: ALLOY };
  extrudeX(mb, 'metal_painted', rounded([[-0.17, 0.26], [0.14, 0.235], [0.205, 0.3], [0.195, 0.4], [0.12, 0.44], [-0.17, 0.43]], 0.03, near ? 2 : 1), -0.06, 0.06, { color: 0x8f9192, ao: 0.85 });
  if (near) {
    pressed(mb, 'metal_painted', beltAround([0.1, 0.325, 0.072], [-0.12, 0.345, 0.086], 6), 0.058, 0.118, 0.018, { ...alloy, color: 0xb9bbba });
    pressed(mb, 'metal_painted', beltAround([0.095, 0.33, 0.08], [-0.09, 0.345, 0.062], 5), -0.058, -0.112, 0.018, alloy);
    for (const [x, y, z, r] of [[0.117, 0.325, 0.1, 0.03], [0.117, 0.345, -0.12, 0.04]]) turnedX(mb, 'metal_bare', [x, y, z], [[r, 0], [r * 0.9, 0.006], [0, 0.007]], 10, { smooth: true, color: 0xd7d9da });
    // Fins of the barrel, broader ones on the head.
    mb.box('metal_painted', -0.055, 0.43, 0.03, 0.055, 0.64, 0.15, { color: 0x3a3b3d, faces: 'xXyzZ', ao: 0.6 });
    for (let i = 0; i < 9; i++) {
      const w = i < 6 ? 0.068 : 0.084;
      mb.box('metal_painted', -w, 0.448 + i * 0.0215, 0.088 - w, w, 0.459 + i * 0.0215, 0.088 + w, { color: i < 6 ? 0x6a6c6e : 0x8f9192, ao: 0.9 });
    }
    roundedBox(mb, 'metal_painted', -0.05, 0.636, 0.03, 0.05, 0.672, 0.146, 0.014, alloy);
    for (const z of [0.066, 0.108]) mb.tube('metal_bare', [[-0.078, 0.42, z], [-0.078, 0.62, z]], 0.0065, 5, { color: INK.chrome });
    pipe(mb, 'metal_painted', [[0, 0.6, 0.02], [0, 0.6, -0.05], [0, 0.585, -0.09]], 0.02, { segs: 7, color: 0x55575a });
    turned(mb, 'metal_painted', [0, 0.55, -0.045], [0, 1, 0], [[0, -0.02], [0.022, -0.016], [0.026, 0.03], [0.02, 0.075], [0, 0.08]], 8, alloy);
  } else {
    mb.box('metal_painted', -0.105, 0.265, -0.18, 0.112, 0.41, 0.16, { ...alloy, faces: 'xXyYzZ' });
    mb.box('metal_painted', -0.076, 0.43, 0.012, 0.076, 0.66, 0.164, { color: 0x6a6c6e, faces: 'xXyzZ' });
  }
  const chrome = { color: 0xc9cbcb };
  pipe(mb, 'metal_bare', near ? [[-0.03, 0.605, 0.165], [-0.04, 0.592, 0.225], [-0.06, 0.52, 0.27], [-0.09, 0.37, 0.265], [-0.118, 0.268, 0.19], [-0.134, 0.238, 0.03], [-0.137, 0.24, -0.2]] : [[-0.03, 0.6, 0.17], [-0.06, 0.52, 0.275], [-0.118, 0.255, 0.2], [-0.137, 0.24, -0.2]], 0.0185, { segs: near ? 7 : 4, curve: near ? 2 : 0, ...chrome });
  mb.tube('metal_bare', near ? [[-0.137, 0.24, -0.17], [-0.138, 0.243, -0.26], [-0.142, 0.255, -0.42], [-0.146, 0.277, -0.74], [-0.148, 0.287, -0.88], [-0.149, 0.29, -0.92]] : [[-0.137, 0.24, -0.17], [-0.138, 0.243, -0.27], [-0.148, 0.288, -0.92]], near ? [0.02, 0.04, 0.044, 0.044, 0.036, 0.024] : [0.022, 0.044, 0.036], near ? 10 : 5, { ...chrome, caps: true });
}

/** Tank, seats, boxes and engine from far away. */
export function classicFar(mb) {
  tank.grid(mb, 'car_paint', steps(-0.35 * PI, 1.35 * PI, 5), [-0.1, 0.08, 0.27, 0.4]);
  mb.box('plastic', -0.135, 0.705, -0.3, 0.135, 0.79, 0.04, { color: LEATHER });
  mb.box('plastic', -0.12, 0.745, -0.66, 0.12, 0.82, -0.32, { color: LEATHER });
  extrudeX(mb, 'metal_painted', [[-0.17, 0.25], [0.16, 0.24], [0.2, 0.42], [0.15, 0.66], [0.02, 0.66], [-0.17, 0.43]], -0.09, 0.09, { color: 0x7d7f80 });
  both(mb, () => {
    const box = [[0.48, -0.2], [0.572, -0.34], [0.668, -0.2], [0.572, -0.06]];
    mb.face('car_paint', box.map(([y, z]) => [0.13, y, z]), {});
    mb.face('car_paint', box.map(([y, z]) => [0.1295, y, z]).reverse(), { ao: 0.5 });
  });
  mb.box('interior_dark', -0.07, 0.48, -0.32, 0.07, 0.7, -0.02, { faces: 'xXyZ', ao: 0.5 });
  mudguard(mb, 'car_paint', [0, R, REAR], 0.36, 50 * DEG, 185 * DEG, { width: 0.13, crown: 0, drop: 0, segs: 4, across: 1, inside: 0x3a342c, hem: false });
  mb.box('plastic', -0.035, 0.555, -0.985, 0.035, 0.625, -0.93, { color: INK.tail, faces: 'yZ' });
  mb.box('metal_bare', -0.185, 0.21, -0.92, -0.1, 0.31, 0.02, { color: 0xb4b6b6, faces: 'xXyYzZ' });
  mb.box('plastic', -0.29, 0.44, -0.86, -0.17, 0.7, -0.56, { color: 0x5d5f45 });
}

/** Paint of the lamp housing between the fork legs. */
export function nacelle(mb, lod) {
  const near = lod === 0;
  const shape = hull([[0.36, 0.08, 0.04, 0.085, 0.92, 2.6], [0.44, 0.1, 0.066, 0.1, 0.915, 2.5], [0.53, 0.1, 0.082, 0.098, 0.905, 2.3], [0.575, 0.094, 0.092, 0.094, 0.9, 2.05], [0.579, 0.086, 0.084, 0.086, 0.9, 2.05]]);
  shape.grid(mb, 'metal_painted', steps(0, 2 * PI, near ? 14 : 8), near ? [0.36, 0.4, 0.45, 0.51, 0.55, 0.575, 0.579] : [0.36, 0.45, 0.575], { color: 0x1a1b1d });
  mb.face('metal_painted', steps(0, 2 * PI, near ? 14 : 8).slice(0, -1).map((w) => shape.at(w, 0.36)).reverse(), { color: 0x1a1b1d });
  return translation(0, 0.9, 0.578);
}

