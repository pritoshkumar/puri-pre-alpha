// What shops sell, so that a trade is recognised before its board is read: on shelves at the back, on the counter, hanging
// from the lintel, and on the platform in front. Everything is modelled and generic: no brands, no pictures of deities, no
// people. A display is a few dozen triangles; `k` widens its pieces with distance.

import { B, D, F, L, R, T, mix, shade } from './pen.js';
import { LOOSE, SACKED, bunch, filled, fruitBar, khajaPile, market, outside, oval, place, scales, square, sweetTray, syrupPan } from './market.js';
import { panels } from './shop_surround.js';
import { TRADES } from './trades.js';

const WHITE = 0xffffff;
/** Packets and cartons: red, yellow, white and blue, as printed on tins and boxes. */
const BRIGHT = [0xc24a3e, 0xdca83c, 0x3f78a8, 0x5b8f63, 0xefe9d8, 0xe6dcc2, 0xc97a95, 0x6f5a86, 0xd07f45, 0xa9c4cf, 0x2c456a, 0xb23a34, 0xe3c77a];
const CLOTH = [0x9e2c3c, 0xcf9a35, 0x2a6a5b, 0x6f3464, 0xc05a38, 0x31547f, 0xeadfc4, 0xb04a78, 0x4d7f49, 0x852c26, 0xd8c08a, 0xe07b2e];
const APPLIQUE = [0xc92a2a, 0xf0b81c, 0x1f7a46, 0x23408e, 0xe8651f, 0x1d1d1f];
const FRUIT = [0xf08c1e, 0xe8c531, 0xc9332c, 0x7fae3f, 0xf2a63a, 0x8a2f4a, 0xd9d07a];
const GREENS = [0xc9332c, 0xb98a5a, 0xa8506a, 0x5f9a3a, 0x4a2a5a, 0xe9e2cf, 0xe07b2e, 0x3f7a35];
const SWEET = [0xf2e6c8, 0xd98a2b, 0xb8622a, 0xe9c46a, 0xf6f1e2, 0x8a4a24, 0xe7a53c, 0xe9a9a0];
const MARIGOLD = [0xf08a1a, 0xf4bf22, 0xf08a1a, 0xf6f0dc];
const KHAJA = 0xd9a254;
/** Rice, lentils and beans in open sacks. */
const GRAIN = [0xf0e6cf, 0xe3a84a, 0xd9b06a, 0x9a5a38, 0x8f9a4f].map((c) => ({ c, size: [0.011, 0.011] }));
const BRASS = 'metal_gilt';
const STEEL = 'metal_bare';

const wider = (detail) => [1, 1.5, 2.2, 3.2, 4, 5][detail];

// --- pieces ----------------------------------------------------------------------------------------------------------

/** Upright things side by side. */
function row(pen, m, x0, x1, y, h, z, w, colours, rng, ao, uneven = 0.25) {
  let c = rng.pick(colours);
  for (let x = x0; x < x1 - w * 0.4; ) {
    const b = Math.min(x1, x + w * rng.range(1 - uneven, 1 + uneven));
    if (rng.chance(0.6)) c = rng.pick(colours);
    pen.front(m, x, b - 0.007, y, y + h * rng.range(1 - uneven * 1.6, 1), z, c, ao);
    x = b;
  }
}

const heap = (pen, x, y, z, r, h, c, detail, m = 'goods') => pen.round(m, x, z, [r, y, r * 0.72, y + h * 0.6, 0, y + h], detail === 0 ? 8 : 5, c, 0.92, { aoLow: 0.6 });

/** Pot with a round belly and a rim. */
function pot(pen, m, x, y, z, r, c, detail, ao = 0.92) {
  const h = r * 1.7;
  pen.round(m, x, z, detail === 0 ? [r * 0.55, y, r, y + h * 0.35, r * 0.92, y + h * 0.6, r * 0.5, y + h * 0.85, r * 0.72, y + h, r * 0.55, y + h * 0.98] : [r * 0.6, y, r, y + h * 0.42, r * 0.55, y + h * 0.88, r * 0.7, y + h], detail === 0 ? 9 : 6, c, ao, { aoLow: ao * 0.65 });
}

function jar(pen, x, y, z, r, h, c, lid, detail) {
  pen.round('goods', x, z, [r, y, r, y + h], detail === 0 ? 7 : 5, c, 0.92);
  pen.round('plastic', x, z, [r * 0.86, y + h, r * 0.86, y + h * 1.2, 0, y + h * 1.22], detail === 0 ? 7 : 5, lid, 0.95);
}

/** Oil lamp on a foot, seen from the front. */
function lamp(pen, x, y, z, r, h, ao) {
  pen.face(BRASS, [x - r * 0.8, y, z, x + r * 0.8, y, z, x + r * 0.22, y + h * 0.6, z, x - r * 0.22, y + h * 0.6, z], WHITE, ao);
  pen.face(BRASS, [x - r * 0.22, y + h * 0.6, z, x + r * 0.22, y + h * 0.6, z, x + r, y + h, z, x - r, y + h, z], WHITE, ao);
}

/** Length of flowers, shells or packets on a string. */
function string(pen, x, y, z, long, r, c, sides = 3) {
  pen.rod('goods', x, y - long, z, x, y, z, r, sides, c, 0.95);
}

/** Garland that hangs down in a loop of two strings. */
function garland(pen, x, y, z, w, long, c, tip) {
  string(pen, x - w / 2, y, z, long, 0.026, c);
  string(pen, x + w / 2, y, z, long, 0.026, c);
  const [l, b, r, i] = [[x - w / 2 - 0.02, y - long, z + 0.012], [x, y - long - w * 0.6, z + 0.012], [x + w / 2 + 0.02, y - long, z + 0.012], [x, y - long - w * 0.6 + 0.07, z + 0.012]];
  pen.face('goods', [...l, ...b, ...i], tip, 0.95);
  pen.face('goods', [...b, ...r, ...i], tip, 0.95);
}

/** Cloth with a fold down its middle and a border along its lower edge. */
function hung(pen, x0, x1, y0, y1, z, c, border, bulge = 0.05) {
  const m = (x0 + x1) / 2;
  const e = y0 + Math.min(0.12, (y1 - y0) * 0.14);
  const f = 'fabric';
  pen.face(f, [x0, e, z, m, e, z + bulge, m, y1, z + bulge * 0.4, x0, y1, z], c, [0.85, 0.95, 0.85, 0.8]);
  pen.face(f, [m, e, z + bulge, x1, e, z, x1, y1, z, m, y1, z + bulge * 0.4], shade(c, 0.9), [0.95, 0.85, 0.8, 0.85]);
  pen.face(f, [x0, y0, z, m, y0, z + bulge, m, e, z + bulge, x0, e, z], border, 0.95);
  pen.face(f, [m, y0, z + bulge, x1, y0, z, x1, e, z, m, e, z + bulge], shade(border, 0.9), 0.95);
}

/** Shirt on a hanger. */
function shirt(pen, x, y, z, w, c, turn) {
  const h = w * 1.35;
  const a = w * 0.5;
  const dz = turn * w * 0.35;
  pen.face('fabric', [x - a * 0.62, y - h, z - dz, x + a * 0.62, y - h, z + dz, x + a * 0.66, y - 0.05, z + dz, x + a * 0.16, y, z, x - a * 0.16, y, z, x - a * 0.66, y - 0.05, z - dz], c, 0.92);
  pen.face('fabric', [x + a * 0.62, y - h * 0.34, z + dz, x + a * 0.98, y - h * 0.4, z + dz, x + a * 0.66, y - 0.05, z + dz], shade(c, 0.85), 0.9);
  pen.face('fabric', [x - a * 0.98, y - h * 0.4, z - dz, x - a * 0.62, y - h * 0.34, z - dz, x - a * 0.66, y - 0.05, z - dz], shade(c, 0.85), 0.9);
}

/** Tyre standing upright, seen from its side; \`lean\` tilts it back. */
function tyre(pen, x, y, z, r, thick, detail, lean = 0) {
  const n = detail === 0 ? 12 : 8;
  const at = (i, k, d) => {
    const a = (Math.PI * 2 * i) / n;
    const h = r + Math.sin(a) * r * k;
    return [x + Math.cos(a) * r * k, y + h, z + d - lean * h];
  };
  for (let i = 0; i < n; i++) {
    pen.face('rubber', [...at(i, 1, thick), ...at(i + 1, 1, thick), ...at(i + 1, 0.68, thick), ...at(i, 0.68, thick)], WHITE, 0.95);
    if (detail === 0) pen.face('rubber', [...at(i, 1, 0), ...at(i + 1, 1, 0), ...at(i + 1, 1, thick), ...at(i, 1, thick)], WHITE, 0.85);
    pen.face('rubber', [...at(i + 1, 0.68, 0), ...at(i, 0.68, 0), ...at(i, 0.68, thick), ...at(i + 1, 0.68, thick)], WHITE, 0.6);
  }
}

/** Crate with a slit along its side, filled with something. */
function crate(pen, x0, x1, y, h, z0, z1, c, fill, detail, rng) {
  const m = 'plastic';
  pen.box(m, x0, x1, y, y + h, z0, z1, c, F | L | R, 0.88);
  if (detail < 2) {
    pen.front(m, x0 + 0.04, x1 - 0.04, y + h * 0.3, y + h * 0.42, z1 + 0.002, shade(c, 0.45), 0.8);
    pen.front(m, x0 + 0.04, x1 - 0.04, y + h * 0.6, y + h * 0.72, z1 + 0.002, shade(c, 0.45), 0.8);
  }
  if (fill === null) return pen.top(m, x0, x1, z0, z1, y + h, shade(c, 0.6), 0.6);
  const [ru, rv] = [(x1 - x0) / 2 - 0.02, (z1 - z0) / 2 - 0.02];
  filled(pen, place((x0 + x1) / 2, y + h - 0.02, (z0 + z1) / 2), square(ru, rv), fill, rng, detail);
}

/** Heap with a rectangular foot. */
function mound(pen, m, x0, x1, y, z0, z1, h, c, ao = 0.92) {
  const [dx, dz] = [(x1 - x0) * 0.3, (z1 - z0) * 0.3];
  const top = [x0 + dx, y + h, z0 + dz, x1 - dx, y + h, z0 + dz, x1 - dx, y + h, z1 - dz, x0 + dx, y + h, z1 - dz];
  const p = (i) => top.slice(i * 3, i * 3 + 3);
  pen.face(m, [x0, y, z1, x1, y, z1, ...p(2), ...p(3)], c, [ao * 0.7, ao * 0.7, ao, ao]);
  pen.face(m, [x0, y, z0, x0, y, z1, ...p(3), ...p(0)], c, [ao * 0.7, ao * 0.7, ao, ao]);
  pen.face(m, [x1, y, z1, x1, y, z0, ...p(1), ...p(2)], c, [ao * 0.7, ao * 0.7, ao, ao]);
  pen.face(m, [...p(3), ...p(2), ...p(1), ...p(0)], c, ao);
}

