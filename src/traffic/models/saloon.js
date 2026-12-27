// Compact saloon of three boxes: short bonnet, upright cabin, a boot of its own behind a raked rear window. Lamps that go round
// the corners, bumpers of their own at both ends, a body line below the windows, cast wheels. A type, no maker's product.

import { PI, RigBuilder, arc, both, clamp, pipe, roundedBox, smooth, turned } from '../form.js';
import { SPECS } from '../specs.js';
import { bench, cabinCharms, cabinFloor, carShell, carWheels, dashboard, handle, lidLines, opening, pedals, plainMirrors, plateBehind, platesOn, seat, steeringWheel, wiper } from './car_body.js';
import { INK, worn } from './kit.js';
import { SaloonShell, bowl, mirrorPod } from './saloon_shell.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, seats } = SPECS.saloon;
const [{ at: HIP, hands, feet }] = seats;

/** Places in the path of the silhouette. */
const [LIP, SHELF, NOSE, HOOD, COWL, BROW, CROWN, TAIL, DECK, SPOILER, PANEL, STEP, SILL, LOW] = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
/** The silhouette is that of the sides; the middle of the car stands out from it by the crown, most at the nose and the tail. */
const PATH = [
  [1.74, 0.215], [1.805, 0.282, 0.05], [1.841, 0.45, 0.09], [1.81, 0.615, 0.03], [1.768, 0.662], [1.655, 0.828, 0.1],
  [0.95, 1.0, 0.07], [0.16, 1.41, 0.2], [-0.42, 1.478, 0.5], [-1.03, 1.425, 0.2], [-1.475, 1.102, 0.08], [-1.8, 1.088, 0.06],
  [-1.835, 0.94, 0.08], [-1.828, 0.705], [-1.862, 0.65, 0.04], [-1.868, 0.37, 0.1], [-1.78, 0.215],
];
/** Corners of the path that stay sharp from the middle distance on. */
const PLAIN = new Set([LIP, SHELF, NOSE, COWL, TAIL, DECK, SPOILER, PANEL, STEP, SILL, LOW]);
/** 0 at a, 1 at b. By height it changes evenly between two of the lines the side is cut along, so that what lies on it does not sink in. */
const ramp = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
const shape = (lod) => ({
  path: lod === 0 ? PATH : PATH.map(([z, y, r], i) => (PLAIN.has(i) ? [z, y] : [z, y, r])),
  width: 0.853,
  tumble: [[0.2, 0.968], [0.27, 0.985], [0.34, 0.985], [0.41, 0.985], [0.6, 0.996], [0.8, 1.006], [0.86, 0.986], [0.94, 0.95], [1.1, 0.893], [1.4, 0.752], [1.525, 0.7]],
  plan: [[1.98, 0.7], [1.83, 0.765], [1.72, 0.862], [1.56, 0.942], [1.3, 0.99], [0.8, 1], [-0.9, 1], [-1.3, 0.99], [-1.58, 0.946], [-1.74, 0.876], [-1.85, 0.79], [-1.98, 0.7]],
  crown: [[0, 0.005], [1, 0.135], [2, 0.16], [3, 0.158], [4, 0.122], [5, 0.07], [6, 0.05], [7, 0.042], [8, 0.04], [9, 0.042], [10, 0.032], [11, 0.06], [12, 0.095], [13, 0.092], [14, 0.128], [15, 0.125], [16, 0.01]],
  square: [[0, 2.5], [4, 2.5], [5, 3], [6, 4], [7, 5], [9, 5], [10, 4.5], [11, 3], [12, 2.7], [16, 2.6]],
  // Between the wheels the doors draw in above the sill; at the axles the wings stand out a little, and so do the bumpers at the corners.
  relief: (z, y) => {
    const doorsOnly = smooth(ramp(0.86, 0.7, z)) * smooth(ramp(-0.84, -0.68, z));
    const low = ramp(0.33, 0.42, y) * ramp(0.62, 0.42, y);
    const wing = Math.max(1 - Math.abs(z - FRONT) / 0.5, 1 - Math.abs(z - REAR) / 0.5, 0) * ramp(0.86, 0.8, y);
    const bumper = 0.024 * smooth(ramp(1.52, 1.76, z)) + 0.034 * smooth(ramp(-1.56, -1.8, z));
    return -0.026 * doorsOnly * low + 0.006 * wing + bumper * ramp(0.8, 0.62, y);
  },
});

