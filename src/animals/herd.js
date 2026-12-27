// The animals around the player: cattle and dogs of the streets, and birds.
//
//   const herd = new Herd({ nav, world, zones, landmarks, vehicles, people, canSee, seed: 1 });
//   herd.settle(player, 8);                                       once, before anybody looks
//   every frame:  herd.update(dt, { x, z, y, lookX, lookZ, state });
//
// OUTPUT: slots 0 .. herd.count - 1 of these typed arrays; skip those whose `active` is 0. An animal that changes from standing to lying takes two
// slots for a moment.
//   x y z yaw       feet, metres; yaw 0 faces +z and grows turning left     scale     size of the figure
//   character look  index into CHARACTERS; seed for paletteOf()             fade      0..1, below 1 while coming or going
//   rowA rowB mix   rows of the table of poses to blend, see clips.js
//
// Cattle and dogs near the player are solid, as movers `animal:<n>`. An animal never moves into the player: whoever walks looks ahead, stops in time and
// gives way; whoever rests was put where it leaves everybody room to pass; and one that is pushed for a while gets up and goes. eachObstacle() tells
// people and vehicles where they are. Birds are not solid, and nobody hears of them there: see birds.js.
//
// Everything comes from the seed and from what update() is told: no clock, no chance. What takes long, looking for places and ways, is done in small
// pieces, so many in each update.

import { WORLD } from '../shared/world_config.js';
import { Rng } from '../shared/rng.js';
import { AnimalClips, CHARACTERS } from './cast.js';
import { Beast, POSTURES, SWAP } from './beast.js';
import { Birds } from './birds.js';
import { Ground, TURN, WIDE, wrap } from './ground.js';
import { gapTo, shapeOf } from './outlines.js';
import { BROAD, MOST, Sites } from './sites.js';

const PLAYER = WORLD.player.radius;
/** Metres from the player within which sites come into use, and beyond which animals are given up. */
const ENTER = 110;
const LEAVE = 124;
/** Animals this close are solid. */
const SOLID = 12;
/** Nobody is put closer to the player than this, and nobody comes or goes before his eyes closer than that. */
const ROOM = 5;
const SOFT = 60;
/** Pieces of slow work, each about a tenth of a millisecond: in one update, in one update while the streets around are still empty, and in settle(). */
const WORK = 3;
const RUSH = 12;
const SETTLE = 160;
/** So long after they have begun to fill animals may appear before the eyes of the player, little by little. */
const FILLING = 6;
/** Seconds between two looks at the sites, and at the traffic. */
const SURVEY = 0.4;
const SCAN = 0.25;
/**
 * So many seconds after a vehicle has had to stop before an animal it makes up its mind to go to the side of the street, if vehicles have stood there for
 * half of that time. A cow is on her feet 4.6 s later. After so many seconds without anybody waiting it begins anew.
 */
const PATIENCE = { cattle: 5.5, dogs: 1 };
const FORGET = 5;
/** Why a vehicle stands, see `put`: not because of an animal; nobody says; an animal; another vehicle, and that perhaps because of an animal. */
const [NOT, WHO_KNOWS, ANIMAL, JAMMED] = [0, 1, 2, 3];

/** Who is in a group, and how often. All modelled. */
const GROUPS = { cattle: [[1, 44], [2, 30], [3, 17], [4, 9]], dogs: [[1, 74], [2, 18], [3, 8]] };
const FIRST = { cattle: [['cow', 74], ['bull', 26]], dogs: [['dog', 1]] };
const MORE = { cattle: [['cow', 56], ['calf', 27], ['bull', 17]], dogs: [['dog', 76], ['puppy', 24]] };
const STYLES = { cattle: [['wall', 54], ['food', 28], ['road', 18]], dogs: [['wall', 84], ['food', 8], ['open', 8]] };
/** Where they go when they have got up. */
const PLACES = [['wall', 50], ['food', 20], ['open', 30]];
/** Of those who are there: how many rest. */
const RESTING = { wall: 0.68, food: 0.12, road: 0.85, middle: 0.9, open: 0.75 };
/** Of those on a road with a carriageway for each direction: how many are between the two, and not at its edge. */
const BETWEEN = 0.7;

/** Size of each kind beside a cow or a dog. */
const SIZE = Object.freeze({ cow: 1, bull: 1.12, calf: 0.74, dog: 1, puppy: 0.47 });

/** A site in use. */
class Party {
  constructor(site, seed) {
    this.site = site;
    this.rng = new Rng(seed, 'party', site.key);
    /** looking for places, waiting until everybody can appear, here, or none: nothing was found */
    this.state = 'looking';
    /** @type {Array<{kind: string, look: number, size: number, posture: string | null, bed: any, box: any, rng: Rng, kept: number, moved: number}>} who is to come */
    this.coming = [];
    this.beasts = [];
    this.again = 0;
    this.leaving = false;
  }
}

