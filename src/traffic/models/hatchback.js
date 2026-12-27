// Compact hatchback of today with five doors: short high bonnet, fast windscreen, belt line that climbs to a small quarter light,
// lamps drawn back into the wings, a lip over the rear window. Two trims of the same body: the plain one on steel wheels
// with covers, black handles and mirrors; the better one on cast wheels, with black cladding and rails on the roof.
// White plates without a number, a deity's garland at the mirror, dust up to the belt line.

import { add } from '../../shared/mesh_builder.js';
import { RigBuilder, both, pipe, roundedBox, steps } from '../form.js';
import { SPECS } from '../specs.js';
import { bench, cabinCharms, cabinFloor, carShell, dashboard, handle, lidLines, opening, pedals, plateBehind, platesOn, seat, steeringWheel, wiper } from './car_body.js';
import { PressedShell, archShade, crease, projector, pullHandle, rearLip, roadWheels, roofRail, shellMirror, slats, within } from './car_trim.js';
import { INK, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, seats } = SPECS.hatchback;
const [{ at: HIP, hands, feet }] = seats;
const ARCH = 0.335;
const ARCHES = [{ z: REAR, y: R, r: ARCH }, { z: FRONT, y: R, r: ARCH }];
const [SHOULDER, SKIRT] = [0.832, 0.375]; // heights of the two creases along the doors

/** How the sides are pressed: a shoulder below the windows, a hollow in the doors, a crease over the sill, wheel arches that stand out. */
function press(z, y) {
  const along = within(z, -1.3, 1.2, 0.35);
  const doors = within(z, -0.72, 0.62, 0.2);
  let x = along * 0.0085 * crease(y, SHOULDER, 0.15, 0.05) + doors * (0.007 * crease(y, SKIRT, 0.1, 0.13) - 0.009 * Math.max(0, 1 - ((y - 0.6) / 0.17) ** 2));
  for (const a of ARCHES) {
    const d = Math.hypot(z - a.z, y - a.y) - a.r;
    if (d < 0.1) x += 0.009 * (1 - Math.max(0, d) / 0.1) ** 2;
  }
  return x;
}

const SHAPE = {
  path: [
    [1.645, 0.225], [1.725, 0.28], [1.768, 0.42, 0.08], [1.766, 0.58], [1.738, 0.735, 0.07], [1.645, 0.868, 0.1],
    [0.985, 1.015, 0.05], [0.33, 1.436, 0.16], [-0.3, 1.503, 0.5], [-1.28, 1.468, 0.3], [-1.475, 1.428, 0.04], [-1.655, 1.04, 0.07],
    [-1.712, 0.82], [-1.722, 0.665], [-1.768, 0.6], [-1.752, 0.31, 0.06], [-1.67, 0.225],
  ],
  width: 0.786,
  tumble: [[0.2, 0.935], [0.3, 0.975], [0.42, 0.993], [0.55, 1], [0.76, 1], [0.86, 0.99], [0.97, 0.955], [1.42, 0.79], [1.55, 0.755]],
  plan: [[1.8, 0.62], [1.74, 0.745], [1.66, 0.85], [1.56, 0.923], [1.42, 0.97], [1.2, 0.993], [0.6, 1], [-1, 1], [-1.38, 0.99], [-1.56, 0.958], [-1.66, 0.9], [-1.74, 0.82], [-1.78, 0.75]],
  crown: [[0, 0.033], [2, 0.05], [4, 0.05], [5, 0.045], [6, 0.05], [7, 0.055], [8, 0.043], [10, 0.045], [12, 0.045], [16, 0.04]],
  power: 4,
  press,
};
const BLACK = 0x232426;
const PAINT = worn({ high: 0.7, low: 0.22, most: 0.26 });
const paint = (_u, _v, p) => PAINT(0, 0, p);
const CUTS = [
  [
    [-1, -0.92, -0.6, 0, 0.6, 0.92, 1],
    [-1.68, -1.58, -1.45, -0.94, -0.72, 0.62, 1.44, 1.56, 1.66],
    [SKIRT, 0.5, 0.645, 0.75, SHOULDER, SHOULDER + 0.016, 0.95],
  ],
  [[-1, -0.84, 0.84, 1], [-1.62, -1.38, 0.75, 1.38, 1.58, 1.69], [0.55, SHOULDER, 0.9]],
  [[-1, 1], [-1.35, 1.35], [0.9]],
];
const WINDOWS = [
  [[0.79, 0.985], [-0.2, 0.985], [-0.2, 1.405], [0.29, 1.382]],
  [[-0.29, 0.985], [-0.95, 0.99], [-1.045, 1.06], [-0.985, 1.392], [-0.29, 1.405]],
  [[-1.135, 1.072], [-1.385, 1.112], [-1.3, 1.345], [-1.085, 1.38]],
];
/** Everything black between the panes of the doors. */
const PILLARS = [
  [[-0.213, 0.978], [-0.277, 0.978], [-0.277, 1.412], [-0.213, 1.412]],
  [[-1.058, 1.066], [-1.121, 1.074], [-1.072, 1.382], [-0.998, 1.39]],
];

