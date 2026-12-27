// The low step along the foot of a house: cement, stone or brick, one hand high, between the lane and the door. Old houses in
// Puri stand on plinths and most of them have some such ledge towards the street; which house has one, and how it looks, is
// MODELLED. Where the lane has no drain of its own, a covered one may run along the ledge.
//
// A ledge is raised ground that the partition does not know, so it brings its own collider with exactly the same outline and top.

import { prism } from '../shared/colliders.js';
import { cover, DRAIN, drainsOf } from './drains.js';
import { hash, TAG, wearTone } from './partition.js';
import { grey } from './pavings.js';
import { carve, CUT, regionBox } from './regions.js';

const FOOT = 0.03; // m that faces go on below the ground in front
const CLEAR = 0.35; // m between a ledge and the edge of the lane
const NEAR = 2e-3; // m: a point this close to a line lies on it

/**
 * @typedef {object} Plinth
 * @property {Array<[number, number]>} ring   convex, positive winding
 * @property {Array<[number, number]> | null} channel the drain in front of it
 * @property {number} top                     absolute height
 * @property {object} frame                   s along the wall, t away from it
 * @property {number} seed
 */

/**
 * @param {object[]} buildings of the tile
 * @param {Map<string, import('./streets.js').Street>} streets
 * @param {{minX: number, minZ: number, maxX: number, maxZ: number}} rect
 * @param {{heightAt(x: number, z: number): number | null}} terrain
 * @returns {Plinth[]}
 */
export function findPlinths(buildings, streets, rect, terrain) {
  const found = [];
  for (const b of buildings ?? []) {
    if (b.landmark || !b.fronts?.length) continue;
    const ring = b.rings[0];
    const { edge, seg } = b.fronts[0];
    const street = streets.get(seg);
    if (!street || street.grand) continue;
    const [a, c] = [ring[edge], ring[(edge + 1) % ring.length]];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 2.2) continue;
    const [ux, uz] = [(c[0] - a[0]) / len, (c[1] - a[1]) / len];
    const [nx, nz] = [uz, -ux]; // away from the house
    const [x, z] = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const seed = Math.round(x * 10) * 7919 + Math.round(z * 10);
    const pick = (salt) => hash(seed, 0, salt);
    if (pick(210) > 0.72) continue;
    const room = Math.min(...[a, [x, z], c].map((p) => roomBefore(street, p))) - CLEAR;
    const wide = Math.min(0.55 + 0.75 * pick(211), room);
    if (wide < 0.4) continue;
    const ends = [0.02 + 0.25 * pick(212) ** 2, len - 0.02 - 0.25 * pick(213) ** 2];
    const box = (t0, t1) => [[ends[0], t0], [ends[1], t0], [ends[1], t1], [ends[0], t1]].map(([s, t]) => [a[0] + ux * s + nx * t, a[1] + uz * s + nz * t]).reverse();
    // The wall side reaches a little into the house, so that no slit is left where outlines were rounded to centimetres.
    const outline = box(-0.05, wide);
    const channel = room - wide > DRAIN + 0.3 && pick(214) < (drainsOf(street) === 0 ? 0.5 : 0.16) ? box(wide, wide + DRAIN) : null;
    const all = [...outline, ...(channel ?? [])];
    // Beyond the border another tile draws the ground, and it does not know this house.
    if (all.some(([p, q]) => p < rect.minX + 0.05 || p > rect.maxX - 0.05 || q < rect.minZ + 0.05 || q > rect.maxZ - 0.05)) continue;
    const heights = outline.map(([p, q]) => terrain.heightAt(p, q) ?? 0);
    if (Math.max(...heights) - Math.min(...heights) > 0.12) continue;
    found.push({
      ring: outline, channel, seed, top: Math.max(...heights) + 0.06 + 0.1 * pick(215), low: Math.min(...heights),
      frame: { s: [ux, uz, -ux * a[0] - uz * a[1]], t: [nx, nz, -nx * a[0] - nz * a[1]] }, wide, box: boxOf(all),
    });
  }
  return found;
}

/** Edges that run along a ledge are at the foot of something higher: dust gathers there, see buildTrims(). */
function markFoot(loops, ring) {
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i += 3) {
      if (loop[i + 2] !== CUT) continue;
      const j = (i + 3) % loop.length;
      const along = ring.some(([px, pz], k) => {
        const [qx, qz] = ring[(k + 1) % ring.length];
        const len = Math.hypot(qx - px, qz - pz);
        const [ux, uz] = [(qx - px) / len, (qz - pz) / len];
        return [i, j].every((v) => {
          const [dx, dz] = [loop[v] - px, loop[v + 1] - pz];
          const s = dx * ux + dz * uz;
          return Math.abs(dz * ux - dx * uz) < NEAR && s > -NEAR && s < len + NEAR;
        });
      });
      if (along) loop[i + 2] = TAG.UP;
    }
  }
}

