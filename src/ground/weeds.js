// What grows on open soil: patches of low, trodden grass, lone tufts, and rows of weeds at the foot of walls. All of it stands
// in tufts of cut-out blades (material `frond`), so nothing has an outline that could be seen, and all of it is MODELLED.
// Only level 0: from 90 m away a tuft is two pixels high.

import { shape } from './edges.js';
import { drift, hash, TAG } from './partition.js';
import { clearance, insideLoop, regionBox } from './regions.js';

const CELL = 8; // m: at most one patch in each
const GAP = 0.44; // m between weeds at a wall
const LONE = 5; // places for lone tufts along each side of a cell of the caller's grid
const TALL = 0.15; // m
const SPARE = 0.16; // share of the places for lone tufts that have one only where a tile has triangles left...
const MEAGRE = 0.34; // ...and of the cells for patches
const ROOT = 0.004; // m that a tuft starts below the ground
const TWIG = 1; // m of u: where the twig with the needles runs in the `frond` texture, see CARDS in src/materials
const REACH = 0.33; // m of u that its needles reach

/** How much grows at a place, 0..1: some quarters are green, others are walked bare. */
const lushAt = (x, z) => drift(x, z, 41, 133);
/** Colour of a tuft; old grass is straw. */
const blade = (old) => [0.52 + 0.36 * old, 0.6 + 0.16 * old, 0.36 + 0.2 * old];

/**
 * Patches and rows.
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} loops
 * @param {import('./edges.js').Outline[]} outlines of the loops
 * @param {(x: number, z: number) => boolean} [trodden] nothing grows here
 */
export function weeds({ sheets, lift, later }, loops, outlines, trodden = () => false) {
  const patches = [];
  const meagre = []; // dry tufts in the open that a tile has only if there are triangles left
  const box = regionBox(loops);
  if (Math.min(box.maxX - box.minX, box.maxZ - box.minZ) > 1.5) {
    for (let i = Math.floor(box.minX / CELL); i * CELL < box.maxX; i++) {
      for (let j = Math.floor(box.minZ / CELL); j * CELL < box.maxZ; j++) {
        const [x, z] = [(i + 0.1 + 0.8 * hash(i, j, 131)) * CELL, (j + 0.1 + 0.8 * hash(i, j, 132)) * CELL];
        const lush = lushAt(x, z);
        const beyond = hash(i, j, 134) - (lush - 0.1) * 1.3;
        if (beyond > MEAGRE || trodden(x, z)) continue;
        const wide = hash(i, j, 135);
        const r = Math.min(beyond > 0 ? 0.3 + 1.1 * wide ** 2 : 0.35 + 3.6 * wide ** 2 * lush, clearance(loops, x, z));
        if (r < 0.2) continue;
        const count = 3 + Math.round(5 * r + (beyond > 0 ? 0 : 4 * r * r));
        (beyond > 0 ? meagre : patches).push({ x, z, r, i, j, count, dry: beyond > 0 ? 1 : 1 - lush * (0.4 + 0.5 * hash(i, j, 138)) });
      }
    }
  }
  const costOf = (all) => all.reduce((sum, { count }) => sum + 2 * count, 0);
  if (meagre.length > 0) {
    later.push({ turn: 2, cost: costOf(meagre), draw: (share) => meagre.forEach((p) => patch(sheets, lift, p, share, trodden)) });
  }
  const rows = atWalls(outlines);
  if (patches.length + rows.length === 0) return;
  later.push({
    cost: costOf(patches) + 2 * rows.length,
    draw(share) {
      for (const p of patches) patch(sheets, lift, p, share, trodden);
      for (const w of rows) if (w.k < share && !trodden(w.x, w.z)) tuft(sheets, lift, w.x, w.z, w.a, w.length, w.lean, w.spread, w.color, w.k, w.uneven);
    },
  });
}

