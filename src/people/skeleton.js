// The skeleton shared by all characters, the body proportions it comes in, and how a pose is described and solved.
//
// FRAME. Metres, y up, the character faces +z with the soles at y = 0, so the character's LEFT is +x (the same handedness
// as every prototype in the project). A character is placed in the world with mesh_builder's `placement(x, y, z, yaw)`.
//
// NEUTRAL POSE. Standing upright, legs straight down, arms hanging, palms facing the thighs, feet pointing forward. In
// this pose every joint frame is parallel to the character frame, so limb bones point along -y and joint rotations read
// like a gait-lab report. The meshes are modelled in the BIND POSE, which is the neutral pose with the arms a little away
// from the body (rig.bind): easier to skin than a T-pose, because arms hang in nearly everything people do in a street.
//
// ANGLES are anatomical, in degrees, with the same meaning on both sides of the body (see DOF). Composition of one joint is
// Rx(flexion) * Rz(sideways) * Ry(axial), i.e. Grood and Suntay's order for the hip and knee.
//
// JOINT ORDER is fixed: parents before children, 27 anatomical joints, then 18 cloth joints. The cloth joints are never posed.
// They follow from the pose (drape.js) and carry long garments round both legs, so that a sari or lungi neither splits
// between the legs nor lets them poke through.

import {
  DEG,
  anglesXZY,
  clamp,
  matInvertRigid,
  matMul,
  matrixFromQuat,
  quatFromMatrix,
  quatNlerp,
  quatXZY,
  vadd,
  vcross,
  vdot,
  vlen,
  vmad,
  vnorm,
  vscale,
  vsub,
} from './mathx.js';

const J = (name, parent) => ({ name, parent });

/** Anatomical joints, in matrix order. */
const BODY = [
  J('pelvis', null), //       0  midway between the hip joints
  J('spine', 'pelvis'), //    1  lumbar, about L4
  J('chest', 'spine'), //     2  lower thoracic, about T10
  J('neck', 'chest'), //      3  C7
  J('head', 'neck'), //       4  atlas, between the ears
  J('clavicle_l', 'chest'), // 5  sternoclavicular joint
  J('upperarm_l', 'clavicle_l'), // 6  shoulder
  J('forearm_l', 'upperarm_l'), // 7  elbow
  J('hand_l', 'forearm_l'), // 8  wrist
  J('fingers_l', 'hand_l'), // 9  knuckles, four fingers together
  J('tips_l', 'fingers_l'), // 10  middle joints of the four fingers
  J('thumb_l', 'hand_l'), // 11  base of the thumb
  J('clavicle_r', 'chest'), // 12
  J('upperarm_r', 'clavicle_r'), // 13
  J('forearm_r', 'upperarm_r'), // 14
  J('hand_r', 'forearm_r'), // 15
  J('fingers_r', 'hand_r'), // 16
  J('tips_r', 'fingers_r'), // 17
  J('thumb_r', 'hand_r'), // 18
  J('thigh_l', 'pelvis'), // 19  hip
  J('shin_l', 'thigh_l'), // 20  knee
  J('foot_l', 'shin_l'), // 21  ankle
  J('toes_l', 'foot_l'), // 22  ball of the foot
  J('thigh_r', 'pelvis'), // 23
  J('shin_r', 'thigh_r'), // 24
  J('foot_r', 'shin_r'), // 25
  J('toes_r', 'foot_r'), // 26
];

export const DRAPE_LEVELS = Object.freeze(['thigh', 'knee', 'hem']);
/** Directions of the six cloth joints of a ring, radians from the front towards the left. */
export const DRAPE_DIRECTIONS = Object.freeze([30, 90, 150, 210, 270, 330].map((d) => d * DEG));
const DRAPE_SUFFIX = ['fl', 'l', 'bl', 'br', 'r', 'fr'];
const CLOTH = DRAPE_LEVELS.flatMap((level) => DRAPE_SUFFIX.map((s) => J(`drape_${level}_${s}`, 'pelvis')));