/** What the two trims differ in. */
const TRIMS = [
  { wheel: { w: 0.155, rim: 0.182, style: 'cover' }, fitting: ['plastic', 0x1f2022], clad: false, bar: 0x5d6164 },
  { wheel: { w: 0.155, rim: 0.196, style: 'cast' }, fitting: ['car_paint', 0xffffff], clad: true, bar: 0xc9cdd0 },
];
export const LOOKS = TRIMS.length;
/** Of sixty cars so many have each trim. */
export const SHARES = [36, 24];

/** Lamps on the corners: a dark housing with something in it below a pane, all of it running round from the front into the wing. */
function lamps(mb, shell, lod) {
  const near = lod === 0;
  const { over } = shell;
  const [f0, f1] = [shell.level(3, 4, 0.708), shell.level(4, 5, 0.832)];
  const [t0, t1] = [shell.level(10, 11, 1.075), shell.level(12, 13, 0.79)];
  both(mb, () => {
    const front = shell.wrapped(f0, f1, [[f0 + 0.012, 0.66], [f1 - 0.012, 0.6]], lod === 2 ? [[1.34, 0.85]] : [[1.56, 0.728], [1.34, 0.842], [1.365, 0.86], [1.56, 0.858]]);
    const rear = shell.wrapped(t0, t1, lod === 2 ? [[t0, 0.84], [t1, 0.6]] : near ? [[t0 + 0.012, 0.9], [t0 + 0.15, 0.84], [t0 + 0.175, 0.62], [t1 - 0.012, 0.6]] : [[t0 + 0.012, 0.88], [t0 + 0.16, 0.8], [t0 + 0.18, 0.62], [t1 - 0.012, 0.6]], lod === 2 ? [[-1.5, 1.05], [-1.52, 0.8]] : [[-1.5, 1.075], [-1.47, 0.9], [-1.53, 0.79]]);
    if (!near) {
      const lift = lod === 1 ? 0.006 : 0.012;
      shell.lay(mb, front, 'metal_bare', lod === 1 ? 0xaeb6bc : 0xb9c1c6, lift);
      shell.lay(mb, rear, 'plastic', INK.tail, lift);
      if (lod === 1) shell.inlay(mb, 'side', [[1.5, 0.79], [1.38, 0.838], [1.4, 0.852], [1.5, 0.85]], 'plastic', INK.amber, { lift: 0.009 });
      return;
    }
    // Front: black housing, two lenses, a strip of light along the lower edge, amber at the end in the wing.
    shell.lay(mb, front, 'plastic', 0x2f3234, 0.0022);
    for (const [v, r, up] of [[0.75, 0.04, 0.004], [0.9, 0.034, 0.006]]) projector(mb, over.place((f0 + f1) / 2 + up, v, 0.0024), r);
    over.trim(mb, 'metal_bare', [[[f0 + 0.022, 0.675], [f0 + 0.012, 0.992], [f0 + 0.028, 0.992], [f0 + 0.036, 0.672]]], shell.at, shell.vs, { lift: 0.0062, color: 0xf4f7f9 });
    shell.inlay(mb, 'side', [[1.68, 0.722], [1.565, 0.742], [1.45, 0.8], [1.46, 0.81], [1.57, 0.757], [1.68, 0.738]], 'metal_bare', 0xf4f7f9, { lift: 0.0062 });
    shell.inlay(mb, 'side', [[1.54, 0.79], [1.4, 0.842], [1.41, 0.852], [1.54, 0.848]], 'plastic', INK.amber, { lift: 0.006 });
    shell.inlay(mb, 'side', [[1.66, 0.76], [1.57, 0.78], [1.565, 0.846], [1.64, 0.838]], 'metal_bare', 0xbfc7cc, { lift: 0.0045 });
    shell.lay(mb, front, 'glass_clear', 0xffffff, 0.0125);
    shell.joint(mb, front, 0.0075);
    // Rear: dark red all over, a brighter hook of light, amber and white blocks below.
    shell.lay(mb, rear, 'plastic', 0x8c1512, 0.003);
    over.trim(mb, 'plastic', [[[t0 + 0.03, 0.925], [t0 + 0.17, 0.885], [t0 + 0.2, 0.645], [t0 + 0.222, 0.64], [t0 + 0.2, 0.93], [t0 + 0.03, 0.965]]], shell.at, shell.vs, { lift: 0.0065, color: 0xd6231b });
    over.trim(mb, 'plastic', [[[t0 + 0.232, 0.8], [t0 + 0.232, 0.97], [t1 - 0.016, 0.97], [t1 - 0.016, 0.8]]], shell.at, shell.vs, { lift: 0.0065, color: 0xd9791c });
    over.trim(mb, 'plastic', [[[t0 + 0.236, 0.64], [t0 + 0.232, 0.78], [t1 - 0.016, 0.78], [t1 - 0.016, 0.64]]], shell.at, shell.vs, { lift: 0.0065, color: 0xe6e3dc });
    shell.inlay(mb, 'side', [[-1.52, 1.05], [-1.5, 0.92], [-1.52, 0.915], [-1.6, 0.92], [-1.6, 1.05]], 'plastic', 0xc01f18, { lift: 0.006 });
    shell.lay(mb, rear, 'glass_clear', 0xffffff, 0.0115);
    shell.joint(mb, rear, 0.0065);
  });
}

