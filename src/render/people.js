// Puts living beings into the scene: the crowd, whoever rides on a vehicle, animals. Figures are drawn as copies like everything
// that moves, but each copy is posed by its own skeleton: the joint matrices and the colours of all figures in the picture go
// to the graphics card in one texture per frame, one line per figure (layout: POSE_WIDTH in shaders.js).
//
//   people.define(character, lods)      a packed character has arrived from a worker
//   every frame:  people.begin(view); people.crowd(crowd); people.crowd(herd, 1); people.place(...) for others; people.end();

import { weaveOf } from './cloth.js';
import { UNITS, createTexture } from './gl.js';
import { Copies } from './scene.js';
import { POSE_COLOURS, POSE_JOINTS, POSE_WIDTH } from './shaders.js';

/** Numbers per pose: a row-major 3 x 4 matrix per joint. */
const POSE = POSE_JOINTS * 12;
const LINE = POSE_WIDTH * 4;

/** Metres at which a coarser figure takes over from a finer one; as many of them as there are finer ones. */
const ENDS = [9, 34, 95];
/** Shares of a distance over which two figures replace each other. */
const EASE = 0.85;
/** Metres around the eye within which people are drawn wherever it looks: their shadows can reach into the picture. */
const CLOSE = 6;
/**
 * From so many metres on, somebody takes the nearest row of the clip and not a mixture of two, which is twelve times quicker. There
 * are about thirty rows for a second of walking: here the foot that swings gets on by three pixels at a time. Gestures have fewer
 * rows than walks, and somebody who stands and points would jerk: they are mixed at every distance.
 */
const PLAIN = 25;
/** Rows in a second that are enough for that. */
const DENSE = 25;

/** Which rows of a table stand close enough to each other. @param {object} library clips of src/people or src/animals @returns {Uint8Array} */
function denseRows(library) {
  const dense = new Uint8Array(library.rowCount);
  for (const c of library.clips?.values() ?? library.jobs.map((job) => job.clip)) {
    if (c.stride > 0 || c.frames === 0 || c.frames >= DENSE * c.duration) dense.fill(1, c.first, c.first + c.frames + 1);
  }
  return dense;
}

/** How the levels of detail of a figure share the distances: comes from x to y, goes from z to w. @param {number} levels */
export const rangesOf = (levels) => Array.from({ length: levels }, (_, k) => {
  const last = k === levels - 1;
  return [k ? ENDS[k - 1] * EASE : -2, k ? ENDS[k - 1] : -1, last ? 1e8 : ENDS[k] * EASE, last ? 2e8 : ENDS[k]];
});

/**
 * Two poses mixed, each of them between two rows of the clip table.
 * @param {Float32Array} table @param {number} rowA with a fraction @param {number} rowB @param {number} mix share of rowB
 * @param {Float32Array} out @param {number} at
 */
export function blendPoses(table, rowA, rowB, mix, out, at) {
  const a = Math.floor(rowA);
  const s = rowA - a;
  const a0 = a * POSE;
  if (mix < 0.002) {
    if (s < 0.002) {
      for (let k = 0; k < POSE; k++) out[at + k] = table[a0 + k];
      return;
    }
    const a1 = a0 + POSE;
    for (let k = 0; k < POSE; k++) out[at + k] = table[a0 + k] + (table[a1 + k] - table[a0 + k]) * s;
    return;
  }
  const b = Math.floor(rowB);
  const t = rowB - b;
  const b0 = b * POSE;
  // The last row of a clip has no successor, and then nothing of it is needed.
  const a1 = s > 0 ? a0 + POSE : a0;
  const b1 = t > 0 ? b0 + POSE : b0;
  const [w0, w1, w2, w3] = [(1 - s) * (1 - mix), s * (1 - mix), (1 - t) * mix, t * mix];
  for (let k = 0; k < POSE; k++) out[at + k] = table[a0 + k] * w0 + table[a1 + k] * w1 + table[b0 + k] * w2 + table[b1 + k] * w3;
}

