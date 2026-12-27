// Birds in the streets: house crows by themselves or a few together, on walls and poles and on the ground where there is something to eat, and now and then
// a flock of pigeons on an open patch that flies up when somebody comes close, goes round once over the houses and settles again.
//
// They are not solid and nobody has to get round them; what they need is a seat, a free way through the air, and to be gone before one treads on them.
// MODELLED: where they are, how many, how shy, how long they stay and how they fly.

import { clamp, smoothstep, wrap01 } from '../people/mathx.js';
import { Rng } from '../shared/rng.js';
import { BANK, BEATS, GLIDE } from './bird_moves.js';
import { CHARACTERS } from './cast.js';
import { rowAt } from './clips.js';
import { Flight, arriving, leaving, paceAt } from './flight.js';
import { wrap } from './ground.js';
import { Perches } from './perches.js';
import { SWAP } from './beast.js';

/** Metres from the player within which birds are there, and beyond which they are given up. */
const REACH = { crows: [74, 92], pigeons: [106, 126] };
/** Crows at once, at most. */
const MOST_CROWS = 34;
/** Nobody turns up closer to the player than this. */
const ROOM = 7;
/** Seconds between two looks at who comes near. */
const LOOK = 0.15;
/** Seconds in which one movement goes over into another. */
const BLEND = 0.09;
const GRAVITY = 9.81;
/** A flock in the air: metres from its middle to its rim, and upwards and downwards; and metres that its way may be long, with some more circles in it. */
const CLOUD = { wide: 3.8, deep: 1.2 };
/** Metres from the middle of a crow to the tips of its wings, where it flies past something. */
const SPAN = 0.35;
const MOST_WAY = 700;

/** How they fly. Published are the wing beats and how fast pigeons fly (docs/references/animals.md); the rest is modelled. @type {Record<string, import('./flight.js').Wings>} */
const WINGS = {
  crow: { start: 2.2, cruise: 7.6, end: 1.2, faster: 5, slower: 5, radius: 6, up: 0.6, down: 0.42 },
  pigeon: { start: 2.6, cruise: 10.4, end: 1.3, faster: 5.5, slower: 5.5, radius: 19, up: 0.72, down: 0.4 },
};
const NIMBLE = { ...WINGS.crow, cruise: 6.4, radius: 3.6, up: 0.75 };
/** Metres that a crow flies off which has nowhere else to go, and how high it is then above the ground. */
const AWAY = 64;
const HIGH_UP = 15;
/** Seconds of beating the wings and of gliding in between, where the way is level or sinks. */
const RHYTHM = { crow: [[1.3, 3.6], [0.5, 1.4]], pigeon: [[2, 5], [0.35, 0.9]] };
/** Seconds that a crow stays on the ground and up on a wall or a pole. */
const STAY = { ground: [9, 45], up: [18, 95] };
/** Metres above the ground at which whoever flies on is out of the way of people and most vehicles; and what it keeps from people while it is lower. */
const ABOVE = 3.3;
const APART = 0.55;

class Bird {
  flies = true;

  constructor({ birds, party, kind, look, size, rng, seat, yaw }) {
    Object.assign(this, { birds, party, kind, look, size, rng, seat, yaw });
    [this.x, this.y, this.z] = [seat.x, seat.y, seat.z];
    seat.taken = this;
    this.figure = kind;
    this.character = CHARACTERS.indexOf(kind);
    /** Phase of its looking around, which goes on where it has stopped. */
    this.clock = rng.float();
    this.a = this.b = this.#clip('rest');
    this.pa = this.clock;
    this.pb = this.mix = 0;
    this.fade = 0;
    this.old = { t: SWAP, character: 0, rowA: 0, rowB: 0, mix: 0 };
    this.slot = this.spare = -1;
    /** In the air; and only looking round. */
    this.air = this.still = false;
    /** Somebody is too close. */
    this.alarm = false;
    /** Metres at which that is so. */
    this.shy = rng.range(3.2, 5);
    /** Its question where it can go, if it has asked. */
    this.way = null;
    /** It flies off over the roofs and will not be seen again for a while. */
    this.going = false;
    /** Away from whoever walks past, or null. @type {{x: number, z: number} | null} */
    this.push = null;
    this.tempo = rng.range(0.94, 1.06);
    this.story = kind === 'crow' ? this.#crow() : this.#pigeon();
    this.story.next();
  }

