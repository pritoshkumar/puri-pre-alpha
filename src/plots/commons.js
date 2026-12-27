// Public ground that no plot may take, though no surface is mapped there: the forecourt of the station, the ground before
// Gundicha temple, the banks of tanks, wide junctions, and some corners of lanes. Vacant ground inside them stays open; plots
// of mapped houses do not change. Trees with a kerb around them and a few benches stand there, at the corners of lanes an old
// tree with a round seat of masonry; see planting.js.

import { bounds, closestOnLine, minAreaRect, pointInRing } from '../shared/polygon.js';
import { hash32 } from '../shared/rng.js';
import { COMMONS } from './rules.js';

/**
 * @typedef {object} Common
 * @property {'station' | 'gate' | 'tank' | 'junction' | 'corner'} kind
 * @property {{minX: number, minZ: number, maxX: number, maxZ: number}} box
 * @property {(x: number, z: number) => number} depth distance from its rim, negative inside
 */

const known = new WeakMap();

const disc = (kind, x, z, r) => ({ kind, x, z, r, box: { minX: x - r, minZ: z - r, maxX: x + r, maxZ: z + r }, depth: (px, pz) => Math.hypot(px - x, pz - z) - r });
const around = (kind, ring, r) => {
  const b = bounds(ring);
  return { kind, box: { minX: b.minX - r, minZ: b.minZ - r, maxX: b.maxX + r, maxZ: b.maxZ + r }, depth: (x, z) => (pointInRing(x, z, ring) ? -1 : 1) * closestOnLine(x, z, ring, true).dist - r };
};

/** Everything in front of a long building, on the side of the nearest street. */
function forecourt(ring, segments) {
  const { center: [cx, cz], axis: [ux, uz] } = minAreaRect(ring);
  let [u, v] = [0, 0];
  for (const [x, z] of ring) {
    u = Math.max(u, Math.abs((x - cx) * ux + (z - cz) * uz));
    v = Math.max(v, Math.abs((x - cx) * uz - (z - cz) * ux));
  }
  let best = Infinity;
  let [nx, nz] = [uz, -ux];
  for (const s of segments) {
    if (!s.motor) continue;
    const c = closestOnLine(cx, cz, s.line);
    if (c.dist < best) {
      best = c.dist;
      if ((c.x - cx) * nx + (c.z - cz) * nz < 0) [nx, nz] = [-nx, -nz];
    }
  }
  const { ahead, beside } = COMMONS.station;
  const reach = Math.hypot(u + beside, v + ahead);
  return {
    kind: 'station', box: { minX: cx - reach, minZ: cz - reach, maxX: cx + reach, maxZ: cz + reach },
    depth: (x, z) => {
      const along = Math.abs((x - cx) * ux + (z - cz) * uz) - u - beside;
      const front = (x - cx) * nx + (z - cz) * nz;
      return Math.max(along, front - v - ahead, -front);
    },
  };
}

/** @returns {Common[]} of the whole town, kept with the streets */
export function commonsOf({ roads, landmarks }) {
  let list = known.get(roads);
  if (list) return list;
  list = [];
  for (const l of landmarks) {
    const ring = l.rings?.[0];
    const outline = ring && (Array.isArray(ring[0][0]) ? ring[0] : ring);
    if (l.kind === 'station' && outline) list.push(forecourt(outline, roads.segments));
    if (l.kind === 'tank' && outline) list.push(around('tank', outline, COMMONS.tank));
    if (l.id === 'gundicha-gate') list.push(disc('gate', l.x, l.z, COMMONS.gate));
    if (l.id === 'gundicha-temple' && outline) list.push(around('gate', outline, COMMONS.precinct));
  }
  const corners = [];
  const arms = new Map();
  for (const s of roads.segments) {
    if (!s.motor) continue;
    for (const [node, p] of [[s.n0, s.line[0]], [s.n1, s.line[s.line.length - 1]]]) {
      const at = arms.get(node);
      if (at) at.widths.push(s.width);
      else arms.set(node, { p, widths: [s.width] });
    }
  }
  for (const { p, widths } of arms.values()) {
    if (widths.length < 3) continue;
    widths.sort((a, b) => b - a);
    if (widths[1] >= COMMONS.junction.from) list.push(disc('junction', p[0], p[1], (widths[0] + widths[1]) / 2 + COMMONS.junction.room));
    else if (widths[0] < COMMONS.junction.from && hash32('corner', Math.round(p[0]), Math.round(p[1])) % 1000 < COMMONS.corner.share * 1000) corners.push(disc('corner', p[0], p[1], COMMONS.corner.reach));
  }
  // Nothing of the kind close to other public ground, or to the next one.
  const touch = (o, c) => o.box.minX < c.box.maxX && o.box.maxX > c.box.minX && o.box.minZ < c.box.maxZ && o.box.maxZ > c.box.minZ && o.depth(c.x, c.z) < c.r;
  for (const c of corners) if (!list.some((o) => (o.kind === 'corner' ? Math.hypot(o.x - c.x, o.z - c.z) < COMMONS.corner.apart : touch(o, c)))) list.push(c);
  known.set(roads, list);
  return list;
}

/** Those that reach into a rectangle. */
export const commonsNear = (world, x0, z0, x1, z1) => commonsOf(world).filter(({ box }) => box.maxX > x0 && box.minX < x1 && box.maxZ > z0 && box.minZ < z1);
