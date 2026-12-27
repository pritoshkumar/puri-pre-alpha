// Railway coaches and an electric locomotive as they stand in the station of Puri: an older coach with a rounded roof and a
// newer one with flat sides, each with barred windows, with wide sealed ones for air conditioning, or as a van with louvres; and
// a locomotive with folded pantographs. What of them was seen on photographs and what is MODELLED: docs/references/street.md.
// Nothing is written on them, no number, no name, no emblem.
//
// Each stands at the origin, y = 0 is the ground, the track runs along z and its rails end RAIL above the ground. TRAIN_PAINT
// names the one material that takes the colour of a copy: the body of the older coach, the band of the newer one and that of the
// locomotive. Everything else keeps its colour.

import { cross, dot, normalize, rotationY, sub, translation } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { PI, both, clamp, lerp, smooth, steps, turnedX, turnedZ } from '../traffic/form.js';
import { blend, shade } from '../traffic/models/kit.js';

/** Metres from the ground to the top of the rails, as src/ground/rails.js draws them. */
export const RAIL = 0.202;

const PAINT = 'metal_painted'; // takes the colour of a copy
const COAT = 'plastic'; // paint, iron and steel that keep their colours
const SLATS = 'shutter'; // louvres
const DARK = 'interior_dark';

const WHITE = 0xffffff;
const IRON = 0x2f2a26; // black once
const RUST = 0x5a3f2f;
const SOOT = 0x1c1a18;
const DUST = 0x6f5d4b; // of the brakes
const STEEL = 0x8c8e8d;
const LINING = 0x7d877b; // inside, behind an open door
const FRAMES = 0x7d8281; // of windows
const NAVY = 0x253a5e; // the usual colour of the older coach, where dust lies on it

/** Dirt that rises from the wheels: most of it at the bottom of the sides. */
const grime = (y) => 0.8 * (1 - smooth((y - 1.12) / 1.15));
/** Colour of a wall at a height: the paint of a copy can only get darker, everything else also browner. */
const soiled = (material, color, y) => (material === PAINT ? blend(color, 0x9a8a78, grime(y)) : blend(color, DUST, grime(y)));

// --- pieces ----------------------------------------------------------------------------------------------------------

const ALONG = ([, y, z]) => [-z, y];

/** Flat piece, corners counter-clockwise from the front, with a colour and a share of open sky for each or for all. @param {any} [uv] list or function */
function piece(mb, material, corners, color, ao = 1, uv = null, normals = null) {
  const n = normalize(cross(sub(corners[1], corners[0]), sub(corners[corners.length - 1], corners[0])));
  const u = normalize(sub(corners[1], corners[0]));
  const v = cross(n, u);
  mb.emit(material, {
    positions: corners.flat(),
    normals: corners.flatMap((_, i) => normals?.[i] ?? n),
    uvs: corners.flatMap((p, i) => uv?.[i] ?? uv?.(p) ?? [dot(sub(p, corners[0]), u), dot(sub(p, corners[0]), v)]),
    indices: corners.slice(2).flatMap((_, i) => [0, i + 1, i + 2]),
    tints: corners.flatMap((_, i) => {
      const c = Array.isArray(color) ? color[i] : color;
      return [(c >> 16) & 255, (c >> 8) & 255, c & 255, 255 * (Array.isArray(ao) ? ao[i] : ao)];
    }),
  });
}

/** Upright piece of the left side, between two heights with their distance from the middle: [y, x]. `dust`: how much of it lies there instead. */
function strip(mb, material, z0, z1, [y0, x0], [y1, x1], color, { tone = 1, low = 1, high = 1, dust = null } = {}) {
  const [a, b] = [y0, y1].map((y, i) => shade(dust ? blend(color, DUST, dust[i]) : soiled(material, color, y), tone));
  piece(mb, material, [[x0, y0, z1], [x0, y0, z0], [x1, y1, z0], [x1, y1, z1]], [a, a, b, b], [low, low, high, high], ALONG);
}

/** The four sides of an opening in the left side. */
function reveal(mb, material, z0, z1, y0, y1, x, depth, color, ao = 0.6) {
  mb.box(material, x - depth, y0, z0, x, y0, z1, { color, ao: ao + 0.2, faces: 'y' });
  mb.box(material, x - depth, y1, z0, x, y1, z1, { color, ao: ao * 0.7, faces: 'Y' });
  mb.box(material, x - depth, y0, z0, x, y1, z0, { color, ao, faces: 'z' });
  mb.box(material, x - depth, y0, z1, x, y1, z1, { color, ao, faces: 'Z' });
}

const pane = (mb, material, z0, z1, y0, y1, x, color = WHITE, ao = 1) => mb.box(material, x, y0, z0, x, y1, z1, { color, ao, faces: 'x' });

/** Roof over a line of points [x, y] from the left side over the middle to the right one, smooth across. */
function vault(mb, material, points, zs, color, ends) {
  const line = points.map(([x, y], j) => {
    const [a, b] = [points[Math.max(0, j - 1)], points[Math.min(points.length - 1, j + 1)]];
    return { x, y, girth: 0, normal: normalize([b[1] - a[1], a[0] - b[0], 0]) };
  });
  for (let j = 1; j < line.length; j++) line[j].girth = line[j - 1].girth + Math.hypot(line[j].x - line[j - 1].x, line[j].y - line[j - 1].y);
  // Soot along the middle and where the coaches meet.
  const tone = ({ x }, z) => shade(color, (0.86 + 0.14 * Math.abs(x / line[0].x)) * (Math.abs(z) > Math.abs(zs[0]) - 0.01 ? ends : 1));
  for (let j = 1; j < line.length; j++) for (let k = 1; k < zs.length; k++) {
    const [p, q] = [line[j - 1], line[j]];
    const corners = [[p, zs[k]], [p, zs[k - 1]], [q, zs[k - 1]], [q, zs[k]]];
    piece(mb, material, corners.map(([o, z]) => [o.x, o.y, z]), corners.map(([o, z]) => tone(o, z)), 1, corners.map(([o, z]) => [o.girth, z]), corners.map(([o]) => o.normal));
  }
}

/** Something low on the roof with sloping sides: [half its width, length, height] at (x, y, z). */
function hump(mb, material, x, y, z, [w, l, h], color, lod, taper = 0.3) {
  const [a, b] = [w * (1 - taper), l / 2 - w * taper * 1.6];
  const [c, d] = [w, l / 2];
  const [low, top] = [y - 0.05, y + h];
  if (lod === 1) {
    piece(mb, material, [[x + c, low, z + d], [x + c, low, z - d], [x, top, z - b], [x, top, z + b]], color, 0.9);
    piece(mb, material, [[x - c, low, z - d], [x - c, low, z + d], [x, top, z + b], [x, top, z - b]], color, 0.9);
    return;
  }
  piece(mb, material, [[x + c, low, z + d], [x + c, low, z - d], [x + a, top, z - b], [x + a, top, z + b]], color, 0.85);
  piece(mb, material, [[x - c, low, z - d], [x - c, low, z + d], [x - a, top, z + b], [x - a, top, z - b]], color, 0.85);
  piece(mb, material, [[x - c, low, z + d], [x + c, low, z + d], [x + a, top, z + b], [x - a, top, z + b]], color, 0.85);
  piece(mb, material, [[x + c, low, z - d], [x - c, low, z - d], [x - a, top, z - b], [x + a, top, z - b]], color, 0.85);
  piece(mb, material, [[x - a, top, z + b], [x + a, top, z + b], [x + a, top, z - b], [x - a, top, z - b]], shade(color, 1.05));
}

