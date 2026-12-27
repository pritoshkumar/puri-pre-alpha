// Battery rickshaw (e-rickshaw): tube frame with painted sheet-metal boxes, two facing benches, flat roof with a fringed
// valance and a low rail, curved tubes and a clear screen in front, motorcycle fork.

import { add, multiply, rotationX, rotationY, translation } from '../../shared/mesh_builder.js';
import { PI, RigBuilder, Sheet, arc, basis, both, clamp, emitGrid, gridNormals, lerp, mudguard, pipe, pressed, profile, rounded, roundedBox, smooth, steps, turnedX, turnedZ, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { luggage } from './cargo.js';
import { INK, blockLamp, cushion, flower, garland, gauge, grip, gripLine, hanging, headlamp, lemonCharm, lens, lever, mirror, pennant, plate, shade, springStrut, strap, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, steering, seats } = SPECS.battery_rickshaw;
const { pivot, axis } = steering;
const DEG = PI / 180;
const TRACK = 0.43;
const FLOOR = 0.365; // passengers
const PEDALS = 0.385; // driver
const SIDE = 0.472; // painted side panels
const BLACK = 0x222325;
const CREAM = 0xe9e4d6;
/**
 * cloth: the two tones of the valance; trim: its tassels and line; seat, piping: covers; ring, hub: painted wheels;
 * fairing: sheet with the lamp between the front tubes; luggage: on the roof; sheets: colour of the let-down side sheets
 */
const STYLES = [
  { cloth: [0x1f4f9e, 0x2a63b8], trim: CREAM, seat: 0x9c5a28, piping: 0x2f7f86, ring: 0x2a66b4, hub: 0xe0bb1f, fairing: false, luggage: false, sheets: null },
  { cloth: [0x9c2529, 0xb23a30], trim: 0xdfb83e, seat: 0x274468, piping: 0xcdc5b2, ring: 0xb23a30, hub: CREAM, fairing: true, luggage: true, sheets: null },
  { cloth: [0x1f6644, 0x2b7d57], trim: CREAM, seat: 0x6e2429, piping: 0xcdc5b2, ring: 0xdfb83e, hub: 0x2b7d57, fairing: true, luggage: false, sheets: 0x2f5c86 },
];
export const LOOKS = STYLES.length;
/** By how much the luggage on the roof of each look stands above the declared height. */
export const OVERLOAD = STYLES.map((s) => (s.luggage ? 0.29 : 0));
const ROOF = 1.6; // underside
const [BACK, NOSE] = [-1.39, 0.86]; // ends of the roof

/** Point by distance up the steering axis from its pivot, `x` to the left and `d` ahead of it at right angles. */
const on = (t, x = 0, d = 0) => [x, pivot[1] + axis[1] * t - axis[2] * d, pivot[2] + axis[2] * t + axis[1] * d];
const LEGS = -0.0418; // the fork legs run behind the axis, through the axle
const AXLE = -0.319;

/** Tube from the roof over the screen down to the front: [z, y]. */
const HOOP = [[0.78, 1.6], [0.9, 1.565], [1.03, 1.47], [1.16, 1.28], [1.25, 1.06], [1.285, 0.92], [1.27, 0.83], [1.18, 0.755], [0.985, 0.7]];
/** Shield before the driver's legs, parallel to the steering column; `x` to the left, `y` up. */
const shieldAt = (x, y) => 1.0 - (y - 0.55) * 0.3284 - 0.055 * Math.abs(x / 0.32) ** 3;
const shield = new Sheet((x, y) => [x, y, shieldAt(x, y)], { domain: [-0.35, 0.35, 0.3, 1] });

const PAINT = worn({ high: 0.75, low: 0.28, most: 0.26 });

/** Painted sheet between the front tubes. */
const hoopAt = profile([[0.74, 1.165], [0.785, 1.225], [0.83, 1.268], [0.92, 1.285], [1.07, 1.247]]);
const fairing = new Sheet((x, y) => [x, y, hoopAt(y) + 0.013 + 0.045 * (1 - (x / 0.42) ** 2)], { domain: [-0.42, 0.42, 0.7, 1.1] });

/** Side sheets round the back: `s` from the left over the back (0 in the middle) to the right, `y` the height. */
const [HALF, REACH] = [0.468, 0.47];
const sheets = new Sheet((s, y) => {
  const d = Math.abs(s);
  const back = -1.275 - 0.085 * ((y - 0.55) / 1.06);
  const fold = 0.007 * Math.sin(s * 31 + y * 4) * smooth((1.55 - y) / 0.4) * smooth(Math.abs(d - HALF) / 0.12); // none at the corner posts
  return d < HALF ? [-s, y, back - fold] : [-Math.sign(s) * (HALF + fold), y, back + d - HALF];
}, { domain: [-HALF - REACH, HALF + REACH, 0.7, 1.62] });

// ----------------------------------------------------------------------------------------------------------------------

/** Roof: `s` across, `t` along, both from -1 to 1 with a rolled edge. */
const roof = (() => {
  const [round, deep] = [0.035, 0.075];
  const edge = (a, half) => {
    const k = Math.abs(a);
    if (k <= 0.9) return [(a / 0.9) * (half - round), 0];
    const w = Math.min(1, (k - 0.9) / 0.06) * (PI / 2);
    return [Math.sign(a) * (half - round + round * Math.sin(w)), round * (1 - Math.cos(w)) + (deep - round) * Math.max(0, (k - 0.96) / 0.04)];
  };
  return new Sheet((s, t) => {
    const [x, dx] = edge(s, 0.494);
    const [z, dz] = edge(t, (NOSE - BACK) / 2);
    const crown = 0.034 * (1 - (x / 0.5) ** 2) - 0.02 * smooth((z - 0.75) / 0.3);
    return [x, ROOF + deep + crown * (1 - Math.min(1, (dx + dz) / deep)) - Math.min(deep, dx + dz), z + (NOSE + BACK) / 2];
  }, { flip: true, domain: [-1, 1, -1, 1] });
})();

function canopy(mb, lod, { cloth, trim }) {
  const near = lod === 0;
  const across = near ? [-1, -0.96, -0.93, -0.9, -0.45, 0, 0.45, 0.9, 0.93, 0.96, 1] : [-1, -0.94, 0, 0.94, 1];
  const along = near ? [-1, -0.96, -0.93, -0.9, -0.5, 0, 0.5, 0.75, 0.9, 0.93, 0.96, 1] : [-1, -0.94, 0, 0.94, 1];
  roof.grid(mb, 'car_paint', across, along, { tint: (_s, _t, [x, , z]) => (Math.abs(z % 0.5) < 0.02 ? 0xf0f0f0 : 0xffffff) - (Math.abs(x) > 0.47 ? 0x0c0c0c : 0) });
  // Lining.
  const lining = { color: 0xcdbf9e, ao: 0.55 };
  const [z0, z1] = [BACK + 0.004, NOSE - 0.004];
  if (!near) mb.face('plastic', [[0.488, ROOF, z0], [0.488, ROOF, z1], [-0.488, ROOF, z1], [-0.488, ROOF, z0]], lining);
  else for (const [i, z] of steps(z0, z1, 5).slice(0, -1).entries()) {
    const w = (z1 - z0) / 5;
    mb.face('plastic', [[-0.488, ROOF, z], [0.488, ROOF, z], [0.488, ROOF, z + w], [-0.488, ROOF, z + w]], { ...lining, color: i % 2 ? 0xc6b896 : 0xcdbf9e });
  }

  // Valance: scalloped cloth with a tassel at every point.
  const loop = [[0.489, BACK + 0.006], [0.489, NOSE - 0.006], [-0.489, NOSE - 0.006], [-0.489, BACK + 0.006]];
  const y = ROOF + 0.012;
  loop.forEach(([x, z], i) => {
    const [p, q] = loop[(i + 1) % 4];
    const n = near ? Math.round(Math.hypot(p - x, q - z) / 0.1) : 1;
    for (let k = 0; k < n; k++) {
      const at = (t, h) => [lerp(x, p, t), y - h, lerp(z, q, t)];
      const [a, b, m] = [k / n, (k + 1) / n, (k + 0.5) / n];
      if (!near) {
        mb.face('fabric', [at(b, 0), at(a, 0), at(a, 0.078), at(b, 0.078)], { color: cloth[0] });
        continue;
      }
      const c = lerp(a, b, 0.22);
      const d = lerp(a, b, 0.78);
      mb.face('fabric', [at(b, 0), at(a, 0), at(a, 0.055), at(c, 0.078), at(m, 0.086), at(d, 0.078), at(b, 0.055)], { color: cloth[k % 2] });
      mb.face('fabric', [at(a, 0.05), at(lerp(a, b, -0.09), 0.088), at(lerp(a, b, 0.09), 0.088)], { color: trim });
      mb.face('fabric', [at(b, 0.024), at(a, 0.024), at(a, 0.034), at(b, 0.034)].map((v) => add(v, [i === 0 ? 0.002 : i === 2 ? -0.002 : 0, 0, i === 1 ? 0.002 : i === 3 ? -0.002 : 0])), { color: trim });
    }
  });
}

function frame(mb, lod) {
  const near = lod === 0;
  const tube = (points, r = 0.0125, o = {}) => pipe(mb, 'metal_painted', points, r, { segs: !near ? 3 : r > 0.0122 ? 5 : 4, color: BLACK, ...o });
  // Posts, leaning a little backwards, with rungs between each pair.
  const posts = [[-1.25, -1.34], [-0.8, -0.9], [-0.03, -0.03], [0.165, 0.165]];
  both(mb, () => {
    for (const [a, b] of posts) tube([[0.452, a > 0 ? PEDALS : 0.55, a], [0.452, ROOF + 0.01, b]], 0.0145);
    const on = (k, y) => [0.452, y, lerp(posts[k][0], posts[k][1], (y - 0.55) / 1.06)];
    for (const [i, j] of [[0, 1], [2, 3]]) for (const y of near ? [0.86, 1.17, 1.4] : [1.17]) tube([on(i, y), on(j, y)], 0.0095);
    // Arm rests beside the benches and the driver.
    if (near) {
      tube([[0.452, 0.6, -0.375], [0.452, 0.8, -0.375], [0.452, 0.862, -0.33], [0.452, 0.866, -0.03]], 0.011, { curve: 2 });
      tube([[0.452, 0.6, -0.735], [0.452, 0.8, -0.725], [0.452, 0.862, -0.77], [0.452, 0.866, -0.825]], 0.011, { curve: 2 });
      tube([[0.452, 0.84, 0.17], [0.44, 0.842, 0.36], [0.42, 0.8, 0.46], [0.4, 0.62, 0.5], [0.38, PEDALS, 0.5]], 0.0125, { curve: 2 });
    }
    // Curved front tubes: they carry the screen and guard lamp and fork.
    const hoop = near ? HOOP : [HOOP[0], HOOP[2], HOOP[3], HOOP[5], HOOP[8]];
    tube(hoop.map(([z, y], i, l) => [lerp(0.4, 0.315, smooth((i / (l.length - 1) - 0.62) / 0.38)), y, z]), 0.0125, { curve: near ? 2 : 0, caps: near });
    if (near) tube(HOOP.slice(0, 6).map(([z, y]) => [0.33, y - 0.004, z - 0.012]), 0.009, { caps: true });
  });
  for (const [y, z] of near ? [[1.47, -1.33], [1.2, -1.308], [1.47, -0.03]] : [[1.2, -1.308]]) tube([[-0.452, y, z], [0.452, y, z]], 0.0105);
  tube([[-0.4, 0.92, 1.285], [0.4, 0.92, 1.285]], 0.0125);
  // Rail on top of the roof.
  const rail = [[0.4, -1.3], [0.4, 0.16], [-0.4, 0.16], [-0.4, -1.3], [0.4, -1.3]].map(([x, z]) => [x, 1.744, z]);
  for (let i = 0; i < 4; i++) tube([rail[i], rail[i + 1]], 0.008, { color: 0x8f9396 });
  if (!near) return;
  tube([[-0.4, 1.06, 1.25], [0.4, 1.06, 1.25]], 0.009);
  // The side towards the traffic is closed with two bars.
  for (const y of [0.74, 0.96]) tube([[-0.452, y, -0.82], [-0.458, y, -0.45], [-0.452, y, -0.03]], 0.0105, { color: 0xc9b02c });
  // Tubes below the roof, posts of the rail.
  for (const z of [0.6, 0.165, -0.42, -0.9]) tube([[-0.47, ROOF - 0.0135, z], [0.47, ROOF - 0.0135, z]], 0.012, { ao: 0.7 });
  both(mb, () => tube([[0.452, ROOF - 0.011, -1.35], [0.452, ROOF - 0.011, 0.8]], 0.0125, { ao: 0.7 }));
  both(mb, () => {
    for (const z of [-1.3, -0.82, -0.34, 0.16]) mb.tube('metal_painted', [[0.4, 1.675, z], [0.4, 1.744, z]], 0.0065, 4, { color: 0x8f9396 });
  });
}

/** Painted boxes, floor, chassis, shield. */
function boxes(mb, lod) {
  const near = lod === 0;
  // Rear box with the wheel arch, front box under the driver's bench: sides, then the boards across.
  const n = near ? 9 : 4;
  const low = Math.asin((0.3 - R) / 0.262);
  const rear = [[-1.315, 0.3], ...arc(REAR, R, 0.262, PI - low, low, n), [-0.6, 0.3], [-0.765, 0.62], [-1.315, 0.62]];
  const front = [[-0.385, 0.305], [0.175, 0.305], [0.175, 0.62], [-0.33, 0.62]];
  both(mb, () => {
    for (const ring of [rear, front]) {
      const loop = near ? rounded(ring, ring.map((_, i) => (i === 0 || i >= ring.length - 3 ? 0.025 : 0)), 2) : ring;
      pressed(mb, 'car_paint', loop, 0.415, SIDE, near ? 0.013 : 0.008, { tint: PAINT });
    }
    if (near) pressed(mb, 'car_paint', rounded([[-0.27, 0.4], [0.1, 0.4], [0.1, 0.54], [-0.25, 0.54]], 0.03, 2), SIDE - 0.004, SIDE + 0.006, 0.008, { tint: PAINT });
    // Wheel house.
    const P = steps(near ? 4 : 15, near ? 176 : 165, near ? 7 : 3).map((a) => [0.33, 0.42].map((x) => [x, R + 0.264 * Math.sin(a * DEG), REAR + 0.264 * Math.cos(a * DEG)]));
    emitGrid(mb, 'interior_dark', P, gridNormals(P), { ao: 0.35 });
    mb.face('interior_dark', arc(REAR, R, 0.264, (near ? 176 : 165) * DEG, (near ? 4 : 15) * DEG, near ? 7 : 6).map(([z, y]) => [0.33, y, z]), { ao: 0.3 });
  });
  // Boards across, with the lids that carry the cushions.
  const board = (z0, z1, faces) => mb.box('car_paint', -0.42, 0.3, z0, 0.42, 0.62, z1, { faces, color: 0xdedede, ao: 0.7 });
  board(-1.322, -0.745, 'zZ');
  board(-0.345, 0.165, 'Z');
  mb.box('metal_painted', -0.42, 0.33, -0.345, 0.42, 0.62, 0.165, { faces: 'yz', color: 0x37383b, ao: 0.55 });
  mb.box('metal_painted', -0.42, 0.33, -1.322, 0.42, 0.62, -0.745, { faces: 'y', color: 0x37383b, ao: 0.55 });
  // Inside of the panels where they reach ahead of or behind the boards, and the cover over the front of each wheel house.
  both(mb, () => {
    if (near) {
      mb.tri('car_paint', [0.4155, 0.305, -0.386], [0.4155, 0.305, -0.345], [0.4155, 0.536, -0.345], { color: 0xc8c8c8, ao: 0.6 });
      // Sides of the boxes behind the rounded corners of the panels.
      for (const [za, zb, y] of [[-1.322, -1.285, 0.3], [-0.83, -0.745, 0.5], [-0.345, -0.28, 0.5]]) mb.quad('car_paint', [0.4185, y, zb], [0.4185, y, za], [0.4185, 0.62, za], [0.4185, 0.62, zb], { color: 0xc8c8c8, ao: 0.6 });
    }
    mb.tri('car_paint', [0.4155, 0.3, -0.745], [0.4155, 0.3, -0.61], [0.4155, 0.61, -0.76], { color: 0xc8c8c8, ao: 0.6 });
    mb.box('metal_painted', 0.322, 0.3, -0.75, 0.4155, 0.42, -0.652, { faces: 'xXyz', color: BLACK, ao: 0.6 });
  });

  // Floors on their channel frame.
  mb.box('metal_painted', -0.468, 0.31, -0.77, 0.468, FLOOR, -0.32, { color: 0x3a3a3a, faces: 'xXyYzZ', ao: 0.6 });
  const plan = [[-0.4, 0.16], [0.4, 0.16], [0.4, 0.86], [0.335, 1.0], [0.125, 1.03], [0.125, 0.83], [-0.125, 0.83], [-0.125, 1.03], [-0.335, 1.0], [-0.4, 0.86]];
  mb.prism('metal_painted', plan, 0.33, PEDALS - 0.004, { caps: 'both', color: BLACK, ao: 0.75 });
  if (near) {
    mb.prism('rubber', [[-0.37, 0.535], [0.37, 0.535], [0.37, 0.85], [0.32, 0.975], [0.15, 0.99], [0.15, 0.8], [-0.15, 0.8], [-0.15, 0.99], [-0.32, 0.975], [-0.37, 0.85]], PEDALS - 0.005, PEDALS, { caps: 'top', ao: 0.75, color: 0xe6e0d4 });
    for (let i = 0; i < 9; i++) mb.box('rubber', -0.42, FLOOR, -0.73 + i * 0.043, 0.42, FLOOR + 0.0045, -0.708 + i * 0.043, { color: 0xe6e0d4, faces: 'xXyzZ', ao: 0.62 });
  }
  both(mb, () => mb.box('interior_dark', 0.26, 0.255, -1.3, 0.31, 0.33, 0.8, { faces: near ? 'xXYzZ' : 'xXY', color: 0xffffff, ao: 0.5 }));
  mb.box('interior_dark', -0.33, 0.3, -1.29, 0.33, 0.34, 0.16, { faces: near ? 'xXY' : 'Y', ao: 0.4 });

  // Shield with a slot for the wheel and a hump behind it.
  const slot = near ? [[-0.12, 0.33], [-0.115, 0.47], [-0.08, 0.53], [0, 0.55], [0.08, 0.53], [0.115, 0.47], [0.12, 0.33]] : [[-0.12, 0.33], [-0.1, 0.52], [0.1, 0.52], [0.12, 0.33]];
  const outline = [[-0.32, 0.33], ...slot, [0.32, 0.33], [0.33, 0.6], [0.3, 0.9], [-0.3, 0.9], [-0.33, 0.6]];
  shield.trim(mb, 'car_paint', [outline], near ? [-0.27, -0.2, 0.2, 0.27] : [], near ? [0.45, 0.6, 0.75] : [], { tint: PAINT, back: { material: 'metal_painted', color: 0x4a4b4e, depth: 0.012, ao: 0.6 } });
  const hump = new Sheet((a, x) => [x, R + 0.292 * Math.sin(a * DEG), FRONT + 0.292 * Math.cos(a * DEG)], { flip: false, domain: [100, 180, -0.13, 0.13] });
  hump.grid(mb, 'metal_painted', steps(108, 164, near ? 5 : 2), [-0.126, 0.126], { color: 0x1c1c1c, ao: 0.4, back: { color: BLACK, depth: 0.006, ao: 0.6 } });
}

/** Benches, driver's seat, back rests. */
function benches(mb, lod, { seat, piping }) {
  const near = lod === 0;
  const o = { color: seat, piping };
  if (!near) {
    const top = { color: seat, faces: 'xXyzZ' };
    mb.box('plastic', -0.445, 0.615, -1.225, 0.445, 0.698, -0.755, top);
    mb.box('plastic', -0.445, 0.615, -0.385, 0.445, 0.698, 0.05, top);
    mb.box('plastic', -0.25, 0.6, 0.18, 0.25, 0.728, 0.56, top);
    mb.box('plastic', -0.43, 0.8, -1.27, 0.43, 1.15, -1.21, top);
    mb.box('plastic', -0.43, 0.8, 0.07, 0.43, 1.15, 0.135, top);
    return;
  }
  cushion(mb, [-0.445, 0.61, -1.225], [0.445, 0.702, -0.75], { ...o, channels: 4 }, lod);
  mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0], () => cushion(mb, [-0.445, 0.61, -0.05], [0.445, 0.702, 0.39], { ...o, channels: 4 }, lod));
  roundedBox(mb, 'metal_painted', -0.23, PEDALS - 0.01, 0.2, 0.23, 0.64, 0.53, 0.02, { color: BLACK, ao: 0.7 });
  cushion(mb, [-0.255, 0.632, 0.18], [0.255, 0.732, 0.565], { ...o, channels: 2 }, lod);
  // Back rests; the middle one serves passengers on one side and the driver on the other.
  const rest = (z, tilt, x, h, t, channels) => mb.within(multiply(translation(0, 0.98, z), rotationX(tilt)), () => cushion(mb, [-x, -h, -t], [x, h, t], { ...o, channels, puff: 0.008 }, lod));
  rest(-1.238, -0.09, 0.43, 0.175, 0.026, 4);
  mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0], () => rest(-0.082, 0, 0.43, 0.175, 0.024, 4));
  rest(0.142, 0, 0.22, 0.14, 0.02, 2);
  mb.box('metal_painted', -0.44, 0.79, -1.278, 0.44, 1.17, -1.268, { color: 0x3a3b3d, faces: 'xXyYzZ', ao: 0.8 });
  mb.box('metal_painted', -0.43, 0.8, 0.107, 0.43, 1.16, 0.121, { color: 0x3a3b3d, faces: 'xXyYzZ', ao: 0.7 });
  // Slats that carry them.
  for (const x of [-0.3, 0, 0.3]) {
    strap(mb, 'metal_painted', [x, 0.6, -1.25], [x, 0.82, -1.272], 0.03, 0.006, { color: BLACK });
    strap(mb, 'metal_painted', [x, 0.6, 0.114], [x, 0.81, 0.114], 0.03, 0.006, { color: BLACK });
  }
}