export class Herd {
  /**
   * @param {object} o
   * @param {import('../core/nav.js').NavGraph} o.nav
   * @param {any} [o.world] CollisionWorld; without it the ground is flat and open
   * @param {any} [o.zones] Zones: animals keep out of those that are for walking only
   * @param {any[]} [o.landmarks] landmarks.json: gates and the cremation ground are kept free
   * @param {(put: (x: number, z: number, yaw: number, length: number, width: number, speed: number, parked?: number, blockedBy?: string | null) => void) => void} [o.vehicles]
   *   must call put() for everything on wheels; parked: 1 for what stands by the road; blockedBy: what keeps it from driving on, 'obstacle' if that is an
   *   animal. If it is never told an animal works out itself who waits for it.
   * @param {() => ({count: number, active?: ArrayLike<number>, x: ArrayLike<number>, z: ArrayLike<number>} | null)} [o.people] the crowd, so that nobody
   *   gets an animal put on top of him or walks into one that is walking
   * @param {(x: number, z: number) => boolean} [o.canSee] animals come and go only where this is false, or slowly and far away
   * @param {string | number} [o.seed]
   * @param {number} [o.density] 1 = ordinary day, 0 = none; may be changed at any time
   * @param {number} [o.capacity] most figures at once
   * @param {AnimalClips} [o.library] movements; only their names and lengths are needed, not the table
   */
  constructor({ nav, world = null, zones = null, landmarks = [], vehicles = null, people = null, canSee = null, seed = 1, density = 1, capacity = 160, library = new AnimalClips() }) {
    Object.assign(this, { nav, world, vehicles, people, canSee, seed, density, capacity, library });
    this.ground = new Ground({ nav, world, zones, landmarks });
    this.sites = new Sites({ nav, ground: this.ground, seed });

    this.active = new Uint8Array(capacity);
    this.x = new Float64Array(capacity);
    this.z = new Float64Array(capacity);
    for (const name of ['y', 'yaw', 'scale', 'fade', 'rowA', 'rowB', 'mix']) this[name] = new Float32Array(capacity);
    this.character = new Uint8Array(capacity);
    this.look = new Uint16Array(capacity);
    /** Slots in use lie below this. */
    this.count = 0;
    /** @type {number[]} free slots, the lowest last */
    this.vacant = Array.from({ length: capacity }, (_, i) => capacity - 1 - i);

    this.time = 0;
    this.player = { x: 0, y: 0, z: 0, lookX: 0, lookZ: 1, state: 'foot', there: false };
    /** @type {Map<string, Party>} */
    this.parties = new Map();
    /** @type {Beast[]} */
    this.beasts = [];
    /** Slow work: places for groups, and ways for those who want to go somewhere. @type {Array<{owner: any, work: Generator, x: number, z: number, then: (() => void) | null, done: boolean, value: any}>} */
    this.tasks = [];
    this.questions = [];
    this.round = 0;
    this.nextSurvey = 0;
    this.nextScan = 0;
    /** Until then the streets are being filled and animals may appear in the picture. */
    this.filling = 0;
    this.rush = RUSH;
    this.around = new Set();
    this.wheels = 0;
    const g = () => new Float64Array(512);
    this.wheel = { x: g(), z: g(), yaw: g(), l: g(), w: g(), v: g(), why: new Uint8Array(512) };
    this.put = (x, z, yaw, length, width, speed = 0, parked = 0, blockedBy = undefined) => {
      const { wheel, player, wheels: i } = this;
      if (i === wheel.x.length || Math.abs(x - player.x) + Math.abs(z - player.z) > 1.5 * LEAVE) return;
      [wheel.x[i], wheel.z[i], wheel.yaw[i], wheel.l[i], wheel.w[i], wheel.v[i]] = [x, z, yaw, length / 2, width / 2, speed];
      if (parked || speed > 0.3 || blockedBy === null) wheel.why[i] = NOT;
      else if (blockedBy === undefined) wheel.why[i] = WHO_KNOWS;
      else wheel.why[i] = blockedBy === 'obstacle' ? ANIMAL : /^(vehicle|closed)/.test(blockedBy) ? JAMMED : NOT;
      this.wheels++;
    };
    this.birds = new Birds({
      herd: this, slots: { take: () => this.#take(), give: (slot) => this.#give(slot) }, seen: (x, z) => this.#seen(x, z),
      think: (owner, work, at, soon) => this.#think(owner, work, at, null, soon),
    });
    /** While time passes at once, before anybody looks, there are no birds yet: they come in the first moments after that. */
    this.settling = false;
    this.next = 0; // number for the tag of the next animal that becomes solid
    this.stats = { parties: 0, empty: 0, entered: 0, left: 0, ways: 0, noWay: 0, bothered: 0, waitedFor: 0, lost: 0 };
  }

  // --- time -----------------------------------------------------------------------------------------------------------

  /**
   * @param {number} dt seconds
   * @param {{x: number, z: number, y?: number, lookX?: number, lookZ?: number, state?: string}} player state: anything but 'foot' means that the player
   *   sits on or in something
   */
  update(dt, player) {
    const p = this.player;
    // Put down somewhere else altogether: other animals live there.
    if (p.there && Math.hypot(player.x - p.x, player.z - p.z) > 45) this.clear();
    if (!p.there) this.filling = this.time + FILLING;
    p.x = player.x;
    p.z = player.z;
    p.y = player.y ?? 0;
    p.lookX = player.lookX ?? 0;
    p.lookZ = player.lookZ ?? 1;
    p.state = player.state ?? 'foot';
    p.there = true;
    dt = Math.min(dt, 0.25);
    this.time += dt;
    this.round++;
    if (this.time >= this.nextScan) this.#scan();
    if (this.time >= this.nextSurvey) this.#survey();
    this.#work(this.time < this.filling ? this.rush : this.questions[0]?.hurry ? 2 * WORK : WORK);
    for (const beast of this.beasts) this.#live(beast, dt);
    this.#leave(dt);
    if (!this.settling) this.birds.update(dt);
    this.#solidify();
    this.#show();
    return this;
  }

  /**
   * Let time pass before anybody looks. The places nearest to the player are filled at once; what takes too long for that comes in the next seconds and
   * further away.
   */
  settle(player, seconds = 8) {
    this.rush = SETTLE;
    this.settling = true;
    for (let t = 0; t < seconds; t += 0.1) {
      this.update(0.1, player);
      this.rush = 0;
    }
    this.settling = false;
    this.nextSurvey = 0;
    this.rush = RUSH;
    this.filling = this.time + FILLING;
    return this;
  }

  /** Remove all animals. The next updates fill the streets again. */
  clear() {
    for (const beast of this.beasts) this.#remove(beast);
    this.beasts.length = 0;
    this.birds.clear();
    this.parties.clear();
    this.tasks.length = 0;
    this.questions.length = 0;
    this.nextSurvey = 0;
    this.player.there = false;
  }

  // --- who is where ---------------------------------------------------------------------------------------------------

  /** Could the player see something here? */
  #seen(x, z) {
    if (this.canSee) return this.canSee(x, z);
    const { player } = this;
    const [dx, dz] = [x - player.x, z - player.z];
    return dx * player.lookX + dz * player.lookZ > 0.3 * Math.hypot(dx, dz);
  }