  #clip(name) {
    return this.birds.library.of(this.figure, name);
  }

  get rowA() {
    return rowAt(this.a, this.pa);
  }

  get rowB() {
    return rowAt(this.b, this.pb);
  }

  /** Has it to get up, by itself or because its flock does? */
  get startled() {
    return this.alarm || this.party.up === true;
  }

  step(dt) {
    if (this.old.t < SWAP) this.old.t += dt;
    this.story.next(dt);
  }

  // --- movements --------------------------------------------------------------------------------------------------------

  /** Another figure takes over, in the same pose. */
  #become(figure, name) {
    Object.assign(this.old, { t: 0, character: this.character, rowA: this.rowA, rowB: this.rowB, mix: this.mix });
    this.figure = figure;
    this.character = CHARACTERS.indexOf(figure);
    [this.a, this.pa, this.mix] = [this.#clip(name), 0, 0];
  }

  /** Sit or stand and look around. */
  *#rest(seconds, patient = false) {
    const clip = this.#clip('rest');
    if (this.a !== clip) {
      this.b = clip;
      for (let t = 0; t < BLEND; ) {
        t += yield;
        [this.pb, this.mix] = [this.clock, Math.min(1, t / BLEND)];
      }
      [this.a, this.pa, this.mix] = [clip, this.clock, 0];
    }
    // At least for a moment, so that no story ever goes on without time passing.
    for (let t = 0; t < seconds; ) {
      const dt = yield;
      t += dt;
      this.pa = this.clock = wrap01(this.clock + dt / clip.duration);
      this.still = true;
      if (!patient && (this.startled || this.push)) break;
    }
    this.still = false;
  }

  /** Its head is down on the ground: up with it at once if somebody comes. */
  *#peck(times) {
    for (let n = times; n > 0 && !this.startled && !this.push; n--) yield* this.#once('peck', () => this.startled);
  }

  /** A movement from its beginning to its end. @param {(share: number) => boolean | void} [each] breaks it off with `true` */
  *#once(name, each = null) {
    const clip = this.#clip(name);
    const time = clip.duration / this.tempo;
    this.b = clip;
    for (let t = 0; t < time; ) {
      t = Math.min(time, t + (yield));
      if (t < BLEND) [this.pb, this.mix] = [t / time, t / BLEND];
      else [this.a, this.pa, this.mix] = [clip, t / time, 0];
      if (each?.(t / time) && t >= BLEND) break;
    }
  }

  /** On foot, in whole steps, turning as it goes. */
  *#go(name, x, z, y, haste = 1) {
    const clip = this.#clip(name);
    const stride = clip.stride * this.size;
    const steps = Math.max(1, Math.round(Math.hypot(x - this.x, z - this.z) / stride));
    const level = this.y;
    const time = clip.duration / (this.tempo * haste);
    this.b = clip;
    for (let t = 0; t < steps * time; ) {
      const dt = Math.min(yield, steps * time - t + 1e-9);
      t += dt;
      const p = wrap01(t / time);
      if (t < BLEND) [this.pb, this.mix] = [p, t / BLEND];
      else [this.a, this.pa, this.mix] = [clip, p, 0];
      const off = wrap(Math.atan2(x - this.x, z - this.z) - this.yaw);
      this.yaw += clamp(off, -9 * dt * haste, 9 * dt * haste);
      // It does not walk backwards or sideways: first it turns.
      const on = Math.max(0, Math.cos(off)) * stride * (dt / time);
      this.x += Math.sin(this.yaw) * on;
      this.z += Math.cos(this.yaw) * on;
      this.y = level + (y - level) * Math.min(1, t / (steps * time));
      if (this.startled && t >= BLEND) break;
    }
  }

  /** Some steps over the ground around its seat, or away from somebody. */
  *#wander(far) {
    const { rng, seat, push } = this;
    for (let k = 0; k < 4; k++) {
      const to = push ? Math.atan2(push.x, push.z) + rng.range(-0.7, 0.7) : rng.range(-Math.PI, Math.PI);
      const d = push ? rng.range(0.6, 1.3) : rng.range(0.25, 0.9);
      const [x, z] = [this.x + Math.sin(to) * d, this.z + Math.cos(to) * d];
      if (Math.hypot(x - seat.x, z - seat.z) > (push ? 2 * far : far)) continue;
      const y = this.birds.perches.floor(x, z, this.y);
      if (!Number.isFinite(y) || !this.birds.herd.ground.open(this.x, this.z, this.y, x, z)) continue;
      yield* this.#go(this.kind === 'crow' && (push || rng.chance(0.7)) ? 'hop' : 'walk', x, z, y, push ? 1.5 : 1);
      break;
    }
    this.push = null;
  }

  /**
   * Off, along a way through the air, and down again.
   * @param {() => Flight} way it may grow longer while the bird flies
   * @param {{from: number[], beside: number[], to: number[]} | null} [apart] where in a flock it is: x, y and z beside the way at the start, in the air and
   *   at the end
   */
  *#fly(way, apart = null) {
    const { kind, rng, party } = this;
    const wings = WINGS[kind];
    const begin = this.yaw;
    const turn = wrap(way().yaw[0] - begin);
    yield* this.#once('launch', (share) => { this.yaw = begin + turn * smoothstep(0, 0.85, share); });
    this.air = true;
    this.along = 0;
    this.#become(`${kind}_flying`, 'flap');
    const clips = { rise: this.#clip('rise'), land: this.#clip('land'), left: this.#clip('flap_l'), right: this.#clip('flap_r') };
    let [phase, glides, change] = [0, false, rng.range(1, 2.5)];
    let [v, settling, with_] = [wings.start, 0, 'rise'];
    this.b = clips.rise;
    this.mix = 1;
    for (;;) {
      const dt = yield;
      const flight = way();
      const { length } = flight;
      // Whoever is behind his flock makes haste. The way can become longer all of a sudden, but nobody becomes faster at once.
      const pace = paceAt(wings, this.along, length) * (party.up ? 1 + clamp((party.along - this.along) * 0.02, -0.1, 0.16) : this.tempo);
      v = Math.min(pace, v + wings.faster * 1.2 * dt);
      const slope = flight.point(this.along).rise;
      this.along += (v * dt) / Math.sqrt(1 + slope * slope);
      const s = this.along;
      if (s >= length) {
        if (this.going) return;
        break;
      }
      const p = flight.point(s);
      const rest = length - s;
      let [ox, oy, oz] = [0, 0, 0];
      if (apart) {
        const e = leaving(s);
        const f = (settling = Math.max(arriving(rest), settling - 0.5 * dt));
        [ox, oy, oz] = [0, 1, 2].map((k) => apart.from[k] * e + apart.beside[k] * (1 - e) * (1 - f) + apart.to[k] * f);
      }
      this.x = p.x + ox;
      this.y = p.y + oy;
      this.z = p.z + oz;
      this.yaw = p.yaw;
      // The wings: beating, or held still for a moment where it need not climb.
      change -= dt;
      const idle = p.rise < 0.05 && (rest > 5 || this.going);
      if (change < 0) {
        glides = !glides && idle;
        change = rng.range(...RHYTHM[kind][glides ? 1 : 0]);
      }
      if (!idle) glides = false;
      const next = phase + dt * BEATS[kind] * this.tempo * (p.rise > 0.2 ? 1.12 : 1);
      const hold = GLIDE[kind];
      phase = glides && phase <= hold && next >= hold ? hold : wrap01(next);
      this.pa = this.pb = phase;
      // What is put on top of plain flying: getting up, coming down, or leaning into a bend. One goes before another comes.
      const lean = (Math.atan((v * v * p.bend) / GRAVITY) * 180) / Math.PI / BANK;
      const rising = Math.max(1 - s / 2.5, clamp((p.rise - 0.15) / 0.55, 0, 0.75));
      const landing = this.going ? 0 : 1 - smoothstep(0.4, 3, rest);
      const want = landing > 0.02 ? 'land' : rising > Math.abs(lean) ? 'rise' : lean > 0 ? 'left' : 'right';
      const share = { land: landing, rise: rising, left: Math.abs(lean), right: Math.abs(lean) }[want];
      const quick = dt * (want === 'land' ? 9 : 4.5);
      if (want === with_) this.mix += clamp(Math.min(1, share) - this.mix, -quick, quick);
      else {
        this.mix -= quick;
        if (this.mix <= 0) [with_, this.b, this.mix] = [want, clips[want], 0];
      }
    }
    const { seat } = this;
    [this.x, this.y, this.z] = [seat.x, seat.y, seat.z];
    this.yaw = wrap(this.yaw);
    this.air = this.alarm = false;
    this.push = null;
    this.#become(kind, 'settle');
    const clip = this.#clip('settle');
    for (let t = 0; t < clip.duration; ) { t = Math.min(clip.duration, t + (yield)); this.pa = t / clip.duration; }
  }

  // --- stories ----------------------------------------------------------------------------------------------------------

  *#crow() {
    const { rng, birds } = this;
    let share = rng.float(); // it has been there for a while when it comes into being
    for (;;) {
      const { ground } = this.seat;
      const end = birds.time + rng.range(...STAY[ground ? 'ground' : 'up']) * share;
      share = 1;
      while (birds.time < end && !this.startled) {
        const what = !ground ? 'look' : this.push ? 'go' : rng.weighted([['look', 3], ['peck', 5], ['go', 4]]);
        if (what === 'peck') yield* this.#peck(rng.int(1, 3));
        else if (what === 'go') yield* this.#wander(1.3);
        yield* this.#rest(ground ? rng.range(0.4, 2.6) : rng.range(2, 8));
      }
      // Finding a way takes some frames.
      const way = (this.way = birds.ask(this));
      while (!way.done) yield* this.#rest(0.02, true);
      if (way.value) {
        this.seat.taken = null;
        this.going = way.value.seat === null;
        this.seat = way.value.seat ?? this.seat;
        yield* this.#fly(() => way.value.flight);
        if (this.going) return;
        continue;
      }
      // Not even up and away: some hops then.
      if (this.alarm && ground) { this.push = { x: this.x - birds.player.x, z: this.z - birds.player.z }; this.alarm = false; yield* this.#wander(1.3); }
      this.alarm = false;
      yield* this.#rest(0.8, true);
    }
  }

  *#pigeon() {
    const { rng, party } = this;
    for (;;) {
      while (!party.up) {
        const what = this.push ? 'go' : rng.weighted([['look', 2], ['peck', 5], ['go', 5]]);
        if (what === 'peck') yield* this.#peck(rng.int(1, 4));
        else if (what === 'go') yield* this.#wander(1.1);
        if (!party.up) yield* this.#rest(rng.range(0.2, 1.8));
      }
      // They go up in a wave, beginning with those who are closest to what has frightened them.
      yield* this.#rest(this.delay, true);
      this.alarm = false;
      yield* this.#fly(() => party.flight, this.apart);
      this.away = false;
      while (party.up) yield* this.#rest(0.2, true);
    }
  }
}

