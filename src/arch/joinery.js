// Windows, doors, shutters and grilles, drawn in the frame of their wall with z = 0 at the plaster. `detail` runs from 0
// (within arm's reach) to 3 (a dark hole with a frame).

import { Rng } from '../shared/rng.js';
import { D, F, L, R, T, mix, shade } from './pen.js';
import { doorSkin, frameOf, pair } from './flat.js';
import { Room } from './light.js';
import { drawFilled } from './odd.js';
import { reveal } from './wall.js';

const DARK = 0xffffff;
const STEEL = 0xb4b6b4;
/** What the feet of doors collect. */
const DUST = 0x9c8a70;

/** Four bars around an opening, flat fronts and inner edges. */
export function frame(pen, m, x0, x1, y0, y1, w, z0, z1, c, inner = true, sill = true) {
  const y = sill ? y0 + w : y0;
  pen.front(m, x0, x1, y1 - w, y1, z1, c, 0.92);
  if (sill) pen.front(m, x0, x1, y0, y0 + w, z1, c, 0.95);
  pen.front(m, x0, x0 + w, y, y1 - w, z1, c, 0.92);
  pen.front(m, x1 - w, x1, y, y1 - w, z1, c, 0.92);
  if (!inner) return;
  pen.right(m, x0 + w, z0, z1, y, y1 - w, c, 0.75);
  pen.left(m, x1 - w, z0, z1, y, y1 - w, c, 0.75);
  pen.down(m, x0 + w, x1 - w, z0, z1, y1 - w, c, 0.5);
  if (sill) pen.top(m, x0 + w, x1 - w, z0, z1, y, c, 0.8);
}

/** Rectangle sunk by d with sloping edges: one field of a panelled door. */
function field(pen, m, x0, x1, y0, y1, z, d, c, ao = 0.95) {
  const b = Math.min(0.028, (x1 - x0) * 0.2);
  const i0 = x0 + b;
  const i1 = x1 - b;
  const j0 = y0 + b;
  const j1 = y1 - b;
  const zi = z - d;
  pen.front(m, i0, i1, j0, j1, zi, shade(c, 0.95), ao * 0.93);
  pen.face(m, [x0, y0, z, x1, y0, z, i1, j0, zi, i0, j0, zi], c, ao);
  pen.face(m, [x1, y0, z, x1, y1, z, i1, j1, zi, i1, j0, zi], c, ao * 0.9);
  pen.face(m, [x1, y1, z, x0, y1, z, i0, j1, zi, i1, j1, zi], c, ao * 0.7);
  pen.face(m, [x0, y1, z, x0, y0, z, i0, j0, zi, i0, j1, zi], c, ao * 0.9);
}

/**
 * One panelled leaf x0..x1 with `rows` sunk fields. The stiles are drawn around the fields, so nothing overlaps.
 * @param {number} [foot] colour at its lower end, where dust and splashes settle
 */
export function leaf(pen, m, x0, x1, y0, y1, z, c, rows, detail, ao = 0.95, foot = c) {
  const w = x1 - x0;
  if (detail >= 2 || rows === 0 || w < 0.16) {
    pen.front(m, x0, x1, y0, y1, z, foot, ao, ao, c);
    return;
  }
  const s = Math.min(0.075, w * 0.2);
  const h = (y1 - y0 - s * (rows + 1)) / rows;
  const tone = (y) => (foot === c ? c : mix(foot, c, Math.min(1, (y - y0) / (y1 - y0))));
  if (detail === 1) {
    // Fields as a dark groove and a panel a little out of its middle: the light comes from above.
    pen.front(m, x0, x1, y0, y1, z, foot, ao, ao, c);
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * (h + s) + s;
      const at = tone(y + h / 2);
      pen.front(m, x0 + s, x1 - s, y, y + h, z + 0.002, shade(at, 0.6), ao * 0.8);
      pen.front(m, x0 + s + 0.012, x1 - s - 0.012, y + 0.008, y + h - 0.022, z + 0.004, shade(at, 0.97), ao);
    }
    return;
  }
  pen.front(m, x0, x0 + s, y0, y1, z, foot, ao, ao, c);
  pen.front(m, x1 - s, x1, y0, y1, z, foot, ao, ao, c);
  for (let r = 0; r <= rows; r++) {
    const y = y0 + r * (h + s);
    pen.front(m, x0 + s, x1 - s, y, y + s, z, tone(y), ao);
    if (r < rows) field(pen, m, x0 + s, x1 - s, y + s, y + s + h, z, 0.022, tone(y + h / 2), ao);
  }
}

