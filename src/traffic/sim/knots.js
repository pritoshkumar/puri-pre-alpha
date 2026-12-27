// Vehicles that keep each other from getting on, and how they settle it.
//
// The rules at crossings (crossings.js) see to it that nobody waits for himself in the end. But vehicles are not to the
// centimetre where the rules take them to be: one stands a little too far in front, another one takes a bend too wide. So
// whoever has not got on for a while looks at whom it waits for, whom that one waits for, and so on. If this leads back to
// where it began, the knot is untied where that is easiest:
//   * who has only been letting somebody pass does so no longer;
//   * who has to stay short of a place where another one goes first goes ahead, if nothing is in his way;
//   * who stands in somebody's way makes room, backwards or forwards. That falls to the one with less right to be there, or
//     who has done it less often, and he lets the other one pass.

import { apart } from './bodies.js';
import { LINE } from './crossings.js';

const { floor, min, sin, cos } = Math;

/** Why one vehicle waits for another: it stands in its way; goes first in a crossing; is let pass; has to leave a crossing or a narrow place. */
const [FRONT, AFTER, LETS, GATE] = [0, 1, 2, 3];
const LONGEST = 12; // vehicles in a knot
const GRACE = 8; // s that one waits for another one to pass
const RELUCTANT = 6; // m that others go back rather than one who has the player aboard goes back at all

export class Knots {
  /** @param {import('./simulation.js').Simulation} sim */
  constructor(sim) {
    this.sim = sim;
    this.chain = []; // vehicles, each of which waits for the next one, and the last one for the first
    this.links = []; // why
    this.round = 0;
    this.at = new Float64Array(4); // x, z, sine and cosine of the yaw: see #poseAt
    this.path = Array.from({ length: 32 }, () => new Float64Array(4));
  }

