// The walkable partition of a tile, made ready for drawing: vertices welded, borders of neighbours matched vertex by vertex,
// and every edge labelled with what lies on its other side.
//
// Coordinates arrive rounded to 1 cm, so neighbours that do not share all their vertices are up to a centimetre apart. Each
// edge is therefore bent through every vertex that lies within WELD of it. After that, borders are identical on both sides.

import { WORLD } from '../shared/world_config.js';
import { loopArea } from './regions.js';

const WELD = 0.013;
const CELL = 4;
const STEP = 0.02; // m: smaller differences in height count as level

/** What an edge of a surface borders on. CUT (0) is reserved for edges made by cutting. */
export const TAG = Object.freeze({
  JOIN: 1, // the same material at the same height: nothing to see here
  BORDER: 2, // edge of the tile
  WALL: 3, // a building
  UP: 4, // a higher surface: a kerb face rises here
  DOWN: 5, // a lower surface: this one ends in a kerb or a drop
  FLUSH: 6, // another material at the same height
  WATER: 7, // land above water, or the shore seen from the water
});

const liftOf = (kind) => WORLD.lift[kind] ?? 0;

/**
 * @typedef {object} Ground one polygon of the partition
 * @property {object} surface as in the tile file
 * @property {string} kind
 * @property {string} mat
 * @property {number} lift
 * @property {number[][]} loops tagged, see regions.js
 * @property {Array<Array<Ground | null>>} beyond neighbour across each edge, parallel to loops
 */

/**
 * @param {object[]} surfaces
 * @param {{minX: number, minZ: number, maxX: number, maxZ: number}} rect the tile
 * @returns {Ground[]}
 */
export function preparePartition(surfaces, rect) {
  const ids = new Map();
  const X = [];
  const Z = [];
  const idOf = (x, z) => {
    const key = (Math.round(x * 100) + 2097152) * 4194304 + Math.round(z * 100) + 2097152;
    let id = ids.get(key);
    if (id === undefined) {
      id = X.length;
      ids.set(key, id);
      X.push(x);
      Z.push(z);
    }
    return id;
  };
  const grounds = [];
  const rings = [];
  for (const surface of surfaces) {
    const own = [];
    for (const ring of surface.rings) {
      const list = [];
      for (const [x, z] of ring) {
        const id = idOf(x, z);
        if (list.at(-1) !== id) list.push(id);
      }
      while (list.length > 1 && list[0] === list.at(-1)) list.pop();
      if (list.length >= 3) own.push(list);
    }
    if (own.length === 0) continue;
    grounds.push({ surface, kind: surface.kind, mat: surface.mat, lift: liftOf(surface.kind), loops: [], beyond: [] });
    rings.push(own);
  }

  const vertices = new Buckets(X, Z);
  const owner = new Map();
  const edgeKey = (a, b) => a * 2097152 + b;
  rings.forEach((own, g) => {
    own.forEach((list, r) => {
      const noded = [];
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const b = list[(i + 1) % list.length];
        noded.push(a);
        for (const v of vertices.near(a, b)) noded.push(v);
      }
      own[r] = noded;
      for (let i = 0; i < noded.length; i++) owner.set(edgeKey(noded[i], noded[(i + 1) % noded.length]), g);
    });
  });

  const onBorder = (a, b) => (Math.abs(X[a] - X[b]) < 0.011 && (Math.abs(X[a] - rect.minX) < 0.011 || Math.abs(X[a] - rect.maxX) < 0.011))
    || (Math.abs(Z[a] - Z[b]) < 0.011 && (Math.abs(Z[a] - rect.minZ) < 0.011 || Math.abs(Z[a] - rect.maxZ) < 0.011));
  rings.forEach((own, g) => {
    const me = grounds[g];
    for (const list of own) {
      const loop = [];
      const beyond = [];
      for (let i = 0; i < list.length; i++) {
        const [a, b] = [list[i], list[(i + 1) % list.length]];
        const other = owner.get(edgeKey(b, a));
        const them = other === undefined ? null : grounds[other];
        loop.push(X[a], Z[a], them ? relation(me, them) : onBorder(a, b) ? TAG.BORDER : TAG.WALL);
        beyond.push(them);
      }
      if (Math.abs(loopArea(loop)) < 1e-3) continue;
      me.loops.push(loop);
      me.beyond.push(beyond);
    }
  });
  return grounds.filter((g) => g.loops.length > 0);
}

function relation(me, them) {
  if ((me.kind === 'water') !== (them.kind === 'water')) return TAG.WATER;
  if (me.lift > them.lift + STEP) return TAG.DOWN;
  if (them.lift > me.lift + STEP) return TAG.UP;
  return me.mat === them.mat ? TAG.JOIN : TAG.FLUSH;
}

