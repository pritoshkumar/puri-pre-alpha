// The skeleton of a bird: sixteen joints, the first of the 45 that a pose has room for. Frame, bind pose and turns are those of rig.js: metres, y up, the
// bird faces +z, its LEFT is +x; a turn about x lowers the bill (what hangs down swings backwards), one about y looks left, one about z lifts the left side.

import { DEG, clamp, matMul, matrixFromQuat, quatXZY } from '../people/mathx.js';
import { ROW } from './rig.js';

const SIDES = ['l', 'r'];
const TREE = [
  ['body', null], ['neck', 'body'], ['head', 'neck'], ['tail', 'body'],
  ...SIDES.flatMap((s) => [[`fan_${s}`, 'tail'], [`arm_${s}`, 'body'], [`hand_${s}`, `arm_${s}`], [`thigh_${s}`, 'body'], [`shank_${s}`, `thigh_${s}`], [`foot_${s}`, `shank_${s}`]]),
];
const COUNT = TREE.length;
/** @type {Readonly<Record<string, number>>} */
export const BONE = Object.freeze(Object.fromEntries(TREE.map(([name], j) => [name, j])));
const PARENT = TREE.map(([, parent]) => (parent === null ? -1 : BONE[parent]));

/** Where the joints of a bird are in its bind pose. Places are given for the left side and the middle. */
export class BirdRig {
  /** @param {Record<string, number[]>} places by joint name without `_l` */
  constructor(places) {
    this.at = new Float64Array(COUNT * 3);
    TREE.forEach(([name], j) => {
      const [, base, side] = name.match(/^(.*?)(?:_([lr]))?$/);
      const p = places[base];
      if (!p) throw new Error(`bird: no place for joint "${name}"`);
      this.at.set([side === 'r' ? -p[0] : p[0], p[1], p[2]], j * 3);
    });
  }

  pose() {
    return new BirdPose(this);
  }
}

/** A posture. Set turns and feet, then `solve()`, then read `m`: bind -> posed, 12 numbers per joint. */
export class BirdPose {
  /** @param {BirdRig} rig */
  constructor(rig) {
    this.rig = rig;
    this.turns = new Float64Array(COUNT * 3);
    this.world = new Float64Array(COUNT * 12);
    this.m = new Float64Array(ROW);
    this.root = [0, 0, 0];
    /** Where the feet stand, by side: [x, y, z, pitch in degrees], relative to where they are in the bind pose; null: the leg follows its turns. */
    this.feet = { l: null, r: null };
    this.reset();
  }

  reset() {
    this.turns.fill(0);
    this.root = [0, 0, 0];
    this.feet.l = this.feet.r = null;
    return this;
  }

  /** Turn a joint relative to its parent, degrees: bend about x, look about y, lean about z. */
  turn(name, bend = 0, look = 0, lean = 0) {
    const j = BONE[name];
    if (j === undefined) throw new Error(`bird: no joint "${name}"`);
    this.turns.set([bend * DEG, look * DEG, lean * DEG], j * 3);
    return this;
  }

  /** Both sides alike: `look` and `lean` are for the left one. */
  both(name, bend = 0, look = 0, lean = 0) {
    return this.turn(`${name}_l`, bend, look, lean).turn(`${name}_r`, bend, -look, -lean);
  }

  /** The foot stands there, whatever the body does: the leg follows. @param {'l' | 'r'} side @param {number} pitch degrees, toes down */
  stand(side, x = 0, y = 0, z = 0, pitch = 0) {
    this.feet[side] = [x, y, z, pitch];
    return this;
  }

