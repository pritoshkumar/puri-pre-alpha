// Small groups of things that are put up together: a stall, a row of parked bicycles, sacks beside a door.
//
// A scene is described around its middle, with +z towards the street and +x to the right of whoever looks at it from there.

import { boxRing, cylinder, prism } from '../shared/colliders.js';
import { withWinding } from '../shared/polygon.js';
import { CLUTTER } from './clutter_models.js';
import { HOME } from './home_models.js';
import { isGrandRoad } from './lines.js';
import { RULES, box, round, shape, stops } from './placing.js';
import { UMBRELLA } from './stall_models.js';
import { LUGGAGE } from './station_models.js';
import { WARES } from './wares_models.js';

/**
 * @typedef {{tag: string, x: number, z: number, halfX?: number, halfZ?: number, r?: number, ring?: P2[], height: number, from?: number, turn?: number}} Solid
 * @typedef {object} Scene
 * @property {string} [name] shown as a label
 * @property {{x?: number, z: number, halfX: number, halfZ: number}} ground what has to be free
 * @property {Array<[proto: string, x: number, z: number, yaw: number, tint?: number, up?: number, size?: number]>} items up: m above the
 *   ground, size: of this one compared with how it is drawn
 * @property {Solid[]} solids
 * @property {Array<[model: string, x: number, z: number, yaw: number, o?: object]>} [single] what is drawn into the tile itself, see SINGLE in index.js
 * @typedef {{x: number, z: number, yaw: number, size?: number}} At where its middle comes to, and how much larger it is than drawn
 * @typedef {{instances: any[], colliders: any[], labels: any[], single: any[], level: (x: number, z: number) => number}} Placed
 */
export const rect = (tag, x, z, halfX, halfZ, height, turn = 0) => ({ tag, x, z, halfX, halfZ, height, turn });
export const disc = (tag, x, z, r, height, from = 0) => ({ tag, x, z, r, height, from });

/** Half the width, half the depth, height of the loose things. */
const SIZE = { ...CLUTTER, ...HOME, ...LUGGAGE };
const ROUND = { street_sand: 0.54, street_hand_pump: 0.55 };
/** What stands on or in them, [x, z, radius or half sizes, height]: pump, handle and bucket on a platform, tap and bucket, a shovel. */
const MORE = {
  street_hand_pump: { base: 0.09, solids: [[0, -0.245, [0.16, 0.305], 1.42], [0.02, 0.26, 0.165, 0.38]] },
  street_tap: { base: 0.07, solids: [[0, -0.115, [0.18, 0.215], 1.05], [0.14, 0.18, 0.14, 0.38]] },
  street_sand: { solids: [[0.5, 0.24, 0.13, 1]] },
};

/** One of the loose things of clutter_models.js and home_models.js as a part of a scene. @returns {{items: any[], solids: Solid[]}} */
export function thing(name, x, z, yaw = 0, tint = undefined) {
  const [halfX, halfZ, height] = SIZE[name];
  const tag = `prop:${name.slice(7)}`;
  const items = [[name, x, z, yaw, tint]];
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  // People sit on the seat; the back is a solid of its own.
  if (name === 'street_bench') return { items, solids: [rect(tag, x + s * 0.03, z + c * 0.03, halfX, 0.22, 0.45, yaw), rect('prop:bench_back', x - s * 0.25, z - c * 0.25, halfX, 0.06, height, yaw)] };
  const solid = (a, b, size, h) => (Array.isArray(size) ? rect(tag, x + a * c + b * s, z - a * s + b * c, ...size, h, yaw) : disc(tag, x + a * c + b * s, z - a * s + b * c, size, h));
  const { base = height, solids = [] } = MORE[name] ?? {};
  return { items, solids: [solid(0, 0, ROUND[name] ?? [halfX, halfZ], base), ...solids.map((q) => solid(...q))] };
}

