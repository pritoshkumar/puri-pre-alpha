// Railway tracks: rails, sleepers and buffer stops along the lines of data/world/roads.json (`tracks`).
//
// The course of every track and where a buffer stop ends one are mapped (OSM); the lines that carry a gauge there say 1,676 mm.
// Everything else is MODELLED after the usual track of Indian Railways: rails of 172 mm, concrete sleepers 2.75 m long, 1,660 to a
// kilometre on lines and 1,540 on loops and in yards (docs/references/ground.md). Turnouts have no blades or frogs: where two tracks
// meet, their rails run into each other, and only one of them has sleepers.
//
// A track belongs to the tile it lies in, piece by piece. Sleepers are counted from the beginning of the line, so that they keep
// their spacing across the edge of a tile.

import { prism } from '../shared/colliders.js';
import { insideLoop } from './regions.js';

const GAUGE = 1.676; // m between the inner faces of the two rails
const RAIL = Object.freeze({ tall: 0.172, head: 0.036, web: 0.01, foot: 0.075 }); // m, widths halved
const SLEEPER = Object.freeze({ half: 1.375, wide: 0.125, line: 1 / 1.66, other: 1 / 1.54 });
const BED = 0.03; // m by which the sleepers look out of the ballast; the rails stand on them
const SAME = 0.9; // m between two tracks below which they share their sleepers
const NEAR = 2.8; // m between two tracks below which their sleepers overlap
const GROOVE = 0.065; // m beside a rail in a level crossing
const BUFFER = Object.freeze({ back: 1.7, half: 1.32, low: 0.86, high: 1.2, thick: 0.16, post: 0.07 });

const CONCRETE = [0.8, 0.77, 0.72];
const RUST = [0.41, 0.31, 0.255];
const WORN = [0.93, 0.93, 0.95]; // where the wheels run
const RED = [0.72, 0.13, 0.1];
const WHITE = [0.93, 0.92, 0.88];
const OPEN = [1, 1, 1, 1];

/** Across a rail from its left foot to its right one: [sideways, height], close by and farther away. */
const PROFILE = [
  [[-RAIL.foot, 0.012], [-RAIL.web, 0.032], [-RAIL.web, 0.118], [-RAIL.head, 0.135], [-RAIL.head, RAIL.tall], [RAIL.head, RAIL.tall], [RAIL.head, 0.135], [RAIL.web, 0.118], [RAIL.web, 0.032], [RAIL.foot, 0.012]],
  [[-RAIL.foot, 0], [-RAIL.head, RAIL.tall], [RAIL.head, RAIL.tall], [RAIL.foot, 0]],
  [[-0.05, 0.1], [0.05, 0.1]],
];

/** Where a segment enters and leaves a rectangle, as shares of its length; null when it stays outside. */
function clip([ax, az], [bx, bz], rect) {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [[ax, bx - ax, rect.minX, rect.maxX], [az, bz - az, rect.minZ, rect.maxZ]]) {
    if (d === 0) {
      if (p < lo || p >= hi) return null;
      continue;
    }
    const [from, to] = d > 0 ? [(lo - p) / d, (hi - p) / d] : [(hi - p) / d, (lo - p) / d];
    t0 = Math.max(t0, from);
    t1 = Math.min(t1, to);
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : null;
}

/** Offsets from the points of a line to one metre right of it, as seen along the line; at a bend along its bisector. */
function rights(line) {
  const along = line.slice(1).map(([x, z], i) => {
    const l = Math.hypot(x - line[i][0], z - line[i][1]) || 1;
    return [(x - line[i][0]) / l, (z - line[i][1]) / l];
  });
  return line.map((_, i) => {
    const [a, b] = [along[Math.max(0, i - 1)], along[Math.min(along.length - 1, i)]];
    const [x, z] = [-(a[1] + b[1]), a[0] + b[0]];
    const k = 2 / Math.max(1, x * x + z * z); // the two add up to 2 cos(half the bend)
    return [x * k, z * k];
  });
}

function distance(x, z, [ax, az], [bx, bz]) {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** Segments of the tracks that come before this one in the list and run close to one of its segments. */
function rivals(tracks, index, a, b) {
  const near = [];
  const [minX, maxX, minZ, maxZ] = [Math.min(a[0], b[0]) - NEAR, Math.max(a[0], b[0]) + NEAR, Math.min(a[1], b[1]) - NEAR, Math.max(a[1], b[1]) + NEAR];
  for (const { line } of tracks.slice(0, index)) {
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      if (Math.max(p[0], q[0]) > minX && Math.min(p[0], q[0]) < maxX && Math.max(p[1], q[1]) > minZ && Math.min(p[1], q[1]) < maxZ) near.push([p, q]);
    }
  }
  return near;
}

