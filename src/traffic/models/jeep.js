// Boxy utility vehicle on a ladder frame: upright screen, black grille with upright bars,
// heavy bumpers, flared arches, side steps, rails on the roof, two benches along the sides at the back.

import { add } from '../../shared/mesh_builder.js';
import { RigBuilder, arc, both, pipe, roundedBox, turnedX } from '../form.js';
import { SPECS } from '../specs.js';
import { Shell, bench, cabinCharms, cabinFloor, carShell, carWheels, dashboard, doors, lidLines, opening, pedals, plainMirrors, plateBehind, platesOn, seat, steeringWheel, wiper } from './car_body.js';
import { INK, blockLamp, headlamp, strap, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, seats } = SPECS.jeep;
const [{ at: HIP, hands, feet }] = seats;
const SHAPE = {
  path: [
    [1.9, 0.42], [1.965, 0.46, 0.03], [1.972, 0.655, 0.03], [1.895, 0.69, 0.02], [1.88, 1.03, 0.05], [1.79, 1.105, 0.08],
    [0.93, 1.175, 0.05], [0.6, 1.73, 0.1], [0.1, 1.795, 0.4], [-1.25, 1.795, 0.3], [-1.86, 1.77, 0.1], [-1.9, 1.17, 0.06],
    [-1.905, 0.7, 0.02], [-1.965, 0.665, 0.03], [-1.965, 0.47, 0.03], [-1.9, 0.42],
  ],
  width: 0.832,
  tumble: [[0.42, 0.985], [0.52, 1], [1.1, 1], [1.19, 0.985], [1.75, 0.885], [1.85, 0.855]],
  plan: [[2.0, 0.92], [1.88, 0.965], [1.6, 0.995], [1.2, 1], [-1.8, 1], [-1.97, 0.985]],
  crown: [[0, 0.015], [2, 0.022], [3, 0.03], [5, 0.035], [6, 0.03], [7, 0.035], [9, 0.035], [10, 0.025], [15, 0.022]],
  power: 7,
};
const ARCHES = [{ z: REAR, y: R, r: 0.42 }, { z: FRONT, y: R, r: 0.42 }];
const BLACK = 0x232426;
const GREY = 0x4a4d50;
const PAINT = worn({ high: 1.05, low: 0.42, most: 0.36 });
const paint = (_u, _v, p) => PAINT(0, 0, p);
const CUTS = [
  [[-1, -0.95, -0.82, -0.45, 0, 0.45, 0.82, 0.95, 1], [-1.86, 0.9, 1.5, 1.7, 1.83], [0.52, 0.68, 1.1, 1.18, 1.45]],
  [[-1, -0.85, 0.85, 1], [1.6], [1.14]],
  [[-1, 1], [], [1.16]],
];
const WINDOWS = [
  [[0.79, 1.2], [-0.06, 1.2], [-0.06, 1.68], [0.52, 1.66]],
  [[-0.17, 1.2], [-0.93, 1.2], [-0.93, 1.68], [-0.17, 1.68]],
  [[-1.05, 1.2], [-1.78, 1.2], [-1.75, 1.67], [-1.05, 1.68]],
];

