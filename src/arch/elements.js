// Things attached to a wall: mouldings, columns and arches, railings, parapets, balconies, sunshades, pipes, machines.
// Everything is drawn in the frame that the pen currently has: z = 0 is the plaster, +z the street.

import { Rng } from '../shared/rng.js';
import { B, D, F, L, R, T, mix, shade, shifted, sideFrame } from './pen.js';

const WHITE = 0xffffff;
/** Zinc-coated pipe, as a plain colour for material `cable`. */
const GALVANISED = 0xa4a7a6;

/** Moulding along a whole strip, mitred with its neighbours. */
export function course(pen, s, y0, y1, d, m, c, ao = 0.95, faces = F | T | D) {
  const a = -s.mLeft * d;
  const b = s.L + s.mRight * d;
  if (faces & F) pen.front(m, a, b, y0, y1, d, c, ao);
  if (faces & T) pen.face(m, [a, y1, d, b, y1, d, s.L, y1, 0, 0, y1, 0], c, ao);
  if (faces & D) pen.face(m, [0, y0, 0, s.L, y0, 0, b, y0, d, a, y0, d], c, [0.4, 0.4, 0.65, 0.65]);
  if (!s.cLeft) pen.left(m, 0, 0, d, y0, y1, c, ao);
  if (!s.cRight) pen.right(m, s.L, 0, d, y0, y1, c, ao);
}

/** Cornice of the older buildings: three steps outwards. */
export function cornice(pen, s, y, c, size = 1, m = 'plaster') {
  course(pen, s, y - 0.26 * size, y - 0.17 * size, 0.06 * size, m, shade(c, 0.94));
  course(pen, s, y - 0.17 * size, y - 0.07 * size, 0.13 * size, m, c);
  course(pen, s, y - 0.07 * size, y, 0.21 * size, m, shade(c, 1));
}

// --- columns and arches ----------------------------------------------------------------------------------------------

/** Free-standing post at x, centred on z, from y0 to y1. */
export function post(pen, kind, x, z, half, y0, y1, c, trim, detail, arched = false) {
  const h = y1 - y0;
  if (kind === 'timber') {
    const m = 'wood';
    pen.box(m, x - half, x + half, y0 + 0.12, y1, z - half, z + half, WHITE, F | B | L | R, 0.8);
    pen.box('stone_khondalite', x - half - 0.05, x + half + 0.05, y0, y0 + 0.14, z - half - 0.05, z + half + 0.05, WHITE, F | B | L | R | T, 0.85);
    if (detail < 2) {
      pen.box(m, x - half - 0.04, x + half + 0.04, y1 - 0.12, y1, z - half - 0.02, z + half + 0.02, WHITE, F | B | L | R | D, 0.7);
      // Curved brackets under the beam, as two straight struts.
      for (const dir of [-1, 1]) {
        const a = [x + dir * half, y1 - 0.42];
        const b = [x + dir * (half + 0.36), y1 + 0.04]; // Ends inside the beam.
        if (dir > 0) pen.bar(m, a[0], a[1], b[0], b[1], 0.055, z - 0.025, z + 0.025, WHITE, 0.7);
        else pen.bar(m, b[0], b[1], a[0], a[1], 0.055, z - 0.025, z + 0.025, WHITE, 0.7);
      }
    }
    return;
  }
  const m = 'plaster';
  if (kind === 'round') {
    const sides = detail === 0 ? 12 : detail < 3 ? 8 : 6;
    const r = half;
    if (detail >= 2) pen.round(m, x, z, [r * 1.2, y0, r, y0 + 0.16, r, y1 - 0.08], sides, c, 0.92, { aoLow: 0.75 });
    else if (detail === 1) pen.round(m, x, z, [r * 1.3, y0, r * 1.3, y0 + 0.1, r, y0 + 0.18, r * 0.9, y1 - 0.22, r * 1.25, y1 - 0.08], sides, c, 0.92, { aoLow: 0.75 });
    else pen.round(m, x, z, [r * 1.35, y0, r * 1.35, y0 + 0.1, r * 1.12, y0 + 0.16, r, y0 + 0.2, r * 0.9, y1 - 0.24, r * 1.1, y1 - 0.2, r * 1.1, y1 - 0.15, r * 1.3, y1 - 0.08], sides, c, 0.92, { aoLow: 0.75 });
    pen.box(m, x - r * 1.35, x + r * 1.35, y1 - 0.08, y1, z - r * 1.35, z + r * 1.35, trim, F | B | L | R | D, 0.85);
    return;
  }
  const faces = F | B | L | R;
  pen.front(m, x - half, x + half, y0, y1, z + half, c, 0.75, 0.9);
  pen.back(m, x - half, x + half, y0, y1, z - half, c, 0.6, 0.7);
  pen.left(m, x - half, z - half, z + half, y0, y1, c, 0.68, 0.8);
  pen.right(m, x + half, z - half, z + half, y0, y1, c, 0.68, 0.8);
  if (detail >= 2) return;
  const o = 0.03;
  pen.box(m, x - half - o, x + half + o, y0, y0 + 0.16, z - half - o, z + half + o, trim, faces | T, 0.8);
  if (!arched) pen.box(m, x - half - o, x + half + o, y1 - Math.min(0.12, h * 0.1), y1, z - half - o, z + half + o, trim, faces | D, 0.85);
}

