// Carved and painted figures put together from round bodies. A figure knows where its own surface is. So the folds between its parts can be
// darkened, as dirt and shade darken them on old painted plaster, and strokes of paint can be laid on it that follow its form.

import { cross, MeshBuilder, normalize, sub } from '../shared/mesh_builder.js';
import { hash32 } from '../shared/rng.js';
import { lerp, range } from './geom.js';
import { grain } from './wear.js';

/** Signed power: rounds a body like a ball at 1, with fuller shoulders and clearer edges below 1. */
const bend = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const mix3 = (p, q, t) => p.map((v, k) => lerp(v, q[k], t));
const EDGED = 0.8;
/** Smooth noise 0..1 in space, patches about 12 cm wide. */
function patches(seed, p) {
  const q = Array.from(p, (v) => v * 8 + 64);
  const at = q.map(Math.floor);
  const [u, v, w] = q.map((x, k) => (x - at[k]) ** 2 * (3 - 2 * (x - at[k])));
  const corner = (i, j, k) => grain(seed, (at[0] + i) * 512 + at[1] + j, at[2] + k);
  const row = (j, k) => lerp(corner(0, j, k), corner(1, j, k), u);
  return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w);
}

export class Figure {
  /** @param {{material: string, lod: 0 | 1, paint: (name: string) => number}} o paint: colour of a part by its name */
  constructor({ material, lod, paint }) {
    Object.assign(this, { material, lod, paint, mb: new MeshBuilder(), bodies: [] });
  }

  /** Where a point of the part that is being built lies in the figure. Only shifts are used inside a figure. */
  #here = ([x, y, z]) => [x + this.mb.matrix[3], y + this.mb.matrix[7], z + this.mb.matrix[11]];

