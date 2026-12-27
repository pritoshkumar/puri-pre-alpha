// Weather on the street side of walls. Rain runs down from the coping in streaks, the foot is damp and dark, paint has been
// renewed in places, torn paper sticks to the wall, and near the ground or below the coping plaster has come off the bricks.
//
// Streaks and damp are colours at the corners of a grid whose columns stand where the streaks are: they fade as real ones do
// and need no second layer. The rest are thin patches some millimetres proud of the wall. Everything is thrown anew for each
// straight piece of wall, so that no mark comes twice.

import { Rng } from '../shared/rng.js';
import { WEAR } from './rules.js';

/** One side of a straight piece of wall, seen from in front of it: metres from its left end, height above the ground. */
export class Side {
  /**
   * @param {[number, number]} a left end @param {[number, number]} b right end @param {number} g ground
   * @param {Rng} rng for the piece of the texture that this side shows: elsewhere, a little larger or smaller, some mirrored,
   *   so that the stains in it do not come back in every bay
   */
  constructor(a, b, g, rng) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    Object.assign(this, { a, g, length, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length });
    this.u = rng.range(0, 6);
    this.v = rng.range(-0.1, 0.16);
    this.ku = rng.range(0.85, 1.12) * (rng.chance(0.5) ? -1 : 1);
    this.kv = rng.range(0.9, 1.1);
  }

  /** Place on the texture. */
  uv(s, v) {
    return [this.u + s * this.ku, this.v + v * this.kv];
  }

  /** @param {number} [proud] metres in front of the wall */
  at(s, v, proud = 0) {
    return [this.a[0] + this.dx * s - this.dz * proud, this.g + v, this.a[1] + this.dz * s + this.dx * proud];
  }
}

const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const dim = (color, r, g = r, b = r) => (byte(((color >> 16) / 255) * r) << 16) | (byte((((color >> 8) & 255) / 255) * g) << 8) | byte(((color & 255) / 255) * b);
const blend = (a, b, t) => [16, 8, 0].reduce((out, k) => out | (Math.round(((a >> k) & 255) * (1 - t) + ((b >> k) & 255) * t) << k), 0);

/**
 * The face of a wall with its streaks and its damp foot.
 * @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {Rng} rng
 * @param {Side} side @param {{material: string, color: number, worn: number, band?: {h: number, color: number} | null}} wall
 * @param {number} top @param {number} bed m below the ground
 */
export function weathered(mb, rng, side, { material, color, worn, band }, top, bed) {
  const { length } = side;
  const rough = material !== 'plaster_stained';
  const { streaks, step } = WEAR;
  const reach = top * 0.72;
  const columns = [];
  const plain = (s) => columns.push({ s, dark: rng.range(0.9, 1), fall: rng.range(0.12, 0.35) });
  let last = 0;
  const fill = (to) => {
    const n = Math.floor((to - last) / step);
    for (let k = 1; k <= n; k++) if (last + ((to - last) * k) / (n + 1) > last) plain(last + ((to - last) * k) / (n + 1));
  };
  plain(0);
  const n = Math.round(length * streaks * (0.45 + 1.1 * worn) * rng.range(0.4, 1.5));
  const falls = Array.from({ length: n }, () => {
    const wash = rng.chance(0.25);
    return { s: rng.range(0, length), w: wash ? rng.range(0.2, 0.55) : rng.range(0.03, 0.11), dark: wash ? rng.range(0.76, 0.92) : rng.range(rough ? 0.62 : 0.48, 0.82), fall: rng.range(0.25, 1) ** 1.6 * reach };
  }).sort((p, q) => p.s - q.s);
  for (const f of falls) {
    if (f.s - f.w < last + 0.05 || f.s + f.w > length - 0.05) continue;
    fill(f.s - f.w);
    plain(f.s - f.w);
    columns.push(f);
    plain(f.s + f.w);
    last = f.s + f.w;
  }
  fill(length);
  plain(length);

  let damp = rng.range(0.1, 0.24 + 0.24 * worn);
  const wet = rng.range(0.55, 0.85);
  // Rows of corners: height, how light, how much of the sky they see. Where the wall has a band, two of them lie on its edge.
  const grid = columns.map(({ dark, fall }) => {
    damp = Math.max(0.05, Math.min(Math.min(0.55, top * 0.34), damp + rng.range(-0.13, 0.13)));
    const dry = damp + rng.range(0.14, 0.36);
    if (band) return [[-bed, wet * 0.9, 0.45], [Math.min(damp, band.h - 0.05), wet, 0.86], [band.h, 0.97, 1], [band.h, 1, 1], [Math.max(band.h + 0.05, top - fall), 1, 1], [top, dark, 0.94]];
    return [[-bed, wet * 0.9, 0.45], [damp, wet, 0.86], [dry, 0.97, 1], [Math.max(dry + 0.04, top - fall), 1, 1], [top, dark, 0.94]];
  });
  for (const [first, last, paint] of band ? [[0, 2, band.color], [3, 5, color]] : [[0, 4, color]]) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const tints = [];
    const indices = [];
    grid.forEach((rows, c) => {
      for (let r = first; r <= last; r++) {
        const [v, light, ao] = rows[r];
        positions.push(...side.at(columns[c].s, v));
        normals.push(-side.dz, 0, side.dx);
        uvs.push(...side.uv(columns[c].s, v));
        // Damp and algae are greenish and swallow the blue.
        const green = r < 2 ? 1.02 : 1;
        tints.push(byte(light), byte(light * green), byte(light * (r < 2 ? 0.9 : r === rows.length - 1 ? 0.985 : 1)), byte(ao));
      }
    });
    const R = last - first + 1;
    for (let c = 0; c + 1 < columns.length; c++) for (let r = 0; r + 1 < R; r++) {
      const [i, j] = [c * R + r, (c + 1) * R + r];
      // The diagonal leans towards the darker column, so that a streak has the same width on both sides.
      if (columns[c].dark < columns[c + 1].dark) indices.push(i, j, i + 1, j, j + 1, i + 1);
      else indices.push(i, j, j + 1, i, j + 1, i + 1);
    }
    mb.emit(material, { positions, normals, uvs, tints, indices }, { color: paint });
  }
}

