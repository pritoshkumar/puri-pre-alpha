// Small parts that several vehicles share: lamps, mirrors, plates, grips, cushions, spokes of everyday decoration, and the
// colours of dirt and wear. Generic shapes: no maker's badge, no lettering, number plates without a number.

import { MeshBuilder, add, cross, multiply, normalize, rotationZ, scale, sub, translation } from '../../shared/mesh_builder.js';
import { PI, Sheet, basis, bend, clamp, emitGrid, gridNormals, lerp, loft, mix, pipe, ringAround, smooth, steps, turned, turnedZ } from '../form.js';

/** @typedef {[number, number, number]} V3 */

export const INK = Object.freeze({
  black: 0x1d1e20, soot: 0x2b2a29, grey: 0x5d6063, steel: 0xc6c9cb, chrome: 0xf0f2f4, white: 0xeeeae0, cream: 0xe2d5b5,
  dust: 0xa28a68, mud: 0x7d6547, rust: 0x7a4a2c,
  red: 0xb3231f, maroon: 0x5d1a1c, amber: 0xe88a1a, tail: 0xb0140f, saffron: 0xe9781b, marigold: 0xf0940f, yellow: 0xe6b422, green: 0x2f7a43, blue: 0x24559a, teal: 0x2b7c86, pink: 0xc74a7a,
  plateWhite: 0xe9e9e4, plateYellow: 0xe9bf1f, plateGreen: 0x2c8a4b,
});

/** a towards b by t, both 0xRRGGBB. */
export function blend(a, b, t) {
  const k = clamp(t, 0, 1);
  const c = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k)) << s;
  return c(16) | c(8) | c(0);
}
export const shade = (c, k) => (k <= 1 ? blend(0, c, k) : blend(c, 0xffffff, k - 1));

const hash = (x, y, z) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/** Smooth noise 0..1 over space, one value about every 12 cm. */
export function patches([x, y, z], size = 0.12) {
  const i = Math.floor(x / size);
  const j = Math.floor(y / size);
  const k = Math.floor(z / size);
  const u = smooth(x / size - i);
  const v = smooth(y / size - j);
  const face = (r) => lerp(lerp(hash(i, j, r), hash(i + 1, j, r), u), lerp(hash(i, j + 1, r), hash(i + 1, j + 1, r), u), v);
  return lerp(face(k), face(k + 1), smooth(z / size - k));
}

/** Tint for sheets: `color`, dustier towards the ground; heights in the coordinates the sheet is given in. */
export const dusted = (color, { high = 0.8, low = 0.25, most = 0.5, dust = INK.dust } = {}) => (_u, _v, p) =>
  blend(color, dust, most * smooth((high - p[1]) / (high - low)) * (0.55 + 0.9 * patches(p)));

/** The same for car_paint, which carries the colour of the vehicle: only darker, never another hue. */
export const worn = ({ high = 0.8, low = 0.25, most = 0.3, tone = 1 } = {}) => (_u, _v, p) => {
  const k = tone * (1 - most * smooth((high - p[1]) / (high - low)) * (0.5 + patches(p)) - 0.05 * patches(p, 0.3));
  return shade(0xffffff, clamp(k, 0, 1));
};

/**
 * What narrow lanes leave on a body: long scrapes down to the primer, wide in the middle and thin at the ends.
 * @param {Sheet} sheet @param {number[]} us @param {number[]} vs the lines along which the sheet itself is cut
 * @param {Array<[number, number, number, number, number]>} marks [u, v, u, v, width] on the sheet
 */
export function scrapes(mb, sheet, us, vs, marks, { lift = 0.0033, color = 0x8f8b84 } = {}) {
  for (const [u0, v0, u1, v1, w] of marks) {
    const at = (t, k) => [lerp(u0, u1, t), lerp(v0, v1, t) + k * w];
    sheet.trim(mb, 'metal_painted', [[at(0, 0), at(0.35, -0.5), at(0.8, -0.3), at(1, 0.05), at(0.7, 0.5), at(0.25, 0.3)]], us, vs, { lift, color });
  }
}