  /** v has not got on for a while. If it waits for itself in the end, do something about it. */
  untie(v) {
    const { chain, links, sim } = this;
    chain.length = links.length = 0;
    this.round++;
    if (v.back > 0 || !this.#follow(v, v)) return;
    const n = chain.length;
    for (let i = 0; i < n; i++) {
      if (links[i] !== LETS) continue;
      chain[i].yields = null;
      return;
    }
    for (let i = 0; i < n; i++) {
      if (links[i] !== AFTER) continue;
      const [u, w] = [chain[i], chain[(i + 1) % n]];
      if (!this.#open(u, w)) continue;
      this.#pass(u, w, 2 * (u.hl + w.hl) + 1);
      return;
    }
    // Somebody has to make room.
    let least = Infinity;
    let [who, other, far] = [null, null, 0];
    const consider = (u, o) => {
      let d = this.#wayOut(u, o, sim.time < u.shut);
      if (d > 0 && !this.#may(u, d)) d = this.#wayOut(u, o, true);
      if (d === 0) return;
      const cost = (d < 0 ? 0.5 - d + (u.ride ? RELUCTANT : 0) : d) + (u.track.kind === 'turn' ? 1.5 : 0) + u.tries * 2.5;
      if (cost < least) [least, who, other, far] = [cost, u, o, d];
    };
    for (let i = 0; i < n; i++) {
      if (links[i] !== FRONT) continue;
      const [u, w] = [chain[i], chain[(i + 1) % n]];
      consider(w, u);
      if (n === 2) consider(u, w);
    }
    if (who === null) {
      // Nothing helps for certain: a little room is better than none.
      for (const u of chain) {
        const cost = u.tries + (u.ride ? RELUCTANT : 0);
        if (cost < least) [least, who] = [cost, u];
      }
      who.tries++;
      sim.retreat(who, 1.2 + 0.6 * who.tries);
      return;
    }
    who.tries++;
    if (far > 0) this.#pass(who, other, far);
    else {
      sim.retreat(who, 0.15 - far);
      this.#pass(other, who);
    }
  }

  /** From now on u goes first, and w waits until it has passed. far: m that u has to go past it, however close it is */
  #pass(u, w, far = 0) {
    const { sim } = this;
    sim.crossings.goAhead(u, w);
    u.push = far;
    w.yields = u;
    w.yieldTo = u.odoTrack + 2 * (u.hl + w.hl) + 0.5;
    w.grace = sim.time + GRACE;
  }

  /** Go from u to whom it waits for, until that leads to v. */
  #follow(u, v) {
    const { chain, links, round, sim } = this;
    if (chain.length >= LONGEST) return false;
    u.seen = round;
    chain.push(u);
    const next = (w, link) => {
      if (w === null || w === undefined) return false;
      links.push(link);
      if (w === v || (w.seen !== round && !w.standing && w.v < 0.15 && w.back <= 0 && this.#follow(w, v))) return true;
      links.pop();
      return false;
    };
    if (next(u.blocker, FRONT)) return true;
    for (const { g } of u.after) if (g.live && next(g.v, AFTER)) return true;
    if (u.yields !== null && sim.time > u.grace - GRACE + 2.5 && next(u.yields, LETS)) return true;
    if (u !== v && u.gate !== null && u.grants.length === 0 && sim.crossings.inside(v) && v.grants[0].node.hub === u.gate.node.hub && next(v, GATE)) return true;
    for (const w of sim.narrows.first(u)) if (next(w, GATE)) return true;
    chain.pop();
    return false;
  }

  /** Could u go on until it is past w, with w where it is now? */
  #open(u, w) {
    const { sim, at } = this;
    const { bodies } = sim;
    const count = bodies.gather(u.x, u.z, u.hl + 7);
    for (let d = 0.25; d <= min(9, 2 * (u.hl + w.hl) + 1); d += 0.4) {
      if (!this.#poseAt(u, d)) return true;
      if (bodies.separation(w.slot, at[0], at[1], at[2], at[3], u.hl, u.hw) < 0.05) return false;
      if (d > 2.5) continue;
      for (let q = 0; q < count; q++) {
        const j = bodies.found[q];
        if (j !== u.slot && bodies.separation(j, at[0], at[1], at[2], at[3], u.hl, u.hw) < 0.05) return false;
      }
    }
    return true;
  }

  /** May u go on by d metres, or does it have to wait for its crossing before that? */
  #may(u, d) {
    return u.gate === null || u.lineDist - u.hl - LINE >= d;
  }

  /**
   * How far u has to go to be out of the way of o, in metres: on, if it gets past it, or back (negative); 0 if neither helps.
   * back: only that way
   */
  #wayOut(u, o, back = false) {
    const { path, at } = this;
    const { bodies } = this.sim;
    let n = 0;
    for (let d = 0; d <= 2 * (u.hl + o.hl) + 2 && n < path.length; d += 0.5) if (this.#poseAt(o, d)) path[n++].set(at);
    const clear = () => {
      for (let k = 0; k < n; k++) {
        const p = path[k];
        if (apart(at[0], at[1], at[2], at[3], u.hl, u.hw, p[0], p[1], p[2], p[3], o.hl, o.hw) < 0.1) return false;
      }
      return true;
    };
    const free = (w) => w === null || bodies.separation(w.slot, at[0], at[1], at[2], at[3], u.hl, u.hw) > 0.04;
    if (!back) for (let d = 0.5; d <= 6 && this.#poseAt(u, d) && free(o) && free(u.blocker); d += 0.5) if (clear()) return d;
    for (let d = 0.3; d <= (u.ride ? 4 : 7) && this.#poseAt(u, -d); d += 0.3) if (clear()) return -d;
    return 0;
  }

  /** Where v will be d metres further on its way, or was before (d < 0), at its present offset: this.at. False if unknown. */
  #poseAt(v, d) {
    let t = v.track;
    let s = v.s + d;
    let { e } = v;
    for (let k = 0; s > t.length; k++) {
      if (k >= v.route.length) return false;
      s -= t.length;
      e += t.e1 - v.route[k].e0;
      t = v.route[k];
    }
    if (s < 0) {
      if (v.prev === null) return false;
      e += t.e0 - v.prev.e1;
      t = v.prev;
      s += t.length;
      if (s < 0) return false;
    }
    const i = min(t.n - 1, floor(s / t.step));
    const f = s / t.step - i;
    const yaw = t.yaw[i] + (t.yaw[i + 1] - t.yaw[i]) * f;
    const { at } = this;
    at[2] = sin(yaw);
    at[3] = cos(yaw);
    at[0] = t.x[i] + (t.x[i + 1] - t.x[i]) * f + at[3] * e;
    at[1] = t.z[i] + (t.z[i + 1] - t.z[i]) * f - at[2] * e;
    return true;
  }
}
