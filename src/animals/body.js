// From clay to figure: wraps a body in triangles, cuts it along the borders of its colours, thins it out for the four levels of
// detail and asks the clay what every vertex is like. The result has the format of the people (src/people/skinned_mesh.js).

import { SkinnedMeshBuilder, skinParts } from '../people/skinned_mesh.js';
import { JOINT_COUNT } from './rig.js';
import { rings } from './rings.js';
import { thin } from './thin.js';
import { wrap } from './wrap.js';

/**
 * @typedef {object} Animal what a species module tells about one kind of animal
 * @property {import('./rig.js').Rig} rig
 * @property {import('./clay.js').Clay} clay
 * @property {number} cell                 metres between the vertices of the dense hide
 * @property {{joint: string, at: number[], strength: number, inner: number, outer: number}} lens where it is finer, fixed to a joint
 * @property {number[]} budget             triangles of the whole figure by level of detail
 * @property {number[]} weights            how much errors count at vertices of each part of the body, by number of the part
 * @property {Array<{label: number, inside: (p: number[]) => number}>} zones  patches of another colour or material: positive inside, about in metres
 * @property {Array<{material: string, slot: number}>} looks   by label; 0 is everything outside the zones
 * @property {(p: number[], n: number[], part: number, label: number) => number[]} shade  colour of the coat relative to the palette
 * @property {(p: number[], part: number) => [u: number, v: number, turn: number]} strands texture coordinates in metres, v along the hair;
 *   turn: metres of u after which they start again, 0 for never
 * @property {(mb: SkinnedMeshBuilder, lod: number) => void} pieces  everything lofted by itself: ears, eyes, horns, hooves, tail
 * @property {import('./rings.js').Line[]} coarse  rings of the coarsest figure, standing
 */

/** Part whose weight marks the legs. */
const LEG = 5;

/** Steps along the normal by which the clay tells how much of the sky a place sees. */
const LOOK_OUT = [0.02, 0.05, 0.11, 0.22];

/**
 * All levels of detail of an animal.
 * @param {Animal} animal
 * @param {import('./rig.js').Pose | null} posture solved posture it is modelled in; null: standing in the bind pose
 * @returns {import('../people/skinned_mesh.js').SkinnedPart[][]}
 */
export function makeFigure(animal, posture = null) {
  const m = posture?.m ?? null;
  const form = animal.clay.pose(m, { floor: posture ? 0 : null });
  const lens = animal.lens && { ...animal.lens, at: posture ? posture.carry(animal.lens.joint, animal.lens.at) : animal.lens.at };
  let hide = wrap(form, { cell: animal.cell, lens });
  const hold = new Float64Array(JOINT_COUNT);
  hide = cut(hide, animal, form, m, hold);
  if (posture) hide = lift(hide);
  const count = hide.points.length / 3;
  const weight = new Float32Array(count);
  for (let v = 0; v < count; v++) weight[v] = animal.weights[hide.parts[v]] ?? 1;
  const levels = [];
  animal.budget.forEach((budget, lod) => {
    const mb = new SkinnedMeshBuilder();
    animal.pieces(mb, lod);
    let pieces = mb.build();
    if (m) pieces = skinParts(pieces, m);
    const spent = pieces.reduce((s, p) => s + p.indices.length / 3, 0);
    if (lod === 3 && !posture) {
      const body = rings(form, animal.coarse);
      levels.push(merge([...dress({ ...body, labels: new Uint8Array(body.triangles.length / 3) }, animal, form, m, hold, lod), ...pieces]));
      return;
    }
    // From afar borders between colours need no edge of their own: the vertices know their colour.
    if (lod >= 2) hide = { ...hide, labels: new Uint8Array(hide.triangles.length / 3) };
    // With a hundred triangles thin legs would go first, and an animal without legs is none.
    const heavy = lod === 3 ? hide.weight.map((w) => (w >= animal.weights[LEG] ? w * 14 : w)) : hide.weight;
    hide = thin(hide, Math.max(24, budget - spent), { weight: lod ? heavy : weight, rough: lod >= 2 });
    levels.push(merge([...dress(hide, animal, form, m, hold, lod), ...pieces]));
  });
  return levels;
}

