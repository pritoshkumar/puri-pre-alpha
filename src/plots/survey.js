// Whose ground is it? The open ground of a tile on a lattice of one metre: streets with their verges, what belongs to
// landmarks and to the temple, one plot around every mapped house, vacant plots along the streets, and open land behind them.
//
// OSM knows houses and streets and nothing in between, so all of this is MODELLED. Every answer depends only on what lies
// within some twenty metres and on the streets of the whole town, so that two tiles agree about the line they share.

import { WORLD } from '../shared/world_config.js';
import { bounds, minAreaRect } from '../shared/polygon.js';
import { hash32 } from '../shared/rng.js';
import { Common } from '../street/index.js';
import { houseOf } from '../street/houses.js';
import { round, gap } from '../street/placing.js';
import { commonsNear } from './commons.js';
import { Reserve, distance, nearby, nearest } from './reserve.js';
import { PAVED, RULES, WET } from './rules.js';

export const N = WORLD.tileSize / RULES.lattice + 1;
/** Labels of ground that is no plot. Houses are 0, 1, ...; vacant plots are VACANT, VACANT - 1, ... */
export const STREET = -1;
export const KEEP = -2;
export const VACANT = -10;
const BLOCK = 10; // lattice steps
const TIP = 0.72; // metres kept free around the corners of paved ground: no narrow tip slips through between two lattice points
/** Metres from the reserve of a street up to which distances are exact. */
export const FAR = 30;
/** A plot reaches this far from its house: to the sides, to the back, to the front. */
const SIDE = [2.4, 5.8];
const BACK = [4.5, 11];
const FRONT = 15;
/** Metres in front of and behind a house count less than metres beside it: borders run from the street straight back. */
const AHEAD = 0.22;
const BEHIND = 0.38;
/** A border lies in the middle of the gap between two houses, or close to one of them. */
const LEANING = [1, 1, 0.42, 2.3];

const share = (id, salt) => (hash32(id, salt) % 4096) / 4096;
const within = ([lo, hi], t) => lo + (hi - lo) * t;
/** Long houses have more ground around them. */
const sizeOf = (length) => Math.min(2, Math.max(1, length / 14));

/**
 * @typedef {object} Holding a mapped house and what belongs to it
 * @property {any} building @property {string} id
 * @property {import('../street/houses.js').House} house
 * @property {{ox: number, oz: number, ux: number, uz: number, nx: number, nz: number}} f frame: along the front, towards the street
 * @property {boolean} faces does the main wall look at a street?
 * @property {number} u0 @property {number} u1 @property {number} v0 @property {number} v1 extent of the house in this frame
 * @property {Array<{x: number, z: number, nx: number, nz: number}>} open sides that stand on the street, or whose shops need the
 *   ground in front of them: all ground of the house on their outer side is open to the street. (x, z) lies on the front line
 * @property {number} yard depth of the ground in front of the house, 0 when it stands on the street
 * @property {number} deep distance of the main wall from the reserve of its street
 */

const boxes = new WeakMap();
function boxOf(building) {
  let box = boxes.get(building);
  if (!box) boxes.set(building, (box = bounds(building.rings[0])));
  return box;
}

const described = new WeakMap();
/** @returns {Holding} kept with the building, because the tiles around need it as well */
function holdingOf(building, world, reserve) {
  let h = described.get(building);
  if (h) return h;
  h = describe(building, world, reserve);
  const { id } = h;
  const size = sizeOf(h.u1 - h.u0);
  const lean = [share(id, 'lean-left'), share(id, 'lean-right')].map((t) => LEANING[Math.floor(t * LEANING.length)]);
  h.reach = {
    left: within(SIDE, share(id, 'left')) * size, right: within(SIDE, share(id, 'right')) * size, behind: within(BACK, share(id, 'behind')) * size,
    front: h.faces ? Math.min(FRONT, h.deep + 4) : 4, leanLeft: lean[0], leanRight: lean[1],
  };
  described.set(building, h);
  return h;
}

