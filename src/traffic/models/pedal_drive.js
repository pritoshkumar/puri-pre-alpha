// What the bicycle and the cycle rickshaw have in common: crank with pedals that stay under the rider's soles, spoked wheels,
// fork, upright handlebar with rod brakes, sprung saddle, mudguards.

import { add, rotationX, scale, translation } from '../../shared/mesh_builder.js';
import { PI, Sheet, drawHull, ellipsoid, hull, lerp, pipe, steps, turnedX, wheel } from '../form.js';
import { INK, grip, gripLine, strap } from './kit.js';

const DEG = PI / 180;
/** Length of the crank arms; the riders of src/people turn their feet on the same circle. */
export const ARM = 0.165;
const PEDAL_TOP = 0.0135; // above the pedal axle: the soles rest here
const PEDAL_X = 0.103;
const DARK = 0x232425;

/** Points by distance up the steering axis from its pivot, `x` to the left and `d` ahead of it at right angles. */
export const steeringLine = ({ pivot, axis }) => (t, x = 0, d = 0) => [x, pivot[1] + axis[1] * t - axis[2] * d, pivot[2] + axis[2] * t + axis[1] * d];

/** Where a point [y, z] lies along the steering axis and ahead of it. */
export function alongAxis({ pivot, axis }, [y, z]) {
  const [dy, dz] = [y - pivot[1], z - pivot[2]];
  return { t: dy * axis[1] + dz * axis[2], d: -dy * axis[2] + dz * axis[1] };
}

/** Slope of a sole on its pedal, toes up positive, by the angle of the crank arm from the top (radians). */
export const slope = (a) => (-15 - 9 * Math.cos(a - 245 * DEG)) * DEG;

/**
 * Crank, chain wheel and pedals. At angle 0 the left pedal is ahead, level with the axle.
 * @param {[number, number]} c height and position of the crank axle
 * @param {{ring?: number, ringX?: number, arm?: number}} [o] ring: radius of the chain wheel, 0 when a case hides it
 */
export function crankset(rig, lod, [cy, cz], { ring = 0.088, ringX = -0.034, arm = 0.056 } = {}) {
  const near = lod === 0;
  const mb = near ? rig.node('crank', { pivot: [0, cy, cz], drive: 'crank' }) : rig.body;
  turnedX(mb, 'metal_bare', [0, cy, cz], [[0, -arm - 0.012], [0.011, -arm - 0.012], [0.011, arm + 0.012], [0, arm + 0.012]], near ? 8 : 4, { color: 0xb8bbbd });
  for (const s of [1, -1]) {
    const foot = [s * arm, cy, cz + s * ARM];
    strap(mb, 'metal_bare', [s * arm, cy, cz - s * 0.014], add(foot, [0, 0, s * 0.012]), 0.012, 0.021, { color: 0xc3c6c8, faces: near ? undefined : 'xXyY' });
    if (near) mb.tube('metal_bare', [foot, [s * (PEDAL_X + 0.046), cy, foot[2]]], 0.0055, 5, { color: 0xb8bbbd, caps: true });
    const pedal = near ? rig.node(s > 0 ? 'pedal_left' : 'pedal_right', {
      parent: 'crank', pivot: [s * PEDAL_X, cy, foot[2]],
      solve: ({ crank = 0 }) => rotationX(-crank - slope(crank + (s > 0 ? PI / 2 : 1.5 * PI))),
    }) : mb;
    const [x0, x1] = [s * PEDAL_X - 0.041, s * PEDAL_X + 0.041];
    if (!near) {
      mb.box('rubber', x0, cy - PEDAL_TOP, foot[2] - 0.034, x1, cy + PEDAL_TOP, foot[2] + 0.034);
      continue;
    }
    for (const z of [-0.0225, 0.0225]) pedal.box('rubber', x0, cy - PEDAL_TOP, foot[2] + z - 0.0115, x1, cy + PEDAL_TOP, foot[2] + z + 0.0115);
    for (const x of [x0 - 0.002, x1 - 0.001]) pedal.box('metal_painted', x, cy - 0.009, foot[2] - 0.036, x + 0.003, cy + 0.009, foot[2] + 0.036, { color: 0x55565a });
    turnedX(pedal, 'metal_painted', [s * PEDAL_X, cy, foot[2]], [[0.0085, -0.041], [0.0085, 0.041]], 6, { color: 0x55565a });
  }
  if (near && ring > 0) chainWheel(mb, [ringX, cy, cz], ring, 4);
}

/** Toothed wheel with open arms, seen from both sides. */
export function chainWheel(mb, [x, y, z], r, arms = 0) {
  turnedX(mb, 'metal_bare', [x, y, z], [[r - 0.014, -0.002], [r, -0.002], [r, 0.002], [r - 0.014, 0.002], [r - 0.014, -0.002]], 18, { color: 0x9a968e });
  for (let k = 0; k < arms; k++) {
    const a = (k / arms) * PI;
    const p = [0, Math.sin(a) * (r - 0.012), Math.cos(a) * (r - 0.012)];
    strap(mb, 'metal_bare', add([x, y, z], scale(p, -1)), add([x, y, z], p), 0.0036, 0.014, { color: 0x9a968e, faces: 'xXyY', up: [0, Math.cos(a), -Math.sin(a)] });
  }
}

