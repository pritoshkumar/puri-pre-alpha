// Solids and walkable ground of the loaded tiles (docs/ARCHITECTURE.md sections 4 to 6).
//
// Ground is the terrain plus WORLD.lift of the walkable surface at that point. Surfaces lifted by more than one step
// (railway platforms) behave as solids, so they cannot be entered from the side without steps or a ramp.
// Everything that can stop a person carries a tag. Nothing here ever stops anyone silently.
//
// Things that stand still come in tiles, best of all packed by a worker (pack_solids.js); things that move every frame
// (vehicles, carts) go into `movers`.
//
// Water: a surface of kind 'water' may carry two optional fields, both absolute heights in metres:
//   level   water plane. Defaults to WORLD.seaLevel for mat 'water_sea', otherwise unknown.
//   bed     flat bottom. Defaults to the terrain.
// Water whose level is unknown cannot be entered: it stops the walker at its visible edge as 'surface:water'.

import { WORLD } from '../shared/world_config.js';
import { Movers } from './movers.js';
import { NearField } from './near_field.js';
import { FORMAT, Words, packSolids } from './pack_solids.js';
import { CELL, CYLINDER, DRAPED, PRISM, RAMP, SolidBlock, WATER } from './solid_block.js';
import { SurfaceIndex } from './surface_index.js';

const EPS_Y = 1e-6;
const TILE_KEY = /^(-?\d+)_(-?\d+)$/;
const squareKey = (ix, iz) => (ix + 32768) * 65536 + iz + 32768;

/**
 * @typedef {object} SurfaceInfo a walkable surface as seen by the simulation
 * @property {string} kind
 * @property {string} tag         'surface:<kind>'
 * @property {string | null} mat
 * @property {string | null} seg  road segment id, when the surface belongs to one
 * @property {number} lift        metres above the terrain, 0 when `raised`
 * @property {boolean} raised     higher than one step, therefore handled as a solid
 * @property {number | null} bed
 * @property {number | null} level
 */

/**
 * @typedef {object} Ground
 * @property {number} y
 * @property {string} kind  surface kind, 'ground' for bare terrain, or 'solid' for the top of a collider
 * @property {string} tag
 * @property {number | null} depth metres of water above y; null when unknown
 */

/** What baseAt() reports: the street-level ground at a point, or why there is none. */
export class GroundProbe {
  constructor() {
    /** @type {null | 'tile-not-loaded' | 'outside-terrain'} */
    this.missing = null;
    this.y = 0;
    this.terrain = 0;
    /** @type {SurfaceInfo | null} */
    this.surface = null;
  }
}

const BARE = Object.freeze({ kind: 'ground', tag: 'terrain', mat: null, seg: null, lift: WORLD.lift.ground, raised: false, bed: null, level: null });

/** All loaded tiles that reach into one tile square. */
class Square {
  constructor() {
    /** @type {Tile | null} the tile whose own area this is */
    this.own = null;
    /** @type {Tile[]} sorted by key, so that results do not depend on the order in which tiles arrived */
    this.tiles = [];
    /** `version` of the world when one of them last came or went. */
    this.changed = 0;
  }
}

class Tile {
  /** @param {string} key @param {SolidBlock} solids @param {SurfaceIndex} surfaces @param {number[]} squares keys of all it reaches into */
  constructor(key, solids, surfaces, squares) {
    this.key = key;
    this.solids = solids;
    this.surfaces = surfaces;
    this.squares = squares;
  }
}

export class CollisionWorld {
  /**
   * @param {object} options
   * @param {{heightAt(x: number, z: number): number | null}} options.terrain Terrain or flatTerrain()
   * @param {typeof WORLD.player} [options.player] stepUp decides which surfaces count as raised
   * @param {boolean} [options.allLoaded] treat ground outside the loaded tiles as known bare terrain. For tests and tools
   *   only: with streaming, an area without its tile has colliders nobody knows about.
   */
  constructor({ terrain, player = WORLD.player, allLoaded = false }) {
    this.terrain = terrain;
    this.player = player;
    this.allLoaded = allLoaded;
    this.tileSize = WORLD.tileSize;
    /** @type {Map<string, Tile>} */
    this.tiles = new Map();
    /** @type {Map<number, Square>} */
    this.squares = new Map();
    /** Grows whenever a tile comes or goes. See lastChange() for where. */
    this.version = 0;
    /** @type {string[]} colliders and surfaces that could not be used, one line each */
    this.problems = [];
    /** Solids that move: add, move and remove them here. This does not change `version`. */
    this.movers = new Movers();
    this.tick = 0;
    this.lastKey = NaN;
    /** @type {Square | null} */
    this.lastSquare = null;
    this.probe = new GroundProbe();
    this.room = new NearField(player);
  }