/** What shows from further off: spare wheel, tail lamps, plates, fairing with its lamp, side sheets, luggage. */
function outfit(mb, lod, { fairing: closed, luggage: loaded, sheets: color, trim }) {
  const near = lod === 0;
  if (color === null) mb.within([0, 0, 1, 0.2, 0, 1, 0, 0.99, -1, 0, 0, -1.335], () => wheel(mb, { r: 0.212, w: 0.085, rim: 0.118, kind: 'steel', rimColor: 0x86827a, oneSided: false }, 1));
  else {
    const pane = rounded([[-0.27, 1.1], [0.27, 1.1], [0.27, 1.4], [-0.27, 1.4]], 0.04, near ? 2 : 1);
    const end = HALF + REACH;
    const lines = near ? [-end + 0.12, -end + 0.24, -end + 0.36, -HALF, -0.3, -0.15, 0, 0.15, 0.3, HALF, end - 0.36, end - 0.24, end - 0.12] : [-HALF, 0, HALF];
    const outline = [[-end, 0.83], [-HALF, 0.81], [HALF, 0.81], [end, 0.83], [end, 1.61], [-end, 1.61]];
    sheets.trim(mb, 'plastic', [outline, pane.slice().reverse()], lines, near ? [1.25] : [], { color, tint: (s, y) => shade(0xffffff, 0.9 + 0.1 * Math.sin(s * 31 + y * 4)), back: { depth: 0.004, color: shade(color, 0.6), ao: 0.5, hem: near ? undefined : false } });
    sheets.trim(mb, 'glass_clear', [pane], [], [], { lift: -0.002 });
    if (near) sheets.bead(mb, 'plastic', pane, 0.035, 0.006, { color: trim, whole: true, lift: -0.002 });
  }
  if (loaded) luggage(mb, near ? 1.712 : 1.69, [-1.24, 0.1], lod);
  if (closed) {
    const skin = rounded([[-0.3, 0.75], [0.3, 0.75], [0.402, 0.87], [0.4, 1.065], [-0.4, 1.065], [-0.402, 0.87]], [0.03, 0.03, 0.04, 0.02, 0.02, 0.04], near ? 2 : 1);
    fairing.trim(mb, 'car_paint', [skin], near ? [-0.3, -0.18, -0.06, 0.06, 0.18, 0.3] : [-0.2, 0.2], near ? [0.83, 0.92, 1.0] : [0.87], { tint: PAINT, back: { material: 'metal_painted', color: BLACK, depth: 0.006, ao: 0.6, hem: near ? undefined : false } });
    headlamp(mb, multiply(fairing.place(0, 0.905, 0.014), rotationX(0.06)), { r: 0.08, back: 0.03 }, lod);
    if (near) {
      fairing.bead(mb, 'rubber', skin, 0.016, 0.006, { whole: true });
      for (const s of [-1, 1]) {
        headlamp(mb, multiply(fairing.place(s * 0.2, 0.86, 0.01), rotationY(-s * 0.2)), { r: 0.036, back: 0.02 }, 1);
        fairing.trim(mb, 'plastic', [[[s * 0.27 - 0.09, 1.0], [s * 0.27 + 0.09, 1.0], [s * 0.27 + 0.09, 1.025], [s * 0.27 - 0.09, 1.025]]], [s * 0.18, s * 0.3], [], { lift: 0.003, color: CREAM });
        flower(mb, fairing.place(s * 0.31, 0.93, 0.0035), 0.036, 6, INK.red, INK.yellow);
      }
    }
  }
  plate(mb, basis([0, 0.46, -1.326], [0, 0, -1]), 0.3, 0.12, INK.plateGreen, lod);
  plate(mb, basis([0, 0.625, shieldAt(0, 0.625) + 0.012], [0, 0.312, 0.95]), 0.26, 0.075, INK.plateGreen, lod);
  for (const s of [-1, 1]) blockLamp(mb, basis([s * 0.36, 0.5, -1.322], [0, 0, -1]), 0.07, 0.11, 0.022, INK.tail, { base: near ? INK.black : null });
}