/** Things stacked in shrinking rows, as sweet makers do: a wall of golden pieces. */
function pyramid(pen, m, x0, x1, y, z0, z1, rows, h, c, rng, ao = 0.95) {
  const n = rows + 1;
  const w = (x1 - x0) / n;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < n - r; i++) {
      const a = x0 + (r / 2 + i) * w;
      const dz = ((z1 - z0) * r) / (rows * 2.6);
      pen.box(m, a + 0.004, a + w - 0.004, y + r * h, y + (r + 0.93) * h, z0 + dz, z1 - dz, shade(c, rng.range(0.86, 1.08)), F | T | (i === 0 ? L : 0) | (i === n - r - 1 ? R : 0), ao * (0.85 + 0.15 * (r / rows)));
    }
  }
}

/** Show case: painted foot, panes one looks through, steel edges. \`tiers\` draws what is in it: (y, height, z0, z1, index). */
function showcase(pen, x0, x1, y, h, z0, z1, foot, c, detail, tiers, count = 2) {
  const top = y + h;
  const from = y + foot;
  pen.front('wood_painted', x0, x1, y, from, z1, c, 0.7, 0.9);
  if (detail === 0 && pen.trim) panels(pen, x0, x1, y, from, z1, c);
  pen.top('wood_painted', x0, x1, z0, z1, from, shade(c, 1.05), 0.6, 0.85);
  const step = (top - from) / count;
  for (let i = 0; i < count; i++) {
    const a = from + i * step;
    const back = z0 + (i * (z1 - z0) * 0.3) / count;
    if (i > 0) pen.box(STEEL, x0, x1, a, a + 0.012, back, z1 - 0.02 - i * 0.06, WHITE, F | T, 0.75);
    tiers(a + (i > 0 ? 0.012 : 0), step - 0.02, back + 0.02, z1 - 0.05 - i * 0.06, i);
  }
  if (detail < 3) pen.front('glass_clear', x0, x1, from, top, z1 - 0.004, WHITE, 0.95);
  pen.box(STEEL, x0, x1, top - 0.02, top, z0, z1 + 0.008, WHITE, F | T, 0.95);
  if (detail < 2) for (const x of [x0, (x0 + x1) / 2 - 0.009, x1 - 0.018]) pen.front(STEEL, x, x + 0.018, from, top - 0.02, z1, WHITE, 0.95);
}

// --- back wall -------------------------------------------------------------------------------------------------------

