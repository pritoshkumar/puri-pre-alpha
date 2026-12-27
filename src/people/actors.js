// What each figure's body is doing: which rows of the clip library are shown and how they are mixed.
//
// Two clips can be shown at once. Walking and standing are one continuum: the walk of the slowest baked speed is mixed with
// standing for anything slower, so that steps become short and low instead of slow, and stop in standing. The other
// postures form a tree with standing at its root; to get from one to another a body goes up to the branch both share and
// down again: by cross-fade where feet stay where they are, by a clip where it has to sit down or get up. Taking something
// into the hands or putting it away is a cross-fade too, from the clips of one set to those of another.

import { smoothstep } from './mathx.js';
import { rowAt } from './clips.js';

/** Postures by number. */
export const ACTS = Object.freeze(['idle', 'hands', 'talk', 'talk2', 'look', 'browse', 'vend', 'sit', 'sit_talk', 'sit_high', 'ground', 'vend_ground', 'squat', 'call', 'photo', 'sip', 'namaste', 'counter', 'hips', 'folded', 'chin', 'clasped', 'aside_l', 'aside_r', 'point', 'sweep']);
export const ACT = Object.freeze(Object.fromEntries(ACTS.map((name, i) => [name, i])));

const PARENT = ACTS.map((name) => ACT[{ sit_talk: 'sit', vend_ground: 'ground' }[name] ?? 'idle']);
/** Clip that leads from the parent to a posture; the others are cross-faded. */
const WAY = ACTS.map((name) => ({ sit: 'to_sit', sit_high: 'to_sit_high', ground: 'to_ground', squat: 'to_squat' })[name] ?? null);

const STEADY = 0;
const FADE = 1; // cross-fade from `act` to `next`
const DOWN = 2; // sitting down: from `act` to its child `next`
const UP = 3; //   getting up: from `act` to its parent `next`

const FADE_TIME = 0.55;
const JOIN_TIME = 0.35; // from wherever the loop is to the start of a clip

/** The way from posture `from` towards `to`: the next one. */
function onTheWay(from, to) {
  for (let up = to; up !== ACT.idle; up = PARENT[up]) if (PARENT[up] === from) return up;
  return to === from ? from : PARENT[from];
}

export class Actors {
  /** @param {number} capacity @param {number} [extra] lines of output for others, behind those of the actors */
  constructor(capacity, extra = 0) {
    const f = () => new Float32Array(capacity);
    const b = () => new Uint8Array(capacity);
    /** Clip set of each figure. @type {any[]} */
    this.set = new Array(capacity).fill(null);
    /** The set of the posture that a figure is on its way to, and one that it is to change to as soon as it can. */
    this.goal = new Array(capacity).fill(null);
    this.later = new Array(capacity).fill(null);
    this.act = b();
    this.want = b();
    this.next = b();
    this.stage = b();
    this.time = f(); // seconds into the stage
    this.loop = f(); // phase of the posture
    this.loop2 = f(); // phase of the next one
    this.gait = f(); // phase of the walk, moved on by distance only
    this.pace = f(); // speed that the legs show, m/s at scale 1
    /** Some take longer steps than others at the same speed: they walk as the others do when they are this much faster. */
    this.style = f().fill(1);
    /** What the renderer needs: row, second row, share of the second. */
    this.rowA = new Float32Array(capacity + extra);
    this.rowB = new Float32Array(capacity + extra);
    this.mix = new Float32Array(capacity + extra);
  }

  /** @param {number} act posture to start in @param {number} at phase */
  reset(i, set, act = ACT.idle, at = 0) {
    this.set[i] = this.goal[i] = set;
    this.later[i] = null;
    this.act[i] = this.want[i] = this.next[i] = act;
    this.stage[i] = STEADY;
    this.time[i] = 0;
    this.loop[i] = at;
    this.gait[i] = at;
    this.pace[i] = 0;
    this.update(i, 0, 0, 0, 1);
  }

  can(i, act) {
    return this.set[i][ACTS[act]] !== undefined;
  }

  /** Ask for a posture; one the figure does not have becomes standing. */
  ask(i, act) {
    this.want[i] = this.can(i, act) ? act : ACT.idle;
  }

  /**
   * Go over to another set of clips, that is take something into the hands or put it away. Happens as soon as the figure
   * stands; it must not be walking.
   */
  change(i, set) {
    if (set === this.goal[i] && !this.later[i]) return;
    this.later[i] = set;
    this.want[i] = ACT.idle;
  }

  /** The manner in which a figure will hold its arms when nothing more is asked of it. */
  manner(i) {
    return (this.later[i] ?? this.goal[i]).manner;
  }

  /** Are its arms, now or in a moment, held in this manner? */
  holds(i, manner) {
    return this.set[i].manner === manner || this.goal[i].manner === manner || this.later[i]?.manner === manner;
  }

  /** How much of its walk a figure shows: 0 standing .. 1. */
  walking(i) {
    return this.act[i] === ACT.idle && this.stage[i] === STEADY ? Math.min(1, this.pace[i] / this.set[i].walks[0].speed) : 0;
  }

