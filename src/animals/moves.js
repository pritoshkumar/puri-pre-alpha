// What cattle and dogs do, as functions of time: each sets a pose for a phase of a movement between 0 and 1. clips.js turns them into tables.
//
// Whoever goes somewhere has five movements for it: `walk`, `walk_l` and `walk_r` in the sharpest bend to the left and to the right, `walk_go` from
// standing into the walk, `walk_halt` and `walk_halt2` back to standing, from the beginning or the middle of a stride. `turn_l` and `turn_r` turn on
// the spot. gait.js says where the feet are.
//
// Durations, amplitudes and the order of small movements are modelled. The walk of cattle follows published figures: four beats in the order
// left hind, left fore, right hind, right fore, forefeet on the ground for 68 and hind feet for 64 per cent of a stride (docs/references/animals.md).
// Cattle kneel first when they lie down and rise with the hindquarters first: that is one movement, played forwards and backwards.

import { BIRD_MOVES } from './bird_moves.js';
import { smoothstep, wrap01 } from '../people/mathx.js';
import { keepAbove } from './floor.js';
import { Course, Turn } from './gait.js';
import { plant } from './limbs.js';
import { POSTURES, tipOf } from './postures.js';
import { Pose } from './rig.js';

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
const SIDES = [['l', 1], ['r', -1]];
const wave = (t, times = 1, shift = 0) => Math.sin(TAU * (t * times + shift));
/** A quick movement there and back round a moment of the loop. */
const flick = (t, at, width) => { const d = Math.abs(wrap01(t - at + 0.5) - 0.5) / width; return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d); };

/**
 * @typedef {object} Move
 * @property {string} name
 * @property {number} seconds   of one loop, or of the whole movement
 * @property {number} frames
 * @property {boolean} [once]   it does not start again; it may be played backwards
 * @property {number} [stride]  metres covered in one loop, for loops that go somewhere
 * @property {Course} [course]  how the body moves meanwhile, for all movements that go somewhere
 * @property {(pose: import('./rig.js').Pose, t: number, animal: any) => void} set
 */

/** A movement through other poses: `keys` are [moment, setter, phase of that movement]. It starts and ends at rest. */
function through(keys) {
  const cache = new WeakMap();
  return (pose, t, animal) => {
    let play = cache.get(animal.rig);
    if (!play) {
      const p = new Pose(animal.rig);
      play = Pose.between(keys.map(([at, set, phase = 0]) => {
        p.reset();
        set(p, phase, animal);
        return { at, shot: p.solve().snapshot() };
      }));
      cache.set(animal.rig, play);
    }
    play(pose, smoothstep(0, 1, t) * 0.55 + t * 0.45);
    // It begins and ends exactly in the postures themselves.
    const much = smoothstep(0, 0.07, t) * (1 - smoothstep(0.93, 1, t));
    if (much > 0) keepAbove(pose.solve(), animal, much);
  };
}

/** Head turned to one side, further and further, up to as far as an animal looks round without moving its feet. */
const looking = (base, side, parts) => (pose, t, animal) => {
  base(pose, 0, animal);
  for (const [joint, bend, look, lean] of parts) pose.add(joint, t * bend, t * side * look, t * side * lean);
  pose.add('ear_l', 0, t * (10 - side * 6)).add('ear_r', 0, t * (-10 - side * 6));
};
const looks = (base, parts) => [['left', 1], ['right', -1]].map(([name, side]) => ({ name, seconds: 0.8, frames: 7, once: true, set: looking(base, side, parts) }));

/** Tip a foot about its toe: how the joint above it moves. @param {number[]} joint place of the joint @param {number} toe z of the toe @param {number} a radians */
function overToe(joint, toe, a) {
  const [dy, dz] = [joint[1], joint[2] - toe];
  return [dy * Math.cos(a) - dz * Math.sin(a) - dy, dz * Math.cos(a) + dy * Math.sin(a) - dz];
}

/** Metres from fetlock or ball of the foot to the toe, for the grown female of each kind. */
export const TOE = Object.freeze({ cattle: 0.09, dog: 0.028 });

const jointOf = (foot) => (foot.startsWith('front') ? foot.replace('front', 'foot') : foot.replace('hind', 'toe'));
const FEET = Object.freeze(['front_l', 'front_r', 'hind_l', 'hind_r']);

/** Feet stay where they stand while the trunk moves; `ahead` moves single ones, `up` lifts them. */
function stand(pose, { rig, size: k }, ahead = {}, up = {}) {
  for (const foot of FEET) {
    const at = rig.place(jointOf(foot));
    const lift = up[foot] ?? 0;
    const [which, n] = foot.split('_');
    plant(pose, which, n, [at[1] + lift * k, at[2] + (ahead[foot] ?? 0) * k], { knee: lift * 600, foot: lift * 300 });
  }
}