export class People {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {import('./scene.js').Scene} scene
   * @param {{poses: WebGLTexture | null}} renderer
   * @param {Array<{CHARACTERS: readonly string[], paletteOf: (name: string, look: number) => ArrayLike<number>}>} casts people, from
   *   src/people/cast.js, then animals, from src/animals/index.js; paletteOf: colours 0xRRGGBB by slot
   */
  constructor(gl, scene, renderer, ...casts) {
    Object.assign(this, { gl, scene, renderer });
    /** Each cast numbers its figures from 0; here they stand one behind the other. table: the poses of all its clips, once they
     * have arrived; rows: views of single ones; dense: see denseRows().
     * @type {Array<{first: number, paletteOf: Function, table: Float32Array | null, rows: Float32Array[], dense?: Uint8Array}>} */
    this.casts = [];
    /** @type {string[]} */
    this.names = [];
    for (const { CHARACTERS, paletteOf } of casts) {
      this.casts.push({ first: this.names.length, paletteOf, table: null, rows: [] });
      this.names.push(...CHARACTERS);
    }
    /** Levels of detail by character. @type {Array<Copies[] | null>} */
    this.models = this.names.map(() => null);
    /** Colours of a person, linear, and what the cloth is like, as four numbers per slot. @type {Map<number, Float32Array>} */
    this.palettes = new Map();
    /** Figures in the picture, and lines there is room for. */
    this.lines = 0;
    this.room = 0;
    this.matrix = new Float64Array(12);
    this.anchor = [0, 0, 0];
    this.eye = [0, 0, 0];
    this.look = [0, 0, 1];
    this.#grow(128);
  }

