// MeshPart with skin data, a builder for it, and skinning on the CPU.
//
// A character part is a MeshPart (src/shared/mesh_builder.js) in the bind pose with three more attributes:
//
//   skinIndices  Uint8Array, 4 per vertex   joints of skeleton.js, unused entries 0
//   skinWeights  Uint8Array, 4 per vertex   normalised (255 = 1); the four add up to exactly 255
//   slots        Uint8Array, 1 per vertex   which colour of the wearer's palette the vertex takes (SLOT)
//
// and one difference: the rgb of `tints` is a multiplier on the PALETTE colour of the vertex's slot, not a finished colour,
// so one mesh serves many people. Final albedo = material * palette[slot] * tint.rgb; tint.a stays ambient visibility.
// `paint(parts, palette)` multiplies the palette in, for tools and for renderers that do not use a palette.

import { MeshBuilder } from '../shared/mesh_builder.js';

/** Colours of a palette. FIXED is always white: the tint is the colour (eyes, nails, buckles). */
export const SLOT = Object.freeze({ SKIN: 0, HAIR: 1, UPPER: 2, LOWER: 3, ACCENT: 4, DRAPE: 5, FOOTWEAR: 6, FIXED: 7 });
export const SLOT_COUNT = 8;

/**
 * Which part of the figure a vertex belongs to. Only used while a character is made: the coarse levels of detail are
 * lofted region by region (coarse.js). COVER belongs to head and trunk, e.g. a head cloth that falls onto the back.
 */
export const REGION = Object.freeze({ TRUNK: 0, HEAD: 1, COVER: 2, ARM_L: 3, ARM_R: 4, LEG_L: 5, LEG_R: 6, PROP: 7, TRIFLE: 8 });

/** Brightness of ordinary skin relative to the palette colour, which is the lightest skin of a person (palms, soles). */
export const SKIN = 0.87;

/** Material keys in use. UVs are in metres on all of them; v runs along the strands of hair and along the warp of cloth. */
export const MATERIAL = Object.freeze({ skin: 'skin', hair: 'hair', cloth: 'cotton', leather: 'plastic', solid: 'goods', wood: 'wood', metal: 'metal_bare' });

/**
 * @typedef {import('../shared/mesh_builder.js').MeshPart & {skinIndices: Uint8Array, skinWeights: Uint8Array, slots: Uint8Array}} SkinnedPart
 * Parts straight from SkinnedMeshBuilder.build() also carry what simplify.js needs: `regions`, one byte per vertex; `charts`,
 * the number of the surface that a vertex belongs to; and `turns`, by chart: [u, v] after which the texture coordinates
 * of a closed surface start again.
 */

/** @typedef {Array<[joint: number, weight: number]>} Influences */

/** Four strongest influences as bytes that add up to exactly 255. */
export function packWeights(influences, indices, weights, at) {
  const merged = [];
  for (const [joint, w] of influences) {
    if (!(w > 1e-4)) continue;
    const same = merged.find((m) => m[0] === joint);
    if (same) same[1] += w;
    else merged.push([joint, w]);
  }
  merged.sort((p, q) => q[1] - p[1] || p[0] - q[0]);
  merged.length = Math.min(4, merged.length);
  if (merged.length === 0) throw new Error('packWeights: a vertex without influences');
  const total = merged.reduce((s, m) => s + m[1], 0);
  let left = 255;
  merged.forEach((m) => {
    m[2] = Math.floor((m[1] / total) * 255);
    left -= m[2];
  });
  merged[0][2] += left;
  for (let k = 0; k < 4; k++) {
    indices[at + k] = merged[k]?.[0] ?? 0;
    weights[at + k] = merged[k]?.[2] ?? 0;
  }
}

const value = (v, i, k, p) => (typeof v === 'function' ? v(i, k, p) : v);