// --- lamps, mirrors, plates ------------------------------------------------------------------------------------------

/**
 * Round lamp. Local frame of `m`: z where it shines, origin in the plane of the rim.
 * @param {{r: number, back?: number, shell?: number, shellMaterial?: string, lens?: number, clear?: boolean}} o
 *   back: length of the bowl behind the rim; clear: reflector behind a pane (body only, needs the cutout pass)
 */
export function headlamp(mb, m, { r, back = r * 0.9, shell = INK.black, shellMaterial = 'metal_painted', lens = 0xf6f8fa, clear = false }, lod) {
  const n = lod === 0 ? 14 : 8;
  mb.within(m, () => {
    if (back > 0) turnedZ(mb, shellMaterial, [0, 0, 0], lod === 0 ? [[0, -back], [r * 0.55, -back * 0.9], [r * 0.88, -back * 0.5], [r, -0.004]] : [[0, -back], [r * 0.8, -back * 0.6], [r, 0]], n, { smooth: true, color: shell });
    if (lod > 0) return turnedZ(mb, 'metal_bare', [0, 0, 0], [[r, 0], [r * 0.7, r * 0.16], [0, r * 0.22]], n, { smooth: true, color: lens });
    turnedZ(mb, 'metal_bare', [0, 0, 0], [[r, -0.006], [r * 1.07, 0], [r * 1.07, 0.01], [r * 0.93, 0.015], [r * 0.92, 0.004]], n, { smooth: true, color: INK.chrome });
    if (clear) {
      turnedZ(mb, 'metal_bare', [0, 0, 0], [[r * 0.93, 0.006], [r * 0.72, -r * 0.3], [r * 0.3, -r * 0.55], [0, -r * 0.6]], n, { smooth: true, color: lens, aosAlong: [1, 0.85, 0.7, 0.7] });
      turnedZ(mb, 'metal_bare', [0, 0, 0], [[r * 0.16, -r * 0.5], [r * 0.16, -r * 0.2], [0, -r * 0.14]], 8, { color: 0xe4e1d2 });
      turnedZ(mb, 'glass_clear', [0, 0, 0], [[r * 0.93, 0.011], [r * 0.6, r * 0.2], [0, r * 0.27]], n, { smooth: true });
    } else turnedZ(mb, 'metal_bare', [0, 0, 0], [[r * 0.93, 0.01], [r * 0.62, r * 0.17], [0, r * 0.24]], n, { smooth: true, color: lens });
  });
}

/** Small round or oval lens on a flat base: indicators, tail lamps, reflectors. `closed`: with a back, for lamps that stand free. */
export function lens(mb, m, rx, ry, height, color, lod, { rim = INK.black, material = 'plastic', closed = false } = {}) {
  const n = lod === 0 ? 10 : 6;
  mb.within(multiply(m, [rx, 0, 0, 0, 0, ry, 0, 0, 0, 0, height, 0]), () => {
    if (lod === 0) {
      if (rim !== null) turnedZ(mb, 'plastic', [0, 0, 0], [[1.12, 0], [1.12, 0.35], [1, 0.4]], n, { color: rim });
      if (closed) turnedZ(mb, 'plastic', [0, 0, 0], rim === null ? [[0, -0.8], [1, -0.8]] : [[0, -0.8], [1, -0.8], [1.12, 0]], n, { color: rim ?? INK.black });
      turnedZ(mb, material, [0, 0, 0], [[1, rim === null ? -0.8 : 0.3], [0.86, 0.75], [0, 1]], n, { smooth: true, color });
    } else turnedZ(mb, material, [0, 0, 0], [[1, 0], [0.7, 1], [0, 1]], n, { color });
  });
}