/** Upper and lower run of a chain between two toothed wheels, [y, z, radius] each. */
export function chain(mb, x, a, b, lod) {
  const near = lod === 0;
  const n = near ? 6 : 2;
  for (const s of [1, -1]) {
    const points = steps(0, 1, n).map((t) => [x, lerp(a[0] + s * a[2], b[0] + s * b[2], t) - (s < 0 ? 0.014 * 4 * t * (1 - t) : 0), lerp(a[1], b[1], t)]);
    pipe(mb, 'metal_bare', points, 0.0042, { segs: near ? 4 : 3, color: 0x57514a });
  }
}

/** Spoked wheel as a node of its own (or part of `into` where nothing turns). */
export function spokedWheel(rig, lod, name, at, spec, { parent = null, into = rig.body, drive = name } = {}) {
  const mb = lod === 0 ? rig.node(name, { parent, pivot: at, drive }) : into;
  mb.within(translation(...at), () => wheel(mb, { kind: 'spoked', w: 0.038, rim: 0.32, spokes: 32, hub: 0.024, hubWidth: 0.075, rimColor: 0xb9bbb8, round: 36, ...spec }, lod));
  return mb;
}

/** Fork with a crown; its blades bend forward at the lower end to reach the axle. */
export function fork(mb, on, axle, lod, { crown = -0.05, wide = 0.038, end = 0.05, material = 'car_paint', color } = {}) {
  const near = lod === 0;
  for (const s of [1, -1]) {
    const blade = near
      ? [on(crown, s * wide * 0.7), on(crown - 0.05, s * wide), on(lerp(crown, axle.t, 0.7), s * lerp(wide, end, 0.6), axle.d * 0.12), on(lerp(crown, axle.t, 0.88), s * lerp(wide, end, 0.85), axle.d * 0.45), on(axle.t, s * end, axle.d)]
      : [on(crown, s * wide), on(axle.t, s * end, axle.d)];
    mb.tube(material, blade, near ? [0.0125, 0.0125, 0.011, 0.009, 0.0075] : 0.011, near ? 6 : 3, { color, caps: near });
  }
  strap(mb, material, on(crown - 0.012, -wide - 0.01), on(crown - 0.012, wide + 0.01), 0.026, 0.026, { color });
}

/**
 * Upright bar of a roadster with rubber grips, brake levers and rods, and a bell.
 * @param {(t: number, x?: number, d?: number) => number[]} on see steeringLine()
 * @param {{hands: number[][], sweep: number, height: number, ahead?: number}} o height: of the clamp
 */
export function handlebar(mb, on, steering, lod, { hands, sweep, height, ahead = 0.03, gripColor = 0xffffff }) {
  const near = lod === 0;
  const { pivot, axis } = steering;
  const t = (height - pivot[1]) / axis[1];
  const middle = add(on(t), [0, 0, ahead]);
  // Quill and stem.
  mb.tube('metal_bare', [on(near ? 0.05 : 0.09), on(t - 0.012), middle], near ? [0.0115, 0.0115, 0.012] : 0.0115, near ? 7 : 3, { color: INK.chrome });
  if (near) turnedX(mb, 'metal_bare', middle, [[0, -0.022], [0.0145, -0.022], [0.0165, -0.018], [0.0165, 0.018], [0.0145, 0.022], [0, 0.022]], 8, { color: INK.chrome });
  for (const hand of hands) {
    const s = Math.sign(hand[0]);
    const line = gripLine(hand, sweep);
    const inner = line(-0.075);
    const bar = near
      ? [middle, add(middle, [s * 0.05, 0.002, 0.004]), [s * 0.115, lerp(middle[1], inner[1], 0.55), middle[2] + 0.004], [s * 0.165, lerp(middle[1], inner[1], 0.95), lerp(middle[2], inner[2], 0.45)], inner, line(0.05)]
      : [middle, [s * 0.13, lerp(middle[1], inner[1], 0.7), middle[2]], inner, line(0.05)];
    pipe(mb, 'metal_bare', bar, 0.011, { segs: near ? 6 : 3, curve: near ? 2 : 0, color: INK.chrome });
    grip(mb, line(-0.055), line(0.062), 0.0155, near ? 0 : 1, { color: gripColor });
    if (!near) continue;
    // Rod brake: a flat lever below the grip, turning with a bar along the handlebar.
    pipe(mb, 'metal_bare', [add(line(0.05), [0, -0.034, 0.03]), add(line(-0.03), [0, -0.03, 0.034]), add(inner, [0, -0.024, 0.02]), [s * 0.12, middle[1] - 0.02, middle[2] + 0.004], [s * 0.022, middle[1] - 0.024, middle[2] + 0.012]], 0.0048, { segs: 5, color: 0xcfd2d4, caps: true });
  }
  if (!near) return;
  // Rod down to the brake shoes, and the bell.
  mb.tube('metal_bare', [add(middle, [0, -0.024, 0.012]), on(-0.02, 0, 0.034), on(-0.085, 0, 0.034)], 0.0042, 5, { color: 0xcfd2d4 });
  ellipsoid(mb, 'metal_bare', add(middle, [0.075, 0.018, 0.004]), [0.0265, 0.02, 0.0265], 10, 3, { from: 0, color: 0xe6e9ea });
  turnedX(mb, 'metal_painted', add(middle, [0.075, 0, 0.002]), [[0, -0.009], [0.0105, -0.009], [0.0155, -0.006], [0.0155, 0.006], [0.0105, 0.009], [0, 0.009]], 7, { color: DARK });
  strap(mb, 'metal_bare', add(middle, [0.075, 0.012, -0.012]), add(middle, [0.09, 0.012, -0.04]), 0.008, 0.003, { color: 0xd9dbdc });
}

