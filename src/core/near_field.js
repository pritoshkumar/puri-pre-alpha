// The solids around one upright body, copied out of the collision world for fast repeated use.
//
// The body is a vertical cylinder standing on its flat base. Every solid is a vertical extrusion, so sideways motion is
// a disc moving in the (x, z) plane, and the first touch of a moving disc with a line segment or a circle has a closed
// form. Moves are therefore exact for any length: there is no penetration to repair and no speed at which a thin wall
// is missed. Collinear wall pieces do not catch the disc, because it meets the face of a wall before it can meet the
// end of the next piece.
//
// What a solid means to the body depends on heights only:
//   overhead   its underside is above the head                 ignored, but limits how far the body can rise
//   step       its top is no more than stepUp above the feet   does not block; the body stands on it once it overlaps it
//   obstacle   everything in between                           stops the disc
// A ramp is a step at its low end and an obstacle where it is higher. Nobody steps up onto a moving solid (world.movers), and
// somebody who has climbed something does not step up from there onto everything, see restrict().
//
// Openings between two solids that are too narrow for the body are bridged: while both solids are in the way, so is the
// straight line between their corners. The body could never get in; without the bridge its round outline would dip into
// every slit between two houses and catch on the far corner.
//
// Used by other modules, keep stable: new NearField({radius, height, stepUp}), heedMovers, ensure(world, x, z, reach) with
// version = -1 for a fresh look, obstruction(x, z, y, counts) -> index or -1, tag[index], y0[index], y1[index],
// reachInto(index, x0, z0, x1, z1), rest(x, z, y, floor) -> height of the feet; prepare(x, z, y, reach), sweep(x, z, dx, dz),
// slide(x, z, dx, dz).

import { WORLD } from '../shared/world_config.js';
import { CYLINDER, DRAPED, PRISM, RAMP } from './solid_block.js';

/** Metres the body can move before its surroundings are collected again. */
const MARGIN = 1.5;
/** The disc has to reach this far over an edge before it stands on, or is stuck in, what is there. Well above rounding. */
const OVERLAP = 1e-6;
const EPS_Y = 1e-6;
/** Approach speeds (as displacement) below this are parallel. Far below anything visible, far above rounding. */
const PARALLEL = 1e-12;
/** Corners count this much less than walls, so that the seam between two collinear pieces is never "hit". */
const CORNER_SLACK = 1e-9;
const MAX_SLIDES = 8;
/** Closer than this is touching. */
const TOUCH = 1e-9;
/** Someone standing this far above the bank (on a jetty, a slab) is not stopped by the water below. */
const WATER_MARGIN = 0.1;

const FREE = 2;

/** Distance of a point from the line between two others. */
const toLine = (x, z, ax, az, bx, bz) => {
  const ex = bx - ax;
  const ez = bz - az;
  const l2 = ex * ex + ez * ez;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
  return Math.hypot(x - ax - ex * t, z - az - ez * t);
};

const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax);

/** Distance between two lines, 0 where they cross. */
const between = (ax, az, bx, bz, cx, cz, dx, dz) => {
  if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0) return 0;
  return Math.min(toLine(ax, az, cx, cz, dx, dz), toLine(bx, bz, cx, cz, dx, dz), toLine(cx, cz, ax, az, bx, bz), toLine(dx, dz, ax, az, bx, bz));
};

const larger = (array) => {
  const out = new array.constructor(array.length * 2);
  out.set(array);
  return out;
};