export const JOINTS = Object.freeze([...BODY, ...CLOTH].map((j) => j.name));
/** Number of anatomical joints; the cloth joints follow them. */
export const BODY_JOINTS = BODY.length;
export const JOINT_COUNT = JOINTS.length;
/** @type {Readonly<Record<string, number>>} */
export const JOINT = Object.freeze(Object.fromEntries(JOINTS.map((name, i) => [name, i])));
/** Parent index per joint, -1 for the pelvis. */
export const PARENT = Object.freeze([...BODY, ...CLOTH].map((j) => (j.parent === null ? -1 : JOINT[j.parent])));
/** First cloth joint of a ring; the ring's six joints follow in DRAPE_DIRECTIONS order. */
export const drapeJoint = (level, k = 0) => BODY_JOINTS + level * 6 + (((k % 6) + 6) % 6);

/**
 * What the three angles of a joint mean. `flex` is the main movement. Signs are the same on both sides of the body:
 * away from the midline and towards internal rotation are positive.
 *   axis order [rotation about x, about z, about y]; `sign` is for the left side, z and y flip on the right.
 */
const DOF = Object.freeze({
  trunk: { x: ['flex', 1], z: ['side', -1], y: ['axial', 1] }, //   forward bend, lean to the left, turn to the left
  clavicle: { x: ['flex', 1], z: ['side', 1], y: ['axial', -1] }, // -, shrug up, shoulder forward
  shoulder: { x: ['flex', -1], z: ['side', 1], y: ['axial', -1] }, // arm forward, arm out, thumb inwards
  elbow: { x: ['flex', -1], z: ['side', 1], y: ['axial', -1] }, //    bend, carrying angle, pronation
  hand: { x: ['side', -1], z: ['flex', -1], y: ['axial', -1] }, //    towards the palm, towards the thumb, pronation
  hip: { x: ['flex', -1], z: ['side', 1], y: ['axial', -1] }, //      thigh forward, leg out, toes in
  knee: { x: ['flex', 1], z: ['side', 1], y: ['axial', -1] }, //      bend
  foot: { x: ['flex', -1], z: ['side', 1], y: ['axial', -1] }, //     toes up, roll, toes in
});

const kindOf = (name) => {
  if (name.startsWith('clavicle')) return 'clavicle';
  if (name.startsWith('upperarm')) return 'shoulder';
  if (name.startsWith('forearm')) return 'elbow';
  if (/^(hand|fingers|tips|thumb)/.test(name)) return 'hand';
  if (name.startsWith('thigh')) return 'hip';
  if (name.startsWith('shin')) return 'knee';
  if (/^(foot|toes)/.test(name)) return 'foot';
  return 'trunk';
};

/** Per anatomical joint: which of [flex, side, axial] drives x, z, y and with which sign. */
const DRIVE = BODY.map(({ name }) => {
  const right = name.endsWith('_r');
  const dof = DOF[kindOf(name)];
  const slot = { flex: 0, side: 1, axial: 2 };
  return {
    x: slot[dof.x[0]],
    sx: dof.x[1],
    z: slot[dof.z[0]],
    sz: dof.z[1] * (right ? -1 : 1),
    y: slot[dof.y[0]],
    sy: dof.y[1] * (right ? -1 : 1),
  };
});

/**
 * Joint limits in anatomical degrees: {flex, side, axial: [min, max]}.
 *
 * Hip, knee, ankle, shoulder and elbow flexion and forearm rotation start from the published means of the CDC joint
 * range of motion study (docs/references/people.md). Those are passive means of a United States sample, so the limits are
 * widened by about one tenth where individuals exceed the mean, and hip and knee flexion are widened further, because
 * deep squatting and sitting cross-legged are everyday postures here. Extension of the hip is that of children of 2 to 8
 * years, for whom it is largest. The remaining limits are our assumptions.
 */
const LIMITS_BY_KIND = {
  pelvis: { flex: [-35, 60], side: [-20, 20], axial: [-40, 40] },
  spine: { flex: [-20, 50], side: [-20, 20], axial: [-15, 15] },
  chest: { flex: [-20, 45], side: [-20, 20], axial: [-30, 30] },
  neck: { flex: [-35, 40], side: [-25, 25], axial: [-45, 45] },
  head: { flex: [-30, 30], side: [-20, 20], axial: [-45, 45] },
  clavicle: { flex: [-15, 15], side: [-12, 35], axial: [-25, 35] },
  upperarm: { flex: [-55, 172], side: [-45, 170], axial: [-95, 95] },
  forearm: { flex: [-2, 150], side: [-2, 12], axial: [-92, 85] },
  hand: { flex: [-75, 80], side: [-45, 35], axial: [-60, 60] },
  fingers: { flex: [-30, 100], side: [-20, 20], axial: [-20, 20] },
  tips: { flex: [-10, 100], side: [-5, 5], axial: [-5, 5] },
  thumb: { flex: [-30, 70], side: [-40, 60], axial: [-60, 60] },
  thigh: { flex: [-27, 145], side: [-30, 55], axial: [-66, 45] },
  shin: { flex: [-3, 158], side: [-3, 3], axial: [-30, 30] },
  foot: { flex: [-58, 38], side: [-25, 25], axial: [-25, 25] },
  toes: { flex: [-40, 70], side: [-5, 5], axial: [-5, 5] },
};
export const LIMITS = Object.freeze(BODY.map(({ name }) => Object.freeze(LIMITS_BY_KIND[name.replace(/_[lr]$/, '')])));