/** Rectangular block lamp with bevelled edges on a dark base; local z out of the body. */
export function blockLamp(mb, m, w, h, depth, color, { material = 'plastic', base = INK.black, closed = false } = {}) {
  mb.within(m, () => {
    if (base !== null) mb.box('plastic', -w / 2 - 0.006, -h / 2 - 0.006, -0.01, w / 2 + 0.006, h / 2 + 0.006, depth * 0.35, { color: base, faces: closed ? 'xXyYzZ' : 'xXyYz' });
    const bevel = Math.min(w, h) * 0.12;
    const ring = (k, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * (w / 2 - k), y * (h / 2 - k), z]);
    const [lo, hi] = [ring(0, depth * 0.35), ring(bevel, depth)];
    for (let i = 0; i < 4; i++) mb.face(material, [lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], { color });
    mb.face(material, hi, { color });
  });
}

/**
 * Rear-view mirror on a stalk.
 * @param {V3[]} stalk points from the foot to the back of the housing
 * @param {V3} facing where the glass looks
 */
export function mirror(mb, stalk, facing, { w = 0.13, h = 0.085, r = 0.005, color = INK.black, stalkColor = color, stalkMaterial = 'metal_painted' }, lod) {
  const at = stalk[stalk.length - 1];
  const m = basis(at, facing);
  pipe(mb, stalkMaterial, [...stalk.slice(0, -1), add(at, scale(normalize(facing), -0.012))], r, { segs: lod === 0 ? 5 : 3, curve: lod === 0 ? 2 : 0, color: stalkColor });
  mb.within(multiply(m, [w / 2, 0, 0, 0, 0, h / 2, 0, 0, 0, 0, 1, 0]), () => {
    const n = lod === 0 ? 12 : 6;
    // Rounded rectangle rather than an ellipse: the radius varies round the rim.
    const ring = (k, z) => ringAround([0, 0, z], [k, 0, 0], [0, k, 0], n, 3.2);
    if (lod === 0) {
      loft(mb, 'plastic', [ring(0.5, -0.03), ring(0.95, -0.017), ring(1, 0.002), ring(0.93, 0.004)], { color, caps: 'start' });
      mb.face('metal_bare', ring(0.93, 0.004), { color: 0xe9eef2 });
    } else {
      loft(mb, 'plastic', [ring(0.6, -0.025), ring(1, 0)], { color, caps: 'start' });
      mb.face('metal_bare', ring(1, 0), { color: 0xc9d3da });
    }
  });
}

/**
 * Number plate, local z outwards: black rim line, bolts, a plain blue field at its left end, dust along the lower edge, and a
 * little crooked as most are. There is never a number on it, so that no real vehicle is shown.
 */
export function plate(mb, m, w, h, color, lod) {
  const place = [m[3], m[7], m[11]].map((v) => Math.round(v * 1e3));
  mb.within(multiply(m, rotationZ((hash(...place) - 0.5) * 0.07)), () => {
    if (lod > 0) return mb.box('plastic', -w / 2, -h / 2, 0.0035, w / 2, h / 2, 0.004, { color: shade(blend(color, INK.dust, 0.3), 0.88), faces: 'zZ' });
    mb.box('plastic', -w / 2, -h / 2, -0.006, w / 2, h / 2, 0, { color: INK.black });
    const [a, b] = [w / 2 - 0.004, h / 2 - 0.004];
    mb.box('plastic', -a, -b, 0, a, b, 0.0025, { color: blend(color, INK.dust, 0.4), faces: 'xXyY' });
    const P = [-1, -0.3, 0.35, 1].map((x) => [-1, -0.4, 0.2, 1].map((y) => [x * a, y * b, 0.0025]));
    emitGrid(mb, 'plastic', P, P.map((r) => r.map(() => [0, 0, 1])), { tint: (i, j) => blend(color, INK.dust, [0.62, 0.34, 0.16, 0.06][j] * (0.55 + 0.9 * hash(i, j, place[0]))) });
    // Rim line, 4 mm inside the edge.
    const line = { color: color === INK.plateGreen ? 0xdfe1d8 : 0x2a2b2e, faces: 'z' };
    const [c, d] = [a - 0.004, b - 0.004];
    for (const s of [-1, 1]) {
      mb.box('plastic', -c, s * (d - 0.0015) - 0.0015, 0.0025, c, s * (d - 0.0015) + 0.0015, 0.0048, line);
      mb.box('plastic', s * (c - 0.0015) - 0.0015, -d + 0.003, 0.0025, s * (c - 0.0015) + 0.0015, d - 0.003, 0.0048, line);
    }
    if (h > 0.07) mb.box('plastic', -c + 0.006, -d * 0.5, 0.0025, -c + 0.019, d * 0.55, 0.0048, { color: 0x30568c, faces: 'z' });
    for (const s of [-1, 1]) turnedZ(mb, 'metal_bare', [s * w * 0.32, h > 0.07 ? h * 0.27 : 0, 0.003], [[0.007, 0], [0.005, 0.003], [0, 0.003]], 6, { color: 0x9a958c });
  });
}