function body(mb, lod) {
  const near = lod === 0;
  const shell = new Shell(SHAPE, lod);
  shell.cuts(...CUTS[lod]);
  const { over, u } = shell;
  carShell(mb, shell, {
    screen: { path: [6, 7], ring: [[0.05, -0.91], [0.05, 0.91], [-0.05, 0.9], [-0.05, -0.9]], r: 0.05, seal: 0.022 },
    back: { path: [10, 11], ring: [[0.09, -0.78], [0.09, 0.78], [-0.05, 0.78], [-0.05, -0.78]], r: 0.05, seal: 0.02 },
    windows: WINDOWS,
    arches: ARCHES,
    sill: 0.71,
    tint: paint,
    lining: 0x9b978c,
    corner: 0.04,
    pillars: [[[-0.075, 1.21], [-0.155, 1.21], [-0.155, 1.67], [-0.075, 1.67]]],
  });
  const lift = near ? 0.0045 : undefined;
  const band = (i, j, y0, y1, w, o = {}) => shell.inlay(mb, 'over', [[shell.level(i, j, y0), -w], [shell.level(i, j, y0), w], [shell.level(i, j, y1), w], [shell.level(i, j, y1), -w]], o.material ?? 'plastic', o.color ?? BLACK, { lift, ...o });
  // Front: grille with bars, square lamps with orange corners, dark lower part of the bumper.
  band(3, 4, 0.755, 0.985, 0.55, { material: 'interior_dark', color: 0x707070, rim: near ? 0x2c2d30 : null, width: 0.02 });
  for (const s of [-1, 1]) {
    const [a, b] = [shell.level(3, 4, 0.76), shell.level(3, 4, 0.98)];
    const lamp = [[a, s * 0.585], [a, s * 0.86], [b, s * 0.86], [b, s * 0.585]];
    shell.inlay(mb, 'over', near ? opening(lamp, 0.02) : lamp, 'metal_bare', 0xe6ebee, { lift, rim: BLACK });
    shell.inlay(mb, 'over', [[a, s * 0.88], [a, s * 0.997], [b, s * 0.997], [b, s * 0.88]], 'plastic', INK.amber, { lift });
    if (near) headlamp(mb, over.place((a + b) / 2, s * 0.722, 0.009), { r: 0.075, back: 0 }, 0);
    if (near) headlamp(mb, over.place(shell.level(1, 2, 0.565), s * 0.76, 0.002), { r: 0.045, back: 0 }, 0);
  }
  if (near) {
    const [a, b] = [shell.level(3, 4, 0.765), shell.level(3, 4, 0.975)];
    for (let i = 0; i < 9; i++) over.line(mb, 'plastic', shell.onStrip([[a, -0.48 + i * 0.12], [b, -0.48 + i * 0.12]]), 0.028, { lift: 0.0115, color: 0x3a3c3f });
  }
  band(1, 2, 0.475, 0.54, 0.5, { material: 'interior_dark', color: 0x707070 });
  platesOn(mb, over, shell.level(1, 2, 0.605), 0.34, 0.105, INK.plateYellow, lod, { out: 0.01 });
  // Rear: upright lamps at the corners, dark bumper with a step.
  for (const s of [-1, 1]) {
    const [a, m, b] = [1.08, 0.93, 0.76].map((y) => shell.level(11, 12, y));
    shell.inlay(mb, 'over', [[a, s * 0.82], [a, s * 0.975], [m, s * 0.975], [m, s * 0.82]], 'plastic', INK.tail, { lift, rim: BLACK, width: 0.008 });
    shell.inlay(mb, 'over', [[m, s * 0.82], [m, s * 0.975], [b, s * 0.975], [b, s * 0.82]], 'plastic', near ? 0xd9822a : 0xc4553a, { lift, rim: BLACK, width: 0.008 });
  }
  band(13, 14, 0.62, 0.52, 0.93, { color: GREY });
  platesOn(mb, over, shell.level(11, 12, 0.83), 0.34, 0.105, INK.plateYellow, lod, { out: 0.01 });
  both(mb, () => {
    // Coloured bands along the side, dark plastic along the sill.
    const x0 = lod === 2 ? 0.93 : 0.9;
    shell.inlay(mb, 'side', [[x0, 0.94], [-0.4, 0.93], [-1.89, 1.0], [-1.89, 1.045], [-0.4, 0.985], [x0, 0.955]].reverse(), 'metal_painted', 0x7a2f2c, { lift: near ? 0.003 : undefined });
    if (lod < 2) shell.inlay(mb, 'side', [[0.9, 0.9], [-0.4, 0.885], [-0.86, 0.895], [-0.86, 0.915], [-0.4, 0.905], [0.9, 0.912]].reverse(), 'metal_painted', GREY, { lift: near ? 0.003 : undefined });
    shell.inlay(mb, 'side', [[1.88, 0.62], [1.96, 0.6], [1.955, 0.5], [1.8, 0.5]], 'plastic', GREY, { lift: near ? 0.003 : undefined });
    const z1 = FRONT - 0.44;
    const z0 = REAR + 0.44;
    if (near) {
      // Side step on brackets.
      roundedBox(mb, 'plastic', 0.76, 0.375, z0 + 0.02, 0.87, 0.405, z1 - 0.02, 0.01, { color: 0x26272a });
      for (let i = 0; i < 9; i++) mb.box('plastic', 0.785, 0.405, z0 + 0.12 + i * 0.185, 0.855, 0.4085, z0 + 0.2 + i * 0.185, { color: 0x3b3d40, faces: 'xXyzZ' });
      for (const t of [0.15, 0.5, 0.85]) strap(mb, 'metal_painted', [0.7, 0.44, z0 + (z1 - z0) * t], [0.8, 0.38, z0 + (z1 - z0) * t], 0.03, 0.012, { color: 0x1d1e20 });
    } else if (lod === 1) mb.box('plastic', 0.76, 0.37, z0 + 0.02, 0.87, 0.405, z1 - 0.02, { color: 0x26272a, faces: 'xyYzZ' });
    // Rails on the roof.
    if (near) {
      const p = (z) => [0.61, 1.862, z];
      pipe(mb, 'metal_painted', [[0.615, 1.8, 0.0], add(p(-0.08), [0, 0, 0]), p(-0.9), p(-1.66), [0.61, 1.785, -1.76]], 0.0125, { segs: 6, color: BLACK });
      for (const z of [-0.62, -1.18]) mb.tube('metal_painted', [[0.612, 1.8, z], p(z)], 0.01, 5, { color: BLACK });
    } else mb.box('metal_painted', 0.6, lod === 1 ? 1.84 : 1.82, -1.7, 0.625, 1.868, -0.05, { color: BLACK, faces: lod === 1 ? 'xXyzZ' : 'xXy' });
  });
  if (near) for (const z of [-0.62, -1.18]) mb.tube('metal_painted', [[0.61, 1.858, z], [-0.61, 1.858, z]], 0.01, 5, { color: BLACK });
  return shell;
}

