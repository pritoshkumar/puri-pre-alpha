// Hood of the cycle rickshaw: oilcloth on four bent bows that turn about one bolt on each side of the tub. Put up it is a box of
// flat panels, creased where it goes over a bow, with a valance round the open front; laid back, the bows lean behind the seat
// and the cloth between them stands up in rolls. Matt, bleached on top, soiled along the edges. Pictures on it, never letters.

import { add, cross, normalize, scale, sub } from '../../shared/mesh_builder.js';
import { PI, Sheet, both, emitGrid, gridNormals, gridded, lerp, mix, pipe, profile, rounded, smooth, steps, turnedX } from '../form.js';
import { blend, patches, shade } from './kit.js';

const DEG = PI / 180;
const BOLT = [0.985, -0.5]; // y, z
const [HALF, BEND] = [0.424, 0.085];
const FLAT = HALF - BEND;
const SHOULDER = FLAT + (BEND * PI) / 2;
const BANDS = [0xa8332c, 0xe6dfcd, 0x3f78ab, 0xd9a62e];
const LINING = 0x8d7c62;
const DEEP = 0.0185; // middle of a bow below the cloth

/** Bows from the lower edge of the back to the front: angle from straight ahead in degrees, distance of the top from the bolt. The first is only the edge of the cloth. */
export const UP = [[172.5, 0.575], [138, 0.83], [115, 0.905], [94, 0.915], [73, 0.905]];
export const BACK = [[172.5, 0.575], [150.5, 0.8], [141.5, 0.85], [132.5, 0.865], [122.5, 0.87]];

/** Places over a bow, `w` metres from its middle: [x, metres below its top, share of the way from the roof (0) to the side (1)]. */
function over(w) {
  const q = Math.abs(w);
  const s = w < 0 ? -1 : 1;
  if (q <= FLAT) return [w, -0.014 * (1 - (q / FLAT) ** 2) ** 2, 0];
  if (q >= SHOULDER) return [s * HALF, BEND + q - SHOULDER, 1];
  const a = (q - FLAT) / BEND;
  return [s * (FLAT + BEND * Math.sin(a)), BEND * (1 - Math.cos(a)), a / (PI / 2)];
}

/**
 * The cloth of one hood.
 * @param {Array<[number, number]>} bows UP or BACK
 * @param {{rolls?: number, puff?: number, sag?: number, wave?: number}} o rolls: folds that stand up between two bows, `puff` high;
 *   sag: how deep a stretched panel hangs; wave: how far the loose sides swing
 */
export function hoodOn(bows, { rolls = 0, puff = 0.045, sag = 0.014, wave = 0.009 } = {}) {
  const at = ([angle, l], x, deep) => {
    const h = l - deep;
    return [x, BOLT[0] + h * Math.sin(angle * DEG), BOLT[1] + h * Math.cos(angle * DEG)];
  };
  const tops = bows.map((b) => at(b, 0, 0));
  /** Out of the roof between two bows. */
  const out = tops.slice(1).map((p, i) => normalize(cross([1, 0, 0], sub(tops[i], p))));
  const cloth = (i, w, t) => {
    const f = t - i;
    const [x, deep, side] = over(w);
    const [from, to] = [at(bows[i], x, deep), at(bows[i + 1], x, deep)];
    const p = mix(from, to, f);
    const width = Math.hypot(...sub(to, from));
    let d;
    if (rolls && i > 0) {
      const g = f * rolls - Math.min(rolls - 1, Math.floor(f * rolls + 1e-9));
      const uneven = 0.82 + 0.3 * patches([x, i * 0.7 + Math.floor(f * rolls) * 0.31, 3], 0.21);
      // No higher than wide: towards the bolt the folds get narrow and lie flat.
      d = Math.min(puff * uneven * (1 - 0.5 * side), (0.6 * width) / rolls) * Math.sqrt(Math.max(0, 1 - (2 * g - 1) ** 2));
    } else {
      const loose = side * smooth((deep - 0.02) / 0.22) * Math.min(1, width / 0.3);
      d = -sag * 4 * f * (1 - f) * (1 - 0.6 * side) + wave * loose * Math.sin(2 * PI * (1.6 * f + 0.37 * i)) + 0.004 * (1 - side) * Math.sin(9 * w + 7 * f + 2 * i) * 4 * f * (1 - f);
    }
    const a = side * (PI / 2);
    return add(p, scale([Math.sign(w) * Math.sin(a), out[i][1] * Math.cos(a), out[i][2] * Math.cos(a)], d));
  };
  // One sheet per fold: normals are taken inside it, so that the crease between two of them stays sharp.
  const pieces = [];
  for (let i = 0; i + 1 < bows.length; i++) {
    const n = rolls && i > 0 ? rolls : 1;
    for (let k = 0; k < n; k++) pieces.push({ i, t0: i + k / n, t1: i + (k + 1) / n, roll: n > 1 || (rolls > 0 && i > 0), sheet: new Sheet((w, t) => cloth(i, w, t), { flip: true, domain: [-1.1, 1.1, i + k / n, i + (k + 1) / n] }) });
  }
  return { bows, at, tops, pieces, rolls, puff };
}

