// Renderer-independent geometry accumulation. No Three.js import: runs in Node, in Web Workers and in the page.
//
// Conventions (docs/ARCHITECTURE.md section 4):
//  * metres, right-handed, y up, x east, z south; front faces are counter-clockwise seen from outside
//  * UVs are in METRES along the surface; the material definition decides how many metres one texture repeat covers
//  * `tint` is RGBA8: rgb = sRGB-encoded multiplier on albedo, a = ambient visibility (255 open, 0 fully occluded)
//  * colours are passed as 0xRRGGBB sRGB integers

import { triangulate } from './triangulate.js';

/**
 * @typedef {object} MeshPart
 * @property {string} material      key from material_keys.js
 * @property {Float32Array} positions
 * @property {Float32Array} normals
 * @property {Float32Array} uvs
 * @property {Uint8Array} tints     RGBA per vertex
 * @property {Uint32Array} indices
 */

/** @typedef {[number, number, number]} V3 */

const WHITE = 0xffffff;
const MAX_AREA_ERROR = 1e-4;

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function normalize(a) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}

/** Row-major 3x4 affine matrices. */
export const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);

export function multiply(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    }
  }
  return out;
}

export const translation = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const scaling = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export function rotationX(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
}
/** Positive angle turns +z towards +x (standard right-handed rotation about +y, same as Three.js rotation.y). */
export function rotationY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
}
export function rotationZ(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}
/** Placement used for props: scale, then yaw, then move. */
export const placement = (x, y, z, yaw = 0, s = 1) => multiply(translation(x, y, z), multiply(rotationY(yaw), scaling(s)));

class Bucket {
  constructor() {
    this.vertexCount = 0;
    this.indexCount = 0;
    this.positions = new Float32Array(256 * 3);
    this.normals = new Float32Array(256 * 3);
    this.uvs = new Float32Array(256 * 2);
    this.tints = new Uint8Array(256 * 4);
    this.indices = new Uint32Array(512);
  }

  reserve(vertices, indices) {
    const grow = (array, needed) => {
      if (needed <= array.length) return array;
      const bigger = new array.constructor(Math.max(needed, array.length * 2));
      bigger.set(array);
      return bigger;
    };
    const v = this.vertexCount + vertices;
    this.positions = grow(this.positions, v * 3);
    this.normals = grow(this.normals, v * 3);
    this.uvs = grow(this.uvs, v * 2);
    this.tints = grow(this.tints, v * 4);
    this.indices = grow(this.indices, this.indexCount + indices);
  }
}

/**
 * @typedef {object} SurfaceOptions
 * @property {number} [color]          0xRRGGBB tint, default white
 * @property {number} [ao]             ambient visibility 0..1 for the whole primitive, default 1
 * @property {number[]} [aos]          per-corner ambient visibility (overrides ao)
 * @property {Array<[number, number]>} [uv]  explicit per-corner UVs in metres
 * @property {[number, number]} [uvOrigin]   UV of the first corner when UVs are generated
 */

export class MeshBuilder {
  constructor() {
    /** @type {Map<string, Bucket>} */
    this.buckets = new Map();
    this.matrix = IDENTITY;
    this.stack = [];
  }

  // --- transforms -------------------------------------------------------------------------------------------

  push(matrix) {
    this.stack.push(this.matrix);
    this.matrix = multiply(this.matrix, matrix);
    return this;
  }

  pop() {
    if (this.stack.length === 0) throw new Error('MeshBuilder.pop without push');
    this.matrix = this.stack.pop();
    return this;
  }

  /** Run fn with an extra local transform. */
  within(matrix, fn) {
    this.push(matrix);
    try {
      fn(this);
    } finally {
      this.pop();
    }
    return this;
  }

  // --- raw emission -----------------------------------------------------------------------------------------

  bucket(material) {
    let b = this.buckets.get(material);
    if (!b) this.buckets.set(material, (b = new Bucket()));
    return b;
  }

