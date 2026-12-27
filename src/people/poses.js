// Postures of the street: standing, talking, looking about, choosing goods, selling, sitting, squatting, carrying.
//
// Every posture is a function (pose, phase, body language) with period 1 in the phase, built from sums of whole-numbered
// waves, so that a loop closes by itself. Feet that stand on the ground are placed by inverse kinematics and never move.
//
// ORIGIN. All postures share one origin, the place where the person stands: sitting down moves the hips back onto the seat
// behind, not the person. A seat (a step, a ledge, a low wall) is SEAT.height high and its middle SEAT.behind the origin.
//
// The movements are MODELLED from ordinary observation; no motion capture is used. No rites are shown; folded hands are the
// everyday greeting and sign of respect.

import { JOINT } from './skeleton.js';
import { DEG, clamp, lerp, smoothstep, vadd, vcross, vdot, vlen, vlerp, vmad, vnorm, vscale, vsub } from './mathx.js';
import { TROLLEY } from './trolley.js';
import { BROOM_TILT, PAPER, PHONE, STICK_TILT } from './props.js';
import { LOOSE, SIDES, bendTrunk, carry, handOnThigh, hangArm, holdBar, holdFlat, holdHead, layHand, offerHand, placeFoot, signOf } from './limbs.js';

const TAU = 2 * Math.PI;
/** Metres at scale 1. `behind`: from the feet to the sit bones. Verandahs differ in height, so there is a second one. */
export const SEAT = Object.freeze({ height: 0.41, behind: 0.32 });
export const HIGH_SEAT = Object.freeze({ height: 0.52, behind: 0.32 });
/** Where two people who walk hand in hand hold each other: from the grown-up, whose left hand it is, and from the child. */
export const HOLD = Object.freeze({ height: 0.7, ahead: 0.05, out: 0.26, apart: 0.6 });
/** Height of a table or cart that a standing vendor works at, and of the counter in a shop, whose edge is so far before him. */
export const TABLE = 0.86;
const COUNTER = Object.freeze({ height: 0.93, ahead: 0.3 });

/**
 * @typedef {object} Bearing how somebody carries himself
 * @property {number} stoop     degrees the upper trunk is bent
 * @property {boolean} male
 * @property {'plain' | 'bag' | 'strap' | 'load' | 'stick' | 'lead' | 'held' | 'case' | 'phone' | 'cup' | 'paper' | 'offering' | 'broom'} manner
 *   what the arms are busy with
 */

/** Manners in which the right hand is taken. */
const BUSY = new Set(['bag', 'load', 'stick', 'case', 'phone', 'cup', 'paper', 'offering', 'broom']);

/** A soft change between -1 and 1 that rests at both ends: weight on one leg, then on the other. */
const rest = (p, sharp = 2.6) => Math.tanh(sharp * Math.sin(TAU * p)) / Math.tanh(sharp);
const wave = (p, n = 1, shift = 0) => Math.sin(TAU * (n * p + shift));
/** A bump of height 1 around `at`, `wide` periods broad, periodic. */
const bump = (p, at, wide) => {
  const d = Math.abs(((p - at) % 1 + 1.5) % 1 - 0.5);
  return 0.5 + 0.5 * Math.cos(Math.PI * clamp(d / wide, 0, 1));
};

/**
 * Stand on two feet that stay where they are.
 * @param {object} o shift: metres of the hips to the left; sink, fore: metres down and forward; apart: between the feet;
 *   ahead: [left, right] metres; out: toes outwards, of both feet or [left, right]
 */
export function stand(pose, bearing, { shift = 0, sink = 0, fore = 0, forward = 0, side = 0, turn = 0, apart = 0.17, ahead = [0, 0], out = 9, look = 0, nod = 0, tilt = 0, breath = 0 } = {}) {
  const { rig } = pose;
  const { body } = rig;
  const k = rig.stature / 1.65;
  pose.neutral();
  const roll = (shift / 0.03) * 3.6; // the hip above the free leg drops
  const place = (down) => {
    pose.root[0] = shift * k;
    pose.root[1] = rig.legLength - (0.004 + down) * k - sink;
    pose.root[2] = fore * k;
    // The trunk bends back over the leg that carries it, and the shoulders slope the other way.
    bendTrunk(pose, { forward: forward + bearing.stoop + 0.5 * breath, side: side - roll * 1.25, turn, pelvis: 0.28 });
    pose.set('pelvis', forward * 0.28 + bearing.stoop * 0.12, roll, turn * 0.25);
    pose.solve();
  };
  const toes = Array.isArray(out) ? out : [out, out];
  const balls = SIDES.map((s, i) => {
    const a = toes[i] * signOf(s) * DEG;
    return [signOf(s) * (apart / 2) * k + body.ball * Math.sin(a), 0, ahead[i] * k - 0.01 + body.ball * Math.cos(a)];
  });
  let down = 0;
  for (let i = 0; i < 4; i++) {
    place(down);
    const missing = Math.max(...SIDES.map((s, j) => placeFoot(pose, s, balls[j], { out: toes[j], point: false })));
    if (missing < 2e-4) break;
    down += missing / k + 0.0015;
  }
  holdHead(pose, { look, nod, tilt });
  return pose.solve();
}

/** Arms that are not needed for the posture itself. */
function restingArms(pose, bearing, p, { left = true, right = true, sway = 1 } = {}) {
  const { manner } = bearing;
  const k = pose.rig.stature / 1.65;
  const drift = 2 * wave(p, 1, 0.2) * sway;
  // Never both alike: one hangs beside the body, the other is bent more and lies before the thigh.
  if (left && manner !== 'lead' && manner !== 'strap' && manner !== 'offering') hangArm(pose, 'l', { flex: -4 + drift, elbow: 13 + drift, axial: 10 });
  if (right && !BUSY.has(manner) && manner !== 'held') hangArm(pose, 'r', { flex: 5 - drift, elbow: 25 - 2 * drift, axial: 21, out: 6.5, curl: 30 });
  pose.solve();
  if (right || manner !== 'plain') busyArm(pose, bearing, k);
  return pose;
}

/** A point given in the frame of a joint. */
const from = (pose, joint, h) => {
  const at = JOINT[joint] * 12;
  const w = pose.world;
  return [0, 1, 2].map((r) => w[at + r * 4] * h[0] + w[at + r * 4 + 1] * h[1] + w[at + r * 4 + 2] * h[2] + w[at + r * 4 + 3]);
};
const along = (pose, joint, d) => {
  const at = JOINT[joint] * 12;
  const w = pose.world;
  return [0, 1, 2].map((r) => w[at + r * 4] * d[0] + w[at + r * 4 + 1] * d[1] + w[at + r * 4 + 2] * d[2]);
};