function body(mb, lod, trim) {
  const near = lod === 0;
  const shell = new PressedShell(SHAPE, lod);
  shell.cuts(...CUTS[lod]);
  const { over, u } = shell;
  carShell(mb, shell, {
    screen: { path: [6, 7], ring: [[0.055, -0.9], [0.055, 0.9], [-0.05, 0.885], [-0.05, -0.885]], seal: 0.02 },
    back: { path: [10, 11], ring: [[0.05, -0.82], [0.05, 0.82], [-0.045, 0.85], [-0.045, -0.85]], r: 0.07, seal: 0.02 },
    windows: WINDOWS,
    arches: ARCHES,
    sill: 0.78,
    tint: paint,
    lining: 0x8f8a80,
    corner: 0.035,
    pillars: PILLARS,
  });
  lamps(mb, shell, lod);
  const lift = [0.0035, 0.005, 0.012][lod];
  const black = (ring, o = {}) => shell.inlay(mb, 'over', near && o.round ? opening(ring, o.round) : ring, o.material ?? 'plastic', o.color ?? BLACK, { lift: o.lift ?? lift });
  // Front: band between the lamps, wide mouth in the bumper with the plate over it, dark lip near the ground.
  const [g0, g1] = [shell.level(3, 4, 0.725), shell.level(4, 5, 0.802)];
  black([[g0, -0.655], [g0, 0.655], [g1, 0.605], [g1, -0.605]]);
  const [m0, m1] = [shell.level(1, 2, 0.318), shell.level(2, 3, 0.505)];
  black([[m0, -0.66], [m0, 0.66], [m1, 0.5], [m1, -0.5]], { material: 'interior_dark', color: 0x8a8a8a, round: 0.035 });
  if (lod < 2) black([[0.004, -0.96], [0.004, 0.96], [shell.level(0, 1, 0.272), 0.96], [shell.level(0, 1, 0.272), -0.96]]);
  platesOn(mb, over, shell.level(2, 3, 0.575), 0.42, 0.1, INK.plateWhite, lod, { out: 0.007 });
  // Rear: dark foot of the bumper, hollow with the plate in the hatch.
  const [b0, b1] = [shell.level(14, 15, 0.43), shell.level(15, 16, 0.24)];
  black([[b0, -0.7], [b0, 0.7], [b1, 0.8], [b1, -0.8]], { round: 0.03 });
  const [p0, p1] = [shell.level(12, 13, 0.808), shell.level(12, 13, 0.684)];
  if (near) black([[p0, -0.36], [p0, 0.36], [p1, 0.33], [p1, -0.33]], { round: 0.02 });
  platesOn(mb, over, (p0 + p1) / 2 + 0.006, 0.42, 0.1, INK.plateWhite, lod, { out: 0.011 });
  rearLip(mb, shell, { from: u[10] - 0.1, to: u[10] + 0.025, half: 0.9, out: 0.17, drop: 0.028, thick: 0.02 });
  if (lod === 2) return shell;
  both(mb, () => {
    // Dark sill between the wheels, higher on the clad one; cladding round the arches is in outsideDetails().
    const top = trim.clad ? 0.345 : 0.272;
    const [z0, z1] = [REAR + ARCH + 0.02, FRONT - ARCH - 0.02];
    shell.inlay(mb, 'side', [[z1, 0.232], [z0, 0.232], [z0, top], [z1, top]], 'plastic', BLACK, { lift });
    if (!near) {
      const [z, y] = [0.735, 0.985];
      mb.box(trim.fitting[0], 0.755, y + 0.005, z - 0.012, 0.885, y + 0.105, z + 0.062, { color: trim.fitting[1], faces: 'xXyYzZ' });
      if (trim.clad) for (const a of ARCHES) shell.side.line(mb, 'plastic', shell.onSide(shell.outline([a]).slice(shell.line.length).map(([z, y]) => [a.z + ((z - a.z) * (a.r + 0.01)) / a.r, Math.max(0.25, a.y + ((y - a.y) * (a.r + 0.01)) / a.r)])), 0.036, { lift: 0.006, color: BLACK });
    }
  });
  return shell;
}