/**
 * From one posture on its feet to another: the trunk goes over, and feet that stand elsewhere there take a step, one after the other.
 * @param {(pose: Pose, t: number, animal: any) => void} from @param {(pose: Pose, t: number, animal: any) => void} to
 * @param {(animal: any) => Record<string, number>} feet how far ahead of its usual place each foot stands in the end
 * @param {number} high how high feet are lifted
 */
const into = (from, to, feet, high) => (pose, t, animal) => {
  pose.mix(shotOf(pose, from, 0, animal), shotOf(pose, to, 0, animal), smoothstep(0, 1, t)).solve();
  const [ahead, up] = [{}, {}];
  const steps = Object.entries(feet(animal)).filter(([, z]) => z !== 0);
  steps.forEach(([foot, z], k) => {
    const u = Math.min(1, Math.max(0, (t - 0.1) * steps.length * 1.15 - k));
    ahead[foot] = z * smoothstep(0, 1, u);
    up[foot] = high * Math.sin(Math.PI * u);
  });
  stand(pose, animal, ahead, up);
};
/** A solved posture, to be mixed with others. */
function shotOf(pose, set, t, animal) {
  pose.reset();
  set(pose, t, animal);
  return pose.solve().snapshot();
}

/**
 * Going somewhere. @param {any} style of the gait: beats and how the trunk and the feet take part @param {(pose: Pose, t: number, animal: any) => void} rest
 * @returns {(course: Course) => (pose: Pose, t: number, animal: any) => void}
 */
const going = (style, rest) => (course) => (pose, t, animal) => {
  const { rig, size: k } = animal;
  const much = course.much(t);
  const phase = wrap01(course.phase(t));
  const trunk = (p, at, who) => style.trunk(p, at, who, course.look * k);
  if (much < 1) pose.mix(shotOf(pose, rest, 0, animal), shotOf(pose, trunk, phase, animal), much);
  else trunk(pose, phase, animal);
  pose.solve();
  for (const foot of FEET) {
    const [which, n] = foot.split('_');
    const front = which === 'front' ? 0 : 1;
    const joint = rig.place(jointOf(foot));
    const [x, z, yaw, lift, heel, air, step, hang] = course.foot(foot, t, [joint[0], joint[2]], style.ahead[front] * k);
    const tip = style.tip[front] * heel;
    const [dy, dz] = overToe(joint, joint[2] + style.toe * k, (tip * Math.PI) / 180);
    const high = Math.min(1, 0.45 + 0.6 * step);
    plant(pose, which, n, [joint[1] + dy + style.lift[front] * k * lift * high, z + dz * Math.cos(yaw)], {
      x: x - joint[0] + dz * Math.sin(yaw), yaw, knee: style.knee[front] * high * air ** style.fold, foot: tip + style.paw[front] * high * hang * (1 - 0.5 * heel), swing: style.swing,
    });
  }
};

/**
 * All that is needed to go somewhere at one pace.
 * @param {string} name @param {any} style @param {(pose: Pose, t: number, animal: any) => void} rest
 * @param {{seconds: number, stride: number, frames: number, radius: number}} o seconds of a stride; radius of the sharpest bend, metres
 * @returns {Move[]}
 */
function pace(name, style, rest, { seconds, stride, frames, radius }) {
  const set = going(style, rest);
  const { gait, start, stop } = style;
  const make = (part, course) => {
    const strides = course.to - course.from;
    const steady = course.kind === 'steady';
    return { name: `${name}${part}`, seconds: seconds * strides, frames: Math.round(frames * strides), once: !steady, stride: steady ? stride : 0, course, set: set(course) };
  };
  return [
    make('', new Course({ gait, stride })),
    make('_l', new Course({ gait, stride, bend: 1 / radius })), make('_r', new Course({ gait, stride, bend: -1 / radius })),
    make('_go', new Course({ gait, stride, kind: 'start', ...start })),
    make('_halt', new Course({ gait, stride, kind: 'stop', from: 0, to: stop, still: 0.08 })), make('_halt2', new Course({ gait, stride, kind: 'stop', from: 0.5, to: 0.5 + stop, still: 0.08 })),
  ];
}

/**
 * Turning on the spot, from standing to standing: `turn_l` and `turn_r`.
 * @param {{seconds: number, stride: number, frames: number, radius: number, degrees: number}} o seconds and frames of a stride
 * @returns {Move[]}
 */
