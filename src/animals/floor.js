// Nothing goes through the ground. Between two postures, joint by joint, legs would sweep below it: paws while a dog sits down, the lower legs while it
// rolls onto its side, the tail of a cow. Here a pose is put right afterwards: legs that carry are drawn in at shoulder and elbow, or hip and stifle,
// until the foot is up on the ground again; whatever lies down is laid flat along the ground. The trunk stays where it is.

import { clamp, matrixFromQuat, quatFromMatrix, quatMul, smoothstep, vcross, vdot, vnorm, vsub } from '../people/mathx.js';
import { JOINT, PARENT } from './rig.js';

/**
 * Metres that joints keep from the ground because of the flesh around them: [elbow or stifle, carpus or hock, fetlock or ball, tip]; along the neck
 * [its middle, the nape, the muzzle]; and the tail.
 */
const FLESH = Object.freeze({
  cattle: { front: [0.09, 0.048, 0.034, 0.03], hind: [0.07, 0.048, 0.034, 0.03], neck: [0.14, 0.12, 0.05], tail: 0.018 },
  dogs: { front: [0.03, 0.017, 0.014, 0.008], hind: [0.03, 0.022, 0.014, 0.008], neck: [0.07, 0.06, 0.024], tail: 0.012 },
});
const LEGS = [['front', ['humerus', 'radius', 'cannon', 'foot']], ['hind', ['femur', 'tibia', 'shank', 'toe']]];

const times = (a, b) => { const q = [0, 0, 0, 1]; quatMul(a, 0, b, 0, q, 0); return q; };
const back = ([x, y, z, w]) => [-x, -y, -z, w];
/** The shortest turn that takes one direction to another. */
function arc(from, to) {
  const [a, b] = [vnorm(from), vnorm(to)];
  const [x, y, z] = vcross(a, b);
  const w = 1 + vdot(a, b);
  const l = Math.hypot(x, y, z, w);
  return l < 1e-9 ? [0, 0, 0, 1] : [x / l, y / l, z / l, w / l];
}
const about = (axis, angle) => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
const move = new Float64Array(12);
function turned(q, v) {
  matrixFromQuat(q, 0, 0, 0, 0, move, 0);
  return [0, 4, 8].map((r) => move[r] * v[0] + move[r + 1] * v[1] + move[r + 2] * v[2]);
}

/** Bones one after the other, as they are in a solved pose: places and turns in the model, to be changed and written back. */
class Chain {
  /** @param {import('./rig.js').Pose} pose @param {string[]} names @param {number[]} tip end of the last bone in the bind pose */
  constructor(pose, names, tip) {
    this.names = names;
    const joints = names.map((name) => JOINT[name]);
    this.above = PARENT[joints[0]];
    const places = [...names.map((name) => pose.rig.place(name)), tip];
    this.bones = names.map((_, i) => vsub(places[i + 1], places[i]));
    this.turns = joints.map((j) => { const q = [0, 0, 0, 1]; quatFromMatrix(pose.world, j * 12, q, 0); return q; });
    const o = joints[0] * 12;
    this.at = [[pose.world[o + 3], pose.world[o + 7], pose.world[o + 11]]];
    this.changed = false;
    this.#follow(0);
  }

