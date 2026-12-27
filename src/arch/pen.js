// Quads and small solids in facade coordinates, collected per material and handed over as finished parts in one go.
//
// A frame has its origin at the left end of a wall as seen from outside: x runs to the right along the wall, y is
// absolute height, z points out of the wall. (x, y, z) is right-handed, so corners listed counter-clockwise by someone
// standing in front of the wall face that person. World positions are computed once, in double precision.
//
// Colours are 0xRRGGBB tints, `ao` is ambient visibility (docs/ARCHITECTURE.md section 4). UVs are metres.

import { reflects } from './light.js';

/** Faces of a box: front (+z), back, left (-x), right, top, down. */
export const F = 1;
export const B = 2;
export const L = 4;
export const R = 8;
export const T = 16;
export const D = 32;
export const ALL = 63;

/**
 * @typedef {{ox: number, oz: number, ux: number, uz: number, nx: number, nz: number}} Frame
 */

/** Frame of the wall running p -> q along an outer ring (polygon.js winding), i.e. with q at x = 0. */
export function wallFrame(p, q) {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const dx = (q[0] - p[0]) / len;
  const dz = (q[1] - p[1]) / len;
  return { ox: q[0], oz: q[1], ux: -dx, uz: -dz, nx: dz, nz: -dx };
}

/** World [x, z] of a frame point. */
export const place = (f, x, z) => [f.ox + f.ux * x + f.nx * z, f.oz + f.uz * x + f.nz * z];

/** The same frame moved to (x, z) of itself. */
export const shifted = (f, x, z) => ({ ...f, ox: f.ox + f.ux * x + f.nx * z, oz: f.oz + f.uz * x + f.nz * z });

/** Frame of a surface that stands square to `f`, starts at (x, z) and faces its right (+1) or left (-1). */
export function sideFrame(f, x, z, dir) {
  const [ox, oz] = place(f, x, z);
  // Facing right: walking along it to the right as seen from there means going from the front inwards.
  return { ox, oz, ux: -dir * f.nx, uz: -dir * f.nz, nx: dir * f.ux, nz: dir * f.uz };
}

const channel = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
export const rgb = (r, g, b) => (channel(r) << 16) | (channel(g) << 8) | channel(b);
export const mix = (a, b, t) =>
  rgb(
    ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t,
    ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t,
    (a & 255) * (1 - t) + (b & 255) * t,
  );
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => i ** 2.2);
/** Mix of two surfaces as the eye averages them from afar, in linear light: `t` is the share of b. */
export const average = (a, b, t) => {
  const f = (s) => (LINEAR[(a >> s) & 255] * (1 - t) + LINEAR[(b >> s) & 255] * t) ** (1 / 2.2);
  return rgb(f(16), f(8), f(0));
};
export const shade = (c, k) => rgb(((c >> 16) & 255) * k, ((c >> 8) & 255) * k, (c & 255) * k);
/** Multiply two colours. */
export const times = (a, b) => rgb((((a >> 16) & 255) * ((b >> 16) & 255)) / 255, (((a >> 8) & 255) * ((b >> 8) & 255)) / 255, ((a & 255) * (b & 255)) / 255);

class Layer {
  constructor(material) {
    this.base = reflects(material);
    /** Vertices and indices drawn, and how many of them belong to houses that are finished. */
    this.v = 0;
    this.i = 0;
    this.v0 = 0;
    this.i0 = 0;
    this.pos = new Float32Array(1024 * 3);
    this.nor = new Float32Array(1024 * 3);
    this.uv = new Float32Array(1024 * 2);
    this.tint = new Uint8Array(1024 * 4);
    this.idx = new Uint32Array(1024 * 2);
  }