  /** Round limb through some points. */
  limb = (points, radii, name = 'body', segments = this.lod === 0 ? 10 : 5) => {
    this.mb.tube(this.material, points, radii, segments, { color: this.paint(name), caps: true });
    const r = (i) => (Array.isArray(radii) ? radii[i] : radii);
    if (this.lod === 0 && r(0) + r(1) > 0.06) points.slice(1).forEach((end, i) => {
      const [p, q] = [this.#here(points[i]), this.#here(end)];
      const [m, a] = [mix3(p, q, 0.5), sub(q, p)];
      this.bodies.push({ m, reach: Math.hypot(...a) / 2 + Math.max(r(i), r(i + 1)), p, a, long: a[0] * a[0] + a[1] * a[1] + a[2] * a[2], r0: r(i), r1: r(i + 1) });
    });
  };

  /** Ball with three radii. The larger ones are cut with fuller shoulders. */
  ball = ([x, y, z], [rx, ry, rz], name = 'body', ao = 1) => {
    const most = Math.max(rx, ry, rz);
    const [rows, around] = this.lod ? [3, 5] : most > 0.12 ? [6, 13] : most > 0.08 ? [5, 9] : [3, 6];
    const e = this.lod === 0 && most > 0.12 ? EDGED : 1;
    const g = { positions: [], normals: [], uvs: [], indices: [] };
    for (let i = 0; i <= rows; i++) {
      const t = Math.PI * (i / rows - 0.5);
      for (let k = 0; k <= around; k++) {
        const a = (k / around) * 2 * Math.PI;
        const at = (n) => [bend(Math.cos(t), n) * bend(Math.cos(a), n), bend(Math.sin(t), n), -bend(Math.cos(t), n) * bend(Math.sin(a), n)];
        const [p, n] = [at(e), at(2 - e)];
        g.positions.push(x + rx * p[0], y + ry * p[1], z + rz * p[2]);
        g.normals.push(...normalize([n[0] / rx, n[1] / ry, n[2] / rz]));
        g.uvs.push((k / around) * 2 * Math.PI * Math.max(rx, rz), (i / rows) * Math.PI * ry);
        if (i === rows || k === around) continue;
        const q = i * (around + 1) + k;
        const up = q + around + 1;
        if (i > 0) g.indices.push(q, q + 1, up);
        if (i + 1 < rows) g.indices.push(up, q + 1, up + 1);
      }
    }
    this.mb.emit(this.material, g, { color: this.paint(name), ao });
    if (this.lod === 0 && most > 0.035) this.shape([x, y, z], [rx, ry, rz], e);
  };

  /** A body that only casts shade: something that is drawn in another way. */
  shape(centre, r, e = 1) {
    this.bodies.push({ m: this.#here(centre), reach: Math.max(...r) * 1.35, r, e, least: Math.min(...r) });
  }

  /** Half a ball that bulges to the front, for eyes. */
  dome = ([x, y, z], [rx, ry, rz], name) => {
    this.mb.within([rx, 0, 0, x, 0, 0, -ry, y, 0, rz, 0, z], () => this.mb.lathe(this.material, [[1, 0], [0.75, 0.66], [0, 1]], 12, { smooth: true, color: this.paint(name) }));
  };

  /** Distance from a point to the surface, negative inside. Good near the surface, rough elsewhere. */
  distance([x, y, z]) {
    let least = Infinity;
    for (const b of this.bodies) {
      const [mx, my, mz] = [x - b.m[0], y - b.m[1], z - b.m[2]];
      const l = Math.sqrt(mx * mx + my * my + mz * mz);
      if (l - b.reach > least) continue;
      let d;
      if (b.r) {
        const k = 2 / b.e;
        const f = (Math.abs(mx / b.r[0]) ** k + Math.abs(my / b.r[1]) ** k + Math.abs(mz / b.r[2]) ** k) ** (b.e / 2);
        d = f < 1e-6 ? -b.least : l * (1 - 1 / f);
      } else {
        const [dx, dy, dz] = [x - b.p[0], y - b.p[1], z - b.p[2]];
        const t = Math.min(1, Math.max(0, (dx * b.a[0] + dy * b.a[1] + dz * b.a[2]) / b.long));
        const [ex, ey, ez] = [dx - b.a[0] * t, dy - b.a[1] * t, dz - b.a[2] * t];
        d = Math.sqrt(ex * ex + ey * ey + ez * ez) - lerp(b.r0, b.r1, t);
      }
      if (d < least) least = d;
    }
    return least;
  }

  /** Direction straight away from the surface near a point. */
  #away(p) {
    const s = 0.006;
    return normalize([0, 1, 2].map((k) => this.distance(p.map((v, i) => v + (i === k ? s : 0))) - this.distance(p.map((v, i) => v - (i === k ? s : 0)))));
  }

  /** Stroke of paint that follows the surface past some points, which need only be near it. It begins and ends in a point. Not inside within(). */
  stroke = (points, half, name) => {
    const n = 6;
    const lengths = points.slice(1).map((q, i) => Math.hypot(...sub(q, points[i])));
    const total = lengths.reduce((a, b) => a + b, 0);
    const at = (t) => {
      let s = t * total;
      let i = 0;
      while (i < lengths.length - 1 && s > lengths[i]) s -= lengths[i++];
      return points[i].map((v, k) => lerp(v, points[i + 1][k], s / lengths[i]));
    };
    const path = range(n + 1, (i) => {
      let p = at(i / n);
      let up;
      for (let k = 0; k < 5; k++) {
        up = this.#away(p);
        const d = this.distance(p) * 0.9;
        p = p.map((v, j) => v - up[j] * d);
      }
      return { p, up };
    });
    const g = { positions: [], normals: [], uvs: [], indices: [] };
    path.forEach(({ p, up }, i) => {
      const along = sub(path[Math.min(n, i + 1)].p, path[Math.max(0, i - 1)].p);
      const side = normalize(cross(along, up));
      const w = half * Math.sin(Math.PI * Math.min(1, 0.03 + (0.94 * i) / n)) ** 0.7;
      for (const s of [-1, 1]) {
        g.positions.push(...p.map((v, k) => v + side[k] * s * w + up[k] * 0.007));
        g.normals.push(...up);
        g.uvs.push(s * w, (i / n) * total);
      }
      const q = i * 2;
      if (i < n) g.indices.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    });
    this.mb.emit(this.material, g, { color: this.paint(name) });
  };

  /** How deep a point of the surface lies in a fold: 0 in the open, 1 where other parts close in on it. */
  #depth(p, n) {
    let sum = 0;
    for (const [h, share] of [[0.04, 0.4], [0.09, 0.35], [0.19, 0.25]]) {
      const d = this.distance([p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h]);
      sum += share * Math.min(1, Math.max(0, 1 - d / h));
    }
    return sum;
  }

  /**
   * Adds the finished figure to a mesh.
   * @param {MeshBuilder} mb
   * @param {readonly [number, number, number]} fold what is left of every colour in the deepest fold
   * @param {number | null} bare tint of what shows where the paint has come off, null: nothing has
   */
  into(mb, fold, bare = null) {
    const parts = this.mb.build();
    if (this.lod === 0) for (const { positions, normals, tints } of parts) {
      const seed = hash32('figure', fold.join());
      for (let v = 0; v * 3 < positions.length; v++) {
        const [p, n] = [positions.subarray(v * 3, v * 3 + 3), normals.subarray(v * 3, v * 3 + 3)];
        const deep = Math.min(1, 1.25 * this.#depth(p, n));
        // Flaking paint, and mud splashed up from the ground.
        const spot = grain(seed, Math.round(p[0] * 16) * 97 + Math.round(p[1] * 16), Math.round(p[2] * 16));
        const mud = Math.max(0, 1 - p[1] / 0.35) * 0.5 * spot;
        const lost = bare === null ? 0 : 0.7 * (1 - deep) * Math.min(1, Math.max(0, (patches(seed, p) - 0.6) / 0.14));
        for (let k = 0; k < 3; k++) {
          const paint = lerp(tints[v * 4 + k], (bare >> (16 - 8 * k)) & 255, lost);
          tints[v * 4 + k] = paint * (1 - deep * (1 - fold[k])) * (1 - 0.17 * spot ** 2) * (1 - mud * (1 - fold[k]));
        }
        tints[v * 4 + 3] *= 1 - 0.65 * deep;
      }
    }
    mb.append(parts);
  }
}
