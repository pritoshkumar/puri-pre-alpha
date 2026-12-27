// Vehicles standing at the kerb: parked ones without anybody aboard, and rickshaws waiting for passengers.
//
// Decided once for the whole town from the seed and the id of each street, so that a place looks the same whenever one
// comes back to it. MODELLED throughout: no source says where vehicles park in Puri, or where the rickshaws wait.
//
// Along the main streets of the centre and the beach road, and in front of the station, two-wheelers stand in rows, side by
// side and across the kerb, as in front of shops all over India; elsewhere there are a few here and there. On Grand Road, where
// there are 41 m between the houses, they stand in loose clusters with wide gaps in front of whatever is solid there, houses,
// stalls or walls (`beside`), and hardly on the carriageway: after two photographs of ordinary days, see traffic.md.
// Kept free are junctions, bends, bridges, closed ground, other streets, walking lines, landmark frontages and every point in
// `keepClear`. Rows leave STRIP metres along the houses and a passage of PASSAGE metres at least every ten metres or so.
// Stands (see stand.js) and ranks that were asked for (`ranks`) come first; the rest is chance.
//
// What stands in the streets besides is not known here: see footing.js.

import { Rng } from '../../shared/rng.js';
import { closestOnLine } from '../../shared/polygon.js';
import { Pieces, carriageways, isGrandRoad, walkingLines } from '../../street/lines.js';
import { SPECS } from '../specs.js';
import { apart } from './bodies.js';
import { RANK, along, cumulative, usable, wrap } from './network.js';
import { spotsIn } from './stand.js';

const { PI, abs, atan2, cos, floor, hypot, max, min, sin } = Math;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const NODE_CLEAR = 9; // m from the edge of a crossing street, for what stands on the carriageway,
const NODE_NEAR = 5; // and for what stands beside it
const FRONTAGE = 22; // from the outline of a landmark
const EDGE = 0.12; // between vehicle and kerb,
const EDGE_WHOLE = 0.3; // and for those that stand on the carriageway altogether,
const WIDE = 2; // where a street can spare this much
const NEXT = 0.015; // least room between two vehicles of a row
const PULL_OUT = 6; // free road ahead of the first rickshaw in a row
const LEAVE = 4.8; // gap in front of a rickshaw in a rank that must be able to leave by itself
const RANK_REACH = 120; // a rank is at most this far from the point it was asked for
const STRIP = 2; // along the houses, for people
const PASSAGE = 1.4; // between two groups,
const LONGEST = 11; // and the longest of these
const VERGE = 2.3; // m beside the carriageway that a row takes at most. Where a stall stands there already, places stay empty, see Footing;
const VERGE_THROUGH = 0.85; // on trunk roads other than Grand Road, all stalls begin beyond this
const INTRUDE = 2.25; // most that a row takes of the carriageway
const HOUSE = 0.15; // from a house that reaches into the street
const WALK = 0.9; // from a walking line
const OTHER = 0.6; // from the carriageway of another street
const FORECOURT = 95; // m around a station: rows along the roads in front of it,
const AISLE = 3.6; // and beyond this aisle a second one
// Grand Road, on the side of the houses:
const BEFORE = [2, 6]; // m that a cluster stands in front of the first solid thing,
const ONTO = 0.6; // m of the carriageway that it takes at most,
const APART = [8, 12]; // and m from one to where the next may begin
const NEAR_EDGE = 0.2; // m from the carriageway to rickshaws for hire: the way of a ride begins there, and
const HIRED = 0.8; // m from its edge to the middle of the vehicle at most, or the planner of the mobility module does not find the street

const row = (types, count, { angle = null, gap = 1, hire = false, lean = 0, steer = 0 } = {}) => ({ types, count, angle, gap, hire, lean, steer });
const TWO = ['motorcycle', 'motorcycle', 'motorcycle', 'motorcycle', 'motorcycle', 'scooter', 'scooter', 'bicycle'];

