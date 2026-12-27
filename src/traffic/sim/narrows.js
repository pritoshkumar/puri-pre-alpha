// Something that lies in a street for a while, a cow or a bicycle, takes part of its width away. Drivers share the rest as if
// the middle of the road had moved away from it: each direction keeps a strip of its own, and where there is room for only
// one vehicle the two directions take turns. If they kept to the usual middle, whoever has it on his side would have to wait
// for a long gap in the oncoming traffic, and a busy road has none.
//
// Places across a street are measured from its middle, to the left as seen from the lane in question.

import { OBSTACLE } from './bodies.js';
import { CLASSES } from './network.js';

const { abs, clz32, cos, max, min, round, sin, sqrt } = Math;

const RESTS = 1.5; // s after which something that does not move counts,
const MOVED = 0.3; // m from where it was when it does move
const LOOK = 10; // steps between two looks at that
const CLOSE = 8; // m along the street between two such things that are passed in one go
const BERTH = 0.6; // m to keep beside them if there is room for that,
const LEAST = 0.15; // and at least
const SPARE = 0.22; // m that a vehicle needs besides its own width
const AMPLE = 2.8; // m for one direction, if there is so much for both
const SLOPE = 0.25; // m that the middle moves across the street per metre along it,
const ALONG = 3; // m before and after them
const TURN = 8; // s for which one direction may go on while somebody waits at the other end
const COMING = 25; // m before a narrow place in which somebody counts as coming,
const ARRIVED = 1.5; // and as having arrived there

/** What a lane loses, by sample: Infinity where everything is as usual. Like roomL, roomR and off measured from its line. */
class Narrow {
  constructor(n) {
    const f = () => new Float64Array(n + 1).fill(Infinity);
    this.left = f();
    this.right = f();
    this.own = f();
    this.near = f(); // m along the street to what `own` is because of
    /** @type {Gate[]} */
    this.gates = [];
  }
}

/** A place where only one vehicle gets through at a time; index 0 and 1: the two directions. */
class Gate {
  constructor(lanes, lines, ends) {
    this.lanes = lanes;
    this.lines = lines; // where one waits, m along the lane,
    this.ends = ends; // and where one is through
    this.turn = -1; // whose turn it is,
    this.since = 0;
    this.open = true; // and whether others may still follow
    /** Who has come to the lines, the first one first. @type {import('./simulation.js').Vehicle[][]} */
    this.queues = [[], []];
  }
}

const cut = (g, from, to) => (g.to <= from || g.from >= to ? [] : [{ from: max(g.from, from), to: min(g.to, to), r: g.r && g.from >= from, l: g.l && g.to <= to }]);

/** What vehicles can use of a gap, at a distance from what lies at its sides; null if that is less than `need`. */
function strip({ from, to, r, l }, need) {
  const sides = Number(r) + Number(l);
  const spare = to - from - need;
  if (spare < sides * LEAST) return null;
  const berth = sides ? min(BERTH, spare / sides) : 0;
  return { from: r ? from + berth : from, to: l ? to - berth : to };
}

export class Narrows {
  /** @param {import('./simulation.js').Simulation} sim */
  constructor(sim) {
    this.sim = sim;
    /** What does not move, by the number of its body. @type {Map<number, {x: number, z: number, since: number, on: object[] | null}>} */
    this.lying = new Map();
    this.lanes = []; // those with a `narrow`
    this.shut = []; // those closed to some
    /** @type {Gate[]} */
    this.gates = [];
  }

  step() {
    if (this.sim.steps % LOOK === 0) this.#look();
    for (const g of this.gates) this.#pass(g);
  }

  /** It is known of body i that it will not move. */
  stays(i) {
    const { x, z } = this.sim.bodies;
    this.lying.set(i, { x: x[i], z: z[i], since: -Infinity, on: null });
  }