  // --- tiles ------------------------------------------------------------------------------------------------

  /**
   * Add or replace a tile. Colliders may reach beyond its square; a collider listed by two tiles counts once.
   * Keys that are not of the form ix_iz are allowed for things without a tile; they add colliders and surfaces but do
   * not mark any ground as loaded. For things that move use `movers` instead.
   * @param {string} key
   * @param {import('./pack_solids.js').PackedSolids | {colliders?: Array<import('../shared/colliders.js').Collider>, surfaces?: Array<object>}} content
   *   what packSolids() has made of the tile, in a worker for instance: then there is next to nothing left to do here. The
   *   lists themselves are accepted too and packed on the spot, which takes milliseconds.
   */
  addTile(key, content = {}) {
    const { stepUp } = this.player;
    const { format, colliders, surfaces: ground } = content;
    // An empty tile is written {}. Anything else without content is a mix-up that would leave out walls.
    if (!format && !colliders && !ground && Object.keys(content).length > 0) throw new Error(`CollisionWorld: tile ${key} has neither colliders nor surfaces, only: ${Object.keys(content).join(', ')}`);
    const packed = format === undefined ? packSolids(colliders, ground, { stepUp }) : content;
    if (packed.format !== FORMAT) throw new Error(`CollisionWorld: tile ${key} is packed as "${packed.format}", not as "${FORMAT}"`);
    if (packed.stepUp !== stepUp) throw new Error(`CollisionWorld: tile ${key} is packed for steps of ${packed.stepUp} m, not of ${stepUp} m`);
    if (packed.buffer.byteLength === 0) throw new Error(`CollisionWorld: tile ${key} is empty, its buffer was handed to another thread`);

    this.removeTile(key);
    const size = this.tileSize;
    const own = TILE_KEY.exec(key)?.slice(1).map(Number) ?? null;
    const words = new Words(packed.words);
    const solids = new SolidBlock(packed.solids, words, own && [own[0] * size, own[1] * size, (own[0] + 1) * size, (own[1] + 1) * size]);
    const surfaces = new SurfaceIndex(packed.surfaces, words);
    const home = own && squareKey(own[0], own[1]);
    const squares = new Set(own ? [home] : []);
    const touch = ({ minX, minZ, maxX, maxZ }) => {
      for (let ix = Math.floor(minX / size); ix <= Math.floor(maxX / size); ix++) {
        for (let iz = Math.floor(minZ / size); iz <= Math.floor(maxZ / size); iz++) squares.add(squareKey(ix, iz));
      }
    };
    if (solids.count > 0) touch(solids);
    if (!surfaces.empty) touch(surfaces);

    const tile = new Tile(key, solids, surfaces, [...squares]);
    this.version++;
    for (const k of tile.squares) {
      let square = this.squares.get(k);
      if (square === undefined) this.squares.set(k, (square = new Square()));
      square.tiles.push(tile);
      square.tiles.sort((p, q) => (p.key < q.key ? -1 : 1));
      if (k === home) square.own = tile;
      square.changed = this.version;
    }
    this.tiles.set(key, tile);
    this.lastKey = NaN;
    for (const problem of packed.problems) this.problems.push(`tile ${key}: ${problem}`);
  }

  /** @returns {boolean} whether the tile was there */
  removeTile(key) {
    const tile = this.tiles.get(key);
    if (!tile) return false;
    this.version++;
    for (const k of tile.squares) {
      const square = this.squares.get(k); // stays, even without tiles: it knows when it was changed
      square.tiles.splice(square.tiles.indexOf(tile), 1);
      if (square.own === tile) square.own = null;
      square.changed = this.version;
    }
    this.tiles.delete(key);
    return true;
  }

  /**
   * For whoever remembers something about a place: `version` as it was when a tile that reaches into the squares under this
   * rectangle last came or went, 0 if none ever did. What was found out at an earlier version has to be looked up again.
   */
  lastChange(minX, minZ, maxX, maxZ) {
    const size = this.tileSize;
    let latest = 0;
    for (let ix = Math.floor(minX / size); ix <= Math.floor(maxX / size); ix++) {
      for (let iz = Math.floor(minZ / size); iz <= Math.floor(maxZ / size); iz++) {
        const square = this.squares.get(squareKey(ix, iz));
        if (square !== undefined && square.changed > latest) latest = square.changed;
      }
    }
    return latest;
  }

