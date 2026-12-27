// Bare arms with hands, bare legs, feet, sandals and shoes.
//
// The arm runs without a seam from the sleeve through the wrist to the knuckles. Fingers and thumb are separate tapered
// tubes with a relaxed curl built into the bind pose, so that turning the finger joint alone closes them round a grip.

import { JOINT } from './skeleton.js';
import { DEG, clamp, lerp, openCurve, smoothstep, vadd, vmad, vscale, vsub } from './mathx.js';
import { MATERIAL, SKIN, SLOT } from './skinned_mesh.js';

const signOf = (side) => (side === 'l' ? 1 : -1);

/** Palm sections: [fraction of the hand length, half breadth, half thickness, shift to the thumb side], for a hand 0.168 m long. */
const PALM = [
  [0.04, 0.0278, 0.0192, 0],
  [0.14, 0.0315, 0.0182, 0.0015],
  [0.27, 0.036, 0.0172, 0.0025],
  [0.4, 0.0385, 0.0152, 0.0012],
  [0.49, 0.0385, 0.0132, 0],
  [0.545, 0.0365, 0.0105, -0.0006],
];

/** Fingers: [knuckle to the thumb side, knuckle along the hand, length, radius]. */
const FINGERS = [
  [0.0278, 0.53, 0.415, 0.0094],
  [0.0092, 0.545, 0.455, 0.0097],
  [-0.0092, 0.525, 0.425, 0.0092],
  [-0.0266, 0.48, 0.345, 0.0081],
];

/**
 * Forearm and hand (and upper arm for short sleeves), skin only.
 * @param {number} from distance from the shoulder joint where the skin becomes visible
 */
export function addArm(mb, form, side, from, { hand = true } = {}) {
  const s = signOf(side);
  const { upperArm, foreArm, hand: handLength } = form.body;
  const columns = 12;
  const end = upperArm + foreArm;
  const stops = [];
  const step = (a, b, n) => {
    for (let i = 0; i <= n; i++) stops.push(lerp(a, b, i / n));
  };
  if (from < upperArm - 0.09) step(from, upperArm - 0.055, Math.max(2, Math.round((upperArm - 0.055 - from) / 0.05)));
  else stops.push(from);
  for (const f of [-0.03, 0, 0.03]) if (upperArm + f > from + 0.012) stops.push(upperArm + f);
  for (const f of [0.22, 0.38, 0.55, 0.72, 0.86, 0.955]) if (upperArm + foreArm * f > from + 0.012) stops.push(upperArm + foreArm * f);
  const rows = stops.map((u) => form.armRing(side, u, columns, 0, (a) => (Math.abs(u - upperArm) < 0.012 && Math.cos(a) < -0.5 ? 0.0035 * form.limbs : 0)));
  const weights = stops.map((u) => form.armWeights(side, u));
  const size = handLength / 0.168;
  const [wristW] = form.limb('forearm', 1);
  if (hand) {
    for (const [f, half, thick, shift] of PALM) {
      const blend = smoothstep(0, 0.25, f);
      rows.push(
        Array.from({ length: columns }, (_, k) => {
          const a = (2 * Math.PI * k) / columns;
          const c = Math.cos(a); // towards the thumb
          const n = Math.sin(a); // towards the back of the hand
          const boxy = 0.86;
          let t = Math.sign(c) * Math.abs(c) ** boxy * half * size + shift * size;
          let d = Math.sign(n) * Math.abs(n) ** boxy * lerp(wristW, thick * size, blend);
          // Ball of the thumb, and the hollow of the palm.
          if (n < 0) d -= 0.0055 * size * Math.exp(-(((f - 0.24) / 0.14) ** 2)) * smoothstep(-0.2, 0.7, c);
          if (n < 0) d += 0.0025 * size * Math.exp(-(((f - 0.4) / 0.14) ** 2)) * (1 - Math.abs(c));
          return form.place(`hand_${side}`, [s * d, -f * handLength, t]);
        }),
      );
      weights.push([[JOINT[`hand_${side}`], 1]]);
    }
    rows.push(rows.at(-1).map(() => form.place(`hand_${side}`, [0, -0.565 * handLength, 0])));
    weights.push([[JOINT[`hand_${side}`], 1]]);
  }
  const palmFrom = stops.length;
  mb.grid(rows, {
    material: MATERIAL.skin,
    slot: SLOT.SKIN,
    closed: true,
    weights: (r) => weights[r],
    shade: (r, k) => {
      const inside = Math.sin((2 * Math.PI * k) / columns) < -0.35;
      if (r >= palmFrom && inside) return [1, 0.94, 0.9];
      return Math.abs((stops[r] ?? 0) - upperArm) < 0.035 ? SKIN * 0.94 : SKIN;
    },
    ao: (r) => (r === 0 ? 0.55 : r === 1 ? 0.8 : 1),
  });
  if (hand) for (const finger of FINGERS) addFinger(mb, form, side, finger, size);
  if (hand) addThumb(mb, form, side, size);
}

