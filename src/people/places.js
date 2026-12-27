// How busy each stretch of the walking network is, and which part of its width people use.
//
// MODELLED: no pedestrian counts for Puri were found. The numbers are for the morning of an ordinary day in December, chosen
// so that people fill the picture in front of the Lion Gate, on Grand Road towards the temple and on the beach at Swargadwar,
// that all of Grand Road is lively, mostly along its shops, that people stand before the other gates too and walk round the
// temple, that they wait with their luggage in front of the station, that Golden Beach is calmer, markets are busy and lanes
// quiet: seven or eight people on their way per 100 m, and about as many at home there (doorsteps.js). What is known of this from search excerpts of press reports, and how sure it is: docs/references/people.md,
// section 7. Ordinary streets count people per metre of way, crowded places per square metre of the ground that people use.
// Nobody lingers near the cremation ground, and nothing of what happens there is shown.

import { closestOnLine, pointInPolygon } from '../shared/polygon.js';
import { hash32 } from '../shared/rng.js';
import { clamp, lerp, smoothstep, span } from './mathx.js';

export const KIND = Object.freeze({ LANE: 0, STREET: 1, TEMPLE: 2, MARKET: 3, BEACH: 4, CALM_BEACH: 5, COURT: 6, GRAND: 7, STATION: 8, GATE: 9, ROUND: 10 });

/** Ordinary streets, people per metre. */
const BASE = { trunk: 0.05, primary: 0.1, secondary: 0.1, tertiary: 0.08, unclassified: 0.055, residential: 0.07, living_street: 0.08, service: 0.045, pedestrian: 0.2, footway: 0.08, steps: 0.08 };
/** Grand Road is marked in the data on all its parts; the name, which some of them lack, is for data without that mark. */
export const isGrandRoad = (e) => e.seg?.street === 'grand-road' || /grand road|bada ?danda/i.test(e.name?.en ?? '');

/**
 * Crowded ground: people per square metre, `most` up to `full` metres from the place, falling to `least` at `reach`.
 * `on`: ground (open areas), grand (Grand Road) or street (all other streets).
 */
const CROWDS = [
  { at: 'lion-gate', on: 'ground', full: 32, reach: 130, most: 0.22, least: 0.05, kind: KIND.TEMPLE },
  { at: 'lion-gate', on: 'grand', full: 70, reach: 380, most: 0.11, least: 0.05, kind: KIND.TEMPLE },
  { at: 'lion-gate', on: 'street', full: 40, reach: 170, most: 0.09, least: 0.02, kind: KIND.TEMPLE },
  { at: [440, -292], on: 'grand', full: 110, reach: 330, most: 0.085, least: 0.04, kind: KIND.MARKET },
  { at: [440, -292], on: 'street', full: 50, reach: 170, most: 0.09, least: 0.02, kind: KIND.MARKET },
  { at: 'swargadwar-quarter', on: 'street', full: 110, reach: 300, most: 0.09, least: 0.015, kind: KIND.MARKET },
  { at: [230, 1290], on: 'ground', full: 190, reach: 520, most: 0.08, least: 0.014, kind: KIND.BEACH },
  { at: 'golden-beach', on: 'ground', full: 60, reach: 260, most: 0.03, least: 0.008, kind: KIND.CALM_BEACH },
  { at: 'south-gate', on: 'ground', full: 18, reach: 70, most: 0.07, least: 0.02, kind: KIND.GATE },
  { at: 'west-gate', on: 'ground', full: 18, reach: 70, most: 0.07, least: 0.02, kind: KIND.GATE },
  { at: 'north-gate', on: 'ground', full: 18, reach: 70, most: 0.07, least: 0.02, kind: KIND.GATE },
  { at: 'gundicha-gate', on: 'grand', full: 30, reach: 160, most: 0.1, least: 0.03, kind: KIND.GATE },
  { at: 'puri-station', on: 'street', full: 55, reach: 125, most: 0.044, least: 0.004, kind: KIND.STATION },
];
/** The walks round the temple, between its wall and the ring road: people per square metre, who go round it or rest there. */
const ROUND = 0.0175;
/** Open ground beside a street that no way on the map leads over, by its corners: people per square metre stand about there. */
const YARDS = [
  { at: 'gundicha-gate', density: 0.09, kind: KIND.GATE, ring: [[2171, -1304], [2178, -1313], [2186, -1322], [2191, -1333], [2194, -1333], [2195, -1318], [2193, -1305], [2196, -1289], [2183, -1285], [2175, -1290]] },
];
/** Grand Road where vehicles drive on it, people per metre of each carriageway. */
const GRAND = 0.6;
/** People use the ground beside Grand Road as far as the houses, or this many metres where the map has none within SIGHT metres. */
const APRON = 15;
const SIGHT = 30;
/** Most of them within this many metres of the houses; so many times fewer per square metre elsewhere. */
export const FRONT = 6;
const ELSEWHERE = 0.45;
/** Half the strip between the two carriageways of Grand Road that people use. */
const MIDDLE = 0.9;