/** Points of an arch from its left springing (-1, 0) to the right one (1, 0), in units of half its width. */
const ARCHES = {
  round: (n) => Array.from({ length: n + 1 }, (_, i) => [-Math.cos((Math.PI * i) / n), Math.sin((Math.PI * i) / n)]),
  segment: (n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = 0.93 - (1.86 * i) / n;
    return [-Math.sin(a) / Math.sin(0.93), (Math.cos(a) - Math.cos(0.93)) / Math.sin(0.93)];
  }),
  // Foils along a round arch; their joints point inwards.
  cusped: (n, foils = 7) => {
    const out = [];
    const per = n >= 12 ? 3 : 2;
    for (let k = 0; k < foils; k++) {
      const a0 = Math.PI * (1 - k / foils);
      const a1 = Math.PI * (1 - (k + 1) / foils);
      const p = [Math.cos(a0) * 0.98, Math.sin(a0) * 0.94];
      const q = [Math.cos(a1) * 0.98, Math.sin(a1) * 0.94];
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const r = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2;
      const len = Math.hypot(mid[0], mid[1]) || 1;
      const dir = [mid[0] / len, mid[1] / len];
      for (let i = k === 0 ? 0 : 1; i <= per; i++) {
        const w = (Math.PI * i) / per;
        const t = -Math.cos(w);
        const bulge = Math.sin(w) * r * 0.72;
        out.push([Math.max(-1, Math.min(1, mid[0] + ((q[0] - p[0]) / 2) * t + dir[0] * bulge)), Math.max(0, mid[1] + ((q[1] - p[1]) / 2) * t + dir[1] * bulge)]);
      }
    }
    return out;
  },
};
const RISE = { round: 1, segment: 0.5, cusped: 1.08 };

/** Height an arch of this kind needs above its springing. */
export const archRise = (kind, width) => (RISE[kind] ?? 1) * (width / 2);

/**
 * Masonry between an arch and the rectangle around it: front, soffit, and the back where people get behind it.
 * The rectangle x0..x1, yS..y1 is a hole of the wall; the arch springs at yS.
 */
export function archFill(pen, kind, x0, x1, yS, y1, thick, m, c, trim, detail, back) {
  const n = [14, 10, 6, 5, 4, 4][detail];
  if (detail >= 2 && kind === 'cusped') kind = 'round';
  const w = (x1 - x0) / 2;
  const cx = (x0 + x1) / 2;
  const k = Math.min(1, (y1 - yS - 0.03) / (RISE[kind] * w));
  const curve = ARCHES[kind](n).map(([x, y]) => [cx + x * w, yS + y * w * k]);
  // The foils start a little inside the opening.
  if (curve[0][0] > x0 + 1e-4 || curve[0][1] > yS + 1e-4) curve.unshift([x0, yS]);
  if (curve[curve.length - 1][0] < x1 - 1e-4 || curve[curve.length - 1][1] > yS + 1e-4) curve.push([x1, yS]);
  const last = curve.length - 1;
  // Fans from both upper corners; the crown is reached from the middle of the top edge.
  const crown = curve.reduce((a, q, i) => (q[1] > curve[a][1] ? i : a), 0);
  // The raised band along the arch stands `lip` in front of the wall.
  const lip = detail < 2 ? 0.03 : 0;
  const soffit = (a, b) => pen.face(m, [a[0], a[1], lip, a[0], a[1], -thick, b[0], b[1], -thick, b[0], b[1], lip], c, [0.8, 0.5, 0.5, 0.8]);
  for (let i = 0; i < last; i++) {
    const a = curve[i];
    const b = curve[i + 1];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-4) continue;
    const corner = i < crown ? x0 : x1;
    if (Math.abs((a[0] - corner) * (b[1] - y1) - (b[0] - corner) * (a[1] - y1)) > 1e-6) {
      pen.face(m, [corner, y1, 0, a[0], a[1], 0, b[0], b[1], 0], c, 0.95);
      if (back) pen.face(m, [corner, y1, -thick, b[0], b[1], -thick, a[0], a[1], -thick], c, 0.6);
    }
    soffit(a, b);
  }
  const top = curve[crown];
  pen.face(m, [x0, y1, 0, top[0], top[1], 0, x1, y1, 0], c, 0.95);
  if (back) pen.face(m, [x0, y1, -thick, x1, y1, -thick, top[0], top[1], -thick], c, 0.6);
  if (detail < 2) {
    const d = lip;
    const t = 0.07;
    let prev = null;
    curve.forEach((q, i) => {
      const p0 = curve[Math.max(0, i - 1)];
      const p1 = curve[Math.min(last, i + 1)];
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      const nx = -(p1[1] - p0[1]) / len;
      const ny = (p1[0] - p0[0]) / len;
      const o = [Math.max(x0 - 0.02, Math.min(x1 + 0.02, q[0] + nx * t)), Math.min(y1 - 0.01, q[1] + ny * t)];
      if (prev && Math.hypot(q[0] - prev.q[0], q[1] - prev.q[1]) > 1e-3) {
        pen.face(m, [prev.q[0], prev.q[1], d, q[0], q[1], d, o[0], o[1], d, prev.o[0], prev.o[1], d], trim, 0.95);
        if (detail === 0) pen.face(m, [prev.o[0], prev.o[1], d, o[0], o[1], d, o[0], o[1], 0, prev.o[0], prev.o[1], 0], trim, 0.9);
      }
      prev = { q, o };
    });
  }
}

/** Flat pilaster with base and capital. */
export function pilaster(pen, x, w, y0, y1, c, trim, detail) {
  const d = 0.055;
  const m = 'plaster';
  pen.box(m, x - w / 2, x + w / 2, y0, y1, 0, d, c, F | L | R, 0.92);
  if (detail >= 2) return;
  pen.box(m, x - w / 2 - 0.03, x + w / 2 + 0.03, y0, y0 + 0.2, 0, d + 0.012, trim, F | L | R | T, 0.88);
  pen.box(m, x - w / 2 - 0.03, x + w / 2 + 0.03, y1 - 0.2, y1 - 0.12, 0, d + 0.02, trim, F | L | R | T | D, 0.92);
  pen.box(m, x - w / 2 - 0.05, x + w / 2 + 0.05, y1 - 0.09, y1, 0, d + 0.04, trim, F | L | R | D, 0.92);
}

// --- railings --------------------------------------------------------------------------------------------------------