/** Some crows that share their seats. */
class Crows {
  flies = true;

  constructor(birds, site) {
    Object.assign(this, { birds, site, state: 'looking', birdsHere: [], seats: [], coming: 0, again: 0 });
    this.rng = new Rng(birds.seed, 'party', site.key);
  }

  *prepare() {
    this.coming = this.rng.weighted([[1, 34], [2, 32], [3, 20], [4, 14]]);
    this.seats = yield* this.birds.perches.crows(this.site, this.rng, (x, z, apart) => this.birds.claimed(this, x, z, apart));
    // Fewer than three: nowhere to go to and fro.
    this.coming = this.seats.length < 3 ? 0 : Math.min(this.coming, this.seats.length - 1);
  }

  enter() {
    const { birds, rng, seats } = this;
    for (let k = 0; k < 3 && this.coming > 0; k++) {
      const seat = seats.find((s) => !s.taken);
      if (!seat || !birds.room(seat, 'crow')) { seats.push(seats.shift()); continue; }
      birds.add({ party: this, kind: 'crow', look: rng.int(0, 65535), size: rng.range(0.94, 1.05), rng: rng.fork(`crow ${this.coming}`), seat, yaw: rng.range(-Math.PI, Math.PI) });
      this.coming--;
      seats.push(seats.shift());
    }
  }