/** angle: to the kerb, from and to, for those that stand across it; gap: between two of them, for a row across the kerb from and to */
const GROUPS = {
  bikesAcross: row(TWO, [3, 9], { angle: [1.05, PI / 2], gap: [0.01, 0.08], lean: -0.16, steer: -0.4 }),
  bicyclesAcross: row(['bicycle'], [3, 6], { angle: [1.05, PI / 2], gap: [0.04, 0.14], lean: -0.09, steer: -0.3 }),
  carsAcross: row(['hatchback', 'saloon', 'hatchback', 'jeep', 'saloon'], [2, 4], { angle: [1.4, PI / 2], gap: [0.6, 0.9] }),
  bikesParallel: row(TWO, [1, 3], { gap: 0.45, lean: -0.15, steer: -0.45 }),
  bicycles: row(['bicycle'], [1, 3], { gap: 0.35, lean: -0.09, steer: -0.25 }),
  cars: row(['hatchback', 'saloon', 'hatchback', 'jeep'], [1, 2], { gap: 1.1 }),
  goods: row(['goods_carrier'], [1, 1]),
  autos: row(['auto_rickshaw'], [1, 3], { gap: 0.9, hire: true }),
  totos: row(['battery_rickshaw'], [1, 3], { gap: 0.8, hire: true }),
  cycleRickshaws: row(['cycle_rickshaw'], [1, 3], { gap: 0.7, hire: true }),
  handCart: row(['hand_cart'], [1, 1]),
};
/** Groups by street, with weights: where much goes on, other main streets, the rest, and the rows of a forecourt. */
const BUSY = [['bikesAcross', 58], ['bicyclesAcross', 8], ['autos', 9], ['totos', 9], ['cycleRickshaws', 9], ['cars', 5], ['handCart', 3], ['goods', 2]];
const MAIN = [['bikesAcross', 34], ['bikesParallel', 14], ['bicyclesAcross', 6], ['cars', 12], ['autos', 11], ['totos', 11], ['cycleRickshaws', 9], ['goods', 5], ['handCart', 3]];
const SMALL = [['bikesParallel', 42], ['bicycles', 18], ['totos', 8], ['cycleRickshaws', 8], ['autos', 5], ['handCart', 6], ['cars', 5], ['goods', 3]];
const COURT = [['bikesAcross', 50], ['autos', 18], ['totos', 14], ['cycleRickshaws', 12], ['bicyclesAcross', 8]];
const COURT_BACK = [['carsAcross', 62], ['bikesAcross', 38]];
/**
 * Clusters on Grand Road. count: least, and how many there are from and to if there is room; angle: of all of them to the street, turn: of
 * each to the others, shift: m that each stands nearer to the houses or further from them
 */
const loose = (types, count, { angle = [0, 0], turn = 0.12, gap, shift = 0.3, hire = false, lean = 0, steer = 0 }) => ({ types, count, angle, turn, gap, shift, hire, lean, steer });
const CLUSTERS = {
  bikes: loose(TWO, [3, 5, 12], { angle: [1.05, 2.09], turn: 0.24, gap: [0.06, 0.4], lean: -0.16, steer: -0.4 }),
  bicycles: loose(['bicycle'], [3, 4, 8], { angle: [1.05, 2.09], turn: 0.2, gap: [0.05, 0.3], lean: -0.09, steer: -0.3 }),
  autos: loose(['auto_rickshaw'], [1, 2, 4], { gap: [0.9, 2.2], hire: true }),
  totos: loose(['battery_rickshaw'], [1, 2, 4], { gap: [0.8, 2], hire: true }),
  cycleRickshaws: loose(['cycle_rickshaw'], [1, 2, 4], { gap: [0.6, 1.6], hire: true }),
  cars: loose(['hatchback', 'saloon', 'jeep'], [1, 1, 2], { angle: [0, 0.3], gap: [1, 2] }),
  handCarts: loose(['hand_cart'], [1, 1, 2], { angle: [0, 0.8], turn: 0.4, gap: [0.6, 1.4] }),
  goods: loose(['goods_carrier'], [1, 1, 1], { angle: [0, 0.2], gap: [1, 1] }),
};
const GRAND = [['bikes', 64], ['bicycles', 6], ['autos', 11], ['totos', 11], ['cycleRickshaws', 11], ['cars', 3], ['handCarts', 2], ['goods', 1]];
const TOGETHER = 0.8; // of the clusters of two-wheelers have a rickshaw or two beside them that wait for passengers,
const TOGETHER_GAP = [1.4, 2.6]; // so many metres further on

/** Where people come together, by kind of landmark: how much goes on in the streets around it. */
const CROWDED = { gate: 1, station: 1, cremation_ground: 1, quarter: 1, market: 1, temple: 0.8, beach: 0.85, lighthouse: 0.8, tank: 0.6 };

/** `look` of a vehicle beside one with the look `last`: another one, whatever number of looks its model has (see models.js). */
const LOOKS = 65520; // the largest multiple of 60 below 2 ** 16
const lookBeside = (rng, last) => (last === null ? rng.int(0, LOOKS - 1) : (last + 60 * rng.int(1, 1000) + (rng.chance(0.5) ? 1 : -1)) % LOOKS);

/** Paint and look for one vehicle after the other, so that no two alike stand side by side. */
function dresser() {
  let last = null;
  return (rng, type) => {
    const all = SPECS[type].tints;
    const others = all.filter(([t]) => last === null || last.type !== type || last.tint !== t);
    last = { type, tint: rng.weighted(others.length ? others : all), look: lookBeside(rng, last?.look ?? null) };
    return { tint: last.tint, look: last.look };
  };
}

/** Width across the kerb that a vehicle at this angle takes, and length along it. */
const depthOf = (type, angle) => SPECS[type].length * sin(angle) + SPECS[type].width * cos(angle);
const spanOf = (type, angle) => SPECS[type].width * sin(angle) + SPECS[type].length * cos(angle);

/**
 * How much of its own half a street can give to parked vehicles, so that those who use the street still get through on
 * their side. `tight`: cars need not, for a rank that finds no better place.
 */
