// Minibus: short sloping bonnet, raised roof with luggage rails, big side windows with curtains,
// painted swooshes, sliding door on the left, yellow plates.

import { RigBuilder, both, pipe, roundedBox, steps, turnedX } from '../form.js';
import { SPECS } from '../specs.js';
import { Shell, cabinCharms, cabinFloor, carShell, carWheels, dashboard, doors, handle, lidLines, opening, pedals, plainMirrors, plateBehind, platesOn, seat, steeringWheel, wiper } from './car_body.js';
import { INK, blockLamp, headlamp, strap, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, seats } = SPECS.minibus;
const [{ at: HIP, hands, feet }] = seats;
const SHAPE = {
  path: [
    [2.63, 0.36], [2.7, 0.41, 0.04], [2.715, 0.61, 0.04], [2.655, 0.66, 0.03], [2.615, 0.99, 0.08], [2.48, 1.11, 0.12],
    [2.06, 1.265, 0.06], [1.6, 2.06, 0.16], [1.15, 2.37, 0.3], [0.4, 2.415, 0.5], [-2.3, 2.415, 0.3], [-2.65, 2.32, 0.18],
    [-2.7, 1.3, 0.2], [-2.7, 0.63, 0.02], [-2.73, 0.6, 0.02], [-2.73, 0.4, 0.03], [-2.66, 0.36],
  ],
  width: 0.948,
  tumble: [[0.36, 0.965], [0.55, 1], [1.2, 1], [1.3, 0.99], [2.0, 0.93], [2.3, 0.885], [2.42, 0.85]],
  plan: [[2.74, 0.73], [2.6, 0.82], [2.4, 0.905], [2.1, 0.96], [1.7, 0.99], [1.2, 1], [-2.45, 1], [-2.66, 0.975], [-2.74, 0.945]],
  crown: [[0, 0.02], [3, 0.032], [5, 0.045], [6, 0.05], [7, 0.055], [9, 0.04], [10, 0.04], [12, 0.03], [16, 0.018]],
  power: 6,
};
const ARCHES = [{ z: REAR, y: R, r: 0.43 }, { z: FRONT, y: R, r: 0.43 }];
const BLACK = 0x232426;
const GREY = 0x55585b;
const BLUE = 0x27507f;
const YELLOW = 0xc8983a;
const CURTAIN = 0x8a3040;
const PAINT = worn({ high: 1.2, low: 0.36, most: 0.34 });
const paint = (_u, _v, p) => PAINT(0, 0, p);
const CUTS = [
  [[-1, -0.95, -0.8, -0.35, 0.35, 0.8, 0.95, 1], [-2.62, 1.2, 1.75, 2.1, 2.35, 2.52, 2.63], [0.48, 0.9, 1.24, 1.65, 2.03]],
  [[-1, -0.82, 0.82, 1], [-2.5, 1.4, 2.1, 2.45], [0.6, 1.25]],
  [[-1, 1], [-2.5, 1.7], [1.27]],
];
const WINDOWS = [
  [[1.95, 1.31], [1.08, 1.3], [1.08, 1.97], [1.56, 1.96]],
  [[0.92, 1.3], [-0.12, 1.3], [-0.12, 1.98], [0.92, 1.98]],
  [[-0.25, 1.3], [-1.29, 1.3], [-1.29, 1.98], [-0.25, 1.98]],
  [[-1.42, 1.3], [-2.46, 1.3], [-2.44, 1.97], [-1.42, 1.98]],
];