/**
 * Draws the tracks of a tile.
 * @param {import('./sheets.js').Sheets} sheets
 * @param {Array<{line: number[][], service: string | null, buffers: boolean[]}>} tracks
 * @param {import('./partition.js').Ground[]} grounds of the tile: in a street the rails lie level with it
 * @param {{minX: number, minZ: number, maxX: number, maxZ: number}} rect the tile
 * @param {0 | 1 | 2} lod
 */
export function layTracks(sheets, tracks, grounds, rect, lod) {
  const roads = grounds.filter((g) => g.kind === 'roadway');
  tracks.forEach(({ line, service, buffers }, index) => {
    const side = rights(line);
    const spacing = service ? SLEEPER.other : SLEEPER.line;
    let from = 0;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const part = length > 0 && clip(a, b, rect);
      if (part) {
        const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        for (const [t0, t1, sunk] of stretches(a, b, length, part, roads)) {
          const ends = [t0, t1].map((t) => ({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, rx: side[i - 1][0] + (side[i][0] - side[i - 1][0]) * t, rz: side[i - 1][1] + (side[i][1] - side[i - 1][1]) * t }));
          for (const hand of [-1, 1]) (sunk ? sunkRail : rail)(sheets, ends, hand * (GAUGE / 2 + RAIL.head), hand, ux, uz, lod);
          if (!sunk && lod < 2) sleepers(sheets, a, [ux, uz], [t0 * length, t1 * length], from, spacing, rivals(tracks, index, a, b), index, lod);
        }
      }
      from += length;
    }
    if (lod < 2) for (const stop of stopsOf(line, buffers, rect)) buffer(sheets, stop, lod);
  });
}

/** Solids of the tracks of a tile, the same at every level of detail: one can step over a rail, not walk through a buffer stop. */
export function trackColliders(tracks, grounds, rect, terrain) {
  const roads = grounds.filter((g) => g.kind === 'roadway');
  const out = [];
  const ground = (x, z) => terrain.heightAt(x, z) ?? 0;
  for (const { line, buffers } of tracks) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const part = length > 0 && clip(a, b, rect);
      if (!part) continue;
      const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      for (const [t0, t1, sunk] of stretches(a, b, length, part, roads)) {
        if (sunk || (t1 - t0) * length < 0.05) continue;
        for (const hand of [-1, 1]) {
          const at = (t, o) => [a[0] + (b[0] - a[0]) * t - uz * o, a[1] + (b[1] - a[1]) * t + ux * o];
          const [inner, outer] = [GAUGE / 2, GAUGE / 2 + 2 * RAIL.head].map((o) => o * hand);
          const y = ground(...at((t0 + t1) / 2, inner));
          out.push(prism([at(t0, inner), at(t1, inner), at(t1, outer), at(t0, outer)], y - 0.1, y + BED + RAIL.tall, 'ground:rail'));
        }
      }
    }
    for (const { x, z, ux, uz } of stopsOf(line, buffers, rect)) {
      const at = (s, d) => [x + ux * d - uz * s, z + uz * d + ux * s];
      const y = ground(x, z);
      const box = (s0, s1, d0, d1, top) => out.push(prism([at(s0, d0), at(s1, d0), at(s1, d1), at(s0, d1)], y - 0.1, y + top, 'ground:buffer_stop'));
      box(-BUFFER.half, BUFFER.half, -BUFFER.thick, 0.1, BUFFER.high);
      for (const hand of [-1, 1]) box(hand * 0.87 - 0.07, hand * 0.87 + 0.07, 0.1, BUFFER.back, 0.55);
    }
  }
  return out;
}

/** The part of a segment inside the tile, divided where a street crosses it: [from, to, in the street?] as shares of its length. */
function stretches(a, b, length, [t0, t1], roads) {
  const near = roads.filter(({ loops: [outer] }) => crosses(outer, a, b));
  if (!near.length) return [[t0, t1, false]];
  const inStreet = (t) => near.some(({ loops }) => loops.reduce((inside, loop) => inside !== insideLoop(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, loop), false));
  const parts = Math.max(1, Math.ceil(((t1 - t0) * length) / 0.5));
  const out = [];
  for (let k = 0; k < parts; k++) {
    const [p, q] = [t0 + ((t1 - t0) * k) / parts, t0 + ((t1 - t0) * (k + 1)) / parts];
    const sunk = inStreet((p + q) / 2);
    if (out.at(-1)?.[2] === sunk) out.at(-1)[1] = q;
    else out.push([p, q, sunk]);
  }
  return out;
}