/**
 * Cloth hung over a bar that runs along x and climbs by `rise`: the checked duster or towel that every driver has with him.
 * @param {V3} bar the middle of the place where it hangs
 * @param {{w: number, front?: number, behind?: number, r?: number, color?: number, stripe?: number, folds?: number, rise?: number}} o front, behind: how far it hangs down
 */
export function rag(mb, bar, { w, front = 0.2, behind = 0.14, r = 0.0165, color = 0xcbbfa6, stripe = 0xa5392f, folds = 26, rise = 0 }) {
  const sheet = new Sheet((x, t) => {
    const a = (t - 0.5) * 2;
    const fall = Math.max(0, Math.abs(a) - 0.12) * (a > 0 ? front : behind) * 1.14;
    const drawn = Math.min(1, fall * 5);
    return add(bar, [x * (1 - 0.12 * drawn), r + rise * x - fall - 0.02 * Math.max(0, Math.abs(a) - 0.05), Math.sign(a) * r * smooth(Math.abs(a) / 0.12) + 0.007 * Math.sin(folds * x + 1.3 * a) * Math.min(1, fall * 12)]);
  }, { flip: true, domain: [-w / 2, w / 2, 0, 1] });
  const tone = (x, t, p) => shade(Math.abs(Math.sin(t * 34)) < 0.24 || Math.abs(x) > w * 0.41 ? stripe : color, 0.78 + 0.32 * patches(p, 0.05));
  sheet.grid(mb, 'plastic', steps(-w / 2, w / 2, 7), [0, 0.14, 0.3, 0.42, 0.5, 0.58, 0.72, 0.88, 1], { tint: tone, back: { color: shade(color, 0.8), depth: 0.0026, ao: 0.7 } });
}

// --- handlebars ------------------------------------------------------------------------------------------------------

/** Points on the line of a grip, by distance outwards from the middle of the fist. `sweep`: degrees by which the ends point back. */
export function gripLine(hand, sweep) {
  const a = (sweep * PI) / 180;
  const out = normalize([Math.sign(hand[0]) * Math.cos(a), -0.04, -Math.sin(a)]);
  return (d) => add(hand, scale(out, d));
}

/** Rubber grip from a (inner end) to b. */
export function grip(mb, a, b, r, lod, { color = 0xffffff, material = 'rubber' } = {}) {
  if (lod > 0) return pipe(mb, material, [a, b], r, { segs: 5, caps: true, color });
  const at = [0, 0.05, 0.06, 0.5, 0.94, 1];
  const rad = [1.45, 1.45, 1.02, 1.08, 1.1, 0.8].map((k) => k * r);
  return mb.tube(material, at.map((t) => mix(a, b, t)), rad, 7, { caps: true, color });
}

