// Sea surface geometry: water near the shore that the GPU sets in motion, tile by tile, and one still sheet from there to the
// horizon.

import { MeshBuilder, WORLD } from './shared.js';
import { SEA } from './params.js';
import { isBeach, isSea } from './ground.js';
import { refine } from './refine.js';

const LOD_SCALE = [1, 2.5, 6];
const SHEET_DROP = 0.05;
const FINE = 2; // m, longest edge in the surf
const COARSER = 0.08; // growth of that per metre further out

/**
 * Near-shore water of one tile at rest. Overlaps the beach where the swash can reach; the sand hides whatever lies below it.
 * The GPU moves it (surf_glsl.js), so the arrays of the part carry what that needs instead of the usual things:
 *   normals  the horizontal direction inland. A water vertex whose normal has no upward share is one that moves.
 *   uvs      [metres offshore of the coastline, metres along it]
 * @returns {import('../shared/mesh_builder.js').MeshPart | null}
 */
export function buildSea(tile, { lod, terrain, surf }) {
  const { frame } = terrain;
  const polygons = tile.surfaces.filter((s) => isSea(s) || isBeach(s)).map((s) => s.rings);
  if (!polygons.length) return null;
  const q = {};
  const target = (x, z, border) => {
    const off = -frame.at(x, z, q).s;
    const fine = off < 40 ? FINE : FINE + (Math.min(off, SEA.nearLimit) - 40) * COARSER;
    return fine * LOD_SCALE[border ? 0 : lod];
  };
  const highest = surf.level + SEA.swashHigh + 0.1;
  const inBand = (p, slack) => {
    const s = (p.s ??= frame.at(p[0], p[1], q).s);
    return s > -SEA.nearLimit - slack && s < 30 + slack;
  };
  const span = (a, b, c) => Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
  const { points, triangles } = refine(polygons, target, { tileSize: WORLD.tileSize, finest: FINE, coarsest: (FINE + 110 * COARSER) * LOD_SCALE[lod], keep: (a, b, c) => inBand(a, span(a, b, c)) });

  const ids = new Map();
  const list = [];
  const indices = [];
  const ground = new Map();
  const bed = (v) => {
    let y = ground.get(v);
    if (y === undefined) {
      const s = (points[v].s ??= frame.at(points[v][0], points[v][1], q).s);
      y = s < -14 ? -Infinity : (terrain.heightAt(points[v][0], points[v][1]) ?? Infinity);
      ground.set(v, y);
    }
    return y;
  };
  for (let i = 0; i < triangles.length; i += 3) {
    const t = [triangles[i], triangles[i + 2], triangles[i + 1]];
    if (t.every((v) => bed(v) > highest)) continue; // never reached by water
    for (const v of t) {
      let id = ids.get(v);
      if (id === undefined) {
        ids.set(v, (id = list.length));
        list.push(points[v]);
      }
      indices.push(id);
    }
  }
  if (!indices.length) return null;
  const n = list.length;
  const part = {
    material: 'water_sea',
    positions: new Float32Array(n * 3), normals: new Float32Array(n * 3), uvs: new Float32Array(n * 2),
    tints: new Uint8Array(n * 4).fill(255), indices: Uint32Array.from(indices),
  };
  list.forEach(([x, z], i) => {
    const { s, along, nx, nz } = frame.at(x, z, q);
    part.positions.set([x, surf.level, z], i * 3);
    part.normals.set([nx, 0, nz], i * 3);
    part.uvs.set([-s, along], i * 2);
  });
  return part;
}

/**
 * Static sheet from the edge of the moving water to the horizon, once per scene. Inside the mapped extent it follows the
 * OBSERVED coastline; beyond it the shore is continued straight (`modelledBeyond`), only so that the horizon closes.
 */
export function buildFarSea(frame, level = SEA.level) {
  const main = frame.lengths.indexOf(Math.max(...frame.lengths));
  const line = frame.lines[main];
  const [a, b] = [line[0], line[line.length - 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dir = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const out = [-dir[1], dir[0]]; // seaward: the right-hand side of the line, z pointing south
  const progress = line.map((p) => p[0] * dir[0] + p[1] * dir[1]);
  // All rows are the same line pushed straight out to sea, which cannot fold as long as the line never doubles back.
  if (progress.some((v, i) => i && v <= progress[i - 1])) throw new Error('buildFarSea: the coastline doubles back; it needs a sheet of its own');
  const far = (p, sign) => [p[0] + sign * dir[0] * SEA.horizon, p[1] + sign * dir[1] * SEA.horizon];
  const rail = [far(a, -1), ...line, far(b, 1)];
  const slant = Math.min(...line.slice(1).map((p, i) => Math.abs((p[0] - line[i][0]) * dir[0] + (p[1] - line[i][1]) * dir[1]) / Math.hypot(p[0] - line[i][0], p[1] - line[i][1])));
  // Towards the shore the sheet dips below the moving water, so that the seam is covered whatever the waves do. It goes
  // on to the coastline, inside the sand, so that a shore tile that is not loaded shows water instead of a hole.
  const rows = [
    [0, level - 1], [SEA.nearLimit - 40, level - 1],
    [SEA.nearLimit - 12, level - SHEET_DROP], ...[400, 1200, 3500, SEA.horizon].map((d) => [d, level - SHEET_DROP]),
  ];
  const g = { positions: [], normals: [], uvs: [], indices: [] };
  rows.forEach(([d, y], r) => {
    rail.forEach((p, i) => {
      const [x, z] = [p[0] + out[0] * d, p[1] + out[1] * d];
      g.positions.push(x, y, z);
      g.normals.push(0, 1, 0);
      g.uvs.push(x, z);
      if (r && i) {
        const v = r * rail.length + i;
        g.indices.push(v - rail.length - 1, v - 1, v, v - rail.length - 1, v, v - rail.length);
      }
    });
  });
  const parts = new MeshBuilder().emit('water_sea', g).build();
  return { parts, modelledBeyond: [a, b], slant };
}
