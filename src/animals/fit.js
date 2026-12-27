// One animal made from the shape of another of its kind: a bull and a calf from the cow, a puppy from the dog. Everything is described
// once, for the grown female; a Fit says how much longer the legs, how much deeper the trunk, how large the head is.
//
// Heights are stretched in two pieces, below and above the elbow, because young animals stand on long legs under a small body. The head is
// scaled by itself in the frame of its Skull.

/** @typedef {[number, number, number]} Triple */

export class Fit {
  /**
   * @param {object} [o]
   * @param {number} [o.girdle]  height of the elbows of the animal it is described for, metres
   * @param {number} [o.leg]     how much longer the legs are below that
   * @param {number} [o.thick]   how much thicker they are
   * @param {Triple} [o.trunk]   the same for the trunk: width, height, length
   * @param {Triple} [o.head]    for the head: width, length from poll to muzzle, depth
   */
  constructor({ girdle = 0.5, leg = 1, thick = 1, trunk = [1, 1, 1], head = [1, 1, 1] } = {}) {
    Object.assign(this, { girdle, leg, thick, trunk, head });
  }

  /** Height that belongs to a height of the animal described. */
  y(y) {
    return y <= this.girdle ? y * this.leg : this.girdle * this.leg + (y - this.girdle) * this.trunk[1];
  }

  /** Place that belongs to a place of the animal described. */
  at([x, y, z]) {
    return [x * this.trunk[0], this.y(y), z * this.trunk[2]];
  }

  /** And back. */
  back([x, y, z]) {
    const knee = this.girdle * this.leg;
    return [x / this.trunk[0], y <= knee ? y / this.leg : this.girdle + (y - knee) / this.trunk[1], z / this.trunk[2]];
  }

  /** Joints of the bind pose; those of the head are given in the frame of the fitted skull already. */
  places(joints, headed) {
    return Object.fromEntries(Object.entries(joints).map(([name, p]) => [name, headed.includes(name) ? p : this.at(p)]));
  }
}

const mean = (s) => Math.cbrt(s[0] * s[1] * s[2]);
/** Growth of a length that lies in a direction. */
const along = ([x, y, z], s) => Math.hypot(x * s[0], y * s[1], z * s[2]) / Math.hypot(x, y, z);

/**
 * Takes lumps of clay described for one animal and puts them where the other has them.
 * @param {import('./clay.js').Clay} clay @param {Fit} fit @param {import('./skull.js').Skull} skull
 * @param {{heads: number[], legs: number[], joint: number}} o numbers of the parts that belong to the head (their places are given by `skull` and stay)
 *   and to the legs; joint: that of the head
 */
export function fitted(clay, fit, skull, { heads, legs, joint }) {
  const headed = (part, hold) => heads.includes(part) || (hold && hold[0][0] === joint);
  const sizes = (part) => (legs.includes(part) ? [fit.thick, fit.leg, fit.thick] : fit.trunk);
  /** Growth of a radius of a lump on the head: the three axes of the skull have their own. */
  const onHead = (axis) => {
    const [s, d] = [axis[1] * skull.along[1] + axis[2] * skull.along[2], axis[1] * skull.up[1] + axis[2] * skull.up[2]];
    return Math.hypot(axis[0] * fit.head[0], s * fit.head[1], d * fit.head[2]) / Math.hypot(...axis);
  };
  const UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const lump = (o, part, hold) => {
    const head = headed(part, hold);
    const s = sizes(part);
    return { ...o, at: head ? o.at : fit.at(o.at), r: o.r.map((r, i) => r * (head ? onHead((o.axes ?? UNIT)[i]) : along((o.axes ?? UNIT)[i], s))) };
  };
  return {
    clay,
    loft(stations, o) {
      const head = headed(o.part, null);
      const s = head ? fit.head : sizes(o.part);
      const [wide, tall, all] = [s[0], head ? onHead(o.up) : along(o.up, s), mean(s)];
      clay.loft(stations.map((q) => ({ ...q, at: head ? q.at : fit.at(q.at), w: q.w * wide, up: q.up * tall, down: q.down * tall })),
        { ...o, soft: o.soft * all, step: o.step * all, cap: o.cap.map((c) => c * all) });
      return this;
    },
    ball(o) {
      clay.ball({ ...lump(o, o.part, o.hold), soft: (o.soft ?? 0.014) * mean(headed(o.part, o.hold) ? fit.head : sizes(o.part)) });
      return this;
    },
    dent(o) {
      clay.dent({ ...lump(o, undefined, o.hold), depth: o.depth * mean(headed(undefined, o.hold) ? fit.head : fit.trunk) });
      return this;
    },
  };
}