  /** Has something come to lie in a street, or left it? */
  #look() {
    const { sim, lying } = this;
    const { bodies: b, time } = sim;
    let changed = false;
    for (const [i, it] of lying) {
      if (b.kind[i] === OBSTACLE) continue;
      changed ||= it.on !== null;
      lying.delete(i);
    }
    for (const i of sim.obstacles.values()) {
      const it = lying.get(i);
      if (it === undefined || abs(b.x[i] - it.x) + abs(b.z[i] - it.z) > MOVED) {
        changed ||= it !== undefined && it.on !== null;
        lying.set(i, { x: b.x[i], z: b.z[i], since: time, on: null });
      } else if (it.on === null && time - it.since > RESTS) {
        it.on = this.#streets(i);
        changed = true;
      }
    }
    if (changed) this.#lay();
  }

  /** The streets it lies on, one lane of each, with what it takes up there: from u0 to u1 along the street, `from` to `to` across it. */
  #streets(i) {
    const { bodies: b } = this.sim;
    const [x, z] = [b.x[i], b.z[i]];
    const out = [];
    for (const lane of this.sim.lanesAround(x, z, 12)) {
      if (lane.dir < 0 && lane.opposite !== null) continue;
      let best = 400;
      let at = -1;
      for (let k = 0; k <= lane.n; k++) {
        const d = (x - lane.x[k]) ** 2 + (z - lane.z[k]) ** 2;
        if (d < best) [best, at] = [d, k];
      }
      if (at < 0) continue;
      const [sn, cs] = [sin(lane.yaw[at]), cos(lane.yaw[at])];
      const [dx, dz] = [x - lane.x[at], z - lane.z[at]];
      const ahead = dx * sn + dz * cs;
      const left = dx * cs - dz * sn;
      const c = abs(b.sin[i] * sn + b.cos[i] * cs);
      const s = sqrt(max(0, 1 - c * c));
      const along = b.hl[i] * c + b.hw[i] * s;
      const across = b.hl[i] * s + b.hw[i] * c;
      if (abs(ahead) > along + lane.step || left - across > lane.roomL[at] || left + across < -lane.roomR[at]) continue;
      const u = lane.u[at] + ahead;
      const middle = lane.off[at];
      out.push({ lane, u0: u - along, u1: u + along, from: left - across + middle, to: left + across + middle });
    }
    return out;
  }

  /** Work out anew how the streets are shared. */
  #lay() {
    for (const lane of this.lanes) lane.narrow = null;
    for (const lane of this.shut) lane.shut = 0;
    this.shut.length = 0;
    const before = this.gates;
    this.lanes = [];
    this.gates = [];
    const streets = new Map();
    for (const { on } of this.lying.values()) {
      for (const p of on ?? []) {
        if (!streets.has(p.lane)) streets.set(p.lane, []);
        streets.get(p.lane).push(p);
      }
    }
    for (const [lane, all] of streets) {
      all.sort((p, q) => p.u0 - q.u0);
      for (let i = 0; i < all.length; ) {
        const group = [all[i++]];
        let end = group[0].u1;
        for (; i < all.length && all[i].u0 < end + CLOSE; i++) {
          group.push(all[i]);
          end = max(end, all[i].u1);
        }
        this.#share(lane, group, group[0].u0, end);
      }
    }
    for (const g of this.gates) {
      const old = before.find((o) => o.lanes[0] === g.lanes[0] && abs(o.lines[0] - g.lines[0]) < CLOSE);
      if (old) [g.turn, g.since, g.queues] = [old.turn, old.since, old.queues];
    }
    for (const v of this.sim.live) if (v.mode === 'ride') this.follow(v.track);
    if (this.shut.length > 0) this.sim.crossings.avoid(this.sim.live);
  }

  /** Nobody wider than size class k gets through, or with k = -1 nobody at all: they go another way. */
  #close(lane, other, k) {
    for (const l of [lane, other]) {
      if (l === null) continue;
      const bits = l.allow & ~((1 << (k + 1)) - 1);
      if (bits === 0) continue;
      if (l.shut === 0) this.shut.push(l);
      l.shut |= bits;
    }
  }

  /** Who goes where past a group of things that lie between u0 and u1? */
  #share(lane, group, u0, u1) {
    const other = lane.oneway ? null : lane.opposite;
    let [left, right] = [Infinity, Infinity]; // how far the carriageway reaches
    for (let i = 0; i <= lane.n; i++) {
      if (lane.u[i] < u0 - 1.5 || lane.u[i] > u1 + 1.5) continue;
      left = min(left, lane.roomL[i] + lane.off[i]);
      right = min(right, lane.roomR[i] - lane.off[i]);
    }
    if (left === Infinity) return;
    // What is free, from the right to the left; r, l: does something lie at that side of it?
    const gaps = [];
    let from = -right;
    let r = false;
    for (const p of group.sort((a, b) => a.from - b.from)) {
      if (p.from > from) gaps.push({ from, to: min(p.from, left), r, l: true });
      if (p.to > from) [from, r] = [p.to, true];
    }
    if (left > from) gaps.push({ from, to: left, r, l: false });

    const widest = 31 - clz32(lane.allow | (other === null ? 0 : other.allow) | 2);
    const bend = (a, b) => {
      this.#bend(lane, u0, u1, ...a);
      if (other !== null) this.#bend(other, other.total - u1, other.total - u0, -b[0], -b[2], -b[1]);
    };
    for (let k = widest; k >= -1; k--) {
      if (k < 0) {
        this.#close(lane, other, -1);
        return;
      }
      const need = CLASSES[k].span + SPARE;
      const fit = (list) => list.map((g) => strip(g, need)).filter((s) => s !== null);
      const all = fit(gaps);
      if (all.length === 0) continue;
      this.#close(lane, other, k);
      if (other === null) {
        bend([0, all[0].from, all.at(-1).to]);
        return;
      }
      const mine = fit(gaps.flatMap((g) => cut(g, 0, left)));
      const theirs = fit(gaps.flatMap((g) => cut(g, -right, 0)));
      if (mine.length > 0 && theirs.length > 0) {
        bend([0, mine[0].from, mine.at(-1).to], [0, theirs[0].from, theirs.at(-1).to]);
        return;
      }
      if (all.length > 1) {
        // Each direction on its side of one of these things, the one closest to the middle.
        let t = 1;
        const middle = (j) => abs(all[j - 1].to + all[j].from);
        for (let j = 2; j < all.length; j++) if (middle(j) < middle(t)) t = j;
        const m = min(all[t].from, max(all[t - 1].to, 0));
        bend([m, all[t].from, all.at(-1).to], [m, all[0].from, all[t - 1].to]);
        return;
      }
      const both = strip(gaps.find((g) => strip(g, need) !== null), 2 * need);
      if (both !== null) {
        const share = min(AMPLE, (both.to - both.from) / 2);
        const m = min(both.to - share, max(both.from + share, 0));
        bend([m, m, both.to], [m, both.from, m]);
        return;
      }
      // One at a time.
      const [one] = all;
      bend([min(0, one.from), one.from, one.to], [max(0, one.to), one.from, one.to]);
      const before = ALONG + 1 + max(0, need - one.to, need + one.from) / SLOPE;
      const at = (l, u) => min(l.n, max(0, round(((u - l.u[0]) / (l.u[l.n] - l.u[0])) * l.n))) * l.step;
      const gate = new Gate([lane, other], [at(lane, u0 - before), at(other, other.total - u1 - before)], [at(lane, u1 + 1), at(other, other.total - u0 + 1)]);
      lane.narrow.gates.push(gate);
      other.narrow.gates.push(gate);
      this.gates.push(gate);
      return;
    }
  }

  /** Vehicles on this lane keep between `from` and `to` beside what lies from u0 to u1; m: where the middle of the road is there. */
  #bend(lane, u0, u1, m, from, to) {
    if (lane.narrow === null) {
      lane.narrow = new Narrow(lane.n);
      this.lanes.push(lane);
    }
    const { left, right, own, near } = lane.narrow;
    for (let i = 0; i <= lane.n; i++) {
      const u = lane.u[i];
      const middle = lane.off[i];
      const d = max(0, u0 - u, u - u1);
      if (d <= 1 || u < u0) {
        // Before it, like a funnel, so that they come over in time.
        const more = SLOPE * max(0, d - 1);
        left[i] = min(left[i], to - middle + more);
        right[i] = min(right[i], middle - from + more);
      }
      const back = SLOPE * max(0, d - ALONG);
      if (m === 0 || back >= abs(m) || d >= near[i]) continue;
      near[i] = d;
      own[i] = middle - (m < 0 ? m + back : m - back);
    }
  }

  /** The same for the track of a ride that leads over such lanes. */
  follow(track) {
    track.narrow = null;
    for (let i = 0; i <= track.n; i++) {
      const lane = track.laneAt[i];
      if (lane === null || lane.narrow === null) continue;
      track.narrow ??= new Narrow(track.n);
      const { left, right, own } = lane.narrow;
      const j = min(lane.n, max(0, round(track.laneS[i] / lane.step)));
      const e = track.laneE[i];
      track.narrow.left[i] = left[j] - e;
      track.narrow.right[i] = right[j] + e;
      track.narrow.own[i] = (lane.oneway ? right[j] : own[j]) + e;
    }
  }

  /** Whose turn is it at a narrow place? */
  #pass(g) {
    const { time } = this.sim;
    let [in0, in1, to0, to1] = [0, 0, 0, 0]; // vehicles inside and coming, by direction
    for (let k = 0; k < 2; k++) {
      const queue = g.queues[k];
      const at = (v) => v.lane === g.lanes[k] && (v.mode === 'drive' || v.mode === 'ride') && abs(g.lines[k] - v.ls - v.hl) < ARRIVED;
      for (let i = queue.length - 1; i >= 0; i--) if (!at(queue[i])) queue.splice(i, 1);
      for (const v of g.lanes[k].users) {
        if (v.mode !== 'drive' && v.mode !== 'ride') continue;
        if (at(v) && !queue.includes(v)) queue.push(v);
        const front = v.ls + v.hl;
        if (v.ls - v.hl > g.ends[k] || front < g.lines[k] - COMING) continue;
        const inside = front > g.lines[k] + 0.3;
        if (k === 0) inside ? in0++ : to0++;
        else inside ? in1++ : to1++;
      }
    }
    const [mine, theirs, inside] = g.turn === 1 ? [to1, to0, in1] : [to0, to1, in0];
    g.open = !(theirs > 0 && time > g.since + TURN);
    if (g.turn >= 0 && (inside > 0 || (mine > 0 && g.open))) return;
    const next = g.turn >= 0 && theirs > 0 ? 1 - g.turn : to0 + in0 > 0 ? 0 : to1 + in1 > 0 ? 1 : -1;
    if (next !== g.turn || !g.open) g.since = time;
    g.turn = next;
    g.open = true;
  }

  /** Metres from the front of a vehicle to where it has to let others come through first; Infinity if it need not wait. */
  wait(v) {
    let least = Infinity;
    for (const g of v.lane.narrow.gates) {
      const k = g.lanes[0] === v.lane ? 0 : 1;
      const d = g.lines[k] - v.ls - v.hl;
      if (d < -0.3 || d > COMING) continue;
      if (!(g.turn === k && g.open) || (d < 4 && this.#second(v, g.queues[k], g.lines[k], d))) least = min(least, d);
    }
    return least;
  }

  /** Those whom a vehicle lets go first where the directions take turns, if it waits for that: who comes through, and who is before it. */
  first(v) {
    const out = [];
    for (const g of v.lane?.narrow?.gates ?? []) {
      const k = g.lanes[0] === v.lane ? 0 : 1;
      const d = g.lines[k] - v.ls - v.hl;
      if (d < -0.3 || d > 4) continue;
      if (g.turn === 1 - k) {
        const [line, end] = [g.lines[1 - k], g.ends[1 - k]];
        for (const w of g.lanes[1 - k].users) if (w.ls + w.hl > line + 0.3 && w.ls - w.hl < end) out.push(w);
      } else if (g.queues[k].length > 0 && g.queues[k][0] !== v) out.push(g.queues[k][0]);
    }
    return out;
  }

  /** They go in one after the other: is it somebody else's turn, or is one still at the line? */
  #second(v, queue, line, d) {
    if (queue.length > 0 && queue[0] !== v && line - queue[0].ls - queue[0].hl > -0.3) return true;
    for (const w of v.lane.users) {
      if (w === v || (w.mode !== 'drive' && w.mode !== 'ride')) continue;
      const to = line - w.ls - w.hl; // m from its front to the line
      if (to < -0.3 && to + 2 * w.hl > -0.8) return true;
    }
    return false;
  }

  /** Is there a place ahead, closer than this, where the directions take turns? Then nobody passes others on the wrong side of the road. */
  before(lane, s, far) {
    if (lane.narrow === null) return false;
    for (const g of lane.narrow.gates) {
      const d = g.lines[g.lanes[0] === lane ? 0 : 1] - s;
      if (d > -8 && d < far) return true;
    }
    return false;
  }
}