/** Bind-pose place of a point: the blended matrix of its joints backwards. */
function unbend(m, hold, x, y, z) {
  const b = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let j = 0; j < hold.length; j++) if (hold[j] > 0) for (let e = 0; e < 12; e++) b[e] += m[j * 12 + e] * hold[j];
  const [px, py, pz] = [x - b[3], y - b[7], z - b[11]];
  const c00 = b[5] * b[10] - b[6] * b[9];
  const c10 = b[6] * b[8] - b[4] * b[10];
  const c20 = b[4] * b[9] - b[5] * b[8];
  const det = b[0] * c00 + b[1] * c10 + b[2] * c20;
  return [
    (c00 * px + (b[2] * b[9] - b[1] * b[10]) * py + (b[1] * b[6] - b[2] * b[5]) * pz) / det,
    (c10 * px + (b[0] * b[10] - b[2] * b[8]) * py + (b[2] * b[4] - b[0] * b[6]) * pz) / det,
    (c20 * px + (b[1] * b[8] - b[0] * b[9]) * py + (b[0] * b[5] - b[1] * b[4]) * pz) / det,
  ];
}

/** Give every triangle the label of its patch, with new edges along the borders. */
function cut({ points, triangles }, animal, form, m, hold) {
  const n = points.length / 3;
  const P = Array.from(points);
  const parts = new Array(n);
  const home = new Array(n); // place in the bind pose
  const look = (v) => {
    const [x, y, z] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    parts[v] = form.feel(x, y, z, hold);
    home[v] = m ? unbend(m, hold, x, y, z) : [x, y, z];
  };
  for (let v = 0; v < n; v++) look(v);
  let T = Array.from(triangles);
  let L = new Array(T.length / 3).fill(0);
  for (const zone of animal.zones) {
    const value = home.map((p) => zone.inside(p));
    if (!value.some((v) => v > 0)) continue;
    // Vertices close to the border move onto it, edges that still cross it are split.
    const closest = new Float64Array(value.length).fill(0.35);
    const target = new Map();
    const crossing = (a, b) => value[a] > 0 !== value[b] > 0;
    for (let i = 0; i < T.length; i++) {
      const [a, b] = [T[i], T[i % 3 === 2 ? i - 2 : i + 1]];
      if (!crossing(a, b)) continue;
      const t = value[a] / (value[a] - value[b]);
      for (const [v, w, s] of [[a, b, t], [b, a, 1 - t]]) if (s < closest[v]) {
        closest[v] = s;
        target.set(v, [w, s]);
      }
    }
    const old = P.slice();
    for (const [v, [w, s]] of target) {
      for (let d = 0; d < 3; d++) P[v * 3 + d] = old[v * 3 + d] + (old[w * 3 + d] - old[v * 3 + d]) * s;
      look(v);
      value[v] = 0;
    }
    const middle = new Map();
    const split = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      let v = middle.get(key);
      if (v === undefined) {
        const t = value[a] / (value[a] - value[b]);
        v = parts.length;
        for (let d = 0; d < 3; d++) P.push(P[a * 3 + d] + (P[b * 3 + d] - P[a * 3 + d]) * t);
        look(v);
        value.push(0);
        middle.set(key, v);
      }
      return v;
    };
    const side = (v) => (value[v] > 0 ? 1 : value[v] < 0 ? -1 : 0);
    const [nextT, nextL] = [[], []];
    const put = (a, b, c, label) => {
      if (a === b || b === c || a === c) return;
      nextT.push(a, b, c);
      const s = side(a) + side(b) + side(c);
      // A triangle with all corners on the border belongs to whatever its middle is.
      const inside = s !== 0 ? s > 0 : zone.inside([0, 1, 2].map((d) => (home[a][d] + home[b][d] + home[c][d]) / 3)) > 0;
      nextL.push(inside ? zone.label : label);
    };
    for (let i = 0; i < T.length; i += 3) {
      const label = L[i / 3];
      let corners = [T[i], T[i + 1], T[i + 2]];
      const signs = corners.map(side);
      const cuts = [0, 1, 2].filter((k) => signs[k] * signs[(k + 1) % 3] < 0);
      if (cuts.length === 0) put(...corners, label);
      else if (cuts.length === 1) {
        const k = cuts[0];
        corners = [corners[k], corners[(k + 1) % 3], corners[(k + 2) % 3]];
        const v = split(corners[0], corners[1]);
        put(corners[0], v, corners[2], label);
        put(v, corners[1], corners[2], label);
      } else {
        // The corner between the two crossed edges is alone on its side.
        const k = [0, 1, 2].find((c) => signs[c] * signs[(c + 1) % 3] < 0 && signs[c] * signs[(c + 2) % 3] < 0);
        corners = [corners[k], corners[(k + 1) % 3], corners[(k + 2) % 3]];
        const [v, w] = [split(corners[0], corners[1]), split(corners[0], corners[2])];
        put(corners[0], v, w, label);
        put(v, corners[1], corners[2], label);
        put(v, corners[2], w, label);
      }
    }
    T = nextT;
    L = nextL;
  }
  return { points: Float64Array.from(P), triangles: Int32Array.from(T), labels: Uint8Array.from(L), parts };
}