/** What sun and salt air leave of paint on wood. */
const BLEACHED = 0xb9b09e;

/**
 * Leaf of upright boards on two battens, as carpenters nail them together. Every board has had its own weather: here and there
 * one is bleached, or newer than the others.
 */
function planks(pen, m, x0, x1, y0, y1, z, c, detail, ao, seed) {
  const w = x1 - x0;
  if (detail >= 2 || w < 0.16) {
    pen.front(m, x0, x1, y0, y1, z, mix(c, BLEACHED, 0.16), ao);
    return;
  }
  const rng = new Rng('planks', seed, Math.round(x0 * 50), Math.round(y0 * 50));
  const n = Math.max(3, Math.min(6, Math.round(w / 0.115)));
  // Dark between the boards.
  pen.front(m, x0, x1, y0, y1, z, shade(c, 0.4), ao * 0.7);
  for (let i = 0; i < n; i++) {
    const tone = shade(mix(c, BLEACHED, rng.chance(0.24) ? rng.range(0.34, 0.62) : rng.range(0.02, 0.18)), rng.range(0.9, 1.06));
    pen.front(m, x0 + (w * i) / n + 0.003, x0 + (w * (i + 1)) / n - 0.003, y0 + (i % 2) * 0.004, y1, z + 0.004, tone, ao);
  }
  const h = y1 - y0;
  for (const y of [y0 + h * 0.14, y1 - h * 0.14 - 0.07]) {
    if (detail === 0) pen.box(m, x0 + 0.02, x1 - 0.02, y, y + 0.07, z + 0.004, z + 0.02, mix(c, BLEACHED, 0.1), F | T | D, ao);
    else pen.front(m, x0 + 0.02, x1 - 0.02, y, y + 0.07, z + 0.008, shade(c, 0.86), ao);
  }
}

/** A shutter leaf folded back flat against the wall. `seed`: of its boards, if it has any. */
function openLeaf(pen, x0, x1, y0, y1, c, detail, seed) {
  pen.box('wood_painted', x0, x1, y0, y1, 0.004, 0.038, c, L | R | T | D, 0.9);
  if (seed !== null) planks(pen, 'wood_painted', x0, x1, y0, y1, 0.038, c, Math.max(1, detail), 1, seed);
  else leaf(pen, 'wood_painted', x0, x1, y0, y1, 0.042, c, 2, detail, 1);
}

/** Louvred fields: a few slanted slats. */
function slats(pen, m, x0, x1, y0, y1, z, c, n) {
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    pen.face(m, [x0, y, z, x1, y, z, x1, y + h * 0.92, z - 0.03, x0, y + h * 0.92, z - 0.03], c, [0.95, 0.95, 0.6, 0.6]);
  }
}