/**
 * The arm that a bag, a load, a stick or a child keeps busy.
 * @param {object} [o]
 * @param {number} [o.swing] degrees forward, for walking @param {number[] | null} [o.tip] of a stick
 * @param {boolean} [o.walks] @param {'text' | 'call' | 'photo'} [o.use] of a telephone
 */
export function busyArm(pose, bearing, k = pose.rig.stature / 1.65, { swing = 0, tip = null, walks = false, use = walks ? 'call' : 'text' } = {}) {
  const { body } = pose.rig;
  switch (bearing.manner) {
    case 'bag': {
      hangArm(pose, 'r', { flex: swing, out: 11, elbow: 9, turn: 10 });
      pose.solve();
      const [x, y, z] = pose.positionOf('hand_r');
      carry(pose, 'r', [x - 0.004, y - 0.09 * k, z], [0, -1, 0], [0, 0, 1], { pole: [-0.2, -0.2, -1] });
      break;
    }
    case 'load': {
      // The rim of the basket turns with the head.
      const at = JOINT.head * 12;
      const w = pose.world;
      const h = [-0.193 * k, 0.197 * k, 0.05 * k];
      const rim = [0, 1, 2].map((r) => w[at + r * 4] * h[0] + w[at + r * 4 + 1] * h[1] + w[at + r * 4 + 2] * h[2] + w[at + r * 4 + 3]);
      holdBar(pose, 'r', rim, [0.12, 0, 1], { pole: [-1, 0.1, 0.35], extend: 20, fist: 52 });
      break;
    }
    case 'broom': {
      // Not in use: it hangs beside the leg, just above the ground.
      const [x, , z] = pose.positionOf('upperarm_r');
      const [hand, tip] = [[x - 0.05 * k, 0.75 * k, z + 0.07 * k], 0.17 * k];
      const out = Math.sqrt(stickLength(pose.rig) ** 2 - (hand[1] - tip) ** 2);
      holdBroom(pose, hand, [hand[0] + 0.03 * k, tip, hand[2] + out]);
      break;
    }
    case 'stick': {
      const length = stickLength(pose.rig);
      const foot = tip ?? [-0.235 * k, 0, 0.2 * k];
      const hand = pose.positionOf('upperarm_r');
      const x = hand[0] - 0.055 * k;
      const z = hand[2] + 0.13 * k + swing;
      const reach = Math.hypot(x - foot[0], z - foot[2]);
      const y = foot[1] + Math.sqrt(Math.max(0.01, length * length - reach * reach));
      holdStick(pose, 'r', [x, y, z], foot);
      break;
    }
    case 'strap': {
      // The left hand holds the strap in front of the shoulder (props.js, addShoulderBag).
      const { chest } = body;
      const at = JOINT.chest * 12;
      const w = pose.world;
      const h = [0.112 * k, body.hip + 0.61 * (body.neck[1] - body.hip) - chest[1], 0.093 * k - chest[2]];
      const p = [0, 1, 2].map((r) => w[at + r * 4] * h[0] + w[at + r * 4 + 1] * h[1] + w[at + r * 4 + 2] * h[2] + w[at + r * 4 + 3]);
      holdBar(pose, 'l', p, [0.05, 1, 0.12], { pole: [0.55, -1, -0.25], extend: 8, fist: 62 });
      break;
    }
    case 'lead':
      carry(pose, 'l', [HOLD.out, HOLD.height, HOLD.ahead], [0.22, -1, 0.1], [0, 0.1, 1], { fist: 48 });
      break;
    case 'case': {
      // The grip of the suitcase: beside its owner, or behind him; see things.js.
      const { stands, rolls, height, lean } = TROLLEY;
      const at = walks ? vadd(rolls, [0, height * Math.cos(lean * DEG), height * Math.sin(lean * DEG)]) : vadd(stands, [0, height, 0]);
      if (walks) holdBar(pose, 'r', at, [1, 0, 0.12], { pole: [-0.75, -0.1, -1], extend: -8, fist: 66 });
      else holdBar(pose, 'r', at, [1, 0, 0.1], { pole: [-0.8, -1, -0.7], extend: 14, fist: 62 });
      break;
    }
    case 'phone': {
      if (use === 'call') {
        // The upper end at the ear, the lower one before the cheek, the elbow in front of the ribs.
        const up = [0, 0.62, -0.785];
        const d = PHONE.above + PHONE.half - 0.016;
        const ear = [-0.093 * k, 0.004 * k, -0.006 * k];
        pose.set('clavicle_r', 0, -4, -10);
        pose.solve();
        holdFlat(pose, 'r', from(pose, 'head', [ear[0], ear[1] - up[1] * d, ear[2] - up[2] * d]), along(pose, 'head', [1, 0.06, -0.1]), along(pose, 'head', up), PHONE.turn, { pole: [-0.7, -1, 0.1] });
      } else {
        const photo = use === 'photo';
        const at = photo ? from(pose, 'chest', [-0.05 * k, 0.3 * k, 0.4 * k]) : from(pose, 'chest', [-0.06 * k, 0.04 * k, 0.31 * k]);
        const eyes = from(pose, 'head', [0, 0.03 * k, 0.07 * k]);
        holdFlat(pose, 'r', at, vadd(eyes, at.map((v) => -v)), [photo ? 0.06 : 0.16, 1, photo ? 0.1 : 0.4], PHONE.turn, { pole: [-0.6, -1, -0.2] });
      }
      break;
    }
    case 'cup':
      carry(pose, 'r', from(pose, 'chest', [-0.1 * k, -0.045 * k, 0.29 * k]), [0.5, 0.08, 0.86], [0, 1, 0], { pole: [-0.6, -1, -0.35], fist: 62 });
      break;
    case 'paper': {
      const { half, low, tip } = PAPER;
      const c = from(pose, 'chest', [0, 0.01 * k, 0.39 * k]);
      const tilt = 34 * DEG;
      const down = tilt - tip * DEG;
      for (const s of SIDES) {
        carry(pose, s, vadd(c, [signOf(s) * (half - 0.03), -low * Math.cos(tilt), -low * Math.sin(tilt)]), [0, -Math.sin(down), Math.cos(down)], [0, Math.cos(down), Math.sin(down)], { pole: [signOf(s) * 0.6, -1, -0.5], fist: 98, tips: 26 });
      }
      break;
    }
    case 'offering': {
      // On both palms, before the waist.
      const at = bowlAt(pose);
      for (const s of SIDES) {
        const t = signOf(s);
        layHand(pose, s, vadd(at, [t * 0.046 * k, 0, -0.012 * k]), [-t * 0.4, 0.12, 1], [t * 0.38, -1, 0.05], { pole: [t * 0.6, -1, -0.3], curl: 24 });
      }
      break;
    }
    case 'held':
      offerHand(pose, 'r', [HOLD.out - HOLD.apart, HOLD.height - 0.02, HOLD.ahead - 0.012], [0.5, -0.8, 0.2], { pole: [-0.3, -1, -0.3] });
      break;
    default:
  }
  return pose;
}