function details(mb) {
  // Lights, bumper.
  for (const s of [-1, 1]) {
    blockLamp(mb, basis([s * 0.36, 0.41, -1.322], [0, 0, -1]), 0.07, 0.045, 0.02, INK.amber);
    blockLamp(mb, basis([s * 0.27, 0.72, shieldAt(0.27, 0.72)], [0, 0.3, 1]), 0.07, 0.04, 0.02, INK.amber);
    flower(mb, basis([s * (SIDE + 0.0095), 0.47, -0.08], [s, 0, 0]), 0.055, 6, 0xe3c22c, INK.white);
    flower(mb, basis([s * (SIDE + 0.0035), 0.52, -1.24], [s, 0, 0]), 0.032, 6, 0xe3c22c, INK.white);
  }
  pipe(mb, 'metal_painted', [[-0.43, 0.3, -1.33], [-0.4, 0.3, -1.368], [0.4, 0.3, -1.368], [0.43, 0.3, -1.33]], 0.018, { segs: 6, color: 0x5d6063, caps: true });
  both(mb, () => {
    mb.box('rubber', 0.385, 0.085, -1.232, 0.476, 0.32, -1.224, { ao: 0.7, color: 0xe8e0d2 });
    // Leaf spring and the end of the axle.
    for (let i = 0; i < 3; i++) mb.box('metal_painted', 0.262, 0.19 - i * 0.012, REAR - 0.27 + i * 0.07, 0.308, 0.2 - i * 0.012, REAR + 0.27 - i * 0.07, { color: 0x4a4038, ao: 0.6 });
  });
  turnedX(mb, 'metal_painted', [0, R, REAR], [[0.028, -0.38], [0.028, -0.09], [0.085, -0.05], [0.085, 0.05], [0.028, 0.09], [0.028, 0.38]], 8, { color: 0x47433d, smooth: true, ao: 0.6 });

  // Clear screen between the front tubes.
  const at = (list) => {
    const m = [0];
    for (let i = 1; i < list.length; i++) m.push(m[i - 1] + Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]));
    return m;
  };
  const path = HOOP.slice(1, 5).map(([z, y]) => [z + 0.011, y + 0.011]);
  const marks = at(path);
  const screen = new Sheet((x, t) => {
    let i = 0;
    while (i < path.length - 2 && t > marks[i + 1]) i++;
    const k = clamp((t - marks[i]) / (marks[i + 1] - marks[i]), 0, 1);
    return [x, lerp(path[i][1], path[i + 1][1], k), lerp(path[i][0], path[i + 1][0], k) + 0.012 * (1 - (x / 0.4) ** 2)];
  }, { flip: true, domain: [-0.42, 0.42, 0, marks[3]] });
  const total = marks[3];
  const ring = rounded([[-0.405, 0.01], [0.405, 0.01], [0.405, total - 0.01], [-0.405, total - 0.01]], 0.05, 2);
  screen.trim(mb, 'glass_clear', [ring], [-0.2, 0.2], marks.slice(1, 3));
  screen.bead(mb, 'rubber', ring, 0.014, 0.005, { whole: true });

  // Flags on the front tube, a string of marigolds under the roof, a charm, stickers.
  pennant(mb, [0.4, 1.07, 1.262], 0.16, 0.13, INK.saffron, [0.25, 0, -1]);
  pennant(mb, [-0.4, 1.07, 1.262], 0.14, 0.11, INK.red, [-0.25, 0, -1]);
  garland(mb, hanging([0.41, 1.53, 0.95], [-0.41, 1.53, 0.95], 0.06, 19), 0.0165, [INK.marigold, INK.marigold, INK.yellow]);
  lemonCharm(mb, [0.12, 0.905, 1.292], 0.9);
  flower(mb, shield.place(0.2, 0.52, 0.0035), 0.04, 6, 0xe3c22c, INK.white);
  flower(mb, shield.place(-0.2, 0.52, 0.0035), 0.04, 6, 0xe3c22c, INK.white);
  // Bag hook with a water bottle at the driver's side, a folded cloth on the bench rest.
  mb.within(translation(-0.33, 0.52, 0.3), () => mb.lathe('plastic', [[0, 0], [0.034, 0.002], [0.036, 0.02], [0.036, 0.16], [0.014, 0.2], [0.014, 0.222], [0, 0.222]], 9, { color: 0x8fb6c4, smooth: true }));
}