  /** Places of the joints after joint i. */
  #follow(i) {
    for (let k = i; k < this.bones.length; k++) {
      const d = turned(this.turns[k], this.bones[k]);
      this.at[k + 1] = this.at[k].map((v, e) => v + d[e]);
    }
  }

  /**
   * Bone i turns until its end is at least this high; what hangs on it moves along and keeps its direction.
   * @param {number} aside to the left goes a bone that points straight down, and one that slants a little; so much
   */
  lift(i, least, aside = 0) {
    const [a, b] = [this.at[i], this.at[i + 1]];
    if (b[1] >= least) return;
    const v = vsub(b, a);
    const long = Math.hypot(...v);
    const up = clamp(least - a[1], -0.995 * long, 0.995 * long);
    const x = v[0] + aside * Math.max(0, -v[1]);
    const share = Math.sqrt(long * long - up * up) / (Math.hypot(x, v[2]) || 1e-9);
    this.turns[i] = times(arc(v, [x * share, up, v[2] * share]), this.turns[i]);
    this.changed = true;
    this.#follow(i);
  }

  /** The joint after the third bone goes up by `d` metres; the first two bend for it, and the last keeps its direction. */
  draw(d) {
    const [a, b, , c] = this.at;
    const [u, v] = [vsub(a, b), vsub(c, b)];
    const [l, m] = [Math.hypot(...u), Math.hypot(...v)];
    const goal = [c[0], c[1] + d, c[2]];
    const far = clamp(Math.hypot(...vsub(goal, a)), Math.abs(l - m) + 1e-4, l + m - 1e-4);
    const now = Math.acos(clamp(vdot(u, v) / (l * m), -1, 1));
    const then = Math.acos(clamp((l * l + m * m - far * far) / (2 * l * m), -1, 1));
    const axis = vcross(u, v);
    if (Math.hypot(...axis) < 1e-6 * l * m) return;
    const bend = about(vnorm(axis), then - now);
    const end = turned(bend, v).map((e, i) => e + b[i]);
    const swing = arc(vsub(end, a), vsub(goal, a));
    this.turns[0] = times(swing, this.turns[0]);
    for (const i of [1, 2]) this.turns[i] = times(swing, times(bend, this.turns[i]));
    this.changed = true;
    this.#follow(0);
  }

  write(pose) {
    if (!this.changed) return;
    let parent = [0, 0, 0, 1];
    quatFromMatrix(pose.world, this.above * 12, parent, 0);
    this.names.forEach((name, i) => {
      pose.set(name, times(back(parent), this.turns[i]));
      parent = this.turns[i];
    });
  }
}

/**
 * Put a pose right that has been solved. Solve it again afterwards.
 * @param {import('./rig.js').Pose} pose without `aim` or `lay` in legs and tail
 * @param {import('./body.js').Animal} animal @param {number} much 0..1: how strictly
 */
export function keepAbove(pose, animal, much) {
  if (much <= 0) return;
  const { rig } = pose;
  const cattle = animal.fit?.thick !== undefined && animal.kind !== 'dog' && animal.kind !== 'puppy';
  const k = cattle ? animal.fit.thick : animal.size;
  const flesh = FLESH[cattle ? 'cattle' : 'dogs'];
  const least = (now, wanted) => now + (wanted - now) * much;
  // Dogs roll onto their right side: then their legs come out on the left.
  const roll = JOINT.chest * 12 + 4;
  const aside = cattle ? 0 : 1.2 * smoothstep(0.05, 0.4, pose.world[roll]);
  for (const [which, bones] of LEGS) {
    for (const n of ['l', 'r']) {
      const names = bones.map((bone) => `${bone}_${n}`);
      const foot = rig.place(names[3]);
      const chain = new Chain(pose, names, [foot[0], foot[1] - (cattle ? 0.09 : 0.03) * k, foot[2] + (cattle ? 0.05 : 0.03) * k]);
      const [mid, low, ball, tip] = flesh[which].map((v) => v * k);
      // How upright the leg is: then it carries, and its foot belongs on the ground with the sole.
      const line = vsub(chain.at[3], chain.at[0]);
      const upright = smoothstep(0.55, 0.85, -line[1] / Math.hypot(...line));
      const floor = ball + (foot[1] - ball) * upright;
      const sinks = floor - chain.at[3][1];
      if (sinks > 0 && upright > 0) chain.draw(sinks * upright * much);
      [mid, low, ball, tip].forEach((height, i) => { if (chain.at[i + 1][1] < height) chain.lift(i, least(chain.at[i + 1][1], height), aside); });
      chain.write(pose);
    }
  }
  const lying = (names, tip, heights) => {
    const chain = new Chain(pose, names, tip);
    heights.forEach((height, i) => { if (chain.at[i + 1][1] < height * k) chain.lift(i, least(chain.at[i + 1][1], height * k)); });
    chain.write(pose);
  };
  const [end, before] = [rig.place('tail_5'), rig.place('tail_4')];
  lying([1, 2, 3, 4, 5].map((i) => `tail_${i}`), cattle ? [end[0], end[1] - 0.2 * k, end[2]] : end.map((v, d) => v + (v - before[d]) * 0.6), new Array(5).fill(flesh.tail));
  lying(['neck_low', 'neck', 'head'], animal.skull.at(cattle ? 0.4 : 0.2, 0, -0.03), flesh.neck);
}
