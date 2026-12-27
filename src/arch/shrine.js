// A small wayside shrine as they stand at many corners of the town: a cell on a platform with a tiered or a curved roof,
// a ribbed disc, a pot finial and a flag. A generic type, not a likeness of any real shrine. The gate is closed and shows
// no image.

import { centroid, signedArea } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { triangulate } from '../shared/triangulate.js';
import { F, L, R, T, mix, place, shade, wallFrame } from './pen.js';
import { crossesItself, insetRing } from './plan.js';
import { drawWall, reveal } from './wall.js';

const WHITE = 0xffffff;
const LIME = 'temple_limewash';
const WORLD_FRAME = { ox: 0, oz: 0, ux: 1, uz: 0, nx: 0, nz: 1 };

/**
 * Proportions of a shrine, the same for all levels of detail.
 * @returns {{cell: Array<[number, number]>, base: Array<[number, number]>, tower: boolean, wall: number, spire: number, finial: number, size: number}}
 *   cell: walls; base: foot of the spire; wall, spire, finial: heights above the floor, one on top of the other
 */
export function shrineOf(plan, p) {
  const rng = new Rng(p.seed, 'shrine');
  const back = (ring, d) => {
    const out = insetRing(ring, ring.map(() => d));
    return out && signedArea(out) > 1 && !crossesItself(out) ? out : null;
  };
  // A ledge to walk on around the cell, where the plot has room for it.
  const cell = (plan.short > 2.4 && back(plan.body, Math.min(0.42, plan.short * 0.1))) || plan.body;
  const w = p.main ?? plan.walls[0];
  let base = cell.length === 4 && turnsOneWay(cell) ? cell : null;
  let size = plan.short * 0.8;
  if (!base) {
    // Other outlines carry their spire on a square in the middle.
    const [cx, cz] = centroid(cell);
    const f = { ...w.f, ox: cx, oz: cz };
    for (const k of [0.8, 0.6, 0.45, 0.3]) {
      const r = (plan.short * k) / 2;
      const square = [[r, r], [-r, r], [-r, -r], [r, -r]].map(([x, z]) => place(f, x, z));
      const ring = signedArea(square) > 0 ? square : square.reverse();
      if (inside(ring, cell)) {
        base = ring;
        size = 2 * r;
        break;
      }
    }
    base ??= cell;
  }
  const tower = plan.long < plan.short * 1.35 && rng.chance(0.45);
  let wall = p.first;
  let spire = size * (tower ? 1.3 : 0.62);
  let finial = Math.min(1.1, size * (tower ? 0.42 : 0.36));
  if (p.src.height && p.height !== null) {
    const k = Math.max(0.3, p.height - p.plinth) / (wall + spire + finial);
    wall *= k;
    spire *= k;
    finial *= k;
  }
  return { cell, base, tower, wall, spire, finial, size };
}

function turnsOneWay(ring) {
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const c = ring[(i + 2) % ring.length];
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0;
  });
}

const inside = (points, ring) => points.every(([x, z]) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
});

/** Faces between ring P at height yp and ring Q at yq with as many corners; needs the world frame. Walls, slopes and ledges alike. */
function skirt(pen, m, P, yp, Q, yq, c, lo = 0.9, hi = lo) {
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pen.face(m, [P[j][0], yp, P[j][1], P[i][0], yp, P[i][1], Q[i][0], yq, Q[i][1], Q[j][0], yq, Q[j][1]], c, [lo, lo, hi, hi]);
  }
}

/** Ring shrunk towards its middle; keeps the number of corners, unlike an inset. */
const scaled = (ring, k) => {
  const [cx, cz] = centroid(ring);
  return ring.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]);
};

const cap = (pen, m, ring, y, c, ao) => {
  const { points, indices } = triangulate([ring]);
  pen.worldCap(m, points, indices, y, c, true, ao);
};