/** One straight run from x0 to x1 at depth z, standing on y, h high. */
export function railing(pen, style, x0, x1, z, y, h, c, trim, detail) {
  const len = x1 - x0;
  if (len < 0.08) return;
  const steel = 'metal_painted';
  const ends = detail < 2 ? L | R : 0;
  const flat = (a, b, ya, yb, t = 0.0005) => {
    pen.front(steel, a, b, ya, yb, z + t, c, 0.92);
    pen.back(steel, a, b, ya, yb, z - t, c, 0.8);
  };
  switch (style) {
    case 'wall': {
      const m = 'plaster';
      pen.front(m, x0, x1, y, y + h - 0.07, z + 0.05, c, 0.9, 1);
      pen.back(m, x0, x1, y, y + h - 0.07, z - 0.05, c, 0.55, 0.75);
      pen.box(m, x0 - 0.02, x1 + 0.02, y + h - 0.07, y + h, z - 0.075, z + 0.075, trim, F | B | T | D | L | R, 0.95);
      if (detail < 2 && len > 0.9) {
        // Sunk fields, painted in the second colour.
        const n = Math.max(1, Math.round(len / 1.1));
        for (let i = 0; i < n; i++) {
          const a = x0 + (len * (i + 0.14)) / n;
          const b = x0 + (len * (i + 0.86)) / n;
          pen.box(m, a, b, y + h * 0.24, y + h * 0.68, z + 0.05, z + 0.068, trim, F | T | L | R | D, 0.92);
        }
      }
      break;
    }
    case 'baluster': {
      const m = 'plaster';
      pen.box(m, x0, x1, y, y + 0.09, z - 0.07, z + 0.07, trim, F | B | T, 0.85);
      pen.box(m, x0, x1, y + h - 0.1, y + h, z - 0.08, z + 0.08, trim, F | B | T | D | L | R, 0.95);
      const n = Math.max(1, Math.round(len / [0.2, 0.25, 0.32, 0.4, 0.8, 1.6][detail]));
      const a = y + 0.09;
      const g = h - 0.19;
      if (detail >= 2) {
        for (let i = 0; i < n; i++) {
          const mid = x0 + (len * (i + 0.5)) / n;
          pen.box(m, mid - 0.05, mid + 0.05, a, a + g, z - 0.04, z + 0.04, c, detail === 2 ? F | B : F, 0.92);
        }
        break;
      }
      const shape = detail === 0
        ? [0.05, a, 0.05, a + g * 0.1, 0.026, a + g * 0.18, 0.062, a + g * 0.42, 0.03, a + g * 0.74, 0.03, a + g * 0.86, 0.05, a + g * 0.92, 0.05, a + g]
        : [0.045, a, 0.06, a + g * 0.38, 0.032, a + g];
      for (let i = 0; i < n; i++) pen.round(m, x0 + (len * (i + 0.5)) / n, z, shape, detail === 0 ? 6 : 4, c, 0.92, { flat: detail > 0, turn: detail > 0 ? Math.PI / 4 : 0 });
      break;
    }
    case 'pipes': {
      pen.rod('metal_bare', x0, y + h - 0.02, z, x1, y + h - 0.02, z, 0.026, detail === 0 ? 5 : 3, WHITE, 0.95, undefined, detail === 0 ? 2 : 0);
      for (let i = 0; i < 3; i++) pen.wire([x0, y + 0.18 + ((h - 0.2) * i) / 3, z, x1, y + 0.18 + ((h - 0.2) * i) / 3, z], 0.017, GALVANISED, 0.95);
      const n = Math.max(1, Math.round(len / 1.2));
      for (let i = 0; i <= n; i++) pen.wire([x0 + 0.02 + ((len - 0.04) * i) / n, y, z, x0 + 0.02 + ((len - 0.04) * i) / n, y + h, z], 0.024, GALVANISED, 0.95);
      break;
    }
    case 'wood': {
      pen.box('wood', x0, x1, y + h - 0.07, y + h, z - 0.035, z + 0.035, WHITE, F | B | T | D | ends, 0.95);
      pen.box('wood', x0, x1, y + 0.1, y + 0.16, z - 0.025, z + 0.025, WHITE, F | B | T, 0.85);
      const n = Math.max(2, Math.round(len / [0.16, 0.18, 0.26, 0.4, 0.9, 1.8][detail]));
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.025 + ((len - 0.05) * i) / n;
        pen.box('wood', x - 0.02, x + 0.02, y + 0.16, y + h - 0.07, z - 0.02, z + 0.02, WHITE, detail === 0 ? F | B | L | R : F | B, 0.85);
      }
      break;
    }
    default: {
      // Welded flat steel.
      pen.box(steel, x0, x1, y + h - 0.045, y + h, z - 0.02, z + 0.02, c, F | B | T | D | ends, 0.95);
      flat(x0, x1, y + 0.09, y + 0.115);
      const n = Math.max(2, Math.round(len / [0.12, 0.16, 0.26, 0.45, 0.9, 1.8][detail]));
      const kind = detail < 2 ? Math.round(len * 100) % 3 : 0;
      for (let i = 0; i <= n; i++) {
        const x = x0 + (len * i) / n;
        pen.wire([x, y + 0.03, z, x, y + h - 0.045, z], 0.0075, c, 0.92);
      }
      // A second rail below the first, or a row of diamonds between the two.
      if (kind > 0) flat(x0, x1, y + h - 0.23, y + h - 0.212);
      if (kind > 1) {
        const cells = Math.max(1, Math.round(len / 0.36));
        const w = len / cells;
        for (let i = 0; i < cells; i++) {
          const cx = x0 + (i + 0.5) * w;
          const cy = y + h - 0.129;
          pen.face(steel, [cx - w * 0.34, cy, z + 0.012, cx, cy - 0.07, z + 0.012, cx + w * 0.34, cy, z + 0.012, cx, cy + 0.07, z + 0.012], c, 0.95);
        }
      }
    }
  }
}

/** Bars from the rail of a balcony up to the slab above: seen from both sides, one run from x0 to x1 at depth z. */
function cageBars(pen, x0, x1, z, y0, y1, c, detail) {
  const m = 'metal_painted';
  const n = Math.max(2, Math.round((x1 - x0) / [0.15, 0.2, 0.32, 0.6, 1, 2][detail]));
  for (let i = 0; i <= n; i++) pen.wire([x0 + ((x1 - x0) * i) / n, y0, z, x0 + ((x1 - x0) * i) / n, y1, z], 0.0065, c, 0.92);
  const y = y0 + (y1 - y0) * 0.55;
  pen.wire([x0, y, z, x1, y, z], 0.01, c, 0.92);
  pen.front(m, x0, x1, y1 - 0.03, y1, z + 0.0005, c, 0.92);
  if (detail < 3) pen.back(m, x0, x1, y1 - 0.03, y1, z - 0.0005, c, 0.8);
}

