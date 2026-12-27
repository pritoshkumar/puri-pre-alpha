// Public signs in Odia and English. Their wording is sourced (src/signage/catalogue.js), where they stand is MODELLED: beside
// the way of whoever arrives, facing them.

import { MeshBuilder } from '../shared/mesh_builder.js';
import { buildSign } from '../signage/index.js';
import { isGrandRoad } from './lines.js';
import { box } from './placing.js';
import { tileKeyAt } from './site.js';

/** at: where the sign is wanted, from: where its readers come from. */
const PLACES = Object.freeze([
  { face: 'place:puri', at: [1541, -1628], from: [1516, -1672] }, // town side of the bridge at Atharanala
  { face: 'place:jagannath_temple', at: [196, -12], from: [232, -62] }, // where Grand Road reaches the forecourt of the Lion Gate
  { face: 'place:gundicha_temple', at: [2146, -1322], from: [2085, -1285] }, // last metres of the street that ends at its gate
  { face: 'place:railway_station', at: [2056, -112], from: [2030, -98] }, // turn-off from Station Road
]);
const JOINING = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified']);
const REACH = 16; // m from where a sign is wanted

const plans = new WeakMap();

/** Signs of the whole town as wishes, by tile. A tile puts each at the nearest free place. */
export function signWishes(roads) {
  let plan = plans.get(roads);
  if (plan) return plan;
  plans.set(roads, (plan = new Map()));
  const put = (wish) => {
    const key = tileKeyAt(...wish.at);
    if (plan.has(key)) plan.get(key).push(wish);
    else plan.set(key, [wish]);
  };
  PLACES.forEach(put);
  // The name of Grand Road where a larger street joins it, on the left of those who come along that street.
  const arms = new Map();
  for (const s of roads.segments) if (s.inside && s.motor) for (const n of [s.n0, s.n1]) arms.set(n, [...(arms.get(n) ?? []), s]);
  const done = [];
  for (const list of arms.values()) {
    if (!list.some((s) => isGrandRoad(s))) continue;
    for (const s of list) {
      if (isGrandRoad(s) || !JOINING.has(s.cls) || s.line.length < 2) continue;
      const first = list.some((q) => isGrandRoad(q) && (q.n0 === s.n0 || q.n1 === s.n0)); // which end is at the junction
      const line = first ? [...s.line].reverse() : s.line;
      const [[x, z], [bx, bz]] = [line.at(-1), line.at(-2)];
      const l = Math.hypot(x - bx, z - bz);
      if (done.some((p) => Math.hypot(p[0] - x, p[1] - z) < 60)) continue;
      done.push([x, z]);
      const [dx, dz] = [(x - bx) / l, (z - bz) / l];
      const [back, left] = [7, s.width / 2 + 1.4];
      put({ face: 'street:bada_danda', at: [x - dx * back + dz * left, z - dz * back - dx * left], from: [x - dx * 40, z - dz * 40] });
    }
  }
  return plan;
}

/** Places around a point, nearest first. */
const AROUND = [];
for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) if (Math.hypot(i, j) <= REACH) AROUND.push([i, j]);
AROUND.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[0] - b[0] || a[1] - b[1]);

/** Metres in front of a sign that nothing hides. */
export const VIEW = 8;
const viewOf = (x, z, yaw, width) => box(x + Math.sin(yaw) * (VIEW / 2 + 0.15), z + Math.cos(yaw) * (VIEW / 2 + 0.15), width / 2, VIEW / 2, yaw);

/** Signs of a tile, at places that stay free. @returns {Array<{face: string, x: number, z: number, yaw: number}>} */
export function standSigns(plot, roads, faces) {
  const out = [];
  for (const { face, at, from } of signWishes(roads).get(plot.site.key) ?? []) {
    const f = faces[face];
    if (!f) continue;
    const yaw = Math.atan2(from[0] - at[0], from[1] - at[1]);
    for (const [i, j] of AROUND) {
      const [x, z] = [at[0] + i, at[1] + j];
      const o = box(x, z, f.width / 2 + 0.05, 0.09, yaw);
      if (plot.conflict(o, { zone: true })) continue;
      const view = viewOf(x, z, yaw, f.width);
      if (!plot.open(view)) continue;
      plot.take(o);
      plot.views.push(view);
      out.push({ face, x, z, yaw });
      break;
    }
  }
  return out;
}

/** The name of the street on every third lamp post along Grand Road, and on the masts of one side. */
export function platesOf(poles, faces) {
  if (!faces['plate:bada_danda']) return [];
  return poles.filter((p) => p.kind !== 'pole' && p.order % (p.kind === 'mast' ? 2 : 3) === 1 && isGrandRoad(p.chain.part(p.s).seg)).map(({ kind, at: { x, z, yaw } }) => {
    const off = kind === 'mast' ? 0.185 : 0.085; // half as thick as the post at that height
    return { face: 'plate:bada_danda', x: x + Math.sin(yaw) * off, z: z + Math.cos(yaw) * off, yaw };
  });
}

export function buildSigns(out, signs) {
  for (const { face, x, z, yaw } of signs) {
    const y = out.ground(x, z) + out.site.lift(x, z);
    const built = buildSign(new MeshBuilder(), out.faces[face], { x, y, z, yaw });
    out.mb?.append(built.parts);
    out.colliders.push(...built.colliders);
    out.labels.push(...built.labels);
  }
}
