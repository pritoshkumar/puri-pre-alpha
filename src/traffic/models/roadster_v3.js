// Bicycle pilot (src/shared/pilot.js): the roadster V3 of the project's own vehicle kit, near level only, for the bicycles the
// player may borrow. The same shapes as the kit's generator makes, corner for corner (tests/pilot/bicycle.test.mjs), on the nodes
// and drives of ./bicycle.js: whatever steers, rolls and pedals the old model turns this one as well.
//
// Differences from the kit: its colours become tints of the materials there are; its open or wrongly turned sheets, drawn there
// from both sides, face outwards here, and the mudguards have a second skin for their inside. Three pieces that lie in one plane
// with others in the kit, and would flicker, are a little longer or bent elsewhere: marked MOVED.
//
// MODELLED after photographs and a maker's catalogue of ordinary Indian roadsters; no brand, no measured bicycle of Puri. The
// colours are baked: no part has the material car_paint, so the tint of a vehicle does not colour it once more.

import { rotationX, translation } from '../../shared/mesh_builder.js';
import { RigBuilder } from '../form.js';
import { SPECS } from '../specs.js';
import { slope } from './pedal_drive.js';

const TAU = 2 * Math.PI;
const { steering } = SPECS.bicycle;
const R = 0.356;
const FRONT = [0, R, 0.525];
const REAR = [0, R, -0.525];
const CRANK = [0, 0.29, -0.07];

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / Math.sqrt(dot(a, a)));
const between = (a, b, t) => add(mul(a, 1 - t), mul(b, t));

/** Colours of the kit as light (linear) and the material that shows them. */
export const PAINTS = Object.freeze({
  enamel_black: ['metal_painted', 0.027, 0.032, 0.03],
  chain_case: ['metal_painted', 0.035, 0.038, 0.031],
  rim_dust: ['metal_painted', 0.145, 0.124, 0.092],
  chrome: ['metal_bare', 0.45, 0.44, 0.39],
  steel_dull: ['metal_bare', 0.18, 0.18, 0.155],
  bearing: ['metal_bare', 0.09, 0.096, 0.09],
  rubber: ['rubber', 0.024, 0.023, 0.02],
  rubber_tread: ['rubber', 0.031, 0.029, 0.024],
  grip: ['rubber', 0.021, 0.017, 0.013],
  leather: ['plastic', 0.04, 0.028, 0.019],
  leather_edge: ['plastic', 0.075, 0.047, 0.025],
  white_reflector: ['plastic', 0.57, 0.55, 0.45],
  rear_red: ['plastic', 0.43, 0.018, 0.01],
  amber: ['plastic', 0.66, 0.24, 0.025],
  warm_pinstripe: ['plastic', 0.29, 0.215, 0.075],
});
/** Mean colours of those materials (src/materials/index.js), which a tint multiplies. */
export const BASES = Object.freeze({ metal_painted: 0xeae9e5, metal_bare: 0xb6b9bb, rubber: 0x2e2e31, plastic: 0xe8e6e1 });
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** Factors of red, green and blue by paint. */
const FACTORS = Object.fromEntries(Object.entries(PAINTS).map(([paint, [material, ...rgb]]) => [paint, rgb.map((v, k) => v / linear(((BASES[material] >> (16 - 8 * k)) & 255) / 255))]));

/** Triangles by paint, in the frame of one node. */
class Shape {
  constructor() {
    this.faces = [];
  }

  /** @param {number[][] | null} [n] normals of the corners @param {number[] | null} [away] a flat face looks away from this point */
  tri(paint, a, b, c, n = null, away = null) {
    let normal = unit(cross(sub(b, a), sub(c, a)));
    let normals = n ?? [normal, normal, normal];
    const turned = n ? normals.reduce((sum, q) => sum + dot(normal, q), 0) < 0 : away !== null && dot(normal, sub(a, away)) < 0;
    if (turned) {
      [b, c] = [c, b];
      normal = mul(normal, -1);
      normals = n ? [n[0], n[2], n[1]] : [normal, normal, normal];
    }
    this.faces.push({ paint, corners: [a, b, c], normals, normal });
  }