/** Where a bowl or basket stands that is carried in both hands: the middle of its base, upright in the frame of the figure. */
export const bowlAt = (pose) => {
  const k = pose.rig.stature / 1.65;
  return from(pose, 'chest', [0, -0.085 * k, 0.335 * k]);
};

export const stickLength = (rig) => 0.525 * rig.stature;
/** Hold the stick of props.js so that its tip is at `foot`. The shaft leaves the fist in front. */
export function holdStick(pose, side, at, foot) {
  const [x, y, z] = [foot[0] - at[0], foot[1] - at[1], foot[2] - at[2] - 0.02];
  // The knuckles point further forward than the shaft.
  const [c, s] = [Math.cos(STICK_TILT * DEG), Math.sin(STICK_TILT * DEG)];
  return carry(pose, side, at, [x, y * c + z * s, z * c - y * s], [0, 0.6, 1], { pole: [signOf(side) * 0.35, -0.2, -1] });
}

/** Hold the broom of props.js in the right hand so that it points from there to `tip`. */
function holdBroom(pose, at, tip) {
  const d = vnorm(vsub(tip, at));
  const across = vnorm(vcross(d, [0, 1, 0]));
  const up = vcross(across, d);
  const [c, s] = [Math.cos(BROOM_TILT * DEG), Math.sin(BROOM_TILT * DEG)];
  return carry(pose, 'r', at, vmad(vscale(d, c), up, -s), vmad(vscale(d, s), up, c), { pole: [-0.5, -0.1, -1] });
}

// --- standing -------------------------------------------------------------------------------------------------

export function idle(pose, p, b) {
  const w = rest(p);
  if (b.manner === 'phone' || b.manner === 'paper') {
    // Reading: the head stays down, the eyes go to and fro.
    stand(pose, b, { shift: 0.036 * w, ahead: [0.02, -0.015], turn: 2 * wave(p, 1, 0.1), look: 3 * wave(p, 2, 0.1) - 3, nod: (b.manner === 'phone' ? 27 : 20) + 2 * wave(p, 1, 0.4), breath: wave(p, 3) });
    return restingArms(pose, b, p, { sway: 0.4 });
  }
  stand(pose, b, { shift: 0.038 * w, ahead: [0.025, -0.02], turn: 3 * wave(p, 1, 0.1), look: 11 * wave(p, 1, 0.55) + 5 * wave(p, 2, 0.1), nod: 3 + 2 * wave(p, 2, 0.4), breath: wave(p, 3) });
  return restingArms(pose, b, p);
}

/** With the telephone at the ear, turning a little to and fro. */
export function call(pose, p, b) {
  const w = rest(p + 0.2);
  stand(pose, b, { shift: 0.036 * w, ahead: [-0.02, 0.03], turn: 7 * wave(p, 1, 0.15), look: 10 + 11 * wave(p, 1, 0.5) + 5 * wave(p, 3), nod: 3 * wave(p, 2, 0.2) + 1.5 * wave(p, 7), tilt: -1, breath: wave(p, 3) });
  hangArm(pose, 'l', { flex: -1, elbow: 16 });
  pose.solve();
  const up = bump(p, 0.55, 0.2);
  if (up > 0.01) speakingArm(pose, 'l', 0.7 * up, wave(p, 6), 0.5);
  pose.solve();
  return busyArm(pose, b, undefined, { use: 'call' });
}

/** Taking a picture with the telephone. */
export function photo(pose, p, b) {
  stand(pose, b, { shift: 0.012 * wave(p), ahead: [0.04, -0.04], forward: -2, turn: 3 * wave(p, 1, 0.2), look: 2 * wave(p, 2), nod: -1 + wave(p, 2, 0.3), breath: wave(p, 3) });
  hangArm(pose, 'l', { flex: -1, elbow: 16 });
  pose.solve();
  return busyArm(pose, b, undefined, { use: 'photo' });
}

/** Drinking from a small glass: twice to the mouth in one round. */
export function sip(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const up = Math.max(bump(p, 0.27, 0.13), bump(p, 0.72, 0.12));
  stand(pose, b, { shift: 0.022 * rest(p + 0.4), ahead: [0.025, -0.02], turn: 3 * wave(p, 1, 0.3), look: (1 - up) * (14 * wave(p, 1, 0.1) + 5 * wave(p, 3)), nod: 3 - 9 * up, breath: wave(p, 3) });
  restingArms(pose, b, p);
  if (up < 0.004) return pose;
  const low = from(pose, 'chest', [-0.1 * k, -0.045 * k, 0.29 * k]);
  const high = from(pose, 'head', [-0.012 * k, -0.086 * k, 0.141 * k]);
  const t = smoothstep(0, 1, up);
  const at = [0, 1, 2].map((i) => lerp(low[i], high[i], t));
  at[2] += 0.05 * k * Math.sin(Math.PI * t);
  const tip = smoothstep(0.75, 1, up) * 0.55;
  carry(pose, 'r', at, [lerp(0.5, 0.86, t), 0.08 + 0.32 * t, lerp(0.86, 0.34, t)], [0, 1, -tip], { pole: [-1, -0.72, 0], fist: 62 });
  return pose;
}