function spare(seg, tight = false) {
  const w = seg.width;
  if (seg.oneway) return w - (w >= 5.2 && !tight ? 3.4 : 2.6);
  return w / 2 - (w >= 4.8 && !tight ? 2.15 : w >= 3.4 ? 1.6 : 1.05);
}

/** One street with its two kerbs. u runs along its line, side +1 is on the left of it. */
class Street {
  /** @param {any} seg @param {number[]} cum @param {Map<any, any[]>} nodes segments by node */
  constructor(seg, cum, nodes) {
    this.seg = seg;
    this.cum = cum;
    this.total = cum[cum.length - 1];
    this.walls = [1, -1].map((side) => (seg.clear?.length === seg.line.length ? seg.clear.map((c) => c[side > 0 ? 0 : 1] ?? 30) : cum.map(() => 30)));
    this.taken = new Map(); // stretches [a, b] in use, per side and row
    // For either end, how far the mouths of other streets reach along each kerb: [left, right].
    this.mouths = [[seg.n0, 0], [seg.n1, cum.length - 1]].map(([node, i]) => this.#mouth(nodes.get(node), i));
  }

  #mouth(others, i) {
    const { seg } = this;
    const p = seg.line[i];
    const q = seg.line[i === 0 ? 1 : i - 1];
    const l = hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [tx, tz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; // into the street
    const out = [2, 2];
    for (const o of others) {
      if (o === seg) continue;
      const near = o.n0 === (i === 0 ? seg.n0 : seg.n1);
      const a = near ? o.line[0] : o.line[o.line.length - 1];
      const b = near ? o.line[1] : o.line[o.line.length - 2];
      const m = hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [ox, oz] = [(b[0] - a[0]) / m, (b[1] - a[1]) / m];
      const c = ox * tx + oz * tz;
      const s = tz * ox - tx * oz; // to the left when looking into the street
      if (c < -0.86) continue; // straight on
      const reach = (o.width ?? 2) / 2 / max(0.35, abs(s)) + (o.motor ? 0 : -NODE_NEAR + 1.5);
      // Seen along the line of the street, left and right change places at its far end.
      const side = s > 0 === (i === 0) ? 0 : 1;
      out[side] = max(out[side], reach);
      out[1 - side] = max(out[1 - side], -2);
    }
    return out;
  }

  /** The part of a kerb that is free of crossings. beside: for vehicles that do not stand on the carriageway */
  range(side, beside) {
    const k = side > 0 ? 0 : 1;
    const c = beside ? NODE_NEAR : NODE_CLEAR;
    return [this.mouths[0][k] + c, this.total - this.mouths[1][k] - c];
  }

  #piece(u) {
    const { cum } = this;
    let i = 0;
    while (i + 2 < cum.length && cum[i + 1] < u) i++;
    return i;
  }

  yawAt(u) {
    const i = this.#piece(u);
    const [a, b] = [this.seg.line[i], this.seg.line[i + 1]];
    return atan2(b[0] - a[0], b[1] - a[1]);
  }

  /** Point at u, `offset` to the left of the line, and the direction of the line there. */
  place(u, offset) {
    const { cum } = this;
    const { line } = this.seg;
    const i = this.#piece(u);
    const t = (u - cum[i]) / max(1e-9, cum[i + 1] - cum[i]);
    const yaw = this.yawAt(u);
    return [line[i][0] + (line[i + 1][0] - line[i][0]) * t + cos(yaw) * offset, line[i][1] + (line[i + 1][1] - line[i][1]) * t - sin(yaw) * offset, yaw];
  }

  /** Least distance from the line to the houses on one side, from u to v. */
  wall(side, u, v) {
    const walls = this.walls[side > 0 ? 0 : 1];
    let least = 30;
    for (let k = 0, n = max(2, Math.ceil((v - u) / 2)); k <= n; k++) least = min(least, along(this.cum, walls, clamp(u + ((v - u) * k) / n, 0, this.total)));
    return least;
  }

  /** Does traffic on this side run against the line? */
  turned(side) {
    const { oneway } = this.seg;
    return oneway ? oneway < 0 : side < 0;
  }

  /** May one stand on this side at all? The other side of a one-way street may be the divider of a wide road. */
  open(side) {
    return !this.seg.oneway || side === this.seg.oneway;
  }

  #list(side, back) {
    const key = side * (back ? 2 : 1);
    if (!this.taken.has(key)) this.taken.set(key, []);
    return this.taken.get(key);
  }

  free(side, a, b, back = false) {
    return this.#list(side, back).every(([c, d]) => b < c || a > d);
  }

  take(side, a, b, back = false) {
    this.#list(side, back).push([a, b]);
  }
}