/** Lying bodies: what rests flat on the ground is never seen. */
function lift(hide) {
  const { points: P, triangles: T, labels: L } = hide;
  const [t, l] = [[], []];
  for (let i = 0; i < T.length; i += 3) {
    if (P[T[i] * 3 + 1] < 0.0035 && P[T[i + 1] * 3 + 1] < 0.0035 && P[T[i + 2] * 3 + 1] < 0.0035) continue;
    t.push(T[i], T[i + 1], T[i + 2]);
    l.push(L[i / 3]);
  }
  return { ...hide, triangles: Int32Array.from(t), labels: Uint8Array.from(l) };
}

const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Normals, joints, colours and texture coordinates for the triangles of a hide. */
function dress({ points: P, triangles: T, labels: L }, animal, form, m, hold, lod) {
  const n = P.length / 3;
  const normals = new Array(n);
  const holds = new Array(n);
  const homes = new Array(n);
  const parts = new Array(n);
  const light = new Array(n);
  const g = [0, 0, 0];
  for (let v = 0; v < n; v++) {
    const [x, y, z] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    form.slope(x, y, z, [0.004, 0.009, 0.02, 0.035][lod], g);
    const l = Math.hypot(...g) || 1;
    const nn = [g[0] / l, g[1] / l, g[2] / l];
    normals[v] = nn;
    parts[v] = form.feel(x, y, z, hold);
    holds[v] = [];
    for (let j = 0; j < hold.length; j++) if (hold[j] > 0.004) holds[v].push([j, hold[j]]);
    homes[v] = m ? unbend(m, hold, x, y, z) : [x, y, z];
    let open = 0;
    for (const s of LOOK_OUT) open += Math.max(0, Math.min(1, form.distance(x + nn[0] * s, y + nn[1] * s, z + nn[2] * s) / s));
    // Near the ground a lying body sees less of the sky.
    const low = m ? 0.62 + 0.38 * Math.min(1, y / 0.12) : 1;
    light[v] = (0.3 + 0.7 * (open / LOOK_OUT.length)) * low;
  }
  const groups = new Map();
  const at = new Map();
  const backs = settle(P, T, normals, lod >= 2);
  for (let i = 0; i < T.length; i += 3) {
    const corners = [T[i], T[i + 1], T[i + 2]];
    const label = L[i / 3];
    const { material } = animal.looks[label];
    const [a, b, c] = corners.map((v) => parts[v]);
    const chart = b === c ? b : a;
    let group = groups.get(material);
    if (!group) groups.set(material, (group = { positions: [], normals: [], uvs: [], tints: [], indices: [], slots: [], influences: [] }));
    const face = facing(P, ...corners);
    let u0 = 0;
    corners.forEach((v, k) => {
      let [u, w, turn] = animal.strands(homes[v], chart);
      let lap = 0;
      if (k === 0) u0 = u;
      else if (turn > 0) {
        lap = Math.round((u0 - u) / turn);
        u += lap * turn;
      }
      // Thin places have triangles on both sides of one vertex: each side gets its own normal.
      const back = away(face, normals[v]);
      const key = `${v},${label},${chart},${lap},${back}`;
      let index = at.get(key);
      if (index === undefined) {
        index = group.slots.length;
        at.set(key, index);
        group.positions.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        group.normals.push(...(back ? backs[v] : normals[v]));
        group.uvs.push(u, w);
        const patch = lod >= 2 ? animal.zones.reduce((l, zone) => (zone.inside(homes[v]) > 0 ? zone.label : l), 0) : label;
        const [r, gr, bl] = animal.shade(homes[v], normals[v], parts[v], patch);
        group.tints.push(byte(r), byte(gr), byte(bl), byte(light[v]));
        group.slots.push(animal.looks[patch].slot);
        group.influences.push(holds[v]);
      }
      group.indices.push(index);
    });
  }
  const mb = new SkinnedMeshBuilder();
  for (const [material, group] of groups) mb.emitSkinned(material, group);
  return mb.build();
}

