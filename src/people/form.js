// The body under the clothes: cross-sections of trunk, arms and legs from which both skin and garments are lofted.
//
// Trunk sections are superellipses with separate front and back depth, placed along the spine; breadths follow the
// published breadths in docs/references/people.md (hip, waist, shoulder), depths and everything in between are our
// modelling. All of this is in the bind pose of skeleton.js.

import { DRAPE_DIRECTIONS, JOINT, RIGS, drapeHeights, drapeJoint } from './skeleton.js';
import { DEG, clamp, lerp, openCurve, smoothstep, transformPoint, vadd, vdot, vlen, vlerp, vmad, vnorm, vscale, vsub } from './mathx.js';

/**
 * Distance from two solids that flow into each other over the breadth k (quadratic smooth minimum, I. Quilez): where both
 * surfaces meet, a quarter of k is filled.
 */
export const smoothMin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
};

/**
 * Trunk stations: [t, half breadth, front depth, back depth, centre z, squareness]; t = 0 at the hip joints, 1 at C7.
 * Lengths are for the rig named `from`.
 */
const TRUNKS = {
  man: [
    [-0.2, 0.14, 0.078, 0.092, -0.004, 2.3],
    [-0.09, 0.15, 0.09, 0.114, -0.002, 2.3],
    [0, 0.149, 0.097, 0.114, 0, 2.3],
    [0.15, 0.138, 0.099, 0.098, 0, 2.3],
    [0.31, 0.118, 0.098, 0.08, 0, 2.25],
    [0.48, 0.128, 0.104, 0.089, -0.003, 2.3],
    [0.64, 0.143, 0.109, 0.101, -0.006, 2.35],
    [0.785, 0.152, 0.098, 0.106, -0.012, 2.35],
    [0.87, 0.154, 0.078, 0.098, -0.017, 2.3],
    [0.935, 0.137, 0.058, 0.08, -0.02, 2.2],
    [0.988, 0.107, 0.049, 0.068, -0.022, 2.1],
    [1.04, 0.073, 0.051, 0.06, -0.02, 2],
    [1.1, 0.0595, 0.0515, 0.058, -0.014, 2],
    [1.17, 0.0555, 0.0485, 0.058, -0.01, 2],
    [1.28, 0.049, 0.041, 0.057, -0.008, 2],
  ],
  woman: [
    [-0.2, 0.146, 0.078, 0.1, -0.004, 2.3],
    [-0.09, 0.154, 0.088, 0.121, -0.002, 2.25],
    [0, 0.151, 0.093, 0.119, 0, 2.25],
    [0.15, 0.138, 0.095, 0.098, 0, 2.2],
    [0.32, 0.113, 0.09, 0.075, 0, 2.15],
    [0.47, 0.115, 0.092, 0.079, -0.002, 2.2],
    [0.62, 0.127, 0.097, 0.09, -0.005, 2.25],
    [0.78, 0.133, 0.087, 0.094, -0.011, 2.3],
    [0.87, 0.135, 0.069, 0.087, -0.015, 2.3],
    [0.935, 0.12, 0.051, 0.072, -0.018, 2.2],
    [0.988, 0.092, 0.043, 0.062, -0.02, 2.1],
    [1.04, 0.0615, 0.0445, 0.054, -0.018, 2],
    [1.1, 0.0515, 0.0445, 0.051, -0.012, 2],
    [1.17, 0.048, 0.042, 0.051, -0.008, 2],
    [1.28, 0.043, 0.036, 0.05, -0.006, 2],
  ],
  child: [
    [-0.2, 0.108, 0.062, 0.072, -0.003, 2.3],
    [-0.09, 0.116, 0.071, 0.086, -0.002, 2.25],
    [0, 0.115, 0.076, 0.086, 0, 2.25],
    [0.15, 0.109, 0.079, 0.076, 0, 2.2],
    [0.32, 0.101, 0.079, 0.066, 0, 2.2],
    [0.47, 0.106, 0.08, 0.07, -0.002, 2.25],
    [0.62, 0.113, 0.08, 0.077, -0.004, 2.3],
    [0.78, 0.117, 0.073, 0.08, -0.009, 2.3],
    [0.87, 0.117, 0.058, 0.073, -0.013, 2.3],
    [0.935, 0.104, 0.043, 0.06, -0.015, 2.2],
    [0.988, 0.076, 0.036, 0.05, -0.017, 2.1],
    [1.04, 0.0525, 0.039, 0.046, -0.015, 2],
    [1.1, 0.0445, 0.039, 0.044, -0.01, 2],
    [1.17, 0.0425, 0.037, 0.044, -0.007, 2],
    [1.28, 0.038, 0.031, 0.043, -0.005, 2],
  ],
};