/** Steel bars over an opening, round near the eye. Patterns as they come from any local welding shop. */
export function grille(pen, x0, x1, y0, y1, z, c, pattern, detail) {
  const m = 'metal_painted';
  const w = x1 - x0;
  const h = y1 - y0;
  const round = detail < 2;
  const v = (x, a = y0, b = y1, t = 0.007) => (round ? pen.wire([x, a, z, x, b, z], t, c, 0.9) : pen.front(m, x - t, x + t, a, b, z, c, 0.9));
  const u = (y, a = x0, b = x1, t = 0.009) => (round ? pen.wire([a, y, z + 0.006, b, y, z + 0.006], t, c, 0.9) : pen.front(m, a, b, y - t, y + t, z + 0.002, c, 0.9));
  const step = detail === 0 ? 0.105 : detail < 4 ? 0.16 : 0.26;
  // On large buildings only what is near the eye keeps its pattern.
  if (detail >= 3) pattern = 'bars';
  const n = Math.max(2, Math.round(w / step));
  const rows = Math.max(2, Math.round(h / (pattern === 'bars' ? 0.45 : 0.3)));
  switch (pattern) {
    case 'squares': {
      const cells = Math.max(2, Math.round(w / (detail === 0 ? 0.17 : 0.26)));
      const lines = Math.max(2, Math.round(h / (detail === 0 ? 0.17 : 0.26)));
      for (let i = 1; i < cells; i++) v(x0 + (w * i) / cells);
      for (let j = 1; j < lines; j++) u(y0 + (h * j) / lines);
      break;
    }
    case 'diamonds': {
      const cells = Math.max(1, Math.round(w / 0.34));
      const lines = Math.max(1, Math.round(h / 0.42));
      const dx = w / cells;
      const dy = h / lines;
      for (let i = 0; i < cells; i++) {
        for (let j = 0; j < lines; j++) {
          const cx = x0 + (i + 0.5) * dx;
          const cy = y0 + (j + 0.5) * dy;
          const t = 0.008;
          for (const [ax, ay, bx, by] of [[-1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, -1], [0, -1, -1, 0]]) {
            const p = [cx + (ax * dx) / 2, cy + (ay * dy) / 2, cx + (bx * dx) / 2, cy + (by * dy) / 2];
            if (round) {
              pen.wire([p[0], p[1], z, p[2], p[3], z], 0.007, c, 0.9);
              continue;
            }
            const len = Math.hypot(p[2] - p[0], p[3] - p[1]);
            const sx = (-(p[3] - p[1]) / len) * t;
            const sy = ((p[2] - p[0]) / len) * t;
            pen.face(m, [p[0] - sx, p[1] - sy, z, p[2] - sx, p[3] - sy, z, p[2] + sx, p[3] + sy, z, p[0] + sx, p[1] + sy, z], c, 0.9);
          }
        }
        if (i > 0) v(x0 + i * dx);
      }
      for (let j = 1; j < lines; j++) u(y0 + j * dy);
      break;
    }
    case 'sun': {
      // Verticals with a rising sun in the lower part.
      const cx = (x0 + x1) / 2;
      const r = Math.min(w * 0.42, h * 0.45);
      for (let i = 1; i < n; i++) {
        const x = x0 + (w * i) / n;
        const inside = Math.abs(x - cx) < r;
        v(x, inside ? y0 + Math.sqrt(r * r - (x - cx) * (x - cx)) : y0);
      }
      const rays = detail === 0 ? 7 : 5;
      const line = (xa, ya, xb, yb, t) => (round ? pen.wire([xa, ya, z + 0.004, xb, yb, z + 0.004], t / 2, c, 0.9) : pen.bar(m, xa, ya, xb, yb, t, z, z + 0.004, c, 0.9));
      for (let i = 0; i <= rays; i++) {
        const a = (Math.PI * i) / rays;
        const b = (Math.PI * (i + 1)) / rays;
        const q = r * 0.3;
        if (i < rays) line(cx + r * Math.cos(a), y0 + r * Math.sin(a), cx + r * Math.cos(b), y0 + r * Math.sin(b), 0.018);
        if (i > 0 && i < rays) line(cx + q * Math.cos(a), y0 + q * Math.sin(a), cx + r * Math.cos(a), y0 + r * Math.sin(a), 0.014);
      }
      u(y0 + h * 0.72);
      break;
    }
    case 'bands': {
      for (let i = 1; i < n; i++) v(x0 + (w * i) / n, y0 + h * 0.2, y1 - h * 0.2);
      for (const y of [0.1, 0.2, 0.8, 0.9]) u(y0 + h * y);
      const cells = Math.max(2, Math.round(w / 0.24));
      for (let i = 1; i < cells; i++) {
        const x = x0 + (w * i) / cells;
        v(x, y0, y0 + h * 0.2);
        v(x, y1 - h * 0.2, y1);
      }
      break;
    }
    default: {
      for (let i = 1; i < n; i++) v(x0 + (w * i) / n);
      for (let j = 1; j < rows; j++) u(y0 + (h * j) / rows);
    }
  }
}

export const PATTERNS = [['bars', 5], ['squares', 2], ['diamonds', 1.6], ['sun', 1.4], ['bands', 2]];

/**
 * @typedef {object} Joinery  how the openings of a building look
 * @property {string} window  bars | leaves | grille | sliding; an opening may have its own
 * @property {string} pattern of the grilles
 * @property {number} wall    tint of the plaster in the reveals
 * @property {string} plaster material of the reveals
 * @property {number} wood    colour of shutters and window frames
 * @property {number} door
 * @property {number} grille
 * @property {number} trim
 * @property {number} alu     window sections of sliding windows
 * @property {object} p       the profile of the building
 */

/** Fixed light above a window: a beam, panes and bars. */
function fanlight(pen, x0, x1, y0, y1, z, j, detail) {
  pen.front('glass', x0, x1, y0, y1, z, 0xffffff, 0.75);
  if (detail >= 3) return;
  const m = 'wood_painted';
  const t = 0.05;
  pen.box(m, x0, x1, y0 - 0.04, y0 + 0.03, z, z + 0.075, j.wood, detail < 2 ? F | T | D : F, 0.85);
  pen.front(m, x0, x1, y1 - t, y1, z + 0.03, j.wood, 0.7);
  const n = Math.max(2, Math.round((x1 - x0) / 0.36));
  for (let i = 0; i <= n; i++) {
    const x = Math.max(x0 + t / 2, Math.min(x1 - t / 2, x0 + ((x1 - x0) * i) / n));
    pen.front(m, x - t / 2, x + t / 2, y0 + 0.03, y1 - t, z + 0.03, j.wood, 0.8);
  }
}