const ARCHES = [{ z: REAR, y: R, r: 0.365 }, { z: FRONT, y: R, r: 0.365 }];
const BLACK = 0x1c1d1f;
const PAINT = worn({ high: 0.75, low: 0.22, most: 0.22 });
const paint = (_u, _v, p) => PAINT(0, 0, p);
const CUTS = [
  [[-1, -0.95, -0.8, -0.5, 0, 0.5, 0.8, 0.95, 1], [-1.74, -1.6, -1.38, -0.7, 0.72, 1.4, 1.6, 1.72], [0.33, 0.42, 0.62, 0.8, 0.86, 0.94, 1.18]],
  [[-1, -0.8, -0.4, 0.4, 0.8, 1], [-1.66, 1.5], [0.83]],
  [[-1, 1], [-1.2, 1.2], []],
];
const WINDOWS = [
  [[0.69, 0.958], [-0.262, 0.962], [-0.262, 1.392], [0.13, 1.36]],
  [[-0.348, 0.962], [-1.075, 0.978], [-1.035, 1.31], [-0.9, 1.372], [-0.348, 1.394]],
  [[-1.15, 0.982], [-1.385, 0.992], [-1.142, 1.262]],
];

function body(mb, lod) {
  const near = lod === 0;
  const shell = new SaloonShell(shape(lod), lod);
  shell.cuts(...CUTS[lod]);
  const { over, u } = shell;
  const soft = (ring, r) => (near ? opening(ring, r) : ring);
  const band = (a, b, w0, w1, r) => soft([[a, -w0], [a, w0], [b, w1], [b, -w1]], r);
  // Bumper: the wide mouth and a hollow for a fog lamp on either side of it.
  const mouth = band(u[LIP] + 0.006, u[LIP] + 0.172, 0.6, 0.52, 0.035);
  const fogs = [-1, 1].map((s) => opening([[u[LIP] + 0.02, s * 0.71], [u[LIP] + 0.02, s * 0.885], [u[LIP] + 0.135, s * 0.915], [u[LIP] + 0.1, s * 0.69]], 0.02));
  if (near) shell.mouths = [mouth, ...fogs];
  carShell(mb, shell, {
    screen: { path: [COWL, BROW], ring: [[0.045, -0.92], [0.045, 0.92], [-0.055, 0.89], [-0.055, -0.89]] },
    back: { path: [TAIL, DECK], ring: [[0.06, -0.85], [0.06, 0.85], [-0.05, 0.89], [-0.05, -0.89]], r: 0.06 },
    windows: lod === 2 ? [[WINDOWS[0][0], WINDOWS[2][1], [-0.95, 1.36], WINDOWS[0][3]]] : WINDOWS,
    arches: ARCHES,
    sill: 0.8, // one of the lines the side is cut along, so that no gap opens at the corner
    tint: paint,
    lining: 0xb0a58f,
    corner: 0.03,
    pillars: [[[-0.275, 0.965], [-0.335, 0.965], [-0.335, 1.382], [-0.275, 1.38]]],
  });
  if (near) {
    shell.pocket(mb, mouth, 0.045);
    for (const f of fogs) shell.pocket(mb, f, 0.022);
    for (const q of [0.05, 0.09, 0.13]) over.line(mb, 'plastic', shell.onStrip([[u[LIP] + q, -0.55], [u[LIP] + q, 0.55]]), 0.013, { lift: -0.016, color: 0x37383a });
    for (const s of [-1, 1]) bowl(mb, over.place(u[LIP] + 0.07, s * 0.8, -0.016), 0.035);
    // The lowest edge of the bumper is bare black plastic.
    shell.inlay(mb, 'over', [[0.004, -0.97], [0.004, 0.97], [u[LIP] - 0.016, 0.97], [u[LIP] - 0.016, -0.97]], 'plastic', 0x2b2c2e, { lift: 0.003 });
  } else shell.inlay(mb, 'over', mouth, 'interior_dark', 0x606060);
  const lift = near ? 0.0045 : undefined;

  // Head lamps: slim beside the grille, drawn back into the wings.
  const [g0, g1] = [u[NOSE] + 0.016, u[NOSE] + 0.122];
  const lamp = [[g0 - 0.012, g1 + 0.03], [[g1 + 0.02, 0.8], [g1 - 0.004, 0.53], [g0 + 0.012, 0.5], [g0 - 0.004, 0.75]], lod === 2 ? [[1.42, 0.84], [1.62, 0.706]] : [[1.56, 0.838], [1.4, 0.842], [1.5, 0.752], [1.62, 0.706]]];
  shell.wrap(mb, ...lamp, 'metal_bare', near ? 0xaab0b4 : 0xc3c8cb, { lift, rim: BLACK });
  if (near) {
    shell.mirrored(mb, () => shell.inlay(mb, 'side', [[1.545, 0.83], [1.45, 0.832], [1.512, 0.768], [1.545, 0.756]], 'plastic', 0xd98a2c, { lift: 0.006 }));
    for (const s of [-1, 1]) {
      bowl(mb, over.place((g0 + g1) / 2 + 0.008, s * 0.84, 0.0065), 0.042);
      bowl(mb, over.place((g0 + g1) / 2 + 0.004, s * 0.655, 0.0065), 0.036);
      over.line(mb, 'plastic', shell.onStrip([[g0 + 0.022, s * 0.53], [g0 + 0.01, s * 0.75], [g0 + 0.004, s * 0.97]]), 0.008, { lift: 0.0068, color: 0xf4f6f7 });
    }
  }
  // Grille between them, a bright bar along its upper edge.
  const grille = band(g0 - 0.012, g1 - 0.002, 0.38, 0.46, 0.02);
  shell.inlay(mb, 'over', grille, 'interior_dark', 0x606060, { lift, rim: BLACK, width: 0.012 });
  if (near) {
    for (const q of [0.022, 0.054]) over.line(mb, 'plastic', shell.onStrip([[g0 + q, -0.42], [g0 + q, 0.42]]), 0.006, { lift: 0.0085, color: 0x55585b });
    over.bead(mb, 'metal_bare', shell.onStrip([[g1 - 0.006, -0.47], [g1 - 0.006, 0.47]]), 0.014, 0.012, { closed: false, color: 0xd5d9dc });
  }

  // Tail lamps: from the boot lid round the corner.
  const [t0, t1] = [shell.level(SPOILER, PANEL, 1.01), shell.level(PANEL, STEP, 0.8)];
  const tail = [[t0, t1], [[t1 + 0.002, 0.74], [t1 - 0.04, 0.6], [t0 + 0.012, 0.62]], lod === 2 ? [[-1.7, 0.822], [-1.56, 0.96]] : [[-1.7, 0.822], [-1.55, 0.925], [-1.575, 0.982], [-1.72, 1.006]]];
  shell.wrap(mb, ...tail, 'plastic', INK.tail, { lift, rim: BLACK, width: 0.008 });
  if (near) for (const s of [-1, 1]) {
    const at = (h) => shell.level(PANEL, STEP, h);
    shell.inlay(mb, 'over', opening([[at(0.898), s * 0.65], [at(0.898), s * 0.93], [at(0.858), s * 0.93], [at(0.858), s * 0.66]], 0.01), 'plastic', 0xe2ddd4, { lift: 0.0068 });
  }
  // Dark lower edges of the rear bumper and of the sills.
  if (lod < 2) {
    shell.inlay(mb, 'over', soft([[u[LOW] - 0.045, -0.66], [u[LOW] - 0.045, 0.66], [u[LOW] + 0.12, 0.78], [u[LOW] + 0.12, -0.78]], 0.04), 'plastic', 0x2b2c2e, { lift: near ? 0.004 : undefined });
    both(mb, () => shell.stripe(mb, [[0.84, 0.243], [-0.82, 0.243]], 0.045, 0x2b2c2e, { lift: near ? 0.004 : 0.006, material: 'plastic' }));
  }
  platesOn(mb, over, shell.level(LIP, SHELF, 0.525), 0.4, 0.105, INK.plateWhite, lod, { out: 0.004 });
  platesOn(mb, over, shell.level(PANEL, STEP, 0.815), 0.4, 0.105, INK.plateWhite, lod, { out: 0.008 });
  return shell;
}