  /** Which sites are in reach. */
  #survey() {
    this.nextSurvey = this.time + SURVEY;
    const { player, around, parties, sites, ground } = this;
    around.clear();
    ground.lines(player.x, player.z, ENTER, (ax, az, bx, bz, edge) => around.add(edge));
    const share = Math.max(0, this.density) / MOST;
    for (const edge of around) {
      for (const site of sites.on(edge)) {
        if (site.rank >= share || parties.has(site.key)) continue;
        if (Math.hypot(site.x - player.x, site.z - player.z) > ENTER || !ground.knows(site.x, site.z, 8)) continue;
        const party = new Party(site, this.seed);
        parties.set(site.key, party);
        this.#think(party, this.#gather(party), site, () => this.#gathered(party));
      }
    }
    for (const [key, party] of parties) {
      const d = Math.hypot(party.site.x - player.x, party.site.z - player.z);
      party.leaving = party.site.rank >= share;
      if (party.state === 'waiting' && !party.leaving && this.time >= party.again) this.#enter(party);
      if (party.beasts.length === 0 && (d > LEAVE || party.leaving)) {
        parties.delete(key);
        this.forget(party);
      }
    }
    if (!this.settling) this.birds.survey(around, share);
    // Nearest first.
    if (this.tasks.length > 1) {
      const away = ({ x, z, soon }) => (soon ? 0 : Math.hypot(x - player.x, z - player.z));
      const [now, ...rest] = this.tasks;
      this.tasks = [now, ...rest.sort((a, b) => away(a) - away(b))];
    }
  }

  /**
   * Have some slow work done, piece by piece.
   * @param {any} owner forget() takes it back @param {Generator} work what it returns will be `value`
   * @param {{x: number, z: number}} at what is near the player is done first @param {(() => void) | null} [then] @param {boolean} [soon] before all others
   */
  #think(owner, work, { x, z }, then = null, soon = false) {
    const task = { owner, work, x, z, then, soon: false, done: false, value: null };
    this.tasks.push(task);
    if (soon) this.hasten(task);
    return task;
  }

  /** Something that was to be done some time is urgent now. */
  hasten(task) {
    const at = this.tasks.indexOf(task);
    if (at < 0 || task.soon) return;
    this.tasks.splice(at, 1);
    this.tasks.unshift(task);
    task.soon = true;
  }

  /** Whoever wanted some slow work done is gone. */
  forget(owner) {
    if (this.tasks.some((task) => task.owner === owner)) this.tasks = this.tasks.filter((task) => task.owner !== owner);
  }

  /** Slow work, piece by piece: ways first, because somebody is waiting for them, and before all others the short ones of birds that want to get away. */
  #work(pieces) {
    for (let k = 0; k < pieces; k++) {
      const question = this.tasks[0]?.soon ? null : this.questions[0];
      if (question) {
        const { done, value } = question.work.next();
        if (!done) continue;
        this.questions.shift();
        question.done = true;
        question.bed = value;
        this.stats[value ? 'ways' : 'noWay']++;
        continue;
      }
      const task = this.tasks[0];
      // The birds have time, even while the streets fill; but then they had better be there before somebody looks.
      if (!task || (task.owner.flies && k >= (this.time < this.filling ? 3 * WORK : WORK))) return;
      const { done, value } = task.work.next();
      if (!done) continue;
      this.tasks.splice(this.tasks.indexOf(task), 1);
      task.done = true;
      task.value = value ?? null;
      task.then?.();
    }
  }

  /** Places for a group have been looked for. */
  #gathered(party) {
    if (party.beasts.length === 0) this.stats[party.coming.length ? 'parties' : 'empty']++;
    party.state = party.coming.length ? 'waiting' : 'none';
    if (party.coming.length) this.#enter(party);
  }

  /** Who belongs to a group, and where everybody rests. */
  *#gather(party) {
    const { site, rng } = party;
    const { kind } = site;
    const n = rng.weighted(GROUPS[kind]);
    let style = site.beach ? 'open' : rng.weighted(STYLES[kind]);
    const { seg } = this.nav.edges[site.edge];
    if (style === 'road' && (site.off || !(seg?.width >= BROAD))) style = 'wall';
    else if (style === 'road' && seg.oneway && rng.chance(BETWEEN)) style = 'middle';
    const near = this.#others(site.x, site.z, null);
    for (let k = 0; k < n; k++) {
      const own = rng.fork(`beast ${k}`);
      const who = own.weighted((k ? MORE : FIRST)[kind]);
      const size = own.range(0.94, 1.06);
      const postures = POSTURES[who];
      const rests = postures && own.chance(RESTING[style]);
      const posture = postures ? own.weighted(postures) : null;
      const box = Beast.prototype.roomTo.call({ kind: who, size }, posture);
      // Whoever comes later settles beside one that is there.
      const friend = k ? { ...rng.pick(near.slice(-k)), near: 0, far: kind === 'cattle' ? 7 : 4.5 } : null;
      const bed = yield* this.#bed(site, own, { box, size: size * SIZE[who], style, others: near, friend });
      if (!bed) return;
      style = bed.style; // those who come later are where the first one has found something
      bed.posture = posture;
      near.push({ box, x: bed.x, z: bed.z, yaw: bed.yaw });
      party.coming.push({ kind: who, look: own.int(0, 65535), size, posture: rests ? posture : null, bed, box, rng: own, kept: 0, moved: 0 });
    }
  }

  /** A place to rest where nobody stands now; one where somebody does if there is no other. */
  *#bed(site, rng, o) {
    let bed = null;
    for (let k = 0; k < 3; k++) {
      const next = yield* this.sites.bed(site, rng, o);
      if (!next) break;
      bed = next;
      if (!this.#occupied(o.box, bed.x, bed.z, bed.yaw)) break;
    }
    return bed;
  }

  /** Somebody stands where an animal was to appear, and stays there: another place for it. */
  *#elsewhere(party, it) {
    const { bed, box, rng } = it;
    const others = this.#others(bed.x, bed.z, it);
    const found = yield* this.#bed(party.site, rng, { box, size: it.size * SIZE[it.kind], style: bed.style, others });
    if (found) it.bed = { ...found, posture: bed.posture };
  }

  /** Animals near a point, the places to which they are on their way, and those where some have yet to appear. */
  #others(x, z, except) {
    const out = [];
    for (const b of this.beasts) {
      if (b === except || Math.abs(b.x - x) + Math.abs(b.z - z) > 45) continue;
      out.push(b);
      if (b.goal) out.push(b.goal);
    }
    for (const party of this.parties.values()) {
      for (const it of party.coming) if (it !== except && Math.abs(it.bed.x - x) + Math.abs(it.bed.z - z) < 45) out.push({ box: it.box, x: it.bed.x, z: it.bed.z, yaw: it.bed.yaw });
    }
    return out;
  }

  /** Let those come who can. */
  #enter(party) {
    const { player } = this;
    const filling = this.time < this.filling;
    party.again = this.time + 0.5;
    for (const it of party.coming.slice()) {
      const { bed, box } = it;
      const d = Math.hypot(bed.x - player.x, bed.z - player.z);
      const seen = this.#seen(bed.x, bed.z);
      if (d < ROOM || (seen && d < SOFT && !filling) || this.#wheelsBy(box, bed)) continue;
      const taken = this.#others(bed.x, bed.z, it).some((o) => this.ground.touch(box, bed.x, bed.z, bed.yaw, o) < 0.2);
      if (taken || this.#occupied(box, bed.x, bed.z, bed.yaw)) {
        // Whoever stands there may go. If not, this animal looks for another place.
        if (++it.kept < (filling ? 3 : 8) && !taken) continue;
        it.kept = 0;
        if (++it.moved > 6) { party.coming.splice(party.coming.indexOf(it), 1); this.stats.lost++; continue; }
        party.state = 'looking';
        this.#think(party, this.#elsewhere(party, it), bed, () => this.#gathered(party));
        return;
      }
      if (this.vacant.length < 2) continue;
      party.coming.splice(party.coming.indexOf(it), 1);
      const beast = new Beast({ herd: this, party, ...it });
      beast.slot = this.#take();
      beast.fade = seen ? 0 : 1;
      beast.fadeRate = seen ? (d > SOFT ? 0.6 : 0.9) : 1;
      party.beasts.push(beast);
      this.beasts.push(beast);
      this.stats.entered++;
    }
    if (party.coming.length === 0) party.state = 'here';
  }

  /** Is somebody or something there? */
  #occupied(box, x, z, yaw) {
    const list = this.people?.();
    if (list) {
      const n = list.used ?? list.count ?? list.x.length;
      for (let i = 0; i < n; i++) {
        if ((list.active && !list.active[i]) || Math.abs(list.x[i] - x) + Math.abs(list.z[i] - z) > 4) continue;
        if (gapTo(box, x, z, yaw, list.x[i], list.z[i]) < 0.35) return true;
      }
    }
    return this.#wheelAt(box, x, z, yaw, 0.3);
  }

  /** Is a vehicle on its way here, or beside a place on the road? Nobody appears right in front of one, or round one. */
  #wheelsBy(box, { x, z, yaw, style }) {
    if (ON_ROAD.test(style) && this.#wheelAt(box, x, z, yaw, 4)) return true;
    const { wheel } = this;
    const half = Math.max(-box.x0, box.x1) + 0.5;
    for (let i = 0; i < this.wheels; i++) {
      if (wheel.v[i] < 0.2) continue;
      const [dx, dz] = [x - wheel.x[i], z - wheel.z[i]];
      const [s, c] = [Math.sin(wheel.yaw[i]), Math.cos(wheel.yaw[i])];
      const ahead = dx * s + dz * c;
      if (ahead > -3 && ahead < 8 + 3 * wheel.v[i] && Math.abs(dx * c - dz * s) < half + wheel.w[i]) return true;
    }
    return false;
  }

  /** Is a vehicle this close to the rectangle of an animal? */
  #wheelAt(box, x, z, yaw, room) {
    const { wheel } = this;
    for (let i = 0; i < this.wheels; i++) {
      if (Math.abs(wheel.x[i] - x) + Math.abs(wheel.z[i] - z) > 9) continue;
      if (this.ground.touch(box, x, z, yaw, this.#crateOf(i, 0)) < room) return true;
    }
    return false;
  }

  crate = { box: { x0: 0, x1: 0, z0: 0, z1: 0 }, x: 0, z: 0, yaw: 0 };

  /** Those who are out of reach, or for whom there is no room any more, go when nobody sees it, or little by little far away. */
  #leave(dt) {
    const { player } = this;
    let gone = false;
    for (const beast of this.beasts) {
      const d = Math.hypot(beast.x - player.x, beast.z - player.z);
      const far = d > LEAVE;
      if (far || beast.party.leaving) {
        if (!this.#seen(beast.x, beast.z) && d > ROOM) beast.fadeRate = -Infinity;
        else if (far || d > SOFT) beast.fadeRate = -0.8;
        else beast.fadeRate = Math.max(beast.fadeRate, 0); // stays until one looks away
      } else if (beast.fadeRate <= 0) beast.fadeRate = 0.8;
      if (beast.fade !== 1 || beast.fadeRate < 0) beast.fade = beast.fadeRate === -Infinity ? 0 : Math.min(1, Math.max(0, beast.fade + beast.fadeRate * dt));
      if (beast.fade > 0 || beast.fadeRate >= 0) continue;
      this.#remove(beast);
      beast.gone = true;
      beast.party.beasts.splice(beast.party.beasts.indexOf(beast), 1);
      this.stats.left++;
      gone = true;
    }
    if (gone) this.beasts = this.beasts.filter((b) => !b.gone);
  }

  #remove(beast) {
    if (beast.mover >= 0) this.world.movers.remove(beast.mover);
    beast.mover = -1;
    for (const slot of [beast.slot, beast.spare]) if (slot >= 0) this.#give(slot);
    beast.slot = beast.spare = -1;
    this.questions = this.questions.filter((q) => q.beast !== beast);
  }

  #take() {
    const slot = this.vacant.pop();
    this.active[slot] = 1;
    if (slot >= this.count) this.count = slot + 1;
    return slot;
  }

  #give(slot) {
    this.active[slot] = 0;
    this.fade[slot] = 0;
    this.vacant.push(slot);
    this.vacant.sort((a, b) => b - a);
    while (this.count > 0 && !this.active[this.count - 1]) this.count--;
  }

  // --- one animal ----------------------------------------------------------------------------------------------------

  #live(beast, dt) {
    const { player } = this;
    const [dx, dz] = [player.x - beast.x, player.z - beast.z];
    const away = Math.hypot(dx, dz);
    beast.near = away < 9 ? gapTo(beast.box, beast.x, beast.z, beast.yaw, player.x, player.z) : away - 1;
    if (away < 9) {
      beast.bearing = wrap(Math.atan2(dx, dz) - beast.yaw);
      // Somebody who leans on an animal, or stands on the toes of a dog.
      const close = PLAYER + (beast.cattle ? 0.06 : 0.12);
      beast.touched = beast.near < close ? beast.touched + dt : Math.max(0, beast.touched - 2 * dt);
      if (beast.touched > (beast.cattle ? 2.2 : 1) && !beast.bothered) {
        beast.bothered = true;
        this.stats.bothered++;
      }
      if (beast.touched > 8) beast.soft = true;
      else if (beast.soft && beast.near > PLAYER + 0.5) beast.soft = false;
    } else beast.touched = 0;
    // Far away it is enough for those who rest or stand to move every third time, that much further.
    beast.due = (beast.due ?? 0) + dt;
    if (away > 45 && beast.loops && beast.a.loop && beast.b.loop && beast.old.t >= SWAP && (beast.look + this.round) % 3 !== 0) return;
    beast.step(beast.due);
    beast.due = 0;
  }

  /** The traffic around: for those who walk, and for those before whom somebody waits. */
  #scan() {
    this.nextScan = this.time + SCAN;
    this.wheels = 0;
    this.vehicles?.(this.put);
    const { wheel } = this;
    for (const beast of this.beasts) beast.waited = false;
    for (let i = 0; i < this.wheels; i++) {
      const who = wheel.why[i] === NOT ? null : this.#before(i);
      if (who) who.waited = true;
    }
    for (const beast of this.beasts) {
      if (!beast.cattle && this.#comesAt(beast)) beast.bothered = true;
      if (!beast.waited) continue;
      beast.lastHeld = this.time;
      if (beast.aside) continue; // it knows already
      // Vehicles go back a little and try again. That does not begin the waiting anew.
      if (this.time - beast.lastWait > FORGET) [beast.firstWait, beast.blocks] = [this.time, 0];
      beast.lastWait = this.time;
      beast.blocks += SCAN;
      const patience = beast.cattle ? PATIENCE.cattle : PATIENCE.dogs;
      if (this.time - beast.firstWait < patience - 0.01 || beast.blocks < patience / 2) continue;
      beast.lastWait = -Infinity;
      beast.aside = beast.bothered = true;
      this.stats.waitedFor++;
    }
  }

  /** The animal because of which vehicle i does not get on. */
  #before(i) {
    const { wheel } = this;
    const [vx, vz, w, why] = [wheel.x[i], wheel.z[i], wheel.w[i], wheel.why[i]];
    const [s, c] = [Math.sin(wheel.yaw[i]), Math.cos(wheel.yaw[i])];
    let [who, least] = [null, why === ANIMAL ? 5.5 : 3.5];
    for (const beast of this.beasts) {
      const { box, x, z, yaw } = beast;
      if (Math.abs(x - vx) + Math.abs(z - vz) > 13) continue;
      if (why === JAMMED) {
        // Among others that are stuck: only one that it stands right beside.
        if (this.ground.touch(box, x, z, yaw, this.#crateOf(i, 0)) < 0.7) return beast;
        continue;
      }
      // Along the middle of the vehicle, from its front on.
      for (let k = 0; k < 7; k++) {
        const on = wheel.l[i] + k * 0.7;
        const gap = gapTo(box, x, z, yaw, vx + s * on, vz + c * on) - w;
        if (gap < (why === ANIMAL ? 1.1 : 0.55) && k * 0.7 + Math.max(0, gap) < least) [who, least] = [beast, k * 0.7 + Math.max(0, gap)];
      }
    }
    return who;
  }

  /** Is something on wheels coming straight at a dog? It does not wait for that. */
  #comesAt(beast) {
    const { wheel } = this;
    const half = (beast.box.z1 - beast.box.z0) / 2;
    for (let i = 0; i < this.wheels; i++) {
      const [dx, dz] = [beast.x - wheel.x[i], beast.z - wheel.z[i]];
      if (wheel.v[i] < 0.4 || Math.abs(dx) + Math.abs(dz) > 20) continue;
      const [s, c] = [Math.sin(wheel.yaw[i]), Math.cos(wheel.yaw[i])];
      const ahead = dx * s + dz * c - wheel.l[i];
      if (ahead > -0.5 && ahead - half < wheel.v[i] * 3.2 && Math.abs(dx * c - dz * s) < wheel.w[i] + half * 0.7 + 0.15) return true;
    }
    return false;
  }

  /** Would an animal touch somebody if it were here, somebody that it comes closer to by that? */
  bumps(beast, x, z, yaw) {
    const { player } = this;
    const { box } = beast;
    const nearer = (px, pz, r) => {
      if (Math.abs(px - x) + Math.abs(pz - z) > 4) return false;
      const gap = gapTo(box, x, z, yaw, px, pz);
      return gap < r && gap < gapTo(box, beast.x, beast.z, beast.yaw, px, pz) - 1e-4;
    };
    if (nearer(player.x, player.z, PLAYER + 0.05)) return true;
    const list = this.people?.();
    if (list) for (let i = 0, n = list.used ?? list.count ?? list.x.length; i < n; i++) if ((!list.active || list.active[i]) && nearer(list.x[i], list.z[i], 0.25)) return true;
    const { wheel, crate, ground } = this;
    for (let i = 0; i < this.wheels; i++) {
      if (Math.abs(wheel.x[i] - x) + Math.abs(wheel.z[i] - z) > 7) continue;
      this.#crateOf(i, 0);
      if (ground.touch(box, x, z, yaw, crate) < 0.1 && ground.touch(box, beast.x, beast.z, beast.yaw, crate) >= 0.1) return true;
    }
    return false;
  }

  /** Rectangle of vehicle i, longer by what it covers in `ahead` seconds, in `crate`. */
  #crateOf(i, ahead) {
    const { wheel, crate } = this;
    const on = (wheel.v[i] * ahead) / 2;
    const [w, l] = [wheel.w[i], wheel.l[i] + on];
    [crate.box.x0, crate.box.x1, crate.box.z0, crate.box.z1] = [-w, w, -l, l];
    [crate.x, crate.z, crate.yaw] = [wheel.x[i] + Math.sin(wheel.yaw[i]) * on, wheel.z[i] + Math.cos(wheel.yaw[i]) * on, wheel.yaw[i]];
    return crate;
  }

  /**
   * Somebody in the way of an animal that walks.
   * @param {Beast} beast @param {import('./path.js').Way} way @param {number} d metres it has gone @param {number} brake metres it needs to stop
   * @returns {0 | 1 | 2} 1: it should stop; 2: it cannot take another step
   */
  inTheWay(beast, way, d, brake) {
    const { player, wheel } = this;
    const { box } = beast;
    const half = (box.x1 - box.x0) / 2;
    { const p = way.point(d + 0.1); if (this.bumps(beast, p.x, p.z, p.yaw)) return 2; }
    // Whoever is not in reach of the next step may be of the ones after it.
    const meets = (x, z, r, look) => {
      for (let s = d + 0.4; s < d + look + box.z1; s += 0.35) {
        const p = way.point(s);
        const over = Math.max(0, s - way.length);
        if (Math.hypot(x - p.x - Math.sin(p.yaw) * over, z - p.z - Math.cos(p.yaw) * over) < half + r + 0.12) return true;
      }
      return false;
    };
    if (Math.abs(player.x - beast.x) + Math.abs(player.z - beast.z) < 7 && meets(player.x, player.z, PLAYER, brake + 0.5)) return 1;
    const list = this.people?.();
    if (list) {
      const n = list.used ?? list.count ?? list.x.length;
      for (let i = 0; i < n; i++) {
        if ((list.active && !list.active[i]) || Math.abs(list.x[i] - beast.x) + Math.abs(list.z[i] - beast.z) > 4) continue;
        if (meets(list.x[i], list.z[i], 0.2, 0.8)) return 1;
      }
    }
    // Whoever gets out of the way of a vehicle does not wait for it.
    for (let i = 0; i < this.wheels && !beast.hurry; i++) {
      if (Math.abs(wheel.x[i] - beast.x) + Math.abs(wheel.z[i] - beast.z) > 12) continue;
      // Where it will be when the animal could be there.
      const crate = this.#crateOf(i, 1.2);
      for (let q = d + 0.5; q < d + brake + box.z1; q += 0.5) {
        const p = way.point(Math.min(q, way.length));
        if (gapTo(crate.box, crate.x, crate.z, crate.yaw, p.x, p.z) < half + 0.15) return 1;
      }
    }
    return 0;
  }

  /**
   * An animal wants to go somewhere. The answer comes later: `done`, and `bed` where it will be, or null; its `way` is planned then.
   * @param {Beast} beast @param {any} pace see Beast.paceOf() @param {boolean} hurry away from whoever bothers it
   */
  ask(beast, pace, hurry) {
    beast.goal = null;
    const question = { beast, hurry, done: false, bed: null, work: this.#route(beast, pace, hurry) };
    this.questions.push(question);
    return question;
  }

  *#route(beast, pace, hurry) {
    const { ground, sites, player } = this;
    const { rng, party, way, aside } = beast;
    const { site } = party;
    const posture = beast.bed.posture ?? null;
    const box = beast.roomTo(posture);
    const others = this.#others(beast.x, beast.z, beast);
    const size = beast.size * SIZE[beast.kind];
    const here = { x: beast.x, z: beast.z, yaw: beast.yaw };
    const now = gapTo(beast.box, beast.x, beast.z, beast.yaw, player.x, player.z);
    const near = others.map((o) => Math.min(0.1, ground.touch(beast.box, beast.x, beast.z, beast.yaw, o) - 0.05));
    const turns = ground.turns(site.kind, size, beast.x, beast.z, beast.yaw, beast.y, (yaw) => {
      const gap = gapTo(beast.box, beast.x, beast.z, yaw, player.x, player.z);
      return (gap > PLAYER + 0.08 || gap > now - 0.01) && others.every((o, i) => ground.touch(beast.box, beast.x, beast.z, yaw, o) > near[i])
        && !this.#hits(beast, beast.x, beast.z, yaw, 0.12, false);
    }).filter((n) => ground.goes(site.kind, size, beast.x, beast.z, beast.yaw + n * TURN[site.kind], beast.y));
    if (turns.length === 0) return null;
    yield;
    // Dogs cross lanes, but no wide street; cattle stay on their side. Whoever is in the way of wheels goes where there is room.
    const stay = !aside && (beast.cattle || (this.nav.edges[site.edge].seg?.width ?? 0) >= WIDE);
    const road = !hurry && ON_ROAD.test(beast.bed.style) ? beast.bed.style : null;
    const tries = aside ? 45 : 36;
    // First somewhere to go to, then a way there, and only for a way that can be gone the question whether there is room at its end.
    for (let k = 0; k < tries; k++) {
      const style = road && k < tries / 2 ? road : aside && k % 3 < 2 ? 'aside' : site.beach ? 'open' : rng.weighted(PLACES);
      // Whoever is in a hurry takes the next place that is good enough; at first one where no wheels go at all, at last one to stand on for some seconds.
      const clear = aside && k < tries / 3;
      const brief = aside && k >= (2 * tries) / 3;
      const by = { x: beast.x, z: beast.z, near: hurry ? 2 : beast.cattle ? 4 : 3, far: aside ? 6 + (k % 15) * 0.8 : hurry ? 5 + k / 4 : beast.cattle ? 15 : 13, stay };
      const spot = sites.spot(site, rng, { box, style, reach: by.far, by, side: aside ? (k % 2 ? 1 : -1) : 0 });
      if (!spot || (hurry && Math.hypot(spot.x - player.x, spot.z - player.z) < 2.5)) {
        if (k % 3 === 2) yield;
        continue;
      }
      // Straight off, or first round on the spot, whichever looks more to where it is going.
      const aim = Math.atan2(spot.x - beast.x, spot.z - beast.z) - beast.yaw;
      const detour = (n) => Math.abs(wrap(n * TURN[site.kind] - aim)) + 0.25 * Math.abs(n);
      turns.sort((a, b) => detour(a) - detour(b));
      for (let n = 0; n < 8; n++) {
        const turn = turns[n >> 2];
        // In a hurry it turns as little as it can.
        if (turn === undefined || (hurry && !aside && k < 16 && Math.abs(turn) > 1)) break;
        yield;
        // First with room to spare in the bends, then as sharply as it can; the other way round it would lie as well.
        const radius = pace.radius * ((n & 3) < 2 ? 1.45 : 1);
        const yaw = spot.yaw + (n % 2 ? Math.PI : 0);
        const to = { x: spot.x - Math.sin(yaw) * pace.pace * 0.5, z: spot.z - Math.cos(yaw) * pace.pace * 0.5, yaw };
        here.yaw = beast.yaw + turn * TURN[site.kind];
        if (!way.plan(here, to, { ...pace, radius }) || way.length > 22) continue;
        if (!(yield* this.#passable(beast, way, others, hurry, brief ? 0.12 : 0.25))) continue;
        const end = { ...way.point(way.length) };
        const y = yield* ground.room(box, end.x, end.z, end.yaw, spot.y, { ...sites.rules(site, size, style, others), clear, brief });
        if (!Number.isFinite(y)) continue;
        beast.goal = { box, x: end.x, z: end.z, yaw: end.yaw };
        return { x: end.x, y, z: end.z, yaw: wrap(end.yaw), style, posture, turn, brief };
      }
    }
    return null;
  }

  /**
   * Can an animal walk along a way, without touching anything, and does it leave room beside itself all along?
   * @param {number} apart metres to whatever stands there on wheels
   */
  *#passable(beast, way, others, hurry, apart) {
    const { ground, player, nav } = this;
    const k = beast.size * SIZE[beast.kind];
    const { kind } = beast.party.site;
    const { box, aside } = beast;
    const now = gapTo(box, beast.x, beast.z, beast.yaw, player.x, player.z);
    const cross = [];
    if (!aside) ground.lines(beast.x, beast.z, way.length + 2, (ax, az, bx, bz, edge) => {
      const { seg } = nav.edges[edge];
      if (seg?.motor && (beast.cattle || (seg.width >= WIDE && !hurry))) cross.push([ax, az, bx, bz]);
    });
    // Does something on wheels stand across the way? For whoever is in a hurry also: is something coming along its beginning? Further on it will be
    // somewhere else by then.
    for (let s = 0.4; s < way.length; s += 0.6) {
      const p = way.point(s);
      if (this.#hits(beast, p.x, p.z, p.yaw, apart, hurry && s < 3)) return false;
    }
    // Past others at an arm's length, or as close as they are already.
    const keep = others.map((o) => Math.min(beast.cattle ? 0.22 : 0.14, ground.touch(box, beast.x, beast.z, beast.yaw, o) - 0.06));
    let [px, pz, y] = [beast.x, beast.z, beast.y];
    for (let s = 0, i = 0; s < way.length; s += 0.3, i++) {
      const p = way.point(s);
      const [x, z, yaw] = [p.x, p.z, p.yaw];
      const [sn, cs] = [Math.sin(yaw), Math.cos(yaw)];
      const edge = s < 1.2 || s > way.length - 1.2;
      y = ground.walks(kind, k, x, z, yaw, y, edge);
      if (!Number.isFinite(y)) return false;
      if (!ground.allowed(x, z)) return false;
      for (let q = 0; q < others.length; q++) {
        const o = others[q];
        if (Math.abs(o.x - x) + Math.abs(o.z - z) < 5 && ground.touch(box, x, z, yaw, o) < Math.max(0.04, keep[q])) return false;
      }
      const gap = gapTo(box, x, z, yaw, player.x, player.z);
      if (gap < (hurry ? Math.min(now - 0.02, 0.9) : 1)) return false;
      if (beast.cattle && !edge && i % 2 === 0) {
        // Somebody can pass on one side at least.
        const beside = box.x1 + 0.68;
        const free = (side) => Math.abs(ground.wide.standAt(x + cs * side, z - sn * side, y) - y) < 0.35;
        if (!free(beside) && !free(-beside)) return false;
      }
      for (const [ax, az, bx, bz] of cross) if (crosses(px, pz, x, z, ax, az, bx, bz)) return false;
      [px, pz] = [x, z];
      if (i % 6 === 5) yield;
    }
    return true;
  }

  /**
   * Would an animal be closer than `apart` to something on wheels if it were here, and closer than it is now?
   * @param {boolean} coming also to what drives, where that will be in a moment
   */
  #hits(beast, x, z, yaw, apart, coming) {
    const { wheel, ground } = this;
    const { box } = beast;
    for (let i = 0; i < this.wheels; i++) {
      const drives = wheel.v[i] > 0.5;
      if ((drives && !coming) || Math.abs(wheel.x[i] - x) + Math.abs(wheel.z[i] - z) > (drives ? 14 : 8)) continue;
      const crate = this.#crateOf(i, drives ? 1.5 : 0);
      if (ground.touch(box, x, z, yaw, crate) < Math.min(apart, ground.touch(box, beast.x, beast.z, beast.yaw, crate) - 0.03)) return true;
    }
    return false;
  }

  // --- what others see -----------------------------------------------------------------------------------------------

  /**
   * Cattle and dogs, for people and vehicles, which go round them.
   * @param {(x: number, z: number, yaw: number, length: number, width: number, speed: number) => void} put
   */
  eachObstacle(put) {
    for (const { box, x, z, yaw, speed, fade } of this.beasts) {
      if (fade < 0.25) continue;
      const [left, ahead] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      put(x + c * left + s * ahead, z - s * left + c * ahead, yaw, box.z1 - box.z0, box.x1 - box.x0, speed);
    }
  }

  /** Keep those near the player in the collision world. */
  #solidify() {
    const movers = this.world?.movers;
    if (!movers) return;
    const { player } = this;
    for (const beast of this.beasts) {
      const d = Math.hypot(beast.x - player.x, beast.z - player.z);
      const solid = !beast.soft && beast.fade > 0.25 && d < (beast.mover >= 0 ? SOLID + 2 : SOLID);
      if (!solid) {
        if (beast.mover >= 0) movers.remove(beast.mover);
        beast.mover = -1;
        continue;
      }
      const shape = beast.covers.join('+');
      if (beast.mover < 0 || beast.shape !== shape) {
        // It does not grow into somebody who stands beside it.
        if (player.state === 'foot' && beast.near < PLAYER + 0.02) { if (beast.mover >= 0) this.#move(beast); continue; }
        if (beast.mover >= 0) movers.remove(beast.mover);
        else beast.tag = `animal:${this.next++}`;
        const { ring, y1 } = shapeOf(...beast.covers);
        const k = beast.size;
        beast.mover = movers.add({ ring: ring.map(([x, z]) => [x * k, z * k]), y1: y1 * k }, beast.tag);
        beast.shape = shape;
        beast.put = null;
      }
      this.#move(beast);
    }
  }

  #move(beast) {
    const at = beast.put;
    if (at && at.x === beast.x && at.z === beast.z && at.yaw === beast.yaw && at.y === beast.y) return;
    beast.put = { x: beast.x, y: beast.y, z: beast.z, yaw: beast.yaw };
    this.world.movers.move(beast.mover, beast.x, beast.y, beast.z, beast.yaw);
  }

  #show() {
    for (const beast of this.beasts) this.#draw(beast);
    for (const bird of this.birds.list) this.#draw(bird);
  }

  #draw(it) {
    const { slot, old } = it;
    const swapping = old.t < SWAP;
    const share = old.t / SWAP;
    this.#write(slot, it, it.character, it.rowA, it.rowB, it.mix, it.fade * (swapping ? Math.min(1, share * 2) : 1));
    if (swapping) {
      if (it.spare < 0 && this.vacant.length > 0) it.spare = this.#take();
      if (it.spare >= 0) this.#write(it.spare, it, old.character, old.rowA, old.rowB, old.mix, it.fade * Math.min(1, 2 - share * 2));
    } else if (it.spare >= 0) {
      this.#give(it.spare);
      it.spare = -1;
    }
  }

  #write(i, beast, character, rowA, rowB, mix, fade) {
    this.x[i] = beast.x;
    this.y[i] = beast.y;
    this.z[i] = beast.z;
    this.yaw[i] = beast.yaw;
    this.scale[i] = beast.size;
    this.look[i] = beast.look;
    this.character[i] = character;
    this.rowA[i] = rowA;
    this.rowB[i] = rowB;
    this.mix[i] = mix;
    this.fade[i] = fade;
  }

  /** Name of the figure in a slot. */
  nameOf(i) {
    return CHARACTERS[this.character[i]];
  }
}

/** Places on a carriageway. */
const ON_ROAD = /^(road|middle)$/;

/** Do two straight pieces cross? */
function crosses(ax, az, bx, bz, cx, cz, dx, dz) {
  const side = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0;
}
