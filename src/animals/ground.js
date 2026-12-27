// Where an animal can be: on level, free ground, not before a door or in a gate, not in the temple precinct, off the lines people walk along, out of the
// way of wheels, and nowhere that it would close a gap through which somebody could have passed.
//
// Looking closely at a place takes about a millisecond, far too long for one frame. So this is done by generators: every `yield` ends a piece of work of
// a tenth of a millisecond or so, and the herd decides how many pieces it does in a frame.

import { MOVING, Walls } from '../people/walls.js';
import { gapTo } from './outlines.js';
import { Passages } from './passages.js';

/** The narrowest passage that may be left, in metres; and how thin somebody is who might want to squeeze through. */
export const PASSAGE = 1.2;
const SLIM = 0.56;
/** Metres to keep from steps and gates, that is from whatever people come out of; and how far to look for the steps of a house. */
const DOOR = 1.2;
const FRONT = 16;
const DOORS = /^(steps|plot:gate|landmark:.*gate)|#stair$/;
const HOUSE = /^(building|verandah|landmark)/;
const WALLS = { ground: false, ignore: (tag) => !/^(building|verandah|landmark|plot)/.test(tag) };
/** Gates of the temple and other monuments, and the ground before the Lion Gate, where the crowd is densest. */
const GATE = 15;
const FORECOURT = 45;
/** Nobody rests where the dead are burnt, and none of it is shown. */
const QUIET = 45;
/** Along the wall of the temple people queue. */
const TEMPLE_WALL = 5;
/** Metres within which the ground under an animal has to be level. */
const LEVEL = 0.05;
const CELL = 25;
/** Metres before and behind the middle of an animal at which its trunk must have room when it walks. */
const TRUNK = { cattle: [-0.55, 0.5, 0.9], dogs: [-0.27, 0.38] };
/** Steps that they take. A dog gets up a kerb in one bound; the slow legs of a cow would be seen to sink into it, so cattle stay on their level. */
const STEP = { cattle: 0.07, dogs: 0.17 };
/** Setting off: metres straight ahead, radius of the bend after that, and how far it has to get. */
const START = { cattle: { head: 0.77, radius: 2.3, far: 3 }, dogs: { head: 0.48, radius: 1.15, far: 2.1 } };
/** Radians of one turn on the spot (moves.js, `turn_l`), and how many of them make it look nearly the other way. */
export const TURN = Object.freeze({ cattle: (58 * Math.PI) / 180, dogs: (78 * Math.PI) / 180 });
const TURNS = { cattle: 3, dogs: 2 };
/** Metres: streets at least this wide have a side for each direction, narrower ones are shared by both. */
export const WIDE = 6.9;
/** Metres of a carriageway that stay free for wheels beside an animal, in each direction; and how much of it an animal may take at most, at its edge. */
export const WHEELS = 3;
/**
 * Metres from the line of a carriageway to an animal that lies between the two of a street, at least. Tried out with rows of cattle that never get up and
 * the traffic of this town: hardly any vehicle stops before those that are so far away, some do before those that are nearer
 * (docs/references/animals.md, section 8).
 */
export const BESIDE = 4.4;
const SIDE = 1.2;
/** Where streets meet wheels go anywhere, and there it may take nothing: metres beyond half the width of the widest of them, among lanes and else. */
const TURNING = { lanes: 5, wide: 10 };