function outsideDetails(mb, shell) {
  const { over, u } = shell;
  // Bonnet and boot lid.
  for (const s of [-1, 1]) lidLines(mb, shell, [
    [[HOOD, -0.035, s * 0.86], [HOOD, 0.1, s * 0.9], [COWL, -0.03, s * 0.92]],
    [[DECK, 0.0, s * 0.89], [SPOILER, -0.02, s * 0.87], [SPOILER, 0.05, s * 0.6]],
    [[PANEL, 0.13, s * 0.6], [STEP, -0.012, s * 0.58]],
  ]);
  lidLines(mb, shell, [[[HOOD, -0.035, -0.86], [HOOD, -0.035, 0.86]], [[DECK, 0.03, -0.89], [DECK, 0.03, 0.89]], [[STEP, -0.012, -0.58], [STEP, -0.012, 0.58]], [[NOSE, 0.0, -0.98], [NOSE, 0.0, 0.98]], [[BROW, 0.05, -0.87], [TAIL, -0.04, -0.87]], [[BROW, 0.05, 0.87], [TAIL, -0.04, 0.87]]]);
  shell.inlay(mb, 'over', [[u[COWL] - 0.012, -0.93], [u[COWL] - 0.012, 0.93], [u[COWL] + 0.036, 0.93], [u[COWL] + 0.036, -0.93]], 'plastic', 0x2b2c2e, { lift: 0.0035 });
  for (const [a, b] of [[-0.68, -0.1], [0.04, 0.64]]) wiper(mb, over, [u[COWL] + 0.012, a], [u[COWL] + 0.32, b]);
  // Bright strip over the plate; dark lower edge and reflectors of the rear bumper.
  over.bead(mb, 'metal_bare', shell.onStrip([[shell.level(PANEL, STEP, 0.893), -0.42], [shell.level(PANEL, STEP, 0.893), 0.42]]), 0.022, 0.01, { closed: false, color: 0xd5d9dc });
  for (const s of [-1, 1]) shell.inlay(mb, 'over', [[u[LOW] - 0.05, s * 0.76], [u[LOW] - 0.05, s * 0.94], [u[LOW] - 0.02, s * 0.94], [u[LOW] - 0.02, s * 0.78]], 'plastic', INK.tail, { lift: 0.005 });
  const rearArch = arc(REAR, R, 0.41, 0.06, 1.06, 5); // the rear door is cut out round the wheel
  const frames = opening([[0.812, 0.285], [0.826, 0.62], [0.77, 0.955], [0.165, 1.392], [-0.305, 1.424], [-0.305, 0.9], [-0.29, 0.285]], 0.05);
  both(mb, () => {
    for (const g of [
      [...frames, frames[0]],
      [[-0.305, 1.424], [-0.86, 1.41], [-0.98, 1.385], [-1.075, 1.32], [-1.113, 0.96], [-1.09, 0.8], ...rearArch.reverse(), [-0.8, 0.285], [-0.29, 0.285]],
      [[1.492, 0.748], [1.5, 0.598]],
      [[-1.69, 0.822], [-1.655, 0.72], [-1.6, 0.64], [-1.482, 0.572]],
    ]) shell.gap(mb, g, 0.007);
    for (const [z, y] of [[-0.165, 0.826], [-0.945, 0.84]]) handle(mb, shell.side, z, y, { color: 0xffffff, material: 'car_paint', w: 0.15 });
    mirrorPod(mb, [shell.half(0.64, 0.965) - 0.004, 0.965, 0.63], 0.953, 0.115, 0xffffff);
    shell.side.bead(mb, 'plastic', shell.onSide([[1.0, 0.762], [0.955, 0.762]]), 0.022, 0.006, { closed: false, color: INK.amber });
    for (const { z, y, r } of ARCHES) {
      shell.side.bead(mb, 'car_paint', shell.onSide(arc(z, y, r + 0.008, 0.05, PI - 0.05, 11)), 0.018, 0.008, { closed: false, color: 0xe9e9e9 });
      const x = shell.half(z, 0.4);
      mb.box('rubber', x - 0.21, y - 0.155, z - r - 0.012, x - 0.04, y + 0.02, z - r - 0.004, { ao: 0.7, color: 0xe6ddcf });
    }
    // Bright moulding below the windows.
    shell.stripe(mb, [[0.76, 0.943], [-0.3, 0.944], [-1.14, 0.96], [-1.4, 0.972]], 0.012, 0xc9cdd0, { lift: 0.0075, material: 'metal_bare' });
  });
  shell.scraped(mb, [[1, 0.5, 0.55, 0.05, 0.562, 0.01], [-1, -0.36, 0.52, -0.62, 0.535, 0.012]]);
  shell.gap(mb, [[-1.34, 0.74], [-1.48, 0.74], [-1.48, 0.86], [-1.34, 0.86], [-1.34, 0.74]], 0.006);
  pipe(mb, 'metal_bare', [[-0.42, 0.2, -1.4], [-0.42, 0.215, -1.8], [-0.42, 0.21, -1.945]], 0.022, { segs: 7, color: 0x9a948c, caps: true });
  // Aerial at the back of the roof.
  mb.tube('plastic', [over.point(u[TAIL] - 0.14, 0), [0, 1.517, -1.0]], [0.006, 0.003], 4, { color: 0x1b1c1e });
}

