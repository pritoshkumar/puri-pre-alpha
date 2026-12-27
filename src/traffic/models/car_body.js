// Closed bodies: cars, vans, cabs. A body is given by its silhouette seen from the side, its width by height and by length, and
// how far the middle stands out. That makes three curved sheets: one strip from the front bumper over bonnet, windscreen, roof
// and tail, and two sides with wheel arches and window openings. Lamps, gaps, handles and trim lie on these sheets.

import { add, multiply, normalize, rotationX, rotationY, scale, translation } from '../../shared/mesh_builder.js';
import { PI, Sheet, arc, basis, both, clamp, emitGrid, extrudeX, gridNormals, gridded, lerp, offsetLoop, pipe, profile, rounded, roundedBox, steps, turned, wheel } from '../form.js';
import { INK, garland, hanging, plate, scrapes, strap } from './kit.js';

const DEG = PI / 180;
/** Pieces of a wheel arch by level. */
const ARCH_PIECES = [10, 5, 3];
const MIRROR = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/**
 * @typedef {object} Shape
 * @property {Array<[number, number, number?]>} path silhouette [z, y, rounding] from the lower front edge over the roof to the lower rear edge
 * @property {number} width half the greatest width
 * @property {number[][]} tumble [height, share of the width]
 * @property {number[][]} plan [z, share of the width]
 * @property {number[][]} crown [place in path, metres by which the middle stands out from the silhouette]
 * @property {number} [power] how square the strip is across: 2 round, more is flat with a tight shoulder
 */