/** Outline of the cloth between two bows; `reach`: how far it comes down along every bow, from the middle. */
function outline(reach, t0, t1) {
  const edge = (t) => {
    const k = Math.max(0, reach.findIndex(([u]) => u >= t - 1e-9) - 1);
    const [[a, p], [b, q]] = [reach[k], reach[k + 1]];
    return lerp(p, q, Math.min(1, (t - a) / (b - a)));
  };
  const side = [[t0, edge(t0)], ...reach.filter(([t]) => t > t0 + 1e-6 && t < t1 - 1e-6), [t1, edge(t1)]];
  return [...side.map(([t, w]) => [w, t]), ...side.reverse().map(([t, w]) => [-w, t])];
}

/** Bar painted in bands. */
function banded(mb, a, b, r, n, first, segs) {
  for (let k = 0; k < n; k++) mb.tube('metal_painted', [mix(a, b, k / n), mix(a, b, (k + 1) / n)], r, segs, { color: BANDS[(first + k) % 4], caps: k === n - 1 });
}

/** Iron and cane that carry the cloth. */
function bowsOf(mb, { bows, at }, near) {
  bows.slice(1).forEach((b, i) => {
    const [half, corner] = [HALF - 0.016 - i * 0.0035, BEND - 0.012]; // side by side at the bolt
    const foot = at(b, half, b[1]);
    const shoulder = at(b, half, BEND + DEEP);
    if (near) both(mb, () => banded(mb, foot, shoulder, 0.0085, 6, i, 5));
    const arch = near ? [0, 0.5, 1].map((k) => at(b, half - corner * (1 - Math.cos((k * PI) / 2)), BEND + DEEP - corner * Math.sin((k * PI) / 2))) : [shoulder, at(b, half - BEND, DEEP)];
    const path = [...arch, ...arch.map(([x, y, z]) => [-x, y, z]).reverse()];
    if (near) pipe(mb, 'wood', path, 0.0085, { segs: 5, color: 0xb59468 });
    else if (i === 0 || i === 3) pipe(mb, 'metal_painted', [foot, ...path, [-foot[0], foot[1], foot[2]]], 0.011, { segs: 3, color: BANDS[(i + 2) % 4] });
  });
  if (!near) return;
  // The bolt, with the rope and the strips of cloth that everybody ties there.
  both(mb, () => {
    turnedX(mb, 'metal_painted', [HALF - 0.02, ...BOLT], [[0, -0.02], [0.022, -0.02], [0.022, 0.018], [0.012, 0.02], [0.012, 0.03], [0, 0.031]], 8, { color: 0x6e4a3a });
    [[0xa8332c, 0.02, 0.15], [0xd9a62e, -0.012, 0.11], [0xe6dfcd, 0.004, 0.13]].forEach(([color, dz, l], k) => {
      const P = steps(0, 1, 3).map((t) => [-1, 1].map((s) => [HALF + 0.014 + 0.012 * Math.sin(3 * t + k) + 0.003 * k, BOLT[0] - 0.01 - l * t, BOLT[1] + dz + 0.011 * s * (1 - 0.3 * t) + 0.03 * t * (k - 1)]));
      emitGrid(mb, 'fabric', P, gridNormals(P, { flip: true }), { color, flip: true });
    });
  });
}

