// The way of a bird through the air. Seen from above it is made of arcs and straight pieces, like the ways on foot in path.js, with whole circles in it
// if wanted; seen from the side it climbs, keeps its height and sinks. A flock flies one way together, each bird a little beside it.

import { clamp, smoothstep } from '../people/mathx.js';
import { arcs } from './path.js';

const TAU = 2 * Math.PI;
/** Metres between two points of a way, measured on the ground; a little less, so that a whole number of them reaches the end. */
const STEP = 0.5;
/** Metres in which one slope goes over into another where a way is changed. */
const SOFT = 3;

/** The smaller of two values, without a kink where they meet; exact where they are more than `k` apart. */
function lower(a, b, k) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}

/**
 * @typedef {object} Wings how a kind of bird flies; metres, seconds
 * @property {number} start @property {number} cruise @property {number} end speeds
 * @property {number} faster @property {number} slower how quickly it changes between them
 * @property {number} radius of its bends
 * @property {number} up @property {number} down metres that it climbs and sinks on a metre over the ground
 */

export class Flight {
  /** @param {number} most metres that it may be long */
  constructor(most) {
    const n = Math.ceil(most / STEP) + 2;
    for (const name of ['x', 'y', 'z', 'yaw', 'bend']) this[name] = new Float32Array(n);
    /** Points in use, metres over the ground, and where it begins to sink. */
    this.n = 0;
    this.length = 0;
    this.sinks = 0;
    this.at = { x: 0, y: 0, z: 0, yaw: 0, bend: 0, rise: 0 };
  }

  /**
   * Work out a way.
   * @param {{x: number, y: number, z: number, yaw: number}} from yaw: where it flies off to
   * @param {{x: number, y: number, z: number, yaw: number}} to yaw: where it looks when it arrives
   * @param {object} o
   * @param {Wings} o.wings
   * @param {number} o.top height up to which it climbs
   * @param {number} [o.head] @param {number} [o.tail] straight metres at the beginning and at the end
   * @param {number} [o.rounds] whole circles on the way
   * @param {number} [o.which] 0: the shortest way, 1: the second shortest ...
   * @param {number} [o.after] keep so many metres of the way that is there already, see begin(), and go on from there, going over into another slope
   * @returns {boolean} whether there is such a way, neither too long nor too steep
   */
  plan(from, to, { wings, top, head = 1.5, tail = 2, rounds = 0, which = 0, after = 0 }) {
    const { radius } = wings;
    const [sf, cf, st, ct] = [Math.sin(from.yaw), Math.cos(from.yaw), Math.sin(to.yaw), Math.cos(to.yaw)];
    const [dx, dz] = [to.x - st * tail - from.x - sf * head, to.z - ct * tail - from.z - cf * head];
    const it = arcs((dx * sf + dz * cf) / radius, (dx * cf - dz * sf) / radius, to.yaw - from.yaw)[which];
    if (!it) return false;
    const first = it.long[0] * radius + rounds * TAU * radius;
    const last = it.long[2] * radius;
    const second = head + first + it.long[1] * radius; // where the last bend begins
    const length = second + last + tail;
    const k0 = Math.round(after / STEP);
    const n = Math.ceil(length / STEP);
    if (k0 + n + 1 > this.x.length) return false;
    // Metres of height in which it goes over from one slope to another; and how steep it has to be to get up and down at all: birds do not fall from the sky.
    const [round1, round2] = [from, to].map((end) => clamp(0.9 * (top - end.y), 0.05, 4));
    const up = Math.max(wings.up, (to.y + round2 - from.y) / length);
    const down = Math.max(wings.down, (from.y + round2 - to.y) / Math.max(1, length - 1));
    if (up > 1.3 || down > 1.1) return false;
    const h = length / n;
    // Bends begin and end little by little: the heading at a point is the mean over some metres of what it would be with sharp ends. That is a difference of
    // two sums: of how far a bend of `l` metres has turned, added up over the first `s` metres after its beginning.
    const over = Math.min(radius * 0.5, 0.9 * (head + tail));
    const sum = (s, l) => (s <= 0 ? 0 : s < l ? (s * s) / 2 : l * (s - l / 2));
    const [b0, b2] = [it.bends[0] / (radius * over), it.bends[2] / (radius * over)];
    const turned = (s) => {
      const [a, b] = [s - over / 2, s + over / 2];
      return b0 * (sum(b - head, first) - sum(a - head, first)) + b2 * (sum(b - second, last) - sum(a - second, last));
    };
    const straight = from.yaw - turned(0);
    const before = k0 > 0 ? (this.y[k0] - this.y[k0 - 1]) / STEP - up : 0;
    let [x, z, yaw] = [from.x, from.z, straight + turned(-h / 2)];
    for (let k = 0; k <= n; k++) {
      const [i, s] = [k0 + k, k * h];
      const rest = length - s;
      // The heading halfway to the next point, and from the one before.
      const next = straight + turned(s + h / 2);
      this.x[i] = x;
      this.z[i] = z;
      this.yaw[i] = k ? (yaw + next) / 2 : from.yaw;
      this.bend[i] = (next - yaw) / h;
      x += Math.sin(next) * h;
      z += Math.cos(next) * h;
      yaw = next;
      // It jumps up, and comes in flat at the end.
      const climbing = from.y + up * s + (k0 ? before * SOFT * (1 - Math.exp(-s / SOFT)) : 0.35 * (1 - Math.exp(-s / 0.5)));
      const sinking = to.y + down * (rest - 0.9 * (1 - Math.exp(-rest / 0.9)));
      this.y[i] = lower(lower(climbing, top, round1), sinking, round2);
    }
    // What is missing to the end, spread over all of it.
    const e = k0 + n;
    const [mx, my, mz] = [to.x - this.x[e], to.y - this.y[e], to.z - this.z[e]];
    if (Math.hypot(mx, mz) > 0.12 * length) return false;
    const lift = from.y - this.y[k0];
    for (let k = 0; k <= n; k++) {
      const share = k / n;
      this.x[k0 + k] += mx * share;
      this.y[k0 + k] += my * share + lift * (1 - share);
      this.z[k0 + k] += mz * share;
    }
    this.n = e + 1;
    this.length = e * STEP;
    let k = e;
    while (k > k0 && this.y[k] < this.y[k - 1] - 0.004) k--;
    this.sinks = k * STEP;
    return true;
  }