/** Places that draw some people. `at`: landmark or position; `add`: people per metre at its middle; `on`: only on such edges. */
const FOCI = [
  { at: 'lion-gate', reach: 210, add: 0.1, kind: KIND.TEMPLE },
  { at: [440, -292], reach: 230, add: 0.1, kind: KIND.MARKET },
  { at: 'swargadwar-quarter', reach: 330, add: 0.08, kind: KIND.MARKET },
  { at: 'puri-station', reach: 130, add: 0.14, kind: KIND.STATION },
  { at: 'gundicha-gate', reach: 150, add: 0.16, kind: KIND.GATE },
  { at: 'narendra-tank', reach: 170, add: 0.05, kind: KIND.STREET },
  { at: 'puri-lighthouse', reach: 130, add: 0.05, kind: KIND.STREET },
];
/** Where people who are going somewhere go. */
export const GOALS = ['lion-gate', [440, -292], 'swargadwar-quarter', 'golden-beach', 'gundicha-gate', 'puri-station'];

/** Lines over open ground form a net: one metre of them stands for less ground than a metre of street. */
const NET = 0.36;
/** Some stretches of a way are livelier than others, always the same ones. */
function lively(e, x, z) {
  const t = (x * 0.86 - z * 0.51) / 42;
  const i = Math.floor(t);
  const at = (k) => 0.55 + 0.9 * (hash32('lively', e.id.split('#')[0], k) / 2 ** 32);
  return lerp(at(i), at(i + 1), smoothstep(0, 1, t - i));
}
/** The strips of open ground north, west and south of the temple. */
const WALKS = /^parikrama/;
/** Closed to vehicles only while the festival lasts: on ordinary days this is a street like any other. */
const FESTIVAL = /festival/;
/** Streets without vehicles, whether the data say so or not. */
const ON_FOOT = new Set(['pedestrian', 'footway', 'path', 'steps', 'cycleway']);
const PIECE = 10; // metres of way per entry of the list
const QUIET = 55; // metres around the cremation ground
const CELL = 40;
const WALL_GAP = 0.45; // from the middle of a body to a wall
/** Direction of the sea, the same along the whole coast: south-south-east. */
export const SEAWARD = 0.35;
const SHORE = 40; // metres towards the sea that people spread over from a line along the beach, if the sand reaches that far
const DUNE = 20; // so many of them count in full, those closer to the water
const SEASIDE = 0.75; // ... for this share
const WIDE = 20; // metres on both sides of a street without vehicles that people use at most
const SQUARE = 3; // metres: ground is shared out between ways in squares of this size
export const BLOCK = 20; // metres: people are counted in squares of this size
const blockKey = (x, z) => (Math.floor(x / BLOCK) + 5000) * 10007 + Math.floor(z / BLOCK) + 5000;

/** Middles of the squares that lie in a polygon. @returns {Array<[number, number]>} */
function squaresIn(ring) {
  const [xs, zs] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  const out = [];
  for (let i = Math.floor(Math.min(...xs) / SQUARE); i <= Math.max(...xs) / SQUARE; i++) {
    for (let j = Math.floor(Math.min(...zs) / SQUARE); j <= Math.max(...zs) / SQUARE; j++) {
      const [x, z] = [(i + 0.5) * SQUARE, (j + 0.5) * SQUARE];
      if (pointInPolygon(x, z, [ring])) out.push(/** @type {[number, number]} */ ([x, z]));
    }
  }
  return out;
}