/**
 * Draw a hood.
 * @param {ReturnType<typeof hoodOn>} hood
 * @param {object} o
 * @param {Array<[number, number]>} o.reach see outline()
 * @param {[string, number]} o.cloth material and colour @param {number} o.bleach how much of the colour the sun has taken, 0..1
 * @param {number} o.border hem @param {number} o.straps bands down the back
 * @param {'arrows' | 'bird' | 'flowers'} o.picture painted on the back
 * @param {{h: number, color: number, fringe: number}} o.valance hangs from the front bow
 * @param {number | null} [o.sheet] colour of a piece of tarpaulin over the rolls
 */
export function drawHood(mb, lod, hood, { reach, cloth: [material, colour], bleach, border, straps, picture, valance, sheet = null }) {
  const near = lod === 0;
  const { pieces } = hood;
  const sun = (w, t, p) => {
    const roof = 1 - smooth((Math.abs(w) - FLAT) / (SHOULDER - FLAT));
    const pale = blend(colour, 0xd3c8b6, bleach * (0.35 + 0.65 * roof) * (0.4 + 0.8 * patches(p, 0.13)));
    return shade(pale, 0.8 + 0.3 * patches(p, 0.075) - 0.12 * smooth((Math.abs(w) - SHOULDER) / 0.3) * patches(p, 0.05));
  };
  const sides = near ? [0.1, 0.2, 0.32] : [];
  const half = near ? [0.17, FLAT, FLAT + BEND * 0.8, SHOULDER, ...sides.map((d) => SHOULDER + d)] : [FLAT, SHOULDER];
  const across = [...half.map((w) => -w).reverse(), ...(near ? [0] : []), ...half];
  const lines = (q) => (q.roll ? (near ? [0.18, 0.5, 0.82] : [0.5]) : near ? [0.12, 0.27, 0.42, 0.58, 0.73, 0.88] : []).map((k) => lerp(q.t0, q.t1, k));
  const hole = rounded([[-0.19, 0.3], [0.19, 0.3], [0.19, 0.86], [-0.19, 0.86]], near ? 0.03 : 0, 2);
  for (const q of pieces) {
    const deep = q.roll ? (_w, t) => lerp(0.42, 1, Math.sin(PI * ((t - q.t0) / (q.t1 - q.t0))) ** 0.7) : 1;
    q.sheet.trim(mb, material, q.i === 0 ? [outline(reach, q.t0, q.t1), hole] : [outline(reach, q.t0, q.t1)], across, lines(q), {
      tint: near ? sun : null, color: near ? 0xffffff : blend(colour, 0xd3c8b6, bleach * 0.5), ao: deep,
      // Folded cloth is one skin seen from both sides, stretched cloth has a lining.
      back: q.roll ? null : { material: 'plastic', color: blend(colour, LINING, 0.7), depth: 0.0045, ao: 0.6, hem: border, hemMaterial: 'plastic' },
    });
  }
  bowsOf(mb, hood, near);
  front(mb, hood, valance, near);
  if (sheet !== null) tarpaulin(mb, hood, sheet, border, near);
  if (!near) return;

  // Seams over the bows, hem along the lower edge, straps down the back.
  const strip = (q, path, width, color, lift = 0.006) => q.sheet.line(mb, 'plastic', gridded(path, across, lines(q), false), width, { lift, color });
  const [first] = pieces;
  for (const s of [-1, 1]) strip(first, [[s * 0.215, 0.02], [s * 0.215, 0.985]], 0.02, straps);
  strip(first, [[-0.19, 0.262], [0.19, 0.262]], 0.02, border);
  const foot = reach[0][1];
  strip(first, [[-foot + 0.01, 0.028], [foot - 0.01, 0.028]], 0.024, border, 0.0095);
  if (!hood.rolls) {
    for (const q of pieces.slice(1)) {
      const wide = Math.min(outline(reach, q.t0, q.t0 + 1e-3)[0][0], 0.98) - 0.012;
      strip(q, [[-wide, q.t0 + 0.035], [wide, q.t0 + 0.035]], 0.016, border, 0.0055);
    }
  }
  paint(mb, first, across, lines(first), picture, { border, straps });
}