// --- proportions ----------------------------------------------------------------------------------------------

/**
 * Bodies. Lengths in metres. Adult figures follow the means published for Odisha men and for women of four Indian
 * states (Agrawal et al. 2010, see docs/references/people.md), scaled to the stature given here; where a joint centre is
 * needed the distance from the measured landmark is our estimate. The children's segment lengths are our assumptions,
 * fitted to published statures.
 *
 * stature; hip, knee, ankle: joint heights; hipHalf: half the distance between the hip joints; spine, chest, neck, head,
 * clavicle, shoulder: joint positions [x, y, z]; upperArm, foreArm, hand, foot, footWidth; ball: ankle to ball of the foot
 */
const BODIES = {
  man: {
    stature: 1.65,
    hip: 0.8645, knee: 0.4605, ankle: 0.076, hipHalf: 0.083,
    spine: [0, 0.96, -0.014], chest: [0, 1.115, -0.022], neck: [0, 1.398, -0.03], head: [0, 1.5, -0.012],
    clavicle: [0.022, 1.352, 0.012], shoulder: [0.158, 1.32, -0.014],
    upperArm: 0.29, foreArm: 0.25, hand: 0.168, foot: 0.243, footWidth: 0.093, ball: 0.122,
  },
  woman: {
    stature: 1.52,
    hip: 0.797, knee: 0.43, ankle: 0.071, hipHalf: 0.082,
    spine: [0, 0.885, -0.014], chest: [0, 1.028, -0.022], neck: [0, 1.284, -0.028], head: [0, 1.376, -0.011],
    clavicle: [0.02, 1.243, 0.01], shoulder: [0.137, 1.214, -0.013],
    upperArm: 0.255, foreArm: 0.226, hand: 0.163, foot: 0.225, footWidth: 0.085, ball: 0.112,
  },
  elder_man: {
    stature: 1.6,
    hip: 0.838, knee: 0.447, ankle: 0.074, hipHalf: 0.082,
    spine: [0, 0.93, -0.014], chest: [0, 1.078, -0.022], neck: [0, 1.352, -0.03], head: [0, 1.452, -0.012],
    clavicle: [0.022, 1.307, 0.012], shoulder: [0.153, 1.276, -0.014],
    upperArm: 0.281, foreArm: 0.243, hand: 0.165, foot: 0.24, footWidth: 0.093, ball: 0.12,
  },
  elder_woman: {
    stature: 1.47,
    hip: 0.77, knee: 0.416, ankle: 0.07, hipHalf: 0.081,
    spine: [0, 0.855, -0.014], chest: [0, 0.993, -0.022], neck: [0, 1.24, -0.028], head: [0, 1.33, -0.011],
    clavicle: [0.02, 1.2, 0.01], shoulder: [0.132, 1.172, -0.013],
    upperArm: 0.247, foreArm: 0.219, hand: 0.16, foot: 0.222, footWidth: 0.085, ball: 0.111,
  },
  child: {
    stature: 1.36,
    hip: 0.69, knee: 0.368, ankle: 0.064, hipHalf: 0.069,
    spine: [0, 0.768, -0.012], chest: [0, 0.89, -0.019], neck: [0, 1.128, -0.025], head: [0, 1.216, -0.01],
    clavicle: [0.018, 1.09, 0.008], shoulder: [0.119, 1.064, -0.012],
    upperArm: 0.232, foreArm: 0.2, hand: 0.144, foot: 0.212, footWidth: 0.08, ball: 0.106,
  },
  small_child: {
    stature: 1.14,
    hip: 0.553, knee: 0.295, ankle: 0.055, hipHalf: 0.059,
    spine: [0, 0.618, -0.011], chest: [0, 0.722, -0.017], neck: [0, 0.924, -0.022], head: [0, 1.001, -0.009],
    clavicle: [0.016, 0.892, 0.007], shoulder: [0.1, 0.87, -0.01],
    upperArm: 0.19, foreArm: 0.163, hand: 0.12, foot: 0.178, footWidth: 0.071, ball: 0.09,
  },
};