function outsideDetails(mb, shell, trim) {
  const { over, side, u } = shell;
  const [material, color] = trim.fitting;
  // Front: thin bright bar in the band, slats in the mouth, fog lamps in black corners.
  const [g0, g1] = [shell.level(3, 4, 0.725), shell.level(4, 5, 0.802)];
  over.bead(mb, 'metal_bare', shell.onStrip([[g0 + 0.026, -0.6], [g0 + 0.026, 0.6]]), 0.012, 0.007, { closed: false, color: trim.bar, lift: 0.003 });
  slats(mb, shell, [g0 + 0.036, g1 - 0.006], 0.59, 2, { lift: 0.0065, width: 0.007, color: 0x55585b });
  const [m0, m1] = [shell.level(1, 2, 0.318), shell.level(2, 3, 0.505)];
  slats(mb, shell, [m0 + 0.012, m1 - 0.012], (q) => 0.63 - (0.15 * (q - m0)) / (m1 - m0), 4, { lift: 0.0085, width: 0.014, color: 0x3b3d40 });
  both(mb, () => {
    const fog = [[m0 + 0.02, 0.735], [m0 + 0.012, 0.9], [m0 + 0.13, 0.93], [m0 + 0.155, 0.7]];
    shell.inlay(mb, 'over', opening(fog, 0.02), 'plastic', BLACK, { lift: 0.0035 });
    projector(mb, over.place(m0 + 0.077, 0.815, 0.0038), 0.036, { ring: 0x8f9498, glass: 0xd7dde1 });
    // Reflector low in the rear bumper.
    const b = shell.level(14, 15, 0.485);
    shell.inlay(mb, 'over', [[b - 0.012, 0.72], [b - 0.012, 0.9], [b + 0.012, 0.9], [b + 0.012, 0.72]], 'plastic', INK.tail, { lift: 0.005 });
    // Bonnet and hatch: the joints that run lengthwise.
    lidLines(mb, shell, [[[5, -0.03, 0.905], [5, 0.12, 0.915], [6, -0.02, 0.925]], [[10, 0.03, 0.945], [11, 0, 0.945], [11, 0.02, 0.9]], [[12, 0.02, 0.58], [13, -0.01, 0.58]]]);
  });
  lidLines(mb, shell, [[[5, -0.03, -0.905], [5, -0.03, 0.905]], [[13, -0.01, -0.95], [13, -0.01, 0.95]]]);
  // Cowl, wipers in front and behind, handle over the plate, small emblem-free cap in the grille band.
  shell.inlay(mb, 'over', [[u[6] - 0.012, -0.92], [u[6] - 0.012, 0.92], [u[6] + 0.045, 0.905], [u[6] + 0.045, -0.905]], 'plastic', BLACK, { lift: 0.003 });
  for (const [a, b] of [[-0.62, 0.02], [0.1, 0.66]]) wiper(mb, over, [u[6] + 0.014, a], [u[6] + 0.2, b]);
  wiper(mb, over, [u[11] - 0.025, 0], [u[11] - 0.07, -0.5]);
  over.bead(mb, material, shell.onStrip([[shell.level(12, 13, 0.815), -0.4], [shell.level(12, 13, 0.815), 0.4]]), 0.026, 0.014, { closed: false, color });
  const foot = trim.clad ? 0.352 : 0.292; // lower edge of the doors, just above the dark sill
  both(mb, (_mb, s) => {
    for (const g of [
      [[0.72, foot], [0.735, 0.6], [0.815, 0.965], [0.345, 1.418], [-0.245, 1.442], [-0.245, 0.96], [-0.235, foot], [0.72, foot]],
      [[-0.245, 1.442], [-1.02, 1.428], [-1.09, 1.05], [-1.06, 0.8], [-0.965, 0.56], [-0.9, 0.42], [-0.9, foot], [-0.235, foot]],
      [[0.815, 0.965], [0.985, 0.985]],
      [[1.5, 0.738], [1.385, 0.55]],
      [[-1.715, 0.69], [-1.63, 0.682], [-1.553, 0.555]],
    ]) shell.gap(mb, g, 0.0065);
    // Black rubber below the panes, one line from the mirror to the quarter light.
    side.bead(mb, 'plastic', shell.onSide([[0.82, 0.972], [-0.95, 0.976], [-1.075, 1.052], [-1.39, 1.1]]), 0.02, 0.008, { closed: false, color: 0x18191b });
    for (const z of [-0.095, -0.84]) (trim.clad ? pullHandle(mb, shell, z, 0.795, { material, color }) : handle(mb, side, z, 0.79, { color, material, w: 0.15 }));
    const [mz, my] = [0.725, 0.985];
    shellMirror(mb, [shell.half(mz, my) - 0.004, my, mz], { w: 0.125, h: 0.098, reach: 0.012, material, color });
    for (const a of ARCHES) {
      const ring = steps(0.06, Math.PI - 0.06, 18).map((w) => [a.z + (a.r + (trim.clad ? 0.016 : 0.004)) * Math.cos(w), a.y + (a.r + (trim.clad ? 0.016 : 0.004)) * Math.sin(w)]);
      side.bead(mb, trim.clad ? 'plastic' : 'car_paint', shell.onSide(ring), trim.clad ? 0.044 : 0.02, trim.clad ? 0.009 : 0.006, { closed: false, color: trim.clad ? BLACK : 0xededed });
      mb.box('rubber', shell.half(a.z, 0.4) - 0.2, a.y - 0.15, a.z - a.r - 0.012, shell.half(a.z, 0.4) - 0.045, a.y + 0.02, a.z - a.r - 0.004, { ao: 0.7, color: 0xe6ddcf });
    }
    if (trim.clad) roofRail(mb, shell, [u[8] - 0.36, u[9] - 0.02], 0.88, { height: 0.03 });
    else if (s > 0) shell.gap(mb, [[-1.3, 0.72], [-1.42, 0.72], [-1.42, 0.79], [-1.3, 0.79], [-1.3, 0.72]], 0.006); // fuel flap
  });
  shell.scraped(mb, trim.clad ? [[-1, -1.46, 0.52, -1.62, 0.505, 0.035]] : [[1, -0.36, 0.56, -0.8, 0.575, 0.018], [-1, 0.56, 0.48, 0.08, 0.466, 0.024], [-1, 1.5, 0.52, 1.66, 0.505, 0.035]]);
  pipe(mb, 'metal_painted', [[-0.38, 0.2, -1.25], [-0.38, 0.215, -1.6], [-0.38, 0.205, -1.765]], 0.02, { segs: 6, color: 0x5a5049, caps: true });
  // Short aerial at the back of the roof.
  mb.tube('plastic', [over.point(u[9] - 0.12, 0), add(over.point(u[9] - 0.12, 0), [0, 0.006, -0.02]), add(over.point(u[9] - 0.12, 0), [0, 0.029, -0.14])], [0.011, 0.007, 0.003], 5, { color: 0x1b1c1e });
}

