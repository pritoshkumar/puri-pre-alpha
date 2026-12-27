// What makes a pressed-steel body of today out of the plain sheets of car_body.js: creases and hollows in the sides, corners
// that run on without an edge from the front into the wing, lamps with something behind their pane that reach round such a corner,
// covered and cast wheels, mirrors, a lip over the rear window. Generic shapes: no maker's badge, no lettering.

import { add, multiply, normalize, rotationX, rotationY, scale, translation } from '../../shared/mesh_builder.js';
import { PI, arc, clamp, emitGrid, gridNormals, gridded, lerp, loft, offsetLoop, ringAround, smooth, steps, turnedX, turnedZ } from '../form.js';
import { Shell } from './car_body.js';
import { INK } from './kit.js';

const MIRROR = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const DARK = 0x1d1e20;

/** 1 at `at`, falling to 0 at `below` and `above` metres from it with a sharp ridge: how a crease in a door catches the light. */
export const crease = (y, at, below, above) => {
  const t = y < at ? (at - y) / below : (y - at) / above;
  return t >= 1 ? 0 : (1 - t) ** 2;
};
/** 1 between a and b, falling to 0 within `soft` metres outside. */
export const within = (v, a, b, soft) => smooth((v - a) / soft + 1) * smooth((b - v) / soft + 1);

/**
 * Shell whose sides are pressed into shape. Where a side meets the strip over the middle both
 * have the same normals, so the corner is round to the eye without a triangle more.
 */
export class PressedShell extends Shell {
  /**
   * @param {import('./car_body.js').Shape & {press?: (z: number, y: number) => number}} d
   *   press: metres that the side stands out at a place
   */
  constructor(d, lod) {
    super(d, lod);
    if (d.press && lod < 2) {
      const plain = this.half;
      this.half = (z, y) => plain(z, y) + d.press(z, y);
    }
    if (lod === 2) return; // so few corners would carry the bend over the whole front
    const strip = this.over.normal.bind(this.over);
    const flank = this.side.normal.bind(this.side);
    const corner = (u, z, y) => normalize(add(strip(u, 1), flank(z, y)));
    this.over.normal = (u, v) => {
      if (Math.abs(v) < 1 - 1e-6) return strip(u, v);
      const [z, y] = this.edge(u);
      const n = corner(u, z, y);
      return v > 0 ? n : [-n[0], n[1], n[2]];
    };
    this.side.normal = (z, y) => {
      const u = this.onEdge(z, y);
      return u === null ? flank(z, y) : corner(u, z, y);
    };
  }

  /** As in Shell, but the rubber reaches a little over the edge of the opening, so that no paint shows as a bright line inside it. */
  pane(mb, which, ring, { seal = 0.016, color } = {}) {
    if (this.lod > 0) return super.pane(mb, which, ring, { seal, color });
    super.pane(mb, which, ring, { seal: 0, color });
    const sheet = this[which];
    const [us, vs] = which === 'over' ? [this.at, this.vs] : [this.zs, this.ys];
    const ccw = ring.reduce((t, p, i) => t + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0) > 0;
    // Across the strip one unit is half the width of the car.
    const k = which === 'over' ? 1 / this.half(...this.edge(ring[0][0])) : 1;
    const loop = ccw ? ring : ring.slice().reverse();
    const wide = offsetLoop(loop.map(([u, v]) => [u, v / k]), seal * 0.4).map(([u, v]) => [u, v * k]);
    return sheet.bead(mb, 'rubber', gridded(wide, us, vs), seal, 0.0065, { seg: 2 });
  }