function describe(building, world, reserve) {
  const house = houseOf(building, world);
  const ring = building.rings[0];
  const { id } = building;
  let f = house.front;
  if (!f) {
    const { center, axis: [ux, uz] } = minAreaRect(ring);
    // The long side looks at the nearest street, if there is one.
    const { piece } = reserve.at(center[0], center[1], FRONT);
    let [nx, nz] = [uz, -ux];
    if (piece) {
      const t = Math.max(0, Math.min(piece.len, (center[0] - piece.ax) * piece.ux + (center[1] - piece.az) * piece.uz));
      if ((piece.ax + piece.ux * t - center[0]) * nx + (piece.az + piece.uz * t - center[1]) * nz < 0) [nx, nz] = [-nx, -nz];
    }
    f = { ox: center[0], oz: center[1], ux: -nz, uz: nx, nx, nz };
  }
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of ring) {
    const [u, v] = [(x - f.ox) * f.ux + (z - f.oz) * f.uz, (x - f.ox) * f.nx + (z - f.oz) * f.nz];
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const box = bounds(ring);
  const pieces = reserve.around((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2, Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ) / 2 + 1.5, FRONT);
  const at = (x, z) => nearest(pieces, x, z).r;
  const grand = (x, z) => nearest(pieces, x, z).piece?.grand === true;
  const { ground } = house;
  const shop = ground?.kind === 'shops' || house.style === 'shop_house';
  const steps = Math.max(0, (ground?.steps?.z1 ?? 0) - v1, (ground?.apron?.z1 ?? 0) - v1);
  const open = [];
  let yard = 0;
  let deep = 0;
  let faces = false;
  if (pieces.length) ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 1.6) return;
    const [nx, nz] = [(q[1] - p[1]) / len, (p[0] - q[0]) / len];
    const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const r = at(mx, mz);
    // Not a front when another house stands before it, or the street lies in another direction.
    if (r > FRONT || at(mx + nx * 1.2, mz + nz * 1.2) > r - 0.6 || (building.edgeClear?.[i] ?? 10) < Math.min(9.5, r - 0.5)) return;
    const main = house.front !== null && nx * f.nx + nz * f.nz > 0.9 && Math.abs((mx - f.ox) * f.nx + (mz - f.oz) * f.nz) < house.inset + 0.6;
    if (main) {
      faces = true;
      deep = Math.max(deep, r);
    }
    const least = Math.min(r, at(p[0] + (q[0] - p[0]) * 0.1, p[1] + (q[1] - p[1]) * 0.1), at(p[0] + (q[0] - p[0]) * 0.9, p[1] + (q[1] - p[1]) * 0.9));
    const free = main && shop ? RULES.shopfront : RULES.yard + (main ? steps : 0);
    if (least < free || (least < RULES.row && grand(mx, mz))) {
      // The front line runs behind the front wall, so that nobody leaves a verandah into a closed yard.
      const back = 0.35 + (main ? house.inset : 0);
      open.push({ x: mx - nx * back, z: mz - nz * back, nx, nz });
    } else yard = Math.max(yard, r);
  });
  return { building, id, house, f, faces, u0, u1, v0, v1, open, yard, deep, reach: null };
}

/** How far a place lies behind the front line of its owner, negative in front of it. */
function behind(h, x, z, street) {
  const { open } = h;
  let d = street;
  for (let i = 0; i < open.length; i++) {
    const s = open[i];
    const e = (s.x - x) * s.nx + (s.z - z) * s.nz;
    if (e < d) d = e;
  }
  return d;
}

/** Asks an area about neighbouring points one after the other: between two of them its outline must run, or the answer is the same. */
class Along {
  constructor(region, reach) {
    Object.assign(this, { region, reach, x: NaN, z: NaN, clear: false, inside: false });
  }