/** Several of them as one scene, on the ground that their solids cover. */
export function together(...parts) {
  const solids = parts.flatMap((p) => p.solids);
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, z, r, halfX = r, halfZ = r, turn = 0 } of solids) {
    const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
    const [w, d] = r ? [r, r] : [halfX * c + halfZ * s, halfX * s + halfZ * c];
    [x0, z0, x1, z1] = [Math.min(x0, x - w), Math.min(z0, z - d), Math.max(x1, x + w), Math.max(z1, z + d)];
  }
  return { ground: { x: (x0 + x1) / 2, z: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2 }, items: parts.flatMap((p) => p.items), solids };
}

const PLAIN = [0xc9bfa4, 0xd8d2c0, 0xb8ad90, 0xe6e3da, 0xdcd9ce, 0x5f8a63, 0x7d9c74];
/** An umbrella 2.5 m wide in a foot of concrete: beige, white, green, or of cloth in camouflage. As an item of a scene. */
export const parasol = (rng, x, z) => (rng.chance(0.26) ? ['street_umbrella_camo', x, z, rng.range(0, 3)] : ['street_umbrella', x, z, rng.range(0, 3), rng.pick(PLAIN)]);
export const mast = (x, z) => [disc('prop:umbrella', x, z, 0.2, 0.16), disc('prop:umbrella', x, z, 0.03, UMBRELLA.top, 0.16)];

const SLOPE = 0.06; // m between the corners of a scene
const MOST = 870; // instances in a tile, without the barriers for vehicles
const TOUCH = 0.03; // m between things that stand close together
const TRIES = 9;
const SIGHT = 120; // m within which no set of things stands twice

/** Dust and wear: no two pieces of one colour are quite alike. */
function soiled(tint = 0xffffff, seed) {
  const [a, b] = [0.8 + 0.2 * Math.abs(Math.sin(seed * 12.9898)), 0.06 * Math.abs(Math.sin(seed * 78.233))];
  return [[16, 0], [8, 0.4], [0, 1]].reduce((c, [s, k]) => c | (Math.round(((tint >> s) & 255) * (a - b * k)) << s), 0);
}

/** From the frame of a scene into the world. @param {At} at */
function frame({ x, z, yaw, size = 1 }) {
  const [c, s] = [Math.cos(yaw) * size, Math.sin(yaw) * size];
  return (a, b) => [x + a * c + b * s, z - a * s + b * c];
}

/** What keeps a body out of a scene, in the world. @returns {import('./placing.js').Outline[]} */
function bodies(solids, place) {
  const { yaw, size = 1 } = place;
  const at = frame(place);
  return solids.map((q) => {
    const o = q.ring ? shape(q.ring.map((p) => at(...p))) : q.r ? round(...at(q.x, q.z), q.r * size) : box(...at(q.x, q.z), q.halfX * size, q.halfZ * size, yaw + (q.turn ?? 0));
    return stops(o, (q.from ?? 0) * size, q.height * size) ? o : null;
  }).filter(Boolean);
}

/**
 * Where a scene comes to stand near a place: close up to what is there, or so far from it that one can walk between them.
 * With `still` it may not be moved.
 * @returns {{place: At, ground: import('./placing.js').Outline, bodies: import('./placing.js').Outline[]} | null}
 */
function settle(plot, { ground, solids }, place, rules) {
  const places = [place];
  for (let k = 0; k < places.length; k++) {
    const p = places[k];
    const o = box(...frame(p)(ground.x ?? 0, ground.z), ground.halfX * (p.size ?? 1), ground.halfZ * (p.size ?? 1), p.yaw);
    if (plot.conflict(o, rules)) continue;
    const own = bodies(solids, p);
    const slit = plot.slit(own, rules);
    if (!slit) return { place: p, ground: o, bodies: own };
    if (!slit.d || rules.still) continue;
    for (const by of [slit.d - TOUCH, slit.d - RULES.slit[1] - 0.004]) if (places.length < TRIES) places.push({ ...p, x: p.x + slit.x * by, z: p.z + slit.z * by });
  }
  return null;
}

/**
 * Put up a scene at a place, or a step beside it, if nothing speaks against it.
 * @param {Placed} out @param {import('./placing.js').Plot} plot @param {Scene} scene @param {At} wanted
 * @param {any} [rules] see Plot.conflict; slope: for soft ground, how much lower one corner may be than another @param {string} [src]
 * @returns {At | null} where it stands
 */