  update() {}
}

/** A flock of pigeons: patches of ground, ways between them, and everybody up at the same time. */
class Flock {
  flies = true;

  constructor(birds, site) {
    Object.assign(this, { birds, site, state: 'looking', birdsHere: [], patches: [], coming: 0, again: 0, up: false, along: 0, flight: null, spare: null, alarm: null, quiet: 0, longer: null });
    this.rng = new Rng(birds.seed, 'flock', site.key);
  }

  *prepare() {
    const { birds, rng, site } = this;
    const many = rng.int(12, 24);
    // Two at least: they do not settle where somebody stands.
    for (let k = 0; k < 4 && this.patches.length < 3; k++) {
      const patch = yield* birds.perches.patch(site, rng, many, this.patches, (x, z, apart) => birds.claimed(this, x, z, apart));
      if (patch) this.patches.push(patch);
      else if (k > 0 && this.patches.length === 0) return;
    }
    if (this.patches.length < 2) return;
    // From every patch some ways off in different directions, so that one of them does not lead at whoever comes.
    const { dx, dz } = birds.nav.pointOnEdge(site.edge, site.along, {});
    const street = Math.atan2(dx, dz);
    this.headings = [0, Math.PI, 0.5, -0.5, Math.PI + 0.5, Math.PI - 0.5].map((a) => street + a);
    this.level = Math.max(...this.patches.map((p) => p.y));
    this.roofs = Math.max(...this.patches.map((p) => birds.perches.roofs(p.x, p.z, 45)));
    for (const patch of this.patches) Object.assign(patch, { ways: [], from: [], open: new Map() });
    for (const patch of this.patches) {
      const goals = [...this.patches.filter((p) => p !== patch), patch];
      for (let k = 0, flight = new Flight(MOST_WAY); k < 5 && patch.ways.length < 3; k++) {
        const to = goals[k % goals.length];
        if (!(yield* this.#way(flight, patch, to, patch.ways))) continue;
        patch.ways.push({ flight, to });
        // One can come down there in this direction.
        to.from.push(flight.yaw[flight.n - 1]);
        flight = new Flight(MOST_WAY);
      }
    }
    // Nobody settles where he would not get away again.
    this.patches = this.patches.filter((p) => p.ways.length > 0);
    for (const patch of this.patches) patch.ways = patch.ways.filter((w) => this.patches.includes(w.to));
    this.patch = this.patches.find((p) => p.ways.length > 0 && p.ways.every((w) => w.to.ways.length > 0));
    if (!this.patch) return;
    this.coming = Math.min(many, ...this.patches.map((p) => p.seats.length));
    this.quiet = birds.time + rng.range(60, 200);
  }

  /** A way round over the houses: up along the street, a circle, and down along the street. */
  *#way(flight, from, to, others) {
    const { birds, rng, level, roofs } = this;
    for (const over of [3, 7]) {
      const high = clamp(roofs - level + over, 9, 24);
      const [top, head, tail] = [level + high, high * 0.9, high * 1.2];
      const rounds = rng.chance(0.75) ? 1 : 0;
      const off = (yield* this.#open(from, high, false)).filter((a) => others.every((w) => Math.cos(w.flight.yaw[0] - a) <= 0.3));
      const on = off.length > 0 ? yield* this.#open(to, high, true) : [];
      for (const a of off) {
        for (const b of on) {
          yield;
          if (!flight.plan({ ...from, yaw: a }, { ...to, yaw: b }, { wings: WINGS.pigeon, top, head, tail, rounds, which: rng.int(0, 1) })) continue;
          if (yield* birds.perches.free(flight, { ...CLOUD, start: from, end: to, after: head, until: flight.length - tail })) return true;
        }
      }
    }
    return false;
  }

  /**
   * Headings in which one can fly off from a patch, or come down on it. Those pieces of a way are straight, and the same whatever is between them; most of
   * what can be in the way is there, so they are looked at once, before any way is worked out.
   */
  *#open(patch, high, down) {
    const key = `${down ? 'on' : 'off'} ${high}`;
    let found = patch.open.get(key);
    if (found) return found;
    found = [];
    const [far, flight] = [3 * high + 2, (this.line ??= new Flight(80))];
    for (const yaw of this.headings) {
      yield;
      const away = { x: patch.x + Math.sin(yaw) * far * (down ? -1 : 1), y: this.level + high, z: patch.z + Math.cos(yaw) * far * (down ? -1 : 1), yaw };
      const here = { x: patch.x, y: patch.y, z: patch.z, yaw };
      if (!flight.plan(down ? away : here, down ? here : away, { wings: WINGS.pigeon, top: this.level + high })) continue;
      const nowhere = { over: 0, wide: CLOUD.wide, seats: [] };
      const needs = down ? { start: nowhere, end: patch, after: flight.length - 1.2 * high } : { start: patch, end: nowhere, until: 0.9 * high };
      if (yield* this.birds.perches.free(flight, { ...CLOUD, ...needs })) found.push(yaw);
    }
    patch.open.set(key, found);
    return found;
  }

  enter() {
    const { birds, rng, patch } = this;
    const seats = patch.seats.slice(0, this.coming);
    if (!seats.every((seat) => birds.room(seat, 'pigeon', 12))) return;
    for (const seat of seats) {
      if (!birds.add({ party: this, kind: 'pigeon', look: rng.int(0, 65535), size: rng.range(0.94, 1.06), rng: rng.fork(`pigeon ${this.coming}`), seat, yaw: rng.range(-Math.PI, Math.PI) })) break;
      this.coming--;
    }
    this.coming = 0;
  }

  update() {
    const { birds, birdsHere: list, rng } = this;
    if (list.length === 0) return;
    if (this.up && list.every((b) => !b.away)) {
      // All of them are down.
      this.up = false;
      this.patch = this.to;
      this.quiet = birds.time + rng.range(80, 260);
    }
    if (this.up) { this.#mind(); return; }
    // Now and then they go up without any reason.
    if (birds.time > this.quiet) { const { x, z } = rng.pick(list); this.alarm ??= { x, z }; }
    if (this.alarm) this.#rise();
  }

  /** Everybody up. */
  #rise() {
    const { birds, birdsHere: list, rng, patch, alarm } = this;
    const { player } = birds;
    // The way that leads away from the player, to where he is not.
    const worth = ({ flight, to }) => {
      const at = Math.atan2(player.x - patch.x, player.z - patch.z);
      return -2 * Math.cos(flight.yaw[0] - at) + Math.min(1.5, Math.hypot(to.x - player.x, to.z - player.z) / 15);
    };
    const best = patch.ways.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    this.flight = best.flight;
    /** Ways that are flown again and again, and not to be written over. */
    this.fixed = new Set(this.patches.flatMap((p) => p.ways.map((w) => w.flight)));
    this.up = true;
    this.alarm = null;
    birds.stats.ups++;
    for (const bird of list) {
      bird.delay = Math.min(1.3, Math.hypot(bird.x - alarm.x, bird.z - alarm.z) / 8) + rng.range(0, 0.3);
      bird.away = true;
      // Everybody keeps his place among the others: on the ground, in the air, where they are only a little further apart and not all at one height, and as
      // far as possible also where they settle.
      const from = [bird.x - patch.x, bird.y - patch.y, bird.z - patch.z];
      const wider = Math.min(1.2, CLOUD.wide / Math.max(0.1, Math.hypot(from[0], from[2])));
      bird.apart = { from, beside: [from[0] * wider, rng.range(-1, 1) * CLOUD.deep, from[2] * wider], to: null };
    }
    this.#settleAt(best.to);
  }

  /** A place on the patch where they will come down for everybody. */
  #settleAt(to) {
    this.to = to;
    const seats = to.seats.slice();
    for (const bird of this.birdsHere) {
      const { from } = bird.apart;
      const off = (seat) => Math.hypot(seat.x - to.x - from[0], seat.z - to.z - from[2]);
      const seat = seats.reduce((a, b) => (off(b) < off(a) ? b : a));
      seats.splice(seats.indexOf(seat), 1);
      bird.seat = seat;
      bird.apart.to = [seat.x - to.x, seat.y - to.y, seat.z - to.z];
    }
  }

