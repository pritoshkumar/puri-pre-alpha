// Walking, as a function of speed, stature, age and sex.
//
// 1. Hip, knee and ankle angles over the gait cycle come from the published regressions of Moissenet, Leboeuf and Armand
//    (2019), Sci Rep 9:9510, CC BY 4.0: extreme values and their times as linear functions of dimensionless speed, age,
//    sex and body mass index. Their curves are joined here with a monotone cubic.
// 2. Stride length grows with speed to the power 0.42 (step frequency 0.58, Grieve and Gear 1966).
// 3. The foot rolls over heel, flat sole and ball in that order. During stance the contact point is fixed to the ground;
//    the leg is then bent by inverse kinematics to reach the ankle that belongs to it. So the published angles set the
//    character of the walk, and the ground has the last word.
//
// Phase 0 is the heel strike of the LEFT foot, phase 0.5 that of the right one. The pose is in the character frame, which
// moves forward with the walking speed; phase = distance / stride. See docs/references/people.md for the sources.

import { DEG, clamp, lerp, periodicCurve, smoothstep, wrap01 } from './mathx.js';

const G = 9.81;

/** [time: b0, speed, age, sex, bmi], [angle: ...]; time in per cent of the cycle, 1 = heel strike; sex 1 = male. */
const HIP = [
  [[1, 0, 0, 0, 0], [9.1713, 20.4474, -0.0393, -4.8, 0.4698]],
  [[37.0166, -10.9165, 0, -0.2067, 0], [-5.7088, 7.0238, -0.0345, -4.7659, 0.3042]],
  [[58.4489, -14.7747, 0, 0.7288, 0.0829], [-11.947, -17.096, -0.0655, -6.4275, 0.4643]],
  [[73.4992, -21.823, 0, -0.4234, 0], [2.7327, -29.6207, -0.0383, -5.9665, 0.35]],
  [[90.0414, -3.1646, 0, 1.0861, 0], [17.7667, 13.8347, -0.0619, -5.4664, 0.2803]],
];
const KNEE = [
  [[1, 0, 0, 0, 0], [-4.8743, 1.4053, 0.0702, -1.3015, 0]],
  [[12.0826, 6.6111, -0.0234, 0, 0], [-8.6072, 31.3556, 0.1093, 0, 0.1168]],
  [[34.9333, 4.5361, 0.0395, 1.2407, 0], [-3.1995, -2.5919, 0.0183, -1.2237, 0.1868]],
  [[56.0112, -16.3459, 0, -0.3331, 0], [5.0083, -5.4871, 0, -2.3842, 0.1132]],
  [[73.4992, -21.823, 0, -0.4234, 0], [35.5374, -12.2774, 0.0301, -2.5634, 0.198]],
  [[77.0733, -7.4887, 0, -0.5444, 0], [41.6388, 21.6639, 0, -1.7741, 0.1663]],
  [[94.2815, -5.5495, 0, -0.0796, 0], [3.4933, 16.9053, 0, 0, -0.1651]],
];
const ANKLE = [
  [[1, 0, 0, 0, 0], [-1.2223, 0, 0, 1.0414, 0]],
  [[7.2097, 0, 0, 0, 0], [-4.6017, 4.0205, 0, 0.7755, -0.0965]],
  [[37.0166, -10.9165, 0, -0.2067, 0], [7.0096, 1.0447, -0.0086, 0, 0.0789]],
  [[51.8442, -14.371, 0.058, 0, 0], [13.448, -2.3965, 0.0298, -0.4831, 0.0765]],
  [[72.0845, -15.6556, 0.0197, -0.2129, 0], [-9.3038, -15.558, 0, 1.428, 0]],
  [[84.7634, 0, 0.016, 0.7208, -0.0472], [7.4315, -2.8563, -0.033, 0, 0]],
];

/** Degrees by which a knee is bent at least: nobody walks with locked knees. */
const STRAIGHT = 4;
/** Degrees by which the heel is lifted more than the published angles say, or else steps of the published length do not fit. */
const HEEL_UP = 11;
/** Degrees by which the toes bend up at most before they tip over. */
const TOES = 38;