  /** Distance along the silhouette of a point that lies on it, otherwise null. */
  onEdge(z, y) {
    const { line, at } = this;
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const [dz, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dz, dy);
      const t = ((z - a[0]) * dz + (y - a[1]) * dy) / (l * l);
      if (t > -1e-4 && t < 1 + 1e-4 && Math.abs((z - a[0]) * dy - (y - a[1]) * dz) < 2e-5 * l) return lerp(at[i], at[i + 1], clamp(t, 0, 1));
    }
    return null;
  }

  /**
   * Piece that lies on the strip and on the left side and reaches round the corner between them, from distance a to b on the silhouette.
   * @param {number[][]} inner its corners on the strip from a to b, as (u, v) @param {number[][]} outer its corners on the side from a to b, as [z, y]
   */
  wrapped(a, b, inner, outer) {
    const edge = this.between(a, b);
    return {
      over: [...inner, ...edge.slice().reverse().map((u) => [u, 1])],
      side: [...outer, ...edge.slice().reverse().map((u) => this.edge(u).slice(0, 2))],
      rims: [[[a, 1], ...inner, [b, 1]], [this.edge(a).slice(0, 2), ...outer, this.edge(b).slice(0, 2)]],
    };
  }

  /** Lay such a piece on the body; call inside both(). */
  lay(mb, piece, material, color, lift, { skirt = 0 } = {}) {
    if (piece.over) this.over.trim(mb, material, [piece.over], this.at, this.vs, { lift, color, skirt });
    if (piece.side) this.side.trim(mb, material, [piece.side], this.zs, this.ys, { lift, color, skirt });
  }

  /** Dark joint round such a piece. */
  joint(mb, piece, width = 0.007, color = DARK) {
    const [over, side] = piece.rims;
    this.over.bead(mb, 'plastic', gridded(over, this.at, this.vs, false), width, 0.005, { closed: false, color });
    this.side.bead(mb, 'plastic', this.onSide(side), width, 0.005, { closed: false, color });
  }
}

// --- lamps -----------------------------------------------------------------------------------------------------------

/** Flat reflector with a lens in it, local z where it shines: bright ring, dark throat, bulging glass; `r` its radius, 9 mm deep. */
export function projector(mb, m, r, { ring = 0xdfe4e8, glass = 0xaab6be, n = 10 } = {}) {
  mb.within(m, () => {
    turnedZ(mb, 'metal_bare', [0, 0, 0], [[r * 1.02, 0], [r, 0.007], [r * 0.86, 0.007], [r * 0.74, 0.001]], n, { smooth: true, color: ring });
    turnedZ(mb, 'metal_bare', [0, 0, 0], [[r * 0.74, 0.001], [r * 0.56, 0.0065], [0, 0.009]], n, { smooth: true, color: glass });
  });
}

// --- wheels ----------------------------------------------------------------------------------------------------------

/** Turns a wheel with n pieces so that it stands on a flat and not on a corner, and the radius that brings this flat to the ground. */
const standing = (r, n) => ({ out: r / Math.cos(PI / n), turn: PI / n }); // n is even

/** Broad flat bar in the plane of a wheel, from radius p to q at angle a, `w` half widths at both ends, x its height at both ends. */
const bar = (mb, material, a, [p, q], [wp, wq], [xp, xq], opts) => {
  const [s, c] = [Math.sin(a), Math.cos(a)];
  const at = (x, l, t) => [x, s * l + c * t, c * l - s * t];
  mb.face(material, [at(xp, p, -wp), at(xp, p, wp), at(xq, q, wq), at(xq, q, -wq)], opts);
};

/**
 * Wheel round the x axis, its outer side at +x. style 'cover': steel wheel under a silver cover with slots; 'cast': pairs of arms,
 * brake disc behind them. Further off it stands still and rests on a flat of the tyre.
 * @param {{r: number, w: number, rim: number, style: 'cover' | 'cast', arms?: number}} s
 */
