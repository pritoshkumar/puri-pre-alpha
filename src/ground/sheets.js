// Collects ground geometry per material and hands it to the MeshBuilder in one go.

import { MeshBuilder } from '../shared/mesh_builder.js';
import { triangulateRegion } from './regions.js';
import { TAG } from './partition.js';

/**
 * How a piece of ground is coloured and shaded.
 * @typedef {object} Finish
 * @property {number} r  tint, sRGB multiplier 0..1
 * @property {number} g
 * @property {number} b
 * @property {number[] | null} [nodes]  [t0, k0, d0, t1, k1, d1, ...] brightness k and dustiness d across a street, linear
 *   between the nodes. Dust yellows the tint and lowers the ambient visibility, which makes the shader settle more dust there.
 * @property {number[] | null} [across] [a, b, c]: t = a*x + b*z + c
 * @property {{nodes: number[], weight: (x: number, z: number, t: number) => number} | null} [instead] other nodes that count
 *   0..1 at some places
 * @property {((x: number, z: number, out: number[]) => void) | null} [field] tint factors [r, g, b] by place
 * @property {number} [camber]  sideways fall away from s = 0, as a slope; shading only
 * @property {number} [tiltX]   extra tilt of the normal: slabs that do not lie quite level
 * @property {number} [tiltZ]
 * @property {number[] | ((x: number, z: number) => number) | null} [rise] the piece lies higher by this much: a function, or a
 *   form [a, b, c] for slabs that have tipped over; on solid ground at most 2 cm, because nobody is told about it
 * @property {boolean} [shade]  darken corners against walls and kerbs (small pieces only)
 */

/** UV of a point: [ux, uz, u0, vx, vz, v0] with u = ux*x + uz*z + u0 and v likewise. */
export const planar = (angle = 0, u0 = 0, v0 = 0) => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, s, u0, -s, c, v0];
};

const AO = [];
AO[TAG.WALL] = 0.6;
AO[TAG.UP] = 0.78;

function grow(array, needed) {
  const bigger = new array.constructor(Math.max(needed, array.length * 2));
  bigger.set(array);
  return bigger;
}

class Sheet {
  constructor() {
    this.count = 0;
    this.size = 0;
    this.positions = new Float32Array(3072);
    this.normals = new Float32Array(3072);
    this.uvs = new Float32Array(2048);
    this.tints = new Uint8Array(4096);
    this.indices = new Uint32Array(6144);
  }

  reserve(vertices, indices) {
    const v = this.count + vertices;
    if (v * 3 > this.positions.length) {
      this.positions = grow(this.positions, v * 3);
      this.normals = grow(this.normals, this.positions.length);
      this.uvs = grow(this.uvs, (this.positions.length / 3) * 2);
      this.tints = grow(this.tints, (this.positions.length / 3) * 4);
    }
    if (this.size + indices > this.indices.length) this.indices = grow(this.indices, this.size + indices);
  }

  vertex(x, y, z, nx, ny, nz, u, v, r, g, b, ao) {
    const i = this.count++;
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.normals[i * 3] = nx * l;
    this.normals[i * 3 + 1] = ny * l;
    this.normals[i * 3 + 2] = nz * l;
    this.uvs[i * 2] = u;
    this.uvs[i * 2 + 1] = v;
    this.tints[i * 4] = r > 1 ? 255 : r * 255 + 0.5;
    this.tints[i * 4 + 1] = g > 1 ? 255 : g * 255 + 0.5;
    this.tints[i * 4 + 2] = b > 1 ? 255 : b * 255 + 0.5;
    this.tints[i * 4 + 3] = ao * 255 + 0.5;
    return i;
  }

  /** Do three vertices seen from above run clockwise, as the upper side of a triangle does in this frame? */
  isUp(a, b, c) {
    const p = this.positions;
    const [x, z] = [p[a * 3], p[a * 3 + 2]];
    return (p[b * 3] - x) * (p[c * 3 + 2] - z) - (p[b * 3 + 2] - z) * (p[c * 3] - x) < 0;
  }

