// Ways for somebody who only goes forwards and cannot turn on the spot: an arc, a straight piece, an arc (L. E. Dubins, 1957), with straight pieces at both
// ends for setting off and stopping, and bends that begin and end gradually.
//
// Frame as everywhere: yaw 0 looks to +z and grows turning left, so a way that bends to the left has a positive bend.

import { clamp } from '../people/mathx.js';

const TAU = 2 * Math.PI;
const turn = (a) => a - TAU * Math.floor(a / TAU);

/**
 * Arc, straight, arc, for a radius of 1, from the origin, looking ahead, to (ahead, left) with heading `th`: [bend, length] three times and the sum.
 * @returns {Array<{bends: number[], long: number[], sum: number}>} shortest first
 */
export function arcs(ahead, left, th) {
  const d = Math.hypot(ahead, left);
  const phi = d < 1e-9 ? 0 : Math.atan2(left, ahead);
  const [a, b] = [turn(-phi), turn(th - phi)];
  const [sa, sb, ca, cb] = [Math.sin(a), Math.sin(b), Math.cos(a), Math.cos(b)];
  const c = Math.cos(a - b);
  const out = [];
  const add = (bends, t, p, q) => out.push({ bends, long: [t, p, q], sum: t + p + q });
  let p2 = 2 + d * d - 2 * c + 2 * d * (sa - sb);
  if (p2 >= 0) { const h = Math.atan2(cb - ca, d + sa - sb); add([1, 0, 1], turn(h - a), Math.sqrt(p2), turn(b - h)); }
  p2 = 2 + d * d - 2 * c + 2 * d * (sb - sa);
  if (p2 >= 0) { const h = Math.atan2(ca - cb, d - sa + sb); add([-1, 0, -1], turn(a - h), Math.sqrt(p2), turn(h - b)); }
  p2 = -2 + d * d + 2 * c + 2 * d * (sa + sb);
  if (p2 >= 0) { const p = Math.sqrt(p2); const h = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p); add([1, 0, -1], turn(h - a), p, turn(h - b)); }
  p2 = -2 + d * d + 2 * c - 2 * d * (sa + sb);
  if (p2 >= 0) { const p = Math.sqrt(p2); const h = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p); add([-1, 0, 1], turn(a - h), p, turn(b - h)); }
  return out.sort((x, y) => x.sum - y.sum);
}

/** A way in points `STEP` apart. */
export const STEP = 0.1;

export class Way {
  /** @param {number} [most] metres that a way may be long */
  constructor(most = 24) {
    const n = Math.ceil(most / STEP) + 2;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.yaw = new Float64Array(n);
    this.bend = new Float64Array(n);
    /** Points in use, and the length up to the last one. */
    this.n = 0;
    this.length = 0;
    this.at = { x: 0, z: 0, yaw: 0, bend: 0 };
  }

  /**
   * Work out a way.
   * @param {{x: number, z: number, yaw: number}} from @param {{x: number, z: number, yaw: number}} to
   * @param {object} o
   * @param {number} o.radius of the bends, metres
   * @param {number} o.head straight metres at the beginning, for setting off
   * @param {number} o.tail straight metres at the end, for stopping
   * @param {number} o.pace the metres between head and tail are a whole number of these: the end moves on by less than one of them
   * @param {number} [o.soft] metres in which a bend begins or ends
   * @param {number} [o.which] 0: the shortest way, 1: the second shortest ...
   * @returns {boolean} whether there is such a way and it is not too long
   */
  plan(from, to, { radius, head, tail, pace, soft = 0.5, which = 0 }) {
    const [sf, cf, st, ct] = [Math.sin(from.yaw), Math.cos(from.yaw), Math.sin(to.yaw), Math.cos(to.yaw)];
    const [lead, end] = [head + soft / 2, tail + soft / 2];
    const [dx, dz] = [to.x - st * end - from.x - sf * lead, to.z - ct * end - from.z - cf * lead];
    const ahead = (dx * sf + dz * cf) / radius;
    const left = (dx * cf - dz * sf) / radius;
    const it = arcs(ahead, left, to.yaw - from.yaw)[which];
    if (!it) return false;
    const middle = it.sum * radius + soft;
    const steps = Math.ceil(middle / pace - 1e-6);
    const length = head + steps * pace + tail;
    const n = Math.ceil(length / STEP - 1e-9);
    if (n + 1 > this.x.length) return false;
    // Heading as a function of the way, before it is made smooth.
    const [l1, l2] = [lead + it.long[0] * radius, lead + (it.long[0] + it.long[1]) * radius];
    const l3 = lead + it.sum * radius;
    const heading = (s) => (it.bends[0] * clamp(s - lead, 0, l1 - lead) + it.bends[2] * clamp(s - l2, 0, l3 - l2)) / radius;
    this.n = n + 1;
    this.length = length;
    let [x, z, yaw] = [from.x, from.z, from.yaw];
    const bendAt = (s) => (heading(s + soft / 2) - heading(s - soft / 2)) / soft;
    for (let k = 0; k <= n; k++) {
      this.x[k] = x;
      this.z[k] = z;
      this.yaw[k] = yaw;
      this.bend[k] = bendAt(k * STEP);
      // Four small steps to the next point.
      for (let i = 0; i < 4; i++) {
        const b = bendAt((k + (i + 0.5) / 4) * STEP);
        const h = STEP / 4;
        const mid = yaw + (b * h) / 2;
        x += Math.sin(mid) * h;
        z += Math.cos(mid) * h;
        yaw += b * h;
      }
    }
    return true;
  }

  /** Place, heading and bend after `s` metres. @returns {{x: number, z: number, yaw: number, bend: number}} the same object every time */
  point(s) {
    const { at } = this;
    const f = clamp(s, 0, this.length) / STEP;
    const k = Math.min(Math.floor(f), this.n - 2);
    const t = f - k;
    at.x = this.x[k] + (this.x[k + 1] - this.x[k]) * t;
    at.z = this.z[k] + (this.z[k + 1] - this.z[k]) * t;
    at.yaw = this.yaw[k] + (this.yaw[k + 1] - this.yaw[k]) * t;
    at.bend = this.bend[k] + (this.bend[k + 1] - this.bend[k]) * t;
    return at;
  }
}