export class Shell {
  /** @param {Shape} d @param {number} lod */
  constructor(d, lod) {
    const seg = [3, 2, 0][lod];
    let line = [];
    const marks = [];
    d.path.forEach(([z, y, r = 0], i, all) => {
      const [a, b] = [all[i - 1], all[i + 1]];
      if (!r || !seg || !a || !b) {
        marks.push(line.length);
        line.push([z, y]);
        return;
      }
      const toward = (q) => {
        const l = Math.hypot(q[0] - z, q[1] - y);
        const k = Math.min(r, l * 0.48) / l;
        return [lerp(z, q[0], k), lerp(y, q[1], k)];
      };
      const [p, q] = [toward(a), toward(b)];
      marks.push(line.length + seg / 2);
      for (let k = 0; k <= seg; k++) {
        const t = k / seg;
        line.push([0, 1].map((c) => (1 - t) ** 2 * p[c] + 2 * t * (1 - t) * [z, y][c] + t * t * q[c]));
      }
    });
    let [at, out, crown] = [];
    const measure = () => {
      at = [0];
      for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
      /** Distance of every given point of the path. */
      this.u = marks.map((m) => lerp(at[Math.floor(m)], at[Math.ceil(m)], m % 1));
      crown = profile(d.crown.map(([i, c]) => [this.u[i], c]));
      // Outward direction at every corner of the silhouette, blended in between.
      const side = (i) => [line[i + 1][1] - line[i][1], line[i][0] - line[i + 1][0]].map((v) => v / (at[i + 1] - at[i]));
      out = line.map((_, i) => {
        const a = side(Math.max(0, i - 1));
        const b = side(Math.min(line.length - 2, i));
        const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
        return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
      });
    };
    measure();
    if (lod === 2) {
      // Far away the strip is flat across; the silhouette itself moves out instead.
      line = line.map(([z, y], i) => [z + out[i][0] * crown(at[i]) * 0.85, y + out[i][1] * crown(at[i]) * 0.85]);
      measure();
      crown = () => 0;
    }
    this.lod = lod;
    this.line = line;
    /** Distances along the silhouette at which it bends. */
    this.at = at;
    this.total = at[at.length - 1];
    const tumble = profile(d.tumble);
    const plan = profile(d.plan);
    this.half = (z, y) => d.width * tumble(y) * plan(z);
    const power = d.power ?? 5;
    /** Middle line of the strip without crown: [z, y, outward z, outward y]. */
    this.edge = (u) => {
      let i = 0;
      while (i < at.length - 2 && u > at[i + 1]) i++;
      const t = clamp((u - at[i]) / (at[i + 1] - at[i]), 0, 1);
      const [p, q, m, n] = [line[i], line[i + 1], out[i], out[i + 1]];
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t];
    };
    /** The strip: `u` metres along the silhouette, `v` from -1 to 1 across. */
    this.over = new Sheet((u, v) => {
      const [z, y, nz, ny] = this.edge(u);
      const c = crown(u) * (1 - Math.abs(v) ** power);
      return [v * this.half(z, y), y + ny * c, z + nz * c];
    }, { flip: true, domain: [0, this.total, -1, 1] });
    /** The left side: z and height. */
    this.side = new Sheet((z, y) => [this.half(z, y), y, z], { flip: true, domain: [-4, 4, 0, 4] });
  }

  /** Distance along the silhouette, between two of its points, where it has the height y. */
  level(i, j, y) {
    let [a, b] = [this.u[i], this.u[j]];
    const up = this.edge(b)[1] > this.edge(a)[1];
    for (let k = 0; k < 24; k++) {
      const m = (a + b) / 2;
      if (this.edge(m)[1] < y === up) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }

  /** Lines of the strip between two distances, both ends included. */
  between(a, b) {
    return [a, ...this.at.filter((u) => u > a + 1e-4 && u < b - 1e-4), b];
  }

  /**
   * Lines along which the sheets are cut; whatever is laid on them has to bend there too. Where a line of the side meets the
   * silhouette, the strip gets a line as well, so that both sheets share their edge points.
   */
  cuts(vs, zs, ys) {
    const extra = [];
    this.line.slice(1).forEach((b, i) => {
      const a = this.line[i];
      const w = [a, b].map(([z, y]) => this.half(z, y));
      [zs, ys].forEach((lines, k) => {
        for (const at of lines) {
          const t = (at - a[k]) / (b[k] - a[k]);
          if (!(t > 1e-3 && t < 1 - 1e-3)) continue;
          const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
          if (Math.abs(this.half(...p) - lerp(w[0], w[1], t)) > 4e-4) extra.push([lerp(this.at[i], this.at[i + 1], t), p]);
        }
      });
    });
    const all = this.at.map((u, i) => [u, this.line[i]]).concat(extra).sort((a, b) => a[0] - b[0]);
    Object.assign(this, { vs, zs, ys, at: all.map(([u]) => u), line: all.map(([, p]) => p) });
  }

  /**
   * Draw a stretch of the strip from distance a to b, with openings if any.
   * @param {{material?: string, holes?: number[][][], color?: number, tint?: any, back?: any}} [o]
   */
  strip(mb, a, b, { material = 'car_paint', holes = [], back = null, ...rest } = {}) {
    if (!holes.length) return this.over.grid(mb, material, this.between(a, b), this.vs, { ...rest, back: back && { ...back, hem: false } });
    const ring = [[a, -1], [b, -1], [b, 1], [a, 1]];
    return this.over.trim(mb, material, [ring, ...holes], this.at.filter((u) => u > a && u < b), this.vs.slice(1, -1), { ...rest, back: back && { ...back, holes: true } });
  }

  /** Points on the left side with a bend at every cut, so that a line stays on the facets. */
  onSide(points) {
    return gridded(points, this.zs, this.ys, false);
  }

  onStrip(points) {
    return gridded(points, this.at, this.vs, false);
  }

  /** The left side with its window openings. */
  flank(mb, arches, holes, { tint = null, back = null } = {}) {
    return this.side.trim(mb, 'car_paint', [this.outline(arches), ...holes], this.zs, this.ys, { tint, back: back && { ...back, holes: true } });
  }

  /**
   * Pane in an opening of the strip or of the left side. Near: something to look through, set back, in a rubber seal. Further
   * away: dark glass that fills the opening.
   */
  pane(mb, which, ring, { seal = 0.016, color } = {}) {
    const sheet = this[which];
    const [us, vs] = which === 'over' ? [this.at, this.vs] : [this.zs, this.ys];
    if (this.lod > 0) return sheet.trim(mb, 'glass', [ring], us, vs, {});
    sheet.trim(mb, 'glass_clear', [ring], us, vs, { lift: -0.01, color });
    // The seal lies on the sheet beside the opening, so that its open underside is never seen through the glass.
    if (seal) {
      const ccw = ring.reduce((t, p, i) => t + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0) > 0;
      sheet.bead(mb, 'rubber', gridded(offsetLoop(ccw ? ring : ring.slice().reverse(), seal * 0.55), us, vs), seal, 0.006, { seg: 2 });
    }
    return mb;
  }

  /** Lens or panel laid on the strip or on the left side; near with a dark surround if `rim` is given. */
  inlay(mb, which, ring, material, color, { lift = [0.004, 0.006, 0.012][this.lod], rim = null, width = 0.012 } = {}) {
    const sheet = this[which];
    const [us, vs] = which === 'over' ? [this.at, this.vs] : [this.zs, this.ys];
    const near = this.lod === 0;
    sheet.trim(mb, material, [ring], us, vs, { lift, color, skirt: near && rim === null ? lift + 0.0005 : 0 });
    if (near && rim !== null) sheet.bead(mb, 'plastic', gridded(ring, us, vs), width, lift + 0.003, { color: rim });
    return mb;
  }

  /** Painted or stuck line on the left side. */
  stripe(mb, points, width, color, { lift = 0.0035, material = 'metal_painted' } = {}) {
    return this.side.line(mb, material, this.onSide(points), width, { lift, color });
  }

  /** Gap between two panels: a dark line. */
  gap(mb, points, width = 0.008) {
    return this.side.line(mb, 'interior_dark', this.onSide(points), width, { lift: 0.0055, color: 0x2a2a2a });
  }

  /** Scrapes on the sides, not the same left and right: [side, z, y, z, y, width], side 1 is the left one. */
  scraped(mb, marks) {
    both(mb, (_mb, s) => scrapes(mb, this.side, this.zs, this.ys, marks.filter((m) => m[0] === s).map((m) => m.slice(1))));
  }

  /** Outline of a side: the silhouette, below it the sill with the wheel arches. @param {Array<{z: number, y: number, r: number}>} arches from the rear */
  outline(arches, n = ARCH_PIECES[this.lod]) {
    const sill = this.line[this.line.length - 1][1];
    return [...this.line, ...arches.flatMap(({ z, y, r }) => {
      const a = Math.asin(clamp((sill - y) / r, -1, 1));
      return arc(z, y, r, PI - a, a, n);
    })];
  }
}