/** Metres from the middle of a man to the shirt over the small of his back. */
const BACK = 0.128;
/** Hands together: men behind the back, women in front. */
export function idleHands(pose, p, b) {
  const w = rest(p + 0.3, 2);
  const k = pose.rig.stature / 1.65;
  stand(pose, b, { shift: -0.034 * w, ahead: [-0.02, 0.015], apart: 0.16, turn: -3 * wave(p), look: -9 * wave(p, 1, 0.2) + 6 * wave(p, 2, 0.6), nod: 4 + 2 * wave(p, 2), breath: wave(p, 3, 0.2) });
  const [cx, cy, cz] = pose.positionOf('spine');
  if (b.male) {
    // The back of the left hand lies on the small of the back, the right one lies in its palm.
    const at = from(pose, 'pelvis', [0, 0.115 * k, -BACK * k]);
    layHand(pose, 'l', vadd(at, [-0.015 * k, 0.012 * k, -0.026 * k]), [-1, -0.62, 0], [0, 0, 1], { pole: [1, -0.15, -0.4], curl: 30 });
    layHand(pose, 'r', vadd(at, [0.012 * k, -0.012 * k, -0.052 * k]), [1, -0.62, 0], [0, 0, 1], { pole: [-1, -0.15, -0.4], curl: 38 });
  } else {
    const at = [cx, cy - 0.055 * k, cz + 0.19 * k];
    layHand(pose, 'l', vadd(at, [0.018 * k, 0, 0]), [-1, -0.35, 0.18], [0, 0.1, 1], { pole: [1, -0.75, -0.5], curl: 30 });
    layHand(pose, 'r', vadd(at, [-0.018 * k, 0.012 * k, 0.03 * k]), [1, -0.35, 0.12], [0, 0.1, 1], { pole: [-1, -0.75, -0.5], curl: 34 });
  }
  return pose;
}

// Ways to stand of those who wait or listen. One leg carries, the hip above the other one drops, that knee is bent and its foot
// a little ahead.

/** Weight on the left leg (1) or the right one (-1). */
const onLeg = (s, p) => ({ shift: s * (0.041 + 0.005 * wave(p, 1, 0.3)), apart: 0.2, ahead: s > 0 ? [-0.03, 0.055] : [0.055, -0.03], out: s > 0 ? [8, 19] : [19, 8] });
/** An arm that hangs, never quite straight. */
const hangs = (pose, side, p, elbow = 24) => hangArm(pose, side, { flex: 3 - 2 * wave(p, 1, 0.2), elbow: elbow - 2 * wave(p, 1, 0.2), axial: 20, out: 7, curl: 30 });
/** A hand on the hip bone, fingers in front. */
function handOnHip(pose, side) {
  const s = signOf(side);
  const k = pose.rig.stature / 1.65;
  layHand(pose, side, from(pose, 'pelvis', [s * 0.158 * k, 0.108 * k, 0.018 * k]), [s * 0.05, -0.5, 1], [s, 0.12, 0.25], { pole: [s, 0.02, -0.55], curl: 26 });
}

/** One hand on the hip, the free one, or, if a man has both free, both. */
export function hips(pose, p, b) {
  const { manner } = b;
  stand(pose, b, { ...onLeg(manner === 'bag' ? -1 : 1, p), turn: 4 + 2 * wave(p), look: 10 * wave(p, 1, 0.1) + 5 * wave(p, 2, 0.35), nod: 2 + 2 * wave(p, 2), breath: wave(p, 3) });
  if (!b.male) hangs(pose, 'l', p);
  pose.solve();
  for (const s of manner === 'bag' ? ['l'] : manner !== 'plain' || !b.male ? ['r'] : SIDES) handOnHip(pose, s);
  return manner === 'plain' ? pose : busyArm(pose, b);
}

/** Arms folded, the right one in front. */
export function folded(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  stand(pose, b, { ...onLeg(-1, p), forward: -1, turn: -3 + 2 * wave(p), look: 9 * wave(p, 1, 0.5) + 6 * wave(p, 2, 0.1), nod: 3 + 2 * wave(p, 2, 0.4), breath: wave(p, 3) });
  const out = b.male ? 0 : 0.012 * k;
  layHand(pose, 'l', from(pose, 'chest', [-0.118 * k, -0.03 * k, 0.13 * k + out]), [-1, 0.22, -0.5], [-0.35, 0, 1], { pole: [0.75, -1, 0.1], curl: 20 });
  layHand(pose, 'r', from(pose, 'chest', [0.128 * k, 0.0, 0.158 * k + out]), [1, 0.3, -0.62], [0.42, 0, 1], { pole: [-0.75, -1, 0.1], curl: 26 });
  return pose;
}

/** Thinking it over: a hand at the chin, its elbow in the other hand. */
export function chin(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  stand(pose, b, { ...onLeg(1, p), forward: 1, turn: -2 + 2 * wave(p), look: 8 * wave(p, 1, 0.2) + 4 * wave(p, 2, 0.6), nod: 6 + 2 * wave(p, 2, 0.3), tilt: -3, breath: wave(p, 3) });
  carry(pose, 'r', from(pose, 'head', [-0.014 * k, -0.1 * k, 0.096 * k]), [0.5, 0.8, -0.1], [-0.6, 0.35, -0.6], { pole: [-0.25, -1, 0.3], fist: 62 });
  const elbow = pose.positionOf('forearm_r');
  layHand(pose, 'l', vadd(elbow, [0.05 * k, -0.032 * k, 0.018 * k]), [-1, 0.1, 0.1], [-0.15, -1, -0.2], { pole: [0.8, -1, -0.2], curl: 30 });
  return pose;
}

/** The hands one in the other, low in front. */
export function clasped(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  stand(pose, b, { ...onLeg(-1, p), turn: 2 * wave(p, 1, 0.4), look: -8 * wave(p, 1, 0.15) + 5 * wave(p, 2, 0.5), nod: 4 + 2 * wave(p, 2), breath: wave(p, 3) });
  const at = from(pose, 'pelvis', [0, 0.035 * k, 0.155 * k]);
  layHand(pose, 'l', vadd(at, [0.012 * k, 0, 0]), [-1, -0.95, 0.1], [0, 0.1, 1], { pole: [1, -0.6, -0.45], curl: 32 });
  layHand(pose, 'r', vadd(at, [-0.014 * k, 0.014 * k, 0.03 * k]), [1, -0.95, 0.1], [0, 0.1, 1], { pole: [-1, -0.6, -0.45], curl: 36 });
  return pose;
}

