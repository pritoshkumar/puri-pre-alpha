// The street network as vehicles see it: one track per direction of every usable street, and a curve for every turn.
//
// A track is a smooth line sampled at even steps. Vehicles hold a place on it (distance s) and a sideways offset e, positive
// to the LEFT, which is the kerb side in India. roomL and roomR say how far the SIDE of a vehicle may be from the line: up to
// the edge of the carriageway, to whatever is built into it (walls.js), to rows of parked vehicles, and to ground closed to vehicles. Where
// a house takes a part of a two-way street, both directions share what is left: the line between them lies in the middle of that.
//
// `clear` and `sidewalk` of a RoadSegment are read as left and right of its line in the order of its points.

import { isGrandRoad } from '../../street/lines.js';
import { SPECS, STREET_SPEED, SURFACE_FACTOR } from '../specs.js';
import { apart } from './bodies.js';
import { formHubs } from './crossings.js';

const { abs, atan2, ceil, cos, floor, hypot, max, min, sin, PI } = Math;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const wrap = (a) => {
  const r = a % (2 * PI);
  return r > PI ? r - 2 * PI : r <= -PI ? r + 2 * PI : r;
};

/**
 * Size classes. street: least width of a two-way street, so that any two vehicles allowed in it can pass each other with
 * each on its own half; oneway: the same for one-way streets; radius: tightest turn.
 */
export const CLASSES = Object.freeze([
  { name: 'slim', types: ['bicycle', 'motorcycle', 'scooter'], street: 2.2, oneway: 1.7, radius: 1.2 },
  { name: 'narrow', types: ['auto_rickshaw', 'battery_rickshaw', 'cycle_rickshaw', 'hand_cart'], street: 3.4, oneway: 2.4, radius: 1.8 },
  { name: 'car', types: ['hatchback', 'saloon', 'jeep', 'goods_carrier'], street: 4.8, oneway: 3.2, radius: 2.5 },
  { name: 'bus', types: ['minibus'], street: 6.0, oneway: 3.8, radius: 4.0 },
].map((c) => Object.freeze({ ...c, span: max(...c.types.map((t) => SPECS[t].span)), half: max(...c.types.map((t) => SPECS[t].length)) / 2 })));

export const CLASS_OF = Object.freeze(Object.fromEntries(CLASSES.flatMap((c, k) => c.types.map((t) => [t, k]))));

const WALL_GAP = 0.25; // between the side of a vehicle and a wall, as far as that is known from RoadSegment.clear alone,
const HOUSE_GAP = 0.1; // or from its outline; those who drive keep as much again
const HOUSE_WINDOW = 0.3; // m before and after a place that count as well
const ZONE_GAP = 0.2;
const SIDE_GAP = 0.15; // spare width a class needs on its half,
const SIDE_GAP_PARKED = 0.1; // and beside parked vehicles, on top of BESIDE_PARKED
const SEE_ZONE = 12;
const FILE = 0.4; // m between two files of vehicles that are told apart in a turn
const FILES = 24; // of them to either side
const LINK = 20; // m between the carriageways of a divided road, at most,
const TURN = 8.5; // and m before closed ground where they end, so that one can turn round there
/** Ways to bend a turn where a house stands at the corner: how far it goes on straight at the beginning and at the end, compared with the usual. */
const SHAPES = [[1, 1], [1.35, 1.35], [1.5, 1], [1, 1.5], [0.7, 0.7]];
const BESIDE_PARKED = 0.15; // m between the room of a line and somebody who stands by the road,
const ALONG_PARKED = 0.3; // which begins and ends that much before and after him
const OUTLINE_CELL = 8; // m, grid for finding these

/** Streets with traffic at all; anything else (pedestrian, footway, path, steps, cycleway) has none. */
const USABLE = new Set(Object.keys(STREET_SPEED).filter((c) => c !== 'pedestrian'));
export const RANK = Object.freeze({ motorway: 6, trunk: 5, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, road: 2, residential: 1, living_street: 0, service: 0, track: 0 });

export const usable = (seg) => USABLE.has(seg.cls) && seg.motor !== false && !seg.steps && !(seg.tunnel && !seg.covered) && seg.line.length > 1 && seg.width > 0;

/** Stored as a floating-point number from the start, so that the layout of an object never has to change. */
export const DOUBLE = -0;
const NONE = new Float64Array(0);
const NOBODY = Object.freeze([]);

export class Track {
  /**
   * All kinds have the same fields, whether they use them or not: the engine compiles the inner loops for one layout.
   * @param {'lane' | 'turn' | 'plan'} kind @param {number} n number of pieces @param {number} step their length
   */
  constructor(kind, n, step) {
    this.kind = kind;
    this.n = n;
    this.length = DOUBLE;
    this.length = n * step;
    this.step = DOUBLE;
    this.step = step;
    /** @type {Float64Array} centre line, heading, bend */
    this.x = NONE;
    this.z = NONE;
    this.yaw = NONE;
    this.k = NONE;
    this.kMax = DOUBLE;
    this.turned = NONE; // radians, all changes of direction from the beginning to here added up
    this.fast = NONE; // speed for the bends ahead, see #bend
    /** free width to the left and right of the line, and the part of the right that belongs to the own half of the road */
    this.roomL = NONE;
    this.roomR = NONE;
    this.off = NONE;
    this.edge = NONE; // lane: from its line to the left edge of the carriageway, whatever stands on that
    this.u = NONE; // lane: place along the line of the street
    /** speed allowed on this street, m/s */
    this.cap = DOUBLE;
    /** bit per size class that can circulate here */
    this.allow = 0;
    this.shut = 0; // those of them for which something that lies there leaves no room at present, see narrows.js
    this.rank = 0;
    this.grand = false; // Grand Road
    this.oneway = false;
    /** @type {Track[]} turns that begin at the end of a lane; the lane that follows a turn */
    this.next = [];
    this.node = null; // where it ends (lane), where it lies (turn)
    this.pull = 0; // lane: m from its end to the line where one waits at a crossing
    this.zone = false; // true when closed ground is near, so that poses need checking
    this.walled = false; // the same for houses
    this.seg = null;
    this.dir = 0;
    this.begin = null;
    this.end = null;
    this.total = DOUBLE;
    /** turn: lanes it joins, change of heading, room measured yet */
    this.from = null;
    this.to = null;
    this.bend = DOUBLE;
    this.roomed = false;
    this.e0 = DOUBLE; // offsets from the lines of the streets where it begins and ends, for a file beside the usual one
    this.e1 = DOUBLE;
    this.base = null; // the turn of the usual file
    this.files = null; // the others, see Network.file()
    this.near = null; // distances to other turns, see crossings.js; for those that last, and for those of a ride
    this.others = null;
    this.brief = false; // belongs to a single ride
    this.shift = DOUBLE; // m that it lies to the left of the turn it is a copy of, see beside()
    this.wide = null; // turn of a ride: how far to either side it may be taken, see ride_host.js
    this.narrow = null; // what is left where something lies in the street, see narrows.js
    /** lane: vehicles on it in this step, and the lane the other way */
    this.users = NOBODY;
    this.opposite = null;
    this.wantedAt = DOUBLE; // when somebody last waited for room on it, and from which street
    this.wantedFrom = null;
    this.servedAt = -Infinity; // when somebody from it last got the right to go on
    this.ways = null; // through the crossings at its end, by size class, see Crossings
    /** plan of a ride: lane under each sample, place on it, offset from its line, crossings */
    this.laneAt = null;
    this.laneS = NONE;
    this.laneE = NONE;
    this.planned = NONE; // and how far along the plan itself it is
    this.gates = null;
  }

