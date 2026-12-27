// One animal: what it does, and which rows of the table show it.
//
// Its life is written down as a story, in generators: rest a while, get up, stand, look for food, walk over there, lie down again. Every `yield` waits
// for the next frame and gives the time that has passed. The story decides, the primitives below it see to it that nothing jumps: a movement begins
// where the one before has ended, or the two are mixed for a moment; and an animal that goes somewhere is moved by its feet and by nothing else.
//
// Two rows can be mixed at a time. `a` is what it does, `b` what it goes over to or what is put on top: a turned head, a bend.

import { clamp, smoothstep, wrap01 } from '../people/mathx.js';
import { CHARACTERS } from './cast.js';
import { rowAt } from './clips.js';
import { wrap } from './ground.js';
import { boxOf } from './outlines.js';
import { Way } from './path.js';
import { roomFor } from './sites.js';

/** Radians that the head turns in the movements `left` and `right`. */
const LOOKS = (68 * Math.PI) / 180;
/** Seconds in which one figure takes over from another in the same pose: first it comes, then the other goes. */
export const SWAP = 0.3;
const CATTLE = new Set(['cow', 'bull', 'calf']);

/** Seconds: [least, most]. All modelled; livelier than real animals, which rest for hours. */
const TIMES = {
  cattle: { rest: [110, 420], doze: [25, 80], stand: [14, 55], nose: [14, 40], arrive: [4, 14] },
  dogs: { rest: [70, 300], doze: [20, 70], stand: [3, 12], nose: [4, 14], arrive: [2, 7] },
};

export class Beast {
  /**
   * @param {object} o
   * @param {import('./herd.js').Herd} o.herd @param {any} o.party the group it belongs to
   * @param {string} o.kind cow, bull, calf, dog or puppy @param {number} o.look seed of its colours @param {number} o.size
   * @param {import('../shared/rng.js').Rng} o.rng
   * @param {import('./sites.js').Bed} o.bed where it is
   * @param {string | null} o.posture how it rests there, null: it is on its feet
   */
  constructor({ herd, party, kind, look, size, rng, bed, posture }) {
    Object.assign(this, { herd, party, kind, look, size, rng, bed });
    this.cattle = CATTLE.has(kind);
    this.times = TIMES[this.cattle ? 'cattle' : 'dogs'];
    [this.x, this.y, this.z, this.yaw] = [bed.x, bed.y, bed.z, bed.yaw];
    /** Metres per second, for those who have to get round it. */
    this.speed = 0;
    /** Its own way of walking. */
    this.tempo = rng.range(0.88, 1.08);

    // What is to be seen.
    this.figure = kind;
    this.character = CHARACTERS.indexOf(kind);
    this.a = this.b = this.#clip('rest');
    this.pa = rng.float();
    this.pb = 0;
    this.mix = 0;
    /** Its loops run by themselves; not while it goes somewhere. */
    this.loops = true;
    this.fade = 0;
    this.fadeRate = 1;
    /** The figure it was before, while that one goes. */
    this.old = { t: SWAP, character: 0, rowA: 0, rowB: 0, mix: 0 };
    /** Figures whose outlines it covers. */
    this.covers = [kind];
    this.box = this.#box();

    // What it notices. Filled in by the herd.
    this.near = Infinity; // metres from its outline to the middle of the player
    this.bearing = 0; // where the player is, radians to the left of where it looks
    this.bothered = false; // somebody pushes, or cannot get past
    this.hurry = false; // on its way because of that
    this.nextLook = rng.range(0, 6);
    this.touched = 0; // seconds that the player has been leaning on it
    this.waited = false; // a vehicle waits because of it
    this.blocks = 0; // seconds that vehicles have done so
    this.firstWait = 0; // when that began
    this.lastWait = -Infinity;
    this.aside = false; // it was too long: it goes to the side of the street
    this.lastHeld = -Infinity; // when a vehicle stood before it for the last time
    this.spared = 0; // until then it does not stay again although it was in the way
    this.slot = this.spare = -1;
    this.mover = -1;
    this.shape = '';
    this.soft = false; // lets the player through who could not get away otherwise
    /** @type {Way | null} */
    this.way = null;
    this.stray = false; // stands where it happened to stop

    this.story = posture ? this.#resting(posture) : this.#upright();
    this.story.next();
  }