  quad(paint, a, b, c, d, n = null, away = null) {
    this.tri(paint, a, b, c, n && [n[0], n[1], n[2]], away);
    this.tri(paint, a, c, d, n && [n[0], n[2], n[3]], away);
  }

  /** The same sheet once more, seen from its other side. */
  backed(draw) {
    const from = this.faces.length;
    draw();
    for (const { paint, corners: [a, b, c], normals: [p, q, r], normal } of this.faces.slice(from)) {
      this.faces.push({ paint, corners: [a, c, b], normals: [p, r, q].map((v) => mul(v, -1)), normal: mul(normal, -1) });
    }
  }

  tube(paint, path, radius, n = 8, caps = true) {
    const last = path.length - 1;
    const radii = Array.isArray(radius) ? radius : path.map(() => radius);
    const axis = Math.abs(unit(sub(path[last], path[0]))[0]) < 0.84 ? [1, 0, 0] : [0, 1, 0];
    const normals = path.map((_, i) => {
      const t = unit(sub(path[Math.min(i + 1, last)], path[Math.max(i - 1, 0)]));
      const u = unit(cross(t, axis));
      const v = cross(t, u);
      return Array.from({ length: n }, (_, k) => add(mul(u, Math.cos((k * TAU) / n)), mul(v, Math.sin((k * TAU) / n))));
    });
    const rings = path.map((p, i) => normals[i].map((q) => add(p, mul(q, radii[i]))));
    for (let i = 0; i < last; i++) for (let k = 0; k < n; k++) {
      const l = (k + 1) % n;
      this.quad(paint, rings[i][k], rings[i][l], rings[i + 1][l], rings[i + 1][k], [normals[i][k], normals[i][l], normals[i + 1][l], normals[i + 1][k]]);
    }
    if (caps) for (let k = 0; k < n; k++) {
      const l = (k + 1) % n;
      this.tri(paint, path[0], rings[0][l], rings[0][k], null, path[1]);
      this.tri(paint, path[last], rings[last][k], rings[last][l], null, path[last - 1]);
    }
  }

  box(paint, [x, y, z], [w, h, d]) {
    const v = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(([a, b, c]) => [x + (a * w) / 2, y + (b * h) / 2, z + (c * d) / 2]);
    for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [0, 1, 5, 4], [3, 7, 6, 2]]) this.quad(paint, ...q.map((i) => v[i]), null, [x, y, z]);
  }

  /** Surface round the axle through 0 from a profile of [x, radius]; it looks away from the middle of the wheel. */
  turned(paint, profile, n) {
    const at = (x, r, k) => [x, r * Math.cos((TAU * k) / n), r * Math.sin((TAU * k) / n)];
    for (let i = 0; i + 1 < profile.length; i++) for (let k = 0; k < n; k++) {
      const [[x, r], [xx, rr], l] = [profile[i], profile[i + 1], (k + 1) % n];
      this.quad(paint, at(x, r, k), at(x, r, l), at(xx, rr, l), at(xx, rr, k), null, at(0, r, k + 0.5));
    }
  }

  tyre(paint, radius, minor, n, s) {
    const major = radius - minor;
    const point = (i, j) => {
      const [t, f] = [(TAU * i) / n, (TAU * j) / s];
      const r = major + minor * Math.cos(f);
      return [[minor * Math.sin(f), r * Math.cos(t), r * Math.sin(t)], unit([Math.sin(f) / minor, (Math.cos(f) * Math.cos(t)) / minor, (Math.cos(f) * Math.sin(t)) / minor])];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) {
      const [k, l] = [(i + 1) % n, (j + 1) % s];
      const [a, b, c, d] = [point(i, j), point(k, j), point(k, l), point(i, l)];
      this.quad(paint, a[0], b[0], c[0], d[0], [a[1], b[1], c[1], d[1]]);
    }
  }

  /** Into a mesh, whose origin is `origin` in the frame of the vehicle. */
  into(mb, origin) {
    const round = (v) => Math.round(v * 1e7) / 1e7;
    const lists = new Map();
    for (const { paint, corners, normals, normal } of this.faces) {
      const [material] = PAINTS[paint];
      if (!lists.has(material)) lists.set(material, { positions: [], normals: [], uvs: [], tints: [], indices: [], seen: new Map() });
      const list = lists.get(material);
      // The kit has no texture coordinates: metres along the two axes a face is widest to.
      const [ax, ay, az] = normal.map(Math.abs);
      const [u, v] = ax >= ay && ax >= az ? [2, 1] : ay >= az ? [0, 2] : [0, 1];
      corners.forEach((corner, i) => {
        const p = corner.map(round);
        const n = unit(normals[i]).map(round);
        const key = `${paint} ${u}${v} ${p} ${n}`;
        let index = list.seen.get(key);
        if (index === undefined) {
          list.seen.set(key, (index = list.positions.length / 3));
          list.positions.push(...p);
          list.normals.push(...n);
          list.uvs.push(p[u], p[v]);
          // Small differences of tone, as in the kit.
          const t = 0.93 + 0.045 * Math.sin(p[0] * 53 + p[1] * 39 + p[2] * 27) + 0.025 * Math.sin(p[0] * 99 - p[2] * 51);
          list.tints.push(...[t, t * 0.985, t * 0.96].map((k, c) => Math.round(255 * encoded(Math.min(1, FACTORS[paint][c] * k)))), 255);
        }
        list.indices.push(index);
      });
    }
    mb.within(translation(...origin), () => {
      for (const [material, { seen: _, ...geometry }] of lists) mb.emit(material, geometry);
    });
  }
}