function turning(style, rest, { seconds, stride, frames, radius, degrees }) {
  const set = going(style, rest);
  const [from, to] = [style.start.from, 3.05];
  return SIDES.map(([n, side]) => {
    const course = new Turn({ gait: style.gait, stride, angle: side * degrees * RAD, look: (side * 0.8) / radius, from, to });
    return { name: `turn_${n}`, seconds: seconds * (to - from), frames: Math.round(frames * (to - from)), once: true, course, set: set(course) };
  });
}

// --- cattle ---------------------------------------------------------------------------------------------------------------

/** Breath: the flanks swell a little. */
function breathe(pose, t, times, size) {
  const b = 0.5 + 0.5 * wave(t, times);
  pose.grow('loin', 1 + size * b, 1 + size * 0.4 * b, 1).grow('chest', 1 + size * 0.45 * b);
}
/** Chewing the cud: the lower jaw goes down, sideways and up again. */
const chew = (pose, t, times, much = 1) => pose.add('jaw', much * (3.2 - 3.2 * Math.cos(TAU * t * times)), much * 4.5 * wave(t, times, 0.12));

/** Ears that never rest for long: flicks at moments given for each side. */
function ears(pose, t, left, right, width = 0.02) {
  let [l, r] = [4 * wave(t, 1, 0.1), 4 * wave(t, 1, 0.43)];
  let [lift, turn] = [0, 0];
  for (const at of left) lift += flick(t, at, width);
  for (const at of right) turn += flick(t, at, width);
  l += 26 * lift;
  r += 26 * turn;
  pose.add('ear_l', -8 * lift, l, 14 * lift).add('ear_r', -8 * turn, -r, -14 * turn);
}
/** A tail that swings like a rope: every piece follows the one before. */
function swish(pose, t, much, times, lag = 0.09) {
  for (let k = 1; k <= 5; k++) pose.add(`tail_${k}`, much * 0.25 * wave(t, times, 0.2 - lag * k), 0, much * [0.5, 0.6, 0.7, 0.9, 1.1][k - 1] * wave(t, times, -lag * k));
}

function cattleStand(pose, t) {
  breathe(pose, t, 4, 0.012);
  pose.turn('neck_low', 3 + 1.4 * wave(t), 2 * wave(t, 1, 0.3)).turn('neck', 2 + 1.2 * wave(t, 1, 0.1), 3 * wave(t, 1, 0.3)).turn('head', -3 - 1.5 * wave(t, 1, 0.05), 2 * wave(t, 1, 0.35), 1.5 * wave(t, 1, 0.6));
  chew(pose, t, 12);
  ears(pose, t, [0.12, 0.16, 0.62], [0.35, 0.64, 0.9]);
  swish(pose, t, 9 * (0.35 + 0.65 * flick(t, 0.45, 0.3)), 4);
}

/** Muzzle to the ground, one foreleg ahead. A calf has long legs and a short neck: it has to bow more. */
const noseFeet = ({ bow }) => ({ front_l: 0.17 + 0.09 * bow, front_r: -0.1 * bow });
function cattleNose(pose, t, animal) {
  const { size: k, bow } = animal;
  breathe(pose, t, 3, 0.012);
  pose.root = [0, (-0.012 - 0.02 * bow) * k, 0];
  pose.turn('pelvis', 1.5 + 3 * bow).turn('loin', 2).turn('chest', 5.5 + 6 * bow + 0.4 * wave(t, 2));
  const [x, y] = [8 * wave(t) + 3 * wave(t, 3), 2.5 * wave(t, 2, 0.2) + 1.2 * wave(t, 5)];
  pose.turn('neck_low', 58 + 6 * bow + y, x * 0.5).turn('neck', 40 - 4 * bow + y * 0.7, x * 0.6).turn('head', -40 - 24 * bow - y, x * 0.5, -x * 0.4).solve();
  stand(pose, animal, noseFeet(animal));
  chew(pose, t, 7, 0.9);
  ears(pose, t, [0.2, 0.7], [0.26, 0.5]);
  swish(pose, t, 14 * (0.3 + 0.7 * flick(t, 0.6, 0.35)), 3);
}

/** Phases of a stride at which each foot comes down, and shares of it that fore and hind feet stay down. */
export const CATTLE_WALK = Object.freeze({ beat: Object.freeze({ hind_l: 0, front_l: 0.24, hind_r: 0.5, front_r: 0.74 }), duty: Object.freeze({ front: 0.68, hind: 0.64 }) });

