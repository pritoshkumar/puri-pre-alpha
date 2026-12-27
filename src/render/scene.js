// What there is to draw, with its GPU buffers: pieces of the town, things that occur many times, things that move.
// Positions stay in double precision here; the GPU only gets differences from the eye or from a nearby anchor.

import { INSTANCE_STRIDE, Mesh } from './gl.js';
import { boxVisible } from './math.js';
import { WORLD } from '../shared/world_config.js';

/** From so many triangles on it is worth finding out which copies of a list are needed, and a second call saves its own cost. */
const HEAVY = 5000;
const SPLIT = 2500;
const ROW = INSTANCE_STRIDE / 4;

/** Many copies of one packed model, drawn in one call per pass, or in two when many of them between are not needed. */
export class Copies {
  /** @param {WebGL2RenderingContext} gl @param {import('../stream/pack.js').Packed} packed */
  constructor(gl, packed, { sway = 0 } = {}) {
    this.gl = gl;
    this.sway = sway;
    this.buffer = gl.createBuffer();
    this.meshes = Object.entries(packed.passes).map(([pass, p]) => /** @type {[string, Mesh]} */ ([pass, new Mesh(gl, p, this.buffer)]));
    /** The same by the name of the pass. @type {Record<string, Mesh | undefined>} */
    this.passes = Object.fromEntries(this.meshes);
    this.triangles = this.meshes.reduce((sum, [, m]) => sum + m.count / 3, 0);
    /** Which programs draw it: posed figures take their joints from a texture, see people.js. */
    this.how = this.meshes.some(([, m]) => m.skin) ? 'Posed' : 'Repeated';
    /** Distances where it fades in and out: x to y, z to w. The default is always. */
    this.range = [-2, -1, 1e8, 2e8];
    /** World position that the translations are relative to. */
    this.anchor = [0, 0, 0];
    this.count = 0;
    /** How far its shadow can fall, in metres; palms and lamp posts are the longest. */
    this.reach = 25;
    /** Distance from the anchor to the nearest and the farthest copy. */
    this.near = Infinity;
    this.far = 0;
    const b = packed.bounds ?? [0, 0, 0, 0, 0, 0];
    /** How far it reaches around its origin, and how high. Figures stretch their arms, and sit beside their origin in a vehicle. */
    this.radius = Math.hypot(Math.max(-b[0], b[3]), Math.max(-b[1], b[4]), Math.max(-b[2], b[5])) + (this.how === 'Posed' ? 1.5 : 0);
    this.height = Math.max(0.05, b[4]);
    /** Largest scale of a copy. */
    this.scale = 1;
    /** Are the copies in the order of the directions in which they stand? Then those that a pass needs lie together. */
    this.sorted = false;
    /** What see() found last: first copy and number of copies, up to twice. */
    this.runs = [0, 0];
    this.#resize(16);
  }