/** Turned to whoever stands on the left, or on the right: listening, with a nod now and then. */
const aside = (s) => (pose, p, b) => {
  const nods = bump(p, 0.35, 0.07) + bump(p, 0.47, 0.06) + bump(p, 0.86, 0.07);
  stand(pose, b, { ...onLeg(s, p), turn: s * (8 + 2 * wave(p)), look: s * (30 + 4 * wave(p, 2, 0.2)), nod: 3 + 8 * nods, tilt: -s * 2, breath: wave(p, 3) });
  const near = s > 0 ? 'l' : 'r';
  const far = s > 0 ? 'r' : 'l';
  if (b.manner !== 'plain') return restingArms(pose, b, p);
  hangs(pose, near, p, 26);
  pose.solve();
  if (s > 0) handOnHip(pose, far);
  else {
    // The far hand holds the arm that hangs above the wrist.
    const k = pose.rig.stature / 1.65;
    hangArm(pose, near, { flex: 12, elbow: 48, axial: 34, out: 5, curl: 34 });
    pose.solve();
    const w = pose.positionOf(`hand_${near}`);
    const e = pose.positionOf(`forearm_${near}`);
    layHand(pose, far, vadd(vlerp(w, e, 0.16), [0.01 * k, 0.012 * k, 0.034 * k]), [-1, -0.3, 0.05], [0.1, 0.35, 1], { pole: [0.9, -0.8, -0.35], curl: 44 });
  }
  return pose;
};
export const asideLeft = aside(1);
export const asideRight = aside(-1);

/** Showing the others something: the arm goes up, stays for a while and comes down again. */
export function point(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const up = smoothstep(0, 1, clamp(1.9 * bump(p, 0.38, 0.34), 0, 1));
  stand(pose, b, { ...onLeg(1, p), turn: -8 * up + 2 * wave(p), look: (1 - up) * 26 * wave(p, 1, 0.85) - 10 * up, nod: 2 - 4 * up, breath: wave(p, 3) });
  hangs(pose, 'l', p, 30);
  hangs(pose, 'r', p, 24);
  pose.solve();
  if (up < 0.01) return pose;
  const h = pose.positionOf('hand_r');
  const goal = from(pose, 'chest', [-0.25 * k, (0.17 + 0.014 * wave(p, 4)) * k, 0.6 * k]);
  // With the open hand, the thumb on top.
  offerHand(pose, 'r', [lerp(h[0], goal[0], up), lerp(h[1] - 0.06, goal[1], up), lerp(h[2], goal[2], up) + 0.1 * k * Math.sin(Math.PI * up)], [1, lerp(0, 0.35, up), 0], { pole: [-0.5, -1, -0.2], fist: lerp(40, 14, up) });
  return pose.solve();
}

/** Folded hands before the breast, once in a while raised to the bowed forehead. */
export function namaste(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const bow = smoothstep(0, 1, bump(p, 0.45, 0.24));
  stand(pose, b, { shift: 0.006 * wave(p), ahead: [0.012, -0.012], apart: 0.13, forward: 1 + 6 * bow, nod: 6 + 13 * bow, look: 2 * wave(p, 2) * (1 - bow), breath: wave(p, 3) });
  const at = from(pose, 'chest', [0, lerp(0.082, 0.235, bow) * k, lerp(0.2, 0.262, bow) * k]);
  for (const s of SIDES) {
    const t = signOf(s);
    layHand(pose, s, vadd(at, [t * 0.002, 0, 0]), [0, 1, lerp(0.35, 0.18, bow)], [t, 0, 0], { pole: [t * 0.85, -1, -0.15], curl: 3 });
    pose.set(`tips_${s}`, 2);
    pose.set(`thumb_${s}`, 2, -8);
  }
  return pose.solve();
}

/** A speaking arm: `up` 0 hanging .. 1 in front of the chest; `beat` adds small strokes. */
function speakingArm(pose, side, up, beat, open = 0.5) {
  hangArm(pose, side, {
    flex: lerp(-2, 24, up) + 5 * beat * up, out: lerp(LOOSE.out, 17, up), axial: lerp(LOOSE.axial, 24, up), elbow: lerp(LOOSE.elbow, 84, up) - 14 * beat * up,
    turn: lerp(LOOSE.turn, lerp(20, -52, open), up), wrist: lerp(LOOSE.wrist, -8, up) + 9 * beat * up, curl: lerp(LOOSE.curl, 10 - 14 * open, up),
  });
}

export function talk(pose, p, b) {
  const w = rest(p + 0.1);
  // Two sentences with a pause in between.
  const up = Math.max(bump(p, 0.24, 0.26), 0.85 * bump(p, 0.68, 0.2));
  const beat = wave(p, 7) * 0.7 + 0.3 * wave(p, 11, 0.2);
  stand(pose, b, { shift: 0.034 * w, ahead: [0.03, -0.02], turn: 5 * wave(p, 1, 0.35), look: 7 * wave(p, 2, 0.15), nod: 3 + 3.5 * wave(p, 7, 0.12) * up, tilt: 3 * wave(p, 1, 0.6), breath: wave(p, 3) });
  restingArms(pose, b, p);
  const free = BUSY.has(b.manner) ? 'l' : 'r';
  speakingArm(pose, free, up, beat, 0.4 + 0.5 * bump(p, 0.68, 0.2));
  pose.solve();
  if (b.manner !== 'plain') busyArm(pose, b);
  return pose;
}

export function talkBoth(pose, p, b) {
  const w = rest(p + 0.6);
  const l = Math.max(0.9 * bump(p, 0.42, 0.2), 0.7 * bump(p, 0.86, 0.12));
  const r = Math.max(bump(p, 0.38, 0.23), 0.6 * bump(p, 0.02, 0.12));
  const beat = wave(p, 8, 0.2) * 0.75 + 0.25 * wave(p, 13);
  stand(pose, b, { shift: 0.032 * w, ahead: [-0.02, 0.03], turn: -5 * wave(p, 1, 0.1), look: -8 * wave(p, 1, 0.3), nod: 4 + 3 * wave(p, 8, 0.3) * r, tilt: -3 * wave(p, 1, 0.2), breath: wave(p, 3, 0.4) });
  speakingArm(pose, 'l', l, beat, 0.75);
  speakingArm(pose, 'r', r, beat, 0.7);
  return pose.solve();
}