const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class Ground {
  /** @param {{nav: import('../core/nav.js').NavGraph, world?: any, zones?: any, landmarks?: any[]}} o */
  constructor({ nav, world = null, zones = null, landmarks = [] }) {
    Object.assign(this, { nav, world, zones });
    this.passages = new Passages(world);
    /** Room for any part of a body; for the trunk of a cow that walks, and close to a wall; for somebody who passes her. */
    this.body = new Walls(world, 0.12);
    this.big = new Walls(world, 0.36);
    this.slim = new Walls(world, SLIM / 2);
    this.wide = new Walls(world, PASSAGE / 2);
    this.gates = landmarks.filter((l) => l.kind === 'gate').map(({ id, x, z }) => ({ x, z, r: id === 'lion-gate' ? FORECOURT : GATE, great: id === 'lion-gate' }));
    this.gates.push(...landmarks.filter((l) => l.kind === 'cremation_ground').map(({ x, z }) => ({ x, z, r: QUIET, quiet: true })));
    const wall = zones?.list?.find((zone) => zone.walkOnly)?.polygons[0][0] ?? null;
    this.wall = wall;
    this.reach = wall ? Math.max(...wall.map(([x, z]) => Math.hypot(x - wall[0][0], z - wall[0][1]))) + TEMPLE_WALL : 0;
    this.seen = new Set();
    this.walls = [];
    this.steps = [];
    /** Reused for questions about the ground. */
    this.probe = undefined;
    /** By node: metres around it in which wheels turn, 0 where no streets meet, NaN: not looked at yet. */
    this.turning = new Float32Array(nav.nodes.length).fill(NaN);
  }

  /** Height of the street at a point, whatever stands on it. */
  level(x, z) {
    const { world } = this;
    if (!world?.baseAt) return 0;
    const base = world.baseAt(x, z, this.probe);
    this.probe = base;
    return base.missing === null ? base.y : 0;
  }

  /** Is the ground known this far around a point? */
  knows(x, z, r = 6) {
    const { body } = this;
    return body.knows(x, z) && body.knows(x - r, z - r) && body.knows(x + r, z - r) && body.knows(x - r, z + r) && body.knows(x + r, z + r);
  }

  /**
   * Straight pieces of the walking lines near a point.
   * @param {(ax: number, az: number, bx: number, bz: number, edge: number) => void} visit
   */
  lines(x, z, r, visit) {
    const { nav, seen } = this;
    seen.clear();
    const cell = (v, from) => Math.floor((v - from) / CELL);
    const [i0, i1] = [Math.max(0, cell(x - r, nav.gridX)), Math.min(nav.nx - 1, cell(x + r, nav.gridX))];
    const [j0, j1] = [Math.max(0, cell(z - r, nav.gridZ)), Math.min(nav.nz - 1, cell(z + r, nav.gridZ))];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const c = j * nav.nx + i;
        for (let k = nav.gridStart[c]; k < nav.gridStart[c + 1]; k++) {
          const p = nav.gridItems[k];
          if (seen.has(p)) continue;
          seen.add(p);
          const { line } = nav.edges[nav.pieces[p]];
          const [a, b] = [line[nav.pieces[p + 1]], line[nav.pieces[p + 1] + 1]];
          visit(a[0], a[1], b[0], b[1], nav.pieces[p]);
        }
      }
    }
  }

  /** Metres around a node in which wheels go anywhere because streets meet there. */
  #turning(n) {
    const known = this.turning[n];
    if (known === known) return known;
    const { nav } = this;
    let [streets, widest] = [0, 0];
    for (let k = nav.adjStart[n]; k < nav.adjStart[n + 1]; k++) {
      const { seg } = nav.edges[nav.adjEdge[k]];
      if (!seg?.motor) continue;
      streets++;
      widest = Math.max(widest, seg.width);
    }
    return (this.turning[n] = streets < 3 ? 0 : widest / 2 + (widest < WIDE ? TURNING.lanes : TURNING.wide));
  }

  /** Do streets meet so near that wheels go anywhere here? */
  meets(x, z) {
    const { nav } = this;
    let found = false;
    this.lines(x, z, 18, (ax, az, bx, bz, edge) => {
      if (found) return;
      const { a, b } = nav.edges[edge];
      found = Math.hypot(nav.nodes[a][0] - x, nav.nodes[a][1] - z) < this.#turning(a) || Math.hypot(nav.nodes[b][0] - x, nav.nodes[b][1] - z) < this.#turning(b);
    });
    return found;
  }

  /**
   * Does the rectangle of an animal leave people and wheels their way? It keeps off every line along which people walk; and of a carriageway it takes no
   * more than a strip at its edge, so narrow that vehicles get by without stopping, and nothing at all where streets meet.
   * @param {number} line metres from every line
   * @param {{middle?: boolean, clear?: boolean}} [o] middle: it is between the two directions of a street with a carriageway for each, where Sites has
   *   looked for room; clear: not even the strip at the edge
   */
  offLines(box, x, z, yaw, line, { middle = false, clear = false } = {}) {
    let off = true;
    const own = Math.max(-box.x0, box.x1, -box.z0, box.z1) * 1.42;
    const none = clear || this.meets(x, z);
    this.lines(x, z, own + Math.max(line, 8), (ax, az, bx, bz, edge) => {
      if (!off) return;
      const { seg } = this.nav.edges[edge];
      const need = !seg?.motor ? line : middle && seg.oneway ? Math.max(line, BESIDE) : Math.max(line, seg.width / 2 - (none ? -0.1 : edgeOf(seg)));
      const [dx, dz] = [bx - ax, bz - az];
      const l = Math.hypot(dx, dz);
      // The part of the line that matters, in steps short enough for a rectangle.
      const m = l < 1e-6 ? 0 : ((x - ax) * dx + (z - az) * dz) / l;
      const far = own + need;
      const [from, to] = [Math.max(0, m - far), Math.min(l, m + far)];
      const n = Math.ceil((to - from) / 0.25);
      for (let i = 0; i <= n && off; i++) {
        const s = l < 1e-6 ? 0 : (from + ((to - from) * i) / Math.max(1, n)) / l;
        if (gapTo(box, x, z, yaw, ax + dx * s, az + dz * s) < need) off = false;
      }
    });
    return off;
  }

  /** May animals be here at all? */
  allowed(x, z) {
    for (const g of this.gates) if (Math.hypot(x - g.x, z - g.z) < g.r) return false;
    if (this.zones?.walkOnlyAt(x, z)) return false;
    const { wall } = this;
    if (wall === null || Math.hypot(x - wall[0][0], z - wall[0][1]) > this.reach) return true;
    for (let i = 0, j = wall.length - 1; i < wall.length; j = i++) {
      const [ax, az, bx, bz] = [wall[j][0], wall[j][1], wall[i][0], wall[i][1]];
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < TEMPLE_WALL) return false;
    }
    return true;
  }

  /** Height of the ground if a rectangle is free and level, else NaN. */
  free(box, x, z, yaw, y) {
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const inset = 0.08; // with the room that `body` has, its corners touch nothing
    const [x0, x1, z0, z1] = [box.x0 + inset, box.x1 - inset, box.z0 + inset, box.z1 - inset];
    const nx = Math.max(1, Math.ceil((x1 - x0) / 0.26));
    const nz = Math.max(1, Math.ceil((z1 - z0) / 0.3));
    const middle = this.body.standAt(x, z, y);
    if (!(Math.abs(middle - y) < 0.6)) return NaN;
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        const left = x0 + ((x1 - x0) * i) / nx;
        const ahead = z0 + ((z1 - z0) * j) / nz;
        const h = this.body.standAt(x + c * left + s * ahead, z - s * left + c * ahead, middle);
        if (!(Math.abs(h - middle) < LEVEL)) return NaN;
      }
    }
    return middle;
  }

  /**
   * Is there something near the rectangle that people come out of? Steps and gates are seen. A house has an entrance in any case; if no steps lead up
   * to the wall beside which the animal is, it may be anywhere in it, for shops can be level with the street, and then this wall is not for animals.
   */
  atDoor(box, x, z, yaw, y) {
    const { world, walls, steps } = this;
    if (!world?.collect) return false;
    walls.length = steps.length = 0;
    const far = Math.hypot(Math.max(-box.x0, box.x1), Math.max(-box.z0, box.z1)) + DOOR;
    let found = false;
    world.collect(x - FRONT, z - FRONT, x + FRONT, z + FRONT, {
      add: (solids, i) => {
        if (found) return;
        const tag = solids.tagAt(i);
        const k = i * 4;
        const [ax, az, bx, bz] = [solids.box[k], solids.box[k + 1], solids.box[k + 2], solids.box[k + 3]];
        if (DOORS.test(tag)) {
          if (tag.startsWith('steps')) steps.push([(ax + bx) / 2, (az + bz) / 2]);
          if (ax > x + far || bx < x - far || az > z + far || bz < z - far) return;
          // Nearest point of its bounds, walked along the rectangle of the animal.
          for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4; v++) if (gapTo(box, x, z, yaw, ax + ((bx - ax) * u) / 4, az + ((bz - az) * v) / 4) < DOOR) { found = true; return; }
        } else if (HOUSE.test(tag) && solids.y0[i] < y + 1.2 && solids.y1[i] > y + 0.3) {
          if (ax > x + far || bx < x - far || az > z + far || bz < z - far) return;
          for (let e = solids.e0[i]; e < solids.e1[i]; e++) walls.push([solids.ax[e], solids.az[e], solids.bx[e], solids.bz[e]]);
        }
      },
    });
    if (found) return true;
    for (const w of walls) {
      const l = Math.hypot(w[2] - w[0], w[3] - w[1]);
      if (l < 0.3 || !this.#beside(box, x, z, yaw, w, l)) continue;
      // The whole front: every edge that lies in the same line and overlaps this one. Neighbours in a row only touch it.
      const [tx, tz] = [(w[2] - w[0]) / l, (w[3] - w[1]) / l];
      let [from, to] = [0, l];
      for (const q of walls) {
        const off = (px, pz) => Math.abs((px - w[0]) * tz - (pz - w[1]) * tx);
        if (off(q[0], q[1]) > 0.12 || off(q[2], q[3]) > 0.12) continue;
        const [s, t] = [(q[0] - w[0]) * tx + (q[1] - w[1]) * tz, (q[2] - w[0]) * tx + (q[3] - w[1]) * tz];
        if (Math.max(s, t) > 0.15 && Math.min(s, t) < l - 0.15) [from, to] = [Math.min(from, s, t), Math.max(to, s, t)];
      }
      const seen = steps.some(([px, pz]) => {
        const along = (px - w[0]) * tx + (pz - w[1]) * tz;
        return along > from - 0.2 && along < to + 0.2 && Math.abs((px - w[0]) * tz - (pz - w[1]) * tx) < 1.8;
      });
      if (!seen) return true;
    }
    return false;
  }

  /** Is a wall so near to a rectangle that nobody could walk between them? */
  #beside(box, x, z, yaw, w, l) {
    const n = Math.max(1, Math.ceil(l / 0.4));
    for (let i = 0; i <= n; i++) if (gapTo(box, x, z, yaw, w[0] + ((w[2] - w[0]) * i) / n, w[1] + ((w[3] - w[1]) * i) / n) < DOOR) return true;
    return false;
  }

  /**
   * Can an animal rest here? Asks everything, the cheap things first.
   * @param {import('./outlines.js').Box} box @param {number} x @param {number} z @param {number} yaw @param {number} y height from which one comes
   * @param {object} o
   * @param {'cattle' | 'dogs'} o.kind @param {number} o.size
   * @param {number} o.line @param {boolean} [o.middle] @param {boolean} [o.clear] see offLines()
   * @param {Array<{box: any, x: number, z: number, yaw: number}> | null} [o.others] animals that are there or will be
   * @param {boolean} [o.brief] only to stand there for some seconds: then somebody slim has to get past, but not everybody
   * @returns {Generator<undefined, number, void>} height of the ground, or NaN
   */
  *room(box, x, z, yaw, y, { kind, size, line, middle = false, clear = false, others = null, brief = false }) {
    if (!this.allowed(x, z)) return NaN;
    const h = this.free(box, x, z, yaw, y);
    if (!Number.isFinite(h)) return NaN;
    if (others) for (const o of others) if (this.touch(box, x, z, yaw, o) < 0.3) return NaN;
    if (!this.offLines(box, x, z, yaw, line, { middle, clear })) return NaN;
    yield;
    if (!this.leaves(kind, size, x, z, yaw, h)) return NaN;
    yield;
    if (this.atDoor(box, x, z, yaw, h)) return NaN;
    yield;
    return (yield* this.passages.closed(brief ? [SLIM / 2] : [PASSAGE / 2, SLIM / 2], box, x, z, yaw, h, others)) ? NaN : h;
  }

  /** Metres between two rectangles, about; 0 when they overlap. */
  touch(box, x, z, yaw, o) {
    const span = Math.hypot(x - o.x, z - o.z);
    if (span > 6) return span - 3;
    let least = Infinity;
    const walk = (a, ax, az, ayaw, b, bx, bz, byaw) => {
      const [s, c] = [Math.sin(ayaw), Math.cos(ayaw)];
      for (let i = 0; i <= 4; i++) {
        for (let j = 0; j <= 6; j++) {
          const left = a.x0 + ((a.x1 - a.x0) * i) / 4;
          const ahead = a.z0 + ((a.z1 - a.z0) * j) / 6;
          const d = gapTo(b, bx, bz, byaw, ax + c * left + s * ahead, az - s * left + c * ahead);
          if (d < least) least = d;
        }
      }
    };
    walk(box, x, z, yaw, o.box, o.x, o.z, o.yaw);
    walk(o.box, o.x, o.z, o.yaw, box, x, z, yaw);
    return Math.max(0, least);
  }

  /**
   * Has the trunk of a walking animal room here?
   * @param {'cattle' | 'dogs'} kind @param {number} k its size @param {boolean} close at the ends of a way it may be close to a wall
   * @returns {number} height of the ground, or NaN
   */
  walks(kind, k, x, z, yaw, y, close) {
    const walls = kind === 'dogs' ? this.body : close ? this.slim : this.big;
    const h = walls.standAt(x, z, y);
    const step = STEP[kind];
    if (!(Math.abs(h - y) < step)) return NaN;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    for (const a of TRUNK[kind]) if (!(Math.abs(walls.standAt(x + s * a * k, z + c * a * k, h) - h) < step + 0.02)) return NaN;
    return h;
  }

  /**
   * How often an animal that stands here can turn on the spot, to the left (positive) and to the right, without touching a wall: [0, 1, 2, -1] ...
   * @param {((yaw: number) => boolean) | null} [clear] what else has to hold at every heading on the way
   */
  turns(kind, k, x, z, yaw, y, clear = null) {
    const out = [0];
    for (const side of [1, -1]) {
      for (let n = 1; n <= TURNS[kind]; n++) {
        let free = true;
        for (let i = 1; i <= 3 && free; i++) {
          const to = yaw + side * (n - 1 + i / 3) * TURN[kind];
          free = Number.isFinite(this.walks(kind, k, x, z, to, y, true)) && (clear === null || clear(to));
        }
        if (!free) break;
        out.push(side * n);
      }
    }
    return out;
  }

  /** Can an animal that stands here get away, if need be after turning on the spot? */
  leaves(kind, k, x, z, yaw, y) {
    return this.turns(kind, k, x, z, yaw, y).some((n) => this.goes(kind, k, x, z, yaw + n * TURN[kind], y));
  }

  /** Can it walk off as it stands? It goes forwards only: a little way straight on, and then so or in a bend. */
  goes(kind, k, x, z, yaw, y) {
    const { head, radius, far } = START[kind];
    const [sn, cs] = [Math.sin(yaw), Math.cos(yaw)];
    for (const share of [0, 1, -1, 0.5, -0.5]) {
      const bend = share / (radius * k);
      let h = y;
      for (let s = 0.25; s < far * k + 0.01 && Number.isFinite(h); s += 0.35) {
        const on = Math.max(0, s - head * k);
        const straight = s - on;
        // Along a circle; `half` is where it looks on average until then.
        const half = yaw + (bend * on) / 2;
        const chord = bend === 0 ? on : (2 * Math.sin((bend * on) / 2)) / bend;
        h = this.walks(kind, k, x + sn * straight + Math.sin(half) * chord, z + cs * straight + Math.cos(half) * chord, yaw + bend * on, h, s < 1.2);
      }
      if (Number.isFinite(h)) return true;
    }
    return false;
  }

  /** Is there no wall between two points? Stalls and such do not count. */
  open(x, z, y, tx, tz) {
    const { world } = this;
    const l = Math.hypot(tx - x, tz - z);
    return !world?.raycast || l < 0.01 || world.raycast([x, y + 0.45, z], [(tx - x) / l, 0, (tz - z) / l], l, WALLS) === null;
  }

  /** What one meets going from (x, z) in a direction, below the knee: walls, stalls, carts. Whatever moves lets it through. */
  face(x, y, z, dx, dz, reach) {
    return this.world?.raycast ? this.world.raycast([x, y + 0.45, z], [dx, 0, dz], reach, MOVING) : null;
  }
}

/** Metres that an animal may take at the edge of a carriageway. */
function edgeOf({ width, oneway }) {
  const free = oneway || width < WIDE ? width : width / 2;
  return Math.max(0, Math.min(SIDE, free - WHEELS));
}

export { wrap };