  /**
   * Resample a line.
   * @param {Track['kind']} kind @param {Array<number[]>} dense rows of [x, z, ...columns] @param {number} spacing
   * @param {number} from @param {number} to distances along the dense line to keep
   * @returns {[Track, Float64Array[]]} the track and the resampled columns
   */
  static sample(kind, dense, spacing, from = 0, to = Infinity) {
    const cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const length = max(0.05, min(to, cum[cum.length - 1]) - from);
    const n = max(1, Math.round(length / spacing));
    const track = new Track(kind, n, length / n);
    const f = () => new Float64Array(n + 1);
    Object.assign(track, { x: f(), z: f(), yaw: f(), k: f(), fast: f(), roomL: f(), roomR: f(), cap: 8 });
    const columns = dense[0].slice(2).map(f);
    let j = 0;
    const at = (s, out) => {
      while (j + 2 < cum.length && cum[j + 1] < s) j++;
      while (j > 0 && cum[j] > s) j--;
      const t = (s - cum[j]) / max(1e-9, cum[j + 1] - cum[j]);
      for (let c = 0; c < dense[0].length; c++) out[c] = dense[j][c] + (dense[j + 1][c] - dense[j][c]) * t;
      return out;
    };
    const p = [];
    const a = [];
    const b = [];
    const h = min(0.6, length / 2);
    for (let i = 0; i <= n; i++) {
      const s = from + i * track.step;
      at(s, p);
      track.x[i] = p[0];
      track.z[i] = p[1];
      columns.forEach((col, c) => (col[i] = p[c + 2]));
      at(max(0, s - h), a);
      at(min(cum[cum.length - 1], s + h), b);
      const yaw = atan2(b[0] - a[0], b[1] - a[1]);
      track.yaw[i] = i === 0 ? yaw : track.yaw[i - 1] + wrap(yaw - track.yaw[i - 1]);
    }
    track.#bend();
    return [track, columns];
  }

  #bend() {
    const { n, yaw, k, step } = this;
    this.turned = new Float64Array(n + 1);
    for (let i = 1; i <= n; i++) this.turned[i] = this.turned[i - 1] + abs(yaw[i] - yaw[i - 1]);
    this.kMax = 0;
    for (let i = 0; i <= n; i++) {
      const a = max(0, i - 1);
      const b = min(n, i + 1);
      k[i] = (yaw[b] - yaw[a]) / ((b - a) * step);
      this.kMax = max(this.kMax, abs(k[i]));
    }
    // Speed for bends at 1 m/s2 sideways, braking for them in time; multiply by the root of what a driver accepts.
    for (let i = n; i >= 0; i--) {
      this.fast[i] = min(30, 1 / Math.sqrt(max(1e-4, abs(k[i]))));
      if (i < n) this.fast[i] = min(this.fast[i], Math.sqrt(this.fast[i + 1] ** 2 + 2 * step));
    }
  }

  /** The same turn of a ride so many metres further to the left. */
  beside(shift) {
    const { n, x, z, yaw } = this;
    const t = new Track('turn', n, this.step);
    Object.assign(t, { x: new Float64Array(n + 1), z: new Float64Array(n + 1), yaw, kMax: this.kMax, cap: this.cap, rank: this.rank, node: this.node, from: this.from, to: this.to, bend: this.bend, brief: true, base: this, shift, e0: this.e0 + shift, e1: this.e1 + shift });
    for (let i = 0; i <= n; i++) {
      t.x[i] = x[i] + cos(yaw[i]) * shift;
      t.z[i] = z[i] - sin(yaw[i]) * shift;
    }
    return t;
  }

  /** Make the line leave and arrive in exactly these directions. */
  pin(yaw0, yaw1) {
    const { yaw, n } = this;
    yaw[0] += wrap(yaw0 - yaw[0]);
    for (let i = 1; i <= n; i++) yaw[i] = yaw[i - 1] + wrap(yaw[i] - yaw[i - 1]);
    yaw[n] = (n > 0 ? yaw[n - 1] : yaw0) + wrap(yaw1 - (n > 0 ? yaw[n - 1] : yaw0));
    this.#bend();
  }
}

/** What somebody who stands by the road takes up. */
class Outline {
  constructor(spot) {
    const { length, width } = SPECS[spot.type];
    this.spot = spot;
    this.x = this.z = this.sn = this.cs = this.hl = this.hw = this.reach = DOUBLE;
    this.x = spot.x;
    this.z = spot.z;
    this.sn = sin(spot.yaw);
    this.cs = cos(spot.yaw);
    this.hl = length / 2;
    this.hw = width / 2;
    this.reach = hypot(length, width) / 2;
  }
}