/** Degrees the arms are held away from the body in the bind pose, and the slight natural bend of the elbow. */
const BIND_ARM_OUT = 20;
const BIND_ELBOW = 8;

/**
 * @typedef {object} Rig
 * @property {string} name
 * @property {typeof BODIES.man} body          proportions
 * @property {number} stature
 * @property {number} legLength                 hip joint to sole
 * @property {number} thigh
 * @property {number} shank
 * @property {Float64Array} offset              per joint: vector from the parent joint in the neutral pose
 * @property {Pose} bind                        bind pose, solved
 * @property {Float64Array} bindWorld           joint matrices in the bind pose, 12 per joint
 * @property {Float64Array} inverseBind
 */

/** Height of the cloth rings: middle of the thigh, knee, just above the ankle. */
export const drapeHeights = (body) => [(body.hip + body.knee) / 2, body.knee, body.ankle + 0.035];

/** @returns {Rig} */
export function makeRig(name, body) {
  const at = {
    pelvis: [0, body.hip, 0],
    spine: body.spine,
    chest: body.chest,
    neck: body.neck,
    head: body.head,
  };
  for (const [side, s] of [['l', 1], ['r', -1]]) {
    const flip = (p) => [p[0] * s, p[1], p[2]];
    const [sx, sy, sz] = body.shoulder;
    at[`clavicle_${side}`] = flip(body.clavicle);
    at[`upperarm_${side}`] = flip([sx, sy, sz]);
    at[`forearm_${side}`] = flip([sx, sy - body.upperArm, sz]);
    at[`hand_${side}`] = flip([sx, sy - body.upperArm - body.foreArm, sz]);
    // Knuckles: a little over half way down the hand. The thumb starts near the wrist, in front (towards the thumb side).
    at[`fingers_${side}`] = flip([sx + 0.002, sy - body.upperArm - body.foreArm - body.hand * 0.54, sz]);
    at[`tips_${side}`] = flip([sx - 0.003, sy - body.upperArm - body.foreArm - body.hand * 0.73, sz]);
    at[`thumb_${side}`] = flip([sx - 0.006, sy - body.upperArm - body.foreArm - body.hand * 0.17, sz + body.hand * 0.14]);
    at[`thigh_${side}`] = flip([body.hipHalf, body.hip, 0]);
    at[`shin_${side}`] = flip([body.hipHalf, body.knee, 0]);
    at[`foot_${side}`] = flip([body.hipHalf, body.ankle, 0]);
    at[`toes_${side}`] = flip([body.hipHalf, body.ankle * 0.36, body.ball]);
  }
  const offset = new Float64Array(BODY_JOINTS * 3);
  BODY.forEach(({ name: joint, parent }, j) => {
    const p = parent === null ? [0, 0, 0] : at[parent];
    for (let k = 0; k < 3; k++) offset[j * 3 + k] = at[joint][k] - p[k];
  });

  const rig = {
    name,
    body,
    stature: body.stature,
    legLength: body.hip,
    thigh: body.hip - body.knee,
    shank: body.knee - body.ankle,
    offset,
  };
  const bind = new Pose(rig);
  for (const side of ['l', 'r']) {
    bind.set(`upperarm_${side}`, 0, BIND_ARM_OUT, 0);
    bind.set(`forearm_${side}`, BIND_ELBOW, 0, 0);
  }
  rig.bind = bind.solve();
  rig.bindWorld = bind.world.slice();
  rig.inverseBind = new Float64Array(JOINT_COUNT * 12);
  for (let j = 0; j < BODY_JOINTS; j++) matInvertRigid(rig.bindWorld, j * 12, rig.inverseBind, j * 12);
  return rig;
}

// --- poses ----------------------------------------------------------------------------------------------------

const angles = [0, 0, 0];