  triangle(a, b, c) {
    this.indices[this.size++] = a;
    this.indices[this.size++] = b;
    this.indices[this.size++] = c;
  }
}

/** Emptied sheets keep their buffers for the next tile. */
const idle = [];

const cross = [1, 0];

function across(nodes, t) {
  const n = nodes.length;
  let i = 0;
  while (i < n && t > nodes[i]) i += 3;
  if (i === 0 || i === n) {
    const j = i === 0 ? 0 : n - 3;
    cross[0] = nodes[j + 1];
    cross[1] = nodes[j + 2];
    return;
  }
  const f = (t - nodes[i - 3]) / (nodes[i] - nodes[i - 3]);
  cross[0] = nodes[i - 2] + (nodes[i + 1] - nodes[i - 2]) * f;
  cross[1] = nodes[i - 1] + (nodes[i + 2] - nodes[i - 1]) * f;
}

/**
 * Slivers narrower than HAIR may turn over when their corners are rounded to 32 bits, a few kilometres from the origin. They
 * are left out; the floor under the ground (index.js) shows through instead.
 */
const HAIR = 6e-4;

function thin(p, a, b, c) {
  const [ux, uz, vx, vz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[c] - p[a], p[c + 1] - p[a + 1]];
  const longest = Math.max(ux * ux + uz * uz, vx * vx + vz * vz, (ux - vx) ** 2 + (uz - vz) ** 2);
  return ux * vz - uz * vx < HAIR * Math.sqrt(longest);
}

/** Does a triangle face the way its normal points, and is it wider than a hair? Corners of narrow mitred strips can turn over. */
function faces(a, b, c, n) {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const longest = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2);
  return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] > HAIR * Math.sqrt(longest);
}

const slope = [0, 0];
const local = [1, 1, 1];

export class Sheets {
  /**
   * @param {import('./relief.js').Relief} relief
   * @param {number} [ease] how much farther apart the points of ragged strips may lie than usual
   */
  constructor(relief, ease = 1) {
    this.relief = relief;
    this.ease = ease;
    /** @type {Map<string, Sheet>} */
    this.sheets = new Map();
  }

  sheet(material) {
    let s = this.sheets.get(material);
    if (!s) this.sheets.set(material, (s = idle.pop() ?? new Sheet()));
    return s;
  }

  /** Number of triangles so far. */
  get triangles() {
    let sum = 0;
    for (const s of this.sheets.values()) sum += s.size / 3;
    return sum;
  }

