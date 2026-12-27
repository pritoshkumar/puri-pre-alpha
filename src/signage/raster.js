// Shaped lines -> outlines -> anti-aliased coverage, on the CPU. No canvas, so page, worker and tests agree exactly.

import { isOdia } from './odia.js';

/**
 * @typedef {object} Line
 * @property {Array<Array<[number, number]>>} rings flattened closed outlines; x right, y UP from the baseline, any unit
 * @property {[number, number, number, number]} ink [x0, y0, x1, y1]
 */

/**
 * Shape a line and scale it so that the letter body is `height` tall: the height of PA in Odia, of H in Latin.
 * Scaling by body rather than by total ink keeps letters equal in size from sign to sign, whether or not a word happens
 * to carry signs above or below.
 * @param {import('./odia.js').Shaper} shaper
 * @param {number} height
 * @param {{tolerance?: number, spacing?: number}} [opts] spacing: extra gap after every glyph, as a fraction of the letter
 *   body. For Latin capitals only; it would tear Odia signs away from their letters, so it is refused there.
 * @returns {Line}
 */
export function setLine(shaper, text, height, opts = {}) {
  const tolerance = opts.tolerance ?? height / 400;
  const odia = [...text].some((c) => isOdia(c.codePointAt(0)));
  if (odia && opts.spacing) throw new Error('Odia lines cannot be letter-spaced');
  const body = bodyHeight(shaper.font, odia ? 0x0b2a : 0x48);
  const extra = (opts.spacing ?? 0) * body;
  const placed = shaper.shape(text).map((x, i) => ({ ...x, x: x.x + i * extra, contours: shaper.font.contours(x.g) }));
  const ink = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x, y) => {
    ink[0] = Math.min(ink[0], x);
    ink[1] = Math.min(ink[1], y);
    ink[2] = Math.max(ink[2], x);
    ink[3] = Math.max(ink[3], y);
  };
  const build = (scale, visit) => placed.flatMap((p) => p.contours.map((c) => flatten(c, p.x, p.y, scale, tolerance, visit)));
  build(1, grow);
  if (!(ink[3] > ink[1])) throw new Error(`Sign line "${text}" has no visible ink`);
  const scale = height / body;
  return { rings: build(scale), ink: ink.map((v) => v * scale) };
}

function bodyHeight(font, codePoint) {
  const ys = font.contours(font.glyphFor(codePoint)).flat().map((p) => p.y);
  if (!ys.length) throw new Error('Font lacks the reference letter for sizing');
  return Math.max(...ys);
}

/** Quadratic TrueType contour -> polyline within `tolerance` (in output units). */
function flatten(contour, dx, dy, scale, tolerance, visit) {
  const n = contour.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p = contour[i];
    const q = contour[(i + 1) % n];
    pts.push([(p.x + dx) * scale, (p.y + dy) * scale, p.on]);
    if (!p.on && !q.on) pts.push([((p.x + q.x) / 2 + dx) * scale, ((p.y + q.y) / 2 + dy) * scale, true]);
  }
  const first = pts.findIndex((p) => p[2]);
  const at = (k) => pts[(first + k) % pts.length];
  const ring = [];
  for (let k = 0; k < pts.length; ) {
    const a = at(k);
    const b = at(k + 1);
    ring.push([a[0], a[1]]);
    if (b[2]) {
      k += 1;
      continue;
    }
    const c = at(k + 2);
    const bend = Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1]) / 4;
    const steps = Math.min(32, Math.max(1, Math.ceil(Math.sqrt(bend / tolerance))));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      ring.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
    }
    k += 2;
  }
  if (visit) for (const [x, y] of ring) visit(x, y);
  return ring;
}

const SUB = 8; // scanlines per pixel; horizontal coverage is exact

/**
 * Non-zero winding fill. Rings are in pixels, y DOWN.
 * @returns {Float32Array} coverage 0..1, row by row from the top
 */
export function fill(rings, width, height) {
  const out = new Float32Array(width * height);
  const rows = Array.from({ length: height * SUB }, () => []);
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % ring.length];
      if (ay === by) continue;
      const dir = ay < by ? 1 : -1;
      const [x0, y0, x1, y1] = dir > 0 ? [ax, ay, bx, by] : [bx, by, ax, ay];
      const from = Math.max(0, Math.ceil(y0 * SUB - 0.5));
      const to = Math.min(rows.length - 1, Math.ceil(y1 * SUB - 0.5) - 1);
      for (let r = from; r <= to; r++) rows[r].push([x0 + (((r + 0.5) / SUB - y0) / (y1 - y0)) * (x1 - x0), dir]);
    }
  }
  rows.forEach((hits, r) => {
    if (!hits.length) return;
    hits.sort((a, b) => a[0] - b[0]);
    const base = Math.floor(r / SUB) * width;
    let winding = 0;
    for (let i = 0; i + 1 < hits.length; i++) {
      winding += hits[i][1];
      if (winding === 0) continue;
      const a = Math.max(0, hits[i][0]);
      const b = Math.min(width, hits[i + 1][0]);
      for (let x = Math.floor(a); x < b; x++) out[base + x] += (Math.min(b, x + 1) - Math.max(a, x)) / SUB;
    }
  });
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i]);
  return out;
}

/**
 * Shape fingerprint of a coverage image: separate ink pieces and enclosed counters. If these survive at a given pixel
 * size, no strokes have merged, broken or filled in.
 * Background specks of `speck` pixels or fewer are not counters: where a thin gap runs between two strokes, thresholding
 * pinches off stray pixels that no reader would see as an enclosed space. See speckLimit in legibility.js.
 * @returns {{pieces: number, counters: number}}
 */
export function topology(coverage, width, height, threshold = 0.5, speck = 2) {
  const w = width + 2;
  const h = height + 2;
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) ink[(y + 1) * w + x + 1] = coverage[y * width + x] >= threshold ? 1 : 0;
  const seen = new Uint8Array(w * h);
  const count = [0, 0];
  for (let s = 0; s < ink.length; s++) {
    if (seen[s]) continue;
    const kind = ink[s];
    let size = 0;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const p = stack.pop();
      size++;
      const px = p % w;
      const py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          // Ink connects diagonally, background does not (the usual complementary pair).
          if ((!dx && !dy) || (!kind && dx && dy)) continue;
          const [x, y] = [px + dx, py + dy];
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const q = y * w + x;
          if (!seen[q] && ink[q] === kind) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    if (kind || size > speck) count[kind]++;
  }
  return { pieces: count[1], counters: count[0] - 1 };
}