function wheel(rear) {
  const g = new Shape();
  const round = (r, t) => [0, r * Math.cos(t), r * Math.sin(t)];
  g.tyre('rubber', R, 0.019, 44, 8);
  g.turned('chrome', [[0.013, 0.321], [0.0145, 0.337], [-0.0145, 0.337], [-0.013, 0.321]], 44);
  g.turned('rim_dust', [[0.0146, 0.323], [0.0146, 0.326]], 44);
  g.turned('rim_dust', [[-0.0146, 0.326], [-0.0146, 0.323]], 44);
  const spokes = rear ? 40 : 32;
  for (let i = 0; i < spokes; i++) {
    const t = (TAU * i) / spokes;
    const side = i % 2 ? 1 : -1;
    const a = add([0.032 * side, 0, 0], round(0.022, t + (i % 4 < 2 ? 0.42 : -0.42)));
    const b = add([0.009 * side, 0, 0], round(0.322, t));
    g.tube('steel_dull', [a, b], 0.00135, 4, false);
    if (i % 4 === 0) g.tube('bearing', [between(b, a, 0.022), b], 0.002, 4, false);
  }
  g.tube('bearing', [[-0.041, 0, 0], [0.041, 0, 0]], 0.017, 12);
  for (const s of [-1, 1]) {
    // MOVED by 3 mm behind the chain case: 0.029 in the kit.
    g.tube('chrome', [[rear && s < 0 ? -0.032 : s * 0.029, 0, 0], [s * 0.038, 0, 0]], 0.026, 12);
    g.tube('bearing', [[s * 0.04, 0, 0], [s * 0.054, 0, 0]], 0.009, 6);
  }
  const t = rear ? 0.32 : 0.63;
  g.tube('bearing', [round(0.321, t), round(0.304, t)], 0.0027, 6);
  return g;
}

function mudguard(g, centre, [from, to], rear) {
  const n = 18;
  const [a, b] = [(from * Math.PI) / 180, (to * Math.PI) / 180];
  const point = (i, j) => {
    const t = a + ((b - a) * i) / n;
    const r = R + 0.012 - j * j * 0.009;
    return add(centre, [j * 0.027, r * Math.cos(t), r * Math.sin(t)]);
  };
  g.backed(() => {
    for (let i = 0; i < n; i++) for (const j of [-1, 0]) g.quad(rear && i < 2 ? 'white_reflector' : 'enamel_black', point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1));
  });
  for (const s of [-1, 1]) g.tube('steel_dull', Array.from({ length: n / 2 + 1 }, (_, i) => point(i * 2, s)), 0.0016, 4, false);
  for (const s of [-1, 1]) g.tube('steel_dull', [add(centre, [s * 0.051, 0, 0]), point(rear ? 2 : n - 2, s)], 0.0026, 5);
}