export function lookAbout(pose, p, b) {
  // Left, back to the middle, right; the eyes rest on what they find.
  const gaze = 52 * bump(p, 0.22, 0.2) - 46 * bump(p, 0.66, 0.22);
  stand(pose, b, { shift: 0.036 * rest(p + 0.05), ahead: [0.015, -0.03], turn: 0.24 * gaze, look: gaze, nod: -2 + 5 * wave(p, 2, 0.3), breath: wave(p, 3) });
  return restingArms(pose, b, p);
}

/** Bent over goods, choosing: the right hand (or the free one) goes from one thing to the next. */
export function browse(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const side = BUSY.has(b.manner) ? 'l' : 'r';
  const s = signOf(side);
  const reach = Math.max(bump(p, 0.3, 0.2), bump(p, 0.62, 0.16));
  stand(pose, b, { shift: s * -0.014, fore: 0.012, forward: 10 + 8 * reach, turn: -s * 6 * reach, ahead: [0.02, -0.02], look: -s * 6 + 9 * wave(p, 1, 0.1), nod: 24 - 5 * wave(p, 2), breath: wave(p, 3) });
  restingArms(pose, b, p);
  const [x, y, z] = pose.positionOf(`hand_${side}`);
  const goods = [s * -lerp(0.1, -0.12, smoothstep(0.36, 0.56, p)) * k, 0.84 * k, 0.42 * k];
  const at = [lerp(x, goods[0], reach), lerp(y - 0.07, goods[1] + 0.05 * wave(p, 9) * reach * 0.2, reach) + 0.05 * Math.sin(Math.PI * reach), lerp(z, goods[2], reach)];
  if (reach > 0.02) {
    layHand(pose, side, at, [-s * 0.15, lerp(-1, -0.25, reach), lerp(0.1, 1, reach)], [s * lerp(1, 0, reach), lerp(0.1, 1, reach), 0], { pole: [s * 0.7, -0.5, -0.6], curl: 24 });
  }
  return pose;
}

/** Selling from a table or cart in front: puts things in order, looks up. */
export function vendStanding(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const up = bump(p, 0.85, 0.16);
  stand(pose, b, { shift: 0.02 * rest(p), forward: 11 - 8 * up, turn: 7 * wave(p, 1, 0.4), ahead: [0.03, -0.02], look: 20 * up * wave(p, 1, 0.55) + 5 * wave(p, 2), nod: 24 * (1 - up) + 2, breath: wave(p, 3) });
  for (const side of SIDES) {
    const s = signOf(side);
    const q = side === 'l' ? p : p + 0.5;
    const lift = Math.max(0, wave(q, 4)) ** 2 * (1 - up);
    const at = [s * (0.12 + 0.07 * wave(q, 2, 0.1)) * k, TABLE + 0.02 + 0.07 * lift, (0.36 + 0.06 * wave(q, 2, 0.35)) * k];
    layHand(pose, side, at, [-s * 0.18, -0.15, 1], [0, 1, 0], { pole: [s * 0.9, -0.5, -0.4], curl: 26 });
  }
  return pose;
}

/** Behind the counter of a shop, a hand on its edge, looking out; now and then something is put in its place. */
export function counter(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const busy = bump(p, 0.74, 0.18);
  stand(pose, b, { shift: 0.034 + 0.008 * wave(p), forward: 5 + 5 * busy, turn: -7 + 4 * wave(p, 1, 0.3), apart: 0.19, ahead: [-0.02, 0.03], out: 13, look: (1 - busy) * (24 * wave(p, 1, 0.1) + 7 * wave(p, 2, 0.4)), nod: 2 + 20 * busy, tilt: 2 * wave(p, 1, 0.6), breath: wave(p, 3) });
  hangArm(pose, 'r', { flex: 4, elbow: 28, axial: 22, out: 7, curl: 30 });
  pose.solve();
  const y = COUNTER.height;
  layHand(pose, 'l', [0.2 * k, y, COUNTER.ahead + 0.05], [-0.35, 0, 1], [0, 1, 0], { pole: [1, -0.35, -0.6], curl: 10 });
  if (busy > 0.01) {
    const [hx, hy, hz] = pose.positionOf('hand_r');
    const goods = [(-0.16 + 0.1 * wave(p, 3)) * k, y + 0.05 + 0.04 * wave(p, 5), COUNTER.ahead + 0.1];
    layHand(pose, 'r', [lerp(hx, goods[0], busy), lerp(hy - 0.07, goods[1], busy) + 0.04 * Math.sin(Math.PI * busy), lerp(hz, goods[2], busy)], [0.15, lerp(-1, -0.1, busy), lerp(0.1, 1, busy)], [-(1 - busy), 0.05 + busy, 0], { pole: [-0.8, -0.5, -0.6], curl: 26 });
  }
  return pose;
}

// --- sitting --------------------------------------------------------------------------------------------------

const HIP_OVER_SEAT = 0.092;

/** Hips on a surface behind the feet. */
function sit(pose, bearing, { height, behind, forward = 4, side = 0, turn = 0, round = 9, balls, out = 10, knees = 0.25, look = 0, nod = 0, tilt = 0, breath = 0 }) {
  const k = pose.rig.stature / 1.65;
  pose.neutral();
  pose.root[0] = 0;
  pose.root[1] = height + HIP_OVER_SEAT * k;
  pose.root[2] = -behind;
  bendTrunk(pose, { forward: forward + bearing.stoop * 0.7 + 0.5 * breath, side, turn, pelvis: 0.5, round });
  pose.solve();
  for (const [j, s] of SIDES.entries()) placeFoot(pose, s, balls[j], { out, pole: [signOf(s) * knees, 0.7, 1] });
  holdHead(pose, { look, nod, tilt });
  return pose.solve();
}

const onStep = (rig, wide = 0.2, ahead = [0, 0]) => {
  const k = rig.stature / 1.65;
  return SIDES.map((s, i) => [signOf(s) * (wide / 2) * k + 0.02 * signOf(s), 0, rig.body.ball - 0.01 + ahead[i] * k]);
};