/** Sweep of rings along a bent path in the frame of the hand; `path` holds points [towards the back, along, towards the thumb]. */
function digit(mb, form, side, path, radii, weights, sides = 6) {
  const s = signOf(side);
  const rows = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const d = vsub(b, a);
    const l = Math.hypot(...d);
    const t = vscale(d, 1 / l);
    // Across the finger: as close to the thumb direction as possible.
    const across0 = vmad([0, 0, 1], t, -t[2]);
    const across = vscale(across0, 1 / Math.hypot(...across0));
    const back = [t[1] * across[2] - t[2] * across[1], t[2] * across[0] - t[0] * across[2], t[0] * across[1] - t[1] * across[0]];
    return Array.from({ length: sides }, (_, k) => {
      const angle = (2 * Math.PI * (k + 0.5)) / sides;
      const q = vadd(vmad(p, across, radii[i] * Math.cos(angle)), vscale(back, radii[i] * 0.93 * Math.sin(angle)));
      return form.place(`hand_${side}`, [s * q[0], -q[1], q[2]]);
    });
  });
  const centres = path.map((p) => form.place(`hand_${side}`, [s * p[0], -p[1], p[2]]));
  mb.grid(rows, {
    material: MATERIAL.skin,
    slot: SLOT.SKIN,
    closed: true,
    weights: (r) => weights[r],
    shade: (r, k, p) => {
      const palmar = vsub(p, centres[r]);
      const m = form.rig.bindWorld;
      const j = JOINT[`hand_${side}`] * 12;
      const n = (palmar[0] * m[j] + palmar[1] * m[j + 4] + palmar[2] * m[j + 8]) * s;
      return n < -radii[r] * 0.3 ? [0.98, 0.91, 0.87] : r === 2 || r === 3 ? SKIN * 0.93 : SKIN;
    },
    ao: (r) => (r === 0 ? 0.6 : r === 1 ? 0.85 : 1),
    outside: (p, r) => vsub(p, r === rows.length - 1 ? vadd(centres[r], [0, 0.002, 0]) : centres[r]),
  });
}

function addFinger(mb, form, side, [t, along, length, radius], size) {
  const handLength = form.body.hand;
  const L = length * handLength;
  const r = radius * size;
  // Relaxed curl: each phalanx is turned a little further towards the palm.
  const turns = [4, 4, 26, 26, 41, 41, 41].map((d) => d * DEG);
  const parts = [0, 0.26, 0.5, 0.69, 0.84, 0.94, 0.985, 1];
  let p = [-0.001 * size, along * handLength - 0.016 * size, t * size];
  const path = [p];
  const fan = t * size * 0.09; // fingers spread very slightly
  for (let i = 1; i < parts.length; i++) {
    const d = (parts[i] - parts[i - 1]) * (L + 0.016 * size);
    const a = turns[i - 1];
    p = [p[0] - Math.sin(a) * d, p[1] + Math.cos(a) * d, p[2] + (fan * d) / L];
    path.push(p);
  }
  // The knuckles of the four fingers do not lie in line, but they bend at one joint: the base stays with the hand up to there.
  const weights = path.map(([, q]) => {
    const beyond = smoothstep(0.5, 0.6, q / handLength);
    const middle = smoothstep(0.66, 0.79, q / handLength);
    return [[JOINT[`hand_${side}`], 1 - beyond], [JOINT[`fingers_${side}`], beyond * (1 - middle)], [JOINT[`tips_${side}`], beyond * middle]];
  });
  digit(mb, form, side, path, [0.98, 1, 1, 0.93, 0.9, 0.78, 0.5, 0].map((v) => v * r), weights);
}