  /** On the way: if somebody is where they want to settle, once more round, and down somewhere else if there is another patch. */
  #mind() {
    const { birds, flight, to, longer } = this;
    let [ahead, sum, n] = [0, 0, 0];
    for (const { air, along } of this.birdsHere) {
      if (!air) continue;
      sum += along;
      n++;
      ahead = Math.max(ahead, along);
    }
    this.along = n ? sum / n : 0;
    if (longer?.done) {
      this.longer = null;
      if (!longer.value) return;
      const { way, goal, cut } = longer.value;
      this.spare = way;
      // In time, or was one of them there already?
      if (longer.after > ahead + 1) {
        [this.flight, this.spare] = [way, this.fixed.has(flight) ? null : flight];
        for (const bird of this.birdsHere) if (bird.air) bird.along -= cut;
        this.along -= cut;
        if (goal !== to) this.#settleAt(goal);
      }
      return;
    }
    const rest = flight.length - ahead;
    if (longer || birds.time < this.again || n === 0 || ahead < flight.sinks - 60 || rest < 18) return;
    this.again = birds.time + 0.3;
    if (!birds.disturbs(to, 8.5)) return;
    // From a point some way before the first of them, because it takes up to a second until such a way is found. As long as nobody has begun to look for his
    // place on the ground, that can be on another patch.
    const after = Math.round(ahead + (rest > 45 ? 20 : 9));
    const goals = rest > 30 ? this.patches.filter((p) => p !== to && p.ways.length > 0 && !birds.disturbs(p, 12)) : [];
    this.longer = Object.assign(birds.think(this, this.#round(flight, after, [...goals, to]), to, true), { after });
  }

  /**
   * The same way up to `after` metres, and from there to another patch, or in another circle to the same one.
   * @param {any[]} goals patches, the best one first
   * @returns {Generator<undefined, {way: Flight, goal: any, cut: number} | null, void>} cut: metres at the beginning that have been left out
   */
  *#round(flight, after, goals) {
    const { birds } = this;
    const way = this.spare ?? new Flight(MOST_WAY);
    this.spare = null;
    const from = { ...flight.point(after) };
    let top = from.y;
    for (let k = 0; k < flight.n; k++) top = Math.max(top, flight.y[k]);
    // They may go round for as long as somebody stands there. What lies far behind everybody is forgotten.
    const cut = after > 250 ? after - 80 : 0;
    for (const goal of goals) {
      for (const yaw of goal.from) {
        for (const [rounds, which] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
          way.begin(flight, after, cut);
          yield;
          if (!way.plan(from, { ...goal, yaw }, { wings: WINGS.pigeon, top, head: 2, tail: 14, rounds, which, after: after - cut })) continue;
          if (way.length - after + cut > 45 && (yield* birds.perches.free(way, { ...CLOUD, end: goal, after: after - cut }))) return { way, goal, cut };
        }
      }
    }
    this.spare = way;
    return null;
  }
}