/** On a step or ledge: men with the forearms on the thighs, women with the hands on them. */
export function sitStep(pose, p, b, seat = SEAT) {
  if (b.manner === 'paper' || b.manner === 'cup') {
    const reads = b.manner === 'paper';
    sit(pose, b, { height: seat.height, behind: seat.behind, forward: 2 + wave(p), turn: 2 * wave(p, 1, 0.3), balls: onStep(pose.rig, 0.22, [0.05, -0.02]), knees: 0.3, look: reads ? 4 * wave(p, 2) : 20 * rest(p + 0.2, 1.6), nod: reads ? 20 + 2 * wave(p, 1, 0.6) : 4, breath: wave(p, 3) });
    if (!reads) handOnThigh(pose, 'l', { t: 0.7, inward: 30 });
    return busyArm(pose, b);
  }
  const lean = b.male ? 13 : 3;
  sit(pose, b, { height: seat.height, behind: seat.behind, forward: lean + 2 * wave(p), turn: 4 * wave(p, 1, 0.3), balls: onStep(pose.rig, b.male ? 0.24 : 0.15, [0.03, -0.03]), knees: b.male ? 0.35 : 0.1, look: 22 * rest(p + 0.2, 1.6), nod: 4 + 3 * wave(p, 2), breath: wave(p, 3) });
  return sittingHands(pose, b);
}

function sittingHands(pose, b, sides = SIDES) {
  const k = pose.rig.stature / 1.65;
  if (b.manner === 'stick') {
    // Both hands on the crook of the stick, which stands between the feet.
    const length = stickLength(pose.rig);
    const foot = [-0.02, 0, 0.46 * k];
    const a = 36 * DEG; // the stick leans towards the sitter
    const top = [-0.02, length * Math.cos(a) - 0.004, foot[2] - length * Math.sin(a)];
    holdStick(pose, 'r', top, foot);
    layHand(pose, 'l', vadd(top, [0.012, 0.05 * k, 0.012]), [-0.7, -0.2, 0.7], [0.1, 1, 0.2], { pole: [0.8, -0.8, -0.3], curl: 44 });
    return pose;
  }
  for (const s of sides) {
    if (b.male) {
      // Elbows on the thighs, hands loose between the knees.
      const knee = pose.positionOf(`shin_${s}`);
      layHand(pose, s, [knee[0] - signOf(s) * 0.075 * k, knee[1] + 0.045 * k, knee[2] + 0.05 * k], [-signOf(s) * 0.55, -0.5, 0.7], [-signOf(s) * 0.5, 0.8, 0.2], { pole: [signOf(s) * 0.7, -0.75, -0.6], curl: 30 });
    } else handOnThigh(pose, s, { t: 0.72, inward: 34 });
  }
  return pose;
}

export function sitTalk(pose, p, b) {
  const up = Math.max(bump(p, 0.3, 0.24), 0.8 * bump(p, 0.74, 0.16));
  const beat = wave(p, 7) * 0.7 + 0.3 * wave(p, 11, 0.2);
  sit(pose, b, { height: SEAT.height, behind: SEAT.behind, forward: b.male ? 8 : 3, turn: 10 + 4 * wave(p), balls: onStep(pose.rig, b.male ? 0.22 : 0.15, [-0.02, 0.04]), knees: b.male ? 0.3 : 0.1, look: 34 + 8 * wave(p, 2, 0.1), nod: 3 + 3 * wave(p, 7, 0.1) * up, breath: wave(p, 3) });
  const free = b.manner === 'stick' ? 'l' : 'r';
  sittingHands(pose, b);
  if (up > 0.01) {
    // From the thigh into the air and back.
    const q = pose.q.slice();
    speakingArm(pose, free, 0.95, beat, 0.7);
    const raised = pose.q.slice();
    // The forearm by its angles: a straight mix of two turns would bend the elbow sideways.
    const [low, high] = [q, raised].map((v) => {
      pose.q.set(v);
      return pose.anglesOf(`forearm_${free}`, [0, 0, 0]);
    });
    pose.set(`forearm_${free}`, lerp(low[0], high[0], up), lerp(low[1], high[1], up), lerp(low[2], high[2], up));
    for (const j of ['clavicle', 'upperarm', 'hand', 'fingers', 'tips', 'thumb']) {
      const o = JOINT[`${j}_${free}`] * 4;
      let dot = 0;
      for (let i = 0; i < 4; i++) dot += q[o + i] * raised[o + i];
      let l = 0;
      for (let i = 0; i < 4; i++) l += (pose.q[o + i] = q[o + i] * (1 - up) + raised[o + i] * up * Math.sign(dot || 1)) ** 2;
      for (let i = 0; i < 4; i++) pose.q[o + i] /= Math.sqrt(l);
    }
    pose.solve();
  }
  return pose;
}

/** Cross-legged on the ground, on a mat or on a low platform. */
function crossLegged(pose, b, { forward = 8, turn = 0, side = 0, look = 0, nod = 0, breath = 0 }) {
  const { rig } = pose;
  const k = rig.stature / 1.65;
  pose.neutral();
  pose.root[0] = 0;
  pose.root[1] = 0.1 * k;
  pose.root[2] = -0.16 * k;
  bendTrunk(pose, { forward: forward + b.stoop * 0.7 + 0.5 * breath, side, turn, pelvis: 0.45, round: 14 });
  pose.solve();
  for (const s of SIDES) {
    const t = signOf(s);
    // Shins crossed in front, the left one nearer.
    pose.reach(s, 'leg', [t * -0.075 * k, (s === 'l' ? 0.052 : 0.062) * k, (s === 'l' ? 0.12 : 0.19) * k], [t, 0.42, 0.25]);
    pose.set(`foot_${s}`, -26, 6, -8);
    pose.set(`toes_${s}`, 4);
  }
  holdHead(pose, { look, nod });
  return pose.solve();
}

export function sitGround(pose, p, b) {
  crossLegged(pose, b, { forward: 9 + 2 * wave(p), turn: 4 * wave(p, 1, 0.3), look: 24 * rest(p + 0.15, 1.5), nod: 5 + 3 * wave(p, 2), breath: wave(p, 3) });
  if (b.manner === 'stick') return restingArms(pose, { ...b, manner: 'plain' }, p);
  for (const s of SIDES) handOnThigh(pose, s, { t: 0.78, inward: 30, curl: 28 });
  return pose;
}

