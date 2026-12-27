// Which way vehicles go, and who may use a crossing when.
//
// Hardly any crossing in the town has lights, so vehicles settle it among themselves. Nobody enters a crossing before it has
// the right to go all the way through, up to a place where it can stand without being in anybody's way. Crossings linked by
// streets shorter than a vehicle therefore count as one, a hub (see Network).
//
// Everybody chooses his way through the whole hub at once, by where it comes out: if each crossing of a roundabout were chosen by
// itself, many would go round and round in it.
//
// Where the ways of two vehicles meet, it is settled when the second of them gets its right who goes first there; the other
// one stays short of that place until the first has left it (Order), or drives behind it if their ways are one from there on. The
// one who asks may go
//   * second, if the other one will be gone by the time it gets there, or not much later: the longer its way through the
//     crossing, the longer it may stand in there;
//   * first, if it will be gone before the other one can get there;
//   * otherwise not yet.
// And when the one who goes first turns out to come much later, because he has to wait for others himself, they change places.
//
// That nobody waits for ever follows from the rules, not from luck:
//   * who has the right to go through has somewhere to go, and so gets out of the way;
//   * no right is given if it would close a circle of vehicles that wait for each other;
//   * where somebody has to wait for others, the streets take turns, as with a policeman. The turn goes to the street where
//     somebody has waited longest since its last one, and stays there until all have gone who were waiting when it began.
//     Others go along if their way does not meet that of anybody who still waits for his turn, or if they will be gone before
//     he can get there. When something is stuck in the crossing, the turn passes on;
//   * who finds the street beyond full keeps nobody from going elsewhere, but has first choice of the room that comes free;
//   * a right lapses while the one who has it does not get on;
//   * and whatever these rules say: who has waited for OVERDUE seconds and sees that nobody stands in his way goes, before all
//     others, the one who has waited longest first. LEFT seconds later nobody else gets in front of him any more.

import { EMPTY, PERSON, PLAYER } from './bodies.js';

const { abs, atan2, ceil, cos, floor, max, min, sin, sqrt } = Math;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const PLAN_AHEAD = 70; // m of route kept ready
const ALONG = 6; // times as likely as elsewhere: whoever is on Grand Road mostly stays on it
const TURNS_BACK = 0.05; // as likely as one who goes straight on, times 3: hardly anybody turns round in a crossing
export const LINE = 0.25; // m between a waiting vehicle and the line
const PATIENCE = 8; // s that a turn lasts at most, from when the crossing should be clear for it
const LONGEST = 14; // s that this may take
const IN = 0.6; // m beyond the line from where somebody counts as being in the crossing
const SPARE = 1.2; // s between two vehicles at a place where their ways meet, if the later one goes first
const SLACK = 7; // m of way through a crossing for every second that somebody may have to wait in it until another one has left such a place
const PAIRS = 40000; // most pairs of turns for which it is remembered where they meet
const EVERY = 3; // steps from one decision at a hub to the next
const UNUSED = 4; // s without getting closer, after which a right that was not used yet is given back
const MARGIN = 0.35; // m between two vehicles on ways that count as not meeting
const LAPSE = 8; // s without moving, after which a right counts only for the place where the vehicle stands
const LET_GO = 12; // s that somebody in a crossing lets another one go first
const OVERDUE = 18; // s of waiting after which only what can be seen counts
const LEFT = 3; // s that others may still pass before somebody who has waited so long
const TRIES = 26; // s after which somebody whose way would only brush past those who wait beside him just tries it, if the crossing is empty
const BRUSH = 0.25; // m
const ENDS = 6; // m behind a crossing: a ride that ends there goes through it on its line,
const BACK_BY = 14; // unless it has not got there within so many s
const WAITED = 1000; // priority of these,
const INSIDE = 2000; // and of those who are in the crossing already
const GETS_ON = 0.4; // m/s: whoever is faster than that will be out of the way
const BEHIND = 0.8; // m that somebody must be past the place where another one joins his way
const VEER = 13; // m before the end of a street from where it shows where somebody will turn
const SHIFT = 0.25; // m between two ways of a ride through a crossing that are told apart

/** Crossings that belong together. */
class Hub {
  constructor() {
    this.nodes = [];
    /** @type {Grant[]} */
    this.grants = [];
    /** @type {import('./network.js').Track | null} the street whose turn it is */
    this.street = null;
    // The ways of those who still wait for it there, how far off these are, who they are, and when they can go.
    this.ways = [];
    this.dists = [];
    this.owners = [];
    this.clears = [];
    // When the turn began, when the crossing should be clear for it, and when somebody last waited for it.
    this.since = this.due = this.held = -0;
    this.requests = [];
    this.phase = 0; // in which steps it is dealt with
  }
}

/** The right of one vehicle to use one turn. Distances are measured along its way (Vehicle.odoTrack). */
class Grant {
  constructor(v, turn, entry, total, line, first, start, at, since) {
    this.v = v;
    this.turn = turn;
    this.node = turn.node;
    this.entry = entry; // street from which it comes into the hub
    this.total = this.side = this.line = this.first = this.start = this.until = this.at = this.since = -0;
    this.total = total; // change of heading on its whole way through
    this.side = v.le; // its place on that street, to the left
    this.line = line; // where it had to wait for it: beyond that it is in the way of others
    this.first = first; // where the first crossing begins that was asked for together with this one
    this.start = start;
    this.until = start + turn.length + v.hl + 0.3;
    this.at = at; // where it last got on, and when
    this.since = since;
    this.live = true; // not given back yet
  }
}

/** Somebody has to stay short of a place on its way until another one is out of it. Both are measured along their own ways. */
class Order {
  /** g, own: a right of the one who goes first, and of the one who waits; there, here: the same place as the other order has it */
  constructor(g, own, there, here) {
    this.g = g;
    this.own = own;
    this.place = this.until = this.end = this.start = this.done = this.over = -0;
    this.place = here.start; // for the front of the one who waits
    this.until = there.done; // for the rear of the one who goes first
    this.end = there.over; // the same, but when their ways part again: until there the other one drives behind it
    this.start = there.start; // and the other way round, if it were the other one that went first
    this.done = here.done;
    this.over = here.over;
  }