/**
 * @typedef {object} GridOptions
 * @property {string} material
 * @property {number | ((row: number, column: number, p: number[]) => number)} slot
 * @property {Influences | ((row: number, column: number, p: number[]) => Influences)} weights
 * @property {number | number[] | ((row: number, column: number, p: number[]) => number | number[])} [shade] brightness, or [r, g, b]
 * @property {number | ((row: number, column: number, p: number[]) => number)} [ao] ambient visibility 0..1
 * @property {boolean} [closed]       the last column joins the first
 * @property {(p: number[], row: number, column: number) => number[]} [outside] direction that counts as outside; default: away from the row's middle
 * @property {number} [cavity]        how much hollows (folds, creases) are darkened, default 1
 * @property {boolean} [crosswise]    strands of hair or the warp of the cloth run along the rows, not from row to row
 * @property {(p: number[], row: number, column: number) => number[]} [uv] texture coordinates in metres instead of those along
 *   rows and columns
 * @property {(row: number, column: number) => boolean | 'unseen'} [skip] leave out the quad between (row, column) and
 *   (row + 1, column + 1); 'unseen': it only counts for the light, so that two surfaces that meet there have no edge
 * @property {(row: number, column: number, normal: number[]) => number[] | null | undefined} [normal] a better normal than that
 *   of the grid, which it gets
 * @property {(row: number, column: number) => boolean | undefined} [split] whether that quad is split from the first of these
 *   corners to the second; undefined: along its shorter diagonal
 */

export class SkinnedMeshBuilder extends MeshBuilder {
  constructor() {
    super();
    /** @type {Map<string, {slots: number[], indices: number[], weights: number[], regions: number[], charts: number[]}>} */
    this.skins = new Map();
    this.region = REGION.TRUNK;
    /** @type {Array<[number, number]>} */
    this.turns = [];
  }

  /** Everything `fn` emits belongs to this region of the body. */
  inRegion(region, fn) {
    const before = this.region;
    this.region = region;
    try {
      return fn();
    } finally {
      this.region = before;
    }
  }

  /**
   * Append geometry with skin data.
   * @param {{positions: number[], normals: number[], uvs: number[], tints: number[], indices: number[], slots: number[],
   *   influences: Influences[]}} g
   * @param {[number, number]} [turn] texture coordinates after which a closed surface starts again
   */
  emitSkinned(material, g, turn = [0, 0]) {
    this.emit(material, g);
    let skin = this.skins.get(material);
    if (!skin) this.skins.set(material, (skin = { slots: [], indices: [], weights: [], regions: [], charts: [] }));
    const chart = this.turns.push(turn) - 1;
    const bytes = [0, 0, 0, 0];
    const joints = [0, 0, 0, 0];
    g.influences.forEach((list, v) => {
      packWeights(list, joints, bytes, 0);
      skin.indices.push(...joints);
      skin.weights.push(...bytes);
      skin.slots.push(g.slots[v]);
      skin.regions.push(this.region);
      skin.charts.push(chart);
    });
    return this;
  }

