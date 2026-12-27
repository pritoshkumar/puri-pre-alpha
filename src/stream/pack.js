// Turns MeshParts into the buffers the GPU reads. All materials that are drawn the same way share one buffer: the material
// becomes a texture layer per vertex, so a whole quarter of houses is a single draw call.
//
// Vertex, 32 bytes:   0 position  3 x float32, relative to the origin of the piece
//                    12 normal    3 x int16 normalised
//                    18 layer     uint8 normalised (layer = round(255 * value))
//                    19 slot      in figures: which colour of the wearer the vertex takes; elsewhere 255 where the colour of
//                                 a copy does not count
//                    20 uv        2 x float32, metres
//                    28 tint      4 x uint8 normalised: sRGB colour, ambient visibility
// Figures that are posed by a skeleton have 8 more bytes per vertex in a second buffer: four joints, four weights.

import { MATERIAL_KEYS, PILOT_KEYS } from '../shared/material_keys.js';

export const STRIDE = 32;
export const SKIN_STRIDE = 8;

/** Metres that the sea may differ from its mean level (coast/surf.js). */
const WAVES = 1.2;

/** What lies at the level of the ground and faces up throws no shadow that anybody could see. Metres above zero level. */
const LEVEL = 0.035;

/** Order of drawing. cutout: alpha-tested or two-sided. line: wires, see MeshBuilder.cable(). */
export const PASSES = Object.freeze(['opaque', 'cutout', 'sign', 'water', 'line']);
/** What throws no shadow at all. */
const LIGHT = new Set(['water', 'line']);

/** Layer index and pass of every material key, in the fixed order of material_keys.js; those of the pilot come last. */
export const LAYERS = new Map(
  Object.entries({ ...MATERIAL_KEYS, ...PILOT_KEYS }).map(([key, def], layer) => {
    const pass = key.startsWith('water_') ? 'water' : def.line ? 'line' : def.atlas ? 'sign' : def.alphaTest || def.doubleSided ? 'cutout' : 'opaque';
    return [key, Object.freeze({ key, layer, pass })];
  }),
);

/**
 * @typedef {object} Cells the triangles of a wide piece in the order of cells on the ground, so that whoever draws can leave out those
 *   cells that are not needed. Neighbours in the list are neighbours on the ground.
 * @property {Uint32Array} ends where the indices of each cell end; those of the first one begin at 0
 * @property {Float32Array} boxes six numbers per cell: min and max, relative to the origin
 * @property {number} casting so many cells, the first ones, hold what throws a shadow; the same places come again with what does not
 *
 * @typedef {object} PackedPass
 * @property {ArrayBuffer} vertices
 * @property {Uint16Array | Uint32Array} indices first those of the triangles that throw shadows
 * @property {number} casts how many of them
 * @property {number} vertexCount
 * @property {ArrayBuffer} [skin] only in figures
 * @property {Cells | null} [cells] only in wide pieces with many triangles
 *
 * @typedef {object} Packed
 * @property {[number, number, number]} origin  world position of the local zero point
 * @property {[number, number, number, number, number, number] | null} bounds min and max, relative to the origin; null when
 *   there is nothing in it
 * @property {number[] | null} still the same around water that mirrors what stands beside it: tanks and ponds
 * @property {Partial<Record<'opaque' | 'cutout' | 'sign' | 'water' | 'line', PackedPass>>} passes
 */

/** Bring the triangles that can throw a shadow to the front. @returns {number} how many indices they have */
function castersFirst(indices, f32, i16, level) {
  const flat = (v) => f32[v * 8 + 1] <= level && i16[v * 16 + 7] > 29000;
  const lying = [];
  let n = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    if (flat(a) && flat(b) && flat(c)) lying.push(a, b, c);
    else {
      indices[n] = a;
      indices[n + 1] = b;
      indices[n + 2] = c;
      n += 3;
    }
  }
  indices.set(lying, n);
  return n;
}

/** So many cells along each side of a piece, a power of two; none smaller than this, in metres; not at all for so few triangles. */
const ACROSS = 8;
const LEAST_CELL = 10;
const WORTH_CUTTING = 2000;
/** Neighbours are joined until they hold so many triangles together: to look at a cell costs the page as much as many triangles. */
const SHARE = 400;
/** How far something may be drawn beside where its vertices are: waves on water, wires on their axis. Metres. */
const SPARE = Object.freeze({ water: WAVES, line: 0.1 });