  turned() {
    return new Order(this.own, this.g, { start: this.place, done: this.done, over: this.over }, { start: this.start, done: this.until, over: this.end });
  }
}

export class Crossings {
  /**
   * @param {import('./network.js').Network} network
   * @param {import('../../shared/rng.js').Rng} rng
   * @param {{reroutes: number, overdue: number}} counters
   * @param {import('./bodies.js').Bodies} bodies
   */
  constructor(network, rng, counters, bodies) {
    this.network = network;
    this.rng = rng;
    this.counters = counters;
    this.bodies = bodies;
    this.time = -0;
    this.steps = 0;
    this.requests = [];
    this.hubs = []; // those where somebody asks in this step
    this.row = [];
    this.turns = []; // the turns on the way through that is being asked for, the same for the file it is in, and how far off they are
    this.ways = [];
    this.dists = [];
    this.stuck = false; // somebody waits in a street between them
    this.hindrance = -1; // body that stands in the way, see #open()
    this.entry = null; // the street from which it goes in, and its change of heading altogether
    this.total = -0;
    this.known = []; // turns that remember where others meet them, and how many of these
    this.pairs = 0;
    this.round = 0; // counts the times somebody asks
    this.orders = []; // where the ways of the one who asks meet those of others; second: do they go first there?
    this.before = []; // those who would go before the one that asks, and after it
    this.after = [];
    this.longest = -0; // s, longest wait at a line so far
    network.hubs.forEach((hub, i) => {
      hub.grants.length = 0;
      hub.street = null;
      hub.phase = i % EVERY;
    });
    for (const lane of network.lanes) lane.wantedAt = lane.servedAt = -Infinity;
  }

  // --- the way -------------------------------------------------------------------------------------------------------

  /** Keep enough of the way ahead decided, and always as far as beyond the next crossing. */
  extend(v) {
    if (v.mode === 'ride') return;
    let ahead = v.track.length - v.s;
    for (const t of v.route) ahead += t.length;
    for (;;) {
      const last = v.route.length ? v.route[v.route.length - 1] : v.track;
      if (ahead >= PLAN_AHEAD && last.kind === 'lane' && last.node.hub !== last.begin.hub) return;
      const way = last.kind === 'turn' ? [last.to] : this.#choose(v, last);
      if (way === null) return;
      ahead += this.#follow(v, way);
    }
  }