/** Do the boxes around an outline and around a segment overlap? */
function crosses(loop, a, b) {
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < loop.length; i += 3) {
    minX = Math.min(minX, loop[i]);
    maxX = Math.max(maxX, loop[i]);
    minZ = Math.min(minZ, loop[i + 1]);
    maxZ = Math.max(maxZ, loop[i + 1]);
  }
  return Math.max(a[0], b[0]) > minX && Math.min(a[0], b[0]) < maxX && Math.max(a[1], b[1]) > minZ && Math.min(a[1], b[1]) < maxZ;
}

function rail(sheets, [p, q], offset, hand, ux, uz, lod) {
  const { relief } = sheets;
  const profile = PROFILE[lod];
  const [yp, yq] = [relief.at(p.x, p.z) + BED, relief.at(q.x, q.z) + BED];
  const at = (e, y, [s, h]) => [e.x + e.rx * (offset + s), y + h, e.z + e.rz * (offset + s)];
  const length = Math.hypot(q.x - p.x, q.z - p.z);
  for (let k = 1; k < profile.length; k++) {
    const [l, r] = [profile[k - 1], profile[k]];
    const [across, up] = [r[0] - l[0], r[1] - l[1]];
    const top = up === 0;
    const size = Math.hypot(across, up);
    const n = [(uz * up) / size, across / size, (-ux * up) / size];
    // Seen from above, with the line running away from the eye: from the near left corner anticlockwise.
    sheets.quad(top ? 'metal_bare' : 'metal_painted', at(p, yp, l), at(p, yp, r), at(q, yq, r), at(q, yq, l), n, [0, 0, size, 0, size, length, 0, length], top ? WORN : RUST, shade(l, r));
  }
}

/** The web of a rail lies in the shadow of its head. */
const shade = (l, r) => [l, r, r, l].map(([, h]) => (h >= RAIL.tall - 1e-6 ? 1 : h > 0.12 ? 0.85 : 0.6));

/** In a street only the heads are to be seen, with a groove for the flanges of the wheels on their inner side. */
function sunkRail(sheets, [p, q], offset, hand, ux, uz) {
  const { relief } = sheets;
  const [yp, yq] = [relief.at(p.x, p.z), relief.at(q.x, q.z)];
  const length = Math.hypot(q.x - p.x, q.z - p.z);
  const strip = (material, s0, s1, h, color) => {
    const at = (e, y, s) => [e.x + e.rx * (offset + s), y + h, e.z + e.rz * (offset + s)];
    sheets.quad(material, at(p, yp, s0), at(p, yp, s1), at(q, yq, s1), at(q, yq, s0), [0, 1, 0], [0, 0, s1 - s0, 0, s1 - s0, length, 0, length], color, OPEN);
  };
  strip('metal_bare', -RAIL.head, RAIL.head, 0.006, WORN);
  const inner = -hand * RAIL.head;
  strip('metal_painted', Math.min(inner, inner - hand * GROOVE), Math.max(inner, inner - hand * GROOVE), 0.004, [0.16, 0.14, 0.12]);
}

/** @param {number[]} span of the segment, in metres from its beginning @param {number} from length of the line before it */
function sleepers(sheets, a, [ux, uz], [s0, s1], from, spacing, others, index, lod) {
  const { relief } = sheets;
  const above = BED - 0.004 * (index % 3); // sleepers of neighbours that overlap do not lie in one plane
  for (let k = Math.ceil((from + s0) / spacing - 0.5); ; k++) {
    const s = (k + 0.5) * spacing - from;
    if (s >= s1) break;
    const [x, z] = [a[0] + ux * s, a[1] + uz * s];
    if (others.some(([p, q]) => distance(x, z, p, q) < SAME)) continue;
    const y = relief.at(x, z) + above;
    const tone = 0.92 + 0.16 * (Math.abs(Math.sin(k * 12.9898 + index * 78.233) * 43758.5453) % 1);
    const color = CONCRETE.map((c) => c * tone);
    const at = (along, across, h) => [x + ux * along - uz * across, y + h, z + uz * along + ux * across];
    const { half: l, wide: w } = SLEEPER;
    const u = (k % 7) * 0.31;
    sheets.quad('concrete', at(-w, -l, 0), at(-w, l, 0), at(w, l, 0), at(w, -l, 0), [0, 1, 0], [0, u, 2 * l, u, 2 * l, u + 2 * w, 0, u + 2 * w], color, OPEN);
    if (lod > 0) continue;
    for (const face of [-1, 1]) {
      const n = [ux * face, 0, uz * face];
      const [left, right] = [-l * face, l * face];
      sheets.quad('concrete', at(w * face, right, -above - 0.01), at(w * face, left, -above - 0.01), at(w * face, left, 0), at(w * face, right, 0), n, [0, u, 2 * l, u, 2 * l, u + 0.04, 0, u + 0.04], color, [0.6, 0.6, 0.9, 0.9]);
    }
  }
}