/** @param {number} bend of the way, for an animal of the size of a cow */
function cattleSway(pose, t, { size: k }, bend = 0) {
  pose.root = [0.008 * k * wave(t, 1, 0.1), (-0.02 + 0.006 * wave(t, 2, 0.05)) * k, 0];
  // The trunk gives way to a bend half as far as the way does; the head looks where it is going.
  const b = (bend * 0.45 * 0.5) / RAD;
  pose.turn('pelvis', 0.7 * wave(t, 2, 0.3), 1.6 * wave(t, 1, 0.02) - b, 1.3 * wave(t, 1, 0.12)).turn('loin', 0, -1.6 * wave(t, 1, 0.02) + b, -0.8 * wave(t, 1, 0.12));
  pose.turn('chest', -0.4 * wave(t, 2, 0.3), -1.2 * wave(t, 1, 0.05) + b, -1.2 * wave(t, 1, 0.1));
  // It nods twice in a stride, down when a forefoot takes the weight.
  pose.turn('neck_low', 6 + 1.6 * wave(t, 2, 0.32), 1.2 * wave(t, 1, 0.1) + b * 0.8).turn('neck', 3 + 1.4 * wave(t, 2, 0.3), 0.8 * wave(t, 1, 0.1) + b * 0.9).turn('head', -3 - 1.2 * wave(t, 2, 0.26), b * 0.5);
  ears(pose, t, [0.3], [0.7], 0.06);
  swish(pose, t, 6, 1);
  pose.add('tail_1', 0, b * 0.8);
}
const CATTLE_STYLE = Object.freeze({
  gait: CATTLE_WALK, trunk: cattleSway, start: { from: 0.79, to: 2, still: 0.13 }, stop: 1.28,
  ahead: [-0.025, 0.015], tip: [26, 24], toe: 0.09, lift: [0.055, 0.045], knee: [52, 14], fold: 1.3, paw: [30, 16], swing: 0.4,
});

/** On the knees, hindquarters up: half way down, and half way up again. `sink`: hindquarters begin to give way. */
const cattleKneel = (sink) => (pose, t, animal) => {
  const { rig, size: k } = animal;
  const thick = animal.fit.thick;
  pose.root = [0.02 * k * sink, (-0.045 - 0.16 * sink) * k, (-0.02 + 0.03 * sink) * k];
  pose.turn('pelvis', 21 - 7 * sink, 0, 4 * sink).turn('loin', 3).turn('chest', 3);
  pose.turn('neck_low', -6 - 6 * sink).turn('neck', -4).turn('head', -8 + 4 * sink).solve();
  for (const [n, s] of SIDES) {
    const h = rig.place(`toe_${n}`);
    plant(pose, 'hind', n, [h[1], h[2] + (0.1 * sink + (s > 0 ? 0.03 : 0)) * k]);
    pose.aim(`humerus_${n}`, `radius_${n}`, [s * 0.02, -0.12, -0.13 - 0.05 * sink], [1, 0, 0]);
    pose.lay(`radius_${n}`, `cannon_${n}`, [s * 0.02, 1], 0.05 * thick, [1, 0, 0]);
    pose.lay(`cannon_${n}`, `foot_${n}`, [-s * 0.05, -1], 0.036 * thick, [1, 0, 0]);
    pose.lay(`foot_${n}`, tipOf(animal, `foot_${n}`, 0.09 * thick, 0.05 * thick), [0, -1], 0.03 * thick, [1, 0, 0]);
  }
};
/** One foreleg still stands, the other has given way. */
function cattleBow(pose, t, animal) {
  const { rig, size: k } = animal;
  const thick = animal.fit.thick;
  pose.root = [0, -0.025 * k, -0.01 * k];
  pose.turn('pelvis', 11).turn('loin', 2).turn('chest', 2).turn('neck_low', 10).turn('neck', 6).turn('head', -14).solve();
  for (const [n] of SIDES) { const h = rig.place(`toe_${n}`); plant(pose, 'hind', n, [h[1], h[2]]); }
  const f = rig.place('foot_l');
  plant(pose, 'front', 'l', [f[1] + 0.02 * k, f[2] + 0.06 * k], { knee: 18, foot: 10 });
  pose.aim('humerus_r', 'radius_r', [-0.02, -0.1, -0.16], [1, 0, 0]);
  pose.lay('radius_r', 'cannon_r', [-0.02, 1], 0.16 * k, [1, 0, 0]).lay('cannon_r', 'foot_r', [0.02, -1], 0.06 * k, [1, 0, 0]);
  pose.lay('foot_r', tipOf(animal, 'foot_r', 0.09 * thick, 0.05 * thick), [0, -1], 0.04 * k, [1, 0, 0]);
}