function frame(g) {
  const c = 'enamel_black';
  const [headHigh, headLow, seatHigh] = [[0, 0.855, 0.3], [0, 0.741, 0.346], [0, 0.81, -0.235]];
  g.tube(c, [headLow, headHigh], 0.017);
  g.tube(c, [seatHigh, headHigh], 0.0145);
  g.tube(c, [CRANK, headLow], 0.017);
  g.tube(c, [CRANK, seatHigh], 0.015);
  for (const s of [-1, 1]) {
    g.tube(c, [[s * 0.026, 0.3, -0.085], [s * 0.04, 0.322, -0.34], [s * 0.048, R, REAR[2]]], [0.011, 0.01, 0.0095]);
    g.tube(c, [[s * 0.013, 0.798, -0.232], [s * 0.03, 0.65, -0.344], [s * 0.049, R, REAR[2]]], [0.01, 0.009, 0.008]);
  }
  g.tube('chrome', [[0, 0.808, -0.234], [0, 0.918, -0.266]], 0.013);
  g.tube('bearing', [[-0.041, 0.29, -0.07], [0.041, 0.29, -0.07]], 0.021);
  // MOVED: the collar of the seat ends 3 mm above the tube, with it in the kit.
  for (const [a, b, r] of [[between(headHigh, headLow, 0.12), between(headHigh, headLow, 0.21), 0.02], [between(headHigh, headLow, 0.82), between(headHigh, headLow, 0.91), 0.02], [[0, 0.79, -0.229], [0, 0.8129, -0.2359], 0.019]]) g.tube('steel_dull', [a, b], r, 10);
  for (const t of [0.48, 0.52, 0.56]) g.tube('warm_pinstripe', [between(CRANK, seatHigh, t), between(CRANK, seatHigh, t + 0.015)], 0.0156, 10, false);
  g.tube('chrome', [[0.021, 0.755, 0.338], [0.025, 0.54, 0.1], [0.032, 0.32, -0.065], [0.032, 0.372, -0.47]], 0.0025, 5);
}

function saddle(g) {
  const n = 10;
  const rings = [[-0.419, 0.044, 0.916, 0.943], [-0.388, 0.095, 0.914, 0.952], [-0.333, 0.096, 0.915, 0.956], [-0.267, 0.07, 0.922, 0.951], [-0.198, 0.041, 0.924, 0.946], [-0.145, 0.027, 0.925, 0.942], [-0.119, 0.016, 0.927, 0.937]];
  const point = ([z, w, low, high], i) => [w * Math.cos((TAU * i) / n), (low + high) / 2 + ((high - low) / 2) * Math.sin((TAU * i) / n), z];
  const centre = ([z, , low, high]) => [0, (low + high) / 2, z];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
    const [p, q, j] = [rings[k], rings[k + 1], (i + 1) % n];
    g.quad(i < n / 2 ? 'leather' : 'leather_edge', point(p, i), point(q, i), point(q, j), point(p, j), null, between(centre(p), centre(q), 0.5));
  }
  for (const [end, next] of [[rings[0], rings[1]], [rings.at(-1), rings.at(-2)]]) for (let i = 0; i < n; i++) g.tri('leather', centre(end), point(end, i), point(end, (i + 1) % n), null, centre(next));
  for (const s of [-1, 1]) {
    g.tube('steel_dull', [[s * 0.033, 0.905, -0.256], [s * 0.051, 0.908, -0.366]], 0.005, 6);
    g.tube('steel_dull', [[s * 0.014, 0.891, -0.259], [s * 0.034, 0.878, -0.311], [s * 0.056, 0.865, -0.37]], 0.0045, 6);
    g.tube('bearing', [[s * 0.056, 0.86, -0.37], [s * 0.056, 0.867, -0.37]], 0.018, 8);
    g.tube('steel_dull', Array.from({ length: 15 }, (_, i) => [s * 0.056 + 0.014 * Math.cos((TAU * i) / 8), 0.867 + i * 0.0027, -0.37 + 0.014 * Math.sin((TAU * i) / 8)]), 0.0028, 4, false);
    g.tube('bearing', [[s * 0.056, 0.905, -0.37], [s * 0.056, 0.914, -0.37]], 0.017, 8);
  }
  g.tube('bearing', [[-0.025, 0.89, -0.259], [0.025, 0.89, -0.259]], 0.012, 8);
}