  /** Add these turns and streets to the way of v, and tell how long they are. */
  #follow(v, way) {
    let length = 0;
    for (const t of way) {
      if (t.kind === 'turn') this.network.rooms(t);
      v.route.push(t);
      length += t.length;
    }
    return length;
  }

  /**
   * The ways out of the crossings that belong together, from the end of a street: the shortest to each street that leads away
   * from them, for vehicles of one size class. bend: change of heading altogether.
   * @returns {Array<{way: import('./network.js').Track[], to: import('./network.js').Track, bend: number}>}
   */
  #ways(lane, size) {
    lane.ways ??= [];
    if (lane.ways[size] !== undefined) return lane.ways[size];
    const { hub } = lane.node;
    const inside = (l) => l.begin.hub === hub && l.node.hub === hub;
    const open = [{ last: lane, way: [], length: 0 }];
    const done = new Set();
    const found = new Map();
    while (open.length > 0) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i].length < open[k].length) k = i;
      const [{ last, way, length }] = open.splice(k, 1);
      if (last !== lane && !inside(last)) {
        const d = last.yaw[0] - lane.yaw[lane.n];
        if (!found.has(last)) found.set(last, { way, to: last, bend: atan2(sin(d), cos(d)) });
        continue;
      }
      if (done.has(last)) continue;
      done.add(last);
      for (const t of last.next) if (t.allow & (1 << size)) open.push({ last: t.to, way: [...way, t, t.to], length: length + t.length + (inside(t.to) ? t.to.length : 0) });
    }
    return (lane.ways[size] = [...found.values()]);
  }

  /** Where to go at the end of a street, and how: see #ways(). not: a turn to begin with, or a street, that is out of the question */
  #choose(v, lane, not = null) {
    const slow = v.kind.cruise < 4;
    const late = lane === v.track && lane.length - v.s < 20; // too late to change over to the other side of the street
    const weigh = ({ way, to, bend }) => {
      if (way[0] === not || to === not) return 0;
      const turn = abs(bend);
      let w = turn < 0.6 ? 3 : turn > 2.5 ? (way[0].node.turning ? 3 : TURNS_BACK) : bend > 0 ? 1.1 : 0.8;
      if (lane.grand && to.grand) w *= ALONG;
      else if (to.rank > lane.rank) w *= 1.4;
      else if (to.rank < lane.rank) w *= slow || v.bit === 1 ? 0.8 : 0.35;
      let load = 0;
      for (const u of to.users) if (u.v < 0.5) load++;
      if (late && turn > 0.6 && v.e * way[0].bend < 0 && abs(v.e) > 0.8) w *= 0.25; // from the wrong side of the street
      if (to.shut & v.bit) w *= 1e-4; // it does not get through there; only if there is no other way at all
      return w / (1 + load * 0.7);
    };
    const ways = this.#ways(lane, v.kind.size);
    let total = 0;
    for (const w of ways) total += weigh(w);
    if (total <= 0) return null;
    let r = this.rng.float() * total;
    for (const w of ways) {
      r -= weigh(w);
      if (r < 0) return w.way;
    }
    return null;
  }

  /** Streets have been closed to some: whoever wanted to go there thinks again, unless he is in the crossing already. */
  avoid(live) {
    for (const v of live) {
      if (v.mode !== 'drive') continue;
      for (let i = 1; i < v.route.length; i++) {
        const to = v.route[i];
        if (to.kind !== 'lane' || !(to.shut & v.bit) || v.route[i - 1].kind !== 'turn') continue;
        if (v.grants.length > 0) {
          if (i === 1 && v.track.kind === 'lane' && v.track.length - v.s < v.hl + 1) break;
          this.drop(v);
        }
        v.route.length = i - 1;
        break;
      }
    }
  }

  /** Take another way at the next crossing, because the street beyond it is full. */
  #reroute(v) {
    const i = v.route.indexOf(v.gate);
    if (i < 0) return;
    const from = i === 0 ? v.track : v.route[i - 1];
    if (from.kind !== 'lane') return;
    const other = this.#choose(v, from, this.turns[this.turns.length - 1].to); // see #through()
    v.rerouted = this.time;
    if (other === null) return;
    v.route.length = i;
    this.#follow(v, other);
    this.counters.reroutes++;
    this.extend(v);
    this.#look(v);
  }

  /** The same because somebody stands in the crossing; gives back the right to use it. */
  detour(v) {
    const turn = v.route[0];
    if (!turn || turn.kind !== 'turn') return;
    const other = this.#choose(v, v.track, turn);
    v.rerouted = this.time;
    if (other === null) return;
    v.stuck = 0;
    this.drop(v);
    v.route.length = 0;
    this.#follow(v, other);
    this.counters.reroutes++;
  }

  // --- rights --------------------------------------------------------------------------------------------------------

  /** One step of dt seconds: take back what is no longer needed and give out what is free. */
  step(live, time, dt) {
    const { requests, hubs } = this;
    this.time = time;
    const phase = ++this.steps % EVERY;
    requests.length = hubs.length = 0;
    for (const v of live) {
      if (v.mode !== 'drive' && v.mode !== 'ride') continue;
      this.extend(v);
      this.#giveBack(v);
      this.#look(v);
      if (!v.gate) {
        if (!v.grants.length) v.wait = 0;
        continue;
      }
      if (v.gateDist - v.hl - LINE < -0.8) {
        this.#give(v, v.gate, v.gate.from, v.gate.bend, v.gateDist, -Infinity, -Infinity); // already in it, however that came about
        v.gate = null;
        continue;
      }
      const toLine = v.lineDist - v.hl - LINE;
      if (v.v < 0.6 && toLine < 8) {
        if (v.wait === 0) v.came = time;
        v.wait += dt;
      }
      // Early enough not to brake for nothing.
      if (toLine < v.v * 1.7 + 5 && time >= v.pause && v.gate.node.hub.phase === phase) {
        const without = min(v.wait, v.gate.from === null ? Infinity : time - v.gate.from.servedAt); // s since the last turn of its street
        v.priority = without + v.wait * 0.1 + v.gate.rank * 1.5 - (v.gate.bend < -0.6 ? 1.5 : 0) + (toLine < -IN || this.#inside(v) ? INSIDE : v.wait > OVERDUE ? WAITED + v.wait : 0);
        requests.push(v);
      }
    }
    requests.sort((a, b) => b.priority - a.priority || a.slot - b.slot);
    for (const v of requests) {
      const { hub } = v.gate.node;
      if (hub.requests.length === 0) hubs.push(hub);
      hub.requests.push(v);
    }
    for (const hub of hubs) this.#settle(hub);
  }

  /** Give out the rights at one hub. */
  #settle(hub) {
    const { requests } = hub;
    const { time } = this;
    hub.ways.length = hub.dists.length = hub.owners.length = hub.clears.length = 0;
    for (const v of requests) if (v.wait > OVERDUE) this.#ask(v);
    const kept = hub.ways.length;
    if (hub.street !== null) {
      this.#row(hub);
      if (hub.held !== time || time > hub.due + PATIENCE) {
        // All have gone, or something is stuck.
        hub.street.servedAt = time;
        hub.street = null;
        hub.ways.length = hub.dists.length = hub.owners.length = hub.clears.length = kept;
      }
    }
    for (const v of requests) {
      if (v.gate === null || v.asked === time) continue;
      const before = hub.street;
      this.#ask(v);
      if (hub.street !== before) this.#row(hub);
    }
    requests.length = 0;
  }

  /** Ask for everybody in the street whose turn it is, from the front to the back. */
  #row(hub) {
    const { row } = this;
    row.length = 0;
    for (const v of hub.requests) if (v.gate !== null && v.asked !== this.time && v.gate.from === hub.street) row.push(v);
    row.sort((a, b) => b.ls + b.hl - a.ls - a.hl || a.slot - b.slot);
    for (const v of row) this.#ask(v);
  }

  /** Is that body somebody on his way through the crossing? */
  #passing(i, hub) {
    for (const g of hub.grants) if (g.v.slot === i) return g.v.idle < LAPSE && g.v.back <= 0;
    return false;
  }

  /** Keep the ways that were just looked up for v free from others, from the time on when they should be clear. turn: is it among those whose turn it is? */
  #hold(hub, v, clear, turn = true) {
    const { time } = this;
    v.held = time;
    if (turn) hub.held = time;
    for (let k = 0; k < this.ways.length; k++) {
      hub.ways.push(this.ways[k]);
      hub.dists.push(this.dists[k]);
      hub.owners.push(v);
      hub.clears.push(clear);
    }
  }

  #ask(v) {
    const { turns, ways, dists, time } = this;
    const { hub } = v.gate.node;
    v.asked = time;
    v.rival = null;
    v.denied = 'queued';
    const waits = hub.street !== null && hub.street === v.gate.from && v.came <= hub.since; // it is among those who have the turn
    const overdue = v.wait > OVERDUE;
    const order = overdue ? 0 : this.#queued(v);
    if (order > 0) {
      if (waits && order === 1) {
        this.#through(v);
        this.#hold(hub, v, hub.due);
      }
      return;
    }
    this.#through(v);
    v.denied = 'hemmed in';
    if (!overdue && this.#hemmed(v, ways[0].e0)) {
      if (waits) this.#hold(hub, v, hub.due);
      return;
    }
    const exit = turns[turns.length - 1].to;
    const { entry } = this;
    const taken = exit !== null && exit.wantedAt === time && exit.wantedFrom !== entry;
    v.denied = overdue ? 'blocked' : taken ? 'taken' : this.stuck ? 'stuck' : 'no room';
    if (overdue ? !this.#open(v, null, v.wait > TRIES && hub.grants.length === 0 && abs(v.e - ways[0].e0) < BRUSH) : taken || this.stuck || !this.#roomBeyond(v, exit, hub)) {
      if (exit !== null && exit.wantedAt !== time && v.wait > 2 && !overdue) {
        exit.wantedAt = time;
        exit.wantedFrom = entry;
      }
      if (overdue && this.#passing(this.hindrance, hub)) {
        this.#hold(hub, v, v.came + OVERDUE + LEFT, false); // when those in its way are out, it goes: no others get in meanwhile
        return;
      }
      if (v.wait > 6 && !v.ride && time > v.rerouted + 6) this.#reroute(v);
      return;
    }
    let free = true;
    let clear = time; // when it can go
    const { orders, before, after } = this;
    orders.length = before.length = after.length = 0;
    const round = ++this.round;
    for (const { v: w } of hub.grants) {
      if (w === v || w.round === round) continue;
      w.round = round;
      const when = this.#order(v, w, hub);
      if (when === 0) continue;
      free = false;
      if (when >= clear) {
        clear = when;
        v.rival = w;
      }
    }
    if (free && before.length > 0 && after.length > 0 && this.#circular(hub)) {
      free = false;
      clear = time + 1;
    }
    const busy = !free;
    v.denied = busy ? 'crossing busy' : 'not its turn';
    if (free && v.priority < INSIDE) {
      for (let i = 0; i < hub.ways.length && free; i++) {
        const w = hub.owners[i];
        if (entry !== null && w.gate !== null && w.gate.from === entry) continue; // out of the same street they go one after the other
        const reach = w.hw + v.hw + MARGIN;
        for (let k = 0; k < ways.length && free; k++) {
          if (!this.#meet(ways[k], hub.ways[i], 0, reach)) continue;
          const theirs = max(time, min(hub.clears[i], hub.due)) + soonest(w, hub.dists[i] + this.b0 * hub.ways[i].step - w.hl);
          if (this.#gone(v, k, this.a2) > theirs) free = false;
        }
      }
    }
    if (free) {
      const first = v.odoTrack + dists[0];
      const line = v.odoTrack + v.lineDist;
      for (let i = 0; i < ways.length; i++) {
        if (v.ride) this.#keepTo(v.track, turns[i], ways[i]);
        else if (ways[i] !== turns[i]) {
          v.route[v.route.indexOf(turns[i])] = ways[i];
          this.network.rooms(ways[i]);
        }
        this.#give(v, ways[i], entry, this.total, dists[i], line, first);
      }
      const own = v.grants.length - ways.length;
      for (const { k, g, mine, theirs, second } of orders) {
        if (second) v.after.push(new Order(g, v.grants[own + k], theirs, mine));
        else g.v.after.push(new Order(v.grants[own + k], g, mine, theirs));
      }
      v.gate = null;
      v.stuck = 0;
      if (overdue) this.counters.overdue++;
      return;
    }
    if (!busy || v.wait === 0) return;
    if (overdue) {
      this.#hold(hub, v, min(clear, v.came + OVERDUE + LEFT), false); // nobody else gets in front of it from now on
      return;
    }
    if (entry === null) return;
    if (hub.street === null) {
      hub.street = entry;
      hub.since = time;
      hub.due = min(clear, time + LONGEST);
    }
    if (hub.street === entry && v.came <= hub.since) this.#hold(hub, v, clear);
  }

  #giveBack(v) {
    const { behind } = v;
    for (let i = behind.length - 1; i >= 0; i--) if (!behind[i].g.live || behind[i].g.v.odoTrack - behind[i].g.v.hl >= behind[i].end) behind.splice(i, 1);
    for (let i = v.grants.length - 1; i >= 0; i--) {
      const g = v.grants[i];
      if (v.odoTrack > g.at + 0.6) {
        g.at = v.odoTrack;
        g.since = this.time;
      }
      const entered = v.odoTrack + v.hl >= g.line + IN;
      if (entered && v.wait > 0) {
        this.longest = max(this.longest, v.wait);
        v.wait = v.missed = 0;
      }
      const unused = !entered && this.time - g.since > UNUSED;
      if (v.odoTrack < g.until && !unused) continue;
      if (unused) {
        v.pause = this.time + 1.5; // something is in its way: let the others go meanwhile
        // Not once, and a house is close: back a little, and on to where there is a way through.
        if (++v.missed % 5 === 2 && g.turn.walled && v.back <= 0 && g.line - v.odoTrack - v.hl < 1.5 && (v.mode === 'drive' || v.mode === 'ride')) {
          v.asking = 0;
          v.back = 2;
        }
        for (let k = v.after.length - 1; k >= 0; k--) if (v.after[k].g.node.hub === g.node.hub) v.after.splice(k, 1);
      }
      this.#return(g);
      v.grants.splice(i, 1);
    }
  }

  #return(g) {
    g.live = false;
    const { grants } = g.node.hub;
    grants.splice(grants.indexOf(g), 1);
  }

  drop(v) {
    for (const g of v.grants) this.#return(g);
    v.grants.length = 0;
    v.after.length = v.behind.length = 0;
    v.gate = null;
  }

  #give(v, way, entry, total, dist, line, first) {
    const g = new Grant(v, way, entry, total, line, first, v.odoTrack + dist, v.odoTrack, this.time);
    v.grants.push(g);
    g.node.hub.grants.push(g);
  }

  #has(v, turn) {
    for (const g of v.grants) if (g.turn === turn) return true;
    return false;
  }

  /** Does it stand in the hub it asks for already? Then it has to get out, whoever else waits. */
  #inside(v) {
    for (const g of v.grants) if (g.node.hub === v.gate.node.hub && v.odoTrack + v.hl >= g.line + IN) return true;
    return false;
  }

  /** The first crossing ahead that a vehicle may not use yet; and where it will turn, when that is close. */
  #look(v) {
    v.gate = null;
    v.gateDist = v.lineDist = Infinity;
    v.veer = 0;
    if (v.ride) {
      for (const g of v.track.gates) {
        if (g.s1 < v.s - v.hl) continue;
        if (v.veer === 0 && g.s0 > v.s && g.s0 - v.s < VEER) v.veer = g.turn.bend;
        if (this.#has(v, g.turn)) continue;
        v.gate = g.turn;
        v.gateDist = g.s0 - v.s;
        v.lineDist = v.gateDist - g.pull;
        break;
      }
      return;
    }
    let base = v.track.length - v.s;
    if (v.track.kind === 'lane' && base < VEER && v.route.length) v.veer = v.route[0].bend;
    for (const t of v.route) {
      if (t.kind === 'turn' && t.node.controlled && !this.#has(v, t)) {
        v.gate = t;
        v.gateDist = base;
        v.lineDist = base - t.from.pull;
        break;
      }
      base += t.length;
      if (base > 45) break;
    }
  }

  /** Everything a vehicle has to ask for together with its gate: up to a street that leads out of the hub. */
  #through(v) {
    const { turns, ways, dists, network } = this;
    turns.length = ways.length = dists.length = 0;
    this.stuck = false;
    // In the file for its place across the street when it gets there.
    const add = (turn, dist, e) => {
      const way = v.ride ? this.#planned(turn, e) : network.file(turn, e, v.kind.size);
      turns.push(turn);
      ways.push(way);
      dists.push(dist);
      return v.ride ? way.shift : way.e1;
    };
    const pass = (lane) => {
      for (const u of lane?.users ?? []) if (u !== v && u.gate !== null && u.gate.from === lane) this.stuck = true;
    };
    // Where a ride ends soon after a crossing it is back on its line, that is at the kerb, before it goes through.
    const back = (turn, e) => (v.ride && v.wait < BACK_BY && v.track.length - v.track.gates.find((g) => g.turn === turn).s1 < ENDS + 5 * abs(e) ? 0 : e);
    let e = add(v.gate, v.gateDist, v.ride || v.track === v.gate.from ? back(v.gate, v.gateDist - v.hl > 4 ? v.et : v.e) : 0);
    this.entry = v.gate.from;
    this.total = v.gate.bend;
    const { hub } = v.gate.node;
    if (v.ride) {
      const { gates } = v.track;
      let i = 0;
      while (gates[i].turn !== v.gate) i++;
      for (i++; i < gates.length && gates[i].turn.node.hub === hub; i++) {
        if (this.#has(v, gates[i].turn)) continue;
        pass(gates[i].turn.from);
        e = add(gates[i].turn, gates[i].s0 - v.s, back(gates[i].turn, e));
        this.total += gates[i].turn.bend;
      }
      return;
    }
    let dist = v.gateDist + v.gate.length;
    for (let i = v.route.indexOf(v.gate) + 1; i + 1 < v.route.length; i += 2) {
      const lane = v.route[i];
      const turn = v.route[i + 1];
      if (lane.node.hub !== hub) break;
      dist += lane.length;
      pass(lane);
      if (turn.node.controlled && !this.#has(v, turn)) e = add(turn, dist, e);
      this.total += turn.bend;
      dist += turn.length;
    }
  }

  /** A ride keeps to its plan, but where that is `wide` it goes through e metres to the left of its line, or nearly so. */
  #planned(turn, e) {
    const base = turn.base ?? turn;
    const k = base.wide === null ? 0 : Math.trunc(clamp(e, base.wide.lo, base.wide.hi) / SHIFT);
    if (k === 0) return base;
    base.files ??= new Map();
    if (!base.files.has(k)) base.files.set(k, base.beside(k * SHIFT));
    return base.files.get(k);
  }

  /** From now on a ride keeps to this way through a crossing. */
  #keepTo(track, turn, way) {
    track.gates.find((g) => g.turn === turn).turn = way;
    const { wide } = way.base ?? way;
    if (wide === null) return;
    for (let i = wide.from; i <= wide.to; i++) {
      track.roomL[i] = wide.room + way.shift;
      track.roomR[i] = track.off[i] = wide.room - way.shift;
    }
  }

  /** Is somebody in front who has to wait for the same crossing? 0: no; 1: yes, but he is about to go; 2: yes. */
  #queued(v) {
    let order = 0;
    for (const u of v.lane?.users ?? []) {
      if (u === v || u.ls <= v.ls || !u.gate || u.gate.node !== v.gate.node) continue;
      let { le } = v;
      if (v.ride && (v.gate.base ?? v.gate).wide === null) {
        // It keeps to its plan, which may lead to where the other one stands.
        const { track } = v;
        const i = min(track.n, Math.round((v.s + u.ls - v.ls) / track.step));
        if (track.laneAt[i] === v.lane) le = track.laneE[i];
      }
      const left = u.le - le;
      const more = u.gate.bend - v.gate.bend; // it turns further left than we do, and passes in front of us if we are on that side
      if (abs(left) < u.hw + v.hw + 0.1 || (more > 0.5 && left < 0) || (more < -0.5 && left > 0)) order = max(order, u.held === this.time ? 1 : 2);
    }
    return order;
  }

  /** Would v have to swing out to where somebody waits beside it? Then that one goes first. */
  #hemmed(v, e0) {
    const shift = e0 - v.le;
    if (v.ride || v.lane === null || v.lane !== v.gate.from || abs(shift) < 0.25) return false;
    for (const u of v.lane.users) {
      if (u === v || !u.gate || abs(u.ls - v.ls) > u.hl + v.hl) continue;
      const left = u.le - v.le;
      const wide = u.hw + v.hw + 0.1;
      if (left * shift > 0 && abs(left) < wide + abs(shift) && (u.ls >= v.ls || abs(left) >= wide)) return true;
    }
    return false;
  }

  /**
   * Metres by which w is ahead of v, when they come out of the same street in different files and cannot go through side by
   * side; otherwise 0. Whoever is behind has to stay there, although there is still nobody straight in front of it.
   */
  ahead(v, w) {
    for (const a of v.grants) {
      for (const b of w.grants) {
        if (a.turn === b.turn || a.node !== b.node || a.entry === null || a.entry !== b.entry) continue;
        if (abreast(w, b.turn, v, a.turn)) continue;
        return max(0, a.start + a.turn.length - v.odoTrack - (b.start + b.turn.length - w.odoTrack));
      }
    }
    return 0;
  }

  /**
   * Who goes first where the way that v asks for meets that of w, which has its right already? Notes it in this.orders and
   * returns 0; or, when neither will do, when v can go behind w.
   */
  #order(v, w, hub) {
    const { ways, dists, time, orders, before, after } = this;
    if (w.idle > LAPSE && this.#open(v, w)) return 0; // it does not get on, and does not stand in the way either
    const at = orders.length;
    const beside = v.ride ? 0 : min(0.6, abs(v.le - ways[0].e0)); // m that v is off the file it will be in
    let late = 0; // s that v would have to wait for w somewhere
    let first = true; // can v go first everywhere?
    let any = false;
    for (const g of w.grants) {
      if (g.node.hub !== hub) continue;
      if (g.entry !== null && g.entry === this.entry) {
        const left = (w.lane !== null && w.lane === v.lane ? w.le : g.side) - v.le; // how far w is to the left of v
        if (!crosses(left, g.total - this.total, w, v)) { // the difference: how much further w turns that way
          // Out of the same street, on ways that do not cross: one behind the other is fine, see ahead().
          // From the middle of one to the middle of the other. Rides turn off a little earlier or later than the rest.
          const ahead = w.lane !== null && w.lane === v.lane ? w.ls - v.ls : w.odoTrack - g.first + dists[0];
          for (const way of ways) if (abs(ahead) <= w.hl + v.hl - 0.1 && !abreast(w, g.turn, v, way)) return time + 1;
          const list = ahead > 0 ? before : after;
          if (!list.includes(w)) list.push(w);
          continue;
        }
      }
      if (w.stuck > 3) late = Infinity; // it does not get on: do not gather around it
      const off = w.track === g.turn ? w.e : w.lane !== null && w.lane === g.turn.from ? w.le - g.turn.e0 : 0;
      const reach = w.hw + v.hw + MARGIN + max(beside, w.ride ? 0 : min(0.8, abs(off)));
      const done = floor((w.odoTrack - w.hl - g.start) / g.turn.step); // its rear
      for (let k = 0; k < ways.length; k++) {
        if (!this.#meet(ways[k], g.turn, done, reach)) continue;
        any = true;
        const { a0, a1, a2, b0, b1, b2 } = this;
        // Where the two ways meet, on either of them: where to wait, and where to be out of it, and when they part again.
        const [from, step] = [v.odoTrack + dists[k], ways[k].step];
        const mine = { start: from + a0 * step, done: from + a2 * step, over: from + a1 * step };
        const theirs = { start: g.start + b0 * g.turn.step, done: g.start + b2 * g.turn.step, over: g.start + b1 * g.turn.step };
        late = max(late, this.#out(w, theirs.done + w.hl - w.odoTrack, g) - soonest(v, mine.start - v.odoTrack - v.hl));
        if (first && this.#gone(v, k, a2) - time + SPARE > this.#comes(w, theirs.start - w.odoTrack - w.hl)) first = false;
        orders.push({ k, g, mine, theirs, second: false });
      }
    }
    if (!any) return 0;
    let second = late <= clamp((dists[dists.length - 1] + ways[ways.length - 1].length - dists[0]) / SLACK, 1, 5);
    if (!second && !first) {
      // Who stands in the crossing already has to get out of it: whoever can still let him go first does so.
      let can = v.priority >= WAITED;
      for (let i = at; i < orders.length && can; i++) if (orders[i].theirs.start - w.odoTrack - w.hl < 0.2) can = false;
      if (!can) return time + min(late, LONGEST);
    }
    for (let i = at; i < orders.length; i++) orders[i].second = second;
    (second ? before : after).push(w);
    return 0;
  }

  /**
   * Where do turns a and b meet, not counting what lies before sample `from` of b? False if nowhere; otherwise this.a0 and
   * this.a1 are the first and last samples of a that are closer to b than reach, this.b0 and this.b1 the same for b. This.b2 is
   * the sample of b that the rear of whoever goes first there has to have passed, for the other one to go on beyond a0, and
   * this.a2 the same the other way round: if both end in the same street, one follows the other as soon as there is room behind it.
   */
  #meet(a, b, from, reach) {
    const ab = this.#near(a, b, reach);
    const i0 = max(0, from);
    if (ab.top < i0) return false;
    const { last } = ab;
    let i = 0;
    while (last[i] < i0) i++;
    this.a0 = i;
    i = a.n;
    while (last[i] < i0) i--;
    this.a1 = i;
    const back = this.#near(b, a, reach).last;
    i = min(i0, b.n);
    while (i < ab.top && back[i] < 0) i++;
    this.b0 = i;
    this.b1 = ab.top;
    const joins = a.to !== null && a.to === b.to;
    this.a2 = joins ? min(this.a1, max(back[i], this.a0) + ceil(BEHIND / a.step)) : this.a1;
    this.b2 = joins ? min(this.b1, last[this.a0] + ceil(BEHIND / b.step)) : this.b1;
    return true;
  }

  #near(a, b, reach) {
    const size = ceil(reach * 10); // to the next 10 cm
    const [book, key] = b.brief ? [(b.others ??= new Map()), a] : [(a.near ??= new Map()), b]; // rides do not last
    let sizes = book.get(key);
    if (sizes === undefined) {
      if (!b.brief) {
        if (this.pairs > PAIRS) {
          for (const t of this.known) t.near = null;
          this.known.length = 0;
          this.pairs = 0;
          return this.#near(a, b, reach);
        }
        if (book.size === 0) this.known.push(a);
      }
      book.set(key, (sizes = []));
    }
    let near = sizes[size];
    if (near === undefined) {
      this.pairs++;
      near = sizes[size] = new Near(a, b, size / 10);
    }
    return near;
  }

  /** When v will have left sample i on the k-th part of the way it asks for, if it goes now. */
  #gone(v, k, i) {
    const queue = max(0, this.dists[0] - v.hl - 1.5); // m, where somebody in front has to start first
    return this.time + 0.3 * queue + latest(v, this.dists[k] + i * this.ways[k].step + v.hl, this.ways[k]);
  }

  /** Seconds after which w, which has the right to go, should have got on by d metres, up to a place in the turn of right g. */
  #out(w, d, g) {
    const queue = w.v < 0.5 ? max(0, g.first - w.odoTrack - w.hl - 1.5) : 0;
    return 0.3 * queue + latest(w, d, g.turn);
  }

  /** Least time that w needs for d metres, with those that it lets go first. */
  #comes(w, d) {
    let t = soonest(w, d);
    for (const { g, place, until } of w.after) {
      const left = place - w.odoTrack - w.hl;
      if (g.live && left < d) t = max(t, soonest(g.v, until - g.v.odoTrack + g.v.hl) + (d - left) / w.cruise);
    }
    return t;
  }

  /**
   * v stands before places where others are to go first. If all of them are still so far off that it will be out of there
   * before they can come, or do not get on themselves, they let it go: that is what everybody does who sees it.
   */
  #sooner(v) {
    for (const { g, own, start, done } of v.after) {
      const w = g.v;
      const d = start - w.odoTrack - w.hl;
      if (!g.live || !own.live || d < 0.3 || latest(v, done - v.odoTrack + v.hl, own.turn) + SPARE > this.#comes(w, d)) return false;
    }
    for (const o of v.after) o.g.v.after.push(o.turned());
    v.after.length = 0;
    return true;
  }

  /** Would somebody have to wait for himself in the end, with those in this.before before v and those in this.after after it? */
  #circular(hub) {
    const { before, after } = this;
    const round = ++this.round;
    for (const u of before) u.round = round;
    for (let i = 0; i < before.length; i++) {
      const u = before[i];
      if (after.includes(u)) return true;
      const add = (w) => {
        if (w.round === round) return;
        w.round = round;
        before.push(w);
      };
      for (const o of u.after) if (o.g.live && o.g.v.odoTrack - o.g.v.hl < o.end) add(o.g.v);
      for (const o of u.behind) if (o.g.live && o.g.v.odoTrack - o.g.v.hl < o.end) add(o.g.v);
      for (const { v: w } of hub.grants) if (w !== u && w.round !== round && this.ahead(u, w) > 0) add(w);
    }
    return false;
  }

  /** Does v have to wait for w? */
  waitsFor(v, w) {
    for (const o of v.after) if (o.g.v === w && o.g.live) return true;
    return false;
  }

  /**
   * Does nobody stand in the way that was just looked up for v, up to where v would be out of the crossing? Or not w at least.
   * What was as close to v before does not count, nor do people on foot, who make room, and vehicles that get on, see #order().
   * Otherwise this.hindrance is the body that does. tries: nor do those who wait beside v for the same crossing
   */
  #open(v, w = null, tries = false) {
    const { bodies: b, turns, ways, dists } = this;
    const last = ways.length - 1;
    const end = dists[last] + ways[last].length + v.hl + 0.4;
    // Piece by piece of its way, each with the place across it at the beginning and at the end.
    let t = v.track;
    let from = -v.s; // m to where it begins
    let s0 = v.s;
    const { slot: me, hl, hw } = v;
    const leaves = (next) => {
      const k = turns.indexOf(next);
      return k >= 0 ? ways[k].e0 : next?.kind === 'turn' ? next.e0 : null;
    };
    const { shift } = ways[0]; // of a ride
    let [e0, e1] = [v.e, v.ride ? 0 : leaves(v.route[0]) ?? v.e];
    let i = -1; // of the piece after t in the route
    for (let d = 0.6; d <= end; d += 0.6) {
      while (d - from > t.length) {
        if (v.ride || ++i >= v.route.length) return true;
        from += t.length;
        const k = turns.indexOf(v.route[i]);
        const old = t;
        t = k >= 0 ? ways[k] : v.route[i];
        s0 = 0;
        e0 = t.kind === 'turn' ? 0 : old.kind === 'turn' ? old.e1 : e1;
        e1 = t.kind === 'turn' ? 0 : leaves(v.route[i + 1]) ?? e0;
      }
      const s = d - from;
      const q = min(t.n, floor(s / t.step + 0.5));
      const e = v.ride ? shift + (e0 - shift) * max(0, 1 - d / 6) : e0 + ((e1 - e0) * (s - s0)) / max(0.1, t.length - s0);
      const yaw = t.yaw[q];
      const [sn, cs] = [sin(yaw), cos(yaw)];
      const x = t.x[q] + cs * e;
      const z = t.z[q] - sn * e;
      const count = w === null ? b.gather(x, z, hl + 4.2) : 1;
      for (let c = 0; c < count; c++) {
        const j = w === null ? b.found[c] : w.slot;
        if (j === me || b.kind[j] === EMPTY || b.kind[j] === PERSON || b.kind[j] === PLAYER) continue;
        if (w === null && abs(b.vx[j]) + abs(b.vz[j]) > GETS_ON) continue;
        const room = b.separation(j, x, z, sn, cs, hl, hw);
        if (room < 0.06 && room < b.separation(j, b.x[me], b.z[me], b.sin[me], b.cos[me], hl, hw) - 0.02) {
          if (tries && this.#waitsBeside(j, v)) continue;
          this.hindrance = j;
          return false;
        }
      }
    }
    return true;
  }

  /** Does that body wait at the same line, and not in front of v? */
  #waitsBeside(i, v) {
    for (const w of v.gate.node.hub.requests) if (w.slot === i && w.gate !== null && w.gate.from === v.gate.from) return w.ls - w.hl < v.ls + v.hl - 0.3;
    return false;
  }

  /** Is it past the line where it had to wait, but not through yet? */
  inside(v) {
    return v.grants.length > 0 && v.odoTrack + v.hl > v.grants[0].line + IN;
  }

  /** v does not wait for w any longer. */
  goAhead(v, w) {
    for (let i = v.after.length - 1; i >= 0; i--) if (v.after[i].g.v === w) v.after.splice(i, 1);
  }

  /**
   * How far v may go on until somebody else is out of its way, in metres; Infinity when there is nobody to wait for.
   * free: is that all that keeps it back?
   */
  short(v, free) {
    let least = Infinity;
    for (let i = v.after.length - 1; i >= 0; i--) {
      const { g, place, until, end } = v.after[i];
      const w = g.v;
      const left = until - w.odoTrack + w.hl;
      const room = place - v.odoTrack - v.hl - 0.2;
      if (!g.live || left <= 0 || room < -0.4 || (w.idle > LAPSE && v.idle > 2) || v.idle > LET_GO) {
        if (g.live && left <= 0 && end > until) v.behind.push(v.after[i]);
        v.after.splice(i, 1); // it is out, or we are in, or it does not get on, or not before we have waited too long
        continue;
      }
      // Do not brake for somebody who will be gone, as long as there is time for it.
      if (room > (v.v * v.v) / (1.4 * v.kind.brake) + v.v * 0.4 + 0.4 && room > (left / max(0.5, w.v)) * v.v) continue;
      least = min(least, room);
    }
    return free && least < 1 && v.v < 0.6 && this.#sooner(v) ? Infinity : least;
  }

  /** May it go straight on into the turn ahead? Then it should keep to the file it was given. */
  granted(v, turn) {
    return v.grants.length > 0 && this.#has(v, turn);
  }

  /** Nobody enters a crossing without room to leave it. */
  #roomBeyond(v, lane, hub) {
    if (lane === null) return true;
    // Somebody from the other direction, on the wrong side just there?
    for (const u of lane.opposite?.users ?? []) if (u.passing > 0 && lane.opposite.length - u.ls < 2 * v.hl + u.hl + 3) return false;
    let coming = 0;
    for (const g of hub.grants) if (g.v !== v && g.turn.to === lane && g.v.lane !== lane) coming += 2 * g.v.hl + 1;
    if (lane.users.length === 0 && coming === 0) return true;
    // Free length in each of the files that fit side by side.
    const i = min(lane.n, 4);
    const right = v.hw + 0.1 - (lane.oneway ? lane.roomR[i] : lane.off[i]);
    const left = max(right, lane.roomL[i] - v.hw - 0.1);
    const files = floor((left - right) / (2 * v.hw + 0.5)) + 1;
    let best = 0;
    let total = 0;
    for (let k = 0; k < files; k++) {
      const e = files === 1 ? (left + right) / 2 : right + ((left - right) * k) / (files - 1);
      let room = 30;
      for (const u of lane.users) if (u !== v && u.v <= 1.6 && abs(u.le - e) < u.hw + v.hw + 0.1) room = min(room, u.ls - u.hl);
      best = max(best, room);
      total += max(0, room);
    }
    const long = 2 * v.hl + 0.9;
    return best > long && total > coming + long;
  }
}