/** Normal of a triangle, as long as twice its area. */
function facing(P, i, j, k) {
  const [a, b, c] = [i * 3, j * 3, k * 3];
  const [ux, uy, uz, vx, vy, vz] = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2], P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}
/** Does a triangle look away from the normal of its vertex? */
const away = (face, n) => face[0] * n[0] + face[1] * n[1] + face[2] * n[2] < 0.05 * Math.hypot(...face);

/**
 * Normals as the mean of the triangles round each vertex: for all of a coarse figure, else only where the clay says something quite different.
 * @returns {number[][]} the same for the triangles that look the other way, for places that are as thin as a sheet
 */
function settle(P, T, normals, all) {
  const collect = (wanted) => {
    const sums = normals.map(() => [0, 0, 0]);
    for (let i = 0; i < T.length; i += 3) {
      const n = facing(P, T[i], T[i + 1], T[i + 2]);
      for (let e = 0; e < 3; e++) if (wanted(n, T[i + e])) for (let d = 0; d < 3; d++) sums[T[i + e]][d] += n[d];
    }
    return sums.map((s) => { const l = Math.hypot(...s); return l > 0 ? s.map((x) => x / l) : [0, 1, 0]; });
  };
  collect(() => true).forEach((n, v) => {
    if (all || n[0] * normals[v][0] + n[1] * normals[v][1] + n[2] * normals[v][2] < 0.5) normals[v] = n;
  });
  return collect((n, v) => away(n, normals[v]));
}

/** One part per material. */
function merge(parts) {
  const byMaterial = new Map();
  for (const part of parts) byMaterial.set(part.material, [...(byMaterial.get(part.material) ?? []), part]);
  return [...byMaterial].map(([material, list]) => {
    const join = (key, Type) => {
      const out = new Type(list.reduce((s, p) => s + p[key].length, 0));
      let o = 0;
      for (const p of list) {
        out.set(p[key], o);
        o += p[key].length;
      }
      return out;
    };
    const indices = join('indices', Uint32Array);
    let [at, base] = [0, 0];
    for (const p of list) {
      for (let i = 0; i < p.indices.length; i++) indices[at++] += base;
      base += p.positions.length / 3;
    }
    return {
      material, positions: join('positions', Float32Array), normals: join('normals', Float32Array), uvs: join('uvs', Float32Array), tints: join('tints', Uint8Array),
      indices, skinIndices: join('skinIndices', Uint8Array), skinWeights: join('skinWeights', Uint8Array), slots: join('slots', Uint8Array),
    };
  });
}