/** Straight-sided ring in a parameter plane with rounded corners. */
export const opening = (points, r, lod = 0) => (lod === 2 ? points : rounded(points, r, lod === 0 ? 3 : 1));

/**
 * Hollow round a wheel on the left, open to the outside, from the inner wall x0 to the body side.
 * @param {number | null} [cover] colour of what covers it in the cabin
 */
export function wheelHouse(mb, shell, { z, y, r }, x0, cover = null) {
  const n = ARCH_PIECES[shell.lod];
  const sill = shell.line[shell.line.length - 1][1];
  const angle = (q, low) => Math.asin(clamp((low - y) / q, -1, 1));
  const a = angle(r, sill);
  // Near, a rolled lip leads from the edge of the body to the hollow and hides the edge of the lining.
  const lip = shell.lod === 0 ? 0.008 : 0;
  const at = (x, q, w) => [x, y + q * Math.sin(w), z + q * Math.cos(w)];
  const P = steps(a, PI - a, n).map((w) => {
    const x = shell.half(z + r * Math.cos(w), y + r * Math.sin(w));
    return lip ? [at(x0, r - lip, w), at(x - 0.012, r - lip, w), at(x, r, w)] : [at(x0, r, w), at(x - 0.001, r, w)];
  });
  emitGrid(mb, 'interior_dark', P, gridNormals(P), { ao: (_i, j) => (j ? 0.45 : 0.2) });
  mb.face('interior_dark', steps(PI - a, a, n).map((w) => at(x0, r - lip, w)), { ao: 0.25 });
  if (cover === null) return;
  const q = r + 0.012;
  const b = angle(q, sill + 0.012);
  const C = steps(b, PI - b, n).map((w) => [x0 - 0.012, shell.half(z + q * Math.cos(w), y + q * Math.sin(w)) - 0.036].map((x) => at(x, q, w)));
  emitGrid(mb, 'interior_dark', C, gridNormals(C, { flip: true }), { flip: true, color: cover, ao: 0.5 });
  mb.face('interior_dark', steps(b, PI - b, n).map((w) => at(x0 - 0.012, q, w)), { color: cover, ao: 0.45 });
}

/**
 * Wheels of a car. Near: two front wheels that steer and roll, the rear pair in one; otherwise part of the body.
 * @param {{front: number, rear: number, r: number, x: number, wheel: object}} o x: middle of the tyres
 */