const apart = (a, b) => a.minX > b.maxX || a.maxX < b.minX || a.minZ > b.maxZ || a.maxZ < b.minZ;
const boxOf = (points) => regionBox([points.flatMap(([x, z]) => [x, z, 0])], {});

/** Distance from a point to the edge of the street. */
function roomBefore(street, [x, z]) {
  let least = Infinity;
  for (const { ox, oz, ux, uz, len } of street.legs) {
    const d = Math.min(len, Math.max(0, (x - ox) * ux + (z - oz) * uz));
    least = Math.min(least, Math.hypot(ox + ux * d - x, oz + uz * d - z));
  }
  return least - street.half;
}

/** Ledges of one tile. */
export class Plinths {
  /**
   * @param {Plinth[]} list
   * @param {import('./partition.js').Ground[]} grounds all those for which cut() will be called: a ledge ends where they end
   */
  constructor(list, grounds) {
    this.list = list;
    // The same at every level of detail, because they do not depend on how the ground is divided for drawing.
    this.colliders = [];
    for (const { loops } of grounds) {
      const area = { ...regionBox(loops) };
      for (const p of list) {
        if (apart(p.box, area)) continue;
        for (const loop of carve(loops, p.ring, [])) {
          const ring = [];
          for (let i = 0; i < loop.length; i += 3) ring.push([loop[i], loop[i + 1]]);
          this.colliders.push(prism(ring, p.low - 0.1, p.top, 'ground:plinth'));
        }
      }
    }
  }

  /**
   * Draw what lies in a region of ground.
   * @param {{sheets: import('./sheets.js').Sheets, lift: number, lod: 0 | 1 | 2}} env
   * @param {number[][]} loops
   * @returns {number[][][]} the ground around the ledges
   */
  cut(env, loops) {
    if (env.lod === 2) return [loops]; // a hand high and a few steps long: nothing to see from there
    const area = { ...regionBox(loops) };
    let open = [loops];
    for (const p of this.list) {
      if (apart(p.box, area)) continue;
      const next = [];
      for (const region of open) {
        const around = [];
        const inside = carve(region, p.ring, around);
        if (inside.length) {
          this.#draw(env, p, inside);
          for (const piece of around) markFoot(piece, p.ring);
        }
        next.push(...around);
      }
      open = next;
      if (!p.channel) continue;
      const rest = [];
      for (const region of open) {
        const inside = carve(region, p.channel, rest);
        if (inside.length) cover(env, inside, p.frame, p.wide, p.seed);
      }
      open = rest;
    }
    return open;
  }

  #draw({ sheets, lod }, p, loops) {
    const { relief } = sheets;
    const pick = (salt) => hash(p.seed, 0, salt);
    const kind = pick(216);
    const material = kind < 0.72 ? 'concrete_road' : kind < 0.88 ? 'stone_paving' : 'brick';
    const k = 0.76 + 0.22 * pick(217);
    const look = { ...grey(k, 0.03 + 0.07 * pick(218)), field: wearTone, shade: lod < 2 };
    // Flags greyer than those of the forecourt, bricks trodden brown and full of dust, as in pavings.js.
    if (material === 'stone_paving') Object.assign(look, { r: k * 0.89, g: k * 0.97, b: k * 0.98 });
    if (material === 'brick') Object.assign(look, { r: k * 0.8, g: k * 0.99, b: k, nodes: [0, 1, 0.9], across: p.frame.t });
    const du = 0.4 + 3 * pick(219);
    const uv = [...p.frame.s, ...p.frame.t];
    uv[2] += du;
    sheets.level(material, loops, p.top, uv, look);
    for (const loop of loops) {
      const n = loop.length / 3;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [ax, az, tag, bx, bz] = [loop[i * 3], loop[i * 3 + 1], loop[i * 3 + 2], loop[j * 3], loop[j * 3 + 1]];
        const len = Math.hypot(bx - ax, bz - az);
        if (tag === TAG.WALL || tag === TAG.JOIN || tag === TAG.BORDER || len < 0.01) continue;
        const [ex, ez] = [(bx - ax) / len, (bz - az) / len];
        const s0 = uv[0] * ax + uv[1] * az + uv[2];
        const s1 = uv[0] * bx + uv[1] * bz + uv[2];
        const [u0, u1] = Math.abs(s1 - s0) > len * 0.5 ? [s0, s1] : [0.3, 0.3 + len];
        const [y0, y1] = [relief.at(ax, az) - FOOT, relief.at(bx, bz) - FOOT];
        // The interior is on the left of an edge; seen from outside its end is on the left.
        sheets.quad(material, [bx, y1, bz], [ax, y0, az], [ax, p.top, az], [bx, p.top, bz], [ez, 0, -ex],
          [u1, y1 - p.top, u0, y0 - p.top, u0, 0, u1, 0], [look.r * 0.9, look.g * 0.88, look.b * 0.84], [0.6, 0.6, 0.95, 0.95]);
      }
    }
  }
}