/** Openwork of cement blocks in front of a staircase. */
export function jaali(pen, o, m, c, detail) {
  const { x0, x1, y0, y1, pattern } = o;
  const depth = o.depth ?? 0.18;
  reveal(pen, m, o, depth, c, detail < 2 ? 'lrtb' : 'lrt');
  pen.front('interior_dark', x0, x1, y0, y1, -depth, DARK, 0.85, 0.95);
  const [z0, z1] = [-0.13, -0.045];
  const [w, h] = [x1 - x0, y1 - y0];
  const solid = detail < 1;
  const up = (x, t) => pen.box(m, x - t, x + t, y0, y1, z0, z1, c, solid ? F | L | R : F, 0.85);
  const across = (y, t) => pen.box(m, x0, x1, y - t, y + t, z0, z1 - 0.004, c, solid ? F | T | D : F, 0.85);
  switch (pattern) {
    case 'fins': {
      const n = Math.max(3, Math.round(w / 0.19));
      for (let i = 0; i < n; i++) up(x0 + (w * (i + 0.5)) / n, 0.032);
      for (const t of [0.33, 0.67]) across(y0 + h * t, 0.03);
      break;
    }
    case 'bricks': {
      const rows = Math.max(3, Math.round(h / (detail < 2 ? 0.19 : 0.3)));
      const n = Math.max(2, Math.round(w / 0.36));
      for (let r = 0; r < rows; r++) {
        const y = y0 + (h * r) / rows;
        for (let i = 0; i <= n; i++) {
          const a = x0 + (w * (i + (r % 2 ? 0 : 0.5) - 0.3)) / n;
          const b = a + (w * 0.6) / n;
          if (b > x0 + 0.03 && a < x1 - 0.03) pen.box(m, Math.max(x0, a), Math.min(x1, b), y, y + h / rows, z0, z1, c, solid ? F | T : F, 0.85);
        }
      }
      break;
    }
    case 'cross': {
      const n = Math.max(1, Math.round(w / 0.42));
      const rows = Math.max(2, Math.round(h / 0.42));
      for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) {
        const [a, b] = [x0 + (w * i) / n, x0 + (w * (i + 1)) / n];
        const [p, q] = [y0 + (h * r) / rows, y0 + (h * (r + 1)) / rows];
        for (const [ya, yb] of [[p, q], [q, p]]) pen.face(m, [a, ya - 0.028, z1, b, yb - 0.028, z1, b, yb + 0.028, z1, a, ya + 0.028, z1], c, 0.85);
      }
      for (let i = 1; i < n; i++) up(x0 + (w * i) / n, 0.022);
      for (let r = 1; r < rows; r++) across(y0 + (h * r) / rows, 0.022);
      break;
    }
    default: {
      const n = Math.max(2, Math.round(w / 0.24));
      const rows = Math.max(3, Math.round(h / 0.24));
      for (let i = 1; i < n; i++) up(x0 + (w * i) / n, 0.022);
      for (let r = 1; r < rows; r++) across(y0 + (h * r) / rows, 0.022);
    }
  }
}

/** Curtain drawn to one side behind the window. */
const drawn = (pen, a, b, y0, y1, z, c) => pen.front('fabric', a, b, y0, y1, z, c, 0.6, 0.5);

/**
 * Window in a hole of the wall.
 * @param {import('./layout.js').Opening} o also `fan`: height of a fixed light above it; `head`: arched
 */