/** An irregular spot around a middle: outline counter-clockwise, seen from in front of the wall. */
function blot(mb, material, side, s, v, proud, outline, { color, closed, foot = 0.4, top }) {
  const points = [[0, 0], ...outline].map(([x, y]) => [Math.max(0.02, Math.min(side.length - 0.02, s + x)), Math.max(-0.08, Math.min(top - 0.004, v + y))]);
  const normals = points.flatMap(() => [-side.dz, 0, side.dx]);
  const n = outline.length;
  const indices = [];
  for (let i = 1; i <= (closed ? n : n - 1); i++) {
    const [p, q] = [points[i], points[(i % n) + 1]];
    if ((p[0] - points[0][0]) * (q[1] - points[0][1]) - (p[1] - points[0][1]) * (q[0] - points[0][0]) > 1e-4) indices.push(0, i, (i % n) + 1);
  }
  if (!indices.length) return;
  mb.emit(material, { positions: points.flatMap(([x, y]) => side.at(x, y, proud)), normals, uvs: points.flatMap(([x, y]) => side.uv(x, y)), indices }, { color, aos: points.map(([, y]) => Math.min(1, foot + Math.max(0, y) * 1.6)) });
}

/** Outline with bays and tongues; neighbours differ, but not by everything. */
function ragged(rng, from, to, n, w, h, rough) {
  let r = rng.range(0.7, 1);
  return Array.from({ length: n }, (_, i) => {
    r = 0.45 * r + 0.55 * rng.range(1 - rough, 1.05);
    const a = from + ((to - from) * i) / n;
    return [Math.cos(a) * w * r, Math.sin(a) * h * r];
  });
}

/** Plaster that has come off: a pale broken edge, bricks inside. At the damp foot, or where water stands below the coping. */
function fallen(mb, rng, side, top) {
  const foot = rng.chance(0.74);
  const w = Math.min(side.length * 0.4, rng.range(0.14, 0.62));
  const h = foot ? rng.range(0.13, 0.46) : rng.range(0.1, 0.34);
  const s = rng.range(w * 1.2, side.length - w * 1.2);
  const v = foot ? -0.05 : top;
  const n = rng.int(8, 11);
  const [from, to] = foot ? [0, Math.PI] : [Math.PI, 2 * Math.PI];
  const inner = ragged(rng, from, to + (to - from) / (n - 1), n, w, h, 0.55);
  const rim = rng.range(0.025, 0.05);
  const outer = inner.map(([x, y]) => {
    const l = Math.hypot(x, y) || 1;
    const k = 1 + (rim * rng.range(0.4, 1.5)) / l;
    return [x * k, y * k];
  });
  const grey = dim(0xc4baa6, rng.range(0.82, 1));
  blot(mb, 'plaster', side, s, v, 0.003, outer, { color: grey, closed: false, top });
  blot(mb, rng.chance(0.85) ? 'brick' : 'laterite', side, s, v, 0.0055, inner, { color: dim(0xffffff, rng.range(0.62, 0.78), rng.range(0.74, 0.9), rng.range(0.8, 0.98)), closed: false, top });
}