/** Place of a cell on Hilbert's curve, which visits every cell and always goes on to a neighbour. */
const CURVE = Uint8Array.from({ length: ACROSS * ACROSS }, (_, i) => {
  let [x, y, d] = [i % ACROSS, Math.floor(i / ACROSS), 0];
  for (let s = ACROSS / 2; s > 0; s /= 2) {
    const [right, down] = [(x & s) > 0 ? 1 : 0, (y & s) > 0 ? 1 : 0];
    d += s * s * ((3 * right) ^ down);
    if (!down) [x, y] = right ? [ACROSS - 1 - y, ACROSS - 1 - x] : [y, x];
  }
  return d;
});

/** Sort the triangles by cells, those that throw a shadow and the others each for themselves. @returns {Cells | null} */
function cut(indices, casts, f32, vertexCount, spare) {
  if (indices.length < WORTH_CUTTING * 3) return null;
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let v = 0; v < vertexCount; v++) {
    const [x, z] = [f32[v * 8], f32[v * 8 + 2]];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const side = Math.max(LEAST_CELL, Math.max(x1 - x0, z1 - z0) / ACROSS);
  if (Math.max(x1 - x0, z1 - z0) < 2 * side) return null;
  const inCell = (v) => Math.min(ACROSS - 1, Math.floor(v / side));
  const CELLS = CURVE.length;
  const cellOf = new Uint8Array(indices.length / 3);
  const sizes = new Uint32Array(2 * CELLS);
  for (let i = 0, t = 0; i < indices.length; i += 3, t++) {
    const [a, b, c] = [indices[i] * 8, indices[i + 1] * 8, indices[i + 2] * 8];
    const cell = CURVE[inCell((f32[a + 2] + f32[b + 2] + f32[c + 2]) / 3 - z0) * ACROSS + inCell((f32[a] + f32[b] + f32[c]) / 3 - x0)] + (i < casts ? 0 : CELLS);
    cellOf[t] = cell;
    sizes[cell] += 3;
  }
  const next = new Uint32Array(2 * CELLS); // where the next triangle of each cell goes
  const place = new Uint8Array(2 * CELLS); // which of the joined cells it belongs to
  const sums = []; // index after the last one of each joined cell
  let casting = 0;
  let sum = 0;
  let held = SHARE * 3;
  for (let c = 0; c < 2 * CELLS; c++) {
    if (c === CELLS) {
      casting = sums.length;
      held = SHARE * 3;
    }
    if (!sizes[c]) continue;
    if (held >= SHARE * 3) {
      sums.push(0);
      held = 0;
    }
    next[c] = sum;
    place[c] = sums.length - 1;
    sum += sizes[c];
    held += sizes[c];
    sums[sums.length - 1] = sum;
  }
  const ends = Uint32Array.from(sums);
  const boxes = new Float32Array(6 * ends.length).map((_, i) => (i % 6 < 3 ? Infinity : -Infinity));
  const before = indices.slice();
  for (let i = 0, t = 0; i < before.length; i += 3, t++) {
    const at = next[cellOf[t]];
    next[cellOf[t]] += 3;
    const box = place[cellOf[t]] * 6;
    for (let k = 0; k < 3; k++) {
      const v = before[i + k];
      indices[at + k] = v;
      for (let axis = 0; axis < 3; axis++) {
        const p = f32[v * 8 + axis];
        if (p - spare < boxes[box + axis]) boxes[box + axis] = p - spare;
        if (p + spare > boxes[box + 3 + axis]) boxes[box + 3 + axis] = p + spare;
      }
    }
  }
  return { ends, boxes, casting };
}

/** Min and max of all positions, relative to the origin; null when there are none. @param {Array<{positions: ArrayLike<number>}>} parts */
function extent(parts, origin) {
  if (!parts.some((p) => p.positions.length)) return null;
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { positions } of parts) {
    for (let i = 0; i < positions.length; i++) {
      const v = positions[i] - origin[i % 3];
      if (v < box[i % 3]) box[i % 3] = v;
      if (v > box[3 + (i % 3)]) box[3 + (i % 3)] = v;
    }
  }
  return box;
}

/**
 * @param {import('../shared/mesh_builder.js').MeshPart[]} parts a material may occur any number of times
 * @param {[number, number, number]} origin
 * @param {object} [o]
 * @param {boolean} [o.posed] the parts of a figure (src/people/skinned_mesh.js). They all go into one pass, so a figure is one
 *   draw call; it is the one that shows both sides, for loose cloth.
 * @param {string} [o.painted] the only material that takes the colour of a copy, such as the paint of a car
 * @returns {Packed}
 */