  room(vertices, indices) {
    if ((this.v + vertices) * 3 > this.pos.length) {
      const size = Math.max(this.v + vertices, (this.pos.length / 3) * 2);
      const grow = (old, width) => {
        const bigger = new old.constructor(size * width);
        bigger.set(old);
        return bigger;
      };
      this.pos = grow(this.pos, 3);
      this.nor = grow(this.nor, 3);
      this.uv = grow(this.uv, 2);
      this.tint = grow(this.tint, 4);
    }
    if (this.i + indices > this.idx.length) {
      const bigger = new Uint32Array(Math.max(this.i + indices, this.idx.length * 2));
      bigger.set(this.idx);
      this.idx = bigger;
    }
  }
}

export class Pen {
  constructor() {
    /** @type {Map<string, Layer>} the buffers are used again and again; only the counters go back */
    this.layers = new Map();
    this.uShift = this.uBase = 0;
    this.vShift = this.vBase = 0;
    this.vScale = 1;
    /** @type {import('./light.js').Room | import('./light.js').Porch | null} what is drawn stands in there and gets its light */
    this.room = null;
    /** Whether shops get their full surround (shop_surround.js); off for a house that has no triangles to spare for it. */
    this.trim = true;
    this.frame({ ox: 0, oz: 0, ux: 1, uz: 0, nx: 0, nz: 1 });
  }

  /** Forget everything: a new building. */
  clear() {
    for (const l of this.layers.values()) l.v = l.i = l.v0 = l.i0 = 0;
  }

  /** The house just drawn is finished; the next one of the same building goes on top of it. */
  keep() {
    for (const l of this.layers.values()) {
      l.v0 = l.v;
      l.i0 = l.i;
    }
  }

  /** Start a house, or start it once more. The shifts keep neighbours from showing the same spot of a repeating texture. */
  reset(uShift = 0, vShift = 0) {
    for (const l of this.layers.values()) {
      l.v = l.v0;
      l.i = l.i0;
    }
    this.uShift = this.uBase = uShift;
    this.vShift = this.vBase = vShift;
    this.vScale = 1;
    this.room = null;
    return this;
  }

  /**
   * How textures lie on what is drawn next. A stretch of wall with `v0` starts its texture anew at that height, stretched by
   * `vs` and moved sideways by `du`; without one everything lies as reset() said.
   * @param {{v0?: number, vs?: number, du?: number} | null} [stretch]
   */
  lay(stretch) {
    if (stretch === null || stretch === undefined || stretch.v0 === undefined) {
      this.uShift = this.uBase;
      this.vShift = this.vBase;
      this.vScale = 1;
    } else {
      this.uShift = this.uBase + (stretch.du ?? 0);
      this.vScale = stretch.vs ?? 1;
      this.vShift = -stretch.v0 * this.vScale;
    }
  }

  /** @param {Frame} f */
  frame(f) {
    this.f = f;
    this.ox = f.ox;
    this.oz = f.oz;
    this.ux = f.ux;
    this.uz = f.uz;
    this.nx = f.nx;
    this.nz = f.nz;
    return this;
  }

  layer(material) {
    let l = this.layers.get(material);
    if (!l) this.layers.set(material, (l = new Layer(material)));
    return l;
  }

  /** Triangles of the house at hand. */
  get triangles() {
    let n = 0;
    for (const l of this.layers.values()) n += l.i - l.i0;
    return n / 3;
  }

  /**
   * Copies of everything drawn since clear(), one part per material, in an order that does not depend on earlier buildings.
   * @returns {import('../shared/mesh_builder.js').MeshPart[]}
   */
  parts() {
    const out = [];
    for (const [material, l] of this.layers) {
      if (l.i === 0) continue;
      out.push({
        material,
        positions: l.pos.slice(0, l.v * 3),
        normals: l.nor.slice(0, l.v * 3),
        uvs: l.uv.slice(0, l.v * 2),
        tints: l.tint.slice(0, l.v * 4),
        indices: l.idx.slice(0, l.i),
      });
    }
    return out.sort((a, b) => (a.material < b.material ? -1 : 1));
  }

  // --- vertices ---------------------------------------------------------------------------------------------