/** Tufts that stand closest and highest in the middle and lean outwards at the rim. */
function patch(sheets, lift, { x, z, r, i, j, count, dry }, share, trodden) {
  const turn = Math.PI * hash(i, j, 136);
  const [c, s, flat] = [Math.cos(turn), Math.sin(turn), 0.5 + 0.45 * hash(i, j, 137)];
  for (let k = 0; k < count; k++) {
    const q = (salt) => hash(i * 64 + k, j, salt);
    if (q(147) >= share) continue;
    const [a, d] = [Math.PI * 2 * q(149), q(150) ** 0.7];
    const [m, n] = [Math.cos(a) * d * r, Math.sin(a) * d * r * flat];
    const [px, pz] = [x + c * m - s * n, z + s * m + c * n];
    if (trodden(px, pz)) continue;
    const length = 0.08 + (0.14 - 0.07 * d) * q(151) + 0.03 * q(144);
    tuft(sheets, lift, px, pz, a + turn + 1.6 * (q(152) - 0.5), length, 0.35 + 0.35 * d + 0.4 * q(153), length * (1.1 + 0.9 * q(146)), blade(Math.min(1, dry * 0.75 + 0.5 * q(145))), q(148), q(154));
  }
}

/**
 * Lone tufts in the open, the more the less a place is walked on.
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} part the soil inside one cell
 * @param {number} i the cell
 * @param {number} j
 * @param {number} size of the cell in metres
 * @param {(x: number, z: number) => boolean} trodden
 */
export function sprouts({ sheets, lift, later }, part, i, j, size, trodden) {
  const [sure, more] = [[], []];
  for (let k = 0; k < LONE * LONE; k++) {
    const [p, q] = [i * LONE + (k % LONE), j * LONE + Math.floor(k / LONE)];
    const pick = (salt) => hash(p, q, salt);
    const [x, z] = [((p + pick(240)) * size) / LONE, ((q + pick(241)) * size) / LONE];
    const beyond = pick(242) - Math.max(0.12, (lushAt(x, z) - 0.2) * 1.5);
    if (beyond > SPARE || trodden(x, z)) continue;
    if (part.reduce((odd, l) => (insideLoop(x, z, l) ? !odd : odd), false)) (beyond > 0 ? more : sure).push({ x, z, pick, length: 0.09 + 0.25 * pick(244) ** 2.2 });
  }
  const grow = (share, all) => {
    for (const { x, z, pick, length } of all) {
      if (pick(243) >= share) continue;
      // A tall one is three that lean apart.
      const color = blade(0.2 + 0.8 * pick(248));
      for (let k = 0, blades = length > TALL ? 3 : 1; k < blades; k++) {
        const angle = Math.PI * 2 * (pick(245) + (k + 0.3 * pick(251 + k)) / blades);
        const [up, wide] = [length * (1 - 0.15 * k), length * (0.8 + 0.5 * pick(247))];
        tuft(sheets, lift, x, z, angle, up, 0.3 + 0.5 * pick(246), wide, color, (pick(249) + 0.37 * k) % 1, pick(250));
      }
    }
  };
  for (const [turn, all] of [[1, sure], [2, more]]) {
    if (all.length === 0) continue;
    later.push({ turn, cost: all.reduce((sum, { length }) => sum + (length > TALL ? 6 : 2), 0), draw: (share) => grow(share, all) });
  }
}

const REED = { luck: 0.62, least: 0.16, most: 0.55 }; // share of the places; m

/**
 * Rushes and coarse grass along the edge of still water, in clumps, on slopes that lie below the ground around them.
 * @param {Pick<import('./dressing.js').Env, 'sheets' | 'later'>} env
 * @param {Array<{a: number[][], b: number[][], n: number}>} places each on a piece of the slope: its upper and its lower corner
 *   at the end a and at the end b; n: number of the plant there
 */