export class Birds {
  /**
   * @param {object} o
   * @param {import('./herd.js').Herd} o.herd whose player, clock, ground and slots they share
   * @param {{take: () => number, give: (slot: number) => void}} o.slots
   * @param {(owner: any, work: Generator, at: {x: number, z: number}, soon?: boolean) => {done: boolean, value: any}} o.think slow work, done piece by piece
   * @param {(x: number, z: number) => boolean} o.seen could the player see something there?
   */
  constructor({ herd, slots, think, seen }) {
    Object.assign(this, { herd, slots, think, seen });
    this.library = herd.library;
    this.nav = herd.nav;
    this.seed = herd.seed;
    this.perches = new Perches({ ground: herd.ground, sites: herd.sites });
    /** @type {Bird[]} */
    this.list = [];
    /** @type {Map<string, Crows | Flock>} */
    this.parties = new Map();
    this.nextLook = 0;
    this.stats = { flights: 0, noWay: 0, ups: 0, off: 0 };
  }

  get time() {
    return this.herd.time;
  }

  get player() {
    return this.herd.player;
  }

  clear() {
    for (const bird of this.list) this.#remove(bird);
    this.list.length = 0;
    this.parties.clear();
  }

  /** Which sites are in use. @param {Iterable<number>} edges ways around the player @param {number} share of the sites that are in use */
  survey(edges, share) {
    const { player, herd, parties } = this;
    for (const edge of edges) {
      for (const site of herd.sites.birds(edge)) {
        const [near] = REACH[site.kind];
        if (site.rank >= share || parties.has(site.key) || Math.hypot(site.x - player.x, site.z - player.z) > near || !herd.ground.knows(site.x, site.z, 8)) continue;
        const party = site.kind === 'crows' ? new Crows(this, site) : new Flock(this, site);
        parties.set(site.key, party);
        party.work = this.think(party, party.prepare(), site);
      }
    }
    for (const [key, party] of parties) {
      if (party.state === 'looking' && party.work.done) party.state = party.coming > 0 ? 'here' : 'none';
      const d = Math.hypot(party.site.x - player.x, party.site.z - player.z);
      party.leaving = party.site.rank >= share || d > REACH[party.site.kind][1];
      if (party.leaving && party.birdsHere.length === 0) { parties.delete(key); herd.forget(party); }
    }
  }

  /** @param {number} dt */
  update(dt) {
    const { herd, parties } = this;
    for (const party of parties.values()) {
      if (party.state !== 'here' || party.leaving) continue;
      if (party.coming > 0 && this.time >= party.again) { party.again = this.time + 0.4; party.enter(); }
      party.update();
    }
    if (this.time >= this.nextLook) this.#notice();
    for (const bird of this.list) {
      // One that only sits there far away need not move in every frame.
      bird.due = (bird.due ?? 0) + dt;
      if (bird.still && bird.old.t >= SWAP && bird.far && (bird.look + herd.round) % 4 !== 0) continue;
      bird.step(Math.min(bird.due, 0.25));
      bird.due = 0;
    }
    this.#leave(dt);
  }