/** How much further than its side the corners of a body reach in a turn. */
const swing = (v, turn) => min(0.7, 0.4 * v.hl * v.hl * turn.kMax);

/**
 * Do the ways of two vehicles from the same street cross, because the one that turns further left is on the right? left: how
 * far w is to the left of v; more: how much further it turns that way.
 */
const crosses = (left, more, w, v) => abs(more) > 0.3 && left * more < 0 && abs(left) > (w.hw + v.hw) * 0.8;

/** Can two vehicles from the same street stay side by side? Not those who come out at the same place. */
const abreast = (w, turnW, v, turnV) => turnW.to !== turnV.to || abs(turnW.e1 - turnV.e1) >= w.hw + v.hw + 0.1 + swing(w, turnW) + swing(v, turnV);

/** For each sample of turn a: the last sample of turn b that is closer to it than reach, or -1; and the greatest of these. */
class Near {
  constructor(a, b, reach) {
    this.last = new Int16Array(a.n + 1);
    this.top = -1;
    for (let i = 0; i <= a.n; i++) {
      let j = b.n;
      while (j >= 0 && (a.x[i] - b.x[j]) ** 2 + (a.z[i] - b.z[j]) ** 2 >= reach * reach) j--;
      this.last[i] = j;
      if (j > this.top) this.top = j;
    }
  }
}

