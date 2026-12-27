// Small goods carrier: short cab over the front wheels, open steel bed with drop sides and a painted cage of rails, loaded
// with gunny sacks, crates and baskets. Yellow plates, tassels and flowers as its owner likes it.

import { add, translation } from '../../shared/mesh_builder.js';
import { RigBuilder, basis, both, emitGrid, gridNormals, pipe, roundedBox, steps, turnedX, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { Shell, dashboard, handle, opening, pedals, plainMirrors, platesOn, seat, steeringWheel, wheelHouse, wheels, wiper, wingMirror } from './car_body.js';
import { basket, block, cloth, crate, milkCan, mound, rope, sack } from './cargo.js';
import { INK, blockLamp, flower, garland, hanging, headlamp, lemonCharm, patches, plate, shade, sideBoard, strap, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, seats } = SPECS.goods_carrier;
const [{ at: HIP, hands, feet }] = seats;
const SHAPE = {
  path: [
    [1.795, 0.345], [1.842, 0.4, 0.04], [1.85, 0.56, 0.03], [1.822, 0.6, 0.03], [1.806, 0.93, 0.14], [1.735, 1.105, 0.05],
    [1.365, 1.68, 0.13], [1.12, 1.782, 0.2], [0.72, 1.8, 0.1], [0.36, 1.778, 0.08], [0.285, 1.69, 0.06], [0.275, 0.43],
  ],
  width: 0.728,
  tumble: [[0.34, 0.95], [0.43, 0.975], [0.62, 1], [1.02, 1], [1.12, 0.985], [1.62, 0.875], [1.8, 0.81]],
  plan: [[0.27, 0.985], [0.7, 1], [1.3, 0.99], [1.6, 0.94], [1.75, 0.865], [1.86, 0.79]],
  crown: [[0, 0.03], [2, 0.045], [5, 0.055], [6, 0.05], [8, 0.042], [10, 0.012], [11, 0.004]],
};
const ARCH = { z: FRONT, y: R, r: 0.345 };
const FLOOR = 0.478;
const BED = { front: 0.215, back: -1.88, half: 0.744, floor: 0.7, top: 1.03, rail: 1.5 };
const RED = 0x96302a;
const STEEL = 0x2b2c2e;
const TARP = 0x2f5f86;
const PAINT = worn({ high: 0.95, low: 0.35, most: 0.34 });
const paint = (_u, _v, p) => PAINT(0, 0, p);

function cab(mb, lod) {
  const near = lod === 0;
  const shell = new Shell(SHAPE, lod);
  const { over, u } = shell;
  shell.cuts(...[
    [[-1, -0.94, -0.8, -0.45, 0, 0.45, 0.8, 0.94, 1], [0.75, 1.15, 1.4, 1.56, 1.68, 1.77], [0.62, 1.02, 1.12, 1.35]],
    [[-1, -0.8, 0.8, 1], [1.3, 1.6], [1.05]],
    [[-1, 1], [], [1.1]],
  ][lod]);
  const bumper = u[3];
  // Openings: windscreen, rear window, both doors.
  const screen = opening([[u[5] + 0.03, -0.9], [u[5] + 0.03, 0.9], [u[6] - 0.045, 0.885], [u[6] - 0.045, -0.885]], 0.06, lod);
  const [top, bottom] = [shell.level(9, 11, 1.62), shell.level(9, 11, 1.2)];
  const back = opening([[top, -0.66], [top, 0.66], [bottom, 0.66], [bottom, -0.66]], 0.05, lod);
  const door = opening([[0.56, 1.075], [1.585, 1.115], [1.262, 1.605], [0.6, 1.655]], [0.06, 0.04, 0][lod], lod);
  const lining = { material: 'plastic', color: 0x9c978a, depth: 0.028, ao: 0.55, hem: 0x222326, hemMaterial: 'plastic' };
  const tint = near ? paint : null;

  shell.strip(mb, 0, bumper, { material: 'plastic', color: 0x3a3b3d });
  if (near) {
    const low = shell.level(4, 5, 0.98);
    const roof = [u[6] + 0.02, u[9]];
    shell.strip(mb, bumper, low, { tint });
    shell.strip(mb, low, roof[0], { tint, back: lining, holes: [screen] });
    shell.strip(mb, ...roof, { tint, back: lining });
    shell.strip(mb, roof[1], shell.total, { tint, back: lining, holes: [back] });
  } else {
    shell.strip(mb, bumper, u[6], { holes: [screen] });
    shell.strip(mb, u[6], u[10]);
    shell.strip(mb, u[10], shell.total, { holes: [back] });
  }
  shell.pane(mb, 'over', screen);
  shell.pane(mb, 'over', back, { seal: 0.012 });
  both(mb, () => {
    shell.flank(mb, lod === 2 ? [] : [ARCH], [door], { tint, back: near ? lining : null });
    shell.pane(mb, 'side', door);
    shell.inlay(mb, 'side', [[1.503, 0.438], [1.793, 0.347], ...(near ? [[1.84, 0.4]] : []), [1.848, 0.555], [1.822, 0.597], [1.5, 0.588]], 'plastic', 0x3a3b3d);
    if (lod < 2) wheelHouse(mb, shell, ARCH, 0.46);
    if (lod === 1) shell.stripe(mb, [[0.32, 0.85], [1.3, 0.835], [1.72, 0.78]], 0.045, RED, { lift: 0.006 });
  });
  if (!near) {
    // Dark plates under the cab, narrower between the wheels.
    const under = (x, za, ya, zb, yb) => mb.quad('interior_dark', [x, ya, za], [x, yb, zb], [-x, yb, zb], [-x, ya, za], { ao: 0.35 });
    if (lod === 1) {
      under(0.69, 0.28, 0.435, ARCH.z - ARCH.r, 0.435);
      under(0.455, ARCH.z - ARCH.r, 0.435, ARCH.z + ARCH.r, 0.435);
      under(0.56, ARCH.z + ARCH.r, 0.435, 1.8, 0.34);
    } else under(0.6, 0.28, 0.435, 1.8, 0.34);
  }
  if (!near) plainMirrors(mb, lod, [0.695, 1.13, 1.59], [0.795, 1.295, 1.645], 0x1d1e20);
  // Lamps and grille.
  for (const s of [-1, 1]) {
    const lamp = [[bumper + 0.055, s * 0.55], [bumper + 0.055, s * 0.93], [bumper + 0.2, s * 0.95], [bumper + 0.225, s * 0.6]];
    shell.inlay(mb, 'over', near ? opening(lamp, 0.03) : lamp, 'metal_bare', 0xe9eef1, { rim: INK.black });
    if (near) headlamp(mb, over.place(bumper + 0.135, s * 0.73, 0.0095), { r: 0.052, back: 0 }, 0);
  }
  shell.inlay(mb, 'over', opening([[bumper + 0.05, -0.42], [bumper + 0.05, 0.42], [bumper + 0.15, 0.44], [bumper + 0.15, -0.44]], 0.02, lod || 0), 'interior_dark', 0x606060, { rim: 0x2b2c2e });
  if (near) for (let i = 0; i < 3; i++) over.line(mb, 'plastic', shell.onStrip([[bumper + 0.072 + i * 0.028, -0.4], [bumper + 0.072 + i * 0.028, 0.4]]), 0.008, { lift: 0.0105, color: 0x55575a });
  platesOn(mb, over, (u[1] + u[2]) / 2 + 0.01, 0.34, 0.115, INK.plateYellow, lod, { out: 0.01 });
  return shell;
}

/** Everything that is only seen from nearby: seats, wheel, wipers, mirrors, gaps, ornaments. */
function cabDetails(rig, shell) {
  const mb = rig.body;
  const { over, side, u } = shell;
  both(mb, () => {
    shell.gap(mb, [[0.44, 0.44], [0.44, 1.05], [0.5, 1.7], [1.28, 1.655], [1.65, 1.1], [1.655, 0.9], [1.56, 0.69], [1.3, 0.67], [1.1, 0.655], [0.93, 0.6], [0.862, 0.5], [0.44, 0.5]]);
    handle(mb, side, 0.6, 0.985);
    shell.stripe(mb, [[0.32, 0.86], [0.8, 0.865], [1.3, 0.845], [1.72, 0.79]], 0.035, RED);
    shell.stripe(mb, [[0.32, 0.82], [0.8, 0.825], [1.3, 0.807], [1.74, 0.757]], 0.016, 0xe2a92a);
    flower(mb, side.place(0.78, 0.7, 0.003), 0.045, 8, 0xe2a92a, RED, 'metal_painted');
    wingMirror(mb, [shell.half(1.62, 1.1) - 0.005, 1.14, 1.6], { reach: 0.05, w: 0.1, h: 0.165, stalk: true });
    // Covers over the wheel houses inside, mud flap behind the wheel.
    mb.box('interior_dark', 0.45, FLOOR - 0.01, 0.86, 0.69, 0.625, 1.56, { faces: 'XyzZ', color: 0x5a5a5a, ao: 0.5 });
    mb.box('rubber', 0.55, 0.17, FRONT - 0.37, 0.7, 0.44, FRONT - 0.362, { ao: 0.7, color: 0xe6ddcf });
    // Tassels against the evil eye.
    const p = [shell.half(1.62, 1.1) + 0.07, 1.06, 1.625];
    for (let i = 0; i < 5; i++) mb.tube('plastic', [p, add(p, [0.012 * Math.cos(i * 1.3), -0.1 - 0.01 * (i % 3), 0.012 * Math.sin(i * 1.3)])], [0.003, 0.0045], 3, { color: i % 2 ? 0x17181a : RED });
  });
  shell.scraped(mb, [[-1, 0.5, 0.6, 0.76, 0.575, 0.026], [1, 0.36, 0.72, 0.41, 0.66, 0.02]]);
  // Cabin.
  mb.box('interior_dark', -0.69, FLOOR - 0.02, 0.3, 0.69, FLOOR, 1.62, { faces: 'y', color: 0x8a8278, ao: 0.5 });
  for (const [w, z0, z1] of [[0.68, 0.285, 0.85], [0.45, 0.85, 1.6]]) mb.box('interior_dark', -w, 0.436, z0, w, 0.45, z1, { ao: 0.3 });
  mb.quad('interior_dark', [0.66, FLOOR, 1.6], [-0.66, FLOOR, 1.6], [-0.6, 0.86, 1.72], [0.6, 0.86, 1.72], { ao: 0.4 });
  for (const x of [HIP[0], -HIP[0]]) seat(mb, [x, HIP[1], HIP[2]], { w: 0.5, lean: 0.1, high: 0.5, deep: 0.46, color: 0x5b4a40, trim: 0x4b3d35 });
  mb.box('interior_dark', -0.6, FLOOR, 0.5, 0.6, 0.71, 0.88, { faces: 'xXzy', color: 0x6b6b6b, ao: 0.5 });
  dashboard(mb, [[1.72, 0.78], [1.72, 1.085], [1.5, 1.07], [1.4, 1.0], [1.37, 0.9], [1.42, 0.78]], 0.6, { color: 0x46484a, dial: [HIP[0], 1.04, 1.36] });
  steeringWheel(rig, hands, { tilt: 48, r: 0.18, foot: [HIP[0], 0.55, 1.4] });
  pedals(mb, feet);
  mb.tube('metal_painted', [[0, 0.6, 0.95], [0.01, 0.82, 0.9]], 0.008, 5, { color: STEEL });
  turnedX(mb, 'plastic', [0.01, 0.835, 0.9], [[0, -0.02], [0.018, -0.012], [0.018, 0.012], [0, 0.02]], 7, { smooth: true, color: 0x1d1e20 });
  for (const [a, b] of [[-0.62, -0.15], [0.12, 0.58]]) wiper(mb, over, [u[5] + 0.012, a], [u[5] + 0.33, b]);
  garland(mb, hanging([0.5, 1.6, 1.33], [-0.5, 1.6, 1.33], 0.07, 28), 0.013, [INK.marigold, INK.yellow, INK.marigold], { material: 'plastic' });
  for (const s of [-1, 1]) roundedBox(mb, 'fabric', s * 0.33 - 0.17, 1.6, 1.24, s * 0.33 + 0.17, 1.615, 1.36, 0.006, { color: 0x8a8578 });
  lemonCharm(mb, [0.3, 0.42, 1.888], 0.9);
  for (const s of [-1, 1]) blockLamp(mb, over.place(u[2] - 0.085, s * 0.72, -0.004), 0.04, 0.09, 0.016, INK.amber);
}

/** Chassis, rear axle, lamps, load bed with its cage. */
function bed(mb, lod) {
  const near = lod === 0;
  const { front, back, half, floor, top, rail } = BED;
  const L = front - back;
  if (near) both(mb, () => {
    mb.box('metal_painted', 0.3, 0.45, back + 0.03, 0.36, 0.57, 1.0, { color: STEEL, ao: 0.6, faces: 'xXyYzZ' });
    {
      for (let i = 0; i < 4; i++) mb.box('metal_painted', 0.38, 0.33 + i * 0.013, REAR - 0.42 + i * 0.09, 0.44, 0.342 + i * 0.013, REAR + 0.42 - i * 0.09, { color: 0x45403a, ao: 0.6 });
      for (const z of [-0.42, 0.42]) strap(mb, 'metal_painted', [0.41, 0.33, REAR + z], [0.35, 0.5, REAR + z * 1.05], 0.04, 0.02, { color: STEEL });
      mb.box('rubber', 0.55, 0.13, REAR - 0.36, 0.71, 0.6, REAR - 0.35, { ao: 0.7, color: 0xe6ddcf });
      strap(mb, 'metal_painted', [0.63, 0.6, REAR - 0.33], [0.63, 0.66, REAR - 0.3], 0.16, 0.008, { color: STEEL });
    }
  });
  if (near) {
    turnedX(mb, 'metal_painted', [0, R, REAR], [[0.032, -0.57], [0.032, -0.12], [0.1, -0.06], [0.1, 0.06], [0.032, 0.12], [0.032, 0.57]], 8, { color: 0x3f3a35, smooth: true, ao: 0.6 });
    for (const z of [0.1, -0.35, -1.4]) mb.box('metal_painted', -0.7, 0.57, z - 0.03, 0.7, 0.66, z + 0.03, { color: STEEL, ao: 0.6, faces: 'xXYzZ' });
    // Tool box on the left, tank on the right, exhaust.
    roundedBox(mb, 'metal_painted', 0.42, 0.36, -0.4, 0.68, 0.6, 0.12, 0.012, { color: 0x3b6350 });
    both(mb, (_mb, s) => s > 0 && strap(mb, 'metal_bare', [0.6815, 0.5, -0.2], [0.6815, 0.44, -0.2], 0.03, 0.006, { color: INK.steel, up: [1, 0, 0] }));
    roundedBox(mb, 'metal_painted', -0.68, 0.36, -0.42, -0.42, 0.58, 0.14, 0.05, { color: 0x3a3b3d });
    pipe(mb, 'metal_painted', [[-0.2, 0.4, 0.4], [-0.22, 0.36, -0.5], [-0.24, 0.42, -1.3], [-0.4, 0.4, -1.86]], 0.02, { segs: 6, color: 0x5a4a3c, caps: true });
  } else {
    mb.box('metal_painted', -0.36, 0.42, back + 0.02, 0.36, 0.655, 0.3, { color: STEEL, faces: 'xXyYZ', ao: 0.6 });
    for (const [x0, x1, color] of [[0.36, 0.68, 0x3b6350], [-0.68, -0.36, 0x3a3b3d]]) mb.box('metal_painted', x0, 0.36, -0.42, x1, 0.6, 0.13, { color, faces: x0 > 0 ? 'xyYzZ' : 'XyYzZ' });
  }

  // Floor and drop sides with pressed ribs.
  const board = (x0, y0, z0, x1, y1, z1, o = {}) => mb.box('car_paint', x0, y0, z0, x1, y1, z1, o);
  if (near) {
    mb.box('metal_painted', -half + 0.03, floor - 0.045, back + 0.03, half - 0.03, floor, front - 0.03, { faces: 'yY', color: 0x6b6f70, ao: 0.6 });
    for (let i = 0; i < 9; i++) mb.box('metal_painted', -0.68 + i * 0.165, floor, back + 0.04, -0.64 + i * 0.165, floor + 0.012, front - 0.04, { faces: 'xXy', color: 0x777b7c, ao: 0.7 });
  } else if (lod === 1) mb.box('metal_painted', -half + 0.03, floor - 0.04, back + 0.03, half - 0.03, floor, front - 0.03, { faces: 'yY', color: 0x6b6f70, ao: 0.6 });
  const sill = 0.655;
  both(mb, () => {
    if (!near) {
      board(half - 0.03, sill, back, half, top, front, { faces: 'xXyYzZ' });
      for (const z of [front - 0.03, front - L / 3, front - (2 * L) / 3, back + 0.03]) mb.quad('metal_painted', [half + 0.006, sill, z + 0.025], [half + 0.006, sill, z - 0.025], [half + 0.006, top, z - 0.025], [half + 0.006, top, z + 0.025], { color: RED });
      return;
    }
    const ribs = [0.7, 0.79, 0.88].flatMap((y) => [[y, half - 0.006], [y + 0.004, half + 0.002], [y + 0.04, half + 0.002], [y + 0.044, half - 0.006]]);
    sideBoard(mb, [back, front], [[sill, half - 0.006], ...ribs, [top, half - 0.006]], 0.024, { tint: paint, pieces: 6 });
    for (const [z, w] of [[front - 0.035, 0.05], [front - L / 3, 0.04], [front - (2 * L) / 3, 0.04], [back + 0.035, 0.05]]) mb.box('metal_painted', half - 0.004, sill - 0.02, z - w / 2, half + 0.006, top + 0.004, z + w / 2, { color: RED });
    for (let i = 0; i < 5; i++) flower(mb, basis([half + 0.0035, 0.985, front - 0.24 - i * 0.405], [1, 0, 0]), 0.026, 6, 0xe2a92a, RED, 'metal_painted');
  });
  board(-half + 0.03, sill, back, half - 0.03, top, back + 0.028, { color: 0xeeeeee, faces: near ? undefined : 'yzZ' });
  board(-half + 0.03, sill, front - 0.028, half - 0.03, top, front, { color: 0xe4e4e4, faces: near ? undefined : 'yzZ' });

  // Cage of painted rails.
  const bar = (a, b, r = 0.0135, caps = false) => mb.tube('metal_painted', [a, b], r, near ? 5 : 3, { color: RED, caps });
  const x = half - 0.016;
  const posts = near ? [front - 0.04, front - L / 3, front - (2 * L) / 3, back + 0.04] : [front - 0.04, front - L / 2, back + 0.04];
  both(mb, () => {
    for (const z of posts) bar([x, near ? 0.98 : top, z], [x, rail, z], near ? 0.0162 : 0.015);
    for (const y of near ? [1.17, 1.33, rail] : [1.26, rail]) bar([x, y, front - 0.03], [x, y, back + 0.03], undefined, near);
  });
  for (const z of [front - 0.04, back + 0.04]) for (const y of near ? [1.17, 1.33, rail] : [1.26, rail]) bar([x, y, z], [-x, y, z]);
  if (near) for (const px of [-0.25, 0.25]) bar([px, 0.98, front - 0.0435], [px, rail, front - 0.0435]);

  // Rear end: lamp bar, plate, tape, painted flowers on the tailboard.
  mb.box('metal_painted', -0.68, 0.45, back - 0.002, 0.68, 0.555, back + 0.03, { color: near ? 0x2f3032 : 0x3a3a3a });
  for (const s of [-1, 1]) {
    if (near) {
      blockLamp(mb, basis([s * 0.56, 0.502, back - 0.004], [0, 0, -1]), 0.1, 0.07, 0.02, INK.tail);
      blockLamp(mb, basis([s * 0.44, 0.502, back - 0.004], [0, 0, -1]), 0.08, 0.07, 0.02, INK.amber);
    } else mb.box('plastic', s * 0.53 - 0.09, 0.465, back - 0.012, s * 0.53 + 0.09, 0.54, back - 0.001, { color: INK.tail, faces: 'xXyYZ' });
  }
  plate(mb, basis([0, 0.5, back - 0.01], [0, 0, -1]), 0.34, 0.115, INK.plateYellow, lod);
  if (!near) return;
  mb.box('metal_painted', -0.66, 0.36, back + 0.03, 0.66, 0.42, back + 0.06, { color: 0xc99a1c });
  for (let i = 0; i < 8; i++) mb.box('plastic', -0.62 + i * 0.17, 0.362, back + 0.0275, -0.55 + i * 0.17, 0.418, back + 0.03, { color: 0x1c1d1f, faces: 'Z' });
  for (let i = 0; i < 10; i++) mb.box('plastic', -0.7 + i * 0.14, 0.67, back - 0.0028, -0.56 + i * 0.14, 0.705, back, { color: i % 2 ? 0xe8e8e4 : INK.tail, faces: 'Z' });
  for (const [px, r, c] of [[-0.42, 0.075, 0xe2a92a], [0, 0.1, RED], [0.42, 0.075, 0xe2a92a]]) flower(mb, basis([px, 0.86, back - 0.0025], [0, 0, -1]), r, 8, c, 0xf0ece0, 'metal_painted');
  for (const s of [-1, 1]) for (const y of [0.76, 0.95]) turnedX(mb, 'metal_bare', [s * (half - 0.03), y, back - 0.004], [[0, -0.05], [0.009, -0.05], [0.009, 0.05], [0, 0.05]], 6, { color: INK.steel });
}

/** Sacks, crates and a basket of vegetables. */
function openLoad(mb, lod) {
  const y = BED.floor + 0.012;
  if (lod === 2) {
    block(mb, [-0.64, 0.64], y - 0.02, [-1.08, 0.14], 0.6, 0.16, 0xa8895d, 1, 'plastic');
    mb.box('plastic', -0.62, y, -1.52, -0.12, y + 0.67, -1.13, { color: 0x6b3f45, faces: 'xXyzZ' });
    mb.box('plastic', 0.05, y, -1.7, 0.56, y + 0.36, -1.15, { color: 0x71803f, faces: 'xXyzZ' });
    return;
  }
  // Gunny sacks in two layers, one thrown across.
  let k = 0;
  for (const [layer, zs] of [[0, [-0.13, -0.5, -0.87]], [1, [-0.3, -0.68]]]) {
    for (const z of zs) for (const x of [-0.34, 0.34]) {
      k++;
      if (lod === 0 || layer || z > -0.2 || z < -0.8) sack(mb, [x, y + layer * 0.235, z + 0.02 * Math.sin(k * 2.1)], Math.PI / 2 + 0.07 * Math.sin(3 * k), [0.36, 0.26, 0.64], { seed: k, color: k % 3 ? 0xb99a6a : 0xa88c62, lod });
    }
  }
  sack(mb, [0.02, y + 0.47, -0.45], 0.35, [0.36, 0.24, 0.7], { seed: 19, color: 0xcdb27c, lod });
  // Crates, a basket of vegetables, a tarpaulin over the front corner.
  const blue = [0x2b5fa8, 0x9c2c28, 0x2f7a43];
  for (let i = 0; i < 3; i++) crate(mb, [-0.37, y + i * 0.225, -1.32 + 0.012 * i], [0.5, 0.22, 0.38], { color: blue[i], fill: i === 2 ? { color: 0xc8402c, grain: 1.2 } : null, lod });
  basket(mb, [0.3, y, -1.42], 0.3, 0.27, { segs: 13, lod });
  mound(mb, [0.3, y + 0.22, -1.42], 0.28, 0.28, 0.2, 0x6f8f3c, { grain: 1.3, segs: lod ? 7 : 12 });
  const n = lod ? 3 : 5;
  const P = steps(0, 1, n).map((t) => steps(0, 1, n).map((s) => [-0.1 + 0.75 * s, y + 0.5 + 0.035 * Math.sin(7 * s + 4 * t) + 0.03 * Math.cos(9 * t) - 0.34 * Math.max(0, s - 0.72) * 3.4, -0.26 + 0.42 * t]));
  cloth(mb, P, 0x3f6f9a, null, lod ? 'plastic' : 'fabric');
  if (lod === 0) rope(mb, [[0.735, 1.17, -0.1], [0.4, 1.3, -0.35], [0, 1.42, -0.45], [-0.4, 1.3, -0.55], [-0.735, 1.17, -0.8]], 0.007);
}

/** Tarpaulin over bows, lashed to the rails; open behind, with milk cans and crates inside. */
function covered(mb, lod) {
  const { front, back, half, floor } = BED;
  const n = [9, 6, 4][lod];
  const zs = lod === 2 ? [back + 0.04, front - 0.03] : steps(back + 0.04, front - 0.03, lod ? 2 : 8);
  // From the left hem over the bows to the right hem; between the bows the cloth sags a little.
  const line = (z, inset = 0) => {
    const sag = lod ? 0 : 0.014 * Math.sin(((z - back) / (front - back)) * 5 * Math.PI) ** 2;
    const w = half + 0.012 - inset;
    const roof = steps(0, Math.PI, n).map((a) => [Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62 * w, 1.47 - inset + (0.305 - sag) * Math.sin(a) ** 0.8, z]);
    return [[w, 0.98, z], ...roof, [-w, 0.98, z]];
  };
  const tone = (_i, _j, p) => shade(TARP, 0.8 + 0.38 * patches(p, 0.34));
  const drape = (inset, o) => {
    const P = zs.map((z) => line(z, inset));
    emitGrid(mb, 'plastic', P, gridNormals(P, { flip: Boolean(o.flip) }), o);
  };
  drape(0, { flip: true, ...(lod ? { color: TARP } : { tint: tone }) });
  if (lod < 2) drape(0.006, { color: 0x2c3a35, ao: 0.4 });
  // Hem of the open end, or nothing but its darkness.
  const [hem, inside] = [line(zs[0]), line(zs[0], 0.006)];
  if (lod === 2) mb.face('plastic', hem.slice().reverse(), { color: 0x1d2422 });
  else hem.slice(1).forEach((p, i) => mb.quad('plastic', hem[i], inside[i], inside[i + 1], p, { color: shade(TARP, 0.8) }));
  // Front end closed.
  const front0 = line(zs[zs.length - 1]);
  mb.face('plastic', front0, { color: TARP });
  mb.face('plastic', line(zs[zs.length - 1] - 0.006, 0.006).reverse(), { color: 0x2c3a35, ao: 0.4 });
  const y = floor + 0.012;
  if (lod === 2) return mb.box('plastic', -0.62, y, -1.6, 0.62, 1.15, -0.4, { color: 0x4a4f50, faces: 'yZ' });
  if (lod === 0) {
    for (const z of [back + 0.077, back + 0.78, back + 1.4, front - 0.077]) mb.tube('metal_painted', line(z, 0.02), 0.011, 5, { color: 0x6b6f70 });
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
      const z = back + 0.12 + i * 0.31;
      mb.tube('plastic', [[s * (half + 0.0145), 1.02, z], [s * (half + 0.012), 0.93, z + 0.05]], 0.0035, 3, { color: 0xd8cfb4 });
    }
  }
  const cans = [[-0.5, -1.55], [-0.12, -1.6], [0.27, -1.54], [0.53, -1.2], [-0.36, -1.14]];
  for (const [x, z] of cans) milkCan(mb, [x, y, z], 0.15, 0.52, { lod });
  for (let i = 0; i < 4; i++) crate(mb, [i < 2 ? -0.35 : 0.3, y + (i % 2) * 0.225, -0.55], [0.5, 0.22, 0.38], { color: [0x9c2c28, 0x2b5fa8, 0x2f7a43, 0x9c2c28][i], lod: 1 });
}

