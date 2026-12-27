// The solids and the walkable ground of one tile as a single message: typed arrays on one buffer, with the grids already in
// it. Meant for a worker, so that the page has nothing to build and nothing to copy:
//
//   const packed = packSolids(colliders, surfaces);
//   postMessage({ packed }, [packed.buffer]);     // handed over: from now on the arrays are empty on this side
//   world.addTile('3_-2', packed);                // in the page: only links it in
//
// It holds no object per collider or surface. Tags, and what is known about a surface, are bytes that are read one by one
// when somebody asks for them.

import { checkCollider } from '../shared/colliders.js';
import { withWinding } from '../shared/polygon.js';
import { WORLD } from '../shared/world_config.js';
import { GridCover } from './grid_cover.js';
import { CELL, CYLINDER, DRAPED, PRISM, RAMP, WATER } from './solid_block.js';

/** To be changed together with the layout, so that nobody reads a message in the wrong way. */
export const FORMAT = 'puri-solids-1';

/** Grid cell of the walkable partition in metres. */
const SURFACE_CELL = 4;
const MAX_SLOPE = Math.tan((WORLD.player.maxSlopeDeg * Math.PI) / 180) * (1 + 1e-9);

/**
 * @typedef {object} PackedSolids
 * @property {string} format
 * @property {ArrayBuffer} buffer  everything there is; to be put in the transfer list
 * @property {number} stepUp       of the people it was made for: decides which surfaces count as raised
 * @property {object} solids       see SolidBlock
 * @property {object} surfaces     see SurfaceIndex
 * @property {{bytes: Uint8Array, start: Uint32Array}} words see Words
 * @property {string[]} problems   what could not be used, one line each
 */

/**
 * @param {Array<import('../shared/colliders.js').Collider>} [colliders]
 * @param {Array<object>} [surfaces] the tile's walkable partition as in data/world/tiles
 * @param {{stepUp?: number}} [body]
 * @returns {PackedSolids}
 */
export function packSolids(colliders = [], surfaces = [], { stepUp = WORLD.player.stepUp } = {}) {
  const problems = [];
  const words = new WordList();
  const usable = surfaces.filter((s) => {
    const ok = s.rings?.length > 0 && s.rings.every((r) => r.length >= 3 && r.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)));
    if (!ok) problems.push(`surface "${s.kind}" ignored: bad rings`);
    return ok;
  });
  const infos = usable.map((s) => describeSurface(s, stepUp));
  const raised = [];
  infos.forEach((info, i) => {
    if (info.raised) raised.push({ rings: usable[i].rings, type: DRAPED, lift: WORLD.lift[info.kind], tag: info.tag });
    else if (info.kind === 'water' && info.level === null) raised.push({ rings: usable[i].rings, type: WATER, lift: 0, tag: info.tag });
  });
  const records = {
    solids: buildSolids(colliders, raised, words, problems),
    surfaces: { ...buildPartition(usable), info: Uint32Array.from(infos, (info) => words.add(JSON.stringify(info))) },
    words: words.pack(),
  };
  return { format: FORMAT, stepUp, ...onOneBuffer(records), problems };
}

/** @returns {import('./collision_world.js').SurfaceInfo} */
function describeSurface(surface, stepUp) {
  const { kind, mat = null, seg = null } = surface;
  const lift = WORLD.lift[kind] ?? 0;
  const raised = lift > stepUp;
  const water = kind === 'water';
  return {
    kind,
    tag: `surface:${kind}`,
    mat,
    seg,
    lift: raised ? 0 : lift,
    raised,
    bed: surface.bed ?? null,
    level: water ? (surface.level ?? (mat === 'water_sea' ? WORLD.seaLevel : null)) : null,
  };
}

// --- texts --------------------------------------------------------------------------------------------------

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** Collects texts, each of them once. */
class WordList {
  constructor() {
    /** @type {Map<string, number>} */
    this.index = new Map();
  }

  add(text) {
    let k = this.index.get(text);
    if (k === undefined) this.index.set(text, (k = this.index.size));
    return k;
  }

  pack() {
    const encoded = [...this.index.keys()].map((text) => encoder.encode(text));
    const start = new Uint32Array(encoded.length + 1);
    encoded.forEach((e, k) => (start[k + 1] = start[k] + e.length));
    const bytes = new Uint8Array(start[encoded.length]);
    encoded.forEach((e, k) => bytes.set(e, start[k]));
    return { bytes, start };
  }
}

/** Reads what WordList has packed. */
export class Words {
  constructor({ bytes, start }) {
    this.bytes = bytes;
    this.start = start;
    /** @type {string[]} those that have been asked for */
    this.known = new Array(start.length - 1);
  }

  at(k) {
    return (this.known[k] ??= decoder.decode(this.bytes.subarray(this.start[k], this.start[k + 1])));
  }
}

