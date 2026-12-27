// The skeleton of a four-legged animal and how it is posed.
//
// FRAME as for people: metres, y up, the animal faces +z with its feet on y = 0, its LEFT is +x. BIND POSE: standing square. All
// joint frames are parallel to the axes there, so a turn about x bends a leg or the neck in its plane (positive: what hangs down
// swings backwards), a turn about y looks left (positive), a turn about z leans.
//
// 45 joints, as many as the renderer has room for. Eight of them are helpers in elbows, knees, stifles and hocks that turn half
// as far as the bone below: flesh that hangs on them keeps its volume when the joint is bent.

import { DEG, matMul, matrixFromQuat, openCurve, quatFromMatrix, quatMul, quatNlerp, quatXZY, vcross, vdot, vmad, vnorm } from '../people/mathx.js';

const J = (name, parent) => ({ name, parent });
const LEG = (s) => [
  J(`scapula_${s}`, 'chest'), J(`humerus_${s}`, `scapula_${s}`), J(`radius_${s}`, `humerus_${s}`), J(`cannon_${s}`, `radius_${s}`), J(`foot_${s}`, `cannon_${s}`),
  J(`femur_${s}`, 'pelvis'), J(`tibia_${s}`, `femur_${s}`), J(`shank_${s}`, `tibia_${s}`), J(`toe_${s}`, `shank_${s}`),
  J(`elbow_${s}`, `humerus_${s}`), J(`knee_${s}`, `radius_${s}`), J(`stifle_${s}`, `femur_${s}`), J(`hock_${s}`, `tibia_${s}`),
];
const TREE = [
  J('pelvis', null), J('loin', 'pelvis'), J('chest', 'loin'), J('neck_low', 'chest'), J('neck', 'neck_low'), J('head', 'neck'), J('jaw', 'head'),
  J('ear_l', 'head'), J('ear_r', 'head'), J('tail_1', 'pelvis'), J('tail_2', 'tail_1'), J('tail_3', 'tail_2'), J('tail_4', 'tail_3'), J('tail_5', 'tail_4'),
  ...LEG('l'), ...LEG('r'),
  J('dewlap', 'neck_low'), J('belly', 'loin'), J('hump', 'chest'), J('lids', 'head'), J('udder', 'pelvis'),
];
export const JOINTS = Object.freeze(TREE.map((j) => j.name));
export const JOINT_COUNT = JOINTS.length;
/** @type {Readonly<Record<string, number>>} */
export const JOINT = Object.freeze(Object.fromEntries(JOINTS.map((name, i) => [name, i])));
export const PARENT = Object.freeze(TREE.map((j) => (j.parent === null ? -1 : JOINT[j.parent])));
/** Helpers: joint, and the bone whose bend it shares. */
const HALF = Object.freeze(['l', 'r'].flatMap((s) => [[`elbow_${s}`, `radius_${s}`], [`knee_${s}`, `cannon_${s}`], [`stifle_${s}`, `tibia_${s}`], [`hock_${s}`, `shank_${s}`]]).map(([h, b]) => [JOINT[h], JOINT[b]]));
/** Numbers of a pose in the table. */
export const ROW = JOINT_COUNT * 12;

/** Where the joints are in the bind pose. Places are given for the left side and the middle; helpers sit in the joint they help. */
export class Rig {
  /** @param {Record<string, number[]>} places by joint name without `_l` */
  constructor(places) {
    this.at = new Float64Array(JOINT_COUNT * 3);
    const helper = { elbow: 'radius', knee: 'cannon', stifle: 'tibia', hock: 'shank' };
    JOINTS.forEach((name, j) => {
      const [, base, side] = name.match(/^(.*?)(?:_([lr]))?$/);
      const p = places[name] ?? places[helper[base] ?? base];
      if (!p) throw new Error(`rig: no place for joint "${name}"`);
      this.at.set([side === 'r' ? -p[0] : p[0], p[1], p[2]], j * 3);
    });
  }

  pose() {
    return new Pose(this);
  }

  /** @returns {number[]} place of a joint in the bind pose */
  place(name) {
    const j = JOINT[name] * 3;
    return [this.at[j], this.at[j + 1], this.at[j + 2]];
  }
}