export function wheels(rig, lod, { front, rear, r, x, wheel: spec }) {
  const s = { r, oneSided: true, ...spec };
  const put = (mb, side, z) => mb.within(side > 0 ? translation(x, r, z) : multiply(translation(-x, r, z), MIRROR), () => wheel(mb, s, lod));
  for (const side of [1, -1]) {
    const mb = lod === 0 ? rig.node(side > 0 ? 'front_left' : 'front_right', {
      pivot: [side * x, r, front],
      solve: ({ steer = 0, front: roll = 0 }) => multiply(rotationY(steer), rotationX(roll)),
    }) : rig.body;
    put(mb, side, front);
  }
  const mb = lod === 0 ? rig.node('rear', { pivot: [0, r, rear], drive: 'rear' }) : rig.body;
  for (const side of [1, -1]) put(mb, side, rear);
}

// --- whole passenger bodies ------------------------------------------------------------------------------------------

/**
 * Painted shell with its panes, lining, wheel houses and underside.
 * @param {Shell} shell
 * @param {object} d
 * @param {{path: [number, number], ring: number[][], seal?: number}} d.screen windscreen: between which points of the path, and its
 *   outline as [metres from the first (positive) or the second point (negative), v]
 * @param {{path: [number, number], ring: number[][], seal?: number}} d.back rear window, given in the same way
 * @param {number[][][]} d.windows side windows [z, y] from the front; far away one pane from the first to the last
 * @param {Array<{z: number, y: number, r: number}>} d.arches from the rear
 * @param {number} d.sill height to which the strip is lined inside below the rear window
 * @param {any} d.tint @param {number} [d.lining] colour inside @param {number} [d.roof] colour of the headliner
 * @param {number[][][]} [d.pillars] black strips between the windows
 */
export function carShell(mb, shell, { screen, back, windows, arches, sill, tint, lining: tone = 0xa39a8a, roof = 0xc4bfb2, pillars = [], corner = 0.05, inner = 0.5 }) {
  const { u, lod, total } = shell;
  const near = lod === 0;
  const hole = ({ path: [a, b], ring, r = 0.06 }) => opening(ring.map(([d, v]) => [d > 0 ? u[a] + d : u[b] + d, v]), r, lod);
  const [front, rear] = [hole(screen), back && hole(back)];
  const lining = near ? { material: 'plastic', color: tone, depth: 0.03, ao: 0.55, hem: 0x222326, hemMaterial: 'plastic' } : null;
  const o = { tint: near ? tint : null };
  const [a, b] = screen.path;
  // One sees a little of the underside of the bonnet over the dashboard.
  const cowl = near ? u[a] - 0.12 : u[a];
  shell.strip(mb, 0, cowl, o);
  if (near) {
    shell.strip(mb, cowl, u[a], { ...o, back: { ...lining, color: 0x3a3b3d } });
    const board = shell.vs.filter((v) => Math.abs(v) < 1).map((v) => {
      const [x, y, z] = shell.over.point(u[a] - 0.09, v, -0.012);
      return [[x, y - 0.14, z], [x, y, z]];
    });
    emitGrid(mb, 'plastic', board, gridNormals(board, { flip: true }), { flip: true, color: 0x2c2d2f, ao: 0.5 });
  }
  shell.strip(mb, u[a], u[b], { ...o, back: lining, holes: [front] });
  if (back) {
    const [c, d] = back.path;
    if (c !== b) shell.strip(mb, u[b], u[c], { ...o, back: lining && { ...lining, color: roof } });
    shell.strip(mb, u[c], u[d], { ...o, back: lining, holes: [rear] });
    const low = near ? shell.level(d, u.length - 2, sill) : u[d];
    if (near) shell.strip(mb, u[d], low, { ...o, back: lining });
    shell.strip(mb, low, total, o);
    shell.pane(mb, 'over', rear, { seal: back.seal ?? 0.014 });
  } else shell.strip(mb, u[b], total, { ...o, back: lining && { ...lining, color: roof } });
  shell.pane(mb, 'over', front, { seal: screen.seal });
  const [first, last] = [windows[0], windows[windows.length - 1]];
  const panes = lod === 2 ? [[first[0], last[1], last[2], first[3]]] : windows.map((w) => opening(w, near ? corner : corner * 0.6, lod));
  both(mb, () => {
    shell.flank(mb, lod === 2 ? [] : arches, panes, { ...o, back: lining });
    for (const p of panes) shell.pane(mb, 'side', p, { seal: 0.013 });
    if (lod === 2) return;
    for (const w of arches) wheelHouse(mb, shell, w, inner, near ? 0x8a8278 : null);
    for (const p of pillars) shell.inlay(mb, 'side', p, 'plastic', 0x2a2b2d, { lift: near ? 0.0025 : 0.005 });
  });
  underside(mb, shell, arches, inner);
}