export class NearField {
  /** @param {{radius: number, height: number, stepUp: number}} body */
  constructor({ radius, height, stepUp } = WORLD.player) {
    this.radius = radius;
    this.height = height;
    this.stepUp = stepUp;
    this.world = null;
    this.movers = null;
    /** Whether movers are in the way. */
    this.heedMovers = true;
    // See restrict().
    /** @type {readonly string[] | null} */
    this.steppable = null;
    this.lowest = 0;
    this.highest = Infinity;
    this.version = -1;
    this.cx = 0;
    this.cz = 0;
    this.margin = 0;

    // Solids nearby: 0 .. fixed - 1 belong to tiles, fixed .. count - 1 are movers and are looked up again every time.
    this.fixed = 0;
    this.count = 0;
    this.block = [];
    /** @type {string[]} */
    this.tag = [];
    const f = () => new Float64Array(64);
    this.index = new Int32Array(64);
    this.type = new Uint8Array(64);
    this.y0 = f();
    this.y1 = f();
    this.low = f();
    this.a = f();
    this.b = f();
    this.c = f();
    this.minX = f();
    this.minZ = f();
    this.maxX = f();
    this.maxZ = f();
    this.first = new Int32Array(65); // edges first[s] .. first[s + 1] - 1
    this.forced = new Uint8Array(64); // cannot be stepped up onto, however low: a mover, no headroom above it, or restrict()
    this.blocking = new Uint8Array(64); // an obstacle at the current height?
    this.steps = new Int32Array(64);
    this.over = new Int32Array(64);

    // Their edges.
    const g = () => new Float64Array(256);
    this.ax = g();
    this.az = g();
    this.bx = g();
    this.bz = g();
    this.ux = g();
    this.uz = g();
    this.len = g();

    // Openings too narrow for the body: from corner to corner, and the solids at both ends.
    this.gapCount = 0;
    this.gax = f();
    this.gaz = f();
    this.gbx = f();
    this.gbz = f();
    this.gfrom = new Int32Array(64);
    this.gto = new Int32Array(64);
    this.cornerX = f();
    this.cornerZ = f();
    this.cornerOf = new Int32Array(64);

    // Obstacles for the current move: directed edges and circles.
    this.edgeCount = 0;
    this.eax = g();
    this.eaz = g();
    this.ebx = g();
    this.ebz = g();
    this.eux = g();
    this.euz = g();
    this.elen = g();
    this.efrom = new Int32Array(256); // the solid at either end; only a bridged opening has two different ones
    this.eto = new Int32Array(256);
    this.circleCount = 0;
    this.ccx = f();
    this.ccz = f();
    this.ccr = f();
    this.csolid = new Int32Array(64);
    this.stepCount = 0;
    this.overCount = 0;
    this.climb = 0;
    this.px0 = 0;
    this.pz0 = 0;
    this.px1 = 0;
    this.pz1 = 0;

    // Results of sweep(). `edge` is the obstacle edge whose face was met, or -1 for something round: then the centre of
    // the disc is `roundReach` away from (roundX, roundZ).
    this.nx = 0;
    this.nz = 0;
    this.touchX = 0;
    this.touchZ = 0;
    this.solid = -1;
    this.edge = -1;
    this.roundX = 0;
    this.roundZ = 0;
    this.roundReach = 0;

    // Results of slide().
    this.x = 0;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.held = 0; // obstacles touched at once by the last hit: 2 in a corner
    this.firstX = 0; // where the disc was at the first hit, and the share of the move that took it there
    this.firstZ = 0;
    this.firstT = 0;
    this.hits = 0;
    this.hitSolid = new Int32Array(MAX_SLIDES);
    this.hitNx = new Float64Array(MAX_SLIDES);
    this.hitNz = new Float64Array(MAX_SLIDES);
    this.hitX = new Float64Array(MAX_SLIDES);
    this.hitZ = new Float64Array(MAX_SLIDES);
    this.hitEdge = new Int32Array(MAX_SLIDES);
    this.hitRoundX = new Float64Array(MAX_SLIDES);
    this.hitRoundZ = new Float64Array(MAX_SLIDES);
    this.hitReach = new Float64Array(MAX_SLIDES);
    this.holding = new Int32Array(MAX_SLIDES); // the hits that still touch
    this.outX = 0;
    this.outZ = 0;

    /** Index of the solid chosen by the last support(), or -1. */
    this.on = -1;
  }

  // --- collecting -------------------------------------------------------------------------------------------

  /** Make sure every solid the body can touch within `reach` metres of (x, z) is known. True if it had to look. */
  ensure(world, x, z, reach) {
    if (Math.abs(x - this.cx) + reach <= this.margin && Math.abs(z - this.cz) + reach <= this.margin && this.isCurrent(world)) return false;
    this.world = world;
    this.movers = world.movers;
    this.version = world.version;
    this.margin = Math.max(MARGIN, reach * 1.5);
    this.cx = x;
    this.cz = z;
    this.count = 0;
    this.first[0] = 0;
    // The far end of a bridged opening can be three radii away from a body that touches it.
    const half = this.margin + 3 * this.radius + 1e-3;
    this.wx0 = x - half;
    this.wz0 = z - half;
    this.wx1 = x + half;
    this.wz1 = z + half;
    world.collect(this.wx0, this.wz0, this.wx1, this.wz1, this);
    this.fixed = this.count;
    this.#findGaps();
    return true;
  }

  /** Is what was collected still right? Tiles that come or go elsewhere do not matter. Set `version` to -1 to have it look again. */
  isCurrent(world) {
    if (this.world !== world || this.version < 0) return false;
    if (this.version === world.version) return true;
    if (world.lastChange(this.wx0, this.wz0, this.wx1, this.wz1) > this.version) return false;
    this.version = world.version;
    return true;
  }

  /**
   * For somebody who has climbed something: what cannot be climbed from the ground is no step for them either, but in the way.
   * That is everything higher than `highest`, and what is upright, higher than `lowest`, and has a tag that begins with none of
   * `tags`. They may still walk over it when it is not higher than their feet. null: everything is as usual again.
   * @param {readonly string[] | null} tags
   */
  restrict(tags, lowest = 0, highest = Infinity) {
    this.steppable = tags;
    this.lowest = lowest;
    this.highest = highest;
    this.release();
  }