/** Shelves, racks or pictures on the back wall of a shop, between x0..x1 and y0..y1 at depth z; they reach out `most` metres. */
export function drawBack(pen, kind, x0, x1, y0, y1, z, rng, detail, most = 0.26) {
  const k = wider(detail);
  const w = x1 - x0;
  const ao = 0.55;
  const boards = (rows, paint, m = 'wood') => {
    const deep = most;
    const h = (y1 - y0) / rows;
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * h;
      pen.front(m, x0, x1, y - 0.028, y, z + deep, WHITE, ao);
      if (detail < 2 || r === 0) pen.top(m, x0, x1, z, z + deep, y, WHITE, 0.3, ao);
      paint(y, h - 0.045, z + deep * 0.8, r);
    }
  };
  switch (kind) {
    case 'cloth':
      boards(3, (y, h, zf) => {
        for (let x = x0 + 0.02; x < x1 - 0.15; ) {
          const b = Math.min(x1 - 0.01, x + rng.range(0.26, 0.4) * Math.min(2, k));
          const n = detail === 0 ? rng.int(3, 5) : 2;
          for (let i = 0; i < n; i++) pen.front('fabric', x, b - 0.02, y + (i * h * 0.95) / n, y + ((i + 0.9) * h * 0.95) / n, zf, rng.pick(CLOTH), ao);
          x = b;
        }
      });
      break;
    case 'trays':
    case 'cartons': {
      const pair = kind === 'trays' ? [0xf3ead2, rng.pick([0xe9c46a, 0xc24a3e])] : [rng.pick([0xf0e6cf, 0xe3c77a]), rng.pick([0xc24a3e, 0xd07f45, 0x3f78a8])];
      boards(kind === 'trays' ? 3 : 4, (y, h, zf, r) => {
        if (kind === 'trays' && r === 1) for (let i = 0, n = Math.max(2, Math.round(w / (0.46 * k))); i < n; i++) sweetTray(pen, x0 + (w * (i + 0.05)) / n, x0 + (w * (i + 0.95)) / n, y, z + 0.03, zf, h, ao * 1.1, rng, Math.max(1, detail));
        else for (let j = 0; j < 2; j++) row(pen, 'plastic', x0 + 0.02, x1 - 0.02, y + (j * h) / 2.1, h / 2.2, zf - j * 0.01, (kind === 'trays' ? 0.3 : 0.22) * k, pair, rng, ao, 0.04);
      });
      break;
    }
    case 'stock': {
      // Fruit and vegetables lie in front; behind them two boards with cartons, folded bags and spare baskets.
      const n = Math.max(2, Math.round(w / (0.46 * k)));
      for (const [y, h, colours, m] of [[y0 + 0.44, 0.2, [0xb59a68, 0xe6d9b8, 0xc9ad7a, 0x9c7a50], 'fabric'], [Math.max(y0 + 0.86, y1 - 0.42), 0.32, [0xc9a070, 0xb98f5f, 0xe6d9b8, 0x9c7a50], 'plastic']]) {
        pen.front('wood', x0, x1, y - 0.03, y, z + most, WHITE, ao);
        for (let i = 0; i < n; i++) {
          if (rng.chance(0.2)) continue;
          const [a, b, up] = [x0 + (w * (i + rng.range(0.04, 0.12))) / n, x0 + (w * (i + rng.range(0.86, 0.96))) / n, h * rng.range(0.6, 1.1)];
          const lean = m === 'fabric' ? 0.05 : 0;
          pen.face(m, [a, y, z + most - 0.02, b, y, z + most - 0.02, b - lean, y + up, z + most - 0.04, a + lean, y + up, z + most - 0.04], rng.pick(colours), [ao * 0.8, ao * 0.8, ao, ao]);
        }
      }
      break;
    }
    case 'jars':
      boards(4, (y, h, zf) => {
        const n = Math.max(3, Math.round(w / (0.17 * k)));
        for (let i = 0; i < n; i++) {
          if (rng.chance(0.12)) continue;
          const [a, b] = [x0 + (w * (i + 0.12)) / n, x0 + (w * (i + 0.88)) / n];
          pen.front('goods', a, b, y, y + h * 0.66, zf, rng.pick(SWEET), ao);
          pen.front('plastic', a + 0.01, b - 0.01, y + h * 0.66, y + h * 0.8, zf, rng.pick([0xc24a3e, 0x3f78a8, 0x5b8f63, 0xdca83c]), ao);
        }
      });
      break;
    case 'bottles':
      boards(4, (y, h, zf, r) => {
        const c = [0xe07b1e, 0x3f8a45, 0x3a2018, 0xe9c531, 0xd9e2e6][(r + rng.int(0, 4)) % 5];
        row(pen, 'plastic', x0 + 0.02, x1 - 0.02, y, h * 0.72, zf, 0.1 * k, [c, c, shade(c, 0.85), mix(c, WHITE, 0.3)], rng, ao, 0.03);
        pen.front('plastic', x0 + 0.03, x1 - 0.03, y + h * 0.28, y + h * 0.46, zf + 0.003, rng.pick([0xf6f1e2, 0xc24a3e, 0x23508e]), ao);
        pen.front('plastic', x0 + 0.03, x1 - 0.03, y + h * 0.74, y + h * 0.82, zf - 0.02, rng.pick([0xc24a3e, 0xf6f1e2, 0xdca83c]), ao);
      });
      break;
    case 'boxes':
      // Chemist: many small pale boxes in close ranks.
      boards(5, (y, h, zf) => {
        row(pen, 'plastic', x0 + 0.02, x1 - 0.02, y, h * 0.92, zf, 0.15 * k, [0xf6f6f2, 0xf6f6f2, 0xdfeaf0, 0xe6f0e2, 0xf2e2e0, 0xcfe0ee], rng, ao * 1.15, 0.45);
        pen.front('plastic', x0 + 0.02, x1 - 0.02, y + h * 0.2, y + h * 0.3, zf + 0.004, rng.pick([0x2d7d9a, 0x3f8a68, 0xc24a3e, 0x23508e]), ao);
      });
      break;
    case 'books':
      boards(4, (y, h, zf) => row(pen, 'plastic', x0 + 0.02, x1 - 0.02, y, h * 0.94, zf, 0.11 * k, [...BRIGHT, 0xf0e9d2, 0xf0e9d2], rng, ao, 0.4));
      break;
    case 'tins':
      boards(3, (y, h, zf) => {
        const n = Math.max(3, Math.round(w / (0.2 * k)));
        for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
          const c = rng.pick([0xf0f0ea, 0xf0f0ea, 0x9aa0a4, ...BRIGHT]);
          const [a, b] = [x0 + (w * (i + 0.05)) / n, x0 + (w * (i + 0.95)) / n];
          const p = y + (j * h) / 2.05;
          pen.front('metal_painted', a, b, p, p + h / 2.3, zf, c, ao);
          if (detail < 2) pen.front('metal_painted', a, b, p + h * 0.12, p + h * 0.3, zf + 0.003, rng.pick(BRIGHT), ao);
        }
      });
      break;
    case 'shoes':
      boards(4, (y, h, zf, r) => {
        const n = Math.max(3, Math.round(w / (0.3 * k)));
        for (let i = 0; i < n; i++) {
          const a = x0 + (w * (i + 0.1)) / n;
          if (r === 0) pen.front('plastic', a, a + 0.24 * Math.min(k, 1.4), y, y + h * 0.7, zf, rng.pick([0xc24a3e, 0xf0e9d2, 0x3f78a8, 0x3a3a3a]), ao);
          else {
            const c = rng.pick([0x2a2422, 0x5a3420, 0x8a5a34, 0x2a2422, 0xb23a34, 0xe6dcc2, 0x2c456a]);
            for (const d of [0, 0.115]) pen.face('plastic', [a + d, y + 0.02, zf, a + d + 0.09, y + 0.02, zf, a + d + 0.08, y + 0.13, zf - 0.14, a + d + 0.01, y + 0.13, zf - 0.14], c, ao * 1.1);
          }
        }
      });
      break;
    case 'covers': {
      // Phone covers in a grid on a white board.
      pen.front('plastic', x0, x1, y0, y1, z + 0.01, 0xe9ebea, ao);
      const n = Math.max(4, Math.round(w / (0.17 * k)));
      const rows = Math.max(3, Math.round((y1 - y0) / (0.26 * Math.min(k, 1.6))));
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
        if (rng.chance(0.08)) continue;
        const [a, p] = [x0 + (w * (i + 0.2)) / n, y0 + ((y1 - y0) * (r + 0.14)) / rows];
        pen.front('plastic', a, a + (w * 0.6) / n, p, p + ((y1 - y0) * 0.74) / rows, z + 0.02, rng.pick([...BRIGHT, 0x232325, 0x232325, 0xe07ba8]), ao);
      }
      break;
    }
    case 'puja':
      boards(4, (y, h, zf, r) => {
        const n = Math.max(3, Math.round(w / (0.2 * k)));
        for (let i = 0; i < n; i++) {
          const a = x0 + (w * (i + 0.15)) / n;
          const b = a + (w * 0.62) / n;
          if (r === 1) lamp(pen, (a + b) / 2, y, zf, (b - a) / 2, h * 0.72, ao * 1.2);
          else pen.front(r === 3 ? 'fabric' : 'plastic', a, b, y, y + h * rng.range(0.5, 0.9), zf, r === 3 ? rng.pick([0xc92a2a, 0xf0b81c, 0xc92a2a]) : rng.pick([0xb23a34, 0xdca83c, 0xe6dcc2, 0x8a3f7a, 0xd07f45]), ao);
        }
      });
      break;
    case 'ropes': {
      const n = Math.max(6, Math.round(w / (0.1 * k)));
      for (let i = 0; i < n; i++) {
        const a = x0 + (w * (i + 0.1)) / n;
        pen.front('goods', a, a + (w * 0.8) / n, y1 - (y1 - y0) * rng.range(0.7, 1), y1, z + 0.06 + 0.03 * (i % 2), MARIGOLD[(i >> 1) % 4], ao * 1.2);
      }
      break;
    }
    case 'crafts':
    case 'shells': {
      const pale = [0xf6efe2, 0xf0dcc8, 0xe9c8b0, 0xf6f1ea, 0xd9b79a];
      boards(4, (y, h, zf, r) => {
        const n = Math.max(3, Math.round(w / (0.24 * k)));
        for (let i = 0; i < n; i++) {
          const cx = x0 + (w * (i + 0.5)) / n;
          const c = kind === 'shells' ? rng.pick(pale) : rng.pick([...APPLIQUE, 0xe6dcc2, 0xb5653f, 0x8a5a34]);
          const m = kind === 'shells' ? 'goods' : 'plastic';
          const q = (w * 0.36) / n;
          if ((i + r) % 3 === 0) pen.face(m, [cx - q * 0.6, y, zf, cx + q * 0.6, y, zf, cx + q, y + h * 0.4, zf, cx + q * 0.45, y + h * 0.8, zf, cx - q * 0.45, y + h * 0.8, zf, cx - q, y + h * 0.4, zf], c, ao);
          else if ((i + r) % 3 === 1) {
            const p = [];
            for (let s = 0; s < 8; s++) p.push(cx + Math.cos((Math.PI * s) / 4) * q, y + h * 0.42 + Math.sin((Math.PI * s) / 4) * Math.min(q, h * 0.42), zf);
            pen.face(m, p, c, ao);
            if (detail < 2) pen.front(m, cx - q * 0.4, cx + q * 0.4, y + h * 0.26, y + h * 0.58, zf + 0.003, rng.pick(kind === 'shells' ? pale : APPLIQUE), ao);
          } else pen.front(m, cx - q * 0.8, cx + q * 0.8, y, y + h * rng.range(0.4, 0.75), zf, c, ao);
        }
      });
      break;
    }
    case 'brass': {
      // Plates on the wall, pots below them.
      const n = Math.max(3, Math.round(w / (0.42 * Math.min(k, 1.6))));
      for (let i = 0; i < n; i++) {
        const cx = x0 + (w * (i + 0.5)) / n;
        const r = Math.min(0.19, (w * 0.46) / n);
        const p = [];
        for (let s = 0; s < 10; s++) p.push(cx + Math.cos((Math.PI * s) / 5) * r, y1 - 0.25 + Math.sin((Math.PI * s) / 5) * r, z + 0.02);
        pen.face(i % 2 ? STEEL : BRASS, p, WHITE, ao * 1.3);
      }
      y1 -= 0.5;
      boards(3, (y, h, zf) => {
        const m = Math.max(3, Math.round(w / (0.22 * k)));
        for (let i = 0; i < m; i++) {
          const cx = x0 + (w * (i + 0.5)) / m;
          const q = (w * 0.4) / m;
          const metal = rng.chance(0.78) ? BRASS : STEEL;
          pen.face(metal, [cx - q * 0.55, y, zf, cx + q * 0.55, y, zf, cx + q, y + h * 0.36, zf, cx + q * 0.45, y + h * 0.66, zf, cx - q * 0.45, y + h * 0.66, zf, cx - q, y + h * 0.36, zf], WHITE, ao * 1.3);
          pen.front(metal, cx - q * 0.62, cx + q * 0.62, y + h * 0.66, y + h * 0.78, zf + 0.01, WHITE, ao * 1.4);
        }
      });
      break;
    }
    case 'bangles': {
      // Rods full of rings: short stripes of every colour.
      const n = Math.max(2, Math.round(w / (0.36 * Math.min(k, 1.7))));
      const rows = detail < 2 ? 9 : 5;
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
        const y = y0 + ((y1 - y0) * (r + 0.2)) / rows;
        const a = x0 + (w * (i + 0.06)) / n;
        const mid = a + ((w * 0.88) / n) * rng.range(0.3, 0.7);
        for (const [p, q] of [[a, mid], [mid, a + (w * 0.88) / n]]) pen.front('plastic', p, q, y, y + ((y1 - y0) * 0.6) / rows, z + 0.1, rng.pick([0xc92a4a, 0xf0b81c, 0x1f7a46, 0xb23a78, 0xe8651f, 0x23508e, 0xe6c0d0, 0x6f3464]), ao * 1.15);
      }
      break;
    }
    case 'views': {
      // Posters of beaches and hills: bands of colour.
      const n = Math.max(2, Math.round(w / 0.75));
      for (let i = 0; i < n; i++) {
        const [a, b] = [x0 + (w * (i + 0.07)) / n, x0 + (w * (i + 0.93)) / n];
        const p = y0 + 0.35 + rng.range(0, 0.1);
        const h = (y1 - p) * rng.range(0.75, 0.95);
        const [sky, mid, low] = rng.pick([[0x8fc4e6, 0x2f78a8, 0xe3cf9a], [0xf0b87a, 0x4f6f8f, 0x3a4a3a], [0xbfe0ee, 0x4f8f56, 0x7faf5f], [0xe6d2c0, 0xb98a5a, 0x6f8a4a]]);
        pen.front('plastic', a, b, p, p + h, z + 0.008, 0xf6f4ec, ao);
        pen.front('plastic', a + 0.03, b - 0.03, p + h * 0.5, p + h - 0.03, z + 0.012, sky, ao);
        pen.front('plastic', a + 0.03, b - 0.03, p + h * 0.3, p + h * 0.5, z + 0.012, mid, ao);
        pen.front('plastic', a + 0.03, b - 0.03, p + h * 0.13, p + h * 0.3, z + 0.012, low, ao);
      }
      break;
    }
    case 'menu': {
      // Board with the day's dishes: lines of chalk, nothing to read.
      const [a, b] = [x0 + w * 0.12, x0 + w * 0.62];
      const p = y0 + 0.5;
      pen.box('wood_painted', a, b, p, y1, z, z + 0.03, 0x1f4a35, F | T | L | R, ao);
      for (let i = 0, n = detail < 2 ? 7 : 4; i < n; i++) {
        const y = p + ((y1 - p) * (i + 0.3)) / n;
        pen.front('plastic', a + 0.06, a + (b - a) * rng.range(0.4, 0.66), y, y + 0.03, z + 0.032, 0xe9e6d8, ao);
        pen.front('plastic', b - 0.16, b - 0.06, y, y + 0.03, z + 0.032, 0xe9c46a, ao);
      }
      for (let i = 0; i < 3; i++) pen.front(STEEL, x0 + w * 0.7, x1 - 0.05, y0 + 0.2 + i * 0.42, y0 + 0.24 + i * 0.42, z + 0.22, WHITE, ao);
      row(pen, STEEL, x0 + w * 0.7, x1 - 0.05, y0 + 0.24, 0.26, z + 0.2, 0.16 * k, [WHITE, 0xd9dcdc], rng, ao, 0.2);
      row(pen, STEEL, x0 + w * 0.7, x1 - 0.05, y0 + 0.66, 0.22, z + 0.2, 0.2 * k, [WHITE, 0xd9dcdc], rng, ao, 0.2);
      break;
    }
    default:
      boards(4, (y, h, zf) => {
        row(pen, 'plastic', x0 + 0.02, x1 - 0.02, y, h * 0.95, zf, 0.19 * k, BRIGHT, rng, ao, 0.45);
        if (detail === 0) row(pen, 'plastic', x0 + 0.06, x1 - 0.06, y + h * 0.18, h * 0.3, zf + 0.004, 0.3, BRIGHT, rng, ao, 0.5);
      });
  }
}

/** Colours and stuff of what stands along the side walls, by what is on the back wall. */
const ASIDE = { cloth: ['fabric', CLOTH, 0.3], stock: ['fabric', [0xb59a68, 0xe6d9b8, 0xc9ad7a, 0x9c7a50], 0.4], ropes: ['goods', MARIGOLD, 0.12], brass: [BRASS, [WHITE, 0xd9c9a0], 0.2], books: ['plastic', [...BRIGHT, 0xf0e9d2], 0.12], boxes: ['plastic', [0xf6f6f2, 0xdfeaf0, 0xe6f0e2, 0xf2e2e0], 0.16] };

/**
 * Shelves along a side wall, between the counter and the back: in the frame of that wall, `w` long.
 * @param {number} most how far they reach out
 */
export function drawAside(pen, kind, w, y0, y1, most, rng, detail) {
  const [m, colours, wide] = ASIDE[kind] ?? ['plastic', BRIGHT, 0.2];
  const rows = detail === 0 ? 3 : 2;
  const h = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * h;
    pen.front('wood', 0, w, y - 0.03, y, most, WHITE, 0.95);
    row(pen, m, 0.02, w - 0.02, y, h - 0.07, most - 0.03, wide * wider(detail), colours, rng, 1, 0.3);
  }
}

// --- counter ---------------------------------------------------------------------------------------------------------