/** Dark plate under the body, narrower between the wheels. */
export function underside(mb, shell, arches, inner) {
  const y = shell.line[shell.line.length - 1][1] + 0.004;
  const [z0, z1] = [shell.line[shell.line.length - 1][0] + 0.03, shell.line[0][0] - 0.03];
  const [rear, front] = [arches[0], arches[arches.length - 1]];
  const w = shell.half((rear.z + front.z) / 2, y) - (shell.lod === 2 ? 0.05 : 0.02);
  const faces = shell.lod === 0 ? undefined : 'xXYzZ';
  mb.box('interior_dark', -w, y, rear.z + rear.r + 0.012, w, y + 0.05, front.z - front.r - 0.012, { faces, ao: 0.35, color: 0x9a948a });
  for (const [a, b] of [[z0, rear.z + rear.r + 0.012], [front.z - front.r - 0.012, z1]]) mb.box('interior_dark', -inner + 0.005, y, a, inner - 0.005, y + 0.03, b, { faces: shell.lod === 2 ? 'xXY' : faces, ao: 0.3 });
}

/**
 * What makes a side a side with doors, near only: gaps, handles, mirror, indicator, rolled arch edges, mud flaps.
 * @param {{gaps: number[][][], handles: number[][], mirror: object, indicator?: number[], arches: object[], paint?: number, lip?: number}} d
 */
export function doors(mb, shell, { gaps, handles, mirror, indicator, arches, paint = 0x1d1e20, material = 'plastic', lip = 0.026 }) {
  const { side, half } = shell;
  both(mb, () => {
    for (const g of gaps) shell.gap(mb, g);
    for (const [z, y] of handles) handle(mb, side, z, y, { color: paint, material });
    const [z, y] = mirror.at;
    wingMirror(mb, [half(z, y) - 0.004, y, z], { color: paint, material, ...mirror });
    if (indicator) side.bead(mb, 'plastic', shell.onSide([indicator, [indicator[0] - 0.045, indicator[1]]]), 0.022, 0.006, { closed: false, color: INK.amber });
    for (const a of arches) {
      const n = 11;
      const ring = arc(a.z, a.y, a.r + lip * 0.45, 0.05, PI - 0.05, n);
      side.bead(mb, 'car_paint', shell.onSide(ring), lip, 0.008, { closed: false, color: 0xe9e9e9 });
      mb.box('rubber', half(a.z, 0.4) - 0.21, a.y - 0.155, a.z - a.r - 0.012, half(a.z, 0.4) - 0.04, a.y + 0.02, a.z - a.r - 0.004, { ao: 0.7, color: 0xe6ddcf });
    }
  });
}

/** Lines of the bonnet, boot lid or hatch: [i, metres, v] on the strip. */
export function lidLines(mb, shell, lines) {
  for (const points of lines) shell.over.line(mb, 'interior_dark', shell.onStrip(points.map(([i, d, v]) => [shell.u[i] + d, v])), 0.007, { lift: 0.003, color: 0x2a2a2a });
}

/** Mirror inside with a garland, sun visors and a small figure on the dashboard. */
export function cabinCharms(mb, { mirror: [x, y, z], visors: [vy, vz], figure }) {
  mb.within(translation(x, y, z), () => {
    roundedBox(mb, 'plastic', -0.11, -0.03, -0.012, 0.11, 0.03, 0.02, 0.012, { color: 0x232426 });
    mb.box('metal_bare', -0.095, -0.02, -0.0145, 0.095, 0.02, -0.012, { faces: 'Z', color: 0xdfe5ea });
  });
  garland(mb, hanging([x + 0.05, y - 0.03, z - 0.005], [x - 0.05, y - 0.03, z - 0.005], 0.13, 16), 0.009, [INK.marigold, INK.yellow], { material: 'plastic' });
  for (const s of [-1, 1]) roundedBox(mb, 'plastic', s * 0.34 - 0.16, vy, vz, s * 0.34 + 0.16, vy + 0.015, vz + 0.14, 0.006, { color: 0xb5afa2 });
  if (!figure) return;
  const [fx, fy, fz] = figure;
  roundedBox(mb, 'plastic', fx - 0.04, fy, fz - 0.04, fx + 0.04, fy + 0.01, fz + 0.04, 0.004, { color: 0x7a2a2a });
  turned(mb, 'metal_painted', [fx, fy + 0.01, fz], [0, 1, 0], [[0.022, 0], [0.026, 0.02], [0.012, 0.045], [0.014, 0.058], [0, 0.072]], 8, { smooth: true, color: 0xc79a35 });
}