/** Pictures on the two fields of the back beside the window. */
function paint(mb, { sheet }, across, along, picture, { border, straps }) {
  const patch = (ring, color, lift = 0.006) => sheet.trim(mb, 'plastic', [ring], across, along, { lift, color });
  // From metres on the cloth to its parameters: the back is about 0.45 m high.
  const on = (w0, t0, list) => list.map(([a, b]) => [w0 + a, t0 + b / 0.45]);
  const ccw = (ring) => (ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0) > 0 ? ring : ring.slice().reverse());
  if (picture === 'arrows') {
    // Two arrows with barbs, pointing up.
    for (const s of [-1, 1]) patch(ccw(on(s * 0.3, 0.2, [[-0.012, 0], [0.012, 0], [0.014, 0.06], [0.03, 0.055], [0.013, 0.09], [0.014, 0.13], [0.036, 0.122], [0, 0.2], [-0.036, 0.122], [-0.014, 0.13], [-0.013, 0.09], [-0.03, 0.055], [-0.014, 0.06]].map(([a, b]) => [a + s * 0.1 * b, b]))), border);
  } else if (picture === 'bird') {
    // A peacock-blue bird on a cream field, as a child would paint it.
    for (const s of [-1, 1]) {
      const turn = (list) => ccw(on(s * 0.3, 0.3, list.map(([a, b]) => [a * -s, b])));
      patch(turn([[-0.012, -0.03], [0.02, -0.02], [0.034, 0.02], [0.026, 0.07], [0.034, 0.12], [0.022, 0.142], [0.002, 0.135], [-0.008, 0.1], [-0.022, 0.05], [-0.04, 0.01], [-0.05, -0.06], [-0.03, -0.05]]), straps);
      patch(turn([[0.034, 0.12], [0.05, 0.123], [0.034, 0.134]]), border);
      for (const a of [0, 0.02]) patch(turn([[a, -0.028], [a + 0.006, -0.026], [a + 0.006, -0.062], [a, -0.062]]), border);
    }
  } else {
    for (const s of [-1, 1]) for (const [t, r] of [[0.32, 0.036], [0.66, 0.046]]) {
      patch(steps(0, 2 * PI, 20).slice(0, -1).map((a) => [s * 0.3 + r * (0.7 + 0.3 * Math.cos(5 * a)) * Math.cos(a), t + (r * (0.7 + 0.3 * Math.cos(5 * a)) * Math.sin(a)) / 0.45]), straps);
      patch(steps(0, 2 * PI, 8).slice(0, -1).map((a) => [s * 0.3 + r * 0.3 * Math.cos(a), t + (r * 0.3 * Math.sin(a)) / 0.45]), border, 0.009);
    }
  }
}

/** Band that hangs from the front bow, with a border and a fringe of small triangles. */
function front(mb, { bows, at, puff, rolls }, { h, color, fringe }, near) {
  const bow = bows[bows.length - 1];
  const ends = near ? [-1, -0.94, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 0.94, 1] : [-1, -0.8, 0.8, 1];
  const top = profile([[0, 0], [0.79, 0.001], [0.94, 0.024], [1, 0.06]]);
  const ahead = rolls ? puff * 0.3 : 0.004;
  const band = new Sheet((u, k) => {
    const p = at(bow, u * (HALF + 0.004), top(Math.abs(u)));
    const drop = h * k * (1 - 0.35 * smooth((Math.abs(u) - 0.8) / 0.2));
    // Its upper edge stands up a little, so that no light falls in between it and the roof.
    return add(p, [0, 0.003 - drop + 0.008 * Math.max(0, 1 - 4 * k), ahead + 0.012 * k * Math.sin(7 * u + 1) + (rolls ? 0.03 * k : 0)]);
  }, { domain: [-1, 1, 0, 1], flip: true });
  band.grid(mb, 'fabric', ends, near ? [0, 0.5, 1] : [0, 1], { tint: near ? (_u, _k, p) => shade(color, 0.8 + 0.34 * patches(p, 0.06)) : null, color: near ? 0xffffff : color });
  if (!near) return;
  band.line(mb, 'fabric', ends.map((u) => [u * 0.99, 0.86]), 0.012, { lift: 0.0028, color: fringe });
  const n = 22;
  for (let k = 0; k < n; k++) {
    const [a, b] = [lerp(-0.98, 0.98, k / n), lerp(-0.98, 0.98, (k + 1) / n)];
    mb.tri('fabric', band.at(a, 0.995), add(band.at((a + b) / 2, 1), [0, -0.026, 0.002]), band.at(b, 0.995), { color: k % 3 === 1 ? BANDS[3] : k % 3 ? 0xe6dfcd : fringe });
  }
}