  #grow(room) {
    const { gl } = this;
    if (this.texture) gl.deleteTexture(this.texture);
    const data = new Float32Array(room * LINE);
    if (this.data) data.set(this.data);
    this.data = data;
    this.room = room;
    this.texture = createTexture(gl, { format: gl.RGBA32F, width: POSE_WIDTH, height: room, min: gl.NEAREST, mag: gl.NEAREST });
    this.renderer.poses = this.texture;
  }

  /** @param {string} name @param {import('../stream/pack.js').Packed[]} lods finest first */
  define(name, lods) {
    const character = this.names.indexOf(name);
    if (character < 0) throw new Error(`There is no character "${name}"`);
    const ranges = rangesOf(lods.length);
    this.models[character] = lods.map((packed, k) => {
      const copies = new Copies(this.gl, packed);
      copies.range = ranges[k];
      copies.reach = CLOSE;
      this.scene.movers.add(copies);
      return copies;
    });
  }

  #palette(character, look) {
    const key = character * 65536 + look;
    let colours = this.palettes.get(key);
    if (!colours) {
      if (this.palettes.size > 4000) this.palettes.clear();
      colours = new Float32Array(POSE_COLOURS * 4);
      const { paletteOf } = this.casts.findLast((c) => c.first <= character);
      const palette = paletteOf(this.names[character], look);
      const weaves = weaveOf(this.names[character], look, palette);
      for (let slot = 0; slot < POSE_COLOURS; slot++) {
        for (let c = 0; c < 3; c++) colours[slot * 4 + c] = (((palette[slot] >> (16 - 8 * c)) & 255) / 255) ** 2.2;
        colours[slot * 4 + 3] = weaves[slot];
      }
      this.palettes.set(key, colours);
    }
    return colours;
  }

  /** @param {{eye: number[], yaw: number, fovY: number, aspect: number}} view */
  begin({ eye, yaw, fovY, aspect }) {
    this.eye = eye;
    this.anchor = [Math.round(eye[0]), 0, Math.round(eye[2])];
    // Looking up or down widens the strip of ground in the picture; a quarter more covers that for people near enough to matter.
    this.look = [-Math.sin(yaw), -Math.cos(yaw), Math.tan(fovY / 2) * aspect * 1.25];
    this.lines = 0;
    for (const levels of this.models) if (levels) for (const level of levels) level.clear(this.anchor);
  }

  /** One row of the clips of a cast. */
  #row(cast, row) {
    const { table, rows } = this.casts[cast];
    return (rows[row] ??= table.subarray(row * POSE, (row + 1) * POSE));
  }

  /** Could somebody here be in the picture, or the shadow? */
  sees(x, z) {
    const { eye, look } = this;
    const dx = x - eye[0];
    const dz = z - eye[2];
    const lx = look[0];
    const lz = look[1];
    const wide = look[2];
    const ahead = dx * lx + dz * lz;
    return ahead > -CLOSE && Math.abs(dx * lz - dz * lx) < CLOSE + Math.max(ahead, 0) * wide;
  }

  /**
   * One more figure in the picture.
   * @param {number} character @param {number} look seed of its colours
   * @param {ArrayLike<number>} m row-major 3 x 4 matrix, in the world
   * @param {number} [fade] 0..1, how much of it is there
   * @param {number} [open] 0..1, how much light from around reaches it: less in a shop than in the street
   * @returns {number} where its POSE numbers go in `this.data`, which may be another array than before the call; -1 when it
   *   cannot be drawn
   */
  place(character, look, m, fade = 1, open = 1) {
    const levels = this.models[character];
    if (!levels || fade <= 0) return -1;
    if (this.lines === this.room) this.#grow(this.room * 2);
    const line = this.lines++;
    const { matrix, anchor, eye } = this;
    for (let k = 0; k < 12; k++) matrix[k] = m[k];
    matrix[3] -= anchor[0];
    matrix[7] -= anchor[1];
    matrix[11] -= anchor[2];
    const d = Math.sqrt((m[3] - eye[0]) ** 2 + (m[7] - eye[1]) ** 2 + (m[11] - eye[2]) ** 2);
    const tag = ((line & 255) << 16) | ((line >> 8) << 8) | Math.round(Math.min(1, fade) * 255);
    for (const level of levels) if (d > level.range[0] && d < level.range[3]) level.push(matrix, tag, Math.round(open * 255));
    const at = line * LINE;
    this.data.set(this.#palette(character, look), at + POSE);
    return at;
  }

  /** Are all figures and movements of a cast there? */
  complete(cast) {
    const { first, table } = this.casts[cast];
    return Boolean(table) && this.models.slice(first, this.casts[cast + 1]?.first).every(Boolean);
  }

  /** @param {import('../people/crowd.js').Crowd | import('../animals/index.js').Herd} crowd @param {number} [cast] which one it is from */
  crowd(crowd, cast = 0) {
    const { placement } = this;
    const { first, table } = this.casts[cast];
    if (!table) return;
    const { eye } = this;
    const dense = (this.casts[cast].dense ??= denseRows(crowd.library));
    const { count, active, x, y, z, yaw, scale, fade, character, look, open } = crowd;
    const { rowA, rowB, mix } = crowd.actors ?? crowd;
    for (let i = 0; i < count; i++) {
      if (!active[i] || !this.sees(x[i], z[i])) continue;
      const c = Math.cos(yaw[i]) * scale[i];
      const s = Math.sin(yaw[i]) * scale[i];
      placement[0] = placement[10] = c;
      placement[2] = s;
      placement[8] = -s;
      placement[5] = scale[i];
      placement[3] = x[i];
      placement[7] = y[i];
      placement[11] = z[i];
      const at = this.place(first + character[i], look[i], placement, fade[i], open ? open[i] : 1);
      if (at < 0) continue;
      const far = (x[i] - eye[0]) ** 2 + (z[i] - eye[2]) ** 2 > PLAIN * PLAIN;
      const row = Math.round(rowA[i]);
      if (far && mix[i] < 0.002 && dense[row]) this.data.set(this.#row(cast, row), at);
      else blendPoses(table, rowA[i], rowB[i], mix[i], this.data, at);
    }
  }

  placement = new Float64Array(12);

  /** Send everything to the graphics card. */
  end() {
    const { gl } = this;
    if (!this.lines) return;
    gl.activeTexture(gl.TEXTURE0 + UNITS.u_poses);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POSE_WIDTH, this.lines, gl.RGBA, gl.FLOAT, this.data);
    for (const levels of this.models) if (levels) for (const level of levels) level.upload();
  }
}