  /**
   * Append arbitrary indexed geometry in local space. All other primitives go through here.
   * @param {string} material
   * @param {{positions: ArrayLike<number>, normals: ArrayLike<number>, uvs: ArrayLike<number>, indices: ArrayLike<number>,
   *          tints?: ArrayLike<number>}} geometry
   * @param {SurfaceOptions} [opts]
   */
  emit(material, geometry, opts = {}) {
    const { positions, normals, uvs, indices, tints } = geometry;
    const count = positions.length / 3;
    const b = this.bucket(material);
    b.reserve(count, indices.length);
    const m = this.matrix;
    const [a, bb, c, tx, d, e, f, ty, g, h, i, tz] = m;
    // Cofactor matrix: transforms normals correctly under non-uniform scale.
    const n00 = e * i - f * h;
    const n01 = f * g - d * i;
    const n02 = d * h - e * g;
    const n10 = c * h - bb * i;
    const n11 = a * i - c * g;
    const n12 = bb * g - a * h;
    const n20 = bb * f - c * e;
    const n21 = c * d - a * f;
    const n22 = a * e - bb * d;
    const mirrored = a * n00 + bb * n01 + c * n02 < 0;
    const flip = mirrored ? -1 : 1;

    const color = opts.color ?? WHITE;
    const cr = (color >> 16) & 255;
    const cg = (color >> 8) & 255;
    const cb = color & 255;
    const ao = Math.round(255 * (opts.ao ?? 1));

    const base = b.vertexCount;
    for (let v = 0; v < count; v++) {
      const x = positions[v * 3];
      const y = positions[v * 3 + 1];
      const z = positions[v * 3 + 2];
      const p = (base + v) * 3;
      b.positions[p] = a * x + bb * y + c * z + tx;
      b.positions[p + 1] = d * x + e * y + f * z + ty;
      b.positions[p + 2] = g * x + h * y + i * z + tz;
      const nx = normals[v * 3];
      const ny = normals[v * 3 + 1];
      const nz = normals[v * 3 + 2];
      let ox = (n00 * nx + n01 * ny + n02 * nz) * flip;
      let oy = (n10 * nx + n11 * ny + n12 * nz) * flip;
      let oz = (n20 * nx + n21 * ny + n22 * nz) * flip;
      const l = Math.hypot(ox, oy, oz) || 1;
      b.normals[p] = ox / l;
      b.normals[p + 1] = oy / l;
      b.normals[p + 2] = oz / l;
      b.uvs[(base + v) * 2] = uvs[v * 2];
      b.uvs[(base + v) * 2 + 1] = uvs[v * 2 + 1];
      const t = (base + v) * 4;
      if (tints) {
        b.tints[t] = (tints[v * 4] * cr) / 255;
        b.tints[t + 1] = (tints[v * 4 + 1] * cg) / 255;
        b.tints[t + 2] = (tints[v * 4 + 2] * cb) / 255;
        b.tints[t + 3] = (tints[v * 4 + 3] * ao) / 255;
      } else {
        b.tints[t] = cr;
        b.tints[t + 1] = cg;
        b.tints[t + 2] = cb;
        b.tints[t + 3] = opts.aos ? Math.round(255 * opts.aos[v]) : ao;
      }
    }
    for (let k = 0; k < indices.length; k += 3) {
      b.indices[b.indexCount++] = base + indices[k];
      b.indices[b.indexCount++] = base + indices[k + (mirrored ? 2 : 1)];
      b.indices[b.indexCount++] = base + indices[k + (mirrored ? 1 : 2)];
    }
    b.vertexCount += count;
    return this;
  }

  // --- primitives -------------------------------------------------------------------------------------------

  /** Flat convex polygon, corners counter-clockwise from the front. Triangles and quads go through this. */
  face(material, corners, opts = {}) {
    const n = normalize(cross(sub(corners[1], corners[0]), sub(corners[corners.length - 1], corners[0])));
    const u = normalize(sub(corners[1], corners[0]));
    const v = cross(n, u);
    const [u0, v0] = opts.uvOrigin ?? [0, 0];
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    corners.forEach((p, i) => {
      positions.push(...p);
      normals.push(...n);
      if (opts.uv) uvs.push(...opts.uv[i]);
      else {
        const d = sub(p, corners[0]);
        uvs.push(u0 + dot(d, u), v0 + dot(d, v));
      }
      if (i >= 2) indices.push(0, i - 1, i);
    });
    return this.emit(material, { positions, normals, uvs, indices }, opts);
  }

