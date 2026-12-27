// Going and turning: where the feet are set down, and how they get there.
//
// Feet are planned in the street and not in the animal: a foot stands on one spot while the body goes over it and then swings to the next one, whatever
// the body does meanwhile. So feet do not slide in a bend either, nor when the animal sets off or stops. Everybody who moves an animal has to move it by
// the way of its course and nothing else.
//
// Phases count strides: a foot comes down whenever the phase passes its beat, and stays down for its share of the stride.

import { clamp, smoothstep } from '../people/mathx.js';

/** The heel comes up this many strides before the foot leaves the ground. */
const HEEL = 0.13;
/** Share of a swing after which the foot only goes down: one that still moved on just above the ground would seem to slide. */
const OVER = 0.92;
/** Share of a swing after which it is held level again, long before it lands: else the toe would catch the ground. */
const FLAT = 0.68;

/** Place and heading after `d` metres of a way that bends by `bend` radians per metre: [to the left, ahead, heading]. */
function along(bend, d) {
  const h = bend * d;
  return Math.abs(bend) < 1e-6 ? [0, d, 0] : [(1 - Math.cos(h)) / bend, Math.sin(h) / bend, h];
}

/** Feet that stand on spots in the street and swing from one to the next. Where the spots are is up to those who go straight on or turn. */
class Steps {
  /** Phase of the gait at a moment between 0 and 1. */
  phase(t) {
    return this.from + (this.to - this.from) * t;
  }

  /**
   * Where a foot is at a moment, seen from the body.
   * @param {string} foot 'front_l' ... @param {number} t 0..1
   * @param {[number, number]} rest to the left and ahead: where it stands when the animal stands
   * @param {number} [ahead] how far ahead of that its middle is in the walk
   * @param {number[]} [out]
   * @returns {number[]} to the left, ahead, heading; lift 0..1; tip of the heel 0..1; how far it is in the air 0..1; length of the step in strides; how
   *   much the foot hangs 0..1
   */
  foot(foot, t, rest, ahead = 0, out = [0, 0, 0, 0, 0, 0, 0, 0]) {
    const p = this.phase(t);
    const duty = this.gait.duty[foot.startsWith('front') ? 'front' : 'hind'];
    const beat = this.gait.beat[foot];
    // Swing n leaves the ground at beat + duty + n and ends one stride after the foot last came down.
    const n = Math.floor(p - beat - duty + 1e-9);
    const leaves = (k) => beat + duty + k;
    let q = 1; // how much of the last swing is over
    if (this.made(leaves(n), duty)) q = clamp((p - leaves(n)) / (1 - duty), 0, 1);
    const here = this.here(p);
    const seen = (s) => {
      const [dx, dz] = [s[0] - here[0], s[1] - here[1]];
      const [c, k] = [Math.cos(here[2]), Math.sin(here[2])];
      return [c * dx - k * dz, k * dx + c * dz, s[2] - here[2]];
    };
    const b = this.spot(n + 1, beat, duty, rest, ahead);
    if (q >= 1) {
      const next = leaves(n + 1);
      const s = seen(b);
      out[0] = s[0];
      out[1] = s[1];
      out[2] = s[2];
      out[3] = out[5] = 0;
      out[4] = this.made(next, duty) ? smoothstep(-HEEL, 0, p - next) : 0;
      out[6] = out[7] = 0;
      return out;
    }
    const a = this.spot(n, beat, duty, rest, ahead);
    const e = smoothstep(0, OVER, q); // leaves at rest, and is over its next spot before it touches the ground
    const s = seen([a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e]);
    out[0] = s[0];
    out[1] = s[1];
    out[2] = s[2];
    out[3] = Math.sin(Math.PI * q ** 0.82) ** 1.4;
    out[4] = 1 - smoothstep(0.1, 0.62, q);
    out[5] = Math.sin(Math.PI * q);
    out[6] = Math.hypot(b[0] - a[0], b[1] - a[1]) / this.stride;
    out[7] = Math.sin(Math.PI * Math.min(1, q / FLAT));
    return out;
  }
}

/** Going along a way. */
export class Course extends Steps {
  /**
   * @param {object} o
   * @param {{beat: Record<string, number>, duty: Record<string, number>}} o.gait
   * @param {number} o.stride metres
   * @param {number} [o.bend] radians per metre, positive to the left
   * @param {'steady' | 'start' | 'stop'} [o.kind]
   * @param {number} [o.from] phase at which it begins; 'start' begins with the feet side by side, whatever the phase
   * @param {number} [o.to]
   * @param {number} [o.still] strides before the body begins to move, or after it has stopped
   */
  constructor({ gait, stride, bend = 0, kind = 'steady', from = 0, to = 1, still = 0 }) {
    super();
    Object.assign(this, { gait, stride, bend, kind, from, to, still });
    /** Bend that the trunk goes along with. */
    this.look = bend;
    this.span = to - from - still;
    /** Metres from the beginning to the end. */
    this.length = kind === 'steady' ? stride * (to - from) : (stride * this.span) / 2;
  }