/** Vertices on a coarse grid, to find those that lie on an edge without belonging to it. */
class Buckets {
  constructor(X, Z) {
    this.X = X;
    this.Z = Z;
    let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < X.length; i++) {
      minX = Math.min(minX, X[i]);
      maxX = Math.max(maxX, X[i]);
      minZ = Math.min(minZ, Z[i]);
      maxZ = Math.max(maxZ, Z[i]);
    }
    this.x0 = minX - 1;
    this.z0 = minZ - 1;
    this.nx = Math.max(1, Math.ceil((maxX - minX + 2) / CELL));
    this.nz = Math.max(1, Math.ceil((maxZ - minZ + 2) / CELL));
    /** @type {number[][]} */
    this.cells = Array.from({ length: this.nx * this.nz });
    for (let i = 0; i < X.length; i++) {
      const c = Math.floor((Z[i] - this.z0) / CELL) * this.nx + Math.floor((X[i] - this.x0) / CELL);
      (this.cells[c] ??= []).push(i);
    }
  }

  /** Vertices closer than WELD to the inside of edge a-b, in order. */
  near(a, b) {
    const { X, Z, x0, z0, nx, nz, cells } = this;
    const ax = X[a];
    const az = Z[a];
    const dx = X[b] - ax;
    const dz = Z[b] - az;
    const l2 = dx * dx + dz * dz;
    const l = Math.sqrt(l2);
    if (l < WELD) return NONE;
    let found = null;
    const i0 = Math.max(0, Math.floor((Math.min(ax, X[b]) - WELD - x0) / CELL));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, X[b]) + WELD - x0) / CELL));
    for (let i = i0; i <= i1; i++) {
      // Part of the edge inside this column of cells.
      let zA = az;
      let zB = Z[b];
      if (Math.abs(dx) > 1e-9) {
        zA = az + dz * Math.min(1, Math.max(0, (x0 + i * CELL - WELD - ax) / dx));
        zB = az + dz * Math.min(1, Math.max(0, (x0 + (i + 1) * CELL + WELD - ax) / dx));
      }
      const zLo = Math.min(zA, zB);
      const zHi = Math.max(zA, zB);
      const j0 = Math.max(0, Math.floor((zLo - WELD - z0) / CELL));
      const j1 = Math.min(nz - 1, Math.floor((zHi + WELD - z0) / CELL));
      for (let j = j0; j <= j1; j++) {
        const cell = cells[j * nx + i];
        if (!cell) continue;
        for (const v of cell) {
          if (v === a || v === b) continue;
          const px = X[v] - ax;
          const pz = Z[v] - az;
          const t = (px * dx + pz * dz) / l2;
          if (t <= 1e-6 || t >= 1 - 1e-6) continue;
          if (Math.abs(px * dz - pz * dx) > WELD * l) continue;
          (found ??= []).push({ v, t });
        }
      }
    }
    if (!found) return NONE;
    found.sort((p, q) => p.t - q.t || p.v - q.v);
    return found.map((f) => f.v).filter((v, i, all) => v !== all[i - 1]);
  }
}

const NONE = [];

/** The cell of its lattice in which each noise was asked for last: neighbouring vertices mostly share it. */
const lattice = Array.from({ length: 256 }, () => ({ i: NaN, j: NaN, a: 0.5, b: 0.5, c: 0.5, d: 0.5 }));

/**
 * Smooth value noise 0..1 at a point, the same in every tile.
 * @param {number} size spacing of its lattice in metres
 * @param {number} salt 0..255
 */
export function drift(x, z, size, salt) {
  const u = x / size;
  const v = z / size;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const cell = lattice[salt];
  if (cell.i !== i || cell.j !== j) {
    cell.i = i;
    cell.j = j;
    cell.a = hash(i, j, salt);
    cell.b = hash(i + 1, j, salt);
    cell.c = hash(i, j + 1, salt);
    cell.d = hash(i + 1, j + 1, salt);
  }
  const { a, b, c, d } = cell;
  const fu = u - i;
  const fv = v - j;
  const wu = fu * fu * (3 - 2 * fu);
  const wv = fv * fv * (3 - 2 * fv);
  return a + (b - a) * wu + (c - a) * wv + (a - b - c + d) * wu * wv;
}

/** Tone of bare soil at a place: town ground is nowhere the same for long. MODELLED. Used wherever soil is drawn, so it fits. */
export function soilTone(x, z, out) {
  const k = 0.8 + 0.2 * drift(x, z, 38, 3) - 0.1 * drift(x, z, 13, 4);
  const w = 0.1 * drift(x, z, 90, 5);
  out[0] = k;
  out[1] = k * (0.99 - 0.35 * w);
  out[2] = k * (0.97 - w);
}

/** Tone of anything paved at a place: years of feet, spilt water, oil and dust. MODELLED. Blotches of two to twenty metres. */
export function wearTone(x, z, out) {
  const spill = drift(x, z, 6.1, 8);
  const k = 1.08 - 0.15 * drift(x, z, 19, 7) - 0.11 * drift(x, z, 2.7, 9) - (spill > 0.52 ? Math.min(0.2, (spill - 0.52) * 0.8) : 0);
  const w = 0.11 * drift(x, z, 11, 10);
  out[0] = k;
  out[1] = k * (1 - 0.4 * w);
  out[2] = k * (1 - w);
}

/** Uniform 0..1 from integers: for things counted along a street, where a generator with state would depend on the tile. */
export function hash(i, j, salt = 0) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt + 0x9e37, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