/** Fork, lamp, bars, front mudguard and wheel. */
function frontEnd(rig, lod, { fairing: closed, ring }) {
  const near = lod === 0;
  const mb = rig.node('bars', { pivot, axis, drive: 'steer' });
  both(mb, () => {
    mb.tube('metal_painted', [on(AXLE - 0.02, 0.078, LEGS), on(-0.13, 0.078, LEGS)], 0.02, near ? 8 : 4, { color: BLACK, caps: near });
    mb.tube('metal_bare', [on(-0.13, 0.078, LEGS), on(0.3, 0.078, LEGS)], 0.0145, near ? 7 : 4, { color: INK.chrome });
    if (near) springStrut(mb, on(-0.1, 0.078, LEGS), on(0.16, 0.078, LEGS), 0.0265, 0, { turns: 6, wire: 0.006, color: 0xb0221c });
  });
  for (const t of near ? [0.17, 0.3] : [0.3]) mb.within(basis(on(t, 0, LEGS + 0.012), axis, [0, 0, 1]), () => mb.box('metal_painted', -0.104, -0.03, -0.012, 0.104, 0.045, 0.012, { color: BLACK }));
  mb.tube('metal_painted', [on(0.02), on(0.33)], 0.022, near ? 8 : 4, { color: BLACK });
  mudguard(mb, 'metal_bare', [0, R, FRONT], 0.254, 32 * DEG, 160 * DEG, { width: 0.128, crown: 0.02, drop: 0.012, segs: near ? 9 : 4, across: near ? 3 : 2, color: 0xe3e6e8, inside: 0x3a342c, hem: near ? undefined : false });
  if (near) {
    both(mb, () => pipe(mb, 'metal_painted', [[0.062, R + 0.25, FRONT - 0.03], [0.075, R + 0.17, FRONT - 0.04]], 0.006, { segs: 4, color: BLACK }));
    turnedX(mb, 'metal_bare', [0, R, FRONT], [[0, -0.106], [0.0135, -0.106], [0.0135, 0.106], [0, 0.106]], 6, { color: INK.steel });
  }

  // Lamps.
  const lampAt = [0, 0.86, 1.135];
  if (!closed) {
    headlamp(mb, basis(lampAt, [0, -0.06, 1]), { r: 0.076, back: 0.08 }, lod);
    strap(mb, 'metal_painted', [0, 0.86, 1.06], on(0.3, 0, 0.01), 0.06, 0.012, { color: BLACK });
  }
  if (near) for (const s of [-1, 1]) {
    if (!closed) {
      headlamp(mb, basis([s * 0.115, 0.79, 1.1], [0, 0, 1]), { r: 0.034, back: 0.035 }, 1);
      pipe(mb, 'metal_painted', [[s * 0.115, 0.79, 1.075], [s * 0.08, 0.8, 1.03]], 0.007, { segs: 4, color: BLACK });
    }
    lens(mb, basis([s * 0.15, 0.885, 1.06], [0, 0, 1]), 0.026, 0.024, 0.022, INK.amber, 0, { rim: null, closed: true });
    pipe(mb, 'plastic', [[s * 0.15, 0.885, 1.045], [s * 0.08, 0.875, 1.03]], 0.007, { segs: 4, color: BLACK });
  }
  bars(mb, near);
  const spec = { r: R, w: 0.095, rim: 0.142, kind: 'mag', spokes: 6, hub: 0.05, hubWidth: 0.1, rimColor: 0x2c2d2f, round: 16 };
  const target = near ? rig.node('front', { parent: 'bars', pivot: [0, R, FRONT], drive: 'front' }) : mb;
  target.within(translation(0, R, FRONT), () => {
    wheel(target, spec, lod);
    if (near) paintedRing(target, 0.15, 0.0325, ring);
  });
}

