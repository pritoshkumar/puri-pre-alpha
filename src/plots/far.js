// What is left of the walls beyond some 240 m, where a wall is a few pixels high and its thickness less than one.
//
// Every closed stretch becomes a ridge of plaster in the mean colour of what it is made of: two faces that meet at the top,
// four triangles for each straight piece, without ends, bottom, coping, posts and gates. Walls along streets come first, then
// the largest of the others until the budget of a tile is used up; the rest hides behind houses anyway.

import { MATERIAL_KEYS } from '../shared/material_keys.js';
import { FAR } from './rules.js';
import { edgesOf, measure } from './strokes.js';

/** @typedef {{line: Array<[number, number]>, h: number, half: number, color: number, front: boolean, area: number, id: string}} FarWall */

/** The tint that gives one material the mean colour of another with its own tint. */
export function matched(color, from, to) {
  let out = 0;
  for (const k of [16, 8, 0]) out |= Math.min(255, Math.round((((color >> k) & 255) * ((from >> k) & 255)) / ((to >> k) & 255))) << k;
  return out;
}

/** A line without the points that lie less than `tolerance` beside the straight way between the others. */
export function simplify(line, tolerance) {
  const keep = new Set([0, line.length - 1]);
  const divide = (i, j) => {
    const [a, b] = [line[i], line[j]];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dz);
    let [most, at] = [tolerance, -1];
    for (let k = i + 1; k < j; k++) {
      const [x, z] = [line[k][0] - a[0], line[k][1] - a[1]];
      const d = l < 1e-6 ? Math.hypot(x, z) : Math.abs(x * dz - z * dx) / l;
      if (d > most) [most, at] = [d, k];
    }
    if (at < 0) return;
    keep.add(at);
    divide(i, at);
    divide(at, j);
  };
  divide(0, line.length - 1);
  return line.filter((_, k) => keep.has(k));
}

/**
 * @param {Array<{kind: string, line: Array<[number, number]>, wall: import('./styles.js').WallStyle, front: boolean, id: string}>} stretches
 *   from the layout: gates included, so that a wall runs on where its gate is
 * @returns {FarWall[]}
 */
export function farWalls(stretches) {
  const list = [];
  for (const { kind, line: exact, wall, front, id } of stretches) {
    const sheet = kind === 'sheet';
    const h = sheet ? FAR.sheet : wall.h;
    if (!(sheet || kind === 'wall' || kind === 'gate') || h < FAR.least) continue;
    const line = simplify(exact, FAR.tolerance);
    const length = measure(line)[line.length - 1];
    if (length < FAR.short) continue;
    const from = MATERIAL_KEYS[sheet ? 'metal_sheet' : wall.material].color;
    list.push({ line, h, half: sheet ? 0.05 : wall.half, color: matched(sheet ? 0xb4a89c : wall.color, from, MATERIAL_KEYS[FAR.material].color), front, area: (length * h) / (line.length - 1), id });
  }
  list.sort((a, b) => Number(b.front) - Number(a.front) || b.area - a.area || (a.id < b.id ? -1 : 1));
  let left = FAR.triangles;
  return list.filter((w) => {
    const n = 4 * (w.line.length - 1);
    if (n > left) return false;
    left -= n;
    return true;
  });
}

/** @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {FarWall[]} walls */
export function drawFar(mb, walls, ground) {
  for (const { line, h, half, color } of walls) {
    const { out, in: back } = edgesOf(line, half);
    const at = measure(line);
    const y = line.map(([x, z]) => ground(x, z));
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      const [u0, u1] = [at[i - 1], at[i]];
      for (const [a, b, i0, i1] of [[q, p, i, i - 1], [p, q, i - 1, i]]) {
        // The street lies to (dz, -dx): there the wall is seen from its end to its start.
        const foot = a === q ? out : back;
        const [f, g] = [foot[i0], foot[i1]];
        mb.face(FAR.material, [[f[0], y[i0], f[1]], [g[0], y[i1], g[1]], [b[0], y[i1] + h, b[1]], [a[0], y[i0] + h, a[1]]], {
          color, aos: [0.72, 0.72, 1, 1], uv: a === q ? [[-u1, 0], [-u0, 0], [-u0, h], [-u1, h]] : [[u0, 0], [u1, 0], [u1, h], [u0, h]],
        });
      }
    }
  }
}