/** Lays the arrays in these records out on one buffer. Numbers stay as they are. */
function onOneBuffer(records) {
  const place = new Map();
  let size = 0;
  for (const record of Object.values(records)) {
    for (const value of Object.values(record)) {
      if (!ArrayBuffer.isView(value)) continue;
      place.set(value, size);
      size += Math.ceil(value.byteLength / 8) * 8;
    }
  }
  const buffer = new ArrayBuffer(size);
  const move = (value) => {
    if (!ArrayBuffer.isView(value)) return value;
    const copy = new value.constructor(buffer, place.get(value), value.length);
    copy.set(value);
    return copy;
  };
  const moved = Object.entries(records).map(([name, record]) => [name, Object.fromEntries(Object.entries(record).map(([key, value]) => [key, move(value)]))]);
  return { buffer, ...Object.fromEntries(moved) };
}

// --- solids -------------------------------------------------------------------------------------------------

/**
 * @param {Array<import('../shared/colliders.js').Collider>} colliders
 * @param {Array<{rings: Array<Array<[number, number]>>, type: number, lift: number, tag: string}>} raised surfaces that act as solids
 * @param {WordList} words
 * @param {string[]} problems
 */
function buildSolids(colliders, raised, words, problems) {
  const type = [];
  const y0 = [];
  const y1 = [];
  const low = [];
  const a = [];
  const b = [];
  const c = [];
  const bounds = [];
  const ax = [];
  const az = [];
  const bx = [];
  const bz = [];
  const e0 = [0];
  const tag = [];

  const addRing = (ring, positive) => {
    const pts = withWinding(ring, positive);
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      if (Math.abs(pts[j][0] - pts[i][0]) + Math.abs(pts[j][1] - pts[i][1]) < 1e-9) continue;
      ax.push(pts[j][0]);
      az.push(pts[j][1]);
      bx.push(pts[i][0]);
      bz.push(pts[i][1]);
    }
  };
  const finish = (kind, bottom, top, lowest, pa, pb, pc, name, box) => {
    type.push(kind);
    y0.push(bottom);
    y1.push(top);
    low.push(lowest);
    a.push(pa);
    b.push(pb);
    c.push(pc);
    tag.push(words.add(name));
    e0.push(ax.length);
    bounds.push(...box);
  };
  const boxOf = (ring) => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of ring) {
      if (x < box[0]) box[0] = x;
      if (z < box[1]) box[1] = z;
      if (x > box[2]) box[2] = x;
      if (z > box[3]) box[3] = z;
    }
    return box;
  };

  for (const s of colliders) {
    const bad = checkCollider(s);
    if (bad.length) {
      problems.push(`collider "${s.tag}" ignored: ${bad.join(', ')}`);
      continue;
    }
    if (s.type === 'cylinder') {
      finish(CYLINDER, s.y0, s.y1, s.y1, s.x, s.z, s.r, s.tag, [s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r]);
    } else if (s.type === 'prism') {
      addRing(s.ring, true);
      finish(PRISM, s.y0, s.y1, s.y1, 0, 0, 0, s.tag, boxOf(s.ring));
    } else {
      const [pa, pb, pc] = s.plane;
      const tops = s.ring.map(([x, z]) => pa * x + pb * z + pc);
      const top = Math.max(...tops);
      if (!(top > s.y0)) {
        problems.push(`collider "${s.tag}" ignored: ramp lies below its own base`);
        continue;
      }
      addRing(s.ring, true);
      if (Math.hypot(pa, pb) > MAX_SLOPE) {
        problems.push(`ramp "${s.tag}" is steeper than ${WORLD.player.maxSlopeDeg} degrees, treated as a block`);
        finish(PRISM, s.y0, top, top, 0, 0, 0, s.tag, boxOf(s.ring));
      } else finish(RAMP, s.y0, top, Math.min(...tops), pa, pb, pc, s.tag, boxOf(s.ring));
    }
  }
  for (const s of raised) {
    s.rings.forEach((ring, i) => addRing(ring, i === 0));
    finish(s.type, -Infinity, Infinity, -Infinity, s.lift, 0, 0, s.tag, boxOf(s.rings[0]));
  }

  const arrays = {
    type: Uint8Array.from(type),
    y0: Float64Array.from(y0),
    y1: Float64Array.from(y1),
    low: Float64Array.from(low),
    a: Float64Array.from(a),
    b: Float64Array.from(b),
    c: Float64Array.from(c),
    tag: Uint32Array.from(tag),
    box: Float64Array.from(bounds),
    e0: Int32Array.from(e0),
    ax: Float64Array.from(ax),
    az: Float64Array.from(az),
    bx: Float64Array.from(bx),
    bz: Float64Array.from(bz),
  };
  return { count: type.length, ...arrays, ...solidGrid(arrays) };
}

