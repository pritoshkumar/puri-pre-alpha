// Automatic scooter of the 110 to 125 cc class in plastic: apron with a big front mudguard, flat floor, one-piece rear body, long
// seat, small wheels, belt drive on the left. No maker's marks. Two bodies: a round one with the lamp in the handle pod, and a
// sharper one with the lamp in the apron, a rising tail and black cast wheels. One in twenty is the old upright scooter with
// gears (scooter_classic.js).

import { add, translation } from '../../shared/mesh_builder.js';
import { PI, RigBuilder, Sheet, basis, beltAround, both, clamp, decal, drawHull, emitGrid, extrudeX, gridNormals, hull, lerp, pipe, pressed, profile, rounded, roundedBox, smooth, steps, turnedX, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { shopper } from './cargo.js';
import { INK, dusted, flower, gauge, grip, gripLine, lemonCharm, lens, lever, mirror, plate, shade, springStrut, strap, worn } from './kit.js';
import { classicDrive, classicFar, classicHead, classicHeadFar, classicRear, classicShield } from './scooter_classic.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: RF, wheelRear: RR, steering, seats } = SPECS.scooter;
const { pivot, axis } = steering;
const DEG = PI / 180;
const BLACK = 0x1f2023;
const PANEL = 0x34363a; // grained plastic inside the apron and round the floor
const VINYL = 0x26272b;
const ALLOY = 0x9da0a0;
const FLOOR = 0.288;

/** Point by distance up the steering axis from its pivot, `x` to the left and `d` ahead of it at right angles. */
const on = (t, x = 0, d = 0) => [x, pivot[1] + axis[1] * t - axis[2] * d, pivot[2] + axis[2] * t + axis[1] * d];

// --- shapes ----------------------------------------------------------------------------------------------------------

/** Apron: `u` from the right edge (-1) over the nose to the left edge (1), `y` the height; `sharp`: how pointed its nose is. */
function apronOf(half, nose, edge, sharp) {
  const [apronHalf, apronNose, apronEdge] = [half, nose, edge].map(profile);
  const apron = new Sheet((u, y) => {
    const [s, c] = [Math.sin((u * PI) / 2), Math.cos((u * PI) / 2)];
    return [apronHalf(y) * Math.sign(s) * Math.abs(s) ** 0.92, y, lerp(apronEdge(y), apronNose(y), Math.max(0, c) ** sharp)];
  }, { domain: [-1, 1, 0.18, 0.83] });
  return { apron, apronHalf, apronEdge };
}

/** Rear body, open below; `w` from 0 on the left over the top (a quarter turn) to the right. It ends LOW radians below its widest line. */
const LOW = 0.95;
const seat = hull([[0.035, 0.092, 0.026, 0.03, 0.706, 3], [0.0, 0.125, 0.046, 0.055, 0.71, 3.6], [-0.1, 0.146, 0.052, 0.06, 0.712, 4], [-0.2, 0.152, 0.053, 0.06, 0.712, 4], [-0.35, 0.158, 0.06, 0.062, 0.717, 4], [-0.5, 0.154, 0.068, 0.062, 0.722, 4], [-0.64, 0.138, 0.066, 0.055, 0.722, 3.6], [-0.71, 0.106, 0.048, 0.04, 0.716, 3.1], [-0.735, 0.078, 0.024, 0.025, 0.71, 2.8]]);

/** Handle pod: `w` round it (0 ahead, a quarter turn on top), `x` across. Lists over x: metres it reaches up, down and ahead. */
const POD = 0.215;
function podOf(up, down, ahead) {
  const over = (list) => {
    const f = profile(list);
    return (x) => f(Math.abs(x));
  };
  const [podUp, podDown, podAhead] = [up, down, ahead].map(over);
  const podMiddle = over([[0, 0.948], [0.08, 0.952], [0.14, 0.968], [0.18, 0.98], [POD, 0.985]]);
  const podAxis = over([[0, 0.352], [0.08, 0.35], [0.14, 0.34], [0.18, 0.33], [POD, 0.32]]);
  const podBehind = over([[0, 0.066], [0.08, 0.064], [0.14, 0.052], [0.18, 0.038], [POD, 0.026]]);
  return new Sheet((w, x) => {
    const [c, s] = [Math.cos(w), Math.sin(w)];
    const k = (v) => Math.sign(v) * Math.abs(v) ** 0.84;
    // The front leans back: its upper part lies further behind.
    const y = podMiddle(x) + (s > 0 ? podUp(x) : podDown(x)) * k(s);
    return [x, y, podAxis(x) + (c > 0 ? podAhead(x) : podBehind(x)) * k(c) - 0.22 * (y - 0.93) * Math.max(0, c)];
  }, { flip: true, domain: [-10, 10, -POD, POD] });
}

const DULL = 0x35363a; // black plastic after some years of sun
const STEEL_WHEEL = { r: RF, w: 0.09, rim: 0.13, kind: 'steel', rimColor: 0xb4b7b9, round: 16 };
const ROUND = {
  ...apronOf([[0.2, 0.165], [0.3, 0.185], [0.42, 0.212], [0.56, 0.215], [0.68, 0.196], [0.77, 0.158], [0.82, 0.118]], [[0.2, 0.42], [0.3, 0.47], [0.42, 0.535], [0.54, 0.585], [0.62, 0.59], [0.7, 0.572], [0.77, 0.535], [0.82, 0.5]], [[0.2, 0.33], [0.3, 0.352], [0.5, 0.368], [0.7, 0.362], [0.82, 0.375]], 1.12),
  body: hull([[0.005, 0.105, 0.165, 0.25, 0.49, 4], [-0.03, 0.128, 0.17, 0.25, 0.49, 3.8], [-0.12, 0.154, 0.165, 0.235, 0.495, 3.4], [-0.3, 0.172, 0.15, 0.2, 0.512, 3.1], [-0.5, 0.172, 0.128, 0.158, 0.542, 2.9], [-0.66, 0.155, 0.108, 0.118, 0.57, 2.8], [-0.78, 0.124, 0.08, 0.086, 0.592, 2.7], [-0.86, 0.088, 0.054, 0.056, 0.604, 2.6]]),
  pod: podOf([[0, 0.072], [0.08, 0.07], [0.14, 0.052], [0.18, 0.036], [POD, 0.024]], [[0, 0.112], [0.08, 0.102], [0.14, 0.07], [0.18, 0.044], [POD, 0.024]], [[0, 0.142], [0.08, 0.13], [0.14, 0.096], [0.18, 0.055], [POD, 0.026]]),
  tail: hull([[-0.902, 0.05, 0.024, 0.024, 0.606, 3], [-0.89, 0.075, 0.038, 0.038, 0.606, 3], [-0.85, 0.1, 0.05, 0.048, 0.603, 3], [-0.82, 0.114, 0.056, 0.052, 0.6, 3]]),
  sharp: false, wheel: STEEL_WHEEL, guard: ['car_paint', undefined],
};
const SHARP = {
  ...apronOf([[0.2, 0.15], [0.3, 0.172], [0.42, 0.2], [0.56, 0.222], [0.68, 0.208], [0.77, 0.172], [0.82, 0.13]], [[0.2, 0.4], [0.3, 0.455], [0.42, 0.53], [0.54, 0.604], [0.61, 0.622], [0.7, 0.596], [0.77, 0.54], [0.82, 0.495]], [[0.2, 0.33], [0.3, 0.35], [0.5, 0.362], [0.7, 0.352], [0.82, 0.37]], 1.75),
  body: hull([[0.005, 0.105, 0.165, 0.25, 0.49, 4], [-0.03, 0.128, 0.17, 0.25, 0.49, 3.6], [-0.12, 0.152, 0.165, 0.225, 0.495, 3], [-0.3, 0.17, 0.146, 0.176, 0.52, 2.6], [-0.5, 0.166, 0.118, 0.13, 0.558, 2.4], [-0.66, 0.144, 0.092, 0.096, 0.594, 2.3], [-0.78, 0.11, 0.066, 0.068, 0.624, 2.2], [-0.86, 0.074, 0.044, 0.046, 0.644, 2.2]]),
  pod: podOf([[0, 0.058], [0.08, 0.055], [0.14, 0.043], [0.18, 0.033], [POD, 0.024]], [[0, 0.08], [0.08, 0.074], [0.14, 0.056], [0.18, 0.04], [POD, 0.024]], [[0, 0.128], [0.08, 0.112], [0.14, 0.078], [0.18, 0.048], [POD, 0.026]]),
  tail: hull([[-0.9, 0.034, 0.018, 0.02, 0.65, 2.4], [-0.888, 0.058, 0.032, 0.034, 0.649, 2.4], [-0.85, 0.084, 0.0505, 0.0525, 0.6415, 2.4], [-0.82, 0.101, 0.0595, 0.0615, 0.634, 2.3]]),
  sharp: true, wheel: { ...STEEL_WHEEL, kind: 'mag', spokes: 5, hub: 0.05, hubWidth: 0.094, rimColor: 0x2b2c2f }, guard: ['plastic', DULL],
};
/** form: which body, null for the old one with gears; mirrors: on which sides there is one left; load: bag on the hook between the feet. */
const STYLES = [
  { form: ROUND, mirrors: [1, -1] },
  { form: SHARP, mirrors: [1, -1] },
  { form: ROUND, mirrors: [-1], load: true },
  { form: null, mirrors: [1, -1] },
];
export const LOOKS = STYLES.length;
/** Modelled; the old scooter with gears is one of twenty. */
export const SHARES = [27, 24, 6, 3];

// ----------------------------------------------------------------------------------------------------------------------

function wheels(rig, lod, spec) {
  const front = lod === 0 ? rig.node('front', { parent: 'bars', pivot: [0, RF, FRONT], drive: 'front' }) : lod === 1 ? rig.nodes[0].mb : rig.body;
  front.within(translation(0, RF, FRONT), () => wheel(front, spec, lod));
  const rear = lod === 0 ? rig.node('rear', { pivot: [0, RR, REAR], drive: 'rear' }) : rig.body;
  rear.within(translation(0, RR, REAR), () => wheel(rear, { ...spec, r: RR, rim: 0.125 }, lod));
}

/** Handle pod, column, fork and front mudguard: everything that turns with the front wheel. */
function frontEnd(rig, lod, { form, mirrors }) {
  const near = lod === 0;
  const classic = !form;
  const [shell, tone] = form ? form.guard : ROUND.guard;
  const mb = rig.node('bars', { pivot, axis, drive: 'steer' });
  // Mudguard: a deep bowl over the upper half of the wheel.
  const guard = new Sheet((q, k) => {
    const w = lerp(14, 163, q) * DEG;
    const p = (k - 0.5) * PI * 0.999;
    const [s, c] = [Math.sin(p), Math.max(0, Math.cos(p))];
    const skirt = lerp(0.03, 0.115, Math.sin(PI * clamp(q * 0.94 + 0.04, 0, 1)) ** 0.8);
    const r = lerp(0.268, 0.282, Math.sin(PI * q)) - skirt + skirt * c ** 0.62;
    return [Math.sign(s) * Math.abs(s) ** 0.72 * (0.093 - 0.026 * Math.abs(2 * q - 1) ** 3), RF + r * Math.sin(w), FRONT + r * Math.cos(w)];
  }, { flip: true });
  guard.grid(mb, shell, steps(0, 1, near ? 10 : 5), near ? [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1] : [0, 0.25, 0.75, 1], { tint: shell === 'car_paint' ? worn({ high: 0.5, low: 0.2, most: 0.3 }) : dusted(tone, { high: 0.46, low: 0.2, most: 0.5 }), back: { color: 0x3a342c, material: 'metal_painted', depth: 0.004, ao: 0.4, hem: near ? undefined : false } });
  // Fork legs, links and springs beside the wheel.
  both(mb, () => {
    mb.tube('metal_painted', near ? [on(-0.32, 0.062), on(-0.53, 0.062), [0.062, 0.215, 0.712]] : [on(-0.3, 0.062), [0.062, 0.215, 0.712]], 0.0135, near ? 6 : 3, { color: BLACK, caps: near });
    if (!near) return;
    strap(mb, 'metal_painted', [0.07, 0.216, 0.722], [0.07, RF, FRONT - 0.018], 0.034, 0.012, { color: 0x3a3b3d, up: [1, 0, 0] });
    springStrut(mb, [0.074, RF + 0.01, FRONT + 0.012], [0.07, 0.4, FRONT - 0.042], 0.0165, 0, { turns: 6, wire: 0.004, color: 0x8b1f1f });
    turnedX(mb, 'metal_bare', [0.03, RF, FRONT], [[0.0135, 0], [0.0135, 0.055], [0.01, 0.06], [0, 0.06]], 6, { color: INK.steel });
  });
  if (near) {
    // Bright trim on the edge of the mudguard, a charm tied to it.
    if (!form?.sharp) guard.bead(mb, 'metal_bare', [0.1, 0.2, 0.3, 0.4].map((q) => [q, 0.5]), 0.026, 0.0055, { closed: false, lift: -0.0012, color: INK.chrome });
    lemonCharm(mb, [0.058, 0.44, 0.83], 0.8);
  }

  // Column and pod.
  mb.tube('plastic', near ? [on(0.02), on(0.12), on(classic ? 0.19 : 0.23)] : [on(0.02), on(classic ? 0.17 : 0.22)], near ? [0.05, 0.046, 0.06] : 0.05, near ? 10 : 5, { color: BLACK, ao: 0.75, caps: near && classic });
  if (classic) {
    mb.tube('metal_painted', [on(-0.24), on(0.03)], 0.024, near ? 8 : 4, { color: BLACK, caps: near });
    classicHead(mb, lod);
  } else handlePod(mb, near, form);
  bars(mb, near, form, mirrors);
}

/** Casing round the middle of the bars with lamp and indicators. */
function handlePod(mb, near, { pod, sharp }) {
  const xs = near ? [-POD, -0.19, -0.145, -0.095, -0.05, 0, 0.05, 0.095, 0.145, 0.19, POD] : [-POD, -0.17, -0.08, 0.08, 0.17, POD];
  const around = near ? 14 : 8;
  const ws = steps(0, 2 * PI, around);
  // Painted ahead and on top, grained plastic towards the rider.
  const [first, last] = near ? [2, 10] : [1, 5];
  pod.grid(mb, 'plastic', ws.slice(first, last + 1), xs, { color: PANEL });
  pod.grid(mb, 'car_paint', [...ws.slice(last), ...ws.slice(1, first + 1).map((w) => w + 2 * PI)], xs);
  for (const s of [-1, 1]) {
    const ring = ws.slice(0, -1).map((w) => pod.at(w, s * POD));
    mb.face('plastic', s > 0 ? ring.reverse() : ring, { color: BLACK });
  }
  const grid = [ws.map((w) => w + 2 * PI).concat(ws), xs];
  const on2 = (list) => list.map(([w, x]) => [w + 2 * PI, x]);
  if (sharp) {
    // A dark visor instead of the lamp, which sits in the apron.
    pod.trim(mb, 'plastic', [on2(near ? rounded([[0.1, -0.075], [1.0, -0.1], [1.0, 0.1], [0.1, 0.075]], 0.03, 2) : [[0.1, -0.075], [1.0, -0.1], [1.0, 0.1], [0.1, 0.075]])], ...grid, { lift: near ? 0.004 : 0.003, skirt: near ? 0.0045 : 0, color: BLACK });
    if (near) for (const w of [-0.5, -0.32, -0.14]) pod.bead(mb, 'plastic', on2([[w, -0.055], [w, 0.055]]), 0.008, 0.004, { closed: false, color: BLACK });
  }
  const lamp = on2(rounded(near ? [[-0.72, -0.088], [0.42, -0.072], [0.42, 0.072], [-0.72, 0.088]] : [[-0.72, -0.08], [0.42, -0.08], [0.42, 0.08], [-0.72, 0.08]], near ? 0.05 : 0, 3));
  if (!sharp) pod.trim(mb, 'plastic', [lamp], ...grid, { lift: near ? 0.004 : 0.003, color: near ? 0xffffff : 0xd6dadc, tint: near ? (w, x) => shade(0xf3f6f7, 0.86 + 0.14 * Math.cos(70 * x + 3 * w)) : null });
  for (const s of [-1, 1]) {
    const eye = (sharp ? [[-0.35, 0.088], [0.05, 0.096], [0.02, 0.172], [-0.2, 0.176]] : [[-0.62, 0.1], [0.12, 0.1], [0.02, 0.162], [-0.4, 0.162]]).map(([w, x]) => [w + 2 * PI, s * x]);
    pod.trim(mb, 'plastic', [s > 0 ? eye.slice().reverse() : eye].map((r) => (areaSign(r) > 0 ? r : r.slice().reverse())), ...grid, { lift: near ? 0.004 : 0.003, skirt: near ? 0.0045 : 0, color: INK.amber });
  }
  if (near && !sharp) {
    pod.bead(mb, 'plastic', lamp, 0.02, 0.006, { color: BLACK });
    // The bulb in its bowl behind the glass.
    lens(mb, pod.place(-0.14 + 2 * PI, 0, 0.002), 0.034, 0.03, 0.007, 0xa3adb3, 0, { rim: null, material: 'metal_bare', closed: true });
    lens(mb, pod.place(-0.14 + 2 * PI, 0, 0.007), 0.013, 0.012, 0.006, 0xfbeec2, 0, { rim: null, material: 'plastic', closed: true });
  }
}

const areaSign = (r) => r.reduce((s, p, i) => {
  const q = r[(i + 1) % r.length];
  return s + p[0] * q[1] - q[0] * p[1];
}, 0);

function bars(mb, near, form, mirrors) {
  const classic = !form;
  for (const hand of seats[0].hands) {
    const s = Math.sign(hand[0]);
    const line = gripLine(hand, 10);
    pipe(mb, 'metal_painted', [[s * 0.2, 0.984, 0.312], line(-0.055), line(0.05)], 0.011, { segs: near ? 6 : 4, color: BLACK });
    grip(mb, line(-0.056), line(0.062), 0.0165, near ? 0 : 1);
    const stalk = near ? [[s * 0.125, 1.012, 0.35], [s * 0.15, 1.05, 0.362], [s * 0.2, 1.094, 0.374], [s * 0.243, 1.108, 0.37]] : [[s * 0.13, 1.01, 0.352], [s * 0.243, 1.108, 0.37]];
    if (mirrors.includes(s)) mirror(mb, stalk, [-s * 0.2, 0.1, -1], { w: 0.125, h: 0.084, r: near ? 0.0055 : 0.007 }, near ? 0 : 1);
    if (!near) continue;
    lever(mb, [[s * 0.195, 0.982, 0.342], [s * 0.225, 0.982, 0.362], [s * 0.29, 0.978, 0.352], [s * 0.336, 0.974, 0.33]], 0.006, 0);
    if (!classic) for (const [i, c] of [[0, INK.amber], [1, s > 0 ? 0x77797c : INK.red]]) mb.within(form.pod.place(2.0, s * (0.155 + i * 0.026), 0), () => mb.box('plastic', -0.007, -0.008, -0.003, 0.007, 0.008, 0.007, { color: c, faces: 'xXyYz' }));
    mb.tube('rubber', [[s * 0.2, 0.97, 0.342], [s * 0.16, 0.93, 0.375], [s * 0.08, 0.86, 0.4], [s * 0.04, 0.8, 0.43]], 0.0035, 4, { caps: true });
  }
  if (!near || classic) return;
  // Instruments: a wide hood with one large dial, a small one and warning lamps.
  mb.within(basis([0, 0.998, 0.318], [0, 0.78, -0.625]), () => {
    roundedBox(mb, 'plastic', -0.105, -0.0455, -0.03, 0.105, 0.046, 0.008, 0.013, { color: BLACK });
    gauge(mb, translation(0.022, 0.002, 0.012), 0.036, { turn: -0.25, marks: 9 });
    gauge(mb, translation(-0.062, 0.002, 0.012), 0.024, { turn: 0.1, marks: 5 });
    for (const [i, c] of [INK.green, INK.amber, 0x2a62b8].entries()) mb.box('plastic', 0.072, -0.022 + i * 0.017, 0.008, 0.088, -0.012 + i * 0.017, 0.0105, { color: c, faces: 'xXyYz' });
  });
}

/** Shopping bag on the hook: where it hangs, its size and colours. */
const BAG = [[0, 0.69, 0.268], [0.11, 0.24, 0.1], [0xa39a86, 0x2f5b74, 0x8a3430]];

/** Apron with the panel behind it, floor, sills. */
function shield(mb, lod, { form: { apron, apronHalf, apronEdge, sharp }, load }) {
  const near = lod === 0;
  const us = near ? [-0.88, -0.74, -0.58, -0.42, -0.26, -0.12, 0, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88] : [-0.7, -0.35, 0, 0.35, 0.7];
  const ys = near ? [0.36, 0.44, 0.52, 0.6, 0.68, 0.75] : [0.42, 0.56, 0.7];
  const paint = worn({ high: 0.62, low: 0.25, most: 0.32 });
  const arch = near ? [[-0.6, 0.262], [-0.52, 0.36], [-0.38, 0.47], [-0.2, 0.527], [0, 0.543], [0.2, 0.527], [0.38, 0.47], [0.52, 0.36], [0.6, 0.262]] : [[-0.6, 0.262], [-0.45, 0.42], [0, 0.543], [0.45, 0.42], [0.6, 0.262]];
  const outline = [[-1, 0.25], ...arch, [1, 0.25], [1, 0.82], [-1, 0.82]];
  apron.trim(mb, 'car_paint', [outline], us, ys, { tint: paint, back: { material: 'plastic', color: BLACK, depth: 0.004, ao: 0.4 } });
  if (sharp) apronLamp(mb, near, apron, us, ys);
  if (!near) plate(mb, apron.place(0, 0.745, 0.016), 0.23, 0.045, INK.plateWhite, lod);
  if (load) shopper(mb, ...BAG, lod);

  // Panel towards the rider, with a glove box, a hook for bags and the lock.
  const inner = new Sheet((u, y) => {
    const swell = 0.055 * Math.cos((u * PI) / 2) ** 0.7 * smooth((y - 0.3) / 0.12) * smooth((0.86 - y) / 0.2);
    return [apronHalf(y) * 0.985 * u, y, apronEdge(y) + 0.004 - swell];
  }, { flip: true, domain: [-1, 1, 0.25, 0.83] });
  inner.grid(mb, 'plastic', near ? [-1, -0.9, -0.7, -0.4, 0, 0.4, 0.7, 0.9, 1] : [-1, -0.7, 0, 0.7, 1], near ? [FLOOR - 0.01, 0.34, 0.42, 0.52, 0.62, 0.72, 0.815] : [FLOOR - 0.01, 0.42, 0.7, 0.815], { color: PANEL, tint: dusted(0xffffff, { high: 0.5, low: 0.25, most: 0.4 }), ao: (_u, y) => lerp(0.62, 0.95, smooth((y - 0.3) / 0.4)) });
  // Top between the two, round the column.
  const lid = (near ? steps(-1, 1, 10) : steps(-1, 1, 4)).map((u) => [inner.at(u, 0.815), apron.at(u, 0.815)]);
  emitGrid(mb, 'plastic', lid, gridNormals(lid, { flip: false }).map((r) => r.map(() => [0, 1, 0])), { color: BLACK, flip: gridNormals(lid)[1][0][1] < 0, ao: 0.8 });

  // Wheel arch behind the mudguard; it narrows upwards with the apron.
  const archHalf = profile(sharp ? [[0.25, 0.15], [0.34, 0.16], [0.42, 0.158], [0.47, 0.143], [0.503, 0.12]] : [[0.25, 0.172], [0.34, 0.187], [0.42, 0.186], [0.47, 0.166], [0.503, 0.13]]);
  const reach = near ? 0.3 : 0.31;
  const P = steps(116, 176, near ? 6 : 3).map((a) => {
    const y = RF + reach * Math.sin(a * DEG);
    const wide = archHalf(y);
    return [-wide, wide].map((x) => [x, y, FRONT + reach * Math.cos(a * DEG)]);
  });
  P.unshift([-0.115, 0.115].map((x) => [x, 0.568, 0.528]));
  const facing = gridNormals(P)[1][0][2] > 0;
  emitGrid(mb, 'interior_dark', P, gridNormals(P, { flip: !facing }), { flip: !facing, ao: 0.4 });

  // Floor with a ribbed mat; painted sills below it.
  const top = FLOOR - (near ? 0.004 : 0.012);
  const sill = [[0.36, top], [-0.03, top], [-0.13, 0.262], [-0.1, 0.205], [0.28, 0.185], [0.345, 0.21]];
  both(mb, () => pressed(mb, 'car_paint', near ? rounded(sill.slice().reverse(), [0.03, 0.03, 0.02, 0.03, 0, 0], 2) : sill.slice().reverse(), 0.12, 0.182, 0.014, { tint: worn({ high: 0.32, low: 0.18, most: 0.3 }) }));
  mb.box('plastic', -0.176, FLOOR - 0.03, -0.02, 0.176, FLOOR, 0.362, { color: PANEL, faces: near ? 'xXyYzZ' : 'xXyYz', ao: 0.8 });
  mb.box('interior_dark', -0.13, 0.19, -0.1, 0.13, FLOOR - 0.03, 0.33, { ao: 0.35 });
  if (!near) return;
  for (let i = 0; i < 9; i++) mb.box('rubber', -0.15, FLOOR, 0.012 + i * 0.036, 0.15, FLOOR + 0.0045, 0.034 + i * 0.036, { color: 0xe6e0d4, faces: 'xXyzZ', ao: 0.8 });
  // Glove-box lid, lock, hook.
  const lidLine = rounded([[-0.62, 0.42], [0.62, 0.42], [0.55, 0.64], [-0.55, 0.64]], 0.06, 2);
  inner.bead(mb, 'plastic', lidLine, 0.02, 0.004, { color: 0x202124 });
  mb.within(inner.place(-0.45, 0.735, 0.001), () => turnedAhead(mb));
  pipe(mb, 'metal_bare', [inner.point(0.1, 0.7, 0), inner.point(0.1, 0.695, 0.03), inner.point(0.1, 0.675, 0.034), inner.point(0.1, 0.67, 0.02)], 0.004, { segs: 5, color: INK.steel, caps: true });
  // Trim along the edge of the apron, horn grille, sticker, blank plate.
  both(mb, () => pipe(mb, 'plastic', steps(0.262, 0.79, 6).map((y) => apron.at(1, y)), 0.0065, { segs: 5, color: BLACK, caps: true }));
  if (!sharp) for (let i = 0; i < 4; i++) apron.bead(mb, 'plastic', steps(-0.17, 0.17, 2).map((u) => [u, 0.6 + i * 0.02]), 0.009, 0.004, { closed: false, color: BLACK });
  if (!sharp) flower(mb, apron.place(0.42, 0.68, 0.004), 0.03, 6, 0xa8322c, 0xd9ab3c);
  plate(mb, apron.place(0, 0.745, 0.016), 0.23, 0.045, INK.plateWhite, 0);
  // Bright guard tubes on both sides of the apron.
  both(mb, () => pipe(mb, 'metal_bare', [[0.17, 0.225, 0.27], [0.232, 0.25, 0.33], [0.26, 0.33, 0.4], [0.254, 0.43, 0.445], [0.222, 0.5, 0.455], [0.19, 0.515, 0.44]], 0.0095, { segs: 6, curve: 2, color: INK.chrome, caps: true }));
}

/** Lamp in the nose of the apron: two fields under one pane, like a pair of brows. */
function apronLamp(mb, near, apron, us, ys) {
  const half = [[0, 0.578], [0.2, 0.592], [0.36, 0.652], [0.3, 0.69], [0.12, 0.684], [0, 0.672]];
  const ring = (list) => [...list, ...list.slice(1, -1).reverse().map(([u, y]) => [-u, y])];
  const out = ring(half.map(([u, y]) => [u * 1.09, 0.634 + (y - 0.634) * 1.18]));
  if (!near) {
    apron.trim(mb, 'plastic', [out], us, ys, { lift: 0.003, color: BLACK });
    return apron.trim(mb, 'plastic', [ring(half)], us, ys, { lift: 0.0085, color: 0xd6dadc });
  }
  apron.trim(mb, 'plastic', [rounded(out, 0.012, 2)], us, ys, { lift: 0.0032, skirt: 0.0036, color: BLACK });
  for (const s of [-1, 1]) {
    const eye = [[0.018, 0.59], [0.19, 0.602], [0.335, 0.653], [0.285, 0.682], [0.12, 0.675], [0.018, 0.662]].map(([u, y]) => [s * u, y]);
    apron.trim(mb, 'plastic', [rounded(s > 0 ? eye : eye.reverse(), 0.012, 2)], us, ys, { lift: 0.006, skirt: 0.003, tint: (u, y) => shade(0xf3f6f7, 0.84 + 0.16 * Math.cos(34 * u + 40 * y)) });
    lens(mb, apron.place(s * 0.15, 0.638, 0.0062), 0.018, 0.018, 0.006, 0xfbeec2, 0, { rim: 0x8f979b, closed: true });
  }
  return mb;
}

/** Ignition lock with key. Local z towards the rider. */
function turnedAhead(mb) {
  mb.within([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0].map((v, i) => (i === 6 ? -1 : i === 9 ? 1 : v)), () => mb.lathe('metal_bare', [[0.017, 0], [0.016, 0.006], [0, 0.007]], 10, { color: 0xb6b9bb }));
  mb.box('metal_bare', -0.0012, -0.008, 0.006, 0.0012, 0.008, 0.03, { color: 0xd9dbdc });
  mb.box('plastic', -0.003, -0.012, 0.03, 0.003, 0.012, 0.052, { color: BLACK });
}

/** Sticker on both sides of the body: outline as [z, y], cut along the lines the body is drawn with. */
function sideMark(mb, body, outline, ws, zs, color) {
  const left = outline.flatMap(([z, y], i) => {
    const [z1, y1] = outline[(i + 1) % outline.length];
    return steps(0, 1, 4).slice(0, -1).map((t) => [body.angle(lerp(y, y1, t), lerp(z, z1, t)), lerp(z, z1, t)]);
  });
  for (const side of [left, left.map(([w, z]) => [PI - w, z])]) body.trim(mb, 'plastic', [areaSign(side) > 0 ? side : side.slice().reverse()], ws, zs, { lift: 0.003, skirt: 0.0035, color });
}

/** Rear body, seat, tail lamp, grab rail. */
function rear(mb, lod, { form: { body, tail, sharp } }) {
  const near = lod === 0;
  const zs = near ? [0.005, -0.03, -0.08, -0.16, -0.26, -0.37, -0.48, -0.58, -0.66, -0.73, -0.79, -0.83, -0.86] : [0.005, -0.08, -0.3, -0.55, -0.75, -0.832];
  const n = near ? 12 : 6;
  const ws = steps(-LOW, PI + LOW, n);
  const paint = worn({ high: 0.62, low: 0.3, most: 0.32 });
  const back = { material: 'interior_dark', color: 0x8a8a8a, depth: 0.005, ao: 0.35 };
  if (sharp) {
    // Below the crease grained black plastic, above it paint.
    const k = near ? 2 : 1;
    const low = dusted(DULL, { high: 0.56, low: 0.28, most: 0.5 });
    body.grid(mb, 'plastic', ws.slice(0, k + 1), zs, { tint: low, back: { ...back, hem: false } });
    body.grid(mb, 'car_paint', ws.slice(k, n - k + 1), zs, { tint: paint, back: { ...back, hem: false } });
    body.grid(mb, 'plastic', ws.slice(n - k), zs, { tint: low, back: { ...back, hem: false } });
  } else body.grid(mb, 'car_paint', ws, zs, { tint: paint, back });
  mb.face('car_paint', ws.map((w) => body.at(w, 0.005)), {});
  if (near) {
    // Crease along the side, bright line with a sticker above it.
    const line = (list) => list.map(([z, y]) => [body.angle(y, z), z]);
    const crease = line([[-0.1, 0.43], [-0.3, 0.452], [-0.5, 0.5], [-0.68, 0.552], [-0.8, 0.592]]);
    if (!sharp) for (const c of [crease, crease.map(([w, z]) => [PI - w, z])]) body.bead(mb, 'metal_bare', c, 0.05, 0.004, { closed: false, color: 0xc3c6c8 });
    const marks = sharp ? [[[[-0.2, 0.5], [-0.27, 0.5], [-0.42, 0.62], [-0.36, 0.62]], 0x8f959b], [[[-0.31, 0.5], [-0.34, 0.5], [-0.49, 0.62], [-0.46, 0.62]], 0x8f959b]] : [[[[-0.36, 0.545], [-0.56, 0.578], [-0.6, 0.592], [-0.4, 0.565]], 0xa8322c]];
    for (const [outline, color] of marks) sideMark(mb, body, outline, ws, zs, color);
  }

  const ts = near ? [0.035, 0.018, -0.02, -0.1, -0.2, -0.34, -0.47, -0.57, -0.65, -0.705, -0.735] : [0.035, -0.02, -0.2, -0.5, -0.68, -0.735];
  drawHull(mb, 'plastic', seat, near ? 12 : 8, ts, { color: VINYL, ao: (_w, _z, [, y]) => lerp(0.5, 1, smooth((y - 0.65) / 0.07)) });
  if (near) {
    both(mb, () => seat.bead(mb, 'plastic', ts.slice(1, -1).map((z) => [0.6, z]), 0.05, 0.004, { closed: false, color: 0x45464b }));
    for (const z of [-0.33, -0.36]) seat.bead(mb, 'plastic', steps(0.6, PI - 0.6, 5).map((w) => [w, z]), 0.012, 0.003, { closed: false, color: 0x1b1c1e });
    // A torn corner closed with tape.
    seat.trim(mb, 'plastic', [[[0.75, -0.03], [1.15, -0.035], [1.12, -0.1], [0.72, -0.09]].reverse()], steps(0, 2 * PI, 12), ts, { lift: 0.003, color: 0x6a4f3a, skirt: 0.0035 });
  }

  // Tail lamp round the end of the body, with amber corners.
  const lz = near ? [tail.domain[2], sharp ? -0.888 : -0.89, -0.85, -0.82] : [tail.domain[2], -0.872, -0.82];
  drawHull(mb, 'plastic', tail, near ? 12 : 8, lz, { caps: 'back', color: INK.tail });
  const amber = sharp ? [[-0.822, 0.62], [-0.822, 0.655], [-0.866, 0.655], [-0.866, 0.63]] : [[-0.822, 0.578], [-0.822, 0.628], [-0.868, 0.622], [-0.868, 0.584]];
  if (near) decal(mb, 'plastic', tail, amber, 12, lz, { color: INK.amber, skirt: 0.0035 });

  // Grab rail of cast alloy.
  const rail = near ? [[0.15, 0.668, -0.47], [0.172, 0.69, -0.56], [0.168, 0.745, -0.68], [0.13, 0.796, -0.768], [0.06, 0.81, -0.79]] : [[0.15, 0.668, -0.47], [0.17, 0.74, -0.68], [0.07, 0.808, -0.788]];
  pipe(mb, 'metal_painted', [...rail, ...rail.map(([x, y, z]) => [-x, y, z]).reverse()], near ? 0.0125 : 0.0115, { segs: near ? 6 : 3, curve: near ? 2 : 0, color: 0xc3c6c8, caps: true });
}

/** Drive unit, exhaust, rear mudguard, stand, pegs, guard for saris. */
function machinery(mb, lod, classic) {
  const near = lod === 0;
  if (classic) classicDrive(mb, lod);
  else beltDrive(mb, near);

  // Mudguard behind the rear wheel, flap with the blank plate.
  const guard = new Sheet((u, v) => {
    const a = lerp(70, 176, u) * DEG;
    const k = 2 * v - 1;
    const r = lerp(0.255, 0.285, smooth(u)) + 0.012 * (1 - k * k);
    return [k * 0.075, RR + r * Math.sin(a), REAR + r * Math.cos(a)];
  }, { flip: true });
  guard.grid(mb, 'plastic', steps(0, 1, near ? 8 : 3), steps(0, 1, near ? 3 : 1), { color: BLACK, back: { color: 0x3a342c, depth: 0.004, ao: 0.4 } });
  plate(mb, basis([0, 0.462, -0.899], [0, 0.18, -1]), 0.2, 0.1, INK.plateWhite, lod);
  strap(mb, 'metal_painted', [0, classic ? 0.555 : 0.535, classic ? -0.855 : -0.845], [0, 0.45, -0.892], 0.1, 0.004, { color: BLACK });

  // Pegs of the pillion.
  const [qx, qy, qz] = seats[1].feet[0];
  both(mb, () => mb.tube('rubber', [[qx - 0.058, qy - 0.016, qz], [qx + 0.045, qy - 0.016, qz]], 0.013, near ? 7 : 4, { caps: true }));
  if (!near) return;
  both(mb, () => pipe(mb, 'metal_painted', [[0.1, 0.3, -0.33], [qx - 0.055, qy - 0.016, qz]], 0.011, { segs: 5, color: BLACK }));
  lens(mb, basis([0, 0.38, -0.899], [0, 0.1, -1]), 0.024, 0.017, 0.008, INK.tail, 0, { closed: true });
  // Centre stand and side stand, both up.
  both(mb, () => pipe(mb, 'metal_painted', [[0.07, 0.175, -0.2], [0.095, 0.135, -0.3], [0.1, 0.125, -0.4], [0.13, 0.112, -0.415]], 0.0095, { segs: 5, color: BLACK, caps: true }));
  pipe(mb, 'metal_painted', [[-0.097, 0.13, -0.33], [0.097, 0.13, -0.33]], 0.007, { segs: 5, color: BLACK });
  pipe(mb, 'metal_painted', [[0.15, 0.2, 0.06], [0.165, 0.18, -0.02], [0.17, 0.172, -0.2]], 0.0075, { segs: 5, color: BLACK, caps: true });
  if (classic) return;
  // Guard of bent wire that keeps a sari off the wheel.
  const wire = { color: 0x232427 };
  pipe(mb, 'metal_painted', [[0.15, 0.51, -0.6], [0.188, 0.505, -0.66], [0.196, 0.5, -0.8], [0.186, 0.42, -0.875], [0.18, 0.31, -0.85], [0.178, 0.285, -0.7], [0.176, 0.3, -0.56], [0.135, 0.33, -0.52]], 0.006, { segs: 5, curve: 2, ...wire, caps: true });
  for (const [y, z] of [[0.46, -0.85], [0.415, -0.872], [0.37, -0.868], [0.325, -0.855]]) mb.tube('metal_painted', [[0.175, y, -0.545], [0.19, y, -0.7], [0.185, y, z]], 0.003, 4, wire);
  pipe(mb, 'metal_painted', [[0.176, 0.3, -0.56], [0.175, 0.4, -0.545], [0.162, 0.5, -0.57]], 0.005, { segs: 4, ...wire });
}

/** Belt case, engine and exhaust of the automatic scooter. */
function beltDrive(mb, near) {
  // Belt case on the left with its cover, air box above.
  const belt = beltAround([-0.2, 0.262, 0.078], [REAR, RR, 0.094], near ? 6 : 3);
  if (near) {
    mb.face('metal_painted', belt.map(([z, y]) => [0.05, y, z]), { color: 0x3c3a37, ao: 0.5 });
    pressed(mb, 'metal_painted', belt, 0.05, 0.112, 0.014, { color: ALLOY, tint: dusted(0xffffff, { high: 0.4, low: 0.12, most: 0.35 }), ao: 0.9 });
    pressed(mb, 'metal_painted', beltAround([-0.215, 0.262, 0.05], [-0.42, 0.24, 0.034], 5), 0.108, 0.122, 0.008, { color: 0x7e8182 });
    turnedX(mb, 'metal_bare', [0.11, RR, REAR], [[0.05, 0], [0.046, 0.007], [0, 0.009]], 10, { smooth: true, color: 0xc8cbcc });
    roundedBox(mb, 'plastic', 0.052, 0.318, -0.74, 0.142, 0.425, -0.5, 0.018, { color: 0xb9bcbe });
    for (let i = 0; i < 3; i++) mb.box('plastic', 0.14, 0.345 + i * 0.022, -0.71, 0.1445, 0.355 + i * 0.022, -0.53, { color: 0x8d9092, faces: 'xyYzZ' });
    // Kick lever, folded forward.
    pipe(mb, 'metal_painted', [[0.12, 0.24, -0.42], [0.138, 0.24, -0.4], [0.142, 0.262, -0.27]], 0.0085, { segs: 5, color: BLACK });
    mb.tube('rubber', [[0.138, 0.264, -0.27], [0.186, 0.268, -0.268]], 0.0105, 6, { caps: true });
  } else {
    extrudeX(mb, 'metal_painted', belt, 0.05, 0.115, { color: ALLOY });
    mb.box('plastic', 0.052, 0.32, -0.74, 0.142, 0.42, -0.5, { color: 0xb9bcbe, faces: 'xXyYzZ' });
  }
  // Engine with its fan on the right.
  mb.box('metal_painted', -0.09, 0.165, -0.4, 0.052, 0.38, -0.14, { color: 0x56585a, ao: 0.55 });
  if (near) {
    pressed(mb, 'plastic', beltAround([-0.25, 0.268, 0.088], [-0.2, 0.32, 0.05], 6), -0.088, -0.128, 0.016, { color: BLACK, ao: 0.8 });
    for (let i = 0; i < 6; i++) mb.box('interior_dark', -0.131, 0.222 + i * 0.018, -0.3, -0.127, 0.23 + i * 0.018, -0.2, { color: 0xb0a898, faces: 'XyY' });
    both(mb, () => pipe(mb, 'metal_painted', [[0.075, 0.27, -0.12], [0.075, 0.24, -0.05], [0.075, 0.21, 0.05]], 0.012, { segs: 5, color: BLACK }));
    springStrut(mb, [0.09, 0.32, -0.67], [0.088, 0.52, -0.6], 0.024, 0, { turns: 5, wire: 0.0055, color: 0x232427 });
  }

  // Exhaust with a bright guard.
  const pipeEnd = [-0.125, 0.212, -0.3];
  pipe(mb, 'metal_bare', near ? [[-0.03, 0.18, -0.14], [-0.085, 0.158, -0.2], pipeEnd] : [[-0.03, 0.18, -0.14], pipeEnd], 0.015, { segs: near ? 6 : 3, color: 0x9b8c7b, caps: true });
  mb.tube('metal_painted', near ? [[-0.122, 0.208, -0.28], [-0.128, 0.217, -0.35], [-0.137, 0.25, -0.58], [-0.142, 0.274, -0.76], [-0.143, 0.278, -0.79]] : [[-0.122, 0.208, -0.28], [-0.128, 0.217, -0.36], [-0.143, 0.278, -0.79]], near ? [0.018, 0.043, 0.047, 0.045, 0.034] : [0.02, 0.044, 0.04], near ? 10 : 5, { color: 0x2f2d2b, caps: true });
  if (near) {
    mb.tube('metal_painted', [[-0.15, 0.274, -0.775], [-0.152, 0.272, -0.815]], 0.012, 6, { color: 0x3a3532, caps: true });
    const shell = new Sheet((u, v) => add([-0.131, 0.226, -0.4], [-0.052 * Math.cos(u) - 0.0105 * v, 0.052 * Math.sin(u) + 0.04 * v, -0.3 * v]), { domain: [-1.2, 1.2, 0, 1] });
    shell.grid(mb, 'metal_painted', steps(-0.95, 0.95, 4), [0, 0.5, 1], { color: 0xb9bcbe, back: { color: 0x4a4642, depth: 0.002, ao: 0.6 } });
  }
}

/** The whole at a distance. */
function far(mb, { form, mirrors, load }) {
  const dark = { color: BLACK };
  if (!form) {
    classicFar(mb);
    classicHeadFar(mb);
  } else farBody(mb, dark, form);
  if (load) shopper(mb, ...BAG, 2);
  mb.box('plastic', -0.1, 0.4, -0.9, 0.1, 0.52, -0.8995, { color: 0xb8b2a6, faces: 'zZ' });
  mb.box('rubber', -0.335, 0.967, 0.283, 0.335, 0.995, 0.31, { faces: 'yYzZ' });
  for (const s of mirrors) mb.box('plastic', s * 0.2425 - 0.0625, 1.068, 0.37, s * 0.2425 + 0.0625, 1.15, 0.3705, { ...dark, faces: 'zZ' });
  const [shell, tone] = form ? form.guard : ROUND.guard;
  strap(mb, 'metal_painted', [0, 0.25, 0.7], on(0.15), 0.12, 0.05, dark);
  const P = steps(14, 163, 4).map((a) => [-0.09, 0.09].map((x) => [x, RF + 0.275 * Math.sin(a * DEG), FRONT + 0.275 * Math.cos(a * DEG)]));
  emitGrid(mb, shell, P, gridNormals(P, { flip: true }), { color: tone, flip: true });
  both(mb, () => {
    const side = steps(14, 163, 4).map((a) => [0.09, RF + 0.275 * Math.sin(a * DEG), FRONT + 0.275 * Math.cos(a * DEG)]);
    mb.face(shell, side.reverse(), { color: tone });
  });
}

/** Apron, floor, rear body and pod from far away. */
function farBody(mb, dark, { apron, apronHalf, apronEdge, body, pod, sharp }) {
  apron.trim(mb, 'car_paint', [[[-1, 0.24], [-0.55, 0.24], [-0.3, 0.5], [0.3, 0.5], [0.55, 0.24], [1, 0.24], [1, 0.8], [-1, 0.8]]], [-0.4, 0.4], [0.58], {});
  const edge = (s, y) => [s * apronHalf(y) * 0.99, y, apronEdge(y)];
  mb.face('plastic', [edge(1, 0.27), edge(-1, 0.27), edge(-1, 0.56), edge(-1, 0.8), edge(1, 0.8), edge(1, 0.56)], { color: PANEL });
  mb.face('plastic', [-1, -0.4, 0.4, 1].map((u) => apron.at(u, 0.8)), dark);
  mb.box('car_paint', -0.18, 0.19, -0.1, 0.18, FLOOR, 0.35, { faces: 'xXYZ' });
  mb.quad('interior_dark', [-0.18, 0.19, 0.352], [0.18, 0.19, 0.352], [0.2, 0.52, 0.366], [-0.2, 0.52, 0.366], { ao: 0.4 });
  mb.face('plastic', [[-0.18, FLOOR, 0.36], [0.18, FLOOR, 0.36], [0.18, FLOOR, -0.1], [-0.18, FLOOR, -0.1]], { color: PANEL });
  const round = steps(-LOW, PI + LOW, 4);
  body.grid(mb, 'car_paint', round, [0.005, -0.35, -0.7, -0.86]);
  mb.face('car_paint', steps(-LOW, PI + LOW, 4).map((w) => body.at(w, 0.005)));
  const under = [0.005, -0.35, -0.7, -0.86].map((z) => [body.at(-LOW, z), body.at(PI + LOW, z)]);
  emitGrid(mb, 'interior_dark', under, gridNormals(under, { flip: true }), { flip: true, ao: 0.4 });
  mb.box('plastic', -0.14, 0.66, -0.71, 0.14, 0.775, 0.02, { color: VINYL });
  const up = sharp ? 0.04 : 0;
  mb.box('plastic', -0.09, 0.56 + up, -0.9, 0.09, 0.645 + up, -0.83, { color: INK.tail, faces: 'xXyYZ' });
  mb.box('metal_painted', 0.03, 0.14, -0.68, 0.12, 0.36, -0.14, { color: ALLOY });
  mb.box('metal_painted', -0.185, 0.19, -0.79, -0.09, 0.3, -0.2, { color: 0x4b4946, faces: 'xXyYzZ' });
  // Handle pod with lamp.
  pod.grid(mb, 'car_paint', steps(-0.25 * PI, 0.6 * PI, 2), [-0.2, -0.08, 0.08, 0.2]);
  pod.grid(mb, 'plastic', steps(0.6 * PI, 1.75 * PI, 2), [-0.2, -0.08, 0.08, 0.2], { color: PANEL });
  const lamp = sharp ? [[-0.1, 0.6, 0.63], [0.1, 0.6, 0.63], [0.1, 0.68, 0.605], [-0.1, 0.68, 0.605]] : [[-0.075, 0.885, 0.505], [0.075, 0.885, 0.505], [0.068, 0.955, 0.5], [-0.068, 0.955, 0.5]];
  mb.quad('plastic', ...lamp, { color: sharp ? 0x9da0a3 : 0xd6dadc });
  mb.quad('plastic', ...lamp.map(([x, y, z]) => [-x, y, z - 0.0005]), dark);
}

/** @param {0 | 1 | 2} lod @param {number} look see STYLES @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('scooter', lod);
  const style = STYLES[look];
  const classic = !style.form;
  const spec = (style.form ?? ROUND).wheel;
  if (lod === 2) {
    far(rig.body, style);
    wheels(rig, lod, spec);
    return rig.build();
  }
  frontEnd(rig, lod, style);
  wheels(rig, lod, spec);
  if (classic) {
    classicShield(rig.body, lod);
    classicRear(rig.body, lod);
  } else {
    shield(rig.body, lod, style);
    rear(rig.body, lod, style);
  }
  machinery(rig.body, lod, classic);
  return rig.build();
}