function inside(rig, shell, trim) {
  const mb = rig.body;
  const cloth = trim.clad ? { color: 0x54555a, trim: 0x45464a } : { color: 0x7f7a70, trim: 0x68645b };
  cabinFloor(mb, { y: 0.284, half: 0.71, z: [-0.92, 0.76], wall: [0.48, 0.96, 0.68], lever: [0.56, 0.36] });
  for (const x of [HIP[0], -HIP[0]]) seat(mb, [x, HIP[1], HIP[2]], { ...cloth, lean: 0.36, high: 0.55 });
  bench(mb, 0.535, -0.78, 0.6, { color: cloth.color, lean: 0.36, high: 0.5, deep: 0.46, heads: 2 });
  mb.box('plastic', -0.6, 0.93, -1.56, 0.6, 0.95, -1.08, { color: 0x3a3b3c, ao: 0.7 });
  const half = (z) => shell.half(z, 0.9) - 0.032;
  plateBehind(mb, 0.9, [-1.02, -1.25, -1.45, -1.6, -1.65].map((z) => [z, half(z)]));
  both(mb, () => mb.face('interior_dark', [[0.5, 0.58, -1.02], [half(-1.02), 0.58, -1.02], [half(-1.02), 0.9, -1.02], [0.5, 0.9, -1.02]], { color: 0x6b6b6b, ao: 0.45 }));
  dashboard(mb, [[1.08, 0.64], [1.08, 0.945], [0.78, 0.962], [0.64, 0.89], [0.6, 0.76], [0.7, 0.64]], 0.67, { color: 0x37383a, dial: [HIP[0], 0.925, 0.6] });
  // Screen in the middle of the dashboard.
  roundedBox(mb, 'plastic', -0.1, 0.885, 0.6, 0.1, 0.985, 0.63, 0.008, { color: 0x1a1b1d });
  mb.box('glass', -0.09, 0.895, 0.5985, 0.09, 0.975, 0.6, { faces: 'Z' });
  steeringWheel(rig, hands, { tilt: 26, r: 0.18, foot: [HIP[0], 0.62, 0.72] });
  pedals(mb, feet);
  cabinCharms(mb, { mirror: [0, 1.36, 0.36], visors: [1.385, 0.18], figure: [0.22, 0.962, 0.86] });
}

/** @param {0 | 1 | 2} lod @param {number} [look] which trim @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const trim = TRIMS[look];
  const rig = new RigBuilder('hatchback', lod);
  const mb = rig.body;
  const shell = body(mb, lod, trim);
  if (lod === 0) {
    outsideDetails(mb, shell, trim);
    inside(rig, shell, trim);
  } else if (lod === 2) {
    both(mb, () => {
      for (const a of ARCHES) archShade(mb, shell, a, 3);
      mb.box(trim.fitting[0], 0.755, 0.99, 0.73, 0.885, 1.09, 0.7305, { color: trim.fitting[1], faces: 'zZ' });
    });
  }
  roadWheels(rig, lod, { front: FRONT, rear: REAR, r: R, x: 0.692, wheel: trim.wheel });
  return rig.build();
}