/** Seconds for d metres from speed v0, with acceleration a up to a speed of `top`. */
function travel(d, v0, a, top) {
  if (d <= 0) return 0;
  if (v0 >= top) return d / v0;
  const run = (top * top - v0 * v0) / (2 * a); // m until it is that fast
  return d <= run ? (sqrt(v0 * v0 + 2 * a * d) - v0) / a : (top - v0) / a + (d - run) / top;
}
/** Least time that a vehicle needs for d metres; and how long it will take at most if nothing is in its way, in a turn. */
const soonest = (v, d) => travel(d, v.v, v.kind.accel, v.cruise);
const latest = (v, d, turn) => {
  const bends = turn.kMax > 0 ? sqrt(v.kind.lateral / turn.kMax) : Infinity;
  const top = min(v.cruise, turn.cap > 0 ? turn.cap : 3, bends) * 0.85;
  return (v.v < 0.5 ? 0.6 : 0) + travel(d, min(v.v, top), v.kind.accel * 0.7, top);
};

/**
 * Crossings that belong together: linked by streets in which not even a small car could wait behind the line.
 * Gives every node its `hub`; called by Network when lanes and stop lines are known.
 */
export function formHubs(nodes, lanes) {
  const parent = new Map();
  for (const n of nodes.values()) parent.set(n, n);
  const root = (n) => {
    while (parent.get(n) !== n) n = parent.get(n);
    return n;
  };
  for (const l of lanes) if (l.length - l.pull < SHORT) parent.set(root(l.begin), root(l.end));
  const hubs = new Map();
  for (const n of nodes.values()) {
    const r = root(n);
    if (!hubs.has(r)) hubs.set(r, new Hub());
    n.hub = hubs.get(r);
    n.hub.nodes.push(n);
  }
  return [...hubs.values()];
}
const SHORT = 8; // m: a minibus and the 2 m that #through() wants