function body(mb, lod) {
  const near = lod === 0;
  const shell = new Shell(SHAPE, lod);
  shell.cuts(...CUTS[lod]);
  const { over, u } = shell;
  carShell(mb, shell, {
    screen: { path: [6, 7], ring: [[0.05, -0.92], [0.05, 0.92], [-0.02, 0.91], [-0.02, -0.91]], r: 0.07, seal: 0.022 },
    back: { path: [11, 12], ring: [[0.34, -0.785], [0.34, 0.785], [-0.02, 0.785], [-0.02, -0.785]], r: 0.06, seal: 0.02 },
    windows: WINDOWS,
    arches: ARCHES,
    sill: 0.72,
    tint: paint,
    lining: 0xa8a598,
    roof: 0xc9c5b8,
    corner: 0.06,
    pillars: [[[1.065, 1.31], [0.935, 1.31], [0.935, 1.97], [1.065, 1.965]], [[-0.135, 1.31], [-0.235, 1.31], [-0.235, 1.97], [-0.135, 1.97]], [[-1.305, 1.31], [-1.405, 1.31], [-1.405, 1.97], [-1.305, 1.97]]],
    inner: 0.55,
  });
  const lift = near ? 0.0045 : undefined;
  const band = (i, j, y0, y1, w, o = {}) => shell.inlay(mb, 'over', [[shell.level(i, j, y0), -w], [shell.level(i, j, y0), w], [shell.level(i, j, y1), w], [shell.level(i, j, y1), -w]], o.material ?? 'plastic', o.color ?? BLACK, { lift, ...o });
  band(3, 4, 0.725, 0.955, 0.48, { material: 'interior_dark', color: 0x707070, rim: near ? 0x2c2d30 : null, width: 0.02 });
  if (near) for (let i = 0; i < 4; i++) over.line(mb, 'plastic', shell.onStrip([[shell.level(3, 4, 0.76 + i * 0.053), -0.46], [shell.level(3, 4, 0.76 + i * 0.053), 0.46]]), 0.022, { lift: 0.0115, color: 0x8d9194 });
  for (const s of [-1, 1]) {
    const [a, b] = [shell.level(3, 4, 0.72), shell.level(3, 4, 0.96)];
    const lamp = [[a, s * 0.52], [a, s * 0.84], [b, s * 0.84], [b, s * 0.52]];
    shell.inlay(mb, 'over', near ? opening(lamp, 0.02) : lamp, 'metal_bare', 0xe6ebee, { lift, rim: BLACK });
    shell.inlay(mb, 'over', [[a, s * 0.86], [a, s * 0.997], [b, s * 0.997], [b, s * 0.86]], 'plastic', INK.amber, { lift });
    if (near) headlamp(mb, over.place((a + b) / 2, s * 0.68, 0.009), { r: 0.078, back: 0 }, 0);
    // Rear lamps, upright at the corners.
    const [c, d, e] = [1.16, 1.0, 0.8].map((y) => shell.level(12, 13, y));
    shell.inlay(mb, 'over', [[c, s * 0.86], [c, s * 0.975], [d, s * 0.975], [d, s * 0.86]], 'plastic', INK.tail, { lift, rim: BLACK, width: 0.008 });
    shell.inlay(mb, 'over', [[d, s * 0.86], [d, s * 0.975], [e, s * 0.975], [e, s * 0.86]], 'plastic', near ? 0xd9822a : 0xc4553a, { lift, rim: BLACK, width: 0.008 });
  }
  band(1, 2, 0.44, 0.5, 0.6, { material: 'interior_dark', color: 0x707070 });
  if (lod < 2) band(14, 15, 0.57, 0.44, 0.95, { color: GREY });
  // Two rear doors: black seam in the middle of the window.
  if (near) strap(mb, 'car_paint', over.point(u[11] + 0.3, 0, -0.006), over.point(u[12] + 0.01, 0, -0.006), 0.07, 0.024, {});
  else if (lod === 1) shell.inlay(mb, 'over', [[u[11] + 0.1, -0.03], [u[11] + 0.1, 0.03], [u[12] + 0.02, 0.03], [u[12] + 0.02, -0.03]], 'car_paint', 0xffffff);
  platesOn(mb, over, shell.level(1, 2, 0.555), 0.36, 0.105, INK.plateYellow, lod, { out: 0.01 });
  platesOn(mb, over, shell.level(12, 13, 0.82), 0.36, 0.105, INK.plateYellow, lod, { out: 0.01 });

  both(mb, () => {
    // Grey band under the roof, swooshes, dark sill.
    const paintLift = [0.0035, 0.009][lod];
    if (lod < 2) shell.inlay(mb, 'side', [[1.02, 2.09], [1.1, 2.16], [-2.5, 2.16], [-2.54, 2.09]], 'metal_painted', GREY, { lift: paintLift });
    const [tip, y1, y0] = lod === 2 ? [1.36, 0.835, 0.765] : [2.3, 0.78, 0.72];
    shell.inlay(mb, 'side', [[tip, y1], [0.9, 0.86], [-1.2, 1.16], [-2.66, 1.22], [-2.66, 1.06], [-1.1, 1.0], [0.9, 0.79], [tip, y0]].reverse(), 'metal_painted', BLUE, { lift: paintLift });
    if (lod < 2) shell.inlay(mb, 'side', [[1.35, 0.735], [-0.3, 0.85], [-1.5, 0.96], [-2.66, 1.01], [-2.66, 0.95], [-1.5, 0.9], [-0.3, 0.8], [1.35, 0.715]].reverse(), 'metal_painted', YELLOW, { lift: paintLift });
    shell.inlay(mb, 'side', [[2.6, 0.62], [2.69, 0.605], [2.69, 0.46], [2.56, 0.46]], 'plastic', GREY, { lift: paintLift });
    if (lod < 2) shell.inlay(mb, 'side', [[1.38, 0.375], [-1.06, 0.375], [-1.06, 0.44], [1.38, 0.44]], 'plastic', 0x36383b, { lift: near ? 0.004 : undefined });
    // Curtains far away: their colour at the ends of the windows.
    if (lod === 1) for (const [[z1], [z0]] of WINDOWS.slice(1)) for (const z of [z1 - 0.1, z0 + 0.1]) shell.inlay(mb, 'side', [[z + 0.06, 1.33], [z - 0.06, 1.33], [z - 0.06, 1.95], [z + 0.06, 1.95]], 'plastic', 0x59404a, { lift: 0.011 });
    // Rails on the roof.
    if (near) {
      const x = 0.7;
      pipe(mb, 'metal_painted', [[x, 2.42, 0.72], [x, 2.484, 0.6], [x, 2.484, -2.16], [x, 2.42, -2.28]], 0.0125, { segs: 6, color: 0xc4c6c4 });
      for (const z of steps(0.1, -1.7, 3)) mb.tube('metal_painted', [[x, 2.42, z], [x, 2.484, z]], 0.01, 5, { color: 0xc4c6c4 });
    } else mb.box('metal_painted', 0.69, 2.42, -2.2, 0.715, 2.492, 0.66, { color: 0xb4b6b4, faces: lod === 1 ? 'xXyzZ' : 'xXy' });
  });
  if (near) for (const z of steps(0.55, -2.1, 5)) mb.tube('metal_painted', [[0.7, 2.48, z], [-0.7, 2.48, z]], 0.009, 5, { color: 0xc4c6c4 });
  return shell;
}