  /** Does another group sit so close to a point, or will it? No two of them share a pole or a piece of ground. */
  claimed(own, x, z, apart) {
    for (const party of this.parties.values()) {
      if (party === own) continue;
      for (const seat of party.seats ?? []) if (Math.hypot(seat.x - x, seat.z - z) < apart) return true;
      for (const patch of party.patches ?? []) if (Math.hypot(patch.x - x, patch.z - z) < apart + patch.wide) return true;
    }
    return false;
  }

  /** Can somebody appear there now? */
  room(seat, kind, room = ROOM) {
    if (kind === 'crow' && this.list.filter((b) => b.kind === 'crow').length >= MOST_CROWS) return false;
    if (this.herd.vacant.length < 30) return false;
    const { player, herd } = this;
    const d = Math.hypot(seat.x - player.x, seat.z - player.z);
    return d > room && (d > 45 || herd.time < herd.filling || !this.seen(seat.x, seat.z)) && !this.disturbs(seat, 1.2);
  }

  add(o) {
    if (this.herd.vacant.length < 4) return null;
    const bird = new Bird({ birds: this, ...o });
    bird.slot = this.slots.take();
    const seen = this.seen(bird.x, bird.z);
    bird.fade = seen ? 0 : 1;
    o.party.birdsHere.push(bird);
    this.list.push(bird);
    return bird;
  }