/** Life in a lying cow: chewing, ears, breath; the tail twitches. */
function cattleRest(pose, t, animal) {
  POSTURES.cow.lying(pose, animal);
  const b = 0.5 + 0.5 * wave(t, 4);
  pose.grow('loin', 1.1 + 0.012 * b, 0.98 + 0.004 * b).grow('chest', 1.03 + 0.005 * b);
  pose.add('neck_low', 1.2 * wave(t), 2 * wave(t, 1, 0.2)).add('neck', 1.2 * wave(t, 1, 0.1), 2.5 * wave(t, 1, 0.25)).add('head', -1.5 * wave(t, 1, 0.05), 2.5 * wave(t, 1, 0.3), 1.5 * wave(t, 1, 0.55));
  chew(pose, t, 12);
  ears(pose, t, [0.1, 0.55, 0.59], [0.3, 0.57, 0.85]);
  for (let k = 3; k <= 5; k++) pose.add(`tail_${k}`, 0, 7 * flick(t, 0.72 + 0.012 * k, 0.05) * (k - 2), 0);
}

/** Dozing: chin low, ears hanging. */
function cattleDoze(pose, t, animal) {
  POSTURES.cow.lying(pose, animal);
  const b = 0.5 + 0.5 * wave(t, 2);
  pose.grow('loin', 1.1 + 0.016 * b, 0.98 + 0.005 * b).grow('chest', 1.03 + 0.007 * b);
  pose.add('neck_low', 22 + 0.6 * wave(t), 14).add('neck', 20 + 0.6 * wave(t), 16).add('head', -22, 10, 3);
  pose.add('ear_l', 4, 8, -10 + 24 * flick(t, 0.4, 0.05)).add('ear_r', 4, -8, 10 - 24 * flick(t, 0.44, 0.05));
}

/** Radius of the sharpest bend that a cow walks, metres. */
const CATTLE_BEND = 2.2;
const COW_LOOKS = [['neck_low', -3, 20, 0], ['neck', -4, 26, 0], ['head', 2, 22, 4]];

/** @param {string} kind @param {number} k size of its legs relative to the cow @returns {Record<string, Move[]>} by figure */
const cattleMoves = (kind, k) => ({
  [kind]: [
    { name: 'rest', seconds: 12, frames: 72, set: cattleStand },
    { name: 'nose', seconds: 9, frames: 54, set: cattleNose },
    { name: 'low', seconds: 1.5 * Math.sqrt(k), frames: 20, once: true, set: into(cattleStand, cattleNose, noseFeet, 0.05) },
    ...pace('walk', CATTLE_STYLE, cattleStand, { seconds: 1.45 * Math.sqrt(k), stride: 0.96 * k, frames: 30, radius: CATTLE_BEND * k }),
    ...turning(CATTLE_STYLE, cattleStand, { seconds: 1.25 * Math.sqrt(k), stride: 0.96 * k, frames: 16, radius: CATTLE_BEND * k, degrees: 58 }),
    { name: 'lie', seconds: 5.6, frames: 50, once: true, set: through([[0, cattleStand], [0.2, cattleBow], [0.42, cattleKneel(0)], [0.62, cattleKneel(1)], [1, cattleRest]]) },
    ...looks(cattleStand, COW_LOOKS),
  ],
  [`${kind}_lying`]: [
    { name: 'rest', seconds: 12, frames: 72, set: cattleRest },
    { name: 'doze', seconds: 6, frames: 24, set: cattleDoze },
    ...looks(cattleRest, COW_LOOKS),
  ],
});

// --- dogs -----------------------------------------------------------------------------------------------------------------

const pant = (pose, t, times, size) => { const b = 0.5 + 0.5 * wave(t, times); pose.grow('loin', 1 + size * b, 1 + size * 0.6 * b, 1).grow('chest', 1 + size * 0.6 * b, 1 + size * 0.2 * b); };
const pricked = (pose, t, left, right) => {
  let [l, r] = [0, 0];
  for (const at of left) l += flick(t, at, 0.025);
  for (const at of right) r += flick(t, at, 0.025);
  pose.add('ear_l', -10 * l, 20 * l, -16 * l).add('ear_r', -10 * r, -20 * r, 16 * r);
};
const wag = (pose, t, much, times) => { for (let k = 1; k <= 5; k++) pose.add(`tail_${k}`, 0, 0, much * (0.6 + 0.15 * k) * wave(t, times, -0.05 * k)); };

function dogStand(pose, t) {
  pant(pose, t, 5, 0.022);
  pose.turn('neck_low', 4 + 2 * wave(t), 5 * wave(t, 1, 0.2)).turn('neck', 3 + 2 * wave(t, 1, 0.15), 7 * wave(t, 1, 0.2)).turn('head', -3 - 2 * wave(t, 1, 0.1), 7 * wave(t, 1, 0.24), 3 * wave(t, 1, 0.6));
  pricked(pose, t, [0.2, 0.66], [0.45, 0.68]);
  wag(pose, t, 5, 4);
}