  /** Standing upright with nothing else going on: only then may it walk. */
  free(i) {
    return this.act[i] === ACT.idle && this.stage[i] === STEADY && this.want[i] === ACT.idle && this.later[i] === null;
  }

  /** Has it arrived in the posture it was asked for? */
  settled(i) {
    return this.stage[i] === STEADY && this.act[i] === this.want[i];
  }

  /**
   * @param {number} dt
   * @param {number} moved metres since the last update, forwards positive
   * @param {number} turned radians turned on the spot
   * @param {number} scale of the figure
   */
  update(i, dt, moved, turned, scale) {
    const set = this.set[i];
    const act = this.act[i];
    this.loop[i] = (this.loop[i] + dt / set[ACTS[act]].duration) % 1;
    if (this.stage[i] === STEADY) {
      if (this.later[i] && PARENT[act] === ACT.idle && WAY[act] === null) this.#swap(i);
      else if (act !== this.want[i]) this.#begin(i);
      else if (act === ACT.idle) {
        this.#walk(i, dt, moved, turned, scale);
        return;
      }
    }
    this.time[i] += dt;
    const t = this.time[i];
    const here = rowAt(set[ACTS[act]], this.loop[i]);
    if (this.stage[i] === STEADY) {
      this.rowA[i] = this.rowB[i] = here;
      this.mix[i] = 0;
      return;
    }
    const next = this.next[i];
    if (this.stage[i] === FADE) {
      const goal = this.goal[i][ACTS[next]];
      this.loop2[i] = (this.loop2[i] + dt / goal.duration) % 1;
      this.rowA[i] = here;
      this.rowB[i] = rowAt(goal, this.loop2[i]);
      this.mix[i] = smoothstep(0, 1, t / FADE_TIME);
      if (t >= FADE_TIME) this.#arrive(i, next, this.loop2[i]);
      return;
    }
    const down = this.stage[i] === DOWN;
    const clip = set[WAY[down ? next : act]];
    const p = Math.min(1, t / clip.duration);
    this.rowA[i] = here;
    this.rowB[i] = rowAt(clip, down ? p : 1 - p);
    this.mix[i] = smoothstep(0, 1, t / JOIN_TIME);
    // The clip ends exactly where the loop begins.
    if (p === 1) this.#arrive(i, next, 0);
  }

  /** Out of any posture on one's feet into standing with the clips of the set asked for. */
  #swap(i) {
    this.goal[i] = this.later[i];
    this.later[i] = null;
    this.next[i] = ACT.idle;
    if (this.want[i] !== ACT.idle && this.goal[i][ACTS[this.want[i]]] === undefined) this.want[i] = ACT.idle;
    this.time[i] = 0;
    this.loop2[i] = 0;
    this.stage[i] = FADE;
  }

  #begin(i) {
    const act = this.act[i];
    const next = onTheWay(act, this.want[i]);
    this.next[i] = next;
    this.time[i] = 0;
    this.loop2[i] = 0;
    const down = PARENT[next] === act && next !== act;
    this.stage[i] = WAY[down ? next : act] === null ? FADE : down ? DOWN : UP;
  }

  #arrive(i, act, phase) {
    this.set[i] = this.goal[i];
    this.act[i] = act;
    this.loop[i] = phase;
    this.stage[i] = STEADY;
    this.time[i] = 0;
    this.pace[i] = 0;
  }

  #walk(i, dt, moved, turned, scale) {
    const { walks, idle } = this.set[i];
    // Turning on the spot takes small steps too.
    const way = Math.abs(moved) / scale + 0.13 * Math.abs(turned);
    const v = dt > 0 ? way / dt : 0;
    const was = this.pace[i];
    // What the legs show may change only as fast as a body can.
    const pace = v > was ? Math.min(v, was + 3.2 * dt) : Math.max(v, was - (was > walks[0].speed ? 3.2 : 1.3) * dt);
    this.pace[i] = pace;
    const back = moved < 0 ? -1 : 1;
    if (pace <= 1e-3) {
      this.rowA[i] = this.rowB[i] = rowAt(idle, this.loop[i]);
      this.mix[i] = 0;
      return;
    }
    const shown = pace * this.style[i];
    let k = 0;
    while (k < walks.length - 1 && shown > walks[k + 1].speed) k++;
    const a = walks[k];
    if (shown < a.speed) {
      const share = shown / a.speed;
      this.gait[i] = (this.gait[i] + (back * way) / (a.stride * Math.max(share, 0.15)) + 1) % 1;
      this.rowA[i] = rowAt(a, this.gait[i]);
      this.rowB[i] = rowAt(idle, this.loop[i]);
      this.mix[i] = 1 - share;
      return;
    }
    const b = walks[Math.min(k + 1, walks.length - 1)];
    const t = b === a ? 0 : (shown - a.speed) / (b.speed - a.speed);
    this.gait[i] = (this.gait[i] + (back * way) / (a.stride + (b.stride - a.stride) * t) + 1) % 1;
    this.rowA[i] = rowAt(a, this.gait[i]);
    this.rowB[i] = rowAt(b, this.gait[i]);
    this.mix[i] = t;
  }
}