  /**
   * A surface through a grid of points. Rows and columns may run either way: the winding follows `outside`. Rows that
   * coincide are allowed and give a hard edge in colour. Normals are smooth across the whole grid.
   * @param {number[][][]} rows rows[i][k] = [x, y, z]
   * @param {GridOptions} o
   */
  grid(rows, o) {
    const columns = rows[0].length;
    const around = o.closed ? columns + 1 : columns; // a closed grid repeats its first column for the UV seam
    const at = (i, k) => rows[i][k % columns];
    const positions = [];
    const uvs = [];
    const tints = [];
    const slots = [];
    const influences = [];
    // Metres across: distances along the widest row. Where the surface is narrower, the cloth is gathered.
    let across = [0];
    for (const row of rows) {
      const sums = [0];
      for (let k = 1; k < around; k++) sums.push(sums[k - 1] + distance(row[k - 1], row[k % columns]));
      if (sums[around - 1] > across[across.length - 1]) across = sums;
    }
    const widest = across[across.length - 1];
    if (widest === 0) across = rows[0].map(() => 0).concat(0);
    let along = 0;
    rows.forEach((row, i) => {
      if (i > 0) {
        let step = 0;
        for (let k = 0; k < columns; k++) step += distance(rows[i - 1][k], row[k]);
        along += step / columns;
      }
      for (let k = 0; k < around; k++) {
        const c = k % columns;
        const p = row[c];
        positions.push(p[0], p[1], p[2]);
        uvs.push(...(o.uv ? o.uv(p, i, c) : o.crosswise ? [along, across[k]] : [across[k], along]));
        const shade = value(o.shade, i, c, p) ?? 1;
        const [r, g, b] = Array.isArray(shade) ? shade : [shade, shade, shade];
        tints.push(byte(r), byte(g), byte(b), byte(value(o.ao, i, c, p) ?? 1));
        slots.push(value(o.slot, i, c, p));
        influences.push(typeof o.weights === 'function' ? o.weights(i, c, p) : o.weights);
      }
    });

    // Which way is out?
    let vote = 0;
    const triangles = [];
    for (let i = 0; i + 1 < rows.length; i++) {
      const middle = [0, 1, 2].map((d) => rows[i].reduce((s, p) => s + p[d], 0) / columns);
      for (let k = 0; k + 1 < around; k++) {
        const skip = o.skip?.(i, k);
        if (skip === true) continue;
        const a = i * around + k;
        const quad = [a, a + around, a + around + 1, a + 1];
        const corners = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
        // Split along the shorter diagonal, which follows folds better.
        const first = o.split?.(i, k) ?? distance(corners[0], corners[2]) <= distance(corners[1], corners[3]);
        for (const [p, q, r] of first ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) {
          const n = areaNormal(corners[p], corners[q], corners[r]);
          if (Math.hypot(...n) < 1e-9) continue;
          triangles.push([quad[p], quad[q], quad[r], n, skip === 'unseen']);
          const c = corners[p];
          const out = o.outside ? o.outside(c, i, k) : [c[0] - middle[0], c[1] - middle[1], c[2] - middle[2]];
          vote += n[0] * out[0] + n[1] * out[1] + n[2] * out[2];
        }
      }
    }
    const sign = vote < 0 ? -1 : 1;

    // Smooth normals, shared by all vertices at the same place.
    const place = new Map();
    const group = new Int32Array(positions.length / 3);
    for (let v = 0; v < group.length; v++) {
      const key = `${Math.round(positions[v * 3] * 2e5)},${Math.round(positions[v * 3 + 1] * 2e5)},${Math.round(positions[v * 3 + 2] * 2e5)}`;
      if (!place.has(key)) place.set(key, place.size);
      group[v] = place.get(key);
    }
    const sums = new Float64Array(place.size * 3);
    const indices = [];
    for (const [a, b, c, n, unseen] of triangles) {
      for (const v of [a, b, c]) for (let d = 0; d < 3; d++) sums[group[v] * 3 + d] += n[d] * sign;
      if (!unseen) indices.push(a, sign > 0 ? b : c, sign > 0 ? c : b);
    }
    const normals = [];
    for (let v = 0; v < group.length; v++) {
      const g = group[v] * 3;
      const l = Math.hypot(sums[g], sums[g + 1], sums[g + 2]) || 1;
      const own = [sums[g] / l, sums[g + 1] / l, sums[g + 2] / l];
      normals.push(...(o.normal?.(Math.floor(v / around), (v % around) % columns, own) ?? own));
    }

    // Hollows see less of the sky: darken where the neighbours stand above the tangent plane.
    const strength = o.cavity ?? 1;
    if (strength > 0) {
      const rise = new Float64Array(place.size);
      const reach = new Float64Array(place.size);
      for (const [a, b, c] of triangles) {
        for (const [p, q] of [[a, b], [b, c], [c, a], [b, a], [c, b], [a, c]]) {
          const d = [0, 1, 2].map((e) => positions[q * 3 + e] - positions[p * 3 + e]);
          rise[group[p]] += d[0] * normals[p * 3] + d[1] * normals[p * 3 + 1] + d[2] * normals[p * 3 + 2];
          reach[group[p]] += Math.hypot(...d);
        }
      }
      for (let v = 0; v < group.length; v++) {
        const hollow = Math.max(0, rise[group[v]] / (reach[group[v]] || 1));
        tints[v * 4 + 3] = Math.round(tints[v * 4 + 3] * (1 - Math.min(0.5, hollow * 1.6 * strength)));
      }
    }
    return this.emitSkinned(o.material, compact({ positions, normals, uvs, tints, indices, slots, influences }), !o.closed || o.uv ? [0, 0] : o.crosswise ? [0, widest] : [widest, 0]);
  }

  /** @returns {SkinnedPart[]} */
  build() {
    return super.build().map((part) => {
      shareNormals(part);
      const skin = this.skins.get(part.material);
      const count = part.positions.length / 3;
      if (!skin || skin.slots.length !== count) throw new Error(`SkinnedMeshBuilder: "${part.material}" has geometry without skin data`);
      return { ...part, skinIndices: Uint8Array.from(skin.indices), skinWeights: Uint8Array.from(skin.weights), slots: Uint8Array.from(skin.slots), regions: Uint8Array.from(skin.regions), charts: Uint16Array.from(skin.charts), turns: this.turns };
    });
  }
}

