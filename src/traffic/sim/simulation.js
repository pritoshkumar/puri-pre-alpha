// Mixed traffic on the network, in fixed steps of 1/20 s.
//
// Along its track a vehicle follows the Intelligent Driver Model (M. Treiber, A. Hennecke, D. Helbing, "Congested traffic
// states in empirical observations and microscopic simulations", Physical Review E 62, 2000) against whatever is in the strip
// it is about to use: vehicles, people, the player, a junction it has not been given yet. Across the track it picks a sideways
// offset: its habit, or the way round something slower or standing. Sideways motion is a curve over the distance driven, so nothing
// slides or turns on the spot, and the heading always follows the path.
//
// Two rules hold whatever the drivers decide, checked for every single move before it is made:
//   * a move that would bring a vehicle into another one, a person or the player is not made; the vehicle stands still;
//   * no part of a vehicle comes onto ground that is closed to vehicles.

import { Rng } from '../../shared/rng.js';
import { MIX, SPECS, VEHICLE_TYPES } from '../specs.js';
import { Bodies, EMPTY, OBSTACLE, PERSON, PLAYER, VEHICLE } from './bodies.js';
import { Crossings, LINE } from './crossings.js';
import { FREE, TAKEN, UNKNOWN } from './footing.js';
import { Knots } from './knots.js';
import { Narrows } from './narrows.js';
import { CLASS_OF, DOUBLE, wrap } from './network.js';

const { abs, atan, ceil, cos, exp, floor, hypot, max, min, sin, sqrt, tan } = Math;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const parkCell = (cx, cz) => (cx + 32768) * 65536 + cz + 32768;

export const STEP = 0.05;

/**
 * MODELLED driving habits. bias: place on the usable width, 0 = middle of the road, 1 = kerb. lateral: sideways
 * acceleration accepted in bends. swerve: sharpest sideways curve, 1/m. settle: share of it used when there is no hurry.
 * pull: distance kept to something standing at the kerb, so as to be able to steer round it. riders: chance per passenger.
 * On Grand Road, which vehicles share with crowds on foot: stroll: speed there, m/s; roam: how far across its width somebody
 * drifts at a time, for nobody keeps to a lane.
 */
const STYLE = {
  auto_rickshaw: { bias: [0.45, 0.95], lateral: 1.3, swerve: 0.28, settle: 0.7, pull: 3.0, riders: 0.5, stroll: [2.2, 3.8], roam: 0.22 },
  battery_rickshaw: { bias: [0.55, 1], lateral: 1.0, swerve: 0.26, settle: 0.7, pull: 3.0, riders: 0.45, stroll: [1.4, 2.6], roam: 0.2 },
  cycle_rickshaw: { bias: [0.7, 1], lateral: 0.8, swerve: 0.3, settle: 0.7, pull: 2.6, riders: 0.45, stroll: [1.2, 2.1], roam: 0.2 },
  bicycle: { bias: [0.7, 1], lateral: 1.2, swerve: 0.38, settle: 0.6, pull: 1.6, riders: 0, stroll: [1.9, 3.1], roam: 0.3 },
  motorcycle: { bias: [0.2, 0.9], lateral: 1.9, swerve: 0.36, settle: 0.6, pull: 1.7, riders: 0.55, stroll: [2.6, 5], roam: 0.42 },
  scooter: { bias: [0.3, 0.95], lateral: 1.8, swerve: 0.36, settle: 0.6, pull: 1.6, riders: 0.5, stroll: [2.4, 4.6], roam: 0.42 },
  hatchback: { bias: [0.3, 0.7], lateral: 1.4, swerve: 0.17, settle: 0.7, pull: 4.4, riders: 0, stroll: [2.2, 3.6], roam: 0.14 },
  saloon: { bias: [0.3, 0.7], lateral: 1.4, swerve: 0.16, settle: 0.7, pull: 4.6, riders: 0, stroll: [2.2, 3.6], roam: 0.14 },
  jeep: { bias: [0.3, 0.7], lateral: 1.3, swerve: 0.16, settle: 0.7, pull: 4.8, riders: 0, stroll: [2.2, 3.6], roam: 0.14 },
  minibus: { bias: [0.35, 0.65], lateral: 1.0, swerve: 0.1, settle: 0.8, pull: 6.2, riders: 0, stroll: [2, 3], roam: 0.08 },
  goods_carrier: { bias: [0.35, 0.75], lateral: 1.1, swerve: 0.18, settle: 0.7, pull: 4.4, riders: 0, stroll: [2.1, 3.3], roam: 0.12 },
  hand_cart: { bias: [0.85, 1], lateral: 0.6, swerve: 0.35, settle: 0.7, pull: 2.4, riders: 0, stroll: [0.75, 1], roam: 0.1 },
};
const HAILED = new Set(['auto_rickshaw', 'battery_rickshaw', 'cycle_rickshaw']);

// MODELLED passenger demand, not a survey or parking supply. Increase the passenger-car
// share only on existing lawful named main corridors; no new lanes or total population.
// Grand remains strongly two-wheeler/rickshaw dominant. Closed/narrow/unnamed lanes,
// parking, RNG seed, physical checks, visibility and spawn/route budgets remain unchanged.
const PASSENGER_ROADS = new Set(['Grand Road','Marine Drive Road']);
const PASSENGER_TYPES = new Set(['hatchback','saloon','jeep']);
export function movingMix(lane) {
  const mix = Object.entries(lane.grand ? MIX.grand : lane.rank >= 3 || lane.seg.width >= 7 ? MIX.main : MIX.town);
  const name = lane.seg.name?.en;
  const car = 1 << CLASS_OF.hatchback;
  if (!PASSENGER_ROADS.has(name) || (!lane.grand && lane.rank < 3) || !(lane.allow & ~lane.shut & car)) return mix;
  const allowed = t => Boolean(lane.allow & (1 << CLASS_OF[t]));
  const total = mix.reduce((sum,[t,w]) => sum + (allowed(t) ? w : 0), 0);
  const previous = mix.reduce((sum,[t,w]) => sum + (allowed(t) && PASSENGER_TYPES.has(t) ? w : 0), 0);
  if (!(previous > 0 && total > previous)) return mix;
  const share = lane.grand ? 0.14 : 0.18;
  const wanted = total * share;
  return mix.map(([t,w]) => [t, allowed(t) ? w * (PASSENGER_TYPES.has(t) ? wanted / previous : (total - wanted) / (total - previous)) : w]);
}


/** What the simulation needs to know about a type; one layout for all. */
class Kind {
  constructor(type) {
    const spec = SPECS[type];
    const style = STYLE[type];
    this.code = VEHICLE_TYPES.indexOf(type);
    this.size = CLASS_OF[type];
    this.bit = 1 << this.size;
    this.leans = Boolean(spec.leans);
    this.hailed = HAILED.has(type);
    this.hl = this.hw = this.wheelbase = this.cruise = this.accel = this.brake = this.headway = this.gap = DOUBLE;
    this.lateral = this.swerve = this.settle = this.pull = this.riders = this.bias0 = this.bias1 = this.roam = this.stroll0 = this.stroll1 = DOUBLE;
    this.hl = spec.length / 2;
    this.hw = spec.span / 2;
    for (const k of ['wheelbase', 'cruise', 'accel', 'brake', 'headway', 'gap']) this[k] = spec[k];
    for (const k of ['lateral', 'swerve', 'settle', 'pull', 'riders', 'roam']) this[k] = style[k];
    [this.bias0, this.bias1] = style.bias;
    [this.stroll0, this.stroll1] = style.stroll;
  }
}
const KINDS = Object.fromEntries(VEHICLE_TYPES.map((t) => [t, new Kind(t)]));

/** How far a vehicle may turn from the direction of the street. */
const steepest = (v) => (v.sharp && v.v < WALKING && v.track.kind !== 'turn' ? STEEPER : STEEP);

/** How far it has to go back so as to get to its wanted offset then, m. */
const turning = (v) => clamp(0.8 + 0.6 * abs(v.et - v.e), 1.4, 4);

/** How much room it needs in front to get `shift` metres to the side before its front is there, steering as hard as it can: see #assess(). */
function runUp(v, shift) {
  const swerve = v.kind.swerve * 1.5;
  const steep = v.track.kind === 'turn' ? STEEP : STEEPER;
  const front = v.hl * 0.9;
  const turned = steep / swerve; // m, after which it goes across as steeply as it can
  const by = (swerve * turned * turned) / 2;
  return max(0, shift <= by + front * steep ? sqrt(front * front + (2 * shift) / swerve) - front : turned + (shift - by) / steep - front);
}

/** A planned stop at the kerb: where, how long in seconds, and whether for the player. */
export class Stop {
  constructor(track, s, left, hail) {
    this.track = track;
    this.s = this.left = DOUBLE;
    this.s = s;
    this.left = left;
    this.hail = hail;
    this.tries = 0;
  }
}

/** Places in the published states Vehicle.p and Vehicle.q. */
export const [X, Z, YAW, ODO, STEER, LEAN, SPEED, FRONT, REAR] = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // FRONT, REAR: height of the ground under the axles

/** What else than a vehicle may be in the way. */
const NAMES = [];
NAMES[PERSON] = 'people';
NAMES[PLAYER] = 'player';
NAMES[OBSTACLE] = 'obstacle';
const AFOOT = new Set(NAMES);
const CLOSED = 'closed ground';

const OBSTACLES = 128; // things and animals in the streets, at most
const GENTLY = 2.2; // m/s close beside an animal,
const EASE = 1; // m of room up to which that holds; with every metre more it may be so much faster:
const EASES = 2; // m/s
const CALMING = 1.1; // m/s2 with which it slows down before that

// Where people on foot are in the way, a driver does not wait until the street is empty.
const EDGES = 3; // s after which he goes on towards them, for they make room then,
const EDGING = 0.45; // m/s, that slowly,
const CLOSE = 0.4; // m, and that close,
const CLOSE_PLAYER = 0.8; // less so to the player;
const PRESSES = 6; // s after which he goes past them with little room to spare
const CROWDED = 8; // s: longer than this he does not remember,
const CALMED = 1; // s: and with so much left of it he is patient again
const HONKS = 5; // s after which somebody who waits for passengers in front of him moves on
const SHUNS = 15; // s for which somebody who could not get past something on one side tries the other one
const SHARES = 2.5; // s after which somebody goes round something over the middle of the road even if others come, if they have room beside him
const COMING = 90; // m before the end of a ride from where on the kerb there is made free,
const LET_IN = 40; // m, where others let it in there,
const PULLS_UP = 1.3; // and m/s2 with which it slows down;
const NEAR_ENOUGH = 1.35; // m from the end that will do for one who stands there,
const SHORT = 14; // and so many, if he has stood
const HELD_UP = 8; // s and somebody can step out where he is
const WARY = 15; // m

const PASS_SPEED = 0.4; // m/s that going round something must promise
const WAYS = 9; // places across Grand Road that somebody looks at who is kept back there
const HEEDED = 14; // m behind others at which a ride has them make way
const RETURN = 0.01; // m per step that a ride gets closer to its planned line on Grand Road
const HARDEST = 6; // m/s2, emergency braking
const LOOKERS = 72; // most bodies a driver takes in
const ASIDE = 7; // m to the side of the line he follows, and of himself, beyond which they do not matter to him,
const ASIDE_THINGS = 12; // and things and animals: on Grand Road that line is far from the edges, and he may be anywhere between them
const SIDEWAYS = 2.4; // m/s2 in all that somebody accepts in a bend, on the way round something too
const STRAIGHT = 0.006; // radians: a way that turns less than this
const STEEP = 0.32; // m across the street per metre along it, at most,
const STEEPER = 0.85; // but so many at walking pace, to get out from behind something
const LANE_CELL = 80; // m, grid for finding streets
/** Per moving vehicle, MODELLED: m of lane by rank of the street, and m2 of carriageway on Grand Road. */
const PER_VEHICLE = [98, 46, 27, 30];
const PER_VEHICLE_GRAND = 115;
const GRAND_SHARE = 0.76; // of all moving vehicles, at most,
const ELSEWHERE = 144; // and so many in other streets
const LATE = 12; // s that somebody has waited: there are more vehicles about than the crossings let through,
const FEWER = 3; // so for each of those so many less come
const OFTEN = 0.4; // of the way between two stops elsewhere, on Grand Road
const TERMINUS = 170; // m before the place where Grand Road is closed: from there on
const SETS_DOWN = 0.8; // of those who carry passengers stop. All this MODELLED
const NEARBY = 45; // m from the player: further away drivers make up their minds only in every other step,
const FAR_AWAY = 130; // and beyond this in every fourth, which is still five times a second
const FAR_OFF = 230; // m from where on a newcomer is too small to be noticed in the traffic of a street one looks along
const TOGETHER = 0.6; // share of those on main streets who come with others: a group of up to four, at about the same speed
const PASSABLE = 3.7; // m that somebody who stops beside parked vehicles leaves to the others
const CREEP = 0.12; // m/s: who is slower than that does not get on
const SQUEEZE = 0.5; // m/s, getting by within centimetres
const PULLS_OUT = 2.5; // m that somebody steers sharply to get out from behind something
const WALKING = 1.4; // m/s
const PARK_REACH = 340; // m around the player within which vehicles stand at the kerb,
const PARK_REACH_SLIM = 260; // and two-wheelers
const PARK_SLACK = 30; // m beyond that before they are cleared away
const PARK_UNSEEN = 210; // m from where on nobody notices when a parked vehicle comes or goes
const PARK_CLEAR = 0.8; // m from the player: nothing appears around his legs
const PARK_MOST = 16; // vehicles put at the kerb in one step
const PARK_LOOKS = 24; // places examined in one step
const PARK_CELL = 64; // m, grid for finding places

