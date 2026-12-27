// The body sheets of the saloon: the closed body of car_body.js with corners that go round. There the strip over the car and its
// two sides meet in an edge all along the silhouette; here the nose and the tail are bowed enough to run into the sides, and both
// sheets share their direction where they meet, so that lamps and bumpers can go round the corners in one piece.
// For the saloon only: the other cars are drawn with Shell as it is.

import { Sheet, clamp, emitGrid, gridNormals, gridded, loft, profile, ringAround, turnedZ } from '../form.js';
import { Shell } from './car_body.js';

const area = (ring) => ring.reduce((t, p, i) => t + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0);
const ccw = (ring) => (area(ring) > 0 ? ring : ring.slice().reverse());

export class SaloonShell extends Shell {
  /**
   * @param {import('./car_body.js').Shape & {square: number[][], relief: (z: number, y: number) => number}} d
   *   square: [place in path, how square the strip is across there]; relief: metres by which a side stands out further
   */
  constructor(d, lod) {
    super(d, lod);
    const { half, edge } = this;
    this.half = (z, y) => half(z, y) + d.relief(z, y);
    if (lod < 2) {
      const crown = profile(d.crown.map(([i, c]) => [this.u[i], c]));
      const square = profile(d.square.map(([i, p]) => [this.u[i], p]));
      this.over.at = (u, v) => {
        const [z, y, nz, ny] = edge(u);
        const c = crown(u) * (1 - Math.abs(v) ** square(u));
        return [v * this.half(z, y), y + ny * c, z + nz * c];
      };
    }
    const across = (u, v) => Sheet.prototype.normal.call(this.over, u, v);
    const along = (z, y) => Sheet.prototype.normal.call(this.side, z, y);
    /** Direction on the shared edge of the left side: the mean of both sheets. */
    const corner = (u) => {
      const [z, y] = edge(u);
      const [a, b] = [across(u, 1), along(z, y)];
      const n = a.map((q, k) => q + b[k]);
      const l = Math.hypot(...n);
      return n.map((q) => q / l);
    };
    this.over.normal = (u, v) => {
      if (Math.abs(v) < 1 - 1e-6) return across(u, v);
      const [x, y, z] = corner(clamp(u, 0, this.total));
      return [Math.sign(v) * x, y, z];
    };
    this.side.normal = (z, y) => {
      const u = this.onEdge(z, y);
      return u === null ? along(z, y) : corner(u);
    };
    /** Openings in the bumper, near only. @type {number[][][]} */
    this.mouths = [];
  }

  /** Distance along the silhouette of a point of the side that lies on it, otherwise null. */
  onEdge(z, y) {
    const { line, at } = this;
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const [p, q] = [b[0] - a[0], b[1] - a[1]];
      const l = p * p + q * q;
      const t = ((z - a[0]) * p + (y - a[1]) * q) / l;
      if (t < -1e-4 || t > 1 + 1e-4) continue;
      if (Math.abs((z - a[0]) * q - (y - a[1]) * p) < 2e-5 * Math.sqrt(l)) return at[i] + clamp(t, 0, 1) * (at[i + 1] - at[i]);
    }
    return null;
  }

  strip(mb, a, b, o = {}) {
    return super.strip(mb, a, b, a === 0 && this.mouths.length ? { ...o, holes: this.mouths } : o);
  }

  /** Points of the side on the silhouette between two distances, from a to b. */
  rim(a, b) {
    return this.between(a, b).map((u) => this.edge(u).slice(0, 2));
  }

  /**
   * Lens that goes round a corner in one piece.
   * @param {[number, number]} ends where on the silhouette it crosses the corner
   * @param {number[][]} inner the rest of its outline on the strip [u, v], v > 0, from the second end back to the first
   * @param {number[][]} outer the rest of its outline on the side [z, y], from the second end back to the first
   */
  wrap(mb, [a, b], inner, outer, material, color, { lift = [0.004, 0.006, 0.012][this.lod], rim = null, width = 0.01 } = {}) {
    const near = this.lod === 0;
    const over = [[a, 1], [b, 1], ...inner];
    const side = [...this.rim(a, b), ...outer];
    const o = { lift, color, skirt: near && rim === null ? lift + 0.0005 : 0 };
    for (const s of [-1, 1]) this.over.trim(mb, material, [ccw(over.map(([u, v]) => [u, v * s]))], this.at, this.vs, o);
    this.mirrored(mb, () => this.side.trim(mb, material, [ccw(side)], this.zs, this.ys, o));
    if (!near || rim === null) return;
    const band = { color: rim, lift: lift + 0.002 };
    for (const s of [-1, 1]) this.over.line(mb, 'plastic', this.onStrip([[b, 1], ...inner, [a, 1]].map(([u, v]) => [u, v * s])), width, band);
    const [p, q] = [this.edge(b), this.edge(a)];
    this.mirrored(mb, () => this.side.line(mb, 'plastic', this.onSide([[p[0], p[1]], ...outer, [q[0], q[1]]]), width, band));
  }

  /** On the left side and its mirror image on the right. */
  mirrored(mb, fn) {
    fn();
    mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], fn);
  }

  /** Hollow behind an opening of the strip: its walls and its dark floor. */
  pocket(mb, ring, depth, { wall = 0x2c2d2f, floor = 0x707070 } = {}) {
    const loop = gridded(ccw(ring), this.at, this.vs);
    const P = [0, 0.4 * depth, depth].map((d) => [...loop, loop[0]].map(([u, v]) => this.over.point(u, v, -d)));
    emitGrid(mb, 'plastic', P, gridNormals(P, { closeCols: true }), { color: wall, ao: (i) => [1, 0.8, 0.5][i] });
    this.over.trim(mb, 'interior_dark', [ring], this.at, this.vs, { lift: -depth, color: floor, ao: 0.7 });
  }
}

/** Round lamp set into a lens or a hollow: a bright edge and a bowl that is lower inside. Local z where it shines. */
export function bowl(mb, m, r, color = 0xf2f5f6) {
  mb.within(m, () => turnedZ(mb, 'metal_bare', [0, 0, 0], [[r, 0], [r * 0.93, 0.006], [r * 0.52, 0.0015], [0, 0.004]], 10, { smooth: true, color, aosAlong: [1, 1, 0.75, 1] }));
}

/** Wing mirror on the left: a shell that narrows ahead on a dark foot; call it for both sides. `at`: foot on the body, `end`: x of its outer end. */
export function mirrorPod(mb, [x, y, z], end, h, color) {
  const w = end - x - 0.022;
  const c = [end - w / 2, y + h * 0.5];
  const ring = (kx, ky, d, dy = 0) => ringAround([c[0] - (1 - kx) * w * 0.2, c[1] + dy, z + d], [(kx * w) / 2, 0, 0], [0, (ky * h) / 2, 0], 10, 3);
  loft(mb, 'car_paint', [ring(1, 1, -0.012), ring(0.98, 0.98, 0.022), ring(0.66, 0.6, 0.074, -0.004)], { caps: 'end', color });
  mb.face('metal_bare', ring(1, 1, -0.012).reverse(), { color: 0xe3e9ee, ao: 0.9 });
  mb.box('plastic', x - 0.015, y - 0.014, z - 0.004, c[0] - w * 0.12, y + 0.02, z + 0.046, { color: 0x232426 });
}