  #remove(bird) {
    for (const slot of [bird.slot, bird.spare]) if (slot >= 0) this.slots.give(slot);
    bird.slot = bird.spare = -1;
    bird.gone = true;
    for (const seat of bird.party.seats ?? []) if (seat.taken === bird) seat.taken = null;
    this.herd.forget(bird);
  }

  /** Those whose place is out of reach go when nobody sees it, or little by little. */
  #leave(dt) {
    const { player } = this;
    let gone = false;
    for (const bird of this.list) {
      const d = Math.hypot(bird.x - player.x, bird.z - player.z);
      bird.far = d > 40;
      const { party } = bird;
      // One that has flown off over the roofs vanishes in the distance at the end of its way.
      const off = bird.going && bird.air && bird.along > AWAY - 14;
      const leaving = party.leaving || off;
      if (!leaving || (!off && d < 45 && this.seen(bird.x, bird.z))) bird.fade = Math.min(1, bird.fade + 1.2 * dt);
      else bird.fade = d > ROOM && !this.seen(bird.x, bird.z) ? 0 : Math.max(0, bird.fade - dt);
      if (bird.fade > 0 || !leaving) continue;
      this.#remove(bird);
      party.birdsHere.splice(party.birdsHere.indexOf(bird), 1);
      if (off) {
        party.coming++;
        party.again = this.time + party.rng.range(25, 80);
      }
      gone = true;
    }
    if (gone) this.list = this.list.filter((b) => !b.gone);
  }

  // --- who comes near ----------------------------------------------------------------------------------------------------

  /** Is the player so close to a place, or something on wheels or somebody else right there? */
  disturbs({ x, z }, reach) {
    const { player, herd } = this;
    if (Math.hypot(player.x - x, player.z - z) < reach) return true;
    const { wheel } = herd;
    for (let i = 0; i < herd.wheels; i++) if (Math.hypot(wheel.x[i] - x, wheel.z[i] - z) < 1 + wheel.l[i]) return true;
    return this.#somebody(x, z, 0.7);
  }

  /** Does somebody of the crowd stand or walk so close to a point? */
  #somebody(x, z, reach) {
    const people = this.herd.people?.();
    if (!people) return false;
    const { active } = people;
    for (let i = 0, n = people.used ?? people.count ?? people.x.length; i < n; i++) if ((!active || active[i]) && Math.abs(people.x[i] - x) < reach && Math.abs(people.z[i] - z) < reach) return true;
    return false;
  }

  /** Would a bird on this way fly through anybody, where it is low enough for that? As they stand now: it is there in a moment. */
  #through(flight, level) {
    const { player, herd } = this;
    const { wheel } = herd;
    const keep = Math.min(2 * APART, Math.hypot(player.x - flight.x[0], player.z - flight.z[0]) - 0.05);
    for (let s = 0.6; s < flight.length; s += 0.8) {
      const { x, y, z } = flight.point(s);
      if (y > level + ABOVE - 0.2) continue;
      if (Math.hypot(player.x - x, player.z - z) < keep) return true;
      if (y < level + 2 && this.#somebody(x, z, APART)) return true;
      for (let i = 0; i < herd.wheels; i++) if (Math.hypot(wheel.x[i] - x, wheel.z[i] - z) < wheel.l[i] + 0.4) return true;
    }
    return false;
  }

  #notice() {
    this.nextLook = this.time + LOOK;
    const { player, herd } = this;
    const { wheel } = herd;
    const people = herd.people?.();
    const crowd = people ? people.used ?? people.count ?? people.x.length : 0;
    for (const party of this.parties.values()) {
      const list = party.birdsHere;
      if (list.length === 0 || party.up) continue;
      // Who is anywhere near this group?
      const { x: cx, z: cz } = party.patch ?? party.site;
      const [near, reach] = [[], party.patch ? 9 : 24];
      for (let i = 0; i < crowd; i++) if ((!people.active || people.active[i]) && Math.abs(people.x[i] - cx) + Math.abs(people.z[i] - cz) < reach * 1.4) near.push(i);
      for (const bird of list) {
        if (bird.air || !bird.seat || bird.seat.high) continue;
        const d = Math.hypot(player.x - bird.x, player.z - bird.z);
        const close = d < (bird.kind === 'crow' ? bird.shy : 5.2) && player.y - bird.y > -2.6;
        let hit = close ? player : null;
        for (let i = 0; i < herd.wheels && !hit; i++) {
          const [dx, dz] = [bird.x - wheel.x[i], bird.z - wheel.z[i]];
          if (Math.abs(dx) + Math.abs(dz) > 12) continue;
          const [s, c] = [Math.sin(wheel.yaw[i]), Math.cos(wheel.yaw[i])];
          const ahead = dx * s + dz * c - wheel.l[i];
          if (Math.abs(dx * c - dz * s) < wheel.w[i] + 0.6 && ahead > -2 * wheel.l[i] && ahead < 0.8 + wheel.v[i] * 1.1) hit = { x: wheel.x[i], z: wheel.z[i] };
        }
        if (hit) {
          bird.alarm = true;
          if (bird.way) herd.hasten(bird.way);
          if (party.patch) party.alarm ??= { x: hit.x, z: hit.z };
          continue;
        }
        for (const i of near) {
          const [dx, dz] = [bird.x - people.x[i], bird.z - people.z[i]];
          const gap = Math.hypot(dx, dz);
          if (gap > 0.95) continue;
          if (gap < 0.4 && bird.kind === 'crow') bird.alarm = true;
          else if (bird.seat.ground) bird.push = { x: dx, z: dz };
          break;
        }
      }
    }
  }

  // --- where next --------------------------------------------------------------------------------------------------------

  /**
   * A crow wants to know where it can go next. The answer comes later: `done`, and `value`: a seat, which is its own from then on, and a way there; or no
   * seat and a way up and away.
   */
  ask(bird) {
    return this.think(bird, this.#route(bird), bird, bird.alarm);
  }

  #from({ x, y, z }, yaw) {
    return { x, y, z, yaw };
  }

  *#route(bird) {
    const { party, rng } = bird;
    const { player, perches } = this;
    const flight = new Flight(110);
    for (let k = 0; k < 12; k++) {
      // If there is no such way: in narrower bends, and off in any direction.
      const wings = k < 4 ? WINGS.crow : NIMBLE;
      const free = party.seats.filter((s) => !s.taken && s !== bird.seat && Math.hypot(s.x - bird.x, s.z - bird.z) > 5);
      if (free.length === 0) break;
      // Disturbed, up onto something, or at least far away.
      const worth = (s) => (bird.alarm ? (s.high ? 4 : 1) * Math.min(3, Math.hypot(s.x - player.x, s.z - player.z) / 8) : s.ground ? 2 : s.high ? 2.5 : 1);
      const seat = rng.weighted(free.map((s) => [s, worth(s) + 0.05]));
      if (!seat.high && this.disturbs(seat, 8)) { yield; continue; }
      const level = Math.min(this.herd.ground.level(bird.x, bird.z), this.herd.ground.level(seat.x, seat.z));
      const line = Math.atan2(seat.x - bird.x, seat.z - bird.z);
      const at = Math.atan2(player.x - bird.x, player.z - bird.z);
      for (const over of [1, 2.6, 5.5, 9]) {
        yield;
        let a = line + rng.range(-1, 1) * (k < 4 ? 0.5 : 2);
        // Not at the player.
        if (Math.hypot(player.x - bird.x, player.z - bird.z) < 12 && Math.cos(a - at) > 0.3) a = at + (wrap(a - at) >= 0 ? 1 : -1) * rng.range(1.4, 2);
        const top = Math.max(bird.y + over, seat.y + over, level + ABOVE);
        if (!flight.plan(this.#from(bird, a), { ...seat, yaw: line + rng.range(-0.5, 0.5) }, { wings, top })) continue;
        if (this.#through(flight, level) || !(yield* perches.free(flight, { wide: SPAN, start: bird.seat, end: seat }))) continue;
        if (seat.taken) break;
        seat.taken = bird;
        this.stats.flights++;
        return { flight, seat };
      }
    }
    // Nowhere to sit. Whoever is disturbed goes all the same, over the roofs, away from what disturbs it, and is not back for a while.
    for (let k = 0; bird.alarm && k < 14; k++) {
      yield;
      const a = Math.atan2(bird.x - player.x, bird.z - player.z) + rng.range(-1, 1) * Math.min(2.6, 0.5 + 0.2 * k);
      const y = this.herd.ground.level(bird.x, bird.z) + HIGH_UP;
      const to = { x: bird.x + Math.sin(a) * AWAY, y, z: bird.z + Math.cos(a) * AWAY, yaw: a };
      if (!flight.plan(this.#from(bird, a), to, { wings: NIMBLE, top: y })) continue;
      if (this.#through(flight, y - HIGH_UP) || !(yield* perches.free(flight, { wide: SPAN, start: bird.seat, end: { over: 0, wide: SPAN } }))) continue;
      this.stats.off++;
      return { flight, seat: null };
    }
    this.stats.noWay++;
    return null;
  }
}