export function drawWindow(pen, o, j, detail) {
  if (o.fill) {
    drawFilled(pen, o, j, detail);
    return;
  }
  const depth = o.depth ?? 0.13;
  const near = detail < 2;
  reveal(pen, j.plaster, o, depth, j.wall, `${o.head ? '' : 't'}lr${near ? 'b' : ''}`);
  const z = -depth;
  if (o.fan) fanlight(pen, o.x0, o.x1, o.y1 - o.fan, o.y1, z, j, detail);
  const { x0, x1, y0 } = o;
  const y1 = o.y1 - (o.fan ?? 0);
  const w = x1 - x0;
  const kind = o.window ?? j.window;
  if (detail >= 3) {
    // Beyond arm's reach a flat frame and two fields will do.
    pen.front('wood_painted', x0, x1, y0, y1, z, frameOf(j.p, o), 0.8, 0.95);
    pair(pen, j.p, o, z + 0.01, 0.82);
    return;
  }
  if (kind === 'sliding' || kind === 'grille') {
    // Two or three sashes in a metal frame, or glazed casements behind a steel grille.
    const slides = kind === 'sliding';
    const n = w > (slides ? 1.7 : 1.35) ? 3 : 2;
    const [m, c, t, half] = slides ? ['metal_painted', j.alu, 0.062, 0.03] : ['wood_painted', j.wood, 0.072, 0.04];
    /** Pane i, counted from the side where the window opens. */
    const pane = (i) => {
      const q = o.side > 0 ? n - 1 - i : i;
      return [x0 + (w * q) / n + (q === 0 ? t : half), x0 + (w * (q + 1)) / n - (q === n - 1 ? t : half)];
    };
    const [low, high] = slides ? [0.8, 0.95] : [0.75, 0.9];
    if (!near) {
      // The panes lie on the frame instead of within it.
      pen.front(m, x0, x1, y0, y1, z, c, 0.9);
      for (let i = 0; i < n; i++) pen.front('glass', ...pane(i), y0 + t, y1 - t, z + 0.006, 0xffffff, low, high);
    } else {
      pen.front('glass', x0, x1, y0, y1, z, 0xffffff, low, high);
      frame(pen, m, x0, x1, y0, y1, t, z, z + 0.05, c, detail === 0);
      for (let i = 1; i < n; i++) {
        const x = x0 + (w * i) / n;
        if (slides) pen.box(m, x - half, x + half, y0 + t, y1 - t, z, z + 0.035, c, F | L | R, 0.9);
        else pen.front(m, x - half, x + half, y0 + t, y1 - t, z + 0.03, c, 0.88);
      }
      // One sash pushed aside, or one casement ajar.
      if (o.open) pen.front('interior_dark', ...pane(0), y0 + t, y1 - t, z + 0.006, DARK, 0.9);
      if (o.curtain) drawn(pen, ...pane(n - 1), y0 + t, y1 - t, z + 0.004, o.curtain);
    }
    if (!slides) grille(pen, x0, x1, y0, y1, z + 0.075, j.grille, j.pattern, detail);
  } else {
    const timber = 'wood_painted';
    const t = 0.072;
    if (near) frame(pen, timber, x0, x1, y0, y1, t, z, z + 0.06, j.wood, detail === 0);
    else pen.front(timber, x0, x1, y0, y1, z, j.wood, 0.9);
    const cx = (x0 + x1) / 2;
    const cy = y0 + (y1 - y0) * 0.56;
    const g = 0.008;
    // Behind the sunk fields of the leaves, which it would hide otherwise.
    const bare = o.open && near ? 0 : t;
    pen.front('interior_dark', x0 + bare, x1 - bare, y0 + bare, y1 - bare, near ? z : z + 0.004, DARK, 0.75, 0.9);
    const tall = y1 - y0 > 1.15 && near;
    const zl = z + (near ? 0.035 : 0.058);
    const n = Math.max(3, Math.round(w / (detail === 0 ? 0.105 : 0.15)));
    for (const side of [-1, 1]) {
      const [a, b] = side < 0 ? [x0 + t, cx - g / 2] : [cx + g / 2, x1 - t];
      if (!o.open || o.half === -side) {
        if (j.planks) planks(pen, timber, a, b, y0 + t, y1 - t, zl, j.wood, detail, 0.88, j.p.seed + side);
        // Two leaves, one above the other, each with a sunk panel.
        else if (tall) {
          leaf(pen, timber, a, b, y0 + t, cy - g / 2, zl, j.wood, 1, detail, 0.9);
          leaf(pen, timber, a, b, cy + g / 2, y1 - t, zl, j.wood, 1, detail, 0.85);
        } else if (o.louvred && near) slats(pen, timber, a, b, y0 + t, y1 - t, zl, j.wood, 7);
        else leaf(pen, timber, a, b, y0 + t, y1 - t, zl, j.wood, 2, detail, 0.88);
        continue;
      }
      if (o.curtain && near && (o.half || side === o.side)) drawn(pen, side < 0 ? a : (a + b) / 2 - 0.05, side < 0 ? (a + b) / 2 + 0.05 : b, y0 + t, y1 - t, z + 0.012, o.curtain);
      for (let i = 1; i < n; i++) {
        const x = x0 + (w * i) / n;
        if (x <= a || x >= b) continue;
        if (near) pen.wire([x, y0 + t, z + 0.03, x, y1 - t, z + 0.03], 0.008, j.grille, 0.85);
        else pen.front('metal_painted', x - 0.008, x + 0.008, y0 + t, y1 - t, z + 0.034, j.grille, 0.85);
      }
      const y = y0 + (y1 - y0) * 0.5;
      pen.front('metal_painted', a, b, y - 0.012, y + 0.012, z + 0.036, j.grille, 0.85);
      if (o.leaves) openLeaf(pen, side < 0 ? x0 - w / 2 - 0.015 : x1 + 0.015, side < 0 ? x0 - 0.015 : x1 + w / 2 + 0.015, y0, y1, j.wood, detail, j.planks ? j.p.seed + side : null);
    }
  }
}

