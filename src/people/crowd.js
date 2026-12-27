// The people in the streets around the player: who they are, where they go, and how they get past each other.
//
//   const crowd = new Crowd({ nav, world, zones, landmarks, vehicles, canSee, seed: 1, density: 1 });
//   every frame:  crowd.update(dt, { x, z, y, lookX, lookZ, state });
//
// OUTPUT: slots 0 .. crowd.count - 1 of these typed arrays; skip those whose `active` is 0.
//   x y z yaw       feet, metres; yaw 0 faces +z and grows turning left     scale     size of the figure
//   vx vz speed     metres per second                                       fade      0..1, below 1 while coming or going
//   character look  index into CHARACTERS; seed for paletteOf()             lod       0 .. 3, see LODS
//   actors.rowA rowB mix   rows of the clip library to blend, see clips.js
// Slots 0 .. crowd.used - 1 are people. Behind them come figures of the same kind that show what people hold or have beside
// them (belongings.js); whoever draws need not make a difference.
//
// HOW PEOPLE MOVE. Everybody belongs to a group, and a group follows the walking network with a sideways offset that suits
// the street (places.js). Several times a second each person looks for the best way on, following Moussaid, Helbing and
// Theraulaz (PNAS 2011): of a fan of directions the one that leads closest to the goal before something is in the way, and
// no faster than leaves time to stop. A body only moves forwards, the way it faces, and its walk is driven by the distance it
// really covers; so feet do not slide. Whatever the plan was, a step that would bring a body closer than touching to
// another person, the player, a vehicle or a wall is not taken.
//
// VEHICLES. The ground before a vehicle that drives, or waits to drive on, is its way: nobody stops there, whoever stays there
// goes, and whoever finds himself there leaves it to the nearer side at once instead of waiting for it to pass; else the two
// would wait for each other. Before one that stands, people simply cross. Nobody stays on a carriageway.
//
// HOW MANY. places.js says how many people belong where, plan.js how many of them can be simulated, and here they come and go:
// round corners and behind walls, or slowly and far away where a crowd is. People further off are moved in every second or
// fourth step only, that much further each time.

import { pointInPolygon } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { WORLD } from '../shared/world_config.js';
import { ACT, ACTS, Actors } from './actors.js';
import { Belongings } from './belongings.js';
import { CAST, CHARACTERS, paletteOf } from './cast.js';
import { ClipLibrary } from './clips.js';
import { Clothes } from './clothes.js';
import { Doorsteps, HOME } from './doorsteps.js';
import { COMPANY, PAUSE, casting, compose, paceOf } from './company.js';
import { CORNERS, Detour } from './detour.js';
import { Fronts, SEAT } from './fronts.js';
import { CELL, Grid, SIDE } from './grid.js';
import { angleDelta, clamp, span } from './mathx.js';
import { BLOCK, FRONT, KIND, Places, SEAWARD, isGrandRoad } from './places.js';
import { Plan } from './plan.js';
import { HOLD } from './poses.js';
import { Queue } from './queue.js';
import { GateFlow } from './gate_flow.js';
import { PurposePlanner } from './purpose.js';
import { playerIntentConflict, intendedVelocity } from './player_intent.js';
import { BUILT, MOVING, Walls } from './walls.js';
import { MAT, WARES } from './wares.js';

const TAU = 2 * Math.PI;
const PLAYER_RADIUS = WORLD.player.radius;
const RADIUS = { child: 0.18, small_child: 0.16 };
const ADULT = 0.22;
const SEATED = 0.34; // somebody who sits on the ground behind goods
const WIDEST = SEATED;

const BOX_CELL = 6;
const BOX_SIDE = 64;
const HORIZON = 5; // metres that people look ahead
const COMFORT = 0.13; // room left between bodies when there is a choice
const REACTION = 0.55; // seconds
const TICK = 0.11;
const LEDGE_STEP = 0.72; // metres between two who sit on the same ledge
const THINGS = 420; // most telephones, offerings, suitcases, mats with goods ... at once

const FAR = 170;
/**
 * Sellers in the shops of the houses are there within KEEPS metres of the player, in the order in which the shops are found, that is
 * the nearest first. Behind their counters they are in the shade and half hidden: from DIM metres on nobody sees them come.
 */
const KEEPS = 45;
const DIM = 28;
const SOLID = 9; // people this close to the player are in the collision world
/**
 * Everybody closer than NEAR metres is moved in every step; whoever walks up to MIDDLE metres as well, up to REMOTE metres in every
 * second one and beyond in every fourth. Whoever stays somewhere: every second step up to STILL metres, then every fourth. Measured
 * along x plus along z. What somebody walks in the steps left out is less than a pixel, at 60 steps per second and a picture of
 * 1280 x 720.
 */
const NEAR = 12;
const STILL = 30;
const MIDDLE = 36;
const REMOTE = 80;
const SOFT = 48; // from here on somebody may come or go in the picture, slowly, if there is a crowd to do it in
const DENSE = 7; // people per square of the plan that make a crowd
const WAY = 1.25; // metres on both sides of the walking lines over open ground where nobody stays, so that one gets through

/** The way of a vehicle: metres before its front, more by so many seconds of its speed, and to both sides of it for the middle of a body. */
const AHEAD = 4.2;
const SOONER = 1.2;
const ASIDE = 0.62;
/** Standing vehicles closer than this are gone round by one of their corners, at this distance; and how much longer that way may get before he changes his mind. */
const ROUND = 2.6;
const CORNER = 0.22;
const KEEP = 0.6; // further away for those who have it on their right, so that those who come the other way get past them
const LOYAL = 0.8;
/** Whoever would pass one this much closer than there is need looks whether the wall beside it leaves him a gap. */
const GAP = 1.4;
/** Room between a body and a vehicle it squeezes past. */
const BESIDE_IT = 0.14;
/** Whoever leaves it goes a little further, and tries these places, metres further on along it than where he is. */
const CLEAR = 0.16;
const TRIES = [0, 0.9, -0.9, 1.9, 3.1, 4.4];
/**
 * Seconds after which somebody who stays there notices; after which somebody who gets nowhere goes there all the same, or, beside
 * a vehicle, back again; and for which nobody crosses who has just made way.
 */
const NOTICES = 0.25;
const TIRED = 1.5;
const WARNED = 3;
/**
 * A player on foot who wants to get on and is slower than HELD metres per second is held up. Whoever stands there and is touched by
 * him, within TOUCH metres, lets him by after ASKED seconds: one step off his line, or that much further on. LETS_BY:
 * metres left between them there; more than the 0.14 by which one may stop short of a place.
 */
const HELD = 0.3;
const TOUCH = 0.05;
const ASKED = 0.5;
const LETS_BY = 0.22;
const ONWARD = [0, 0.5, 1];
/** Vehicles slower than this stand, as far as people who want to cross are concerned; metres per second. */
const STANDS = 0.6;
/** Seconds that somebody waits for vehicles before he crosses, in the end. */
const PATIENCE = 6;
/** Metres from the edge of a carriageway to the middle of a body that stays somewhere; before goods and on a seat a little less. */
const KERBSIDE = 0.68;
const AT_GOODS = 0.4;
/** The same for whoever sells from a mat, which lies before him. */
const MAT_ROOM = 1.2;

/** Directions looked at, relative to the goal, left positive. */
const FAN = [0, 0.16, -0.16, 0.34, -0.34, 0.56, -0.56, 0.85, -0.85, 1.25, -1.25, 1.8, -1.8, 2.45, -2.45, Math.PI];
const FAN_COS = FAN.map(Math.cos);
const FAN_SIN = FAN.map(Math.sin);
const USUAL = 11; // the others only when stuck

// What a person is about to do.
const WALK = 0;
const APPROACH = 1; // to its own place in a standing group
const THERE = 2;
const BACK = 3; // one step back onto a ledge
const OFF = 4; // and off it again

/** Metres at which the next coarser figure takes over. */
export const LODS = Object.freeze([9, 34, 60]);

/**
 * How people stand who wait or listen, in shares. Few let both arms hang (`idle`, `look`): with free hands about one of eight.
 * What somebody cannot do with what he holds is left out. MODELLED.
 */
const WAITS = [[ACT.hands, 20], [ACT.folded, 17], [ACT.hips, 15], [ACT.clasped, 15], [ACT.chin, 8], [ACT.look, 6], [ACT.idle, 5]];
/** Beyond this angle one turns the head, not the body, to whoever speaks; and how many of those who could do so. */
const ASKANCE = 0.3;
const LISTENS = 0.55;
const POINTS = 0.12;
/** What people do in front of something, by its kind (fronts.js). */
const WAITING = -1; // one of WAITS
const AT = {
  shop: [ACT.browse, ACT.browse, ACT.talk, WAITING], mat: [ACT.browse, ACT.browse, ACT.squat, WAITING], shoes: [ACT.browse, ACT.browse, WAITING], water: [ACT.browse, ACT.browse, WAITING],
  repair: [ACT.talk, WAITING, WAITING, WAITING], kiosk: [WAITING, ACT.browse], stop: [WAITING], shrine: [ACT.hands, ACT.clasped, ACT.idle],
};
/** Before a camera. */
const POSES = [[ACT.clasped, 5], [ACT.hands, 4], [ACT.folded, 2], [ACT.hips, 2], [ACT.idle, 2]];
const wrapYaw = (a) => a - TAU * Math.round(a / TAU);

/** How far around the player shops and stalls are looked for: as far as the ground is loaded. */
const FRONTS = 125;
/** Nobody is put or stops this close to the player, in metres, and nobody before his eyes. */
const ROOM = 2.7;
const VIEW = 5.2;
/** ... and right in the middle of his view nobody even this close, so that he sees the place and not somebody's back. */
const VISTA = 9;
/**
 * Where people belong when he comes, some of them are to stand in the foreground, to the left and the right of the middle of what
 * he sees: metres from him, and radians off his line of sight.
 */
const FOREGROUND = [[1, 5.6, 8], [-1, 5.6, 8], [1, 8, 12], [-1, 8, 12]];
const OFF_AXIS = [0.33, 0.7];
/** Only the queue moves on wherever he looks, as far as this from him; and whoever sells sits behind his goods wherever they lie. */
const CLOSE = 1.1;
const AT_WORK = 2.6;
/** Of those who walk along Grand Road: how many keep to the edge of the carriageway, in front of the stalls, and how far from it. */
const KERB = 0.18;
const EDGE = 3.4;
/** Chance per metre that people walking along Grand Road go over to its other side: from its middle one sees hardly anybody else. */
const CROSSES = 0.011;
/** Of the groups there at first: how many are to be on their way across already. Every third or fourth finds a way. */
const ACROSS = 0.14;
/** Of those who stop where something is sold: how many look at it; and of one or two people, how many sit where they can. */
const BUYS = { [KIND.LANE]: 0.4, [KIND.STREET]: 0.6, [KIND.TEMPLE]: 0.45, [KIND.MARKET]: 0.7, [KIND.GRAND]: 0.7, [KIND.STATION]: 0.3, [KIND.GATE]: 0.35, [KIND.ROUND]: 0.1 };
const SHOPPING = 24; // metres that one goes for it
/** How many of the shops have somebody in them, and how many of the stalls, carts, cabins and mats somebody beside them. */
const MANNED = 0.9;
const IN_THE_OPEN = 0.99;
const SERVED = 0.6; // of them, how many go to a shop with somebody behind the counter if there is one
const SITS = { [KIND.LANE]: 0.8, [KIND.STREET]: 0.6, [KIND.TEMPLE]: 0.6, [KIND.MARKET]: 0.4, [KIND.GRAND]: 0.28, [KIND.STATION]: 0.6, [KIND.COURT]: 0.8, [KIND.GATE]: 0.3, [KIND.ROUND]: 0.8 };
/** Of groups that stay where trees stand on open ground: how many sit down in the shade of one, this far from it. */
const SHADE = 0.4;
const SHADY = 14;
/**
 * People walk round a temple with it on their right-hand side, clockwise seen from above: this share of those who go round it.
 * With those who only pass by it makes four of five.
 */
const CLOCKWISE = 0.86;
/** Where people are missing: how many times more often others stop there, and how likely they are to stay on, at most. */
const STOPS = 10;
const LINGERS = 4;
/** ... and how much more likely others are to turn that way at a fork. */
const DRAWS = 3;
/** Seconds in which the crowd follows a player who turns. */
const LOOKS = 4;
/** People who are at home in the lanes leave so many places in the lists for others. */
const SPARE = 25;
/** Metres around a player who has just arrived within which most people stand. */
const CORE = 40;
/** Chance at each fork that somebody who goes round it goes elsewhere. */
const ENOUGH = 0.03;
/** On the beach: how many of those who walk between the last line and the sea walk along the water, and how many metres from it. */
const ALONG_WATER = 0.7;
const SURF = [-1.5, 5];
/** Dry is what lies this much higher than the sea: from there on the waves wash over one's feet. */
const DRY = WORLD.seaLevel + 0.2;
/** Of those who stay on the beach: how many go down to the water, and how far from it they stay at most. */
const TO_WATER = 0.55;
const SPLASH = 9;
/** ... and how many of those go in, at most this many metres. */
const WADES = 0.4;
const SHALLOWS = 4.5;
/** Nobody sits down lower than this, where the waves run up. */
const WAVES = WORLD.seaLevel + 0.7;
/** Nobody stays closer to the cremation ground than this, in metres. */
const CALM = 60;
/** Of people on their own who stay where there is nothing to look at: how many squat, and read a newspaper on a seat or standing. */
const SQUATS = 0.16;
const READS = { ledge: 0.4, alone: 0.07 };
/** Every ten seconds or so, whoever stays there may take out his telephone, and later puts it away again. */
const PHONES = { alone: 0.13, ring: 0.05, view: 0.07, queue: 0.05 };
const PUTS_AWAY = 0.35;
/** Of those who wait at the station, and of those who sit on the ground elsewhere: how many have their bags beside them. */
const LUGGAGE = 0.6;
const BAGGAGE = 0.35;
/** In front of the temple: groups that sit on the ground, and groups of which one takes a picture with the temple behind them. */
const SITS_DOWN = 0.3;
const PORTRAITS = 0.11;
/** Whoever stands there looking at the temple folds the hands now and then; some do in the queue. */
const PRAYS = 0.4;
/**
 * How close people who belong together are: some 0.75 m from one to the next, standing in a ring or side by side, 0.85 m where they
 * sit on the ground. By the number of grown-ups: metres from the middle of the ring; `HAND`: some of them hold a child by the hand,
 * which stands beside them. MODELLED: in photographs of such places people who belong together are 0.4 to 0.8 m apart.
 */
const RING = [0, 0, 0.38, 0.45, 0.55, 0.65, 0.76];
const RING_HAND = [0, 0, 0.5, 0.66, 0.8, 0.95, 1.1];
const SITTING = [0, 0, 0.6, 0.64, 0.78, 0.92, 1.08];
const SITTING_HAND = [0, 0, 0.8, 0.95, 1.1, 1.25, 1.4];
const ABREAST = 0.74;
/** Of two who talk: how many stand at a right angle and look the same way, more or less. */
const ANGLE = 0.5;
/**
 * Before a gate or on the beach a group that talks mostly stands in an arc open towards what there is to see, so that nobody has it
 * at his back: how many of them, which part of a circle the arc is, and how far they turn from each other towards the sight.
 */
const OPENS = 0.8;
const ARC = 0.55;
const GLANCE = 0.35;
/** Where there is something to look at: how many groups stand side by side and look at it, of those who neither sit nor take pictures. */
const LOOK_ON = 0.5;
/**
 * Barricades on a square: of the groups that stop near one, how many go and stand along it; how near that is, and how far from it
 * they stand, in metres. Behind it, so far from it, nobody stays, and few pass: of those who belong there this share is left.
 */
const LEANS = 0.55;
/** Chance per fifth of a second that somebody comes up at the end of the queue at the gate, if it has become shorter. */
const JOINS = 0.05;
const RAILS = 15;
const AT_RAIL = 0.5;
const BEHIND = 7;
const LET_IN = 0.15;
/** Groups that sit down on a square do so along its edge, if there is a wall within so many metres. */
const EDGEWISE = 16;
/** Nobody keeps exactly beside the others all the time: metres ahead or behind, in the course of half a minute. */
const DRIFT = 0.28;
/** Postures in which one puts down what one carries, and where: metres to the left and ahead, the first free place. */
const SEATED_PLANS = new Set(['ground', 'ledge', 'squat']);
const BESIDE = [[-0.44, -0.16], [0.44, -0.16], [0, 0.5]];
const BESIDE_FEET = [[-0.36, 0.06], [0.36, 0.06], [0, 0.42]];
/** What people look at, seen from open ground this many metres away; the first of them that is close enough. */
const SIGHTS = { 'lion-gate': 110, 'south-gate': 45, 'west-gate': 45, 'north-gate': 45, 'gundicha-gate': 45, 'jagannath-temple': 200 };
const SLOWLY = 0.7; // share per second in which somebody comes or goes in the picture
const QUICKLY = 2.5;

/** Seconds until a point at (u, v) that moves at (du, dv) is inside a rectangle round the origin with these half sides. */
function untilInside(u, v, du, dv, l, w) {
  if (Math.abs(u) < l && Math.abs(v) < w) {
    // Inside already: leaving is free, going deeper is not.
    const outwards = l - Math.abs(u) < w - Math.abs(v) ? du * u : dv * v;
    return outwards > 0 ? Infinity : 0;
  }
  let t0 = 0;
  let t1 = Infinity;
  if (Math.abs(du) >= 1e-9) {
    const a = (-l - u) / du;
    const q = (l - u) / du;
    t0 = Math.max(t0, Math.min(a, q));
    t1 = Math.max(a, q);
  } else if (Math.abs(u) >= l) return Infinity;
  if (Math.abs(dv) >= 1e-9) {
    const a = (-w - v) / dv;
    const q = (w - v) / dv;
    t0 = Math.max(t0, Math.min(a, q));
    t1 = Math.min(t1, Math.max(a, q));
  } else if (Math.abs(v) >= w) return Infinity;
  return t0 < t1 ? t0 : Infinity;
}

/**
 * Seconds until a disc of radius r at (u, v) that moves at (du, dv) touches a rectangle round the origin with half sides l, w.
 * Closer than that already: 0 if it comes closer still, else never. keen: only a way that leads off it at least at an angle with
 * this sine counts as free then.
 */
function untilTouch(u, v, du, dv, l, w, r, keen = 0) {
  if (Math.abs(u) >= l + r || Math.abs(v) >= w + r) return untilInside(u, v, du, dv, l + r, w + r);
  if (Math.abs(u) <= l && Math.abs(v) <= w) return untilInside(u, v, du, dv, l, w);
  // From its nearest point to the middle of the disc.
  const eu = u - clamp(u, -l, l);
  const ev = v - clamp(v, -w, w);
  const q = du * eu + dv * ev;
  if (q >= (keen === 0 ? 0 : keen * span(du, dv) * span(eu, ev))) return Infinity;
  const more = eu * eu + ev * ev - r * r;
  if (more <= 0) return 0;
  // Diagonally before a corner: that, or one of the sides next to it.
  const a = du * du + dv * dv;
  const root = q * q - a * more;
  return Math.min(root > 0 ? (-q - Math.sqrt(root)) / a : Infinity, untilInside(u, v, du, dv, l + r, w), untilInside(u, v, du, dv, l, w + r));
}

const detour = new Detour();

// Functions that run for many people in every step do without [a, b] = [c, d]: each of these leaves arrays and iterators behind,
// which add up to a garbage collection every second or two, in the middle of a picture.

let shared = null;
/** The clip library is the same for everybody. */
export const clipLibrary = () => (shared ??= new ClipLibrary());

export class Crowd {
  /**
   * @param {object} o
   * @param {import('../core/nav.js').NavGraph} o.nav
   * @param {any} [o.world]       CollisionWorld; without it the ground is flat and open
   * @param {any} [o.zones]       Zones: streets without vehicles are used over their whole width
   * @param {any[]} [o.landmarks] landmarks.json: places that draw people
   * @param {(put: (x: number, z: number, yaw: number, length: number, width: number, speed: number, parked?: number) => void) => void} [o.vehicles]
   *   called up to four times per update; must call put() for every vehicle and animal that could be in somebody's way. parked: 1
   *   for what stands by the road, and for animals; 0 for what drives or waits to drive on
   * @param {(x: number, z: number) => boolean} [o.canSee] people come and go only where this is false
   * @param {string | number} [o.seed]
   * @param {number} [o.density]  1 = ordinary day
   * @param {number} [o.capacity] most people at once
   * @param {ClipLibrary} [o.library]
   */
  constructor({ nav, world = null, zones = null, landmarks = [], vehicles = null, canSee = null, seed = 1, density = 1, capacity = 900, library = clipLibrary() }) {
    Object.assign(this, { nav, world, vehicles, seed, density, capacity, library });
    this.canSee = canSee;
    this.walls = new Walls(world);
    this.places = new Places({ nav, zones, landmarks });
    this.rng = new Rng(seed, 'crowd');
    this.actors = new Actors(capacity, THINGS);

    const f = () => new Float32Array(capacity);
    // Output: people, and behind them the things they have with them.
    const all = capacity + THINGS;
    const out = () => new Float32Array(all);
    this.active = new Uint8Array(all);
    /** Slots of people in use lie below this. */
    this.used = 0;
    this.population = 0;
    this.x = new Float64Array(all);
    this.z = new Float64Array(all);
    this.y = out();
    this.yaw = out();
    this.vx = out();
    this.vz = out();
    this.speed = f();
    this.scale = out();
    this.radius = f();
    this.fade = out();
    /** How much of the sky's light gets to each: less to a seller in his shop. */
    this.open = out().fill(1);
    this.fadeRate = f(); // per second; below 0 while leaving
    this.lod = new Uint8Array(capacity);
    this.character = new Uint8Array(all);
    this.look = new Uint16Array(all);
    this.clothes = new Clothes(capacity);
    this.belongings = new Belongings(this, capacity, THINGS);
    /** What somebody has in his hands: its number in `belongings`, or -1; and the clips of his empty hands, or of what he always has. */
    this.thing = new Int16Array(capacity).fill(-1);
    /** @type {any[]} */
    this.own = new Array(capacity).fill(null);
    /** Where each person counts for the plan: where it walks, or the way it left to stand at a shop. */
    this.homeX = new Float64Array(capacity);
    this.homeZ = new Float64Array(capacity);
    /** Group of each person. @type {any[]} */
    this.group = new Array(capacity).fill(null);
    this.adult = new Int16Array(capacity).fill(-1); // whose hand a child holds
    this.child = new Int16Array(capacity).fill(-1); // and the other way round
    this.mode = new Uint8Array(capacity);
    this.aimYaw = f();
    this.aimSpeed = f();
    /** Making way for a vehicle: where to, until when it remembers that, how long it has been in the way, and that it hurries. */
    this.asideX = new Float64Array(capacity);
    this.asideZ = new Float64Array(capacity);
    this.asideUntil = f();
    this.backUntil = f(); // out of a gap beside a vehicle
    /** Corner of a vehicle by which it goes round that, as last decided. */
    this.cornerX = new Float64Array(capacity);
    this.cornerZ = new Float64Array(capacity);
    this.noWay = f(); // until then it does not look for one again
    this.roundUntil = f(); // until then it is on its way round something
    /** Somebody with a child at the hand who cannot turn the shorter way turns the other way for a while: 1 to the left, -1. */
    this.spin = new Int8Array(capacity);
    this.spinUntil = f();
    this.minds = f();
    this.asked = f(); // for how long a player who is held up has been touching it
    this.hurries = new Uint8Array(capacity);
    this.wait = f(); // seconds until it looks again where to go
    this.due = f(); // time that has passed since it was last moved
    this.stuck = f();
    this.turnBias = f();
    this.ground = f(); // height underfoot as last asked
    this.patience = f(); // time until which somebody in the queue does not try to move up
    this.spotX = new Float64Array(capacity);
    this.spotZ = new Float64Array(capacity);
    this.spotYaw = f();
    this.nextAct = f(); // time of the next change of posture
    this.lineX = new Float64Array(capacity); // place in the queue
    this.lineZ = new Float64Array(capacity);
    this.lineYaw = f();
    this.mover = new Int32Array(capacity).fill(-1);
    /** @type {Set<any>} */
    this.groups = new Set();
    /** What lies on the ground and is in the way: goods on a mat, luggage. @type {any[]} */
    this.laid = [];

    this.time = 0;
    this.round = 0;
    this.filled = false;
    this.nextPlan = 0;
    /** Who belongs where around the player, sellers not counted: a few places are kept for them. */
    this.plan = new Plan(this.places, Math.floor(capacity * 0.92), FAR);
    /** People still to come into each square of the plan, and their sum. */
    this.missing = new Float32Array(this.plan.want.length);
    /** How empty each square is: 1 nobody is there, 0 as many as belong there, below 0 too many. See #needAt(). */
    this.need = new Float32Array(this.plan.want.length);
    this.missed = 0;
    this.player = { x: 0, z: 0, y: 0, vx: 0, vz: 0, lookX: 0, lookZ: 1, wantX: 0, wantZ: 0, viewX: 0, viewZ: 0, there: false, radius: PLAYER_RADIUS, state: 'foot' };

    this.grid = new Grid(capacity);
    /** Those who are on their way to a place of their own. */
    this.bound = new Int16Array(2 * capacity);
    this.bounds = 0;
    // Vehicles and mats: oriented boxes.
    this.boxes = 0;
    const g = () => new Float64Array(256);
    this.box = { x: g(), z: g(), s: g(), c: g(), l: g(), w: g(), vx: g(), vz: g(), ahead: g(), aside: g() }; // ahead: length of its way, or 0
    this.boxOf = []; // group that a box belongs to, or null
    this.boxHead = new Int32Array(BOX_SIDE * BOX_SIDE);
    this.boxLink = new Int32Array(4096);
    this.boxItem = new Int16Array(4096);
    this.put = (x, z, yaw, length, width, speed = 0, parked = 0) => this.#putBox(x, z, yaw, length, width, speed, null, parked ? 0 : AHEAD + SOONER * speed);

    // Scratch.
    this.near = { n: 0, x: g(), z: g(), vx: g(), vz: g(), r: g(), hard: g() };
    this.free = new Float64Array(FAN.length);
    this.at = { x: 0, z: 0, dx: 0, dz: 1 };
    this.edgeAt = { x: 0, z: 0, dx: 1, dz: 0 };
    this.bendAt = { x: 0, z: 0, dx: 1, dz: 0 };
    this.stripAt = /** @type {[number, number]} */ ([0, 0]);
    this.costs = new Float64Array(4); // of the ways round a vehicle, by each of its corners first
    this.course = new Float64Array(2); // the way round it: a unit vector, see #round()
    /** Which sides of standing vehicles are open. @type {Map<number, {open: number, until: number}>} */
    this.sides = new Map();

    /** Sellers and other fixed places. */
    this.posts = this.#sellers();
    this.openPosts = new Set();
    /** People with such a place: they are not counted in the plan. */
    this.posted = 0;
    /** Those who are at home in the lanes. */
    this.doorsteps = new Doorsteps(this);
    /** Ledges beside each piece of way that was asked about, see #ledgesOf(). */
    this.ledges = new Map();
    /** @type {Array<{x: number, y: number, z: number, yaw: number}>} places in front of counters, see setPlaces() */
    this.counters = [];
    /** What is sold around the player, found among the solids of the town. */
    this.fronts = world?.collect ? new Fronts(world, this.walls, nav) : null;
    this.stats = { spawned: 0, removed: 0, turnedBack: 0, stays: 0, sits: 0, admitted: 0, gaveWay: 0, letBy: 0 };

    this.gateFlow = new GateFlow(landmarks, nav);
    this.purposePlanner = new PurposePlanner(nav,this.places,this.gateFlow);
    Object.assign(this.stats,{purposeAssigned:0,purposeArrived:0,purposeReplanned:0,purposeNoRoute:0,purposeCourtArrived:0,purposeCourtExited:0,purposeReplanAbandoned:0});
    const gate = landmarks.find((l) => l.id === 'lion-gate');
    /** What people look at when they stop: a gate, or the temple, which is seen from all around over its wall. @type {Array<{x: number, z: number, reach: number}>} */
    this.sights = Object.entries(SIGHTS).flatMap(([id, reach]) => landmarks.filter((l) => l.id === id).map(({ x, z }) => ({ x, z, reach })));
    this.queue = gate?.passage ? this.#queueAt(gate.passage.line) : null;
    if (this.queue) this.posts.push(...this.#guards(this.queue.gate));
  }

  /** Slots in use lie below this. */
  get count() {
    const { belongings } = this;
    return belongings.used ? belongings.first + belongings.used : this.used;
  }

  /** How many people there should be at present. */
  get target() {
    return Math.round(this.plan.target);
  }

  /** Colours of a person by palette slot, 0xRRGGBB. */
  paletteOf(i) {
    return paletteOf(CHARACTERS[this.character[i]], this.look[i]);
  }

  /**
   * Places that other modules know about.
   * @param {object} o
   * @param {Array<{x: number, y: number, z: number, yaw: number}>} [o.counters] where a customer stands and which way he looks
   * @param {Array<{x: number, z: number, yaw: number, table?: boolean}>} [o.sellers] where somebody sells, looking at the customers
   */
  setPlaces({ counters = [], sellers = [] }) {
    this.counters = counters;
    this.posts = this.posts.filter((p) => !p.given);
    for (const [k, s] of sellers.entries()) this.posts.push({ ...s, given: true, rng: new Rng(this.seed, 'given seller', k), act: s.table === false ? ACT.vend_ground : ACT.vend, group: null, failed: 0, bad: false, again: 0 });
  }

  /** Which way one looks who stands along a barricade: towards what it keeps people from. */
  #overRail(rail) {
    if (rail.yaw === undefined) {
      const sight = this.sights.reduce((best, q) => (best && span(best.x - rail.x, best.z - rail.z) < span(q.x - rail.x, q.z - rail.z) ? best : q), null);
      const [nx, nz] = [rail.uz, -rail.ux];
      const turn = sight && (sight.x - rail.x) * nx + (sight.z - rail.z) * nz < 0 ? -1 : 1;
      rail.yaw = Math.atan2(nx * turn, nz * turn);
    }
    return rail.yaw;
  }