/** Published validity of the regressions in dimensionless speed. */
const SPEED_RANGE = [0.2, 0.7];

const evaluate = (table, x) => table.map(([time, angle]) => {
  const at = (b) => b[0] * x[0] + b[1] * x[1] + b[2] * x[2] + b[3] * x[3] + b[4] * x[4];
  return [(at(time) - 1) / 100, at(angle)];
});

/**
 * Joint angles over the cycle in degrees; flexion and dorsiflexion positive.
 * @param {{speed: number, legLength: number, age?: number, male?: boolean, bmi?: number}} o
 */
export function jointCurves({ speed, legLength, age = 35, male = true, bmi = 21.5 }) {
  const v = clamp(speed / Math.sqrt(G * legLength), ...SPEED_RANGE);
  const x = [1, v, age, male ? 1 : 0, bmi];
  const hip = evaluate(HIP, x);
  const knee = evaluate(KNEE, x);
  const ankle = evaluate(ANKLE, x);
  return {
    hip: periodicCurve(hip),
    knee: periodicCurve(knee),
    ankle: periodicCurve(ankle),
    /** End of stance. The regressions give hip and knee one common time there, which we take for toe-off. */
    toeOff: hip[3][0],
  };
}

/**
 * Stride (two steps) in metres. The exponent is the published one. The factor is derived: it is the stride at which both
 * heels touch the ground where the published joint angles put them at heel strike (0.79 of the stature at 1.3 m/s and
 * 0.89 at 1.6 m/s for 1.65 m), scaled dynamically for other statures.
 */
export function strideLength(speed, stature) {
  const usual = 1.35 * Math.sqrt(stature / 1.65);
  return 0.805 * stature * (speed / usual) ** 0.42;
}

/** Steps per minute. */
export const cadence = (speed, stride) => (120 * speed) / stride;

/**
 * @typedef {object} GaitStyle
 * @property {number} [age]
 * @property {boolean} [male]
 * @property {number} [bmi]
 * @property {number} [strideScale]  shorter steps at the same speed (long narrow garments, old age), default 1
 * @property {number} [low]          share by which the knee bends less in the swing: feet are carried low under a long garment
 * @property {number} [stoop]        degrees the upper trunk is bent forward
 * @property {number} [armSwing]     1 = usual
 * @property {number} [width]        metres between the lines the ankles walk on
 * @property {number} [toeOut]       degrees
 * @property {number} [sway]         1 = usual movement of pelvis and trunk
 * @property {number} [armOut]       degrees the arms are held away from the body
 * @property {number} [crouch]       metres the hips are carried lower than necessary (bent knees of old age)
 */

/**
 * Everything about one way of walking that does not depend on the phase.
 * @param {import('./skeleton.js').Rig} rig
 * @param {number} speed metres per second at scale 1
 * @param {GaitStyle} [style]
 */