export function putUp(out, plot, scene, wanted, rules = {}, src = 'modelled') {
  const { items, solids, name } = scene;
  if (out.instances.length + items.length > MOST) return null;
  const set = items.length > 2 && items.some(([proto]) => proto in WARES) ? items.map(([proto, , , , tint]) => `${proto} ${tint}`).sort().join() : null;
  if (set && plot.sets.some((q) => q.set === set && Math.hypot(q.x - wanted.x, q.z - wanted.z) < SIGHT)) return null;
  const found = settle(plot, scene, wanted, rules);
  if (!found) return null;
  if (set) plot.sets.push({ set, x: wanted.x, z: wanted.z });
  const { place, ground: o } = found;
  const { x, z, yaw, size = 1 } = place;
  const at = frame(place);
  const heights = rules.deck === undefined ? [[x, z], ...o.ring].map((p) => out.level(...p)) : [rules.deck];
  const low = Math.min(...heights);
  if (Math.max(...heights) - low > (rules.slope ?? SLOPE)) return null;
  plot.take(Object.assign(o, { top: Math.max(0, ...solids.map((q) => q.height)) * size }));
  for (const b of found.bodies) plot.solids.add(b);
  const y = rules.slope ? Math.min(heights[0], low + 0.03) : heights[0];
  for (const [proto, a, b, turn, tint, up = 0, grown = 1] of items) {
    const [px, pz] = at(a, b);
    const color = proto in WARES ? soiled(tint, px * 7 + pz * 3 + up) : tint;
    out.instances.push({ proto, x: px, y: y + up * size, z: pz, yaw: yaw + turn, scale: size * grown, ...(color === undefined ? {} : { tint: color }), src });
  }
  for (const [model, a, b, turn, o] of scene.single ?? []) {
    const [px, pz] = at(a, b);
    out.single.push({ model, x: px, y, z: pz, yaw: yaw + turn, o });
  }
  for (const q of solids) {
    const [px, pz] = at(q.x, q.z);
    const [from, to] = [q.from ? y + q.from * size : y - 0.1, y + q.height * size];
    if (q.ring) out.colliders.push(prism(withWinding(q.ring.map((p) => at(...p))), from, to, q.tag));
    else out.colliders.push(q.r ? cylinder(px, pz, q.r * size, from, to, q.tag) : prism(boxRing(px, pz, q.halfX * size, q.halfZ * size, yaw + (q.turn ?? 0)), from, to, q.tag));
  }
  if (name) out.labels.push({ text: { en: name }, x, y: y + 1.2, z, kind: 'stall', src });
  return place;
}

/**
 * Says the same of a thing wherever somebody points at it: the key I (src/app/what_is.js) looks 1.5 m around the place. The labels
 * keep off the edges, so that what stands beside it is not taken for it. `tags` are those of its solids.
 * @param {any} said a label without its place
 */
export function labelAll(out, said, { ground, solids }, { x, z, yaw, size = 1 }) {
  const [c, s] = [Math.cos(yaw) * size, Math.sin(yaw) * size];
  const over = (half) => {
    const most = half * size - 0.9;
    const n = most > 0.15 ? Math.ceil(most / 1.1) : 0;
    return n ? Array.from({ length: n + 1 }, (_, i) => ((2 * i) / n - 1) * (most / size)) : [0];
  };
  const top = Math.max(...solids.map((q) => q.height));
  const tags = [...new Set(solids.map((q) => q.tag))];
  for (const a of over(ground.halfX)) for (const b of over(ground.halfZ)) {
    const [u, v] = [(ground.x ?? 0) + a, ground.z + b];
    for (let y = 1.6; y < Math.max(2, top + 2); y += 5) out.labels.push({ ...said, tags, x: x + u * c + v * s, y: out.level(x, z) + y, z: z - u * s + v * c });
  }
}