export class Pose {
  /** @param {Rig} rig */
  constructor(rig) {
    this.rig = rig;
    /** Rotation of every anatomical joint relative to its parent, x y z w. */
    this.q = new Float64Array(BODY_JOINTS * 4);
    /** Where the pelvis joint is, in the character frame. */
    this.root = [0, rig.body.hip, 0];
    /** Joint matrices in the character frame, valid after solve(). */
    this.world = new Float64Array(BODY_JOINTS * 12);
    this.neutral();
  }

  neutral() {
    this.q.fill(0);
    for (let j = 0; j < BODY_JOINTS; j++) this.q[j * 4 + 3] = 1;
    this.root[0] = 0;
    this.root[1] = this.rig.body.hip;
    this.root[2] = 0;
    return this;
  }

  copy(other) {
    this.q.set(other.q);
    for (let k = 0; k < 3; k++) this.root[k] = other.root[k];
    return this;
  }

  /** This pose moved a fraction t of the way towards another one. */
  mix(other, t) {
    for (let j = 0; j < BODY_JOINTS; j++) quatNlerp(this.q, j * 4, other.q, j * 4, t, this.q, j * 4);
    for (let k = 0; k < 3; k++) this.root[k] += (other.root[k] - this.root[k]) * t;
    return this;
  }

  /** Set a joint from anatomical angles in degrees (see DOF). */
  set(joint, flex, side = 0, axial = 0) {
    const j = typeof joint === 'number' ? joint : JOINT[joint];
    const d = DRIVE[j];
    angles[0] = flex;
    angles[1] = side;
    angles[2] = axial;
    quatXZY(angles[d.x] * d.sx * DEG, angles[d.z] * d.sz * DEG, angles[d.y] * d.sy * DEG, this.q, j * 4);
    return this;
  }

  /** Both sides at once: joint name without _l / _r. */
  both(joint, flex, side = 0, axial = 0) {
    return this.set(`${joint}_l`, flex, side, axial).set(`${joint}_r`, flex, side, axial);
  }

  /** Anatomical angles of a joint in degrees: [flex, side, axial]. */
  anglesOf(joint, out = [0, 0, 0]) {
    const j = typeof joint === 'number' ? joint : JOINT[joint];
    const d = DRIVE[j];
    anglesXZY(this.q, j * 4, angles);
    const [a, b, c] = angles;
    out[d.x] = (a * d.sx) / DEG;
    out[d.z] = (b * d.sz) / DEG;
    out[d.y] = (c * d.sy) / DEG;
    return out;
  }

  /** Joint limits this pose breaks, as readable text. */
  violations(tolerance = 0.5) {
    const out = [];
    for (let j = 0; j < BODY_JOINTS; j++) {
      const a = this.anglesOf(j, [0, 0, 0]);
      ['flex', 'side', 'axial'].forEach((dof, k) => {
        const [lo, hi] = LIMITS[j][dof];
        if (a[k] < lo - tolerance || a[k] > hi + tolerance) out.push(`${JOINTS[j]}.${dof} ${a[k].toFixed(1)} outside ${lo}..${hi}`);
      });
    }
    return out;
  }

  /** Forward kinematics: fills `world`. */
  solve(from = 0) {
    const { q, world, root } = this;
    const { offset } = this.rig;
    for (let j = from; j < BODY_JOINTS; j++) {
      const p = PARENT[j];
      if (p < 0) {
        matrixFromQuat(q, 0, root[0], root[1], root[2], world, 0);
        continue;
      }
      matrixFromQuat(q, j * 4, offset[j * 3], offset[j * 3 + 1], offset[j * 3 + 2], local, 0);
      matMul(world, p * 12, local, 0, world, j * 12);
    }
    return this;
  }

  positionOf(joint) {
    const at = (typeof joint === 'number' ? joint : JOINT[joint]) * 12;
    return [this.world[at + 3], this.world[at + 7], this.world[at + 11]];
  }