  #resize(capacity) {
    const bytes = new ArrayBuffer(capacity * INSTANCE_STRIDE);
    if (this.bytes) new Uint8Array(bytes).set(new Uint8Array(this.bytes, 0, this.count * INSTANCE_STRIDE));
    this.bytes = bytes;
    this.capacity = capacity;
    this.f32 = new Float32Array(bytes);
    this.u8 = new Uint8Array(bytes);
  }

  clear(anchor) {
    this.count = 0;
    this.near = Infinity;
    this.far = 0;
    this.scale = 1;
    this.sorted = false;
    this.anchor = [...anchor];
  }

  /**
   * @param {ArrayLike<number>} m 3 x 4 matrix, row by row; the translation relative to the anchor
   * @param {number} tint 0xRRGGBB
   * @param {number} [phase] 0..255, sets copies apart that move in the wind
   */
  push(m, tint = 0xffffff, phase = 0) {
    if (m[5] > this.scale) this.scale = m[5]; // things are scaled evenly and stand upright
    if (this.count === this.capacity) this.#resize(this.capacity * 2);
    const at = this.count++ * INSTANCE_STRIDE;
    const d = Math.sqrt(m[3] * m[3] + m[11] * m[11]); // Math.hypot takes sixteen times as long
    if (d < this.near) this.near = d;
    if (d > this.far) this.far = d;
    this.f32.set(m, at / 4);
    this.#colour(at + 48, tint, phase);
  }

  #colour(at, tint, phase) {
    const { u8 } = this;
    u8[at] = tint >> 16;
    u8[at + 1] = tint >> 8;
    u8[at + 2] = tint;
    u8[at + 3] = phase;
  }

  /** The same for something that stands upright and still. @param {Float64Array} a @param {number} i where it begins in a, see Group */
  stand(a, i) {
    if (this.count === this.capacity) this.#resize(this.capacity * 2);
    const { f32, anchor } = this;
    const at = this.count++ * INSTANCE_STRIDE;
    const row = at / 4;
    const [x, z] = [a[i] - anchor[0], a[i + 2] - anchor[2]];
    const d = Math.sqrt(x * x + z * z);
    if (d < this.near) this.near = d;
    if (d > this.far) this.far = d;
    if (a[i + 5] > this.scale) this.scale = a[i + 5];
    f32[row] = f32[row + 10] = a[i + 3];
    f32[row + 2] = a[i + 4];
    f32[row + 8] = -a[i + 4];
    f32[row + 3] = x;
    f32[row + 5] = a[i + 5];
    f32[row + 7] = a[i + 1] - anchor[1];
    f32[row + 11] = z;
    f32[row + 1] = f32[row + 4] = f32[row + 6] = f32[row + 9] = 0;
    this.#colour(at + 48, a[i + 6], a[i + 7]);
  }

  /** Put a long list into the order of the directions seen from the anchor. Before upload(). */
  sort() {
    const { count, f32 } = this;
    if (count < 4 || count * this.triangles < HEAVY) return;
    const angle = Float64Array.from({ length: count }, (_, i) => Math.atan2(f32[i * ROW + 3], f32[i * ROW + 11]));
    const order = Uint32Array.from(angle.keys()).sort((a, b) => angle[a] - angle[b]);
    const rows = new Uint32Array(this.bytes);
    const before = rows.slice(0, count * ROW);
    for (let i = 0; i < count; i++) for (let k = 0; k < ROW; k++) rows[i * ROW + k] = before[order[i] * ROW + k];
    this.sorted = true;
  }

  /**
   * Which copies are inside the planes, or can throw a shadow into them? Sets `runs`.
   * @param {number[]} eye @param {Float64Array} planes relative to the eye
   * @param {[number, number] | null} slope how far a shadow falls along x and z, per metre of height; null: no shadows
   * @returns {boolean} is there any?
   */
  see(eye, planes, slope) {
    const { f32, anchor, count, range, sorted, runs } = this;
    const radius = this.radius * this.scale;
    const ox = anchor[0] - eye[0];
    const oy = anchor[1] - eye[1];
    const oz = anchor[2] - eye[2];
    const ground = LOWEST - eye[1];
    const nearest = Math.max(0, range[0]) ** 2;
    const farthest = range[3] ** 2;
    let first = -1;
    let last = -1;
    let gap = 0; // the longest row of copies that are not needed between two that are
    let after = 0;
    for (let i = 0, at = 0; i < count; i++, at += ROW) {
      const x = f32[at + 3] + ox;
      const y = f32[at + 7] + oy;
      const z = f32[at + 11] + oz;
      const square = x * x + y * y + z * z;
      let outside = square < nearest || square > farthest;
      const drop = slope ? y + radius - ground : 0;
      for (let p = 0; p < planes.length && !outside; p += 4) {
        const a = planes[p];
        const b = planes[p + 1];
        const c = planes[p + 2];
        const falls = slope ? drop * (a * slope[0] - b + c * slope[1]) : 0;
        outside = a * x + b * y + c * z + planes[p + 3] + Math.max(0, falls) < -radius;
      }
      if (outside) continue;
      if (!sorted) {
        runs.length = 2;
        runs[0] = 0;
        runs[1] = count;
        return true;
      }
      if (first < 0) first = i;
      else if (i - last - 1 > gap) {
        gap = i - last - 1;
        after = i;
      }
      last = i;
    }
    if (first < 0) return false;
    const two = gap * this.triangles > SPLIT;
    runs.length = two ? 4 : 2;
    runs[0] = first;
    runs[1] = (two ? after - gap : last + 1) - first;
    if (two) {
      runs[2] = after;
      runs[3] = last + 1 - after;
    }
    return true;
  }

  /** Send the copies to the GPU, after the last push(). */
  upload() {
    if (!this.count) return;
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(this.bytes, 0, this.count * INSTANCE_STRIDE), gl.DYNAMIC_DRAW);
  }

  dispose() {
    for (const [, mesh] of this.meshes) mesh.dispose();
    this.gl.deleteBuffer(this.buffer);
  }
}