/** Centre line with rounded corners: rows of [x, z, u, yaw], u = distance along the given line. */
function rounded(line, radius) {
  const p = line.filter((q, i) => i === 0 || hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) > 0.02);
  if (p.length < 2) return null;
  const len = p.slice(1).map((q, i) => hypot(q[0] - p[i][0], q[1] - p[i][1]));
  const yaw = p.slice(1).map((q, i) => atan2(q[0] - p[i][0], q[1] - p[i][1]));
  const out = [[...p[0], 0, yaw[0]]];
  let u = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    u += len[i - 1];
    const bend = wrap(yaw[i] - yaw[i - 1]);
    if (abs(bend) < 0.02) {
      out.push([...p[i], u, yaw[i - 1] + bend / 2]);
      continue;
    }
    const reach = min(radius * Math.tan(min(abs(bend), 2.8) / 2), 0.46 * len[i - 1], 0.46 * len[i]);
    const [ax, az] = [p[i][0] - sin(yaw[i - 1]) * reach, p[i][1] - cos(yaw[i - 1]) * reach];
    const [bx, bz] = [p[i][0] + sin(yaw[i]) * reach, p[i][1] + cos(yaw[i]) * reach];
    const pieces = max(2, ceil(abs(bend) / 0.15));
    for (let k = 0; k <= pieces; k++) {
      const t = k / pieces;
      const w = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      const dx = (1 - t) * (p[i][0] - ax) + t * (bx - p[i][0]);
      const dz = (1 - t) * (p[i][1] - az) + t * (bz - p[i][1]);
      out.push([w[0] * ax + w[1] * p[i][0] + w[2] * bx, w[0] * az + w[1] * p[i][1] + w[2] * bz, u + (2 * t - 1) * reach, atan2(dx, dz)]);
    }
  }
  out.push([...p[p.length - 1], u + len[len.length - 1], yaw[yaw.length - 1]]);
  return out;
}

/** Value given per vertex of a line, at distance u. */
function along(cum, values, u) {
  let i = 0;
  while (i + 2 < cum.length && cum[i + 1] < u) i++;
  const t = clamp((u - cum[i]) / max(1e-9, cum[i + 1] - cum[i]), 0, 1);
  return values[i] + (values[i + 1] - values[i]) * t;
}

const cumulative = (line) => {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return cum;
};

/** Where on the own half of a street a vehicle comes out that was at offset e before; or where it is on the last metres, for i = lane.n. */
export function placeOn(lane, e, half, i = min(lane.n, 3)) {
  const lo = half + 0.06 - (lane.oneway ? lane.roomR[i] : lane.off[i]);
  const hi = lane.roomL[i] - half - 0.1;
  return lo > hi ? (lo + hi) / 2 : clamp(e, lo, hi);
}

/** Metres from the centre line of a street to the line that vehicles of one direction follow. */
export function laneOffset(seg) {
  return seg.oneway ? clamp(seg.width / 2 - 2, 0, seg.width / 4) : seg.width / 4;
}

export class Network {
  /**
   * @param {{segments: object[], nogo: import('./zones.js').NoGo, spots?: import('./roadside.js').Spot[], walls?: import('./walls.js').Walls | null}} input
   *   spots: places where vehicles stand by the road; what they take is left out of the room of lanes and turns
   *   walls: what of houses and the like stands in the streets; without it RoadSegment.clear has to do
   */
  constructor({ segments, nogo, spots = [], walls = null }) {
    this.nogo = nogo;
    this.walls = walls;
    this.segments = segments.filter(usable);
    /** Outlines of those who stand by the road, on a grid. @type {Map<number, Outline[]>} */
    this.outlines = new Map();
    for (const spot of spots) {
      const key = floor(spot.x / OUTLINE_CELL) * 65536 + floor(spot.z / OUTLINE_CELL);
      if (!this.outlines.has(key)) this.outlines.set(key, []);
      this.outlines.get(key).push(new Outline(spot));
    }
    /** Those of them who would stand in the way of a turn, or close a street to cars. @type {Set<import('./roadside.js').Spot>} */
    this.obstructing = new Set();
    /** @type {Map<number, {id: number, x: number, z: number, ends: Array<{seg: any, first: boolean, yaw: number, cut: number}>, turns: Track[], controlled: boolean, turning: boolean}>} turning: before closed ground, see #turningPlaces() */
    this.nodes = new Map();
    for (const seg of this.segments) {
      const last = seg.line.length - 1;
      this.#end(seg.n0, seg, true, seg.line[0], seg.line[1]);
      this.#end(seg.n1, seg, false, seg.line[last], seg.line[last - 1]);
    }
    const turning = this.#turningPlaces();
    /** @type {Track[]} */
    this.lanes = [];
    this.beside = this.#carriageways();
    this.middles = new Map(); // see #middle()
    /** @type {Map<string, [Track | null, Track | null]>} lanes along and against the line of a segment */
    this.bySegment = new Map();
    for (const seg of this.segments) {
      const pair = [seg.oneway === -1 ? null : this.#lane(seg, 1), seg.oneway === 1 ? null : this.#lane(seg, -1)];
      this.bySegment.set(seg.id, pair);
      for (const lane of pair) if (lane) this.lanes.push(lane);
    }
    for (const nodes of turning) this.#join(nodes);
    for (const node of this.nodes.values()) this.#turns(node);
    CLASSES.forEach((_, c) => this.#circulate(c));
    this.lanes = this.lanes.filter((l) => l.allow !== 0);
    for (const l of this.lanes) l.next = l.next.filter((t) => t.allow !== 0);
    for (const node of this.nodes.values()) node.turns = node.turns.filter((t) => t.allow !== 0);
    for (const l of this.lanes) if (l.node.controlled) l.pull = this.#stopLine(l);
    this.hubs = formHubs(this.nodes, this.lanes);
  }

  /**
   * How far before the end of a lane one has to wait, so that nobody who uses the crossing runs into the queue: neither in a
   * turn, nor on the last or first metres of the other streets where these meet at a small angle, in whichever file he is.
   */
  #stopLine(lane) {
    const { node, seg } = lane;
    const [endX, endZ] = [lane.x[lane.n], lane.z[lane.n]];
    const points = []; // x, z, distance that the front of the queue has to keep from there
    const note = (t, from, to, e, half) => {
      for (let j = from; j <= to; j++) {
        const x = t.x[j] + cos(t.yaw[j]) * e;
        const z = t.z[j] - sin(t.yaw[j]) * e;
        if (hypot(x - endX, z - endZ) < 16) points.push(x, z, half + 0.15);
      }
    };
    // Half the width that a class takes on a line. A long body needs more in a turn.
    const need = (c, t) => CLASSES[c].span / 2 + min(0.5, 0.4 * CLASSES[c].half ** 2 * t.kMax);
    const widest = (t) => need(31 - Math.clz32(t.allow), t);
    /** Outermost files at sample i of a street, where they reach further than its middle one. */
    const outer = (t, street, i) => {
      const c = 31 - Math.clz32(t.allow & -t.allow);
      const half = CLASSES[c].span / 2;
      const files = [street.roomL[i] - half - 0.1, half + 0.06 - (street.oneway ? street.roomR[i] : street.off[i])];
      return files.filter((e) => abs(e) + need(c, t) > widest(t) + 0.1).map((e) => [e, c, need(c, t)]);
    };
    for (const t of node.turns) {
      if (t.from === lane) continue;
      note(t, 0, t.n, 0, widest(t));
      for (const [e, c, half] of outer(t, t.from, t.from.n)) {
        const file = this.file(t, e, c);
        note(file, 0, file.n, 0, half);
      }
    }
    for (const other of new Set(node.turns.flatMap((t) => [t.from, t.to]))) {
      if (other === lane || !other.allow || (other.seg === seg && other.begin === node)) continue;
      const near = min(other.n, ceil(8 / other.step));
      const [from, to] = other.end === node ? [other.n - near, other.n] : [0, near];
      note(other, from, to, 0, widest(other));
      for (const [e, , half] of outer(other, other, other.end === node ? other.n : 0)) note(other, from, to, e, half);
    }
    let best = 0;
    let most = -Infinity;
    for (let pull = 0; pull <= min(9, lane.length * 0.5); pull += 1) {
      let spare = Infinity;
      for (const back of [0, 1, 2.4]) {
        const i = Math.round((lane.length - pull - back) / lane.step);
        if (i < 0) break;
        const [c, s] = [cos(lane.yaw[i]), sin(lane.yaw[i])];
        const e0 = 0.15 - (lane.oneway ? lane.roomR[i] : lane.off[i]);
        const e1 = lane.roomL[i] - 0.15;
        const files = max(1, ceil((e1 - e0) / 0.7));
        for (let f = 0; f <= files && spare > most; f++) {
          const e = e0 + ((e1 - e0) * f) / files;
          const x = lane.x[i] + c * e;
          const z = lane.z[i] - s * e;
          for (let q = 0; q < points.length; q += 3) {
            const d = (points[q] - x) ** 2 + (points[q + 1] - z) ** 2;
            const reach = points[q + 2] + spare;
            if (reach > 0 && d < reach * reach) spare = Math.sqrt(d) - points[q + 2];
          }
        }
      }
      if (spare > most + 0.05) {
        most = spare;
        best = pull;
      }
      if (spare >= 0) break;
    }
    return best;
  }

  #end(id, seg, first, p, q) {
    let node = this.nodes.get(id);
    if (!node) this.nodes.set(id, (node = { id, x: p[0], z: p[1], ends: [], turns: [], controlled: false, turning: false }));
    // Look a little way along the line: the first piece can be tiny.
    const line = first ? seg.line : seg.line.slice().reverse();
    let far = q;
    for (const r of line.slice(1)) {
      far = r;
      if (hypot(r[0] - p[0], r[1] - p[1]) > 4) break;
    }
    node.ends.push({ seg, first, yaw: atan2(far[0] - p[0], far[1] - p[1]), cut: 0 }); // cut: see #turningPlaces()
    node.controlled = node.ends.length >= 3;
  }