/** Counter with its goods, x0..x1 wide, from z0 (inside) to z1, on the floor y. */
export function drawCounter(pen, kind, x0, x1, y, z0, z1, rng, detail) {
  const k = wider(detail);
  const w = x1 - x0;
  const top = y + 0.86;
  const wood = () => rng.pick([0x6a4028, 0x86592f, 0x8f8a78, 0x37536e, 0x6f2a24, 0x365f4d, 0x86724f]);
  /** Table with a painted front. */
  const table = (h = 0.86, c = wood()) => {
    pen.front('wood_painted', x0, x1, y, y + h - 0.04, z1, c, 0.65, 0.9);
    pen.box('wood', x0, x1, y + h - 0.04, y + h, z0, z1 + 0.03, WHITE, F | T | D, 0.92);
    return y + h;
  };
  switch (kind) {
    case 'sweets': {
      showcase(pen, x0, x1, y, 1, z0, z1, 0.3, rng.pick([0x7f2f28, 0xe8e2d2, 0x9c6a3c, 0x2f6e5a]), detail, (a, h, za, zb) => {
        const n = Math.max(2, Math.round(w / (0.47 * k)));
        for (let i = 0; i < n; i++) sweetTray(pen, x0 + (w * (i + 0.04)) / n, x0 + (w * (i + 0.96)) / n, a, za, zb, h, 0.92, rng, detail);
      });
      if (detail < 2) {
        // Boxes ready to be filled, a pan of balls in syrup, and scales.
        pyramid(pen, 'plastic', x0 + 0.06, x0 + 0.5, y + 1, z0 + 0.06, z0 + 0.3, 2, 0.09, rng.pick([0xe9c46a, 0xc24a3e, 0xf3ead2]), rng);
        if (w > 1.4) syrupPan(pen, x0 + 0.78, y + 1, z0 + 0.24, 0.19, rng, detail);
        pen.box(STEEL, x1 - 0.42, x1 - 0.14, y + 1, y + 1.07, z0 + 0.08, z0 + 0.36, WHITE, F | T | L, 0.95);
        pen.box(STEEL, x1 - 0.44, x1 - 0.12, y + 1.09, y + 1.1, z0 + 0.06, z0 + 0.34, WHITE, F | T, 0.98);
      }
      break;
    }
    case 'khaja': {
      table(0.78, rng.pick([0x7f2f28, 0x9c6a3c, 0xb8862f]));
      const n = Math.max(1, Math.round(w / 0.72));
      for (let i = 0; i < n; i++) {
        const [a, b] = [x0 + (w * (i + 0.05)) / n, x0 + (w * (i + 0.95)) / n];
        pen.box(STEEL, a, b, y + 0.78, y + 0.8, z0 + 0.04, z1 - 0.02, WHITE, F | T, 0.9);
        khajaPile(pen, a + 0.03, b - 0.03, y + 0.8, z0 + 0.08, z1 - 0.05, rng.range(0.2, 0.28), L | R, rng, detail);
      }
      break;
    }
    case 'case':
    case 'phones':
    case 'shells':
    case 'jars': {
      const colours = { case: [0xc92a4a, 0xf0b81c, 0x1f7a46, 0xf6f1e2, 0x23508e, 0xb23a78], phones: [0x1f2023, 0x2a2b30, 0xe6e8ea, 0x1f2023, 0x2c456a], shells: [0xf6efe2, 0xf0dcc8, 0xe9c8b0, 0xd9b79a], jars: BRIGHT }[kind];
      const m = kind === 'shells' ? 'goods' : 'plastic';
      const c = kind === 'phones' ? rng.pick([0xe6e8ea, 0x23508e, 0x3a3d42]) : wood();
      showcase(pen, x0, x1, y, 0.92, z0, z1, 0.3, c, detail, (a, h, za, zb) => {
        const n = Math.max(3, Math.round(w / ((kind === 'phones' ? 0.15 : 0.24) * k)));
        for (let i = 0; i < n; i++) {
          const [p, q] = [x0 + (w * (i + 0.14)) / n, x0 + (w * (i + 0.86)) / n];
          pen.face(m, [p, a + 0.02, zb, q, a + 0.02, zb, q, a + h * 0.62, za + 0.1, p, a + h * 0.62, za + 0.1], rng.pick(colours), 0.85);
        }
      });
      if (detail < 2 && kind === 'jars') for (let i = 0, n = Math.max(2, Math.round(w / 0.5)); i < n; i++) jar(pen, x0 + (w * (i + rng.range(0.3, 0.7))) / n, y + 0.92, (z0 + z1) / 2 - 0.06, rng.range(0.07, 0.095), 0.19, rng.pick(SWEET), rng.pick(BRIGHT), detail);
      if (detail < 2 && kind === 'phones') pen.box('plastic', x1 - 0.55, x1 - 0.2, y + 0.92, y + 1.18, z0 + 0.1, z0 + 0.13, 0x2a2b30, F | T | L | R, 0.95);
      if (detail < 2 && kind === 'shells') for (let i = 0; i < 3; i++) pen.round('goods', x0 + w * (0.2 + 0.28 * i), z0 + 0.25, [0.02, y + 0.92, 0.09, y + 0.99, 0.06, y + 1.06, 0, y + 1.16], 7, rng.pick([0xf6efe2, 0xf0dcc8]), 0.95);
      break;
    }
    case 'pharmacy': {
      showcase(pen, x0, x1, y, 0.95, z0, z1, 0.26, 0xf0f2ee, detail, (a, h, za, zb) => row(pen, 'plastic', x0 + 0.03, x1 - 0.03, a, h * 0.7, zb - 0.06, 0.14 * k, [0xf6f6f2, 0xdfeaf0, 0x9fc4dc, 0xe6f0e2, 0xf2c8c4], rng, 0.85, 0.35));
      cross(pen, (x0 + x1) / 2, y + 0.13, z1 + 0.004, 0.085, 0x1f8a45);
      break;
    }
    case 'tea': {
      const h = table(0.82, rng.pick([0x3f6f5a, 0x8a7258, 0x7f2f28]));
      // Stove, kettle and milk pan; glasses; jars of biscuits.
      const sx = x0 + 0.34;
      const zc = (z0 + z1) / 2;
      pen.box(STEEL, sx - 0.28, sx + 0.34, h, h + 0.12, z0 + 0.06, z1 - 0.04, 0x9a9da0, F | T | L | R, 0.9);
      pen.round(STEEL, sx - 0.1, zc, [0.13, h + 0.12, 0.15, h + 0.2, 0.12, h + 0.3, 0.05, h + 0.35, 0, h + 0.38], detail === 0 ? 9 : 6, 0xd9dbdb, 0.95, { aoLow: 0.6 });
      pen.rod(STEEL, sx + 0.03, h + 0.2, zc + 0.02, sx + 0.16, h + 0.31, zc + 0.05, 0.022, 4, 0xd9dbdb, 0.95, 0.012);
      if (detail < 2) for (let i = 0; i < 6; i++) pen.round('glass_clear', sx + 0.48 + (i % 3) * 0.085, zc + (i > 2 ? 0.1 : -0.02), [0.026, h, 0.034, h + 0.095], 5, i % 2 ? 0xffffff : 0xe0a060, 0.95);
      const n = Math.max(1, Math.round((w - 1) / 0.27));
      for (let i = 0; i < Math.min(n, 5); i++) jar(pen, x1 - 0.15 - i * 0.25, h, zc, 0.095, 0.21, rng.pick([0xd9a254, 0xb8622a, 0xe9c46a, 0xf2e6c8]), rng.pick([0xc24a3e, 0x3f78a8, 0xf0f0ea]), detail);
      break;
    }
    case 'offerings': {
      const h = table(0.62, rng.pick([0x9c3a2c, 0xc98a2f, 0x7a4a2c]));
      const n = Math.max(2, Math.round(w / (0.38 * Math.min(k, 1.8))));
      for (let i = 0; i < n; i++) {
        const cx = x0 + (w * (i + 0.5)) / n;
        const r = Math.min(0.17, (w * 0.46) / n);
        const pick = i % 4;
        // Coconuts, flowers, red cloth with lamps, flowers.
        pen.round('wood', cx, z1 - 0.17, [r * 0.7, h, r, h + 0.1], 8, 0xffe9c0, 0.85);
        heap(pen, cx, h + 0.08, z1 - 0.17, r * 0.95, 0.15, pick === 0 ? 0x9a6a42 : pick === 2 ? 0xc92a2a : MARIGOLD[(i + 1) % 4], detail);
        if (detail < 2) lamp(pen, cx, h, z0 + 0.12, 0.08, 0.27, 0.9);
      }
      break;
    }
    case 'petals': {
      const h = table(0.5, 0x3f6f5a);
      const n = Math.max(2, Math.round(w / (0.42 * Math.min(k, 1.8))));
      for (let i = 0; i < n; i++) mound(pen, 'goods', x0 + (w * (i + 0.05)) / n, x0 + (w * (i + 0.95)) / n, h, z0 + 0.04, z1 - 0.03, rng.range(0.14, 0.24), [0xf08a1a, 0xf4bf22, 0xc9234a, 0xf6f3e6, 0x5f8f45][(i + rng.int(0, 1)) % 5], 0.95);
      break;
    }
    case 'cloth': {
      pen.box('wood', x0, x1, y, y + 0.5, z0, z1, WHITE, F | T, 0.75);
      for (let x = x0 + 0.03; x < x1 - 0.22; ) {
        const cw = Math.min(x1 - x, rng.range(0.3, 0.46) * Math.min(k, 1.6));
        const n = detail < 2 ? rng.int(3, 7) : 2;
        const thick = detail < 2 ? 0.05 : 0.14;
        for (let i = 0; i < n; i++) {
          const slip = rng.range(-0.012, 0.012);
          pen.box('fabric', x + 0.012 + slip, x + cw * 0.93 + slip, y + 0.5 + i * thick, y + 0.5 + (i + 0.9) * thick, z0 + 0.1, z1 - 0.055 + slip, rng.pick(CLOTH), F | (i === n - 1 ? T : 0) | (x < x0 + 0.05 ? 0 : L), 0.7 + 0.03 * i);
        }
        x += cw;
      }
      break;
    }
    case 'crafts':
    case 'brass': {
      const h = table(0.6, rng.pick([0x7a4a2c, 0x9c3a2c, 0x3f5f7f]));
      const n = Math.max(2, Math.round(w / (0.3 * k)));
      for (let i = 0; i < n; i++) {
        const cx = x0 + (w * (i + 0.5)) / n;
        const r = Math.min(0.13, (w * 0.46) / n) * rng.range(0.75, 1);
        if (kind === 'brass') pot(pen, rng.chance(0.8) ? BRASS : STEEL, cx, h, z1 - 0.18, r, WHITE, detail, 0.98);
        else if (i % 2) pot(pen, 'plastic', cx, h, z1 - 0.18, r, rng.pick([0xb5653f, 0xc92a2a, 0x23408e, 0x1f7a46, 0xf0b81c]), detail, 0.95);
        else pen.box('wood', cx - r, cx + r, h, h + 0.16, z1 - 0.32, z1 - 0.08, 0xffe9c0, F | T | L | R, 0.9);
        if (detail === 0) pot(pen, kind === 'brass' ? BRASS : 'plastic', cx + 0.03, h, z0 + 0.14, r * 1.15, kind === 'brass' ? WHITE : rng.pick(APPLIQUE), 1, 0.9);
      }
      break;
    }
    case 'fruit':
    case 'vegetables':
      market(pen, kind, x0, x1, y, z0, z1, rng, detail);
      break;
    case 'juice': {
      const h = table(0.9, rng.pick([0xe07b1e, 0x3f8a45, 0xf0e4c0]));
      fruitBar(pen, x0 + 0.04, x1 - 0.54, h, z1 - 0.2, rng, detail);
      // Mixers with glass jugs.
      if (detail < 2) for (const x of [x1 - 0.18, x1 - 0.42]) {
        pen.box('plastic', x - 0.08, x + 0.08, h, h + 0.17, z1 - 0.26, z1 - 0.1, rng.pick([0xf0f0ea, 0xc24a3e, 0x2c456a]), F | T | L | R, 0.95);
        pen.round('glass_clear', x, z1 - 0.18, [0.055, h + 0.17, 0.075, h + 0.38], 6, rng.pick([0xffc070, 0xffffff, 0xf0a0a0]), 0.95);
      }
      break;
    }
    case 'sewing': {
      const h = table(0.74, 0x6a4a34);
      const cx = x0 + w * rng.range(0.3, 0.6);
      const zc = (z0 + z1) / 2;
      const black = 0x2a2a2c;
      pen.box('metal_painted', cx - 0.21, cx + 0.21, h, h + 0.05, zc - 0.09, zc + 0.09, black, F | T | L | R, 0.95);
      pen.box('metal_painted', cx + 0.11, cx + 0.19, h + 0.05, h + 0.24, zc - 0.05, zc + 0.05, black, F | L | R, 0.95);
      pen.box('metal_painted', cx - 0.2, cx + 0.19, h + 0.24, h + 0.32, zc - 0.05, zc + 0.05, black, F | T | L | R | D, 0.95);
      pen.box('metal_painted', cx - 0.2, cx - 0.13, h + 0.1, h + 0.24, zc - 0.04, zc + 0.04, black, F | L | R, 0.95);
      pen.rod(STEEL, cx + 0.19, h + 0.24, zc, cx + 0.22, h + 0.24, zc, 0.075, detail === 0 ? 9 : 6, WHITE, 0.95, 0.075, 1);
      hung(pen, cx - 0.5, cx - 0.12, h - 0.24, h + 0.055, z1 + 0.035, rng.pick(CLOTH), rng.pick(CLOTH), 0.02);
      for (let i = 0; i < 4; i++) pen.box('fabric', x1 - 0.5, x1 - 0.12, h + i * 0.05, h + (i + 0.9) * 0.05, z0 + 0.08, z1 - 0.08, rng.pick(CLOTH), F | L | T, 0.9);
      break;
    }
    case 'shoes': {
      pen.face('wood', [x0, y + 0.1, z1, x1, y + 0.1, z1, x1, y + 0.95, z0 + 0.06, x0, y + 0.95, z0 + 0.06], WHITE, [0.8, 0.8, 0.6, 0.6]);
      const n = Math.max(3, Math.round(w / (0.27 * k)));
      const rows = 4;
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
        const t = (r + 0.25) / rows;
        const c = rng.pick([0x2a2422, 0x5a3420, 0x8a5a34, 0x2a2422, 0xb23a34, 0xe6dcc2, 0x2c456a, 0xc97a95]);
        const at = (f) => [y + 0.1 + 0.85 * f + 0.02, z1 - (z1 - z0 - 0.06) * f + 0.02];
        const [ya, za] = at(t);
        const [yb, zb] = at(t + 0.17);
        const a = x0 + (w * (i + 0.12)) / n;
        for (const d of [0, 0.11]) pen.face('plastic', [a + d, ya, za, a + d + 0.088, ya, za, a + d + 0.075, yb, zb, a + d + 0.013, yb, zb], c, 0.95);
      }
      break;
    }
    case 'desk': {
      const h = table(0.76, rng.pick([0x7a4a2c, 0xb9a27a, 0x9a8a78]));
      pen.box('plastic', x0 + w * 0.3, x0 + w * 0.3 + 0.46, h + 0.08, h + 0.38, z0 + 0.12, z0 + 0.15, 0x26272b, F | T | L | R, 0.95);
      pen.box('plastic', x0 + w * 0.3 + 0.18, x0 + w * 0.3 + 0.28, h, h + 0.08, z0 + 0.12, z0 + 0.18, 0x26272b, F | L | R, 0.9);
      for (let i = 0; i < 3; i++) pen.box('plastic', x0 + w * 0.68 + i * 0.03, x0 + w * 0.68 + 0.24 + i * 0.03, h + i * 0.02, h + (i + 0.9) * 0.02, z0 + 0.15, z1 - 0.06, rng.pick([0xf6f4ec, 0xdca83c, 0xa9c4cf]), F | T | L | R, 0.95);
      break;
    }
    case 'kitchen': {
      const h = table(0.8, 0xb9bcbc);
      const n = Math.max(2, Math.min(4, Math.round(w / 0.55)));
      for (let i = 0; i < n; i++) {
        const cx = x0 + (w * (i + 0.5)) / n;
        const r = Math.min(0.2, (w * 0.42) / n);
        const lidded = i % 2 === 0;
        pen.round(STEEL, cx, (z0 + z1) / 2, [r * 0.9, h, r, h + 0.08, r, h + r * 1.3, r * 1.06, h + r * 1.34, lidded ? r * 0.5 : r * 0.85, h + r * (lidded ? 1.55 : 1.1), 0, h + r * (lidded ? 1.6 : 1.1)], detail === 0 ? 10 : 6, i % 2 ? 0xc9b48a : WHITE, 0.95, { aoLow: 0.7 });
      }
      if (detail < 2) for (let i = 0; i < 5; i++) pen.box(STEEL, x1 - 0.32, x1 - 0.06, h + i * 0.022, h + (i + 0.8) * 0.022, z1 - 0.3, z1 - 0.05, WHITE, F | T, 0.95);
      break;
    }
    default: {
      const h = table();
      const n = Math.max(2, Math.round(w / (0.5 * Math.min(k, 1.6))));
      for (let i = 0; i < n; i++) {
        const cx = x0 + (w * (i + rng.range(0.3, 0.7))) / n;
        const r = rng.range(0.08, 0.13);
        if (i % 2) pen.round('metal_painted', cx, (z0 + z1) / 2, [r, h, r, h + 0.2, 0, h + 0.2], detail === 0 ? 8 : 5, rng.pick([0xf0f0ea, ...BRIGHT]), 0.92);
        else pen.box('plastic', cx - r, cx + r, h, h + rng.range(0.1, 0.26), z0 + 0.16, z1 - 0.14, rng.pick(BRIGHT), F | L | R | T, 0.88);
      }
    }
  }
}