  /** Can a solid of a tile never be stepped up onto, however low it is? */
  #barred(s) {
    if (this.steppable === null || this.type[s] > CYLINDER || this.y1[s] <= this.lowest) return false;
    const tag = this.tag[s];
    for (const beginning of this.steppable) if (tag.startsWith(beginning)) return false;
    return true;
  }

  /** Is there no solid of a tile, high or low, within `reach` metres of (x, z)? ensure() must cover it. */
  isEmpty(x, z, reach) {
    for (let s = 0; s < this.fixed; s++) {
      if (this.minX[s] >= x + reach || this.maxX[s] <= x - reach || this.minZ[s] >= z + reach || this.maxZ[s] <= z - reach) continue;
      if (this.overlaps(s, x, z, reach)) return false;
    }
    return true;
  }

  /** Forget what others have set in `forced`: only what restrict() says still holds. */
  release() {
    for (let s = 0; s < this.fixed; s++) this.forced[s] = this.#barred(s) ? 1 : 0;
  }

  /** Highest top that counts as a step for feet at height y. */
  #within(y) {
    return Math.max(y, Math.min(y + this.stepUp, this.highest)) + EPS_Y;
  }

  /** Called by CollisionWorld.collect and Movers.collect for every solid whose bounds overlap the window. */
  add(block, i) {
    const s = this.count;
    if (s === this.index.length) this.#growSolids();
    const { ax, az, bx, bz, box } = block;
    const kind = block.type[i];
    let n = this.first[s];
    for (let e = block.e0[i], end = block.e1[i]; e < end; e++) {
      const xa = ax[e];
      const za = az[e];
      const xb = bx[e];
      const zb = bz[e];
      if (xa < this.wx0 && xb < this.wx0) continue;
      if (xa > this.wx1 && xb > this.wx1) continue;
      if (za < this.wz0 && zb < this.wz0) continue;
      if (za > this.wz1 && zb > this.wz1) continue;
      if (n === this.ax.length) this.#growEdges();
      const dx = xb - xa;
      const dz = zb - za;
      const len = Math.sqrt(dx * dx + dz * dz);
      this.ax[n] = xa;
      this.az[n] = za;
      this.bx[n] = xb;
      this.bz[n] = zb;
      this.ux[n] = dx / len;
      this.uz[n] = dz / len;
      this.len[n] = len;
      n++;
    }
    // No edge comes near: the whole window is either inside this solid or outside it.
    if (kind !== CYLINDER && n === this.first[s] && !block.contains(i, this.cx, this.cz)) return;
    if (block.straddles(i) && this.#duplicate(block, i, s)) return;

    this.block[s] = block;
    this.index[s] = i;
    this.tag[s] = block.tagAt(i);
    this.type[s] = kind;
    this.y0[s] = block.y0[i];
    this.y1[s] = block.y1[i];
    this.low[s] = block.low[i];
    this.a[s] = block.a[i];
    this.b[s] = block.b[i];
    this.c[s] = block.c[i];
    this.minX[s] = box[i * 4];
    this.minZ[s] = box[i * 4 + 1];
    this.maxX[s] = box[i * 4 + 2];
    this.maxZ[s] = box[i * 4 + 3];
    this.forced[s] = block === this.movers || this.#barred(s) ? 1 : 0;
    this.first[s + 1] = n;
    this.count = s + 1;
  }

  /** Two tiles may both list a collider that crosses their border. It must count once. */
  #duplicate(block, i, count) {
    for (let s = 0; s < count; s++) {
      if (
        this.block[s] !== block &&
        this.tag[s] === block.tagAt(i) &&
        this.type[s] === block.type[i] &&
        this.y0[s] === block.y0[i] &&
        this.y1[s] === block.y1[i] &&
        this.minX[s] === block.box[i * 4] &&
        this.minZ[s] === block.box[i * 4 + 1] &&
        this.maxX[s] === block.box[i * 4 + 2] &&
        this.maxZ[s] === block.box[i * 4 + 3]
      ) {
        return true;
      }
    }
    return false;
  }

  /** Pairs of corners of different upright solids that are closer together than the body is wide. */
  #findGaps() {
    this.gapCount = 0;
    let corners = 0;
    const put = (x, z, s) => {
      if (corners === this.cornerX.length) for (const name of ['cornerX', 'cornerZ', 'cornerOf']) this[name] = larger(this[name]);
      this.cornerX[corners] = x;
      this.cornerZ[corners] = z;
      this.cornerOf[corners++] = s;
    };
    for (let s = 0; s < this.fixed; s++) {
      if (this.type[s] !== PRISM) continue;
      for (let e = this.first[s], end = this.first[s + 1]; e < end; e++) {
        put(this.ax[e], this.az[e], s);
        // The far end is the start of the next edge, unless the window has cut the outline here.
        const next = e + 1 < end ? e + 1 : this.first[s];
        if (this.ax[next] !== this.bx[e] || this.az[next] !== this.bz[e]) put(this.bx[e], this.bz[e], s);
      }
    }
    const { cornerX, cornerZ, cornerOf } = this;
    const widest = (2 * this.radius - 2 * OVERLAP) ** 2;
    for (let i = 0; i < corners; i++) {
      for (let j = i + 1; j < corners; j++) {
        const dx = cornerX[j] - cornerX[i];
        const dz = cornerZ[j] - cornerZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 >= widest || d2 < 1e-12 || cornerOf[i] === cornerOf[j]) continue;
        const g = this.gapCount++;
        if (g === this.gax.length) for (const name of ['gax', 'gaz', 'gbx', 'gbz', 'gfrom', 'gto']) this[name] = larger(this[name]);
        this.gax[g] = cornerX[i];
        this.gaz[g] = cornerZ[i];
        this.gbx[g] = cornerX[j];
        this.gbz[g] = cornerZ[j];
        this.gfrom[g] = cornerOf[i];
        this.gto[g] = cornerOf[j];
      }
    }
  }

  #growSolids() {
    for (const name of ['index', 'type', 'y0', 'y1', 'low', 'a', 'b', 'c', 'minX', 'minZ', 'maxX', 'maxZ', 'forced', 'blocking', 'steps', 'over', 'ccx', 'ccz', 'ccr', 'csolid']) {
      this[name] = larger(this[name]);
    }
    const first = new Int32Array(this.index.length + 1);
    first.set(this.first);
    this.first = first;
  }

  #growEdges() {
    for (const name of ['ax', 'az', 'bx', 'bz', 'ux', 'uz', 'len']) this[name] = larger(this[name]);
  }

  #growObstacles() {
    for (const name of ['eax', 'eaz', 'ebx', 'ebz', 'eux', 'euz', 'elen', 'efrom', 'eto']) this[name] = larger(this[name]);
  }

  // --- what matters for the next move -----------------------------------------------------------------------

  /**
   * Sort the solids into steps, obstacles and overhead for feet at height y and moves of up to `reach` from (x, z).
   * up: the height to which the feet are rising meanwhile. What the head would meet there is in the way from the start.
   */
  prepare(x, z, y, reach, up = y) {
    const pad = this.radius + reach + 1e-6;
    const x0 = (this.px0 = x - pad);
    const z0 = (this.pz0 = z - pad);
    const x1 = (this.px1 = x + pad);
    const z1 = (this.pz1 = z + pad);
    const climb = (this.climb = this.#within(y));
    const head = up + this.height - EPS_Y;
    this.edgeCount = 0;
    this.circleCount = 0;
    this.stepCount = 0;
    this.overCount = 0;
    this.count = this.fixed;
    if (this.heedMovers && this.movers.live > 0) this.movers.collect(x0, z0, x1, z1, this);
    const { count, type, y0, y1, minX, maxX, minZ, maxZ, forced, blocking } = this;
    for (let s = 0; s < count; s++) {
      // Asked for everything that is known, not only for what is in reach: a bridged opening ends at a solid farther away.
      const obstacle = y0[s] < head && y1[s] > (forced[s] === 0 ? climb : y + EPS_Y);
      blocking[s] = obstacle ? 1 : 0;
      if (minX[s] > x1 || maxX[s] < x0 || minZ[s] > z1 || maxZ[s] < z0) continue;
      if (!obstacle) {
        if (y0[s] >= head) this.over[this.overCount++] = s;
        else this.steps[this.stepCount++] = s;
        continue;
      }
      const kind = type[s];
      if (kind === PRISM) this.#block(s);
      else if (kind === CYLINDER) {
        const n = this.circleCount++;
        this.ccx[n] = this.a[s];
        this.ccz[n] = this.b[s];
        this.ccr[n] = this.c[s];
        this.csolid[n] = s;
      } else if (kind === RAMP) {
        if (this.low[s] > climb) this.#block(s);
        else {
          this.steps[this.stepCount++] = s;
          this.#blockUpperRamp(s, climb);
        }
      } else if (kind === DRAPED) {
        this.steps[this.stepCount++] = s;
        this.#blockHighEdges(s, x, z, climb);
      } else {
        const bank = this.world.terrain.heightAt(x, z);
        if (bank === null || y < bank + WATER_MARGIN) this.#block(s);
      }
    }
    for (let g = 0; g < this.gapCount; g++) {
      const from = this.gfrom[g];
      const to = this.gto[g];
      if (blocking[from] === 0 || blocking[to] === 0) continue;
      const xa = this.gax[g];
      const za = this.gaz[g];
      const xb = this.gbx[g];
      const zb = this.gbz[g];
      // Facing the side on which the body is.
      if ((x - xa) * (zb - za) - (z - za) * (xb - xa) > 0) this.#obstacleBetween(xa, za, xb, zb, from, to);
      else this.#obstacleBetween(xb, zb, xa, za, to, from);
    }
  }

  /** The whole outline of solid s is an obstacle. */
  #block(s) {
    for (let e = this.first[s], end = this.first[s + 1]; e < end; e++) {
      this.#obstacle(this.ax[e], this.az[e], this.bx[e], this.bz[e], this.ux[e], this.uz[e], this.len[e], s, s);
    }
  }

  #obstacle(ax, az, bx, bz, ux, uz, len, from, to) {
    if (ax < this.px0 && bx < this.px0) return;
    if (ax > this.px1 && bx > this.px1) return;
    if (az < this.pz0 && bz < this.pz0) return;
    if (az > this.pz1 && bz > this.pz1) return;
    const n = this.edgeCount;
    if (n === this.eax.length) this.#growObstacles();
    this.eax[n] = ax;
    this.eaz[n] = az;
    this.ebx[n] = bx;
    this.ebz[n] = bz;
    this.eux[n] = ux;
    this.euz[n] = uz;
    this.elen[n] = len;
    this.efrom[n] = from;
    this.eto[n] = to;
    this.edgeCount = n + 1;
  }

  #obstacleBetween(xa, za, xb, zb, from, to) {
    const dx = xb - xa;
    const dz = zb - za;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len > 1e-9) this.#obstacle(xa, za, xb, zb, dx / len, dz / len, len, from, to);
  }

  /** The part of a ramp that is higher than one step is an obstacle: its outline cut along the contour at `climb`. */
  #blockUpperRamp(s, climb) {
    const solid = this.block[s];
    const i = this.index[s];
    const pa = this.a[s];
    const pb = this.b[s];
    const pc = this.c[s] - climb;
    const slope = Math.sqrt(pa * pa + pb * pb);
    const cuts = [];
    for (let e = solid.e0[i], end = solid.e1[i]; e < end; e++) {
      let xa = solid.ax[e];
      let za = solid.az[e];
      let xb = solid.bx[e];
      let zb = solid.bz[e];
      const ha = pa * xa + pb * za + pc;
      const hb = pa * xb + pb * zb + pc;
      if (ha <= 0 && hb <= 0) continue;
      if (ha <= 0 || hb <= 0) {
        const t = ha / (ha - hb);
        const x = xa + (xb - xa) * t;
        const z = za + (zb - za) * t;
        cuts.push([x, z]);
        if (ha > 0) {
          xb = x;
          zb = z;
        } else {
          xa = x;
          za = z;
        }
      }
      this.#obstacleBetween(xa, za, xb, zb, s, s);
    }
    // The contour itself, facing downhill. A concave outline can cut it into several pieces.
    const dx = pb / slope;
    const dz = -pa / slope;
    cuts.sort((p, q) => p[0] * dx + p[1] * dz - q[0] * dx - q[1] * dz);
    for (let k = 0; k + 1 < cuts.length; k += 2) this.#obstacleBetween(cuts[k][0], cuts[k][1], cuts[k + 1][0], cuts[k + 1][1], s, s);
  }

  /** Sides of a raised surface whose top, at the point nearest to the body, is higher than one step. */
  #blockHighEdges(s, x, z, climb) {
    for (let e = this.first[s], end = this.first[s + 1]; e < end; e++) {
      const m = (x - this.ax[e]) * this.ux[e] + (z - this.az[e]) * this.uz[e];
      const t = m < 0 ? 0 : m > this.len[e] ? this.len[e] : m;
      const ground = this.world.terrain.heightAt(this.ax[e] + this.ux[e] * t, this.az[e] + this.uz[e] * t);
      if (ground !== null && ground + this.a[s] > climb) {
        this.#obstacle(this.ax[e], this.az[e], this.bx[e], this.bz[e], this.ux[e], this.uz[e], this.len[e], s, s);
      }
    }
  }

  // --- moving -----------------------------------------------------------------------------------------------

  /**
   * First touch of the disc moving from (x, z) by (dx, dz): the fraction of the move it completes, or 2 if the way is
   * free. The normal (nx, nz) points from the obstacle to the disc. Only valid after prepare(), within its reach.
   */
  sweep(x, z, dx, dz) {
    const r = this.radius;
    const corner = r - CORNER_SLACK;
    const dd = dx * dx + dz * dz;
    const { eax, eaz, ebx, ebz, eux, euz, elen } = this;
    let best = FREE;
    for (let k = 0, n = this.edgeCount; k < n; k++) {
      const ux = eux[k];
      const uz = euz[k];
      const qx = x - eax[k];
      const qz = z - eaz[k];
      const side = qx * uz - qz * ux; // distance in front of the face
      // From behind there is nothing to touch: a corner belongs to two faces, and outside the solid the disc is in front of
      // one of them. A body stuck in something can therefore always walk out, but never further in.
      if (side <= 0) continue;
      const closing = dz * ux - dx * uz; // how much of that distance this move uses up
      let t = 0; // already touching, unless the disc is still away from the face
      if (side >= r) {
        if (closing <= PARALLEL) continue;
        t = (side - r) / closing;
        if (t > 1) continue;
      }
      if (t >= best) continue;
      const at = qx * ux + qz * uz + (dx * ux + dz * uz) * t;
      if (at < 0) best = this.#touch(x, z, dx, dz, dd, eax[k], eaz[k], corner, 0, this.efrom[k], best);
      else if (at > elen[k]) best = this.#touch(x, z, dx, dz, dd, ebx[k], ebz[k], corner, 0, this.eto[k], best);
      else if (closing > PARALLEL) {
        best = t;
        this.nx = uz;
        this.nz = -ux;
        this.solid = at * 2 > elen[k] ? this.eto[k] : this.efrom[k];
        this.edge = k;
        this.touchX = eax[k] + ux * at;
        this.touchZ = eaz[k] + uz * at;
      }
    }
    for (let k = 0, n = this.circleCount; k < n; k++) {
      best = this.#touch(x, z, dx, dz, dd, this.ccx[k], this.ccz[k], r + this.ccr[k], this.ccr[k], this.csolid[k], best);
    }
    return best;
  }

  /** First touch with a circle: the disc centre comes within `reach` of (cx, cz). */
  #touch(x, z, dx, dz, dd, cx, cz, reach, circle, solid, best) {
    const wx = x - cx;
    const wz = z - cz;
    const b = wx * dx + wz * dz;
    if (b >= -PARALLEL) return best;
    const c = wx * wx + wz * wz - reach * reach;
    let t = 0;
    if (c > 0) {
      const disc = b * b - dd * c;
      if (disc <= 0) return best;
      t = (-b - Math.sqrt(disc)) / dd;
    }
    if (t > 1 || t >= best) return best;
    const ex = wx + dx * t;
    const ez = wz + dz * t;
    const l = Math.sqrt(ex * ex + ez * ez);
    if (l < 1e-9) return best; // exactly on the centre: no direction to be stopped in
    this.nx = ex / l;
    this.nz = ez / l;
    this.solid = solid;
    this.touchX = cx + this.nx * circle;
    this.touchZ = cz + this.nz * circle;
    this.edge = -1;
    this.roundX = cx;
    this.roundZ = cz;
    this.roundReach = reach;
    return t;
  }

  /**
   * Move the disc by (dx, dz), sliding along whatever it meets. (vx, vz) is the velocity that goes with the move; what
   * leads into an obstacle is taken from both. Result in x, z, vx, vz and hits (with hit*).
   *
   * Where several obstacles are touched at once, what remains is the part of the intended motion that none of them
   * forbids. Taking away the part that leads into one, then the part that leads into the next, would push a body that
   * stands in a corner out of it again, over and over.
   */
  slide(x, z, dx, dz, vx = 0, vz = 0) {
    const { holding } = this;
    let held = 0;
    // What is left of the move, and the velocity, without regard to the contacts that hold.
    let bx = dx;
    let bz = dz;
    let ux = vx;
    let uz = vz;
    this.hits = 0;
    while (this.hits < MAX_SLIDES) {
      const t = this.sweep(x, z, dx, dz);
      if (t === FREE) {
        x += dx;
        z += dz;
        break;
      }
      x += dx * t;
      z += dz * t;
      if (this.hits === 0) {
        this.firstX = x;
        this.firstZ = z;
        this.firstT = t;
      }
      bx *= 1 - t;
      bz *= 1 - t;
      dx *= 1 - t;
      dz *= 1 - t;
      let still = 0;
      for (let i = 0; i < held; i++) if (this.#holds(holding[i], x, z, bx, bz)) holding[still++] = holding[i];
      if (still < held) {
        // An obstacle was left behind on the way. What it took is gone for good.
        bx = dx;
        bz = dz;
        ux = vx;
        uz = vz;
      }
      const k = this.hits++;
      this.hitSolid[k] = this.solid;
      this.hitNx[k] = this.nx;
      this.hitNz[k] = this.nz;
      this.hitX[k] = this.touchX;
      this.hitZ[k] = this.touchZ;
      this.hitEdge[k] = this.edge;
      this.hitRoundX[k] = this.roundX;
      this.hitRoundZ[k] = this.roundZ;
      this.hitReach[k] = this.roundReach;
      holding[still] = k;
      held = still + 1;
      this.#allowed(bx, bz, held);
      dx = this.outX;
      dz = this.outZ;
      this.#allowed(ux, uz, held);
      vx = this.outX;
      vz = this.outZ;
      if (dx * dx + dz * dz < 1e-20) break;
    }
    this.x = x;
    this.z = z;
    this.vx = vx;
    this.vz = vz;
    this.held = held;
  }

  /**
   * Does the obstacle of hit k still hold the disc, which is at (x, z) by now and has (bx, bz) left to go? It does if the
   * two touch, or would again on the way: moving along a tangent leads off a corner or a post by a hair.
   */
  #holds(k, x, z, bx, bz) {
    const e = this.hitEdge[k];
    let gap;
    if (e >= 0) {
      const qx = x - this.eax[e];
      const qz = z - this.eaz[e];
      const at = qx * this.eux[e] + qz * this.euz[e];
      if (at >= 0 && at <= this.elen[e]) gap = qx * this.euz[e] - qz * this.eux[e] - this.radius;
      else {
        // Past the end of the face: from here on it is the corner that holds.
        this.hitEdge[k] = -1;
        this.hitRoundX[k] = at < 0 ? this.eax[e] : this.ebx[e];
        this.hitRoundZ[k] = at < 0 ? this.eaz[e] : this.ebz[e];
        this.hitReach[k] = this.radius;
      }
    }
    if (this.hitEdge[k] < 0) {
      const wx = x - this.hitRoundX[k];
      const wz = z - this.hitRoundZ[k];
      const l = Math.sqrt(wx * wx + wz * wz);
      gap = l - this.hitReach[k];
      this.hitNx[k] = wx / l;
      this.hitNz[k] = wz / l;
    }
    return gap < Math.max(TOUCH, -(bx * this.hitNx[k] + bz * this.hitNz[k]));
  }

  /** The part of (ax, az) that none of the first `held` contacts in `holding` forbids. Result in outX, outZ. */
  #allowed(ax, az, held) {
    const { holding, hitNx, hitNz } = this;
    let free = true;
    for (let i = 0; i < held; i++) {
      const nx = hitNx[holding[i]];
      const nz = hitNz[holding[i]];
      const into = ax * nx + az * nz;
      if (into >= 0) continue;
      free = false;
      const px = ax - into * nx;
      const pz = az - into * nz;
      let open = true;
      for (let j = 0; j < held && open; j++) open = j === i || px * hitNx[holding[j]] + pz * hitNz[holding[j]] >= -PARALLEL;
      if (open) {
        this.outX = px;
        this.outZ = pz;
        return;
      }
    }
    this.outX = free ? ax : 0;
    this.outZ = free ? az : 0;
  }

  // --- standing ---------------------------------------------------------------------------------------------

  /**
   * Height of the highest step under the disc at (x, z) that is above `floor`, or `floor` if there is none.
   * `on` tells which solid it is. Only valid after prepare(), within its reach.
   */
  support(x, z, floor) {
    this.on = -1;
    let best = floor;
    for (let k = 0; k < this.stepCount; k++) {
      const s = this.steps[k];
      if (this.y1[s] <= best) continue;
      const top = this.topUnder(s, x, z);
      if (top > best && top <= this.climb) {
        best = top;
        this.on = s;
      }
    }
    return best;
  }

  /**
   * Height at which somebody who is put down at (x, z) with their feet at y comes to rest: `floor` or a step, from which
   * the next one may be within reach, and so on. ensure() must cover (x, z). Does what prepare() does for the result.
   */
  rest(x, z, y, floor) {
    for (;;) {
      this.prepare(x, z, y, 0);
      const feet = this.support(x, z, floor);
      if (feet <= y + EPS_Y) return feet;
      y = feet;
    }
  }

  /** Highest point of solid s under the disc, -Infinity when the disc does not overlap it. */
  topUnder(s, x, z) {
    const kind = this.type[s];
    if (kind === PRISM || kind === CYLINDER) return this.overlaps(s, x, z) ? this.y1[s] : -Infinity;
    if (kind === RAMP) return this.#rampUnder(s, x, z);
    if (kind === DRAPED) return this.#drapedUnder(s, x, z);
    return -Infinity;
  }

  /** Does the disc at (x, z) overlap the footprint of solid s? */
  overlaps(s, x, z, r = this.radius - OVERLAP) {
    if (this.type[s] === CYLINDER) {
      const dx = x - this.a[s];
      const dz = z - this.b[s];
      const reach = r + this.c[s];
      return dx * dx + dz * dz < reach * reach;
    }
    const { ax, az, ux, uz, len } = this;
    const r2 = r * r;
    for (let e = this.first[s], end = this.first[s + 1]; e < end; e++) {
      const qx = x - ax[e];
      const qz = z - az[e];
      const m = qx * ux[e] + qz * uz[e];
      const t = m < 0 ? 0 : m > len[e] ? len[e] : m;
      const ex = qx - ux[e] * t;
      const ez = qz - uz[e] * t;
      if (ex * ex + ez * ez < r2) return true;
    }
    return this.block[s].contains(this.index[s], x, z);
  }

  /**
   * How many metres a body whose axis lies from (x0, z0) to (x1, z1), with this radius all round, reaches into the footprint of
   * solid s; 0 or less when it does not touch it. For what is longer than wide, like a bicycle.
   */
  reachInto(s, x0, z0, x1, z1) {
    if (this.type[s] === CYLINDER) return this.radius + this.c[s] - toLine(this.a[s], this.b[s], x0, z0, x1, z1);
    const { ax, az, ux, uz, len } = this;
    const from = this.first[s];
    const end = this.first[s + 1];
    let gap = Infinity;
    for (let e = from; e < end; e++) gap = Math.min(gap, between(x0, z0, x1, z1, ax[e], az[e], ax[e] + ux[e] * len[e], az[e] + uz[e] * len[e]));
    const contains = (t) => this.block[s].contains(this.index[s], x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
    if (gap > 0 && !contains(0)) return this.radius - gap;
    // The axis itself is inside: what counts is how far its innermost point is from the outline.
    const inside = (t) => {
      let d = Infinity;
      for (let e = from; e < end; e++) d = Math.min(d, toLine(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, ax[e], az[e], ax[e] + ux[e] * len[e], az[e] + uz[e] * len[e]));
      return contains(t) ? d : -d;
    };
    let best = 0;
    for (let k = 1; k <= 8; k++) if (inside(k / 8) > inside(best / 8)) best = k;
    let [low, high] = [Math.max(0, best - 1) / 8, Math.min(8, best + 1) / 8];
    while ((high - low) * Math.hypot(x1 - x0, z1 - z0) > 1e-7) {
      const third = (high - low) / 3;
      if (inside(low + third) < inside(high - third)) low += third;
      else high -= third;
    }
    return this.radius + Math.max(0, inside((low + high) / 2));
  }

  /** A flat base on a slope rests on the highest point under it. */
  #rampUnder(s, x, z) {
    const r = this.radius - OVERLAP;
    const pa = this.a[s];
    const pb = this.b[s];
    const pc = this.c[s];
    const slope = Math.sqrt(pa * pa + pb * pb);
    const hx = slope > 0 ? x + (r * pa) / slope : x;
    const hz = slope > 0 ? z + (r * pb) / slope : z;
    if (this.block[s].contains(this.index[s], hx, hz)) return pa * hx + pb * hz + pc;
    // The uphill-most point of the disc is off the ramp: the highest point is where an edge leaves the disc.
    const { ax, az, ux, uz, len } = this;
    let top = -Infinity;
    for (let e = this.first[s], end = this.first[s + 1]; e < end; e++) {
      const qx = x - ax[e];
      const qz = z - az[e];
      const m = qx * ux[e] + qz * uz[e];
      const half2 = r * r - (qx * qx + qz * qz - m * m);
      if (half2 <= 0) continue;
      const half = Math.sqrt(half2);
      const from = Math.max(0, m - half);
      const to = Math.min(len[e], m + half);
      if (from > to) continue;
      const rise = pa * ux[e] + pb * uz[e];
      top = Math.max(top, pa * ax[e] + pb * az[e] + pc + rise * (rise > 0 ? to : from));
    }
    return top;
  }

  #drapedUnder(s, x, z) {
    const { ax, az, ux, uz, len } = this;
    const r = this.radius - OVERLAP;
    let best = r * r;
    let cx = x;
    let cz = z;
    let edge = false;
    for (let e = this.first[s], end = this.first[s + 1]; e < end; e++) {
      const qx = x - ax[e];
      const qz = z - az[e];
      const m = qx * ux[e] + qz * uz[e];
      const t = m < 0 ? 0 : m > len[e] ? len[e] : m;
      const d2 = (qx - ux[e] * t) ** 2 + (qz - uz[e] * t) ** 2;
      if (d2 < best) {
        best = d2;
        edge = true;
        cx = ax[e] + ux[e] * t;
        cz = az[e] + uz[e] * t;
      }
    }
    if (this.block[s].contains(this.index[s], x, z)) {
      cx = x;
      cz = z;
    } else if (!edge) return -Infinity;
    const ground = this.world.terrain.heightAt(cx, cz);
    return ground === null ? -Infinity : ground + this.a[s];
  }

  /** The overhead solid that a body at (x, z) would hit if its feet rose to y, or -1. Only valid after prepare(). */
  ceiling(x, z, y) {
    const head = y + this.height - EPS_Y;
    for (let k = 0; k < this.overCount; k++) {
      const s = this.over[k];
      if (this.y0[s] < head && this.overlaps(s, x, z)) return s;
    }
    return -1;
  }

  /**
   * A solid that a body standing at (x, y, z) would be stuck in, or -1; tag[index] names it. Movers count. ensure() must
   * cover (x, z). prepare() is not needed, but what it found out about movers is lost.
   * @param {((s: number) => boolean) | null} [counts] asked about each such solid: false passes it over
   */
  obstruction(x, z, y, counts = null) {
    const climb = this.#within(y);
    const head = y + this.height - EPS_Y;
    const r = this.radius;
    this.count = this.fixed;
    if (this.heedMovers && this.movers.live > 0) this.movers.collect(x - r, z - r, x + r, z + r, this);
    for (let s = 0; s < this.count; s++) {
      if (this.y0[s] >= head || this.y1[s] <= (this.forced[s] === 0 ? climb : y + EPS_Y)) continue;
      const kind = this.type[s];
      let stuck;
      if (kind === PRISM || kind === CYLINDER) stuck = this.overlaps(s, x, z);
      else if (kind === RAMP || kind === DRAPED) stuck = this.topUnder(s, x, z) > climb;
      else {
        const bank = this.world.terrain.heightAt(x, z);
        stuck = (bank === null || y < bank + WATER_MARGIN) && this.overlaps(s, x, z);
      }
      if (stuck && (counts === null || counts(s))) return s;
    }
    return -1;
  }

  /**
   * Shortest push that frees a disc at (x, z) which overlaps obstacles while its centre is still outside them.
   * Result in x, z. False when the centre is inside a solid, or when there is no short way that stays on this side.
   */
  pushOut(x, z, y) {
    const r = this.radius;
    this.prepare(x, z, y, r);
    let px = x;
    let pz = z;
    for (let round = 0; round < 40; round++) {
      let depth = 1e-7;
      let nx = 0;
      let nz = 0;
      const consider = (ex, ez, reach) => {
        const d = Math.sqrt(ex * ex + ez * ez);
        if (reach - d > depth && d > 1e-9) {
          depth = reach - d;
          nx = ex / d;
          nz = ez / d;
        }
      };
      for (let k = 0; k < this.edgeCount; k++) {
        const qx = px - this.eax[k];
        const qz = pz - this.eaz[k];
        const m = Math.min(this.elen[k], Math.max(0, qx * this.eux[k] + qz * this.euz[k]));
        if (qx * this.euz[k] - qz * this.eux[k] > 0) consider(qx - this.eux[k] * m, qz - this.euz[k] * m, r);
      }
      for (let k = 0; k < this.circleCount; k++) consider(px - this.ccx[k], pz - this.ccz[k], r + this.ccr[k]);
      if (nx === 0 && nz === 0) {
        this.x = px;
        this.z = pz;
        return this.#sameSide(x, z, px, pz);
      }
      px += nx * (depth + 1e-7);
      pz += nz * (depth + 1e-7);
      if (Math.abs(px - x) > r || Math.abs(pz - z) > r) return false;
    }
    return false;
  }

  /** The start is not inside an obstacle and the way to (px, pz) crosses no side of one. */
  #sameSide(x, z, px, pz) {
    for (let k = 0; k < this.edgeCount; k++) {
      const s = this.efrom[k];
      if (this.type[s] !== RAMP && this.block[s].contains(this.index[s], x, z)) return false;
      const a = (x - this.eax[k]) * this.euz[k] - (z - this.eaz[k]) * this.eux[k];
      const b = (px - this.eax[k]) * this.euz[k] - (pz - this.eaz[k]) * this.eux[k];
      if (a > 0 === b > 0) continue;
      const t = a / (a - b);
      const at = (x + (px - x) * t - this.eax[k]) * this.eux[k] + (z + (pz - z) * t - this.eaz[k]) * this.euz[k];
      if (at >= 0 && at <= this.elen[k]) return false;
    }
    for (let k = 0; k < this.circleCount; k++) {
      if (this.block[this.csolid[k]].contains(this.index[this.csolid[k]], x, z)) return false;
    }
    return true;
  }
}