/** Small high opening with fixed blades: bathrooms and stairs. */
export function drawVent(pen, o, j, detail) {
  const depth = detail < 3 ? 0.1 : 0;
  if (depth > 0) reveal(pen, j.plaster, o, depth, j.wall, detail < 2 ? 'lrtb' : 'lrt');
  pen.front('interior_dark', o.x0, o.x1, o.y0, o.y1, -depth, DARK, 0.8);
  if (detail < 3) slats(pen, 'glass', o.x0, o.x1, o.y0, o.y1, -0.05, 0xffffff, detail < 2 ? 4 : 3);
}

/** Sliding bolt with its eyes, and the padlock that hangs from it when nobody is at home. */
function bolt(pen, x, y, z, w, locked) {
  pen.wire([x - w / 2, y, z + 0.018, x + w / 2, y, z + 0.018], 0.009, STEEL, 0.95);
  for (const at of [-0.4, 0.1, 0.4]) pen.box('metal_bare', x + w * at - 0.013, x + w * at + 0.013, y - 0.024, y + 0.024, z, z + 0.012, DARK, F | T, 0.9);
  if (!locked) return;
  const cx = x + w * 0.1;
  pen.wire([cx - 0.014, y - 0.045, z + 0.028, cx - 0.014, y + 0.004, z + 0.028, cx + 0.014, y + 0.004, z + 0.028, cx + 0.014, y - 0.045, z + 0.028], 0.004, STEEL, 0.95);
  pen.box('metal_bare', cx - 0.026, cx + 0.026, y - 0.09, y - 0.042, z + 0.016, z + 0.04, 0xd8b36a, F | L | R | T, 0.95);
}

/** Cloth in an open door: it falls in folds from a rod and leaves a dark gap at one side and above the sill. */
function doorCurtain(pen, x0, x1, y0, y1, z, c, side, detail) {
  const w = x1 - x0;
  const [a, b] = side > 0 ? [x0 + w * 0.16, x1 - 0.01] : [x0 + 0.01, x1 - w * 0.16];
  const n = Math.max(4, Math.round((b - a) / (detail === 0 ? 0.085 : 0.17)));
  const l = pen.layer('fabric');
  l.room((n + 1) * 2, n * 6);
  const dusty = mix(c, DUST, 0.3);
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    // Vertices stand on the flanks of the folds, so that light and dark ones alternate.
    const s = i % 2 ? 1 : -1;
    const deep = z + s * 0.018;
    const low = y0 + 0.1 + 0.025 * Math.sin(i * 1.9);
    const k = pen.vertex(l, x + s * 0.012, low, deep + 0.012, s * 0.55, 0, 0.83, x, low, dusty, s > 0 ? 0.8 : 0.62);
    pen.vertex(l, x, y1, deep * 0.4 + z * 0.6, s * 0.55, 0, 0.83, x, y1, c, s > 0 ? 0.7 : 0.55);
    if (i === 0) continue;
    pen.triangle(l, k - 2, k, k + 1);
    pen.triangle(l, k - 2, k + 1, k - 1);
  }
  if (detail < 2) pen.wire([x0, y1, z + 0.004, x1, y1, z + 0.004], 0.009, STEEL, 0.7);
}