  tri(material, a, b, c, opts) {
    return this.face(material, [a, b, c], opts);
  }

  /** a-b is the bottom edge (left to right seen from the front), c-d the top edge (right to left). */
  quad(material, a, b, c, d, opts) {
    return this.face(material, [a, b, c, d], opts);
  }

  /**
   * Horizontal polygon with holes. UVs are the ground coordinates, optionally rotated so paving follows a street.
   * @param {Array<Array<[number, number]>>} rings [outer, ...holes] of [x, z]
   * @param {number | ((x: number, z: number) => number)} y height, or a height function to drape the vertices
   * Throws when the outline crosses itself: showing the part that happens to triangulate would be wrong geometry.
   * @param {SurfaceOptions & {up?: boolean, uvAngle?: number}} [opts]
   */
  cap(material, rings, y, opts = {}) {
    const { points, indices, areaError } = triangulate(rings);
    if (areaError > MAX_AREA_ERROR) {
      const [x, z] = rings[0][0];
      throw new Error(`cap: invalid polygon near (${x.toFixed(2)}, ${z.toFixed(2)}): ${(areaError * 100).toFixed(2)}% of its area is wrong`);
    }
    const up = opts.up ?? true;
    const c = Math.cos(opts.uvAngle ?? 0);
    const s = Math.sin(opts.uvAngle ?? 0);
    const positions = [];
    const normals = [];
    const uvs = [];
    for (const [x, z] of points) {
      positions.push(x, typeof y === 'function' ? y(x, z) : y, z);
      normals.push(0, up ? 1 : -1, 0);
      uvs.push(c * x + s * z, -s * x + c * z);
    }
    // Positive (x, z) area faces down in this right-handed frame, so upward caps reverse the order.
    if (up) for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    return this.emit(material, { positions, normals, uvs, indices }, opts);
  }