export function roadWheel(mb, { r, w, rim, style, arms = style === 'cover' ? 9 : 5 }, lod) {
  const h = r - rim;
  const face = 0.37 * w;
  const cast = style === 'cast';
  const silver = cast ? 0xc3c7ca : 0xb4b8bb;
  if (lod > 0) {
    const n = lod === 1 ? 14 : 8; // the far wheel below counts on eight
    const { out, turn } = standing(r, n);
    return mb.within(rotationX(turn), () => {
      if (lod === 2) {
        // Tread without its upper part, which is up in the dark of the arch; and the inner side as far as one sees it below the car from across the street.
        const at = (x, k) => [x, out * Math.sin(PI / 2 + (k * 2 * PI) / n), out * Math.cos(PI / 2 + (k * 2 * PI) / n)];
        for (let k = 2; k < n - 1; k++) mb.face('rubber', [at(0.42 * w, k), at(0.42 * w, k + 1), at(-0.42 * w, k + 1), at(-0.42 * w, k)], {});
        mb.face('rubber', [2, 3, 4, 5, 6, 7].map((k) => at(-0.42 * w, k)), { ao: 0.6 });
        const disc = (q, m, x, material, color) => mb.face(material, arc(0, 0, q, PI / 2, 2.5 * PI - (2 * PI) / m, m - 1).map(([z, y]) => [x, y, z]).reverse(), { color });
        disc(out, n, 0.42 * w, 'rubber', 0xffffff);
        return disc(rim * 0.94, 5, 0.42 * w + 0.004, 'metal_painted', cast ? 0x7d8082 : 0x9a9da0);
      }
      turnedX(mb, 'rubber', [0, 0, 0], [[rim, -0.42 * w], [out, -0.34 * w], [out, 0.34 * w], [r - 0.3 * h, 0.48 * w], [rim, 0.42 * w]], n, { smooth: true });
      turnedX(mb, 'interior_dark', [0, 0, 0], [[0, -0.3 * w], [rim, -0.42 * w]], 7, { ao: 0.5 });
      turnedX(mb, 'metal_painted', [0, 0, 0], [[rim, 0.42 * w], [rim * 0.86, face * 0.92], [0, face]], n, { color: cast ? 0x3a3c3e : silver });
      for (let k = 0; k < arms; k++) {
        const a = (k / arms) * 2 * PI + PI / 2;
        if (cast) bar(mb, 'metal_bare', a, [0, rim * 0.95], [rim * 0.1, rim * 0.2], [face + 0.006, face + 0.006], { color: silver });
        else bar(mb, 'interior_dark', a, [rim * 0.5, rim * 0.84], [rim * 0.05, rim * 0.13], [face + 0.003, face + 0.003], { color: 0x909090 });
      }
    });
  }
  const n = 24;
  // Tyre with a shoulder, a side that bulges over the rim and a ridge that keeps the kerb off it.
  turnedX(mb, 'rubber', [0, 0, 0], [[rim, -0.4 * w], [r - 0.35 * h, -0.5 * w], [r, -0.32 * w], [r, 0.32 * w], [r - 0.3 * h, 0.5 * w], [rim + 0.004, 0.42 * w]], n, { smooth: true });
  turnedX(mb, 'metal_painted', [0, 0, 0], [[0, -face * 0.5], [rim + 0.01, -face]], 14, { color: 0x4a443e, ao: 0.5 });
  if (!cast) {
    const dish = [[rim + 0.003, 0.405 * w], [rim - 0.007, face + 0.005], [rim * 0.5, face + 0.008], [rim * 0.26, face + 0.013], [rim * 0.22, face + 0.006]];
    turnedX(mb, 'metal_painted', [0, 0, 0], dish, n, { smooth: true, color: silver, aosAlong: [0.8, 1, 1, 1, 0.6] });
    turnedX(mb, 'metal_painted', [0, 0, 0], [[rim * 0.22, face + 0.006], [rim * 0.17, face + 0.014], [0, face + 0.015]], 12, { smooth: true, color: silver });
    for (let k = 0; k < arms; k++) {
      const a = ((k + 0.5) / arms) * 2 * PI;
      bar(mb, 'interior_dark', a, [rim * 0.5, rim * 0.86], [rim * 0.045, rim * 0.15], [face + 0.0095, face + 0.0078], { color: 0x6a6a6a });
      // The blade beside the slot is pressed: one flank of it lies in its own shade.
      bar(mb, 'metal_painted', a + PI / arms, [rim * 0.42, rim * 0.86], [rim * 0.018, rim * 0.03], [face + 0.0115, face + 0.0085], { color: 0xd9dcde });
    }
    return mb;
  }
  turnedX(mb, 'metal_bare', [0, 0, 0], [[rim + 0.003, 0.405 * w], [rim - 0.01, face + 0.006], [rim - 0.022, -face * 0.2]], n, { smooth: true, color: silver, aosAlong: [1, 1, 0.35] });
  turnedX(mb, 'interior_dark', [0, 0, 0], [[rim - 0.018, -face * 0.12], [0, -face * 0.08]], 14, { color: 0x555555, ao: 0.4 });
  turnedX(mb, 'metal_bare', [0, 0, 0], [[rim * 0.68, -face * 0.05], [rim * 0.67, face * 0.12], [rim * 0.34, face * 0.12]], 14, { color: 0x8a8580, ao: 0.6 });
  const hub = rim * 0.26;
  for (let k = 0; k < arms * 2; k++) {
    const a = (Math.floor(k / 2) / arms) * 2 * PI + (k % 2 ? 1 : -1) * 0.17;
    const across = [0, Math.cos(a), -Math.sin(a)];
    const ring = (q, half, x1, x0) => [[x1, half * 0.7], [x1, -half * 0.7], [x0, -half], [x0, half]].map(([x, t]) => add([x, Math.sin(a) * q, Math.cos(a) * q], scale(across, t)));
    loft(mb, 'metal_bare', [ring(hub * 0.8, rim * 0.072, face * 0.9, face * 0.35), ring(rim - 0.014, rim * 0.065, face * 0.98, face * 0.5)], { color: silver });
  }
  turnedX(mb, 'metal_bare', [0, 0, 0], [[hub, face * 0.4], [hub * 0.92, face * 0.9], [hub * 0.55, face * 0.94], [0, face * 1.02]], 10, { color: silver, smooth: true });
  return mb;
}