/** Faded piece of woven tarpaulin laid over the rolls and tied at its yellow edges. */
function tarpaulin(mb, { tops, puff }, color, border, near) {
  const line = [add(tops[1], [0, -0.05, -0.052]), add(tops[1], [0, 0.028, -0.05]), add(tops[2], [0, 0.045, -0.035]), add(tops[3], [0, puff + 0.012, -0.012]), add(tops[4], [0, 0.034, 0.018]), add(tops[4], [0, -0.03, 0.045])];
  const path = [0, 1, 2].map((k) => profile(line.map((p, i) => [i, p[k]])));
  const sheet = new Sheet((x, t) => add([0, path[1](t), path[2](t)], [x, 0.007 * Math.sin(11 * x + 2.3 * t) + 0.005 * Math.sin(3.1 * t + 17 * x) - 0.03 * Math.max(0, Math.abs(x) - 0.2), 0]), { flip: true, domain: [-0.27, 0.27, 0, 5] });
  const xs = steps(-0.25, 0.25, near ? 6 : 1);
  const ts = steps(0, 5, near ? 10 : 5);
  const worn = (_x, _t, p) => shade(blend(color, 0xe2e6e6, 0.62 * smooth((patches(p, 0.045) - 0.35) / 0.4)), 0.85 + 0.25 * patches(p, 0.1));
  sheet.grid(mb, 'fabric', xs, ts, near ? { tint: worn } : { color: blend(color, 0xe2e6e6, 0.3) });
  for (const s of [-1, 1]) sheet.line(mb, 'fabric', ts.map((t) => [s * 0.246, t]), 0.026, { lift: near ? 0.0035 : 0.006, color: border });
}

/** The hood from far away: outside and lining as two skins that share their edge. */
export function farHood(mb, { at, bows, rolls, puff }, { reach, cloth: [, colour], bleach, valance, sheet = null }) {
  const down = profile(reach);
  const raised = bows.map(([angle, l], i) => [angle, l + (rolls && i ? puff * 0.6 : 0)]);
  const skin = raised.map((b, i) => [-down(i), -SHOULDER, -FLAT, FLAT, SHOULDER, down(i)].map((w) => {
    const [x, deep] = over(w);
    return at(b, x, Math.max(0, deep));
  }));
  const pale = blend(colour, 0xd3c8b6, bleach * 0.5);
  // The tarpaulin over the rolls is a colour in the middle of the skin.
  const tint = sheet === null ? null : (i, j) => blend(pale, blend(sheet, 0xe2e6e6, 0.3), j === 2 || j === 3 ? [0, 0.5, 1, 1, 0.6][i] : 0);
  emitGrid(mb, 'plastic', skin, gridNormals(skin), { ...(tint ? { tint } : { color: pale }), lift: 0.002 });
  emitGrid(mb, 'plastic', skin, gridNormals(skin, { flip: true }), { color: blend(colour, LINING, 0.7), ao: 0.6, flip: true, lift: -0.0005 });
  const last = raised[raised.length - 1];
  const band = [0, valance.h].map((h) => [-1, -0.8, 0.8, 1].map((u) => add(at(last, u * HALF, Math.abs(u) > 0.9 ? 0.06 : 0), [0, -h, 0.003])));
  emitGrid(mb, 'plastic', band, gridNormals(band), { color: valance.color, lift: 0.0005 });
  emitGrid(mb, 'plastic', band, gridNormals(band, { flip: true }), { color: shade(valance.color, 0.7), flip: true, lift: 0.0005 });
}