function addThumb(mb, form, side, size) {
  const h = form.body.hand;
  const path = [
    [-0.006, 0.17 * h, 0.017 * size],
    [-0.0095 * size, 0.27 * h, 0.031 * size],
    [-0.0125 * size, 0.37 * h, 0.0425 * size],
    [-0.0155 * size, 0.46 * h, 0.0495 * size],
    [-0.0185 * size, 0.545 * h, 0.0525 * size],
    [-0.0203 * size, 0.592 * h, 0.0532 * size],
    [-0.0211 * size, 0.612 * h, 0.0532 * size],
    [-0.0213 * size, 0.618 * h, 0.0532 * size],
  ];
  const j = [[JOINT[`thumb_${side}`], 1]];
  const w = [[[JOINT[`hand_${side}`], 0.85], [JOINT[`thumb_${side}`], 0.15]], [[JOINT[`hand_${side}`], 0.35], [JOINT[`thumb_${side}`], 0.65]], j, j, j, j, j, j];
  digit(mb, form, side, path, [0.0135, 0.0135, 0.0113, 0.0104, 0.0101, 0.0083, 0.005, 0].map((v) => v * size), w);
}

// --- legs and feet --------------------------------------------------------------------------------------------

/** Bare leg from height `from` down into the foot. */
export function addLeg(mb, form, side, from) {
  const { body } = form;
  const columns = 12;
  const k = form.k;
  const ys = [];
  if (from > body.knee + 0.07 * k) for (let y = from; y > body.knee + 0.08 * k; y -= 0.07 * k) ys.push(y);
  else ys.push(from);
  for (const y of [body.knee + 0.045 * k, body.knee + 0.012 * k, body.knee - 0.03 * k, body.knee - 0.075 * k]) if (y < from - 0.012) ys.push(y);
  for (const f of [0.3, 0.42, 0.56, 0.7, 0.82, 0.92]) {
    const y = body.knee - form.rig.shank * f;
    if (y < from - 0.012) ys.push(y);
  }
  ys.push(body.ankle + 0.006, body.ankle * 0.8, body.ankle * 0.55);
  const s = signOf(side);
  const rows = ys.map((y) => {
    // The last rings draw in, so that they end inside the foot.
    const slim = y > body.ankle ? 1 : y > body.ankle * 0.7 ? 0.92 : 0.7;
    const ring = form.legRing(side, y, columns).map(([x, py, z]) => [s * body.hipHalf + (x - s * body.hipHalf) * slim, py, z * slim]);
    const ankle = Math.exp(-(((y - body.ankle - 0.004) / (0.014 * k)) ** 2));
    const knee = Math.exp(-(((y - body.knee - 0.008 * k) / (0.03 * k)) ** 2));
    const shinBone = smoothstep(body.knee - 0.05 * k, body.knee - 0.1 * k, y) * smoothstep(body.ankle, body.ankle + 0.08 * k, y);
    return ring.map(([x, py, z], i) => {
      const a = (2 * Math.PI * i) / columns;
      const c = Math.cos(a);
      const n = Math.sin(a);
      return [x + s * n * Math.abs(n) * 0.0032 * k * ankle, py, z + Math.max(0, c) ** 3 * (0.0065 * knee + 0.0035 * shinBone) * k];
    });
  });
  mb.grid(rows, {
    material: MATERIAL.skin,
    slot: SLOT.SKIN,
    closed: true,
    weights: (r, i, p) => form.legWeights(side, p),
    shade: (r, i) => (Math.abs(ys[r] - body.knee) < 0.03 * k && i % columns < 2 ? SKIN * 0.9 : SKIN),
    ao: (r) => (r === 0 ? 0.45 : r === 1 ? 0.75 : 1),
  });
}