const SNIFF_FEET = Object.freeze({ front_l: 0.06 });
/** Nose along the ground. */
function dogSniff(pose, t, animal) {
  pant(pose, t, 6, 0.015);
  pose.root = [0, -0.012 * animal.size, 0];
  pose.turn('pelvis', 2).turn('loin', 3).turn('chest', 5);
  const [x, y] = [14 * wave(t) + 5 * wave(t, 3), 2.5 * wave(t, 4)];
  // A puppy is nearer to the ground with its nose.
  const low = animal.kind === 'puppy' ? 0.8 : 1;
  pose.turn('neck_low', 58 * low + y, x * 0.4).turn('neck', 38 * low + y, x * 0.6).turn('head', -18 * low - y, x * 0.6).solve();
  stand(pose, animal, SNIFF_FEET);
  pose.add('ear_l', -12, 10, -8).add('ear_r', -12, -10, 8);
  wag(pose, t, 7, 6);
}

export const DOG_WALK = Object.freeze({ beat: Object.freeze({ hind_l: 0, front_l: 0.24, hind_r: 0.5, front_r: 0.74 }), duty: Object.freeze({ front: 0.62, hind: 0.6 }) });
export const DOG_TROT = Object.freeze({ beat: Object.freeze({ hind_l: 0, front_r: 0.01, hind_r: 0.5, front_l: 0.51 }), duty: Object.freeze({ front: 0.44, hind: 0.44 }) });

/** @param {{bob: number, low: number, neck: number[], lean: number}} o `lean`: degrees to the inside of the sharpest bend */
const dogSway = ({ bob, low, neck, lean }) => (pose, t, { size: k }, bend = 0) => {
  pose.root = [0.003 * k * wave(t, 1, 0.1), (low + bob * wave(t, 2, 0.12)) * k, 0];
  const b = (bend * 0.18 * 0.8) / RAD;
  pose.turn('pelvis', 1.2 * wave(t, 2, 0.35), 3 * wave(t, 1, 0.02) - b, 2 * wave(t, 1, 0.12) - lean * Math.sign(bend)).turn('loin', 0, -3 * wave(t, 1, 0.02) + b, -1.5 * wave(t, 1, 0.12));
  pose.turn('chest', -0.8 * wave(t, 2, 0.35), -1.5 * wave(t, 1, 0.05) + b, -1.5 * wave(t, 1, 0.1));
  pose.turn('neck_low', neck[0] + 1.5 * wave(t, 2, 0.3), b * 0.8).turn('neck', neck[1] + 1.5 * wave(t, 2, 0.3), b * 0.8).turn('head', neck[2] - 1.5 * wave(t, 2, 0.28), b * 0.4, lean * 0.6 * Math.sign(bend));
  pose.add('ear_l', -6, 0, -5).add('ear_r', -6, 0, 5);
  wag(pose, t, 5, 1);
};
const DOG_FEET = { ahead: [-0.005, 0.012], tip: [34, 38], toe: 0.028, fold: 1.2, paw: [45, 28], swing: 0.45 };
const WALK_STYLE = Object.freeze({ ...DOG_FEET, gait: DOG_WALK, trunk: dogSway({ bob: 0.004, low: -0.014, neck: [16, 8, -10], lean: 2 }), start: { from: 0.74, to: 2, still: 0.12 }, stop: 1.26, lift: [0.035, 0.028], knee: [62, 12] });
const TROT_STYLE = Object.freeze({ ...DOG_FEET, gait: DOG_TROT, trunk: dogSway({ bob: 0.011, low: -0.011, neck: [10, 5, -8], lean: 6 }), start: { from: 0.34, to: 1.5, still: 0.1 }, stop: 1.14, lift: [0.05, 0.042], knee: [78, 18] });