  solve() {
    const { rig: { at }, turns, world, m, root } = this;
    const q = new Float64Array(4);
    const local = new Float64Array(12);
    for (let j = 0; j < COUNT; j++) {
      const name = TREE[j][0];
      const p = PARENT[j];
      const side = name.slice(-1);
      if (/^(shank|foot)/.test(name) && this.feet[side]) continue; // done with the thigh
      if (name.startsWith('thigh') && this.feet[side]) {
        this.#leg(side, j);
        continue;
      }
      const o = j * 3;
      quatXZY(turns[o], turns[o + 2], turns[o + 1], q, 0);
      const from = p < 0 ? [0, 0, 0] : [at[p * 3], at[p * 3 + 1], at[p * 3 + 2]];
      matrixFromQuat(q, 0, at[o] - from[0], at[o + 1] - from[1], at[o + 2] - from[2], local, 0);
      if (p < 0) {
        for (let d = 0; d < 3; d++) local[d * 4 + 3] += root[d];
        world.set(local, j * 12);
      } else matMul(world, p * 12, local, 0, world, j * 12);
    }
    for (let j = 0; j < COUNT; j++) {
      const o = j * 12;
      const [x, y, z] = [at[j * 3], at[j * 3 + 1], at[j * 3 + 2]];
      for (let r = 0; r < 12; r += 4) {
        for (let c = 0; c < 3; c++) m[o + r + c] = world[o + r + c];
        m[o + r + 3] = world[o + r + 3] - world[o + r] * x - world[o + r + 1] * y - world[o + r + 2] * z;
      }
    }
    return this;
  }

  /** Two bones between the hip, which moves with the body, and a foot that stands: the joint between them points backwards. */
  #leg(side, thigh) {
    const { rig: { at }, world } = this;
    const [shank, foot] = [BONE[`shank_${side}`], BONE[`foot_${side}`]];
    const place = (j) => [at[j * 3], at[j * 3 + 1], at[j * 3 + 2]];
    const [k0, h0, f0] = [place(thigh), place(shank), place(foot)];
    const [dx, dy, dz, pitch] = this.feet[side];
    const f = [f0[0] + dx, f0[1] + dy, f0[2] + dz];
    const b = PARENT[thigh];
    const k = [0, 4, 8].map((r) => world[b * 12 + r] * (k0[0] - at[b * 3]) + world[b * 12 + r + 1] * (k0[1] - at[b * 3 + 1]) + world[b * 12 + r + 2] * (k0[2] - at[b * 3 + 2]) + world[b * 12 + r + 3]);
    // The plane of the leg leans sideways with the way from hip to foot; in it, angles are measured from straight down, forwards positive.
    const aside = (p, q) => Math.atan2(q[0] - p[0], p[1] - q[1]);
    const lean = aside(k, f);
    const angle = (p, q) => Math.atan2(q[2] - p[2], Math.hypot(q[0] - p[0], q[1] - p[1]));
    const long = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const [upper, lower] = [long(k0, h0), long(h0, f0)];
    const reach = clamp(long(k, f), Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4);
    const open = Math.acos(clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1));
    const a = angle(k, f) - open;
    const [s, c] = [Math.sin(lean), Math.cos(lean)];
    const down = (n, w) => [n * s, -n * c, w];
    const h = down(upper * Math.cos(a), upper * Math.sin(a)).map((v, d) => v + k[d]);
    const t = angle(h, f);
    const tilt = lean - aside(k0, f0);
    const put = (j, p, turn, by) => {
      const [sn, cs] = [Math.sin(turn), Math.cos(turn)];
      const [sl, cl] = [Math.sin(by), Math.cos(by)];
      // Rz(by) * Rx(turn)
      world.set([cl, -sl * cs, sl * sn, p[0], sl, cl * cs, -cl * sn, p[1], 0, sn, cs, p[2]], j * 12);
    };
    put(thigh, k, angle(k0, h0) - a, tilt);
    put(shank, h, angle(h0, f0) - t, tilt);
    put(foot, reach < long(k, f) - 1e-3 ? down(lower * Math.cos(t), lower * Math.sin(t)).map((v, d) => v + h[d]) : f, pitch * DEG, 0);
  }
}
