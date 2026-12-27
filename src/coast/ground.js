// Beach and the shallow sea bed of one tile, as walkable ground. Replaces the flat `beach` polygons of the tile and also
// covers the part of the sea polygon that lies dry at the scene's water level.

import { MATERIAL_KEYS, MeshBuilder, WORLD } from './shared.js';
import { SEA, TRODDEN } from './params.js';
import { noise2, smoothstep } from './noise.js';
import { EdgeTable, refine } from './refine.js';

const LAST_BED = 40; // m offshore; beyond, the bed is under more than a metre of moving, cloudy water
const LOD_SCALE = [1, 2.5, 6];
const SKIRT = 0.25;
const PROBE = 0.1; // m, step of the slope measurement

export const isSea = (surface) => surface.kind === 'water' && surface.mat === 'water_sea';
export const isBeach = (surface) => surface.kind === 'beach';

const decode = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encode = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const channels = (rgb) => [16, 8, 0].map((shift) => decode(((rgb >> shift) & 255) / 255));

/** Multiplier that turns dry sand into the colour of wet sand, so that the two materials meet without a visible line. */
const WETTING = (() => {
  const [dry, wet] = [channels(MATERIAL_KEYS.sand_dry.color), channels(MATERIAL_KEYS.sand_wet.color)];
  return wet.map((w, k) => Math.min(1, w / dry[k]));
})();

/** Up to this height the waves keep the sand soaked. */
const soakedTo = (x, z, level) => level + SEA.swashHigh + 0.35 + 0.18 * (noise2(x / 6, z / 6, 5) - 0.5);

/** 1 = kept wet by the waves, 0 = dry. */
export function wetness(x, z, y, level = SEA.level) {
  const edge = soakedTo(x, z, level);
  return 1 - smoothstep(edge, edge + 0.45, y);
}

const WAYS_IN = [...TRODDEN.promenade.slice(1).map((q, i) => [TRODDEN.promenade[i], q]), ...TRODDEN.entrances.map((p) => [p, p])];

/** More than 0 where nobody has walked lately and the wind has drawn its ripples: patches far from every way to the beach. */
export function untrodden(x, z, y, level = SEA.level) {
  const patch = noise2(x / 9, z / 9, 31);
  const high = smoothstep(level + TRODDEN.shore[0], level + TRODDEN.shore[1], y);
  if (!high) return -patch;
  let near = Infinity;
  for (const [[ax, az], [bx, bz]] of WAYS_IN) {
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    near = Math.min(near, Math.hypot(ax + t * dx - x, az + t * dz - z));
  }
  return TRODDEN.ripples * high * smoothstep(TRODDEN.reach, TRODDEN.untouched, near) - patch;
}

/**
 * Cuts triangles along the line on which a value given at the vertices is 0, so that two kinds of sand meet in a line of their own
 * and not in the zigzag of the mesh.
 * @param {number[]} triangles @param {(v: number) => number} value
 * @param {(a: number, b: number, value: (v: number) => number) => number} crossing the vertex on an edge where the value is 0
 * @returns {[number[], number[]]} the triangles where it is 0 or less, and those where it is more
 */
function cutAlong(triangles, value, crossing) {
  const sides = [[], []];
  for (let i = 0; i < triangles.length; i += 3) {
    const t = [triangles[i], triangles[i + 1], triangles[i + 2]];
    const more = t.map((v) => value(v) > 0);
    const lone = [0, 1, 2].find((k) => more[k] !== more[(k + 1) % 3] && more[k] !== more[(k + 2) % 3]);
    if (lone === undefined) {
      sides[Number(more[0])].push(...t);
      continue;
    }
    const [a, b, c] = [0, 1, 2].map((k) => t[(lone + k) % 3]);
    const [ab, ac] = [crossing(a, b, value), crossing(a, c, value)];
    sides[Number(more[lone])].push(a, ab, ac);
    sides[Number(!more[lone])].push(ab, b, c, ab, c, ac);
  }
  return sides;
}

/**
 * @param {{surfaces: Array<{kind: string, mat: string, rings: any[]}>}} tile data/world/tiles/<key>.json
 * @param {{lod: 0 | 1 | 2, terrain: import('./terrain.js').CoastTerrain, level?: number}} ctx
 * @returns {{parts: import('../shared/mesh_builder.js').MeshPart[], colliders: [], instances: [], labels: [], areaError: number, unknown: number}}
 *   `unknown` counts vertices whose height is not known (no terrain there); their triangles are left out.
 */