/** Lowest ground that a shadow can fall on: the foot of the beach. */
const LOWEST = WORLD.seaLevel - 2.5;

/** Shares of the distance at which a level of detail ends, and the least, by which the eye may move before its list is made anew. */
const SLACK = 0.05;
const LEAST_SLACK = 2.5;
/** Metres by which a list may come later than that, because only so much is done in one frame. */
const LATE = 4;
/** Copies that are looked at in one frame, more only when something would be missing in the picture. */
const WORK = 1500;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * What a pass looks for.
 * @typedef {object} Sight
 * @property {Float64Array} planes around what is seen, relative to the eye
 * @property {number} [to] metres from the eye beyond which nothing matters
 * @property {Float64Array} [light] for shadows: planes around what the shadow map holds, relative to the eye
 * @property {[number, number]} [slope] for shadows: how far one falls along x and z, per metre of height
 */

/** Can the shadow of the box fall on something that is seen? Relative to the eye. @param {Sight} sight */
function shades({ planes, light, slope }, ground, x0, y0, z0, x1, y1, z1) {
  if (!boxVisible(light, x0, y0, z0, x1, y1, z1)) return false;
  const [sx, sz] = slope;
  const height = y1 - ground;
  return boxVisible(planes, x0 + Math.min(0, sx * height), Math.min(ground, y0), z0 + Math.min(0, sz * height), x1 + Math.max(0, sx * height), y1, z1 + Math.max(0, sz * height));
}

/** Triangles that are drawn although nobody needs them, rather than beginning a new call after them. */
const BRIDGE = 700;
/** First index and number of indices, again and again; the answer of runsOf(). */
export const RUNS = new Uint32Array(2 * 128);

/** The planes of the pass for which boxes are tested, moved into the frame of the piece: a, b, c, d, metres outwards per metre of height. */
const SIDES = new Float64Array(5 * 16);
/** For each plane, which numbers of a box make up its corner farthest inside. */
const CORNER = new Uint8Array(3 * 16);

/** @returns {number} how many planes there are now */
function side(n, planes, i, x, y, z, slope) {
  const a = planes[i];
  const b = planes[i + 1];
  const c = planes[i + 2];
  SIDES[5 * n] = a;
  SIDES[5 * n + 1] = b;
  SIDES[5 * n + 2] = c;
  SIDES[5 * n + 3] = planes[i + 3] + a * x + b * y + c * z;
  SIDES[5 * n + 4] = slope ? Math.max(0, a * slope[0]) + Math.max(0, c * slope[1]) : 0;
  CORNER[3 * n] = a > 0 ? 3 : 0;
  CORNER[3 * n + 1] = b > 0 ? 4 : 1;
  CORNER[3 * n + 2] = c > 0 ? 5 : 2;
  return n + 1;
}

/**
 * Which triangles of a mesh of a piece are needed? All cells of a mesh are asked at a time, with the planes prepared once: there
 * are more than twenty thousand cells in a view. @param {import('./gl.js').Mesh} mesh @param {Sight} sight
 * @returns {number} how many runs of indices RUNS now holds
 */
export function runsOf(mesh, { origin }, eye, { planes, light, slope, to = Infinity }) {
  const whole = light ? mesh.casts : mesh.count;
  if (!mesh.cells) {
    RUNS[0] = 0;
    RUNS[1] = whole;
    return whole ? 1 : 0;
  }
  const { ends, boxes, casting } = mesh.cells;
  const x = origin[0] - eye[0];
  const y = origin[1] - eye[1];
  const z = origin[2] - eye[2];
  let sides = 0;
  if (light) for (let i = 0; i < light.length; i += 4) sides = side(sides, light, i, x, y, z, null);
  const falling = light ? sides : 99; // from this plane on it is about the shadow, not about the thing
  for (let i = 0; i < planes.length; i += 4) sides = side(sides, planes, i, x, y, z, slope);
  const ground = LOWEST - origin[1];
  const reach = to * to;
  let n = 0;
  let end = -1; // of the last run
  for (let k = 0, most = light ? casting : ends.length; k < most; k++) {
    const box = k * 6;
    let outside = false;
    for (let p = 0; p < sides && !outside; p++) {
      const s = 5 * p;
      const c = 3 * p;
      let low = boxes[box + CORNER[c + 1]];
      let more = 0;
      if (p >= falling) {
        if (CORNER[c + 1] === 1 && ground < low) low = ground;
        more = SIDES[s + 4] * (boxes[box + 4] - ground);
      }
      outside = SIDES[s] * boxes[box + CORNER[c]] + SIDES[s + 1] * low + SIDES[s + 2] * boxes[box + CORNER[c + 2]] + SIDES[s + 3] + more < 0;
    }
    if (outside) continue;
    if (reach < Infinity) {
      const dx = Math.max(x + boxes[box], 0, -x - boxes[box + 3]);
      const dy = Math.max(y + boxes[box + 1], 0, -y - boxes[box + 4]);
      const dz = Math.max(z + boxes[box + 2], 0, -z - boxes[box + 5]);
      if (dx * dx + dy * dy + dz * dz >= reach) continue;
    }
    const from = k ? ends[k - 1] : 0;
    if (end < 0 || from - end > BRIDGE * 3) RUNS[2 * n++] = from;
    end = ends[k];
    RUNS[2 * n - 1] = end - RUNS[2 * n - 2];
  }
  return n;
}