/** Buffer stops of a line inside a tile: where their beam stands and which way the line ends, away from the track. */
function stopsOf(line, buffers = [], rect) {
  const out = [];
  for (const [end, next, there] of [[line[0], line[1], buffers[0]], [line.at(-1), line.at(-2), buffers[1]]]) {
    if (!there) continue;
    const l = Math.hypot(end[0] - next[0], end[1] - next[1]);
    const [ux, uz] = [(end[0] - next[0]) / l, (end[1] - next[1]) / l];
    const [x, z] = [end[0] - ux * BUFFER.back, end[1] - uz * BUFFER.back];
    if (x >= rect.minX && x < rect.maxX && z >= rect.minZ && z < rect.maxZ) out.push({ x, z, ux, uz });
  }
  return out;
}

/** Two posts of old rail with a strut behind each, and across them a beam in red and white. */
function buffer(sheets, { x, z, ux, uz }, lod) {
  const y = sheets.relief.at(x, z);
  /** s: to the right of who looks along the line at the stop, d: away from the track */
  const at = (s, h, d) => [x - uz * s + ux * d, y + h, z + ux * s + uz * d];
  const turned = ([s, h, d]) => [-uz * s + ux * d, h, ux * s + uz * d];
  const quad = (a, b, c, d, n, color, ao = OPEN) => {
    const [w, h] = [Math.hypot(...a.map((v, i) => b[i] - v)), Math.hypot(...b.map((v, i) => c[i] - v))];
    sheets.quad('metal_painted', at(...a), at(...b), at(...c), at(...d), turned(n), [0, 0, w, 0, w, h, 0, h], color, ao);
  };
  const { half, low, high, thick, back, post } = BUFFER;
  const parts = lod === 0 ? 7 : 1;
  for (let k = 0; k < parts; k++) {
    const [s0, s1] = [-half + (2 * half * k) / parts, -half + (2 * half * (k + 1)) / parts];
    const color = k % 2 ? WHITE : RED;
    quad([s0, low, -thick], [s1, low, -thick], [s1, high, -thick], [s0, high, -thick], [0, 0, -1], color);
    quad([s1, low, 0], [s0, low, 0], [s0, high, 0], [s1, high, 0], [0, 0, 1], color);
    quad([s0, high, -thick], [s1, high, -thick], [s1, high, 0], [s0, high, 0], [0, 1, 0], color);
  }
  for (const face of [-1, 1]) {
    const s = half * face;
    const [near, far] = face < 0 ? [0, -thick] : [-thick, 0];
    quad([s, low, near], [s, low, far], [s, high, far], [s, high, near], [face, 0, 0], RED);
  }
  for (const hand of [-1, 1]) {
    const c = hand * (GAUGE / 2 + RAIL.head);
    const [l, r] = [c - post, c + post];
    quad([l, 0, 0], [r, 0, 0], [r, low, 0], [l, low, 0], [0, 0, -1], RUST, [0.6, 0.6, 0.9, 0.9]);
    quad([l, 0, 0.1], [l, 0, 0], [l, high, 0], [l, high, 0.1], [-1, 0, 0], RUST, [0.6, 0.6, 1, 1]);
    quad([r, 0, 0], [r, 0, 0.1], [r, high, 0.1], [r, high, 0], [1, 0, 0], RUST, [0.6, 0.6, 1, 1]);
    quad([r, 0, 0.1], [l, 0, 0.1], [l, high, 0.1], [r, high, 0.1], [0, 0, 1], RUST, [0.6, 0.6, 1, 1]);
    // The strut: from the head of the post down to the end of the line.
    const n = Math.hypot(back - 0.1, high - 0.1);
    const lift = [0, (back - 0.1) / n, (high - 0.1) / n];
    quad([r, 0, back], [l, 0, back], [l, high - 0.1, 0.1], [r, high - 0.1, 0.1], lift, RUST, [0.6, 0.6, 1, 1]);
    quad([l, 0, back], [l, 0, back - 0.2], [l, high - 0.24, 0.1], [l, high - 0.1, 0.1], [-1, 0, 0], RUST, [0.6, 0.6, 1, 1]);
    quad([r, high - 0.24, 0.1], [r, 0, back - 0.2], [r, 0, back], [r, high - 0.1, 0.1], [1, 0, 0], RUST, [1, 0.6, 0.6, 1]);
  }
}