const dogIn = (posture, extra) => (pose, t, animal) => {
  POSTURES.dog[posture](pose, animal);
  extra(pose, t, animal);
};
const lifted = (pose, much, neck) => { const [a, b, c] = neck; pose.add('neck_low', a[0] * much, a[1] * much, a[2] * much).add('neck', b[0] * much, b[1] * much, b[2] * much).add('head', c[0] * much, c[1] * much, c[2] * much); };
const dogRest = dogIn('lying', (pose, t) => {
  const b = 0.5 + 0.5 * wave(t, 4);
  pose.grow('loin', 1.04 + 0.022 * b, 1 + 0.01 * b).grow('chest', 1 + 0.012 * b);
  pose.add('neck_low', 1.5 * wave(t), 4 * wave(t, 1, 0.2)).add('neck', 1.5 * wave(t, 1, 0.1), 5 * wave(t, 1, 0.22)).add('head', -1.5 * wave(t), 5 * wave(t, 1, 0.26), 2 * wave(t, 1, 0.5));
  pricked(pose, t, [0.22, 0.7], [0.4]);
});
/** Chin on the forepaws. */
const dogChin = dogIn('lying', (pose, t) => {
  const b = 0.5 + 0.5 * wave(t, 2);
  pose.grow('loin', 1.04 + 0.026 * b, 1 + 0.012 * b).grow('chest', 1 + 0.014 * b);
  lifted(pose, 1, [[40, -5, 0], [40, -7, 0], [-52, -5, 0]]);
  pose.add('neck_low', 0.5 * b);
  pricked(pose, t, [0.6], [0.62]);
});
const sleep = (posture, size, times) => dogIn(posture, (pose, t) => {
  const b = 0.5 + 0.5 * wave(t, times);
  const k = posture === 'curled' ? 1.06 : 1;
  pose.grow('loin', k + size * b, k + size * 0.5 * b, k).grow('chest', 1.02 + size * 0.5 * b);
  pricked(pose, t, [0.35], []);
});
const [dogCurl, dogFlat] = [sleep('curled', 0.03, 1), sleep('side', 0.035, 1)];

/**
 * On the way from the breastbone over to the right side: half rolled over, the legs already on their way out to the left.
 * @param {object} o headings are degrees from +z towards +x, heights metres
 * @param {[number, number, number]} o.root of the pelvis: to the left, height, ahead
 * @param {Array<[number, number, number]>} o.spine heading, height at its end and lean of pelvis, loin, chest, both pieces of the neck, and head
 * @param {Record<'l' | 'r', Array<[number, number]>>} o.legs heading and height at its end, for four bones of the foreleg and four of the hind leg
 * @param {number[]} o.tail headings
 */
const rolling = ({ root: [x, y, z], spine, legs, tail }) => (pose, _t, animal) => {
  const go = (a) => [Math.sin(a * RAD), Math.cos(a * RAD)];
  const left = (a, lean) => { const [u, w] = go(a); return [w * Math.cos(lean * RAD), Math.sin(lean * RAD), -u * Math.cos(lean * RAD)]; };
  pose.root = [x, y - animal.rig.place('pelvis')[1], z];
  const bones = ['pelvis', 'loin', 'chest', 'neck_low', 'neck', 'head'];
  spine.forEach(([a, h, lean], i) => pose.lay(bones[i], bones[i + 1] ?? animal.skull.at(0.2, 0, -0.03), go(a), h, left(a, lean)));
  const names = ['humerus', 'radius', 'cannon', 'foot', 'femur', 'tibia', 'shank', 'toe'];
  for (const [n] of SIDES) {
    legs[n].forEach(([a, h], i) => {
      const next = i % 4 < 3 ? `${names[i + 1]}_${n}` : tipOf(animal, `${names[i]}_${n}`, 0.03, 0.03);
      pose.lay(`${names[i]}_${n}`, next, go(a), h, [0.75, 0.65, 0]);
    });
  }
  tail.forEach((a, i) => pose.lay(`tail_${i + 1}`, i < 4 ? `tail_${i + 2}` : [0.028, 0.602, -0.168], go(a), i ? 0.022 : 0.06));
};
/** Into the ring: the back half bent. */
const dogTuck = rolling({
  root: [-0.1, 0.13, 0.07],
  spine: [[0, 0.137, 36], [18, 0.142, 34], [38, 0.142, 30], [64, 0.155, 28], [88, 0.16, 22], [106, 0.115, 10]],
  legs: {
    l: [[204, 0.062], [88, 0.036], [100, 0.026], [104, 0.016], [42, 0.115], [165, 0.042], [46, 0.032], [36, 0.02]],
    r: [[198, 0.034], [80, 0.02], [96, 0.018], [102, 0.012], [16, 0.05], [165, 0.028], [40, 0.02], [30, 0.012]],
  },
  tail: [160, 130, 110, 90, 70],
});
/** Down onto its side: the back straight, the head still up. */
const dogTip = rolling({
  root: [-0.27, 0.125, 0],
  spine: [[0, 0.13, 46], [0, 0.137, 45], [2, 0.14, 42], [5, 0.16, 38], [8, 0.165, 30], [12, 0.115, 22]],
  legs: {
    l: [[150, 0.07], [44, 0.04], [48, 0.026], [44, 0.016], [48, 0.12], [142, 0.05], [52, 0.034], [40, 0.02]],
    r: [[158, 0.034], [40, 0.02], [44, 0.018], [42, 0.012], [-14, 0.06], [166, 0.028], [22, 0.02], [16, 0.012]],
  },
  tail: [165, 160, 155, 150, 145],
});
/** On the breastbone, but already to the right of where its paws stood: dogs let themselves down beside their feet. */
const dogBeside = (pose, t, animal) => { dogRest(pose, t, animal); pose.root[0] -= 0.13; };
/** Head up from sleep to see who comes. */
const raising = (sleeping, neck) => (pose, t, animal) => { sleeping(pose, 0, animal); lifted(pose, smoothstep(0, 1, t), neck); };
const dogCurledLook = raising(dogCurl, [[-14, 30, 6], [-14, 34, 6], [-22, 22, -10]]);
const dogSideLook = raising(dogFlat, [[-8, 26, 0], [-6, 32, -20], [4, 16, -34]]);
const dogSit = dogIn('sitting', (pose, t) => {
  const b = 0.5 + 0.5 * wave(t, 5);
  pose.grow('loin', 1 + 0.02 * b, 1 + 0.01 * b).grow('chest', 1 + 0.014 * b);
  pose.add('neck_low', 1.5 * wave(t), 5 * wave(t, 1, 0.2)).add('neck', 1.5 * wave(t, 1, 0.1), 7 * wave(t, 1, 0.22)).add('head', -1.5 * wave(t), 6 * wave(t, 1, 0.26), 3 * wave(t, 1, 0.5));
  pricked(pose, t, [0.18, 0.7], [0.5]);
});
const DOG_LOOKS = [['neck_low', -4, 18, 0], ['neck', -5, 26, 0], ['head', 3, 26, 5]];