export class Places {
  /** @param {{nav: import('../core/nav.js').NavGraph, zones?: any, landmarks?: any[]}} o */
  constructor({ nav, zones = null, landmarks = [] }) {
    this.nav = nav;
    const marks = new Map(landmarks.map((l) => [l.id, l]));
    const spot = (at) => (typeof at === 'string' ? (marks.has(at) ? [marks.get(at).x, marks.get(at).z] : null) : landmarks.length ? at : null);
    this.foci = FOCI.map((f) => ({ ...f, at: spot(f.at) })).filter((f) => f.at);
    this.crowds = CROWDS.map((f) => ({ ...f, at: spot(f.at) })).filter((f) => f.at);
    /** The temple that people walk round. */
    this.temple = spot('jagannath-temple');
    this.quiet = landmarks.filter((l) => l.kind === 'cremation_ground').map((l) => l.rings?.[0] ?? [[l.x, l.z]]);

    const n = nav.edges.length;
    /** People use the whole width: open ground, or a street without vehicles. */
    this.open = new Uint8Array(n);
    this.grand = new Uint8Array(n);
    this.court = new Uint8Array(n);
    /** Walks round the temple outside its wall. */
    this.round = new Uint8Array(n);
    /** Set by the crowd: people do not use this way at present. */
    this.shut = new Uint8Array(n);
    /** Half the width of the carriageway of a street with vehicles, 0 elsewhere; and the widest of them. */
    this.drives = new Float32Array(n);
    this.widest = 0;
    /** Free distance to the left and to the right of the edge at its points. @type {Array<[Float32Array, Float32Array] | null>} */
    this.clear = nav.edges.map((e) => {
      const list = e.seg?.clear;
      if (!list || list.length !== e.line.length) return null;
      const [p, q] = [e.seg.line[0], e.line[0]];
      const same = span(p[0] - q[0], p[1] - q[1]) <= span(p[0] - e.line.at(-1)[0], p[1] - e.line.at(-1)[1]);
      const at = (i) => (same ? list[i] : [list[list.length - 1 - i][1], list[list.length - 1 - i][0]]);
      return [Float32Array.from(e.line, (_, i) => at(i)[0]), Float32Array.from(e.line, (_, i) => at(i)[1])];
    });
    /** Lines of Grand Road with vehicles in one direction: the side on which the houses are, 1 left, -1 right; 0 elsewhere. */
    this.houses = new Int8Array(n);
    /** ... and how far the line of the other carriageway is away on the other side. */
    this.apart = new Float32Array(n);
    /** Half the width to be used at both ends of lines over open ground. */
    this.ends = new Float32Array(2 * n);
    nav.edges.forEach((e, i) => [e.a, e.b].forEach((node, k) => (this.ends[2 * i + k] = nav.edgesAt(node).every((q) => nav.edges[q].kind === 'area') ? 6.5 : 1.2)));
    /** Lines along the beach: which side of them the sea is on, 1 left, -1 right; 0 elsewhere. */
    this.sea = new Int8Array(n);
    nav.edges.forEach((e, i) => {
      if (e.kind !== 'area' || !/beach/.test(e.id)) return;
      const [a, b] = [e.line[0], e.line.at(-1)];
      const l = span(b[0] - a[0], b[1] - a[1]);
      // Left of the line is (dz, -dx).
      const towards = ((b[1] - a[1]) * Math.sin(SEAWARD) - (b[0] - a[0]) * Math.cos(SEAWARD)) / Math.max(l, 1e-6);
      // Nobody is drawn to the water in front of the cremation ground.
      const quiet = [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]].some(([x, z]) => this.quietDistance(x, z) < QUIET);
      if (Math.abs(towards) > 0.75 && !quiet) this.sea[i] = towards > 0 ? 1 : -1;
    });
    const pieces = [];
    const mid = { x: 0, z: 0, dx: 1, dz: 0 };
    nav.edges.forEach((e, i) => {
      nav.pointOnEdge(i, e.length / 2, mid);
      const here = zones?.at(mid.x, mid.z) ?? [];
      const free = here.some((q) => q.noVehicles === true && !FESTIVAL.test(q.id));
      this.open[i] = e.kind === 'area' || free || e.seg?.motor === false || e.seg?.cls === 'pedestrian' ? 1 : 0;
      this.grand[i] = isGrandRoad(e) ? 1 : 0;
      if (!this.open[i] && e.kind === 'street' && e.seg && !e.seg.steps && e.seg.width > 0 && !ON_FOOT.has(e.seg.cls)) this.drives[i] = e.seg.width / 2;
      this.widest = Math.max(this.widest, this.drives[i]);
      const court = here.some((q) => q.walkOnly === true);
      this.court[i] = court ? 1 : 0;
      this.round[i] = this.temple && e.kind === 'area' && !court && here.some((q) => WALKS.test(q.id)) ? 1 : 0;
      const parts = Math.max(1, Math.ceil(e.length / PIECE));
      for (let k = 0; k < parts; k++) {
        const from = (k / parts) * e.length;
        const to = ((k + 1) / parts) * e.length;
        nav.pointOnEdge(i, (from + to) / 2, mid);
        const { busy, kind } = this.#busyAt(mid.x, mid.z, i, court, free);
        pieces.push({ index: pieces.length, edge: i, from, to, x: mid.x, z: mid.z, people: busy * (to - from), kind });
      }
    });
    nav.edges.forEach((e, i) => {
      if (!this.grand[i] || this.open[i] || !e.seg?.oneway) return;
      // They drive on the left: from there one gets to the houses.
      const [p, q] = [e.seg.line[0], e.line[0]];
      const same = span(p[0] - q[0], p[1] - q[1]) <= span(p[0] - e.line.at(-1)[0], p[1] - e.line.at(-1)[1]);
      this.houses[i] = same === e.seg.oneway > 0 ? 1 : -1;
      nav.pointOnEdge(i, e.length / 2, mid);
      const other = nav.nearest(mid.x, mid.z, { maxDist: 24, accept: (o) => o.seg?.oneway && isGrandRoad(o) && o.id.split('#')[0] !== e.id.split('#')[0] });
      this.apart[i] = clamp(other?.dist ?? 11, 9, 16);
    });
    /** Pieces of way: people expected on each, and what kind of place it is. */
    this.pieces = pieces;
    /** Open ground beside a street: its corners, squares of it, [x, z], and the share of its people that is missing, set by the crowd. */
    this.yards = YARDS.filter((y) => marks.has(y.at)).map((y) => ({ ...y, spots: squaresIn(y.ring), lack: 0 })).filter((y) => y.spots.length)
      .map((y) => ({ ...y, people: y.density * SQUARE * SQUARE * y.spots.length }));
    this.#shareOut();
    this.grid = new Map();
    pieces.forEach((p, i) => {
      const key = this.#cell(p.x, p.z);
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(i);
    });
    this.fields = GOALS.map((at) => spot(at)).filter(Boolean).map(([x, z]) => this.#field(x, z)).filter(Boolean);
  }