  /** Is a place in the area or nearer to it than `reach`? */
  near(x, z) {
    const { region, reach } = this;
    const d = region.outline.distance(x, z, 1.01);
    // The last point was a metre away or less, and farther than that from the outline.
    if (!(this.clear && Math.abs(x - this.x) + Math.abs(z - this.z) <= 1)) this.inside = region.has(x, z);
    Object.assign(this, { x, z, clear: d > 1.005 });
    return this.inside || d < reach;
  }
}

/** Does a point lie on the border to a tile that does not know the house, because it comes from the other side? */
const unknown = ([di, dj], i, j) => (di < 0 && i === N - 1) || (di > 0 && i === 0) || (dj < 0 && j === N - 1) || (dj > 0 && j === 0);

/** How strongly a plot claims a place: 0 at the house, growing outwards; Infinity beyond its borders. */
function claim(h, x, z) {
  const { f, reach } = h;
  const dx = x - f.ox;
  const dz = z - f.oz;
  const u = dx * f.ux + dz * f.uz;
  const v = dx * f.nx + dz * f.nz;
  const left = h.u0 - u;
  const right = u - h.u1;
  const front = v - h.v1;
  const behind = h.v0 - v;
  if (left > reach.left || right > reach.right || front > reach.front || behind > reach.behind) return Infinity;
  return Math.max(left * reach.leanLeft, right * reach.leanRight, front * AHEAD, behind * BEHIND);
}

/** Metres left up to the outer border of a plot, negative beyond it. */
function room(h, x, z) {
  const { f, reach } = h;
  const [dx, dz] = [x - f.ox, z - f.oz];
  const u = dx * f.ux + dz * f.uz;
  const v = dx * f.nx + dz * f.nz;
  return Math.min(reach.left - h.u0 + u, reach.right - u + h.u1, reach.front - v + h.v1, reach.behind - h.v0 + v);
}

export class Survey {
  /** @param {any} tile @param {any} world as plotsOf() gets it */
  constructor(tile, world) {
    this.key = tile.key;
    const [ix, iz] = tile.key.split('_').map(Number);
    this.x0 = ix * WORLD.tileSize;
    this.z0 = iz * WORLD.tileSize;
    this.x1 = this.x0 + WORLD.tileSize;
    this.z1 = this.z0 + WORLD.tileSize;
    this.world = world;
    this.common = Common.of(world);
    this.reserve = Reserve.of(world);
    /** @type {Holding[]} */
    this.holdings = this.#holdings();
    /** Vacant plots by label: `VACANT - i`. @type {Array<{id: string, piece: any, side: 0 | 1, k: number, row: number}>} */
    this.vacant = [];
    this.vacantIds = new Map();
    this.owner = new Int32Array(N * N).fill(VACANT);
    /** Distance from the reserve of the streets at every lattice point, FAR beyond that. */
    this.street = new Float32Array(N * N).fill(FAR);
    /** The piece of the street from which the plot of vacant ground is counted. @type {Array<any>} */
    this.beside = new Array(N * N).fill(null);
    this.label = new Int32Array(N * N);
    this.#claims();
    this.#streets();
    this.#ground();
    for (let i = 0; i < N * N; i++) {
      const o = this.owner[i];
      const depth = o >= 0 ? behind(this.holdings[o], this.x0 + (i % N), this.z0 + Math.floor(i / N), this.street[i]) : this.street[i];
      this.label[i] = this.kept[i] === 1 ? KEEP : this.kept[i] === 2 || depth < 0 ? STREET : o;
    }
    this.#commons();
  }