const dogMoves = (k) => [
  { name: 'rest', seconds: 8, frames: 48, set: dogStand },
  { name: 'sniff', seconds: 5, frames: 40, set: dogSniff },
  { name: 'low', seconds: 0.7 * Math.sqrt(k), frames: 12, once: true, set: into(dogStand, dogSniff, () => SNIFF_FEET, 0.03) },
  ...pace('walk', WALK_STYLE, dogStand, { seconds: 0.72 * Math.sqrt(k), stride: 0.63 * k, frames: 20, radius: 1.1 * k }),
  ...pace('trot', TROT_STYLE, dogStand, { seconds: 0.48 * Math.sqrt(k), stride: 0.84 * k, frames: 18, radius: 1.5 * k }),
  ...turning(WALK_STYLE, dogStand, { seconds: 0.56 * Math.sqrt(k), stride: 0.63 * k, frames: 14, radius: 1.1 * k, degrees: 78 }),
  ...looks(dogStand, DOG_LOOKS),
];

/** Movements by figure. @type {Record<string, Move[]>} */
export const MOVES = {
  ...cattleMoves('cow', 1), ...cattleMoves('bull', 1.12), ...cattleMoves('calf', 0.74),
  dog: [
    ...dogMoves(1),
    { name: 'sit', seconds: 1.1, frames: 16, once: true, set: through([[0, dogStand], [1, dogSit]]) },
    { name: 'lie', seconds: 1.9, frames: 24, once: true, set: through([[0, dogStand], [0.5, dogSit], [1, dogRest]]) },
    { name: 'curl', seconds: 3, frames: 38, once: true, set: through([[0, dogStand], [0.44, dogRest], [0.72, dogTuck], [1, dogCurl]]) },
    { name: 'side', seconds: 2.8, frames: 36, once: true, set: through([[0, dogStand], [0.46, dogBeside], [0.74, dogTip], [1, dogFlat]]) },
  ],
  dog_lying: [
    { name: 'rest', seconds: 8, frames: 48, set: dogRest },
    { name: 'chin', seconds: 7, frames: 28, set: dogChin },
    ...looks(dogRest, DOG_LOOKS),
  ],
  dog_curled: [{ name: 'rest', seconds: 4.4, frames: 20, set: dogCurl }, { name: 'look', seconds: 0.9, frames: 10, once: true, set: dogCurledLook }],
  dog_side: [{ name: 'rest', seconds: 4, frames: 20, set: dogFlat }, { name: 'look', seconds: 0.9, frames: 10, once: true, set: dogSideLook }],
  dog_sitting: [{ name: 'rest', seconds: 8, frames: 48, set: dogSit }, ...looks(dogSit, DOG_LOOKS)],
  puppy: dogMoves(0.47),
  ...BIRD_MOVES,
};