/** A posture. Set turns, then `solve()`, then read `m` (bind -> posed, 12 numbers per joint) or `where(joint)`. */
export class Pose {
  /** @param {Rig} rig */
  constructor(rig) {
    this.rig = rig;
    this.q = new Float64Array(JOINT_COUNT * 4);
    this.size = new Float64Array(JOINT_COUNT * 3);
    this.root = [0, 0, 0];
    this.world = new Float64Array(JOINT_COUNT * 12);
    this.m = new Float64Array(ROW);
    this.aims = new Array(JOINT_COUNT).fill(null);
    /** Turns on top of a posture, null where there is none. @type {Array<Float64Array | null>} */
    this.extra = new Array(JOINT_COUNT).fill(null);
    /** Turns of all joints as they were solved, `extra` included. */
    this.turned = new Float64Array(JOINT_COUNT * 4);
    this.reset();
  }

  reset() {
    this.q.fill(0);
    for (let j = 0; j < JOINT_COUNT; j++) this.q[j * 4 + 3] = 1;
    this.size.fill(1);
    this.root = [0, 0, 0];
    this.aims.fill(null);
    this.extra.fill(null);
    return this;
  }

  /** Turn a joint further, degrees, whatever put it where it is: life on top of a posture. */
  add(name, bend = 0, look = 0, lean = 0) {
    const e = new Float64Array(4);
    quatXZY(bend * DEG, lean * DEG, look * DEG, e, 0);
    const j = JOINT[name];
    if (this.extra[j]) quatMul(this.extra[j].slice(), 0, e, 0, this.extra[j], 0);
    else this.extra[j] = e;
    return this;
  }

  /** Turn a joint relative to its parent, degrees: bend about x, look about y, lean about z. */
  turn(name, bend = 0, look = 0, lean = 0) {
    const j = JOINT[name];
    if (j === undefined) throw new Error(`rig: no joint "${name}"`);
    quatXZY(bend * DEG, lean * DEG, look * DEG, this.q, j * 4);
    this.aims[j] = null;
    return this;
  }

  /** Turn a joint relative to its parent by a quaternion. */
  set(name, q) {
    const j = JOINT[name];
    this.q.set(q, j * 4);
    this.aims[j] = null;
    return this;
  }

  /** Both sides alike: `look` and `lean` are for the left one. */
  both(name, bend = 0, look = 0, lean = 0) {
    return this.turn(`${name}_l`, bend, look, lean).turn(`${name}_r`, bend, -look, -lean);
  }

  /**
   * The bone from this joint to `child`, a joint or a point of the bind pose, points in a direction of the model, whatever its parent
   * does. `side`: where its left side points.
   */
  aim(name, child, direction, side = [1, 0, 0]) {
    const to = typeof child === 'string' ? this.rig.place(child) : child;
    const from = this.rig.place(name);
    const bone = [0, 1, 2].map((d) => to[d] - from[d]);
    this.aims[JOINT[name]] = { bone: vnorm(bone), long: Math.hypot(...bone), direction: vnorm(direction), side, height: null };
    return this;
  }

  /** The same, but `child` comes to lie at height y, in the compass direction [x, z] seen from the joint. For what rests on the ground. */
  lay(name, child, heading, y, side = [1, 0, 0]) {
    this.aim(name, child, [heading[0], 0, heading[1]], side);
    this.aims[JOINT[name]].height = y;
    return this;
  }

  /** Flesh on this joint swells or shrinks about the joint. Children are not affected. */
  grow(name, x, y = x, z = x) {
    this.size.set([x, y, z], JOINT[name] * 3);
    return this;
  }