/**
 * The four wheels: the same nodes, pivots and drives as wheels() of car_body.js, so whatever turns those turns these.
 * @param {{front: number, rear: number, r: number, x: number, wheel: object, far?: number}} o x: middle of the tyres; far: metres by
 *   which they stand further out where the body has no wheel arches
 */
export function roadWheels(rig, lod, { front, rear, r, x, wheel, far = 0.03 }) {
  const out = x + (lod === 2 ? far : 0);
  const put = (mb, side, z) => mb.within(side > 0 ? translation(out, r, z) : multiply(translation(-out, r, z), MIRROR), () => roadWheel(mb, { r, ...wheel }, lod));
  for (const side of [1, -1]) {
    put(lod === 0 ? rig.node(side > 0 ? 'front_left' : 'front_right', {
      pivot: [side * x, r, front],
      solve: ({ steer = 0, front: roll = 0 }) => multiply(rotationY(steer), rotationX(roll)),
    }) : rig.body, side, front);
  }
  const mb = lod === 0 ? rig.node('rear', { pivot: [0, r, rear], drive: 'rear' }) : rig.body;
  for (const side of [1, -1]) put(mb, side, rear);
}

// --- what is fixed to the outside --------------------------------------------------------------------------------------

/**
 * Wing mirror on the left: a rounded shell on a dark foot at the corner of the window, with a repeater. Call inside both().
 * @param {number[]} foot on the body @param {{w?: number, h?: number, reach?: number, material?: string, color?: number}} o reach: gap between body and shell
 */
export function shellMirror(mb, [x, y, z], { w = 0.13, h = 0.1, reach = 0.03, material = 'car_paint', color = 0xffffff } = {}) {
  const c = [x + reach + w / 2, y + 0.055, z];
  const ring = (dz, k, l, up = 0) => ringAround([c[0] + (1 - k) * 0.012, c[1] + up, z + dz], [(w / 2) * k, 0, 0], [0, (h / 2) * l, 0], 10, 3.2);
  loft(mb, material, [ring(-0.012, 0.98, 0.97), ring(0.004, 1, 1), ring(0.04, 0.95, 0.9), ring(0.072, 0.6, 0.5, -0.006)], { caps: 'end', color });
  mb.face('plastic', ring(-0.012, 0.98, 0.97), { color: DARK });
  mb.face('metal_bare', ring(-0.0135, 0.86, 0.84), { color: 0xe3e9ee });
  // Foot: from the corner of the window to the underside of the shell.
  const plate = (px, a, b) => [[px, y - 0.012, z - 0.03 * a], [px, y - 0.012, z + 0.055 * a], [px, y + 0.022 * b, z + 0.045 * a], [px, y + 0.022 * b, z - 0.02 * a]];
  loft(mb, 'plastic', [plate(x - 0.012, 1.25, 1.3), plate(x + reach * 0.6, 0.9, 1), plate(x + reach + 0.03, 0.75, 1)], { caps: 'end', color: DARK });
  mb.box('plastic', c[0] - w * 0.1, c[1] - 0.006, z + 0.052, c[0] + w * 0.47, c[1] + 0.006, z + 0.0655, { faces: 'xXyYz', color: INK.amber });
}

/**
 * Lip that carries the roof on over the rear window, with a lamp in its edge.
 * @param {PressedShell} shell @param {{from: number, to: number, half: number, out: number, drop: number, thick: number}} o from, to: distances along the
 *   silhouette where it begins and ends; half: share of the width; out, drop: how far its edge lies behind and below `from`
 */