/** Pieces that meet edge to edge get common normals there, so that no seam shows, unless they meet at a sharp angle. */
function shareNormals({ positions, normals }) {
  const at = new Map();
  for (let v = 0; v < positions.length / 3; v++) {
    const key = `${Math.round(positions[v * 3] * 1e5)},${Math.round(positions[v * 3 + 1] * 1e5)},${Math.round(positions[v * 3 + 2] * 1e5)}`;
    const list = at.get(key);
    if (list) list.push(v);
    else at.set(key, [v]);
  }
  const before = normals.slice();
  for (const list of at.values()) {
    if (list.length < 2) continue;
    for (const v of list) {
      const sum = [0, 0, 0];
      for (const u of list) {
        const d = before[v * 3] * before[u * 3] + before[v * 3 + 1] * before[u * 3 + 1] + before[v * 3 + 2] * before[u * 3 + 2];
        if (d > 0.35) for (let e = 0; e < 3; e++) sum[e] += before[u * 3 + e];
      }
      const l = Math.hypot(...sum) || 1;
      for (let e = 0; e < 3; e++) normals[v * 3 + e] = sum[e] / l;
    }
  }
}

const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
function areaNormal(a, b, c) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/** Drop vertices no triangle uses. */
function compact(g) {
  const map = new Map();
  const order = [];
  const indices = g.indices.map((v) => {
    if (!map.has(v)) {
      map.set(v, order.length);
      order.push(v);
    }
    return map.get(v);
  });
  const pick = (array, size) => order.flatMap((v) => array.slice(v * size, v * size + size));
  return {
    positions: pick(g.positions, 3),
    normals: pick(g.normals, 3),
    uvs: pick(g.uvs, 2),
    tints: pick(g.tints, 4),
    slots: order.map((v) => g.slots[v]),
    influences: order.map((v) => g.influences[v]),
    indices,
  };
}

/**
 * Multiply a palette into the tints.
 * @param {SkinnedPart[]} parts
 * @param {number[]} palette SLOT_COUNT colours 0xRRGGBB
 */
export function paint(parts, palette) {
  return parts.map((part) => {
    const tints = part.tints.slice();
    part.slots.forEach((slot, v) => {
      const c = palette[slot] ?? 0xffffff;
      tints[v * 4] = (tints[v * 4] * ((c >> 16) & 255)) / 255;
      tints[v * 4 + 1] = (tints[v * 4 + 1] * ((c >> 8) & 255)) / 255;
      tints[v * 4 + 2] = (tints[v * 4 + 2] * (c & 255)) / 255;
    });
    return { ...part, tints };
  });
}

/**
 * Linear blend skinning: what the vertex shader does, for tests, plots and picking.
 * @param {SkinnedPart[]} parts bind-pose parts
 * @param {ArrayLike<number>} matrices joint matrices, row-major 3x4, 12 numbers per joint
 * @param {number} [at] index of the first number
 * @returns {SkinnedPart[]} same parts with posed positions and normals
 */
export function skinParts(parts, matrices, at = 0) {
  return parts.map((part) => {
    const { positions, normals, skinIndices, skinWeights } = part;
    const outP = new Float32Array(positions.length);
    const outN = new Float32Array(normals.length);
    const m = new Float64Array(12);
    for (let v = 0; v < positions.length / 3; v++) {
      m.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = skinWeights[v * 4 + k] / 255;
        if (w === 0) continue;
        const j = at + skinIndices[v * 4 + k] * 12;
        for (let e = 0; e < 12; e++) m[e] += matrices[j + e] * w;
      }
      const o = v * 3;
      const [x, y, z] = [positions[o], positions[o + 1], positions[o + 2]];
      const [nx, ny, nz] = [normals[o], normals[o + 1], normals[o + 2]];
      let l = 0;
      for (let r = 0; r < 3; r++) {
        outP[o + r] = m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3];
        outN[o + r] = m[r * 4] * nx + m[r * 4 + 1] * ny + m[r * 4 + 2] * nz;
        l += outN[o + r] * outN[o + r];
      }
      l = Math.sqrt(l) || 1;
      for (let r = 0; r < 3; r++) outN[o + r] /= l;
    }
    return { ...part, positions: outP, normals: outN };
  });
}