/** Selling from a mat: hands among the goods in front, then a look at the passers-by. */
export function vendGround(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const up = Math.max(bump(p, 0.8, 0.18), 0);
  crossLegged(pose, b, { forward: 20 - 12 * up, turn: 8 * wave(p, 1, 0.2), look: 26 * up * wave(p, 1, 0.6), nod: 18 * (1 - up) + 1, breath: wave(p, 3) });
  for (const side of SIDES) {
    const s = signOf(side);
    if (side === 'l' && up > 0.5) {
      handOnThigh(pose, 'l', { t: 0.78, inward: 30, curl: 28 });
      continue;
    }
    const q = side === 'l' ? p : p + 0.5;
    const knee = pose.positionOf(`shin_${side}`);
    const work = [s * (0.13 + 0.06 * wave(q, 2)) * k, (0.14 + 0.06 * Math.max(0, wave(q, 4)) ** 2) * k, (0.36 + 0.05 * wave(q, 2, 0.3)) * k];
    const idleAt = [knee[0] - s * 0.05 * k, knee[1] + 0.075 * k, knee[2] + 0.01];
    const t = side === 'l' ? smoothstep(0, 0.5, up) : up;
    const at = [0, 1, 2].map((i) => lerp(work[i], idleAt[i], t));
    layHand(pose, side, at, [-s * 0.12, -0.25, 1], [0, 1, 0], { pole: [s * 0.85, -0.45, -0.5], curl: 26 });
  }
  return pose;
}

/**
 * Sweeping before the door with a short broom, bent forward, the left hand on the thigh: three strokes in a loop, from the right to
 * the left along the ground and back through the air.
 */
export function sweep(pose, p, b) {
  const k = pose.rig.stature / 1.65;
  const q = (p * 3) % 1;
  const turnAt = 0.46;
  const on = q < turnAt;
  const t = on ? smoothstep(0, 1, q / turnAt) : 1 - smoothstep(0, 1, (q - turnAt) / (1 - turnAt));
  const lift = on ? 0 : 0.055 * Math.sin((Math.PI * (q - turnAt)) / (1 - turnAt));
  stand(pose, b, { sink: 0.045 * k, fore: -0.15, forward: 46 - b.stoop, turn: lerp(-9, 8, t), apart: 0.24, ahead: [0.13, -0.1], out: [8, 22], look: lerp(-8, 10, t), nod: 14, breath: wave(p, 3) });
  handOnThigh(pose, 'l', { t: 0.7, inward: 24, curl: 26 });
  const length = stickLength(pose.rig);
  const hand = [lerp(-0.2, 0, t) * k, 0.55 * k, 0.33 * k];
  const x = lerp(-0.5, 0.26, t) * k;
  const out = Math.sqrt(Math.max(0.01, length * length - (hand[1] - lift) ** 2 - (x - hand[0]) ** 2));
  holdBroom(pose, hand, [x, lift, hand[2] + out]);
  return pose;
}

/** On the heels, soles flat, forearms on the knees. */
export function squat(pose, p, b) {
  const { rig } = pose;
  const k = rig.stature / 1.65;
  pose.neutral();
  pose.root[0] = 0.004 * wave(p);
  pose.root[1] = 0.212 * k;
  pose.root[2] = -0.165 * k;
  bendTrunk(pose, { forward: 38 + b.stoop * 0.4 + 1.5 * wave(p, 3) * 0.3, turn: 4 * wave(p, 1, 0.2), pelvis: 0.55, round: 16 });
  pose.solve();
  for (const s of SIDES) placeFoot(pose, s, [signOf(s) * 0.135 * k, 0, rig.body.ball - 0.02], { out: 20, pole: [signOf(s) * 0.5, 0.7, 0.8], point: false });
  holdHead(pose, { look: 26 * rest(p + 0.1, 1.5), nod: 2 + 4 * wave(p, 2) });
  pose.solve();
  for (const s of SIDES) {
    const knee = pose.positionOf(`shin_${s}`);
    layHand(pose, s, [knee[0] - signOf(s) * 0.11 * k, knee[1] - 0.05 * k, knee[2] + 0.13 * k], [-signOf(s) * 0.5, -0.75, 0.5], [-signOf(s) * 0.5, 0.5, 0.6], { pole: [signOf(s) * 0.9, -0.2, -0.3], curl: 30 });
  }
  return pose;
}

/** Which way a knee points, seen from the line between hip and ankle, and by how many degrees the foot is turned out. */
function legOf(pose, side) {
  const [hip, knee, ankle] = ['thigh', 'shin', 'foot'].map((j) => pose.positionOf(`${j}_${side}`));
  const along = vnorm(vsub(ankle, hip));
  const off = vsub(knee, hip);
  const pole = vmad(off, along, -vdot(off, along));
  const m = JOINT[`foot_${side}`] * 12;
  return { pole: vlen(pole) > 0.003 ? vnorm(pole) : [signOf(side) * 0.1, 0, 1], out: (signOf(side) * Math.atan2(pose.world[m + 2], pose.world[m + 10])) / DEG };
}

/**
 * From one posture to another, feet kept on the ground.
 * @param {import('./skeleton.js').Pose} from @param {import('./skeleton.js').Pose} to both solved
 * @param {number} t 0..1
 * @param {{lean?: number}} [o] degrees the trunk bends forward on the way, to keep the balance
 */
export function between(pose, from, to, t, { lean = 26 } = {}) {
  const s = smoothstep(0, 1, t);
  const contact = (q, side) => {
    const m = JOINT[`foot_${side}`] * 12;
    const { body } = q.rig;
    return [0, 1, 2].map((r) => q.world[m + r * 4 + 3] - q.world[m + r * 4 + 1] * body.ankle + q.world[m + r * 4 + 2] * body.ball);
  };
  pose.copy(from).mix(to, s);
  // Knees bend before the hips go back.
  pose.root[2] = lerp(from.root[2], to.root[2], smoothstep(0.05, 0.85, t));
  const bend = lean * Math.sin(Math.PI * t) ** 1.2;
  const [f, side, axial] = pose.anglesOf('pelvis');
  pose.set('pelvis', f + bend * 0.75, side, axial);
  const c = pose.anglesOf('chest');
  pose.set('chest', c[0] + bend * 0.25, c[1], c[2]);
  pose.solve();
  for (const s1 of SIDES) {
    const a = contact(from, s1);
    const b = contact(to, s1);
    if (Math.abs(a[1]) > 0.02 || Math.abs(b[1]) > 0.02) continue; // legs that end crossed are simply blended
    const step = Math.hypot(a[0] - b[0], a[2] - b[2]);
    const at = [lerp(a[0], b[0], s), 0.12 * step * Math.sin(Math.PI * s), lerp(a[2], b[2], s)];
    const [first, last] = [legOf(from, s1), legOf(to, s1)];
    placeFoot(pose, s1, at, { out: lerp(first.out, last.out, s), pole: vlerp(first.pole, last.pole, s) });
  }
  return pose.solve();
}