/** Floor, foot space, tunnel with gear lever. @param {{y: number, half: number, z: [number, number], wall: [number, number, number]}} d wall: [half width, z, y] of the bulkhead's top */
export function cabinFloor(mb, { y, half, z: [z0, z1], wall: [w, wz, wy], lever, tunnel = 0.12 }) {
  mb.box('interior_dark', -half, y - 0.02, z0, half, y, z1, { faces: 'yzZ', color: 0x9a9184, ao: 0.45 });
  mb.quad('interior_dark', [w, y, z1], [-w, y, z1], [-w, wy, wz], [w, wy, wz], { ao: 0.35, color: 0x8a8278 });
  if (!lever) return;
  const [ly, lz] = lever;
  if (tunnel) mb.box('interior_dark', -0.13, y, z0 + 0.36, 0.13, y + tunnel, z1 + 0.04, { faces: 'xXyZ', color: 0x6d675e, ao: 0.5 });
  mb.tube('plastic', [[0, y + tunnel, lz + 0.06], [0.005, ly, lz]], [0.03, 0.009], 6, { color: 0x2a2b2d });
  turned(mb, 'plastic', [0.005, ly, lz], [0, 1, 0], [[0.012, 0], [0.024, 0.015], [0.022, 0.04], [0, 0.048]], 8, { smooth: true, color: 0x1d1e20 });
}

/** The four wheels, far away as part of the body and a little further out, because there are no arches. */
export function carWheels(rig, lod, { front, rear, r, x, wheel: spec }) {
  if (lod < 2) return wheels(rig, lod, { front, rear, r, x, wheel: spec });
  return both(rig.body, (mb) => {
    for (const z of [front, rear]) mb.within(translation(x + 0.036, r, z), () => wheel(mb, { r, ...spec, oneSided: true }, 2));
  });
}

// --- inside ----------------------------------------------------------------------------------------------------------

/**
 * Steering wheel whose rim runs through both hands, column and stalks.
 * @param {number[][]} hands @param {{tilt?: number, r?: number, foot: number[]}} o tilt: degrees from upright; foot: lower end of the column
 */
export function steeringWheel(rig, hands, { tilt = 25, r = 0.175, foot, color = 0x26272a }) {
  const [c, s] = [Math.cos(tilt * DEG), Math.sin(tilt * DEG)];
  const half = Math.abs(hands[0][0] - hands[1][0]) / 2;
  const down = Math.sqrt(Math.max(0, r * r - half * half));
  const middle = scale(add(hands[0], hands[1]), 0.5);
  const centre = [middle[0], middle[1] - c * down, middle[2] - s * down];
  const axis = [0, s, -c]; // towards the driver
  const mb = rig.node('steering', { pivot: centre, axis, drive: 'steer', ratio: 3 });
  mb.within(basis(centre, axis), () => {
    const rim = steps(0, 2 * PI, 18).map((a) => [Math.cos(a) * r, Math.sin(a) * r, 0]);
    mb.tube('plastic', rim, 0.0125, 6, { color });
    turned(mb, 'plastic', [0, 0, -0.03], [0, 0, 1], [[0.05, 0], [0.056, 0.018], [0.035, 0.03], [0, 0.032]], 10, { color, smooth: true });
    for (const a of [0, PI, -PI / 2]) strap(mb, 'plastic', [Math.cos(a) * 0.04, Math.sin(a) * 0.04, -0.014], [Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97, -0.002], 0.026, 0.01, { color, up: [0, 0, 1] });
  });
  const back = add(centre, scale(axis, -0.035));
  mbColumn(rig.body, back, foot);
  return centre;
}