function inside(rig) {
  const mb = rig.body;
  cabinFloor(mb, { y: 0.264, half: 0.78, z: [-0.86, 0.82], wall: [0.5, 1.02, 0.66], lever: [0.54, 0.4] });
  for (const x of [HIP[0], -HIP[0]]) seat(mb, [x, HIP[1], HIP[2]], { color: 0xa89a80, trim: 0x968970, lean: 0.38, high: 0.54, w: 0.48 });
  bench(mb, 0.51, -0.72, 0.64, { color: 0xa89a80, lean: 0.42, high: 0.5, deep: 0.46, heads: 2 });
  mb.box('plastic', -0.66, 0.89, -1.47, 0.66, 0.975, -1.0, { color: 0x3c3d3f, ao: 0.7 });
  plateBehind(mb, 0.875, [[-0.95, 0.82], [-1.4, 0.8], [-1.6, 0.755], [-1.72, 0.7], [-1.77, 0.64]]);
  mb.quad('plastic', [-0.72, 0.9, -1.45], [0.72, 0.9, -1.45], [0.7, 1.07, -1.45], [-0.7, 1.07, -1.45], { color: 0x3c3d3f, ao: 0.5 });
  turned(mb, 'plastic', [0, 0.975, -1.3], [0, 1, 0], [[0.05, 0], [0.045, 0.03], [0, 0.034]], 8, { color: INK.tail });
  dashboard(mb, [[1.1, 0.62], [1.1, 0.935], [0.84, 0.94], [0.7, 0.87], [0.66, 0.74], [0.76, 0.62]], 0.74, { color: 0x3f4042, dial: [HIP[0], 0.905, 0.66] });
  steeringWheel(rig, hands, { tilt: 24, r: 0.18, foot: [HIP[0], 0.6, 0.78] });
  pedals(mb, feet);
  cabinCharms(mb, { mirror: [0, 1.32, 0.27], visors: [1.352, 0.04], figure: [0.2, 0.94, 0.9] });
  for (const x of [-0.37, 0.37]) roundedBox(mb, 'fabric', x - 0.16, HIP[1] + 0.33, -0.262, x + 0.16, HIP[1] + 0.44, -0.17, 0.03, { color: 0xe6e2d6 });
}

/** @param {0 | 1 | 2} lod @returns {import('../form.js').Rig} */
export function build(lod) {
  const rig = new RigBuilder('saloon', lod);
  const mb = rig.body;
  const shell = body(mb, lod);
  if (lod === 0) {
    outsideDetails(mb, shell);
    inside(rig);
  } else plainMirrors(mb, lod, [0.79, 0.955, 0.62], [0.95, 1.065, 0.69], 0xffffff, 'car_paint');
  carWheels(rig, lod, { front: FRONT, rear: REAR, r: R, x: 0.755, wheel: { w: 0.175, rim: 0.2, kind: 'cast', hub: 0.05, spokes: 7, rimColor: 0xb9bcbe } });
  return rig.build();
}