/** Narrow painted ring on the edge of a rim, on both sides. */
function paintedRing(mb, r, x, color) {
  for (const s of [-1, 1]) {
    const at = (q, a) => [s * x, q * Math.sin(a), q * Math.cos(a)];
    for (let k = 0; k < 14; k++) {
      const [a, b] = [(k / 14) * 2 * PI, ((k + 1) / 14) * 2 * PI];
      const ring = [at(r + 0.004, a), at(r + 0.004, b), at(r - 0.007, b), at(r - 0.007, a)];
      mb.face('plastic', s > 0 ? ring.reverse() : ring, { color });
    }
  }
}

function bars(mb, near) {
  const middle = on(0.392, 0, -0.012);
  for (const hand of seats[0].hands) {
    const s = Math.sign(hand[0]);
    const line = gripLine(hand, 5);
    pipe(mb, 'metal_painted', near ? [middle, add(middle, [s * 0.07, 0, 0]), add(middle, [s * 0.13, 0.055, -0.01]), [s * 0.175, 1.0, 0.838], line(-0.055), line(0.06)] : [middle, add(middle, [s * 0.09, 0, 0]), line(-0.08), line(0.07)], 0.0115, { segs: near ? 6 : 4, curve: near ? 2 : 0, color: BLACK });
    grip(mb, line(-0.062), line(0.07), 0.0165, near ? 0 : 1);
    mirror(mb, near ? [[s * 0.19, 1.01, 0.842], [s * 0.24, 1.09, 0.87], [s * 0.3, 1.14, 0.895], [s * 0.335, 1.14, 0.895]] : [[s * 0.19, 1.01, 0.842], [s * 0.335, 1.14, 0.895]], [-s * 0.25, 0.05, -1], { w: 0.1, h: 0.125, r: near ? 0.0055 : 0.007 }, near ? 0 : 1);
    if (!near) continue;
    mb.within(basis(line(-0.092), [s, 0, 0]), () => roundedBox(mb, 'plastic', -0.022, -0.02, -0.018, 0.022, 0.022, 0.02, 0.008, { color: 0x232427 }));
    lever(mb, [[s * 0.185, 0.998, 0.862], [s * 0.225, 0.995, 0.888], [s * 0.295, 0.99, 0.885], [s * 0.345, 0.985, 0.868]], 0.006, 0);
    mb.tube('rubber', [[s * 0.185, 0.996, 0.868], [s * 0.14, 0.975, 0.95], [s * 0.08, 0.9, 0.99], [s * 0.05, 0.82, 0.985]], 0.0035, 4);
  }
  if (!near) return;
  // Charge gauge in a small box, a horn.
  mb.within(basis([0, 0.985, 0.92], [0, 0.72, -0.694]), () => {
    roundedBox(mb, 'plastic', -0.066, -0.038, -0.04, 0.066, 0.042, 0.006, 0.01, { color: BLACK });
    gauge(mb, translation(-0.026, 0.002, 0.01), 0.026, { turn: 0.2, marks: 7 });
    for (let i = 0; i < 4; i++) mb.box('plastic', 0.018, -0.024 + i * 0.014, 0.006, 0.05, -0.014 + i * 0.014, 0.0085, { color: [INK.tail, INK.amber, INK.green, INK.green][i], faces: 'xXyYz' });
  });
  turnedZ(mb, 'metal_painted', [0.06, 0.755, 1.03], [[0, -0.02], [0.03, -0.02], [0.036, 0.004], [0.03, 0.008], [0, 0.004]], 9, { color: 0x3a3b3d, smooth: true });
}