  solve() {
    const { rig, q, world, m, size } = this;
    for (const [helper, bone] of HALF) quatNlerp([0, 0, 0, 1], 0, q, bone * 4, 0.5, q, helper * 4);
    const local = new Float64Array(12);
    const move = new Float64Array(12);
    const g = new Float64Array(4);
    const inverse = new Float64Array(4);
    for (let j = 0; j < JOINT_COUNT; j++) {
      const p = PARENT[j];
      const [x, y, z] = [0, 1, 2].map((d) => rig.at[j * 3 + d] - (p < 0 ? 0 : rig.at[p * 3 + d]));
      const aim = this.aims[j];
      if (aim) {
        // Turn in the model that takes the bone of the bind pose to the direction wanted, written relative to the parent.
        const from = frame(aim.bone, [1, 0, 0]);
        let { direction } = aim;
        if (aim.height !== null) {
          // Where the joint itself is follows from its parent.
          const o = p * 12;
          const here = p < 0 ? y + this.root[1] : world[o + 4] * x + world[o + 5] * y + world[o + 6] * z + world[o + 7];
          const drop = Math.max(-0.98, Math.min(0.98, (aim.height - here) / aim.long));
          const flat = Math.sqrt(1 - drop * drop);
          direction = [direction[0] * flat, drop, direction[2] * flat];
        }
        const to = frame(direction, aim.side);
        const turn = [0, 1, 2].flatMap((r) => [...[0, 1, 2].map((c) => to[0][r] * from[0][c] + to[1][r] * from[1][c] + to[2][r] * from[2][c]), 0]);
        quatFromMatrix(turn, 0, g, 0);
        if (p >= 0) {
          quatFromMatrix(world, p * 12, inverse, 0);
          for (let e = 0; e < 3; e++) inverse[e] = -inverse[e];
          quatMul(inverse, 0, g, 0, q, j * 4);
        } else q.set(g, j * 4);
      }
      const extra = this.extra[j];
      if (extra) {
        g.set(q.subarray(j * 4, j * 4 + 4));
        quatMul(g, 0, extra, 0, q, j * 4);
      }
      if (aim || extra) for (const [helper, b] of HALF) if (b === j) this.#helper(helper, j, local, move);
      matrixFromQuat(q, j * 4, x, y, z, local, 0);
      for (let e = j * 4; e < j * 4 + 4; e++) this.turned[e] = q[e];
      if (extra) q.set(g, j * 4);
      if (p < 0) {
        world.set(local, 0);
        for (let d = 0; d < 3; d++) world[d * 4 + 3] += this.root[d];
      } else matMul(world, p * 12, local, 0, world, j * 12);
    }
    for (let j = 0; j < JOINT_COUNT; j++) {
      const [sx, sy, sz] = [size[j * 3], size[j * 3 + 1], size[j * 3 + 2]];
      const [x, y, z] = [rig.at[j * 3], rig.at[j * 3 + 1], rig.at[j * 3 + 2]];
      for (let r = 0; r < 12; r += 4) {
        const [a, b, c] = [world[j * 12 + r] * sx, world[j * 12 + r + 1] * sy, world[j * 12 + r + 2] * sz];
        m[j * 12 + r] = a;
        m[j * 12 + r + 1] = b;
        m[j * 12 + r + 2] = c;
        m[j * 12 + r + 3] = world[j * 12 + r + 3] - a * x - b * y - c * z;
      }
    }
    return this;
  }

  /** Between two solved poses, joint by joint. Bends of the legs are better worked out afterwards, see limbs.js. */
  mix(a, b, t) {
    this.reset();
    for (let j = 0; j < JOINT_COUNT * 4; j += 4) quatNlerp(a.q, j, b.q, j, t, this.q, j);
    this.root = a.root.map((v, d) => v + (b.root[d] - v) * t);
    for (let e = 0; e < JOINT_COUNT * 3; e++) this.size[e] = a.size[e] + (b.size[e] - a.size[e]) * t;
    return this;
  }

  /** What there is to say about a solved pose, for `mix` and `between`. */
  snapshot() {
    return { q: this.turned.slice(), root: [...this.root], size: this.size.slice() };
  }

