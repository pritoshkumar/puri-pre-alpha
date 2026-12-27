// Putting hands and feet where they belong: on handlebars, pedals, floors, knees. Shared by riding (ride.js) and by the
// postures of the street (poses.js). All points are in the frame of the character, metres; angles in degrees.

import { JOINT, LIMITS } from './skeleton.js';
import { DEG, clamp, matrixOf, vadd, vcross, vdot, vlen, vlerp, vmad, vnorm, vscale, vsub } from './mathx.js';
import { gripPoint } from './props.js';

export const SIDES = Object.freeze(['l', 'r']);
export const signOf = (side) => (side === 'l' ? 1 : -1);

const column = (pose, joint, c) => {
  const at = JOINT[joint] * 12;
  return [pose.world[at + c], pose.world[at + 4 + c], pose.world[at + 8 + c]];
};
export const axisOf = column;

/** Hand joint frame from the direction of the metacarpals and that of the thumb side. */
function handFrame(fingers, thumb) {
  const y = vscale(vnorm(fingers), -1);
  const z = vnorm(vmad(thumb, y, -vdot(thumb, y)));
  return matrixOf(vcross(y, z), y, z, [0, 0, 0]);
}

const turned = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]];

/** Degrees between forearm and bar, away from the right angle, up to which the fist stays square to the bar. */
const SLANT = 30;

/**
 * Take hold of a bar.
 * @param {import('./skeleton.js').Pose} pose solved down to the shoulders
 * @param {'l' | 'r'} side
 * @param {number[]} at    middle of the grip
 * @param {number[]} bar   direction of the bar towards the thumb
 * @param {{pole?: number[], extend?: number, fist?: number}} [o] pole: where the elbow points; extend: how far the back of the
 *   hand is bent up; fist: bend of the fingers. Where the wrist would have to bend sideways too far, the hand takes the bar
 *   at a slant, as one does with a handlebar that is turned.
 * @returns {number} metres that the arm is too short
 */
export function holdBar(pose, side, at, bar, { pole = [signOf(side) * 0.5, -0.85, -0.2], extend = 12, fist = 74 } = {}) {
  const along0 = vnorm(bar);
  let thumb = along0;
  const grip = gripPoint(pose.rig.body, side);
  const shoulder = pose.positionOf(`upperarm_${side}`);
  let along = vsub(at, shoulder);
  let missing = 0;
  let frame = null;
  for (let i = 0; i < 4; i++) {
    // The metacarpals continue the forearm as far as the bar allows, bent up a little at the wrist.
    const straight = vmad(along, along0, -vdot(along, along0));
    const across = vlen(straight) < 1e-6 ? [0, -0.4, 1] : vnorm(straight);
    const bent = Math.asin(clamp(vdot(vnorm(along), along0), -1, 1));
    const slant = Math.sign(bent) * Math.max(0, Math.abs(bent) - SLANT * DEG);
    thumb = vsub(vscale(along0, Math.cos(slant)), vscale(across, Math.sin(slant)));
    const f = vnorm(vmad(along, thumb, -vdot(along, thumb)));
    const palm = vcross(thumb, f).map((v) => v * -signOf(side)); // out of the palm
    const c = Math.cos(extend * DEG);
    const s = Math.sin(extend * DEG);
    frame = handFrame(vsub(vscale(f, c), vscale(palm, s)), thumb);
    missing = pose.reach(side, 'arm', vsub(at, turned(frame, grip)), pole);
    along = vscale(column(pose, `forearm_${side}`, 1), -1);
  }
  pose.set(`fingers_${side}`, fist * 0.72);
  pose.set(`tips_${side}`, fist * 0.8);
  pose.set(`thumb_${side}`, 30, -14, 0);
  pose.face(`hand_${side}`, frame);
  return missing;
}

/** No further than the joint goes: a hand that lies on something gives way by a few degrees at the wrist. */
function yieldWrist(pose, side) {
  const joint = `hand_${side}`;
  const { flex, side: aside, axial } = LIMITS[JOINT[joint]];
  const [f, s, a] = pose.anglesOf(joint);
  if (s >= aside[0] && s <= aside[1] && f >= flex[0] && f <= flex[1] && a >= axial[0] && a <= axial[1]) return;
  pose.set(joint, clamp(f, flex[0], flex[1]), clamp(s, aside[0], aside[1]), clamp(a, axial[0], axial[1]));
}

/** How far the hand may be bent sideways against the forearm when it is free to turn, degrees. */
const WRIST = 22;

/**
 * Lay the open hand on something.
 * @param {number[]} at      point that the middle of the palm touches
 * @param {number[]} fingers preferred direction of the fingers; gives way when the wrist would have to bend too much
 * @param {number[]} normal  of the surface, pointing towards the palm
 */