  #clip(name) {
    return this.herd.library.of(this.figure, name);
  }

  #box() {
    const b = boxOf(...this.covers);
    const k = this.size;
    return { x0: b.x0 * k, x1: b.x1 * k, z0: b.z0 * k, z1: b.z1 * k };
  }

  /** From now on it takes up the room of these figures. */
  #cover(...names) {
    this.covers = names;
    this.box = this.#box();
  }

  get rowA() {
    return rowAt(this.a, this.pa);
  }

  get rowB() {
    return rowAt(this.b, this.pb);
  }

  /** @param {number} dt seconds */
  step(dt) {
    if (this.loops) {
      if (this.a.loop) this.pa = wrap01(this.pa + dt / this.a.duration);
      if (this.b.loop && this.mix > 0) this.pb = wrap01(this.pb + dt / this.b.duration);
    }
    if (this.old.t < SWAP) this.old.t += dt;
    this.story.next(dt);
  }

  // --- movements ------------------------------------------------------------------------------------------------------

  /** Go over to another movement, or to another phase of the same one. */
  *#turnTo(clip, phase, seconds) {
    this.b = clip;
    this.pb = phase;
    for (let t = 0; t < seconds; ) {
      t += yield;
      this.mix = smoothstep(0, seconds, t);
    }
    this.a = clip;
    this.pa = this.pb;
    this.mix = 0;
  }

  /** A movement from one phase to another, forwards or backwards; the first `blend` seconds on top of what was before. */
  *#play(clip, from, to, { blend = 0, tempo = 1 } = {}) {
    const time = (Math.abs(to - from) * clip.duration) / tempo;
    let mixing = blend > 0;
    this.pb = from;
    if (mixing) this.b = clip;
    else [this.a, this.pa, this.mix] = [clip, from, 0];
    for (let t = 0; t < time; ) {
      t = Math.min(time, t + (yield));
      const p = from + ((to - from) * t) / time;
      if (mixing && t < blend) [this.pb, this.mix] = [p, smoothstep(0, blend, t)];
      else {
        if (mixing) [this.a, this.mix, mixing] = [clip, 0, false];
        this.pa = p;
      }
    }
  }

  /** Another figure takes over, in the same pose. */
  #become(figure, name, phase) {
    Object.assign(this.old, { t: 0, character: this.character, rowA: this.rowA, rowB: this.rowB, mix: this.mix });
    this.figure = figure;
    this.character = CHARACTERS.indexOf(figure);
    [this.a, this.pa, this.mix] = [this.#clip(name), phase, 0];
  }

  /** The head turns to the player and follows him for a while; one that sleeps in a ring or on its side raises it. */
  *#watch(seconds, range) {
    const library = this.herd.library;
    const raise = library.has(this.figure, 'look') ? this.#clip('look') : null;
    const sides = raise ? null : [this.#clip('left'), this.#clip('right')];
    let [turn, pace, weight, t] = [0, 0, 0, 0];
    for (;;) {
      const dt = yield;
      t += dt;
      const on = t < seconds && this.near < range && !this.bothered;
      let want = 0;
      if (on && raise) want = 1;
      // Straight behind it stays with the shoulder over which it looks already.
      else if (on) want = Math.abs(this.bearing) > 2.4 && turn !== 0 ? Math.sign(turn) : clamp(this.bearing / LOOKS, -1, 1);
      for (let rest = dt; rest > 1e-9; rest -= 0.05) {
        const h = Math.min(rest, 0.05);
        pace += ((want - turn) * 26 - pace * 10.2) * h;
        turn = clamp(turn + pace * h, -1, 1);
      }
      if (!on && Math.abs(turn) < 0.03) weight -= dt / 0.25;
      else weight += dt / 0.2;
      if (weight <= 0) break;
      weight = Math.min(1, weight);
      this.b = raise ?? sides[turn >= 0 ? 0 : 1];
      this.pb = Math.abs(turn);
      this.mix = smoothstep(0, 1, weight);
    }
    this.mix = 0;
  }

  /** Turn on the spot, so many times to the left, or to the right if negative. @returns {Generator<undefined, boolean, number>} false: somebody was in its way */
  *#turn(times) {
    const tempo = this.tempo * (this.hurry ? (this.cattle ? 1.25 : 1.9) : 1);
    const clip = this.#clip(times > 0 ? 'turn_l' : 'turn_r');
    for (let n = Math.abs(times); n > 0; n--) {
      const from = this.yaw;
      let [u, on, held, t] = [0, 1, 0, 0];
      [this.b, this.pb] = [clip, 0];
      const blend = 0.25 / Math.max(1, tempo);
      for (;;) {
        const dt = yield;
        t += dt;
        const next = clamp(u + (on * dt * tempo) / clip.duration, 0, 1);
        const yaw = from + clip.course.turned(next);
        if (this.herd.bumps(this, this.x, this.z, yaw)) {
          // Somebody stands there. Wait on three legs, then go back.
          held += dt;
          if (held > 0.8) [on, held] = [-on, 0];
        } else [u, this.yaw] = [next, yaw];
        if (t < blend) [this.pb, this.mix] = [u, smoothstep(0, blend, t)];
        else [this.a, this.pa, this.mix] = [clip, u, 0];
        if (u >= 1 || (on < 0 && u <= 0)) break;
      }
      [this.a, this.pa, this.mix] = [this.#clip('rest'), 0, 0];
      if (on < 0) return false;
    }
    return true;
  }

  /**
   * Go along a way.
   * @param {Way} way @param {'walk' | 'trot'} gait
   * @returns {Generator<undefined, boolean, number>} true: it is there; false: it has stopped before, because somebody was in its way
   */
  *#go(way, gait) {
    const { size: k, tempo } = this;
    const [off, loop, left, right] = ['_go', '', '_l', '_r'].map((part) => this.#clip(gait + part));
    const halts = [this.#clip(`${gait}_halt`), this.#clip(`${gait}_halt2`)];
    const half = (loop.stride * k) / 2;
    const speed = ((loop.stride * k) / loop.duration) * tempo;
    const [setOff, stopping] = [off.length * k, halts[0].length * k];
    const first = off.course.to % 1; // phase with which it walks on
    let end = way.length;
    let stage = 0; // 0 setting off, 1 walking, 2 stopping
    let [d, t, held, halt] = [0, 0, 0, halts[0]];
    this.#cover(this.figure);
    this.stray = true; // until it is there
    this.b = off;
    for (;;) {
      const dt = yield;
      const ahead = this.herd.inTheWay(this, way, d, stopping + half);
      if (ahead === 2) {
        // Nose to nose. Wait for a moment on three legs, then put the feet down.
        this.speed = 0;
        held += dt;
        if (held < 0.5) continue;
        if (this.mix > 0.5) [this.a, this.pa] = [this.b, this.pb];
        this.mix = 0;
        this.loops = false;
        yield* this.#turnTo(this.#clip('rest'), 0, 0.6);
        this.loops = true;
        return false;
      }
      held = 0;
      const before = d;
      t += dt * tempo;
      if (stage === 0) {
        d = off.course.way(t / off.duration) * k;
        const blend = 0.3;
        if (t < blend) [this.pb, this.mix] = [t / off.duration, smoothstep(0, blend, t)];
        else [this.loops, this.a, this.pa, this.mix] = [false, off, t / off.duration, 0];
        if (t >= off.duration) {
          stage = 1;
          d = setOff + ((t - off.duration) / tempo) * speed;
        }
      } else if (stage === 1) d += speed * dt;
      if (stage === 1) {
        if (ahead === 1 && end === way.length) {
          // It can stop at every half stride.
          const from = setOff + Math.ceil((d - setOff) / half + 0.05) * half;
          if (from + stopping < way.length) end = from + stopping;
        }
        const from = end - stopping;
        if (d >= from) {
          stage = 2;
          t = ((d - from) / speed) * tempo;
          halt = halts[Math.round((from - setOff) / half + first * 2) % 2];
        } else {
          const p = wrap01(first + (d - setOff) / (loop.stride * k));
          const { bend } = way.point(d);
          this.a = loop;
          this.b = bend >= 0 ? left : right;
          this.pa = this.pb = p;
          this.mix = Math.min(1, Math.abs((bend * k) / left.course.bend));
        }
      }
      if (stage === 2) {
        d = end - stopping + halt.course.way(t / halt.duration) * k;
        [this.a, this.pa, this.mix] = [halt, Math.min(1, t / halt.duration), 0];
      }
      const p = way.point(d);
      [this.x, this.z, this.yaw] = [p.x, p.z, p.yaw];
      this.speed = dt > 0 ? (d - before) / dt : 0;
      this.y += (this.#level(p) - this.y) * Math.min(1, dt / 0.1);
      if (stage === 2 && t >= halt.duration) break;
    }
    this.speed = 0;
    this.loops = true;
    [this.a, this.pa] = [this.#clip('rest'), 0];
    return end === way.length;
  }

  /** Height between what its forefeet and its hind feet stand on. */
  #level({ x, z, yaw }) {
    const a = (this.cattle ? 0.45 : 0.22) * this.size;
    const [dx, dz] = [Math.sin(yaw) * a, Math.cos(yaw) * a];
    const { body } = this.herd.ground;
    const [f, b] = [body.standAt(x + dx, z + dz, this.y), body.standAt(x - dx, z - dz, this.y)];
    return Number.isFinite(f) && Number.isFinite(b) ? (f + b) / 2 : this.y;
  }

  // --- the story --------------------------------------------------------------------------------------------------------

  #seconds(what) {
    return this.rng.range(...this.times[what]);
  }

  /** Let time pass and look at whoever comes. @returns {Generator<undefined, boolean, number>} false when somebody has bothered it */
  *#wait(seconds) {
    for (let t = 0; t < seconds; ) {
      t += yield;
      if (this.bothered) return false;
      const range = this.cattle ? 3.6 : 5.5;
      if (this.near < range && this.herd.time > this.nextLook) {
        const long = this.rng.range(3, 8);
        yield* this.#watch(long, range + 1);
        this.nextLook = this.herd.time + (this.rng.chance(0.3) ? 2 : this.rng.range(7, 20));
        t += long;
      }
    }
    return true;
  }

  /** It is lying or sitting when it comes into being, and has been for a while. */
  *#resting(posture) {
    this.figure = `${this.kind}_${posture}`;
    this.character = CHARACTERS.indexOf(this.figure);
    [this.a, this.pa] = [this.#clip('rest'), this.rng.float()];
    this.#cover(this.figure);
    yield* this.#rest(posture, this.#seconds('rest') * this.rng.float());
    yield* this.#upright();
  }

  /** Rest until it has rested enough or somebody bothers it, then get up. */
  *#rest(posture, seconds) {
    const deep = { lying: this.cattle ? 'doze' : 'chin' }[posture];
    const end = this.herd.time + seconds;
    while (this.herd.time < end) {
      if (!(yield* this.#wait(this.#seconds('stand')))) break;
      if (!deep || this.near < 6 || this.rng.chance(0.4)) continue;
      yield* this.#turnTo(this.#clip(deep), 0, 1.6);
      for (let t = this.#seconds('doze'); t > 0 && !this.bothered && this.near > 4; ) t -= yield;
      yield* this.#turnTo(this.#clip('rest'), 0, 1.1);
      if (this.bothered) break;
    }
    // Up: the same movement as down, backwards. Cattle get up faster than they lie down (docs/references/animals.md, "Resting").
    const tempo = this.cattle ? CATTLE_UP : this.bothered ? 1.6 : 1;
    yield* this.#turnTo(this.#clip('rest'), 0, 0.5);
    this.#cover(this.kind, this.figure);
    this.#become(this.kind, DOWN[posture], 1);
    yield* this.#play(this.#clip(DOWN[posture]), 1, 0, { tempo });
    [this.a, this.pa] = [this.#clip('rest'), 0];
    this.#cover(this.kind);
  }

  /** On its feet. */
  *#upright() {
    let tired = this.rng.range(0.15, 0.5);
    let hurry = false;
    for (;;) {
      hurry ||= !(yield* this.#wait(this.stray ? this.rng.range(1, 4) : this.#seconds('stand')));
      if (!hurry && !this.stray && this.near > 1.2 && this.rng.chance(this.bed.style === 'food' ? 0.75 : 0.4)) yield* this.#forage();
      hurry ||= this.bothered;
      const postures = POSTURES[this.kind];
      if (!hurry && !this.stray && postures && this.rng.chance(tired)) {
        const posture = this.cattle ? 'lying' : this.bed.posture ?? this.rng.weighted(postures);
        if (yield* this.#settle(posture)) {
          yield* this.#rest(posture, this.#seconds('rest'));
          tired = this.rng.range(0.1, 0.35);
          hurry = this.bothered;
          if (!hurry) continue;
        }
      }
      if (this.aside && !this.stray && this.bed.style === 'middle' && this.#past()) {
        hurry = this.aside = this.bothered = false;
        continue;
      }
      // Somewhere else.
      tired += 0.2;
      if (!hurry && !this.stray && this.rng.chance(0.25)) continue;
      this.hurry = hurry;
      let gait = this.cattle || (!hurry && this.rng.chance(0.35)) ? 'walk' : 'trot';
      let found = yield* this.#ask(gait, hurry);
      // Walking it takes sharper bends.
      if (!found && gait === 'trot') found = yield* this.#ask((gait = 'walk'), hurry);
      if (found) {
        const there = (found.turn === 0 || (yield* this.#turn(found.turn))) && (yield* this.#go(this.way, gait));
        this.yaw = wrap(this.yaw);
        this.stray = !there || found.brief;
        if (there) [this.bed, this.aside] = [found, false];
        this.bothered = this.hurry = false;
        if (!this.stray) yield* this.#wait(this.#seconds('arrive'));
      } else {
        this.bothered = this.hurry = false;
        // No way out, and nobody has stood before it for a while: then it need not go.
        if (this.aside && this.herd.time - this.lastHeld > ENOUGH) this.aside = false;
        yield* this.#wait(this.aside ? this.rng.range(0.6, 1.6) : this.rng.range(2, 6));
      }
      // Whoever still stands in the way of wheels goes on looking.
      hurry = this.aside;
    }
  }

  /**
   * Has everybody got past who stood before it, while it rose? Then one between two carriageways stays, because on its way over one of them it would hold
   * up others. Not twice in a few minutes; and if somebody stands there again at once, it goes at once.
   */
  #past() {
    const { time } = this.herd;
    if (time - this.lastHeld < PAST || time < this.spared) return false;
    this.spared = time + SPARED;
    this.lastWait = time;
    return true;
  }

  /** Lie down or sit down, if there is room for it. */
  *#settle(posture) {
    const figure = `${this.kind}_${posture}`;
    if (this.near < 0.9) return false; // not under the feet of somebody
    this.#cover(this.kind, figure);
    yield* this.#play(this.#clip(DOWN[posture]), 0, 1, { blend: 0.4 });
    this.#become(figure, 'rest', 0);
    this.#cover(figure);
    return true;
  }

  /** Nose along the ground for a while. */
  *#forage() {
    const loop = this.#clip(this.cattle ? 'nose' : 'sniff');
    const down = this.#clip('low');
    yield* this.#play(down, 0, 1, { blend: 0.35 });
    [this.a, this.pa] = [loop, 0];
    for (let t = this.#seconds('nose'); t > 0 && !this.bothered && (this.cattle || this.near > 2.5); ) t -= yield;
    yield* this.#turnTo(loop, 0, 0.4);
    yield* this.#play(down, 1, 0);
    [this.a, this.pa] = [this.#clip('rest'), 0];
  }

  /** Ask the herd for a way to another place and wait for the answer. @returns {Generator<undefined, any, number>} the place, or null */
  *#ask(gait, hurry) {
    this.way ??= new Way();
    const question = this.herd.ask(this, this.paceOf(gait), hurry);
    while (!question.done) yield;
    return question.bed;
  }

  /** What a way has to be like for a gait, see Way.plan(). */
  paceOf(gait) {
    const { size: k } = this;
    const loop = this.herd.library.of(this.kind, gait);
    const bend = this.herd.library.of(this.kind, `${gait}_l`).course.bend;
    return {
      radius: k / bend, head: this.herd.library.of(this.kind, `${gait}_go`).length * k, tail: this.herd.library.of(this.kind, `${gait}_halt`).length * k,
      pace: (loop.stride * k) / 2, soft: this.cattle ? 0.5 * k : 0.25 * k,
    };
  }

  /** Room it needs to rest in a posture and to get up again. */
  roomTo(posture) {
    return roomFor(this.kind, posture && `${this.kind}_${posture}`, this.size);
  }
}

/**
 * Seconds without anybody standing before an animal after which it need not go to the side any more: between two carriageways, and where it finds no way
 * out; and seconds until it is let off for the second time.
 */
const PAST = 2.5;
const ENOUGH = 12;
const SPARED = 180;
/** Cattle need this much less time to get up than to lie down. */
const CATTLE_UP = 1.35;
/** Movement by which one gets down into each posture. */
const DOWN = Object.freeze({ lying: 'lie', curled: 'curl', side: 'side', sitting: 'sit' });
/** Postures in which each kind rests, and how often. Puppies are never still for long. */
export const POSTURES = Object.freeze({
  cow: [['lying', 1]], bull: [['lying', 1]], calf: [['lying', 1]], puppy: null,
  dog: [['curled', 32], ['side', 24], ['lying', 30], ['sitting', 14]],
});