  /** How far the crossing at a node reaches along one of its streets. */
  trim(node, seg, first) {
    const own = node.ends.find((e) => e.seg === seg && e.first === first);
    if (own.cut > 0) return own.cut;
    const hs = seg.width / 2;
    let reach = 0.4;
    for (const e of node.ends) {
      if (e === own) continue;
      const angle = abs(wrap(e.yaw - own.yaw)); // between the directions leading away from the node
      if (angle > 2.7) reach = max(reach, 0.4 + 7 * Math.tan((PI - angle) / 2));
      else reach = max(reach, (e.seg.width / 2 + hs * cos(angle)) / max(0.35, sin(angle)) + 1.2);
    }
    return min(reach, 16);
  }

  /**
   * The two carriageways of a divided road are separate one-way streets, and on Grand Road their mapped widths (14 m each)
   * overlap, because their lines are only about 10 m apart. Finds for every one-way street those that run along it that close.
   */
  #carriageways() {
    const beside = new Map();
    const oneway = this.segments.filter((s) => s.oneway).map((seg) => ({
      seg, x0: min(...seg.line.map((p) => p[0])), x1: max(...seg.line.map((p) => p[0])), z0: min(...seg.line.map((p) => p[1])), z1: max(...seg.line.map((p) => p[1])),
    }));
    for (const a of oneway) {
      const list = [];
      for (const b of oneway) {
        const reach = (a.seg.width + b.seg.width) / 2;
        if (a === b || a.x0 > b.x1 + reach || b.x0 > a.x1 + reach || a.z0 > b.z1 + reach || b.z0 > a.z1 + reach) continue;
        const { line } = b.seg;
        for (let i = 0; i + 1 < line.length; i++) list.push([line[i], line[i + 1], reach, a.seg.width / (a.seg.width + b.seg.width), b.seg.line]);
      }
      beside.set(a.seg, list);
    }
    return beside;
  }

  /** Room from a point of a one-way street sideways (dx, dz) to where the next carriageway along it begins. */
  #shared(seg, x, z, dx, dz) {
    let room = Infinity;
    for (const [p, q, reach, share] of this.beside.get(seg) ?? []) {
      const [ex, ez] = [q[0] - p[0], q[1] - p[1]];
      const den = dx * ez - dz * ex;
      if (abs(den) < 0.8 * hypot(ex, ez)) continue; // crosses rather than runs along
      const t = ((p[0] - x) * ez - (p[1] - z) * ex) / den;
      const w = ((p[0] - x) * dz - (p[1] - z) * dx) / den;
      if (t > 0.5 && t < reach && w >= -0.02 && w <= 1.02) room = min(room, t * share);
    }
    return room;
  }

  /**
   * How far to the left of the middle of a two-way street the line between its directions lies, metre by metre along RoadSegment.line: in the
   * middle of what houses leave free. Null if there are none.
   * @returns {{step: number, m: Float64Array} | null}
   */
  #middle(seg) {
    if (this.walls === null || seg.oneway) return null;
    if (this.middles.has(seg)) return this.middles.get(seg);
    const centre = rounded(seg.line, 6);
    const [line, [u]] = Track.sample('lane', centre.map(([x, z, along]) => [x, z, along]), 1);
    const half = seg.width / 2;
    const free = new Float64Array(line.n + 1); // twice the place of the middle
    let any = false;
    for (let i = 0; i <= line.n; i++) {
      if (!this.walls.near(line.x[i], line.z[i], half + 1)) continue;
      if (!this.walls.across(line.x[i], line.z[i], sin(line.yaw[i]), cos(line.yaw[i]), line.step / 2 + HOUSE_WINDOW, half, -half, Infinity)) continue;
      free[i] = this.walls.left + this.walls.right;
      any ||= free[i] !== 0;
    }
    let result = null;
    if (any) {
      // Where houses take something on one side only a few metres before or after, it is as if they did here, for whoever has passed
      // one is still beside it with his other end; then smooth.
      const near = free.map((_, i) => {
        let [lo, hi] = [0, 0];
        for (let j = max(0, i - 3); j <= min(line.n, i + 3); j++) [lo, hi] = [min(lo, free[j]), max(hi, free[j])];
        return lo + hi;
      });
      const total = u[line.n];
      const m = new Float64Array(ceil(total) + 1);
      for (let k = 0, i = 0; k < m.length; k++) {
        while (i < line.n && u[i] < k) i++;
        let [sum, n] = [0, 0];
        for (let j = max(0, i - 2); j <= min(line.n, i + 2); j++) [sum, n] = [sum + near[j], n + 1];
        m[k] = sum / n / 2;
      }
      result = { m, total };
    }
    this.middles.set(seg, result);
    return result;
  }

  #lane(seg, dir) {
    const line = dir > 0 ? seg.line : seg.line.slice().reverse();
    const centre = rounded(line, 6);
    if (!centre) return null;
    const cum = cumulative(line);
    const total = cum[cum.length - 1];
    const clear = this.walls === null && seg.clear?.length === line.length ? (dir > 0 ? seg.clear : seg.clear.slice().reverse()) : null;
    const wall = (side) => (clear ? clear.map((c) => c[(side > 0) === (dir > 0) ? 0 : 1] ?? 30) : cum.map(() => 30));
    const [wallL, wallR] = [wall(1), wall(-1)];
    const wish = laneOffset(seg);
    const dense = [];
    centre.forEach(([x, z, u, yaw], i) => {
      const a = centre[max(0, i - 1)];
      const b = centre[min(centre.length - 1, i + 1)];
      const k = wrap(b[3] - a[3]) / max(0.05, b[2] - a[2]);
      const off = k > 1e-6 ? min(wish, 0.65 / k) : wish; // the inside of a sharp bend is too short for the full offset
      const row = [x + cos(yaw) * off, z - sin(yaw) * off, u, off];
      const last = dense[dense.length - 1];
      if (!last || (row[0] - last[0]) * sin(yaw) + (row[1] - last[1]) * cos(yaw) > 0.02) dense.push(row);
    });
    if (dense.length < 2) return null;
    const own = cumulative(dense);
    const length = own[own.length - 1];
    const divided = seg.oneway && this.beside.get(seg).length > 0;
    const begin = this.nodes.get(dir > 0 ? seg.n0 : seg.n1);
    const end = this.nodes.get(dir > 0 ? seg.n1 : seg.n0);
    const t0 = min(this.trim(begin, seg, dir > 0), 0.46 * length);
    const t1 = min(this.trim(end, seg, dir < 0), 0.46 * length);
    const [lane, [u, off]] = Track.sample('lane', dense, 1, t0, length - t1);
    Object.assign(lane, { seg, dir, begin, end, node: end, off, u, total, rank: RANK[seg.cls] ?? 0, grand: isGrandRoad(seg), oneway: seg.oneway !== 0 });
    lane.edge = off.map((o) => seg.width / 2 - o);
    lane.cap = (STREET_SPEED[seg.cls] ?? 5) * (SURFACE_FACTOR[seg.surface] ?? 1);

    const half = seg.width / 2;
    const middle = this.#middle(seg);
    let least = Infinity; // width on the own half
    for (let i = 0; i <= lane.n; i++) {
      const [u, off, x, z] = [lane.u[i], lane.off[i], lane.x[i], lane.z[i]];
      let left = min(half, along(cum, wallL, u) - WALL_GAP);
      let right = min(half, along(cum, wallR, u) - WALL_GAP);
      if (this.walls !== null && this.walls.near(x, z, half + off + 1)) {
        const [c, s] = [cos(lane.yaw[i]), sin(lane.yaw[i])];
        lane.walled = true;
        if (this.walls.across(x - c * off, z + s * off, s, c, lane.step / 2 + HOUSE_WINDOW, half, -half, Infinity)) {
          if (this.walls.left < half) left = min(left, this.walls.left - HOUSE_GAP);
          if (this.walls.right > -half) right = min(right, -this.walls.right - HOUSE_GAP);
        }
        if (middle !== null) lane.off[i] -= dir * middle.m[clamp(Math.round(dir > 0 ? u : middle.total - u), 0, middle.m.length - 1)];
      }
      if (divided) {
        const [c, s] = [cos(lane.yaw[i]), sin(lane.yaw[i])];
        const [mx, mz] = [x - c * off, z + s * off];
        left = min(left, this.#shared(seg, mx, mz, c, -s) - 0.15);
        right = min(right, this.#shared(seg, mx, mz, -c, s) - 0.15);
      }
      let l = left - off;
      let r = right + off;
      if (this.nogo.near(x, z, SEE_ZONE)) {
        lane.zone = true;
        const [c, s] = [cos(lane.yaw[i]), sin(lane.yaw[i])];
        l = min(l, this.nogo.distance(x, z, c, -s, SEE_ZONE) - ZONE_GAP);
        r = min(r, this.nogo.distance(x, z, -c, s, SEE_ZONE) - ZONE_GAP);
        if (this.nogo.at(x, z)) l = r = -1;
      }
      lane.roomL[i] = l;
      lane.roomR[i] = r;
    }
    let bare = Infinity; // the same without those who stand by the road
    for (let i = 0; i <= lane.n; i++) bare = min(bare, lane.roomL[i] + min(lane.roomR[i], lane.oneway ? Infinity : lane.off[i]));
    let wide = 0; // what has to be left between them: cars, but not buses, can go on where they could without them
    for (const c of CLASSES) if (c.name !== 'bus' && bare >= c.span + SIDE_GAP && seg.width >= (lane.oneway ? c.oneway : c.street)) wide = c.span + SIDE_GAP_PARKED;
    this.#leaveOut(lane, half + max(...lane.off) + 0.5, wide);
    if (lane.zone) {
      // A body reaches ahead of and behind its centre: what is closed there is closed here.
      const w = ceil((CLASSES[CLASSES.length - 1].half + 0.4) / lane.step);
      for (const room of [lane.roomL, lane.roomR]) {
        const src = room.slice();
        for (let i = 0; i <= lane.n; i++) for (let j = max(0, i - w); j <= min(lane.n, i + w); j++) room[i] = min(room[i], src[j]);
      }
    }
    for (let i = 0; i <= lane.n; i++) least = min(least, lane.roomL[i] + min(lane.roomR[i], lane.oneway ? Infinity : lane.off[i]));
    CLASSES.forEach((c, k) => {
      if (bare >= c.span + SIDE_GAP && least >= c.span + SIDE_GAP_PARKED && seg.width >= (lane.oneway ? c.oneway : c.street) && !(lane.walled && this.#sweeps(lane, c))) lane.allow |= 1 << k;
    });
    return lane;
  }

  /** Is a street too narrow for a class in one of its bends, where the ends of a long body swing out towards a house? */
  #sweeps(lane, c) {
    for (let i = 0; i <= lane.n; i++) {
      const out = 0.5 * c.half * c.half * max(0, lane.oneway ? abs(lane.k[i]) : -lane.k[i]);
      if (out > 0.05 && lane.roomL[i] + (lane.oneway ? lane.roomR[i] : min(lane.roomR[i], lane.off[i])) < c.span + SIDE_GAP + out) return true;
    }
    return false;
  }

  /**
   * Where part of a divided road is closed, the closed ground begins at a street that links its two carriageways. In front of that vehicles
   * turn round and go back: both carriageways end so far before it that there is room for doing so. Has to be known before there are lanes.
   */
  #turningPlaces() {
    const found = [];
    for (const seg of this.segments) {
      if (!isGrandRoad(seg) || seg.oneway || seg.n0 === seg.n1 || cumulative(seg.line).at(-1) > LINK) continue;
      if (!seg.line.some(([x, z]) => this.nogo.touches(x, z, 0, 1, 1, 1) !== null)) continue;
      const nodes = [this.nodes.get(seg.n0), this.nodes.get(seg.n1)];
      // The open carriageway at each of them: one that leads there, and one that leads away.
      const open = nodes.map((node) => node.ends.filter((end) => isGrandRoad(end.seg) && end.seg.oneway && this.#before(end) > 0));
      const leaves = ({ seg, first }) => first === (seg.oneway > 0);
      if (open.some((list) => list.length !== 1) || leaves(open[0][0]) === leaves(open[1][0])) continue;
      for (const [end] of open) end.cut = this.#before(end);
      found.push(nodes);
    }
    return found;
  }

  /** How many metres of a street, from this end of it, are too close to closed ground for turning round in front of that? 0 if all that one sees of it is closed. */
  #before({ seg, first }) {
    const line = first ? seg.line : seg.line.slice().reverse();
    let from = 0;
    for (let i = 1; i < line.length && from < 2 * LINK; i++) {
      const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];
      const long = hypot(bx - ax, bz - az);
      const [dx, dz] = [(bx - ax) / long, (bz - az) / long];
      for (let d = 0; d < long; d += 0.5) {
        const [x, z] = [ax + dx * d, az + dz * d];
        if (this.nogo.at(x, z) !== null) continue;
        const side = seg.width / 2 - 1;
        if ([-side, 0, side].every((e) => this.nogo.distance(x + dz * e, z - dx * e, -dx, -dz, 2 * TURN) >= TURN)) return from + d;
      }
      from += long;
    }
    return 0;
  }

  /** The two crossings at the ends of such a link count as one. */
  #join([node, other]) {
    node.ends.push(...other.ends);
    node.controlled = node.turning = true;
    [node.x, node.z] = [(node.x + other.x) / 2, (node.z + other.z) / 2];
    for (const lane of this.lanes) {
      if (lane.begin === other) lane.begin = node;
      if (lane.end === other) lane.end = lane.node = node;
    }
    this.nodes.delete(other.id);
  }

  #turns(node) {
    const into = [];
    const from = [];
    for (const { seg, first } of node.ends) {
      const [ahead, back] = this.bySegment.get(seg.id);
      const [arrives, leaves] = first ? [back, ahead] : [ahead, back];
      if (arrives?.allow) into.push(arrives);
      if (leaves?.allow) from.push(leaves);
    }
    for (const a of into) {
      for (const b of from) {
        if (a.seg === b.seg && !(a.seg.n0 === a.seg.n1 && a.dir === b.dir)) continue; // no U-turns
        const turn = this.#turn(node, a, b);
        if (!turn.allow) continue;
        a.next.push(turn);
        node.turns.push(turn);
      }
    }
  }

  /** Curve from one lane into another, beginning and ending at these offsets from their lines, bent like this (see SHAPES). */
  #curve(node, a, b, e0 = 0, e1 = 0, [h0, h1] = SHAPES[0]) {
    const [yaw0, yaw1] = [a.yaw[a.n], b.yaw[0]];
    const [x0, z0] = [a.x[a.n] + cos(yaw0) * e0, a.z[a.n] - sin(yaw0) * e0];
    const [x1, z1] = [b.x[0] + cos(yaw1) * e1, b.z[0] - sin(yaw1) * e1];
    const d = hypot(x1 - x0, z1 - z0);
    const h = d * (0.36 + 0.06 * abs(wrap(yaw1 - yaw0)) / (PI / 2));
    const P = [[x0, z0], [x0 + sin(yaw0) * h * h0, z0 + cos(yaw0) * h * h0], [x1 - sin(yaw1) * h * h1, z1 - cos(yaw1) * h * h1], [x1, z1]];
    const pieces = max(6, ceil(d / 0.5));
    const dense = Array.from({ length: pieces + 1 }, (_, i) => {
      const t = i / pieces;
      const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
      return [0, 1].map((c) => w[0] * P[0][c] + w[1] * P[1][c] + w[2] * P[2][c] + w[3] * P[3][c]);
    });
    const [turn] = Track.sample('turn', dense, 0.7);
    turn.pin(yaw0, yaw1);
    Object.assign(turn, { node, from: a, to: b, rank: a.rank, bend: turn.yaw[turn.n] - turn.yaw[0], next: [b], e0, e1 });
    turn.cap = min(a.cap, b.cap);
    turn.grand = a.grand && b.grand;
    // Until somebody needs them (see rooms()), keep to the line.
    turn.roomL.fill(0.5);
    turn.roomR.fill(0.5);
    // Keeping to one's own side goes on through the crossing.
    const [m0, m1] = [(a.oneway ? a.roomR[a.n] : a.off[a.n]) + e0, (b.oneway ? b.roomR[0] : b.off[0]) + e1];
    turn.off = Float64Array.from({ length: turn.n + 1 }, (_, i) => m0 + ((m1 - m0) * i) / turn.n);
    turn.allow = a.allow & b.allow;
    const reach = CLASSES[CLASSES.length - 1].half + 2;
    for (let i = 0; i <= turn.n && !turn.zone; i++) turn.zone = this.nogo.near(turn.x[i], turn.z[i], reach);
    for (let i = 0; i <= turn.n && !turn.walled && this.walls !== null; i += 2) turn.walled = this.walls.near(turn.x[i], turn.z[i], reach);
    return turn;
  }

  /** Does a body of this class that follows a turn stay clear of houses, and off closed ground? */
  #clear(turn, c) {
    if (!turn.walled && !turn.zone) return true;
    for (let i = 0; i <= turn.n; i++) {
      const [x, z, sn, cs] = [turn.x[i], turn.z[i], sin(turn.yaw[i]), cos(turn.yaw[i])];
      if (turn.walled && this.walls.depth(x, z, sn, cs, c.half + 0.1, c.span / 2 + HOUSE_GAP) > 0) return false;
      if (turn.zone && this.nogo.near(x, z, c.half + 2) && this.nogo.touches(x, z, sn, cs, c.half + 0.3, c.span / 2 + 0.15) !== null) return false;
    }
    return true;
  }

  /**
   * The usual turn from one lane into another. Where houses stand at the corner, or closed ground begins there, it is the first of several that the widest class can take
   * for which there is one: bent in another way, or into the next street further away from the corner.
   */
  #usual(node, a, b) {
    const plain = this.#curve(node, a, b);
    if (!plain.zone && (this.walls === null || !(a.walled || b.walled || plain.walled))) return plain;
    for (let k = CLASSES.length - 1; k >= 0; k--) {
      if (!(a.allow & b.allow & (1 << k))) continue;
      const c = CLASSES[k];
      const [e0, e1] = [placeOn(a, 0, c.span / 2, a.n), placeOn(b, 0, c.span / 2)];
      const out = -Math.sign(plain.bend) * FILE;
      for (let i = 0; i < 4; i++) {
        const place = placeOn(b, e1 + i * out, c.span / 2);
        if (i > 0 && abs(place - e1 - i * out) > 1e-6) break; // no more room
        for (const shape of SHAPES) {
          const turn = e0 === 0 && place === 0 && shape === SHAPES[0] ? plain : this.#curve(node, a, b, e0, place, shape);
          if (turn.kMax <= 1 / c.radius && this.#clear(turn, c)) return turn;
        }
      }
    }
    return plain;
  }

  /**
   * The same turn for a vehicle that begins it e metres to the left of the line of its street: a curve from there into its own
   * half of the next one. Where that is too tight for vehicles of size class c, they swing out at the end, and if even that does
   * not do, they have to begin further out.
   */
  file(turn, e, c) {
    const base = turn.base ?? turn;
    base.files ??= new Map();
    for (let k = clamp(Math.round(e / FILE), -FILES, FILES); ; k -= Math.sign(k)) {
      const key = k * CLASSES.length + c;
      let file = base.files.get(key);
      if (file === undefined) {
        file = this.#fits(base, k * FILE, c) ?? (k === 0 ? base : null);
        base.files.set(key, file);
      }
      if (file !== null) return file;
    }
  }

  #fits(base, e0, c) {
    const { radius, span } = CLASSES[c];
    const e1 = placeOn(base.to, e0, span / 2);
    const out = -Math.sign(base.bend) * FILE; // away from the inside of the turn
    const shapes = base.walled || base.zone ? SHAPES : SHAPES.slice(0, 1);
    for (let i = 0; i < 6; i++) {
      const place = placeOn(base.to, e1 + i * out, span / 2);
      if (i > 0 && abs(place - e1 - i * out) > 1e-6) break; // no more room
      if (abs(e0 - base.e0) < 1e-6 && abs(place - base.e1) < 1e-6) {
        if (base.kMax <= 1 / radius) return base;
        continue;
      }
      for (const shape of shapes) {
        const file = this.#curve(base.node, base.from, base.to, e0, place, shape);
        if (file.kMax > 1 / radius || !this.#clear(file, CLASSES[c]) || this.#touched(file, CLASSES[c]).some((p) => !this.obstructing.has(p.spot))) continue;
        file.base = base;
        file.allow = base.allow;
        return file;
      }
    }
    return null;
  }

  #turn(node, a, b) {
    const turn = this.#usual(node, a, b);
    CLASSES.forEach((c, k) => {
      if (!(turn.allow & (1 << k))) return;
      if (turn.kMax > 1 / c.radius || !this.#clear(turn, c)) turn.allow &= ~(1 << k);
    });
    if (turn.allow) for (const { spot } of this.#touched(turn, CLASSES[31 - Math.clz32(turn.allow)])) this.obstructing.add(spot);
    return turn;
  }

  /**
   * Take those who stand by the road off the room beside a line, up to so many metres from it. Who would leave a street less
   * than `wide` on its own half is not to stand there at all, unless he belongs to a rank.
   */
  #leaveOut(track, reach, wide = 0) {
    const { x, z, yaw, n, step, off, oneway, roomL, roomR } = track;
    const level = []; // samples he is level with, on the right as ~i, and the room he leaves there
    const room = [];
    for (const p of this.#outlinesAlong(track, reach)) {
      if (this.obstructing.has(p.spot)) continue;
      const far = (reach + p.reach) ** 2;
      let narrow = false;
      level.length = room.length = 0;
      for (let i = 0; i <= n; i++) {
        const dx = p.x - x[i];
        const dz = p.z - z[i];
        if (dx * dx + dz * dz > far) continue;
        const [sn, cs] = [sin(yaw[i]), cos(yaw[i])];
        const [c, s] = [abs(p.sn * sn + p.cs * cs), abs(p.sn * cs - p.cs * sn)];
        if (abs(dx * sn + dz * cs) > p.hl * c + p.hw * s + step / 2 + ALONG_PARKED) continue;
        const l = dx * cs - dz * sn;
        const free = abs(l) - p.hl * s - p.hw * c - BESIDE_PARKED;
        level.push(l > 0 ? i : ~i);
        room.push(free);
        if (wide > 0 && (l > 0 ? min(roomL[i], free) + min(roomR[i], oneway ? Infinity : off[i]) : roomL[i] + min(roomR[i], free, oneway ? Infinity : off[i])) < wide) narrow = true;
      }
      if (narrow && p.spot.rank === undefined) {
        this.obstructing.add(p.spot);
        continue;
      }
      level.forEach((i, q) => {
        if (i >= 0) roomL[i] = min(roomL[i], room[q]);
        else roomR[~i] = min(roomR[~i], room[q]);
      });
    }
  }

  /** Everybody who stands by the road within so many metres of a line. */
  #outlinesAlong({ x, z, n, step }, reach) {
    const found = new Set();
    if (this.outlines.size === 0) return found;
    const every = max(1, floor(OUTLINE_CELL / step));
    const w = ceil((reach + 3) / OUTLINE_CELL);
    for (let i = 0; ; i = min(n, i + every)) {
      const [cx, cz] = [floor(x[i] / OUTLINE_CELL), floor(z[i] / OUTLINE_CELL)];
      for (let a = -w; a <= w; a++) for (let b = -w; b <= w; b++) for (const p of this.outlines.get((cx + a) * 65536 + cz + b) ?? NOBODY) found.add(p);
      if (i === n) return found;
    }
  }

  /** Those who stand by the road and are touched, or almost, by a body that follows a line. */
  #touched(track, { half, span }) {
    const out = [];
    for (const p of this.#outlinesAlong(track, half + 1)) {
      for (let i = 0; i <= track.n; i++) {
        if (apart(track.x[i], track.z[i], sin(track.yaw[i]), cos(track.yaw[i]), half, span / 2, p.x, p.z, p.sn, p.cs, p.hl, p.hw) > BESIDE_PARKED) continue;
        out.push(p);
        break;
      }
    }
    return out;
  }

  /** Is a point on the carriageway of one of the streets that meet at a node? */
  #onRoad(node, x, z) {
    for (const { seg } of node.ends) {
      const { line, width } = seg;
      const limit = (width / 2) ** 2;
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az] = line[i];
        const dx = line[i + 1][0] - ax;
        const dz = line[i + 1][1] - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / max(1e-9, dx * dx + dz * dz), 0, 1);
        const ex = x - ax - dx * t;
        const ez = z - az - dz * t;
        if (ex * ex + ez * ez <= limit) return true;
      }
    }
    return false;
  }

  /** Measure how much room there is beside a turn; done when the first vehicle comes along. */
  rooms(turn) {
    if (turn.roomed || turn.kind !== 'turn') return;
    turn.roomed = true;
    const { from, to, node } = turn;
    for (const [room, sign] of [[turn.roomL, 1], [turn.roomR, -1]]) {
      const key = sign > 0 ? 'roomL' : 'roomR';
      const [r0, r1] = [from[key][from.n] - turn.e0 * sign, to[key][0] - turn.e1 * sign];
      for (let i = 0; i <= turn.n; i++) {
        const [c, s] = [cos(turn.yaw[i]) * sign, sin(turn.yaw[i]) * sign];
        const most = r0 + (r1 - r0) * (i / turn.n);
        let d = 0.3;
        while (d < most && d < 6 && this.#onRoad(node, turn.x[i] + c * d, turn.z[i] - s * d)) d += 0.3;
        room[i] = min(most, d, turn.zone ? this.nogo.distance(turn.x[i], turn.z[i], c, -s, 6) - ZONE_GAP : Infinity);
      }
    }
    if (turn.walled) {
      for (let i = 0; i <= turn.n; i++) {
        if (!this.walls.across(turn.x[i], turn.z[i], sin(turn.yaw[i]), cos(turn.yaw[i]), turn.step / 2 + HOUSE_WINDOW, turn.roomL[i], -turn.roomR[i])) continue;
        turn.roomL[i] = min(turn.roomL[i], this.walls.left - HOUSE_GAP);
        turn.roomR[i] = min(turn.roomR[i], -this.walls.right - HOUSE_GAP);
      }
    }
    this.#leaveOut(turn, 6.8);
  }

  /** Keep only lanes from which a vehicle of this class can go on forever and be back again. */
  #circulate(c) {
    const bit = 1 << c;
    const nodes = this.lanes.filter((l) => l.allow & bit);
    const next = (l) => l.next.filter((t) => t.allow & bit).map((t) => t.to);
    // Tarjan's strongly connected components, without recursion.
    const index = new Map();
    const low = new Map();
    const onStack = new Set();
    const stack = [];
    const group = new Map();
    const lengths = [];
    for (const root of nodes) {
      if (index.has(root)) continue;
      const work = [[root, next(root), 0]];
      index.set(root, index.size);
      low.set(root, index.get(root));
      stack.push(root);
      onStack.add(root);
      while (work.length) {
        const frame = work[work.length - 1];
        const [v, ws] = frame;
        if (frame[2] < ws.length) {
          const w = ws[frame[2]++];
          if (!index.has(w)) {
            index.set(w, index.size);
            low.set(w, index.get(w));
            stack.push(w);
            onStack.add(w);
            work.push([w, next(w), 0]);
          } else if (onStack.has(w)) low.set(v, min(low.get(v), index.get(w)));
          continue;
        }
        work.pop();
        if (work.length) {
          const u = work[work.length - 1][0];
          low.set(u, min(low.get(u), low.get(v)));
        }
        if (low.get(v) !== index.get(v)) continue;
        let length = 0;
        let size = 0;
        for (let w = null; w !== v; size++) {
          w = stack.pop();
          onStack.delete(w);
          group.set(w, lengths.length);
          length += w.length;
        }
        lengths.push(size > 1 || next(v).includes(v) ? length : 0); // a single street is no circuit
      }
    }
    for (const l of nodes) if (lengths[group.get(l)] < 120) l.allow &= ~bit;
    for (const l of nodes) for (const t of l.next) if (t.allow & bit && (!(l.allow & bit) || !(t.to.allow & bit) || group.get(l) !== group.get(t.to))) t.allow &= ~bit;
  }

  /** Nearest lane whose direction fits a pose: {lane, s, e} or null. */
  locate(x, z, yaw, reach = 4) {
    let best = null;
    for (const lane of this.lanes) {
      const m = lane.n >> 1;
      if (hypot(lane.x[m] - x, lane.z[m] - z) > lane.length / 2 + reach + 6) continue;
      for (let i = 0; i <= lane.n; i++) {
        const dx = x - lane.x[i];
        const dz = z - lane.z[i];
        const d = hypot(dx, dz);
        if (d > reach + lane.step || (best && d >= best.d) || cos(yaw - lane.yaw[i]) < 0.8) continue;
        const ahead = dx * sin(lane.yaw[i]) + dz * cos(lane.yaw[i]);
        const s = i * lane.step + ahead;
        if (s < 0 || s > lane.length) continue;
        best = { lane, s, e: dx * cos(lane.yaw[i]) - dz * sin(lane.yaw[i]), d };
      }
    }
    return best;
  }
}

export { along, cumulative };