  /**
   * A pose on the way from one to another and on to a third, without a stop at those in between.
   * @param {Array<{at: number, shot: {q: Float64Array, root: number[], size: Float64Array}}>} keys
   */
  static between(keys) {
    const n = JOINT_COUNT * 4;
    // A quaternion and its negative are the same turn: take the one that is closer to the one before.
    const q = keys.map(({ shot }) => shot.q.slice());
    for (let k = 1; k < q.length; k++) {
      for (let j = 0; j < n; j += 4) {
        const d = q[k][j] * q[k - 1][j] + q[k][j + 1] * q[k - 1][j + 1] + q[k][j + 2] * q[k - 1][j + 2] + q[k][j + 3] * q[k - 1][j + 3];
        if (d < 0) for (let e = 0; e < 4; e++) q[k][j + e] = -q[k][j + e];
      }
    }
    const curve = (get) => openCurve(keys.map((key, k) => [key.at, get(key.shot, k)]));
    const turns = Array.from({ length: n }, (_, e) => curve((_shot, k) => q[k][e]));
    const roots = [0, 1, 2].map((d) => curve((shot) => shot.root[d]));
    const sizes = Array.from({ length: JOINT_COUNT * 3 }, (_, e) => curve((shot) => shot.size[e]));
    return (pose, t) => {
      pose.reset();
      for (let j = 0; j < n; j += 4) {
        const v = [turns[j](t), turns[j + 1](t), turns[j + 2](t), turns[j + 3](t)];
        const l = Math.hypot(...v);
        for (let e = 0; e < 4; e++) pose.q[j + e] = v[e] / l;
      }
      pose.root = roots.map((c) => c(t));
      sizes.forEach((c, e) => (pose.size[e] = c(t)));
    };
  }

  /** A helper joint comes before or after its bone in the order: work it out again when the bone was aimed. */
  #helper(helper, bone, local, move) {
    const { rig, q, world } = this;
    quatNlerp([0, 0, 0, 1], 0, q, bone * 4, 0.5, q, helper * 4);
    const p = PARENT[helper];
    const [x, y, z] = [0, 1, 2].map((d) => rig.at[helper * 3 + d] - rig.at[p * 3 + d]);
    matrixFromQuat(q, helper * 4, x, y, z, local, 0);
    matMul(world, p * 12, local, 0, move, 0);
    world.set(move, helper * 12);
  }

  /** Where a joint is in the pose. */
  where(name) {
    const j = JOINT[name] * 12;
    return [this.world[j + 3], this.world[j + 7], this.world[j + 11]];
  }

  /** Where a point of the bind pose goes that is fixed to a joint. */
  carry(name, p) {
    const o = JOINT[name] * 12;
    const { m } = this;
    return [0, 4, 8].map((r) => m[o + r] * p[0] + m[o + r + 1] * p[1] + m[o + r + 2] * p[2] + m[o + r + 3]);
  }
}

/** Axes of a bone: along it, its left side, and the third. */
function frame(along, side) {
  const x = vnorm(vmad(side, along, -vdot(side, along)));
  return [along, x, vcross(along, x)];
}

/**
 * Matrices from one posture to another, for a mesh modelled in the first: a * inverse(b).
 * @param {ArrayLike<number>} a @param {ArrayLike<number>} b both bind -> posed @param {Float32Array | Float64Array} out @param {number} at
 */
export function between(a, b, out, at) {
  for (let j = 0; j < JOINT_COUNT * 12; j += 12) {
    const [m00, m01, m02, tx, m10, m11, m12, ty, m20, m21, m22, tz] = [b[j], b[j + 1], b[j + 2], b[j + 3], b[j + 4], b[j + 5], b[j + 6], b[j + 7], b[j + 8], b[j + 9], b[j + 10], b[j + 11]];
    const c00 = m11 * m22 - m12 * m21;
    const c01 = m02 * m21 - m01 * m22;
    const c02 = m01 * m12 - m02 * m11;
    const det = m00 * c00 + m10 * c01 + m20 * c02;
    const i = [c00 / det, c01 / det, c02 / det, 0, (m12 * m20 - m10 * m22) / det, (m00 * m22 - m02 * m20) / det, (m02 * m10 - m00 * m12) / det, 0, (m10 * m21 - m11 * m20) / det, (m01 * m20 - m00 * m21) / det, (m00 * m11 - m01 * m10) / det, 0];
    for (let r = 0; r < 3; r++) i[r * 4 + 3] = -(i[r * 4] * tx + i[r * 4 + 1] * ty + i[r * 4 + 2] * tz);
    for (let r = 0; r < 12; r += 4) {
      for (let c = 0; c < 4; c++) out[at + j + r + c] = a[j + r] * i[c] + a[j + r + 1] * i[c + 4] + a[j + r + 2] * i[c + 8] + (c === 3 ? a[j + r + 3] : 0);
    }
  }
  return out;
}