function outsideDetails(mb, shell) {
  const { over, side, u } = shell;
  for (const s of [-1, 1]) lidLines(mb, shell, [[[4, 0.03, s * 0.88], [5, 0.06, s * 0.88], [6, -0.03, s * 0.9]], [[11, 0.03, s * 0.88], [13, -0.04, s * 0.845]]]);
  lidLines(mb, shell, [[[4, 0.03, -0.88], [4, 0.03, 0.88]], [[11, 0.03, -0.88], [11, 0.03, 0.88]], [[12, 0.03, 0], [13, -0.04, 0]]]);
  shell.inlay(mb, 'over', [[u[6] - 0.05, -0.85], [u[6] - 0.05, 0.85], [u[6] + 0.02, 0.85], [u[6] + 0.02, -0.85]], 'plastic', 0x2b2c2e, { lift: 0.0035 });
  for (const [a, b] of [[-0.74, -0.12], [0.0, 0.62]]) wiper(mb, over, [u[6] + 0.012, a], [u[6] + 0.5, b]);
  doors(mb, shell, {
    gaps: [[[1.0, 0.42], [1.0, 2.03], [1.55, 2.025], [1.6, 1.98], [1.996, 1.28], [2.12, 1.02], [2.17, 0.74], [2.1, 0.72], [1.98, 0.78], [1.7, 0.795], [1.5, 0.67], [1.4, 0.44], [1.0, 0.42]]],
    handles: [[1.12, 1.16]],
    mirror: { at: [1.94, 1.36], reach: 0.05, w: 0.135, h: 0.24, stalk: true },
    indicator: [2.28, 0.98],
    arches: ARCHES,
    paint: BLACK,
    lip: 0.032,
  });
  shell.scraped(mb, [[1, 0.4, 0.6, -0.92, 0.632, 0.03], [1, -2.24, 0.62, -2.6, 0.6, 0.045], [-1, 0.84, 0.52, -0.3, 0.56, 0.036]]);
  both(mb, () => {
    // Quarter window of the front door.
    mb.tube('plastic', [1.305, 1.64, 1.96].map((y) => side.point(1.715, y, -0.006)), 0.015, 4, { color: BLACK });
    for (const z of [0.5, -0.8, -2.45]) mb.within(side.place(z, 0.7, 0.003), () => mb.box('plastic', -0.03, -0.014, 0, 0.03, 0.014, 0.01, { color: INK.amber, faces: 'xXyYz' }));
  });
  // Sliding door on the left with its rail, flap on the right.
  shell.gap(mb, [[0.985, 0.42], [0.985, 2.03], [-0.185, 2.03], [-0.185, 0.42]]);
  side.bead(mb, 'metal_painted', shell.onSide([[-0.2, 1.235], [-1.5, 1.235]]), 0.022, 0.012, { closed: false, color: 0x8f9396 });
  handle(mb, side, 0.86, 1.13, { color: BLACK, w: 0.16 });
  roundedBox(mb, 'plastic', 0.7, 0.33, 0.0, 0.99, 0.36, 0.85, 0.01, { color: 0x2a2b2d });
  handle(mb, over, u[12] + 0.18, 0.12, { color: BLACK });
  for (const s of [-1, 1]) blockLamp(mb, over.place(shell.level(14, 15, 0.505), s * 0.6, 0.004), 0.035, 0.12, 0.006, INK.tail);
  both(mb, () => mb.box('metal_painted', 0.36, 0.29, -2.6, 0.44, 0.4, 2.5, { color: 0x232323, ao: 0.6 }));
  turnedX(mb, 'metal_painted', [0, R, REAR], [[0.038, -0.66], [0.038, -0.14], [0.12, -0.06], [0.12, 0.06], [0.038, 0.14], [0.038, 0.66]], 8, { color: 0x35322f, smooth: true, ao: 0.6 });
  pipe(mb, 'metal_painted', [[-0.5, 0.3, 0.6], [-0.5, 0.31, -2.2], [-0.54, 0.29, -2.72]], 0.027, { segs: 6, color: 0x6a5a4c, caps: true });
}