/** Buffer with its casing, pointing to +z. */
function buffer(mb, x, y, z0, z1, r, lod) {
  if (lod === 1) {
    mb.box(COAT, x - 0.16, y - 0.16, z0, x + 0.16, y + 0.16, z1, { color: IRON, faces: 'xXz' });
    return;
  }
  turnedZ(mb, COAT, [x, y, 0], [[0.12, z0], [0.1, z1 - 0.08]], 7, { color: IRON, ao: 0.8 });
  turnedZ(mb, COAT, [x, y, 0], [[0.1, z1 - 0.08], [r, z1 - 0.035], [0, z1]], 11, { color: 0x4a4139, ao: 0.9 });
}

// --- bogies ----------------------------------------------------------------------------------------------------------

const TREAD = Object.freeze([0.795, 0.925]); // m from the middle of the track: a wheel lies on its rail

/**
 * Bogie under (0, 0): wheels, side frames that dip between the axles, axle boxes, springs.
 * @param {{axles: number[], r: number, top: number, dip: number, coils: boolean}} b axles: where they lie along z, from the back;
 *   top: height of the frame; dip: how much deeper it lies in the middle
 */
function bogie(mb, { axles, r, top, dip, coils }, lod) {
  const [first, last] = [axles[0], axles[axles.length - 1]];
  const middle = RAIL + r;
  if (lod === 2) {
    mb.box(COAT, -1.1, RAIL, first - r, 1.1, 1.18, last + r, { color: SOOT, ao: 0.5, faces: 'xXzZ' });
    return;
  }
  mb.box(COAT, -0.76, 0.27, first - r - 0.03, 0.76, 1.15, last + r + 0.03, { color: blend(SOOT, DUST, 0.18), ao: 0.42, faces: 'xXzZ' });
  both(mb, () => {
    for (const z of axles) {
      if (lod === 1) {
        const ring = Array.from({ length: 8 }, (_, k) => [TREAD[1], middle + r * Math.sin((k * PI) / 4 + PI / 8), z - r * Math.cos((k * PI) / 4 + PI / 8)]);
        mb.face(COAT, ring, { color: RUST, ao: 0.6 });
        continue;
      }
      turnedX(mb, COAT, [0, middle, z], [[r, TREAD[0]], [r, TREAD[1]]], 12, { color: STEEL, ao: 0.55 });
      turnedX(mb, COAT, [0, middle, z], [[r, TREAD[1]], [0, TREAD[1] - 0.02]], 12, { color: RUST, ao: 0.6 });
      mb.box(COAT, 0.98, middle - 0.14, z - 0.13, 1.2, middle + 0.14, z + 0.13, { color: blend(IRON, DUST, 0.6), ao: 0.85, faces: 'xyzZ' });
      // A spring on each side of an axle box, standing on its wings; or one on top of it.
      const at = coils ? [z] : [z - 0.29, z + 0.29];
      const [foot, w] = coils ? [middle + 0.14, 0.105] : [middle - 0.2, 0.075];
      for (const s of at) mb.within(translation(1.07, 0, s), () => mb.lathe(COAT, [[w, foot], [w, top - 0.1]], 3, { color: blend(IRON, DUST, 0.25), ao: 0.75, arc: [-PI / 2, PI / 2] }));
      if (!coils) mb.box(COAT, 0.99, foot - 0.05, z - 0.4, 1.16, foot, z + 0.4, { color: blend(IRON, DUST, 0.5), ao: 0.75, faces: 'xy' });
    }
    const [low, deep] = [top - 0.17, top - 0.17 - dip];
    const [edge, knee] = [first + (coils ? 0.3 : 0.42), first + (coils ? 0.72 : 0.8)];
    const color = blend(IRON, DUST, 0.45);
    piece(mb, COAT, [[1.09, deep, last - (knee - first)], [1.09, deep, knee], [1.09, low, edge], [1.09, low, last - (edge - first)]], color, 0.7, ALONG);
    mb.box(COAT, 0.95, low, first - 0.46, 1.09, top, last + 0.46, { color, ao: 0.75, faces: lod ? 'xy' : 'xyzZ' });
    if (lod) return;
    // Brake cylinders between the axles of the locomotive, and its sand boxes at both ends.
    if (axles.length > 2) {
      for (const z of [first / 2 - 0.2, last / 2 + 0.2]) mb.box(COAT, 1.09, 0.66, z - 0.2, 1.24, 0.9, z + 0.2, { color: blend(IRON, DUST, 0.35), ao: 0.75, faces: 'xyzZ' });
      for (const z of [first - 0.62, last + 0.62]) mb.box(COAT, 1.0, 0.7, z - 0.16, 1.3, 1.2, z + 0.16, { color: blend(IRON, DUST, 0.5), ao: 0.75, faces: 'xzZ' });
    }
    // Springs between frame and body and the beam under them.
    const mid = (first + last) / 2;
    mb.box(COAT, 1.0, 0.36, mid - 0.5, 1.22, 0.5, mid + 0.5, { color: blend(IRON, DUST, 0.5), ao: 0.7, faces: 'xyzZ' });
    for (const s of [-0.24, 0.24]) mb.within(translation(1.13, 0, mid + s), () => mb.lathe(COAT, [[0.115, 0.5], [0.115, 1.12]], 4, { color: blend(IRON, DUST, 0.3), ao: 0.7, arc: [-PI / 2, PI / 2] }));
  });
}

// --- coaches ---------------------------------------------------------------------------------------------------------

/**
 * half: half the length of the body; reach: the same with buffers or coupler; pivot: from the middle to a bogie; wall: the side
 * from below, [y, x]; crown: half the roof from the side to the middle, [x, y]; band: heights of the band in which the windows
 * lie; door: [z0, z1] of the one at the front end, sill and head: its heights.
 */