/** Something that stands around in many places, such as a lamp or a palm, in up to three levels of detail. */
class Kind {
  constructor(gl, name, lods, options) {
    this.name = name;
    this.levels = lods.map((packed) => new Copies(gl, packed, options));
    const b = lods[0].bounds ?? [0, 0, 0, 0, 0, 0];
    this.radius = Math.hypot(Math.max(-b[0], b[3]), Math.max(-b[1], b[4]), Math.max(-b[2], b[5]));
    // Larger things keep their detail for longer.
    const r = this.radius;
    const ends = [clamp(r * 11, 14, 75), clamp(r * 45, 50, 260), clamp(r * 200, 140, 1500)].slice(3 - lods.length);
    this.levels.forEach((level, k) => {
      const [before, end] = [ends[k - 1], ends[k]];
      level.range = [k ? before * 0.85 : -2, k ? before : -1, end * 0.85, end];
      level.anchor = [NaN, 0, 0];
      level.made = -1;
    });
    /** Grows whenever other copies are there than before. */
    this.version = 0;
  }
}

/** Numbers per copy in a group: place, cosine and sine of the yaw times the scale, scale, colour, phase in the wind. */
const NUMBERS = 8;

/** All copies of one kind in one piece of the town. */
class Group {
  constructor(piece, instances) {
    this.piece = piece;
    this.data = new Float64Array(instances.length * NUMBERS);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    instances.forEach(({ x, y, z, yaw, scale = 1, tint = 0xffffff }, i) => {
      const phase = Math.abs(Math.round(x * 7 + z * 13)) & 255;
      this.data.set([x, y, z, Math.cos(yaw) * scale, Math.sin(yaw) * scale, scale, tint, phase], i * NUMBERS);
      [x, y, z].forEach((v, k) => {
        low[k] = Math.min(low[k], v);
        high[k] = Math.max(high[k], v);
      });
    });
    this.middle = low.map((v, k) => (v + high[k]) / 2);
    this.radius = Math.hypot(...low.map((v, k) => high[k] - v)) / 2;
  }
}

export class Scene {
  /** @param {WebGL2RenderingContext} gl */
  constructor(gl) {
    this.gl = gl;
    /** @type {Map<string, any>} */
    this.pieces = new Map();
    /** @type {Map<string, Kind>} */
    this.kinds = new Map();
    /** Copies that are filled anew for every frame: vehicles, people. @type {Set<Copies>} */
    this.movers = new Set();
    /** What stands around, by name of the kind and by piece. @type {Map<string, Map<string, Group>>} */
    this.groups = new Map();
    /** Every level of detail of every kind. @type {Array<{kind: Kind, level: Copies}>} */
    this.lists = [];
    /** All lists have to be made anew at once. */
    this.dirty = true;
    /** Whose turn it is when not all lists can be made in one frame. */
    this.turn = 0;
    this.bytes = 0;
    /**
     * What every pass asks of every list and every piece. Five passes ask, and the numbers lie scattered over the memory, so
     * update() puts them side by side once per frame. Of lists: from and to which distance there are copies, how far a shadow of
     * theirs falls, root of the height. Of pieces: the box around it, relative to the eye.
     * @type {{lists: Copies[], numbers: Float64Array, pieces: any[], boxes: Float64Array}}
     */
    this.asked = { lists: [], numbers: new Float64Array(0), pieces: [], boxes: new Float64Array(0) };
  }