  /** One vertex in frame coordinates; returns its index. Call layer.room() first. */
  vertex(l, x, y, z, nx, ny, nz, u, v, c, ao) {
    const k = l.v++;
    const p = k * 3;
    l.pos[p] = this.ox + this.ux * x + this.nx * z;
    l.pos[p + 1] = y;
    l.pos[p + 2] = this.oz + this.uz * x + this.nz * z;
    l.nor[p] = this.ux * nx + this.nx * nz;
    l.nor[p + 1] = ny;
    l.nor[p + 2] = this.uz * nx + this.nz * nz;
    l.uv[k * 2] = u + this.uShift;
    l.uv[k * 2 + 1] = v * this.vScale + this.vShift;
    if (this.room !== null) {
      ao = this.room.visibility(l.base, l.pos[p], y, l.pos[p + 2], l.nor[p], ny, l.nor[p + 2], c, ao);
      c = this.room.tint;
    }
    const t = k * 4;
    l.tint[t] = c >> 16;
    l.tint[t + 1] = c >> 8;
    l.tint[t + 2] = c;
    l.tint[t + 3] = ao >= 1 ? 255 : ao * 255 + 0.5;
    return k;
  }

  /**
   * Draw something that hangs a little crooked: `roll` metres higher per metre to the right, `nod` metres farther out per metre
   * upwards, both counted from the point (x, y) of the frame at hand.
   */
  crooked(x, y, roll, nod, draw) {
    const before = new Map([...this.layers].map(([m, l]) => [m, l.v]));
    const { ox, oz, ux, uz, nx, nz } = this;
    draw();
    for (const [m, l] of this.layers) for (let k = before.get(m) ?? 0; k < l.v; k++) {
      const p = k * 3;
      const dx = (l.pos[p] - ox) * ux + (l.pos[p + 2] - oz) * uz - x;
      const dy = l.pos[p + 1] - y;
      l.pos[p] += nx * nod * dy;
      l.pos[p + 1] += roll * dx;
      l.pos[p + 2] += nz * nod * dy;
      // Normals turn with the surface.
      const [across, up, out] = [l.nor[p] * ux + l.nor[p + 2] * uz, l.nor[p + 1], l.nor[p] * nx + l.nor[p + 2] * nz];
      const [a, b] = [across - roll * up, up - nod * out];
      const len = Math.hypot(a, b, out) || 1;
      l.nor[p] = (a * ux + out * nx) / len;
      l.nor[p + 1] = b / len;
      l.nor[p + 2] = (a * uz + out * nz) / len;
    }
  }

  triangle(l, a, b, c) {
    l.idx[l.i++] = a;
    l.idx[l.i++] = b;
    l.idx[l.i++] = c;
  }

  // --- axis-parallel quads ----------------------------------------------------------------------------------