/** Row of seats: two on the driver's side, one by the door, a gangway between. */
function row(mb, z, wide = false) {
  const blocks = wide ? [[-0.82, 0.82]] : [[-0.84, 0.02], [0.38, 0.84]];
  for (const [a, b] of blocks) {
    roundedBox(mb, 'fabric', a, 0.94, z, b, 1.07, z + 0.42, 0.04, { color: 0x4c5a74 });
    roundedBox(mb, 'fabric', a, 1.04, z - 0.16, b, 1.66, z - 0.04, 0.045, { color: 0x4c5a74 });
    // White covers over the heads.
    mb.box('fabric', a + 0.03, 1.47, z - 0.166, b - 0.03, 1.668, z - 0.034, { color: 0xe4dfd0, faces: 'xXyzZ' });
    mb.box('interior_dark', a + 0.05, 0.656, z + 0.02, b - 0.05, 0.95, z + 0.36, { faces: 'xXzZ', color: 0x5a5a5a, ao: 0.45 });
  }
}

/** Curtain gathered at one end of a window. */
function curtain(mb, shell, z, width) {
  const n = 6;
  const P = steps(0, 1, n).map((t) => [2.0, 1.7, 1.33].map((y, j) => {
    const w = width * [0.95, 0.6, 0.8][j];
    return [shell.half(z, y) - 0.052 - 0.014 * (Math.round(t * n) % 2), y, z + (t - 0.5) * w];
  }));
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) mb.quad('fabric', P[i][j], P[i][j + 1], P[i + 1][j + 1], P[i + 1][j], { color: i % 2 ? CURTAIN : 0x7a2937 });
}

function inside(rig, shell) {
  const mb = rig.body;
  cabinFloor(mb, { y: 0.66, half: 0.87, z: [-2.62, 2.14], wall: [0.7, 2.24, 1.0], lever: [1.06, 1.78], tunnel: 0.02 });
  plateBehind(mb, 0.65, [[-2.6, 0.9], [-2.68, 0.89], [-2.712, 0.88]]);
  for (const x of [HIP[0], -HIP[0]]) seat(mb, [x, HIP[1], HIP[2]], { color: 0x4c5a74, trim: 0x3f4b62, lean: 0.1, high: 0.58, w: 0.5 });
  mb.box('interior_dark', -0.76, 0.66, 1.2, 0.76, 0.86, 1.78, { faces: 'xXyzZ', color: 0x6d675e, ao: 0.5 });
  for (const z of [0.42, -0.42, -1.26]) row(mb, z);
  row(mb, -2.18, true);
  both(mb, () => {
    for (const [[z1], [z0]] of WINDOWS.slice(1)) for (const z of [z1 - 0.07, z0 + 0.07]) curtain(mb, shell, z, 0.17);
    mb.tube('metal_painted', [[0.826, 2.0, 0.95], [0.826, 2.0, -2.5]], 0.006, 4, { color: 0xb9bcbe });
  });
  dashboard(mb, [[2.24, 0.94], [2.24, 1.235], [2.12, 1.25], [2.0, 1.2], [1.97, 1.08], [2.06, 0.94]], 0.8, { color: 0x4a4b4d, dial: [HIP[0], 1.225, 1.98] });
  steeringWheel(rig, hands, { tilt: 48, r: 0.205, foot: [HIP[0], 0.9, 2.12] });
  pedals(mb, feet, { from: 0.08 });
  cabinCharms(mb, { mirror: [0, 1.93, 1.58], visors: [1.985, 1.42], figure: [0.16, 1.243, 2.16] });
}

/** @param {0 | 1 | 2} lod @returns {import('../form.js').Rig} */
export function build(lod) {
  const rig = new RigBuilder('minibus', lod);
  const mb = rig.body;
  const shell = body(mb, lod);
  if (lod === 0) {
    outsideDetails(mb, shell);
    inside(rig, shell);
  } else plainMirrors(mb, lod, [0.94, 1.35, 1.92], [1.075, 1.59, 1.985], BLACK);
  carWheels(rig, lod, { front: FRONT, rear: REAR, r: R, x: 0.838, wheel: { w: 0.195, rim: 0.205, kind: 'steel', rimColor: 0xb2b5b6 } });
  return rig.build();
}
