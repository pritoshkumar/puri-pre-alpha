// Mask round the lamp of a commuter motorcycle: a shell of plastic that turns with the bars, the glass let into its front, on the
// taller one a dark visor. MODELLED after what many makers sell; no maker's shape is copied, nothing is written on it.

import { PI, Sheet, lerp, profile, rounded, steps } from '../form.js';
import { lens, shade } from './kit.js';

const DEG = PI / 180;
const SQUARE = 2 / 2.8; // how square the shell is seen from above
const BACK = 0.44; // its sides end here
const BLACK = 0x1f2022;

/** rows: height, half the width, how far ahead; lamp: corners of the glass seen from ahead; visor: everything above is dark. */
const MASKS = {
  tall: {
    rows: [[0.797, 0.06, 0.562], [0.84, 0.1, 0.612], [0.9, 0.125, 0.638], [0.955, 0.128, 0.622], [1.01, 0.113, 0.572], [1.056, 0.078, 0.512]],
    lamp: [[-0.05, 0.84], [0.05, 0.84], [0.098, 0.934], [0.082, 0.955], [-0.082, 0.955], [-0.098, 0.934]], visor: 0.984, bulb: 0.898,
  },
  wide: {
    rows: [[0.79, 0.08, 0.546], [0.83, 0.114, 0.598], [0.885, 0.128, 0.624], [0.935, 0.125, 0.61], [0.975, 0.106, 0.572], [1.004, 0.08, 0.532]],
    lamp: [[-0.088, 0.84], [0.088, 0.84], [0.1, 0.926], [-0.1, 0.926]], visor: null, bulb: 0.882,
  },
};

const shells = Object.fromEntries(Object.entries(MASKS).map(([name, { rows, ...rest }]) => {
  const [half, ahead] = [1, 2].map((k) => profile(rows.map((r) => [r[0], r[k]])));
  const [lo, hi] = [rows[0][0], rows[rows.length - 1][0]];
  const sheet = new Sheet((a, y) => {
    const [s, c] = [Math.sin(a), Math.max(0, Math.cos(a))];
    return [half(y) * Math.sign(s) * Math.abs(s) ** SQUARE, y, lerp(BACK, ahead(y), c ** SQUARE)];
  }, { domain: [-PI / 2, PI / 2, lo, hi] });
  /** Direction in which the shell is x metres beside the middle. */
  const angle = (x, y) => Math.sign(x) * Math.asin(Math.min(1, Math.abs(x) / half(y)) ** (1 / SQUARE));
  return [name, { sheet, angle, lo, hi, ...rest }];
}));

/** A place `lift` metres in front of the shell, by direction (radians, 0 ahead) and height. */
export const onMask = (kind, a, y, lift) => shells[kind].sheet.point(a, y, lift);

/** @param {'tall' | 'wide'} kind @param {[string, number]} paint material and colour of the shell */
export function lampMask(mb, lod, kind, [material, color]) {
  const { sheet, angle, lo, hi, lamp, visor, bulb } = shells[kind];
  const near = lod === 0;
  const as = (near ? [-90, -74, -57, -41, -24, -8, 8, 24, 41, 57, 74, 90] : [-90, -52, -18, 18, 52, 90]).map((d) => d * DEG);
  const top = visor ?? hi;
  const ys = steps(lo, top, near ? 7 : 2);
  const back = { material: 'plastic', color: BLACK, depth: 0.004, ao: 0.45, hem: near ? undefined : false };
  sheet.grid(mb, material, as, ys, { color, back });
  if (visor !== null) sheet.grid(mb, 'plastic', as, steps(top, hi, near ? 3 : 1), { color: BLACK, back });
  if (!near) return sheet.trim(mb, 'plastic', [lamp.map(([x, y]) => [angle(x, y), y])], as, ys, { lift: 0.004, color: 0xd6dadc });
  const middle = (lamp[0][1] + lamp[2][1]) / 2;
  const ring = (more) => rounded(lamp.map(([x, y]) => [x + Math.sign(x) * more, y + Math.sign(y - middle) * more]), 0.014, 3).map(([x, y]) => [angle(x, y), y]);
  sheet.trim(mb, 'plastic', [ring(0.008)], as, ys, { lift: 0.0032, color: BLACK, skirt: 0.0036 });
  // Glass, bright by itself: a mirror would show the dark road there. Fields of the reflector behind it, and the bulb.
  const field = (a, y) => shade(0xf3f6f7, (0.82 + 0.18 * Math.cos(9 * a)) * (0.86 + 0.14 * Math.cos((y - middle) * 60)));
  sheet.trim(mb, 'plastic', [ring(0)], as, ys, { lift: 0.006, tint: field, skirt: 0.003 });
  for (const s of [-1, 1]) sheet.line(mb, 'metal_bare', [ring(-0.012)[0], ring(-0.012)[4]].map(([a, y]) => [s * Math.abs(a), y]), 0.004, { lift: 0.0085, color: 0xffffff });
  return lens(mb, sheet.place(0, bulb, 0.0062), 0.025, 0.021, 0.006, 0xfbeec2, 0, { rim: 0x8f979b, closed: true });
}

/** The same from far away: three facets across and three up, the middle one is the glass. */
export function lampMaskFar(mb, kind, [material, color]) {
  const { sheet, lo, hi, lamp, visor } = shells[kind];
  const as = [-76, -38, 38, 76].map((d) => d * DEG);
  const ys = [lo, lamp[0][1], lamp[2][1], hi];
  const P = as.map((a) => ys.map((y) => sheet.at(a, y)));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const [key, tone] = i === 1 && j === 1 ? ['plastic', 0xd6dadc] : j === 2 && visor !== null ? ['plastic', BLACK] : [material, color];
    mb.quad(key, P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1], { color: tone });
  }
  mb.face('plastic', [...P[0], ...P[3].slice().reverse()], { color: BLACK, ao: 0.6 });
  mb.face('plastic', P.map((column) => column[3]), { color: BLACK });
}