/** Balcony slab with railing on three sides; `cage`: height of the slab above when bars close it in. */
export function balcony(pen, b, style, colours, detail, cage) {
  const { x0, x1, y, depth } = b;
  const f = pen.f;
  const { wall, trim, rail } = colours;
  const t = 0.13;
  pen.box('plaster', x0, x1, y - t, y, 0, depth, trim, F | L | R, 0.95);
  pen.down('concrete', x0, x1, 0, depth, y - t, WHITE, 0.2, 0.4);
  pen.top('concrete', x0, x1, 0, depth, y, WHITE, 0.7, 0.95);
  const inset = style === 'wall' || style === 'baluster' ? 0.08 : 0.04;
  const h = 0.95;
  const c = style === 'wall' || style === 'baluster' ? wall : rail;
  // Solid railings have a thickness that has to close the corners.
  const e = style === 'wall' ? 0.05 : 0;
  railing(pen, style, x0 + inset - e, x1 - inset + e, depth - inset, y, h, c, trim, detail);
  if (cage) cageBars(pen, x0 + inset, x1 - inset, depth - inset, y + h, cage, rail, detail);
  // Facing left the run starts at the wall; facing right it starts at the outer corner.
  const side = Math.min(5, detail + 1);
  pen.frame(sideFrame(f, x0 + inset, 0, -1));
  railing(pen, style, 0, depth - inset + e, 0, y, h, c, trim, side);
  if (cage) cageBars(pen, 0, depth - inset, 0, y + h, cage, rail, side);
  pen.frame(sideFrame(f, x1 - inset, depth - inset + e, 1));
  railing(pen, style, 0, depth - inset + e, 0, y, h, c, trim, side);
  if (cage) cageBars(pen, 0, depth - inset, 0, y + h, cage, rail, side);
  pen.frame(f);
}

/** Tapered brackets below an old balcony or gallery. */
export function brackets(pen, x0, x1, y, depth, c, detail) {
  const n = Math.max(1, Math.round((x1 - x0) / 1.3));
  const w = 0.07;
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.12 + ((x1 - x0 - 0.24) * i) / n;
    const d = depth * 0.72;
    const h = 0.34;
    const m = 'plaster';
    pen.face(m, [x - w, y - h, 0, x + w, y - h, 0, x + w, y - 0.08, d, x - w, y - 0.08, d], c, [0.6, 0.6, 0.8, 0.8]);
    pen.front(m, x - w, x + w, y - 0.08, y, d, c, 0.85);
    if (detail < 2) {
      pen.face(m, [x - w, y - h, 0, x - w, y - 0.08, d, x - w, y, d, x - w, y, 0], c, 0.7);
      pen.face(m, [x + w, y - h, 0, x + w, y, 0, x + w, y, d, x + w, y - 0.08, d], c, 0.7);
    }
  }
}

/** Slab over the front door, with a thick painted edge. */
export function porch(pen, s, c, edge) {
  const { x0, x1, y, depth } = s;
  pen.box('plaster', x0, x1, y - 0.02, y + 0.12, 0, depth, edge, F | L | R, 0.95);
  pen.top('concrete', x0, x1, 0, depth, y + 0.12, c, 0.85, 1);
  pen.down('concrete', x0, x1, 0, depth, y - 0.02, WHITE, 0.4, 0.72);
}

/** Small sloping roof over a window, on two brackets: tiles, sheet or cement. */
export function hood(pen, s, m, c, trim, detail) {
  const { x0, x1, y, depth } = s;
  const up = y + 0.06 + depth * 0.42;
  const e = 0.045;
  pen.face(m, [x0, y, depth, x1, y, depth, x1, up, 0, x0, up, 0], c, [1, 1, 0.85, 0.85]);
  pen.front(m === 'roof_tile' ? 'wood' : 'plaster', x0, x1, y - e, y, depth, m === 'roof_tile' ? WHITE : trim, 0.95);
  pen.face('plaster', [x0, y - e, depth, x0, up - e, 0, x1, up - e, 0, x1, y - e, depth], WHITE, [0.72, 0.42, 0.42, 0.72]);
  pen.face('plaster', [x0, y - e, 0, x0, y - e, depth, x0, y, depth, x0, up, 0], trim, 0.88);
  pen.face('plaster', [x1, y - e, depth, x1, y - e, 0, x1, up, 0, x1, y, depth], trim, 0.88);
  if (detail >= 2) return;
  for (const x of [x0 + 0.05, x1 - 0.05]) {
    pen.face('wood', [x - 0.025, y - 0.3, 0.02, x + 0.025, y - 0.3, 0.02, x + 0.025, y - e, depth * 0.8, x - 0.025, y - e, depth * 0.8], WHITE, 0.7);
    pen.face('wood', [x - 0.025, y - 0.3, 0.02, x - 0.025, y - e, depth * 0.8, x - 0.025, y - e, depth * 0.8 - 0.07, x - 0.025, y - 0.22, 0], WHITE, 0.6);
    pen.face('wood', [x + 0.025, y - 0.3, 0.02, x + 0.025, y - 0.22, 0, x + 0.025, y - e, depth * 0.8 - 0.07, x + 0.025, y - e, depth * 0.8], WHITE, 0.6);
  }
}

/** Concrete sunshade. */
export function sunshade(pen, s, c) {
  const { x0, x1, y, depth } = s;
  pen.face('concrete', [x0, y + 0.05, depth, x1, y + 0.05, depth, x1, y + 0.085, 0, x0, y + 0.085, 0], c, [1, 1, 0.85, 0.85]);
  pen.front('plaster', x0, x1, y - 0.02, y + 0.05, depth, c, 0.95);
  pen.down('concrete', x0, x1, 0, depth, y - 0.02, WHITE, 0.4, 0.7);
  pen.face('plaster', [x0, y - 0.02, 0, x0, y - 0.02, depth, x0, y + 0.05, depth, x0, y + 0.085, 0], c, 0.9);
  pen.face('plaster', [x1, y - 0.02, depth, x1, y - 0.02, 0, x1, y + 0.085, 0, x1, y + 0.05, depth], c, 0.9);
}