function rearWheels(rig, lod, { ring, hub }) {
  const spec = { r: R, w: 0.095, rim: 0.142, kind: 'steel', rimColor: 0x37383a, oneSided: true, round: 16 };
  const mb = lod === 0 ? rig.node('rear', { pivot: [0, R, REAR], drive: 'rear' }) : rig.body;
  both(mb, () => mb.within(translation(TRACK, R, REAR), () => {
    wheel(mb, spec, lod);
    if (lod > 0) return;
    // Painted edge of the rim, coloured hub.
    turnedX(mb, 'plastic', [0, 0, 0], [[0.155, 0.0345], [0.152, 0.0385], [0.142, 0.0405]], 16, { color: ring });
    turnedX(mb, 'plastic', [0, 0, 0], [[0.052, 0.026], [0.044, 0.036], [0.02, 0.043], [0, 0.043]], 8, { color: hub });
  }));
}

/** The whole at a distance. */
function far(mb, { cloth, seat: cover, fairing: closed, luggage: loaded, sheets: color }) {
  const black = { color: BLACK };
  mb.box('car_paint', -0.494, ROOF, BACK, 0.494, ROOF + 0.085, NOSE, {});
  for (const x of [-0.49, 0.49]) mb.box('plastic', x - 0.002, ROOF - 0.075, BACK, x + 0.002, ROOF, NOSE, { color: cloth[0], faces: 'xX' });
  mb.box('plastic', -0.49, ROOF - 0.075, NOSE - 0.006, 0.49, ROOF, NOSE - 0.002, { color: cloth[0], faces: 'zZ' });
  mb.box('plastic', -0.49, ROOF - 0.075, BACK + 0.002, 0.49, ROOF, BACK + 0.006, { color: cloth[0], faces: 'zZ' });
  // Boxes, floors, shield.
  mb.box('car_paint', -SIDE - 0.008, 0.31, -1.315, SIDE + 0.008, 0.62, -0.7, {}); // clear of the wheels behind it
  mb.box('car_paint', -SIDE, 0.32, -0.35, SIDE, 0.62, 0.17, { faces: 'xXyzZ' });
  mb.box('metal_painted', -0.44, 0.31, -0.72, 0.44, FLOOR, 1.0, { color: 0x34343a, faces: 'xXyYz' });
  mb.quad('car_paint', [-0.32, 0.36, 1.07], [0.32, 0.36, 1.07], [0.3, 0.9, 0.9], [-0.3, 0.9, 0.9], {});
  mb.quad('metal_painted', [0.32, 0.36, 1.0695], [-0.32, 0.36, 1.0695], [-0.3, 0.9, 0.8995], [0.3, 0.9, 0.8995], black);
  // Seats.
  const seat = { color: cover, faces: 'xXyzZ' };
  mb.box('plastic', -0.445, 0.62, -1.225, 0.445, 0.7, -0.75, seat);
  mb.box('plastic', -0.445, 0.62, -0.385, 0.445, 0.7, 0.05, seat);
  mb.box('plastic', -0.25, 0.39, 0.18, 0.25, 0.73, 0.56, seat);
  mb.box('plastic', -0.43, 0.8, -1.3, 0.43, 1.16, -1.21, seat);
  mb.box('plastic', -0.43, 0.8, 0.06, 0.43, 1.16, 0.14, seat);
  // Posts and front tubes as flat bars that show from every side.
  both(mb, () => {
    for (const z of [-1.3, -0.86, 0.06]) mb.box('metal_painted', 0.435, 0.6, z - 0.02, 0.47, ROOF, z + 0.02, { ...black, faces: 'xXzZ' });
    strap(mb, 'metal_painted', [0.4, 1.6, 0.8], [0.4, 1.28, 1.16], 0.026, 0.03, { ...black, faces: 'xXyY' });
    strap(mb, 'metal_painted', [0.4, 1.28, 1.16], [0.36, 0.88, 1.29], 0.026, 0.03, { ...black, faces: 'xXyY' });
    mb.within(translation(TRACK, R, REAR), () => wheel(mb, { r: R, w: 0.095, rim: 0.142, kind: 'steel' }, 2));
  });
  if (loaded) luggage(mb, 1.69, [-1.24, 0.1], 2);
  else both(mb, () => mb.box('metal_painted', 0.392, 1.726, -1.3, 0.408, 1.75, 0.16, { color: 0x8f9396, faces: 'xXy' }));
  if (color !== null) {
    both(mb, () => mb.box('plastic', 0.462, 0.82, -1.35, 0.472, 1.6, -0.85, { color, faces: 'xX' }));
    mb.box('plastic', -0.47, 0.82, -1.35, 0.47, 1.6, -1.34, { color, faces: 'zZ' });
  }
  if (closed) {
    const [a, b, c] = [[[-0.402, 0.8], [-0.402, 1.06]], [[0, 0.76], [0, 1.06]], [[0.402, 0.8], [0.402, 1.06]]].map((l) => l.map(([x, y]) => fairing.point(x, y)));
    for (const [p, q] of [[a, b], [b, c]]) {
      mb.quad('car_paint', p[0], q[0], q[1], p[1], {});
      mb.quad('metal_painted', ...[p[0], p[1], q[1], q[0]].map(([x, y, z]) => [x, y, z - 0.0005]), black);
    }
  }
  // Fork, lamp, bars, wheel.
  strap(mb, 'metal_painted', on(AXLE, 0, LEGS), on(0.36, 0, LEGS), 0.17, 0.03, { color: 0x6a6c70, faces: 'xXyY' });
  mb.box('metal_bare', -0.07, closed ? 0.835 : 0.79, closed ? 1.25 : 1.05, 0.07, closed ? 0.975 : 0.93, closed ? 1.352 : 1.14, { color: 0xe6ebee, faces: 'xXyYz' });
  mb.box('rubber', -0.335, 0.985, 0.805, 0.335, 1.015, 0.835);
  mb.within(translation(0, R, FRONT), () => wheel(mb, { r: R, w: 0.095, rim: 0.142, kind: 'steel' }, 2));
}

/** @param {0 | 1 | 2} lod @param {number} look see STYLES @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('battery_rickshaw', lod);
  const mb = rig.body;
  const style = STYLES[look];
  if (lod === 2) {
    far(mb, style);
    return rig.build();
  }
  canopy(mb, lod, style);
  frame(mb, lod);
  boxes(mb, lod);
  benches(mb, lod, style);
  outfit(mb, lod, style);
  if (lod === 0) details(mb);
  frontEnd(rig, lod, style);
  rearWheels(rig, lod, style);
  return rig.build();
}