/** Sections of a foot 0.243 m long: [z from the ankle, half breadth, bottom, top, shift outwards]. */
const FOOT = [
  [-0.0556, 0, 0.022, 0.022, 0],
  [-0.0553, 0.007, 0.013, 0.031, 0],
  [-0.052, 0.018, 0.0045, 0.045, 0],
  [-0.042, 0.0265, 0.001, 0.061, 0],
  [-0.025, 0.0305, 0, 0.078, 0],
  [-0.005, 0.0312, 0, 0.09, 0.0005],
  [0.018, 0.0312, 0.0015, 0.0885, 0.0015],
  [0.036, 0.0322, 0.004, 0.0735, 0.0025],
  [0.06, 0.0358, 0.0045, 0.0565, 0.002],
  [0.088, 0.0412, 0.002, 0.0435, 0],
  [0.112, 0.0452, 0, 0.0345, -0.0015],
  [0.13, 0.0455, 0, 0.0278, -0.002],
  [0.143, 0.0425, 0.0025, 0.0212, -0.0015],
  [0.152, 0.037, 0.006, 0.013, -0.001],
];
/** Toes: [outwards from the middle, start z, length, radius, height]. */
const TOES = [
  [-0.0295, 0.13, 0.057, 0.0116, 0.0116],
  [-0.0095, 0.132, 0.0545, 0.0086, 0.0092],
  [0.0068, 0.128, 0.05, 0.0081, 0.0087],
  [0.0212, 0.122, 0.0455, 0.0078, 0.0083],
  [0.0338, 0.114, 0.0415, 0.0078, 0.0081],
];

const footCurves = [1, 2, 3, 4].map((c) => openCurve(FOOT.map((r) => [r[0], r[c]])));

const footWeights = (form, side) => (z) => {
  const t = smoothstep(form.body.ball - 0.02, form.body.ball + 0.018, z);
  return [[JOINT[`foot_${side}`], 1 - t], [JOINT[`toes_${side}`], t]];
};

/** Bare foot standing on a sole of the given thickness. */
export function addFoot(mb, form, side, sole = 0) {
  const s = signOf(side);
  const { body } = form;
  const size = body.foot / 0.243;
  const wide = body.footWidth / 0.093;
  const high = body.ankle / 0.076;
  const lift = (y) => sole + y * high * (1 - sole / (0.09 * high));
  const columns = 12;
  const weightAt = footWeights(form, side);
  const rows = FOOT.map(([z, half, bottom, top, shift]) =>
    Array.from({ length: columns }, (_, k) => {
      const a = (2 * Math.PI * k) / columns; // 0 = up
      const mid = (bottom + top) / 2;
      const c = Math.cos(a);
      const n = Math.sin(a);
      const x = Math.sign(n) * Math.abs(n) ** 0.8 * half * wide * (c > 0 ? 1 - 0.32 * c * smoothstep(-0.02, 0.05, z) : 1);
      const y = c > 0 ? mid * 0.62 + c * (top - mid * 0.62) : mid * 0.62 + Math.max(-1, c * 1.35) * (mid * 0.62 - bottom);
      return [s * (body.hipHalf + shift * wide + x), lift(Math.max(bottom, y)), z * size];
    }),
  );
  mb.grid(rows, {
    material: MATERIAL.skin,
    slot: SLOT.SKIN,
    closed: true,
    weights: (r, k, p) => weightAt(p[2]),
    shade: (r, k) => (Math.cos((2 * Math.PI * k) / columns) < -0.4 ? [0.96, 0.9, 0.84] : SKIN),
    ao: (r, k) => (Math.cos((2 * Math.PI * k) / columns) < 0 ? 0.65 : 1),
  });
  for (const [out, z0, length, radius, height] of TOES) {
    const path = [0, 0.4, 0.75, 0.94, 1];
    const radii = [0.95, 1, 0.98, 0.7, 0];
    const inward = out < -0.02 ? 0.1 : -0.12 * (out / 0.03);
    const centre = (i) => [s * (body.hipHalf + (out + inward * path[i] * length) * wide), lift(height - 0.001 * path[i] * (out < -0.02 ? 1 : 2.4)), (z0 + path[i] * length) * size];
    const toe = path.map((_, i) => {
      const c = centre(i);
      return Array.from({ length: 6 }, (_u, k) => {
        const a = (2 * Math.PI * k) / 6;
        return [c[0] + radius * radii[i] * wide * Math.sin(a), radii[i] === 0 ? c[1] : Math.max(sole + 0.0004, c[1] + radius * radii[i] * 0.95 * high * Math.cos(a)), c[2]];
      });
    });
    mb.grid(toe, {
      material: MATERIAL.skin,
      slot: SLOT.SKIN,
      closed: true,
      weights: [[JOINT[`toes_${side}`], 1]],
      shade: (r) => (r >= 3 ? [0.97, 0.9, 0.85] : SKIN),
      ao: (r, k) => (r === 0 ? 0.6 : k === 1 || k === 5 || k === 0 ? 0.95 : 0.7),
      outside: (p, r) => vsub(p, vadd(centre(r), [0, 0, r === 4 ? -0.002 : 0])),
    });
  }
}