  /** Is this on the other side of a barricade? */
  #behindRail(x, z) {
    for (const rail of this.fronts?.near(x, z, BEHIND + 1, 'rails') ?? []) {
      const yaw = this.#overRail(rail);
      const [dx, dz] = [x - rail.x, z - rail.z];
      const deep = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      if (deep > 0 && deep < BEHIND && Math.abs(dx * rail.ux + dz * rail.uz) < rail.along + 0.4) return true;
    }
    return false;
  }

  /** Fewer people belong behind a barricade. */
  #keepFree(rail) {
    const { places, plan } = this;
    const yaw = this.#overRail(rail);
    for (const deep of [1, BEHIND / 2, BEHIND]) {
      const b = places.blockAt(rail.x + Math.sin(yaw) * deep, rail.z + Math.cos(yaw) * deep);
      const block = places.blocks[b];
      if (!block) continue;
      block.usual ??= block.people;
      const side = [-0.4, -0.2, 0, 0.2, 0.4].map((q) => q * BLOCK);
      const share = side.reduce((sum, u) => sum + side.reduce((s, v) => s + (this.#behindRail(block.x + u, block.z + v) ? 1 : 0), 0), 0) / side.length ** 2;
      block.people = block.usual * (1 - (1 - LET_IN) * share);
      plan.x = NaN; // to be worked out again
    }
  }

  /** Look for shops and stalls around the player, and man the stalls. */
  #explore(most) {
    if (!this.fronts) return;
    const { player } = this;
    for (const { sellers, rails } of this.fronts.explore(player.x, player.z, FRONTS, most)) {
      for (const rail of rails) this.#keepFree(rail);
      for (const s of sellers) {
        const rng = new Rng(this.seed, 'stall', Math.round(s.x * 10), Math.round(s.z * 10));
        // Somebody may have gone for a cup of tea; but hardly anybody leaves goods alone that lie in the open.
        if (!s.role && !rng.chance(s.door ? MANNED : IN_THE_OPEN)) continue;
        const acts = Array.isArray(s.act) ? s.act.map((name) => ACT[name]) : null;
        const act = acts ? acts[0] : s.act === undefined ? ACT.vend : ACT[s.act];
        this.posts.push({ ...s, given: true, bare: true, rng, act, acts, group: null, failed: 0, bad: false, again: 0 });
      }
    }
  }

  // --- time -----------------------------------------------------------------------------------------------------

  /**
   * @param {number} dt seconds
   * @param {{x: number, z: number, y?: number, lookX?: number, lookZ?: number, wantX?: number, wantZ?: number, state?: string,
   *   body?: {length: number, width: number, yaw: number} | null}} player
   *   state: anything but 'foot' means that the player sits on or in something; body: outline of a two-wheeler he rides;
   *   wantX, wantZ: where he wants to walk, whether he gets on or not; 0, 0 if he stands because he wants to
   */
  update(dt, player) {
    const p = this.player;
    // Put down somewhere else altogether: that place needs its people at once.
    const way = p.there ? span(player.x - p.x, player.z - p.z) : 0;
    if (way > 45) this.clear();
    const jump = !p.there || way > 3 + 20 * dt;
    const k = 1 - Math.exp(-dt / 0.15);
    p.vx = jump || dt <= 0 ? 0 : p.vx + ((player.x - p.x) / dt - p.vx) * k;
    p.vz = jump || dt <= 0 ? 0 : p.vz + ((player.z - p.z) / dt - p.vz) * k;
    p.x = player.x;
    p.z = player.z;
    p.y = player.y ?? 0;
    p.lookX = player.lookX ?? 0;
    p.lookZ = player.lookZ ?? 1;
    p.wantX = player.wantX ?? 0;
    p.wantZ = player.wantZ ?? 0;
    p.state = player.state ?? 'foot';
    p.body = player.body ?? null;
    p.there = true;
    if (jump) this.#makeRoom();

    const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.06)));
    const h = Math.min(dt, 0.25) / steps;
    for (let s = 0; s < steps; s++) this.#step(h);
    this.#show(Math.min(dt, 0.25));
    this.#solidify();
    return this;
  }

  /** Let time pass before anybody looks, for example while the world loads. */
  settle(player, seconds = 6) {
    for (let t = 0; t < seconds; t += 0.05) this.update(0.05, player);
    this.#makeRoom();
    return this;
  }

  /** Whoever stands right before a player who has just been put here is not there. Later people may come by. */
  #makeRoom() {
    for (const g of this.groups) {
      const inTheWay = g.post?.given ? (i) => span(this.x[i] - this.player.x, this.z[i] - this.player.z) < AT_WORK : (i) => this.#before(this.x[i], this.z[i]);
      if (!g.members.some(inTheWay)) continue;
      if (g.post) g.post.again = this.time + 10;
      this.#dismiss(g);
    }
  }

  /** Is this so close to the player that somebody there would block the view? */
  #before(x, z) {
    const { player } = this;
    const [dx, dz] = [x - player.x, z - player.z];
    const d = span(dx, dz);
    if (player.state !== 'foot') return d < 1.3;
    const ahead = dx * player.lookX + dz * player.lookZ;
    return d < ROOM || (d < VIEW && ahead > 0.67 * d) || (d < VISTA && ahead > 0.97 * d);
  }

  /** Remove everybody. The next update fills the streets again. */
  clear() {
    for (const g of this.groups) this.#dismiss(g);
    this.used = 0;
    this.filled = false;
    this.player.there = false;
  }

  #step(h) {
    this.time += h;
    this.round = (this.round + 1) & 3;
    this.#index();
    if (this.time >= this.nextPlan || !this.filled) {
      this.nextPlan = this.time + 0.2;
      this.#survey();
    }
    this.#fill();
    const { player, round } = this;
    for (let i = 0; i < this.used; i++) {
      if (!this.active[i]) continue;
      if (this.adult[i] >= 0) continue; // goes along with whoever holds its hand
      const away = Math.abs(this.x[i] - player.x) + Math.abs(this.z[i] - player.z);
      const every = this.mode[i] === THERE ? (away < NEAR ? 1 : away < STILL ? 2 : 4) : away < MIDDLE ? 1 : away < REMOTE ? 2 : 4;
      this.due[i] += h;
      if (((i ^ round) & (every - 1)) !== 0) continue;
      const passed = this.due[i];
      this.due[i] = 0;
      this.wait[i] -= passed;
      if (this.wait[i] <= 0) {
        const tick = every * TICK;
        this.wait[i] = Math.max(this.wait[i] + tick, 0);
        const g = this.group[i];
        if (g.members[0] === i) this.#lead(g, tick);
        this.#decide(i, tick);
      }
      this.#move(i, passed);
    }
  }

  // --- who is where ----------------------------------------------------------------------------------------------

  #index() {
    const { x, z, grid, player } = this;
    grid.clear(player.x, player.z);
    this.bounds = 0;
    for (let i = this.used - 1; i >= 0; i--) {
      if (!this.active[i]) continue;
      if (this.mode[i] === APPROACH) this.bound[this.bounds++] = i;
      grid.enter(i, x[i], z[i]);
    }
    this.boxes = 0;
    this.boxUsed = 0;
    this.boxHead.fill(-1);
    this.boxX = Math.floor(player.x / BOX_CELL) - BOX_SIDE / 2;
    this.boxZ = Math.floor(player.z / BOX_CELL) - BOX_SIDE / 2;
    this.vehicles?.(this.put);
    if (player.body) this.put(player.x, player.z, player.body.yaw, player.body.length, player.body.width, span(player.vx, player.vz));
    for (const q of this.laid) this.#putBox(q.x, q.z, q.yaw, q.deep, q.wide, 0, q.group);
    // Suitcases, beside their owners or behind them.
    const { belongings } = this;
    for (let k = 0; k < belongings.used; k++) {
      const i = belongings.rolling(k);
      if (i < 0 || Math.abs(x[i] - player.x) + Math.abs(z[i] - player.z) > 60) continue;
      const s = Math.sin(this.yaw[i]);
      const c = Math.cos(this.yaw[i]);
      const w = this.actors.walking(i);
      const ahead = 0.16 - 0.92 * w;
      const right = 0.38 - 0.08 * w;
      this.#putBox(x[i] + s * ahead - c * right, z[i] + c * ahead + s * right, this.yaw[i], 0.24 + 0.42 * w, 0.37, this.speed[i], this.group[i]);
    }
  }

  /** @param {number} [ahead] metres before its front that belong to it as its way */
  #putBox(x, z, yaw, length, width, speed, group = null, ahead = 0) {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const reach = span(length, width) / 2 + 3;
    // The middle of its way, and how far that reaches.
    const mx = x + (s * (length + ahead)) / 2;
    const mz = z + (c * (length + ahead)) / 2;
    const far = ahead > 0 ? ahead / 2 + 3 : -Infinity;
    const x0 = Math.max(0, Math.floor(Math.min(x - reach, mx - far) / BOX_CELL) - this.boxX);
    const x1 = Math.min(BOX_SIDE - 1, Math.floor(Math.max(x + reach, mx + far) / BOX_CELL) - this.boxX);
    const z0 = Math.max(0, Math.floor(Math.min(z - reach, mz - far) / BOX_CELL) - this.boxZ);
    const z1 = Math.min(BOX_SIDE - 1, Math.floor(Math.max(z + reach, mz + far) / BOX_CELL) - this.boxZ);
    if (x0 > x1 || z0 > z1) return;
    const { box } = this;
    const b = this.boxes++;
    this.boxOf[b] = group;
    if (b === box.x.length) {
      for (const key of Object.keys(box)) {
        const more = new Float64Array(b * 2);
        more.set(box[key]);
        box[key] = more;
      }
    }
    box.x[b] = x;
    box.z[b] = z;
    box.s[b] = s;
    box.c[b] = c;
    box.l[b] = length / 2;
    box.w[b] = width / 2;
    box.vx[b] = s * speed;
    box.vz[b] = c * speed;
    box.ahead[b] = ahead;
    box.aside[b] = width / 2 + ASIDE;
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const u = this.boxUsed++;
        if (u === this.boxLink.length) {
          const link = new Int32Array(u * 2);
          link.set(this.boxLink);
          this.boxLink = link;
          const item = new Int16Array(u * 2);
          item.set(this.boxItem);
          this.boxItem = item;
        }
        const c = j * BOX_SIDE + i;
        this.boxItem[u] = b;
        this.boxLink[u] = this.boxHead[c];
        this.boxHead[c] = u;
      }
    }
  }

  #boxList(x, z) {
    const i = Math.floor(x / BOX_CELL) - this.boxX;
    const j = Math.floor(z / BOX_CELL) - this.boxZ;
    return i < 0 || j < 0 || i >= BOX_SIDE || j >= BOX_SIDE ? -1 : this.boxHead[j * BOX_SIDE + i];
  }

  /** Distance from a point to a box, 0 inside. */
  #boxDistance(b, x, z) {
    const { box } = this;
    const dx = x - box.x[b];
    const dz = z - box.z[b];
    const u = Math.abs(dx * box.s[b] + dz * box.c[b]) - box.l[b];
    const v = Math.abs(dx * box.c[b] - dz * box.s[b]) - box.w[b];
    return u <= 0 && v <= 0 ? Math.max(u, v) : span(Math.max(0, u), Math.max(0, v));
  }

  /** The vehicle on whose way a place lies, or -1. `beside`: a place next to it counts as well, for those who stay. */
  #wayOf(x, z, beside = false) {
    const { box } = this;
    for (let u = this.#boxList(x, z); u >= 0; u = this.boxLink[u]) {
      const b = this.boxItem[u];
      const ahead = box.ahead[b];
      if (ahead === 0) continue;
      const dx = x - box.x[b];
      const dz = z - box.z[b];
      const along = dx * box.s[b] + dz * box.c[b] - box.l[b];
      if (along < ahead && along > (beside ? -2 * box.l[b] : 0) && Math.abs(dx * box.c[b] - dz * box.s[b]) < box.aside[b]) return b;
    }
    return -1;
  }

  /**
   * Would standing at (nx, nz) bring person i closer than touching to anybody, the player or a vehicle? Whoever is too close
   * already may still move away.
   */
  #touches(i, nx, nz, fromX, fromZ, radius, friend) {
    const { x, z, player } = this;
    const { head, link } = this.grid;
    const reach = radius + 0.3;
    const x0 = Math.floor((nx - reach) / CELL) - this.grid.x0;
    const x1 = Math.floor((nx + reach) / CELL) - this.grid.x0;
    const z0 = Math.floor((nz - reach) / CELL) - this.grid.z0;
    const z1 = Math.floor((nz + reach) / CELL) - this.grid.z0;
    if (x0 >= 0 && z0 >= 0 && x1 < SIDE && z1 < SIDE) {
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          for (let j = head[cz * SIDE + cx]; j >= 0; j = link[j]) {
            if (j === i || j === friend) continue;
            const r = radius + this.radius[j];
            const dx = nx - x[j];
            const dz = nz - z[j];
            const d2 = dx * dx + dz * dz;
            if (d2 >= r * r) continue;
            const ox = fromX - x[j];
            const oz = fromZ - z[j];
            if (d2 < ox * ox + oz * oz) return true;
          }
        }
      }
    }
    if (player.state === 'foot') {
      const r = radius + PLAYER_RADIUS + 0.02;
      const d2 = (nx - player.x) ** 2 + (nz - player.z) ** 2;
      if (d2 < r * r && d2 < (fromX - player.x) ** 2 + (fromZ - player.z) ** 2) return true;
    }
    for (let u = this.#boxList(nx, nz); u >= 0; u = this.boxLink[u]) {
      const b = this.boxItem[u];
      if (this.boxOf[b] !== null && this.boxOf[b] === this.group[i]) continue; // his own suitcase
      const d = this.#boxDistance(b, nx, nz);
      if (d < radius && d < this.#boxDistance(b, fromX, fromZ)) return true;
    }
    return false;
  }

  /** Is this place free of people, vehicles, walls and the player, with some room to spare? Returns the height of the ground or NaN. */
  #freeSpot(x, z, y, radius, group = null, room = 0.1, close = 0) {
    return this.#taken(x, z, radius, group, room, close) ? NaN : this.walls.standAt(x, z, y);
  }

  /**
   * Is there somebody, the player, or a vehicle, or is somebody going there?
   * @param {number} [close] metres from the player that are enough, even before his eyes
   */
  #taken(x, z, radius, group, room, close = 0) {
    const { head, link } = this.grid;
    if (close ? span(x - this.player.x, z - this.player.z) < close : this.#before(x, z)) return true;
    if (this.#wayOf(x, z, true) >= 0) return true;
    const reach = radius + WIDEST + room;
    const x0 = Math.max(0, Math.floor((x - reach) / CELL) - this.grid.x0);
    const x1 = Math.min(SIDE - 1, Math.floor((x + reach) / CELL) - this.grid.x0);
    const z0 = Math.max(0, Math.floor((z - reach) / CELL) - this.grid.z0);
    const z1 = Math.min(SIDE - 1, Math.floor((z + reach) / CELL) - this.grid.z0);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let j = head[cz * SIDE + cx]; j >= 0; j = link[j]) {
          if (group !== null && this.group[j] === group) continue;
          const r = radius + this.radius[j] + room;
          if ((this.x[j] - x) ** 2 + (this.z[j] - z) ** 2 < r * r) return true;
        }
      }
    }
    // Places that somebody is walking to are taken.
    for (let k = 0; k < this.bounds; k++) {
      const j = this.bound[k];
      if (this.mode[j] !== APPROACH) continue; // he is there, or gone and somebody else has his number
      const r = radius + this.radius[j] + room;
      if ((this.spotX[j] - x) ** 2 + (this.spotZ[j] - z) ** 2 < r * r && (group === null || this.group[j] !== group)) return true;
    }
    for (let u = this.#boxList(x, z); u >= 0; u = this.boxLink[u]) {
      const b = this.boxItem[u];
      if ((group === null || this.boxOf[b] !== group) && this.#boxDistance(b, x, z) < radius + room) return true;
    }
    return false;
  }

  // --- coming and going ------------------------------------------------------------------------------------------

  /** Compare who is there with who belongs there, and send away whoever is too much or too far. */
  #survey() {
    const { player, plan } = this;
    this.#explore(this.filled ? 1 : 1000);
    // Where the player looks and walks there are to be most people; a short look aside changes nothing.
    const k = this.filled ? 1 - Math.exp(-0.2 / LOOKS) : 1;
    player.viewX += (player.lookX - player.viewX) * k;
    player.viewZ += (player.lookZ - player.viewZ) * k;
    plan.update(player.x, player.z, this.density, player.viewX, player.viewZ);
    for (let i = 0; i < this.used; i++) {
      if (!this.active[i]) continue;
      const { mode, post } = this.group[i];
      if (post || mode === 'stay' || mode === 'gather') continue;
      this.homeX[i] = this.x[i];
      this.homeZ[i] = this.z[i];
    }
    plan.census(this.used, this.active, this.homeX, this.homeZ);
    for (let k = 0; k < plan.n; k++) this.need[k] = clamp((plan.want[k] - plan.have[k]) / Math.max(2, plan.want[k]), -1, 1);
    this.#countYards();
    const full = this.population - this.posted > 0.97 * plan.target;
    let looks = 4;
    for (const g of this.groups) {
      const i = g.members[0];
      if (g.leaving) {
        if (this.fade[i] <= 0) this.#dismiss(g);
        continue;
      }
      const x = this.x[i];
      const z = this.z[i];
      const d = span(x - player.x, z - player.z);
      if (d > FAR + 14) {
        if (d > FAR + 40 || !this.#ahead(x, z)) this.#dismiss(g);
        else this.#sendOff(g);
        continue;
      }
      if (d > (g.post?.door ? KEEPS + 12 : g.post?.home ? HOME + 22 : Infinity)) this.#sendOff(g);
      if (g.post || g.cross || g.mode === 'queue' || d < 14 || looks === 0) continue;
      const k = plan.at(this.homeX[i], this.homeZ[i]);
      const over = k < 0 ? 1 : -plan.lack(k, full) / Math.max(1, plan.have[k]);
      const lost = g.walls > 2; // there is no way out for them
      if (!lost && (over <= 0 || !this.rng.chance(over * (full ? 0.3 : 0.06)) || (k >= 0 && !plan.spares(k, g.members.length)))) continue;
      if (g.members.some((m) => this.#ahead(this.x[m], this.z[m])) && (looks--, g.members.some((m) => this.#seen(this.x[m], this.z[m])))) {
        if (d > 95 || (d > SOFT && k >= 0 && plan.full[k] > DENSE)) this.#sendOff(g);
        continue;
      }
      if (k >= 0) plan.left(k, g.members.length);
      this.#dismiss(g);
    }
    // Where people are missing. In the picture they can only come from behind something.
    this.missed = 0;
    for (let k = 0; k < plan.n; k++) {
      let w = Math.max(0, plan.lack(k));
      if (this.filled && w > 0) {
        const block = this.places.blocks[plan.block[k]];
        if (plan.away[k] < 8) w = 0;
        else if (plan.away[k] < 95 && (plan.away[k] < SOFT || plan.full[k] <= DENSE) && this.#ahead(block.x, block.z)) w *= 0.25;
      }
      this.missing[k] = w;
      this.missed += w;
    }
    this.#runQueue();
    this.#manPosts();
  }

  /**
   * How much people are missing at a place, see `need`. Nobody can appear before the player's eyes; so it is those who are
   * there already that keep a place as busy as it should be. Where people are missing they stop more often and stay longer.
   */
  #needAt(x, z) {
    const k = this.plan.at(x, z);
    return k < 0 ? 0 : this.need[k];
  }

  #countYards() {
    for (const yard of this.places.yards) {
      const [x, z] = yard.spots[0];
      if (span(x - this.player.x, z - this.player.z) > FAR) continue;
      let have = 0;
      for (let i = 0; i < this.used; i++) if (this.active[i] && pointInPolygon(this.homeX[i], this.homeZ[i], [yard.ring])) have++;
      yard.lack = clamp(1 - have / Math.max(1, yard.people * this.density), 0, 1);
    }
  }

  /** Let people come where they are missing: at first all at once, later one group per step. */
  #fill() {
    const { plan, missing } = this;
    if (!this.filled) this.#foreground();
    let tries = this.filled ? 2 : 3 * this.capacity;
    while (tries-- > 0 && this.missed > 0.3 && this.population - this.posted < plan.target) {
      let r = this.rng.float() * this.missed;
      let k = 0;
      while (k < plan.n - 1 && (r -= missing[k]) >= 0) k++;
      const g = this.#comeInto(k);
      if (!g) continue;
      const less = Math.min(missing[k], g.members.length);
      missing[k] -= less;
      this.missed -= less;
      if (this.filled) break;
    }
    this.filled = true;
  }

  /** Groups that stand near a player who has just come, where he sees them well and they do not block his view. */
  #foreground() {
    const { player, plan, nav, places, rng } = this;
    const ahead = Math.atan2(player.lookX, player.lookZ);
    for (const [side, from, to] of FOREGROUND) {
      for (let t = 0; t < 6; t++) {
        const a = ahead + side * rng.range(OFF_AXIS[0], OFF_AXIS[1]);
        const d = rng.range(from, to);
        const spot = { x: player.x + Math.sin(a) * d, z: player.z + Math.cos(a) * d };
        const k = plan.at(spot.x, spot.z);
        if (k < 0 || plan.want[k] < DENSE) continue;
        const way = nav.nearest(spot.x, spot.z, { maxDist: 16, closed: (_, edge) => places.shut[edge] === 1 });
        const piece = way && this.#pieceOf(way.edge, way.along);
        const g = piece && this.#spawn(piece, k, spot);
        if (!g) continue;
        const less = Math.min(this.missing[k], g.members.length);
        this.missing[k] -= less;
        this.missed -= less;
        break;
      }
    }
  }

  /** A group for a square of the plan, if there is a place in it where it can come unseen. */
  #comeInto(k) {
    const { plan, places } = this;
    const block = places.blocks[plan.block[k]];
    let r = this.rng.float() * block.people;
    let q = 0;
    while (q < block.pieces.length - 1 && (r -= block.shares[q]) >= 0) q++;
    const piece = block.pieces[q];
    return places.shut[piece.edge] ? null : this.#spawn(piece, k);
  }

  /** Is this in front of the player, or so close that a turn of the head would show it? */
  #ahead(x, z) {
    const { player } = this;
    const dx = x - player.x;
    const dz = z - player.z;
    const d = span(dx, dz);
    return dx * player.lookX + dz * player.lookZ > (d < 20 ? -0.6 : 0.2) * d;
  }

  /** Could the player see somebody who stands here? */
  #seen(x, z) {
    if (this.canSee) return this.canSee(x, z);
    if (!this.#ahead(x, z)) return false;
    const { player, world } = this;
    if (!world?.raycast) return true;
    const d = span(x - player.x, z - player.z);
    return world.raycast([player.x, player.y + 1.6, player.z], [x - player.x, -0.1, z - player.z], d, MOVING) === null;
  }

  /** Let a group fade away in the distance. */
  #sendOff(g) {
    g.leaving = true;
    for (const i of g.members) this.fadeRate[i] = -SLOWLY;
  }

  #indexNew(g) {
    for (const i of g.members) this.grid.enter(i, this.x[i], this.z[i]);
  }

  /** @returns {number} a free slot, or -1 */
  #slot() {
    for (let i = 0; i < this.capacity; i++) if (!this.active[i]) return i;
    return -1;
  }

  #enter({ name, manner }, group, rng, x, y, z, yaw) {
    const i = this.#slot();
    if (i < 0) return -1;
    const { rig, wrapped } = CAST[name];
    this.active[i] = 1;
    this.used = Math.max(this.used, i + 1);
    this.population++;
    this.character[i] = CHARACTERS.indexOf(name);
    // Hands meet only between people of the size the clips are made for.
    this.scale[i] = manner === 'lead' || manner === 'held' ? 1 : clamp(rng.gaussian(1, 0.032), 0.93, 1.07);
    this.radius[i] = RADIUS[rig] ?? ADULT;
    this.x[i] = x;
    this.z[i] = z;
    this.homeX[i] = x;
    this.homeZ[i] = z;
    this.look[i] = this.clothes.choose(this, i, rng);
    this.y[i] = this.ground[i] = y;
    this.yaw[i] = this.aimYaw[i] = yaw;
    this.vx[i] = this.vz[i] = this.speed[i] = this.aimSpeed[i] = 0;
    this.fade[i] = this.filled ? 0 : 1;
    this.fadeRate[i] = group.slowly ? SLOWLY : QUICKLY;
    this.open[i] = group.post?.light ?? 1;
    this.lod[i] = 3;
    this.group[i] = group;
    if (group.post) this.posted++;
    this.adult[i] = this.child[i] = -1;
    this.mode[i] = WALK;
    this.wait[i] = rng.float() * TICK;
    this.due[i] = 0;
    this.stuck[i] = 0;
    this.turnBias[i] = 0;
    this.nextAct[i] = 0;
    this.actors.style[i] = clamp(rng.gaussian(1, 0.1), 0.8, 1.2);
    this.own[i] = this.library.set(rig, manner, wrapped);
    this.actors.reset(i, this.own[i], ACT.idle, rng.float());
    this.thing[i] = this.belongings.give(i, rig, manner);
    group.members.push(i);
    this.stats.spawned++;
    return i;
  }

  #dismiss(g) {
    for (const i of g.members) {
      this.active[i] = 0;
      this.grid.remove(i);
      this.mode[i] = WALK;
      this.group[i] = null;
      this.population--;
      if (g.post) this.posted--;
      this.belongings.drop(this.thing[i]);
      this.thing[i] = -1;
      if (this.mover[i] >= 0) {
        this.world.movers.remove(this.mover[i]);
        this.mover[i] = -1;
      }
      this.stats.removed++;
    }
    while (this.used > 0 && !this.active[this.used - 1]) this.used--;
    if (g.mode === 'queue') this.#quit(g);
    if (g.post) {
      g.post.group = null;
      this.openPosts.delete(g.post);
    }
    this.#pickUp(g);
    this.groups.delete(g);
  }

  /** What a group has put on the ground is gone. */
  #pickUp(g) {
    for (const q of g.laid) {
      this.belongings.drop(q.thing);
      if (q.mover !== undefined) this.world.movers.remove(q.mover);
      this.laid.splice(this.laid.indexOf(q), 1);
    }
    g.laid.length = 0;
  }

  /** Put something on the ground that stays there as long as the group does. @returns {boolean} was there room in the lists? */
  #lay(g, name, at, { wide, deep, high, tag }) {
    const thing = this.belongings.lay(g.members[0], name, at, g.rng.int(0, 65535));
    if (thing < 0) return false;
    const q = { ...at, wide, deep, high, tag, thing, group: g, mover: undefined };
    g.laid.push(q);
    this.laid.push(q);
    this.#putBox(at.x, at.z, at.yaw, deep, wide, 0, g);
    return true;
  }

  #makeGroup(kind, rng) {
    return {
      kind, rng, members: [], mode: 'walk', edge: 0, dir: 1, s: 0, lane: 0, laneAim: 0, next: null, goal: -1, purpose:null, roleKind:kind, purposeAfter:0, visitedCourt:false, visit:null, pace: 1, until: 0, plan: 'ring', talker: 0, prays: false, shooter: -1, front: 'shop',
      nextTalk: 0, fx: 0, fz: 1, held: 0, walls: 0, wide: 1, file: false, post: null, laid: [], acts: null, rooted: false, tea: false, sees: false, turnedAt: -100, arrived: false,
      slowly: false, leaving: false, cross: 0, waits: false, patience: 0, wish: 0, wishOn: -1, looks: 0,
      markX: 0, markZ: 0, markAt: 0, idles: 0, round: 0, shore: 0,
    };
  }

  /**
   * A new group on a piece of way, walking or already standing somewhere.
   * @param {number} [square] of the plan, in which they are to be
   * @param {{x: number, z: number} | null} [spot] where they are to stand, else there are none
   */
  #spawn(piece, square = -1, spot = null) {
    const { places } = this;
    const rng = new Rng(this.seed, 'group', this.stats.spawned, this.rng.int(0, 1 << 30));
    const g = this.#makeGroup(piece.kind, rng);
    g.edge = piece.edge;
    const { length } = this.nav.edges[piece.edge];
    const wanted = square < 0 ? -1 : this.plan.block[square];
    /** @type {{x: number, z: number, dx: number, dz: number} | null} */
    let at = null;
    for (let t = 0; t < 6 && !at; t++) {
      g.dir = rng.chance(0.5) ? 1 : -1;
      const along = rng.range(piece.from, piece.to);
      if (places.round[piece.edge] && !piece.spots) this.#goRound(g, along);
      g.s = g.dir > 0 ? along : length - along;
      const side = this.#chooseLane(g, 0);
      g.lane = g.laneAim;
      if (piece.spots) at = this.#fromYard(g, piece);
      else if (places.open[piece.edge]) {
        // Anywhere on open ground, and from there to the lane.
        const [, outer] = this.#strip(g.edge, g.dir, g.s, side);
        g.lane = side * rng.range(0, outer);
        if (outer > 9 && places.sea[piece.edge] * g.dir === side) this.#toShore(g, side);
      }
      const p = at ?? this.#lanePoint(g, 0);
      if (at || wanted < 0 || places.blockAt(p.x, p.z) === wanted) at = p;
    }
    if (!at) return null;
    const yaw = Math.atan2(at.dx, at.dz);
    const [px, pz, dx, dz] = [at.x, at.z, at.dx, at.dz];
    if (this.filled) {
      const d = span(px - this.player.x, pz - this.player.z);
      if (d < 10) return null;
      if (this.#seen(px, pz)) {
        if (d < 95 && (d < SOFT || square < 0 || this.plan.full[square] <= DENSE)) return null;
        g.slowly = true;
      }
    }
    const people = compose(rng, piece.kind);
    if (this.population + people.length > this.capacity) return null;
    g.pace = paceOf(rng, people, piece.kind);
    if(!g.round) this.#givePurpose(g,piece.kind);
    else {g.roundUntil=this.time+rng.range(90,180);g.goal=-1;}
    this.#shape(g, people);

    // Everybody needs a free place.
    [g.fx, g.fz] = [dx, dz];
    const y0 = this.walls.floorAt(px, pz);
    if (!Number.isFinite(y0)) return null;
    const line = this.nav.pointOnEdge(g.edge, g.dir > 0 ? g.s : length - g.s, this.edgeAt);
    if (this.#walled(line.x, line.z, px, pz, y0)) return null; // somebody's yard
    const slots = people.map((p, k) => {
      const { lat, lon } = p.manner === 'held' ? { lat: g.slots[p.of].lat + HOLD.apart, lon: g.slots[p.of].lon } : g.slots[k];
      return [px + dz * lat + dx * lon, pz - dx * lat + dz * lon];
    });
    const heights = slots.map(([x, z], k) => this.#freeSpot(x, z, y0, RADIUS[CAST[people[k].name].rig] ?? ADULT, null, 0.12));
    if (heights.some((h) => !Number.isFinite(h))) return null;
    // Round a corner the others must be out of sight too.
    if (this.filled && !g.slowly && people.length > 1 && slots.some(([x, z], k) => k > 0 && this.#seen(x, z))) return null;
    this.groups.add(g);
    people.forEach((p, k) => this.#enter(p, g, rng, slots[k][0], heights[k], slots[k][1], yaw));
    this.#joinHands(g, people);
    // Where there is a verandah to sit on, somebody often does.
    const inviting = people.length <= 2 && !places.open[g.edge] && !piece.spots && this.#ledgesOf(piece).length > 0;
    // Close to the player, where the crowd is densest, more of them stand: otherwise it would run apart from there.
    const close = !this.filled && places.open[g.edge] && span(px - this.player.x, pz - this.player.z) < CORE ? 0.75 : 0;
    const crosses = !spot && !this.filled && places.houses[g.edge] !== 0 && rng.chance(ACROSS) && this.#crossOver(g) && this.#putAcross(g);
    const stays = !g.cross && rng.chance(Math.max(this.#stayShare(g), inviting ? 0.5 : 0, piece.spots ? 0.85 : 0, close, spot ? 1 : 0)) && this.#findPlace(g, true, spot);
    if (spot && !stays) {
      this.#dismiss(g);
      return null;
    }
    // A place in sight of the player they have to walk to.
    const far = g.slowly ? SOFT : Infinity;
    const unseen = (x, z) => span(x - this.player.x, z - this.player.z) > far || !this.#seen(x, z);
    if (stays && (!this.filled || g.members.every((i) => this.adult[i] >= 0 || unseen(this.spotX[i], this.spotZ[i])))) {
      for (const i of g.members) this.#jump(i);
      g.arrived = true;
      g.until = this.time + rng.range(4, 120);
      this.#settleIn(g);
    } else {
      for (const i of g.members) {
        this.speed[i] = this.aimSpeed[i] = g.pace;
        this.actors.pace[i] = g.pace / this.scale[i];
        this.vx[i] = (crosses ? g.fx : dx) * g.pace;
        this.vz[i] = (crosses ? g.fz : dz) * g.pace;
      }
    }
    this.#indexNew(g);
    return g;
  }

  /** Round the temple with it on the right, or the other way. @param {number} along metres from the start of the edge */
  #goRound(g, along) {
    const q = this.nav.pointOnEdge(g.edge, along, this.edgeAt);
    const [x, z] = this.places.temple;
    g.round = g.rng.chance(CLOCKWISE) ? 1 : -1;
    // East, south, west, north: clockwise on the map.
    g.dir = (q.dz * (q.x - x) - q.dx * (q.z - z)) * g.round >= 0 ? 1 : -1;
  }

  /** Somewhere in a yard beside the street, as seen from the way that leads past it. */
  #fromYard(g, piece) {
    const { rng } = g;
    const [x, z] = rng.pick(piece.spots);
    const q = this.nav.pointOnEdge(g.edge, piece.from, this.edgeAt);
    const at = { x: x + rng.range(-1.4, 1.4), z: z + rng.range(-1.4, 1.4), dx: q.dx * g.dir, dz: q.dz * g.dir };
    g.lane = (at.x - q.x) * at.dz - (at.z - q.z) * at.dx;
    return at;
  }

  /** On sand between the last line along the beach and the sea: not further out than it is dry; and some walk along the water. */
  #toShore(g, side) {
    const { rng } = g;
    const out = this.#sandAt(g, side);
    if (Math.abs(g.lane) > out - SURF[0]) g.lane = side * Math.max(0, out - rng.range(SURF[0], SURF[1]));
    if (out - Math.abs(g.lane) > 12 || !rng.chance(ALONG_WATER)) return;
    g.shore = rng.range(SURF[0], SURF[1]);
    g.laneAim = side * Math.max(0, out - g.shore);
  }

  /** Metres of sand from a line along the beach to the water, on its side of the sea. */
  #sandAt(g, side, ahead = 0) {
    const { length } = this.nav.edges[g.edge];
    const s = clamp(g.s + ahead, 0, length);
    const q = this.nav.pointOnEdge(g.edge, g.dir > 0 ? s : length - s, this.edgeAt);
    return this.#dry(q.x, q.z, this.walls.floorAt(q.x, q.z), q.dz * g.dir * side, -q.dx * g.dir * side);
  }

  /** Metres that one can walk from a place on the beach before one's feet get wet. */
  #dry(x, z, y, dx, dz) {
    let d = 0;
    while (d < 60) {
      const next = this.walls.standAt(x + dx * (d + 1.4), z + dz * (d + 1.4), y);
      if (!(next > DRY)) break;
      y = next;
      d += 1.4;
    }
    return d;
  }

  /** Some of those who are there when the player comes have been there for long, with a newspaper or with their luggage beside them. */
  #settleIn(g) {
    const { rng, plan, members } = g;
    const i = members[0];
    const { rig, manner } = this.own[i];
    if (members.length === 1 && manner === 'plain' && this.actors.manner(i) === 'plain' && (rig === 'man' || rig === 'elder_man') && rng.chance(READS[plan] ?? 0)) {
      if (!this.#equip(i, 'paper')) return;
      this.own[i] = this.actors.set[i];
      g.rooted = true;
      this.#pose(i);
      return;
    }
    if (plan === 'counter' && g.front === 'water') {
      const yaw = this.yaw[i];
      const at = { x: this.x[i] + Math.sin(yaw) * 0.3 + Math.cos(yaw) * 0.34, y: this.y[i], z: this.z[i] + Math.cos(yaw) * 0.3 - Math.sin(yaw) * 0.34, yaw };
      if (Number.isFinite(this.walls.standAt(at.x, at.z, at.y))) this.#lay(g, 'thing_pot', at, { wide: 0.27, deep: 0.27, high: 0.24, tag: 'wares' });
      return;
    }
    const waits = g.kind === KIND.STATION && (plan === 'ring' || plan === 'ground' || plan === 'alone');
    if (!rng.chance(waits ? LUGGAGE : plan === 'ground' ? BAGGAGE : 0)) return;
    let [x, z] = [0, 0];
    for (const m of members) [x, z] = [x + this.x[m] / members.length, z + this.z[m] / members.length];
    let yaw = this.yaw[i] + rng.range(-0.4, 0.4);
    if (members.length === 1) {
      const side = manner === 'plain' ? -0.62 : 0.62;
      [x, z] = [x + Math.cos(yaw) * side, z - Math.sin(yaw) * side];
    } else yaw += Math.PI / 2;
    const y = this.walls.standAt(x, z, g.spotY);
    if (!Number.isFinite(y)) return;
    this.#lay(g, `thing_luggage_${waits ? rng.int(0, 1) : 0}`, { x, y, z, yaw }, { wide: 0.7, deep: 0.27, high: 0.4, tag: 'luggage' });
    g.rooted = true;
  }

  #joinHands(g, people) {
    people.forEach((p, k) => {
      if (p.manner !== 'held') return;
      this.adult[g.members[k]] = g.members[p.of];
      this.child[g.members[p.of]] = g.members[k];
    });
  }

  /** How many of the groups on such a way stay somewhere. */
  #stayShare(g) {
    return COMPANY[g.kind].stay * this.#leisure(g);
  }

  /** In ordinary streets most people just pass through. */
  #leisure(g) {
    return this.places.open[g.edge] || g.kind === KIND.GRAND || g.kind === KIND.STATION ? 1 : 0.45;
  }

  /** Put somebody who just came straight into his place. */
  #jump(i) {
    if (this.adult[i] >= 0) return;
    this.x[i] = this.spotX[i];
    this.z[i] = this.spotZ[i];
    const { spotY } = this.group[i];
    const y = this.walls.standAt(this.x[i], this.z[i], spotY);
    this.y[i] = this.ground[i] = Number.isFinite(y) ? y : spotY;
    this.yaw[i] = this.aimYaw[i] = this.spotYaw[i];
    this.mode[i] = THERE;
    const c = this.child[i];
    if (c >= 0) this.#placeChild(i, c, this.x[i], this.z[i], this.yaw[i]);
    const hands = this.#hands(i, true);
    if (hands !== this.own[i].manner) this.#equip(i, hands);
    this.#pose(i);
    if (this.group[i].plan === 'ledge') {
      this.#stepBack(i);
      this.stats.sits++;
    }
  }

  /** Into a posture that suits the place, at once. */
  #pose(i) {
    const act = this.#pastime(i);
    if (this.actors.can(i, act)) this.actors.reset(i, this.actors.set[i], act, this.rng.float());
  }

  #placeChild(a, c, x, z, yaw) {
    this.x[c] = x + Math.cos(yaw) * HOLD.apart;
    this.z[c] = z - Math.sin(yaw) * HOLD.apart;
    this.yaw[c] = this.aimYaw[c] = yaw;
    this.y[c] = this.ground[c] = this.y[a];
  }

  // --- where a group goes -----------------------------------------------------------------------------------------

  #chooseGoal(rng, piece) {
    const { fields } = this.places;
    if (!fields.length || !piece) return -1;
    const {x,z,edge}=piece;const e=this.nav.edges[edge];if(!e)return -1;
    // Nearer places are more likely, but not the one people are standing in.
    const list = fields.map((f, k) => {
      const d = span(f.x - x, f.z - z);
      return /** @type {[number, number]} */ ([k, d < 60 || !Number.isFinite(Math.min(f.dist[e.a],f.dist[e.b])) ? 0 : 1 / (200 + d) ** 1.5]);
    });
    return list.some(([,w])=>w>0)?rng.weighted(list):-1;
  }

  #givePurpose(g, role=g.roleKind) {
    const prev=g.purpose?.target??null;
    g.purpose=this.purposePlanner.pick(g,role,prev,g.visitedCourt?'exit':null);
    if(g.visit?.phase==='exit'&&g.purpose?.exitGate)g.visit.exitGate=g.purpose.exitGate;
    g.next=null;
    if(g.purpose){
      g.goal=-1;g.purposeAfter=0;this.stats.purposeAssigned++;
      // Shortest exit may be behind a pilgrim. Reverse the existing lane coordinate and
      // let the normal walking/collision solver execute the turn (no relocation).
      if(g.purpose.kind==='court-exit'&&g.purpose.route.edges[0]?.forward!==(g.dir>0))this.#turnBack(g);
    }
    else {g.goal=g.visit?-1:this.#chooseGoal(g.rng,this.#pieceAt(g));g.purposeAfter=this.time+(g.visit?2:8+g.rng.range(0,4));this.stats.purposeNoRoute++;}
    return Boolean(g.purpose);
  }

  #dropPurposeForRetry(g) {
    g.purpose=null;g.goal=g.visit?-1:this.#chooseGoal(g.rng,this.#pieceAt(g));
    g.purposeAfter=this.time+(g.visit?2:8+g.rng.range(0,4));this.stats.purposeReplanAbandoned++;
  }

  // A temple visit has a bounded, ordinary off-route pause and a committed outbound route.
  // The visit state never moves bodies; all approaches, walk speeds and contacts use the existing solver.
  #beginCourtDwell(g) {
    g.visit={phase:'dwell',until:this.time+g.rng.range(8,14),mouthSeen:false,crossedGate:null,exitGate:null};
    g.purpose=null;g.goal=-1;g.next=null;g.purposeAfter=0;g.round=0;
    if(this.#findPlace(g,false)){this.stats.stays++;return;}
    this.#commitCourtExit(g);
  }

  #commitCourtExit(g) {
    if(g.visit?.phase==='exit')return;
    g.visit={phase:'exit',mouthSeen:false,crossedGate:null,exitGate:null};
    g.purpose=null;g.goal=-1;g.next=null;g.purposeAfter=0;g.round=0;
    if(g.mode!=='walk')this.#walkOn(g);
    // During a short actual gathering people move off the lane. Re-anchor only the logical
    // progress on the same known court edge, never the physical positions or a different route.
    const i=g.members[0], edge=this.nav.edges[g.edge];
    const near=this.nav.nearest(this.x[i],this.z[i],{maxDist:6,accept:e=>e===edge});
    if(near){g.s=g.dir>0?near.along:edge.length-near.along;}
    this.#givePurpose(g,KIND.COURT);
  }

  #outboundGate(g) {
    if(g.visit?.phase!=='exit')return null;
    const gate=this.gateFlow.gates.find(q=>q.edge===g.edge);if(!gate)return null;
    const e=this.nav.edges[g.edge],a=this.nav.nodes[e.a],b=this.nav.nodes[e.b];
    const outer=Math.hypot(a[0]-gate.mouth[0],a[1]-gate.mouth[1])<Math.hypot(b[0]-gate.mouth[0],b[1]-gate.mouth[1])?e.a:e.b;
    return (g.dir>0?e.b:e.a)===outer?gate:null;
  }

  #mouthClear(g,gate) {
    if(!gate)return true;
    if(g.visit.crossedGate===gate.id)return true;
    const i=g.members[0],x=this.x[i]-gate.mouth[0],z=this.z[i]-gate.mouth[1];
    const into=x*gate.dx+z*gate.dz, lateral=Math.abs(x*gate.dz-z*gate.dx);
    if(into>0.10)g.visit.mouthSeen=true;
    if(g.visit.mouthSeen && into < -0.12 && lateral+this.radius[i]<=gate.width/2+0.01){
      g.visit.crossedGate=gate.id;return true;
    }
    return false;
  }

  #courtExitComplete(g) {
    const gate=this.gateFlow.gates.find(q=>q.id===g.visit?.crossedGate);
    return !!gate&&g.members.every(i=>(this.x[i]-gate.mouth[0])*gate.dx+(this.z[i]-gate.mouth[1])*gate.dz< -this.radius[i]);
  }

  /** Side by side or in single file, and how the members stand to the first one. */
  #shape(g, people) {
    const walkers = people.filter((p) => p.manner !== 'held').length;
    const [inner, outer] = this.#strip(g.edge, g.dir, g.s, g.laneAim >= 0 ? 1 : -1);
    const wide = this.places.open[g.edge] ? 2 * outer : outer - inner;
    const hand = people.some((p) => p.manner === 'held');
    const centre=this.nav.pointOnEdge(g.edge,g.dir>0?g.s:this.nav.edges[g.edge].length-g.s);
    g.file = walkers > 1 && (this.gateFlow.edges.has(g.edge) || this.gateFlow.contains(centre.x,centre.z,1.2) || wide < (hand ? 2.6 : 1.9));
    // The others walk on the side where there is room: towards the middle of the way.
    const to = g.laneAim >= 0 ? -1 : 1;
    // A child takes up the place to the left of whoever leads it.
    const before = (p) => (p.manner === 'lead' && to < 0 ? HOLD.apart : 0);
    const behind = (p) => (p.manner === 'lead' && to > 0 ? HOLD.apart : 0);
    let end = behind(people[0]);
    let row = 0;
    let abreast = 1;
    g.slots = people.map((p, k) => {
      if (k === 0 || p.manner === 'held') return { lat: 0, lon: 0 };
      if (g.file) return { lat: 0, lon: -1.05 * ++row };
      let across = end + 0.74 + before(p);
      if (across > Math.max(1.6, wide - 0.5) || abreast === 3) {
        across = before(p);
        abreast = 0;
        row++;
      }
      abreast++;
      end = across + behind(p);
      return { lat: to * across + (row ? to * 0.2 : 0), lon: -1.0 * row - 0.12 * (k % 2) };
    });
    g.people = people;
  }

  /** Strip of the street where a lane is chosen: open ground is widest half-way between two ends. */
  #widest(edge, dir, s, side) {
    const { kind, length } = this.nav.edges[edge];
    return this.#strip(edge, dir, kind === 'area' ? length / 2 : s, side);
  }

  #strip(edge, dir, s, side) {
    const { length } = this.nav.edges[edge];
    const along = clamp(dir > 0 ? s : length - s, 0, length);
    return this.places.strip(edge, along, /** @type {1 | -1} */ (side * dir > 0 ? 1 : -1), this.stripAt);
  }

  /** Which part of the street to use. Left is positive, looking the way the group goes. @param {number} side 1, -1 or 0: either */
  #chooseLane(g, side) {
    const houses = this.places.houses[g.edge] * g.dir;
    if (side === 0) {
      side = g.rng.chance(0.5) ? 1 : -1;
      if (houses) side = houses; // nobody strolls along between the two carriageways
    }
    // Through gates and passages everybody keeps left.
    if (this.nav.edges[g.edge].kind === 'access') side = 1;
    // Stable two-way lane, enough wall room for a child held on the left.
    if (this.gateFlow.edges.has(g.edge)) { g.laneAim = 0.67; return 1; }
    let [inner, outer] = this.#widest(g.edge, g.dir, g.s, side);
    if (outer < 0.6 && !this.places.open[g.edge]) {
      const [a, b] = [inner, outer];
      [inner, outer] = this.#widest(g.edge, g.dir, g.s, -side);
      if (outer > b + 0.3) side = -side;
      else [inner, outer] = [a, b];
    }
    // On open ground most people walk near the lines, and those who stay somewhere stand further away from them.
    if (this.nav.edges[g.edge].kind === 'area') outer = Math.min(outer, 4.5);
    // On Grand Road along the houses, or at the edge of the carriageway; what stands between them are stalls.
    if (houses === side) {
      if (g.rng.chance(KERB)) outer = Math.min(outer, inner + EDGE);
      else inner = Math.max(inner, outer - FRONT);
    }
    g.laneAim = side * g.rng.range(Math.min(inner, outer), outer);
    return side;
  }

  /** Point on the way of a group, `ahead` metres further on; direction of travel in dx, dz. */
  #lanePoint(g, ahead) {
    let { edge, dir, lane } = g;
    let s = g.s + ahead;
    const mouth=this.#outboundGate(g);
    if (g.next && s > g.next.exit && (!mouth || g.visit.crossedGate===mouth.id)) {
      s = g.next.entry + s - g.next.exit;
      ({ edge, dir, lane } = g.next);
    }
    const { length } = this.nav.edges[edge];
    const { at } = this;
    this.#courseOf(edge, dir, s, lane, at);
    const q = this.nav.pointOnEdge(edge, dir > 0 ? s : length - s, this.edgeAt);
    const over = s < 0 ? s : s > length ? s - length : 0;
    // Never further out than the street is wide here.
    const outer = this.#strip(edge, dir, s, lane >= 0 ? 1 : -1)[1];
    // A committed visitor must walk through the clear core of the real mouth before a lateral branch turn.
    // Taper only the normal steering target, keep the native collision/step solver and physical body untouched.
    if(mouth&&g.visit.crossedGate!==mouth.id) {
      const t=clamp((s-(length-8))/6,0,1),safe=clamp(lane,-0.55,0.55);
      lane+=(safe-lane)*t;
    }
    const off = g.cross ? lane : clamp(lane, -outer, outer);
    at.x = q.x + at.dx * over + at.dz * off;
    at.z = q.z + at.dz * over - at.dx * off;
    return at;
  }

  /**
   * Direction of a lane at a place on an edge. Where the line bends, the direction turns over a stretch as long as the lane is
   * away from it; so the lane on the inner side of a bend gets shorter but never runs backwards.
   */
  #courseOf(edge, dir, s, lane, out) {
    const { nav, bendAt } = this;
    const { length } = nav.edges[edge];
    const w = Math.abs(lane) + 1;
    const a = nav.pointOnEdge(edge, dir > 0 ? s - w : length - s + w, bendAt);
    const ax = a.x;
    const az = a.z;
    const b = nav.pointOnEdge(edge, dir > 0 ? s + w : length - s - w, bendAt);
    const dx = b.x - ax;
    const dz = b.z - az;
    const l = span(dx, dz);
    if (l > 0.2) {
      out.dx = dx / l;
      out.dz = dz / l;
    } else {
      out.dx = b.dx * dir;
      out.dz = b.dz * dir;
    }
    return out;
  }

  /** Decide at the end of an edge where to go on, and where the way changes from one edge to the next. */
  #chooseNext(g) {
    const { nav, places } = this;
    const e = nav.edges[g.edge];
    const node = g.dir > 0 ? e.b : e.a;
    const { dx: tx, dz: tz } = this.#courseOf(g.edge, g.dir, e.length, g.lane, { dx: 0, dz: 1 });
    const list = nav.edgesAt(node);
    const field = g.goal >= 0 ? places.fields[g.goal] : null;
    if (g.round && this.time>(g.roundUntil??0)) { g.round=0; this.#givePurpose(g); }
    const options = [];
    let best = -1;
    let least = Infinity;
    for (const k of list) {
      const f = nav.edges[k];
      if (f.a === f.b) continue;
      const dir = f.a === node ? 1 : -1;
      const { dx: ux, dz: uz } = this.#courseOf(k, dir, 0, g.lane, { dx: 0, dz: 1 });
      const cos = tx * ux + tz * uz;
      const back = k === g.edge;
      if (places.shut[k] || (back && list.length > 1)) continue;
      if (k===this.queue?.gate.edge && dir===this.queue.gate.dir && g.roleKind!==KIND.COURT) continue;
      if (field) {
        const d = f.length + field.dist[nav.otherEnd(k, node)];
        if (d < least) {
          least = d;
          best = options.length;
        }
      }
      // Busy streets attract, dead ends do not, and most people go more or less straight on.
      const busy = this.#busyness(k);
      const dead = nav.degree(nav.otherEnd(k, node)) === 1 || k === this.queue?.gate.edge ? 0.12 : 1; // the gate is for those who queue
      const course = g.round ? this.#roundness(k, node) * g.round : 0;
      const water = g.shore && places.sea[k] ? 9 : 1;
      const [ex, ez] = nav.nodes[nav.otherEnd(k, node)];
      const pull = 1 + DRAWS * Math.max(0, this.#needAt(ex, ez));
      options.push([{ edge: k, dir, ux, uz, cos }, g.round ? Math.exp(5 * course) : Math.sqrt(busy + 0.004) * dead * water * pull * (cos > 0.5 ? 2 : cos > -0.5 ? 1 : 0.2)]);
    }
    if (!options.length) options.push([{ edge: g.edge, dir: -g.dir, ux: -tx, uz: -tz, cos: -1 }, 1]);
    let next=this.purposePlanner.next(g);
    let planned=next?options.find(([e])=>e.edge===next.edge&&e.dir===next.dir)?.[0]:null;
    if(g.purpose&&!planned&&g.purpose.attempts<3 && this.purposePlanner.replan(g,g.purpose)) {
      g.purpose.cursor=0;this.stats.purposeReplanned++;
      next=this.purposePlanner.next(g);planned=next?options.find(([e])=>e.edge===next.edge&&e.dir===next.dir)?.[0]:null;
    }
    if(g.purpose&&!planned&&g.purpose.attempts>=3)this.#dropPurposeForRetry(g);
    // A committed visit will retry its lawful route, never randomly walk onto another junction.
    if(g.visit&&!planned){if(g.purpose)this.#dropPurposeForRetry(g);g.next=null;return;}
    const pick=planned??(best>=0?options[best][0]:g.rng.weighted(options));

    // Keep to the same side of the street.
    const probe = { ...g, edge: pick.edge, dir: pick.dir, s: 3, rng: g.rng };
    const turnsBack = pick.edge === g.edge;
    const onto = places.houses[pick.edge] !== 0 && places.houses[g.edge] === 0;
    this.#chooseLane(probe, onto ? 0 : turnsBack ? (g.lane >= 0 ? -1 : 1) : g.lane >= 0 ? 1 : -1);
    if (g.shore && places.sea[pick.edge] * pick.dir === Math.sign(g.lane)) probe.laneAim = g.lane; // on along the water
    const [o1, o2] = [g.lane, probe.laneAim];
    // The two lanes cross before the corner on its inner side and behind it on the outer side.
    const sin = -(tx * pick.uz - tz * pick.ux); // left turns positive
    let exit = e.length;
    let entry = 0;
    const cut = Math.abs(sin) > 0.25 ? clamp((o1 * pick.cos - o2) / sin, -0.5 * e.length, 6) : 0;
    exit += cut;
    entry = clamp(cut * pick.cos + o1 * sin, -8, 0.5 * nav.edges[pick.edge].length);
    if (exit < g.s) {
      entry += g.s - exit;
      exit = g.s;
    }
    // At a physical gate the generic corner shortcut would steer sideways before reaching the opening.
    if(this.#outboundGate(g)){exit=e.length;entry=0;}
    g.next = { edge: pick.edge, dir: pick.dir, lane: probe.laneAim, exit, entry };
  }

  /** How far a way leads round the temple, from one of its ends: 1 straight clockwise, -1 the other way; less where it leads off the open ground round it. */
  #roundness(edge, node) {
    const { nav, places } = this;
    const [x, z] = places.temple;
    const [a, b] = [nav.nodes[node], nav.nodes[nav.otherEnd(edge, node)]];
    const from = Math.atan2(a[1] - z, a[0] - x);
    const turn = wrapYaw(Math.atan2(b[1] - z, b[0] - x) - from);
    const radius = (span(a[0] - x, a[1] - z) + span(b[0] - x, b[1] - z)) / 2;
    const on = nav.edges[edge].kind === 'area' && !places.court[edge];
    return clamp((turn * radius) / nav.edges[edge].length, -1, 1) - (on ? 0 : 1);
  }

  #busyness(edge) {
    this.busy ??= (() => {
      const sum = new Float32Array(this.nav.edges.length);
      for (const p of this.places.pieces) sum[p.edge] += p.people;
      return sum.map((v, i) => v / Math.max(1, this.nav.edges[i].length));
    })();
    return this.busy[edge];
  }

  /** The piece of way that a group is on. */
  #pieceAt(g) {
    const { length } = this.nav.edges[g.edge];
    return this.#pieceOf(g.edge, clamp(g.dir > 0 ? g.s : length - g.s, 0, length));
  }

  #pieceOf(edge, along) {
    this.firstPiece ??= (() => {
      const first = new Int32Array(this.nav.edges.length).fill(-1);
      this.places.pieces.forEach((p, k) => {
        if (first[p.edge] < 0) first[p.edge] = k;
      });
      return first;
    })();
    const { pieces } = this.places;
    let k = this.firstPiece[edge];
    if (k < 0) return null;
    while (k + 1 < pieces.length && pieces[k + 1].edge === edge && pieces[k].to < along) k++;
    return pieces[k];
  }

  #turnBack(g) {
    const { length } = this.nav.edges[g.edge];
    g.dir = -g.dir;
    g.s = length - clamp(g.s, 0, length);
    g.lane = -g.lane;
    g.laneAim = -g.laneAim;
    g.next = null;
    if(g.purpose){
      if(this.purposePlanner.replan(g,g.purpose)){g.purpose.cursor=0;this.stats.purposeReplanned++;}
      else if(g.purpose.attempts>=3)this.#dropPurposeForRetry(g);
    }
    else g.goal=-1;
    g.turnedAt = this.time;
    g.held = 0;
    g.cross = 0;
    g.waits = false;
    this.stats.turnedBack++;
  }

  /** Before the first of a group decides: its place on the network, breaks, conversations. `h`: seconds since the last time. */
  #lead(g, h) {
    const i = g.members[0];
    if(g.visit?.phase==='dwell'&&(this.time>=g.visit.until||g.mode==='walk')){this.#commitCourtExit(g);return;}
    if (g.mode === 'walk' && g.cross) {
      this.#crossing(g, i);
      return;
    }
    if (g.mode === 'walk') {
      // How far the first one has come along the street. Round a corner he walks past the end of the old way without ever
      // reaching it: there it is the distance walked that counts.
      const mouth=this.#outboundGate(g), cleared=this.#mouthClear(g,mouth);
      const at = this.#lanePoint(g, 0);
      const ahead = clamp((this.x[i] - at.x) * at.dx + (this.z[i] - at.z) * at.dz, -1, 1);
      const turning = g.next && g.s + 3 > g.next.exit && (!mouth||cleared);
      g.s += turning ? Math.max(ahead, 0.7 * Math.max(0, this.speed[i]) * h) : ahead;
      if(mouth&&!cleared)g.s=Math.min(g.s,this.nav.edges[g.edge].length);
      const k = Math.min(1, 2.5 * h);
      g.fx += (at.dx - g.fx) * k;
      g.fz += (at.dz - g.fz) * k;
      if(!g.round&&!g.purpose&&g.purposeAfter>0&&this.time>=g.purposeAfter)this.#givePurpose(g);
      if(this.purposePlanner.arrived(g,this.x[i],this.z[i])) {
        if(g.purpose.kind==='outer-court'){
          this.stats.purposeArrived++;g.visitedCourt=true;this.stats.purposeCourtArrived++;
          this.#beginCourtDwell(g);return;
        }
        if(g.purpose.kind==='court-exit'){
          // Only a physically observed outward mouth passage followed by an actually arrived whole
          // group can complete the visit. A graph edge transition alone is never an exit.
          if(this.#courtExitComplete(g)){
            this.stats.purposeArrived++;g.visitedCourt=false;g.roleKind=KIND.TEMPLE;
            this.stats.purposeCourtExited++;g.visit=null;g.kind=KIND.TEMPLE;
            this.#givePurpose(g);
          }
        }else{
          this.stats.purposeArrived++;
          if(this.#joinQueue(g)||this.#findPlace(g,false)) {g.purpose=null;g.goal=-1;g.purposeAfter=this.time+8;this.stats.stays++;return;}
          this.#givePurpose(g);
        }
      }
      if (!g.next && g.s > this.nav.edges[g.edge].length - 16) this.#chooseNext(g);
      if (g.next && g.s >= g.next.exit && (!mouth||cleared)) {
        const n = g.next;
        g.s = n.entry + g.s - n.exit;
        g.edge = n.edge;
        g.dir = n.dir;
        g.lane = g.laneAim = n.lane;
        g.next = null;
        g.kind = this.#pieceAt(g).kind;
        const field = this.places.fields[g.goal];
        if (!g.purpose && field && span(field.x - this.x[i], field.z - this.z[i]) < 45) {g.goal=-1;g.purposeAfter=this.time;}
        this.#shape(g, g.people);
      }
      if (this.time > g.looks) {
        if (this.places.sea[g.edge]) this.#alongSea(g);
        else this.#alongHouses(g, i);
      }
      // Update when the actual strip narrows within an edge, not just at a junction. A small hysteresis avoids dithering.
      const [inside,outside]=this.#strip(g.edge,g.dir,g.s,Math.sign(g.laneAim||1));
      const available=this.places.open[g.edge]?2*outside:outside-inside;
      const multi=g.people?.filter(p=>p.manner!=='held').length>1;
      const hand=g.people?.some(p=>p.manner==='held');
      if(multi && !g.file && (available < (hand?2.6:1.9) || this.gateFlow.contains(this.x[i],this.z[i],1.2)))this.#shape(g,g.people);
      const aside = (g.held ? 1.3 : Math.abs(g.laneAim) < Math.abs(g.lane) - 0.8 ? 0.6 : 0.35) * h;
      g.lane += clamp(g.laneAim - g.lane, -aside, aside);
      // Walking to and fro without getting on is as bad as standing.
      if (this.time > g.markAt) {
        const paced = this.time < g.markAt + 1 && this.aimSpeed[i] > 0.2 && span(this.x[i] - g.markX, this.z[i] - g.markZ) < 0.9;
        g.idles = paced ? g.idles + 1 : 0;
        [g.markX, g.markZ, g.markAt] = [this.x[i], this.z[i], this.time + 3];
      }
      // Somebody who cannot get on tries the middle of the way, which leads past everything that is fixed, or the kerb of
      // Grand Road; then goes back; and in the end stays for a while.
      if ((this.stuck[i] > 1.2 || g.idles > 0) && !g.held) {
        if (this.#noWayPast(i, g.fx, g.fz)) {
          this.stuck[i] = 0;
          this.#turnBack(g);
          return;
        }
        g.held = 1;
        const middle = this.places.houses[g.edge] ? this.#strip(g.edge, g.dir, g.s, Math.sign(g.laneAim || 1))[0] : 0;
        g.laneAim = Math.sign(g.laneAim || 1) * Math.min(Math.abs(g.laneAim), Math.max(0.3, middle));
      }
      if (this.stuck[i] > 5.5 || g.idles > 2) {
        this.stuck[i] = 0;
        g.idles = 0;
        if (++g.walls > 2 && !g.visit) {
          const here = g.members.filter((m) => this.adult[m] < 0).map((m) => [this.x[m], this.z[m], this.yaw[m]]);
          if (this.#offRoad(here, 0.3) && here.every(([x, z]) => this.#wayOf(x, z, true) < 0) && this.#take(g, 'ring', here, this.y[i])) return;
        }
        this.#turnBack(g);
      }
      if (this.stuck[i] <= 0 && g.idles === 0) g.held = 0;
      const walked = Math.max(0, this.speed[i]) * h;
      if (g.walls && g.rng.chance(0.02 * walked)) g.walls--;
      if (!g.visit && walked > 0 && g.rng.chance(CROSSES * walked) && this.#crossOver(g)) return;
      const need = this.#needAt(this.x[i], this.z[i]);
      if (!g.visit && walked > 0 && this.time > g.until + 14 * (1 - Math.max(0, need)) && g.rng.chance(PAUSE[g.kind] * this.#leisure(g) * this.#draw(g, i) * (need > 0 ? 1 + STOPS * need : Math.max(0.2, 1 + need)) * walked)) {
        if (this.#joinQueue(g) || this.#findPlace(g, false)) this.stats.stays++;
        else g.until = this.time - 10; // no room here; look again a little further on
      }
      return;
    }
    if (!g.post && (g.mode==='gather'||g.mode==='stay') &&
        g.members.some(m=>this.queue?.occupies(this.x[m],this.z[m],this.radius[m]) || this.gateFlow.contains(this.x[m],this.z[m],this.radius[m]) || !this.gateFlow.passageStandAllowed(this.x[m],this.z[m],this.radius[m]))) {
      this.#leave(g);return;
    }
    if (g.mode === 'gather') {
      if (g.members.every((m) => this.adult[m] >= 0 || this.mode[m] >= THERE)) {
        g.mode = 'stay';
        g.until = g.visit?.phase==='dwell' ? g.visit.until : g.rooted ? Infinity : this.time + g.rng.range(25, 150) * (g.plan === 'alone' || g.plan === 'portrait' ? 0.35 : g.plan === 'counter' ? 0.55 : 1);
      } else if (this.time > g.until) this.#leave(g); // somebody could not get there
      return;
    }
    if (g.mode === 'stay') {
      if (this.time > g.until) {
        if (g.rng.chance(this.#needAt(this.homeX[i], this.homeZ[i]) * LINGERS)) g.until = this.time + g.rng.range(15, 60);
        else this.#leave(g);
      } else if (this.time > g.nextTalk) {
        g.nextTalk = this.time + g.rng.range(5, 13);
        g.talker = g.rng.pick(g.members);
        for (const m of g.members) this.nextAct[m] = Math.min(this.nextAct[m], this.time + g.rng.range(0, 1.5));
      }
    }
  }

  /** Whoever comes past a yard turns into it the sooner the fewer people are there. */
  #draw(g, i) {
    const yard = g.kind === KIND.GATE && this.places.yards.length ? this.places.yardAt(this.x[i], this.z[i], 14) : null;
    return yard ? 0.4 + 7 * yard.lack : 1;
  }

  /** The water comes closer and draws back along the beach: those who walk beside it do the same, and the others stay dry. */
  #alongSea(g) {
    g.looks = this.time + 1.9;
    const side = this.places.sea[g.edge] * g.dir;
    if (!g.shore && (Math.sign(g.laneAim || g.lane) !== side || Math.abs(g.laneAim) < 12)) return;
    const out = Math.max(0.3, this.#sandAt(g, side, 4) - (g.shore || SURF[0]));
    if (g.shore || Math.abs(g.laneAim) > out) g.laneAim = side * out;
  }

  /** Houses and the walls of plots stand further forward than the map says in some places: there the lane gives way. */
  #alongHouses(g, i) {
    g.looks = this.time + 1.9;
    if (g.wishOn !== g.edge) {
      g.wishOn = g.edge;
      g.wish = Math.abs(g.laneAim);
    }
    const { length } = this.nav.edges[g.edge];
    const s = g.s + 4;
    if (g.held || g.wish < 2.5 || s > length || !this.world?.raycast) return;
    const side = Math.sign(g.laneAim);
    const q = this.nav.pointOnEdge(g.edge, g.dir > 0 ? s : length - s, this.edgeAt);
    const hit = this.world.raycast([q.x, this.y[i] + 0.6, q.z], [q.dz * g.dir * side, 0, -q.dx * g.dir * side], g.wish + 0.9, BUILT);
    g.laneAim = side * (hit ? Math.max(0.3, Math.min(g.wish, hit.dist - 0.9)) : g.wish);
  }

  /** Is there a house or the wall of a plot between two places? */
  #walled(ax, az, bx, bz, y) {
    const d = span(bx - ax, bz - az);
    return d > 0.6 && Boolean(this.world?.raycast?.([ax, y + 0.6, az], [bx - ax, 0, bz - az], d, BUILT));
  }

  /** Set out for the houses on the other side of Grand Road. */
  #crossOver(g) {
    const { nav, places } = this;
    const houses = places.houses[g.edge] * g.dir;
    const here = nav.edges[g.edge];
    if (!houses || g.lane * houses < 0 || g.next || g.s < 8 || here.length - g.s < 30) return false;
    const i = g.members[0];
    const mine = here.id.split('#')[0];
    const way = nav.nearest(this.x[i], this.z[i], { maxDist: 48, accept: (e) => Boolean(e.seg?.oneway) && isGrandRoad(e) && e.id.split('#')[0] !== mine });
    if (!way || places.houses[way.edge] === 0) return false;
    const { length } = nav.edges[way.edge];
    const q = nav.pointOnEdge(way.edge, way.along, this.edgeAt);
    const dir = q.dx * g.fx + q.dz * g.fz >= 0 ? 1 : -1;
    const s = dir > 0 ? way.along : length - way.along;
    if (s < 12 || length - s < 30) return false;
    const lane = ((this.x[i] - q.x) * q.dz - (this.z[i] - q.z) * q.dx) * dir;
    const side = places.houses[way.edge] * dir;
    if (lane * side > -8) return false;
    Object.assign(g, { edge: way.edge, dir, s, lane, next: null, cross: 1, waits: false, patience: 0, held: 0 });
    this.#chooseLane(g, side);
    this.#shape(g, g.people);
    return true;
  }

  /** Somewhere on the way across, as if they had set out a while ago. @returns {boolean} false: they are still to go, there is no room */
  #putAcross(g) {
    const { dx, dz } = this.#lanePoint(g, 0);
    const side = Math.sign(g.laneAim);
    const from = g.lane * side;
    const over = g.rng.range(4, Math.max(4, Math.abs(g.laneAim) - 2 - from));
    const l = span(0.4, 0.9);
    const [fx, fz] = [(dx * 0.4 + dz * side * 0.9) / l, (dz * 0.4 - dx * side * 0.9) / l];
    const adults = g.members.filter((m) => this.adult[m] < 0);
    const [x, z] = [this.x[adults[0]] + dz * side * over, this.z[adults[0]] - dx * side * over];
    const yaw = Math.atan2(fx, fz);
    const places = adults.map((m) => {
      const { lat, lon } = g.slots[g.members.indexOf(m)];
      const [px, pz] = [x + fz * lat + fx * lon, z - fx * lat + fz * lon];
      const c = this.child[m];
      const y = this.#freeSpot(px, pz, this.y[m], ADULT, g);
      return [px, pz, c < 0 ? y : y + 0 * this.#freeSpot(px + Math.cos(yaw) * HOLD.apart, pz - Math.sin(yaw) * HOLD.apart, y, ADULT, g)];
    });
    if (places.some(([, , y]) => !Number.isFinite(y))) return false;
    adults.forEach((m, k) => {
      [this.x[m], this.z[m], this.y[m]] = places[k];
      this.ground[m] = this.y[m];
      this.yaw[m] = this.aimYaw[m] = yaw;
      if (this.child[m] >= 0) this.#placeChild(m, this.child[m], this.x[m], this.z[m], yaw);
    });
    g.lane = (from + over) * side;
    [g.fx, g.fz] = [fx, fz];
    return true;
  }

  /** On the way across, looking for a gap in the traffic before each of the two carriageways. */
  #crossing(g, i) {
    const at = this.#lanePoint(g, 0);
    const { dx, dz } = at;
    const [ox, oz] = [this.x[i] - at.x, this.z[i] - at.z];
    g.s += clamp(ox * dx + oz * dz, -1, 1);
    const side = Math.sign(g.laneAim);
    // Metres from the line of the carriageway on the far side; grows from below zero.
    const c = (g.lane + ox * dz - oz * dx) * side;
    const apart = this.places.apart[g.edge];
    const half = this.nav.edges[g.edge].seg.width / 2;
    g.waits = false;
    if (g.cross < 3) {
      const kerb = g.cross === 1 ? -apart - half - 0.3 : -apart / 2 + 0.15;
      if (c > kerb + 1) g.cross++;
      else if (c > kerb - 0.5) {
        const [ux, uz] = [dz * side, -dx * side];
        g.patience ||= this.time + PATIENCE;
        if (this.time > g.patience || this.#gap(this.x[i], this.z[i], ux, uz, g.pace, half + 2)) {
          g.cross++;
          g.patience = 0;
        } else g.waits = true;
      }
    }
    const left = Math.abs(g.laneAim) - c;
    if (left < 1.4 || this.stuck[i] > 6) {
      g.cross = 0;
      g.waits = false;
      g.lane = c * side;
      return;
    }
    g.lane = (c + Math.min(2.4, left)) * side;
    const k = 0.25;
    g.fx += (dx * 0.4 + dz * side * 0.9 - g.fx) * k;
    g.fz += (dz * 0.4 - dx * side * 0.9 - g.fz) * k;
  }

  /** Would a vehicle come close to somebody who walks these metres in the direction (dx, dz)? */
  #gap(x, z, dx, dz, pace, way) {
    const { box } = this;
    for (let b = 0; b < this.boxes; b++) {
      if (span(box.vx[b], box.vz[b]) < STANDS) continue;
      if (this.#boxAhead(b, x, z, dx * pace - box.vx[b], dz * pace - box.vz[b], 0.9) < way / pace) return false;
    }
    return true;
  }

  #leave(g) {
    if (g.post) return;
    if(g.visit?.phase==='dwell'){this.#commitCourtExit(g);return;}
    this.#walkOn(g);
    if (!g.purpose && !g.round && g.rng.chance(0.4)) this.#turnBack(g);
    if(!g.purpose&&!g.round)this.#givePurpose(g);
  }

  /** Off the way of a vehicle, all of them, whatever they were doing. */
  #giveWay(g) {
    this.#pickUp(g);
    g.rooted = false;
    for (const m of g.members) {
      const { rig, manner, wrapped } = this.own[m];
      if (manner === 'paper') this.own[m] = this.library.set(rig, 'plain', wrapped);
    }
    this.stats.gaveWay++;
    this.#walkOn(g);
  }

  /** Get going again, from wherever everybody stands or sits. */
  #walkOn(g) {
    g.mode = 'walk';
    g.until = this.time;
    for (const m of g.members) {
      if (this.adult[m] >= 0) continue;
      this.mode[m] = g.plan === 'ledge' && this.mode[m] === THERE ? OFF : WALK;
      this.actors.ask(m, ACT.idle);
      if (this.actors.manner(m) !== this.own[m].manner) this.#takeUp(m, this.own[m].manner);
      this.stuck[m] = 0;
    }
  }

  // --- staying somewhere -------------------------------------------------------------------------------------------

  /** Find a place to stay near the way of a group. `now`: they are to be there at once; `spot`: the place, if there is one already. */
  #findPlace(g, now, spot = null) {
    if(g.visit?.phase==='exit'||g.visit?.phase==='inbound')return false;
    const { rng, kind } = g;
    const adults = g.members.filter((m) => this.adult[m] < 0);
    const n = adults.length;
    const sand = kind === KIND.BEACH || kind === KIND.CALM_BEACH;
    const e = this.nav.edges[g.edge];
    const i = g.members[0];
    if (this.places.quietDistance(this.x[i], this.z[i]) < CALM || e.kind === 'steps' || e.kind === 'access') return false;
    if (this.places.houses[g.edge] * g.dir * g.laneAim < 0) return false; // in the middle of Grand Road
    const sits = (act) => g.members.every((m) => this.#able(m, act) && CHARACTERS[this.character[m]] !== 'small_girl');
    g.tea = g.sees = g.prays = false;
    g.shooter = -1;
    if (!spot && !sand && n <= 2 && g.members.length === n && rng.chance(SITS[kind] ?? 0) && sits(ACT.sit)) {
      const spots = this.#ledgeFor(g, n, now);
      if (spots) return this.#take(g, 'ledge', spots, g.spotY);
    }
    if (!spot && !sand && n <= 3 && rng.chance(BUYS[kind] ?? 0)) {
      const spots = this.#counterFor(g, adults);
      if (spots) return this.#take(g, 'counter', spots, g.spotY);
    }
    const hand = g.members.length > n;
    const circle = (hand ? RING_HAND : RING)[n];
    const yard = sand ? null : this.places.yardAt(this.x[i], this.z[i], now ? 0 : 12);
    const open = this.places.open[g.edge] === 1 || yard !== null;
    const sight = sand ? null : this.#sightFrom(g, i, open);
    const tree = !spot && open && !sand && n > 1 && rng.chance(SHADE) && sits(ACT.ground) ? this.#treeNear(g, i) : null;
    const rail = !spot && open && sight && !tree && rng.chance(LEANS) ? this.#railNear(g, i) : null;
    const down = !tree && !rail && open && !sand && n > 1 && rng.chance(sight ? SITS_DOWN : 0.14) && sits(ACT.ground);
    for (let t = 0; t < 5; t++) {
      const at = spot ? { ...spot, start: rng.float() * TAU, back: 0 } : tree ? this.#underTree(rng, tree) : rail ? { x: rail.x - Math.sin(this.#overRail(rail)), z: rail.z - Math.cos(this.#overRail(rail)), start: 0, back: 0 } : yard ? this.#inYard(rng, yard, i, now && t === 0) : this.#besideWay(g, n, circle, now, sand, down);
      if (at === undefined) return false;
      if (at === null) continue;
      const { x: cx, z: cz, start } = at;
      const y = this.walls.standAt(cx, cz, this.y[i]);
      if (!Number.isFinite(y) || (!sand && (!open || tree || yard) && this.#walled(this.x[i], this.z[i], cx, cz, y))) continue;
      g.spotY = y;

      const spots = [];
      let plan;
      g.sees = g.prays = false;
      // What there is to look at: the sea, or the temple.
      const view = sand ? SEAWARD : sight ? Math.atan2(sight.x - cx, sight.z - cz) : NaN;
      if (rail) {
        plan = 'view';
        g.sees = g.prays = true;
        const yaw = this.#overRail(rail);
        const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
        const [mid, away] = [rng.range(-rail.along, rail.along), AT_RAIL + 0.12 * t];
        for (const off of this.#abreast(adults, 0.66)) {
          spots.push([rail.x + c * (mid + off) - s * away, rail.z - s * (mid + off) - c * away, wrapYaw(yaw + rng.range(-0.3, 0.3))]);
        }
      } else if (tree || down || ((sand ? y > WAVES : !open && kind === KIND.STATION) && n > 1 && rng.chance(sand ? 0.5 : 0.35) && sits(ACT.ground))) {
        plan = 'ground';
        if (Number.isFinite(view) && rng.chance(OPENS)) this.#arc(spots, cx, cz, n, (hand ? SITTING_HAND : SITTING)[n], view);
        else this.#circle(spots, cx, cz, n, (hand ? SITTING_HAND : SITTING)[n], start, n === 2 && !hand ? 0.5 : 0.75);
      } else if ((sand || (sight && open)) && n > 1 && rng.chance(PORTRAITS) && adults.some((m) => this.#photographs(m))) {
        plan = 'portrait';
        this.#portrait(g, adults, spots, cx, cz, wrapYaw(view + Math.PI + rng.range(-0.25, 0.25)));
      } else if (n === 1) {
        plan = !sand && !open && sits(ACT.squat) && rng.chance(SQUATS) ? 'squat' : 'alone';
        // With the back to the wall, or looking at what there is to see.
        g.sees = sand || (Boolean(sight) && plan === 'alone' && rng.chance(0.6));
        g.prays = g.sees && !sand;
        const yaw = g.sees ? view + rng.range(-0.5, 0.5) : open ? rng.float() * TAU : at.back + rng.range(-0.7, 0.7);
        spots.push([cx, cz, wrapYaw(yaw)]);
      } else if (Number.isFinite(view) && rng.chance(sand ? 0.55 : LOOK_ON)) {
        plan = 'view';
        g.sees = true;
        g.prays = !sand;
        const yaw = wrapYaw(view + rng.range(-0.25, 0.25));
        const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
        // Side by side, more than three of them in two rows.
        const front = n > 3 ? Math.ceil(n / 2) : n;
        [adults.slice(0, front), adults.slice(front)].forEach((row, r) => this.#abreast(row, ABREAST).forEach((off) => {
          const [left, back] = [off + 0.3 * r, 0.9 * r + rng.range(0, 0.2)];
          spots.push([cx + c * left - s * back, cz - s * left - c * back, wrapYaw(yaw + rng.range(-0.25, 0.25))]);
        }));
      } else {
        plan = 'ring';
        if (open && Number.isFinite(view) && rng.chance(OPENS)) this.#arc(spots, cx, cz, n, circle, view);
        else if (n === 2 && !hand && rng.chance(ANGLE)) this.#circle(spots, cx, cz, n, 1.3 * circle, start, 0.5);
        else this.#circle(spots, cx, cz, n, circle, start, 1);
      }
      if (open && !spots.every(([x, z]) => this.#aside(x, z) && !this.#behindRail(x, z))) continue;
      if (!this.#offRoad(spots, KERBSIDE - 0.02, adults)) continue;
      if (this.#fits(g, adults, spots, y)) return this.#take(g, plan, spots, y);
    }
    return false;
  }

  /** What can be looked at from where a group is: a gate close by, or the temple above its wall. */
  #sightFrom(g, i, open) {
    const [x, z] = [this.x[i], this.z[i]];
    if (this.places.court[g.edge]) return this.sights.at(-1) ?? null;
    return this.sights.find((q) => span(q.x - x, q.z - z) < (open ? q.reach : Math.min(q.reach, 110))) ?? null;
  }

  #railNear(g, i) {
    const list = this.fronts?.near(this.x[i], this.z[i], RAILS, 'rails') ?? [];
    return list.length ? g.rng.pick(list) : null;
  }

  #treeNear(g, i) {
    const list = this.fronts?.near(this.x[i], this.z[i], SHADY, 'trees') ?? [];
    return list.length ? g.rng.pick(list) : null;
  }

  /** On the ground in the shade of a tree. */
  #underTree(rng, tree) {
    const a = rng.float() * TAU;
    const d = rng.range(1.5, 2.4);
    return { x: tree.x + Math.sin(a) * d, z: tree.z + Math.cos(a) * d, start: rng.float() * TAU, back: 0 };
  }

  /** Somewhere in a yard, not too far away. @param {boolean} here where they are */
  #inYard(rng, yard, i, here) {
    const start = rng.float() * TAU;
    if (here) return { x: this.x[i], z: this.z[i], start, back: 0 };
    const [x, z] = rng.pick(yard.spots);
    if (span(x - this.x[i], z - this.z[i]) > 26) return null;
    return { x: x + rng.range(-1.4, 1.4), z: z + rng.range(-1.4, 1.4), start, back: 0 };
  }

  /**
   * Beside the way that a group is on. `edge`: on open ground rather at the wall along it.
   * @returns {{x: number, z: number, start: number, back: number} | null | undefined} the middle of them, where the first one
   *   stands as seen from there, and which way one looks with the back to the wall; null: not there; undefined: nowhere here
   */
  #besideWay(g, n, circle, now, sand, edge = false) {
    const { rng, kind } = g;
    const i = g.members[0];
    const e = this.nav.edges[g.edge];
    const open = this.places.open[g.edge] === 1;
    const half = this.places.drives[g.edge];
    const ahead = now ? 0 : rng.range(3, 9);
    if (g.s + ahead > e.length - 2) return undefined;
    const side = g.laneAim >= 0 ? 1 : -1;
    const [, outer] = this.#strip(g.edge, g.dir, g.s + ahead, side);
    // Streets must stay passable.
    if (outer * (open ? 2 : 1) < 1.5 && !(kind === KIND.LANE && outer > 1.1)) return undefined;
    const { lane } = g;
    const from = n > 1 ? 0.55 : 0.1;
    const roomy = !open && (this.places.grand[g.edge] === 1 || kind === KIND.STATION); // the ground beside Grand Road, a forecourt
    let start = rng.float() * TAU;
    let off;
    if (open) off = now && Math.abs(lane) > WAY ? lane : rng.range(Math.min(1, WAY / outer), 1) * Math.min(outer, 9) * side;
    else if (roomy) off = side * (outer - from - rng.range(0, FRONT - 1.5));
    else {
      // Between the carriageway and the houses; two people along the street where there is no room for a ring.
      const s = g.s + ahead;
      const room = this.places.toHouses(g.edge, g.dir > 0 ? s : e.length - s, /** @type {1 | -1} */ (side * g.dir), half + FRONT) - half - KERBSIDE;
      const reach = n > 1 && room > 2 * circle ? circle : 0;
      if (room < 0 || (reach === 0 && n > 2)) return now ? undefined : null;
      off = side * (half + KERBSIDE + reach + rng.range(0, Math.min(1.6, room - 2 * reach)));
      if (reach === 0) start = NaN;
    }
    g.lane = off;
    const at = this.#lanePoint(g, ahead);
    g.lane = lane;
    let { x, z } = at;
    const { dx, dz } = at;
    if (Number.isNaN(start)) start = Math.atan2(dx, dz);
    // Away from the middle of the street, seen from it.
    const [ox, oz] = [dz * side, -dx * side];
    if (edge) {
      const wall = this.world?.raycast?.([x, this.y[i] + 1.3, z], [ox, 0, oz], EDGEWISE, BUILT)?.dist ?? 0;
      const to = wall - SITTING[n] - rng.range(0.7, 1.6);
      if (to > 0) {
        x += ox * to;
        z += oz * to;
      }
    }
    if (roomy && this.places.houses[g.edge] * g.dir === side) {
      // How far the houses really are away differs from place to place.
      const back = Math.abs(off) - 7.5;
      const wall = this.world?.raycast?.([x - ox * back, this.y[i] + 1.3, z - oz * back], [ox, 0, oz], 26, BUILT)?.dist;
      if (wall > 2) {
        const to = wall - back - rng.range(0.7, FRONT - 1) - from;
        x += ox * to;
        z += oz * to;
      }
    }
    if (kind === KIND.STATION && !open) {
      // All over the forecourt, as far as the building.
      const wall = this.world?.raycast?.([x, this.y[i] + 1.3, z], [ox, 0, oz], 27, BUILT)?.dist ?? 9;
      const to = rng.range(0, Math.max(0, wall - 1.3 - from));
      x += ox * to;
      z += oz * to;
    }
    if (sand && rng.chance(TO_WATER)) {
      // Down to the water, or a few steps into it.
      const [sx, sz] = [Math.sin(SEAWARD), Math.cos(SEAWARD)];
      const down = Math.max(0, Math.min(45, this.#dry(x, z, this.y[i], sx, sz)) + (rng.chance(WADES) ? rng.range(0.5, SHALLOWS) : -rng.range(1, SPLASH)));
      x += sx * down;
      z += sz * down;
    }
    return { x, z, start, back: Math.atan2(-ox, -oz) };
  }

  /** Are these places so far from every carriageway, and those of the children who are held there? */
  #offRoad(spots, least, adults = null) {
    const { places } = this;
    return spots.every(([x, z, yaw], k) => {
      if (places.besideRoad(x, z, least) < least) return false;
      if (!adults || this.child[adults[k]] < 0) return true;
      return places.besideRoad(x + Math.cos(yaw) * HOLD.apart, z - Math.sin(yaw) * HOLD.apart, least) >= least;
    });
  }

  /** The same for a place before goods or a seat, looked up once. */
  #beside(spot) {
    return (spot.road ??= this.places.besideRoad(spot.x, spot.z)) >= AT_GOODS;
  }

  /** Is there such a posture for this one, if need be after putting down what he carries? */
  #able(i, act) {
    return this.actors.can(i, act) || (this.belongings.stands(this.thing[i]) && this.library.set(this.own[i].rig, 'plain')[ACTS[act]] !== undefined);
  }

  /** What somebody carried stands beside him, or where there is room, while he sits. */
  #putDown(i) {
    const { plan, spotY } = this.group[i];
    const yaw = this.spotYaw[i];
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    let [x, y, z] = [this.x[i], this.y[i], this.z[i]];
    for (const [side, ahead] of plan === 'ledge' ? BESIDE_FEET : BESIDE) {
      const [px, pz] = [this.spotX[i] + c * side + s * ahead, this.spotZ[i] - s * side + c * ahead];
      const py = this.walls.standAt(px, pz, spotY);
      if (!Number.isFinite(py) || !this.#waitingPlace(px,pz,0.45)) continue;
      [x, y, z] = [px, py, pz];
      break;
    }
    if(this.#waitingPlace(x,z,0.45)) this.belongings.rest(this.thing[i], x, y, z, yaw);
  }

  /** Can this one hold a telephone up? */
  #photographs(m) {
    const { rig, manner } = this.own[m];
    return manner === 'plain' && (rig === 'man' || rig === 'woman') && this.child[m] < 0 && this.belongings.roomy;
  }

  /** One takes the picture, the others stand side by side before him with their backs to the sight. `yaw`: where they look. */
  #portrait(g, adults, spots, cx, cz, yaw) {
    g.shooter = g.rng.pick(adults.filter((m) => this.#photographs(m)));
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const others = adults.filter((m) => m !== g.shooter);
    const at = this.#abreast(others, 0.6);
    for (const m of adults) {
      if (m === g.shooter) spots.push([cx + s * 2.6, cz + c * 2.6, wrapYaw(yaw + Math.PI)]);
      else spots.push([cx + c * at[others.indexOf(m)], cz - s * at[others.indexOf(m)], yaw]);
    }
  }

  /** Side by side: metres to the left of the middle of the row, for each of them. A child stands to the left of whoever holds its hand. */
  #abreast(row, gap) {
    let end = 0;
    const at = row.map((m) => {
      const here = end;
      end += gap + (this.child[m] >= 0 ? HOLD.apart : 0);
      return here;
    });
    return at.map((left) => left - (end - gap) / 2);
  }

  /** Free places before goods near a group, side by side. */
  #counterFor(g, adults) {
    const { fronts, x, z } = this;
    const i = g.members[0];
    let list = this.counters.filter((q) => span(q.x - x[i], q.z - z[i]) < SHOPPING);
    if (fronts) list.push(...fronts.near(x[i], z[i], SHOPPING));
    if (g.rng.chance(SERVED)) {
      const shops = list.filter((q) => q.manned);
      if (shops.length) list = shops;
    }
    const from = g.rng.int(0, Math.max(0, list.length - 1));
    for (let t = 0; t < Math.min(list.length, 7); t++) {
      const a = list[(from + t) % list.length];
      if (!this.#beside(a) || !Number.isFinite(this.#freeSpot(a.x, a.z, a.y, ADULT, g, 0.42))) continue;
      const spots = [[a.x, a.z, a.yaw]];
      const side = g.rng.chance(0.5) ? 1 : -1;
      for (const s of [side, -side]) {
        const b = spots.length < adults.length ? fronts?.beside(a, s) : null;
        if (b && this.places.besideRoad(b.x, b.z) >= AT_GOODS) spots.push([b.x, b.z, b.yaw]);
      }
      if (spots.length < adults.length || !this.#fits(g, adults, spots, a.y)) continue;
      if (fronts && !fronts.open(x[i], z[i], a.x, a.z, a.y)) continue;
      g.spotY = a.y;
      g.front = a.kind ?? 'shop';
      g.tea = a.kind === 'tea';
      g.prays = a.kind === 'shrine';
      return spots;
    }
    return null;
  }

  /** On open ground, does somebody standing here leave the ways across it free, and the queue? */
  #aside(x, z) {
    return this.gateFlow.standAllowed(x,z,SEATED) && this.nav.nearest(x, z, { maxDist: WAY }) === null && !this.queue?.near(x, z, 1.5);
  }

  #circle(out, cx, cz, n, r, start, share) {
    for (let k = 0; k < n; k++) {
      const a = start + (k / n) * TAU * share;
      out.push([cx + Math.sin(a) * r, cz + Math.cos(a) * r, a + Math.PI]);
    }
  }

  /** Part of a ring as wide as if it were a whole one of radius r, open in the direction `view`. */
  #arc(out, cx, cz, n, r, view) {
    const wide = r * (Math.sin(Math.PI / n) / Math.sin((Math.PI * ARC) / n));
    const from = out.length;
    // Its middle lies where the middle of the ring would be.
    this.#circle(out, cx + Math.sin(view) * 0.6 * wide, cz + Math.cos(view) * 0.6 * wide, n, wide, view + Math.PI - ((n - 1) / n) * Math.PI * ARC, ARC);
    for (let k = from; k < out.length; k++) out[k][2] = wrapYaw(out[k][2] + GLANCE * angleDelta(view, out[k][2]));
  }

  #fits(g, adults, spots, y) {
    return spots.every(([x, z, yaw], k) => {
      const m = adults[k];
      if (!Number.isFinite(this.#freeSpot(x, z, y, this.radius[m], g, 0.42))) return false;
      if (spots.some(([a, b], q) => q < k && span(a - x, b - z) < 0.5)) return false;
      const c = this.child[m];
      if (c < 0) return true;
      const [kx, kz] = [x + Math.cos(yaw) * HOLD.apart, z - Math.sin(yaw) * HOLD.apart];
      if (spots.some(([a, b], q) => q !== k && span(a - kx, b - kz) < 0.45)) return false;
      return Number.isFinite(this.#freeSpot(kx, kz, y, this.radius[c], g));
    });
  }

  /**
   * Verandahs and steps to sit on beside a piece of way, looked for once: the place in front of each where one stands and
   * turns round. @returns {Array<{x: number, z: number, y: number, yaw: number, height: number, s: number, side: number}>}
   */
  #ledgesOf(piece) {
    const known = this.ledges.get(piece.index);
    if (known) return known;
    const list = [];
    const { kind } = this.nav.edges[piece.edge];
    if (kind === 'street' || kind === 'path') {
      const q = { x: 0, z: 0, dx: 1, dz: 0 };
      for (let s = piece.from + 0.36; s < piece.to; s += LEDGE_STEP) {
        this.nav.pointOnEdge(piece.edge, s, q);
        for (const side of /** @type {(1 | -1)[]} */ ([1, -1])) {
          const [, outer] = this.places.strip(piece.edge, s, side, this.stripAt);
          const [ox, oz] = [q.dz * side, -q.dx * side];
          const [x, z] = [q.x + ox * outer, q.z + oz * outer];
          if (!this.walls.knows(x, z)) return []; // not loaded yet: look again another time
          const y = this.walls.floorAt(x, z);
          const edge = Number.isFinite(y) ? this.walls.ledge(x, z, y, ox, oz, 3.4) : null;
          if (edge) list.push({ x: edge.x - ox * 0.42, z: edge.z - oz * 0.42, y, yaw: Math.atan2(-ox, -oz), height: edge.height, s, side });
        }
      }
    }
    this.ledges.set(piece.index, list);
    return list;
  }

  /** Free places on a ledge or a bench near a group, for one or two next to each other. `now`: they need not walk there. */
  #ledgeFor(g, n, now) {
    const piece = this.#pieceAt(g);
    const i = g.members[0];
    const reach = !this.places.open[g.edge] ? 11 : now ? 45 : 26; // seats are few and far between on open ground
    const list = [...this.#ledgesOf(piece), ...(this.fronts?.near(this.x[i], this.z[i], reach, 'seats') ?? [])];
    const from = g.rng.int(0, Math.max(0, list.length - 1));
    for (let t = 0; t < list.length; t++) {
      const a = list[(from + t) % list.length];
      const b = n === 1 ? a : list.find((q) => Math.abs(q.height - a.height) < 0.04 && Math.abs(span(q.x - a.x, q.z - a.z) - 0.7) < 0.12 && Math.abs(angleDelta(q.yaw, a.yaw)) < 0.1);
      if (!b || span(a.x - this.x[i], a.z - this.z[i]) > reach) continue;
      const spots = n === 1 ? [a] : [a, b];
      if (!spots.every((q) => this.#beside(q) && Number.isFinite(this.#freeSpot(q.x, q.z, q.y, ADULT, g)))) continue;
      if (a.kind === 'bench' && !this.fronts.open(this.x[i], this.z[i], a.x, a.z, a.y)) continue; // in somebody's yard
      g.seat = a.height > 0.47 ? ACT.sit_high : ACT.sit;
      g.spotY = a.y;
      return spots.map((q) => [q.x, q.z, q.yaw]);
    }
    return null;
  }

  #waitingPlace(x,z,r=0.22) {
    return this.gateFlow.standAllowed(x,z,r) && this.gateFlow.passageStandAllowed(x,z,r) && !this.queue?.occupies(x,z,r);
  }

  #take(g, plan, spots, y) {
    if(g.visit?.phase==='exit'||g.visit?.phase==='inbound')return false;
    if (spots.some(([x, z]) => this.places.quietDistance(x, z) < CALM)) return false;
    const adults = g.members.filter((m) => this.adult[m] < 0);
    if (!spots.every(([x,z,yaw],k) => {
      const m=adults[k],child=this.child[m];
      return this.#waitingPlace(x,z,Math.max(this.radius[m],plan==='ground'||plan==='squat'?SEATED:ADULT)+0.12) &&
        (child<0 || this.#waitingPlace(x+Math.cos(yaw)*HOLD.apart,z-Math.sin(yaw)*HOLD.apart,this.radius[child]));
    })) return false;
    const [[x, z]] = spots;
    const home = this.places.yardAt(x, z) ? { x, z } : this.#lanePoint(g, 0);
    for (const m of g.members) [this.homeX[m], this.homeZ[m]] = [home.x, home.z];
    g.plan = plan;
    g.mode = 'gather';
    g.arrived = false;
    g.spotY = y;
    // Time enough to get there; whoever fails goes on.
    g.until = this.time + 12 + (2 * span(spots[0][0] - this.x[adults[0]], spots[0][1] - this.z[adults[0]])) / g.pace;
    g.nextTalk = 0;
    adults.forEach((m, k) => {
      [this.spotX[m], this.spotZ[m], this.spotYaw[m]] = spots[k];
      this.mode[m] = APPROACH;
      this.stuck[m] = 0;
      this.nextAct[m] = 0;
      if (this.bounds < this.bound.length) this.bound[this.bounds++] = m;
    });
    return true;
  }

  // --- the queue at the gate ---------------------------------------------------------------------------------------

  /** @param {number[][]} line through the gate, from outside to inside */
  #queueAt(line) {
    const { nav } = this;
    const [mouth, inner] = [line[0], line.at(-1)];
    const l = span(mouth[0] - inner[0], mouth[1] - inner[1]);
    const way = nav.nearest((mouth[0] + inner[0]) / 2, (mouth[1] + inner[1]) / 2, { maxDist: 2, accept: (e) => e.kind === 'access' });
    if (!way || l < 1) return null;
    const [a] = nav.edges[way.edge].line;
    const dir = span(a[0] - mouth[0], a[1] - mouth[1]) < l / 2 ? 1 : -1;
    return new Queue({ x: mouth[0], z: mouth[1], outX: (mouth[0] - inner[0]) / l, outZ: (mouth[1] - inner[1]) / l, edge: way.edge, dir });
  }

  /** Keep the queue going: people come, move up and go in. */
  #runQueue() {
    const { queue, player } = this;
    if (!queue) return;
    const d = span(queue.gate.x - player.x, queue.gate.z - player.z);
    if (d > FAR - 25) return;
    if (!queue.laid) {
      if (!queue.lay(this.walls, (x,z,r)=>this.gateFlow.standAllowed(x,z,r), (x,z,tx,tz,r)=>this.gateFlow.approachAllowed(x,z,tx,tz,r))) return;
      // Ways that lead right through the line are no ways any more.
      for (const { x, z } of queue.rows) {
        for (let way; (way = this.nav.nearest(x, z, { maxDist: 0.8, accept: (e) => e.kind === 'area' && !this.gateFlow.edgeTouches(e), closed: (_, k) => this.places.shut[k] === 1 })); ) this.places.shut[way.edge] = 1;
      }
    }
    if (queue.rows.length < 8) return;
    // Longer and shorter in the course of minutes.
    queue.length = Math.min(queue.room, Math.round((58 + 13 * Math.sin(this.time / 170 + 1)) * Math.min(1.25, Math.sqrt(this.density))));
    // Nobody saw where they came from: the player was far away.
    if (queue.taken < queue.length * 0.5 && this.time >= queue.retry) queue.filling = true;
    while (queue.filling) {
      if (queue.taken >= queue.length) queue.filling = false;
      else if (this.#newInQueue()) queue.failed = 0;
      else if (++queue.failed > (this.filled ? 4 : 40)) {
        // Somebody stands there: the line moves on meanwhile.
        Object.assign(queue, { filling: false, failed: 0, retry: this.time + 5 });
      } else if (this.filled) break;
      if (this.filled) break;
    }
    // As many come as go in, one group after the other.
    if (!queue.filling && this.time >= queue.retry && queue.taken < 0.9 * queue.length && this.rng.chance(JOINS) && !this.#newInQueue()) queue.retry = this.time + 5;
    if (this.time < queue.next || queue.filling || queue.taken < 12) return;
    const first = this.group[queue.line[0]];
    const i = queue.line[0];
    if (!this.walls.knows(this.lineX[i],this.lineZ[i]) || !this.walls.knows(this.x[i],this.z[i])) return;
    if (span(this.lineX[i] - this.x[i], this.lineZ[i] - this.z[i]) > 1) return;
    queue.next = this.time + this.rng.range(4, 9) + first.members.length;
    this.stats.admitted += first.members.length;
    this.#quit(first);
    // Through the gate: from where the first one stands, onto the way that leads in.
    const { gate } = queue;
    Object.assign(first, { edge: gate.edge, dir: gate.dir, lane: 0.67, next: null, goal: -1, kind: KIND.COURT, until: this.time + 30, held: 0 });
    first.laneAim = first.lane;
    first.s = -((this.x[i] - gate.x) * gate.outX + (this.z[i] - gate.z) * gate.outZ);
    first.plan = 'ring';
    first.roleKind=KIND.COURT;first.visitedCourt=false;first.visit={phase:'inbound'};this.#givePurpose(first,KIND.COURT);
    this.#walkOn(first);
    this.#shape(first, first.people);
  }

  /** Somebody at the end of the line who was there before the player came. */
  #newInQueue() {
    const { queue } = this;
    const rng = new Rng(this.seed, 'queue', this.stats.spawned, this.rng.int(0, 1 << 30));
    const g = this.#makeGroup(KIND.TEMPLE, rng);
    const people = compose(rng, KIND.TEMPLE);
    if (this.population + people.length > this.capacity) return false;
    g.people = people;
    g.slots = people.map(() => ({ lat: 0, lon: 0 }));
    g.pace = paceOf(rng, people, KIND.TEMPLE);
    g.edge = queue.gate.edge;

    const end = queue.rows[Math.min(queue.rows.length - 1, queue.last + 1)];
    if (this.filled) {
      if (span(end.x - this.player.x, end.z - this.player.z) < 30 && this.#seen(end.x, end.z)) return false;
      g.slowly = true;
    }
    if(!this.walls.knows(end.x,end.z))return false;
    const y = this.walls.floorAt(end.x, end.z);
    if (!Number.isFinite(y)) return false;
    g.spotY = y;
    this.groups.add(g);
    for (const p of people) this.#enter(p, g, rng, end.x, y, end.z, end.yaw);
    this.#joinHands(g, people);
    if (!this.#standInLine(g)) { this.#dismiss(g); return false; }
    // Somebody who has just come up, or passes by, may be standing there.
    if (g.members.some((i) => this.adult[i] < 0 && !this.#roomInLine(i))) {
      this.#dismiss(g);
      return false;
    }
    for (const i of g.members) {
      if (this.adult[i] >= 0) continue;
      this.spotX[i] = this.lineX[i];
      this.spotZ[i] = this.lineZ[i];
      this.spotYaw[i] = this.lineYaw[i];
      this.#jump(i);
    }
    this.#indexNew(g);
    return true;
  }

  /** Is nobody else where person i, and the child he leads, are to stand in the line? */
  #roomInLine(i) {
    const [x, z, yaw, g] = [this.lineX[i], this.lineZ[i], this.lineYaw[i], this.group[i]];
    const c = this.child[i];
    return !this.#taken(x, z, this.radius[i], g, 0.02, CLOSE) && (c < 0 || !this.#taken(x + Math.cos(yaw) * HOLD.apart, z - Math.sin(yaw) * HOLD.apart, this.radius[c], g, 0.02, CLOSE));
  }

  /** People on their way to the temple go to the end of the queue, if it is not too long for them. */
  #joinQueue(g) {
    if(g.visit)return false;
    const { queue } = this;
    if (!queue?.laid || g.kind !== KIND.TEMPLE || queue.filling || queue.taken + g.members.length > queue.length) return false;
    const end = queue.rows[Math.min(queue.rows.length - 1, queue.last)];
    const i = g.members[0];
    if (span(end.x - this.x[i], end.z - this.z[i]) > 26) return false;
    if (!this.#standInLine(g, true)) return false;
    for (const m of g.members) if (this.adult[m] < 0) this.mode[m] = APPROACH;
    return true;
  }

  #standInLine(g, approach = false) {
    const adults=g.members.filter(m=>this.adult[m]<0);
    const pair=i=>this.child[i]>=0, odd=i=>this.look[i]/65536;
    const proposed=this.queue.preview([...this.queue.line,...adults],pair,odd);
    if (!proposed || proposed.taken>this.queue.length) return false;
    for (const {i,x,z,yaw} of proposed.spots) {
      if (!this.walls.knows(x,z) || !this.gateFlow.standAllowed(x,z,this.radius[i])) return false;
      const child=this.child[i];
      if(child>=0&&(!this.walls.knows(x+Math.cos(yaw)*HOLD.apart,z-Math.sin(yaw)*HOLD.apart)||!this.gateFlow.standAllowed(x+Math.cos(yaw)*HOLD.apart,z-Math.sin(yaw)*HOLD.apart,this.radius[child])))return false;
      if(approach&&adults.includes(i)&&!this.gateFlow.approachAllowed(this.x[i],this.z[i],x,z,this.radius[i]+(child>=0?HOLD.apart:0)))return false;
    }
    g.mode='queue';g.plan='queue';
    for(const m of adults){this.stuck[m]=this.nextAct[m]=0;this.queue.line.push(m);}
    this.#lineUp();
    return true;
  }

  /** Leave the queue. */
  #quit(g) {
    const { queue } = this;
    queue.line = queue.line.filter((m) => this.group[m] !== null && this.group[m] !== g);
    this.#lineUp();
  }

  /** Somebody in the line cannot get to his place: whoever comes after him but stands nearer to it goes first. */
  #changePlaces(i) {
    const { line, side } = this.queue;
    const off = (a) => span(this.lineX[i] - this.x[a], this.lineZ[i] - this.z[a]);
    const a = line.indexOf(i);
    let b = -1;
    let least = off(i) - 0.2;
    for (let k = a + 1; k < line.length; k++) {
      const d = off(line[k]);
      if (d < least) {
        least = d;
        b = k;
      }
    }
    if (b < 0) return;
    const j = line[b];
    line[a] = j;
    line[b] = i;
    const [mine, his] = [side.get(i), side.get(j)];
    side.set(i, his).set(j, mine);
    if(!this.#lineUp()) {line[a]=i;line[b]=j;side.set(i,mine).set(j,his);this.#lineUp();}
  }

  #lineUp() {
    return this.queue.arrange((i) => this.child[i] >= 0, (i) => this.look[i] / 65536, (i, x, z, yaw) => {
      this.lineX[i] = x;
      this.lineZ[i] = z;
      this.lineYaw[i] = yaw;
    });
  }

  /** Move up when there is room in front, not for every few centimetres. */
  #moveUp(i) {
    if(!this.walls.knows(this.lineX[i],this.lineZ[i])){
      this.spotX[i]=this.x[i];this.spotZ[i]=this.z[i];this.spotYaw[i]=this.yaw[i];
      this.aimSpeed[i]=0;return;
    }
    const gap = span(this.lineX[i] - this.x[i], this.lineZ[i] - this.z[i]);
    if (this.mode[i] === THERE) {
      if (gap < 0.32 + (0.35 * this.look[i]) / 65536 || this.time < this.patience[i]) return;
      this.mode[i] = APPROACH;
      this.actors.ask(i, ACT.idle);
      this.nextAct[i] = 0;
    } else if (this.stuck[i] > 1 && gap < 3 && this.gateFlow.standAllowed(this.x[i],this.z[i],this.radius[i]+(this.child[i]>=0?HOLD.apart:0))) {
      // No way through at the moment: wait like everybody else.
      this.mode[i] = THERE;
      this.stuck[i] = 0;
      this.patience[i] = this.time + 1.5 + (2 * this.look[i]) / 65536;
      this.#changePlaces(i);
      return;
    }
    this.spotX[i] = this.lineX[i];
    this.spotZ[i] = this.lineZ[i];
    this.spotYaw[i] = this.lineYaw[i];
  }

  /** What somebody who stays has in his hands next: his telephone, a glass of tea, or what he came with. `now`: has been here for some time */
  #hands(i, now = false) {
    const g = this.group[i];
    const { rig, manner } = this.own[i];
    if (manner !== 'plain' && SEATED_PLANS.has(g.plan) && this.belongings.stands(this.thing[i])) return 'plain';
    if (manner !== 'plain' || g.post) return manner;
    if (g.plan === 'portrait') return g.shooter === i ? 'phone' : manner;
    if (g.tea && this.actors.can(i, ACT.browse)) return this.library.sets.has(`${rig}/cup`) ? 'cup' : manner;
    if (this.actors.manner(i) === 'cup') return 'cup';
    const holds = this.actors.manner(i) === 'phone';
    if (holds) return g.rng.chance(PUTS_AWAY) ? manner : 'phone';
    const often = PHONES[g.plan] ?? 0;
    const able = often > 0 && (rig === 'man' || rig === 'woman') && this.child[i] < 0 && this.belongings.roomy && g.talker !== i;
    return able && g.rng.chance(now ? often / (often + PUTS_AWAY) : often) ? 'phone' : manner;
  }

  /** Take something out, or put away what is in the hands. */
  #takeUp(i, manner) {
    const own = this.own[i];
    if (manner !== own.manner && this.thing[i] < 0) {
      this.thing[i] = this.belongings.give(i, own.rig, manner);
      if (this.thing[i] < 0) return;
    }
    this.actors.change(i, manner === own.manner ? own : this.library.set(own.rig, manner, own.wrapped));
    if (manner === 'cup') this.#turnAway(i);
  }

  /** The same at once, for somebody who is only just being put there. @returns {boolean} done? */
  #equip(i, manner) {
    const { rig, wrapped } = this.own[i];
    if (manner === 'plain') {
      this.actors.reset(i, this.library.set(rig, manner, wrapped), ACT.idle, this.rng.float());
      this.#putDown(i);
      return true;
    }
    const thing = this.belongings.give(i, rig, manner);
    if (thing < 0) return false;
    this.belongings.drop(this.thing[i]);
    this.thing[i] = thing;
    this.actors.reset(i, this.library.set(rig, manner), ACT.idle, this.rng.float());
    if (manner === 'cup') {
      this.#turnAway(i);
      this.yaw[i] = this.aimYaw[i] = this.spotYaw[i];
    }
    return true;
  }

  /** With the glass in the hand one turns away from the stall, and to whoever is there too. */
  #turnAway(i) {
    const { members, rng } = this.group[i];
    const other = members.find((m) => m !== i && this.adult[m] < 0);
    const side = other === undefined ? (rng.chance(0.5) ? 1 : -1) : Math.sign(angleDelta(Math.atan2(this.spotX[other] - this.spotX[i], this.spotZ[other] - this.spotZ[i]), this.spotYaw[i])) || 1;
    this.spotYaw[i] = wrapYaw(this.spotYaw[i] + side * rng.range(1.2, other === undefined ? 2.4 : 1.7));
  }

  /** For the next ten seconds or so. */
  #occupy(i) {
    const { rng } = this.group[i];
    // Whoever speaks moves his hands now and then; to stand in another way takes others longer.
    this.nextAct[i] = this.time + (this.group[i].talker === i ? rng.range(7, 18) : rng.range(12, 34));
    const hands = this.#hands(i);
    if (hands === this.actors.manner(i)) this.actors.ask(i, this.#pastime(i));
    else {
      this.#takeUp(i, hands);
      this.nextAct[i] = this.time + (hands === 'plain' ? 0.8 : rng.range(2, 6));
    }
  }

  /** What to do while staying. */
  #pastime(i) {
    const g = this.group[i];
    const { rng } = g;
    const own = g.acts?.[g.members.indexOf(i)];
    if (own) return rng.pick(own);
    if (g.post && !g.post.home) return g.post.acts ? rng.pick(g.post.acts) : g.post.act ?? (g.post.kind === 'shrine' && rng.chance(PRAYS) ? ACT.namaste : this.#waits(i));
    switch (this.actors.manner(i)) {
      case 'phone':
        return g.plan === 'portrait' ? ACT.photo : g.sees && rng.chance(0.4) ? ACT.photo : rng.chance(0.3) ? ACT.call : ACT.idle;
      case 'cup':
        return rng.chance(0.55) ? ACT.sip : g.talker === i && rng.chance(0.6) ? ACT.talk : ACT.idle;
      default:
    }
    if (this.actors.manner(i) === 'plain' && rng.chance(g.prays ? PRAYS : g.plan === 'queue' ? 0.07 : 0)) return ACT.namaste;
    switch (g.plan) {
      case 'portrait':
        return this.#oneOf(POSES, i);
      case 'squat':
        return ACT.squat;
      case 'ledge':
        if (g.seat === ACT.sit_high) return ACT.sit_high;
        return g.members.length > 1 && g.talker === i ? ACT.sit_talk : ACT.sit;
      case 'ground':
        return ACT.ground;
      case 'queue':
        return rng.chance(0.14) ? ACT.talk : this.#waits(i);
      case 'counter': {
        const act = rng.pick(AT[g.front] ?? AT.shop);
        return act === WAITING ? this.#waits(i) : act;
      }
      case 'alone':
        return this.#waits(i);
      default:
        if (g.talker === i && (g.plan === 'ring' || rng.chance(0.5))) return g.sees && rng.chance(4 * POINTS) ? ACT.point : rng.chance(POINTS / 2) ? ACT.point : rng.chance(0.5) ? ACT.talk : ACT.talk2;
        return this.#waits(i);
    }
  }

  /** One of the ways to stand about; with others, often with the head turned to whoever speaks. */
  #waits(i) {
    const { rng, talker, members } = this.group[i];
    if (members.length > 1 && talker !== i && rng.chance(LISTENS)) {
      const to = talker >= 0 && members.includes(talker) ? talker : members.find((m) => m !== i && m !== this.child[i]);
      const turn = to === undefined ? 0 : angleDelta(Math.atan2(this.spotX[to] - this.spotX[i], this.spotZ[to] - this.spotZ[i]), this.spotYaw[i]);
      const act = turn > 0 ? ACT.aside_l : ACT.aside_r;
      if (Math.abs(turn) > ASKANCE && this.actors.can(i, act)) return act;
    }
    return this.#oneOf(WAITS, i);
  }

  #oneOf(list, i) {
    const able = list.filter(([act]) => this.actors.can(i, act));
    return able.length ? this.group[i].rng.weighted(able) : ACT.idle;
  }

  /** The last step onto a ledge is taken backwards. */
  #stepBack(i) {
    const yaw = this.spotYaw[i];
    this.x[i] = this.spotX[i] - Math.sin(yaw) * 0.27;
    this.z[i] = this.spotZ[i] - Math.cos(yaw) * 0.27;
  }

  // --- sellers ---------------------------------------------------------------------------------------------------

  /** Where somebody sells from a mat: in market streets and towards the beach, not on Grand Road, which has been cleared of stalls. */
  #sellers() {
    const out = [];
    const { pieces, open, grand } = this.places;
    pieces.forEach((p, k) => {
      if (p.kind !== KIND.MARKET || open[p.edge] || grand[p.edge]) return;
      const e = this.nav.edges[p.edge];
      if (e.kind !== 'street' || e.seg?.cls === 'trunk' || this.places.quietDistance(p.x, p.z) < 80) return;
      const rng = new Rng(this.seed, 'seller', e.id, k);
      if (!rng.chance(0.24)) return;
      out.push({ piece: p, side: rng.chance(0.5) ? 1 : -1, act: ACT.vend_ground, rng, x: p.x, z: p.z, yaw: 0, given: false, group: null, failed: 0, bad: false, again: 0 });
    });
    return out;
  }

  /** Two guards beside the gate and two further out, all with their eyes on the people. */
  #guards({ x, z, outX, outZ }) {
    const yaw = Math.atan2(outX, outZ);
    return [[1.6, 2.9, 0.25], [1.9, -3, -0.3], [17, 6.5, 0.9], [27, -7.5, -0.8]].map(([out, left, turn], k) => ({
      x: x + outX * out + outZ * left, z: z + outZ * out - outX * left, yaw: wrapYaw(yaw + turn), given: false, fixed: true, role: 'guard', rng: new Rng(this.seed, 'guard', k),
      group: null, failed: 0, bad: false, again: 0,
    }));
  }

  #manPosts() {
    const { player } = this;
    let more = 3; // at a time
    for (const list of [this.posts, this.doorsteps.around(player.x, player.z)]) {
      for (const post of list) {
        if (post.group || post.bad) continue;
        const d = span(post.x - player.x, post.z - player.z);
        if (d > (post.door ? KEEPS : post.home ? HOME : FAR - 10) || (this.filled && (d < 12 || this.time < post.again))) continue;
        if (!this.walls.knows(post.x, post.z)) continue;
        const { x, z } = post.door ?? post;
        if (this.filled && d < (post.door ? DIM : 95) && this.#seen(x, z)) {
          post.again = this.time + 2;
          continue;
        }
        if (post.home) this.#comeHome(post);
        else this.#openPost(post);
        if (this.filled && --more === 0) return;
      }
    }
  }

  /** People before their house. */
  #comeHome(post) {
    const scene = this.doorsteps.arrange(post, (x, z, y, low) => this.#waitingPlace(x,z,low?SEATED:ADULT) ? this.#freeSpot(x, z, y, low ? SEATED : ADULT) : NaN);
    if (!scene || this.population + scene.people.length > this.capacity - SPARE) {
      post.again = this.time + 4;
      if (!scene && ++post.failed > 5) post.bad = true;
      return;
    }
    const g = this.#makeGroup(KIND.LANE, post.rng.fork('home'));
    const { rng } = g;
    g.post = post;
    g.slowly = this.filled;
    g.mode = 'stay';
    g.until = Infinity;
    g.edge = post.piece.edge;
    g.spotY = scene.y;
    g.acts = scene.people.map(({ acts }) => acts?.map((name) => ACT[name]) ?? null);
    this.groups.add(g);
    for (const p of scene.people) {
      const i = this.#enter(p, g, rng, p.x, scene.y, p.z, wrapYaw(p.yaw));
      this.homeX[i] = Infinity;
      [this.spotX[i], this.spotZ[i], this.spotYaw[i]] = [p.x, p.z, this.yaw[i]];
      this.mode[i] = THERE;
      if (p.low) this.radius[i] = this.child[i] < 0 && this.radius[i] < ADULT ? this.radius[i] + 0.1 : SEATED;
      if (p.lays) {
        const { name, ahead } = p.lays;
        this.#lay(g, name, { x: p.x + Math.sin(p.yaw) * ahead, y: scene.y, z: p.z + Math.cos(p.yaw) * ahead, yaw: wrapYaw(p.yaw) }, { ...p.lays, tag: 'wares' });
      }
    }
    for (const i of g.members) {
      this.#pose(i);
      this.nextAct[i] = this.time + rng.range(4, 20);
    }
    post.group = g;
    this.openPosts.add(post);
    this.#indexNew(g);
  }

  #openPost(post) {
    const rng = post.rng.fork('open');
    let place = post.given || post.fixed ? { x: post.x, z: post.z, yaw: post.yaw } : null;
    if (!place) {
      const { edge, from, to } = post.piece;
      const kerb = this.places.drives[edge];
      const outer = this.places.toHouses(edge, (from + to) / 2, post.side, kerb + 3);
      const least = kerb + MAT_ROOM;
      if (kerb === 0 || outer + 0.35 < least) {
        post.bad = true; // no room beside the carriageway
        return;
      }
      const q = this.nav.pointOnEdge(edge, (from + to) / 2, { x: 0, z: 0, dx: 1, dz: 0 });
      const [ox, oz] = [q.dz * post.side, -q.dx * post.side];
      const yaw = Math.atan2(-ox, -oz);
      // As close to the houses as there is room.
      for (let off = outer + 0.35; off > Math.max(outer - 1.2, least) && !place; off -= 0.15) {
        const [x, z] = [q.x + ox * off, q.z + oz * off];
        const y = this.#freeSpot(x, z, this.walls.floorAt(x, z), 0.3);
        if (Number.isFinite(y) && Number.isFinite(this.#freeSpot(x - ox * 0.62, z - oz * 0.62, y, 0.3)) && Number.isFinite(this.#freeSpot(x - ox * 1.2, z - oz * 1.2, y, ADULT))) place = { x, z, yaw };
      }
    }
    if (place && !this.#waitingPlace(place.x,place.z,SEATED+0.12)) { post.again=this.time+8; return; }
    if (place && this.places.besideRoad(place.x, place.z, 0.1) < 0.1) {
      post.bad = true;
      return;
    }
    let y = place ? (post.y ?? this.walls.floorAt(place.x, place.z)) : NaN;
    const close = post.given ? AT_WORK : 0;
    if (post.sure && this.#taken(place.x, place.z, ADULT, null, 0.1, close)) y = NaN;
    else if (place && !post.sure) y = this.#freeSpot(place.x, place.z, y, ADULT, null, 0.1, close);
    if (!Number.isFinite(y) || this.population + 1 > this.capacity) {
      post.again = this.time + 3;
      if (++post.failed > 6 && post.piece) post.bad = true;
      return;
    }
    const g = this.#makeGroup(KIND.MARKET, rng);
    const able = (c) => c.manner === 'plain' && (post.acts ?? [post.act]).every((act) => act === undefined || this.library.set(c.rig, 'plain')[ACTS[act]] !== undefined);
    const name = rng.weighted(post.role ? casting(post.role, 'fixed', (c) => c.manner === 'plain') : casting('vendor', `seller ${post.acts ?? post.act}`, able));
    g.post = post;
    g.slowly = Boolean(post.door);
    g.mode = 'stay';
    g.plan = 'post';
    g.until = Infinity;
    g.edge = post.piece?.edge ?? 0;
    g.spotY = y;
    this.groups.add(g);
    const i = this.#enter({ name, manner: 'plain' }, g, rng, place.x, y, place.z, place.yaw);
    this.homeX[i] = Infinity;
    [this.spotX[i], this.spotZ[i], this.spotYaw[i]] = [place.x, place.z, place.yaw];
    this.mode[i] = THERE;
    this.actors.reset(i, this.actors.set[i], post.act !== undefined && this.actors.can(i, post.act) ? post.act : ACT.idle, rng.float());
    post.group = g;
    this.openPosts.add(post);
    if (post.act === ACT.vend_ground || post.act === ACT.squat) this.radius[i] = SEATED;
    if (post.act === ACT.vend_ground && !post.bare) {
      const at = { x: place.x + Math.sin(place.yaw) * SEAT, y, z: place.z + Math.cos(place.yaw) * SEAT, yaw: place.yaw };
      this.#lay(g, `thing_${rng.pick(WARES)}_${rng.int(0, 1)}`, at, { wide: MAT.width, deep: MAT.depth, high: 0.3, tag: 'wares' });
    }
    this.#indexNew(g);
  }

  // --- one person ------------------------------------------------------------------------------------------------

  /** Where to, and how fast: several times a second. */
  #decide(i, dt) {
    const g = this.group[i];
    if (g.mode === 'queue') this.#moveUp(i);
    if (this.mode[i] === BACK || this.mode[i] === OFF) return;
    // Sellers do not leave their goods, and no vehicle comes to where people queue.
    const way = g.post || g.mode === 'queue' ? -1 : this.#inWay(i);
    if (this.mode[i] === THERE) {
      this.minds[i] = way < 0 ? 0 : this.minds[i] + dt;
      if (this.minds[i] <= NOTICES) {
        if (this.#letsBy(i, dt)) return;
        this.aimSpeed[i] = 0;
        this.aimYaw[i] = this.spotYaw[i];
        if (this.time >= this.nextAct[i] && g.mode !== 'walk' && Math.abs(angleDelta(this.yaw[i], this.spotYaw[i])) < 0.12) this.#occupy(i);
        return;
      }
      this.#giveWay(g);
    }
    const mode = this.mode[i];
    this.minds[i] = 0;
    if (mode === OFF) return; // down from the ledge first
    let gx;
    let gz;
    let pace = g.pace;
    let slack = 0; // how close to the goal is close enough
    if (mode === APPROACH) {
      gx = this.spotX[i] - this.x[i];
      gz = this.spotZ[i] - this.z[i];
      const d = span(gx, gz);
      if ((d < 0.14 || (d < 0.45 && this.stuck[i] > 0.8)) &&
          (g.mode!=='queue'||this.gateFlow.standAllowed(this.x[i],this.z[i],this.radius[i]+(this.child[i]>=0?HOLD.apart:0)))) {
        this.mode[i] = g.plan === 'ledge' ? BACK : THERE;
        if (g.plan !== 'ledge' && g.plan !== 'queue') [this.spotX[i], this.spotZ[i]] = [this.x[i], this.z[i]];
        this.aimSpeed[i] = 0;
        this.aimYaw[i] = this.spotYaw[i];
        this.stuck[i] = 0;
        return;
      }
      pace = Math.min(pace, 0.3 + 0.9 * d);
      slack = d;
    } else if (g.members[0] === i) {
      const at = this.#lanePoint(g, g.cross ? 0.8 : 1.8 + 1.1 * pace);
      gx = at.x - this.x[i];
      gz = at.z - this.z[i];
      if (g.waits && way < 0) {
        // At the edge of the carriageway, looking across.
        this.aimSpeed[i] = 0;
        this.aimYaw[i] = Math.atan2(gx, gz);
        return;
      }
      // Nobody walks at the same speed all the time.
      pace *= 1 + 0.05 * Math.sin(this.time * 0.31 + this.look[i]);
      // Wait for the others.
      let behind = 0;
      for (const m of g.members) behind = Math.max(behind, span(this.x[m] - this.x[i], this.z[m] - this.z[i]));
      if (behind > 3.5) pace *= behind > 7 ? 0 : 0.6;
    } else {
      const lead = g.members[0];
      const slot = g.slots[g.members.indexOf(i)];
      const { lat } = slot;
      const lon = slot.lon + (g.file ? 0.5 : 1) * DRIFT * Math.sin(this.time * (0.21 + 0.14 * ((this.look[i] % 89) / 89)) + this.look[i]);
      // Beside the first one as the way goes, not as he happens to look.
      const { fx, fz } = g;
      const ex = this.x[lead] + fz * lat + fx * lon - this.x[i];
      const ez = this.z[lead] - fx * lat + fz * lon - this.z[i];
      const ahead = ex * fx + ez * fz;
      pace = clamp(Math.max(this.aimSpeed[lead], 0) + 0.9 * ahead, 0, 1.35 * g.pace + 0.1);
      gx = ex + fx * 1.9;
      gz = ez + fz * 1.9;
      if (span(ex, ez) > 3) {
        gx = ex;
        gz = ez;
        pace = 1.35 * g.pace;
      } else if (this.aimSpeed[lead] > 0.3 && this.speed[lead] < 0.6 * this.aimSpeed[lead]) {
        // In the way of the first one, who would like to go faster: on before him, and aside.
        const s = Math.sin(this.aimYaw[lead]);
        const c = Math.cos(this.aimYaw[lead]);
        const mine = this.child[i];
        const his = this.child[lead];
        const side = this.#rightBefore(i, lead, s, c) || this.#rightBefore(mine, lead, s, c) || this.#rightBefore(i, his, s, c) || this.#rightBefore(mine, his, s, c);
        if (side !== 0) {
          gx = s + c * side;
          gz = c - s * side;
          pace = Math.max(0.8, this.aimSpeed[lead]);
        }
      }
      // Nobody waits for the others on the way of a vehicle, or turns back to them there.
      if (way >= 0 && !g.waits && pace < g.pace) {
        gx = fx;
        gz = fz;
        ({ pace } = g);
      }
    }
    // Ordinary walking lanes can be offset from graph centers into the reserved queue row.
    // Let actual walkers leave that footprint using a short, known, physically clear sidestep.
    // This does not change their goal, queue membership, collisions, or admission clock.
    if(g.mode==='walk' && this.queue?.laid && this.queue.rows.length) {
      const x=this.x[i],z=this.z[i],child=this.child[i],r=this.radius[i]+(child>=0?HOLD.apart:0);
      const d=span(gx,gz),q=this.queue;
      if(d>0.15&&(q.occupies(x,z,r)||q.occupies(x+gx/d*.8,z+gz/d*.8,r))) {
        let row=null,near=Infinity;
        for(const a of q.rows){const l=span(a.x-x,a.z-z);if(l<near){near=l;row=a;}}
        if(row) {
          const nx=Math.cos(row.yaw),nz=-Math.sin(row.yaw),tx=Math.sin(row.yaw),tz=Math.cos(row.yaw);
          const side=(x-row.x)*nx+(z-row.z)*nz>=0?1:-1;
          let best=null,score=Infinity;
          for(const offset of [1.15+r,1.55+r,1.95+r])for(const ahead of [0,.6,-.6]) {
            const a=row.x+nx*side*offset+tx*ahead,b=row.z+nz*side*offset+tz*ahead;
            if(q.occupies(a,b,r)||!this.walls.knows(a,b)||!this.gateFlow.standAllowed(a,b,r)||!this.#roomAt(i,a,b)||this.#manned(i,a,b))continue;
            const length=span(a-x,b-z);if(length<.15||length>3)continue;
            const cost=length-.25*((a-x)*gx+(b-z)*gz)/d;
            if(cost<score){score=cost;best=[a,b];}
          }
          if(best){gx=best[0]-x;gz=best[1]-z;pace=Math.min(g.pace,.9);slack=span(gx,gz);}
        }
      }
    }
    // In the modelled gateway, anticipate an approaching feet-only player before contact; never force a step or bypass walls.
    if(g.mode==='walk' && this.player.state==='foot') {
      const refuge=this.gateFlow.passingPlace(this.x[i],this.z[i],this.player,this.radius[i],this.child[i]>=0);
      if(refuge && span(refuge.x-this.x[i],refuge.z-this.z[i])>0.12 && this.#roomAt(i,refuge.x,refuge.z) && !this.#manned(i,refuge.x,refuge.z)) {
        gx=refuge.x-this.x[i];gz=refuge.z-this.z[i];pace=Math.min(g.pace,0.9);slack=span(gx,gz);
      }
    }
    const d = span(gx, gz);
    const stays = d < 1e-6 || pace < 0.03;
    if (way >= 0) this.backUntil[i] = 0;
    // Two who meet between a vehicle and a wall: not both at the same time.
    else if (!stays && this.stuck[i] > TIRED * (1 + (this.look[i] & 1)) && this.time > this.backUntil[i]) this.#backOut(i, gx / d, gz / d);
    const back = this.time < this.backUntil[i];
    const aside = way < 0 ? null : this.#refuge(i, way, stays ? 0 : gx / d, stays ? 0 : gz / d, g.waits ? 0 : pace);
    this.hurries[i] = aside ? 1 : 0;
    if (aside || back) {
      const ax = this.asideX[i] - this.x[i];
      const az = this.asideZ[i] - this.z[i];
      const a = Math.max(span(ax, az), 1e-6);
      if (aside) pace = clamp(1.3 * g.pace, 0.95, 1.5);
      this.#steer(i, ax / a, az / a, pace, a, 0);
    } else if (stays) {
      this.aimSpeed[i] = 0;
      return;
    } else this.#steer(i, gx / d, gz / d, pace, slack, way >= 0 || this.stuck[i] > TIRED ? 0 : this.time < this.asideUntil[i] + WARNED ? 2 : 1);
    // Wanting to walk and not getting anywhere.
    if (pace > 0.2 && Math.abs(this.speed[i]) < 0.1 && this.actors.free(i)) this.stuck[i] += dt;
    else this.stuck[i] = Math.max(0, this.stuck[i] - 2 * dt);
  }

  /** Does a player who wants to walk on push against person i, and get nowhere? */
  #holdsUp(i) {
    const { player: p } = this;
    if (i < 0) return false;
    return playerIntentConflict(p,this.x[i],this.z[i],this.radius[i],PLAYER_RADIUS);
  }

  /**
   * Somebody who stays there takes a step aside for a player whom he holds up, and stays on there. Not those who sell, queue or sit
   * on a ledge; and nobody for whom there is no room beside him: he stands where he is, and the player has to go round.
   */
  #letsBy(i, dt) {
    const g = this.group[i];
    const c = this.child[i];
    this.asked[i] = g.post || g.mode === 'queue' || g.mode === 'walk' || g.plan === 'ledge' || !(this.#holdsUp(i) || this.#holdsUp(c)) ? 0 : this.asked[i] + dt;
    if (this.asked[i] <= ASKED) return false;
    this.asked[i] = 0;
    const { player: p, places } = this;
    const want = span(p.wantX, p.wantZ);
    const [s, k] = [p.wantX / want, p.wantZ / want];
    const [dx, dz] = [this.x[i] - p.x, this.z[i] - p.z];
    const along = dx * s + dz * k;
    const left = dx * k - dz * s;
    const clear = this.radius[i] + PLAYER_RADIUS + LETS_BY + (c >= 0 ? HOLD.apart : 0);
    const kerb = Math.min(KERBSIDE, places.besideRoad(this.x[i], this.z[i], KERBSIDE));
    let least = Infinity;
    for (const on of ONWARD) {
      for (const side of [1, -1]) {
        const cost = span(side * clear - left, on);
        const [x, z] = [p.x + s * (along + on) + k * side * clear, p.z + k * (along + on) - s * side * clear];
        if (cost >= least || places.besideRoad(x, z, kerb) < kerb || places.quietDistance(x, z) < CALM || !this.#waitingPlace(x,z,this.radius[i]+(c>=0?HOLD.apart:0)) || !this.#roomAt(i, x, z) || this.#manned(i, x, z)) continue;
        least = cost;
        [this.spotX[i], this.spotZ[i]] = [x, z];
      }
    }
    if (least === Infinity) return false;
    const { rig, manner, wrapped } = this.own[i];
    if (manner === 'paper') this.own[i] = this.library.set(rig, 'plain', wrapped);
    this.mode[i] = APPROACH;
    this.stuck[i] = 0;
    this.nextAct[i] = 0;
    this.actors.ask(i, ACT.idle);
    if (this.actors.manner(i) !== this.own[i].manner) this.#takeUp(i, this.own[i].manner);
    if (this.bounds < this.bound.length) this.bound[this.bounds++] = i;
    this.stats.letBy++;
    return true;
  }

  /** Does a stand right before b, who goes in the direction (s, c)? 0: no; else half a metre to the side on which he is. */
  #rightBefore(a, b, s, c) {
    if (a < 0 || b < 0) return 0;
    const dx = this.x[a] - this.x[b];
    const dz = this.z[a] - this.z[b];
    const on = dx * s + dz * c;
    const beside = dx * c - dz * s;
    return on > 0 && on < 1.3 && Math.abs(beside) < 0.6 ? (beside >= 0 ? 0.6 : -0.6) : 0;
  }

  /** The vehicle on whose way somebody is, he or the child he holds by the hand, or -1. */
  #inWay(i) {
    if (this.boxes === 0) return -1;
    const stays = this.mode[i] === THERE;
    const way = this.#wayOf(this.x[i], this.z[i], stays);
    const c = this.child[i];
    return way >= 0 || c < 0 ? way : this.#wayOf(this.x[c], this.z[c], stays);
  }

  /**
   * Where somebody goes who is on the way of vehicle b: to its nearer side, if there is room, or else further on, until there is.
   * (gx, gz): direction in which he is going anyway, at this pace.
   * @returns {boolean} found, and in asideX, asideZ; false: his own direction leads out of it as well, or there is nowhere to go
   */
  #refuge(i, b, gx, gz, pace) {
    const { box, asideX, asideZ } = this;
    const [s, c] = [box.s[b], box.c[b]];
    const [dx, dz] = [this.x[i] - box.x[b], this.z[i] - box.z[b]];
    const along = dx * s + dz * c - box.l[b];
    const left = dx * c - dz * s;
    const edge = box.aside[b] + CLEAR + (this.child[i] >= 0 ? HOLD.apart : 0);
    const speed = span(box.vx[b], box.vz[b]);
    const across = gx * c - gz * s;
    const onward = gx * s + gz * c;
    if (Math.abs(across) > 0.45 && pace > 0.3 && this.stuck[i] < 0.8) {
      const way = Math.max(0, (edge - Math.sign(across) * left) / Math.abs(across));
      const time = way / pace;
      if ((speed < STANDS || time < 1.4 || time < along / speed - 0.4) && this.#roomAt(i, this.x[i] + gx * way, this.z[i] + gz * way, b)) return false;
    }
    const [wasX, wasZ] = this.time < this.asideUntil[i] ? [asideX[i], asideZ[i]] : [Infinity, Infinity];
    this.asideUntil[i] = this.time + 1;
    let least = Infinity;
    for (const on of TRIES) {
      const a = box.l[b] + along + on;
      if (a < -box.l[b]) continue;
      for (const side of /** @type {(1 | -1)[]} */ ([1, -1])) {
        const l = side * Math.max(edge, side * left);
        const [x, z] = [box.x[b] + s * a + c * l, box.z[b] + c * a - s * l];
        // The nearer the better, and rather in the direction in which he is going: diagonally, if he walks along the way.
        let cost = span(l - left, on) - 0.8 * side * across - (along + on > 0.3 ? Math.sign(on) * onward : 0);
        if (Math.abs(x - wasX) + Math.abs(z - wasZ) < 1.2) cost -= 0.6;
        if (cost >= least || !this.#roomAt(i, x, z, b)) continue;
        if (this.#manned(i, x, z) && (cost += 2) >= least) continue;
        least = cost;
        [asideX[i], asideZ[i]] = [x, z];
      }
    }
    if (least < Infinity) return true;
    // Walls on both sides. Past the vehicle, if that is where he is going and there is room for one; else on ahead of it, past the end of its way.
    if (onward < -0.3) {
      for (const side of /** @type {(1 | -1)[]} */ (left > 0 ? [1, -1] : [-1, 1])) {
        if (!this.#passage(i, b, side, box.l[b] + along)) continue;
        const [a, l] = [box.l[b] - 0.3, side * (box.w[b] + ADULT + BESIDE_IT)];
        [asideX[i], asideZ[i]] = [box.x[b] + s * a + c * l, box.z[b] + c * a - s * l];
        return true;
      }
    }
    const on = box.ahead[b] + 0.5 - along;
    [asideX[i], asideZ[i]] = [this.x[i] + s * on, this.z[i] + c * on];
    return this.#roomAt(i, asideX[i], asideZ[i], b);
  }

  /** Somebody who gets nowhere beside a vehicle goes back a few steps, so that both the vehicle and others get on. */
  #backOut(i, gx, gz) {
    if (this.#wayOf(this.x[i], this.z[i], true) < 0) return;
    for (const d of [2.6, 1.6]) {
      const [x, z] = [this.x[i] - gx * d, this.z[i] - gz * d];
      if (!this.#roomAt(i, x, z)) continue;
      [this.asideX[i], this.asideZ[i]] = [x, z];
      this.backUntil[i] = this.time + d;
      this.stuck[i] = 0;
      return;
    }
  }

  /** Can somebody walk straight to a place, and is he out of everybody's way there? `but`: a vehicle that he leaves by going there */
  #roomAt(i, x, z, but = -1) {
    if (this.#wayOf(x, z) >= 0 || this.#touches(i, x, z, 1e9, 1e9, this.radius[i], this.child[i])) return false;
    return this.#straight(i, this.x[i], this.z[i], x, z, but);
  }

  /** Does anybody stand on the straight way to a place, or come towards one on it? */
  #manned(i, x, z) {
    const { head, link } = this.grid;
    const c = this.child[i];
    const [px, pz] = [this.x[i], this.z[i]];
    const [dx, dz] = [x - px, z - pz];
    const l = Math.max(span(dx, dz), 1e-6);
    const x0 = Math.max(0, Math.floor((Math.min(px, x) - 0.6) / CELL) - this.grid.x0);
    const x1 = Math.min(SIDE - 1, Math.floor((Math.max(px, x) + 0.6) / CELL) - this.grid.x0);
    const z0 = Math.max(0, Math.floor((Math.min(pz, z) - 0.6) / CELL) - this.grid.z0);
    const z1 = Math.min(SIDE - 1, Math.floor((Math.max(pz, z) + 0.6) / CELL) - this.grid.z0);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let j = head[cz * SIDE + cx]; j >= 0; j = link[j]) {
          if (j === i || j === c) continue;
          const [rx, rz] = [this.x[j] - px, this.z[j] - pz];
          const on = (rx * dx + rz * dz) / l;
          if (on < 0 || on > l + 0.2 || Math.abs(rx * dz - rz * dx) / l > ADULT + this.radius[j]) continue;
          if ((this.vx[j] * dx + this.vz[j] * dz) / l < 0.3) return true;
        }
      }
    }
    return false;
  }

  /** Is there neither a wall nor anything on wheels, except vehicle `but` and his own suitcase, between two places? */
  #straight(i, x0, z0, x1, z1, but) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const parts = Math.max(1, Math.ceil(span(dx, dz) / 0.3));
    let y = this.ground[i];
    for (let k = 1; k <= parts; k++) {
      const x = x0 + (dx * k) / parts;
      const z = z0 + (dz * k) / parts;
      y = this.walls.standAt(x, z, y);
      if (!Number.isFinite(y)) return false;
      for (let u = this.#boxList(x, z); u >= 0; u = this.boxLink[u]) {
        const b = this.boxItem[u];
        if (b !== but && this.#boxDistance(b, x, z) < ADULT && (this.boxOf[b] === null || this.boxOf[b] !== this.group[i])) return false;
      }
    }
    return true;
  }

  /** Does a vehicle come towards somebody who walks in the direction (fx, fz), and fill the street so that he cannot get past? */
  #noWayPast(i, fx, fz) {
    const { box } = this;
    for (let u = this.#boxList(this.x[i], this.z[i]); u >= 0; u = this.boxLink[u]) {
      const b = this.boxItem[u];
      const [s, c] = [box.s[b], box.c[b]];
      if (box.ahead[b] === 0 || fx * s + fz * c > -0.5) continue;
      const [dx, dz] = [this.x[i] - box.x[b], this.z[i] - box.z[b]];
      const along = dx * s + dz * c;
      if (along < box.l[b] || along > box.l[b] + AHEAD + 2 || Math.abs(dx * c - dz * s) > box.aside[b] + 1) continue;
      return !this.#passage(i, b, 1, along) && !this.#passage(i, b, -1, along);
    }
    return false;
  }

  /** Is there room for one person between a vehicle and what is beside it? `from`: metres before its middle where he comes from */
  #passage(i, b, side, from) {
    const { box } = this;
    const l = side * (box.w[b] + ADULT + BESIDE_IT);
    return this.#lineBeside(i, b, from, l, -box.l[b] - 0.5, l);
  }

  /** The same for a straight line near a vehicle, from (a0, l0) to (a1, l1): metres before its middle and to its left. */
  #lineBeside(i, b, a0, l0, a1, l1) {
    const { x, z, s, c } = this.box;
    return this.#straight(i, x[b] + s[b] * a0 + c[b] * l0, z[b] + c[b] * a0 - s[b] * l0, x[b] + s[b] * a1 + c[b] * l1, z[b] + c[b] * a1 - s[b] * l1, b);
  }

  /**
   * Choose direction and speed among people, vehicles and walls. (gx, gz): unit vector to the goal; heed: go round the ways of
   * vehicles, 1: but cross them right before one that stands, 2: always, 0: never.
   */
  #steer(i, gx, gz, pace, goal, heed) {
    const { near, free, player, box, course } = this;
    const { head, link } = this.grid;
    const px = this.x[i];
    const pz = this.z[i];
    const g = this.group[i];
    const c = this.child[i];
    // Two who hold hands get past others like one wide body.
    const mx = c >= 0 ? (px + this.x[c]) / 2 : px;
    const mz = c >= 0 ? (pz + this.z[c]) / 2 : pz;
    const own = c >= 0 ? HOLD.apart / 2 + ADULT : this.radius[i];
    const list = this.#boxList(mx, mz);
    if (list >= 0 && this.time >= this.noWay[i] && this.#round(i, mx, mz, gx, gz, goal > 0 ? goal : ROUND, own + 0.1)) {
      gx = course[0];
      gz = course[1];
    }
    const first = g.mode === 'walk' && g.members[0] === i;
    const stuck = this.stuck[i] > 0.8;
    const comfort = stuck ? 0.03 : COMFORT;

    let n = 0;
    const cx = Math.floor(mx / CELL) - this.grid.x0;
    const cz = Math.floor(mz / CELL) - this.grid.z0;
    if (cx >= 2 && cz >= 2 && cx < SIDE - 2 && cz < SIDE - 2) {
      for (let b = cz - 2; b <= cz + 2; b++) {
        for (let a = cx - 2; a <= cx + 2; a++) {
          for (let j = head[b * SIDE + a]; j >= 0; j = link[j]) {
            // The others of a group make way for the first one, not he for them.
            if (j === i || j === c || n >= 60 || (first && this.group[j] === g && this.stuck[i] < 1)) continue;
            const rx = this.x[j] - mx;
            const rz = this.z[j] - mz;
            const d2 = rx * rx + rz * rz;
            if (d2 > HORIZON * HORIZON) continue;
            const r = own + this.radius[j];
            near.x[n] = rx;
            near.z[n] = rz;
            near.vx[n] = this.vx[j];
            near.vz[n] = this.vz[j];
            near.r[n] = r + (this.group[j] === g ? 0.03 : comfort);
            near.hard[n] = r;
            n++;
          }
        }
      }
    }
    if (player.state === 'foot') {
      const rx = player.x - mx;
      const rz = player.z - mz;
      if (rx * rx + rz * rz < 36) {
        near.x[n] = rx;
        near.z[n] = rz;
        near.vx[n] = player.vx;
        near.vz[n] = player.vz;
        near.r[n] = own + PLAYER_RADIUS + (stuck ? 0.06 : 0.45);
        near.hard[n] = own + PLAYER_RADIUS + 0.02;
        n++;
        const intention=intendedVelocity(player,mx,mz,own,PLAYER_RADIUS);
        if(intention){
          near.x[n]=rx;near.z[n]=rz;near.vx[n]=intention.x;near.vz[n]=intention.z;
          near.r[n]=own+PLAYER_RADIUS+0.32;near.hard[n]=own+PLAYER_RADIUS+0.02;n++;
        }
      }
    }

    const fan = stuck ? FAN.length : USUAL;
    // Neither of two who hold hands comes onto the way of a vehicle.
    const wide = 0.06 + (c >= 0 ? HOLD.apart / 2 : 0);
    for (let k = 0; k < fan; k++) {
      const dx = gx * FAN_COS[k] + gz * FAN_SIN[k];
      const dz = gz * FAN_COS[k] - gx * FAN_SIN[k];
      const ux = dx * pace;
      const uz = dz * pace;
      let f = HORIZON;
      for (let j = 0; j < n; j++) {
        const wx = ux - near.vx[j];
        const wz = uz - near.vz[j];
        const b = near.x[j] * wx + near.z[j] * wz;
        if (b <= 0) continue;
        const a = wx * wx + wz * wz;
        const d2 = near.x[j] ** 2 + near.z[j] ** 2;
        const c2 = d2 - near.r[j] ** 2;
        if (c2 <= 0) {
          // Closer than one likes: go past, but not nearer. When touching, not even a little.
          const gap = Math.max(0, Math.sqrt(d2) - near.hard[j]);
          const slant = Math.min(0.5, 4 * gap);
          if (b * b > slant * slant * d2 * a) f = Math.min(f, gap);
          continue;
        }
        const root = b * b - a * c2;
        if (root <= 0) continue;
        const d = ((b - Math.sqrt(root)) / a) * pace;
        if (d < f) f = d;
      }
      for (let u = list; u >= 0; u = this.boxLink[u]) {
        const b = this.boxItem[u];
        const d = this.#boxAhead(b, mx, mz, ux - box.vx[b], uz - box.vz[b], own + 0.12);
        if (d * pace < f) f = d * pace;
        if (heed === 0 || box.ahead[b] === 0 || (heed === 1 && Math.abs(dx * box.s[b] + dz * box.c[b]) < 0.5 && span(box.vx[b], box.vz[b]) < STANDS)) continue;
        const e = this.#wayAhead(b, mx, mz, ux, uz, wide) * pace;
        if (e < f) f = e;
      }
      free[k] = f;
    }

    // Of the fan, the direction that ends closest to the goal. Walls are looked at only on the way that is chosen.
    const far = goal > 0 ? Math.min(HORIZON, goal + 0.3) : HORIZON;
    let pick = 0;
    for (let tries = 0; tries < fan; tries++) {
      let least = Infinity;
      for (let k = 0; k < fan; k++) {
        // One can stop on the way, where one is closest to the goal. Not getting anywhere is worse than a detour.
        const f = Math.min(free[k], FAN_COS[k] > 0 ? far * FAN_COS[k] : 0.8);
        // A little loyalty to the side chosen before, and to the left, so that two who meet agree on how to pass.
        const score = far * far + f * f - 2 * far * f * FAN_COS[k] - 0.35 * FAN_SIN[k] * (this.turnBias[i] || 0.4) + (free[k] < 0.12 ? 0.4 * far * far : 0);
        if (score < least) {
          least = score;
          pick = k;
        }
      }
      if (free[pick] < 0.05) break;
      const dx = gx * FAN_COS[pick] + gz * FAN_SIN[pick];
      const dz = gz * FAN_COS[pick] - gx * FAN_SIN[pick];
      const reach = Math.min(free[pick], goal > 0 ? goal : 9, 0.4 + 0.55 * pace);
      // In strides so short that not even a post is missed.
      let open = 0;
      let y = this.ground[i];
      let ky = c >= 0 ? this.ground[c] : 0;
      while (open < reach) {
        const d = Math.min(reach, open + (open === 0 ? 0.12 : 0.24));
        y = this.walls.standAt(px + dx * d, pz + dz * d, y);
        if (Number.isFinite(y) && c >= 0) ky = this.walls.standAt(this.x[c] + dx * d, this.z[c] + dz * d, ky);
        if (!Number.isFinite(y) || !Number.isFinite(ky)) break;
        open = d;
      }
      if (open >= reach) break;
      free[pick] = Math.min(free[pick], open * 0.7);
    }
    this.turnBias[i] = pick === 0 ? 0 : FAN[pick] > 0 ? 1 : -1;
    const dx = gx * FAN_COS[pick] + gz * FAN_SIN[pick];
    const dz = gz * FAN_COS[pick] - gx * FAN_SIN[pick];
    const f = free[pick];
    this.aimSpeed[i] = f < 0.04 ? 0 : Math.min(pace, f / REACTION);
    // Somebody who has to wait looks where he wants to go.
    this.aimYaw[i] = f < 0.04 ? Math.atan2(gx, gz) : Math.atan2(dx, dz);
  }

  /**
   * Which way to go if something on wheels stands between somebody and his goal, `far` metres away in the direction (gx, gz), or
   * leaves him no gap to the wall beside it: to the corner that makes the shortest way round it.
   * @returns {boolean} another way, as a unit vector in `course`; false: straight on
   */
  #round(i, x, z, gx, gz, far, own) {
    const { box, costs, course } = this;
    // Whoever has begun to go round something goes on with it, unless his way has become free for certain.
    const keen = this.time < this.roundUntil[i] ? 0.25 : 0;
    let near = Math.min(ROUND, far);
    let b = -1;
    for (let u = this.#boxList(x, z); u >= 0; u = this.boxLink[u]) {
      const k = this.boxItem[u];
      if (Math.abs(box.vx[k]) + Math.abs(box.vz[k]) > 0.3 || (this.boxOf[k] !== null && this.boxOf[k] === this.group[i])) continue;
      const d = Math.min(this.#boxAhead(k, x, z, gx, gz, own, keen), this.#gapAhead(i, k, x, z, gx, gz, near, own));
      if (d < near) {
        near = d;
        b = k;
      }
    }
    if (b < 0) return false;
    const [s, c] = [box.s[b], box.c[b]];
    const [dx, dz] = [x - box.x[b], z - box.z[b]];
    const [u, v] = [dx * s + dz * c, dx * c - dz * s];
    // The goal, or, if that is in or under it, a place behind it.
    const [l, w] = [box.l[b] + own, box.w[b] + own];
    const [du, dv] = [gx * s + gz * c, gx * c - gz * s];
    const out = Math.min(Math.abs(du) > 1e-6 ? (Math.sign(du) * l - u) / du : Infinity, Math.abs(dv) > 1e-6 ? (Math.sign(dv) * w - v) / dv : Infinity);
    const [tu, tv] = [u + du * Math.max(far, out + 0.3), v + dv * Math.max(far, out + 0.3)];
    const blocked = (au, av, bu, bv) => untilTouch(au, av, bu - au, bv - av, box.l[b], box.w[b], own - 0.12) < 1;
    const corner = (k, off) => [CORNERS[k][0] * (l + off), CORNERS[k][1] * (w + off)];
    const open = this.#sidesOf(i, b, own);
    const reached = (k) => CORNERS[k][0] * u > l - 0.08 && CORNERS[k][1] * v > w - 0.08;
    const { onward, next } = detour.plan(l + CORNER, w + CORNER, tu, tv, (k) => {
      const [pu, pv] = corner(k, CORNER);
      return !blocked(pu, pv, tu, tv) && this.#lineBeside(i, b, pu, pv, tu, tv);
    }, open);
    if (onward.every((d) => d === Infinity)) {
      // There are walls round the goal itself: to the corner nearest to it that one can get to.
      let last = -1;
      let least = Infinity;
      for (let k = 0; k < 4; k++) {
        const d = span(tu - CORNERS[k][0] * l, tv - CORNERS[k][1] * w);
        if (d < least && (((open >> k) | (open >> ((k + 3) & 3))) & 1 || reached(k))) [least, last] = [d, k];
      }
      detour.plan(l + CORNER, w + CORNER, tu, tv, (k) => k === last, open);
    }
    // By which corner first.
    const [ku, kv] = [this.cornerX[i] - box.x[b], this.cornerZ[i] - box.z[b]];
    let known = 1.2;
    let loyal = -1;
    for (let k = 0; k < 4; k++) {
      const [pu, pv] = corner(k, CORNER);
      const d = span(ku * s + kv * c - pu, ku * c - kv * s - pv);
      if (d < known) [known, loyal] = [d, k];
      // Rather behind one that is about to drive on.
      costs[k] = blocked(u, v, pu, pv) ? Infinity : span(pu - u, pv - v) + onward[k] + (pu > 0 && box.ahead[b] > 0 ? 1 : 0);
    }
    if (loyal >= 0 && !reached(loyal)) costs[loyal] -= LOYAL;
    for (let tries = 0; tries < 4; tries++) {
      let k = 0;
      for (let j = 1; j < 4; j++) if (costs[j] < costs[k]) k = j;
      if (costs[k] === Infinity) break;
      costs[k] = Infinity;
      if (reached(k)) {
        if (next[k] < 0) return false;
        k = next[k];
      }
      let [pu, pv] = corner(k, CORNER);
      // Everybody keeps left: with the vehicle on the left hand close to it, with the vehicle on the right further away from it.
      const [nu, nv] = next[k] < 0 ? [tu, tv] : corner(next[k], CORNER);
      const left = (pu - u) * (nv - pv) - (pv - v) * (nu - pu) > 0;
      for (const off of left ? [CORNER, 0.04] : [CORNER + KEEP, CORNER, 0.04]) {
        [pu, pv] = corner(k, off);
        if (!this.#lineBeside(i, b, u, v, pu, pv)) continue;
        [this.cornerX[i], this.cornerZ[i]] = [box.x[b] + s * pu + c * pv, box.z[b] + c * pu - s * pv];
        const [ex, ez] = [this.cornerX[i] - x, this.cornerZ[i] - z];
        const d = Math.max(span(ex, ez), 1e-6);
        this.roundUntil[i] = this.time + 0.4;
        course[0] = ex / d;
        course[1] = ez / d;
        return true;
      }
    }
    this.noWay[i] = this.time + 1.5;
    return false;
  }

  /** Along which sides of a standing vehicle there is room for somebody, one bit for each, see detour.js. Looked at once in some seconds. */
  #sidesOf(i, b, own) {
    const { box, sides } = this;
    const key = (((Math.round(box.x[b] * 4) + 32768) * 65536 + Math.round(box.z[b] * 4) + 32768) * 64 + Math.round((box.s[b] + 1) * 3.5) * 8 + Math.round((box.c[b] + 1) * 3.5)) * 2 + (own > 0.4 ? 1 : 0);
    const known = sides.get(key);
    if (known && known.until > this.time) return known.open;
    if (sides.size > 300) sides.clear();
    const [l, w] = [box.l[b] + own + 0.04, box.w[b] + own + 0.04];
    let open = 0;
    for (let k = 0; k < 4; k++) {
      const [[a0, e0], [a1, e1]] = [CORNERS[k], CORNERS[(k + 1) & 3]];
      if (this.#lineBeside(i, b, a0 * l, e0 * w, a1 * l, e1 * w)) open |= 1 << k;
    }
    sides.set(key, { open, until: this.time + 4 });
    return open;
  }

  /** Metres until somebody comes beside a vehicle where the gap between it and a wall gets too narrow for him, or Infinity. */
  #gapAhead(i, b, x, z, gx, gz, near, own) {
    const { box } = this;
    if (box.l[b] < 0.6) return Infinity; // one just steps round it
    const s = box.s[b];
    const c = box.c[b];
    const dx = x - box.x[b];
    const dz = z - box.z[b];
    const du = gx * s + gz * c;
    const on = Math.sign(du);
    const u = on * (dx * s + dz * c);
    if (Math.abs(du) < 0.6 || u > box.l[b]) return Infinity;
    const far = Math.max(0, (-box.l[b] - u) / Math.abs(du));
    if (far >= near) return Infinity;
    const at = dx * c - dz * s + (gx * c - gz * s) * far;
    const tight = box.w[b] + own + 0.04;
    if (Math.abs(at) > tight + GAP) return Infinity;
    // Open where he walks, or closer to it?
    const from = on * Math.max(u, -box.l[b]);
    const to = on * (box.l[b] + 0.3);
    const l = Math.sign(at) * tight;
    return (Math.abs(at) > tight && this.#lineBeside(i, b, from, at, to, at)) || this.#lineBeside(i, b, from, l, to, l) ? Infinity : far;
  }

  /** Seconds until a body of the given radius, moving at (wx, wz) relative to a box, touches it. */
  #boxAhead(b, x, z, wx, wz, radius, keen = 0) {
    const { box } = this;
    const s = box.s[b];
    const c = box.c[b];
    const dx = x - box.x[b];
    const dz = z - box.z[b];
    return untilTouch(dx * s + dz * c, dx * c - dz * s, wx * s + wz * c, wx * c - wz * s, box.l[b], box.w[b], radius, keen);
  }

  /** Seconds until somebody who moves at (wx, wz) comes onto the way of a vehicle, as it is now, or as near to it as this. */
  #wayAhead(b, x, z, wx, wz, near) {
    const { box } = this;
    const s = box.s[b];
    const c = box.c[b];
    const dx = x - box.x[b];
    const dz = z - box.z[b];
    const half = box.ahead[b] / 2;
    return untilInside(dx * s + dz * c - box.l[b] - half, dx * c - dz * s, wx * s + wz * c, wx * c - wz * s, half, box.aside[b] + near);
  }

  /** Turn and take a step, if it can be taken. */
  #move(i, h) {
    const { actors } = this;
    const mode = this.mode[i];
    const c = this.child[i];
    const free = actors.free(i);
    let moved = 0;
    let turned = 0;
    let v = this.speed[i];
    const yaw = this.yaw[i];
    if (!free) v = 0;
    else if (mode === BACK || mode === OFF) v = this.#ledgeStep(i, h);
    else {
      const off = angleDelta(this.aimYaw[i], yaw);
      const quick = this.hurries[i] && c < 0 ? 1.6 : 1;
      const rate = (v > 0.6 ? 2.2 : 3.2) * (c >= 0 ? 0.6 : 1) * quick;
      turned = clamp(off, -rate * h, rate * h);
      if (Math.abs(off) < 0.02 && this.aimSpeed[i] === 0) turned = 0;
      // Whoever has gone backwards round a child does not go on backwards.
      if (v < 0) v = Math.min(0, v + 8 * h);
      // Hand in hand between a wall and a vehicle there may be no room to turn the shorter way.
      if (this.time < this.spinUntil[i]) {
        if (Math.abs(off) < 0.4) this.spinUntil[i] = 0;
        else turned = this.spin[i] * rate * h;
      }
      // Slow down for sharp turns, up to turning on the spot.
      const target = this.aimSpeed[i] * Math.max(0, (Math.cos(off) - 0.25) / 0.75);
      // A suitcase has to be brought from beside its owner to behind him first, and back again.
      const slow = v < 0.5 && actors.set[i].manner === 'case' ? 0.6 : 1;
      if (target > v) v = Math.min(target, v + (v < 0.5 ? 1.0 * slow : 1.4) * quick * h);
      else v = Math.max(target, v - (v > 0.5 ? 2.6 : 1.2 * slow) * h);
    }
    if (v !== 0 || turned !== 0) {
      let to = wrapYaw(yaw + turned);
      let nx = this.x[i] + Math.sin(to) * v * h;
      let nz = this.z[i] + Math.cos(to) * v * h;
      let ok = this.#mayStand(i, c, nx, nz, to, mode);
      moved = v * h;
      if (!ok && c >= 0 && turned !== 0) {
        // No room for the child to swing round: it stays, and the grown-up walks round it.
        nx = this.x[c] - Math.cos(to) * HOLD.apart;
        nz = this.z[c] + Math.sin(to) * HOLD.apart;
        ok = this.#mayStand(i, c, nx, nz, to, mode);
        moved = HOLD.apart * turned;
        if (!ok && v !== 0) {
          // Or both go straight on.
          to = yaw;
          turned = 0;
          nx = this.x[i] + Math.sin(to) * v * h;
          nz = this.z[i] + Math.cos(to) * v * h;
          ok = this.#mayStand(i, c, nx, nz, to, mode);
          moved = v * h;
        }
        if (!ok && this.stuck[i] > 0.5 && this.time > this.spinUntil[i] + 1) {
          this.spin[i] = -Math.sign(angleDelta(this.aimYaw[i], yaw)) || 1;
          this.spinUntil[i] = this.time + 3;
        }
      }
      if (ok) {
        this.x[i] = nx;
        this.z[i] = nz;
        this.yaw[i] = to;
        if (c >= 0) v = moved / h;
      } else {
        v = moved = 0;
        if (c < 0) this.yaw[i] = to; // one can always turn round
        else turned = 0;
      }
    }
    this.speed[i] = v;
    this.vx[i] = Math.sin(this.yaw[i]) * v;
    this.vz[i] = Math.cos(this.yaw[i]) * v;
    actors.update(i, h, moved, v === 0 ? turned : 0, this.scale[i]);
    this.y[i] += (this.ground[i] - this.y[i]) * Math.min(1, 12 * h);
    if (c < 0) return;
    // The child goes where the hand goes: further on the outside of a bend, less on its inside.
    const along = moved - HOLD.apart * turned;
    this.x[c] = this.x[i] + Math.cos(this.yaw[i]) * HOLD.apart;
    this.z[c] = this.z[i] - Math.sin(this.yaw[i]) * HOLD.apart;
    this.yaw[c] = this.yaw[i];
    this.speed[c] = h > 0 ? along / h : 0;
    this.vx[c] = Math.sin(this.yaw[c]) * this.speed[c];
    this.vz[c] = Math.cos(this.yaw[c]) * this.speed[c];
    this.y[c] += (this.ground[c] - this.y[c]) * Math.min(1, 12 * h);
    actors.update(c, h, along, 0, 1);
  }

  /** Back onto a ledge, or off it: a short step along the line of sight. @returns {number} speed */
  #ledgeStep(i, h) {
    const back = this.mode[i] === BACK;
    const off = angleDelta(this.spotYaw[i], this.yaw[i]);
    if (Math.abs(off) > 0.05) {
      const turn = clamp(off, -3 * h, 3 * h);
      this.yaw[i] = wrapYaw(this.yaw[i] + turn);
      this.actors.update(i, 0, 0, turn, this.scale[i]);
      return 0;
    }
    const [s, c] = [Math.sin(this.spotYaw[i]), Math.cos(this.spotYaw[i])];
    // Signed way behind the place in front of the ledge.
    const behind = (this.spotX[i] - this.x[i]) * s + (this.spotZ[i] - this.z[i]) * c;
    const left = back ? 0.27 - behind : behind;
    if (left <= 0.004) {
      this.mode[i] = back ? THERE : WALK;
      this.nextAct[i] = 0;
      if (back) this.stats.sits++;
      return 0;
    }
    return (back ? -1 : 1) * Math.min(0.32, left / h, 0.08 + Math.abs(this.speed[i]) + 0.8 * h);
  }

  #mayStand(i, c, nx, nz, yaw, mode) {
    if (this.#touches(i, nx, nz, this.x[i], this.z[i], this.radius[i], c)) return false;
    let kx = 0;
    let kz = 0;
    if (c >= 0) {
      kx = nx + Math.cos(yaw) * HOLD.apart;
      kz = nz - Math.sin(yaw) * HOLD.apart;
      if (this.#touches(c, kx, kz, this.x[c], this.z[c], this.radius[c], i)) return false;
    }
    if (mode === BACK || mode === OFF) return true; // the ledge was looked at before
    if (!this.#firm(i, nx, nz)) return false;
    return c < 0 || this.#firm(c, kx, kz);
  }

  /** Is there ground and room at this place? */
  #firm(i, x, z) {
    const y = this.walls.standAt(x, z, this.ground[i]);
    if (!Number.isFinite(y) || Math.abs(y - this.ground[i]) > 0.6) return false;
    this.ground[i] = y;
    return true;
  }

  // --- output ----------------------------------------------------------------------------------------------------

  #show(dt) {
    const { player } = this;
    for (let i = 0; i < this.used; i++) {
      if (!this.active[i]) continue;
      const d = span(this.x[i] - player.x, this.z[i] - player.z);
      // A change of detail needs a little more distance than the change back.
      let lod = this.lod[i];
      while (lod < 3 && d > LODS[lod] * 1.06) lod++;
      while (lod > 0 && d < LODS[lod - 1] * 0.96) lod--;
      this.lod[i] = lod;
      const rate = this.fadeRate[i];
      if (rate !== 0) {
        this.fade[i] = clamp(this.fade[i] + rate * dt, 0, 1);
        if (rate > 0 && this.fade[i] === 1) this.fadeRate[i] = 0;
      }
      const thing = this.thing[i];
      if (thing >= 0 && !this.actors.holds(i, this.belongings.manner[thing])) {
        if (this.belongings.manner[thing] === this.own[i].manner) {
          if (!this.belongings.resting(thing)) this.#putDown(i);
        } else {
          this.belongings.drop(thing); // put away
          this.thing[i] = -1;
        }
      }
    }
    this.belongings.show();
  }

  /** People around the player are solid for him. */
  #solidify() {
    const movers = this.world?.movers;
    if (!movers) return;
    const { player } = this;
    for (let i = 0; i < this.used; i++) {
      const near = this.active[i] && Math.abs(this.x[i] - player.x) < SOLID && Math.abs(this.z[i] - player.z) < SOLID;
      if (!near) {
        if (this.mover[i] >= 0) {
          movers.remove(this.mover[i]);
          this.mover[i] = -1;
        }
        continue;
      }
      if (this.mover[i] < 0) this.mover[i] = movers.add({ radius: this.radius[i], y1: 1.6 }, `person:${i}`);
      movers.move(this.mover[i], this.x[i], this.y[i], this.z[i], 0);
    }
    for (const w of this.laid) {
      const near = Math.abs(w.x - player.x) < SOLID && Math.abs(w.z - player.z) < SOLID;
      if (near && w.mover === undefined) {
        const [a, b] = [w.wide / 2 - 0.03, w.deep / 2 - 0.02];
        w.mover = movers.add({ ring: [[-a, -b], [a, -b], [a, b], [-a, b]], y1: w.high }, w.tag);
        movers.move(w.mover, w.x, w.y, w.z, w.yaw);
      } else if (!near && w.mover !== undefined) {
        movers.remove(w.mover);
        w.mover = undefined;
      }
    }
  }
}