/**
 * @typedef {{type: string, x: number, z: number, yaw: number, lean: number, steer: number, hire: boolean, tint: number, look: number, seg: string, beside: boolean}} Spot
 *   beside: no part of it stands on the carriageway
 * @typedef {{x: number, z: number, types: string[], name?: string}} RankWish a rank wanted near a point
 * @param {object} input
 * @param {object[]} input.segments all RoadSegments, footpaths included (their mouths are kept free too)
 * @param {import('./zones.js').NoGo} input.nogo
 * @param {import('./walls.js').Walls | null} [input.walls] what of houses stands in the streets
 * @param {{edges: object[]} | null} [input.graph] graph.json, for walking lines that do not follow the middle of a street
 * @param {Array<{x: number, z: number, r?: number}>} [input.keepClear] entrances and the like
 * @param {Array<{x: number, z: number, kind?: string, rings?: any}>} [input.landmarks]
 * @param {RankWish[]} [input.ranks]
 * @param {ReadonlyArray<import('./stand.js').Stand>} [input.stands]
 * @param {Record<string, number[]> | null} [input.beside] walls.json: how much room there is beside Grand Road
 * @returns {{spots: Spot[], ranks: object[], problems: object[]}}
 *   ranks: what was placed for every wish; problems: vehicles of ranks that found no place
 */