function mbColumn(mb, a, b) {
  mb.tube('plastic', [a, b], 0.032, 8, { color: 0x2e2f32, caps: true, ao: 0.8 });
  for (const s of [-1, 1]) mb.tube('plastic', [add(a, [0, 0, 0.02]), add(a, [s * 0.15, 0.02, 0.02])], [0.008, 0.0055], 4, { color: 0x1f2022, caps: true });
}

/** Car seat: cushion top at `at`, backrest leaning by `lean` (radians), headrest. */
export function seat(mb, [x, y, z], { w = 0.46, lean = 0.3, color = 0x8a8270, trim = 0x5d584d, high = 0.56, head = true, deep = 0.5 }) {
  roundedBox(mb, 'fabric', x - w / 2, y - 0.16, z - 0.14, x + w / 2, y - 0.004, z - 0.14 + deep, 0.045, { color, aoBottom: 0.4 });
  mb.box('interior_dark', x - w * 0.4, y - 0.3, z - 0.1, x + w * 0.4, y - 0.15, z + deep - 0.22, { color: 0x505050, faces: 'xXzZ', ao: 0.5 });
  mb.within(multiply(translation(x, y - 0.03, z - 0.13), rotationX(-lean)), () => {
    roundedBox(mb, 'fabric', -w / 2, 0, -0.12, w / 2, high, 0, 0.045, { color, aoBottom: 0.5 });
    if (!head) return;
    roundedBox(mb, 'fabric', -0.125, high + 0.05, -0.1, 0.125, high + 0.2, -0.015, 0.035, { color: trim });
    for (const s of [-1, 1]) mb.tube('metal_bare', [[s * 0.05, high - 0.01, -0.055], [s * 0.05, high + 0.07, -0.055]], 0.006, 4, { color: INK.steel });
  });
}

/** Bench across the vehicle: cushion top at y, backrest behind z. */
export function bench(mb, y, z, half, { lean = 0.3, color = 0x8a8270, high = 0.55, deep = 0.48, heads = 0 }) {
  roundedBox(mb, 'fabric', -half, y - 0.16, z - 0.12, half, y - 0.004, z - 0.12 + deep, 0.045, { color, aoBottom: 0.4 });
  mb.box('interior_dark', -half + 0.02, y - 0.32, z - 0.12, half - 0.02, y - 0.13, z + deep - 0.18, { color: 0x505050, faces: 'z', ao: 0.4 });
  mb.within(multiply(translation(0, y - 0.03, z - 0.11), rotationX(-lean)), () => {
    roundedBox(mb, 'fabric', -half, 0, -0.11, half, high, 0, 0.045, { color, aoBottom: 0.5 });
    for (let i = 0; i < heads; i++) {
      const x = heads === 1 ? 0 : lerp(-half * 0.55, half * 0.55, i / (heads - 1));
      roundedBox(mb, 'fabric', x - 0.12, high + 0.01, -0.09, x + 0.12, high + 0.13, -0.015, 0.03, { color: 0x5d584d });
    }
  });
}

/** Dark plate behind the last bench or the floor, as wide as the body: half widths by z, from the front to the rear. */
export function plateBehind(mb, y, halves) {
  mb.face('interior_dark', [...halves.map(([z, w]) => [w, y, z]), ...halves.map(([z, w]) => [-w, y, z]).reverse()], { color: 0x6b6b6b, ao: 0.4 });
}

/** Dashboard from a side outline [z, y] (counter-clockwise), with a hood over the instruments and air outlets. */
export function dashboard(mb, ring, half, { color = 0x3d3e40, dial = null } = {}) {
  extrudeX(mb, 'plastic', ring, -half, half, { color, ao: 0.85 });
  if (!dial) return;
  const [x, y, z] = dial;
  mb.within(translation(x, y, z), () => {
    roundedBox(mb, 'plastic', -0.15, -0.05, -0.02, 0.15, 0.06, 0.16, 0.03, { color });
    for (const s of [-1, 1]) turned(mb, 'glass', [s * 0.055, 0.005, -0.0228], [0, 0, -1], [[0.045, 0], [0, 0.001]], 10, {});
  });
  for (const px of [x, -x * 0.15, -x, -x * 1.9].filter((v) => Math.abs(v) < half - 0.08)) mb.box('interior_dark', px - 0.055, y - 0.09, z - 0.02, px + 0.055, y - 0.055, z + 0.06, { faces: 'xXyYZ', color: 0x707070 });
}