  /**
   * Horizontal ground: a region drawn `lift` above the terrain.
   * @param {number[][]} loops
   * @param {number[]} uv see planar()
   * @param {Finish} finish
   */
  region(material, loops, lift, uv, finish) {
    if (this.relief.flat) this.#flat(material, loops, this.relief.y + lift, uv, finish, null);
    else this.relief.facets(loops, (part) => this.#flat(material, part, lift, uv, finish, this.relief));
  }

  /** Level surface at an absolute height, whatever the terrain does (water). */
  level(material, loops, y, uv, finish) {
    this.#flat(material, loops, y, uv, finish, null);
  }

  #flat(material, loops, lift, uv, finish, relief) {
    const sheet = this.sheet(material);
    const { r, g, b, nodes = null, instead = null, across: form = null, field = null, camber = 0, tiltX = 0, tiltZ = 0, rise = null, shade = false } = finish;
    triangulateRegion(loops, (chain, triangles) => {
      const n = chain.length / 3;
      sheet.reserve(n, triangles.length);
      const base = sheet.count;
      let before = chain[(n - 1) * 3 + 2];
      for (let i = 0; i < n; i++) {
        const x = chain[i * 3];
        const z = chain[i * 3 + 1];
        const tag = chain[i * 3 + 2];
        let y = lift;
        let nx = tiltX;
        let nz = tiltZ;
        let k = 1;
        let dust = 0;
        if (typeof rise === 'function') y += rise(x, z);
        else if (rise) {
          y += rise[0] * x + rise[1] * z + rise[2];
          nx -= rise[0];
          nz -= rise[1];
        }
        if (relief) {
          y += relief.at(x, z);
          relief.slope(x, z, slope);
          nx -= slope[0];
          nz -= slope[1];
        }
        if (form) {
          const s = form[0] * x + form[1] * z + form[2];
          if (nodes) {
            across(nodes, s);
            [k, dust] = cross;
            const w = instead ? instead.weight(x, z, s) : 0;
            if (w > 0) {
              across(instead.nodes, s);
              k += (cross[0] - k) * w;
              dust += (cross[1] - dust) * w;
            }
          }
          if (camber) {
            const c = camber * (s > 0.8 ? 1 : s < -0.8 ? -1 : s / 0.8);
            nx += form[0] * c;
            nz += form[1] * c;
          }
        }
        let ao = 1 - 0.3 * dust;
        if (shade) ao = Math.min(ao, AO[tag] ?? 1, AO[before] ?? 1);
        before = tag;
        let [vr, vg, vb] = [r * k, g * k * (1 - 0.07 * dust), b * k * (1 - 0.2 * dust)];
        if (field) {
          field(x, z, local);
          [vr, vg, vb] = [vr * local[0], vg * local[1], vb * local[2]];
        }
        sheet.vertex(x, y, z, nx, 1, nz, uv[0] * x + uv[1] * z + uv[2], uv[3] * x + uv[4] * z + uv[5], vr, vg, vb, ao);
      }
      for (let t = 0; t < triangles.length; t += 3) {
        const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]];
        if (thin(chain, a * 3, b * 3, c * 3)) continue;
        // Positive (x, z) area faces down in this right-handed frame, so ground runs the other way round.
        sheet.triangle(base + a, base + c, base + b);
      }
    });
  }

  /**
   * A quad a-b-c-d, anticlockwise seen from its front, with one normal per corner pair or one for all.
   * @param {number[]} a [x, y, z]
   * @param {number[]} n normal, or normals [na, nb, nc, nd] when nested
   * @param {number[]} uv [ua, va, ub, vb, uc, vc, ud, vd]
   * @param {number[]} color [r, g, b], or one per corner when nested
   * @param {number[]} ao per corner
   */
  quad(material, a, b, c, d, n, uv, color, ao) {
    const s = this.sheet(material);
    s.reserve(4, 6);
    const base = s.count;
    const each = Array.isArray(n[0]) ? n : null;
    const colors = Array.isArray(color[0]) ? color : null;
    [a, b, c, d].forEach((p, i) => {
      const m = each ? each[i] : n;
      const k = colors ? colors[i] : color;
      s.vertex(p[0], p[1], p[2], m[0], m[1], m[2], uv[i * 2], uv[i * 2 + 1], k[0], k[1], k[2], ao[i]);
    });
    const front = each ? each[0] : n;
    if (faces(a, b, c, front)) s.triangle(base, base + 1, base + 2);
    if (faces(a, c, d, front)) s.triangle(base, base + 2, base + 3);
  }

  triangle(material, a, b, c, n, uv, color, ao) {
    if (!faces(a, b, c, n)) return;
    const s = this.sheet(material);
    s.reserve(3, 3);
    const base = s.count;
    [a, b, c].forEach((p, i) => s.vertex(p[0], p[1], p[2], n[0], n[1], n[2], uv[i * 2], uv[i * 2 + 1], color[0], color[1], color[2], ao[i]));
    s.triangle(base, base + 1, base + 2);
  }

  /** Hand over everything collected so far. @returns {import('../shared/mesh_builder.js').MeshPart[]} */
  build() {
    const mb = new MeshBuilder();
    for (const [material, s] of [...this.sheets].sort(([p], [q]) => (p < q ? -1 : 1))) {
      if (s.size === 0) continue;
      mb.emit(material, {
        positions: s.positions.subarray(0, s.count * 3), normals: s.normals.subarray(0, s.count * 3), uvs: s.uvs.subarray(0, s.count * 2),
        tints: s.tints.subarray(0, s.count * 4), indices: s.indices.subarray(0, s.size),
      });
    }
    for (const s of this.sheets.values()) {
      s.count = 0;
      s.size = 0;
      idle.push(s);
    }
    this.sheets.clear();
    return mb.build();
  }
}