  /** Metres covered by a moment between 0 and 1. */
  way(t) {
    return this.#way(this.phase(clamp(t, 0, 1)));
  }

  /** How much of its walk an animal has got into: 0 standing, 1 walking. */
  much(t) {
    if (this.kind === 'steady') return 1;
    const u = this.#moved(this.phase(t));
    return this.kind === 'start' ? smoothstep(0, 0.9, u) : 1 - smoothstep(0.15, 1, u);
  }

  #moved(p) {
    return clamp((p - this.from - (this.kind === 'start' ? this.still : 0)) / this.span, 0, 1);
  }

  #way(p) {
    if (this.kind === 'steady') return this.stride * (p - this.from);
    const u = this.#moved(p);
    // Speed goes up, or down, like a smooth step.
    const part = u * u * u - (u * u * u * u) / 2;
    return this.stride * this.span * (this.kind === 'start' ? part : u - part);
  }

  /** Where the body would be if it always walked as it does at the end, or did at the beginning: feet are set down for that. */
  #steady(p) {
    return this.kind === 'start' ? this.length + this.stride * (p - this.to) : this.stride * (p - this.from);
  }

  /** Is the swing that begins at phase p made? Not those that would have begun before the start, or would not be over at the stop. */
  made(p, duty) {
    if (this.kind === 'start') return p > this.from - 1e-6;
    if (this.kind === 'stop') return p + 1 - duty < this.to - this.still + 1e-6;
    return true;
  }

  /** Place and heading of the body at a phase. */
  here(p) {
    return along(this.bend, this.#way(p));
  }

  /** Where the foot stands before swing k. */
  spot(k, beat, duty, rest, ahead) {
    let d;
    let forward = rest[1] + ahead;
    if (this.kind === 'start' && !this.made(beat + duty + k - 1, duty)) [d, forward] = [0, rest[1]];
    else if (this.kind === 'stop' && !this.made(beat + duty + k, duty)) [d, forward] = [this.length, rest[1]];
    else d = this.#steady(beat + k + duty / 2);
    const [x, z, h] = along(this.bend, d);
    // In a bend the body lies along it: shoulders and hips are a little to the inside.
    const side = rest[0] + (this.bend * forward * forward) / 2;
    const [c, s] = [Math.cos(h), Math.sin(h)];
    return [x + c * side + s * forward, z - s * side + c * forward, h];
  }
}

/** Turning on the spot, from standing to standing: the body turns about its middle, and the feet follow it one after the other. */
export class Turn extends Steps {
  /**
   * @param {object} o
   * @param {{beat: Record<string, number>, duty: Record<string, number>}} o.gait
   * @param {number} o.stride metres, for comparison: a step this long is a step of the walk
   * @param {number} o.angle radians, positive to the left @param {number} o.look bend that the trunk goes along with
   * @param {number} o.from @param {number} o.to phases of the gait
   */
  constructor({ gait, stride, angle, look, from, to }) {
    super();
    Object.assign(this, { gait, stride, angle, look, from, to, kind: 'turn', bend: 0, length: 0 });
  }

  way() {
    return 0;
  }

  /** Radians turned by a moment between 0 and 1. */
  turned(t) {
    return this.#turned(this.phase(clamp(t, 0, 1)));
  }

  /** The body begins after the first foot has been lifted and is there before the last one is set down; in between it turns evenly. */
  #turned(p) {
    const u = clamp((p - this.from - 0.1) / (this.to - this.from - 0.3), 0, 1);
    const soft = 0.22;
    const v = 1 / (1 - soft);
    if (u < soft) return (this.angle * v * u * u) / (2 * soft);
    if (u > 1 - soft) return this.angle * (1 - (v * (1 - u) ** 2) / (2 * soft));
    return this.angle * v * (u - soft / 2);
  }

  much(t) {
    return 0.8 * smoothstep(0, 0.22, t) * (1 - smoothstep(0.74, 1, t));
  }

  made(p, duty) {
    return p > this.from - 1e-6 && p + 1 - duty < this.to + 1e-6;
  }

  here(p) {
    return [0, 0, this.#turned(p)];
  }

  spot(k, beat, duty, rest) {
    let h = this.#turned(beat + k + duty / 2);
    if (!this.made(beat + duty + k - 1, duty) && beat + duty + k - 1 < this.from) h = 0;
    else if (!this.made(beat + duty + k, duty)) h = this.angle;
    const [c, s] = [Math.cos(h), Math.sin(h)];
    return [c * rest[0] + s * rest[1], c * rest[1] - s * rest[0], h];
  }
}