  /**
   * Vertical walls along a ring (positive winding faces outward, negative winding, i.e. holes, faces into the hole).
   * v is absolute height and u runs continuously along the perimeter, so stacked bands line up.
   * @param {number | ((x: number, z: number) => number)} y0
   * @param {number | ((x: number, z: number) => number)} y1
   * @param {SurfaceOptions & {closed?: boolean, aoBottom?: number, aoTop?: number}} [opts]
   */
  walls(material, ring, y0, y1, opts = {}) {
    const bottom = typeof y0 === 'function' ? y0 : () => y0;
    const top = typeof y1 === 'function' ? y1 : () => y1;
    const edges = opts.closed === false ? ring.length - 1 : ring.length;
    const lo = opts.aoBottom ?? opts.ao ?? 1;
    const hi = opts.aoTop ?? opts.ao ?? 1;
    let along = 0;
    for (let i = 0; i < edges; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 1e-6) continue;
      const pb = bottom(...p);
      const pt = top(...p);
      const qb = bottom(...q);
      const qt = top(...q);
      // Seen from outside, q is on the left.
      this.face(material, [[q[0], qb, q[1]], [p[0], pb, p[1]], [p[0], pt, p[1]], [q[0], qt, q[1]]], {
        color: opts.color,
        aos: [lo, lo, hi, hi],
        uv: [[-along - len, qb], [-along, pb], [-along, pt], [-along - len, qt]],
      });
      along += len;
    }
    return this;
  }

  /** Closed prism: walls plus top and bottom caps. `caps`: 'both' | 'top' | 'bottom' | 'none'. */
  prism(material, ring, y0, y1, opts = {}) {
    const caps = opts.caps ?? 'top';
    this.walls(material, ring, y0, y1, opts);
    if (caps === 'top' || caps === 'both') this.cap(opts.topMaterial ?? material, [ring], y1, { ...opts, up: true });
    if (caps === 'bottom' || caps === 'both') this.cap(material, [ring], y0, { ...opts, up: false });
    return this;
  }

  /**
   * Axis-aligned box in local space.
   * @param {SurfaceOptions & {faces?: string}} [opts] faces: any of 'x' (+x) 'X' (-x) 'y' (+y) 'Y' (-y) 'z' (+z) 'Z' (-z); default all
   */
  box(material, x0, y0, z0, x1, y1, z1, opts = {}) {
    const faces = opts.faces ?? 'xXyYzZ';
    const f = (corners, uvOrigin) => this.face(material, corners, { uvOrigin, ...opts });
    if (faces.includes('x')) f([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [-z1, y0]);
    if (faces.includes('X')) f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [z0, y0]);
    if (faces.includes('z')) f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [x0, y0]);
    if (faces.includes('Z')) f([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [-x1, y0]);
    if (faces.includes('y')) f([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [x0, -z1]);
    if (faces.includes('Y')) f([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [x0, z0]);
    return this;
  }

  /**
   * Surface of revolution about the local y axis.
   * @param {Array<[radius: number, y: number]>} profile bottom to top; the outside is to the right going up
   * @param {SurfaceOptions & {smooth?: boolean, aosAlong?: number[], arc?: [number, number]}} [opts]
   *   smooth averages normals along the profile (default: faceted along the profile, smooth around it).
   *   arc is [start, end] in radians for partial revolutions.
   */
  lathe(material, profile, segments, opts = {}) {
    const [a0, a1] = opts.arc ?? [0, Math.PI * 2];
    const segNormals = [];
    for (let i = 0; i + 1 < profile.length; i++) {
      const dr = profile[i + 1][0] - profile[i][0];
      const dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      segNormals.push([dy / l, -dr / l]);
    }
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const aos = [];
    let along = 0;
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, y0] = profile[i];
      const [r1, y1] = profile[i + 1];
      const len = Math.hypot(r1 - r0, y1 - y0);
      if (len < 1e-7) continue;
      const pick = (j) => {
        if (!opts.smooth) return segNormals[i];
        const other = segNormals[j] ?? segNormals[i];
        const nr = segNormals[i][0] + other[0];
        const ny = segNormals[i][1] + other[1];
        const l = Math.hypot(nr, ny) || 1;
        return [nr / l, ny / l];
      };
      const n0 = pick(i - 1);
      const n1 = pick(i + 1);
      const base = positions.length / 3;
      const rMid = Math.max(r0, r1);
      for (let k = 0; k <= segments; k++) {
        const angle = a0 + ((a1 - a0) * k) / segments;
        const cx = Math.cos(angle);
        const cz = -Math.sin(angle); // counter-clockwise seen from above
        positions.push(r0 * cx, y0, r0 * cz, r1 * cx, y1, r1 * cz);
        normals.push(n0[0] * cx, n0[1], n0[0] * cz, n1[0] * cx, n1[1], n1[0] * cz);
        const u = (angle - a0) * rMid;
        uvs.push(u, along, u, along + len);
        aos.push(opts.aosAlong?.[i] ?? opts.ao ?? 1, opts.aosAlong?.[i + 1] ?? opts.ao ?? 1);
        if (k < segments) {
          const q = base + k * 2;
          if (r0 > 1e-7) indices.push(q, q + 2, q + 1);
          if (r1 > 1e-7) indices.push(q + 1, q + 2, q + 3);
        }
      }
      along += len;
    }
    return this.emit(material, { positions, normals, uvs, indices }, { color: opts.color, aos });
  }

  /** Upright cylinder or cone frustum centred on (x, z). `caps` as in prism(). */
  cylinder(material, x, z, y0, y1, r0, r1 = r0, segments = 12, opts = {}) {
    const caps = opts.caps ?? 'top';
    const profile = [];
    if ((caps === 'bottom' || caps === 'both') && r0 > 0) profile.push([0, y0]);
    profile.push([r0, y0], [r1, y1]);
    if ((caps === 'top' || caps === 'both') && r1 > 0) profile.push([0, y1]);
    return this.within(translation(x, 0, z), () => this.lathe(material, profile, segments, opts));
  }

  /**
   * Round tube along a 3D polyline (pipes, cables, railings, branches). Radius may vary per point.
   * @param {V3[]} points
   * @param {number | number[]} radius
   */
  tube(material, points, radius, segments = 6, opts = {}) {
    const r = (i) => (Array.isArray(radius) ? radius[i] : radius);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let tangent = normalize(sub(points[1], points[0]));
    let side = normalize(cross(Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], tangent));
    let along = 0;
    points.forEach((p, i) => {
      const before = i > 0 ? normalize(sub(p, points[i - 1])) : null;
      const after = i + 1 < points.length ? normalize(sub(points[i + 1], p)) : null;
      tangent = normalize(before && after ? add(before, after) : (before ?? after));
      // Parallel transport keeps the ring from twisting along bends.
      side = normalize(sub(side, scale(tangent, dot(side, tangent))));
      const up = cross(tangent, side);
      if (i > 0) along += Math.hypot(...sub(p, points[i - 1]));
      for (let k = 0; k <= segments; k++) {
        const angle = (k / segments) * Math.PI * 2;
        const nrm = add(scale(side, Math.cos(angle)), scale(up, Math.sin(angle)));
        positions.push(...add(p, scale(nrm, r(i))));
        normals.push(...nrm);
        uvs.push(angle * r(i), along);
        if (i > 0 && k < segments) {
          const row = segments + 1;
          const q = (i - 1) * row + k;
          indices.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
        }
      }
    });
    this.emit(material, { positions, normals, uvs, indices }, opts);
    if (opts.caps) {
      for (const end of [0, points.length - 1]) {
        const start = end * (segments + 1) * 3;
        const ring = Array.from({ length: segments }, (_, k) => positions.slice(start + k * 3, start + k * 3 + 3));
        this.face(material, end === 0 ? ring.reverse() : ring, opts);
      }
    }
    return this;
  }

  /**
   * A wire, string or thin cable along a 3D polyline, of the material "cable". It has no surface: two vertices per point lie on
   * its axis, the normal is the direction of the line and u the radius, negative on one side. The graphics card turns it into a
   * band that faces the eye, never thinner than a pixel and the paler the thinner it really is, so that it neither breaks up
   * into dots nor glitters. Throws no shadow. Costs two triangles per section; a tube cannot be cheaper or look better.
   * @param {V3[]} points
   * @param {number} radius metres, as it is; it is not made thicker for the distance
   * @param {{color?: number, ao?: number}} [opts]
   */
  cable(points, radius, opts = {}) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let along = 0;
    points.forEach((p, i) => {
      const before = i > 0 ? points[i - 1] : p;
      const after = i + 1 < points.length ? points[i + 1] : p;
      const tangent = normalize(sub(after, before));
      if (i > 0) along += Math.hypot(...sub(p, before));
      positions.push(...p, ...p);
      normals.push(...tangent, ...tangent);
      uvs.push(-radius, along, radius, along);
      if (i > 0) indices.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    this.emit('cable', { positions, normals, uvs, indices }, { color: 0x26262a, ...opts });
    return this;
  }

  /** Merge finished parts (e.g. a prototype) under a local transform, optionally re-tinting them. */
  append(parts, matrix = IDENTITY, opts = {}) {
    return this.within(matrix, () => {
      for (const part of parts) this.emit(part.material, part, opts);
    });
  }

  /** @returns {MeshPart[]} one part per material, trimmed to size */
  build() {
    if (this.stack.length) throw new Error('MeshBuilder.build with unbalanced push/pop');
    const parts = [];
    for (const [material, b] of this.buckets) {
      if (b.indexCount === 0) continue;
      parts.push({
        material,
        positions: b.positions.slice(0, b.vertexCount * 3),
        normals: b.normals.slice(0, b.vertexCount * 3),
        uvs: b.uvs.slice(0, b.vertexCount * 2),
        tints: b.tints.slice(0, b.vertexCount * 4),
        indices: b.indices.slice(0, b.indexCount),
      });
    }
    return parts;
  }
}

export function meshStats(parts) {
  let triangles = 0;
  let vertices = 0;
  for (const p of parts) {
    triangles += p.indices.length / 3;
    vertices += p.positions.length / 3;
  }
  return { parts: parts.length, triangles, vertices };
}