export function rearLip(mb, shell, { from, to, half, out, drop, thick }) {
  const near = shell.lod === 0;
  const vs = near ? [-1, -0.9, -0.6, -0.2, 0.2, 0.6, 0.9, 1] : [-1, 1];
  const rows = vs.map((t) => {
    const v = t * half;
    const k = near ? 1 - 0.35 * t ** 4 : 1; // shorter towards the sides
    const a = shell.over.point(from, v, 0.001);
    const b = shell.over.point(to, v, 0.001);
    const tip = [a[0], a[1] - drop, a[2] - out * k];
    return { a, mid: near ? [a[0], a[1] - drop * 0.35, a[2] - out * k * 0.55] : null, tip, low: [tip[0], tip[1] - thick, tip[2] + 0.008], b };
  });
  const sheet = (names, material, opts) => {
    const P = rows.map((r) => names.map((n) => r[n]));
    emitGrid(mb, material, P, gridNormals(P), opts);
  };
  sheet(near ? ['tip', 'mid', 'a'] : ['tip', 'a'], 'car_paint', {});
  sheet(['low', 'tip'], 'car_paint', {});
  if (shell.lod < 2) sheet(['b', 'low'], near ? 'plastic' : 'car_paint', { color: near ? DARK : 0x8a8a8a, ao: 0.7 });
  for (const [r, turn] of [[rows[0], false], [rows[rows.length - 1], true]]) {
    const ring = near ? [r.a, r.mid, r.tip, r.low, r.b] : [r.a, r.tip, r.low, r.b];
    mb.face('car_paint', turn ? ring : ring.reverse(), { ao: 0.9 });
  }
  if (!near) return;
  const mid = (p, q) => scale(add(p, q), 0.5);
  const [l, r] = [mid(rows[3].tip, rows[3].low), mid(rows[4].tip, rows[4].low)];
  mb.box('plastic', l[0] * 0.8, l[1] - thick * 0.3, l[2] - 0.006, r[0] * 0.8, r[1] + thick * 0.3, l[2] + 0.01, { faces: 'xXyYZ', color: INK.tail });
}

/** Pull handle in body colour over a pressed hollow, on the left side sheet; call inside both(). */
export function pullHandle(mb, shell, z, y, { w = 0.17, material = 'car_paint', color = 0xffffff } = {}) {
  mb.within(shell.side.place(z, y, 0), () => {
    mb.face('interior_dark', arc(0, 0, 1, 0, 2 * PI - PI / 5, 9).map(([a, b]) => [a * w * 0.3, b * 0.026 - 0.004, 0.0022]), { color: 0x8a8a8a });
    // Local x runs along the vehicle, y up: a bow that stands free in the middle.
    const at = (t) => [(t - 0.5) * w, 0.004, 0.006 + 0.024 * Math.sin(PI * clamp(t, 0.04, 0.96)) ** 0.6];
    loft(mb, material, [0, 0.14, 0.5, 0.86, 1].map((t) => ringAround(at(t), [0, 0, 0.0065], [0, t === 0 || t === 1 ? 0.007 : 0.0115, 0], 6, 2.6)), { caps: 'both', color });
  });
}

/** Rail along a roof edge on short feet, on the left; call inside both(). `u`: distances along the silhouette. */
export function roofRail(mb, shell, [u0, u1], v, { color = 0x2a2b2d, height = 0.026 } = {}) {
  const n = 6;
  const path = steps(0, 1, n).map((t) => shell.over.point(lerp(u0, u1, t), v, t === 0 || t === 1 ? 0.002 : height * Math.min(1, 0.72 + 1.2 * Math.min(t, 1 - t))));
  mb.tube('plastic', path, path.map((_, i) => (i === 0 || i === n ? 0.007 : 0.0105)), 4, { color, caps: true });
  mb.tube('plastic', [shell.over.point((u0 + u1) / 2, v, 0), path[n / 2]], 0.01, 4, { color });
}

/** Rows of slats or a net in an opening of the strip: [u0, u1] and half width by u, `n` bars. */
export function slats(mb, shell, [u0, u1], half, n, { width = 0.009, lift = 0.0095, color = 0x3a3c3f, material = 'plastic' } = {}) {
  for (let k = 0; k < n; k++) {
    const u = lerp(u0, u1, (k + 0.5) / n);
    const w = typeof half === 'function' ? half(u) : half;
    shell.over.line(mb, material, shell.onStrip([[u, -w], [u, w]]), width, { lift, color });
  }
}

/** Flat dark shape of a wheel arch for the far level, where the side has none cut in; call inside both(). */
export function archShade(mb, shell, { z, y, r }, n = 6) {
  const sill = shell.line[0][1] + 0.004;
  const a = Math.asin(clamp((sill - y) / r, -1, 1));
  const ring = arc(z, y, r, a, PI - a, n).map(([pz, py]) => [shell.half(z, py) + 0.006, py, pz]);
  mb.face('interior_dark', ring.reverse(), { ao: 0.5 });
}