  /** Facing out of the wall. `lo` and `hi`: ambient visibility at the bottom and top; `cTop`: another tint at the top. */
  front(m, x0, x1, y0, y1, z, c, lo = 1, hi = lo, cTop = c) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) return;
    const l = this.layer(m);
    l.room(4, 6);
    const k = this.vertex(l, x0, y0, z, 0, 0, 1, x0, y0, c, lo);
    this.vertex(l, x1, y0, z, 0, 0, 1, x1, y0, c, lo);
    this.vertex(l, x1, y1, z, 0, 0, 1, x1, y1, cTop, hi);
    this.vertex(l, x0, y1, z, 0, 0, 1, x0, y1, cTop, hi);
    this.triangle(l, k, k + 1, k + 2);
    this.triangle(l, k, k + 2, k + 3);
  }

  /** Facing into the building. */
  back(m, x0, x1, y0, y1, z, c, lo = 1, hi = lo) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) return;
    const l = this.layer(m);
    l.room(4, 6);
    const k = this.vertex(l, x1, y0, z, 0, 0, -1, -x1, y0, c, lo);
    this.vertex(l, x0, y0, z, 0, 0, -1, -x0, y0, c, lo);
    this.vertex(l, x0, y1, z, 0, 0, -1, -x0, y1, c, hi);
    this.vertex(l, x1, y1, z, 0, 0, -1, -x1, y1, c, hi);
    this.triangle(l, k, k + 1, k + 2);
    this.triangle(l, k, k + 2, k + 3);
  }

  /** Facing right (+x). `inner` scales the visibility at z0, the edge further inside. */
  right(m, x, z0, z1, y0, y1, c, lo = 1, hi = lo, inner = 1) {
    if (z1 - z0 < 1e-4 || y1 - y0 < 1e-4) return;
    const l = this.layer(m);
    l.room(4, 6);
    const k = this.vertex(l, x, y0, z1, 1, 0, 0, -z1, y0, c, lo);
    this.vertex(l, x, y0, z0, 1, 0, 0, -z0, y0, c, lo * inner);
    this.vertex(l, x, y1, z0, 1, 0, 0, -z0, y1, c, hi * inner);
    this.vertex(l, x, y1, z1, 1, 0, 0, -z1, y1, c, hi);
    this.triangle(l, k, k + 1, k + 2);
    this.triangle(l, k, k + 2, k + 3);
  }

  /** Facing left (-x). */
  left(m, x, z0, z1, y0, y1, c, lo = 1, hi = lo, inner = 1) {
    if (z1 - z0 < 1e-4 || y1 - y0 < 1e-4) return;
    const l = this.layer(m);
    l.room(4, 6);
    const k = this.vertex(l, x, y0, z0, -1, 0, 0, z0, y0, c, lo * inner);
    this.vertex(l, x, y0, z1, -1, 0, 0, z1, y0, c, lo);
    this.vertex(l, x, y1, z1, -1, 0, 0, z1, y1, c, hi);
    this.vertex(l, x, y1, z0, -1, 0, 0, z0, y1, c, hi * inner);
    this.triangle(l, k, k + 1, k + 2);
    this.triangle(l, k, k + 2, k + 3);
  }

  /** Facing up. `inner` and `outer`: visibility at z0 and z1. */
  top(m, x0, x1, z0, z1, y, c, inner = 1, outer = inner) {
    if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) return;
    const l = this.layer(m);
    l.room(4, 6);
    const k = this.vertex(l, x0, y, z1, 0, 1, 0, x0, -z1, c, outer);
    this.vertex(l, x1, y, z1, 0, 1, 0, x1, -z1, c, outer);
    this.vertex(l, x1, y, z0, 0, 1, 0, x1, -z0, c, inner);
    this.vertex(l, x0, y, z0, 0, 1, 0, x0, -z0, c, inner);
    this.triangle(l, k, k + 1, k + 2);
    this.triangle(l, k, k + 2, k + 3);
  }

  /** Facing down. */
  down(m, x0, x1, z0, z1, y, c, inner = 1, outer = inner) {
    if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) return;
    const l = this.layer(m);
    l.room(4, 6);
    const k = this.vertex(l, x0, y, z0, 0, -1, 0, x0, z0, c, inner);
    this.vertex(l, x1, y, z0, 0, -1, 0, x1, z0, c, inner);
    this.vertex(l, x1, y, z1, 0, -1, 0, x1, z1, c, outer);
    this.vertex(l, x0, y, z1, 0, -1, 0, x0, z1, c, outer);
    this.triangle(l, k, k + 1, k + 2);
    this.triangle(l, k, k + 2, k + 3);
  }

  /** Box with the listed faces. Undersides are darkened. */
  box(m, x0, x1, y0, y1, z0, z1, c, faces = ALL, ao = 1) {
    if (faces & F) this.front(m, x0, x1, y0, y1, z1, c, ao);
    if (faces & B) this.back(m, x0, x1, y0, y1, z0, c, ao);
    if (faces & L) this.left(m, x0, z0, z1, y0, y1, c, ao);
    if (faces & R) this.right(m, x1, z0, z1, y0, y1, c, ao);
    if (faces & T) this.top(m, x0, x1, z0, z1, y1, c, ao);
    if (faces & D) this.down(m, x0, x1, z0, z1, y0, c, ao * 0.6, ao * 0.75);
  }

  /** Flat bar between two points of the wall plane, e.g. a lattice diagonal: front face and both long edges. */
  bar(m, x0, y0, x1, y1, width, z0, z1, c, ao = 1) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-3) return;
    const sx = (-(y1 - y0) / len) * (width / 2);
    const sy = ((x1 - x0) / len) * (width / 2);
    this.face(m, [x0 - sx, y0 - sy, z1, x1 - sx, y1 - sy, z1, x1 + sx, y1 + sy, z1, x0 + sx, y0 + sy, z1], c, ao);
    this.face(m, [x0 + sx, y0 + sy, z1, x1 + sx, y1 + sy, z1, x1 + sx, y1 + sy, z0, x0 + sx, y0 + sy, z0], c, ao);
    this.face(m, [x0 - sx, y0 - sy, z0, x1 - sx, y1 - sy, z0, x1 - sx, y1 - sy, z1, x0 - sx, y0 - sy, z1], c, ao * 0.8);
  }

  // --- general shapes ---------------------------------------------------------------------------------------

  /**
   * Flat convex polygon. `p` is a flat list x, y, z, ... in frame coordinates, counter-clockwise from its front.
   * u runs along the first edge. @param {number | number[]} ao one value or one per corner
   */
  face(m, p, c, ao = 1) {
    const n = p.length / 3;
    const ax = p[3] - p[0];
    const ay = p[4] - p[1];
    const az = p[5] - p[2];
    // Newell's normal copes with a first corner that is nearly straight.
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      nx += (p[j * 3 + 1] - p[i * 3 + 1]) * (p[j * 3 + 2] + p[i * 3 + 2]);
      ny += (p[j * 3 + 2] - p[i * 3 + 2]) * (p[j * 3] + p[i * 3]);
      nz += (p[j * 3] - p[i * 3]) * (p[j * 3 + 1] + p[i * 3 + 1]);
    }
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const ul = Math.sqrt(ax * ax + ay * ay + az * az);
    if (nl < 1e-9 || ul < 1e-6) return;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const ux = ax / ul;
    const uy = ay / ul;
    const uz = az / ul;
    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;
    const l = this.layer(m);
    l.room(n, (n - 2) * 3);
    const many = typeof ao !== 'number';
    let k = 0;
    for (let i = 0; i < n; i++) {
      const x = p[i * 3];
      const y = p[i * 3 + 1];
      const z = p[i * 3 + 2];
      const u = x * ux + y * uy + z * uz;
      const v = x * vx + y * vy + z * vz;
      const at = this.vertex(l, x, y, z, nx, ny, nz, u, v, c, many ? ao[i] : ao);
      if (i === 0) k = at;
      else if (i >= 2) this.triangle(l, k, at - 1, at);
    }
  }

  /**
   * Rod between two points: 3 sides for bars seen at a distance, 5 or more for pipes.
   * @param {number} [cap] 1 closes the end at x1, y1, z1; 2 closes both
   */
  rod(m, x0, y0, z0, x1, y1, z1, r, sides, c, ao = 1, r1 = r, cap = 0) {
    let tx = x1 - x0;
    let ty = y1 - y0;
    let tz = z1 - z0;
    const len = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (len < 1e-4) return;
    tx /= len;
    ty /= len;
    tz /= len;
    // Two directions square to the rod.
    let ax;
    let ay;
    let az;
    if (Math.abs(ty) > 0.9) {
      const s = Math.sqrt(ty * ty + tz * tz);
      ax = 0;
      ay = -tz / s;
      az = ty / s;
    } else {
      const s = Math.sqrt(tx * tx + tz * tz);
      ax = -tz / s;
      ay = 0;
      az = tx / s;
    }
    const bx = ty * az - tz * ay;
    const by = tz * ax - tx * az;
    const bz = tx * ay - ty * ax;
    const l = this.layer(m);
    l.room((sides + 1) * 2, sides * 6);
    let k = l.v;
    for (let i = 0; i <= sides; i++) {
      const w = (i / sides) * Math.PI * 2 + Math.PI / 2;
      const cs = Math.cos(w);
      const sn = Math.sin(w);
      const nx = ax * cs + bx * sn;
      const ny = ay * cs + by * sn;
      const nz = az * cs + bz * sn;
      const u = (i / sides) * Math.PI * 2 * r;
      this.vertex(l, x0 + nx * r, y0 + ny * r, z0 + nz * r, nx, ny, nz, u, 0, c, ao);
      this.vertex(l, x1 + nx * r1, y1 + ny * r1, z1 + nz * r1, nx, ny, nz, u, len, c, ao);
      if (i > 0) {
        this.triangle(l, k, k + 2, k + 3);
        this.triangle(l, k, k + 3, k + 1);
        k += 2;
      }
    }
    for (let end = 0; end < cap; end++) {
      const [x, y, z, radius, s] = end === 0 ? [x1, y1, z1, r1, 1] : [x0, y0, z0, r, -1];
      l.room(sides, (sides - 2) * 3);
      k = l.v;
      for (let i = 0; i < sides; i++) {
        const w = (i / sides) * Math.PI * 2 + Math.PI / 2;
        const cs = Math.cos(w) * radius;
        const sn = Math.sin(w) * radius;
        this.vertex(l, x + ax * cs + bx * sn, y + ay * cs + by * sn, z + az * cs + bz * sn, tx * s, ty * s, tz * s, cs, sn, c, ao);
        if (i >= 2) this.triangle(l, k, s > 0 ? k + i - 1 : k + i, s > 0 ? k + i : k + i - 1);
      }
    }
  }

  /**
   * Wire, string or bar thinner than a finger, of the material `cable` (MeshBuilder.cable): a line that the graphics card
   * widens to its radius, or to a pixel. Two triangles per section. @param {number[]} p x, y, z, ... in frame coordinates
   */
  wire(p, r, c = 0x26262a, ao = 1) {
    const n = p.length / 3;
    const l = this.layer('cable');
    l.room(n * 2, (n - 1) * 6);
    const { uShift, vShift, vScale } = this;
    this.uShift = this.vShift = 0;
    this.vScale = 1;
    let along = 0;
    for (let i = 0; i < n; i++) {
      const [a, b] = [Math.max(0, i - 1) * 3, Math.min(n - 1, i + 1) * 3];
      const [tx, ty, tz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const s = Math.hypot(tx, ty, tz) || 1;
      const k = i * 3;
      if (i > 0) along += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]);
      const at = this.vertex(l, p[k], p[k + 1], p[k + 2], tx / s, ty / s, tz / s, -r, along, c, ao);
      this.vertex(l, p[k], p[k + 1], p[k + 2], tx / s, ty / s, tz / s, r, along, c, ao);
      if (i > 0) {
        this.triangle(l, at - 2, at - 1, at);
        this.triangle(l, at - 1, at + 1, at);
      }
    }
    this.uShift = uShift;
    this.vShift = vShift;
    this.vScale = vScale;
  }

  /**
   * Upright body of revolution about (cx, cz). `profile`: flat list r, y, r, y, ... from bottom to top.
   * Faceted along the profile; around it smooth, or flat-sided with `flat` (square posts and balusters, `turn` 45 degrees).
   */
  round(m, cx, cz, profile, sides, c, ao = 1, { flat = false, turn = 0, aoLow = ao } = {}) {
    const rings = profile.length / 2;
    const step = (Math.PI * 2) / sides;
    const l = this.layer(m);
    const yLow = profile[1];
    const ySpan = profile[profile.length - 1] - yLow || 1;
    for (let j = 0; j + 1 < rings; j++) {
      const r0 = profile[j * 2];
      const y0 = profile[j * 2 + 1];
      const r1 = profile[j * 2 + 2];
      const y1 = profile[j * 2 + 3];
      const dy = y1 - y0;
      const dr = r1 - r0;
      const s = Math.sqrt(dy * dy + dr * dr);
      if (s < 1e-6) continue;
      const out = dy / s;
      const upw = -dr / s;
      const a0 = aoLow + ((ao - aoLow) * (y0 - yLow)) / ySpan;
      const a1 = aoLow + ((ao - aoLow) * (y1 - yLow)) / ySpan;
      l.room(sides * 4, sides * 6);
      let prev = -1;
      for (let i = 0; i <= sides; i++) {
        const w = turn + i * step;
        const cs = Math.cos(w);
        const sn = -Math.sin(w); // counter-clockwise seen from above
        const u = i * step * Math.max(r0, r1);
        if (flat) {
          if (i === sides) break;
          const w2 = w + step;
          const mid = w + step / 2;
          const nx = Math.cos(mid);
          const nz = -Math.sin(mid);
          const c2 = Math.cos(w2);
          const s2 = -Math.sin(w2);
          const u2 = u + step * Math.max(r0, r1);
          const k = this.vertex(l, cx + r0 * cs, y0, cz + r0 * sn, nx * out, upw, nz * out, u, y0, c, a0);
          this.vertex(l, cx + r0 * c2, y0, cz + r0 * s2, nx * out, upw, nz * out, u2, y0, c, a0);
          this.vertex(l, cx + r1 * c2, y1, cz + r1 * s2, nx * out, upw, nz * out, u2, y1, c, a1);
          this.vertex(l, cx + r1 * cs, y1, cz + r1 * sn, nx * out, upw, nz * out, u, y1, c, a1);
          if (r0 > 1e-6) this.triangle(l, k, k + 1, k + 2);
          if (r1 > 1e-6) this.triangle(l, k, k + 2, k + 3);
        } else {
          const k = this.vertex(l, cx + r0 * cs, y0, cz + r0 * sn, cs * out, upw, sn * out, u, y0, c, a0);
          this.vertex(l, cx + r1 * cs, y1, cz + r1 * sn, cs * out, upw, sn * out, u, y1, c, a1);
          if (prev >= 0) {
            if (r0 > 1e-6) this.triangle(l, prev, k, k + 1);
            if (r1 > 1e-6) this.triangle(l, prev, k + 1, prev + 1);
          }
          prev = k;
        }
      }
    }
  }

  /** A flat polygon given in world [x, z] points, at height y. UVs are ground coordinates turned into the frame. */
  worldCap(m, points, indices, y, c, up = true, ao = 1) {
    const l = this.layer(m);
    l.room(points.length, indices.length);
    const { ux, uz, nx, nz } = this;
    const level = typeof y === 'number';
    const base = l.v;
    for (const [x, z] of points) {
      const k = l.v++;
      const p = k * 3;
      l.pos[p] = x;
      l.pos[p + 1] = level ? y : y(x, z);
      l.pos[p + 2] = z;
      l.nor[p] = 0;
      l.nor[p + 1] = up ? 1 : -1;
      l.nor[p + 2] = 0;
      l.uv[k * 2] = (x - this.ox) * ux + (z - this.oz) * uz + this.uShift;
      l.uv[k * 2 + 1] = (x - this.ox) * nx + (z - this.oz) * nz + this.vShift;
      const t = k * 4;
      l.tint[t] = c >> 16;
      l.tint[t + 1] = c >> 8;
      l.tint[t + 2] = c;
      l.tint[t + 3] = ao >= 1 ? 255 : ao * 255 + 0.5;
    }
    // Positive (x, z) area faces down in this right-handed frame.
    for (let i = 0; i < indices.length; i += 3) {
      if (isSliver(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]])) continue;
      this.triangle(l, base + indices[i], base + indices[i + (up ? 2 : 1)], base + indices[i + (up ? 1 : 2)]);
    }
  }
}

/** Triangles a fraction of a millimetre thin, left over where three corners stand in one line; rounding would turn them over. */
export const isSliver = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-3;