function rack(g) {
  g.tube('enamel_black', [[-0.068, 0.779, -0.304], [-0.075, 0.779, -0.664], [-0.057, 0.779, -0.705], [0.057, 0.779, -0.705], [0.075, 0.779, -0.664], [0.068, 0.779, -0.304]], 0.0055, 5);
  for (const s of [-1, 1]) g.tube('steel_dull', [[s * 0.07, 0.775, -0.66], [s * 0.052, 0.608, -0.596], [s * 0.051, R, REAR[2]]], 0.005, 5);
  for (const x of [-0.026, 0.026]) g.tube('enamel_black', [[x, 0.777, -0.31], [x, 0.777, -0.704]], 0.0047, 5);
  for (const z of [-0.36, -0.49, -0.63]) g.tube('enamel_black', [[-0.068, 0.774, z], [0.068, 0.774, z]], 0.0045, 5);
  g.tube('steel_dull', [[-0.042, 0.783, -0.31], [-0.039, 0.797, -0.47], [-0.034, 0.787, -0.62], [0.034, 0.787, -0.62], [0.039, 0.797, -0.47], [0.042, 0.783, -0.31]], 0.0035, 5);
  g.tube('bearing', [[-0.059, R, REAR[2]], [-0.075, 0.39, -0.8], [0.075, 0.39, -0.8], [0.059, R, REAR[2]]], 0.006, 6);
  g.box('rear_red', [0, 0.49, -0.852], [0.032, 0.028, 0.012]);
}

/** Pressed case from the chain wheel to the sprocket, on the right. */
function chainCase(g) {
  const n = 14;
  const points = [[-0.525, 0.356, 0.052], [-0.07, 0.29, 0.103]].flatMap(([z, y, r]) => Array.from({ length: n }, (_, i) => [z + r * Math.cos((TAU * i) / n), y + r * Math.sin((TAU * i) / n)]));
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2) {
        const [a, b] = [out.at(-2), out.at(-1)];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const outline = [...half(points), ...half(points.slice().reverse())];
  const [cz, cy] = [0, 1].map((k) => outline.reduce((sum, p) => sum + p[k], 0) / outline.length);
  const at = ([z, y], x, k = 1) => [x, cy + (y - cy) * k, cz + (z - cz) * k];
  const inside = [-0.045, cy, cz];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    g.quad('chain_case', at(a, -0.029), at(b, -0.029), at(b, -0.054), at(a, -0.054), null, inside);
    g.tri('chain_case', [-0.029, cy, cz], at(b, -0.029), at(a, -0.029), null, inside);
    g.quad('enamel_black', at(a, -0.054), at(b, -0.054), at(b, -0.062, 0.91), at(a, -0.062, 0.91), null, inside);
    g.tri('chain_case', [-0.062, cy, cz], at(a, -0.062, 0.91), at(b, -0.062, 0.91), null, inside);
  });
  g.tube('bearing', [[-0.062, 0.29, -0.07], [-0.068, 0.29, -0.07]], 0.058, 16);
  g.tube('chrome', [[-0.068, 0.29, -0.07], [-0.075, 0.29, -0.07]], 0.011, 6);
  for (const z of [-0.4, -0.22]) g.tube('steel_dull', [[-0.064, 0.37, z], [-0.064, 0.374, z]], 0.0025, 5);
}