/** Projecting frame around a window. */
export function boxFrame(pen, o, d, c, detail) {
  const t = 0.09;
  const [x0, x1, y0, y1] = [o.x0 - t, o.x1 + t, o.y0 - t, o.y1 + t];
  const m = 'plaster';
  if (detail >= 4) {
    // Its upper side only, as a hood.
    pen.front(m, x0, x1, o.y1, y1, d, c, 0.92);
    pen.down(m, x0, x1, 0, d, o.y1, c, 0.45, 0.7);
    pen.left(m, x0, 0, d, o.y1, y1, c, 0.9);
    pen.right(m, x1, 0, d, o.y1, y1, c, 0.9);
    pen.top(m, x0, x1, 0, d, y1, c, 0.9);
    return;
  }
  if (detail >= 2) {
    pen.front(m, x0, x1, o.y1, y1, d, c, 0.92);
    pen.front(m, x0, x1, y0, o.y0, d, c, 0.92);
    pen.front(m, x0, o.x0, o.y0, o.y1, d, c, 0.9);
    pen.front(m, o.x1, x1, o.y0, o.y1, d, c, 0.9);
    pen.left(m, x0, 0, d, y0, y1, c, 0.9);
    pen.right(m, x1, 0, d, y0, y1, c, 0.9);
    pen.down(m, x0, x1, 0, d, y0, c, 0.45, 0.7);
    pen.down(m, o.x0, o.x1, 0, d, o.y1, c, 0.45, 0.7);
    if (detail >= 3) return;
    pen.right(m, o.x0, 0, d, o.y0, o.y1, c, 0.7);
    pen.left(m, o.x1, 0, d, o.y0, o.y1, c, 0.7);
    return;
  }
  pen.box(m, x0, x1, o.y1, y1, 0, d, c, F | T | L | R | D, 0.92);
  pen.box(m, x0, x1, y0, o.y0, 0, d, c, F | T | L | R | D, 0.92);
  pen.box(m, x0, o.x0, o.y0, o.y1, 0, d, c, F | L | R, 0.9);
  pen.box(m, o.x1, x1, o.y0, o.y1, 0, d, c, F | L | R, 0.9);
}

// --- parapets --------------------------------------------------------------------------------------------------------

/**
 * Row of upright shapes, extruded backwards by t. Points in the wall plane, counter-clockwise, starting and ending on the
 * base; seen from the middle of the base nothing hides behind anything else.
 */
function cutouts(pen, m, shapes, t, c, ao, detail) {
  for (const outline of shapes) {
    const last = outline[outline.length - 1];
    const p = [[(outline[0][0] + last[0]) / 2, outline[0][1]], ...outline];
    const front = [];
    const back = [p[0][0], p[0][1], -t];
    for (const [x, y] of p) front.push(x, y, 0);
    for (let i = p.length - 1; i > 0; i--) back.push(p[i][0], p[i][1], -t);
    pen.face(m, front, c, ao);
    if (detail < 2) pen.face(m, back, c, ao * 0.8);
    if (detail >= 2) continue;
    for (let i = 1; i + 1 < p.length; i++) {
      const a = p[i];
      const b = p[i + 1];
      pen.face(m, [a[0], a[1], 0, a[0], a[1], -t, b[0], b[1], -t, b[0], b[1], 0], c, 0.9);
    }
  }
}

/**
 * Parapet of the given type on top of a strip between a and b. Solid lower parts are part of the wall mesh; this adds what
 * stands on them. `caps`: L and R for the ends of a solid parapet that stay open.
 */