/** Sacks and crates in the open, or a tarpaulin over the whole bed. */
export const LOOKS = 2;

/** @param {0 | 1 | 2} lod @param {number} [look] @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('goods_carrier', lod);
  const mb = rig.body;
  const shell = cab(mb, lod);
  if (lod === 0) cabDetails(rig, shell);
  if (lod < 2) bed(mb, lod);
  else {
    const { front, back, half, top, rail } = BED;
    mb.box('car_paint', -half, 0.655, back, half, top, front);
    mb.box('metal_painted', -0.36, 0.42, back + 0.02, 0.36, 0.655, 0.3, { color: STEEL, faces: 'xXYZ' });
    both(mb, () => {
      for (const y of [1.26, rail]) mb.box('metal_painted', half - 0.03, y - 0.02, back, half, y + 0.02, front, { color: RED, faces: 'xXyY' });
      for (const z of [back, front - 0.045]) mb.box('metal_painted', half - 0.04, top, z, half, rail, z + 0.04, { color: RED, faces: 'xXzZ' });
    });
    mb.box('metal_painted', -half, rail - 0.02, back, half, rail + 0.02, back + 0.03, { color: RED, faces: 'yYzZ' });
  }
  (look ? covered : openLoad)(mb, lod);
  const spec = { w: 0.145, rim: 0.165, kind: 'steel', rimColor: 0xb9b7b0 };
  if (lod === 2) both(mb, () => {
    for (const z of [FRONT, REAR]) mb.within(translation(0.68, R, z), () => wheel(mb, { r: R, ...spec, oneSided: true, far: 7 }, 2));
  });
  else wheels(rig, lod, { front: FRONT, rear: REAR, r: R, x: 0.642, wheel: spec });
  return rig.build();
}