/** Brake or clutch lever: a flattish bar with a ball end. */
export function lever(mb, points, r, lod, { color = INK.steel, material = 'metal_bare' } = {}) {
  const p = lod === 0 ? bend(points, 2) : points;
  const radii = p.map((_, i) => lerp(r * 1.25, r * 0.8, i / (p.length - 1)));
  if (lod === 0) {
    const end = p[p.length - 1];
    const d = normalize(sub(end, p[p.length - 2]));
    p.push(add(end, scale(d, r * 0.8)), add(end, scale(d, r * 2.2)));
    radii.push(r * 1.45, r * 0.7);
  }
  return mb.tube(material, p, radii, lod === 0 ? 4 : 3, { color, caps: true });
}

/** Round gauge without text: dark face, light marks, needle. Local z towards the rider. */
export function gauge(mb, m, r, { turn = 0.6, face = 0x17191b, ring = INK.black, marks = 9 } = {}) {
  mb.within(m, () => {
    turnedZ(mb, 'plastic', [0, 0, 0], [[r * 1.12, -0.03], [r * 1.14, 0.004], [r * 1.02, 0.008], [r, 0.001]], 16, { smooth: true, color: ring });
    turnedZ(mb, 'plastic', [0, 0, 0], [[r * 1.01, 0.001], [0, 0.001]], 16, { color: face });
    for (let i = 0; i < marks; i++) {
      const a = lerp(-0.72 * PI, 0.72 * PI, i / (marks - 1));
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const p = (q, t) => [-s * q + c * t, c * q + s * t, 0.0035];
      mb.face('plastic', [p(r * 0.76, r * 0.03), p(r * 0.76, -r * 0.03), p(r * 0.93, -r * 0.03), p(r * 0.93, r * 0.03)].reverse(), { color: 0xe8e8e2 });
    }
    const [s, c] = [Math.sin(-turn * PI), Math.cos(-turn * PI)];
    const p = (q, t) => [-s * q + c * t, c * q + s * t, 0.006];
    mb.face('plastic', [p(-r * 0.15, r * 0.05), p(-r * 0.15, -r * 0.05), p(r * 0.74, 0)].reverse(), { color: 0xe05a20 });
  });
}

// --- upholstery ------------------------------------------------------------------------------------------------------

/**
 * Stuffed cushion with stitched channels that run along z, in the local box from [x0, y0, z0] to [x1, y1, z1].
 * @param {{color: number, channels?: number, puff?: number, power?: number, material?: string, piping?: number | null, ao?: number}} o
 *   puff: depth of the seams; power: how square the section is
 */