export function layHand(pose, side, at, fingers, normal, { pole = [signOf(side) * 0.6, -0.6, -0.5], curl = 14 } = {}) {
  const { body } = pose.rig;
  const s = signOf(side);
  const up = vnorm(normal);
  let f = vnorm(vmad(fingers, up, -vdot(fingers, up)));
  let frame = null;
  let missing = 0;
  for (let i = 0; i < 4; i++) {
    // With the palm on the surface the thumb points to the middle of the body.
    frame = handFrame(f, vcross(f, vscale(up, s)));
    missing = pose.reach(side, 'arm', vsub(at, turned(frame, [-s * 0.017 * (body.hand / 0.168), -0.46 * body.hand, 0])), pole);
    const arm = vscale(column(pose, `forearm_${side}`, 1), -1);
    const flat = vmad(arm, up, -vdot(arm, up));
    if (vlen(flat) < 0.25) break;
    const d = vnorm(flat);
    const beside = vcross(up, d);
    const angle = Math.atan2(vdot(f, beside), vdot(f, d)) / DEG;
    if (Math.abs(angle) <= WRIST + 1) break;
    const a = clamp(angle, -WRIST, WRIST) * DEG;
    f = vadd(vscale(d, Math.cos(a)), vscale(beside, Math.sin(a)));
  }
  pose.set(`fingers_${side}`, curl);
  pose.set(`tips_${side}`, curl * 0.6 - 8);
  pose.set(`thumb_${side}`, 8, 10);
  pose.face(`hand_${side}`, frame);
  yieldWrist(pose, side);
  return missing;
}

/** Hand on one's own thigh, `t` from hip (0) to knee (1), turned inwards by `inward` degrees. The legs must be solved. */
export function handOnThigh(pose, side, { t = 0.72, lift = 0.078, inward = 18, across = 0, curl = 20 } = {}) {
  const k = pose.rig.stature / 1.65;
  const hip = pose.positionOf(`thigh_${side}`);
  const knee = pose.positionOf(`shin_${side}`);
  const dir = vnorm(vsub(knee, hip));
  let up = vmad([0, 1, 0], dir, -dir[1]);
  if (vlen(up) < 0.05) up = [0, 0.2, 1];
  up = vnorm(up);
  const beside = vcross(up, dir); // to the left
  const s = signOf(side);
  const a = inward * DEG;
  const fingers = vadd(vscale(dir, Math.cos(a)), vscale(beside, -s * Math.sin(a)));
  return layHand(pose, side, vmad(vmad(vlerp(hip, knee, t), up, lift * k), beside, across * k), fingers, up, { curl });
}

/**
 * Put a foot down (or on a pedal).
 * @param {number[]} ball   where the sole under the ball of the foot touches
 * @param {{pitch?: number, out?: number, pole?: number[], point?: boolean}} [o] pitch: toes up; out: toes outwards;
 *   point: when the leg is too short, point the foot instead of leaving the place; the heel lifts when the ankle would bend too far
 * @returns {number} metres that the leg is too short
 */
export function placeFoot(pose, side, ball, { pitch = 0, out = 8, pole = null, point = true } = {}) {
  const { body } = pose.rig;
  const o = out * signOf(side) * DEG;
  const [so, co] = [Math.sin(o), Math.cos(o)];
  const knee = pole ?? [so * 0.8, 0.25, co];
  let frame = null;
  let missing = 0;
  const attempt = (degrees) => {
    const a = degrees * DEG;
    const [sa, ca] = [Math.sin(a), Math.cos(a)];
    frame = [co, -so * sa, so * ca, 0, 0, ca, sa, 0, -so, -co * sa, co * ca, 0];
    missing = pose.reach(side, 'leg', vsub(ball, turned(frame, [0, -body.ankle, body.ball])), knee);
  };
  attempt(pitch);
  if (missing > 0 && point) {
    let lo = -52;
    let hi = pitch;
    attempt(lo);
    if (missing === 0) {
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        attempt(mid);
        if (missing > 0) hi = mid;
        else lo = mid;
      }
      attempt(lo);
      pitch = lo;
    }
  }
  pose.face(`foot_${side}`, frame);
  for (let i = 0; i < 5; i++) {
    const bent = pose.anglesOf(`foot_${side}`)[0];
    if (bent < 36.5) break;
    pitch -= bent - 35;
    attempt(pitch);
    pose.face(`foot_${side}`, frame);
  }
  return missing;
}

/** Bend the trunk: `forward`, `side` (left), `turn` (left) in degrees, spread over pelvis, spine and chest. */
export function bendTrunk(pose, { forward = 0, side = 0, turn = 0, pelvis = 0.35, round = 0 }) {
  const rest = 1 - pelvis;
  pose.set('pelvis', forward * pelvis - round, side * pelvis, 0);
  pose.set('spine', clamp(forward * rest * 0.45 + round * 0.55, -20, 50), side * rest * 0.5, turn * 0.35);
  pose.set('chest', clamp(forward * rest * 0.55 + round * 0.45, -20, 45), side * rest * 0.5, turn * 0.65);
  return pose;
}