export function reeds({ sheets, later }, places) {
  const all = places.flatMap(({ a, b, n }) => {
    const pick = (salt) => hash(Math.round(a[0][0] * 20) + n * 7919, Math.round(a[0][2] * 20), salt);
    const thick = shape(a[0][0], a[0][2], 4.3);
    if (pick(300) > REED.luck * 2.2 * thick) return [];
    const [t, s] = [pick(301) ** 0.7 * 1.15, pick(302)]; // the outermost stand in the shallows
    const [x, y, z] = [0, 1, 2].map((k) => (a[0][k] + (a[1][k] - a[0][k]) * t) * (1 - s) + (b[0][k] + (b[1][k] - b[0][k]) * t) * s);
    return [{ x, z, y, pick, length: REED.least + (REED.most - REED.least) * pick(303) ** 1.5 * Math.min(1, 0.4 + thick) }];
  });
  if (all.length === 0) return;
  later.push({
    cost: all.length * 4,
    draw(share) {
      for (const { x, y, z, pick, length } of all) {
        if (pick(304) >= share) continue;
        const color = blade(0.15 + 0.75 * pick(305));
        for (const k of [0, 1]) tuft(sheets, y - sheets.relief.at(x, z), x, z, Math.PI * 2 * pick(306) + k * 2.4, length * (1 - 0.25 * k), 0.15 + 0.35 * pick(307 + k), length * 0.55, color, (pick(309) + 0.4 * k) % 1, pick(310 + k));
      }
    },
  });
}

/**
 * Small ones that have taken root in joints and cracks of what is paved.
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} loops the paved ground
 * @param {number[][]} places [x, z] each
 */
export function sprigs({ sheets, lift, later }, loops, places) {
  const all = places.filter(([x, z]) => loops.reduce((odd, l) => (insideLoop(x, z, l) ? !odd : odd), false));
  if (all.length === 0) return;
  later.push({
    cost: all.length * 4,
    draw(share) {
      for (const [x, z] of all) {
        const pick = (salt) => hash(Math.round(x * 50), Math.round(z * 50), salt);
        if (pick(290) >= share) continue;
        const [a, length, color] = [Math.PI * 2 * pick(291), 0.045 + 0.1 * pick(292) ** 2, blade(0.15 + 0.7 * pick(293))];
        for (const k of [0, 1]) tuft(sheets, lift, x, z, a + k * (2 + pick(294)), length * (1 - 0.3 * k), 0.6 + 0.6 * pick(295 + k), length * 1.1, color, (pick(297) + 0.4 * k) % 1, pick(298));
      }
    },
  });
}

const HEM = 0.32; // m between tufts along a lawn
const NO_HEM = new Set([TAG.JOIN, TAG.BORDER, TAG.WALL, 0]); // where a lawn goes on, and walls, which have weeds of their own

/** Tufts along the edges of a lawn, where the mower does not reach. They hang over the kerb. */
export function fringe({ sheets, lift, later }, outlines) {
  const rows = atWalls(outlines);
  for (const o of outlines) {
    for (let e = 0; e < o.count; e++) {
      if (NO_HEM.has(o.tag(e)) || o.len[e] < 0.3) continue;
      for (let n = 0, all = Math.max(1, Math.round(o.len[e] / HEM)); n < all; n++) {
        const s = ((n + 0.5) * o.len[e]) / all;
        const [wx, wz] = [o.x(e) + o.ux[e] * s, o.z(e) + o.uz[e] * s];
        const [p, q] = [Math.round(wx * 20), Math.round(wz * 20)];
        const pick = (salt) => hash(p, q, salt);
        if (pick(270) > 0.25 + 1.1 * shape(wx, wz, 3.1)) continue;
        const [off, slip] = [0.02 + 0.09 * pick(271), HEM * (pick(272) - 0.5)];
        const length = 0.045 + 0.085 * pick(273) ** 1.6;
        rows.push({
          x: wx - o.uz[e] * off + o.ux[e] * slip, z: wz + o.ux[e] * off + o.uz[e] * slip,
          a: Math.atan2(-o.ux[e], o.uz[e]) + (pick(274) - 0.5) * 2.2, length, lean: 0.4 + 0.7 * pick(275), spread: length * (1 + 0.7 * pick(276)),
          color: [0.56 + 0.26 * pick(277), 0.63 + 0.06 * pick(277), 0.38 + 0.14 * pick(277)], k: pick(278), uneven: pick(279),
        });
      }
    }
  }
  if (rows.length === 0) return;
  later.push({
    cost: rows.length * 2,
    draw(share) {
      for (const w of rows) if (w.k < share) tuft(sheets, lift, w.x, w.z, w.a, w.length, w.lean, w.spread, w.color, w.k, w.uneven);
    },
  });
}