  /** Names of things that something refers to but nobody defined. */
  get unknown() {
    return new Set([...this.groups].filter(([name, groups]) => groups.size && !this.kinds.has(name)).map(([name]) => name));
  }

  /** @param {string} id @param {{packed: import('../stream/pack.js').Packed, low?: boolean, instances?: any[]}} content */
  add(id, { packed, low = false, instances = [] }) {
    if (this.pieces.has(id)) this.remove(id);
    const { gl } = this;
    const meshes = {};
    let bytes = 0;
    for (const [pass, p] of Object.entries(packed.passes)) {
      meshes[pass] = new Mesh(gl, p);
      bytes += meshes[pass].bytes;
    }
    this.bytes += bytes;
    const casts = Object.values(meshes).some((m) => m.casts > 0);
    const piece = { id, origin: packed.origin, bounds: packed.bounds, still: packed.still, low, casts, meshes, instances, kinds: [], bytes, level: 0, distance: 0 };
    this.pieces.set(id, piece);
    const sorted = new Map();
    for (const i of instances) if (!sorted.get(i.proto)?.push(i)) sorted.set(i.proto, [i]);
    for (const [name, its] of sorted) {
      if (!this.groups.has(name)) this.groups.set(name, new Map());
      this.groups.get(name).set(id, new Group(piece, its));
      piece.kinds.push(name);
    }
  }