/** Limb radii [fraction along the bone, half breadth, half depth, centre z]. */
const LIMBS = {
  upperarm: [[-0.08, 0.045, 0.05, 0], [0.06, 0.05, 0.054, 0], [0.25, 0.0475, 0.05, 0], [0.5, 0.042, 0.045, 0.002], [0.75, 0.037, 0.04, 0.001], [1, 0.037, 0.038, -0.001]],
  forearm: [[0, 0.037, 0.038, -0.001], [0.1, 0.038, 0.041, 0.002], [0.25, 0.037, 0.0405, 0.003], [0.5, 0.0315, 0.0345, 0.002], [0.75, 0.0245, 0.029, 0.001], [0.93, 0.0205, 0.027, 0], [1, 0.0205, 0.0275, 0]],
  thigh: [[0, 0.083, 0.088, -0.006], [0.2, 0.079, 0.083, -0.003], [0.45, 0.069, 0.073, 0.002], [0.7, 0.059, 0.062, 0.004], [0.9, 0.053, 0.055, 0.003], [1, 0.051, 0.055, 0.001]],
  shin: [[0, 0.051, 0.055, 0.001], [0.1, 0.05, 0.053, -0.004], [0.28, 0.051, 0.055, -0.013], [0.5, 0.044, 0.047, -0.011], [0.75, 0.034, 0.037, -0.005], [0.92, 0.031, 0.036, -0.001], [1, 0.033, 0.04, 0.002]],
};

/**
 * @typedef {object} Build deviations from the average body
 * @property {number} [girth]  1 = average; scales breadths a little less than depths
 * @property {number} [belly]  extra metres of belly
 * @property {number} [bust]   metres, women only
 * @property {number} [limbs]  1 = average thickness of arms and legs
 */

export class Form {
  /** @param {string} rigName @param {Build} build */
  constructor(rigName, build = {}) {
    this.rig = RIGS[rigName];
    this.rigName = rigName;
    const { body } = this.rig;
    this.body = body;
    const family = rigName.endsWith('child') ? 'child' : rigName.endsWith('woman') ? 'woman' : 'man';
    this.family = family;
    /** Size relative to the rig the tables were written for; small children are stockier. */
    this.k = (body.stature / RIGS[family].stature) * (rigName === 'small_child' ? 1.06 : 1);
    const { girth = 1, belly = 0, bust = family === 'woman' ? 0.021 : 0, limbs = 1 } = build;
    this.bust = bust * this.k;
    this.belly = belly * this.k;
    this.limbs = limbs * this.k * { man: 1, woman: 0.92, child: 0.76 }[family];
    this.legs = this.limbs * { man: 1, woman: 1.06, child: 1 }[family];
    this.base = body.hip;
    this.span = body.neck[1] - body.hip;
    const table = TRUNKS[family];
    const curve = (c, f) => openCurve(table.map((row) => [row[0], f(row[c], row[0])]));
    const wide = 1 + (girth - 1) * 0.8;
    const above = (t) => smoothstep(1, 0.85, t); // shoulders, neck: keep to the skeleton
    this.curves = {
      w: curve(1, (v, t) => v * this.k * lerp(1, wide, above(t))),
      f: curve(2, (v, t) => v * this.k * lerp(1, girth, above(t))),
      b: curve(3, (v, t) => v * this.k * lerp(1, girth, above(t))),
      z: curve(4, (v) => v * this.k),
      n: curve(5, (v) => v),
    };
    this.limbCurves = Object.fromEntries(
      Object.entries(LIMBS).map(([name, rows]) => [name, [1, 2, 3].map((c) => openCurve(rows.map((r) => [r[0], r[c]])))]),
    );
    this.drape = drapeHeights(body);
  }