export class Vehicle {
  constructor(id, type, slot, rng) {
    const spec = SPECS[type];
    const kind = KINDS[type];
    this.id = id;
    this.type = type;
    this.code = kind.code;
    this.spec = spec;
    this.kind = kind;
    this.slot = slot;
    this.bit = kind.bit;
    /** drive: ordinary traffic. stand: waiting for passengers. held, ride, arrived: with the player. parked: nobody aboard */
    this.mode = 'drive';
    // Numbers with a fraction first, all as such (see DOUBLE).
    this.hl = this.hw = DOUBLE;
    this.x = this.z = this.yaw = this.v = DOUBLE;
    this.s = this.e = DOUBLE; // place on the track, offset from it to the left
    this.slope = DOUBLE; // de/ds
    this.et = DOUBLE; // wanted offset
    this.curve = DOUBLE; // sideways curve needed to get there in time
    this.gateDist = this.lineDist = Infinity; // m to the crossing, and to the line where one waits for it
    this.wait = this.priority = DOUBLE;
    // When it came to stand at the line, when it last asked for the crossing, and when it last kept its way through it free.
    this.came = this.asked = this.held = -Infinity;
    this.round = 0; // see Crossings
    this.rerouted = -Infinity; // when it last chose another way
    this.pause = -Infinity; // until when it does not ask for a crossing, after something kept it from using one,
    this.missed = 0; // which has happened so many times
    this.veer = DOUBLE; // bend of the turn it will make at the end of the street, once that is near
    this.ls = this.le = DOUBLE;
    this.odo = this.odoTrack = DOUBLE; // m driven, and the same measured along the tracks
    this.pullsOut = DOUBLE; // while odo is less it steers sharply
    this.steer = this.lean = DOUBLE;
    this.front = this.rear = DOUBLE; // height of the ground under the axles, and where that was looked up
    this.groundX = this.groundZ = Infinity;
    this.acc = DOUBLE; // what its driver decided last: m/s2,
    this.astray = DOUBLE; // how far it is from where it belongs,
    this.top = DOUBLE; // m/s it would go if nobody were in the way,
    this.reason = null; // what is in the way,
    this.around = false; // and whether there would be room beside that
    this.every = 1; // so many steps from one decision to the next
    this.stuck = DOUBLE; // s without getting on, as drivers feel it: starts again with every new chance
    this.idle = DOUBLE; // s since it last moved
    this.crowd = DOUBLE; // s for which people on foot, or animals, have been in its way
    this.eager = false; // to get past them, after waiting
    this.sharp = false; // steers as hard as it can, to get out from behind something that does not move
    this.facing = -1; // body that keeps it from going faster, and on which side it means to pass that: 1 left, -1 right
    this.side = 0;
    this.shunned = -1; // body that it could not get past on that side, and until when it does not try that again
    this.shun = 0;
    this.shunTill = -Infinity;
    this.close = DOUBLE; // m that it stands too close to that for steering round it, on either side
    this.wary = DOUBLE; // m for which it keeps further from the kerb, after its corner came too close to somebody parked there
    this.passing = DOUBLE; // m still to go on the other half of the road
    this.back = DOUBLE; // m to go backwards, to get out from behind something
    this.asking = DOUBLE; // s it has been waiting for those behind to make room for that
    this.tight = DOUBLE; // s for which it goes on squeezing past somebody
    this.yields = null; // somebody it lets pass, after the two were in each other's way
    this.yieldTo = DOUBLE; // until that one has come this far on its way,
    this.grace = DOUBLE; // or until this time
    this.push = DOUBLE; // m for which it gets by others who stand there, however close, as slowly as need be
    this.shut = -Infinity; // until when that is not worth another try
    this.search = -Infinity; // when it looks again whether it is part of a knot
    this.tries = 0; // times it has made room for others since it last got on
    this.seen = 0; // see Knots
    this.blocker = null; // vehicle that keeps it from going on
    this.nextStop = Infinity;
    this.terminus = null; // street before closed ground on which it has decided whether to stop
    this.until = Infinity;
    this.bias = this.cruise = DOUBLE;
    this.stroll = DOUBLE; // speed on Grand Road,
    this.home = DOUBLE; // place across it around which it drifts: 0 = right, 1 = left at the kerb, where the slow ones are,
    this.roam = DOUBLE; // place there at the moment,
    this.drift = DOUBLE; // and m driven after which that changes
    /** @type {import('./network.js').Track | null} */
    this.track = null;
    this.prev = null; // track it came from
    /** @type {import('./network.js').Track[]} */
    this.route = [];
    /** crossings it may use, and the first one ahead that is not among them; why not yet, and because of whom */
    this.grants = [];
    this.after = []; // others who go first in a crossing, see Order,
    this.behind = []; // and those of them behind whom it is driving there already
    this.gate = null;
    this.denied = '';
    this.rival = null;
    this.lane = null; // lane under the vehicle, and its place there (ls, le), whatever track it follows
    this.awake = false; // among those that can move
    this.hire = false;
    this.leader = -1;
    this.blockedBy = null;
    /** @type {Stop | null} */
    this.stop = null;
    this.ride = null;
    this.ridden = false;
    this.served = false; // it has carried the player to where it stands, so it can also get out of there
    this.spot = null;
    this.way = null; // from its bay in a stand to the street, until it has set off, see stand.js
    this.gap = null; // places at the kerb that are kept empty for the end of its ride
    this.crew = 0;
    /** states at the ends of the last two finished steps, for drawing */
    this.p = new Float64Array(9);
    this.q = new Float64Array(9);
    this.hl = kind.hl;
    this.hw = kind.hw;
    this.look = rng.int(0, 0xffff);
    this.tint = rng.weighted(spec.tints);
    this.bias = rng.range(kind.bias0, kind.bias1);
    this.cruise = kind.cruise * clamp(rng.gaussian(1, 0.11), 0.72, 1.3);
    this.stroll = rng.range(kind.stroll0, kind.stroll1);
    this.home = clamp(0.95 - 0.12 * this.stroll, 0.35, 0.85);
    this.roam = clamp(this.home + rng.range(-0.45, 0.45), 0, 1);
  }

  /** Make the present state the one to draw; `fresh`: as if it had always been so. */
  publish(fresh = false) {
    const out = this.p;
    this.p = this.q;
    this.q = out;
    out[X] = this.x;
    out[Z] = this.z;
    out[YAW] = this.yaw;
    out[ODO] = this.odo;
    out[STEER] = this.steer;
    out[LEAN] = this.lean;
    out[SPEED] = this.v;
    out[FRONT] = this.front;
    out[REAR] = this.rear;
    if (fresh) this.p.set(out);
  }

  get standing() {
    return this.mode !== 'drive' && this.mode !== 'ride';
  }
}

export class Simulation {
  /**
   * @param {object} o
   * @param {import('./network.js').Network} o.network
   * @param {import('./roadside.js').Spot[]} o.spots
   * @param {import('./sight.js').Sight} o.sight
   * @param {import('./zones.js').NoGo} o.nogo
   * @param {import('./walls.js').Walls | null} [o.walls]
   * @param {import('./footing.js').Footing | null} [o.footing] knows what stands in the streets; without it every place is free
   * @param {((x: number, z: number) => number | null) | null} [o.groundAt] height of the carriageway
   * @param {string | number} o.seed @param {number} o.density
   * @param {number} o.maxMoving @param {number} o.maxParked @param {number} o.maxPeople
   * @param {number} o.radius moving traffic exists this far around the player
   */
  constructor({ network, spots, sight, nogo, walls = null, footing = null, groundAt = null, seed, density, maxMoving, maxParked, maxPeople, radius }) {
    Object.assign(this, { network, spots, sight, nogo, walls, footing, groundAt, density, maxMoving, maxParked, maxPeople, radius });
    this.rng = new Rng(seed, 'traffic');
    this.capacity = maxMoving + maxParked;
    this.playerBody = this.capacity;
    this.obstacle0 = this.capacity + 1;
    this.people0 = this.obstacle0 + OBSTACLES;
    this.bodies = new Bodies(this.people0 + maxPeople, radius + 160);
    /** @type {(Vehicle | null)[]} by slot */
    this.vehicles = new Array(this.capacity).fill(null);
    /** @type {Vehicle[]} those that can move */
    this.live = [];
    /** @type {Map<string, Vehicle>} */
    this.byId = new Map();
    this.time = 0;
    this.player = { x: 0, z: 0, vx: 0, vz: 0, lookX: 0, lookZ: 0, present: false, inside: null };
    /** Things and animals in the streets: body by name; and where each was a moment ago. @type {Map<string, number>} */
    this.obstacles = new Map();
    this.whereabouts = Array.from({ length: OBSTACLES }, () => ({ x: DOUBLE, z: DOUBLE, yaw: DOUBLE, time: DOUBLE }));
    this.people = 0;
    this.filled = false;
    this.open = false; // a step has begun and is not finished
    this.cursor = 0; // the next vehicle to be moved in it
    this.steps = 0;
    this.touched = []; // tracks with users in this step
    this.nearLanes = [];
    this.nearWeight = this.grandWeight = 0; // of all of them, and of Grand Road, which come first
    this.swapped = 0; // when somebody was last taken out of the lanes to have him on Grand Road
    this.lanesAt = [Infinity, Infinity];
    this.spotsAt = [Infinity, Infinity];
    /** @type {Map<number, any[]>} */
    this.cells = new Map();
    this.waiting = []; // places at the kerb to be filled in the next steps, the nearest last
    this.parkEdge = Infinity; // m from the player beyond which there were too many of them
    this.known = 0; // version of the collision world with which they were listed
    this.listed = 0; // when that was
    this.looks = 0; // places that may still be examined in this step
    this.checked = 0; // slot of the parked vehicle whose place was last looked at again
    this.spots.forEach((spot, i) => {
      const key = parkCell(floor(spot.x / PARK_CELL), floor(spot.z / PARK_CELL));
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(spot);
      // away: its place is kept empty. room: is there any, as far as that is known, and since which version of the
      // collision world. late: its ground came only after it had been wanted.
      Object.assign(spot, { index: i, away: false, vehicle: null, room: footing ? UNKNOWN : FREE, since: 0, late: false });
      spot.reach = SPECS[spot.type].leans ? PARK_REACH_SLIM : PARK_REACH;
    });
    this.laneCells = new Map();
    network.lanes.forEach((lane, i) => {
      for (let k = 0; ; k = min(lane.n, k + 60)) {
        const key = floor(lane.x[k] / LANE_CELL) * 4096 + floor(lane.z[k] / LANE_CELL);
        if (!this.laneCells.has(key)) this.laneCells.set(key, []);
        if (this.laneCells.get(key).at(-1) !== i) this.laneCells.get(key).push(i);
        if (k === lane.n) break;
      }
    });
    // All lanes, also those too narrow or without a circuit for ordinary traffic: rides may lead over them.
    for (const [along, against] of network.bySegment.values()) {
      if (along) Object.assign(along, { users: [], opposite: against });
      if (against) Object.assign(against, { users: [], opposite: along });
    }
    const f = () => new Float64Array(LOOKERS);
    // What the driver being processed sees: distance ahead, half extent along, offset, half extent across, speed along,
    // margin at the side, gap to keep, body.
    this.calm = this.calming = DOUBLE; // speed that animals beside its way leave it, and m/s2 with which that falls
    // Where across the street it can be, see #limits(), and what #strip() found.
    this.lo = this.hi = this.loX = this.hiAt = this.loAt = this.beside = DOUBLE;
    this.narrowed = false;
    // Its way ahead if that is straight: point and direction at its place, see #ahead.
    this.straight = false;
    this.hitBody = -1; // whom a move would have touched, see #free()
    this.sx = this.sz = this.syaw = this.ssin = this.scos = DOUBLE;
    Object.assign(this, { od: f(), oa: f(), ol: f(), ob: f(), ov: f(), om: f(), og: f(), oi: new Int32Array(LOOKERS) });
    this.counters = { spawned: 0, recycled: 0, held: 0, stops: 0, passes: 0, reroutes: 0, crowdedOut: 0, overdue: 0 };
    this.crossings = new Crossings(network, this.rng, this.counters, this.bodies);
    this.knots = new Knots(this);
    this.narrows = new Narrows(this);
  }

  // --- one step ------------------------------------------------------------------------------------------------------

  // A step can be spread over several calls, so that no single one takes long: begin(), work() with growing shares, finish().
  // Its results are drawn only when it is finished.