/** Hold the head up in spite of the trunk and turn it: `look` left, `nod` down, `tilt` to the left. Needs a solved trunk. */
export function holdHead(pose, { look = 0, nod = 0, tilt = 0, upright = 0.85 } = {}) {
  // Inclination of the chest against the vertical, and its turn, are taken back by neck and head.
  const up = column(pose, 'chest', 1);
  const front = column(pose, 'chest', 2);
  const yaw = Math.atan2(front[0], front[2]) / DEG;
  const forward = Math.atan2(up[2] * Math.cos(yaw * DEG) + up[0] * Math.sin(yaw * DEG), up[1]) / DEG;
  const lean = Math.atan2(up[0] * Math.cos(yaw * DEG) - up[2] * Math.sin(yaw * DEG), up[1]) / DEG;
  const flex = nod - forward * upright;
  const turn = clamp(look, -85, 85);
  pose.set('neck', clamp(flex * 0.5 + 4, -34, 39), clamp((tilt + lean * upright) * 0.5, -24, 24), clamp(turn * 0.5, -44, 44));
  pose.set('head', clamp(flex * 0.5 - 4, -29, 29), clamp((tilt + lean * upright) * 0.5, -19, 19), clamp(turn * 0.5, -44, 44));
  return pose;
}

/** Reach out a hand that stays in line with the forearm, the palm towards `palm`; `at` is the middle of the closed hand. */
export function offerHand(pose, side, at, palm, { pole = [0, -1, 0], fist = 50 } = {}) {
  const s = signOf(side);
  const grip = gripPoint(pose.rig.body, side);
  let f = vsub(at, pose.positionOf(`upperarm_${side}`));
  let frame = null;
  let missing = 0;
  for (let i = 0; i < 4; i++) {
    f = vnorm(f);
    const back = vnorm(vmad(palm, f, -vdot(palm, f)));
    frame = handFrame(f, vcross(vscale(back, -s), vscale(f, -1)));
    missing = pose.reach(side, 'arm', vsub(at, turned(frame, grip)), pole);
    f = vscale(column(pose, `forearm_${side}`, 1), -1);
  }
  pose.set(`fingers_${side}`, fist * 0.72);
  pose.set(`tips_${side}`, fist * 0.8);
  pose.set(`thumb_${side}`, 20, -6, 0);
  pose.face(`hand_${side}`, frame);
  return missing;
}

/** Hold something whose place and direction are given, such as a stick or the handle of a bag: `fingers` is where the knuckles point. */
export function carry(pose, side, at, fingers, thumb, { pole = [signOf(side) * 0.45, -0.3, -1], fist = 78, tips = fist * 0.8 } = {}) {
  const frame = handFrame(fingers, thumb);
  const missing = pose.reach(side, 'arm', vsub(at, turned(frame, gripPoint(pose.rig.body, side))), pole);
  pose.set(`fingers_${side}`, fist * 0.72);
  pose.set(`tips_${side}`, tips);
  pose.set(`thumb_${side}`, 26, -10, 0);
  pose.face(`hand_${side}`, frame);
  return missing;
}

/**
 * Hold something flat that lies on the fingers, a telephone.
 * @param {number[]} at middle of the closed hand @param {number[]} normal of the thing, towards the reader @param {number[]} up
 * @param {number} turn degrees from the knuckles' direction to `up`, see props.js
 */
export function holdFlat(pose, side, at, normal, up, turn, { pole = [signOf(side) * 0.5, -1, -0.35], fist = 18 } = {}) {
  const n = vnorm(normal);
  const l = vnorm(vmad(up, n, -vdot(up, n)));
  const s = vscale(vcross(n, l), -signOf(side));
  const c = Math.cos(turn * DEG);
  const q = Math.sin(turn * DEG);
  return carry(pose, side, at, vadd(vscale(l, c), vscale(s, q)), vadd(vscale(l, q), vscale(s, -c)), { pole, fist });
}

/** An arm that hangs by itself: close to the body, a little bent, the thumb in front, the fingers half closed. */
export const LOOSE = Object.freeze({ flex: 0, out: 5.5, axial: 12, elbow: 16, turn: 2, wrist: 6, curl: 25 });
/** Arm by its angles: flex forward, out sideways, elbow, turn of the forearm (palm back positive), bend of the fingers. */
export function hangArm(pose, side, o = LOOSE) {
  const { flex, out, axial, elbow, turn, wrist, curl } = { ...LOOSE, ...o };
  pose.set(`clavicle_${side}`, 0, 0, clamp(flex * 0.06, -6, 10));
  pose.set(`upperarm_${side}`, flex, out, axial);
  pose.set(`forearm_${side}`, elbow, 2, turn);
  pose.set(`hand_${side}`, wrist, -2, 0);
  pose.set(`fingers_${side}`, curl);
  pose.set(`tips_${side}`, curl > 0 ? curl * 1.15 : 0);
  pose.set(`thumb_${side}`, 6 + 0.4 * Math.max(0, curl), curl > 12 ? -5 : 4);
  return pose;
}