export function makeGait(rig, speed, style = {}) {
  const { body } = rig;
  const size = rig.stature / 1.65;
  const { age = 35, male = true, bmi = 21.5, strideScale = 1, stoop = 0, armSwing = 1, width = 0.092 * size, toeOut = 6, sway = 1, armOut = 6, low = 0 } = style;
  const published = jointCurves({ speed, legLength: rig.legLength, age, male, bmi });
  const inSwing = (p) => smoothstep(published.toeOff - 0.12, published.toeOff + 0.08, p) * smoothstep(1, 0.9, p);
  const curves = low ? { ...published, knee: (p) => published.knee(p) * (1 - low * inSwing(wrap01(p))) } : published;
  const stride = strideLength(speed, rig.stature) * strideScale;
  const step = stride / 2;
  const toeOff = curves.toeOff;
  const foot = {
    heel: -body.foot * 0.175, //  where the rounded heel touches first, from the ankle
    ball: body.ball,
    joint: body.ankle * 0.36, //  height of the ball joint
    toe: body.foot * 0.77 - body.ball, // ball joint to tip
  };
  const strength = clamp(speed / (1.2 * Math.sqrt(size)), 0.35, 1.5);
  /** 1: the upper arm goes 20 degrees back and 23 forward. More than the mean of a treadmill study (26 in all, +- 10), see people.md. */
  const swinging = armSwing * (strength < 1 ? strength ** 0.9 : strength ** 0.6);

  // Pitch of the foot over the ground, toes up positive. The published hip angle is measured against the pelvis, which is
  // tilted: by as much as the three angles add up to while the sole is flat on the ground.
  const flatFrom = 0.075;
  const flatTo = 0.3;
  const sum = (p) => curves.hip(p) - curves.knee(p) + curves.ankle(p);
  const tilt = [0.2, 0.24, 0.28, 0.32, 0.36].reduce((s, p) => s + sum(p) / 5, 0);
  const free = (p) => sum(p) - tilt;
  const strike = Math.max(6, free(0) - 1.5 * stoop * 0.2);
  const pitch = (phase) => {
    const p = wrap01(phase);
    if (p < flatFrom) return strike * (1 - smoothstep(0, flatFrom, p));
    if (p < flatTo) return 0;
    if (p < toeOff) return (Math.min(0, free(p)) - HEEL_UP) * smoothstep(flatTo, 0.5, p);
    const u = (p - toeOff) / (1 - toeOff);
    return lerp(free(p), lerp(free(toeOff) - HEEL_UP, strike, u), smoothstep(0.2, 0, u) + smoothstep(0.85, 1, u));
  };

  /** Extension of the toes: they stay on the ground until the joint can bend no further. */
  const toeBend = (phase) => {
    const p = wrap01(phase);
    if (p >= flatTo && p < toeOff) return clamp(-pitch(p), 0, TOES);
    if (p >= toeOff) return clamp(-pitch(toeOff), 0, TOES) * (1 - smoothstep(toeOff, toeOff + 0.13, p));
    return 0;
  };

  /**
   * Ankle over the ground during stance, relative to the point where the ball joint is when the sole lies flat:
   * [forward, up]. The contact is the heel, then the whole sole, then the ball, at last the tip of the toes.
   */
  const rolling = (phase) => {
    const p = wrap01(phase);
    const a = pitch(p) * DEG;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const turn = (z, y) => [z * c - y * s, z * s + y * c];
    if (p < flatFrom) {
      const [z, y] = turn(-foot.heel, body.ankle);
      return [-foot.ball + foot.heel + z, y];
    }
    const [z, y] = turn(-foot.ball, body.ankle - foot.joint);
    const over = -pitch(p) - toeBend(p); // the toes themselves tip over
    const t = Math.max(0, over) * DEG;
    return [z + foot.toe * (1 - Math.cos(t)), y + foot.joint + foot.toe * Math.sin(t)];
  };

  // Pelvis: it turns with the leading leg, drops on the swinging side and shifts over the standing leg.
  const pelvisTurn = 4.6 * sway * strength ** 0.6;
  const pelvisDrop = 3.4 * sway * strength;
  const turnAt = (p) => -pelvisTurn * Math.cos(2 * Math.PI * (p - 0.01));
  const dropAt = (p) => -pelvisDrop * Math.cos(2 * Math.PI * (p - 0.16));
  const shiftAt = (p) => 0.0215 * size * sway * Math.cos(2 * Math.PI * (p - 0.27));

  // From here on everything is said for the left leg, by its own phase q. The right one does the same half a cycle later.
  const both = toeOff - 0.5; // duration of double support
  const bend = (q) => [curves.hip(q) * DEG, curves.knee(q) * DEG];
  /** During double support the weight passes from one leg to the other: a value of the hips asked of both of them. */
  const shared = (p, ask) => {
    const early = smoothstep(0, both, p);
    return early < 1 ? lerp(ask(p + 0.5), ask(p), early) : ask(p);
  };
  /** Mean and harmonics of a path that repeats with every step. */
  const samples = 32;
  const harmonics = (f, count) => {
    const out = { mean: 0, c: Array(count).fill(0), s: Array(count).fill(0) };
    for (let i = 0; i < samples; i++) {
      const p = (i / samples) * 0.5;
      const value = f(p);
      out.mean += value / samples;
      for (let n = 0; n < count; n++) {
        out.c[n] += (2 * value * Math.cos(4 * Math.PI * (n + 1) * p)) / samples;
        out.s[n] += (2 * value * Math.sin(4 * Math.PI * (n + 1) * p)) / samples;
      }
    }
    return out;
  };

  // Along the way: how far in front of the standing foot the published angles have the hips. The first harmonic says how they
  // hurry and lag; the mean holds the tilt of the pelvis, against which the hip angle is measured and which differs between people.
  const { mean: usual, c: [hurryC], s: [hurryS] } = harmonics((p) => shared(p, (q) => {
    const [h, k] = bend(q);
    return rig.thigh * Math.sin(h) + rig.shank * Math.sin(h - k) - rolling(q)[0] + q * stride;
  }), 1);
  const surgeLimit = Math.min(1, (0.012 * size) / (Math.hypot(hurryC, hurryS) || 1));
  const surge = (p) => -(hurryC * Math.cos(4 * Math.PI * p) + hurryS * Math.sin(4 * Math.PI * p)) * surgeLimit;

  /** Hip joint against the middle of the pelvis at its mean height: [forward, up], and how far to the side its foot is. */
  const hipAt = (q) => [surge(q) - body.hipHalf * Math.sin(turnAt(q) * DEG), -body.hipHalf * Math.sin(dropAt(q) * DEG)];
  const besideAt = (q) => width / 2 - body.hipHalf - shiftAt(q);
  /** Distance from hip to ankle, squared, with a knee bent by so many degrees, and the other way round. */
  const spread = (knee) => rig.thigh ** 2 + rig.shank ** 2 + 2 * rig.thigh * rig.shank * Math.cos(knee * DEG);
  const kneeFor = (squared) => Math.acos(clamp((squared - rig.thigh ** 2 - rig.shank ** 2) / (2 * rig.thigh * rig.shank), -1, 1)) / DEG;
  /** Standing leg, if the foot lands `plant` ahead: [distance from hip to ankle over the ground, squared; ankle above the pelvis at 0]. */
  const legAt = (q, plant) => {
    const [rz, ry] = rolling(q);
    const [hz, hy] = hipAt(q);
    return [(plant - q * stride + rz - hz) ** 2 + besideAt(q) ** 2, ry - hy];
  };
  /** Height of the pelvis at which that leg has its knee bent so. */
  const heightAt = (q, plant, knee) => {
    const [flat, up] = legAt(q, plant);
    return up + Math.sqrt(Math.max(0, spread(knee) - flat));
  };

  // Up and down: as high as the published bend of the standing knee has it, and never out of reach of either foot. So the hips
  // are lowest when both feet are down and highest over the straight leg. Three harmonics of that path are kept.
  const kneeAt = (q) => Math.max(STRAIGHT, curves.knee(q));
  const limitAt = (p, plant) => Math.min(heightAt(p, plant, STRAIGHT), p < both ? heightAt(p + 0.5, plant, STRAIGHT) : Infinity);
  const pathFor = (plant) => {
    const { mean, c, s } = harmonics((p) => Math.min(limitAt(p, plant), shared(p, (q) => heightAt(q, plant, kneeAt(q)))), 3);
    const lift = (p) => sway * [1, 0.85, 0.5].reduce((sum, w, n) => sum + w * (c[n] * Math.cos(4 * Math.PI * (n + 1) * p) + s[n] * Math.sin(4 * Math.PI * (n + 1) * p)), 0);
    let height = mean;
    for (let i = 0; i < samples; i++) height = Math.min(height, limitAt((i / samples) * 0.5, plant) - lift((i / samples) * 0.5));
    return { height, lift };
  };
  /** How far the standing knee is from its published bend all in all. */
  const misfit = (plant) => {
    const { height, lift } = pathFor(plant);
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const q = ((i + 0.5) / samples) * toeOff;
      const [flat, up] = legAt(q, plant);
      sum += (kneeFor(flat + (height + lift(q) - up) ** 2) - kneeAt(q)) ** 2;
    }
    return sum;
  };
  // The step is shared between the leading and the trailing leg so that both knees come as close to that as they can.
  let lo = usual - 0.2 * size;
  let hi = usual + 0.08 * size;
  for (let i = 0; i < 16; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (misfit(m1) > misfit(m2)) lo = m1;
    else hi = m2;
  }
  const plant = (lo + hi) / 2;
  const path = pathFor(plant);
  /** Rise and fall of the hips, metres. */
  const { lift } = path;
  // Older people walk with the knees a little bent.
  const height = path.height - (style.crouch ?? 0);

  const gait = { rig, speed, stride, step, duration: stride / speed, toeOff, curves, pitch, toeBend, flatFrom, flatTo, style, foot };

  const back = Math.asin(clamp((usual - plant) / rig.legLength, -0.2, 0.2));
  /** Where the published angles have the ankle of the swinging leg: [forward, up]. */
  const freeAnkle = (q) => {
    const [h, k] = bend(q);
    const [hz, hy] = hipAt(q);
    return [
      hz + rig.thigh * Math.sin(h - back) + rig.shank * Math.sin(h - k - back),
      height + lift(q) + hy - rig.thigh * Math.cos(h - back) - rig.shank * Math.cos(h - k - back),
    ];
  };
  // Swing: published angles, bent at both ends to leave and meet the ground in place and with the right speed.
  const JOIN = 0.2; // of the cycle
  const early = (q) => {
    const [z, y] = rolling(Math.min(q, toeOff - 1e-9));
    return [plant - q * stride + z, y];
  };
  const late = (q) => {
    // Just before heel strike the foot stops over the ground.
    const [z, y] = rolling(0);
    return [plant - (q - 1) * stride + z, y + (1 - q) * 0.22 * size];
  };
  const gapAt = (q, stance) => {
    const f = freeAnkle(q);
    return stance(q).map((v, d) => v - f[d]);
  };
  const e = 1e-3;
  const [p0, a0, p1, b1] = [gapAt(toeOff - 1e-6, early), gapAt(toeOff - e, early), gapAt(1 - 1e-9, late), gapAt(1 - e, late)];
  const v0 = p0.map((v, d) => clamp((v - a0[d]) / e, -1.5, 1.5));
  const v1 = p1.map((v, d) => clamp((v - b1[d]) / e, -2, 2));
  /** A gap and a difference in speed at the end of a window, closed within it; u: 0 at that end, 1 at the other. */
  const closing = (u, gap, slope) => (u >= 1 ? 0 : gap * (2 * u ** 3 - 3 * u * u + 1) + slope * JOIN * (u ** 3 - 2 * u * u + u));
  const swing = (q) => {
    const u = (q - toeOff) / (1 - toeOff);
    const out = freeAnkle(q).map((v, d) => v + closing((q - toeOff) / JOIN, p0[d], v0[d]) + closing((1 - q) / JOIN, p1[d], -v1[d]));
    // Keep the lowest point of shoe and toes clear of the ground.
    const angle = pitch(q) * DEG;
    const tip = foot.ball + foot.toe * 0.9;
    const sole = Math.min(tip * Math.sin(angle), foot.heel * Math.sin(angle)) - body.ankle * Math.cos(angle);
    const clear = 0.014 * size * Math.sin(Math.PI * clamp(u, 0, 1)) ** 0.8;
    const soft = 0.008 * size;
    out[1] += soft * Math.log1p(Math.exp((clear - sole - out[1]) / soft)) * smoothstep(0, 0.12, u) * smoothstep(1, 0.9, u);
    // The knee is straightened little by little, not at one blow when the leg reaches its full length.
    const [hz, hy] = hipAt(q);
    const from = [hz, height + lift(q) + hy];
    const knee = lerp(STRAIGHT, Math.max(STRAIGHT, 0.8 * curves.knee(q)), smoothstep(1, 0.9, q));
    const longest = Math.sqrt(Math.max(0, spread(knee) - besideAt(q) ** 2));
    const long = Math.hypot(out[0] - from[0], out[1] - from[1]);
    return long > longest ? out.map((v, d) => from[d] + ((v - from[d]) * longest) / long) : out;
  };
  /** Ankle in the plane of progress: [forward, up]; q is that foot's own phase. */
  const ankleAt = (q) => {
    if (q > toeOff) return swing(q);
    const [z, y] = rolling(q);
    return [plant - q * stride + z, y];
  };
  gait.height = height;
  gait.plant = plant;
  gait.lift = lift;

  const reach = [0, 0, 0];
  const pole = [0, 0, 1];
  const rotation = new Float64Array(12);
  /**
   * Pose at a phase.
   * @param {number} phase
   * @param {import('./skeleton.js').Pose} pose
   */
  gait.pose = (phase, pose) => {
    const p = wrap01(phase);
    const w = 2 * Math.PI * p;
    pose.neutral();
    const turn = turnAt(p);
    const drop = dropAt(p);
    const lean = 1.2 + 0.28 * stoop;
    pose.root[0] = shiftAt(p);
    pose.root[1] = height + lift(p);
    pose.root[2] = surge(p);
    pose.set('pelvis', lean + 1.1 * Math.cos(2 * w + 0.6), drop, turn);
    // Trunk: upright over the standing leg, shoulders turning against the hips; the head stays level and looks ahead.
    const shoulders = 4.6 * sway * strength ** 0.6 * Math.cos(w - 0.25);
    pose.set('spine', 0.4 + 0.3 * stoop, -drop * 0.55, (shoulders - turn) * 0.42);
    pose.set('chest', 0.6 + 0.62 * stoop - 0.6 * Math.cos(2 * w), -drop * 0.4 + 0.9 * sway * Math.cos(w - 1.7), (shoulders - turn) * 0.58);
    const up = -(lean + 1 + 0.92 * stoop);
    pose.set('neck', up * 0.45 + 5, -0.2 * sway * Math.cos(w - 1.7), -shoulders * 0.45);
    pose.set('head', up * 0.45 - 4, -0.3 * sway * Math.cos(w - 1.7), -shoulders * 0.5);
    // Arms swing against the legs: forward with the opposite foot, close to the body behind and towards its middle in front.
    // The forearm follows a little later and bends as it comes forward, and the hand trails behind it.
    for (const side of ['l', 'r']) {
      const q = side === 'l' ? w : w + Math.PI;
      const forward = -Math.cos(q - 0.12);
      const later = -Math.cos(q - 0.65);
      pose.set(`clavicle_${side}`, 0, 0, 3 * forward * swinging);
      pose.set(`upperarm_${side}`, 1.5 + 21.5 * swinging * forward - 0.25 * stoop, armOut - 1.2 * swinging * forward, 9 + 3 * swinging * forward);
      pose.set(`forearm_${side}`, 17 + 11 * swinging * (1 + later), 2, 2);
      pose.set(`hand_${side}`, 6 - 5 * swinging * Math.cos(q - 1.3), -2, 0);
      pose.set(`fingers_${side}`, 25 + 4 * later);
      pose.set(`tips_${side}`, 30);
      pose.set(`thumb_${side}`, 16, -5);
    }
    pose.solve();
    // Legs.
    for (const side of ['l', 'r']) {
      const s = side === 'l' ? 1 : -1;
      const q = wrap01(side === 'l' ? p : p + 0.5);
      const [z, y] = ankleAt(q);
      const u = q > toeOff ? (q - toeOff) / (1 - toeOff) : 0;
      const line = (width / 2) * (1 + 0.32 * Math.sin(Math.PI * u) ** 2);
      const out = toeOut * s;
      const so = Math.sin(out * DEG);
      const co = Math.cos(out * DEG);
      reach[0] = s * line;
      reach[1] = y;
      reach[2] = z;
      pole[0] = so * 0.8;
      pole[1] = 0;
      pole[2] = co;
      pose.reach(side, 'leg', reach, pole);
      // Foot: pitch about its own lateral axis, then turned outwards.
      const a = pitch(q) * DEG;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      rotation.set([co, -so * sa, so * ca, 0, 0, ca, sa, 0, -so, -co * sa, co * ca, 0]);
      pose.face(`foot_${side}`, rotation);
      pose.set(`toes_${side}`, toeBend(q));
    }
    return pose.solve();
  };
  return gait;
}