/** Entrance to the upper floors without a door: steps up into the dark behind a lattice gate. */
function stairwell(pen, o, j, detail) {
  const { x0, x1, y0, y1, depth } = o;
  const m = j.plaster;
  // Rubbed and dusty: nobody has painted it since the house was new.
  const c = mix(j.wall, 0x8c8478, 0.35);
  const before = pen.room;
  pen.room = new Room(pen.f, { depth, y0, y1, cover: 0.3 });
  pen.right(m, x0, -depth, 0, y0, y1, c);
  pen.left(m, x1, -depth, 0, y0, y1, c);
  pen.down(m, x0, x1, -depth, 0, y1, c);
  pen.front('interior_dark', x0, x1, y0, y1, -depth, DARK);
  const foot = Math.min(0.32, depth * 0.3);
  pen.top('concrete', x0, x1, -foot, 0, y0, DARK);
  const n = Math.max(2, Math.min(detail < 2 ? 6 : 3, Math.floor((depth - foot) / 0.22)));
  const [tread, rise] = [(depth - foot) / n, detail < 2 ? 0.175 : 0.3];
  for (let i = 0; i < n; i++) {
    const [y, z] = [y0 + rise * i, -foot - tread * i];
    pen.front('concrete', x0, x1, y, y + rise, z, DARK, 0.8, 1);
    pen.top('concrete', x0, x1, z - tread, z, y + rise, DARK);
  }
  pen.room = before;
  // The gate, bars with a lattice between them, runs in a channel. It is pulled across, or as good as: nobody gets in.
  const grey = j.grille;
  const z = -0.07;
  const top = Math.min(y1 - 0.03, y0 + 2.1);
  const w = x1 - x0 - 0.06 - (o.ajar ?? 0);
  const at = (t) => (o.side > 0 ? x1 - 0.03 - w * t : x0 + 0.03 + w * t);
  if (detail > 1) {
    const bars = Math.max(3, Math.round(w / 0.24));
    for (let i = 0; i <= bars; i++) pen.front('metal_painted', at(i / bars) - 0.014, at(i / bars) + 0.014, y0, top, z, grey, 0.8);
    return;
  }
  pen.box('metal_painted', x0, x1, top, top + 0.03, z - 0.02, z + 0.02, grey, F | D, 0.7);
  const bars = Math.max(3, Math.round(w / (detail === 0 ? 0.115 : 0.16)));
  for (let i = 0; i <= bars; i++) pen.wire([at(i / bars), y0 + 0.02, z, at(i / bars), top, z], 0.009, grey, 0.85);
  for (const y of detail === 0 ? [0.36, 1, 1.64] : [0.5, 1.5]) for (const s of [-1, 1]) {
    pen.wire(Array.from({ length: bars + 1 }, (_, i) => [at(i / bars), y0 + y + (i % 2 ? s : -s) * 0.17, z + 0.01 * s]).flat(), 0.006, grey, 0.85);
  }
}

/**
 * Door in a hole of the wall: `kind` plank | panel | flush | glass. The sill is at y0. One that is open shows a curtain or the
 * steps behind it.
 */