function outsideDetails(mb, shell) {
  const { over, side, u } = shell;
  for (const s of [-1, 1]) lidLines(mb, shell, [[[4, 0.03, s * 0.9], [5, 0.04, s * 0.9], [6, -0.03, s * 0.92]]]);
  lidLines(mb, shell, [[[4, 0.03, -0.9], [4, 0.03, 0.9]], [[10, 0.03, -0.86], [10, 0.03, 0.86]], [[10, 0.03, 0.86], [12, -0.02, 0.805]], [[10, 0.03, -0.86], [12, -0.02, -0.805]]]);
  shell.inlay(mb, 'over', [[u[6] - 0.06, -0.8], [u[6] - 0.06, 0.8], [u[6] - 0.02, 0.8], [u[6] - 0.02, -0.8]], 'plastic', 0x1f2022, { lift: 0.0035 });
  for (const [a, b] of [[-0.7, -0.14], [0.02, 0.6]]) wiper(mb, over, [u[6] + 0.012, a], [u[6] + 0.3, b]);
  shell.scraped(mb, [[1, -0.24, 0.7, -0.78, 0.722, 0.024], [-1, 0.78, 0.63, 0.12, 0.6, 0.03]]);
  // Rear door: handle, hinges.
  roundedBox(mb, 'plastic', 0.42, 0.96, -1.965, 0.56, 1.0, -1.925, 0.01, { color: BLACK });
  for (const y of [0.85, 1.35]) roundedBox(mb, 'metal_painted', -0.72, y, -1.935, -0.6, y + 0.05, -1.895, 0.008, { color: BLACK });
  doors(mb, shell, {
    gaps: [
      [[0.9, 0.45], [0.9, 1.15], [0.55, 1.705], [-0.115, 1.72], [-0.115, 0.45], [0.9, 0.45]],
      [[-0.115, 1.72], [-0.985, 1.72], [-0.985, 0.72], [-0.86, 0.52], [-0.84, 0.45], [-0.115, 0.45]],
    ],
    handles: [[0.03, 1.075], [-0.84, 1.075]],
    mirror: { at: [0.76, 1.2], reach: 0.03, w: 0.12, h: 0.17, stalk: true },
    indicator: [1.05, 0.98],
    arches: ARCHES,
    paint: BLACK,
    lip: 0.03,
  });
  both(mb, () => {
    // Wide flares over the wheels, hinges of the doors.
    for (const a of ARCHES) side.bead(mb, 'car_paint', shell.onSide(arc(a.z, a.y, a.r + 0.034, 0.12, Math.PI - 0.12, 11)), 0.06, 0.034, { closed: false, color: 0xe4e4e4 });
    for (const [z, y] of [[0.905, 0.62], [0.905, 1.02], [-0.11, 0.62], [-0.11, 1.02]]) mb.within(side.place(z, y, 0.002), () => mb.box('metal_painted', -0.035, -0.018, 0, 0.035, 0.018, 0.018, { color: 0x2f3134, faces: 'xXyYz' }));
  });
  shell.gap(mb, [[-1.6, 0.8], [-1.74, 0.8], [-1.74, 0.93], [-1.6, 0.93], [-1.6, 0.8]], 0.006);
  // Under it: frame, axles, exhaust.
  both(mb, () => mb.box('metal_painted', 0.36, 0.33, -1.85, 0.43, 0.43, 1.85, { color: 0x232323, ao: 0.6 }));
  for (const z of [FRONT, REAR]) turnedX(mb, 'metal_painted', [0, R, z], [[0.035, -0.6], [0.035, -0.02], [0.11, 0.05], [0.11, 0.15], [0.035, 0.22], [0.035, 0.6]], 8, { color: 0x35322f, smooth: true, ao: 0.6 });
  pipe(mb, 'metal_painted', [[-0.5, 0.36, -0.2], [-0.5, 0.36, -1.5], [-0.52, 0.34, -1.95]], 0.024, { segs: 6, color: 0x6a5a4c, caps: true });
  for (const s of [-1, 1]) blockLamp(mb, over.place(shell.level(13, 14, 0.57), s * 0.55, 0.004), 0.035, 0.1, 0.006, INK.tail);
}