export function cushion(mb, [x0, y0, z0], [x1, y1, z1], { color, channels = 3, puff = 0.012, power = 5, material = 'plastic', piping = null, ao = 1 }, lod) {
  const [cy, cz, hy, hz] = [(y0 + y1) / 2, (z0 + z1) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  const ring = (x, kz, ky, dip = 0) => ringAround([x, cy - dip / 2, cz], [0, 0, hz * kz], [0, hy * ky - dip / 2, 0], lod === 0 ? 10 : 8, power);
  const e = Math.min(0.03, (x1 - x0) * 0.12);
  const rings = lod > 0 ? [ring(x0, 0.96, 0.94), ring(x1, 0.96, 0.94)] : [ring(x0, 0.94, 0.82), ring(x0 + e * 0.6, 1, 1)];
  if (lod === 0) {
    for (let k = 1; k < channels; k++) {
      const x = lerp(x0, x1, k / channels);
      rings.push(ring(x - 0.009, 1, 1), ring(x, 1, 1, puff), ring(x + 0.009, 1, 1));
    }
    rings.push(ring(x1 - e * 0.6, 1, 1), ring(x1, 0.94, 0.82));
  }
  loft(mb, material, rings, { caps: 'both', color, ao });
  if (lod === 0 && piping !== null) {
    const y = y1 - hy * 0.2;
    const [a, b, c, d, q] = [x0 + 0.003, x1 - 0.003, z0 + hz * 0.02, z1 - hz * 0.02, 0.02];
    mb.tube('plastic', [[a, y, c], [a, y, d - q], [a + q, y, d], [b - q, y, d], [b, y, d - q], [b, y, c]], 0.0055, 4, { color: piping, caps: true });
  }
  return mb;
}

// --- decoration ------------------------------------------------------------------------------------------------------

/** Hanging curve from a to b that sags by `sag`, n + 1 points. */
export const hanging = (a, b, sag, n) => steps(0, 1, n).map((t) => add(mix(a, b, t), [0, -4 * sag * t * (1 - t), 0]));

/** String of flowers along points, one flower at each. */
export function garland(mb, points, r, colors, { material = 'fabric' } = {}) {
  points.forEach((p, i) => {
    const k = 0.85 + 0.3 * hash(i, 3, 7);
    const c = colors[i % colors.length];
    const q = r * k;
    // Six-sided double cone: reads as a blossom at arm's length.
    mb.within(translation(...p), () => mb.lathe(material, [[0, -q * 0.75], [q, 0], [0, q * 0.75]], 6, { smooth: true, color: c }));
  });
}

/** Three-cornered pennant on a stick. `wind`: direction the cloth streams to. */
export function pennant(mb, foot, h, length, color, wind = [0, 0, -1], { stick = 0x8a6a42, up = [0, 1, 0] } = {}) {
  const top = add(foot, scale(up, h));
  mb.tube('wood', [foot, top], 0.0035, 4, { color: stick, caps: true });
  const w = normalize(wind);
  const s = normalize(cross(w, up));
  const deep = length * 0.55;
  const P = steps(0, 1, 4).map((t) => {
    const mid = add(add(top, scale(up, -deep / 2 - 0.1 * length * t)), add(scale(w, length * t + 0.004), scale(s, 0.09 * length * Math.sin(t * 6))));
    const half = (deep / 2) * (1 - t) + 0.001;
    return [add(mid, scale(up, -half)), add(mid, scale(up, half))];
  });
  return emitGrid(mb, 'fabric', P, gridNormals(P), { color });
}

/** Lemon and chillies on a thread, hung in front of a vehicle against the evil eye. */
export function lemonCharm(mb, at, size = 1) {
  const [x, y, z] = at;
  const k = size;
  mb.tube('plastic', [[x, y, z], [x, y - 0.1 * k, z]], 0.0015, 3, { color: 0x2b2b2b });
  mb.within(translation(x, y - 0.105 * k, z), () => mb.lathe('plastic', [[0, -0.022 * k], [0.013 * k, -0.013 * k], [0.017 * k, 0], [0.012 * k, 0.013 * k], [0, 0.021 * k]], 7, { smooth: true, color: 0xe7d23a }));
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const p = [x, y - 0.02 * k - i * 0.012 * k, z];
    const q = add(p, [Math.cos(a) * 0.03 * k, -0.022 * k, Math.sin(a) * 0.03 * k]);
    mb.tube('plastic', [p, mix(p, q, 0.6), q], [0.004 * k, 0.0045 * k, 0.001], 4, { color: 0x4f8a2e });
  }
}

/** Painted or stuck-on flower on a flat place: petals round a disc. Local frame: z outwards. */
export function flower(mb, m, r, petals, color, eye = INK.yellow, material = 'plastic') {
  mb.within(m, () => {
    const n = petals * 2;
    const ring = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 2 * PI;
      const q = i % 2 ? r * 0.55 : r;
      return [Math.cos(a) * q, Math.sin(a) * q, 0];
    });
    for (let i = 0; i < n; i++) mb.face(material, [[0, 0, 0], ring[i], ring[(i + 1) % n]], { color });
    const disc = Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * 2 * PI) * r * 0.33, Math.sin((i / 8) * 2 * PI) * r * 0.33, 0.0025]);
    mb.face(material, disc, { color: eye });
  });
}

// --- machinery -------------------------------------------------------------------------------------------------------