/** Paint that covers something, in what the painter had left of a colour. The stains of the wall have come through again. */
function covered(mb, rng, side, color, top, floor = 0.22) {
  const w = Math.min(side.length * 0.42, rng.range(0.3, 1.05));
  const h = Math.min(top * 0.36, rng.range(0.2, 0.62));
  const s = rng.range(w + 0.05, side.length - w - 0.05);
  if (floor + 2 * h > top - 0.05) return;
  const v = rng.range(h + floor, Math.max(h + floor + 0.01, top - h - 0.1));
  const fresh = blend(color, rng.weighted([[0xffffff, 4], [0xb7b0a2, 3], [0xe3b48e, 1.6], [0xb4c6c6, 0.8]]), rng.range(0.14, 0.42));
  const j = () => rng.range(-0.05, 0.05);
  // Strokes of a brush end unevenly.
  const outline = [[w, -h * 0.5], [w, h * 0.35], [w * 0.92, h], [w * 0.2, h], [-w * 0.55, h], [-w, h * 0.8], [-w, 0], [-w * 0.94, -h], [-w * 0.1, -h], [w * 0.7, -h]].map(([x, y]) => [x + j(), y + j()]);
  blot(mb, 'plaster_stained', side, s, v, 0.0022, outline, { color: dim(fresh, 0.97), closed: true, foot: 0.62, top });
}

/** The outline of a sheet between two heights, some of its corners torn off. */
function sheet(rng, w, y0, y1) {
  const corners = [[0, y0], [w, y0], [w, y1], [0, y1]];
  return corners.flatMap(([x, y], i) => {
    if (!rng.chance(0.4)) return [[x, y]];
    const [px, py] = corners[(i + 3) % 4];
    const [qx, qy] = corners[(i + 1) % 4];
    const [t, r] = [rng.range(0.06, 0.45), rng.range(0.06, 0.45)];
    return [[x + (px - x) * t, y + (py - y) * t], [x + (qx - x) * r, y + (qy - y) * r]];
  });
}

/** What is left of a row of posters: the same faded sheet several times, torn and pasted over, without any writing. */
function paper(mb, rng, side, top) {
  const w = rng.range(0.27, 0.44);
  const h = w * rng.range(1.3, 1.5);
  const room = Math.floor((side.length - 0.2) / (w + 0.03));
  const n = Math.min(rng.int(3, 7), room);
  const high = top - 0.12 - h;
  if (n < 3 || high < 0.5) return;
  const v = rng.range(Math.max(0.5, high - 0.5), high);
  const [ground, picture, band] = [rng.weighted(WEAR.paper), rng.pick(WEAR.print), rng.pick(WEAR.print)];
  const part = rng.range(0.45, 0.62);
  let s = rng.range(0.1, side.length - n * (w + 0.03) - 0.1);
  for (let k = 0; k < n; k++, s += w + rng.range(0.003, 0.03)) {
    const state = rng.float();
    if (state < 0.18) continue; // gone
    const tilt = rng.range(-0.035, 0.035);
    const slip = rng.range(-0.03, 0.03);
    const put = (points, proud, color, faded) => mb.face('plaster', points.map(([x, y]) => side.at(s + x - y * tilt, v + slip + y + x * tilt, proud)), { color: dim(color, rng.range(...faded)), uv: points.map(([x, y]) => [s + x, y]) });
    const whole = state > 0.5;
    const [y0, y1] = whole ? [0, h] : rng.chance(0.55) ? [h * rng.range(0.4, 0.8), h] : [0, h * rng.range(0.2, 0.6)];
    put(sheet(rng, w, y0, y1), 0.004 + 0.0003 * (k % 2), ground, [0.78, 0.98]);
    if (!whole) continue;
    // A picture above, a strip of colour below it.
    const m = w * 0.16;
    put([[m, h * (1 - part)], [w - m, h * (1 - part)], [w - m, h * 0.86], [m, h * 0.86]], 0.0056, picture, [0.86, 1.04]);
    if (rng.chance(0.75)) put([[m, h * 0.16], [w - m, h * 0.16], [w - m, h * 0.3], [m, h * 0.3]], 0.0056, band, [0.86, 1.04]);
  }
}

/** The marks one by one, for tests and pictures. */
export const MARKS = Object.freeze({ covered, fallen, paper });

/**
 * Everything on one street side of one piece of wall.
 * @param {{material: string, color: number, worn: number}} wall @param {{grand?: boolean, old?: boolean}} where
 */
export function age(mb, rng, side, wall, top, bed, where) {
  weathered(mb, rng.fork('grid'), side, wall, top, bed);
  if (wall.material !== 'plaster_stained' || side.length < 1 || top < 0.8) return;
  const { share } = WEAR;
  const dice = rng.fork('marks');
  if (side.length > 1.4 && dice.chance(share.covered)) covered(mb, rng.fork('paint'), side, wall.color, top, wall.band ? wall.band.h + 0.03 : undefined);
  if (dice.chance(share.fallen * (0.3 + 1.4 * wall.worn))) fallen(mb, rng.fork('fallen'), side, top);
  if (top > 1.35 && dice.chance(where.grand ? share.paper.grand : where.old ? share.paper.old : share.paper.lane)) paper(mb, rng.fork('paper'), side, top);
}
