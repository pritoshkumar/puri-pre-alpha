// Wall surfaces with rectangular holes. Cells that share an edge share all vertices on it, so no hairline cracks open up
// between them; bands carry the colour changes over the height (splash zone, dado, mould under the parapet).

/**
 * @typedef {object} Band  horizontal stripe of a wall; stripes follow each other from bottom to top
 * @property {number} y0 @property {number} y1
 * @property {string} m   material
 * @property {number} lo  tint at y0
 * @property {number} hi  tint at y1
 * @property {number} [aoLo] @property {number} [aoHi]
 * @property {number} [x0] @property {number} [x1] a stripe that covers only a part of the wall's length
 * @property {number} [v0] @property {number} [vs] @property {number} [du] how its texture lies, see Pen.lay()
 *
 * @typedef {object} Hole
 * @property {number} x0 @property {number} x1 @property {number} y0 @property {number} y1
 * @property {number} [dim] ambient visibility of the wall at the head of the hole, below a sunshade or balcony
 */

const blend = (a, b, t) => {
  if (a === b || t <= 0) return a;
  if (t >= 1) return b;
  const k = (t * 256) | 0;
  const s = 256 - k;
  return (((((a >> 16) & 255) * s + ((b >> 16) & 255) * k) >> 8) << 16) | (((((a >> 8) & 255) * s + ((b >> 8) & 255) * k) >> 8) << 8) | (((a & 255) * s + (b & 255) * k) >> 8);
};

const EPS = 1e-4;
const byNumber = (a, b) => a - b;

/** Sorted, without repeats, limited to the open interval. */
function between(list, lo, hi) {
  let out = null;
  for (const v of list) if (v > lo + EPS && v < hi - EPS) (out ??= []).push(v);
  return out;
}

/**
 * @param {import('./pen.js').Pen} pen with the frame of the wall set
 * @param {Band[]} bands
 * @param {Hole[]} holes that do not overlap each other
 */
export function drawWall(pen, x0, x1, bands, holes, z = 0) {
  if (x1 - x0 < 1e-3) return;
  const rows = bands.map((band) => {
    const [from, to] = [Math.max(x0, band.x0 ?? x0), Math.min(x1, band.x1 ?? x1)];
    const inBand = holes.filter((h) => h.y0 < band.y1 - EPS && h.y1 > band.y0 + EPS && h.x1 > from + EPS && h.x0 < to - EPS);
    const cuts = [from, to];
    for (const h of inBand) {
      if (h.x0 > from + EPS) cuts.push(h.x0);
      if (h.x1 < to - EPS) cuts.push(h.x1);
    }
    if (cuts.length > 2) cuts.sort(byNumber);
    const xs = [];
    for (const v of cuts) if (xs.length === 0 || v - xs[xs.length - 1] > EPS) xs.push(v);
    // Solid stretches of every column, as pairs of heights.
    const columns = [];
    for (let c = 0; c + 1 < xs.length; c++) {
      const mid = (xs[c] + xs[c + 1]) / 2;
      let ys = [band.y0, band.y1];
      for (const h of inBand) {
        if (h.x0 >= mid || h.x1 <= mid) continue;
        const next = [];
        for (let k = 0; k < ys.length; k += 2) {
          const a = ys[k];
          const b = ys[k + 1];
          if (h.y1 <= a + EPS || h.y0 >= b - EPS) next.push(a, b);
          else {
            if (h.y0 > a + EPS) next.push(a, h.y0);
            if (h.y1 < b - EPS) next.push(h.y1, b);
          }
        }
        ys = next;
      }
      columns.push(ys);
    }
    return { band, inBand, xs, columns };
  });

  rows.forEach(({ band, inBand, xs, columns }, r) => {
    const { y0, y1, m, lo, hi } = band;
    const aoLo = band.aoLo ?? 1;
    const aoHi = band.aoHi ?? aoLo;
    const span = y1 - y0 || 1;
    const l = pen.layer(m);
    pen.lay(band);
    const put = (x, y) => {
      const t = (y - y0) / span;
      let ao = aoLo + (aoHi - aoLo) * t;
      for (const h of inBand) if (h.dim !== undefined && Math.abs(h.y1 - y) < EPS && x > h.x0 - EPS && x < h.x1 + EPS) ao *= h.dim;
      return pen.vertex(l, x, y, z, 0, 0, 1, x, y, blend(lo, hi, t), ao);
    };
    const below = rows[r - 1]?.xs;
    const above = rows[r + 1]?.xs;
    columns.forEach((ys, c) => {
      const xa = xs[c];
      const xb = xs[c + 1];
      for (let k = 0; k < ys.length; k += 2) {
        const ya = ys[k];
        const yb = ys[k + 1];
        const left = c > 0 ? between(columns[c - 1], ya, yb) : null;
        const right = c + 1 < columns.length ? between(columns[c + 1], ya, yb) : null;
        const bottom = below && ya < y0 + EPS ? between(below, xa, xb) : null;
        const top = above && yb > y1 - EPS ? between(above, xa, xb) : null;
        if (!left && !right && !bottom && !top) {
          l.room(4, 6);
          const a = put(xa, ya);
          put(xb, ya);
          put(xb, yb);
          put(xa, yb);
          pen.triangle(l, a, a + 1, a + 2);
          pen.triangle(l, a, a + 2, a + 3);
        } else if (!bottom && !top) {
          const p = [ya, ...(left ?? []), yb];
          const q = [ya, ...(right ?? []), yb];
          l.room(p.length + q.length, (p.length + q.length) * 3);
          const a = l.v;
          for (const y of p) put(xa, y);
          const b = l.v;
          for (const y of q) put(xb, y);
          for (let i = 0, j = 0; i + 1 < p.length || j + 1 < q.length; ) {
            if (j + 1 >= q.length || (i + 1 < p.length && p[i + 1] <= q[j + 1])) {
              pen.triangle(l, a + i, b + j, a + i + 1);
              i++;
            } else {
              pen.triangle(l, a + i, b + j, b + j + 1);
              j++;
            }
          }
        } else {
          const rim = [[xa, ya]];
          for (const x of bottom ?? []) rim.push([x, ya]);
          rim.push([xb, ya]);
          for (const y of right ?? []) rim.push([xb, y]);
          rim.push([xb, yb]);
          for (const x of (top ?? []).reverse()) rim.push([x, yb]);
          rim.push([xa, yb]);
          for (const y of (left ?? []).reverse()) rim.push([xa, y]);
          l.room(rim.length + 1, rim.length * 3);
          const o = put((xa + xb) / 2, (ya + yb) / 2);
          for (const [x, y] of rim) put(x, y);
          for (let i = 0; i < rim.length; i++) pen.triangle(l, o, o + 1 + i, o + 1 + ((i + 1) % rim.length));
        }
      }
    });
  });
  pen.lay(null);
}

/** Sides of a hole from the wall face back to z = -depth. `sides`: any of 'lrtb'. */
export function reveal(pen, m, { x0, x1, y0, y1 }, depth, c, sides = 'lrtb', front = 0) {
  if (sides.includes('l')) pen.right(m, x0, -depth, front, y0, y1, c, 0.9, 0.86, 0.6);
  if (sides.includes('r')) pen.left(m, x1, -depth, front, y0, y1, c, 0.9, 0.86, 0.6);
  if (sides.includes('t')) pen.down(m, x0, x1, -depth, front, y1, c, 0.45, 0.68);
  if (sides.includes('b')) pen.top(m, x0, x1, -depth, front, y0, c, 0.62, 0.95);
}