export function parapet(pen, s, type, a, b, y, h, colours, detail, caps = 0) {
  const { wall, trim, mould } = colours;
  const m = colours.m ?? 'plaster';
  const len = b - a;
  const t = 0.12;
  if (len < 0.1) return;
  switch (type) {
    case 'merlon': {
      const base = h * 0.42;
      const n = Math.max(1, Math.round(len / 0.46));
      const w = len / n;
      const yb = y + base;
      const g = h - base;
      const shapes = [];
      for (let i = 0; i < n; i++) {
        const x = a + (i + 0.5) * w;
        const r = w * 0.41;
        shapes.push(detail === 0
          ? [[x + r, yb], [x + r, yb + g * 0.42], [x + r * 0.78, yb + g * 0.66], [x + r * 0.3, yb + g * 0.8], [x, yb + g], [x - r * 0.3, yb + g * 0.8], [x - r * 0.78, yb + g * 0.66], [x - r, yb + g * 0.42], [x - r, yb]]
          : [[x + r, yb], [x + r, yb + g * 0.5], [x + r * 0.55, yb + g * 0.8], [x, yb + g], [x - r * 0.55, yb + g * 0.8], [x - r, yb + g * 0.5], [x - r, yb]]);
      }
      cutouts(pen, m, shapes, t, wall, 0.95, detail);
      pen.top(m, a, b, -t, 0, yb, mould, 0.8);
      pen.back(m, a, b, y, yb, -t, wall, 0.7);
      break;
    }
    case 'zigzag': {
      const base = h * 0.35;
      const n = Math.max(1, Math.round(len / 0.62));
      const w = len / n;
      const yb = y + base;
      const g = h - base;
      const shapes = [];
      for (let i = 0; i < n; i++) shapes.push([[a + (i + 1) * w, yb], [a + (i + 0.5) * w, yb + g], [a + i * w, yb]]);
      cutouts(pen, m, shapes, t, wall, 0.95, detail);
      for (let i = 0; i < n; i++) {
        const x = a + (i + 0.5) * w;
        const e = 0.05;
        pen.face('plaster', [a + i * w, yb, 0.012, a + i * w + e * 1.6, yb, 0.012, x, yb + g - e * 1.6, 0.012, x, yb + g, 0.012], trim, 0.95);
        pen.face('plaster', [a + (i + 1) * w - e * 1.6, yb, 0.012, a + (i + 1) * w, yb, 0.012, x, yb + g, 0.012, x, yb + g - e * 1.6, 0.012], trim, 0.95);
      }
      pen.back(m, a, b, y, yb, -t, wall, 0.7);
      break;
    }
    case 'pierced': {
      // Cement blocks with round openings between a kerb and a rail.
      const lo = 0.14;
      const hi = 0.1;
      const g = h - lo - hi;
      const n = Math.max(1, Math.round(len / (detail < 3 ? g : g * 2.2)));
      const w = len / n;
      pen.back(m, a, b, y, y + lo, -t, wall, 0.7);
      pen.top(m, a, b, -t, 0, y + lo, mould, 0.75);
      pen.box(m, a, b, y + h - hi, y + h, -t, 0.02, trim, F | B | T | D, 0.95);
      const sides = detail === 0 ? 10 : detail < 3 ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const cx = a + (i + 0.5) * w;
        const cy = y + lo + g / 2;
        const rx = w * 0.4;
        const ry = g * 0.4;
        const at = (k) => {
          const q = (Math.PI * 2 * (k + 0.5)) / sides;
          return [cx + Math.cos(q) * rx, cy + Math.sin(q) * ry];
        };
        const rim = (p) => {
          // The same direction, pushed out to the edge of the block.
          const dx = p[0] - cx;
          const dy = p[1] - cy;
          const k = Math.min(w / 2 / (Math.abs(dx) || 1e-9), g / 2 / (Math.abs(dy) || 1e-9));
          return [cx + dx * k, cy + dy * k];
        };
        for (let k = 0; k < sides; k++) {
          const p = at(k);
          const q = at(k + 1);
          const P = rim(p);
          const Q = rim(q);
          const outer = [P[0], P[1], 0];
          // Take the corner of the block along when two rays end on different sides.
          if (Math.abs(Math.abs(P[0] - cx) - w / 2) > 1e-6 !== Math.abs(Math.abs(Q[0] - cx) - w / 2) > 1e-6) outer.push(cx + Math.sign(P[0] + Q[0] - 2 * cx) * (w / 2), cy + Math.sign(P[1] + Q[1] - 2 * cy) * (g / 2), 0);
          outer.push(Q[0], Q[1], 0, q[0], q[1], 0, p[0], p[1], 0);
          pen.face(m, outer, wall, 0.95);
          if (detail === 0) pen.face(m, [p[0], p[1], 0, q[0], q[1], 0, q[0], q[1], -t, p[0], p[1], -t], shade(wall, 0.9), 0.7);
        }
      }
      break;
    }
    case 'rail':
    case 'baluster': {
      const kerb = type === 'rail' ? 0.22 : 0.12;
      const f = pen.f;
      pen.top(m, a, b, -t, 0, y + kerb, mould, 0.8);
      pen.back(m, a, b, y, y + kerb, -t, wall, 0.7);
      pen.frame(shifted(f, 0, -t / 2));
      const n = Math.max(1, Math.round(len / 2.6));
      if (type === 'baluster') {
        for (let i = 0; i <= n; i++) {
          const x = Math.min(b - 0.1, Math.max(a + 0.1, a + (len * i) / n));
          pen.box('plaster', x - 0.1, x + 0.1, y + kerb, y + h + 0.05, -0.1, 0.1, trim, F | B | L | R | T, 0.95);
        }
        for (let i = 0; i < n; i++) railing(pen, 'baluster', a + (len * i) / n + 0.1, a + (len * (i + 1)) / n - 0.1, 0, y + kerb, h - kerb, colours.balusters, trim, Math.max(1, detail));
      } else railing(pen, colours.pipes ? 'pipes' : 'steel', a + 0.03, b - 0.03, 0, y + kerb, h - kerb, colours.rail, trim, Math.max(1, detail));
      pen.frame(f);
      break;
    }
    case 'crest': {
      // Curved gable in the middle of a low solid parapet.
      const base = h * 0.6;
      pen.top(m, a, b, -t, 0, y + base, mould, 0.8);
      pen.back(m, a, b, y, y + base, -t, wall, 0.7);
      const w = Math.min(len * 0.62, 5.5);
      const cx = (a + b) / 2;
      const g = Math.max(0.55, h * 0.95);
      const n = detail === 0 ? 14 : 8;
      const line = [];
      for (let i = 0; i <= n; i++) {
        const u = -1 + (2 * i) / n;
        const v = Math.abs(u);
        line.push([cx + (u * w) / 2, y + base + g * (v < 0.42 ? 0.72 + 0.28 * Math.sqrt(1 - (v / 0.42) ** 2) : 0.72 * (0.5 + 0.5 * Math.cos((Math.PI * (v - 0.42)) / 0.58)) ** 1.4 + 0.015)]);
      }
      for (let i = 0; i < n; i++) {
        const [p, q] = [line[i], line[i + 1]];
        if (Math.max(p[1], q[1]) < y + base + 0.01) continue;
        pen.face(m, [p[0], y + base, 0, q[0], y + base, 0, q[0], q[1], 0, p[0], p[1], 0], wall, 0.95);
        if (detail < 2) {
          pen.face(m, [q[0], y + base, -t, p[0], y + base, -t, p[0], p[1], -t, q[0], q[1], -t], wall, 0.75);
          pen.bar('plaster', p[0], p[1], q[0], q[1], 0.07, -t - 0.02, 0.03, trim, 0.95);
        }
      }
      if (detail < 2) medallion(pen, cx, y + base + g * 0.42, Math.min(0.24, g * 0.3), trim, detail);
      break;
    }
    default: {
      // Solid: the wall mesh has drawn its outside.
      pen.top(m, a, b, -t, 0, y + h, mould, 0.9);
      pen.back(m, a, b, y, y + h, -t, wall, 0.6, 0.9);
      // Its ends show next to a railing or a pierced parapet.
      if (caps & L) pen.left(m, a, -t, 0, y, y + h, wall, 0.8, 0.9);
      if (caps & R) pen.right(m, b, -t, 0, y, y + h, wall, 0.8, 0.9);
    }
  }
}