/** Stirrup of a rod brake round the tyre. */
export function stirrup(mb, on, t, { d = 0.034, wide = 0.034 } = {}) {
  pipe(mb, 'metal_bare', [on(t - 0.075, wide, d * 0.7), on(t - 0.012, wide, d), on(t, wide * 0.6, d), on(t, -wide * 0.6, d), on(t - 0.012, -wide, d), on(t - 0.075, -wide, d * 0.7)], 0.0038, { segs: 4, color: 0xcfd2d4, caps: true });
  for (const s of [1, -1]) mb.box('rubber', s * wide * 0.72 - 0.008, on(t - 0.082)[1], on(t - 0.082, 0, d * 0.7)[2] - 0.02, s * wide * 0.72 + 0.008, on(t - 0.07)[1], on(t - 0.07, 0, d * 0.7)[2] + 0.02);
}

/** Sprung saddle; its top is at `at`. */
export function saddle(mb, [x, y, z], lod, { color = 0x2a2523, wide = 0.105 } = {}) {
  const near = lod === 0;
  const k = wide / 0.105;
  const shape = hull([[-0.142, 0.062 * k, 0.012, 0.022, -0.006, 2.6], [-0.118, 0.096 * k, 0.018, 0.04, -0.008, 2.8], [-0.06, wide, 0.0165, 0.045, -0.013, 2.8], [0, 0.074 * k, 0.0155, 0.038, -0.0155, 2.7], [0.06, 0.04, 0.0145, 0.032, -0.0135, 2.6], [0.12, 0.024, 0.013, 0.026, -0.01, 2.5], [0.148, 0.014, 0.007, 0.014, -0.009, 2.4]]);
  mb.within(translation(x, y, z), () => {
    drawHull(mb, 'plastic', shape, [12, 6, 4][lod], [[-0.142, -0.125, -0.09, -0.04, 0.01, 0.06, 0.115, 0.148], [-0.142, -0.06, 0.05, 0.148], [-0.142, -0.04, 0.148]][lod], { color, ao: (_w, _z, [, h]) => (h < -0.02 ? 0.55 : 1) });
    if (!near) return;
    for (const s of [1, -1]) {
      // Coil springs under the wide end, rails to the nose.
      const c = steps(0, 1, 15).map((t) => [s * 0.06 + 0.0155 * Math.cos(t * 6 * PI), -0.088 + t * 0.052, -0.095 + 0.0155 * Math.sin(t * 6 * PI)]);
      mb.tube('metal_bare', c, 0.0033, 3, { color: 0x8c8880, caps: true });
      pipe(mb, 'metal_bare', [[s * 0.058, -0.09, -0.095], [s * 0.03, -0.072, 0], [s * 0.012, -0.034, 0.1]], 0.0035, { segs: 4, color: 0x8c8880 });
    }
    mb.box('metal_painted', -0.066, -0.093, -0.103, 0.066, -0.086, -0.087, { color: DARK });
  });
}

/**
 * Narrow mudguard over a spoked wheel, from angle a0 to a1 (degrees, 0 ahead, 90 on top).
 * @param {{r: number, width?: number, material?: string, color?: number, tail?: number | null}} o tail: colour of the last piece
 */
export function guard(mb, [x, y, z], a0, a1, lod, { r, width = 0.056, material = 'car_paint', color, tail = null, segs = lod === 0 ? 10 : 5 }) {
  const near = lod === 0;
  const sheet = new Sheet((u, v) => {
    const a = lerp(a0, a1, u) * DEG;
    const k = 2 * v - 1;
    const q = r + 0.011 * (1 - k * k);
    return [x + (k * width) / 2, y + q * Math.sin(a), z + q * Math.cos(a)];
  }, { flip: true });
  const cut = tail === null ? 1 : 0.84;
  const across = near ? [0, 0.25, 0.75, 1] : [0, 0.5, 1];
  const back = { material: 'metal_painted', color: 0x4a3a2c, depth: 0.0022, ao: 0.5 };
  sheet.grid(mb, material, steps(0, cut, segs), across, { color, back });
  if (tail !== null) sheet.grid(mb, 'metal_painted', steps(cut, 1, 2), across, { color: tail, back });
}