  /**
   * Counts crowded ground, once where the strips of several ways overlap, and collects everything in blocks.
   */
  #shareOut() {
    const { nav, pieces } = this;
    const q = { x: 0, z: 0, dx: 1, dz: 0 };
    const strip = /** @type {[number, number]} */ ([0, 0]);
    /** Squares of ground beside the pieces: which piece, where, how much. */
    const [who, xs, zs, area, weight] = [[], [], [], [], []];
    const claims = new Map();
    const square = (x, z) => (Math.floor(x / SQUARE) + 30000) * 100003 + Math.floor(z / SQUARE) + 30000;
    pieces.forEach((p, k) => {
      const parts = Math.max(1, Math.round((p.to - p.from) / SQUARE));
      const step = (p.to - p.from) / parts;
      for (let i = 0; i < parts; i++) {
        const s = p.from + (i + 0.5) * step;
        nav.pointOnEdge(p.edge, s, q);
        for (const side of /** @type {(1 | -1)[]} */ ([1, -1])) {
          const [inner, outer] = this.strip(p.edge, s, side, strip);
          const street = this.grand[p.edge] && !this.open[p.edge];
          const across = Math.max(1, Math.round((outer - inner) / SQUARE));
          for (let j = 0; j < across; j++) {
            const away = inner + ((j + 0.5) * (outer - inner)) / across;
            const off = side * away;
            const [x, z] = [q.x + q.dz * off, q.z - q.dx * off];
            weight.push(street && (outer - away > FRONT || this.houses[p.edge] === -side) ? ELSEWHERE : this.sea[p.edge] === side && away > DUNE ? SEASIDE : 1);
            who.push(k);
            xs.push(x);
            zs.push(z);
            area.push((step * (outer - inner)) / across);
            const key = square(x, z);
            claims.set(key, (claims.get(key) ?? 0) + 1);
          }
        }
      }
    });
    const count = new Float64Array(pieces.length);
    who.forEach((k, i) => (count[k] += weight[i]));
    const base = Float64Array.from(pieces, (p) => p.people);
    const strongest = new Float64Array(pieces.length);
    for (const p of pieces) p.people = 0;
    /** @type {Map<number, {x: number, z: number, people: number, pieces: Map<any, number>}>} */
    const blocks = new Map();
    who.forEach((k, i) => {
      const p = pieces[k];
      const [x, z] = [xs[i], zs[i]];
      const crowd = this.#crowdAt(x, z, p.edge);
      const usual = (base[k] * weight[i]) / count[k];
      const more = crowd ? (crowd.density * area[i] * weight[i]) / claims.get(square(x, z)) : 0;
      const people = Math.max(usual, more);
      if (more > strongest[k] && more >= usual) {
        strongest[k] = more;
        p.kind = crowd.kind;
      }
      if (people <= 0) return;
      p.people += people;
      const key = blockKey(x, z);
      let b = blocks.get(key);
      if (!b) blocks.set(key, (b = { x: (Math.floor(x / BLOCK) + 0.5) * BLOCK, z: (Math.floor(z / BLOCK) + 0.5) * BLOCK, people: 0, pieces: new Map() }));
      b.people += people;
      b.pieces.set(p, (b.pieces.get(p) ?? 0) + people);
    });
    // Yards: whoever is there came from the street, but it is in the yard that somebody is missing if he does not.
    for (const { ring, density, kind, spots } of this.yards) {
      const [x, z] = ring.reduce(([a, b], p) => [a + p[0] / ring.length, b + p[1] / ring.length], [0, 0]);
      const way = nav.nearest(x, z, { maxDist: 80, accept: (e) => e.kind === 'street' });
      if (!way) continue;
      for (const spot of spots) {
        if (claims.has(square(spot[0], spot[1])) || this.besideRoad(spot[0], spot[1], 1) < 1) continue;
        const key = blockKey(spot[0], spot[1]);
        let b = blocks.get(key);
        if (!b) blocks.set(key, (b = { x: (Math.floor(spot[0] / BLOCK) + 0.5) * BLOCK, z: (Math.floor(spot[1] / BLOCK) + 0.5) * BLOCK, people: 0, pieces: new Map() }));
        let p = [...b.pieces.keys()].find((q) => q.spots);
        if (!p) p = { index: -1, edge: way.edge, from: way.along, to: way.along, x: b.x, z: b.z, people: 0, kind, spots: [] };
        const people = density * SQUARE * SQUARE;
        p.spots.push(spot);
        p.people += people;
        b.people += people;
        b.pieces.set(p, (b.pieces.get(p) ?? 0) + people);
      }
    }
    /**
     * Squares of 20 m with somebody to be expected in them, how many of these in lanes and how many along Grand Road, and the pieces
     * of way that bring them there.
     */
    const of = (list, kind) => list.reduce((sum, [p, n]) => sum + (p.kind === kind ? n : 0), 0);
    this.blocks = [...blocks.values()].map((b) => {
      const list = [...b.pieces];
      return { x: b.x, z: b.z, people: b.people, lanes: of(list, KIND.LANE), grand: of(list, KIND.GRAND), pieces: list.map(([p]) => p), shares: list.map(([, n]) => n) };
    });
    this.blockOf = new Map(this.blocks.map((b, i) => [blockKey(b.x, b.z), i]));
  }

  /** The yard that a point is in, or that is so close to it, or null. */
  yardAt(x, z, reach = 0) {
    return this.yards.find(({ ring }) => pointInPolygon(x, z, [ring]) || (reach > 0 && closestOnLine(x, z, [...ring, ring[0]]).dist < reach)) ?? null;
  }

  /** Index of the block at a point, -1 where nobody is expected. */
  blockAt(x, z) {
    return this.blockOf.get(blockKey(x, z)) ?? -1;
  }

  /** People per square metre at a point beside an edge, and the kind of place that brings them there. */
  #crowdAt(x, z, edge) {
    const e = this.nav.edges[edge];
    const on = e.kind === 'area' ? 'ground' : this.grand[edge] ? 'grand' : e.kind === 'street' || e.kind === 'path' ? 'street' : null;
    let best = null;
    for (const f of this.crowds) {
      if (f.on !== on || (f.kind === KIND.GATE && this.court[edge])) continue;
      const d = span(f.at[0] - x, f.at[1] - z);
      if (d >= f.reach) continue;
      const t = clamp((d - f.full) / (f.reach - f.full), 0, 1);
      const density = f.most + (f.least - f.most) * t * t * (3 - 2 * t);
      if (!best || density > best.density) best = { density, kind: f.kind };
    }
    if (this.round[edge] && (!best || best.density < ROUND)) best = { density: ROUND, kind: KIND.ROUND };
    if (!best) return null;
    // The precinct is ground of its own; side lanes get a small share of a busy place.
    if (on === 'ground' && best.kind === KIND.TEMPLE && this.court[edge]) return { density: 0.03, kind: KIND.COURT };
    const cls = e.seg?.cls;
    if (on === 'street' && best.kind !== KIND.STATION && (cls === 'residential' || cls === 'service' || cls === 'living_street')) best.density *= 0.4;
    if (this.quiet.length) {
      const away = this.quietDistance(x, z);
      if (away < QUIET) return null;
      if (away < 2 * QUIET) best.density *= (away - QUIET) / QUIET;
    }
    return best;
  }

  #cell(x, z) {
    return Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
  }

  /** Metres to the nearest cremation ground, capped. */
  quietDistance(x, z) {
    let best = Infinity;
    for (const ring of this.quiet) {
      if (ring.length > 2 && pointInPolygon(x, z, [ring])) return 0;
      best = Math.min(best, ring.length > 1 ? closestOnLine(x, z, [...ring, ring[0]]).dist : span(x - ring[0][0], z - ring[0][1]));
    }
    return best;
  }

  #busyAt(x, z, i, court, free) {
    const e = this.nav.edges[i];
    const cls = e.seg?.cls;
    let kind = e.kind === 'area' ? (court ? KIND.COURT : this.round[i] ? KIND.ROUND : KIND.BEACH) : cls === 'residential' || cls === 'service' || cls === 'living_street' ? KIND.LANE : KIND.STREET;
    let busy = e.kind === 'access' ? 0.05 : e.kind === 'area' ? 0.03 : (BASE[cls] ?? 0.04);
    if (court) return { busy: 0.09, kind: KIND.COURT };
    if (this.grand[i]) {
      busy += free ? 0.5 : GRAND * lively(e, x, z);
      kind = free ? KIND.TEMPLE : KIND.GRAND;
    }
    let most = this.grand[i] ? 0.12 : 0.04;
    for (const f of this.foci) {
      if (f.on && f.on !== e.kind) continue;
      const d = span(f.at[0] - x, f.at[1] - z) / f.reach;
      if (d >= 1) continue;
      // Side lanes get their share of a busy place, not all of it.
      const more = f.add * (1 - d * d) ** 2 * (kind === KIND.LANE ? 0.45 : e.kind === 'area' && !f.on ? NET : 1);
      busy += more;
      if (more > most) {
        most = more;
        kind = f.kind;
      }
    }
    const away = this.quietDistance(x, z);
    if (away < QUIET) busy = Math.min(busy, e.kind === 'area' ? 0 : 0.05);
    return { busy, kind };
  }

  /** Call visit(piece, distance) for all pieces around a point. */
  around(x, z, radius, visit) {
    const [i0, i1] = [Math.floor((x - radius) / CELL), Math.floor((x + radius) / CELL)];
    const [j0, j1] = [Math.floor((z - radius) / CELL), Math.floor((z + radius) / CELL)];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.grid.get(i * 100003 + j);
        if (!list) continue;
        for (const k of list) {
          const p = this.pieces[k];
          const d = span(p.x - x, p.z - z);
          if (d <= radius) visit(p, d);
        }
      }
    }
  }

  /**
   * The strip that people use on one side, as distances from the middle line, left positive when looking along the edge.
   * @param {number} edge @param {number} along metres from its start @param {1 | -1} side 1: left of the edge's direction
   * @param {[number, number]} out from the inner to the outer limit, both on that side or 0
   */
  strip(edge, along, side, out) {
    const e = this.nav.edges[edge];
    let outer = e.kind === 'access' ? 1.2 : 7;
    if (e.kind === 'area') {
      // Where such a line ends it meets other lines of the same open ground, or a gate or a gap in a wall; towards the sea all is open.
      if (this.sea[edge] === side) outer = SHORE;
      else outer = Math.min(outer, this.ends[2 * edge] + 0.5 * along, this.ends[2 * edge + 1] + 0.5 * (e.length - along));
    }
    const clear = this.clear[edge];
    if (clear) outer = this.#between(clear[side > 0 ? 0 : 1], e.cum, along) - WALL_GAP;
    outer = Math.max(0.05, outer);
    if (this.open[edge]) {
      out[0] = 0;
      out[1] = Math.min(outer, this.sea[edge] === side ? SHORE : WIDE);
      return out;
    }
    const half = (e.seg?.width ?? 2.4) / 2;
    if (this.grand[edge]) {
      if (this.houses[edge] === -side) {
        // Between the two carriageways.
        out[0] = this.apart[edge] / 2 - MIDDLE;
        out[1] = this.apart[edge] / 2 + MIDDLE;
        return out;
      }
      out[1] = outer < SIGHT - 1 ? outer : Math.min(outer, half + APRON);
      out[0] = Math.max(0, Math.min(half + 0.75, out[1] - 0.5));
      return out;
    }
    if (e.kind === 'steps' || e.kind === 'path' || e.seg?.steps) {
      out[0] = 0;
      out[1] = Math.min(outer, Math.max(0.1, half - 0.35));
      return out;
    }
    const walk = side > 0 ? e.seg?.sidewalk?.l : e.seg?.sidewalk?.r;
    // Beside a carriageway: a pavement, or as much of the open ground next to it as there is. Only where there is little of it
    // do they walk on the carriageway.
    out[1] = Math.min(outer, half + Math.max(1.1, walk ?? 0, Math.min(6, 0.35 * (outer - half))));
    out[0] = Math.max(0, Math.min(half - (outer - half > 1 ? 0.2 : 0.8), out[1] - 0.5));
    return out;
  }

  /** Metres from a point to the nearest carriageway with vehicles on it, below 0 on it; `most` if it is further away. */
  besideRoad(x, z, most = 2) {
    let out = most;
    // The nearest line, and then those of wider streets, which may be further away.
    for (let half = 0; ; ) {
      const way = this.nav.nearest(x, z, { maxDist: this.widest + out, closed: (_, k) => this.drives[k] <= half });
      if (!way) return out;
      half = this.drives[way.edge];
      out = Math.min(out, way.dist - half);
    }
  }

  /** Metres from the middle line of a street to the houses on one side, less half a body; `most` where there are none. */
  toHouses(edge, along, side, most) {
    const clear = this.clear[edge];
    return clear ? Math.min(most, this.#between(clear[side > 0 ? 0 : 1], this.nav.edges[edge].cum, along) - WALL_GAP) : 0;
  }

  /** Free distance at a place on a line; between two of its corners the narrower one counts for more. */
  #between(c, cum, along) {
    let k = 1;
    while (k < cum.length - 1 && cum[k] < along) k++;
    const t = clamp((along - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]), 0, 1);
    return Math.min(lerp(c[k - 1], c[k], t), 1.5 * Math.min(c[k - 1], c[k]));
  }

  /** Walking distance from every node to a place. */
  #field(x, z) {
    const { nav } = this;
    const snap = nav.nearest(x, z, { maxDist: 150, component: 0 });
    if (!snap) return null;
    const n = nav.nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const heap = [];
    const push = (node, d) => {
      if (d >= dist[node]) return;
      dist[node] = d;
      let i = heap.push([d, node]) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[i][0] <= heap[c][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]];
          i = c;
        }
      }
      return top;
    };
    const { a, b, length } = nav.edges[snap.edge];
    push(a, snap.along);
    push(b, length - snap.along);
    while (heap.length) {
      const [d, node] = pop();
      if (d > dist[node]) continue;
      for (const e of nav.edgesAt(node)) push(nav.otherEnd(e, node), d + nav.edges[e].length);
    }
    return { x, z, dist };
  }
}