/** Pads under the soles of the driver. */
export function pedals(mb, feet, { from = 0.12 } = {}) {
  const [a, b] = feet;
  const xs = [a[0], lerp(a[0], b[0], 0.45), b[0]];
  for (const x of xs) {
    mb.within(multiply(translation(x, a[1] - 0.012, a[2]), rotationX(-24 * DEG)), () => mb.box('rubber', -0.028, -0.008, -0.04, 0.028, 0.004, 0.04, {}));
    mb.tube('metal_painted', [[x, a[1] - 0.018, a[2] + 0.01], [x, a[1] + 0.02, a[2] + from]], 0.006, 4, { color: 0x222222 });
  }
}

// --- outside ---------------------------------------------------------------------------------------------------------

/** Door handle on the left side sheet; call inside both(). */
export function handle(mb, sheet, z, y, { color = 0x1d1e20, material = 'plastic', w = 0.13 } = {}) {
  mb.within(sheet.place(z, y, 0), () => {
    // Local x runs along the vehicle.
    mb.box('interior_dark', -w * 0.42, -0.02, 0, w * 0.42, 0.012, 0.0025, { faces: 'z', color: 0x505050 });
    roundedBox(mb, material, -w / 2, -0.004, 0.004, w / 2, 0.02, 0.024, 0.008, { color });
  });
}

/** Wing mirror on the left; call inside both(). `at`: foot on the body. */
export function wingMirror(mb, [x, y, z], { reach = 0.08, w = 0.15, h = 0.1, color = 0x1d1e20, material = 'plastic', stalk = false } = {}) {
  const c = [x + reach + w / 2 - 0.02, y + h * 0.45, z];
  if (stalk) pipe(mb, 'metal_painted', [[x - 0.01, y - 0.05, z + 0.02], [x + reach * 0.6, y - 0.02, z + 0.03], [c[0], c[1], z + 0.02]], 0.0075, { segs: 4, color: 0x1d1e20 });
  else mb.within(translation(x - 0.015, y, z), () => mb.box(material, 0, -0.012, -0.012, reach + 0.03, 0.03, 0.045, { color }));
  roundedBox(mb, material, c[0] - w / 2, c[1] - h / 2, z - 0.012, c[0] + w / 2, c[1] + h / 2, z + 0.055, 0.02, { color });
  mb.box('metal_bare', c[0] - w / 2 + 0.02, c[1] - h / 2 + 0.02, z - 0.0145, c[0] + w / 2 - 0.02, c[1] + h / 2 - 0.02, z - 0.012, { color: 0xe3e9ee, faces: 'xXyYZ' });
}

/** Pair of wing mirrors further off: a small box, far away a thin leaf. */
export const plainMirrors = (mb, lod, [x0, y0, z0], [x1, y1, z1], color, material = 'plastic') => both(mb, () => mb.box(material, x0, y0, z0, x1, y1, lod === 2 ? z0 + 0.0005 : z1, { color, faces: lod === 2 ? 'zZ' : 'xXyYzZ' }));

/** Wiper resting on a screen: from its pivot to the tip, both as (u, v) on the sheet. */
export function wiper(mb, sheet, pivot, tip) {
  const [a, b] = [sheet.point(...pivot, 0.012), sheet.point(...tip, 0.016)];
  const middle = add(sheet.point((pivot[0] + tip[0]) / 2, (pivot[1] + tip[1]) / 2, 0.02), [0, 0, 0]);
  mb.tube('metal_painted', [a, middle, b], [0.007, 0.0045, 0.003], 4, { color: 0x17181a });
  const blade = [0.35, 1.12].map((t) => sheet.point(lerp(pivot[0], tip[0], t), lerp(pivot[1], tip[1], t), 0.006));
  mb.tube('rubber', blade, 0.0055, 4, { caps: true });
  turned(mb, 'metal_painted', sheet.point(...pivot, 0), sheet.normal(...pivot), [[0.016, -0.004], [0.013, 0.018], [0, 0.02]], 6, { color: 0x17181a });
}

/** Blank plate in a frame, upright, on the strip at (u, 0). */
export function platesOn(mb, sheet, u, w, h, color, lod, { out = 0.008, v = 0 } = {}) {
  const n = sheet.normal(u, v);
  const flat = normalize([0, n[1] * 0.35, n[2]]);
  plate(mb, basis(add(sheet.point(u, v), scale(flat, out)), flat), w, h, color, lod);
}