/** Lotus-like rosette in relief; ornament of the older houses. */
export function medallion(pen, cx, cy, r, c, detail, z = 0) {
  const n = detail === 0 ? 8 : 6;
  const m = 'plaster';
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const s = Math.PI / n;
    const p = (w, q) => [cx + Math.cos(w) * q, cy + Math.sin(w) * q];
    const t = p(a, r);
    const l = p(a + s * 0.95, r * 0.62);
    const e = p(a - s * 0.95, r * 0.62);
    pen.face(m, [cx, cy, z + 0.035, e[0], e[1], z + 0.012, t[0], t[1], z + 0.004], c, 0.95);
    pen.face(m, [cx, cy, z + 0.035, t[0], t[1], z + 0.004, l[0], l[1], z + 0.012], c, 0.9);
  }
}

// --- small things ----------------------------------------------------------------------------------------------------

/** Rain or waste pipe with sockets, and branches [{x, y}] that come from openings beside it. */
export function pipe(pen, x, y0, y1, r, m, c, detail, branches = []) {
  const z = r + 0.006;
  const sides = detail < 2 ? 5 : 3;
  pen.rod(m, x, y0, z, x, y1, z, r, sides, c, 0.85);
  if (detail === 0) for (let y = y0 + 1.1; y < Math.min(y1 - 0.4, y0 + 7); y += 2.4) pen.rod(m, x, y, z, x, y + 0.09, z, r * 1.2, 5, shade(c, 0.95), 0.9);
  if (detail < 3) for (const b of branches) pen.rod(m, b.x, b.y, z * 0.8, x, b.y - 0.05, z * 0.8, r * 0.7, 3, c, 0.85);
}

/** Leafy sprig on a card; u = 0 of the texture is its twig. (x, y, z): foot of the twig; `turn` from facing the front. */
function sprig(pen, x, y, z, w, h, turn, lean, c, v) {
  const l = pen.layer('leaf');
  l.room(4, 6);
  const { uShift, vShift } = pen;
  pen.uShift = pen.vShift = 0;
  const [cx, cz] = [Math.cos(turn), Math.sin(turn)];
  const at = (s, t) => [x + cx * s * w + lean * t * h * cz, y + t * h, z + cz * s * w - lean * t * h * cx];
  const [nx, nz] = [-cz * 0.6, cx * 0.6];
  const k = l.v;
  for (const [s, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) pen.vertex(l, ...at(s, t), nx, 0.8, nz, s * w, v + t * h, c, 0.75 + 0.25 * t);
  pen.triangle(l, k, k + 1, k + 2);
  pen.triangle(l, k, k + 2, k + 3);
  pen.uShift = uShift;
  pen.vShift = vShift;
}

/** Potted plant: tulsi, croton, money plant. `r`: radius of the pot. */
export function plant(pen, x, y, z, r, h, rng, detail) {
  const c = rng.pick([0xa2573a, 0xa2573a, 0x8f8d86, 0xd9d4c8, 0x3f6f8f]);
  pen.round('plastic', x, z, [r * 0.72, y, r, y + r * 1.7], detail < 2 ? 6 : 4, c, 0.9, { aoLow: 0.7 });
  const green = rng.pick([0x7f9f4f, 0x5f8f45, 0x94a857, 0xa8b060, 0x9f5f50]);
  const turn = rng.range(0, 1.5);
  const v = rng.range(0, 1);
  const n = detail < 2 ? 3 : 2;
  for (let i = 0; i < n; i++) sprig(pen, x, y + r * 1.5, z, Math.min(0.85, h * 1.15), h, turn + (Math.PI * i) / n, 0.12, green, v + i * 0.37);
}

/** Seedling of a fig that birds have sown on a ledge. */
export function weed(pen, x, y, z, h, rng) {
  const c = rng.pick([0x6f8f45, 0x5f7f3a, 0x84994f]);
  const [turn, v] = [rng.range(0, 1.5), rng.range(0, 1)];
  for (let i = 0; i < 2; i++) sprig(pen, x, y, z, h * 0.9, h, turn + 1.5 * i, 0.25, c, v + i * 0.37);
}

/** Outdoor unit of an air conditioner on brackets. */
export function airUnit(pen, x, y, detail) {
  const w = 0.4;
  const z0 = 0.09;
  const z1 = 0.37;
  pen.box('plastic', x - w, x + w, y, y + 0.55, z0, z1, 0xf2f1ea, F | L | R | T | D, 0.95);
  const cx = x - 0.1;
  const cy = y + 0.275;
  const n = detail === 0 ? 12 : 8;
  const ring = [];
  for (let i = 0; i < n; i++) ring.push(cx + Math.cos((Math.PI * 2 * i) / n) * 0.2, cy + Math.sin((Math.PI * 2 * i) / n) * 0.2, z1 + 0.003);
  pen.face('interior_dark', ring, WHITE, 0.95);
  if (detail === 0) {
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI * i) / 4;
      pen.bar('plastic', cx - Math.cos(a) * 0.2, cy - Math.sin(a) * 0.2, cx + Math.cos(a) * 0.2, cy + Math.sin(a) * 0.2, 0.012, z1 + 0.004, z1 + 0.008, 0xd9d8d0, 0.95);
    }
  }
  for (const k of [-0.28, 0.28]) pen.box('metal_painted', x + k - 0.02, x + k + 0.02, y - 0.04, y, 0, z1, 0x55585c, F | L | R | D, 0.8);
}

const LAUNDRY = [0xc83f3a, 0xf0ead8, 0x2f64a8, 0xe8a93a, 0x7a3f7c, 0x3f8f6a, 0xf6f6f2, 0xd97fa0, 0x9fc4dc, 0xe46a2e, 0xe6dccb];
/** No cloth on a line hangs lower than this below it. */
export const DROP = 0.88;