  /** Vacant ground that is public stays open. */
  #commons() {
    const { x0, z0, x1, z1, label } = this;
    this.commons = commonsNear(this.world, x0, z0, x1, z1);
    /** Number of the common a lattice point lies in, from 1. */
    this.public = this.commons.length ? new Uint8Array(N * N) : null;
    this.commons.forEach((c, k) => {
      for (let j = Math.max(0, Math.ceil(c.box.minZ - z0)); j <= Math.min(N - 1, c.box.maxZ - z0); j++) {
        for (let i = Math.max(0, Math.ceil(c.box.minX - x0)); i <= Math.min(N - 1, c.box.maxX - x0); i++) {
          const n = j * N + i;
          if (label[n] > VACANT || c.depth(x0 + i, z0 + j) >= 0) continue;
          label[n] = STREET;
          this.public[n] = k + 1;
        }
      }
    });
  }

  /** The houses of this tile and of its neighbours that can own ground in it. */
  #holdings() {
    const { x0, z0, x1, z1, world, reserve } = this;
    const [ix, iz] = this.key.split('_').map(Number);
    const out = [];
    /** Which of the tiles around a house comes from. @type {Map<Holding, [number, number]>} */
    this.home = new Map();
    for (let i = ix - 1; i <= ix + 1; i++) {
      for (let j = iz - 1; j <= iz + 1; j++) {
        const tile = world.around?.get(`${i}_${j}`);
        if (!tile) continue;
        for (const b of tile.buildings) {
          if (b.landmark) continue;
          const box = boxOf(b);
          // No plot reaches farther than this, however the house stands. Its ground is a rectangle around the house, whose corners
          // may lie far outside when the house itself has more wings than one.
          const wide = Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ);
          const size = sizeOf(wide);
          const [x, z] = [(box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2];
          const most = Math.hypot(SIDE[1] * size, Math.max(FRONT, BACK[1] * size)) + wide * Math.SQRT1_2 + 0.2;
          if (x < x0 - most || x > x1 + most || z < z0 - most || z > z1 + most) continue;
          const m = Math.hypot(Math.max(share(b.id, 'left'), share(b.id, 'right')) * (SIDE[1] - SIDE[0]) * size + SIDE[0] * size, Math.max(FRONT, within(BACK, share(b.id, 'behind')) * size)) + wide * Math.SQRT1_2 + 0.1;
          if (x < x0 - m || x > x1 + m || z < z0 - m || z > z1 + m) continue;
          const h = holdingOf(b, world, reserve);
          out.push(h);
          if (i !== ix || j !== iz) this.home.set(h, [i - ix, j - iz]);
        }
      }
    }
    // The same order in every tile, so that ties are decided the same way.
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  }

  /** Every lattice point goes to the house that claims it most strongly; of equals to the first one. */
  #claims() {
    const { x0, z0, holdings, owner } = this;
    const best = new Float64Array(N * N).fill(Infinity);
    holdings.forEach((h, n) => {
      const { f, reach } = h;
      const [u0, u1, v0, v1] = [h.u0 - reach.left, h.u1 + reach.right, h.v0 - reach.behind, h.v1 + reach.front];
      const b = bounds([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [f.ox + f.ux * u + f.nx * v - x0, f.oz + f.uz * u + f.nz * v - z0]));
      // Very large houses reach across a whole tile. The neighbour there does not know them, so they get nothing of the
      // common border.
      const home = this.home.get(h) ?? [0, 0];
      const [di, dj] = home;
      const strange = (di < 0 && b.maxX >= N - 1) || (di > 0 && b.minX <= 0) || (dj < 0 && b.maxZ >= N - 1) || (dj > 0 && b.minZ <= 0);
      for (let j = Math.max(0, Math.ceil(b.minZ)); j <= Math.min(N - 1, b.maxZ); j++) {
        const z = z0 + j;
        // Along a row of points both coordinates of the plot change evenly: between which points does the row cross it?
        let lo = b.minX;
        let hi = b.maxX;
        if (Math.abs(f.ux) > 1e-6) {
          const at = (x0 - f.ox) * f.ux + (z - f.oz) * f.uz;
          lo = Math.max(lo, Math.min((u0 - at) / f.ux, (u1 - at) / f.ux));
          hi = Math.min(hi, Math.max((u0 - at) / f.ux, (u1 - at) / f.ux));
        }
        if (Math.abs(f.nx) > 1e-6) {
          const at = (x0 - f.ox) * f.nx + (z - f.oz) * f.nz;
          lo = Math.max(lo, Math.min((v0 - at) / f.nx, (v1 - at) / f.nx));
          hi = Math.min(hi, Math.max((v0 - at) / f.nx, (v1 - at) / f.nx));
        }
        const last = Math.min(N - 1, Math.floor(hi + 1e-6));
        for (let i = Math.max(0, Math.ceil(lo - 1e-6)); i <= last; i++) {
          const c = claim(h, x0 + i, z);
          if (c < best[j * N + i] && !(strange && unknown(home, i, j))) {
            best[j * N + i] = c;
            owner[j * N + i] = n;
          }
        }
      }
    });
  }

  /** Distances from the streets, and the vacant plots along them. */
  #streets() {
    const { x0, z0, reserve, street, owner } = this;
    const half = (BLOCK - 1) / 2;
    const size = half * Math.SQRT2;
    const wide = 5; // blocks for which the streets are looked up together
    for (let Q = 0; Q < N; Q += wide * BLOCK) {
      for (let P = 0; P < N; P += wide * BLOCK) {
        const middle = (wide * BLOCK) / 2;
        const about = reserve.within(x0 + P + middle, z0 + Q + middle, middle * Math.SQRT2 + RULES.plotted);
        for (let q = Q; q < Math.min(N, Q + wide * BLOCK); q += BLOCK) {
          for (let p = P; p < Math.min(N, P + wide * BLOCK); p += BLOCK) {
            const pieces = nearby(about, x0 + p + half, z0 + q + half, size, RULES.plotted);
            for (let j = q; j < Math.min(N, q + BLOCK); j++) {
              for (let i = p; i < Math.min(N, p + BLOCK); i++) {
                const x = x0 + i;
                const z = z0 + j;
                const n = j * N + i;
                let r = Infinity;
                let piece = null;
                // At corners the plot belongs to Grand Road, and its wall goes on along the side street.
                let front = RULES.flank;
                let grand = null;
                for (let k = 0; k < pieces.length; k++) {
                  const c = pieces[k];
                  const d = distance(c, x, z);
                  if (d < r) {
                    r = d;
                    piece = c;
                  }
                  if (c.grand && d < front) {
                    front = d;
                    grand = c;
                  }
                }
                street[n] = Math.min(FAR, r);
                if (owner[n] > VACANT) continue;
                owner[n] = grand ? this.#vacantAt(x, z, front, grand) : this.#vacantAt(x, z, r, piece);
                this.beside[n] = grand ?? piece;
              }
            }
          }
        }
      }
    }
  }

  /** The vacant plot at a place, by its number along the street it lies on. */
  #vacantAt(x, z, r, piece) {
    const real = piece !== null && piece.seg !== null && r < RULES.plotted;
    let side = 0;
    let k = 0;
    if (real) {
      const dx = x - piece.ax;
      const dz = z - piece.az;
      side = dx * piece.uz - dz * piece.ux > 0 ? 0 : 1;
      k = plotAt(piece, side, piece.s0 + Math.max(0, Math.min(piece.len, dx * piece.ux + dz * piece.uz)));
    }
    const key = real ? (piece.way * 2 + side) * 8192 + k + 4096 : -1;
    let index = this.vacantIds.get(key);
    if (index === undefined) {
      index = this.vacant.length;
      this.vacantIds.set(key, index);
      this.vacant.push({ id: real ? `${piece.seg.way}/${side}/${k}` : 'open', piece: real ? piece : null, side, k });
    }
    return VACANT - index;
  }

  /** 1 where the ground is not for this folder to use, 2 where it is paved and public. */
  #ground() {
    const { x0, z0, x1, z1, world, common } = this;
    this.kept = new Uint8Array(N * N);
    const { kept } = this;
    const [ix, iz] = this.key.split('_').map(Number);
    // The outermost points belong to the neighbours as well: each of them paints its ground there, so that all see the same. Where
    // there is no neighbour nothing is known.
    const spans = [[0, 0, N - 1], [-1, 0, 0], [1, N - 1, N - 1]];
    for (const [di, i0, i1] of spans) for (const [dj, j0, j1] of spans) {
      const tile = world.around?.get(`${ix + di}_${iz + dj}`);
      if (tile) paint(tile.surfaces, kept, x0, z0, i0, i1, j0, j1);
      else for (let j = j0; j <= j1; j++) kept.fill(1, j * N + i0, j * N + i1 + 1);
    }
    // What src/landmarks puts on open ground, with room to pass.
    for (const { ring } of common.obstacles) if (ring.some(([x, z]) => x > x0 - 9 && x < x1 + 9 && z > z0 - 9 && z < z1 + 9)) {
      const m = RULES.obstacle;
      for (const dz of [-m, 0, m]) scan([ring], dz, m, kept, 1, x0, z0, 0, N - 1, 0, N - 1);
      corners([ring], m, kept, 1, x0, z0, 0, N - 1, 0, N - 1);
    }
    const near = common.landmarks.filter((l) => {
      const m = l.r + l.room + RULES.keep;
      return l.x > x0 - m && l.x < x1 + m && l.z > z0 - m && l.z < z1 + m;
    });
    // Is any of these areas near the tile, and near a block of it?
    const touches = (region, x, z, reach) => region.outline.distance(x, z, reach) < reach || region.has(x, z);
    const all = [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * 0.71 + 3];
    const [anyTemple, anyClosed, anyChariot] = [common.temple, common.closed, common.chariots].map((r) => touches(r, ...all));
    // Along the limit of the walkable town others build a fence; what lies beyond it can be seen and is planned as well.
    const anyLimit = common.area.outline.distance(...all) < all[2];
    if (!anyTemple && !anyClosed && !anyChariot && !anyLimit && !near.length) return;
    for (let q = 0; q < N; q += BLOCK) {
      for (let p = 0; p < N; p += BLOCK) {
        const [cx, cz] = [x0 + p + BLOCK / 2, z0 + q + BLOCK / 2];
        const size = BLOCK * 0.75;
        const limit = anyLimit && common.area.outline.distance(cx, cz, RULES.limit + size) < RULES.limit + size;
        const temple = anyTemple && touches(common.temple, cx, cz, 1 + size);
        const closed = (anyClosed && touches(common.closed, cx, cz, 1 + size)) || (anyChariot && touches(common.chariots, cx, cz, 1 + size));
        const marks = near.filter((l) => Math.hypot(l.x - cx, l.z - cz) < l.r + l.room + RULES.keep + size);
        if (!limit && !temple && !closed && !marks.length) continue;
        const shut = closed ? [new Along(common.closed, RULES.keep), new Along(common.chariots, RULES.keep)] : [];
        const holy = temple ? new Along(common.temple, 0) : null;
        for (let j = q; j < Math.min(N, q + BLOCK); j++) {
          for (let i = p; i < Math.min(N, p + BLOCK); i++) {
            const n = j * N + i;
            if (kept[n] === 1) continue;
            const [x, z] = [x0 + i, z0 + j];
            if (holy?.near(x, z)) kept[n] = 1;
            else if (limit && common.area.outline.distance(x, z, RULES.limit) < RULES.limit) kept[n] = 1;
            else if (marks.length && marks.some((l) => gap(round(x, z, 0.01), l, l.room + RULES.keep) < l.room + RULES.keep)) kept[n] = 1;
            else if (shut.some((r) => r.near(x, z))) kept[n] = 2;
          }
        }
      }
    }
  }

  /** Place on the lattice line between two neighbouring points where one label gives way to the other, 0..1. */
  between(i, j, di, dj) {
    const { x0, z0, owner, street, label, kept, holdings } = this;
    const [m, n] = [j * N + i, (j + dj) * N + i + di];
    const [a, b] = [label[m], label[n]];
    const [x, z] = [x0 + i, z0 + j];
    const cut = (p, q) => (p === q ? 0.5 : Math.max(0.02, Math.min(0.98, p / (p - q))));
    if (a === KEEP || b === KEEP || (kept[m] === 2) !== (kept[n] === 2)) return a === KEEP || kept[m] === 2 ? 0.9 : 0.1;
    const open = this.public && (this.public[m] || this.public[n]);
    if (open && (a <= VACANT || b <= VACANT)) {
      const { depth } = this.commons[open - 1];
      return cut(depth(x, z), depth(x + di, z + dj));
    }
    if (a === STREET || b === STREET) {
      const inner = a === STREET ? b : a;
      const h = inner >= 0 ? holdings[inner] : null;
      const [p, q] = h ? [behind(h, x, z, street[m]), behind(h, x + di, z + dj, street[n])] : [street[m], street[n]];
      if (p < 0 !== q < 0) return cut(p, q);
      return this.#border(owner[m], owner[n], m, n, x, z, di, dj, cut);
    }
    return this.#border(a, b, m, n, x, z, di, dj, cut);
  }

  #border(a, b, m, n, x, z, di, dj, cut) {
    const { holdings, vacant, beside } = this;
    const [X, Z] = [x + di, z + dj];
    if (a >= 0 && b >= 0) {
      const [g, h] = [holdings[a], holdings[b]];
      const p = [claim(g, x, z), claim(h, x, z)];
      const q = [claim(g, X, Z), claim(h, X, Z)];
      if (p.every(Number.isFinite) && q.every(Number.isFinite)) return cut(p[0] - p[1], q[0] - q[1]);
      if (p[1] === Infinity) return cut(room(h, x, z), room(h, X, Z));
      return cut(room(g, x, z), room(g, X, Z));
    }
    if (a >= 0) return cut(room(holdings[a], x, z), room(holdings[a], X, Z));
    if (b >= 0) return cut(room(holdings[b], x, z), room(holdings[b], X, Z));
    const [v, w] = [vacant[VACANT - a], vacant[VACANT - b]];
    const [p, q] = [beside[m], beside[n]];
    if (!v.piece || !w.piece || !p || !q) return 0.5;
    if (p.way === q.way && v.side === w.side && Math.abs(v.k - w.k) === 1) {
      const line = borderOf(p, v.side, Math.max(v.k, w.k));
      const s = (o, px, pz) => o.s0 + Math.max(0, Math.min(o.len, (px - o.ax) * o.ux + (pz - o.az) * o.uz)) - line;
      return cut(s(p, x, z), s(q, X, Z));
    }
    if (p.grand !== q.grand) {
      const g = p.grand ? p : q;
      return cut(distance(g, x, z) - RULES.flank, distance(g, X, Z) - RULES.flank);
    }
    return cut(distance(p, x, z) - distance(q, x, z), distance(p, X, Z) - distance(q, X, Z));
  }

  /** The lattice point nearest to a place in the tile. */
  index(x, z) {
    return Math.round(z - this.z0) * N + Math.round(x - this.x0);
  }

  /** Label of the lattice point nearest to a place, KEEP outside the tile. */
  at(x, z) {
    const [i, j] = [Math.round(x - this.x0), Math.round(z - this.z0)];
    return i < 0 || j < 0 || i >= N || j >= N ? KEEP : this.label[j * N + i];
  }
}