  begin() {
    this.time += STEP;
    this.steps++;
    this.#load();
    if (!this.filled) this.#fill();
    this.narrows.step();
    this.crossings.step(this.live, this.time, STEP);
    this.cursor = 0;
    this.open = true;
  }

  /** Bring the step to this share (0..1) of its vehicles. */
  work(share) {
    if (!this.open) return;
    const end = share >= 1 ? Infinity : ceil(this.live.length * share);
    for (; this.cursor < this.live.length && this.cursor < end; this.cursor++) {
      const v = this.live[this.cursor];
      if (v.mode !== 'drive' && v.mode !== 'ride') this.#rest(v);
      else if (v.every > 1 && (this.steps + v.slot) % v.every !== 0) this.#move(v);
      else this.#drive(v);
      if (this.groundAt !== null) this.#ground(v);
    }
  }

  finish() {
    if (!this.open) return;
    this.work(1);
    this.open = false;
    this.#population();
    for (const v of this.live) v.publish();
  }

  step() {
    this.finish();
    this.begin();
    this.finish();
  }

  /** Put all bodies into the grid and note who is on which lane. */
  #load() {
    const { bodies, player } = this;
    bodies.begin(player.x, player.z);
    for (const t of this.touched) t.users.length = 0;
    this.touched.length = 0;
    for (const v of this.live) {
      this.#body(v);
      if (v.mode === 'ride') {
        const i = min(v.track.n, max(0, Math.round(v.s / v.track.step)));
        v.lane = v.track.laneAt[i];
        v.ls = v.track.laneS[i];
        v.le = v.track.laneE[i] + v.e;
      } else {
        v.lane = v.track?.kind === 'lane' ? v.track : null;
        v.ls = v.s;
        v.le = v.e;
      }
      if (v.lane?.users) {
        if (v.lane.users.length === 0) this.touched.push(v.lane);
        v.lane.users.push(v);
      }
      bodies.insert(v.slot);
    }
    for (let i = this.maxMoving; i < this.capacity; i++) if (this.vehicles[i] && !this.vehicles[i].awake) bodies.insert(i);
    if (player.present && !player.inside) bodies.insert(this.playerBody);
    for (let i = this.obstacle0; i < this.people0 + this.people; i++) if (bodies.kind[i] !== EMPTY) bodies.insert(i);
  }

  /** Look up the ground under a vehicle, when it has moved, and now and then for ground that has come since. */
  #ground(v) {
    if (v.x === v.groundX && v.z === v.groundZ && ((this.steps + v.slot) & 15) !== 0) return;
    const { axleFront, axleRear } = v.spec;
    const [sn, cs] = [sin(v.yaw), cos(v.yaw)];
    v.front = this.groundAt(v.x + sn * axleFront, v.z + cs * axleFront) ?? 0;
    v.rear = this.groundAt(v.x + sn * axleRear, v.z + cs * axleRear) ?? 0;
    v.groundX = v.x;
    v.groundZ = v.z;
  }

  #body(v) {
    const b = this.bodies;
    const i = v.slot;
    b.kind[i] = VEHICLE;
    b.x[i] = v.x;
    b.z[i] = v.z;
    b.sin[i] = sin(v.yaw);
    b.cos[i] = cos(v.yaw);
    b.hl[i] = v.hl;
    b.hw[i] = v.hw;
    b.vx[i] = b.sin[i] * v.v;
    b.vz[i] = b.cos[i] * v.v;
    b.aside[i] = !v.awake && v.spot !== null && v.spot.beside ? 1 : 0;
  }

  // --- what a driver sees --------------------------------------------------------------------------------------------

  /** Place of a point relative to the way ahead: this.pd metres along it, this.pl to its left, this.pyaw its direction there. */
  #project(v, x, z, reach) {
    if (this.straight) {
      const dx = x - this.sx;
      const dz = z - this.sz;
      this.pd = dx * this.ssin + dz * this.scos;
      this.pl = dx * this.scos - dz * this.ssin;
      this.pyaw = this.syaw;
      return;
    }
    let best = 1e18;
    let bt = v.track;
    let bi = 0;
    let bb = 0;
    let bf = 0;
    let base = -v.s;
    let t = v.track;
    let shift = 0; // of its line, seen from the line of our track
    for (let k = -1; ; ) {
      const i0 = k < 0 ? max(0, floor((v.s - 7) / t.step)) : 0;
      const i1 = min(t.n, ceil((reach + 2 - base) / t.step));
      for (let i = i0; i <= i1; i += 2) {
        const dx = x - t.x[i];
        const dz = z - t.z[i];
        const d = dx * dx + dz * dz;
        if (d < best) {
          best = d;
          bt = t;
          bi = i;
          bb = base;
          bf = shift;
        }
      }
      base += t.length;
      if (base > reach || ++k >= v.route.length) break;
      shift -= t.e1;
      t = v.route[k];
      shift += t.e0;
    }
    const yaw = bt.yaw[bi];
    const dx = x - bt.x[bi];
    const dz = z - bt.z[bi];
    const sn = sin(yaw);
    const cs = cos(yaw);
    const f = dx * sn + dz * cs;
    this.pd = bb + bi * bt.step + f;
    this.pl = dx * cs - dz * sn - 0.5 * bt.k[bi] * f * f + bf;
    this.pyaw = yaw + bt.k[bi] * clamp(f, -2, 2);
  }

  /** Is the way straight as far as this? Then places along it can be read off without looking for the nearest point of the line. */
  #ahead(v, reach) {
    const { track: t, s } = v;
    const i1 = ceil((s + reach) / t.step);
    this.straight = i1 <= t.n && t.turned[i1] - t.turned[max(0, floor((s - 7) / t.step))] < STRAIGHT;
    if (!this.straight) return;
    const i = min(t.n - 1, floor(s / t.step));
    const f = s / t.step - i;
    this.syaw = t.yaw[i];
    this.ssin = sin(this.syaw);
    this.scos = cos(this.syaw);
    this.sx = t.x[i] + (t.x[i + 1] - t.x[i]) * f;
    this.sz = t.z[i] + (t.z[i + 1] - t.z[i]) * f;
  }

  /** Collect what matters to a driver; returns the number of entries in od, oa, ... */
  #see(v, reach) {
    const { bodies: b, od, oa, ol, ob, ov, om, og, oi } = this;
    this.#ahead(v, reach);
    const mid = reach * 0.5;
    const count = b.gather(v.x + sin(v.yaw) * mid, v.z + cos(v.yaw) * mid, mid + 9, v.ride !== null || v.stuck > 2 || v.wary > 0);
    const slim = v.bit === 1;
    const eased = v.stuck > 5; // squeeze past when nothing has moved for a while
    this.calm = Infinity;
    this.calming = 0;
    let n = 0;
    for (let q = 0; q < count && n < LOOKERS; q++) {
      const j = b.found[q];
      if (j === v.slot) continue;
      const kind = b.kind[j];
      if (kind === VEHICLE) {
        const w = this.vehicles[j];
        if (w.track === v.track && w.mode === 'drive' && v.mode === 'drive') {
          od[n] = w.s - v.s;
          if (od[n] > reach || od[n] < -10) continue;
          oa[n] = w.hl;
          ol[n] = w.e;
          ob[n] = w.hw + w.hl * abs(w.slope) * 0.8;
          ov[n] = w.v;
        } else {
          this.#project(v, b.x[j], b.z[j], reach);
          if (this.pd > reach + w.hl || this.pd < -10 || (abs(this.pl) > ASIDE && abs(this.pl - v.e) > ASIDE)) continue;
          const c = b.sin[j] * sin(this.pyaw) + b.cos[j] * cos(this.pyaw);
          const s = sqrt(max(0, 1 - c * c));
          od[n] = this.pd;
          oa[n] = w.hl * abs(c) + w.hw * s;
          ol[n] = this.pl;
          ob[n] = w.hl * s + w.hw * abs(c);
          ov[n] = w.v * c;
          if (c < -0.5 && w.passing > 0 && v.stuck < 3) od[n] -= min(w.passing, max(0, od[n] - oa[n] - v.hl)); // leave it the room to get back
          // Somebody with a passenger who wants to get to the kerb is let in.
          if (w.mode === 'ride' && c > 0.7 && w.track.length - w.s < LET_IN && od[n] > oa[n] + v.hl + 0.5) {
            const more = w.ride.wish - w.e;
            ol[n] += more / 2;
            ob[n] += abs(more) / 2;
          }
        }
        if (od[n] > 0.3 && w.lane !== null && w.lane === v.lane) {
          // About to turn off, and further than we do: that side is not for passing.
          const more = w.veer - v.veer;
          if (abs(more) > 0.5) {
            ol[n] += more > 0 ? 2.5 : -2.5;
            ob[n] += 2.5;
          }
        }
        if (v.grants.length > 0 && w.grants.length > 0) {
          const ahead = this.crossings.ahead(v, w);
          if (ahead > 0) {
            od[n] = max(ahead, w.hl + v.hl + 0.03);
            oa[n] = w.hl;
            ol[n] = v.e;
            ob[n] = 4; // there is no way round it
            ov[n] = w.v;
          }
        }
        const still = w.standing || (w.stop !== null && w.v < 0.3) || (w.v < 0.05 && w.mode === 'drive' && !w.gate && w.stuck > 4);
        om[n] = (slim || w.bit === 1 ? 0.07 : 0.1) + 0.03 * v.v; // the closer, the slower; two that keep to their halves always fit
        og[n] = still ? max(v.kind.gap, v.kind.pull) : v.kind.gap;
        if (eased) om[n] = 0.05;
        if (!w.awake && !v.ride) om[n] = 0.02; // the room beside the lane already leaves rows of parked vehicles out
      } else {
        this.#project(v, b.x[j], b.z[j], reach);
        const aside = kind === OBSTACLE ? ASIDE_THINGS : ASIDE;
        if (this.pd > reach || this.pd < -6 || (abs(this.pl) > aside && abs(this.pl - v.e) > aside)) continue;
        const sn = sin(this.pyaw);
        const cs = cos(this.pyaw);
        const player = kind === PLAYER;
        const box = kind === OBSTACLE || (player && b.hl[j] !== b.hw[j]);
        const c = box ? abs(b.sin[j] * sn + b.cos[j] * cs) : 1;
        const s = box ? sqrt(max(0, 1 - c * c)) : 0;
        od[n] = this.pd;
        oa[n] = b.hl[j] * c + b.hw[j] * s;
        ob[n] = b.hl[j] * s + b.hw[j] * c;
        ov[n] = b.vx[j] * sn + b.vz[j] * cs;
        // Someone walking across: keep clear of where they will be by the time we get there.
        const across = b.vx[j] * cs - b.vz[j] * sn;
        const t = clamp((od[n] - v.hl) / max(v.v, 0.7), 0, v.eager ? 0.5 : player ? 2.4 : 1.3);
        ol[n] = this.pl + (across * t) / 2;
        ob[n] += abs(across * t) / 2;
        if (kind === OBSTACLE) {
          om[n] = v.crowd > PRESSES ? 0.08 : v.eager ? b.berth[j] / 2 : b.berth[j];
          if (b.berth[j] > 0.5 && od[n] > -oa[n] - v.hl) {
            // As much room as it has now, or will have where it is steering to, whichever is less.
            const room = min(abs(ol[n] - v.e), abs(ol[n] - v.et), (ol[n] - v.e) * (ol[n] - v.et) < 0 ? 0 : Infinity) - ob[n] - v.hw;
            const beside = GENTLY + EASES * max(0, room - EASE);
            const before = max(0, od[n] - oa[n] - v.hl - 0.3);
            const calm = sqrt(beside * beside + 2 * CALMING * before);
            if (calm < this.calm) {
              this.calm = calm;
              this.calming = before > 0 ? CALMING : 0;
            }
          }
        } else om[n] = (player ? (v.eager || v.stuck > 3 ? 0.32 : 0.5) : v.crowd > PRESSES ? 0.18 : 0.32) + 0.03 * v.v;
        // In front of somebody who stands there, stop early enough to be able to steer round.
        og[n] = kind === OBSTACLE ? max(1.6, v.kind.pull) + 1.5 * b.berth[j] : v.eager && !(player && v.around) ? (player ? CLOSE_PLAYER : CLOSE) : hypot(b.vx[j], b.vz[j]) < 0.3 ? max(1.6, v.kind.pull) : player ? 1.6 : 1.1;
      }
      oi[n++] = j;
    }
    return n;
  }

  // --- decisions -----------------------------------------------------------------------------------------------------

  /** Usable offsets over the next metres: this.lo..this.hi on the own half, from this.loX when using the other one too. */
  #limits(v) {
    // Best is a place that is right for some way ahead. Where something on the left is followed by something on the right there is none:
    // then one after the other, in time to fit.
    if (this.#strip(v, v.hl + (v.stuck > 5 ? 2 : clamp(3 + v.v * 1.7, 4, 15)))) return;
    if (this.#strip(v, v.hl + 0.5 + 0.25 * v.v)) return;
    // Not even so: what comes first, and only once it is time for that.
    const { lo, hi, loX, hiAt, loAt } = this;
    if (lo > hi) this.lo = this.hi = v.ride || (this.narrowed && (hiAt <= loAt || hiAt - v.hl < 1.5 + 2 * abs(v.e - hi))) ? hi : this.narrowed ? lo : (lo + hi) / 2;
    if (loX > this.hi) this.loX = this.hi;
  }

  /** The same with everything up to `look` metres ahead in full, and what comes later the less the further away. Do they fit together? */
  #strip(v, look) {
    const far = max(look, 34);
    const { hw } = v;
    const kerb = hw + (v.wary > 0 ? 0.3 : 0.1);
    let hi = Infinity;
    let lo = -Infinity;
    let loX = -Infinity;
    let t = v.track;
    let base = -v.s;
    let shift = 0; // of the line of t, seen from that of our track
    let hiAt = 0; // where that is, m ahead,
    let loAt = 0; // and where lo is
    let narrowed = false; // is something in the street besides the vehicles?
    for (let k = -1; ; ) {
      const i0 = k < 0 ? max(0, floor((v.s - v.hl) / t.step)) : 0;
      const i1 = min(t.n, ceil((far - base) / t.step));
      const near = ceil((look - base) / t.step);
      const { narrow } = t;
      if (narrow !== null || t.walled) narrowed = true;
      for (let i = i0; i <= i1; i += i < near ? 1 : 2) {
        const at = base + i * t.step;
        const early = max(0, at - look) * 0.16;
        let [left, right, own] = [t.roomL[i], t.roomR[i], t.off[i]];
        if (narrow !== null) {
          left = min(left, narrow.left[i]);
          right = min(right, narrow.right[i]);
          if (narrow.own[i] !== Infinity) own = narrow.own[i];
        }
        if (t.walled) {
          // In a bend the ends of a long body swing out.
          const out = 0.5 * v.hl * v.hl * t.k[i];
          if (out < 0) left += out;
          else right -= out;
        }
        const l = left - kerb + early + shift;
        const r = hw + 0.12 - right - early + shift;
        if (l < hi) {
          hi = l;
          hiAt = at;
        }
        if (r > loX) loX = r;
        const m = t.oneway ? r : hw + 0.06 - own - early + shift;
        if (m > lo && (narrow === null || at > -0.5)) {
          lo = m;
          loAt = at;
        }
      }
      base += t.length;
      if (base > far || ++k >= v.route.length) break;
      shift -= t.e1;
      t = v.route[k];
      shift += t.e0;
    }
    if (loX > lo) lo = loX;
    this.lo = lo;
    this.hi = hi;
    this.loX = loX;
    this.hiAt = hiAt;
    this.loAt = loAt;
    this.narrowed = narrowed;
    return lo <= hi;
  }

  /**
   * Keep a little away from whatever is alongside: narrows this.lo, this.hi and this.loX. Leaves in this.beside the speed of
   * whoever keeps us from getting back to where we belong, or Infinity.
   */
  #beside(v, n) {
    const { od, oa, ol, ob, om, ov, lo: low, hi: high } = this;
    let from = -Infinity;
    let to = Infinity;
    let [vFrom, vTo] = [Infinity, Infinity];
    for (let i = 0; i < n; i++) {
      if (abs(od[i]) > oa[i] + v.hl + 0.25) continue;
      const reach = ob[i] + v.hw + om[i] * 0.8;
      // Whoever stands there is passed, and whoever is further back lets us in.
      const speed = ov[i] < 0.4 || od[i] < -0.3 ? Infinity : ov[i];
      if (ol[i] < v.e) {
        if (ol[i] + reach > from) {
          from = ol[i] + reach;
          vFrom = speed;
        }
      } else if (ol[i] - reach < to) {
        to = ol[i] - reach;
        vTo = speed;
      }
    }
    if (from > to) from = to = (from + to) / 2;
    // But nobody is pushed off the road, or over its middle unless he is there on purpose.
    const least = v.passing > 0 ? this.loX : low;
    this.lo = clamp(from, low, high);
    this.hi = clamp(to, least, high);
    this.loX = clamp(from, this.loX, high);
    if (this.lo > this.hi) this.lo = this.hi;
    if (this.loX > this.hi) this.loX = this.hi;
    this.beside = v.e < low - 0.15 && to < low ? vTo : v.e > high + 0.15 && from > high ? vFrom : Infinity;
  }

  /** Speed for the street and the bends ahead. */
  #pace(v) {
    const lateral = v.kind.lateral;
    let t = v.track;
    let limit = v.ride ? max(0.15, v.ride.speed.at(v.s + max(0.25, v.v * STEP) + (t.length - v.s < 20 ? v.ride.sooner : 0))) : min(t.grand ? v.stroll : v.cruise, t.cap);
    if (v.ride) return min(limit, this.#bends(v), 0.3 + sqrt(2 * PULLS_UP * max(0, t.length - v.s - v.ride.sooner))); // so that it can still come to the kerb
    const i = min(t.n, floor(v.s / t.step));
    limit = min(limit, sqrt(lateral) * t.fast[i]);
    let base = t.length - v.s;
    for (const r of v.route) {
      if (base > 25) break;
      limit = min(limit, sqrt(lateral * r.fast[0] ** 2 + 2 * v.kind.brake * 0.7 * max(0, base)));
      limit = min(limit, sqrt(r.cap ** 2 + 2 * v.kind.brake * 0.7 * max(0, base)));
      base += r.length;
    }
    return max(0.6, limit);
  }

  /** How fast may a ride be for the bends of its line ahead? They are sharper for whoever is on their inside. */
  #bends(v) {
    const { track: t, kind } = v;
    const brake = kind.brake * 0.5;
    const far = (v.v * v.v) / (2 * brake) + 2;
    let limit = Infinity;
    for (let i = floor(v.s / t.step); i <= t.n; i++) {
      const d = max(0, i * t.step - v.s);
      if (d > far) break;
      const k = t.k[i];
      if (abs(k) > 0.01) limit = min(limit, sqrt(min(SIDEWAYS, 1.5 * kind.lateral) * max(1, 1 / abs(k) - Math.sign(k) * v.e) + 2 * brake * d));
    }
    return limit;
  }

  /**
   * How fast could one go with offset e? Also leaves the acceleration to use for it in this.acc, and in this.block the entry
   * that matters most (-1: none). Returns -1 when something alongside is in the way.
   */
  #assess(v, n, e, v0) {
    const { od, oa, ol, ob, ov, om, og, oi } = this;
    const { hl, hw, kind } = v;
    const swerve = min(v.kind.swerve * (v.sharp || v.stuck > 1.5 ? 1.5 : 1), 1.3 / max(0.2, v.v * v.v));
    const barred = this.time < v.shunTill ? v.shunned : -1;
    const free = v.ride ? clamp((v0 - v.v) / 0.25, -kind.brake * 1.5, kind.accel) : v.v <= v0 ? kind.accel * (1 - (v.v / v0) ** 4) : -min(kind.brake, (v.v - v0) / 0.5);
    const stopping = 2 * sqrt(kind.accel * kind.brake);
    const steep = steepest(v);
    const wider = sqrt(1 + v.slope * v.slope); // across the street, for standing at an angle
    let score = v0;
    let acc = free;
    let block = -1;
    this.need = 0; // sideways curve needed to get round everything in time
    for (let i = 0; i < n; i++) {
      if (od[i] + oa[i] < -hl * 0.85) continue; // behind
      const gap = od[i] - oa[i] - hl;
      const left = ol[i] - ob[i] - om[i] - hw; // at most this to pass on its right
      const right = ol[i] + ob[i] + om[i] + hw; // at least this to pass on its left
      // Once its front has got there, what counts is the part of it that is beside the other one, for it may stand at an angle.
      const here = gap <= 0.02 ? v.e + v.slope * clamp(od[i], -hl, hl) : v.e;
      const now = here <= left ? -1 : here >= right ? 1 : 0;
      const then = e <= left ? -1 : e >= right ? 1 : 0;
      if (then !== 0 && then === now) continue;
      if (gap <= 0.02) {
        if (now !== 0) return -1; // would steer into something alongside
        if (abs(ol[i] - here) >= ob[i] + hw * wider - 0.02) {
          if ((e - v.e) * (ol[i] - here) > 0 && abs(e - v.e) > 0.02) return -1;
          continue; // tight, but it goes
        }
        if (od[i] < 0) continue;
      } else if (then !== 0 && !(oi[i] === barred && then === v.shun)) {
        // Round it in time? When the front gets there it has to be beside it.
        const shift = then < 0 ? v.e - left : right - v.e;
        const slope = then * v.slope; // positive: already on its way to that side
        const front = hl * 0.9;
        const curve = (shift - slope * (gap + front)) / (gap * (gap * 0.5 + front));
        if (curve <= swerve) {
          if (slope + curve * gap <= steep) {
            this.need = max(this.need, curve);
            continue;
          }
          const turning = (steep - slope) / swerve; // m, after which it goes across as steeply as it can
          if (gap >= turning && slope * turning + (swerve * turning * turning) / 2 + steep * (gap - turning + front) >= shift) {
            this.need = swerve;
            continue;
          }
        }
      }
      const wanted = og[i] + max(0, v.v * kind.headway + (v.v * (v.v - ov[i])) / stopping);
      const a = kind.accel * (1 - (v.v / v0) ** 4 - (wanted / max(gap, 0.05)) ** 2);
      if (a < acc) acc = a;
      const u = max(0, ov[i]) + max(0, gap - og[i]) / 2.5;
      if (u < score) {
        score = u;
        block = i;
      } else if (block < 0 && a < free - 0.05) block = i;
    }
    this.acc = max(-HARDEST, acc);
    this.block = block;
    return score;
  }

  /** May a vehicle use the other half of the road to pass entry i, and whatever drives or stands close in front of that? */
  #oncoming(v, n, i, v0, reach, wish) {
    const { lane, track } = v;
    if (lane === null) return false;
    const { od, oa, ol, ob, ov, oi } = this;
    const at = min(track.n, max(0, Math.round(v.s / track.step)));
    const middle = -(track.narrow === null || track.narrow.own[at] === Infinity ? track.off[at] : track.narrow.own[at]); // of the street, seen from our line
    let end = od[i] + oa[i];
    for (let again = true; again; ) {
      again = false;
      for (let j = 0; j < n; j++) {
        const w = this.vehicles[oi[j]];
        const mine = ol[j] + ob[j] > middle + 0.2 && od[j] + oa[j] > 0;
        if (!mine) continue;
        if (w && w.gate && w.v < 2 && w.gateDist < 40 && w.lane === lane && od[j] > od[i] - 0.5) return false; // nobody jumps the queue at a crossing
        if (od[j] - oa[j] < end + 2 * v.hl + 4 && od[j] + oa[j] > end && w?.awake) {
          end = od[j] + oa[j];
          again = true;
        }
      }
    }
    if (end > reach - 3) return false; // where it ends cannot be seen
    const speed = max(1.5, 0.5 * (v.v + v0));
    const relative = max(0.8, speed - max(0, ov[i]));
    const distance = ((end + v.hl + 2.5) / relative) * speed;
    // Shortly before the end of a street nobody goes over to the other half, unless something that does not move has kept him
    // waiting: a street may be shorter than what it takes to go round that.
    const still = oi[i] >= this.capacity || this.vehicles[oi[i]].standing;
    if ((!still || max(v.stuck, v.crowd) < 5) && v.ls + distance + (lane.node.controlled ? 9 : 4) > lane.length) return false;
    if (distance > 55 || this.narrows.before(lane, v.ls, distance + 10)) return false;
    const other = lane.opposite;
    if (!other) return true;
    const scale = lane.length / other.length;
    // After some waiting those who come the other way are asked to keep to their side, if there is room for both.
    const beside = still && max(v.stuck, v.crowd) > SHARES ? wish - v.hw + min(track.roomR[at], track.narrow === null ? Infinity : track.narrow.right[at]) - 0.45 : 0;
    for (const w of other.users ?? []) {
      if (2 * w.hw < beside && !(w.passing > 0)) continue;
      const d = lane.length - w.ls * scale - v.ls;
      if (d < -w.hl - v.hl) continue;
      if (d < distance + (w.v + 0.5) * (distance / speed) + w.hl + 5) return false;
    }
    this.needs = distance;
    return true;
  }

  // --- motion --------------------------------------------------------------------------------------------------------

  /** One step of a driver: he looks, decides on a place across the street and an acceleration, and moves. */
  #drive(v) {
    const { track, lane } = v;
    const since = v.every * STEP; // he last did
    const reach = clamp(v.v * v.v * 0.4 + v.v * 2.4 + 12, 15, 46);
    const n = this.#see(v, reach);
    this.#limits(v);
    const half = this.lo; // edge of the own half of the road,
    const widest = this.loX; // and of all of it
    const astray = v.ride ? 0 : max(half - v.e, v.e - this.hi) - (v.passing > 0 ? 1e9 : 0); // m from where it belongs by now
    this.#beside(v, n);
    if (track.kind === 'turn' && track.node.controlled && !v.ride) {
      // In a crossing the others count on it that everybody keeps to his curve, unless somebody on foot or an animal stays there.
      const most = v.eager ? 1.1 + 0.3 * max(0, v.crowd - EDGES) : v.stuck > 3 ? 1.1 : 0.5;
      this.hi = min(this.hi, max(most, v.e));
      this.loX = min(this.hi, max(this.loX, min(-most, v.e)));
      this.lo = min(this.hi, max(this.lo, min(-most, v.e)));
    }
    const { lo, hi, loX } = this;
    let v0 = this.#pace(v);
    if (astray > 0.4) v0 = min(v0, 1.4);
    v0 = min(v0, this.calm);
    if (this.beside < Infinity && !v.ride) v0 = min(v0, max(0.6, this.beside * 0.7)); // let the one alongside go ahead
    const wide = lane !== null && !lane.oneway; // there is another half of the road

    // Habit; before a turn, towards its side.
    if (track.grand && v.odo > v.drift) {
      v.drift = v.odo + this.rng.range(8, 30);
      v.roam = clamp(v.roam + (v.home - v.roam) * 0.15 + this.rng.range(-v.kind.roam, v.kind.roam), 0, 1);
    }
    let bias = track.grand ? v.roam : v.bias;
    let e;
    const stop = v.stop;
    if (v.ride) {
      const left = track.length - v.s;
      if (left < COMING && this.time >= v.ride.look) {
        v.ride.look = this.time + 1;
        v.ride.coming();
      }
      const plan = left < 14 ? -v.ride.aside : track.shy[min(track.n, Math.round(v.s / track.step))];
      // On Grand Road it comes back to the planned line only by and by.
      e = clamp(lane !== null && lane.grand && left > LET_IN + 6 * abs(v.et) ? v.et + clamp(plan - v.et, -RETURN, RETURN) : plan, loX, hi);
      v.ride.wish = e;
    }
    else {
      const turn = v.route.length && v.route[0].kind === 'turn' && track.length - v.s < 26 ? v.route[0].bend : 0;
      if (turn > 0.6) bias = max(bias, 0.75);
      else if (turn < -0.6) bias = min(bias, 0.3);
      if (stop && stop.track === track && stop.s - v.s < 22) bias = 1;
      e = lo + (hi - lo) * bias;
      // In a crossing, and on the last metres before it, everybody keeps to the line he was given.
      const next = track.kind === 'turn' ? track : v.route.length && track.length - v.s < 9 ? v.route[0] : null;
      if (next !== null && this.crossings.granted(v, next)) e = clamp(next === track ? 0 : next.e0, loX, hi);
      // Where houses leave no way through the crossing from here, it waits at a place from where there is one.
      else if (next !== null && next !== track && next.walled) e = clamp(this.network.file(next, e, v.kind.size).e0, loX, hi);
    }
    let best = this.#assess(v, n, e, v0);
    let acc = this.acc;
    let block = this.block;
    let need = this.need;
    let crossing = 0;
    const consider = (wish, bonus, across) => {
      const score = this.#assess(v, n, wish, v0) + bonus;
      if (score > best) {
        best = score;
        e = wish;
        acc = this.acc;
        block = this.block;
        need = this.need;
        crossing = across;
        return true;
      }
      return false;
    };
    if (best < 0) {
      // Something alongside: stay on this offset, which always has an answer.
      best = -0.5;
      consider(v.e, 0, 0);
    }
    let round = false; // is there room beside whatever is in front?
    if (best < v0 - PASS_SPEED && block >= 0 && !(stop && stop.track === track && stop.s - v.s < 15) && !(v.ride && this.#tooLate(v, block))) {
      const { ol, ob, om, oi } = this;
      const first = block;
      round = ol[first] - ob[first] - om[first] - v.hw >= widest || ol[first] + ob[first] + om[first] + v.hw <= hi;
      const base = best;
      const spare = 0.22;
      // On Grand Road there are more ways than just past the next one.
      if (lane !== null && lane.grand && hi - (lane.oneway ? loX : lo) > 3) {
        const from = lane.oneway ? loX : lo;
        for (let k = 0; k <= WAYS; k++) {
          const wish = from + ((hi - from) * k) / WAYS;
          consider(wish, -0.1 - 0.06 * abs(wish - v.e), 0);
        }
      }
      // To the right of it, that is on its side towards the middle of the road; then to the left.
      let i = first;
      for (let tries = 0; tries < 3 && i >= 0; tries++) {
        const edge = ol[i] - ob[i] - om[i] - v.hw;
        if (edge < loX) break;
        const wish = max(loX, edge - spare);
        const across = wish < half - 0.02 && !(lane !== null && lane.oneway);
        const w = this.vehicles[oi[i]];
        // Somebody who came towards us on the wrong half and cannot get back: change sides with him.
        const strayed = v.stuck > 3 && w && w.awake && w.passing > 0 && w.v < 0.3 && cos(w.yaw - v.yaw) < -0.5;
        if (strayed) this.needs = 5;
        // In a crossing nobody leaves his side, except round somebody on foot who stays there.
        if (across && !strayed && !(lane === null ? (v.stuck > 3 || v.eager) && !w : this.#oncoming(v, n, i, v0, reach, wish))) break;
        if (consider(wish, across ? -0.35 : -0.1, across ? this.needs : 0)) {
          if (v.et > wish + 0.5) this.counters.passes++;
        } else if (this.block === i || this.block < 0) break;
        i = this.block;
        if (best > base + 2) break;
      }
      i = first;
      const slim = v.bit === 1;
      for (let tries = 0; tries < 2 && i >= 0; tries++) {
        const edge = ol[i] + ob[i] + om[i] + v.hw;
        if (edge > hi) break;
        const w = this.vehicles[oi[i]];
        if (w && w.stop && !slim) break; // it is pulling in
        consider(min(hi, edge + spare), slim ? -0.15 : -0.5, 0);
        if (this.block === i || this.block < 0) break;
        i = this.block;
      }
      // Stay with an earlier decision unless another is clearly better.
      if (v.et !== e && v.et >= loX && v.et <= hi) {
        const across = v.et < half - 0.02 && !(lane !== null && lane.oneway);
        if (!across || (v.passing > 0 && lane !== null)) consider(v.et, 0.3, across ? max(3, v.passing) : 0);
      }
    }
    v.et = e;
    if (v.ride && block >= 0 && lane !== null && lane.grand && best < v0 - PASS_SPEED) {
      const w = this.vehicles[this.oi[block]];
      if (w && w.mode === 'drive' && w.lane === lane && w.v > 0.3 && this.od[block] < HEEDED) this.#makeWay(w, v);
    }
    v.curve = v.sharp ? v.kind.swerve * 1.6 : need * 1.2;
    v.passing = crossing > 0 ? crossing : v.e < half - 0.25 && wide ? max(2, v.passing) : 0;
    v.leader = block >= 0 && this.oi[block] < this.capacity ? this.oi[block] : -1;
    v.facing = block >= 0 ? this.oi[block] : -1;
    v.side = block >= 0 ? Math.sign(e - this.ol[block]) : 0;
    if (round && v.v < 0.5) {
      const { od, oa, ol, ob, om } = this;
      const aside = ob[block] + om[block] + v.hw;
      const barred = v.facing === v.shunned && this.time < v.shunTill ? v.shun : 0;
      const left = barred > 0 || ol[block] + aside > hi ? Infinity : runUp(v, max(0, ol[block] + aside - v.e));
      const right = barred < 0 || ol[block] - aside < widest ? Infinity : runUp(v, max(0, v.e - ol[block] + aside));
      v.close = min(left, right) + 0.2 - (od[block] - oa[block] - v.hl);
    }
    let reason = block < 0 ? null : v.leader >= 0 ? this.vehicles[v.leader] : NAMES[this.bodies.kind[this.oi[block]]];
    if (AFOOT.has(reason)) {
      if (v.v < 0.7) v.crowd = min(CROWDED, v.crowd + since);
      if (v.eager && reason !== 'obstacle') acc = min(acc, (EDGING - v.v) / 0.3); // creep towards people: they make room
    } else v.crowd = max(0, v.crowd - since);
    v.eager = v.crowd > EDGES || (v.eager && v.crowd > CALMED);
    // Whoever pulls out from behind a standing vehicle steers sharply until he is past its corner, not only until the way looks free.
    if (v.stuck > 1.5 && reason instanceof Vehicle && reason.standing) v.pullsOut = v.odo + PULLS_OUT;
    v.sharp = v.eager || v.odo < v.pullsOut;

    if (v.push > 0) {
      const w = reason instanceof Vehicle ? reason : null;
      if (w !== null && w.v < 0.2) acc = max(acc, clamp((SQUEEZE - v.v) / 0.5, -2, 0.6)); // trust the exact outlines, see #free()
      v.et = v.e;
      v.curve = 0;
    }

    // Beside an animal it is not enough to stop accelerating.
    if (v.v > this.calm - 0.05) acc = min(acc, max(-1.5 * v.kind.brake, (this.calm - v.v) / 0.4 - this.calming));

    // A crossing that is not ours yet, and a stop at the kerb.
    const halt = (dist) => {
      const d = max(0.02, dist);
      const stopping = 2 * sqrt(v.kind.accel * v.kind.brake);
      const a = v.kind.accel * (1 - (v.v / v0) ** 4 - ((0.12 + (v.v * v.v) / stopping + v.v * 0.35) / d) ** 2);
      if (a < acc) {
        acc = max(-HARDEST, a);
        return true;
      }
      return false;
    };
    if (v.gate && halt(v.lineDist - v.hl - LINE) && v.v < 0.5) reason = 'junction';
    if (lane !== null && lane.narrow !== null && lane.narrow.gates.length > 0) {
      const wait = this.narrows.wait(v);
      if (wait < Infinity && halt(wait) && v.v < 0.5) reason = 'junction';
    }
    if (v.after.length > 0) {
      const short = this.crossings.short(v, reason === null);
      if (short < Infinity && halt(short) && v.v < 0.5) reason = 'junction';
    }
    if (v.yields !== null) {
      const w = v.yields;
      if (w.odoTrack > v.yieldTo || this.time > v.grace || this.byId.get(w.id) !== w) v.yields = null;
      else if (halt(0) && v.v < 0.5) reason = 'junction';
    }
    if (!v.ride && v.route.length === 0) halt(track.length - v.s - v.hl);
    if (v.ride && track.length - v.s < LET_IN && abs(e - v.ride.wish) > 0.4 && v.ride.patience > 0) {
      // First to the kerb, then to the end of the way.
      if (halt(track.length - v.s - v.ride.sooner - 2.5 - abs(v.e - v.ride.wish) / (0.8 * STEEP)) && v.v < 0.5) v.ride.patience -= since;
    }
    if (stop && stop.track === track) {
      if (halt(stop.s - v.s) && v.v < 0.04 && stop.s - v.s < 0.7) {
        if (hi - v.e < 0.45) {
          this.#halted(v);
          return;
        }
        this.#further(v); // did not get to the kerb: do not stop in the middle of the road
      } else if (stop.s < v.s - 0.5 || v.stuck > 2) this.#further(v);
    }

    v.acc = acc;
    v.astray = astray;
    v.top = v0;
    v.reason = reason;
    v.around = round;
    this.#move(v);
  }

  /** Shortly before the end of a ride: is the way round whoever is in front, and back to the kerb, longer than what is left? */
  #tooLate(v, i) {
    const left = v.track.length - v.s - v.ride.sooner;
    if (left > LET_IN) return false;
    const w = this.vehicles[this.oi[i]];
    if (w && w.awake && !w.standing && w.v > CREEP) return true; // it gets out of the way by itself
    const aside = this.ob[i] + this.om[i] + v.hw;
    const shift = min(abs(this.ol[i] - aside - v.ride.wish), abs(this.ol[i] + aside - v.ride.wish));
    return this.od[i] + this.oa[i] + v.hl + shift / (0.8 * STEEP) > left;
  }

  /** A ride that does not get on shortly before its end has arrived when it is near enough, or when somebody can step out where it is. */
  #hasArrived(v) {
    const { ride } = v;
    const left = v.track.length - v.s;
    if (left < 0.25 + ride.sooner) return true;
    if (left > SHORT || v.v > CREEP) {
      ride.held = 0;
      return false;
    }
    ride.held += STEP;
    if (ride.held < 1 || v.lane === null) return false;
    if (hypot(left, v.e) > NEAR_ENOUGH && ride.held < HELD_UP) return false;
    if (this.time < ride.tried) return false;
    ride.tried = this.time + 0.5;
    return ride.here();
  }

  /** Somebody with a passenger rings or sounds the horn behind w on Grand Road: it drifts out of the way, to the side it is on already. */
  #makeWay(w, v) {
    const { lane } = w;
    const i = min(lane.n, Math.round(w.ls / lane.step));
    const [lo, hi] = [w.hw - lane.roomR[i], lane.roomL[i] - w.hw];
    const aside = v.hw + w.hw + 0.5;
    const left = v.le + aside > hi ? false : v.le - aside < lo ? true : w.le >= v.le;
    w.roam = clamp((v.le + (left ? aside : -aside) - lo) / max(1, hi - lo), 0, 1);
    w.drift = w.odo + 12;
  }

  /** Go on for one step as was decided last. */
  #move(v) {
    v.tight = max(0, v.tight - STEP);
    if (v.back > 0) {
      this.#reverse(v);
      return;
    }
    const { astray, reason, around } = v;
    let speed = max(0, v.v + v.acc * STEP);
    if (v.ride) {
      if (this.#hasArrived(v)) {
        this.#arrive(v);
        return;
      }
      speed = min(speed, max(v.top, v.v - v.kind.brake * 1.5 * STEP)); // the plan sets the limit
    }
    const ds = 0.5 * (v.v + speed) * STEP;
    v.v = speed;
    if (ds < 1e-4) {
      v.v = 0;
      this.#still(v, reason, around, v.close);
      if (astray > 0.6 && v.stuck > 2 && v.stuck < 2.1) this.retreat(v, turning(v));
      return;
    }
    if (!this.#advance(v, ds) && !this.#wriggle(v, ds)) {
      this.counters.held++;
      if (v.push > 0) {
        v.push = 0;
        v.shut = this.time + 6;
      }
      v.v = 0;
      if (this.hit instanceof Vehicle && !this.hit.awake) v.wary = WARY;
      if (AFOOT.has(this.hit)) v.crowd = min(CROWDED, v.crowd + 2 * STEP);
      this.#still(v, this.hit, true);
      if (astray > 0.6 && v.stuck > 2 && v.stuck < 2.1) this.retreat(v, turning(v));
      return;
    }
    // Squeezing past something by the millimetre, or creeping up to it, is still being stuck.
    if (speed < CREEP) {
      this.#still(v, reason);
      return;
    }
    v.stuck = max(0, v.stuck - ds * 2.5);
    v.blockedBy = v.blocker = null;
    if (v.v > 1.2) v.tries = 0;
    if (!v.ride && !v.stop && v.kind.hailed) this.#planStop(v);
  }

  /** Slowly backwards along the way it came. */
  #reverse(v) {
    const ds = -0.6 * STEP;
    v.back += ds;
    v.v = 0;
    if ((v.s < 0.1 && !v.prev) || !(this.#advance(v, ds, 3) || this.#advance(v, ds, 2))) {
      const w = this.hit;
      v.asking += STEP;
      const behind = typeof w !== 'string' && (v.x - w.x) * sin(v.yaw) + (v.z - w.z) * cos(v.yaw) > v.hl * 0.6;
      if (behind && w.awake && w.mode === 'drive' && v.asking < 6 && cos(w.yaw - v.yaw) > 0.3) {
        // The one behind makes room, and asks the next in turn. Never the other way round, or two would ask each other.
        v.back -= ds;
        if (w.back <= 0) w.asking = 0;
        w.back = max(w.back, min(3, v.back + 0.15));
        return;
      }
      v.back = 0;
      v.stuck = 1; // try again from here
      return;
    }
    if (v.back <= 0) {
      v.back = 0;
      v.stuck = 0;
    }
  }

  /**
   * Almost touching another vehicle: turn away from it, or go straight on, rather than stand there for ever. When its tail
   * would swing into the other one either way, it is pushed aside a little while it rolls.
   */
  #wriggle(v, ds) {
    const w = this.hit;
    if (v.stuck < 0.3 && v.tight <= 0) return false;
    if (w === CLOSED) {
      // Its corner would come onto closed ground: straight on, or away from there.
      this.away = 1;
      if (this.#advance(v, ds, 2) || this.#advance(v, ds, 1)) return true;
      this.away = -1;
      if (this.#advance(v, ds, 1)) return true;
      this.hit = w;
      return false;
    }
    const { x, z } = this.bodies;
    const j = this.hitBody;
    this.away = (x[j] - v.x) * cos(v.yaw) - (z[j] - v.z) * sin(v.yaw) > 0 ? -1 : 1;
    if (typeof w === 'string') {
      // People, or something on the ground.
      if (v.v < 0.8 && (this.#advance(v, ds, 1) || this.#advance(v, ds, 2) || this.#advance(v, ds, 4))) return true;
      this.hit = w;
      return false;
    }
    if (this.#advance(v, ds, 1) || this.#advance(v, ds, 2) || (v.v < 0.8 && this.#advance(v, ds, 4))) {
      v.tight = 1;
      return true;
    }
    this.hit = w;
    return false;
  }

  #arrive(v) {
    v.v = 0;
    v.mode = 'arrived';
    v.stuck = 0;
    v.blockedBy = v.blocker = null;
    this.crossings.drop(v);
    this.bodies.vx[v.slot] = this.bodies.vz[v.slot] = 0;
  }

  /** Go back by so many metres. */
  retreat(v, far) {
    if (v.back > 0 || (v.mode !== 'drive' && v.mode !== 'ride')) return;
    v.back = far;
    v.asking = 0;
  }

  /** round: there would be room beside what is in the way; close: m that it stands too close to that for steering round it */
  #still(v, reason, round = false, close = Infinity) {
    v.stuck += STEP;
    v.idle += STEP;
    v.blocker = reason instanceof Vehicle ? reason : null;
    v.blockedBy = v.blocker === null ? reason : `vehicle:${reason.id}`;
    this.bodies.vx[v.slot] = this.bodies.vz[v.slot] = 0;
    if (v.stuck > 1.5 && this.time >= v.search) {
      v.search = this.time + 0.6;
      const w = v.blocker;
      if (w !== null ? w.standing : typeof reason === 'string' && reason !== 'junction') {
        // Too close to steer round it: back a little. If there is no room beside it, that gives people room to sort themselves out.
        const known = round && close > 0 && close < 6;
        if ((round || w === null) && v.stuck > (known ? 2.5 : round && close > 0 ? 4 : 8) + (known ? 1.5 : 3) * min(v.tries, 4)) {
          v.tries++;
          if (round && v.tries > 1) this.#otherSide(v);
          this.retreat(v, known ? max(0.8, close + 0.3) : round ? max(turning(v), v.kind.pull * 0.7) : 1.2);
        }
        if (w !== null && w.mode === 'stand' && w.track !== null && v.stuck > HONKS) w.until = min(w.until, this.time + (w.hire ? 10 : 1));
      } else this.knots.untie(v);
    }
    // Somebody stands in the crossing we wanted to use: go another way.
    if (v.blocker === null && AFOOT.has(reason) && v.stuck > 3 && !v.ride && v.track.kind === 'lane' && v.track.length - v.s < 14 && this.time > v.rerouted + 12) this.crossings.detour(v);
  }

  /** It could not get past something on one side: for a while it tries the other one, if there is room. */
  #otherSide(v) {
    const again = v.facing === v.shunned && this.time < v.shunTill;
    v.shun = again && v.side === v.shun ? 0 : v.side; // no room on the other one: both are open again
    v.shunned = v.facing;
    v.shunTill = this.time + SHUNS;
  }

  /**
   * Try to move by ds metres. False, with nothing changed and the reason in this.hit, when the place is taken.
   * how: 0 towards the wanted offset, 1 steering away from the last obstacle, 2 straight on, 3 backwards, making room to turn,
   *   4 without turning, and a little sideways, away from the last obstacle
   */
  #advance(v, ds, how = 0) {
    const old = v.track;
    const k = old.k[min(old.n - 1, floor(v.s / old.step))];
    const swerve = min(v.kind.swerve * (v.sharp || v.stuck > 0.5 ? 1.6 : 1), clamp(SIDEWAYS - v.v * v.v * abs(k), 0.5, 1.6) / max(0.2, v.v * v.v));
    const steep = max(steepest(v), abs(v.slope));
    const { settle } = v.kind;
    let along = ds / (max(0.35, 1 - k * v.e) * hypot(1, v.slope));
    let track = old;
    let [s, e, slope, x, z, yaw] = [v.s, v.e, v.slope, v.x, v.z, v.yaw];
    let shift = 0; // of the line it follows from now on
    let used = 0;
    let back = false;
    for (let tries = 0; ; tries++) {
      let bend = 0;
      if (how === 1) bend = this.away * swerve;
      else if (how === 3) {
        // Backwards in an S towards the wanted offset: straight again at the end, so that all of the way forward serves to get there.
        const off = v.e - v.et;
        const wish = abs(off) < 0.3 ? 0 : Math.sign(off) * min(STEEPER, swerve * max(0, v.back), sqrt(swerve * abs(off)));
        bend = clamp((v.slope - wish) / max(1e-6, -along), -swerve, swerve);
      } else if (how === 0 && ds > 0) {
        // Shortest way to the wanted offset with sideways curves of a comfortable sharpness.
        // A long body swings out at the corners when it steers hard, so that is kept for getting round something.
        const off = v.et - v.e;
        const gentle = min(swerve * settle, 0.19 / (v.hl * v.hl));
        const c = min(swerve, max(gentle, v.curve));
        const most = v.curve > gentle ? steepest(v) : min(0.3, (abs(off) + 0.06) / v.hl);
        const wish = abs(off) < 0.015 ? 0 : Math.sign(off) * min(most, sqrt(1.5 * c * abs(off)));
        bend = clamp((wish - v.slope) / (v.curve > gentle ? 0.4 : 0.9), -swerve, swerve);
      }
      if (how === 4) bend = -k * max(0.35, 1 - k * v.e); // the line turns, the vehicle does not
      slope = clamp(v.slope + bend * along, -steep, steep);
      e = v.e + 0.5 * (v.slope + slope) * along + (how === 4 ? this.away * 0.25 * along : 0);
      track = old;
      s = v.s + along;
      shift = used = 0;
      while (s > track.length && used < v.route.length) {
        s -= track.length;
        shift -= track.e1;
        track = v.route[used++];
        shift += track.e0;
      }
      if (s > track.length) s = track.length;
      back = s < 0 && v.prev !== null;
      if (back) {
        shift -= track.e0;
        track = v.prev;
        shift += track.e1;
        s += track.length;
      }
      e -= shift;
      s = max(0, s);
      if (track !== old) {
        // The heading goes on as it was, however differently the two lines bend where they meet.
        const [a, b] = back ? [0, track.n] : [old.n, 0];
        const heading = atan(slope / max(0.35, 1 - old.k[a] * (e + shift))) + wrap(old.yaw[a] - track.yaw[b]);
        slope = clamp(tan(heading) * max(0.35, 1 - track.k[b] * e), -STEEPER, STEEPER);
      }
      const i = min(track.n - 1, floor(s / track.step));
      const t = s / track.step - i;
      const yawT = track.yaw[i] + (track.yaw[i + 1] - track.yaw[i]) * t;
      const kT = track.k[i] + (track.k[i + 1] - track.k[i]) * t;
      x = track.x[i] + (track.x[i + 1] - track.x[i]) * t + cos(yawT) * e;
      z = track.z[i] + (track.z[i + 1] - track.z[i]) * t - sin(yawT) * e;
      yaw = yawT + atan(slope / max(0.35, 1 - kT * e));
      // Where the line bends, somebody beside it has further to go, or less far, than it seemed from where he was.
      const far = hypot(x - v.x, z - v.z);
      if (tries === 3 || abs(far - abs(ds)) <= 0.02 * abs(ds) + 1e-5) break;
      along *= clamp(abs(ds) / max(1e-9, far), 0.3, 1.5);
    }
    if (!this.#free(v, x, z, yaw, track)) return false;

    const turned = wrap(yaw - v.yaw);
    const moved = hypot(x - v.x, z - v.z);
    const curve = moved > 1e-3 ? clamp(turned / moved, -0.6, 0.6) : 0;
    v.steer += (-atan(v.kind.wheelbase * curve) - v.steer) * (1 - exp(-STEP * 7));
    if (v.kind.leans) v.lean += (clamp(-atan((v.v * v.v * curve) / 9.81), -0.4, 0.4) - v.lean) * (1 - exp(-STEP * 6));
    v.x = x;
    v.z = z;
    v.yaw = v.yaw + turned;
    v.s = s;
    v.e = e;
    v.et -= shift;
    v.slope = slope;
    v.odo += moved;
    if (moved > 0.01) v.idle = 0;
    v.odoTrack += along;
    if (v.push > 0) v.push = max(0, v.push - moved);
    if (v.wary > 0 && ds > 0) v.wary = max(0, v.wary - moved);
    if (v.passing > 0) v.passing = max(0.1, v.passing - moved);
    if (back) {
      v.route.unshift(v.track);
      v.track = track;
      v.prev = null;
    } else if (used) {
      v.prev = used > 1 ? v.route[used - 2] : v.track;
      v.track = track;
      v.route.splice(0, used);
    }
    this.#body(v);
    return true;
  }

  /** The rule behind everything: is the ground under this pose free and open to vehicles? */
  #free(v, x, z, yaw, track) {
    const { bodies: b } = this;
    const sn = sin(yaw);
    const cs = cos(yaw);
    const { hl, hw } = v;
    const count = b.gather(x, z, hl + 4.2);
    for (let q = 0; q < count; q++) {
      const j = b.found[q];
      if (j === v.slot) continue;
      const kind = b.kind[j];
      const room = kind === PLAYER ? 0.22 : kind === PERSON || (kind === OBSTACLE && b.berth[j] > 0.5) ? 0.12 : v.stuck > 1.5 ? 0.008 : 0.035;
      const after = b.separation(j, x, z, sn, cs, hl, hw);
      if (after >= room) continue;
      // Closer than usual already? Moving apart is always allowed, and squeezing past, slowly.
      const before = b.separation(j, v.x, v.z, sin(v.yaw), cos(v.yaw), hl, hw);
      if (kind === PERSON) {
        // Whoever has come up to its side on foot is not pushed by its going on straight ahead.
        const beside = (b.x[j] - x) * sn + (b.z[j] - z) * cs < hl;
        if (after >= before - (beside ? 2e-4 : 1e-9) || (beside && after >= 0.02 && v.v < 0.6)) continue;
      } else if (after > 0 && (after >= before - 1e-9 || (kind === VEHICLE && after >= 0.008 && before < room && v.v < 1.2))) continue;
      this.hit = kind === VEHICLE ? this.vehicles[j] : NAMES[kind];
      this.hitBody = j;
      return false;
    }
    // The planner of a ride has made sure that the body itself stays out of it, but not more than that.
    const wide = v.ride ? v.spec.width / 2 : hw + 0.02;
    if ((track.zone || v.ride) && this.nogo.near(x, z, hl + 1) && this.nogo.touches(x, z, sn, cs, v.ride ? hl : hl + 0.02, wide) !== null) {
      this.hit = CLOSED;
      return false;
    }
    if (this.walls !== null && (track.walled || v.ride)) {
      const deep = this.walls.depth(x, z, sn, cs, hl, wide);
      if (deep > 0 && deep > this.walls.depth(v.x, v.z, sin(v.yaw), cos(v.yaw), hl, wide) + 1e-6) {
        this.hit = CLOSED;
        return false;
      }
    }
    return true;
  }

  // --- stopping for passengers ---------------------------------------------------------------------------------------

  #planStop(v) {
    const lane = v.track;
    if (lane.kind !== 'lane') return;
    // Where Grand Road is closed ahead, most set their passengers down, who go on on foot, or wait there for others.
    if (lane.node.turning && v.terminus !== lane && lane.length - v.s < TERMINUS) {
      v.terminus = lane;
      if (this.rng.chance(SETS_DOWN)) v.nextStop = v.odo + this.rng.range(0, max(0, lane.length - v.s - 30));
    }
    if (v.odo < v.nextStop || lane.narrow !== null) return;
    const s = v.s + (v.v * v.v) / 1.6 + 9;
    if (s < 14 || !this.kerbFree(v, lane, s, true)) return;
    v.nextStop = v.odo + this.rng.range(220, 900);
    v.stop = new Stop(lane, s, v.terminus === lane ? this.rng.range(20, 60) : this.rng.range(6, lane.grand ? 26 : 20), false);
    this.counters.stops++;
  }

  /**
   * Can this vehicle stand at the kerb here without closing the street? beside: beside parked ones will do as well, where the
   * street is wide.
   */
  kerbFree(v, lane, s, beside = false) {
    if (lane.kind !== 'lane' || s > lane.length - 13 || s < 6 || lane.seg.bridge) return false;
    const [x, z] = [lane.x[min(lane.n, Math.round(s / lane.step))], lane.z[min(lane.n, Math.round(s / lane.step))]];
    for (const u of this.live) if (u.ride && u !== v && hypot(u.ride.plan.end.x - x, u.ride.plan.end.z - z) < 9) return false;
    if (lane.seg.width < (lane.oneway ? 4.8 : 5.6)) return false;
    const a = floor(max(0, s - v.hl - 9) / lane.step); // the way to the kerb must be free as well
    const b = min(lane.n, ceil((s + v.hl + 5) / lane.step));
    const edge = lane.seg.width / 2;
    for (let i = a; i <= b; i++) {
      if (lane.roomL[i] >= edge - lane.off[i] - 0.4) continue;
      // Parked vehicles, or a wall.
      if (!beside || lane.roomL[i] + (lane.oneway ? lane.roomR[i] : lane.off[i]) < 2 * v.hw + PASSABLE) return false;
    }
    for (const u of lane.users) if (u !== v && (u.standing || u.stop) && abs((u.stop?.s ?? u.ls) - s) < u.hl + v.hl + 7) return false;
    return true;
  }

  /** It did not get to the kerb where it was going to stop, so it drives on. Only whoever was hailed tries again a little further on. */
  #further(v) {
    const { stop } = v;
    v.stop = null;
    if (!stop.hail || stop.tries >= 6) return;
    for (let s = v.s + (v.v * v.v) / 2.2 + 4; s < v.s + 40; s += 2) {
      if (!this.kerbFree(v, stop.track, s, true)) continue;
      stop.s = s;
      stop.tries++;
      v.stop = stop;
      return;
    }
  }

  #halted(v) {
    v.v = 0;
    v.stuck = 0;
    v.blockedBy = v.blocker = null;
    v.mode = 'stand';
    v.until = this.time + v.stop.left;
    v.hire = v.stop.hail; // open to the player only when hailed; the others are busy with passengers of their own
    v.stop = null;
    this.crossings.drop(v);
    this.bodies.vx[v.slot] = this.bodies.vz[v.slot] = 0;
  }

  /** Standing at the kerb: drive on when the time is up and the road behind is clear. */
  #rest(v) {
    v.v = 0;
    if (v.mode !== 'stand' || this.time < v.until || !v.track) return;
    if (this.time < v.until + 8) for (const u of v.track.users ?? []) {
      if (u === v || u.standing || u.v < 0.4) continue;
      const d = v.ls - u.ls;
      if (d > -v.hl && d < u.v * 2.2 + u.hl + v.hl + 1) return;
    }
    v.mode = 'drive';
    v.hire = v.served = false;
    v.until = Infinity;
    v.nextStop = v.odo + this.rng.range(250, 900) * (v.track.grand ? OFTEN : 1);
  }

  // --- population ----------------------------------------------------------------------------------------------------

  /** Lanes that come within r of a place, and some more, in the order of the network. */
  lanesAround(x, z, r) {
    const { laneCells, network } = this;
    const found = new Set();
    for (let cx = floor((x - r) / LANE_CELL); cx <= floor((x + r) / LANE_CELL); cx++) {
      for (let cz = floor((z - r) / LANE_CELL); cz <= floor((z + r) / LANE_CELL); cz++) for (const i of laneCells.get(cx * 4096 + cz) ?? []) found.add(i);
    }
    return [...found].sort((a, b) => a - b).map((i) => network.lanes[i]);
  }

  /** Streets around the player with the share of traffic each should carry. */
  #streets() {
    const { player } = this;
    if (hypot(player.x - this.lanesAt[0], player.z - this.lanesAt[1]) < 20) return;
    this.lanesAt = [player.x, player.z];
    this.nearLanes.length = 0;
    this.nearWeight = 0;
    const lanes = this.lanesAround(player.x, player.z, this.radius);
    for (const grand of [true, false]) {
      for (const lane of lanes) {
        if (lane.grand !== grand || lane.length < 10) continue;
        let near = 0; // m of it
        for (let i = 4; i < lane.n; i += 8) if (hypot(lane.x[i] - player.x, lane.z[i] - player.z) < this.radius) near += 8 * lane.step;
        if (near === 0) continue;
        this.nearWeight += grand ? (near * lane.seg.width * (lane.oneway ? 1 : 0.5)) / PER_VEHICLE_GRAND : (near / PER_VEHICLE[min(3, lane.rank)]) * (lane.oneway ? 1.4 : 1);
        this.nearLanes.push([lane, this.nearWeight]);
      }
      if (grand) this.grandWeight = this.nearWeight;
    }
  }

  /** How many vehicles should be moving: on Grand Road, and elsewhere. */
  #target() {
    const most = this.maxMoving - 6;
    const grand = min(GRAND_SHARE * most, this.grandWeight * this.density);
    return [Math.round(grand), Math.round(min(most - grand, ELSEWHERE, (this.nearWeight - this.grandWeight) * this.density))];
  }

  #fill() {
    this.filled = true;
    this.#streets();
    this.#listSpots();
    this.looks = Infinity;
    this.#parkSome(Infinity);
    const [grand, others] = this.#target();
    for (let tries = 0; tries < grand * 12 && this.live.length < grand; tries++) this.#spawn(true, true);
    for (let tries = 0; tries < others * 12 && this.live.length < grand + others; tries++) this.#spawn(true, false);
  }

  /** first: for the first picture. grand: on Grand Road, or, if false, elsewhere */
  #spawn(first, grand = null) {
    const { rng, player } = this;
    if (!this.nearLanes.length) return null;
    const pick = grand === null ? rng.float() * this.nearWeight : grand ? rng.float() * this.grandWeight : rng.range(this.grandWeight, this.nearWeight);
    let [a, b] = [0, this.nearLanes.length - 1];
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.nearLanes[m][1] > pick) b = m;
      else a = m + 1;
    }
    const lane = this.nearLanes[a][0];
    if (!first) for (const u of lane.users) if (u.wait > LATE) return null;
    const mix = movingMix(lane);
    const one = (s, apart) => {
      if (!(s > 3.5 && s < lane.length - 3.5)) return null;
      const i = Math.round(s / lane.step);
      const d = hypot(lane.x[i] - player.x, lane.z[i] - player.z);
      if (d > this.radius || (first ? d < 9 : d < 45 || (d < FAR_OFF && this.sight.visible(player, lane.x[i], lane.z[i])))) return null;
      return this.place(rng.weighted(mix.map(([t, w]) => [t, lane.allow & (1 << CLASS_OF[t]) ? w : 0])), lane, s, { apart });
    };
    const s = rng.range(3.5, lane.length - 3.5);
    const v = one(s, first ? 1.2 : 3);
    if (!v) return null;
    if (lane.rank >= 3 && rng.chance(TOGETHER)) {
      for (let k = rng.int(1, 3); k > 0; k--) {
        const u = one(s + rng.range(-11, 11), 0.6);
        if (!u) continue;
        u.cruise = min(u.cruise * 1.15, v.cruise * rng.range(0.95, 1.05));
        u.stroll = min(u.kind.stroll1, v.stroll * rng.range(0.95, 1.05));
        u.v = 0.7 * min(lane.grand ? u.stroll : u.cruise, lane.cap);
      }
    }
    v.v = 0.7 * min(lane.grand ? v.stroll : v.cruise, lane.cap);
    return v;
  }

  /**
   * Bring a vehicle into being, standing on a lane.
   * @param {string} type @param {import('./network.js').Track} lane @param {number} s place along it
   * @param {{apart?: number, file?: number | null}} [o] free road wanted ahead and behind; place across the own half of the
   *   road from 0 (middle) to 1 (kerb) instead of the habit of the driver
   * @returns {Vehicle | null} null when there is no room for it, or it may not be there
   */
  place(type, lane, s, { apart = 0.5, file = null } = {}) {
    if (!(lane.allow & ~lane.shut & (1 << CLASS_OF[type]))) return null;
    if (!(s >= KINDS[type].hl && s <= lane.length - KINDS[type].hl)) return null; // all of it on this street
    let slot = 0;
    while (slot < this.maxMoving && this.vehicles[slot]) slot++;
    if (slot >= this.maxMoving) return null;
    const { rng } = this;
    const v = new Vehicle(`t${this.counters.spawned}`, type, slot, rng.fork(`vehicle ${this.counters.spawned}`));
    const i = Math.round(s / lane.step);
    v.track = lane;
    v.s = i * lane.step;
    this.#limits(v);
    v.e = v.et = this.lo + (this.hi - this.lo) * (file ?? v.bias);
    v.yaw = lane.yaw[i];
    v.x = lane.x[i] + cos(v.yaw) * v.e;
    v.z = lane.z[i] - sin(v.yaw) * v.e;
    const count = this.bodies.gather(v.x, v.z, 16);
    for (let q = 0; q < count; q++) {
      const j = this.bodies.found[q];
      const near = this.bodies.kind[j] === VEHICLE && !this.vehicles[j].awake ? 0.05 : apart;
      if (this.bodies.separation(j, v.x, v.z, sin(v.yaw), cos(v.yaw), v.hl + near, v.hw) < 0.05) return null;
    }
    if (lane.zone && this.nogo.touches(v.x, v.z, sin(v.yaw), cos(v.yaw), v.hl + 0.1, v.hw + 0.1) !== null) return null;
    if (lane.walled && this.walls.depth(v.x, v.z, sin(v.yaw), cos(v.yaw), v.hl + 0.1, v.hw + 0.05) > 0) return null;
    v.odo = rng.range(0, 50);
    v.nextStop = v.odo + rng.range(60, 700) * (lane.grand ? OFTEN : 1);
    v.crew = 1;
    v.spec.seats.forEach((seat, k) => {
      if (k > 0 && rng.chance(v.kind.riders)) v.crew |= 1 << k;
    });
    this.counters.spawned++;
    this.#enter(v);
    return v;
  }

  #enter(v) {
    this.vehicles[v.slot] = v;
    this.byId.set(v.id, v);
    this.live.push(v);
    v.awake = true;
    if (this.groundAt !== null) this.#ground(v);
    v.publish(true);
    this.#body(v);
    this.bodies.insert(v.slot);
    if (v.track) {
      if (v.track.users.length === 0) this.touched.push(v.track);
      v.track.users.push(v);
      v.lane = v.track;
      v.ls = v.s;
      v.le = v.e;
    }
  }

  remove(v) {
    this.crossings.drop(v);
    this.vehicles[v.slot] = null;
    this.bodies.kind[v.slot] = EMPTY;
    this.byId.delete(v.id);
    const i = this.live.indexOf(v);
    if (i >= 0) this.live.splice(i, 1);
    if (v.lane?.users) {
      const k = v.lane.users.indexOf(v);
      if (k >= 0) v.lane.users.splice(k, 1);
    }
    if (v.spot) {
      v.spot.vehicle = null;
      v.spot.away = false;
    }
    if (v.gap) for (const spot of v.gap) spot.away = false;
    this.counters.recycled++;
  }

  /** Something solid has turned up that will not go away, body i. Whoever stands in it goes, and nobody has to wait to see whether it moves. */
  stays(i) {
    for (const v of this.live.slice()) if (!v.ridden && this.bodies.separation(i, v.x, v.z, sin(v.yaw), cos(v.yaw), v.hl, v.hw) < 0) this.remove(v);
    this.narrows.stays(i);
  }

  #population() {
    const { player } = this;
    this.#streets();
    this.#roadside();
    for (let i = this.live.length - 1; i >= 0; i--) {
      const v = this.live[i];
      const d = hypot(v.x - player.x, v.z - player.z);
      v.every = d < NEARBY ? 1 : d < FAR_AWAY ? 2 : 4;
      const barred = v.idle > 12 && v.track !== null && (v.track.shut & v.bit) !== 0; // it does not get through here, nor can it turn round
      if (d < (barred ? 20 : 70) || v.ridden || v.mode === 'held' || v.mode === 'ride' || v.mode === 'arrived') continue;
      const lost = barred || v.idle > 25 || !v.track || (v.track.kind === 'lane' && v.route.length === 0 && v.track.length - v.s < 3);
      // Out there nobody sees them go, as nobody sees them come beyond FAR_OFF.
      if (d > this.radius + 25 || (lost && (d > FAR_OFF || !this.sight.visible(player, v.x, v.z)))) this.remove(v);
    }
    let moving = 0;
    let along = 0; // on Grand Road
    let [late, lateAlong] = [0, 0];
    for (const v of this.live) {
      if (v.slot >= this.maxMoving) continue;
      moving++;
      const waits = v.mode === 'drive' && (v.wait > LATE || v.idle > LATE);
      if (v.lane !== null && v.lane.grand) {
        along++;
        if (waits) lateAlong++;
      } else if (waits) late++;
    }
    let [grand, others] = this.#target();
    grand = max(0, grand - FEWER * lateAlong);
    others = max(0, others - FEWER * late);
    const wanted = grand + others;
    if (moving < wanted) this.#spawn(false, along < grand - 1);
    if (moving < wanted * 0.8) this.#spawn(false, false);
    if (moving >= wanted && along < grand * 0.9 && this.time > this.swapped + 0.3) {
      // Too many in the lanes instead: one more there, and somebody nobody sees leaves these.
      this.swapped = this.time;
      if (this.#spawn(false, true) !== null) {
        for (const v of this.live) {
          if (v.mode !== 'drive' || (v.lane !== null && v.lane.grand) || hypot(v.x - player.x, v.z - player.z) < 70 || this.sight.visible(player, v.x, v.z)) continue;
          this.remove(v);
          break;
        }
      }
    }
  }

  // --- vehicles at the kerb ------------------------------------------------------------------------------------------

  /** Keep the vehicles at the kerb around the player, as many as there may be. */
  #roadside() {
    const { player, footing, waiting } = this;
    const version = footing ? footing.world.version : 0;
    const moved = hypot(player.x - this.spotsAt[0], player.z - this.spotsAt[1]) > 12;
    if (moved || (version !== this.known && this.time > this.listed + 0.4)) this.#listSpots();
    this.looks = PARK_LOOKS;
    if (waiting.length) this.#parkSome(PARK_MOST);
    // Solids may have come since in places that were free.
    if (footing) for (let k = 0; k < PARK_LOOKS && this.looks > 0; k++) {
      this.checked = this.checked + 1 < this.capacity ? max(this.checked + 1, this.maxMoving) : this.maxMoving;
      const v = this.vehicles[this.checked];
      if (v && !v.awake && this.#roomFor(v.spot) === TAKEN) this.#clearSpot(v);
    }
  }

  /** The places near the player that are to be filled; vehicles that are too far off are cleared away. */
  #listSpots() {
    const { player, waiting, cells } = this;
    this.spotsAt = [player.x, player.z];
    this.known = this.footing ? this.footing.world.version : 0;
    this.listed = this.time;
    const list = [];
    const [px, pz] = [floor(player.x / PARK_CELL), floor(player.z / PARK_CELL)];
    const n = ceil(PARK_REACH / PARK_CELL);
    for (let cx = px - n; cx <= px + n; cx++) {
      for (let cz = pz - n; cz <= pz + n; cz++) {
        for (const spot of cells.get(parkCell(cx, cz)) ?? []) {
          if (spot.away || spot.room === TAKEN) continue;
          spot.dist = hypot(spot.x - player.x, spot.z - player.z);
          if (spot.dist < spot.reach) list.push(spot);
        }
      }
    }
    list.sort((a, b) => a.dist - b.dist || a.index - b.index);
    this.parkEdge = list.length > this.maxParked ? list[this.maxParked].dist : Infinity;
    if (list.length > this.maxParked) list.length = this.maxParked;
    for (let i = this.maxMoving; i < this.capacity; i++) {
      const v = this.vehicles[i];
      if (v && !v.awake && hypot(v.x - player.x, v.z - player.z) > min(v.spot.reach, this.parkEdge) + PARK_SLACK) this.#clearSpot(v);
    }
    waiting.length = 0;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].vehicle === null) waiting.push(list[i]);
  }

  /** All places at the kerb within r of a point. */
  *spotsNear(x, z, r) {
    for (let cx = floor((x - r) / PARK_CELL); cx <= floor((x + r) / PARK_CELL); cx++) {
      for (let cz = floor((z - r) / PARK_CELL); cz <= floor((z + r) / PARK_CELL); cz++) {
        for (const spot of this.cells.get(parkCell(cx, cz)) ?? []) if (hypot(spot.x - x, spot.z - z) < r) yield spot;
      }
    }
  }

  /** Everybody who waits for passengers near a place. */
  waitingNear(x, z, r) {
    const { bodies: b } = this;
    const found = [];
    for (let q = 0, n = b.gather(x, z, r); q < n; q++) {
      const v = b.found[q] < this.capacity ? this.vehicles[b.found[q]] : null;
      if (v && v.mode === 'stand' && !v.ridden && v.way === null) found.push(v);
    }
    return found;
  }

  /** Have somebody who waits for passengers at the kerb drive on. False if he cannot. */
  sendOff(v) {
    if (v.mode !== 'stand' || v.ridden || v.way !== null) return false;
    if (!v.track) { // he has been there all the time
      const place = this.network.locate(v.x, v.z, v.yaw);
      if (place === null || !(place.lane.allow & v.bit)) return false;
      this.wake(v);
      const { lane, s, e } = place;
      Object.assign(v, { track: lane, s, e, et: e, slope: clamp(tan(v.yaw - lane.yaw[min(lane.n, Math.round(s / lane.step))]), -0.4, 0.4) });
    }
    v.hire = false;
    v.until = min(v.until, this.time);
    return true;
  }

  /** Have nobody parked here from now on. False if that could be seen from where the player is. */
  keepEmpty(spot) {
    const { player } = this;
    const v = spot.vehicle;
    if (v !== null) {
      if (v.awake || (hypot(v.x - player.x, v.z - player.z) < PARK_UNSEEN && this.sight.visible(player, v.x, v.z))) return false;
      this.#clearSpot(v);
    }
    spot.away = true;
    return true;
  }

  /** Is there room at a place for the vehicle that is meant to stand there? What was found out stays, unless solids came. */
  #roomFor(spot) {
    const { footing } = this;
    if (footing === null || spot.room === TAKEN) return spot.room;
    const { version } = footing.world;
    if (spot.room === FREE && (spot.since === version || !footing.changed(spot, spot.since))) return FREE;
    this.looks--;
    const room = footing.look(spot, SPECS[spot.type]);
    if (room === UNKNOWN) return spot.room; // free as far as is known: its tile has gone again
    if (room === TAKEN) this.counters.crowdedOut++;
    spot.room = room;
    spot.since = version;
    return room;
  }

  /** Does anybody stand where this vehicle would be? */
  #occupied(spot) {
    const { bodies: b } = this;
    const { length, width } = SPECS[spot.type];
    const count = b.gather(spot.x, spot.z, length / 2 + 4);
    for (let q = 0; q < count; q++) {
      const j = b.found[q];
      if (b.kind[j] === VEHICLE && !this.vehicles[j].awake) continue;
      if (b.separation(j, spot.x, spot.z, sin(spot.yaw), cos(spot.yaw), length / 2, width / 2) < (b.kind[j] === PLAYER ? PARK_CLEAR : 0.1)) return true;
    }
    return false;
  }

  /**
   * Fill some of the places, nearest first; none that can be seen, except for the first picture, far away, and where the
   * ground itself has just arrived.
   */
  #parkSome(most) {
    const { waiting, player } = this;
    const unseen = min(PARK_UNSEEN, this.parkEdge * 0.85);
    let slot = this.maxMoving;
    for (let done = 0; done < most && this.looks > 0 && waiting.length; ) {
      const spot = waiting.pop();
      if (spot.vehicle !== null || spot.away) continue;
      const room = this.#roomFor(spot);
      if (room !== FREE) {
        if (room === UNKNOWN) spot.late = true; // comes back with the next list
        continue;
      }
      if (most !== Infinity && !spot.late && hypot(spot.x - player.x, spot.z - player.z) < unseen && this.sight.visible(player, spot.x, spot.z)) continue;
      if (this.#occupied(spot)) continue;
      while (slot < this.capacity && this.vehicles[slot]) slot++;
      if (slot >= this.capacity) {
        // One that is too far off to be on the list has to go first.
        let far = this.parkEdge;
        for (let i = this.maxMoving; i < this.capacity; i++) {
          const v = this.vehicles[i];
          const d = v.awake ? 0 : hypot(v.x - player.x, v.z - player.z);
          if (d >= far) [far, slot] = [d, i];
        }
        if (slot >= this.capacity) return;
        this.#clearSpot(this.vehicles[slot]);
      }
      this.#park(spot, slot);
      spot.late = false;
      done++;
    }
  }

  #park(spot, slot) {
    const v = new Vehicle(`p${spot.index}`, spot.type, slot, new Rng(spot.look, spot.index));
    Object.assign(v, { x: spot.x, z: spot.z, yaw: spot.yaw, lean: spot.lean, steer: spot.steer, tint: spot.tint, look: spot.look, spot, way: spot.way ?? null });
    v.mode = spot.hire ? 'stand' : 'parked';
    v.hire = spot.hire;
    v.crew = spot.hire ? 1 : 0;
    v.hw = v.spec.width / 2 + 0.02;
    if (this.groundAt !== null) this.#ground(v);
    v.publish(true);
    spot.vehicle = v;
    this.vehicles[slot] = v;
    this.byId.set(v.id, v);
    this.#body(v);
    this.bodies.insert(slot);
  }

  #clearSpot(v) {
    v.spot.vehicle = null;
    this.vehicles[v.slot] = null;
    this.bodies.kind[v.slot] = EMPTY;
    this.byId.delete(v.id);
  }

  // --- for the ride host ---------------------------------------------------------------------------------------------

  /** A vehicle that stood still joins those that can move. */
  wake(v) {
    if (v.awake) return;
    v.awake = true;
    this.live.push(v);
    if (v.spot) {
      v.spot.away = true; // its place stays empty until the vehicle is gone
      v.spot.vehicle = null;
    }
    v.hw = v.kind.hw;
    v.publish(true);
  }

  /** Free road ahead of a standing vehicle, along its heading. */
  roomAhead(v, most = 12) {
    const b = this.bodies;
    const [sn, cs] = [sin(v.yaw), cos(v.yaw)];
    let room = most;
    const count = b.gather(v.x + sn * most * 0.5, v.z + cs * most * 0.5, most * 0.5 + v.hl + 3);
    for (let q = 0; q < count; q++) {
      const j = b.found[q];
      if (j === v.slot || (b.kind[j] !== VEHICLE && b.kind[j] !== OBSTACLE)) continue;
      const dx = b.x[j] - v.x;
      const dz = b.z[j] - v.z;
      const f = dx * sn + dz * cs;
      const l = abs(dx * cs - dz * sn);
      const c = abs(b.sin[j] * sn + b.cos[j] * cs);
      const s = sqrt(max(0, 1 - c * c));
      if (f > 0 && l < b.hw[j] * c + b.hl[j] * s + v.hw + 0.1) room = min(room, f - b.hl[j] * c - b.hw[j] * s - v.hl);
    }
    return room;
  }
}