/** The sides of a street beside which there is room: on the far side of a one-way street there is only the divider. */
export const outerSides = (seg) => (seg.oneway ? [seg.oneway > 0 ? 0 : 1] : [0, 1]);

const COURT = 108; // m around the Lion Gate
/** Is this side of a street the outer edge of the forecourt of the Lion Gate? @param {{x: number, z: number} | undefined} gate */
export function facesGate(chain, s, side, gate) {
  const { seg } = chain.part(s);
  if (!gate || (seg.cls !== 'secondary' && !isGrandRoad(seg))) return false;
  const [near, middle] = [seg.width / 2 + 3, 0].map((offset) => {
    const { x, z } = chain.beside(s, side, offset);
    return Math.hypot(gate.x - x, gate.z - z);
  });
  return near < COURT && near < middle;
}

/** The first wall or house beside a street, seen from the edge of the carriageway. @returns {{d: number, house: boolean}} */
export function facing(plot, chain, s, side, far) {
  // Looked at every half metre, and remembered: many things ask for the same places.
  const i = Math.round(Math.max(0, Math.min(chain.length, s)) * 2);
  if (!plot.fronts.has(chain)) plot.fronts.set(chain, [[], []]);
  const known = plot.fronts.get(chain)[side];
  if (!known[i] || (known[i].d >= known[i].far && known[i].far < far)) {
    const t = Math.min(chain.length, i / 2);
    const p = chain.beside(t, side, chain.part(t).seg.width / 2 + 0.1);
    known[i] = { ...plot.free(p.x, p.z, -Math.sin(p.yaw), -Math.cos(p.yaw), far), far };
  }
  const { d, house } = known[i];
  return d < far ? { d, house } : { d: far, house: false };
}

/** Metres beside a carriageway in which things of a street may stand. */
export const DEEP = 11;
/**
 * Where something stands with its back at the wall of a house, in line with it, `off` metres away. Null where there is no straight
 * piece of wall as wide as it is.
 * @returns {At | null}
 */
export function atWall(plot, chain, s, side, { halfX, halfZ, z: mid }, off) {
  const [first, last] = [Math.floor((s - halfX) * 2), Math.ceil((s + halfX) * 2)];
  if (first < 0 || last / 2 > chain.length) return null;
  const points = [];
  for (let i = first; i <= last; i++) {
    const { d, house } = facing(plot, chain, i / 2, side, DEEP);
    if (!house) return null;
    const p = chain.beside(i / 2, side, chain.part(i / 2).seg.width / 2 + 0.1 + d);
    points.push([p.x, p.z]);
  }
  const [a, b] = [points[0], points[points.length - 1]];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (l < ((last - first) / 2) * 0.8) return null;
  const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  if (points.some(([x, z]) => Math.abs((x - a[0]) * uz - (z - a[1]) * ux) > 0.05)) return null;
  // Away from the wall, towards the street.
  const { yaw } = chain.beside(s, side, 0);
  let [nx, nz] = [-uz, ux];
  const facingStreet = nx * Math.sin(yaw) + nz * Math.cos(yaw);
  if (Math.abs(facingStreet) < 0.8) return null;
  if (facingStreet < 0) [nx, nz] = [-nx, -nz];
  const [along, out] = [((s - first / 2) / ((last - first) / 2)) * l, off + halfZ - mid];
  return { x: a[0] + ux * along + nx * out, z: a[1] + uz * along + nz * out, yaw: Math.atan2(nx, nz) };
}

/**
 * Metres from the middle of a street to where a thing 2 * half long may reach, at most `deep` from the edge of the carriageway.
 * @param {number} behind metres that stay free in front of houses @param {{wall?: number, deep?: number}} [o] wall: and in front of walls
 */
export function roomBeside(plot, chain, s, side, half, behind, { wall = 0.55, deep = DEEP } = {}) {
  let room = deep;
  for (const t of [-half, 0, half]) {
    const { d, house } = facing(plot, chain, s + t, side, deep + Math.max(behind, wall));
    room = Math.min(room, d - (house ? behind : wall));
  }
  return chain.part(s).seg.width / 2 + 0.1 + room;
}