/** Coil spring from a to b with a damper inside. */
export function springStrut(mb, a, b, r, lod, { turns = 6, wire = 0.0045, color = INK.black, rod = INK.steel, material = 'metal_painted' } = {}) {
  const l = Math.hypot(...sub(b, a));
  const axis = normalize(sub(b, a));
  if (lod > 0) return pipe(mb, material, [a, b], r * 0.9, { segs: 5, color });
  turned(mb, 'metal_bare', a, axis, [[0, -0.01], [r * 0.42, -0.01], [r * 0.42, l + 0.01], [0, l + 0.01]], 7, { color: rod });
  const m = basis(a, axis);
  const n = turns * 4;
  const coil = steps(0.06, 0.94, n).map((t, i) => {
    const w = (i / 4) * 2 * PI;
    const p = [Math.cos(w) * r, Math.sin(w) * r, t * l];
    return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
  });
  return mb.tube(material, coil, wire, 3, { color, caps: true });
}

/** Flat box between two points: struts, straps, stays. */
export function strap(mb, material, a, b, w, t, opts = {}) {
  const d = sub(b, a);
  const l = Math.hypot(...d);
  return mb.within(basis(a, d, opts.up ?? [0, 1, 0]), () => mb.box(material, -w / 2, -t / 2, 0, w / 2, t / 2, l, opts));
}

/**
 * Upright board along the left side of a load bed; paint and dust vary along it.
 * @param {[number, number]} z back and front end
 * @param {Array<[number, number]>} outer outer face from below: [height, x], with ribs or folds
 * @param {number} thick
 * @param {{tint: (u: number, v: number, p: V3) => number, edge?: (u: number, v: number, p: V3) => number, edgeMaterial?: string, pieces?: number}} o edge: tone of the upper edge
 */
export function sideBoard(mb, [z0, z1], outer, thick, { tint, edge = tint, edgeMaterial = 'car_paint', pieces = 7 }) {
  const zs = steps(z0, z1, pieces);
  const n = outer.length - 1;
  const [x, y0, y1] = [outer[0][1], outer[0][0], outer[n][0]];
  const face = new Sheet((z, t) => {
    const i = Math.min(Math.floor(t), n - 1);
    return [lerp(outer[i][1], outer[i + 1][1], t - i), lerp(outer[i][0], outer[i + 1][0], t - i), z];
  }, { flip: true, domain: [z0, z1, 0, n] });
  face.grid(mb, 'car_paint', zs, outer.map((_, i) => i), { tint });
  new Sheet((z, y) => [x - thick, y, z], { domain: [z0, z1, y0, y1] }).grid(mb, 'car_paint', zs, [y0, y1], { tint, ao: 0.75 });
  new Sheet((z, u) => [u, y1, z], { domain: [z0, z1, x - thick, x] }).grid(mb, edgeMaterial, zs, [x - thick, outer[n][1]], { tint: edge });
  mb.box('car_paint', x - thick, y0, z0, x, y1, z1, { color: 0xb8b8b8, faces: 'YzZ' });
  // Ends of the ribs that stand out from the board.
  for (let i = 0; i < n; i++) {
    const [[ya, xa], [yb, xb]] = [outer[i], outer[i + 1]];
    if (Math.max(xa, xb) - x < 1e-4) continue;
    const ring = [[x, ya], [xa, ya], [xb, yb], [x, yb]].filter(([px, py], k, all) => Math.hypot(px - all[(k + 1) % 4][0], py - all[(k + 1) % 4][1]) > 1e-5);
    mb.face('car_paint', ring.map(([px, py]) => [px, py, z1]), { color: 0xb8b8b8 });
    mb.face('car_paint', ring.map(([px, py]) => [px, py, z0]).reverse(), { color: 0xb8b8b8 });
  }
}

/** A builder for parts that are drawn several times. */
export function stamp(fn) {
  const mb = new MeshBuilder();
  fn(mb);
  return mb.build();
}