/** Height of the top of the foot at (z, across) above the sole, for straps. */
function instep(form, z, n, sole) {
  const size = form.body.foot / 0.243;
  const high = form.body.ankle / 0.076;
  const [half, , top, shift] = footCurves.map((c) => c(z / size));
  const wide = form.body.footWidth / 0.093;
  const a = n * 0.5 * Math.PI;
  const x = Math.sin(a) * half * wide * (1 - 0.2 * Math.cos(a)) + shift * wide;
  const y = sole + (top * 0.3 + Math.cos(a) * top * 0.7) * high * (1 - sole / (0.09 * high));
  return [x, y];
}

/** Flat sole that follows the outline of the foot. */
function addSole(mb, form, side, { thickness, slot, shade, margin = 0.005, toe = 0.004 }) {
  const s = signOf(side);
  const size = form.body.foot / 0.243;
  const wide = form.body.footWidth / 0.093;
  const outline = [
    [0, -0.058], [0.021, -0.053], [0.0295, -0.036], [0.031, -0.006], [0.034, 0.035], [0.042, 0.075], [0.0465, 0.108], [0.0455, 0.132], [0.0385, 0.157], [0.022, 0.18],
    [0, 0.1915], [-0.021, 0.1905], [-0.0375, 0.176], [-0.0425, 0.148], [-0.042, 0.115], [-0.036, 0.075], [-0.0285, 0.035], [-0.0285, -0.006], [-0.0285, -0.036], [-0.02, -0.053],
  ];
  const weightAt = footWeights(form, side);
  const ring = (y, grow) =>
    outline.map(([x, z]) => {
      const l = Math.hypot(x, z - 0.06) || 1;
      return [s * (form.body.hipHalf + (x + (x / l) * (margin + grow)) * wide), y + toe * smoothstep(0.12, 0.19, z), (z + ((z - 0.06) / l) * (margin + grow) * 0.6) * size];
    });
  const middle = (y) => outline.map(([, z]) => [s * form.body.hipHalf, y + toe * smoothstep(0.12, 0.19, z), clamp(z, -0.03, 0.16) * size]);
  mb.grid([middle(0.0006), ring(0.0006, -0.002), ring(thickness * 0.35, 0), ring(thickness, 0), ring(thickness + 0.0006, -0.003), middle(thickness + 0.0004)], {
    material: MATERIAL.leather,
    slot,
    closed: true,
    weights: (r, k, p) => weightAt(p[2]),
    shade: (r) => shade * (r <= 2 ? 0.7 : 1),
    ao: (r) => [0.3, 0.4, 0.75, 0.95, 0.8, 0.5][r],
    outside: (p, r) => (r <= 1 ? [0, -1, 0] : r >= 3 ? [0, 1, 0] : vsub(p, [s * form.body.hipHalf, p[1], 0.06 * size])),
  });
}