/** What hangs on a line from x0 to x1: the same cloths for every level of detail. */
function cloths(x0, x1, rng, long) {
  const out = [];
  for (let x = x0; x < x1 - 0.3; ) {
    const w = Math.min(x1 - x, long ? rng.range(0.9, 1.25) : rng.range(0.35, 0.85));
    out.push({ x0: x, x1: x + w, h: long ? long * rng.range(0.72, 0.98) : rng.range(0.45, DROP - 0.03), c: rng.pick(LAUNDRY), mid: x + w * rng.range(0.35, 0.65) });
    x += w + rng.range(0.03, 0.3);
  }
  return out;
}

/**
 * Washing over a railing, or on a line between two brackets on the wall: a few cloths, each with a fold.
 * @param {{x0: number, x1: number, y: number, z: number, seed: number, rail?: boolean, long?: number}} q `long`: how far whole
 *   saris may reach down @param {0 | 1} lod
 */
export function washing(pen, { x0, x1, y, z, seed, rail, long = 0 }, lod) {
  const list = cloths(x0, x1, new Rng(seed), long);
  if (lod > 0) {
    for (const { x0: a, x1: b, h, c } of list) pen.front('plaster', a, b, y - h, y, z, c, 0.95);
    return;
  }
  for (const { x0: a, x1: b, h, c, mid } of list) {
    pen.face('fabric', [a, y - h, z, mid, y - h * 1.03, z + 0.05, mid, y, z + 0.015, a, y, z], c, [0.85, 0.95, 1, 0.95]);
    pen.face('fabric', [mid, y - h * 1.03, z + 0.05, b, y - h * 0.97, z - 0.01, b, y, z, mid, y, z + 0.015], shade(c, 0.93), [0.95, 0.85, 0.95, 1]);
  }
  if (rail) return;
  pen.wire([x0 - 0.08, y, 0, x0 - 0.08, y + 0.01, z, x1 + 0.08, y + 0.01, z, x1 + 0.08, y, 0], 0.007, 0x7d7a70, 0.95);
}

/**
 * A gap of a hand's breadth to the next house is closed a little behind the front, as builders do with mortar and rubble;
 * otherwise a strip of daylight would show between houses that touch.
 * @param {Strip} s wall next to the gap @param {Strip} q the blind wall round the corner @param {1 | -1} dir +1: at the right end
 */
export function slit(pen, s, q, dir, seed, top, c) {
  const gap = q.clear + 0.05;
  if (q.kind !== 'party' || q.clear < 0.015) return;
  // The neighbour may touch this wall at its far end only.
  const corner = dir > 0 ? 0 : q.L;
  if (q.free.some(([x0, x1]) => corner > x0 - 0.8 && corner < x1 + 0.8)) return;
  const d = 0.1 + (seed % 23) * 0.007;
  // The blind wall need not stand square to the front.
  const run = dir * (q.f.ux * s.f.ux + q.f.uz * s.f.uz);
  const rise = dir * (q.f.ux * s.f.nx + q.f.uz * s.f.nz);
  if (rise > -0.3) return;
  const x = (dir > 0 ? s.L : 0) + (run / -rise) * d - dir * 0.03;
  const grey = mix(c, 0x6b6458, 0.5);
  pen.front('plaster', Math.min(x, x + dir * gap), Math.max(x, x + dir * gap), s.y0, top, -d, grey, 0.35, 0.7);
  if (dir > 0) pen.right('plaster', x + gap, -d - 0.12, -d, s.y0, top, grey, 0.35, 0.7);
  else pen.left('plaster', x - gap, -d - 0.12, -d, s.y0, top, grey, 0.35, 0.7);
}

const WORLD_FRAME = { ox: 0, oz: 0, ux: 1, uz: 0, nx: 0, nz: 1 };
/** Television satellites stand south of Puri; an offset dish points a little lower than at the satellite itself. */
const SKY = [0.07, 0.68, 0.73];

/** Television dish on a short mast. (x, z) in the pen's frame, y the roof it stands on, h the height of its middle above. */
export function dish(pen, x, z, y, h, detail) {
  const f = pen.f;
  const cx = f.ox + f.ux * x + f.nx * z;
  const cz = f.oz + f.uz * x + f.nz * z;
  pen.frame(WORLD_FRAME);
  const [ax, ay, az] = SKY;
  const l1 = Math.hypot(az, ax);
  const e1 = [az / l1, 0, -ax / l1];
  const e2 = [ay * e1[2] - az * e1[1], az * e1[0] - ax * e1[2], ax * e1[1] - ay * e1[0]];
  const r = 0.33;
  const n = detail === 0 ? 10 : 6;
  const cy = y + h;
  const deep = 0.07;
  const rim = (i) => {
    const w = (Math.PI * 2 * i) / n;
    return [0, 1, 2].map((k) => [cx, cy, cz][k] + r * (Math.cos(w) * e1[k] + Math.sin(w) * e2[k]));
  };
  const low = [cx - ax * deep, cy - ay * deep, cz - az * deep];
  for (let i = 0; i < n; i++) {
    const [p, q] = [rim(i), rim(i + 1)];
    pen.face('metal_painted', [...low, ...p, ...q], 0xd9dbd8, 0.95);
    // Its back, a sheet's thickness behind.
    const back = (v) => [v[0] - ax * 0.006, v[1] - ay * 0.006, v[2] - az * 0.006];
    pen.face('metal_painted', [...back(low), ...back(q), ...back(p)], 0xb9bcba, 0.8);
  }
  pen.rod('metal_bare', cx, y, cz - 0.12, cx, cy - 0.03, cz - 0.12, 0.022, detail === 0 ? 5 : 3, WHITE, 0.9);
  if (detail === 0) {
    const foot = rim(n * 0.75);
    pen.rod('metal_bare', foot[0], foot[1], foot[2], cx + ax * 0.33, cy + ay * 0.33 - 0.05, cz + az * 0.33, 0.01, 3, WHITE, 0.9);
    pen.round('plastic', cx + ax * 0.33, cz + az * 0.33, [0.03, cy + ay * 0.33 - 0.09, 0.035, cy + ay * 0.33 - 0.02, 0, cy + ay * 0.33], 6, 0xe8e6de, 0.95);
  }
  pen.frame(f);
}

export const mouldOf = (wall, condition) => mix(wall, 0x3f3b33, 0.3 + condition * 0.4);