export function packParts(parts, origin, { posed = false, painted } = {}) {
  /** @type {Map<string, {vertices: number, indices: number, parts: any[]}>} */
  const groups = new Map();
  for (const part of parts) {
    const target = LAYERS.get(part.material);
    if (!target) throw new Error(`packParts: unknown material "${part.material}"`);
    if (part.indices.length === 0) continue;
    const pass = posed ? 'cutout' : target.pass;
    let g = groups.get(pass);
    if (!g) groups.set(pass, (g = { vertices: 0, indices: 0, parts: [] }));
    g.vertices += part.positions.length / 3;
    g.indices += part.indices.length;
    g.parts.push([part, target.layer]);
  }

  const [ox, oy, oz] = origin;
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const still = extent(parts.filter((p) => p.material === 'water_tank'), origin);
  const passes = {};
  for (const [pass, g] of groups) {
    const vertices = new ArrayBuffer(g.vertices * STRIDE);
    const f32 = new Float32Array(vertices);
    const i16 = new Int16Array(vertices);
    const u8 = new Uint8Array(vertices);
    const indices = g.vertices <= 65535 ? new Uint16Array(g.indices) : new Uint32Array(g.indices);
    const skin = posed ? new Uint8Array(g.vertices * SKIN_STRIDE) : null;
    let v = 0;
    let n = 0;
    for (const [{ positions, normals, uvs, tints, indices: from, slots, skinIndices, skinWeights }, layer] of g.parts) {
      const base = v;
      const keeps = painted !== undefined && layer !== LAYERS.get(painted).layer;
      if (skin) for (let i = 0; i < slots.length; i++) {
        u8[(base + i) * STRIDE + 19] = slots[i];
        for (let k = 0; k < 4; k++) {
          skin[(base + i) * SKIN_STRIDE + k] = skinIndices[i * 4 + k];
          skin[(base + i) * SKIN_STRIDE + 4 + k] = skinWeights[i * 4 + k];
        }
      }
      const count = positions.length / 3;
      for (let i = 0; i < count; i++, v++) {
        const f = v * 8;
        const x = positions[i * 3] - ox;
        const y = positions[i * 3 + 1] - oy;
        const z = positions[i * 3 + 2] - oz;
        f32[f] = x;
        f32[f + 1] = y;
        f32[f + 2] = z;
        if (x < bounds[0]) bounds[0] = x;
        if (y < bounds[1]) bounds[1] = y;
        if (z < bounds[2]) bounds[2] = z;
        if (x > bounds[3]) bounds[3] = x;
        if (y > bounds[4]) bounds[4] = y;
        if (z > bounds[5]) bounds[5] = z;
        const s = v * 16 + 6;
        i16[s] = Math.round(normals[i * 3] * 32767);
        i16[s + 1] = Math.round(normals[i * 3 + 1] * 32767);
        i16[s + 2] = Math.round(normals[i * 3 + 2] * 32767);
        u8[v * STRIDE + 18] = layer;
        if (keeps) u8[v * STRIDE + 19] = 255;
        f32[f + 5] = uvs[i * 2];
        f32[f + 6] = uvs[i * 2 + 1];
        const t = v * STRIDE + 28;
        u8[t] = tints[i * 4];
        u8[t + 1] = tints[i * 4 + 1];
        u8[t + 2] = tints[i * 4 + 2];
        u8[t + 3] = tints[i * 4 + 3];
      }
      for (let i = 0; i < from.length; i++) indices[n++] = base + from[i];
    }
    const casts = LIGHT.has(pass) ? 0 : posed ? n : castersFirst(indices, f32, i16, LEVEL - oy);
    passes[pass] = { vertices, indices, casts, vertexCount: g.vertices, cells: posed ? null : cut(indices, casts, f32, g.vertices, SPARE[pass] ?? 0.01) };
    if (skin) passes[pass].skin = skin.buffer;
  }
  if (passes.water) {
    // Waves rise above and fall below the level that the vertices are at.
    bounds[1] -= WAVES;
    bounds[4] += WAVES;
  }
  return { origin: [ox, oy, oz], bounds: groups.size ? bounds : null, still, passes };
}

/** Buffers to hand over instead of copying when posting a Packed to another thread. */
export const transferables = (packed) => Object.values(packed.passes).flatMap((p) => [p.vertices, p.indices.buffer, ...(p.skin ? [p.skin] : []), ...(p.cells ? [p.cells.ends.buffer, p.cells.boxes.buffer] : [])]);

export const byteSize = (packed) => Object.values(packed.passes).reduce((sum, p) => sum + p.vertices.byteLength + p.indices.byteLength + (p.skin?.byteLength ?? 0), 0);