/** Weeds in stretches along walls, where nobody treads and rain water runs down. */
function atWalls(outlines) {
  const out = [];
  for (const o of outlines) {
    for (let e = 0; e < o.count; e++) {
      if (o.tag(e) !== TAG.WALL || o.len[e] < 0.8) continue;
      const count = Math.floor(o.len[e] / GAP);
      for (let n = 0; n < count; n++) {
        const s = (n + 0.5) * GAP;
        const [wx, wz] = [o.x(e) + o.ux[e] * s, o.z(e) + o.uz[e] * s];
        const thick = shape(wx, wz, 5.5) - 0.42;
        const [p, q] = [Math.round(wx * 20), Math.round(wz * 20)];
        const pick = (salt) => hash(p, q, salt);
        if (pick(154) > thick * 3.2) continue;
        const off = 0.05 + 0.16 * pick(155) ** 2;
        const length = 0.09 + 0.2 * pick(157) ** 1.4 * Math.min(1, 0.4 + thick * 2);
        out.push({
          x: wx - o.uz[e] * off + o.ux[e] * 0.2 * (pick(158) - 0.5), z: wz + o.ux[e] * off + o.uz[e] * 0.2 * (pick(158) - 0.5),
          a: Math.atan2(o.ux[e], -o.uz[e]) + (pick(159) - 0.5) * 1.4, length, lean: 0.2 + 0.7 * pick(161), spread: length * (0.8 + 0.5 * pick(162)),
          color: blade(Math.min(1, 0.3 + 0.9 * pick(156))), k: pick(163), uneven: pick(164),
        });
      }
    }
  }
  return out;
}

/**
 * A tuft of blades, `length` tall, that spreads from one point and leans towards the direction `a`: two triangles side by
 * side. The texture lies across its twig, so that the twig is the root and the needles end ragged on top; in both halves they
 * run away from the middle.
 */
function tuft(sheets, lift, x, z, a, length, lean, spread, [r, g, b], place, uneven) {
  const { relief } = sheets;
  const sheet = sheets.sheet('frond');
  sheet.reserve(4, 6);
  const [dx, dz] = [Math.cos(a), Math.sin(a)];
  const [out, high] = [Math.sin(lean), Math.cos(lean)];
  const y = relief.at(x, z) + lift - ROOT;
  const v = place * 2;
  const put = (reach, side, u, w, k) => sheet.vertex(x + dx * out * reach - dz * side, y + high * reach, z + dz * out * reach + dx * side,
    -dx * high * 0.5, out + 0.6, -dz * high * 0.5, TWIG + u, w, r * k, g * k, b * k, k);
  const root = put(0, 0, 0.012, v, 0.55);
  put(length * (0.95 - 0.5 * uneven), spread, REACH, v + 0.45, 1);
  put(length, spread * (uneven - 0.5) * 0.5, REACH, v + 0.06, 1);
  put(length * (0.45 + 0.5 * uneven), -spread, REACH, v + 0.45, 1);
  sheet.triangle(root, root + 1, root + 2);
  sheet.triangle(root, root + 2, root + 3);
}