export function planRoadside({ segments, nogo, walls = null, graph = null, keepClear: clear = [], landmarks = [], ranks = [], stands = [], beside = null, seed = 1, density = 1 }) {
  const keepClear = [...clear, ...stands.flatMap((s) => s.keep)];
  const spots = [];
  const nodes = new Map();
  for (const s of segments) {
    for (const n of [s.n0, s.n1]) {
      if (!nodes.has(n)) nodes.set(n, []);
      nodes.get(n).push(s);
    }
  }
  const outlines = landmarks.flatMap((l) => {
    const rings = (l.rings ?? []).map((r) => (Array.isArray(r[0]?.[0]) ? r[0] : r)).filter((r) => r.length > 2);
    return rings.length ? rings.map((ring) => ({ ring, x: l.x, z: l.z, r: max(...ring.map((p) => hypot(p[0] - l.x, p[1] - l.z))) })) : [{ ring: null, x: l.x, z: l.z, r: 8 }];
  });
  const kept = (x, z, frontage) =>
    keepClear.some((k) => hypot(k.x - x, k.z - z) < (k.r ?? 4)) ||
    outlines.some((o) => hypot(o.x - x, o.z - z) < o.r + frontage && (!o.ring || closestOnLine(x, z, o.ring, true).dist < frontage));

  const byId = new Map(segments.map((s) => [s.id, s]));
  const ways = carriageways({ segments });
  let walks;
  if (graph) walks = walkingLines(graph, { segments });
  else {
    walks = new Pieces();
    for (const s of segments) walks.add(s.line, 0, s.id);
  }
  /** Does a vehicle stand on another street, or in the way of people on foot? */
  const inTheWay = (seg, x, z, yaw, type) => {
    const [hl, hw] = [SPECS[type].length / 2, SPECS[type].width / 2];
    const [sn, cs] = [sin(yaw), cos(yaw)];
    // Distance from a straight piece to the box, close enough: from the box to points on it.
    const closer = ({ a, b }, reach) => {
      const long = hypot(b[0] - a[0], b[1] - a[1]);
      for (let k = 0, n = Math.ceil(long / 0.8); k <= n; k++) {
        const dx = a[0] + ((b[0] - a[0]) * k) / n - x;
        const dz = a[1] + ((b[1] - a[1]) * k) / n - z;
        if (hypot(max(0, abs(dx * sn + dz * cs) - hl), max(0, abs(dx * cs - dz * sn) - hw)) < reach) return true;
      }
      return false;
    };
    for (const p of ways.near(x, z, hl + OTHER)) {
      const o = byId.get(p.owner);
      if (o === seg || o.way === seg.way || (isGrandRoad(o) && isGrandRoad(seg))) continue;
      if (closer(p, p.half + OTHER)) return true;
    }
    for (const p of walks.near(x, z, hl + WALK)) if (closer(p, WALK)) return true;
    return false;
  };

  // Everybody who has a place, on a grid, for groups at different streets or in different rows.
  const cells = new Map();
  const cellOf = (x, z) => floor(x / 8) * 65536 + floor(z / 8);
  /** Would a vehicle come closer than PASSAGE to somebody who does not stand at the same kerb? */
  const crowds = (row, x, z, yaw, type) => {
    const { length, width } = SPECS[type];
    for (let i = -1; i <= 1; i++) {
      for (let k = -1; k <= 1; k++) {
        for (const o of cells.get(cellOf(x, z) + i * 65536 + k) ?? []) {
          const far = apart(x, z, sin(yaw), cos(yaw), length / 2, width / 2, o.x, o.z, sin(o.yaw), cos(o.yaw), SPECS[o.type].length / 2, SPECS[o.type].width / 2);
          if (far < (o.row === row ? 0.05 : PASSAGE)) return true;
        }
      }
    }
    return false;
  };

  const streets = [];
  for (const seg of segments) {
    if (!usable(seg) || seg.bridge || seg.tunnel) continue;
    const cum = cumulative(seg.line);
    if (cum[cum.length - 1] < 14) continue;
    streets.push(new Street(seg, cum, nodes));
  }

  /**
   * Put a group of vehicles in their places along a street, one after the other: the next one moves on until it does not touch the last.
   * @param {(m: any) => number} acrossOf m to the left of the line of the street @param {(m: any) => number} headingOf from the direction of that line
   * @returns {{at: Array<{x: number, z: number, yaw: number}>, more: number} | null} null if one of them cannot stand there
   */
  const arrange = (street, members, acrossOf, headingOf, frontage, row) => {
    const { seg } = street;
    const at = [];
    let more = 0; // m that the rest of the group moves up or down because the street bends
    let before = null;
    for (const m of members) {
      const { length, width } = SPECS[m.type];
      const across = acrossOf(m);
      let apartFrom = false; // had to move away from the one before
      for (;;) {
        const [x, z, yaw] = street.place(m.u + more, across);
        const heading = yaw + headingOf(m);
        const [sn, cs] = [sin(heading), cos(heading)];
        if (before) {
          const room = apart(x, z, sn, cs, length / 2, width / 2, ...before);
          if (room < NEXT) {
            more += 0.02;
            apartFrom = true;
            continue;
          }
          if (m.gap > 0 && room > m.gap + 0.06 && !apartFrom) {
            more -= 0.02;
            continue;
          }
        }
        if (kept(x, z, frontage) || crowds(row, x, z, heading, m.type) || inTheWay(seg, x, z, heading, m.type) || nogo.touches(x, z, sn, cs, length / 2 + 0.3, width / 2 + 0.3) !== null || walls?.depth(x, z, sn, cs, length / 2 + HOUSE, width / 2 + HOUSE) > 0) return null;
        before = [x, z, sn, cs, length / 2, width / 2];
        at.push({ x, z, yaw: wrap(heading) });
        break;
      }
    }
    return { at, more };
  };

  /**
   * Try to put a group of vehicles at the kerb.
   * @param {Street} street @param {1 | -1} side @param {number} u where it begins @param {number} v where it ends
   * @param {Array<{type: string, u: number, depth: number, across?: number, turn?: number, gap?: number}>} members u: place of the middle; across: m that it stands nearer to the houses than the others; turn: from the angle of the group; gap: to the one before, if they stand side by side
   * @param {object} how `angle` to the kerb, positive with the front towards the houses, `hire`, `bulky`: may stand on the verge
   *   only in part, `tight`: see spare(), `verge`: how far rickshaws for hire may stand off the carriageway, `strip`: m to leave
   *   along the houses, `off`: m from the kerb, for a second row
   * @returns {{a: number, b: number, v: number, depth: number, at: Array<{x: number, z: number, yaw: number}>} | null} v: where it really ends
   */
  const fit = (street, side, u, v, members, { angle = 0, hire = false, bulky = false, tight = false, verge: off = 0.6, frontage = FRONTAGE, strip = 0, off: second = 0 }) => {
    const { seg } = street;
    const half = seg.width / 2;
    // Beside the carriageway stand lamps, poles and stalls: whoever is to be there for certain stays on it, if there is room.
    const whole = hire && off <= 0.6 && spare(seg) >= WIDE;
    const edge = whole ? EDGE_WHOLE : EDGE;
    const deep = max(...members.map((m) => m.depth)) + edge;
    const room = street.wall(side, u - 0.3, v + 0.3) - half; // between the kerb and the houses
    const walk = seg.sidewalk?.[side > 0 ? 'l' : 'r'] ?? 0;
    // How far it may stand off the carriageway. Without a sidewalk that ground is used for parking, too, except by rickshaws
    // for hire, which need it for getting in.
    let verge;
    if (walk > 0 || whole) verge = strip > 0 ? min(0, room - strip + 0.3) : 0; // where the houses leave little of the sidewalk, further into the road
    else if (strip > 0) verge = min(deep, room - strip, seg.cls === 'trunk' && !isGrandRoad(seg) ? VERGE_THROUGH : VERGE);
    else verge = clamp(room - (hire ? 1 : 0.3), 0, hire ? min(off, deep) : bulky ? 1.2 : deep);
    if (second > 0) {
      if (walk > 0 || room < second + deep + STRIP) return null;
      verge = deep + second;
    }
    const depth = deep - verge; // on the carriageway
    const beside = depth <= 0.02;
    const ahead = hire ? PULL_OUT : 0; // the first of a row must be able to leave
    const turned = street.turned(side);
    const [a, b] = turned ? [u - ahead, v] : [u, v + ahead];
    const [from, to] = street.range(side, beside);
    if (a < from || b > to || !street.free(side, a, b, second > 0)) return null;
    if ((strip > 0 && depth > INTRUDE) || depth + 0.05 > max(0.06, spare(seg, tight)) || abs(wrap(street.yawAt(u) - street.yawAt(v))) >= 0.12) return null;
    // Along bare walls only a few two-wheelers, so that people get by.
    if (strip === 0 && room < 0.85 && !(room >= 0.1 && !hire && !angle && deep < 0.9 && members.length <= 2)) return null;
    const found = arrange(street, members, (m) => side * (half - depth + edge / 2 + m.depth / 2 + max(0, deep - edge - m.depth) * (strip > 0 ? 1 : 0.5) + (m.across ?? 0)),
      (m) => (turned ? PI : 0) + angle + (m.turn ?? 0), frontage, `${seg.id} ${side} ${second > 0}`);
    if (found === null || b + found.more > to || !street.free(side, a, b + found.more, second > 0)) return null;
    for (const p of found.at) p.beside = beside;
    return { a, b: b + found.more, v: v + found.more, depth, at: found.at };
  };
  const occupy = (placed, owner) => {
    spots.push(...placed);
    for (const { type, x, z, yaw } of placed) {
      const key = cellOf(x, z);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ type, x, z, yaw, row: owner });
    }
  };
  const settle = (street, side, u, members, place, dress, back = false) => {
    const placed = members.map((m, i) => ({ type: m.type, seg: street.seg.id, ...place.at[i], ...dress(m, place.at[i]) }));
    occupy(placed, `${street.seg.id} ${side} ${back}`);
    street.take(side, place.a, place.b, back);
    return placed;
  };

  for (const stand of stands) {
    const open = ({ x, z, yaw, type }) => nogo.touches(x, z, sin(yaw), cos(yaw), SPECS[type].length / 2 + 0.3, SPECS[type].width / 2 + 0.3) === null;
    occupy(spotsIn(stand, { seed, density, tinted: dresser() }).filter(open), `stand ${stand.name}`);
  }
  const found = planRanks({ ranks, streets, fit, settle, seed });
  if (density <= 0) return { spots, ...found };

  /** 0..1: how much goes on around a place. */
  const crowded = (x, z) => {
    let most = landmarks.length ? 0 : 0.5;
    for (const l of landmarks) if (CROWDED[l.kind]) most = max(most, CROWDED[l.kind] * clamp(1.4 - hypot(l.x - x, l.z - z) / 700, 0, 1));
    return most;
  };
  const stations = landmarks.filter((l) => l.kind === 'station');

  for (const street of streets) {
    const { seg } = street;
    const [mx, mz] = street.place(street.total / 2, 0);
    const rank = RANK[seg.cls] ?? 0;
    const busy = isGrandRoad(seg) ? 1 : crowded(mx, mz);
    const court = rank < 2 && stations.find((l) => closestOnLine(l.x, l.z, seg.line).dist < FORECOURT);
    if (rank >= 5 && busy < 0.3) continue; // through roads out of town
    const main = rank >= 2 && seg.width >= 6.4;
    for (const side of [1, -1]) {
      if (!street.open(side)) continue;
      const rng = new Rng(seed, 'kerb', seg.id, side);
      const plan = { street, side, rng };
      if (isGrandRoad(seg) && beside?.[seg.id]) clusters({ ...plan, first: beside[seg.id], density });
      else if (main && busy >= 0.3) line({ ...plan, mix: busy > 0.65 ? BUSY : MAIN, share: 0.68 * busy, density });
      else if (court) {
        line({ ...plan, mix: COURT, share: 0.6, density, verge: VERGE, around: court });
        line({ ...plan, mix: COURT_BACK, share: 0.4, density, off: VERGE + AISLE, around: court });
      } else line({ ...plan, mix: main ? MAIN : SMALL, mean: main ? 24 : 40, density });
    }
  }
  return { spots, ...found };

  /** Clusters beside a carriageway of Grand Road. first: how far from its line the first solid thing stands there, in decimetres, metre by metre */
  function clusters({ street, side, rng, first, density: many }) {
    const { seg } = street;
    const half = seg.width / 2;
    const turned = street.turned(side);
    const row = `${seg.id} ${side} false`;
    const [from, to] = street.range(side, true);
    const roomTo = (u, v) => {
      let least = Infinity;
      for (let i = max(0, floor(u)); i <= min(first.length - 1, floor(v)); i++) least = min(least, first[i] / 10);
      return least;
    };
    const tinted = dresser();
    /** So many of a kind, one beside the other, from u on. */
    const some = (g, u, count = rng.int(g.count[1], g.count[2])) => {
      const angle = rng.range(...g.angle) * (rng.chance(0.75) ? 1 : -1); // most with the front towards the houses
      const long = (type) => SPECS[type].width * abs(sin(angle)) + SPECS[type].length * abs(cos(angle));
      const members = [];
      for (let i = 0; i < count; i++) {
        const type = rng.pick(g.types);
        const { length, width } = SPECS[type];
        const last = members[i - 1];
        const gap = last ? rng.range(...g.gap) : 0;
        const turn = rng.range(-g.turn, g.turn);
        const span = long(type);
        members.push({ type, u: last ? last.u + (last.span + span) / 2 + gap : u + span / 2, gap, turn, span, shift: rng.range(-g.shift, g.shift), depth: abs(sin(angle + turn)) * length + abs(cos(angle + turn)) * width });
      }
      return { members, angle, wish: rng.range(...BEFORE) };
    };
    /** Put them there, or as many of them as there is room for. */
    const put = (g, { members, angle, wish }, before = APART[0] / 2) => {
      for (let n = members.length; n >= g.count[0]; n--) {
        const [a, z] = [members[0], members[n - 1]];
        const [u0, u1] = [a.u - a.span / 2, z.u + z.span / 2];
        if (u1 > to) continue;
        const them = members.slice(0, n);
        const deep = max(...them.map((m) => m.depth + 2 * abs(m.shift)));
        const room = roomTo(u0 - 0.5, u1 + 0.5);
        // As far in front of what stands there as was meant, but not on the carriageway; those for hire beside its edge.
        const inner = g.hire ? half + min(NEAR_EDGE, HIRED - max(...them.map((m) => m.depth / 2 + abs(m.shift) / 3))) : max(half - ONTO, room - wish - deep);
        if (room - inner - deep < BEFORE[0] || !street.free(side, u0 - before, u1 + APART[0] / 2)) continue;
        const found = arrange(street, them, (m) => side * (inner + (g.hire ? m.depth / 2 + abs(m.shift) / 3 : deep / 2 + m.shift)), (m) => (turned ? PI : 0) + angle + m.turn, FRONTAGE, row);
        if (!found || u1 + found.more > to || roomTo(u0 - 0.5, u1 + found.more + 0.5) < room) continue;
        // On the inside of a bend the next piece of the street is nearer than the one they were measured from.
        if (found.at.some((p, i) => {
          const { dist } = closestOnLine(p.x, p.z, street.seg.line, false);
          return dist - them[i].depth / 2 < half - ONTO - 0.15 || (g.hire && dist > half + HIRED + 0.1);
        })) continue;
        for (const p of found.at) p.beside = inner >= half;
        return { a: u0, b: u1 + found.more, at: found.at, them };
      }
      return null;
    };
    for (let u = from + rng.range(0, 8); u < to - 2; ) {
      // What there is room for: another kind if the first one is too long.
      let [g, done] = [null, null];
      for (let k = 0; k < 4 && !done; k++) {
        g = CLUSTERS[rng.weighted(GRAND)];
        done = put(g, some(g, u));
      }
      if (!done) {
        u += 1.5;
        continue;
      }
      const dress = (g) => (m) => {
        const paint = tinted(rng, m.type);
        const upright = g.lean !== 0 && rng.chance(0.2); // on the main stand
        return { hire: g.hire, lean: upright ? 0 : g.lean * rng.range(0.85, 1.15), steer: upright ? rng.range(-0.1, 0.1) : (g.steer || rng.range(-0.3, 0.3)) * rng.range(0.3, 1.2), ...paint };
      };
      settle(street, side, u, done.them, done, dress(g));
      u = done.b;
      if (g.lean !== 0 && rng.chance(TOGETHER)) {
        const others = CLUSTERS[rng.pick(['autos', 'totos', 'cycleRickshaws'])];
        const more = put(others, some(others, u + rng.range(...TOGETHER_GAP), rng.int(1, 2)), 0.6);
        if (more) {
          settle(street, side, u, more.them, more, dress(others));
          u = more.b;
        }
      }
      u += rng.range(...APART) / many;
    }
  }

  /**
   * Fill one kerb with groups. share: part of its length that they take, with short gaps between them; or mean: m from one
   * group to the next, where there are only a few. around: only near this place
   */
  function line({ street, side, rng, mix, share = 0, mean = 0, density: many, off = 0, verge = 0.6, around = null }) {
    const strip = share > 0 ? STRIP : 0;
    const part = min(0.85, share * many);
    const [from, to] = street.range(side, share > 0);
    let u = from + (share > 0 ? rng.range(0, 3) : rng.range(0, mean / many));
    const tinted = dresser();
    while (u < to - 1) {
      if (around) {
        const [x, z] = street.place(u, 0);
        if (hypot(x - around.x, z - around.z) > FORECOURT) {
          u += 3;
          continue;
        }
      }
      const name = rng.weighted(mix);
      const g = GROUPS[name];
      const across = g.angle !== null;
      const angle = across ? rng.range(...g.angle) : 0;
      const nose = rng.chance(0.7) ? 1 : -1; // front towards the houses, or the other way round
      const members = [];
      let v = u;
      for (let i = 0, count = rng.int(...g.count); i < count; i++) {
        const type = rng.pick(g.types);
        const { length, width } = SPECS[type];
        const last = members[i - 1];
        const half = spanOf(type, angle) / 2;
        let place = u + half;
        const gap = last && across ? rng.range(...g.gap) : 0;
        if (last && across) place = last.u + ((SPECS[last.type].width + width) / 2 + gap) / sin(angle);
        else if (last) place = v + g.gap * rng.range(0.8, 1.6) + half;
        if (place + half - u > LONGEST) break;
        members.push({ type, u: place, depth: depthOf(type, angle), across: across ? rng.range(-0.1, 0) : 0, turn: rng.range(-0.02, 0.02), gap });
        v = place + half;
      }
      const how = { angle: angle * nose, hire: g.hire, bulky: name === 'cars' || name === 'goods', strip: strip && !g.hire ? strip : 0, off, verge };
      let place = fit(street, side, u, v, members, how);
      // Rather a short row than none, and in a narrow street rather one along the kerb.
      while (!place && across && members.length > 3) {
        members.pop();
        const last = members[members.length - 1];
        v = last.u + spanOf(last.type, angle) / 2;
        place = fit(street, side, u, v, members, how);
      }
      if (!place && share > 0 && off === 0 && SPECS[members[0].type].leans) {
        v = u;
        members.length = min(members.length, 4);
        for (const m of members) {
          const { length } = SPECS[m.type];
          Object.assign(m, { u: v + length / 2, depth: depthOf(m.type, 0), across: 0, gap: 0 });
          v += length + GROUPS.bikesParallel.gap * rng.range(0.8, 1.6);
        }
        const last = members[members.length - 1];
        v = last.u + SPECS[last.type].length / 2;
        place = fit(street, side, u, v, members, { ...how, angle: 0 });
      }
      if (!place) {
        u += share > 0 ? 1.5 : rng.range(0.35, 1.65) * (mean / many) + v - u;
        continue;
      }
      settle(street, side, u, members, place, (m) => {
        const paint = tinted(rng, m.type);
        const upright = g.lean !== 0 && rng.chance(0.2); // on the main stand
        return {
          hire: g.hire,
          lean: upright ? 0 : g.lean * rng.range(0.85, 1.15), steer: upright ? rng.range(-0.1, 0.1) : g.steer * rng.range(0.3, 1.2),
          ...paint,
        };
      }, off > 0);
      const long = place.v - u;
      u = place.v + (share > 0 ? max(PASSAGE, ((long * (1 - part)) / part) * rng.range(0.4, 1.6)) : rng.range(0.35, 1.65) * (mean / many));
    }
  }
}