  /** Give a joint a world orientation (3x4 or its rotation part); the parent must be solved. */
  orient(joint, m, at = 0) {
    const j = typeof joint === 'number' ? joint : JOINT[joint];
    const p = PARENT[j] * 12;
    const w = this.world;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        local[r * 4 + c] = w[p + r] * m[at + c] + w[p + 4 + r] * m[at + 4 + c] + w[p + 8 + r] * m[at + 8 + c];
      }
    }
    quatFromMatrix(local, 0, this.q, j * 4);
    return this;
  }

  /**
   * Bend a two-bone limb so that its end joint (ankle or wrist) lies at `target`.
   * @param {'l' | 'r'} side
   * @param {'leg' | 'arm'} limb
   * @param {[number, number, number]} target
   * @param {[number, number, number]} pole direction in which the knee or elbow should point
   * @returns {number} metres by which the target is out of reach, 0 when it is reached
   */
  reach(side, limb, target, pole) {
    const leg = limb === 'leg';
    const upper = JOINT[leg ? `thigh_${side}` : `upperarm_${side}`];
    const { rig, world } = this;
    const a = leg ? rig.thigh : rig.body.upperArm;
    const b = leg ? rig.shank : rig.body.foreArm;
    const o = upper * 12;
    const from = [world[o + 3], world[o + 7], world[o + 11]];
    const to = vsub(target, from);
    const wanted = vlen(to);
    const d = clamp(wanted, Math.abs(a - b) + 1e-4, (a + b) * 0.99995);
    const u = vnorm(to);
    // Unit vector across the line, on the side of the pole.
    let n = vmad(pole, u, -vdot(pole, u));
    if (vlen(n) < 1e-6) n = vmad([0, 0, 1], u, -u[2]);
    n = vnorm(n);
    const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    const dir = vadd(vscale(u, cosA), vscale(n, sinA));
    const yAxis = vscale(dir, -1);
    // The bend opens away from the pole: a knee points forward (+z), an elbow backward (-z).
    const across = vnorm(vmad(n, dir, -vdot(n, dir)));
    const zAxis = leg ? across : vscale(across, -1);
    const xAxis = vcross(yAxis, zAxis);
    setColumns(basis, xAxis, yAxis, zAxis);
    this.orient(upper, basis);
    const bend = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    quatXZY(leg ? bend : -bend, 0, 0, this.q, (upper + 1) * 4);
    this.#refresh(upper, upper + 2);
    return Math.max(0, wanted - d);
  }

  /**
   * Turn the end joint of a limb to a world orientation. For a hand, half of the twist about the forearm is taken by the
   * forearm itself, as radius and ulna do, so that the wrist does not wring.
   */
  face(joint, m, at = 0) {
    const j = JOINT[joint];
    this.orient(j, m, at);
    if (joint.startsWith('hand')) {
      // Swing-twist split about the forearm axis (y).
      const o = j * 4;
      const { q } = this;
      const l = Math.hypot(q[o + 1], q[o + 3]);
      if (l > 1e-9) {
        const sign = q[o + 3] < 0 ? -1 : 1; // q and -q are the same rotation: take the shorter way round
        const half = Math.atan2(sign * q[o + 1], sign * q[o + 3]); // half of the twist angle
        this.twistForearm(j - 1, half);
        this.#refresh(j - 1, j - 1);
        this.orient(j, m, at);
      }
    }
    this.#refresh(j, j + (joint.startsWith('hand') ? 3 : 1));
    return this;
  }

  /** Rotate the forearm about its own axis by an angle in radians. */
  twistForearm(j, angle) {
    const o = j * 4;
    const { q } = this;
    const s = Math.sin(angle / 2);
    const c = Math.cos(angle / 2);
    const [x, y, z, w] = [q[o], q[o + 1], q[o + 2], q[o + 3]];
    q[o] = x * c - z * s;
    q[o + 1] = y * c + w * s;
    q[o + 2] = z * c + x * s;
    q[o + 3] = w * c - y * s;
  }

  #refresh(first, last) {
    const { q, world } = this;
    const { offset } = this.rig;
    for (let j = first; j <= last && j < BODY_JOINTS; j++) {
      const p = PARENT[j];
      matrixFromQuat(q, j * 4, offset[j * 3], offset[j * 3 + 1], offset[j * 3 + 2], local, 0);
      matMul(world, p * 12, local, 0, world, j * 12);
    }
  }
}

const local = new Float64Array(12);
const basis = new Float64Array(12);
function setColumns(m, x, y, z) {
  for (let r = 0; r < 3; r++) {
    m[r * 4] = x[r];
    m[r * 4 + 1] = y[r];
    m[r * 4 + 2] = z[r];
    m[r * 4 + 3] = 0;
  }
}

/** @type {Readonly<Record<string, Rig>>} */
export const RIGS = Object.freeze(Object.fromEntries(Object.entries(BODIES).map(([name, body]) => [name, makeRig(name, body)])));
export const RIG_NAMES = Object.freeze(Object.keys(RIGS));