  /** Height of trunk station t. */
  y(t) {
    return this.base + t * this.span;
  }

  t(y) {
    return (y - this.base) / this.span;
  }

  /**
   * Point on the trunk at height y.
   * @param {number} y
   * @param {number} angle 0 front, pi/2 the character's left, pi back
   * @param {number} [ease] metres off the skin
   */
  trunk(y, angle, ease = 0) {
    const t = this.t(y);
    const c = this.curves;
    const n = 2 / c.n(t);
    const s = Math.sin(angle);
    const o = Math.cos(angle);
    const depth = (o >= 0 ? this.#front(t) : c.b(t)) + ease;
    const x = (c.w(t) + ease) * Math.sign(s) * Math.abs(s) ** n;
    return [x, y, c.z(t) + depth * Math.sign(o) * Math.abs(o) ** n + (o > 0 ? this.#mounds(x, t) : 0)];
  }

  /**
   * How far a point is outside the trunk with something on it, metres, negative inside; good to first order, so near the surface.
   * @param {(t: number, angle: number) => number} off how thick that is at a station and in a direction
   */
  outside(p, off) {
    const c = this.curves;
    /** Size of the section through the point as a multiple of the one that is asked about. */
    const size = (x, y, z) => {
      const t = this.t(y);
      const n = c.n(t);
      const forward = z - c.z(t);
      const dz = forward > 0 ? Math.max(0, forward - this.#mounds(x, t)) : -forward;
      const [w, d] = [c.w(t), forward > 0 ? this.#front(t) : c.b(t)];
      const e = off(t, Math.atan2(Math.sign(x) * (Math.abs(x) / w) ** (n / 2), Math.sign(forward) * (dz / d) ** (n / 2)));
      return ((Math.abs(x) / (w + e)) ** n + (dz / (d + e)) ** n) ** (1 / n);
    };
    const [x, y, z] = p;
    const h = 5e-4;
    const slope = vlen([size(x + h, y, z) - size(x - h, y, z), size(x, y + h, z) - size(x, y - h, z), size(x, y, z + h) - size(x, y, z - h)]) / (2 * h);
    return (size(x, y, z) - 1) / slope;
  }

  /** Direction away from the trunk with something on it (see outside), at a point near its surface. */
  normal(p, off) {
    const h = 0.001;
    return vnorm([0, 1, 2].map((d) => this.outside(p.map((v, e) => (e === d ? v + h : v)), off) - this.outside(p.map((v, e) => (e === d ? v - h : v)), off)));
  }

  /** Belly: fullest a little below the waist, only in front. */
  #front(t) {
    return this.curves.f(t) + this.belly * Math.exp(-(((t - 0.27) / 0.17) ** 2));
  }

  /** Two soft mounds, fuller below; the hollow between them is bridged by any garment that is not skin tight. */
  #mounds(x, t) {
    if (this.bust === 0) return 0;
    const v = (t - 0.615) / (t < 0.615 ? 0.115 : 0.155);
    const side = (Math.abs(x) - 0.06 * this.k) / (0.056 * this.k);
    return this.bust * Math.exp(-v * v) * Math.max(Math.exp(-side * side), 0.78 * (Math.abs(x) < 0.06 * this.k ? 1 : 0));
  }

  /**
   * Over what breadth cloth flows from the trunk onto the arm at a height, metres: widest in front of and behind the joint, less on
   * top, where the shoulder has to slope, and nothing in the armpit. See smoothMin().
   */
  wide(y) {
    const from = (y - this.body.shoulder[1]) / this.limbs;
    return 0.066 * this.limbs * smoothstep(-0.105, -0.01, from) * lerp(1, 0.45, smoothstep(0.01, 0.045, from)) + 1e-4;
  }

  /**
   * Is a point of the bind pose inside the trunk or an upper arm, or nearer to them than `ease` and `arm`? The groove between
   * the two is filled as cloth spans it.
   * @param {number | null} [arm] null: the arm is not in the way
   */
  inside(p, ease = 0, arm = ease) {
    const [x, y, z] = p;
    const t = this.t(y);
    const c = this.curves;
    const across = Math.abs(x) / (c.w(t) + ease);
    if (across < 1) {
      const o = (1 - across ** c.n(t)) ** (1 / c.n(t));
      if (z < c.z(t) + (this.#front(t) + ease) * o + this.#mounds(x, t) && z > c.z(t) - (c.b(t) + ease) * o) return true;
    }
    if (arm === null) return false;
    const wide = this.wide(y);
    const trunk = this.#radially(p, ease);
    // The arm: distance from the bone and from its continuation into the shoulder, seen from in front.
    const at = JOINT[x >= 0 ? 'upperarm_l' : 'upperarm_r'] * 12;
    const m = this.rig.bindWorld;
    const d = vsub(p, [m[at + 3], m[at + 7], m[at + 11]]);
    const front = [m[at + 2], m[at + 6], m[at + 10]];
    const f = vdot(d, front);
    const flat = vmad(d, front, -f);
    const u = -vdot(flat, [m[at + 1], m[at + 5], m[at + 9]]);
    if (u > this.body.upperArm) return false;
    const inwards = vnorm([x >= 0 ? -1 : 1, 0.16, 0]);
    const v = vdot(flat, inwards);
    const [w, depth, middle] = this.limb('upperarm', Math.max(u, 0) / this.body.upperArm, arm);
    const off = Math.min(Math.sqrt(Math.max(0, vdot(flat, flat) - Math.max(u, 0) ** 2)), vlen(vmad(flat, inwards, -clamp(v, 0, 0.055 * this.k))));
    return smoothMin(trunk, (Math.hypot(off / w, (f - middle) / depth) - 1) * w, wide) < 0;
  }

  /** Distance from the trunk, measured from the middle of its section. */
  #radially([x, y, z], ease) {
    const t = this.t(y);
    const c = this.curves;
    const n = c.n(t);
    const forward = z - c.z(t);
    const dz = forward > 0 ? Math.max(0, forward - this.#mounds(x, t)) : -forward;
    const size = ((Math.abs(x) / (c.w(t) + ease)) ** n + (dz / ((forward > 0 ? this.#front(t) : c.b(t)) + ease)) ** n) ** (1 / n);
    return size > 1e-6 ? Math.hypot(x, dz) * (1 - 1 / size) : -1;
  }

  /** How far from p in direction d something `ease` thick rests on the body, looked for from outside. */
  rest(p, d, ease = 0, arm = ease, far = 0.15) {
    let out = far;
    let step = 0.01;
    while (out > -0.12 && !this.inside(vmad(p, d, out), ease, arm)) out -= step;
    for (; step > 0.0003; step /= 2) out += this.inside(vmad(p, d, out + step / 2), ease, arm) ? step / 2 : 0;
    return out;
  }

  /** Joint frame of the bind pose: matrix index for transformPoint. */
  at(joint) {
    return JOINT[joint] * 12;
  }

  /** A point given in the frame of a joint, in bind space. */
  place(joint, p) {
    return transformPoint(this.rig.bindWorld, JOINT[joint] * 12, p);
  }

  /** Section of a limb: [half breadth, half depth, centre z] at a fraction along the bone. */
  limb(name, f, ease = 0) {
    const s = name === 'thigh' || name === 'shin' ? this.legs : this.limbs;
    const [w, d, z] = this.limbCurves[name].map((c) => c(f));
    return [w * s + ease, d * s + ease, z * s];
  }

  // --- skin weights -----------------------------------------------------------------------------------------

  /** Trunk weights by height, with the shoulders following the collar bones. */
  trunkWeights(p) {
    const { body } = this;
    const [x, y] = p;
    const k = this.k;
    const w = [];
    const toSpine = smoothstep(body.spine[1] - 0.075 * k, body.spine[1] + 0.06 * k, y);
    const toChest = smoothstep(body.chest[1] - 0.08 * k, body.chest[1] + 0.07 * k, y);
    const toNeck = smoothstep(body.neck[1] - 0.02 * k, body.neck[1] + 0.045 * k, y) * smoothstep(0.09 * k, 0.05 * k, Math.abs(x));
    const toHead = smoothstep(body.neck[1] + 0.05 * k, body.head[1] + 0.005, y) * toNeck;
    const s = x >= 0 ? 'l' : 'r';
    const [sx, sy] = body.shoulder;
    const outward = smoothstep(sx * 0.3, sx * 0.95, Math.abs(x));
    const high = smoothstep(sy - 0.13 * k, sy + 0.02 * k, y);
    const collar = outward * high * 0.85 * (1 - toNeck);
    const arm = smoothstep(sx * 0.78, sx * 1.15, Math.abs(x)) * smoothstep(sy - 0.12 * k, sy - 0.02 * k, y) * 0.35;
    w.push([JOINT.pelvis, 1 - toSpine], [JOINT.spine, toSpine * (1 - toChest)]);
    const chest = toChest * (1 - toNeck);
    w.push([JOINT.chest, chest * (1 - collar) * (1 - arm)], [JOINT[`clavicle_${s}`], chest * collar * (1 - arm)], [JOINT[`upperarm_${s}`], chest * arm]);
    w.push([JOINT.neck, toNeck * (1 - toHead)], [JOINT.head, toHead]);
    return w;
  }

  /** Weights of cloth that hangs round both legs: pelvis, then the cloth rings, by height and direction. */
  skirtWeights(p, angle = Math.atan2(p[0], p[2])) {
    const y = p[1];
    const [thigh, knee, hem] = this.drape;
    const top = this.base + 0.05 * this.k;
    if (y >= top) return this.trunkWeights(p);
    const around = ((((angle - DRAPE_DIRECTIONS[0]) / (60 * DEG)) % 6) + 6) % 6;
    const k0 = Math.floor(around);
    const f = around - k0;
    const ring = (level, w) => [[drapeJoint(level, k0), w * (1 - f)], [drapeJoint(level, k0 + 1), w * f]];
    if (y >= thigh) {
      // Over the lap the cloth has to turn as early as the thigh under it does (legWeights).
      const lap = smoothstep(this.body.hip + 0.06 * this.k, this.body.hip - 0.085 * this.k, y);
      const t = Math.max(1 - (1 - smoothstep(top, thigh, y)) ** 1.7, lap);
      return [[JOINT.pelvis, 1 - t], ...ring(0, t)];
    }
    if (y >= knee) {
      const t = clamp((thigh - y) / (thigh - knee), 0, 1);
      return [...ring(0, 1 - t), ...ring(1, t)];
    }
    const t = clamp((knee - y) / (knee - hem), 0, 1);
    return [...ring(1, 1 - t), ...ring(2, t)];
  }

  /** Weights along a leg inside trousers or bare: pelvis, thigh, shin, foot. */
  legWeights(side, p) {
    const { body } = this;
    const [x, y] = p;
    const k = this.k;
    const s = side === 'l' ? 1 : -1;
    // The crease of the hip runs down towards the crotch, so the inside follows the pelvis further down.
    const inner = smoothstep(0.07 * k, -0.02 * k, x * s);
    const toThigh = smoothstep(body.hip + 0.06 * k - inner * 0.05 * k, body.hip - 0.085 * k - inner * 0.05 * k, y);
    const toShin = smoothstep(body.knee + 0.062 * k, body.knee - 0.062 * k, y);
    const toFoot = smoothstep(body.ankle + 0.045 * k, body.ankle - 0.01 * k, y);
    return [
      [JOINT.pelvis, 1 - toThigh],
      [JOINT[`thigh_${side}`], toThigh * (1 - toShin)],
      [JOINT[`shin_${side}`], toShin * (1 - toFoot)],
      [JOINT[`foot_${side}`], toFoot],
    ];
  }

  /** Weights along an arm. `u` is the distance from the shoulder joint along the arm, negative towards the neck. */
  armWeights(side, u) {
    const { upperArm, foreArm } = this.body;
    const k = this.limbs / 0.95;
    const toArm = smoothstep(-0.055 * k, 0.045 * k, u);
    const toFore = smoothstep(upperArm - 0.045 * k, upperArm + 0.045 * k, u);
    // The hand's share of the twist runs into the lower forearm.
    const toHand = 0.55 * smoothstep(upperArm + foreArm * 0.45, upperArm + foreArm * 0.93, u) + 0.45 * smoothstep(upperArm + foreArm - 0.02 * k, upperArm + foreArm + 0.012 * k, u);
    return [
      [JOINT[`clavicle_${side}`], 1 - toArm],
      [JOINT[`upperarm_${side}`], toArm * (1 - toFore)],
      [JOINT[`forearm_${side}`], toFore * (1 - toHand)],
      [JOINT[`hand_${side}`], toHand],
    ];
  }

  // --- frames along the limbs -------------------------------------------------------------------------------

  /**
   * Ring round an arm at distance u from the shoulder joint, angle 0 = front, pi/2 = away from the body.
   * Before the shoulder joint the path bends inwards into the trunk, so that sleeve and bodice overlap.
   */
  armRing(side, u, columns, ease, bulge = null) {
    const { upperArm, foreArm } = this.body;
    const s = side === 'l' ? 1 : -1;
    const m = this.rig.bindWorld;
    const upper = JOINT[`upperarm_${side}`] * 12;
    const lower = JOINT[`forearm_${side}`] * 12;
    let centre;
    let across; // away from the body
    let front;
    let size;
    const axis = (at, c) => [m[at + c], m[at + 4 + c], m[at + 8 + c]];
    if (u <= upperArm) {
      const f = u / upperArm;
      size = this.limb('upperarm', Math.max(-0.08, f), 0);
      front = axis(upper, 2);
      across = vscale(axis(upper, 0), s);
      centre = transformPoint(m, upper, [0, -Math.max(0, u), size[2]]);
      if (u < 0) {
        // Turn from "along the arm" to "across the shoulder".
        const turn = clamp(-u / (0.05 * this.k), 0, 1);
        const start = transformPoint(m, upper, [0, 0, size[2]]);
        const inwards = vnorm([-s, 0.16, 0]);
        centre = vmad(start, inwards, -u);
        across = vnorm(vlerp(across, [0.16 * s, 1, 0], turn * 0.85));
      }
    } else {
      const f = (u - upperArm) / foreArm;
      size = this.limb('forearm', f, 0);
      front = axis(lower, 2);
      across = vscale(axis(lower, 0), s);
      centre = transformPoint(m, lower, [0, -(u - upperArm), size[2]]);
      // Soften the corner at the elbow.
      const t = smoothstep(0.1, 0, f) * 0.5;
      front = vnorm(vlerp(front, axis(upper, 2), t));
    }
    const e = typeof ease === 'function' ? ease : () => ease;
    const row = [];
    for (let k = 0; k < columns; k++) {
      const a = (2 * Math.PI * k) / columns;
      const off = e(a, u) + (bulge ? bulge(a, u) : 0);
      row.push(vadd(vmad(centre, across, (size[0] + off) * Math.sin(a)), vscale(front, (size[1] + off) * Math.cos(a))));
    }
    return row;
  }

  /** Ring round a bare leg at height y, angle 0 = front, pi/2 = outside. */
  legRing(side, y, columns, ease = 0) {
    const { body } = this;
    const s = side === 'l' ? 1 : -1;
    const thigh = y >= body.knee;
    const f = thigh ? (body.hip - y) / this.rig.thigh : (body.knee - y) / this.rig.shank;
    const [w, d, z] = this.limb(thigh ? 'thigh' : 'shin', clamp(f, 0, 1), ease);
    const row = [];
    for (let k = 0; k < columns; k++) {
      const a = (2 * Math.PI * k) / columns;
      row.push([s * (body.hipHalf + w * Math.sin(a)), y, z + d * Math.cos(a)]);
    }
    return row;
  }
}