  hasTile(key) {
    return this.tiles.has(key);
  }

  #squareAt(x, z) {
    const key = squareKey(Math.floor(x / this.tileSize), Math.floor(z / this.tileSize));
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.lastSquare = this.squares.get(key) ?? null;
    }
    return this.lastSquare;
  }

  // --- ground -----------------------------------------------------------------------------------------------

  /** The walkable surface of the partition at a point, or null (bare terrain, a building, or nothing loaded). */
  surfaceAt(x, z) {
    const square = this.#squareAt(x, z);
    if (square === null) return null;
    const { own } = square;
    if (own !== null) {
      const i = own.surfaces.find(x, z);
      if (i >= 0) return own.surfaces.infoAt(i);
    }
    for (const tile of square.tiles) {
      if (tile === own) continue;
      const i = tile.surfaces.find(x, z);
      if (i >= 0) return tile.surfaces.infoAt(i);
    }
    return null;
  }

  /** Street-level ground at a point (terrain plus lift), ignoring all solids. Fills and returns `out`. */
  baseAt(x, z, out = new GroundProbe()) {
    const h = this.terrain.heightAt(x, z);
    const square = this.#squareAt(x, z);
    if (!this.allLoaded && (square === null || square.own === null)) {
      out.missing = 'tile-not-loaded';
      out.surface = null;
      return out;
    }
    if (h === null) {
      out.missing = 'outside-terrain';
      out.surface = null;
      return out;
    }
    const surface = this.surfaceAt(x, z) ?? BARE;
    out.missing = null;
    out.terrain = h;
    out.surface = surface;
    out.y = surface.bed ?? h + surface.lift;
    return out;
  }

  /** Why there is no ground at a point: null when there is, else the reason and the tile that would be needed. */
  missingAt(x, z) {
    const { missing } = this.baseAt(x, z, this.probe);
    return missing && { reason: missing, tile: `${Math.floor(x / this.tileSize)}_${Math.floor(z / this.tileSize)}`, x, z };
  }

  /**
   * Highest place at the point (x, z) where someone whose feet are at height y could stand: not above y + stepUp, and
   * with room for a person above it. Movers are ignored, so a vehicle can ask for the ground under itself. Null when
   * nothing qualifies; missingAt() tells whether the ground is unknown.
   * @param {number} [y] default: no limit, i.e. the topmost roof
   * @param {Partial<Ground>} [out] reused when given
   * @returns {Ground | null}
   */
  groundAt(x, z, y = Infinity, out = {}) {
    return this.#standingPlace(x, z, y + this.player.stepUp + EPS_Y, 1, out);
  }

  /**
   * Like groundAt(), but the lowest such place, for when no height is known: street, or the floor of a raised court.
   * @param {Partial<Ground>} [out] reused when given
   * @returns {Ground | null}
   */
  lowestAt(x, z, out = {}) {
    return this.#standingPlace(x, z, Infinity, -1, out);
  }

  /** The highest (order 1) or lowest (order -1) place up to `limit` with room for a person above it. */
  #standingPlace(x, z, limit, order, out) {
    const base = this.baseAt(x, z, this.probe);
    if (base.missing !== null) return null;
    const { height } = this.player;
    const column = this.#column(x, z);
    let best = -order * Infinity;
    let pick = null;
    for (let i = -1; i < column.length; i++) {
      const h = i < 0 ? base.y : column[i].top;
      if (h > limit || (h - best) * order <= 0 || h < base.y - EPS_Y) continue;
      if (column.some((s) => s.top > h + EPS_Y && s.bottom < h + height - EPS_Y)) continue;
      best = h;
      pick = i < 0 ? base.surface : column[i];
    }
    if (pick === null) return null;
    out.y = best;
    out.kind = pick.kind;
    out.tag = pick.tag;
    out.depth = pick === base.surface && pick.kind === 'water' ? (pick.level === null ? null : Math.max(0, pick.level - best)) : 0;
    return out;
  }

  /** Every solid over the point (x, z). */
  #column(x, z) {
    const found = [];
    const square = this.#squareAt(x, z);
    if (square === null) return found;
    for (const { solids } of square.tiles) {
      if (!(x >= solids.minX && x <= solids.maxX && z >= solids.minZ && z <= solids.maxZ)) continue;
      const cell = (Math.floor(z / CELL) - solids.cz0) * solids.nx + Math.floor(x / CELL) - solids.cx0;
      for (let k = solids.start[cell], end = solids.start[cell + 1]; k < end; k++) {
        const i = solids.items[k];
        if (solids.type[i] === WATER || !solids.contains(i, x, z)) continue;
        let top = solids.y1[i];
        let kind = 'solid';
        if (solids.type[i] === RAMP) top = solids.a[i] * x + solids.b[i] * z + solids.c[i];
        else if (solids.type[i] === DRAPED) {
          top = this.terrain.heightAt(x, z) + solids.a[i];
          kind = solids.tagAt(i).slice('surface:'.length);
        }
        found.push({ top, bottom: solids.y0[i], kind, tag: solids.tagAt(i) });
      }
    }
    return found;
  }

  // --- room for a person ------------------------------------------------------------------------------------

  /**
   * Feet height at which a person coming from height y would stand at (x, z), on the ground or on a step, or null
   * when there is no room for a body, movers included, or no ground is loaded there.
   */
  standAt(x, z, y) {
    const base = this.baseAt(x, z, this.probe);
    if (base.missing !== null) return null;
    const near = this.room;
    near.version = -1;
    near.ensure(this, x, z, 0);
    const feet = near.rest(x, z, Math.max(y, base.y), base.y);
    return near.obstruction(x, z, feet) < 0 ? feet : null;
  }

  /**
   * Nearest place around (x, z) where a person fits, or null if there is none within maxDist. The straight way there does
   * not pass through any solid or mover, except the ones that already contain the starting point.
   * @returns {{x: number, y: number, z: number, dist: number} | null}
   */
  nearestRoom(x, z, y, maxDist = 15) {
    for (let dist = 0; dist <= maxDist; dist += dist < 1.5 ? 0.1 : 0.25) {
      const count = dist === 0 ? 1 : Math.max(12, Math.ceil((2 * Math.PI * dist) / 0.25));
      for (let k = 0; k < count; k++) {
        const angle = (2 * Math.PI * k) / count;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        const px = x + dx * dist;
        const pz = z + dz * dist;
        const feet = this.standAt(px, pz, y);
        if (feet !== null && (dist === 0 || this.#openWay(x, y, z, dx, dz, dist))) return { x: px, y: feet, z: pz, dist };
      }
    }
    return null;
  }

  #openWay(x, y, z, dx, dz, dist) {
    const { stepUp, height } = this.player;
    for (const h of [stepUp + 0.05, 1, height - 0.05]) if (this.raycast([x, y + h, z], [dx, 0, dz], dist, { ground: false })) return false;
    return true;
  }

  // --- queries over solids ----------------------------------------------------------------------------------

  #nextTick() {
    if (this.tick === 0x7fffffff) {
      for (const { solids } of this.tiles.values()) {
        solids.tick = 0;
        solids.stamp.fill(0);
      }
      this.tick = 0;
    }
    return ++this.tick;
  }

  /** Call sink.add(block, i) once for every solid whose bounds overlap the rectangle. */
  collect(minX, minZ, maxX, maxZ, sink) {
    const tick = this.#nextTick();
    const size = this.tileSize;
    for (let ix = Math.floor(minX / size); ix <= Math.floor(maxX / size); ix++) {
      for (let iz = Math.floor(minZ / size); iz <= Math.floor(maxZ / size); iz++) {
        const square = this.squares.get(squareKey(ix, iz));
        if (square === undefined) continue;
        for (const { solids } of square.tiles) {
          if (solids.tick === tick) continue;
          solids.tick = tick;
          if (solids.count === 0 || solids.minX > maxX || solids.maxX < minX || solids.minZ > maxZ || solids.maxZ < minZ) continue;
          const { stamp, start, items, box, nx } = solids;
          const i0 = Math.max(0, Math.floor(minX / CELL) - solids.cx0);
          const i1 = Math.min(nx - 1, Math.floor(maxX / CELL) - solids.cx0);
          const j0 = Math.max(0, Math.floor(minZ / CELL) - solids.cz0);
          const j1 = Math.min(solids.nz - 1, Math.floor(maxZ / CELL) - solids.cz0);
          for (let j = j0; j <= j1; j++) {
            for (let k = start[j * nx + i0], end = start[j * nx + i1 + 1]; k < end; k++) {
              const s = items[k];
              if (stamp[s] === tick) continue;
              stamp[s] = tick;
              if (box[s * 4] <= maxX && box[s * 4 + 2] >= minX && box[s * 4 + 1] <= maxZ && box[s * 4 + 3] >= minZ) sink.add(solids, s);
            }
          }
        }
      }
    }
  }

  /**
   * First thing a ray meets, movers included. A ray that starts inside a solid does not see that solid.
   * @param {[number, number, number] | {x: number, y: number, z: number}} origin
   * @param {[number, number, number] | {x: number, y: number, z: number}} dir need not be normalised
   * @param {number} maxDist metres
   * @param {{ground?: boolean, ignore?: (tag: string) => boolean}} [options] ground: also test the terrain (default true).
   *   Lifts of less than one step (kerbs, sidewalks) are not modelled here.
   * @returns {{dist: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, tag: string, kind: string} | null}
   */
  raycast(origin, dir, maxDist, { ground = true, ignore = null } = {}) {
    const [ox, oy, oz] = Array.isArray(origin) ? origin : [origin.x, origin.y, origin.z];
    let [dx, dy, dz] = Array.isArray(dir) ? dir : [dir.x, dir.y, dir.z];
    const l = Math.hypot(dx, dy, dz);
    if (!(l > 0) || !(maxDist > 0)) return null;
    dx /= l;
    dy /= l;
    dz /= l;
    const hit = { t: maxDist, nx: 0, ny: 0, nz: 0, block: null, solid: -1 };
    let onGround = false;
    if (ground) {
      const t = this.terrain.raycast(ox, oy, oz, dx, dy, dz, maxDist);
      if (t < Infinity) {
        hit.t = t;
        onGround = true;
      }
    }
    this.#walkCells(ox, oy, oz, dx, dy, dz, hit, ignore);
    if (this.movers.live > 0) {
      const ex = ox + dx * hit.t;
      const ez = oz + dz * hit.t;
      this.movers.collect(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), {
        add: (movers, i) => {
          if (ignore === null || !ignore(movers.tagAt(i))) this.#hitSolid(movers, i, ox, oy, oz, dx, dy, dz, hit);
        },
      });
    }
    if (hit.block === null && !onGround) return null;
    const x = ox + dx * hit.t;
    const y = oy + dy * hit.t;
    const z = oz + dz * hit.t;
    if (hit.block === null) {
      const surface = this.surfaceAt(x, z) ?? BARE;
      const [nx, ny, nz] = this.terrain.normalAt(x, z) ?? [0, 1, 0];
      return { dist: hit.t, x, y, z, nx, ny, nz, tag: surface.tag, kind: surface.kind };
    }
    return { dist: hit.t, x, y, z, nx: hit.nx, ny: hit.ny, nz: hit.nz, tag: hit.block.tagAt(hit.solid), kind: 'solid' };
  }

  #walkCells(ox, oy, oz, dx, dy, dz, hit, ignore) {
    const tick = this.#nextTick();
    const perTile = this.tileSize / CELL;
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    let cx = Math.floor(ox / CELL);
    let cz = Math.floor(oz / CELL);
    let tx = dx !== 0 ? ((dx > 0 ? cx + 1 : cx) * CELL - ox) / dx : Infinity;
    let tz = dz !== 0 ? ((dz > 0 ? cz + 1 : cz) * CELL - oz) / dz : Infinity;
    const perX = dx !== 0 ? CELL / Math.abs(dx) : Infinity;
    const perZ = dz !== 0 ? CELL / Math.abs(dz) : Infinity;
    for (;;) {
      const square = this.squares.get(squareKey(Math.floor(cx / perTile), Math.floor(cz / perTile)));
      if (square !== undefined) {
        for (const { solids } of square.tiles) {
          if (solids.count === 0) continue;
          const i = cx - solids.cx0;
          const j = cz - solids.cz0;
          if (i < 0 || j < 0 || i >= solids.nx || j >= solids.nz) continue;
          const cell = j * solids.nx + i;
          for (let k = solids.start[cell], end = solids.start[cell + 1]; k < end; k++) {
            const s = solids.items[k];
            if (solids.stamp[s] === tick) continue;
            solids.stamp[s] = tick;
            if (ignore === null || !ignore(solids.tagAt(s))) this.#hitSolid(solids, s, ox, oy, oz, dx, dy, dz, hit);
          }
        }
      }
      const exit = Math.min(tx, tz);
      if (exit >= hit.t) return;
      if (tx < tz) {
        cx += stepX;
        tx += perX;
      } else {
        cz += stepZ;
        tz += perZ;
      }
    }
  }

  #hitSolid(solids, s, ox, oy, oz, dx, dy, dz, hit) {
    const type = solids.type[s];
    if (type === WATER) return;
    const y0 = solids.y0[s];
    const y1 = solids.y1[s];
    const a = solids.a[s];
    const b = solids.b[s];
    const c = solids.c[s];
    const take = (t, nx, ny, nz) => {
      hit.t = t;
      hit.nx = nx;
      hit.ny = ny;
      hit.nz = nz;
      hit.block = solids;
      hit.solid = s;
    };
    const topAt = (x, z) => (type === RAMP ? a * x + b * z + c : type === DRAPED ? (this.terrain.heightAt(x, z) ?? -Infinity) + a : y1);

    // Sides, seen from outside.
    if (type === CYLINDER) {
      const wx = ox - a;
      const wz = oz - b;
      const p = dx * dx + dz * dz;
      const q = wx * dx + wz * dz;
      const w = wx * wx + wz * wz - c * c;
      if (p > 0 && q < 0 && w > 0 && q * q > p * w) {
        const t = (-q - Math.sqrt(q * q - p * w)) / p;
        const y = oy + dy * t;
        if (t < hit.t && y >= y0 && y <= y1) take(t, (wx + dx * t) / c, 0, (wz + dz * t) / c);
      }
    } else {
      const { ax, az, bx, bz } = solids;
      for (let e = solids.e0[s], end = solids.e1[s]; e < end; e++) {
        const ex = bx[e] - ax[e];
        const ez = bz[e] - az[e];
        const closing = dz * ex - dx * ez;
        if (closing <= 0) continue;
        const side = (ox - ax[e]) * ez - (oz - az[e]) * ex;
        const t = side / closing;
        if (side < 0 || t >= hit.t) continue;
        const x = ox + dx * t;
        const z = oz + dz * t;
        const l2 = ex * ex + ez * ez;
        const along = ((x - ax[e]) * ex + (z - az[e]) * ez) / l2;
        const y = oy + dy * t;
        if (along < -1e-9 || along > 1 + 1e-9 || y < y0 || y > topAt(x, z)) continue;
        const l = Math.sqrt(l2);
        take(t, ez / l, 0, -ex / l);
      }
    }

    // Top, seen from above.
    if (type === PRISM || type === CYLINDER) {
      if (dy < 0 && oy >= y1) {
        const t = (y1 - oy) / dy;
        if (t < hit.t && solids.contains(s, ox + dx * t, oz + dz * t)) take(t, 0, 1, 0);
      }
    } else if (type === RAMP) {
      const above = oy - (a * ox + b * oz + c);
      const sinking = a * dx + b * dz - dy;
      if (above >= 0 && sinking > 0) {
        const t = above / sinking;
        if (t < hit.t && solids.contains(s, ox + dx * t, oz + dz * t)) {
          const l = Math.sqrt(a * a + b * b + 1);
          take(t, -a / l, 1 / l, -b / l);
        }
      }
    } else {
      const t = this.terrain.raycast(ox, oy - a, oz, dx, dy, dz, hit.t);
      if (t > 0 && t < hit.t && solids.contains(s, ox + dx * t, oz + dz * t)) {
        const n = this.terrain.normalAt(ox + dx * t, oz + dz * t) ?? [0, 1, 0];
        take(t, n[0], n[1], n[2]);
      }
    }

    // Underside, seen from below.
    if (dy > 0 && oy <= y0) {
      const t = (y0 - oy) / dy;
      if (t < hit.t && solids.contains(s, ox + dx * t, oz + dz * t)) take(t, 0, -1, 0);
    }
  }

  /** Counts for tests, tools and the on-screen debug view. */
  stats() {
    let solids = 0;
    let edges = 0;
    let surfaces = 0;
    for (const tile of this.tiles.values()) {
      solids += tile.solids.count;
      edges += tile.solids.ax.length;
      surfaces += tile.surfaces.count;
    }
    return { tiles: this.tiles.size, solids, edges, surfaces, movers: this.movers.live, problems: this.problems.length };
  }
}