const OLD = Object.freeze({
  half: 10.67, reach: 11.07, pivot: 7.39, bogie: { axles: [-1.448, 1.448], r: 0.4575, top: 0.98, dip: 0.2, coils: false },
  wall: [[1.2, 1.59], [1.42, 1.62], [3.28, 1.62], [3.46, 1.575]],
  crown: [10, 23, 38, 54, 72, 90].map((a) => [1.575 * Math.cos((a * PI) / 180), 3.46 + 0.79 * Math.sin((a * PI) / 180)]),
  band: [2.1, 3.05], door: [9.25, 10.01], sill: 1.42, head: 3.28, buffers: true, roof: 0x7f8280,
});
const NEW = Object.freeze({
  half: 11.35, reach: 11.75, pivot: 7.45, bogie: { axles: [-1.28, 1.28], r: 0.4575, top: 1.06, dip: 0.26, coils: true },
  wall: [[1.12, 1.53], [1.38, 1.62], [3.3, 1.62], [3.5, 1.6]],
  crown: [[1.54, 3.68], [1.38, 3.84], [1.12, 3.97], [0.76, 4.1], [0.38, 4.2], [0, 4.252]],
  band: [2.02, 3.08], door: [10.02, 10.84], sill: 1.38, head: 3.3, buffers: false, roof: 0x9ea2a1,
});
const BLUE_BAND = 0x89a4a6;
const GREY = 0xa9aaa5;