const widthOf = (piece) => (piece.grand ? RULES.garden : RULES.plot);
/** Borders between vacant plots by way and side. @type {Map<string | number, number[][]>} */
const rows = new Map();
/** Place along the way of the border in front of plot k; k is -1 or more. */
export function borderOf(piece, side, k) {
  const { way } = piece.seg;
  let row = rows.get(way);
  if (!row) rows.set(way, (row = [[], []]));
  return (row[side][k + 1] ??= (k + (hash32('vacant', way, side, k) % 1000) / 2000 - 0.25) * widthOf(piece));
}
/** A place in the middle of a vacant plot, some metres behind its front. @returns {[number, number]} */
export function middleOf(reserve, { piece: any, side, k }) {
  const along = (borderOf(any, side, k) + borderOf(any, side, k + 1)) / 2;
  const piece = reserve.along(any.way, along);
  const s = along - piece.s0;
  const d = (piece.off[side] + piece.grow[side] * s + 6) * (side === 0 ? 1 : -1);
  return [piece.ax + piece.ux * s + piece.uz * d, piece.az + piece.uz * s - piece.ux * d];
}
function plotAt(piece, side, s) {
  let k = Math.floor(s / widthOf(piece)) + 1;
  while (borderOf(piece, side, k) > s) k--;
  return k;
}