function inside(rig) {
  const mb = rig.body;
  cabinFloor(mb, { y: 0.534, half: 0.77, z: [-1.88, 0.9], wall: [0.62, 1.0, 0.92], lever: [0.86, 0.5], tunnel: 0.06 });
  plateBehind(mb, 0.525, [[-1.86, 0.82], [-1.92, 0.815], [-1.975, 0.805]]);
  mb.box('interior_dark', -0.78, 0.53, -1.9, 0.78, 0.71, -1.885, { faces: 'yz', color: 0x8a8278, ao: 0.4 });
  const cloth = { color: 0x6f6a62, trim: 0x5d5952 };
  for (const x of [HIP[0], -HIP[0]]) seat(mb, [x, HIP[1], HIP[2]], { ...cloth, lean: 0.2, high: 0.56, w: 0.5 });
  bench(mb, 0.83, -0.6, 0.66, { color: cloth.color, lean: 0.2, high: 0.52, deep: 0.46, heads: 2 });
  both(mb, () => {
    // Benches along the sides at the back.
    roundedBox(mb, 'fabric', 0.36, 0.72, -1.82, 0.72, 0.84, -0.98, 0.04, { color: cloth.color });
    roundedBox(mb, 'fabric', 0.66, 0.88, -1.8, 0.74, 1.16, -1.0, 0.03, { color: cloth.color });
    mb.box('interior_dark', 0.4, 0.534, -1.8, 0.7, 0.73, -1.0, { faces: 'xXzZ', color: 0x6b6b6b, ao: 0.4 });
  });
  dashboard(mb, [[1.0, 0.86], [1.0, 1.135], [0.86, 1.145], [0.76, 1.1], [0.74, 0.98], [0.83, 0.86]], 0.72, { color: 0x3b3c3e, dial: [HIP[0], 1.12, 0.75] });
  steeringWheel(rig, hands, { tilt: 32, r: 0.19, foot: [HIP[0], 0.84, 0.86] });
  pedals(mb, feet);
  cabinCharms(mb, { mirror: [0, 1.63, 0.56], visors: [1.69, 0.36], figure: [0.18, 1.142, 0.92] });
}

/** @param {0 | 1 | 2} lod @returns {import('../form.js').Rig} */
export function build(lod) {
  const rig = new RigBuilder('jeep', lod);
  const mb = rig.body;
  const shell = body(mb, lod);
  if (lod === 0) {
    outsideDetails(mb, shell);
    inside(rig);
  } else {
    plainMirrors(mb, lod, [0.83, 1.19, 0.74], [0.95, 1.36, 0.8], BLACK);
    if (lod === 1) both(mb, () => {
      for (const a of ARCHES) shell.side.line(mb, 'car_paint', shell.onSide(arc(a.z, a.y, a.r + 0.03, 0.12, Math.PI - 0.12, 5)), 0.06, { lift: 0.03, color: 0xe4e4e4 });
    });
  }
  carWheels(rig, lod, { front: FRONT, rear: REAR, r: R, x: 0.745, wheel: { w: 0.195, rim: 0.2, kind: 'steel', rimColor: 0xa9acae } });
  return rig.build();
}