/** Plus sign of a chemist. */
export function cross(pen, x, y, z, r, c) {
  pen.front('plastic', x - r * 0.34, x + r * 0.34, y - r, y + r, z, c, 0.98);
  pen.front('plastic', x - r, x - r * 0.34, y - r * 0.34, y + r * 0.34, z, c, 0.98);
  pen.front('plastic', x + r * 0.34, x + r, y - r * 0.34, y + r * 0.34, z, c, 0.98);
}

// --- hanging from the lintel -----------------------------------------------------------------------------------------

/** What hangs from the ceiling behind the first row, so that there are at least four pieces to a metre. */
const SECOND = { sarees: 'sarees', garments: 'garments', lanterns: 'lanterns', bells: 'bells', bags: 'bags', buckets: 'buckets', posters: 'packets', bananas: 'carriers', scales: 'carriers', toran: 'carriers' };

/** A second row of goods, further inside; drawn more simply, since there is little light. */
export function drawHangingInside(pen, kind, x0, x1, y, z, low, mid, rng, detail) {
  const what = SECOND[kind];
  if (what) drawHanging(pen, what, x0, x1, y, z, low, mid, rng, Math.max(1, detail), Math.max(1, wider(detail) / 1.5));
}

/** What hangs below y between x0 and x1, about z; it reaches down to `low` at the sides and to `mid` in the middle. */
export function drawHanging(pen, kind, x0, x1, y, z, low, mid, rng, detail, spread = wider(detail)) {
  if (!kind) return;
  const w = x1 - x0;
  const k = Math.min(2, spread);
  /** Places from side to side, each with the length that is free there. */
  const each = (gap, draw) => {
    const n = Math.max(2, Math.round(w / (gap * k)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const side = Math.min(1, Math.max(0, (Math.abs(t - 0.5) - 0.22) / 0.2));
      draw(x0 + w * t, (y - mid) * (1 - side) + (y - low) * side, i, w / n);
    }
  };
  switch (kind) {
    case 'garlands':
      each(0.17, (x, free, i, pitch) => {
        if (i % 3 === 2) string(pen, x, y, z, free * rng.range(0.6, 0.95), 0.03, MARIGOLD[(i >> 1) % 4]);
        else garland(pen, x, y, z, pitch * 0.52, free * rng.range(0.6, 0.9), MARIGOLD[(i + (i >> 2)) % 4], rng.pick([0xc9234a, 0xf08a1a, 0xf6f3e6]));
      });
      break;
    case 'toran': {
      // Mango leaves and marigolds across the opening.
      const n = Math.max(4, Math.round(w / (0.22 * k)));
      for (let i = 0; i < n; i++) {
        const [a, b] = [x0 + (w * i) / n, x0 + (w * (i + 1)) / n];
        const m = (a + b) / 2;
        pen.face('goods', [a, y - 0.05, z, m, y - 0.1, z, m, y - 0.05, z, a, y, z], i % 2 ? 0xf4bf22 : 0xf08a1a, 0.95);
        pen.face('goods', [m, y - 0.1, z, b, y - 0.05, z, b, y, z, m, y - 0.05, z], i % 2 ? 0xf4bf22 : 0xf08a1a, 0.95);
        pen.face('fabric', [m - 0.035, y - 0.1, z + 0.004, m, y - 0.26, z + 0.012, m + 0.035, y - 0.1, z + 0.004], i % 3 ? 0x4f7f35 : 0xc9234a, 0.95);
      }
      break;
    }
    case 'sarees':
      each(0.44, (x, free, i, pitch) => hung(pen, x - pitch * 0.42, x + pitch * 0.42, y - free * rng.range(0.7, 0.98), y, z + (i % 2) * 0.05, CLOTH[rng.int(0, CLOTH.length - 1)], rng.pick([0xe9c46a, 0xf4ead0, 0xc9332c, 0xe9c46a])));
      break;
    case 'garments':
      each(0.34, (x, free, i) => shirt(pen, x, y - 0.03 - (i % 2) * 0.1, z + (i % 2) * 0.06, Math.min(0.5, free * 0.7), rng.pick([...CLOTH, 0xa9c4cf, 0xf0ead8, 0x2c456a]), rng.range(-0.7, 0.7)));
      break;
    case 'lanterns':
      each(0.5, (x, free, i) => {
        const r = 0.15;
        const top = y - Math.min(0.12, free * 0.2);
        const [a, b] = [APPLIQUE[(i * 2 + rng.int(0, 2)) % 6], APPLIQUE[(i * 2 + 3) % 6]];
        const sides = detail === 0 ? 8 : 6;
        pen.round('fabric', x, z, [r * 0.55, top - 0.34, r, top - 0.27], sides, b, 0.95, { flat: true });
        pen.round('fabric', x, z, [r, top - 0.27, r, top - 0.14], sides, a, 0.95, { flat: true });
        pen.round('fabric', x, z, [r, top - 0.14, r * 0.5, top], sides, rng.pick([0xf6f3e6, 0xf0b81c]), 0.95, { flat: true });
        if (detail < 2) for (const d of [-0.07, 0, 0.07]) pen.face('fabric', [x + d - 0.02, top - 0.34, z + 0.06, x + d, top - 0.44, z + 0.06, x + d + 0.02, top - 0.34, z + 0.06], b, 0.95);
      });
      break;
    case 'bells':
      each(0.3, (x, free, i) => {
        const h = 0.1 + 0.05 * (i % 3);
        const top = y - Math.min(free * 0.4, 0.05 + 0.1 * (i % 2));
        pen.round(BRASS, x, z, [h * 0.62, top - h, h * 0.4, top - h * 0.7, h * 0.3, top - h * 0.2, 0, top], detail === 0 ? 8 : 5, WHITE, 0.98);
        pen.front('rubber', x - 0.004, x + 0.004, top, y, z, WHITE, 0.9);
      });
      break;
    case 'shells':
    case 'pieces':
      each(0.15, (x, free, i) => {
        const long = free * rng.range(0.45, 0.9);
        if (kind === 'shells') string(pen, x, y, z + 0.03 * (i % 2), long, 0.02, rng.pick([0xf6efe2, 0xf0dcc8, 0xe9c8b0, 0xf6f1ea]));
        else for (let q = 0, n = detail < 2 ? 4 : 2; q < n; q++) {
          const at = y - (long * (q + 1)) / n;
          pen.face('plastic', [x - 0.035, at + 0.05, z, x, at, z + 0.01, x + 0.035, at + 0.05, z, x, at + 0.1, z + 0.01], APPLIQUE[(i + q) % 6], 0.95);
        }
      });
      break;
    case 'ribbons':
      each(0.075, (x, free) => pen.front('fabric', x - 0.018, x + 0.018, y - free * rng.range(0.4, 0.9), y, z + rng.range(0, 0.04), rng.pick([0xc92a4a, 0xf0b81c, 0xe07ba8, 0x1f7a46, 0x6f3464, 0x3f78c8, 0xf6f3e6]), 0.95));
      break;
    case 'bananas':
    case 'scales': {
      // At the sides, clear of the customers' heads: bunches as cut from the plant, one ripe and one still green, or scales.
      const [near, far] = rng.chance(0.5) ? [x0 + 0.27, x1 - 0.27] : [x1 - 0.27, x0 + 0.27];
      const top = y - rng.range(0.1, 0.2);
      const long = Math.min(0.7, (top - low) * 0.62);
      if (kind === 'bananas') bunch(pen, near, top, z - 0.15, long, false, rng, detail);
      else if (detail === 0) scales(pen, near, y, low + 0.5, z - 0.13, rng);
      if (w > (kind === 'scales' ? 2.4 : 1.6)) bunch(pen, far, top, z - 0.15, long * 0.78, kind === 'scales' || rng.chance(0.6), rng, detail);
      break;
    }
    case 'bags':
    case 'buckets':
      each(0.42, (x, free, i) => {
        const c = rng.pick(kind === 'bags' ? [0x2c456a, 0xc24a3e, 0x3a3a3a, 0x6f3464, 0x5b8f63, 0xe07ba8] : [0xc24a3e, 0x2f6fb0, 0x3f8a45, 0xe0b23c, 0xe9e9e4]);
        const h = Math.min(0.36, free * 0.6);
        const top = y - 0.08;
        if (kind === 'bags') {
          pen.box('fabric', x - 0.14, x + 0.14, top - h, top, z - 0.07, z + 0.07, c, F | L | R | T | D, 0.92);
          pen.box('fabric', x - 0.1, x + 0.1, top - h + 0.03, top - h * 0.5, z + 0.07, z + 0.1, shade(c, 0.8), F | L | R | T, 0.95);
        } else for (let q = 0; q < Math.min(3, Math.floor(free / 0.24)); q++) pen.round('plastic', x, z, [0.1, top - 0.24 - q * 0.17, 0.145, top - q * 0.17], detail === 0 ? 8 : 6, q % 2 ? shade(c, 0.85) : c, 0.92);
      });
      break;
    case 'sandals':
      each(0.2, (x, free) => {
        for (let q = 0, n = Math.max(1, Math.floor(free / 0.3)); q < Math.min(n, 4); q++) {
          const c = rng.pick([0x2a2422, 0x5a3420, 0x2f6fb0, 0xc24a3e, 0x3f8a45, 0xe6dcc2]);
          const at = y - 0.28 * (q + 1);
          for (const d of [-0.05, 0.05]) pen.face('plastic', [x + d - 0.036, at + 0.03, z, x + d + 0.036, at + 0.03, z, x + d + 0.044, at + 0.2, z, x + d, at + 0.25, z, x + d - 0.044, at + 0.2, z], c, 0.95);
        }
      });
      break;
    case 'carriers':
      // Bundles of thin bags to carry things home in.
      each(0.24, (x, free, i) => {
        const [c, h, half] = [rng.pick([0xe9e6dc, 0x9fb8c9, 0xd9a0b0, 0xe9e6dc, 0xb9c9a8]), Math.min(0.42, free * 0.7) * rng.range(0.7, 1), rng.range(0.07, 0.1)];
        pen.face('fabric', [x - half, y - h, z, x + half, y - h * rng.range(0.92, 1), z + 0.02, x + half * 0.5, y - 0.04, z + 0.04, x - half * 0.5, y - 0.02, z + 0.04], c, [0.95, 0.95, 0.8, 0.8]);
      });
      break;
    case 'posters':
      each(0.62, (x, free, i, pitch) => {
        const h = Math.min(0.34, free * 0.5);
        const c = rng.pick([0xc92a2a, 0x1f63a8, 0xe0a01c, 0x6f2f8a, 0x1c8a6a]);
        pen.front('plastic', x - pitch * 0.45, x + pitch * 0.45, y - h, y, z, c, 0.95);
        pen.front('plastic', x - pitch * 0.38, x - pitch * 0.1, y - h * 0.82, y - h * 0.16, z + 0.004, 0x26272b, 0.95);
        pen.front('plastic', x - pitch * 0.02, x + pitch * 0.38, y - h * 0.5, y - h * 0.2, z + 0.004, 0xf6f4ec, 0.95);
        pen.front('plastic', x - pitch * 0.02, x + pitch * 0.26, y - h * 0.8, y - h * 0.62, z + 0.004, 0xf4d23c, 0.95);
      });
      break;
    case 'tyres':
      for (const [x, r] of [[x0 + 0.3, 0.3], [x1 - 0.3, 0.3], [x0 + 0.32, 0.24]].slice(0, detail < 2 ? 3 : 2)) tyre(pen, x, y - (r === 0.24 ? 1.15 : 0.62), z, r, r === 0.24 ? 0.045 : 0.07, Math.max(1, detail));
      break;
    default:
      // Strips of small packets.
      each(kind === 'snacks' ? 0.21 : 0.13, (x, free) => {
        const c = rng.pick(BRIGHT);
        const [hw, h] = kind === 'snacks' ? [0.075, 0.19] : [0.042, 0.115];
        const n = Math.max(1, Math.min(detail === 0 ? 6 : 2, Math.floor((free * rng.range(0.5, 0.95)) / h)));
        if (detail > 0) pen.front('plastic', x - hw, x + hw, y - n * h * 2, y, z, c, 0.92);
        else if (!pen.trim) for (let q = 0; q < n; q++) pen.front('plastic', x - hw, x + hw, y - (q + 0.94) * h, y - q * h, z + 0.004 * (q % 2), kind === 'snacks' ? rng.pick(BRIGHT) : q % 2 ? c : shade(c, 0.78), 0.92);
        else for (let q = 0; q < n; q++) {
          // Full packets: each one leans and turns a little on its strip, so that every one catches the light in its own way.
          const [lo, hi] = [y - (q + 0.94) * h, y - q * h];
          const [lean, turn] = [0.14 * h * (q % 2 ? 1 : 0.4), hw * 0.2 * Math.sin(x * 41 + q * 0.9)];
          pen.face('plastic', [x - hw, lo, z + lean - turn, x + hw, lo, z + lean + turn, x + hw * 0.94, hi, z + turn, x - hw * 0.94, hi, z - turn], kind === 'snacks' ? rng.pick(BRIGHT) : q % 2 ? c : shade(c, 0.78), [0.86, 0.86, 0.94, 0.94]);
        }
      });
  }
}

// --- from afar -------------------------------------------------------------------------------------------------------

const PALE = [0xf6efe2, 0xe9c8b0, 0xf0dcc8, 0xd9b79a];
const METAL = [0xc9a24a, 0xa07a34, 0xd8b866, 0xb9bcbc];
/** What the displays come to at a distance where single things run together: a few colours each. */
const GLANCE = {
  back: {
    cloth: CLOTH, trays: [0xf3ead2, 0xe9c46a, 0xd98a2b], cartons: [0xf0e6cf, 0xc24a3e, 0xe3c77a, 0xd07f45], stock: [0xf0e6cf, 0xc24a3e, 0xe3c77a, 0xd07f45], jars: [0xd9a254, 0xc24a3e, 0xe9c46a, 0x8a4a24], bottles: [0xe07b1e, 0x3f8a45, 0x5a3324, 0xe9c531],
    boxes: [0xf0f2f0, 0xdfeaf0, 0xe6f0e2, 0xcfe0ee], shoes: [0x5a3420, 0x3a3230, 0xc24a3e, 0x8a5a34], covers: [0xc9cbca, 0x6f7074, 0xa9808a], puja: [0xb23a34, 0xdca83c, 0xc92a2a, 0xd07f45], ropes: MARIGOLD,
    crafts: [0xc92a2a, 0xf0b81c, 0x1f7a46, 0xb5653f, 0xe6dcc2], shells: PALE, brass: METAL, bangles: [0xc92a4a, 0xf0b81c, 0xb23a78, 0x1f7a46, 0xe8651f], views: [0x8fc4e6, 0xe3cf9a, 0x4f8f56, 0xf0b87a], menu: [0x1f4a35, 0x1f4a35, 0xc9cccc],
  },
  counter: {
    sweets: SWEET, khaja: [KHAJA, 0xc98f44, 0xe0b068], case: [0xc92a4a, 0xf0b81c, 0x1f7a46, 0xf6f1e2], phones: [0x3a3c42, 0xc9ccce, 0x2c456a], shells: PALE, pharmacy: [0xf0f2ee, 0xdfeaf0, 0xf2c8c4], tea: [0xb9bcbc, 0xd9a254, 0xb8622a],
    offerings: [0xf08a1a, 0xc92a2a, 0xf4bf22, 0x9a6a42], petals: [0xf08a1a, 0xf4bf22, 0xc9234a, 0xf6f3e6], cloth: CLOTH, crafts: [0xb5653f, 0xc92a2a, 0x1f7a46, 0xc9a070], brass: METAL, fruit: FRUIT, vegetables: GREENS,
    juice: FRUIT, sewing: [0x2a2a2c, 0x9e2c3c, 0x31547f], shoes: [0x5a3420, 0x2a2422, 0xb23a34, 0xe6dcc2], desk: [0x8a7258, 0xf6f4ec, 0x26272b], kitchen: [0xc9cccc, 0xc9b48a, 0xb9bcbc],
  },
  hang: {
    garlands: MARIGOLD, toran: [0xf08a1a, 0xf4bf22], sarees: CLOTH, garments: CLOTH, lanterns: APPLIQUE, bells: METAL, shells: PALE, pieces: APPLIQUE, ribbons: [0xc92a4a, 0xf0b81c, 0xe07ba8, 0x3f78c8], bananas: [0xe8c531, 0x8fae3f],
    scales: [0x6f9a45, 0x9fb060], bags: [0x2c456a, 0xc24a3e, 0x6f3464], buckets: [0xc24a3e, 0x2f6fb0, 0x3f8a45], sandals: [0x5a3420, 0x2f6fb0, 0xc24a3e], posters: [0xc92a2a, 0x1f63a8, 0xe0a01c], tyres: [0x35332f],
  },
};
/** How far things hang down from the lintel, in metres. */
const LONG = { toran: 0.2, lanterns: 0.45, bells: 0.3, bananas: 0.5, posters: 0.32, buckets: 0.55, bags: 0.45 };

/**
 * A shop as seen from the other end of the street: a dark room, blocks of colour on its shelves, on the counter and below
 * the lintel. Drawn flat in front of the wall, from depth z on, where the sun reaches it as it does not reach a room: so what
 * is inside is dark by its paint.
 * @param {{trade: string, awning?: object | null, blind?: {h: number, c: number} | null}} shop
 * @param {number} y1 lower edge of the curtain or of the lintel
 */
export function drawGlance(pen, shop, x0, x1, y0, y1, z, rng, plain) {
  const { show } = TRADES[shop.trade];
  /** Below an awning less light comes in from the front as well. */
  const dim = shop.awning ? 0.78 : 0.88;
  const w = x1 - x0;
  const pick = (table, kind) => table[kind] ?? BRIGHT;
  const [shelf, table] = [pick(GLANCE.back, show.back), pick(GLANCE.counter, show.counter)];
  const bench = y0 + 0.8;
  pen.front('wood_painted', x0, x1, y0, bench, z, shade(0x7d6248, 0.72 * dim), 0.6, 0.8);
  pen.front('plaster', x0, x1, bench, y1, z, shade(0x322f2a, dim), 0.55, 0.4, 0x1e1c1a);
  if (y1 - bench < 0.5) return;
  const blocks = (colours, n, a, b, step, dark, ao) => {
    let i = rng.int(0, colours.length - 1);
    for (let q = 0; q < n; q++, i++) pen.front('plastic', x0 + (w * (q + 0.06)) / n, x0 + (w * (q + 0.94)) / n, a, b - step * (q % 2), z + 0.03, shade(colours[i % colours.length], dark), ao);
  };
  const n = plain ? 1 : Math.max(2, Math.min(4, Math.round(w / 0.7)));
  blocks(table, n, bench, bench + 0.26, 0.06, 0.62 * dim, 0.85);
  const top = y1 - (show.hang ? 0.5 : 0.3);
  if (top - bench > 0.7) blocks(shelf, n + (plain ? 0 : 1), bench + 0.4, top, 0.12, 0.34 * dim, 0.6);
  if (plain) return;
  if (shop.blind) pen.front('plaster', x0, x1, y1 - shop.blind.h, y1, z + 0.045, shop.blind.c, 0.8);
  if (!show.hang) return;
  const colours = pick(GLANCE.hang, show.hang);
  const long = LONG[show.hang] ?? 0.85;
  const wide = long < 0.4;
  for (let i = 0, count = wide ? 1 : n; i < count; i++) {
    const [a, b] = wide ? [x0, x1] : [x0 + (w * (i + 0.12)) / n, x0 + (w * (i + 0.62)) / n];
    // Shorter in the middle, where customers stand.
    const free = wide ? 1 : Math.abs((i + 0.5) / n - 0.5) > 0.25 ? 1 : 0.6;
    pen.front('plastic', a, b, y1 - Math.min(long * free, (y1 - bench) * 0.8), y1, z + 0.06, shade(colours[(i + rng.int(0, 1)) % colours.length], 0.66 * dim), 0.8);
  }
}

// --- on the platform -------------------------------------------------------------------------------------------------

/** One thing on the platform; it stays inside its box of shops.js, which people cannot walk through. */
export function drawProp(pen, q, rng, detail, signs, stockPilot=false) {
  const { x0, x1, z0, z1, y, h, kind } = q;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  switch (kind) {
    case 'sacks': {
      const n = w > 0.75 ? 2 : 1;
      const r = Math.min(w / n, d) / 2 - 0.01;
      const fills = q.trade === 'vegetables' ? SACKED : GRAIN;
      const from = rng.int(0, fills.length - 1);
      for (let i = 0; i < n; i++) {
        const x = x0 + (w * (i + 0.5)) / n;
        const top = y + h * (i ? 0.72 : 0.84);
        // The rim is rolled down round what is in it.
        pen.round('fabric', x, cz, [r * 0.86, y, r, y + 0.13, r * 0.88, top - 0.08, r, top - 0.03, r * 0.88, top], detail === 0 ? 8 : 6, rng.pick([0xc9ad7a, 0xd9c9a0, 0xb59a68]), 0.92, { aoLow: 0.6 });
        filled(pen, place(x, top - 0.015, cz), oval(r * 0.9, r * 0.9, detail === 0 ? 8 : 6), fills[(from + i) % fills.length], rng, detail);
      }
      break;
    }
    case 'crates': {
      const half = h / 2;
      const c = rng.pick([0xc24a3e, 0x2f6fb0, 0xe0b23c, 0x3f8a45]);
      crate(pen, x0 + 0.02, x1 - 0.02, y, half - 0.01, z0, z1, c, null, detail, rng);
      crate(pen, x0, x1 - 0.05, y + half - 0.01, half - 0.03, z0 + 0.02, z1 - 0.01, rng.chance(0.5) ? c : shade(c, 0.8), rng.pick(q.trade === 'general' ? SACKED : LOOSE), detail, rng);
      break;
    }
    case 'cooler': {
      const c = rng.pick([0xf0f0ea, 0xc24a3e, 0x23508e]);
      pen.box('metal_painted', x0, x1, y + 0.06, y + h, z0, z1, 0xe9e9e4, F | L | R | T, 0.95);
      pen.front('metal_painted', x0, x1, y + h - 0.22, y + h, z1 + 0.004, c, 0.98);
      pen.front('interior_dark', x0 + 0.05, x1 - 0.05, y + 0.3, y + h - 0.25, z1 + 0.003, WHITE, 0.9);
      for (let r = 0; r < 4; r++) row(pen, 'plastic', x0 + 0.07, x1 - 0.07, y + 0.33 + r * 0.29, 0.21, z1 + 0.006, 0.075 * wider(detail), [0xe07b1e, 0x3a2018, 0x3f8a45, 0xd9e2e6, 0xc24a3e], rng, 0.75, 0.05);
      pen.box(STEEL, x1 - 0.09, x1 - 0.065, y + 0.7, y + 1.1, z1 + 0.004, z1 + 0.035, WHITE, F | L | R, 0.95);
      break;
    }
    case 'stove': {
      const top = y + h * 0.8;
      pen.box(STEEL, x0, x1, y, top, z0, z1, 0xb9bcbc, F | L | R | T, 0.88);
      pen.front('interior_dark', x0 + w * 0.3, x1 - w * 0.3, y + 0.14, y + 0.4, z1 + 0.003, WHITE, 0.9);
      const r = Math.min(w, d) / 2 - 0.02;
      pen.round('metal_painted', cx, cz, [r * 0.55, top, r, top + 0.13, r * 0.96, top + 0.14, r * 0.7, top + 0.08, 0, top + 0.07], detail === 0 ? 10 : 6, 0x3a3634, 0.95, { aoLow: 0.7 });
      heap(pen, cx + r * 0.2, top + 0.07, cz, r * 0.5, 0.06, rng.pick([0xd98a2b, 0xe9c46a, 0xb8622a]), detail);
      break;
    }
    case 'piles': {
      pen.box('wood', x0, x1, y, y + 0.34, z0, z1, WHITE, F | L | R | T, 0.85);
      khajaPile(pen, x0 + 0.04, x1 - 0.04, y + 0.345, z0 + 0.04, z1 - 0.03, rng.range(0.22, 0.3), L | R, rng, detail);
      break;
    }
    case 'baskets':
    case 'flowers': {
      const n = Math.max(1, Math.round(w / 0.42));
      const lift = kind === 'flowers' ? 0.14 : 0;
      if (lift) pen.box('wood', x0, x1, y, y + lift, z0, z1, WHITE, F | L | R | T, 0.85);
      for (let i = 0; i < n; i++) {
        const x = x0 + (w * (i + 0.5)) / n;
        const r = Math.min((w / n) * 0.48, d * 0.48);
        pen.round('wood', x, cz, [r * 0.72, y + lift, r, y + lift + 0.13], detail === 0 ? 9 : 6, 0xffe4b8, 0.9, { aoLow: 0.65 });
        heap(pen, x, y + lift + 0.11, cz, r * 0.94, 0.13, kind === 'flowers' || q.trade === 'puja' ? MARIGOLD[(i + (q.seed & 3)) % 4] : q.trade === 'shells' ? rng.pick([0xf6efe2, 0xe9c8b0]) : rng.pick([...APPLIQUE, 0xd9a254]), detail);
      }
      break;
    }
    case 'bench': {
      pen.box('wood', x0, x1, y + h - 0.05, y + h, z0, z1, WHITE, F | L | R | T | D, 0.95);
      for (const x of [x0 + 0.08, x1 - 0.14]) pen.box('wood', x, x + 0.06, y, y + h - 0.05, z0 + 0.03, z1 - 0.03, WHITE, F | L | R, 0.8);
      if (detail < 2) pen.box('wood', x0 + 0.14, x1 - 0.14, y + 0.12, y + 0.17, cz - 0.02, cz + 0.02, WHITE, F | T, 0.8);
      break;
    }
    case 'stools': {
      const n = Math.max(1, Math.round(w / 0.42));
      const c = rng.pick([0xc24a3e, 0x2f6fb0, 0x3f8a45, 0xe9e9e4]);
      for (let i = 0; i < n; i++) {
        const x = x0 + (w * (i + 0.5)) / n;
        const r = Math.min(0.17, w / n / 2);
        pen.round('plastic', x, cz, [r, y, r * 0.8, y + h - 0.02, r * 0.8, y + h, 0, y + h], 4, c, 0.92, { flat: true, turn: Math.PI / 4, aoLow: 0.6 });
        if (detail < 2) pen.front('interior_dark', x - r * 0.36, x + r * 0.36, y, y + h * 0.62, cz + r * 0.7, WHITE, 0.8);
      }
      break;
    }
    case 'rolls': {
      const n = Math.max(3, Math.round(w / 0.13));
      for (let i = 0; i < n; i++) {
        const x = x0 + 0.06 + ((w - 0.12) * i) / (n - 1);
        const z = z0 + 0.09 + (i % 2) * (d - 0.2);
        pen.rod('fabric', x, y, z, x + rng.range(-0.02, 0.02), y + h * rng.range(0.78, 1), z - 0.02, 0.055, detail === 0 ? 7 : 5, rng.pick(CLOTH), 0.92, 0.055, 1);
      }
      break;
    }
    case 'umbrella': {
      // Rolled umbrellas in a pot, points up.
      pot(pen, 'plastic', cx, y, cz, Math.min(w, d) * 0.42, 0xb5653f, detail);
      for (let i = 0; i < 3; i++) {
        const [dx, dz] = [[-0.07, 0.02], [0.07, 0.03], [0, -0.06]][i];
        pen.round('fabric', cx + dx, cz + dz, [0.03, y + 0.2, 0.06, y + 0.42, 0.02, y + h * 0.92, 0, y + h], detail === 0 ? 6 : 4, APPLIQUE[(i * 2 + (q.seed % 3)) % 6], 0.95, { flat: true });
      }
      break;
    }
    case 'pots': {
      const n = Math.max(2, Math.round(w / 0.3));
      for (let i = 0; i < n; i++) {
        const r = Math.min((w / n) * 0.49, d * 0.42) * rng.range(0.8, 1);
        pot(pen, q.trade === 'brass' ? BRASS : 'plastic', x0 + (w * (i + 0.5)) / n, y, cz + (i % 2 ? 0.05 : -0.04), r, q.trade === 'brass' ? WHITE : rng.pick([0xb5653f, 0xa2573a, 0xc92a2a, 0x23408e]), detail, 0.98);
      }
      break;
    }
    case 'rack': {
      for (const x of [x0, x1 - 0.03]) pen.box('metal_painted', x, x + 0.03, y, y + h, z0, z0 + 0.03, 0x6d7276, F | L | R, 0.9);
      for (let r = 0; r < 3; r++) {
        const at = y + 0.14 + (r * (h - 0.2)) / 3;
        const front = z1 - r * d * 0.2;
        pen.box('metal_painted', x0, x1, at - 0.02, at, z0, front, 0x8f9699, F | T, 0.88);
        const colours = q.trade === 'garments' ? CLOTH : q.trade === 'bangles' ? [0xc92a4a, 0xf0b81c, 0x1f7a46, 0xb23a78, 0xe07ba8] : BRIGHT;
        // Exact existing modeled right bookstore rack, source stock replaces only its painted rows.
        // Keep RNG calls identical so awnings and all following geometry cannot change.
        const exact = stockPilot && q.seed===6308001 && q.trade==='stationery' &&
          Math.abs(pen.f.ox-715.2500345031132)<1e-8 && Math.abs(pen.f.oz-612.3754501739828)<1e-8 &&
          Math.abs(q.x0-6.758299492693828)<1e-8 && Math.abs(q.z0-.48)<1e-8;
        row(exact ? {front:()=>{}} : pen, q.trade === 'garments' ? 'fabric' : 'plastic', x0 + 0.03, x1 - 0.03, at, (h - 0.2) / 3 - 0.08, front - 0.05, (q.trade === 'garments' ? 0.24 : 0.12) * wider(detail), colours, rng, 0.92, 0.3);
      }
      break;
    }
    case 'fruit':
    case 'vegetables':
      outside(pen, kind, q, rng, detail);
      break;
    case 'tins': {
      const n = Math.max(2, Math.round(w / 0.24));
      for (let r = 0; r < 3 && n - r > 0; r++) for (let i = 0; i < n - r; i++) {
        const x = x0 + (w * (i + 0.5 + r / 2)) / n;
        const rad = Math.min((w / n) * 0.48, d * 0.45);
        const c = rng.pick([0xf0f0ea, 0xf0f0ea, 0xdca83c, 0x3f78a8, 0xc24a3e]);
        pen.round('metal_painted', x, cz, [rad, y + r * 0.2, rad, y + r * 0.2 + 0.195, 0, y + r * 0.2 + 0.195], detail === 0 ? 8 : 5, c, 0.92);
      }
      break;
    }
    case 'pipes':
      for (let i = 0; i < 6; i++) {
        const x = x0 + 0.05 + ((w - 0.1) * i) / 5;
        pen.rod('plastic', x, y, z1 - 0.1 - (i % 2) * 0.05, x + rng.range(-0.03, 0.03), y + h * rng.range(0.85, 1), z0 + 0.03, 0.022, detail === 0 ? 5 : 3, rng.pick([0xe9e9e4, 0x9aa0a4, 0x2f6fb0, 0xe0b23c]), 0.92, 0.022, 1);
      }
      break;
    case 'shoes': {
      pen.face('wood', [x0, y + 0.12, z1, x1, y + 0.12, z1, x1, y + h, z0 + 0.04, x0, y + h, z0 + 0.04], WHITE, 0.9);
      pen.left('wood', x0, z0, z0 + 0.05, y, y + h, WHITE, 0.8);
      pen.right('wood', x1, z0, z0 + 0.05, y, y + h, WHITE, 0.8);
      const n = Math.max(2, Math.round(w / 0.26));
      for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) {
        const c = rng.pick([0x2a2422, 0x5a3420, 0x8a5a34, 0xb23a34, 0xe6dcc2, 0x2c456a]);
        const at = (f) => [y + 0.12 + (h - 0.12) * f + 0.015, z1 - (z1 - z0 - 0.04) * f + 0.02];
        const [ya, za] = at((r + 0.2) / 4);
        const [yb, zb] = at((r + 0.9) / 4);
        const a = x0 + (w * (i + 0.1)) / n;
        for (const e of [0, 0.105]) pen.face('plastic', [a + e, ya, za, a + e + 0.085, ya, za, a + e + 0.072, yb, zb, a + e + 0.013, yb, zb], c, 0.98);
      }
      break;
    }
    case 'board': {
      // Two boards leaning against each other.
      const spec = TRADES[q.trade];
      const c = signs?.({ trade: q.trade, band: q.seed, width: w - 0.1, height: h * 0.4 })?.board ?? spec.board;
      const lean = d * 0.42;
      const m = 'metal_painted';
      const f = pen.f;
      pen.face(m, [x0, y + 0.03, z1, x1, y + 0.03, z1, x1, y + h, z1 - lean, x0, y + h, z1 - lean], c, 0.98);
      pen.face(m, [x1, y + 0.03, z0, x0, y + 0.03, z0, x0, y + h, z0 + lean, x1, y + h, z0 + lean], shade(c, 0.9), 0.9);
      pen.face('interior_dark', [x0, y + 0.03, z0, x0, y + 0.03, z1, x0, y + h, z1 - lean, x0, y + h, z0 + lean], WHITE, 0.8);
      pen.face('interior_dark', [x1, y + 0.03, z1, x1, y + 0.03, z0, x1, y + h, z0 + lean, x1, y + h, z1 - lean], WHITE, 0.8);
      // A picture, and prices that one cannot read.
      const paper = mix(c, 0xf2ecdc, 0.75);
      pen.front('plastic', x0 + 0.08, x1 - 0.08, y + h * 0.5, y + h * 0.82, z1 - lean * 0.4 + 0.012, paper, 0.95);
      if (detail < 2) for (let i = 0; i < 3; i++) pen.front('plastic', x0 + 0.08, x1 - 0.08 - 0.1 * (i % 2), y + h * (0.16 + 0.09 * i), y + h * (0.19 + 0.09 * i), z1 - 0.01, paper, 0.95);
      pen.frame(f);
      break;
    }
    case 'chairs': {
      const n = w > 0.8 ? 2 : 1;
      const c = rng.pick([0xc24a3e, 0xf0f0ea, 0x2f6fb0, 0x7a4a2c]);
      for (let i = 0; i < n; i++) {
        const a = x0 + (w * (i + 0.08)) / n;
        const b = x0 + (w * (i + 0.92)) / n;
        const m = 'plastic';
        pen.box(m, a, b, y + 0.4, y + 0.44, z0 + 0.06, z1, c, F | L | R | T | D, 0.95);
        pen.box(m, a, b, y + 0.44, y + h + 0.38, z0 + 0.02, z0 + 0.06, c, F | L | R | T | B, 0.95);
        for (const [x, z] of [[a, z1 - 0.04], [b - 0.04, z1 - 0.04], [a, z0 + 0.04], [b - 0.04, z0 + 0.04]]) pen.box(m, x, x + 0.04, y, y + 0.4, z, z + 0.04, c, F | L | R, 0.8);
      }
      break;
    }
    case 'tyres':
      tyre(pen, cx - 0.02, y, z1 - 0.12, Math.min(0.33, w / 2), 0.09, detail, 0.12);
      tyre(pen, cx + 0.03, y, z1 - 0.27, Math.min(0.3, w / 2 - 0.03), 0.08, Math.max(1, detail), 0.12);
      break;
    case 'scale': {
      pen.box('metal_painted', x0, x1, y, y + 0.09, z0, z1, 0xc24a3e, F | L | R | T, 0.92);
      pen.box('metal_painted', cx - 0.04, cx + 0.04, y + 0.09, y + h - 0.2, z0 + 0.02, z0 + 0.09, 0xe9e9e4, F | L | R, 0.95);
      const p = [];
      for (let i = 0; i < 10; i++) p.push(cx + Math.cos((Math.PI * i) / 5) * 0.15, y + h - 0.15 + Math.sin((Math.PI * i) / 5) * 0.15, z0 + 0.12);
      pen.face('metal_painted', p, 0xf6f6f2, 0.98);
      pen.box('metal_painted', cx - 0.15, cx + 0.15, y + h - 0.3, y + h, z0 + 0.03, z0 + 0.1, 0xc24a3e, F | L | R | T | D | B, 0.95);
      break;
    }
    default:
  }
}