/** Mark at the points i0..i1, j0..j1 of the lattice what is not to be used (1, which stays) and what is paved (2). */
function paint(surfaces, kept, x0, z0, i0, i1, j0, j1) {
  // Points lie on the borders of tiles; they are looked up just inside the tile to the south-east.
  const e = 1e-3;
  // With a margin, so that a wall has room between a point and its neighbour.
  const m = RULES.keep;
  const part = [x0, z0, i0, i1, j0, j1];
  for (const [set, value] of [[PAVED, 2], [WET, 1]]) {
    for (const { kind, rings } of surfaces) {
      if (!set.has(kind)) continue;
      for (const dz of [-m, 0, m]) scan(rings, e + dz, dz === 0 ? m : m * 0.6, kept, value, ...part);
      corners(rings, TIP, kept, value, ...part);
    }
  }
}

/** The same for every lattice point within `reach` of a corner: narrow tips slip through between the points. */
function corners(rings, reach, kept, value, x0, z0, i0, i1, j0, j1) {
  for (const ring of rings) {
    for (const p of ring) {
      const [x, z] = [p[0] - x0, p[1] - z0];
      for (let j = Math.max(j0, Math.ceil(z - reach)); j <= Math.min(j1, Math.floor(z + reach)); j++) {
        for (let i = Math.max(i0, Math.ceil(x - reach)); i <= Math.min(i1, Math.floor(x + reach)); i++) {
          if ((i - x) * (i - x) + (j - z) * (j - z) < reach * reach && kept[j * N + i] !== 1) kept[j * N + i] = value;
        }
      }
    }
  }
}

/** Write a value to every lattice point in an outline that is moved by -dz and made wider by `wide` to both sides. */
function scan(rings, dz, wide, kept, value, x0, z0, i0, i1, j0, j1) {
  const e = 1e-3;
  const xs = [];
  let [top, bottom, left, right] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of rings[0]) {
    if (z < top) top = z;
    if (z > bottom) bottom = z;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  if (left - wide > x0 + i1 + 1 || right + wide < x0 + i0 - 1) return;
  for (let j = Math.max(j0, Math.ceil(top - z0 - dz)); j <= Math.min(j1, Math.floor(bottom - z0 - dz)); j++) {
    const z = z0 + j + dz;
    xs.length = 0;
    for (const ring of rings) {
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const p = ring[b];
        const q = ring[a];
        if (p[1] > z !== q[1] > z) xs.push(p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const last = Math.min(i1, Math.ceil(xs[k + 1] + wide - x0 - e) - 1);
      for (let i = Math.max(i0, Math.ceil(xs[k] - wide - x0 - e)); i <= last; i++) if (kept[j * N + i] !== 1) kept[j * N + i] = value;
    }
  }
}