export function buildGround(tile, { lod, terrain, level = SEA.level }) {
  const { frame } = terrain;
  const polygons = tile.surfaces.filter((s) => isBeach(s) || isSea(s)).map((s) => s.rings);
  const q = {};
  const target = (x, z, border) => {
    const { s } = frame.at(x, z, q);
    const fine = s < 14 ? 2.5 : 2.5 + Math.min(3.5, (s - 14) * 0.1);
    return fine * LOD_SCALE[border ? 0 : lod];
  };
  const shoreDistance = (p) => (p.s ??= frame.at(p[0], p[1], q).s);
  const offshore = (p) => shoreDistance(p) < -LAST_BED;
  const span = (a, b, c) => Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
  // A big triangle may reach the shore although its corners do not.
  const keep = (a, b, c) => !(offshore(a) && offshore(b) && offshore(c)) || shoreDistance(a) + span(a, b, c) > -LAST_BED;
  const { points, triangles, areaError } = refine(polygons, target, { tileSize: WORLD.tileSize, finest: 2.5, coarsest: 6 * LOD_SCALE[lod], keep });

  const heights = new Array(points.length).fill(NaN);
  const wet = new Array(points.length).fill(0);
  const normals = new Array(points.length * 3).fill(0);
  let unknown = 0;
  const used = new Uint8Array(points.length);
  for (const i of triangles) used[i] = 1;
  for (let i = 0; i < used.length; i++) {
    if (!used[i]) continue;
    const [x, z] = points[i];
    const y = terrain.heightAt(x, z);
    const east = y === null ? null : terrain.heightAt(x + PROBE, z);
    const south = east === null ? null : terrain.heightAt(x, z + PROBE);
    if (south === null) {
      unknown++;
      continue;
    }
    heights[i] = y;
    wet[i] = wetness(x, z, y, level);
    const [gx, gz] = [(east - y) / PROBE, (south - y) / PROBE];
    const l = Math.sqrt(gx * gx + gz * gz + 1);
    normals[i * 3] = -gx / l;
    normals[i * 3 + 1] = 1 / l;
    normals[i * 3 + 2] = -gz / l;
  }

  const known = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const t = [triangles[i], triangles[i + 1], triangles[i + 2]];
    if (!t.some((v) => Number.isNaN(heights[v]))) known.push(t[0], t[2], t[1]); // reversed: faces up
  }
  const cuts = new Map(); // the new vertices, by the ends of the edge
  /** Depends on the ends of the edge alone, and not on their order: no cracks, not even between tiles. */
  const crossing = (a, b, value) => {
    const [p, r] = points[a][0] < points[b][0] || (points[a][0] === points[b][0] && points[a][1] < points[b][1]) ? [a, b] : [b, a];
    const key = p * 0x4000000 + r;
    let v = cuts.get(key);
    if (v !== undefined) return v;
    const [from, to] = [value(p), value(r)];
    const t = Math.min(0.99, Math.max(0.01, from / (from - to)));
    const mix = (s, e) => s + (e - s) * t;
    cuts.set(key, (v = points.push([0, 1].map((k) => mix(points[p][k], points[r][k]))) - 1));
    heights.push(mix(heights[p], heights[r]));
    wet.push(mix(wet[p], wet[r]));
    const n = [0, 1, 2].map((k) => mix(normals[p * 3 + k], normals[r * 3 + k]));
    normals.push(...n.map((c) => c / Math.hypot(...n)));
    return v;
  };
  const [above, sand_wet] = cutAlong(known, (v) => soakedTo(...points[v], level) - heights[v], crossing);
  for (const v of cuts.values()) wet[v] = 1; // both kinds have the same colour here
  cuts.clear();
  const [sand_dry, sand_rippled] = cutAlong(above, (v) => untrodden(...points[v], heights[v], level), crossing);
  const groups = { sand_wet, sand_dry, sand_rippled };
  const edges = new EdgeTable(); // how many triangles use an edge
  for (const list of Object.values(groups)) {
    for (let i = 0; i < list.length; i += 3) for (let k = 0; k < 3; k++) edges.value[edges.slot(list[i + k], list[i + ((k + 1) % 3)], 0)]++;
  }
  const mb = new MeshBuilder();
  const tintOf = (v) => WETTING.map((w) => Math.round(255 * encode(1 + (w - 1) * wet[v])));
  for (const [material, list] of Object.entries(groups)) {
    if (!list.length) continue;
    const local = new Int32Array(points.length).fill(-1);
    let size = 0;
    const g = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
    for (const v of list) {
      let id = local[v];
      if (id < 0) {
        id = local[v] = size++;
        const [x, z] = points[v];
        g.positions.push(x, heights[v], z);
        g.normals.push(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]);
        g.uvs.push(x, z);
        g.tints.push(...(material === 'sand_wet' ? [255, 255, 255] : tintOf(v)), 255);
      }
      g.indices.push(id);
    }
    mb.emit(material, g);
  }
  // The neighbouring street or earth polygon keeps its long straight edges, so close the hairline gaps with a short skirt.
  const T = WORLD.tileSize;
  const border = (p, r) => [0, 1].some((k) => p[k] === r[k] && Math.abs(p[k] / T - Math.round(p[k] / T)) < 1e-9);
  for (let k = 0; k < edges.lo.length; k++) {
    if (edges.lo[k] < 0 || edges.value[k] !== 1) continue;
    const edge = [edges.lo[k], edges.hi[k]];
    const [p, r] = edge.map((v) => points[v]);
    if (border(p, r) || shoreDistance(p) < 1) continue;
    const [yp, yr] = edge.map((v) => heights[v]);
    const at = (c, y) => [c[0], y, c[1]];
    const opts = { color: 0xd8d8d8, ao: 0.8 };
    mb.quad('sand_dry', at(p, yp - SKIRT), at(r, yr - SKIRT), at(r, yr), at(p, yp), opts);
    mb.quad('sand_dry', at(r, yr - SKIRT), at(p, yp - SKIRT), at(p, yp), at(r, yr), opts);
  }
  return { parts: mb.build(), colliders: [], instances: [], labels: [], areaError, unknown };
}