/** Strap over the foot between two places given as [z, position across: -1 inner edge .. 1 outer edge]. */
function addStrap(mb, form, side, from, to, width, sole, { slot, shade, steps = 6 }) {
  const s = signOf(side);
  const size = form.body.foot / 0.243;
  const weightAt = footWeights(form, side);
  const at = (z, n, off) => {
    const [x, y] = instep(form, z * size, n, sole);
    const edge = Math.abs(n) > 0.96 ? -0.004 : 0;
    return [s * (form.body.hipHalf + x * (1 + off * 14)), y + off + edge, z * size];
  };
  const rows = [];
  for (const [side2, off] of [[-1, 0.0004], [-1, 0.0032], [1, 0.0032], [1, 0.0004]]) {
    rows.push(Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return at(lerp(from[0], to[0], t) + (side2 * width) / 2, lerp(from[1], to[1], t), off);
    }));
  }
  mb.grid(rows, { material: MATERIAL.leather, slot, weights: (r, k, p) => weightAt(p[2]), shade, ao: (r) => (r === 0 || r === 3 ? 0.6 : 1), outside: () => [0, 1, 0.0] });
}

/** @param {'chappal' | 'band' | 'slides' | 'shoes' | 'barefoot'} style */
export function addFootwear(mb, form, side, style) {
  if (style === 'barefoot') return addFoot(mb, form, side, 0);
  if (style === 'shoes') return addShoe(mb, form, side);
  const sole = style === 'band' ? 0.014 : 0.012;
  addSole(mb, form, side, { thickness: sole, slot: SLOT.FOOTWEAR, shade: 0.9 });
  addFoot(mb, form, side, sole);
  const o = { slot: SLOT.FOOTWEAR, shade: 1 };
  if (style === 'chappal') {
    // Two straps from between the first toes to the sides.
    addStrap(mb, form, side, [0.146, -0.42], [0.066, -1.05], 0.012, sole, o);
    addStrap(mb, form, side, [0.146, -0.42], [0.07, 1.05], 0.012, sole, o);
  } else if (style === 'band') {
    addStrap(mb, form, side, [0.098, -1.05], [0.088, 1.05], 0.036, sole, { ...o, steps: 8 });
    addStrap(mb, form, side, [0.03, -1.05], [0.026, 1.05], 0.014, sole, { ...o, steps: 8 });
  } else {
    addStrap(mb, form, side, [0.092, -1.05], [0.084, 1.05], 0.062, sole, { ...o, steps: 8 });
  }
}

/** Closed shoe: the foot pushed outwards, with a sole. */
function addShoe(mb, form, side) {
  const s = signOf(side);
  const { body } = form;
  const size = body.foot / 0.243;
  const wide = body.footWidth / 0.093;
  const high = body.ankle / 0.076;
  const sole = 0.018;
  const columns = 12;
  const weightAt = footWeights(form, side);
  const zs = [-0.0605, -0.06, -0.056, -0.045, -0.025, 0, 0.026, 0.05, 0.08, 0.112, 0.142, 0.166, 0.182, 0.192, 0.1965, 0.197];
  const taper = { 0: 0, 1: 0.45, 2: 0.85, 12: 0.88, 13: 0.68, 14: 0.4, 15: 0 };
  const rows = zs.map((z, i) => {
    const inner = clamp(z, -0.052, 0.15);
    const [half, , top] = footCurves.map((c) => c(inner));
    const end = taper[i] ?? 1;
    const roof = z > 0.14 ? lerp(0.034, 0.02, (z - 0.14) / 0.057) : Math.min(0.074, top + 0.008);
    return Array.from({ length: columns }, (_, k) => {
      const a = (2 * Math.PI * k) / columns;
      const c = Math.cos(a);
      const n = Math.sin(a);
      const x = Math.sign(n) * Math.abs(n) ** 0.7 * (half + 0.005) * wide * end * (c > 0 ? 1 - 0.3 * c : 1);
      const y = c > 0 ? sole + 0.006 * end + c * (roof * high - sole * 0.3) * Math.sqrt(end) : sole - 0.004 * end;
      return [s * (body.hipHalf + x), y, z * size];
    });
  });
  mb.grid(rows, { material: MATERIAL.leather, slot: SLOT.FOOTWEAR, closed: true, weights: (r, k, p) => weightAt(p[2]), shade: (r, k) => (k === 0 && r > 6 && r < 10 ? 0.8 : 1), ao: (r, k) => (k > 2 && k < 10 ? 0.75 : 1) });
  addSole(mb, form, side, { thickness: sole, slot: SLOT.FIXED, shade: 0.78, margin: 0.007 });
}