  /** Metres `from` to `after` of another way are the beginning of this one. */
  begin(other, after, from = 0) {
    const [a, b] = [Math.round(from / STEP), Math.round(after / STEP) + 1];
    for (const name of ['x', 'y', 'z', 'yaw', 'bend']) this[name].set(other[name].subarray(a, b));
  }

  /** Place after `s` metres over the ground. @returns {{x: number, y: number, z: number, yaw: number, bend: number, rise: number}} the same object each time */
  point(s) {
    const { at, x, y, z, yaw, bend } = this;
    const f = clamp(s / STEP, 0, this.n - 1);
    const k = Math.min(Math.floor(f), this.n - 2);
    const t = f - k;
    at.x = x[k] + (x[k + 1] - x[k]) * t;
    at.y = y[k] + (y[k + 1] - y[k]) * t;
    at.z = z[k] + (z[k + 1] - z[k]) * t;
    at.yaw = yaw[k] + (yaw[k + 1] - yaw[k]) * t;
    at.bend = bend[k] + (bend[k + 1] - bend[k]) * t;
    at.rise = (y[k + 1] - y[k]) / STEP;
    return at;
  }
}

/** Metres a second after `s` metres of a way: it gets faster from the start and slower towards the end. @param {Wings} w */
export function paceAt(w, s, length) {
  return Math.min(w.cruise, Math.sqrt(w.start * w.start + 2 * w.faster * Math.max(0, s)), Math.sqrt(w.end * w.end + 2 * w.slower * Math.max(0, length - s)));
}

/** In a flock everybody has a place beside the way, other ones where they start, in the air, and where they settle. Shares of the first and the last of them. */
export const leaving = (s) => 1 - smoothstep(0, 14, s);
export const arriving = (rest) => 1 - smoothstep(0, 17, rest);