/** Rickshaw ranks near given points, in one row or several, at the nearest kerb where they may stand. */
function planRanks({ ranks, streets, fit, settle, seed }) {
  const placed = [];
  const problems = [];
  ranks.forEach((wish, index) => {
    const unknown = wish.types.filter((t) => !SPECS[t]);
    if (unknown.length) throw new Error(`Traffic: unknown vehicle in a rank: ${unknown.join(', ')}`);
    // Every kerb around, by distance.
    const near = [];
    for (const street of streets) {
      const { dist } = closestOnLine(wish.x, wish.z, street.seg.line);
      if (dist > RANK_REACH || street.seg.width < 3.4) continue;
      for (const side of [1, -1]) if (street.open(side)) near.push({ street, side });
    }
    const search = (types, how) => {
      const members = [];
      let long = 0;
      types.forEach((type, i) => {
        if (i > 0) long += type === types[i - 1] ? 0.9 : LEAVE; // each kind has one that can leave at once
        members.push({ type, back: long + SPECS[type].length / 2, depth: depthOf(type, 0) });
        long += SPECS[type].length;
      });
      const places = [];
      for (const { street, side } of near) {
        if (!how.through && (RANK[street.seg.cls] ?? 0) >= 5) continue;
        const [from, to] = street.range(side, false);
        for (let u = from; u + long < to; u += 1.5) {
          const [x, z] = street.place(u + long / 2, 0);
          const d = hypot(x - wish.x, z - wish.z);
          if (d <= RANK_REACH) places.push({ d, street, side, u });
        }
      }
      places.sort((p, q) => p.d - q.d);
      for (const { d, street, side, u } of places) {
        // The first in the list stands in front.
        const at = members.map((m) => ({ ...m, u: street.turned(side) ? u + m.back : u + long - m.back }));
        const place = fit(street, side, u, u + long, at, { hire: true, ...how });
        if (place) return { d, street, side, u, long, at, place };
      }
      return null;
    };
    let left = wish.types.slice();
    const here = [];
    // From the usual rules to the least that still leaves junctions, gates and closed ground alone.
    for (const how of [{}, { frontage: 9, tight: true }, { frontage: 9, tight: true, verge: 3, through: true }]) {
      for (let n = left.length; n > 0 && left.length; n = min(n - 1, left.length)) {
        const whole = search(left.slice(0, n), how);
        // Rather two short rows close by than a long one far away.
        const single = n > 1 ? search(left.slice(0, 1), how) : whole;
        if (!whole || whole.d > single.d + 45) continue;
        const rng = new Rng(seed, 'rank', index, here.length);
        const tinted = dresser();
        here.push(...settle(whole.street, whole.side, whole.u, whole.at, whole.place, (m) => {
          const paint = tinted(rng, m.type);
          return { hire: true, rank: index, lean: 0, steer: rng.range(-0.15, 0.15), ...paint };
        }));
        left = left.slice(n);
        n = left.length + 1;
      }
    }
    placed.push({ x: wish.x, z: wish.z, name: wish.name ?? null, vehicles: here.map((s) => ({ type: s.type, x: s.x, z: s.z, yaw: s.yaw, dist: hypot(s.x - wish.x, s.z - wish.z) })) });
    if (left.length) problems.push({ x: wish.x, z: wish.z, name: wish.name ?? null, types: left, reason: near.length ? 'no-free-kerb-within-120-m' : 'no-street-for-rickshaws-within-120-m' });
  });
  return { ranks: placed, problems };
}
