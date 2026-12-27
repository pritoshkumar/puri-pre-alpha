// Indian roadster: heavy tube frame, full chain case on the right, rod brakes, carrier, rear stand, sprung saddle, bell.

import { add, translation } from '../../shared/mesh_builder.js';
import { RigBuilder, basis, beltAround, both, extrudeX, gridNormals, emitGrid, pipe, pressed, steps, turned, turnedX, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { INK, dusted, flower, lens, strap } from './kit.js';
import { alongAxis, crankset, fork, guard, handlebar, saddle, spokedWheel, steeringLine, stirrup } from './pedal_drive.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, steering, seats } = SPECS.bicycle;
const [{ at: SADDLE, hands, feet }] = seats;
const [, CY, CZ] = feet[0]; // crank axle
const on = steeringLine(steering);
const AXLE = alongAxis(steering, [R, FRONT]);
const HEAD = [0.105, -0.03]; // ends of the head tube along the steering axis
const seatTube = (y) => [0, y, CZ + ((y - CY) * (SADDLE[2] + 0.012 - CZ)) / (SADDLE[1] - CY)];
const GUARD = R + 0.02;

function frame(mb, lod) {
  const near = lod === 0;
  const n = near ? 8 : 3;
  const tube = (a, b, r, o = {}) => mb.tube('car_paint', [a, b], r, n, o);
  tube(on(HEAD[1]), on(HEAD[0]), 0.0185, { caps: true });
  tube(on(0.078), seatTube(0.79), 0.0145);
  tube(on(0.0), [0, CY + 0.012, CZ + 0.01], 0.0155);
  tube([0, CY, CZ], seatTube(0.815), 0.0155, { caps: true });
  mb.tube('metal_bare', [seatTube(0.8), seatTube(0.872)], 0.0125, near ? 7 : 3, { color: INK.chrome });
  both(mb, () => {
    pipe(mb, 'car_paint', near ? [[0.012, CY, CZ - 0.02], [0.03, CY + 0.012, CZ - 0.12], [0.052, R, REAR]] : [[0.02, CY, CZ], [0.052, R, REAR]], 0.0095, { segs: near ? 6 : 3, caps: near });
    pipe(mb, 'car_paint', near ? [[0.014, 0.785, seatTube(0.785)[2] - 0.008], [0.036, 0.7, -0.268], [0.052, R, REAR]] : [[0.02, 0.785, -0.235], [0.052, R, REAR]], 0.0075, { segs: near ? 6 : 3, caps: near });
  });
  turnedX(mb, 'car_paint', [0, CY, CZ], [[0, -0.036], [0.0205, -0.036], [0.0205, 0.036], [0, 0.036]], near ? 10 : 5);
  if (!near) return;

  // Lugs, head badge without a mark, rings of reflecting tape on the seat tube.
  const ring = (at, axis, r, l, color, material = 'car_paint') => turned(mb, material, at, axis, [[r - 0.001, -l], [r, -l], [r, l], [r - 0.001, l]], 8, { color });
  const up = [0, steering.axis[1], steering.axis[2]];
  for (const t of [HEAD[0] - 0.008, HEAD[1] + 0.008]) ring(on(t), up, 0.0215, 0.008, 0xd9dbdc, 'metal_bare');
  const tubeAxis = [0, SADDLE[1] - CY, SADDLE[2] - CZ];
  for (const [i, y] of [0.5, 0.525, 0.55, 0.575].entries()) ring(seatTube(y), tubeAxis, 0.0182, 0.007, i % 2 ? 0xe88a1a : 0xe9e9e2, 'plastic');
  ring(seatTube(0.808), tubeAxis, 0.019, 0.011, 0xcfd2d4, 'metal_bare');
  flower(mb, basis(on(0.04, 0, 0.0205), [0, 0.375, 0.927]), 0.013, 5, 0xc9a227, INK.red, 'metal_bare');
  // Brake rod along the down tube.
  mb.tube('metal_bare', [on(-0.02, 0.022, 0.01), [0.024, CY + 0.06, CZ + 0.055], [0.03, CY - 0.02, CZ - 0.02], [0.03, CY + 0.004, CZ - 0.12]], 0.0032, 4, { color: 0xcfd2d4 });
}

/** Carrier over the rear wheel, stand folded up behind it. */
function carrier(mb, lod) {
  const near = lod === 0;
  const steel = { color: 0x9a938a };
  const y = 0.772;
  if (!near) {
    mb.box('metal_painted', -0.066, y - 0.006, -0.69, 0.066, y + 0.004, -0.29, { color: 0x5b5751 });
    both(mb, () => mb.tube('metal_painted', [[0.064, y, -0.62], [0.06, R, REAR]], 0.006, 3, steel));
    return;
  }
  const wire = (points, r = 0.0042, segs = 5) => pipe(mb, 'metal_bare', points, r, { segs, caps: true, ...steel });
  wire([[0.03, 0.765, -0.258], [0.066, y, -0.3], [0.066, y, -0.665], [0.05, y, -0.688], [-0.05, y, -0.688], [-0.066, y, -0.665], [-0.066, y, -0.3], [-0.03, 0.765, -0.258]], 0.005);
  for (const x of [-0.022, 0.022]) wire([[x, y, -0.3], [x, y, -0.688]]);
  for (const z of [-0.33, -0.45, -0.57]) wire([[-0.066, y - 0.004, z], [0.066, y - 0.004, z]]);
  both(mb, () => wire([[0.066, y, -0.6], [0.066, 0.66, -0.585], [0.0625, R, REAR]], 0.0048));
  // Spring clip.
  wire([[-0.045, y + 0.01, -0.32], [-0.045, y + 0.024, -0.45], [-0.04, y + 0.012, -0.6], [0.04, y + 0.012, -0.6], [0.045, y + 0.024, -0.45], [0.045, y + 0.01, -0.32]], 0.0036, 4);
  // Stand.
  wire([[0.072, R, REAR], [0.082, 0.392, -0.76], [0.09, 0.415, -0.9], [-0.09, 0.415, -0.9], [-0.082, 0.392, -0.76], [-0.072, R, REAR]], 0.0068);
  lens(mb, basis([0, 0.52, -0.876], [0, 0.42, -1]), 0.022, 0.022, 0.012, INK.tail, 0, { rim: null });
}

function chainCase(mb, lod) {
  const near = lod === 0;
  const ring = beltAround([CZ, CY, near ? 0.104 : 0.1], [REAR, R, 0.05], near ? 8 : 3);
  if (!near) return extrudeX(mb, 'car_paint', ring, -0.046, -0.022);
  pressed(mb, 'car_paint', ring, -0.02, -0.046, 0.011, { tint: dusted(0xffffff, { high: 0.42, low: 0.18, most: 0.3 }) });
  mb.face('metal_painted', ring.map(([z, y]) => [-0.02, y, z]).reverse(), { color: 0x33302c, ao: 0.6 });
  // Cover plate and a pale stripe, both without lettering.
  turnedX(mb, 'car_paint', [-0.0475, CY, CZ], [[0, -0.003], [0.052, -0.003], [0.056, 0.002]], 14, { smooth: true });
  const at = (z, y) => [-0.0485, y, z];
  mb.face('plastic', [at(-0.2, 0.352), at(-0.4, 0.368), at(-0.4, 0.38), at(-0.2, 0.368)].reverse(), { color: 0xd8c77a });
  return mb;
}

function wheelsAndDrive(rig, lod) {
  const spec = { r: R, w: 0.038, rim: 0.32, rimColor: 0xb3aca0 };
  const bars = lod === 0 ? null : rig.nodes[0].mb;
  spokedWheel(rig, lod, 'front', [0, R, FRONT], spec, lod === 0 ? { parent: 'bars' } : { into: bars });
  spokedWheel(rig, lod, 'rear', [0, R, REAR], spec);
  crankset(rig, lod, [CY, CZ], { ring: 0 });
}

function frontEnd(rig, lod) {
  const mb = rig.node('bars', { pivot: steering.pivot, axis: steering.axis, drive: 'steer' });
  fork(mb, on, AXLE, lod);
  handlebar(mb, on, steering, lod, { hands, sweep: 16, height: 0.958, ahead: 0.034 });
  guard(mb, [0, R, FRONT], 58, 196, lod, { r: GUARD });
  if (lod > 0) return;
  both(mb, () => pipe(mb, 'metal_bare', [[0.026, R + 0.165, FRONT - 0.335], [0.05, R, FRONT]], 0.0026, { segs: 4, color: 0xb9bcbd }));
  stirrup(mb, on, -0.092, { d: 0.036 });
  turnedX(mb, 'metal_bare', [0, R, FRONT], [[0, -0.062], [0.0085, -0.062], [0.0085, 0.062], [0, 0.062]], 6, { color: INK.steel });
  // Ribbons at the bell: a few threads of red and gold.
  for (const [i, c] of [0xb3231f, 0xe0a81e, 0xb3231f].entries()) {
    const p = add(on(0.17), [0.05 + i * 0.006, -0.012, 0.036]);
    const P = steps(0, 1, 2).map((t) => [-0.004, 0.004].map((w) => add(p, [w + 0.004 * i * t, -0.07 * t - 0.012 * i, 0.006 * Math.sin(3 * t + i)])));
    emitGrid(mb, 'plastic', P, gridNormals(P), { color: c });
    emitGrid(mb, 'plastic', P, gridNormals(P, { flip: true }), { color: c, flip: true, lift: 0.0006 });
  }
}

/** The whole at a distance. */
function far(mb) {
  const tube = (a, b, r = 0.016, material = 'car_paint', o = {}) => mb.tube(material, [a, b], r, 3, o);
  tube(on(-0.03), on(0.11), 0.02);
  tube(on(0.078), seatTube(0.79));
  tube(on(0), [0, CY, CZ]);
  tube([0, CY, CZ], seatTube(0.87));
  tube([0, CY, CZ], [0, R, REAR], 0.018);
  tube([0, 0.78, -0.23], [0, R, REAR], 0.014);
  tube(on(-0.04), on(AXLE.t, 0, AXLE.d), 0.022);
  tube(on(0.1), on(0.2), 0.013, 'metal_bare', { color: INK.chrome });
  both(mb, () => mb.tube('metal_bare', [on(0.2, 0, 0.02), [0.14, 0.985, 0.275], [0.3, 0.998, 0.155]], 0.014, 3, { color: 0xb9bcbe }));
  saddle(mb, SADDLE, 2);
  mb.box('metal_painted', -0.066, 0.764, -0.69, 0.066, 0.778, -0.29, { color: 0x5b5751 });
  extrudeX(mb, 'car_paint', beltAround([CZ, CY, 0.1], [REAR, R, 0.05], 2), -0.046, -0.022);
  guard(mb, [0, R, FRONT], 58, 196, 1, { r: GUARD, segs: 3 });
  guard(mb, [0, R, REAR], 30, 196, 1, { r: GUARD, segs: 4 });
  for (const z of [FRONT, REAR]) mb.within(translation(0, R, z), () => wheel(mb, { r: R, w: 0.04, rim: 0.32, kind: 'spoked' }, 2));
}

/** @param {0 | 1 | 2} lod @returns {import('../form.js').Rig} */
export function build(lod) {
  const rig = new RigBuilder('bicycle', lod);
  const mb = rig.body;
  if (lod === 2) {
    far(mb);
    return rig.build();
  }
  frontEnd(rig, lod);
  frame(mb, lod);
  saddle(mb, SADDLE, lod);
  carrier(mb, lod);
  chainCase(mb, lod);
  guard(mb, [0, R, REAR], 22, 196, lod, { r: GUARD, tail: lod === 0 ? 0xe6e4da : null });
  if (lod === 0) both(mb, () => {
    pipe(mb, 'metal_bare', [[0.026, R + 0.13, REAR - 0.353], [0.056, R, REAR]], 0.0026, { segs: 4, color: 0xb9bcbd });
    strap(mb, 'metal_painted', [0.048, R - 0.012, REAR + 0.02], [0.048, R + 0.01, REAR - 0.03], 0.004, 0.03, { color: 0x232425, up: [0, 1, 0] });
  });
  if (lod === 0) turnedX(mb, 'metal_bare', [0, R, REAR], [[0, -0.082], [0.0085, -0.082], [0.0085, 0.082], [0, 0.082]], 6, { color: INK.steel });
  wheelsAndDrive(rig, lod);
  return rig.build();
}