const full = (half) => [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
const outline = (c, wall = c.wall, crown = c.crown) => full([...wall.map(([y, x]) => [x, y]), ...crown]);

/** Material and colour of the side at a height; `end`: behind the last door, where the newer coach is grey all the way up. */
function finish(c, y, end) {
  const inside = y > c.band[0] && y < c.band[1];
  if (c === OLD) return inside ? [COAT, BLUE_BAND] : y < c.sill ? [COAT, NAVY] : [PAINT, WHITE];
  return inside && !end ? [PAINT, WHITE] : [COAT, GREY];
}

/** @typedef {{z0: number, z1: number, kind: 'bars' | 'pane' | 'milk' | 'louvre'}} Window */

/** n windows of a width between z0 and z1, evenly spread. @returns {Window[]} */
const row = (kind, n, wide, z0, z1) => Array.from({ length: n }, (_, i) => {
  const z = lerp(z0, z1, (i + 0.5) / n);
  return { z0: z - wide / 2, z1: z + wide / 2, kind };
});

/** What stands behind the bars: nothing, the glass, or the louvred shutter half or all the way down. */
const BEHIND = [['open', 5], ['glass', 4], ['half', 2], ['shut', 1]];

function windowAt(mb, { z0, z1, kind }, [y0, y1], x, frame, rng, lod) {
  if (lod === 1) {
    const [material, color] = { bars: [DARK, 0xc8ccca], pane: ['glass', WHITE], milk: [COAT, 0x74827f], louvre: [SLATS, 0x6d7275] }[kind];
    pane(mb, material, z0, z1, y0, y1, x + 0.016, color, 0.85);
    return;
  }
  if (kind === 'pane') {
    // Sealed: glass in a black rubber frame that lies in the wall.
    reveal(mb, COAT, z0, z1, y0, y1, x, 0.03, 0x232425, 0.8);
    pane(mb, 'glass', z0, z1, y0, y1, x - 0.03);
    return;
  }
  if (kind === 'milk' || kind === 'louvre') {
    reveal(mb, COAT, z0, z1, y0, y1, x, 0.035, FRAMES, 0.7);
    pane(mb, kind === 'milk' ? COAT : SLATS, z0, z1, y0, y1, x - 0.035, kind === 'milk' ? 0x74827f : 0x6d7376, 0.8);
    return;
  }
  const depth = 0.075;
  reveal(mb, COAT, z0, z1, y0, y1, x, depth, frame, 0.6);
  const state = rng.weighted(BEHIND);
  const middle = state === 'open' ? y1 : state === 'half' ? lerp(y0, y1, rng.range(0.35, 0.6)) : y0;
  if (middle > y0) pane(mb, DARK, z0, z1, y0, middle, x - depth);
  if (middle < y1) pane(mb, state === 'glass' ? 'glass' : SLATS, z0, z1, middle, y1, x - depth, state === 'glass' ? WHITE : 0xa9adaa, 0.75);
  for (let k = 1; k < 6; k++) {
    const y = lerp(y0, y1, k / 6);
    pane(mb, COAT, z0, z1, y - 0.0075, y + 0.0075, x - 0.022, 0x989c9a, 0.9);
  }
}

/** A door in the left side: shut, or folded inwards so that one looks into the vestibule. */
function doorAt(mb, c, z0, z1, { open, end }, lod) {
  const x = 1.62;
  const goods = !end; // the wide ones of a van have no pane
  if (lod === 1) {
    if (open) pane(mb, DARK, z0, z1, c.sill, c.head, x + 0.016, WHITE, 0.8);
    else if (!goods) pane(mb, 'glass', z0 + 0.14, z1 - 0.14, 2.36, 2.9, x + 0.016);
    return;
  }
  /** Stripes of the leaf in the colours of the side. */
  const leaf = (draw) => [c.sill, ...c.band].forEach((y, i) => {
    const above = [...c.band, c.head][i];
    draw(...finish(c, (y + above) / 2, false), y, above);
  });
  const [material, color] = finish(c, 1.5, end);
  reveal(mb, material, z0, z1, c.sill, c.head, x, open ? 0.02 : 0.09, shade(color, 0.7), 0.6);
  if (!open) {
    leaf((what, tint, y0, y1) => strip(mb, what, z0, z1, [y0, x - 0.09], [y1, x - 0.09], tint, { low: 0.8, high: 0.8, tone: 0.93 }));
    const middle = (z0 + z1) / 2;
    if (goods) {
      pane(mb, COAT, middle - 0.012, middle + 0.012, c.sill, c.head, x - 0.084, SOOT);
      for (const y of [1.95, 2.6]) mb.box(COAT, x - 0.09, y, z0 + 0.1, x - 0.05, y + 0.05, z1 - 0.1, { color: IRON, faces: 'xy', ao: 0.8 });
    } else {
      pane(mb, 'glass', z0 + 0.14, z1 - 0.14, 2.36, 2.9, x - 0.085);
      mb.box('metal_bare', x - 0.09, 1.98, z0 + 0.08, x - 0.05, 2.02, z0 + 0.24, { faces: 'xy', ao: 0.8 });
    }
    return;
  }
  const deep = x - 1.0;
  mb.box(COAT, deep, 1.45, z0, x - 0.02, 1.45, z1, { color: 0x77756f, ao: 0.6, faces: 'y' });
  mb.box(COAT, deep, c.head, z0, x - 0.02, c.head, z1, { color: LINING, ao: 0.3, faces: 'Y' });
  mb.box(COAT, deep, 1.45, z0, x - 0.02, c.head, z0, { color: LINING, ao: 0.4, faces: 'z' });
  pane(mb, COAT, z0, z1, 1.45, c.head, deep, shade(LINING, 0.9), 0.3);
  pane(mb, DARK, z0 + 0.1, z1 - 0.1, 1.6, c.head - 0.25, deep + 0.008, WHITE, 0.5);
  leaf((what, tint, y0, y1) => mb.box(what, x - 0.75, y0, z1 - 0.012, x - 0.02, y1, z1 - 0.012, { color: shade(tint, 0.9), ao: 0.45, faces: 'Z' }));
  mb.box(COAT, deep, 1.45, z1, x - 0.02, c.head, z1, { color: LINING, ao: 0.4, faces: 'Z' });
}

/** Grab rails beside a door, the steps to the ground, and between the door and the end of the older coach the pipe that leads the rain down. */
function entrance(mb, c, z0, z1) {
  const [x, low] = [1.62, c.wall[0][0]];
  for (const z of [z0 - 0.07, z1 + 0.07]) mb.box(COAT, x + 0.028, 1.62, z - 0.014, x + 0.054, 2.62, z + 0.014, { color: 0xa9aca8, faces: 'xzZ' });
  const pipe = z0 > 0 ? z1 + 0.16 : z0 - 0.19;
  if (c === OLD) mb.box(COAT, x, 1.4, pipe, x + 0.03, c.head, pipe + 0.03, { color: 0x5f6f7a, faces: 'xzZ', ao: 0.9 });
  for (const y of [0.52, 0.86]) mb.box(COAT, 1.32, y - 0.035, z0 + 0.02, 1.6, y, z1 - 0.02, { color: blend(IRON, DUST, 0.4), faces: 'xy', ao: 0.75 });
  for (const z of [z0, z1]) for (const [s, face] of [[-0.012, 'Z'], [0.012, 'z']]) mb.box(COAT, 1.34, 0.48, z + s, 1.58, low, z + s, { color: IRON, faces: face, ao: 0.6 });
}

/**
 * Side of a coach with its doors and windows.
 * @param {{windows: Window[], sizes: [number, number], doors: Array<{z0: number, z1: number, open?: boolean, end?: boolean}>, rng: Rng}} o
 *   sizes: heights between which the windows lie; doors: from the back to the front
 */
function flank(mb, c, { windows, sizes, doors, rng }, lod) {
  const x = 1.62;
  const [w0, w1, w2, w3] = c.wall;
  const [z0, z1] = [-c.half, c.half];
  const every = lod ? 1 : 7;
  const wall = (y0, y1, a, b, end, opts) => {
    const [material, color] = finish(c, (y0[0] + y1[0]) / 2, end);
    strip(mb, material, a, b, y0, y1, color, opts);
  };
  const bottom = (a, b) => {
    const cuts = steps(a, b, Math.max(1, Math.round(((b - a) / (z1 - z0)) * every)));
    return cuts.slice(1).map((z, i) => [cuts[i], z, 1 - 0.08 * rng.float()]);
  };
  for (const [a, b, tone] of bottom(z0, z1)) wall(w0, w1, a, b, false, { low: 0.7, high: 0.9, tone, dust: c === OLD ? [0.75, 0.3] : null });
  wall(w2, w3, z0, z1, false, { high: 0.85 });
  // Between the doors.
  const parts = [];
  let from = z0;
  for (const d of lod ? [] : doors) {
    parts.push([from, d.z0]);
    from = d.z1;
  }
  parts.push([from, z1]);
  for (const [a, b] of parts) {
    const end = lod === 0 && b - a < 1.2;
    for (const [p, q, tone] of bottom(a, b)) wall(w1, [c.band[0], x], p, q, end, { low: 0.9, tone });
    wall([c.band[1], x], w2, a, b, end);
    if (lod) {
      wall([c.band[0], x], [c.band[1], x], a, b, end);
      continue;
    }
    wall([c.band[0], x], [sizes[0], x], a, b, end);
    wall([sizes[1], x], [c.band[1], x], a, b, end);
    let z = a;
    for (const w of windows.filter((o) => o.z0 > a && o.z1 < b)) {
      wall([sizes[0], x], [sizes[1], x], z, w.z0, end, { low: 0.88 });
      z = w.z1;
    }
    wall([sizes[0], x], [sizes[1], x], z, b, end, { low: 0.88 });
  }
  if (lod === 1 && c === NEW) for (const s of [-1, 1]) pane(mb, COAT, ...[s * c.door[1], s * c.half].sort((a, b) => a - b), ...c.band, x + 0.016, GREY);
  const frame = shade(finish(c, 2.5, false)[0] === PAINT ? 0x7a2a2a : BLUE_BAND, 0.8);
  for (const w of windows) if (lod === 0 || w.kind !== 'milk') windowAt(mb, w, sizes, x, frame, rng, lod);
  for (const d of doors) doorAt(mb, c, d.z0, d.z1, d, lod);
}

/** End wall with its ribs, the bellows of the gangway, headstock, coupler and buffers. Points to +z. */
function endOf(mb, c, lod) {
  const { half: z, reach } = c;
  const ring = outline(c, lod === 2 ? [c.wall[0], c.wall[3]] : lod ? [c.wall[0], c.wall[1], c.wall[3]] : c.wall, lod === 2 ? [c.crown[2], c.crown[5]] : lod ? [c.crown[1], c.crown[3], c.crown[5]] : c.crown);
  const [material, color] = c === OLD ? [PAINT, 0xd8d8d8] : [COAT, GREY];
  piece(mb, material, ring.map(([x, y]) => [x, y, z]), ring.map(([, y]) => soiled(material, color, y)), ring.map(([, y]) => (y < 1.5 ? 0.55 : 0.85)));
  if (lod === 2) return;
  const [w, top, out] = [0.56, 3.52, reach - 0.015];
  const folds = lod ? [[z, w], [out, w]] : [[z, w], [z + 0.1, w + 0.05], [z + 0.19, w], [z + 0.28, w + 0.05], [out, w]];
  for (let k = 1; k < folds.length; k++) {
    const [[a, p], [b, q]] = [folds[k - 1], folds[k]];
    const high = top - w;
    for (const s of [1, -1]) {
      const corners = [[s * q, 1.38, b], [s * p, 1.38, a], [s * p, high + p, a], [s * q, high + q, b]];
      piece(mb, 'rubber', s > 0 ? corners : corners.reverse(), WHITE, 0.7);
    }
    piece(mb, 'rubber', [[-q, high + q, b], [q, high + q, b], [p, high + p, a], [-p, high + p, a]], WHITE);
  }
  mb.box('rubber', -w, 1.38, z, w, top, out, { faces: 'z' });
  if (lod === 0) {
    mb.box(COAT, -0.4, 1.46, z, 0.4, 3.36, out + 0.006, { color: 0x6b7073, faces: 'z' });
    for (const x of [-1.3, -0.86, 0.86, 1.3]) mb.box(material, x - 0.025, 1.45, z, x + 0.025, 3.42, z + 0.04, { color: shade(color, 0.92), faces: 'xXz', ao: 0.8 });
  }
  mb.box(COAT, -1.42, 0.96, z - 0.3, 1.42, 1.44, z + 0.07, { color: IRON, faces: lod ? 'xXz' : 'xXyz', ao: 0.7 });
  if (lod === 0) mb.box(COAT, -0.14, 1.16, z, 0.14, 1.42, reach, { color: RUST, faces: 'xXyz', ao: 0.7 });
  if (c.buffers) for (const x of [-0.978, 0.978]) buffer(mb, x, RAIL + 1.105, z + 0.07, reach, 0.23, lod);
  else if (lod === 0) for (const s of [-1, 1]) mb.box(COAT, s * 0.22 - 0.05, 1.12, z, s * 0.22 + 0.05, 1.48, reach - 0.12, { color: IRON, faces: 'xXyz', ao: 0.7 });
}

/** Boxes and tanks under the floor. left, right: [z0, z1, y0, colour, a tank?] of each; all reach up to the floor. */
function below(mb, c, { left, right }, lod) {
  const top = c.wall[0][0];
  mb.box(COAT, -1.36, top - 0.2, -c.half, 1.36, top, c.half, { color: IRON, ao: 0.55, faces: 'xX' });
  if (lod === 2) {
    mb.box(COAT, -1.3, 0.5, -4.6, 1.3, top - 0.2, 4.6, { color: IRON, ao: 0.5, faces: 'xX' });
    return;
  }
  mb.box(COAT, -c.wall[0][1], top, -c.half, c.wall[0][1], top, c.half, { color: SOOT, ao: 0.2, faces: 'Y' });
  for (const [s, list] of [[1, left], [-1, right]]) for (const [z0, z1, y0, color, round] of list) {
    if (round && lod === 0) {
      turnedZ(mb, COAT, [s * 1.12, y0 + 0.2, 0], [[0, z0 - 0.05], [0.2, z0], [0.2, z1], [0, z1 + 0.05]], 8, { color, ao: 0.65 });
      continue;
    }
    const [x0, x1] = s > 0 ? [0.72, 1.44] : [-1.44, -0.72];
    mb.box(COAT, x0, y0, z0, x1, top - 0.02, z1, { color, ao: 0.65, faces: 'xXzZ' });
    if (lod === 0 && z1 - z0 > 1.5) for (const z of steps(z0, z1, 3).slice(0, -1)) {
      // Lids with their seams.
      const x = s * 1.448;
      mb.box(COAT, x, y0 + 0.05, z + 0.03, x, top - 0.12, z + (z1 - z0) / 3 - 0.03, { color: shade(color, 1.12), ao: 0.7, faces: s > 0 ? 'x' : 'X' });
    }
  }
}

/**
 * A whole coach.
 * @param {string} name seeds what differs from window to window
 * @param {any} c OLD or NEW
 * @param {object} o
 * @param {Window[]} o.windows @param {[number, number]} o.sizes heights between which they lie
 * @param {number[]} o.doors those that stand open: 1 for the one at the back, 2 for the front, negative on the right side
 * @param {Array<{z0: number, z1: number}>} [o.wide] doors for goods on both sides
 * @param {(mb: any, lod: number) => void} o.roof draws what lies on it @param {any} o.under see below()
 * @param {number} [o.far] what band and windows look like together from far away
 */
function coach(mb, name, c, o, lod) {
  const { sizes, doors, roof, under } = o;
  const [z0, z1] = c.door;
  if (lod === 2) {
    const [mid, material] = c === OLD ? [0x627375, COAT] : [0x8d8d8d, PAINT];
    both(mb, () => {
      const [w0, , w2, w3] = c.wall;
      const x = 1.62;
      const [other, color] = finish(c, 1.5, false);
      strip(mb, other, -c.half, c.half, w0, [c.band[0], x], color);
      strip(mb, material, -c.half, c.half, [c.band[0], x], [c.band[1], x], o.far ?? mid);
      strip(mb, other, -c.half, c.half, [c.band[1], x], w2, color);
      strip(mb, other, -c.half, c.half, w2, w3, color, { high: 0.85 });
    });
  } else {
    both(mb, (_, side) => {
      const list = [
        { z0: -z1, z1: -z0, end: true, open: doors.includes(side * 1) },
        ...(o.wide ?? []),
        { z0, z1, end: true, open: doors.includes(side * 2) },
      ];
      flank(mb, c, { windows: o.windows, sizes, doors: list, rng: new Rng(name, side) }, lod);
      if (lod) return;
      for (const [a, b] of [[-z1, -z0], [z0, z1]]) entrance(mb, c, a, b);
      mb.box(COAT, 1.56, 3.455, -c.half, 1.612, 3.485, c.half, { color: 0x6d6f6c, faces: 'xy', ao: 0.9 }); // gutter
    });
  }
  const arch = full([[c.wall[3][1], c.wall[3][0]], ...(lod === 2 ? [c.crown[2], c.crown[5]] : lod ? [c.crown[1], c.crown[3], c.crown[5]] : c.crown)]);
  vault(mb, c === NEW && lod < 2 ? 'metal_sheet' : COAT, arch, lod ? [-c.half, c.half] : [-c.half, -c.half + 1.2, -2.6, 3.4, c.half - 1.2, c.half], c.roof, 0.86);
  if (lod < 2) roof(mb, lod);
  for (const turn of [0, PI]) mb.within(rotationY(turn), () => {
    endOf(mb, c, lod);
    mb.within(translation(0, 0, c.pivot), () => bogie(mb, c.bogie, lod));
  });
  below(mb, c, under, lod);
}

/** Height of a roof beside its middle. */
function roofAt(c, x) {
  const line = c.crown;
  const k = line.findIndex((p) => p[0] <= x);
  const [a, b] = [line[k - 1] ?? line[0], line[k]];
  return lerp(b[1], a[1], clamp((x - b[0]) / (a[0] - b[0] || 1), 0, 1));
}
const ventilators = (c, n, x, size) => (mb, lod) => {
  for (const s of [-1, 1]) for (const z of steps(-c.half + 2.1, c.half - 2.1, n - 1)) hump(mb, COAT, s * x, roofAt(c, x), z, size, 0x747673, lod);
};
/** Two flat machines of the air conditioning, one towards each end, and hatches between them. */
const coolers = (c) => (mb, lod) => {
  for (const s of [-1, 1]) {
    hump(mb, COAT, 0, roofAt(c, 0.9), s * (c.half - 2.4), [0.98, 2.5, 0.27], 0x7a7e7d, 0, 0.12);
    if (lod === 0) for (const z of [-0.6, 0.6]) mb.within(translation(0, roofAt(c, 0.9) + 0.27, s * (c.half - 2.4) + z), () => mb.lathe(DARK, [[0.42, 0.006], [0, 0.008]], 12, {}));
  }
  for (const z of [-4.5, -1.5, 1.5, 4.5]) hump(mb, COAT, 0, roofAt(c, 0.3), z, [0.3, 0.9, 0.12], 0x7a7d7a, lod);
};

const BATTERY = blend(IRON, DUST, 0.22);
const UNDER = Object.freeze({
  old: { left: [[-4.6, -2.5, 0.52, BATTERY], [-1.9, -0.9, 0.62, IRON], [1.2, 3.3, 0.52, BATTERY]], right: [[-3.4, -1.2, 0.52, BATTERY], [0.2, 2.1, 0.62, RUST, true], [3, 4.2, 0.6, IRON]] },
  cooled: { left: [[-4.8, -1.9, 0.46, BATTERY], [-1.4, 0.9, 0.5, 0x45484a], [1.5, 4.5, 0.46, BATTERY]], right: [[-4.6, -2.2, 0.46, BATTERY], [-1.6, 1.4, 0.44, 0x45484a], [2.1, 4.6, 0.5, BATTERY]] },
  new: { left: [[-4.7, -2.1, 0.48, 0x3f4140], [-1.5, 1.4, 0.55, 0x55585a, true], [2.2, 4.6, 0.48, 0x3f4140]], right: [[-4.6, -1.7, 0.55, 0x55585a, true], [-1.1, 1.5, 0.48, 0x3f4140], [2.2, 4.4, 0.52, BATTERY]] },
});

/** Windows of a coach between its doors: small milky ones of the toilets at both ends, the others between them. */
const saloon = (c, kind, n, wide) => {
  const end = c.door[0];
  return [
    { z0: -end + 0.4, z1: -end + 0.8, kind: 'milk' },
    ...row(kind, n, wide, -end + 1.25, end - 1.25),
    { z0: end - 0.8, z1: end - 0.4, kind: 'milk' },
  ];
};

const COACHES = {
  street_coach_old: [OLD, { windows: saloon(OLD, 'bars', 18, 0.61), sizes: [2.27, 2.87], doors: [1, -2], roof: ventilators(OLD, 9, 0.62, [0.17, 0.62, 0.13]), under: UNDER.old }],
  street_coach_old_cooled: [OLD, { windows: saloon(OLD, 'pane', 9, 1.22), sizes: [2.25, 2.87], doors: [], roof: coolers(OLD), under: UNDER.cooled, far: 0x586568 }],
  street_coach_old_van: [OLD, {
    windows: [...row('louvre', 4, 0.5, -6.1, -2.6), ...row('louvre', 2, 0.5, -0.2, 1.6), ...row('bars', 5, 0.61, 4.35, 8.6)], sizes: [2.27, 2.87], doors: [2],
    wide: [{ z0: -2.3, z1: -0.5 }, { z0: 1.95, z1: 3.75 }], roof: ventilators(OLD, 7, 0.62, [0.17, 0.62, 0.13]), under: UNDER.old, far: 0x708286,
  }],
  street_coach_new: [NEW, { windows: saloon(NEW, 'bars', 20, 0.6), sizes: [2.26, 2.86], doors: [-1], roof: ventilators(NEW, 6, 0.7, [0.2, 0.7, 0.1]), under: UNDER.new }],
  street_coach_new_cooled: [NEW, { windows: saloon(NEW, 'pane', 10, 1.25), sizes: [2.24, 2.86], doors: [2], roof: coolers(NEW), under: UNDER.new, far: 0xa8a8a8 }],
  street_coach_new_van: [NEW, {
    windows: [...row('louvre', 5, 0.9, -8.6, -2.7), ...row('louvre', 4, 0.9, 1.6, 6.4)], sizes: [2.24, 2.86], doors: [], wide: [{ z0: -1.9, z1: 0.9 }], roof: coolers(NEW), under: UNDER.new, far: 0xa6a6a6,
  }],
};

// --- locomotive ------------------------------------------------------------------------------------------------------

const LOCO = Object.freeze({ half: 9.62, reach: 10.26, pivot: 5.7, bogie: { axles: [-1.85, 0, 1.85], r: 0.546, top: 1.1, dip: 0.12, coils: true } });
const CREAM = 0xd6cfba;
const [BAND0, BAND1] = [2.14, 2.5];
/**
 * Its body from below: height; half the width of the side; half the width of the flat front, and how far that and the corner
 * beside it lie behind the foremost point.
 */
const LEVELS = [
  [1.16, 1.49, 1.05, 0.05, 0.36], [1.34, 1.55, 1.08, 0, 0.32], [BAND0, 1.55, 1.08, 0, 0.32], [BAND1, 1.55, 1.08, 0.01, 0.33],
  [2.68, 1.55, 1.08, 0.03, 0.35], [3.44, 1.55, 1.02, 0.33, 0.6], [3.68, 1.44, 0.86, 0.6, 0.86], [3.88, 1.12, 0.6, 1.0, 1.22],
];

function locomotive(mb, lod) {
  const { half } = LOCO;
  const levels = [LEVELS.map((_, i) => i), [0, 2, 3, 4, 5, 7], [0, 2, 3, 5, 7]][lod].map((i) => LEVELS[i]);
  // Far away its front is one plane from corner to corner.
  const at = ([y, x, a, front, corner]) => (lod === 2 ? { y, x, a: x, f: half - (front + corner) / 2, c: half - (front + corner) / 2 } : { y, x, a, f: half - front, c: half - corner });
  for (let i = 1; i < levels.length; i++) {
    const [p, q] = [at(levels[i - 1]), at(levels[i])];
    const band = p.y >= BAND0 - 0.01 && q.y <= BAND1 + 0.01;
    const top = p.y > 3.6;
    const [material, color] = band ? [PAINT, WHITE] : [COAT, top ? 0x8a8780 : p.y < 1.3 ? 0x5a544c : CREAM];
    const colors = [p, p, q, q].map(({ y }) => blend(soiled(material, color, y), SOOT, 0.35 * smooth((y - 3) / 0.9)));
    const ao = [p, p, q, q].map(({ y }) => (y < 1.3 ? 0.7 : 1));
    both(mb, () => {
      piece(mb, material, [[p.x, p.y, p.c], [p.x, p.y, -p.c], [q.x, q.y, -q.c], [q.x, q.y, q.c]], colors, ao, ALONG);
    });
    for (const turn of [0, PI]) mb.within(rotationY(turn), () => {
      piece(mb, material, [[-p.a, p.y, p.f], [p.a, p.y, p.f], [q.a, q.y, q.f], [-q.a, q.y, q.f]], colors, ao);
      if (lod < 2) both(mb, () => piece(mb, material, [[p.a, p.y, p.f], [p.x, p.y, p.c], [q.x, q.y, q.c], [q.a, q.y, q.f]], colors, ao));
    });
  }
  const { y: up, x, a, f, c } = at(LEVELS[7]);
  if (lod < 2) piece(mb, COAT, [[x, up, -c], [a, up, -f], [-a, up, -f], [-x, up, -c], [-x, up, c], [-a, up, f], [a, up, f], [x, up, c]], 0x7a7771);
  for (const turn of [0, PI]) mb.within(rotationY(turn), () => {
    cab(mb, lod);
    mb.within(translation(0, 0, LOCO.pivot), () => bogie(mb, LOCO.bogie, lod));
    if (lod < 2) mb.within(translation(0, 3.88, 6.1), () => pantograph(mb, lod));
  });
  if (lod === 2) {
    mb.box(COAT, -1.35, 0.5, -3.1, 1.35, 1.16, 3.1, { color: IRON, ao: 0.5, faces: 'xX' });
    mb.box(COAT, -0.7, 3.8, -7, 0.7, 4.24, 7, { color: 0x55514b, ao: 0.8, faces: 'xX' });
    return;
  }
  both(mb, (_, side) => machineRoom(mb, side, lod));
  // The transformer between the bogies with its ribs, batteries beside it.
  mb.box(COAT, -1.38, 0.46, -1.5, 1.38, 1.18, 1.5, { color: 0x3b3935, ao: 0.6, faces: 'xXzZ' });
  for (const [z0, z1] of [[-3, -1.75], [1.75, 3]]) mb.box(COAT, -1.42, 0.58, z0, 1.42, 1.18, z1, { color: BATTERY, ao: 0.6, faces: 'xXzZ' });
  if (lod === 0) both(mb, () => { for (const z of steps(-1.25, 1.25, 6)) mb.box(COAT, 1.38, 0.52, z - 0.03, 1.46, 1.1, z + 0.03, { color: 0x33312e, ao: 0.65, faces: 'xzZ' }); });
  // On the roof between the pantographs: covers, a breaker, and the line that joins them on insulators.
  for (const [z, l] of [[-2.7, 2.6], [0.4, 2.8], [3, 1.6]]) hump(mb, COAT, -0.25, 3.88, z, [0.62, l, 0.24], 0x6c6963, lod, 0.18);
  if (lod) return;
  for (const z of [-3.6, -1.2, 1.4, 3.8]) insulator(mb, 0.72, z, 0.3);
  mb.tube(COAT, [[0.72, 4.2, -4.3], [0.72, 4.2, 4.4]], 0.02, 4, { color: 0x8d5a3c });
}

function insulator(mb, x, z, h) {
  mb.within(translation(x, 3.88, z), () => mb.lathe(COAT, [[0.045, 0], [0.085, h * 0.35], [0.045, h * 0.5], [0.085, h * 0.8], [0.04, h]], 6, { color: 0x6e3f2e }));
}

/** Folded: frame on four insulators, the arms flat upon each other, the head with its two carbon strips and horns. */
function pantograph(mb, lod) {
  const color = 0x57534e;
  const beam = (x0, y0, z0, x1, y1, z1) => mb.box(COAT, x0, y0, z0, x1, y1, z1, { color, faces: lod ? 'xX' : 'xXyzZ' });
  for (const x of [-0.5, 0.5]) {
    beam(x - 0.03, 0.24, -0.75, x + 0.03, 0.31, 0.75);
    if (lod === 0) for (const z of [-0.66, 0.66]) mb.within(translation(x, -3.88, z), () => insulator(mb, 0, 0, 0.25));
  }
  if (lod === 0) for (const z of [-0.72, 0.72]) beam(-0.5, 0.245, z - 0.03, 0.5, 0.305, z + 0.03);
  for (const x of lod ? [0] : [-0.32, 0.32]) beam(x - 0.025, 0.36, -0.85, x + 0.025, 0.41, 0.7);
  for (const z of [-0.78, -0.42]) {
    const line = [[-1, 0.33], [-0.78, 0.47], [0.78, 0.47], [1, 0.33]];
    for (let k = 1; k < line.length; k++) {
      const [[x0, y0], [x1, y1]] = [line[k - 1], line[k]];
      piece(mb, COAT, [[x0, y0, z + 0.03], [x1, y1, z + 0.03], [x1, y1, z - 0.03], [x0, y0, z - 0.03]], 0x3a3836);
      if (lod) continue;
      piece(mb, COAT, [[x0, y0 - 0.035, z + 0.03], [x1, y1 - 0.035, z + 0.03], [x1, y1, z + 0.03], [x0, y0, z + 0.03]], color);
      piece(mb, COAT, [[x1, y1 - 0.035, z - 0.03], [x0, y0 - 0.035, z - 0.03], [x0, y0, z - 0.03], [x1, y1, z - 0.03]], color);
    }
  }
}

/** Louvres of the machine room, its small windows, the doors and windows of the cabs. */
function machineRoom(mb, side, lod) {
  const x = 1.55;
  const gap = lod ? 0.016 : 0.006;
  for (const z of steps(-4.55, 4.55, 6)) {
    if (lod === 0) mb.box(COAT, x, 2.64, z - 0.66, x + 0.022, 3.38, z + 0.66, { color: shade(CREAM, 0.8), faces: 'xyzZ', ao: 0.95 });
    pane(mb, SLATS, z - 0.6, z + 0.6, 2.7, 3.32, x + (lod ? gap : 0.028), 0x8a867b, 0.85);
  }
  // Joints between the plates of the side.
  if (lod === 0) for (const z of steps(-6.6, 6.6, 6)) for (const [y0, y1] of [[1.36, BAND0], [BAND1, 3.42]]) pane(mb, COAT, z - 0.009, z + 0.009, y0, y1, x + 0.004, 0x6f6859, 0.9);
  for (const z of side > 0 ? [-3.2, 0.4, 3.6] : [-4, -0.6, 2.4]) pane(mb, SLATS, z - 0.45, z + 0.45, 1.5, 2.0, x + gap, 0x7c766a, 0.85);
  for (const s of [-1, 1]) {
    const span = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    pane(mb, 'glass', ...span(8.28, 8.98), 2.7, 3.24, x + gap);
    if (lod) {
      pane(mb, 'glass', ...span(7.42, 7.86), 2.7, 3.2, x + gap);
      continue;
    }
    const [z0, z1] = span(7.3, 7.98);
    // The door as a dark joint around a leaf.
    pane(mb, COAT, z0 - 0.015, z1 + 0.015, 2.52, 3.36, x + 0.004, 0x4c4840);
    pane(mb, COAT, z0, z1, 2.535, 3.345, x + 0.008, shade(CREAM, 0.95));
    pane(mb, COAT, z0 - 0.015, z1 + 0.015, 1.36, 2.12, x + 0.004, 0x4c4840);
    piece(mb, COAT, [[x + 0.008, 1.375, z1], [x + 0.008, 1.375, z0], [x + 0.008, 2.105, z0], [x + 0.008, 2.105, z1]], [1.375, 1.375, 2.105, 2.105].map((y) => soiled(COAT, shade(CREAM, 0.95), y)), 1, ALONG);
    pane(mb, 'glass', z0 + 0.12, z1 - 0.12, 2.7, 3.2, x + 0.013);
    for (const z of [z0 - 0.08, z1 + 0.08]) mb.box(COAT, x + 0.03, 1.5, z - 0.014, x + 0.056, 2.9, z + 0.014, { color: 0xa9aca8, faces: 'xzZ' });
    for (const y of [0.45, 0.8]) mb.box(COAT, 1.2, y - 0.03, z0 + 0.05, 1.5, y, z1 - 0.05, { color: BATTERY, faces: 'xy', ao: 0.8 });
    for (const z of [z0 + 0.05, z1 - 0.05]) for (const [d, face] of [[-0.01, 'Z'], [0.01, 'z']]) mb.box(COAT, 1.26, 0.42, z + d, 1.46, 1.2, z + d, { color: IRON, faces: face, ao: 0.7 });
  }
}

/** Front of the locomotive: windscreens behind bars, lamps, buffers, coupler and the grid that clears the track. Points to +z. */
function cab(mb, lod) {
  const { half, reach } = LOCO;
  // On the sloping part of the front: from its lower edge upwards, `off` metres in front of it.
  const [low, high] = [[2.68, half - 0.03], [3.44, half - 0.33]];
  const n = normalize([0, low[1] - high[1], high[0] - low[0]]);
  const on = (x, t, off) => [x, lerp(low[0], high[0], t) + n[1] * off, lerp(low[1], high[1], t) + n[2] * off];
  const flat = (material, x0, x1, t0, t1, off, color = WHITE, ao = 1) => piece(mb, material, [on(x0, t0, off), on(x1, t0, off), on(x1, t1, off), on(x0, t1, off)], color, ao);
  if (lod === 2) {
    flat('glass', -0.98, 0.98, 0.12, 0.86, 0.02);
    return;
  }
  for (const s of [-1, 1]) {
    const [a, b] = s > 0 ? [0.08, 0.97] : [-0.97, -0.08];
    if (lod) {
      flat('glass', a, b, 0.12, 0.86, 0.016);
      continue;
    }
    flat(COAT, a - 0.03, b + 0.03, 0.08, 0.9, 0.006, 0x2b2b2a);
    flat('glass', a, b, 0.12, 0.86, 0.012);
    for (const x of steps(a, b, 9).slice(1, -1)) flat(COAT, x - 0.006, x + 0.006, 0.1, 0.88, 0.05, 0x5a5852, 0.9);
    for (const t of [0.3, 0.62]) flat(COAT, a, b, t - 0.008, t + 0.008, 0.045, 0x5a5852, 0.9);
    // Wiper, horn, grab rail beside the lamps.
    flat(COAT, s * 0.5 - 0.012, s * 0.5 + 0.012, 0.14, 0.62, 0.06, 0x1d1d1c);
    turnedZ(mb, COAT, [s * 0.52, 3.94, 0], [[0.03, half - 1.4], [0.035, half - 1.12], [0.09, half - 0.98], [0, half - 1.05]], 7, { color: 0x55524c });
    mb.box(COAT, s * 1.02 - 0.014, 1.52, half + 0.03, s * 1.02 + 0.014, 2.08, half + 0.058, { color: 0x8f918c, faces: 'xXz' });
    // Lamps at the ends of the band, a white one and a red one.
    mb.box(COAT, s * 0.86 - 0.17, 2.2, half - 0.02, s * 0.86 + 0.17, 2.44, half + 0.05, { color: 0x3a3936, faces: 'xXyz' });
    for (const [x, color] of [[0.94, 0xe9e6da], [0.78, 0x8f1d18]]) mb.within([1, 0, 0, s * x, 0, 0, -1, 2.32, 0, 1, 0, half + 0.05], () => mb.lathe(COAT, [[0.066, 0.004], [0, 0.014]], 8, { color }));
  }
  const beam = { color: IRON, ao: 0.8 };
  mb.box(COAT, -1.42, 0.92, half - 0.3, 1.42, 1.44, half + 0.13, { ...beam, faces: 'xXyz' });
  if (lod === 0) mb.box(COAT, -0.16, 1.14, half + 0.1, 0.16, 1.44, reach, { color: RUST, faces: 'xXyz', ao: 0.8 });
  for (const x of [-0.978, 0.978]) buffer(mb, x, RAIL + 1.105, half + 0.13, reach, 0.25, lod);
  if (lod) {
    mb.box(COAT, -1.3, 0.34, half - 0.1, 1.3, 0.92, half + 0.1, { color: SOOT, faces: 'xXzZ', ao: 0.7 });
    return;
  }
  // Twin head lamp above the windscreens.
  mb.box(COAT, -0.24, 3.5, half - 0.7, 0.24, 3.78, half - 0.34, { color: 0x4a4844, faces: 'xXyz' });
  for (const s of [-1, 1]) mb.within([1, 0, 0, s * 0.115, 0, 0, -1, 3.64, 0, 1, 0, half - 0.34], () => mb.lathe(COAT, [[0.1, 0.004], [0, 0.018]], 10, { color: 0xf0ede2 }));
  mb.box(COAT, -0.95, 2.6, half + 0.03, 0.95, 2.625, half + 0.055, { color: 0x8f918c, faces: 'xXyz' });
  for (const y of [0.34, 0.62]) mb.box(COAT, -1.32, y, half + 0.06, 1.32, y + 0.05, half + 0.1, { color: 0x3b3733, faces: 'xXyzZ', ao: 0.8 });
  for (const x of steps(-1.28, 1.28, 12)) mb.box(COAT, x - 0.018, 0.34, half + 0.055, x + 0.018, 0.92, half + 0.105, { color: 0x3b3733, faces: 'zZ', ao: 0.8 });
  for (const s of [-1, 1]) mb.tube('rubber', [[s * 0.5, 1.2, half + 0.13], [s * 0.52, 0.98, half + 0.3], [s * 0.5, 0.78, half + 0.17]], 0.028, 5);
}

// --- what others need --------------------------------------------------------------------------------------------------

/** Every kind of vehicle on rails, drawn into a MeshBuilder. @type {Record<string, (mb: import('../shared/mesh_builder.js').MeshBuilder, lod: 0 | 1 | 2) => void>} */
export const TRAIN_MODELS = Object.freeze({
  ...Object.fromEntries(Object.entries(COACHES).map(([name, [c, o]]) => [name, (mb, lod) => coach(mb, name, c, o, lod)])),
  street_locomotive: locomotive,
});

/** The only material of each that takes the colour of a copy: for PAINTED in props.js. */
export const TRAIN_PAINT = Object.freeze(Object.fromEntries(Object.keys(TRAIN_MODELS).map((name) => [name, PAINT])));

/**
 * What it takes to put them on a track: half the length of the body, half the length over buffers, from the middle to the pivots
 * of the bogies, half the width, height above the ground.
 */
export const TRAINS = Object.freeze({
  ...Object.fromEntries(Object.entries(COACHES).map(([name, [c]]) => [name, Object.freeze({ half: c.half, reach: c.reach, pivot: c.pivot, halfX: 1.62, height: 4.25 })])),
  street_locomotive: Object.freeze({ half: LOCO.half, reach: LOCO.reach, pivot: LOCO.pivot, halfX: 1.55, height: 4.35 }),
});

/** Colours of a train: dark blue, sometimes faded; red, or the brown of the newest scheme; the band of the locomotive. */
export const TRAIN_TINTS = Object.freeze({
  old: Object.freeze([0x253a5e, 0x203250, 0x324668, 0x2b3e5a]),
  new: Object.freeze([0x8c2b2a, 0x822628, 0x923432, 0x75402f]),
  locomotive: Object.freeze([0x94292a, 0x8a2b2a, 0x9e382f]),
});