export function drawShrine(pen, plan, p, mass, lod) {
  const { cell, base, tower, wall, spire, finial, size } = mass.shrine;
  const { wall: c, trim } = p.palette;
  const floor = mass.y[0];
  const top = floor + wall;
  const n = cell.length;
  pen.frame(WORLD_FRAME);

  // Platform on the mapped outline.
  skirt(pen, 'stone_khondalite', plan.ring, mass.base, plan.ring, floor, WHITE, 0.45, 0.9);
  cap(pen, 'stone_paving', plan.ring, floor, WHITE, 0.9);

  // Cell.
  const main = p.main ? p.main.i : -1;
  for (let i = 0; i < n; i++) {
    const a = cell[i];
    const b = cell[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pen.frame(wallFrame(a, b));
    const doorway = i === main && len > 0.9 && wall > 1.2 ? door(len, wall) : null;
    if (lod > 0) {
      pen.front(LIME, 0, len, floor, top, 0, doorway ? mix(c, 0x4a4038, lod === 2 ? 0.14 : 0) : c, 0.8, 0.92);
      if (doorway && lod === 1) pen.front('interior_dark', doorway.x0, doorway.x1, floor, floor + doorway.h, 0.1, WHITE, 0.8);
      continue;
    }
    const holes = doorway ? [{ x0: doorway.x0, x1: doorway.x1, y0: floor, y1: floor + doorway.h }] : [];
    drawWall(pen, 0, len, [
      { y0: floor, y1: floor + wall * 0.16, m: LIME, lo: mix(trim, 0x6f6250, 0.3), hi: trim, aoLo: 0.7, aoHi: 0.9 },
      { y0: floor + wall * 0.16, y1: floor + wall * 0.86, m: LIME, lo: c, hi: c, aoLo: 0.9, aoHi: 0.95 },
      { y0: floor + wall * 0.86, y1: top, m: LIME, lo: trim, hi: trim, aoLo: 0.95, aoHi: 0.85 },
    ], holes);
    // Vertical bands that carry on in the spire.
    if (!doorway && len > 1.1) pen.box(LIME, len * 0.33, len * 0.67, floor, top, 0, 0.06, shade(c, 0.97), F | L | R, 0.92);
    if (doorway) gate(doorway);
  }
  pen.frame(WORLD_FRAME);
  if (lod === 0) {
    for (const [y0, y1, d] of [[floor, floor + 0.12, 0.07], [floor + 0.16, floor + 0.22, 0.045], [top - wall * 0.14, top - wall * 0.08, 0.05]]) {
      const outer = insetRing(cell, cell.map(() => -d));
      if (!outer) break;
      // The threshold stays free.
      if (y0 < top - wall * 0.2 && main >= 0) continue;
      skirt(pen, LIME, outer, y0, outer, y1, trim, 0.85, 0.95);
      skirt(pen, LIME, outer, y1, cell, y1, trim, 0.9);
      skirt(pen, LIME, cell, y0, outer, y0, trim, 0.5);
    }
  }
  if (base !== cell) cap(pen, LIME, cell, top, c, 0.9);

  // Roof.
  const flat = tower ? 0.42 : 0.3;
  if (lod === 2) {
    const high = scaled(base, flat);
    const mid = tower ? scaled(base, 0.86) : null;
    const y = top + spire * 0.62;
    if (mid) skirt(pen, LIME, base, top, mid, y, c, 0.95);
    skirt(pen, LIME, mid ?? base, mid ? y : top, high, top + spire, c, 0.95);
    pen.round(LIME, ...centroid(base), [size * flat * 0.7, top + spire, 0, top + spire + finial], 4, mix(c, trim, 0.4));
    return;
  }
  if (tower) curved();
  else tiers();

  const [cx, cz] = centroid(base);
  const r = size * (tower ? 0.3 : 0.24);
  const y = top + spire;
  const h = finial;
  const sides = lod === 0 ? 14 : 6;
  pen.round(LIME, cx, cz, [r * 0.62, y, r * 0.62, y + h * 0.1, r, y + h * 0.2, r, y + h * 0.34, r * 0.6, y + h * 0.44], sides, c, 0.95, { flat: true });
  if (lod === 0) {
    pen.round(LIME, cx, cz, [r * 0.7, y + h * 0.44, r * 0.5, y + h * 0.52, r * 0.14, y + h * 0.58], 10, trim, 0.95);
    pen.round('metal_gilt', cx, cz, [r * 0.16, y + h * 0.57, r * 0.3, y + h * 0.68, r * 0.28, y + h * 0.76, r * 0.1, y + h * 0.82, r * 0.14, y + h * 0.86, 0, y + h], 8, WHITE);
  } else pen.round('metal_gilt', cx, cz, [r * 0.5, y + h * 0.44, 0, y + h], 4, WHITE);
  // Flag on a bamboo pole tied to the finial.
  const pole = y + h * 0.4 + Math.min(1.5, size * 0.5);
  const fx = cx + r * 0.7;
  pen.rod('wood', fx, y + h * 0.1, cz, fx, pole, cz, 0.016, 3, WHITE, 0.95);
  pen.face('fabric', [fx, pole - 0.42, cz, fx - 0.62, pole - 0.3, cz + 0.12, fx, pole - 0.03, cz], p.seed % 3 === 0 ? 0xf2b21c : 0xd8362a, 1);

  function door(len, H) {
    const w = Math.min(0.95, len * 0.4);
    return { x0: len / 2 - w / 2, x1: len / 2 + w / 2, h: Math.min(1.8, H * 0.74) };
  }

  /** Closed gate of flat bars in a painted frame, with a string of marigolds above it. */
  function gate({ x0, x1, h }) {
    const y1 = floor + h;
    const d = 0.2;
    reveal(pen, LIME, { x0, x1, y0: floor, y1 }, d, c, 'lrt');
    pen.front('interior_dark', x0, x1, floor, y1, -d, WHITE, 0.8);
    pen.top('stone_paving', x0, x1, -d, 0, floor + 0.002, WHITE, 0.6, 0.85);
    const t = 0.1;
    pen.box(LIME, x0 - t, x0, floor, y1 + t, 0, 0.05, trim, F | L | R, 0.95);
    pen.box(LIME, x1, x1 + t, floor, y1 + t, 0, 0.05, trim, F | L | R, 0.95);
    pen.box(LIME, x0 - t, x1 + t, y1 + t, y1 + t + 0.09, 0, 0.11, shade(trim, 0.92), F | L | R | T, 0.95);
    pen.front(LIME, x0, x1, y1, y1 + t, 0.05, trim, 0.95);
    pen.down(LIME, x0 - t, x1 + t, 0, 0.11, y1 + t, trim, 0.4, 0.6);
    pen.down(LIME, x0, x1, 0, 0.05, y1, trim, 0.5);
    const bars = Math.max(4, Math.round((x1 - x0) / 0.11));
    for (let i = 0; i <= bars; i++) {
      const x = x0 + 0.012 + ((x1 - x0 - 0.024) * i) / bars;
      pen.box('metal_painted', x - 0.008, x + 0.008, floor + 0.03, y1 - 0.02, -0.12, -0.1, p.palette.grille, F | L | R, 0.9);
    }
    for (const y of [0.05, 0.48, 0.94]) pen.box('metal_painted', x0, x1, floor + h * y, floor + h * y + 0.03, -0.12, -0.09, p.palette.grille, F | T, 0.9);
    const beads = 9;
    for (let i = 0; i < beads; i++) {
      const at = (k) => [x0 - 0.04 + ((x1 - x0 + 0.08) * k) / beads, y1 + 0.03 - 0.16 * (1 - ((2 * k) / beads - 1) ** 2)];
      const [a, b] = [at(i), at(i + 1)];
      pen.face('goods', [a[0], a[1] - 0.045, 0.07, b[0], b[1] - 0.045, 0.07, b[0], b[1] + 0.03, 0.06, a[0], a[1] + 0.03, 0.06], i % 2 ? 0xf28a1c : 0xf6c02a, 0.95);
    }
  }

  /** Receding slabs with sloping tops. */
  function tiers() {
    const count = lod === 0 ? Math.max(3, Math.min(6, Math.round(spire / 0.28))) : 3;
    const pitch = spire / count;
    let below = base;
    for (let i = 0; i < count; i++) {
      const at = (t) => 1.08 + (flat - 1.08) * t;
      const outer = scaled(base, at(i / count));
      const y0 = top + pitch * i;
      const tint = i % 2 ? mix(c, trim, 0.55) : c;
      skirt(pen, LIME, below, y0, outer, y0, tint, 0.45);
      skirt(pen, LIME, outer, y0, outer, y0 + pitch * 0.38, i % 2 ? c : trim, 0.95);
      const next = scaled(base, at((i + 1) / count) - 0.05);
      skirt(pen, LIME, outer, y0 + pitch * 0.38, next, y0 + pitch, tint, 0.95);
      below = next;
    }
    cap(pen, LIME, below, top + spire, c, 0.9);
  }

  /** Curved tower: nearly upright below, bending inwards towards the top, with a raised band on every side. */
  function curved() {
    const count = lod === 0 ? 7 : 4;
    const width = (t) => 1 - (1 - flat) * (0.3 * t + 0.7 * t ** 3.2);
    for (let i = 0; i < count; i++) {
      const [t0, t1] = [i / count, (i + 1) / count];
      const [P, Q] = [scaled(base, width(t0)), scaled(base, width(t1))];
      const [y0, y1] = [top + spire * t0, top + spire * t1];
      skirt(pen, LIME, P, y0, Q, y1, c, 0.95);
      if (lod > 0) continue;
      P.forEach((a, k) => {
        const j = (k + 1) % P.length;
        const f = wallFrame(P[k], P[j]);
        pen.frame(f);
        const local = ([x, z]) => [(x - f.ox) * f.ux + (z - f.oz) * f.uz, (x - f.ox) * f.nx + (z - f.oz) * f.nz];
        const [l0, r0, r1, l1] = [local(P[j]), local(a), local(Q[k]), local(Q[j])];
        const at = (p0, q0, t) => p0[0] + (q0[0] - p0[0]) * t;
        const d = 0.07;
        const [a0, b0, a1, b1] = [at(l0, r0, 0.32), at(l0, r0, 0.68), at(l1, r1, 0.32), at(l1, r1, 0.68)];
        pen.face(LIME, [a0, y0, d, b0, y0, d, b1, y1, l1[1] + d, a1, y1, l1[1] + d], i % 2 ? c : mix(c, trim, 0.4), 0.95);
        pen.face(LIME, [a0, y0, 0, a0, y0, d, a1, y1, l1[1] + d, a1, y1, l1[1]], c, 0.85);
        pen.face(LIME, [b0, y0, d, b0, y0, 0, b1, y1, l1[1], b1, y1, l1[1] + d], c, 0.85);
        // A thin line at every storey of the tower.
        pen.box(LIME, l0[0], r0[0], y0, y0 + 0.035, 0, 0.03, trim, F | T | L | R, 0.92);
      });
      pen.frame(WORLD_FRAME);
    }
    cap(pen, LIME, scaled(base, flat), top + spire, c, 0.9);
  }
}