export function drawDoor(pen, o, j, detail, kind) {
  const { x0, x1, y0, y1 } = o;
  if (o.open === 'stairs' && detail < 4) {
    stairwell(pen, o, j, detail);
    return;
  }
  const depth = o.open === 'stairs' ? 0.12 : o.depth ?? 0.15;
  reveal(pen, j.plaster, o, depth, j.wall, 'lrt');
  const z = -depth;
  if (o.sill !== false) pen.top('concrete', x0, x1, z, 0, y0, 0xffffff, 0.6, 0.85);
  const w = x1 - x0;
  const m = kind === 'plank' ? (j.varnish ? 'wood' : 'wood_painted') : 'wood_painted';
  const c = j.varnish && kind === 'plank' ? 0xffffff : j.door;
  if (detail >= 4) {
    const [skin, tint] = kind === 'glass' ? ['glass', 0xffffff] : o.open ? doorSkin(j.p, o) : [m, c];
    pen.front(skin, x0, x1, y0, y1, z, tint, 0.8);
    return;
  }
  if (kind === 'glass') {
    pen.front('glass', x0, x1, y0, y1, z, 0xffffff, 0.75, 0.9);
    frame(pen, 'metal_painted', x0, x1, y0, y1, 0.06, z, z + (detail < 2 ? 0.05 : 0.006), j.alu, detail < 2, false);
    const n = Math.max(2, Math.round(w / 1));
    for (let i = 1; i < n; i++) pen.box('metal_painted', x0 + (w * i) / n - 0.03, x0 + (w * i) / n + 0.03, y0, y1 - 0.06, z, z + 0.05, j.alu, detail < 2 ? F | L | R : F, 0.9);
    if (y1 - y0 > 2.5) pen.box('metal_painted', x0 + 0.06, x1 - 0.06, y0 + 2.12, y0 + 2.19, z, z + 0.05, j.alu, F | T | D, 0.9);
    return;
  }
  const t = 0.085;
  const top = o.transom && y1 - y0 > 2.35 ? y0 + 2.02 : y1;
  frame(pen, 'wood_painted', x0, x1, y0, y1, t, z, z + 0.08, kind === 'plank' ? shade(c, 0.86) : mix(c, 0x6f4d33, 0.25), detail < 2, false);
  if (top < y1) {
    pen.front('interior_dark', x0 + t, x1 - t, top, y1 - t, z + 0.01, DARK, 0.85);
    pen.box('wood_painted', x0 + t, x1 - t, top - 0.04, top + 0.03, z, z + 0.07, shade(c, 0.9), F | T | D, 0.9);
    if (detail < 2) for (let i = 1, n = Math.round(w / 0.13); i < n; i++) pen.front('metal_painted', x0 + (w * i) / n - 0.007, x0 + (w * i) / n + 0.007, top + 0.03, y1 - t, z + 0.03, j.grille, 0.85);
  }
  const zl = z + (detail < 2 ? 0.03 : 0.077);
  const a = x0 + t;
  const b = x1 - t;
  const head = top < y1 ? top - 0.04 : y1 - t;
  const cx = (a + b) / 2;
  if (o.open) {
    pen.front('interior_dark', a, b, y0, head, z + 0.004, DARK, 0.7, 0.9);
    doorCurtain(pen, a, b, y0, head - 0.05, z + 0.045, o.curtain, o.side, detail);
    return;
  }
  /** Tone of its foot, more so the older the house. */
  const foot = mix(c, DUST, m === 'wood' ? 0.25 : 0.2 + 0.35 * j.p.condition);
  const locked = o.side > 0;
  if (kind !== 'flush') pen.front('interior_dark', cx - 0.03, cx + 0.03, y0, head, zl - 0.004, DARK, 0.6);
  if (kind === 'flush') {
    pen.front(m, a, b, y0 + 0.5, head, zl, c, 0.85, 0.9);
    pen.front(m, a, b, y0, y0 + 0.5, zl, foot, 0.8, 0.85, c);
    if (detail < 2) {
      if (j.p.seed % 3) pen.front('metal_bare', a, b, y0, y0 + 0.18, zl + 0.002, 0xffffff, 0.8);
      bolt(pen, b - 0.13, y0 + 1.22, zl, 0.24, locked);
      // Pull handle.
      pen.wire([b - 0.1, y0 + 0.92, zl, b - 0.1, y0 + 0.94, zl + 0.04, b - 0.1, y0 + 1.08, zl + 0.04, b - 0.1, y0 + 1.1, zl], 0.008, STEEL, 0.95);
    }
  } else if (kind === 'panel') {
    leaf(pen, m, a, cx - 0.004, y0, head, zl, c, 3, detail, 0.86, foot);
    leaf(pen, m, cx + 0.004, b, y0, head, zl, c, 3, detail, 0.86, foot);
    if (detail < 2) bolt(pen, cx, y0 + 1.1, zl, 0.26, locked);
  } else {
    // Two plank leaves with cross battens and iron ring plates.
    for (const [p, q] of [[a, cx - 0.006], [cx + 0.006, b]]) {
      pen.front(m, p, q, y0 + 0.5, head, zl, c, 0.85, 0.9);
      pen.front(m, p, q, y0, y0 + 0.5, zl, foot, 0.78, 0.85, c);
    }
    if (detail < 2) {
      const h = head - y0;
      const dark = shade(c, 0.82);
      for (const y of [0.1, 0.36, 0.63, 0.9]) {
        for (const [p, q] of [[a, cx - 0.006], [cx + 0.006, b]]) pen.box(m, p + 0.015, q - 0.015, y0 + h * y - 0.045, y0 + h * y + 0.045, zl, zl + 0.022, dark, F | T | D | L | R, 0.92);
      }
      if (detail === 0) {
        const n = Math.max(2, Math.round((cx - a) / 0.14));
        for (const y of [0.1, 0.36, 0.63, 0.9]) {
          for (let i = 0; i < n; i++) {
            for (const [p, q] of [[a, cx], [cx, b]]) {
              const x = p + ((q - p) * (i + 0.5)) / n;
              pen.front('metal_bare', x - 0.012, x + 0.012, y0 + h * y - 0.012, y0 + h * y + 0.012, zl + 0.026, 0xb8a888, 0.95);
            }
          }
        }
      }
      // Chain over the staple, or the bolt with its lock.
      if (locked) bolt(pen, cx, y0 + h * 0.5, zl, 0.24, true);
      else pen.wire([cx - 0.09, y0 + h * 0.5 + 0.12, zl + 0.012, cx - 0.05, y0 + h * 0.5 + 0.02, zl + 0.018, cx + 0.03, y0 + h * 0.5, zl + 0.018, cx + 0.08, y0 + h * 0.5 + 0.08, zl + 0.012], 0.008, 0x8a7f70, 0.95);
    }
  }
}