/** Which solids are in which cell of the lattice of CELL metres that all tiles share. */
function solidGrid({ type, box, e0, ax, az, bx, bz }) {
  const count = type.length;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    minX = Math.min(minX, box[i * 4]);
    minZ = Math.min(minZ, box[i * 4 + 1]);
    maxX = Math.max(maxX, box[i * 4 + 2]);
    maxZ = Math.max(maxZ, box[i * 4 + 3]);
  }
  const bounds = { minX, minZ, maxX, maxZ };
  if (count === 0) return { ...bounds, cx0: 0, cz0: 0, nx: 0, nz: 0, start: new Int32Array(1), items: new Int32Array(0) };
  // One cell of slack all round, so that shapes on a cell border can be listed on both sides of it.
  const cx0 = Math.floor(minX / CELL) - 1;
  const cz0 = Math.floor(minZ / CELL) - 1;
  const nx = Math.floor(maxX / CELL) + 2 - cx0;
  const nz = Math.floor(maxZ / CELL) + 2 - cz0;

  const cells = [];
  const solids = [];
  let cover = null;
  for (let i = 0; i < count; i++) {
    const put = (cell) => {
      cells.push(cell);
      solids.push(i);
    };
    const i0 = Math.floor((box[i * 4] - 1e-6) / CELL) - cx0;
    const j0 = Math.floor((box[i * 4 + 1] - 1e-6) / CELL) - cz0;
    const i1 = Math.floor((box[i * 4 + 2] + 1e-6) / CELL) - cx0;
    const j1 = Math.floor((box[i * 4 + 3] + 1e-6) / CELL) - cz0;
    if ((i1 - i0 + 1) * (j1 - j0 + 1) <= 4 || type[i] === CYLINDER) {
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) put(j * nx + k);
    } else {
      cover ??= new GridCover(cx0 * CELL, cz0 * CELL, CELL, nx, nz);
      cover.run(ax, az, bx, bz, e0[i], e0[i + 1], put);
    }
  }
  const start = new Int32Array(nx * nz + 1);
  for (const cell of cells) start[cell + 1]++;
  for (let k = 1; k < start.length; k++) start[k] += start[k - 1];
  const fill = start.slice();
  const items = new Int32Array(cells.length);
  for (let k = 0; k < cells.length; k++) items[fill[cells[k]]++] = solids[k];
  return { ...bounds, cx0, cz0, nx, nz, start, items };
}

// --- walkable partition -------------------------------------------------------------------------------------

/** @param {Array<{rings: Array<Array<[number, number]>>}>} surfaces rings are [outer, ...holes], open */
function buildPartition(surfaces) {
  const ax = [];
  const az = [];
  const bx = [];
  const bz = [];
  const first = [0];
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const { rings } of surfaces) {
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        let p = ring[j];
        let q = ring[i];
        if (p[0] === q[0] && p[1] === q[1]) continue;
        // One stored direction per edge, so that both neighbours of a shared edge compute identical crossings and
        // every point belongs to exactly one of them.
        if (p[1] > q[1] || (p[1] === q[1] && p[0] > q[0])) [p, q] = [q, p];
        ax.push(p[0]);
        az.push(p[1]);
        bx.push(q[0]);
        bz.push(q[1]);
        minX = Math.min(minX, p[0], q[0]);
        maxX = Math.max(maxX, p[0], q[0]);
        minZ = Math.min(minZ, p[1]);
        maxZ = Math.max(maxZ, q[1]);
      }
    }
    first.push(ax.length);
  }
  const edgesAB = { ax: Float64Array.from(ax), az: Float64Array.from(az), bx: Float64Array.from(bx), bz: Float64Array.from(bz) };
  const cell = SURFACE_CELL;
  const empty = !(minX < maxX && minZ < maxZ);
  const x0 = empty ? 0 : Math.floor(minX / cell) * cell;
  const z0 = empty ? 0 : Math.floor(minZ / cell) * cell;
  const nx = empty ? 0 : Math.floor((maxX - x0) / cell) + 1;
  const nz = empty ? 0 : Math.floor((maxZ - z0) / cell) + 1;

  // One group per (cell, polygon), collected polygon by polygon and then sorted by cell.
  const groupCell = [];
  const groupSurface = [];
  const groupInside = [];
  const groupEdges = [];
  if (!empty) {
    const cover = new GridCover(x0, z0, cell, nx, nz);
    for (let s = 0; s < surfaces.length; s++) {
      cover.run(edgesAB.ax, edgesAB.az, edgesAB.bx, edgesAB.bz, first[s], first[s + 1], (c, inside, edges) => {
        groupCell.push(c);
        groupSurface.push(s);
        groupInside.push(inside);
        groupEdges.push(edges);
      });
    }
  }
  const start = new Int32Array(nx * nz + 1);
  for (const c of groupCell) start[c + 1]++;
  for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
  const order = new Int32Array(groupCell.length);
  const fill = start.slice();
  for (let g = 0; g < groupCell.length; g++) order[fill[groupCell[g]]++] = g;

  const surface = new Int32Array(order.length);
  const inside = new Uint8Array(order.length);
  const edgeStart = new Int32Array(order.length + 1);
  const edges = [];
  order.forEach((g, k) => {
    surface[k] = groupSurface[g];
    inside[k] = groupInside[g];
    for (const e of groupEdges[g]) edges.push(e);
    edgeStart[k + 1] = edges.length;
  });
  return { empty, minX, minZ, maxX, maxZ, cell, x0, z0, nx, nz, ...edgesAB, start, surface, inside, edgeStart, edges: Int32Array.from(edges) };
}