/** Bar, fork and front mudguard. */
function frontEnd() {
  const pivot = steering.pivot;
  const g = new Shape();
  g.tube('chrome', [[0, 0.855, 0.3], [0, 0.957, 0.26], [0, 0.974, 0.283]], 0.013);
  for (const s of [-1, 1]) {
    // MOVED: the last bend comes where the grip begins, 4 cm further on in the kit, where the bar came out of the grip.
    g.tube('chrome', [[0, 0.974, 0.283], [s * 0.105, 0.979, 0.288], [s * 0.171, 0.996, 0.238], [s * 0.216, 1, 0.193], [s * 0.292, 1, 0.14]], 0.0115);
    const [a, b] = [[s * 0.216, 1, 0.193], [s * 0.297, 1, 0.137]];
    g.tube('grip', [a, b], 0.0145);
    for (let j = 0; j < 5; j++) g.tube('rubber_tread', [between(a, b, 0.14 + j * 0.17), between(a, b, 0.18 + j * 0.17)], 0.015, 6, false);
    g.tube('steel_dull', [[s * 0.21, 0.993, 0.184], [s * 0.22, 0.965, 0.205], [s * 0.28, 0.961, 0.157]], 0.004, 6);
    g.tube('enamel_black', [[s * 0.026, 0.719, 0.349], [s * 0.038, 0.64, 0.39], [s * 0.048, 0.52, 0.46], [s * 0.052, 0.408, 0.506], [s * 0.051, R, FRONT[2]]], [0.0125, 0.012, 0.0105, 0.009, 0.007]);
  }
  g.tube('bearing', [[-0.04, 0.72, 0.352], [0.04, 0.72, 0.352]], 0.016);
  g.tube('steel_dull', [[0.055, 0.974, 0.268], [0.055, 0.994, 0.268]], 0.021, 10);
  g.tube('chrome', [[0.055, 0.994, 0.268], [0.055, 1.009, 0.268]], 0.023, 12);
  g.tube('steel_dull', [[0.025, 0.72, 0.35], [0.027, 0.49, 0.49], [0.03, 0.478, 0.525]], 0.003, 5, false);
  mudguard(g, FRONT, [-93, 68], false);
  // The kit measures this node from its pivot.
  for (const face of g.faces) face.corners = face.corners.map((p) => sub(p, pivot));
  return g;
}

function crank() {
  const g = new Shape();
  g.tube('bearing', [[-0.068, 0, 0], [0.068, 0, 0]], 0.011);
  for (const s of [-1, 1]) {
    g.tube('chrome', [[s * 0.052, 0, 0], [s * 0.061, 0, s * 0.142], [s * 0.103, 0, s * 0.165]], [0.01, 0.008, 0.007]);
    g.tube('bearing', [[s * 0.054, 0, 0], [s * 0.068, 0, 0]], 0.016, 6);
  }
  return g;
}

function pedal() {
  const g = new Shape();
  g.tube('steel_dull', [[-0.044, 0, 0], [0.044, 0, 0]], 0.004);
  for (const z of [-0.027, 0.027]) g.box('grip', [0, 0, z], [0.092, 0.021, 0.03]);
  for (const x of [-0.046, 0.046]) g.box('bearing', [x, 0, 0], [0.007, 0.016, 0.082]);
  for (const z of [-0.043, 0.043]) g.box('amber', [0, 0, z], [0.051, 0.011, 0.003]);
  return g;
}

/** The near level; further off the levels of ./bicycle.js stay in use. @returns {import('../form.js').Rig} */
export function build() {
  const rig = new RigBuilder('bicycle', 0);
  const body = new Shape();
  frame(body);
  saddle(body);
  rack(body);
  chainCase(body);
  mudguard(body, REAR, [-112, 68], true);
  body.into(rig.body, [0, 0, 0]);
  frontEnd().into(rig.node('bars', { pivot: steering.pivot, axis: steering.axis, drive: 'steer' }), steering.pivot);
  wheel(false).into(rig.node('front', { parent: 'bars', pivot: FRONT, drive: 'front' }), FRONT);
  wheel(true).into(rig.node('rear', { pivot: REAR, drive: 'rear' }), REAR);
  crank().into(rig.node('crank', { pivot: CRANK, drive: 'crank' }), CRANK);
  for (const s of [1, -1]) {
    const at = add(CRANK, [s * 0.103, 0, s * 0.165]);
    const solve = ({ crank: a = 0 }) => rotationX(-a - slope(a + (s > 0 ? Math.PI / 2 : 1.5 * Math.PI)));
    pedal().into(rig.node(s > 0 ? 'pedal_left' : 'pedal_right', { parent: 'crank', pivot: at, solve }), at);
  }
  return rig.build();
}