  /** Other copies are there now than before. */
  #changed({ kinds }) {
    for (const name of kinds) {
      const kind = this.kinds.get(name);
      if (kind) kind.version++;
    }
  }

  remove(id) {
    const piece = this.pieces.get(id);
    if (!piece) return;
    for (const mesh of Object.values(piece.meshes)) mesh.dispose();
    this.bytes -= piece.bytes;
    this.pieces.delete(id);
    for (const name of piece.kinds) this.groups.get(name).delete(id);
    if (piece.level > 0) this.#changed(piece);
  }

  /** @param {string} name @param {import('../stream/pack.js').Packed[]} lods finest first @param {{sway?: number}} [options] */
  define(name, lods, options) {
    this.kinds.get(name)?.levels.forEach((level) => level.dispose());
    this.kinds.set(name, new Kind(this.gl, name, lods, options));
    this.lists = [...this.kinds.values()].flatMap((kind) => kind.levels.map((level) => ({ kind, level })));
  }

  /** @param {(id: string) => number} levelOf 1 there, 0..1 coming, -1..0 going, 0 hidden */
  setLevels(levelOf) {
    for (const piece of this.pieces.values()) {
      const level = levelOf(piece.id);
      const other = level > 0 !== piece.level > 0;
      piece.level = level;
      if (other) this.#changed(piece);
    }
  }

  /**
   * Decide which copies are needed at which level of detail around the eye. There are more than ten thousand of them, so only
   * as many are looked at in one frame as take no noticeable time; the lists hold a little more than is seen, so nobody notices
   * that some of them come a few frames later. The questions below are about what is there now, and about this eye.
   */
  update(eye) {
    const { lists, dirty: all } = this;
    this.dirty = false;
    let work = 0;
    let next = null;
    for (let n = 0; n < lists.length; n++) {
      const at = (this.turn + n) % lists.length;
      const { kind, level } = lists[at];
      const moved = Math.hypot(eye[0] - level.anchor[0], eye[2] - level.anchor[2]);
      const slack = Math.max(LEAST_SLACK, SLACK * level.range[3]);
      const needed = all || !(moved < slack + LATE); // also when there is none yet
      if (!needed && moved < slack && level.made === kind.version) continue;
      if (!needed && work >= WORK) {
        next ??= at;
        continue;
      }
      work += this.#fill(kind, level, slack + LATE + 1, eye);
    }
    this.turn = next ?? 0;
    this.#gather(eye);
  }

  #gather(eye) {
    const { asked, lists, movers, pieces } = this;
    if (asked.numbers.length < 4 * (lists.length + movers.size)) asked.numbers = new Float64Array(8 * (lists.length + movers.size));
    if (asked.boxes.length < 6 * pieces.size) asked.boxes = new Float64Array(12 * pieces.size);
    const { numbers, boxes } = asked;
    asked.lists.length = asked.pieces.length = 0;
    let at = 0;
    const list = (c) => {
      if (!c.count) return;
      const dx = eye[0] - c.anchor[0];
      const dz = eye[2] - c.anchor[2];
      const spare = Math.sqrt(dx * dx + dz * dz);
      numbers[at++] = Math.max(c.range[0], c.near - spare);
      numbers[at++] = Math.min(c.range[3], c.far + spare);
      numbers[at++] = c.reach;
      numbers[at++] = Math.sqrt(c.height * c.scale);
      asked.lists.push(c);
    };
    for (const { level } of lists) list(level);
    for (const c of movers) list(c);
    let box = 0;
    for (const p of pieces.values()) {
      if (!p.bounds || p.level === 0) continue;
      for (let k = 0; k < 6; k++) boxes[box++] = p.origin[k % 3] - eye[k % 3] + p.bounds[k];
      asked.pieces.push(p);
    }
  }

  /** @returns {number} how many copies were looked at */
  #fill(kind, level, margin, eye) {
    level.clear([Math.round(eye[0]), 0, Math.round(eye[2])]);
    level.made = kind.version;
    const from = Math.max(0, level.range[0] - margin);
    const to = level.range[3] + margin;
    let work = 0;
    for (const { piece, data, middle, radius } of this.groups.get(kind.name)?.values() ?? []) {
      if (piece.level <= 0) continue;
      const d = Math.hypot(middle[0] - eye[0], middle[1] - eye[1], middle[2] - eye[2]);
      if (d - radius > to || d + radius < from) continue;
      for (let i = 0; i < data.length; i += NUMBERS) {
        const [x, y, z] = [data[i] - eye[0], data[i + 1] - eye[1], data[i + 2] - eye[2]];
        const square = x * x + y * y + z * z;
        if (square >= from * from && square <= to * to) level.stand(data, i);
      }
      work += data.length / NUMBERS;
    }
    level.sort();
    level.upload();
    return work;
  }

  /** Pieces that may be seen through the planes, nearest first. @param {Float64Array} planes relative to the eye */
  visible(planes) {
    const { pieces, boxes: b } = this.asked;
    const out = [];
    for (let i = 0, k = 0; i < pieces.length; i++, k += 6) {
      if (!boxVisible(planes, b[k], b[k + 1], b[k + 2], b[k + 3], b[k + 4], b[k + 5])) continue;
      const x = Math.max(b[k], 0, -b[k + 3]);
      const y = Math.max(b[k + 1], 0, -b[k + 4]);
      const z = Math.max(b[k + 2], 0, -b[k + 5]);
      pieces[i].distance = Math.sqrt(x * x + y * y + z * z);
      out.push(pieces[i]);
    }
    return out.sort((p, q) => p.distance - q.distance);
  }

  /**
   * Pieces whose shadow can fall on something that is seen.
   * @param {Sight} sight its planes are those around the part of the view that the shadow map is for
   * @param {number[]} eye
   * @param {boolean} low also those that are too low for a shadow one could see from far away
   */
  casters(sight, eye, low) {
    const { pieces, boxes: b } = this.asked;
    const out = [];
    const ground = LOWEST - eye[1];
    for (let i = 0, k = 0; i < pieces.length; i++, k += 6) {
      const p = pieces[i];
      // What is on its way out does not cast: its successor is already there.
      if (p.level > 0 && p.casts && (low || !p.low) && shades(sight, ground, b[k], b[k + 1], b[k + 2], b[k + 3], b[k + 4], b[k + 5])) out.push(p);
    }
    return out;
  }

  /**
   * Things and figures of which at least one copy can be seen, or can throw a shadow into what is seen. Which copies these are is
   * in their `runs`, until somebody asks again.
   * @param {number[]} eye @param {Float64Array} planes relative to the eye
   * @param {object} [o]
   * @param {number} [o.from] @param {number} [o.to] metres from the eye
   * @param {number} [o.worth] a thing one metre high is left out from this distance on, others in proportion to the root of their height
   * @param {[number, number] | null} [o.slope] for shadows: how far they fall along x and z, per metre of height
   */
  copies(eye, planes, { from = 0, to = Infinity, worth = Infinity, slope = null } = {}) {
    const { lists, numbers } = this.asked;
    const out = [];
    for (let i = 0; i < lists.length; i++) {
      const k = 4 * i;
      const reach = slope ? numbers[k + 2] : 0;
      if (numbers[k] >= to + reach || numbers[k] >= worth * numbers[k + 3] || numbers[k + 1] < from - reach) continue;
      if (lists[i].see(eye, planes, slope)) out.push(lists[i]);
    }
    return out;
  }
}
